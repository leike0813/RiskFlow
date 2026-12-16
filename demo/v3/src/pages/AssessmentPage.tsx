import React, { useState } from "react";
import { useAppState } from "../app/AppStateContext";
import { RiskMatrixSvg, type MatrixHighlightPoint } from "../charts/RiskMatrixSvg";
import { EvidenceDisclosure, PageHeader, RiskBadge, ScopeGateNotice } from "../components/Common";
import { ASSESSMENT_PROFILES } from "../domain/guangbaiDataset";

export function AssessmentPage() {
  const { scope, setScope, navigate } = useAppState();
  const [profileId, setProfileId] = useState<string>(ASSESSMENT_PROFILES[0].profileId);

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

  const profile =
    ASSESSMENT_PROFILES.find((p) => p.profileId === profileId) ?? ASSESSMENT_PROFILES[0];

  const matrixPoints: MatrixHighlightPoint[] =
    profile.profileId === "s05-revision"
      ? [
          { id: "s05-r1", label: "S05初报", pBandIndex: 2, cBandIndex: 1, muted: true },
          { id: "s05-r2", label: "S05更正", pBandIndex: 1, cBandIndex: 1, active: true },
        ]
      : [
          {
            id: profile.profileId,
            label: profile.recordId.replace("R-GB-", "R"),
            pBandIndex: profile.pBandIndex,
            cBandIndex: profile.cBandIndex,
            active: true,
          },
          { id: "s04-ref", label: "S04", pBandIndex: 4, cBandIndex: 1 },
          { id: "s01-ref", label: "S01", pBandIndex: 1, cBandIndex: 0 },
        ];

  return (
    <div className="od-stack" style={{ gap: 12 }}>
      <PageHeader
        title="风险评估"
        right={
          <>
            <button
              type="button"
              className="rf-btn rf-btn--sm"
              onClick={() => navigate("trace", { traceRecordId: "R-GB-001" })}
            >
              查看追溯链
            </button>
            <button
              type="button"
              className="rf-btn rf-btn--sm rf-btn--primary"
              onClick={() => navigate("response")}
            >
              进入处置与预警
            </button>
          </>
        }
      />

      {/* 评估记录切换条 */}
      <div className="rf-card" style={{ padding: "9px 14px" }}>
        <div className="od-row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
          <div className="rf-segmented" role="tablist" aria-label="切换评估记录">
            {ASSESSMENT_PROFILES.map((item) => (
              <button
                key={item.profileId}
                type="button"
                role="tab"
                aria-selected={item.profileId === profile.profileId}
                className={item.profileId === profile.profileId ? "is-active" : ""}
                onClick={() => setProfileId(item.profileId)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <span className="rf-chip mono">{profile.assessmentRecordId}</span>
        </div>
      </div>

      {/* 主区双栏 */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1.32fr) minmax(0, 1fr)",
          gap: 12,
          alignItems: "start",
        }}
      >
        <div className="od-stack" style={{ gap: 12 }}>
          {/* 风险等级结论卡 */}
          <section className="rf-card">
            <div className="od-row" style={{ justifyContent: "space-between", marginBottom: 8 }}>
              <div className="od-cluster" style={{ gap: 8 }}>
                <RiskBadge levelId={profile.riskLevelId} ordinal={profile.riskLevelOrdinal} />
                <span className="rf-chip rf-chip--blue mono">{profile.ratedRatio}</span>
                <span className="rf-chip mono">{profile.sampleKey}</span>
              </div>
              <span className="mono" style={{ fontSize: 12, fontWeight: 700, color: "var(--text)" }}>
                P = {profile.pScore.toFixed(2)} · C = {profile.cScore.toFixed(1)}
              </span>
            </div>

            <div style={{ fontSize: "var(--text-lg)", fontWeight: 600, marginBottom: 6 }}>
              {profile.riskTitle}
            </div>

            <div
              className="mono"
              style={{
                padding: "8px 10px",
                background: "var(--surface-subtle)",
                border: "1px solid var(--border)",
                borderRadius: "var(--radius-sm)",
                fontSize: 11.5,
                color: "var(--text)",
              }}
            >
              {profile.formulaText}
            </div>

            <div style={{ fontSize: "var(--text-xs)", color: "var(--text-2)", marginTop: 6 }}>
              可接受上限对照：{profile.acceptedMaximumLabel}
            </div>

            {profile.boundaryNote && (
              <div
                style={{
                  marginTop: 8,
                  padding: "8px 10px",
                  background: "var(--blue-soft)",
                  border: "1px solid var(--blue-border)",
                  borderRadius: "var(--radius-sm)",
                  fontSize: "var(--text-xs)",
                  color: "var(--text)",
                }}
              >
                {profile.boundaryNote}
              </div>
            )}
          </section>

          {/* 逐指标评分明细 */}
          <section className="rf-card rf-card--flush">
            <div
              className="rf-card-head"
              style={{ padding: "11px 14px", margin: 0, borderBottom: "1px solid var(--border)" }}
            >
              <h2 className="rf-card-title">指标取值与量化评分</h2>
              <span className="rf-chip mono">3 项指标</span>
            </div>

            <table className="rf-table">
              <thead>
                <tr>
                  <th>评估指标</th>
                  <th style={{ width: 108 }}>实际取值</th>
                  <th style={{ width: 62 }}>得分</th>
                  <th>适用规则与来源</th>
                </tr>
              </thead>
              <tbody>
                {profile.indicators.map((ind) => (
                  <tr key={ind.indicatorId}>
                    <td>
                      <div style={{ fontWeight: 600, fontSize: "var(--text-xs)" }}>{ind.name}</div>
                      <div className="od-cluster" style={{ gap: 5, marginTop: 3 }}>
                        <span className="rf-chip" style={{ padding: "0 5px", fontSize: 10.5 }}>
                          {ind.dimension}
                        </span>
                        <span className="subtle" style={{ fontSize: 11 }}>
                          {ind.weightLabel}
                        </span>
                      </div>
                    </td>
                    <td>
                      <div className="mono" style={{ fontWeight: 600, fontSize: "var(--text-xs)" }}>
                        {ind.rawValue}
                      </div>
                      <span
                        className={`rf-chip ${
                          ind.state === "实测取值"
                            ? "rf-chip--success"
                            : ind.state === "资料事实"
                              ? "rf-chip--blue"
                              : "rf-chip--warn"
                        }`}
                        style={{ marginTop: 3, padding: "0 5px", fontSize: 10 }}
                      >
                        {ind.state}
                      </span>
                    </td>
                    <td className="mono" style={{ fontWeight: 700, fontSize: 15, color: "var(--blue)" }}>
                      {ind.score === null ? "暂评" : ind.score}
                    </td>
                    <td>
                      <div style={{ fontSize: "var(--text-xs)" }}>{ind.thresholdOrRule}</div>
                      <EvidenceDisclosure
                        label="回到原文"
                        rows={[
                          ["来源引用", ind.sourceRef],
                          ["摘录内容", ind.excerpt],
                        ]}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>

        {/* 右栏：5×5 P/C 风险矩阵 + 预警判定 + 冻结版本引用 */}
        <div className="od-stack" style={{ gap: 12 }}>
          <section className="rf-card">
            <div className="rf-card-head">
              <div>
                <h2 className="rf-card-title">5×5 P/C 风险矩阵</h2>
                <div className="rf-card-sub">广白 5×5 矩阵 v2</div>
              </div>
              <span className="rf-chip rf-chip--blue mono">
                (P{profile.pBandIndex + 1}, C{profile.cBandIndex + 1})
              </span>
            </div>
            <RiskMatrixSvg mode="live" compact points={matrixPoints} />
          </section>

          <section className="rf-card">
            <div className="rf-card-head">
              <h2 className="rf-card-title">监测预警阈值判定</h2>
            </div>
            <div className="od-stack" style={{ gap: 7 }}>
              {profile.warningTriggers.map((wt) => (
                <div
                  key={wt.label}
                  className="od-row"
                  style={{
                    justifyContent: "space-between",
                    padding: "7px 10px",
                    borderRadius: "var(--radius-sm)",
                    border: wt.hit ? "1px solid var(--risk-1-border)" : "1px solid var(--border)",
                    background: wt.hit ? "var(--risk-1-soft)" : "var(--surface-subtle)",
                  }}
                >
                  <div>
                    <div
                      style={{
                        fontSize: "var(--text-xs)",
                        fontWeight: 600,
                        color: wt.hit ? "var(--risk-1-dark)" : "var(--text)",
                      }}
                    >
                      {wt.label}
                    </div>
                    <div style={{ fontSize: 11, color: "var(--text-2)" }}>{wt.detail}</div>
                  </div>
                  <span className={`rf-chip ${wt.hit ? "rf-chip--danger" : ""}`}>
                    {wt.hit ? "已命中" : "未触发"}
                  </span>
                </div>
              ))}
            </div>
          </section>

          <section className="rf-card">
            <div className="rf-card-head">
              <h2 className="rf-card-title">冻结配置版本引用</h2>
            </div>
            <div className="rf-kv-grid" style={{ fontSize: "var(--text-xs)" }}>
              {profile.frozenVersions.map(([k, v]) => (
                <React.Fragment key={k}>
                  <span className="rf-kv-key">{k}</span>
                  <span className="rf-kv-val mono">{v}</span>
                </React.Fragment>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
