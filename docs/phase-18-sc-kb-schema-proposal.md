# Phase 18 Schema Proposal – Supreme Court Legal Knowledge Base & IndicLegalQA

## 1. Business & Technical Justification
Phase 18 integrates two downloaded Indian legal datasets into NyayaAI's persistent RAG pipeline without disturbing existing statutory (`legal_statute_chunks`, `legal_sources`, `legal_provisions`), landmark judgment (`legal_judgment_chunks`, `judgments`), or confidential case (`case_document_chunks`) data:
1. **Indian Supreme Court Judgments Dataset (`archive.zip`)**: 48,294 PDFs + `judgments.csv` (47,400 rows, including 1,429 zero-byte PDFs, 935 `-0` diary placeholders, 2,455 duplicate `diary_no` values, and 907 orphan PDFs). Existing `judgments` collection requires strict `neutralCitation` unique index and full structured `ratioDecidendi`/`facts`/`courtReasoning` fields that raw historical PDFs do not initially possess.
2. **IndicLegalQA Dataset**: 10,002 (`10K`) + 10,000 (`10K_Revised`) QA pairs (~1,253 cases), representing secondary QA references rather than primary verified court orders.

Three additive MongoDB collections and one additive Qdrant collection keep raw dataset provenance, deduplication (`pdf_sha256`), batch status/retry tracking, and `CC BY-NC-SA 4.0` / `CC BY 4.0` licensing safeguards cleanly separated from existing production collections.

## 2. Backward Compatibility Impact
- **Zero breaking changes**: Existing 22+ MongoDB collections (`users`, `cases`, `judgments`, `legal_sources`, `legal_provisions`, etc.) and existing 3 Qdrant collections (`legal_statute_chunks`, `legal_judgment_chunks`, `case_document_chunks`) retain their exact schemas, vector dimensions (`2048`), distance metric (`Cosine`), and existing records.
- `legal_judgment_chunks` receives SC judgment PDF chunks using deterministic UUIDv5 IDs (`nyaya.sc_kb.*`) that cannot collide with existing landmark judgment IDs (`nyaya.judgment.*`).
- `indic_legal_qa_chunks` is created as a separate Qdrant collection (`2048`d, `Cosine`, `nvidia/nemotron-3.5-embed-1b`) so secondary QA entries are never conflated with primary Supreme Court judgments.

## 3. Non-Destructive Migration Procedure
1. Add Mongoose schemas:
   - `LegalDataset` (`legal_datasets`)
   - `SupremeCourtDocument` (`sc_knowledge_documents`)
   - `IndicLegalQARecord` (`indic_legal_qa_records`)
2. Call `QdrantService.initialize_collections()` to create only `indic_legal_qa_chunks` (and ensure `legal_judgment_chunks` exists) and apply additive keyword payload indexes without deleting or recreating any existing collection.
3. Run additive idempotent upserts (`bulkWrite`) from discovery/ingestion manifests via Node.js.

## 4. Explicit Rollback Plan
1. Drop only the 3 newly added Phase 18 MongoDB collections (`legal_datasets`, `sc_knowledge_documents`, `indic_legal_qa_records`) if rollback is needed—zero existing collections are modified.
2. Delete only points with `source_dataset == "kaggle_sc_judgments"` from `legal_judgment_chunks` and optionally drop `indic_legal_qa_chunks` without touching `legal_statute_chunks`, `case_document_chunks`, or landmark `legal_judgment_chunks` records.
3. Revert commits modifying `apps/ai-service`, `apps/server`, and `apps/web`.
