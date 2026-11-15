from typing import Optional, Dict, Any, List
from pydantic import BaseModel, Field, ConfigDict


class FieldProvenance(BaseModel):
    page_number: Optional[int] = Field(None, alias="pageNumber", description="1-indexed source page number")
    paragraph_index: Optional[int] = Field(None, alias="paragraphIndex", description="0-indexed source paragraph counter")
    evidence: Optional[str] = Field(None, description="Verbatim text excerpt containing the extracted value")

    model_config = ConfigDict(populate_by_name=True)


class MetadataFieldItem(BaseModel):
    value: Any = Field(..., description="Extracted normalized or raw value")
    confidence: float = Field(..., ge=0.0, le=1.0, description="Extraction confidence score")
    source: Optional[FieldProvenance] = Field(None, description="Source provenance reference")
    extraction_method: str = Field("RULE_BASED", alias="extractionMethod", description="Extraction mechanism")

    model_config = ConfigDict(populate_by_name=True)


class ClassificationAlternative(BaseModel):
    document_type: str = Field(..., alias="documentType")
    document_category: str = Field(..., alias="documentCategory")
    confidence: float = Field(..., ge=0.0, le=1.0)

    model_config = ConfigDict(populate_by_name=True)


class ClassificationResult(BaseModel):
    document_type: str = Field(..., alias="documentType", description="Specific legal document type")
    document_category: str = Field(..., alias="documentCategory", description="Broad legal category")
    subcategory: Optional[str] = Field(None, description="Granular subcategory")
    confidence: float = Field(..., ge=0.0, le=1.0, description="Overall classification confidence")
    classification_method: str = Field("RULE_BASED", alias="classificationMethod")
    alternative_types: List[ClassificationAlternative] = Field(default_factory=list, alias="alternativeTypes")
    reasoning: List[str] = Field(default_factory=list, description="Verifiable indicator explanations")
    status: str = Field("CLASSIFIED", description="CLASSIFIED | NEEDS_REVIEW | UNKNOWN")

    model_config = ConfigDict(populate_by_name=True)


class LegalReferenceItem(BaseModel):
    reference_text: str = Field(..., alias="referenceText", description="Verbatim reference string")
    act_name: str = Field(..., alias="actName", description="Canonical statutory Act name")
    act_short_code: Optional[str] = Field(None, alias="actShortCode", description="e.g. BNS, IPC, BNSS, CrPC, NI_ACT")
    section_number: Optional[str] = Field(None, alias="sectionNumber", description="Identified section or article number")
    sub_section: Optional[str] = Field(None, alias="subSection", description="Identified subsection or clause")
    is_historical: bool = Field(False, alias="isHistorical", description="True for colonial/pre-2023 statutes")
    page_number: Optional[int] = Field(None, alias="pageNumber")
    paragraph_index: Optional[int] = Field(None, alias="paragraphIndex")
    confidence: float = Field(0.95, ge=0.0, le=1.0)

    model_config = ConfigDict(populate_by_name=True)


class DocumentIntelligenceRequest(BaseModel):
    document_id: str = Field(..., alias="documentId", description="Target document unique ID")
    file_name: str = Field(..., alias="fileName", description="Original filename with extension")
    format: str = Field(..., description="PDF, DOCX, TXT")
    pages: Optional[List[Dict[str, Any]]] = Field(default_factory=list, description="Extracted pages from Step 4")
    paragraphs: Optional[List[Dict[str, Any]]] = Field(default_factory=list, description="Extracted paragraphs from Step 4")
    tables: Optional[List[Dict[str, Any]]] = Field(default_factory=list, description="Extracted tables from Step 4")
    options: Optional[Dict[str, Any]] = Field(default_factory=dict, description="Classification & extraction options")

    model_config = ConfigDict(populate_by_name=True)


class DocumentIntelligenceResponse(BaseModel):
    success: bool
    document_id: str = Field(..., alias="documentId")
    classification: ClassificationResult
    common_metadata: Dict[str, Any] = Field(default_factory=dict, alias="commonMetadata")
    category_metadata: Dict[str, Any] = Field(default_factory=dict, alias="categoryMetadata")
    legal_references: List[LegalReferenceItem] = Field(default_factory=list, alias="legalReferences")
    processed_at: Optional[str] = Field(None, alias="processedAt")
    processing_duration_ms: int = Field(0, alias="processingDurationMs")

    model_config = ConfigDict(populate_by_name=True)
