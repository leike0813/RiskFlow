import { IDENTIFICATION_STAGES } from "../domain/guangbaiDataset";
import { Icon } from "../components/Icons";

/**
 * 简洁的 6 步识别运行阶段进度条（不渲染虚构耗时与底层框架架构图）
 */
export function IdentificationStageStrip() {
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(6, minmax(0, 1fr))",
        gap: 8,
      }}
    >
      {IDENTIFICATION_STAGES.map((stage) => (
        <div
          key={stage.stepNo}
          style={{
            padding: "8px 10px",
            borderRadius: "var(--radius-sm)",
            border: "1px solid var(--border)",
            background: "var(--surface-subtle)",
            display: "flex",
            flexDirection: "column",
            gap: 3,
          }}
        >
          <div className="od-row" style={{ justifyContent: "space-between", gap: 6 }}>
            <span className="mono" style={{ fontSize: 11, fontWeight: 700, color: "var(--blue)" }}>
              0{stage.stepNo}
            </span>
            <span
              className="od-row"
              style={{ gap: 3, fontSize: 10.5, fontWeight: 600, color: "var(--success-text)" }}
            >
              <Icon name="check" size={11} />
              <span>{stage.status}</span>
            </span>
          </div>
          <div style={{ fontSize: "var(--text-xs)", fontWeight: 600, color: "var(--text)" }}>
            {stage.name}
          </div>
          <div style={{ fontSize: 11, color: "var(--text-2)" }}>{stage.outputSummary}</div>
        </div>
      ))}
    </div>
  );
}
