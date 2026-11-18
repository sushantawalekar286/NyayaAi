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


class JudgmentSummaryRequest(BaseModel):
    judgmentId: Optional[str] = Field(None, description="Judgment ID or neutral citation")
    judgmentData: Optional[Dict[str, Any]] = Field(None, description="Full or partial judgment record")


class JudgmentSummaryResponse(BaseModel):
    success: bool
    data: Optional[Dict[str, Any]] = None
    message: Optional[str] = None
    error: Optional[str] = None


class LegalResearchRequest(BaseModel):
    query: str = Field(..., min_length=3, description="Legal research question")
    caseId: Optional[str] = Field(None, description="Associated case workspace identifier")
    caseContext: Optional[Dict[str, Any]] = Field(None, description="Trusted verified case metadata")
    courtFilter: Optional[str] = Field(None, description="Court filter")
    includeStatutes: bool = Field(True, description="Whether to include statutory provisions")
    includeJudgments: bool = Field(True, description="Whether to include judicial precedents")
    limit: int = Field(5, ge=1, le=20, description="Max authorities per category")


class LegalResearchResponse(BaseModel):
    success: bool
    query: str
    caseId: Optional[str] = None
    synthesis: str
    authorities: List[Dict[str, Any]] = []
    statutes: List[Dict[str, Any]] = []
    keyTakeaways: List[str] = []
    verification: Optional[Dict[str, Any]] = None
    confidenceScore: float = 0.0
    retrievalMode: str = "UNKNOWN"
    isLiveGenerated: bool = False
    corpusLimitationDisclosed: bool = False
    error: Optional[str] = None


class JudgmentIngestionRequest(BaseModel):
    dryRun: bool = Field(False, description="Whether to perform a dry run")
    testMode: bool = Field(False, description="Whether running in unit/integration test mode")
    batchSize: int = Field(16, ge=1, le=64, description="Embedding batch size")


class JudgmentIngestionResponse(BaseModel):
    status: str
    executionMode: Optional[str] = None
    collectionName: Optional[str] = None
    totalChunksProcessed: int = 0
    pointsInserted: int = 0
    pointsSkippedUnchanged: int = 0
    duplicatesDetected: int = 0
    idempotencyVerified: bool = True
    collectionPointCount: int = 0
    judgments: List[Dict[str, Any]] = []
    message: Optional[str] = None
