import type { ModuleCapabilityV1 } from "@riskflow/contracts/ports";

import type { WebNavigationIdV1, WebRouteIdV1 } from "../app/routes.js";

export type NavigationPermissionStateV1 = "unknown" | "allowed" | "denied";

export type NavigationAccessV1 =
  | Readonly<{ kind: "authenticated-session" }>
  | Readonly<{
      kind: "project-capability";
      capability: ModuleCapabilityV1;
    }>;

export type WebNavigationItemV1 = Readonly<{
  id: WebNavigationIdV1;
  label: string;
  routeId: WebRouteIdV1;
  path: string;
  access: NavigationAccessV1;
}>;

/**
 * 业务导航与可独立进入的公共资料中心。
 *
 * 复核与审计不再是独立一级入口：精确复核固定归入总览的待办来源区，
 * 旧 `/review-audit` 与 `/review` 根永久解析到 `/overview?tab=todo`。
 * Agent 与系统管理是辅助入口，不占一级业务导航。
 */
export const WEB_NAVIGATION_V1: readonly WebNavigationItemV1[] = Object.freeze([
  Object.freeze({
    id: "overview" as const,
    label: "风险总览",
    routeId: "overview.root" as const,
    path: "/overview",
    access: Object.freeze({ kind: "project-capability", capability: "projection.query" }),
  }),
  Object.freeze({
    id: "projects" as const,
    label: "工程",
    routeId: "projects.root" as const,
    path: "/projects",
    access: Object.freeze({ kind: "project-capability", capability: "engineering-data.read" }),
  }),
  Object.freeze({
    id: "identification" as const,
    label: "识别",
    routeId: "identification.root" as const,
    path: "/identification",
    access: Object.freeze({ kind: "project-capability", capability: "risk-identification.read" }),
  }),
  Object.freeze({
    id: "assessment" as const,
    label: "评估",
    routeId: "assessment.root" as const,
    path: "/assessment",
    access: Object.freeze({ kind: "project-capability", capability: "risk-assessment.read" }),
  }),
  Object.freeze({
    id: "warnings" as const,
    label: "预警与处置",
    routeId: "warnings.root" as const,
    path: "/warnings",
    access: Object.freeze({ kind: "project-capability", capability: "warning-response.read" }),
  }),
  Object.freeze({
    id: "knowledge" as const,
    label: "治理",
    routeId: "knowledge.root" as const,
    path: "/knowledge",
    access: Object.freeze({ kind: "project-capability", capability: "knowledge-modeling.read" }),
  }),
  Object.freeze({
    id: "materials" as const,
    label: "公共资料",
    routeId: "materials.root" as const,
    path: "/materials",
    access: Object.freeze({ kind: "authenticated-session" }),
  }),
]);

export const navigationForRoute = (routeId: string): WebNavigationItemV1 | undefined =>
  WEB_NAVIGATION_V1.find((item) => item.routeId === routeId);

export const navigationPermission = (
  item: WebNavigationItemV1,
  capabilities: readonly ModuleCapabilityV1[] | undefined,
  sessionAuthenticated: boolean,
): NavigationPermissionStateV1 => {
  if (item.access.kind === "authenticated-session") {
    return sessionAuthenticated ? "allowed" : "unknown";
  }
  if (capabilities === undefined) return "unknown";
  return capabilities.includes(item.access.capability) ? "allowed" : "denied";
};
