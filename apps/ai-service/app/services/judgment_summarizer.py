import os
import json
import logging
from typing import Dict, Any, List, Optional

from app.core.config import settings

logger = logging.getLogger("nyaya.judgment_summarizer")


class JudgmentSummarizer:
    """
    Automated Headnote and Judgment Summarization Engine.
    Produces comprehensive structured summaries:
      - Facts & Procedural History
      - Framed Legal Issues
      - Petitioner & Respondent Submissions
      - Judicial Rationale & Analysis (Court Reasoning)
      - Ratio Decidendi (Binding Principle of Law)
      - Decision Outcome & Dispositive Directions
      - Statutes & Provisions Cited
      - Precedents Applied, Distinguished, or Overruled
    """

    def __init__(
        self,
        judgments_dir: str = "data/legal-corpus/raw/supreme-court-judgments",
        judgments_dirs: Optional[List[str]] = None,
        model_name: Optional[str] = None,
        api_key: Optional[str] = None,
    ):
        self.judgments_dir = judgments_dir
        self.judgments_dirs = judgments_dirs or [
            judgments_dir,
            "data/legal-corpus/raw/high-court-judgments",
        ]
        self.model_name = model_name or settings.NVIDIA_CHAT_MODEL
        self.api_key = api_key if api_key is not None else settings.NVIDIA_API_KEY
        self._nvidia_service = None

    def _get_client(self):
        if self._nvidia_service is not None:
            return self._nvidia_service
        from app.services.nvidia import NvidiaClient, NvidiaGenerationService
        client = NvidiaClient(api_key=self.api_key)
        if not client.is_configured:
            return None
        self._nvidia_service = NvidiaGenerationService(client)
        return self._nvidia_service

    def find_local_judgment(self, identifier: str) -> Optional[Dict[str, Any]]:
        """Finds a judgment JSON record by case name, neutral citation, official citation, or file name."""
        clean_id = identifier.strip().lower()
        for d in self.judgments_dirs:
            if not os.path.exists(d):
                continue
            for f_name in os.listdir(d):
                if not f_name.endswith(".json"):
                    continue
                file_path = os.path.join(d, f_name)
                try:
                    with open(file_path, "r", encoding="utf-8") as f:
                        data = json.load(f)

                    # Matches by neutral citation, official citation, case name, or file stem
                    neutral = (data.get("neutralCitation") or "").lower()
                    official = (data.get("officialCitation") or "").lower()
                    case_name = (data.get("caseName") or "").lower()
                    f_stem = f_name.replace(".json", "").lower()

                    if (
                        clean_id == neutral
                        or clean_id == official
                        or clean_id in case_name
                        or clean_id == f_stem
                        or (clean_id.replace(" ", "_") in f_stem)
                    ):
                        return data
                except Exception as e:
                    logger.warning(f"Error reading judgment file {file_path}: {e}")
        return None

    def summarize_judgment(
        self,
        judgment_data: Optional[Dict[str, Any]] = None,
        judgment_identifier: Optional[str] = None,
    ) -> Dict[str, Any]:
        """
        Generates a structured headnote summary for a given judgment record.
        """
        data = judgment_data
        if not data and judgment_identifier:
            data = self.find_local_judgment(judgment_identifier)

        if not data:
            return {
                "success": False,
                "error": f"Judgment not found for identifier '{judgment_identifier}'",
            }

        case_name = data.get("caseName", "Untitled Judgment")
        court = data.get("court", "Supreme Court of India")
        neutral_cit = data.get("neutralCitation")
        official_cit = data.get("officialCitation")
        cit = neutral_cit or official_cit or "Unreported"
        judgment_date = data.get("judgmentDate", "")
        bench_members = data.get("benchMembers", [])
        facts = data.get("facts", "")
        issues = data.get("issues", [])
        args = data.get("arguments", {})
        petitioner_args = args.get("petitioners") or args.get("petitioner", "")
        respondent_args = args.get("respondents") or args.get("respondent", "")
        reasoning = data.get("courtReasoning", "")
        ratio = data.get("ratioDecidendi", "")
        decision_outcome = data.get("decisionOutcome", "")
        statutes = data.get("statutoryProvisionsCited", [])
        precedents = data.get("precedentsCited", [])
        authoritative_paras = data.get("authoritativeParagraphs", [])
        classification = data.get("precedentClassification", "binding")

        # Normalize submissions
        submissions = {
            "petitioner": petitioner_args or "Submissions on behalf of petitioner / appellant as per judicial record.",
            "respondent": respondent_args or "Submissions on behalf of respondent / state as per judicial record.",
        }

        # Format precedents applied / distinguished
        precedents_applied = []
        for p in precedents:
            precedents_applied.append({
                "caseName": p.get("caseName"),
                "citation": p.get("citation"),
                "treatment": p.get("treatment", "referred"),
                "relevanceNote": p.get("relevanceNote", ""),
            })

        summary = {
            "caseName": case_name,
            "court": court,
            "neutralCitation": neutral_cit,
            "officialCitation": official_cit,
            "citation": cit,
            "judgmentDate": judgment_date,
            "benchMembers": bench_members,
            "benchStrength": len(bench_members) if bench_members else 1,
            "precedentClassification": classification,
            "facts": facts,
            "issues": issues,
            "submissions": submissions,
            "courtReasoning": reasoning,
            "ratioDecidendi": ratio,
            "decisionOutcome": decision_outcome,
            "statutesCited": statutes,
            "precedentsApplied": precedents_applied,
            "authoritativeParagraphs": authoritative_paras,
            "summaryType": "HEADNOTE_STRUCTURED_SUMMARY",
            "isLiveGenerated": False,
        }

        # Try enhancing with NVIDIA Nemotron LLM if live client is available
        gen_service = self._get_client()
        if gen_service is not None and gen_service.is_live_ready:
            try:
                prompt = f"""You are a Supreme Court of India Law Reporter editor drafting an official headnote summary.
Base your summary SOLELY on the authoritative judgment data below. Do NOT invent legal principles or facts.

JUDGMENT METADATA:
Case: {case_name}
Court: {court}
Citation: {cit}
Date: {judgment_date}
Bench: {', '.join(bench_members)}

FACTS:
{facts}

ISSUES:
{chr(10).join(f"- {i}" for i in issues)}

REASONING:
{reasoning}

RATIO DECIDENDI:
{ratio}

DECISION OUTCOME:
{decision_outcome}

TASK:
Produce an enhanced executive headnote synthesis highlighting:
1. The primary constitutional or statutory controversy
2. The core ratio decidendi in authoritative legal terms
3. Practical guidance for trial courts and advocates.
"""
                res = gen_service.generate_text(prompt=prompt, model=self.model_name, temperature=0.15)
                if res and res.get("text"):
                    summary["executiveHeadnote"] = res["text"].strip()
                    summary["isLiveGenerated"] = True
                    summary["modelUsed"] = res.get("model") or self.model_name
            except Exception as e:
                logger.warning(f"Live NVIDIA Nemotron headnote enhancement skipped ({e}); using deterministic extraction.")

        if "executiveHeadnote" not in summary:
            summary["executiveHeadnote"] = (
                f"{case_name} ({cit}), decided by the {court} on {judgment_date}. "
                f"Held: {ratio} Decision: {decision_outcome}"
            )

        return {
            "success": True,
            "data": summary,
            "message": "Judgment summary generated successfully",
        }


default_judgment_summarizer = JudgmentSummarizer()
