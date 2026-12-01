# NyayaAI – AI-Powered Indian Legal Intelligence Platform

NyayaAI is an AI-powered Indian Legal Intelligence Platform designed for citizens, law students, and legal professionals. It delivers accessible legal intelligence, case analysis, and document insights through a high-performance modern web architecture.

> **Project Phase:** **Phase 1: Project Setup and Foundation** (Core architecture, service scaffolding, inter-service communication, and health monitoring).

---

## Table of Contents

- [1. Technology Stack](#1-technology-stack)
- [2. Monorepo Structure](#2-monorepo-structure)
- [3. Prerequisites](#3-prerequisites)
- [4. Installation & Setup](#4-installation--setup)
- [5. Environment Configuration](#5-environment-configuration)
- [6. Running the Services](#6-running-the-services)
- [7. MongoDB Configuration](#7-mongodb-configuration)
- [8. API Endpoints & Health Checks](#8-api-endpoints--health-checks)
- [9. Testing & Verification](#9-testing--verification)
- [10. Troubleshooting](#10-troubleshooting)

---

## 1. Technology Stack

### Frontend (`apps/web`)
- **React.js 18** (Vite 6 single-page app)
- **JavaScript** (ESModules)
- **Tailwind CSS v4** (Utility-first styling with `@tailwindcss/vite`)
- **React Router v6** (Client-side routing)
- **Axios** (Configured HTTP client with centralized interceptors)
- **Lucide React** (Clean icons for dashboard & status indicators)

### Main Backend (`apps/server`)
- **Node.js 20+**
- **Express.js 4** (REST API Gateway)
- **Mongoose 8** (MongoDB Object Data Modeling)
- **Security & Utilities**: `helmet`, `cors`, `morgan`, `express-rate-limit`, `dotenv`, `axios`
- **Development**: `nodemon`

### AI Microservice (`apps/ai-service`)
- **Python 3.10+** (Tested on Python 3.14)
- **FastAPI** (High-performance async web framework)
- **Uvicorn** (ASGI production/dev server)
- **Pydantic v2 & Pydantic-Settings** (Strict data validation and config management)
- **python-dotenv** (Environment variable loading)

### Future Additions (Phase 2+)
- Google Gemini API (Legal reasoning & summarization)
- Qdrant Vector Database (Dense embedding indexing)
- RAG Architecture (Retrieval-Augmented Generation for Indian legal statutes and precedents)

---

## 2. Monorepo Structure

```
NyayaAI/
├── apps/
│   ├── web/                     # React + Vite Frontend Application
│   │   ├── src/
│   │   │   ├── assets/          # Static assets (images, icons)
│   │   │   ├── components/      # Reusable UI components
│   │   │   ├── hooks/           # Custom React hooks
│   │   │   ├── pages/           # Application views (HomePage)
│   │   │   ├── services/        # Axios API instance and endpoints
│   │   │   ├── utils/           # Helper utilities
│   │   │   ├── App.jsx          # Route configuration
│   │   │   ├── index.css        # Tailwind CSS imports
│   │   │   └── main.jsx         # React application entrypoint
│   │   ├── .env.example         # Frontend environment template
│   │   ├── index.html           # HTML shell
│   │   ├── package.json         # Web dependencies and scripts
│   │   └── vite.config.js       # Vite + Tailwind configuration
│   │
│   ├── server/                  # Node.js + Express Main Backend
│   │   ├── src/
│   │   │   ├── config/          # MongoDB connection and status logic
│   │   │   ├── controllers/     # Health check & status controllers
│   │   │   ├── middleware/      # Error handler, 404 handler
│   │   │   ├── routes/          # Express route definitions (/api/v1/health)
│   │   │   ├── services/        # Node-to-FastAPI communication bridge
│   │   │   ├── utils/           # Utility helpers
│   │   │   ├── app.js           # Express app setup & middleware stack
│   │   │   └── server.js        # Server listener and graceful shutdown
│   │   ├── .env.example         # Server environment template
│   │   └── package.json         # Server dependencies and scripts
│   │
│   └── ai-service/              # Python + FastAPI AI Microservice
│       ├── app/
│       │   ├── api/
│       │   │   └── routes/      # FastAPI route modules (health.py)
│       │   ├── core/            # Configuration management (config.py)
│       │   ├── schemas/         # Pydantic request/response schemas
│       │   ├── services/        # AI orchestration logic (future modules)
│       │   └── main.py          # FastAPI application factory & lifespan
│       ├── .env.example         # AI service environment template
│       └── requirements.txt     # Python package requirements
│
├── docs/
│   └── architecture.md          # Architectural blueprints and topology
│
├── .gitignore                   # Monorepo git ignore rules
├── package.json                 # Root convenience scripts and workspaces
└── README.md                    # Project documentation
```

---

## 3. Prerequisites

Before running the project, ensure you have the following installed on your machine:

1. **Node.js**: `v20.x` or later (tested on `v24.15.0`)
2. **npm**: `v10.x` or later (tested on `v11.14.1`)
3. **Python**: `v3.10` or later (tested on `v3.14.5`)
4. **Git**: Installed and on system `PATH`
5. *(Optional)* **MongoDB**: Local MongoDB instance (`mongodb://localhost:27017/nyaya_ai`) or a free MongoDB Atlas connection URI. If omitted, the server will start gracefully and report the database as disconnected.

---

## 4. Installation & Setup

### Step 1: Clone or Navigate to the Workspace
```powershell
cd d:\NyayaAI
```

### Step 2: Install Node.js Dependencies
Run the following from the root directory to install all dependencies across the monorepo:
```powershell
npm install
npm --prefix apps/server install
npm --prefix apps/web install
```

### Step 3: Setup Python Virtual Environment
Create a dedicated virtual environment inside `apps/ai-service` and install requirements:
```powershell
# Navigate to AI service
cd apps\ai-service

# Create virtual environment
python -m venv .venv

# Activate and install dependencies (Windows PowerShell)
.\.venv\Scripts\pip.exe install -r requirements.txt

# Return to root directory
cd ..\..
```

---

## 5. Environment Configuration

Copy each `.env.example` file to `.env` in its respective directory:

### 1. Web Frontend (`apps/web/.env`)
```bash
cp apps/web/.env.example apps/web/.env
```
Default content:
```env
VITE_API_URL=http://localhost:5000/api/v1
```

### 2. Main Backend (`apps/server/.env`)
```bash
cp apps/server/.env.example apps/server/.env
```
Default content:
```env
PORT=5000
NODE_ENV=development
MONGODB_URI=
FRONTEND_URL=http://localhost:5173
AI_SERVICE_URL=http://localhost:8000
AI_SERVICE_SECRET=nyaya-ai-local-dev-secret
```

### 3. Python AI Service (`apps/ai-service/.env`)
```bash
cp apps/ai-service/.env.example apps/ai-service/.env
```
Default content:
```env
APP_ENV=development
PORT=8000
AI_SERVICE_SECRET=nyaya-ai-local-dev-secret
```

---

## 6. Running the Services

You can start the applications individually or together using root scripts.

### Option A: Start Frontend & Node Backend Together
From the root directory:
```powershell
npm run dev
```
*(Starts React Frontend on port 5173, Express Backend on port 5000, and FastAPI AI Service on port 8000 concurrently).*

---

### Option B: Start Individual Services in Separate Terminals (Recommended for Development)

#### Terminal 1 – Python AI Service (Port 8000)
```powershell
# From project root using root script:
npm run dev:ai

# Or directly using Python venv:
apps\ai-service\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir apps\ai-service --reload --port 8000
```

#### Terminal 2 – Node.js Express Backend (Port 5000)
```powershell
# From project root:
npm run dev:server

# Or inside apps/server:
cd apps/server
npm run dev
```

#### Terminal 3 – React Web Frontend (Port 5173)
```powershell
# From project root:
npm run dev:web

# Or inside apps/web:
cd apps/web
npm run dev
```

---

### Option C: Start All Three Services Simultaneously
From the root directory:
```powershell
npm run dev:all
```

---

## 7. MongoDB Configuration

The application is built with **graceful fault tolerance**:
- If `MONGODB_URI` is left blank, the Node.js server still starts cleanly and reports that the database is disconnected.
- To connect a database, set `MONGODB_URI` in `apps/server/.env`:

### Local MongoDB:
```env
MONGODB_URI=mongodb://127.0.0.1:27017/nyaya_ai
```

### MongoDB Atlas Cloud:
```env
MONGODB_URI=mongodb+srv://<username>:<password>@cluster0.mongodb.net/nyaya_ai?retryWrites=true&w=majority
```

Verify connection status anytime by visiting:
```
http://localhost:5000/api/v1/health/database
```

---

## 8. API Endpoints & Health Checks

| Method | Service | Endpoint | Purpose | Expected Response |
|---|---|---|---|---|
| `GET` | FastAPI (8000) | `/` | Root greeting | `{"success": true, "message": "NyayaAI AI service is running"}` |
| `GET` | FastAPI (8000) | `/api/v1/health` | AI Engine health | `{"success": true, "service": "python-ai-service", "status": "healthy"}` |
| `GET` | Express (5000) | `/` | API gateway root info | Metadata & endpoint dictionary |
| `GET` | Express (5000) | `/api/v1/health` | Node server health | `{"success": true, "service": "node-server", "status": "healthy"}` |
| `GET` | Express (5000) | `/api/v1/health/database` | MongoDB connection check | Real-time database connection state |
| `GET` | Express (5000) | `/api/v1/health/ai` | Node-to-FastAPI bridge | Status of Python AI service checked via Node |
| `GET` | Vite (5173) | `/` | Interactive Web Dashboard | React UI displaying real-time telemetry |

---

## 9. Testing & Verification

Once all three services are running:

1. **Verify Web Frontend**: Open [http://localhost:5173](http://localhost:5173) in your browser.
   - The dashboard will display all 4 service cards (Frontend, Node Backend, MongoDB, Python AI).
   - Click "Refresh Status" to re-poll live health diagnostics.
2. **Verify Node.js Health**:
   ```powershell
   curl http://localhost:5000/api/v1/health
   ```
3. **Verify Node-to-AI Inter-Service Communication**:
   ```powershell
   curl http://localhost:5000/api/v1/health/ai
   ```
4. **Verify Direct Python FastAPI Health**:
   ```powershell
   curl http://localhost:8000/api/v1/health
   ```
5. **Verify Database Health**:
   ```powershell
   curl http://localhost:5000/api/v1/health/database
   ```

---

## 10. Troubleshooting

### 1. `EADDRINUSE` (Port already in use)
- Port 5000: Node.js server. Check running processes: `Get-Process -Id (Get-NetTCPConnection -LocalPort 5000).OwningProcess` and kill if needed.
- Port 8000: Python FastAPI. Check: `Get-Process -Id (Get-NetTCPConnection -LocalPort 8000).OwningProcess`.
- Port 5173: Vite Frontend. Vite will automatically prompt or switch to 5174 if 5173 is occupied.

### 2. Node Backend shows AI Service "Unavailable"
- Ensure FastAPI is running on `http://localhost:8000`.
- Verify `AI_SERVICE_URL=http://localhost:8000` is in `apps/server/.env`.
- Check if `AI_SERVICE_SECRET` in `apps/server/.env` matches `apps/ai-service/.env`.

### 3. MongoDB reports Disconnected
- This is normal if `MONGODB_URI` is blank.
- The Node server runs without crashing.
- To connect, supply a valid connection string in `apps/server/.env` and restart the backend.

### 4. PowerShell Execution Policy Restriction
- If running `activate.ps1` gives a script execution restriction, run Python directly via the venv executable:
  ```powershell
  apps\ai-service\.venv\Scripts\python.exe
  ```
  This bypasses execution policy restrictions completely.
#   N y a y a A i  
 