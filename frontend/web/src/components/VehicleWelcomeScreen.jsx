import { useRef, useState } from "react";
import TopNav from "./TopNav";
import "./VehicleWelcomeScreen.css";

const formatValue = (value, digits = 0) =>
  value === null || value === undefined
    ? "--"
    : Number.isFinite(Number(value))
      ? Number(value).toFixed(digits)
      : value;

export default function VehicleWelcomeScreen({
  user,
  authLoading,
  authError,
  onLogin,
  onRegister,
  onLogout,
  battery,
  batteryLoading,
  batteryError,
  onContinue,
}) {
  const [authMode, setAuthMode] = useState("login");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("owner");
  const [dealershipName, setDealershipName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const authFormRef = useRef(null);

  const isDealership = user?.role === "dealership";
  const warnings = Array.isArray(battery?.warnings) ? battery.warnings : [];
  const vehicleTitle = isDealership
    ? user.dealership_name || "Dealership Service Fleet"
    : battery
      ? `${battery.manufacturer} ${battery.model}`
      : batteryLoading
        ? "Connecting to vehicle..."
        : "Vehicle unavailable";

  const connectionLabel = isDealership
    ? "Service Portal Ready"
    : batteryLoading
      ? "Connecting"
      : batteryError
        ? "Backend offline"
        : "Connected";

  const connectionTone = isDealership
    ? "is-online"
    : batteryLoading
      ? "is-pending"
      : batteryError
        ? "is-offline"
        : "is-online";

  async function handleAuthSubmit(event) {
    event.preventDefault();
    setFormError("");
    setSubmitting(true);
    try {
      if (authMode === "register") {
        await onRegister({
          full_name: fullName,
          email,
          password,
          role,
          ...(role === "dealership" && dealershipName.trim()
            ? { dealership_name: dealershipName.trim() }
            : {}),
        });
      } else {
        await onLogin({ email, password });
      }
      setPassword("");
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Authentication failed"
      );
    } finally {
      setSubmitting(false);
    }
  }

  function focusAuthForm() {
    authFormRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  return (
    <div className="cc-welcome-page">
      <TopNav
        user={user}
        warnings={warnings}
        apiError={batteryError}
        activeNav="vehicle"
        onSelectNav={() => {
          if (user) {
            onContinue();
          } else {
            focusAuthForm();
          }
        }}
        onSignOut={onLogout}
        onRequestAuth={focusAuthForm}
      />

      <main className="cc-welcome-main">
        <section className="cc-vehicle-card" aria-label="Selected Electric Vehicle">
          <div className="cc-vehicle-card-header">
            <div className="cc-vehicle-meta-group">
              <span className="cc-vehicle-pill">{vehicleTitle}</span>
              <span className={`cc-status-pill ${connectionTone}`}>
                <span className="cc-status-dot" aria-hidden="true" />
                {connectionLabel}
              </span>
              <span className="cc-proto-pill">SIMULATED TELEMETRY</span>
            </div>

            <div className="cc-capacity-badge">
              <span>Battery Capacity</span>
              <strong>
                {battery?.battery_capacity_kwh != null
                  ? `${battery.battery_capacity_kwh} kWh`
                  : "Unavailable"}
              </strong>
            </div>
          </div>

          <div className="cc-vehicle-visual">
            <img
              src="/cellcare-ev-reference.jpg"
              alt={
                battery
                  ? `${battery.manufacturer} ${battery.model} electric vehicle`
                  : "Electric vehicle preview"
              }
            />
          </div>

          <div className="cc-vehicle-footer">
            <div className="cc-quick-stat">
              <span>State of Charge</span>
              <strong>
                {battery?.soc_percentage != null
                  ? `${formatValue(battery.soc_percentage, 0)}%`
                  : "--"}
              </strong>
            </div>
            <div className="cc-quick-stat">
              <span>State of Health</span>
              <strong className="is-blue">
                {battery?.soh_percentage != null
                  ? `${formatValue(battery.soh_percentage, 0)}%`
                  : "--"}
              </strong>
            </div>
            <div className="cc-quick-stat">
              <span>Pack Temp</span>
              <strong>
                {battery?.temperature_c != null
                  ? `${formatValue(battery.temperature_c, 1)} °C`
                  : "--"}
              </strong>
            </div>
          </div>
        </section>

        <section className="cc-owner-section" aria-live="polite">
          {authLoading ? (
            <div className="cc-owner-ready">
              <p className="cc-owner-supporting">
                Checking authenticated owner profile...
              </p>
            </div>
          ) : user ? (
            <div className="cc-owner-ready">
              <h1 className="cc-owner-title">Welcome, {user.full_name}</h1>
              <p className="cc-owner-supporting">
                {user.role === "dealership"
                  ? `${user.dealership_name || "Dealership Fleet Workspace"} is ready for multi-vehicle battery diagnostics.`
                  : "Your electric vehicle is ready for intelligent battery monitoring."}
              </p>
              <div className="cc-continue-row">
                <button
                  type="button"
                  className="cc-continue-btn"
                  onClick={onContinue}
                >
                  Continue <span aria-hidden="true">→</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="cc-auth-card" ref={authFormRef}>
              <div className="cc-auth-header">
                <div>
                  <h1>Sign in to CellCare</h1>
                  <p>
                    Authenticate your owner profile to personalize vehicle monitoring.
                  </p>
                </div>
                <div className="cc-auth-tabs" role="tablist" aria-label="Authentication mode">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={authMode === "login"}
                    className={authMode === "login" ? "is-active" : ""}
                    onClick={() => {
                      setAuthMode("login");
                      setFormError("");
                    }}
                  >
                    Sign in
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={authMode === "register"}
                    className={authMode === "register" ? "is-active" : ""}
                    onClick={() => {
                      setAuthMode("register");
                      setFormError("");
                    }}
                  >
                    Create account
                  </button>
                </div>
              </div>

              <form className="cc-auth-form" onSubmit={handleAuthSubmit}>
                {authMode === "register" && (
                  <>
                    <label className="cc-field cc-field-full">
                      <span>Full Name</span>
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={120}
                        placeholder="Enter your full name"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        autoComplete="name"
                      />
                    </label>

                    <label className="cc-field">
                      <span>Account Role</span>
                      <select
                        className="cc-select-input"
                        value={role}
                        onChange={(e) => setRole(e.target.value)}
                      >
                        <option value="owner">EV Owner</option>
                        <option value="dealership">Dealership / Service Team</option>
                      </select>
                    </label>

                    {role === "dealership" && (
                      <label className="cc-field">
                        <span>Dealership / Service Name</span>
                        <input
                          type="text"
                          maxLength={140}
                          placeholder="e.g. CellCare Metro Service"
                          value={dealershipName}
                          onChange={(e) => setDealershipName(e.target.value)}
                        />
                      </label>
                    )}
                  </>
                )}

                <label className="cc-field">
                  <span>Email Address</span>
                  <input
                    type="email"
                    required
                    placeholder="name@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="email"
                  />
                </label>

                <label className="cc-field">
                  <span>Password</span>
                  <input
                    type="password"
                    required
                    minLength={6}
                    placeholder={
                      authMode === "register"
                        ? "Minimum 6 characters"
                        : "Enter your password"
                    }
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete={
                      authMode === "register" ? "new-password" : "current-password"
                    }
                  />
                </label>

                {(formError || authError) && (
                  <p className="cc-auth-error" role="alert">
                    {formError || authError}
                  </p>
                )}

                <div className="cc-auth-submit-row">
                  <button
                    type="submit"
                    className="cc-continue-btn"
                    disabled={submitting}
                  >
                    {submitting
                      ? "Authenticating..."
                      : authMode === "register"
                        ? "Create Profile & Continue →"
                        : "Sign In →"}
                  </button>
                </div>
              </form>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
