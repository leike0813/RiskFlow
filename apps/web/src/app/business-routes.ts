import { createElement, lazy, type ComponentType, type ReactNode } from "react";

import {
  createWebRouteRegistry,
  type WebRouteContributionV1,
  type WebRouteRegistryV1,
} from "./routes.js";
import type { ModuleCapabilityV1 } from "@riskflow/contracts/ports";
import { IDENTIFICATION_ROUTE_TITLES } from "../pages/identificationShared.js";
import { ASSESSMENT_ROUTE_TITLES } from "../pages/assessmentShared.js";

/**
 * C37 D-17：完整业务界面的生产路由注册表。
 *
 * 这是 C32–C35 全部页面在 `apps/web` 中的**唯一**可达路径：
 * 每条路由都对应真实服务读，主导航仍只有七项；Agent 与系统管理从辅助入口进入。
 * 页面按需加载，避免一次性把全部业务界面打进首屏。
 */

/**
 * C37 D-17：业务路由不声明客户端侧 `requiredViewCapability`。
 *
 * 会话自省只返回会话元数据，不携带能力清单；客户端无从判断时把页面卡在
 * 「权限检查中」是假事实。授权由服务端在每条查询上判定，页面据此呈现
 * 无权/不存在同形状态。若将来会话确实返回能力清单，再逐条回填此字段。
 */
interface BusinessRouteSeedV1 {
  /** 稳定路由标识：与路径解耦，便于验收逐条核对，且必须匹配路由 id 安全规则。 */
  readonly routeId: string;
  readonly path: string;
  readonly title: string;
  readonly section: WebRouteContributionV1["section"];
  readonly regions: WebRouteContributionV1["regions"];
  readonly contextRequirement: WebRouteContributionV1["contextRequirement"];
  readonly requiredViewCapability: ModuleCapabilityV1 | null;
  readonly load: () => Promise<{ default: ComponentType }>;
}

/**
 * 路由元数据。`render` 使用懒加载包装，真实组件在悬停/导航时才下载。
 */
const BUSINESS_ROUTE_SEEDS_V1 = Object.freeze<BusinessRouteSeedV1[]>([
  {
    routeId: "projects.rules",
    path: "/projects/rules",
    title: "工程规则",
    section: "projects",
    regions: [{ key: "main", kind: "governance" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/ProjectRuleCompilationPage.js"),
  },
  {
    routeId: "materials.root",
    path: "/materials",
    title: "公共资料",
    section: "materials",
    regions: [{ key: "main", kind: "list" }],
    contextRequirement: "none",
    requiredViewCapability: null,
    load: () => import("../pages/MaterialLibraryPage.js"),
  },
  // 会话门禁：登录与首次改密共用同一份表单，仍经唯一 C09 客户端与 Cookie 会话。
  {
    routeId: "session.login",
    path: "/login",
    title: "登录",
    section: null,
    regions: [{ key: "main", kind: "form" }],
    contextRequirement: "none",
    requiredViewCapability: null,
    load: () => import("../pages/LoginPage.js"),
  },
  {
    routeId: "session.change-password",
    path: "/change-password",
    title: "修改密码",
    section: null,
    regions: [{ key: "main", kind: "form" }],
    contextRequirement: "none",
    requiredViewCapability: null,
    load: () => import("../pages/ChangePasswordPage.js"),
  },

  // 概览与工程
  {
    routeId: "overview.root",
    path: "/overview",
    title: "风险态势",
    section: "overview",
    regions: [{ key: "main", kind: "detail" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/RiskOverviewPage.js"),
  },
  {
    routeId: "projects.root",
    path: "/projects",
    title: "工程项目",
    section: "projects",
    regions: [{ key: "main", kind: "detail" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/ProjectOverviewPage.js"),
  },
  {
    routeId: "business.projects.documents",
    path: "/projects/documents",
    title: "工程资料",
    section: "projects",
    regions: [{ key: "main", kind: "list" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/DocumentListPage.js"),
  },
  {
    routeId: "business.projects.documentsparam",
    path: "/projects/documents/:docId",
    title: "资料详情",
    section: "projects",
    regions: [{ key: "main", kind: "detail" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/DocumentDetailPage.js"),
  },
  {
    routeId: "business.projects.monitoring",
    path: "/projects/monitoring",
    title: "监测数据",
    section: "projects",
    regions: [{ key: "main", kind: "list" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/MonitoringDetailPage.js"),
  },
  {
    routeId: "business.projects.monitoringparam",
    path: "/projects/monitoring/:seriesId",
    title: "监测序列",
    section: "projects",
    regions: [{ key: "main", kind: "detail" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/MonitoringDetailPage.js"),
  },
  // CH-4 工程工作区新增承载：上下文维护、成员与资料访问、开通与接入任务。
  {
    routeId: "projects.context",
    path: "/projects/context",
    title: "工程上下文",
    section: "projects",
    regions: [{ key: "main", kind: "detail" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/project/ProjectContextPage.js"),
  },
  // S02：单元与工序的规范承载。旧空间区段地址按永久别名解析到此路径。
  {
    routeId: "scope.root",
    path: "/scope",
    title: "单元与工序",
    section: "projects",
    regions: [{ key: "main", kind: "detail" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/scope/ScopeUnitsPage.js"),
  },
  {
    routeId: "projects.members",
    path: "/projects/members",
    title: "成员与资料访问",
    section: "projects",
    regions: [{ key: "main", kind: "detail" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/project/ProjectMembersPage.js"),
  },
  {
    routeId: "projects.opening",
    path: "/projects/opening",
    title: "工程开通",
    section: "projects",
    regions: [{ key: "main", kind: "form" }],
    // 开通按系统管理身份决定，不要求当前工程。
    contextRequirement: "none",
    requiredViewCapability: null,
    load: () => import("../pages/project/ProjectOpeningPage.js"),
  },
  {
    routeId: "projects.ingestion-tasks",
    path: "/projects/ingestion-tasks",
    title: "接入任务",
    section: "projects",
    regions: [{ key: "main", kind: "list" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/project/IngestionPage.js"),
  },

  // 风险识别
  {
    routeId: "identification.root",
    path: "/identification",
    title: IDENTIFICATION_ROUTE_TITLES["/identification"],
    section: "identification",
    regions: [{ key: "main", kind: "list" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/IdentificationRunsPage.js"),
  },
  {
    routeId: "business.identification.runsparam",
    path: "/identification/runs/:runId",
    title: IDENTIFICATION_ROUTE_TITLES["/identification/runs/:runId"],
    section: "identification",
    regions: [{ key: "main", kind: "run" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/IdentificationRunPage.js"),
  },
  {
    routeId: "business.identification.records",
    path: "/identification/records",
    title: IDENTIFICATION_ROUTE_TITLES["/identification/records"],
    section: "identification",
    regions: [{ key: "main", kind: "list" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/RiskRecordListPage.js"),
  },
  {
    routeId: "business.identification.recordsparam",
    path: "/identification/records/:recordId",
    title: IDENTIFICATION_ROUTE_TITLES["/identification/records/:recordId"],
    section: "identification",
    regions: [{ key: "main", kind: "detail" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/RiskDetailPage.js"),
  },
  {
    routeId: "business.identification.graph",
    path: "/identification/graph",
    title: "关联图谱",
    section: "identification",
    regions: [{ key: "main", kind: "detail" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/AssociationGraphPage.js"),
  },
  {
    routeId: "business.identification.process.model",
    path: "/identification/process-model",
    title: "工序模型",
    section: "identification",
    regions: [{ key: "main", kind: "governance" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/ProcessModelPage.js"),
  },

  // 风险评估
  {
    routeId: "assessment.root",
    path: "/assessment",
    title: ASSESSMENT_ROUTE_TITLES["/assessment"],
    section: "assessment",
    regions: [{ key: "main", kind: "list" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/PendingAssessmentPage.js"),
  },
  {
    routeId: "business.assessment.runsparam",
    path: "/assessment/runs/:runId",
    title: ASSESSMENT_ROUTE_TITLES["/assessment/runs/:runId"],
    section: "assessment",
    regions: [{ key: "main", kind: "run" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/AssessmentRunPage.js"),
  },
  {
    routeId: "business.assessment.records",
    path: "/assessment/records",
    title: ASSESSMENT_ROUTE_TITLES["/assessment/records"],
    section: "assessment",
    regions: [{ key: "main", kind: "list" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/AssessmentRecordsPage.js"),
  },
  {
    routeId: "business.assessment.recordsparam",
    path: "/assessment/records/:recordId",
    title: ASSESSMENT_ROUTE_TITLES["/assessment/records/:recordId"],
    section: "assessment",
    regions: [{ key: "main", kind: "detail" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/AssessmentRecordPage.js"),
  },
  {
    routeId: "business.assessment.matrix",
    path: "/assessment/matrix",
    title: ASSESSMENT_ROUTE_TITLES["/assessment/matrix"],
    section: "assessment",
    regions: [{ key: "main", kind: "governance" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/AssessmentMatrixPage.js"),
  },

  // 预警与处置
  {
    routeId: "warnings.root",
    path: "/warnings",
    title: "预警中心",
    section: "warnings",
    regions: [{ key: "main", kind: "list" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/WarningCenterPage.js"),
  },
  {
    routeId: "business.warnings.tasks",
    path: "/warnings/tasks",
    title: "处置任务",
    section: "warnings",
    regions: [{ key: "main", kind: "list" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/ResponseTasksPage.js"),
  },
  {
    routeId: "business.warnings.tasksparam",
    path: "/warnings/tasks/:taskId",
    title: "处置任务详情",
    section: "warnings",
    regions: [{ key: "main", kind: "detail" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/WarningTaskPage.js"),
  },
  {
    routeId: "business.warningsparam",
    path: "/warnings/:warningId",
    title: "预警详情",
    section: "warnings",
    regions: [{ key: "main", kind: "detail" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/WarningDetailPage.js"),
  },
  {
    routeId: "business.response.recommendationsparam",
    path: "/response/recommendations/:recommendationId",
    title: "处置建议",
    section: "warnings",
    regions: [{ key: "main", kind: "detail" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/ResponseRecordEntryPage.js"),
  },
  {
    routeId: "business.response.executions.register",
    path: "/response/executions/register",
    title: "执行登记",
    section: "warnings",
    regions: [{ key: "main", kind: "list" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/ResponseRecordEntryPage.js"),
  },
  {
    routeId: "business.response.predictionsparam",
    path: "/response/predictions/:predictionId",
    title: "效果预测",
    section: "warnings",
    regions: [{ key: "main", kind: "detail" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/ResponseRecordEntryPage.js"),
  },
  {
    routeId: "business.response.feedbackparam",
    path: "/response/feedback/:feedbackId",
    title: "执行反馈",
    section: "warnings",
    regions: [{ key: "main", kind: "detail" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/ResponseRecordEntryPage.js"),
  },
  {
    routeId: "business.response.calibrationsparam",
    path: "/response/calibrations/:suggestionId",
    title: "偏差校准",
    section: "warnings",
    regions: [{ key: "main", kind: "detail" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/ResponseRecordEntryPage.js"),
  },

  // 知识治理
  {
    routeId: "knowledge.root",
    path: "/knowledge",
    title: "治理",
    section: "knowledge",
    regions: [{ key: "main", kind: "governance" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/GovernanceWorkspacePage.js"),
  },
  {
    routeId: "business.knowledge.mechanisms",
    path: "/knowledge/mechanisms",
    title: "风险源清单",
    section: "knowledge",
    regions: [{ key: "main", kind: "governance" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/MechanismLibraryPage.js"),
  },
  {
    routeId: "business.knowledge.rules",
    path: "/knowledge/rules",
    title: "评分规则",
    section: "knowledge",
    regions: [{ key: "main", kind: "governance" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/RuleSetsPage.js"),
  },
  {
    routeId: "business.knowledge.indicators",
    path: "/knowledge/indicators",
    title: "指标体系与量化标准",
    section: "knowledge",
    regions: [{ key: "main", kind: "governance" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/IndicatorConfigurationPage.js"),
  },
  {
    routeId: "business.knowledge.matrix",
    path: "/knowledge/matrix",
    title: "风险矩阵",
    section: "knowledge",
    regions: [{ key: "main", kind: "governance" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/RiskMatrixPage.js"),
  },
  {
    routeId: "business.knowledge.measures",
    path: "/knowledge/measures",
    title: "措施库",
    section: "knowledge",
    regions: [{ key: "main", kind: "governance" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/MeasureLibraryPage.js"),
  },
  {
    routeId: "business.knowledge.process-model",
    path: "/knowledge/process-model",
    title: "工序模型治理",
    section: "knowledge",
    regions: [{ key: "main", kind: "governance" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/ProcessModelGovernancePage.js"),
  },
  {
    routeId: "business.knowledge.standards",
    path: "/knowledge/standards",
    title: "规范标准库",
    section: "knowledge",
    regions: [{ key: "main", kind: "governance" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/StandardLibraryPage.js"),
  },
  {
    routeId: "business.knowledge.cases",
    path: "/knowledge/cases",
    title: "类比工程案例库",
    section: "knowledge",
    regions: [{ key: "main", kind: "governance" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/CaseLibraryPage.js"),
  },
  {
    routeId: "business.knowledge.retrieval.result",
    path: "/knowledge/retrieval-result",
    title: "检索结果",
    section: "knowledge",
    regions: [{ key: "main", kind: "detail" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/RetrievalResultPage.js"),
  },

  // 复核与审计：精确复核固定归入总览的待办来源区，旧根与旧识别复核地址永久解析到规范目标。
  {
    routeId: "business.review.audit.tasksparam",
    path: "/review-audit/tasks/:taskId",
    title: "复核详情",
    section: "overview",
    regions: [{ key: "main", kind: "review" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/ReviewDetailPage.js"),
  },
  {
    routeId: "business.review.audit.audit",
    path: "/review-audit/audit",
    title: "版本与操作审计",
    section: "knowledge",
    regions: [{ key: "main", kind: "list" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/AuditLogPage.js"),
  },
  {
    routeId: "business.review.audit.trace",
    path: "/review-audit/trace",
    title: "证据追溯",
    section: "overview",
    regions: [{ key: "main", kind: "detail" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/TraceRedirectPage.js"),
  },
  {
    routeId: "business.report.export",
    path: "/report/export",
    title: "报告导出",
    section: "knowledge",
    regions: [{ key: "main", kind: "list" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/ReportExportPage.js"),
  },

  // Agent 工作台（辅助入口，不占主导航）
  {
    routeId: "business.agent",
    path: "/agent",
    title: "Agent 工作台",
    section: null,
    regions: [{ key: "main", kind: "run" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/AgentWorkbenchPage.js"),
  },
  {
    routeId: "business.agent.tasksparam",
    path: "/agent/tasks/:taskId",
    title: "Agent 任务详情",
    section: null,
    regions: [{ key: "main", kind: "detail" }],
    contextRequirement: "project",
    requiredViewCapability: null,
    load: () => import("../pages/AgentTaskDetailPage.js"),
  },

  // 系统管理（辅助入口，不占主导航）
  {
    routeId: "business.ops.access",
    path: "/ops/access",
    title: "账号与权限",
    section: null,
    regions: [{ key: "main", kind: "list" }],
    contextRequirement: "none",
    requiredViewCapability: null,
    load: () => import("../pages/ops/AccessPage.js"),
  },
  {
    routeId: "business.ops.data.sources",
    path: "/ops/data-sources",
    title: "数据来源",
    section: null,
    regions: [{ key: "main", kind: "list" }],
    contextRequirement: "none",
    requiredViewCapability: null,
    load: () => import("../pages/ops/DataSourcesPage.js"),
  },
  {
    routeId: "business.ops.health",
    path: "/ops/health",
    title: "系统健康",
    section: null,
    regions: [{ key: "main", kind: "list" }],
    contextRequirement: "none",
    requiredViewCapability: null,
    load: () => import("../pages/ops/HealthPage.js"),
  },
  {
    routeId: "business.ops.model.versions",
    path: "/ops/model-versions",
    title: "模型版本",
    section: null,
    regions: [{ key: "main", kind: "list" }],
    contextRequirement: "none",
    requiredViewCapability: null,
    load: () => import("../pages/ops/ModelVersionsPage.js"),
  },
  {
    routeId: "business.ops.backup",
    path: "/ops/backup",
    title: "备份",
    section: null,
    regions: [{ key: "main", kind: "list" }],
    contextRequirement: "none",
    requiredViewCapability: null,
    load: () => import("../pages/ops/BackupPage.js"),
  },
  {
    routeId: "business.ops.workflows",
    path: "/ops/workflows",
    title: "工作流管理",
    section: null,
    regions: [{ key: "main", kind: "governance" }],
    contextRequirement: "none",
    requiredViewCapability: null,
    load: () => import("../pages/ops/WorkflowManagementPage.js"),
  },
]);

/** 已登记的业务路由路径；用于验收核对深链覆盖。 */
export const BUSINESS_ROUTE_PATHS_V1: readonly string[] = Object.freeze(
  BUSINESS_ROUTE_SEEDS_V1.map((seed) => seed.path),
);

const lazyRoutes = BUSINESS_ROUTE_SEEDS_V1.map((seed): WebRouteContributionV1 => {
  const Component = lazy(seed.load);
  return Object.freeze({
    routeId: seed.routeId,
    path: seed.path,
    title: seed.title,
    section: seed.section,
    regions: seed.regions,
    contextRequirement: seed.contextRequirement,
    requiredViewCapability: seed.requiredViewCapability,
    render: (): ReactNode => createElement(Component),
  });
});

/**
 * 业务路由注册表：base 七项 + 全部业务页面。
 * `/assessment/quality` 由 C36 质量 contribution 另行注册，不在此重复。
 */
export const createBusinessRouteRegistryV1 = (
  extra: readonly WebRouteContributionV1[] = [],
): WebRouteRegistryV1 => createWebRouteRegistry([...lazyRoutes, ...extra]);

export const BUSINESS_ROUTE_REGISTRY_V1 = createBusinessRouteRegistryV1();
