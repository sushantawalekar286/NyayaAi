from typing import Dict, Any, List, Optional
from pydantic import BaseModel, Field, ConfigDict
from app.schemas.document_summary import DocumentCoverage


class SourceCoordinates(BaseModel):
    page_number: int = Field(1, alias="pageNumber")
    paragraph_index: Optional[int] = Field(None, alias="paragraphIndex")
    segment_index: Optional[int] = Field(None, alias="segmentIndex")
    evidence: str
    validation_status: str = Field("SUPPORTED", alias="validationStatus", description="SUPPORTED | PARTIALLY_SUPPORTED | UNSUPPORTED")

    model_config = ConfigDict(populate_by_name=True)


class FIRIdentification(BaseModel):
    fir_number: Optional[str] = Field(None, alias="firNumber")
    registration_date: Optional[str] = Field(None, alias="registrationDate")
    registration_time: Optional[str] = Field(None, alias="registrationTime")
    police_station: Optional[str] = Field(None, alias="policeStation")
    district: Optional[str] = None
    state: Optional[str] = None
    investigating_officer: Optional[str] = Field(None, alias="investigatingOfficer")
    incident_date: Optional[str] = Field(None, alias="incidentDate")
    incident_time: Optional[str] = Field(None, alias="incidentTime")
    incident_location: Optional[str] = Field(None, alias="incidentLocation")
    police_jurisdiction: Optional[str] = Field(None, alias="policeJurisdiction")
    document_language: Optional[str] = Field("English", alias="documentLanguage")
    source_coordinates: Optional[Dict[str, SourceCoordinates]] = Field(default_factory=dict, alias="sourceCoordinates")

    model_config = ConfigDict(populate_by_name=True)


class PersonInvolved(BaseModel):
    name: str
    role: str = Field("OTHER", description="COMPLAINANT | VICTIM | ACCUSED | SUSPECT | WITNESS | INFORMANT | POLICE_OFFICER | INVESTIGATING_OFFICER | OTHER")
    identifying_info: Optional[str] = Field(None, alias="identifyingInfo")
    relationship_to_case: Optional[str] = Field(None, alias="relationshipToCase")
    is_accused_proven_guilty: bool = Field(False, alias="isAccusedProvenGuilty")
    source: SourceCoordinates
    confidence: float = 0.90
    validation_status: str = Field("SUPPORTED", alias="validationStatus")

    model_config = ConfigDict(populate_by_name=True)


class AllegationItem(BaseModel):
    allegation_id: str = Field(..., alias="allegationId")
    description: str
    allegation_type: str = Field("GENERAL", alias="allegationType")
    made_by: Optional[str] = Field(None, alias="madeBy")
    made_against: Optional[str] = Field(None, alias="madeAgainst")
    property_affected: Optional[str] = Field(None, alias="propertyAffected")
    injuries_or_damage: Optional[str] = Field(None, alias="injuriesOrDamage")
    alleged_motive: Optional[str] = Field(None, alias="allegedMotive")
    is_proven_fact: bool = Field(False, alias="isProvenFact")
    source: SourceCoordinates
    confidence: float = 0.90
    validation_status: str = Field("SUPPORTED", alias="validationStatus")

    model_config = ConfigDict(populate_by_name=True)


class FIRTimelineEvent(BaseModel):
    event_id: str = Field(..., alias="eventId")
    date_text: Optional[str] = Field(None, alias="dateText")
    normalized_date: Optional[str] = Field(None, alias="normalizedDate")
    time_text: Optional[str] = Field(None, alias="timeText")
    event_description: str = Field(..., alias="eventDescription")
    event_category: str = Field("INCIDENT", alias="eventCategory", description="BACKGROUND | INCIDENT | DISCOVERY | POLICE_REPORTING | FIR_REGISTRATION | MEDICAL_EXAMINATION | POLICE_INSPECTION | INVESTIGATION_ACTIVITY | OTHER")
    source: SourceCoordinates
    validation_status: str = Field("SUPPORTED", alias="validationStatus")

    model_config = ConfigDict(populate_by_name=True)


class WitnessItem(BaseModel):
    name: str
    witness_type: str = Field("OTHER", alias="witnessType", description="EYEWITNESS | INFORMED_AFTER_INCIDENT | INDEPENDENT_WITNESS | POLICE_WITNESS | OTHER | WITNESS_ROLE_UNKNOWN")
    attributed_statement: Optional[str] = Field(None, alias="attributedStatement")
    relationship: Optional[str] = None
    source: SourceCoordinates
    confidence: float = 0.90
    validation_status: str = Field("SUPPORTED", alias="validationStatus")

    model_config = ConfigDict(populate_by_name=True)


class EvidenceMaterialItem(BaseModel):
    evidence_type: str = Field(..., alias="evidenceType", description="CCTV | PHOTOGRAPH | VIDEO | MEDICAL_REPORT | INJURY_RECORD | PHYSICAL_OBJECT | DOCUMENT | ELECTRONIC_RECORD | CALL_RECORD | WITNESS_STATEMENT | SEIZED_MATERIAL | OTHER")
    description: str
    status: str = Field("MENTIONED", description="MENTIONED | REPORTEDLY_COLLECTED | SEIZED | ATTACHED | UNAVAILABLE")
    associated_person_or_authority: Optional[str] = Field(None, alias="associatedPersonOrAuthority")
    source: SourceCoordinates
    validation_status: str = Field("SUPPORTED", alias="validationStatus")

    model_config = ConfigDict(populate_by_name=True)


class LegalProvisionItem(BaseModel):
    citation_text: str = Field(..., alias="citationText")
    act_name: str = Field(..., alias="actName")
    act_short_code: str = Field(..., alias="actShortCode")
    section_number: Optional[str] = Field(None, alias="sectionNumber")
    is_historical: bool = Field(False, alias="isHistorical")
    description_explanation: Optional[str] = Field(None, alias="descriptionExplanation")
    verification_status: str = Field("VERIFIED", alias="verificationStatus", description="VERIFIED | LEGAL_REFERENCE_NOT_VERIFIED")
    source: SourceCoordinates
    validation_status: str = Field("SUPPORTED", alias="validationStatus")

    model_config = ConfigDict(populate_by_name=True)


class InvestigationDetailItem(BaseModel):
    action_type: str = Field(..., alias="actionType", description="OFFICER_ASSIGNMENT | SITE_INSPECTION | SEIZURE | ARREST | MEDICAL_EXAMINATION | NOTICE_SUMMONS | DIARY_ENTRY | OTHER")
    description: str
    status_as_stated: str = Field(..., alias="statusAsStated")
    officer_name: Optional[str] = Field(None, alias="officerName")
    source: SourceCoordinates
    validation_status: str = Field("SUPPORTED", alias="validationStatus")

    model_config = ConfigDict(populate_by_name=True)


class CompletenessItem(BaseModel):
    field_name: str = Field(..., alias="fieldName")
    status: str = Field("PRESENT", description="PRESENT | NOT_MENTIONED | UNCLEAR | NOT_APPLICABLE | NOT_EXTRACTED")
    observation: str
    source: Optional[SourceCoordinates] = None

    model_config = ConfigDict(populate_by_name=True)


class PotentialInconsistencyItem(BaseModel):
    inconsistency_id: str = Field(..., alias="inconsistencyId")
    topic: str
    first_statement: str = Field(..., alias="firstStatement")
    first_source: SourceCoordinates = Field(..., alias="firstSource")
    second_statement: str = Field(..., alias="secondStatement")
    second_source: SourceCoordinates = Field(..., alias="secondSource")
    explanation: str
    severity: str = Field("MEDIUM", description="LOW | MEDIUM | HIGH")
    validation_status: str = Field("SUPPORTED", alias="validationStatus")

    model_config = ConfigDict(populate_by_name=True)


class FIRAnalysisResult(BaseModel):
    document_id: str = Field(..., alias="documentId")
    document_title: str = Field(..., alias="documentTitle")
    document_type: str = Field("FIR", alias="documentType")
    incident_overview: str = Field(..., alias="incidentOverview")
    fir_identification: FIRIdentification = Field(..., alias="firIdentification")
    people_involved: List[PersonInvolved] = Field(default_factory=list, alias="peopleInvolved")
    allegations: List[AllegationItem] = Field(default_factory=list)
    timeline: List[FIRTimelineEvent] = Field(default_factory=list)
    witnesses: List[WitnessItem] = Field(default_factory=list)
    evidence_and_materials: List[EvidenceMaterialItem] = Field(default_factory=list, alias="evidenceAndMaterials")
    legal_provisions: List[LegalProvisionItem] = Field(default_factory=list, alias="legalProvisions")
    investigation_details: List[InvestigationDetailItem] = Field(default_factory=list, alias="investigationDetails")
    completeness_analysis: List[CompletenessItem] = Field(default_factory=list, alias="completenessAnalysis")
    potential_inconsistencies: List[PotentialInconsistencyItem] = Field(default_factory=list, alias="potentialInconsistencies")
    status: str = Field("completed", description="pending | processing | completed | partial | failed")
    generation_mode: str = Field("GEMINI", alias="generationMode", description="GEMINI | DETERMINISTIC_FALLBACK")
    model_used: Optional[str] = Field(None, alias="modelUsed")
    is_live_generated: bool = Field(False, alias="isLiveGenerated")
    gemini_success: bool = Field(False, alias="geminiSuccess")
    fallback_reason: Optional[str] = Field(None, alias="fallbackReason")
    coverage: DocumentCoverage
    legal_disclaimer: str = Field(..., alias="legalDisclaimer")
    generated_at: str = Field(..., alias="generatedAt")
    processing_duration_ms: int = Field(0, alias="processingDurationMs")

    model_config = ConfigDict(populate_by_name=True)


class FIRAnalysisRequest(BaseModel):
    document_id: str = Field(..., alias="documentId")
    file_name: str = Field(..., alias="fileName")
    format: str = Field("PDF", description="PDF, DOCX, TXT")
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


class FIRAnalysisResponse(BaseModel):
    success: bool
    document_id: str = Field(..., alias="documentId")
    analysis: FIRAnalysisResult
    error: Optional[Dict[str, Any]] = None

    model_config = ConfigDict(populate_by_name=True)
