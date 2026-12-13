import pandas as pd
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer

df_jds = pd.read_csv("data/raw/jd_skill_profiles.csv")
df_ont = pd.read_csv("data/raw/skill_ontology.csv")
skill_type_map = dict(zip(df_ont["canonical_skill"], df_ont["skill_type"]))

# 1. Explode skills & compute role-wise + global frequency rankings
records = []
for _, row in df_jds.iterrows():
    for col, tier, w in [
        ("must_have_skills", "Must-Have", 1.0),
        ("preferred_skills", "Preferred", 0.5),
        ("soft_skills", "Soft", 0.5),
    ]:
        for s in str(row[col]).split("; "):
            if s and s != "nan":
                records.append({
                    "job_title": row["job_title"],
                    "domain_cluster": row["domain_cluster"],
                    "skill": s,
                    "requirement_tier": tier,
                    "weight": w,
                })

df_exp = pd.DataFrame(records)
df_exp["skill_type"] = df_exp["skill"].map(skill_type_map).fillna("Technical")

role_skill_stats = (
    df_exp.groupby(["job_title", "domain_cluster", "skill", "skill_type"])
    .agg(
        jd_mentions=("skill", "count"),
        must_have_count=("requirement_tier", lambda x: (x == "Must-Have").sum()),
        preferred_count=("requirement_tier", lambda x: (x == "Preferred").sum()),
        demand_score=("weight", "sum"),
    )
    .reset_index()
)
role_skill_stats["mention_pct"] = (role_skill_stats["jd_mentions"] / 20.0 * 100).round(1)
role_skill_stats["role_rank"] = role_skill_stats.groupby(["job_title", "skill_type"])["demand_score"].rank(
    ascending=False, method="dense"
).astype(int)
role_skill_stats.to_csv("data/processed/step3_role_skill_rankings.csv", index=False)

global_skill_freq = (
    df_exp.groupby(["skill", "skill_type"])
    .agg(
        total_jd_mentions=("skill", "count"),
        roles_requiring=("job_title", "nunique"),
        must_have_mentions=("requirement_tier", lambda x: (x == "Must-Have").sum()),
        weighted_demand_score=("weight", "sum"),
    )
    .reset_index()
    .sort_values(["weighted_demand_score", "total_jd_mentions"], ascending=False)
)
global_skill_freq["overall_jd_pct"] = (global_skill_freq["total_jd_mentions"] / len(df_jds) * 100).round(2)
global_skill_freq.to_csv("data/processed/step3_global_skill_frequency.csv", index=False)

# 2. TF-IDF Keyword Extraction per Role
role_corpus = df_jds.groupby("job_title")["jd_text"].apply(" ".join).reset_index()
tfidf = TfidfVectorizer(ngram_range=(1, 2), stop_words="english", max_features=300,
                        token_pattern=r"(?u)\b[a-zA-Z][a-zA-Z0-9\+\#/\-\.]+\b")
tfidf_mat = tfidf.fit_transform(role_corpus["jd_text"])
terms = np.array(tfidf.get_feature_names_out())

tfidf_rows = []
for idx, row in role_corpus.iterrows():
    scores = tfidf_mat[idx].toarray().flatten()
    for rank, f_idx in enumerate(scores.argsort()[::-1][:10], start=1):
        tfidf_rows.append({
            "job_title": row["job_title"],
            "tfidf_rank": rank,
            "term": terms[f_idx],
            "tfidf_score": round(float(scores[f_idx]), 4),
        })
pd.DataFrame(tfidf_rows).to_csv("data/processed/step3_role_tfidf_keywords.csv", index=False)

# 3. Skill Co-Occurrence Correlation Matrix (Top 25 Technical Skills)
top_25_tech = global_skill_freq[global_skill_freq["skill_type"] == "Technical"].head(25)["skill"].tolist()
jd_skill_mat = pd.DataFrame(0, index=df_jds["jd_id"], columns=top_25_tech)
for _, row in df_jds.iterrows():
    present = set(str(row["must_have_skills"]).split("; ")) | set(str(row["preferred_skills"]).split("; "))
    for s in present.intersection(top_25_tech):
        jd_skill_mat.loc[row["jd_id"], s] = 1

jd_skill_mat.corr().round(4).to_csv("data/processed/step3_skill_correlation_matrix.csv")
print("Step 3 complete! Top 5 Technical Skills:")
print(global_skill_freq[global_skill_freq["skill_type"] == "Technical"].head(5).to_string(index=False))