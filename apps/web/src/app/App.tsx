import { navigationPath, pages, pageForRoute } from "./pageAddressTable.js";
import { randomId } from "../shared/randomId.js";
import { ChangePasswordForm } from "../components/ChangePasswordForm.js";
import {
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { Route, Routes } from "react-router-dom";
import { useInRouterContext, useLocation, useNavigate } from "react-router-dom";

import type { SpatialScopeRefV1 } from "@riskflow/contracts/ports";
import type { ActionV1 } from "@riskflow/contracts/vocabulary";

import {
  INITIAL_WEB_CONTEXT_V1,
  reduceWebContext,
  type SessionStateV1,
  type WebContextActionV1,
  type WebContextV1,
} from "./state.js";
import {
  resolveWebRoute,
  WEB_ROUTE_REGISTRY_V1,
  type WebRouteRegistryV1,
  type WebRouteResolutionV1,
} from "./routes.js";
import { AppShell, type AppShellPropsV1 } from "../shell/AppShell.js";
import { ReviewOverlay } from "../shell/ReviewOverlay.js";
import type { SafeHttpErrorV1 } from "../api/errors.js";
import { safeErrorFields } from "../shared/page-shells/PageFrame.js";
import { PageFrame, type PageRegionV1 } from "../shared/page-shells/PageFrame.js";
import type { SessionChangePasswordInputV1, SessionLoginInputV1 } from "../api/http.js";
import { useAgentDockContribution } from "../agent/AgentDock.js";
import {
  projectPathWithSelector,
  searchExpressesRange,
  selectorForProject,
  selectorFromSearch,
} from "../api/context.js";
import { ScopeActionProvider } from "./ScopeActionProvider.js";

/** 评估单元精确引用是否同一份：范围三元组比对只看身份与版本。 */
const sameSpatialScope = (
  left: SpatialScopeRefV1 | null,
  right: SpatialScopeRefV1 | null,
): boolean =>
  left?.kind === right?.kind &&
  left?.reference.entityId === right?.reference.entityId &&
  left?.reference.versionId === right?.reference.versionId;

export type AppPropsV1 = Readonly<{
  pathname?: string;
  session?: SessionStateV1;
  context?: WebContextV1;
  registry?: WebRouteRegistryV1;
  actions?: readonly ActionV1[];
  /** 入口动作读取的技术故障：带安全原因与重试；未就绪或无权都不走这里。 */
  actionFailure?:
    | Readonly<{
        error: SafeHttpErrorV1;
        retry: () => void;
      }>
    | undefined;
  projectOptions?: AppShellPropsV1["projectOptions"];
  projectOptionsMore?: AppShellPropsV1["projectOptionsMore"];
  projectOptionsFailed?: AppShellPropsV1["projectOptionsFailed"];
  spatialScopeOptions?: AppShellPropsV1["spatialScopeOptions"];
  processNodeOptions?: AppShellPropsV1["processNodeOptions"];
  /**
   * CH-9 D-10：当前会话的系统管理资格。
   *
   * 只由服务端身份事实给出；资格未知时不呈现管理入口，
   * 也不据此推断工程业务权。管理入口与工程上下文相互独立。
   */
  systemAdministrator?: boolean | undefined;
  onLogin?: (input: SessionLoginInputV1) => void;
  onChangePassword?: (input: SessionChangePasswordInputV1) => void;
  /** 恢复失败后的重试入口：重发同一条自省，不绕过既有工程门禁。 */
  onRetrySessionRestore?: () => void;
  /** 登出：宿主把真实会话终止动作交给外壳；失败由外壳呈现可重试。 */
  onLogout?: () => Promise<void>;
  routeContent?: (
    resolution: Extract<WebRouteResolutionV1, { kind: "matched" }>,
    context: WebContextV1,
  ) => ReactNode;
  initialDockPanel?: AppShellPropsV1["initialDockPanel"];
  evidence?: AppShellPropsV1["evidence"];
  evidenceContextRevision?: number;
  contextSummary?: ReactNode;
  versionAuditSummary?: ReactNode;
  relatedObjects?: ReactNode;
  agentContribution?: AppShellPropsV1["agentContribution"];
  /** 把真实工程上下文同步给宿主，供 EngineeringProvider 等上层门禁使用。 */
  onContextChange?: (context: WebContextV1) => void;
}>;

const initialPathname = (pathname: string | undefined): string => {
  if (pathname !== undefined) return pathname;
  if (typeof window === "undefined") return "/";
  return window.location.pathname;
};

/**
 * 会话路由的回跳目标。只接受同源相对路径：`//host` 这类协议相对写法会跳到外站，
 * 一律丢弃，缺省回跳交给既有路由解析。
 */
const nextTargetOf = (): string | null => {
  if (typeof window === "undefined") return null;
  const next = new URLSearchParams(window.location.search).get("next");
  return next !== null && /^\/(?!\/)/.test(next) ? next : null;
};

const pathOfTarget = (target: string): string => target.split("?")[0] ?? target;

/** 只有真正的会话路由才可接管匿名/受限门禁；业务页面一律不参与。 */
const isSessionRouteV1 = (
  resolution: WebRouteResolutionV1 | undefined,
): resolution is Extract<WebRouteResolutionV1, { kind: "matched" }> =>
  resolution !== undefined &&
  resolution.kind === "matched" &&
  (resolution.route.routeId === "session.login" ||
    resolution.route.routeId === "session.change-password");

/** 已建立正式或受限会话：此时才提供登出入口。 */
const isAuthenticatedSessionV1 = (session: SessionStateV1): boolean =>
  session.kind === "authenticated" || session.kind === "restricted";

const sessionPage = (title: string, content: ReactNode): ReactNode => (
  <div className="session-page">
    <main className="app-main" aria-labelledby="main-heading">
      <h1 id="main-heading" tabIndex={-1}>
        {title}
      </h1>
      {content}
    </main>
  </div>
);

const LoginPage = ({
  onLogin,
}: {
  onLogin?: ((input: SessionLoginInputV1) => void) | undefined;
}): ReactNode => {
  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (onLogin === undefined) return;
    const data = new FormData(event.currentTarget);
    const loginName = String(data.get("loginName") ?? "").trim();
    const password = String(data.get("password") ?? "");
    if (loginName === "" || password === "") return;
    // 登录尝试标识按次生成：会话恢复后重新登录是常规路径，固定标识会让第二次登录
    // 被服务端判定为同一笔幂等重放而直接冲突。
    onLogin({ loginAttemptId: `web-login-${randomId()}`, loginName, password });
  };
  return sessionPage(
    "登录",
    <form onSubmit={submit} noValidate>
      <label>
        登录名
        <input name="loginName" autoComplete="username" required />
      </label>
      <label>
        密码
        <input name="password" type="password" autoComplete="current-password" required />
      </label>
      <button type="submit" disabled={onLogin === undefined}>
        登录
      </button>
    </form>,
  );
};

const RestrictedPage = ({
  session,
  onChangePassword,
}: {
  session: Extract<SessionStateV1, { kind: "restricted" }>;
  onChangePassword?: ((input: SessionChangePasswordInputV1) => void) | undefined;
}): ReactNode =>
  session.metadata.passwordChangeRequired ? (
    <ChangePasswordForm onChangePassword={onChangePassword} />
  ) : (
    sessionPage("访问受限", <p data-session-state="restricted">当前会话受限</p>)
  );

const sessionContent = (input: {
  session: SessionStateV1;
  sessionRoute?: Extract<WebRouteResolutionV1, { kind: "matched" }> | undefined;
  onLogin?: ((value: SessionLoginInputV1) => void) | undefined;
  onChangePassword?: ((value: SessionChangePasswordInputV1) => void) | undefined;
  onRetrySessionRestore?: (() => void) | undefined;
}): ReactNode => {
  if (input.session.kind === "checking")
    return sessionPage("正在检查会话", <p data-session-state="checking">正在检查会话</p>);
  // C37 D-17：登录只保留一份实现。注册表提供了 `session.login` renderer 时用迁移后的
  // 表单（它会 await 真实登录并按 `next` 回跳）；否则退回内联最小表单，
  // 供不注册路由的独立宿主（如 SSR 外壳测试）继续使用。
  if (input.session.kind === "anonymous")
    return isSessionRouteV1(input.sessionRoute) ? (
      // 委派给迁移后的表单，但仍由外壳标注会话状态：
      // `data-session-state` 是既有可观察契约，不能因换实现而消失。
      <div data-session-state="anonymous">
        {input.sessionRoute!.route.render!(input.sessionRoute!)}
      </div>
    ) : (
      <LoginPage onLogin={input.onLogin} />
    );
  if (input.session.kind === "restricted")
    // C37 D-17：受限会话同样委派给已注册的改密路由，避免内联与迁入页两套表单。
    return isSessionRouteV1(input.sessionRoute) &&
      input.sessionRoute.route.routeId === "session.change-password" &&
      input.sessionRoute.route.render !== null ? (
      input.sessionRoute.route.render(input.sessionRoute)
    ) : (
      <RestrictedPage session={input.session} onChangePassword={input.onChangePassword} />
    );
  if (input.session.kind === "failed")
    return sessionPage(
      "会话不可用",
      <Fragment>
        <p data-session-state="failed">{safeErrorFields(input.session.error)}</p>
        <button
          type="button"
          data-session-retry="restore"
          onClick={input.onRetrySessionRestore}
          disabled={input.onRetrySessionRestore === undefined}
        >
          重试
        </button>
      </Fragment>,
    );
  return null;
};

/**
 * 门禁骨架只占位一个 detail 区域：权限态、不可用态与工程空态不承载业务正文，
 * 因此这里不按路由登记的区域数量渲染内容——只有真实 ready 页面才组合自己的区域。
 */
const gateRegion: readonly PageRegionV1<never>[] = [
  { descriptor: { key: "gate", kind: "detail" }, content: null },
];

const UnavailableRoute = ({ title, code }: { title: string; code: string }): ReactNode => (
  <PageFrame
    title={title}
    regions={gateRegion}
    state={{ kind: "unavailable", reasons: [{ code }] }}
  />
);

const routeContentFor = (input: {
  resolution: WebRouteResolutionV1;
  context: WebContextV1;
  actions?: readonly ActionV1[] | undefined;
  routeContent?: AppPropsV1["routeContent"] | undefined;
  systemAdministrator?: boolean | undefined;
}): ReactNode => {
  if (input.resolution.kind === "not-found")
    return <UnavailableRoute title="页面不可用" code="not-found" />;
  if (input.resolution.kind === "redirect")
    return <UnavailableRoute title="页面不可用" code="redirect-pending" />;
  const { route } = input.resolution;
  if (pageForRoute(route.routeId) === pages.F8 && input.systemAdministrator !== true)
    return <UnavailableRoute title={route.title} code="permission-required" />;
  if (route.contextRequirement !== "none" && input.context.projectId === null)
    return (
      <>
        <PageFrame
          title={route.title}
          regions={gateRegion}
          state={{ kind: "empty" }}
          emptyMessage="尚未选择工程"
        />
        <section className="app-start-guide" aria-label="开始使用">
          {input.systemAdministrator === true ? (
            <>
              <p>先创建工程负责人账号并开通工程，再由工程负责人登记工程信息和空间区段。</p>
              <a href="/ops/access">创建账号与开通工程</a>
            </>
          ) : (
            <p>请在顶部“当前范围”中选择工程。若没有可选工程，请联系系统管理员将你加入工程。</p>
          )}
        </section>
      </>
    );
  if (route.requiredViewActions !== null) {
    if (input.actions === undefined)
      return (
        <PageFrame
          title={route.title}
          regions={gateRegion}
          state={{ kind: "loading", previous: null }}
        />
      );
    const granted = input.actions;
    if (!route.requiredViewActions.every((action) => granted.includes(action)))
      return (
        <PageFrame
          title={route.title}
          regions={gateRegion}
          state={{ kind: "forbidden", requiredActions: route.requiredViewActions }}
        />
      );
  }
  if (
    route.contextRequirement === "process" &&
    (!input.context.spatialScopeRef || !input.context.engineeringProcessRef)
  )
    return (
      <section className="app-start-guide">
        <h1>{route.title}</h1>
        <p>请在范围条选择评估单元和本次工序。没有可选工序时，请联系项目管理员在工程准备页登记。</p>
      </section>
    );
  if (route.render === null) return <UnavailableRoute title={route.title} code="route-missing" />;
  const node =
    input.routeContent?.(input.resolution, input.context) ?? route.render(input.resolution);
  // C37 D-17：注册表拥有路由元数据，React Router 负责匹配与参数。
  // 迁入页面用 `useParams()` 取 :id 之类的段参数，必须有对应的 <Route> 匹配，
  // 否则参数恒为空，页面会在发请求前就拒绝。
  return (
    <Routes>
      <Route path={route.path} element={node} />
    </Routes>
  );
};

/**
 * Router 内的应用外壳。
 *
 * C37 D-17：React Router 6 BrowserRouter 统一拥有 history。页面内 `navigate()`
 * 走 pushState，不会触发 popstate，因此 pathname 必须来自 Router 的 location，
 * 否则登录后回跳深链会因本地 pathname 过期而丢失。
 */
const RoutedApp = (props: AppPropsV1): ReactNode => {
  const routerLocation = useLocation();
  const routerNavigate = useNavigate();
  // 解析必须带上 search：旧前缀别名要保留 `?project=…`，否则深链回跳会丢工程上下文。
  return (
    <AppShellBody
      {...props}
      routerPathname={routerLocation.pathname}
      routerSearch={routerLocation.search}
      routerNavigate={routerNavigate}
    />
  );
};

/** 不在 Router 内的宿主（如 SSR 外壳测试）：保留自持 history 行为。 */
const SelfHostedApp = (props: AppPropsV1): ReactNode => <AppShellBody {...props} />;

export const App = (props: AppPropsV1 = {}): ReactNode =>
  useInRouterContext() ? <RoutedApp {...props} /> : <SelfHostedApp {...props} />;

const AppShellBody = ({
  routerPathname,
  routerSearch,
  routerNavigate,
  ...props
}: AppPropsV1 & {
  readonly routerPathname?: string;
  readonly routerSearch?: string;
  readonly routerNavigate?: (to: string, options?: { replace?: boolean }) => void;
}): ReactNode => {
  const registry = props.registry ?? WEB_ROUTE_REGISTRY_V1;
  // 停靠区的 Agent 标签由 Agent 域自己填充：共享任务 Provider 在树内时给内容槽，
  // 否则（如 SSR 外壳测试）保持「不可用」。宿主仍可用 agentContribution 覆盖。
  const defaultAgentContribution = useAgentDockContribution();
  const agentContribution = props.agentContribution ?? defaultAgentContribution;
  // C37 D-17：React Router 6 BrowserRouter 统一拥有 history。
  // 页面内 `navigate()` 走 pushState，不会触发 popstate；因此在 Router 内必须以
  // Router 的 location 为准，否则登录后回跳深链会因本地 pathname 过期而丢失。
  // 不在 Router 内（如 SSR 外壳测试）时回退到既有自持 history。
  const inRouter = routerPathname !== undefined;
  const [selfPathname, setSelfPathname] = useState(() => initialPathname(props.pathname));
  const pathname = inRouter ? routerPathname : selfPathname;
  const session: SessionStateV1 = props.session ?? { kind: "anonymous" };
  const [context, setContext] = useState<WebContextV1>(
    () => props.context ?? INITIAL_WEB_CONTEXT_V1,
  );
  const routeTarget = routerSearch === undefined ? pathname : `${pathname}${routerSearch}`;
  const resolution = useMemo(() => resolveWebRoute(routeTarget, registry), [routeTarget, registry]);
  /**
   * CH-9 D-10：精确复核的全屏承载与短生命周期背景地址。
   *
   * 背景只记 URL 与工程身份，不缓存业务正文：页内打开精确复核时记录来路，
   * 关闭时回到该背景并重新读取。刷新或外部直达没有背景，仍用同一正文全屏呈现。
   * 切工程、注销与撤权清空背景，旧请求与旧选择因此不会跨工程复活。
   */
  const reviewOverlayRouteId = pages.F1.children[0].routeId;
  const isReviewRoute =
    resolution.kind === "matched" && resolution.route.routeId === reviewOverlayRouteId;
  const sessionIdentity =
    session.kind === "authenticated"
      ? `${session.metadata.sessionRef.entityId}:${session.metadata.sessionRef.versionId}`
      : undefined;
  const [reviewBackground, setReviewBackground] = useState<
    | Readonly<{
        url: string;
        projectId: string | null;
        sessionIdentity: string;
        focusTarget: HTMLElement | null;
      }>
    | undefined
  >(undefined);
  const previousTarget = useRef<string | undefined>(undefined);
  const focusTarget = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const capture = (event: MouseEvent): void => {
      if (event.target instanceof Element)
        focusTarget.current = event.target.closest<HTMLElement>("a");
    };
    document.addEventListener("click", capture, true);
    return () => document.removeEventListener("click", capture, true);
  }, []);
  useEffect(() => {
    if (
      sessionIdentity === undefined ||
      (reviewBackground !== undefined &&
        (reviewBackground.projectId !== context.projectId ||
          reviewBackground.sessionIdentity !== sessionIdentity ||
          props.actions?.includes("read-audit-and-trace") === false))
    ) {
      previousTarget.current = undefined;
      setReviewBackground(undefined);
    }
  }, [context.projectId, sessionIdentity, props.actions, reviewBackground]);
  useEffect(() => {
    if (!isReviewRoute) {
      previousTarget.current = routeTarget;
      setReviewBackground(undefined);
      return;
    }
    const from = previousTarget.current;
    previousTarget.current = routeTarget;
    if (from === undefined || from === routeTarget || sessionIdentity === undefined) return;
    // 只接受同工程且非复核自身的来路：跨工程背景不合法，刷新直达也没有背景。
    const fromPath = from.split("?")[0] ?? from;
    if (fromPath === pathname) return;
    const fromProject = new URLSearchParams(from.split("?")[1] ?? "").get("project");
    const currentProject = new URLSearchParams(routerSearch ?? "").get("project");
    if (fromProject !== currentProject || currentProject !== context.projectId) return;
    setReviewBackground({
      url: from,
      projectId: context.projectId,
      sessionIdentity,
      focusTarget: focusTarget.current,
    });
  }, [isReviewRoute, routeTarget, pathname, routerSearch, sessionIdentity]);
  const closeReview = (): void => {
    const background =
      reviewBackground?.projectId === context.projectId &&
      reviewBackground.sessionIdentity === sessionIdentity &&
      props.actions?.includes("read-audit-and-trace") !== false
        ? reviewBackground
        : undefined;
    setReviewBackground(undefined);
    if (background === undefined) {
      const fallback =
        context.projectId === null
          ? "/overview"
          : `/overview?project=${encodeURIComponent(context.projectId)}`;
      if (inRouter) routerNavigate?.(fallback, { replace: true });
      else if (typeof window !== "undefined") window.history.replaceState({}, "", fallback);
      return;
    }
    if (inRouter) routerNavigate?.(background.url, { replace: true });
    else if (typeof window !== "undefined") window.history.replaceState({}, "", background.url);
    if (background.focusTarget?.isConnected) background.focusTarget.focus({ preventScroll: true });
  };
  // 只有会话门禁路由才算 sessionRoute；Agent 与系统管理虽是辅助入口（section 为 null），
  // 却是合法业务深链，登录成功后必须原样返回，不能被重定向到概览。
  const sessionRoute = isSessionRouteV1(resolution) ? resolution : undefined;
  // 匿名与受限都带原深链回跳：登录或改密完成后回到进入会话门之前的那一页。
  // 已经带着 `next` 时直接沿用，不把会话页自身再套一层。
  const currentUrl = (): string =>
    typeof window === "undefined"
      ? pathname
      : `${window.location.pathname}${window.location.search}${window.location.hash}`;
  const returnTarget = (): string => nextTargetOf() ?? currentUrl();
  const browserTarget =
    session.kind === "anonymous"
      ? pathname === "/login"
        ? undefined
        : `/login?next=${encodeURIComponent(returnTarget())}`
      : session.kind === "restricted" && session.metadata.passwordChangeRequired
        ? pathname === "/change-password"
          ? undefined
          : `/change-password?next=${encodeURIComponent(returnTarget())}`
        : session.kind === "authenticated"
          ? (nextTargetOf() ??
            (resolution.kind === "redirect"
              ? // 旧前缀别名等重定向要跳到它自己的目标；
                // 否则深链会被"统一回概览"吞掉。
                resolution.to
              : sessionRoute !== undefined
                ? "/overview"
                : undefined))
          : undefined;
  const effectiveResolution =
    session.kind === "authenticated" &&
    (resolution.kind === "redirect" || sessionRoute !== undefined)
      ? resolveWebRoute("/overview", registry)
      : resolution;
  useEffect(() => {
    if (props.pathname !== undefined || typeof window === "undefined" || inRouter) return undefined;
    const onPopState = (): void => setSelfPathname(window.location.pathname);
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [props.pathname]);
  useEffect(() => {
    if (
      props.pathname !== undefined ||
      typeof window === "undefined" ||
      browserTarget === undefined
    )
      return;
    if (pathname === pathOfTarget(browserTarget)) return;
    // Router 内交由 Router 推进历史，保证 location 与页面看到的 pathname 一致。
    if (inRouter) routerNavigate?.(browserTarget, { replace: true });
    else {
      window.history.replaceState({}, "", browserTarget);
      setSelfPathname(pathOfTarget(browserTarget));
    }
  }, [browserTarget, pathname, props.pathname]);
  // 登录/改密后由 `next` 回到带 `?project=` 的深链时，URL 才是工程上下文的真实来源。
  // 宿主只在挂载时读过一次 URL，之后不再同步——这会让回跳后的页面永远停在空工程。
  // 依赖整条路由目标而不只是 pathname：同一路径上换 `?project=`（浏览器前进后退、
  // 页面内 pushState）同样是真实的工程切换，漏掉它会让旧工程的在途读取与节拍继续跑。
  useEffect(() => {
    if (typeof window === "undefined") return;
    const search = window.location.search;
    const fromUrl = selectorFromSearch(search);
    const projectFromUrl = fromUrl.projectId;
    // 工程从 URL 恢复：范围三元组随同一工程一并恢复，深链才不会退回工程级范围。
    if (projectFromUrl !== null && projectFromUrl !== context.projectId) {
      applyContext({
        type: "replace",
        context: {
          revision: context.revision,
          projectId: projectFromUrl,
          spatialScopeRef: fromUrl.spatialScopeRef ?? null,
          engineeringProcessRef: fromUrl.engineeringProcessRef ?? undefined,
        },
      });
      return;
    }
    // URL 未明示同一工程时不认范围：不成套或非法的值按未选择处理。
    if (projectFromUrl === null || projectFromUrl !== context.projectId) return;
    // URL 未表达范围时保持上下文范围：既有的 `scope`／`scopeVersion` 是页面自己的
    // 精确修订深链参数，不是范围三元组，不能据此清掉上下文里已有的范围。
    if (!searchExpressesRange(search)) return;
    const scopeRef = fromUrl.spatialScopeRef ?? null;
    const engineeringProcessRef = fromUrl.engineeringProcessRef ?? null;
    if (
      sameSpatialScope(scopeRef, context.spatialScopeRef) &&
      engineeringProcessRef?.reference.entityId ===
        context.engineeringProcessRef?.reference.entityId &&
      engineeringProcessRef?.reference.versionId ===
        context.engineeringProcessRef?.reference.versionId
    )
      return;
    applyContext({
      type: "replace",
      context: {
        revision: context.revision,
        projectId: context.projectId,
        spatialScopeRef: scopeRef,
        engineeringProcessRef: engineeringProcessRef ?? undefined,
      },
    });
  }, [routeTarget]);

  const navigate = (routeId: string): void => {
    const target = registry.byId(routeId);
    if (!target) return;
    const path = navigationPath(routeId, target.path);
    if (path.includes(":")) return;
    // 系统级承载（contextRequirement 为 none 且不属于任何业务分区）不带工程选择器；
    // 助手工作台虽不占业务分区（section 为 null）却要求工程上下文，必须带同一份
    // 选择器与范围，否则刷新后工程与范围三元组一起丢失。
    const targetPath =
      target.section === null && target.contextRequirement === "none"
        ? path
        : projectPathWithSelector(path, {
            ...selectorForProject(
              context.projectId,
              routerSearch ?? (typeof window === "undefined" ? "" : window.location.search),
            ),
            // 范围条是唯一写入入口，上下文是范围的真实来源：壳层跳转与页面内跳转
            // 必须带同一份范围。
            spatialScopeRef: context.spatialScopeRef ?? null,
            engineeringProcessRef: context.engineeringProcessRef ?? null,
          });
    if (inRouter) routerNavigate?.(targetPath);
    else {
      if (typeof window !== "undefined") window.history.pushState({}, "", targetPath);
      setSelfPathname(path);
    }
  };
  // 仅主动切换范围时丢弃评估输入，刷新或打开精确深链仍恢复选择。
  const rangeChangeParams = () => {
    const params = new URLSearchParams(window.location.search);
    if (window.location.pathname === pages.S4.path && !params.has("tab")) {
      for (const key of [
        "riskKind",
        "riskId",
        "riskVersion",
        "applicability",
        "applicabilityVersion",
        "previous",
        "previousVersion",
      ]) {
        params.delete(key);
      }
    }
    return params;
  };
  /**
   * 上下文栏是工程选择的真实来源，选完必须写回地址栏。
   * 不写回有两个后果：URL→上下文的同步（依赖整条路由目标）会在同一页上任何 search
   * 变化时把工程拽回旧值，刷新页面也退回旧工程。资料来源声明属于旧工程，一并丢掉。
   */
  const writeProjectToUrl = (projectId: string | null): void => {
    if (typeof window === "undefined") return;
    const params = rangeChangeParams();
    if (params.get("project") !== projectId) {
      if (projectId === null) params.delete("project");
      else params.set("project", projectId);
      params.delete("assessmentSources");
      params.delete("revision");
    }
    // 评估单元与本次工序随工程一起重置：留着就是一份不属于当前范围的选择。
    // 上下文替换已经清掉它们，地址栏必须同步，否则刷新会把已清掉的范围读回来。
    // 只清本变更自己的范围参数；页面自己的 `scope`／`scopeVersion` 原样保留。
    params.delete("scopeRef");
    params.delete("processRef");
    const query = params.toString();
    const target = `${window.location.pathname}${query === "" ? "" : `?${query}`}`;
    if (inRouter) routerNavigate?.(target, { replace: true });
    else window.history.replaceState({}, "", target);
  };
  /**
   * 范围三元组写回地址栏（design D-18）。
   *
   * 范围条是唯一常驻范围入口，选择结果必须落在 URL 上：刷新与深链才能恢复同一范围。
   * 当前 pathname 保持不变，只替换范围参数。
   */
  const writeScopeToUrl = (
    spatialScopeRef: SpatialScopeRefV1 | null,
    process?: WebContextV1["engineeringProcessRef"],
  ): void => {
    if (typeof window === "undefined") return;
    const params = rangeChangeParams();
    if (spatialScopeRef === null) params.delete("scopeRef");
    else
      params.set(
        "scopeRef",
        `${spatialScopeRef.reference.entityId}@${spatialScopeRef.reference.versionId}`,
      );
    if (process)
      params.set("processRef", process.reference.entityId + "@" + process.reference.versionId);
    else params.delete("processRef");
    params.delete("allScopes");
    const query = params.toString();
    const target = `${window.location.pathname}${query === "" ? "" : `?${query}`}`;
    if (inRouter) routerNavigate?.(target, { replace: true });
    else window.history.replaceState({}, "", target);
  };
  const writeProcessToUrl = (
    engineeringProcessRef: WebContextV1["engineeringProcessRef"] | null,
  ): void => {
    if (typeof window === "undefined") return;
    const params = rangeChangeParams();
    if (!engineeringProcessRef) params.delete("processRef");
    else
      params.set(
        "processRef",
        `${engineeringProcessRef.reference.entityId}@${engineeringProcessRef.reference.versionId}`,
      );
    const query = params.toString();
    const target = `${window.location.pathname}${query === "" ? "" : `?${query}`}`;
    if (inRouter) routerNavigate?.(target, { replace: true });
    else window.history.replaceState({}, "", target);
  };
  // 从深链恢复范围时只更新上下文，避免重写原地址、丢失锚点和页面参数。
  const applyContext = (action: WebContextActionV1): void => {
    setContext((current) => {
      const next = reduceWebContext(current, action);
      // 宿主（main.tsx）需要在同一棵树上提供工程上下文，必须看到真实状态，
      // 否则它持有的只是一份初始快照。
      props.onContextChange?.(next);
      return next;
    });
  };
  const clearRevision = (): void => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      params.delete("revision");
      const query = params.toString();
      const target = `${window.location.pathname}${query === "" ? "" : `?${query}`}`;
      if (inRouter) routerNavigate?.(target, { replace: true });
      else window.history.replaceState({}, "", target);
    }
    setContext((current) => {
      const next = Object.freeze({ ...current, revision: current.revision + 1 });
      props.onContextChange?.(next);
      return next;
    });
  };
  const contextChange = (action: WebContextActionV1): void => {
    applyContext(action);
    if (action.type === "replace")
      writeScopeToUrl(action.context.spatialScopeRef, action.context.engineeringProcessRef);
    else if (action.type === "clear") writeProjectToUrl(null);
    else if (action.type === "project-selected") writeProjectToUrl(action.projectId ?? null);
    else if (action.type === "spatial-scope-selected")
      writeScopeToUrl(action.spatialScopeRef ?? null);
    else if (action.type === "engineering-process-selected")
      writeProcessToUrl(action.engineeringProcessRef ?? null);
  };
  if (session.kind !== "authenticated")
    return sessionContent({
      session,
      ...(sessionRoute === undefined ? {} : { sessionRoute }),
      onLogin: props.onLogin,
      onChangePassword: props.onChangePassword,
      onRetrySessionRestore: props.onRetrySessionRestore,
    });
  return (
    <AppShell
      pathname={pathname}
      route={effectiveResolution}
      registry={registry}
      context={context}
      todoInMain={
        pathname === "/overview" && new URLSearchParams(routerSearch ?? "").get("tab") === "todo"
      }
      routeContent={
        <Fragment key={`${pathname}:${context.revision}`}>
          <ScopeActionProvider onContextAction={contextChange}>
            {isReviewRoute ? (
              // 精确复核同一份正文：页内打开是全屏覆盖层，刷新直达是同一视图整页呈现。
              <ReviewOverlay hasBackground={reviewBackground !== undefined} onClose={closeReview}>
                {routeContentFor({
                  resolution: effectiveResolution,
                  context,
                  actions: props.actions,
                  routeContent: props.routeContent,
                  systemAdministrator: props.systemAdministrator,
                })}
              </ReviewOverlay>
            ) : (
              routeContentFor({
                resolution: effectiveResolution,
                context,
                actions: props.actions,
                routeContent: props.routeContent,
                systemAdministrator: props.systemAdministrator,
              })
            )}
          </ScopeActionProvider>
        </Fragment>
      }
      actions={props.actions}
      actionFailure={props.actionFailure}
      systemAdministrator={props.systemAdministrator}
      projectOptions={props.projectOptions}
      projectOptionsMore={props.projectOptionsMore}
      projectOptionsFailed={props.projectOptionsFailed}
      spatialScopeOptions={props.spatialScopeOptions}
      processNodeOptions={props.processNodeOptions}
      onNavigate={navigate}
      onContextChange={contextChange}
      onClearRevision={clearRevision}
      onLogout={props.onLogout}
      sessionAuthenticated={isAuthenticatedSessionV1(session)}
      initialDockPanel={props.initialDockPanel}
      evidence={props.evidence}
      evidenceContextRevision={props.evidenceContextRevision}
      contextSummary={props.contextSummary}
      versionAuditSummary={props.versionAuditSummary}
      relatedObjects={props.relatedObjects}
      agentContribution={agentContribution}
    />
  );
};

export default App;
