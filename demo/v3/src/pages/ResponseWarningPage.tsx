import { useState } from "react";
import { useAppState } from "../app/AppStateContext";
import { EvidenceDisclosure, PageHeader, RiskBadge, ScopeGateNotice } from "../components/Common";
import { Icon } from "../components/Icons";
import { RESPONSE_MEASURES } from "../domain/guangbaiDataset";

export function ResponseWarningPage() {
  const { scope, setScope, navigate, showToast } = useAppState();
  const [feedbackLogged, setFeedbackLogged] = useState(false);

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

  return (
    <div className="od-stack" style={{ gap: 12 }}>
      <PageHeader
        title="处置与预警"
        right={
          <>
            <button
              type="button"
              className="rf-btn rf-btn--sm"
              onClick={() => navigate("decisions")}
            >
              前往决定队列
            </button>
            <button
              type="button"
              className="rf-btn rf-btn--sm rf-btn--primary"
              onClick={() => navigate("trace", { traceRecordId: "R-GB-001" })}
            >
              查看追溯链
            </button>
          </>
        }
      />

      {/* 顶部预警条 */}
      <section
        className="rf-card"
        style={{
          borderColor: "var(--risk-2-border)",
          background: "#fffaf5",
        }}
      >
        <div className="od-row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
          <div className="od-cluster" style={{ gap: 8 }}>
            <span className="rf-chip rf-chip--danger">双指标联合预警 · 生效中</span>
            <RiskBadge levelId="level-3" ordinal={3} />
            <span style={{ fontWeight: 600, fontSize: "var(--text-sm)" }}>
              WARN-GB-20260512-01 · 下穿铁路段 × 盾构掘进（R-GB-001）
            </span>
          </div>
          <div className="od-cluster" style={{ gap: 6 }}>
            <span className="rf-chip rf-chip--success">陈工已确认接管 · 12:06</span>
            <span className="rf-chip mono">DTASK-GB-20260512-01</span>
          </div>
        </div>
        <div style={{ fontSize: "var(--text-xs)", color: "var(--text-2)", marginTop: 6 }}>
          触发依据：GB-LINE-S03 累计地表沉降 <strong>5.4 mm</strong>（≥5.0 mm）且泥水压力{" "}
          <strong>188.0 kPa</strong>（&gt;180 kPa）。
        </div>
      </section>

      {/* 主区双栏 */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1.28fr) minmax(0, 1fr)",
          gap: 12,
          alignItems: "start",
        }}
      >
        <section className="rf-card">
          <div className="rf-card-head">
            <div>
              <h2 className="rf-card-title">处置建议与约束校验</h2>
              <div className="rf-card-sub mono">DPOS-GB-20260512-01@v1</div>
            </div>
            <span className="rf-chip rf-chip--success">适用 / 资源 / 禁忌校验通过</span>
          </div>

          <div className="od-stack" style={{ gap: 12 }}>
            {RESPONSE_MEASURES.map((m) => {
              const pct = Math.round((m.progressDone / m.progressTotal) * 100);
              return (
                <div
                  key={m.measureId}
                  style={{
                    padding: "11px 13px",
                    border: "1px solid var(--border)",
                    borderRadius: "var(--radius-md)",
                    background: "var(--surface-subtle)",
                  }}
                >
                  <div className="od-row" style={{ justifyContent: "space-between", gap: 8 }}>
                    <div className="od-row" style={{ gap: 8 }}>
                      <span className="rf-chip rf-chip--blue mono">{m.measureId}</span>
                      <span style={{ fontWeight: 600, fontSize: "var(--text-sm)" }}>{m.title}</span>
                    </div>
                    <span className="rf-chip rf-chip--blue">
                      进度 {m.progressDone}/{m.progressTotal} {m.unit}
                    </span>
                  </div>

                  <div
                    style={{
                      marginTop: 8,
                      height: 6,
                      borderRadius: 99,
                      background: "var(--border)",
                      overflow: "hidden",
                    }}
                  >
                    <div
                      style={{
                        width: `${pct}%`,
                        height: "100%",
                        background: pct >= 100 ? "var(--success)" : "var(--blue)",
                      }}
                    />
                  </div>

                  <ol
                    style={{
                      margin: "8px 0",
                      paddingLeft: 18,
                      fontSize: "var(--text-xs)",
                      color: "var(--text)",
                    }}
                  >
                    {m.steps.map((st, idx) => (
                      <li key={idx} style={{ marginBottom: 2 }}>
                        {st}
                      </li>
                    ))}
                  </ol>

                  <div
                    className="od-grid"
                    style={{ ["--od-cols" as string]: 3, gap: 6, marginTop: 8 }}
                  >
                    {(
                      [
                        ["适用条件", m.checks.applicability],
                        ["资源要求", m.checks.resources],
                        ["禁忌核查", m.checks.contraindications],
                      ] as const
                    ).map(([label, chk]) => (
                      <div
                        key={label}
                        style={{
                          padding: "6px 8px",
                          background: "#ffffff",
                          border: "1px solid #b7e4d3",
                          borderRadius: "var(--radius-sm)",
                          fontSize: 11,
                        }}
                      >
                        <div
                          className="od-row"
                          style={{ gap: 4, color: "var(--success-text)", fontWeight: 600 }}
                        >
                          <Icon name="check" size={12} />
                          <span>{label}</span>
                        </div>
                        <div style={{ color: "var(--text-2)", marginTop: 2, lineHeight: "15px" }}>
                          {chk.note}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div style={{ fontSize: 11, color: "var(--text-3)", marginTop: 7 }}>
                    完成条件：{m.completionCriteria}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 右栏：执行反馈 + 偏差与校准 */}
        <div className="od-stack" style={{ gap: 12 }}>
          <section className="rf-card">
            <div className="rf-card-head">
              <h2 className="rf-card-title">执行登记与现场反馈</h2>
              <span className="rf-chip rf-chip--review">执行中</span>
            </div>

            <div className="od-stack" style={{ gap: 8 }}>
              <div
                style={{
                  padding: "9px 11px",
                  background: "var(--surface-subtle)",
                  border: "1px solid var(--border)",
                  borderRadius: "var(--radius-sm)",
                  fontSize: "var(--text-xs)",
                }}
              >
                <div className="od-row" style={{ justifyContent: "space-between", marginBottom: 4 }}>
                  <strong>复测反馈 · GB-LINE-S05（16:20）</strong>
                  <span className="rf-chip rf-chip--success">已关联措施</span>
                </div>
                <div className="muted">
                  舱压更正回落至 <strong>174.0 kPa</strong>（≤180 kPa），累计沉降 7.7 mm；操作员林工已上传当班巡查与复测台账。
                </div>
              </div>

              <div className="od-row" style={{ gap: 8 }}>
                <button
                  type="button"
                  className="rf-btn rf-btn--sm rf-btn--primary"
                  onClick={() => {
                    setFeedbackLogged(true);
                    showToast("已登记本班现场执行反馈");
                  }}
                >
                  {feedbackLogged ? "已登记本班反馈 ✓" : "登记执行反馈"}
                </button>
                <button
                  type="button"
                  className="rf-btn rf-btn--sm"
                  onClick={() => navigate("assessment")}
                >
                  发起重评
                </button>
              </div>
            </div>
          </section>

          <section className="rf-card">
            <div className="rf-card-head">
              <h2 className="rf-card-title">偏差记录与校准建议</h2>
              <span className="rf-chip rf-chip--warn">1 项偏差</span>
            </div>

            <table className="rf-table" style={{ marginBottom: 10 }}>
              <thead>
                <tr>
                  <th>时点 / 指标</th>
                  <th>原值 / 初报</th>
                  <th>补录 / 更正</th>
                  <th>偏差</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>
                    <div className="mono" style={{ fontWeight: 600 }}>S04 · 沉降</div>
                    <div className="subtle" style={{ fontSize: 11 }}>14:06 补录</div>
                  </td>
                  <td className="mono">缺测</td>
                  <td className="mono">7.0 mm</td>
                  <td>
                    <span className="rf-chip rf-chip--blue">补录留证</span>
                  </td>
                </tr>
                <tr>
                  <td>
                    <div className="mono" style={{ fontWeight: 600 }}>S05 · 舱压</div>
                    <div className="subtle" style={{ fontSize: 11 }}>16:20 更正</div>
                  </td>
                  <td className="mono">182.0 kPa</td>
                  <td className="mono">174.0 kPa</td>
                  <td>
                    <span className="rf-chip rf-chip--warn mono">-8.0 kPa</span>
                  </td>
                </tr>
              </tbody>
            </table>

            <div
              style={{
                padding: "9px 11px",
                background: "#f4f8ff",
                border: "1px solid var(--blue-border)",
                borderRadius: "var(--radius-sm)",
                fontSize: "var(--text-xs)",
              }}
            >
              <div className="od-row" style={{ justifyContent: "space-between", marginBottom: 4 }}>
                <strong style={{ color: "var(--blue)" }}>校准建议 · CAL-GB-20260512-01@v1</strong>
                <span className="rf-chip rf-chip--review">待管理员批准</span>
              </div>
              <div className="muted">
                建议将富水砂层与下穿段舱压复核窗口由每 2 小时收紧为每 1 小时，经审批后生成新版本规则配置。
              </div>
              <EvidenceDisclosure
                label="查看依据"
                rows={[
                  ["偏差记录", "DEV-GB-S05（初报 182.0 kPa vs 更正 174.0 kPa）"],
                  ["提交人", "林工 · 2026-05-12 16:28"],
                ]}
              />
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
