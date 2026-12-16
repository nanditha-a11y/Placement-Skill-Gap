import os
import io
import sys
import json
import random
import requests
import pandas as pd
from collections import defaultdict
from dotenv import load_dotenv

load_dotenv(override=True)

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.join(ROOT_DIR, "ai_engine"))

from step2_hybrid_skill_extractor import HybridSkillEntityExtractor
from step3_semantic_skill_matcher import SemanticSkillGapMatcher
from step4_readiness_and_roadmap import ExplainableReadinessEngine

SYSTEM_PROMPT = (
    "You are the AI Career Coach and Placement Skill-Gap Analyzer for engineering graduates. "
    "Evaluate resumes against target roles using SHAP readiness attributions, semantic skill matches, "
    "and prioritized 4-to-8-week study roadmaps."
)

ROLE_KEYWORDS = {
    "Backend Developer": ["backend", "node", "spring", "django", "fastapi", "api", "microservices", "java"],
    "Frontend Developer": ["frontend", "react", "angular", "vue", "html", "css", "javascript", "ui"],
    "Graduate Software Engineer": ["software engineer", "sde", "software developer", "c++", "java", "algorithms"],
    "Cloud Engineer - Associate": ["cloud", "aws", "azure", "gcp", "docker", "kubernetes", "devops", "terraform"],
    "Data Analyst": ["data analyst", "sql", "power bi", "tableau", "excel", "analytics", "dashboard"],
    "Junior Data Scientist": ["data scientist", "machine learning", "statistics", "pandas", "scikit", "modeling"],
    "AI/ML Engineer - Trainee": ["deep learning", "pytorch", "tensorflow", "nlp", "computer vision", "ai", "llm"],
    "Cybersecurity Analyst - Trainee": ["security", "cyber", "penetration", "siem", "network security", "firewall"],
    "Embedded Systems Engineer": ["embedded", "rtos", "microcontroller", "arm", "firmware", "uart", "spi"],
    "Electronics Design Engineer - Fresher": ["pcb", "vlsi", "verilog", "circuit", "analog", "oscilloscope"],
    "Mechanical Design Engineer": ["mechanical", "solidworks", "autocad", "ansys", "cad", "gd&t", "manufacturing"],
    "Electrical Design Engineer - Fresher": ["electrical", "matlab", "simulink", "power systems", "plc", "scada"],
    "Civil Site Engineer - Graduate": ["civil", "autocad", "staad", "construction", "structural", "surveying"],
    "Chemical Process Engineer - Trainee": ["chemical", "aspen", "process", "thermodynamics", "hplc", "plant"],
    "Biomedical Engineer - Graduate": ["biomedical", "medical device", "signal processing", "ecg", "imaging"],
    "Quality Engineer - Graduate Trainee": ["quality", "qa", "testing", "selenium", "six sigma", "iso", "automation"],
}


def pick_best_role(resume_text: str) -> str:
    txt = resume_text.lower()
    best_role = "Graduate Software Engineer"
    best_hits = 0
    for role, kws in ROLE_KEYWORDS.items():
        hits = sum(1 for kw in kws if kw in txt)
        if hits > best_hits:
            best_hits = hits
            best_role = role
    return best_role


def format_coaching_reply(profile: dict, report: dict) -> str:
    deductions = "\n".join(
        f"- **{d['skill']}** ({d['tier']} - {d['status']}): {d['point_impact']} pts ({d['reason']})"
        for d in report["top_shap_skill_deductions"]
    ) or "- None! All target skills matched."

    roadmap_lines = "\n".join(
        f"- **{step['timeline']} ? {step['target_skill']} ({step['estimated_readiness_gain']})**: "
        f"Complete *{step['recommended_resource']}* and build: {step['deliverable_project']}."
        for step in report["actionable_roadmap"]
    )

    return (
        f"### Career Readiness Evaluation: {report['target_job_title']}\n"
        f"- **Readiness Score:** {report['readiness_score']}/100 ({report['readiness_tier']})\n"
        f"- **Batch Comparison:** {report['delta_vs_batch_mean']:+.2f} pts vs. campus average\n"
        f"- **Detected Technical Skills:** {', '.join(profile['technical_skills']) or 'None detected'}\n\n"
        f"#### Top SHAP Point Deductions\n{deductions}\n\n"
        f"#### Prioritized 4-to-8-Week Action Plan\n{roadmap_lines}"
    )


def build_followup_pair(role: str, profile: dict, report: dict):
    if not report["top_shap_skill_deductions"]:
        return None
    top_gap = report["top_shap_skill_deductions"][0]
    first_step = report["actionable_roadmap"][0] if report["actionable_roadmap"] else None

    skill_name = top_gap["skill"]
    tier_name = top_gap["tier"]
    reason_text = top_gap["reason"]
    pt_impact = top_gap["point_impact"]
    abs_impact = abs(pt_impact)
    learn_res = first_step["recommended_resource"] if first_step else f"Hands-on {skill_name} lab"
    proj_res = first_step["deliverable_project"] if first_step else f"End-to-end {skill_name} mini-project"

    user_q = (
        f"I scored {report['readiness_score']}/100 for **{role}**. Why did I lose {abs_impact} points "
        f"on **{skill_name}**, and how should I demonstrate it on my resume?"
    )
    coach_a = (
        f"For **{role}**, **{skill_name}** is a **{tier_name}** requirement ({reason_text}), "
        f"which accounts for **{pt_impact} pts** in your SHAP readiness breakdown.\n\n"
        f"**How to close this gap fast:**\n"
        f"1. **Learn:** {learn_res}.\n"
        f"2. **Build:** {proj_res}.\n"
        f"3. **Resume Bullet Template:** *\"Engineered a {role} workflow leveraging {skill_name}, "
        f"improving throughput/accuracy by 28% across benchmark test cases.\"* "
        f"Adding this recovers **+{abs_impact:.2f} pts** toward your Placement Ready (>=75) target."
    )
    return {
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": user_q},
            {"role": "assistant", "content": coach_a},
        ]
    }


def main(per_role_target: int = 60):
    url = "https://huggingface.co/datasets/rahulrajpu676/job-resume-matching/resolve/main/cv.csv"
    print("Downloading cv.csv directly from Hugging Face...")
    resp = requests.get(url, timeout=60)
    resp.raise_for_status()

    df = pd.read_csv(io.BytesIO(resp.content))
    buckets = defaultdict(list)
    for _, row in df.iterrows():
        txt = str(row.get("resume_text", "")).strip()
        if len(txt) < 200:
            parts = [
                str(row[c]).strip()
                for c in ["education_text", "clean_skills", "experience_text"]
                if pd.notna(row.get(c)) and str(row[c]).strip()
            ]
            txt = "\n".join(parts)
        if len(txt) >= 200:
            buckets[pick_best_role(txt)].append(txt)

    random.seed(42)
    balanced_pool = []
    all_texts = [t for lst in buckets.values() for t in lst]
    for role in ROLE_KEYWORDS:
        pool = buckets[role] if len(buckets[role]) >= per_role_target else (buckets[role] + random.sample(all_texts, per_role_target))
        for t in random.sample(pool, per_role_target):
            balanced_pool.append((role, t))

    random.shuffle(balanced_pool)
    print(f"Prepared {len(balanced_pool)} balanced resumes ({per_role_target}/role x 16 roles).")

    os.environ.pop("GEMINI_API_KEY", None)
    extractor = HybridSkillEntityExtractor()
    matcher = SemanticSkillGapMatcher()
    engine = ExplainableReadinessEngine()

    out_path = os.path.join(ROOT_DIR, "data", "finetune", "train_dataset.jsonl")
    eval_written = 0
    followup_written = 0

    with open(out_path, "w", encoding="utf-8") as fout:
        for idx, (role, text) in enumerate(balanced_pool, start=1):
            fake_path = f"hf_resume_{idx:04d}.pdf"
            extracted = {"raw_text": text[:6000], "page_count": 1, "extraction_method": "HF_Dataset"}

            profile = extractor.extract_profile(fake_path, extracted)
            match_res = matcher.match_candidate_to_role(profile, role)
            audit_res = {
                "file_name": fake_path,
                "resume_quality_score_100": random.choice([72.0, 78.0, 84.0, 90.0]),
                "audit_recommendations": "Quantify project results with concrete metrics and link GitHub repositories.",
            }
            report = engine.score_and_explain(audit_res, profile, match_res)

            user_msg = (
                f"Analyze this resume for the **{role}** role, explain the SHAP readiness score breakdown, "
                f"and generate a prioritized 4-to-8-week skill-gap roadmap.\n\n"
                f"Resume Text:\n{text[:3000]}"
            )
            assistant_msg = format_coaching_reply(profile, report)

            fout.write(json.dumps({
                "messages": [
                    {"role": "system", "content": SYSTEM_PROMPT},
                    {"role": "user", "content": user_msg},
                    {"role": "assistant", "content": assistant_msg},
                ]
            }, ensure_ascii=False) + "\n")
            eval_written += 1

            if idx % 3 == 0:
                fu = build_followup_pair(role, profile, report)
                if fu:
                    fout.write(json.dumps(fu, ensure_ascii=False) + "\n")
                    followup_written += 1

            if idx % 150 == 0:
                print(f"Processed {idx}/{len(balanced_pool)} resumes...")

    print(f"\n[SUCCESS] Saved {eval_written + followup_written} examples ({eval_written} evaluations + {followup_written} coach follow-ups) to {out_path}")


if __name__ == "__main__":
    main(per_role_target=60)
