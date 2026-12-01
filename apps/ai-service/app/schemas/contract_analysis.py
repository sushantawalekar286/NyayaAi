from typing import Dict, Any, List, Optional
from pydantic import BaseModel, Field, ConfigDict
from app.schemas.document_summary import DocumentCoverage


class SourceCoordinates(BaseModel):
    page_number: int = Field(1, alias="pageNumber")
    paragraph_index: Optional[int] = Field(None, alias="paragraphIndex")
    clause_number: Optional[str] = Field(None, alias="clauseNumber")
    segment_index: Optional[int] = Field(None, alias="segmentIndex")
    evidence: str
    validation_status: str = Field("SUPPORTED", alias="validationStatus", description="SUPPORTED | PARTIALLY_SUPPORTED | UNSUPPORTED")

    model_config = ConfigDict(populate_by_name=True)


class ContractIdentification(BaseModel):
    title: Optional[str] = None
    contract_type: str = Field("GENERAL_CONTRACT", alias="contractType", description="SERVICE_AGREEMENT | EMPLOYMENT_AGREEMENT | LEASE_AND_RENTAL | NON_DISCLOSURE_AGREEMENT | SALE_AND_PURCHASE | PARTNERSHIP_AGREEMENT | LOAN_AGREEMENT | GENERAL_CONTRACT | OTHER")
    reference_number: Optional[str] = Field(None, alias="referenceNumber")
    execution_date: Optional[str] = Field(None, alias="executionDate")
    effective_date: Optional[str] = Field(None, alias="effectiveDate")
    commencement_date: Optional[str] = Field(None, alias="commencementDate")
    expiry_date: Optional[str] = Field(None, alias="expiryDate")
    renewal_date_or_conditions: Optional[str] = Field(None, alias="renewalDateOrConditions")
    contract_duration: Optional[str] = Field(None, alias="contractDuration")
    document_language: Optional[str] = Field("English", alias="documentLanguage")
    document_version: Optional[str] = Field(None, alias="documentVersion")
    source_coordinates: Optional[Dict[str, SourceCoordinates]] = Field(default_factory=dict, alias="sourceCoordinates")

    model_config = ConfigDict(populate_by_name=True)


class ContractParty(BaseModel):
    name: str
    entity_type: str = Field("ORGANIZATION", alias="entityType", description="INDIVIDUAL | COMPANY | LLP | PARTNERSHIP | GOVERNMENT | TRUST | OTHER")
    registered_address: Optional[str] = Field(None, alias="registeredAddress")
    contact_details: Optional[str] = Field(None, alias="contactDetails")
    designated_representatives: List[str] = Field(default_factory=list, alias="designatedRepresentatives")
    role: str = Field("OTHER", description="SERVICE_PROVIDER | CLIENT | EMPLOYER | EMPLOYEE | LANDLORD | TENANT | SELLER | BUYER | LENDER | BORROWER | LICENSOR | LICENSEE | CONTRACTOR | SUBCONTRACTOR | GUARANTOR | WITNESS | OTHER")
    relationship_summary: Optional[str] = Field(None, alias="relationshipSummary")
    source: SourceCoordinates
    confidence: float = 0.90
    validation_status: str = Field("SUPPORTED", alias="validationStatus")

    model_config = ConfigDict(populate_by_name=True)


class ContractPurposeBackground(BaseModel):
    recitals: List[str] = Field(default_factory=list)
    background_statements: List[str] = Field(default_factory=list, alias="backgroundStatements")
    contract_objectives: Optional[str] = Field(None, alias="contractObjectives")
    subject_matter: Optional[str] = Field(None, alias="subjectMatter")
    scope_of_agreement: Optional[str] = Field(None, alias="scopeOfAgreement")
    referenced_earlier_agreements: List[str] = Field(default_factory=list, alias="referencedEarlierAgreements")
    source_coordinates: Optional[SourceCoordinates] = Field(None, alias="sourceCoordinates")

    model_config = ConfigDict(populate_by_name=True)


class ContractClauseItem(BaseModel):
    clause_id: str = Field(..., alias="clauseId")
    clause_number: Optional[str] = Field(None, alias="clauseNumber")
    clause_title: str = Field(..., alias="clauseTitle")
    verbatim_excerpt: str = Field(..., alias="verbatimExcerpt")
    plain_language_explanation: str = Field(..., alias="plainLanguageExplanation")
    responsible_party: Optional[str] = Field(None, alias="responsibleParty")
    required_action_or_obligation: Optional[str] = Field(None, alias="requiredActionOrObligation")
    trigger_or_condition: Optional[str] = Field(None, alias="triggerOrCondition")
    time_period: Optional[str] = Field(None, alias="timePeriod")
    related_clause_references: List[str] = Field(default_factory=list, alias="relatedClauseReferences")
    source: SourceCoordinates
    validation_status: str = Field("SUPPORTED", alias="validationStatus")

    model_config = ConfigDict(populate_by_name=True)


class PartyObligationItem(BaseModel):
    obligation_id: str = Field(..., alias="obligationId")
    party_name: str = Field(..., alias="partyName")
    party_role: str = Field(..., alias="partyRole")
    obligation_description: str = Field(..., alias="obligationDescription")
    clause_reference: Optional[str] = Field(None, alias="clauseReference")
    mandatory_or_discretionary: str = Field("MANDATORY", alias="mandatoryOrDiscretionary", description="MANDATORY | DISCRETIONARY | CONDITIONAL")
    trigger_condition: Optional[str] = Field(None, alias="triggerCondition")
    timeline_or_deadline: Optional[str] = Field(None, alias="timelineOrDeadline")
    source: SourceCoordinates
    validation_status: str = Field("SUPPORTED", alias="validationStatus")

    model_config = ConfigDict(populate_by_name=True)


class ContractFinancialTermItem(BaseModel):
    term_id: str = Field(..., alias="termId")
    category: str = Field("FEE_OR_CHARGE", description="CONTRACT_VALUE | FEE_OR_CHARGE | PAYMENT_SCHEDULE | PAYMENT_MILESTONE | ADVANCE_PAYMENT | INSTALMENT | TAX | SECURITY_DEPOSIT | REFUND_TERM | INTEREST | LATE_PAYMENT_CHARGE | PENALTY | REIMBURSEMENT | OTHER")
    description: str
    monetary_amount: Optional[float] = Field(None, alias="monetaryAmount")
    currency: str = "INR"
    formatted_amount: Optional[str] = Field(None, alias="formattedAmount")
    payment_schedule: Optional[str] = Field(None, alias="paymentSchedule")
    payment_trigger: Optional[str] = Field(None, alias="paymentTrigger")
    due_date_or_timeline: Optional[str] = Field(None, alias="dueDateOrTimeline")
    taxes_included: Optional[bool] = Field(None, alias="taxesIncluded")
    late_fee_or_interest: Optional[str] = Field(None, alias="lateFeeOrInterest")
    is_established_debt: bool = Field(False, alias="isEstablishedDebt", description="Always False: financial terms are contractual terms, not proof of debt")
    clause_reference: Optional[str] = Field(None, alias="clauseReference")
    source: SourceCoordinates
    validation_status: str = Field("SUPPORTED", alias="validationStatus")

    model_config = ConfigDict(populate_by_name=True)


class ContractImportantProvisionItem(BaseModel):
    provision_id: str = Field(..., alias="provisionId")
    provision_type: str = Field(..., alias="provisionType", description="CONFIDENTIALITY | INTELLECTUAL_PROPERTY_OWNERSHIP | INTELLECTUAL_PROPERTY_LICENSING | REPRESENTATIONS_AND_WARRANTIES | INDEMNIFICATION | LIMITATION_OF_LIABILITY | TERMINATION | TERMINATION_NOTICE | RENEWAL | DISPUTE_RESOLUTION | ARBITRATION | MEDIATION | GOVERNING_LAW | JURISDICTION | FORCE_MAJEURE | ASSIGNMENT_AND_TRANSFER | AMENDMENTS | WAIVERS | NOTICES_AND_COMMUNICATION | NON_COMPETE_OR_EXCLUSIVITY | DATA_PROTECTION_AND_PRIVACY | SUBCONTRACTING | INSURANCE | AUDIT_AND_INSPECTION_RIGHTS")
    status: str = Field("NOT_LOCATED_IN_UPLOADED_DOCUMENT", description="EXPLICITLY_FOUND | MENTIONED_INDIRECTLY_OR_AMBIGUOUSLY | NOT_LOCATED_IN_UPLOADED_DOCUMENT | UNABLE_TO_DETERMINE")
    clause_reference: Optional[str] = Field(None, alias="clauseReference")
    verbatim_quote: Optional[str] = Field(None, alias="verbatimQuote")
    summary_explanation: str = Field(..., alias="summaryExplanation")
    key_conditions: Optional[str] = Field(None, alias="keyConditions")
    source: Optional[SourceCoordinates] = None
    validation_status: str = Field("SUPPORTED", alias="validationStatus")

    model_config = ConfigDict(populate_by_name=True)


class ContractSignatureAttachmentItem(BaseModel):
    item_id: str = Field(..., alias="itemId")
    item_type: str = Field(..., alias="itemType", description="SIGNATURE_BLOCK | SIGNATORY | WITNESS | NOTARIZATION_OR_STAMP | SCHEDULE | ANNEXURE | APPENDIX | EXHIBIT | REFERENCED_ATTACHMENT")
    title_or_name: str = Field(..., alias="titleOrName")
    designation_or_role: Optional[str] = Field(None, alias="designationOrRole")
    signature_date: Optional[str] = Field(None, alias="signatureDate")
    status: str = Field("FOUND_IN_DOCUMENT", description="FOUND_IN_DOCUMENT | NOT_FOUND_IN_UPLOADED_DOCUMENT | REFERENCED_BUT_MISSING")
    is_authentic_legal_status_claimed: bool = Field(False, alias="isAuthenticLegalStatusClaimed", description="Never claim authentic legal validity based only on document text")
    source: Optional[SourceCoordinates] = None
    validation_status: str = Field("SUPPORTED", alias="validationStatus")

    model_config = ConfigDict(populate_by_name=True)


class ContractCrossReferenceItem(BaseModel):
    reference_id: str = Field(..., alias="referenceId")
    referencing_clause: str = Field(..., alias="referencingClause")
    referenced_target: str = Field(..., alias="referencedTarget")
    target_type: str = Field("INTERNAL_CLAUSE", alias="targetType", description="INTERNAL_CLAUSE | SCHEDULE | ANNEXURE | APPENDIX | EXTERNAL_AGREEMENT | STATUTE")
    status: str = Field("RESOLVED_IN_DOCUMENT", description="RESOLVED_IN_DOCUMENT | NOT_FOUND_IN_UPLOADED_DOCUMENT")
    notes: Optional[str] = None
    source: Optional[SourceCoordinates] = None

    model_config = ConfigDict(populate_by_name=True)


class ContractReviewFlag(BaseModel):
    flag_id: str = Field(..., alias="flagId")
    category: str = Field(..., description="AMBIGUOUS_WORDING | CONFLICTING_CLAUSES | UNCLEAR_RESPONSIBILITY | UNSPECIFIED_PAYMENT_TRIGGER | UNCLEAR_RENEWAL | MISSING_DATE_OR_DURATION | BROAD_INDEMNITY | UNCLEAR_LIMITATION_OF_LIABILITY | UNCLEAR_TERMINATION | CONFLICTING_DISPUTE_RESOLUTION | UNCLEAR_ATTACHMENT_REFERENCE | ONE_SIDED_WORDING | OTHER")
    observation_text: str = Field(..., alias="observationText", description="Neutral observation, e.g. 'The uploaded document contains wording that may benefit from clarification.'")
    severity: str = Field("OBSERVATION", description="Always OBSERVATION - strictly no risk score or legal invalidity conclusion")
    clause_reference: Optional[str] = Field(None, alias="clauseReference")
    verbatim_excerpt: Optional[str] = Field(None, alias="verbatimExcerpt")
    source: Optional[SourceCoordinates] = None
    validation_status: str = Field("SUPPORTED", alias="validationStatus")

    model_config = ConfigDict(populate_by_name=True)


class ContractLegalReference(BaseModel):
    reference_id: str = Field(..., alias="referenceId")
    act_name: str = Field(..., alias="actName")
    section_number: Optional[str] = Field(None, alias="sectionNumber")
    relevance: str
    is_historical: bool = Field(False, alias="isHistorical")
    modern_successor: Optional[str] = Field(None, alias="modernSuccessor")
    resolution_status: str = Field("VERIFIED", alias="resolutionStatus", description="VERIFIED | PENDING_VERIFICATION")
    source: SourceCoordinates
    validation_status: str = Field("SUPPORTED", alias="validationStatus")

    model_config = ConfigDict(populate_by_name=True)


class ContractAnalysisResult(BaseModel):
    document_id: str = Field(..., alias="documentId")
    status: str = Field("completed", description="completed | partial | failed")
    generation_mode: str = Field("DETERMINISTIC_FALLBACK", alias="generationMode", description="GEMINI | DETERMINISTIC_FALLBACK")
    model_used: Optional[str] = Field(None, alias="modelUsed")
    fallback_reason: Optional[str] = Field(None, alias="fallbackReason")
    is_live_generated: bool = Field(False, alias="isLiveGenerated")
    gemini_success: bool = Field(False, alias="geminiSuccess")
    contract_identification: ContractIdentification = Field(..., alias="contractIdentification")
    parties: List[ContractParty] = Field(default_factory=list)
    purpose_and_background: ContractPurposeBackground = Field(..., alias="purposeAndBackground")
    clauses: List[ContractClauseItem] = Field(default_factory=list)
    obligations: List[PartyObligationItem] = Field(default_factory=list)
    financial_terms: List[ContractFinancialTermItem] = Field(default_factory=list, alias="financialTerms")
    important_provisions: List[ContractImportantProvisionItem] = Field(default_factory=list, alias="importantProvisions")
    signatures_and_attachments: List[ContractSignatureAttachmentItem] = Field(default_factory=list, alias="signaturesAndAttachments")
    cross_references: List[ContractCrossReferenceItem] = Field(default_factory=list, alias="crossReferences")
    review_flags: List[ContractReviewFlag] = Field(default_factory=list, alias="reviewFlags")
    legal_references: List[ContractLegalReference] = Field(default_factory=list, alias="legalReferences")
    coverage: DocumentCoverage
    disclaimer: str = Field(..., description="Mandatory legal information disclaimer")

    model_config = ConfigDict(populate_by_name=True)


class ContractAnalysisRequest(BaseModel):
    document_id: str = Field(..., alias="documentId")
    file_name: str = Field(..., alias="fileName")
    format: str = "PDF"
    pages: List[Dict[str, Any]] = Field(default_factory=list)
    paragraphs: List[Dict[str, Any]] = Field(default_factory=list)
    segments: List[Dict[str, Any]] = Field(default_factory=list)
    tables: List[Dict[str, Any]] = Field(default_factory=list)
    classification: Optional[Dict[str, Any]] = Field(default_factory=dict)
    common_metadata: Optional[Dict[str, Any]] = Field(default_factory=dict, alias="commonMetadata")
    category_metadata: Optional[Dict[str, Any]] = Field(default_factory=dict, alias="categoryMetadata")
    legal_references: Optional[List[Dict[str, Any]]] = Field(default_factory=list, alias="legalReferences")
    options: Optional[Dict[str, Any]] = Field(default_factory=dict)

    model_config = ConfigDict(populate_by_name=True)


class ContractAnalysisResponse(BaseModel):
    success: bool = True
    document_id: str = Field(..., alias="documentId")
    analysis: ContractAnalysisResult

    model_config = ConfigDict(populate_by_name=True)
