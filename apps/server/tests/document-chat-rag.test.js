import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import app from '../src/app.js';
import User from '../src/models/User.js';
import Document from '../src/models/Document.js';
import DocumentChatSession from '../src/models/DocumentChatSession.js';
import DocumentChatMessage from '../src/models/DocumentChatMessage.js';
import storageService from '../src/services/storage.service.js';
import { MANDATORY_DOCUMENT_CHAT_DISCLAIMER } from '../src/controllers/documentChat.controller.js';

const TEST_PORT = 5118;
const AI_MOCK_PORT = 5119;
const BASE_URL = `http://localhost:${TEST_PORT}/api/v1`;
const TEST_DB_URI = 'mongodb://localhost:27017/nyaya_ai_doc_chat_rag_test';
const TEST_STORAGE_DIR = path.resolve('storage/test_doc_chat_storage');

let server;
let mockAiServer;
let citizenA;
let tokenA;
let citizenB;
let tokenB;

let nextAiResponse = null;
let aiRequestLog = [];

describe('Phase 8 Step 10: Document-Specific RAG & Chat Engine', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = 'test-suite-super-secret-jwt-key-min-32-chars-long';
    process.env.COOKIE_SECRET = 'test-suite-cookie-secret-min-32-chars-long';
    process.env.PRIVATE_STORAGE_DIR = TEST_STORAGE_DIR;
    process.env.AI_SERVICE_URL = `http://localhost:${AI_MOCK_PORT}`;
    process.env.AI_SERVICE_SECRET = 'test-ai-internal-secret-chat-rag';

    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(TEST_DB_URI, { serverSelectionTimeoutMS: 5000 });
    }

    await User.deleteMany({});
    await Document.deleteMany({});
    await DocumentChatSession.deleteMany({});
    await DocumentChatMessage.deleteMany({});
    await Document.syncIndexes();

    await fs.promises.rm(TEST_STORAGE_DIR, { recursive: true, force: true }).catch(() => {});
    await fs.promises.mkdir(TEST_STORAGE_DIR, { recursive: true });

    // 1. Start Mock AI Service on AI_MOCK_PORT
    await new Promise((resolve) => {
      mockAiServer = http.createServer(async (req, res) => {
        let body = '';
        req.on('data', (chunk) => {
          body += chunk;
        });

        req.on('end', () => {
          const secret = req.headers['x-ai-service-secret'];
          const allowedSecrets = [
            'test-ai-internal-secret-chat-rag',
            'nyaya-ai-local-dev-secret',
            process.env.AI_SERVICE_SECRET,
          ];
          if (!allowedSecrets.includes(secret)) {
            res.writeHead(403, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ detail: 'Invalid internal AI service secret' }));
          }

          let parsedBody = null;
          try {
            if (body) parsedBody = JSON.parse(body);
          } catch {}

          aiRequestLog.push({
            url: req.url,
            method: req.method,
            body: parsedBody,
          });

          // Route: POST /api/v1/internal/documents/index
          if (req.url === '/api/v1/internal/documents/index' && req.method === 'POST') {
            if (nextAiResponse) {
              const resp = nextAiResponse;
              nextAiResponse = null;
              res.writeHead(resp.httpStatus || 200, { 'Content-Type': 'application/json' });
              return res.end(JSON.stringify(resp.body));
            }

            const docId = parsedBody?.documentId || 'doc-1';
            const segments = parsedBody?.segments || [];
            return res.end(
              JSON.stringify({
                success: true,
                documentId: docId,
                indexedChunks: segments.length,
                status: 'completed',
                collectionName: 'case_document_chunks',
                message: `Successfully indexed ${segments.length} chunks.`,
              })
            );
          }

          // Route: POST /api/v1/internal/documents/delete-index
          if (req.url === '/api/v1/internal/documents/delete-index' && req.method === 'POST') {
            const docId = parsedBody?.documentId || 'doc-1';
            return res.end(
              JSON.stringify({
                success: true,
                documentId: docId,
                deletedChunks: 3,
                status: 'deleted',
                message: 'Successfully removed points from Qdrant.',
              })
            );
          }

          // Route: POST /api/v1/internal/documents/chat/generate
          if (req.url === '/api/v1/internal/documents/chat/generate' && req.method === 'POST') {
            if (nextAiResponse) {
              const resp = nextAiResponse;
              nextAiResponse = null;
              res.writeHead(resp.httpStatus || 200, { 'Content-Type': 'application/json' });
              return res.end(JSON.stringify(resp.body));
            }

            const question = parsedBody?.question || '';
            const selectedDocs = parsedBody?.selectedDocumentIds || [];

            return res.end(
              JSON.stringify({
                success: true,
                answer: `Based on the uploaded document, the monthly rent is Rs. 5,00,000/- [Document: Commercial_Lease.pdf, Page: 2, Clause 3.].`,
                citations: [
                  {
                    documentId: selectedDocs[0] || 'doc-lease-01',
                    fileName: 'Commercial_Lease.pdf',
                    pageNumber: 2,
                    clauseNumber: 'Clause 3',
                    excerpt: 'The Lessee shall pay monthly rent of Rs. 5,00,000/- on or before the 7th day of each calendar month.',
                    groundingScore: 0.95,
                    verificationStatus: 'SUPPORTED',
                  },
                ],
                retrievalMetadata: {
                  retrievalMode: 'SEMANTIC',
                  chunksRetrieved: 2,
                  topK: 5,
                  scoreThreshold: 0.35,
                },
                generationMode: 'GEMINI',
                groundingStatus: 'SUPPORTED',
                model: 'gemini-3.8-flash',
                disclaimer: MANDATORY_DOCUMENT_CHAT_DISCLAIMER,
              })
            );
          }

          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ detail: 'Not Found' }));
        });
      });

      mockAiServer.listen(AI_MOCK_PORT, () => {
        resolve();
      });
    });

    // 2. Start Express app on TEST_PORT
    await new Promise((resolve) => {
      server = app.listen(TEST_PORT, () => {
        resolve();
      });
    });

    // 3. Create test users & auth tokens
    const passCitizen = await User.hashPassword('CitizenPass@123');
    citizenA = await User.create({
      fullName: 'Citizen Alpha',
      email: 'citizen.alpha.chatrag@testnyaya.com',
      passwordHash: passCitizen,
      role: 'Law Student',
      isEmailVerified: true,
    });

    citizenB = await User.create({
      fullName: 'Citizen Beta',
      email: 'citizen.beta.chatrag@testnyaya.com',
      passwordHash: passCitizen,
      role: 'Law Student',
      isEmailVerified: true,
    });

    const loginResA = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'citizen.alpha.chatrag@testnyaya.com',
        password: 'CitizenPass@123',
      }),
    });
    const dataA = await loginResA.json();
    tokenA = dataA.data?.accessToken;

    const loginResB = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'citizen.beta.chatrag@testnyaya.com',
        password: 'CitizenPass@123',
      }),
    });
    const dataB = await loginResB.json();
    tokenB = dataB.data?.accessToken;
  });

  after(async () => {
    if (server) await new Promise((r) => server.close(r));
    if (mockAiServer) await new Promise((r) => mockAiServer.close(r));
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.close();
    }
    await fs.promises.rm(TEST_STORAGE_DIR, { recursive: true, force: true }).catch(() => {});
  });

  // Helper to create test document
  const createTestDoc = async ({ ownerId, fileName, category = 'CONTRACT', isExtracted = true }) => {
    const storageKey = `test_chat_${Date.now()}_${Math.random().toString(36).substring(7)}.pdf`;
    await storageService.saveFile({
      storageKey,
      buffer: Buffer.from('%PDF-1.4 Mock legal document content for RAG testing'),
    });

    if (isExtracted) {
      const extractionKey = `${storageKey}.extraction.json`;
      const extractionData = {
        documentId: 'temp',
        fileName,
        pages: [{ pageNumber: 1, text: 'Sample page 1' }, { pageNumber: 2, text: 'Sample page 2' }],
        paragraphs: [
          { pageNumber: 1, text: 'Commercial Lease Agreement between Lessor and Lessee.' },
          { pageNumber: 2, text: 'Clause 3. Rent: The Lessee shall pay monthly rent of Rs. 5,00,000/-.' },
        ],
        segments: [
          {
            segmentIndex: 0,
            pageNumber: 1,
            startParagraph: 0,
            endParagraph: 0,
            charCount: 65,
            text: 'Commercial Lease Agreement between Lessor and Lessee.',
          },
          {
            segmentIndex: 1,
            pageNumber: 2,
            startParagraph: 1,
            endParagraph: 1,
            charCount: 68,
            text: 'Clause 3. Rent: The Lessee shall pay monthly rent of Rs. 5,00,000/-.',
          },
        ],
      };
      await storageService.saveFile({
        storageKey: extractionKey,
        buffer: Buffer.from(JSON.stringify(extractionData)),
      });
    }

    const doc = await Document.create({
      ownerId,
      fileName,
      fileSizeBytes: 1024,
      mimeType: 'application/pdf',
      documentCategory: category,
      storageKey,
      pageCount: 2,
      paragraphCount: 2,
      sha256Hash: crypto.createHash('sha256').update(storageKey).digest('hex'),
      extraction: isExtracted
        ? {
            status: 'completed',
            extractedAt: new Date(),
            hasArtifact: true,
          }
        : {
            status: 'pending',
            hasArtifact: false,
          },
    });

    return doc;
  };

  it('1. Rejects unauthenticated requests to document indexing with 401', async () => {
    const res = await fetch(`${BASE_URL}/documents/some-id/index`, {
      method: 'POST',
    });
    assert.equal(res.status, 401);
  });

  it('2. Enforces anti-IDOR: Rejects indexing of another user document with 403', async () => {
    const docA = await createTestDoc({ ownerId: citizenA._id, fileName: 'LeaseA.pdf' });
    const res = await fetch(`${BASE_URL}/documents/${docA._id}/index`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenB}`,
      },
    });
    assert.equal(res.status, 403);
    const data = await res.json();
    assert.equal(data.error.code, 'FORBIDDEN');
  });

  it('3. Rejects invalid document ID format with 400', async () => {
    const res = await fetch(`${BASE_URL}/documents/not-a-valid-object-id/index`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
      },
    });
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.equal(data.error.code, 'INVALID_ID');
  });

  it('4. Rejects indexing unextracted document with 400 DOCUMENT_NOT_EXTRACTED', async () => {
    const unextractedDoc = await createTestDoc({
      ownerId: citizenA._id,
      fileName: 'Unextracted.pdf',
      isExtracted: false,
    });

    const res = await fetch(`${BASE_URL}/documents/${unextractedDoc._id}/index`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
      },
    });
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.equal(data.error.code, 'DOCUMENT_NOT_EXTRACTED');
  });

  it('5. Successfully indexes document segments and updates vectorIndexing metadata with 200', async () => {
    const docA = await createTestDoc({ ownerId: citizenA._id, fileName: 'AgreementA.pdf' });

    const res = await fetch(`${BASE_URL}/documents/${docA._id}/index`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
      },
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(data.data.status, 'completed');
    assert.equal(data.data.chunkCount, 2);
    assert.equal(data.data.collectionName, 'case_document_chunks');

    // Verify persisted doc in DB
    const updatedDoc = await Document.findById(docA._id);
    assert.equal(updatedDoc.vectorIndexing.status, 'completed');
    assert.equal(updatedDoc.vectorIndexing.chunkCount, 2);
    assert.ok(updatedDoc.vectorIndexing.indexedAt);
  });

  it('6. Retrieves indexing status via GET /api/v1/documents/:docId/indexing-status', async () => {
    const docA = await createTestDoc({ ownerId: citizenA._id, fileName: 'StatusDoc.pdf' });
    docA.vectorIndexing = {
      status: 'completed',
      chunkCount: 5,
      embeddingModel: 'gemini-embedding-2',
      collectionName: 'case_document_chunks',
      indexedAt: new Date(),
    };
    await docA.save();

    const res = await fetch(`${BASE_URL}/documents/${docA._id}/indexing-status`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${tokenA}`,
      },
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(data.data.status, 'completed');
    assert.equal(data.data.chunkCount, 5);
  });

  it('7. Enforces concurrency protection with 409 INDEXING_ALREADY_IN_PROGRESS', async () => {
    const docA = await createTestDoc({ ownerId: citizenA._id, fileName: 'ConcurrentDoc.pdf' });
    docA.vectorIndexing = {
      status: 'processing',
    };
    await docA.save();

    const res = await fetch(`${BASE_URL}/documents/${docA._id}/index`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
      },
    });
    assert.equal(res.status, 409);
    const data = await res.json();
    assert.equal(data.error.code, 'INDEXING_ALREADY_IN_PROGRESS');
  });

  it('8. Rejects unauthenticated chat session creation with 401', async () => {
    const res = await fetch(`${BASE_URL}/documents/chat/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ documentIds: [] }),
    });
    assert.equal(res.status, 401);
  });

  it('9. Rejects empty document selection with 400 MISSING_DOCUMENTS', async () => {
    const res = await fetch(`${BASE_URL}/documents/chat/sessions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ documentIds: [] }),
    });
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.equal(data.error.code, 'MISSING_DOCUMENTS');
  });

  it('10. Rejects non-existent document ID with 404 DOCUMENT_NOT_FOUND', async () => {
    const fakeId = new mongoose.Types.ObjectId();
    const res = await fetch(`${BASE_URL}/documents/chat/sessions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ documentIds: [fakeId.toString()] }),
    });
    assert.equal(res.status, 404);
    const data = await res.json();
    assert.equal(data.error.code, 'DOCUMENT_NOT_FOUND');
  });

  it('11. Anti-IDOR: Rejects session creation with another user document with 403 FORBIDDEN', async () => {
    const docB = await createTestDoc({ ownerId: citizenB._id, fileName: 'PrivateDocB.pdf' });

    const res = await fetch(`${BASE_URL}/documents/chat/sessions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ documentIds: [docB._id.toString()] }),
    });
    assert.equal(res.status, 403);
    const data = await res.json();
    assert.equal(data.error.code, 'FORBIDDEN');
  });

  let createdSessionId = null;

  it('12. Creates chat session with single document successfully with 201', async () => {
    const docA = await createTestDoc({ ownerId: citizenA._id, fileName: 'CommercialLease.pdf' });

    const res = await fetch(`${BASE_URL}/documents/chat/sessions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        documentIds: [docA._id.toString()],
        title: 'Lease Agreement Consultation',
      }),
    });
    assert.equal(res.status, 201);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(data.data.title, 'Lease Agreement Consultation');
    assert.equal(data.data.documentIds.length, 1);
    createdSessionId = data.data._id;
  });

  it('13. Creates multi-document chat session with 201', async () => {
    const doc1 = await createTestDoc({ ownerId: citizenA._id, fileName: 'Doc1.pdf' });
    const doc2 = await createTestDoc({ ownerId: citizenA._id, fileName: 'Doc2.pdf' });

    const res = await fetch(`${BASE_URL}/documents/chat/sessions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        documentIds: [doc1._id.toString(), doc2._id.toString()],
      }),
    });
    assert.equal(res.status, 201);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(data.data.documentIds.length, 2);
    assert.ok(data.data.title.includes('Multi-doc Chat'));
  });

  it('14. Lists active chat sessions for authenticated user with 200', async () => {
    const res = await fetch(`${BASE_URL}/documents/chat/sessions`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${tokenA}`,
      },
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.ok(data.count >= 2);
  });

  it('15. Anti-IDOR: Rejects retrieving another user chat session with 403', async () => {
    const res = await fetch(`${BASE_URL}/documents/chat/sessions/${createdSessionId}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${tokenB}`,
      },
    });
    assert.equal(res.status, 403);
    const data = await res.json();
    assert.equal(data.error.code, 'FORBIDDEN');
  });

  it('16. Rejects empty message with 400 EMPTY_MESSAGE', async () => {
    const res = await fetch(`${BASE_URL}/documents/chat/sessions/${createdSessionId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ content: '   ' }),
    });
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.equal(data.error.code, 'EMPTY_MESSAGE');
  });

  it('17. Rejects message exceeding 2000 characters with 400 MESSAGE_TOO_LONG', async () => {
    const longMsg = 'A'.repeat(2005);
    const res = await fetch(`${BASE_URL}/documents/chat/sessions/${createdSessionId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ content: longMsg }),
    });
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.equal(data.error.code, 'MESSAGE_TOO_LONG');
  });

  it('18. Anti-IDOR: Rejects sending message into another user session with 403', async () => {
    const res = await fetch(`${BASE_URL}/documents/chat/sessions/${createdSessionId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenB}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ content: 'What is the rent?' }),
    });
    assert.equal(res.status, 403);
    const data = await res.json();
    assert.equal(data.error.code, 'FORBIDDEN');
  });

  it('19. Submits question, invokes RAG, saves messages, and returns answer with citations & disclaimer', async () => {
    const res = await fetch(`${BASE_URL}/documents/chat/sessions/${createdSessionId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ content: 'What is the monthly rent under Clause 3?' }),
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);

    // Verify user message
    assert.equal(data.data.userMessage.role, 'user');
    assert.equal(data.data.userMessage.content, 'What is the monthly rent under Clause 3?');

    // Verify assistant message & citations
    assert.equal(data.data.assistantMessage.role, 'assistant');
    assert.ok(data.data.assistantMessage.content.includes('5,00,000'));
    assert.equal(data.data.assistantMessage.citations.length, 1);
    assert.equal(data.data.assistantMessage.citations[0].verificationStatus, 'SUPPORTED');
    assert.equal(data.data.assistantMessage.groundingStatus, 'SUPPORTED');

    // Verify disclaimer
    assert.equal(data.data.disclaimer, MANDATORY_DOCUMENT_CHAT_DISCLAIMER);

    // Verify session updated in DB
    const session = await DocumentChatSession.findById(createdSessionId);
    assert.equal(session.messageCount, 2);
  });

  it('20. Retrieves paginated conversation history via GET /api/v1/documents/chat/sessions/:id/messages', async () => {
    const res = await fetch(`${BASE_URL}/documents/chat/sessions/${createdSessionId}/messages`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${tokenA}`,
      },
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(data.count, 2);
    assert.equal(data.data[0].role, 'user');
    assert.equal(data.data[1].role, 'assistant');
  });

  it('21. Anti-IDOR: Rejects deleting another user session with 403', async () => {
    const res = await fetch(`${BASE_URL}/documents/chat/sessions/${createdSessionId}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${tokenB}`,
      },
    });
    assert.equal(res.status, 403);
  });

  it('22. Deletes chat session and cascades deletion of its messages with 200', async () => {
    const res = await fetch(`${BASE_URL}/documents/chat/sessions/${createdSessionId}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${tokenA}`,
      },
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);

    // Verify session and messages are deleted
    const session = await DocumentChatSession.findById(createdSessionId);
    assert.equal(session, null);

    const remainingMessages = await DocumentChatMessage.find({ sessionId: createdSessionId });
    assert.equal(remainingMessages.length, 0);
  });

  it('23. Deleting document triggers cleanup of Qdrant vector index points', async () => {
    const docToDelete = await createTestDoc({ ownerId: citizenA._id, fileName: 'DeleteMe.pdf' });

    const res = await fetch(`${BASE_URL}/documents/${docToDelete._id}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${tokenA}`,
      },
    });
    assert.equal(res.status, 200);

    // Check that delete-index was requested on mock AI server
    const deleteReq = aiRequestLog.find(
      (r) => r.url === '/api/v1/internal/documents/delete-index' && r.body?.documentId === docToDelete._id.toString()
    );
    assert.ok(deleteReq, 'Expected /api/v1/internal/documents/delete-index to have been called');
  });
});
