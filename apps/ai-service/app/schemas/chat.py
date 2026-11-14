from typing import List, Optional, Dict, Any
from pydantic import BaseModel, Field


class ChatMessageItem(BaseModel):
    sender: str = Field(..., description="Message author: user, assistant, or system")
    content: str = Field(..., description="Text content of the message")


class ChatGenerateRequest(BaseModel):
    userId: str = Field(..., description="Authenticated user ID")
    caseId: Optional[str] = Field(None, description="Optional linked Case ID")
    userMessage: str = Field(..., description="User prompt or legal query")
    history: Optional[List[ChatMessageItem]] = Field(default_factory=list, description="Recent conversation turns")


class RelevantSection(BaseModel):
    act: str
    section: str
    description: str


class CitationItem(BaseModel):
    title: str
    court: Optional[str] = None
    citation: Optional[str] = None
    summary: Optional[str] = None


class SourceUsedItem(BaseModel):
    chunkId: str
    actName: str
    actShortCode: str
    sectionNumber: str
    sectionHeading: Optional[str] = None
    sourceFile: str
    pageNumber: Optional[int] = None
    relevanceScore: float
    isVerified: bool = True


class ChatGenerateResponse(BaseModel):
    content: str
    keyPoints: List[str] = Field(default_factory=list)
    relevantSections: List[RelevantSection] = Field(default_factory=list)
    citations: List[CitationItem] = Field(default_factory=list)
    disclaimer: str = "NyayaAI provides legal intelligence and research assistance, not formal legal counsel."
    tokenUsage: int = 0
    sourcesUsed: List[SourceUsedItem] = Field(default_factory=list)
    confidenceScore: float = 1.0


class LegalSearchRequest(BaseModel):
    query: str
    actShortCode: Optional[str] = None
    sectionNumber: Optional[str] = None
    caseId: Optional[str] = None
    userId: Optional[str] = None
    limit: int = 5
    scoreThreshold: float = 0.35


class LegalSearchResultItem(BaseModel):
    chunk_id: str
    act_name: str
    act_short_code: str
    section_number: str
    section_heading: Optional[str] = None
    chunk_text: str
    page_number: Optional[int] = None
    source_file: str
    score: float
    retrieval_type: str
    cross_mapped_provision: Optional[Dict[str, Any]] = None
