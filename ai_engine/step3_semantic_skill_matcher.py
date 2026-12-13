import os
import json
import numpy as np
import pandas as pd
from sentence_transformers import SentenceTransformer


class SemanticSkillGapMatcher:
    def __init__(
        self,
        model_name: str = "BAAI/bge-base-en-v1.5",
        role_master_path: str = "data/processed/unified_role_master.csv",
    ):
        print(f"Loading embedding model: {model_name} ...")
        self.model = SentenceTransformer(model_name)
        self.df_roles = pd.read_csv(role_master_path)
        self.role_lookup = self.df_roles.set_index("job_title").to_dict(orient="index")
        self._embed_cache = {}

    def _encode(self, texts: list) -> np.ndarray:
        uncached = [t for t in texts if t not in self._embed_cache]
        if uncached:
            # BGE models perform best with normalized embeddings for cosine similarity
            vecs = self.model.encode(uncached, normalize_embeddings=True, show_progress_bar=False)
            for t, v in zip(uncached, vecs):
                self._embed_cache[t] = v
        return np.array([self._embed_cache[t] for t in texts])

    @staticmethod
    def _classify_similarity(sim: float) -> tuple:
        if sim >= 0.82:
            return "Matched", 1.0
        elif sim >= 0.60:
            return "Partially Matched", 0.5
        else:
            return "Missing", 0.0

    def _evaluate_skill_list(self, required_skills: list, candidate_skills: list) -> list:
        if not required_skills:
            return []
        if not candidate_skills:
            return [
                {
                    "required_skill": req,
                    "closest_resume_skill": None,
                    "cosine_similarity": 0.0,
                    "status": "Missing",
                    "weight": 0.0,
                }
                for req in required_skills
            ]

        req_vecs = self._encode(required_skills)
        cand_vecs = self._encode(candidate_skills)
        # Dot product of L2-normalized vectors == Cosine Similarity
        sim_matrix = np.matmul(req_vecs, cand_vecs.T)

        breakdown = []
        for idx, req in enumerate(required_skills):
            best_j = int(np.argmax(sim_matrix[idx]))
            best_sim = round(float(sim_matrix[idx, best_j]), 4)
            best_cand = candidate_skills[best_j]
            status, weight = self._classify_similarity(best_sim)
            breakdown.append({
                "required_skill": req,
                "closest_resume_skill": best_cand,
                "cosine_similarity": best_sim,
                "status": status,
                "weight": weight,
            })
        return breakdown

    def match_candidate_to_role(self, profile: dict, target_job_title: str) -> dict:
        if target_job_title not in self.role_lookup:
            raise ValueError(f"Unknown job_title '{target_job_title}'. Must be one of {list(self.role_lookup.keys())}")

        role_meta = self.role_lookup[target_job_title]
        must_have = [s.strip() for s in str(role_meta["core_must_have_skills"]).split(";") if s.strip()]
        preferred = [s.strip() for s in str(role_meta["core_preferred_skills"]).split(";") if s.strip()]

        candidate_skills = sorted(set(profile.get("technical_skills", []) + profile.get("soft_skills", [])))

        mh_eval = self._evaluate_skill_list(must_have, candidate_skills)
        pf_eval = self._evaluate_skill_list(preferred, candidate_skills)

        mh_score = round((sum(x["weight"] for x in mh_eval) / max(1, len(mh_eval))) * 100.0, 2)
        pf_score = round((sum(x["weight"] for x in pf_eval) / max(1, len(pf_eval))) * 100.0, 2)

        return {
            "file_name": profile["file_name"],
            "candidate_name": profile["candidate_name"],
            "target_job_title": target_job_title,
            "domain_cluster": role_meta["domain_cluster"],
            "min_projects_required": int(role_meta["min_projects_required"]),
            "must_have_score_100": mh_score,
            "preferred_score_100": pf_score,
            "must_have_breakdown": mh_eval,
            "preferred_breakdown": pf_eval,
            "missing_must_have": [x["required_skill"] for x in mh_eval if x["status"] == "Missing"],
            "partial_must_have": [
                f"{x['required_skill']} (~{x['closest_resume_skill']}: {x['cosine_similarity']})"
                for x in mh_eval if x["status"] == "Partially Matched"
            ],
            "missing_preferred": [x["required_skill"] for x in pf_eval if x["status"] == "Missing"],
        }


if __name__ == "__main__":
    with open("data/processed/phase2_step2_extracted_profiles.json", "r", encoding="utf-8") as f:
        profiles = json.load(f)

    # Map each sample resume to its intended target role
    target_role_map = {
        "sample_strong_backend_dev.docx": "Backend Developer",
        "sample_strong_data_analyst.pdf": "Data Analyst",
        "sample_weak_mechanical.pdf": "Mechanical Design Engineer",
    }

    matcher = SemanticSkillGapMatcher()

    # Quick semantic calibration check (e.g., MySQL vs PostgreSQL)
    pair_check = matcher._evaluate_skill_list(["MySQL", "TensorFlow", "Kubernetes"], ["PostgreSQL", "PyTorch", "AutoCAD"])
    print("\n=== SEMANTIC SIMILARITY CALIBRATION CHECK ===")
    for item in pair_check:
        print(f"Required: {item['required_skill']:12s} | Closest: {item['closest_resume_skill']:12s} | Sim: {item['cosine_similarity']:.4f} -> {item['status']} (w={item['weight']})")

    detailed_results = []
    summary_rows = []
    for prof in profiles:
        role = target_role_map.get(prof["file_name"], "Graduate Software Engineer")
        res = matcher.match_candidate_to_role(prof, role)
        detailed_results.append(res)
        summary_rows.append({
            "file_name": res["file_name"],
            "candidate_name": res["candidate_name"],
            "target_job_title": res["target_job_title"],
            "must_have_score_100": res["must_have_score_100"],
            "preferred_score_100": res["preferred_score_100"],
            "partial_must_have": "; ".join(res["partial_must_have"]) or "None",
            "missing_must_have": "; ".join(res["missing_must_have"]) or "None",
            "missing_preferred": "; ".join(res["missing_preferred"]) or "None",
        })

    with open("data/processed/phase2_step3_semantic_matches.json", "w", encoding="utf-8") as jf:
        json.dump(detailed_results, jf, indent=2)

    df_match = pd.DataFrame(summary_rows)
    df_match.to_csv("data/processed/phase2_step3_semantic_matches.csv", index=False)

    print("\n=== PHASE 2 STEP 3: SEMANTIC SKILL-GAP MATCHING SUMMARY ===")
    print(df_match.to_string(index=False))
