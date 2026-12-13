import os
import json
import psycopg
from psycopg.rows import dict_row
from pgvector.psycopg import register_vector
from dotenv import load_dotenv

load_dotenv(override=True)
DATABASE_URL = os.environ["DATABASE_URL"]


def get_conn():
    conn = psycopg.connect(DATABASE_URL, row_factory=dict_row)
    register_vector(conn)
    return conn


def fetch_all_roles() -> list:
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT job_title, domain_cluster, pca_job_records, jd_profile_records,
                   mapped_learning_resources, min_projects_required,
                   core_must_have_skills, core_preferred_skills
            FROM role_master
            ORDER BY domain_cluster, job_title;
            """
        )
        return cur.fetchall()


def fetch_nearest_job_clusters(job_title: str, limit: int = 5) -> list:
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT job_id, job_title, pc1, pc2, pc3, pc4, pc5, pc6, pc7, pc8
            FROM job_clusters
            WHERE job_title = %s
            LIMIT %s;
            """,
            (job_title, limit),
        )
        return cur.fetchall()


def semantic_vector_lookup(query_vec, threshold: float = 0.60, top_k: int = 5) -> list:
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT skill_id, canonical_skill, skill_type,
                   ROUND((1 - (embedding <=> %s))::numeric, 4) AS cosine_similarity
            FROM skill_ontology
            WHERE 1 - (embedding <=> %s) >= %s
            ORDER BY embedding <=> %s
            LIMIT %s;
            """,
            (query_vec, query_vec, threshold, query_vec, top_k),
        )
        return cur.fetchall()


def save_analysis_run(payload: dict) -> str:
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            INSERT INTO analysis_runs (
                file_name, candidate_name, degree_branch, cgpa,
                target_job_title, readiness_score, readiness_tier,
                must_have_score, preferred_score, project_relevance_score, resume_quality_score,
                parsed_profile_json, skill_gap_breakdown_json, shap_attribution_json, roadmap_json
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s::jsonb, %s::jsonb, %s::jsonb, %s::jsonb)
            RETURNING run_id::text;
            """,
            (
                payload["file_name"],
                payload["candidate_name"],
                payload.get("degree_branch"),
                payload.get("cgpa"),
                payload["target_job_title"],
                payload["readiness_score"],
                payload["readiness_tier"],
                payload["must_have_score"],
                payload["preferred_score"],
                payload["project_relevance_score"],
                payload["resume_quality_score"],
                json.dumps(payload["parsed_profile"]),
                json.dumps(payload["skill_gap_breakdown"]),
                json.dumps(payload["shap_attribution"]),
                json.dumps(payload["roadmap"]),
            ),
        )
        row = cur.fetchone()
        conn.commit()
        return row["run_id"]


def fetch_recent_runs(limit: int = 15) -> list:
    with get_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT run_id::text, created_at, file_name, candidate_name, degree_branch,
                   cgpa, target_job_title, readiness_score, readiness_tier
            FROM analysis_runs
            ORDER BY created_at DESC
            LIMIT %s;
            """,
            (limit,),
        )
        return cur.fetchall()
