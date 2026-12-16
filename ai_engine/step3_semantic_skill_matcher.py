import os
import json
import urllib.request
import numpy as np
import pandas as pd


class SemanticSkillGapMatcher:
    def __init__(
        self,
        model_name: str = "BAAI/bge-base-en-v1.5",
        role_master_path: str = "data/processed/unified_role_master.csv",
    ):
        self.model_name = model_name
        self.hf_token = os.environ.get("HF_TOKEN", "").strip()
        self.model = None
        if not self.hf_token and not os.environ.get("RENDER"):
            from sentence_transformers import SentenceTransformer
            print(f"Loading local embedding model: {model_name} ...")
            self.model = SentenceTransformer(model_name)
        else:
            print(f"Using low-memory HF Inference API for {model_name}")
        self.df_roles = pd.read_csv(role_master_path)
        self.role_lookup = self.df_roles.set_index("job_title").to_dict(orient="index")
        self._embed_cache = {}

    def _encode(self, texts: list[str]) -> np.ndarray:
        missing = [t for t in texts if t not in self._embed_cache]
        if missing:
            if self.model is not None:
                vecs = self.model.encode(missing, normalize_embeddings=True)
                for t, v in zip(missing, vecs):
                    self._embed_cache[t] = np.asarray(v, dtype=np.float32)
            else:
                url = f"https://router.huggingface.co/hf-inference/models/{self.model_name}/pipeline/feature-extraction"
                req = urllib.request.Request(
                    url,
                    data=json.dumps({"inputs": missing}).encode("utf-8"),
                    headers={
                        "Authorization": f"Bearer {self.hf_token}",
                        "Content-Type": "application/json",
                    },
                )
                with urllib.request.urlopen(req, timeout=20) as resp:
                    raw = np.asarray(json.loads(resp.read().decode("utf-8")), dtype=np.float32)
                if raw.ndim == 3:
                    raw = raw.mean(axis=1)
                norms = np.linalg.norm(raw, axis=1, keepdims=True) + 1e-12
                raw = raw / norms
                for t, v in zip(missing, raw):
                    self._embed_cache[t] = v
        return np.vstack([self._embed_cache[t] for t in texts])

    def _split_skills(self, raw_val) -> list[str]:
        if pd.isna(raw_val) or not str(raw_val).strip():
            return []
        return [s.strip() for s in str(raw_val).split(";") if s.strip()]

    def match_resume_to_role(self, candidate_skills: list[str], target_job_title: str) -> dict:
        if target_job_title not in self.role_lookup:
            raise ValueError(f"Unknown target_job_title: {target_job_title}")

        role = self.role_lookup[target_job_title]
        must_have = self._split_skills(role.get("must_have_skills", ""))
        preferred = self._split_skills(role.get("preferred_skills", ""))
        clean_cand = [s.strip() for s in candidate_skills if str(s).strip()]

        def evaluate_group(req_skills: list[str]):
            if not req_skills:
                return [], 1.0
            if not clean_cand:
                return [
                    {
                        "required_skill": r,
                        "closest_resume_skill": "None",
                        "cosine_similarity": 0.0,
                        "credit": 0.0,
                        "status": "Missing",
                    }
                    for r in req_skills
                ], 0.0

            req_vecs = self._encode(req_skills)
            cand_vecs = self._encode(clean_cand)
            sim_matrix = np.matmul(req_vecs, cand_vecs.T)

            breakdown = []
            credits = []
            for idx, req in enumerate(req_skills):
                best_j = int(np.argmax(sim_matrix[idx]))
                best_sim = float(sim_matrix[idx, best_j])
                if best_sim >= 0.82:
                    credit, status = 1.0, "Matched"
                elif best_sim >= 0.60:
                    credit, status = 0.5, "Partially Matched"
                else:
                    credit, status = 0.0, "Missing"
                credits.append(credit)
                breakdown.append({
                    "required_skill": req,
                    "closest_resume_skill": clean_cand[best_j],
                    "cosine_similarity": round(best_sim, 4),
                    "credit": credit,
                    "status": status,
                })
            return breakdown, float(np.mean(credits))

        mh_breakdown, mh_ratio = evaluate_group(must_have)
        pf_breakdown, pf_ratio = evaluate_group(preferred)

        return {
            "target_job_title": target_job_title,
            "domain_cluster": role.get("domain_cluster", "General"),
            "min_cgpa": float(role.get("min_cgpa", 6.5)),
            "min_projects_required": int(role.get("min_projects", 2)),
            "must_have_match_ratio": round(mh_ratio, 4),
            "preferred_match_ratio": round(pf_ratio, 4),
            "matched_must_have": [x["required_skill"] for x in mh_breakdown if x["status"] == "Matched"],
            "partial_must_have": [f"{x['required_skill']} (~{x['closest_resume_skill']})" for x in mh_breakdown if x["status"] == "Partially Matched"],
            "missing_must_have": [x["required_skill"] for x in mh_breakdown if x["status"] == "Missing"],
            "matched_preferred": [x["required_skill"] for x in pf_breakdown if x["status"] == "Matched"],
            "missing_preferred": [x["required_skill"] for x in pf_breakdown if x["status"] == "Missing"],
            "must_have_breakdown": mh_breakdown,
            "preferred_breakdown": pf_breakdown,
        }
