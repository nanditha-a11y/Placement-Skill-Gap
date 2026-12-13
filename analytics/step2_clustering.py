import pandas as pd
from sklearn.cluster import KMeans, AgglomerativeClustering
from sklearn.metrics import silhouette_score, davies_bouldin_score, adjusted_rand_score

df_jobs = pd.read_csv("data/raw/placement_jobs_100_rows_10_columns.csv")
df_master = pd.read_csv("data/processed/unified_role_master.csv")

pc_cols = [f"PC{i}" for i in range(1, 9)]
X = df_jobs[pc_cols].values

# 1. Sweep k = 2..8 to validate k = 5 via Silhouette & Davies-Bouldin Index
eval_rows = []
for k in range(2, 9):
    km = KMeans(n_clusters=k, random_state=42, n_init=20).fit(X)
    agg = AgglomerativeClustering(n_clusters=k, linkage="ward").fit(X)
    eval_rows.append({
        "k": k,
        "kmeans_silhouette": round(silhouette_score(X, km.labels_), 4),
        "kmeans_davies_bouldin": round(davies_bouldin_score(X, km.labels_), 4),
        "kmeans_inertia": round(km.inertia_, 2),
        "agglomerative_silhouette": round(silhouette_score(X, agg.labels_), 4),
        "agglomerative_davies_bouldin": round(davies_bouldin_score(X, agg.labels_), 4),
    })

df_eval = pd.DataFrame(eval_rows)
df_eval.to_csv("data/processed/step2_clustering_validation_metrics.csv", index=False)
print(df_eval.to_string(index=False))

# 2. Fit final k = 5 models & assign domain labels
km5 = KMeans(n_clusters=5, random_state=42, n_init=20)
agg5 = AgglomerativeClustering(n_clusters=5, linkage="ward")

df_jobs["kmeans_cluster_id"] = km5.fit_predict(X)
df_jobs["agglomerative_cluster_id"] = agg5.fit_predict(X)

df_clustered = df_jobs.merge(df_master[["job_title", "domain_cluster"]], on="job_title", how="left")
km_map = df_clustered.groupby("kmeans_cluster_id")["domain_cluster"].agg(lambda s: s.value_counts().index[0]).to_dict()
agg_map = df_clustered.groupby("agglomerative_cluster_id")["domain_cluster"].agg(lambda s: s.value_counts().index[0]).to_dict()

df_clustered["kmeans_domain_label"] = df_clustered["kmeans_cluster_id"].map(km_map)
df_clustered["agglomerative_domain_label"] = df_clustered["agglomerative_cluster_id"].map(agg_map)

print("ARI (K-Means vs True Domain):", adjusted_rand_score(df_clustered["domain_cluster"], df_clustered["kmeans_cluster_id"]))
df_clustered.to_csv("data/processed/step2_clustered_jobs_k5.csv", index=False)