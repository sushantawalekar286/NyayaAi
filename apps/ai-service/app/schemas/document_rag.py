from typing import List, Optional, Dict, Any
from pydantic import BaseModel, Field


class DocumentSegmentInput(BaseModel):
    segmentIndex: int = 0
    pageNumber: int = 1
    startParagraph: Optional[int] = 0
    endParagraph: Optional[int] = 0
    charCount: Optional[int] = 0
    text: str


class DocumentIndexRequest(BaseModel):
    documentId: str
    ownerUserId: str
    caseId: Optional[str] = None
    fileName: str
    documentCategory: Optional[str] = "OTHER"
    segments: List[DocumentSegmentInput]


class DocumentIndexResponse(BaseModel):
    success: bool
    documentId: str
    indexedChunks: int
    collectionName: str = "case_document_chunks"
    status: str = "completed"
    message: str = "Document successfully indexed for semantic RAG"
    error: Optional[str] = None


class DocumentCitation(BaseModel):
    documentId: str
    documentTitle: str
    pageNumber: int
    paragraphIndex: Optional[int] = None
    segmentId: Optional[str] = None
    clauseNumber: Optional[str] = None
    excerpt: str
    validationStatus: str = "SUPPORTED"  # SUPPORTED, PARTIALLY_SUPPORTED, NOT_FOUND, UNABLE_TO_DETERMINE


class DocumentChatHistoryItem(BaseModel):
    role: str  # 'user' | 'assistant'
    content: str


class DocumentChatGenerateRequest(BaseModel):
    question: str
    ownerUserId: str
    caseId: Optional[str] = None
    selectedDocumentIds: List[str]
    history: Optional[List[DocumentChatHistoryItem]] = []
    documents: Optional[List[Dict[str, Any]]] = []
    options: Optional[Dict[str, Any]] = {}


class DocumentChatGenerateResponse(BaseModel):
    success: bool
    answer: str
    citations: List[DocumentCitation] = []
    groundingStatus: str = "SUPPORTED"  # SUPPORTED, PARTIALLY_SUPPORTED, NOT_FOUND, UNABLE_TO_DETERMINE
    generationMode: str = "GEMINI"  # GEMINI, DETERMINISTIC_FALLBACK, LEXICAL_FALLBACK, NO_ANSWER
    modelUsed: Optional[str] = None
    retrievalMetadata: Dict[str, Any] = {}
    disclaimer: str
