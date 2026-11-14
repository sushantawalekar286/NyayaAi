import os
import json
import re
from typing import Dict, Any, List


def chunk_text_by_subsections(section_data: Dict[str, Any], max_chars: int = 1500, overlap_chars: int = 150) -> List[Dict[str, Any]]:
    """
    Chunk an individual statutory section preserving heading, section number, and Act context.
    - If provision text fits within max_chars, it produces 1 single chunk.
    - If longer, it splits logically on subsection/sentence boundaries with an informative header.
    """
    act_short = section_data.get("actShortCode", "ACT")
    sec_num = section_data.get("sectionNumber", "0")
    title = section_data.get("provisionTitle", "")
    full_text = section_data.get("provisionText", "")
    act_name = section_data.get("actName", "")
    source_id = section_data.get("sourceId", "")
    effective_from = str(section_data.get("effectiveFrom") or "")
    effective_to = str(section_data.get("effectiveTo") or "") if section_data.get("effectiveTo") else None
    start_page = section_data.get("startPage", 1)
    chapter = section_data.get("chapter")
    cross_mapped = section_data.get("crossMappedProvision")

    header_prefix = f"[{act_short}] Section {sec_num}. {title}\n"
    complete_section_text = header_prefix + full_text

    # If it fits within max_chars, emit 1 chunk
    if len(complete_section_text) <= max_chars:
        chunk_id = f"chunk_{act_short.lower()}_{sec_num}_1"
        return [{
            "chunk_id": chunk_id,
            "source_id": source_id,
            "act_name": act_name,
            "act_short_code": act_short,
            "section_number": sec_num,
            "section_heading": title,
            "chapter": chapter,
            "chunk_text": complete_section_text.strip(),
            "effective_from": effective_from,
            "effective_to": effective_to,
            "page_number": start_page,
            "chunk_number": 1,
            "total_chunks_for_section": 1,
            "cross_mapped_provision": cross_mapped,
        }]

    # Multi-chunk splitting by subsection or sentence
    paragraphs = re.split(r'\n(?=\([0-9a-zA-Z]+\))', full_text)
    chunks_raw: List[str] = []
    current_chunk = ""

    for p in paragraphs:
        if len(current_chunk) + len(p) < max_chars - len(header_prefix):
            current_chunk += ("\n" if current_chunk else "") + p
        else:
            if current_chunk:
                chunks_raw.append(current_chunk.strip())
            current_chunk = p

    if current_chunk:
        chunks_raw.append(current_chunk.strip())

    # Fallback if a single paragraph itself exceeded max_chars
    final_chunks: List[str] = []
    for c in chunks_raw:
        if len(c) <= max_chars - len(header_prefix):
            final_chunks.append(c)
        else:
            # Split by sentences
            sentences = re.split(r'(?<=[.;])\s+', c)
            sent_chunk = ""
            for s in sentences:
                if len(sent_chunk) + len(s) < max_chars - len(header_prefix):
                    sent_chunk += (" " if sent_chunk else "") + s
                else:
                    if sent_chunk:
                        final_chunks.append(sent_chunk.strip())
                    sent_chunk = s
            if sent_chunk:
                final_chunks.append(sent_chunk.strip())

    total_chunks = max(1, len(final_chunks))
    result: List[Dict[str, Any]] = []

    for idx, c_text in enumerate(final_chunks):
        chunk_num = idx + 1
        chunk_id = f"chunk_{act_short.lower()}_{sec_num}_{chunk_num}"
        formatted_text = f"[{act_short}] Section {sec_num}. {title} (Part {chunk_num}/{total_chunks})\n{c_text}"

        result.append({
            "chunk_id": chunk_id,
            "source_id": source_id,
            "act_name": act_name,
            "act_short_code": act_short,
            "section_number": sec_num,
            "section_heading": title,
            "chapter": chapter,
            "chunk_text": formatted_text.strip(),
            "effective_from": effective_from,
            "effective_to": effective_to,
            "page_number": start_page,
            "chunk_number": chunk_num,
            "total_chunks_for_section": total_chunks,
            "cross_mapped_provision": cross_mapped,
        })

    return result


def create_corpus_chunks(parsed_doc: Dict[str, Any], output_dir: str = "data/legal-corpus/processed/chunks") -> Dict[str, Any]:
    """
    Generate deterministic chunks for all parsed provisions in an Act and save to disk.
    """
    os.makedirs(output_dir, exist_ok=True)
    source_id = parsed_doc.get("sourceId", "unknown")
    sections = parsed_doc.get("sections", [])

    all_chunks: List[Dict[str, Any]] = []
    seen_chunk_ids = set()

    for sec in sections:
        sec_chunks = chunk_text_by_subsections(sec)
        for chunk in sec_chunks:
            cid = chunk["chunk_id"]
            if cid not in seen_chunk_ids:
                seen_chunk_ids.add(cid)
                all_chunks.append(chunk)

    output_path = os.path.join(output_dir, f"{source_id}_chunks.json")
    with open(output_path, "w", encoding="utf-8") as f:
        json.dump({
            "source_id": source_id,
            "act_name": parsed_doc.get("actName"),
            "act_short_code": parsed_doc.get("actShortCode"),
            "total_provisions": len(sections),
            "total_chunks": len(all_chunks),
            "chunks": all_chunks,
        }, f, indent=2, ensure_ascii=False)

    return {
        "source_id": source_id,
        "total_provisions": len(sections),
        "total_chunks": len(all_chunks),
        "chunks_file": output_path.replace("\\", "/"),
    }
