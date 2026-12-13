import { useMemo } from "react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from "recharts";
import "./AdvancedIntelligenceViews.css";

const display = (value, digits = 1) =>
  value === null || value === undefined
    ? "--"
    : Number.isFinite(Number(value))
      ? Number(value).toFixed(digits)
      : value;

function formatTimestamp(ts) {
  if (!ts) return "Unavailable";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "Unavailable";
  return d.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function HeaderBlock({ title, subtitle, badge = "SIMULATED / PROTOTYPE", onRefresh, loading }) {
  return (
    <header className="cc-subpage-header">
      <div>
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
      <div className="cc-export-group">
        <span className="cc-proto-pill">{badge}</span>
        {onRefresh && (
          <button
            type="button"
            className="cc-control-btn"
            onClick={onRefresh}
            disabled={loading}
          >
            ↻ Refresh
          </button>
        )}
      </div>
    </header>
  );
}

export function RangeEfficiencyView({ intelligence, loading, error, onRefresh }) {
  const data = intelligence?.range_efficiency;
  const rangeEst = data?.range_estimation;

  return (
    <div className="cc-adv-page">
      <HeaderBlock
        title="Range & Energy Efficiency"
        subtitle="Available pack energy, power draw, and transparent range estimation readiness."
        onRefresh={onRefresh}
        loading={loading}
      />

      {error && (
        <div className="cc-inline-banner is-error" role="alert">
          <strong>Intelligence API issue:</strong> {error}
        </div>
      )}

      <div className="cc-adv-grid-4">
        <article className="cc-card cc-adv-stat">
          <span>Nominal Capacity</span>
          <strong>
            {data?.nominal_capacity_kwh != null
              ? `${display(data.nominal_capacity_kwh, 1)} kWh`
              : "--"}
          </strong>
          <small>Stored vehicle pack rating</small>
        </article>
        <article className="cc-card cc-adv-stat">
          <span>SOH-Adjusted Usable</span>
          <strong>
            {data?.usable_capacity_kwh != null
              ? `${display(data.usable_capacity_kwh, 2)} kWh`
              : "--"}
          </strong>
          <small>Nominal × (SOH% / 100)</small>
        </article>
        <article className="cc-card cc-adv-stat">
          <span>Available Energy</span>
          <strong className="is-blue">
            {data?.available_energy_kwh != null
              ? `${display(data.available_energy_kwh, 2)} kWh`
              : "--"}
          </strong>
          <small>Usable × (SOC% / 100)</small>
        </article>
        <article className="cc-card cc-adv-stat">
          <span>Instantaneous Power</span>
          <strong>
            {data?.instantaneous_power_kw != null
              ? `${display(data.instantaneous_power_kw, 2)} kW`
              : "--"}
          </strong>
          <small>Derived from V × I</small>
        </article>
      </div>

      <div className="cc-two-col-grid">
        <article className="cc-card cc-unavail-card">
          <div className="cc-card-head">
            <div>
              <h3>Driving Range &amp; Consumption Metrics</h3>
              <p>Estimated range, kWh/100 km, and km/kWh</p>
            </div>
            <span className="cc-pill-muted">Unavailable</span>
          </div>

          <div className="cc-adv-grid-3" style={{ marginTop: 12 }}>
            <div className="cc-unavail-box">
              <span>Est. Range</span>
              <strong>Unavailable</strong>
            </div>
            <div className="cc-unavail-box">
              <span>Consumption</span>
              <strong>-- kWh/100km</strong>
            </div>
            <div className="cc-unavail-box">
              <span>Efficiency</span>
              <strong>-- km/kWh</strong>
            </div>
          </div>

          <p className="cc-muted-copy" style={{ marginTop: 14 }}>
            {rangeEst?.reason ||
              "Distance and consumption telemetry are missing; range is intentionally withheld."}
          </p>

          <h4 className="cc-subhead">Missing Context Factors</h4>
          <ul className="cc-clean-list">
            {(data?.missing_environmental_factors || []).map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </article>

        <article className="cc-card cc-specs-card">
          <h3>Estimation Assumptions &amp; Power Summary</h3>
          <div className="cc-kv-list">
            <div className="cc-kv-row">
              <span>Min Recorded Power</span>
              <strong>
                {data?.power_summary_kw?.min != null
                  ? `${display(data.power_summary_kw.min, 2)} kW`
                  : "--"}
              </strong>
            </div>
            <div className="cc-kv-row">
              <span>Avg Recorded Power</span>
              <strong>
                {data?.power_summary_kw?.avg != null
                  ? `${display(data.power_summary_kw.avg, 2)} kW`
                  : "--"}
              </strong>
            </div>
            <div className="cc-kv-row">
              <span>Max Recorded Power</span>
              <strong>
                {data?.power_summary_kw?.max != null
                  ? `${display(data.power_summary_kw.max, 2)} kW`
                  : "--"}
              </strong>
            </div>
          </div>

          <h4 className="cc-subhead">Documented Formula Basis</h4>
          <ul className="cc-clean-list">
            {(data?.assumptions || []).map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </article>
      </div>
    </div>
  );
}

export function ChargingIntelligenceView({ intelligence, loading, error, onRefresh }) {
  const chg = intelligence?.charging_intelligence;
  const sessions = useMemo(
    () => (Array.isArray(chg?.sessions) ? chg.sessions : []),
    [chg]
  );

  return (
    <div className="cc-adv-page">
      <HeaderBlock
        title="Charging Intelligence"
        subtitle="Charging session detection, power profile, duration, and fast vs slow breakdown."
        onRefresh={onRefresh}
        loading={loading}
      />

      {error && (
        <div className="cc-inline-banner is-error" role="alert">
          <strong>Intelligence API issue:</strong> {error}
        </div>
      )}

      <div className="cc-adv-grid-4">
        <article className="cc-card cc-adv-stat">
          <span>Charging Status</span>
          <strong
            className={
              chg?.current_charging_status === "charging" ? "is-green" : ""
            }
          >
            {chg?.current_charging_status === "charging"
              ? "Charging"
              : chg?.current_charging_status === "not_charging"
                ? "Not Charging"
                : "Unavailable"}
          </strong>
          <small>
            Power:{" "}
            {chg?.current_charging_power_kw != null
              ? `${display(chg.current_charging_power_kw, 2)} kW`
              : "--"}
          </small>
        </article>
        <article className="cc-card cc-adv-stat">
          <span>Detected Sessions</span>
          <strong>{chg?.summary?.total_sessions ?? 0}</strong>
          <small>
            Fast: {chg?.summary?.fast_sessions ?? 0} · Slow/AC:{" "}
            {chg?.summary?.slow_or_ac_sessions ?? 0}
          </small>
        </article>
        <article className="cc-card cc-adv-stat">
          <span>Energy Delivered</span>
          <strong className="is-blue">
            {chg?.summary?.total_energy_delivered_kwh != null
              ? `${display(chg.summary.total_energy_delivered_kwh, 3)} kWh`
              : "--"}
          </strong>
          <small>Trapezoidal V × I integration</small>
        </article>
        <article className="cc-card cc-adv-stat">
          <span>Avg Charging Power</span>
          <strong>
            {chg?.summary?.avg_charging_power_kw != null
              ? `${display(chg.summary.avg_charging_power_kw, 2)} kW`
              : "--"}
          </strong>
          <small>Across recorded sessions</small>
        </article>
      </div>

      <article className="cc-card">
        <div className="cc-card-head">
          <div>
            <h3>Charging Session History &amp; Power</h3>
            <p>Derived strictly from recorded negative-current / rising-SOC sequences</p>
          </div>
        </div>

        {!chg?.has_charging_sessions ? (
          <div className="cc-chart-empty" style={{ height: 180, marginTop: 14 }}>
            <div>
              <strong>No charging sessions recorded</strong>
              <p style={{ margin: "6px 0 0" }}>
                {chg?.reason ||
                  "CellCare never fabricates charging sessions when none exist in telemetry."}
              </p>
            </div>
          </div>
        ) : (
          <>
            <div className="cc-adv-chart-box">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={sessions} margin={{ top: 10, right: 16, left: -10, bottom: 4 }}>
                  <CartesianGrid stroke="#ECEAE5" strokeDasharray="4 4" vertical={false} />
                  <XAxis dataKey="session_id" tick={{ fontSize: 11, fill: "#89909A" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#89909A" }} />
                  <Tooltip />
                  <Bar
                    dataKey="avg_power_kw"
                    name="Avg Power (kW)"
                    fill="#1677D2"
                    radius={[8, 8, 0, 0]}
                  />
                  <Bar
                    dataKey="energy_delivered_kwh"
                    name="Energy (kWh)"
                    fill="#45B88A"
                    radius={[8, 8, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="cc-table-wrap">
              <table className="cc-table">
                <thead>
                  <tr>
                    <th>Session</th>
                    <th>Start</th>
                    <th>Duration</th>
                    <th>SOC Gain</th>
                    <th>Avg Power</th>
                    <th>Energy</th>
                    <th>Type</th>
                  </tr>
                </thead>
                <tbody>
                  {sessions.map((s) => (
                    <tr key={s.session_id}>
                      <td><strong>{s.session_id}</strong></td>
                      <td>{formatTimestamp(s.start_time)}</td>
                      <td>
                        {s.duration_minutes != null
                          ? `${display(s.duration_minutes, 1)} min`
                          : "--"}
                      </td>
                      <td>
                        {s.start_soc_percentage != null && s.end_soc_percentage != null
                          ? `${display(s.start_soc_percentage, 0)}% → ${display(s.end_soc_percentage, 0)}%`
                          : "--"}
                      </td>
                      <td>{s.avg_power_kw != null ? `${display(s.avg_power_kw, 2)} kW` : "--"}</td>
                      <td>
                        {s.energy_delivered_kwh != null
                          ? `${display(s.energy_delivered_kwh, 3)} kWh`
                          : "--"}
                      </td>
                      <td>
                        <span className="cc-pill-soft">{s.charge_type}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </article>
    </div>
  );
}

export function BatteryLifetimeView({ intelligence, loading, error, onRefresh }) {
  const life = intelligence?.battery_lifetime;
  const soh = life?.soh_summary;
  const ml = life?.experimental_ml_forecast;
  const thermal = life?.thermal_exposure;

  const forecastChart = useMemo(() => {
    if (!ml?.available || !Array.isArray(ml.forecast_series)) return [];
    return [
      {
        label: `Cycle ${ml.anchor.current_cycle}`,
        soh: ml.anchor.current_soh_percentage,
      },
      ...ml.forecast_series.map((p) => ({
        label: `Cycle ${p.target_cycle}`,
        soh: p.predicted_soh_percentage,
      })),
    ];
  }, [ml]);

  return (
    <div className="cc-adv-page">
      <HeaderBlock
        title="Battery Lifetime"
        subtitle="Capacity fade, thermal exposure, cycle history, and experimental ML projections."
        onRefresh={onRefresh}
        loading={loading}
      />

      {error && (
        <div className="cc-inline-banner is-error" role="alert">
          <strong>Intelligence API issue:</strong> {error}
        </div>
      )}

      <div className="cc-adv-grid-4">
        <article className="cc-card cc-adv-stat">
          <span>Current SOH</span>
          <strong>
            {soh?.latest_soh_percentage != null
              ? `${display(soh.latest_soh_percentage, 1)}%`
              : "--"}
          </strong>
          <small>
            Measured {display(soh?.measured_capacity_ah, 1)} / Ref{" "}
            {display(soh?.reference_capacity_ah, 1)} Ah
          </small>
        </article>
        <article className="cc-card cc-adv-stat">
          <span>Capacity Degradation</span>
          <strong className="is-orange">
            {soh?.degradation_percentage != null
              ? `${display(soh.degradation_percentage, 1)}%`
              : "--"}
          </strong>
          <small>Loss: {display(soh?.capacity_loss_ah, 1)} Ah</small>
        </article>
        <article className="cc-card cc-adv-stat">
          <span>Cycle Count</span>
          <strong>{soh?.cycle_count?.latest ?? "--"}</strong>
          <small>
            Thermal Peak:{" "}
            {thermal?.max_temperature_c != null
              ? `${display(thermal.max_temperature_c, 1)} °C`
              : "--"}
          </small>
        </article>
        <article className="cc-card cc-adv-stat">
          <span>Experimental RUL</span>
          <strong className="is-blue">
            {ml?.available
              ? `${ml.experimental_rul.estimated_remaining_cycles} cyc`
              : "--"}
          </strong>
          <small>
            {ml?.available
              ? `Range: ${ml.experimental_rul.uncertainty_range_cycles.min_cycles}–${ml.experimental_rul.uncertainty_range_cycles.max_cycles} cyc`
              : "Unavailable"}
          </small>
        </article>
      </div>

      <div className="cc-two-col-grid">
        <article className="cc-card">
          <div className="cc-card-head">
            <div>
              <h3>Experimental ML Lifetime Trajectory</h3>
              <p>Anchored at recorded SOH &amp; cycle count (not a guaranteed replacement date)</p>
            </div>
            <span className="cc-pill-experimental">Experimental ML</span>
          </div>

          <div className="cc-adv-chart-box">
            {!ml?.available ? (
              <div className="cc-chart-empty">
                {ml?.reason || "Experimental ML forecast unavailable."}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={forecastChart} margin={{ top: 12, right: 16, left: -10, bottom: 4 }}>
                  <defs>
                    <linearGradient id="ccLifeFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#1677D2" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#1677D2" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#ECEAE5" strokeDasharray="4 4" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#89909A" }} />
                  <YAxis domain={[50, 100]} unit="%" tick={{ fontSize: 11, fill: "#89909A" }} />
                  <Tooltip formatter={(v) => [`${v}%`, "Experimental SOH"]} />
                  <ReferenceLine y={80} stroke="#E47777" strokeDasharray="4 4" />
                  <Area
                    type="monotone"
                    dataKey="soh"
                    stroke="#1677D2"
                    strokeWidth={2.5}
                    fill="url(#ccLifeFill)"
                    dot={{ r: 3.5 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </article>

        <article className="cc-card cc-specs-card">
          <h3>Lifetime Factors &amp; Thermal Exposure</h3>
          <div className="cc-kv-list">
            <div className="cc-kv-row">
              <span>Stored SOH Records</span>
              <strong>{soh?.history?.length ?? 0}</strong>
            </div>
            <div className="cc-kv-row">
              <span>Average Pack Temperature</span>
              <strong>
                {thermal?.avg_temperature_c != null
                  ? `${display(thermal.avg_temperature_c, 1)} °C`
                  : "--"}
              </strong>
            </div>
            <div className="cc-kv-row">
              <span>Elevated Temp Samples (&gt;35 °C)</span>
              <strong>{thermal?.elevated_temp_samples_gt_35c ?? 0}</strong>
            </div>
            <div className="cc-kv-row">
              <span>High Temp Samples (&gt;45 °C)</span>
              <strong>{thermal?.high_temp_samples_gt_45c ?? 0}</strong>
            </div>
            <div className="cc-kv-row">
              <span>Recorded Charging Sessions</span>
              <strong>{life?.charging_behavior?.total_sessions ?? 0}</strong>
            </div>
          </div>
          {ml?.experimental_rul?.disclaimer && (
            <p className="cc-muted-note" style={{ marginTop: 12 }}>
              {ml.experimental_rul.disclaimer}
            </p>
          )}
        </article>
      </div>
    </div>
  );
}

export function RegenerativeBrakingView({ intelligence, loading, error, onRefresh }) {
  const regen = intelligence?.regenerative_braking;

  return (
    <div className="cc-adv-page">
      <HeaderBlock
        title="Regenerative Braking"
        subtitle="Recovered energy and braking regeneration efficiency monitoring."
        onRefresh={onRefresh}
        loading={loading}
      />

      {error && (
        <div className="cc-inline-banner is-error" role="alert">
          <strong>Intelligence API issue:</strong> {error}
        </div>
      )}

      <div className="cc-adv-grid-3">
        <article className="cc-card cc-adv-stat">
          <span>Recovered Energy</span>
          <strong>-- kWh</strong>
          <small>Unavailable (missing speed &amp; brake sensors)</small>
        </article>
        <article className="cc-card cc-adv-stat">
          <span>Regenerative Power</span>
          <strong>-- kW</strong>
          <small>Unavailable</small>
        </article>
        <article className="cc-card cc-adv-stat">
          <span>Recovery Efficiency</span>
          <strong>-- %</strong>
          <small>Unavailable</small>
        </article>
      </div>

      <article className="cc-card cc-unavail-card">
        <div className="cc-card-head">
          <div>
            <h3>Regenerative Telemetry Unavailable</h3>
            <p>Strict sensor verification notice</p>
          </div>
          <span className="cc-pill-muted">Sensor Missing</span>
        </div>
        <p className="cc-muted-copy" style={{ marginTop: 12 }}>
          {regen?.reason ||
            "Dedicated vehicle speed and braking telemetry is required to isolate regenerative braking from stationary charging."}
        </p>
        <div className="cc-kv-list" style={{ marginTop: 12 }}>
          <div className="cc-kv-row">
            <span>Negative-Current Samples Observed</span>
            <strong>{regen?.observed_negative_current_samples ?? 0}</strong>
          </div>
        </div>
      </article>
    </div>
  );
}

export function ThermalManagementView({ intelligence, loading, error, onRefresh }) {
  const therm = intelligence?.thermal_management;
  const series = useMemo(() => {
    const raw = Array.isArray(therm?.series) ? therm.series : [];
    return raw.map((p) => ({
      ...p,
      label: formatTimestamp(p.recorded_at),
    }));
  }, [therm]);

  return (
    <div className="cc-adv-page">
      <HeaderBlock
        title="Thermal Management Monitoring"
        subtitle="Pack temperature trends, variation, thermal exposure, and rule-based alerts."
        onRefresh={onRefresh}
        loading={loading}
      />

      <div className="cc-ai-disclaimer" role="note">
        <strong>Read-Only Thermal Monitoring:</strong> CellCare monitors recorded
        pack temperatures and surfaces rule-based warnings. This software does
        not control or actuate the vehicle cooling system.
      </div>

      {error && (
        <div className="cc-inline-banner is-error" role="alert">
          <strong>Intelligence API issue:</strong> {error}
        </div>
      )}

      <div className="cc-adv-grid-4">
        <article className="cc-card cc-adv-stat">
          <span>Current Temp</span>
          <strong>
            {therm?.summary?.latest != null
              ? `${display(therm.summary.latest, 1)} °C`
              : "--"}
          </strong>
          <small>Pack-level sensor</small>
        </article>
        <article className="cc-card cc-adv-stat">
          <span>Average Temp</span>
          <strong>
            {therm?.summary?.avg != null
              ? `${display(therm.summary.avg, 1)} °C`
              : "--"}
          </strong>
          <small>
            Min {display(therm?.summary?.min, 1)} °C · Max{" "}
            {display(therm?.summary?.max, 1)} °C
          </small>
        </article>
        <article className="cc-card cc-adv-stat">
          <span>Temp Variation (Δ)</span>
          <strong>
            {therm?.summary?.variation_c != null
              ? `${display(therm.summary.variation_c, 1)} °C`
              : "--"}
          </strong>
          <small>Observed min-to-max spread</small>
        </article>
        <article className="cc-card cc-adv-stat">
          <span>Thermal Warnings</span>
          <strong
            className={
              (therm?.thermal_warnings?.length || 0) > 0 ? "is-orange" : "is-green"
            }
          >
            {therm?.thermal_warnings?.length ?? 0}
          </strong>
          <small>Rule-based checks</small>
        </article>
      </div>

      <article className="cc-card">
        <div className="cc-card-head">
          <div>
            <h3>Battery Temperature Trend</h3>
            <p>Recorded pack thermal measurements ({series.length} samples)</p>
          </div>
          <span className="cc-proto-pill">RECORDED PACK TEMP</span>
        </div>

        <div className="cc-adv-chart-box">
          {series.length === 0 ? (
            <div className="cc-chart-empty">No temperature readings available.</div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={series} margin={{ top: 12, right: 16, left: -10, bottom: 4 }}>
                <defs>
                  <linearGradient id="ccThermFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#E98C54" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#E98C54" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#ECEAE5" strokeDasharray="4 4" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#89909A" }} minTickGap={22} />
                <YAxis unit="°C" tick={{ fontSize: 11, fill: "#89909A" }} />
                <Tooltip formatter={(v) => [`${v} °C`, "Temperature"]} />
                <ReferenceLine y={45} stroke="#E47777" strokeDasharray="4 4" />
                <Area
                  type="monotone"
                  dataKey="temperature_c"
                  stroke="#E98C54"
                  strokeWidth={2.5}
                  fill="url(#ccThermFill)"
                  dot={{ r: 3 }}
                  connectNulls
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </article>

      <div className="cc-two-col-grid">
        <article className="cc-card cc-specs-card">
          <h3>Thermal Exposure &amp; Warnings</h3>
          <div className="cc-kv-list">
            <div className="cc-kv-row">
              <span>Cold (&lt; 0 °C)</span>
              <strong>{therm?.exposure_bands?.cold_lt_0c ?? 0} samples</strong>
            </div>
            <div className="cc-kv-row">
              <span>Optimal (0 – 35 °C)</span>
              <strong>{therm?.exposure_bands?.optimal_0_to_35c ?? 0} samples</strong>
            </div>
            <div className="cc-kv-row">
              <span>Elevated (35 – 45 °C)</span>
              <strong>{therm?.exposure_bands?.elevated_35_to_45c ?? 0} samples</strong>
            </div>
            <div className="cc-kv-row">
              <span>High (&gt; 45 °C)</span>
              <strong>{therm?.exposure_bands?.high_gt_45c ?? 0} samples</strong>
            </div>
          </div>

          {(therm?.thermal_warnings || []).length > 0 && (
            <div className="cc-alert-stack">
              {therm.thermal_warnings.map((w, i) => (
                <div className="cc-alert-item is-warning" key={i}>
                  <strong>Thermal Rule Warning</strong>
                  <p>{w}</p>
                </div>
              ))}
            </div>
          )}
        </article>

        <article className="cc-card cc-specs-card">
          <h3>Additional Sensor Availability</h3>
          <div className="cc-kv-list">
            <div className="cc-kv-row">
              <span>Per-Cell Thermistors</span>
              <strong>Unavailable</strong>
            </div>
            <div className="cc-kv-row">
              <span>Cooling System Status</span>
              <strong>Unavailable</strong>
            </div>
            <div className="cc-kv-row">
              <span>Cooling Actuator Control</span>
              <strong>Disabled (Read-only software)</strong>
            </div>
          </div>
          <p className="cc-muted-note" style={{ marginTop: 12 }}>
            {therm?.cooling_system_status?.reason}
          </p>
        </article>
      </div>
    </div>
  );
}

export function PredictiveMaintenanceView({ intelligence, loading, error, onRefresh }) {
  const pm = intelligence?.predictive_maintenance;
  const anomalies = Array.isArray(pm?.anomalies) ? pm.anomalies : [];
  const recommendations = Array.isArray(pm?.recommendations)
    ? pm.recommendations
    : [];

  return (
    <div className="cc-adv-page">
      <HeaderBlock
        title="Predictive Maintenance"
        subtitle="Rule-based and statistical anomaly detection over validated telemetry."
        onRefresh={onRefresh}
        loading={loading}
      />

      <div className="cc-ai-disclaimer" role="note">
        <strong>Software Advisories vs Confirmed Faults:</strong>{" "}
        {pm?.dtc_status?.disclaimer ||
          "No OEM Diagnostic Trouble Codes (DTCs) are available. Findings below are software-generated rules or statistical anomaly checks, not confirmed hardware faults."}
      </div>

      {error && (
        <div className="cc-inline-banner is-error" role="alert">
          <strong>Intelligence API issue:</strong> {error}
        </div>
      )}

      <div className="cc-adv-grid-4">
        <article className="cc-card cc-adv-stat">
          <span>Detected Anomalies</span>
          <strong
            className={(pm?.anomaly_count || 0) > 0 ? "is-orange" : "is-green"}
          >
            {pm?.anomaly_count ?? 0}
          </strong>
          <small>Across {pm?.records_evaluated ?? 0} records</small>
        </article>
        <article className="cc-card cc-adv-stat">
          <span>Degradation Risk</span>
          <strong className="is-blue" style={{ textTransform: "capitalize" }}>
            {pm?.degradation_risk || "Unknown"}
          </strong>
          <small>
            Latest SOH:{" "}
            {pm?.latest_soh_percentage != null
              ? `${display(pm.latest_soh_percentage, 1)}%`
              : "--"}
          </small>
        </article>
        <article className="cc-card cc-adv-stat">
          <span>Advisories</span>
          <strong>{recommendations.length}</strong>
          <small>Inspection suggestions</small>
        </article>
        <article className="cc-card cc-adv-stat">
          <span>Confirmed OEM DTCs</span>
          <strong>Unavailable</strong>
          <small>No CAN-bus DTC feed</small>
        </article>
      </div>

      <div className="cc-two-col-grid">
        <article className="cc-card">
          <h3>Telemetry Anomaly Findings</h3>
          <div className="cc-alert-stack">
            {anomalies.length === 0 ? (
              <div className="cc-alert-item is-clear">
                <strong>No telemetry anomalies detected</strong>
                <p>
                  Voltage, current, temperature, and SOC readings lie within
                  configured prototype rules and statistical bounds.
                </p>
              </div>
            ) : (
              anomalies.map((item, idx) => (
                <div
                  key={idx}
                  className={`cc-alert-item ${
                    item.severity === "warning" ? "is-warning" : ""
                  }`}
                >
                  <strong>
                    {item.category} · {item.classification}
                  </strong>
                  <p>{item.message}</p>
                  <small className="cc-muted-note">
                    Recorded: {formatTimestamp(item.recorded_at)}
                  </small>
                </div>
              ))
            )}
          </div>
        </article>

        <article className="cc-card">
          <h3>Inspection Recommendations</h3>
          <div className="cc-alert-stack">
            {recommendations.length === 0 ? (
              <div className="cc-alert-item is-clear">
                <strong>No immediate maintenance advisories</strong>
                <p>Continue routine 10-second telemetry monitoring.</p>
              </div>
            ) : (
              recommendations.map((rec, idx) => (
                <div className="cc-alert-item" key={idx}>
                  <strong>
                    {rec.title} ({rec.type})
                  </strong>
                  <p>{rec.basis}</p>
                </div>
              ))
            )}
          </div>
        </article>
      </div>
    </div>
  );
}
