import { useState } from "react";
import { useAppState } from "../app/AppStateContext";
import { MonitoringTrendSvg } from "../charts/MonitoringTrendSvg";
import { PageHeader, RiskBadge, ScopeGateNotice } from "../components/Common";
import {
  ENGINEERING_PROCESSES,
  GB_LINE_SAMPLES,
  SOURCE_DOCUMENTS,
  SPATIAL_UNITS,
} from "../domain/guangbaiDataset";

export function MaterialsMonitoringPage() {
  const { scope, setScope, navigate } = useAppState();
  const [selectedDocId, setSelectedDocId] = useState<string>(SOURCE_DOCUMENTS[0].docId);
  const [useS05Rev2, setUseS05Rev2] = useState<boolean>(true);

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
  const selectedDoc =
    SOURCE_DOCUMENTS.find((d) => d.docId === selectedDocId) ?? SOURCE_DOCUMENTS[0];

  return (
    <div className="od-stack" style={{ gap: 12 }}>
      <PageHeader
        title="资料与监测"
        subtitle={`${su?.name} × ${ep?.name}`}
        right={
          <>
            <span className="rf-chip rf-chip--blue">本单元已绑定 18 段 · 含 3 个未绑定段落</span>
            <button
              type="button"
              className="rf-btn rf-btn--sm rf-btn--primary"
              onClick={() => navigate("identification")}
            >
              前往风险识别
            </button>
          </>
        }
      />

      {/* 上半区：工程原件 + 段落范围绑定与正文 */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.35fr)",
          gap: 12,
          alignItems: "stretch",
        }}
      >
        <section className="rf-card rf-card--flush">
          <div
            className="rf-card-head"
            style={{ padding: "11px 14px", margin: 0, borderBottom: "1px solid var(--border)" }}
          >
            <h2 className="rf-card-title">工程原件</h2>
            <span className="rf-chip mono">{SOURCE_DOCUMENTS.length} 份</span>
          </div>

          <div style={{ display: "flex", flexDirection: "column" }}>
            {SOURCE_DOCUMENTS.map((doc) => {
              const active = doc.docId === selectedDoc.docId;
              return (
                <button
                  key={doc.docId}
                  type="button"
                  onClick={() => setSelectedDocId(doc.docId)}
                  style={{
                    textAlign: "left",
                    padding: "8px 13px",
                    borderBottom: "1px solid var(--border)",
                    background: active ? "#f4f8ff" : "#ffffff",
                    borderLeft: active ? "3px solid var(--blue)" : "3px solid transparent",
                  }}
                >
                  <div className="od-row" style={{ justifyContent: "space-between", gap: 8 }}>
                    <span style={{ fontSize: "var(--text-sm)", fontWeight: 600, color: "var(--text)" }}>
                      {doc.title}
                    </span>
                    <span
                      className={`rf-chip ${
                        doc.status === "已解析并绑定"
                          ? "rf-chip--success"
                          : doc.status === "含未绑定段落"
                            ? "rf-chip--blue"
                            : "rf-chip--warn"
                      }`}
                    >
                      {doc.status}
                    </span>
                  </div>
                  <div className="od-cluster" style={{ gap: 8, marginTop: 3, fontSize: 11, color: "var(--text-3)" }}>
                    <span>{doc.category}</span>
                    <span className="mono">
                      {doc.segmentCount > 0
                        ? `已绑 ${doc.boundSegmentCount}/${doc.segmentCount} 段 · 更新 ${doc.updatedAt.slice(5)}`
                        : "尚未上传原件"}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        <section className="rf-card">
          <div className="rf-card-head">
            <div>
              <h2 className="rf-card-title">段落正文与单元绑定</h2>
              <div className="rf-card-sub">{selectedDoc.title}</div>
            </div>
            <span className="rf-chip mono">{selectedDoc.docId}</span>
          </div>

          {selectedDoc.excerptSegments.length === 0 ? (
            <div
              style={{
                padding: "16px",
                background: "var(--risk-2-soft)",
                border: "1px solid var(--risk-2-border)",
                borderRadius: "var(--radius-md)",
              }}
            >
              <div style={{ fontWeight: 600, color: "var(--risk-2-text)", marginBottom: 4 }}>
                缺失资料：《下穿铁路段同步注浆专项方案》
              </div>
              <div style={{ fontSize: "var(--text-xs)", color: "var(--text-2)" }}>
                该单元（GB-EU-02）待项目管理员补传专项方案后即可启动识别，不影响其余评估单元正常开展。
              </div>
            </div>
          ) : (
            <div className="od-stack" style={{ gap: 7 }}>
              {selectedDoc.excerptSegments.map((seg) => (
                <div
                  key={seg.segmentId}
                  style={{
                    padding: "8px 10px",
                    border: "1px solid var(--border)",
                    borderRadius: "var(--radius-sm)",
                    background:
                      seg.bindingState === "已绑定本单元" ? "#ffffff" : "var(--surface-subtle)",
                  }}
                >
                  <div className="od-row" style={{ justifyContent: "space-between", gap: 8 }}>
                    <span className="od-row" style={{ gap: 6 }}>
                      <span className="mono" style={{ fontSize: 11, fontWeight: 700, color: "var(--blue)" }}>
                        {seg.segmentId}
                      </span>
                      <span className="subtle" style={{ fontSize: 11 }}>
                        {seg.pageRef}
                      </span>
                    </span>
                    <span
                      className={`rf-chip ${
                        seg.bindingState === "已绑定本单元" ? "rf-chip--success" : "rf-chip--warn"
                      }`}
                    >
                      {seg.bindingState}
                    </span>
                  </div>
                  <div style={{ fontSize: "var(--text-xs)", color: "var(--text)", marginTop: 4 }}>
                    “{seg.text}”
                  </div>
                  <div className="mono" style={{ marginTop: 4, fontSize: 11, color: "var(--text-3)" }}>
                    绑定单元：{seg.boundUnitIds.length > 0 ? seg.boundUnitIds.join(", ") : "未绑定（将随本单元一并标注读取）"}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* 下半区：GB-LINE-SEC01 监测序列与修订台账 */}
      <section className="rf-card">
        <div className="rf-card-head">
          <div>
            <h2 className="rf-card-title">监测序列与修订台账（GB-LINE-SEC01）</h2>
            <div className="rf-card-sub">
              含 S04 14:06 沉降补录与 S05 16:20 舱压更正（182.0 → 174.0 kPa）
            </div>
          </div>

          <div className="rf-segmented" role="group" aria-label="S05 监测版本对照">
            <button
              type="button"
              className={!useS05Rev2 ? "is-active" : ""}
              onClick={() => setUseS05Rev2(false)}
            >
              16:05 初报（182 kPa）
            </button>
            <button
              type="button"
              className={useS05Rev2 ? "is-active" : ""}
              onClick={() => setUseS05Rev2(true)}
            >
              16:20 更正（174 kPa）
            </button>
          </div>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(0, 1.2fr) minmax(0, 1fr)",
            gap: 14,
            alignItems: "start",
          }}
        >
          <MonitoringTrendSvg compact useS05Rev2={useS05Rev2} />

          <div style={{ border: "1px solid var(--border)", borderRadius: "var(--radius-sm)", overflow: "hidden" }}>
            <table className="rf-table">
              <thead>
                <tr>
                  <th>样本 / 工序</th>
                  <th>采样 / 可用时刻</th>
                  <th>舱压 (kPa)</th>
                  <th>沉降 (mm)</th>
                  <th>评估等级</th>
                </tr>
              </thead>
              <tbody>
                {GB_LINE_SAMPLES.slice(0, 6).map((s) => {
                  const isS05Active =
                    s.sampleKey === "GB-LINE-S05" &&
                    ((useS05Rev2 && s.revision === 2) || (!useS05Rev2 && s.revision === 1));
                  return (
                    <tr
                      key={`${s.sampleKey}-r${s.revision}`}
                      style={{
                        background: isS05Active ? "#f4f8ff" : undefined,
                        opacity:
                          s.sampleKey === "GB-LINE-S05" && !isS05Active ? 0.58 : 1,
                      }}
                    >
                      <td>
                        <div className="mono" style={{ fontWeight: 600, fontSize: 11.5 }}>
                          {s.sampleKey}
                          {s.sampleKey === "GB-LINE-S05" ? `（第${s.revision}版）` : ""}
                        </div>
                        <div className="subtle" style={{ fontSize: 11 }}>
                          {s.stage}
                        </div>
                      </td>
                      <td className="mono" style={{ fontSize: 11 }}>
                        <div>{s.sampledAt}</div>
                        <div className="subtle">可用 {s.availableAt}</div>
                      </td>
                      <td
                        className="mono"
                        style={{
                          fontWeight: s.pressureHit ? 700 : 500,
                          color: s.pressureHit ? "var(--risk-2-text)" : "var(--text)",
                        }}
                      >
                        {s.pressureKpa.toFixed(1)}
                      </td>
                      <td
                        className="mono"
                        style={{
                          fontWeight: s.settlementHit ? 700 : 500,
                          color: s.settlementHit ? "var(--risk-1-dark)" : "var(--text)",
                        }}
                      >
                        {s.settlementMm.toFixed(1)}
                      </td>
                      <td>
                        <div className="od-cluster" style={{ gap: 4 }}>
                          <RiskBadge
                            levelId={s.riskLevelId}
                            ordinal={s.riskLevelOrdinal}
                            compact
                          />
                          {s.jointHit && (
                            <span className="rf-chip rf-chip--danger" style={{ padding: "0 5px", fontSize: 10 }}>
                              联合
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
