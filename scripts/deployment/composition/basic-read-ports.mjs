/**
 * 基础宿主只读端口：只组合 foundation 已经拥有的真实存储与授权，不经过业务图或模型。
 * 返回的 `ports` 可直接展开进 API ports；`unavailable` 记录未装配来源，禁止以空结果替代。
 */
import { createPostgresEngineeringDataCatalogAdapter } from "../../../packages/adapters/dist/engineering-data/catalog/index.js";
import { createRegisteredResourceAuthorizerV1 } from "../../../packages/adapters/dist/auth/index.js";
import { createPostgresKnowledgeGovernanceReadAdapter } from "../../../packages/adapters/dist/knowledge-governance/index.js";
import { createPostgresReviewQueueReadAdapter } from "../../../packages/adapters/dist/review-audit/index.js";
import { createPostgresRiskRecordTraceReader } from "../../../packages/adapters/dist/identification/candidate-finalization/index.js";
import {
  createPostgresWorkflowAdapter,
  createPostgresWorkflowProjection,
} from "../../../packages/adapters/dist/workflow/index.js";
import { createRiskDashboardReadService } from "../../../packages/core/dist/risk-dashboard/index.js";
import {
  createReviewTodoReadService,
  createSearchReadService,
} from "../../../packages/core/dist/search-dock/index.js";
import { ModuleErrorV1Schema } from "../../../packages/contracts/dist/ports/index.js";

const hasMethods = (value, methods) =>
  value !== undefined &&
  value !== null &&
  methods.every((method) => typeof value[method] === "function");

const unavailableError = (stageCode, queryId) =>
  ModuleErrorV1Schema.parse({
    code: "BUSINESS_BLOCKED",
    category: "business-blocked",
    retryable: false,
    blockerKind: "read-source-not-injected",
    blockerRef: { kind: "query-result", reference: { entityId: queryId, versionId: "1" } },
    stageCode,
    occurredAt: new Date().toISOString(),
    causalRunId: queryId,
  });

const unavailableSearchSource = () => ({
  async search(request) {
    return {
      kind: "failed",
      error: unavailableError("search.source-not-injected", request.queryId),
    };
  },
});

const unavailableTodoSource = () => ({
  async readTodoWarnings(request) {
    return { kind: "failed", error: unavailableError("todo.source-not-injected", request.queryId) };
  },
  async readTodoCommands(request) {
    return { kind: "failed", error: unavailableError("todo.source-not-injected", request.queryId) };
  },
  async readTodoRecommendations(request) {
    return { kind: "failed", error: unavailableError("todo.source-not-injected", request.queryId) };
  },
});

export const createDeploymentBasicReadPortsV1 = (foundation = {}) => {
  const db = foundation.runtime?.db;
  const access = foundation.access;
  const artifactStore = foundation.artifactStore;
  const transactionUnit = foundation.transactionUnit;
  const ports = {};
  const unavailable = {};
  const markUnavailable = (port, reason) => {
    unavailable[port] = reason;
  };

  if (
    db !== undefined &&
    hasMethods(access, ["verify"]) &&
    hasMethods(artifactStore, ["open"]) &&
    typeof foundation.readArtifactManifest === "function"
  ) {
    ports.knowledgeGovernanceRead = createPostgresKnowledgeGovernanceReadAdapter({
      db,
      access,
      artifactStore,
      readManifest: foundation.readArtifactManifest,
      ...(typeof foundation.authorizationScope?.authorizeDownstream === "function"
        ? { authorizeDownstream: foundation.authorizationScope.authorizeDownstream }
        : {}),
    });
  } else {
    markUnavailable("knowledgeGovernanceRead", "KNOWLEDGE_GOVERNANCE_DEPENDENCY_MISSING");
  }

  let catalog;
  if (
    db !== undefined &&
    hasMethods(access, ["verify"]) &&
    hasMethods(artifactStore, ["open"]) &&
    hasMethods(foundation.contextSource, ["resolveReadQuery"]) &&
    hasMethods(foundation.monitoringStore, ["resolveSnapshotQuery"])
  ) {
    catalog = createPostgresEngineeringDataCatalogAdapter({
      db,
      access,
      artifactStore,
      resolvers: {
        resolveReadQuery: foundation.contextSource.resolveReadQuery.bind(foundation.contextSource),
        resolveSnapshotQuery: foundation.monitoringStore.resolveSnapshotQuery.bind(
          foundation.monitoringStore,
        ),
      },
    });
    ports.reviewQueueRead = createPostgresReviewQueueReadAdapter({ db, authorization: access });
  } else {
    markUnavailable("engineeringDataCatalog", "ENGINEERING_CATALOG_DEPENDENCY_MISSING");
  }

  if (
    db !== undefined &&
    transactionUnit !== undefined &&
    hasMethods(access, ["verify"]) &&
    hasMethods(artifactStore, ["open"])
  ) {
    const workflow = createPostgresWorkflowAdapter({
      db,
      transactionUnit,
      runBindingProof: transactionUnit,
      artifactStore,
      authorization: access,
    });
    const projection = createPostgresWorkflowProjection({
      db,
      registrationStore: workflow.registrationStore,
      bodies: workflow.bodies,
      authorization: access,
      authorizeResource: createRegisteredResourceAuthorizerV1(access),
      riskRecordTrace: createPostgresRiskRecordTraceReader({ db, authorization: access }),
    });
    if (hasMethods(foundation.runEvents, ["subscribe"])) {
      ports.projection = Object.freeze({
        ...projection.queryProjection,
        subscribe: (request) => foundation.runEvents.subscribe(request),
      });
    } else {
      ports.qualityProjectionQuery = Object.freeze({ query: projection.queryProjection.query });
      markUnavailable("projection.subscribe", "RUN_EVENT_SOURCE_MISSING");
    }
    ports.projectionResultRead = projection.resultRead;
  } else {
    markUnavailable("projection", "WORKFLOW_PROJECTION_DEPENDENCY_MISSING");
    markUnavailable("projectionResultRead", "WORKFLOW_PROJECTION_DEPENDENCY_MISSING");
  }
  markUnavailable("projectionReportRead", "REPORT_EXPORT_POLICY_SOURCE_MISSING");

  if (catalog !== undefined && hasMethods(access, ["authorizeBusinessAction"])) {
    const searchSources = {
      riskRecords: unavailableSearchSource(),
      sourceVersions: catalog,
      warningTasks: unavailableSearchSource(),
      reviewTasks: ports.reviewQueueRead,
      assessmentRecords: unavailableSearchSource(),
    };
    const todoSources = {
      reviews: ports.reviewQueueRead,
      warnings: unavailableTodoSource(),
      commands: unavailableTodoSource(),
      recommendations: unavailableTodoSource(),
    };
    const options = {
      searchSources,
      todoSources,
      authorizeBusinessAction: (input) => access.authorizeBusinessAction(input),
    };
    ports.searchRead = createSearchReadService(options);
    ports.reviewTodoRead = createReviewTodoReadService(options);
    ports.riskDashboardRead = createRiskDashboardReadService({
      sources: {
        reviews: ports.reviewQueueRead,
        documents: catalog,
        monitoring: catalog,
      },
      authorizeBusinessAction: options.authorizeBusinessAction,
    });
    markUnavailable("searchRead.riskRecords", "RISK_IDENTIFICATION_READ_SOURCE_MISSING");
    markUnavailable("reviewTodoRead.commands", "AGENT_TASK_READ_SOURCE_MISSING");
    markUnavailable("riskDashboardRead.riskRecords", "RISK_IDENTIFICATION_READ_SOURCE_MISSING");
    markUnavailable("riskDashboardRead.assessments", "RISK_ASSESSMENT_READ_SOURCE_MISSING");
    markUnavailable("riskDashboardRead.warnings", "WARNING_READ_SOURCE_MISSING");
  } else {
    markUnavailable("searchRead", "SEARCH_DEPENDENCY_MISSING");
    markUnavailable("reviewTodoRead", "SEARCH_DEPENDENCY_MISSING");
    markUnavailable("riskDashboardRead", "SEARCH_DEPENDENCY_MISSING");
  }

  return Object.freeze({
    ports: Object.freeze(ports),
    unavailable: Object.freeze(unavailable),
  });
};
