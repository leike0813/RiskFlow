import { pages } from "../../app/pageAddressTable.js";
export interface ProjectNavigationItemV1 {
  readonly to: string;
  readonly label: string;
}

export interface ProjectNavigationGroupV1 {
  readonly id: string;
  readonly label: string;
  readonly items: readonly ProjectNavigationItemV1[];
}

export const PROJECT_INGESTION_NAVIGATION_ITEMS_V1 = [
  { to: pages.S2.path, label: "资料" },
  { to: pages.S2.path + "?tab=monitoring", label: "监测" },
  { to: pages.S2.path + "?tab=ingestion", label: "接入任务" },
] as const;

export const PROJECT_BINDING_NAVIGATION_ITEM_V1: ProjectNavigationItemV1 = {
  to: pages.S2.path + "?tab=binding",
  label: "评估单元绑定",
};

export function projectIngestionNavigationItemsV1(
  canManageProject: boolean,
): readonly ProjectNavigationItemV1[] {
  return canManageProject
    ? [...PROJECT_INGESTION_NAVIGATION_ITEMS_V1, PROJECT_BINDING_NAVIGATION_ITEM_V1]
    : PROJECT_INGESTION_NAVIGATION_ITEMS_V1;
}
export const PROJECT_NAVIGATION_GROUPS_V1: readonly ProjectNavigationGroupV1[] = [
  {
    id: "materials-monitoring",
    label: pages.S2.title,
    items: PROJECT_INGESTION_NAVIGATION_ITEMS_V1,
  },
  {
    id: "engineering-preparation",
    label: pages.F6.title,
    items: [
      { to: pages.F6.path, label: "单元与工序" },
      ...pages.F6.children.map((child) => ({
        to: pages.F6.path + child.suffix,
        label: child.routeId === "projects.context" ? "填写工程信息" : child.title,
      })),
      { to: pages.F3.path, label: "区段与成员授权" },
    ],
  },
];
export const monitoringImportPath = pages.S2.path + "?tab=monitoring&mode=import";
/** 工程页面共用的主标题与副标题；标题不含技术标识。 */
export const PROJECT_PAGE_TITLE_V1 = "工程工作区";
export const PROJECT_PAGE_SUBTITLE_V1 = "工程上下文、资料、监测、成员访问与接入事实";
