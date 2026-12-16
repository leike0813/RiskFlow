import React, { useState } from "react";
import { PAGE_ADDRESS_TABLE } from "../app/pageAddressTable";
import { useAppState } from "../app/AppStateContext";
import { Icon, type IconName } from "../components/Icons";
import {
  ENGINEERING_PROCESSES,
  EVALUATION_UNITS,
  PROJECT_INFO,
  SPATIAL_UNITS,
  TASK_WORKBENCH_ITEMS,
  USERS,
} from "../domain/guangbaiDataset";
import type { RouteId, WorkbenchTaskItem } from "../domain/types";
import "./AppShell.css";

const ROUTE_ICONS: Record<RouteId, IconName> = {
  overview: "overview",
  materials: "doc",
  identification: "identification",
  assessment: "assessment",
  response: "warnings",
  decisions: "decisions",
  trace: "trace",
  quality: "quality",
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    routeId,
    viewMode,
    role,
    scope,
    dockOpen,
    dockTab,
    navCollapsed,
    decisions,
    toastMessage,
    navigate,
    setViewMode,
    setRole,
    setScope,
    resetAllScope,
    setDockOpen,
    setDockTab,
    setNavCollapsed,
    showToast,
  } = useAppState();

  const [tasks, setTasks] = useState<readonly WorkbenchTaskItem[]>(TASK_WORKBENCH_ITEMS);

  const user = USERS[role];
  const pendingDecisions = decisions.filter((d) => d.state === "pending");
  const currentUnit = EVALUATION_UNITS.find(
    (u) =>
      u.spatialUnitId === scope.spatialUnitId &&
      u.engineeringProcessId === scope.engineeringProcessId,
  );
  const currentSpatial = SPATIAL_UNITS.find((s) => s.spatialUnitId === scope.spatialUnitId);
  const currentProcess = ENGINEERING_PROCESSES.find(
    (p) => p.engineeringProcessId === scope.engineeringProcessId,
  );

  const visibleNav = PAGE_ADDRESS_TABLE.filter((e) => e.modes.includes(viewMode));
  const dailyNav = visibleNav.filter((e) => e.group === "daily");
  const govNav = visibleNav.filter((e) => e.group === "governance");

  const cancelQueuedTask = (taskId: string) => {
    setTasks((prev) =>
      prev.map((t) =>
        t.taskId === taskId
          ? {
              ...t,
              status: "已取消",
              progressText: "已按用户确认取消，未领取执行名额，无资源消耗。",
            }
          : t,
      ),
    );
    showToast(`已取消排队任务 ${taskId}`);
  };

  return (
    <div className="rf-shell">
      {/* 顶栏 44px */}
      <header className="rf-topbar">
        <div className="rf-brand">
          <span className="rf-brand-logo">
            <span className="rf-brand-mark" aria-hidden="true">
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
              >
                <circle cx="12" cy="12" r="8" />
                <circle cx="12" cy="12" r="3.5" />
              </svg>
            </span>
            <span>{PROJECT_INFO.systemName}</span>
          </span>
        </div>

        <div className="rf-topbar-right">
          <div className="rf-search-mock" role="search" aria-label="全局检索">
            <span className="od-row" style={{ gap: 6, minWidth: 0, overflow: "hidden" }}>
              <Icon name="search" size={13} />
              <span className="od-truncate">搜索风险记录、资料或任务…</span>
            </span>
            <span className="rf-kbd">Ctrl K</span>
          </div>

          {role === "project-admin" && (
            <div className="rf-segmented" role="group" aria-label="视图模式切换">
              <button
                type="button"
                className={viewMode === "simple" ? "is-active" : ""}
                onClick={() => setViewMode("simple")}
              >
                简洁视图
              </button>
              <button
                type="button"
                className={viewMode === "full" ? "is-active" : ""}
                onClick={() => setViewMode("full")}
              >
                完整视图
              </button>
            </div>
          )}

          <button
            type="button"
            className="rf-btn rf-btn--sm rf-demo-only"
            onClick={() => setRole(role === "project-admin" ? "operator" : "project-admin")}
            title="切换角色预览权限边界"
          >
            切角色：{role === "project-admin" ? "操作员" : "管理员"}
          </button>

          <button
            type="button"
            className={`rf-btn rf-btn--sm ${dockOpen ? "rf-btn--primary" : ""}`}
            onClick={() => setDockOpen(!dockOpen)}
          >
            <Icon name="agent" size={13} />
            <span>{dockOpen ? "任务工作台" : "打开工作台"}</span>
          </button>

          <span className="rf-user-pill" title={`${user.name} · ${user.roleLabel}`}>
            <span>{user.name}</span>
            <span style={{ color: "var(--text-3)", fontWeight: 500 }}>{user.roleLabel}</span>
          </span>
        </div>
      </header>

      {/* 常驻三元组范围条 40px */}
      <div className="rf-scope-bar" role="region" aria-label="业务范围选择">
        <div className="rf-scope-controls">
          <span className="rf-scope-label">当前范围</span>

          <label className="rf-scope-field">
            <span>工程</span>
            <select value={scope.projectId} onChange={() => undefined} aria-label="选择工程">
              <option value={PROJECT_INFO.projectId}>{PROJECT_INFO.name}</option>
            </select>
          </label>

          <label className="rf-scope-field">
            <span>空间单元</span>
            <select
              value={scope.spatialUnitId ?? ""}
              onChange={(e) =>
                setScope({
                  spatialUnitId: e.target.value || null,
                  allScopeReadOnly: !e.target.value || !scope.engineeringProcessId,
                })
              }
              aria-label="选择空间单元"
            >
              <option value="">全部空间单元</option>
              {SPATIAL_UNITS.map((su) => (
                <option key={su.spatialUnitId} value={su.spatialUnitId}>
                  {su.spatialUnitId} · {su.name}
                </option>
              ))}
            </select>
          </label>

          <label className="rf-scope-field">
            <span>本次工序</span>
            <select
              value={scope.engineeringProcessId ?? ""}
              onChange={(e) =>
                setScope({
                  engineeringProcessId: e.target.value || null,
                  allScopeReadOnly: !scope.spatialUnitId || !e.target.value,
                })
              }
              aria-label="选择工程工序"
            >
              <option value="">全部工程工序</option>
              {ENGINEERING_PROCESSES.map((ep) => (
                <option key={ep.engineeringProcessId} value={ep.engineeringProcessId}>
                  {ep.engineeringProcessId} · {ep.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="rf-scope-status">
          <span className="rf-chip mono" style={{ fontSize: 11 }}>
            <Icon name="clock" size={12} />
            时点 {PROJECT_INFO.simClock}
          </span>
          {scope.allScopeReadOnly ? (
            <span className="rf-chip">全部范围（只读）</span>
          ) : (
            <>
              <span className="rf-chip rf-chip--blue mono">
                {currentUnit?.unitId ?? "已选单元"} · {currentSpatial?.name} × {currentProcess?.name}
              </span>
              <button type="button" className="rf-btn rf-btn--sm rf-btn--ghost" onClick={resetAllScope}>
                回到全部范围
              </button>
            </>
          )}
        </div>
      </div>

      {/* 主体三栏 */}
      <div
        className={`rf-body ${navCollapsed ? "is-nav-collapsed" : ""} ${!dockOpen ? "is-dock-closed" : ""}`}
      >
        {/* 左侧导航 */}
        <aside className="rf-nav" aria-label="主导航">
          <button
            type="button"
            className="rf-nav-collapse"
            onClick={() => setNavCollapsed(!navCollapsed)}
            title={navCollapsed ? "展开导航" : "收起导航"}
          >
            <Icon name="panelCollapse" size={15} />
            {!navCollapsed && <span>收起导航</span>}
          </button>

          <div>
            {!navCollapsed && (
              <div className="rf-nav-group-label">{viewMode === "full" ? "业务主线" : "日常工作"}</div>
            )}
            <nav className="rf-nav-list">
              {dailyNav.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  className={`rf-nav-item ${routeId === entry.id ? "is-active" : ""}`}
                  onClick={() => navigate(entry.id)}
                  title={entry.title}
                >
                  <span className="rf-nav-item-main">
                    <Icon name={ROUTE_ICONS[entry.id]} size={15} />
                    {!navCollapsed && <span className="od-truncate">{entry.title}</span>}
                  </span>
                </button>
              ))}
            </nav>
          </div>

          {govNav.length > 0 && (
            <div>
              {!navCollapsed && <div className="rf-nav-group-label">治理与追溯</div>}
              <nav className="rf-nav-list">
                {govNav.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    className={`rf-nav-item ${routeId === entry.id ? "is-active" : ""}`}
                    onClick={() => navigate(entry.id)}
                    title={entry.title}
                  >
                    <span className="rf-nav-item-main">
                      <Icon name={ROUTE_ICONS[entry.id]} size={15} />
                      {!navCollapsed && <span className="od-truncate">{entry.title}</span>}
                    </span>
                    {!navCollapsed && entry.id === "decisions" && pendingDecisions.length > 0 && (
                      <span className="rf-nav-badge">{pendingDecisions.length}</span>
                    )}
                  </button>
                ))}
              </nav>
            </div>
          )}

          {!navCollapsed && (
            <div className="rf-nav-footer">
              <div style={{ fontWeight: 600, color: "var(--text-2)" }}>“变径一号”断面</div>
              <div>Ø8.83–12.45 m · 2056 m</div>
              <div className="mono" style={{ marginTop: 2 }}>
                {PROJECT_INFO.sectionCode}
              </div>
            </div>
          )}
        </aside>

        {/* 主工作区 */}
        <main className="rf-main">{children}</main>

        {/* 右侧停靠区：按 05-rework-assistant-workspace 收敛为真实「任务工作台」（无自由聊天框） */}
        {dockOpen && (
          <aside className="rf-dock" aria-label="任务工作台与待办停靠区">
            <div className="rf-dock-head">
              {viewMode === "full" ? (
                <div className="rf-dock-tabs">
                  <button
                    type="button"
                    className={`rf-dock-tab ${dockTab === "todo" ? "is-active" : ""}`}
                    onClick={() => setDockTab("todo")}
                  >
                    <span>待办</span>
                    <span className="rf-chip rf-chip--blue mono" style={{ padding: "0 5px" }}>
                      {pendingDecisions.length}
                    </span>
                  </button>
                  <button
                    type="button"
                    className={`rf-dock-tab ${dockTab === "assistant" ? "is-active" : ""}`}
                    onClick={() => setDockTab("assistant")}
                  >
                    <span>任务工作台</span>
                  </button>
                </div>
              ) : (
                <span className="od-row" style={{ fontWeight: 600, fontSize: "var(--text-md)" }}>
                  <Icon name="agent" size={15} />
                  <span>任务工作台</span>
                </span>
              )}

              <button
                type="button"
                className="rf-btn rf-btn--sm rf-btn--ghost"
                onClick={() => setDockOpen(false)}
                title="收起右侧停靠区"
              >
                <Icon name="close" size={14} />
              </button>
            </div>

            {viewMode === "full" && dockTab === "todo" ? (
              <div className="rf-dock-body">
                {pendingDecisions.length === 0 ? (
                  <div className="rf-dock-summary">
                    <div style={{ fontWeight: 600, marginBottom: 4 }}>全部审批项已结清</div>
                    <div className="subtle" style={{ fontSize: "var(--text-xs)" }}>
                      决定结果均已记入审计台账。
                    </div>
                  </div>
                ) : (
                  pendingDecisions.map((item) => (
                    <div key={item.id} className="rf-dock-task">
                      <div className="od-row" style={{ justifyContent: "space-between", marginBottom: 4 }}>
                        <span className="rf-chip rf-chip--blue">{item.approvalPoint}</span>
                        <span className="mono subtle" style={{ fontSize: 11 }}>
                          {item.submittedAt.slice(5)}
                        </span>
                      </div>
                      <div style={{ fontSize: "var(--text-sm)", fontWeight: 600, marginBottom: 3 }}>
                        {item.title}
                      </div>
                      <div style={{ fontSize: "var(--text-xs)", color: "var(--text-2)", marginBottom: 8 }}>
                        提交人：{item.submitter} · {item.scopeLabel}
                      </div>
                      <button
                        type="button"
                        className="rf-btn rf-btn--sm"
                        style={{ width: "100%" }}
                        onClick={() => navigate("decisions")}
                      >
                        在决定队列中打开
                      </button>
                    </div>
                  ))
                )}
              </div>
            ) : (
              <div className="rf-dock-body">
                {tasks.map((task) => {
                  const statusClass =
                    task.status === "已完成"
                      ? "rf-chip--success"
                      : task.status === "待回应"
                        ? "rf-chip--warn"
                        : task.status === "排队中"
                          ? "rf-chip--blue"
                          : "";
                  return (
                    <div key={task.taskId} className="rf-dock-task">
                      <div className="od-row" style={{ justifyContent: "space-between", marginBottom: 4 }}>
                        <span className="mono subtle" style={{ fontSize: 10.5 }}>
                          {task.taskId}
                        </span>
                        <span className={`rf-chip ${statusClass}`}>{task.status}</span>
                      </div>

                      <div style={{ fontSize: "var(--text-sm)", fontWeight: 600, marginBottom: 2 }}>
                        {task.title}
                      </div>
                      <div className="subtle" style={{ fontSize: 11, marginBottom: 6 }}>
                        {task.scopeLabel} · 更新于 {task.updatedAt}
                      </div>

                      <div style={{ color: "var(--text-2)", marginBottom: 8 }}>{task.progressText}</div>

                      {viewMode === "full" && task.budgetText && (
                        <div
                          className="mono"
                          style={{
                            padding: "5px 8px",
                            background: "var(--surface-subtle)",
                            border: "1px solid var(--border)",
                            borderRadius: "var(--radius-sm)",
                            fontSize: 10.5,
                            color: "var(--text-2)",
                            marginBottom: 8,
                          }}
                        >
                          资源用量：{task.budgetText}
                        </div>
                      )}

                      <div className="od-row" style={{ gap: 6 }}>
                        {task.status === "待回应" && (
                          <button
                            type="button"
                            className="rf-btn rf-btn--sm rf-btn--primary"
                            style={{ flex: 1 }}
                            onClick={() =>
                              navigate(task.targetRoute, {
                                spatialUnitId: task.spatialUnitId,
                                engineeringProcessId: task.engineeringProcessId,
                                allScopeReadOnly: false,
                              })
                            }
                          >
                            {task.responseActionLabel ?? "去处理回应"}
                          </button>
                        )}
                        {task.status === "已完成" && (
                          <button
                            type="button"
                            className="rf-btn rf-btn--sm"
                            style={{ flex: 1 }}
                            onClick={() =>
                              navigate(task.targetRoute, {
                                spatialUnitId: task.spatialUnitId,
                                engineeringProcessId: task.engineeringProcessId,
                                allScopeReadOnly: false,
                              })
                            }
                          >
                            查看结果
                          </button>
                        )}
                        {task.status === "排队中" && (
                          <button
                            type="button"
                            className="rf-btn rf-btn--sm rf-btn--danger"
                            style={{ flex: 1 }}
                            onClick={() => cancelQueuedTask(task.taskId)}
                          >
                            取消任务
                          </button>
                        )}
                        <button
                          type="button"
                          className="rf-btn rf-btn--sm rf-btn--ghost"
                          onClick={() => navigate("overview")}
                        >
                          返回来源
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="rf-dock-foot">
              仅呈现当前工程已登记任务进度、必要回应与正式结果。
            </div>
          </aside>
        )}
      </div>

      {toastMessage && <div className="rf-toast">{toastMessage}</div>}
    </div>
  );
}
