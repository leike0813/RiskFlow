import { pages, pageForRoute } from "../app/pageAddressTable.js";
import type { ActionV1 } from "@riskflow/contracts/vocabulary";

import type { ViewMode } from "../app/viewMode.js";
import type { IconName } from "../components/icons.js";
import type { WebRouteIdV1, WebRouteRegistryV1 } from "../app/routes.js";

export type NavigationPermissionStateV1 = "unknown" | "allowed" | "denied";

export type NavigationAccessV1 =
  | Readonly<{ kind: "authenticated-session" }>
  | Readonly<{
      kind: "project-action";
      actions: readonly ActionV1[];
    }>;

export type WebNavEntryIdV1 = NonNullable<(typeof pages)[keyof typeof pages]["navigation"]>["id"];
export type WebNavEntryV1 = Readonly<{
  id: WebNavEntryIdV1;
  label: string;
  routeId: WebRouteIdV1;
  path: string;
  access: NavigationAccessV1;
  icon: IconName;
  modes: readonly ViewMode[];
}>;

/** SH-R2 规范呈现顺序：日常主线 7 项 + 准备与治理 7 项。 */
const NAV_ORDER_V1: readonly WebNavEntryIdV1[] = [
  "workbench",
  "library",
  "identification",
  "assessment",
  "response",
  "reports",
  "assistant",
  "decisions",
  "scope",
  "governance-mechanism",
  "governance-members",
  "trace",
  "governance-audit",
  "quality",
];

const NAV_ORDER_INDEX_V1 = new Map(NAV_ORDER_V1.map((id, index) => [id, index]));

export const WEB_NAV_ENTRIES_V1: readonly WebNavEntryV1[] = Object.values(pages)
  .flatMap((page): WebNavEntryV1[] => {
    if (!page.navigation) return [];
    return [
      {
        ...page.navigation,
        label: page.title,
        routeId: page.routeId,
        path: page.path,
        access: {
          kind: "project-action",
          actions: [
            page === pages.F4 || page === pages.F5
              ? "read-audit-and-trace"
              : "read-project-business-facts",
          ],
        },
        modes: page.mode === "simple" ? ["simple", "full"] : ["full"],
      },
    ];
  })
  .sort(
    (left, right) =>
      (NAV_ORDER_INDEX_V1.get(left.id) ?? Number.MAX_SAFE_INTEGER) -
      (NAV_ORDER_INDEX_V1.get(right.id) ?? Number.MAX_SAFE_INTEGER),
  );

/** 当前视图模式下应渲染的条目位：已交付且该模式可见。 */
export const navEntriesForMode = (
  entries: readonly WebNavEntryV1[],
  mode: ViewMode,
): readonly WebNavEntryV1[] => entries.filter((entry) => entry.modes.includes(mode));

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
  actions: readonly ActionV1[] | undefined,
  sessionAuthenticated: boolean,
): NavigationPermissionStateV1 => {
  if (entry.access.kind === "authenticated-session") {
    return sessionAuthenticated ? "allowed" : "unknown";
  }
  if (actions === undefined) return "unknown";
  return entry.access.actions.every((action) => actions.includes(action)) ? "allowed" : "denied";
};

export const activeNavEntryV1 = (
  entries: readonly WebNavEntryV1[],
  routeId: string | null,
  registry: WebRouteRegistryV1,
): WebNavEntryV1 | undefined => {
  if (!routeId || !registry.byId(routeId)) return undefined;
  const page = pageForRoute(routeId);
  const owner = page === pages.S6 ? pages.S3 : page === pages.S7 ? pages.S5 : page;
  return entries.find((entry) => entry.routeId === owner?.routeId);
};
