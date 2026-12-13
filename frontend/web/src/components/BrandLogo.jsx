export default function BrandLogo({ compact = false }) {
  return (
    <div className="cc-brand">
      <span className="cc-brand-icon" aria-hidden="true">
        <svg viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
          <rect
            x="3"
            y="8"
            width="26"
            height="20"
            rx="6"
            fill="#FFFFFF"
            stroke="#202936"
            strokeWidth="2"
          />
          <path
            d="M31 14.5C32.3807 14.5 33.5 15.6193 33.5 17V19C33.5 20.3807 32.3807 21.5 31 21.5V14.5Z"
            fill="#E98C54"
          />
          <rect x="7" y="12.5" width="4.5" height="11" rx="2" fill="#45B88A" />
          <rect x="13.5" y="12.5" width="4.5" height="11" rx="2" fill="#1677D2" />
          <path
            d="M21 18L22.6 15.2L24.2 20.4L25.6 18"
            stroke="#E98C54"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <span className="cc-brand-text">
        <span className="cc-brand-name">CellCare</span>
        {!compact && (
          <span className="cc-brand-tagline">Monitor. Predict. Protect.</span>
        )}
      </span>
    </div>
  );
}
