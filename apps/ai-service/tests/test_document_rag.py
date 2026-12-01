import os
import unittest
from unittest.mock import patch, MagicMock
from fastapi.testclient import TestClient

from app.main import app
from app.core.config import settings
from app.schemas.document_rag import (
    DocumentIndexRequest,
    DocumentIndexResponse,
    DocumentSegmentInput,
    DocumentChatGenerateRequest,
    DocumentChatGenerateResponse,
    DocumentCitation,
)
from app.services.document_indexer import DocumentIndexer
from app.services.document_retriever import DocumentRetriever
from app.services.document_citation_verifier import DocumentCitationVerifier
from app.services.document_rag_service import DocumentRAGService
from app.services.qdrant_service import QdrantService
from app.services.embedding_service import EmbeddingService

SAMPLE_LEASE_SEGMENTS = [
    DocumentSegmentInput(
        segmentIndex=0,
        pageNumber=1,
        startParagraph=0,
        endParagraph=2,
        charCount=250,
        text="Commercial Lease Agreement between CyberEdge Real Estate LLP (Lessor) and Quantico Analytics India Pvt Ltd (Lessee) for office premises at Sector 62, Noida.",
    ),
    DocumentSegmentInput(
        segmentIndex=1,
        pageNumber=2,
        startParagraph=3,
        endParagraph=4,
        charCount=300,
        text="Clause 3. Rent: The Lessee shall pay monthly rent of Rs. 5,00,000/- on or before the 7th day of each calendar month. Security deposit is Rs. 30,00,000/-.",
    ),
    DocumentSegmentInput(
        segmentIndex=2,
        pageNumber=3,
        startParagraph=5,
        endParagraph=6,
        charCount=280,
        text="Clause 11. Termination: Either party may terminate this Lease Agreement by giving three (3) months prior written notice after the expiry of the 36-month lock-in period.",
    ),
]


class TestDocumentRAGAndChat(unittest.TestCase):
    """
    Test suite for Phase 8 Step 10: Document-Specific RAG & Chat.
    Verifies indexing, strict tenant isolation, retrieval filtering, citation verification,
    lexical fallback, prompt boundary defenses, and API endpoints.
    """

    def setUp(self):
        self.orig_mock_qdrant = os.environ.get("NYAYA_MOCK_QDRANT")
        os.environ["NYAYA_MOCK_QDRANT"] = "1"
        self.client = TestClient(app)
        self.valid_secret = settings.AI_SERVICE_SECRET or "nyaya-ai-local-dev-secret"
        self.headers = {"X-AI-Service-Secret": self.valid_secret}

        # Setup mock Qdrant and Embedding services for deterministic tests
        self.mock_qdrant = QdrantService(mock_mode=True)
        self.mock_qdrant._mock_storage["case_document_chunks"] = []
        self.mock_embedding = EmbeddingService(mock_mode=True)

        self.indexer = DocumentIndexer(
            embedding_service=self.mock_embedding,
            qdrant_service=self.mock_qdrant,
        )
        self.retriever = DocumentRetriever(
            embedding_service=self.mock_embedding,
            qdrant_service=self.mock_qdrant,
        )
        self.citation_verifier = DocumentCitationVerifier()
        self.rag_service = DocumentRAGService(
            retriever=self.retriever,
            citation_verifier=self.citation_verifier,
        )

    def tearDown(self):
        if self.orig_mock_qdrant is not None:
            os.environ["NYAYA_MOCK_QDRANT"] = self.orig_mock_qdrant
        else:
            os.environ.pop("NYAYA_MOCK_QDRANT", None)

    def test_document_indexing_and_idempotency(self):
        """Validates that extracted segments are indexed into Qdrant idempotently."""
        req = DocumentIndexRequest(
            documentId="doc-lease-001",
            ownerUserId="user-alice-123",
            caseId="case-matter-999",
            fileName="Lease_Agreement.pdf",
            documentCategory="CONTRACT",
            segments=SAMPLE_LEASE_SEGMENTS,
        )

        # 1. First indexing run
        res1 = self.indexer.index_document(req)
        self.assertTrue(res1.success)
        self.assertEqual(res1.indexedChunks, 3)
        self.assertEqual(res1.collectionName, "case_document_chunks")

        stored_points = self.mock_qdrant._mock_storage["case_document_chunks"]
        self.assertEqual(len(stored_points), 3)

        # Verify point payload structure
        pt = stored_points[0]["payload"]
        self.assertEqual(pt["document_id"], "doc-lease-001")
        self.assertEqual(pt["owner_user_id"], "user-alice-123")
        self.assertEqual(pt["case_id"], "case-matter-999")
        self.assertEqual(pt["page_number"], 1)

        # 2. Re-indexing the same document (Idempotency) must not duplicate points
        res2 = self.indexer.index_document(req)
        self.assertTrue(res2.success)
        self.assertEqual(res2.indexedChunks, 3)
        self.assertEqual(len(self.mock_qdrant._mock_storage["case_document_chunks"]), 3)

    def test_delete_document_index_points(self):
        """Validates that deleting document points purges them from case_document_chunks."""
        req = DocumentIndexRequest(
            documentId="doc-lease-002",
            ownerUserId="user-alice-123",
            fileName="Lease_Agreement.pdf",
            segments=SAMPLE_LEASE_SEGMENTS,
        )
        self.indexer.index_document(req)
        self.assertEqual(len(self.mock_qdrant._mock_storage["case_document_chunks"]), 3)

        # Delete points
        deleted = self.indexer.delete_document_points("doc-lease-002", "user-alice-123")
        self.assertTrue(deleted)
        self.assertEqual(len(self.mock_qdrant._mock_storage["case_document_chunks"]), 0)

    def test_document_retrieval_strict_tenant_isolation(self):
        """Verifies that User B cannot retrieve User A's indexed document chunks."""
        # Index document for User A
        reqA = DocumentIndexRequest(
            documentId="doc-user-a-01",
            ownerUserId="user-alice",
            fileName="Secret_Contract.pdf",
            segments=SAMPLE_LEASE_SEGMENTS,
        )
        self.indexer.index_document(reqA)

        # 1. User A retrieves chunks successfully
        resA = self.retriever.retrieve(
            query="What is the monthly rent?",
            owner_user_id="user-alice",
            selected_document_ids=["doc-user-a-01"],
            score_threshold=0.0,
        )
        self.assertGreaterEqual(len(resA["chunks"]), 1)
        self.assertEqual(resA["chunks"][0]["documentId"], "doc-user-a-01")

        # 2. User B attempting to query User A's document must get 0 chunks
        resB = self.retriever.retrieve(
            query="What is the monthly rent?",
            owner_user_id="user-bob",
            selected_document_ids=["doc-user-a-01"],
            score_threshold=0.0,
        )
        self.assertEqual(len(resB["chunks"]), 0)

    def test_document_retrieval_selected_document_filtering(self):
        """Verifies that retrieval is restricted strictly to selected document IDs."""
        # User owns two documents: Doc 1 and Doc 2
        req1 = DocumentIndexRequest(
            documentId="doc-1",
            ownerUserId="user-alice",
            fileName="Document1.pdf",
            segments=[
                DocumentSegmentInput(segmentIndex=0, pageNumber=1, text="Document 1 discusses arbitration in Delhi.")
            ],
        )
        req2 = DocumentIndexRequest(
            documentId="doc-2",
            ownerUserId="user-alice",
            fileName="Document2.pdf",
            segments=[
                DocumentSegmentInput(segmentIndex=0, pageNumber=1, text="Document 2 discusses liquidated damages.")
            ],
        )
        self.indexer.index_document(req1)
        self.indexer.index_document(req2)

        # User queries with only Doc 1 selected
        res = self.retriever.retrieve(
            query="liquidated damages and arbitration",
            owner_user_id="user-alice",
            selected_document_ids=["doc-1"],
            score_threshold=0.0,
        )
        for chunk in res["chunks"]:
            self.assertEqual(chunk["documentId"], "doc-1")
            self.assertNotEqual(chunk["documentId"], "doc-2")

    def test_lexical_fallback_retrieval(self):
        """Verifies deterministic lexical fallback matching over extracted document segments."""
        fallback_docs = [
            {
                "documentId": "doc-fallback-01",
                "fileName": "Employment_Contract.pdf",
                "category": "CONTRACT",
                "segments": [
                    {
                        "segmentIndex": 0,
                        "pageNumber": 1,
                        "text": "The Employee is appointed as Senior Legal Analyst with an annual CTC of Rs. 15,00,000.",
                    },
                    {
                        "segmentIndex": 1,
                        "pageNumber": 2,
                        "text": "The probationary period shall be six months from the date of joining.",
                    },
                ],
            }
        ]

        # Use an empty Qdrant storage to force lexical fallback
        empty_retriever = DocumentRetriever(
            embedding_service=self.mock_embedding,
            qdrant_service=self.mock_qdrant,
        )

        res = empty_retriever.retrieve(
            query="What is the probationary period?",
            owner_user_id="user-123",
            selected_document_ids=["doc-fallback-01"],
            fallback_documents=fallback_docs,
        )

        self.assertEqual(res["mode"], "LEXICAL_FALLBACK")
        self.assertEqual(len(res["chunks"]), 1)
        self.assertEqual(res["chunks"][0]["pageNumber"], 2)
        self.assertIn("probationary period", res["chunks"][0]["text"])

    def test_live_document_search_uses_query_points_api_and_tenant_filters(self):
        payload = {
            "text": "The lease has a three-month termination notice.",
            "document_id": "doc-1",
            "file_name": "Lease.pdf",
            "document_category": "CONTRACT",
            "segment_id": "seg-1",
            "page_number": 2,
        }
        client = MagicMock()
        client.query_points.return_value.points = [
            MagicMock(id="point-1", score=0.92, payload=payload)
        ]
        qdrant = QdrantService(mock_mode=False)
        qdrant.check_health = MagicMock(return_value={
            "qdrantReachable": True,
            "modelProvenanceVerified": True,
            "collections": {
                "case_document_chunks": {
                    "exists": True,
                    "compatible": True,
                    "points_count": 1,
                },
            },
        })
        qdrant.get_client = MagicMock(return_value=client)
        retriever = DocumentRetriever(
            embedding_service=self.mock_embedding,
            qdrant_service=qdrant,
        )

        with patch.dict(os.environ, {"NYAYA_MOCK_QDRANT": ""}):
            results = retriever._try_semantic_retrieval(
                query="termination notice",
                owner_user_id="user-1",
                allowed_doc_ids={"doc-1"},
                case_id="case-1",
                top_k=2,
                score_threshold=0.3,
            )

        self.assertEqual(len(results), 1)
        self.assertEqual(results[0]["documentId"], "doc-1")
        kwargs = client.query_points.call_args.kwargs
        self.assertEqual(kwargs["collection_name"], "case_document_chunks")
        self.assertEqual(kwargs["limit"], 2)
        self.assertEqual(kwargs["score_threshold"], 0.3)
        must_conditions = kwargs["query_filter"].must
        self.assertEqual(
            {(condition.key, condition.match.value) for condition in must_conditions},
            {("owner_user_id", "user-1"), ("document_id", "doc-1")},
        )

    def test_live_document_search_skips_embedding_without_verified_collection(self):
        qdrant = QdrantService(mock_mode=False)
        qdrant.check_health = MagicMock(return_value={
            "qdrantReachable": True,
            "modelProvenanceVerified": False,
            "collections": {
                "case_document_chunks": {
                    "exists": False,
                    "compatible": False,
                    "points_count": None,
                    "status": "collection_missing",
                },
            },
        })
        qdrant.get_client = MagicMock(
            side_effect=AssertionError("Unverified collection must not be queried")
        )
        embedding = MagicMock()
        embedding.is_live_ready = True
        retriever = DocumentRetriever(embedding_service=embedding, qdrant_service=qdrant)
        fallback_documents = [{
            "documentId": "doc-1",
            "fileName": "Agreement.pdf",
            "segments": [{
                "segmentIndex": 0,
                "pageNumber": 1,
                "text": "The agreement requires thirty days written notice.",
            }],
        }]

        with patch.dict(os.environ, {"NYAYA_MOCK_QDRANT": ""}):
            results = retriever.retrieve(
                query="written notice",
                owner_user_id="user-1",
                selected_document_ids=["doc-1"],
                fallback_documents=fallback_documents,
            )

        self.assertEqual(results["mode"], "LEXICAL_FALLBACK")
        self.assertEqual(results["count"], 1)
        embedding.embed_query.assert_not_called()
        qdrant.get_client.assert_not_called()

    def test_citation_verification_grounding(self):
        """Validates substantive citation verification against retrieved passages."""
        retrieved_chunks = [
            {
                "documentId": "doc-01",
                "fileName": "Commercial_Lease.pdf",
                "pageNumber": 2,
                "startParagraph": 3,
                "segmentId": "seg_1",
                "text": "Clause 3. Rent: The Lessee shall pay monthly rent of Rs. 5,00,000/- on or before the 7th day of each calendar month.",
            }
        ]

        answer = "Under the agreement, the rent is Rs. 5,00,000 per month [Document: Commercial_Lease.pdf, Page: 2, Clause: Clause 3]."
        citations, status = self.citation_verifier.verify(
            answer_text=answer,
            retrieved_chunks=retrieved_chunks,
            selected_document_ids=["doc-01"],
        )

        self.assertEqual(status, "SUPPORTED")
        self.assertEqual(len(citations), 1)
        self.assertEqual(citations[0].documentId, "doc-01")
        self.assertEqual(citations[0].pageNumber, 2)
        self.assertEqual(citations[0].clauseNumber, "Clause 3")

    def test_no_answer_behavior(self):
        """Validates honest no-answer behavior when the document does not contain the answer."""
        retrieved_chunks = [
            {
                "documentId": "doc-01",
                "fileName": "Lease.pdf",
                "pageNumber": 1,
                "text": "Lease Agreement executed between parties for office space.",
            }
        ]

        # Answer states information is not contained in the document
        answer = "The selected document does not contain information regarding bank account details in the retrieved passages."
        citations, status = self.citation_verifier.verify(
            answer_text=answer,
            retrieved_chunks=retrieved_chunks,
            selected_document_ids=["doc-01"],
        )

        self.assertEqual(status, "NOT_FOUND")

    def test_document_rag_service_deterministic_synthesis(self):
        """Validates full RAG service answering with deterministic grounded synthesis."""
        # Index test document
        req = DocumentIndexRequest(
            documentId="doc-test-101",
            ownerUserId="user-xyz",
            fileName="Office_Lease.pdf",
            segments=SAMPLE_LEASE_SEGMENTS,
        )
        self.indexer.index_document(req)

        chat_req = DocumentChatGenerateRequest(
            question="What is the monthly rent?",
            ownerUserId="user-xyz",
            selectedDocumentIds=["doc-test-101"],
            documents=[{
                "documentId": "doc-test-101",
                "fileName": "Office_Lease.pdf",
                "segments": [s.model_dump() for s in SAMPLE_LEASE_SEGMENTS],
            }],
        )

        response = self.rag_service.generate_answer(chat_req)
        self.assertTrue(response.success)
        self.assertIn("5,00,000", response.answer)
        self.assertEqual(response.groundingStatus, "SUPPORTED")
        self.assertGreaterEqual(len(response.citations), 1)
        self.assertEqual(response.citations[0].documentId, "doc-test-101")
        self.assertIn("NyayaAI provides document-based legal information", response.disclaimer)

    def test_internal_api_endpoints(self):
        """Validates internal FastAPI endpoints with X-AI-Service-Secret authentication."""
        # 1. Test POST /api/v1/internal/documents/index with invalid secret (403)
        index_payload = {
            "documentId": "doc-api-001",
            "ownerUserId": "user-api-01",
            "fileName": "API_Doc.pdf",
            "documentCategory": "CONTRACT",
            "segments": [
                {
                    "segmentIndex": 0,
                    "pageNumber": 1,
                    "text": "Clause 1. Definitions and interpretation.",
                }
            ],
        }
        res_bad_auth = self.client.post(
            "/api/v1/internal/documents/index",
            json=index_payload,
            headers={"X-AI-Service-Secret": "invalid-secret"},
        )
        self.assertEqual(res_bad_auth.status_code, 403)

        # 2. Test POST /api/v1/internal/documents/index with valid secret (200)
        res_good_auth = self.client.post(
            "/api/v1/internal/documents/index",
            json=index_payload,
            headers=self.headers,
        )
        self.assertEqual(res_good_auth.status_code, 200)
        data = res_good_auth.json()
        self.assertTrue(data["success"])
        self.assertEqual(data["documentId"], "doc-api-001")

        # 3. Test POST /api/v1/internal/documents/chat/generate with valid secret (200)
        chat_payload = {
            "question": "What does Clause 1 cover?",
            "ownerUserId": "user-api-01",
            "selectedDocumentIds": ["doc-api-001"],
            "documents": [
                {
                    "documentId": "doc-api-001",
                    "fileName": "API_Doc.pdf",
                    "segments": [
                        {"segmentIndex": 0, "pageNumber": 1, "text": "Clause 1. Definitions and interpretation."}
                    ],
                }
            ],
        }
        res_chat = self.client.post(
            "/api/v1/internal/documents/chat/generate",
            json=chat_payload,
            headers=self.headers,
        )
        self.assertEqual(res_chat.status_code, 200)
        chat_data = res_chat.json()
        self.assertTrue(chat_data["success"])
        self.assertIn("Clause 1", chat_data["answer"])
        self.assertEqual(chat_data["groundingStatus"], "SUPPORTED")

        # 4. Test POST /api/v1/internal/documents/delete-index (200)
        res_del = self.client.post(
            "/api/v1/internal/documents/delete-index",
            json={"documentId": "doc-api-001", "ownerUserId": "user-api-01"},
            headers=self.headers,
        )
        self.assertEqual(res_del.status_code, 200)


if __name__ == "__main__":
    unittest.main()
