# Nyaya AI — Setup and Installation Guide

> **Supported Environment:** Windows (PowerShell), Node.js v20+, Python 3.10+, MongoDB v7+, Qdrant v1.9+  
> **Note on Credentials:** Copy variables from `.env.example` templates only; never commit real `.env` secrets to Git.

---

## 1. Prerequisites

| Dependency | Version | Purpose |
|---|---|---|
| **Node.js & npm** | Node `v20+` | Workspace monorepo (`apps/web`, `apps/server`) |
| **Python** | `3.10+` (venv recommended) | FastAPI intelligence microservice (`apps/ai-service`) |
| **MongoDB** | `v7+` (local `127.0.0.1:27017` or Atlas) | Primary `nyaya_ai` database |
| **Qdrant** | `v1.9+` (local `127.0.0.1:6333` or Docker) | Hybrid vector similarity search engine |
| **Optional OCR Binaries** | Tesseract OCR (`pytesseract`) / `rapidocr-onnxruntime` | Fallback OCR for scanned/image-based legal PDFs |

---

## 2. Clone & Install Dependencies

```powershell
# 1. Install Node workspace dependencies (root, apps/web, apps/server)
npm install

# 2. Create Python virtual environment for apps/ai-service
python -m venv apps\ai-service\.venv

# 3. Install Python dependencies inside venv (avoids Windows ExecutionPolicy issues)
apps\ai-service\.venv\Scripts\python.exe -m pip install -r apps\ai-service\requirements.txt
```

---

## 3. Environment Configuration (`.env.example` Placeholders)

### 3.1 Frontend (`apps/web/.env`)
```env
VITE_API_URL=http://localhost:5000/api/v1
```

### 3.2 Node.js Backend (`apps/server/.env`)
Copy from [apps/server/.env.example](../../apps/server/.env.example):
```env
PORT=5000
NODE_ENV=development
MONGODB_URI=mongodb://localhost:27017/nyaya_ai
FRONTEND_URL=http://localhost:5173
AI_SERVICE_URL=http://localhost:8000
AI_SERVICE_SECRET=<matching-internal-secret>
VOICE_SESSION_SECRET=<matching-voice-hmac-secret>
JWT_SECRET=<random-min-32-char-secret>
JWT_EXPIRES_IN=15m
REFRESH_TOKEN_EXPIRES_DAYS=30
COOKIE_SECRET=<random-min-32-char-secret>
STORAGE_PROVIDER=local
STORAGE_BUCKET=nyaya-ai-private-storage
```

### 3.3 Python AI Microservice (`apps/ai-service/.env`)
Copy from [apps/ai-service/.env.example](../../apps/ai-service/.env.example):
```env
APP_ENV=development
PORT=8000
AI_SERVICE_SECRET=<matching-internal-secret>
VOICE_SESSION_SECRET=<matching-voice-hmac-secret>

# NVIDIA NIM Provider Configuration
NVIDIA_API_KEY=<your-nvidia-api-key>
NVIDIA_BASE_URL=https://integrate.api.nvidia.com/v1
NVIDIA_CHAT_MODEL=nvidia/nemotron-3.5-bolt-e4b
NVIDIA_EMBEDDING_MODEL=nvidia/nemotron-3.5-embed-1b
NVIDIA_RERANK_MODEL=nvidia/nemotron-3.5-rerank-8b
NVIDIA_PARSE_MODEL=nvidia/nemotron-3.5-parse
NVIDIA_EMBEDDING_DIMENSION=2048

# Voice Configuration
VOICE_ENGINE_MODE=auto
GEMINI_API_KEY=
GEMINI_LIVE_MODEL=gemini-2.5-flash-native-audio-preview-12-2025

# Qdrant Vector DB
QDRANT_HOST=localhost
QDRANT_PORT=6333
QDRANT_URL=http://localhost:6333
```

---

## 4. Starting Databases & Services

### 4.1 Start Qdrant & Verify MongoDB
Ensure MongoDB (`27017`) and Qdrant (`6333`) are running locally (e.g., Qdrant binary or Docker container mapped to `6333:6333`).

### 4.2 Run All Nyaya AI Application Services
From repository root (`d:\NyayaAI`):
```powershell
# Start Frontend (5173), Node API Gateway (5000), and Python AI Service (8000) together
npm run dev:all
```

Or start each service individually in separate terminals:
```powershell
# Terminal 1 - AI Service (Port 8000)
npm run dev:ai

# Terminal 2 - Node.js API Gateway (Port 5000)
npm run dev:server

# Terminal 3 - React Vite Web App (Port 5173)
npm run dev:web
```

---

## 5. Verification & Automated Tests

```powershell
# Check Health Endpoints
curl http://localhost:5000/api/v1/health
curl http://localhost:5000/api/v1/health/database
curl http://localhost:5000/api/v1/health/ai

# Run Node.js Backend Unit & Integration Tests (25 test files)
npm test --workspace=apps/server

# Run Python FastAPI Unit & Service Tests (32 test files)
apps\ai-service\.venv\Scripts\python.exe -m pytest apps\ai-service\tests
```
