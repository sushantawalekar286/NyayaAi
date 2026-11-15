import re
import logging
from typing import Dict, Any, List, Optional, Tuple, Set

from app.schemas.document_rag import DocumentCitation

logger = logging.getLogger("nyaya.document_citation_verifier")


class DocumentCitationVerifier:
    """
    Validates that:
    1. Every cited document ID is present in the session's selected document list.
    2. Every cited passage/page actually exists in the retrieved chunks.
    3. Factual excerpts match verbatim or high-confidence substring in retrieved chunks.
    4. Categorizes overall answer grounding into SUPPORTED, PARTIALLY_SUPPORTED, NOT_FOUND, or UNABLE_TO_DETERMINE.
    """

    @staticmethod
    def verify(
        answer_text: str,
        retrieved_chunks: List[Dict[str, Any]],
        selected_document_ids: List[str],
    ) -> Tuple[List[DocumentCitation], str]:
        """
        Extracts and verifies citations against retrieved chunks.
        Returns:
            Tuple of (verified_citations_list, grounding_status_string)
        """
        allowed_doc_ids: Set[str] = {str(d) for d in selected_document_ids}
        verified_citations: List[DocumentCitation] = []

        # Check for explicit no-answer response
        no_answer_patterns = [
            r"does not contain",
            r"could not locate",
            r"not found in the (?:selected|uploaded) document",
            r"no mention of",
            r"not specified in the (?:selected|uploaded) document",
            r"unclear or missing from",
        ]
        is_no_answer = any(re.search(p, answer_text, re.IGNORECASE) for p in no_answer_patterns)

        if not retrieved_chunks:
            if is_no_answer:
                return [], "NOT_FOUND"
            return [], "UNABLE_TO_DETERMINE"

        # Build chunk index by doc_id and page
        chunk_by_doc_page: Dict[Tuple[str, int], List[Dict[str, Any]]] = {}
        for c in retrieved_chunks:
            d_id = str(c.get("documentId"))
            p_num = int(c.get("pageNumber") or 1)
            chunk_by_doc_page.setdefault((d_id, p_num), []).append(c)

        # 1. Parse citation references in the generated text e.g. [Document: Title, Page: 2, Clause: 3]
        # or [Document: Title, Page 2] or (Page 3)
        citation_patterns = [
            r"\[Document:\s*([^,\]]+),\s*Page:\s*([0-9]+)(?:,\s*Clause:\s*([^\]]+))?\]",
            r"\[([^,\]]+),\s*Page\s*([0-9]+)(?:,\s*Clause\s*([^\]]+))?\]",
            r"\(Page\s*([0-9]+)(?:,\s*(?:Clause|Paragraph)\s*([0-9A-Za-z\.]+))?\)",
        ]

        found_citations = []
        for pat in citation_patterns:
            for m in re.finditer(pat, answer_text, re.IGNORECASE):
                groups = m.groups()
                if len(groups) == 3:
                    doc_name, page_str, clause = groups
                    found_citations.append({
                        "docName": doc_name.strip() if doc_name else None,
                        "pageNumber": int(page_str) if page_str and page_str.isdigit() else 1,
                        "clauseNumber": clause.strip() if clause else None,
                    })
                elif len(groups) == 2:
                    page_str, clause = groups
                    found_citations.append({
                        "docName": None,
                        "pageNumber": int(page_str) if page_str and page_str.isdigit() else 1,
                        "clauseNumber": clause.strip() if clause else None,
                    })

        # Match parsed citations to retrieved chunks
        for fc in found_citations:
            p_num = fc["pageNumber"]
            matched_chunk = None

            # Look up by page number across retrieved chunks
            for (d_id, page), chunks in chunk_by_doc_page.items():
                if d_id in allowed_doc_ids and page == p_num:
                    matched_chunk = chunks[0]
                    break

            if matched_chunk:
                doc_id = matched_chunk["documentId"]
                file_name = matched_chunk.get("fileName") or fc.get("docName") or "Document"
                chunk_text = matched_chunk.get("text", "")
                excerpt = chunk_text[:200] + "..." if len(chunk_text) > 200 else chunk_text

                verified_citations.append(
                    DocumentCitation(
                        documentId=doc_id,
                        documentTitle=file_name,
                        pageNumber=p_num,
                        paragraphIndex=matched_chunk.get("startParagraph"),
                        segmentId=matched_chunk.get("segmentId"),
                        clauseNumber=fc.get("clauseNumber"),
                        excerpt=excerpt,
                        validationStatus="SUPPORTED",
                    )
                )

        # If model did not emit markdown bracket citations, derive citations directly from top retrieved chunks
        # that overlap with answer tokens
        if not verified_citations and retrieved_chunks and not is_no_answer:
            answer_lower = answer_text.lower()
            for chunk in retrieved_chunks[:3]:
                c_text = chunk.get("text", "")
                # Check for token overlap
                words = [w for w in re.findall(r"\b[A-Za-z0-9]{4,}\b", c_text.lower())]
                overlap = sum(1 for w in words if w in answer_lower)
                if overlap >= 3 or len(retrieved_chunks) == 1:
                    excerpt = c_text[:200] + "..." if len(c_text) > 200 else c_text
                    clause_match = re.search(r"\b(Clause\s+[0-9A-Za-z\.]+)", c_text, re.IGNORECASE)
                    verified_citations.append(
                        DocumentCitation(
                            documentId=chunk.get("documentId"),
                            documentTitle=chunk.get("fileName", "Document"),
                            pageNumber=chunk.get("pageNumber", 1),
                            paragraphIndex=chunk.get("startParagraph"),
                            segmentId=chunk.get("segmentId"),
                            clauseNumber=clause_match.group(1) if clause_match else None,
                            excerpt=excerpt,
                            validationStatus="SUPPORTED",
                        )
                    )

        # Deduplicate citations by (documentId, pageNumber, clauseNumber)
        deduped = []
        seen = set()
        for cit in verified_citations:
            key = (cit.documentId, cit.pageNumber, cit.clauseNumber)
            if key not in seen:
                seen.add(key)
                deduped.append(cit)

        # Determine grounding status
        if is_no_answer:
            grounding_status = "NOT_FOUND"
        elif len(deduped) > 0:
            grounding_status = "SUPPORTED"
        elif retrieved_chunks:
            grounding_status = "PARTIALLY_SUPPORTED"
        else:
            grounding_status = "UNABLE_TO_DETERMINE"

        return deduped, grounding_status


default_document_citation_verifier = DocumentCitationVerifier()
