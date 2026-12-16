import { useAppState } from "../app/AppStateContext";
import { PageHeader } from "../components/Common";
import {
  PROJECT_INFO,
  QUALITY_BATCH_RECORDS,
  QUALITY_METRICS,
} from "../domain/guangbaiDataset";

/**
 * F7 质量评估摘要：严格对齐生产 apps/web/src/quality/QualityPage.tsx 的七项指标形态。
 * 已独立复算的 4 项展示真实分子/分母；待独立盲审裁决的 3 项如实标为「待独立标注复核」，不编造数值。
 */
export function QualityPage() {
  const { navigate } = useAppState();

  return (
    <div className="od-stack" style={{ gap: 14 }}>
      <PageHeader
        title="质量评估摘要"
        right={
          <button
            type="button"
            className="rf-btn rf-btn--sm"
            onClick={() => navigate("trace", { traceRecordId: "R-GB-001" })}
          >
            查看全链路追溯
          </button>
        }
      />

      {/* 合成样本口径标注（按规范在质量页显式保留） */}
      <div
        className="rf-card"
        style={{
          padding: "10px 14px",
          background: "#f4f8ff",
          borderColor: "var(--blue-border)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <div style={{ fontSize: "var(--text-xs)", color: "var(--text)" }}>
          <strong>样本口径：</strong>
          {PROJECT_INFO.sampleNotice} · 当前展示广白区间案例包端到端验证的七项质量指标，未完成独立标注裁决项如实标为待复核。
        </div>
        <span className="rf-chip rf-chip--blue">{PROJECT_INFO.sampleNotice}</span>
      </div>

      {/* 七项质量评估指标明细表（严格对齐 QualityPage.tsx） */}
      <section className="rf-card rf-card--flush">
        <div
          className="rf-card-head"
          style={{ padding: "11px 16px", margin: 0, borderBottom: "1px solid var(--border)" }}
        >
          <h2 className="rf-card-title">七项质量评估指标</h2>
          <span className="rf-chip mono">4 项已计算 · 3 项待独立标注复核</span>
        </div>

        <table className="rf-table">
          <thead>
            <tr>
              <th style={{ width: 156 }}>质量指标</th>
              <th style={{ width: 150 }}>当前结果</th>
              <th style={{ width: 200 }}>核验分母 / 范围</th>
              <th>口径说明</th>
            </tr>
          </thead>
          <tbody>
            {QUALITY_METRICS.map((m) => (
              <tr key={m.id}>
                <td style={{ fontWeight: 600, color: "var(--text)" }}>{m.name}</td>
                <td>
                  {m.status === "computed" ? (
                    <span
                      className="mono"
                      style={{
                        fontSize: 15,
                        fontWeight: 700,
                        color: "var(--success-text)",
                      }}
                    >
                      {m.valueText}
                    </span>
                  ) : (
                    <span className="rf-chip">{m.valueText}</span>
                  )}
                </td>
                <td className="mono" style={{ fontSize: "var(--text-xs)", color: "var(--text-2)" }}>
                  {m.ratioText}
                </td>
                <td style={{ fontSize: "var(--text-xs)", color: "var(--text-2)" }}>{m.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* 质量评估报告批次记录 */}
      <section className="rf-card rf-card--flush">
        <div
          className="rf-card-head"
          style={{ padding: "11px 16px", margin: 0, borderBottom: "1px solid var(--border)" }}
        >
          <h2 className="rf-card-title">质量评估报告记录</h2>
          <span className="rf-chip mono">{QUALITY_BATCH_RECORDS.length} 份</span>
        </div>

        <table className="rf-table">
          <thead>
            <tr>
              <th>报告编号与说明</th>
              <th style={{ width: 210 }}>验证数据集</th>
              <th style={{ width: 140 }}>样本属性</th>
              <th style={{ width: 140 }}>生成时间</th>
            </tr>
          </thead>
          <tbody>
            {QUALITY_BATCH_RECORDS.map((r) => (
              <tr key={r.reportId}>
                <td>
                  <div style={{ fontWeight: 600, fontSize: "var(--text-sm)" }}>{r.label}</div>
                  <div className="mono subtle" style={{ fontSize: 11, marginTop: 2 }}>
                    {r.reportId} · {r.computedCount}
                  </div>
                </td>
                <td className="mono" style={{ fontSize: "var(--text-xs)" }}>
                  {r.datasetRef}
                </td>
                <td>
                  <span className="rf-chip rf-chip--blue">{r.sampleKind}</span>
                </td>
                <td className="mono" style={{ fontSize: "var(--text-xs)" }}>
                  {r.createdAt}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
