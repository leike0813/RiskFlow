import type { IconName } from "../components/icons.js";
import type { ViewMode } from "./viewMode.js";

export type WebNavigationIdV1 =
  | "overview"
  | "projects"
  | "identification"
  | "assessment"
  | "warnings"
  | "knowledge"
  | "materials";

export type WebContextRequirementV1 = "none" | "project" | "spatial" | "process";

interface PageAddress {
  readonly routeId: string;
  readonly path: string;
  readonly title: string;
  readonly section: WebNavigationIdV1 | null;
  readonly stage: "B" | "C" | "D" | "E" | "F" | "G";
  readonly mode: ViewMode;
  readonly contextRequirement: WebContextRequirementV1;
  readonly navigation: { readonly id: string; readonly icon: IconName } | null;
  readonly children: readonly {
    readonly routeId: string;
    readonly suffix: string;
    readonly title: string;
  }[];
}

/** 页内地址继承所属页的视图与范围。页面动态加载器统一由 business-routes.ts 绑定。 */
export const pages = {
  S1: {
    routeId: "overview.root",
    path: "/overview",
    title: "工程全局看板",
    section: "overview",
    stage: "B",
    mode: "simple",
    contextRequirement: "project",
    navigation: { id: "workbench", icon: "overview" },
    children: [],
  },
  S2: {
    routeId: "business.projects.documents",
    path: "/projects/documents",
    title: "资料与监测",
    section: "projects",
    stage: "B",
    mode: "simple",
    contextRequirement: "process",
    navigation: { id: "library", icon: "doc" },
    children: [
      {
        routeId: "business.projects.documentsparam",
        suffix: "/:documentId",
        title: "资料详情",
      },
      {
        routeId: "business.projects.monitoringparam",
        suffix: "/monitoring/:seriesId",
        title: "监测序列",
      },
      {
        routeId: "projects.ingestion-tasks",
        suffix: "/ingestion/:taskId",
        title: "接入任务",
      },
    ],
  },
  S3: {
    routeId: "identification.root",
    path: "/identification",
    title: "风险识别",
    section: "identification",
    stage: "C",
    mode: "simple",
    contextRequirement: "process",
    navigation: { id: "identification", icon: "identification" },
    children: [
      {
        routeId: "business.identification.runsparam",
        suffix: "/runs/:runId",
        title: "识别运行",
      },
      {
        routeId: "business.knowledge.retrieval.result",
        suffix: "/retrieval-result",
        title: "检索结果",
      },
    ],
  },
  S4: {
    routeId: "assessment.root",
    path: "/assessment",
    title: "风险评估",
    section: "assessment",
    stage: "D",
    mode: "simple",
    contextRequirement: "process",
    navigation: { id: "assessment", icon: "assessment" },
    children: [
      {
        routeId: "business.assessment.runsparam",
        suffix: "/runs/:runId",
        title: "评估运行",
      },
      {
        routeId: "business.assessment.recordsparam",
        suffix: "/records/:recordId",
        title: "评估记录",
      },
    ],
  },
  S5: {
    routeId: "warnings.root",
    path: "/warnings",
    title: "处置与预警",
    section: "warnings",
    stage: "E",
    mode: "simple",
    contextRequirement: "process",
    navigation: { id: "response", icon: "warnings" },
    children: [
      {
        routeId: "business.warningsparam",
        suffix: "/:warningId",
        title: "预警详情",
      },
      {
        routeId: "business.warnings.tasks",
        suffix: "/tasks",
        title: "处置任务",
      },
    ],
  },
  S6: {
    routeId: "business.identification.recordsparam",
    path: "/identification/records/:recordId",
    title: "风险记录详情",
    section: "identification",
    stage: "C",
    mode: "simple",
    contextRequirement: "project",
    navigation: null,
    children: [],
  },
  S7: {
    routeId: "business.warnings.tasksparam",
    path: "/warnings/tasks/:taskId",
    title: "处置任务详情",
    section: "warnings",
    stage: "E",
    mode: "simple",
    contextRequirement: "project",
    navigation: null,
    children: [],
  },
  S8: {
    routeId: "business.report.export",
    path: "/report/export",
    title: "报告导出",
    section: null,
    stage: "F",
    mode: "simple",
    contextRequirement: "project",
    navigation: { id: "reports", icon: "report" },
    children: [],
  },
  S9: {
    routeId: "business.agent",
    path: "/agent",
    title: "助手",
    section: null,
    stage: "G",
    mode: "simple",
    contextRequirement: "project",
    navigation: { id: "assistant", icon: "agent" },
    children: [
      {
        routeId: "business.agent.tasksparam",
        suffix: "/tasks/:taskId",
        title: "任务详情",
      },
    ],
  },
  F1: {
    routeId: "decisions.root",
    path: "/decisions",
    title: "决定队列",
    section: null,
    stage: "D",
    mode: "full",
    contextRequirement: "project",
    navigation: { id: "decisions", icon: "decisions" },
    children: [
      {
        routeId: "business.review.audit.tasksparam",
        suffix: "/:submissionId",
        title: "决定详情",
      },
    ],
  },
  F2: {
    routeId: "knowledge.root",
    path: "/knowledge",
    title: "机理与规则治理",
    section: "knowledge",
    stage: "F",
    mode: "full",
    contextRequirement: "project",
    navigation: { id: "governance-mechanism", icon: "knowledge" },
    children: [
      {
        routeId: "business.knowledge.mechanisms",
        suffix: "/mechanisms",
        title: "风险源清单",
      },
      {
        routeId: "business.knowledge.rules",
        suffix: "/rules",
        title: "评分规则",
      },
      {
        routeId: "business.knowledge.indicators",
        suffix: "/indicators",
        title: "指标体系与量化标准",
      },
      {
        routeId: "business.knowledge.matrix",
        suffix: "/matrix",
        title: "风险矩阵",
      },
      {
        routeId: "business.knowledge.measures",
        suffix: "/measures",
        title: "措施库",
      },
      {
        routeId: "business.knowledge.process-model",
        suffix: "/process-model",
        title: "工序模型治理",
      },
      {
        routeId: "business.knowledge.standards",
        suffix: "/standards",
        title: "规范标准库",
      },
      {
        routeId: "business.knowledge.cases",
        suffix: "/cases",
        title: "类比工程案例库",
      },
    ],
  },
  F3: {
    routeId: "projects.members",
    path: "/projects/members",
    title: "成员与授权",
    section: "projects",
    stage: "F",
    mode: "full",
    contextRequirement: "project",
    navigation: { id: "governance-members", icon: "members" },
    children: [],
  },
  F4: {
    routeId: "business.review.audit.audit",
    path: "/review-audit/audit",
    title: "审计与追溯",
    section: null,
    stage: "F",
    mode: "full",
    contextRequirement: "project",
    navigation: { id: "governance-audit", icon: "audit" },
    children: [],
  },
  F5: {
    routeId: "trace.record",
    path: "/trace/:recordId",
    title: "风险详情与追溯",
    section: null,
    stage: "C",
    mode: "full",
    contextRequirement: "project",
    navigation: { id: "trace", icon: "trace" },
    children: [],
  },
  F6: {
    routeId: "scope.root",
    path: "/scope",
    title: "工程准备",
    section: "projects",
    stage: "B",
    mode: "full",
    contextRequirement: "project",
    navigation: { id: "scope", icon: "scope" },
    children: [
      {
        routeId: "projects.context",
        suffix: "/context",
        title: "工程上下文",
      },
      {
        routeId: "projects.rules",
        suffix: "/rules",
        title: "工程规则",
      },
      {
        routeId: "scope.adoption",
        suffix: "/adoption",
        title: "公共资料采用",
      },
    ],
  },
  F7: {
    routeId: "assessment.quality",
    path: "/assessment/quality",
    title: "质量评估摘要",
    section: "assessment",
    stage: "F",
    mode: "full",
    contextRequirement: "project",
    navigation: { id: "quality", icon: "quality" },
    children: [],
  },
  F8: {
    routeId: "ops.root",
    path: "/ops",
    title: "系统管理",
    section: null,
    stage: "F",
    mode: "full",
    contextRequirement: "none",
    navigation: null,
    children: [
      {
        routeId: "business.ops.access",
        suffix: "/access",
        title: "账号与权限",
      },
      {
        routeId: "business.ops.health",
        suffix: "/health",
        title: "系统健康",
      },
      {
        routeId: "business.ops.model.versions",
        suffix: "/model-versions",
        title: "模型版本",
      },
      {
        routeId: "business.ops.workflows",
        suffix: "/workflows",
        title: "工作流管理",
      },
      {
        routeId: "materials.root",
        suffix: "/materials",
        title: "公共资料",
      },
    ],
  },
} as const satisfies Record<string, PageAddress>;

type PageEntry = (typeof pages)[keyof typeof pages];
export type PageRouteId = PageEntry["routeId"] | PageEntry["children"][number]["routeId"];

export const pageForRoute = (routeId: string) =>
  Object.values(pages).find(
    (page) => page.routeId === routeId || page.children.some((child) => child.routeId === routeId),
  );

export function objectPath(template: string, id: string) {
  return template.replace(/:[A-Za-z][A-Za-z0-9_]*$/, () => encodeURIComponent(id));
}

export const navigationPath = (routeId: string, path: string) =>
  routeId === pages.F5.routeId ? pages.S3.path + "?tab=trace" : path;
