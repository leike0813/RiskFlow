import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type MouseEvent,
  type ReactNode,
} from "react";

import type { ModuleCapabilityV1, SpatialScopeRefV1 } from "@riskflow/contracts/ports";

import { decodeSafeHttpError, type SafeHttpErrorV1 } from "../api/errors.js";
import { focusMainHeading } from "../shared/focus.js";
import { useEngineeringOptional } from "../api/engineering.js";
import { readAssessmentSourceSelection } from "../api/client.js";
import { selectorFromSearch } from "../api/context.js";
import { listSourceCatalog, type SourceCatalogPageView } from "../api/operations.js";
import { Icon, type IconName } from "../components/icons.js";
import type { WebContextActionV1, WebContextV1 } from "../app/state.js";
import { routePathFor, type WebRouteRegistryV1, type WebRouteResolutionV1 } from "../app/routes.js";
import {
  navigationPermission,
  WEB_NAVIGATION_V1,
  type NavigationPermissionStateV1,
} from "./navigation.js";
import {
  RightDock,
  type AgentContributionV1,
  type DockPanelV1,
  type TodoContributionV1,
} from "./dock/RightDock.js";
import { TodoPanel } from "./dock/TodoPanel.js";
import { isSearchShortcutV1, SearchPanel } from "./SearchPanel.js";
import "./AppShell.css";
import { useViewMode } from "../app/viewMode.js";
import "../components/ViewDisclosure.css";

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

export type WebProjectOptionV1 = Readonly<{ projectId: string; label: string }>;
export type WebSpatialScopeOptionV1 = Readonly<{ ref: SpatialScopeRefV1; label: string }>;
export type WebProcessNodeOptionV1 = Readonly<{ processNodeId: string; label: string }>;

export type AppShellPropsV1 = Readonly<{
  pathname: string;
  route: WebRouteResolutionV1;
  registry: WebRouteRegistryV1;
  context: WebContextV1;
  routeContent?: ReactNode | undefined;
  todoInMain?: boolean | undefined;
  capabilities?: readonly ModuleCapabilityV1[] | undefined;
  /** 入口能力读取的技术故障：保留已获准位置并给出重试，不解释为零事项。 */
  capabilityFailure?: Readonly<{ error: SafeHttpErrorV1; retry: () => void }> | undefined;
  projectOptions?: readonly WebProjectOptionV1[] | undefined;
  projectOptionsMore?: (() => void) | undefined;
  projectOptionsFailed?: boolean | undefined;
  spatialScopeOptions?: readonly WebSpatialScopeOptionV1[] | undefined;
  processNodeOptions?: readonly WebProcessNodeOptionV1[] | undefined;
  onNavigate?: ((routeId: string) => void) | undefined;
  onContextChange?: ((action: WebContextActionV1) => void) | undefined;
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

/**
 * 系统管理地址。
 *
 * 全部来自已登记的业务路由（辅助入口，不占一级导航）。
 * 入口只对当前服务端确认的系统管理员呈现，且不依赖工程上下文。
 */
const ADMINISTRATOR_MENU_V1: readonly Readonly<{ routeId: string; label: string }>[] =
  Object.freeze([
    Object.freeze({ routeId: "business.ops.access", label: "账号与权限" }),
    Object.freeze({ routeId: "business.ops.data.sources", label: "数据来源" }),
    Object.freeze({ routeId: "business.ops.health", label: "系统健康" }),
    Object.freeze({ routeId: "business.ops.model.versions", label: "模型版本" }),
    Object.freeze({ routeId: "business.ops.backup", label: "备份" }),
    Object.freeze({ routeId: "business.ops.workflows", label: "工作流管理" }),
  ]);

const navigateClick = (
  event: MouseEvent<HTMLAnchorElement>,
  routeId: string,
  onNavigate: ((routeId: string) => void) | undefined,
): void => {
  if (
    onNavigate === undefined ||
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  )
    return;
  event.preventDefault();
  onNavigate(routeId);
};

/**
 * 上下文证据的只读呈现：脱敏只给结构定位，正文只在真实未脱敏时呈现，
 * 安全错误只给码值，不泄露原始载荷。
 */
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

const ContextSelectors = ({
  context,
  projectOptions,
  projectOptionsMore,
  projectOptionsFailed,
  spatialScopeOptions,
  processNodeOptions,
  onContextChange,
}: Pick<
  AppShellPropsV1,
  | "context"
  | "projectOptions"
  | "projectOptionsMore"
  | "projectOptionsFailed"
  | "spatialScopeOptions"
  | "processNodeOptions"
  | "onContextChange"
>): ReactNode => {
  const onProjectChange = (event: ChangeEvent<HTMLSelectElement>): void =>
    onContextChange?.({ type: "project-selected", projectId: event.currentTarget.value || null });
  const onSpatialChange = (event: ChangeEvent<HTMLSelectElement>): void => {
    const option = spatialScopeOptions?.find(
      (item) =>
        `${item.ref.reference.entityId}:${item.ref.reference.versionId}` ===
        event.currentTarget.value,
    );
    onContextChange?.({ type: "spatial-scope-selected", spatialScopeRef: option?.ref ?? null });
  };
  const onProcessChange = (event: ChangeEvent<HTMLSelectElement>): void =>
    onContextChange?.({
      type: "process-node-selected",
      processNodeId: event.currentTarget.value || null,
    });
  // 工程 context-read 的真实结果由门禁注入；外壳据此说明当前工程可不可读，
  // 不从每条业务读的失败反推，也不因无权而谎称工程存在或不存在。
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
  const visibleProjects =
    context.projectId === null ||
    projectOptions?.some((option) => option.projectId === context.projectId) === true
      ? projectOptions
      : [{ projectId: context.projectId, label: "当前工程" }, ...(projectOptions ?? [])];
  const spatialValue =
    context.spatialScopeRef === null
      ? ""
      : `${context.spatialScopeRef.reference.entityId}:${context.spatialScopeRef.reference.versionId}`;

  return (
    <div className="context-bar" aria-label="工程上下文">
      <label>
        工程
        <select value={context.projectId ?? ""} onChange={onProjectChange}>
          <option value="">未选择工程</option>
          {/*
            当前工程必须始终出现在选项里：它可能来自「工程标识」入口而不是 URL，
            此时不在 projectOptions 中。缺了这一条，下拉会显示「未选择工程」
            而上下文其实已切换，界面就在说假话。
          */}
          {(visibleProjects ?? []).map((option) => (
            <option key={option.projectId} value={option.projectId}>
              {option.label === option.projectId ? "工程名称未登记" : option.label}
            </option>
          ))}
        </select>
      </label>
      {projectOptionsMore === undefined ? null : (
        <button type="button" onClick={projectOptionsMore}>
          {projectOptionsFailed ? "重试工程列表" : "更多工程"}
        </button>
      )}
      {projectOptionsFailed ? <span role="status">工程列表暂时无法读取</span> : null}
      <label>
        空间区段
        <select
          value={spatialValue}
          onChange={onSpatialChange}
          disabled={context.projectId === null}
        >
          <option value="">未选择空间区段</option>
          {spatialScopeOptions?.map((option) => (
            <option
              key={`${option.ref.reference.entityId}:${option.ref.reference.versionId}`}
              value={`${option.ref.reference.entityId}:${option.ref.reference.versionId}`}
            >
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        工序节点
        <select
          value={context.processNodeId ?? ""}
          onChange={onProcessChange}
          disabled={context.projectId === null}
        >
          <option value="">未选择工序节点</option>
          {processNodeOptions?.map((option) => (
            <option key={option.processNodeId} value={option.processNodeId}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <AssessmentSourcePicker projectId={context.projectId} />
      {engineeringStatus !== null ? (
        <span className="context-status" role="status">
          {engineeringStatus}
        </span>
      ) : null}
    </div>
  );
};

const NavigationItem = ({
  item,
  permission,
  active,
  registry,
  onNavigate,
}: {
  item: (typeof WEB_NAVIGATION_V1)[number];
  permission: NavigationPermissionStateV1;
  active: boolean;
  registry: WebRouteRegistryV1;
  onNavigate?: ((routeId: string) => void) | undefined;
}): ReactNode => {
  const path = routePathFor(item.routeId, registry) ?? item.path;
  const icon: IconName =
    item.id === "projects" ? "project" : item.id === "materials" ? "knowledge" : item.id;
  // C37 D-17：会话自省不返回能力清单，客户端无从判断。`unknown` 不能渲染成
  // 永久的「权限检查中」——那是界面在说一件永远不成立的话。能力未知时保持可点击，
  // 真正的无权由每条业务读在服务端判定并以 forbidden 状态呈现。
  if (permission === "denied")
    return (
      <>
        <span
          role="link"
          aria-disabled="true"
          tabIndex={0}
          data-navigation={item.id}
          data-navigation-state={permission}
          aria-describedby={`${item.id}-navigation-reason`}
        >
          <Icon name={icon} size={16} />
          <span className="app-nav-label">{item.label}</span>
        </span>
        <span id={`${item.id}-navigation-reason`} className="visually-hidden">
          当前账号无法进入{item.label}
        </span>
      </>
    );
  return (
    <a
      href={path}
      aria-current={active ? "page" : undefined}
      data-navigation={item.id}
      aria-label={item.label}
      onClick={(event) => navigateClick(event, item.routeId, onNavigate)}
    >
      <Icon name={icon} size={16} />
      <span className="app-nav-label">{item.label}</span>
    </a>
  );
};

export const AppShell = ({
  pathname,
  route,
  registry,
  context,
  routeContent,
  todoInMain,
  capabilities,
  capabilityFailure,
  projectOptions,
  projectOptionsMore,
  projectOptionsFailed,
  spatialScopeOptions,
  processNodeOptions,
  onNavigate,
  onContextChange,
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
  const { mode, setMode } = useViewMode();
  // 注销生命周期：进行中禁止重复提交；失败保持现有会话并提供重试。
  const [logoutPending, setLogoutPending] = useState(false);
  const [logoutFailed, setLogoutFailed] = useState(false);
  // CH-2 D-02：左栏在 152px 与 48px 间由用户显式切换，只在组件短生命周期内保存开合，
  // 不持久化也不影响导航条目本身——折叠不卸载导航、不丢焦点。
  const [navCompact, setNavCompact] = useState(false);
  const [dockPanel, setDockPanel] = useState<DockPanelV1>(
    initialDockPanel ?? (mode === "simple" ? "closed" : "todo"),
  );
  const agentFocusKey =
    agentContribution?.kind === "ready" ? agentContribution.focusKey : undefined;
  useEffect(() => {
    if (agentFocusKey) setDockPanel("agent");
  }, [agentFocusKey]);
  useEffect(() => {
    if (mode === "simple") setDockPanel("closed");
  }, [mode]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const permissionFor = useMemo(
    () =>
      (item: (typeof WEB_NAVIGATION_V1)[number]): NavigationPermissionStateV1 =>
        navigationPermission(item, capabilities, sessionAuthenticated === true),
    [capabilities, sessionAuthenticated],
  );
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
        setNavCompact((value) => !value);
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
        const item =
          Date.now() - navigationPrefix.current < 1000
            ? WEB_NAVIGATION_V1[Number(event.key) - 1]
            : undefined;
        navigationPrefix.current = 0;
        if (item !== undefined && permissionFor(item) !== "denied") {
          event.preventDefault();
          onNavigate?.(item.routeId);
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
  }, [onNavigate, permissionFor]);
  // 工程切换后旧结果不属于当前工程：面板收起，结果随卸载清空。
  useEffect(() => {
    setSearchOpen(false);
  }, [context.projectId]);
  const closeSearch = (): void => {
    setSearchOpen(false);
    window.requestAnimationFrame(() => searchTriggerRef.current?.focus({ preventScroll: true }));
  };
  const visibleEvidence = evidenceContextRevision === context.revision ? evidence : undefined;
  const hasContextDetails =
    contextSummary !== undefined ||
    versionAuditSummary !== undefined ||
    relatedObjects !== undefined ||
    visibleEvidence !== undefined;
  const activeSection = route.kind === "matched" ? route.route.section : null;
  const title = routeTitle(route);
  /**
   * CH-9 D-10：系统管理入口是用户菜单里的五条既有管理地址。
   *
   * 路径只从注册表解析：未登记的条目不发明路径，也不退化成别的合法对象。
   * 管理入口与工程上下文相互独立——没有工程时同样可达。
   */
  const administratorEntries =
    systemAdministrator === true
      ? ADMINISTRATOR_MENU_V1.map((entry) => ({
          ...entry,
          path: routePathFor(entry.routeId, registry),
        })).filter((entry): entry is typeof entry & { path: string } => entry.path !== undefined)
      : [];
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
        <p className="app-header-title">RiskFlow</p>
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
              <span>搜索风险、资料、任务，或输入命令…</span>
              <kbd>Ctrl K</kbd>
            </button>
            {searchOpen ? (
              <SearchPanel projectId={context.projectId} onClose={closeSearch} />
            ) : null}
          </div>
          <details className="app-engineering-menu">
            <summary>
              {projectOptions?.find((option) => option.projectId === context.projectId)?.label ??
                "工程上下文"}
            </summary>
            <ContextSelectors
              context={context}
              projectOptions={projectOptions}
              projectOptionsMore={projectOptionsMore}
              projectOptionsFailed={projectOptionsFailed}
              spatialScopeOptions={spatialScopeOptions}
              processNodeOptions={processNodeOptions}
              onContextChange={onContextChange}
            />
          </details>
          <div className="view-mode-switch" role="group" aria-label="视图模式">
            <button
              type="button"
              aria-pressed={mode === "simple"}
              onClick={() => setMode("simple")}
            >
              简洁视图
            </button>
            <button type="button" aria-pressed={mode === "full"} onClick={() => setMode("full")}>
              完整视图
            </button>
          </div>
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
              {systemAdministrator !== true ? null : administratorEntries.length === 0 ? (
                <span data-user-role="administrator">系统管理员</span>
              ) : (
                <nav className="app-header-menu" aria-label="系统管理">
                  {administratorEntries.map((entry) => (
                    <a
                      key={entry.routeId}
                      className="app-header-link"
                      data-user-role="administrator"
                      data-administrator-route={entry.routeId}
                      href={entry.path}
                      onClick={(event) => navigateClick(event, entry.routeId, onNavigate)}
                    >
                      {entry.label}
                    </a>
                  ))}
                </nav>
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
      <nav className="app-nav" aria-label="业务导航">
        <button
          type="button"
          className="app-nav-toggle"
          aria-expanded={!navCompact}
          aria-controls="app-nav-list"
          aria-label={navCompact ? "展开导航" : "收起导航"}
          onClick={() => setNavCompact((current) => !current)}
        >
          <Icon name="overview" size={16} />
          <span className="app-nav-label">{navCompact ? "展开导航" : "收起导航"}</span>
        </button>
        <ul id="app-nav-list">
          {WEB_NAVIGATION_V1.map((item) => (
            <li key={item.id}>
              <NavigationItem
                item={item}
                permission={permissionFor(item)}
                active={activeSection === item.id}
                registry={registry}
                onNavigate={onNavigate}
              />
            </li>
          ))}
        </ul>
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
        onPanelChange={setDockPanel}
        capabilities={capabilities}
        capabilityFailure={capabilityFailure}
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
          <dt>g，然后 1–{WEB_NAVIGATION_V1.length}</dt>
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
