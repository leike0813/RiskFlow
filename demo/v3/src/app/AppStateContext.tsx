import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import {
  INITIAL_AUDIT_LOG,
  INITIAL_DECISIONS,
  PROJECT_INFO,
} from "../domain/guangbaiDataset";
import type {
  AuditEntry,
  DecisionItem,
  RouteId,
  ScopeTriple,
  UserRole,
  ViewMode,
} from "../domain/types";
import { buildHashUrl, resolveRouteFromHash } from "./pageAddressTable";

interface AppStateValue {
  readonly routeId: RouteId;
  readonly viewMode: ViewMode;
  readonly role: UserRole;
  readonly scope: ScopeTriple;
  readonly dockOpen: boolean;
  readonly dockTab: "todo" | "assistant";
  readonly navCollapsed: boolean;
  readonly captureMode: boolean;
  readonly selectedTraceRecordId: string;
  readonly decisions: readonly DecisionItem[];
  readonly auditLog: readonly AuditEntry[];
  readonly toastMessage: string | null;

  navigate: (routeId: RouteId, overrides?: Partial<ScopeTriple> & { traceRecordId?: string }) => void;
  setViewMode: (mode: ViewMode) => void;
  setRole: (role: UserRole) => void;
  setScope: (next: Partial<ScopeTriple>) => void;
  resetAllScope: () => void;
  setDockOpen: (open: boolean) => void;
  setDockTab: (tab: "todo" | "assistant") => void;
  setNavCollapsed: (collapsed: boolean) => void;
  setSelectedTraceRecordId: (recordId: string) => void;
  decideItem: (id: string, action: "approved" | "returned" | "acked", reason?: string) => void;
  showToast: (msg: string) => void;
}

const AppStateContext = createContext<AppStateValue | null>(null);

function readInitialState() {
  const { routeId, params } = resolveRouteFromHash(window.location.hash);
  const captureMode = params.get("capture") === "1";
  const urlRole = params.get("role");
  const role: UserRole = urlRole === "operator" ? "operator" : "project-admin";
  const urlMode = params.get("mode");
  const isFullOnlyRoute = routeId === "decisions" || routeId === "trace" || routeId === "quality";
  const viewMode: ViewMode =
    role === "operator"
      ? "simple"
      : urlMode === "simple" || urlMode === "full"
        ? urlMode
        : isFullOnlyRoute
          ? "full"
          : "simple";

  const unit = params.get("unit");
  const proc = params.get("proc");
  const needsDefaultScope =
    routeId === "materials" ||
    routeId === "identification" ||
    routeId === "assessment" ||
    routeId === "response";

  const spatialUnitId = unit ?? (needsDefaultScope ? "GB-SU-02" : null);
  const engineeringProcessId = proc ?? (needsDefaultScope ? "GB-EP-01" : null);
  const dockParam = params.get("dock");
  const dockOpen = dockParam === "0" ? false : true;
  const dockTab: "todo" | "assistant" =
    params.get("dockTab") === "todo"
      ? "todo"
      : viewMode === "full" && routeId === "decisions"
        ? "todo"
        : "assistant";

  return {
    routeId,
    role,
    viewMode,
    captureMode,
    dockOpen,
    dockTab,
    scope: {
      projectId: PROJECT_INFO.projectId,
      spatialUnitId,
      engineeringProcessId,
      allScopeReadOnly: !spatialUnitId || !engineeringProcessId,
    },
  };
}

export function AppStateProvider({ children }: { children: React.ReactNode }) {
  const initial = useMemo(() => readInitialState(), []);
  const [routeId, setRouteId] = useState<RouteId>(initial.routeId);
  const [role, setRoleState] = useState<UserRole>(initial.role);
  const [viewMode, setViewModeState] = useState<ViewMode>(initial.viewMode);
  const [scope, setScopeState] = useState<ScopeTriple>(initial.scope);
  const [dockOpen, setDockOpen] = useState<boolean>(initial.dockOpen);
  const [dockTab, setDockTab] = useState<"todo" | "assistant">(initial.dockTab);
  const [navCollapsed, setNavCollapsed] = useState<boolean>(false);
  const [selectedTraceRecordId, setSelectedTraceRecordId] = useState<string>("R-GB-001");
  const [decisions, setDecisions] = useState<readonly DecisionItem[]>(INITIAL_DECISIONS);
  const [auditLog, setAuditLog] = useState<readonly AuditEntry[]>(INITIAL_AUDIT_LOG);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const captureMode = initial.captureMode;

  useEffect(() => {
    document.documentElement.setAttribute("data-view-mode", viewMode);
  }, [viewMode]);

  useEffect(() => {
    if (captureMode) {
      document.documentElement.setAttribute("data-capture", "1");
    } else {
      document.documentElement.removeAttribute("data-capture");
    }
  }, [captureMode]);

  useEffect(() => {
    const onHashChange = () => {
      const parsed = readInitialState();
      setRouteId(parsed.routeId);
      setRoleState(parsed.role);
      setViewModeState(parsed.viewMode);
      setScopeState(parsed.scope);
      setDockOpen(parsed.dockOpen);
      setDockTab(parsed.dockTab);
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 2600);
  };

  const syncUrl = (
    nextRoute: RouteId,
    nextScope: ScopeTriple,
    nextMode: ViewMode,
    nextDock: boolean,
    traceId?: string,
  ) => {
    const nextHash = buildHashUrl(nextRoute, {
      spatialUnitId: nextScope.spatialUnitId,
      engineeringProcessId: nextScope.engineeringProcessId,
      viewMode: nextMode,
      dockOpen: nextDock,
      capture: captureMode,
      recordId: traceId,
    });
    if (window.location.hash !== nextHash) {
      window.history.replaceState(null, "", nextHash);
    }
  };

  const navigate = (
    nextRoute: RouteId,
    overrides?: Partial<ScopeTriple> & { traceRecordId?: string },
  ) => {
    const isGovRoute = nextRoute === "decisions" || nextRoute === "trace" || nextRoute === "quality";
    const nextMode: ViewMode = isGovRoute ? "full" : viewMode;
    if (isGovRoute && role === "operator") {
      setRoleState("project-admin");
    }
    if (nextMode !== viewMode) setViewModeState(nextMode);

    const needsScope =
      nextRoute === "materials" ||
      nextRoute === "identification" ||
      nextRoute === "assessment" ||
      nextRoute === "response";

    const nextSpatial =
      overrides?.spatialUnitId !== undefined
        ? overrides.spatialUnitId
        : scope.spatialUnitId ?? (needsScope ? "GB-SU-02" : null);
    const nextProc =
      overrides?.engineeringProcessId !== undefined
        ? overrides.engineeringProcessId
        : scope.engineeringProcessId ?? (needsScope ? "GB-EP-01" : null);

    const nextScope: ScopeTriple = {
      projectId: PROJECT_INFO.projectId,
      spatialUnitId: nextSpatial,
      engineeringProcessId: nextProc,
      allScopeReadOnly: overrides?.allScopeReadOnly ?? (!nextSpatial || !nextProc),
    };

    if (overrides?.traceRecordId) {
      setSelectedTraceRecordId(overrides.traceRecordId);
    }
    setRouteId(nextRoute);
    setScopeState(nextScope);
    syncUrl(nextRoute, nextScope, nextMode, dockOpen, overrides?.traceRecordId ?? selectedTraceRecordId);
  };

  const setViewMode = (mode: ViewMode) => {
    if (role === "operator" && mode === "full") return;
    setViewModeState(mode);
    const fallbackRoute: RouteId =
      mode === "simple" && (routeId === "decisions" || routeId === "trace" || routeId === "quality")
        ? "overview"
        : routeId;
    if (fallbackRoute !== routeId) setRouteId(fallbackRoute);
    syncUrl(fallbackRoute, scope, mode, dockOpen, selectedTraceRecordId);
  };

  const setRole = (nextRole: UserRole) => {
    setRoleState(nextRole);
    if (nextRole === "operator") {
      setViewModeState("simple");
      const fallbackRoute: RouteId =
        routeId === "decisions" || routeId === "trace" || routeId === "quality"
          ? "overview"
          : routeId;
      setRouteId(fallbackRoute);
      syncUrl(fallbackRoute, scope, "simple", dockOpen, selectedTraceRecordId);
      showToast("已切换为评估操作员（林工）：按三级角色约束锁定简洁视图");
    } else {
      showToast("已切换为项目管理员（陈工）：可自由切换简洁视图与完整视图");
    }
  };

  const setScope = (next: Partial<ScopeTriple>) => {
    const spatialUnitId = next.spatialUnitId !== undefined ? next.spatialUnitId : scope.spatialUnitId;
    const engineeringProcessId =
      next.engineeringProcessId !== undefined ? next.engineeringProcessId : scope.engineeringProcessId;
    const nextScope: ScopeTriple = {
      projectId: PROJECT_INFO.projectId,
      spatialUnitId,
      engineeringProcessId,
      allScopeReadOnly: next.allScopeReadOnly ?? (!spatialUnitId || !engineeringProcessId),
    };
    setScopeState(nextScope);
    syncUrl(routeId, nextScope, viewMode, dockOpen, selectedTraceRecordId);
  };

  const resetAllScope = () => {
    const nextScope: ScopeTriple = {
      projectId: PROJECT_INFO.projectId,
      spatialUnitId: null,
      engineeringProcessId: null,
      allScopeReadOnly: true,
    };
    setScopeState(nextScope);
    syncUrl(routeId, nextScope, viewMode, dockOpen, selectedTraceRecordId);
  };

  const decideItem = (id: string, action: "approved" | "returned" | "acked", reason?: string) => {
    const target = decisions.find((d) => d.id === id);
    if (!target) return;
    setDecisions((prev) =>
      prev.map((d) =>
        d.id === id
          ? {
              ...d,
              state: action,
              returnReason: action === "returned" ? reason : undefined,
            }
          : d,
      ),
    );
    const labelMap = {
      approved: "批准通过",
      returned: "退回重提",
      acked: "已读接管",
    } as const;
    const nextAudit: AuditEntry = {
      auditId: `AUD-GB-0${auditLog.length + 1}`,
      time: "2026-05-12 16:32:04",
      activity: `${target.approvalPoint} · ${labelMap[action]}`,
      source: "决定队列",
      submitter: target.submitter,
      decider: "陈工（项目管理员）",
      objectVersion: target.objectRef,
      result: labelMap[action],
      reason: reason?.trim() || "核对冻结版本与依据无误，同意生效",
    };
    setAuditLog((prev) => [nextAudit, ...prev]);
    showToast(`已记录决定：${target.title}（${labelMap[action]}），审计台账已同步写入`);
  };

  const value: AppStateValue = {
    routeId,
    viewMode,
    role,
    scope,
    dockOpen,
    dockTab,
    navCollapsed,
    captureMode,
    selectedTraceRecordId,
    decisions,
    auditLog,
    toastMessage,
    navigate,
    setViewMode,
    setRole,
    setScope,
    resetAllScope,
    setDockOpen,
    setDockTab,
    setNavCollapsed,
    setSelectedTraceRecordId,
    decideItem,
    showToast,
  };

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}

export function useAppState(): AppStateValue {
  const ctx = useContext(AppStateContext);
  if (!ctx) throw new Error("useAppState must be used within AppStateProvider");
  return ctx;
}
