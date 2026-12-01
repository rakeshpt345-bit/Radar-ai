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

## Running Live
## Have to connect backend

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
# Optional: set NEXT_PUBLIC_GOOGLE_MAPS_API_KEY in frontend\.env.local
# (restrict by HTTP referrer & Maps JavaScript / Geocoding APIs in Google Cloud Console)
npm run dev
```

Open `http://localhost:3000` in your browser.

## Deploying on Vercel + MongoDB Atlas

### 1. Create a MongoDB Atlas Cluster
1. Create a free M0 cluster on MongoDB Atlas and add a database user (username + password).
2. Under **Network Access**, allow access from Anywhere (`0.0.0.0/0`) so Vercel's dynamic serverless IPs can connect.
3. Copy the Python driver connection string (`mongodb+srv://<username>:<password>@<cluster>.mongodb.net/?retryWrites=true&w=majority&appName=radar-ai`).

### 2. Deploy Backend (`Root Directory: backend`)
1. Import this GitHub repository in Vercel and set **Root Directory** to `backend`.
2. Vercel uses `backend/vercel.json`, `backend/api/index.py`, and `backend/requirements.txt` (`pymongo[srv]` + `certifi`).
3. Add the following Environment Variables in Vercel:
   - `APP_ENV=production`
   - `MONGODB_URI=mongodb+srv://...` *(your Atlas URI)*
   - `MONGODB_DB_NAME=radar_ai`
   - `JWT_SECRET_KEY=<long-random-secret>`
   - `SCRAPINGDOG_API_KEY=<your-scrapingdog-key>`
   - `LLM_PROVIDER=openai` *(or `gemini`)*, `LLM_API_KEY=<your-key>`
   - `CORS_ORIGINS=https://<your-frontend-domain>.vercel.app`
4. Deploy and verify `https://<your-backend>.vercel.app/health` shows `"status": "connected"` and `"deployment": "atlas"`.
   *(Note: On Vercel Serverless, `VERCEL=1` runs research pipelines synchronously in `POST /api/v1/research`; set function max duration in Vercel Pro or keep fast timeout bounds.)*

### 3. Deploy Frontend (`Root Directory: frontend`)
1. Import the same GitHub repository as a second Vercel project and set **Root Directory** to `frontend`.
2. Add Environment Variable:
   - `NEXT_PUBLIC_API_BASE_URL=https://<your-backend>.vercel.app`
3. Deploy and open your live frontend URL.
