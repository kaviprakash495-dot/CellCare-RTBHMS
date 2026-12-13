import { useMemo, useState } from "react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from "recharts";
import { predictLabCellSoh } from "../services/api";
import "./AiPredictionView.css";

const display = (value, digits = 2) =>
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
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const DEFAULT_LAB_SAMPLE = {
  discharge_mean_voltage_v: "3.64",
  discharge_min_voltage_v: "2.70",
  discharge_max_voltage_v: "4.15",
  discharge_std_voltage_v: "0.24",
  discharge_voltage_drop_v: "1.45",
  discharge_dv_dt_mean: "-0.00032",
  charge_mean_voltage_v: "3.98",
  charge_cv_fraction: "0.26",
  internal_resistance_ohm: "0.092",
};

export default function AiPredictionView({
  predictionData,
  modelInfoData,
  loading,
  error,
  onRefresh,
}) {
  const [labInputs, setLabInputs] = useState(DEFAULT_LAB_SAMPLE);
  const [labResult, setLabResult] = useState(null);
  const [labError, setLabError] = useState("");
  const [labRunning, setLabRunning] = useState(false);

  const measured = predictionData?.measured_state;
  const forecast = predictionData?.forecast;
  const metadata = modelInfoData?.metadata;

  const chartData = useMemo(() => {
    if (!forecast?.available || !Array.isArray(forecast.forecast_series)) {
      return [];
    }
    const anchorPoint = {
      cycleLabel: `Cycle ${forecast.anchor.current_cycle} (Now)`,
      target_cycle: forecast.anchor.current_cycle,
      predicted: forecast.anchor.current_soh_percentage,
      lower: forecast.anchor.current_soh_percentage,
      upper: forecast.anchor.current_soh_percentage,
    };
    const futurePoints = forecast.forecast_series.map((pt) => ({
      cycleLabel: `+${pt.horizon_cycles} (${pt.target_cycle})`,
      target_cycle: pt.target_cycle,
      predicted: pt.predicted_soh_percentage,
      lower: pt.lower_bound_percentage,
      upper: pt.upper_bound_percentage,
    }));
    return [anchorPoint, ...futurePoints];
  }, [forecast]);

  async function handleLabSubmit(event) {
    event.preventDefault();
    setLabError("");
    setLabRunning(true);
    try {
      const payload = {
        discharge_mean_voltage_v: Number(labInputs.discharge_mean_voltage_v),
        discharge_min_voltage_v: Number(labInputs.discharge_min_voltage_v),
        discharge_max_voltage_v: Number(labInputs.discharge_max_voltage_v),
        discharge_std_voltage_v: Number(labInputs.discharge_std_voltage_v),
        discharge_voltage_drop_v: Number(labInputs.discharge_voltage_drop_v),
        discharge_dv_dt_mean: Number(labInputs.discharge_dv_dt_mean),
        charge_mean_voltage_v: labInputs.charge_mean_voltage_v
          ? Number(labInputs.charge_mean_voltage_v)
          : null,
        charge_cv_fraction: labInputs.charge_cv_fraction
          ? Number(labInputs.charge_cv_fraction)
          : null,
        internal_resistance_ohm: labInputs.internal_resistance_ohm
          ? Number(labInputs.internal_resistance_ohm)
          : null,
      };
      const res = await predictLabCellSoh(payload);
      setLabResult(res);
    } catch (err) {
      setLabError(err instanceof Error ? err.message : "Inference failed");
    } finally {
      setLabRunning(false);
    }
  }

  return (
    <div className="cc-ai-page">
      <header className="cc-subpage-header">
        <div>
          <h1>AI Health Prediction</h1>
          <p>
            Experimental SOH forecasting, degradation trajectory, and model
            evaluation metrics.
          </p>
        </div>
        <button
          type="button"
          className="cc-control-btn"
          onClick={onRefresh}
          disabled={loading}
        >
          ↻ Refresh Forecast
        </button>
      </header>

      <div className="cc-ai-disclaimer" role="note">
        <strong>Experimental Research Forecast:</strong> ML models were trained on
        laboratory <b>CALCE CS2 (1.1 Ah LiCoO2)</b> cells, not live EV pack
        telemetry. Experimental predictions and RUL ranges are clearly separated
        from measured vehicle records and are not OEM-certified replacement
        dates.
      </div>

      {error && (
        <div className="cc-inline-banner is-error" role="alert">
          <strong>Prediction service error:</strong> {error}
        </div>
      )}

      {/* Top 3 Comparison Cards: Measured vs Experimental Predicted vs Experimental RUL */}
      <section className="cc-ai-top-grid">
        <article className="cc-card cc-ai-stat-card">
          <div className="cc-ai-stat-head">
            <span>Current Measured SOH</span>
            <span className="cc-pill-recorded">Recorded / Simulated</span>
          </div>
          <div className="cc-ai-stat-value">
            <strong>
              {measured?.soh_percentage != null
                ? display(measured.soh_percentage, 1)
                : "--"}
            </strong>
            <span>%</span>
          </div>
          <p className="cc-ai-stat-note">
            Cycle {measured?.cycle_count ?? "--"} · Capacity{" "}
            {measured?.measured_capacity_ah != null &&
            measured?.reference_capacity_ah != null
              ? `${display(measured.measured_capacity_ah, 1)} / ${display(
                  measured.reference_capacity_ah,
                  1
                )} Ah`
              : "Unavailable"}
          </p>
        </article>

        <article className="cc-card cc-ai-stat-card">
          <div className="cc-ai-stat-head">
            <span>Predicted SOH (+25 Cycles)</span>
            <span className="cc-pill-experimental">Experimental AI</span>
          </div>
          <div className="cc-ai-stat-value">
            <strong className="is-blue">
              {forecast?.available
                ? display(forecast.predicted_next_soh_percentage, 1)
                : "--"}
            </strong>
            <span>%</span>
          </div>
          <p className="cc-ai-stat-note">
            {forecast?.available
              ? `Uncertainty: ±${display(forecast.uncertainty_rmse_percentage, 2)}% (CV RMSE)`
              : forecast?.reason || "Forecast unavailable"}
          </p>
        </article>

        <article className="cc-card cc-ai-stat-card">
          <div className="cc-ai-stat-head">
            <span>Experimental RUL (to 80% SOH)</span>
            <span className="cc-pill-warning">High Uncertainty</span>
          </div>
          <div className="cc-ai-stat-value">
            <strong className="is-orange">
              {forecast?.available
                ? forecast.experimental_rul.estimated_remaining_cycles
                : "--"}
            </strong>
            <span>cycles</span>
          </div>
          <p className="cc-ai-stat-note">
            {forecast?.available
              ? `Range: ${forecast.experimental_rul.uncertainty_range_cycles.min_cycles} – ${forecast.experimental_rul.uncertainty_range_cycles.max_cycles} cycles · Not a replacement date`
              : "Insufficient data for RUL projection"}
          </p>
        </article>
      </section>

      {/* Degradation Forecast Chart */}
      <article className="cc-card">
        <div className="cc-card-head">
          <div>
            <h3>Experimental Degradation Trend Forecast</h3>
            <p>
              Predicted SOH trajectory with CV RMSE uncertainty bounds ·{" "}
              {forecast?.predicted_at
                ? `Generated ${formatTimestamp(forecast.predicted_at)}`
                : "Awaiting prediction"}
            </p>
          </div>
          <span className="cc-pill-experimental">
            {forecast?.model_info?.degradation_model || "ML Forecaster"}
          </span>
        </div>

        <div className="cc-ai-chart-box">
          {loading && !predictionData ? (
            <div className="cc-chart-empty">Loading forecast...</div>
          ) : !forecast?.available ? (
            <div className="cc-chart-empty">
              {forecast?.reason ||
                "Degradation forecast unavailable due to missing vehicle SOH or cycle count."}
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={chartData}
                margin={{ top: 14, right: 18, left: -8, bottom: 6 }}
              >
                <defs>
                  <linearGradient id="ccAiBand" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#1677D2" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#1677D2" stopOpacity={0.03} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#ECEAE5" strokeDasharray="4 4" vertical={false} />
                <XAxis
                  dataKey="cycleLabel"
                  tick={{ fontSize: 11, fill: "#89909A" }}
                  minTickGap={16}
                />
                <YAxis
                  domain={[50, 100]}
                  unit="%"
                  tick={{ fontSize: 11, fill: "#89909A" }}
                />
                <Tooltip />
                <ReferenceLine
                  y={80}
                  stroke="#E47777"
                  strokeDasharray="4 4"
                  label={{
                    value: "80% EOL Threshold",
                    fill: "#B64242",
                    fontSize: 11,
                    position: "insideBottomRight",
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="upper"
                  name="Upper Bound (%)"
                  stroke="transparent"
                  fill="url(#ccAiBand)"
                />
                <Area
                  type="monotone"
                  dataKey="predicted"
                  name="Predicted SOH (%)"
                  stroke="#1677D2"
                  strokeWidth={2.6}
                  fill="none"
                  dot={{ r: 3.5 }}
                />
                <Area
                  type="monotone"
                  dataKey="lower"
                  name="Lower Bound (%)"
                  stroke="#89909A"
                  strokeDasharray="3 3"
                  fill="none"
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>

        {forecast?.experimental_rul?.disclaimer && (
          <p className="cc-muted-note" style={{ marginTop: 10 }}>
            {forecast.experimental_rul.disclaimer}
          </p>
        )}
      </article>

      {/* Model Evaluation Metrics + Dataset Info */}
      {metadata && (
        <section className="cc-two-col-grid">
          <article className="cc-card">
            <div className="cc-card-head">
              <div>
                <h3>SOH Model Evaluation (Cell-Aware CV)</h3>
                <p>
                  {metadata.soh_prediction_model.cv_metrics.validation_method}
                </p>
              </div>
              <span className="cc-pill-recorded">No Leakage</span>
            </div>

            <div className="cc-table-wrap">
              <table className="cc-table">
                <thead>
                  <tr>
                    <th>Model</th>
                    <th>MAE (%)</th>
                    <th>RMSE (%)</th>
                    <th>R²</th>
                  </tr>
                </thead>
                <tbody>
                  {metadata.soh_prediction_model.model_comparison.map((row) => {
                    const selected =
                      row.model_name ===
                      metadata.soh_prediction_model.selected_model;
                    return (
                      <tr key={row.model_name}>
                        <td>
                          <strong>{row.model_name}</strong>{" "}
                          {selected && (
                            <span className="cc-rem-badge is-green">Selected</span>
                          )}
                        </td>
                        <td>{display(row.mae, 3)}</td>
                        <td>{display(row.rmse, 3)}</td>
                        <td>{display(row.r2, 4)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </article>

          <article className="cc-card cc-specs-card">
            <h3>Dataset, Forecaster &amp; Limitations</h3>
            <div className="cc-kv-list">
              <div className="cc-kv-row">
                <span>Training Dataset</span>
                <strong>{metadata.dataset.name}</strong>
              </div>
              <div className="cc-kv-row">
                <span>Valid Training Cycles</span>
                <strong>{metadata.dataset.total_valid_cycles}</strong>
              </div>
              <div className="cc-kv-row">
                <span>Lab Reference Capacity</span>
                <strong>{metadata.dataset.reference_capacity_ah} Ah</strong>
              </div>
              <div className="cc-kv-row">
                <span>Degradation Forecaster</span>
                <strong>
                  {metadata.degradation_forecast_model.selected_model} (RMSE{" "}
                  {display(
                    metadata.degradation_forecast_model.cv_metrics.rmse,
                    2
                  )}
                  %)
                </strong>
              </div>
              <div className="cc-kv-row">
                <span>RUL Cell-CV MAE</span>
                <strong>
                  {metadata.degradation_forecast_model.rul_cv_evaluation
                    .mae_cycles ?? "--"}{" "}
                  cycles
                </strong>
              </div>
              <div className="cc-kv-row">
                <span>Model Trained At</span>
                <strong>{formatTimestamp(metadata.trained_at)}</strong>
              </div>
            </div>

            <ul className="cc-limitations-list">
              {metadata.limitations.map((lim, idx) => (
                <li key={idx}>{lim}</li>
              ))}
            </ul>
          </article>
        </section>
      )}

      {/* Lab-Scale SOH Model Inference Sandbox */}
      <article className="cc-card">
        <div className="cc-card-head">
          <div>
            <h3>Lab Single-Cell SOH Inference Sandbox</h3>
            <p>
              Test the trained Random Forest model directly on CALCE CS2
              single-cell electrical features (1.1 Ah scale, separate from EV
              pack telemetry).
            </p>
          </div>
          <span className="cc-proto-pill">LAB SCALE · 1.1 AH</span>
        </div>

        <form className="cc-lab-form" onSubmit={handleLabSubmit}>
          <label className="cc-date-field">
            <span>Discharge Mean V</span>
            <input
              type="number"
              step="0.001"
              value={labInputs.discharge_mean_voltage_v}
              onChange={(e) =>
                setLabInputs((p) => ({
                  ...p,
                  discharge_mean_voltage_v: e.target.value,
                }))
              }
              required
            />
          </label>
          <label className="cc-date-field">
            <span>Discharge Min V</span>
            <input
              type="number"
              step="0.001"
              value={labInputs.discharge_min_voltage_v}
              onChange={(e) =>
                setLabInputs((p) => ({
                  ...p,
                  discharge_min_voltage_v: e.target.value,
                }))
              }
              required
            />
          </label>
          <label className="cc-date-field">
            <span>Voltage Drop (V)</span>
            <input
              type="number"
              step="0.001"
              value={labInputs.discharge_voltage_drop_v}
              onChange={(e) =>
                setLabInputs((p) => ({
                  ...p,
                  discharge_voltage_drop_v: e.target.value,
                }))
              }
              required
            />
          </label>
          <label className="cc-date-field">
            <span>Internal Resistance (Ω)</span>
            <input
              type="number"
              step="0.001"
              value={labInputs.internal_resistance_ohm}
              onChange={(e) =>
                setLabInputs((p) => ({
                  ...p,
                  internal_resistance_ohm: e.target.value,
                }))
              }
            />
          </label>
          <label className="cc-date-field">
            <span>Charge CV Fraction</span>
            <input
              type="number"
              step="0.01"
              min="0"
              max="1"
              value={labInputs.charge_cv_fraction}
              onChange={(e) =>
                setLabInputs((p) => ({
                  ...p,
                  charge_cv_fraction: e.target.value,
                }))
              }
            />
          </label>

          <div className="cc-lab-submit">
            <button
              type="submit"
              className="cc-control-btn is-primary"
              disabled={labRunning}
            >
              {labRunning ? "Predicting..." : "Run Lab SOH Inference"}
            </button>
          </div>
        </form>

        {labError && (
          <p className="cc-auth-error" role="alert" style={{ marginTop: 12 }}>
            {labError}
          </p>
        )}

        {labResult && (
          <div className="cc-lab-result">
            <div>
              <span>Predicted Cell SOH</span>
              <strong>{display(labResult.predicted_soh_percentage, 2)}%</strong>
            </div>
            <div>
              <span>Confidence Interval (± RMSE)</span>
              <strong>
                {display(labResult.confidence_interval.lower_soh_percentage, 2)}%
                – {display(labResult.confidence_interval.upper_soh_percentage, 2)}%
              </strong>
            </div>
            <div>
              <span>Model &amp; Timestamp</span>
              <strong>
                {labResult.model_name} · {formatTimestamp(labResult.predicted_at)}
              </strong>
            </div>
          </div>
        )}
      </article>
    </div>
  );
}
