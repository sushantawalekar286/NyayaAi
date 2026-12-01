# Qdrant and RAG Verification

## Qdrant configuration and diagnosis

Verified 2026-11-24:

- Runtime configuration is `http://localhost:6333`; host `localhost`, port `6333`. The Qdrant API key is not configured. These are sanitized runtime findings; no `.env` secret values were recorded.
- Docker Engine 29.9.3 is running on the `desktop-linux` context with Linux/WSL2. The Docker CLI is installed with Docker Desktop but is not on this PowerShell session's `PATH`.
- Container `nyayaai-qdrant` is running from `qdrant/qdrant:latest`, reports Qdrant **1.20.2**, publishes HTTP 6333 and gRPC 6334, and uses restart policy `unless-stopped`.
- Named local volume `nyayaai-qdrant-data` is mounted at `/qdrant/storage`.
- After explicit approval, the container was recreated with both ports bound only to `127.0.0.1`; Docker inspect confirms `127.0.0.1:6333` and `127.0.0.1:6334`. Qdrant API-key authentication remains unconfigured, so the API is still unauthenticated to local processes but is no longer published on wildcard host interfaces.
- Current container image digest is `qdrant/qdrant@sha256:d277592721d2e3b73f9b797b53cf05e6a5bb2134f6d13fdbda4ca51782afbcac`. Docker inspect found only the named data volume mount; no extra container environment values need to be copied into a replacement.
- `GET /` reports version 1.20.2; `GET /healthz` returns HTTP 200; `GET /collections` returns HTTP 200 with an empty collection list. The gRPC port accepts TCP connections.
- After cleanup of the approved isolated test, the current instance has no collections. The expected NyayaAI collections `legal_statute_chunks`, `legal_judgment_chunks`, and `case_document_chunks` are missing; there are no existing legal vectors or payloads on this instance to inspect.
- Runtime embedding configuration is `gemini-embedding-2`, 768 dimensions. The configured collection target distance is Cosine. No actual legal collection vector configuration or model provenance exists to verify.
- Code expects unnamed dense vectors. Declared payload indexes are statute (`source_id`, `act_name`, `section_number`, `act_short_code`, `is_current`, `validation_status`), judgment (`source_id`, `court`, `citation`, `judgment_date`), and case (`owner_user_id`, `case_id`, `document_id`). These are code expectations only; no legal collection or payload schema was available for inspection.
- Health inspection distinguishes reachable Qdrant with missing collections (`collection_missing`) from unreachable service. It reports `embeddingModelProvenanceStatus=not_stored_in_collection_configuration`; service health is `degraded` and semantic search is not ready. Populated collections with unknown provenance are now explicitly blocked from vector retrieval.
- No legal collection was created, recreated, deleted, or modified during this audit. No Gemini embeddings were generated or upserted into legal collections; the judgment-ingestion tests used synthetic vectors only in memory. The isolated test collection described below was created with approval and deleted with separate approval; the named volume and container were retained.

## Retrieval evidence

| Method | Result |
|---|---|
| Local exact-section / lexical lookup | Available from the local processed corpus. BNS Section 103 has previously been retrieved by exact statutory matching. This is lexical evidence, not semantic evidence. |
| Live query embedding | One live 768-dimension embedding request succeeded; later availability is not guaranteed. |
| Qdrant semantic retrieval | An isolated, non-legal 768-dimensional Cosine test point was embedded, upserted, and returned by a live similarity search. No legal collection exists; production legal semantic retrieval is **NOT READY**. |
| Hybrid retrieval | Not verified: it requires compatible populated legal collections and live query embeddings. The application preserves explicit lexical fallback and labels its retrieval type. |
| Citation verification | Local citation checks are implemented against retrieved chunks, but they are not external/official-source verification. Collection gaps and missing judgments limit coverage. |

No live legal Qdrant vector search, metadata-filter test, or BNS 103 semantic comparison was possible. Do not describe lexical exact-section results as semantic or hybrid retrieval.

## Regression verification

- Focused Python Qdrant/retrieval/health/document-RAG tests after updating live search to the installed client's `query_points` API and adding provenance gates: **34 passed**.
- A prior `test_legal_research_engine.py` run had **43 passed, 5 failed** when run with `apps/ai-service` as the working directory. The repository-root-relative judgment corpus is present; the earlier “corpus absent” explanation was incorrect. Run corpus-dependent tests from the repository root with `PYTHONPATH=apps/ai-service`.
- One controlled Gemini embedding request returned 768 finite values. One isolated Qdrant point was upserted and found by live similarity search with score 1.0; the isolated collection was subsequently deleted with approval.
- FastAPI `/api/v1/health`: HTTP 200, `degraded`; Qdrant reachable, all three legal collections missing, semantic status `collection_missing`, provenance `not_stored_in_collection_configuration`.
- Live lexical fallback against the empty Qdrant returned three source-backed results (`lexical_exact_section`/`lexical_keyword`) with semantic status `collection_missing`; no embedding was requested.
- Earlier focused Python embedding/Qdrant/retrieval/RAG/health/legal-pipeline tests: **45 passed**. Those tests alone do not establish live Qdrant semantic readiness.
- Focused Node Ask Legal AI/chat tests: **15 passed**.
- Full parallel Node server test command: **incomplete**; it produced native assertions in `document-processing.test.js` and `document-security-audit.test.js`.
- Full serial Node server suite: **336 passed, 25 failed, 4 cancelled**. The serial run had no native assertion; failures remain in unchanged case-precedent, judgment, and legal-research tests.
- Frontend production build: **passed**, with the existing Vite chunk-size warning.

## Safe recovery steps

1. Keep the verified local deployment running and inspect the configured endpoint and collections read-only.
2. Run read-only collection inspection first. Compare each existing collection's vector size and distance with the actual stored data and embedding provenance.
3. If any mismatch is found, stop and prepare a reviewed, non-destructive migration/rollback proposal; do not recreate or re-embed collections.
4. For any future live vector test, propose a unique isolated collection and obtain approval before creating it. Ask separately before deleting that test collection.
5. Compare exact lexical, semantic, and hybrid retrieval separately and preserve source attribution.

**Status:** Local Qdrant is healthy and reachable. Legal collections are absent, legal-vector compatibility/provenance is not established, and production semantic/hybrid retrieval is not ready.

## Setup for the configured local deployment

The current configuration selects `http://localhost:6333`, with no Qdrant API key.
The local container and persistent volume are running. No legal collections were
initialized. The Docker CLI was invoked from Docker Desktop's per-user installation
directory because it was not on `PATH`.

1. Inspect the existing deployment and collections before any future change:

   ```powershell
   docker ps -a --filter "name=nyayaai-qdrant"
   docker volume ls --filter "name=nyayaai-qdrant-data"
   Invoke-RestMethod http://localhost:6333/collections
   ```

2. Keep the existing local settings in `apps/ai-service/.env`:

   ```dotenv
   QDRANT_URL=http://localhost:6333
   QDRANT_HOST=localhost
   QDRANT_PORT=6333
   QDRANT_API_KEY=
   ```

3. Inspect the API and any future existing collections without modifying them:

   ```powershell
   Invoke-RestMethod http://localhost:6333/collections
   Invoke-RestMethod http://localhost:6333/collections/legal_statute_chunks
   Invoke-RestMethod http://localhost:6333/collections/legal_judgment_chunks
   Invoke-RestMethod http://localhost:6333/collections/case_document_chunks
   ```

4. Confirm the vector size is 768 and distance is Cosine before enabling semantic
   retrieval. Collection vector configuration does not prove which embedding model
   produced existing points; verify that from ingestion metadata before claiming
   model compatibility. Do not initialize, recreate, delete, or upsert collections
   as part of this check.

For Qdrant Cloud instead, leave the provider choice to the operator and set only
`QDRANT_URL=https://<cluster-endpoint>` and `QDRANT_API_KEY=<cluster-api-key>` in
the AI service environment. The endpoint must be HTTPS; the health probe uses port
443 when the URL omits an explicit port. Never place the API key in browser code or
check it into source control. Restart the AI service after changing environment
values and verify the health response before testing retrieval.

## Follow-up verification

- The application now prevents vector search when the statute collection is
  structurally incompatible, distinguishes network unavailability from Qdrant
  authentication failure, and does not report unknown collections as compatible.
- The installed `qdrant-client` 1.20.0 does not expose `QdrantClient.search`.
  The Qdrant service, document retriever, and judgment retriever now use
  `query_points`, with regression coverage. Judgment retrieval also now maps
  results from their payload and uses the supported filter argument.
- Statute, document, and judgment vector retrieval now require the health report
  to explicitly verify model provenance. The current health service deliberately
  reports provenance as unverified, and no production verifier sets it to true;
  therefore production semantic retrieval remains blocked until provenance is
  verifiably established.
- Local source metadata and the chat source panel label lexical retrieval and show
  semantic-search availability separately. Source-grounding checks are not
  represented as external official-source verification.
- Focused AI infrastructure regressions: **45 passed** in the earlier run; the
  Qdrant/retrieval/health/document-RAG subset after the live client API fix passed
  **31 tests**.
- Node chat regressions: **15 passed**. Full parallel Node suite remains incomplete;
  the two native-crash test files pass alone and together with
  `--test-concurrency=1`. The full serial run has existing failures in three other
  suites and is not treated as a full-suite pass.
- Voice authorization regressions: **16 Python tests and 9 Node tests passed**.
- The isolated verification collection was removed after separate approval. The
  container and `nyayaai-qdrant-data` volume remain.

## Corpus and ingestion audit (2026-11-24)

- The raw corpus contains seven statutory PDFs: Constitution of India, BNS 2023, BNSS 2023, BSA 2023, IPC 1860, CrPC 1973, and Consumer Protection Act 2019. Their local SHA-256 hashes match the catalog. Processed extraction, cleaned-text, and chunk JSONs exist for all seven; the on-disk report records 2,517 parsed provisions and 3,657 chunks.
- Six curated Supreme Court judgment JSON records are present (MP Sharma, Maneka Gandhi, D.K. Basu, Puttaswamy, Navtej Johar, Satender Antil). They contain 15 selected authoritative paragraphs total, but none has a source-page reference. Individual records have no source URL, source ID, source hash, or original source reference. The High Court judgment directory is empty. Full-text source judgments were not found.
- Statute chunk `page_number` is a 1-based PDF page index from `pypdf`; no separate printed-page or Gazette-page field is captured. Chapter metadata is present in six statutes but absent on all 526 Constitution chunks. The Qdrant statute payload drops the available `chapter` value.
- The statute payload contains the source path and catalog hash, but the ingestion code does not recompute the source file hash before using it. Judgment payloads retain only the source filename and use an empty source ID when the input record lacks one. The judgment service also assigns `verification_status=VERIFIED` rather than deriving it from the source record.
- Target schemas are code declarations only because there are no live collections to inspect. All three are intended to use unnamed 768-dimensional Cosine vectors. Statute payloads include act/section, page, source path/hash, temporal and cross-map metadata; `chapter` is omitted. Judgment payloads include case/court/citation/date/paragraph fields but omit page and source URL/hash; the declared `citation` index does not match the payload's `neutral_citation` and `official_citation` keys. Case-document payloads include document, owner, case, segment, page and text fields, with indexes for `owner_user_id`, `case_id`, and `document_id`.
- The code uses the Google GenAI SDK with model alias `gemini-embedding-2` and app `EMBEDDING_VERSION=2.0`. That app version is not a provider model revision. Text preprocessing collapses whitespace, strips, and truncates to 8,000 characters, but the preprocessing version/hash, provider model revision, and corpus-ingestion version are not persisted. No payload/collection provenance verifier exists; the service deliberately leaves `modelProvenanceVerified=false`.
- `run_ingestion_pipeline(dry_run=True)` still creates directories and writes/overwrites chunk JSON. `VectorIngestionService` and `JudgmentIngestionService` `test_mode=True` still upsert when given a live Qdrant service; isolation is provided only by injecting a mock service. `ensure_qdrant_collections()` creates missing collections when Qdrant is reachable and the embedding credential is configured, without checking provenance. None of these live operations was run.
- Qdrant health checks only unnamed vector size/distance. A named-vector configuration can raise during inspection and be reported as generic service unavailability; payload index existence is not checked. No current collection exists to exercise this behavior.
- `DocumentRetriever`'s live Qdrant filter requires `owner_user_id` and selected `document_id` values but omits `case_id`, despite accepting it. Node verifies document access and derives the indexing owner from the stored document, but chat session `caseId` is accepted from the request without checking it against every selected document. This does not meet the repository's strict owner-plus-case filter requirement.
- `DocumentIndexer` may substitute a deterministic synthetic vector after certain embedding failures in development/test/local and then upsert it without an `is_mock` marker; `QdrantService.upsert_points` can then label it with the configured Gemini model metadata. This must not be treated as a valid provider embedding.

### Loopback-only deployment (applied after approval)

Docker cannot edit published port bindings in place. After approval, the existing container was stopped and removed without `-v`, then recreated with the same image digest and named volume. This caused brief downtime. The named volume `nyayaai-qdrant-data` remained present and mounted at `/qdrant/storage`; `/collections` remained empty. No collections were created, deleted, or modified.

The applied PowerShell commands were:

```powershell
$docker = 'C:\Users\Sushant\AppData\Local\Programs\DockerDesktop\resources\bin\docker.exe'
& $docker stop nyayaai-qdrant
& $docker rm nyayaai-qdrant
& $docker run -d --name nyayaai-qdrant --restart unless-stopped `
  -p 127.0.0.1:6333:6333 -p 127.0.0.1:6334:6334 `
  --mount type=volume,source=nyayaai-qdrant-data,target=/qdrant/storage `
  qdrant/qdrant@sha256:d277592721d2e3b73f9b797b53cf05e6a5bb2134f6d13fdbda4ca51782afbcac
```

The `docker rm` command intentionally omits `-v`; do not add `-v` or remove the named volume. This limits published access to IPv4 loopback but does not add Qdrant API-key authentication for processes on the same host.

### Focused audit test run

- **73 passed, 3 deselected** across legal pipeline (excluding its collection-initialization boundary test), judgment ingestion, document RAG, embedding, Qdrant, retrieval, health, and selected live-RAG unit tests.
- All vector-writing tests in this run used explicit in-memory mocks. No live Qdrant collection was created or upserted, and no Gemini embeddings were generated. The judgment-ingestion tests did generate synthetic mock vectors for local judgment chunks in memory. Two tests in `test_document_rag.py` execute the live Gemini generation path when credentials are configured; credentials were configured, so provider requests may have been attempted. The test output does not distinguish provider success from deterministic fallback. Do not rerun those tests for provider diagnosis.
- The three deselected tests were the test that invokes `ensure_qdrant_collections`, the full-corpus mock vector-ingestion/idempotency test, and the live Gemini RAG test. They were excluded to avoid collection creation, corpus-wide vectorization, and real provider calls.
