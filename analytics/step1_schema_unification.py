import pandas as pd

jobs = pd.read_csv("data/raw/placement_jobs_100_rows_10_columns.csv")
jds = pd.read_csv("data/raw/jd_skill_profiles.csv")
catalog = pd.read_csv("data/raw/learning_catalog.csv")

# Verify 100% foreign-key coverage across all 16 job_titles
assert set(jobs["job_title"]) == set(jds["job_title"])
assert len(jobs["job_title"].unique()) == 16

# Join PCA job records with aggregated role skill profiles
unified_jobs = jobs.merge(
    pd.read_csv("data/processed/unified_role_master.csv"),
    on="job_title",
    how="left",
    validate="many_to_one"
)
print(unified_jobs.shape)  # (100, 18)