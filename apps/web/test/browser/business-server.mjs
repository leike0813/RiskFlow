/**
 * C32 demo 浏览器验收的真实服务夹具（D12）：demo 生产构建 + 真实 HTTPS/授权/投影接缝 +
 * 真实 PostgreSQL/C03/C04/C06，不引入开发服务器、Mock 后端或 Mock 浏览器。
 * C33 扩展：注入识别只读（run-list/run-read/record-catalog/record-read）与审计读面，
 * 并播种完成态/等待/可重试失败识别运行、两条标准化风险记录（自动验收 + 人工验收）、
 * 审批提交与 trace-chain/association-graph 投影链边。
 * 治理、检索与识别事实均为合成样本（待甲方复核），经真实迁移表与工件接缝播种。
 */
import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, extname, join, resolve } from "node:path";
import { TextEncoder } from "node:util";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { chromium } from "@playwright/test";

import { createPostgresQualityProjectionAdapter } from "../../../../packages/adapters/dist/quality/index.js";
import { buildApi } from "../../../../apps/api/dist/index.js";
import { KNOWLEDGE_MODELING_ASSESSMENT_BASIS_REQUIRED_ACTIONS } from "@riskflow/contracts/ports";
import {
  bootstrapInitialSystemAdministrator,
  createPostgresLocalIdentityAccess,
  createRegisteredResourceAuthorizerV1,
} from "../../../../packages/adapters/dist/auth/index.js";
import { createContentAddressedArtifactStore } from "../../../../packages/adapters/dist/artifacts/index.js";
import {
  createDeploymentAuthorizedArtifactStoreV1,
  createDeploymentAuthorizationScopeV1,
  createDeploymentIdentificationAuthorizationV1,
  createDeploymentDocumentWorkspaceV1,
  createDeploymentToolObservationReaderV1,
} from "../../../../scripts/deployment/start.mjs";
import { WorkerLifecycleV1 } from "../../../../scripts/deployment/lifecycle.mjs";
import { createDeploymentMaterialsV1 } from "../../../../scripts/deployment/composition/materials.mjs";
import {
  createDeploymentProjectRulesV1,
  createDeploymentRuleFactExtractionV1,
  createDeploymentIdentificationRuleFactsV1,
  createDeploymentIdentificationRuleFactSourcesV1,
} from "../../../../scripts/deployment/composition/project-rules.mjs";
import { createRuleFactReviewAdapterV1 } from "../../../../packages/adapters/dist/project-rules/index.js";
import {
  createEngineeringResultReader,
  createPostgresEngineeringDataCatalogAdapter,
} from "../../../../packages/adapters/dist/engineering-data/catalog/index.js";
import {
  createAssessmentEntryContextReadPort,
  createPostgresEngineeringContextSourceRegistry,
  SourceOriginalReaderV1,
  SourceFileUploadServiceV1,
  SourceProcessingServiceV1,
} from "../../../../packages/adapters/dist/engineering-data/context-source/index.js";
import {
  createPostgresMonitoringStore,
  createSeriesObservationsReader,
} from "../../../../packages/adapters/dist/engineering-data/monitoring/index.js";
import {
  createApprovalFinalizationPortV1,
  createIdentificationSupplementPortV1,
  createPostgresRiskCandidateFinalizationAdapter,
  createPostgresRiskRecordTraceReader,
} from "../../../../packages/adapters/dist/identification/candidate-finalization/index.js";
import {
  PostgresIdentificationContextAdapter,
  PostgresOfficialHybridResultReader,
  createPostgresKnowledgeRetrievalReadAdapter,
} from "../../../../packages/adapters/dist/identification/context/index.js";
import {
  createPostgresIdentificationGraphAdapter,
  identificationGraphReadInvocationIdV1,
} from "../../../../packages/adapters/dist/identification/graph/index.js";
import { createPostgresRiskIdentificationReadAdapter } from "../../../../packages/adapters/dist/identification/read/index.js";
import {
  PostgresKnowledgeGovernanceAdapter,
  governedReleaseResolutionInvocationId,
  createPostgresKnowledgeGovernanceReadAdapter,
  PostgresMaterialPublicationReaderV1,
} from "../../../../packages/adapters/dist/knowledge-governance/index.js";
import { PostgresMaterialStoreV1 } from "../../../../packages/adapters/dist/materials/index.js";
import {
  IDENTIFICATION_KNOWLEDGE_CANDIDATE_PURPOSE_V1,
  PostgresIdentificationKnowledgeAdapter,
  PostgresIdentificationPreparationKnowledgeReader,
  PostgresIdentificationKnowledgeReleasePolicy,
} from "../../../../packages/adapters/dist/identification-knowledge/index.js";
import { createPostgresAssessmentConfigurationAdapter } from "../../../../packages/adapters/dist/assessment-config/index.js";
import { createPostgresScoringRulesAdapter } from "../../../../packages/adapters/dist/scoring-rules/index.js";
import { createAssessmentGraphComposition } from "../../../../apps/worker/dist/assessment/index.js";
import { createIdentificationGraphComposition } from "../../../../apps/worker/dist/identification/graph/index.js";
import { createRiskFlowGraphComposition } from "../../../../apps/worker/dist/risk-flow/index.js";
import { createPostgresDataCleaningComposition } from "../../../../apps/worker/dist/engineering-data/cleaning/index.js";
import { createAgentRuntimeRunner } from "../../../../apps/worker/dist/agent-runtime/index.js";
import {
  createStructuredDocumentConversionAdapter,
  DEFAULT_DOCUMENT_CONVERSION_RESOURCE_POLICY_V1,
} from "../../../../packages/adapters/dist/engineering-data/document-conversion/index.js";
import { SourceIngestionPolicyV1Schema } from "../../../../packages/core/dist/engineering-data/source-ingestion/index.js";
import { AgentHarnessPolicyV1Schema } from "../../../../packages/core/dist/agent-runtime/index.js";
import { createPostgresEngineeringWorkspaceAdapter } from "../../../../packages/adapters/dist/engineering-data/workspace/index.js";
import {
  bootstrapPostgresFoundation,
  createPostgresOutbox,
  createPostgresTransactionUnit,
  createPostgresWorkflowGovernance,
  runPostgresMigrations,
  setupPostgresCheckpointer,
} from "../../../../packages/adapters/dist/postgres/index.js";
import { workflowPackageDescriptorsV1 } from "../../../worker/dist/index.js";
import { createPostgresRuntime } from "../../../../packages/adapters/dist/postgres/pool.js";
import { PostgresRetrievalAdapter } from "../../../../packages/adapters/dist/retrieval/index.js";
import { createPostgresRiskAssessmentEngine } from "../../../../packages/adapters/dist/risk-assessment/engine/index.js";
import { createPostgresStandardizedRiskInputFactsReader } from "../../../../packages/adapters/dist/identification/read/index.js";
import { createPostgresExternalRiskInputFactsReader } from "../../../../packages/adapters/dist/engineering-data/context-source/index.js";
import {
  AgentAssessmentScoringContextV1Schema,
  AssessmentScoringCandidateV1Schema,
  createRiskInputFactsReader,
} from "../../../../packages/core/dist/risk-assessment/engine/index.js";
import {
  CALIBRATION_VALIDATION_POLICY,
  DEMO_FORECAST_POLICIES,
  DEMO_RUNTIME_POLICY_REFS,
  DEMO_RISK_FLOW_CONFIG,
  createRecommendationPolicies,
  createResponseAgentPolicy,
  createScoringRulesPolicy,
  createRiskFlowRetryPolicyReader,
  createRiskAssessmentRuntimePolicies,
  createWarningRuntimePolicies,
  createAssessmentPolicyCatalog,
  makeDemoAssessmentConfigurationDocuments,
  DEMO_CONFIGURATION_SET_REF,
  POSSIBILITY_DEMO_INDICATOR_ID,
  SETTLEMENT_SLOPE_DEMO_INDICATOR_ID,
  DEMO_CONFIGURATION_INDICATOR_IDS,
  DEMO_MEASURE_IDS,
  DEMO_CALIBRATION_EVIDENCE,
  DEMO_CALIBRATION_OPERATIONS,
  DEMO_MODEL_DEPLOYMENTS,
  DEMO_REPORT_EXPORT_POLICY,
} from "./deploymentPolicies.mjs";
import {
  PostgresWarningAssessmentContextReader,
  createPostgresWarningLifecycleAdapter,
} from "../../../../packages/adapters/dist/warning/index.js";
import {
  PostgresRecommendationContextReader,
  createPostgresRecommendationAdapter,
} from "../../../../packages/adapters/dist/recommendation/index.js";
import { PostgresAgentTaskAdapter } from "../../../../packages/adapters/dist/agent-runtime/index.js";
import { AgentTaskDefinitionRegistry } from "../../../../packages/core/dist/agent-runtime/runtime.js";
import {
  AgentCandidateVersionV1Schema,
  AgentValidationResultV1Schema,
  emptyAgentBudgetUsage,
} from "../../../../packages/core/dist/agent-runtime/schema.js";
import {
  createResponseRecommendationTaskDefinition,
  ResponseRecommendationIncrementV1Schema,
} from "../../../../packages/core/dist/recommendation/index.js";
import {
  CalibrationCandidateV1Schema,
  createCalibrationSuggestionTaskDefinition,
} from "../../../../packages/core/dist/calibration/index.js";
import {
  buildCompletedAgentTaskResult,
  makeAgentError,
} from "../../../../packages/core/dist/agent-runtime/runtime.js";
import { createScoringRuleAuthoringTaskDefinition } from "../../../../packages/core/dist/scoring-rules/index.js";
import { IdentificationKnowledgeValidationPolicyV1Schema } from "../../../../packages/core/dist/identification-knowledge/schema.js";
import {
  KnowledgeGovernanceCommandV1Schema,
  StartAgentTaskCommandV1Schema,
} from "../../../../packages/contracts/dist/ports/index.js";
import { AgentCommandProposalV1Schema } from "../../../../packages/core/dist/agent-runtime/index.js";
import { ArtifactRefV1Schema } from "../../../../packages/core/dist/artifacts/index.js";
import {
  createEffectForecastModelReaderV1,
  createPostgresResponseLifecycleAdapter,
  createPostgresResponseLifecycleContextReader,
  createProductionEffectForecastExecutorsV1,
} from "../../../../packages/adapters/dist/response-lifecycle/index.js";
import { EFFECT_FORECAST_MODEL_PURPOSE_CODE_V1 } from "../../../../packages/core/dist/response-lifecycle/index.js";
import { createPostgresCalibrationAdapter } from "../../../../packages/adapters/dist/calibration/index.js";
import { createPostgresHumanDecisionFeedbackAdapter } from "../../../../packages/adapters/dist/human-decision-feedback/index.js";
import {
  createPostgresApprovalAdapter,
  createPostgresReviewAuditAdapter,
  createPostgresReviewAuditRead,
  createPostgresReviewQueueReadAdapter,
} from "../../../../packages/adapters/dist/review-audit/index.js";
import {
  createPostgresReportExport,
  createPostgresWorkflowAdapter,
  createPostgresWorkflowProjection,
} from "../../../../packages/adapters/dist/workflow/index.js";
import { parseLlamaCppDeploymentConfig } from "../../../../packages/adapters/dist/model/index.js";
import {
  collectSystemOperationsHealth,
  SYSTEM_OPERATIONS_REASON_CODES_V1,
} from "../../../../apps/api/dist/index.js";
import { ArtifactPutCommandV1Schema } from "../../../../packages/core/dist/artifacts/index.js";
import { isAuthorizationSubset } from "../../../../packages/core/dist/access/index.js";
import {
  AcceptanceRouteSetV1Schema,
  RISK_CANDIDATE_FINALIZATION_PURPOSE_CODES_V1,
  RiskCandidateFinalizationResultRowV1Schema,
  RiskCandidateFinalizationService,
  StandardizedRiskRecordWriteV1Schema,
} from "../../../../packages/core/dist/identification/candidate-finalization/index.js";
import {
  IdentificationGraphArtifactBodyV1Schema,
  IdentificationGraphResultRowV1Schema,
  IdentificationGraphRunStateV1Schema,
} from "../../../../packages/core/dist/identification/graph/index.js";
import {
  authorizationScopeDigest,
  RetrievalVisibleMembersV2Schema,
} from "../../../../packages/core/dist/retrieval/index.js";
import {
  WorkflowGraphArtifactBodyV1Schema,
  WorkflowGraphResultRowV1Schema,
} from "../../../../packages/core/dist/workflow/index.js";
import { createRiskDashboardReadService } from "../../../../packages/core/dist/risk-dashboard/index.js";
import { createSearchReadService } from "../../../../packages/core/dist/search-dock/index.js";
import { StandardizedRiskRecordEnvelopeSchema } from "../../../../packages/contracts/dist/records/index.js";
import {
  IdentificationInputSnapshotV1Schema,
  IdentificationInputSnapshotV2Schema,
} from "../../../../packages/contracts/dist/workflows/index.js";

import { warningResponseFor } from "../../../../scripts/deployment/composition/api-ports.mjs";
import { startLoopbackTlsTermination } from "./server.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPOSITORY_ROOT = resolve(HERE, "../../../..");
const WEB_DIST = resolve(REPOSITORY_ROOT, "apps/web/dist");
const MIGRATION_ROOT = resolve(REPOSITORY_ROOT, "packages/adapters/dist/postgres/migrations");
const POSTGRES_IMAGE =
  "postgres:18.6-bookworm@sha256:1c59e2c3c818eaa0f0628f695b36e7c9e362d6b219b36a54a32df645cbd7e1af";
const ROOT_PASSWORD = "riskflow-root-password";
const ROLE_PASSWORD = "riskflow-role-password";
const HMAC_KEY = Buffer.alloc(32, 7);
const KEY_VERSION = "key-v1";
const ADMIN_PASSWORD = "Riskflow-Admin-2030!";
const ADMIN_PASSWORD_CHANGED = "Riskflow-Admin-2030-Changed!";
const OPERATOR_LOGIN = "demo-operator";
const VIEWER_LOGIN = "demo-viewer";
const RESPONDER_LOGIN = "demo-responder";
const RESTRICTED_LOGIN = "demo-restricted";
/** 只读验收账号的成员标识：撤权场景按同一成员改状态，不另建账号。 */
const VIEWER_MEMBERSHIP_ID = "demo-browser-viewer-membership";
const ACCOUNT_PASSWORD = "Riskflow-Demo-2030!";
const ACCOUNT_PASSWORD_CHANGED = "Riskflow-Demo-2030-Changed!";
const RESTRICTED_PASSWORD_CHANGED = "Riskflow-Demo-Restricted-Changed!";
const PROJECT_ID = "demo-c32-project";
const NOW = "2030-06-02T00:00:00.000Z";

const sha = (seed) => createHash("sha256").update(seed).digest("hex");

// 容器停止时 PostgreSQL 会主动断开仍打开的连接，pg 池以未监听的 'error' 事件抛出
// 57P01；这只是 teardown 噪声，不应压垮测试 worker。非 teardown 错误照常失败。
let tearingDown = false;
process.on("uncaughtException", (error) => {
  const code = /** @type {{ code?: string }} */ (error)?.code;
  const message = error instanceof Error ? error.message : String(error);
  if (tearingDown && (code === "57P01" || message.includes("terminating connection"))) return;
  console.error(error);
  process.exit(1);
});

const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".wasm": "application/wasm",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".png": "image/png",
  ".woff2": "font/woff2",
};

/**
 * C28 读取人工反馈文档时校验的用途码。
 *
 * 该常量目前只定义在 `postgres-response-lifecycle-adapter.ts` 内部、未从包导出；
 * 装配侧必须与读侧逐字一致，否则 C28 会在记录反馈时以工件用途码不符关闭失败。
 */
const FEEDBACK_ARTIFACT_PURPOSE_CODE_V1 = "warning-response.feedback-artifact";

const kindRef = (kind, entityId, versionId = "1") => ({
  kind,
  reference: { entityId, versionId },
});
const versionRef = (entityId, versionId = "1") => ({ entityId, versionId });

/**
 * 合成资料整理模型网关（浏览器验收专用，待甲方复核）。
 *
 * 它只按真实 C08 runner 喂进来的已读观察作答：先用只读目录/表格工具读真实行列，
 * 再提交带定位的整理方案，方案里的行列与基准位置全部来自读到的单元格。
 * 部署、版本与原始响应引用都带 synthetic 前缀，与真实 MiniMax 证据明确区分；
 * 任务的收口仍由真实 C08 runner、真实 source-ingestion 组合与确定性执行器完成。
 */
const SYNTHETIC_SOURCE_INGESTION_MODEL = "synthetic-source-ingestion-model";
const SOURCE_INGESTION_COLUMN_SEMANTICS = Object.freeze({
  sample_key: "sample-key",
  point_id: "point-id",
  sampled_at: "observed-at",
  value: "value",
  unit: "unit",
  available_at: "available-at",
  quality: "quality",
  测点: "point-id",
  "采集时间（北京时间）": "observed-at",
  累计沉降量: "value",
});

/** 已读表格视图：表头文本、单元格位置与行列范围都来自真实解析结果。 */
const readSourceIngestionTable = (observation) => {
  observation = {
    ...observation,
    cells: observation.cells.map((cell) =>
      Array.isArray(cell) ? { row: cell[0], column: cell[1], text: cell[2] } : cell,
    ),
  };
  const table = observation.tables[0];
  if (table === undefined) return undefined;
  const headerByColumn = new Map();
  for (const cell of observation.cells) {
    if (cell.row === 1) headerByColumn.set(cell.column, cell.text.trim());
  }
  const columnByHeader = new Map();
  for (const [column, text] of headerByColumn) columnByHeader.set(text, column);
  const cellAt = (row, column) =>
    observation.cells.find((cell) => cell.row === row && cell.column === column)?.text.trim();
  const rowByValue = (column, value) => {
    for (let row = 2; row <= table.rowCount; row += 1)
      if (cellAt(row, column) === value) return row;
    return undefined;
  };
  return {
    tableId: table.tableId,
    rowCount: table.rowCount,
    columnCount: table.columnCount,
    headerByColumn,
    columnByHeader,
    cellAt,
    rowByValue,
  };
};

/** 按真实读到的表格生成整理方案：观测表负责列语义，基准表负责基准位置。 */
const buildSyntheticIngestionPlan = (sources, observations) => {
  const views = sources.map((source) => {
    const slice = observations.find(
      (entry) =>
        entry.kind === "read-source-ingestion-slice" && entry.sourceKey === source.sourceKey,
    );
    if (slice === undefined)
      throw new Error(`合成资料整理网关没有读到来源 ${source.sourceKey} 的表格`);
    return { source, view: readSourceIngestionTable(slice.observation) };
  });
  const readings = views.find(({ view }) =>
    [...(view?.columnByHeader.keys() ?? [])].some(
      (header) => SOURCE_INGESTION_COLUMN_SEMANTICS[header] === "value",
    ),
  );
  const baseline = views.find((entry) => entry.view?.columnByHeader.has("baseline") === true);
  const baselines = [];
  const baselinePoints = new Set();
  if (readings !== undefined && baseline !== undefined) {
    const readingsPointColumn = readings.view.columnByHeader.get("point_id");
    const baselinePointColumn = baseline.view.columnByHeader.get("point_id");
    const baselineValueColumn = baseline.view.columnByHeader.get("baseline");
    const baselineUnitColumn = baseline.view.columnByHeader.get("unit");
    for (let row = 2; row <= readings.view.rowCount; row += 1) {
      const pointId = readings.view.cellAt(row, readingsPointColumn);
      if (pointId === undefined || pointId === "") continue;
      // 同一测点只有一条基准方案：多行观测共用同一初始观测基准。
      if (baselinePoints.has(pointId)) continue;
      const baselineRow = baseline.view.rowByValue(baselinePointColumn, pointId);
      if (baselineRow === undefined) continue;
      baselinePoints.add(pointId);
      baselines.push({
        pointId,
        method: "single",
        values: [
          {
            kind: "cell",
            sourceKey: baseline.source.sourceKey,
            tableId: baseline.view.tableId,
            row: baselineRow,
            column: baselineValueColumn,
          },
        ],
        unitSource: {
          kind: "cell",
          sourceKey: baseline.source.sourceKey,
          tableId: baseline.view.tableId,
          row: baselineRow,
          column: baselineUnitColumn,
        },
        direction: "baseline-minus-reading",
      });
    }
  }
  return {
    schemaVersion: "1",
    documents: views.map((entry) => ({
      sourceKey: entry.source.sourceKey,
      // 固定分类：带观测值列的是监测原始记录，带基准列的是初始观测，其余按技术文件归类。
      documentType:
        entry === readings
          ? "monitoring-observations"
          : entry === baseline
            ? "monitoring-baseline"
            : "technical-reference",
      evidence: [],
    })),
    tables:
      readings === undefined
        ? []
        : [
            {
              sourceKey: readings.source.sourceKey,
              tableId: readings.view.tableId,
              headerRows: [1],
              dataRows: { start: 2, end: readings.view.rowCount },
              layout: "long",
              ...(readings.view.columnByHeader.has("采集时间（北京时间）") && {
                timezone: "+08:00",
              }),
              columns: [...readings.view.headerByColumn.entries()].map(([column, text]) => ({
                column,
                semantic: SOURCE_INGESTION_COLUMN_SEMANTICS[text] ?? "ignore",
              })),
              baselines,
            },
          ],
    issues: [],
    corrections: [],
  };
};

/** 合成网关的一次模型回合：先读目录，再读表格页，最后提交带定位的方案。 */
const nextSyntheticIngestionAction = (sources, observations) => {
  const cataloged = new Set(
    observations
      .filter((entry) => entry.kind === "read-source-ingestion-catalog")
      .map((entry) => entry.sourceKey),
  );
  for (const source of sources) {
    if (!cataloged.has(source.sourceKey))
      return { kind: "read-source-ingestion-catalog", sourceKey: source.sourceKey };
  }
  const sliced = new Set(
    observations
      .filter((entry) => entry.kind === "read-source-ingestion-slice")
      .map((entry) => entry.sourceKey),
  );
  for (const source of sources) {
    if (sliced.has(source.sourceKey)) continue;
    const catalog = observations.find(
      (entry) =>
        entry.kind === "read-source-ingestion-catalog" && entry.sourceKey === source.sourceKey,
    );
    const tableId = catalog?.observation.tables[0]?.tableId;
    if (catalog === undefined)
      throw new Error(`合成资料整理网关没有读到来源 ${source.sourceKey} 的目录`);
    // 没有表格的资料只读正文块：同样是一次受权观察，方案里不生成表格方案。
    return {
      kind: "read-source-ingestion-slice",
      sourceKey: source.sourceKey,
      ...(tableId === undefined ? {} : { tableId }),
    };
  }
  return {
    kind: "submit-ingestion-plan",
    plan: buildSyntheticIngestionPlan(sources, observations),
  };
};

const createSyntheticSourceIngestionGateway = () => ({
  async completeStructured(request, outputSchema) {
    const payload = request.messages
      .map((message) => {
        try {
          return JSON.parse(message.content);
        } catch {
          return undefined;
        }
      })
      .filter((value) => value !== undefined && Array.isArray(value.sources))
      .at(-1);
    if (payload === undefined) throw new Error("合成资料整理网关没有收到冻结来源清单");
    const value = outputSchema.parse(
      nextSyntheticIngestionAction(payload.sources ?? [], payload.completedObservations ?? []),
    );
    return {
      schemaVersion: "1",
      invocationId: request.invocationId,
      modelDeploymentRef: request.modelDeploymentRef,
      serverBuildRef: versionRef("synthetic-source-ingestion-build"),
      modelVersionRef: versionRef("synthetic-source-ingestion-model-version"),
      usage: { available: true, inputTokens: 1, outputTokens: 1, totalTokens: 2 },
      rawResponseRef: {
        kind: "diagnostic-artifact",
        reference: versionRef(`synthetic-source-ingestion-raw-${request.invocationId}`),
      },
      promptTemplateRef: request.promptTemplateRef,
      outputSchemaRef: request.outputSchemaRef,
      value,
      finishReason: "stop",
    };
  },
  async embed() {
    throw new Error("合成资料整理网关不提供 embedding");
  },
  async streamConversation() {
    throw new Error("合成资料整理网关不提供会话流");
  },
});

/** 证据引用：A 为工程内共享资料，B 为仅系统管理员可见的受限资料（脱敏两态演示）。 */
const evidenceFor = (sourceVersionRef, sourceSegmentId) => ({
  locator: { sourceSegmentId },
  sourceVersion: sourceVersionRef.reference,
});

/**
 * C17 校验策略（合成配置、待甲方复核）。
 *
 * 浏览器 host 的规范库/案例库经正式 C17 提交链落库，C17 必须拿到组合根注入的完整策略
 * 才能校验条目；允许值取本演示工程实际使用的方法与层级，不另造业务规则。
 */
const DEMO_IDENTIFICATION_VALIDATION_POLICY = IdentificationKnowledgeValidationPolicyV1Schema.parse(
  {
    schemaVersion: "1",
    policyRef: versionRef("demo-identification-validation-policy"),
    criticalProcessKinds: ["扩径准备", "缩径转换"],
    coverage: [
      { processKind: "扩径准备", minimumMechanisms: 1, minimumEvidence: 1 },
      { processKind: "缩径转换", minimumMechanisms: 1, minimumEvidence: 1 },
    ],
    allowedStandardLevels: ["national", "industry"],
    allowedCaseConstructionMethods: ["variable-diameter-shield"],
    maxEntriesPerPackage: 64,
    tools: {
      segmentSliceToolRef: versionRef("demo-segment-slice-tool"),
      baselineKnowledgeToolRef: versionRef("demo-baseline-knowledge-tool"),
    },
    agent: {
      definitionRef: versionRef("demo-knowledge-authoring-definition"),
      modelDeploymentRef: versionRef("demo-model-deployment"),
      promptTemplateRef: versionRef("demo-prompt-template"),
      toolPolicyRef: versionRef("demo-tool-policy"),
      budgetPolicyRef: versionRef("demo-budget-policy"),
      incrementSchemaRef: versionRef("demo-increment-schema"),
      validationPolicyRef: versionRef("demo-identification-validation-policy"),
      budgetPolicy: {
        schemaVersion: "1",
        policyRef: versionRef("demo-budget-policy"),
        modelDeploymentRef: versionRef("demo-model-deployment"),
        promptTemplateRef: versionRef("demo-prompt-template"),
        toolPolicyRef: versionRef("demo-tool-policy"),
        maxModelInvocations: 4,
        maxToolInvocations: 4,
        maxContextTokens: 4096,
        maxOutputTokens: 1024,
        maxInputBytes: 65_536,
        maxOutputBytes: 65_536,
        maxCandidates: 2,
        maxObjects: 64,
        maxSupplementarySearches: 0,
        maxCorrections: 1,
        maxTransientRetries: 0,
        maxConcurrentActions: 1,
        maxWallClockMs: 60_000,
      },
    },
  },
);

/**
 * 本装配真实注册进各 C08 注册表的任务定义（合成样本、待甲方复核）。
 *
 * 三个 C08 组合根各自持有一个注册表，运维面的模型版本读要跨表列任务类型，因此这里
 * 收集的是同一批定义对象本身——不是另抄一份元数据。少登记的定义就少列一行，不会补。
 */
const registeredAgentTaskDefinitions = [];

export function unitParams(server) {
  const key = ({ reference }) => `${reference.entityId}@${reference.versionId}`;
  return {
    project: server.projectId,
    scopeRef: key(server.unit.businessSpatialScopeRef),
    processRef: key(server.unit.engineeringProcessRef),
  };
}

/**
 * 启动真实服务：PostgreSQL + 生产迁移 + C04/C03/C06 组合 + C32 四条只读端口 + demo 生产构建。
 * 环境不可用时抛错，调用方必须让验收失败而不是跳过。
 */
export const startBusinessBrowserServer = async ({
  accessNow = () => new Date(),
  riskLevelOnly = false,
  dashboardAcceptance = false,
  // 只在需要 >50 行分页证据的页面用例里播种，默认启动不承担 51×2 条登记成本。
  paginationAcceptance = false,
  mechanismHistoryAcceptance = false,
  tracePaginationAcceptance = false,
  // CH-9：搜索／待办的续页与「待确认命令」需要额外真实登记行，默认启动不承担这份成本。
  searchDockAcceptance = false,
  // 范围切换验收需要两个不同的评估单元；默认启动只登记一个区段业务修订。
  secondUnitAcceptance = false,
  pageMigration = false,
} = {}) => {
  if (!existsSync(WEB_DIST)) throw new Error(`apps/web production build is missing: ${WEB_DIST}`);
  if (!existsSync(MIGRATION_ROOT)) {
    throw new Error(`migration root is missing: ${MIGRATION_ROOT}`);
  }
  if (!existsSync(chromium.executablePath())) {
    throw new Error(`Chromium executable is missing: ${chromium.executablePath()}`);
  }

  const container = await new PostgreSqlContainer(POSTGRES_IMAGE)
    .withDatabase("riskflow")
    .withUsername("postgres")
    .withPassword(ROOT_PASSWORD)
    .start();
  const rootDirectory = await mkdtemp(join(tmpdir(), "riskflow-c32-browser-"));
  const base = {
    host: container.getHost(),
    port: container.getPort(),
    database: container.getDatabase(),
    max: 8,
    connectionTimeoutMillis: 10_000,
  };
  const admin = { ...base, user: "postgres", password: ROOT_PASSWORD };
  const roleConfig = (user) => ({ ...base, user, password: ROLE_PASSWORD });
  const loginRoles = [
    ["riskflow_migrator_login", ["riskflow_migrator"]],
    ["riskflow_app_login", ["riskflow_app"]],
    ["riskflow_outbox_worker_login", ["riskflow_app", "riskflow_outbox_worker"]],
    ["riskflow_checkpointer_login", ["riskflow_checkpointer"]],
  ];
  const closeables = [];

  try {
    await bootstrapPostgresFoundation(admin);
    const adminRuntime = createPostgresRuntime(admin);
    closeables.push(() => adminRuntime.close());
    // pg 池在空闲连接被服务端断开时以未监听的 'error' 事件抛出（teardown 噪声）。
    // 无法触达各适配器内部池，经共享原型在首次 query 时挂空监听；真实查询错误仍按 Promise  rejection 传播。
    const poolPrototype = Object.getPrototypeOf(adminRuntime.pool);
    if (poolPrototype.__riskflowHarnessPatched !== true) {
      const originalQuery = poolPrototype.query;
      poolPrototype.query = function (...args) {
        if (this.listenerCount("error") === 0) this.on("error", () => undefined);
        return originalQuery.apply(this, args);
      };
      poolPrototype.__riskflowHarnessPatched = true;
    }
    for (const [role, groups] of loginRoles) {
      await adminRuntime.pool.query(
        `CREATE ROLE ${role} LOGIN PASSWORD '${ROLE_PASSWORD}' IN ROLE ${groups.join(", ")}`,
      );
    }
    const migrator = roleConfig("riskflow_migrator_login");
    await runPostgresMigrations({ connection: migrator, migrationRoot: MIGRATION_ROOT });

    const appRuntime = createPostgresRuntime(roleConfig("riskflow_app_login"), "riskflow_app");
    closeables.push(() => appRuntime.close());
    const transactionUnit = createPostgresTransactionUnit(roleConfig("riskflow_app_login"));
    closeables.push(() => transactionUnit.close());
    const artifactStore = await createContentAddressedArtifactStore({
      ...roleConfig("riskflow_app_login"),
      rootDirectory,
      policy: {
        schemaVersion: "1",
        policyRef: versionRef("demo-browser-artifact-policy"),
        maxArtifactBytes: 64 * 1024 * 1024,
        maxConcurrentWrites: 4,
        maxConcurrentReads: 4,
        stagingMaxBytes: 96 * 1024 * 1024,
        orphanGracePeriodMs: 10_000,
        registrationTimeoutMs: 1_000,
        maintenanceBatchSize: 100,
      },
    });
    closeables.push(() => artifactStore.close());

    await bootstrapInitialSystemAdministrator({
      connection: migrator,
      loginName: "admin001",
      displayName: "Initial administrator",
      password: ADMIN_PASSWORD,
    });
    const access = createPostgresLocalIdentityAccess({
      ...roleConfig("riskflow_app_login"),
      now: accessNow,
      hmacKey: HMAC_KEY,
      keyVersion: KEY_VERSION,
      projectNameReader: (projectIds) => registry.readProjectNames(projectIds),
      registeredTaskReader: (taskRef) => cleaning.agentTaskAdapter.getTask(taskRef),
      materialAccessTargetReader: (ids, refs) =>
        new PostgresMaterialStoreV1(appRuntime.db).readAccessTargets(
          ids,
          refs,
          new PostgresMaterialPublicationReaderV1(appRuntime.db),
          artifactStore.readManifest,
        ),
    });
    closeables.push(() => access.close());
    const adminLogin = await access.login({
      kind: "login",
      loginAttemptId: "demo-browser-admin-login",
      loginName: "admin001",
      password: ADMIN_PASSWORD,
    });
    const adminSession = await access.changePassword({
      kind: "change-password",
      sessionToken: adminLogin.sessionToken,
      newPassword: ADMIN_PASSWORD_CHANGED,
    });
    const administratorContextRef = adminSession.systemAdministrationContextRef;
    const createAccount = async (loginName, displayName, commandId) =>
      access.administerIdentity({
        kind: "create-account",
        commandId,
        idempotencyKey: commandId,
        expectedVersion: "none",
        authorizationContextRef: administratorContextRef,
        loginName,
        displayName,
        password: ACCOUNT_PASSWORD,
      });
    const operator = await createAccount(
      OPERATOR_LOGIN,
      "工程经理（验收）",
      "demo-browser-create-operator",
    );
    const viewer = await createAccount(
      VIEWER_LOGIN,
      "业务查看（验收）",
      "demo-browser-create-viewer",
    );
    const responder = await createAccount(
      RESPONDER_LOGIN,
      "现场处置（验收）",
      "demo-browser-create-responder",
    );
    // 受限会话验收账号：建立后从不在服务端改密，每次登录都由真实 C06 发放
    // mustChangePassword=true 的会话，只能先在浏览器里走完改密。
    const restricted = await createAccount(
      RESTRICTED_LOGIN,
      "首次登录改密（验收）",
      "demo-browser-create-restricted",
    );
    await access.administerProject({
      kind: "open-project",
      projectId: PROJECT_ID,
      commandId: "demo-browser-open-project",
      idempotencyKey: "demo-browser-open-project",
      expectedVersion: "none",
      authorizationContextRef: administratorContextRef,
      initialRiskManagerAccountId: operator.resultRef.entityId,
      includeAdministrator: true,
    });
    /**
     * 主体 → 真实会话令牌。C35 报告导出的配对结果读上下文必须由组合根按请求主体重新向 C06
     * 申请（C06 不允许把 `projection.export` 上下文在模块内收窄），因此装配根得知道每个
     * 已登录主体的真实会话；未在此登记的主体就没有导出能力，而不是借用别人的会话。
     */
    const sessionTokensByAccountId = new Map();
    const loginAs = async (loginName, attemptId) => {
      const initial = await access.login({
        kind: "login",
        loginAttemptId: attemptId,
        loginName,
        password: ACCOUNT_PASSWORD,
      });
      const changed = await access.changePassword({
        kind: "change-password",
        sessionToken: initial.sessionToken,
        newPassword: ACCOUNT_PASSWORD_CHANGED,
      });
      // 通知策略需要精确账户主体；登录结果携带 accountRef，改密结果只带新令牌。
      const session = {
        ...changed,
        accountRef: initial.accountRef,
        sessionToken: changed.sessionToken,
      };
      sessionTokensByAccountId.set(session.accountRef.entityId, session.sessionToken);
      return session;
    };
    const operatorSession = await loginAs(OPERATOR_LOGIN, "demo-browser-operator-login");
    const viewerSession = await loginAs(VIEWER_LOGIN, "demo-browser-viewer-login");
    const responderSession = await loginAs(RESPONDER_LOGIN, "demo-browser-responder-login");

    const authorize = async (sessionToken, invocationId, branch, sourceVersionRefs = []) =>
      (
        await access.authorize({
          invocation: { kind: "human-session", sessionToken },
          invocationId,
          projectId: PROJECT_ID,
          branch,
          requestedSpatialScopeRefs: [],
          requestedSourceVersionRefs: [...sourceVersionRefs],
        })
      ).context;
    const operatorAuth = (invocationId, branch, sourceVersionRefs = []) =>
      authorize(operatorSession.sessionToken, invocationId, branch, sourceVersionRefs);
    /** 运维健康窄探针的授权身份。 */
    const probeAuth = (invocationId, branch, sourceVersionRefs = []) =>
      authorize(operatorSession.sessionToken, invocationId, branch, sourceVersionRefs);

    const putJson = async (artifactId, purposeCode, value, authorization, requiredAction) => {
      const result = await artifactStore.put(
        ArtifactPutCommandV1Schema.parse({
          schemaVersion: "1",
          commandId: `${artifactId}:put`,
          idempotencyKey: `${artifactId}:put`,
          projectId: PROJECT_ID,
          actorId: authorization.actorId,
          issuedAt: NOW,
          authorization,
          requiredAction: requiredAction,
          artifactId,
          artifactKind: "content",
          purposeCode,
          mediaType: "application/json",
          parentArtifactRefs: [],
          evidenceReferences: [],
          additionalSpatialScopeRefs: [],
          additionalSourceAccessGrantRefs: [],
        }),
        (async function* () {
          yield new TextEncoder().encode(JSON.stringify(value, null, 2));
        })(),
      );
      return result.artifactRef;
    };
    /**
     * 按原始字节放工件：结构化文档转换（C12）要读真实正文，不能拿 JSON 顶替。
     * 与 `putJson` 共用同一套访问快照字段，只让正文与媒体类型由调用方给定。
     */
    const putBody = async (
      artifactId,
      purposeCode,
      bytes,
      mediaType,
      authorization,
      requiredAction,
    ) => {
      const result = await artifactStore.put(
        ArtifactPutCommandV1Schema.parse({
          schemaVersion: "1",
          commandId: `${artifactId}:put`,
          idempotencyKey: `${artifactId}:put`,
          projectId: PROJECT_ID,
          actorId: authorization.actorId,
          issuedAt: NOW,
          authorization,
          requiredAction: requiredAction,
          artifactId,
          artifactKind: "content",
          purposeCode,
          mediaType,
          parentArtifactRefs: [],
          evidenceReferences: [],
          additionalSpatialScopeRefs: [],
          additionalSourceAccessGrantRefs: [],
        }),
        (async function* () {
          yield bytes;
        })(),
      );
      return result.artifactRef;
    };

    // ---- 工程上下文与空间区段（C13 公开接缝） ----
    const monitoringStore = createPostgresMonitoringStore({
      db: appRuntime.db,
      transactionUnit,
      access,
      artifactStore,
      artifactReferenceGuard: artifactStore.referenceGuard,
    });

    // ---- C15 数据清洗与 C12 结构化文档转换（IP-12：C19 编制的上游来源）----
    //
    // C19 编制硬依赖一条已收口的 C08 清洗任务（`scoring-rule-source-unavailable`），
    // 而清洗又硬依赖资料先经 C12 转换。两者都装配产品侧组合根：冻结、解析、任务创建、
    // 增量校验与收口全部走生产代码，本装配只给部署策略数据与受信调用来源。
    // 策略是部署数据而非行为，按已验证形态给定（合成样本、待甲方复核）。
    const conversionPolicyRef = versionRef("demo-c12-conversion-policy", "1");
    const conversionQualityPolicyRef = versionRef("demo-c12-quality-policy", "1");
    const conversionDeploymentRef = versionRef("demo-c12-converter-deployment", "1");
    const cleaningPolicyRef = versionRef("demo-c15-data-processing-policy", "1");
    const cleaningBudgetPolicyRef = versionRef("demo-c15-budget-policy", "1");
    const cleaningPolicy = {
      schemaVersion: "1",
      policyRef: cleaningPolicyRef,
      // 三个允许列表必须与 C12 转换命令逐字对齐，否则清洗取不到转换记录。
      allowedConversionPolicyRefs: [conversionPolicyRef],
      allowedQualityPolicyRefs: [conversionQualityPolicyRef],
      allowedConverterDeploymentRefs: [conversionDeploymentRef],
      allowedExclusionReasonCodes: ["demo-c15-manual-exclusion"],
      protectedSegmentKinds: [],
      // 内置 CSV 解析器产出 table/record/cell/paragraph 段；必含种类取 table。
      requiredSegmentKinds: ["table"],
      protectedMonitoringSelectionReasons: ["latest-valid", "correction"],
      minimumRetainedSegmentRatio: 0.5,
      minimumRetainedSampleRatio: 0.5,
      minimumDocumentCoverageRatio: 0.5,
      tools: {
        documentSegmentToolRef: versionRef("demo-c15-document-segment-tool", "1"),
        monitoringSnapshotToolRef: versionRef("demo-c15-monitoring-snapshot-tool", "1"),
        maxSegmentsPerRead: 8,
        maxMonitoringItemsPerRead: 8,
      },
      agent: {
        definitionRef: versionRef("demo-c15-cleaning-definition", "1"),
        modelDeploymentRef: versionRef("demo-c15-cleaning-model", "1"),
        promptTemplateRef: versionRef("demo-c15-cleaning-prompt", "1"),
        toolPolicyRef: versionRef("demo-c15-cleaning-tools", "1"),
        budgetPolicyRef: cleaningBudgetPolicyRef,
        incrementSchemaRef: versionRef("demo-c15-cleaning-increment", "1"),
        validationPolicyRef: versionRef("demo-c15-cleaning-validation", "1"),
        budgetPolicy: {
          schemaVersion: "1",
          policyRef: cleaningBudgetPolicyRef,
          modelDeploymentRef: versionRef("demo-c15-cleaning-model", "1"),
          promptTemplateRef: versionRef("demo-c15-cleaning-prompt", "1"),
          toolPolicyRef: versionRef("demo-c15-cleaning-tools", "1"),
          maxModelInvocations: 4,
          maxToolInvocations: 8,
          maxContextTokens: 4_096,
          maxInputBytes: 262_144,
          maxOutputBytes: 262_144,
          maxCandidates: 2,
          maxObjects: 32,
          maxSupplementarySearches: 2,
          maxCorrections: 2,
          maxTransientRetries: 1,
          maxConcurrentActions: 1,
          maxWallClockMs: 600_000,
        },
      },
    };
    /**
     * 风险输入事实 XOR：标准化风险记录归识别验收域，外部风险事件归工程数据源登记域，
     * 由 core 的组合工厂按 kind 分派。两个分支各自复验 C06 当前授权，不共用一个查询。
     */
    const riskInputFacts = createRiskInputFactsReader({
      standardizedRiskRecord: createPostgresStandardizedRiskInputFactsReader({
        db: appRuntime.db,
        authorization: access,
      }),
      externalRiskEvent: createPostgresExternalRiskInputFactsReader({
        db: appRuntime.db,
        authorization: access,
        artifactStore,
      }),
    });
    const authorizedArtifactStore = createDeploymentAuthorizedArtifactStoreV1({
      store: artifactStore,
      access,
    });
    const registry = createPostgresEngineeringContextSourceRegistry({
      db: appRuntime.db,
      transactionUnit,
      access,
      artifactStore: authorizedArtifactStore,
      artifactReferenceGuard: artifactStore.referenceGuard,
      monitoringStore,
      // C25 风险输入事实接缝：评估准备冻结经它复验精确 XOR 输入（design D-01）。
      riskInputFacts,
      // C11 冻结内部的下游读取（C25 风险输入事实、C19 依据成员）按 branch 另签精确上下文；
      // 闭包在首次调用时才求值，避开与本块之后的 operator 会话/空间身份定义的顺序依赖。
      authorizeDownstream: (request) => authorizeDownstream(request),
    });
    const writeAuth = async (invocationId, sourceVersionRefs = []) =>
      operatorAuth(invocationId, "engineering-data.register-source-delivery", sourceVersionRefs);
    const projectRevision = await registry.reviseContext({
      commandId: "demo-browser-context-project",
      idempotencyKey: "demo-browser-context-project",
      projectId: PROJECT_ID,
      actorId: (await writeAuth("demo-browser-context-project-auth")).actorId,
      issuedAt: NOW,
      authorization: await writeAuth("demo-browser-context-project"),
      kind: "project",
      expectedVersion: "none",
      name: "C32 验收工程",
      lifecycle: "active",
      applicabilityMetadata: {
        constructionMethod: "变径盾构法",
        stratumCondition: "富水软弱地层",
        engineeringStage: "变径空间扩挖",
      },
      effectivePeriod: { validFrom: NOW },
    });
    if (
      projectRevision.kind !== "succeeded" ||
      projectRevision.result.kind !== "project-revision"
    ) {
      throw new Error("demo fixture project revision failed");
    }
    const projectRevisionRef = projectRevision.result.revision.projectRevisionRef;
    const baseAuth = await operatorAuth("demo-browser-base", "engineering-data.source-catalog");
    const spatialScopeRef = baseAuth.spatialScopeRefs[0];

    /**
     * 下游上下文默认请求的来源版本：operator 在本工程共享的资料（资料 A 与 C12 转换来源）。
     *
     * 不带来源授权签发的上下文，其 `sourceAccessGrantRefs` 为空；下游按记录真实资料版本
     * 复验时（阶段二 `verifyScope`）解析出的来源授权不在该上下文之内，C06 会以
     * `verify.narrowing` 拒绝它自己签发的上下文。C08 任务信封同属这一类：它在
     * `recordCandidate`/`completeTask` 时按任务产出的工件访问快照复验，而那份快照继承自
     * 配置文档的来源授权，所以启动上下文与 `taskAuthorization` 必须请求同一份来源集。
     * 资料 B 仅系统管理员可见，不在此列。
     * 先声明、登记完成后填充：签发接缝必须晚于资料登记才有可请求的来源。
     */
    const downstreamSourceVersionRefs = [];
    /**
     * 演示账号会话索引：按 accountId 找到该账号自己的会话。
     *
     * 下游签发必须用**请求者自己的**会话。若一律用 operator 会话签发，签出的上下文里
     * actorId 是 operator，而调用点仍以真实请求者发起读取，C04 会因为上下文主体与请求
     * 主体不一致关闭失败——现象是 operator 什么都能读、其他角色一律读不到正文。
     * 该索引也让「谁读」和「以什么身份读」保持同一事实，不在 harness 里洗身份。
     */
    const sessionsByAccountId = new Map(
      [operatorSession, viewerSession, responderSession].map((session) => [
        session.accountRef.entityId,
        session.sessionToken,
      ]),
    );
    /**
     * C25/C26/C29 共用的真实 C06 下游签发接缝（design D-06）。
     *
     * 按调用方请求的精确 branch 逐次签发，不合并能力也不裁剪：请求什么 branch 就签什么，
     * 绑定不符时 C06 自己关闭失败。空间范围必须显式给出——human-session 路径不回填父
     * 上下文范围，漏传会让下游上下文范围为空而不是全工程。请求者不在演示账号索引内时
     * 关闭失败，由调用方回落到自己的上下文，不代签成 operator。
     */
    const authorizeDownstream = async (request) => {
      const sessionToken = sessionsByAccountId.get(request.actorId);
      if (sessionToken === undefined) {
        throw new Error(`no demo session for actor ${request.actorId}`);
      }
      return (
        await access.authorize({
          invocation: { kind: "human-session", sessionToken },
          invocationId: request.invocationId,
          projectId: request.projectId,
          branch: request.branch,
          // C11 的工序修订与 C06 的访问修订独立，同一空间按访问身份签发。
          requestedSpatialScopeRefs: (request.requestedSpatialScopeRefs ?? [spatialScopeRef]).map(
            (ref) =>
              ref.reference.entityId === spatialScopeRef.reference.entityId ? spatialScopeRef : ref,
          ),
          requestedSourceVersionRefs: [
            ...(request.requestedSourceVersionRefs ?? downstreamSourceVersionRefs),
          ],
        })
      ).context;
    };
    /**
     * C15 组合根：清洗任务经 C06 的 `agent-task.start-task` 分支取得唯一启动上下文，
     * 再由同一个注入 C06 verifier 的 C08 adapter 创建。这里只声明受信调用来源，
     * 授权本身仍由 C06 按启动命令的 commandId 签发与复验。
     */
    const cleaning = createPostgresDataCleaningComposition({
      store: {
        db: appRuntime.db,
        transactionUnit,
        access,
        artifactStore,
        artifactReferenceGuard: artifactStore.referenceGuard,
        monitoringStore,
        policy: cleaningPolicy,
      },
      resolveStartAuthorizationInvocation: () => ({
        kind: "human-session",
        sessionToken: operatorSession.sessionToken,
      }),
    });
    await access.administerProject({
      kind: "revise-membership",
      projectId: PROJECT_ID,
      commandId: "demo-browser-viewer-membership",
      idempotencyKey: "demo-browser-viewer-membership",
      expectedVersion: "none",
      authorizationContextRef: administratorContextRef,
      membershipId: VIEWER_MEMBERSHIP_ID,
      accountId: viewer.resultRef.entityId,
      role: "project-administrator",
      spatialScopeRefs: [spatialScopeRef],
      status: "active",
    });
    await access.administerProject({
      kind: "revise-membership",
      projectId: PROJECT_ID,
      commandId: "demo-browser-responder-membership",
      idempotencyKey: "demo-browser-responder-membership",
      expectedVersion: "none",
      authorizationContextRef: administratorContextRef,
      membershipId: "demo-browser-responder-membership",
      accountId: responder.resultRef.entityId,
      role: "operator",
      spatialScopeRefs: [spatialScopeRef],
      status: "active",
    });
    await access.administerProject({
      kind: "revise-membership",
      projectId: PROJECT_ID,
      commandId: "demo-browser-restricted-membership",
      idempotencyKey: "demo-browser-restricted-membership",
      expectedVersion: "none",
      authorizationContextRef: administratorContextRef,
      membershipId: "demo-browser-restricted-membership",
      accountId: restricted.resultRef.entityId,
      role: "project-administrator",
      spatialScopeRefs: [spatialScopeRef],
      status: "active",
    });
    const spatialRevision = await registry.reviseContext({
      commandId: "demo-browser-context-spatial",
      idempotencyKey: "demo-browser-context-spatial",
      projectId: PROJECT_ID,
      actorId: baseAuth.actorId,
      issuedAt: NOW,
      authorization: await writeAuth("demo-browser-context-spatial"),
      kind: "spatial",
      spatialScopeRef,
      projectRevisionRef,
      expectedVersion: "none",
      name: "站隧一体化试验区段",
      worksiteLocation: "合成工地",
      applicabilityOverrides: {},
      status: "active",
      effectivePeriod: { validFrom: NOW },
    });
    if (
      spatialRevision.kind !== "succeeded" ||
      spatialRevision.result.kind !== "spatial-revision"
    ) {
      throw new Error("demo fixture spatial revision failed");
    }
    const businessSpatialScopeRef = spatialRevision.result.revision.spatialScopeRef;

    /**
     * 第二个评估单元（合成样本，待甲方复核）：经真实 C06 命令在根空间之下建立空间，
     * 再按同一 C11 接缝登记该空间的区段业务修订。只在需要范围切换验收时播种；
     * 单元列表与范围条按自己的读面呈现，本装配不额外告诉页面有哪些单元。
     */
    if (secondUnitAcceptance) {
      const secondScopeId = "demo-browser-second-unit";
      // 工程管理命令按项目风险经理的授权上下文执行（与既有来源授权修订同一条 C06 分支）；
      // 系统管理员上下文只适用于 open-project 与成员修订。
      const secondUnitAuth = await writeAuth("demo-browser-second-unit-scope-auth");
      await access.administerProject({
        kind: "create-spatial-scope",
        projectId: PROJECT_ID,
        commandId: "demo-browser-second-unit-scope",
        idempotencyKey: "demo-browser-second-unit-scope",
        authorizationContextRef: secondUnitAuth.authorizationContextRef,
        expectedVersion: "none",
        scopeId: secondScopeId,
        parentScopeRef: { kind: "spatial-scope", reference: spatialScopeRef.reference },
      });
      const secondScopeRow = await adminRuntime.pool.query(
        "SELECT current_revision_id FROM business.access_spatial_scopes WHERE scope_id = $1 AND project_id = $2",
        [secondScopeId, PROJECT_ID],
      );
      const secondScopeRevisionId = secondScopeRow.rows[0]?.current_revision_id;
      if (secondScopeRevisionId === undefined) {
        throw new Error("demo fixture second unit spatial scope is missing");
      }
      const secondScopeRef = {
        kind: "spatial-scope",
        reference: { entityId: secondScopeId, versionId: secondScopeRevisionId },
      };
      // C11 修订按该空间自身的授权上下文执行：工程级上下文只覆盖根空间，
      // 新建的子空间必须显式请求，否则 C13 以 AUTHORIZATION_DENIED 关闭。
      const secondRevisionAuth = (
        await access.authorize({
          invocation: { kind: "human-session", sessionToken: operatorSession.sessionToken },
          invocationId: "demo-browser-context-spatial-second",
          projectId: PROJECT_ID,
          branch: "engineering-data.register-source-delivery",
          requestedSpatialScopeRefs: [secondScopeRef],
          requestedSourceVersionRefs: [],
        })
      ).context;
      const secondRevision = await registry.reviseContext({
        commandId: "demo-browser-context-spatial-second",
        idempotencyKey: "demo-browser-context-spatial-second",
        projectId: PROJECT_ID,
        actorId: baseAuth.actorId,
        issuedAt: NOW,
        authorization: secondRevisionAuth,
        kind: "spatial",
        spatialScopeRef: secondScopeRef,
        projectRevisionRef,
        expectedVersion: "none",
        name: "站隧一体化试验区段二",
        worksiteLocation: "合成工地二",
        applicabilityOverrides: {},
        status: "active",
        effectivePeriod: { validFrom: NOW },
      });
      if (
        secondRevision.kind !== "succeeded" ||
        secondRevision.result.kind !== "spatial-revision"
      ) {
        throw new Error(
          `demo fixture second unit spatial revision failed: ${JSON.stringify(secondRevision)}`,
        );
      }
    }
    const registerApplicabilitySnapshot = async (commandId, scope = businessSpatialScopeRef) => {
      const snapshot = await registry.createApplicabilitySnapshot({
        commandId,
        idempotencyKey: commandId,
        projectId: PROJECT_ID,
        actorId: baseAuth.actorId,
        issuedAt: NOW,
        authorization: await writeAuth(commandId),
        projectRevisionRef,
        spatialScopeRef: scope,
        formedAt: NOW,
      });
      if (snapshot.kind !== "succeeded" || snapshot.result.kind !== "applicability-snapshot")
        throw new Error("demo fixture applicability snapshot failed");
      return snapshot.result.snapshot.snapshotRef;
    };
    const applicabilitySnapshotRef = await registerApplicabilitySnapshot(
      "demo-browser-applicability-snapshot",
    );

    // ---- 资料交付 A（工程内共享）与 B（仅系统管理员可见） ----
    const registerSource = async (suffix, name, issuedAt = NOW) => {
      const authorization = await writeAuth(`demo-browser-source-${suffix}`);
      const sourceArtifactRef = await putJson(
        `demo-browser-source-${suffix}-body`,
        "engineering-data.register-source-delivery",
        { note: `C32 合成资料 ${suffix} 正文` },
        authorization,
        "register-source-and-monitoring",
      );
      const metadataArtifactRef = await putJson(
        `demo-browser-source-${suffix}-metadata`,
        "engineering-data.register-source-delivery",
        {
          schemaVersion: "1",
          projectRevisionRef,
          spatialScopeRefs: [businessSpatialScopeRef],
          registeredByAccountId: authorization.actorId,
          sourceItemId: `demo-browser-source-item-${suffix}`,
          sourceItemName: name,
          sourceCategory: "engineering-document",
          sourceMetadata: {
            documentType: "施工方案",
            formedAt: NOW,
            sourceOrganization: "合成夹具",
          },
          descriptor: { kind: "file-upload", contentFingerprint: `C32 合成资料 ${suffix}` },
          applicabilityMetadataSnapshotRef: applicabilitySnapshotRef,
        },
        authorization,
        "register-source-and-monitoring",
      );
      const delivery = await registry.apply({
        commandId: `demo-browser-delivery-${suffix}`,
        idempotencyKey: `demo-browser-delivery-${suffix}`,
        projectId: PROJECT_ID,
        actorId: authorization.actorId,
        issuedAt,
        authorization: await writeAuth(`demo-browser-delivery-${suffix}`),
        kind: "register-source-delivery",
        payload: {
          sourceConnectionRef: versionRef("file-upload"),
          deliveryKey: `demo-browser-delivery-${suffix}`,
          sourceArtifactRef,
          metadataArtifactRef,
          occurredAt: NOW,
        },
      });
      if (delivery.kind !== "succeeded") {
        throw new Error(`demo fixture delivery ${suffix} failed: ${JSON.stringify(delivery)}`);
      }
      const sourceVersionRef = delivery.result.sourceVersionRef;
      const segmentIds = ["segment_1", "segment_2"].map(
        (segmentId) => `${sourceVersionRef.reference.entityId}-chapter_1-${segmentId}`,
      );
      const segments = await registry.registerSegments({
        commandId: `demo-browser-segments-${suffix}`,
        idempotencyKey: `demo-browser-segments-${suffix}`,
        projectId: PROJECT_ID,
        actorId: authorization.actorId,
        issuedAt: NOW,
        authorization: await writeAuth(`demo-browser-segments-${suffix}`, [sourceVersionRef]),
        sourceVersionRef,
        sourceId: sourceVersionRef.reference.entityId,
        segments: segmentIds.map((sourceSegmentId, index) => ({
          sourceSegmentId,
          chapterId: "chapter_1",
          segmentId: `segment_${index + 1}`,
          kind: "chapter",
          spatialScopeRefs: [businessSpatialScopeRef],
          locator: { kind: "document", pageNumber: index + 1, headingPath: ["验收章节"] },
        })),
      });
      if (segments.kind !== "succeeded") throw new Error(`demo fixture segments ${suffix} failed`);
      return {
        sourceVersionRef,
        segmentIds,
        sourceSegmentSetRef: segments.result.segmentSet.sourceSegmentSetRef,
      };
    };
    const sourceA = await registerSource("a", "C32 验收资料 A");
    const sourceB = await registerSource("b", "C32 验收资料 B（受限）");
    downstreamSourceVersionRefs.push(sourceA.sourceVersionRef);

    // 资料访问授权：A 工程内共享；B 仅系统管理员可见。
    // 登记人必须是工程有效成员：change 02 之后纯系统管理员不再持有工程成员身份，
    // 因此登记人取在册成员账号；受限资料 B 的登记人不能是操作员，否则操作员会因
    // 「受限授权总是包含登记人」而继续可读，撤权与脱敏验收将失去边界。
    const sourceRegistrarAccountId = restricted.resultRef.entityId;
    const administratorAccount = await adminRuntime.pool.query(
      "SELECT account_id FROM business.local_accounts WHERE login_name = $1",
      ["admin001"],
    );
    const administratorAccountId = administratorAccount.rows[0]?.account_id;
    if (administratorAccountId === undefined) {
      throw new Error("demo fixture system administrator account is missing");
    }
    const currentSourceGrantVersion = async (sourceVersionRef) => {
      const policy = await appRuntime.pool.query(
        `SELECT p.source_access_grant_id, r.revision_no
           FROM business.source_access_policies p
           JOIN business.source_access_policy_revisions r ON r.revision_id = p.current_revision_id
          WHERE p.project_id = $1 AND p.source_entity_id = $2 AND p.source_version_id = $3`,
        [PROJECT_ID, sourceVersionRef.reference.entityId, sourceVersionRef.reference.versionId],
      );
      const row = policy.rows[0];
      return row === undefined
        ? "none"
        : { entityId: row.source_access_grant_id, versionId: String(row.revision_no) };
    };
    const sourceAccessContext = await writeAuth("demo-browser-source-access-context");
    const sourceVersionsByGrant = new Map();
    const reviseSourceAccess = async (
      sourceVersionRef,
      suffix,
      visibility,
      allowedAccountIds,
      registeredByAccountId,
    ) => {
      const result = await access.administerProject({
        kind: "revise-source-access",
        projectId: PROJECT_ID,
        commandId: `demo-browser-source-access-${suffix}`,
        idempotencyKey: `demo-browser-source-access-${suffix}`,
        expectedVersion: await currentSourceGrantVersion(sourceVersionRef),
        authorizationContextRef: sourceAccessContext.authorizationContextRef,
        sourceVersionRef,
        visibility,
        allowedAccountIds: [...allowedAccountIds],
        spatialScopeRefs: [spatialScopeRef],
        registeredByAccountId,
      });
      const registered = await appRuntime.pool.query(
        "SELECT current_revision_id FROM business.source_access_policies WHERE source_access_grant_id = $1",
        [result.resultRef.entityId],
      );
      const grant = {
        entityId: result.resultRef.entityId,
        versionId: registered.rows[0].current_revision_id,
      };
      sourceVersionsByGrant.set(`${grant.entityId}\u0000${grant.versionId}`, sourceVersionRef);
      return result;
    };
    await reviseSourceAccess(
      sourceA.sourceVersionRef,
      "a",
      "project-shared",
      [],
      operator.resultRef.entityId,
    );
    await reviseSourceAccess(
      sourceB.sourceVersionRef,
      "b",
      "restricted",
      [administratorAccountId],
      sourceRegistrarAccountId,
    );

    // 合成外部事件经原登记入口建立，供两类风险输入的真实启动验收。
    const registerExternalRiskEvent = async (suffix) => {
      const externalCommandId = `assessment-external-risk-event-${suffix}`;
      const externalAuthorization = (
        await access.authorize({
          invocation: { kind: "human-session", sessionToken: operatorSession.sessionToken },
          invocationId: externalCommandId,
          projectId: PROJECT_ID,
          branch: "engineering-data.register-external-risk-event",
          requestedSpatialScopeRefs: [businessSpatialScopeRef],
          requestedSourceVersionRefs: [sourceA.sourceVersionRef],
        })
      ).context;
      const externalSourceRef = versionRef("synthetic-external-platform");
      const externalEvidence = evidenceFor(sourceA.sourceVersionRef, sourceA.segmentIds[0]);
      const externalEventArtifactRef = await putJson(
        `${externalCommandId}-body`,
        "engineering-data.register-external-risk-event",
        {
          schemaVersion: "1",
          projectId: PROJECT_ID,
          externalSourceRef,
          externalEventKey: externalCommandId,
          fields: [
            {
              documentType: "施工方案",
              fieldPath: ["riskEvent"],
              value: "合成地表沉降风险，待甲方复核",
              evidenceReferences: [externalEvidence],
            },
          ],
        },
        externalAuthorization,
        "register-source-and-monitoring",
      );
      const externalRegistration = await registry.apply({
        commandId: externalCommandId,
        idempotencyKey: externalCommandId,
        projectId: PROJECT_ID,
        actorId: externalAuthorization.actorId,
        issuedAt: NOW,
        authorization: externalAuthorization,
        kind: "register-external-risk-event",
        payload: {
          externalSourceRef,
          externalEventKey: externalCommandId,
          eventArtifactRef: externalEventArtifactRef,
          evidenceReferences: [externalEvidence],
          occurredAt: NOW,
        },
      });
      if (externalRegistration.kind !== "succeeded")
        throw new Error(`External event fixture failed: ${JSON.stringify(externalRegistration)}`);
      return externalRegistration.result.externalRiskEventRef;
    };
    const externalRiskEventRef = await registerExternalRiskEvent("initial");

    // ---- C12 结构化文档转换 + C15 清洗冻结（IP-12：C19 编制的上游来源）----
    //
    // 资料 A/B 的资料段是直接登记的，不经 C12 转换。这里单独登记一份可转换资料：
    // 正文是真实 CSV 字节，由内置 CSV 解析器产出 `table` 段（清洗策略的必含段种类），
    // 转换记录落库后 C15 冻结才能解析资料并创建真实的 C08 清洗任务。
    // 这样 C12/C15 链不触碰既有播种数据的资料段与证据引用（合成样本、待甲方复核）。
    const convertibleAuth = await writeAuth("demo-browser-source-c15");
    const convertibleBodyRef = await putBody(
      "demo-browser-source-c15-body",
      "engineering-data.register-source-delivery",
      new TextEncoder().encode(
        [
          "指标,单位,阈值,说明",
          "地表沉降累计值,mm,12.0,施工监测控制值",
          "地表沉降短期斜率,mm/d,2.0,施工监测控制值",
          "支护结构变形,mm,8.0,施工监测控制值",
        ].join("\n"),
      ),
      "text/csv",
      convertibleAuth,
      "register-source-and-monitoring",
    );
    const convertibleMetadataRef = await putJson(
      "demo-browser-source-c15-metadata",
      "engineering-data.register-source-delivery",
      {
        schemaVersion: "1",
        projectRevisionRef,
        spatialScopeRefs: [businessSpatialScopeRef],
        registeredByAccountId: convertibleAuth.actorId,
        sourceItemId: "demo-browser-source-item-c15",
        sourceItemName: "C34 清洗来源资料（监测控制值表）",
        sourceCategory: "engineering-document",
        sourceMetadata: {
          documentType: "监测控制值表",
          formedAt: NOW,
          sourceOrganization: "合成夹具",
        },
        descriptor: { kind: "file-upload", contentFingerprint: "C34 合成监测控制值表" },
        applicabilityMetadataSnapshotRef: applicabilitySnapshotRef,
      },
      convertibleAuth,
      "register-source-and-monitoring",
    );
    const convertibleDelivery = await registry.apply({
      commandId: "demo-browser-delivery-c15",
      idempotencyKey: "demo-browser-delivery-c15",
      projectId: PROJECT_ID,
      actorId: convertibleAuth.actorId,
      issuedAt: NOW,
      authorization: await writeAuth("demo-browser-delivery-c15"),
      kind: "register-source-delivery",
      payload: {
        sourceConnectionRef: versionRef("file-upload"),
        deliveryKey: "demo-browser-delivery-c15",
        sourceArtifactRef: convertibleBodyRef,
        metadataArtifactRef: convertibleMetadataRef,
        occurredAt: NOW,
      },
    });
    if (convertibleDelivery.kind !== "succeeded") {
      throw new Error(`demo fixture delivery c15 failed: ${JSON.stringify(convertibleDelivery)}`);
    }
    const convertibleSourceVersionRef = convertibleDelivery.result.sourceVersionRef;
    await reviseSourceAccess(
      convertibleSourceVersionRef,
      "c15",
      "project-shared",
      [],
      operator.resultRef.entityId,
    );
    // 下游上下文的默认来源集必须覆盖这条链真正读取的资料：C19 组装的适用规则集按准备快照
    // 的来源登记，读取它的上下文少一个来源授权就过不了工件注册表的 `containsAll` 复验。
    // C12 转换来源是工程内共享，operator 有权；受限的资料 B 不在其列，也不应出现在这里。
    downstreamSourceVersionRefs.push(convertibleSourceVersionRef);

    const documentConversion = createStructuredDocumentConversionAdapter({
      // 不传 db 时适配器只把结果留在内存，C15 解析资料时查不到转换记录。
      db: appRuntime.db,
      transactionUnit,
      contextSource: registry,
      artifactStore: authorizedArtifactStore,
      qualityPolicyRef: conversionQualityPolicyRef,
      converterDeploymentRef: conversionDeploymentRef,
      resourcePolicy: {
        schemaVersion: "1",
        policyRef: conversionPolicyRef,
        maxInputBytes: 1_048_576,
        maxZipEntries: 256,
        maxZipUncompressedBytes: 8_388_608,
        maxZipCompressionRatio: 64,
        maxXmlBytes: 4_194_304,
        maxPdfPages: 200,
        maxPdfTextItems: 20_000,
        maxSheets: 32,
        maxCells: 200_000,
        maxCsvRecords: 20_000,
        maxCsvFields: 64,
        maxOutputBlocks: 10_000,
      },
    });
    const conversionResult = await documentConversion.convert({
      schemaVersion: "1",
      conversionId: "demo-c12-conversion-c15",
      idempotencyKey: "demo-c12-conversion-c15",
      runId: "demo-c12-run-c15",
      threadId: "demo-c12-thread-c15",
      issuedAt: NOW,
      deadlineAt: "2030-06-02T01:00:00.000Z",
      projectId: PROJECT_ID,
      actorId: convertibleAuth.actorId,
      // 转换命令没有独立 C06 分支：按已验证形态用资料登记分支签发，
      // invocationId 与 conversionId 同值，空间与来源都显式给出。
      authorization: await operatorAuth(
        "demo-c12-conversion-c15",
        "engineering-data.register-source-delivery",
        [convertibleSourceVersionRef],
      ),
      sourceVersionRef: convertibleSourceVersionRef,
      sourceArtifactRef: convertibleBodyRef,
      mediaType: "text/csv",
      input: { kind: "csv" },
      conversionPolicyRef,
      qualityPolicyRef: conversionQualityPolicyRef,
      converterDeploymentRef: conversionDeploymentRef,
    });
    if (conversionResult.kind !== "succeeded") {
      throw new Error(
        `demo fixture C12 转换失败：${JSON.stringify(conversionResult.error ?? null)}`,
      );
    }

    /**
     * C15 真实清洗冻结：经产品侧 store 冻结识别准备，快照自带已创建的 C08 清洗任务。
     * 清洗任务随后由确定性 worker 走完整生命周期收口——这里不代写任何清洗结果。
     */
    const cleaningFreeze = await cleaning.store.freezeIdentificationPreparation({
      kind: "identification-preparation",
      commandId: "demo-c15-identification-preparation",
      idempotencyKey: "demo-c15-identification-preparation",
      projectId: PROJECT_ID,
      actorId: baseAuth.actorId,
      issuedAt: NOW,
      // 冻结走自己的 C06 分支（动作「冻结识别与评估输入」），不复用资料登记的写授权；
      // invocationId 与 commandId 同值，C06/C08 才能对得上同一份复验身份。
      authorization: await operatorAuth(
        "demo-c15-identification-preparation",
        "engineering-data.identification-preparation",
        [convertibleSourceVersionRef],
      ),
      payload: {
        projectRevisionRef,
        spatialScopeRefs: [spatialScopeRef],
        sourceVersionRefs: [convertibleSourceVersionRef],
        dataProcessingPolicyRef: cleaningPolicy.policyRef,
      },
    });
    if (cleaningFreeze.kind !== "succeeded") {
      // 首次冻结会因清洗任务尚未收口而停在 `data-cleaning-task-incomplete`，
      // 但 C08 任务已经按真实契约创建。驱动它走完生命周期后重放同一冻结命令即可收口，
      // 不另起一条任务，也不手工写已完成任务。
      if (cleaningFreeze.error?.blockerKind !== "data-cleaning-task-incomplete") {
        throw new Error(
          `demo fixture C15 冻结失败：${JSON.stringify(cleaningFreeze.error ?? null)}`,
        );
      }
    }

    /**
     * 确定性 C08 worker：按 C08 契约走完清洗任务生命周期。
     *
     * `claim` 会抢任意 active 任务，因此断言抢到的正是刚创建的那条；抢错就显式失败，
     * 不把「抢到别的任务」当成清洗已完成（design D-05 的有界 Agent 任务契约）。
     * 候选内容按合成样本给定，清洗判定与收口全部由生产定义代码完成。
     */
    const cleaningAdapter = cleaning.agentTaskAdapter;
    const claimAt = "2030-06-02T00:10:00.000Z";
    const claimStep = (seconds) => new Date(Date.parse(claimAt) + seconds * 1000).toISOString();
    const cleaningClaim = await cleaningAdapter.claim({
      workerId: "demo-c15-worker",
      leaseDurationMs: 600_000,
      now: claimAt,
    });
    if (cleaningClaim === undefined) {
      throw new Error("demo fixture C15 清洗任务无可认领的 active 任务");
    }
    const cleaningTaskRef = cleaningClaim.task.envelope.agentTaskRef;
    if (!cleaningTaskRef.reference.entityId.startsWith("agent-task:")) {
      throw new Error(`demo fixture C15 认领到非预期任务：${cleaningTaskRef.reference.entityId}`);
    }
    const cleaningAuthorization = cleaningClaim.task.envelope.authorization;
    const cleaningAction = cleaningAuthorization.grantedActions[0];
    const putCleaningArtifact = async (artifactId, purposeCode, artifactKind, value) =>
      artifactStore.put(
        ArtifactPutCommandV1Schema.parse({
          schemaVersion: "1",
          commandId: `${artifactId}:put`,
          idempotencyKey: `${artifactId}:put`,
          projectId: cleaningAuthorization.projectId,
          actorId: cleaningAuthorization.actorId,
          issuedAt: cleaningAuthorization.decidedAt,
          authorization: cleaningAuthorization,
          requiredAction: cleaningAction,
          artifactId,
          artifactKind,
          purposeCode,
          mediaType: "application/json",
          parentArtifactRefs: [],
          evidenceReferences: [],
          additionalSpatialScopeRefs: [],
          additionalSourceAccessGrantRefs: [],
        }),
        (async function* () {
          yield new TextEncoder().encode(JSON.stringify(value));
        })(),
      );
    const cleaningCandidate = {
      schemaVersion: "1",
      candidateVersion: 1,
      observations: [],
      exclusions: [],
    };
    const intentPut = await putCleaningArtifact(
      `demo-c15-intent-${cleaningTaskRef.reference.entityId}`,
      "agent-action-intent",
      "diagnostic",
      { action: "submit-cleaning-candidate" },
    );
    const candidatePut = await putCleaningArtifact(
      `demo-c15-candidate-${cleaningTaskRef.reference.entityId}`,
      "agent-candidate",
      "content",
      cleaningCandidate,
    );
    const incrementPut = await putCleaningArtifact(
      `demo-c15-increment-${cleaningTaskRef.reference.entityId}`,
      "agent-increment",
      "diagnostic",
      cleaningCandidate,
    );
    const actionResultPut = await putCleaningArtifact(
      `demo-c15-action-result-${cleaningTaskRef.reference.entityId}`,
      "agent-action-result",
      "diagnostic",
      { action: "submit-cleaning-candidate", outcome: "accepted" },
    );
    const cleaningActionId = `${cleaningTaskRef.reference.entityId}:action`;
    const reserved = await cleaningAdapter.reserveAction({
      taskRef: cleaningTaskRef,
      workerId: cleaningClaim.workerId,
      leaseToken: cleaningClaim.leaseToken,
      actionId: cleaningActionId,
      reservationId: `${cleaningActionId}:reservation`,
      actionType: "model-invocation",
      sequence: 1,
      idempotencyKey: `${cleaningActionId}:idempotency`,
      intentArtifactRef: intentPut.artifactRef,
      now: claimStep(1),
    });
    await cleaningAdapter.completeAction({
      taskRef: cleaningTaskRef,
      workerId: cleaningClaim.workerId,
      leaseToken: cleaningClaim.leaseToken,
      actionId: cleaningActionId,
      resultRef: candidatePut.artifactRef,
      resultArtifactRef: actionResultPut.artifactRef,
      usage: { ...reserved.reservation.amount, modelInvocations: 1 },
      activeWallClockMs: 1_000,
      now: claimStep(2),
    });
    const cleaningDefinition = cleaning.store.createTaskDefinition();
    // C15 组合根在工厂里就把清洗定义注册进了自己的注册表，这里取的就是那批已注册定义。
    registeredAgentTaskDefinitions.push(...cleaning.registry.values());
    const cleaningValidation = await cleaningDefinition.validateCandidate(
      cleaningCandidate,
      cleaningClaim.task,
    );
    const cleaningResultRef = await cleaningDefinition.finalizeCandidate(
      cleaningCandidate,
      cleaningClaim.task,
    );
    await cleaningAdapter.recordCandidate({
      candidate: {
        schemaVersion: "1",
        taskRef: cleaningTaskRef,
        candidateVersion: 1,
        parentCandidateVersion: 0,
        candidateArtifactRef: candidatePut.artifactRef,
        incrementArtifactRef: incrementPut.artifactRef,
        validation: cleaningValidation,
        resultRef: cleaningResultRef,
        disposition: "accepted",
        createdAt: claimStep(3),
      },
      workerId: cleaningClaim.workerId,
      leaseToken: cleaningClaim.leaseToken,
    });
    await cleaningAdapter.completeTask({
      taskRef: cleaningTaskRef,
      workerId: cleaningClaim.workerId,
      leaseToken: cleaningClaim.leaseToken,
      resultRef: cleaningResultRef,
      now: claimStep(4),
    });
    /**
     * C19 编制要用的真实清洗任务引用：C08 认领返回的信封引用本身已是完整
     * `AgentTaskRefV1`（含 taskType、triggerMode 与四项任务策略引用），整体透传，
     * 不裁剪成只有 kind/reference——那会让 C19 按 AgentTaskRefV1 解析时以类型不符失败。
     */
    const dataCleaningTaskRef = cleaningTaskRef;

    /**
     * C19 编制候选的证据定位符：取自 C15 真实清洗结果里保留的资料段。编制校验要求
     * `evidenceLocator.sourceSegmentId` 与 `evidenceReferences[].locator.sourceSegmentId`
     * 都命中保留段，因此这里经公开只读接缝读回结果取实际段标识，不凭来源引用猜段名。
     */
    const cleaningReadAuthorization = await operatorAuth(
      "demo-c15-result-read",
      "engineering-data.evidence-access",
      [convertibleSourceVersionRef],
    );
    const cleaningResultRead = await cleaning.store.readBoundResult({
      projectId: PROJECT_ID,
      actorId: cleaningReadAuthorization.actorId,
      requestId: "demo-c15-result-read",
      requestedAt: cleaningReadAuthorization.decidedAt,
      authorization: cleaningReadAuthorization,
      taskRef: dataCleaningTaskRef,
    });
    if (cleaningResultRead.kind !== "ok") {
      throw new Error(
        `demo fixture C15 结果读取失败：${JSON.stringify(cleaningResultRead).slice(0, 400)}`,
      );
    }
    const retainedSourceSegments = cleaningResultRead.result.inputs
      .flatMap((input) =>
        (input.retainedSegmentIds ?? []).map((sourceSegmentId) => ({
          sourceVersionRef: input.sourceVersionRef,
          sourceSegmentId,
        })),
      )
      .filter((entry) => entry.sourceVersionRef !== undefined);
    if (retainedSourceSegments.length === 0) {
      throw new Error("demo fixture C15 未保留任何资料段，C19 编制无合法证据可引");
    }

    // 任务收口后重放同一冻结命令：命令身份与幂等键不变，C08 不会再建第二条任务。
    const cleaningFreezeSettled = await cleaning.store.freezeIdentificationPreparation({
      kind: "identification-preparation",
      commandId: "demo-c15-identification-preparation",
      idempotencyKey: "demo-c15-identification-preparation",
      projectId: PROJECT_ID,
      actorId: baseAuth.actorId,
      issuedAt: NOW,
      authorization: await operatorAuth(
        "demo-c15-identification-preparation",
        "engineering-data.identification-preparation",
        [convertibleSourceVersionRef],
      ),
      payload: {
        projectRevisionRef,
        spatialScopeRefs: [spatialScopeRef],
        sourceVersionRefs: [convertibleSourceVersionRef],
        dataProcessingPolicyRef: cleaningPolicy.policyRef,
      },
    });
    if (cleaningFreezeSettled.kind !== "succeeded") {
      throw new Error(
        `demo fixture C15 冻结收口失败：${JSON.stringify(cleaningFreezeSettled.error ?? null)}`,
      );
    }
    // C17 规范/案例包正文必须引用真实冻结准备；快照身份直接取自这次冻结结果。
    const identificationPreparationSnapshotRef =
      cleaningFreezeSettled.result.identificationPreparationSnapshotRef;

    // ---- 监测序列 + 批次 + 冻结快照（C14 公开接缝） ----
    // 监测读沿用 operatorAuth 的同一来源集合，无需独立授权助手。
    const monitoringAuth = (invocationId, branch) =>
      operatorAuth(invocationId, branch, [sourceA.sourceVersionRef]);
    void monitoringAuth;
    const seriesRef = kindRef("monitoring-series", "demo-c32-series-settlement");
    /**
     * 资料 A 首个资料段的证据定位符：监测样本与工序模型正文共用同一条已登记证据。
     */
    const sampleEvidence = evidenceFor(sourceA.sourceVersionRef, sourceA.segmentIds[0]);

    /**
     * 登记一条真实监测序列并冻结它的快照：C25 的指标实际取值只能来自冻结快照。
     *
     * 每条序列各自走一遍「序列修订 → 可用性策略 → 样本工件 → 批次登记 → 快照冻结」，
     * 不共用正文也不共用策略：不同指标量纲不同，快照的 cutoff 网格也不同。
     */
    const registerMonitoringSeries = async (input) => {
      const seriesRef = kindRef("monitoring-series", input.seriesId);
      const policyRef = versionRef(`${input.seriesId}-availability-policy`);
      const identity = (purpose) => `demo-browser-${input.seriesId}-${purpose}`;
      const monitoringAuth = (invocationId, branch) =>
        operatorAuth(invocationId, branch, [sourceA.sourceVersionRef]);
      const revised = await monitoringStore.reviseSeries({
        commandId: identity("series"),
        idempotencyKey: identity("series"),
        projectId: PROJECT_ID,
        actorId: baseAuth.actorId,
        issuedAt: NOW,
        authorization: await monitoringAuth(
          identity("series"),
          "engineering-data.register-monitoring-batch",
        ),
        monitoringSeriesRef: seriesRef,
        expectedVersion: "none",
        projectRevisionRef,
        spatialScopeRef: businessSpatialScopeRef,
        monitoringObject: input.monitoringObject,
        monitoringIndicator: input.monitoringIndicator,
        parameterCode: input.parameterCode,
        canonicalUnit: input.canonicalUnit,
        unitConversions: [],
        effectivePeriod: { validFrom: NOW },
      });
      if (revised.kind !== "succeeded") {
        throw new Error(
          `demo fixture series failed ${input.seriesId}: ${JSON.stringify(revised).slice(0, 500)}`,
        );
      }
      const policy = await monitoringStore.registerAvailabilityPolicy({
        commandId: identity("policy"),
        idempotencyKey: identity("policy"),
        projectId: PROJECT_ID,
        actorId: baseAuth.actorId,
        issuedAt: NOW,
        authorization: await monitoringAuth(
          identity("policy"),
          "engineering-data.register-monitoring-batch",
        ),
        policy: {
          availabilityPolicyRef: policyRef,
          projectId: PROJECT_ID,
          monitoringSeriesRef: seriesRef,
          windowDurationMs: 10_000,
          intervalMs: 1_000,
          maxInterpolationGapMs: 2_000,
          slopeWindowSize: 5,
          accelerationWindowSize: 5,
          frequencyWindowSize: 5,
          anomalyBaselineSize: 2,
          anomalyScaleFloor: 0.1,
          frequencyPowerFloor: 0,
          minimumCoverageRatio: 0.5,
          maxFrequencySamples: 32,
          algorithmVersions: {
            alignment: "a1",
            slope: "s1",
            acceleration: "g1",
            frequency: "f1",
            anomaly: "n1",
          },
          recordedAt: NOW,
          audit: { actorId: baseAuth.actorId, action: "policy", recordedAt: NOW },
        },
      });
      if (policy.kind !== "succeeded")
        throw new Error(`demo fixture availability policy failed ${input.seriesId}`);
      /**
       * 同一序列可以冻结多个真实快照：`label` 区分命令身份，`seconds` 给出该批样本秒点。
       * 首批沿用原身份，追加批次才带后缀，既有 fixture 引用不变。
       */
      const registerSeriesSnapshot = async ({ label, seconds, window, cutoff }) => {
        const snapshotIdentity = (purpose) => `demo-browser-${input.seriesId}${label}-${purpose}`;
        const sampleLines = [
          JSON.stringify({
            schemaVersion: "1",
            mediaType: "application/x-ndjson",
            monitoringSeriesRef: seriesRef,
            projectRevisionRef,
            spatialScopeRef: businessSpatialScopeRef,
            sourceVersionRef: sourceA.sourceVersionRef,
            sourceSegmentSetRef: sourceA.sourceSegmentSetRef,
            productionStrategyRef: versionRef("monitoring-production"),
            sampleCount: seconds.length,
          }),
          ...seconds.map((second) =>
            JSON.stringify({
              sourceSampleKey: `s-${second}`,
              sampledAt: `2030-01-01T00:00:${String(second).padStart(2, "0")}.000Z`,
              value: input.sampleAt(second),
              unit: input.canonicalUnit,
              evidenceReferences: [sampleEvidence],
            }),
          ),
        ].join("\n");
        const sampleAuth = await monitoringAuth(
          snapshotIdentity("samples"),
          "engineering-data.register-monitoring-batch",
        );
        const sampleArtifact = await artifactStore.put(
          ArtifactPutCommandV1Schema.parse({
            schemaVersion: "1",
            commandId: snapshotIdentity("samples"),
            idempotencyKey: snapshotIdentity("samples"),
            projectId: PROJECT_ID,
            actorId: sampleAuth.actorId,
            issuedAt: NOW,
            authorization: sampleAuth,
            requiredAction: "register-source-and-monitoring",
            artifactId: `demo-browser-samples-${input.seriesId}${label}`,
            artifactKind: "content",
            purposeCode: "engineering-data.register-monitoring-batch",
            mediaType: "application/x-ndjson",
            parentArtifactRefs: [],
            evidenceReferences: [sampleEvidence],
            additionalSpatialScopeRefs: [],
            additionalSourceAccessGrantRefs: [],
          }),
          (async function* () {
            yield new TextEncoder().encode(sampleLines);
          })(),
        );
        const batch = await registry.apply({
          commandId: snapshotIdentity("batch"),
          idempotencyKey: snapshotIdentity("batch"),
          projectId: PROJECT_ID,
          actorId: sampleAuth.actorId,
          issuedAt: NOW,
          authorization: await monitoringAuth(
            snapshotIdentity("batch"),
            "engineering-data.register-monitoring-batch",
          ),
          kind: "register-monitoring-batch",
          payload: {
            monitoringSeriesRef: seriesRef,
            deliveryKey: snapshotIdentity("batch"),
            sampleArtifactRef: sampleArtifact.artifactRef,
            window,
            relation: { kind: "original" },
          },
        });
        if (batch.kind !== "succeeded") {
          throw new Error(
            `demo fixture monitoring batch failed ${input.seriesId}: ${JSON.stringify(batch)}`,
          );
        }
        const snapshot = await registry.freeze({
          commandId: snapshotIdentity("freeze"),
          idempotencyKey: snapshotIdentity("freeze"),
          projectId: PROJECT_ID,
          actorId: sampleAuth.actorId,
          issuedAt: NOW,
          authorization: await monitoringAuth(
            snapshotIdentity("freeze"),
            "engineering-data.monitoring-snapshot",
          ),
          kind: "monitoring-snapshot",
          payload: {
            monitoringSeriesRef: seriesRef,
            cutoff,
            availabilityPolicyRef: policyRef,
          },
        });
        if (snapshot.kind !== "succeeded") {
          throw new Error(`demo fixture monitoring snapshot failed ${input.seriesId}`);
        }
        return snapshot.result.monitoringSnapshotRef;
      };
      const snapshotRef = await registerSeriesSnapshot({
        label: "",
        seconds: [6, 7, 8, 9, 10],
        window: { from: "2030-01-01T00:00:05.000Z", to: "2030-01-01T00:00:11.000Z" },
        cutoff: "2030-01-01T00:00:10.000Z",
      });
      const laterSnapshotRef =
        input.laterSnapshot === undefined
          ? undefined
          : await registerSeriesSnapshot({ label: "-later", ...input.laterSnapshot });
      return {
        snapshotRef,
        laterSnapshotRef,
        seriesRef,
        policyRef,
        seriesVersionId: revised.result.revision.monitoringSeriesRef.reference.versionId,
      };
    };

    // 后果侧：地表沉降累计值（演示数据 2 mm/s 线性上升，cutoff 处 20 mm）。
    // 追加后一批样本与更晚 cutoff：首个快照因此成为真实的历史快照，原评估/响应 fixture
    // 仍固定引用它，历史输入不变；当前最新快照另名，不顶替原引用。
    const settlementSeries = await registerMonitoringSeries({
      seriesId: "demo-c32-series-settlement",
      monitoringObject: "地表沉降监测点",
      monitoringIndicator: "地表沉降",
      parameterCode: "settlement",
      canonicalUnit: "mm",
      sampleAt: (second) => second * 2,
      laterSnapshot: {
        seconds: [11, 12, 13, 14, 15, 16, 17, 18, 19, 20],
        window: { from: "2030-01-01T00:00:11.000Z", to: "2030-01-01T00:00:21.000Z" },
        cutoff: "2030-01-01T00:00:20.000Z",
      },
    });
    const settlementMonitoringSnapshotRef = settlementSeries.snapshotRef;
    const latestSettlementMonitoringSnapshotRef = settlementSeries.laterSnapshotRef;
    // 可能性侧：泥水压力（演示数据 220 kPa 起，每秒 +20 kPa，cutoff 处 320 kPa）。
    // 监测指标名取自封闭词表 `MONITORING_INDICATOR_VALUES`，不能用词表外的自造名称。
    const slurryPressureSeries = await registerMonitoringSeries({
      seriesId: "demo-c32-series-slurry-pressure",
      monitoringObject: "泥水压力监测点",
      monitoringIndicator: "泥水压力",
      parameterCode: "slurry-pressure",
      canonicalUnit: "kPa",
      sampleAt: (second) => 120 + second * 20,
    });
    const slurryPressureMonitoringSnapshotRef = slurryPressureSeries.snapshotRef;
    // 合成重评输入：保持两项指标完整，以另一个真实登记快照表达沉降变化。
    const reassessmentSettlementMonitoringSnapshotRef = (
      await registerMonitoringSeries({
        seriesId: "demo-c32-series-settlement-reassessment",
        monitoringObject: "地表沉降复测点",
        monitoringIndicator: "地表沉降",
        parameterCode: "settlement",
        canonicalUnit: "mm",
        sampleAt: (second) => second * 2 + 1,
      })
    ).snapshotRef;

    /**
     * 分页验收（W-02）：真实登记 51 条资料与 51 条监测序列，使两个目录都超过单页 50 行。
     *
     * 只在页面用例显式开启时播种，默认启动保持有界。合成资料登记在更早的 recorded_at，
     * 目录仍按 `recorded_at desc, source_version_id desc` 排序，因此资料 A/B/C34 的原精确定位
     * 留在首页，分页新增行只落在后续页；监测序列按标识升序，合成序列取 `z-page-` 前缀排在
     * 原三条真实序列之后。正文是小 JSON，不复制任何原件文件。
     */
    const paginationFixtures = { sourceRefs: [], seriesRefs: [] };
    if (paginationAcceptance) {
      const syntheticRecordedAt = "2030-06-01T00:00:00.000Z";
      for (let index = 1; index <= 51; index += 1) {
        const suffix = `page-${String(index).padStart(2, "0")}`;
        const source = await registerSource(
          suffix,
          `分页合成资料 ${String(index).padStart(2, "0")}（合成分页样本）`,
          syntheticRecordedAt,
        );
        await reviseSourceAccess(
          source.sourceVersionRef,
          suffix,
          "project-shared",
          [],
          operator.resultRef.entityId,
        );
        paginationFixtures.sourceRefs.push(source.sourceVersionRef);
      }
      for (let index = 1; index <= 51; index += 1) {
        const seriesId = `demo-c32-series-z-page-${String(index).padStart(2, "0")}`;
        const identity = `demo-browser-${seriesId}`;
        const revised = await monitoringStore.reviseSeries({
          commandId: identity,
          idempotencyKey: identity,
          projectId: PROJECT_ID,
          actorId: baseAuth.actorId,
          issuedAt: NOW,
          authorization: await operatorAuth(
            identity,
            "engineering-data.register-monitoring-batch",
            [sourceA.sourceVersionRef],
          ),
          monitoringSeriesRef: kindRef("monitoring-series", seriesId),
          expectedVersion: "none",
          projectRevisionRef,
          spatialScopeRef: businessSpatialScopeRef,
          monitoringObject: `分页合成监测点 ${String(index).padStart(2, "0")}`,
          monitoringIndicator: "地表沉降",
          parameterCode: "settlement",
          canonicalUnit: "mm",
          unitConversions: [],
          effectivePeriod: { validFrom: NOW },
        });
        if (revised.kind !== "succeeded") {
          throw new Error(`demo fixture pagination series failed ${seriesId}`);
        }
        paginationFixtures.seriesRefs.push(revised.result.revision.monitoringSeriesRef);
      }
    }
    // 目录按 `recorded_at desc, source_version_id desc` 排序；合成资料整批更早，页 2 只会有
    // 合成行。直接按目录同一排序取最后一行，不猜客户端排序规则。
    const secondPageSourceRow = paginationAcceptance
      ? await appRuntime.db
          .selectFrom("business.source_versions")
          .select("source_version_id")
          .where("project_id", "=", PROJECT_ID)
          .where("recorded_at", "<", NOW)
          .orderBy("recorded_at", "desc")
          .orderBy("source_version_id", "desc")
          .execute()
          .then((rows) => rows.at(-1))
      : undefined;
    const secondPageSourceRef = paginationFixtures.sourceRefs.find(
      (ref) => ref.reference.entityId === secondPageSourceRow?.source_version_id,
    );
    // 序列目录按 `series_id asc`；合成序列取 `z-page-` 前缀，`z-page-51` 是最后一页的行。
    const secondPageSeriesRef = paginationFixtures.seriesRefs.at(-1);

    // ---- 治理发布播种（SQL 行 + C04 正文工件；合成样本、待甲方复核） ----
    const governanceAuth = await operatorAuth(
      "demo-browser-governance",
      "knowledge-modeling.governance-read",
    );
    const seedCommandId = "demo-browser-governance-seed";
    await appRuntime.db
      .insertInto("business.command_receipts")
      .values({
        project_id: PROJECT_ID,
        command_kind: "knowledge-modeling.govern.v1",
        idempotency_key: seedCommandId,
        command_id: seedCommandId,
        payload_sha256: sha(seedCommandId),
        result_ref: JSON.stringify(kindRef("knowledge-definition", "seed")),
        audit_entry_id: `${seedCommandId}:audit`,
        actor_ref: governanceAuth.actorId,
        authorization_context_ref: JSON.stringify(governanceAuth.authorizationContextRef),
        completed_at: NOW,
        created_at: NOW,
      })
      .execute();
    await appRuntime.db
      .insertInto("audit.entries")
      .values({
        audit_entry_id: `${seedCommandId}:audit`,
        project_id: PROJECT_ID,
        action: "knowledge-modeling.seed",
        target_ref: JSON.stringify(versionRef("seed")),
        actor_ref: governanceAuth.actorId,
        authorization_context_ref: JSON.stringify(governanceAuth.authorizationContextRef),
        version_ref: JSON.stringify(versionRef("seed")),
        occurred_at: NOW,
        recorded_at: NOW,
        command_id: seedCommandId,
        idempotency_key: seedCommandId,
      })
      .execute();

    const seedGovernanceRelease = async (
      definitionType,
      definitionId,
      body,
      releasedAt = NOW,
      releaseNumber = 1,
    ) => {
      // 工件用途码必须与该类定义所属领域登记的值一致：C04 读取按 `purposeCode` 与写入
      // 清单完全相等判定，治理读才读得出播种正文。识别族统一用知识包用途码。
      const artifactRef = await putJson(
        `demo-browser-governance-${definitionId}-${releaseNumber}`,
        // 工件用途码必须与该类定义所属领域登记的值一致：C04 读取按 `purposeCode` 与写入
        // 清单完全相等判定，治理读才读得出播种正文。识别族统一用知识包用途码。
        "identification-knowledge-package",
        body,
        governanceAuth,
        "read-project-business-facts",
      );
      if (releaseNumber === 1) {
        await appRuntime.db
          .insertInto("business.knowledge_definitions")
          .values({
            definition_id: definitionId,
            version_id: "1",
            project_id: PROJECT_ID,
            definition_type: definitionType,
            created_by: governanceAuth.actorId,
            authorization_context_ref: JSON.stringify(governanceAuth.authorizationContextRef),
            command_id: seedCommandId,
            audit_entry_id: `${seedCommandId}:audit`,
            created_at: NOW,
            occurred_at: NOW,
            recorded_at: NOW,
            persisted_at: NOW,
          })
          .execute();
      }
      await appRuntime.db
        .insertInto("business.knowledge_revisions")
        .values({
          revision_id: `${definitionId}-rev-${releaseNumber}`,
          version_id: "1",
          definition_id: definitionId,
          definition_version_id: "1",
          project_id: PROJECT_ID,
          definition_type: definitionType,
          candidate_artifact_entity_id: artifactRef.reference.entityId,
          candidate_artifact_version_id: artifactRef.reference.versionId,
          candidate_artifact_ref: JSON.stringify(artifactRef),
          evidence_references: JSON.stringify([sampleEvidence]),
          base_release_ref: null,
          base_revision_ref: null,
          artifact_identity_digest: sha(`${definitionId}-${releaseNumber}`),
          command_id: seedCommandId,
          actor_ref: governanceAuth.actorId,
          authorization_context_ref: JSON.stringify(governanceAuth.authorizationContextRef),
          audit_entry_id: `${seedCommandId}:audit`,
          occurred_at: NOW,
          recorded_at: NOW,
          persisted_at: NOW,
        })
        .execute();
      await appRuntime.db
        .insertInto("business.knowledge_releases")
        .values({
          release_id: `${definitionId}-rel-${releaseNumber}`,
          version_id: "1",
          definition_id: definitionId,
          definition_version_id: "1",
          project_id: PROJECT_ID,
          definition_type: definitionType,
          revision_id: `${definitionId}-rev-${releaseNumber}`,
          revision_version_id: "1",
          revision_ref: JSON.stringify(
            kindRef("knowledge-revision", `${definitionId}-rev-${releaseNumber}`),
          ),
          // 发布行会被 C16 的 release 事实读取重新解析：`review_task_ref` 必须满足
          // `ReviewTaskRefV1` 的判别联合，不能只放一个裸引用——否则同一 definitionType
          // 再次提交时读取既有发布事实就会按类型不符失败闭合。
          review_task_ref: JSON.stringify({
            kind: "review-task",
            reference: { entityId: `${definitionId}-rt-${releaseNumber}`, versionId: "1" },
            reviewType: "knowledge-revision",
            targetRef: kindRef("knowledge-revision", `${definitionId}-rev-${releaseNumber}`),
            waitingRunRef: {
              kind: "workflow-run",
              reference: { entityId: `${definitionId}-run`, versionId: "1" },
            },
          }),
          review_decision_ref: JSON.stringify(
            kindRef("review-decision", `${definitionId}-rd-${releaseNumber}`),
          ),
          effective_from: releasedAt,
          restored_from_release_ref: null,
          reason_code: null,
          command_id: seedCommandId,
          actor_ref: governanceAuth.actorId,
          authorization_context_ref: JSON.stringify(governanceAuth.authorizationContextRef),
          audit_entry_id: `${seedCommandId}:audit`,
          occurred_at: releasedAt,
          recorded_at: releasedAt,
          persisted_at: releasedAt,
        })
        .execute();
      return kindRef("knowledge-release", `${definitionId}-rel-${releaseNumber}`);
    };

    const processNode = (nodeId, processKind, inputs, outputs) => ({
      nodeId,
      processKind,
      inputs,
      outputs,
      equipmentRefs: ["扩径模块"],
      structuralComponentRefs: ["钢管片"],
      stateParameters: ["盾体直径"],
      monitoringIndicators: ["地表沉降"],
      applicability: {
        constructionMethod: ["变径盾构法"],
        stratumCondition: ["富水软弱地层"],
        engineeringStage: ["变径空间扩挖"],
      },
      evidence: [sampleEvidence],
    });
    const processModelReleaseRef = await seedGovernanceRelease(
      "process-model",
      "demo-c32-process-model",
      {
        schemaVersion: "1",
        projectId: PROJECT_ID,
        definitionType: "process-model",
        validationPolicyRef: versionRef("demo-validation-policy"),
        preparationSnapshotRef: kindRef("identification-preparation-snapshot", "demo-preparation"),
        generatedAt: NOW,
        nodes: [
          processNode("PN-EXPAND-01", "扩径准备", ["小盾构到达扩径工位"], ["扩径模块就绪"]),
          processNode("PN-EXPAND-02", "变径空间扩挖", ["扩径模块就绪"], ["变径空间成形"]),
          processNode("PN-EXPAND-03", "刀盘扩径", ["变径空间成形"], ["刀盘扩径完成"]),
          processNode("PN-EXPAND-04", "盾体扩径", ["刀盘扩径完成"], ["盾体扩径完成"]),
          processNode("PN-EXPAND-05", "缩径转换", ["盾体扩径完成"], ["缩径转换完成"]),
        ],
        dependencyEdges: [
          {
            edgeId: "edge-01-02",
            fromNodeId: "PN-EXPAND-01",
            toNodeId: "PN-EXPAND-02",
            relationType: "时间先后关系",
            evidence: [sampleEvidence],
          },
          {
            edgeId: "edge-02-03",
            fromNodeId: "PN-EXPAND-02",
            toNodeId: "PN-EXPAND-03",
            relationType: "受力依赖关系",
            evidence: [sampleEvidence],
          },
        ],
      },
      pageMigration ? new Date().toISOString() : NOW,
    );
    const mechanismBody = {
      schemaVersion: "1",
      projectId: PROJECT_ID,
      definitionType: "risk-mechanism",
      validationPolicyRef: versionRef("demo-validation-policy"),
      preparationSnapshotRef: kindRef("identification-preparation-snapshot", "demo-preparation"),
      generatedAt: NOW,
      processModelReleaseRef: {
        kind: "process-model-release",
        reference: processModelReleaseRef.reference,
      },
      mechanisms: [
        {
          mechanismId: "MEC-VDS-017",
          mechanismType: "过挖与地表沉降",
          nodeIds: ["PN-EXPAND-02"],
          stateParameters: ["土仓/泥水压力"],
          monitoringIndicators: ["地表沉降"],
          applicability: {
            constructionMethod: ["变径盾构法"],
            stratumCondition: ["富水软弱地层"],
            engineeringStage: ["变径空间扩挖"],
          },
          preconditions: ["土仓压力不足"],
          triggeringFactors: ["超挖"],
          evolutionPath: ["变形发展"],
          consequences: ["地表沉降超限"],
          evidence: [sampleEvidence, evidenceFor(sourceB.sourceVersionRef, sourceB.segmentIds[0])],
        },
      ],
    };
    const mechanismReleaseRef = await seedGovernanceRelease(
      "risk-mechanism",
      "demo-c32-risk-mechanism",
      mechanismBody,
    );
    const currentMechanismReleaseRef = mechanismHistoryAcceptance
      ? await seedGovernanceRelease(
          "risk-mechanism",
          "demo-c32-risk-mechanism",
          {
            ...mechanismBody,
            mechanisms: [
              { ...mechanismBody.mechanisms[0], triggeringFactors: ["当前发布触发因素"] },
            ],
          },
          "2030-06-03T00:00:00.000Z",
          2,
        )
      : mechanismReleaseRef;
    // structured-scoring-rule 与 applicable-rule-set 不再由 SQL 播种：C19 现在按真实
    // 编制任务、C16 提交与发布链产出这两类定义，C11 冻结准备快照后由 C19 组装适用规则集。
    // 播种行既过不了发布行解析的判别联合，也会与真实发布集在同一 definitionType 上撞出
    // STALE_VERSION，还会让 C19 `resolve` 取到缺少修订元数据的发布集。

    // ---- 关系上下文检索结果播种（C21 登记行 + C04 正文工件） ----
    const relationshipQueryId = "demo-c32-relationship-query";
    const relationshipDigest = sha("demo-c32-relationship-request");
    const relationshipResultRef = kindRef(
      "knowledge-query-result",
      `relationship-query-result:${PROJECT_ID}:${relationshipQueryId}`,
      relationshipDigest,
    );
    const scopeDigest = authorizationScopeDigest(baseAuth);
    const relationshipPayload = {
      schemaVersion: "1",
      projectId: PROJECT_ID,
      queryId: relationshipQueryId,
      actorId: baseAuth.actorId,
      requestedAt: NOW,
      completedAt: NOW,
      inputSnapshotRef: kindRef("identification-input-snapshot", "demo-input-snapshot"),
      workItemRef: kindRef("identification-work-item", "demo-work-item"),
      nodeId: "PN-EXPAND-02",
      policySetRef: kindRef("identification-policy-set", "demo-policy-set"),
      retrievalPolicyRef: versionRef("demo-retrieval-policy"),
      reviewAgentPolicyRef: versionRef("demo-review-agent-policy"),
      releaseBinding: {
        processModelReleaseRef: {
          kind: "knowledge-release",
          reference: processModelReleaseRef.reference,
        },
        processModelPackageDigest: sha("process-model-package"),
        riskMechanismReleaseRef: {
          kind: "knowledge-release",
          reference: mechanismReleaseRef.reference,
        },
        riskMechanismPackageDigest: sha("risk-mechanism-package"),
        retrievalEvidenceBaseReleaseRef: {
          kind: "knowledge-release",
          reference: mechanismReleaseRef.reference,
        },
        retrievalEvidenceBasePackageDigest: sha("evidence-base-package"),
        compositeMemberReleaseRefs: [
          { kind: "knowledge-release", reference: processModelReleaseRef.reference },
          { kind: "knowledge-release", reference: mechanismReleaseRef.reference },
          { kind: "knowledge-release", reference: mechanismReleaseRef.reference },
        ],
      },
      currentNode: {
        nodeId: "PN-EXPAND-02",
        processKind: "变径空间扩挖",
        inputs: ["扩径模块就绪"],
        outputs: ["变径空间成形"],
        stateParameters: ["土仓/泥水压力"],
        monitoringIndicators: ["地表沉降"],
        applicability: {
          constructionMethod: ["变径盾构法"],
          stratumCondition: ["富水软弱地层"],
          engineeringStage: ["变径空间扩挖"],
        },
        evidence: [sampleEvidence],
      },
      neighborNodes: [
        {
          nodeId: "PN-EXPAND-01",
          processKind: "扩径准备",
          edgeId: "edge-01-02",
          relationType: "时间先后关系",
          upstream: true,
          evidence: [sampleEvidence],
        },
      ],
      dependencyEdges: [
        {
          edgeId: "edge-01-02",
          fromNodeId: "PN-EXPAND-01",
          toNodeId: "PN-EXPAND-02",
          relationType: "时间先后关系",
          evidence: [sampleEvidence],
        },
      ],
      mechanisms: [
        {
          mechanismId: "MEC-VDS-017",
          mechanismType: "过挖与地表沉降",
          stateParameters: ["土仓/泥水压力"],
          monitoringIndicators: ["地表沉降"],
          evidence: [sampleEvidence],
        },
      ],
      excludedMechanisms: [{ mechanismId: "MEC-VDS-018", reasonCode: "applicability-mismatch" }],
      authorizationScopeDigest: scopeDigest,
      authorizationContextRef: baseAuth.authorizationContextRef,
      knowledgeQueryResultRef: relationshipResultRef,
    };
    const relationshipArtifactRef = await putJson(
      "demo-browser-relationship-result",
      "identification-relationship-context",
      relationshipPayload,
      governanceAuth,
      "read-project-business-facts",
    );
    const relationshipCommandId = `relationship-query-result-${relationshipQueryId}:register:first`;
    await appRuntime.db
      .insertInto("business.command_receipts")
      .values({
        project_id: PROJECT_ID,
        command_kind: "identification.relationship-query-result.register",
        idempotency_key: relationshipCommandId,
        command_id: relationshipCommandId,
        payload_sha256: relationshipDigest,
        result_ref: JSON.stringify(relationshipArtifactRef),
        audit_entry_id: `relationship-query-result-${relationshipQueryId}:register:audit`,
        actor_ref: baseAuth.actorId,
        authorization_context_ref: JSON.stringify(baseAuth.authorizationContextRef),
        completed_at: NOW,
        created_at: NOW,
      })
      .execute();
    await appRuntime.db
      .insertInto("audit.entries")
      .values({
        audit_entry_id: `relationship-query-result-${relationshipQueryId}:register:audit`,
        project_id: PROJECT_ID,
        action: "identification.relationship-query-result.register",
        target_ref: JSON.stringify(relationshipArtifactRef),
        actor_ref: baseAuth.actorId,
        authorization_context_ref: JSON.stringify(baseAuth.authorizationContextRef),
        version_ref: JSON.stringify(relationshipResultRef.reference),
        occurred_at: NOW,
        recorded_at: NOW,
        command_id: relationshipCommandId,
        idempotency_key: relationshipCommandId,
      })
      .execute();
    await appRuntime.db
      .insertInto("business.identification_context_results")
      .values({
        project_id: PROJECT_ID,
        result_kind: "relationship",
        result_id: relationshipResultRef.reference.entityId,
        result_version_id: relationshipDigest,
        request_digest: relationshipDigest,
        artifact_ref: JSON.stringify(relationshipArtifactRef),
        input_snapshot_ref: JSON.stringify(relationshipPayload.inputSnapshotRef),
        work_item_ref: JSON.stringify(relationshipPayload.workItemRef),
        authorization_scope_digest: scopeDigest,
        actor_ref: baseAuth.actorId,
        authorization_context_ref: JSON.stringify(baseAuth.authorizationContextRef),
        query_id: relationshipQueryId,
        knowledge_query_result_ref: JSON.stringify(relationshipResultRef),
        agent_task_ref: null,
        baseline_query_result_ref: null,
        retrieval_artifact_set_ref: null,
        relationship_query_result_ref: null,
        model_context_artifact_set_ref: null,
        created_at: NOW,
        audit_entry_id: `relationship-query-result-${relationshipQueryId}:register:audit`,
      })
      .execute();

    // ---- C33 识别运行 / 标准化风险记录 / 审批提交播种（合成样本、待甲方复核） ----
    const graphAdapter = createPostgresIdentificationGraphAdapter({
      db: appRuntime.db,
      transactionUnit,
      artifactStore,
      authorization: access,
    });
    const finalizationAdapter = createPostgresRiskCandidateFinalizationAdapter({
      db: appRuntime.db,
      transactionUnit,
    });
    const reviewAudit = createPostgresReviewAuditAdapter({
      db: appRuntime.db,
      transactionUnit,
      access,
    });
    const approval = createPostgresApprovalAdapter({
      db: appRuntime.db,
      transactionUnit,
    });

    const runIdFor = (suffix) => `workflow-run:${PROJECT_ID}:${suffix}`;
    const runVersionFor = (suffix) => sha(`run-version-${suffix}`);
    const groupRefFor = (runId, groupId) =>
      kindRef(
        "identification-group",
        `identification-group:${runId}:${groupId}`,
        sha(`group-${runId}-${groupId}`),
      );

    // 待办由真实审批提交记录承载；历史复核任务仍由既有只读面读取。
    const submitApproval = async (suffix, options) => {
      const approvalPoint =
        options.reviewType === "assessment-scoring"
          ? "scoring-acceptance"
          : "identification-acceptance";
      const commandId = `demo-c33-approval-submit-${suffix}`;
      const branch =
        approvalPoint === "scoring-acceptance"
          ? "risk-assessment.submit-scoring"
          : "risk-identification.accept-groups";
      const authorization = await operatorAuth(commandId, branch);
      const result = await approval.submit({
        projectId: PROJECT_ID,
        commandId,
        idempotencyKey: commandId,
        actorId: authorization.actorId,
        issuedAt: options.issuedAt,
        authorizationContextRef: authorization.authorizationContextRef,
        approvalPoint,
        ...(options.unit ? { unit: options.unit } : {}),
        targetRef: {
          kind: options.targetKind ?? options.reviewType ?? "identification-group",
          reference: {
            entityId: options.targetEntityId,
            versionId: options.targetVersionId ?? "1",
          },
        },
        waitingRunRef: {
          kind: "workflow-run",
          reference: {
            entityId: options.waitingRunEntityId,
            versionId: options.waitingRunVersionId ?? "1",
          },
        },
      });
      if (result.kind !== "succeeded") {
        throw new Error(
          `demo fixture approval submission ${suffix} failed: ${JSON.stringify(result)}`,
        );
      }
      return result.value.submission.approvalSubmissionRef;
    };

    /**
     * 评分复核 UI 夹具（合成样本、待甲方复核）。上下文与候选按 C25 的评分工件媒体类型
     * 写入真实 C04，再经审批写端口登记提交；它们只覆盖页面读/改/退回路径，
     * 不冒充真实 C08 清洗任务或其已接受评分集。
     */
    const createSyntheticScoringReview = async (suffix, { withEvidence }) => {
      const inputSnapshotRef = {
        kind: "assessment-input-snapshot",
        reference: {
          entityId: `synthetic-c03-c25-assessment-input-${suffix}`,
          versionId: "1",
        },
      };
      const evidenceReference = {
        locator: {
          sourceSegmentId: `${sourceA.sourceVersionRef.reference.entityId}-chapter_1-segment_1`,
        },
        sourceVersion: sourceA.sourceVersionRef.reference,
      };
      const modelDeploymentRef = versionRef(`synthetic-c25-scoring-model-${suffix}`);
      const promptTemplateRef = versionRef(`synthetic-c25-scoring-prompt-${suffix}`);
      const toolPolicyRef = versionRef(`synthetic-c25-scoring-tools-${suffix}`);
      const budgetPolicyRef = versionRef(`synthetic-c25-scoring-budget-${suffix}`);
      const rule = {
        ruleId: `synthetic-c25-scoring-rule-${suffix}`,
        applicabilityConditions: {
          constructionMethod: ["synthetic-ui-acceptance"],
          stratumCondition: ["synthetic-ui-acceptance"],
          engineeringStage: ["synthetic-ui-acceptance"],
        },
        indicatorItem: "SYNTH-SCORE-001",
        scoringThresholds: [],
        gradeIntervals: [],
        judgmentRubric: {
          instruction: "合成评分准则：依据冻结证据判断档位，仅用于复核页面验收。",
          allowNumericEstimation: false,
          requireReview: true,
          evidenceRequirements: ["合成证据要求：存在可引用的直接文本依据"],
          levels: [
            { levelId: "medium", description: "合成中档", minScore: 1, maxScore: 3 },
            { levelId: "high", description: "合成高档", minScore: 4, maxScore: 5 },
          ],
        },
        exceptionClauses: [],
        evidenceLocator: evidenceReference.locator,
        ruleVersion: versionRef(`synthetic-c25-scoring-rule-release-${suffix}`),
        reviewStatus: "approved",
      };
      const context = AgentAssessmentScoringContextV1Schema.parse({
        schemaVersion: "1",
        projectId: PROJECT_ID,
        assessmentInputSnapshotRef: inputSnapshotRef,
        riskSummary: "合成评分上下文（UI 验收，待甲方复核），不冒充真实 C08 清洗结果。",
        indicators: [
          {
            indicatorId: "SYNTH-SCORE-001",
            name: "合成评分指标",
            valueKind: "ordinal",
            rule,
          },
        ],
        evidence: withEvidence
          ? [
              {
                evidenceId: "E1",
                evidenceReference,
                text: "合成证据正文：用于验证评分复核页面读取与改分提交。",
              },
            ]
          : [],
        modelDeploymentRef,
        promptTemplateRef,
        toolPolicyRef,
        budgetPolicyRef,
      });
      const scoringAuthorization = await operatorAuth(
        `synthetic-c25-scoring-artifacts-${suffix}`,
        "risk-assessment.evaluate",
      );
      const putScoringArtifact = (artifactId, value) =>
        putBody(
          artifactId,
          "risk-assessment.scoring",
          new TextEncoder().encode(JSON.stringify(value)),
          "application/vnd.riskflow.assessment-scoring+json",
          scoringAuthorization,
          "perform-scoring",
        );
      const contextRef = await putScoringArtifact(
        `synthetic-c25-scoring-context-${suffix}`,
        context,
      );
      const agentTaskRef = {
        kind: "agent-task",
        reference: { entityId: `synthetic-c25-scoring-task-${suffix}`, versionId: "1" },
        taskType: "assessment-scoring",
        triggerMode: "embedded",
        modelDeploymentRef,
        promptTemplateRef,
        toolPolicyRef,
        budgetPolicyRef,
        incrementSchemaRef: versionRef(`synthetic-c25-scoring-increment-${suffix}`),
        validationPolicyRef: versionRef(`synthetic-c25-scoring-validation-${suffix}`),
      };
      const candidateRef = await putScoringArtifact(
        `synthetic-c25-scoring-candidate-${suffix}`,
        AssessmentScoringCandidateV1Schema.parse({
          schemaVersion: "1",
          projectId: PROJECT_ID,
          contextRef,
          assessmentInputSnapshotRef: inputSnapshotRef,
          agentTaskRef,
          items: [
            withEvidence
              ? {
                  indicatorId: "SYNTH-SCORE-001",
                  status: "scored",
                  levelId: "medium",
                  baseScore: 3,
                  evidenceReferences: [evidenceReference],
                  reason: "合成候选：中档判断，供复核者改判。",
                  issues: [],
                  evidenceRequirementsCovered: [0],
                }
              : {
                  indicatorId: "SYNTH-SCORE-001",
                  status: "insufficient-evidence",
                  evidenceReferences: [],
                  reason: "合成候选：缺少可引用资料，需退回补资料。",
                  issues: ["insufficient-evidence"],
                  evidenceRequirementsCovered: [],
                },
          ],
        }),
      );
      const approvalSubmissionRef = await submitApproval(`synthetic-scoring-${suffix}`, {
        reviewType: "assessment-scoring",
        unit,
        targetKind: "content-artifact",
        targetEntityId: candidateRef.reference.entityId,
        targetVersionId: candidateRef.reference.versionId,
        evidenceSnapshotRef: contextRef,
        waitingRunEntityId: `workflow-run:${PROJECT_ID}:synthetic-scoring-${suffix}`,
        issuedAt: withEvidence ? "2030-06-01T10:00:00.000Z" : "2030-06-01T10:10:00.000Z",
      });
      return { contextRef, candidateRef, approvalSubmissionRef };
    };

    const waitingRunId = runIdFor("waiting");
    const waitingRunVersionId = runVersionFor("waiting");
    const waitingPendingGroupRef = groupRefFor(waitingRunId, "group-pending");
    const pendingTaskRef = await submitApproval("pending", {
      targetEntityId: waitingPendingGroupRef.reference.entityId,
      targetVersionId: waitingPendingGroupRef.reference.versionId,
      waitingRunEntityId: waitingRunId,
      waitingRunVersionId,
      issuedAt: "2030-06-01T09:05:00.000Z",
    });
    // 同一目标的新提交取代旧版本，只有 v2 留在待决定队列，v1 保留历史详情。
    const staleTargetEntityId = `identification-group:${PROJECT_ID}:stale-target`;
    const staleTaskRefV1 = await submitApproval("stale-v1", {
      targetEntityId: staleTargetEntityId,
      targetVersionId: "1",
      waitingRunEntityId: runIdFor("stale-w1"),
      issuedAt: "2030-06-01T07:00:00.000Z",
    });
    const freshTaskRefV2 = await submitApproval("stale-v2", {
      targetEntityId: staleTargetEntityId,
      targetVersionId: "2",
      waitingRunEntityId: runIdFor("stale-w2"),
      issuedAt: "2030-06-01T07:10:00.000Z",
    });
    const batchTaskRef1 = await submitApproval("batch-1", {
      targetEntityId: `identification-group:${PROJECT_ID}:batch-target-1`,
      waitingRunEntityId: runIdFor("batch-w1"),
      issuedAt: "2030-06-01T07:20:00.000Z",
    });
    const batchTaskRef2 = await submitApproval("batch-2", {
      targetEntityId: `identification-group:${PROJECT_ID}:batch-target-2`,
      waitingRunEntityId: runIdFor("batch-w2"),
      issuedAt: "2030-06-01T07:30:00.000Z",
    });
    // viewer 降级证据专用：保持 pending，viewer 的决定提交必须失败闭合（无 decide 分支）。
    const viewerTaskRef = await submitApproval("viewer-denied", {
      targetEntityId: `identification-group:${PROJECT_ID}:viewer-target`,
      waitingRunEntityId: runIdFor("viewer-w"),
      issuedAt: "2030-06-01T07:40:00.000Z",
    });

    // 待办读取审批提交，搜索读取历史复核任务，各准备超过一页的数据。
    const ch9PagedApprovalSubmissions = [];
    let historicalReview;
    if (searchDockAcceptance) {
      const { seedReviewTask } =
        await import("../../../../packages/adapters/test/review-audit/fixture.ts");
      for (let index = 0; index < 24; index += 1) {
        const suffix = `ch9-page-${String(index).padStart(2, "0")}`;
        const targetEntityId = `identification-group:${PROJECT_ID}:ch9-page-${index}`;
        const waitingRunEntityId = runIdFor(suffix);
        const issuedAt = new Date(
          Date.parse("2030-06-01T07:50:00.000Z") + index * 1_000,
        ).toISOString();
        ch9PagedApprovalSubmissions.push(
          await submitApproval(suffix, { targetEntityId, waitingRunEntityId, issuedAt }),
        );
        const { reviewTaskRef } = await seedReviewTask(
          { postgres: { adminPool: adminRuntime.pool } },
          {
            projectId: PROJECT_ID,
            suffix,
            reviewType: "identification-group",
            target: kindRef("identification-group", targetEntityId),
            waitingRunRef: kindRef("workflow-run", waitingRunEntityId),
            requestedAt: issuedAt,
          },
        );
        historicalReview ??= reviewTaskRef.reference;
      }
    }

    // C04 正文写入与生产读侧共用同一 body-write 派生调用身份（真实授权接缝）。
    const putGraphBody = async (artifactId, body) => {
      const authorization = await operatorAuth(
        identificationGraphReadInvocationIdV1({
          operation: "body-write",
          projectId: PROJECT_ID,
          targetId: artifactId,
        }),
        "risk-identification.plan",
      );
      return graphAdapter.putBody({
        projectId: PROJECT_ID,
        actorId: authorization.actorId,
        commandId: `demo-c33-put-${artifactId}`,
        issuedAt: NOW,
        artifactId,
        body: IdentificationGraphArtifactBodyV1Schema.parse(body),
        authorization,
      });
    };

    const graphRowFor = (input) => {
      const base = {
        schemaVersion: "1",
        projectId: PROJECT_ID,
        resultId: input.resultId,
        resultVersionId: sha(`result-version-${input.suffix}`),
        runId: input.runId,
        runVersionId: input.runVersionId,
        commandId: `demo-c33-${input.suffix}`,
        idempotencyKey: `demo-c33-idempotency-${input.suffix}`,
        requestDigest: sha(`demo-c33-request-${input.suffix}`),
        artifactRef: input.artifactRef,
        authorizationScopeDigest: scopeDigest,
        actorRef: baseAuth.actorId,
        authorizationContextRef: baseAuth.authorizationContextRef,
        validAt: input.validAt,
        recordedAt: input.validAt,
        persistedAt: input.validAt,
        auditEntryId: `demo-c33-${input.suffix}:audit`,
      };
      switch (input.kind) {
        case "input-snapshot":
          return IdentificationGraphResultRowV1Schema.parse({
            ...base,
            resultKind: "input-snapshot",
            parentRunRef: input.parentRunRef,
            preparationSnapshotRef: identificationPreparationSnapshotRef,
            inputSnapshotRef: input.inputSnapshotRef,
          });
        case "work-plan":
          return IdentificationGraphResultRowV1Schema.parse({
            ...base,
            resultKind: "work-plan",
            parentRunRef: kindRef(
              "workflow-run",
              `risk-flow-run:${PROJECT_ID}`,
              sha("parent-version"),
            ),
            inputSnapshotRef: input.inputSnapshotRef,
            workPlanRef: input.workPlanRef,
          });
        case "stage-result":
          return IdentificationGraphResultRowV1Schema.parse({
            ...base,
            resultKind: "stage-result",
            workPlanRef: input.workPlanRef,
            stageResultRef: input.stageResultRef,
          });
        case "run-state":
          return IdentificationGraphResultRowV1Schema.parse({
            ...base,
            resultKind: "run-state",
          });
        default:
          throw new Error(`unknown graph row kind ${input.kind}`);
      }
    };

    const registerGraphRows = async (rows, commandId) => {
      const normalized = rows.map((row) =>
        IdentificationGraphResultRowV1Schema.parse({
          ...row,
          commandId,
          auditEntryId: `${commandId}:audit`,
        }),
      );
      const head = normalized[0];
      await transactionUnit.execute(
        {
          projectId: PROJECT_ID,
          commandKind: "identification-graph-result-register",
          commandId,
          idempotencyKey: commandId,
          payload: { fixture: "合成样本、待甲方复核" },
          actorRef: baseAuth.actorId,
          authorizationContextRef: baseAuth.authorizationContextRef,
          issuedAt: NOW,
        },
        async (context) => {
          const outcome = await graphAdapter.registerResults(
            { rows: normalized, occurredAt: NOW },
            context,
          );
          if (outcome.kind !== "registered") {
            throw new Error("demo fixture graph row seeding failed");
          }
          return {
            resultRef: head.artifactRef,
            audit: {
              auditEntryId: `${commandId}:audit`,
              projectId: PROJECT_ID,
              action: "identification-graph-result-register",
              targetRef: head.artifactRef,
              actorRef: baseAuth.actorId,
              authorizationContextRef: baseAuth.authorizationContextRef,
              occurredAt: NOW,
              recordedAt: NOW,
              version: { entityId: head.resultId, versionId: head.resultVersionId },
              commandId,
              idempotencyKey: commandId,
            },
            events: [],
          };
        },
      );
    };

    const runStateBody = (runId, runVersionId, stage, status, workItemRef, extra = {}) => ({
      bodyKind: "run-state",
      runState: IdentificationGraphRunStateV1Schema.parse({
        schemaVersion: "1",
        runId,
        runVersionId,
        stage,
        status,
        completedWorkItemRefs: [],
        pendingWorkItemRefs: [workItemRef],
        validatedCandidateSetRefs: [],
        failedWorkItemRefs: [],
        acceptedRiskRecordRefs: [],
        rejectedGroupRefs: [],
        pendingGroupRefs: [],
        ...extra,
      }),
    });

    // 完整运行：工作计划 + I1/I3/I5/I7 阶段正文 + 验收路由集 + 两条记录（自动/人工）+ run-state。
    const completedSuffix = "completed";
    const completedRunId = runIdFor(completedSuffix);
    const completedRunVersionId = runVersionFor(completedSuffix);
    const completedRunRef = kindRef("workflow-run", completedRunId, completedRunVersionId);
    const completedValidAt = "2030-06-01T08:00:00.000Z";
    const workPlanRef = kindRef(
      "identification-work-plan",
      `identification-work-plan:${completedRunId}`,
      sha("work-plan-request-completed"),
    );
    const inputSnapshotRef = kindRef(
      "identification-input-snapshot",
      `identification-input-snapshot:${completedRunId}`,
      sha("input-snapshot-request-completed"),
    );
    const workItemRef = kindRef(
      "identification-work-item",
      `identification-work-item:${completedRunId}:PN-EXPAND-02`,
      sha("work-item-request-completed"),
    );
    const completedAgentTaskRef = {
      kind: "agent-task",
      reference: versionRef("demo-c33-agent-task-completed"),
      taskType: "retrieval-review",
      triggerMode: "embedded",
      modelDeploymentRef: versionRef("demo-model-deployment"),
      promptTemplateRef: versionRef("demo-prompt-template"),
      toolPolicyRef: versionRef("demo-tool-policy"),
      budgetPolicyRef: versionRef("demo-budget-policy"),
      incrementSchemaRef: versionRef("demo-increment-schema"),
      validationPolicyRef: versionRef("demo-validation-policy"),
    };
    const acceptedGroupRef = groupRefFor(completedRunId, "group-accepted");
    const reviewedGroupRef = groupRefFor(completedRunId, "group-reviewed");
    const rejectedGroupRef = groupRefFor(completedRunId, "group-rejected");
    const completedSubmission = await submitApproval("completed-reviewed", {
      targetEntityId: reviewedGroupRef.reference.entityId,
      targetVersionId: reviewedGroupRef.reference.versionId,
      waitingRunEntityId: completedRunId,
      waitingRunVersionId: completedRunVersionId,
      issuedAt: completedValidAt,
    });
    const approvalId = "demo-completed-approval";
    const manager = await authorize(
      viewerSession.sessionToken,
      approvalId,
      "risk-identification.approve-acceptance",
    );
    const approved = await approval.decide({
      projectId: PROJECT_ID,
      commandId: approvalId,
      idempotencyKey: approvalId,
      actorId: manager.actorId,
      authorizationContextRef: manager.authorizationContextRef,
      issuedAt: completedValidAt,
      approvalSubmissionRef: completedSubmission,
      targetRef: reviewedGroupRef,
      decision: { reviewType: "identification-group", kind: "approve-unchanged" },
    });
    if (approved.kind !== "succeeded") throw new Error("识别审批夹具决定失败 " + approved.code);
    const approvalDecisionRef = approved.value.decision.approvalDecisionRef;
    const recordAutoRef = kindRef(
      "standardized-risk-record",
      `risk-record:${completedRunId}:record-auto`,
      "1",
    );
    const recordReviewRef = kindRef(
      "standardized-risk-record",
      `risk-record:${completedRunId}:record-review`,
      "1",
    );
    const routeDecisionRef = kindRef(
      "route-decision",
      `route-decision:${completedRunId}:group-accepted`,
      sha("route-decision-completed"),
    );
    const routeSetRef = kindRef(
      "acceptance-route-set",
      `acceptance-route-set:${completedRunId}`,
      sha("route-set-completed"),
    );
    const mergePlanRef = kindRef(
      "merge-plan",
      `merge-plan:${completedRunId}`,
      sha("merge-plan-completed"),
    );
    const confidenceFixture = (value) => ({
      value,
      basis: [
        { source: "model-confidence", available: true, value, weight: 1, contribution: value },
        { source: "rule-consistency", available: true, value, weight: 1, contribution: value },
        {
          source: "simulation-constraint",
          available: true,
          value,
          weight: 1,
          contribution: value,
        },
        { source: "multi-source-merge", available: true, value, weight: 1, contribution: value },
      ],
      policyRef: versionRef("demo-confidence-policy"),
      missingBasisBehavior: "block",
      roundingDecimals: 4,
    });

    const planArtifactRef = await putGraphBody(`demo-c33-body-plan-${completedSuffix}`, {
      bodyKind: "work-plan",
      workPlan: {
        schemaVersion: "1",
        projectId: PROJECT_ID,
        workPlanRef,
        inputSnapshotRef,
        inputSnapshot: IdentificationInputSnapshotV1Schema.parse({
          schemaVersion: "1",
          preparationSnapshotRef: kindRef(
            "identification-preparation-snapshot",
            "demo-preparation",
          ),
          processModelReleaseRef: kindRef(
            "process-model-release",
            processModelReleaseRef.reference.entityId,
            processModelReleaseRef.reference.versionId,
          ),
          riskMechanismReleaseRef: kindRef(
            "risk-mechanism-release",
            mechanismReleaseRef.reference.entityId,
            mechanismReleaseRef.reference.versionId,
          ),
          retrievalEvidenceBaseReleaseRef: kindRef(
            "retrieval-evidence-base-release",
            mechanismReleaseRef.reference.entityId,
            mechanismReleaseRef.reference.versionId,
          ),
          identificationPolicySetRef: kindRef("identification-policy-set", "demo-policy-set"),
          retrievalPolicyRef: versionRef("demo-retrieval-policy"),
          retrievalReviewAgentPolicyRef: versionRef("demo-review-agent-policy"),
          repairPolicyRef: versionRef("demo-repair-policy"),
          confidencePolicyRef: versionRef("demo-confidence-policy"),
          forcedReviewPolicyRef: versionRef("demo-forced-review-policy"),
          retryPolicyRef: versionRef("demo-retry-policy"),
          modelDeploymentRef: versionRef("demo-model-deployment"),
          promptTemplateRef: versionRef("demo-prompt-template"),
          authorizationContextRef: baseAuth.authorizationContextRef,
          auditTrailRef: kindRef("audit-trail", `audit-trail:${completedRunId}`),
          createdBy: baseAuth.actorId,
          createdAt: completedValidAt,
        }),
        workItems: [
          {
            schemaVersion: "1",
            workItemRef,
            nodeId: "PN-EXPAND-02",
            spatialScopeRefs: [businessSpatialScopeRef],
            sourceVersionRefs: [sourceA.sourceVersionRef],
            sourceSegmentSetRefs: [sourceA.sourceSegmentSetRef],
            frozenQueryText: "PN-EXPAND-02 冻结查询依据",
          },
        ],
        excludedWorkItems: [],
      },
    });

    const stageBodies = [
      { stage: "I1", body: { stage: "I1", resultKind: "ready", inputSnapshotRef } },
      {
        stage: "I3",
        body: {
          stage: "I3",
          retrievalArtifactSetRefs: [],
          agentTaskRefs: [completedAgentTaskRef],
          failedWorkItemRefs: [],
        },
      },
      {
        stage: "I5",
        body: {
          stage: "I5",
          validatedCandidateSetRef: kindRef(
            "validated-candidate-set",
            `validated-candidate-set:${completedRunId}:PN-EXPAND-02`,
            sha("validated-completed"),
          ),
          reviewTaskRefs: [],
        },
      },
      {
        stage: "I7",
        body: {
          stage: "I7",
          acceptanceRouteSetRef: routeSetRef,
          approvalSubmissionRefs: [completedSubmission],
        },
      },
    ];
    const stageRows = [];
    for (const { stage, body } of stageBodies) {
      const stageResultRef = kindRef(
        "stage-result",
        `stage-result:${completedRunId}:${stage}`,
        sha(`stage-result-completed-${stage}`),
      );
      const artifactRef = await putGraphBody(`demo-c33-body-stage-${completedSuffix}-${stage}`, {
        bodyKind: "stage-result",
        stageResult: {
          schemaVersion: "1",
          runRef: completedRunRef,
          recordedAt: completedValidAt,
          ...body,
        },
      });
      stageRows.push(
        graphRowFor({
          kind: "stage-result",
          suffix: `completed-stage-${stage}`,
          runId: completedRunId,
          runVersionId: completedRunVersionId,
          artifactRef,
          validAt: completedValidAt,
          resultId: stageResultRef.reference.entityId,
          workPlanRef,
          stageResultRef,
        }),
      );
    }

    // 验收路由集正文走 C04（C22 写入语义），登记行走既有 C22 适配器。
    const routeSet = AcceptanceRouteSetV1Schema.parse({
      schemaVersion: "1",
      projectId: PROJECT_ID,
      workPlanRef,
      identificationRunRef: completedRunRef,
      inputSnapshotRef,
      policySetRef: kindRef("identification-policy-set", "demo-policy-set"),
      mergePlanRef,
      confidencePolicyRef: versionRef("demo-confidence-policy"),
      forcedReviewPolicyRef: versionRef("demo-forced-review-policy"),
      routes: [
        {
          routeKind: "automatic",
          groupId: "group-accepted",
          groupVersionId: acceptedGroupRef.reference.versionId,
          groupRef: acceptedGroupRef,
          compositeConfidence: confidenceFixture(0.8),
          routeDecisionRef,
        },
        {
          routeKind: "review",
          groupId: "group-reviewed",
          groupVersionId: reviewedGroupRef.reference.versionId,
          groupRef: reviewedGroupRef,
          compositeConfidence: confidenceFixture(0.5),
          approvalSubmissionRef: completedSubmission,
          waitingRunRef: completedRunRef,
          validationSnapshotRef: kindRef(
            "validation-snapshot",
            `validation-snapshot:${completedRunId}`,
          ),
          evidenceSnapshotRef: kindRef("evidence-snapshot", `evidence-snapshot:${completedRunId}`),
          reviewPolicyRef: versionRef("demo-review-policy"),
          forcedReviewReasonCode: "below-confidence-threshold",
        },
      ],
      authorizationScopeDigest: scopeDigest,
      authorizationContextRef: baseAuth.authorizationContextRef,
      routedAt: completedValidAt,
    });
    const routeSetAuth = await operatorAuth(
      "demo-c33-route-set",
      "risk-identification.accept-groups",
    );
    const routeSetArtifactRef = await putJson(
      `demo-c33-body-route-set-${completedSuffix}`,
      RISK_CANDIDATE_FINALIZATION_PURPOSE_CODES_V1.acceptanceRouteSet,
      routeSet,
      routeSetAuth,
      "start-identification",
    );
    const routeSetRow = RiskCandidateFinalizationResultRowV1Schema.parse({
      schemaVersion: "1",
      commandId: "demo-c33-route-set-row",
      projectId: PROJECT_ID,
      resultId: routeSetRef.reference.entityId,
      resultVersionId: routeSetRef.reference.versionId,
      requestDigest: sha("route-set-request-completed"),
      artifactRef: routeSetArtifactRef,
      inputSnapshotRef,
      authorizationScopeDigest: scopeDigest,
      actorRef: baseAuth.actorId,
      authorizationContextRef: baseAuth.authorizationContextRef,
      resultKind: "acceptance-route-set",
      workPlanRef,
      mergePlanRef,
      acceptanceRouteSetRef: routeSetRef,
    });
    await transactionUnit.execute(
      {
        projectId: PROJECT_ID,
        commandKind: "identification.accept-groups",
        commandId: "demo-c33-route-set-row",
        idempotencyKey: "demo-c33-route-set-row",
        payload: { fixture: "合成样本、待甲方复核" },
        actorRef: baseAuth.actorId,
        authorizationContextRef: baseAuth.authorizationContextRef,
        issuedAt: NOW,
      },
      async (context) => {
        const outcome = await finalizationAdapter.registerResults(
          { rows: [routeSetRow], occurredAt: completedValidAt },
          context,
        );
        if (outcome.kind !== "registered") {
          throw new Error("demo fixture route set seeding failed");
        }
        return {
          resultRef: routeSetRef,
          audit: {
            auditEntryId: "demo-c33-route-set-row:audit",
            projectId: PROJECT_ID,
            action: "identification.accept-groups",
            targetRef: routeSetRef,
            actorRef: baseAuth.actorId,
            authorizationContextRef: baseAuth.authorizationContextRef,
            occurredAt: completedValidAt,
            recordedAt: completedValidAt,
            version: routeSetRef.reference,
            commandId: "demo-c33-route-set-row",
            idempotencyKey: "demo-c33-route-set-row",
          },
          events: [],
        };
      },
    );

    // 标准化风险记录：自动路线与人工复核路线各一条，经既有 C22 写入路径入库。
    const insertRecord = async (suffix, input) => {
      const write = StandardizedRiskRecordWriteV1Schema.parse({
        riskRecordId: input.recordRef.reference.entityId,
        versionId: input.recordRef.reference.versionId,
        riskRecordRef: input.recordRef,
        rowId: `row-${suffix}`,
        idempotencyKey: `identification.accept-groups:${suffix}`,
        requestDigest: sha(`record-request-${suffix}`),
        projectId: PROJECT_ID,
        workPlanRef,
        identificationRunRef: completedRunRef,
        inputSnapshotRef,
        mergePlanRef,
        ...input.decisionRef,
        groupId: input.groupId,
        groupVersionId: input.groupRef.reference.versionId,
        groupRef: input.groupRef,
        representativeCandidateRefs: [
          kindRef(
            "content-artifact",
            `candidate-artifact-${suffix}`,
            `sha256:${sha(`candidate-${suffix}`)}`,
          ),
        ],
        sourceSegmentIds: input.sourceSegmentIds,
        mechanismEntryIds: input.mechanismEntryIds,
        // 空间范围、来源版本与证据并集在登记时定型（schema 要求），取值来自本条记录
        // 自己已登记的资料事实，不按当前资料反推，也不跨记录借用。
        spatialScopeRefs: input.spatialScopeRefs,
        sourceVersionRefs: input.sourceVersionRefs,
        evidenceReferences: input.evidenceReferences,
        authorizationScopeDigest: scopeDigest,
        authorizationContextRef: baseAuth.authorizationContextRef,
        actorRef: baseAuth.actorId,
        commandId: `demo-c33-record-${suffix}`,
        occurredAt: input.occurredAt,
      });
      const envelope = StandardizedRiskRecordEnvelopeSchema.parse({
        riskRecordId: input.recordRef.reference.entityId,
        placement: input.placement,
        record: {
          processNodeId: input.processNodeId,
          riskSource: input.riskSource,
          riskFactor: input.riskFactor,
          riskEvent: input.riskEvent,
          riskElementRelations: input.riskElementRelations,
          evidenceLocator: { sourceSegmentId: input.sourceSegmentIds[0] },
          modelConfidence: input.modelConfidence,
        },
        riskMechanismEntryIds: input.mechanismEntryIds,
        sourceIds: input.sourceSegmentIds,
        compositeConfidence: {
          value: input.compositeValue,
          basis: ["model-confidence"],
        },
        version: {
          reference: {
            entityId: input.recordRef.reference.entityId,
            versionId: input.recordRef.reference.versionId,
          },
          effectivePeriod: { validFrom: input.occurredAt },
          systemTime: { recordedAt: input.occurredAt },
        },
        audit: {
          actorId: baseAuth.actorId,
          action: "identification.accept-groups",
          recordedAt: input.occurredAt,
        },
      });
      const commandId = `demo-c33-record-${suffix}`;
      await transactionUnit.execute(
        {
          projectId: PROJECT_ID,
          commandKind: "identification.accept-groups",
          commandId,
          idempotencyKey: commandId,
          payload: { fixture: "合成样本、待甲方复核", recordIds: [write.riskRecordId] },
          actorRef: baseAuth.actorId,
          authorizationContextRef: baseAuth.authorizationContextRef,
          issuedAt: NOW,
        },
        async (context) => {
          const outcome = await finalizationAdapter.insertRecords(
            { rows: [write], records: [envelope], occurredAt: input.occurredAt },
            context,
          );
          if (outcome.kind !== "inserted") {
            throw new Error(`demo fixture record ${suffix} seeding failed`);
          }
          return {
            resultRef: input.recordRef,
            audit: {
              auditEntryId: `${commandId}:audit`,
              projectId: PROJECT_ID,
              action: "identification.accept-groups",
              targetRef: input.recordRef,
              actorRef: baseAuth.actorId,
              authorizationContextRef: baseAuth.authorizationContextRef,
              occurredAt: input.occurredAt,
              recordedAt: input.occurredAt,
              version: input.recordRef.reference,
              commandId,
              idempotencyKey: commandId,
            },
            events: [],
          };
        },
      );
    };
    const acceptedRecordInput = {
      recordRef: recordAutoRef,
      decisionRef: { routeDecisionRef },
      groupId: "group-accepted",
      groupRef: acceptedGroupRef,
      processNodeId: "PN-EXPAND-02",
      riskSource: "变径扩挖土仓压力",
      riskFactor: "土仓压力不足",
      riskEvent: "过挖导致地表沉降超限",
      riskElementRelations: [
        { sourceElement: "土仓压力", relation: "诱发", targetElement: "地表沉降" },
      ],
      sourceSegmentIds: [sourceA.segmentIds[0]],
      mechanismEntryIds: ["MEC-VDS-017"],
      spatialScopeRefs: [pageMigration ? businessSpatialScopeRef : spatialScopeRef],
      sourceVersionRefs: [sourceA.sourceVersionRef],
      evidenceReferences: [sampleEvidence],
      modelConfidence: 0.8,
      compositeValue: 0.8,
      occurredAt: "2030-06-01T08:10:00.000Z",
    };
    // 第二条记录的人工验收路线 + 证据跨共享/受限两资料（A 段 2 可读、B 段 1 仅脱敏定位）。
    await insertRecord("record-review", {
      recordRef: recordReviewRef,
      decisionRef: { approvalDecisionRef },
      groupId: "group-reviewed",
      groupRef: reviewedGroupRef,
      processNodeId: "PN-EXPAND-03",
      riskSource: "刀盘扩径作业",
      riskFactor: "扩径刀具磨损",
      riskEvent: "刀盘扩径卡顿导致围岩扰动",
      riskElementRelations: [
        { sourceElement: "刀具磨损", relation: "加剧", targetElement: "围岩扰动" },
      ],
      // 资料 B 仅系统管理员可见，这条记录因此只对管理员可读；证据抽屉的受限脱敏态由此而来。
      sourceSegmentIds: [sourceA.segmentIds[1], sourceB.segmentIds[0]],
      mechanismEntryIds: ["MEC-VDS-017"],
      spatialScopeRefs: [spatialScopeRef],
      sourceVersionRefs: [sourceA.sourceVersionRef, sourceB.sourceVersionRef],
      evidenceReferences: [
        evidenceFor(sourceA.sourceVersionRef, sourceA.segmentIds[1]),
        evidenceFor(sourceB.sourceVersionRef, sourceB.segmentIds[0]),
      ],
      modelConfidence: 0.55,
      compositeValue: 0.5,
      occurredAt: "2030-06-01T08:20:00.000Z",
    });

    const completedRunStateArtifactRef = await putGraphBody(
      `demo-c33-body-run-state-${completedSuffix}`,
      runStateBody(completedRunId, completedRunVersionId, "I9", "completed", workItemRef, {
        completedWorkItemRefs: [workItemRef],
        pendingWorkItemRefs: [],
        acceptedRiskRecordRefs: [recordAutoRef, recordReviewRef],
        pendingGroupRefs: [],
        rejectedGroupRefs: [rejectedGroupRef],
        acceptedRouteSetRef: routeSetRef,
        resultRef: kindRef(
          "identification-run-result",
          `identification-run-result:${completedRunId}`,
          sha("run-result-completed"),
        ),
      }),
    );
    await registerGraphRows(
      [
        graphRowFor({
          kind: "work-plan",
          suffix: "completed-plan",
          runId: completedRunId,
          runVersionId: completedRunVersionId,
          artifactRef: planArtifactRef,
          validAt: completedValidAt,
          resultId: workPlanRef.reference.entityId,
          workPlanRef,
          inputSnapshotRef,
        }),
        ...stageRows,
        graphRowFor({
          kind: "run-state",
          suffix: "completed-run-state",
          runId: completedRunId,
          runVersionId: completedRunVersionId,
          artifactRef: completedRunStateArtifactRef,
          validAt: completedValidAt,
          resultId: "result-run-state-completed",
        }),
      ],
      "demo-c33-register-completed",
    );

    // 等待审批运行（I5 暂停，指向待决定审批提交）与可重试失败运行（I3 基础设施失败）。
    const waitingWorkItemRef = kindRef(
      "identification-work-item",
      `identification-work-item:${waitingRunId}:PN-EXPAND-02`,
      sha("work-item-request-waiting"),
    );
    const waitingArtifactRef = await putGraphBody(
      "demo-c33-body-run-state-waiting",
      runStateBody(waitingRunId, waitingRunVersionId, "I5", "waiting", waitingWorkItemRef, {
        pendingGroupRefs: [waitingPendingGroupRef],
        lastWaitingRef: {
          kind: "human-review",
          approvalSubmissionRef: pendingTaskRef,
          groupRef: waitingPendingGroupRef,
        },
      }),
    );
    await registerGraphRows(
      [
        graphRowFor({
          kind: "run-state",
          suffix: "run-state-waiting",
          runId: waitingRunId,
          runVersionId: waitingRunVersionId,
          artifactRef: waitingArtifactRef,
          validAt: "2030-06-01T09:00:00.000Z",
          resultId: "result-run-state-waiting",
        }),
      ],
      "demo-c33-register-waiting",
    );
    const failedRunId = runIdFor("failed");
    const failedRunVersionId = runVersionFor("failed");
    const failedArtifactRef = await putGraphBody(
      "demo-c33-body-run-state-failed",
      runStateBody(
        failedRunId,
        failedRunVersionId,
        "I3",
        "retryable-failure",
        kindRef(
          "identification-work-item",
          `identification-work-item:${failedRunId}:PN-EXPAND-02`,
          sha("work-item-request-failed"),
        ),
        {
          lastErrorRef: kindRef(
            "workflow-error",
            "identification-graph-workflow-error:I3:RETRYABLE_INFRASTRUCTURE_FAILURE",
            "v1",
          ),
        },
      ),
    );
    await registerGraphRows(
      [
        graphRowFor({
          kind: "run-state",
          suffix: "run-state-failed",
          runId: failedRunId,
          runVersionId: failedRunVersionId,
          artifactRef: failedArtifactRef,
          validAt: "2030-06-01T10:00:00.000Z",
          resultId: "result-run-state-failed",
        }),
      ],
      "demo-c33-register-failed",
    );
    if (dashboardAcceptance) {
      const rows = [];
      for (let index = 0; index < 51; index += 1) {
        const suffix = `dashboard-run-${String(index).padStart(2, "0")}`;
        const runId = runIdFor(suffix);
        const runVersionId = runVersionFor(suffix);
        const artifactRef = await putGraphBody(
          `body-${suffix}`,
          runStateBody(runId, runVersionId, "I9", "completed", workItemRef, {
            pendingWorkItemRefs: [],
          }),
        );
        rows.push(
          graphRowFor({
            kind: "run-state",
            suffix,
            runId,
            runVersionId,
            artifactRef,
            validAt: "2030-06-01T07:00:00.000Z",
            resultId: `result-${suffix}`,
          }),
        );
      }
      await registerGraphRows(rows, "demo-dashboard-register-runs");
    }

    // ---- HTTP：C32 只读端口 + 既有查询端口 + demo 静态资源同源挂载 ----
    /**
     * 真实 PostgreSQL checkpointer（design D-11）。用独立的 checkpointer 角色连接，
     * 与应用角色分离；契约引用校验在本装配内恒真——评估与风险流程的图状态引用都由
     * 所属注册表在同一事务内复验，检查点层不重复做一次弱校验。
     */
    const checkpointer = await setupPostgresCheckpointer({
      ...roleConfig("riskflow_checkpointer_login"),
    });
    closeables.push(() => checkpointer.end());

    const workflow = createPostgresWorkflowAdapter({
      db: appRuntime.db,
      transactionUnit,
      artifactStore,
      authorization: access,
    });
    // ---- C35 报告导出服务（design D-09）：投影 → 报告服务 → 投影 ----
    //
    // 导出服务要经所属投影的 `resultRead` 读页，而投影又要注入导出服务才能实现
    // `projection.export`：这是同属一个组合根的循环依赖。按生产适配器测试同一解法拆成两步：
    // 先建不带导出的读投影只为取得 `resultRead`，再建注入导出服务的最终投影。
    // 两个投影共享同一个 `db`、同一个 `registrationStore` 与同一套工件，没有第二份事实。
    const authorizeResource = createRegisteredResourceAuthorizerV1(access);
    const projectionStores = {
      engineeringResults: createEngineeringResultReader({
        access,
        resolvers: {
          resolveReadQuery: registry.resolveReadQuery.bind(registry),
          resolveSnapshotQuery: monitoringStore.resolveSnapshotQuery.bind(monitoringStore),
        },
      }),
      db: appRuntime.db,
      registrationStore: workflow.registrationStore,
      bodies: workflow.bodies,
      authorizeResource,
      authorization: access,
      riskRecordTrace: createPostgresRiskRecordTraceReader({
        db: appRuntime.db,
        authorization: access,
      }),
    };
    const projectionReader = createPostgresWorkflowProjection(projectionStores);
    const reportExport = createPostgresReportExport({
      db: appRuntime.db,
      transactionUnit,
      artifactStore,
      registrationStore: workflow.registrationStore,
      resultRead: projectionReader.authorizedResultRead,
      authorization: access,
      authorizeResource,
      // 导出策略由部署冻结：缺省空集合＝无导出能力，这里显式登记合成策略（待甲方复核）。
      exportPolicies: [DEMO_REPORT_EXPORT_POLICY],
    });
    const projection = createPostgresWorkflowProjection({
      ...projectionStores,
      reportExport: { exportReport: reportExport.exportReport },
    });

    // C33 追溯链边播种：记录 → 评估 → 预警 → 处置 → 偏差 → 校准（真实登记行；
    // 读取仍受投影复验接缝约束，未通过复验时页面失败闭合）。投影按查询登记时点截断
    // 已成立事实，夹具事实的登记时点必须早于页面真实请求时点，故不用未来时钟 NOW。
    const chainRecordedAt = "2026-06-01T00:00:00.000Z";
    const registerProjectionLink = async (linkSuffix, fromRef, toRef, relation, sourceStage) => {
      const commandId = `demo-c33-link-${linkSuffix}`;
      await transactionUnit.execute(
        {
          projectId: PROJECT_ID,
          commandKind: "workflow.register-link",
          commandId,
          idempotencyKey: commandId,
          payload: { linkId: linkSuffix, fixture: "合成样本、待甲方复核" },
          actorRef: baseAuth.actorId,
          authorizationContextRef: baseAuth.authorizationContextRef,
          issuedAt: NOW,
          runId: completedRunId,
        },
        async (context) => {
          await workflow.registrationStore.registerLink(
            {
              link: {
                schemaVersion: "1",
                projectId: PROJECT_ID,
                linkId: `demo-c33-link-${linkSuffix}`,
                runId: completedRunId,
                fromRef,
                toRef,
                relation,
                sourceStage,
                stageResultRef: {
                  kind: "stage-result",
                  reference: { entityId: `${linkSuffix}:stage`, versionId: "1" },
                },
                authorizationContextRef: baseAuth.authorizationContextRef,
                authorizationScopeDigest: scopeDigest,
                actorRef: baseAuth.actorId,
                recordedAt: chainRecordedAt,
                auditEntryId: `${commandId}:audit`,
              },
            },
            context,
          );
          return {
            resultRef: completedRunRef,
            audit: {
              auditEntryId: `${commandId}:audit`,
              projectId: PROJECT_ID,
              action: "workflow.register-link",
              targetRef: completedRunRef,
              actorRef: baseAuth.actorId,
              authorizationContextRef: baseAuth.authorizationContextRef,
              occurredAt: NOW,
              recordedAt: NOW,
              version: completedRunRef.reference,
              commandId,
              idempotencyKey: commandId,
              runId: completedRunId,
            },
            events: [],
          };
        },
      );
    };
    const chainRef = (kind, entityId) => kindRef(kind, entityId, "1");
    const assessmentRef = chainRef(
      "risk-assessment-record",
      `risk-assessment-record:${completedRunId}:1`,
    );
    const warningRef = chainRef("warning-record", `warning-record:${completedRunId}:1`);
    const recommendationRef = chainRef(
      "response-recommendation",
      `response-recommendation:${completedRunId}:1`,
    );
    const deviationRef = chainRef("deviation-record", `deviation-record:${completedRunId}:1`);
    const calibrationRef = chainRef(
      "calibration-suggestion",
      `calibration-suggestion:${completedRunId}:1`,
    );
    await registerProjectionLink(
      "risk-assessment",
      recordAutoRef,
      assessmentRef,
      "risk-assessment",
      "assessment",
    );
    if (tracePaginationAcceptance) {
      for (let index = 2; index <= 60; index += 1) {
        await registerProjectionLink(
          `risk-assessment-${index}`,
          recordAutoRef,
          chainRef("risk-assessment-record", `risk-assessment-record:${completedRunId}:${index}`),
          "risk-assessment",
          "assessment",
        );
      }
    }
    await registerProjectionLink(
      "assessment-warning",
      assessmentRef,
      warningRef,
      "assessment-warning",
      "assessment",
    );
    await registerProjectionLink(
      "warning-recommendation",
      warningRef,
      recommendationRef,
      "warning-recommendation",
      "assessment",
    );
    await registerProjectionLink(
      "feedback-deviation",
      recommendationRef,
      deviationRef,
      "feedback-deviation",
      "assessment",
    );
    await registerProjectionLink(
      "deviation-calibration",
      deviationRef,
      calibrationRef,
      "deviation-calibration",
      "assessment",
    );

    // 链运行登记行播种（fix-projection-reverification-identity-seam IP-06）：risk-overview
    // 正向读取要求同一运行既有 entry-snapshot 行（冻结引用覆盖工程修订），又有带 C04 正文的
    // run-state 行；登记时点同样必须早于页面真实请求时点。
    //
    // 播种按运行逐个进行：C31 的 risk-overview 每页只展开一个运行，翻页完全由用户驱动。
    // 只有一个运行就永远只有一页，「按页追溯」无从验收，因此这里登记两个真实运行，
    // 让下一页游标成为真实游标而不是构造出来的假游标。
    const seedRiskOverviewRun = async (
      suffix,
      parentRunRef,
      status = "completed",
      referenceCount = 0,
    ) => {
      const chainRunId = `risk-flow-run:${PROJECT_ID}:${suffix}`;
      const chainRunVersionId = sha(`c33-${suffix}-run-version`);
      const chainRunRef = kindRef("workflow-run", chainRunId, chainRunVersionId);
      const chainEntryIdentity = {
        entityId: `workflow-entry:${PROJECT_ID}:identify-and-assess`,
        versionId: `entry-${suffix}`,
      };
      // 冻结引用必须与 risk-overview 登记的目标逐字一致：登记目标只有工程修订
      // （总览查询不传空间范围）。多带一个空间引用会让入口行匹配不上，整页失败闭合。
      const chainFrozenRefs =
        suffix === "chain-a" || suffix === "chain-b" ? [projectRevisionRef] : [spatialScopeRef];
      const chainStateArtifactId = `c33-${suffix}-run-state:${chainRunId}:${chainRunVersionId}`;
      // C30 正文写入沿真实授权接缝复验：身份由签发方给出，端口按同一身份复验，
      // 不用无签发方的端口内派生身份。
      const chainBodyInvocationId = `demo-c33-${suffix}-chain-body-write`;
      const chainBodyAuth = await operatorAuth(chainBodyInvocationId, "workflow.start-run");
      const chainStateArtifactRef = await workflow.bodies.putBody({
        projectId: PROJECT_ID,
        actorId: chainBodyAuth.actorId,
        commandId: `demo-c33-${suffix}-body-run-state`,
        issuedAt: chainRecordedAt,
        artifactId: chainStateArtifactId,
        invocationId: chainBodyInvocationId,
        body: WorkflowGraphArtifactBodyV1Schema.parse({
          bodyKind: "run-state",
          runState: {
            schemaVersion: "1",
            projectId: PROJECT_ID,
            runId: chainRunId,
            runVersionId: chainRunVersionId,
            entryMode: "identify-and-assess",
            graphVersion: versionRef("demo-risk-flow", "1"),
            entryIdentity: chainEntryIdentity,
            stage: "result-summary",
            status,
            ...(parentRunRef === undefined ? {} : { parentRunRef }),
            assessmentRunRefs: [],
            // 公共报告只引用资料 A；受限 B 留在识别复核夹具中。
            acceptedRiskRecordRefs: [recordAutoRef],
            assessmentRecordRefs: [assessmentRef],
            warningRecordRefs: [warningRef],
            responseRecommendationRefs: [recommendationRef],
            deviationRecordRefs: [deviationRef],
            calibrationSuggestionRefs: [calibrationRef],
            recordedAt: chainRecordedAt,
          },
        }),
        authorization: chainBodyAuth,
      });
      const chainRowBase = (rowSuffix) => ({
        schemaVersion: "1",
        projectId: PROJECT_ID,
        resultId: `${chainRunId}:${rowSuffix}`,
        resultVersionId: sha(`c33-${suffix}-result-${rowSuffix}`),
        runId: chainRunId,
        runVersionId: chainRunVersionId,
        entryMode: "identify-and-assess",
        // 命令身份按运行区分：复用同一 commandId 会让第二次播种撞上第一次的幂等登记。
        commandId: `demo-c33-${suffix}-${rowSuffix}`,
        idempotencyKey: `demo-c33-${suffix}-${rowSuffix}`,
        requestDigest: sha(`demo-c33-${suffix}-request-${rowSuffix}`),
        actorRef: baseAuth.actorId,
        authorizationContextRef: baseAuth.authorizationContextRef,
        authorizationScopeDigest: scopeDigest,
        validAt: chainRecordedAt,
        recordedAt: chainRecordedAt,
        persistedAt: chainRecordedAt,
        auditEntryId: `demo-c33-${suffix}-${rowSuffix}:audit`,
        frozenRefs: chainFrozenRefs,
      });
      const registerChainRow = async (row) => {
        const commandId = row.commandId;
        await transactionUnit.execute(
          {
            projectId: PROJECT_ID,
            commandKind: "workflow.register-row",
            commandId,
            idempotencyKey: row.idempotencyKey,
            payload: { resultId: row.resultId, fixture: "合成样本、待甲方复核" },
            actorRef: baseAuth.actorId,
            authorizationContextRef: baseAuth.authorizationContextRef,
            issuedAt: chainRecordedAt,
            runId: chainRunId,
          },
          async (context) => {
            await workflow.registrationStore.registerRow(
              { row, occurredAt: chainRecordedAt },
              context,
            );
            return {
              resultRef: chainRunRef,
              audit: {
                auditEntryId: row.auditEntryId,
                projectId: PROJECT_ID,
                action: "workflow.register-row",
                targetRef: chainRunRef,
                actorRef: baseAuth.actorId,
                authorizationContextRef: baseAuth.authorizationContextRef,
                occurredAt: chainRecordedAt,
                recordedAt: chainRecordedAt,
                version: chainRunRef.reference,
                commandId,
                idempotencyKey: commandId,
                runId: chainRunId,
              },
              events: [],
            };
          },
        );
      };
      await registerChainRow(
        WorkflowGraphResultRowV1Schema.parse({
          ...chainRowBase("entry-snapshot"),
          resultKind: "entry-snapshot",
          stage: "preparing",
          entryIdentity: chainEntryIdentity,
        }),
      );
      await registerChainRow(
        WorkflowGraphResultRowV1Schema.parse({
          ...chainRowBase("run-state"),
          resultKind: "run-state",
          resultVersionId: chainRunVersionId,
          stage: "result-summary",
          artifactRef: chainStateArtifactRef,
        }),
      );
      for (let index = 0; index < referenceCount + (referenceCount > 0 ? 50 : 0); index += 1) {
        if (index < referenceCount)
          await registerChainRow(
            WorkflowGraphResultRowV1Schema.parse({
              ...chainRowBase(`result-${index}`),
              resultKind: "stage-result",
              stage: "assessment",
              stageResultRef: kindRef("stage-result", `${chainRunId}:result-${index}`),
            }),
          );
        await registerChainRow(
          WorkflowGraphResultRowV1Schema.parse({
            ...chainRowBase(`waiting-${index}`),
            resultKind: "waiting",
            stage: "assessment",
            waitingRef: {
              kind: "review",
              reviewTaskRef: {
                ...kindRef("review-task", `${chainRunId}:review-${index}`),
                reviewType: "response-candidate",
                waitingRunRef: chainRunRef,
                targetRef: kindRef("recommendation-candidate", `${chainRunId}:candidate-${index}`),
              },
            },
          }),
        );
      }
      return chainRunRef;
    };
    // 两个已登记运行：父子链上的兄弟运行，父运行相同、入口身份不同。
    const chainRunRef = await seedRiskOverviewRun("chain-a", completedRunRef);
    const chainRunId = chainRunRef.reference.entityId;
    const chainRunRefB = await seedRiskOverviewRun("chain-b", completedRunRef);
    const paginatedRunRef = await seedRiskOverviewRun("paginated", undefined, "waiting", 55);
    const terminalRunRef = await seedRiskOverviewRun("terminal", undefined, "terminal-failure");
    const freePort = await new Promise((resolved, rejected) => {
      const probe = createServer();
      probe.once("error", rejected);
      probe.listen(0, "127.0.0.1", () => {
        const address = probe.address();
        probe.close(() => resolved(address.port));
      });
    });
    // 浏览器只访问真实 HTTPS；Fastify 仍在 loopback HTTP 上接收原样转发的请求。
    const tls = await startLoopbackTlsTermination(`http://127.0.0.1:${freePort}`);
    closeables.push(tls.close);
    const publicOrigin = tls.origin;

    // ---- C16 → C18 → C19 正式依据链（design D-11）----
    //
    // C16 拥有发布/修订/工件引用；C18 与 C19 都经它的 governedReleases 解析精确引用，
    // 各自只持有自己的配置集合与依据投影。C19 的 `resolve` 按冻结的评估准备快照物化
    // `assessment-basis-release-set`，本装配把它作为 C25 的依据读取端口与图组合根的
    // basisResolver。
    //
    // C18 与 C19 两类定义的提交与发布都在 C16 事务内完成，所以 C16 必须持有两者的治理
    // 策略；而两者又把 C16 当作精确引用解析器，互相成环。这里用两个转发代理打断构造期
    // 依赖：代理的方法体在调用时才取已建好的适配器，被调用而适配器尚未就绪即抛错，
    // 不用未定义引用或默认值顶替。
    const governanceTargets = { assessmentConfiguration: undefined, scoringRules: undefined };
    const forwardTo = (pick) => ({
      prepareRevision: (input) => {
        const target = pick();
        if (target === undefined) throw new Error("治理策略尚未接线");
        return target.prepareRevision(input);
      },
      appendPreparedRevision: (context, input) => {
        const target = pick();
        if (target === undefined) throw new Error("治理策略尚未接线");
        return target.appendPreparedRevision(context, input);
      },
      assertRevisionMetadata: (input) => {
        const target = pick();
        if (target === undefined) throw new Error("治理策略尚未接线");
        return target.assertRevisionMetadata(input);
      },
      appendRelease: (context, input) => {
        const target = pick();
        if (target === undefined) throw new Error("治理策略尚未接线");
        return target.appendRelease(context, input);
      },
    });
    /**
     * D-06：识别族发布绑定由 C17 策略在 C16 发布事务内写入。策略构造早于 C16，故按需
     * 读取；解析组合成员与复读候选正文仍复用 C16 公共解析，不复制发布事务。
     */
    const governanceHolder = {};
    const identificationReleasePolicy = new PostgresIdentificationKnowledgeReleasePolicy({
      db: appRuntime.db,
      artifactStore,
      governance: () => {
        if (governanceHolder.current === undefined) {
          throw new Error("C16 治理适配器尚未构造");
        }
        return governanceHolder.current;
      },
      authorize: (request) => authorizeDownstream(request),
    });
    const knowledgeGovernance = new PostgresKnowledgeGovernanceAdapter({
      systemAdministration: access,
      db: appRuntime.db,
      transactionUnit,
      access,
      reviewAudit,
      // D-11：C16 派生精确调用身份后由部署签发审阅授权，C16 再亲自复验一次。
      // 缺这个提供者时 C16 在进入 C07 前就关闭失败，不允许回退到命令自带 authorization。
      reviewAuthorizationProvider: {
        authorize: (request) => operatorAuth(request.invocationId, request.branch),
      },
      assessmentConfigurationPolicy: forwardTo(() => governanceTargets.assessmentConfiguration),
      scoringRulesPolicy: forwardTo(() => governanceTargets.scoringRules),
      identificationKnowledgePolicy: identificationReleasePolicy,
    });
    governanceHolder.current = knowledgeGovernance;
    // C16 的发布解析按「定义类型集合 + requiredAt + asOfRecordedAt」派生固定 invocationId
    // 并用它向 C06 复验，而不是沿用调用方命令身份。C18 与 C19 都会把各自的授权原样传下去，
    // invocationId 必然对不上。统一在这里按 C16 同一派生规则签发解析身份——与 C16 自身
    // 对审阅授权的处理同形；C18 与 C19 共用这一个解析接缝。
    const governedReleaseResolver = {
      resolveGovernedReleases: async (request) =>
        knowledgeGovernance.resolveGovernedReleases({
          ...request,
          authorization: await operatorAuth(
            governedReleaseResolutionInvocationId(request),
            "knowledge-modeling.assessment-basis",
          ),
        }),
    };
    const assessmentConfiguration = createPostgresAssessmentConfigurationAdapter({
      db: appRuntime.db,
      transactionUnit,
      artifactStore,
      governedReleases: governedReleaseResolver,
    });
    governanceTargets.assessmentConfiguration = assessmentConfiguration;
    const scoringRulesPolicy = createScoringRulesPolicy();
    const scoringAgentTasksRef = {};
    let compilationStore;
    /**
     * C19 修订声明的比较基线，按定义类型分别记录。
     *
     * 评分规则一次发布只能带一条规则（适用规则集的 `includedMembers` 按 release 唯一），
     * 所以多个被加权指标要分多轮编制。每一轮的基线由调用方声明：首轮没有基线，之后各轮
     * 以上一轮的正式发布为基线。C16 提交侧必须用同一个引用，否则 C19 收口时的
     * 「检测基线 = C16 已校验的修订基线」校验必然失败。
     */
    const declaredBaseReleaseRefs = new Map();
    const scoringRules = createPostgresScoringRulesAdapter({
      db: appRuntime.db,
      transactionUnit,
      artifactStore: authorizedArtifactStore,
      artifactReferenceGuard: artifactStore.referenceGuard,
      access,
      // C08 适配器持有 C19 编制任务定义：编制任务与清洗任务走同一 C08 契约入口。
      taskStore: {
        getTask: (taskRef) => scoringAgentTasksRef.current.getTask(taskRef),
      },
      // C15 结果与冻结输入按工程路由到本装配自己的清洗 store：清洗任务在哪个管线
      // 收口就由同一个 store 读回，不跨管线取事实。
      dataCleaning: {
        readBoundResult: (request) => cleaning.store.readBoundResult(request),
        loadFrozenInput: (task) => cleaning.store.loadFrozenInput(task),
      },
      configuration: assessmentConfiguration,
      compilationRevisions: {
        assertScoringCandidate: (...args) => compilationStore.assertScoringCandidate(...args),
      },
      governedReleases: governedReleaseResolver,
      // 准备快照投影由所属的 C11 提供，不注入假投影。
      preparationSnapshot: registry,
      derivedPublisher: {
        publishDerivedRelease: (input) => knowledgeGovernance.publishDerivedRelease(input),
      },
      // C19 的修订提交没有独立写路径：经 C16 `submit-revision` 与 C07 审阅、C16 发布同事务
      // 落库。授权按提交调用身份单独签发，不复用编制入口的上下文。
      submitRevision: {
        submitRevision: async (input) => {
          // 候选工件的访问快照随写入方的授权而定：C19 规则类候选由编制任务信封写入，
          // C19 规则集候选由组装入口写入，两者来源范围不同。C16 复验工件时按快照判定，
          // 范围不一致会以 ARTIFACT_ACCESS_DENIED 关闭，因此这里按定义类型给出对应来源，
          // 而不是固定一份来源。
          const isConfigurationType = Object.hasOwn(configurationDocuments, input.definitionType);
          const submitSourceRefs = isConfigurationType
            ? [convertibleSourceVersionRef]
            : [retainedSourceSegments[0].sourceVersionRef, sourceA.sourceVersionRef];
          const authorization = await operatorAuth(
            input.commandId,
            "knowledge-modeling.submit-revision",
            submitSourceRefs,
          );
          const evidenceSourceSegmentId = retainedSourceSegments[0].sourceSegmentId;
          const evidenceSourceRef = retainedSourceSegments[0].sourceVersionRef;
          // C18 配置类修订的证据引用指向上面发布配置正文时用的资料来源；C19 规则类修订
          // 的证据引用必须与候选工件一致（编制时用的是 C15 保留段）。两类不能混用同一个
          // 占位标识，否则 C16 解析工件时按来源不符失败。
          const evidenceReferences = isConfigurationType
            ? [
                {
                  locator: { sourceSegmentId: `${input.definitionType}:demo-browser-evidence` },
                  sourceVersion: { entityId: "demo-browser-source", versionId: "1" },
                },
              ]
            : [
                {
                  locator: { sourceSegmentId: evidenceSourceSegmentId },
                  sourceVersion: evidenceSourceRef.reference,
                },
              ];
          // C16 的修订基线：定义已存在时必须声明它基于哪一次发布，否则以
          // `STALE_VERSION` / `base-release-required` 拒绝。基线由 C19 编制侧的声明决定
          // （`prepareAuthoring` 的 `baseRuleReleaseRef`），提交侧必须逐字用同一个引用：
          // C19 收口时会校验「检测基线 = C16 已校验的修订基线」，两侧各算一套必然冲突。
          const baseReleaseRef = declaredBaseReleaseRefs.get(input.definitionType);
          const submitted = await knowledgeGovernance.govern(
            KnowledgeGovernanceCommandV1Schema.parse({
              kind: "submit-revision",
              commandId: input.commandId,
              idempotencyKey: input.idempotencyKey,
              projectId: input.projectId,
              actorId: authorization.actorId,
              issuedAt: input.issuedAt,
              authorization,
              payload: {
                definitionType: input.definitionType,
                candidateArtifactRef: input.candidateArtifactRef,
                // 关系快照与来源绑定已在候选工件内：C19 策略据此登记关系事实，
                // C16 只要求命令声明至少一条证据引用。
                evidenceReferences,
                ...(baseReleaseRef === undefined ? {} : { baseReleaseRef }),
              },
            }),
          );
          if (submitted.kind !== "succeeded" || submitted.result.kind !== "revision") {
            throw new Error(
              `C19 submit-revision 失败 ${input.definitionType}: ${JSON.stringify(submitted).slice(0, 900)}`,
            );
          }
          return { kind: "succeeded", revisionRef: submitted.result.knowledgeRevisionRef };
        },
      },
      // 编制任务经 C06 的 `agent-task.start-task` 分支取得唯一启动上下文，
      // 再由同一个注入 C06 verifier 的 C08 adapter 创建。
      startAgentTask: async (request) => {
        const authorization = await operatorAuth(
          request.command.commandId,
          "agent-task.start-task",
          [...downstreamSourceVersionRefs],
        );
        return scoringAgentTasksRef.current.startTask(
          StartAgentTaskCommandV1Schema.parse({ ...request.command, authorization }),
        );
      },
      // 版本化编制策略由部署冻结：组合根不在读侧现编默认策略（合成样本、待甲方复核）。
      policy: scoringRulesPolicy,
    });
    governanceTargets.scoringRules = scoringRules;
    const scoringRuleAuthoringDefinition = createScoringRuleAuthoringTaskDefinition({
      policy: scoringRulesPolicy,
      port: scoringRules,
    });
    registeredAgentTaskDefinitions.push(scoringRuleAuthoringDefinition);
    /**
     * CH-9：确认使用原 C08 端口与 C16 提交修订，执行产物为真实 draft 修订引用。
     */
    const ch9ExecutedCommands = [];
    const scoringAgentRegistry = new AgentTaskDefinitionRegistry([scoringRuleAuthoringDefinition]);
    scoringAgentTasksRef.current = new PostgresAgentTaskAdapter({
      db: appRuntime.db,
      registry: scoringAgentRegistry,
      transactionUnit,
      artifactStore: authorizedArtifactStore,
      referenceGuard: artifactStore.referenceGuard,
      authorization: access,
      ruleFactReviews: reviewAudit,
      commandExecutor: {
        execute: async ({ proposal, command, authorization }) => {
          const submitAuthorization = await authorizeDownstream({
            actorId: authorization.actorId,
            projectId: authorization.projectId,
            invocationId: proposal.commandIdempotencyKey,
            branch: "knowledge-modeling.submit-revision",
            requestedSpatialScopeRefs: authorization.spatialScopeRefs,
            requestedSourceVersionRefs: [sourceA.sourceVersionRef],
          });
          const submitted = await knowledgeGovernance.govern(
            KnowledgeGovernanceCommandV1Schema.parse({
              ...command,
              commandId: proposal.commandIdempotencyKey,
              idempotencyKey: proposal.commandIdempotencyKey,
              projectId: authorization.projectId,
              actorId: authorization.actorId,
              issuedAt: authorization.decidedAt,
              authorization: submitAuthorization,
            }),
          );
          if (submitted.kind !== "succeeded" || submitted.result.kind !== "revision") {
            throw new Error(`CH-9 command submission failed: ${JSON.stringify(submitted)}`);
          }
          ch9ExecutedCommands.push(proposal.commandProposalRef.reference);
          return { resultRef: submitted.result.knowledgeRevisionRef };
        },
      },
    });

    /**
     * CH-9 待办「待确认命令」：命令来源要求 `waiting-user-confirmation` + `interactive` +
     * 当前提案引用与提案工件。这里用 C08 的**真实方法**（startTask → claim → markWaiting）
     * 造出待确认任务，提案正文落在 C04 工件里，不直接改表。
     */
    const configurationSetRef = riskLevelOnly
      ? { ...DEMO_CONFIGURATION_SET_REF, versionId: "risk-level-only" }
      : DEMO_CONFIGURATION_SET_REF;
    const ch9CommandTasks = [];

    // ---- C34 评估只读（design D-04）：C25 引擎 + 全部真实接缝 ----
    //
    // C34 八条只读分支只用到 recordCatalog/entryContext/entriesRead/runRead 四个接缝，
    // 其余接缝属于评估执行（写）路径，本装配不提供，也不会为读面伪造结果。
    const riskIdentificationGovernanceRead = createPostgresKnowledgeGovernanceReadAdapter({
      db: appRuntime.db,
      access,
      artifactStore,
      readManifest: artifactStore.readManifest,
      authorizeDownstream,
    });
    const identificationRead = createPostgresRiskIdentificationReadAdapter({
      db: appRuntime.db,
      artifactStore,
      authorization: access,
      knowledgeGovernanceRead: riskIdentificationGovernanceRead,
      authorizeKnowledgeRead: authorizeDownstream,
    });

    const assessmentEngine = createPostgresRiskAssessmentEngine({
      approval,
      scoringTasks: scoringAgentTasksRef.current,
      runStart: {
        startRun: (command) => riskFlowComposition.runtime.workflowPort.startRun(command),
      },
      db: appRuntime.db,
      transactionUnit,
      access,
      artifactStore: authorizedArtifactStore,
      preparationContext: registry,
      riskInputFacts,
      basisReader: scoringRules,
      configuration: assessmentConfiguration,
      monitoring: monitoringStore,
      authorizeDownstream,
      entryContext: createAssessmentEntryContextReadPort(registry),
      runRead: workflow.runRead,
      entriesRead: workflow.entriesRead,
      recordCatalog: identificationRead,
      // 入口运行策略与 C30 图的 `workflowStartControl` 取同一组部署值：入口面声明的图版本
      // 必须就是真会跑起来的那一版，缺省则入口如实报 `business-unavailable`。
      entryRunPolicy: () => ({
        graphVersion: DEMO_RISK_FLOW_CONFIG.subGraphVersions.assessment,
        retryPolicyRef: DEMO_RISK_FLOW_CONFIG.retryPolicyRef,
      }),
    });

    // ---- C16/C07/C18/C19 依据发布链：评估能跑起来的前提 ----
    //
    // 评估子图 A1 必须经 C19 `resolve` 解析出正式依据集合；解析不到就以
    // `UPSTREAM_WAITING` 收口，评估根本不会开始。因此本装配在开跑前走完真实发布链：
    //
    //   C18 11 类配置 → C16 提交 → 自带理由的发布确认
    //   C19 规则编制 → C08 任务 → 确定性候选 → C16 提交 → 自带理由的发布确认
    //   C11 冻结评估准备快照
    //   C19 组装适用规则集 → C16 提交 → 自带理由的发布确认
    //   C19 resolve → 正式依据集合
    //
    // 每一步都是真实写入：没有 SQL 播种「已发布」行冒充命令执行。

    /**
     * 这条链上释放的生效时点。
     *
     * C16 是双时间登记：读取按 `effective_from <= requiredAt` 过滤，而评估运行的 `validAt`
     * 取命令的真实签发时刻。固定演示时钟 `NOW`（2030）晚于任何随后启动的运行，用它生效
     * 等于「释放尚未生效」，A1 只能以 `required-release-unavailable` 收口。这里的释放确实
     * 是本装配刚刚写下的，取装配时刻才与它们在库中的真实先后一致。
     *
     * 同一定义类型可能被连续发布多次（每个被加权指标各一条评分规则），而
     * `knowledge_releases` 对 `(definition_id, effective_from)` 有唯一约束，所以时点必须
     * 逐次前移，不能让两次发布落在同一毫秒上。
     */
    const releaseEffectiveFrom = new Date().toISOString();
    let releaseEffectiveCount = 0;
    const publishApprovedRelease = async (revisionRef) => {
      const effectiveFrom = new Date(
        Date.parse(releaseEffectiveFrom) + releaseEffectiveCount,
      ).toISOString();
      releaseEffectiveCount += 1;
      const revisionKey = revisionRef.reference.entityId;
      const publishCommandId = `${revisionKey}:publish`;
      const publishAuthorization = await operatorAuth(
        publishCommandId,
        "knowledge-modeling.publish-approved-release",
      );
      const published = await knowledgeGovernance.govern(
        KnowledgeGovernanceCommandV1Schema.parse({
          kind: "publish-approved-release",
          commandId: publishCommandId,
          idempotencyKey: publishCommandId,
          projectId: PROJECT_ID,
          actorId: publishAuthorization.actorId,
          issuedAt: NOW,
          authorization: publishAuthorization,
          payload: {
            revisionRef,
            effectiveFrom,
            reason: "浏览器验收合成配置发布确认",
          },
        }),
      );
      if (published.kind !== "succeeded" || published.result.kind !== "release") {
        throw new Error(
          `C16 publish 失败 ${revisionKey}: ${JSON.stringify(published).slice(0, 500)}`,
        );
      }
      return published.result.knowledgeReleaseRef;
    };

    // C18：11 类配置逐类走同一条提交→发布确认链。不存在独立配置发布入口。
    // `forecast-policy` 正文要带真实模型工件引用，故该类配置在工件登记后单独发布（见下）。
    const assessmentConfigurationDocuments = (forecastModelRef) => {
      const documents = makeDemoAssessmentConfigurationDocuments({
        projectRevisionRef,
        configurationSetRef,
        forecastModelRef,
      });
      if (riskLevelOnly) {
        // 独立合成配置在真实审核发布前提高监测阈值；风险接受阈值保持原值。
        const document = documents["monitoring-warning-threshold"];
        documents["monitoring-warning-threshold"] = {
          ...document,
          content: {
            ...document.content,
            thresholds: document.content.thresholds.map((threshold) => ({
              ...threshold,
              comparison: { ...threshold.comparison, boundary: "1000000" },
            })),
          },
        };
      }
      return documents;
    };
    let configurationDocuments = assessmentConfigurationDocuments();
    /**
     * 已发布配置释放引用按 `definitionType` 归档：预测模型工件必须引用 C18 真实发布的
     * 措施库释放（`consistentWithPolicy` 会逐字段比对），不能在工件里另写一个引用。
     */
    const publishedConfigurationReleaseRefs = new Map();
    /**
     * 单类配置的发布（提交 → 审核 → 发布）。`forecast-policy` 的正文必须带真实模型工件引用，
     * 而该工件要等 `measure-library` 发布后才拿得到措施库释放，所以它被推迟到工件登记之后再发。
     */
    const publishConfigurationDefinition = async (definitionType, documents, suffix = "") => {
      const submitCommandId = `${PROJECT_ID}:${definitionType}:submit${suffix}`;
      const submitAuthorization = await operatorAuth(
        submitCommandId,
        "knowledge-modeling.submit-revision",
      );
      // C18 按媒体类型区分配置正文：普通 JSON 工件在读取时会被判为类型不符。
      const artifactRef = await putBody(
        `demo-c18-config-${definitionType}${suffix}`,
        "assessment-configuration",
        new TextEncoder().encode(JSON.stringify(documents[definitionType], null, 2)),
        "application/vnd.riskflow.assessment-configuration+json",
        submitAuthorization,
        "submit-rule-and-knowledge-revision",
      );
      const submitted = await knowledgeGovernance.govern(
        KnowledgeGovernanceCommandV1Schema.parse({
          kind: "submit-revision",
          commandId: submitCommandId,
          idempotencyKey: submitCommandId,
          projectId: PROJECT_ID,
          actorId: submitAuthorization.actorId,
          issuedAt: NOW,
          authorization: submitAuthorization,
          payload: {
            definitionType,
            ...(publishedConfigurationReleaseRefs.has(definitionType)
              ? { baseReleaseRef: publishedConfigurationReleaseRefs.get(definitionType) }
              : {}),
            candidateArtifactRef: artifactRef,
            evidenceReferences: [
              {
                locator: { sourceSegmentId: `${definitionType}:demo-browser-evidence` },
                sourceVersion: { entityId: "demo-browser-source", versionId: "1" },
              },
            ],
          },
        }),
      );
      if (submitted.kind !== "succeeded" || submitted.result.kind !== "revision") {
        throw new Error(
          `C18 submit 失败 ${definitionType}: ${JSON.stringify(submitted).slice(0, 500)}`,
        );
      }
      publishedConfigurationReleaseRefs.set(
        definitionType,
        await publishApprovedRelease(submitted.result.knowledgeRevisionRef),
      );
    };
    // 合成样本、待甲方复核：同一定义的新矩阵经真实提交、审核和发布。
    const publishNextRiskMatrix = async () => {
      const oldReleaseRef = publishedConfigurationReleaseRefs.get("risk-matrix");
      const suffix = `:historical-matrix-${Date.now()}`;
      const documents = structuredClone(configurationDocuments);
      documents["risk-matrix"].content.matrixVersion = "2026.10";
      const matrix = documents["risk-matrix"].content;
      matrix.possibilityAxis.bands = [10, 20, 30, 40, 50].map((id, index) => ({
        bandId: `p-${id}`,
        lower: String(index),
        upper: String(index + 1),
      }));
      matrix.consequenceAxis.bands = [7, 13, 21, 34, 55].map((id, index) => ({
        bandId: `c-${id}`,
        lower: String(index),
        upper: String(index + 1),
      }));
      matrix.cells = matrix.possibilityAxis.bands.flatMap((p, pIndex) =>
        matrix.consequenceAxis.bands.map((c, cIndex) => ({
          possibilityBandId: p.bandId,
          consequenceBandId: c.bandId,
          riskLevelId:
            matrix.riskLevels[Math.min(pIndex + cIndex, matrix.riskLevels.length - 1)].levelId,
        })),
      );
      matrix.cells.sort(
        (left, right) =>
          left.possibilityBandId.localeCompare(right.possibilityBandId) ||
          left.consequenceBandId.localeCompare(right.consequenceBandId),
      );
      const matrixRef = {
        entityId: documents["risk-matrix"].content.matrixId,
        versionId: "2026.10",
      };
      for (const type of [
        "risk-matrix",
        "risk-acceptance-threshold",
        "monitoring-warning-threshold",
      ]) {
        if (type !== "risk-matrix") documents[type].content.riskMatrixRef = matrixRef;
        await publishConfigurationDefinition(type, documents, suffix);
      }
      return {
        oldReleaseRef,
        newReleaseRef: publishedConfigurationReleaseRefs.get("risk-matrix"),
        matrixDefinition: matrix,
      };
    };
    const configurationTypes = Object.keys(configurationDocuments).sort();
    for (const definitionType of configurationTypes) {
      if (definitionType === "forecast-policy") continue;
      await publishConfigurationDefinition(definitionType, configurationDocuments);
    }

    // ---- C17 规范标准库/类比案例库：正式提交 → 审核 → 发布（合成样本、待甲方复核）----
    //
    // 这两类不走 SQL 治理行：正文由 C17 按真实 Schema 校验、C16 提交、C07 复核、C16
    // 发布，附真实清洗保留段的证据。治理读因此能按登记 manifest 的 C17 候选用途读到正文。
    const identificationKnowledge = new PostgresIdentificationKnowledgeAdapter({
      db: appRuntime.db,
      transactionUnit,
      access,
      artifactStore,
      artifactReferenceGuard: artifactStore.referenceGuard,
      governance: knowledgeGovernance,
      assessmentBasisResolver: { resolve: (command) => scoringRules.resolve(command) },
      narrowRead: { preparationRead: cleaning.store, engineeringData: registry },
      policy: DEMO_IDENTIFICATION_VALIDATION_POLICY,
      agentTaskFailureEvidenceReader: cleaning.agentTaskAdapter,
      authorize: (request) => authorizeDownstream(request),
      // 与其它播种行同一演示时刻：验证与绑定时间不依赖真实时钟。
      now: () => new Date(NOW),
    });
    const knowledgeEvidence = evidenceFor(
      retainedSourceSegments[0].sourceVersionRef,
      retainedSourceSegments[0].sourceSegmentId,
    );
    const applicability = {
      constructionMethod: ["variable-diameter-shield"],
      stratumCondition: ["soft-soil"],
      engineeringStage: ["expansion-preparation"],
    };
    const packageHeader = {
      schemaVersion: "1",
      projectId: PROJECT_ID,
      validationPolicyRef: DEMO_IDENTIFICATION_VALIDATION_POLICY.policyRef,
      preparationSnapshotRef: identificationPreparationSnapshotRef,
      generatedAt: NOW,
    };
    const submitIdentificationPackage = async (definitionType, body) => {
      const commandId = `demo-c17-${definitionType}-submit`;
      const authorization = await operatorAuth(commandId, "knowledge-modeling.submit-revision");
      // 候选工件用途码必须是 C17 正式候选用途：C04 读取按用途码逐字相等判定。
      const candidateArtifactRef = await putJson(
        `demo-c17-${definitionType}-candidate`,
        IDENTIFICATION_KNOWLEDGE_CANDIDATE_PURPOSE_V1,
        body,
        authorization,
        "submit-rule-and-knowledge-revision",
      );
      const submitted = await identificationKnowledge.govern(
        KnowledgeGovernanceCommandV1Schema.parse({
          kind: "submit-revision",
          commandId,
          idempotencyKey: commandId,
          projectId: PROJECT_ID,
          actorId: authorization.actorId,
          issuedAt: NOW,
          authorization,
          payload: {
            definitionType,
            ...(definitionType === "process-model"
              ? { baseReleaseRef: processModelReleaseRef }
              : {}),
            candidateArtifactRef,
            evidenceReferences: [knowledgeEvidence],
          },
        }),
      );
      if (submitted.kind !== "succeeded" || submitted.result.kind !== "revision") {
        throw new Error(
          `C17 提交失败 ${definitionType}: ${JSON.stringify(submitted).slice(0, 700)}`,
        );
      }
      return submitted.result.knowledgeRevisionRef;
    };
    await publishApprovedRelease(
      await submitIdentificationPackage("standard-library", {
        ...packageHeader,
        definitionType: "standard-library",
        entries: [
          {
            entryId: "STD-SYN-001",
            level: "national",
            standardIdentity: "合成样本·GB-50446（待甲方复核）",
            standardVersion: "2025",
            clauseRefs: ["3.2.1"],
            applicability,
            evidence: [knowledgeEvidence],
          },
        ],
      }),
    );
    await publishApprovedRelease(
      await submitIdentificationPackage("case-library", {
        ...packageHeader,
        definitionType: "case-library",
        entries: [
          {
            entryId: "CASE-SYN-001",
            constructionMethod: "variable-diameter-shield",
            engineeringConditions: ["合成样本·待甲方复核", "富水软弱地层"],
            process: ["小盾构到达扩径工位", "刀盘扩径"],
            events: ["土仓压力下降", "地表沉降超限"],
            outcomes: ["扩径段沉降收敛"],
            treatments: ["提高土仓压力", "同步注浆"],
            applicability,
            evidence: [knowledgeEvidence],
          },
        ],
      }),
    );

    // 预测模型工件先于 `forecast-policy` 登记，`forecast-policy` 紧随其后发布；两者都必须在
    // C19 之前完成，因为 C19 编制规则时要按已发布释放解析成员。
    /**
     * C28 效果预测模型工件（合成样本、待甲方复核）。
     *
     * 正文引用经 C04 登记后才是内容寻址引用，`forecast-policy` 配置正文的 `requiredRef`
     * 必须逐字等于它：预测执行器按精确 requiredRef 匹配实现，填占位字面量会让执行器永远
     * 找不到实现（C28 记 `executor-unavailable`）。因此该工件必须先于 `forecast-policy`
     * 发布，而措施库释放又必须先于本工件——发布顺序由此确定。
     *
     * 方法与策略一致（monitoring-trend，目标指标取自身序列）；`measureLibraryReleaseRef`
     * 必须逐字段等于 C18 真实发布的措施库释放，否则 `consistentWithPolicy` 会拒绝。
     */
    const forecastModelArtifactRef = await putJson(
      "demo-c28-forecast-model",
      EFFECT_FORECAST_MODEL_PURPOSE_CODE_V1,
      {
        schemaVersion: "1",
        // 模型工件按 `EffectForecastModelArtifactV1Schema` 收口：工程与算法版本是必填的固定
        // 身份，缺任何一项都会被读侧判 `response-forecast-result-invalid` 而不是可读的模型。
        projectId: PROJECT_ID,
        algorithmVersion: "parameter-forecast-v1",
        method: DEMO_FORECAST_POLICIES[0].method,
        inputIndicators: [{ indicatorId: DEMO_FORECAST_POLICIES[0].targetIndicatorId, unit: "mm" }],
        targetIndicatorId: DEMO_FORECAST_POLICIES[0].targetIndicatorId,
        unit: "mm",
        stepMs: 1000,
        maxHorizonSteps: 4,
        calculationScale: 6,
        measureLibraryReleaseRef:
          publishedConfigurationReleaseRefs.get("measure-library")?.reference,
        // 措施效果按零偏移登记：预测值完全由沉降序列趋势外推，不叠加处置增益，
        // 保证趋势口径与 2 mm/s 的演示序列一致。
        measureEffects: DEMO_MEASURE_IDS.slice(0, 1).map((measureId) => ({
          measureId,
          offset: "0",
          perStep: "0",
        })),
        evidenceReferences: [
          {
            locator: {
              sourceSegmentId: `${sourceA.sourceVersionRef.reference.entityId}-chapter_1-segment_1`,
            },
            sourceVersion: sourceA.sourceVersionRef.reference,
          },
        ],
        sampleOrigin: "synthetic",
        // 合成样本只能是「待甲方复核」，取值必须落在 Schema 的两个枚举值内。
        reviewStatus: "pending-client-review",
        parameters: { windowPoints: 6 },
      },
      await operatorAuth("demo-c28-forecast-model", "knowledge-modeling.submit-revision"),
      "submit-rule-and-knowledge-revision",
    );
    configurationDocuments = assessmentConfigurationDocuments(forecastModelArtifactRef.reference);
    await publishConfigurationDefinition("forecast-policy", configurationDocuments);
    if (searchDockAcceptance) {
      const putProposalArtifact = async (
        artifactId,
        artifactKind,
        purposeCode,
        value,
        authorization,
      ) =>
        (
          await artifactStore.put(
            ArtifactPutCommandV1Schema.parse({
              schemaVersion: "1",
              commandId: `${artifactId}:put`,
              idempotencyKey: `${artifactId}:put`,
              projectId: authorization.projectId,
              actorId: authorization.actorId,
              issuedAt: authorization.decidedAt,
              authorization,
              requiredAction: authorization.grantedActions[0],
              artifactId,
              artifactKind,
              purposeCode,
              mediaType: "application/json",
              parentArtifactRefs: [],
              evidenceReferences: [],
              additionalSpatialScopeRefs: [],
              additionalSourceAccessGrantRefs: [],
            }),
            (async function* () {
              yield new TextEncoder().encode(JSON.stringify(value));
            })(),
          )
        ).artifactRef;
      for (const [suffix, proposedAt] of [
        ["waiting", "2030-06-01T08:30:00.000Z"],
        ["confirmed", "2030-06-01T08:31:00.000Z"],
      ]) {
        const commandId = `demo-ch9-command-${suffix}`;
        const authorization = await operatorAuth(commandId, "agent-task.start-task");
        const started = await scoringAgentTasksRef.current.startTask(
          StartAgentTaskCommandV1Schema.parse({
            kind: "start-task",
            commandId,
            idempotencyKey: commandId,
            projectId: PROJECT_ID,
            actorId: authorization.actorId,
            issuedAt: proposedAt,
            authorization,
            payload: {
              taskType: scoringRuleAuthoringDefinition.metadata.taskType,
              triggerMode: "interactive",
              parentRunRef: completedRunRef,
              frozenInputRef: completedRunRef,
              modelDeploymentRef: scoringRuleAuthoringDefinition.budgetPolicy.modelDeploymentRef,
              promptTemplateRef: scoringRuleAuthoringDefinition.budgetPolicy.promptTemplateRef,
              toolPolicyRef: scoringRuleAuthoringDefinition.budgetPolicy.toolPolicyRef,
              budgetPolicyRef: scoringRuleAuthoringDefinition.budgetPolicy.policyRef,
              incrementSchemaRef: scoringRuleAuthoringDefinition.metadata.incrementSchemaRef,
              validationPolicyRef: scoringRuleAuthoringDefinition.metadata.validationPolicyRef,
            },
          }),
        );
        if (started.kind !== "succeeded")
          throw new Error(
            `demo CH-9 command task ${suffix} start failed: ${JSON.stringify(started)}`,
          );
        const taskRef = started.result.agentTaskRef;
        const claim = await scoringAgentTasksRef.current.claim({
          workerId: `demo-ch9-command-worker-${suffix}`,
          leaseDurationMs: 600_000,
          now: proposedAt,
        });
        if (
          claim === undefined ||
          claim.task.envelope.agentTaskRef.reference.entityId !== taskRef.reference.entityId
        )
          throw new Error(`demo CH-9 command task ${suffix} claim mismatch`);
        const frozenAuthorization = claim.task.envelope.authorization;
        const targetRef = await putBody(
          `demo-ch9-command-target-${suffix}`,
          "assessment-configuration",
          new TextEncoder().encode(JSON.stringify(configurationDocuments["risk-matrix"])),
          "application/vnd.riskflow.assessment-configuration+json",
          frozenAuthorization,
          "manage-assistant-task",
        );
        const commandArtifactRef = await putProposalArtifact(
          `demo-ch9-command-payload-${suffix}`,
          "diagnostic",
          "agent-command",
          {
            kind: "submit-revision",
            payload: {
              definitionType: "risk-matrix",
              candidateArtifactRef: targetRef,
              baseReleaseRef: publishedConfigurationReleaseRefs.get("risk-matrix"),
              evidenceReferences: [evidenceFor(sourceA.sourceVersionRef, sourceA.segmentIds[0])],
            },
          },
          frozenAuthorization,
        );
        const proposal = AgentCommandProposalV1Schema.parse({
          schemaVersion: "1",
          commandProposalRef: {
            kind: "command-proposal",
            reference: { entityId: `command-proposal:ch9-${suffix}`, versionId: "1" },
          },
          taskRef,
          projectId: PROJECT_ID,
          targetRef,
          expectedTargetVersion: targetRef.reference,
          commandArtifactRef,
          commandIdempotencyKey: `${commandId}-apply`,
          expectedEffect: "knowledge-revision-submitted",
          externalEffects: ["business-write"],
          proposedAt,
        });
        const proposalArtifactRef = await putProposalArtifact(
          `demo-ch9-command-proposal-${suffix}`,
          "diagnostic",
          "agent-command-proposal",
          proposal,
          frozenAuthorization,
        );
        await scoringAgentTasksRef.current.markWaiting({
          taskRef,
          workerId: claim.workerId,
          leaseToken: claim.leaseToken,
          proposalRef: proposal.commandProposalRef,
          proposalArtifactRef,
          now: new Date(Date.parse(proposedAt) + 1_000).toISOString(),
        });
        ch9CommandTasks.push({
          taskRef,
          proposalRef: proposal.commandProposalRef,
          proposalArtifactRef: ArtifactRefV1Schema.parse(proposalArtifactRef),
        });
      }
    }

    // ---- C19 规则编制与适用规则集发布 ----
    //
    // 编制候选经 C08 任务的确定性校验与收口后才成为正式修订；随后 C19 消费 C11
    // 冻结的评估准备快照组装适用规则集，同样走 C16/C07 发布。最后 `resolve` 按
    // 准备快照物化正式依据集合——评估子图 A1 消费的正是这个引用。
    //
    // 每个被加权指标各走一轮完整链路：适用规则集的 `includedMembers` 按 release 唯一，
    // 同一次发布里放两条规则在组装时会被拒。C19 内部按用途派生各自的读取身份：同一
    // requestId 读两个工件会在 C04 访问记录上撞出幂等冲突（commandId 是 requestId+outcome，
    // 幂等键却按用途不同）。
    let authoringTaskRef;
    for (const indicatorId of DEMO_CONFIGURATION_INDICATOR_IDS) {
      const authoringCommandId = `${PROJECT_ID}:c19-authoring-${indicatorId}`;
      const authoringPrepared = await scoringRules.prepareAuthoring({
        requestId: authoringCommandId,
        idempotencyKey: authoringCommandId,
        projectId: PROJECT_ID,
        actorId: (await operatorAuth(authoringCommandId, "knowledge-modeling.assessment-basis"))
          .actorId,
        requestedAt: NOW,
        authorization: await operatorAuth(
          authoringCommandId,
          "knowledge-modeling.assessment-basis",
        ),
        // C19 按 (工程, 清洗任务) 缓存首次的 C15 读取身份，并用它自己的 requestId 向 C06
        // 复验，因此签发标识必须与 requestId 同值。C15 的 `readBoundResult` 只按
        // `engineering-data.evidence-access` 复验，正文能否读到由 C04 的访问快照
        // （工程+空间+来源+策略）判定，所以这里必须带上清洗结果的来源范围。
        dataCleaningAuthorization: await operatorAuth(
          authoringCommandId,
          "engineering-data.evidence-access",
          [convertibleSourceVersionRef],
        ),
        projectRevisionRef: { kind: "project-revision", reference: projectRevisionRef.reference },
        dataCleaningTaskRef,
        requiredAt: NOW,
        asOfRecordedAt: NOW,
        scoringPolicyRef: scoringRulesPolicy.policyRef,
        sourceStandardKinds: ["国家标准"],
        ...(declaredBaseReleaseRefs.get("structured-scoring-rule") === undefined
          ? {}
          : { baseRuleReleaseRef: declaredBaseReleaseRefs.get("structured-scoring-rule") }),
      });
      if (authoringPrepared.kind !== "succeeded") {
        throw new Error(
          `C19 prepareAuthoring 失败: ${JSON.stringify(authoringPrepared).slice(0, 600)}`,
        );
      }
      authoringTaskRef = authoringPrepared.agentTaskRef;
      const authoringTask = await scoringAgentTasksRef.current.getTask(
        authoringTaskRef,
      );
      if (authoringTask === undefined) {
        throw new Error("C19 编制任务未持久化");
      }
      const finalizedRule = await scoringRules.finalizeAuthoringCandidate({
        task: authoringTask,
        candidate: {
          schemaVersion: "1",
          candidateVersion: 1,
          // 权重集里每个指标都必须有一条评分规则，否则 C25 在评分覆盖检查处以
          // `risk-assessment-rule-coverage` 关闭失败；一次编制只带一条，因为适用规则集的
          // `includedMembers` 按 release 唯一。`indicatorItem` 用 C18 已发布的指标标识，
          // 编制候选按 indicatorIds 集合校验。
          operations: [
            {
              kind: "add-rule",
              ruleId: `RULE-${indicatorId}`,
              rule: {
                ruleId: `RULE-${indicatorId}`,
                applicabilityConditions: {
                  constructionMethod: ["变径盾构法"],
                  stratumCondition: ["富水软弱地层"],
                  engineeringStage: ["变径空间扩挖"],
                },
                indicatorItem: indicatorId,
                // 演示阈值：按指标各自的量纲给分档线。评分规则是「命中即取值」：实际值必须落在
                // 某条分档线上，否则按 `scoring-value-out-of-range` 拒绝。沉降短期速率的序列
                // 实际值是 2 mm/s，因此它需要一条它能命中的 mm/s 量纲分档线（0.5 是监测预警
                // 阈值，2 ≥ 0.5 所以速率预警照常开出），并配一条从 0 起的完整等级区间。
                // 该指标基础分与累计沉降同为 3，后果侧 `maximum` 组合结果不变，P/C 与风险
                // 等级不因新增该指标而移动。
                scoringThresholds:
                  indicatorId === POSSIBILITY_DEMO_INDICATOR_ID
                    ? [
                        {
                          thresholdId: "demo-th-chamber-pressure",
                          score: 3,
                          value: 300,
                          operator: "gte",
                        },
                      ]
                    : indicatorId === SETTLEMENT_SLOPE_DEMO_INDICATOR_ID
                      ? [
                          {
                            thresholdId: "demo-th-settlement-slope",
                            score: 3,
                            value: 1,
                            operator: "gte",
                          },
                        ]
                      : [
                          {
                            thresholdId: "demo-th-settlement",
                            score: 3,
                            value: 10,
                            operator: "gte",
                          },
                        ],
                gradeIntervals:
                  indicatorId === SETTLEMENT_SLOPE_DEMO_INDICATOR_ID
                    ? [
                        // 等级区间必须首尾相接且不重叠：上界缺省会当成 +∞，两段就叠在一起了。
                        { grade: "demo-level-1", lowerBound: 0, upperBound: 3 },
                        { grade: "demo-level-3", lowerBound: 3 },
                      ]
                    : [{ grade: "demo-level-3", lowerBound: 3 }],
                exceptionClauses: [],
                // 证据定位符必须命中 C15 保留的资料段，否则整份候选按证据未核实拒绝。
                evidenceLocator: { sourceSegmentId: retainedSourceSegments[0].sourceSegmentId },
                ruleVersion: {
                  entityId: `RULE-${indicatorId}`,
                  versionId: "1",
                },
                // 编制候选只能是待审状态：批准由 C07 审核决定，Agent 无权自行置为已批准。
                reviewStatus: "pending",
              },
              sourceVersionRef: retainedSourceSegments[0].sourceVersionRef,
              evidenceReferences: [
                {
                  locator: { sourceSegmentId: retainedSourceSegments[0].sourceSegmentId },
                  // 证据引用的 `sourceVersion` 是扁平版本引用；`sourceVersionRef` 才是带
                  // `reference` 包裹的来源版本。两者形状不同，不能互相套用。
                  sourceVersion: retainedSourceSegments[0].sourceVersionRef.reference,
                },
              ],
            },
          ],
        },
      });
      if (finalizedRule.status !== "completed" || !("candidateRef" in finalizedRule)) {
        throw new Error(`C19 候选收口失败: ${JSON.stringify(finalizedRule).slice(0, 1200)}`);
      }
      // 下一轮的检测基线就是本轮刚发布的这次释放。
      declaredBaseReleaseRefs.set(
        "structured-scoring-rule",
        await publishApprovedRelease(finalizedRule.candidateRef),
      );
    }

    // C11 冻结评估准备快照：评估子图 A0 的入口身份由它铸出，A1 再据此解析依据。
    // C11 冻结评估准备快照：评估子图 A0 的入口身份由它铸出，A1 再据此解析依据。
    // 授权要覆盖待评估风险记录登记的全部来源：冻结内部先按授权修订有界解析来源，
    // 读取再按记录自身的精确空间与来源复验，两者任一不覆盖都会以 AUTHORIZATION_DENIED 关闭。
    const preparationCommandId = `${PROJECT_ID}:c11-preparation`;
    const preparationSourceRefs = [
      ...new Map(
        [
          ...retainedSourceSegments.map((entry) => entry.sourceVersionRef),
          sourceA.sourceVersionRef,
        ].map((ref) => [ref.reference.entityId, ref]),
      ).values(),
    ];
    // 合成样本，待甲方复核。新增工序使空间产生新修订，历史记录继续指向原版本。
    let unit;
    if (pageMigration) {
      const issuedAt = new Date().toISOString();
      const govern = async (commandId, action) => {
        const result = await knowledgeGovernance.governSystem({
          sessionToken: adminSession.sessionToken,
          command: {
            schemaVersion: "1",
            scope: "system",
            commandId,
            idempotencyKey: commandId,
            issuedAt,
            action,
          },
        });
        if (result.kind !== "succeeded") throw new Error(commandId + JSON.stringify(result.error));
        return result.result;
      };
      const revision = await govern("demo-kind-submit", {
        kind: "submit-revision",
        definitionType: "engineering-process-kind",
        subjectKey: "变径空间扩挖",
        candidateArtifactRef: convertibleMetadataRef,
        evidenceReferences: [sampleEvidence],
      });
      const published = await govern("demo-kind-publish", {
        kind: "publish-approved-release",
        revisionRef: revision.knowledgeRevisionRef,
        effectiveFrom: issuedAt,
        reason: "合成样本，待甲方复核",
      });
      const maintain = async (kind, payload, target) => {
        const commandId = "demo-" + kind + (payload.monitoringSeriesRef?.reference.entityId ?? "");
        const authorization = await operatorAuth(
          commandId,
          "engineering-data." + kind,
          payload.sourceVersionRef ? [payload.sourceVersionRef] : [],
        );
        const result = await registry.unitMaintenance({
          kind,
          commandId,
          idempotencyKey: commandId,
          projectId: PROJECT_ID,
          actorId: authorization.actorId,
          issuedAt: NOW,
          authorization,
          payload,
          ...(target ? { unit: target } : {}),
        });
        if (result.kind !== "succeeded") throw new Error(commandId + JSON.stringify(result.error));
        return result.result;
      };
      const saved = await maintain("maintain-process", {
        operation: "save",
        businessSpatialScopeRef,
        position: 0,
        missingMaterials: [],
        reason: "合成样本，待甲方复核",
        definition: {
          name: "试验区段扩挖",
          kindRef: published.knowledgeReleaseRef.reference,
          ownership: "spatial",
          status: "active",
          effectivePeriod: { validFrom: issuedAt },
        },
      });
      unit = {
        businessSpatialScopeRef: saved.businessSpatialScopeRef,
        engineeringProcessRef: saved.processRef,
      };
      const create = { operation: "create", reason: "合成样本，待甲方复核" };
      const approvedModel = await publishApprovedRelease(
        await submitIdentificationPackage("process-model", {
          ...packageHeader,
          definitionType: "process-model",
          nodes: ["扩径准备", "变径空间扩挖", "刀盘扩径", "盾体扩径", "缩径转换"].map(
            (kind, index) => ({
              ...processNode("PN-EXPAND-0" + (index + 1), kind, ["准备"], ["完成"]),
              evidence: [knowledgeEvidence],
            }),
          ),
          dependencyEdges: [1, 2, 3, 4].map((n) => ({
            edgeId: "step-" + n,
            fromNodeId: "PN-EXPAND-0" + n,
            toNodeId: "PN-EXPAND-0" + (n + 1),
            relationType: "受力依赖关系",
            evidence: [knowledgeEvidence],
          })),
        }),
      );
      const processModelReleaseRef = {
        kind: "process-model-release",
        reference: approvedModel.reference,
      };
      await maintain("bind-process", {
        ...create,
        processRef: saved.processRef,
        processModelReleaseRef,
        nodeId: "PN-EXPAND-02",
      });
      acceptedRecordInput.placement = {
        unit,
        processModelReleaseRef,
        bindingStatus: "bound",
        classification: "assigned",
      };
      acceptedRecordInput.spatialScopeRefs = [unit.businessSpatialScopeRef];
      await maintain("bind-segment", { ...create, ...retainedSourceSegments[0] }, unit);
      for (const series of [settlementSeries, slurryPressureSeries])
        await maintain(
          "bind-monitoring-series",
          {
            ...create,
            monitoringSeriesRef: kindRef(
              "monitoring-series",
              series.seriesRef.reference.entityId,
              series.seriesVersionId,
            ),
          },
          unit,
        );
    }

    await insertRecord("record-auto", acceptedRecordInput);
    const dashboardRiskRefs = [];
    if (dashboardAcceptance) {
      for (let index = 0; index < 55; index += 1) {
        const suffix = `dashboard-${String(index).padStart(2, "0")}`;
        const recordRef = kindRef("standardized-risk-record", `risk-record:${suffix}`, "v2");
        await insertRecord(suffix, {
          ...acceptedRecordInput,
          recordRef,
          occurredAt: new Date(
            Date.parse("2030-06-01T07:00:00.000Z") + index * 1_000,
          ).toISOString(),
        });
        dashboardRiskRefs.push(recordRef);
      }
    }

    const freezeAssessment = async (commandId, snapshot, unit) => {
      const authorization = await operatorAuth(
        commandId,
        "engineering-data.assessment-preparation",
        preparationSourceRefs,
      );
      const frozen = await registry.freeze({
        commandId,
        idempotencyKey: commandId,
        projectId: PROJECT_ID,
        actorId: authorization.actorId,
        issuedAt: unit ? new Date().toISOString() : NOW,
        authorization,
        kind: "assessment-preparation",
        ...(unit && { unit }),
        payload: {
          riskInput: { kind: "standardized-risk-record", reference: recordAutoRef.reference },
          projectRevisionRef: { kind: "project-revision", reference: projectRevisionRef.reference },
          spatialScopeRef: unit?.businessSpatialScopeRef ?? spatialScopeRef,
          applicabilityMetadataSnapshotRef: snapshot,
          entryMode: "assess",
          triggerReasonCode: "demo-browser-preparation",
          monitoringSnapshotRefs: [
            settlementMonitoringSnapshotRef,
            slurryPressureMonitoringSnapshotRef,
          ],
        },
      });
      if (frozen.kind !== "succeeded" || frozen.result.kind !== "assessment-preparation")
        throw new Error(`C11 评估准备冻结失败: ${JSON.stringify(frozen).slice(0, 600)}`);
      return frozen.result.assessmentPreparationSnapshotRef;
    };
    const assessmentScope = unit?.businessSpatialScopeRef ?? spatialScopeRef;
    const assessmentSnapshot = unit
      ? await registerApplicabilitySnapshot("demo-migration-applicability", assessmentScope)
      : applicabilitySnapshotRef;
    const preparationSnapshotRef = await freezeAssessment(
      preparationCommandId,
      assessmentSnapshot,
      unit,
    );

    // C19 组装适用规则集：消费准备快照投影与已发布配置，产出待发布的规则集修订。
    const assemblyCommandId = `${PROJECT_ID}:c19-assembly`;
    // 组装经 C11 准备快照投影读取依据成员，内部按 `knowledge-modeling.assessment-basis`
    // 分支另签精确上下文；该分支只带 `read-project-business-facts`，但仍需覆盖准备快照登记的
    // 来源范围，否则下游复验会以 AUTHORIZATION_DENIED 关闭。
    const assemblyAuthorization = await operatorAuth(
      assemblyCommandId,
      "knowledge-modeling.assessment-basis",
      preparationSourceRefs,
    );
    const assembled = await scoringRules.assembleApplicableRuleSetRevision({
      requestId: assemblyCommandId,
      idempotencyKey: assemblyCommandId,
      projectId: PROJECT_ID,
      actorId: assemblyAuthorization.actorId,
      requestedAt: NOW,
      authorization: assemblyAuthorization,
      projectRevisionRef: { kind: "project-revision", reference: projectRevisionRef.reference },
      preparationSnapshotRef,
      applicabilitySnapshotRef: assessmentSnapshot,
      applicability: {
        constructionMethod: "变径盾构法",
        stratumCondition: "富水软弱地层",
        engineeringStage: "变径空间扩挖",
      },
      requiredAt: NOW,
      asOfRecordedAt: NOW,
      scoringPolicyRef: scoringRulesPolicy.policyRef,
      assemblyPolicyRef: scoringRulesPolicy.assemblyPolicyRef,
      compatibilityRef: scoringRulesPolicy.compatibilityRef,
      configurationSetRef,
    });
    if (assembled.kind !== "succeeded") {
      throw new Error(`C19 组装失败: ${JSON.stringify(assembled).slice(0, 600)}`);
    }
    declaredBaseReleaseRefs.set("applicable-rule-set", assembled.applicableRuleSetReleaseRef);

    // ---- C27 处置建议：Agent 任务契约与 C08 只读接缝 ----
    //
    // C27 按部署登记的 Agent 策略派生 C08 任务信封，候选经确定性校验后成为正式建议。
    // 任务定义的增量端口回指 C27 适配器自身——C27 既是任务定义的所有者，也是校验者，
    // 因此这里用延迟绑定打破构造期循环，不预先伪造候选。
    const responseAgentPolicy = createResponseAgentPolicy({ projectId: PROJECT_ID });
    const recommendationAdapterRef = {};
    const recommendationTaskDefinition = createResponseRecommendationTaskDefinition({
      policy: responseAgentPolicy,
      port: {
        validateIncrement: (input) => recommendationAdapterRef.current.validateIncrement(input),
        finalizeIncrement: (input) => recommendationAdapterRef.current.finalizeIncrement(input),
      },
    });
    /**
     * C29 校准建议的 Agent 任务定义：领域校验由 C29 自己在 `createSuggestion` 收口，
     * 任务定义这一侧只做候选自洽校验（证据条数、操作条数、引用绑定）。
     */
    const calibrationAgentPolicy = {
      definitionRef: CALIBRATION_VALIDATION_POLICY.definitionRef,
      toolPolicyRef: CALIBRATION_VALIDATION_POLICY.toolPolicyRef,
      incrementSchemaRef: CALIBRATION_VALIDATION_POLICY.incrementSchemaRef,
      validationPolicyRef: CALIBRATION_VALIDATION_POLICY.validationPolicyRef,
      budgetPolicy: CALIBRATION_VALIDATION_POLICY.budgetPolicy,
      evidenceRequirementCount: CALIBRATION_VALIDATION_POLICY.evidenceRequirementCount,
      maxOperations: CALIBRATION_VALIDATION_POLICY.maxOperations,
    };
    /**
     * C29 校验工件的引用：版本必须等于真实登记工件的正文摘要，否则任务收口打开该引用时
     * 会被工件守卫判为不存在。登记与引用走同一个派生函数，两处不会漂移。
     */
    const calibrationValidationBody = (taskRef, resultRef, bound) =>
      JSON.stringify({ schemaVersion: "1", taskRef, resultRef, bound });
    const calibrationValidationArtifactId = (taskRef) =>
      `demo-c29-validation:${taskRef.reference.entityId}`;
    const calibrationValidationArtifactRef = (taskRef, resultRef, bound) => ({
      kind: "content-artifact",
      reference: {
        entityId: calibrationValidationArtifactId(taskRef),
        versionId: `sha256:${sha(calibrationValidationBody(taskRef, resultRef, bound))}`,
      },
    });

    const calibrationTaskDefinition = createCalibrationSuggestionTaskDefinition({
      policy: calibrationAgentPolicy,
      port: {
        // 端口方法名是 `validateIncrement` / `finalizeIncrement`；这里写任务定义层的同名方法
        // 会让工厂在调用时拿到 undefined，校验步骤直接抛 TypeError。
        // 候选自洽：任务、结果与冻结输入三个引用必须落在本次任务上。
        validateIncrement: ({ candidate, task }) => {
          const bound =
            candidate.taskRef.reference.entityId ===
              task.envelope.agentTaskRef.reference.entityId &&
            candidate.resultRef.agentTaskRef.reference.entityId ===
              task.envelope.agentTaskRef.reference.entityId;
          return {
            schemaVersion: "1",
            items: [
              {
                checkId: "candidate-bound-to-task",
                disposition: bound ? "accepted" : "rejected",
                // 被拒项按契约必须带拒收类别，证据取候选自带的那些引用。
                ...(bound ? {} : { rejectionClass: "repairable" }),
                reasonCode: bound ? "candidate-bound" : "candidate-task-mismatch",
                evidenceReferences: candidate.evidenceReferences,
              },
            ],
            disposition: bound ? "accepted" : "rejected",
            ...(bound ? {} : { rejectionClass: "repairable" }),
            // 工件引用版本必须按内容摘要给出（契约要求 `sha256:<64 hex>`），
            // 不能用递增序号占位。
            validationArtifactRef: calibrationValidationArtifactRef(
              task.envelope.agentTaskRef,
              candidate.resultRef,
              bound,
            ),
            validatedAt: NOW,
          };
        },
        finalizeIncrement: ({ candidate, task }) =>
          buildCompletedAgentTaskResult(task.envelope.agentTaskRef, {
            kind: "calibration-suggestion",
            reference: candidate.inputSnapshotRef.reference,
          }),
      },
    });
    registeredAgentTaskDefinitions.push(recommendationTaskDefinition, calibrationTaskDefinition);
    const recommendationAgentTasks = new PostgresAgentTaskAdapter({
      db: appRuntime.db,
      // 同一注册表承载 C27 与 C29 两类任务定义，C29 读的也是这一个适配器里的完成任务。
      registry: new AgentTaskDefinitionRegistry([
        recommendationTaskDefinition,
        calibrationTaskDefinition,
      ]),
      transactionUnit,
      artifactStore,
      referenceGuard: artifactStore.referenceGuard,
      authorization: access,
    });

    /**
     * C08 记账工件：任务信封、候选、增量与动作结果都按 C04 登记真实工件，引用进入
     * C08 行与领域事实。用途码与媒体类型取任务定义族既有取值，不另造一套。
     */
    const agentArtifact = async (artifactId, purposeCode, mediaType, value) =>
      await putJson(
        artifactId,
        purposeCode,
        value,
        agentArtifactAuth,
        "submit-rule-and-knowledge-revision",
      );
    // 记账工件按知识提交分支签发、写动作用 `submit-rule-and-knowledge-revision`。
    const agentArtifactAuth = await operatorAuth(
      "demo-c08-bookkeeping",
      "knowledge-modeling.submit-revision",
    );
    const agentIntentArtifactRef = await agentArtifact(
      "demo-c08-action-intent",
      "agent-action-intent",
      "application/vnd.riskflow.agent-action-intent+json",
      { schemaVersion: "1", role: "agent-action-intent" },
    );
    const agentCandidateArtifactRef = await agentArtifact(
      "demo-c08-candidate",
      "agent-candidate",
      "application/vnd.riskflow.agent-candidate+json",
      { schemaVersion: "1", role: "agent-candidate" },
    );
    const agentIncrementArtifactRef = await agentArtifact(
      "demo-c08-increment",
      "agent-increment",
      "application/vnd.riskflow.agent-increment+json",
      { schemaVersion: "1", role: "agent-increment" },
    );
    const agentActionResultArtifactRef = await agentArtifact(
      "demo-c08-action-result",
      "agent-action-result",
      "application/vnd.riskflow.agent-action-result+json",
      { schemaVersion: "1", role: "agent-action-result" },
    );

    /**
     * C28 人工反馈文档工件（人工提交的业务输入，非「播种已写成功」）。
     *
     * `warning-response.record-feedback` 的 `feedbackArtifactRef` 必须指向按
     * `warning-response.feedback-artifact` 用途码真实登记的工件：C28 在记录反馈的同一
     * 事务里以 `knowledge-modeling.measure-candidates` 分支读取正文并校验用途码。正文是
     * 一份人工填写的反馈说明，由 C28 解析为 JSON 后随反馈记录一起持久回读。
     */
    /**
     * 反馈工件的写入口按 C28 的读取接缝对齐：同一 `knowledge-modeling.measure-candidates`
     * 分支、同一个 `start-identification` 动作。写读两侧分支与动作一致，工件才在
     * 记录反馈时以用途码命中并被 C28 解析。
     */
    const feedbackArtifactAuth = await operatorAuth(
      "demo-c28-feedback-artifact",
      "knowledge-modeling.measure-candidates",
      [sourceA.sourceVersionRef],
    );
    const feedbackArtifactRef = await putJson(
      "demo-c28-feedback-document",
      FEEDBACK_ARTIFACT_PURPOSE_CODE_V1,
      {
        schemaVersion: "1",
        summary: "处置后地表沉降实测值仍高于采纳前趋势预测，反馈至本次处置闭环。",
        observations: [
          "执行后监测快照的地表沉降累计值与采纳前趋势外推值存在超过阈值的偏差。",
          "已按采纳建议完成现场复核，未再新增处置动作。",
        ],
        recordedByRole: "field-responder",
        // 反馈文档按证据引用回指本次评估所用的真实来源段，不写不存在的来源。
        evidenceReferences: [
          {
            locator: {
              sourceSegmentId: `${sourceA.sourceVersionRef.reference.entityId}-chapter_1-segment_1`,
            },
            sourceVersion: sourceA.sourceVersionRef.reference,
          },
        ],
      },
      feedbackArtifactAuth,
      "start-identification",
    );

    /**
     * C08 有界任务的真实驱动（合成样本、待甲方复核）。
     *
     * 走完整生命周期：启动 → 领取 → 预留动作（消耗预算）→ 领域定义逐项校验候选 →
     * 登记候选版本 → 领域定义收口增量 → 完成动作与任务。候选是冻结的合成选择，
     * 接受与否由领域的确定性校验决定；这里不预置结论，也不返回伪造的成功引用。
     */
    const driveAgentTask = async (input) => {
      const taskRef = input.taskRef ?? (await startAgentTaskFor(input.startCommand));
      // 动作身份按任务引用派生：任务可能由调用方先启动再交回驱动（此时没有启动命令），
      // 用 `input.startCommand.commandId` 会读到 undefined。
      const actionPrefix = input.startCommand?.commandId ?? taskRef.reference.entityId;
      let claim;
      for (let attempt = 0; attempt < 32; attempt += 1) {
        claim = await agentTasks.claim({ workerId: input.workerId, leaseDurationMs: 600_000 });
        if (claim === undefined) break;
        if (claim.task.envelope.agentTaskRef.reference.entityId === taskRef.reference.entityId)
          break;
        await agentTasks.releaseLease({
          taskRef: claim.task.envelope.agentTaskRef,
          workerId: input.workerId,
          leaseToken: claim.leaseToken,
          status: "cancelled",
        });
        claim = undefined;
      }
      if (claim === undefined) throw new Error("C08 领取本任务失败");
      const actionId = `${actionPrefix}:model-invocation`;
      const reservation = await agentTasks.reserveAction({
        taskRef,
        workerId: input.workerId,
        leaseToken: claim.leaseToken,
        actionId,
        reservationId: `${actionId}:reservation`,
        actionType: "model-invocation",
        sequence: 0,
        idempotencyKey: actionId,
        intentArtifactRef: agentIntentArtifactRef,
        amount: { modelInvocations: 1 },
      });
      const increment = input.buildIncrement(reservation.task);
      const validation = AgentValidationResultV1Schema.parse(
        await input.definition.validateCandidate(increment, reservation.task),
      );
      const rejected = validation.items.some((item) => item.disposition === "rejected");
      // 结果引用必须在登记候选时就写上：C08 读完成任务按「候选行保存的公共结果引用」
      // 核对任务结果，候选行没有 `result_ref` 就永远读不回完成结果。
      // 候选版本与后续动作、任务收口一律用 C08 适配器自己的时钟。运行单的 `issuedAt` 早于
      // 本次领取，把它传给收尾调用会让尝试行的 `lease_until` 落到 `started_at` 之前，
      // 被 `agent_task_attempts_lease_ck` 判为非法的租约时间线。
      const finalized = input.definition.finalizeCandidate
        ? await input.definition.finalizeCandidate(increment, reservation.task)
        : undefined;
      await agentTasks.recordCandidate({
        candidate: AgentCandidateVersionV1Schema.parse({
          schemaVersion: "1",
          taskRef,
          candidateVersion: 1,
          parentCandidateVersion: 0,
          candidateArtifactRef: agentCandidateArtifactRef,
          incrementArtifactRef: input.incrementArtifactRef ?? agentIncrementArtifactRef,
          validation,
          ...(finalized === undefined ? {} : { resultRef: finalized }),
          disposition: rejected ? "rejected" : "pending",
          ...(rejected ? { rejectionClass: "repairable" } : {}),
          createdAt: new Date().toISOString(),
        }),
        workerId: input.workerId,
        leaseToken: claim.leaseToken,
      });
      if (rejected) {
        await agentTasks.failAction({
          taskRef,
          workerId: input.workerId,
          leaseToken: claim.leaseToken,
          actionId,
          error: makeAgentError({
            code: "AGENT_VALIDATION_REJECTED",
            category: "validation",
            stage: `${input.workerId}.validation`,
            taskRef,
            reasonCode: "increment-outside-frozen-input",
          }),
          resultArtifactRef: agentActionResultArtifactRef,
          usage: emptyAgentBudgetUsage(),
        });
        await agentTasks.releaseLease({
          taskRef,
          workerId: input.workerId,
          leaseToken: claim.leaseToken,
          status: "released",
        });
        return { kind: "rejected", taskRef, validation };
      }
      await agentTasks.completeAction({
        taskRef,
        workerId: input.workerId,
        leaseToken: claim.leaseToken,
        actionId,
        resultArtifactRef: agentActionResultArtifactRef,
        usage: emptyAgentBudgetUsage(),
        activeWallClockMs: 1_000,
      });
      await agentTasks.completeTask({
        taskRef,
        workerId: input.workerId,
        leaseToken: claim.leaseToken,
        resultRef: finalized,
      });
      return {
        kind: "completed",
        taskRef,
        ...(finalized === undefined ? {} : { resultRef: finalized }),
        validation,
      };
    };

    const agentTasks = recommendationAgentTasks;

    /** 启动一个 C08 有界任务：授权按启动命令的 commandId 现签，不复用其它用途的上下文。 */
    const startAgentTaskFor = async (startCommand) => {
      const started = await agentTasks.startTask(
        StartAgentTaskCommandV1Schema.parse({
          ...startCommand,
          authorization: await operatorAuth(startCommand.commandId, "agent-task.start-task", [
            ...downstreamSourceVersionRefs,
          ]),
        }),
      );
      if (started.kind !== "succeeded") {
        throw new Error(`C08 start-task 失败: ${JSON.stringify(started).slice(0, 500)}`);
      }
      return started.result.agentTaskRef;
    };

    /**
     * C27 组合 Agent 接缝（真实 C08 任务，合成样本、待甲方复核）。
     *
     * 候选选择按已发布措施库冻结（按 `measureId` 升序），是否落在本次冻结候选集合内
     * 由 C27 的确定性校验判定：被拒就按 `repairable` 收口，任务不会带着未通过校验的
     * 增量完成。正式建议仍由 C27 随后的三项校验与人工采纳决定。
     */
    const RECOMMENDATION_WORKER_ID = "demo-c27-recommendation-worker";
    /**
     * C29 校准组合 Agent 接缝（真实 C08 任务，合成样本、待甲方复核）。
     *
     * 增量是 C29 领域候选的完整正文，按 `agent-increment` 用途码登记为真实工件：C29
     * 随后的 `createSuggestion` 会按该引用回读并对冻结目标文档做确定性校验，候选是否
     * 成立由它裁决，这里不预判。操作取自已发布的风险可接受阈值，把可接受等级上限放宽
     * 一级——放宽而非收紧，避免把演示数据推成「全部越限」。
     */
    const CALIBRATION_WORKER_ID = "demo-c29-calibration-worker";
    const calibrationAgent = {
      ensureTask: async (input) => {
        const commandId = `${input.actionId}:calibration-agent`;
        const taskRef = await agentTasks
          .startTask(
            StartAgentTaskCommandV1Schema.parse({
              kind: "start-task",
              commandId,
              idempotencyKey: commandId,
              projectId: input.run.projectId,
              actorId: input.run.actorId,
              issuedAt: input.run.issuedAt,
              authorization: await operatorAuth(commandId, "agent-task.start-task", [
                ...downstreamSourceVersionRefs,
              ]),
              payload: {
                taskType: "calibration-suggestion",
                triggerMode: "embedded",
                parentRunRef: input.run.runRef,
                // 任务信封冻结的输入必须是冻结输入**工件**引用（C29 按 content-artifact 读取它
                // 取回快照正文）；快照引用只留在候选正文里。
                frozenInputRef: input.frozenInputRef,
                modelDeploymentRef: calibrationAgentPolicy.budgetPolicy.modelDeploymentRef,
                promptTemplateRef: calibrationAgentPolicy.budgetPolicy.promptTemplateRef,
                toolPolicyRef: calibrationAgentPolicy.toolPolicyRef,
                budgetPolicyRef: calibrationAgentPolicy.budgetPolicy.policyRef,
                incrementSchemaRef: calibrationAgentPolicy.incrementSchemaRef,
                validationPolicyRef: calibrationAgentPolicy.validationPolicyRef,
              },
            }),
          )
          .then((result) => (result.kind === "succeeded" ? result.result.agentTaskRef : undefined));
        if (taskRef === undefined) {
          return { kind: "failed", reasonCode: "calibration-agent-task-not-started" };
        }
        // 结果引用由任务身份派生，候选正文与任务结果引用同一个，因此先算引用再写工件。
        const resultRef = buildCompletedAgentTaskResult(taskRef, {
          kind: "calibration-suggestion",
          reference: input.inputSnapshotRef.reference,
        });
        const candidate = CalibrationCandidateV1Schema.parse({
          schemaVersion: "1",
          taskRef,
          resultRef,
          inputSnapshotRef: input.inputSnapshotRef,
          rationale: "偏差超出当前可接受阈值上限，放宽一档后复核是否需要收紧监测。",
          evidenceReferences: DEMO_CALIBRATION_EVIDENCE,
          operations: DEMO_CALIBRATION_OPERATIONS,
        });
        const incrementArtifactRef = await putBody(
          `${commandId}:increment`,
          "agent-increment",
          new TextEncoder().encode(JSON.stringify(candidate, null, 2)),
          "application/vnd.riskflow.agent-increment+json",
          agentArtifactAuth,
          "submit-rule-and-knowledge-revision",
        );
        // 校验工件必须真实登记：任务收口会按 `validationArtifactRef` 打开它，
        // 只给引用不落库会被工件守卫判为引用不存在。
        // 工件标识必须与端口给出的引用逐字一致：任务收口按引用去打开，登记用别的 id
        // 就会在守卫处被判为引用不存在。
        const validationBodyJson = calibrationValidationBody(taskRef, resultRef, true);
        await putBody(
          calibrationValidationArtifactId(taskRef),
          // 任务收口按 `agent-validation` 用途打开校验工件，登记用途必须与之一致。
          "agent-validation",
          new TextEncoder().encode(validationBodyJson),
          "application/vnd.riskflow.agent-validation+json",
          agentArtifactAuth,
          "submit-rule-and-knowledge-revision",
        );

        const driven = await driveAgentTask({
          workerId: CALIBRATION_WORKER_ID,
          issuedAt: input.run.issuedAt,
          definition: calibrationTaskDefinition,
          taskRef,
          startCommand: undefined,
          incrementArtifactRef,
          buildIncrement: () => candidate,
        });
        if (driven.kind === "rejected") {
          return { kind: "failed", reasonCode: "calibration-increment-rejected" };
        }
        return {
          kind: "completed",
          agentTaskRef: driven.taskRef,
          agentTaskResultRef: driven.resultRef,
        };
      },
    };

    const recommendationAgent = {
      resolveSiteContextRef: async (input) => ({
        entityId: `demo-site-context:${input.run.runRef.reference.entityId}`,
        versionId: "1",
      }),
      ensureTask: async (input) => {
        const commandId = `${input.actionId}:agent`;
        const driven = await driveAgentTask({
          workerId: RECOMMENDATION_WORKER_ID,
          issuedAt: input.run.issuedAt,
          definition: recommendationTaskDefinition,
          startCommand: {
            kind: "start-task",
            commandId,
            idempotencyKey: commandId,
            projectId: input.run.projectId,
            actorId: input.run.actorId,
            issuedAt: input.run.issuedAt,
            payload: {
              taskType: "response-recommendation",
              triggerMode: "embedded",
              parentRunRef: input.run.runRef,
              frozenInputRef: input.queryResultRef,
              modelDeploymentRef: responseAgentPolicy.budgetPolicy.modelDeploymentRef,
              promptTemplateRef: responseAgentPolicy.budgetPolicy.promptTemplateRef,
              toolPolicyRef: responseAgentPolicy.toolPolicyRef,
              budgetPolicyRef: responseAgentPolicy.budgetPolicy.policyRef,
              incrementSchemaRef: responseAgentPolicy.incrementSchemaRef,
              validationPolicyRef: responseAgentPolicy.validationPolicyRef,
            },
          },
          buildIncrement: () =>
            ResponseRecommendationIncrementV1Schema.parse({
              schemaVersion: "1",
              selections: DEMO_MEASURE_IDS.map((measureId, index) => ({
                measureId,
                order: index + 1,
              })),
            }),
        });
        if (driven.kind === "rejected") {
          return { kind: "failed", reasonCode: "recommendation-increment-rejected" };
        }
        return {
          kind: "completed",
          agentTaskRef: driven.taskRef,
          agentTaskResultRef: driven.resultRef,
        };
      },
    };

    // ---- C34 处置只读（design D-05）：C27→C28→C29→C41→C26 的组合窄读 ----
    //
    // 五者的 C34 读视图只消费 db 与 C06 授权复验；策略、证明、图执行器等写路径接缝
    // 一律显式未接线——它们属于处置写入，不在本装配的读取面内。
    // C41 决定读由下方 humanDecisionFeedback 提供；本持有者在构造完成后才被填实。
    const recommendationRouteDecisionsRef = { current: undefined };
    // C41 决定读在本适配器之后构造（同下文 humanDecisionFeedback），因此这里转发到
    // 运行时的实际读入口，首次调用时解析。正式建议的未决判定只认 C41 的真实决定。
    const recommendationRouteDecisions = {
      readRouteDecision: (input) =>
        recommendationRouteDecisionsRef.current.readRouteDecision(input),
    };
    const ch9RecommendationRisk = searchDockAcceptance
      ? await registerExternalRiskEvent("ch9-acknowledged")
      : undefined;
    const scoringReview = {
      withEvidence: await createSyntheticScoringReview("with-evidence", {
        withEvidence: true,
      }),
      missingEvidence: await createSyntheticScoringReview("missing-evidence", {
        withEvidence: false,
      }),
    };

    const recommendation = createPostgresRecommendationAdapter({
      approval,
      db: appRuntime.db,
      transactionUnit,
      access,
      artifactStore,
      routeDecisions: recommendationRouteDecisions,
      reader: new PostgresRecommendationContextReader({
        db: appRuntime.db,
        artifactStore,
        basis: scoringRules,
        configuration: assessmentConfiguration,
        runtimePolicies: () => ({
          generationPolicyRef: DEMO_RUNTIME_POLICY_REFS.responseGenerationPolicyRef,
          validationPolicyRef: DEMO_RUNTIME_POLICY_REFS.responseValidationPolicyRef,
          agentPolicyRef: DEMO_RUNTIME_POLICY_REFS.responseAgentPolicyRef,
          reviewPolicyRef: DEMO_RUNTIME_POLICY_REFS.reviewPolicyRef,
        }),
        // C27 自身查询上下文只带处置域能力；依据集合与配置正文按知识读用途另签，
        // 否则 `readAssessmentBasisReleaseSet` 恒返回 unavailable，正式建议永不成立。
        authorizeDownstream,
      }),
      policies: createRecommendationPolicies({
        projectId: PROJECT_ID,
        // 现场上下文必须与候选集合落在同一空间修订上，否则正式建议关闭失败。
        spatialScopeRef: unit?.businessSpatialScopeRef ?? spatialScopeRef,
        // 生成策略按已入库的风险记录绑定风险事件分类；演示只登记自动路线那条。
        bindings: [
          {
            riskInputRef: {
              kind: "standardized-risk-record",
              reference: { entityId: recordAutoRef.reference.entityId, versionId: "1" },
            },
            riskEventCategory: "地表沉降超限",
          },
          ...(ch9RecommendationRisk === undefined
            ? []
            : [
                {
                  riskInputRef: ch9RecommendationRisk,
                  riskEventCategory: "地表沉降超限",
                },
              ]),
        ],
        // 目标指标与已复核证据都取 C18 已发布集合里的标识：沿用旧夹具的 `MS-001`
        // 或指标显示名会让三项校验在「措施不在冻结候选/指标不匹配」处关闭失败。
        targetIndicators: DEMO_CONFIGURATION_INDICATOR_IDS.map((indicatorItem) => ({
          indicatorItem,
          targetValue: 10,
        })),
        reviewedStandardEvidence: DEMO_MEASURE_IDS.map((measureId) => ({
          measureId,
          evidenceItem: "监测日报",
        })),
        // 现场上下文取本次评估所在工序的真实事实：工序节点、状态与可用资源都来自
        // 变径空间扩挖这条工序，证据回指资料 A 的真实来源段。
        siteProcess: {
          processNodeRef: { entityId: "PN-EXPAND-02", versionId: "1" },
          processStatus: "施工中",
          availableResources: ["注浆设备"],
          constraints: [],
          evidenceReferences: [
            {
              locator: {
                sourceSegmentId: `${sourceA.sourceVersionRef.reference.entityId}-chapter_1-segment_1`,
              },
              sourceVersion: sourceA.sourceVersionRef.reference,
            },
          ],
        },
      }),
      agentTasks: recommendationAgentTasks,
      // C27 增量校验与候选建档的用途授权：按任务信封里的请求者本人签发，签发身份与
      // `invocationId` 必须逐字等于适配器复验时用的那个，否则 C06 判身份绑定不符。
      //
      // 来源集必须与下游其它分支同一份：候选工件把冻结候选集合登记为父工件，而候选集合
      // 的访问快照已并入配置文档的来源授权；少请求一个来源，C04 的父工件 `containsAll`
      // 复验就会以 `ARTIFACT_ACCESS_DENIED` 关闭，写不出一份可追溯的正式建议。
      taskAuthorization: {
        authorize: async ({ task, purpose }) => {
          const sessionToken = sessionsByAccountId.get(task.envelope.actorId);
          if (sessionToken === undefined) {
            throw new Error(`no demo session for actor ${task.envelope.actorId}`);
          }
          return (
            await access.authorize({
              invocation: { kind: "human-session", sessionToken },
              invocationId: `${task.envelope.agentTaskRef.reference.entityId}:${purpose}`,
              projectId: task.envelope.projectId,
              branch: "warning-response.create-candidate",
              requestedSpatialScopeRefs: [...task.envelope.authorization.spatialScopeRefs],
              requestedSourceVersionRefs: [...downstreamSourceVersionRefs],
            })
          ).context;
        },
      },
    });
    recommendationAdapterRef.current = recommendation;
    /**
     * C28 生产预测执行器：按已发布 C18 策略的唯一 requiredRef 装配，
     * 模型正文只经 C04 受权读取，风险状态只经 C25 只读投影重算。
     * 不下发命令能力；两个读取分支在各自 branch 上以调用者身份另取读取能力。
     */
    const forecastExecutors = createProductionEffectForecastExecutorsV1({
      // 模型工件经 C04 登记后拿到的是内容寻址引用（versionId 是 sha256 摘要），
      // 策略冻结的 `requiredRef` 是占位字面量 `{demo-policy-forecast, 1}`；执行器按精确
      // requiredRef 读取，所以这里用真实登记引用替换占位值，不改策略文档本身。
      policies: DEMO_FORECAST_POLICIES.map((policy) => ({
        ...policy,
        requiredRef: forecastModelArtifactRef.reference,
      })),
      models: createEffectForecastModelReaderV1({ artifactStore }),
      assessment: assessmentEngine,
      authorizeDownstream,
    });
    // 独立行动与建议链共用真实精确发布和正文读取，保持父请求的空间及来源上限。
    const measureReleaseReader = createPostgresKnowledgeGovernanceReadAdapter({
      db: appRuntime.db,
      access,
      artifactStore,
      // 治理读按精确登记工件取 manifest 选定合法用途（design D-06）。
      readManifest: artifactStore.readManifest,
    });
    const responseContext = createPostgresResponseLifecycleContextReader({
      db: appRuntime.db,
      access,
      artifactStore,
      basis: scoringRules,
      monitoring: monitoringStore,
      readStagePolicy: (input) => assessmentConfiguration.readPublishedConfigurationMember(input),
      measureReleases: {
        readPublishedMeasureReleases: async (input) => {
          const sourceVersionRefs = input.authorization.sourceAccessGrantRefs.map((grant) => {
            const source = sourceVersionsByGrant.get(
              `${grant.reference.entityId}\u0000${grant.reference.versionId}`,
            );
            if (source === undefined) throw new Error("measure source grant unavailable");
            return source;
          });
          const confirmed = [];
          for (const [index, reference] of input.measureLibraryReleaseRefs.entries()) {
            const queryId = `${input.requestId}:measure-release:${index}`;
            const authorization = await authorizeDownstream({
              branch: "knowledge-modeling.governance-read",
              invocationId: queryId,
              projectId: input.authorization.projectId,
              actorId: input.authorization.actorId,
              requestedSpatialScopeRefs: input.authorization.spatialScopeRefs,
              requestedSourceVersionRefs: sourceVersionRefs,
            });
            if (
              !isAuthorizationSubset(
                { ...input.authorization, grantedActions: authorization.grantedActions },
                authorization,
              )
            )
              throw new Error("measure release authorization exceeded request");
            const result = await measureReleaseReader.read({
              kind: "governance-read",
              queryId,
              projectId: authorization.projectId,
              actorId: authorization.actorId,
              requestedAt: input.requestedAt,
              authorization,
              payload: {
                operation: "read-definition-release",
                knowledgeReleaseRef: { kind: "knowledge-release", reference },
              },
            });
            if (
              result.kind !== "succeeded" ||
              result.result.definitionType !== "measure-library" ||
              result.result.releaseRef.reference.entityId !== reference.entityId ||
              result.result.releaseRef.reference.versionId !== reference.versionId
            ) {
              return [];
            }
            confirmed.push(reference);
          }
          return confirmed;
        },
      },
      authorizeDownstream,
    });
    const responseLifecycle = createPostgresResponseLifecycleAdapter({
      approval,
      db: appRuntime.db,
      transactionUnit,
      access,
      reader: responseContext,
      forecastExecutors,
    });
    const calibration = createPostgresCalibrationAdapter({
      approval,
      db: appRuntime.db,
      transactionUnit,
      access,
      deviationFacts: responseLifecycle,
      inputSnapshots: assessmentEngine,
      basis: scoringRules,
      artifactStore: authorizedArtifactStore,
      // C29 只消费 C07 的审批批准证明，不声明完整复核端口；治理只消费 C16
      // `submit-revision`，不触达发布、停用或回滚。三者都是本装配已有的真实适配器。
      agentResults: recommendationAgentTasks,
      reviews: reviewAudit,
      governance: { govern: (command) => knowledgeGovernance.govern(command) },
      authorizeDownstream,
    });
    const humanDecisionFeedback = createPostgresHumanDecisionFeedbackAdapter({
      approval,
      recommendationForCandidate: recommendation,
      db: appRuntime.db,
      transactionUnit,
      access,
      authorizeDownstream,
      // C41 发起的是真实 C30 运行，不走测试替身。父图组合根在本适配器之后构造（它依赖本
      // 适配器作为采纳证明），因此这里转发到运行时的实际写入口，首次调用时解析。
      workflow: {
        startRun: (command) => riskFlowComposition.runtime.workflowPort.startRun(command),
        resumeRun: (command) => riskFlowComposition.runtime.workflowPort.resumeRun(command),
        cancelRun: (command) => riskFlowComposition.runtime.workflowPort.cancelRun(command),
      },
      bindingProof: workflow.bindingProof,
      assessmentProof: assessmentEngine,
      runCompletionProof: workflow.runCompletionProof,
      resolveFeedbackPolicies: async () => ({
        deviationPolicyRef: publishedConfigurationReleaseRefs.get("deviation-policy").reference,
        calibrationAgentPolicyRef: DEMO_RUNTIME_POLICY_REFS.calibrationAgentPolicyRef,
      }),
      responseLifecycle,
      responseContext,
      // 服务端已发布的入口控制，绝不取自客户端载荷。
      workflowStartControl: {
        graphVersion: DEMO_RISK_FLOW_CONFIG.subGraphVersions.assessment,
        retryPolicyRef: DEMO_RISK_FLOW_CONFIG.retryPolicyRef,
      },
    });
    // C41 决定读此时才可用：正式建议的未决判定只认它的真实决定。
    recommendationRouteDecisionsRef.current = humanDecisionFeedback;
    const warningLifecycle = createPostgresWarningLifecycleAdapter({
      feedbackArtifactCatalog: artifactStore.listFeedbackArtifacts,
      assessmentRead: assessmentEngine,
      recordCatalog: identificationRead,
      spatialNameReader: (projectId, refs) => registry.readSpatialNames(projectId, refs),
      db: appRuntime.db,
      transactionUnit,
      access,
      assessmentContext: new PostgresWarningAssessmentContextReader({ db: appRuntime.db }),
      runtimePolicies: createWarningRuntimePolicies({
        projectId: PROJECT_ID,
        // 通知接收主体取已登录账号的精确账户引用；不从用户名或文案推断主体。
        // 收件人集合要求唯一且规范升序（C25 预警策略 strict Schema）。
        recipientActorIds: [
          operatorSession.accountRef.entityId,
          responderSession.accountRef.entityId,
          viewerSession.accountRef.entityId,
        ].sort(),
        responseDirectionByTriggerType: {
          风险等级超过风险可接受阈值: "评估并制定处置方案",
          监测指标越限: "加密监测并复核处置范围",
          "趋势/加速度/异常评分越限": "趋势复核与现场核查",
          多指标联合规则命中: "联合规则专项处置",
        },
      }),
      authorizeDownstream,
      recommendations: recommendation,
      routeDecisions: humanDecisionFeedback,
      lifecycle: responseLifecycle,
      calibration,
    });

    /**
     * 评估图组合根（design D-11）：真实 checkpointer + C11 准备冻结 + C19 依据 + C25 评估
     * + C26 预警 + C27 处置 + C28 预测偏差 + C29 校准，全部指向本装配已建的所属适配器。
     *
     * 启动/恢复/取消三类运行控制各自按请求的精确 branch 复验当前授权；本演示装配不下发
     * 任何领域写命令，因此 `workflow` 端口保持未接线并显式失败——组合根可以构建，
     * 但不会在没有真实调用者的情况下凭空登记一次运行。
     */
    const assessmentComposition = createAssessmentGraphComposition({
      db: appRuntime.db,
      transactionUnit,
      artifactStore,
      authorization: access,
      runtimeAuthorization: {
        // 运行时端口约定：复验不通过返回 `undefined`，由运行时自己收口成
        // `RiskFlowGraphRunErrorV1`。这里若把 C06 的 AccessServiceError 直接抛出去，
        // 会被 requireRunError 归为 `unclassified-failure`，把「授权被拒」伪装成
        // 「技术故障、可重试」——同一个失败两种读法，验收无从断言。
        verifyCurrent: async (input) => {
          try {
            return (
              await access.verify({
                authorizationContextRef: input.authorization.authorizationContextRef,
                invocationId: input.invocationId,
                projectId: input.projectId,
                branch: input.branch,
                requestedSpatialScopeRefs: [],
                requestedSourceVersionRefs: [],
                requestedAt: input.requestedAt,
              })
            ).context;
          } catch {
            return undefined;
          }
        },
      },
      checkpointer,
      engineeringData: registry,
      basis: scoringRules,
      // C19 的 `assessment-basis` 解析落在 C17/C19 适配器上（按冻结准备快照物化
      // `assessment-basis-release-set`）；知识治理适配器只有 `resolveGovernedReleases`，
      // 不实现该分支，传错对象会在 A1 直接抛「resolve is not a function」。
      basisResolver: scoringRules,
      runtimePolicies: createRiskAssessmentRuntimePolicies({ projectId: PROJECT_ID }),
      riskAssessment: assessmentEngine,
      warning: warningLifecycle,
      recommendation,
      recommendationAgent,
      responseLifecycle,
      calibration,
      calibrationAgent,
      // 分段入口的冻结策略目录由部署持有：预测与校准策略只按调用方给出的精确依据集合
      // 引用解析，引用未登记即 `unavailable`，不回退到内建默认策略。
      policies: createAssessmentPolicyCatalog({
        projectId: PROJECT_ID,
        basisReader: scoringRules,
        authorizeDownstream,
        // 冻结引用必须是 C18 真实发布的 `forecast-policy` 释放：C28 会按依据集合读回该成员
        // 并逐项比对，返回策略自身的内容引用会被判 `response-forecast-policy-mismatch`。
        forecastPolicyRef: publishedConfigurationReleaseRefs.get("forecast-policy")?.reference,
      }),
      // 同一真实 C06 access：图按用途另签下游上下文（C11 冻结等），不复用运行上下文。
      authorizeDownstream,
    });
    // 合成样本，待甲方复核。此工程未发布识别策略集。真实 C24 在 I1 登记
    // knowledge-preparation 等待并保存检查点，不执行依赖该策略的检索与生成。
    const identificationAuth = createDeploymentIdentificationAuthorizationV1({
      access,
      authorizationScope: { authorizeCurrent: authorizeDownstream, authorizeDownstream },
    }).identificationGraph;
    const unavailable = () => {
      throw new Error("此验收工程尚未发布识别策略集");
    };
    const candidate = new RiskCandidateFinalizationService({
      resultStore: finalizationAdapter,
      recordStore: finalizationAdapter,
      artifactStore,
      transactionUnit,
      approval,
      authorization: access,
      reviewDecisionReader: reviewAudit,
      workPlanReader: graphAdapter.workPlanReader,
      modelContextReader: { readExact: unavailable },
      policyProvider: { resolveExact: unavailable },
      model: { generate: unavailable },
    });
    const identification = createIdentificationGraphComposition({
      db: appRuntime.db,
      transactionUnit,
      artifactStore,
      checkpointer,
      authorization: access,
      runtimeAuthorization: identificationAuth.runtime,
      authorizeDownstream,
      issueReadContext: identificationAuth.issueReadContext,
      policyProvider: { resolveExact: async () => undefined },
      agentTasks: cleaning.agentTaskAdapter,
      agentTaskReader: cleaning.agentTaskAdapter,
      reviewDecisionReader: reviewAudit,
      recoveryAuthorization: identificationAuth.resolveRecoveryAuthorization,
      recoveryConsumer: { consume: unavailable },
      reviewPolicy: unavailable,
      basisResolver: { resolve: unavailable },
      preparationReader: { readExactPreparation: unavailable },
      knowledgeReleaseReader: { readExact: unavailable },
      contextService: { prepareReview: unavailable, assembleContext: unavailable },
      finalizationService: {
        analyze: unavailable,
        finalize: unavailable,
        readZeroResult: unavailable,
      },
      acceptanceRoutes: { readExact: unavailable },
    });
    const riskFlowComposition = createRiskFlowGraphComposition({
      db: appRuntime.db,
      transactionUnit,
      artifactStore: authorizedArtifactStore,
      authorization: access,
      runtimeAuthorization: {
        // 运行时端口约定：复验不通过返回 `undefined`，由运行时自己收口成
        // `RiskFlowGraphRunErrorV1`。这里若把 C06 的 AccessServiceError 直接抛出去，
        // 会被 requireRunError 归为 `unclassified-failure`，把「授权被拒」伪装成
        // 「技术故障、可重试」——同一个失败两种读法，验收无从断言。
        verifyCurrent: async (input) => {
          try {
            return (
              await access.verify({
                authorizationContextRef: input.authorization.authorizationContextRef,
                invocationId: input.invocationId,
                projectId: input.projectId,
                branch: input.branch,
                requestedSpatialScopeRefs: [],
                requestedSourceVersionRefs: [],
                requestedAt: input.requestedAt,
              })
            ).context;
          } catch {
            return undefined;
          }
        },
      },
      humanDecisionProof: humanDecisionFeedback,
      checkpointer,
      identificationRuntime: identification.runtime,
      assessmentRuntime: assessmentComposition.runtime,
      // 空间配对只按调用方给出的精确来源解析，本装配不猜测验收风险的空间。
      riskSpatialPairing: { resolve: async () => undefined },
      retryPolicy: createRiskFlowRetryPolicyReader(),
      subGraphVersions: DEMO_RISK_FLOW_CONFIG.subGraphVersions,
      retryPolicyRef: DEMO_RISK_FLOW_CONFIG.retryPolicyRef,
    });

    // ---- C35 窄读接缝：Agent 任务 / 复核与审计 / 报告导出 / 系统管理 / 运维 ----
    //
    // 五条接缝全部指向本装配已经持有的真实端口与同一个 PostgreSQL：
    //   - Agent 任务窄读 = C15 组合根里那个已注入 C06 verifier 的 C08 adapter 本身，
    //     它实现了 `AgentTaskReadPortV1`，不需要另造一个包装或测试替身；
    //   - 复核与审计窄读 = C07 的真实窄读适配器（同一张审计表、同一套 C06 复验）；
    //   - 报告导出窄读 = 上面那个真实报告导出服务的读面；
    //   - 系统管理 = C06 自身的系统管理端口；
    //   - 运维读取 = 下面显式实现的真实提供者。
    const agentTaskRead = cleaning.agentTaskAdapter;
    const reviewAuditRead = createPostgresReviewAuditRead({
      db: appRuntime.db,
      authorization: access,
    });

    /** 已登记的模型部署配置（合成样本、待甲方复核）：按任务信封的部署引用精确解析。 */
    const modelDeploymentConfigs = new Map(
      DEMO_MODEL_DEPLOYMENTS.map((value) => {
        const config = parseLlamaCppDeploymentConfig(value);
        return [`${config.deploymentRef.entityId}@${config.deploymentRef.versionId}`, config];
      }),
    );
    const modelDeploymentConfigFor = (ref) =>
      modelDeploymentConfigs.get(`${ref.entityId}@${ref.versionId}`);

    /**
     * C35 报告导出的真实播种（合成样本、待甲方复核）。
     *
     * 全程走生产路径：先用真实 `projection.query` 登记一次 risk-overview 查询拿到真实
     * `queryResultRef`，再把这条登记结果交给真实报告导出服务生成一次导出——绑定事务、
     * 有限全量分页、C04 耐久化与尾事务都由 C31/C04 自己完成。这里不拼 SQL 造「已完成」
     * 导出行，页面上的历史与下载因此都能回到真实工件。
     */
    const overviewQueryAuthorization = await operatorAuth(
      "demo-c35-overview-query",
      "projection.query",
    );
    // 登记时点必须早于页面真实请求时点：投影按登记时点截断事实，用未来时钟登记会让
    // 页面读不到这条查询结果。这里取装配时刻的真实时间，不用夹具的固定演示时钟。
    const c35RecordedAt = new Date().toISOString();
    const overviewQuery = await projection.queryProjection.query({
      queryId: "demo-c35-overview-query",
      projectId: PROJECT_ID,
      actorId: overviewQueryAuthorization.actorId,
      requestedAt: c35RecordedAt,
      authorization: overviewQueryAuthorization,
      kind: "query",
      payload: { queryType: "risk-overview", projectRevisionRef },
    });
    if (overviewQuery.kind !== "succeeded" || overviewQuery.result === undefined) {
      throw new Error(
        `C35 risk-overview 查询登记失败：${JSON.stringify(overviewQuery).slice(0, 400)}`,
      );
    }
    const reportQueryResultRef = overviewQuery.result.queryResultRef;
    const exportAuthorization = await operatorAuth("demo-c35-report-export", "projection.export");
    const reportExportResult = await reportExport.exportReport({
      queryId: "demo-c35-report-export",
      projectId: PROJECT_ID,
      actorId: exportAuthorization.actorId,
      requestedAt: new Date(Date.parse(c35RecordedAt) + 1).toISOString(),
      authorization: exportAuthorization,
      kind: "export",
      payload: {
        sourceRef: reportQueryResultRef,
        exportPolicyRef: DEMO_REPORT_EXPORT_POLICY.policyRef,
      },
    });
    if (reportExportResult.kind !== "succeeded") {
      throw new Error(`C35 报告导出失败：${JSON.stringify(reportExportResult).slice(0, 400)}`);
    }
    const reportExportArtifactRef = reportExportResult.result.exportArtifactRef;

    // ---- C35 运维读取提供者：健康与模型版本两个窄读面 ----
    //
    // 装配根自己实现 `SystemOperationsReadPortV1`（它不是自动生成的），事实来源只有两类：
    // 组件健康来自本装配真实持有的窄回调，模型版本来自真实 Agent 任务信封 + 已登记的
    // 版本化部署配置。没有窄回调的组件如实缺席，不为了让页面好看而编一个「可用」。
    const narrowProbe = (run) => async (_componentId, signal) => {
      const aborted = new Promise((_resolve, reject) => {
        signal.addEventListener("abort", () => reject(new Error("probe-aborted")), { once: true });
      });
      const value = await Promise.race([run(), aborted]);
      if (signal.aborted) throw new Error("probe-aborted");
      return value;
    };
    const healthProbe = async (componentId, signal) => {
      switch (componentId) {
        // 本装配没有为 API 进程自身登记窄探针：HTTP 层健康由进程存活保证，不另造探针。
        case "api":
          return {
            status: "unknown",
            reasonCode: SYSTEM_OPERATIONS_REASON_CODES_V1.probeAbsent,
          };
        // 同一 PostgreSQL 的窄检查：只发一条 `SELECT 1`，不做迁移或表级巡检。
        case "postgresql":
          return narrowProbe(async () => {
            await appRuntime.pool.query("SELECT 1");
            return { status: "available" };
          })(componentId, signal);
        // C04 工件存储的窄检查：用真实会话授权真实打开上面那次导出工件并等到校验回执。
        // 身份固定：C06 对同一 invocationId 的同载荷重放是幂等重放，不会每次健康读取都
        // 另造一条授权上下文；C04 的读取命令也因 requestId 固定而成为同一次读取。
        // 导出对外给的是 `export-artifact` 引用，C04 只按 `content-artifact` 取正文；
        // 两者共用同一 reference（报告导出服务按同一引用生成），这里只换引用种类，不换标识。
        case "artifact-store":
          return narrowProbe(async () => {
            // 幂等键固定，载荷也必须逐字固定：`requestedAt` 每次取当前时间会让同一把幂等键
            // 配上不同载荷，C04 按幂等冲突关闭失败，探针就成了「未知」。
            const requestedAt = NOW;
            const probeAuthorization = await probeAuth(
              "demo-c35-artifact-probe",
              "projection.export",
            );
            const requestId = `demo-c35-artifact-probe:${reportExportArtifactRef.reference.versionId}`;
            const handle = await artifactStore.open({
              schemaVersion: "1",
              requestId,
              idempotencyKey: requestId,
              artifactRef: {
                kind: "content-artifact",
                reference: { ...reportExportArtifactRef.reference },
              },
              projectId: PROJECT_ID,
              actorId: probeAuthorization.actorId,
              requestedAt,
              purposeCode: "riskflow-report",
              requiredAction: "export-report",
              authorization: probeAuthorization,
            });
            for await (const _chunk of handle.content) void _chunk;
            await handle.completed;
            return { status: "available" };
          })(componentId, signal);
        // 本装配没有任何模型网关接线：如实呈现缺席，而不是把注册表里的引用说成可用。
        case "model-gateway":
          return {
            status: "unknown",
            reasonCode: SYSTEM_OPERATIONS_REASON_CODES_V1.modelNotConfigured,
          };
        default:
          return {
            status: "unknown",
            reasonCode: SYSTEM_OPERATIONS_REASON_CODES_V1.probeAbsent,
          };
      }
    };
    /** 模型版本：任务类型一行，全部引用取自真实注册定义元数据 + 已登记的版本化部署配置。 */
    const readModelVersions = () => {
      const items = [];
      for (const definition of registeredAgentTaskDefinitions) {
        const { metadata, budgetPolicy } = definition;
        // 任务信封引用的部署未登记时这一行就不出现：模型版本引用不猜、不补。
        const config = modelDeploymentConfigFor(budgetPolicy.modelDeploymentRef);
        if (config === undefined) continue;
        items.push({
          taskType: metadata.taskType,
          deploymentRef: config.deploymentRef,
          modelVersionRef: config.modelVersionRef,
          serverBuildRef: config.serverBuildRef,
          promptTemplateRef: budgetPolicy.promptTemplateRef,
          toolPolicyRef: budgetPolicy.toolPolicyRef,
          budgetPolicyRef: budgetPolicy.policyRef,
          supportedTriggerModes: [...metadata.supportedTriggerModes],
        });
        if (items.length >= 32) break;
      }
      return items;
    };
    const systemOperationsRead = {
      read: async (request) => {
        const capturedAt = new Date().toISOString();
        if (request.payload.kind === "health") {
          return {
            kind: "succeeded",
            result: await collectSystemOperationsHealth({
              probe: healthProbe,
              capturedAt,
              now: () => new Date(capturedAt),
            }),
          };
        }
        return {
          kind: "succeeded",
          result: { kind: "model-versions", capturedAt, items: readModelVersions() },
        };
      },
    };

    const engineeringDataCatalog = createPostgresEngineeringDataCatalogAdapter({
      db: appRuntime.db,
      access,
      artifactStore,
      // 与生产组合（scripts/deployment/composition/api-ports.mjs）一致：测点观测取数由监测模块拥有。
      seriesObservations: createSeriesObservationsReader({
        access,
        monitoring: monitoringStore,
      }),
      resolvers: {
        resolveReadQuery: (query, options) => registry.resolveReadQuery(query, options),
        resolveSnapshotQuery: (query, options) =>
          monitoringStore.resolveSnapshotQuery(query, options),
      },
    });

    /**
     * CH-3 来源故障注入：只让指定来源的窄读失败，其余来源仍走真实 Adapter。
     * 故障在组合层之外注入，因此浏览器观察到的是正式 dashboard HTTP 的真实失败闭合，
     * 而不是页面侧的假数据或被拦截的 HTTP 响应。
     */
    const dashboardClock = { value: Math.max(Date.now(), Date.parse(NOW)) };
    const dashboardSourceFailure = { source: null, denied: false };
    const failingSource = (source) => ({
      ...source,
      readDashboard: async () => ({
        kind: "failed",
        error: {
          ...(dashboardSourceFailure.denied
            ? {
                code: "AUTHORIZATION_DENIED",
                category: "authorization",
                retryable: false,
                requiredActions: ["read-project-business-facts"],
                authorizationPolicyRef: baseAuth.authorizationPolicyRef,
              }
            : {
                code: "TRANSIENT_FAILURE",
                category: "technical",
                retryable: true,
                attempt: 1,
                retryPolicyRef: DEMO_RISK_FLOW_CONFIG.retryPolicyRef,
                diagnosticRef: {
                  kind: "diagnostic-artifact",
                  reference: versionRef("dashboard-read"),
                },
              }),
          stageCode: "risk-dashboard.source",
          occurredAt: new Date().toISOString(),
          causalRunId: `dashboard-${source}`,
        },
      }),
    });
    const dashboardSources = {
      riskRecords: identificationRead,
      assessments: assessmentEngine,
      warnings: warningLifecycle,
      reviews: createPostgresReviewQueueReadAdapter({
        db: appRuntime.db,
        authorization: access,
      }),
      documents: engineeringDataCatalog,
      monitoring: engineeringDataCatalog,
    };
    const dashboardSourceFor = (key) => {
      const source = dashboardSources[key];
      if (dashboardSourceFailure.source !== key) return source;
      // 工程目录适配器同时承载资料与监测两个来源，按窄读方法名区分。
      if (key === "documents" || key === "monitoring") {
        const method = key === "documents" ? "readSourceDashboard" : "readMonitoringDashboard";
        return { ...source, [method]: () => failingSource(source).readDashboard() };
      }
      return failingSource(source);
    };

    // CH-9：搜索与待办的来源与仪表盘同一批真实适配器；
    // 搜索按对象类型读，待办按来源读，两者的读权各自按所属分支判定。
    let todoReviewFailure = false;
    let basicTodos = false;
    const searchTodoSources = {
      searchSources: {
        riskRecords: identificationRead,
        sourceVersions: engineeringDataCatalog,
        warningTasks: warningLifecycle,
        reviewTasks: dashboardSources.reviews,
        assessmentRecords: assessmentEngine,
      },
      todoSources: {
        reviews: {
          readTodo(request) {
            if (todoReviewFailure) throw new Error("synthetic-review-source-unavailable");
            return reviewAuditRead.readTodo(request);
          },
        },
        get warnings() {
          return basicTodos ? undefined : warningLifecycle;
        },
        get commands() {
          return basicTodos ? undefined : cleaning.agentTaskAdapter;
        },
        get recommendations() {
          return basicTodos ? undefined : warningLifecycle;
        },
      },
      reviewAssociations: { runs: identificationRead, tasks: cleaning.agentTaskAdapter },
      authorizeBusinessAction: (input) => access.authorizeBusinessAction(input),
      now: () => new Date(dashboardClock.value),
    };

    // ---- 资料理解（source-ingestion）：真实部署接线 + 合成验收模型网关 ----
    //
    // 策略正文取自部署示例并替换为合成模型部署引用，真实 MiniMax 证据与本合成网关
    // 由此可区分；任务的读取、校验、候选与收口仍走真实 C08 runner 与真实组合根。
    const sourceIngestionPolicyExample = JSON.parse(
      await readFile(
        resolve(REPOSITORY_ROOT, "deployment/source-ingestion-policy.example.json"),
        "utf8",
      ),
    );
    const sourceIngestionPolicy = SourceIngestionPolicyV1Schema.parse({
      ...sourceIngestionPolicyExample,
      budgetPolicy: {
        ...sourceIngestionPolicyExample.budgetPolicy,
        modelDeploymentRef: versionRef(SYNTHETIC_SOURCE_INGESTION_MODEL, "fixture-v1"),
      },
    });
    const agentHarnessPolicyExample = AgentHarnessPolicyV1Schema.parse(
      JSON.parse(
        await readFile(
          resolve(REPOSITORY_ROOT, "deployment/agent-harness-policy.example.json"),
          "utf8",
        ),
      ),
    );
    const sourceIngestionRegistry = new AgentTaskDefinitionRegistry();
    const sourceIngestionTasks = new PostgresAgentTaskAdapter({
      db: appRuntime.db,
      registry: sourceIngestionRegistry,
      transactionUnit,
      artifactStore,
      referenceGuard: artifactStore.referenceGuard,
      authorization: access,
      ruleFactReviews: reviewAudit,
    });
    // 资料工作区直接复用生产导入/阅读装配；配置外形按部署契约给全，资料理解按工程绑定。
    const materialFoundation = {
      access,
      artifactStore: authorizedArtifactStore,
      runtime: appRuntime,
      transactionUnit,
      referenceGuard: artifactStore.referenceGuard,
      readArtifactManifest: artifactStore.readManifest,
      monitoringStore,
      config: {
        documentConversion: {
          resourcePolicy: {
            ...DEFAULT_DOCUMENT_CONVERSION_RESOURCE_POLICY_V1,
            policyRef: conversionPolicyRef,
          },
          qualityPolicyRef: conversionQualityPolicyRef,
          converterDeploymentRef: conversionDeploymentRef,
          mineru: null,
        },
      },
    };
    const materials = createDeploymentMaterialsV1({ foundation: materialFoundation });
    const compilationAuthorization = createDeploymentAuthorizationScopeV1({ access });
    const compilationRegistry = new AgentTaskDefinitionRegistry();
    const compilationTasks = new PostgresAgentTaskAdapter({
      db: appRuntime.db,
      registry: compilationRegistry,
      transactionUnit,
      artifactStore,
      referenceGuard: artifactStore.referenceGuard,
      authorization: access,
      ruleFactReviews: reviewAudit,
    });
    const compilationPolicy = {
      policyRef: versionRef("synthetic-browser-compilation-policy"),
      graphVersion: versionRef("synthetic-browser-compilation-graph"),
      definitionRef: versionRef("synthetic-browser-compilation-definition"),
      incrementSchemaRef: versionRef("synthetic-browser-compilation-increments"),
      validationPolicyRef: versionRef("synthetic-browser-compilation-validation"),
      catalogToolRef: versionRef("synthetic-browser-compilation-catalog"),
      sourceToolRef: versionRef("synthetic-browser-compilation-source"),
      budgetPolicy: {
        schemaVersion: "2",
        policyRef: versionRef("synthetic-browser-compilation-budget"),
        modelDeploymentRef: versionRef("synthetic-browser-compilation-model"),
        promptTemplateRef: versionRef("synthetic-browser-compilation-prompt"),
        toolPolicyRef: versionRef("synthetic-browser-compilation-tools"),
        harnessPolicyRef: agentHarnessPolicyExample.policyRef,
        maxTurns: 4,
        maxWeightedTokens: 524288,
        outputTokenWeight: 4,
        maxCandidates: 2,
        maxObjects: 64,
        maxTransientRetries: 0,
        maxConcurrentActions: 1,
        maxWallClockMs: 600000,
      },
    };
    const projectRules = createDeploymentProjectRulesV1({
      foundation: {
        ...materialFoundation,
        checkpointer,
        contextSource: registry,
        authorizationScope: compilationAuthorization,
        config: {
          ...materialFoundation.config,
          projectBindings: [
            { projectId: PROJECT_ID, policyRefs: { retry: DEMO_RISK_FLOW_CONFIG.retryPolicyRef } },
          ],
        },
      },
      policies: {
        resolveProject: () => ({
          binding: { graphVersions: DEMO_RISK_FLOW_CONFIG.subGraphVersions },
          policies: {
            "project-rule-compilation": compilationPolicy,
            "scoring-rules": scoringRulesPolicy,
          },
        }),
      },
      registry: compilationRegistry,
      tasks: compilationTasks,
      review: reviewAudit,
      workflowAdapter: workflow,
      materials,
      knowledgeReader: identificationKnowledge,
      scoring: {
        policy: forwardTo(() => scoringRules),
        configuration: assessmentConfiguration,
        bindCompilation: (store) => {
          compilationStore = store;
        },
        readScoringMember: (input) => scoringRules.readScoringMember(input),
        readScoringBaseline: (input) => scoringRules.readScoringBaseline(input),
      },
      now: () => new Date(NOW),
    });
    scoringAgentRegistry.register(compilationRegistry.get("project-rule-compilation"));
    sourceIngestionRegistry.register(compilationRegistry.get("project-rule-compilation"));
    registeredAgentTaskDefinitions.push(compilationRegistry.get("project-rule-compilation"));
    const compilationModelGateway = {
      async completeStructured(request, schema) {
        // 合成样本只取一条已确认补充或一段可定位的工程资料。
        const messages = request.messages.map((message) => {
          try {
            return JSON.parse(message.content);
          } catch {
            return undefined;
          }
        });
        const payload = messages.filter((value) => value?.inputSnapshot).at(-1);
        if (!payload) throw new Error("SYNTHETIC_COMPILATION_INPUT_REQUIRED");
        const observation = (kind) =>
          messages.findLast((value) => value?.input?.kind === kind)?.observation ??
          payload.completedReads.find((read) => read.input.kind === kind)?.observation;
        const catalog = observation("read-rule-compilation-catalog");
        const supplement = catalog?.items.find(
          (item) => item.kind === "user-supplement" && item.confirmed,
        );
        const source = supplement ?? catalog?.items.find((item) => item.kind === "project-fact");
        const page = observation("read-rule-compilation-source");
        let action;
        if (!catalog)
          action = { kind: "read-rule-compilation-catalog", section: "sources", limit: 50 };
        else if (!source) throw new Error("SYNTHETIC_COMPILATION_CONFIRMED_SOURCE_REQUIRED");
        else if (!supplement && !page)
          action = {
            kind: "read-rule-compilation-source",
            sourceId: source.sourceId,
            offset: 0,
            limit: 10,
          };
        else {
          const block = page?.blocks.findLast((item) => item.evidence);
          if (!supplement && !block) throw new Error("SYNTHETIC_COMPILATION_EVIDENCE_REQUIRED");
          const requirement = `${supplement?.content ?? block.text}；${payload.inputSnapshot.userRequest}`;
          action = {
            kind: "submit-rule-compilation",
            candidate: {
              schemaVersion: "1",
              candidateVersion: payload.expectedCandidateVersion,
              increments: catalog.scopes.flatMap((scope) => [
                {
                  operation: "upsert-clause",
                  reason: "合成样本，待甲方复核",
                  clause: {
                    clauseId: scope.scopeId,
                    sourceId: source.sourceId,
                    chapter: "现场核查",
                    requirement,
                    evidence: block ? [block.evidence] : [],
                    scopeIds: [scope.scopeId],
                    mandatory: false,
                    applicability: { status: "applicable" },
                  },
                },
                {
                  operation: "upsert-rule",
                  member: {
                    ruleId: `check:${scope.scopeId}`,
                    versionId: payload.inputSnapshot.compilationSessionRef.reference.versionId,
                    name: "合成现场核查",
                    scopeIds: [scope.scopeId],
                    applicability: {
                      constructionMethod: ["variable-diameter-shield"],
                      stratumCondition: ["soft-soil"],
                      engineeringStage: ["expansion-preparation"],
                    },
                    inputs: scope.purposes.includes("identification-constraint")
                      ? ["现场条件", "记录内容"].map((inputId) => ({
                          inputId,
                          meaning: `从冻结报告提取${inputId}`,
                          dataType: "string",
                          target: scope.processNodeIds[0],
                          allowedSourceKinds: ["file"],
                          runtimeBinding: {
                            target: { kind: "context-subject" },
                            time: { kind: "observed-at" },
                            valueSource: { kind: "evidence" },
                          },
                        }))
                      : [],
                    sourceIds: [source.sourceId],
                    exceptionRuleRefs: [],
                    ...(scope.purposes.includes("identification-constraint")
                      ? { purpose: "identification-constraint" }
                      : { purpose: "manual-check", target: scope.scopeId }),
                    requirement,
                    requiredEvidence: ["现场记录"],
                  },
                },
                {
                  operation: "record-coverage",
                  coverage: {
                    coverageId: `coverage:${scope.scopeId}`,
                    clauseId: scope.scopeId,
                    sourceId: source.sourceId,
                    clause: requirement,
                    scopeIds: [scope.scopeId],
                    status: scope.purposes.includes("identification-constraint")
                      ? "rule"
                      : "manual-check",
                    ruleRefs: [
                      versionRef(
                        `check:${scope.scopeId}`,
                        payload.inputSnapshot.compilationSessionRef.reference.versionId,
                      ),
                    ],
                  },
                },
              ]),
            },
          };
        }
        return {
          schemaVersion: "1",
          invocationId: request.invocationId,
          modelDeploymentRef: request.modelDeploymentRef,
          serverBuildRef: versionRef("synthetic-browser-compiler-build"),
          modelVersionRef: versionRef("synthetic-browser-compiler-version"),
          usage: { available: true, inputTokens: 1, outputTokens: 1, totalTokens: 2 },
          rawResponseRef: {
            kind: "diagnostic-artifact",
            reference: versionRef(`synthetic-compiler-raw-${request.invocationId}`),
          },
          promptTemplateRef: request.promptTemplateRef,
          outputSchemaRef: request.outputSchemaRef,
          value: schema.parse(action),
          finishReason: "stop",
        };
      },
    };
    const factPolicy = {
      schemaVersion: "1",
      policyRef: versionRef("synthetic-browser-fact-policy"),
      definitionRef: versionRef("synthetic-browser-fact-definition"),
      incrementSchemaRef: versionRef("synthetic-browser-fact-increment"),
      validationPolicyRef: versionRef("synthetic-browser-fact-validation"),
      catalogToolRef: versionRef("synthetic-browser-fact-catalog"),
      sourceToolRef: versionRef("synthetic-browser-fact-source"),
      budgetPolicyRef: versionRef("synthetic-browser-fact-budget"),
      budgetPolicy: {
        ...compilationPolicy.budgetPolicy,
        policyRef: versionRef("synthetic-browser-fact-budget"),
        modelDeploymentRef: versionRef("synthetic-browser-fact-model"),
        promptTemplateRef: versionRef("synthetic-browser-fact-prompt"),
        toolPolicyRef: versionRef("synthetic-browser-fact-tools"),
        maxTurns: 16,
      },
    };
    const factPolicies = {
      resolveProject: () => ({ policies: { "rule-fact-extraction": factPolicy } }),
    };
    const factSources = (authorize) =>
      createDeploymentIdentificationRuleFactSourcesV1({
        readArtifactManifest: materialFoundation.readArtifactManifest,
        inputSnapshots: graphAdapter,
        preparationReader: new PostgresIdentificationPreparationKnowledgeReader({
          narrowRead: { preparationRead: cleaning.store, engineeringData: registry },
          authorize,
          artifactStore: materialFoundation.artifactStore,
        }),
        ruleStore: projectRules.store,
        materials,
        monitoringStore,
        authorize,
        now: () => new Date(NOW).toISOString(),
      });
    const ruleFacts = createDeploymentRuleFactExtractionV1({
      foundation: {
        ...materialFoundation,
        config: { ...materialFoundation.config, projectBindings: [{ projectId: PROJECT_ID }] },
        authorizationScope: compilationAuthorization,
      },
      policies: factPolicies,
      registry: sourceIngestionRegistry,
      review: reviewAudit,
      sources: factSources(compilationAuthorization.authorizeDownstream),
      // 候选时间参与租约校验，沿 Worker 实时时钟；业务观测仍冻结为 NOW。
      now: () => new Date().toISOString(),
    });
    scoringAgentRegistry.register(ruleFacts.definition);
    registeredAgentTaskDefinitions.push(ruleFacts.definition);
    const identificationRuleFacts = createDeploymentIdentificationRuleFactsV1({
      foundation: materialFoundation,
      policies: factPolicies,
      ruleStore: projectRules.store,
      tasks: compilationTasks,
      extraction: () => ruleFacts,
      graphAdapter: () => graphAdapter,
      authorize: authorizeDownstream,
    });
    compilationRegistry.register(ruleFacts.definition);
    const ruleFactReview = createRuleFactReviewAdapterV1({
      db: appRuntime.db,
      artifacts: materialFoundation.artifactStore,
      transactions: transactionUnit,
      access,
      reviews: reviewAuditRead,
      tasks: compilationTasks,
      sources: (context, manifest) =>
        factSources(authorizeDownstream)(
          {
            projectId: context.projectId,
            actorId: context.actorId,
            commandId: context.requestId,
            frozenAuthorization: context.authorization,
          },
          manifest,
        ),
      assertPendingReview: (transaction, input) =>
        reviewAudit.assertPendingRuleFactRevision(transaction, input),
      async authorizeReviewRead(context) {
        const requestId = `${context.requestId}:review-read`;
        return {
          ...context,
          requestId,
          authorization: await authorizeDownstream({
            projectId: context.projectId,
            actorId: context.actorId,
            invocationId: requestId,
            branch: "review-audit.read",
            requestedSpatialScopeRefs: context.authorization.spatialScopeRefs,
            requestedSourceVersionRefs: [],
          }),
        };
      },
    });
    const factScenarios = new Map();
    const factModelGateway = {
      async completeStructured(request, schema) {
        const messages = request.messages.flatMap((message) => {
          try {
            return [JSON.parse(message.content)];
          } catch {
            return [];
          }
        });
        const payload = messages.find((item) => item.manifestRef);
        const observations = messages.filter((item) => item.input && item.observation);
        const requirements = observations
          .find((item) => item.input.kind === "read-rule-fact-requirements")
          ?.observation.requirements.map((item) => item.requirement);
        let value;
        if (!requirements) value = { kind: "read-rule-fact-requirements", offset: 0 };
        else {
          for (const requirement of requirements) {
            const listing = observations.find(
              (item) =>
                item.input.kind === "list-rule-fact-sources" &&
                item.input.requirementId === requirement.requirementId,
            );
            const reading = observations.find(
              (item) =>
                item.input.kind === "read-rule-fact-source" &&
                item.input.requirementId === requirement.requirementId,
            );
            if (!listing) {
              value = {
                kind: "list-rule-fact-sources",
                requirementId: requirement.requirementId,
                offset: 0,
              };
              break;
            }
            if (!reading) {
              if (!listing.observation.sources.length)
                throw new Error("SYNTHETIC_FACT_SOURCE_MISSING");
              value = {
                kind: "read-rule-fact-source",
                requirementId: requirement.requirementId,
                catalogNumber: listing.observationNumber,
                sourceIndex: 0,
              };
              break;
            }
          }
          if (!value) {
            const { expectedCandidateVersion: candidateVersion } = messages.findLast(
              (item) => item.expectedCandidateVersion !== undefined,
            );
            value = {
              candidateVersion,
              operations: requirements.map((requirement) => {
                if (
                  candidateVersion === 1 &&
                  factScenarios.get(payload.inputSnapshotRef.reference.entityId) === "partial"
                )
                  return {
                    operation: "report-input-issue",
                    requirementId: requirement.requirementId,
                    code: "missing",
                    sourceNumbers: [],
                    explanation: "合成缺项：请核对原冻结报告后继续",
                  };
                const reading = observations.find(
                  (item) =>
                    item.input.kind === "read-rule-fact-source" &&
                    item.input.requirementId === requirement.requirementId,
                );
                if (reading.observation.kind !== "semantic")
                  throw new Error("SYNTHETIC_FACT_TEXT_REQUIRED");
                return {
                  operation: "propose-fact",
                  requirementId: requirement.requirementId,
                  sourceNumber: reading.observationNumber,
                  value: reading.observation.text.slice(0, 160),
                  rationale: "合成模型按冻结原文提出陈述，待人工核对及甲方复核",
                };
              }),
            };
          }
        }
        const rawId = `synthetic-fact-raw-${request.invocationId}`;
        const raw = await materialFoundation.artifactStore.put(
          {
            schemaVersion: "1",
            commandId: rawId,
            idempotencyKey: rawId,
            projectId: request.projectId,
            actorId: request.actorId,
            issuedAt: request.issuedAt,
            authorization: request.authorization,
            requiredAction: request.requiredAction,
            artifactId: rawId,
            artifactKind: "diagnostic",
            purposeCode: "model-raw-response",
            mediaType: "application/json",
            parentArtifactRefs: request.parentArtifactRefs,
            evidenceReferences: request.evidenceReferences,
            additionalSpatialScopeRefs: [],
            additionalSourceAccessGrantRefs: [],
          },
          (async function* () {
            yield new TextEncoder().encode(JSON.stringify(value));
          })(),
        );
        return {
          schemaVersion: "1",
          invocationId: request.invocationId,
          modelDeploymentRef: request.modelDeploymentRef,
          serverBuildRef: versionRef("synthetic-browser-fact-build"),
          modelVersionRef: versionRef("synthetic-browser-fact-model-version"),
          usage: { available: true, inputTokens: 1, outputTokens: 1, totalTokens: 2 },
          rawResponseRef: raw.artifactRef,
          promptTemplateRef: request.promptTemplateRef,
          outputSchemaRef: request.outputSchemaRef,
          value: schema.parse(value),
          finishReason: "stop",
        };
      },
    };
    const documentWorkspace = createDeploymentDocumentWorkspaceV1(
      {
        access,
        artifactStore: materialFoundation.artifactStore,
        runtime: appRuntime,
        transactionUnit,
        contextSource: registry,
        documentConverter: documentConversion,
        monitoringStore,
        referenceGuard: artifactStore.referenceGuard,
        readArtifactManifest: artifactStore.readManifest,
        config: {
          documentConversion: {
            resourcePolicy: {
              ...DEFAULT_DOCUMENT_CONVERSION_RESOURCE_POLICY_V1,
              policyRef: conversionPolicyRef,
            },
            qualityPolicyRef: conversionQualityPolicyRef,
            converterDeploymentRef: conversionDeploymentRef,
            mineru: null,
          },
          sourceIngestionBindings: [
            { projectId: PROJECT_ID, policyRef: sourceIngestionPolicy.policyRef },
          ],
        },
      },
      {
        materials,
        secrets: {},
        policies: {
          reader: {
            resolve: ({ projectId, policyType, policyRef }) =>
              projectId === PROJECT_ID &&
              policyType === "source-ingestion" &&
              policyRef.entityId === sourceIngestionPolicy.policyRef.entityId &&
              policyRef.versionId === sourceIngestionPolicy.policyRef.versionId
                ? sourceIngestionPolicy
                : undefined,
          },
        },
        registry: sourceIngestionRegistry,
        tasks: sourceIngestionTasks,
      },
    );
    const ingestionModelGateway = createSyntheticSourceIngestionGateway();
    const sourceIngestionRunner = createAgentRuntimeRunner({
      store: sourceIngestionTasks,
      registry: sourceIngestionRegistry,
      workerId: "demo-browser-source-ingestion",
      leaseDurationMs: 180_000,
      maxConcurrentTasks: 1,
      runTask: (task, operation, execution) =>
        compilationAuthorization.runTask(task, operation, execution),
      onAction: (actionId) => compilationAuthorization.setTaskAction(actionId),
      modelGateway: {
        completeStructured: (request, schema) =>
          (request.modelDeploymentRef.entityId ===
          factPolicy.budgetPolicy.modelDeploymentRef.entityId
            ? factModelGateway
            : request.modelDeploymentRef.entityId ===
                compilationPolicy.budgetPolicy.modelDeploymentRef.entityId
              ? compilationModelGateway
              : ingestionModelGateway
          ).completeStructured(request, schema),
      },
      artifactStore,
      readToolObservation: createDeploymentToolObservationReaderV1({
        artifactStore,
        readArtifactManifest: artifactStore.readManifest,
      }),
      resolveHarnessPolicy: (reference) => {
        if (
          reference.entityId !== agentHarnessPolicyExample.policyRef.entityId ||
          reference.versionId !== agentHarnessPolicyExample.policyRef.versionId
        )
          throw new Error("DEMO_HARNESS_POLICY_MISSING");
        return agentHarnessPolicyExample;
      },
      modelContextLimits: () => ({
        maxInputTokens: 60_000,
        maxInputBytes: 262_144,
        maxMessages: 256,
        maxOutputTokens: 4_096,
      }),
      renderModelStep: (task, ...args) =>
        (task.envelope.taskType === "rule-fact-extraction"
          ? ruleFacts
          : task.envelope.taskType === "project-rule-compilation"
            ? projectRules.modelStep
            : documentWorkspace.sourceIngestionRuntime.modelStep
        ).renderModelStep(task, ...args),
      interpretModelStep: (response, task, ...args) =>
        (task.envelope.taskType === "rule-fact-extraction"
          ? ruleFacts
          : task.envelope.taskType === "project-rule-compilation"
            ? projectRules.modelStep
            : documentWorkspace.sourceIngestionRuntime.modelStep
        ).interpretModelStep(response, task, ...args),
      persistArtifact: (input) =>
        ["project-rule-compilation", "rule-fact-extraction"].includes(input.task.envelope.taskType)
          ? putJson(
              `${input.actionId}:${input.purposeCode}`,
              input.purposeCode,
              input.value,
              input.task.envelope.authorization,
              input.task.envelope.authorization.grantedActions[0],
            )
          : documentWorkspace.sourceIngestion.persistAgentArtifact(input),
    });
    const sourceImportOutbox = createPostgresOutbox(roleConfig("riskflow_outbox_worker_login"));
    const sourceImportPolicy = {
      policyRef: versionRef("demo-browser-source-import-outbox"),
      batchSize: 16,
      leaseDurationMs: 180_000,
      baseDelayMs: 100,
      maxDelayMs: 1_000,
      maxAttempts: 3,
    };
    const sourceImportEvents = new WorkerLifecycleV1({
      pollMs: 100,
      drainTimeoutMs: 10_000,
      leaseTimeoutMs: 180_000,
      poll: async () =>
        (
          await sourceImportOutbox.claimBatch({
            policy: sourceImportPolicy,
            leaseOwner: "demo-browser-source-import",
            eventTypes: [
              "engineering.source-import-processing-requested.v1",
              "engineering.monitoring-import-requested.v1",
            ],
          })
        ).events,
      dispatch: async (batch, { signal }) => {
        for (const claimed of batch) {
          if (signal.aborted || Date.parse(claimed.leaseUntil) <= Date.now()) continue;
          const lease = {
            eventId: claimed.eventId,
            leaseOwner: claimed.leaseOwner,
            leaseToken: claimed.leaseToken,
          };
          try {
            await (
              claimed.event.eventType === "engineering.monitoring-import-requested.v1"
                ? documentWorkspace.monitoringWorkspace
                : documentWorkspace.sourceImports
            ).consume(claimed.event);
            signal.throwIfAborted();
            await sourceImportOutbox.acknowledge(lease);
          } catch (error) {
            if (signal.aborted || error?.code === "OUTBOX_LEASE_LOST") continue;
            await sourceImportOutbox.recordFailure({
              ...lease,
              policy: sourceImportPolicy,
              errorCode: String(error?.code ?? "SOURCE_IMPORT_EVENT_FAILED").slice(0, 200),
              diagnosticRef: {
                kind: "diagnostic-artifact",
                reference: {
                  entityId: `demo-browser-source-import:${claimed.eventId}`,
                  versionId: claimed.leaseToken,
                },
              },
            });
          }
        }
      },
    });
    const sourceImportJobs = new WorkerLifecycleV1({
      pollMs: 100,
      drainTimeoutMs: 10_000,
      leaseTimeoutMs: 180_000,
      poll: async () => true,
      dispatch: async () => {
        await documentWorkspace.sourceImports.runOnce();
        await documentWorkspace.monitoringWorkspace.runOnce();
        // 资料理解任务与导入作业同属一轮有限轮询：草稿解析收口后自动起任务，
        // 同一轮再由真实 C08 runner 领取执行。
        await sourceIngestionRunner.runOnce();
        await projectRules.settle();
      },
    });
    sourceImportEvents.start();
    sourceImportJobs.start();
    closeables.push(async () => {
      await Promise.all([sourceImportEvents.stop(), sourceImportJobs.stop()]);
      await sourceImportOutbox.close();
    });

    const readUnitRun = async (command) =>
      riskFlowComposition.runtime.readUnitRun({
        ...command,
        authorization: await authorizeDownstream({
          projectId: command.projectId,
          actorId: command.actorId,
          branch: "workflow.start-run",
          invocationId: command.commandId,
          requestedSpatialScopeRefs: command.authorization.spatialScopeRefs,
          requestedSourceVersionRefs: [],
        }),
      });
    const api = buildApi({
      access,
      ports: {
        qualityProjectionQuery: createPostgresQualityProjectionAdapter({ db: appRuntime.db }),
        workflowManagement: createPostgresWorkflowGovernance({
          db: appRuntime.db,
          transactionUnit,
          access,
          descriptors: workflowPackageDescriptorsV1({ "data-cleaning": { maxTurns: 4 } }),
        }).management,
        ruleFactReview,
        identificationSupplement: createIdentificationSupplementPortV1(
          cleaning.agentTaskAdapter,
          candidate,
        ),
        ruleCompilation: projectRules.http,
        sourceProcessing: new SourceProcessingServiceV1({
          access,
          source: registry,
          converter: documentConversion,
          artifactStore,
          readManifest: artifactStore.readManifest,
          conversionPolicyRef,
          qualityPolicyRef: conversionQualityPolicyRef,
          converterDeploymentRef: conversionDeploymentRef,
          mineruConfigured: false,
        }),
        sourceImports: documentWorkspace.sourceImports,
        materialImports: documentWorkspace.materialImports,
        materialCatalog: materials.catalogReader,
        projectMaterialMaintenance: materials.maintenance,
        materialCommands: materials.commands,
        materialAdoptions: materials.adoptions,
        materialAdoptionRead: materials.adoptions,
        materialDocuments: materials.documents,
        monitoringDeliveries: monitoringStore,
        sourceDocuments: documentWorkspace.sourceDocuments,
        monitoringWorkspace: documentWorkspace.monitoringWorkspace,
        sourceIngestion: documentWorkspace.sourceIngestion,
        sourceFileUpload: new SourceFileUploadServiceV1({
          access,
          source: registry,
          artifactStore,
        }),
        // CH-4 工程工作区：只组合所属领域的真实窄读，不在夹具里另造接入关系。
        engineeringWorkspace: createPostgresEngineeringWorkspaceAdapter({
          access,
          contextSource: registry,
          conversions: documentConversion,
          cleaning: cleaning.store,
          monitoring: monitoringStore,
        }),
        // CH-4 工程访问维护：经理作用域目录与四类动作来自 C06 真实实现。
        projectWorkspaceAccess: access.projectWorkspaceAccess,
        sourceOriginal: new SourceOriginalReaderV1({
          access,
          source: registry,
          artifactStore,
          readManifest: artifactStore.readManifest,
          temporaryRoot: join(rootDirectory, "original-preview"),
          policy: {
            maxBytes: 104857600,
            maxConcurrentReads: 2,
            maxTemporaryBytes: 209715200,
            timeoutMs: 120000,
          },
        }),
        riskIdentification: createApprovalFinalizationPortV1({
          access,
          approval,
          verifyApprovalTarget: (command) => candidate.verifyApprovalTarget(command),
          finalize: unavailable,
        }),
        riskAssessmentRead: assessmentEngine,
        riskAssessment: assessmentEngine,
        warningResponseRead: warningLifecycle,
        // CH-3 仪表盘公共读面：只组合六来源的所属窄读，不在夹具里另写聚合规则。
        riskDashboardRead: createRiskDashboardReadService({
          todoSources: searchTodoSources.todoSources,
          // 来源按当前注入开关动态取：故障注入只影响指定来源，其余来源仍走真实 Adapter。
          sources: {
            get riskRecords() {
              return dashboardSourceFor("riskRecords");
            },
            get assessments() {
              return dashboardSourceFor("assessments");
            },
            get warnings() {
              return dashboardSourceFor("warnings");
            },
            get reviews() {
              return dashboardSourceFor("reviews");
            },
            get documents() {
              return dashboardSourceFor("documents");
            },
            get monitoring() {
              return dashboardSourceFor("monitoring");
            },
          },
          authorizeBusinessAction: (input) => access.authorizeBusinessAction(input),
          now: () => new Date(dashboardClock.value),
        }),
        // CH-9：搜索与待办公共读面；来源与仪表盘同一批真实适配器。
        searchRead: createSearchReadService(searchTodoSources),
        unitPreflight: (command) => registry.unitPreflight(command, readUnitRun),
        startUnit: (command) =>
          registry.startUnit(
            command,
            {
              graphVersion: versionRef("demo-risk-flow", "1"),
              retryPolicyRef: DEMO_RISK_FLOW_CONFIG.retryPolicyRef,
            },
            riskFlowComposition.runtime.workflowPort,
            readUnitRun,
          ),
        unitMaintenance: (command) => registry.unitMaintenance(command),
        /**
         * C34 写命令接缝：HTTP 端口按公开命令联合分派到各领域适配器的真实方法。
         * 缺这一组注入，`warning-response.acknowledge` 等分支在 C30 直接 NOT_FOUND——
         * 页面上的确认控件永远不可用，而不是因为权限或业务前置条件。
         */
        warningResponse: warningResponseFor({
          warningLifecycle,
          recommendation,
          responseLifecycle,
          calibration,
        }),
        humanDecisionFeedback: {
          record: (command) => humanDecisionFeedback.record(command),
        },
        calibrationGovernance: calibration,
        workflow: riskFlowComposition.runtime.workflowPort,
        engineeringData: registry,
        engineeringDataCatalog,
        knowledgeGovernanceRead: createPostgresKnowledgeGovernanceReadAdapter({
          db: appRuntime.db,
          access,
          artifactStore,
          readIndicatorSystemForConfiguration:
            assessmentConfiguration.readIndicatorSystemForConfiguration.bind(
              assessmentConfiguration,
            ),
          // 治理读按精确登记工件取 manifest 选定合法用途（design D-06）。
          readManifest: artifactStore.readManifest,
          // 定义正文按用途另签（design D-06）：页面列表上下文不带来源授权。
          authorizeDownstream,
        }),
        knowledgeRetrievalRead: createPostgresKnowledgeRetrievalReadAdapter({
          relationshipResults: new PostgresIdentificationContextAdapter({
            db: appRuntime.db,
            transactionUnit,
          }),
          hybridReader: new PostgresOfficialHybridResultReader({
            retrievalStore: new PostgresRetrievalAdapter({
              db: appRuntime.db,
              transactionUnit,
            }),
            artifactStore,
          }),
          artifactStore,
          access,
        }),
        projection: projection.queryProjection,
        projectionResultRead: projection.resultRead,
        riskIdentificationRead: identificationRead,
        reviewQueueRead: createPostgresReviewQueueReadAdapter({
          db: appRuntime.db,
          authorization: access,
        }),
        reviewAudit,
        // ---- C35 窄读与运维端口（design D-05/D-09/D-13）：全部指向本装配真实持有的端口 ----
        // Agent 任务窄读就是 C15 组合根那个 C08 adapter 本身：它实现同一 `AgentTaskReadPortV1`，
        // 读的是同一个 `agent_tasks` 表，不另开一条数据通路。
        agentTaskRead,
        // CH-9：原 C08 命令端口（启动／恢复／取消／确认）。待确认命令的「确认」必须走
        // 这里原来的确认路径；待办层不另造提交，缺端口时该分支按缺端口失败。
        agentTask: {
          startTask: (command) => scoringAgentTasksRef.current.startTask(command),
          resumeTask: (command) => scoringAgentTasksRef.current.resumeTask(command),
          cancelTask: (command) => scoringAgentTasksRef.current.cancelTask(command),
          confirmCommand: (command) => scoringAgentTasksRef.current.confirmCommand(command),
        },
        // 复核与审计窄读：C07 的真实窄读适配器，与写面同一张审计表。
        reviewAuditRead,
        // 报告导出窄读：上面那个真实报告导出服务的读面。
        projectionReportRead: reportExport.reportRead,
        // 系统管理：C06 自身的系统管理端口（六项管理动作与账号/工程目录都走它）。
        systemAdministration: access.systemAdministration,
        // CH-2 D-07：入口能力读面直接取同一真实 C06 适配器上的独立 port，
        // 浏览器里看到的能力集合因此来自当前成员事实，不是客户端角色镜像。
        projectAccessPresentation: access.projectAccessPresentation,
        // 运维读取：本装配显式实现的真实提供者，见其定义处的事实来源说明。
        systemOperationsRead,
      },
      publicOrigin,
      now: () => new Date(),
    });
    /**
     * 撤权接缝：用真实 C06 `revise-membership` 改写只读验收账号的成员状态。
     *
     * 撤权不是「换一个没有权限的账号」——那只能证明从未授权。本接缝让同一个账号先按
     * `active` 完成一次真实读取，再把同一成员置为 `removed`，因此浏览器里观察到的
     * 失败闭合是真实的授权撤销，而不是从未拥有的权限。恢复时把状态改回 `active`，
     * 成员修订号由 C06 自己递增，这里不猜版本。
     */
    let viewerMembershipVersion = "1";
    const assessStartInput = {
      graphVersion: DEMO_RISK_FLOW_CONFIG.subGraphVersions.assessment,
      retryPolicyRef: DEMO_RISK_FLOW_CONFIG.retryPolicyRef,
      riskInput: { kind: "standardized-risk-record", reference: recordAutoRef.reference },
      spatialScopeRef: assessmentScope,
      projectRevisionRef,
      applicabilityMetadataSnapshotRef: assessmentSnapshot,
      monitoringSnapshotRefs: [
        settlementMonitoringSnapshotRef,
        slurryPressureMonitoringSnapshotRef,
      ],
    };
    let migrationTaskRef;
    if (pageMigration) {
      const commandId = "demo-migration-assess";
      const authorization = await operatorAuth(
        commandId,
        "risk-assessment.initial",
        preparationSourceRefs,
      );
      const started = await assessmentEngine.start({
        kind: "initial",
        commandId,
        idempotencyKey: commandId,
        projectId: PROJECT_ID,
        actorId: authorization.actorId,
        issuedAt: new Date().toISOString(),
        unit,
        authorization,
        payload: {
          preparationSnapshotRef,
          changedInputRefs: [assessmentSnapshot],
          reason: "applicability-metadata",
        },
      });
      if (started.kind !== "succeeded")
        throw new Error("评估启动失败 " + JSON.stringify(started.error));
      const queryId = "demo-migration-tasks";
      const tasks = await warningLifecycle.read({
        kind: "read",
        queryId,
        projectId: PROJECT_ID,
        actorId: baseAuth.actorId,
        requestedAt: new Date().toISOString(),
        authorization: await operatorAuth(queryId, "warning-response.read"),
        unit,
        payload: { operation: "task-catalog" },
      });
      migrationTaskRef = tasks.result?.items[0]?.taskRef;
      if (!migrationTaskRef)
        throw new Error("未生成处置任务 " + JSON.stringify({ started, tasks }).slice(0, 1200));
    }
    const setViewerMembershipStatus = async (status, role = "project-administrator") => {
      const administration = await access.login({
        kind: "login",
        loginAttemptId: `membership-admin-${globalThis.crypto.randomUUID()}`,
        loginName: "admin001",
        password: ADMIN_PASSWORD_CHANGED,
      });
      if (administration.systemAdministrationContextRef === undefined)
        throw new Error("membership fixture requires current administrator authorization");
      const result = await access.administerProject({
        kind: "revise-membership",
        projectId: PROJECT_ID,
        commandId: `demo-browser-viewer-membership-${status}-${viewerMembershipVersion}`,
        idempotencyKey: `demo-browser-viewer-membership-${status}-${viewerMembershipVersion}`,
        expectedVersion: {
          entityId: VIEWER_MEMBERSHIP_ID,
          versionId: viewerMembershipVersion,
        },
        authorizationContextRef: administration.systemAdministrationContextRef,
        membershipId: VIEWER_MEMBERSHIP_ID,
        accountId: viewer.resultRef.entityId,
        role,
        spatialScopeRefs: [spatialScopeRef],
        status,
      });
      viewerMembershipVersion = result.resultRef.versionId;
      return result.resultRef.versionId;
    };
    const sendFile = async (reply, filePath, statusCode) => {
      const body = await readFile(filePath);
      return reply
        .code(statusCode)
        .type(CONTENT_TYPES[extname(filePath)] ?? "application/octet-stream")
        .send(body);
    };
    const indexHtml = resolve(WEB_DIST, "index.html");
    const serveStatic = async (request, reply) => {
      const requested = request.url.split("?")[0];
      const candidate = resolve(WEB_DIST, `.${requested}`);
      if (!candidate.startsWith(`${WEB_DIST}/`) || !existsSync(candidate)) {
        return reply.code(404).send({ code: "NOT_FOUND" });
      }
      return sendFile(reply, candidate, 200);
    };
    api.get("/assets/*", serveStatic);
    api.get("/pdfjs/*", serveStatic);
    // C37 D-17：生产路由迁到 `/projects`、`/review-audit`、`/assessment/quality` 等新前缀，
    // 逐个登记深链前缀迟早还会漏。这里按 SPA 语义统一回落：未匹配的非 API/资源 GET
    // 一律返回同一 index.html，由前端路由解析；`/api/` 下的未匹配请求仍走既有 404。
    api.get("/*", async (request, reply) => {
      const path = request.url.split("?")[0];
      if (path.startsWith("/api/") || path.startsWith("/assets/") || path.startsWith("/pdfjs/")) {
        return reply.code(404).send({ code: "NOT_FOUND" });
      }
      return sendFile(reply, indexHtml, 200);
    });
    await api.listen({ host: "127.0.0.1", port: freePort });
    closeables.push(() => api.close());

    return {
      origin: publicOrigin,
      tlsCaPath: tls.certPath,
      projectId: PROJECT_ID,
      unit,
      projectRevisionRef,
      dashboardRiskRefs,
      async readCompilationTask(sessionId, taskRef) {
        const attempt = await workflow.readProjectRuleCompilationAttempt({
          projectId: PROJECT_ID,
          sessionId,
        });
        if (!taskRef && !attempt?.agentTaskRef) return attempt;
        const task = await compilationTasks.getTask(taskRef ?? attempt.agentTaskRef);
        return {
          attempt,
          state: task?.state,
          execution: task?.execution,
          budgetUsage: task?.budgetUsage,
        };
      },
      async createCompilationSession(suffix, factInputs = false) {
        const sessionId = `synthetic-browser-compilation-${suffix}`;
        const baseAuthorization = await operatorAuth(
          `${sessionId}:base`,
          "knowledge-modeling.governance-read",
        );
        const scoringRuleReleaseRef = await knowledgeGovernance.readCurrentCompilationRelease({
          projectId: PROJECT_ID,
          requestId: `${sessionId}:base`,
          definitionType: "structured-scoring-rule",
          subjectKey: "",
          authorization: baseAuthorization,
        });
        const configurationRequest = `${sessionId}:configuration`;
        const configurationAuthorization = await operatorAuth(
          configurationRequest,
          "knowledge-modeling.assessment-basis",
          [sourceA.sourceVersionRef],
        );
        const configuration = await assessmentConfiguration.resolveConfigurationSet({
          purpose: "assessment",
          requestId: configurationRequest,
          idempotencyKey: configurationRequest,
          projectId: PROJECT_ID,
          actorId: operatorSession.accountRef.entityId,
          requestedAt: NOW,
          authorization: configurationAuthorization,
          requiredAt: NOW,
          asOfRecordedAt: NOW,
        });
        if (configuration.kind !== "succeeded") throw configuration.error;
        const indicator = configuration.configurationSet.members.find(
          (member) => member.definitionType === "indicator-system",
        );
        const indicatorDocument = await assessmentConfiguration.readPublishedConfigurationMember({
          projectId: PROJECT_ID,
          requiredAction: KNOWLEDGE_MODELING_ASSESSMENT_BASIS_REQUIRED_ACTIONS[0],
          requestId: configurationRequest,
          releaseRef: indicator.releaseRef.reference,
          authorization: configurationAuthorization,
        });
        const command = (action) => ({
          schemaVersion: "1",
          commandId: action.kind === "create-session" ? sessionId : `${sessionId}:compile`,
          idempotencyKey: action.kind === "create-session" ? sessionId : `${sessionId}:compile`,
          issuedAt: NOW,
          action,
        });
        const created = await projectRules.http.execute({
          projectId: PROJECT_ID,
          sessionToken: operatorSession.sessionToken,
          command: command({
            kind: "create-session",
            manifest: {
              projectRevisionRef,
              applicabilitySnapshotRef,
              publicationBase: { ...(scoringRuleReleaseRef ? { scoringRuleReleaseRef } : {}) },
              scoringConfiguration: {
                configurationSetRef: configuration.configurationSet.configurationSetRef,
                compatibilityRef: scoringRulesPolicy.compatibilityRef,
                scoringPolicyRef: scoringRulesPolicy.policyRef,
                indicatorIds: indicatorDocument.body.content.indicators.map(
                  (indicator) => indicator.indicatorId,
                ),
              },
              scopes: [
                {
                  scopeId: factInputs ? `browser-facts-${suffix}` : "browser-check",
                  processNodeIds: [factInputs ? "PN-EXPAND-02" : "synthetic-browser-node"],
                  spatialScopeRefs: [factInputs ? spatialScopeRef : businessSpatialScopeRef],
                  purposes: [factInputs ? "identification-constraint" : "manual-check"],
                },
              ],
              selection: {
                spatialScopeRefs: [factInputs ? spatialScopeRef : businessSpatialScopeRef],
                materialRoles: ["project-fact"],
                selectedMaterialIds: [],
                catalogRevision: await materials.store.readCatalogRevision(PROJECT_ID),
              },
              sources: [
                {
                  kind: "user-supplement",
                  sourceId: "browser-supplement",
                  proposedBy: operatorSession.accountRef.entityId,
                  content: "合成现场条件核查，待甲方复核",
                  confirmed: true,
                  recordedAt: NOW,
                },
              ],
            },
          }),
        });
        if (created.kind !== "commit")
          throw new Error(`SYNTHETIC_COMPILATION_CREATE_FAILED:${JSON.stringify(created)}`);
        const compiled = await projectRules.http.execute({
          projectId: PROJECT_ID,
          sessionToken: operatorSession.sessionToken,
          command: command({
            kind: "compile-revision",
            sessionId,
            expectedRevision: 1,
            userRequest: "形成合成现场核查草稿",
          }),
        });
        if (compiled.kind !== "workflow" || compiled.result.kind !== "waiting")
          throw new Error(`SYNTHETIC_COMPILATION_START_FAILED:${JSON.stringify(compiled)}`);
        return sessionId;
      },
      async createRuleFactTask(suffix, scenario = "review") {
        const sessionId = await this.createCompilationSession(suffix, true);
        const readSession = () =>
          projectRules.http.read({
            projectId: PROJECT_ID,
            sessionToken: operatorSession.sessionToken,
            invocationId: `${sessionId}:read:${Date.now()}`,
            requestedAt: NOW,
            query: { kind: "read-session", sessionId },
          });
        let settled;
        const deadline = Date.now() + 60000;
        do {
          settled = await readSession();
          if (
            settled.latestRevision &&
            JSON.stringify(settled.session.currentDraftRef) ===
              JSON.stringify(settled.latestRevision.reference)
          )
            break;
          await delay(100);
        } while (Date.now() < deadline);
        if (settled?.latestRevision?.status !== "ready")
          throw new Error(`SYNTHETIC_FACT_COMPILATION_FAILED:${JSON.stringify(settled)}`);
        const scopeId = `browser-facts-${suffix}`;
        const header = await projectRules.http.read({
          projectId: PROJECT_ID,
          sessionToken: operatorSession.sessionToken,
          invocationId: `${sessionId}:header`,
          requestedAt: NOW,
          query: {
            kind: "read-draft",
            sessionId,
            draftRef: settled.latestRevision.reference,
            section: "header",
          },
        });
        const publication = await projectRules.http.execute({
          projectId: PROJECT_ID,
          sessionToken: operatorSession.sessionToken,
          command: {
            schemaVersion: "1",
            commandId: `${sessionId}:publish`,
            idempotencyKey: `${sessionId}:publish`,
            issuedAt: NOW,
            action: {
              kind: "confirm-and-publish",
              reason: "已核对本次发布范围和条款",
              sessionId,
              expectedRevision: settled.session.revision,
              draftRef: settled.latestRevision.reference,
              clauseInventoryRef: header.data.clauseInventoryRef,
              selectedArtifactRefs: [settled.latestRevision.draftArtifactRef],
              inputManifestRef: settled.latestRevision.inputManifestRef,
              availableScopes: [
                {
                  scopeId,
                  processNodeIds: ["PN-EXPAND-02"],
                  spatialScopeRefs: [spatialScopeRef],
                  purposes: ["identification-constraint"],
                },
              ],
            },
          },
        });
        if (publication.kind !== "commit") throw new Error("SYNTHETIC_FACT_PUBLICATION_FAILED");
        const requestId = `${sessionId}:snapshot`;
        const authorization = await authorizeDownstream({
          projectId: PROJECT_ID,
          actorId: baseAuth.actorId,
          invocationId: requestId,
          branch: "knowledge-modeling.governance-read",
          requestedSpatialScopeRefs: [spatialScopeRef],
        });
        const prepared = await projectRules.store.prepareRuntimeSnapshot({
          projectId: PROJECT_ID,
          requestId,
          projectRevisionRef,
          observedAt: NOW,
          authorization,
          scopes: [
            {
              scopeId,
              contexts: [
                {
                  subject: {
                    kind: "process-node",
                    processModelReleaseRef: {
                      kind: "process-model-release",
                      reference: processModelReleaseRef.reference,
                    },
                    nodeId: "PN-EXPAND-02",
                  },
                  spatialScopeRef,
                  applicabilitySnapshotRef,
                  applicability: {
                    constructionMethod: "variable-diameter-shield",
                    stratumCondition: "soft-soil",
                    engineeringStage: "expansion-preparation",
                  },
                },
              ],
            },
          ],
          resolveTargets: async () => {
            throw new Error("SYNTHETIC_FACT_UNEXPECTED_MANUAL_CHECK");
          },
          persistRequiredManifest: (manifest) =>
            putJson(
              `${requestId}:required`,
              "knowledge-modeling.project-rule-required-manifest",
              manifest,
              authorization,
              "read-project-business-facts",
            ),
        });
        if (prepared.kind !== "prepared")
          throw new Error(`SYNTHETIC_FACT_SNAPSHOT_FAILED:${JSON.stringify(prepared)}`);
        const parentRunRef = await seedRiskOverviewRun(`facts-${suffix}`, undefined, "waiting");
        const snapshotRef = kindRef(
          "identification-input-snapshot",
          `${sessionId}:input`,
          sha(`${sessionId}:input`),
        );
        // 本夹具只执行事实任务，检索输入单独标记为合成空成员，不执行检索图。
        const retrievalVisibleMembersRef = await putJson(
          `${sessionId}:visible-members`,
          "retrieval-visible-members",
          RetrievalVisibleMembersV2Schema.parse({
            schemaVersion: "2",
            projectId: PROJECT_ID,
            generationRefs: [kindRef("retrieval-generation", "synthetic-browser-fact-generation")],
            members: [],
          }),
          authorization,
          "read-project-business-facts",
        );
        const snapshot = IdentificationInputSnapshotV2Schema.parse({
          schemaVersion: "2",
          identificationRunRef: parentRunRef,
          preparationSnapshotRef: identificationPreparationSnapshotRef,
          processModelReleaseRef: {
            kind: "process-model-release",
            reference: processModelReleaseRef.reference,
          },
          riskMechanismReleaseRef: {
            kind: "risk-mechanism-release",
            reference: mechanismReleaseRef.reference,
          },
          retrievalEvidenceBaseReleaseRef: kindRef(
            "retrieval-evidence-base-release",
            "synthetic-browser-fact-evidence",
          ),
          retrievalVisibleMembersRef,
          identificationPolicySetRef: kindRef(
            "identification-policy-set",
            "synthetic-browser-fact-policy-set",
          ),
          retrievalPolicyRef: versionRef("demo-retrieval-policy"),
          retrievalReviewAgentPolicyRef: versionRef("demo-review-agent-policy"),
          repairPolicyRef: versionRef("demo-repair-policy"),
          confidencePolicyRef: versionRef("demo-confidence-policy"),
          forcedReviewPolicyRef: versionRef("demo-forced-review-policy"),
          retryPolicyRef: versionRef("demo-retry-policy"),
          modelDeploymentRef: factPolicy.budgetPolicy.modelDeploymentRef,
          promptTemplateRef: factPolicy.budgetPolicy.promptTemplateRef,
          authorizationContextRef: authorization.authorizationContextRef,
          auditTrailRef: kindRef("audit-trail", `${sessionId}:audit`),
          createdBy: baseAuth.actorId,
          createdAt: NOW,
          projectRuleSnapshot: prepared.snapshot,
        });
        const artifactRef = await putGraphBody(`${sessionId}:input-body`, {
          bodyKind: "input-snapshot",
          inputSnapshot: snapshot,
        });
        await registerGraphRows(
          [
            graphRowFor({
              kind: "input-snapshot",
              resultId: snapshotRef.reference.entityId,
              suffix: `${sessionId}:input`,
              runId: parentRunRef.reference.entityId,
              runVersionId: parentRunRef.reference.versionId,
              parentRunRef,
              inputSnapshotRef: snapshotRef,
              artifactRef,
              validAt: NOW,
            }),
          ].map((row) => ({ ...row, resultVersionId: snapshotRef.reference.versionId })),
          `${sessionId}:register-input`,
        );
        factScenarios.set(snapshotRef.reference.entityId, scenario);
        const agentTaskRef = await identificationRuleFacts.prepare({
          projectId: PROJECT_ID,
          actorId: baseAuth.actorId,
          requestId: `${sessionId}:facts`,
          requestedAt: NOW,
          authorization,
          inputSnapshotRef: snapshotRef,
          inputSnapshot: snapshot,
        });
        if (!agentTaskRef) throw new Error("SYNTHETIC_FACT_REQUIREMENTS_MISSING");
        return agentTaskRef;
      },
      async readRuleFactTask(taskRef) {
        const task = await compilationTasks.getTask(taskRef);
        return {
          state: task?.state,
          execution: task?.execution,
          budgetUsage: task?.budgetLedger.used,
        };
      },
      async createIdentificationMonitor() {
        const runId = runIdFor("live-monitor");
        const item = kindRef("identification-work-item", `work-item:${runId}`);
        const append = async (status) => {
          const suffix = `live-monitor-${status}`;
          const versionId = runVersionFor(suffix);
          const artifactRef = await putGraphBody(
            `body-${suffix}`,
            runStateBody(runId, versionId, status === "running" ? "I3" : "I9", status, item, {
              pendingWorkItemRefs: status === "running" ? [item] : [],
            }),
          );
          await registerGraphRows(
            [
              graphRowFor({
                kind: "run-state",
                suffix,
                runId,
                runVersionId: versionId,
                artifactRef,
                validAt: NOW,
                resultId: `result-${suffix}`,
              }),
            ],
            `register-${suffix}`,
          );
          return kindRef("workflow-run", runId, versionId);
        };
        return { runRef: await append("running"), complete: () => append("completed") };
      },
      async seedDashboardRisk(suffix) {
        dashboardClock.value += 1_000;
        const recordRef = kindRef("standardized-risk-record", `risk-record:${suffix}`, "v2");
        await insertRecord(suffix, {
          ...acceptedRecordInput,
          recordRef,
          occurredAt: new Date(dashboardClock.value).toISOString(),
        });
        return recordRef;
      },
      async advanceProjectRevision() {
        const commandId = "dashboard-next-project-revision";
        const result = await registry.reviseContext({
          commandId,
          idempotencyKey: commandId,
          projectId: PROJECT_ID,
          actorId: baseAuth.actorId,
          issuedAt: NOW,
          authorization: await writeAuth(commandId),
          kind: "project",
          expectedVersion: projectRevisionRef.reference,
          name: "C32 验收工程修订",
          lifecycle: "active",
          applicabilityMetadata: {
            constructionMethod: "变径盾构法",
            stratumCondition: "富水软弱地层",
            engineeringStage: "变径空间扩挖",
          },
          effectivePeriod: { validFrom: NOW },
        });
        if (result.kind !== "succeeded") throw new Error("dashboard project revision failed");
        return result.result.revision.projectRevisionRef;
      },
      operatorLogin: OPERATOR_LOGIN,
      viewerLogin: VIEWER_LOGIN,
      responderLogin: RESPONDER_LOGIN,
      /**
       * 纯系统管理员账号：只有系统管理身份，没有任何业务角色。
       * 它在本工程里唯一的成员身份携带 `system-administrator` 角色，而该角色的业务分支集合
       * 为空——因此「它在业务窄读口无权」是真实的权限边界，而不是换个没有权限的账号。
       */
      administratorLogin: "admin001",
      administratorPassword: ADMIN_PASSWORD_CHANGED,
      /**
       * 账号主体标识：命令载荷里的 `decidedByActorId`/`recordedByActorId` 等要的是主体标识，
       * 不是登录名。两者混用会被 C28 以 `response-execution-source-invalid` 关闭失败。
       */
      operatorAccountId: operator.resultRef.entityId,
      responderAccountId: responder.resultRef.entityId,
      /** 受限账号：初始密码即通用初始密码，改密后另有其密码。 */
      restrictedLogin: RESTRICTED_LOGIN,
      restrictedAccountPassword: ACCOUNT_PASSWORD,
      restrictedPasswordChanged: RESTRICTED_PASSWORD_CHANGED,
      accountPassword: ACCOUNT_PASSWORD_CHANGED,
      seriesEntityId: seriesRef.reference.entityId,
      sourceAVersionEntityId: sourceA.sourceVersionRef.reference.entityId,
      sourceBVersionEntityId: sourceB.sourceVersionRef.reference.entityId,
      /**
       * 本装配真实冻结的两个监测快照：采纳建议的 `preActionMonitoringSnapshotRef` 与
       * 登记反馈的 `postActionMonitoringSnapshotRef` 都取自这里登记的真实快照引用，
       * C28 会按快照 cutoff 与序列取值做真实偏差计算，不接受拼装的假引用。
       */
      settlementMonitoringSnapshotRef,
      slurryPressureMonitoringSnapshotRef,
      reassessmentSettlementMonitoringSnapshotRef,
      /**
       * 页面消费句柄：`{entityId, versionId}` 与本装配登记的精确引用一致。
       * `settlementSnapshotRef` 是原评估/响应 fixture 冻结的历史快照；
       * `priorSettlementSnapshotRef` 同为该旧引用，`latestSettlementSnapshotRef` 是追加批次
       * 冻结的更晚快照，因此「当前最新」与「历史选择」在真实数据上不同。
       */
      seriesVersionId: settlementSeries.seriesVersionId,
      settlementSnapshotRef: {
        kind: "monitoring-snapshot",
        entityId: settlementMonitoringSnapshotRef.reference.entityId,
        versionId: settlementMonitoringSnapshotRef.reference.versionId,
      },
      priorSettlementSnapshotRef: {
        kind: "monitoring-snapshot",
        entityId: settlementMonitoringSnapshotRef.reference.entityId,
        versionId: settlementMonitoringSnapshotRef.reference.versionId,
      },
      /** 同义命名：契约里同时使用 previousSettlementSnapshotRef 指代这条旧快照引用。 */
      previousSettlementSnapshotRef: {
        kind: "monitoring-snapshot",
        entityId: settlementMonitoringSnapshotRef.reference.entityId,
        versionId: settlementMonitoringSnapshotRef.reference.versionId,
      },
      latestSettlementSnapshotRef: {
        kind: "monitoring-snapshot",
        entityId: latestSettlementMonitoringSnapshotRef.reference.entityId,
        versionId: latestSettlementMonitoringSnapshotRef.reference.versionId,
      },
      slurryPressureSnapshotRef: {
        kind: "monitoring-snapshot",
        entityId: slurryPressureMonitoringSnapshotRef.reference.entityId,
        versionId: slurryPressureMonitoringSnapshotRef.reference.versionId,
      },
      reassessmentSnapshotRef: {
        kind: "monitoring-snapshot",
        entityId: reassessmentSettlementMonitoringSnapshotRef.reference.entityId,
        versionId: reassessmentSettlementMonitoringSnapshotRef.reference.versionId,
      },
      /** C34 清洗来源的精确来源版本引用（转换/清洗链的上游）。 */
      c34SourceVersionRef: convertibleSourceVersionRef,
      /** 资料 A 的完整来源版本引用。 */
      sourceAVersionRef: sourceA.sourceVersionRef,
      /**
       * 分页验收句柄（仅 `paginationAcceptance` 开启时存在）：51 条资料与 51 条监测序列
       * 都已经真实登记，第二页只包含后续页才出现的合成行。
       */
      ...(secondPageSourceRef === undefined
        ? {}
        : {
            secondPageSourceRef,
            secondPageSourceId: secondPageSourceRef.reference.entityId,
            secondPageSeriesRef,
            secondPageSeriesId: secondPageSeriesRef.reference.entityId,
            secondPageSeriesVersionId: secondPageSeriesRef.reference.versionId,
          }),
      /**
       * 资料 A 的真实来源版本与资料段标识：登记执行的 `evidenceReferences` 按真实来源段
       * 登记，C08/C29 的证据完整性与来源段一致性校验才会成立。
       */
      sourceA,
      assessmentSourceVersionRefs: downstreamSourceVersionRefs.map((ref) => ref.reference),
      assessmentPreparationSourceVersionRefs: preparationSourceRefs.map((ref) => ref.reference),
      externalRiskEventRef,
      registerExternalRiskEvent,
      registerApplicabilitySnapshot,
      /** C28 读取的人工反馈文档工件引用（`warning-response.feedback-artifact` 用途码）。 */
      feedbackArtifactRef,
      measureLibraryReleaseRef: publishedConfigurationReleaseRefs.get("measure-library").reference,
      independentMeasureIds: DEMO_MEASURE_IDS,
      paginatedRunRef,
      terminalRunRef,
      publishNextRiskMatrix,
      relationshipResult: {
        entityId: relationshipResultRef.reference.entityId,
        versionId: relationshipResultRef.reference.versionId,
      },
      /** 撤权接缝：真实 C06 成员状态改写，供浏览器观察授权撤销后的失败闭合。 */
      setViewerMembershipStatus,
      /**
       * CH-9：搜索／待办验收额外登记的真实事实（仅在 searchDockAcceptance 启动时非空）。
       * 审批提交与待确认命令均由真实写端口登记。
       */
      searchDock: {
        historicalReview,
        recommendationRisk: ch9RecommendationRisk,
        pagedApprovalSubmissions: ch9PagedApprovalSubmissions,
        commandTasks: ch9CommandTasks.map((item) => ({
          taskRef: item.taskRef,
          proposalRef: item.proposalRef,
        })),
        /** 原 C08 端口真实执行过的命令提案（确认走原路径的可观察证据）。 */
        executedCommands: ch9ExecutedCommands,
      },
      /**
       * CH-3 来源故障注入：把指定来源的窄读换成失败分支，其余来源仍真实读。
       * 传 `null` 恢复全部真实读。故障在组合层之外注入，观察走的是正式 dashboard HTTP。
       */
      setTodoReviewFailure(failed) {
        todoReviewFailure = failed;
      },
      setBasicTodos(enabled) {
        basicTodos = enabled;
      },
      setDashboardSourceFailure(source, denied = false) {
        dashboardSourceFailure.source = source;
        dashboardSourceFailure.denied = denied;
      },
      /**
       * 启动真实 `assess` 评估运行所需的冻结输入：全部是本装配登记的真实事实，
       * 不是为通过场景而拼的假引用。空间范围与适用性快照同源，评估子运行面据此推进。
       */
      assessStartInput,
      migrationTaskRef,
      /**
       * 链运行登记的未确认预警：`warning-response.acknowledge` 的真实写入口，用于验收
       * 「完整信封冻结 + 响应丢失重试」——重试必须逐字节复用首次冻结的信封。
       */
      warningDetailRef: { ...warningRef.reference },
      /**
       * C15 真实清洗任务引用：C19 编制（`loadAuthoringManifest` → `readBoundResult`）
       * 唯一的上游来源。它来自上面的 C08 任务，不是构造出来的引用。
       */
      dataCleaningTaskRef,
      /**
       * C31 risk-overview 的两个已登记运行：同父、不同入口身份，用于验收「按页追溯」——
       * 下一页必须是真实的下一个运行，且与首页共用同一个 `queryResultRef`。
       */
      overviewRuns: [
        {
          runId: chainRunRef.reference.entityId,
          versionId: chainRunRef.reference.versionId,
          entryVersionId: "entry-chain-a",
        },
        {
          runId: chainRunRefB.reference.entityId,
          versionId: chainRunRefB.reference.versionId,
          entryVersionId: "entry-chain-b",
        },
      ],
      identification: {
        completedRunId,
        completedRunVersionId,
        waitingRunId,
        failedRunId,
        chainRunId,
        recordAutoId: recordAutoRef.reference.entityId,
        recordReviewId: recordReviewRef.reference.entityId,
        pendingTask: pendingTaskRef,
        staleTask: staleTaskRefV1,
        freshTask: freshTaskRefV2,
        batchTasks: [batchTaskRef1, batchTaskRef2],
        viewerTask: viewerTaskRef,
        /** 已发布工序模型发布的精确引用：浏览器按显式发布版本定位历史模型。 */
        processModelRelease: {
          entityId: processModelReleaseRef.reference.entityId,
          versionId: processModelReleaseRef.reference.versionId,
        },
        mechanismRelease: mechanismReleaseRef.reference,
        currentMechanismRelease: currentMechanismReleaseRef.reference,
      },
      /** 仅用于 assessment-scoring 复核 UI 的合成 C04/C07 夹具，不冒充真实 C08。 */
      scoringReview,
      /**
       * C35 验收句柄：全部是本装配真实写入的事实，供浏览器按精确引用核对渲染与下载。
       */
      agentAudit: {
        authoringTaskRef,
        /** C15 数据清洗任务的真实任务引用：有真实工具行动、候选与确定性校验。 */
        agentTask: {
          entityId: dataCleaningTaskRef.reference.entityId,
          versionId: dataCleaningTaskRef.reference.versionId,
          taskType: dataCleaningTaskRef.taskType,
        },
        /** 真实登记的识别验收审批提交（待决）。 */
        approvalSubmission: {
          entityId: pendingTaskRef.reference.entityId,
          versionId: pendingTaskRef.reference.versionId,
          approvalPoint: pendingTaskRef.approvalPoint,
        },
        /** 真实登记的 risk-overview 查询结果引用。 */
        reportQueryResultRef: {
          entityId: reportQueryResultRef.reference.entityId,
          versionId: reportQueryResultRef.reference.versionId,
        },
        /** 真实生成的报告导出工件引用（绑定 → 分页 → C04 落盘）。 */
        reportExportArtifactRef,
        /** 冻结的版本化导出策略引用。 */
        reportExportPolicyRef: DEMO_REPORT_EXPORT_POLICY.policyRef,
        /** 运维面按真实注册定义列出的模型版本行，供页面按标识核对。 */
        modelVersionTaskTypes: readModelVersions().map((item) => item.taskType),
      },
      close: async () => {
        tearingDown = true;
        for (const close of closeables.reverse()) {
          await Promise.resolve(close()).catch((closeError) =>
            console.error("[harness] closeable failed:", closeError),
          );
        }
        await rm(rootDirectory, { recursive: true, force: true }).catch(() => undefined);
        await container.stop().catch(() => undefined);
      },
    };
  } catch (error) {
    tearingDown = true;
    for (const close of closeables.reverse()) {
      await Promise.resolve(close()).catch(() => undefined);
    }
    await rm(rootDirectory, { recursive: true, force: true }).catch(() => undefined);
    await container.stop().catch(() => undefined);
    throw error;
  }
};
