# CellCare User Guide — EV Owners

## 1. Vehicle Welcome Screen & Authentication
1. Open CellCare to view the **Vehicle Welcome Screen** displaying your electric vehicle preview, connection status, and battery capacity.
2. If you are not signed in yet, use **Sign in** or **Create account** (select **EV Owner** role) below the vehicle card.
3. Once authenticated, the screen displays **`Welcome, [Your Name]`** dynamically from your profile.
4. Click **Continue →**, review the **"Ready to go?"** popup, and click **Continue to Dashboard**.

## 2. Owner Navigation (14 Modules)
- **Overview:** Unified dashboard with SOC, SOH dotted circular gauge, alerts/simulated reminders, 10s-synced telemetry trend chart, date filter, and JSON export.
- **My Vehicle:** Registered vehicle details, pack capacity, and connection status.
- **Live Monitoring:** Real-time Voltage (V), Current (A), Temperature (°C), Power (kW), Cycle Count, Discharge Capacity (Ah), SOC state (`Charging`/`Discharging`/`Idle`), and interactive Recharts parameter selector.
- **Battery Health:** SOH gauge, measured vs reference capacity (`Ah`), degradation %, and calculation formula documentation.
- **Range & Efficiency:** SOH-adjusted usable energy (`kWh`) and transparent unavailable state for driving range until distance/consumption sensors are available.
- **Charging Intelligence:** Automatically detected charging sessions, duration, power, and energy delivered (`kWh`) when negative-current or rising-SOC records exist.
- **Battery Lifetime:** Historical degradation summary, thermal exposure counts, and experimental ML projections.
- **AI Health Prediction:** Experimental SOH trajectory forecast, RUL bounds (`cycles` to 80% SOH with uncertainty notice), model comparison metrics, and lab single-cell inference sandbox.
- **Regenerative Braking:** Shows an unavailable notice when speed/braking sensors are absent.
- **Thermal Management:** Pack temperature trends, variation, exposure bands, and read-only cooling disclaimer.
- **Predictive Maintenance:** Software rule alerts and statistical anomalies clearly separated from confirmed OEM DTCs.
- **History & Reports:** Custom From/To date filters, performance comparison table, and **Export CSV** / **Export JSON** downloads.
- **Alerts & Settings:** Active backend warnings, simulated inspection reminders, and account sign-out.
