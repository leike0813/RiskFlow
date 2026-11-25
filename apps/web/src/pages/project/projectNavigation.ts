/**
 * 工程域的共享标题与二级入口（design D-02）。
 *
 * 本模块只描述本域元数据：工程概览是根摘要，资料与监测各保留原目录地址。
 * 工程页面共用同一份入口，不再各自维护重复的页签常量。
 */
export const PROJECT_NAVIGATION_ITEMS_V1 = [
  { to: "/projects/documents", label: "资料" },
  { to: "/projects/monitoring", label: "监测" },
  { to: "/projects/rules", label: "工程规则" },
  { to: "/projects/spatial-scopes", label: "工程上下文" },
  { to: "/projects/members", label: "成员" },
  { to: "/projects/opening", label: "开通" },
] as const;

/** 接入任务从资料与监测组进入：保留资料、监测和接入任务三个入口。 */
export const PROJECT_INGESTION_NAVIGATION_ITEMS_V1 = [
  { to: "/projects/documents", label: "资料" },
  { to: "/projects/monitoring", label: "监测" },
  { to: "/projects/ingestion-tasks", label: "接入任务" },
] as const;

/** 工程页面共用的主标题与副标题；标题不含技术标识。 */
export const PROJECT_PAGE_TITLE_V1 = "工程工作区";
export const PROJECT_PAGE_SUBTITLE_V1 = "工程上下文、资料、监测、成员访问与接入事实";
