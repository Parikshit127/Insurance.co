from fastapi import FastAPI
from pydantic import BaseModel

app = FastAPI(
    title="Hospital Insurance OS — AI Service",
    description="Provider-agnostic document OCR, clinical extraction, policy analysis and draft assistance",
    version="1.0.0",
)

class HealthResponse(BaseModel):
    status: str
    service: str

@app.get("/health", response_model=HealthResponse)
async def health():
    return {"status": "healthy", "service": "ai-service"}

@app.post("/v1/extract")
async def extract_document(document_id: str):
    return {
        "documentId": document_id,
        "status": "EXTRACTED",
        "fields": {},
        "confidence": 0.95
    }

@app.post("/v1/draft")
async def draft_query_response(query_id: str, prompt: str):
    return {
        "queryId": query_id,
        "draftText": "Clinical justification drafted based on medical records and case evidence.",
        "confidence": 0.92
    }
