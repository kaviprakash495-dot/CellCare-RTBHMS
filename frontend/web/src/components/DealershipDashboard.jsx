import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from "recharts";
import BrandLogo from "./BrandLogo";
import TopNav from "./TopNav";
import DottedGauge from "./DottedGauge";
import {
  DEALERSHIP_NAVIGATION,
  DEALERSHIP_NAV_GROUPS,
} from "../config/dealershipNavigation";
import {
  fetchDealershipOverview,
  fetchDealershipVehicleDetail,
  registerDealershipVehicle,
  saveTelemetry,
} from "../services/api";
import "./DealershipDashboard.css";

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

function triggerDownload(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export default function DealershipDashboard({
  user,
  onReturnToWelcome,
  onSignOut,
}) {
  const [activePage, setActivePage] = useState("fleet-overview");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [overview, setOverview] = useState(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState("");

  const [selectedVehicleId, setSelectedVehicleId] = useState(null);
  const [vehicleDetail, setVehicleDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");

  const [telemetryForm, setTelemetryForm] = useState({
    soc_percentage: "",
    voltage_v: "",
    current_a: "",
    temperature_c: "",
    cycle_count: "",
  });
  const [telemetrySaving, setTelemetrySaving] = useState(false);
  const [telemetryMessage, setTelemetryMessage] = useState("");
  const [telemetryError, setTelemetryError] = useState("");

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const [newMfg, setNewMfg] = useState("");
  const [newModel, setNewModel] = useState("");
  const [newCap, setNewCap] = useState("40");
  const [newReg, setNewReg] = useState("");
  const [registering, setRegistering] = useState(false);
  const [registerMsg, setRegisterMsg] = useState("");

  const loadOverview = useCallback(async () => {
    try {
      const data = await fetchDealershipOverview();
      setOverviewError("");
      setOverview(data);
      setSelectedVehicleId((prev) => {
        if (prev && data.vehicles.some((v) => v.id === prev)) return prev;
        return data.vehicles.length > 0 ? data.vehicles[0].id : null;
      });
    } catch (err) {
      setOverviewError(
        err instanceof Error ? err.message : "Unable to load fleet overview"
      );
    } finally {
      setOverviewLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function poll() {
      if (!active) return;
      await loadOverview();
    }
    poll();
    const timer = window.setInterval(poll, 10000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [loadOverview]);

  useEffect(() => {
    if (!selectedVehicleId) {
      return;
    }

    let cancelled = false;

    async function fetchDetail() {
      try {
        const detail = await fetchDealershipVehicleDetail(selectedVehicleId);
        if (!cancelled) {
          setDetailError("");
          setVehicleDetail(detail);
        }
      } catch (err) {
        if (!cancelled) {
          setDetailError(
            err instanceof Error ? err.message : "Unable to load vehicle diagnostics"
          );
        }
      } finally {
        if (!cancelled) {
          setDetailLoading(false);
        }
      }
    }

    fetchDetail();

    return () => {
      cancelled = true;
    };
  }, [selectedVehicleId]);

  const vehicles = useMemo(
    () => (Array.isArray(overview?.vehicles) ? overview.vehicles : []),
    [overview]
  );

  const filteredVehicles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return vehicles.filter((v) => {
      const matchesSearch =
        !q ||
        (v.manufacturer || "").toLowerCase().includes(q) ||
        (v.model || "").toLowerCase().includes(q) ||
        (v.registration_number || "").toLowerCase().includes(q) ||
        String(v.id).includes(q);
      if (!matchesSearch) return false;
      if (statusFilter === "normal") {
        return v.telemetry_available && !v.requires_attention;
      }
      if (statusFilter === "attention") {
        return v.requires_attention;
      }
      if (statusFilter === "unavailable") {
        return !v.telemetry_available;
      }
      return true;
    });
  }, [vehicles, searchQuery, statusFilter]);

  const fleetTrendChart = useMemo(() => {
    const raw = Array.isArray(overview?.fleet_trends) ? overview.fleet_trends : [];
    return raw.map((pt) => ({
      ...pt,
      label: formatTimestamp(pt.recorded_at),
    }));
  }, [overview]);

  async function handleRegisterVehicle(event) {
    event.preventDefault();
    setRegisterMsg("");
    setRegistering(true);
    try {
      const created = await registerDealershipVehicle({
        manufacturer: newMfg,
        model: newModel,
        battery_capacity_kwh: Number(newCap),
        registration_number: newReg.trim() || null,
      });
      setNewMfg("");
      setNewModel("");
      setNewReg("");
      setRegisterMsg(
        `Registered ${created.manufacturer} ${created.model} (ID ${created.id}).`
      );
      await loadOverview();
      setSelectedVehicleId(created.id);
    } catch (err) {
      setRegisterMsg(
        err instanceof Error ? err.message : "Failed to register vehicle"
      );
    } finally {
      setRegistering(false);
    }
  }

  async function handleSaveTelemetry(event) {
    event.preventDefault();
    if (!vehicleDetail?.vehicle?.id) {
      setTelemetryError("Select a vehicle before saving telemetry.");
      return;
    }

    setTelemetrySaving(true);
    setTelemetryMessage("");
    setTelemetryError("");

    const payload = {
      vehicle_id: Number(vehicleDetail.vehicle.id),
      soc_percentage: Number(telemetryForm.soc_percentage),
      voltage_v: Number(telemetryForm.voltage_v),
      current_a: Number(telemetryForm.current_a),
      temperature_c: Number(telemetryForm.temperature_c),
      cycle_count: Number(telemetryForm.cycle_count),
    };

    try {
      const result = await saveTelemetry(payload);
      const [detail] = await Promise.all([
        fetchDealershipVehicleDetail(vehicleDetail.vehicle.id),
        loadOverview(),
      ]);
      setVehicleDetail(detail);
      setTelemetryMessage(
        `${result.message || "Telemetry saved successfully"} (Record #${result.telemetry_id}).`
      );
      setTelemetryForm({
        soc_percentage: "",
        voltage_v: "",
        current_a: "",
        temperature_c: "",
        cycle_count: "",
      });
    } catch (err) {
      setTelemetryError(
        err instanceof Error ? err.message : "Unable to save telemetry."
      );
    } finally {
      setTelemetrySaving(false);
    }
  }

  function exportFleetJson() {
    const payload = {
      platform: "CellCare Dealership Fleet Analytics (Research Prototype)",
      exported_at: new Date().toISOString(),
      dealership: overview?.dealership,
      summary: overview?.summary,
      fleet_soc_summary: overview?.fleet_soc_summary,
      fleet_soh_summary: overview?.fleet_soh_summary,
      vehicles,
      alerts: overview?.alerts || [],
    };
    triggerDownload(
      `cellcare-fleet-report-${overview?.dealership?.code || "svc"}.json`,
      JSON.stringify(payload, null, 2),
      "application/json"
    );
  }

  function exportFleetCsv() {
    const headers = [
      "vehicle_id",
      "manufacturer",
      "model",
      "registration_number",
      "battery_capacity_kwh",
      "connection_status",
      "soc_percentage",
      "soh_percentage",
      "voltage_v",
      "current_a",
      "temperature_c",
      "cycle_count",
      "battery_status",
      "warnings_count",
    ];
    // Quote every CSV cell and escape embedded quotes so commas/newlines
    // in registration numbers or names do not shift the exported columns.
    const csvCell = (value) => {
      const text = value === null || value === undefined ? "" : String(value);
      return `"${text.replace(/"/g, '""')}"`;
    };

    const rows = vehicles.map((v) =>
      [
        v.id,
        v.manufacturer,
        v.model,
        v.registration_number || "",
        v.battery_capacity_kwh,
        v.connection_status,
        v.soc_percentage ?? "",
        v.soh_percentage ?? "",
        v.voltage_v ?? "",
        v.current_a ?? "",
        v.temperature_c ?? "",
        v.cycle_count ?? "",
        v.battery_status,
        v.warnings_count,
      ].map(csvCell).join(",")
    );
    triggerDownload(
      `cellcare-fleet-${overview?.dealership?.code || "svc"}.csv`,
      [headers.map(csvCell).join(","), ...rows].join("\r\n"),
      "text/csv;charset=utf-8;"
    );
  }

  const summary = overview?.summary;
  const alerts = Array.isArray(overview?.alerts) ? overview.alerts : [];
  const simulatedReminders = Array.isArray(overview?.simulated_reminders)
    ? overview.simulated_reminders
    : [];

  function openVehicleDiagnostics(vid) {
    setSelectedVehicleId(vid);
    setActivePage("battery-diagnostics");
  }

  const vehicleSelectorBar = vehicles.length > 0 && (
    <div className="cc-dlr-vehicle-picker">
      <label>
        <span>Selected Fleet Vehicle:</span>
        <select
          value={selectedVehicleId ?? ""}
          onChange={(e) => setSelectedVehicleId(Number(e.target.value))}
        >
          {vehicles.map((v) => (
            <option key={v.id} value={v.id}>
              #{v.id} · {v.manufacturer} {v.model}{" "}
              {v.registration_number ? `(${v.registration_number})` : ""}
            </option>
          ))}
        </select>
      </label>
    </div>
  );

  return (
    <div className="cc-shell-root">
      <div className="cc-shell-topbar">
        <div className="cc-shell-topbar-inner">
          <button
            type="button"
            className="cc-mobile-menu-btn"
            aria-label="Open dealership navigation menu"
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((p) => !p)}
          >
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M3.5 5.5H16.5M3.5 10H16.5M3.5 14.5H16.5" strokeLinecap="round" />
            </svg>
          </button>

          <div className="cc-shell-topnav-wrap">
            <TopNav
              user={user}
              warnings={alerts.map((a) => `${a.vehicle_label}: ${a.message}`)}
              apiError={overviewError}
              activeNav="overview"
              onSelectNav={(nav) => {
                if (nav === "overview") setActivePage("fleet-overview");
                if (nav === "vehicle") setActivePage("vehicle-management");
                if (nav === "telemetry") setActivePage("battery-diagnostics");
                if (nav === "alerts") setActivePage("alerts");
              }}
              onSignOut={onSignOut}
              onRequestAuth={onReturnToWelcome}
            />
          </div>
        </div>
      </div>

      <div className="cc-shell-body">
        {mobileMenuOpen && (
          <div
            className="cc-drawer-backdrop"
            aria-hidden="true"
            onClick={() => setMobileMenuOpen(false)}
          />
        )}

        <aside
          className={`cc-owner-sidebar ${mobileMenuOpen ? "is-open" : ""}`}
          aria-label="Dealership Navigation"
        >
          <div className="cc-sidebar-mobile-head">
            <BrandLogo compact />
            <button
              type="button"
              className="cc-drawer-close"
              onClick={() => setMobileMenuOpen(false)}
            >
              ×
            </button>
          </div>

          <div className="cc-dlr-badge-box">
            <span>DEALERSHIP PORTAL</span>
            <strong>{overview?.dealership?.name || user?.dealership_name || "Service Center"}</strong>
          </div>

          <div className="cc-sidebar-scroll">
            {DEALERSHIP_NAV_GROUPS.map((group) => (
              <div className="cc-nav-group" key={group}>
                <p className="cc-nav-group-label">{group}</p>
                <nav className="cc-nav-list">
                  {DEALERSHIP_NAVIGATION.filter((item) => item.group === group).map(
                    (item) => (
                      <button
                        key={item.id}
                        type="button"
                        className={`cc-owner-nav-item ${
                          activePage === item.id ? "is-active" : ""
                        }`}
                        onClick={() => {
                          setActivePage(item.id);
                          setMobileMenuOpen(false);
                        }}
                      >
                        <span className="cc-nav-label">{item.label}</span>
                        {item.id === "alerts" && alerts.length > 0 && (
                          <span className="cc-nav-alert-count">{alerts.length}</span>
                        )}
                      </button>
                    )
                  )}
                </nav>
              </div>
            ))}
          </div>

          <div className="cc-sidebar-bottom">
            <div className={`cc-sidebar-conn ${overviewError ? "is-offline" : ""}`}>
              <span className="cc-conn-dot" />
              <div>
                <strong>
                  {overviewLoading
                    ? "Connecting..."
                    : overviewError
                      ? "API offline"
                      : `${summary?.total_vehicles ?? 0} Fleet EVs`}
                </strong>
                <span>Role: Dealership</span>
              </div>
            </div>

            <button
              type="button"
              className="cc-welcome-back-btn"
              onClick={onReturnToWelcome}
            >
              ← Vehicle Welcome
            </button>
          </div>
        </aside>

        <main className="cc-shell-main">
          {overviewError && (
            <div className="cc-inline-banner is-error" role="alert">
              <strong>Dealership API error:</strong> {overviewError}
            </div>
          )}

          {activePage === "fleet-overview" && (
            <div className="cc-dlr-page">
              <header className="cc-overview-header">
                <div>
                  <h1 className="cc-overview-title">
                    Welcome, {user?.full_name || "Dealership Team"}
                  </h1>
                  <p className="cc-overview-subtitle">
                    <span>{overview?.dealership?.name || "Service Fleet"}</span>
                    <span className="cc-sep">·</span>
                    <span>
                      {summary?.connected_vehicles ?? 0} connected /{" "}
                      {summary?.unavailable_telemetry_vehicles ?? 0} unavailable telemetry
                    </span>
                  </p>
                </div>
                <div className="cc-overview-controls">
                  <button
                    type="button"
                    className="cc-control-btn"
                    onClick={loadOverview}
                    disabled={overviewLoading}
                  >
                    ↻ Refresh
                  </button>
                  <button
                    type="button"
                    className="cc-control-btn is-primary"
                    onClick={exportFleetJson}
                  >
                    ↓ Export Fleet Report
                  </button>
                </div>
              </header>

              <div className="cc-adv-grid-4">
                <article className="cc-card cc-adv-stat">
                  <span>Total Registered Vehicles</span>
                  <strong>{summary?.total_vehicles ?? 0}</strong>
                  <small>Assigned to this dealership</small>
                </article>
                <article className="cc-card cc-adv-stat">
                  <span>Normal Vehicles</span>
                  <strong className="is-green">{summary?.normal_vehicles ?? 0}</strong>
                  <small>Connected &amp; within rules</small>
                </article>
                <article className="cc-card cc-adv-stat">
                  <span>Requiring Attention</span>
                  <strong className="is-orange">
                    {summary?.attention_required_vehicles ?? 0}
                  </strong>
                  <small>Rule warning or SOH &lt; 80%</small>
                </article>
                <article className="cc-card cc-adv-stat">
                  <span>Critical Alerts</span>
                  <strong className={alerts.length > 0 ? "is-orange" : "is-green"}>
                    {summary?.critical_alerts_count ?? 0}
                  </strong>
                  <small>Active fleet warnings</small>
                </article>
              </div>

              <div className="cc-adv-grid-3">
                <article className="cc-card cc-adv-stat">
                  <span>Fleet Avg SOC</span>
                  <strong className="is-blue">
                    {overview?.fleet_soc_summary?.avg != null
                      ? `${display(overview.fleet_soc_summary.avg, 1)}%`
                      : "--"}
                  </strong>
                  <small>
                    Range: {display(overview?.fleet_soc_summary?.min, 0)}% –{" "}
                    {display(overview?.fleet_soc_summary?.max, 0)}%
                  </small>
                </article>
                <article className="cc-card cc-adv-stat">
                  <span>Fleet Avg SOH</span>
                  <strong>
                    {overview?.fleet_soh_summary?.avg != null
                      ? `${display(overview.fleet_soh_summary.avg, 1)}%`
                      : "--"}
                  </strong>
                  <small>
                    {overview?.fleet_soh_summary?.count ?? 0} vehicles with SOH data
                  </small>
                </article>
                <article className="cc-card cc-adv-stat">
                  <span>Fleet Avg Temp</span>
                  <strong>
                    {overview?.fleet_temperature_summary?.avg != null
                      ? `${display(overview.fleet_temperature_summary.avg, 1)} °C`
                      : "--"}
                  </strong>
                  <small>
                    Peak: {display(overview?.fleet_temperature_summary?.max, 1)} °C
                  </small>
                </article>
              </div>

              <div className="cc-two-col-grid">
                <article className="cc-card">
                  <div className="cc-card-head">
                    <div>
                      <h3>Fleet SOH Distribution</h3>
                      <p>Health bands across assigned vehicles</p>
                    </div>
                  </div>
                  <div className="cc-adv-chart-box">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={overview?.soh_distribution || []}
                        margin={{ top: 12, right: 12, left: -16, bottom: 4 }}
                      >
                        <CartesianGrid stroke="#ECEAE5" strokeDasharray="4 4" vertical={false} />
                        <XAxis dataKey="bucket" tick={{ fontSize: 11, fill: "#89909A" }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#89909A" }} />
                        <Tooltip />
                        <Bar dataKey="count" name="Vehicles" fill="#1677D2" radius={[8, 8, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </article>

                <article className="cc-card">
                  <div className="cc-card-head">
                    <div>
                      <h3>Fleet Battery Trends</h3>
                      <p>Recorded SOC across fleet telemetry samples</p>
                    </div>
                  </div>
                  <div className="cc-adv-chart-box">
                    {fleetTrendChart.length === 0 ? (
                      <div className="cc-chart-empty">
                        No fleet telemetry records available yet.
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart
                          data={fleetTrendChart}
                          margin={{ top: 12, right: 12, left: -12, bottom: 4 }}
                        >
                          <CartesianGrid stroke="#ECEAE5" strokeDasharray="4 4" vertical={false} />
                          <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#89909A" }} minTickGap={22} />
                          <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: "#89909A" }} />
                          <Tooltip />
                          <Line
                            type="monotone"
                            dataKey="soc_percentage"
                            name="SOC (%)"
                            stroke="#E98C54"
                            strokeWidth={2.4}
                            dot={{ r: 3 }}
                            connectNulls
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </article>
              </div>

              <article className="cc-card">
                <div className="cc-card-head">
                  <div>
                    <h3>Assigned Fleet Vehicles</h3>
                    <p>{overview?.data_notice}</p>
                  </div>
                </div>
                {vehicles.length === 0 ? (
                  <p className="cc-muted-copy" style={{ marginTop: 12 }}>
                    No vehicles assigned to your dealership yet. Register one under Vehicle Management.
                  </p>
                ) : (
                  <div className="cc-table-wrap">
                    <table className="cc-table">
                      <thead>
                        <tr>
                          <th>Vehicle</th>
                          <th>Reg #</th>
                          <th>Telemetry</th>
                          <th>SOC</th>
                          <th>SOH</th>
                          <th>Temp</th>
                          <th>Status</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {vehicles.map((v) => (
                          <tr key={v.id}>
                            <td>
                              <strong>
                                {v.manufacturer} {v.model}
                              </strong>
                            </td>
                            <td>{v.registration_number || "--"}</td>
                            <td>
                              <span
                                className={`cc-rem-badge ${
                                  v.telemetry_available ? "is-green" : "is-blue"
                                }`}
                              >
                                {v.telemetry_available ? "Simulated" : "Unavailable"}
                              </span>
                            </td>
                            <td>{v.soc_percentage != null ? `${display(v.soc_percentage, 0)}%` : "--"}</td>
                            <td>{v.soh_percentage != null ? `${display(v.soh_percentage, 1)}%` : "--"}</td>
                            <td>{v.temperature_c != null ? `${display(v.temperature_c, 1)} °C` : "--"}</td>
                            <td>
                              <span
                                className={`cc-rem-badge ${
                                  v.requires_attention
                                    ? "is-warning"
                                    : v.telemetry_available
                                      ? "is-green"
                                      : "is-blue"
                                }`}
                              >
                                {v.battery_status}
                              </span>
                            </td>
                            <td>
                              <button
                                type="button"
                                className="cc-table-btn"
                                onClick={() => openVehicleDiagnostics(v.id)}
                              >
                                Inspect →
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </article>
            </div>
          )}

          {activePage === "vehicle-management" && (
            <div className="cc-dlr-page">
              <header className="cc-subpage-header">
                <div>
                  <h1>Vehicle Management</h1>
                  <p>Search, filter, register, and inspect vehicles assigned to your dealership.</p>
                </div>
              </header>

              <article className="cc-card">
                <h3>Register Fleet Vehicle</h3>
                <form className="cc-dlr-reg-form" onSubmit={handleRegisterVehicle}>
                  <input
                    type="text"
                    placeholder="Manufacturer (e.g. DemoEV)"
                    value={newMfg}
                    onChange={(e) => setNewMfg(e.target.value)}
                    required
                  />
                  <input
                    type="text"
                    placeholder="Model (e.g. City Hatch)"
                    value={newModel}
                    onChange={(e) => setNewModel(e.target.value)}
                    required
                  />
                  <input
                    type="number"
                    step="0.5"
                    min="5"
                    max="400"
                    placeholder="Capacity (kWh)"
                    value={newCap}
                    onChange={(e) => setNewCap(e.target.value)}
                    required
                  />
                  <input
                    type="text"
                    placeholder="Registration # (optional)"
                    value={newReg}
                    onChange={(e) => setNewReg(e.target.value)}
                  />
                  <button
                    type="submit"
                    className="cc-control-btn is-primary"
                    disabled={registering}
                  >
                    {registering ? "Saving..." : "+ Add Vehicle"}
                  </button>
                </form>
                {registerMsg && <p className="cc-muted-note" style={{ marginTop: 10 }}>{registerMsg}</p>}
              </article>

              <article className="cc-card">
                <div className="cc-dlr-filter-row">
                  <input
                    type="search"
                    className="cc-search-input"
                    placeholder="Search by ID, manufacturer, model, or registration..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                  <select
                    className="cc-control-select"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                  >
                    <option value="all">All Statuses</option>
                    <option value="normal">Normal Only</option>
                    <option value="attention">Attention Required</option>
                    <option value="unavailable">Telemetry Unavailable</option>
                  </select>
                </div>

                <div className="cc-table-wrap">
                  <table className="cc-table">
                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>Vehicle</th>
                        <th>Capacity</th>
                        <th>SOC</th>
                        <th>SOH</th>
                        <th>Voltage</th>
                        <th>Current</th>
                        <th>Temp</th>
                        <th>Inspect</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredVehicles.map((v) => (
                        <tr key={v.id}>
                          <td>#{v.id}</td>
                          <td>
                            <strong>{v.manufacturer} {v.model}</strong>
                            <br />
                            <small>{v.registration_number || "No reg"}</small>
                          </td>
                          <td>{v.battery_capacity_kwh} kWh</td>
                          <td>{v.soc_percentage != null ? `${display(v.soc_percentage, 0)}%` : "--"}</td>
                          <td>{v.soh_percentage != null ? `${display(v.soh_percentage, 1)}%` : "--"}</td>
                          <td>{v.voltage_v != null ? `${display(v.voltage_v)} V` : "--"}</td>
                          <td>{v.current_a != null ? `${display(v.current_a)} A` : "--"}</td>
                          <td>{v.temperature_c != null ? `${display(v.temperature_c)} °C` : "--"}</td>
                          <td>
                            <button
                              type="button"
                              className="cc-table-btn"
                              onClick={() => openVehicleDiagnostics(v.id)}
                            >
                              Diagnostics
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {filteredVehicles.length === 0 && (
                    <p className="cc-muted-copy" style={{ marginTop: 12 }}>
                      No matching dealership vehicles found.
                    </p>
                  )}
                </div>
              </article>
            </div>
          )}

          {activePage === "battery-diagnostics" && (
            <div className="cc-dlr-page">
              <header className="cc-subpage-header">
                <div>
                  <h1>Battery Diagnostics</h1>
                  <p>Individual vehicle telemetry, SOH, charging history, and rule diagnostics.</p>
                </div>
                {vehicleSelectorBar}
              </header>

              {detailError && (
                <div className="cc-inline-banner is-error">{detailError}</div>
              )}

              {detailLoading && !vehicleDetail ? (
                <article className="cc-card">Loading vehicle diagnostics...</article>
              ) : !vehicleDetail ? (
                <article className="cc-card">
                  Select or register a dealership vehicle to inspect diagnostics.
                </article>
              ) : (
                <>
                  <div className="cc-two-col-grid">
                    <article className="cc-card cc-health-detail-card">
                      <div>
                        <span className="cc-pill-soft">
                          {vehicleDetail.vehicle.manufacturer} {vehicleDetail.vehicle.model}
                        </span>
                        <h2 className="cc-big-pct">
                          {vehicleDetail.vehicle.soh_percentage != null
                            ? `${display(vehicleDetail.vehicle.soh_percentage, 1)}% SOH`
                            : "SOH Unavailable"}
                        </h2>
                        <p className="cc-muted-copy">
                          SOC:{" "}
                          <strong>
                            {vehicleDetail.vehicle.soc_percentage != null
                              ? `${display(vehicleDetail.vehicle.soc_percentage, 0)}%`
                              : "--"}
                          </strong>{" "}
                          · Cycles: <strong>{vehicleDetail.vehicle.cycle_count ?? "--"}</strong>
                        </p>
                      </div>
                      <DottedGauge
                        value={vehicleDetail.vehicle.soh_percentage}
                        label="SOH"
                        sublabel={vehicleDetail.vehicle.battery_status}
                        tone={vehicleDetail.vehicle.requires_attention ? "warning" : "green"}
                        size={164}
                      />
                    </article>

                    <article className="cc-card cc-specs-card">
                      <h3>Electrical &amp; Thermal Snapshot</h3>
                      <div className="cc-kv-list">
                        <div className="cc-kv-row">
                          <span>Connection / Data Source</span>
                          <strong>
                            {vehicleDetail.vehicle.telemetry_available
                              ? "Simulated Telemetry"
                              : "Unavailable"}
                          </strong>
                        </div>
                        <div className="cc-kv-row">
                          <span>Pack Voltage</span>
                          <strong>{display(vehicleDetail.vehicle.voltage_v)} V</strong>
                        </div>
                        <div className="cc-kv-row">
                          <span>Pack Current</span>
                          <strong>{display(vehicleDetail.vehicle.current_a)} A</strong>
                        </div>
                        <div className="cc-kv-row">
                          <span>Pack Temperature</span>
                          <strong>{display(vehicleDetail.vehicle.temperature_c)} °C</strong>
                        </div>
                        <div className="cc-kv-row">
                          <span>Charging Sessions</span>
                          <strong>
                            {vehicleDetail.intelligence?.charging_intelligence?.summary?.total_sessions ?? 0}
                          </strong>
                        </div>
                      </div>
                    </article>
                  </div>

                  <article className="cc-card">
                    <h3>Add Simulated Battery Telemetry</h3>
                    <p className="cc-muted-copy">
                      Enter a new reading for vehicle #{vehicleDetail.vehicle.id}.
                      These values are prototype/simulated data, not live vehicle measurements.
                    </p>
                    <form className="cc-dlr-reg-form" onSubmit={handleSaveTelemetry}>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.1"
                        placeholder="SOC (%)"
                        value={telemetryForm.soc_percentage}
                        onChange={(e) => setTelemetryForm((p) => ({ ...p, soc_percentage: e.target.value }))}
                        required
                      />
                      <input
                        type="number"
                        min="0"
                        step="0.1"
                        placeholder="Voltage (V)"
                        value={telemetryForm.voltage_v}
                        onChange={(e) => setTelemetryForm((p) => ({ ...p, voltage_v: e.target.value }))}
                        required
                      />
                      <input
                        type="number"
                        step="0.1"
                        placeholder="Current (A)"
                        value={telemetryForm.current_a}
                        onChange={(e) => setTelemetryForm((p) => ({ ...p, current_a: e.target.value }))}
                        required
                      />
                      <input
                        type="number"
                        step="0.1"
                        placeholder="Temperature (°C)"
                        value={telemetryForm.temperature_c}
                        onChange={(e) => setTelemetryForm((p) => ({ ...p, temperature_c: e.target.value }))}
                        required
                      />
                      <input
                        type="number"
                        min="0"
                        step="1"
                        placeholder="Cycle count"
                        value={telemetryForm.cycle_count}
                        onChange={(e) => setTelemetryForm((p) => ({ ...p, cycle_count: e.target.value }))}
                        required
                      />
                      <button
                        type="submit"
                        className="cc-control-btn is-primary"
                        disabled={telemetrySaving}
                      >
                        {telemetrySaving ? "Saving..." : "Save Telemetry"}
                      </button>
                    </form>
                    {telemetryMessage && (
                      <p className="cc-muted-note" role="status" style={{ marginTop: 10 }}>
                        {telemetryMessage}
                      </p>
                    )}
                    {telemetryError && (
                      <div className="cc-inline-banner is-error" role="alert" style={{ marginTop: 10 }}>
                        {telemetryError}
                      </div>
                    )}
                  </article>

                  <article className="cc-card">
                    <h3>Telemetry History ({vehicleDetail.soc_analytics?.series?.length ?? 0} points)</h3>
                    <div className="cc-adv-chart-box">
                      {(vehicleDetail.soc_analytics?.series || []).length === 0 ? (
                        <div className="cc-chart-empty">
                          No telemetry recorded for this vehicle yet.
                        </div>
                      ) : (
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart
                            data={vehicleDetail.soc_analytics.series.map((s) => ({
                              ...s,
                              label: formatTimestamp(s.recorded_at),
                            }))}
                            margin={{ top: 10, right: 14, left: -12, bottom: 4 }}
                          >
                            <CartesianGrid stroke="#ECEAE5" strokeDasharray="4 4" vertical={false} />
                            <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#89909A" }} />
                            <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: "#89909A" }} />
                            <Tooltip />
                            <Area
                              type="monotone"
                              dataKey="soc_percentage"
                              name="SOC (%)"
                              stroke="#1677D2"
                              fill="rgba(22,119,210,0.14)"
                            />
                          </AreaChart>
                        </ResponsiveContainer>
                      )}
                    </div>
                  </article>
                </>
              )}
            </div>
          )}

          {activePage === "ai-predictions" && (
            <div className="cc-dlr-page">
              <header className="cc-subpage-header">
                <div>
                  <h1>Dealership AI Predictions</h1>
                  <p>Experimental SOH degradation forecast and RUL bounds per vehicle.</p>
                </div>
                {vehicleSelectorBar}
              </header>

              <div className="cc-ai-disclaimer">
                Experimental predictions are derived from CALCE CS2 lab cell models and
                separated from measured vehicle diagnostics. Not an OEM guarantee.
              </div>

              {!vehicleDetail?.experimental_ai_prediction?.available ? (
                <article className="cc-card">
                  {vehicleDetail?.experimental_ai_prediction?.reason ||
                    "Experimental AI forecast unavailable for the selected vehicle."}
                </article>
              ) : (
                <article className="cc-card">
                  <div className="cc-card-head">
                    <div>
                      <h3>
                        {vehicleDetail.vehicle.manufacturer} {vehicleDetail.vehicle.model} —
                        Experimental Forecast
                      </h3>
                      <p>
                        Next Horizon (+25 cyc):{" "}
                        <strong>
                          {display(
                            vehicleDetail.experimental_ai_prediction.predicted_next_soh_percentage,
                            1
                          )}
                          %
                        </strong>{" "}
                        · Experimental RUL:{" "}
                        <strong>
                          {
                            vehicleDetail.experimental_ai_prediction.experimental_rul
                              .estimated_remaining_cycles
                          }{" "}
                          cycles
                        </strong>
                      </p>
                    </div>
                    <span className="cc-pill-experimental">Experimental ML</span>
                  </div>
                  <div className="cc-adv-chart-box">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart
                        data={vehicleDetail.experimental_ai_prediction.forecast_series}
                        margin={{ top: 12, right: 16, left: -10, bottom: 4 }}
                      >
                        <CartesianGrid stroke="#ECEAE5" strokeDasharray="4 4" vertical={false} />
                        <XAxis dataKey="target_cycle" tick={{ fontSize: 11, fill: "#89909A" }} />
                        <YAxis domain={[50, 100]} unit="%" tick={{ fontSize: 11, fill: "#89909A" }} />
                        <Tooltip />
                        <ReferenceLine y={80} stroke="#E47777" strokeDasharray="4 4" />
                        <Area
                          type="monotone"
                          dataKey="predicted_soh_percentage"
                          name="Predicted SOH (%)"
                          stroke="#1677D2"
                          fill="rgba(22,119,210,0.16)"
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </article>
              )}
            </div>
          )}

          {activePage === "thermal-analytics" && (
            <div className="cc-dlr-page">
              <header className="cc-subpage-header">
                <div>
                  <h1>Fleet Thermal Analytics</h1>
                  <p>Temperature comparison across fleet vehicles (monitoring only, no cooling control).</p>
                </div>
                {vehicleSelectorBar}
              </header>

              <article className="cc-card">
                <h3>Fleet Pack Temperature Comparison</h3>
                <div className="cc-adv-chart-box">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={vehicles.filter((v) => v.temperature_c != null)}
                      margin={{ top: 12, right: 16, left: -12, bottom: 4 }}
                    >
                      <CartesianGrid stroke="#ECEAE5" strokeDasharray="4 4" vertical={false} />
                      <XAxis dataKey="model" tick={{ fontSize: 11, fill: "#89909A" }} />
                      <YAxis unit="°C" tick={{ fontSize: 11, fill: "#89909A" }} />
                      <Tooltip />
                      <ReferenceLine y={45} stroke="#E47777" strokeDasharray="4 4" />
                      <Bar dataKey="temperature_c" name="Temp (°C)" fill="#E98C54" radius={[8, 8, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </article>
            </div>
          )}

          {activePage === "predictive-maintenance" && (
            <div className="cc-dlr-page">
              <header className="cc-subpage-header">
                <div>
                  <h1>Dealership Predictive Maintenance</h1>
                  <p>Software anomaly indicators vs confirmed OEM DTCs (none fabricated).</p>
                </div>
                {vehicleSelectorBar}
              </header>

              <div className="cc-ai-disclaimer">
                {vehicleDetail?.predictive_maintenance?.dtc_status?.disclaimer ||
                  "No OEM Diagnostic Trouble Codes (DTCs) are connected. Software warnings are advisory indicators only."}
              </div>

              <article className="cc-card">
                <h3>
                  Selected Vehicle Anomalies (
                  {vehicleDetail?.predictive_maintenance?.anomaly_count ?? 0})
                </h3>
                <div className="cc-alert-stack">
                  {(vehicleDetail?.predictive_maintenance?.anomalies || []).length === 0 ? (
                    <div className="cc-alert-item is-clear">
                      <strong>No telemetry anomalies flagged</strong>
                      <p>All recorded parameters for this vehicle are within prototype limits.</p>
                    </div>
                  ) : (
                    vehicleDetail.predictive_maintenance.anomalies.map((a, idx) => (
                      <div key={idx} className="cc-alert-item is-warning">
                        <strong>{a.category} · {a.classification}</strong>
                        <p>{a.message}</p>
                      </div>
                    ))
                  )}
                </div>
              </article>
            </div>
          )}

          {activePage === "service-reminders" && (
            <div className="cc-dlr-page">
              <header className="cc-subpage-header">
                <div>
                  <h1>Service Reminders</h1>
                  <p>Attention-flagged vehicles and simulated dealership maintenance reminders.</p>
                </div>
              </header>

              <div className="cc-two-col-grid">
                <article className="cc-card">
                  <h3>Vehicles Requiring Service Review</h3>
                  <div className="cc-alert-stack">
                    {vehicles.filter((v) => v.requires_attention).length === 0 ? (
                      <div className="cc-alert-item is-clear">
                        <strong>No urgent service flags</strong>
                        <p>No fleet vehicles triggered warning or low-SOH rules.</p>
                      </div>
                    ) : (
                      vehicles
                        .filter((v) => v.requires_attention)
                        .map((v) => (
                          <div key={v.id} className="cc-alert-item is-warning">
                            <strong>
                              #{v.id} · {v.manufacturer} {v.model}
                            </strong>
                            <p>
                              Status: {v.battery_status} · SOH: {display(v.soh_percentage, 1)}%
                            </p>
                          </div>
                        ))
                    )}
                  </div>
                </article>

                <article className="cc-card">
                  <div className="cc-card-head">
                    <h3>Scheduled Fleet Reminders</h3>
                    <span className="cc-pill-muted">Simulated</span>
                  </div>
                  <div className="cc-alert-stack">
                    {simulatedReminders.map((r) => (
                      <div key={r.id} className="cc-alert-item">
                        <strong>{r.title} ({r.badge})</strong>
                        <p>{r.detail}</p>
                      </div>
                    ))}
                  </div>
                </article>
              </div>
            </div>
          )}

          {activePage === "alerts" && (
            <div className="cc-dlr-page">
              <header className="cc-subpage-header">
                <div>
                  <h1>Fleet Alerts</h1>
                  <p>Active rule warnings and capacity alerts across assigned vehicles.</p>
                </div>
              </header>

              <article className="cc-card">
                <div className="cc-alert-stack">
                  {alerts.length === 0 ? (
                    <div className="cc-alert-item is-clear">
                      <strong>No active fleet alerts</strong>
                      <p>All connected dealership vehicles report NORMAL status.</p>
                    </div>
                  ) : (
                    alerts.map((a, idx) => (
                      <div key={idx} className="cc-alert-item is-warning">
                        <strong>
                          #{a.vehicle_id} {a.vehicle_label} · {a.classification}
                        </strong>
                        <p>{a.message}</p>
                      </div>
                    ))
                  )}
                </div>
              </article>
            </div>
          )}

          {activePage === "reports" && (
            <div className="cc-dlr-page">
              <header className="cc-subpage-header">
                <div>
                  <h1>Fleet Reports</h1>
                  <p>Exportable fleet battery health summaries in JSON and CSV formats.</p>
                </div>
                <div className="cc-export-group">
                  <button type="button" className="cc-control-btn" onClick={exportFleetCsv}>
                    ↓ Export CSV
                  </button>
                  <button
                    type="button"
                    className="cc-control-btn is-primary"
                    onClick={exportFleetJson}
                  >
                    ↓ Export JSON
                  </button>
                </div>
              </header>

              <article className="cc-card cc-specs-card">
                <h3>Fleet Report Summary</h3>
                <div className="cc-kv-list">
                  <div className="cc-kv-row">
                    <span>Dealership</span>
                    <strong>{overview?.dealership?.name || "Service Center"}</strong>
                  </div>
                  <div className="cc-kv-row">
                    <span>Total Registered Vehicles</span>
                    <strong>{summary?.total_vehicles ?? 0}</strong>
                  </div>
                  <div className="cc-kv-row">
                    <span>Fleet Avg SOH</span>
                    <strong>
                      {overview?.fleet_soh_summary?.avg != null
                        ? `${display(overview.fleet_soh_summary.avg, 1)}%`
                        : "--"}
                    </strong>
                  </div>
                  <div className="cc-kv-row">
                    <span>Total Fleet Charging Sessions</span>
                    <strong>{overview?.fleet_charging_summary?.total_sessions ?? 0}</strong>
                  </div>
                </div>
              </article>
            </div>
          )}

          {activePage === "settings" && (
            <div className="cc-dlr-page">
              <header className="cc-subpage-header">
                <div>
                  <h1>Dealership Settings</h1>
                  <p>Authenticated service-team profile and workspace controls.</p>
                </div>
              </header>

              <article className="cc-card cc-specs-card">
                <h3>Authenticated Dealership Account</h3>
                <div className="cc-kv-list">
                  <div className="cc-kv-row">
                    <span>Name</span>
                    <strong>{user?.full_name || "Unavailable"}</strong>
                  </div>
                  <div className="cc-kv-row">
                    <span>Email</span>
                    <strong>{user?.email || "Unavailable"}</strong>
                  </div>
                  <div className="cc-kv-row">
                    <span>Role</span>
                    <strong>{user?.role || "dealership"}</strong>
                  </div>
                  <div className="cc-kv-row">
                    <span>Dealership</span>
                    <strong>{overview?.dealership?.name || user?.dealership_name || "Assigned"}</strong>
                  </div>
                </div>
                <div className="cc-settings-actions">
                  <button type="button" className="cc-control-btn" onClick={onReturnToWelcome}>
                    ← Return to Welcome Screen
                  </button>
                  <button
                    type="button"
                    className="cc-control-btn is-danger"
                    onClick={onSignOut}
                  >
                    Sign out
                  </button>
                </div>
              </article>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
