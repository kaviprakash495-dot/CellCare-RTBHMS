import { useEffect, useState } from "react";
import BrandLogo from "./BrandLogo";
import TopNav from "./TopNav";
import {
  OWNER_NAVIGATION,
  OWNER_NAV_GROUPS,
} from "../config/ownerNavigation";
import "./OwnerDashboardShell.css";

function NavIcon({ id }) {
  switch (id) {
    case "overview":
      return (
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7">
          <rect x="3" y="3" width="6" height="6" rx="1.5" />
          <rect x="11" y="3" width="6" height="6" rx="1.5" />
          <rect x="3" y="11" width="6" height="6" rx="1.5" />
          <rect x="11" y="11" width="6" height="6" rx="1.5" />
        </svg>
      );
    case "my-vehicle":
      return (
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7">
          <path
            d="M3.5 11.5L5 7.2C5.3 6.4 6 5.8 6.9 5.8H13.1C14 5.8 14.7 6.4 15 7.2L16.5 11.5M3.5 11.5H16.5M3.5 11.5V14.5C3.5 15.1 3.9 15.5 4.5 15.5H5.5C6.1 15.5 6.5 15.1 6.5 14.5V13.8H13.5V14.5C13.5 15.1 13.9 15.5 14.5 15.5H15.5C16.1 15.5 16.5 15.1 16.5 14.5V11.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "live-monitoring":
      return (
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7">
          <path
            d="M2.5 10H5.5L7.5 5.5L10.5 14.5L12.8 8.5L14.5 10H17.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "battery-health":
      return (
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7">
          <rect x="2.5" y="6" width="13" height="8" rx="2" />
          <path d="M17.5 8.5V11.5" strokeLinecap="round" />
          <path d="M6.5 10H11.5" strokeLinecap="round" />
        </svg>
      );
    case "range-efficiency":
      return (
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7">
          <path d="M4 14A7 7 0 1 1 16 14" strokeLinecap="round" />
          <path d="M10 11L13.5 7.5" strokeLinecap="round" />
        </svg>
      );
    case "charging-intelligence":
      return (
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7">
          <path d="M11 3L5.5 11H10L9 17L14.5 9H10L11 3Z" strokeLinejoin="round" />
        </svg>
      );
    case "battery-lifetime":
      return (
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7">
          <circle cx="10" cy="10" r="6.8" />
          <path d="M10 6.2V10L12.6 11.8" strokeLinecap="round" />
        </svg>
      );
    case "ai-prediction":
      return (
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7">
          <path d="M10 2.8L11.7 7.3L16.2 9L11.7 10.7L10 15.2L8.3 10.7L3.8 9L8.3 7.3L10 2.8Z" strokeLinejoin="round" />
        </svg>
      );
    case "regenerative-braking":
      return (
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7">
          <path d="M4.5 9A5.8 5.8 0 0 1 14.8 6.2" strokeLinecap="round" />
          <path d="M15.5 11A5.8 5.8 0 0 1 5.2 13.8" strokeLinecap="round" />
          <path d="M13 6.5H15.5V4" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M7 13.5H4.5V16" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "thermal-management":
      return (
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7">
          <path
            d="M10 3.2A2.2 2.2 0 0 0 7.8 5.4V11A3.4 3.4 0 1 0 12.2 11V5.4A2.2 2.2 0 0 0 10 3.2Z"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "predictive-maintenance":
      return (
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7">
          <path
            d="M12.5 4.2A3.6 3.6 0 0 0 9.4 9.5L4.4 14.5A1.3 1.3 0 0 0 6.2 16.3L11.2 11.3A3.6 3.6 0 0 0 16.3 7.8L14 10.1L12.1 8.2L14.4 5.9A3.5 3.5 0 0 0 12.5 4.2Z"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "history-reports":
      return (
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7">
          <rect x="4" y="3.2" width="12" height="13.6" rx="2" />
          <path d="M7 7.5H13M7 10.5H13M7 13.5H10.5" strokeLinecap="round" />
        </svg>
      );
    case "alerts":
      return (
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7">
          <path d="M10 3.5L16.8 15.5H3.2L10 3.5Z" strokeLinejoin="round" />
          <path d="M10 8.2V11.2" strokeLinecap="round" />
          <circle cx="10" cy="13.3" r="0.7" fill="currentColor" stroke="none" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7">
          <circle cx="10" cy="10" r="2.6" />
          <path
            d="M10 3.3V5M10 15V16.7M3.3 10H5M15 10H16.7M5.3 5.3L6.5 6.5M13.5 13.5L14.7 14.7M14.7 5.3L13.5 6.5M6.5 13.5L5.3 14.7"
            strokeLinecap="round"
          />
        </svg>
      );
  }
}

export default function OwnerDashboardShell({
  user,
  warnings = [],
  apiError = "",
  apiLoading = false,
  activePage,
  onSelectPage,
  onReturnToWelcome,
  onSignOut,
  children,
}) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    function onKeyDown(e) {
      if (e.key === "Escape") setMobileMenuOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [mobileMenuOpen]);

  const topQuickNav =
    activePage === "my-vehicle"
      ? "vehicle"
      : activePage === "battery-health" || activePage === "live-monitoring"
        ? "telemetry"
        : activePage === "alerts"
          ? "alerts"
          : "overview";

  function handleTopSelect(navId) {
    if (navId === "overview") onSelectPage("overview");
    if (navId === "vehicle") onSelectPage("my-vehicle");
    if (navId === "telemetry") onSelectPage("battery-health");
    if (navId === "alerts") onSelectPage("alerts");
  }

  function selectAndClose(pageId) {
    onSelectPage(pageId);
    setMobileMenuOpen(false);
  }

  return (
    <div className="cc-shell-root">
      <div className="cc-shell-topbar">
        <div className="cc-shell-topbar-inner">
          <button
            type="button"
            className="cc-mobile-menu-btn"
            aria-label="Open owner navigation menu"
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((prev) => !prev)}
          >
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M3.5 5.5H16.5M3.5 10H16.5M3.5 14.5H16.5" strokeLinecap="round" />
            </svg>
          </button>

          <div className="cc-shell-topnav-wrap">
            <TopNav
              user={user}
              warnings={warnings}
              apiError={apiError}
              activeNav={topQuickNav}
              onSelectNav={handleTopSelect}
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
          aria-label="Owner Navigation"
        >
          <div className="cc-sidebar-mobile-head">
            <BrandLogo compact />
            <button
              type="button"
              className="cc-drawer-close"
              aria-label="Close navigation menu"
              onClick={() => setMobileMenuOpen(false)}
            >
              ×
            </button>
          </div>

          <div className="cc-sidebar-scroll">
            {OWNER_NAV_GROUPS.map((group) => {
              const items = OWNER_NAVIGATION.filter(
                (item) => item.group === group
              );
              return (
                <div className="cc-nav-group" key={group}>
                  <p className="cc-nav-group-label">{group}</p>
                  <nav className="cc-nav-list">
                    {items.map((item) => {
                      const active = activePage === item.id;
                      const badgeCount =
                        item.id === "alerts" && warnings.length > 0
                          ? warnings.length
                          : 0;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          className={`cc-owner-nav-item ${active ? "is-active" : ""}`}
                          aria-current={active ? "page" : undefined}
                          onClick={() => selectAndClose(item.id)}
                        >
                          <span className="cc-nav-icon" aria-hidden="true">
                            <NavIcon id={item.id} />
                          </span>
                          <span className="cc-nav-label">{item.label}</span>
                          {badgeCount > 0 && (
                            <span className="cc-nav-alert-count">
                              {badgeCount}
                            </span>
                          )}
                          {item.status === "upcoming" && (
                            <span className="cc-nav-soon-pill">Soon</span>
                          )}
                        </button>
                      );
                    })}
                  </nav>
                </div>
              );
            })}
          </div>

          <div className="cc-sidebar-bottom">
            <div className={`cc-sidebar-conn ${apiError ? "is-offline" : ""}`}>
              <span className="cc-conn-dot" aria-hidden="true" />
              <div>
                <strong>
                  {apiLoading
                    ? "Connecting..."
                    : apiError
                      ? "Backend offline"
                      : "Telemetry active"}
                </strong>
                <span>10s auto-refresh · Prototype</span>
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

        <main className="cc-shell-main">{children}</main>
      </div>
    </div>
  );
}
