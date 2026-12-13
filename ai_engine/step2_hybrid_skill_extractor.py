import os
import re
import json
import time
import glob
import spacy
import pandas as pd
from rapidfuzz import fuzz
from pydantic import BaseModel, Field
from typing import List, Optional
from dotenv import load_dotenv

load_dotenv(override=True)

# Import Step 1 multi-format parser
from step1_resume_parser_auditor import ResumeParserAndAuditor

try:
    from google import genai
    from google.genai import types
    GENAI_AVAILABLE = True
except ImportError:
    GENAI_AVAILABLE = False


class ExtractedResumeProfile(BaseModel):
    candidate_name: str
    degree_branch: str
    institution: str
    cgpa: Optional[float] = None
    technical_skills: List[str] = Field(default_factory=list)
    soft_skills: List[str] = Field(default_factory=list)
    projects: List[str] = Field(default_factory=list)
    certifications: List[str] = Field(default_factory=list)


class HybridSkillEntityExtractor:
    def __init__(self, ontology_path="data/raw/skill_ontology.csv"):
        self.nlp = spacy.load("en_core_web_sm")
        self.df_ont = pd.read_csv(ontology_path)
        self.skill_records = self._build_ontology_lookup()

    def _build_ontology_lookup(self):
        records = []
        for _, row in self.df_ont.iterrows():
            canonical = str(row["canonical_skill"]).strip()
            stype = str(row["skill_type"]).strip()
            aliases = [canonical]
            if "aliases" in row and pd.notna(row["aliases"]):
                aliases.extend([a.strip() for a in str(row["aliases"]).split("|") if a.strip()])
                aliases.extend([a.strip() for a in str(row["aliases"]).split(",") if a.strip()])
            aliases = sorted(set(aliases), key=len, reverse=True)
            records.append({
                "canonical_skill": canonical,
                "skill_type": stype,
                "aliases": aliases
            })
        return records

    def _extract_entities_spacy_regex(self, text: str) -> dict:
        doc = self.nlp(text[:15000])
        lines = [ln.strip() for ln in text.splitlines() if ln.strip()]

        candidate_name = "Unknown"
        for ent in doc.ents:
            if ent.label_ == "PERSON" and len(ent.text.split()) in (2, 3):
                candidate_name = ent.text.strip()
                break
        if candidate_name == "Unknown" and lines:
            candidate_name = re.split(r"[?\-|]", lines[0])[0].strip()

        institution = "Not Specified"
        for ent in doc.ents:
            if ent.label_ == "ORG" and re.search(r"(college|university|institute|school|academy|iit|nit|iiit)", ent.text, re.I):
                institution = ent.text.strip()
                break

        deg_match = re.search(
            r"((?:B\.?\s?Tech|B\.?\s?E\.?|M\.?\s?Tech|B\.?\s?Sc|Bachelor\s+of\s+(?:Technology|Engineering))[^\n,|]*)",
            text, re.I
        )
        degree_branch = deg_match.group(1).strip() if deg_match else "Engineering Graduate"

        cgpa = None
        cgpa_match = re.search(r"(?:CGPA|GPA)\s*[:\-]?\s*(\d{1,2}\.\d{1,2})(?:\s*/\s*10)?", text, re.I)
        if cgpa_match:
            val = float(cgpa_match.group(1))
            if 0.0 < val <= 10.0:
                cgpa = val

        projects = []
        certifications = []
        current_sec = None
        for ln in lines:
            low = ln.lower()
            if re.match(r"^(projects|academic projects|personal projects|capstone)\b", low):
                current_sec = "projects"
                continue
            elif re.match(r"^(certifications?|licenses?|achievements|courses)\b", low):
                current_sec = "certifications"
                continue
            elif re.match(r"^(education|skills|technical skills|experience|internship|work experience)\b", low):
                current_sec = None
                continue

            if current_sec == "projects" and len(ln) > 10:
                projects.append(ln.lstrip("-?* ").strip())
            elif current_sec == "certifications" and len(ln) > 6:
                certifications.append(ln.lstrip("-?* ").strip())

        return {
            "candidate_name": candidate_name,
            "degree_branch": degree_branch,
            "institution": institution,
            "cgpa": cgpa,
            "projects": projects[:8],
            "certifications": certifications[:6]
        }

    def _match_skills_rapidfuzz(self, text: str) -> tuple:
        text_lower = text.lower()
        tokens = re.findall(r"[a-zA-Z0-9\+\#/\-\.&]+", text_lower)
        ngrams = set(tokens)
        for n in (2, 3, 4):
            ngrams.update(" ".join(tokens[i:i+n]) for i in range(len(tokens) - n + 1))

        matched_tech = set()
        matched_soft = set()

        for rec in self.skill_records:
            canonical = rec["canonical_skill"]
            stype = rec["skill_type"]
            found = False

            for alias in rec["aliases"]:
                alias_low = alias.lower()
                pat = r"(?<![a-zA-Z0-9\+\#])" + re.escape(alias_low) + r"(?![a-zA-Z0-9\+\#])"
                if re.search(pat, text_lower):
                    found = True
                    break

                if len(alias_low) >= 6:
                    for ng in ngrams:
                        if abs(len(ng) - len(alias_low)) <= 3:
                            if fuzz.token_sort_ratio(alias_low, ng) >= 88:
                                found = True
                                break
                if found:
                    break

            if found:
                if stype.lower() == "soft":
                    matched_soft.add(canonical)
                else:
                    matched_tech.add(canonical)

        return sorted(matched_tech), sorted(matched_soft)

    def _llm_json_refine(self, text: str, base_profile: dict) -> dict:
        api_key = os.environ.get("GEMINI_API_KEY")
        if not (GENAI_AVAILABLE and api_key):
            base_profile["extraction_pipeline"] = "spaCy NER + RapidFuzz Ontology"
            return base_profile

        try:
            client = genai.Client(api_key=api_key, http_options={'timeout': 6.0})
            allowed_skills = [r["canonical_skill"] for r in self.skill_records]
            prompt = (
                "Extract structured resume entities in JSON. Map technical and soft skills ONLY to exact names "
                f"from this canonical ontology list when applicable: {allowed_skills}.\n\nResume Text:\n{text[:8000]}"
            )

            response = None
            last_err = None
            used_model = None
            for mdl in ("gemini-2.5-flash", "gemini-2.5-flash-lite"):
                for attempt in range(1):
                    try:
                        response = client.models.generate_content(
                            model=mdl,
                            contents=prompt,
                            config=types.GenerateContentConfig(
                                response_mime_type="application/json",
                                response_schema=ExtractedResumeProfile,
                                temperature=0.1,
                            ),
                        )
                        used_model = mdl
                        break
                    except Exception as err:
                        last_err = err
                        time.sleep(1.5 * (attempt + 1))
                if response is not None:
                    break

            if response is None:
                raise last_err

            llm_data = json.loads(response.text)
            valid_set = set(allowed_skills)
            tech_union = sorted(set(base_profile["technical_skills"]) | (set(llm_data.get("technical_skills", [])) & valid_set))
            soft_union = sorted(set(base_profile["soft_skills"]) | (set(llm_data.get("soft_skills", [])) & valid_set))

            base_profile.update({
                "candidate_name": llm_data.get("candidate_name") or base_profile["candidate_name"],
                "degree_branch": llm_data.get("degree_branch") or base_profile["degree_branch"],
                "institution": llm_data.get("institution") or base_profile["institution"],
                "cgpa": llm_data.get("cgpa") if llm_data.get("cgpa") is not None else base_profile["cgpa"],
                "technical_skills": tech_union,
                "soft_skills": soft_union,
                "projects": llm_data.get("projects") or base_profile["projects"],
                "certifications": llm_data.get("certifications") or base_profile["certifications"],
                "extraction_pipeline": f"spaCy + RapidFuzz + Gemini ({used_model})"
            })
        except Exception as e:
            base_profile["extraction_pipeline"] = f"spaCy + RapidFuzz (LLM fallback: {type(e).__name__})"

        return base_profile

    def extract_profile(self, file_path: str, extracted_dict: dict) -> dict:
        text = extracted_dict["raw_text"]
        entities = self._extract_entities_spacy_regex(text)
        tech_skills, soft_skills = self._match_skills_rapidfuzz(text)

        profile = {
            "file_name": os.path.basename(file_path),
            **entities,
            "technical_skills": tech_skills,
            "soft_skills": soft_skills,
        }
        return self._llm_json_refine(text, profile)


if __name__ == "__main__":
    parser = ResumeParserAndAuditor()
    extractor = HybridSkillEntityExtractor()

    resume_files = sorted(
        glob.glob("data/raw/sample_resumes/*.pdf") +
        glob.glob("data/raw/sample_resumes/*.docx")
    )

    profiles = []
    flat_rows = []
    for fpath in resume_files:
        extracted = parser.extract_text(fpath)
        profile = extractor.extract_profile(fpath, extracted)
        profiles.append(profile)
        flat_rows.append({
            "file_name": profile["file_name"],
            "candidate_name": profile["candidate_name"],
            "degree_branch": profile["degree_branch"],
            "cgpa": profile["cgpa"],
            "tech_skill_count": len(profile["technical_skills"]),
            "technical_skills": "; ".join(profile["technical_skills"]),
            "soft_skills": "; ".join(profile["soft_skills"]),
            "projects_count": len(profile["projects"]),
            "extraction_pipeline": profile["extraction_pipeline"]
        })

    with open("data/processed/phase2_step2_extracted_profiles.json", "w", encoding="utf-8") as jf:
        json.dump(profiles, jf, indent=2)

    df_profiles = pd.DataFrame(flat_rows)
    df_profiles.to_csv("data/processed/phase2_step2_extracted_profiles.csv", index=False)

    print("\n=== PHASE 2 STEP 2: HYBRID SKILL & ENTITY EXTRACTION ===")
    print(df_profiles[["file_name", "candidate_name", "cgpa", "technical_skills", "extraction_pipeline"]].to_string(index=False))
