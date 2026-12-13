# CellCare API Documentation

Base URL (local): `http://127.0.0.1:8000`
Authentication: `Authorization: Bearer <access_token>`

## 1. System Health

- `GET /` — Returns project name, version, environment, and status.
- `GET /health` — Verifies live PostgreSQL connectivity (`SELECT 1`) and ML model artifact readiness (`200` healthy / `503` unhealthy).

## 2. Authentication & Profile (`/api/v1/auth`)

- `POST /api/v1/auth/register` — Creates an `owner` or `dealership` account (`Argon2` password hash) and issues a 7-day Bearer session token (stored SHA-256 hashed in `user_sessions`).
- `POST /api/v1/auth/login` — Authenticates email + password and returns `{ access_token, token_type, user }`.
- `GET /api/v1/auth/me` — Returns authenticated user profile (`401` if missing/expired/signed out).
- `GET /api/v1/auth/vehicles` — Lists vehicles authorized for the current user's role.
- `POST /api/v1/auth/logout` — Revokes the current Bearer session immediately.

## 3. Battery Health & Analytics (`/api/v1/battery-health`)

*(Protected by `authorize_vehicle_access`: owners access only their authorized vehicles; dealerships access only their assigned fleet.)*

- `GET /api/v1/battery-health/{vehicle_id}` — Returns latest SOC, SOH, measured/reference capacity (`Ah`), voltage, current, temperature, cycle count, discharge capacity, analyzer status, warnings, and timestamp.
- `GET /api/v1/battery-health/{vehicle_id}/analytics?limit=200&start_date=...&end_date=...` — Returns `soc_analytics`, `soh_analytics` (with documented reference formula), `telemetry_analytics` (`min`/`max`/`avg`/`delta`, instantaneous power `kW`), and `range_estimation` (`available: false` when consumption telemetry is missing). Validates `422` if `start_date > end_date`.

## 4. Telemetry (`/api/v1/telemetry`)

- `POST /api/v1/telemetry/` — Validates and stores a `TelemetryInput` record for an authorized vehicle.
- `GET /api/v1/telemetry/{vehicle_id}?limit=100` — Returns chronological telemetry records with per-record `battery_analysis`.

## 5. AI Battery Health Predictions (`/api/v1/predictions`)

- `GET /api/v1/predictions/model-info` — Returns trained model metadata, cell-aware CV metrics (`MAE`, `RMSE`, `R²`), dataset inspection summary, and limitations.
- `POST /api/v1/predictions/soh-lab` — Runs Random Forest inference on CALCE CS2 single-cell electrical cycle features (`1.1 Ah` scale) with `± RMSE` interval.
- `GET /api/v1/predictions/{vehicle_id}` — Returns vehicle `measured_state` separated from experimental degradation forecasts (`+10..+300` cycles) and experimental RUL bounds (`80%` EOL threshold).

## 6. Advanced Battery Intelligence (`/api/v1/intelligence`)

- `GET /api/v1/intelligence/{vehicle_id}?limit=200` — Returns `range_efficiency`, `charging_intelligence`, `battery_lifetime`, `regenerative_braking`, `thermal_management`, and `predictive_maintenance` (with explicit unavailable states when required sensors are absent and zero fabricated DTCs).

## 7. Dealership Fleet Analytics (`/api/v1/dealership`)

*(Strictly requires `role == "dealership"`; owners receive `403 Forbidden`, unauthenticated callers receive `401 Unauthorized`.)*

- `GET /api/v1/dealership/overview` — Returns dealership fleet summary (`total_vehicles`, `connected_vehicles`, `unavailable_telemetry_vehicles`, `normal_vehicles`, `attention_required_vehicles`, `critical_alerts_count`), fleet SOC/SOH/temp summaries, SOH distribution, fleet trends, sanitized vehicle list (no owner PII), alerts, and simulated reminders.
- `GET /api/v1/dealership/vehicles?search=...&status_filter=all|normal|attention|unavailable` — Search and filter dealership-assigned vehicles.
- `POST /api/v1/dealership/vehicles` — Register and assign a new EV to the authenticated dealership (`409` on duplicate registration number).
- `GET /api/v1/dealership/vehicles/{vehicle_id}` — Detailed diagnostics, intelligence, and experimental AI forecast for an assigned vehicle (`403` if assigned to another dealership).
