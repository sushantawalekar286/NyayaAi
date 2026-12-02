import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.core.legal_corpus import (
    CORPUS_ACADEMIC,
    CORPUS_COMMERCIAL,
    LICENSE_STATUS_COMMERCIAL_ALLOWED,
    LICENSE_STATUS_NON_COMMERCIAL,
    LICENSE_STATUS_PUBLIC_DOMAIN,
    LICENSE_STATUS_REVIEW_REQUIRED,
    classify_source_record,
    reset_active_corpus,
    set_active_corpus,
    validate_corpus_admission,
)
from app.main import app
from app.services.corpus_migration_service import CorpusMigrationService
from app.services.embedding_service import EmbeddingService
from app.services.judgment_retrieval_service import JudgmentRetrievalService
from app.services.qdrant_service import QdrantService
from app.services.rag_service import RAGService
from app.services.retrieval_service import RetrievalService
from app.services.sc_kb_discovery_service import SupremeCourtKBDiscoveryService
from app.services.sc_kb_ingestion_service import (
    LicenseSafeguardError,
    SupremeCourtKBIngestionService,
)


class DualCorpusClassificationTests(unittest.TestCase):
    def test_cc_by_nc_sa_is_academic_only_and_never_overridden_by_admin(self):
        rec = {
            "source_dataset": "kaggle_sc_judgments",
            "source_license": "CC BY-NC-SA 4.0",
            "source_url": "https://www.kaggle.com/datasets/vangap/indian-supreme-court-judgments",
        }
        classified = classify_source_record(rec)
        self.assertEqual(classified["licenseStatus"], LICENSE_STATUS_NON_COMMERCIAL)
        self.assertFalse(classified["commercialUseAllowed"])
        self.assertTrue(classified["shareAlikeRequired"])
        self.assertEqual(classified["assignedCorpus"], CORPUS_ACADEMIC)

        admitted, reason, _ = validate_corpus_admission(
            target_corpus=CORPUS_COMMERCIAL,
            record={**rec, "permission_evidence_ref": "admin_override_memo"},
            admin_approved=True,
        )
        self.assertFalse(admitted)
        self.assertIn("non-commercial", reason.lower())

    def test_indic_legal_qa_cc_by_defaults_review_required_for_commercial(self):
        rec = {
            "source_dataset": "indic_legal_qa",
            "source_license": "CC BY 4.0",
        }
        classified = classify_source_record(rec)
        self.assertEqual(classified["licenseStatus"], LICENSE_STATUS_REVIEW_REQUIRED)
        self.assertFalse(classified["commercialUseAllowed"])
        self.assertTrue(classified["attributionRequired"])
        self.assertEqual(classified["assignedCorpus"], CORPUS_ACADEMIC)

        admitted, _, _ = validate_corpus_admission(
            target_corpus=CORPUS_COMMERCIAL,
            record=rec,
            admin_approved=True,
        )
        self.assertFalse(admitted)

    def test_missing_license_defaults_to_review_required(self):
        classified = classify_source_record({"act_name": "Indian Penal Code, 1860"})
        self.assertEqual(classified["licenseStatus"], LICENSE_STATUS_REVIEW_REQUIRED)
        self.assertFalse(classified["commercialUseAllowed"])
        self.assertEqual(classified["assignedCorpus"], CORPUS_ACADEMIC)

        # Claiming PUBLIC_DOMAIN_VERIFIED without permission evidence fails closed to REVIEW_REQUIRED
        unverified_pd = classify_source_record({
            "source_dataset": "statutes",
            "license_status": LICENSE_STATUS_PUBLIC_DOMAIN,
            "source_license": "MISSING",
        })
        self.assertEqual(unverified_pd["licenseStatus"], LICENSE_STATUS_REVIEW_REQUIRED)
        self.assertFalse(unverified_pd["commercialUseAllowed"])

    def test_verified_commercial_permission_requires_evidence_and_admin_approval(self):
        commercial_rec = {
            "source_dataset": "official_sci_commercial_feed",
            "source_license": "Open Government Data Commercial License 1.0",
            "license_status": LICENSE_STATUS_COMMERCIAL_ALLOWED,
            "permission_evidence_ref": "https://legal.nyaya.internal/permissions/sci-feed-2026.pdf",
        }
        # Denied without admin approval
        ok_no_admin, _, _ = validate_corpus_admission(
            target_corpus=CORPUS_COMMERCIAL,
            record=commercial_rec,
            admin_approved=False,
        )
        self.assertFalse(ok_no_admin)

        # Admitted with compatible license + documented evidence + admin approval
        ok_admin, _, classified = validate_corpus_admission(
            target_corpus=CORPUS_COMMERCIAL,
            record=commercial_rec,
            admin_approved=True,
        )
        self.assertTrue(ok_admin)
        self.assertEqual(classified["assignedCorpus"], CORPUS_COMMERCIAL)
        self.assertTrue(classified["commercialUseAllowed"])

    def test_commercial_ingestion_pipelines_reject_academic_datasets(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            qdrant = QdrantService(mock_mode=True)
            embed = EmbeddingService(mock_mode=True)
            svc = SupremeCourtKBIngestionService(
                repo_root=root,
                embedding_service=embed,
                qdrant_service=qdrant,
                discovery_service=SupremeCourtKBDiscoveryService(repo_root=root),
            )
            with self.assertRaises(LicenseSafeguardError):
                svc.set_license_approval(
                    dataset_id="kaggle_sc_judgments",
                    approved=True,
                    approved_by="admin@nyaya.local",
                    permission_evidence_ref="internal-memo-1",
                    target_corpus=CORPUS_COMMERCIAL,
                    action="approve_commercial",
                )
            with self.assertRaises(LicenseSafeguardError):
                svc.ingest_supreme_court_batch(
                    batch_size=5,
                    mode="sample",
                    acknowledge_non_commercial=True,
                    corpus=CORPUS_COMMERCIAL,
                )
            with self.assertRaises(LicenseSafeguardError):
                svc.ingest_indic_legal_qa(limit=5, corpus=CORPUS_COMMERCIAL)


class DualCorpusRetrievalIsolationTests(unittest.TestCase):
    def setUp(self):
        self.qdrant = QdrantService(mock_mode=True)
        self.embed = EmbeddingService(mock_mode=True)
        self.vec = self.embed.embed_query("Article 21 personal liberty retrenchment compensation")

        for col in (
            "academic_legal_judgment_chunks",
            "commercial_legal_judgment_chunks",
            "academic_legal_qa_chunks",
            "commercial_legal_qa_chunks",
            "academic_legal_statute_chunks",
            "commercial_legal_statute_chunks",
        ):
            self.qdrant.ensure_collection(col)

        self.qdrant.upsert_points("academic_legal_judgment_chunks", [{
            "id": "acad-sc-1",
            "vector": self.vec,
            "payload": {
                "chunk_id": "acad_chunk_1",
                "case_name": "Academic Maneka Gandhi Case",
                "court": "Supreme Court of India",
                "chunk_text": "Article 21 procedure established by law fairness.",
                "corpus_id": CORPUS_ACADEMIC,
                "source_dataset": "kaggle_sc_judgments",
                "source_license": "CC BY-NC-SA 4.0",
                "license_status": LICENSE_STATUS_NON_COMMERCIAL,
                "commercial_use_allowed": False,
                "verification_status": "PENDING_PRIMARY_SOURCE_VERIFICATION",
            },
        }])
        self.qdrant.upsert_points("academic_legal_qa_chunks", [{
            "id": "acad-qa-1",
            "vector": self.vec,
            "payload": {
                "qa_id": "qa_1",
                "case_name": "Academic Maneka Gandhi Case",
                "question": "What does Article 21 require?",
                "answer": "Fair, just, and reasonable procedure.",
                "chunk_text": "Article 21 fair procedure",
                "corpus_id": CORPUS_ACADEMIC,
                "source_dataset": "indic_legal_qa",
                "source_license": "CC BY 4.0",
                "license_status": LICENSE_STATUS_REVIEW_REQUIRED,
                "commercial_use_allowed": False,
                "verification_status": "SECONDARY_QA_REFERENCE_NOT_PRIMARY_AUTHORITY",
            },
        }])
        self.qdrant.upsert_points("academic_legal_statute_chunks", [{
            "id": "acad-stat-1",
            "vector": self.vec,
            "payload": {
                "chunk_id": "coi_21",
                "source_id": "src_constitution_india",
                "act_name": "Constitution of India",
                "act_short_code": "COI",
                "section_number": "21",
                "section_heading": "Protection of life and personal liberty",
                "chunk_text": "No person shall be deprived of his life or personal liberty except according to procedure established by law.",
                "corpus_id": CORPUS_ACADEMIC,
                "license_status": LICENSE_STATUS_REVIEW_REQUIRED,
                "commercial_use_allowed": False,
            },
        }])

        self.j_retrieval = JudgmentRetrievalService(
            embedding_service=self.embed,
            qdrant_service=self.qdrant,
            judgments_dirs=[],
        )
        self.s_retrieval = RetrievalService(
            embedding_service=self.embed,
            qdrant_service=self.qdrant,
        )

    def test_academic_retrieves_academic_and_qa_secondary_authority(self):
        res = self.j_retrieval.search_judgments(
            "Article 21 personal liberty", corpus_id=CORPUS_ACADEMIC, score_threshold=-1.0
        )
        self.assertEqual(res["corpusId"], CORPUS_ACADEMIC)
        self.assertGreaterEqual(res["count"], 1)
        self.assertEqual(res["results"][0]["caseName"], "Academic Maneka Gandhi Case")
        self.assertEqual(res["results"][0]["licenseStatus"], LICENSE_STATUS_NON_COMMERCIAL)

        qa_res = self.j_retrieval.search_legal_qa(
            "Article 21", corpus_id=CORPUS_ACADEMIC, score_threshold=-1.0
        )
        self.assertGreaterEqual(qa_res["count"], 1)
        self.assertEqual(
            qa_res["results"][0]["verificationStatus"],
            "SECONDARY_QA_REFERENCE_NOT_PRIMARY_AUTHORITY",
        )

    def test_empty_commercial_corpus_fails_closed_without_academic_fallback(self):
        j_res = self.j_retrieval.search_judgments(
            "Article 21 personal liberty", corpus_id=CORPUS_COMMERCIAL, score_threshold=-1.0
        )
        self.assertEqual(j_res["corpusId"], CORPUS_COMMERCIAL)
        self.assertEqual(j_res["retrievalMode"], "INSUFFICIENT_COMMERCIAL_EVIDENCE")
        self.assertEqual(j_res["count"], 0)
        self.assertEqual(j_res["results"], [])

        qa_res = self.j_retrieval.search_legal_qa(
            "Article 21", corpus_id=CORPUS_COMMERCIAL, score_threshold=-1.0
        )
        self.assertEqual(qa_res["retrievalMode"], "INSUFFICIENT_COMMERCIAL_EVIDENCE")
        self.assertEqual(qa_res["count"], 0)

        s_res = self.s_retrieval.retrieve(
            "Article 21 Constitution of India", corpus_id=CORPUS_COMMERCIAL
        )
        self.assertEqual(s_res, [])

        rag = RAGService(
            retrieval_service=self.s_retrieval,
            judgment_retrieval_service=self.j_retrieval,
            mock_mode=False,
        )
        token = set_active_corpus(CORPUS_COMMERCIAL)
        try:
            rag_out = rag.generate_legal_answer("What is Article 21?", user_id="u1")
            self.assertEqual(rag_out["status"], "insufficient_corpus_context")
            self.assertEqual(rag_out["sourcesUsed"], [])
        finally:
            reset_active_corpus(token)

    def test_commercial_query_blocks_leaked_non_commercial_or_review_required_points(self):
        # Simulate contaminated commercial collection with both restricted and verified commercial points
        self.qdrant.upsert_points("commercial_legal_judgment_chunks", [
            {
                "id": "bad-nc-leak",
                "vector": self.vec,
                "payload": {
                    "chunk_id": "bad_nc",
                    "case_name": "Leaked NonCommercial Case",
                    "chunk_text": "Should never appear",
                    "corpus_id": CORPUS_COMMERCIAL,
                    "license_status": LICENSE_STATUS_NON_COMMERCIAL,
                    "commercial_use_allowed": False,
                },
            },
            {
                "id": "bad-review-leak",
                "vector": self.vec,
                "payload": {
                    "chunk_id": "bad_rev",
                    "case_name": "Leaked ReviewRequired Case",
                    "chunk_text": "Should never appear",
                    "corpus_id": CORPUS_COMMERCIAL,
                    "license_status": LICENSE_STATUS_REVIEW_REQUIRED,
                    "commercial_use_allowed": True,
                },
            },
            {
                "id": "good-comm-1",
                "vector": self.vec,
                "payload": {
                    "chunk_id": "comm_ok_1",
                    "case_name": "Verified Commercial Judgment",
                    "court": "Supreme Court of India",
                    "chunk_text": "Verified commercial source excerpt.",
                    "corpus_id": CORPUS_COMMERCIAL,
                    "source_dataset": "official_verified_feed",
                    "source_license": "Public Domain Verified (e-SCR)",
                    "license_status": LICENSE_STATUS_PUBLIC_DOMAIN,
                    "commercial_use_allowed": True,
                    "verification_status": "VERIFIED",
                },
            },
        ])
        res = self.j_retrieval.search_judgments(
            "Verified commercial", corpus_id=CORPUS_COMMERCIAL, score_threshold=-1.0
        )
        names = [r["caseName"] for r in res["results"]]
        self.assertEqual(names, ["Verified Commercial Judgment"])

    def test_internal_http_header_rejects_invalid_corpus(self):
        client = TestClient(app)
        resp = client.get("/", headers={"X-Legal-Corpus": "UNTRUSTED_CUSTOM_CORPUS"})
        self.assertEqual(resp.status_code, 400)


class DualCorpusMigrationTests(unittest.TestCase):
    def setUp(self):
        self.tmpdir = tempfile.TemporaryDirectory()
        self.root = Path(self.tmpdir.name)
        self.qdrant = QdrantService(mock_mode=True)
        self.embed = EmbeddingService(mock_mode=True)
        self.vec = self.embed.embed_query("Supreme Court statute and judgment")

        for col in ("legal_statute_chunks", "legal_judgment_chunks", "indic_legal_qa_chunks"):
            self.qdrant.ensure_collection(col)

        self.qdrant.upsert_points("legal_statute_chunks", [{
            "id": "stat-pt-1",
            "vector": self.vec,
            "payload": {"chunk_id": "s1", "act_name": "BNS 2023", "chunk_text": "BNS Section 103"},
        }])
        self.qdrant.upsert_points("legal_judgment_chunks", [
            {
                "id": "judg-sc-1",
                "vector": self.vec,
                "payload": {"chunk_id": "j1", "source_dataset": "kaggle_sc_judgments", "source_license": "CC BY-NC-SA 4.0", "chunk_text": "SC Judgment"},
            },
            {
                "id": "judg-seed-1",
                "vector": self.vec,
                "payload": {"chunk_id": "seed1", "court": "Supreme Court of India", "chunk_text": "Seed judgment"},
            },
        ])
        self.qdrant.upsert_points("indic_legal_qa_chunks", [{
            "id": "qa-pt-1",
            "vector": self.vec,
            "payload": {"qa_id": "q1", "source_dataset": "indic_legal_qa", "source_license": "CC BY 4.0", "chunk_text": "QA text"},
        }])

        self.mig = CorpusMigrationService(repo_root=self.root, qdrant_service=self.qdrant)

    def tearDown(self):
        self.tmpdir.cleanup()

    def test_dry_run_migration_backfill_idempotency_and_failure_safety(self):
        dry = self.mig.run_migration(dry_run=True, batch_size=2)
        self.assertTrue(dry["dryRun"])
        self.assertEqual(dry["summary"]["totalScannedVectors"], 4)
        self.assertEqual(dry["summary"]["commercialEligible"], 0)
        self.assertEqual(dry["summary"]["nonCommercialOnly"], 1)
        self.assertEqual(dry["summary"]["reviewRequired"], 3)
        self.assertEqual(dry["afterCounts"]["academic_legal_judgment_chunks"], 0)
        self.assertEqual(dry["afterCounts"]["commercial_legal_judgment_chunks"], 0)

        # Simulate mid-migration failure and verify legacy remains intact & retry resumes cleanly
        real_upsert = self.qdrant.upsert_points
        call_counter = {"n": 0}

        def flaky_upsert(collection_name, points):
            call_counter["n"] += 1
            if call_counter["n"] == 2:
                raise RuntimeError("Simulated transient Qdrant interruption")
            return real_upsert(collection_name, points)

        with patch.object(self.qdrant, "upsert_points", side_effect=flaky_upsert):
            with self.assertRaises(RuntimeError):
                self.mig.run_migration(dry_run=False, batch_size=2)

        # Legacy untouched after failure
        self.assertEqual(self.qdrant.get_collection_point_count("legal_statute_chunks"), 1)
        self.assertEqual(self.qdrant.get_collection_point_count("legal_judgment_chunks"), 2)
        self.assertEqual(self.qdrant.get_collection_point_count("indic_legal_qa_chunks"), 1)

        # Resume completes remaining points cleanly without duplicates
        done = self.mig.run_migration(dry_run=False, batch_size=2)
        self.assertEqual(done["status"], "migration_completed")
        self.assertEqual(done["afterCounts"]["academic_legal_statute_chunks"], 1)
        self.assertEqual(done["afterCounts"]["academic_legal_judgment_chunks"], 2)
        self.assertEqual(done["afterCounts"]["academic_legal_qa_chunks"], 1)
        self.assertEqual(done["afterCounts"]["commercial_legal_statute_chunks"], 0)
        self.assertEqual(done["afterCounts"]["commercial_legal_judgment_chunks"], 0)
        self.assertEqual(done["afterCounts"]["commercial_legal_qa_chunks"], 0)

        # Preserves exact original point IDs
        migrated_judg_ids = self.qdrant.get_all_point_ids("academic_legal_judgment_chunks")
        self.assertEqual(migrated_judg_ids, {"judg-sc-1", "judg-seed-1"})

        # Idempotent second run creates zero duplicates
        again = self.mig.run_migration(dry_run=False, batch_size=2)
        self.assertEqual(again["summary"]["vectorsMigrated"], 0)
        self.assertEqual(again["summary"]["alreadyMigratedSkipped"], 4)


if __name__ == "__main__":
    unittest.main()
