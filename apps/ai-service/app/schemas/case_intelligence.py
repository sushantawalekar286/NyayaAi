from enum import Enum
from typing import List, Optional, Dict, Any, Literal
from pydantic import BaseModel, Field

MANDATORY_CASE_INTELLIGENCE_DISCLAIMER = (
    "DISCLAIMER: NyayaAI Case Intelligence provides automated analysis for informational, "
    "research, and organizational purposes only. It does not constitute formal legal advice, "
    "judicial determination, or advocate representation. All AI-extracted facts, dates, issues, "
    "and statutory cross-mappings are suggestions subject to professional verification by a licensed "
    "advocate under Indian Law. Presumption of innocence is strictly maintained: allegations recorded "
    "in complaints or FIRs represent claims made by the informant and do not constitute proven facts "
    "until adjudicated by a competent court of law."
)


class StatutoryVersion(str, Enum):
    MODERN_CODE = "MODERN_CODE"      # BNS 2023, BNSS 2023, BSA 2023
    COLONIAL_CODE = "COLONIAL_CODE"  # IPC 1860, CrPC 1973, IEA 1872
    SPECIAL_ACT = "SPECIAL_ACT"      # Arbitration Act, NI Act, CPC, etc.
    UNKNOWN = "UNKNOWN"


class PartyRole(str, Enum):
    PETITIONER = "Petitioner"
    RESPONDENT = "Respondent"
    COMPLAINANT = "Complainant"
    ACCUSED = "Accused"
    INFORMANT = "Informant"
    WITNESS = "Witness"
    ADVOCATE = "Advocate"
    INVESTIGATING_OFFICER = "Investigating Officer"
    VICTIM = "Victim"
    CO_ACCUSED = "Co-Accused"
    APPLICANT = "Applicant"
    INTERVENOR = "Intervenor"
    DEFENDANT = "Defendant"
    ARBITRATOR = "Arbitrator"
    OTHER = "Other"


class PartyEntityType(str, Enum):
    INDIVIDUAL = "Individual"
    ORGANIZATION = "Organization"
    PRIVATE_CORPORATION = "Private Corporation"
    GOVERNMENT_AUTHORITY = "Government Authority"
    POLICE = "Police / Law Enforcement"
    FINANCIAL_INSTITUTION = "Financial Institution"
    TRUST_SOCIETY = "Trust / Society"
    OTHER = "Other"
    UNKNOWN = "Unknown"


class TimelineEventType(str, Enum):
    HEARING = "Hearing"
    PLEADING_FILED = "Pleading Filed"
    ORDER_PASSED = "Order Passed"
    NOTICE_ISSUED = "Notice Issued"
    ARBITRAL_AWARD = "Arbitral Award"
    LIMITATION_DEADLINE = "Limitation Deadline"
    INCIDENT = "Incident"
    COMMUNICATION = "Communication"
    OTHER = "Other"


class DateCertainty(str, Enum):
    EXACT = "exact"
    APPROXIMATE = "approximate"
    UNCERTAIN = "uncertain"
    RANGE = "range"


class IssueCategory(str, Enum):
    SUBSTANTIVE_LAW = "Substantive Law"
    EVIDENTIARY_ADMISSIBILITY = "Evidentiary Admissibility"
    PROCEDURAL_COMPLIANCE = "Procedural Compliance"
    JURISDICTION_FORUM = "Jurisdiction & Forum"
    LIMITATION_DELAY = "Limitation & Delay"
    CONSTITUTIONAL_VALIDITY = "Constitutional Validity"
    DAMAGES_COMPENSATION = "Damages & Compensation"
    INTERIM_RELIEF = "Interim Relief / Injunction"
    OTHER = "Other"


class IssueStatus(str, Enum):
    FRAMED = "Framed"
    CONTESTED = "Contested"
    CONCEDED = "Conceded"
    ADJUDICATED = "Adjudicated"
    DROPPED = "Dropped"


class IssuePriority(str, Enum):
    HIGH = "High"
    MEDIUM = "Medium"
    LOW = "Low"


class GenerationMode(str, Enum):
    NVIDIA_NEMOTRON = "nvidia_nemotron"
    GEMINI = "gemini"
    DETERMINISTIC_FALLBACK = "deterministic_fallback"
    HYBRID = "hybrid"


# --- Subdocument Schemas ---

class StatutoryProvisionRef(BaseModel):
    statute: str
    section: str
    title: Optional[str] = None
    statutoryVersion: StatutoryVersion = StatutoryVersion.MODERN_CODE
    crossReference: Optional[str] = None
    applicabilityRationale: Optional[str] = None
    verificationStatus: Literal["VERIFIED", "PENDING_VERIFICATION", "UNCERTAIN"] = "PENDING_VERIFICATION"


class CasePartyClaim(BaseModel):
    summary: str
    documentId: Optional[str] = None
    pageNumber: Optional[int] = None
    isProvenFact: bool = False  # Always False for claims/allegations


class CasePartyExtraction(BaseModel):
    name: str
    role: PartyRole = PartyRole.OTHER
    entityType: PartyEntityType = PartyEntityType.INDIVIDUAL
    description: Optional[str] = None
    representedBy: Optional[str] = None
    contactInfo: Optional[Dict[str, Optional[str]]] = None
    associatedClaims: List[CasePartyClaim] = Field(default_factory=list)
    source: Literal["user_entered", "ai_extracted", "manual"] = "ai_extracted"
    sourceDocumentId: Optional[str] = None
    sourcePageNumber: Optional[int] = None
    sourceExcerpt: Optional[str] = None
    confidence: float = Field(default=1.0, ge=0.0, le=1.0)
    isVerified: bool = False
    isProvenFact: bool = False
    aliases: List[str] = Field(default_factory=list)
    potentialDuplicateOf: Optional[str] = None
    notes: Optional[str] = None


class CaseTimelineEventExtraction(BaseModel):
    eventDate: str
    dateCertainty: DateCertainty = DateCertainty.EXACT
    dateRangeEnd: Optional[str] = None
    title: str
    description: str
    eventType: TimelineEventType = TimelineEventType.OTHER
    orderSummary: Optional[str] = None
    nextSteps: Optional[str] = None
    source: Literal["manual", "ai_extracted", "court_docket"] = "ai_extracted"
    documentId: Optional[str] = None
    pageNumber: Optional[int] = None
    sourceExcerpt: Optional[str] = None
    confidence: float = Field(default=1.0, ge=0.0, le=1.0)
    isVerified: bool = False
    involvedParties: List[str] = Field(default_factory=list)
    conflictDetails: Optional[str] = None


class CaseIssueFact(BaseModel):
    fact: str
    sourceType: Literal["pleading", "document_record", "witness_statement", "court_order", "ai_observation", "user_entered"] = "pleading"
    documentId: Optional[str] = None
    pageNumber: Optional[int] = None
    excerpt: Optional[str] = None


class CaseIssueExtraction(BaseModel):
    title: str
    description: str
    issueCategory: IssueCategory = IssueCategory.SUBSTANTIVE_LAW
    status: IssueStatus = IssueStatus.FRAMED
    priority: IssuePriority = IssuePriority.MEDIUM
    supportingFacts: List[CaseIssueFact] = Field(default_factory=list)
    relatedPartyIds: List[str] = Field(default_factory=list)
    relatedEvidenceIds: List[str] = Field(default_factory=list)
    relatedDocumentIds: List[str] = Field(default_factory=list)
    relatedStatutoryProvisions: List[StatutoryProvisionRef] = Field(default_factory=list)
    uncertaintyNotes: Optional[str] = None
    source: Literal["manual", "ai_identified"] = "ai_identified"
    isVerified: bool = False


class CaseContradictionItem(BaseModel):
    topic: str
    description: str
    severity: Literal["high", "medium", "low"] = "medium"
    involvedDocumentIds: List[str] = Field(default_factory=list)
    claimA: Optional[Dict[str, Any]] = None  # { "claim": str, "source": str, "documentId": str }
    claimB: Optional[Dict[str, Any]] = None  # { "claim": str, "source": str, "documentId": str }
    conflictRationale: Optional[str] = None


class CaseMissingInfoItem(BaseModel):
    item: str
    significance: str
    recommendedAction: Optional[str] = None
    category: Literal["DOCUMENT", "DATE", "EXHIBIT", "FACT", "AUTHORITY"] = "DOCUMENT"


class CaseIntelligenceSummaryOverview(BaseModel):
    background: str
    caseTheory: str
    keyStrengths: List[str] = Field(default_factory=list)
    keyVulnerabilities: List[str] = Field(default_factory=list)
    recommendedNextSteps: List[str] = Field(default_factory=list)


# --- Input / Request / Response Schemas ---

class CaseDocumentInput(BaseModel):
    documentId: str
    fileName: str
    documentCategory: Optional[str] = None
    extractedText: Optional[str] = None
    pages: Optional[List[Dict[str, Any]]] = None
    intelligenceArtifact: Optional[Dict[str, Any]] = None  # Pre-extracted FIR/Notice/Contract/Summary artifact


class CaseIntelligenceRequest(BaseModel):
    caseId: str
    ownerId: str
    caseRefNumber: Optional[str] = None
    title: str
    court: Optional[str] = None
    caseType: Optional[str] = None
    clientName: Optional[str] = None
    opposingParty: Optional[str] = None
    description: Optional[str] = None
    documents: List[CaseDocumentInput] = Field(default_factory=list)
    userEnteredEvents: List[Dict[str, Any]] = Field(default_factory=list)
    userEnteredParties: List[Dict[str, Any]] = Field(default_factory=list)
    focusAreas: Optional[List[str]] = None
    forceReanalysis: bool = False


class CaseIntelligenceResponse(BaseModel):
    success: bool = True
    caseId: str
    status: Literal["completed", "partial", "failed"] = "completed"
    generationMode: GenerationMode = GenerationMode.GEMINI
    model: Optional[str] = None
    summaryOverview: CaseIntelligenceSummaryOverview
    timelineEvents: List[CaseTimelineEventExtraction] = Field(default_factory=list)
    parties: List[CasePartyExtraction] = Field(default_factory=list)
    issues: List[CaseIssueExtraction] = Field(default_factory=list)
    contradictions: List[CaseContradictionItem] = Field(default_factory=list)
    missingInformation: List[CaseMissingInfoItem] = Field(default_factory=list)
    coverage: Dict[str, Any] = Field(default_factory=dict)
    disclaimer: str = MANDATORY_CASE_INTELLIGENCE_DISCLAIMER
    isFallback: bool = False
    executionTimeMs: int = 0
    error: Optional[str] = None
    errorCode: Optional[str] = None
