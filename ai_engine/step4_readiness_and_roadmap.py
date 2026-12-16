import os
﻿import os
import json
import numpy as np
import pandas as pd
from sentence_transformers import SentenceTransformer


class ExplainableReadinessEngine:
    def __init__(
        self,
        catalog_path: str = "data/raw/learning_catalog.csv",
        benchmark_path: str = "data/processed/step4_student_benchmark_gap_dataset.csv",
        model_name: str = "BAAI/bge-base-en-v1.5",
    ):
        self.df_catalog = pd.read_csv(catalog_path)
        self.catalog_lookup = (
            self.df_catalog.drop_duplicates(subset=["canonical_skill"])
            .set_index("canonical_skill")
            .to_dict(orient="index")
        )
        self.batch_mean = 54.23
        if os.path.exists(benchmark_path):
            df_bench = pd.read_csv(benchmark_path)
            if "readiness_score" in df_bench.columns:
                self.batch_mean = round(float(df_bench["readiness_score"].mean()), 2)

        self.model = (None if os.environ.get("RENDER") else SentenceTransformer)(model_name)

    def _compute_project_relevance(self, profile: dict, match_res: dict) -> dict:
        projects = profile.get("projects", [])
        min_req = max(1, int(match_res.get("min_projects_required", 2)))
        # Count distinct project entries (filter out bullet sub-lines if title lines exist)
        proj_count = max(1, len(projects)) if projects else 0
        count_ratio = min(1.0, proj_count / min_req)

        if not projects:
            return {
                "project_relevance_score_100": 0.0,
                "project_count": 0,
                "min_projects_required": min_req,
                "semantic_alignment": 0.0,
            }

        role_skills = [x["required_skill"] for x in match_res["must_have_breakdown"]]
        proj_text = " ".join(projects)
        role_text = f"{match_res['target_job_title']}: {', '.join(role_skills)}"

        vecs = self.model.encode([proj_text, role_text], normalize_embeddings=True, show_progress_bar=False)
        raw_sim = float(np.dot(vecs[0], vecs[1]))
        # Rescale typical BGE cross-sentence similarity [0.45, 0.85] -> [0.0, 1.0]
        sem_norm = float(np.clip((raw_sim - 0.45) / 0.40, 0.0, 1.0))

        score_100 = round((0.50 * count_ratio + 0.50 * sem_norm) * 100.0, 2)
        return {
            "project_relevance_score_100": score_100,
            "project_count": proj_count,
            "min_projects_required": min_req,
            "semantic_alignment": round(raw_sim, 4),
        }

    def _build_shap_attribution(
        self,
        mh_score: float,
        pf_score: float,
        proj_score: float,
        qual_score: float,
        match_res: dict,
        audit_res: dict,
    ) -> list:
        # Weighted contributions & deductions relative to 100-point ideal baseline
        components = [
            ("Must-Have Skills (50%)", 0.50, mh_score),
            ("Preferred Skills (20%)", 0.20, pf_score),
            ("Project Relevance (15%)", 0.15, proj_score),
            ("Resume Quality (15%)", 0.15, qual_score),
        ]

        attributions = []
        for label, weight, raw in components:
            earned = round(weight * raw, 2)
            max_pts = round(weight * 100.0, 2)
            deduction = round(earned - max_pts, 2)  # negative or 0.0
            attributions.append({
                "feature": label,
                "raw_score_100": raw,
                "earned_pts": earned,
                "max_pts": max_pts,
                "shap_deduction_pts": deduction,
            })

        # Granular skill-level point deductions for explainability
        n_mh = max(1, len(match_res["must_have_breakdown"]))
        pts_per_mh = 50.0 / n_mh
        skill_penalties = []
        for item in match_res["must_have_breakdown"]:
            if item["weight"] < 1.0:
                lost = round((1.0 - item["weight"]) * pts_per_mh, 2)
                skill_penalties.append({
                    "skill": item["required_skill"],
                    "tier": "Must-Have",
                    "status": item["status"],
                    "point_impact": -lost,
                    "reason": (
                        f"Partial match with {item['closest_resume_skill']} (sim={item['cosine_similarity']})"
                        if item["status"] == "Partially Matched"
                        else "Not detected in resume"
                    ),
                })

        n_pf = max(1, len(match_res["preferred_breakdown"]))
        pts_per_pf = 20.0 / n_pf
        for item in match_res["preferred_breakdown"]:
            if item["weight"] < 1.0:
                lost = round((1.0 - item["weight"]) * pts_per_pf, 2)
                skill_penalties.append({
                    "skill": item["required_skill"],
                    "tier": "Preferred",
                    "status": item["status"],
                    "point_impact": -lost,
                    "reason": (
                        f"Partial match with {item['closest_resume_skill']} (sim={item['cosine_similarity']})"
                        if item["status"] == "Partially Matched"
                        else "Not detected in resume"
                    ),
                })

        skill_penalties.sort(key=lambda x: x["point_impact"])  # largest deductions first
        return attributions, skill_penalties

    def _generate_roadmap(self, match_res: dict, audit_res: dict) -> list:
        n_mh = max(1, len(match_res["must_have_breakdown"]))
        n_pf = max(1, len(match_res["preferred_breakdown"]))
        pts_per_mh = 50.0 / n_mh
        pts_per_pf = 20.0 / n_pf

        gap_queue = []
        for item in match_res["must_have_breakdown"]:
            if item["weight"] < 1.0:
                priority = 1 if item["status"] == "Missing" else 2
                gain = round((1.0 - item["weight"]) * pts_per_mh, 2)
                gap_queue.append((priority, -gain, item["required_skill"], "Must-Have", item["status"], gain))

        for item in match_res["preferred_breakdown"]:
            if item["weight"] < 1.0:
                gain = round((1.0 - item["weight"]) * pts_per_pf, 2)
                gap_queue.append((3, -gain, item["required_skill"], "Preferred", item["status"], gain))

        gap_queue.sort(key=lambda x: (x[0], x[1]))

        roadmap = []
        current_week = 1
        for priority, _, skill, tier, status, gain in gap_queue[:6]:
            cat_info = self.catalog_lookup.get(skill, {})
            # Dynamically pull catalog columns regardless of exact naming
            course = (
                cat_info.get("course_title")
                or cat_info.get("recommended_course")
                or cat_info.get("resource_name")
                or f"Applied {skill} Specialization & Hands-On Lab"
            )
            platform = cat_info.get("platform") or cat_info.get("provider") or "Coursera / NPTEL / Official Docs"
            duration_wks = int(cat_info.get("duration_weeks", 2) or 2)
            duration_wks = max(1, min(3, duration_wks))
            capstone = (
                cat_info.get("capstone_project")
                or cat_info.get("project_idea")
                or f"Build and deploy an end-to-end {match_res['target_job_title']} module using {skill}"
            )

            end_week = min(8, current_week + duration_wks - 1)
            week_label = f"Week {current_week}" if current_week == end_week else f"Weeks {current_week}–{end_week}"

            roadmap.append({
                "timeline": week_label,
                "priority_rank": f"P{priority} ({tier} - {status})",
                "target_skill": skill,
                "estimated_readiness_gain": f"+{gain:.2f} pts",
                "recommended_resource": f"{course} ({platform})",
                "deliverable_project": capstone,
            })
            current_week = min(8, end_week + 1)

        # Always add a final Resume & Capstone Polish milestone if space remains
        if audit_res["resume_quality_score_100"] < 95.0 or not roadmap:
            roadmap.append({
                "timeline": f"Week {max(4, current_week)}",
                "priority_rank": "P4 (Resume & Portfolio Polish)",
                "target_skill": "Resume Quantification & ATS Alignment",
                "estimated_readiness_gain": f"+{round((100.0 - audit_res['resume_quality_score_100']) * 0.15, 2):.2f} pts",
                "recommended_resource": audit_res["audit_recommendations"],
                "deliverable_project": "Update resume with quantified impact metrics and GitHub links for newly built projects.",
            })

        return roadmap

    def score_and_explain(self, audit_res: dict, profile: dict, match_res: dict) -> dict:
        mh_score = float(match_res["must_have_score_100"])
        pf_score = float(match_res["preferred_score_100"])
        qual_score = float(audit_res["resume_quality_score_100"])

        proj_meta = self._compute_project_relevance(profile, match_res)
        proj_score = proj_meta["project_relevance_score_100"]

        # Composite Readiness Formula
        readiness = round(
            0.50 * mh_score + 0.20 * pf_score + 0.15 * proj_score + 0.15 * qual_score,
            2,
        )

        if readiness >= 75.0:
            tier = "Placement Ready (>=75)"
        elif readiness >= 55.0:
            tier = "Moderate Gap (55-74)"
        else:
            tier = "High Skill Gap (<55)"

        comp_attr, skill_penalties = self._build_shap_attribution(
            mh_score, pf_score, proj_score, qual_score, match_res, audit_res
        )
        roadmap = self._generate_roadmap(match_res, audit_res)

        return {
            "file_name": profile["file_name"],
            "candidate_name": profile["candidate_name"],
            "target_job_title": match_res["target_job_title"],
            "domain_cluster": match_res["domain_cluster"],
            "readiness_score": readiness,
            "readiness_tier": tier,
            "delta_vs_batch_mean": round(readiness - self.batch_mean, 2),
            "component_breakdown": {
                "must_have_50": round(0.50 * mh_score, 2),
                "preferred_20": round(0.20 * pf_score, 2),
                "project_relevance_15": round(0.15 * proj_score, 2),
                "resume_quality_15": round(0.15 * qual_score, 2),
            },
            "shap_component_attribution": comp_attr,
            "top_shap_skill_deductions": skill_penalties[:5],
            "actionable_roadmap": roadmap,
        }


if __name__ == "__main__":
    df_audit = pd.read_csv("data/processed/phase2_step1_resume_audit_results.csv").set_index("file_name")
    with open("data/processed/phase2_step2_extracted_profiles.json", "r", encoding="utf-8") as f:
        profiles = {p["file_name"]: p for p in json.load(f)}
    with open("data/processed/phase2_step3_semantic_matches.json", "r", encoding="utf-8") as f:
        matches = {m["file_name"]: m for m in json.load(f)}

    engine = ExplainableReadinessEngine()

    full_reports = []
    summary_rows = []
    for fname in sorted(profiles.keys()):
        audit_row = df_audit.loc[fname].to_dict()
        audit_row["file_name"] = fname
        report = engine.score_and_explain(audit_row, profiles[fname], matches[fname])
        full_reports.append(report)

        top_deduction = (
            f"{report['top_shap_skill_deductions'][0]['skill']} ({report['top_shap_skill_deductions'][0]['point_impact']} pts)"
            if report["top_shap_skill_deductions"]
            else "None (100% Skill Match)"
        )
        summary_rows.append({
            "candidate_name": report["candidate_name"],
            "target_job_title": report["target_job_title"],
            "readiness_score": report["readiness_score"],
            "readiness_tier": report["readiness_tier"],
            "delta_vs_batch_avg": f"{report['delta_vs_batch_mean']:+.2f}",
            "largest_skill_deduction": top_deduction,
            "roadmap_steps": len(report["actionable_roadmap"]),
        })

    with open("data/processed/phase2_step4_readiness_and_roadmaps.json", "w", encoding="utf-8") as jf:
        json.dump(full_reports, jf, indent=2)

    df_summary = pd.DataFrame(summary_rows)
    df_summary.to_csv("data/processed/phase2_step4_readiness_summary.csv", index=False)

    print("\n=== PHASE 2 STEP 4: EXPLAINABLE CAREER-READINESS SUMMARY ===")
    print(df_summary.to_string(index=False))

    # Print detailed SHAP attribution & roadmap for the candidate with the largest gap
    sample_gap = next((r for r in full_reports if r["readiness_score"] < 75.0), full_reports[0])
    print(f"\n=== SAMPLE EXPLAINABLE REPORT: {sample_gap['candidate_name']} -> {sample_gap['target_job_title']} ({sample_gap['readiness_score']}/100) ===")
    print("SHAP Component Attribution:")
    for c in sample_gap["shap_component_attribution"]:
        print(f"  - {c['feature']:24s}: {c['earned_pts']:5.2f} / {c['max_pts']:5.2f} pts (Impact: {c['shap_deduction_pts']:+.2f} pts)")
    print("Prioritized 4-to-8-Week Roadmap:")
    for step in sample_gap["actionable_roadmap"]:
        print(f"  * [{step['timeline']}] {step['target_skill']} ({step['estimated_readiness_gain']}) -> {step['recommended_resource']}")
