import "./KpiCard.css";

/** KPI 指标卡：label + 大数字 + 可选单位、说明与小标签 */
export function KpiCard({
  label,
  value,
  unit,
  tag,
  meta,
  tone = "default",
}: {
  label: string;
  value: string | number;
  unit?: string | undefined;
  tag?: string | undefined;
  meta?: string | undefined;
  tone?: "default" | "risk" | "warn" | "blue" | undefined;
}) {
  const tagClass =
    tone === "risk"
      ? " kpi-tag--risk"
      : tone === "warn"
        ? " kpi-tag--warn"
        : tone === "blue"
          ? " kpi-tag--blue"
          : "";
  return (
    <section className="kpi-card">
      <div className="kpi-top">
        <div className="kpi-label">{label}</div>
        {tag && <span className={`kpi-tag${tagClass}`}>{tag}</span>}
      </div>
      <div className="kpi-main">
        <span className="kpi-value">{value}</span>
        {unit && <span className="kpi-unit">{unit}</span>}
      </div>
      {meta && <div className="kpi-meta">{meta}</div>}
    </section>
  );
}
