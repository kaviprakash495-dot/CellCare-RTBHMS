# CellCare Final Project Demonstration Checklist

## Pre-Demo Verification
- [ ] PostgreSQL service running (`rtbhms_db` healthy, backup verified in `backups/`).
- [ ] Backend unit & integration tests pass (`python -m unittest discover -s tests -v` — 24/24 OK).
- [ ] Frontend lint & build pass (`npm run lint` — 0 warnings/errors; `npm run build` clean).
- [ ] Start FastAPI backend: `uvicorn src.main:app --host 127.0.0.1 --port 8000`.
- [ ] Start Frontend: `npm run dev` (dev) or `npm run preview` (production build).

## Live Walkthrough Flow
1. **Phase 1 — Vehicle Welcome Screen:** Show CellCare battery logo, warm-ivory card, EV image, live backend status (`Connected`), and dynamic `Welcome, [Owner Name]` after signing in/registering.
2. **Phase 2 — Confirmation Popup & Owner Shell:** Click `Continue →`, demonstrate `Ready to go?` modal (`Escape`/outside click + `Continue to Dashboard`), and show the 14-item Owner Navigation + reference-styled Overview bento grid.
3. **Phase 3 — Battery Analytics:** Open `Live Monitoring`, `Battery Health` (documented `100 Ah` reference capacity), and `History & Reports` (date filter + CSV/JSON download).
4. **Phase 4 — Machine Learning:** Open `AI Health Prediction`, highlight CALCE CS2 (`3,907` cycles) cell-aware `GroupKFold` metrics (`Random Forest R² = 0.9883`, `HistGradientBoosting R² = 0.9463`), experimental RUL uncertainty bounds, and run the Lab Single-Cell SOH sandbox.
5. **Phase 5 — Advanced Intelligence:** Walk through `Range & Efficiency` (honest unavailable driving range), `Charging Intelligence`, `Battery Lifetime`, `Regenerative Braking` (unavailable sensor state), `Thermal Management` (read-only disclaimer), and `Predictive Maintenance` (advisories vs confirmed DTCs).
6. **Phase 6 — Dealership & RBAC:** Sign out, register/sign in as a `Dealership / Service Team` user, register a fleet vehicle, inspect Fleet Overview & SOH Distribution, and note backend-enforced cross-account isolation.
7. **Phase 7 — Production Readiness:** Show `/health` DB + ML check, security headers, rate limiting, and `docs/` documentation suite.
