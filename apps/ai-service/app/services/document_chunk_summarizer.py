import logging
from typing import Dict, Any, List, Tuple

logger = logging.getLogger("nyaya.document_chunk_summarizer")


class DocumentChunkSummarizer:
    """
    Long-document chunk partitioning and hierarchical map-reduce summarization manager.
    Respects model context limits while preserving page and paragraph boundaries.
    """

    def __init__(
        self,
        target_chunk_chars: int = 15000,
        max_chunk_chars: int = 25000,
    ):
        self.target_chunk_chars = target_chunk_chars
        self.max_chunk_chars = max_chunk_chars

    def partition_into_chunks(
        self,
        paragraphs: List[Dict[str, Any]],
        pages: List[Dict[str, Any]],
    ) -> List[Dict[str, Any]]:
        """
        Groups paragraphs into controlled chunks that respect paragraph boundaries
        and preserve exact page numbers.
        """
        if not paragraphs:
            # Fallback to pages if paragraphs are empty
            if pages:
                return [
                    {
                        "chunkIndex": idx,
                        "text": p.get("text", ""),
                        "pageNumbers": [p.get("pageNumber", idx + 1)],
                        "paragraphCount": 1,
                        "charCount": len(p.get("text", "")),
                    }
                    for idx, p in enumerate(pages)
                ]
            return []

        chunks: List[Dict[str, Any]] = []
        current_paras: List[str] = []
        current_pages: set = set()
        current_char_count = 0

        for para in paragraphs:
            text = (para.get("text") or "").strip()
            if not text:
                continue

            page_num = para.get("pageNumber", 1)
            para_len = len(text)

            # If adding this paragraph exceeds target chunk size and we have accumulated enough text
            if current_char_count + para_len > self.target_chunk_chars and current_char_count > 0:
                chunks.append({
                    "chunkIndex": len(chunks),
                    "text": "\n\n".join(current_paras),
                    "pageNumbers": sorted(list(current_pages)),
                    "paragraphCount": len(current_paras),
                    "charCount": current_char_count,
                })
                current_paras = [text]
                current_pages = {page_num}
                current_char_count = para_len
            else:
                current_paras.append(text)
                current_pages.add(page_num)
                current_char_count += para_len

        # Append trailing chunk
        if current_paras:
            chunks.append({
                "chunkIndex": len(chunks),
                "text": "\n\n".join(current_paras),
                "pageNumbers": sorted(list(current_pages)),
                "paragraphCount": len(current_paras),
                "charCount": current_char_count,
            })

        return chunks

    def calculate_coverage(
        self,
        total_pages: int,
        processed_page_set: set,
        total_segments: int,
        processed_segments: int,
    ) -> Dict[str, Any]:
        """
        Calculates honest coverage metrics for the document summary.
        A summary with incomplete page or segment coverage must never be reported as fully completed.
        """
        all_pages = set(range(1, total_pages + 1)) if total_pages > 0 else {1}
        unprocessed = sorted(list(all_pages - processed_page_set))
        processed_count = len(processed_page_set.intersection(all_pages))

        if total_pages > 0 and total_segments > 0:
            page_pct = (processed_count / total_pages) * 100.0
            segment_pct = (processed_segments / total_segments) * 100.0
            coverage_pct = round(min(page_pct, segment_pct), 1)
        elif total_pages > 0:
            coverage_pct = round((processed_count / total_pages) * 100.0, 1)
        else:
            coverage_pct = 100.0

        is_fully_covered = (processed_count >= total_pages) and (processed_segments >= total_segments) and (coverage_pct >= 100.0)

        return {
            "processedPages": processed_count,
            "totalPages": total_pages if total_pages > 0 else 1,
            "processedSegments": processed_segments,
            "totalSegments": total_segments,
            "coveragePercentage": min(100.0, coverage_pct),
            "unprocessedPages": unprocessed,
            "isFullyCovered": is_fully_covered,
        }


default_chunk_summarizer = DocumentChunkSummarizer()
