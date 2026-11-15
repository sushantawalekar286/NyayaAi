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


class NoticeIdentification(BaseModel):
    title_or_subject: Optional[str] = Field(None, alias="titleOrSubject")
    notice_date: Optional[str] = Field(None, alias="noticeDate")
    date_of_issuance: Optional[str] = Field(None, alias="dateOfIssuance")
    sender_name: Optional[str] = Field(None, alias="senderName")
    sender_address: Optional[str] = Field(None, alias="senderAddress")
    sender_designation: Optional[str] = Field(None, alias="senderDesignation")
    advocate_name: Optional[str] = Field(None, alias="advocateName")
    advocate_enrollment: Optional[str] = Field(None, alias="advocateEnrollment")
    law_firm: Optional[str] = Field(None, alias="lawFirm")
    recipient_name: Optional[str] = Field(None, alias="recipientName")
    recipient_address: Optional[str] = Field(None, alias="recipientAddress")
    reference_number: Optional[str] = Field(None, alias="referenceNumber")
    mode_of_service: Optional[str] = Field(None, alias="modeOfService")
    delivery_date: Optional[str] = Field(None, alias="deliveryDate")
    document_language: Optional[str] = Field("English", alias="documentLanguage")
    notice_type: str = Field("GENERAL_LEGAL_NOTICE", alias="noticeType")
    is_reply: bool = Field(False, alias="isReply")
    source_coordinates: Optional[Dict[str, SourceCoordinates]] = Field(default_factory=dict, alias="sourceCoordinates")

    model_config = ConfigDict(populate_by_name=True)


class NoticeParty(BaseModel):
    name: str
    role: str = Field("OTHER", description="SENDER | RECIPIENT | ADVOCATE | AUTHORIZED_REPRESENTATIVE | CLIENT | WITNESS | OTHER")
    organization: Optional[str] = None
    address: Optional[str] = None
    designation: Optional[str] = None
    contact_details: Optional[str] = Field(None, alias="contactDetails")
    relationship_to_notice: Optional[str] = Field(None, alias="relationshipToNotice")
    source: SourceCoordinates
    confidence: float = 0.90
    validation_status: str = Field("SUPPORTED", alias="validationStatus")

    model_config = ConfigDict(populate_by_name=True)


class NoticeSubjectBackground(BaseModel):
    subject: Optional[str] = None
    dispute_overview: str = Field(..., alias="disputeOverview")
    background_events: List[str] = Field(default_factory=list, alias="backgroundEvents")
    relationship_between_parties: Optional[str] = Field(None, alias="relationshipBetweenParties")
    transaction_or_agreement_details: Optional[str] = Field(None, alias="transactionOrAgreementDetails")
    prior_communications_mentioned: List[str] = Field(default_factory=list, alias="priorCommunicationsMentioned")
    source: SourceCoordinates

    model_config = ConfigDict(populate_by_name=True)


class NoticeClaimItem(BaseModel):
    claim_id: str = Field(..., alias="claimId")
    description: str
    claim_category: str = Field("OTHER", alias="claimCategory", description="PAYMENT_DEFAULT | CONTRACTUAL_BREACH | NON_PERFORMANCE | PROPERTY_DISPUTE | EMPLOYMENT_DISPUTE | UNPAID_DUES | CHEQUE_DISHONOUR | DEFAMATION_ALLEGATION | CONSUMER_GRIEVANCE | TERMINATION_DISPUTE | OTHER")
    claimant: Optional[str] = None
    against_party: Optional[str] = Field(None, alias="againstParty")
    relevant_date_or_event: Optional[str] = Field(None, alias="relevantDateOrEvent")
    claimed_loss_or_damage: Optional[str] = Field(None, alias="claimedLossOrDamage")
    supporting_document_mentioned: Optional[str] = Field(None, alias="supportingDocumentMentioned")
    is_proven_fact: bool = Field(False, alias="isProvenFact")
    confidence: float = 0.90
    validation_status: str = Field("SUPPORTED", alias="validationStatus")
    source: SourceCoordinates

    model_config = ConfigDict(populate_by_name=True)


class NoticeDemandItem(BaseModel):
    demand_id: str = Field(..., alias="demandId")
    description: str
    requesting_party: Optional[str] = Field(None, alias="requestingParty")
    responsible_recipient: Optional[str] = Field(None, alias="responsibleRecipient")
    requested_action: str = Field(..., alias="requestedAction", description="PAY_OUTSTANDING_AMOUNT | RETURN_PROPERTY | CEASE_DESIST | PERFORM_OBLIGATION | VACATE_PREMISES | PROVIDE_DOCUMENTS | ISSUE_REFUND | COMPENSATE_LOSS | RESPOND_TO_NOTICE | RECTIFY_BREACH | WITHDRAW_STATEMENT | OTHER")
    amount: Optional[float] = None
    currency: Optional[str] = "INR"
    deadline_text: Optional[str] = Field(None, alias="deadlineText")
    conditions: Optional[str] = None
    consequences_stated: Optional[str] = Field(None, alias="consequencesStated")
    source: SourceCoordinates
    validation_status: str = Field("SUPPORTED", alias="validationStatus")

    model_config = ConfigDict(populate_by_name=True)


class NoticeDeadlineItem(BaseModel):
    deadline_id: str = Field(..., alias="deadlineId")
    original_wording: str = Field(..., alias="originalWording")
    normalized_duration_days: Optional[int] = Field(None, alias="normalizedDurationDays")
    start_event: Optional[str] = Field(None, alias="startEvent")
    exact_calendar_date: Optional[str] = Field(None, alias="exactCalendarDate")
    action_required: Optional[str] = Field(None, alias="actionRequired")
    is_conditional: bool = Field(False, alias="isConditional")
    notes: Optional[str] = None
    source: SourceCoordinates
    validation_status: str = Field("SUPPORTED", alias="validationStatus")

    model_config = ConfigDict(populate_by_name=True)


class NoticeFinancialClaimItem(BaseModel):
    item_id: str = Field(..., alias="itemId")
    amount: float
    formatted_amount: str = Field(..., alias="formattedAmount")
    currency: str = "INR"
    claim_type: str = Field("OUTSTANDING_PAYMENT", alias="claimType", description="PRINCIPAL | OUTSTANDING_PAYMENT | INTEREST | PENALTY | COMPENSATION | DAMAGES | LEGAL_EXPENSES | ADVOCATE_FEES | OTHER_COSTS")
    description: str
    claimed_by: Optional[str] = Field(None, alias="claimedBy")
    relevant_date_or_period: Optional[str] = Field(None, alias="relevantDateOrPeriod")
    interest_rate_percent: Optional[float] = Field(None, alias="interestRatePercent")
    interest_basis: Optional[str] = Field(None, alias="interestBasis")
    calculation_explanation: Optional[str] = Field(None, alias="calculationExplanation")
    is_established_debt: bool = Field(False, alias="isEstablishedDebt")
    source: SourceCoordinates
    validation_status: str = Field("SUPPORTED", alias="validationStatus")

    model_config = ConfigDict(populate_by_name=True)


class NoticeLegalReferenceItem(BaseModel):
    reference_id: str = Field(..., alias="referenceId")
    source_wording: str = Field(..., alias="sourceWording")
    act_or_agreement_name: str = Field(..., alias="actOrAgreementName")
    section_or_clause: str = Field(..., alias="sectionOrClause")
    reference_type: str = Field("STATUTE", alias="referenceType", description="STATUTE | CONTRACT_CLAUSE | POLICY_CLAUSE | RULE_REGULATION | OTHER")
    description: Optional[str] = None
    is_historical: bool = Field(False, alias="isHistorical")
    modern_successor: Optional[str] = Field(None, alias="modernSuccessor")
    verification_status: str = Field("VERIFIED", alias="verificationStatus", description="VERIFIED | LEGAL_REFERENCE_NOT_VERIFIED")
    source: SourceCoordinates
    validation_status: str = Field("SUPPORTED", alias="validationStatus")

    model_config = ConfigDict(populate_by_name=True)


class NoticeThreatenedConsequenceItem(BaseModel):
    consequence_id: str = Field(..., alias="consequenceId")
    description: str
    threatened_action_type: str = Field("CIVIL_PROCEEDINGS", alias="threatenedActionType", description="CIVIL_PROCEEDINGS | CRIMINAL_COMPLAINT | CHEQUE_DISHONOUR_PROCEEDINGS | RECOVERY_PROCEEDINGS | CONTRACT_TERMINATION | EVICTION_PROCEEDINGS | DAMAGES_CLAIM | REGULATORY_REPORT | OTHER")
    threatening_party: Optional[str] = Field(None, alias="threateningParty")
    stated_condition: Optional[str] = Field(None, alias="statedCondition")
    relevant_deadline: Optional[str] = Field(None, alias="relevantDeadline")
    is_action_already_initiated: bool = Field(False, alias="isActionAlreadyInitiated")
    source: SourceCoordinates
    validation_status: str = Field("SUPPORTED", alias="validationStatus")

    model_config = ConfigDict(populate_by_name=True)


class NoticeEvidenceItem(BaseModel):
    item_id: str = Field(..., alias="itemId")
    evidence_type: str = Field("DOCUMENT", alias="evidenceType", description="AGREEMENT | INVOICE | RECEIPT | PAYMENT_RECORD | BANK_STATEMENT | CHEQUE | EMAIL | WHATSAPP | LETTER | DELIVERY_RECEIPT | PROPERTY_DOCUMENT | EMPLOYMENT_RECORD | MEDICAL_RECORD | PHOTOGRAPH | OTHER")
    description: str
    status_as_stated: str = Field("MENTIONED", alias="statusAsStated", description="MENTIONED | ATTACHED | ENCLOSED | UNAVAILABLE")
    issuing_party: Optional[str] = Field(None, alias="issuingParty")
    document_date: Optional[str] = Field(None, alias="documentDate")
    is_found_in_upload: bool = Field(True, alias="isFoundInUpload")
    source: SourceCoordinates
    validation_status: str = Field("SUPPORTED", alias="validationStatus")

    model_config = ConfigDict(populate_by_name=True)


class NoticeTimelineEvent(BaseModel):
    event_id: str = Field(..., alias="eventId")
    date_text: Optional[str] = Field(None, alias="dateText")
    normalized_date: Optional[str] = Field(None, alias="normalizedDate")
    time_text: Optional[str] = Field(None, alias="timeText")
    event_description: str = Field(..., alias="eventDescription")
    event_category: str = Field("OTHER", alias="eventCategory", description="AGREEMENT_EXECUTION | TRANSACTION | PAYMENT | ALLEGED_BREACH | PRIOR_COMMUNICATION | REMINDER | DISPUTE | NOTICE_ISSUANCE | NOTICE_DISPATCH | NOTICE_DELIVERY | RESPONSE | THREATENED_NEXT_ACTION | OTHER")
    source: SourceCoordinates
    validation_status: str = Field("SUPPORTED", alias="validationStatus")

    model_config = ConfigDict(populate_by_name=True)


class NoticeReplyDetails(BaseModel):
    reply_sender: Optional[str] = Field(None, alias="replySender")
    original_notice_sender: Optional[str] = Field(None, alias="originalNoticeSender")
    reply_recipient: Optional[str] = Field(None, alias="replyRecipient")
    original_notice_reference: Optional[str] = Field(None, alias="originalNoticeReference")
    reply_date: Optional[str] = Field(None, alias="replyDate")
    claims_acknowledged: List[str] = Field(default_factory=list, alias="claimsAcknowledged")
    claims_denied: List[str] = Field(default_factory=list, alias="claimsDenied")
    claims_disputed: List[str] = Field(default_factory=list, alias="claimsDisputed")
    explanations_provided: List[str] = Field(default_factory=list, alias="explanationsProvided")
    counter_allegations: List[str] = Field(default_factory=list, alias="counterAllegations")
    requested_actions: List[str] = Field(default_factory=list, alias="requestedActions")
    documents_referenced: List[str] = Field(default_factory=list, alias="documentsReferenced")
    threatened_or_proposed_action: Optional[str] = Field(None, alias="threatenedOrProposedAction")
    is_original_notice_available_for_comparison: bool = Field(False, alias="isOriginalNoticeAvailableForComparison")

    model_config = ConfigDict(populate_by_name=True)


class NoticeReplyComparisonItem(BaseModel):
    comparison_id: str = Field(..., alias="comparisonId")
    topic: str
    original_claim_description: str = Field(..., alias="originalClaimDescription")
    original_source: SourceCoordinates = Field(..., alias="originalSource")
    reply_response_type: str = Field("DENIED", alias="replyResponseType", description="ACKNOWLEDGED | DENIED | DISPUTED | UNANSWERED | COUNTER_CLAIM")
    reply_statement: str = Field(..., alias="replyStatement")
    reply_source: Optional[SourceCoordinates] = Field(None, alias="replySource")
    notes: Optional[str] = None

    model_config = ConfigDict(populate_by_name=True)


class NoticeCompletenessItem(BaseModel):
    element: str = Field(..., description="SENDER_DETAILS | RECIPIENT_DETAILS | NOTICE_DATE | SUBJECT_OR_REFERENCE | CLAIM_DESCRIPTION | RELEVANT_EVENTS | AMOUNT_DEMANDED | RESPONSE_DEADLINE | REQUESTED_ACTION | CITED_PROVISIONS | SUPPORTING_DOCUMENTS | SIGNATURE_OR_AUTHORITY | SERVICE_INFORMATION")
    status: str = Field("PRESENT", description="PRESENT | NOT_MENTIONED | UNCLEAR | NOT_APPLICABLE | NOT_EXTRACTED")
    notes: str
    source: Optional[SourceCoordinates] = None

    model_config = ConfigDict(populate_by_name=True)


class NoticePotentialInconsistencyItem(BaseModel):
    issue_id: str = Field(..., alias="issueId")
    issue_type: str = Field("CONTRADICTION", alias="issueType", description="AMOUNT_MISMATCH | DATE_CONFLICT | NAME_CONFLICT | AGREEMENT_NO_CONFLICT | PROPERTY_MISMATCH | DEADLINE_CONFLICT | OTHER")
    first_statement: str = Field(..., alias="firstStatement")
    first_source: SourceCoordinates = Field(..., alias="firstSource")
    second_statement: str = Field(..., alias="secondStatement")
    second_source: SourceCoordinates = Field(..., alias="secondSource")
    explanation: str
    review_priority: str = Field("MEDIUM", alias="reviewPriority", description="HIGH | MEDIUM | LOW")
    validation_status: str = Field("SUPPORTED", alias="validationStatus")

    model_config = ConfigDict(populate_by_name=True)


class LegalNoticeAnalysisResult(BaseModel):
    document_id: str = Field(..., alias="documentId")
    status: str = Field("completed", description="completed | partial | failed")
    generation_mode: str = Field("DETERMINISTIC_FALLBACK", alias="generationMode", description="GEMINI | DETERMINISTIC_FALLBACK")
    model_used: Optional[str] = Field(None, alias="modelUsed")
    fallback_reason: Optional[str] = Field(None, alias="fallbackReason")
    is_live_generated: bool = Field(False, alias="isLiveGenerated")
    gemini_success: bool = Field(False, alias="geminiSuccess")
    notice_identification: NoticeIdentification = Field(..., alias="noticeIdentification")
    parties: List[NoticeParty] = Field(default_factory=list)
    subject_and_background: NoticeSubjectBackground = Field(..., alias="subjectAndBackground")
    claims: List[NoticeClaimItem] = Field(default_factory=list)
    demands: List[NoticeDemandItem] = Field(default_factory=list)
    deadlines: List[NoticeDeadlineItem] = Field(default_factory=list)
    financial_claims: List[NoticeFinancialClaimItem] = Field(default_factory=list, alias="financialClaims")
    legal_references: List[NoticeLegalReferenceItem] = Field(default_factory=list, alias="legalReferences")
    threatened_consequences: List[NoticeThreatenedConsequenceItem] = Field(default_factory=list, alias="threatenedConsequences")
    evidence_and_materials: List[NoticeEvidenceItem] = Field(default_factory=list, alias="evidenceAndMaterials")
    timeline: List[NoticeTimelineEvent] = Field(default_factory=list)
    reply_details: Optional[NoticeReplyDetails] = Field(None, alias="replyDetails")
    reply_comparisons: List[NoticeReplyComparisonItem] = Field(default_factory=list, alias="replyComparisons")
    completeness_analysis: List[NoticeCompletenessItem] = Field(default_factory=list, alias="completenessAnalysis")
    potential_inconsistencies: List[NoticePotentialInconsistencyItem] = Field(default_factory=list, alias="potentialInconsistencies")
    coverage: DocumentCoverage
    disclaimer: str = Field(..., description="Mandatory legal disclaimer")

    model_config = ConfigDict(populate_by_name=True)


class LegalNoticeAnalysisRequest(BaseModel):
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
    original_notice_document: Optional[Dict[str, Any]] = Field(None, alias="originalNoticeDocument")

    model_config = ConfigDict(populate_by_name=True)


class LegalNoticeAnalysisResponse(BaseModel):
    success: bool = True
    document_id: str = Field(..., alias="documentId")
    analysis: LegalNoticeAnalysisResult

    model_config = ConfigDict(populate_by_name=True)
