# AI-Powered Placement Skill-Gap Analyzer & Career Readiness Recommendation System
 
An end-to-end data analytics, NLP, and full-stack AI platform that evaluates engineering student resumes against industry job requirements, explains readiness scores using SHAP-style feature attribution, generates prioritized 4-to-8-week upskilling roadmaps, and provides interactive mentoring via a custom fine-tuned local LLM (`placement-coach`).
 
---
 
## Screenshots & Visual Previews
 
### 1. Web Application Interface (`frontend/`)
 
| Readiness Analytics Dashboard | AI Career Coach Studio |
| :---: | :---: |
| ![Readiness Dashboard](docs/screenshots/readiness-dashboard.png) | ![AI Career Coach](docs/screenshots/ai-career-coach.png) |
| *KPI cards, SHAP attribution bar chart, skill coverage donut, and readiness trajectory* | *Full-width interactive AI mentor with prompt cards and formatted guidance* |
 
| Suggested 4–8 Week Upskilling Roadmap | Resume Quality Audit & Role Selector |
| :---: | :---: |
| ![Suggested Roadmap](docs/screenshots/suggested-roadmap.png) | ![Resume Audit Panel](docs/screenshots/resume-audit-panel.png) |
| *SHAP-prioritized study milestones, interactive task checklists, and course links* | *Drag-and-drop PDF/DOCX uploader, 16-role selector, and 4-rule quality audit* |
 
### 2. Market Demand & Cohort Analytics Charts (`outputs/charts/`)
 
| Domain Cluster & Market Skill Demand | Campus Readiness Distribution |
| :---: | :---: |
| ![Market Demand Chart](outputs/charts/chart1_pca_clusters_and_validation.png) | ![Cohort Readiness Chart](outputs/charts/chart3_student_readiness_and_gaps.png) |
![Role Skill Heatmap](outputs/charts/chart2_role_skill_heatmap.png) |
 
> **Tip for GitHub:** Save your browser screenshots into `docs/screenshots/` using the filenames above (`readiness-dashboard.png`, `ai-career-coach.png`, `suggested-roadmap.png`, and `resume-audit-panel.png`) so they render automatically in your repository.
 
---
 
## System Architecture & Tech Stack
 
* **Data & Market Analytics (`analytics/`):** Python, Pandas, NumPy, Scikit-Learn (K-Means, Agglomerative Clustering, PCA, TF-IDF), Plotly, Seaborn
* **AI & Explainable Scoring Engine (`ai_engine/`):** PyMuPDF, `python-docx`, Tesseract OCR, spaCy (`en_core_web_sm`), RapidFuzz, `Sentence-Transformers` (`BAAI/bge-base-en-v1.5`), SHAP-style additive attribution
* **Backend & Vector Database (`backend/`):** FastAPI, Pydantic, Uvicorn, Neon PostgreSQL + `pgvector` (768-dim cosine similarity), Ollama (`placement-coach` QLoRA fine-tuned model) + Google Gemini API fallback
* **Frontend Dashboard (`frontend/`):** Next.js, TypeScript, Tailwind CSS, Framer Motion, Recharts
 
---
 
## Project Structure
 
```text
Placement Skill-Gap/
├── analytics/                  # Phase 1: Schema unification, K-Means clustering, TF-IDF & visual analytics
├── ai_engine/                  # Phase 2: Multi-format parser/OCR, hybrid NER+LLM extractor, BGE matcher & SHAP engine
├── backend/                    # Phase 3: FastAPI REST API, Neon PostgreSQL + pgvector repository & DB seeder
├── frontend/                   # Phase 3: Next.js + Tailwind CSS + Framer Motion + Recharts SaaS UI
├── docs/
│   └── screenshots/            # UI screenshots for README documentation
├── data/
│   ├── raw/                    # Unified job records, 320 JDs, 176-skill ontology, learning catalog & sample resumes
│   ├── processed/              # Clustered jobs, TF-IDF rankings, correlation matrices & benchmark datasets
│   └── finetune/               # Auto-labeled JSONL dataset (600+ examples) for QLoRA fine-tuning
├── outputs/
│   ├── charts/                 # Static high-resolution report PNGs
│   └── dashboards/             # Interactive 3D PCA, skill heatmap & readiness distribution HTML dashboards
├── .env                        # Environment variables (DATABASE_URL, GEMINI_API_KEY, OLLAMA_URL)
├── .gitignore
└── requirements.txt
```
 
---
 
## Core Pipeline & Methodology
 
### Phase 1: Data Engineering & Market Demand Analytics (`analytics/`)
 
* **Schema Unification:** Linked 100 job records across 16 engineering/IT roles to 320 Job Descriptions (20 per role), a 176-skill ontology (with canonical aliases), and 176 curated learning courses with zero orphan foreign keys.
* **Unsupervised Domain Clustering:** Executed K-Means and Agglomerative Hierarchical Clustering across PC1–PC8, validating $k = 5$ career domains (Core Engineering, Software & Cloud, Data & AI, Electronics & Embedded, and Cybersecurity) with a Silhouette Score of 0.7254, Davies-Bouldin Index of 0.4200, and Adjusted Rand Index of 1.0000.
* **Market & Text Analytics:** Computed weighted skill frequencies and TF-IDF n-grams across all 320 JDs, identifying Python (40.0%), Git (34.7%), and SQL (19.1%) as top cross-domain technical skills, and simulated a 120-student campus benchmark (mean readiness: 54.23 / 100).
 
### Phase 2: AI, NLP & Explainable Scoring Engine (`ai_engine/`)
 
* **Multi-Format Parsing & Quality Auditor (15% Weight):** Extracts text from native PDFs (PyMuPDF), Word documents (`python-docx`), and scanned PDFs (Tesseract OCR), grading formatting across mandatory sections, quantified action verbs, technical-whitelisted spelling, and page length.
* **Hybrid Skill & Entity Extraction:** Combines spaCy NER + regex, RapidFuzz fuzzy ontology matching, and structured JSON extraction to parse candidate details, CGPA, projects, certifications, and canonical skills.
* **Semantic Skill-Gap Matching (`BAAI/bge-base-en-v1.5`):** Encodes resume and job skills into 768-dimensional L2-normalized embeddings and classifies gaps via cosine similarity:
  * **Matched** ($\ge 0.82$): Full credit (1.0)
  * **Partially Matched** ($0.60\text{–}0.81$): Half credit (0.5, e.g., PostgreSQL vs. MySQL = 0.8042)
  * **Missing** ($< 0.60$): Zero credit (0.0)
* **Composite Readiness & SHAP Attribution:**
 
  $$\text{Readiness} = 0.50(\text{Must-Have}) + 0.20(\text{Preferred}) + 0.15(\text{Projects}) + 0.15(\text{Resume Quality})$$
 
  Decomposes point deductions per missing/partial skill and generates a prioritized 4-to-8-week study and capstone roadmap.
 
### Phase 3: Full-Stack App, Vector Store & Fine-Tuned AI Career Coach
 
* **Neon PostgreSQL + pgvector:** Stores role taxonomies, PCA job clusters (`JOB0001`–`JOB0100`), 768-dim skill vectors, and historical evaluation runs.
* **Interactive SaaS Frontend (`frontend/`):** Features three unified views (Analytics Dashboard, AI Career Coach, and Suggested Roadmap) alongside a persistent resume upload and quality audit panel.
* **Custom Fine-Tuned AI Career Coach (`placement-coach`):** Fine-tuned via QLoRA on 600 domain-labeled resume evaluations and served locally through Ollama (`http://127.0.0.1:11434`) for interactive gap explanations, resume bullet rewrites, and mock interview prep.
 
---
 
## Quickstart: Running Locally
 
### 1. Prerequisites
 
* Python 3.10+ (Conda base environment recommended)
* Node.js 18+ & npm
* [Tesseract OCR](https://github.com/UB-Mannheim/tesseract/wiki) installed and added to system PATH
* [Ollama](https://ollama.com/) running locally with `placement-coach` / `qwen2.5` models loaded
* A `.env` file in the root directory:
 
```env
DATABASE_URL=postgresql://<user>:<password>@<neon-host>/<dbname>?sslmode=require
GEMINI_API_KEY=your_gemini_api_key_here
```
 
### 2. Verify Local Ollama Models (Terminal 1)
 
```powershell
ollama list
```
 
### 3. Start the FastAPI Backend (Terminal 2)
 
```powershell
conda activate base
pip install -r requirements.txt
uvicorn backend.main:app --host 127.0.0.1 --port 8000
```
 
### 4. Start the Next.js Frontend (Terminal 3)
 
```powershell
cd frontend
npm install
npm run dev
```
 
Open [http://localhost:3000](http://localhost:3000) in your browser, upload a `.pdf` or `.docx` resume, select one of the 16 target roles, and explore the **Analytics Dashboard**, **AI Career Coach**, and **Suggested Roadmap** tabs.
 
---
 
## Key REST API Endpoints
 
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Verifies API, database, and embedding model status |
| `GET` | `/api/roles` | Returns all 16 target roles, domain clusters, and required skills |
| `POST` | `/api/analyze-resume` | Runs OCR/parsing, hybrid extraction, BGE semantic matching, SHAP scoring, and saves results |
| `POST` | `/api/roadmap` | Generates a simulated readiness score and study roadmap for role-switching |
| `GET` | `/api/analytics/trends` | Serves Phase 1 market demand metrics, PCA clusters, and 120-student cohort benchmarks |
| `GET` | `/api/history` | Fetches recent persisted resume evaluations from PostgreSQL |
| `POST` | `/api/coach` | Interactive AI Career Coach endpoint grounded in the candidate's active readiness report |