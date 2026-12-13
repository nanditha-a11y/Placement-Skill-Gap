import numpy as np
import pandas as pd
import matplotlib.pyplot as plt
import seaborn as sns
import plotly.express as px

np.random.seed(42)
sns.set_theme(style="whitegrid", context="notebook")

df_clustered = pd.read_csv("data/processed/step2_clustered_jobs_k5.csv")
df_eval = pd.read_csv("data/processed/step2_clustering_validation_metrics.csv")
df_role_skills = pd.read_csv("data/processed/step3_role_skill_rankings.csv")
df_global_skills = pd.read_csv("data/processed/step3_global_skill_frequency.csv")
df_master = pd.read_csv("data/processed/unified_role_master.csv")

# 1. Generate 120-student benchmark dataset for TPO Skill-Gap Analytics
branches = ["CSE", "ISE", "AI & ML", "ECE", "EEE", "Mechanical", "Civil", "Biomedical", "Chemical"]
branch_role_map = {
    "CSE": ["Frontend Developer", "Backend Developer", "Graduate Software Engineer", "Cloud Engineer - Associate", "Cybersecurity Analyst - Trainee"],
    "ISE": ["Backend Developer", "Data Analyst", "Cloud Engineer - Associate", "Graduate Software Engineer"],
    "AI & ML": ["AI/ML Engineer - Trainee", "Junior Data Scientist", "Data Analyst"],
    "ECE": ["Embedded Systems Engineer", "Electronics Design Engineer - Fresher", "Graduate Software Engineer"],
    "EEE": ["Electrical Design Engineer - Fresher", "Embedded Systems Engineer"],
    "Mechanical": ["Mechanical Design Engineer", "Quality Engineer - Graduate Trainee"],
    "Civil": ["Civil Site Engineer - Graduate"],
    "Biomedical": ["Biomedical Engineer - Graduate"],
    "Chemical": ["Chemical Process Engineer - Trainee"],
}

role_lookup = df_master.set_index("job_title").to_dict(orient="index")
student_rows = []
for sid in range(1, 121):
    branch = np.random.choice(branches, p=[0.24, 0.14, 0.14, 0.15, 0.08, 0.08, 0.06, 0.06, 0.05])
    target_role = np.random.choice(branch_role_map[branch])
    rmeta = role_lookup[target_role]

    mh_list = rmeta["core_must_have_skills"].split("; ")
    pf_list = rmeta["core_preferred_skills"].split("; ")

    cgpa = round(float(np.clip(np.random.normal(7.85, 0.85), 5.8, 9.8)), 2)
    skill_prob = np.clip((cgpa - 5.0) / 5.5, 0.30, 0.92)

    matched_mh = [s for s in mh_list if np.random.rand() < skill_prob]
    missing_mh = [s for s in mh_list if s not in matched_mh]
    matched_pf = [s for s in pf_list if np.random.rand() < (skill_prob * 0.75)]

    mh_score = (len(matched_mh) / len(mh_list)) * 100
    pf_score = (len(matched_pf) / len(pf_list)) * 100
    proj_count = int(np.clip(np.random.poisson(1.8), 0, 5))
    proj_score = min(100.0, (proj_count / max(1, rmeta["min_projects_required"])) * 100)
    resume_qual = round(float(np.clip(np.random.normal(74, 14), 40, 98)), 1)

    readiness = round(0.50 * mh_score + 0.20 * pf_score + 0.15 * proj_score + 0.15 * resume_qual, 2)
    tier = "Placement Ready (>=75)" if readiness >= 75 else ("Moderate Gap (55-74)" if readiness >= 55 else "High Skill Gap (<55)")

    student_rows.append({
        "student_id": f"STU{sid:03d}",
        "branch": branch,
        "cgpa": cgpa,
        "target_job_title": target_role,
        "domain_cluster": rmeta["domain_cluster"],
        "must_have_match_pct": round(mh_score, 1),
        "preferred_match_pct": round(pf_score, 1),
        "project_score": round(proj_score, 1),
        "resume_quality_score": resume_qual,
        "readiness_score": readiness,
        "readiness_tier": tier,
        "missing_must_have_count": len(missing_mh),
        "missing_must_have_skills": "; ".join(missing_mh) if missing_mh else "None",
    })

df_students = pd.DataFrame(student_rows)
df_students.to_csv("data/processed/step4_student_benchmark_gap_dataset.csv", index=False)

# 2. Static Report Figures (Seaborn / Matplotlib)
palette = {
    "Data & AI": "#E63946",
    "Software & Cloud": "#1D3557",
    "Electronics & Embedded": "#2A9D8F",
    "Cybersecurity": "#F4A261",
    "Core Engineering": "#6C757D",
}

fig, axes = plt.subplots(1, 2, figsize=(15, 6))
sns.scatterplot(data=df_clustered, x="PC1", y="PC2", hue="kmeans_domain_label", palette=palette, s=95, edgecolor="black", ax=axes[0])
axes[0].set_title("K-Means (k=5) Domain Separation in Latent PCA Space (PC1 vs PC2)", fontweight="bold")
axes[0].set_xlabel("PC1 (Software / Data vs. Core Engineering)")
axes[0].set_ylabel("PC2 (Embedded / Hardware vs. Analytics)")

ax2 = axes[1]
ax2_twin = ax2.twinx()
l1 = ax2.plot(df_eval["k"], df_eval["kmeans_silhouette"], marker="o", color="#1D3557", linewidth=2.5, label="Silhouette Score")
l2 = ax2_twin.plot(df_eval["k"], df_eval["kmeans_davies_bouldin"], marker="s", linestyle="--", color="#E63946", linewidth=2.5, label="Davies-Bouldin Index")
ax2.axvline(5, color="#2A9D8F", linestyle=":", linewidth=2)
ax2.set_title("Optimal Cluster Count Validation (k = 5 Peak)", fontweight="bold")
ax2.set_xlabel("Number of Clusters (k)")
ax2.set_ylabel("Silhouette Score", color="#1D3557")
ax2_twin.set_ylabel("Davies-Bouldin Index", color="#E63946")
ax2.legend(l1 + l2, [l.get_label() for l in l1 + l2], loc="center right")
plt.tight_layout()
plt.savefig("outputs/charts/chart1_pca_clusters_and_validation.png", dpi=300)
plt.close()

top18_skills = df_global_skills[df_global_skills["skill_type"] == "Technical"].head(18)["skill"].tolist()
tech_role_df = df_role_skills[(df_role_skills["skill_type"] == "Technical") & (df_role_skills["skill"].isin(top18_skills))]
heatmap_piv = tech_role_df.pivot(index="job_title", columns="skill", values="mention_pct").fillna(0)[top18_skills]

plt.figure(figsize=(15, 8))
sns.heatmap(heatmap_piv, cmap="YlGnBu", annot=True, fmt=".0f", cbar_kws={"label": "JD Mention Frequency (%)"})
plt.title("Role-Wise Technical Skill Demand Heatmap (% of JDs per Role)", fontweight="bold")
plt.xticks(rotation=35, ha="right")
plt.tight_layout()
plt.savefig("outputs/charts/chart2_role_skill_heatmap.png", dpi=300)
plt.close()

fig, axes = plt.subplots(1, 2, figsize=(15, 6))
order_domains = df_students.groupby("domain_cluster")["readiness_score"].median().sort_values(ascending=False).index
sns.boxplot(data=df_students, x="domain_cluster", y="readiness_score", hue="domain_cluster", order=order_domains, palette=palette, legend=False, ax=axes[0])
axes[0].axhline(75, color="green", linestyle="--", label="Placement Ready (75)")
axes[0].axhline(55, color="red", linestyle=":", label="High Gap Cutoff (55)")
axes[0].set_title("Student Career-Readiness Distribution by Domain (n=120)", fontweight="bold")
axes[0].tick_params(axis="x", rotation=20)
axes[0].legend()

missing_series = (
    df_students[df_students["missing_must_have_skills"] != "None"]["missing_must_have_skills"]
    .str.split("; ").explode().value_counts().head(10)
)
sns.barplot(x=missing_series.values, y=missing_series.index, hue=missing_series.index, palette="flare", legend=False, ax=axes[1])
axes[1].set_title("Top 10 Most Frequent Student Skill Gaps (TPO Priority)", fontweight="bold")
axes[1].set_xlabel("Number of Students Missing Skill")
plt.tight_layout()
plt.savefig("outputs/charts/chart3_student_readiness_and_gaps.png", dpi=300)
plt.close()

# 3. Interactive Plotly HTML Dashboards
px.scatter_3d(
    df_clustered, x="PC1", y="PC2", z="PC3",
    color="kmeans_domain_label", symbol="kmeans_domain_label",
    hover_data=["job_id", "job_title", "PC4"], color_discrete_map=palette,
    title="Interactive 3D Latent PCA Job Space (PC1 vs PC2 vs PC3) — K-Means (k=5)"
).write_html("outputs/dashboards/dashboard_3d_pca_clusters.html")

px.imshow(
    heatmap_piv, labels=dict(x="Technical Skill", y="Target Role", color="JD Mention %"),
    color_continuous_scale="YlGnBu", aspect="auto",
    title="Interactive Role-Wise Skill Demand Heatmap (16 Roles x Top 18 Skills)"
).write_html("outputs/dashboards/dashboard_role_skill_heatmap.html")

px.histogram(
    df_students, x="readiness_score", color="readiness_tier", nbins=20, marginal="box",
    color_discrete_map={"Placement Ready (>=75)": "#2A9D8F", "Moderate Gap (55-74)": "#F4A261", "High Skill Gap (<55)": "#E63946"},
    hover_data=["student_id", "branch", "target_job_title", "missing_must_have_skills"],
    title="Interactive Batch Readiness & Skill-Gap Distribution (n = 120 Students)"
).write_html("outputs/dashboards/dashboard_readiness_gap_distribution.html")

print("Step 4 complete! Generated 3 PNG charts, 3 interactive HTML dashboards, and step4_student_benchmark_gap_dataset.csv.")