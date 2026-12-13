# CellCare System Architecture

**Tagline:** Monitor. Predict. Protect.
**Description:** Intelligent EV Battery Health & Predictive Analytics Platform (Research & Academic Prototype)

## 1. High-Level Architecture

```text
+---------------------------------------------------------------+
|               React + Vite Frontend (Port 5173/4173)          |
|  - Vehicle Welcome Screen & AuthContext (Bearer Session)      |
|  - ConfirmModal ("Ready to go?")                              |
|  - Owner Portal (14 modules) | Dealership Portal (10 modules) |
|  - Recharts Visualizations + Warm-Ivory Design System         |
+-------------------------------+-------------------------------+
                                | HTTPS / JSON (10s Polling)
                                v
+---------------------------------------------------------------+
|               FastAPI Backend (Port 8000)                     |
|  - SecurityHeadersMiddleware & RateLimitMiddleware            |
|  - Role-Based Access Control (owner vs dealership)            |
|  - Routers: /auth, /battery-health, /telemetry,               |
|             /predictions, /intelligence, /dealership, /health |
+---------------+-------------------------------+---------------+
                |                               |
                v                               v
+-------------------------------+   +---------------------------+
|   PostgreSQL 17 Database      |   |  CALCE CS2 ML Artifacts   |
|  - dealerships                |   |  - soh_model.joblib       |
|  - users & user_sessions      |   |  - degradation_forecaster |
|  - vehicles                   |   |  - model_metadata.json    |
|  - battery_telemetry          |   +---------------------------+
|  - battery_health             |
+-------------------------------+
```

## 2. Backend Layers (`src/`)

- **`src/main.py`**: Application entrypoint, environment-driven CORS, `SecurityHeadersMiddleware`, `RateLimitMiddleware`, structured logging, and DB/ML health endpoint (`/health`).
- **`src/api/`**:
  - `auth.py`: Argon2 password hashing, SHA-256 hashed Bearer session tokens, `/register`, `/login`, `/me`, `/vehicles`, `/logout`, and `authorize_vehicle_access` / `require_dealership_user` RBAC dependencies.
  - `battery_health.py`: Summary endpoint and Phase 3 analytics (`/analytics`) with date-range filtering.
  - `telemetry.py`: Telemetry ingestion (`POST /`) and chronological retrieval (`GET /{vehicle_id}`).
  - `predictions.py`: ML model metadata, lab-scale inference (`POST /soh-lab`), and anchored degradation/RUL forecasts (`GET /{vehicle_id}`).
  - `intelligence.py`: Unified Phase 5 endpoint (`GET /api/v1/intelligence/{vehicle_id}`).
  - `dealership.py`: Dealership fleet overview, vehicle search/registration, and sanitized individual vehicle diagnostics.
- **`src/analytics/`**: Deterministic telemetry, SOH, SOC, charging, thermal, predictive maintenance, and fleet calculations.
- **`src/ml/`**: CALCE CS2 Excel preprocessing (`preprocess_cs2.py`), cell-aware training (`train_models.py`), and inference (`predictor.py`).

## 3. Data Integrity Boundaries

1. **Simulated Prototype Telemetry:** Vehicle pack data stored in PostgreSQL is clearly labeled as simulated prototype telemetry — not live OEM/Tata Motors CAN-bus telemetry.
2. **Laboratory ML Models:** Trained exclusively on CALCE CS2 (`CS2_35..38`, 1.1 Ah LiCoO2 cells) and separated from vehicle telemetry.
3. **Unavailable Sensor States:** Missing sensors (distance/odometer, regenerative braking speed/pedal state, per-cell thermistors, cooling system actuators, OEM DTCs) render transparent unavailable states rather than fabricated numbers.
