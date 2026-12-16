import { useState } from "react";
import { useAppState } from "../app/AppStateContext";
import { IdentificationStageStrip } from "../charts/IdentificationStageStrip";
import { EvidenceDisclosure, PageHeader, RiskBadge, ScopeGateNotice } from "../components/Common";
import {
  ENGINEERING_PROCESSES,
  EVALUATION_UNITS,
  RETRIEVAL_HITS,
  RISK_RECORDS,
  SPATIAL_UNITS,
} from "../domain/guangbaiDataset";

export function IdentificationPage() {
  const { scope, setScope, navigate, showToast } = useAppState();
  const [showAllScope, setShowAllScope] = useState(false);

  if (!scope.spatialUnitId || !scope.engineeringProcessId) {
    return (
      <ScopeGateNotice
        onSelectDefault={() =>
          setScope({
            spatialUnitId: "GB-SU-02",
            engineeringProcessId: "GB-EP-01",
            allScopeReadOnly: false,
          })
        }
      />
    );
  }

  const su = SPATIAL_UNITS.find((s) => s.spatialUnitId === scope.spatialUnitId);
  const ep = ENGINEERING_PROCESSES.find(
    (p) => p.engineeringProcessId === scope.engineeringProcessId,
  );
  const preflightUnits = EVALUATION_UNITS.filter((u) =>
    ["GB-EU-01", "GB-EU-02", "GB-EU-04", "GB-EU-06"].includes(u.unitId),
  );

  const visibleRisks = showAllScope
    ? RISK_RECORDS
    : RISK_RECORDS.filter(
        (r) =>
          r.spatialUnitId === scope.spatialUnitId &&
          r.engineeringProcessId === scope.engineeringProcessId,
      );

  return (
    <div className="od-stack" style={{ gap: 12 }}>
      <PageHeader
        title="风险识别"
        subtitle={`${su?.name} × ${ep?.name}`}
        right={
          <>
            <span className="rf-chip rf-chip--blue mono">RUN-GB-20260512-01 · 已完成</span>
            <button
              type="button"
              className="rf-btn rf-btn--sm rf-btn--primary"
              onClick={() => showToast("已完成按单元预检：具备条件单元可独立启动，缺资料单元保持未启动")}
            >
              启动识别预检
            </button>
          </>
        }
      />

      {/* 按评估单元启动预检 */}
      <section className="rf-card">
        <div className="rf-card-head">
          <h2 className="rf-card-title">按评估单元启动预检</h2>
          <span className="rf-chip mono">输入快照 SNAP-IDENT-GB-01</span>
        </div>

        <div className="od-grid" style={{ ["--od-cols" as string]: 4, gap: 10 }}>
          {preflightUnits.map((u) => {
            const unitSu = SPATIAL_UNITS.find((s) => s.spatialUnitId === u.spatialUnitId);
            const unitEp = ENGINEERING_PROCESSES.find(
              (p) => p.engineeringProcessId === u.engineeringProcessId,
            );
            const ready = u.readiness === "已具备条件";
            return (
              <div
                key={u.unitId}
                style={{
                  padding: "9px 11px",
                  borderRadius: "var(--radius-sm)",
                  border: ready ? "1px solid var(--border)" : "1px solid var(--risk-2-border)",
                  background: ready ? "var(--surface-subtle)" : "var(--risk-2-soft)",
                }}
              >
                <div className="od-row" style={{ justifyContent: "space-between", marginBottom: 4 }}>
                  <span className="mono" style={{ fontSize: 11, fontWeight: 700, color: "var(--text)" }}>
                    {u.unitId}
                  </span>
                  <span className={`rf-chip ${ready ? "rf-chip--success" : "rf-chip--warn"}`}>
                    {ready ? "可启动" : "未启动"}
                  </span>
                </div>
                <div style={{ fontSize: "var(--text-xs)", fontWeight: 600 }}>
                  {unitSu?.name} × {unitEp?.name}
                </div>
                <div style={{ fontSize: 11, color: "var(--text-2)", marginTop: 3 }}>
                  {ready
                    ? `已绑 ${u.boundSegmentsCount} 段 · ${u.mechanismRefs.length} 条适用机理`
                    : u.missingItems.map((m) => `缺${m.name}`).join("；")}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 识别运行阶段进度 */}
      <section className="rf-card">
        <div className="rf-card-head">
          <h2 className="rf-card-title">本次识别运行进度</h2>
          <span className="rf-chip rf-chip--success">6 / 6 阶段完成</span>
        </div>
        <IdentificationStageStrip />
      </section>

      {/* 下半区双栏：标准化风险记录 + 知识检索命中依据 */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1.45fr) minmax(0, 1fr)",
          gap: 12,
          alignItems: "start",
        }}
      >
        <section className="rf-card rf-card--flush">
          <div
            className="rf-card-head"
            style={{ padding: "11px 14px", margin: 0, borderBottom: "1px solid var(--border)" }}
          >
            <h2 className="rf-card-title">标准化风险记录</h2>
            <label
              className="od-row"
              style={{ fontSize: "var(--text-xs)", color: "var(--text-2)", cursor: "pointer" }}
            >
              <input
                type="checkbox"
                checked={showAllScope}
                onChange={(e) => setShowAllScope(e.target.checked)}
              />
              <span>全部范围（只读）</span>
            </label>
          </div>

          <table className="rf-table">
            <thead>
              <tr>
                <th>风险事件与摘要</th>
                <th style={{ width: 132 }}>工程工序 / 泛化工序</th>
                <th style={{ width: 96 }}>机理 / 置信度</th>
                <th style={{ width: 108 }}>状态</th>
              </tr>
            </thead>
            <tbody>
              {visibleRisks.map((rec) => {
                const recEp = ENGINEERING_PROCESSES.find(
                  (p) => p.engineeringProcessId === rec.engineeringProcessId,
                );
                return (
                  <tr key={rec.recordId}>
                    <td>
                      <div className="od-cluster" style={{ gap: 6, marginBottom: 3 }}>
                        <span className="mono" style={{ fontWeight: 700, color: "var(--blue)" }}>
                          {rec.recordId}
                        </span>
                        <RiskBadge
                          levelId={rec.riskLevelId}
                          ordinal={rec.riskLevelOrdinal}
                          compact
                        />
                      </div>
                      <div style={{ fontWeight: 600, fontSize: "var(--text-sm)" }}>{rec.title}</div>
                      <div style={{ fontSize: "var(--text-xs)", color: "var(--text-2)", marginTop: 2 }}>
                        {rec.summary}
                      </div>
                      <EvidenceDisclosure
                        label="查看依据"
                        rows={[
                          ["资料段标识", rec.sourceSegmentIds.join(" · ")],
                          ["识别批次", rec.runId],
                          ["关联监测指标", rec.monitoringIndicators.join("、")],
                        ]}
                      />
                    </td>
                    <td>
                      <div style={{ fontWeight: 500, fontSize: "var(--text-xs)" }}>{recEp?.name}</div>
                      <div className="mono subtle" style={{ fontSize: 10.5, marginTop: 2 }}>
                        {rec.generalizedProcessNodeId}
                      </div>
                    </td>
                    <td>
                      <div style={{ fontSize: "var(--text-xs)", fontWeight: 500 }}>{rec.mechanismType}</div>
                      <div className="mono" style={{ fontSize: 11, color: "var(--blue)", marginTop: 2 }}>
                        置信度 {rec.confidence.toFixed(2)}
                      </div>
                    </td>
                    <td>
                      <div className="od-stack" style={{ gap: 5 }}>
                        <span
                          className={`rf-chip ${
                            rec.acceptStatus === "已验收生效"
                              ? "rf-chip--success"
                              : rec.acceptStatus === "待补证定级"
                                ? "rf-chip--warn"
                                : "rf-chip--review"
                          }`}
                        >
                          {rec.acceptStatus}
                        </span>
                        <button
                          type="button"
                          className="rf-btn rf-btn--sm"
                          onClick={() => navigate("assessment")}
                        >
                          进入评估
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        {/* 知识检索命中依据 */}
        <section className="rf-card">
          <div className="rf-card-head">
            <h2 className="rf-card-title">知识检索命中依据</h2>
            <span className="rf-card-sub">向量 + BM25 融合排序</span>
          </div>

          <div className="od-stack" style={{ gap: 9 }}>
            {RETRIEVAL_HITS.map((hit) => (
              <div
                key={hit.mechanismId}
                style={{
                  padding: "9px 11px",
                  border: "1px solid var(--border)",
                  borderRadius: "var(--radius-sm)",
                  background: hit.rank <= 2 ? "#f9fbff" : "var(--surface-subtle)",
                }}
              >
                <div className="od-row" style={{ justifyContent: "space-between" }}>
                  <span className="od-row" style={{ gap: 6 }}>
                    <span className="rf-chip rf-chip--blue mono">#{hit.rank}</span>
                    <span style={{ fontWeight: 600, fontSize: "var(--text-sm)" }}>
                      {hit.mechanismType}
                    </span>
                  </span>
                  <span className="mono" style={{ fontWeight: 700, color: "var(--blue)" }}>
                    {hit.fusedScore.toFixed(2)}
                  </span>
                </div>

                <div className="od-stack" style={{ gap: 4, marginTop: 6 }}>
                  <div className="od-row" style={{ fontSize: 11 }}>
                    <span style={{ width: 58, color: "var(--text-3)" }}>向量语义</span>
                    <div
                      style={{
                        flex: 1,
                        height: 6,
                        borderRadius: 99,
                        background: "var(--surface-muted)",
                        overflow: "hidden",
                      }}
                    >
                      <div
                        style={{
                          width: `${hit.vectorScore * 100}%`,
                          height: "100%",
                          background: "var(--blue)",
                        }}
                      />
                    </div>
                    <span className="mono" style={{ width: 32, textAlign: "right" }}>
                      {hit.vectorScore.toFixed(2)}
                    </span>
                  </div>
                  <div className="od-row" style={{ fontSize: 11 }}>
                    <span style={{ width: 58, color: "var(--text-3)" }}>关键词匹配</span>
                    <div
                      style={{
                        flex: 1,
                        height: 6,
                        borderRadius: 99,
                        background: "var(--surface-muted)",
                        overflow: "hidden",
                      }}
                    >
                      <div
                        style={{
                          width: `${hit.bm25Score * 100}%`,
                          height: "100%",
                          background: "#64748b",
                        }}
                      />
                    </div>
                    <span className="mono" style={{ width: 32, textAlign: "right" }}>
                      {hit.bm25Score.toFixed(2)}
                    </span>
                  </div>
                </div>

                <div className="mono subtle" style={{ fontSize: 10.5, marginTop: 5 }}>
                  {hit.mechanismId} · 适用工序：{hit.processNodes.join(" / ")}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
