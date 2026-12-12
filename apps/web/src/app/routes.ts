import type { ReactNode } from "react";

import type { ActionV1 } from "@riskflow/contracts/vocabulary";

import type { PageRegionDescriptorV1 } from "../shared/page-shells/index.js";
import { IDENTIFICATION_ROUTE_TITLES } from "../pages/identificationShared.js";
import { ASSESSMENT_ROUTE_TITLES } from "../pages/assessmentShared.js";

export type WebNavigationIdV1 =
  | "overview"
  | "projects"
  | "identification"
  | "assessment"
  | "warnings"
  | "knowledge"
  | "materials";

export type WebRouteIdV1 =
  | "session.login"
  | "session.change-password"
  | "overview.root"
  | "projects.root"
  | "identification.root"
  | "assessment.root"
  | "warnings.root"
  | "knowledge.root"
  | "review-audit.root"
  | (string & {});

export type WebPathTemplateV1 =
  | "/login"
  | "/change-password"
  | "/overview"
  | "/projects"
  | "/identification"
  | "/assessment"
  | "/warnings"
  | "/knowledge"
  | "/review-audit"
  | (string & {});

export type WebContextRequirementV1 = "none" | "project" | "spatial" | "process";

export type WebRouteRenderInputV1 = Readonly<{
  route: WebRouteContributionV1;
  params: Readonly<Record<string, string>>;
  pathname: string;
}>;

export type WebRouteRendererV1 = (input: WebRouteRenderInputV1) => ReactNode;

export type WebRouteContributionV1 = Readonly<{
  routeId: WebRouteIdV1;
  path: WebPathTemplateV1;
  title: string;
  section: WebNavigationIdV1 | null;
  regions: readonly PageRegionDescriptorV1[];
  contextRequirement: WebContextRequirementV1;
  requiredViewActions: readonly ActionV1[] | null;
  render: WebRouteRendererV1 | null;
}>;

export type WebRouteMatchV1 = Readonly<{
  kind: "matched";
  route: WebRouteContributionV1;
  params: Readonly<Record<string, string>>;
  pathname: string;
}>;

export type WebRouteResolutionV1 =
  | WebRouteMatchV1
  | Readonly<{ kind: "redirect"; from: string; to: string }>
  | Readonly<{ kind: "not-found"; pathname: string }>;

const route = (value: WebRouteContributionV1): WebRouteContributionV1 => Object.freeze(value);

export const BASE_WEB_ROUTE_CONTRIBUTIONS_V1: readonly WebRouteContributionV1[] = Object.freeze([
  route({
    routeId: "session.login",
    path: "/login",
    title: "登录",
    section: null,
    regions: [{ key: "main", kind: "form" }],
    contextRequirement: "none",
    requiredViewActions: null,
    render: null,
  }),
  route({
    routeId: "session.change-password",
    path: "/change-password",
    title: "修改密码",
    section: null,
    regions: [{ key: "main", kind: "form" }],
    contextRequirement: "none",
    requiredViewActions: null,
    render: null,
  }),
  route({
    routeId: "overview.root",
    path: "/overview",
    title: "风险态势",
    section: "overview",
    regions: [{ key: "main", kind: "detail" }],
    contextRequirement: "project",
    requiredViewActions: ["read-project-business-facts"],
    render: null,
  }),
  route({
    routeId: "projects.root",
    path: "/projects",
    title: "工程项目",
    section: "projects",
    regions: [{ key: "main", kind: "list" }],
    contextRequirement: "project",
    requiredViewActions: ["read-project-business-facts", "read-source-content-and-originals"],
    render: null,
  }),
  route({
    routeId: "identification.root",
    path: "/identification",
    title: IDENTIFICATION_ROUTE_TITLES["/identification"],
    section: "identification",
    regions: [{ key: "main", kind: "list" }],
    contextRequirement: "project",
    requiredViewActions: ["read-project-business-facts"],
    render: null,
  }),
  route({
    routeId: "assessment.root",
    path: "/assessment",
    title: ASSESSMENT_ROUTE_TITLES["/assessment"],
    section: "assessment",
    regions: [{ key: "main", kind: "list" }],
    contextRequirement: "project",
    requiredViewActions: ["read-project-business-facts"],
    render: null,
  }),
  route({
    routeId: "warnings.root",
    path: "/warnings",
    title: "预警处置",
    section: "warnings",
    regions: [{ key: "main", kind: "list" }],
    contextRequirement: "project",
    requiredViewActions: ["read-project-business-facts"],
    render: null,
  }),
  route({
    routeId: "knowledge.root",
    path: "/knowledge",
    title: "治理",
    section: "knowledge",
    regions: [{ key: "main", kind: "governance" }],
    contextRequirement: "project",
    // 治理根只做工程上下文门禁：知识概览按自身服务端权限读取，
    // 不阻断有权的审计与报告入口（design D-02）。
    requiredViewActions: null,
    render: null,
  }),
  route({
    routeId: "materials.root",
    path: "/materials",
    title: "公共资料",
    section: "materials",
    regions: [{ key: "main", kind: "list" }],
    contextRequirement: "none",
    requiredViewActions: null,
    render: null,
  }),
  route({
    routeId: "review-audit.root",
    path: "/review-audit",
    title: "复核与审计",
    // 复核不再是独立一级入口：旧根永久解析到总览的待办来源区，
    // 因此它不再对应任何一级导航项（design D-10）。
    section: null,
    regions: [{ key: "main", kind: "review" }],
    contextRequirement: "project",
    requiredViewActions: ["read-audit-and-trace"],
    render: null,
  }),
]);

const knownRouteId = (value: string): boolean =>
  /^[a-z0-9]+(?:[.-][a-z0-9]+)+$/.test(value) && !value.includes("..") && !value.includes("--");

export const isSafeWebPathTemplate = (value: unknown): value is WebPathTemplateV1 => {
  if (
    typeof value !== "string" ||
    value.length < 2 ||
    !value.startsWith("/") ||
    value.includes("\\") ||
    value.includes("%") ||
    value.includes("?") ||
    value.includes("#") ||
    value.includes("://") ||
    value.includes("//") ||
    value.includes("..")
  )
    return false;
  return value
    .split("/")
    .slice(1)
    .every((segment) =>
      segment.startsWith(":")
        ? /^:[A-Za-z][A-Za-z0-9_]*$/.test(segment)
        : /^[A-Za-z0-9._-]+$/.test(segment),
    );
};

const assertContribution = (value: WebRouteContributionV1): void => {
  if (!knownRouteId(value.routeId)) throw new Error("unsafe web route id");
  if (!isSafeWebPathTemplate(value.path)) throw new Error("unsafe web route path");
  if (typeof value.render !== "function" && value.render !== null)
    throw new Error("web route renderer must be a direct function");
};

export type WebRouteCandidateV1 = Readonly<{
  route: WebRouteContributionV1;
  segments: readonly string[];
}>;

export type WebRouteRegistryV1 = Readonly<{
  routes: readonly WebRouteContributionV1[];
  /** 注册期算好的段描述；解析只比较实际同时匹配的候选。 */
  candidates: readonly WebRouteCandidateV1[];
  byId: (routeId: string) => WebRouteContributionV1 | undefined;
  byPath: (path: string) => WebRouteContributionV1 | undefined;
}>;

/**
 * 模板的静态形状：参数段一律规范化为同一占位。
 *
 * CH-2 D-04：形状相同意味着同一批具体路径都能同时匹配两个模板（只有参数名不同），
 * 这种注册在注册期就是歧义，必须拒绝而不是靠注册顺序或字典序静默任选目标。
 */
const staticShapeOf = (path: string): string =>
  path
    .split("/")
    .map((segment) => (segment.startsWith(":") ? ":" : segment))
    .join("/");

export const createWebRouteRegistry = (
  contributions: readonly WebRouteContributionV1[] = [],
): WebRouteRegistryV1 => {
  const byIdMap = new Map<string, WebRouteContributionV1>();
  const byPathMap = new Map<string, WebRouteContributionV1>();
  const byShapeMap = new Map<string, WebRouteContributionV1>();
  for (const item of BASE_WEB_ROUTE_CONTRIBUTIONS_V1) {
    byIdMap.set(item.routeId, item);
    byPathMap.set(item.path, item);
    byShapeMap.set(staticShapeOf(item.path), item);
  }
  for (const item of contributions) {
    assertContribution(item);
    const previousById = byIdMap.get(item.routeId);
    const previousByPath = byPathMap.get(item.path);
    if (previousById !== undefined || previousByPath !== undefined) {
      const replacesBase =
        previousById !== undefined &&
        previousByPath !== undefined &&
        BASE_WEB_ROUTE_CONTRIBUTIONS_V1.includes(previousById) &&
        previousById.path === item.path;
      if (!replacesBase) throw new Error("duplicate web route contribution");
      byIdMap.set(item.routeId, Object.freeze(item));
      byPathMap.set(item.path, Object.freeze(item));
      byShapeMap.set(staticShapeOf(item.path), Object.freeze(item));
      continue;
    }
    const shape = staticShapeOf(item.path);
    const previousByShape = byShapeMap.get(shape);
    if (previousByShape !== undefined) {
      throw new Error(
        `ambiguous web route shape: ${item.path} conflicts with ${previousByShape.path}`,
      );
    }
    byIdMap.set(item.routeId, Object.freeze(item));
    byPathMap.set(item.path, Object.freeze(item));
    byShapeMap.set(shape, Object.freeze(item));
  }
  const routes = Object.freeze(Array.from(byIdMap.values()));
  // 注册期已把段描述算好：解析只比较候选，不再每次导航重排整个注册表。
  const candidates = Object.freeze(
    routes
      .map((route) =>
        Object.freeze({
          route,
          segments: Object.freeze(route.path.split("/").slice(1)),
        }),
      )
      .filter((candidate) => candidate.segments.length > 0),
  );
  return Object.freeze({
    routes,
    candidates,
    byId: (routeId: string) => byIdMap.get(routeId),
    byPath: (path: string) => byPathMap.get(path),
  });
};

/**
 * C37 D-17：旧前缀别名。`/project` → `/projects`、`/assessment/quality-evaluation` → `/assessment/quality`，
 * 重定向时保留 params 与 search；别名不进入导航，只做深链兼容。
 * 安全原因：不得让旧前缀绕过既有能力门禁，因此别名只指向同 section 的目标根。
 *
 * CH-9 D-10：`/review` 不再是前缀别名。复核不再是独立一级入口，
 * 旧根与旧识别复核地址按完整模板特判（见 `reviewLegacyTargetV1`），
 * 避免广义前缀替换吞掉审计、追溯与任务子路径。
 */
export const WEB_LEGACY_PATH_ALIASES_V1: Readonly<Record<string, string>> = Object.freeze({
  "/project": "/projects",
  "/assessment/quality-evaluation": "/assessment/quality",
});

/**
 * CH-9：旧复核地址的永久解析目标（design D-10）。
 *
 * 只有三条完整模板被特判：
 * - 旧复核根 `/review-audit` 与 `/review` → 同工程 `/overview?tab=todo`；
 * - 旧识别复核 `/review-audit/identification/:taskId` 与 `/review/identification/:taskId`
 *   → 同任务同身份版本的 `/review-audit/tasks/:taskId`；
 * - 旧通用任务 `/review/tasks/:taskId` → 原通用任务地址。
 *
 * 根转换不吞审计、追溯、运行与任务子路径：那些路径按原注册表解析。
 */
const REVIEW_LEGACY_ROOT_PATHS_V1: readonly string[] = Object.freeze(["/review-audit", "/review"]);

/** 旧复核根的规范目标：总览的待办页签；原类型／状态筛选保留，冲突的 tab 以待办规范化。 */
const reviewLegacyRootTarget = (search: string): string => {
  const params = new URLSearchParams(search);
  params.set("tab", "todo");
  return `/overview?${params.toString()}`;
};

/**
 * 旧复核任务地址的规范目标：同任务同身份版本的 `/review-audit/tasks/:taskId`。
 *
 * 只接受三条完整模板：两旧识别复核模板与旧通用任务模板；
 * 未知中段或后缀不解析成合法对象。工程、修订与评估来源参数原样保留。
 */
const reviewLegacyTaskTarget = (pathname: string, search: string): string | undefined => {
  const segments = pathname.split("/").slice(1);
  const taskId =
    (segments[0] === "review-audit" || segments[0] === "review") &&
    segments[1] === "identification" &&
    segments.length === 3
      ? segments[2]
      : segments[0] === "review" && segments[1] === "tasks" && segments.length === 3
        ? segments[2]
        : undefined;
  if (taskId === undefined || taskId === "") return undefined;
  return `/review-audit/tasks/${encodeURIComponent(taskId)}${search}`;
};

/**
 * 旧工程地址的已知模板：只有这五条永久精确解析。
 *
 * CH-4 新增的工程承载（上下文、成员、开通、接入任务）不扩大旧模板集合——
 * 未知旧后缀与新页面旧地址都仍按未找到处理，不借前缀别名进入新承载。
 */
const LEGACY_PROJECT_PATH_TEMPLATES_V1: readonly string[] = Object.freeze([
  "/project",
  "/project/documents",
  "/project/documents/:id",
  "/project/monitoring",
  "/project/monitoring/:id",
]);

const matchesLegacyProjectTemplate = (pathname: string): boolean =>
  LEGACY_PROJECT_PATH_TEMPLATES_V1.some((template) => {
    const expected = template.split("/").slice(1);
    const actual = pathname.split("/").slice(1);
    if (expected.length !== actual.length) return false;
    return expected.every((segment, index) => {
      const value = actual[index];
      if (value === undefined || value === "") return false;
      return segment.startsWith(":") || segment === value;
    });
  });

/**
 * 旧运行记录地址的永久规范承载：只有这两个完整路径，未知后缀不触发。
 * 原 search 原样保留，再覆盖 `tab=runs`。
 */
const LEGACY_RUN_RECORD_PATHS_V1: readonly string[] = Object.freeze([
  "/review-audit/runs",
  "/review/runs",
]);

/**
 * 旧启动地址的规范承载：到 `/assessment?mode=start`，只改 path/mode。
 *
 * 原查询串整份保留（工程、修订、评估来源与选择）；空值、重复或不成套的非法选择
 * 不在这里删除或改写，交给目标页按同一选择表拒绝，避免旧地址绕过目标 guard。
 */
const assessmentLegacyStartTarget = (search: string): string => {
  const params = new URLSearchParams(search);
  params.set("mode", "start");
  return `/assessment?${params.toString()}`;
};

/**
 * 旧重评地址的规范承载：到 `/assessment/records`。
 *
 * 只补真正缺省的入口筛选与历史分区；显式选择原样保留（含非法/重复），
 * 由目标页拒绝，不修成合法默认。
 */
const assessmentLegacyReassessmentTarget = (search: string): string => {
  const params = new URLSearchParams(search);
  if (!params.has("entryMode")) params.set("entryMode", "reassess");
  if (!params.has("tab")) params.set("tab", "history");
  return `/assessment/records?${params.toString()}`;
};

const matchCandidate = (
  candidate: WebRouteCandidateV1,
  actual: readonly string[],
): Readonly<Record<string, string>> | undefined => {
  if (candidate.segments.length !== actual.length) return undefined;
  const params: Record<string, string> = {};
  for (let index = 0; index < candidate.segments.length; index += 1) {
    const expectedSegment = candidate.segments[index]!;
    const actualSegment = actual[index]!;
    if (actualSegment === "") return undefined;
    if (expectedSegment.startsWith(":")) params[expectedSegment.slice(1)] = actualSegment;
    else if (expectedSegment !== actualSegment) return undefined;
  }
  return Object.freeze(params);
};

/** 只读检查：某条路径是否命中当前注册表中的任一模板。别名重定向据此核对目标。 */
const registeredTargetMatches = (pathname: string, registry: WebRouteRegistryV1): boolean =>
  registry.candidates.some(
    (candidate) => matchCandidate(candidate, pathname.split("/").slice(1)) !== undefined,
  );

/**
 * 应用别名：保留 path 末尾的 params 与整个 search；未知路径不产生重定向。
 *
 * CH-2 D-04：别名表本身是已知模板清单——只有登记在册的前缀才可能触发，且必须落在
 * 段边界上；转换后的完整路径还必须在当前注册表里真实命中，因此目标未注入时不会先把
 * 用户送到一个不存在的页面。`applyWebPathAliasV1` 接收注册表，不保留无验证的旧签名。
 */
export const applyWebPathAliasV1 = (
  pathname: string,
  search = "",
  registry: WebRouteRegistryV1 = WEB_ROUTE_REGISTRY_V1,
): string | undefined => {
  // 完整旧运行路径先于前缀别名：精确 replace 到总览运行页签，保留原 search。
  if (
    LEGACY_RUN_RECORD_PATHS_V1.includes(pathname) &&
    registeredTargetMatches("/overview", registry)
  ) {
    const params = new URLSearchParams(search);
    params.set("tab", "runs");
    return `/overview?${params.toString()}`;
  }
  // 评估域旧地址只匹配这两个完整路径：未知后缀不触发，也不落到另一个合法对象。
  if (pathname === "/assessment/start") {
    return registeredTargetMatches("/assessment", registry)
      ? assessmentLegacyStartTarget(search)
      : undefined;
  }
  if (pathname === "/assessment/reassessments") {
    return registeredTargetMatches("/assessment/records", registry)
      ? assessmentLegacyReassessmentTarget(search)
      : undefined;
  }
  // CH-9 D-10：旧复核根只按完整路径特判，转换到总览的待办页签；
  // 审计、追溯与任务子路径不在此列，仍按原注册表解析。
  if (REVIEW_LEGACY_ROOT_PATHS_V1.includes(pathname)) {
    return registeredTargetMatches("/overview", registry)
      ? reviewLegacyRootTarget(search)
      : undefined;
  }
  // CH-9 D-10：两旧识别复核模板与旧通用任务模板解析到同一任务身份版本。
  const reviewTaskTarget = reviewLegacyTaskTarget(pathname, search);
  if (reviewTaskTarget !== undefined) {
    return registeredTargetMatches("/review-audit/tasks/:taskId", registry)
      ? reviewTaskTarget
      : undefined;
  }
  // S02：旧空间区段地址永久解析到单元与工序承载，工程与查询串原样保留。
  // 只按完整路径特判：未知后缀不解析成另一个合法对象，目标未注册时不重定向。
  if (pathname === "/projects/spatial-scopes") {
    return registeredTargetMatches("/scope", registry) ? `/scope${search}` : undefined;
  }
  // CH-9 D-10：旧 `/review` 的其余子路径沿既有前缀转换（审计、追溯等），
  // 只把根换成待办页签。既有转换因此保持可用，根替换也不吞掉这些子路径。
  if (pathname.startsWith("/review/")) {
    const candidate = `/review-audit${pathname.slice("/review".length)}`;
    if (registeredTargetMatches(candidate, registry)) return `${candidate}${search}`;
  }
  for (const [from, to] of Object.entries(WEB_LEGACY_PATH_ALIASES_V1)) {
    const candidate =
      pathname === from
        ? `${to}`
        : pathname.startsWith(`${from}/`)
          ? `${to}${pathname.slice(from.length)}`
          : undefined;
    // 未命中当前注册表的目标不重定向：未知旧后缀直接未找到，而不是落到另一个合法对象。
    if (candidate === undefined) continue;
    // 旧工程前缀只解析已知五条模板：新增承载不扩大旧模板集合。
    if (from === "/project" && !matchesLegacyProjectTemplate(pathname)) continue;
    if (registeredTargetMatches(candidate, registry)) {
      return `${candidate}${search}`;
    }
  }
  return undefined;
};

export const WEB_ROUTE_REGISTRY_V1 = createWebRouteRegistry();

/**
 * 具体 URL 路径的安全判定。
 *
 * 路由**模板**用 `isSafeWebPathTemplate`；具体请求路径还需允许百分号编码
 * （业务标识常含 `:` 等保留字符，编码后才是合法路径段）。
 * 这里只放行结构良好的 `%XX`，解码后仍不得出现 `/`、`\` 或 `..`，
 * 以免编码绕过段边界与目录穿越。
 */
const isSafeConcretePathV1 = (value: string): boolean => {
  if (value.includes("\\") || value.includes("://") || value.includes("..")) return false;
  if (/%(?![0-9A-Fa-f]{2})/.test(value)) return false;
  let decoded: string;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    return false;
  }
  if (decoded.includes("..") || decoded.includes("\\") || decoded.includes("://")) return false;
  return decoded.split("/").every((segment) => segment === "" || !/[?#]/.test(segment));
};

const pathnameFor = (value: unknown): string | undefined => {
  if (typeof value !== "string" || value.includes("://")) return undefined;
  const path = value.split(/[?#]/, 1)[0];
  if (path === undefined || path === "") return "/";
  return isSafeConcretePathV1(path) ? path : undefined;
};

/**
 * CH-2 D-04：先完整逐段匹配得到真实相交候选，再按首个差异段裁决。
 *
 * 静态段在该段与参数段都能匹配同一具体路径时胜出。判定只看两模板是否在该段
 * 一静一动，不看参数总数、字典序或注册顺序，因此调换注册顺序结果相同。
 */
const pickCandidate = (
  candidates: readonly WebRouteCandidateV1[],
  actual: readonly string[],
): { route: WebRouteContributionV1; params: Readonly<Record<string, string>> } | undefined => {
  let best:
    { candidate: WebRouteCandidateV1; params: Readonly<Record<string, string>> } | undefined;
  for (const candidate of candidates) {
    const params = matchCandidate(candidate, actual);
    if (params === undefined) continue;
    if (best === undefined) {
      best = { candidate, params };
      continue;
    }
    const bestSegments = best.candidate.segments;
    const decisive = candidate.segments.findIndex(
      (segment, index) =>
        segment.startsWith(":") !== bestSegments[index]!.startsWith(":") &&
        (segment.startsWith(":") || bestSegments[index]!.startsWith(":")),
    );
    // 首个差异段上候选是静态、既有是参数时，候选更具体。
    if (decisive !== -1 && !candidate.segments[decisive]!.startsWith(":")) {
      best = { candidate, params };
      continue;
    }
    if (decisive === -1 && bestSegments.length !== candidate.segments.length) {
      // 形状已在注册期保证互斥；这里只兜住外部手工构造的注册表。
      if (candidate.segments.length > bestSegments.length) best = { candidate, params };
    }
  }
  return best === undefined ? undefined : { route: best.candidate.route, params: best.params };
};

export const resolveWebRoute = (
  value: unknown,
  registry: WebRouteRegistryV1 = WEB_ROUTE_REGISTRY_V1,
): WebRouteResolutionV1 => {
  const raw = pathnameFor(value);
  if (raw === undefined) return { kind: "not-found", pathname: "[invalid]" };
  // 旧前缀先做别名重定向，保留 params 与 search；未命中别名再走正常匹配。
  const search =
    typeof value === "string" && value.includes("?") ? value.slice(value.indexOf("?")) : "";
  const aliased = applyWebPathAliasV1(raw, search, registry);
  if (aliased !== undefined) {
    return Object.freeze({ kind: "redirect", from: raw, to: aliased });
  }
  if (raw === "/") return { kind: "redirect", from: "/", to: `/overview${search}` };
  const matched = pickCandidate(registry.candidates, raw.split("/").slice(1));
  if (matched !== undefined) {
    return Object.freeze({
      kind: "matched",
      route: matched.route,
      params: matched.params,
      pathname: raw,
    });
  }
  return Object.freeze({ kind: "not-found", pathname: raw });
};

export const routePathFor = (
  routeId: string,
  registry: WebRouteRegistryV1 = WEB_ROUTE_REGISTRY_V1,
): string | undefined => {
  const item = registry.byId(routeId);
  if (item === undefined || item.path.includes(":")) return undefined;
  return item.path;
};

export type WebHistoryAdapterV1 = Readonly<{
  current: () => string;
  navigate: (routeId: string) => boolean;
  replace: (routeId: string) => boolean;
  subscribe: (listener: (resolution: WebRouteResolutionV1) => void) => () => void;
}>;

type HistoryLikeV1 = Pick<History, "pushState" | "replaceState" | "back" | "forward">;
type LocationLikeV1 = Readonly<{ pathname: string }>;

export const createWebHistoryAdapter = (input?: {
  readonly history?: HistoryLikeV1;
  readonly location?: LocationLikeV1;
  readonly registry?: WebRouteRegistryV1;
  readonly addPopStateListener?: (listener: () => void) => () => void;
}): WebHistoryAdapterV1 => {
  const registry = input?.registry ?? WEB_ROUTE_REGISTRY_V1;
  const history = input?.history ?? (typeof window === "undefined" ? undefined : window.history);
  const location =
    input?.location ?? (typeof window === "undefined" ? { pathname: "/" } : window.location);
  const addPopStateListener =
    input?.addPopStateListener ??
    ((listener: () => void) => {
      if (typeof window === "undefined") return () => undefined;
      window.addEventListener("popstate", listener);
      return () => window.removeEventListener("popstate", listener);
    });
  let currentPath = location.pathname;
  const listeners = new Set<(resolution: WebRouteResolutionV1) => void>();
  const notify = (nextPath = location.pathname): void => {
    currentPath = nextPath;
    const resolution = resolveWebRoute(currentPath, registry);
    for (const listener of listeners) listener(resolution);
  };
  const move = (routeId: string, replace: boolean): boolean => {
    const path = routePathFor(routeId, registry);
    if (path === undefined || history === undefined) return false;
    (replace ? history.replaceState : history.pushState).call(history, {}, "", path);
    currentPath = path;
    notify(path);
    return true;
  };
  return Object.freeze({
    current: () => currentPath,
    navigate: (routeId: string) => move(routeId, false),
    replace: (routeId: string) => move(routeId, true),
    subscribe: (listener: (resolution: WebRouteResolutionV1) => void) => {
      listeners.add(listener);
      const removePopState = addPopStateListener(notify);
      return () => {
        listeners.delete(listener);
        removePopState();
      };
    },
  });
};

export const matchWebRoute = resolveWebRoute;
