# RADAR AI — Market Research & Product Opportunity Intelligence

RADAR AI is an AI-powered market research and product opportunity intelligence platform designed for aspiring entrepreneurs, startup founders, small business owners, and market researchers.

## Architecture

```text
Next.js -> FastAPI -> Research Orchestrator -> Scrapingdog -> MongoDB -> LLM
```

- **Frontend (`frontend/`)**: Next.js (App Router), React, Tailwind CSS, and pure SVG data visualizations.
- **Backend (`backend/`)**: Python, FastAPI, modular Research Orchestrator, normalization & metrics engine, explainable Opportunity Scoring Engine, and grounded LLM report synthesis.
- **Database**: MongoDB (`research_jobs`, `opportunities`, `reports` collections).

## Key API Endpoints

- `GET /health` — API and MongoDB health status
- `POST /api/v1/research` — Create and schedule a background research investigation
- `GET /api/v1/research/{research_id}` — Poll research job status and step progress
- `GET /api/v1/research/{research_id}/results` — Retrieve collected, normalized, metric, and scoring data
- `GET /api/v1/opportunities` — List persisted opportunities
- `GET /api/v1/opportunities/{opportunity_id}` — Retrieve single opportunity breakdown
- `GET /api/v1/reports/{report_id}` — Retrieve structured 8-section AI research report
- `GET /api/v1/history` — List past and active research investigations

## Running Locally

### 1. Prerequisites

- Node.js 18+ and npm
- Python 3.11+
- MongoDB (local instance or MongoDB Atlas URI)

### 2. Backend (FastAPI + MongoDB + LLM)

```powershell
cd backend
.\.venv\Scripts\Activate.ps1
copy .env.example .env
# Optional: set LLM_PROVIDER ("openai" or "gemini"), LLM_API_KEY, LLM_MODEL,
# and SCRAPINGDOG_API_KEY in backend\.env
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Verify the health endpoint at `http://localhost:8000/health`.

### 3. Frontend (Next.js)

```powershell
cd frontend
npm install
copy .env.example .env.local
npm run dev
```

Open `http://localhost:3000` in your browser.
