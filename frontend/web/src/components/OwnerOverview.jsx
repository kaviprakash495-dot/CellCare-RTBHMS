import { useMemo, useState } from "react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import DottedGauge from "./DottedGauge";
import "./OwnerOverview.css";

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

function DottedProgressStrip({ value, color = "#45B88A" }) {
  const numeric = Number(value);
  const filled =
    value != null && Number.isFinite(numeric)
      ? Math.round((Math.min(100, Math.max(0, numeric)) / 100) * 16)
      : 0;

  return (
    <div className="cc-mini-dots" aria-hidden="true">
      {Array.from({ length: 16 }, (_, idx) => (
        <span
          key={idx}
          style={{
            background: idx < filled ? color : "#E6E2DA",
          }}
        />
      ))}
    </div>
  );
}

const SIMULATED_REMINDERS = [
  {
    id: "sim-battery-inspection",
    title: "Battery Pack Inspection",
    detail: "Routine high-voltage pack visual & diagnostic check",
    badge: "Simulated",
    tone: "warning",
  },
  {
    id: "sim-charging-check",
    title: "Charging System Inspection",
    detail: "Onboard charger & connector thermal inspection",
    badge: "Simulated",
    tone: "blue",
  },
  {
    id: "sim-thermal-review",
    title: "Thermal Exposure Review",
    detail: "Verify operating pack temperature stays within safe range",
    badge: "Simulated",
    tone: "green",
  },
];

export default function OwnerOverview({
  user,
  battery,
  analytics,
  telemetryRecords = [],
  loading,
  historyLoading,
  error,
  historyError,
  updated,
  dateRange,
  onChangeDateRange,
  onRefresh,
  onExportReport,
  onNavigate,
}) {
  const [chartMetric, setChartMetric] = useState("soc");

  const vehicleName = battery
    ? `${battery.manufacturer} ${battery.model}`
    : loading
      ? "Connecting..."
      : "Vehicle unavailable";

  const warnings = Array.isArray(battery?.warnings) ? battery.warnings : [];

  const filteredRecords = useMemo(() => {
    if (!Array.isArray(telemetryRecords)) return [];
    if (dateRange === "all") return telemetryRecords;

    const latestRecordedMs = telemetryRecords.reduce((max, rec) => {
      const t = rec.recorded_at ? new Date(rec.recorded_at).getTime() : 0;
      return Number.isFinite(t) && t > max ? t : max;
    }, 0);

    if (!latestRecordedMs) return telemetryRecords;

    const windowMs =
      dateRange === "24h"
        ? 24 * 60 * 60 * 1000
        : dateRange === "7d"
          ? 7 * 24 * 60 * 60 * 1000
          : 30 * 24 * 60 * 60 * 1000;

    return telemetryRecords.filter((rec) => {
      if (!rec.recorded_at) return false;
      const t = new Date(rec.recorded_at).getTime();
      return Number.isFinite(t) && latestRecordedMs - t <= windowMs;
    });
  }, [telemetryRecords, dateRange]);

  const chartData = useMemo(
    () =>
      filteredRecords.map((rec) => ({
        id: rec.id,
        label: formatTimestamp(rec.recorded_at),
        soc:
          rec.soc_percentage != null ? Number(rec.soc_percentage) : null,
        temp:
          rec.temperature_c != null ? Number(rec.temperature_c) : null,
      })),
    [filteredRecords]
  );

  const socTrendDelta = useMemo(() => {
    const valid = filteredRecords.filter(
      (r) => r.soc_percentage !== null && r.soc_percentage !== undefined
    );
    if (valid.length < 2) return null;
    const prev = Number(valid[valid.length - 2].soc_percentage);
    const curr = Number(valid[valid.length - 1].soc_percentage);
    if (!Number.isFinite(prev) || !Number.isFinite(curr)) return null;
    return Number((curr - prev).toFixed(1));
  }, [filteredRecords]);

  return (
    <div className="cc-overview">
      <header className="cc-overview-header">
        <div>
          <h1 className="cc-overview-title">
            {user?.full_name ? `Welcome, ${user.full_name}` : "Owner Overview"}
          </h1>
          <p className="cc-overview-subtitle">
            <span>{vehicleName}</span>
            <span className="cc-sep" aria-hidden="true">·</span>
            <span className={error ? "is-text-critical" : "is-text-green"}>
              {loading ? "Connecting" : error ? "Offline" : "Connected"}
            </span>
            <span className="cc-sep" aria-hidden="true">·</span>
            <span>Simulated telemetry · 10s sync</span>
          </p>
        </div>

        <div className="cc-overview-controls">
          <label className="cc-date-select-wrap">
            <span className="sr-only">Filter telemetry date range</span>
            <select
              className="cc-control-select"
              value={dateRange}
              onChange={(e) => onChangeDateRange(e.target.value)}
            >
              <option value="all">All Recorded</option>
              <option value="24h">Last 24 Hours</option>
              <option value="7d">Last 7 Days</option>
              <option value="30d">Last 30 Days</option>
            </select>
          </label>

          <button
            type="button"
            className="cc-control-btn"
            onClick={onRefresh}
            disabled={loading || historyLoading}
          >
            ↻ Refresh
          </button>

          <button
            type="button"
            className="cc-control-btn is-primary"
            onClick={() => onExportReport(filteredRecords)}
          >
            ↓ Export Report
          </button>
        </div>
      </header>

      {error && (
        <div className="cc-inline-banner is-error" role="alert">
          <strong>Backend connection issue:</strong> {error}
        </div>
      )}

      {/* Top Bento Section */}
      <section className="cc-bento-top">
        <article className="cc-card cc-vehicle-showcase">
          <div className="cc-card-head">
            <span className="cc-vehicle-chip">{vehicleName}</span>
            <button
              type="button"
              className="cc-card-expand-btn"
              title="Open My Vehicle"
              aria-label="Open My Vehicle details"
              onClick={() => onNavigate("my-vehicle")}
            >
              ↗
            </button>
          </div>

          <div className="cc-showcase-image">
            <img
              src="/cellcare-ev-reference.jpg"
              alt={`${vehicleName} illustration`}
            />
          </div>

          <div className="cc-showcase-specs">
            <div>
              <span>Battery Capacity</span>
              <strong>
                {battery?.battery_capacity_kwh != null
                  ? `${battery.battery_capacity_kwh} kWh`
                  : "Unavailable"}
              </strong>
            </div>
            <div>
              <span>Pack Status</span>
              <strong
                className={
                  battery?.battery_status === "WARNING"
                    ? "is-text-warning"
                    : "is-text-green"
                }
              >
                {battery?.battery_status ?? (error ? "Unavailable" : "--")}
              </strong>
            </div>
            <div>
              <span>Charge Cycles</span>
              <strong>{battery?.cycle_count ?? "--"}</strong>
            </div>
          </div>
        </article>

        <div className="cc-bento-right-stack">
          <div className="cc-summary-cards-grid">
            <article className="cc-card cc-summary-card">
              <div className="cc-summary-top">
                <span>State of Charge</span>
                {socTrendDelta !== null && (
                  <small
                    className={`cc-delta ${
                      socTrendDelta >= 0 ? "is-up" : "is-down"
                    }`}
                  >
                    {socTrendDelta >= 0 ? `+${socTrendDelta}%` : `${socTrendDelta}%`}
                  </small>
                )}
              </div>
              <div className="cc-summary-value">
                <strong>
                  {battery?.soc_percentage == null
                    ? "--"
                    : display(battery.soc_percentage, 0)}
                </strong>
                <span>%</span>
              </div>
              <p className="cc-summary-desc">Available pack charge</p>
              <DottedProgressStrip
                value={battery?.soc_percentage}
                color="#45B88A"
              />
            </article>

            <article className="cc-card cc-summary-card">
              <div className="cc-summary-top">
                <span>State of Health</span>
                <small className="cc-pill-soft">
                  {battery?.battery_status || "Pending"}
                </small>
              </div>
              <div className="cc-summary-value">
                <strong>
                  {battery?.soh_percentage == null
                    ? "--"
                    : display(battery.soh_percentage, 0)}
                </strong>
                <span>%</span>
              </div>
              <p className="cc-summary-desc">Capacity vs reference</p>
              <DottedProgressStrip
                value={battery?.soh_percentage}
                color="#1677D2"
              />
            </article>

            <article className="cc-card cc-summary-card">
              <div className="cc-summary-top">
                <span>Est. Range</span>
                <small className="cc-pill-muted">Unavailable</small>
              </div>
              <div className="cc-summary-value">
                <strong>--</strong>
                <span>km</span>
              </div>
              <p className="cc-summary-desc">Consumption data pending</p>
              <DottedProgressStrip value={0} color="#E98C54" />
            </article>
          </div>

          <div className="cc-middle-pair">
            <article className="cc-card cc-health-gauge-card">
              <div className="cc-card-head">
                <div>
                  <h3>Battery Health</h3>
                  <p>Capacity retention (Simulated)</p>
                </div>
                <button
                  type="button"
                  className="cc-card-expand-btn"
                  aria-label="Open Battery Health"
                  onClick={() => onNavigate("battery-health")}
                >
                  ↗
                </button>
              </div>

              <div className="cc-gauge-center-wrap">
                <DottedGauge
                  value={battery?.soh_percentage}
                  label="SOH"
                  sublabel={battery?.battery_status || "Checking"}
                  tone={
                    battery?.battery_status === "WARNING" ? "warning" : "green"
                  }
                  size={172}
                />
              </div>

              <div className="cc-gauge-foot">
                <span>
                  Measured / Ref:{" "}
                  <b>
                    {battery?.measured_capacity_ah != null &&
                    battery?.reference_capacity_ah != null
                      ? `${display(battery.measured_capacity_ah)} / ${display(battery.reference_capacity_ah)} Ah`
                      : battery?.discharge_capacity_ah != null
                        ? `${display(battery.discharge_capacity_ah)} Ah`
                        : "--"}
                  </b>
                </span>
                <span>Prototype</span>
              </div>
            </article>

            <article className="cc-card cc-reminders-card">
              <div className="cc-card-head">
                <div>
                  <h3>Alerts &amp; Reminders</h3>
                  <p>Active rules &amp; simulated checks</p>
                </div>
                <button
                  type="button"
                  className="cc-card-expand-btn"
                  aria-label="Open Alerts"
                  onClick={() => onNavigate("alerts")}
                >
                  ↗
                </button>
              </div>

              <div className="cc-reminders-list">
                {warnings.map((w, idx) => (
                  <div className="cc-reminder-row" key={`${w}-${idx}`}>
                    <span className="cc-rem-dot is-critical" />
                    <div className="cc-rem-text">
                      <strong>{w}</strong>
                      <span>Reported by backend analyzer</span>
                    </div>
                    <span className="cc-rem-badge is-critical">Warning</span>
                  </div>
                ))}

                {SIMULATED_REMINDERS.slice(
                  0,
                  warnings.length > 0 ? 2 : 3
                ).map((item) => (
                  <div className="cc-reminder-row" key={item.id}>
                    <span className={`cc-rem-dot is-${item.tone}`} />
                    <div className="cc-rem-text">
                      <strong>{item.title}</strong>
                      <span>{item.detail}</span>
                    </div>
                    <span className={`cc-rem-badge is-${item.tone}`}>
                      {item.badge}
                    </span>
                  </div>
                ))}
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* Bottom Bento Row */}
      <section className="cc-bento-bottom">
        <article className="cc-card cc-soc-gauge-card">
          <div className="cc-card-head">
            <div>
              <h3>Charge Level</h3>
              <p>Live SOC telemetry</p>
            </div>
            <span className="cc-pill-soft">10s sync</span>
          </div>

          <div className="cc-gauge-center-wrap">
            <DottedGauge
              value={battery?.soc_percentage}
              label="SOC"
              sublabel="Remaining charge"
              tone="orange"
              size={156}
            />
          </div>

          <div className="cc-soc-submetrics">
            <div>
              <span>Voltage</span>
              <strong>{display(battery?.voltage_v)} V</strong>
            </div>
            <div>
              <span>
                {analytics?.telemetry_analytics?.power_kw?.latest != null
                  ? "Pack Power"
                  : "Current"}
              </span>
              <strong>
                {analytics?.telemetry_analytics?.power_kw?.latest != null
                  ? `${display(analytics.telemetry_analytics.power_kw.latest)} kW`
                  : `${display(battery?.current_a)} A`}
              </strong>
            </div>
          </div>
        </article>

        <article className="cc-card cc-trend-card">
          <div className="cc-card-head">
            <div>
              <h3>Telemetry Trend</h3>
              <p>
                Recorded prototype readings ({chartData.length} points)
              </p>
            </div>

            <div className="cc-chart-toggle" role="group" aria-label="Chart metric">
              <button
                type="button"
                className={chartMetric === "soc" ? "is-active" : ""}
                onClick={() => setChartMetric("soc")}
              >
                SOC %
              </button>
              <button
                type="button"
                className={chartMetric === "temp" ? "is-active" : ""}
                onClick={() => setChartMetric("temp")}
              >
                Temp °C
              </button>
            </div>
          </div>

          <div className="cc-trend-chart-box">
            {historyLoading ? (
              <div className="cc-chart-empty">Loading telemetry history...</div>
            ) : historyError ? (
              <div className="cc-chart-empty is-error">{historyError}</div>
            ) : chartData.length === 0 ? (
              <div className="cc-chart-empty">
                No recorded telemetry points match the selected filter.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={chartData}
                  margin={{ top: 10, right: 12, left: -12, bottom: 4 }}
                >
                  <defs>
                    <linearGradient id="ccTrendFill" x1="0" y1="0" x2="0" y2="1">
                      <stop
                        offset="5%"
                        stopColor={chartMetric === "soc" ? "#E98C54" : "#1677D2"}
                        stopOpacity={0.28}
                      />
                      <stop
                        offset="95%"
                        stopColor={chartMetric === "soc" ? "#E98C54" : "#1677D2"}
                        stopOpacity={0.02}
                      />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#ECEAE5" strokeDasharray="4 4" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: "#89909A" }}
                    axisLine={false}
                    tickLine={false}
                    minTickGap={22}
                  />
                  <YAxis
                    domain={chartMetric === "soc" ? [0, 100] : ["auto", "auto"]}
                    unit={chartMetric === "soc" ? "%" : "°"}
                    tick={{ fontSize: 11, fill: "#89909A" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      background: "#FFFFFF",
                      border: "1px solid #ECEAE5",
                      borderRadius: 12,
                      boxShadow: "0 8px 20px rgba(32,41,54,0.08)",
                      fontSize: 12,
                    }}
                    formatter={(val) => [
                      chartMetric === "soc" ? `${val}%` : `${val} °C`,
                      chartMetric === "soc" ? "SOC" : "Temperature",
                    ]}
                  />
                  <Area
                    type="monotone"
                    dataKey={chartMetric}
                    stroke={chartMetric === "soc" ? "#E98C54" : "#1677D2"}
                    strokeWidth={2.5}
                    fill="url(#ccTrendFill)"
                    dot={{ r: 3 }}
                    activeDot={{ r: 5 }}
                    connectNulls
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </article>

        <div className="cc-stacked-tiles">
          <article className="cc-card cc-mini-tile">
            <span className="cc-tile-eyebrow">Battery Temperature</span>
            <strong className="cc-tile-big">
              {battery?.temperature_c != null
                ? `${display(battery.temperature_c, 1)} °C`
                : "--"}
            </strong>
            <span className="cc-tile-note">
              Latest recorded pack thermal sensor
            </span>
          </article>

          <article className="cc-card cc-mini-tile">
            <span className="cc-tile-eyebrow">Last Telemetry Sync</span>
            <strong className="cc-tile-big is-compact">
              {formatTimestamp(battery?.last_updated)}
            </strong>
            <span className="cc-tile-note">
              {updated ? `Polled at ${updated}` : "Waiting for sync"}
            </span>
          </article>
        </div>
      </section>
    </div>
  );
}
