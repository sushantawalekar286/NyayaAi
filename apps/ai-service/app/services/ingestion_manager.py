import os
import json
import time
from typing import Dict, Any, List, Optional
from app.services.pdf_extractor import extract_pdf_content
from app.services.text_cleaner import clean_document_extracted_data
from app.services.statute_parser import parse_statute_document
from app.services.chunker import create_corpus_chunks


def run_ingestion_pipeline(
    source_ids: Optional[List[str]] = None,
    dry_run: bool = False,
    metadata_path: str = "data/legal-corpus/metadata/legal-sources.json",
    extracted_dir: str = "data/legal-corpus/processed/extracted-text",
    cleaned_dir: str = "data/legal-corpus/processed/cleaned-text",
    chunks_dir: str = "data/legal-corpus/processed/chunks",
    report_path: str = "data/legal-corpus/metadata/ingestion-report.json",
) -> Dict[str, Any]:
    """
    Executes the legal PDF extraction, cleaning, parsing, and chunking pipeline.
    Supports dry-run, single-document, and batch processing modes.
    """
    start_time = time.time()
    os.makedirs(extracted_dir, exist_ok=True)
    os.makedirs(cleaned_dir, exist_ok=True)
    os.makedirs(chunks_dir, exist_ok=True)

    if not os.path.exists(metadata_path):
        return {
            "success": False,
            "error": f"Sources metadata file not found: {metadata_path}",
        }

    with open(metadata_path, "r", encoding="utf-8") as f:
        meta_data = json.load(f)

    all_sources = meta_data.get("sources", [])
    if source_ids:
        target_sources = [s for s in all_sources if s.get("sourceId") in source_ids]
    else:
        target_sources = all_sources

    results: List[Dict[str, Any]] = []
    total_sections_overall = 0
    total_chunks_overall = 0
    total_chars_overall = 0

    for src in target_sources:
        sid = src.get("sourceId")
        pdf_path = src.get("relativeFilePath")
        act_name = src.get("actName")

        print(f"[{'DRY-RUN' if dry_run else 'INGEST'}] Processing {sid} ({pdf_path})...")

        try:
            # 1. Extract content
            extraction = extract_pdf_content(pdf_path)
            if not extraction.get("valid"):
                results.append({
                    "sourceId": sid,
                    "actName": act_name,
                    "status": "failed",
                    "error": extraction.get("error", "Extraction failed"),
                })
                continue

            extraction["source_id"] = sid
            total_chars_overall += extraction.get("total_characters", 0)

            # 2. Clean content
            cleaned = clean_document_extracted_data(extraction)

            # 3. Parse statute provisions
            parsed = parse_statute_document(cleaned, src)
            total_sections_overall += parsed.get("successfullyParsed", 0)

            # 4. Chunk sections
            chunks_summary = create_corpus_chunks(parsed, output_dir=chunks_dir if not dry_run else "data/legal-corpus/processed/chunks")
            total_chunks_overall += chunks_summary.get("total_chunks", 0)

            # Save intermediate files if not dry run
            if not dry_run:
                # Save extracted text JSON
                extracted_file = os.path.join(extracted_dir, f"{sid}_extracted.json")
                with open(extracted_file, "w", encoding="utf-8") as ef:
                    json.dump(extraction, ef, ensure_ascii=False)

                # Save cleaned text JSON
                cleaned_file = os.path.join(cleaned_dir, f"{sid}_cleaned.json")
                with open(cleaned_file, "w", encoding="utf-8") as cf:
                    json.dump(cleaned, cf, ensure_ascii=False)

                # Update status in source item
                src["ingestionStatus"] = "chunked"
                src["totalChunks"] = chunks_summary.get("total_chunks", 0)

            results.append({
                "sourceId": sid,
                "actName": act_name,
                "status": "success",
                "pageCount": extraction.get("page_count", 0),
                "isScanned": extraction.get("is_scanned", False),
                "sectionsDetected": parsed.get("totalSectionsDetected", 0),
                "sectionsParsed": parsed.get("successfullyParsed", 0),
                "requiresManualReview": parsed.get("requiresManualReview", 0),
                "incompleteSections": parsed.get("incompleteOrEmpty", 0),
                "chunksGenerated": chunks_summary.get("total_chunks", 0),
            })

        except Exception as e:
            results.append({
                "sourceId": sid,
                "actName": act_name,
                "status": "failed",
                "error": str(e),
            })

    elapsed_seconds = round(time.time() - start_time, 2)

    report = {
        "executionMode": "dry_run" if dry_run else "live",
        "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "durationSeconds": elapsed_seconds,
        "totalSourcesProcessed": len(results),
        "totalSectionsExtracted": total_sections_overall,
        "totalChunksGenerated": total_chunks_overall,
        "totalCharactersProcessed": total_chars_overall,
        "results": results,
    }

    if not dry_run:
        with open(report_path, "w", encoding="utf-8") as rf:
            json.dump(report, rf, indent=2, ensure_ascii=False)

        # Update metadata file with chunked statuses
        with open(metadata_path, "w", encoding="utf-8") as mf:
            json.dump(meta_data, mf, indent=2, ensure_ascii=False)

    return report


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description="Legal Corpus Ingestion Pipeline")
    parser.add_argument("--all", action="store_true", help="Process all legal sources in catalog")
    parser.add_argument("--dry-run", action="store_true", help="Execute without modifying files on disk")
    parser.add_argument("--source-id", type=str, help="Process a single source ID")

    args = parser.parse_args()

    target_ids = [args.source_id] if args.source_id else None
    print(f"Starting Ingestion Pipeline (dry_run={args.dry_run}, target_ids={target_ids})...")
    summary = run_ingestion_pipeline(source_ids=target_ids, dry_run=args.dry_run)
    print(f"Ingestion completed in {summary.get('durationSeconds')}s.")
    print(f"Total Sources: {summary.get('totalSourcesProcessed')}")
    print(f"Total Sections Extracted: {summary.get('totalSectionsExtracted')}")
    print(f"Total Chunks Generated: {summary.get('totalChunksGenerated')}")

