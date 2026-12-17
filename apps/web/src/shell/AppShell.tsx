import { pages } from "../app/pageAddressTable.js";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import type { ActionV1 } from "@riskflow/contracts/vocabulary";

import { decodeSafeHttpError, type SafeHttpErrorV1 } from "../api/errors.js";
import { focusMainHeading } from "../shared/focus.js";
import { useEngineeringOptional } from "../api/engineering.js";
import { readAssessmentSourceSelection } from "../api/client.js";
import { selectorFromSearch } from "../api/context.js";
import { listSourceCatalog, type SourceCatalogPageView } from "../api/operations.js";
import { Icon } from "../components/icons.js";
import type { WebContextActionV1, WebContextV1 } from "../app/state.js";
import { routePathFor, type WebRouteRegistryV1, type WebRouteResolutionV1 } from "../app/routes.js";
import {
  navEntriesForMode,
  navigationPermission,
  WEB_NAV_ENTRIES_V1,
  type NavigationPermissionStateV1,
  type WebNavEntryIdV1,
} from "./navigation.js";
import { NavGroups, navigateClick } from "./NavGroups.js";
import {
  ScopeRibbon,
  type WebProcessNodeOptionV1,
  type WebProjectOptionV1,
  type WebSpatialScopeOptionV1,
} from "./ScopeRibbon.js";
import {
  RightDock,
  dockContributionsV1,
  type AgentContributionV1,
  type DockPanelV1,
  type TodoContributionV1,
} from "./dock/RightDock.js";
import { TodoPanel } from "./dock/TodoPanel.js";
import { isSearchShortcutV1, SearchPanel } from "./SearchPanel.js";
import "./AppShell.css";
import { useViewMode } from "../app/viewMode.js";
import { ModeSwitch } from "../components/ModeSwitch.js";

/** 上下文证据：结构定位必有，正文只在真实未脱敏时存在。 */
export type ContextEvidenceV1 =
  | Readonly<{
      kind: "full";
      sourceName: string;
      chapterPath: string;
      sourceSegmentId: string;
      body: string;
      monitoringSummary?: string | undefined;
    }>
  | Readonly<{
      kind: "redacted";
      sourceName: string;
      chapterPath: string;
      sourceSegmentId: string;
    }>
  | Readonly<{ kind: "error"; error: SafeHttpErrorV1 }>;

/** 停靠区待办内容：外壳提供具体实现，停靠区只认识槽。 */
const TODO_DOCK_CONTRIBUTION: TodoContributionV1 = { kind: "ready", slot: () => <TodoPanel /> };

export type {
  WebProcessNodeOptionV1,
  WebProjectOptionV1,
  WebSpatialScopeOptionV1,
} from "./ScopeRibbon.js";

/**
 * 窄宽自动折叠阈值。
 *
 * 与 theme/tokens.css 的 `--bp-nav-collapse` 同值：媒体查询必须写字面量，
 * 令牌供样式层对齐同一数值。两处改动必须同时进行。
 */
const NAV_COLLAPSE_BREAKPOINT_PX = 1180;

/**
 * 停靠区窄宽自动收起阈值。
 *
 * 简洁视图默认展开 22rem 停靠区（S01 D-10）；视口放不下「导航 + 停靠区 + 可用主区」时，
 * 主区列会被固定列挤到 0 宽，业务内容整体不可见。与 theme/tokens.css 的
 * `--bp-dock-collapse` 同值：媒体查询必须写字面量，两处改动必须同时进行。
 */
const DOCK_COLLAPSE_BREAKPOINT_PX = 880;

export type AppShellPropsV1 = Readonly<{
  pathname: string;
  route: WebRouteResolutionV1;
  registry: WebRouteRegistryV1;
  context: WebContextV1;
  routeContent?: ReactNode | undefined;
  todoInMain?: boolean | undefined;
  actions?: readonly ActionV1[] | undefined;
  /** 入口动作读取的技术故障：保留已获准位置并给出重试，不解释为零事项。 */
  actionFailure?: Readonly<{ error: SafeHttpErrorV1; retry: () => void }> | undefined;
  projectOptions?: readonly WebProjectOptionV1[] | undefined;
  projectOptionsMore?: (() => void) | undefined;
  projectOptionsFailed?: boolean | undefined;
  spatialScopeOptions?: readonly WebSpatialScopeOptionV1[] | undefined;
  processNodeOptions?: readonly WebProcessNodeOptionV1[] | undefined;
  onNavigate?: ((routeId: string) => void) | undefined;
  onContextChange?: ((action: WebContextActionV1) => void) | undefined;
  /** URL 携带非当前工程修订时，清除旧 revision 参数并原子切回最新修订。 */
  onClearRevision?: (() => void) | undefined;
  /**
   * 登出：唯一的会话终止动作。
   * 没有它用户无法结束会话——这是宿主必须提供的真实能力，不是可选装饰。
   */
  /**
   * 登出：唯一的会话终止动作。
   * 返回 Promise 让外壳据此表达「进行中」与「失败可重试」——
   * 用户必须能看见注销失败并重试，而不是被静默留在原状态。
   */
  onLogout?: (() => Promise<void>) | undefined;
  /** 是否已建立正式会话；未认证时不渲染登出入口。 */
  sessionAuthenticated?: boolean;
  /**
   * 当前会话的系统管理资格，只来自服务端身份事实。
   * 资格未知（undefined）时不呈现管理入口，也不据此推断工程业务权。
   */
  systemAdministrator?: boolean | undefined;
  initialDockPanel?: DockPanelV1 | undefined;
  /**
   * 上下文证据与摘要：CH-9 起不再占用停靠区页签，改为随页面呈现的可折叠区域。
   * 证据仍只在同一上下文修订内呈现，过期证据不展示正文。
   */
  evidence?: ContextEvidenceV1 | undefined;
  evidenceContextRevision?: number | undefined;
  contextSummary?: ReactNode | undefined;
  versionAuditSummary?: ReactNode | undefined;
  relatedObjects?: ReactNode | undefined;
  agentContribution?: AgentContributionV1 | undefined;
}>;

const routeTitle = (route: WebRouteResolutionV1): string =>
  route.kind === "matched"
    ? route.route.title
    : route.kind === "redirect"
      ? "风险态势"
      : "页面不可用";

const ContextEvidence = ({ content }: { readonly content: ContextEvidenceV1 }): ReactNode => {
  if (content.kind === "error") {
    const safe = decodeSafeHttpError(content.error);
    return (
      <p data-evidence-state="error">
        <code>{safe.code}</code>
        <span>{safe.retryable ? "可重试" : "不可重试"}</span>
        <span>{safe.requestId}</span>
      </p>
    );
  }
  return (
    <div className="context-evidence" data-evidence-kind={content.kind}>
      <dl>
        <div>
          <dt>资料</dt>
          <dd>{content.sourceName}</dd>
        </div>
        <div>
          <dt>章节</dt>
          <dd>{content.chapterPath}</dd>
        </div>
        <div>
          <dt>资料段标识</dt>
          <dd>{content.sourceSegmentId}</dd>
        </div>
      </dl>
      {content.kind === "redacted" ? (
        <p data-redacted="true">资料正文已脱敏</p>
      ) : (
        <div>
          <p>{content.body}</p>
          {content.monitoringSummary === undefined ? null : <p>{content.monitoringSummary}</p>}
        </div>
      )}
    </div>
  );
};

/**
 * 资料来源由用户声明（design D-07）：触达资料正文的查询必须带上用户选定的来源版本，
 * 宿主不代选、不猜最新版本。声明落在地址栏的 `assessmentSources` 上——那是页面发起
 * 读取时唯一读它的地方；工程内跳转由 `projectPathWithSelector` 原样带过去。
 */
const AssessmentSourcePicker = ({
  projectId,
}: {
  readonly projectId: string | null;
}): ReactNode => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [cursor, setCursor] = useState<string | undefined>();
  const [page, setPage] = useState<SourceCatalogPageView | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!editing || projectId === null) return;
    const controller = new AbortController();
    setPage(null);
    setFailed(false);
    void listSourceCatalog(
      projectId,
      cursor === undefined ? {} : { cursor },
      controller.signal,
    ).then(
      (value) => {
        if (!controller.signal.aborted) setPage(value);
      },
      () => {
        if (!controller.signal.aborted) setFailed(true);
      },
    );
    return () => controller.abort();
  }, [editing, projectId, cursor]);
  useEffect(() => {
    setEditing(false);
    setInvalid(false);
  }, [projectId]);
  if (projectId === null) return null;
  // 宿主外壳参与 SSR，渲染期没有 window；服务端一律按「未声明来源」出首屏，
  // 客户端接管后再按真实地址栏收口。
  const search = typeof window === "undefined" ? "" : window.location.search;
  const selection = readAssessmentSourceSelection(search);
  if (!editing)
    return (
      <button
        type="button"
        className="context-apply"
        onClick={() => {
          setDraft(selection === null ? "" : JSON.stringify(selection.refs));
          setCursor(undefined);
          setEditing(true);
        }}
      >
        {selection === null ? "资料来源：未选择" : `资料来源：${selection.refs.length} 个版本`}
      </button>
    );
  return (
    <form
      className="context-source-form"
      onSubmit={(event) => {
        event.preventDefault();
        const next = new URLSearchParams(window.location.search);
        next.set("project", projectId);
        if (draft.trim() === "") next.delete("assessmentSources");
        else {
          try {
            next.set(
              "assessmentSources",
              JSON.stringify({
                projectId,
                revisionId: selectorFromSearch(window.location.search).revisionId,
                refs: JSON.parse(draft),
              }),
            );
          } catch {
            setInvalid(true);
            return;
          }
          // 声明要能被读取侧原样认回：解析不回来就说明这份引用不完整，不许提交。
          if (readAssessmentSourceSelection(`?${next.toString()}`) === null) {
            setInvalid(true);
            return;
          }
        }
        window.history.pushState({}, "", `${window.location.pathname}?${next.toString()}`);
        window.dispatchEvent(new PopStateEvent("popstate"));
        setEditing(false);
        setInvalid(false);
      }}
    >
      <fieldset aria-label="资料来源版本">
        <legend>选择用于评估的资料版本</legend>
        {failed ? (
          <p role="alert">资料目录暂时无法读取，请关闭后重试</p>
        ) : page === null ? (
          <p role="status">正在读取资料…</p>
        ) : page.items.length === 0 ? (
          <p>当前没有可选择的资料版本</p>
        ) : (
          page.items.map((item) => {
            const ref = item.sourceVersionRef.reference;
            const selected =
              draft === "" ? [] : (JSON.parse(draft) as { entityId: string; versionId: string }[]);
            const checked = selected.some(
              (value) => value.entityId === ref.entityId && value.versionId === ref.versionId,
            );
            return (
              <label key={`${ref.entityId}:${ref.versionId}`}>
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => {
                    const next = checked
                      ? selected.filter(
                          (value) =>
                            value.entityId !== ref.entityId || value.versionId !== ref.versionId,
                        )
                      : [...selected, ref];
                    setDraft(next.length === 0 ? "" : JSON.stringify(next));
                  }}
                />
                {item.sourceName ?? "资料名称未登记"} · {item.externalVersion ?? "已登记版本"}
              </label>
            );
          })
        )}
        {page?.nextCursor === undefined ? null : (
          <button type="button" onClick={() => setCursor(page.nextCursor)}>
            下一页资料
          </button>
        )}
      </fieldset>
      <button type="submit" className="context-apply">
        应用来源
      </button>
      <button type="button" className="context-apply" onClick={() => setEditing(false)}>
        取消
      </button>
      {invalid && <span role="alert">请选择有效的资料版本后应用</span>}
    </form>
  );
};

export const AppShell = ({
  pathname,
  route,
  registry,
  context,
  routeContent,
  todoInMain,
  actions,
  actionFailure,
  projectOptions,
  projectOptionsMore,
  projectOptionsFailed,
  spatialScopeOptions,
  processNodeOptions,
  onNavigate,
  onContextChange,
  onClearRevision,
  onLogout,
  sessionAuthenticated,
  systemAdministrator,
  initialDockPanel,
  evidence,
  evidenceContextRevision,
  contextSummary,
  versionAuditSummary,
  relatedObjects,
  agentContribution,
}: AppShellPropsV1): ReactNode => {
  const { mode, setMode, canSwitch } = useViewMode();
  // 注销生命周期：进行中禁止重复提交；失败保持现有会话并提供重试。
  const [logoutPending, setLogoutPending] = useState(false);
  const [logoutFailed, setLogoutFailed] = useState(false);
  // CH-2 D-02 / S01 D-11：左栏在 152px 与 48px 间由用户显式切换；视口不超过
  // 1180px 时自动折叠为 48px，用户仍可手动展开。
  // 渲染态是「用户手动选择 ?? 自动值」：手动选择优先，自动值不改写用户的长期偏好，
  // 视口变宽后回到用户此前的手动选择。SSR 与无 window 时保持展开默认值。
  const [navCompactManual, setNavCompactManual] = useState<boolean | undefined>(undefined);
  const [navAutoCompact, setNavAutoCompact] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return undefined;
    // 阈值与 theme/tokens.css 的 --bp-nav-collapse 同值；媒体查询必须写字面量。
    const query = window.matchMedia(`(max-width: ${NAV_COLLAPSE_BREAKPOINT_PX}px)`);
    const apply = (matches: boolean): void => setNavAutoCompact(matches);
    apply(query.matches);
    const onChange = (event: MediaQueryListEvent): void => apply(event.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);
  const navCompact = navCompactManual ?? navAutoCompact;
  // 停靠区在窄宽下自动收起：自动值只压制默认展开与助手聚焦带来的展开，
  // 用户显式选择过的页签仍然优先；视口变宽后回到既有默认与用户选择。
  const [dockAutoCollapsed, setDockAutoCollapsed] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return undefined;
    const query = window.matchMedia(`(max-width: ${DOCK_COLLAPSE_BREAKPOINT_PX}px)`);
    const apply = (matches: boolean): void => setDockAutoCollapsed(matches);
    apply(query.matches);
    const onChange = (event: MediaQueryListEvent): void => apply(event.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);
  const toggleNavCompact = (): void => setNavCompactManual(!(navCompactManual ?? navAutoCompact));
  // S01 D-10：简洁视图默认展开停靠区并选中首个获权页签（优先助手，无助手权时待办，
  // 两类入口权都被拒时整体收起）。完整视图沿用既有待办默认。
  const dockContributions = useMemo(() => dockContributionsV1(actions), [actions]);
  const defaultDockPanel = useMemo<DockPanelV1>(() => {
    if (mode === "full") return "todo";
    if (dockContributions.includes("agent")) return "agent";
    if (dockContributions.includes("todo")) return "todo";
    return "closed";
  }, [mode, dockContributions]);
  // 用户显式选择的停靠页签；还没有选择时按模式与入口权算默认值。
  // 停靠区只呈现已获权的页签：默认页签本身不可用时整体收起，而不是让停靠区
  // 在渲染后再把状态改写成收起——那会把用户的选择改写成一次未经选择的收起。
  const permittedDockPanel = useCallback(
    (panel: DockPanelV1): boolean => panel === "closed" || dockContributions.includes(panel),
    [dockContributions],
  );
  const [dockOverride, setDockOverride] = useState<DockPanelV1 | null>(initialDockPanel ?? null);
  // 用户是否显式选择过停靠页签（含路由传入的初始页签）：窄宽自动收起不改写用户的选择。
  const [dockUserChosen, setDockUserChosen] = useState(initialDockPanel !== undefined);
  const changeDockPanel = useCallback((panel: DockPanelV1): void => {
    setDockOverride(panel);
    setDockUserChosen(true);
  }, []);
  const requestedDockPanel = dockOverride ?? defaultDockPanel;
  const dockPanel: DockPanelV1 =
    dockAutoCollapsed && !dockUserChosen
      ? "closed"
      : permittedDockPanel(requestedDockPanel)
        ? requestedDockPanel
        : permittedDockPanel(defaultDockPanel)
          ? defaultDockPanel
          : "closed";
  const agentFocusKey =
    agentContribution?.kind === "ready" ? agentContribution.focusKey : undefined;
  useEffect(() => {
    if (agentFocusKey) setDockOverride("agent");
  }, [agentFocusKey]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  // 入口资格三态由条目表统一算出：NavGroups 只消费结果，不自行推断权限。
  const permissions = useMemo(
    () =>
      Object.freeze(
        Object.fromEntries(
          WEB_NAV_ENTRIES_V1.map((entry) => [
            entry.id,
            navigationPermission(entry, actions, sessionAuthenticated === true),
          ]),
        ) as Record<WebNavEntryIdV1, NavigationPermissionStateV1>,
      ),
    [actions, sessionAuthenticated],
  );
  // 当前模式下实际渲染的条目位：键盘数字快捷键与帮助文案都按这一份集合计算。
  const renderedEntries = useMemo(() => navEntriesForMode(WEB_NAV_ENTRIES_V1, mode), [mode]);
  const shortcutsRef = useRef<HTMLDialogElement | null>(null);
  const shortcutsTriggerRef = useRef<HTMLButtonElement | null>(null);
  const navigationPrefix = useRef(0);
  useEffect(() => {
    const dialog = shortcutsRef.current;
    if (shortcutsOpen && dialog !== null && !dialog.open) dialog.showModal();
    else if (!shortcutsOpen && dialog?.open) {
      dialog.close();
      shortcutsTriggerRef.current?.focus();
    }
  }, [shortcutsOpen]);
  const searchTriggerRef = useRef<HTMLButtonElement | null>(null);
  const logoutClick = (): void => {
    if (onLogout === undefined || logoutPending) return;
    setLogoutPending(true);
    setLogoutFailed(false);
    void onLogout().then(
      () => setLogoutPending(false),
      () => {
        setLogoutPending(false);
        setLogoutFailed(true);
      },
    );
  };
  useEffect(() => {
    focusMainHeading();
  }, [pathname, context.revision]);
  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (document.querySelector("dialog:modal") !== null) return;
      if ((event.ctrlKey || event.metaKey) && event.key === "\\") {
        event.preventDefault();
        toggleNavCompact();
        return;
      }
      const typing =
        event.target instanceof Element &&
        event.target.closest("input, textarea, select, [contenteditable=true]") !== null;
      if (!typing && !event.ctrlKey && !event.metaKey && !event.altKey) {
        if (event.key === "?") {
          event.preventDefault();
          setShortcutsOpen(true);
          return;
        }
        if (event.key.toLowerCase() === "g") {
          navigationPrefix.current = Date.now();
          return;
        }
        const entry =
          Date.now() - navigationPrefix.current < 1000
            ? renderedEntries[Number(event.key) - 1]
            : undefined;
        navigationPrefix.current = 0;
        if (
          entry !== undefined &&
          !entry.path.includes(":") &&
          permissions[entry.id] !== "denied"
        ) {
          event.preventDefault();
          onNavigate?.(entry.routeId);
          return;
        }
      }
      if (
        !isSearchShortcutV1({
          key: event.key,
          ctrlKey: event.ctrlKey,
          metaKey: event.metaKey,
          isComposing: event.isComposing,
        })
      )
        return;
      event.preventDefault();
      setSearchOpen(true);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onNavigate, permissions, renderedEntries]);
  // 工程切换后旧结果不属于当前工程：面板收起，结果随卸载清空。
  useEffect(() => {
    setSearchOpen(false);
  }, [context.projectId]);
  const closeSearch = (): void => {
    setSearchOpen(false);
    window.requestAnimationFrame(() => searchTriggerRef.current?.focus({ preventScroll: true }));
  };
  // 既有上下文状态：工程上下文读取的真实结果与工程目录续读入口。
  // 范围条只呈现既有读面给出的事实，不推断就绪或覆盖状态。
  const engineering = useEngineeringOptional();
  const engineeringStatus =
    engineering === null
      ? null
      : engineering.state.kind === "forbidden"
        ? "当前无法访问工程上下文"
        : engineering.state.kind === "error"
          ? "工程上下文读取失败"
          : engineering.state.kind === "loading"
            ? "上下文加载中…"
            : null;
  const scopeStatus = (
    <>
      {projectOptionsMore === undefined ? null : (
        <button type="button" onClick={projectOptionsMore}>
          {projectOptionsFailed ? "重试工程列表" : "更多工程"}
        </button>
      )}
      {projectOptionsFailed ? <span role="status">工程列表暂时无法读取</span> : null}
      {engineeringStatus !== null ? (
        <span className="context-status" role="status">
          {engineeringStatus}
        </span>
      ) : null}
    </>
  );
  const visibleEvidence = evidenceContextRevision === context.revision ? evidence : undefined;
  const hasContextDetails =
    contextSummary !== undefined ||
    versionAuditSummary !== undefined ||
    relatedObjects !== undefined ||
    visibleEvidence !== undefined;
  const activeRouteId = route.kind === "matched" ? route.route.routeId : null;
  const title = routeTitle(route);
  const adminPath =
    systemAdministrator === true ? routePathFor(pages.F8.routeId, registry) : undefined;
  const latestRevision =
    engineering !== null && engineering.state.kind === "ready"
      ? engineering.state.value.currentProjectRevisionRef?.reference
      : undefined;
  const selectedRevisionId = engineering?.selector.revisionId ?? null;
  const isStaleRevision =
    context.projectId !== null &&
    selectedRevisionId !== null &&
    latestRevision !== undefined &&
    selectedRevisionId !== latestRevision.versionId &&
    selectedRevisionId !== `${latestRevision.entityId}@${latestRevision.versionId}`;
  const clearStaleRevision = (): void => {
    if (onClearRevision !== undefined) {
      onClearRevision();
      return;
    }
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      params.delete("revision");
      const query = params.toString();
      window.history.replaceState(
        {},
        "",
        `${window.location.pathname}${query === "" ? "" : `?${query}`}`,
      );
      window.dispatchEvent(new PopStateEvent("popstate"));
    }
  };
  return (
    <div
      className="app-shell"
      data-view-mode={mode}
      data-nav={navCompact ? "compact" : "expanded"}
      data-dock={dockPanel === "closed" ? "closed" : "open"}
    >
      <a className="skip-link" href="#main-content">
        跳到主内容
      </a>
      <header className="app-header">
        <a
          className="app-brand"
          href={routePathFor(pages.S1.routeId, registry) ?? pages.S1.path}
          onClick={(event) => navigateClick(event, pages.S1.routeId, onNavigate)}
        >
          <span className="app-brand-mark" aria-hidden="true">
            <Icon name="overview" size={14} />
          </span>
          <span className="app-header-title">RiskFlow</span>
        </a>
        <div className="app-header-meta" aria-label="用户入口">
          {/*
            CH-9 D-08：顶栏搜索是唯一打开手势之外的第二入口（Ctrl/Meta+K）。
            面板挂在这里而不是页面里：它属于宿主外壳，跨页可用。
          */}
          <div className="app-search">
            <button
              ref={searchTriggerRef}
              type="button"
              data-search-trigger="true"
              className="app-omnibox"
              aria-label="搜索"
              aria-expanded={searchOpen}
              aria-controls={searchOpen ? "app-search-panel" : undefined}
              onClick={() => {
                if (searchOpen) closeSearch();
                else setSearchOpen(true);
              }}
            >
              <span className="app-omnibox-label">
                <Icon name="search" size={14} />
                <span>搜索风险、资料、任务，或跳转…</span>
              </span>
              <kbd>Ctrl K</kbd>
            </button>
            {searchOpen ? (
              <SearchPanel
                projectId={context.projectId}
                onClose={closeSearch}
                permissions={permissions}
              />
            ) : null}
          </div>
          <details className="app-engineering-menu">
            <summary>
              {projectOptions?.find((option) => option.projectId === context.projectId)?.label ??
                "资料来源"}
            </summary>
            {/* 资料来源声明留在原工程菜单：它不是范围选择器，选择语义与评估页一致。 */}
            <AssessmentSourcePicker projectId={context.projectId} />
          </details>
          {canSwitch && <ModeSwitch mode={mode} onChange={setMode} />}
          <details className="app-user-menu">
            <summary>用户</summary>
            <div className="app-user-popover">
              <button
                ref={shortcutsTriggerRef}
                type="button"
                onClick={() => setShortcutsOpen(true)}
              >
                快捷键
              </button>
              {adminPath && (
                <a
                  className="app-header-link"
                  data-user-role="administrator"
                  href={adminPath}
                  onClick={(event) => navigateClick(event, pages.F8.routeId, onNavigate)}
                >
                  {pages.F8.title}
                </a>
              )}
              {onLogout === undefined || sessionAuthenticated !== true ? null : (
                <>
                  <button
                    type="button"
                    onClick={logoutClick}
                    // 注销进行中不允许重复提交：重复点击会产生并发注销。
                    disabled={logoutPending}
                    aria-busy={logoutPending}
                  >
                    登出
                  </button>
                  {logoutFailed ? (
                    <button type="button" onClick={logoutClick} disabled={logoutPending}>
                      重试登出
                    </button>
                  ) : null}
                </>
              )}
            </div>
          </details>
        </div>
      </header>
      <div className="app-scope-area">
        <ScopeRibbon
          context={context}
          projects={projectOptions ?? []}
          spatialScopes={spatialScopeOptions ?? []}
          processNodes={processNodeOptions ?? []}
          onContextAction={(action) => onContextChange?.(action)}
          status={scopeStatus}
        />
        {isStaleRevision ? (
          <div className="app-version-banner" role="status" data-version-banner="true">
            <span className="app-version-banner-text">
              <Icon name="info" size={14} />
              <span>
                当前地址指向历史工程修订（<code className="mono">{selectedRevisionId}</code>
                ），并非当前最新工程修订（
                <code className="mono">{latestRevision.versionId}</code>
                ）。
              </span>
            </span>
            <button
              type="button"
              className="rf-btn rf-btn--sm"
              data-clear-revision="true"
              onClick={clearStaleRevision}
            >
              切回最新修订
            </button>
          </div>
        ) : null}
      </div>
      <nav className="app-nav" aria-label="业务导航">
        <button
          type="button"
          className="app-nav-toggle"
          aria-expanded={!navCompact}
          aria-controls="app-nav-list"
          aria-label={navCompact ? "展开导航" : "收起导航"}
          onClick={toggleNavCompact}
        >
          <Icon name="collapse" size={16} />
          <span className="app-nav-label">{navCompact ? "展开导航" : "收起导航"}</span>
        </button>
        <NavGroups
          entries={WEB_NAV_ENTRIES_V1}
          mode={mode}
          permissions={permissions}
          activeRouteId={activeRouteId}
          registry={registry}
          onNavigate={onNavigate}
        />
      </nav>
      <main id="main-content" className="app-main" aria-labelledby="main-heading">
        {/*
          C37 D-17：页面标题由业务页面自己的 `<h1>` 承担，这里只保留跳转目标与
          可读标题文本。若外壳再出一个 h1，同页会出现两个一级标题，既破坏文档大纲，
          也让按 level=1 定位标题的验收变得不唯一。
        */}
        <p id="main-heading" className="visually-hidden" tabIndex={-1}>
          {title}
        </p>
        <p className="visually-hidden" role="status" aria-live="polite">
          {title}
        </p>
        {/*
          CH-9 D-08：原「上下文」停靠页签的摘要、版本审计、关联对象与证据内移到所属页面，
          收在一处可操作的 details 里；证据仍只在同一上下文修订内呈现。
        */}
        {hasContextDetails ? (
          <details className="app-context-details" data-context-details="true">
            <summary>上下文与证据</summary>
            {contextSummary}
            {versionAuditSummary}
            {relatedObjects}
            {visibleEvidence === undefined ? null : <ContextEvidence content={visibleEvidence} />}
          </details>
        ) : null}
        {routeContent}
      </main>
      <RightDock
        panel={dockPanel}
        onPanelChange={changeDockPanel}
        actions={actions}
        actionFailure={actionFailure}
        todoContribution={
          todoInMain
            ? { kind: "ready", slot: () => <a href="#main-content">待办已在主区打开</a> }
            : TODO_DOCK_CONTRIBUTION
        }
        agentContribution={agentContribution}
      />
      <dialog
        ref={shortcutsRef}
        className="shortcut-help"
        aria-labelledby="shortcut-help-title"
        onCancel={() => setShortcutsOpen(false)}
      >
        <h2 id="shortcut-help-title">键盘快捷键</h2>
        <dl>
          <dt>Ctrl / ⌘ K</dt>
          <dd>打开搜索</dd>
          <dt>Ctrl / ⌘ \\</dt>
          <dd>展开或收起导航</dd>
          <dt>g，然后 1–{renderedEntries.length}</dt>
          <dd>切换业务导航</dd>
          <dt>?</dt>
          <dd>查看快捷键</dd>
          <dt>Esc</dt>
          <dd>关闭面板，返回原控件</dd>
        </dl>
        <button type="button" onClick={() => setShortcutsOpen(false)}>
          关闭
        </button>
      </dialog>
    </div>
  );
};
