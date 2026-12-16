import React, { useState } from "react";
import { useAppState } from "../app/AppStateContext";
import { TraceChainList } from "../charts/TraceChainInspector";
import { PageHeader, RiskBadge } from "../components/Common";
import { Icon } from "../components/Icons";
import { RISK_RECORDS, TRACE_CHAINS } from "../domain/guangbaiDataset";

export function TracePage() {
  const { selectedTraceRecordId, setSelectedTraceRecordId, navigate } = useAppState();
  const [activeSegIndex, setActiveSegIndex] = useState<number>(5);

  const traceTargets = RISK_RECORDS.filter(
    (r) => r.recordId === "R-GB-001" || r.recordId === "R-GB-005",
  );
  const currentRecord =
    traceTargets.find((r) => r.recordId === selectedTraceRecordId) ?? traceTargets[0];
  const segments = TRACE_CHAINS[currentRecord.recordId] ?? TRACE_CHAINS["R-GB-001"];
  const activeSeg = segments.find((s) => s.index === activeSegIndex) ?? segments[0];
  const provedCount = segments.filter((s) => s.proved).length;

  return (
    <div className="od-stack" style={{ gap: 12 }}>
      <PageHeader
        title="风险详情与追溯"
        right={
          <>
            <span className="rf-chip rf-chip--success">
              <Icon name="check" size={12} />
              可证明链边：{provedCount} / 8 段
            </span>
            <button
              type="button"
              className="rf-btn rf-btn--sm"
              onClick={() => navigate("quality")}
            >
              质量评估摘要
            </button>
          </>
        }
      />

      {/* 三栏主从布局 */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "226px minmax(0, 1.38fr) minmax(0, 0.94fr)",
          gap: 12,
          alignItems: "start",
        }}
      >
        {/* 左侧主体切换 */}
        <section className="rf-card" style={{ padding: 10 }}>
          <div style={{ fontSize: "var(--text-xs)", fontWeight: 600, color: "var(--text-2)", marginBottom: 8 }}>
            风险记录列表
          </div>
          <div className="od-stack" style={{ gap: 8 }}>
            {traceTargets.map((rec) => {
              const active = rec.recordId === currentRecord.recordId;
              const cnt = (TRACE_CHAINS[rec.recordId] ?? []).filter((s) => s.proved).length;
              return (
                <button
                  key={rec.recordId}
                  type="button"
                  onClick={() => {
                    setSelectedTraceRecordId(rec.recordId);
                    setActiveSegIndex(rec.recordId === "R-GB-001" ? 5 : 6);
                  }}
                  style={{
                    textAlign: "left",
                    padding: "10px 11px",
                    borderRadius: "var(--radius-md)",
                    border: active ? "1.5px solid var(--blue)" : "1px solid var(--border)",
                    background: active ? "#f4f8ff" : "#ffffff",
                  }}
                >
                  <div className="od-row" style={{ justifyContent: "space-between", marginBottom: 4 }}>
                    <span className="mono" style={{ fontSize: 11.5, fontWeight: 700, color: "var(--blue)" }}>
                      {rec.recordId}
                    </span>
                    <RiskBadge levelId={rec.riskLevelId} ordinal={rec.riskLevelOrdinal} compact />
                  </div>
                  <div style={{ fontSize: "var(--text-xs)", fontWeight: 600, lineHeight: "17px" }}>
                    {rec.title}
                  </div>
                  <div className="subtle mono" style={{ fontSize: 10.5, marginTop: 4 }}>
                    可证明链边：{cnt} / 8 段
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* 中栏：1–8 编号追溯链 */}
        <section className="rf-card">
          <div className="rf-card-head">
            <div>
              <h2 className="rf-card-title">{currentRecord.title}</h2>
              <div className="rf-card-sub mono">
                {currentRecord.recordId}@v1 · {currentRecord.generalizedProcessNodeId}
              </div>
            </div>
            <RiskBadge
              levelId={currentRecord.riskLevelId}
              ordinal={currentRecord.riskLevelOrdinal}
            />
          </div>

          <TraceChainList
            segments={segments}
            activeIndex={activeSeg.index}
            onSelect={setActiveSegIndex}
          />
        </section>

        {/* 右栏：选中段详情 + 冻结版本重放核对 */}
        <div className="od-stack" style={{ gap: 12 }}>
          <section className="rf-card">
            <div className="rf-card-head">
              <div>
                <div className="od-cluster" style={{ gap: 6, marginBottom: 4 }}>
                  <span className="rf-chip rf-chip--blue mono">第 {activeSeg.index} 段</span>
                  <span className={`rf-chip ${activeSeg.proved ? "rf-chip--success" : ""}`}>
                    {activeSeg.proved ? "链边已证明" : "暂无链边"}
                  </span>
                </div>
                <h2 className="rf-card-title">{activeSeg.name}</h2>
              </div>
            </div>

            <div style={{ fontSize: "var(--text-sm)", fontWeight: 600, marginBottom: 4 }}>
              {activeSeg.title}
            </div>
            <div style={{ fontSize: "var(--text-xs)", color: "var(--text-2)", marginBottom: 10 }}>
              {activeSeg.subtitle}
            </div>

            <div
              style={{
                padding: "10px 11px",
                background: "var(--surface-subtle)",
                border: "1px solid var(--border)",
                borderRadius: "var(--radius-sm)",
              }}
            >
              <div className="rf-kv-grid" style={{ fontSize: "var(--text-xs)" }}>
                <span className="rf-kv-key">对象引用</span>
                <span className="rf-kv-val mono">{activeSeg.entityRef}</span>
                {activeSeg.frozenVersion && (
                  <>
                    <span className="rf-kv-key">冻结版本</span>
                    <span className="rf-kv-val mono">{activeSeg.frozenVersion}</span>
                  </>
                )}
                {activeSeg.details.map(([k, v]) => (
                  <React.Fragment key={k}>
                    <span className="rf-kv-key">{k}</span>
                    <span className="rf-kv-val">{v}</span>
                  </React.Fragment>
                ))}
              </div>
            </div>
          </section>

          <section className="rf-card">
            <div className="rf-card-head">
              <h2 className="rf-card-title">冻结版本重放核对</h2>
              <span className="rf-chip rf-chip--success">结果一致</span>
            </div>
            <div className="rf-kv-grid" style={{ fontSize: 11.5 }}>
              <span className="rf-kv-key">输入快照</span>
              <span className="rf-kv-val mono">SNAP-GB-S03（188.0 kPa / 5.4 mm）</span>
              <span className="rf-kv-key">适用规则集</span>
              <span className="rf-kv-val mono">广白区间规则配置集 v1</span>
              <span className="rf-kv-key">风险矩阵</span>
              <span className="rf-kv-val mono">广白 5×5 矩阵 v2</span>
              <span className="rf-kv-key">权重配置</span>
              <span className="rf-kv-val mono">权重集 v1（60% / 40% / 100%）</span>
              <span className="rf-kv-key">核对结论</span>
              <span className="rf-kv-val mono" style={{ color: "var(--success-text)", fontWeight: 700 }}>
                P = 3.00 · C = 8.00 → 较大风险 · L3
              </span>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
