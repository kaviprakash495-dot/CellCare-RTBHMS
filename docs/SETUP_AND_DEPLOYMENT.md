# CellCare Setup & Production Deployment Guide

## 1. Local Development Setup

### Backend (FastAPI + PostgreSQL)
```bash
cd /Users/kaviprakashmayilsamy/Desktop/RTBHMS
source .venv/bin/activate
cp .env.example .env   # Configure DATABASE_URL for your local PostgreSQL instance
python -m src.database.init_db
uvicorn src.main:app --reload --host 127.0.0.1 --port 8000
```

### Frontend (React + Vite)
```bash
cd /Users/kaviprakashmayilsamy/Desktop/RTBHMS/frontend/web
npm install
npm run dev
```

### Retraining ML Models (Optional — artifacts already saved in `models/`)
```bash
python -m src.ml.preprocess_cs2
python -m src.ml.train_models
```

## 2. Production Configuration Checklist (Phase E)

Set these environment variables in your production secrets manager (never commit `.env`):

| Variable | Recommended Production Value |
|---|---|
| `APP_ENV` | `production` |
| `DEBUG` | `False` |
| `SQL_ECHO` | `false` |
| `DATABASE_URL` | Managed PostgreSQL TLS connection string |
| `CORS_ORIGINS` | Exact HTTPS frontend origin (e.g. `https://cellcare.vercel.app`) |
| `RATE_LIMIT_AUTH_PER_MIN` | `30` |
| `RATE_LIMIT_API_PER_MIN` | `300` |
| `VITE_API_URL` | `https://<api-domain>/api/v1/battery-health/1` |

When `APP_ENV=production` and `DEBUG=False`, FastAPI automatically disables `/docs`, `/redoc`, and `/openapi.json`, enables `Strict-Transport-Security`, restricts CORS methods/headers, disables SQL query echoing, and stores SHA-256 hashed session tokens.

## 3. Recommended Cloud Hosting Architecture (Phase F)

1. **React Frontend Hosting — Vercel (Recommended) or Cloudflare Pages / Render Static:**
   - Root directory: `frontend/web`
   - Build command: `npm run build` | Output directory: `dist`
   - Includes `frontend/web/vercel.json` for SPA rewrites and security headers + automatic HTTPS.
2. **FastAPI Backend Hosting — Render Web Service (or Railway / Fly.io):**
   - Blueprint ready in `render.yaml` and container ready in `Dockerfile`.
   - Health check path: `/health` (verifies live PostgreSQL + ML artifacts).
   - Automatic HTTPS termination at platform edge.
3. **Production PostgreSQL — Render Managed PostgreSQL / Supabase / Neon:**
   - Require `sslmode=require` in `DATABASE_URL`.
   - Run `python -m src.database.init_db` on release to ensure tables and performance indexes exist.
4. **Self-Hosted Docker Compose:**
   - Run `POSTGRES_PASSWORD=<strong-secret> docker compose -f docker-compose.prod.yml up -d --build`.

## 4. Verification Suite

```bash
# Backend unit, ML, RBAC, security, and concurrency tests
.venv/bin/python -m unittest discover -s tests -v

# Frontend lint and production build
cd frontend/web && npm run lint && npm run build
```
