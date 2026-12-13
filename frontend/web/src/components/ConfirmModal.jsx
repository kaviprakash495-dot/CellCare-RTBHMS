import { useEffect, useRef } from "react";
import "./ConfirmModal.css";

export default function ConfirmModal({
  isOpen,
  vehicleLabel,
  ownerName,
  onConfirm,
  onCancel,
}) {
  const cancelBtnRef = useRef(null);
  const confirmBtnRef = useRef(null);
  const previousFocusRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;

    previousFocusRef.current = document.activeElement;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    // Move focus into the dialog after mount.
    const focusTimer = window.setTimeout(() => {
      confirmBtnRef.current?.focus();
    }, 20);

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        onCancel();
        return;
      }

      if (event.key === "Tab") {
        const focusable = [cancelBtnRef.current, confirmBtnRef.current].filter(
          Boolean
        );
        if (focusable.length < 2) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];

        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = originalOverflow;
      if (previousFocusRef.current instanceof HTMLElement) {
        previousFocusRef.current.focus();
      }
    };
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  return (
    <div
      className="cc-modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onCancel();
        }
      }}
    >
      <div
        className="cc-modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cc-confirm-title"
        aria-describedby="cc-confirm-desc"
      >
        <div className="cc-modal-badge" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
            <rect x="2.5" y="7" width="16" height="10" rx="2.5" />
            <path d="M20.5 10V14" strokeLinecap="round" />
            <path d="M7 12H13" strokeLinecap="round" />
            <path d="M10 9.5V14.5" strokeLinecap="round" />
          </svg>
        </div>

        <h2 id="cc-confirm-title" className="cc-modal-title">
          Ready to go?
        </h2>

        <p id="cc-confirm-desc" className="cc-modal-desc">
          Your CellCare battery intelligence dashboard is ready. Continue to
          monitor your vehicle&apos;s battery health and performance.
        </p>

        {(ownerName || vehicleLabel) && (
          <div className="cc-modal-summary">
            {ownerName && (
              <div>
                <span>Owner</span>
                <strong>{ownerName}</strong>
              </div>
            )}
            {vehicleLabel && (
              <div>
                <span>Vehicle</span>
                <strong>{vehicleLabel}</strong>
              </div>
            )}
          </div>
        )}

        <div className="cc-modal-actions">
          <button
            ref={cancelBtnRef}
            type="button"
            className="cc-modal-btn cc-modal-btn-secondary"
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            ref={confirmBtnRef}
            type="button"
            className="cc-modal-btn cc-modal-btn-primary"
            onClick={onConfirm}
          >
            Continue to Dashboard <span aria-hidden="true">→</span>
          </button>
        </div>
      </div>
    </div>
  );
}
