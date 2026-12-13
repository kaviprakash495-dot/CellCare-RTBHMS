import { useMemo, useState } from "react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import DottedGauge from "./DottedGauge";
import "./OwnerModuleViews.css";

const display = (value, digits = 1) =>
  value === null || value === undefined
    ? "--"
    : Number.isFinite(Number(value))
      ? Number(value).toFixed(digits)
      : value;

function formatTimestamp(timestamp) {
  if (!timestamp) return "Unavailable";
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "Unavailable";
  return date.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function PageHeader({ title, subtitle, action }) {
  return (
    <header className="cc-subpage-header">
      <div>
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
      {action && <div className="cc-subpage-actions">{action}</div>}
    </header>
  );
}

function StatSummaryRange({ summary, unit }) {
  if (!summary || summary.count === 0) {
    return <small className="cc-stat-range">No recorded samples</small>;
  }
  return (
    <small className="cc-stat-range">
      Min {display(summary.min)} {unit} · Avg {display(summary.avg)} {unit} · Max{" "}
      {display(summary.max)} {unit}
    </small>
  );
}

export function MyVehicleView({ battery, error, onRefresh, loading }) {
  const vehicleName = battery
    ? `${battery.manufacturer} ${battery.model}`
    : "Vehicle unavailable";

  return (
    <div className="cc-subpage">
      <PageHeader
        title="My Vehicle"
        subtitle="Registered prototype EV profile and pack configuration."
        action={
          <button
            type="button"
            className="cc-control-btn"
            onClick={onRefresh}
            disabled={loading}
          >
            ↻ Refresh
          </button>
        }
      />

      <div className="cc-two-col-grid">
        <article className="cc-card cc-vehicle-detail-visual">
          <div className="cc-card-head">
            <span className="cc-vehicle-chip">{vehicleName}</span>
            <span className="cc-proto-pill">SIMULATED TELEMETRY</span>
          </div>
          <div className="cc-detail-img-wrap">
            <img src="/cellcare-ev-reference.jpg" alt={vehicleName} />
          </div>
        </article>

        <article className="cc-card cc-specs-card">
          <h3>Vehicle &amp; Pack Specifications</h3>
          <div className="cc-kv-list">
            <div className="cc-kv-row">
              <span>Vehicle ID</span>
              <strong>{battery?.vehicle_id ?? "--"}</strong>
            </div>
            <div className="cc-kv-row">
              <span>Manufacturer</span>
              <strong>{battery?.manufacturer ?? "Unavailable"}</strong>
            </div>
            <div className="cc-kv-row">
              <span>Model</span>
              <strong>{battery?.model ?? "Unavailable"}</strong>
            </div>
            <div className="cc-kv-row">
              <span>Battery Capacity</span>
              <strong>
                {battery?.battery_capacity_kwh != null
                  ? `${battery.battery_capacity_kwh} kWh`
                  : "Unavailable"}
              </strong>
            </div>
            <div className="cc-kv-row">
              <span>Connection Status</span>
              <strong className={error ? "is-text-critical" : "is-text-green"}>
                {error ? "Disconnected" : "Connected (10s polling)"}
              </strong>
            </div>
            <div className="cc-kv-row">
              <span>Last Telemetry Sync</span>
              <strong>{formatTimestamp(battery?.last_updated)}</strong>
            </div>
          </div>
        </article>
      </div>
    </div>
  );
}

const TELEMETRY_CHART_OPTIONS = [
  { key: "soc_percentage", label: "SOC %", unit: "%", color: "#E98C54", domain: [0, 100] },
  { key: "voltage_v", label: "Voltage (V)", unit: "V", color: "#1677D2", domain: ["auto", "auto"] },
  { key: "current_a", label: "Current (A)", unit: "A", color: "#45B88A", domain: ["auto", "auto"] },
  { key: "temperature_c", label: "Temp (°C)", unit: "°C", color: "#E9B75B", domain: ["auto", "auto"] },
  { key: "power_kw", label: "Power (kW)", unit: "kW", color: "#202936", domain: ["auto", "auto"] },
];

export function LiveMonitoringView({
  battery,
  analytics,
  analyticsLoading,
  analyticsError,
  updated,
  onRefresh,
  loading,
}) {
  const [selectedMetric, setSelectedMetric] = useState("soc_percentage");

  const socAnalytics = analytics?.soc_analytics;
  const telemetryAnalytics = analytics?.telemetry_analytics;

  const series = useMemo(() => {
    const raw = Array.isArray(socAnalytics?.series) ? socAnalytics.series : [];
    return raw.map((item) => ({
      ...item,
      label: formatTimestamp(item.recorded_at),
    }));
  }, [socAnalytics]);

  const activeMetricConfig =
    TELEMETRY_CHART_OPTIONS.find((opt) => opt.key === selectedMetric) ||
    TELEMETRY_CHART_OPTIONS[0];

  const metrics = [
    {
      label: "Pack Voltage",
      value: display(telemetryAnalytics?.voltage_v?.latest ?? battery?.voltage_v),
      unit: "V",
      summary: telemetryAnalytics?.voltage_v,
    },
    {
      label: "Pack Current",
      value: display(telemetryAnalytics?.current_a?.latest ?? battery?.current_a),
      unit: "A",
      summary: telemetryAnalytics?.current_a,
    },
    {
      label: "Battery Temperature",
      value: display(
        telemetryAnalytics?.temperature_c?.latest ?? battery?.temperature_c
      ),
      unit: "°C",
      summary: telemetryAnalytics?.temperature_c,
    },
    {
      label: "Instantaneous Power",
      value: display(telemetryAnalytics?.power_kw?.latest),
      unit: "kW",
      summary: telemetryAnalytics?.power_kw,
    },
    {
      label: "Charge Cycles",
      value:
        telemetryAnalytics?.cycle_count?.latest ?? battery?.cycle_count ?? "--",
      unit: "cycles",
      summary: telemetryAnalytics?.cycle_count,
    },
    {
      label: "Discharge Capacity",
      value: display(
        telemetryAnalytics?.discharge_capacity_ah?.latest ??
          battery?.discharge_capacity_ah
      ),
      unit: "Ah",
      summary: telemetryAnalytics?.discharge_capacity_ah,
    },
  ];

  const stateLabel = socAnalytics?.current_state || "unavailable";

  return (
    <div className="cc-subpage">
      <PageHeader
        title="Live Monitoring & SOC Analytics"
        subtitle={`Real-time electrical telemetry & SOC behavior · ${updated ? `Polled ${updated}` : "Waiting for sync"}`}
        action={
          <button
            type="button"
            className="cc-control-btn"
            onClick={onRefresh}
            disabled={loading || analyticsLoading}
          >
            ↻ Refresh
          </button>
        }
      />

      {analyticsError && (
        <div className="cc-inline-banner is-error" role="alert">
          <strong>Analytics API issue:</strong> {analyticsError}
        </div>
      )}

      {/* SOC Analytics Summary Banner */}
      <div className="cc-soc-analytics-row">
        <article className="cc-card cc-soc-hero-card">
          <div className="cc-card-head">
            <div>
              <h3>State of Charge (SOC) Analytics</h3>
              <p>Charging vs discharging activity from recorded telemetry</p>
            </div>
            <span className={`cc-state-pill is-${stateLabel}`}>
              {stateLabel === "charging"
                ? "Charging"
                : stateLabel === "discharging"
                  ? "Discharging"
                  : stateLabel === "idle"
                    ? "Idle / Steady"
                    : "Unavailable"}
            </span>
          </div>

          <div className="cc-soc-stats-grid">
            <div className="cc-soc-stat-box">
              <span>Current SOC</span>
              <strong>
                {socAnalytics?.summary?.latest != null
                  ? `${display(socAnalytics.summary.latest, 1)}%`
                  : battery?.soc_percentage != null
                    ? `${display(battery.soc_percentage, 1)}%`
                    : "--"}
              </strong>
            </div>
            <div className="cc-soc-stat-box">
              <span>Net SOC Change</span>
              <strong>
                {socAnalytics?.summary?.delta != null
                  ? `${socAnalytics.summary.delta >= 0 ? "+" : ""}${display(
                      socAnalytics.summary.delta,
                      1
                    )}%`
                  : "--"}
              </strong>
            </div>
            <div className="cc-soc-stat-box">
              <span>Charging Steps</span>
              <strong>{socAnalytics?.transitions?.charging_steps ?? 0}</strong>
            </div>
            <div className="cc-soc-stat-box">
              <span>Discharging Steps</span>
              <strong>
                {socAnalytics?.transitions?.discharging_steps ?? 0}
              </strong>
            </div>
          </div>

          <p className="cc-muted-note">
            {socAnalytics?.sign_convention ||
              "Positive current (A) indicates discharge/load; negative current indicates charge inflow."}
          </p>
        </article>
      </div>

      {/* 6 Telemetry Cards */}
      <div className="cc-metrics-grid-6">
        {metrics.map((m) => (
          <article className="cc-card cc-metric-tile" key={m.label}>
            <span>{m.label}</span>
            <div>
              <strong>{m.value}</strong>
              <small>{m.unit}</small>
            </div>
            <StatSummaryRange summary={m.summary} unit={m.unit} />
          </article>
        ))}
      </div>

      {/* Interactive Telemetry Chart */}
      <article className="cc-card">
        <div className="cc-card-head">
          <div>
            <h3>Interactive Telemetry Analytics</h3>
            <p>
              Recorded prototype telemetry ({series.length} records ·{" "}
              {telemetryAnalytics?.warning_record_count ?? 0} rule warning events)
            </p>
          </div>
          <div className="cc-chart-pills" role="group" aria-label="Telemetry chart parameter">
            {TELEMETRY_CHART_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                className={selectedMetric === opt.key ? "is-active" : ""}
                onClick={() => setSelectedMetric(opt.key)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="cc-subchart-box">
          {analyticsLoading ? (
            <div className="cc-chart-empty">Loading telemetry analytics...</div>
          ) : analyticsError ? (
            <div className="cc-chart-empty is-error">{analyticsError}</div>
          ) : series.length === 0 ? (
            <div className="cc-chart-empty">
              No historical telemetry records available for charting.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={series} margin={{ top: 10, right: 16, left: -8, bottom: 4 }}>
                <defs>
                  <linearGradient id="ccLiveFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={activeMetricConfig.color} stopOpacity={0.25} />
                    <stop offset="95%" stopColor={activeMetricConfig.color} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#ECEAE5" strokeDasharray="4 4" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#89909A" }} minTickGap={22} />
                <YAxis
                  domain={activeMetricConfig.domain}
                  unit={activeMetricConfig.unit === "%" ? "%" : ""}
                  tick={{ fontSize: 11, fill: "#89909A" }}
                />
                <Tooltip
                  formatter={(v) => [`${v} ${activeMetricConfig.unit}`, activeMetricConfig.label]}
                />
                <Area
                  type="monotone"
                  dataKey={activeMetricConfig.key}
                  stroke={activeMetricConfig.color}
                  strokeWidth={2.5}
                  fill="url(#ccLiveFill)"
                  dot={{ r: 3.5 }}
                  activeDot={{ r: 6 }}
                  connectNulls
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </article>
    </div>
  );
}

export function BatteryHealthView({ battery, analytics, error }) {
  const soh = analytics?.soh_analytics;
  const isWarning = battery?.battery_status === "WARNING";

  const currentSoh = soh?.latest_soh_percentage ?? battery?.soh_percentage;
  const measuredAh = soh?.measured_capacity_ah ?? battery?.measured_capacity_ah;
  const referenceAh =
    soh?.reference_capacity_ah ?? battery?.reference_capacity_ah;
  const degradationPct = soh?.degradation_percentage;
  const capacityLossAh = soh?.capacity_loss_ah;
  const historyPoints = useMemo(() => {
    const raw = Array.isArray(soh?.history) ? soh.history : [];
    return raw.map((item) => ({
      ...item,
      label: formatTimestamp(item.calculated_at),
    }));
  }, [soh]);

  return (
    <div className="cc-subpage">
      <PageHeader
        title="Battery Health & SOH Analytics"
        subtitle="Calculated State of Health, capacity retention, degradation, and reference capacity basis."
      />

      <div className="cc-two-col-grid">
        <article className="cc-card cc-health-detail-card">
          <div>
            <span className="cc-pill-soft">STATE OF HEALTH</span>
            <h2 className="cc-big-pct">
              {currentSoh == null ? "--" : `${display(currentSoh, 1)}%`}
            </h2>
            <p className="cc-muted-copy">
              Capacity Retention:{" "}
              <strong>
                {measuredAh != null && referenceAh != null
                  ? `${display(measuredAh)} / ${display(referenceAh)} Ah`
                  : "Unavailable"}
              </strong>
            </p>
            <p className="cc-muted-copy" style={{ marginTop: 6 }}>
              Measured Degradation:{" "}
              <strong>
                {degradationPct != null
                  ? `${display(degradationPct, 1)}% (${display(capacityLossAh)} Ah loss)`
                  : "Unavailable"}
              </strong>
            </p>
          </div>

          <DottedGauge
            value={currentSoh}
            label="SOH"
            sublabel={battery?.battery_status || "Pending"}
            tone={isWarning ? "warning" : "blue"}
            size={180}
          />
        </article>

        <article className="cc-card cc-specs-card">
          <h3>Reference Capacity &amp; Operating Basis</h3>
          <div className={`cc-condition-pill ${isWarning ? "is-warning" : "is-normal"}`}>
            <span className="cc-status-dot" />
            {battery?.battery_status ?? (error ? "Unavailable" : "Checking")}
          </div>

          <div className="cc-kv-list">
            <div className="cc-kv-row">
              <span>Reference Capacity</span>
              <strong>
                {referenceAh != null ? `${display(referenceAh)} Ah` : "Unavailable"}
              </strong>
            </div>
            <div className="cc-kv-row">
              <span>Measured Capacity</span>
              <strong>
                {measuredAh != null ? `${display(measuredAh)} Ah` : "Unavailable"}
              </strong>
            </div>
            <div className="cc-kv-row">
              <span>Historical SOH Change</span>
              <strong>
                {soh?.historical_change_percentage != null
                  ? `${soh.historical_change_percentage >= 0 ? "+" : ""}${display(
                      soh.historical_change_percentage,
                      2
                    )}%`
                  : "Insufficient history (< 2 points)"}
              </strong>
            </div>
            <div className="cc-kv-row">
              <span>Cycle Count</span>
              <strong>{battery?.cycle_count ?? "--"}</strong>
            </div>
          </div>

          <div className="cc-doc-box">
            <strong>Calculation Documentation</strong>
            <p>
              {soh?.reference_documentation?.formula ||
                "SOH (%) = (Measured Capacity Ah / Reference Capacity Ah) * 100"}
            </p>
            <small>
              {soh?.reference_documentation?.note ||
                "Uses stored reference capacity in Ah from battery_health.reference_capacity_ah."}
            </small>
          </div>
        </article>
      </div>

      {/* Historical SOH & Degradation Chart */}
      <article className="cc-card">
        <div className="cc-card-head">
          <div>
            <h3>Historical SOH &amp; Degradation Trend</h3>
            <p>
              {historyPoints.length} stored SOH calculation record(s)
            </p>
          </div>
          <span className="cc-proto-pill">SIMULATED / RECORDED SOH</span>
        </div>

        <div className="cc-subchart-box">
          {historyPoints.length < 2 ? (
            <div className="cc-chart-empty">
              <div>
                <strong>Historical SOH trend unavailable</strong>
                <p style={{ margin: "6px 0 0" }}>
                  {historyPoints.length === 1
                    ? `Only 1 baseline SOH record (${display(
                        historyPoints[0].soh_percentage,
                        1
                      )}% recorded at ${historyPoints[0].label}) exists in PostgreSQL. At least 2 SOH calculations are required to plot degradation over time.`
                    : "No SOH calculation records are available in the database."}
                </p>
              </div>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={historyPoints} margin={{ top: 10, right: 18, left: -8, bottom: 4 }}>
                <CartesianGrid stroke="#ECEAE5" strokeDasharray="4 4" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#89909A" }} />
                <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: "#89909A" }} />
                <Tooltip />
                <Legend />
                <Line
                  type="monotone"
                  dataKey="soh_percentage"
                  name="SOH (%)"
                  stroke="#1677D2"
                  strokeWidth={2.5}
                  dot={{ r: 4 }}
                />
                <Line
                  type="monotone"
                  dataKey="degradation_percentage"
                  name="Degradation (%)"
                  stroke="#E98C54"
                  strokeWidth={2.2}
                  dot={{ r: 3.5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </article>
    </div>
  );
}

export function HistoryReportsView({
  telemetryRecords = [],
  analytics,
  battery,
  startDate,
  endDate,
  onChangeStartDate,
  onChangeEndDate,
  onExportReport,
  onExportCsv,
}) {
  const ordered = [...telemetryRecords].reverse();
  const socSummary = analytics?.soc_analytics?.summary;
  const telSummary = analytics?.telemetry_analytics;

  const chartData = useMemo(
    () =>
      (Array.isArray(analytics?.soc_analytics?.series)
        ? analytics.soc_analytics.series
        : telemetryRecords
      ).map((rec) => ({
        label: formatTimestamp(rec.recorded_at),
        soc: rec.soc_percentage != null ? Number(rec.soc_percentage) : null,
        temp: rec.temperature_c != null ? Number(rec.temperature_c) : null,
        voltage: rec.voltage_v != null ? Number(rec.voltage_v) : null,
      })),
    [analytics, telemetryRecords]
  );

  const comparisonRows = [
    { label: "State of Charge", unit: "%", s: socSummary },
    { label: "Pack Voltage", unit: "V", s: telSummary?.voltage_v },
    { label: "Pack Current", unit: "A", s: telSummary?.current_a },
    { label: "Instantaneous Power", unit: "kW", s: telSummary?.power_kw },
    { label: "Temperature", unit: "°C", s: telSummary?.temperature_c },
    {
      label: "Discharge Capacity",
      unit: "Ah",
      s: telSummary?.discharge_capacity_ah,
    },
  ];

  return (
    <div className="cc-subpage">
      <PageHeader
        title="History & Reports"
        subtitle="Date-range telemetry comparisons and downloadable diagnostic reports."
        action={
          <div className="cc-export-group">
            <button
              type="button"
              className="cc-control-btn"
              onClick={() => onExportCsv(telemetryRecords)}
            >
              ↓ Export CSV
            </button>
            <button
              type="button"
              className="cc-control-btn is-primary"
              onClick={() => onExportReport(telemetryRecords)}
            >
              ↓ Export JSON
            </button>
          </div>
        }
      />

      {/* Date Range Controls */}
      <article className="cc-card cc-filter-bar">
        <div className="cc-filter-inputs">
          <label className="cc-date-field">
            <span>From Date</span>
            <input
              type="date"
              value={startDate}
              onChange={(e) => onChangeStartDate(e.target.value)}
            />
          </label>
          <label className="cc-date-field">
            <span>To Date</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => onChangeEndDate(e.target.value)}
            />
          </label>
          {(startDate || endDate) && (
            <button
              type="button"
              className="cc-control-btn"
              onClick={() => {
                onChangeStartDate("");
                onChangeEndDate("");
              }}
            >
              Clear Dates
            </button>
          )}
        </div>
        <span className="cc-proto-pill">
          {telSummary?.record_count ?? ordered.length} FILTERED RECORDS
        </span>
      </article>

      {/* Historical Performance Comparison */}
      <article className="cc-card">
        <div className="cc-card-head">
          <div>
            <h3>Historical Performance Comparison</h3>
            <p>Latest reading vs period average, minimum, maximum, and net delta</p>
          </div>
        </div>

        <div className="cc-table-wrap">
          <table className="cc-table">
            <thead>
              <tr>
                <th>Parameter</th>
                <th>Latest</th>
                <th>Period Avg</th>
                <th>Min</th>
                <th>Max</th>
                <th>Net Change</th>
              </tr>
            </thead>
            <tbody>
              {comparisonRows.map((row) => (
                <tr key={row.label}>
                  <td><strong>{row.label}</strong></td>
                  <td>
                    {row.s?.latest != null
                      ? `${display(row.s.latest)} ${row.unit}`
                      : "Unavailable"}
                  </td>
                  <td>
                    {row.s?.avg != null
                      ? `${display(row.s.avg)} ${row.unit}`
                      : "--"}
                  </td>
                  <td>
                    {row.s?.min != null
                      ? `${display(row.s.min)} ${row.unit}`
                      : "--"}
                  </td>
                  <td>
                    {row.s?.max != null
                      ? `${display(row.s.max)} ${row.unit}`
                      : "--"}
                  </td>
                  <td>
                    {row.s?.delta != null
                      ? `${row.s.delta >= 0 ? "+" : ""}${display(row.s.delta)} ${row.unit}`
                      : "Insufficient (< 2)"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </article>

      {/* Multi-metric Historical Chart */}
      <article className="cc-card">
        <div className="cc-card-head">
          <div>
            <h3>Historical SOC &amp; Temperature Comparison</h3>
            <p>Synchronized timeline from recorded backend telemetry</p>
          </div>
        </div>
        <div className="cc-subchart-box">
          {chartData.length === 0 ? (
            <div className="cc-chart-empty">
              No telemetry records match the selected date range.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 10, right: 16, left: -8, bottom: 4 }}>
                <CartesianGrid stroke="#ECEAE5" strokeDasharray="4 4" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#89909A" }} minTickGap={22} />
                <YAxis tick={{ fontSize: 11, fill: "#89909A" }} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="soc" name="SOC (%)" stroke="#E98C54" strokeWidth={2.4} dot={{ r: 3 }} connectNulls />
                <Line type="monotone" dataKey="temp" name="Temp (°C)" stroke="#1677D2" strokeWidth={2.2} dot={{ r: 3 }} connectNulls />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </article>

      {/* Raw Log Table */}
      <article className="cc-card">
        <div className="cc-card-head">
          <div>
            <h3>Recorded Telemetry Log</h3>
            <p>
              {ordered.length} backend records for{" "}
              {battery ? `${battery.manufacturer} ${battery.model}` : "vehicle"}
            </p>
          </div>
          <span className="cc-proto-pill">RECORDED PROTOTYPE DATA</span>
        </div>

        {ordered.length === 0 ? (
          <p className="cc-muted-copy">No telemetry records available.</p>
        ) : (
          <div className="cc-table-wrap">
            <table className="cc-table">
              <thead>
                <tr>
                  <th>Recorded At</th>
                  <th>SOC</th>
                  <th>Voltage</th>
                  <th>Current</th>
                  <th>Temp</th>
                  <th>Cycles</th>
                  <th>Rule Status</th>
                </tr>
              </thead>
              <tbody>
                {ordered.map((rec) => (
                  <tr key={rec.id}>
                    <td>{formatTimestamp(rec.recorded_at)}</td>
                    <td>{rec.soc_percentage != null ? `${display(rec.soc_percentage, 0)}%` : "--"}</td>
                    <td>{rec.voltage_v != null ? `${display(rec.voltage_v)} V` : "--"}</td>
                    <td>{rec.current_a != null ? `${display(rec.current_a)} A` : "--"}</td>
                    <td>{rec.temperature_c != null ? `${display(rec.temperature_c)} °C` : "--"}</td>
                    <td>{rec.cycle_count ?? "--"}</td>
                    <td>
                      <span
                        className={`cc-rem-badge ${
                          rec.battery_analysis?.status === "WARNING"
                            ? "is-warning"
                            : "is-green"
                        }`}
                      >
                        {rec.battery_analysis?.status || "UNKNOWN"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </article>
    </div>
  );
}

export function AlertsView({ battery, error, loading }) {
  const warnings = Array.isArray(battery?.warnings) ? battery.warnings : [];

  return (
    <div className="cc-subpage">
      <PageHeader
        title="Alerts & Reminders"
        subtitle="Backend rule warnings and clearly labeled simulated inspection reminders."
      />

      <div className="cc-two-col-grid">
        <article className="cc-card">
          <h3>Active Backend Warnings</h3>
          <div className="cc-alert-stack">
            {error ? (
              <div className="cc-alert-item is-critical">
                <strong>API connection failed</strong>
                <p>{error}</p>
              </div>
            ) : warnings.length > 0 ? (
              warnings.map((w, idx) => (
                <div className="cc-alert-item is-warning" key={`${w}-${idx}`}>
                  <strong>Battery analyzer rule alert</strong>
                  <p>{w}</p>
                </div>
              ))
            ) : (
              <div className="cc-alert-item is-clear">
                <strong>No active backend warnings</strong>
                <p>
                  {loading
                    ? "Checking telemetry..."
                    : "All recorded thresholds are within prototype bounds."}
                </p>
              </div>
            )}
          </div>
        </article>

        <article className="cc-card">
          <div className="cc-card-head">
            <h3>Inspection Reminders</h3>
            <span className="cc-pill-muted">Simulated</span>
          </div>
          <div className="cc-alert-stack">
            <div className="cc-alert-item">
              <strong>Battery Pack Inspection (Simulated)</strong>
              <p>Scheduled prototype reminder for high-voltage pack check.</p>
            </div>
            <div className="cc-alert-item">
              <strong>Charging System Check (Simulated)</strong>
              <p>Verify connector and charger thermal behavior during cycles.</p>
            </div>
            <div className="cc-alert-item">
              <strong>Thermal Sensor Review (Simulated)</strong>
              <p>Monitor peak temperature exposure across recorded trips.</p>
            </div>
          </div>
        </article>
      </div>
    </div>
  );
}

export function SettingsView({ user, onSignOut, onReturnToWelcome }) {
  return (
    <div className="cc-subpage">
      <PageHeader
        title="Settings"
        subtitle="Authenticated owner profile and CellCare monitoring preferences."
      />

      <div className="cc-two-col-grid">
        <article className="cc-card cc-specs-card">
          <h3>Authenticated Owner Profile</h3>
          <div className="cc-kv-list">
            <div className="cc-kv-row">
              <span>Owner Name</span>
              <strong>{user?.full_name ?? "Not signed in"}</strong>
            </div>
            <div className="cc-kv-row">
              <span>Email</span>
              <strong>{user?.email ?? "Unavailable"}</strong>
            </div>
            <div className="cc-kv-row">
              <span>Role</span>
              <strong>{user?.role ?? "owner"}</strong>
            </div>
            <div className="cc-kv-row">
              <span>Primary Vehicle ID</span>
              <strong>{user?.primary_vehicle_id ?? 1}</strong>
            </div>
          </div>

          <div className="cc-settings-actions">
            <button
              type="button"
              className="cc-control-btn"
              onClick={onReturnToWelcome}
            >
              ← Return to Welcome Screen
            </button>
            {user && (
              <button
                type="button"
                className="cc-control-btn is-danger"
                onClick={onSignOut}
              >
                Sign out
              </button>
            )}
          </div>
        </article>

        <article className="cc-card cc-specs-card">
          <h3>Monitoring Configuration</h3>
          <div className="cc-kv-list">
            <div className="cc-kv-row">
              <span>Telemetry Refresh Interval</span>
              <strong>10 seconds</strong>
            </div>
            <div className="cc-kv-row">
              <span>Data Mode</span>
              <strong>Simulated Prototype Telemetry</strong>
            </div>
            <div className="cc-kv-row">
              <span>API Version</span>
              <strong>/api/v1 (FastAPI + PostgreSQL)</strong>
            </div>
          </div>
        </article>
      </div>
    </div>
  );
}

export function ComingSoonModuleView({ item, battery, onBackToOverview }) {
  return (
    <div className="cc-subpage">
      <PageHeader
        title={item.label}
        subtitle={item.description}
        action={
          <button
            type="button"
            className="cc-control-btn"
            onClick={onBackToOverview}
          >
            ← Back to Overview
          </button>
        }
      />

      <article className="cc-card cc-coming-soon-card">
        <span className="cc-soon-banner-pill">
          Coming in {item.targetPhase || "Upcoming Phase"}
        </span>
        <h2>{item.label} is scheduled for the next implementation phase</h2>
        <p>
          To preserve strict data integrity, CellCare does not fabricate range,
          charging sessions, regenerative energy, or AI forecasts before the
          corresponding analytics module is connected.
        </p>

        <div className="cc-coming-context">
          <div>
            <span>Current Vehicle</span>
            <strong>
              {battery
                ? `${battery.manufacturer} ${battery.model}`
                : "Unavailable"}
            </strong>
          </div>
          <div>
            <span>Recorded SOC</span>
            <strong>
              {battery?.soc_percentage != null
                ? `${display(battery.soc_percentage, 0)}%`
                : "--"}
            </strong>
          </div>
          <div>
            <span>Recorded Temp</span>
            <strong>
              {battery?.temperature_c != null
                ? `${display(battery.temperature_c, 1)} °C`
                : "--"}
            </strong>
          </div>
        </div>
      </article>
    </div>
  );
}
