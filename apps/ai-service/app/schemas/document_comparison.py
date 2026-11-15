from typing import List, Dict, Any, Optional
from enum import Enum
from pydantic import BaseModel, Field

MANDATORY_COMPARISON_DISCLAIMER = (
    "NyayaAI provides document-based comparison and legal information, not legal advice. "
    "Comparison findings reflect content located in the selected uploaded documents and "
    "do not determine legal validity, enforceability, liability, or judicial outcomes. "
    "Consult a qualified legal professional for legal decisions."
)


class ComparisonType(str, Enum):
    CONTRACT = "CONTRACT"
    LEGAL_NOTICE_REPLY = "LEGAL_NOTICE_REPLY"
    FIR_COMPLAINT = "FIR_COMPLAINT"
    JUDGMENT = "JUDGMENT"
    GENERAL = "GENERAL"


class DifferenceCategory(str, Enum):
    ADDED = "ADDED"
    REMOVED_FROM_UPLOADED_DOCUMENT = "REMOVED_FROM_UPLOADED_DOCUMENT"
    MODIFIED = "MODIFIED"
    UNCHANGED = "UNCHANGED"
    POSSIBLE_MATCH = "POSSIBLE_MATCH"
    CONFLICTING_INFORMATION = "CONFLICTING_INFORMATION"
    NOT_COMPARABLE = "NOT_COMPARABLE"
    UNABLE_TO_DETERMINE = "UNABLE_TO_DETERMINE"


class MissingInfoStatus(str, Enum):
    PRESENT = "PRESENT"
    NOT_LOCATED_IN_UPLOADED_DOCUMENT = "NOT_LOCATED_IN_UPLOADED_DOCUMENT"
    PARTIALLY_PRESENT = "PARTIALLY_PRESENT"
    UNABLE_TO_DETERMINE = "UNABLE_TO_DETERMINE"
    NOT_APPLICABLE = "NOT_APPLICABLE"


class SourceEvidenceRef(BaseModel):
    documentId: str = Field(..., description="Referenced document identifier")
    fileName: str = Field(..., description="Document source filename")
    pageNumber: int = Field(default=1, description="1-indexed page number")
    paragraphIndex: Optional[int] = Field(default=None, description="Paragraph index if known")
    segmentId: Optional[str] = Field(default=None, description="Segment identifier")
    clauseNumber: Optional[str] = Field(default=None, description="Original clause number if present")
    verbatimExcerpt: str = Field(default="", description="Verbatim quote from source document")
    validationStatus: str = Field(default="VERIFIED", description="Evidence verification status")


class ComparisonDifference(BaseModel):
    category: DifferenceCategory = Field(..., description="Classification of the difference")
    dimension: str = Field(..., description="Comparison dimension e.g. Payment Terms, Effective Date")
    explanation: str = Field(..., description="Neutral explanation of the difference")
    documentExcerpts: List[SourceEvidenceRef] = Field(default_factory=list, description="Source excerpts from relevant documents")
    significance: Optional[str] = Field(default="OBSERVATION", description="Neutral significance flag")


class PartyComparisonItem(BaseModel):
    partyRole: str = Field(..., description="Role of the party e.g. Lessor, Lessee, Complainant")
    documentValues: Dict[str, Optional[str]] = Field(default_factory=dict, description="Party identity per document ID")
    matchType: str = Field(default="EXACT_MATCH", description="EXACT_MATCH, NAME_VARIATION, DIFFERENT_PARTY, NOT_LOCATED_IN_UPLOADED_DOCUMENT")
    excerpts: List[SourceEvidenceRef] = Field(default_factory=list)


class DateTimelineItem(BaseModel):
    eventType: str = Field(..., description="Type of date e.g. Execution Date, Effective Date, Notice Date")
    documentDates: Dict[str, Optional[str]] = Field(default_factory=dict, description="Date string per document ID")
    comparisonStatus: str = Field(default="MATCH", description="MATCH, DIFFERENT_DATES, MISSING_IN_SOME, CONFLICTING")
    excerpts: List[SourceEvidenceRef] = Field(default_factory=list)


class FinancialTermComparisonItem(BaseModel):
    termType: str = Field(..., description="Type of financial term e.g. Monthly Rent, Security Deposit, Claim Amount")
    documentAmounts: Dict[str, Optional[str]] = Field(default_factory=dict, description="Formatted amount per document ID")
    comparisonStatus: str = Field(default="MATCH", description="MATCH, MODIFIED_AMOUNT, NOT_LOCATED_IN_UPLOADED_DOCUMENT")
    isEstablishedDebt: bool = Field(default=False, description="Legal presumption: non-established debt")
    excerpts: List[SourceEvidenceRef] = Field(default_factory=list)


class ClauseComparisonItem(BaseModel):
    clauseHeading: str = Field(..., description="Heading or provision topic e.g. Termination, Indemnity, Arbitration")
    documentClauses: Dict[str, Optional[Dict[str, Any]]] = Field(
        default_factory=dict,
        description="Clause data per document ID (clauseNumber, excerpt, responsibleParty, obligation, conditions)",
    )
    comparisonStatus: str = Field(default="IDENTICAL", description="IDENTICAL, MODIFIED, PRESENT_IN_SUBSET, NOT_LOCATED_IN_UPLOADED_DOCUMENT")
    excerpts: List[SourceEvidenceRef] = Field(default_factory=list)


class LegalReferenceComparisonItem(BaseModel):
    actName: str = Field(..., description="Name of statutory Act")
    section: Optional[str] = Field(default=None, description="Section or article number")
    documentMentions: Dict[str, bool] = Field(default_factory=dict, description="Presence per document ID")
    status: str = Field(default="VERIFIED", description="VERIFIED, PENDING_VERIFICATION")
    isHistorical: bool = Field(default=False, description="True if colonial statute e.g. IPC, CrPC")
    excerpts: List[SourceEvidenceRef] = Field(default_factory=list)


class ComparisonDocumentInput(BaseModel):
    documentId: str = Field(..., description="Unique document ID")
    fileName: str = Field(..., description="Filename of the uploaded document")
    documentCategory: Optional[str] = Field(default="OTHER", description="FIR, LEGAL_NOTICE, CONTRACT, JUDGMENT, OTHER")
    documentType: Optional[str] = Field(default=None)
    documentDate: Optional[str] = Field(default=None)
    executionDate: Optional[str] = Field(default=None)
    effectiveDate: Optional[str] = Field(default=None)
    pages: Optional[List[Dict[str, Any]]] = Field(default=None)
    paragraphs: Optional[List[Dict[str, Any]]] = Field(default=None)
    segments: Optional[List[Dict[str, Any]]] = Field(default=None)
    existingAnalysis: Optional[Dict[str, Any]] = Field(default=None)


class DocumentComparisonRequest(BaseModel):
    comparisonType: ComparisonType = Field(default=ComparisonType.GENERAL)
    documents: List[ComparisonDocumentInput] = Field(default_factory=list)
    title: Optional[str] = Field(default=None)
    options: Optional[Dict[str, Any]] = Field(default_factory=dict)


class DocumentComparisonResponse(BaseModel):
    success: bool = True
    comparisonType: str
    status: str = "completed"  # pending, processing, completed, partial, failed
    generationMode: str = "DETERMINISTIC_FALLBACK"  # GEMINI, DETERMINISTIC_FALLBACK
    model: Optional[str] = None
    documents: List[Dict[str, Any]] = Field(default_factory=list)
    summary: str = Field(default="")
    similarities: List[Dict[str, Any]] = Field(default_factory=list)
    differences: List[ComparisonDifference] = Field(default_factory=list)
    partyComparison: List[PartyComparisonItem] = Field(default_factory=list)
    dateTimelineComparison: List[DateTimelineItem] = Field(default_factory=list)
    financialComparison: List[FinancialTermComparisonItem] = Field(default_factory=list)
    clauseComparison: List[ClauseComparisonItem] = Field(default_factory=list)
    legalReferenceComparison: List[LegalReferenceComparisonItem] = Field(default_factory=list)
    missingInformation: List[Dict[str, Any]] = Field(default_factory=list)
    reviewObservations: List[Dict[str, Any]] = Field(default_factory=list)
    coverage: Dict[str, Any] = Field(default_factory=dict)
    disclaimer: str = MANDATORY_COMPARISON_DISCLAIMER
    error: Optional[str] = None
    errorCode: Optional[str] = None
