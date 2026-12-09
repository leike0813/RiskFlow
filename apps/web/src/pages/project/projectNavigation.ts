/**
 * 工程域的共享标题与二级入口（design D-02、D-09）。
 *
 * 二级入口按业务分组呈现：资料与监测、工程准备、组织与开通。
 * 分组只重排信息层级，组内条目沿既有规范地址；条目的资格判定、读取范围与
 * 写入语义不受分组影响。评估单元与工序由独立的单元与工序承载提供，不进本表。
 */
export interface ProjectNavigationItemV1 {
  readonly to: string;
  readonly label: string;
}

export interface ProjectNavigationGroupV1 {
  readonly id: string;
  readonly label: string;
  readonly items: readonly ProjectNavigationItemV1[];
}

export const PROJECT_NAVIGATION_GROUPS_V1: readonly ProjectNavigationGroupV1[] = Object.freeze([
  Object.freeze({
    id: "materials-monitoring",
    label: "资料与监测",
    items: Object.freeze([
      Object.freeze({ to: "/projects/documents", label: "资料" }),
      Object.freeze({ to: "/projects/monitoring", label: "监测" }),
      Object.freeze({ to: "/projects/ingestion-tasks", label: "接入任务" }),
    ]),
  }),
  Object.freeze({
    id: "engineering-preparation",
    label: "工程准备",
    items: Object.freeze([
      Object.freeze({ to: "/projects/rules", label: "工程规则" }),
      Object.freeze({ to: "/projects/context", label: "工程上下文" }),
    ]),
  }),
  Object.freeze({
    id: "organization",
    label: "组织与开通",
    items: Object.freeze([
      Object.freeze({ to: "/projects/members", label: "成员" }),
      Object.freeze({ to: "/projects/opening", label: "开通" }),
    ]),
  }),
]);

/** 接入任务从资料与监测组进入：保留资料、监测和接入任务三个入口。 */
export const PROJECT_INGESTION_NAVIGATION_ITEMS_V1 = [
  { to: "/projects/documents", label: "资料" },
  { to: "/projects/monitoring", label: "监测" },
  { to: "/projects/ingestion-tasks", label: "接入任务" },
] as const;

/** 工程页面共用的主标题与副标题；标题不含技术标识。 */
export const PROJECT_PAGE_TITLE_V1 = "工程工作区";
export const PROJECT_PAGE_SUBTITLE_V1 = "工程上下文、资料、监测、成员访问与接入事实";
