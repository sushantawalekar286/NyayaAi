import csv
import hashlib
import io
import json
import os
import time
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple


DEFAULT_REPO_ROOT = Path(__file__).resolve().parents[4]

EXCLUDED_DIR_NAMES = {
    ".git",
    ".github",
    ".pytest_cache",
    ".venv",
    "venv",
    "env",
    "node_modules",
    "__pycache__",
    "dist",
    "build",
    "campus",
    "apps",
    "docs",
    "scratch",
    "storage",
}

SENSITIVE_EXTENSIONS = {".env", ".pem", ".key", ".pfx", ".p12"}

DATASET_LICENSES: Dict[str, Dict[str, Any]] = {
    "kaggle_sc_judgments": {
        "datasetId": "kaggle_sc_judgments",
        "datasetName": "Indian Supreme Court Judgments",
        "sourceUrl": "https://www.kaggle.com/datasets/vangap/indian-supreme-court-judgments",
        "licenseId": "CC BY-NC-SA 4.0",
        "attribution": "Indian Supreme Court Judgments dataset (public court records compiled on Kaggle under CC BY-NC-SA 4.0).",
        "commercialUseAllowed": False,
        "redistributionAllowed": False,
        "approvalRequired": True,
        "defaultApprovalStatus": "RESTRICTED_NON_COMMERCIAL",
    },
    "indic_legal_qa": {
        "datasetId": "indic_legal_qa",
        "datasetName": "IndicLegalQA",
        "sourceUrl": "https://huggingface.co/datasets/L-NLProc/IndicLegalQA",
        "licenseId": "CC BY 4.0",
        "attribution": "IndicLegalQA Dataset (CC BY 4.0 — attribution required; secondary QA reference, not binding primary authority).",
        "commercialUseAllowed": True,
        "redistributionAllowed": False,
        "approvalRequired": False,
        "defaultApprovalStatus": "APPROVED_WITH_ATTRIBUTION",
    },
}


def resolve_repo_root(repo_root: Optional[Path] = None) -> Path:
    return Path(repo_root).resolve() if repo_root else DEFAULT_REPO_ROOT


def _is_excluded_path(path: Path, root: Path) -> bool:
    try:
        rel_parts = path.resolve().relative_to(root.resolve()).parts
    except ValueError:
        return True
    if any(part in EXCLUDED_DIR_NAMES for part in rel_parts):
        return True
    name_lower = path.name.lower()
    if name_lower == ".env" or name_lower.startswith(".env.") or path.suffix.lower() in SENSITIVE_EXTENSIONS:
        return True
    return False


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def _normalize_qa_item(raw: Dict[str, Any], variant: str, idx: int) -> Dict[str, Any]:
    case_name = str(raw.get("case_name") or "").strip()
    judgment_date = str(raw.get("judgment_date") or raw.get("judgement_date") or "").strip() or None
    question = str(raw.get("question") or "").strip()
    answer = str(raw.get("answer") or "").strip()
    reference_pdf = str(raw.get("reference_pdf") or "").strip() or None
    return {
        "sourceIndex": idx,
        "variant": variant,
        "caseName": case_name,
        "judgmentDate": judgment_date,
        "question": question,
        "answer": answer,
        "referencePdf": reference_pdf,
        "rawKeys": sorted(raw.keys()),
    }


class SupremeCourtKBDiscoveryService:
    """
    Discovers and validates downloaded Supreme Court Judgment & IndicLegalQA datasets
    under the NyayaAI repository root while excluding source code, secrets, and `campus/`.
    """

    def __init__(self, repo_root: Optional[Path] = None):
        self.repo_root = resolve_repo_root(repo_root)
        self.report_path = self.repo_root / "data" / "legal-corpus" / "metadata" / "dataset-discovery-report.json"

    def _find_candidate_files(self) -> Dict[str, List[Path]]:
        found: Dict[str, List[Path]] = {
            "archive_zips": [],
            "judgments_csvs": [],
            "pdf_dirs": [],
            "indic_10k": [],
            "indic_revised": [],
            "indic_zips": [],
        }
        for dirpath, dirnames, filenames in os.walk(self.repo_root):
            cur = Path(dirpath)
            dirnames[:] = [
                d for d in dirnames
                if d not in EXCLUDED_DIR_NAMES and not d.startswith(".")
            ]
            if cur != self.repo_root and _is_excluded_path(cur, self.repo_root):
                dirnames[:] = []
                continue

            if cur.name.lower() == "pdfs":
                found["pdf_dirs"].append(cur)

            for fname in filenames:
                fpath = cur / fname
                if _is_excluded_path(fpath, self.repo_root):
                    continue
                lower = fname.lower()
                if lower == "archive.zip":
                    found["archive_zips"].append(fpath)
                elif lower == "judgments.csv":
                    found["judgments_csvs"].append(fpath)
                elif lower == "indiclegalqa dataset_10k.json":
                    found["indic_10k"].append(fpath)
                elif lower == "indiclegalqa dataset_10k_revised.json":
                    found["indic_revised"].append(fpath)
                elif lower == "indiclegalqa dataset.zip":
                    found["indic_zips"].append(fpath)
        return found

    def inspect_supreme_court_dataset(
        self,
        archive_path: Optional[Path] = None,
        csv_path: Optional[Path] = None,
        pdfs_dir: Optional[Path] = None,
    ) -> Dict[str, Any]:
        """
        Streams `archive.zip` or extracted CSV/PDF directory to build an accurate discovery summary
        without extracting gigabytes into RAM or disk.
        """
        if archive_path and archive_path.is_file():
            return self._inspect_sc_zip(archive_path)
        if csv_path and csv_path.is_file() and pdfs_dir and pdfs_dir.is_dir():
            return self._inspect_sc_dir(csv_path, pdfs_dir)
        return {
            "datasetId": "kaggle_sc_judgments",
            "found": False,
            "error": "Neither archive.zip nor extracted judgments.csv + pdfs/ was located.",
            "license": DATASET_LICENSES["kaggle_sc_judgments"],
        }

    def _inspect_sc_zip(self, archive_path: Path) -> Dict[str, Any]:
        with zipfile.ZipFile(archive_path, "r") as zf:
            infos = zf.infolist()
            csv_infos = [i for i in infos if i.filename.lower().endswith(".csv")]
            pdf_infos = [i for i in infos if i.filename.lower().endswith(".pdf")]

            pdf_by_basename: Dict[str, zipfile.ZipInfo] = {}
            duplicate_basenames: List[str] = []
            zero_byte_pdfs = 0
            dash0_pdfs = 0
            total_uncompressed_bytes = 0

            for info in pdf_infos:
                total_uncompressed_bytes += info.file_size
                if info.file_size == 0:
                    zero_byte_pdfs += 1
                bn = os.path.basename(info.filename)
                if bn.startswith("-0___"):
                    dash0_pdfs += 1
                if bn in pdf_by_basename:
                    duplicate_basenames.append(info.filename)
                else:
                    pdf_by_basename[bn] = info

            csv_stats = {
                "found": bool(csv_infos),
                "filename": csv_infos[0].filename if csv_infos else None,
                "sizeBytes": csv_infos[0].file_size if csv_infos else 0,
                "headers": [],
                "rowCount": 0,
                "matchedCsvRows": 0,
                "uniqueMatchedPdfs": 0,
                "duplicatePdfRefsInCsv": 0,
                "unmatchedCsvRows": 0,
                "orphanPdfsWithoutCsv": len(pdf_by_basename),
                "missingOrDash0DiaryRows": 0,
                "duplicateDiaryGroups": 0,
                "languages": {},
                "judgmentTypes": {},
                "sampleUnmatchedCsvRows": [],
            }

            if csv_infos:
                with zf.open(csv_infos[0], "r") as raw_csv:
                    reader = csv.DictReader(io.TextIOWrapper(raw_csv, encoding="utf-8", errors="replace"))
                    csv_stats["headers"] = list(reader.fieldnames or [])
                    seen_pdfs = set()
                    diary_counts: Dict[str, int] = {}
                    for idx, row in enumerate(reader):
                        csv_stats["rowCount"] += 1
                        diary = (row.get("diary_no") or "").strip()
                        if not diary or diary == "-0":
                            csv_stats["missingOrDash0DiaryRows"] += 1
                        else:
                            diary_counts[diary] = diary_counts.get(diary, 0) + 1

                        lang = (row.get("language") or "").strip() or "EN_OR_UNSPECIFIED"
                        csv_stats["languages"][lang] = csv_stats["languages"].get(lang, 0) + 1

                        jtype = (row.get("Judgement_type") or "").strip() or "UNKNOWN"
                        csv_stats["judgmentTypes"][jtype] = csv_stats["judgmentTypes"].get(jtype, 0) + 1

                        temp_link = (row.get("temp_link") or "").strip()
                        cand = f"{diary or '-0'}___{temp_link.replace('/', '__')}"
                        matched_name = cand if cand in pdf_by_basename else (temp_link if temp_link in pdf_by_basename else None)
                        if matched_name:
                            csv_stats["matchedCsvRows"] += 1
                            if matched_name in seen_pdfs:
                                csv_stats["duplicatePdfRefsInCsv"] += 1
                            seen_pdfs.add(matched_name)
                        else:
                            csv_stats["unmatchedCsvRows"] += 1
                            if len(csv_stats["sampleUnmatchedCsvRows"]) < 15:
                                csv_stats["sampleUnmatchedCsvRows"].append({
                                    "csvRowIndex": idx,
                                    "diaryNo": diary or None,
                                    "caseNo": (row.get("case_no") or "").strip() or None,
                                    "tempLink": temp_link or None,
                                    "judgmentDates": (row.get("judgment_dates") or "").strip() or None,
                                })

                    csv_stats["uniqueMatchedPdfs"] = len(seen_pdfs)
                    csv_stats["orphanPdfsWithoutCsv"] = len(pdf_by_basename) - len(seen_pdfs)
                    csv_stats["duplicateDiaryGroups"] = sum(1 for c in diary_counts.values() if c > 1)

        return {
            "datasetId": "kaggle_sc_judgments",
            "found": True,
            "storageMode": "zip_archive",
            "path": str(archive_path.relative_to(self.repo_root)).replace("\\", "/"),
            "archiveSizeBytes": archive_path.stat().st_size,
            "uncompressedPdfBytes": total_uncompressed_bytes,
            "totalPdfCount": len(pdf_infos),
            "uniquePdfBasenameCount": len(pdf_by_basename),
            "duplicateArchiveFilenamesCount": len(duplicate_basenames),
            "zeroBytePdfCount": zero_byte_pdfs,
            "dash0PrefixPdfCount": dash0_pdfs,
            "csv": csv_stats,
            "license": DATASET_LICENSES["kaggle_sc_judgments"],
        }

    def _inspect_sc_dir(self, csv_path: Path, pdfs_dir: Path) -> Dict[str, Any]:
        pdf_files = list(pdfs_dir.glob("*.pdf"))
        pdf_by_name = {p.name: p.stat().st_size for p in pdf_files}
        zero_byte = sum(1 for sz in pdf_by_name.values() if sz == 0)
        dash0 = sum(1 for name in pdf_by_name if name.startswith("-0___"))
        total_bytes = sum(pdf_by_name.values())

        with open(csv_path, "r", encoding="utf-8", errors="replace") as f:
            reader = csv.DictReader(f)
            headers = list(reader.fieldnames or [])
            rows = list(reader)

        seen_pdfs = set()
        matched = 0
        unmatched = 0
        for row in rows:
            diary = (row.get("diary_no") or "").strip() or "-0"
            temp_link = (row.get("temp_link") or "").strip()
            cand = f"{diary}___{temp_link.replace('/', '__')}"
            if cand in pdf_by_name:
                matched += 1
                seen_pdfs.add(cand)
            else:
                unmatched += 1

        return {
            "datasetId": "kaggle_sc_judgments",
            "found": True,
            "storageMode": "directory",
            "path": str(pdfs_dir.relative_to(self.repo_root)).replace("\\", "/"),
            "csvPath": str(csv_path.relative_to(self.repo_root)).replace("\\", "/"),
            "uncompressedPdfBytes": total_bytes,
            "totalPdfCount": len(pdf_files),
            "zeroBytePdfCount": zero_byte,
            "dash0PrefixPdfCount": dash0,
            "csv": {
                "found": True,
                "headers": headers,
                "rowCount": len(rows),
                "matchedCsvRows": matched,
                "uniqueMatchedPdfs": len(seen_pdfs),
                "unmatchedCsvRows": unmatched,
                "orphanPdfsWithoutCsv": len(pdf_by_name) - len(seen_pdfs),
            },
            "license": DATASET_LICENSES["kaggle_sc_judgments"],
        }

    def inspect_indic_legal_qa(
        self,
        json_10k_path: Optional[Path],
        json_revised_path: Optional[Path],
        qa_zip_paths: Optional[List[Path]] = None,
    ) -> Dict[str, Any]:
        """Inspects both IndicLegalQA JSON files and checks overlap, schema differences, and zip duplicates."""
        files_info: Dict[str, Any] = {}
        items_10k: List[Dict[str, Any]] = []
        items_rev: List[Dict[str, Any]] = []

        if json_10k_path and json_10k_path.is_file():
            with open(json_10k_path, "r", encoding="utf-8") as f:
                raw_10k = json.load(f)
            keys_10k = sorted({k for row in raw_10k for k in row.keys()})
            items_10k = [_normalize_qa_item(r, "10K", i) for i, r in enumerate(raw_10k)]
            files_info["original_10k"] = {
                "path": str(json_10k_path.relative_to(self.repo_root)).replace("\\", "/"),
                "sizeBytes": json_10k_path.stat().st_size,
                "sha256": _sha256_file(json_10k_path),
                "recordCount": len(items_10k),
                "uniqueCaseCount": len({x["caseName"] for x in items_10k if x["caseName"]}),
                "schemaKeys": keys_10k,
                "recordsWithReferencePdf": sum(1 for x in items_10k if x["referencePdf"]),
            }

        if json_revised_path and json_revised_path.is_file():
            with open(json_revised_path, "r", encoding="utf-8") as f:
                raw_rev = json.load(f)
            keys_rev = sorted({k for row in raw_rev for k in row.keys()})
            items_rev = [_normalize_qa_item(r, "10K_Revised", i) for i, r in enumerate(raw_rev)]
            files_info["revised_10k"] = {
                "path": str(json_revised_path.relative_to(self.repo_root)).replace("\\", "/"),
                "sizeBytes": json_revised_path.stat().st_size,
                "sha256": _sha256_file(json_revised_path),
                "recordCount": len(items_rev),
                "uniqueCaseCount": len({x["caseName"] for x in items_rev if x["caseName"]}),
                "schemaKeys": keys_rev,
                "recordsWithReferencePdf": sum(1 for x in items_rev if x["referencePdf"]),
            }

        duplicate_archives: List[Dict[str, Any]] = []
        disk_hashes = {
            info.get("sha256"): key for key, info in files_info.items() if info.get("sha256")
        }
        for zp in qa_zip_paths or []:
            if not zp.is_file():
                continue
            entries = []
            with zipfile.ZipFile(zp, "r") as zf:
                for zi in zf.infolist():
                    if zi.is_dir():
                        continue
                    ehash = hashlib.sha256(zf.read(zi)).hexdigest()
                    entries.append({
                        "entryName": zi.filename,
                        "sizeBytes": zi.file_size,
                        "sha256": ehash,
                        "identicalToLooseFile": disk_hashes.get(ehash),
                    })
            duplicate_archives.append({
                "path": str(zp.relative_to(self.repo_root)).replace("\\", "/"),
                "sizeBytes": zp.stat().st_size,
                "entries": entries,
            })

        map_10k = {(x["caseName"], x["question"]): x for x in items_10k}
        map_rev = {(x["caseName"], x["question"]): x for x in items_rev}
        cases_10k = {x["caseName"] for x in items_10k if x["caseName"]}
        cases_rev = {x["caseName"] for x in items_rev if x["caseName"]}

        overlap_keys = set(map_10k.keys()) & set(map_rev.keys())
        identical_qa = sum(1 for k in overlap_keys if map_10k[k]["answer"] == map_rev[k]["answer"])
        revised_answer_differs = len(overlap_keys) - identical_qa

        return {
            "datasetId": "indic_legal_qa",
            "found": bool(files_info),
            "files": files_info,
            "duplicateArchives": duplicate_archives,
            "overlapAnalysis": {
                "uniqueCasesIn10K": len(cases_10k),
                "uniqueCasesInRevised": len(cases_rev),
                "overlappingCases": len(cases_10k & cases_rev),
                "casesOnlyIn10K": len(cases_10k - cases_rev),
                "casesOnlyInRevised": len(cases_rev - cases_10k),
                "uniqueCaseQuestionPairs10K": len(map_10k),
                "uniqueCaseQuestionPairsRevised": len(map_rev),
                "overlappingCaseQuestionPairs": len(overlap_keys),
                "identicalAnswerPairs": identical_qa,
                "revisedAnswerDiffersPairs": revised_answer_differs,
                "mergedUniqueCaseQuestionPairs": len(set(map_10k.keys()) | set(map_rev.keys())),
                "schemaDifferences": [
                    "10K uses `judgment_date` (and occasionally `judgement_date` + `reference_pdf`), while Revised uses `judgement_date` consistently and omits `reference_pdf`."
                ],
            },
            "license": DATASET_LICENSES["indic_legal_qa"],
        }

    def discover_all(self, save_report: bool = True) -> Dict[str, Any]:
        started = time.time()
        candidates = self._find_candidate_files()

        sc_report = self.inspect_supreme_court_dataset(
            archive_path=candidates["archive_zips"][0] if candidates["archive_zips"] else None,
            csv_path=candidates["judgments_csvs"][0] if candidates["judgments_csvs"] else None,
            pdfs_dir=candidates["pdf_dirs"][0] if candidates["pdf_dirs"] else None,
        )
        qa_report = self.inspect_indic_legal_qa(
            json_10k_path=candidates["indic_10k"][0] if candidates["indic_10k"] else None,
            json_revised_path=candidates["indic_revised"][0] if candidates["indic_revised"] else None,
            qa_zip_paths=candidates["indic_zips"],
        )

        report = {
            "generatedAt": datetime.now(timezone.utc).isoformat(),
            "repoRoot": str(self.repo_root).replace("\\", "/"),
            "excludedDirectories": sorted(EXCLUDED_DIR_NAMES),
            "datasetsDiscovered": sum(1 for item in (sc_report, qa_report) if item.get("found")),
            "supremeCourtJudgments": sc_report,
            "indicLegalQA": qa_report,
            "elapsedSeconds": round(time.time() - started, 2),
        }

        if save_report:
            self.report_path.parent.mkdir(parents=True, exist_ok=True)
            with open(self.report_path, "w", encoding="utf-8") as f:
                json.dump(report, f, indent=2, ensure_ascii=False)

        return report


default_sc_kb_discovery_service = SupremeCourtKBDiscoveryService()
