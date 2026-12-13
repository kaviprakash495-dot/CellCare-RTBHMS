import { useEffect, useRef, useState } from "react";
import BrandLogo from "./BrandLogo";
import "./TopNav.css";

function getInitials(fullName) {
  if (!fullName || typeof fullName !== "string") return "";
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

const NAV_ITEMS = [
  {
    id: "overview",
    label: "Overview",
    icon: (
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7">
        <rect x="3" y="3" width="6" height="6" rx="1.5" />
        <rect x="11" y="3" width="6" height="6" rx="1.5" />
        <rect x="3" y="11" width="6" height="6" rx="1.5" />
        <rect x="11" y="11" width="6" height="6" rx="1.5" />
      </svg>
    ),
  },
  {
    id: "vehicle",
    label: "Vehicle",
    icon: (
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7">
        <path
          d="M3.5 11.5L5 7.2C5.3 6.4 6 5.8 6.9 5.8H13.1C14 5.8 14.7 6.4 15 7.2L16.5 11.5M3.5 11.5H16.5M3.5 11.5V14.5C3.5 15.1 3.9 15.5 4.5 15.5H5.5C6.1 15.5 6.5 15.1 6.5 14.5V13.8H13.5V14.5C13.5 15.1 13.9 15.5 14.5 15.5H15.5C16.1 15.5 16.5 15.1 16.5 14.5V11.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    id: "telemetry",
    label: "Battery Health",
    icon: (
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7">
        <rect x="2.5" y="6" width="13" height="8" rx="2" />
        <path d="M17.5 8.5V11.5" strokeLinecap="round" />
        <path d="M6.5 10H11.5" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    id: "alerts",
    label: "Alerts",
    icon: (
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7">
        <path
          d="M10 3.5L16.8 15.5H3.2L10 3.5Z"
          strokeLinejoin="round"
        />
        <path d="M10 8.2V11.2" strokeLinecap="round" />
        <circle cx="10" cy="13.3" r="0.7" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
];

export default function TopNav({
  user,
  warnings = [],
  apiError = "",
  activeNav = "vehicle",
  onSelectNav,
  onSignOut,
  onRequestAuth,
}) {
  const [openMenu, setOpenMenu] = useState(null);
  const navRef = useRef(null);

  useEffect(() => {
    function handleOutsideClick(event) {
      if (navRef.current && !navRef.current.contains(event.target)) {
        setOpenMenu(null);
      }
    }
    function handleEscape(event) {
      if (event.key === "Escape") {
        setOpenMenu(null);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, []);

  const alertCount = warnings.length + (apiError ? 1 : 0);
  const initials = getInitials(user?.full_name);

  return (
    <header className="cc-topnav" ref={navRef}>
      <a
        href="#welcome"
        className="cc-topnav-brand"
        onClick={(e) => {
          e.preventDefault();
          onSelectNav?.("vehicle");
        }}
        aria-label="CellCare home"
      >
        <BrandLogo />
      </a>

      <nav className="cc-topnav-pills" aria-label="Primary quick navigation">
        {NAV_ITEMS.map((item) => {
          const isActive = activeNav === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`cc-pill-icon ${isActive ? "is-active" : ""}`}
              title={item.label}
              aria-label={item.label}
              aria-current={isActive ? "page" : undefined}
              onClick={() => onSelectNav?.(item.id)}
            >
              {item.icon}
            </button>
          );
        })}
      </nav>

      <div className="cc-topnav-actions">
        <div className="cc-popover-anchor">
          <button
            type="button"
            className="cc-icon-btn"
            aria-label={`Notifications (${alertCount})`}
            aria-expanded={openMenu === "notifications"}
            onClick={() =>
              setOpenMenu((prev) =>
                prev === "notifications" ? null : "notifications"
              )
            }
          >
            <svg
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              aria-hidden="true"
            >
              <path
                d="M5.5 8.5C5.5 6 7.5 4 10 4C12.5 4 14.5 6 14.5 8.5V12L16 14H4L5.5 12V8.5Z"
                strokeLinejoin="round"
              />
              <path d="M8.5 15.8C8.9 16.5 9.4 16.8 10 16.8C10.6 16.8 11.1 16.5 11.5 15.8" strokeLinecap="round" />
            </svg>
            {alertCount > 0 && (
              <span className="cc-notif-dot" aria-hidden="true" />
            )}
          </button>

          {openMenu === "notifications" && (
            <div className="cc-popover cc-notif-popover" role="region" aria-label="Notifications">
              <div className="cc-popover-head">
                <strong>Battery Notifications</strong>
                <span className="cc-badge-muted">
                  {alertCount > 0 ? `${alertCount} active` : "All clear"}
                </span>
              </div>
              {apiError && (
                <div className="cc-notif-item is-critical">
                  <span className="cc-notif-indicator" />
                  <div>
                    <strong>Telemetry connection issue</strong>
                    <p>{apiError}</p>
                  </div>
                </div>
              )}
              {warnings.length > 0 ? (
                warnings.map((w, idx) => (
                  <div className="cc-notif-item is-warning" key={`${w}-${idx}`}>
                    <span className="cc-notif-indicator" />
                    <div>
                      <strong>Monitoring rule alert</strong>
                      <p>{w}</p>
                    </div>
                  </div>
                ))
              ) : !apiError ? (
                <div className="cc-notif-empty">
                  No active warnings from the battery monitoring rules.
                </div>
              ) : null}
            </div>
          )}
        </div>

        <div className="cc-popover-anchor">
          <button
            type="button"
            className={`cc-avatar-btn ${user ? "is-signed-in" : ""}`}
            aria-label={user ? `Profile menu for ${user.full_name}` : "Sign in"}
            aria-expanded={openMenu === "profile"}
            onClick={() =>
              setOpenMenu((prev) => (prev === "profile" ? null : "profile"))
            }
          >
            {initials || (
              <svg
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                aria-hidden="true"
              >
                <circle cx="10" cy="7.2" r="3" />
                <path
                  d="M4.5 16C5.5 13.5 7.5 12.2 10 12.2C12.5 12.2 14.5 13.5 15.5 16"
                  strokeLinecap="round"
                />
              </svg>
            )}
          </button>

          {openMenu === "profile" && (
            <div className="cc-popover cc-profile-popover" role="region" aria-label="Account profile">
              {user ? (
                <>
                  <div className="cc-profile-meta">
                    <strong>{user.full_name}</strong>
                    <span>{user.email}</span>
                    <span className="cc-role-pill">
                      {user.role === "dealership" ? "Dealership Team" : "EV Owner"}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="cc-popover-action"
                    onClick={() => {
                      setOpenMenu(null);
                      onSignOut?.();
                    }}
                  >
                    Sign out
                  </button>
                </>
              ) : (
                <>
                  <div className="cc-profile-meta">
                    <strong>Not signed in</strong>
                    <span>Sign in to load your vehicle owner profile.</span>
                  </div>
                  <button
                    type="button"
                    className="cc-popover-action is-primary"
                    onClick={() => {
                      setOpenMenu(null);
                      onRequestAuth?.();
                    }}
                  >
                    Sign in / Create account
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
