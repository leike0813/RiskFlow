import { presentRiskLevel } from "../theme/riskPresentation";

interface DonutSegment {
  readonly ordinal: number;
  readonly levelId: string;
  readonly label: string;
  readonly count: number;
}

export function RiskDistributionDonut({
  segments,
  centerValue,
  centerLabel,
}: {
  segments: readonly DonutSegment[];
  centerValue: string;
  centerLabel: string;
}) {
  const total = segments.reduce((acc, s) => acc + s.count, 0) || 1;
  const r = 44;
  const circumference = 2 * Math.PI * r;
  let offset = 0;

  return (
    <div className="od-row" style={{ gap: 18, alignItems: "center" }}>
      <svg
        width="120"
        height="120"
        viewBox="0 0 120 120"
        style={{ flex: "none" }}
        role="img"
        aria-label="风险等级分布环形图"
      >
        <circle cx="60" cy="60" r={r} fill="none" stroke="var(--surface-muted)" strokeWidth="14" />
        {segments.map((seg) => {
          if (seg.count <= 0) return null;
          const pres = presentRiskLevel({ levelId: seg.levelId, ordinal: seg.ordinal });
          const len = (seg.count / total) * circumference;
          const dashOffset = -offset;
          offset += len;
          return (
            <circle
              key={seg.levelId}
              cx="60"
              cy="60"
              r={r}
              fill="none"
              stroke={pres.solid}
              strokeWidth="14"
              strokeDasharray={`${Math.max(0, len - 1.5)} ${circumference}`}
              strokeDashoffset={dashOffset}
              transform="rotate(-90 60 60)"
            />
          );
        })}
        <text
          x="60"
          y="58"
          textAnchor="middle"
          fontSize="20"
          fontWeight="700"
          fontFamily="var(--font-mono)"
          fill="var(--text)"
        >
          {centerValue}
        </text>
        <text x="60" y="74" textAnchor="middle" fontSize="10.5" fill="var(--text-3)">
          {centerLabel}
        </text>
      </svg>

      <div className="od-stack" style={{ flex: 1, gap: 6 }}>
        {segments.map((seg) => {
          const pres = presentRiskLevel({ levelId: seg.levelId, ordinal: seg.ordinal });
          const pct = Math.round((seg.count / total) * 100);
          return (
            <div
              key={seg.levelId}
              className="od-row"
              style={{ justifyContent: "space-between", fontSize: "var(--text-xs)" }}
            >
              <span className="od-row" style={{ gap: 6 }}>
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 2,
                    background: pres.solid,
                    display: "inline-block",
                  }}
                />
                <span style={{ color: "var(--text)" }}>{seg.label}</span>
              </span>
              <span className="mono" style={{ color: "var(--text-2)" }}>
                <strong>{seg.count}</strong>（{pct}%）
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
