from pydantic import BaseModel


class RootResponse(BaseModel):
    success: bool = True
    message: str = "NyayaAI AI service is running"


class HealthResponse(BaseModel):
    success: bool = True
    message: str = "AI service is healthy"
    service: str = "python-ai-service"
    status: str = "healthy"
