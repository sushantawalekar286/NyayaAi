import axios from 'axios';
import { getServerDeploymentCorpus } from '../constants/legalCorpus.js';

/**
 * Checks the health status of the Python FastAPI AI service.
 * Performs a server-to-server call with optional secret authentication header.
 */
export const checkAiServiceHealth = async () => {
  const aiServiceUrl = process.env.AI_SERVICE_URL || 'http://localhost:8000';
  const secret = process.env.AI_SERVICE_SECRET?.trim();

  const headers = {
    'Accept': 'application/json',
  };

  if (secret) {
    headers['X-AI-Service-Secret'] = secret;
  }

  try {
    const response = await axios.get(`${aiServiceUrl.replace(/\/+$/, '')}/api/v1/health`, {
      headers,
      timeout: 4000,
    });

    return {
      available: true,
      statusCode: response.status,
      data: response.data,
      serviceUrl: aiServiceUrl,
    };
  } catch (error) {
    let errorMessage = 'Failed to connect to AI service';
    let statusCode = 503;

    if (error.code === 'ECONNREFUSED') {
      errorMessage = `Connection refused at ${aiServiceUrl}. Ensure the Python FastAPI service is running.`;
    } else if (error.code === 'ETIMEDOUT' || error.code === 'ECONNABORTED') {
      errorMessage = `Connection to AI service timed out at ${aiServiceUrl}.`;
    } else if (error.response) {
      statusCode = error.response.status;
      errorMessage = error.response.data?.detail || error.response.data?.message || `AI service responded with HTTP ${error.response.status}`;
    } else if (error.message) {
      errorMessage = error.message;
    }

    return {
      available: false,
      statusCode,
      error: errorMessage,
      serviceUrl: aiServiceUrl,
    };
  }
};

/**
 * Invokes the internal Python FastAPI RAG pipeline to generate a source-grounded legal answer.
 * (docs/api-contracts.md Section 3.1)
 */
export const generateLegalChatAnswer = async ({ userId, caseId = null, userMessage, history = [] }) => {
  const aiServiceUrl = process.env.AI_SERVICE_URL || 'http://localhost:8000';
  const secret = process.env.AI_SERVICE_SECRET?.trim();

  const headers = {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
    'X-Legal-Corpus': getServerDeploymentCorpus(),
  };

  if (secret) {
    headers['X-AI-Service-Secret'] = secret;
  }

  const payload = {
    userId: String(userId),
    caseId: caseId ? String(caseId) : null,
    userMessage,
    history: history.map((h) => ({
      sender: h.sender,
      content: h.content,
    })),
  };

  try {
    const response = await axios.post(
      `${aiServiceUrl.replace(/\/+$/, '')}/api/v1/internal/chat/generate`,
      payload,
      {
        headers,
        timeout: 25000,
      }
    );

    return response.data;
  } catch (error) {
    if (error.response) {
      const err = new Error(
        error.response.data?.detail || error.response.data?.message || 'AI service generation error'
      );
      err.statusCode = error.response.status;
      throw err;
    }
    const err = new Error(
      error.code === 'ECONNREFUSED'
        ? 'AI Intelligence service is temporarily unreachable.'
        : `AI Intelligence service error: ${error.message}`
    );
    err.statusCode = 503;
    throw err;
  }
};

/**
 * Invokes the internal Python FastAPI hybrid search endpoint for statutory and case search.
 */
export const searchLegalCorpus = async ({
  query,
  actShortCode = null,
  sectionNumber = null,
  caseId = null,
  userId = null,
  limit = 5,
  scoreThreshold = 0.35,
}) => {
  const aiServiceUrl = process.env.AI_SERVICE_URL || 'http://localhost:8000';
  const secret = process.env.AI_SERVICE_SECRET?.trim();

  const headers = {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
    'X-Legal-Corpus': getServerDeploymentCorpus(),
  };

  if (secret) {
    headers['X-AI-Service-Secret'] = secret;
  }

  const payload = {
    query,
    actShortCode,
    sectionNumber,
    caseId: caseId ? String(caseId) : null,
    userId: userId ? String(userId) : null,
    limit,
    scoreThreshold,
  };

  try {
    const response = await axios.post(
      `${aiServiceUrl.replace(/\/+$/, '')}/api/v1/internal/legal/search`,
      payload,
      {
        headers,
        timeout: 15000,
      }
    );

    return response.data;
  } catch (error) {
    if (error.response) {
      const err = new Error(
        error.response.data?.detail || error.response.data?.message || 'AI search error'
      );
      err.statusCode = error.response.status;
      throw err;
    }
    const err = new Error('AI Intelligence search service is temporarily unreachable.');
    err.statusCode = 503;
    throw err;
  }
};

/**
 * Checks Qdrant vector database health and collection counts via the AI service.
 */
export const checkQdrantHealth = async () => {
  const aiServiceUrl = process.env.AI_SERVICE_URL || 'http://localhost:8000';
  const secret = process.env.AI_SERVICE_SECRET?.trim();

  const headers = {
    'Accept': 'application/json',
  };

  if (secret) {
    headers['X-AI-Service-Secret'] = secret;
  }

  try {
    const response = await axios.get(
      `${aiServiceUrl.replace(/\/+$/, '')}/api/v1/internal/qdrant/health`,
      {
        headers,
        timeout: 4000,
      }
    );

    return response.data?.data || response.data;
  } catch (error) {
    return {
      qdrantReachable: false,
      error: error.message,
    };
  }
};

/**
 * Searches judgments using dense vector embeddings via the internal AI service.
 * (docs/phase-7-api-contracts.md Section 3.1)
 */
export const searchJudgmentsSemantic = async ({ query, court, classification, limit = 10 }) => {
  const aiServiceUrl = process.env.AI_SERVICE_URL || 'http://localhost:8000';
  const secret = process.env.AI_SERVICE_SECRET?.trim();

  const headers = {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
    'X-Legal-Corpus': getServerDeploymentCorpus(),
  };

  if (secret) {
    headers['X-AI-Service-Secret'] = secret;
  }

  try {
    const response = await axios.post(
      `${aiServiceUrl.replace(/\/+$/, '')}/api/v1/internal/judgments/search`,
      { query, court, classification, limit },
      { headers, timeout: 10000 }
    );
    return response.data;
  } catch (error) {
    if (error.response) {
      const err = new Error(
        error.response.data?.detail || error.response.data?.message || 'Semantic judgment search error'
      );
      err.statusCode = error.response.status;
      throw err;
    }
    const err = new Error('AI Intelligence semantic judgment service is temporarily unreachable.');
    err.statusCode = 503;
    throw err;
  }
};

/**
 * Discovers and synthesizes precedents for a legal controversy via the internal AI service.
 * (docs/phase-7-api-contracts.md Section 3.2)
 */
export const findPrecedentsSemantic = async ({
  legalIssue,
  courtFilter,
  statuteFilter,
  maxResults = 5,
}) => {
  const aiServiceUrl = process.env.AI_SERVICE_URL || 'http://localhost:8000';
  const secret = process.env.AI_SERVICE_SECRET?.trim();

  const headers = {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
    'X-Legal-Corpus': getServerDeploymentCorpus(),
  };

  if (secret) {
    headers['X-AI-Service-Secret'] = secret;
  }

  try {
    const response = await axios.post(
      `${aiServiceUrl.replace(/\/+$/, '')}/api/v1/internal/judgments/precedent-finder`,
      { legalIssue, courtFilter, statuteFilter, maxResults },
      { headers, timeout: 15000 }
    );
    return response.data;
  } catch (error) {
    if (error.response) {
      const err = new Error(
        error.response.data?.detail || error.response.data?.message || 'Precedent finder error'
      );
      err.statusCode = error.response.status;
      throw err;
    }
    const err = new Error('AI Precedent Finder service is temporarily unreachable.');
    err.statusCode = 503;
    throw err;
  }
};

/**
 * Invokes the internal Python FastAPI unified legal research assistant pipeline.
 * (Phase 10 Step 2)
 */
export const synthesizeLegalResearch = async ({
  query,
  caseId = null,
  caseContext = null,
  courtFilter = null,
  includeStatutes = true,
  includeJudgments = true,
  limit = 5,
}) => {
  const aiServiceUrl = process.env.AI_SERVICE_URL || 'http://localhost:8000';
  const secret = process.env.AI_SERVICE_SECRET?.trim() || 'nyaya-ai-local-dev-secret';

  const headers = {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
    'X-AI-Service-Secret': secret,
    'X-Legal-Corpus': getServerDeploymentCorpus(),
  };

  const payload = {
    query,
    caseId: caseId ? String(caseId) : null,
    caseContext,
    courtFilter,
    includeStatutes,
    includeJudgments,
    limit,
  };

  try {
    const response = await axios.post(
      `${aiServiceUrl.replace(/\/+$/, '')}/api/v1/internal/research/assistant`,
      payload,
      { headers, timeout: 35000, proxy: false }
    );
    return response.data;
  } catch (error) {
    if (error.response) {
      const err = new Error(
        error.response.data?.detail || error.response.data?.message || 'Legal research assistant error'
      );
      err.statusCode = error.response.status;
      err.upstreamStatus = error.response.status;
      err.code = error.code || 'AI_UPSTREAM_RESPONSE';
      err.data = error.response.data;
      throw err;
    }
    const err = new Error('AI Intelligence legal research service is temporarily unreachable.');
    err.statusCode = 503;
    err.code = error.code || 'AI_SERVICE_UNAVAILABLE';
    throw err;
  }
};

/**
 * Invokes the internal Python FastAPI judgment summarizer endpoint.
 * (Phase 10 Step 2)
 */
export const getJudgmentSummaryFromAi = async ({ judgmentId = null, judgmentData = null }) => {
  const aiServiceUrl = process.env.AI_SERVICE_URL || 'http://localhost:8000';
  const secret = process.env.AI_SERVICE_SECRET?.trim() || 'nyaya-ai-local-dev-secret';

  const headers = {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
    'X-AI-Service-Secret': secret,
    'X-Legal-Corpus': getServerDeploymentCorpus(),
  };

  try {
    const response = await axios.post(
      `${aiServiceUrl.replace(/\/+$/, '')}/api/v1/internal/judgments/summary`,
      { judgmentId: judgmentId ? String(judgmentId) : null, judgmentData },
      { headers, timeout: 20000, proxy: false }
    );
    return response.data;
  } catch (error) {
    if (error.response) {
      const err = new Error(
        error.response.data?.detail || error.response.data?.message || 'Judgment summarization error'
      );
      err.statusCode = error.response.status;
      throw err;
    }
    const err = new Error('AI Judgment summarizer service is temporarily unreachable.');
    err.statusCode = 503;
    throw err;
  }
};

/**
 * Invokes the internal Python FastAPI judgment ingestion pipeline.
 * (Phase 10 Step 2)
 */
export const ingestJudgmentsToAi = async ({ dryRun = false, testMode = false, batchSize = 16 } = {}) => {
  const aiServiceUrl = process.env.AI_SERVICE_URL || 'http://localhost:8000';
  const secret = process.env.AI_SERVICE_SECRET?.trim() || 'nyaya-ai-local-dev-secret';

  const headers = {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
    'X-AI-Service-Secret': secret,
    'X-Legal-Corpus': getServerDeploymentCorpus(),
  };

  try {
    const response = await axios.post(
      `${aiServiceUrl.replace(/\/+$/, '')}/api/v1/internal/judgments/ingest`,
      { dryRun, testMode, batchSize },
      { headers, timeout: 60000, proxy: false }
    );
    return response.data;
  } catch (error) {
    if (error.response) {
      const err = new Error(
        error.response.data?.detail || error.response.data?.message || 'Judgment ingestion error'
      );
      err.statusCode = error.response.status;
      throw err;
    }
    const err = new Error('AI Judgment ingestion service is temporarily unreachable.');
    err.statusCode = 503;
    throw err;
  }
};

/**
 * Invokes the internal Python FastAPI document extraction service.
 * Supports base64 payload.
 * (Phase 8 Step 4)
 */
export const extractDocumentContent = async ({
  documentId,
  fileName,
  mimeType,
  fileBuffer,
  options = {},
}) => {
  const aiServiceUrl = process.env.AI_SERVICE_URL || 'http://localhost:8000';
  const secret = process.env.AI_SERVICE_SECRET?.trim();

  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };

  if (secret) {
    headers['X-AI-Service-Secret'] = secret;
  }

  const contentBase64 = fileBuffer.toString('base64');

  const payload = {
    documentId: String(documentId),
    fileName,
    mimeType,
    contentBase64,
    options,
  };

  try {
    const response = await axios.post(
      `${aiServiceUrl.replace(/\/+$/, '')}/api/v1/internal/documents/extract`,
      payload,
      {
        headers,
        timeout: 45000,
        proxy: false,
        maxContentLength: 50 * 1024 * 1024,
        maxBodyLength: 50 * 1024 * 1024,
      }
    );

    return response.data;
  } catch (error) {
    if (error.response) {
      const err = new Error(
        error.response.data?.detail || error.response.data?.message || 'Document extraction service error'
      );
      err.statusCode = error.response.status;
      err.data = error.response.data;
      throw err;
    }
    const err = new Error(
      error.code === 'ECONNREFUSED'
        ? 'AI Intelligence document extraction service is temporarily unreachable.'
        : `AI extraction service error: ${error.message}`
    );
    err.statusCode = 503;
    throw err;
  }
};

/**
 * Retrieves the OCR engine configuration and capability status from the internal AI service.
 * (Phase 8 Step 4)
 */
export const getOcrStatus = async () => {
  const aiServiceUrl = process.env.AI_SERVICE_URL || 'http://localhost:8000';
  const secret = process.env.AI_SERVICE_SECRET?.trim();

  const headers = {
    Accept: 'application/json',
  };

  if (secret) {
    headers['X-AI-Service-Secret'] = secret;
  }

  try {
    const response = await axios.get(
      `${aiServiceUrl.replace(/\/+$/, '')}/api/v1/internal/documents/ocr-status`,
      {
        headers,
        timeout: 5000,
        proxy: false,
      }
    );

    return response.data;
  } catch (error) {
    if (error.response) {
      const err = new Error(
        error.response.data?.detail || error.response.data?.message || 'Failed to fetch OCR status'
      );
      err.statusCode = error.response.status;
      throw err;
    }
    const err = new Error('AI OCR status service is temporarily unreachable.');
    err.statusCode = 503;
    throw err;
  }
};

/**
 * Invokes the internal Python AI service to classify document structure and extract legal metadata.
 * (Phase 8 Step 5)
 */
export const classifyAndExtractDocumentMetadata = async ({
  documentId,
  fileName,
  format,
  pages = [],
  paragraphs = [],
  tables = [],
  options = {},
}) => {
  const aiServiceUrl = process.env.AI_SERVICE_URL || 'http://localhost:8000';
  const secret = process.env.AI_SERVICE_SECRET?.trim();

  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };

  if (secret) {
    headers['X-AI-Service-Secret'] = secret;
  }

  const payload = {
    documentId: String(documentId),
    fileName: String(fileName),
    format: String(format),
    pages,
    paragraphs,
    tables,
    options,
  };

  try {
    const response = await axios.post(
      `${aiServiceUrl.replace(/\/+$/, '')}/api/v1/internal/documents/analyze-structure`,
      payload,
      {
        headers,
        timeout: 45000,
        proxy: false,
        maxContentLength: 50 * 1024 * 1024,
        maxBodyLength: 50 * 1024 * 1024,
      }
    );

    return response.data;
  } catch (error) {
    if (error.response) {
      const err = new Error(
        error.response.data?.detail || error.response.data?.message || 'Document classification and metadata extraction error'
      );
      err.statusCode = error.response.status;
      err.data = error.response.data;
      throw err;
    }
    const err = new Error(
      error.code === 'ECONNREFUSED'
        ? 'AI Intelligence classification service is temporarily unreachable.'
        : `AI classification service error: ${error.message}`
    );
    err.statusCode = 503;
    throw err;
  }
};

/**
 * Invokes the internal Python AI service to generate a source-grounded document summary.
 * (Phase 8 Step 6)
 */
export const summarizeDocumentContent = async ({
  documentId,
  fileName,
  format,
  pages = [],
  paragraphs = [],
  segments = [],
  tables = [],
  classification = {},
  commonMetadata = {},
  categoryMetadata = {},
  legalReferences = [],
  options = {},
}) => {
  const aiServiceUrl = process.env.AI_SERVICE_URL || 'http://localhost:8000';
  const secret = process.env.AI_SERVICE_SECRET?.trim();

  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };

  if (secret) {
    headers['X-AI-Service-Secret'] = secret;
  }

  const payload = {
    documentId: String(documentId),
    fileName: String(fileName),
    format: String(format),
    pages,
    paragraphs,
    segments,
    tables,
    classification,
    commonMetadata,
    categoryMetadata,
    legalReferences,
    options,
  };

  try {
    const response = await axios.post(
      `${aiServiceUrl.replace(/\/+$/, '')}/api/v1/internal/documents/summarize`,
      payload,
      {
        headers,
        timeout: 60000,
        proxy: false,
        maxContentLength: 50 * 1024 * 1024,
        maxBodyLength: 50 * 1024 * 1024,
      }
    );

    return response.data;
  } catch (error) {
    if (error.response) {
      const err = new Error(
        error.response.data?.detail || error.response.data?.message || 'Document summarization error'
      );
      err.statusCode = error.response.status;
      err.data = error.response.data;
      throw err;
    }
    const err = new Error(
      error.code === 'ECONNREFUSED'
        ? 'AI Intelligence summarization service is temporarily unreachable.'
        : `AI summarization service error: ${error.message}`
    );
    err.statusCode = 503;
    throw err;
  }
};

/**
 * Invokes the internal Python AI service to perform deep FIR and police complaint analysis.
 * (Phase 8 Step 7)
 */
export const analyzeFIRContent = async ({
  documentId,
  fileName,
  format,
  pages = [],
  paragraphs = [],
  segments = [],
  tables = [],
  classification = {},
  commonMetadata = {},
  categoryMetadata = {},
  legalReferences = [],
  options = {},
}) => {
  const aiServiceUrl = process.env.AI_SERVICE_URL || 'http://localhost:8000';
  const secret = process.env.AI_SERVICE_SECRET?.trim();

  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };

  if (secret) {
    headers['X-AI-Service-Secret'] = secret;
  }

  const payload = {
    documentId: String(documentId),
    fileName: String(fileName),
    format: String(format),
    pages,
    paragraphs,
    segments,
    tables,
    classification,
    commonMetadata,
    categoryMetadata,
    legalReferences,
    options,
  };

  try {
    const response = await axios.post(
      `${aiServiceUrl.replace(/\/+$/, '')}/api/v1/internal/documents/fir-analysis`,
      payload,
      {
        headers,
        timeout: 60000,
        proxy: false,
        maxContentLength: 50 * 1024 * 1024,
        maxBodyLength: 50 * 1024 * 1024,
      }
    );

    return response.data;
  } catch (error) {
    if (error.response) {
      const err = new Error(
        error.response.data?.detail || error.response.data?.message || 'FIR deep analysis error'
      );
      err.statusCode = error.response.status;
      err.data = error.response.data;
      throw err;
    }
    const err = new Error(
      error.code === 'ECONNREFUSED'
        ? 'AI Intelligence FIR analysis service is temporarily unreachable.'
        : `AI FIR analysis service error: ${error.message}`
    );
    err.statusCode = 503;
    throw err;
  }
};

/**
 * Invokes the internal Python AI service to perform deep legal notice and notice reply analysis.
 * (Phase 8 Step 8)
 */
export const analyzeLegalNoticeContent = async ({
  documentId,
  fileName,
  format,
  pages = [],
  paragraphs = [],
  segments = [],
  tables = [],
  classification = {},
  commonMetadata = {},
  categoryMetadata = {},
  legalReferences = [],
  options = {},
  originalNoticeDocument = null,
}) => {
  const aiServiceUrl = process.env.AI_SERVICE_URL || 'http://localhost:8000';
  const secret = process.env.AI_SERVICE_SECRET?.trim();

  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };

  if (secret) {
    headers['X-AI-Service-Secret'] = secret;
  }

  const payload = {
    documentId: String(documentId),
    fileName: String(fileName),
    format: String(format),
    pages,
    paragraphs,
    segments,
    tables,
    classification,
    commonMetadata,
    categoryMetadata,
    legalReferences,
    options,
    originalNoticeDocument,
  };

  try {
    const response = await axios.post(
      `${aiServiceUrl.replace(/\/+$/, '')}/api/v1/internal/documents/legal-notice-analysis`,
      payload,
      {
        headers,
        timeout: 60000,
        proxy: false,
        maxContentLength: 50 * 1024 * 1024,
        maxBodyLength: 50 * 1024 * 1024,
      }
    );

    return response.data;
  } catch (error) {
    if (error.response) {
      const err = new Error(
        error.response.data?.detail || error.response.data?.message || 'Legal notice deep analysis error'
      );
      err.statusCode = error.response.status;
      err.data = error.response.data;
      throw err;
    }
    const err = new Error(
      error.code === 'ECONNREFUSED'
        ? 'AI Intelligence legal notice analysis service is temporarily unreachable.'
        : `AI legal notice analysis service error: ${error.message}`
    );
    err.statusCode = 503;
    throw err;
  }
};

/**
 * Performs Contract Deep Analysis via the internal AI service.
 * (docs/phase-8-api-contracts.md Section 1.24 - Phase 8 Step 9)
 */
export const analyzeContractContent = async ({
  documentId,
  fileName,
  format,
  pages = [],
  paragraphs = [],
  segments = [],
  tables = [],
  classification = {},
  commonMetadata = {},
  categoryMetadata = {},
  legalReferences = [],
  options = {},
}) => {
  const aiServiceUrl = process.env.AI_SERVICE_URL || 'http://localhost:8000';
  const secret = process.env.AI_SERVICE_SECRET?.trim();

  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };

  if (secret) {
    headers['X-AI-Service-Secret'] = secret;
  }

  const payload = {
    documentId: String(documentId),
    fileName: String(fileName),
    format: String(format),
    pages,
    paragraphs,
    segments,
    tables,
    classification,
    commonMetadata,
    categoryMetadata,
    legalReferences,
    options,
  };

  try {
    const response = await axios.post(
      `${aiServiceUrl.replace(/\/+$/, '')}/api/v1/internal/documents/contract-analysis`,
      payload,
      {
        headers,
        timeout: 60000,
        proxy: false,
        maxContentLength: 50 * 1024 * 1024,
        maxBodyLength: 50 * 1024 * 1024,
      }
    );

    return response.data;
  } catch (error) {
    if (error.response) {
      const err = new Error(
        error.response.data?.detail || error.response.data?.message || 'Contract deep analysis error'
      );
      err.statusCode = error.response.status;
      err.data = error.response.data;
      throw err;
    }
    const err = new Error(
      error.code === 'ECONNREFUSED'
        ? 'AI Intelligence contract analysis service is temporarily unreachable.'
        : `AI contract analysis service error: ${error.message}`
    );
    err.statusCode = 503;
    throw err;
  }
};

/**
 * Invokes the internal Python FastAPI Document Indexer to embed segments and upsert them into Qdrant.
 * (Phase 8 Step 10: Document-Specific RAG)
 */
export const indexDocumentContent = async ({
  documentId,
  ownerUserId,
  caseId = null,
  fileName,
  documentCategory = 'OTHER',
  segments = [],
}) => {
  const aiServiceUrl = process.env.AI_SERVICE_URL || 'http://localhost:8000';
  const secret = process.env.AI_SERVICE_SECRET?.trim();

  const headers = {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
    'X-Legal-Corpus': getServerDeploymentCorpus(),
  };

  if (secret) {
    headers['X-AI-Service-Secret'] = secret;
  }

  const payload = {
    documentId: String(documentId),
    ownerUserId: String(ownerUserId),
    caseId: caseId ? String(caseId) : null,
    fileName: String(fileName),
    documentCategory: String(documentCategory),
    segments: segments.map((seg, idx) => ({
      segmentIndex: typeof seg.segmentIndex === 'number' ? seg.segmentIndex : idx,
      pageNumber: typeof seg.pageNumber === 'number' ? seg.pageNumber : 1,
      startParagraph: seg.startParagraph ?? null,
      endParagraph: seg.endParagraph ?? null,
      charCount: seg.charCount ?? (seg.text ? seg.text.length : 0),
      text: String(seg.text || ''),
    })),
  };

  try {
    const response = await axios.post(
      `${aiServiceUrl.replace(/\/+$/, '')}/api/v1/internal/documents/index`,
      payload,
      {
        headers,
        timeout: 45000,
        proxy: false,
        maxContentLength: 50 * 1024 * 1024,
        maxBodyLength: 50 * 1024 * 1024,
      }
    );

    return response.data;
  } catch (error) {
    if (error.response) {
      const err = new Error(
        error.response.data?.detail || error.response.data?.message || 'Document indexing error'
      );
      err.statusCode = error.response.status;
      err.data = error.response.data;
      throw err;
    }
    const err = new Error(
      error.code === 'ECONNREFUSED'
        ? 'AI Indexing service is temporarily unreachable.'
        : `AI indexing service error: ${error.message}`
    );
    err.statusCode = 503;
    throw err;
  }
};

/**
 * Invokes the internal Python FastAPI Document Indexer to delete vector points for a document.
 */
export const deleteDocumentVectorIndex = async ({ documentId, ownerUserId }) => {
  const aiServiceUrl = process.env.AI_SERVICE_URL || 'http://localhost:8000';
  const secret = process.env.AI_SERVICE_SECRET?.trim();

  const headers = {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
    'X-Legal-Corpus': getServerDeploymentCorpus(),
  };

  if (secret) {
    headers['X-AI-Service-Secret'] = secret;
  }

  const payload = {
    documentId: String(documentId),
    ownerUserId: String(ownerUserId),
  };

  try {
    const response = await axios.post(
      `${aiServiceUrl.replace(/\/+$/, '')}/api/v1/internal/documents/delete-index`,
      payload,
      {
        headers,
        timeout: 15000,
        proxy: false,
      }
    );

    return response.data;
  } catch (error) {
    // Non-blocking cleanup error logging
    return {
      success: false,
      documentId,
      error: error.response?.data?.message || error.message,
    };
  }
};

/**
 * Invokes the internal Python FastAPI Document RAG Chat generation pipeline.
 * (Phase 8 Step 10: Document-Specific RAG & Chat)
 */
export const generateDocumentChatAnswer = async ({
  question,
  ownerUserId,
  caseId = null,
  selectedDocumentIds = [],
  history = [],
  documents = [],
  options = {},
}) => {
  const aiServiceUrl = process.env.AI_SERVICE_URL || 'http://localhost:8000';
  const secret = process.env.AI_SERVICE_SECRET?.trim();

  const headers = {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
    'X-Legal-Corpus': getServerDeploymentCorpus(),
  };

  if (secret) {
    headers['X-AI-Service-Secret'] = secret;
  }

  const payload = {
    question: String(question),
    ownerUserId: String(ownerUserId),
    caseId: caseId ? String(caseId) : null,
    selectedDocumentIds: selectedDocumentIds.map(String),
    history: history.map((h) => ({
      role: h.role,
      content: h.content,
    })),
    documents: documents.map((doc) => ({
      documentId: String(doc.documentId || doc._id),
      fileName: String(doc.fileName || 'Document'),
      caseId: doc.caseId ? String(doc.caseId) : null,
      category: doc.documentCategory || doc.category || 'OTHER',
      segments: (doc.segments || []).map((seg, idx) => ({
        segmentIndex: typeof seg.segmentIndex === 'number' ? seg.segmentIndex : idx,
        pageNumber: typeof seg.pageNumber === 'number' ? seg.pageNumber : 1,
        startParagraph: seg.startParagraph ?? null,
        endParagraph: seg.endParagraph ?? null,
        charCount: seg.charCount ?? (seg.text ? seg.text.length : 0),
        text: String(seg.text || ''),
      })),
    })),
    options,
  };

  try {
    const response = await axios.post(
      `${aiServiceUrl.replace(/\/+$/, '')}/api/v1/internal/documents/chat/generate`,
      payload,
      {
        headers,
        timeout: 60000,
        proxy: false,
        maxContentLength: 50 * 1024 * 1024,
        maxBodyLength: 50 * 1024 * 1024,
      }
    );

    return response.data;
  } catch (error) {
    if (error.response) {
      const err = new Error(
        error.response.data?.detail || error.response.data?.message || 'Document chat generation error'
      );
      err.statusCode = error.response.status;
      err.data = error.response.data;
      throw err;
    }
    const err = new Error(
      error.code === 'ECONNREFUSED'
        ? 'AI Document Chat service is temporarily unreachable.'
        : `AI document chat service error: ${error.message}`
    );
    err.statusCode = 503;
    throw err;
  }
};

/**
 * Invokes the internal Python FastAPI Document Comparison Engine.
 * (Phase 8 Step 11: Multi-Document Comparison Engine)
 */
export const compareDocumentsContent = async ({
  comparisonType = 'GENERAL',
  documents = [],
  title = null,
  options = {},
}) => {
  const aiServiceUrl = process.env.AI_SERVICE_URL || 'http://localhost:8000';
  const secret = process.env.AI_SERVICE_SECRET?.trim();

  const headers = {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
    'X-Legal-Corpus': getServerDeploymentCorpus(),
  };

  if (secret) {
    headers['X-AI-Service-Secret'] = secret;
  }

  const payload = {
    comparisonType: String(comparisonType),
    title: title ? String(title) : null,
    options,
    documents: documents.map((doc) => ({
      documentId: String(doc.documentId || doc._id),
      fileName: String(doc.fileName || 'Document'),
      documentCategory: String(doc.documentCategory || doc.category || 'OTHER'),
      documentType: doc.documentType ? String(doc.documentType) : null,
      documentDate: doc.documentDate ? String(doc.documentDate) : null,
      executionDate: doc.executionDate ? String(doc.executionDate) : null,
      effectiveDate: doc.effectiveDate ? String(doc.effectiveDate) : null,
      pages: doc.pages || [],
      paragraphs: doc.paragraphs || [],
      segments: doc.segments || [],
      existingAnalysis: doc.existingAnalysis || null,
    })),
  };

  try {
    const response = await axios.post(
      `${aiServiceUrl.replace(/\/+$/, '')}/api/v1/internal/documents/compare`,
      payload,
      {
        headers,
        timeout: 90000,
        proxy: false,
        maxContentLength: 50 * 1024 * 1024,
        maxBodyLength: 50 * 1024 * 1024,
      }
    );

    return response.data;
  } catch (error) {
    if (error.response) {
      const err = new Error(
        error.response.data?.detail || error.response.data?.message || 'Document comparison error'
      );
      err.statusCode = error.response.status;
      err.data = error.response.data;
      throw err;
    }
    const err = new Error(
      error.code === 'ECONNREFUSED'
        ? 'AI Intelligence comparison service is temporarily unreachable.'
        : `AI comparison service error: ${error.message}`
    );
    err.statusCode = 503;
    throw err;
  }
};

/**
 * Invokes the internal Python FastAPI Case Intelligence Engine.
 * (Phase 9: Multi-Document Case Intelligence & Chronology Reasoning)
 */
export const generateCaseIntelligence = async ({
  caseId,
  ownerId,
  caseRefNumber = null,
  title,
  court = null,
  caseType = null,
  clientName = null,
  opposingParty = null,
  description = null,
  documents = [],
  userEnteredEvents = [],
  userEnteredParties = [],
  focusAreas = [],
  forceReanalysis = false,
}) => {
  const aiServiceUrl = process.env.AI_SERVICE_URL || 'http://localhost:8000';
  const secret = process.env.AI_SERVICE_SECRET?.trim() || 'nyaya-ai-local-dev-secret';

  const headers = {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
    'X-AI-Service-Secret': secret,
    'X-Legal-Corpus': getServerDeploymentCorpus(),
  };

  const payload = {
    caseId: String(caseId),
    ownerId: String(ownerId),
    caseRefNumber: caseRefNumber ? String(caseRefNumber) : null,
    title: String(title || 'Case Matter'),
    court: court ? String(court) : null,
    caseType: caseType ? String(caseType) : null,
    clientName: clientName ? String(clientName) : null,
    opposingParty: opposingParty ? String(opposingParty) : null,
    description: description ? String(description) : null,
    documents: documents.map((doc) => ({
      documentId: String(doc.documentId || doc._id),
      fileName: String(doc.fileName || 'Document'),
      documentCategory: doc.documentCategory || doc.category || null,
      extractedText: doc.extractedText ? String(doc.extractedText) : null,
      pages: doc.pages || [],
      intelligenceArtifact: doc.intelligenceArtifact || null,
    })),
    userEnteredEvents: userEnteredEvents.map((ev) => ({
      eventDate: ev.eventDate ? (ev.eventDate instanceof Date ? ev.eventDate.toISOString().split('T')[0] : String(ev.eventDate)) : '',
      title: String(ev.title || 'Milestone'),
      description: String(ev.description || ev.title || ''),
      eventType: String(ev.eventType || 'Hearing'),
      orderSummary: ev.orderSummary ? String(ev.orderSummary) : null,
      nextSteps: ev.nextSteps ? String(ev.nextSteps) : null,
      isVerified: Boolean(ev.isVerified !== false),
    })),
    userEnteredParties: userEnteredParties.map((p) => ({
      name: String(p.name || ''),
      role: String(p.role || 'Other'),
      entityType: p.entityType ? String(p.entityType) : 'Individual',
      description: p.description ? String(p.description) : null,
      representedBy: p.representedBy ? String(p.representedBy) : null,
      contactInfo: p.contactInfo || null,
      isVerified: Boolean(p.isVerified !== false),
    })),
    focusAreas: Array.isArray(focusAreas) ? focusAreas : [],
    forceReanalysis: Boolean(forceReanalysis),
  };

  try {
    const response = await axios.post(
      `${aiServiceUrl.replace(/\/+$/, '')}/api/v1/internal/cases/intelligence/generate`,
      payload,
      {
        headers,
        timeout: 90000,
        proxy: false,
        maxContentLength: 50 * 1024 * 1024,
        maxBodyLength: 50 * 1024 * 1024,
      }
    );

    return response.data;
  } catch (error) {
    if (error.response) {
      const err = new Error(
        error.response.data?.detail || error.response.data?.message || 'Case intelligence service error'
      );
      err.statusCode = error.response.status;
      err.data = error.response.data;
      throw err;
    }
    const err = new Error(
      error.code === 'ECONNREFUSED'
        ? 'Internal AI Case Intelligence service is temporarily unreachable.'
        : `AI case intelligence service error: ${error.message}`
    );
    err.statusCode = 503;
    throw err;
  }
};

/**
 * Streams source-grounded legal chat tokens from Python FastAPI using Server-Sent Events.
 */
export const streamLegalChatAnswer = async ({
  userId,
  caseId = null,
  userMessage,
  history = [],
  signal,
}) => {
  const aiServiceUrl = process.env.AI_SERVICE_URL || 'http://localhost:8000';
  const secret = process.env.AI_SERVICE_SECRET?.trim();

  const headers = {
    'Content-Type': 'application/json',
    'Accept': 'text/event-stream, application/json',
    'X-Legal-Corpus': getServerDeploymentCorpus(),
  };

  if (secret) {
    headers['X-AI-Service-Secret'] = secret;
  }

  const payload = {
    userId: String(userId),
    caseId: caseId ? String(caseId) : null,
    userMessage,
    history: history.map((h) => ({
      sender: h.sender,
      content: h.content,
    })),
  };

  return axios.post(
    `${aiServiceUrl.replace(/\/+$/, '')}/api/v1/internal/chat/stream`,
    payload,
    {
      headers,
      responseType: 'stream',
      timeout: 60000,
      signal,
    }
  );
};

