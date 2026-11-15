# NyayaAI – Phase 7 Database Design: Case Law & Precedent Schema

> **STATUS: LOCKED & ALIGNED (Database: nyaya_ai)**  
> **Primary Collection**: `judgments` (Collection #17 of 25 frozen collections)  
> **Vector Store**: Qdrant collection `legal_judgment_chunks`

---

## 1. Compliance with Frozen Architecture Baseline

In accordance with `AGENTS.md` and `docs/architecture-lock.md`, **no new collections are introduced**. Phase 7 utilizes the approved collection #17 (`judgments`) and the pre-configured Qdrant collection (`legal_judgment_chunks`).

---

## 2. MongoDB `judgments` Collection Schema

The canonical schema is implemented in `apps/server/src/models/Judgment.js` and conforms strictly to `docs/database-schema.md`:

```javascript
const authoritativeParagraphSchema = new mongoose.Schema(
  {
    paraNumber: { type: Number, required: true },
    text: { type: String, required: true },
  },
  { _id: false }
);

const citedPrecedentSchema = new mongoose.Schema(
  {
    caseName: { type: String, required: true },
    citation: { type: String, required: true },
    treatment: {
      type: String,
      enum: ['followed', 'distinguished', 'overruled', 'referred', 'cited'],
      default: 'referred',
    },
    relevanceNote: { type: String },
  },
  { _id: false }
);

const judgmentSchema = new mongoose.Schema(
  {
    sourceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'LegalSource',
      required: [true, 'Source reference is required'],
      index: true,
    },
    caseName: {
      type: String,
      required: [true, 'Case name is required'],
      trim: true,
      maxlength: [255, 'Case name cannot exceed 255 characters'],
    },
    court: {
      type: String,
      required: [true, 'Court of record is required'],
      trim: true,
      enum: [
        'Supreme Court of India',
        'High Court of Delhi',
        'High Court of Bombay',
        'High Court of Karnataka',
        'High Court of Madras',
        'High Court of Calcutta',
        'High Court of Allahabad',
      ],
    },
    neutralCitation: {
      type: String,
      trim: true,
      uppercase: true,
      default: null,
    },
    officialCitation: {
      type: String,
      required: [true, 'Official citation is required'],
      trim: true,
    },
    caseNumber: {
      type: String,
      trim: true,
    },
    judgmentDate: {
      type: Date,
      required: [true, 'Judgment date is required'],
    },
    benchMembers: {
      type: [String],
      required: [true, 'Bench members are required'],
      validate: [(val) => val && val.length > 0, 'At least one bench member is required'],
    },
    decisionOutcome: {
      type: String,
      required: [true, 'Decision outcome is required'],
      trim: true,
    },
    ratioDecidendi: {
      type: String,
      required: [true, 'Ratio decidendi is required'],
      trim: true,
    },
    statutoryProvisionsCited: {
      type: [String],
      default: [],
    },
    facts: {
      type: String,
      required: [true, 'Facts statement is required'],
    },
    issues: {
      type: [String],
      default: [],
    },
    courtReasoning: {
      type: String,
      required: [true, 'Court reasoning is required'],
    },
    precedentsCited: {
      type: [citedPrecedentSchema],
      default: [],
    },
    authoritativeParagraphs: {
      type: [authoritativeParagraphSchema],
      default: [],
    },
    precedentClassification: {
      type: String,
      enum: ['binding', 'persuasive', 'distinguishable', 'overruled'],
      default: 'binding',
    },
    sourceFile: {
      type: String,
      trim: true,
    },
    sourceHash: {
      type: String,
      trim: true,
    },
    verificationStatus: {
      type: String,
      enum: ['VERIFIED', 'PENDING_VERIFICATION'],
      default: 'VERIFIED',
    },
  },
  {
    collection: 'judgments',
    timestamps: true,
  }
);
```

### Indexes
1. `{ neutralCitation: 1 }` — Unique, sparse index for canonical national citations (e.g., `2017 INSC 644`).
2. `{ officialCitation: 1 }` — Standard law report index (e.g., `(2017) 10 SCC 1`).
3. `{ court: 1, judgmentDate: -1 }` — Compound index for chronological court dockets.
4. `{ statutoryProvisionsCited: 1 }` — Index for statute-to-case linkage queries.
5. `{ caseName: 'text', ratioDecidendi: 'text', facts: 'text' }` — Full-text index for exact lexical searching.

---

## 3. Qdrant Vector Collection: `legal_judgment_chunks`

```json
{
  "collection_name": "legal_judgment_chunks",
  "vectors_config": {
    "size": 768,
    "distance": "Cosine"
  },
  "payload_indexes": [
    { "field_name": "source_id", "field_schema": "keyword" },
    { "field_name": "court", "field_schema": "keyword" },
    { "field_name": "citation", "field_schema": "keyword" },
    { "field_name": "judgment_date", "field_schema": "keyword" },
    { "field_name": "precedent_classification", "field_schema": "keyword" }
  ]
}
```

### Vector Payload Structure
```json
{
  "chunk_id": "chunk_insc_2017_644_para_18",
  "judgment_id": "6735a123f1a2b3c4d5e6f717",
  "source_id": "src_insc_puttaswamy_2017",
  "case_name": "Justice K.S. Puttaswamy (Retd.) v. Union of India",
  "court": "Supreme Court of India",
  "official_citation": "(2017) 10 SCC 1",
  "judgment_date": "2017-08-24",
  "para_number": 18,
  "chunk_text": "Privacy postulates the reservation of a private space for the individual, described as the right to be let alone...",
  "page_number": 32,
  "statutory_provisions": ["Constitution of India: Article 21", "Article 14"],
  "precedent_classification": "binding",
  "embedding_model": "gemini-embedding-2",
  "embedding_version": "2.0",
  "embedding_dimension": 768,
  "embedding_task_type": "RETRIEVAL_DOCUMENT"
}
```
