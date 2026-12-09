import type { ModuleCapabilityV1 } from "@riskflow/contracts/ports";

import type { ViewMode } from "../app/viewMode.js";
import type { IconName } from "../components/icons.js";
import type { WebRouteIdV1, WebRouteRegistryV1 } from "../app/routes.js";

export type NavigationPermissionStateV1 = "unknown" | "allowed" | "denied";

export type NavigationAccessV1 =
  | Readonly<{ kind: "authenticated-session" }>
  | Readonly<{
      kind: "project-capability";
      capability: ModuleCapabilityV1;
    }>;

/**
 * 导航条目位。
 *
 * 条目位与路由分区（`WebNavigationIdV1`）语义不同：分区描述路由归属的旧导航段，
 * 条目位描述一级入口本身。把两者混在一张表里会逼所有 `section` 消费方处理新值，
 * 因此条目位独立成表，路由分区保持原样。
 */
export type WebNavEntryIdV1 =
  | "workbench"
  | "preparation"
  | "scope"
  | "identification"
  | "assessment"
  | "response"
  | "library"
  | "assistant"
  | "governance-mechanism"
  | "governance-members"
  | "governance-audit";

export type WebNavEntryV1 = Readonly<{
  id: WebNavEntryIdV1;
  label: string;
  routeId: WebRouteIdV1;
  path: string;
  access: NavigationAccessV1;
  icon: IconName;
  /** 条目位在哪些视图模式下呈现；治理条目位只在完整视图出现。 */
  modes: readonly ViewMode[];
  /** 规范承载是否已交付：未交付的条目位不渲染入口、不注册路径、不进命令面板。 */
  available: boolean;
}>;

/**
 * 业务导航条目位表（design D-01～D-04 的导航契约表）。
 *
 * 条目顺序即表顺序：简洁视图取前八个条目位中已交付者，完整视图在同一顺序之后
 * 追加三个治理条目位。`scope` 的规范承载已由 S02 交付（`/scope`），条目位随承载
 * 一并置真；未交付承载不渲染入口、不注册路径，界面上也不留占位。
 */
export const WEB_NAV_ENTRIES_V1: readonly WebNavEntryV1[] = Object.freeze([
  Object.freeze({
    id: "workbench" as const,
    label: "工作台",
    routeId: "overview.root" as const,
    path: "/overview",
    access: Object.freeze({ kind: "project-capability", capability: "projection.query" }),
    icon: "overview" as const,
    modes: Object.freeze(["simple", "full"] as const),
    available: true,
  }),
  Object.freeze({
    id: "preparation" as const,
    label: "工程准备",
    routeId: "projects.root" as const,
    path: "/projects",
    access: Object.freeze({ kind: "project-capability", capability: "engineering-data.read" }),
    icon: "project" as const,
    modes: Object.freeze(["simple", "full"] as const),
    available: true,
  }),
  Object.freeze({
    id: "scope" as const,
    label: "单元与工序",
    routeId: "scope.root" as const,
    path: "/scope",
    access: Object.freeze({ kind: "project-capability", capability: "engineering-data.read" }),
    icon: "scope" as const,
    modes: Object.freeze(["simple", "full"] as const),
    available: true,
  }),
  Object.freeze({
    id: "identification" as const,
    label: "风险识别",
    routeId: "identification.root" as const,
    path: "/identification",
    access: Object.freeze({ kind: "project-capability", capability: "risk-identification.read" }),
    icon: "identification" as const,
    modes: Object.freeze(["simple", "full"] as const),
    available: true,
  }),
  Object.freeze({
    id: "assessment" as const,
    label: "风险评估",
    routeId: "assessment.root" as const,
    path: "/assessment",
    access: Object.freeze({ kind: "project-capability", capability: "risk-assessment.read" }),
    icon: "assessment" as const,
    modes: Object.freeze(["simple", "full"] as const),
    available: true,
  }),
  Object.freeze({
    id: "response" as const,
    label: "处置与反馈",
    routeId: "warnings.root" as const,
    path: "/warnings",
    access: Object.freeze({ kind: "project-capability", capability: "warning-response.read" }),
    icon: "warnings" as const,
    modes: Object.freeze(["simple", "full"] as const),
    available: true,
  }),
  Object.freeze({
    id: "library" as const,
    label: "资料库",
    routeId: "materials.root" as const,
    path: "/materials",
    access: Object.freeze({ kind: "authenticated-session" }),
    icon: "doc" as const,
    modes: Object.freeze(["simple", "full"] as const),
    available: true,
  }),
  Object.freeze({
    id: "assistant" as const,
    label: "助手对话",
    routeId: "business.agent" as const,
    path: "/agent",
    access: Object.freeze({ kind: "project-capability", capability: "agent-task.read" }),
    icon: "agent" as const,
    modes: Object.freeze(["simple", "full"] as const),
    available: true,
  }),
  Object.freeze({
    id: "governance-mechanism" as const,
    label: "机理与规则治理",
    routeId: "knowledge.root" as const,
    path: "/knowledge",
    access: Object.freeze({
      kind: "project-capability",
      capability: "knowledge-modeling.read",
    }),
    icon: "knowledge" as const,
    modes: Object.freeze(["full"] as const),
    available: true,
  }),
  Object.freeze({
    id: "governance-members" as const,
    label: "成员与授权",
    routeId: "projects.members" as const,
    path: "/projects/members",
    access: Object.freeze({ kind: "project-capability", capability: "engineering-data.read" }),
    icon: "members" as const,
    modes: Object.freeze(["full"] as const),
    available: true,
  }),
  Object.freeze({
    id: "governance-audit" as const,
    label: "审计与追溯",
    routeId: "business.review.audit.audit" as const,
    path: "/review-audit/audit",
    access: Object.freeze({ kind: "project-capability", capability: "review-audit.read" }),
    icon: "audit" as const,
    modes: Object.freeze(["full"] as const),
    available: true,
  }),
]);

/** 当前视图模式下应渲染的条目位：已交付且该模式可见。 */
export const navEntriesForMode = (
  entries: readonly WebNavEntryV1[],
  mode: ViewMode,
): readonly WebNavEntryV1[] =>
  entries.filter((entry) => entry.available && entry.modes.includes(mode));

/** 按条目位自己的路由标识查找条目；条目位与路由分区不再共用同一标识空间。 */
export const navigationForRoute = (routeId: string): WebNavEntryV1 | undefined =>
  WEB_NAV_ENTRIES_V1.find((entry) => entry.routeId === routeId);

/**
 * 入口资格沿既有三态呈现。
 *
 * 会话自省不返回能力清单，客户端无从判断「真的无权」：资格未知必须保持可进入，
 * 真正的无权由业务读面在服务端判定并以禁止状态呈现。
 */
export const navigationPermission = (
  entry: WebNavEntryV1,
  capabilities: readonly ModuleCapabilityV1[] | undefined,
  sessionAuthenticated: boolean,
): NavigationPermissionStateV1 => {
  if (entry.access.kind === "authenticated-session") {
    return sessionAuthenticated ? "allowed" : "unknown";
  }
  if (capabilities === undefined) return "unknown";
  return capabilities.includes(entry.access.capability) ? "allowed" : "denied";
};

const entryPath = (entry: WebNavEntryV1, registry: WebRouteRegistryV1): string =>
  registry.byId(entry.routeId)?.path ?? entry.path;

/** 段边界前缀：`/projects` 是 `/projects/members` 的前缀，反之不是。 */
const underPath = (prefix: string, path: string): boolean =>
  path === prefix || path.startsWith(`${prefix}/`);

/**
 * 当前路由归属的条目位。
 *
 * 先看条目位自己的路由标识；再看条目根路径是否是当前路由路径的段前缀（多个命中取
 * 最长路径）；都不命中时回退到路由分区，分区只对应一个条目位时保持既有呈现。
 */
export const activeNavEntryV1 = (
  entries: readonly WebNavEntryV1[],
  routeId: string | null,
  registry: WebRouteRegistryV1,
): WebNavEntryV1 | undefined => {
  if (routeId === null) return undefined;
  const route = registry.byId(routeId);
  if (route === undefined) return undefined;
  const exact = entries.find((entry) => entry.routeId === route.routeId);
  if (exact !== undefined) return exact;
  const byPath = entries.filter((entry) => underPath(entryPath(entry, registry), route.path));
  if (byPath.length > 0)
    return byPath.reduce((best, entry) =>
      entryPath(entry, registry).length > entryPath(best, registry).length ? entry : best,
    );
  if (route.section === null) return undefined;
  const bySection = entries.filter(
    (entry) => registry.byId(entry.routeId)?.section === route.section,
  );
  return bySection[0];
};
