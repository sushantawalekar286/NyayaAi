import unittest
from fastapi.testclient import TestClient

from app.main import app
from app.core.config import settings
from app.schemas.document_intelligence import (
    ClassificationResult,
    DocumentIntelligenceRequest,
)
from app.services.document_classifier import default_document_classifier
from app.services.legal_reference_extractor import default_legal_reference_extractor
from app.services.metadata_extractor import default_metadata_extractor
from app.services.metadata_validation import normalize_date, parse_monetary_amount


class TestDocumentIntelligence(unittest.TestCase):

    def setUp(self):
        self.client = TestClient(app)
        self.headers = {"X-AI-Service-Secret": settings.AI_SERVICE_SECRET}

    def test_date_normalization(self):
        iso, raw = normalize_date("15th August, 2023")
        self.assertEqual(iso, "2023-08-15")

        iso2, raw2 = normalize_date("04/07/2024")
        self.assertEqual(iso2, "2024-07-04")

        iso3, _ = normalize_date("2022-11-20")
        self.assertEqual(iso3, "2022-11-20")

    def test_monetary_parsing(self):
        self.assertEqual(parse_monetary_amount("Rs. 5,00,000/-"), 500000.0)
        self.assertEqual(parse_monetary_amount("INR 12,50,000"), 1250000.0)
        self.assertEqual(parse_monetary_amount("₹ 2500.50"), 2500.50)

    def test_legal_reference_extraction(self):
        sample_text = (
            "The accused has been booked under Section 302 of the Indian Penal Code, 1860 "
            "and Section 103 of Bharatiya Nyaya Sanhita, 2023. Bail was moved under Section 439 CrPC "
            "and Section 483 of Bharatiya Nagarik Suraksha Sanhita, 2023. Also violation of Article 21 of the Constitution of India "
            "and dishonour under Section 138 of Negotiable Instruments Act, 1881."
        )
        refs = default_legal_reference_extractor.extract_references_from_text(
            sample_text, page_number=1, paragraph_index=0
        )
        self.assertTrue(len(refs) >= 5)

        # Check historical flags
        ipc_ref = next((r for r in refs if r["actShortCode"] == "IPC"), None)
        self.assertIsNotNone(ipc_ref)
        self.assertTrue(ipc_ref["isHistorical"])
        self.assertEqual(ipc_ref["sectionNumber"], "302")

        bns_ref = next((r for r in refs if r["actShortCode"] == "BNS"), None)
        self.assertIsNotNone(bns_ref)
        self.assertFalse(bns_ref["isHistorical"])
        self.assertEqual(bns_ref["sectionNumber"], "103")

        crpc_ref = next((r for r in refs if r["actShortCode"] == "CRPC"), None)
        self.assertIsNotNone(crpc_ref)
        self.assertTrue(crpc_ref["isHistorical"])

        bnss_ref = next((r for r in refs if r["actShortCode"] == "BNSS"), None)
        self.assertIsNotNone(bnss_ref)
        self.assertFalse(bnss_ref["isHistorical"])

        const_ref = next((r for r in refs if r["actShortCode"] == "CONSTITUTION"), None)
        self.assertIsNotNone(const_ref)
        self.assertEqual(const_ref["sectionNumber"], "21")

    def test_fir_classification_and_metadata(self):
        paragraphs = [
            {"pageNumber": 1, "paragraphIndex": 0, "text": "FIRST INFORMATION REPORT\n(Under Section 154 Cr.P.C.)"},
            {"pageNumber": 1, "paragraphIndex": 1, "text": "District: South West, State: New Delhi\nPolice Station: Vasant Kunj"},
            {"pageNumber": 1, "paragraphIndex": 2, "text": "FIR No.: 0124/2024 Dated: 10/05/2024"},
            {"pageNumber": 1, "paragraphIndex": 3, "text": "Name of Complainant: Ramesh Kumar son of Shri Mohan Lal"},
            {"pageNumber": 1, "paragraphIndex": 4, "text": "Details of Accused: Suresh Verma residing at Mahipalpur"},
            {"pageNumber": 1, "paragraphIndex": 5, "text": "Acts & Sections: Section 379 IPC and Section 411 IPC"},
            {"pageNumber": 1, "paragraphIndex": 6, "text": "Investigating Officer: Sub-Inspector Amit Sharma"},
        ]

        classification = default_document_classifier.classify_document(
            paragraphs=paragraphs, file_name="fir_124_2024.pdf"
        )
        self.assertEqual(classification.document_type, "FIR")
        self.assertEqual(classification.document_category, "CRIMINAL")
        self.assertTrue(classification.confidence > 0.85)

        req = DocumentIntelligenceRequest(
            documentId="doc-test-fir",
            fileName="fir_124_2024.pdf",
            format="PDF",
            paragraphs=paragraphs,
        )
        common, category, refs = default_metadata_extractor.extract(req, classification)

        self.assertIn("firNumber", category)
        self.assertEqual(category["firNumber"]["value"], "0124/2024")
        self.assertIn("policeStation", category)
        self.assertEqual(category["policeStation"]["value"], "Vasant Kunj")
        self.assertIn("complainant", category)
        self.assertIn("Ramesh Kumar", category["complainant"]["value"])
        self.assertIn("accused", category)
        self.assertIn("Suresh Verma", category["accused"]["value"])
        self.assertIn("investigatingOfficer", category)
        self.assertIn("Amit Sharma", category["investigatingOfficer"]["value"])

        # Check provenance
        self.assertIsNotNone(category["firNumber"]["source"])
        self.assertEqual(category["firNumber"]["source"]["pageNumber"], 1)

    def test_legal_notice_classification_and_metadata(self):
        paragraphs = [
            {"pageNumber": 1, "paragraphIndex": 0, "text": "LEGAL NOTICE FOR RECOVERY OF MONEY"},
            {"pageNumber": 1, "paragraphIndex": 1, "text": "Date: 12th January, 2024\nFrom: Adv. Rajesh Sharma, Advocate, High Court of Delhi"},
            {"pageNumber": 1, "paragraphIndex": 2, "text": "To,\nMessrs Global Tech Solutions Pvt Ltd\nNehru Place, New Delhi"},
            {"pageNumber": 1, "paragraphIndex": 3, "text": "Under instructions from and on behalf of my client Mr. Vikas Gupta, I hereby issue this legal notice."},
            {"pageNumber": 1, "paragraphIndex": 4, "text": "You are liable to pay an outstanding amount of Rs. 4,50,000/- for services rendered under invoice no. 89."},
            {"pageNumber": 1, "paragraphIndex": 5, "text": "I hereby call upon you to pay the said amount within 15 days of the receipt of this legal notice, failing which legal proceedings will be initiated under Section 138 Negotiable Instruments Act, 1881."},
        ]

        classification = default_document_classifier.classify_document(
            paragraphs=paragraphs, file_name="legal_notice_vikas.docx"
        )
        self.assertEqual(classification.document_type, "LEGAL_NOTICE")
        self.assertEqual(classification.document_category, "LEGAL_NOTICE")

        req = DocumentIntelligenceRequest(
            documentId="doc-test-notice",
            fileName="legal_notice_vikas.docx",
            format="DOCX",
            paragraphs=paragraphs,
        )
        common, category, refs = default_metadata_extractor.extract(req, classification)

        self.assertIn("senderName", category)
        self.assertEqual(category["senderName"]["value"], "Mr. Vikas Gupta")
        self.assertIn("recipientName", category)
        self.assertIn("Global Tech Solutions", category["recipientName"]["value"])
        self.assertIn("claimedAmount", category)
        self.assertEqual(category["claimedAmount"]["value"]["amount"], 450000.0)
        self.assertIn("responseDeadline", category)
        self.assertEqual(category["responseDeadline"]["value"]["days"], 15)

    def test_contract_classification_and_metadata(self):
        paragraphs = [
            {"pageNumber": 1, "paragraphIndex": 0, "text": "COMMERCIAL LEASE AGREEMENT"},
            {"pageNumber": 1, "paragraphIndex": 1, "text": "This Lease Agreement is made and entered into on this 1st day of March, 2023"},
            {"pageNumber": 1, "paragraphIndex": 2, "text": "BETWEEN ABC Commercial Properties Ltd hereinafter referred to as Lessor AND XYZ Retailers Pvt Ltd hereinafter referred to as Lessee."},
            {"pageNumber": 1, "paragraphIndex": 3, "text": "1. Term and Termination: The lease shall be for 3 years. Either party may terminate with 60 days notice."},
            {"pageNumber": 1, "paragraphIndex": 4, "text": "2. Confidentiality: Each party agrees to maintain confidentiality of proprietary commercial information."},
            {"pageNumber": 1, "paragraphIndex": 5, "text": "3. Governing Law and Arbitration: This agreement shall be governed by the laws of India. Any dispute shall be referred to arbitration in Mumbai."},
        ]

        classification = default_document_classifier.classify_document(
            paragraphs=paragraphs, file_name="lease_agreement.pdf"
        )
        self.assertIn(classification.document_type, ["LEASE_AGREEMENT", "RENTAL_AGREEMENT", "GENERAL_CONTRACT"])
        self.assertEqual(classification.document_category, "CONTRACT")

        req = DocumentIntelligenceRequest(
            documentId="doc-test-contract",
            fileName="lease_agreement.pdf",
            format="PDF",
            paragraphs=paragraphs,
        )
        common, category, refs = default_metadata_extractor.extract(req, classification)

        self.assertIn("clausesDetected", category)
        clauses = category["clausesDetected"]["value"]
        self.assertTrue(clauses["confidentiality"]["present"])
        self.assertTrue(clauses["termination"]["present"])
        self.assertTrue(clauses["disputeResolution"]["present"])
        self.assertIn("governingLaw", category)
        self.assertIn("India", category["governingLaw"]["value"])

    def test_affidavit_classification(self):
        paragraphs = [
            {"pageNumber": 1, "paragraphIndex": 0, "text": "AFFIDAVIT"},
            {"pageNumber": 1, "paragraphIndex": 1, "text": "I, Rajesh Mehra, aged about 45 years, son of Shri Jagdish Mehra, residing at Sector 14, Gurgaon, do hereby solemnly affirm and state as under:"},
            {"pageNumber": 1, "paragraphIndex": 2, "text": "1. That I am the authorized representative of the petitioner in the above suit."},
            {"pageNumber": 1, "paragraphIndex": 3, "text": "VERIFICATION\nVerified at New Delhi on this 5th day of February 2024 that the contents are true."},
        ]

        classification = default_document_classifier.classify_document(
            paragraphs=paragraphs, file_name="affidavit_mehra.txt"
        )
        self.assertEqual(classification.document_type, "AFFIDAVIT")
        self.assertEqual(classification.document_category, "CIVIL")

        req = DocumentIntelligenceRequest(
            documentId="doc-test-affidavit",
            fileName="affidavit_mehra.txt",
            format="TXT",
            paragraphs=paragraphs,
        )
        common, category, refs = default_metadata_extractor.extract(req, classification)
        self.assertIn("deponent", category)
        self.assertEqual(category["deponent"]["value"]["name"], "Rajesh Mehra")
        self.assertEqual(category["deponent"]["value"]["age"], 45)
        self.assertTrue(category["verificationPresent"]["value"])

    def test_unknown_classification(self):
        paragraphs = [
            {"pageNumber": 1, "paragraphIndex": 0, "text": "Hello world. This is just a random text document with no legal context whatsoever."}
        ]
        classification = default_document_classifier.classify_document(
            paragraphs=paragraphs, file_name="notes.txt"
        )
        self.assertEqual(classification.document_type, "UNKNOWN")
        self.assertEqual(classification.document_category, "UNKNOWN")
        self.assertEqual(classification.status, "UNKNOWN")

    def test_internal_api_endpoint(self):
        payload = {
            "documentId": "doc-api-test-01",
            "fileName": "fir_record.pdf",
            "format": "PDF",
            "paragraphs": [
                {"pageNumber": 1, "paragraphIndex": 0, "text": "FIRST INFORMATION REPORT"},
                {"pageNumber": 1, "paragraphIndex": 1, "text": "FIR No. 45/2023 Police Station Hauz Khas"},
                {"pageNumber": 1, "paragraphIndex": 2, "text": "Offences under Section 420 IPC and Section 318 BNS."},
            ],
        }

        # 1. Test unauthorized when secret is missing / wrong
        res_unauth = self.client.post(
            "/api/v1/internal/documents/analyze-structure",
            json=payload,
            headers={"X-AI-Service-Secret": "wrong_secret"},
        )
        self.assertEqual(res_unauth.status_code, 403)

        # 2. Test successful unified analysis
        res = self.client.post(
            "/api/v1/internal/documents/analyze-structure",
            json=payload,
            headers=self.headers,
        )
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertTrue(data["success"])
        self.assertEqual(data["documentId"], "doc-api-test-01")
        self.assertEqual(data["classification"]["documentType"], "FIR")
        self.assertEqual(data["classification"]["documentCategory"], "CRIMINAL")
        self.assertTrue(len(data["legalReferences"]) >= 2)
        self.assertIn("firNumber", data["categoryMetadata"])


if __name__ == "__main__":
    unittest.main()
