import type { ModuleCapabilityV1 } from "@riskflow/contracts/ports";

import type { WebNavigationIdV1, WebRouteIdV1 } from "../app/routes.js";

export type NavigationPermissionStateV1 = "unknown" | "allowed" | "denied";

export type WebNavigationItemV1 = Readonly<{
  id: WebNavigationIdV1;
  label: string;
  routeId: WebRouteIdV1;
  path: string;
  requiredCapability: ModuleCapabilityV1;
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
    requiredCapability: "projection.query" as const,
  }),
  Object.freeze({
    id: "projects" as const,
    label: "工程",
    routeId: "projects.root" as const,
    path: "/projects",
    requiredCapability: "engineering-data.read" as const,
  }),
  Object.freeze({
    id: "identification" as const,
    label: "识别",
    routeId: "identification.root" as const,
    path: "/identification",
    requiredCapability: "risk-identification.read" as const,
  }),
  Object.freeze({
    id: "assessment" as const,
    label: "评估",
    routeId: "assessment.root" as const,
    path: "/assessment",
    requiredCapability: "risk-assessment.read" as const,
  }),
  Object.freeze({
    id: "warnings" as const,
    label: "预警与处置",
    routeId: "warnings.root" as const,
    path: "/warnings",
    requiredCapability: "warning-response.read" as const,
  }),
  Object.freeze({
    id: "knowledge" as const,
    label: "治理",
    routeId: "knowledge.root" as const,
    path: "/knowledge",
    requiredCapability: "knowledge-modeling.read" as const,
  }),
  Object.freeze({
    id: "materials" as const,
    label: "公共资料",
    routeId: "materials.root" as const,
    path: "/materials",
    requiredCapability: "material-library.read" as const,
  }),
]);

export const navigationForRoute = (routeId: string): WebNavigationItemV1 | undefined =>
  WEB_NAVIGATION_V1.find((item) => item.routeId === routeId);

export const navigationPermission = (
  item: WebNavigationItemV1,
  capabilities: readonly ModuleCapabilityV1[] | undefined,
): NavigationPermissionStateV1 => {
  if (capabilities === undefined) return "unknown";
  return capabilities.includes(item.requiredCapability) ? "allowed" : "denied";
};
