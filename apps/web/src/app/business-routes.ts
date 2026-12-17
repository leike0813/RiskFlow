import { createElement, lazy, type ComponentType } from "react";
import {
  createWebRouteRegistry,
  pageViewActions,
  type WebRouteContributionV1,
  type WebRouteRegistryV1,
} from "./routes.js";
import { pages, type PageRouteId } from "./pageAddressTable.js";

type ComponentLoader = () => Promise<{ default: ComponentType }>;
type Target = Pick<
  WebRouteContributionV1,
  "routeId" | "path" | "title" | "section" | "contextRequirement"
>;

/** 质量页由宿主注入带客户端的渲染函数，因此 loader 为 null。 */
const pageLoaders = {
  "overview.root": () => import("../pages/RiskOverviewPage.js"),
  "business.projects.documents": () => import("../pages/DocumentListPage.js"),
  "business.projects.documentsparam": () => import("../pages/DocumentWorkspace.js"),
  "business.projects.monitoringparam": () => import("../pages/MonitoringDetailPage.js"),
  "projects.ingestion-tasks": () => import("../pages/AgentTaskDetailPage.js"),
  "identification.root": () => import("../pages/IdentificationRunsPage.js"),
  "business.identification.runsparam": () => import("../pages/IdentificationRunPage.js"),
  "business.knowledge.retrieval.result": () => import("../pages/RetrievalResultPage.js"),
  "assessment.root": () => import("../pages/PendingAssessmentPage.js"),
  "business.assessment.runsparam": () => import("../pages/AssessmentRunPage.js"),
  "business.assessment.recordsparam": () => import("../pages/AssessmentRecordPage.js"),
  "warnings.root": () => import("../pages/WarningCenterPage.js"),
  "business.warningsparam": () => import("../pages/WarningDetailPage.js"),
  "business.warnings.tasks": () => import("../pages/ResponseTasksPage.js"),
  "business.identification.recordsparam": () => import("../pages/RiskDetailPage.js"),
  "business.warnings.tasksparam": () => import("../pages/WarningTaskPage.js"),
  "business.report.export": () => import("../pages/ReportExportPage.js"),
  "business.agent": () => import("../pages/AgentWorkbenchPage.js"),
  "business.agent.tasksparam": () => import("../pages/AgentTaskDetailPage.js"),
  "decisions.root": () => import("../pages/ReviewQueueSection.js"),
  "business.review.audit.tasksparam": () => import("../pages/ReviewDetailPage.js"),
  "knowledge.root": () => import("../pages/GovernanceWorkspacePage.js"),
  "business.knowledge.mechanisms": () => import("../pages/MechanismLibraryPage.js"),
  "business.knowledge.rules": () => import("../pages/RuleSetsPage.js"),
  "business.knowledge.indicators": () => import("../pages/IndicatorConfigurationPage.js"),
  "business.knowledge.matrix": () => import("../pages/RiskMatrixPage.js"),
  "business.knowledge.measures": () => import("../pages/MeasureLibraryPage.js"),
  "business.knowledge.process-model": () => import("../pages/ProcessModelGovernancePage.js"),
  "business.knowledge.standards": () => import("../pages/StandardLibraryPage.js"),
  "business.knowledge.cases": () => import("../pages/CaseLibraryPage.js"),
  "projects.members": () => import("../pages/project/ProjectMembersPage.js"),
  "business.review.audit.audit": () => import("../pages/AuditLogPage.js"),
  "trace.record": () => import("../pages/RiskDetailPage.js"),
  "scope.root": () => import("../pages/scope/ScopeUnitsPage.js"),
  "projects.context": () => import("../pages/project/ProjectContextPage.js"),
  "projects.rules": () => import("../pages/ProjectRuleCompilationPage.js"),
  "scope.adoption": () => import("../pages/MaterialLibraryPage.js"),
  "assessment.quality": null,
  "ops.root": () => import("../pages/ops/OperationsPage.js"),
  "business.ops.access": () => import("../pages/ops/AccessPage.js"),
  "business.ops.health": () => import("../pages/ops/HealthPage.js"),
  "business.ops.model.versions": () => import("../pages/ops/ModelVersionsPage.js"),
  "business.ops.workflows": () => import("../pages/ops/WorkflowManagementPage.js"),
  "materials.root": () => import("../pages/MaterialLibraryPage.js"),
} as const satisfies Record<PageRouteId, ComponentLoader | null>;

const route = (target: Target, load: ComponentLoader): WebRouteContributionV1 => {
  const Component = lazy(load);
  return {
    ...target,
    regions: [{ key: "main", kind: "detail" }],
    requiredViewActions: pageViewActions(target.routeId),
    render: () => createElement(Component),
  };
};
const session = [
  route(
    {
      routeId: "session.login",
      path: "/login",
      title: "登录",
      section: null,
      contextRequirement: "none",
    },
    () => import("../pages/LoginPage.js"),
  ),
  route(
    {
      routeId: "session.change-password",
      path: "/change-password",
      title: "修改密码",
      section: null,
      contextRequirement: "none",
    },
    () => import("../pages/ChangePasswordPage.js"),
  ),
];
const business = Object.values(pages).flatMap((page) => {
  const { routeId, path, title, section, contextRequirement } = page;
  const rootLoader = pageLoaders[routeId];
  const targets = rootLoader
    ? [route({ routeId, path, title, section, contextRequirement }, rootLoader)]
    : [];
  for (const child of page.children) {
    const childLoader = pageLoaders[child.routeId];
    if (childLoader) {
      targets.push(
        route(
          {
            routeId: child.routeId,
            path: path + child.suffix,
            title: child.title,
            section,
            contextRequirement,
          },
          childLoader,
        ),
      );
    }
  }
  return targets;
});
export const BUSINESS_ROUTE_PATHS_V1 = business.map((entry) => entry.path);
export const createBusinessRouteRegistryV1 = (
  extra: readonly WebRouteContributionV1[] = [],
): WebRouteRegistryV1 => createWebRouteRegistry([...session, ...business, ...extra]);
export const BUSINESS_ROUTE_REGISTRY_V1 = createBusinessRouteRegistryV1();
