from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from app.api.routes import health, ingestion, chat, judgments, situation_research, document_processing, document_intelligence, document_summary, fir_analysis, legal_notice_analysis, contract_analysis, document_rag, document_comparison, case_intelligence, voice
from app.core.config import settings
from app.core.legal_corpus import reset_active_corpus, set_active_corpus
from app.schemas.health import RootResponse


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Lifecycle events for FastAPI application."""
    import asyncio
    from app.services.voice.local_stt import default_local_stt

    print("===============================================")
    print(f"NyayaAI Python FastAPI AI Service")
    print(f"Environment: {settings.APP_ENV}")
    print(f"Listening on: http://{settings.HOST}:{settings.PORT}")
    print(f"Health check: http://localhost:{settings.PORT}/api/v1/health")
    print("===============================================")

    warmup_task = None
    if default_local_stt.is_available:
        warmup_task = asyncio.create_task(asyncio.to_thread(default_local_stt._ensure_model))

    yield

    if warmup_task and not warmup_task.done():
        warmup_task.cancel()
    print("NyayaAI AI Service shutting down.")


app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    description="NyayaAI AI Engine - Fast, scalable Python intelligence layer for legal workflows",
    lifespan=lifespan,
)

# CORS Middleware - configure for allowed internal and frontend clients
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5000",
        "http://127.0.0.1:5000",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def bind_legal_corpus_context(request: Request, call_next):
    raw_corpus = request.headers.get("X-Legal-Corpus")
    try:
        token = set_active_corpus(raw_corpus)
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"success": False, "detail": str(exc)})
    try:
        return await call_next(request)
    finally:
        reset_active_corpus(token)

# Root endpoint
@app.get("/", response_model=RootResponse, tags=["Root"])
def root():
    return RootResponse(
        success=True,
        message="NyayaAI AI service is running",
    )


# Mount API routers (both under /api/v1 prefix and root internal aliases)
app.include_router(health.router, prefix="/api/v1")
app.include_router(ingestion.router, prefix="/api/v1")
app.include_router(chat.router, prefix="/api/v1")
app.include_router(chat.router)
app.include_router(judgments.router, prefix="/api/v1")
app.include_router(judgments.router)
app.include_router(situation_research.router, prefix="/api/v1")
app.include_router(document_processing.router, prefix="/api/v1")
app.include_router(document_processing.router)
app.include_router(document_intelligence.router, prefix="/api/v1")
app.include_router(document_intelligence.router)
app.include_router(document_summary.router, prefix="/api/v1")
app.include_router(document_summary.router)
app.include_router(fir_analysis.router, prefix="/api/v1")
app.include_router(fir_analysis.router)
app.include_router(legal_notice_analysis.router, prefix="/api/v1")
app.include_router(legal_notice_analysis.router)
app.include_router(contract_analysis.router, prefix="/api/v1")
app.include_router(contract_analysis.router)
app.include_router(document_rag.router, prefix="/api/v1")
app.include_router(document_rag.router)
app.include_router(document_comparison.router, prefix="/api/v1")
app.include_router(document_comparison.router)
app.include_router(case_intelligence.router, prefix="/api/v1")
app.include_router(case_intelligence.router)
app.include_router(voice.router, prefix="/api/v1")
app.include_router(voice.router)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "app.main:app",
        host=settings.HOST,
        port=settings.PORT,
        reload=settings.APP_ENV == "development",
    )
