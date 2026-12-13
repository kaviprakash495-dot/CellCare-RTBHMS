import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from "react";
import ConfirmModal from "./components/ConfirmModal.jsx";
import OwnerDashboardShell from "./components/OwnerDashboardShell.jsx";
import OwnerOverview from "./components/OwnerOverview.jsx";
import {
  AlertsView,
  BatteryHealthView,
  HistoryReportsView,
  LiveMonitoringView,
  MyVehicleView,
  SettingsView,
} from "./components/OwnerModuleViews.jsx";
import VehicleWelcomeScreen from "./components/VehicleWelcomeScreen.jsx";
import { useAuth } from "./context/authContextValue.js";
import {
  fetchAdvancedIntelligence,
  fetchBatteryAnalytics,
  fetchBatteryHealth,
  fetchModelInfo,
  fetchTelemetryHistory,
  fetchVehiclePredictions,
} from "./services/api.js";

const DealershipDashboard = lazy(() => import("./components/DealershipDashboard.jsx"));
const AiPredictionView = lazy(() => import("./components/AiPredictionView.jsx"));
const RangeEfficiencyView = lazy(() =>
  import("./components/AdvancedIntelligenceViews.jsx").then((m) => ({
    default: m.RangeEfficiencyView,
  }))
);
const ChargingIntelligenceView = lazy(() =>
  import("./components/AdvancedIntelligenceViews.jsx").then((m) => ({
    default: m.ChargingIntelligenceView,
  }))
);
const BatteryLifetimeView = lazy(() =>
  import("./components/AdvancedIntelligenceViews.jsx").then((m) => ({
    default: m.BatteryLifetimeView,
  }))
);
const RegenerativeBrakingView = lazy(() =>
  import("./components/AdvancedIntelligenceViews.jsx").then((m) => ({
    default: m.RegenerativeBrakingView,
  }))
);
const ThermalManagementView = lazy(() =>
  import("./components/AdvancedIntelligenceViews.jsx").then((m) => ({
    default: m.ThermalManagementView,
  }))
);
const PredictiveMaintenanceView = lazy(() =>
  import("./components/AdvancedIntelligenceViews.jsx").then((m) => ({
    default: m.PredictiveMaintenanceView,
  }))
);

function RouteFallback() {
  return (
    <div className="cc-card" style={{ padding: 28, textAlign: "center" }}>
      Loading CellCare module...
    </div>
  );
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

export default function App() {
  const {
    user,
    authLoading,
    authError,
    login,
    register,
    logout,
  } = useAuth();

  const vehicleId = user?.primary_vehicle_id || 1;
  const isDealershipUser = user?.role === "dealership";

  const [battery, setBattery] = useState(null);
  const [telemetryRecords, setTelemetryRecords] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [predictionData, setPredictionData] = useState(null);
  const [modelInfoData, setModelInfoData] = useState(null);
  const [intelligenceData, setIntelligenceData] = useState(null);

  const [loading, setLoading] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [analyticsLoading, setAnalyticsLoading] = useState(true);
  const [predictionLoading, setPredictionLoading] = useState(true);
  const [intelligenceLoading, setIntelligenceLoading] = useState(true);

  const [error, setError] = useState("");
  const [historyError, setHistoryError] = useState("");
  const [analyticsError, setAnalyticsError] = useState("");
  const [predictionError, setPredictionError] = useState("");
  const [intelligenceError, setIntelligenceError] = useState("");

  const [updated, setUpdated] = useState("");
  const [activePage, setActivePage] = useState("overview");
  const [dateRange, setDateRange] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [showDashboard, setShowDashboard] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const dateFilterBounds = useMemo(() => {
    const startIso = startDate ? `${startDate}T00:00:00` : undefined;
    const endIso = endDate ? `${endDate}T23:59:59` : undefined;
    return { startIso, endIso };
  }, [startDate, endDate]);

  const refreshAll = useCallback(async () => {
    if (isDealershipUser) {
      setLoading(false);
      setHistoryLoading(false);
      setAnalyticsLoading(false);
      setPredictionLoading(false);
      setIntelligenceLoading(false);
      return;
    }

    try {
      const data = await fetchBatteryHealth(vehicleId);
      setError("");
      setBattery(data);
      setUpdated(new Date().toLocaleTimeString());
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to connect to the API"
      );
    } finally {
      setLoading(false);
    }

    try {
      const records = await fetchTelemetryHistory(vehicleId);
      if (!Array.isArray(records)) {
        throw new Error("Invalid historical telemetry response");
      }
      setHistoryError("");
      setTelemetryRecords(records);
    } catch (err) {
      setHistoryError(
        err instanceof Error
          ? err.message
          : "Unable to load historical telemetry"
      );
    } finally {
      setHistoryLoading(false);
    }

    try {
      const analyticsData = await fetchBatteryAnalytics(vehicleId, {
        limit: 200,
        startDate: dateFilterBounds.startIso,
        endDate: dateFilterBounds.endIso,
      });
      setAnalyticsError("");
      setAnalytics(analyticsData);
    } catch (err) {
      setAnalyticsError(
        err instanceof Error
          ? err.message
          : "Unable to load battery analytics"
      );
    } finally {
      setAnalyticsLoading(false);
    }

    try {
      const [predRes, infoRes] = await Promise.all([
        fetchVehiclePredictions(vehicleId),
        fetchModelInfo(),
      ]);
      setPredictionError("");
      setPredictionData(predRes);
      setModelInfoData(infoRes);
    } catch (err) {
      setPredictionError(
        err instanceof Error
          ? err.message
          : "Unable to load AI prediction service"
      );
    } finally {
      setPredictionLoading(false);
    }

    try {
      const intelRes = await fetchAdvancedIntelligence(vehicleId, 200);
      setIntelligenceError("");
      setIntelligenceData(intelRes);
    } catch (err) {
      setIntelligenceError(
        err instanceof Error
          ? err.message
          : "Unable to load advanced intelligence"
      );
    } finally {
      setIntelligenceLoading(false);
    }
  }, [isDealershipUser, vehicleId, dateFilterBounds.startIso, dateFilterBounds.endIso]);

  useEffect(() => {
    let active = true;

    async function poll() {
      if (!active) return;
      await refreshAll();
    }

    poll();
    const timer = window.setInterval(poll, 10000);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [refreshAll]);

  const filteredTelemetryRecords = useMemo(() => {
    if (!startDate && !endDate) return telemetryRecords;
    const startMs = dateFilterBounds.startIso
      ? new Date(dateFilterBounds.startIso).getTime()
      : null;
    const endMs = dateFilterBounds.endIso
      ? new Date(dateFilterBounds.endIso).getTime()
      : null;

    return telemetryRecords.filter((rec) => {
      if (!rec.recorded_at) return false;
      const t = new Date(rec.recorded_at).getTime();
      if (!Number.isFinite(t)) return false;
      if (startMs !== null && t < startMs) return false;
      if (endMs !== null && t > endMs) return false;
      return true;
    });
  }, [telemetryRecords, startDate, endDate, dateFilterBounds]);

  const handleSignOut = useCallback(async () => {
    await logout();
    setConfirmOpen(false);
    setShowDashboard(false);
    setActivePage("overview");
  }, [logout]);

  const handleExportReport = useCallback(
    (recordsToExport = filteredTelemetryRecords) => {
      const reportPayload = {
        platform: "CellCare EV Battery Intelligence (Research Prototype)",
        exported_at: new Date().toISOString(),
        data_notice:
          "Prototype telemetry only; not OEM-certified safety diagnostics.",
        owner: user
          ? { full_name: user.full_name, email: user.email, role: user.role }
          : null,
        battery_health_summary: battery,
        battery_analytics: analytics,
        telemetry_records: recordsToExport,
      };

      triggerDownload(
        `cellcare-battery-report-v${vehicleId}.json`,
        JSON.stringify(reportPayload, null, 2),
        "application/json"
      );
    },
    [analytics, battery, filteredTelemetryRecords, user, vehicleId]
  );

  const handleExportCsv = useCallback(
    (recordsToExport = filteredTelemetryRecords) => {
      const headers = [
        "id",
        "vehicle_id",
        "recorded_at",
        "soc_percentage",
        "voltage_v",
        "current_a",
        "temperature_c",
        "discharge_capacity_ah",
        "cycle_count",
        "rule_status",
      ];
      const rows = recordsToExport.map((rec) =>
        [
          rec.id,
          rec.vehicle_id,
          rec.recorded_at ?? "",
          rec.soc_percentage ?? "",
          rec.voltage_v ?? "",
          rec.current_a ?? "",
          rec.temperature_c ?? "",
          rec.discharge_capacity_ah ?? "",
          rec.cycle_count ?? "",
          rec.battery_analysis?.status ?? "",
        ].join(",")
      );
      const csv = [headers.join(","), ...rows].join("\n");
      triggerDownload(
        `cellcare-telemetry-v${vehicleId}.csv`,
        csv,
        "text/csv;charset=utf-8;"
      );
    },
    [filteredTelemetryRecords, vehicleId]
  );

  const warnings = Array.isArray(battery?.warnings) ? battery.warnings : [];
  const vehicleLabel = battery
    ? `${battery.manufacturer} ${battery.model}`
    : "";

  if (!showDashboard) {
    return (
      <>
        <VehicleWelcomeScreen
          user={user}
          authLoading={authLoading}
          authError={authError}
          onLogin={login}
          onRegister={register}
          onLogout={handleSignOut}
          battery={battery}
          batteryLoading={loading}
          batteryError={error}
          onContinue={() => setConfirmOpen(true)}
        />

        <ConfirmModal
          isOpen={confirmOpen}
          ownerName={user?.full_name}
          vehicleLabel={
            isDealershipUser
              ? user?.dealership_name || "Dealership Fleet"
              : vehicleLabel
          }
          onCancel={() => setConfirmOpen(false)}
          onConfirm={() => {
            setConfirmOpen(false);
            setShowDashboard(true);
          }}
        />
      </>
    );
  }

  if (isDealershipUser) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <DealershipDashboard
          user={user}
          onReturnToWelcome={() => setShowDashboard(false)}
          onSignOut={handleSignOut}
        />
      </Suspense>
    );
  }

  return (
    <OwnerDashboardShell
      user={user}
      warnings={warnings}
      apiError={error}
      apiLoading={loading}
      activePage={activePage}
      onSelectPage={setActivePage}
      onReturnToWelcome={() => setShowDashboard(false)}
      onSignOut={handleSignOut}
    >
      {activePage === "overview" && (
        <OwnerOverview
          user={user}
          battery={battery}
          analytics={analytics}
          telemetryRecords={telemetryRecords}
          loading={loading}
          historyLoading={historyLoading}
          error={error}
          historyError={historyError}
          updated={updated}
          dateRange={dateRange}
          onChangeDateRange={setDateRange}
          onRefresh={refreshAll}
          onExportReport={handleExportReport}
          onNavigate={setActivePage}
        />
      )}

      {activePage === "my-vehicle" && (
        <MyVehicleView
          battery={battery}
          error={error}
          loading={loading}
          onRefresh={refreshAll}
        />
      )}

      {activePage === "live-monitoring" && (
        <LiveMonitoringView
          battery={battery}
          analytics={analytics}
          analyticsLoading={analyticsLoading}
          analyticsError={analyticsError}
          updated={updated}
          loading={loading}
          onRefresh={refreshAll}
        />
      )}

      {activePage === "battery-health" && (
        <BatteryHealthView
          battery={battery}
          analytics={analytics}
          error={error}
        />
      )}

      <Suspense fallback={<RouteFallback />}>
        {activePage === "ai-prediction" && (
          <AiPredictionView
            predictionData={predictionData}
            modelInfoData={modelInfoData}
            loading={predictionLoading}
            error={predictionError}
            onRefresh={refreshAll}
          />
        )}

        {activePage === "range-efficiency" && (
          <RangeEfficiencyView
            intelligence={intelligenceData}
            loading={intelligenceLoading}
            error={intelligenceError}
            onRefresh={refreshAll}
          />
        )}

        {activePage === "charging-intelligence" && (
          <ChargingIntelligenceView
            intelligence={intelligenceData}
            loading={intelligenceLoading}
            error={intelligenceError}
            onRefresh={refreshAll}
          />
        )}

        {activePage === "battery-lifetime" && (
          <BatteryLifetimeView
            intelligence={intelligenceData}
            loading={intelligenceLoading}
            error={intelligenceError}
            onRefresh={refreshAll}
          />
        )}

        {activePage === "regenerative-braking" && (
          <RegenerativeBrakingView
            intelligence={intelligenceData}
            loading={intelligenceLoading}
            error={intelligenceError}
            onRefresh={refreshAll}
          />
        )}

        {activePage === "thermal-management" && (
          <ThermalManagementView
            intelligence={intelligenceData}
            loading={intelligenceLoading}
            error={intelligenceError}
            onRefresh={refreshAll}
          />
        )}

        {activePage === "predictive-maintenance" && (
          <PredictiveMaintenanceView
            intelligence={intelligenceData}
            loading={intelligenceLoading}
            error={intelligenceError}
            onRefresh={refreshAll}
          />
        )}
      </Suspense>

      {activePage === "history-reports" && (
        <HistoryReportsView
          telemetryRecords={filteredTelemetryRecords}
          analytics={analytics}
          battery={battery}
          startDate={startDate}
          endDate={endDate}
          onChangeStartDate={setStartDate}
          onChangeEndDate={setEndDate}
          onExportReport={handleExportReport}
          onExportCsv={handleExportCsv}
        />
      )}

      {activePage === "alerts" && (
        <AlertsView battery={battery} error={error} loading={loading} />
      )}

      {activePage === "settings" && (
        <SettingsView
          user={user}
          onSignOut={handleSignOut}
          onReturnToWelcome={() => setShowDashboard(false)}
        />
      )}
    </OwnerDashboardShell>
  );
}
