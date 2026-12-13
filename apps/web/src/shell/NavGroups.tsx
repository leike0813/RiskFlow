import type { MouseEvent, ReactNode } from "react";

import { navigationPath } from "../app/pageAddressTable";
import { Icon } from "../components/icons.js";
import { routePathFor, type WebRouteRegistryV1 } from "../app/routes.js";
import type { ViewMode } from "../app/viewMode.js";
import {
  activeNavEntryV1,
  navEntriesForMode,
  type NavigationPermissionStateV1,
  type WebNavEntryIdV1,
  type WebNavEntryV1,
} from "./navigation.js";

export type NavGroupsPropsV1 = Readonly<{
  /** 条目位表；按当前模式与承载交付状态过滤由本组件完成。 */
  entries: readonly WebNavEntryV1[];
  mode: ViewMode;
  /** 入口资格三态：无权呈现为禁用条目并说明所需能力，资格未知保持可进入。 */
  permissions: Readonly<Record<WebNavEntryIdV1, NavigationPermissionStateV1>>;
  /** 当前路由标识；为空表示没有已匹配的路由。 */
  activeRouteId: string | null;
  registry: WebRouteRegistryV1;
  onNavigate?: ((routeId: string) => void) | undefined;
}>;

/**
 * 导航点击的单一处理点。
 *
 * 只接管左键无修饰的普通点击：带修饰键的点击交给浏览器新开标签，
 * 宿主不得劫持用户的导航意图。
 */
export const navigateClick = (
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

/** 分组标签：简洁视图只有业务主线一组，完整视图追加治理与管理一组。 */
const PRIMARY_GROUP_LABEL_V1: Record<ViewMode, string> = {
  simple: "日常工作",
  full: "业务主线",
};

const GOVERNANCE_GROUP_LABEL_V1 = "治理与管理";

type NavGroupV1 = Readonly<{ id: string; label: string; entries: readonly WebNavEntryV1[] }>;

const navGroupsForMode = (
  entries: readonly WebNavEntryV1[],
  mode: ViewMode,
): readonly NavGroupV1[] => {
  const rendered = navEntriesForMode(entries, mode).filter((entry) => !entry.stageLink);
  const primary = rendered.filter((entry) => entry.modes.includes("simple"));
  const governance = rendered.filter((entry) => !entry.modes.includes("simple"));
  if (governance.length === 0)
    return Object.freeze([
      Object.freeze({ id: "primary", label: PRIMARY_GROUP_LABEL_V1[mode], entries: primary }),
    ]);
  return Object.freeze([
    Object.freeze({ id: "primary", label: PRIMARY_GROUP_LABEL_V1[mode], entries: primary }),
    Object.freeze({ id: "governance", label: GOVERNANCE_GROUP_LABEL_V1, entries: governance }),
  ]);
};

export const NavEntry = ({
  entry,
  permission,
  active,
  registry,
  onNavigate,
}: {
  entry: WebNavEntryV1;
  permission: NavigationPermissionStateV1;
  active: boolean;
  registry: WebRouteRegistryV1;
  onNavigate?: ((routeId: string) => void) | undefined;
}): ReactNode => {
  const path = navigationPath(entry.routeId, routePathFor(entry.routeId, registry) ?? entry.path);
  // 资格未知不能渲染成永久的「权限检查中」：那会让界面说一件永远不成立的话。
  if (permission === "denied" || path.includes(":"))
    return (
      <>
        <span
          role="link"
          aria-disabled="true"
          tabIndex={0}
          data-navigation={entry.id}
          data-navigation-state={permission}
          // 折叠态把标签隐藏（display: none），图标又是 aria-hidden：没有 aria-label
          // 时该条目在窄宽下没有任何可读名称。名称与当前路由标识都不能依赖可见文字。
          aria-label={entry.label}
          aria-current={active ? "page" : undefined}
          aria-describedby={`${entry.id}-navigation-reason`}
        >
          <Icon name={entry.icon} size={16} />
          <span className="app-nav-label">{entry.label}</span>
        </span>
        <span id={`${entry.id}-navigation-reason`} className="visually-hidden">
          {permission === "denied"
            ? `当前账号无法进入${entry.label}`
            : "请从风险记录中选择追溯对象"}
        </span>
      </>
    );
  return (
    <a
      href={path}
      aria-current={active ? "page" : undefined}
      data-navigation={entry.id}
      aria-label={entry.label}
      onClick={(event) => navigateClick(event, entry.routeId, onNavigate)}
    >
      <Icon name={entry.icon} size={16} />
      <span className="app-nav-label">{entry.label}</span>
    </a>
  );
};

/**
 * 分组导航。
 *
 * 条目位按模式与承载交付状态过滤后分组呈现；无权条目以禁用形态保留并说明所需能力，
 * 当前路由以文字和程序状态同时标识。本组件不推断权限，也不隐藏被判无权的条目。
 */
export const NavGroups = ({
  entries,
  mode,
  permissions,
  activeRouteId,
  registry,
  onNavigate,
}: NavGroupsPropsV1): ReactNode => {
  const groups = navGroupsForMode(entries, mode);
  const active = activeNavEntryV1(
    groups.flatMap((group) => group.entries),
    activeRouteId,
    registry,
  );
  return (
    <ul id="app-nav-list">
      {groups.map((group) => (
        <li className="app-nav-group" key={group.id}>
          <span className="app-nav-group-label" id={`app-nav-group-${group.id}`}>
            {group.label}
          </span>
          <ul aria-labelledby={`app-nav-group-${group.id}`}>
            {group.entries.map((entry) => (
              <li key={entry.id}>
                <NavEntry
                  entry={entry}
                  permission={permissions[entry.id]}
                  active={active !== undefined && active.id === entry.id}
                  registry={registry}
                  onNavigate={onNavigate}
                />
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
};
