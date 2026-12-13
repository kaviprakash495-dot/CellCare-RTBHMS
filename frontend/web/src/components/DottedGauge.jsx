export default function DottedGauge({
  value,
  unit = "%",
  label,
  sublabel,
  tone = "green",
  size = 164,
}) {
  const numeric = Number(value);
  const clamped = Number.isFinite(numeric)
    ? Math.min(100, Math.max(0, numeric))
    : 0;

  const totalDots = 40;
  const activeDots =
    value == null ? 0 : Math.round((clamped / 100) * totalDots);

  const toneColors = {
    green: "#45B88A",
    blue: "#1677D2",
    orange: "#E98C54",
    warning: "#E9B75B",
    critical: "#E47777",
  };
  const activeColor = toneColors[tone] || toneColors.green;

  const center = size / 2;
  const radius = size / 2 - 12;

  const dots = Array.from({ length: totalDots }, (_, idx) => {
    const angle = ((idx / totalDots) * 360 - 90) * (Math.PI / 180);
    const cx = center + radius * Math.cos(angle);
    const cy = center + radius * Math.sin(angle);
    const isActive = idx < activeDots;
    return { idx, cx, cy, isActive };
  });

  return (
    <div className="cc-dotted-gauge" style={{ width: size, height: size }}>
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        role="img"
        aria-label={`${label || "Metric"}: ${value == null ? "Unavailable" : `${clamped}${unit}`}`}
      >
        {dots.map((dot) => (
          <circle
            key={dot.idx}
            cx={dot.cx}
            cy={dot.cy}
            r={dot.isActive ? 3.2 : 2.5}
            fill={dot.isActive ? activeColor : "#E4E0D8"}
            style={{
              transition: "fill 0.25s ease, r 0.25s ease",
            }}
          />
        ))}
      </svg>

      <div className="cc-dotted-gauge-center">
        <strong>
          {value == null ? "--" : Math.round(clamped)}
          {value != null && <span>{unit}</span>}
        </strong>
        {label && <small className="cc-gauge-label">{label}</small>}
        {sublabel && <small className="cc-gauge-sub">{sublabel}</small>}
      </div>
    </div>
  );
}
