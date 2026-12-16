import type { TraceSegment } from "../domain/types";

/**
 * F5 八段全链路追溯检查器（直接承袭 .scratch/simplify-risk-workflow/full-view-admin-prototype
 * 竖向 1–8 编号链视觉基因，并增强点击联动与冻结版本展示）
 */
export function TraceChainList({
  segments,
  activeIndex,
  onSelect,
}: {
  segments: readonly TraceSegment[];
  activeIndex: number;
  onSelect: (index: number) => void;
}) {
  return (
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      {segments.map((seg, i) => {
        const isActive = seg.index === activeIndex;
        return (
          <div key={seg.index} style={{ position: "relative" }}>
            {i < segments.length - 1 && (
              <div
                style={{
                  position: "absolute",
                  left: 20,
                  top: 32,
                  bottom: -6,
                  width: 1.5,
                  background: seg.proved && segments[i + 1].proved ? "#bfd4f6" : "var(--border)",
                  zIndex: 0,
                }}
              />
            )}
            <button
              type="button"
              onClick={() => onSelect(seg.index)}
              style={{
                position: "relative",
                zIndex: 1,
                width: "100%",
                textAlign: "left",
                display: "flex",
                alignItems: "flex-start",
                gap: 10,
                padding: "7px 10px",
                borderRadius: "var(--radius-md)",
                border: isActive
                  ? "1.5px solid var(--blue)"
                  : seg.proved
                    ? "1px solid var(--border)"
                    : "1px dashed var(--border-strong)",
                background: isActive
                  ? "#f4f8ff"
                  : seg.proved
                    ? "#ffffff"
                    : "var(--surface-subtle)",
                transition: "border-color 120ms ease, background 120ms ease",
              }}
            >
              <span
                className="mono"
                style={{
                  width: 20,
                  height: 20,
                  borderRadius: "50%",
                  flex: "none",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 10.5,
                  fontWeight: 700,
                  marginTop: 1,
                  background: seg.proved ? "var(--blue)" : "#a1a1aa",
                  color: "#ffffff",
                }}
              >
                {seg.index}
              </span>

              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="od-row" style={{ justifyContent: "space-between", gap: 8 }}>
                  <div className="od-row" style={{ gap: 6, minWidth: 0, overflow: "hidden" }}>
                    <span
                      className="od-nowrap"
                      style={{ fontSize: "var(--text-xs)", fontWeight: 600, color: "var(--text)" }}
                    >
                      {seg.name}
                    </span>
                    <span className="mono subtle od-truncate" style={{ fontSize: 10.5 }}>
                      {seg.entityRef}
                    </span>
                  </div>
                  {seg.frozenVersion && (
                    <span
                      className="rf-chip mono"
                      style={{
                        fontSize: 10,
                        padding: "0 5px",
                        flex: "none",
                      }}
                    >
                      {seg.frozenVersion}
                    </span>
                  )}
                </div>
                <div
                  className="od-truncate"
                  style={{
                    fontSize: "var(--text-xs)",
                    color: seg.proved ? "var(--text)" : "var(--text-3)",
                    marginTop: 1,
                    fontWeight: seg.proved ? 500 : 400,
                  }}
                >
                  {seg.title}
                </div>
                <div className="od-truncate" style={{ fontSize: 10.5, color: "var(--text-3)" }}>
                  {seg.subtitle}
                </div>
              </div>
            </button>
          </div>
        );
      })}
    </div>
  );
}
