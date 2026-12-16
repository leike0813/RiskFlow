import { useAppState } from "../app/AppStateContext";
import { RiskDistributionDonut } from "../charts/RiskDistributionDonut";
import { EvidenceDisclosure, KpiCard, PageHeader, RiskBadge } from "../components/Common";
import {
  BOARD_TODOS,
  ENGINEERING_PROCESSES,
  EVALUATION_UNITS,
  PROJECT_INFO,
  RECENT_CONCLUSIONS,
  RISK_RECORDS,
  SPATIAL_UNITS,
} from "../domain/guangbaiDataset";

export function OverviewBoardPage() {
  const { navigate, scope, decisions, role } = useAppState();
  const pendingDecisions = decisions.filter((d) => d.state === "pending").length;
  const activeUnits = EVALUATION_UNITS.filter((u) => u.state === "active" || u.state === "empty");
  const totalEstablished = EVALUATION_UNITS.filter((u) => u.state !== "none").length;
  const activeWarnings = EVALUATION_UNITS.filter((u) => u.warningActive).length;

  const getCell = (suId: string, epId: string) =>
    EVALUATION_UNITS.find(
      (u) => u.spatialUnitId === suId && u.engineeringProcessId === epId,
    );

  const levelCounts = [
    {
      levelId: "level-1",
      ordinal: 1,
      label: "低风险 · L1",
      count: RISK_RECORDS.filter((r) => r.riskLevelOrdinal === 1).length,
    },
    {
      levelId: "level-2",
      ordinal: 2,
      label: "一般风险 · L2",
      count: RISK_RECORDS.filter((r) => r.riskLevelOrdinal === 2).length,
    },
    {
      levelId: "level-3",
      ordinal: 3,
      label: "较大风险 · L3",
      count: RISK_RECORDS.filter((r) => r.riskLevelOrdinal === 3).length,
    },
    {
      levelId: "level-4",
      ordinal: 4,
      label: "重大风险 · L4",
      count: RISK_RECORDS.filter((r) => r.riskLevelOrdinal === 4).length,
    },
  ];

  return (
    <div className="od-stack" style={{ gap: 14 }}>
      <PageHeader
        title="工程全局看板"
        subtitle={`${PROJECT_INFO.fullName} · ${PROJECT_INFO.equipment}`}
        right={<span className="rf-chip">全部范围（只读）</span>}
      />

      {/* 顶部 4 张工程核心 KPI */}
      <div className="od-grid" style={{ ["--od-cols" as string]: 4, gap: 10 }}>
        <KpiCard
          label="已就绪评估单元"
          value={`${activeUnits.length}`}
          unit={`/ ${totalEstablished}`}
          meta="2 个单元缺资料，暂未启动"
          badge={<span className="rf-chip rf-chip--blue">空间 × 工序</span>}
        />
        <KpiCard
          label="当前识别风险"
          value={`${RISK_RECORDS.length}`}
          unit="项"
          meta="覆盖 3 个空间单元 · 1 项待补证"
          badge={<RiskBadge levelId="level-3" ordinal={3} compact />}
        />
        <KpiCard
          label="生效预警"
          value={`${activeWarnings}`}
          unit="项"
          meta="下穿铁路段 / 富水砂层段"
          badge={<span className="rf-chip rf-chip--warn">监测越限</span>}
        />
        <KpiCard
          label="待管理员决定"
          value={`${pendingDecisions}`}
          unit="项"
          meta="识别验收 / 评分 / 处置 / 校准"
          badge={<span className="rf-chip rf-chip--review">决定队列</span>}
        />
      </div>

      {/* 评估单元 × 工程工序状态矩阵 */}
      <section className="rf-card rf-card--flush">
        <div
          className="rf-card-head"
          style={{ padding: "11px 16px", margin: 0, borderBottom: "1px solid var(--border)" }}
        >
          <h2 className="rf-card-title">评估单元 × 工程工序状态</h2>
          <span className="rf-card-sub">点击任一单元格进入对应评估单元</span>
        </div>

        <div style={{ overflowX: "auto" }}>
          <table className="rf-table" style={{ tableLayout: "fixed" }}>
            <thead>
              <tr>
                <th style={{ width: 168 }}>空间单元</th>
                {ENGINEERING_PROCESSES.map((ep) => (
                  <th key={ep.engineeringProcessId}>
                    <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                      <span style={{ color: "var(--text)", fontWeight: 600 }}>{ep.name}</span>
                      <span
                        className="mono"
                        style={{ fontSize: 10, fontWeight: 400, color: "var(--text-3)" }}
                      >
                        {ep.bindingStatus === "已绑定"
                          ? ep.generalizedProcessNodeIds.map((n) => n.replace(/^node-\d+-/, "")).join(" / ")
                          : "未绑定泛化工序"}
                      </span>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {SPATIAL_UNITS.map((su) => (
                <tr key={su.spatialUnitId}>
                  <td style={{ background: "var(--surface-subtle)" }}>
                    <div style={{ fontWeight: 600, color: "var(--text)" }}>{su.name}</div>
                    <div className="mono" style={{ fontSize: 11, color: "var(--text-3)", marginTop: 2 }}>
                      {su.spatialUnitId} · {su.stratumNote}
                    </div>
                    <div className="mono" style={{ fontSize: 10.5, color: "var(--text-3)" }}>
                      {su.mileageRange.replace("模拟里程 ", "")}
                    </div>
                  </td>

                  {ENGINEERING_PROCESSES.map((ep) => {
                    const cell = getCell(su.spatialUnitId, ep.engineeringProcessId);
                    if (!cell) return <td key={ep.engineeringProcessId} />;

                    const isSelected =
                      scope.spatialUnitId === su.spatialUnitId &&
                      scope.engineeringProcessId === ep.engineeringProcessId;

                    const targetRoute =
                      cell.state === "missing"
                        ? "materials"
                        : cell.warningActive
                          ? "assessment"
                          : "identification";

                    return (
                      <td
                        key={ep.engineeringProcessId}
                        onClick={() => {
                          if (cell.state === "none") return;
                          navigate(targetRoute, {
                            spatialUnitId: su.spatialUnitId,
                            engineeringProcessId: ep.engineeringProcessId,
                            allScopeReadOnly: false,
                          });
                        }}
                        style={{
                          cursor: cell.state === "none" ? "default" : "pointer",
                          background: isSelected
                            ? "#f4f8ff"
                            : cell.state === "none"
                              ? "#fafafa"
                              : "#ffffff",
                          boxShadow: isSelected ? "inset 0 0 0 1.5px var(--blue)" : undefined,
                        }}
                      >
                        <div className="od-stack" style={{ gap: 4 }}>
                          <div className="od-cluster" style={{ gap: 5 }}>
                            {cell.state === "active" && (
                              <>
                                <span className="rf-chip rf-chip--blue" style={{ padding: "1px 6px" }}>
                                  {cell.unitId}
                                </span>
                                {cell.riskLevelOrdinal && cell.riskLevelId && (
                                  <RiskBadge
                                    levelId={cell.riskLevelId}
                                    ordinal={cell.riskLevelOrdinal}
                                    compact
                                  />
                                )}
                              </>
                            )}
                            {cell.state === "missing" && (
                              <span className="rf-chip rf-chip--warn" style={{ padding: "1px 6px" }}>
                                缺条件 · {cell.unitId}
                              </span>
                            )}
                            {cell.state === "empty" && (
                              <span className="rf-chip rf-chip--success" style={{ padding: "1px 6px" }}>
                                无风险 · {cell.unitId}
                              </span>
                            )}
                            {cell.state === "none" && (
                              <span className="rf-chip" style={{ padding: "1px 6px", color: "var(--text-3)" }}>
                                尚未开展
                              </span>
                            )}
                          </div>

                          <div
                            style={{
                              fontSize: "var(--text-xs)",
                              color: cell.state === "none" ? "var(--text-3)" : "var(--text)",
                              lineHeight: "17px",
                            }}
                          >
                            {cell.summaryLine}
                          </div>

                          {cell.state !== "none" && (
                            <EvidenceDisclosure label="查看依据" rows={cell.evidence} />
                          )}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 下半区双栏：左 = 待我处理；右 = 最近结论 + 风险等级分布 */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1.2fr) minmax(0, 1fr)",
          gap: 12,
          alignItems: "start",
        }}
      >
        <section className="rf-card">
          <div className="rf-card-head">
            <h2 className="rf-card-title">待我处理</h2>
            <span className="rf-chip mono">{BOARD_TODOS.length} 项</span>
          </div>

          <div className="od-stack" style={{ gap: 8 }}>
            {BOARD_TODOS.map((todo) => {
              const su = SPATIAL_UNITS.find((s) => s.spatialUnitId === todo.spatialUnitId);
              const ep = ENGINEERING_PROCESSES.find(
                (p) => p.engineeringProcessId === todo.engineeringProcessId,
              );
              const canAct = todo.operatorActionable || role === "project-admin";
              return (
                <div
                  key={todo.id}
                  style={{
                    padding: "9px 11px",
                    border: "1px solid var(--border)",
                    borderRadius: "var(--radius-sm)",
                    background: "var(--surface-subtle)",
                  }}
                >
                  <div className="od-row" style={{ justifyContent: "space-between", gap: 8 }}>
                    <div style={{ fontWeight: 600, fontSize: "var(--text-sm)" }}>{todo.title}</div>
                    <button
                      type="button"
                      className={`rf-btn rf-btn--sm ${canAct ? "rf-btn--primary" : ""}`}
                      onClick={() =>
                        navigate(todo.targetRoute, {
                          spatialUnitId: todo.spatialUnitId,
                          engineeringProcessId: todo.engineeringProcessId,
                          allScopeReadOnly: false,
                        })
                      }
                    >
                      {todo.actionLabel}
                    </button>
                  </div>
                  <div className="od-cluster" style={{ gap: 6, marginTop: 4 }}>
                    <span className="rf-chip mono" style={{ padding: "0 6px" }}>
                      {su?.name} · {ep?.name}
                    </span>
                    <span
                      className={`rf-chip ${todo.operatorActionable ? "rf-chip--blue" : "rf-chip--review"}`}
                      style={{ padding: "0 6px" }}
                    >
                      {todo.who}
                    </span>
                  </div>
                  <div style={{ fontSize: "var(--text-xs)", color: "var(--text-2)", marginTop: 4 }}>
                    {todo.why}
                  </div>
                  <EvidenceDisclosure label="查看依据" rows={todo.evidence} />
                </div>
              );
            })}
          </div>
        </section>

        <div className="od-stack" style={{ gap: 12 }}>
          <section className="rf-card">
            <div className="rf-card-head">
              <h2 className="rf-card-title">风险等级分布</h2>
              <span className="rf-card-sub">广白 5×5 矩阵 v2</span>
            </div>
            <RiskDistributionDonut
              segments={levelCounts}
              centerValue={String(RISK_RECORDS.length)}
              centerLabel="在管风险"
            />
          </section>

          <section className="rf-card">
            <div className="rf-card-head">
              <h2 className="rf-card-title">最近结论</h2>
            </div>
            <div className="od-stack" style={{ gap: 8 }}>
              {RECENT_CONCLUSIONS.map((rc) => {
                const su = SPATIAL_UNITS.find((s) => s.spatialUnitId === rc.spatialUnitId);
                const ep = ENGINEERING_PROCESSES.find(
                  (p) => p.engineeringProcessId === rc.engineeringProcessId,
                );
                return (
                  <div
                    key={rc.id}
                    style={{
                      paddingBottom: 8,
                      borderBottom: "1px solid var(--border)",
                    }}
                  >
                    <div className="od-row" style={{ justifyContent: "space-between" }}>
                      <span className="od-row" style={{ gap: 6 }}>
                        <span className="rf-chip rf-chip--blue">{rc.kind}</span>
                        <span style={{ fontSize: "var(--text-xs)", fontWeight: 600 }}>
                          {su?.name} · {ep?.name}
                        </span>
                      </span>
                      <span className="mono subtle" style={{ fontSize: 11 }}>
                        {rc.timestamp} · {rc.actor}
                      </span>
                    </div>
                    <div style={{ fontSize: "var(--text-xs)", marginTop: 4 }}>{rc.value}</div>
                    <EvidenceDisclosure label="查看依据" rows={rc.evidence} />
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
