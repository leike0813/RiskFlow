/**
 * 基础宿主只读端口：只组合 foundation 已经拥有的真实存储与授权，不经过业务图或模型。
 * 返回的 `ports` 可直接展开进 API ports；`unavailable` 记录未装配来源，禁止以空结果替代。
 */
import {
  createEngineeringResultReader,
  createPostgresEngineeringDataCatalogAdapter,
} from "../../../packages/adapters/dist/engineering-data/catalog/index.js";
import { createSeriesObservationsReader } from "../../../packages/adapters/dist/engineering-data/monitoring/index.js";
import { createRegisteredResourceAuthorizerV1 } from "../../../packages/adapters/dist/auth/index.js";
import { createPostgresKnowledgeGovernanceReadAdapter } from "../../../packages/adapters/dist/knowledge-governance/index.js";
import {
  createPostgresReviewAuditRead,
  createPostgresReviewQueueReadAdapter,
} from "../../../packages/adapters/dist/review-audit/index.js";
import { createPostgresRiskRecordTraceReader } from "../../../packages/adapters/dist/identification/candidate-finalization/index.js";
import {
  createPostgresWorkflowAdapter,
  createPostgresWorkflowProjection,
} from "../../../packages/adapters/dist/workflow/index.js";
import { createRiskDashboardReadService } from "../../../packages/core/dist/risk-dashboard/index.js";
import { createSearchReadService } from "../../../packages/core/dist/search-dock/index.js";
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
  let reviewQueueRead;
  let reviewAuditRead;
  if (
    db !== undefined &&
    hasMethods(access, ["verify"]) &&
    hasMethods(artifactStore, ["open"]) &&
    hasMethods(foundation.contextSource, ["resolveReadQuery"]) &&
    hasMethods(foundation.monitoringStore, ["resolveSnapshotQuery"])
  ) {
    // 测点查看的取数与脱敏由监测模块拥有；缺窄读方法时目录按端口未装配失败，不在此处补位。
    const seriesObservations =
      hasMethods(access, ["workspaceVisibility"]) &&
      hasMethods(foundation.monitoringStore, ["readSeriesDefinition", "listSeriesObservations"])
        ? createSeriesObservationsReader({ access, monitoring: foundation.monitoringStore })
        : undefined;
    catalog = createPostgresEngineeringDataCatalogAdapter({
      db,
      access,
      artifactStore,
      ...(seriesObservations === undefined ? {} : { seriesObservations }),
    });
    reviewQueueRead = createPostgresReviewQueueReadAdapter({ db, authorization: access });
    reviewAuditRead = createPostgresReviewAuditRead({ db, authorization: access });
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
      ...(hasMethods(foundation.contextSource, ["resolveReadQuery"]) &&
      hasMethods(foundation.monitoringStore, ["resolveSnapshotQuery"])
        ? {
            engineeringResults: createEngineeringResultReader({
              access,
              resolvers: {
                resolveReadQuery: foundation.contextSource.resolveReadQuery.bind(
                  foundation.contextSource,
                ),
                resolveSnapshotQuery: foundation.monitoringStore.resolveSnapshotQuery.bind(
                  foundation.monitoringStore,
                ),
              },
            }),
          }
        : {}),
    });
    ports.projection = projection.queryProjection;
    if (hasMethods(foundation.runEvents, ["subscribeWithSourceAuthorization"]))
      ports.runEventSubscription = foundation.runEvents;
    else markUnavailable("runEventSubscription", "RUN_EVENT_SOURCE_MISSING");
    ports.projectionResultRead = projection.resultRead;
  } else {
    markUnavailable("projection", "WORKFLOW_PROJECTION_DEPENDENCY_MISSING");
    markUnavailable("projectionResultRead", "WORKFLOW_PROJECTION_DEPENDENCY_MISSING");
  }
  markUnavailable("projectionReportRead", "REPORT_EXPORT_POLICY_SOURCE_MISSING");

  if (catalog !== undefined && hasMethods(access, ["authorizeBusinessAction"])) {
    const authorizeBusinessAction = (input) => access.authorizeBusinessAction(input);
    ports.searchRead = createSearchReadService({
      searchSources: {
        riskRecords: unavailableSearchSource(),
        sourceVersions: catalog,
        warningTasks: unavailableSearchSource(),
        reviewTasks: reviewQueueRead,
        assessmentRecords: unavailableSearchSource(),
      },
      authorizeBusinessAction,
    });
    ports.riskDashboardRead = createRiskDashboardReadService({
      sources: {
        reviews: reviewQueueRead,
        documents: catalog,
        monitoring: catalog,
      },
      // 待办四来源只注入已装配的窄读；其余来源按未注入收口，不以空结果冒充。
      ...(reviewAuditRead === undefined ? {} : { todoSources: { reviews: reviewAuditRead } }),
      authorizeBusinessAction,
    });
    markUnavailable("searchRead.riskRecords", "RISK_IDENTIFICATION_READ_SOURCE_MISSING");
    markUnavailable("riskDashboardRead.riskRecords", "RISK_IDENTIFICATION_READ_SOURCE_MISSING");
    markUnavailable("riskDashboardRead.assessments", "RISK_ASSESSMENT_READ_SOURCE_MISSING");
    markUnavailable("riskDashboardRead.warnings", "WARNING_READ_SOURCE_MISSING");
  } else {
    markUnavailable("searchRead", "SEARCH_DEPENDENCY_MISSING");
    markUnavailable("riskDashboardRead", "SEARCH_DEPENDENCY_MISSING");
  }

  return Object.freeze({
    ports: Object.freeze(ports),
    unavailable: Object.freeze(unavailable),
  });
};
