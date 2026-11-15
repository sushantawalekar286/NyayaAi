from typing import Optional, List, Dict, Any
from pydantic import BaseModel, Field


class JudgmentSearchRequest(BaseModel):
    query: str = Field(..., min_length=2, description="Semantic or lexical search query")
    court: Optional[str] = Field(None, description="Exact court name filter")
    classification: Optional[str] = Field(None, description="Precedent classification filter")
    limit: int = Field(10, ge=1, le=50, description="Max results to retrieve")


class JudgmentSearchResponse(BaseModel):
    success: bool
    retrievalMode: str
    embeddingModel: Optional[str] = None
    statusMessage: Optional[str] = None
    results: List[Dict[str, Any]] = []
    count: int = 0


class PrecedentFinderRequest(BaseModel):
    legalIssue: str = Field(..., min_length=3, description="Legal question or issue description")
    courtFilter: Optional[str] = Field(None, description="Court filter")
    statuteFilter: Optional[str] = Field(None, description="Statutory Act filter")
    maxResults: int = Field(5, ge=1, le=20, description="Maximum precedents to return")


class PrecedentFinderResponse(BaseModel):
    success: bool
    legalIssue: str
    retrievalMode: str
    totalPrecedentsFound: int
    precedents: List[Dict[str, Any]] = []
