import os
import re
import glob
import fitz  # PyMuPDF
import docx
import pandas as pd
from PIL import Image
from spellchecker import SpellChecker

try:
    import pytesseract
    TESSERACT_AVAILABLE = True
except ImportError:
    TESSERACT_AVAILABLE = False


class ResumeParserAndAuditor:
    def __init__(self, ontology_path="data/raw/skill_ontology.csv"):
        self.spell = SpellChecker()
        # Whitelist technical terms from skill_ontology.csv so valid tech words aren't flagged as typos
        self.tech_whitelist = {
            "cgpa", "gpa", "github", "linkedin", "leetcode", "hackerrank",
            "btech", "mtech", "ieee", "intern", "internships", "etl", "api", "apis",
            "ci", "cd", "devops", "microservices", "frontend", "backend", "fullstack"
        }
        if os.path.exists(ontology_path):
            df_ont = pd.read_csv(ontology_path)
            for col in ["canonical_skill", "aliases"]:
                if col in df_ont.columns:
                    for val in df_ont[col].dropna():
                        tokens = re.findall(r"[a-zA-Z]{2,}", str(val).lower())
                        self.tech_whitelist.update(tokens)
        self.spell.word_frequency.load_words(self.tech_whitelist)

        self.section_patterns = {
            "Education": r"\b(education|academic\s+background|qualifications|b\.?\s?tech|b\.?\s?e\b|bachelor)\b",
            "Skills": r"\b(skills|technical\s+skills|core\s+competencies|technologies|tech\s+stack)\b",
            "Projects": r"\b(projects|academic\s+projects|personal\s+projects|capstone\s+projects)\b",
            "Experience": r"\b(experience|work\s+experience|internships?|employment\s+history)\b"
        }

        self.action_verb_re = re.compile(
            r"\b(built|developed|engineered|designed|implemented|optimized|reduced|increased|"
            r"improved|automated|deployed|analyzed|created|led|architected|achieved|streamlined|accelerated)\b",
            re.I
        )
        self.metric_re = re.compile(
            r"(\b\d+(\.\d+)?\s*%|\b\d+(\.\d+)?\s*[kKmMbB]\+?|\$\s*\d+|\b\d+x\b|"
            r"\b\d+\+?\s*(hours?|hrs?|days?|weeks?|months?|users?|records?|rows?|transactions?|models?|pipelines?|ms|sec|seconds?))",
            re.I
        )

    def extract_text(self, file_path: str) -> dict:
        ext = os.path.splitext(file_path)[1].lower()
        text = ""
        page_count = 1
        extraction_method = "Native"

        if ext == ".pdf":
            doc = fitz.open(file_path)
            page_count = max(1, len(doc))
            pages_text = [page.get_text("text") for page in doc]
            text = "\n".join(pages_text).strip()

            # Fallback to Tesseract OCR if PDF is scanned / image-only (< 50 chars/page)
            if len(text) < (50 * page_count):
                if TESSERACT_AVAILABLE:
                    ocr_pages = []
                    for page in doc:
                        pix = page.get_pixmap(dpi=300)
                        img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
                        ocr_pages.append(pytesseract.image_to_string(img))
                    text = "\n".join(ocr_pages).strip()
                    extraction_method = "Tesseract OCR (Scanned PDF)"
                else:
                    extraction_method = "Scanned PDF (Tesseract binary unavailable)"
            else:
                extraction_method = "PyMuPDF (Native PDF)"
            doc.close()

        elif ext == ".docx":
            document = docx.Document(file_path)
            chunks = [p.text for p in document.paragraphs if p.text.strip()]
            for table in document.tables:
                for row in table.rows:
                    chunks.append(" | ".join(cell.text.strip() for cell in row.cells if cell.text.strip()))
            text = "\n".join(chunks).strip()
            word_count = len(text.split())
            page_count = max(1, round(word_count / 450))
            extraction_method = "python-docx"

        elif ext in {".png", ".jpg", ".jpeg"}:
            if TESSERACT_AVAILABLE:
                text = pytesseract.image_to_string(Image.open(file_path)).strip()
                extraction_method = "Tesseract OCR (Image)"
            else:
                raise RuntimeError("pytesseract is not configured for image OCR.")
        else:
            raise ValueError(f"Unsupported file format: {ext}")

        return {
            "file_name": os.path.basename(file_path),
            "extraction_method": extraction_method,
            "page_count": page_count,
            "word_count": len(text.split()),
            "raw_text": text
        }

    def audit_resume(self, extracted: dict) -> dict:
        text = extracted["raw_text"]
        page_count = extracted["page_count"]

        # Rule 1: Mandatory Sections (35 pts)
        section_flags = {sec: bool(re.search(pat, text, re.I)) for sec, pat in self.section_patterns.items()}
        missing_sections = [sec for sec, present in section_flags.items() if not present]
        section_score = round((sum(section_flags.values()) / 4.0) * 35.0, 2)

        # Rule 2: Quantified Action Verbs (30 pts -> 10 pts per quantified bullet, max 3)
        lines = [ln.strip() for ln in text.splitlines() if len(ln.strip()) > 12]
        quantified_lines = [
            ln for ln in lines
            if self.action_verb_re.search(ln) and self.metric_re.search(ln)
        ]
        quant_score = round(min(30.0, (len(quantified_lines) / 3.0) * 30.0), 2)

        # Rule 3: Spelling & Grammar Accuracy (20 pts)
        # Filter lowercase prose words (skip capitalized proper nouns/names/colleges & URLs/emails)
        cleaned = re.sub(r"\S+@\S+|https?://\S+|www\.\S+", " ", text)
        prose_words = re.findall(r"\b[a-z]{4,}\b", cleaned)
        misspelled = sorted(list(self.spell.unknown(prose_words)))
        spelling_score = round(max(0.0, 20.0 - (len(misspelled) * 2.0)), 2)

        # Rule 4: Optimal Page Length (15 pts)
        if page_count in (1, 2):
            page_score = 15.0
        elif page_count == 3:
            page_score = 8.0
        else:
            page_score = 4.0

        total_score = round(section_score + quant_score + spelling_score + page_score, 2)
        weighted_contribution = round(total_score * 0.15, 2)  # 15% weight in final readiness score

        # Actionable feedback
        feedback = []
        if missing_sections:
            feedback.append(f"Add missing sections: {', '.join(missing_sections)}")
        if len(quantified_lines) < 3:
            feedback.append(f"Add {3 - len(quantified_lines)} more quantified impact bullets (Action Verb + Metric)")
        if misspelled:
            feedback.append(f"Fix spelling issues: {', '.join(misspelled[:5])}")
        if page_count > 2:
            feedback.append(f"Condense resume from {page_count} pages to 1–2 pages")
        if not feedback:
            feedback.append("Resume meets all structural, quantification, and formatting benchmarks.")

        return {
            "file_name": extracted["file_name"],
            "extraction_method": extracted["extraction_method"],
            "page_count": page_count,
            "section_score_35": section_score,
            "missing_sections": ", ".join(missing_sections) if missing_sections else "None",
            "quantified_bullets": len(quantified_lines),
            "quant_score_30": quant_score,
            "misspelled_count": len(misspelled),
            "misspelled_words": ", ".join(misspelled[:5]) if misspelled else "None",
            "spelling_score_20": spelling_score,
            "page_score_15": page_score,
            "resume_quality_score_100": total_score,
            "weighted_readiness_pts_15": weighted_contribution,
            "audit_recommendations": " | ".join(feedback)
        }


def generate_sample_resumes(sample_dir="data/raw/sample_resumes"):
    os.makedirs(sample_dir, exist_ok=True)

    # Sample 1: Strong Data/ML Resume (PDF)
    pdf1_text = """Aarav Sharma
B.Tech in Computer Science & Engineering | CGPA: 8.72/10
Email: aarav.sharma@college.edu | GitHub: github.com/aarav-ml

EDUCATION
B.Tech in Computer Science, RV College of Engineering (2022 - 2026) - CGPA: 8.72

TECHNICAL SKILLS
Languages & Databases: Python, SQL, C++, R
ML & Cloud: Scikit-Learn, PyTorch, Pandas, Docker, Git, AWS

PROJECTS
Predictive Equipment Failure Engine
- Engineered a gradient-boosted classifier on 85,000+ sensor records, improving fault recall by 26%.
- Deployed REST inference API with Docker, reducing response latency by 40% (under 45ms).

EXPERIENCE
Data Science Intern | FinPulse Analytics (May 2025 - July 2025)
- Automated daily ETL pipelines processing 1.5M transactions, saving 8 hours/week of manual effort.
"""
    doc1 = fitz.open()
    p1 = doc1.new_page()
    p1.insert_text((50, 50), pdf1_text, fontsize=10.5)
    doc1.save(os.path.join(sample_dir, "sample_strong_data_analyst.pdf"))
    doc1.close()

    # Sample 2: Strong Backend Developer Resume (DOCX)
    d2 = docx.Document()
    d2.add_heading("Priya Nair — Backend Software Engineer", level=1)
    d2.add_paragraph("Email: priya.nair@college.edu | CGPA: 8.45/10")
    d2.add_heading("Education", level=2)
    d2.add_paragraph("B.E. in Information Science, BMS College of Engineering (2022 - 2026)")
    d2.add_heading("Technical Skills", level=2)
    d2.add_paragraph("Java, Spring Boot, Python, PostgreSQL, REST APIs, Docker, Git, Linux")
    d2.add_heading("Projects", level=2)
    d2.add_paragraph("- Built a distributed URL shortener and rate limiter handling 12,000+ requests/sec with Redis.")
    d2.add_paragraph("- Optimized PostgreSQL indexing across 2M+ records, reducing query latency by 52%.")
    d2.add_heading("Internship Experience", level=2)
    d2.add_paragraph("- Developed 14 automated integration test suites, increasing backend code coverage by 31%.")
    d2.save(os.path.join(sample_dir, "sample_strong_backend_dev.docx"))

    # Sample 3: Weak Mechanical Resume with missing Experience, no metrics, and typos (PDF)
    pdf3_text = """Rohan Verma
B.E. Mechanical Enginering | CGPA: 7.10

SKILLS
AutoCAD, SolidWorks, GD&T, MATLAB

PROJECTS
Thermal Heat Exchanger Study
- Worked on cad modeling and basic simulation of shell and tube heat exchanger.
- Prepared project report and presentation for final evaluation.
"""
    doc3 = fitz.open()
    p3 = doc3.new_page()
    p3.insert_text((50, 50), pdf3_text, fontsize=10.5)
    doc3.save(os.path.join(sample_dir, "sample_weak_mechanical.pdf"))
    doc3.close()


if __name__ == "__main__":
    generate_sample_resumes()
    auditor = ResumeParserAndAuditor()

    resume_files = sorted(
        glob.glob("data/raw/sample_resumes/*.pdf") +
        glob.glob("data/raw/sample_resumes/*.docx")
    )

    audit_results = []
    for fpath in resume_files:
        extracted = auditor.extract_text(fpath)
        report = auditor.audit_resume(extracted)
        audit_results.append(report)

    df_audit = pd.DataFrame(audit_results)
    df_audit.to_csv("data/processed/phase2_step1_resume_audit_results.csv", index=False)

    print("\n=== PHASE 2 STEP 1: RESUME QUALITY AUDIT SUMMARY ===")
    cols = ["file_name", "extraction_method", "resume_quality_score_100", "weighted_readiness_pts_15", "audit_recommendations"]
    print(df_audit[cols].to_string(index=False))

