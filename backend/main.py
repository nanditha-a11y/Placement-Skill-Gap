from dotenv import load_dotenv
load_dotenv(override=True)
from typing import List, Dict, Optional, Any
import urllib.parse
import os
import sys
import json
import shutil
import asyncio
import tempfile
from pathlib import Path
from typing import Optional

import numpy as np
import pandas as pd
from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

ROOT_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT_DIR))
sys.path.insert(0, str(ROOT_DIR / "ai_engine"))

from ai_engine.step1_resume_parser_auditor import ResumeParserAndAuditor
from ai_engine.step2_hybrid_skill_extractor import HybridSkillEntityExtractor
from ai_engine.step3_semantic_skill_matcher import SemanticSkillGapMatcher
from ai_engine.step4_readiness_and_roadmap import ExplainableReadinessEngine

app = FastAPI(title="Placement Skill-Gap & Career Readiness API", version="3.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

parser_auditor = ResumeParserAndAuditor(ontology_path=str(ROOT_DIR / "data/raw/skill_ontology.csv"))
entity_extractor = HybridSkillEntityExtractor(ontology_path=str(ROOT_DIR / "data/raw/skill_ontology.csv"))
semantic_matcher = SemanticSkillGapMatcher(role_master_path=str(ROOT_DIR / "data/processed/unified_role_master.csv"))
readiness_engine = ExplainableReadinessEngine(
    catalog_path=str(ROOT_DIR / "data/raw/learning_catalog.csv"),
    benchmark_path=str(ROOT_DIR / "data/processed/step4_student_benchmark_gap_dataset.csv"),
)

# Load PCA/K-Means clustered jobs (JOB0001-JOB0100) for nearest-neighbor matching
CLUSTERED_JOBS_PATH = ROOT_DIR / "data/processed/step2_clustered_jobs_k5.csv"
df_clustered_jobs = pd.read_csv(CLUSTERED_JOBS_PATH) if CLUSTERED_JOBS_PATH.exists() else pd.DataFrame()

# Optional Neon PostgreSQL persistence
DB_URL = os.environ.get("DATABASE_URL")
pg_pool = None
try:
    if DB_URL:
        import psycopg
        pg_pool = DB_URL
except ImportError:
    pg_pool = None


def match_nearest_pca_jobs(target_job_title: str, readiness_score: float, top_k: int = 3) -> list:
    if df_clustered_jobs.empty:
        return []
    role_rows = df_clustered_jobs[df_clustered_jobs["job_title"] == target_job_title].copy()
    if role_rows.empty:
        role_rows = df_clustered_jobs.copy()
    pc_cols = [c for c in role_rows.columns if c.startswith("PC")]
    centroid = role_rows[pc_cols].mean().values
    dists = np.linalg.norm(role_rows[pc_cols].values - centroid, axis=1)
    role_rows["pca_distance"] = np.round(dists, 3)
    nearest = role_rows.sort_values("pca_distance").head(top_k)
    results = []
    for _, r in nearest.iterrows():
        results.append({
            "job_id": str(r["job_id"]),
            "job_title": str(r["job_title"]),
            "domain_cluster": str(r.get("kmeans_domain_label", r.get("domain_cluster", "General"))),
            "kmeans_cluster_id": int(r.get("kmeans_cluster_id", 0)),
            "pc1": round(float(r.get("PC1", 0.0)), 2),
            "pc2": round(float(r.get("PC2", 0.0)), 2),
            "pca_distance": float(r["pca_distance"]),
        })
    return results


def build_inline_highlights(extracted: dict, audit_res: dict) -> list:
    raw_lines = [ln.strip() for ln in extracted.get("raw_text", "").splitlines() if ln.strip()][:28]
    misspelled_tokens = set(
        w.strip().lower() for w in str(audit_res.get("misspelled_words", "")).split(",") if w.strip() and w.strip() != "None"
    )
    highlights = []
    for idx, line in enumerate(raw_lines, start=1):
        low = line.lower()
        has_typo = any(tok in low for tok in misspelled_tokens)
        has_verb = bool(parser_auditor.action_verb_re.search(line))
        has_metric = bool(parser_auditor.metric_re.search(line))
        if has_typo:
            tag = "typo"
            note = "Spelling flag detected"
        elif has_verb and has_metric:
            tag = "strong"
            note = "Quantified impact bullet (+10 pts)"
        elif has_verb and not has_metric:
            tag = "weak_bullet"
            note = "Action verb missing numeric metric"
        else:
            tag = "neutral"
            note = ""
        highlights.append({"line_no": idx, "text": line, "tag": tag, "note": note})
    return highlights


def persist_run_to_neon(file_name: str, profile: dict, report: dict):
    if not pg_pool:
        return
    try:
        import psycopg
        with psycopg.connect(pg_pool, connect_timeout=5) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    CREATE TABLE IF NOT EXISTS placement_analysis_runs (
                        run_id SERIAL PRIMARY KEY,
                        created_at TIMESTAMP DEFAULT NOW(),
                        file_name TEXT,
                        candidate_name TEXT,
                        target_job_title TEXT,
                        readiness_score DOUBLE PRECISION,
                        readiness_tier TEXT,
                        payload JSONB
                    );
                    """
                )
                cur.execute(
                    """
                    INSERT INTO placement_analysis_runs
                    (file_name, candidate_name, target_job_title, readiness_score, readiness_tier, payload)
                    VALUES (%s, %s, %s, %s, %s, %s::jsonb);
                    """,
                    (
                        file_name,
                        profile.get("candidate_name", "Candidate"),
                        report.get("target_job_title"),
                        float(report.get("readiness_score", 0.0)),
                        report.get("readiness_tier"),
                        json.dumps({"profile": profile, "report": report}),
                    ),
                )
            conn.commit()
    except Exception:
        pass


@app.get("/api/health")
def health():
    return {"status": "ok", "model": "BAAI/bge-base-en-v1.5", "pca_jobs_loaded": len(df_clustered_jobs)}


@app.get("/api/roles")
def get_roles():
    df = pd.read_csv(ROOT_DIR / "data/processed/unified_role_master.csv")
    return {"roles": df.to_dict(orient="records")}


@app.get("/api/analytics/trends")
def get_trends():
    df_bench = pd.read_csv(ROOT_DIR / "data/processed/step4_student_benchmark_gap_dataset.csv")
    df_freq = pd.read_csv(ROOT_DIR / "data/processed/step3_global_skill_frequency.csv")
    tier_dist = df_bench["readiness_tier"].value_counts().to_dict()
    domain_grp = (
        df_bench.groupby("domain_cluster")["readiness_score"]
        .agg(mean=lambda s: round(float(s.mean()), 2), median=lambda s: round(float(s.median()), 2))
        .reset_index()
        .to_dict(orient="records")
    )
    tech_skills = df_freq[df_freq["skill_type"] == "Technical"].head(12).to_dict(orient="records")
    return {
        "cohort_summary": {
            "total_students": int(len(df_bench)),
            "mean_readiness": round(float(df_bench["readiness_score"].mean()), 2),
            "tier_distribution": tier_dist,
            "domain_breakdown": domain_grp,
        },
        "top_technical_skills": tech_skills,
    }


@app.get("/api/history")
def get_history(limit: int = 12):
    if not pg_pool:
        return {"runs": []}
    try:
        import psycopg
        with psycopg.connect(pg_pool, connect_timeout=5) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT run_id, candidate_name, target_job_title, readiness_score, readiness_tier, file_name
                    FROM placement_analysis_runs
                    ORDER BY created_at DESC
                    LIMIT %s;
                    """,
                    (limit,),
                )
                rows = cur.fetchall()
                return {
                    "runs": [
                        {
                            "run_id": r[0],
                            "candidate_name": r[1],
                            "target_job_title": r[2],
                            "readiness_score": r[3],
                            "readiness_tier": r[4],
                            "file_name": r[5],
                        }
                        for r in rows
                    ]
                }
    except Exception:
        return {"runs": []}


class RoadmapRequest(BaseModel):
    profile: dict
    target_job_title: str
    resume_quality_score_100: float = 85.0
    audit_recommendations: str = "Maintain quantified bullet points."


@app.post("/api/roadmap")
async def generate_standalone_roadmap(req: RoadmapRequest):
    def _compute():
        match_res = semantic_matcher.match_candidate_to_role(req.profile, req.target_job_title)
        dummy_audit = {
            "resume_quality_score_100": req.resume_quality_score_100,
            "audit_recommendations": req.audit_recommendations,
        }
        report = readiness_engine.score_and_explain(dummy_audit, req.profile, match_res)
        return {"skill_match": match_res, "readiness_report": report}

    return await asyncio.to_thread(_compute)



def enrich_roadmap_with_ai_coach(profile: dict, match_res: dict, report: dict, audit_res: dict) -> dict:
    role = match_res["target_job_title"]
    score = report["readiness_score"]
    missing_mh = match_res.get("missing_must_have", [])
    partial_mh = match_res.get("partial_must_have", [])
    missing_pf = match_res.get("missing_preferred", [])

    intro_parts = [
        f"Hi {profile.get('candidate_name', 'there')}! For {role}, your current Career-Readiness Score is {score}/100 ({report['readiness_tier']})."
    ]
    if missing_mh:
        intro_parts.append(
            f"Your biggest opportunity is closing {len(missing_mh)} missing Must-Have skill(s) ({', '.join(missing_mh)}), which carry 50% of the rubric weight."
        )
    elif partial_mh:
        intro_parts.append(
            f"You have strong core coverage, with {len(partial_mh)} partial skill match(es) ({'; '.join(partial_mh)}) that can be upgraded to full credit."
        )
    else:
        intro_parts.append("You matched 100% of core Must-Have skills! Focusing on Preferred skills and quantified project impact will push you into the top placement tier.")

    if missing_pf:
        intro_parts.append(f"Adding Preferred skills like {', '.join(missing_pf[:3])} will further differentiate your profile during interviews.")

    report["ai_coach_summary"] = " ".join(intro_parts)

    sim_lookup = {
        x["required_skill"]: x
        for x in (match_res.get("must_have_breakdown", []) + match_res.get("preferred_breakdown", []))
    }

    for step in report.get("actionable_roadmap", []):
        skill = step["target_skill"]
        q = urllib.parse.quote_plus(skill)
        q_role = urllib.parse.quote_plus(f"{skill} for {role}")

        if "Resume Quantification" in skill:
            step["coach_explanation"] = (
                f"Recruiters and ATS filters scan for measurable outcomes. Currently your resume has "
                f"{audit_res.get('quantified_bullets', 0)}/3 quantified impact bullets. Rewriting project bullets "
                f"with Action Verb + Tool + Metric immediately unlocks {step['estimated_readiness_gain']}."
            )
            step["study_milestones"] = [
                "Audit every project bullet and attach a concrete metric (%, latency ms, dataset rows, or hours saved).",
                "Fix flagged spelling/formatting issues and add live GitHub / Tableau / Looker Studio links.",
                "Tailor your top summary line to mirror core keywords from the target job description."
            ]
            step["resource_links"] = [
                {"label": "Harvard OCS Resume & Action Verb Guide", "url": "https://careerservices.fas.harvard.edu/resources/create-a-strong-resume/"},
                {"label": "Google Tech Dev Guide: Resume Tips", "url": "https://techdevguide.withgoogle.com/"},
            ]
        else:
            info = sim_lookup.get(skill, {})
            sim = info.get("cosine_similarity", 0.0)
            closest = info.get("closest_resume_skill", "None")
            status = info.get("status", "Missing")

            if status == "Partially Matched":
                step["coach_explanation"] = (
                    f"Your resume shows adjacent experience in {closest} (semantic similarity: {sim:.2f}), "
                    f"earning 50% partial credit. Completing a focused hands-on module in {skill} bridges "
                    f"the exact tooling gap and recovers {step['estimated_readiness_gain']}."
                )
            else:
                step["coach_explanation"] = (
                    f"{skill} is a core requirement for {role} roles and was not detected in your resume "
                    f"(closest match: {closest}, similarity: {sim:.2f}). Mastering it adds {step['estimated_readiness_gain']} to your score."
                )

            step["study_milestones"] = [
                f"Week 1: Master core syntax, workflows, and interview fundamentals of {skill}.",
                f"Week 2: Complete guided exercises and apply {skill} to a real-world {match_res['domain_cluster']} dataset/problem.",
                f"Capstone: Publish your {skill} project on GitHub and add a quantified bullet point to your resume."
            ]
            step["resource_links"] = [
                {"label": f"Coursera: {skill} Courses", "url": f"https://www.coursera.org/search?query={q}"},
                {"label": f"freeCodeCamp: {skill} Tutorials", "url": f"https://www.freecodecamp.org/news/search/?query={q}"},
                {"label": f"YouTube: {skill} Crash Course", "url": f"https://www.youtube.com/results?search_query={q_role}+full+course"},
            ]
    return report


def _run_full_pipeline(tmp_path: str, orig_name: str, target_job_title: str) -> dict:
    extracted = parser_auditor.extract_text(tmp_path)
    extracted["file_name"] = orig_name
    audit_res = parser_auditor.audit_resume(extracted)
    profile = entity_extractor.extract_profile(tmp_path, extracted)
    profile["file_name"] = orig_name
    match_res = semantic_matcher.match_candidate_to_role(profile, target_job_title)
    report = readiness_engine.score_and_explain(audit_res, profile, match_res)
    report = enrich_roadmap_with_ai_coach(profile, match_res, report, audit_res)
    nearest_jobs = match_nearest_pca_jobs(target_job_title, report["readiness_score"])
    inline_highlights = build_inline_highlights(extracted, audit_res)
    persist_run_to_neon(orig_name, profile, report)

    missing_sec_list = (
        [s.strip() for s in str(audit_res["missing_sections"]).split(",") if s.strip() and s.strip() != "None"]
    )
    return {
        "profile": profile,
        "resume_audit": {
            "quality_score_100": audit_res["resume_quality_score_100"],
            "quantified_bullets_count": audit_res["quantified_bullets"],
            "spelling_issues_count": audit_res["misspelled_count"],
            "missing_sections": missing_sec_list,
            "recommendations": audit_res["audit_recommendations"],
            "inline_highlights": inline_highlights,
        },
        "skill_match": match_res,
        "readiness_report": report,
        "nearest_pca_jobs": nearest_jobs,
    }


@app.post("/api/analyze-resume")
async def analyze_resume(
    file: UploadFile = File(...),
    target_job_title: str = Form("Data Analyst"),
):
    suffix = Path(file.filename or "resume.pdf").suffix.lower()
    if suffix not in {".pdf", ".docx"}:
        raise HTTPException(status_code=400, detail="Only .pdf and .docx files are supported.")

    with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
        shutil.copyfileobj(file.file, tmp)
        tmp_path = tmp.name

    try:
        return await asyncio.to_thread(_run_full_pipeline, tmp_path, file.filename or "resume.pdf", target_job_title)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        if os.path.exists(tmp_path):
            os.remove(tmp_path)


class CoachChatRequest(BaseModel):
    message: str
    chat_history: List[Dict[str, str]] = []
    analysis_context: Optional[Dict[str, Any]] = None


def _generate_coach_reply(message: str, chat_history: List[Dict[str, str]], analysis: Optional[Dict[str, Any]]) -> str:
    msg = message.strip()
    load_dotenv(override=True)
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()

    context_block = "No resume uploaded yet — answer as an expert AI Career Coach, Technical Mentor, and Placement Advisor."
    if analysis and isinstance(analysis, dict) and analysis.get("candidate_profile"):
        prof = analysis.get("candidate_profile", {})
        match = analysis.get("skill_match", {})
        rep = analysis.get("readiness_report", {})
        context_block = (
            f"Candidate: {prof.get('candidate_name', 'Candidate')} | "
            f"Target Role: {match.get('target_job_title', 'N/A')} ({match.get('domain_cluster', 'N/A')}) | "
            f"Readiness Score: {rep.get('readiness_score', 'N/A')}/100 | "
            f"Technical Skills: {', '.join(prof.get('technical_skills', [])) or 'None'} | "
            f"Missing Must-Have: {', '.join(match.get('missing_must_have', [])) or 'None'} | "
            f"Partial Must-Have: {', '.join(match.get('partial_must_have', [])) or 'None'}"
        )

    history_lines = " || ".join(
        f"{'User' if m.get('role') == 'user' else 'Coach'}: {m.get('text', '')}"
        for m in (chat_history or [])[-8:]
    )

    if api_key and api_key != "YOUR_ACTUAL_API_KEY":
        try:
            from google import genai
            client = genai.Client(api_key=api_key)
            prompt = f"""You are an expert, friendly AI Career Coach, Technical Mentor, and Placement Strategist.
You can answer ANY question the user asks — coding, software engineering, data science, core engineering, system design, mock interviews, resume writing, career advice, or general knowledge.
If relevant to their resume or target role, personalize using Candidate Context; otherwise answer directly and thoroughly.

=== CANDIDATE CONTEXT ===
{context_block}

=== RECENT CONVERSATION ===
{history_lines}

=== USER QUESTION ===
{msg}"""
            for mdl in ("gemini-3.8-flash", "gemini-3-flash-preview", "gemini-2.5-flash-lite"):
                try:
                    resp = client.models.generate_content(model=mdl, contents=prompt)
                    if resp and getattr(resp, "text", None):
                        return resp.text.strip()
                except Exception:
                    continue
        except Exception as e:
            return f"Gemini API error ({type(e).__name__}): Check GEMINI_API_KEY in .env."

    return "Please set a valid GEMINI_API_KEY in your .env file to enable live answers."


@app.post("/api/coach")
async def chat_with_career_coach(req: CoachChatRequest):
    reply = await run_in_threadpool(_generate_coach_reply, req)
    return {"reply": reply}
