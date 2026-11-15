from typing import Optional, Dict, Any, List
from pydantic import BaseModel, Field, ConfigDict


class DocumentExtractRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    document_id: str = Field(..., alias="documentId", description="Target document unique ID")
    file_name: str = Field(..., alias="fileName", description="Original filename with extension")
    mime_type: Optional[str] = Field(None, alias="mimeType", description="Declared MIME type")
    content_base64: str = Field(..., alias="contentBase64", description="Base64 encoded binary file bytes")
    options: Optional[Dict[str, Any]] = Field(default_factory=dict, description="Extraction options")


class ErrorDetail(BaseModel):
    code: str
    message: str


class DocumentExtractionData(BaseModel):
    format: str
    fileName: Optional[str] = None
    encoding: Optional[str] = None
    pageCount: int = 0
    pagesProcessed: int = 0
    paragraphCount: int = 0
    tableCount: int = 0
    extractedTextLength: int = 0
    documentType: str = "TEXT_BASED"
    ocrStatus: str = "NOT_REQUIRED"
    processedAt: Optional[str] = None
    processingDurationMs: int = 0
    pages: Optional[List[Dict[str, Any]]] = None
    paragraphs: Optional[List[Dict[str, Any]]] = None
    tables: Optional[List[Dict[str, Any]]] = None
    segments: Optional[List[Dict[str, Any]]] = None
    segmentCount: Optional[int] = 0
    errorCode: Optional[str] = None
    errorMessage: Optional[str] = None


class DocumentExtractResponse(BaseModel):
    success: bool
    documentId: str
    status: str
    error: Optional[ErrorDetail] = None
    extraction: DocumentExtractionData


class OCRStatusResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    available: bool
    status: str
    ocrStatus: Optional[str] = None
    engine: Optional[str] = None
    binary_path: Optional[str] = None
    pytesseract_installed: bool
    supported_languages: List[str] = []
    message: str

    def __init__(self, **data):
        if "ocrStatus" not in data and "status" in data:
            data["ocrStatus"] = data["status"]
        super().__init__(**data)
