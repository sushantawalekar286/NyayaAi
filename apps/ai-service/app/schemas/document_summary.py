from typing import Optional, Dict, Any, List
from pydantic import BaseModel, Field, ConfigDict
from app.schemas.document_intelligence import FieldProvenance


class FactItem(BaseModel):
    fact: str = Field(..., description="Description of the factual statement")
    fact_type: str = Field(
        "UNKNOWN",
        alias="factType",
        description="ALLEGATION | PARTY_STATEMENT | WITNESS_STATEMENT | DOCUMENTARY_ASSERTION | COURT_OBSERVATION | COURT_FINDING | CONTRACTUAL_OBLIGATION | GOVERNMENT_DIRECTION | UNKNOWN",
    )
    source: Optional[FieldProvenance] = Field(None, description="Page, paragraph, and verbatim evidence excerpt")
    confidence: float = Field(0.90, ge=0.0, le=1.0)
    validation_status: str = Field("SUPPORTED", alias="validationStatus", description="SUPPORTED | PARTIALLY_SUPPORTED | UNSUPPORTED")

    model_config = ConfigDict(populate_by_name=True)


class PartyEntity(BaseModel):
    name: str = Field(..., description="Name of party or entity as written")
    role: str = Field(..., description="Identified legal or commercial role")
    source: Optional[FieldProvenance] = Field(None, description="Source provenance")
    confidence: float = Field(0.90, ge=0.0, le=1.0)

    model_config = ConfigDict(populate_by_name=True)


class TimelineEvent(BaseModel):
    date: str = Field(..., description="Date exactly as written in document")
    normalized_date: Optional[str] = Field(None, alias="normalizedDate", description="ISO YYYY-MM-DD if parseable")
    event: str = Field(..., description="Description of stated event")
    event_type: str = Field("EVENT", alias="eventType", description="INCIDENT | FILING | HEARING | ORDER | AGREEMENT | NOTICE | DEADLINE | GENERAL")
    source: Optional[FieldProvenance] = Field(None, description="Source provenance")

    model_config = ConfigDict(populate_by_name=True)


class LegalProvisionSummary(BaseModel):
    reference_text: str = Field(..., alias="referenceText", description="Verbatim statutory citation")
    act_name: str = Field(..., alias="actName", description="Canonical statutory Act name")
    section_number: Optional[str] = Field(None, alias="sectionNumber")
    is_historical: bool = Field(False, alias="isHistorical", description="True for colonial statutes like IPC, CrPC")
    context_summary: Optional[str] = Field(None, alias="contextSummary", description="Brief explanation of how provision applies")
    source: Optional[FieldProvenance] = Field(None)

    model_config = ConfigDict(populate_by_name=True)


class ObligationDemandItem(BaseModel):
    description: str = Field(..., description="Action, payment, duty, or prohibition")
    type: str = Field("OBLIGATION", description="OBLIGATION | DEMAND | DIRECTIVE | FINDING | RELIEF_SOUGHT")
    party: Optional[str] = Field(None, description="Subject party responsible or addressed")
    deadline: Optional[str] = Field(None, description="Stated timeframe or deadline if any")
    source: Optional[FieldProvenance] = Field(None)

    model_config = ConfigDict(populate_by_name=True)


class SummarySection(BaseModel):
    heading: str = Field(..., description="Section title")
    content: str = Field(..., description="Substantive summary content for this section")
    source_pages: List[int] = Field(default_factory=list, alias="sourcePages", description="Pages covered by this section")

    model_config = ConfigDict(populate_by_name=True)


class DocumentCoverage(BaseModel):
    processed_pages: int = Field(0, alias="processedPages")
    total_pages: int = Field(0, alias="totalPages")
    processed_segments: int = Field(0, alias="processedSegments")
    total_segments: int = Field(0, alias="totalSegments")
    coverage_percentage: float = Field(100.0, alias="coveragePercentage")
    unprocessed_pages: List[int] = Field(default_factory=list, alias="unprocessedPages")

    model_config = ConfigDict(populate_by_name=True)


class DocumentSummaryResult(BaseModel):
    document_id: str = Field(..., alias="documentId")
    document_title: Optional[str] = Field(None, alias="documentTitle")
    document_type: str = Field("UNKNOWN", alias="documentType")
    document_category: str = Field("UNKNOWN", alias="documentCategory")
    executive_summary: str = Field(..., alias="executiveSummary")
    detailed_summary: List[SummarySection] = Field(default_factory=list, alias="detailedSummary")
    important_facts: List[FactItem] = Field(default_factory=list, alias="importantFacts")
    parties_involved: List[PartyEntity] = Field(default_factory=list, alias="partiesInvolved")
    important_dates: List[TimelineEvent] = Field(default_factory=list, alias="importantDates")
    legal_provisions: List[LegalProvisionSummary] = Field(default_factory=list, alias="legalProvisions")
    key_obligations_or_demands: List[ObligationDemandItem] = Field(default_factory=list, alias="keyObligationsOrDemands")
    unclear_or_missing_information: List[str] = Field(default_factory=list, alias="unclearOrMissingInformation")
    status: str = Field("completed", description="pending | processing | completed | partial | failed")
    generation_mode: str = Field("GEMINI", alias="generationMode", description="GEMINI | DETERMINISTIC_FALLBACK")
    coverage: DocumentCoverage
    model_used: Optional[str] = Field(None, alias="modelUsed")
    is_live_generated: bool = Field(False, alias="isLiveGenerated")
    gemini_success: bool = Field(False, alias="geminiSuccess")
    fallback_reason: Optional[str] = Field(None, alias="fallbackReason")
    disclaimer: str
    generated_at: str = Field(..., alias="generatedAt")
    processing_duration_ms: int = Field(0, alias="processingDurationMs")

    model_config = ConfigDict(populate_by_name=True)


class DocumentSummaryRequest(BaseModel):
    document_id: str = Field(..., alias="documentId")
    file_name: str = Field(..., alias="fileName")
    format: str = Field(..., description="PDF, DOCX, TXT")
    pages: Optional[List[Dict[str, Any]]] = Field(default_factory=list)
    paragraphs: Optional[List[Dict[str, Any]]] = Field(default_factory=list)
    segments: Optional[List[Dict[str, Any]]] = Field(default_factory=list)
    tables: Optional[List[Dict[str, Any]]] = Field(default_factory=list)
    classification: Optional[Dict[str, Any]] = Field(default_factory=dict)
    common_metadata: Optional[Dict[str, Any]] = Field(default_factory=dict, alias="commonMetadata")
    category_metadata: Optional[Dict[str, Any]] = Field(default_factory=dict, alias="categoryMetadata")
    legal_references: Optional[List[Dict[str, Any]]] = Field(default_factory=list, alias="legalReferences")
    options: Optional[Dict[str, Any]] = Field(default_factory=dict)

    model_config = ConfigDict(populate_by_name=True)


class DocumentSummaryResponse(BaseModel):
    success: bool
    document_id: str = Field(..., alias="documentId")
    summary: DocumentSummaryResult
    error: Optional[Dict[str, Any]] = None

    model_config = ConfigDict(populate_by_name=True)
