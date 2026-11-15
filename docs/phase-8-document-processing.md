# NyayaAI — Phase 8 Document Processing Specification
## Extraction Pipeline, Scanned PDF Detection & OCR Abstraction

> **STATUS: LOCKED FOR PHASE 8 IMPLEMENTATION**  
> **ENGINE: Python FastAPI Microservice | LIBRARIES: `pypdf`, native `zipfile/xml`, `re`**

---

## 1. Multi-Format Extraction Engine

The document extraction engine operates inside `apps/ai-service/app/services/document_processing_service.py`.

### 1.1 PDF Extraction (`pypdf`)
- Iterates over pages using `pypdf.PdfReader`.
- Extracts plain text per page: `page.extract_text()`.
- Calculates text density (character count per page).
- Preserves exact 1-indexed page numbers.
- Handles encrypted/password-protected PDFs by returning structured error `PASSWORD_PROTECTED_DOCUMENT`.

### 1.2 Scanned PDF Detection
A document is classified as **Scanned PDF** if:
1. Average character count across extracted pages < 50 characters, AND
2. Document contains image objects (e.g. `/XObject` `/Image`).
When detected:
- Sets `isScanned: true`.
- Sets `ocrStatus: "PENDING"`.

### 1.3 OCR Engine Abstraction
In accordance with Rule #8:
> *"Do not claim OCR support is implemented unless a real OCR engine is integrated and tested."*

The OCR pipeline employs a modular provider interface:
- **Tesseract Provider**: Checks if `pytesseract` and system binary `tesseract` are executable in the local host environment.
  - If installed and accessible: Runs OCR on extracted page images, sets `ocrStatus: "COMPLETED"`.
  - If NOT installed: Honest disclosure:
    - Sets `ocrStatus: "OCR_ENGINE_NOT_CONFIGURED"`.
    - Logs: *"OCR engine (Tesseract) is not detected in environment. Image-only pages cannot be transcribed without OCR binaries."*
    - Does NOT invent or mock text for image pages.

### 1.4 DOCX Extraction (Pure Python Standard Library)
To avoid unstable external C dependencies:
- Opens the `.docx` archive via `zipfile.ZipFile`.
- Reads `word/document.xml`.
- Traverses `<w:p>` (paragraph) elements using `xml.etree.ElementTree`.
- Extracts paragraph text and detects heading styles (`<w:pStyle w:val="Heading1">`).
- Segments paragraphs with exact 1-indexed paragraph counters.

### 1.5 TXT Extraction
- Validates UTF-8 or ASCII encoding.
- Normalizes newline characters (`\r\n` -> `\n`).
- Splits by blank lines (`\n\n+`) into structured paragraphs.

### 1.6 Legacy DOC Files (.doc) Limitation
- The extraction engine strictly processes modern `.docx` (via OpenXML ZIP packaging), `.pdf`, and `.txt`.
- Binary `.doc` files (OLE2 compound documents) cannot be read by `zipfile` or OpenXML XML parsers.
- In accordance with Scope D: The extraction service will not attempt to pass `.doc` files to the OpenXML parser, nor will it introduce external C-based binary extractors (`antiword`/`catdoc`).
- When extraction is requested on a `.doc` file:
  - The document processing status is set to `status: 'failed'`.
  - `ocrStatus: 'UNSUPPORTED_EXTRACTION_FORMAT'`.
  - `errorMessage: 'Legacy Microsoft Word (.doc) binary format does not support direct text extraction. Please convert this document to modern .docx or .pdf format for AI analysis.'`

---

## 2. Paragraph & Vector Segmentation

Extracted pages and paragraphs are partitioned into retrieval chunks:
- **Chunk Size**: Target 300–600 tokens (~1200–2400 characters).
- **Chunk Identity**: Deterministic UUIDv5 formatted:
  `uuid5(NAMESPACE_DNS, f"{owner_user_id}_{document_id}_p{page}_c{chunk}")`.
- **Payload Attachment**:
  - `owner_user_id`: Server-verified owner.
  - `document_id`: Target document ID.
  - `case_id`: Optional case association.
  - `page_number`: Exact source page.
  - `paragraph_number`: Exact paragraph number.
  - `chunk_text`: Verbatim text.
  - `embedding_model`: `gemini-embedding-2`.
  - `embedding_dimension`: `768`.

---

## 3. Safe Degradation & Retry Handling
- Unreadable pages are never silently dropped; they are recorded as `{ pageNumber: X, error: "UNREADABLE_OR_EMPTY" }`.
- Ingestion failures trigger atomic rollback of indexed chunks for that document to prevent orphaned vector state.
