import os
import os
import pandas as pd
import psycopg
from pgvector.psycopg import register_vector
from dotenv import load_dotenv
from sentence_transformers import SentenceTransformer

load_dotenv(override=True)

DATABASE_URL = os.environ["DATABASE_URL"]
model = (None if os.environ.get("RENDER") else SentenceTransformer)("BAAI/bge-base-en-v1.5")


def seed_all():
    with psycopg.connect(DATABASE_URL) as conn:
        register_vector(conn)
        with conn.cursor() as cur:
            # 1. Seed role_master (16 roles)
            df_roles = pd.read_csv("data/processed/unified_role_master.csv")
            for _, r in df_roles.iterrows():
                cur.execute(
                    """
                    INSERT INTO role_master (
                        job_title, domain_cluster, pca_job_records, jd_profile_records,
                        mapped_learning_resources, min_projects_required,
                        core_must_have_skills, core_preferred_skills
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                    ON CONFLICT (job_title) DO UPDATE SET
                        domain_cluster = EXCLUDED.domain_cluster,
                        core_must_have_skills = EXCLUDED.core_must_have_skills,
                        core_preferred_skills = EXCLUDED.core_preferred_skills;
                    """,
                    (
                        r["job_title"], r["domain_cluster"], int(r["pca_job_records"]),
                        int(r["jd_profile_records"]), int(r["mapped_learning_resources"]),
                        int(r["min_projects_required"]), r["core_must_have_skills"],
                        r["core_preferred_skills"]
                    ),
                )
            print(f"Seeded {len(df_roles)} rows into role_master.")

            # 2. Seed job_clusters (100 PCA records)
            df_jobs = pd.read_csv("data/raw/placement_jobs_100_rows_10_columns.csv")
            for _, r in df_jobs.iterrows():
                cur.execute(
                    """
                    INSERT INTO job_clusters (
                        job_id, job_title, pc1, pc2, pc3, pc4, pc5, pc6, pc7, pc8
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    ON CONFLICT (job_id) DO NOTHING;
                    """,
                    (
                        r["job_id"], r["job_title"],
                        float(r["PC1"]), float(r["PC2"]), float(r["PC3"]), float(r["PC4"]),
                        float(r["PC5"]), float(r["PC6"]), float(r["PC7"]), float(r["PC8"]),
                    ),
                )
            print(f"Seeded {len(df_jobs)} rows into job_clusters.")

            # 3. Seed skill_ontology with 768-dim BGE embeddings (176 skills)
            df_ont = pd.read_csv("data/raw/skill_ontology.csv")
            skills_text = df_ont["canonical_skill"].astype(str).tolist()
            embeddings = model.encode(skills_text, normalize_embeddings=True, show_progress_bar=False)

            for idx, r in df_ont.iterrows():
                domain_cat = str(r["domain_category"]) if "domain_category" in df_ont.columns and pd.notna(r["domain_category"]) else None
                aliases = str(r["aliases"]) if "aliases" in df_ont.columns and pd.notna(r["aliases"]) else None
                cur.execute(
                    """
                    INSERT INTO skill_ontology (
                        skill_id, canonical_skill, skill_type, domain_category, aliases, embedding
                    ) VALUES (%s, %s, %s, %s, %s, %s)
                    ON CONFLICT (skill_id) DO UPDATE SET
                        embedding = EXCLUDED.embedding,
                        aliases = EXCLUDED.aliases;
                    """,
                    (
                        str(r["skill_id"]), str(r["canonical_skill"]), str(r["skill_type"]),
                        domain_cat, aliases, embeddings[idx]
                    ),
                )
            print(f"Seeded {len(df_ont)} skills with 768-dim pgvector embeddings.")

            # 4. Seed learning_catalog (176 resources)
            df_cat = pd.read_csv("data/raw/learning_catalog.csv")
            for _, r in df_cat.iterrows():
                capstone = r.get("capstone_project") if pd.notna(r.get("capstone_project")) else r.get("capstone_project_idea")
                cur.execute(
                    """
                    INSERT INTO learning_catalog (
                        resource_id, canonical_skill, skill_type, course_title,
                        platform, duration_weeks, difficulty, capstone_project, applicable_job_titles
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                    ON CONFLICT (resource_id) DO NOTHING;
                    """,
                    (
                        str(r["resource_id"]), str(r["canonical_skill"]), str(r["skill_type"]),
                        str(r["course_title"]), str(r["platform"]), int(r["duration_weeks"]),
                        str(r["difficulty"]), str(capstone), str(r["applicable_job_titles"])
                    ),
                )
            print(f"Seeded {len(df_cat)} rows into learning_catalog.")
        conn.commit()


if __name__ == "__main__":
    seed_all()
    print("Neon PostgreSQL + pgvector seeding complete!")
