# NyayaAI – Phase 7 Ingestion Guide: Indian Judgment Corpus

> **STATUS: LOCKED INGESTION PROTOCOL**  
> **Target Corpus**: Supreme Court of India & High Court Judgments  
> **MongoDB Collection**: `judgments` (Collection #17)  
> **Qdrant Collection**: `legal_judgment_chunks` (768d, Cosine, `gemini-embedding-2`)  

---

## 1. Principles of Judicial Corpus Ingestion

Indian court judgments possess unique structural characteristics that differ from statutory codes:
1. **Paragraph-Level Citations**: Indian courts cite judgments by paragraph number (e.g., *"at paragraph 45 in Puttaswamy"*). Slicing text into arbitrary 500-token blocks without paragraph awareness destroys legal citation provenance.
2. **Structural Decomposition**: A judgment contains multiple distinct rhetorical segments:
   - *Preliminary*: Coram/Bench, Date, Case Title, Advocates.
   - *Facts Matrix*: Factual background leading to dispute.
   - *Issues / Questions of Law*: Framing of constitutional/statutory controversy.
   - *Submissions / Contentions*: Arguments advanced by petitioner and respondent counsels.
   - *Judicial Analysis & Reasoning*: Court's intellectual deliberations, precedent reviews.
   - *Ratio Decidendi*: The essential legal rule or principle establishing the precedent.
   - *Obiter Dicta*: Ancillary judicial observations.
   - *Operative Order / Holding*: Dismissal, allowance, remand, or sentencing.
3. **Idempotence & Determinism**:
   - Re-running the ingestion script MUST never create duplicate chunks or overwrite existing valid records with degraded data.
   - Qdrant Point IDs must use deterministic UUIDv5 derived from `(judgment_id, para_number)`.

---

## 2. Corpus File Organization

```
data/legal-corpus/
├── raw/
│   ├── supreme-court-judgments/
│   │   ├── 2017_INSC_644_Puttaswamy.json
│   │   ├── 2022_INSC_707_Satender_Antil.json
│   │   ├── 2018_INSC_793_Navtej_Johar.json
│   │   ├── 1997_INSC_105_DK_Basu.json
│   │   ├── 1978_INSC_12_Maneka_Gandhi.json
│   │   └── 1954_INSC_25_MP_Sharma.json
│   └── high-court-judgments/
│       └── ...
└── processed/
    └── judgment-manifest.json
```

---

## 3. Paragraph Chunking Specification

1. **Unit of Ingestion**: Authoritative paragraphs (`para_number`).
2. **Chunk Size**: Natural paragraph bounds (typically 100 to 450 words). For oversized paragraphs exceeding 800 words, split on sentence boundaries with an indexed suffix (`para_18_part1`, `para_18_part2`).
3. **Deterministic Chunk ID**:
   `chunk_insc_{year}_{serial}_para_{number}`
   Example: `chunk_insc_2017_644_para_18`
4. **Qdrant Point UUID**:
   `uuid.uuid5(uuid.NAMESPACE_DNS, f"nyaya.judgment.{chunk_id}")`

---

## 4. Metadata Payload Schema for `legal_judgment_chunks`

| Field | Type | Description |
|---|---|---|
| `chunk_id` | String | Unique string identifier (`chunk_insc_2017_644_para_18`) |
| `judgment_id` | String | MongoDB `_id` of the parent Judgment document |
| `source_id` | String | LegalSource ID |
| `case_name` | String | Canonical case name (`Justice K.S. Puttaswamy v. Union of India`) |
| `court` | String | Court name (`Supreme Court of India`) |
| `neutral_citation`| String | Official Neutral Citation (`2017 INSC 644`) |
| `official_citation`| String | Law report citation (`(2017) 10 SCC 1`) |
| `case_number` | String | Case docket / petition number |
| `judgment_date` | String | ISO-8601 date string (`2017-08-24`) |
| `para_number` | Integer | Authoritative paragraph number |
| `chunk_text` | String | Text of the paragraph |
| `statutory_provisions` | List[String] | Array of cited provisions (`["Constitution of India: Article 21"]`) |
| `precedent_classification` | String | `binding`, `persuasive`, `distinguishable`, or `overruled` |
| `verification_status` | String | `VERIFIED` |
| `embedding_model` | String | `gemini-embedding-2` |
| `embedding_version` | String | `2.0` |
| `embedding_dimension` | Integer | `768` |
| `embedding_task_type` | String | `RETRIEVAL_DOCUMENT` |

---

## 5. Safe Ingestion Execution Workflow

1. **Verify Services**: Ensure MongoDB (`27017`) and Qdrant (`6333`) are healthy.
2. **Validate Raw Data**: Validate that all raw JSON judgment documents adhere to the schema with verifiable citations and source page/paragraph anchors.
3. **Embeddings Policy**:
   - If `GEMINI_API_KEY` is present and valid, generate dense embeddings using `gemini-embedding-2` with MRL 768 dimensions.
   - If `GEMINI_API_KEY` is absent, the ingestion tool creates MongoDB judgment documents and records chunk metadata in a pending-vector index, reporting `VECTOR_INGESTION_PENDING_KEY`. It NEVER generates fake random or SHA-256 vectors for production Qdrant collections.
4. **Idempotent Upsert**:
   - MongoDB documents are upserted using `neutralCitation` as unique key.
   - Qdrant points are upserted with deterministic UUIDs.
5. **Manifest Generation**:
   - Update `data/legal-corpus/processed/judgment-manifest.json` with hash verification, chunk counts, and execution timestamp.
