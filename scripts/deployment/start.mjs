#!/usr/bin/env node
import { PostgresProjectRuleSourceUsageReaderV1 } from "../../packages/adapters/dist/project-rules/index.js";
import { IDENTIFICATION_KNOWLEDGE_CANDIDATE_PURPOSE_V1 } from "../../packages/adapters/dist/identification-knowledge/index.js";
import {
  SCORING_RULE_CONFIGURATION_PACKAGE_PURPOSE_CODE_V1,
  STRUCTURED_SCORING_RULE_ARTIFACT_PURPOSE_CODE_V1,
  STRUCTURED_SCORING_RULE_MEDIA_TYPE_V1,
  StructuredScoringRuleDocumentV1Schema,
} from "../../packages/core/dist/scoring-rules/index.js";
import {
  ASSESSMENT_CONFIGURATION_ARTIFACT_PURPOSE_CODE_V1,
  ASSESSMENT_CONFIGURATION_MEDIA_TYPE_V1,
  isAssessmentConfigurationDefinitionTypeV1,
} from "../../packages/core/dist/assessment-config/index.js";
import {
  readFile,
  lstat,
  realpath,
  open,
  mkdir,
  rename,
  unlink,
  access as accessFile,
} from "node:fs/promises";
import { constants } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual, TextDecoder, TextEncoder, parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import { setInterval, clearInterval } from "node:timers";
import { AsyncLocalStorage } from "node:async_hooks";
import {
  SourceOriginalReaderV1,
  SourceFileUploadServiceV1,
  SourceProcessingServiceV1,
  SourceImportServiceV1,
  SourceDocumentReaderV1,
} from "../../packages/adapters/dist/engineering-data/context-source/index.js";
import { createPostgresEngineeringWorkspaceAdapter } from "../../packages/adapters/dist/engineering-data/workspace/index.js";
import {
  PostgresMaterialStoreV1,
  PostgresMaterialCatalogWriterV1,
} from "../../packages/adapters/dist/materials/index.js";
import { PostgresMaterialPublicationReaderV1 } from "../../packages/adapters/dist/knowledge-governance/index.js";
import { MaterialCatalogServiceV1 } from "../../packages/core/dist/materials/index.js";
import { createPostgresEngineeringDataCatalogAdapter } from "../../packages/adapters/dist/engineering-data/catalog/index.js";
import { createSeriesObservationsReader } from "../../packages/adapters/dist/engineering-data/monitoring/index.js";
import { DomainEventV1Schema } from "../../packages/contracts/dist/events/index.js";
import {
  AuthorizationContextSchema,
  approvalWaitingRefV1,
  requiredActionsForBranchV1,
  WorkflowRunRefV1Schema,
  CommandCausalRefV1Schema,
} from "../../packages/contracts/dist/ports/index.js";
import {
  IdentificationGraphStateV1Schema,
  AssessmentGraphStateV1Schema,
  RiskFlowGraphStateV1Schema,
  ProjectRuleCompilationGraphStateV1Schema,
} from "../../packages/contracts/dist/workflows/index.js";
import {
  CheckpointRuntimeContextV1Schema,
  ConsumerResultV1Schema,
} from "../../packages/core/dist/persistence/index.js";
import {
  registerWorkflowModelStepsV1,
  WorkflowHostV1,
  withDataCleaningModelStep,
} from "../../apps/worker/dist/index.js";
import { createDeploymentWorkflowGovernanceV1 } from "./composition/workflows.mjs";
import {
  createAgentRuntimeRunner,
  KnowledgeAuthoringRunner,
  consumeWarningRecordedForInAppNotification,
  createProjectRuleSourceImpactConsumerV1,
} from "../../apps/worker/dist/index.js";
import {
  AgentTaskDefinitionRegistry,
  AgentRuntimeError,
} from "../../packages/core/dist/agent-runtime/index.js";
import { PostgresAgentTaskAdapter } from "../../packages/adapters/dist/agent-runtime/index.js";
import {
  createPostgresApprovalAdapter,
  createPostgresReviewAuditAdapter,
} from "../../packages/adapters/dist/review-audit/index.js";
import { createPostgresWorkflowAdapter } from "../../packages/adapters/dist/workflow/index.js";
import {
  createDeploymentIdentificationV1,
  readUnitRuleOptions,
  createDeploymentAcceptanceRoutesV1,
} from "./composition/identification.mjs";
import {
  createDeploymentAssessmentV1,
  createProjectRuleReportBasisReaderV1,
  createDeploymentAssessmentGraphPoliciesV1,
  createDeploymentRecommendationAgentV1,
  createDeploymentRecommendationTaskAuthorizationV1,
  createDeploymentCalibrationAgentV1,
} from "./composition/assessment.mjs";
import { createDeploymentCalibrationTaskPortV1 } from "./composition/calibration-task.mjs";
import { createDeploymentSourceIngestionV1 } from "./composition/source-ingestion.mjs";
import {
  createDeploymentProjectRulesV1,
  createDeploymentRuleFactExtractionV1,
  createDeploymentIdentificationRuleFactSourcesV1,
  createDeploymentAssessmentRuleFactSourcesV1,
  createDeploymentIdentificationRuleFactsV1,
} from "./composition/project-rules.mjs";
import { createDeploymentMaterialsV1 } from "./composition/materials.mjs";
import {
  createDeploymentRiskFlowV1,
  createDeploymentHumanDecisionFeedbackV1,
  createDeploymentRiskSpatialPairingV1,
  createDeploymentRiskFlowEventConsumerV1,
} from "./composition/risk-flow.mjs";
import {
  ArtifactPutCommandV1Schema,
  ArtifactReadRequestV1Schema,
  makeArtifactError,
} from "../../packages/core/dist/artifacts/index.js";
import { RECOMMENDATION_TASK_TYPE_V1 } from "../../packages/core/dist/recommendation/index.js";
import {
  StructuredCompletionRequestV1Schema,
  EmbeddingRequestV1Schema,
  ConversationRequestV1Schema,
  ModelGatewayError,
  modelGatewayError,
} from "../../packages/core/dist/model/index.js";
import {
  createNetworkApiModelGateway,
  createLlamaCppModelGateway,
} from "../../packages/adapters/dist/model/index.js";

import {
  createPostgresRuntime,
  createPostgresTransactionUnit,
  createPostgresCheckpointer,
  createPostgresIdempotentConsumer,
  createPostgresOutbox,
} from "../../packages/adapters/dist/postgres/index.js";
import {
  AccessServiceError,
  MATERIAL_ACTION_V1_VALUES,
  MaterialAccessDecisionV1Schema,
} from "../../packages/core/dist/access/index.js";
import {
  createPostgresLocalIdentityAccess,
  createDeploymentAuthorizationAdapterV1,
  DeploymentAuthorizationError,
} from "../../packages/adapters/dist/auth/index.js";
import {
  createContentAddressedArtifactStore,
  assertArtifactAccess,
} from "../../packages/adapters/dist/artifacts/index.js";
import { createPostgresAssessmentConfigurationAdapter } from "../../packages/adapters/dist/assessment-config/index.js";
import { createPostgresScoringRulesAdapter } from "../../packages/adapters/dist/scoring-rules/index.js";
import { governedReleaseResolutionInvocationId } from "../../packages/adapters/dist/knowledge-governance/index.js";
import { SingleBindingV1 } from "./runtime.mjs";
import { buildApi } from "../../apps/api/dist/index.js";
import { createDeploymentApiPortsV1 } from "./composition/api-ports.mjs";
import { createDeploymentBasicReadPortsV1 } from "./composition/basic-read-ports.mjs";
import {
  createDeploymentGovernancePreparationV1,
  createDeploymentGovernanceFoundationV1,
} from "./composition/governance-preparation.mjs";
import {
  ApiLifecycleV1,
  WorkerLifecycleV1,
  LifecycleStateV1,
  safeLogRecordV1,
} from "./lifecycle.mjs";
import { OutboxDispatchRegistryV1, UnknownOutboxEventError } from "./events.mjs";
import { createPostgresRiskRecordTraceReader } from "../../packages/adapters/dist/identification/candidate-finalization/index.js";
import { createPostgresOfficialHybridResultReader } from "../../packages/adapters/dist/identification/context/index.js";
import {
  DeploymentConfigV1Schema,
  ReleaseManifestV1Schema,
  assertCompatibleMigrationVersion,
  createDeploymentSecretFileLoaderV1,
  DeploymentPolicyCatalogV1Schema,
  createDeploymentPolicyCatalogReaderV1,
  PersistedDeploymentRetrievalDatasetSchema,
} from "../../packages/adapters/dist/deployment/index.js";
import {
  HybridRetrievalAcceptanceReportV1Schema,
  normalizeRetrievalMembersV2,
  retrievalGenerationRefForV2,
  retrievalSharedCollectionNameFor,
  authorizationScopeDigest,
  retrievalMemberText,
  reconcileDualIndexManifest,
} from "../../packages/core/dist/retrieval/index.js";
import {
  PostgresRetrievalAdapter,
  QdrantRetrievalProjection,
} from "../../packages/adapters/dist/retrieval/index.js";
import { createDeploymentBuildQualityGateV1 } from "./composition/quality-gate.mjs";
import { createDeploymentMeasureReleaseReaderV1 } from "./composition/assessment.mjs";
import {
  createPostgresEngineeringContextSourceRegistry,
  createPostgresExternalRiskInputFactsReader,
} from "../../packages/adapters/dist/engineering-data/context-source/index.js";
import { createPostgresStandardizedRiskInputFactsReader } from "../../packages/adapters/dist/identification/read/index.js";
import {
  createPostgresMonitoringStore,
  MonitoringWorkspaceServiceV1,
} from "../../packages/adapters/dist/engineering-data/monitoring/index.js";
import { createPostgresRunEventReaderV1 } from "../../packages/adapters/dist/workflow/index.js";
import {
  createStructuredDocumentConversionAdapter,
  createMineruDocumentParser,
} from "../../packages/adapters/dist/engineering-data/document-conversion/index.js";

const sameRef = (left, right) =>
  left?.entityId === right?.entityId && left?.versionId === right?.versionId;
const requireSameRef = (left, right) => {
  if (!sameRef(left, right)) throw new TypeError("DEPLOYMENT_POLICY_MEMBER_MISMATCH");
};

/** 只解析批准目录和精确工程绑定，全部核验后才能交给业务组合。 */
export const resolveDeploymentPoliciesV1 = ({ config: input, catalog: rawCatalog }) => {
  const config = DeploymentConfigV1Schema.parse(input);
  const catalog = DeploymentPolicyCatalogV1Schema.parse(rawCatalog);
  if (
    !sameRef(config.policyCatalog.catalogRef, catalog.catalogRef) ||
    config.purpose !== catalog.purpose
  ) {
    throw new TypeError("DEPLOYMENT_POLICY_CATALOG_IDENTITY_MISMATCH");
  }
  const reader = createDeploymentPolicyCatalogReaderV1(catalog);
  let publicRetrieval;
  if (config.publicRetrieval) {
    const policy = reader.resolve({
      projectId: "riskflow-system",
      policyType: "hybrid-retrieval",
      policyRef: config.publicRetrieval.policyRef,
    });
    const acceptance = reader.resolve({
      projectId: "riskflow-system",
      policyType: "retrieval-acceptance",
      policyRef: policy.acceptancePolicyRef,
    });
    const deployment = config.models.find(({ config: model }) =>
      sameRef(model.deploymentRef, policy.modelDeploymentRef),
    );
    if (
      !deployment?.config.capabilities.includes("embed") ||
      deployment.config.embeddingDimensions !== policy.dense.dimensions
    )
      throw new TypeError("DEPLOYMENT_POLICY_MODEL_MISMATCH");
    publicRetrieval = Object.freeze({
      policy,
      acceptance,
      budgetPolicyRef: config.publicRetrieval.budgetPolicyRef,
    });
  }
  const projects = new Map();
  for (const binding of config.projectBindings) {
    requireSameRef(binding.policyCatalogRef, catalog.catalogRef);
    const policies = Object.fromEntries(
      Object.entries(binding.policyRefs).map(([policyType, policyRef]) => [
        policyType,
        reader.resolve({
          projectId: binding.projectId,
          policyType,
          policyRef,
        }),
      ]),
    );
    const graph = policies["identification-graph"];
    const bundle = policies["risk-candidate"];
    requireSameRef(graph.retrievalPolicyRef, binding.policyRefs["hybrid-retrieval"]);
    requireSameRef(graph.retrievalReviewAgentPolicyRef, binding.policyRefs["retrieval-review"]);
    requireSameRef(graph.retryPolicyRef, binding.policyRefs.retry);
    if (!isDeepStrictEqual(graph.retryPolicy, policies.retry))
      throw new TypeError("DEPLOYMENT_POLICY_MEMBER_MISMATCH");
    requireSameRef(
      policies["hybrid-retrieval"].acceptancePolicyRef,
      binding.policyRefs["retrieval-acceptance"],
    );
    for (const [field, expected] of [
      [graph.repairPolicyRef, bundle.validation.policyRef],
      [graph.confidencePolicyRef, bundle.confidence.policyRef],
      [graph.forcedReviewPolicyRef, bundle.forcedReview.policyRef],
      [graph.mergePolicyRef, bundle.merge.policyRef],
      [graph.ruleValidationPolicyRef, bundle.validation.ruleValidationPolicyRef],
    ])
      requireSameRef(field, expected);
    if (
      !isDeepStrictEqual(
        graph.simulationConstraintPolicyRef,
        bundle.validation.simulationConstraint?.policyRef,
      )
    ) {
      throw new TypeError("DEPLOYMENT_POLICY_MEMBER_MISMATCH");
    }
    const assessment = policies["assessment-runtime"];
    const requireModel = (ref, capability, dimensions) => {
      const matches = config.models.filter(({ config: deployment }) =>
        sameRef(deployment.deploymentRef, ref),
      );
      if (
        matches.length !== 1 ||
        !matches[0].config.capabilities.includes(capability) ||
        (dimensions !== undefined && matches[0].config.embeddingDimensions !== dimensions)
      ) {
        throw new TypeError("DEPLOYMENT_POLICY_MODEL_MISMATCH");
      }
    };
    requireModel(graph.modelDeploymentRef, "completeStructured");
    requireModel(assessment.modelDeploymentRef, "completeStructured");
    requireModel(
      policies["hybrid-retrieval"].modelDeploymentRef,
      "embed",
      policies["hybrid-retrieval"].dense.dimensions,
    );
    requireModel(bundle.merge.embeddingDeploymentRef, "embed");
    for (const agent of [
      policies.cleaning.agent,
      policies["knowledge-validation"].agent,
      policies["retrieval-review"],
      policies["response-agent"]?.budgetPolicy,
      policies.calibration?.budgetPolicy,
      policies["assessment-scoring"]?.budgetPolicy,
      policies["project-rule-compilation"]?.budgetPolicy,
      policies["rule-fact-extraction"]?.budgetPolicy,
    ]) {
      if (agent !== undefined) requireModel(agent.modelDeploymentRef, "completeStructured");
    }
    projects.set(binding.projectId, Object.freeze({ binding, policies: Object.freeze(policies) }));
  }
  const sharedKinds = [
    "cleaning",
    "knowledge-validation",
    "retrieval-review",
    "response-agent",
    "calibration",
    "assessment-scoring",
    "project-rule-compilation",
    "rule-fact-extraction",
  ];
  for (const binding of config.governancePreparationBindings) {
    requireSameRef(binding.policyCatalogRef, catalog.catalogRef);
    const policies = Object.fromEntries(
      Object.entries(binding.policyRefs).map(([policyType, policyRef]) => [
        policyType,
        reader.resolve({ projectId: binding.projectId, policyType, policyRef }),
      ]),
    );
    if (binding.enableSourcePreparation) {
      const ref = policies.cleaning.agent.modelDeploymentRef;
      const model = config.models.find(({ config: model }) => sameRef(model.deploymentRef, ref));
      if (!model?.config.capabilities.includes("completeStructured"))
        throw new TypeError("DEPLOYMENT_POLICY_MODEL_MISMATCH");
    }
    projects.set(binding.projectId, Object.freeze({ binding, policies: Object.freeze(policies) }));
  }
  for (const policyType of sharedKinds) {
    const bodies = [...projects.values()].map(({ policies }) => {
      if (policies[policyType] === undefined) return undefined;
      const definitionPolicy = { ...policies[policyType] };
      delete definitionPolicy.projectId;
      return definitionPolicy;
    });
    const available = bodies.filter((body) => body !== undefined);
    if (available.some((body) => !isDeepStrictEqual(body, available[0]))) {
      throw new TypeError("DEPLOYMENT_SHARED_AGENT_POLICY_MISMATCH");
    }
  }
  return {
    reader,
    publicRetrieval,
    downstreamAuthorization: Object.freeze({
      policyRef: Object.freeze(catalog.downstreamAuthorization.policyRef),
      bindings: Object.freeze(
        catalog.downstreamAuthorization.bindings.map((binding) =>
          Object.freeze({
            rootBranch: binding.rootBranch,
            downstreamBranches: Object.freeze(binding.downstreamBranches),
          }),
        ),
      ),
    }),
    resolveProject(projectId) {
      const result = projects.get(projectId);
      if (!result) throw new TypeError("DEPLOYMENT_PROJECT_BINDING_MISSING");
      return result;
    },
  };
};

export const loadDeploymentPoliciesV1 = async (config) => {
  const bytes = await readControlledFileV1(
    config.localRoots.dataRoot,
    config.policyCatalog.filePath,
    1_048_576,
    "DEPLOYMENT_POLICY_CATALOG_FILE_INVALID",
  );
  return resolveDeploymentPoliciesV1({
    config,
    catalog: JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)),
  });
};

const assertControlledPathV1 = async (root, path) => {
  const inside = relative(resolve(root), resolve(path));
  if (inside === "" || inside === ".." || inside.startsWith(`..${sep}`))
    throw new TypeError("DEPLOYMENT_CONTROLLED_PATH_INVALID");
  for (let current = resolve(path); ; current = dirname(current)) {
    const stat = await lstat(current);
    if (stat.isSymbolicLink()) throw new TypeError("DEPLOYMENT_CONTROLLED_PATH_SYMLINK");
    if (current === dirname(current)) break;
  }
  if ((await realpath(path)) !== resolve(path))
    throw new TypeError("DEPLOYMENT_CONTROLLED_PATH_SYMLINK");
};

const readControlledFileV1 = async (root, path, maxBytes, errorCode) => {
  await assertControlledPathV1(root, path);
  if (!(await lstat(path)).isFile()) throw new TypeError(errorCode);
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > maxBytes) throw new TypeError(errorCode);
    const chunks = [];
    let total = 0;
    for await (const chunk of file.createReadStream({ autoClose: false })) {
      total += chunk.byteLength;
      if (total > maxBytes) throw new TypeError(errorCode);
      chunks.push(chunk);
    }
    return Buffer.concat(chunks, total);
  } finally {
    await file.close();
  }
};

/** 只加载批准的精确数据集；正文和评分标注不进入模型宿主配置。 */
export const loadDeploymentRetrievalDatasetsV1 = async (input, policies) => {
  const config = DeploymentConfigV1Schema.parse(input);
  const datasets = [];
  for (const binding of config.retrievalQuality.datasets) {
    const bytes = await readControlledFileV1(
      config.localRoots.dataRoot,
      binding.filePath,
      64 * 1024 * 1024,
      "DEPLOYMENT_RETRIEVAL_DATASET_FILE_INVALID",
    );
    const dataset = PersistedDeploymentRetrievalDatasetSchema.parse(
      JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)),
    );
    if (
      (dataset.schemaVersion === "1"
        ? dataset.projectId
        : dataset.ownerScope.kind === "system"
          ? "riskflow-system"
          : dataset.ownerScope.projectId) !== binding.projectId ||
      !sameRef(dataset.datasetRef, binding.datasetRef) ||
      (config.purpose === "production" && dataset.syntheticSample)
    ) {
      throw new TypeError("DEPLOYMENT_RETRIEVAL_DATASET_IDENTITY_INVALID");
    }
    datasets.push(dataset);
  }
  for (const binding of config.projectBindings) {
    const policy = policies.resolveProject(binding.projectId).policies["retrieval-acceptance"];
    if (
      !datasets.some(
        (dataset) =>
          (dataset.schemaVersion === "1"
            ? dataset.projectId
            : dataset.ownerScope.kind === "system"
              ? "riskflow-system"
              : dataset.ownerScope.projectId) === binding.projectId &&
          sameRef(dataset.datasetRef, policy.datasetRef),
      )
    )
      throw new TypeError("DEPLOYMENT_RETRIEVAL_DATASET_BINDING_MISSING");
  }
  if (
    policies.publicRetrieval &&
    !datasets.some(
      (dataset) =>
        dataset.schemaVersion === "2" &&
        dataset.ownerScope.kind === "system" &&
        sameRef(dataset.datasetRef, policies.publicRetrieval.acceptance.datasetRef),
    )
  )
    throw new TypeError("DEPLOYMENT_RETRIEVAL_DATASET_BINDING_MISSING");
  return datasets;
};

/** 报告保存成功才可返回门禁结果；正文只使用原报告 Schema。 */
export const createDeploymentRetrievalReportWriterV1 =
  (config) => async (input, qualityContext) => {
    const report = HybridRetrievalAcceptanceReportV1Schema.parse(input);
    const directory = join(config.localRoots.logRoot, "retrieval-quality");
    await assertControlledPathV1(dirname(config.localRoots.logRoot), config.localRoots.logRoot);
    try {
      await mkdir(directory, { mode: 0o700 });
      const root = await open(
        config.localRoots.logRoot,
        constants.O_RDONLY | constants.O_DIRECTORY,
      );
      try {
        await root.sync();
      } finally {
        await root.close();
      }
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
    await assertControlledPathV1(config.localRoots.logRoot, directory);
    const id = randomUUID();
    const temporary = join(directory, `.${id}.tmp`);
    const target = join(directory, `${id}.json`);
    try {
      const file = await open(temporary, "wx", 0o600);
      try {
        await file.writeFile(
          `${JSON.stringify({
            schemaVersion: 1,
            instanceId: config.instanceId,
            releaseId: config.releaseId,
            configRef: config.configRef,
            report,
            ...(qualityContext ? { qualityContext } : {}),
          })}\n`,
          "utf8",
        );
        await file.sync();
      } finally {
        await file.close();
      }
      await rename(temporary, target);
      const parent = await open(directory, constants.O_RDONLY | constants.O_DIRECTORY);
      try {
        await parent.sync();
      } finally {
        await parent.close();
      }
    } catch (error) {
      await unlink(temporary).catch(() => undefined);
      throw error;
    }
  };

export const createDeploymentRetrievalQualityGateV1 = ({
  foundation,
  policies,
  datasets,
  modelGateway,
  materials,
  readKnowledge,
}) => {
  const { config } = foundation;
  const budgetPolicyRef =
    config.projectBindings[0]?.retrievalBudgetPolicyRef ??
    policies.publicRetrieval?.budgetPolicyRef;
  if (
    config.projectBindings.some(
      (binding) => !sameRef(binding.retrievalBudgetPolicyRef, budgetPolicyRef),
    )
  )
    throw new TypeError("DEPLOYMENT_IDENTIFICATION_RETRIEVAL_BUDGET_POLICY_MISMATCH");
  const generationStore = new PostgresRetrievalAdapter({
    db: foundation.runtime.db,
    transactionUnit: foundation.transactionUnit,
  });
  const projection = new QdrantRetrievalProjection(config.qdrant);
  const shared = materials
    ? {
        budgetPolicyRef: policies.publicRetrieval?.budgetPolicyRef,
        async readBenchmark({ dataset, policy, input, transactionContext, signal }) {
          signal?.throwIfAborted();
          const current = await generationStore.readExactGeneration(
            input.generationRef,
            transactionContext,
          );
          if (!current || current.schemaVersion !== "2")
            throw new TypeError("DEPLOYMENT_BENCHMARK_INPUT_MISSING");
          const materialRoot = await foundation.access.readMaterialAccessDecision(
            current.authorizationContextRef,
          );
          const actorId = current.createdBy;
          const corpora = [],
            materialAccessDecisions = [],
            parentArtifactRefs = [];
          let authorization =
            dataset.ownerScope.kind === "project"
              ? (
                  await foundation.access.authorizeBusinessAction({
                    actorId,
                    projectId: dataset.ownerScope.projectId,
                    actions: ["start-identification"],
                    branch: "knowledge-modeling.hybrid-evidence",
                    invocationId: `benchmark:${input.generationRef.reference.versionId}:${dataset.ownerScope.projectId}`,
                    requestedSpatialScopeRefs: [],
                    requestedSourceVersionRefs: [],
                  })
                ).context
              : undefined;
          for (const source of dataset.sources) {
            signal?.throwIfAborted();
            let members;
            let sourceAuthorization;
            if (source.kind === "published-material") {
              const read = await materials.retrievalSource.readExact({
                publicationRef: source.publicationRef,
                principal: { actorId },
                invocationId: `benchmark:${input.generationRef.reference.versionId}:${source.materialId}`,
                policy,
              });
              if (!isDeepStrictEqual(read.source, source))
                throw new TypeError("DEPLOYMENT_BENCHMARK_SOURCE_DRIFT");
              authorization ??= read.authorization;
              sourceAuthorization = read.authorization;
              materialAccessDecisions.push(...read.materialAccessDecisions);
              parentArtifactRefs.push(...read.parentArtifactRefs);
              members = read.members;
            } else {
              if (source.ownerScope.kind !== "project")
                throw new TypeError("DEPLOYMENT_BENCHMARK_KNOWLEDGE_OWNER");
              sourceAuthorization = authorization;
              members = await readKnowledge({ source, authorization: sourceAuthorization });
            }
            corpora.push({ source, members, authorization: sourceAuthorization });
          }
          const uniqueArtifactRefs = [
            ...new Map(
              parentArtifactRefs.map((ref) => [
                `${ref.kind}/${ref.reference.entityId}/${ref.reference.versionId}`,
                ref,
              ]),
            ).entries(),
          ]
            .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
            .map(([, ref]) => ref);
          if (materialRoot && dataset.ownerScope.kind === "project")
            throw new TypeError("DEPLOYMENT_BENCHMARK_OWNER_MISMATCH");
          if (dataset.ownerScope.kind === "system") {
            if (dataset.sources.some((source) => source.kind !== "published-material"))
              throw new TypeError("DEPLOYMENT_BENCHMARK_OWNER_MISMATCH");
            const aggregate = await foundation.access.authorizeMaterialBusinessAction({
              principal: { actorId },
              ownerScope: { kind: "system" },
              action: "read-source-content-and-originals",
              materialIds: [...new Set(dataset.sources.map((source) => source.materialId))],
              requestedArtifactRefs: uniqueArtifactRefs,
              invocationId: `benchmark-scope:${input.generationRef.reference.versionId}`,
            });
            authorization = aggregate.context;
            materialAccessDecisions.splice(0, materialAccessDecisions.length, aggregate);
          }
          if (!authorization) throw new TypeError("DEPLOYMENT_BENCHMARK_AUTHORIZATION_MISSING");
          const manifests = [],
            generationRefs = [];
          let memberCount = 0;
          for (const corpus of corpora) {
            signal?.throwIfAborted();
            const identity = {
              source: corpus.source,
              policyRef: policy.policyRef,
              modelDeploymentRef: policy.modelDeploymentRef,
              projectionCompatibilityRef: policy.projectionCompatibilityRef,
            };
            const registered = await generationStore.readExactGeneration(
              retrievalGenerationRefForV2(identity),
              transactionContext,
            );
            const normalized = normalizeRetrievalMembersV2({
              identity,
              policy,
              authorizationScopeDigest:
                registered?.authorizationScopeDigest ??
                authorizationScopeDigest(corpus.authorization),
              members: corpus.members,
            });
            if (normalized.kind !== "succeeded")
              throw new TypeError("DEPLOYMENT_BENCHMARK_SOURCE_INVALID");
            if (
              registered &&
              (registered.schemaVersion !== "2" ||
                registered.manifestSha256 !== normalized.manifest.membersSha256 ||
                registered.expectedMemberCount !== normalized.manifest.members.length)
            )
              throw new TypeError("DEPLOYMENT_BENCHMARK_REGISTERED_SOURCE_DRIFT");
            memberCount += normalized.manifest.members.length;
            if (memberCount > policy.memberLimit)
              throw new RangeError("DEPLOYMENT_BENCHMARK_MEMBER_LIMIT");
            const collectionName = retrievalSharedCollectionNameFor(policy);
            const generationRef = normalized.manifest.generationRef;
            const inspect = () =>
              projection.inspectSharedGeneration({
                collectionName,
                generationRef,
                pageSize: Math.min(policy.memberLimit, 256),
                maxPoints: policy.memberLimit,
              });
            let observed = await inspect();
            if (
              !reconcileDualIndexManifest({
                projectId: authorization.projectId,
                expected: normalized.manifest,
                observed,
              }).consistent
            ) {
              const denseVectors = [];
              for (
                let offset = 0;
                offset < normalized.points.length;
                offset += policy.memberBatchLimit
              ) {
                signal?.throwIfAborted();
                const batch = normalized.points.slice(offset, offset + policy.memberBatchLimit);
                const issuedAt = new Date();
                const requiredAction = authorization.grantedActions.includes("start-identification")
                  ? "start-identification"
                  : "read-source-content-and-originals";
                const result = await modelGateway.embed(
                  EmbeddingRequestV1Schema.parse({
                    schemaVersion: "1",
                    invocationId: `benchmark-embed:${randomUUID()}`,
                    idempotencyKey: `benchmark-embed:${randomUUID()}`,
                    projectId: authorization.projectId,
                    actorId: authorization.actorId,
                    authorization,
                    requiredAction,
                    issuedAt: issuedAt.toISOString(),
                    deadlineAt: new Date(
                      issuedAt.getTime() + policy.embeddingTimeoutMs,
                    ).toISOString(),
                    modelDeploymentRef: policy.modelDeploymentRef,
                    budgetPolicyRef:
                      dataset.ownerScope.kind === "system"
                        ? policies.publicRetrieval.budgetPolicyRef
                        : budgetPolicyRef,
                    parentArtifactRefs: [],
                    evidenceReferences: [],
                    ...(materialAccessDecisions.length ? { materialAccessDecisions } : {}),
                    texts: batch.map((point) => point.text),
                    maxInputBytes: policy.memberByteLimit,
                    maxBatchItems: policy.memberBatchLimit,
                  }),
                  AbortSignal.any([
                    AbortSignal.timeout(policy.embeddingTimeoutMs),
                    ...(signal ? [signal] : []),
                  ]),
                );
                if (
                  result.dimensions !== policy.dense.dimensions ||
                  result.vectors.length !== batch.length ||
                  !sameRef(result.modelDeploymentRef, policy.modelDeploymentRef)
                )
                  throw new TypeError("DEPLOYMENT_BENCHMARK_EMBEDDING_MISMATCH");
                batch.forEach((point, index) =>
                  denseVectors.push({ pointId: point.pointId, vector: result.vectors[index] }),
                );
              }
              signal?.throwIfAborted();
              await projection.ensureCollection({ collectionName, policy });
              await projection.upsertMembers({
                collectionName,
                policy,
                manifest: normalized.manifest,
                texts: normalized.points,
                denseVectors,
              });
              observed = await inspect();
            }
            if (
              !reconcileDualIndexManifest({
                projectId: authorization.projectId,
                expected: normalized.manifest,
                observed,
              }).consistent
            )
              throw new TypeError("DEPLOYMENT_BENCHMARK_INDEX_MISMATCH");
            manifests.push(normalized.manifest);
            generationRefs.push(generationRef);
          }
          return {
            generationRefs,
            manifests,
            authorization,
            materialAccessDecisions,
            parentArtifactRefs: uniqueArtifactRefs,
          };
        },
      }
    : undefined;
  return createDeploymentBuildQualityGateV1({
    datasets,
    acceptancePolicies: [
      ...config.projectBindings.map(({ projectId }) => ({
        projectId,
        policy: policies.resolveProject(projectId).policies["retrieval-acceptance"],
      })),
      ...(policies.publicRetrieval
        ? [{ projectId: "riskflow-system", policy: policies.publicRetrieval.acceptance }]
        : []),
    ],
    generationStore,
    ...(shared ? { shared } : {}),
    projection,
    modelGateway,
    access: foundation.access,
    budgetPolicyRef,
    timeoutMs: config.retrievalQuality.timeoutMs,
    containerRuntime: config.retrievalQuality.containerRuntime,
    onReport: createDeploymentRetrievalReportWriterV1(config),
  });
};

export const createDeploymentScoringConflictReviewV1 = ({ authorizeDownstream, review }) => ({
  async readRuleConflictDecision(input) {
    const authorization = await authorizeDownstream({
      projectId: input.projectId,
      actorId: input.authorization.actorId,
      branch: "review-audit.trace",
      invocationId: input.invocationId,
      requestedAt: input.requestedAt,
    });
    if (
      authorization.projectId !== input.projectId ||
      authorization.actorId !== input.authorization.actorId
    ) {
      throw new TypeError("DEPLOYMENT_SCORING_REVIEW_AUTHORIZATION_MISMATCH");
    }
    return review.readRuleConflictDecision({ ...input, authorization });
  },
});

export const createDeploymentScoringGovernanceV1 = ({
  foundation,
  resolveDeploymentPolicies,
  authorizeDownstream,
  review,
  bindings = foundation.config.projectBindings,
}) => {
  const identification = new SingleBindingV1("C18/C19→C17");
  const compilation = new SingleBindingV1("C19→project-rule-compilation");
  const common = {
    db: foundation.runtime.db,
    transactionUnit: foundation.transactionUnit,
    artifactStore: foundation.artifactStore,
  };
  const governedReleases = {
    async resolveGovernedReleases(input) {
      const authorization = await authorizeDownstream({
        projectId: input.projectId,
        actorId: input.authorization.actorId,
        branch: "knowledge-modeling.assessment-basis",
        invocationId: governedReleaseResolutionInvocationId(input),
      });
      return identification.useMethod("resolveGovernedReleases", { ...input, authorization });
    },
  };
  const configuration = createPostgresAssessmentConfigurationAdapter({
    ...common,
    governedReleases,
  });
  const adapters = new Map();
  for (const binding of bindings) {
    if (adapters.has(binding.projectId))
      throw new TypeError("DEPLOYMENT_SCORING_PROJECT_DUPLICATE");
    const policy = resolveDeploymentPolicies.resolveProject(binding.projectId).policies[
      "scoring-rules"
    ];
    const conflictReview = createDeploymentScoringConflictReviewV1({
      authorizeDownstream,
      review,
    });
    const adapter = createPostgresScoringRulesAdapter({
      ...common,
      access: foundation.access,
      artifactReferenceGuard: foundation.referenceGuard,
      policy,
      configuration,
      governedReleases,
      taskStore: { getTask: (...args) => identification.useMethod("getTask", ...args) },
      dataCleaning: {
        readBoundResult: (...args) => identification.useMethod("readBoundResult", ...args),
        loadFrozenInput: (...args) => identification.useMethod("loadFrozenInput", ...args),
      },
      preparationSnapshot: foundation.contextSource,
      authorizeConfigurationRead: (request) =>
        foundation.authorizationScope.authorizeCurrent(request),
      conflictDecisions: conflictReview,
      compilationRevisions: {
        assertScoringCandidate: (...args) =>
          compilation.useMethod("assertScoringCandidate", ...args),
      },
      startAgentTask: async () => {
        throw new TypeError("DEPLOYMENT_SCORING_AGENT_AUTHORING_UNAVAILABLE");
      },
      submitRevision: {
        submitRevision: async (input) => {
          if (input.definitionType !== "applicable-rule-set" || input.authorization === undefined)
            throw new TypeError("DEPLOYMENT_SCORING_AGENT_AUTHORING_UNAVAILABLE");
          const authorization = await foundation.authorizationScope.authorizeCurrent({
            projectId: input.projectId,
            actorId: input.authorization.actorId,
            branch: "knowledge-modeling.submit-revision",
            invocationId: input.commandId,
            requestedAt: input.issuedAt,
          });
          const result = await identification.useMethod("govern", {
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
              ...(input.baseReleaseRef === undefined
                ? {}
                : { baseReleaseRef: input.baseReleaseRef }),
              evidenceReferences: input.evidenceReferences ?? [],
            },
          });
          if (result.kind !== "succeeded") return result;
          if (result.result.kind !== "revision")
            throw new TypeError("DEPLOYMENT_SCORING_REVISION_RESULT_INVALID");
          return { kind: "succeeded", revisionRef: result.result.knowledgeRevisionRef };
        },
      },
      derivedPublisher: {
        publishDerivedRelease: (input) => identification.useMethod("publishDerivedRelease", input),
      },
    });
    adapters.set(binding.projectId, adapter);
  }
  const adapterFor = (projectId) => {
    const adapter = adapters.get(projectId);
    if (adapter === undefined) throw new TypeError("DEPLOYMENT_SCORING_PROJECT_BINDING_MISSING");
    return adapter;
  };
  const policy = {
    prepareRevision: (command) => adapterFor(command.projectId).prepareRevision(command),
    appendPreparedRevision: (context, input) =>
      adapterFor(input.projectId).appendPreparedRevision(context, input),
    assertRevisionMetadata: (input) => adapterFor(input.projectId).assertRevisionMetadata(input),
    appendRelease: (context, input) =>
      adapterFor(input.command.projectId).appendRelease(context, input),
  };
  const basis = {
    resolve: (input) => adapterFor(input.projectId).resolve(input),
    readAssessmentBasisReleaseSet: (input) =>
      adapterFor(input.authorization.projectId).readAssessmentBasisReleaseSet(input),
    readPublishedConfigurationMember: (input) =>
      adapterFor(input.projectId).readPublishedConfigurationMember(input),
  };
  return {
    configuration,
    policy,
    basis,
    readScoringMember: (input) => adapterFor(input.projectId).readScoringMember(input),
    readScoringBaseline: (input) => adapterFor(input.projectId).readScoringBaseline(input),
    bindCompilation: (store) => compilation.bind(store),
    assembly: { assemble: (command) => adapterFor(command.projectId).assemble(command) },
    measureReleaseReader: createDeploymentMeasureReleaseReaderV1({ basis, authorizeDownstream }),
    bind(composition) {
      const knowledge = composition.compositions.knowledge;
      const cleaning = composition.compositions.cleaning;
      identification.bind({
        resolveGovernedReleases: knowledge.governedReleases.resolveGovernedReleases,
        getTask: cleaning.agentTaskAdapter.getTask.bind(cleaning.agentTaskAdapter),
        readBoundResult: cleaning.store.readBoundResult.bind(cleaning.store),
        loadFrozenInput: cleaning.store.loadFrozenInput.bind(cleaning.store),
        govern: knowledge.adapter.govern.bind(knowledge.adapter),
        publishDerivedRelease: knowledge.governedReleases.publishDerivedRelease.bind(
          knowledge.governedReleases,
        ),
      });
    },
    assertReady() {
      if (!identification.isBound) throw new TypeError("DEPLOYMENT_SCORING_NOT_BOUND");
    },
  };
};

/** 运行主体来自登记事实，实际领域动作由 C06 检查当前权限。 */
export const createDeploymentRuntimeAuthorizationV1 = ({ access, authorizationScope }) => ({
  async verifyCurrent(input) {
    const parsed = AuthorizationContextSchema.safeParse(input.authorization);
    if (!parsed.success) return undefined;
    const authorization = parsed.data;
    if (
      (input.projectId !== undefined && input.projectId !== authorization.projectId) ||
      (input.actorId !== undefined && input.actorId !== authorization.actorId)
    )
      return undefined;
    const source = await access.readDeploymentAuthorizationSource({
      authorizationContextRef: authorization.authorizationContextRef,
      projectId: authorization.projectId,
      actorId: authorization.actorId,
    });
    if (source === undefined) return undefined;
    const requestedSpatialScopeRefs =
      input.requestedSpatialScopeRefs ?? authorization.spatialScopeRefs;
    const requestedSourceVersionRefs = input.requestedSourceVersionRefs ?? source.sourceVersionRefs;
    try {
      const original = await access.verify({
        authorizationContextRef: authorization.authorizationContextRef,
        projectId: authorization.projectId,
        invocationId: source.invocationId,
        branch: source.branch,
        requestedSpatialScopeRefs,
        requestedSourceVersionRefs,
      });
      if (source.branch === input.branch) return original.context;
      return await authorizationScope.authorizeDownstream({
        projectId: authorization.projectId,
        actorId: authorization.actorId,
        invocationId: input.invocationId,
        branch: input.branch,
        requestedSpatialScopeRefs,
        requestedSourceVersionRefs,
      });
    } catch (error) {
      if (
        error instanceof DeploymentAuthorizationError ||
        (error instanceof AccessServiceError &&
          [
            "AUTHENTICATION_REJECTED",
            "PASSWORD_CHANGE_REQUIRED",
            "SESSION_EXPIRED",
            "SESSION_REVOKED",
            "AUTHORIZATION_DENIED",
            "STALE_ACCESS_VERSION",
          ].includes(error.details.code))
      )
        return undefined;
      throw error;
    }
  },
});

/** 检查点只核对运行、线程和当前部署的图版本。 */
export const createDeploymentCheckpointValidatorV1 =
  ({ policies }) =>
  async (validation) => {
    const runtime = CheckpointRuntimeContextV1Schema.safeParse(validation?.runtimeContext);
    if (!runtime.success) return false;
    const schemas = [
      ["identification", IdentificationGraphStateV1Schema],
      ["assessment", AssessmentGraphStateV1Schema],
      ["riskFlow", RiskFlowGraphStateV1Schema],
      ["projectRuleCompilation", ProjectRuleCompilationGraphStateV1Schema],
    ];
    const graph = schemas
      .map(([kind, schema]) => ({ kind, state: schema.safeParse(validation.state) }))
      .find(({ state }) => state.success);
    if (graph === undefined) return false;
    const state = graph.state.data;
    const binding = policies.resolveProject(runtime.data.projectId).binding;
    return (
      state.threadId === runtime.data.threadId &&
      isDeepStrictEqual(state.runRef, runtime.data.runRef) &&
      sameRef(
        state.graphVersion,
        graph.kind === "projectRuleCompilation"
          ? policies.resolveProject(runtime.data.projectId).policies["project-rule-compilation"]
              ?.graphVersion
          : binding.graphVersions[graph.kind],
      )
    );
  };

/** 调用者必须持有分支声明的全部动作；未知分支按未授权收口。 */
const holdsBranchActions = (authorization, branch) => {
  const actions = requiredActionsForBranchV1(branch);
  return (
    actions !== undefined &&
    actions.every((action) => authorization.grantedActions.includes(action))
  );
};

/** 各识别接缝复用业务动作入口。 */
export const createDeploymentIdentificationAuthorizationV1 = ({ access, authorizationScope }) => {
  const runtime = createDeploymentRuntimeAuthorizationV1({ access, authorizationScope });
  const verifySource = async (input) => {
    const source = await access.readDeploymentAuthorizationSource({
      authorizationContextRef: input.authorization.authorizationContextRef,
      projectId: input.projectId,
      actorId: input.actorId,
    });
    if (source === undefined) throw new TypeError("DEPLOYMENT_IDENTIFICATION_SOURCE_INVALID");
    return source;
  };
  const verifyIssuedContext = async (input) => {
    try {
      const source = await verifySource({
        ...input,
        projectId: input.authorization.projectId,
        actorId: input.authorization.actorId,
      });
      const decision = await access.verify({
        authorizationContextRef: source.context.authorizationContextRef,
        projectId: source.context.projectId,
        invocationId: input.invocationId,
        branch: input.branch,
        requestedSpatialScopeRefs:
          input.requestedSpatialScopeRefs ?? source.context.spatialScopeRefs,
        requestedSourceVersionRefs: input.requestedSourceVersionRefs ?? source.sourceVersionRefs,
      });
      return decision.redacted ? undefined : decision.context;
    } catch (error) {
      if (
        error instanceof DeploymentAuthorizationError ||
        (error instanceof AccessServiceError &&
          !["ACCESS_TRANSIENT_FAILURE", "ACCESS_TERMINAL_FAILURE"].includes(error.details.code)) ||
        [
          "DEPLOYMENT_IDENTIFICATION_SOURCE_INVALID",
          "DEPLOYMENT_IDENTIFICATION_SOURCE_DENIED",
        ].includes(error?.message)
      )
        return undefined;
      throw error;
    }
  };
  return Object.freeze({
    resolveCleaningStartAuthorizationInvocation: (request) =>
      authorizationScope.resolveInvocationSource({
        projectId: request.command.projectId,
        actorId: request.command.actorId,
        invocationId: request.command.commandId,
        branch: "agent-task.start-task",
        requestedSpatialScopeRefs: request.requestedSpatialScopeRefs,
        requestedSourceVersionRefs: request.requestedSourceVersionRefs,
      }),
    resolveKnowledgeAuthorizationSource: (request) =>
      authorizationScope.resolveKnowledgeInvocationSource(request),
    authorizeHybridRetrievalProjection: (request) =>
      authorizationScope.authorizeCurrent({
        projectId: request.projectId,
        invocationId: request.eventId,
        branch: "knowledge-modeling.hybrid-evidence",
      }),
    authorizeIdentificationReleaseRead: (request) =>
      authorizationScope.authorizeCurrent({
        projectId: request.projectId,
        actorId: request.actorId,
        invocationId: request.invocationId,
        branch: "knowledge-modeling.identification-basis",
      }),
    identificationContext: {
      async issueReadContext(request) {
        const source = await verifySource(request);
        if (holdsBranchActions(source.context, request.branch)) return source.context;
        return authorizationScope.authorizeCurrent({
          ...request,
          requestedSpatialScopeRefs: source.context.spatialScopeRefs,
          requestedSourceVersionRefs: source.sourceVersionRefs,
        });
      },
      verifyCurrent: verifyIssuedContext,
    },
    riskCandidateFinalization: {
      issueBranchContext: (request) => authorizationScope.authorizeDownstream(request),
      verifyCurrent: async (input) =>
        (await verifyIssuedContext(input)) ?? runtime.verifyCurrent(input),
    },
    identificationGraph: {
      request: access,
      runtime: {
        async verifyCurrent(input) {
          const source = await access.readDeploymentAuthorizationSource({
            authorizationContextRef: input.authorization.authorizationContextRef,
            projectId: input.projectId,
            actorId: input.actorId,
          });
          if (source === undefined || !holdsBranchActions(source.context, input.branch))
            return undefined;
          return runtime.verifyCurrent(input);
        },
      },
      authorizeDownstream: (request) => authorizationScope.authorizeCurrent(request),
      async issueReadContext(request) {
        const source = await verifySource(request);
        const invocationId = request.invocationId;
        return {
          authorization: holdsBranchActions(source.context, request.branch)
            ? source.context
            : await authorizationScope.authorizeCurrent(request),
          invocationId,
        };
      },
      async resolveRecoveryAuthorization({ event }) {
        const authorization = await authorizationScope.authorizeCurrent({
          projectId: event.projectId,
          invocationId: event.eventId,
          branch: "risk-identification.plan",
        });
        return {
          authorization,
          issuedInvocationId: event.eventId,
          authorizationBranch: "risk-identification.plan",
        };
      },
    },
  });
};

export const createDeploymentAuthorizationScopeV1 = ({
  access,
  readPreparationCompletionOrigin,
}) => {
  const scope = new AsyncLocalStorage();
  const sourceOf = async (authorization) => {
    const parsed = AuthorizationContextSchema.parse(authorization);
    const source = await access.readDeploymentAuthorizationSource({
      authorizationContextRef: parsed.authorizationContextRef,
      projectId: parsed.projectId,
      actorId: parsed.actorId,
    });
    if (source === undefined) throw new TypeError("DEPLOYMENT_AUTHORIZATION_SOURCE_INVALID");
    return source;
  };
  const run = async ({ authorization, causalRunRef, causalCommandRef }, operation) => {
    const source = await sourceOf(authorization);
    if ((causalRunRef === undefined) === (causalCommandRef === undefined))
      throw new TypeError("DEPLOYMENT_AUTHORIZATION_CAUSE_INVALID");
    const cause =
      causalRunRef === undefined
        ? { causalCommandRef: CommandCausalRefV1Schema.parse(causalCommandRef) }
        : { causalRunRef: WorkflowRunRefV1Schema.parse(causalRunRef) };
    return scope.run({ source, ...cause }, operation);
  };
  const actionDecision = async (request, reuseSnapshot = false) => {
    const current = scope.getStore();
    const source = current?.source;
    if (
      source === undefined ||
      request.projectId !== source.context.projectId ||
      (request.actorId !== undefined && request.actorId !== source.context.actorId)
    )
      throw new TypeError("DEPLOYMENT_AUTHORIZATION_SCOPE_MISSING");
    const recordedSource =
      !reuseSnapshot ||
      isDeepStrictEqual(request.authorizationContextRef, source.context.authorizationContextRef)
        ? source
        : await access.readDeploymentAuthorizationSource({
            authorizationContextRef: request.authorizationContextRef,
            projectId: request.projectId,
            actorId: source.context.actorId,
          });
    if (recordedSource === undefined)
      throw new TypeError("DEPLOYMENT_AUTHORIZATION_SOURCE_INVALID");
    const spatialScopeRefs = request.requestedSpatialScopeRefs ?? request.spatialScopeRefs;
    const sourceVersionRefs = request.requestedSourceVersionRefs;
    const input = {
      actorId: source.context.actorId,
      projectId: source.context.projectId,
      branch: request.branch,
      actions:
        request.requiredActions ??
        (request.branch === undefined ? [] : [...requiredActionsForBranchV1(request.branch)]),
      invocationId: current.actionId ?? request.invocationId ?? randomUUID(),
      requestedSpatialScopeRefs:
        reuseSnapshot && spatialScopeRefs?.length === 0
          ? recordedSource.context.spatialScopeRefs
          : (spatialScopeRefs ?? recordedSource.context.spatialScopeRefs),
      requestedSourceVersionRefs:
        reuseSnapshot &&
        sourceVersionRefs?.length === 0 &&
        !request.requestedSourceAccessGrantRefs?.length
          ? (recordedSource.sourceVersionRefs ?? [])
          : (sourceVersionRefs ?? recordedSource.sourceVersionRefs ?? []),
      requestedSourceAccessGrantRefs: request.requestedSourceAccessGrantRefs,
      ...(current.execution === undefined ? {} : { taskRef: current.execution.taskRef }),
      ...(reuseSnapshot ? { authorizationContextRef: request.authorizationContextRef } : {}),
      ...((request.causalRunRef ?? current.causalRunRef) === undefined
        ? {}
        : { causalRunRef: request.causalRunRef ?? current.causalRunRef }),
    };
    const key = JSON.stringify([
      input.invocationId,
      input.branch,
      input.actions,
      input.requestedSpatialScopeRefs,
      input.requestedSourceVersionRefs,
      input.requestedSourceAccessGrantRefs,
      input.taskRef,
      input.authorizationContextRef,
    ]);
    current.decisions ??= new Map();
    let decision = current.decisions.get(key);
    if (decision === undefined) {
      decision = access.authorizeBusinessAction(input);
      current.decisions.set(key, decision);
      decision.catch(() => current.decisions.delete(key));
    }
    return decision;
  };
  const authorizeDownstream = async (request) => (await actionDecision(request)).context;
  return Object.freeze({
    run,
    setTaskAction(actionId) {
      const current = scope.getStore();
      if (current?.execution === undefined) throw new TypeError("DEPLOYMENT_TASK_SCOPE_MISSING");
      current.actionId = actionId;
      current.decisions = new Map();
    },
    runRequest: (operation) => scope.run({}, operation),
    authorizeDownstream,
    authorizeReadContext: authorizeDownstream,
    authorizeCurrent: authorizeDownstream,
    async resolveInvocationSource(request) {
      const current = scope.getStore();
      if (
        current?.source === undefined ||
        request.projectId !== current.source.context.projectId ||
        request.actorId !== current.source.context.actorId
      )
        throw new TypeError("DEPLOYMENT_AUTHORIZATION_SCOPE_MISSING");
      if (current.sessionToken !== undefined) {
        return { kind: "human-session", sessionToken: current.sessionToken };
      }
      const parentContext = await authorizeDownstream(request);
      return {
        kind: "system",
        systemActorId: parentContext.actorId,
        reasonCode: "deployment-downstream-action",
        parentContext,
        ...(current.causalRunRef === undefined
          ? { causalCommandRef: current.causalCommandRef }
          : { causalRunRef: current.causalRunRef }),
      };
    },
    async resolveKnowledgeInvocationSource(request) {
      const invocation = await this.resolveInvocationSource(request);
      const current = scope.getStore();
      return {
        ...invocation,
        declaredScope: {
          spatialScopeRefs: current.source.context.spatialScopeRefs,
          sourceVersionRefs: current.source.sourceVersionRefs,
        },
      };
    },
    async runTask(task, operation, execution) {
      const current = scope.getStore();
      if (current?.execution !== undefined) {
        if (!isDeepStrictEqual(current.execution.taskRef, task.envelope.agentTaskRef))
          throw new TypeError("DEPLOYMENT_TASK_SCOPE_MISMATCH");
        return operation();
      }
      if (execution === undefined) throw new TypeError("DEPLOYMENT_TASK_LEASE_REQUIRED");
      const source = await sourceOf(task.envelope.authorization);
      return scope.run(
        {
          source,
          causalRunRef: task.envelope.parentRunRef,
          execution: { taskRef: task.envelope.agentTaskRef, ...execution },
        },
        operation,
      );
    },
    async runEvent(rawEvent, operation, identificationStore) {
      const event = DomainEventV1Schema.parse(rawEvent);
      if (event.eventType === "materials.material-index-requested.v1") {
        const material = await access.readMaterialAccessDecision(event.authorizationContextRef);
        if (
          !material ||
          material.ownerScope.kind !== "system" ||
          material.context.projectId !== event.projectId ||
          !(await access.verifyMaterialAccessDecision(material, event.eventId))
        )
          throw new TypeError("DEPLOYMENT_EVENT_AUTHORIZATION_DENIED");
        return operation({
          source: { context: material.context },
          materialAccessDecision: material,
          independent: true,
        });
      }
      const source = await access.readDeploymentAuthorizationSource({
        authorizationContextRef: event.authorizationContextRef,
        projectId: event.projectId,
      });
      if (source === undefined)
        throw new TypeError("DEPLOYMENT_EVENT_AUTHORIZATION_SOURCE_MISSING");
      const decision = await access.verify({
        authorizationContextRef: source.context.authorizationContextRef,
        projectId: source.context.projectId,
        invocationId: source.invocationId,
        branch: source.branch,
        requestedSpatialScopeRefs: source.context.spatialScopeRefs,
        requestedSourceVersionRefs: source.sourceVersionRefs,
      });
      if (decision.redacted) throw new TypeError("DEPLOYMENT_EVENT_AUTHORIZATION_DENIED");
      let causalRunRef =
        source.causalRunRef ??
        (event.aggregateRef.kind === "workflow-run" ? event.aggregateRef : undefined) ??
        (event.eventType === "identification.risk-record-accepted.v1"
          ? event.payload.identificationRunRef
          : undefined) ??
        (event.eventType === "assessment.recorded.v1"
          ? event.payload.assessmentRunRef
          : undefined) ??
        (event.eventType === "approval.decided.v1" ? event.payload.resumeRunRef : undefined) ??
        (event.eventType === "approval.submitted.v1" ? event.payload.waitingRunRef : undefined);
      if (
        event.eventType === "engineering.inputs-ready.v1" &&
        event.payload.preparation.kind === "identification" &&
        source.branch === "engineering-data.complete-identification-preparation"
      ) {
        const origin = await readPreparationCompletionOrigin({
          projectId: event.projectId,
          actorId: source.context.actorId,
          requestId: event.producerCommandId,
          requestedAt: new Date().toISOString(),
          authorization: decision.context,
          preparationSnapshotRef: event.payload.preparation.identificationPreparationSnapshotRef,
        });
        const original = await sourceOf(origin.preparationAuthorization);
        causalRunRef = original.causalRunRef;
      }
      const independent =
        event.eventType === "engineering.inputs-ready.v1" && causalRunRef === undefined;
      const causalCommandRef =
        causalRunRef === undefined
          ? {
              kind: "command",
              commandId: event.producerCommandId,
              authorizationContextRef: source.context.authorizationContextRef,
            }
          : undefined;
      const current = { ...source, context: decision.context };
      const consume = () => operation({ source: { ...current, causalRunRef }, independent });
      return scope.run({ source: current, causalRunRef, causalCommandRef }, async () => {
        const accepted = event.eventType === "identification.risk-record-accepted.v1";
        const review =
          event.eventType === "approval.decided.v1" &&
          event.payload.approvalSubmissionRef.approvalPoint === "identification-acceptance";
        if (!accepted && !review) return consume();

        // 审批人可从工程范围办理。恢复时只从原运行取范围，权限仍按当前事件主体签发。
        const runRef = accepted ? event.payload.identificationRunRef : event.payload.resumeRunRef;
        if (!runRef) throw new TypeError("IDENTIFICATION_EVENT_RUN_MISSING");
        const request = {
          projectId: event.projectId,
          actorId: current.context.actorId,
          branch: "risk-identification.plan",
          invocationId: `${event.eventId}:scope`,
        };
        const read = {
          projectId: request.projectId,
          actorId: request.actorId,
          requestedAt: new Date().toISOString(),
          authorization: await authorizeDownstream(request),
        };
        const row = accepted
          ? await identificationStore.readRow({
              ...read,
              resultKind: "input-snapshot",
              resultId: event.payload.identificationInputSnapshotRef.reference.entityId,
              resultVersionId: event.payload.identificationInputSnapshotRef.reference.versionId,
            })
          : (
              await identificationStore.readLatestRunState({
                ...read,
                runId: runRef.reference.entityId,
              })
            )?.row;
        if (row?.runId !== runRef.reference.entityId)
          throw new TypeError("IDENTIFICATION_EVENT_RUN_MISMATCH");
        const original = await access.readDeploymentAuthorizationSource({
          projectId: request.projectId,
          authorizationContextRef: row.authorizationContextRef,
        });
        if (!original) throw new TypeError("IDENTIFICATION_EVENT_SCOPE_MISSING");
        const scoped = await actionDecision({
          ...request,
          invocationId: event.eventId,
          requestedSpatialScopeRefs: original.context.spatialScopeRefs,
          requestedSourceVersionRefs: original.sourceVersionRefs,
        });
        if (scoped.redacted) throw new TypeError("DEPLOYMENT_EVENT_AUTHORIZATION_DENIED");
        return run({ authorization: scoped.context, causalRunRef: runRef }, consume);
      });
    },
    access: Object.freeze({
      ...access,
      async verify(request) {
        const current = scope.getStore();
        if (current?.source === undefined) return access.verify(request);
        return actionDecision(request, true);
      },
      async verifyDeploymentContext(request) {
        const current = scope.getStore();
        if (current?.source === undefined) return access.verifyDeploymentContext(request);
        return actionDecision(request, true);
      },
      async authorize(request) {
        if (scope.getStore()?.source !== undefined) return actionDecision(request);
        let decision;
        if (request.invocation.kind === "human-session") {
          const session = await access.readSession({
            kind: "introspect-session",
            sessionToken: request.invocation.sessionToken,
          });
          decision = await access.authorizeBusinessAction({
            actorId: session.accountRef.entityId,
            projectId: request.projectId,
            branch: request.branch,
            actions: [...requiredActionsForBranchV1(request.branch)],
            invocationId: request.invocationId,
            requestedSpatialScopeRefs: request.requestedSpatialScopeRefs,
            requestedSourceVersionRefs: request.requestedSourceVersionRefs,
          });
        } else {
          decision = await access.authorize(request);
        }
        const current = scope.getStore();
        if (current !== undefined) {
          current.source = await sourceOf(decision.context);
          if (request.invocation.kind === "human-session")
            current.sessionToken = request.invocation.sessionToken;
        }
        return decision;
      },
    }),
  });
};

const verifyMaterialRequestV1 = async (request, access, manifests = []) => {
  const decisions = (request.materialAccessDecisions ?? []).map((value) =>
    MaterialAccessDecisionV1Schema.parse(value),
  );
  for (const decision of decisions) {
    if (
      decision.context.actorId !== request.actorId ||
      !(await access.verifyMaterialAccessDecision(
        decision,
        request.requestId ?? request.invocationId ?? request.commandId,
      ))
    )
      throw makeArtifactError("ARTIFACT_ACCESS_DENIED", "deployment-material-context");
  }
  const root = decisions.find(
    (decision) =>
      (decision.action === request.requiredAction ||
        (decision.ownerScope.kind === "project" &&
          decision.ownerScope.projectId === request.projectId &&
          decision.context.grantedActions.includes(request.requiredAction))) &&
      isDeepStrictEqual(
        decision.context.authorizationContextRef,
        request.authorization.authorizationContextRef,
      ) &&
      decision.context.projectId === request.projectId &&
      decision.materialIds.length > 0,
  );
  if (!root) {
    // 资料动作的根决定只在请求已带决定或 manifest 声明资料访问要求时强制；
    // 工程资料工件不声明资料访问要求，改由工程授权上下文复验。
    const materialScoped =
      decisions.length > 0 ||
      manifests.some((manifest) => (manifest.access?.materialAccessRequirements?.length ?? 0) > 0);
    if (!MATERIAL_ACTION_V1_VALUES.includes(request.requiredAction) || !materialScoped)
      return undefined;
    throw makeArtifactError("ARTIFACT_ACCESS_DENIED", "deployment-material-context");
  }
  return { context: root.context, redacted: false };
};

const materialDecisionsForManifests = async (request, access, manifests) => {
  const decisions = [...(request.materialAccessDecisions ?? [])];
  const requirements = [
    ...new Map(
      manifests
        .flatMap((manifest) => manifest.access.materialAccessRequirements ?? [])
        .map((requirement) => [JSON.stringify(requirement), requirement]),
    ).values(),
  ];
  for (const requirement of requirements) {
    if (
      decisions.some(
        (decision) =>
          isDeepStrictEqual(decision.ownerScope, requirement.ownerScope) &&
          requirement.materialIds.every((id) => decision.materialIds.includes(id)) &&
          (decision.action === "manage-system" ||
            requirement.artifactRefs.every((ref) =>
              decision.artifactRefs.some((actual) => isDeepStrictEqual(actual, ref)),
            )),
      )
    )
      continue;
    if (decisions.length >= 256)
      throw makeArtifactError("ARTIFACT_ACCESS_DENIED", "deployment-material-limit");
    decisions.push(
      await access.authorizeMaterialBusinessAction({
        principal: { actorId: request.actorId },
        ownerScope: requirement.ownerScope,
        action: "read-source-content-and-originals",
        materialIds: requirement.materialIds,
        requestedArtifactRefs: requirement.artifactRefs,
        invocationId: request.requestId ?? request.invocationId ?? request.commandId,
      }),
    );
  }
  return decisions;
};

export const createDeploymentAuthorizedArtifactStoreV1 = ({ store, access }) => {
  const verify = async (request) => {
    const manifests = await Promise.all(
      ("artifactRef" in request ? [request.artifactRef] : request.parentArtifactRefs).map(
        async (artifactRef) => {
          const manifest = await store.readManifest(request.projectId, artifactRef);
          if (manifest === undefined)
            throw makeArtifactError("ARTIFACT_ACCESS_DENIED", "deployment-artifact");
          return manifest;
        },
      ),
    );
    const evidence = [
      ...(request.evidenceReferences ?? []),
      ...manifests.flatMap((manifest) => manifest.evidenceReferences),
    ];
    let decision;
    let materialAccessDecisions;
    try {
      decision =
        (await verifyMaterialRequestV1(request, access, manifests)) ??
        (await access.verifyDeploymentContext({
          authorizationContextRef: request.authorization.authorizationContextRef,
          projectId: request.projectId,
          actorId: request.actorId,
          requiredActions: [request.requiredAction],
          requestedSourceAccessGrantRefs: [
            ...new Map(
              [
                ...("artifactRef" in request ? [] : request.authorization.sourceAccessGrantRefs),
                ...manifests.flatMap((manifest) => manifest.access.sourceAccessGrantRefs),
                ...(request.additionalSourceAccessGrantRefs ?? []),
              ].map((grant) => [grant.reference.entityId, grant]),
            ).values(),
          ],
          requestedSpatialScopeRefs:
            manifests.length === 0
              ? request.authorization.spatialScopeRefs
              : [
                  ...new Map(
                    [
                      ...manifests.flatMap((manifest) => manifest.access.spatialScopeRefs),
                      ...(request.additionalSpatialScopeRefs ?? []),
                    ].map((scope) => [
                      JSON.stringify([
                        scope.kind,
                        scope.reference.entityId,
                        scope.reference.versionId,
                      ]),
                      scope,
                    ]),
                  ).values(),
                ],
          requestedSourceVersionRefs: [
            ...new Map(
              evidence
                .filter((reference) => !("kind" in reference))
                .map(({ sourceVersion }) => [
                  JSON.stringify([sourceVersion.entityId, sourceVersion.versionId]),
                  { kind: "source-version", reference: sourceVersion },
                ]),
            ).values(),
          ],
          requestedAt: request.requestedAt ?? request.issuedAt,
        }));
      if (decision.redacted)
        throw makeArtifactError("ARTIFACT_ACCESS_DENIED", "deployment-artifact");
      materialAccessDecisions = await materialDecisionsForManifests(request, access, manifests);
    } catch (error) {
      if (error instanceof AgentRuntimeError) throw error;
      const code = error?.details?.code;
      if (code === "ACCESS_TRANSIENT_FAILURE") {
        throw makeArtifactError("ARTIFACT_REGISTRY_FAILURE", "deployment-context", [], true);
      }
      if (typeof code === "string") {
        throw makeArtifactError("ARTIFACT_ACCESS_DENIED", "deployment-context");
      }
      throw error;
    }
    for (const manifest of manifests)
      assertArtifactAccess(
        manifest,
        request.projectId,
        manifest.purposeCode,
        request.requiredAction,
        decision.context,
        materialAccessDecisions,
      );
    return {
      ...request,
      authorization: decision.context,
      ...(materialAccessDecisions.length ? { materialAccessDecisions } : {}),
    };
  };
  return Object.freeze({
    async put(command, content) {
      return store.put(await verify(ArtifactPutCommandV1Schema.parse(command)), content);
    },
    async open(request) {
      return store.open(await verify(ArtifactReadRequestV1Schema.parse(request)));
    },
    ...(typeof store.verifyContent !== "function"
      ? {}
      : {
          async verifyContent(request, maxBytes, validate) {
            return store.verifyContent(
              await verify(ArtifactReadRequestV1Schema.parse(request)),
              maxBytes,
              validate,
            );
          },
        }),
  });
};

export const createDeploymentAgentArtifactWriterV1 =
  ({ authorizationScope, artifactStore, readCandidateSet }) =>
  ({ task, actionId, purposeCode, value, signal }) =>
    authorizationScope.runTask(task, async () => {
      signal?.throwIfAborted();
      const { projectId, actorId, createdAt, authorization, frozenInputRef, taskType } =
        task.envelope;
      let parent = frozenInputRef;
      if (
        taskType === RECOMMENDATION_TASK_TYPE_V1 &&
        frozenInputRef.kind === "knowledge-query-result"
      ) {
        const invocationId = `${actionId}:artifact-parent`;
        const readAuthorization = await authorizationScope.authorizeDownstream({
          branch: "warning-response.read",
          invocationId,
          projectId,
          actorId,
          requestedSpatialScopeRefs: authorization.spatialScopeRefs,
        });
        const result = await readCandidateSet({
          projectId,
          actorId,
          invocationId,
          requestedAt: readAuthorization.decidedAt,
          authorization: readAuthorization,
          knowledgeQueryResultRef: frozenInputRef,
        });
        if (result.kind !== "succeeded")
          throw makeArtifactError("ARTIFACT_ACCESS_DENIED", "deployment-recommendation-parent");
        parent = result.candidateSetArtifactRef;
      }
      signal?.throwIfAborted();
      const identity = `${actionId}:${purposeCode}`;
      const result = await artifactStore.put(
        ArtifactPutCommandV1Schema.parse({
          schemaVersion: "1",
          commandId: identity,
          idempotencyKey: identity,
          projectId,
          actorId,
          issuedAt: createdAt,
          authorization,
          requiredAction: "manage-assistant-task",
          artifactId: identity,
          artifactKind: "content",
          purposeCode,
          mediaType: "application/json",
          parentArtifactRefs: [parent],
          evidenceReferences: [],
          additionalSpatialScopeRefs: [],
          additionalSourceAccessGrantRefs: [],
        }),
        (async function* () {
          yield new TextEncoder().encode(JSON.stringify(value));
        })(),
      );
      signal?.throwIfAborted();
      return result.artifactRef;
    });

export const createDeploymentAuthorizedModelGatewayV1 = ({
  gateway,
  access,
  readArtifactManifest,
}) => {
  const verify = async (request) => {
    try {
      const manifests = readArtifactManifest
        ? await Promise.all(
            request.parentArtifactRefs.map(async (ref) => {
              const manifest = await readArtifactManifest(request.projectId, ref);
              if (!manifest)
                throw makeArtifactError("ARTIFACT_ACCESS_DENIED", "deployment-model-parent");
              return manifest;
            }),
          )
        : [];
      const grants = [...request.authorization.sourceAccessGrantRefs];
      const scopes = [...request.authorization.spatialScopeRefs];
      if (
        request.requiredAction === "start-identification" &&
        ("outputSchemaRef" in request || "texts" in request)
      )
        for (const { access } of manifests) {
          if (access.projectId !== request.projectId) continue;
          grants.push(...access.sourceAccessGrantRefs);
          scopes.push(...access.spatialScopeRefs);
        }
      const decision =
        (await verifyMaterialRequestV1(request, access, manifests)) ??
        (await access.verifyDeploymentContext({
          authorizationContextRef: request.authorization.authorizationContextRef,
          projectId: request.projectId,
          actorId: request.actorId,
          requiredActions: [request.requiredAction],
          requestedSourceAccessGrantRefs: [
            ...new Map(grants.map((grant) => [JSON.stringify(grant.reference), grant])).values(),
          ],
          requestedSpatialScopeRefs: [
            ...new Map(scopes.map((scope) => [scope.reference.entityId, scope])).values(),
          ],
          requestedSourceVersionRefs: [
            ...new Map(
              request.evidenceReferences.map(({ sourceVersion }) => [
                JSON.stringify([sourceVersion.entityId, sourceVersion.versionId]),
                {
                  kind: "source-version",
                  reference: sourceVersion,
                },
              ]),
            ).values(),
          ],
          requestedAt: request.issuedAt,
        }));
      if (decision.redacted)
        throw makeArtifactError("ARTIFACT_ACCESS_DENIED", "deployment-model-parent");
      const materialAccessDecisions = await materialDecisionsForManifests(
        request,
        access,
        manifests,
      );
      return {
        ...request,
        authorization: decision.context,
        ...(materialAccessDecisions.length ? { materialAccessDecisions } : {}),
      };
    } catch (error) {
      if (error instanceof AgentRuntimeError) throw error;
      const code =
        error?.details?.code ??
        (error?.code === "ARTIFACT_ACCESS_DENIED" ? "AUTHORIZATION_DENIED" : undefined);
      if (typeof code !== "string") throw error;
      throw new ModelGatewayError(
        modelGatewayError({
          code:
            code === "ACCESS_TRANSIENT_FAILURE"
              ? "MODEL_SERVICE_UNAVAILABLE"
              : "MODEL_AUTHORIZATION_DENIED",
          retryable: code === "ACCESS_TRANSIENT_FAILURE",
          stage: "deployment-context",
          occurredAt: new Date().toISOString(),
          invocationId: request.invocationId,
          modelDeploymentRef: request.modelDeploymentRef,
        }),
      );
    }
  };
  return Object.freeze({
    async completeStructured(request, schema, signal) {
      return gateway.completeStructured(
        await verify(StructuredCompletionRequestV1Schema.parse(request)),
        schema,
        signal,
      );
    },
    async embed(request, signal) {
      return gateway.embed(await verify(EmbeddingRequestV1Schema.parse(request)), signal);
    },
    streamConversation(request, signal) {
      const ready = verify(ConversationRequestV1Schema.parse(request)).then((verified) =>
        gateway.streamConversation(verified, signal),
      );
      const completed = ready.then((handle) => handle.completed);
      // 终态可能先于消费者读取增量失败，保留 completed 的拒绝并避免未处理事件。
      void completed.catch(() => undefined);
      return {
        deltas: (async function* () {
          const handle = await ready;
          yield* handle.deltas;
        })(),
        completed,
      };
    },
  });
};

import { withAssistantCapacity } from "./composition/assistant-capacity.mjs";
import {
  assistantStarts,
  createAssistantDirectory,
  createAssistantRunReader,
  identificationFor,
} from "./composition/assistant-read.mjs";
import { createAssistantRuntime } from "./composition/assistant.mjs";
export const createDeploymentModelGatewayV1 = ({
  capacityPool,
  config: input,
  secrets,
  access,
  artifactStore,
  readArtifactManifest,
  observe,
}) => {
  const config = DeploymentConfigV1Schema.parse(input);
  const registry = new Map();
  const parentArtifactPreflight = async (request) => {
    for (const artifactRef of request.parentArtifactRefs) {
      const manifest = await readArtifactManifest(request.projectId, artifactRef);
      if (manifest === undefined)
        throw makeArtifactError("ARTIFACT_ACCESS_DENIED", "model-parent.preflight");
      assertArtifactAccess(
        manifest,
        request.projectId,
        manifest.purposeCode,
        request.requiredAction,
        request.authorization,
        request.materialAccessDecisions ?? [],
      );
    }
  };
  for (const entry of config.models) {
    const key = JSON.stringify([
      entry.config.deploymentRef.entityId,
      entry.config.deploymentRef.versionId,
    ]);
    if (registry.has(key)) throw new TypeError("DEPLOYMENT_MODEL_DUPLICATE");
    if (
      entry.backend === "network-api" &&
      entry.config.protocol === "openai-chat" &&
      (typeof secrets[entry.config.credentialRef] !== "string" ||
        secrets[entry.config.credentialRef].length === 0)
    )
      throw new TypeError("DEPLOYMENT_MODEL_SECRET_MISSING");
    const options = {
      deployments: [entry.config],
      artifactStore,
      parentArtifactPreflight,
      observe,
    };
    const gateway =
      entry.backend === "network-api"
        ? createNetworkApiModelGateway({ ...options, credentials: secrets })
        : createLlamaCppModelGateway(options);
    registry.set(key, gateway);
  }
  const resolve = (request) => {
    const gateway = registry.get(
      JSON.stringify([request.modelDeploymentRef.entityId, request.modelDeploymentRef.versionId]),
    );
    if (!gateway)
      throw new ModelGatewayError(
        modelGatewayError({
          code: "MODEL_DEPLOYMENT_NOT_FOUND",
          retryable: false,
          stage: "deployment-registry",
          occurredAt: new Date().toISOString(),
          invocationId: request.invocationId,
          modelDeploymentRef: request.modelDeploymentRef,
        }),
      );
    return gateway;
  };
  const authorized = createDeploymentAuthorizedModelGatewayV1({
    access,
    readArtifactManifest,
    gateway: {
      completeStructured: (request, schema, signal) =>
        resolve(request).completeStructured(request, schema, signal),
      embed: (request, signal) => resolve(request).embed(request, signal),
      streamConversation: (request, signal) => resolve(request).streamConversation(request, signal),
    },
  });
  return capacityPool
    ? withAssistantCapacity(authorized, {
        pool: capacityPool,
        limit: config.worker.maxConcurrency,
        key: config.instanceId,
      })
    : authorized;
};

/** 模型消息协议上限（core ModelMessageV1Schema.messages.max）；上下文投影按它收口。 */
const MODEL_MESSAGES_LIMIT_V1 = 256;

/**
 * 模型部署的上下文容量：输入窗口扣除本次最大生成与登记协议开销，生成上限取端点登记值；
 * 输入计数按端点登记口径保守估算，完整协议的精确计数仍由网关在请求前完成。
 */
export const createDeploymentModelContextLimitsV1 = (config) => {
  const registry = new Map(
    config.models.map(({ config: deployment }) => [
      JSON.stringify([deployment.deploymentRef.entityId, deployment.deploymentRef.versionId]),
      deployment,
    ]),
  );
  return (reference) => {
    const deployment = registry.get(JSON.stringify([reference.entityId, reference.versionId]));
    if (
      deployment === undefined ||
      deployment.maxOutputTokens === undefined ||
      !deployment.capabilities.includes("completeStructured")
    )
      throw new TypeError("DEPLOYMENT_MODEL_CONTEXT_UNSUPPORTED");
    const policy = deployment.inputTokenUpperBoundPolicy;
    return {
      maxInputTokens:
        deployment.contextWindowTokens -
        deployment.maxOutputTokens -
        (policy?.requestOverheadTokens ?? 0),
      maxInputBytes: deployment.maxInputBytes,
      maxMessages: MODEL_MESSAGES_LIMIT_V1,
      maxOutputTokens: deployment.maxOutputTokens,
      countInputTokens: (messages) => {
        const bytes = new TextEncoder().encode(JSON.stringify(messages)).byteLength;
        // 网络端点按登记的每字节上限与协议开销预留；llama.cpp 没有登记系数，
        // 以 UTF-8 字节数作保守上界，最终由真实 tokenizer 预检收窄。
        return policy === undefined
          ? bytes
          : Math.ceil(bytes * policy.maxTokensPerInputByte) + policy.requestOverheadTokens;
      },
    };
  };
};

/** 工具观察正文的有界读取上限；只用于 Runner 读取当前工具返回，不开放通用工件能力。 */
const TOOL_OBSERVATION_MAX_BYTES_V1 = 1_048_576;

/**
 * 宿主工具观察窄读：按清单真实 purpose 与任务授权打开 C04，返回当前工具工件正文。
 * 模型只收到解析后的观察，不获得任意工件读取能力。
 */
export const createDeploymentToolObservationReaderV1 = (foundation) => async (task, ref) => {
  const manifest = await foundation.readArtifactManifest(task.envelope.projectId, ref);
  const action = task.envelope.authorization.grantedActions[0];
  if (manifest === undefined) throw new TypeError("DEPLOYMENT_TOOL_OBSERVATION_MISSING");
  if (action === undefined) throw new TypeError("DEPLOYMENT_TOOL_OBSERVATION_AUTHORIZATION");
  const identity = `${task.envelope.agentTaskRef.reference.entityId}:${ref.reference.entityId}`;
  const handle = await foundation.artifactStore.open(
    ArtifactReadRequestV1Schema.parse({
      schemaVersion: "1",
      requestId: `tool-observation:${identity}`,
      idempotencyKey: `tool-observation:${identity}`,
      projectId: task.envelope.projectId,
      actorId: task.envelope.actorId,
      requestedAt: task.envelope.createdAt,
      artifactRef: ref,
      authorization: task.envelope.authorization,
      purposeCode: manifest.purposeCode,
      requiredAction: action,
    }),
  );
  const chunks = [];
  let total = 0;
  for await (const chunk of handle.content) {
    total += chunk.byteLength;
    if (total > TOOL_OBSERVATION_MAX_BYTES_V1)
      throw new TypeError("DEPLOYMENT_TOOL_OBSERVATION_TOO_LARGE");
    chunks.push(Buffer.from(chunk));
  }
  await handle.completed;
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)));
};

const databaseRoleKey = (role) => {
  if (role === "checkpointer") return "checkpointerRoleName";
  if (role === "worker") return "workerRoleName";
  if (role === "api" || role === "provision") return "appRoleName";
  throw new TypeError("DEPLOYMENT_ROLE_INVALID");
};

export const deploymentConnectionV1 = (config, secrets, role) => {
  const key = databaseRoleKey(role);
  const password = secrets[config.database.rolePasswordSecretIds[key]];
  if (typeof password !== "string" || password.length === 0) {
    throw new TypeError("DEPLOYMENT_DATABASE_SECRET_MISSING");
  }
  return {
    host: config.database.host,
    port: config.database.port,
    database: config.database.name,
    user: config.database[key],
    password,
    max: config.database.maxConnections,
    idleTimeoutMillis: config.database.idleTimeoutMs,
    connectionTimeoutMillis: config.database.connectionTimeoutMs,
    applicationName: `riskflow-${role}`,
  };
};

export const loadDeploymentFoundationInputV1 = async ({
  configFile,
  manifestFile = process.env.RISKFLOW_RELEASE_MANIFEST,
  role,
}) => {
  const bytes = await readFile(configFile);
  if (bytes.byteLength > 1_048_576) throw new RangeError("DEPLOYMENT_CONFIG_TOO_LARGE");
  const config = DeploymentConfigV1Schema.parse(JSON.parse(bytes.toString("utf8")));
  if (!manifestFile) throw new TypeError("DEPLOYMENT_RELEASE_MANIFEST_REQUIRED");
  const manifestBytes = await readFile(manifestFile);
  if (manifestBytes.byteLength > 1_048_576) throw new RangeError("DEPLOYMENT_MANIFEST_TOO_LARGE");
  const manifest = ReleaseManifestV1Schema.parse(JSON.parse(manifestBytes.toString("utf8")));
  if (manifest.releaseId !== config.releaseId) throw new TypeError("DEPLOYMENT_RELEASE_MISMATCH");
  const administrationOnly =
    (role === "api" || role === "worker") && config.projectBindings.length === 0;
  const policies =
    role === "provision" ||
    (administrationOnly &&
      config.sourceIngestionBindings.length === 0 &&
      config.governancePreparationBindings.length === 0)
      ? undefined
      : await loadDeploymentPoliciesV1(config);
  const retrievalDatasets =
    policies === undefined ? undefined : await loadDeploymentRetrievalDatasetsV1(config, policies);
  const ids = new Set([
    config.database.rolePasswordSecretIds[databaseRoleKey(role)],
    config.auth.hmacSecretId,
  ]);
  if (role === "worker" && administrationOnly)
    ids.add(config.database.rolePasswordSecretIds.appRoleName);
  if (role === "api" || role === "worker") {
    const credentialRef = config.documentConversion.mineru?.credentialRef;
    if (credentialRef !== null && credentialRef !== undefined) ids.add(credentialRef);
  }
  if (
    (!administrationOnly ||
      config.sourceIngestionBindings.length > 0 ||
      config.governancePreparationBindings.some((binding) => binding.enableSourcePreparation)) &&
    (role === "api" || role === "worker")
  ) {
    if (!administrationOnly) ids.add(config.database.rolePasswordSecretIds.checkpointerRoleName);
    for (const model of config.models) {
      if (model.backend === "network-api" && model.config.protocol === "openai-chat") {
        ids.add(model.config.credentialRef);
      }
    }
  }
  const refs = config.database.secretFileRefs.filter((ref) => ids.has(ref.secretId));
  if (refs.length !== ids.size) throw new TypeError("DEPLOYMENT_SECRET_BINDING_INVALID");
  const secrets = createDeploymentSecretFileLoaderV1({
    expectedUid: process.getuid?.(),
  })(refs);
  return {
    config,
    secrets,
    role,
    policies,
    retrievalDatasets,
    finalMigrationVersion: manifest.finalMigrationVersion,
  };
};

export const createDeploymentFoundationV1 = async ({
  config: input,
  secrets,
  role,
  finalMigrationVersion,
  policies,
  downstreamAuthorizationPolicy,
  dataCleaningStore,
  validateCheckpointState,
  registeredTaskReader,
  readPreparationCompletionOrigin,
}) => {
  const config = DeploymentConfigV1Schema.parse(input);
  // shortcut: 合置验收只使用本地 C04；跨 VM 生产启动在完整 mTLS 装配后开放。
  if (config.purpose !== "synthetic-acceptance") {
    throw new TypeError("DEPLOYMENT_REMOTE_ARTIFACT_CONFIGURATION_REQUIRED");
  }
  const administrationOnly = role === "api" && config.projectBindings.length === 0;
  const needsCheckpointer = !administrationOnly && (role === "api" || role === "worker");
  if (needsCheckpointer && typeof validateCheckpointState !== "function") {
    throw new TypeError("DEPLOYMENT_CHECKPOINT_VALIDATOR_REQUIRED");
  }
  const checkpointConnection = needsCheckpointer
    ? deploymentConnectionV1(config, secrets, "checkpointer")
    : undefined;
  const connection = deploymentConnectionV1(config, secrets, role);
  if (!/^\d{6}$/.test(finalMigrationVersion ?? "")) {
    throw new TypeError("DEPLOYMENT_MIGRATION_VERSION_REQUIRED");
  }
  const closers = [];
  const close = async () => {
    const failures = [];
    for (const closer of closers.splice(0).reverse()) {
      try {
        await closer();
      } catch (error) {
        failures.push(error);
      }
    }
    if (failures.length > 0) throw new Error("DEPLOYMENT_RESOURCE_CLOSE_FAILED");
  };
  try {
    const checkpointer =
      checkpointConnection === undefined
        ? undefined
        : createPostgresCheckpointer({
            ...checkpointConnection,
            validateState: validateCheckpointState,
          });
    if (checkpointer !== undefined) closers.push(() => checkpointer.end());
    const runtime = createPostgresRuntime(connection, "riskflow_app");
    closers.push(() => runtime.close());
    await assertCompatibleMigrationVersion(runtime.db, finalMigrationVersion);
    const transactionUnit = createPostgresTransactionUnit(runtime);
    const hmac = secrets[config.auth.hmacSecretId];
    if (typeof hmac !== "string") throw new TypeError("DEPLOYMENT_AUTH_SECRET_MISSING");
    const localAccess = createPostgresLocalIdentityAccess({
      ...connection,
      hmacKey: Buffer.from(hmac.trim(), "base64"),
      keyVersion: config.auth.keyVersion,
      registeredTaskReader,
      projectNameReader: (projectIds) => contextSource.readProjectNames(projectIds),
      materialAccessTargetReader: (ids, refs) =>
        new PostgresMaterialStoreV1(runtime.db).readAccessTargets(
          ids,
          refs,
          new PostgresMaterialPublicationReaderV1(runtime.db),
          (projectId, ref) => localArtifactStore.readManifest(projectId, ref),
        ),
    });
    closers.push(() => localAccess.close());
    const deploymentAuthorization =
      downstreamAuthorizationPolicy === undefined
        ? undefined
        : createDeploymentAuthorizationAdapterV1({
            db: runtime.db,
            access: localAccess,
            policy: downstreamAuthorizationPolicy,
          });
    const authorizationScope =
      deploymentAuthorization === undefined
        ? undefined
        : createDeploymentAuthorizationScopeV1({
            access: localAccess,
            deploymentAuthorization,
            policy: downstreamAuthorizationPolicy,
            readPreparationCompletionOrigin,
          });
    const access = authorizationScope?.access ?? localAccess;
    const localArtifactStore = await createContentAddressedArtifactStore({
      ...connection,
      rootDirectory: config.localRoots.artifactRoot,
      policy: config.artifacts,
    });
    closers.push(() => localArtifactStore.close());
    const artifactStore = createDeploymentAuthorizedArtifactStoreV1({
      store: localArtifactStore,
      access,
    });
    const shared = {
      db: runtime.db,
      transactionUnit,
      access,
      artifactStore,
      artifactReferenceGuard: localArtifactStore.referenceGuard,
    };
    const monitoringStore = createPostgresMonitoringStore(shared);
    const standardizedRiskFacts = createPostgresStandardizedRiskInputFactsReader({
      db: runtime.db,
      authorization: access,
    });
    const externalRiskFacts = createPostgresExternalRiskInputFactsReader({
      db: runtime.db,
      authorization: access,
      artifactStore,
    });
    const riskInputFacts = {
      readRiskInputFacts: (request) =>
        (request.riskInput.kind === "external-risk-event"
          ? externalRiskFacts
          : standardizedRiskFacts
        ).readRiskInputFacts(request),
      readDeploymentRiskScopes: (request) =>
        standardizedRiskFacts.readDeploymentRiskScopes(request),
    };
    const contextSource = createPostgresEngineeringContextSourceRegistry({
      ...shared,
      monitoringStore,
      riskInputFacts,
      ...(dataCleaningStore === undefined ? {} : { dataCleaningStore }),
      ...(authorizationScope === undefined
        ? {}
        : { authorizeDownstream: authorizationScope.authorizeDownstream }),
    });
    const conversion = config.documentConversion;
    const documentConverter = createStructuredDocumentConversionAdapter({
      ...shared,
      contextSource,
      resourcePolicy: conversion.resourcePolicy,
      qualityPolicyRef: conversion.qualityPolicyRef,
      converterDeploymentRef: conversion.converterDeploymentRef,
      ...(conversion.mineru === null
        ? {}
        : {
            documentServiceParser: createMineruDocumentParser({
              config: conversion.mineru,
              credentials: secrets,
            }),
          }),
    });
    const foundation = {
      config,
      runtime,
      checkpointer,
      transactionUnit,
      access,
      deploymentAuthorization,
      authorizationScope,
      runEvents: createPostgresRunEventReaderV1({ db: runtime.db, access }),
      riskInputFacts,
      artifactStore,
      dataCleaningStore,
      readArtifactManifest: localArtifactStore.readManifest,
      listFeedbackArtifacts: localArtifactStore.listFeedbackArtifacts,
      referenceGuard: localArtifactStore.referenceGuard,
      monitoringStore,
      contextSource,
      documentConverter,
      assertMigration: (finalVersion) => assertCompatibleMigrationVersion(runtime.db, finalVersion),
      close,
    };
    foundation.workflowGovernance = createDeploymentWorkflowGovernanceV1(
      foundation,
      policies,
      finalMigrationVersion,
    );
    return foundation;
  } catch (error) {
    await close().catch(() => undefined);
    throw error;
  }
};

/** 真实三图共享同一基础、任务注册表和检查点证明；监听由完整宿主负责。 */
export const createDeploymentGraphsV1 = async (input) => {
  if (!["api", "worker"].includes(input.role)) throw new TypeError("DEPLOYMENT_GRAPH_ROLE_INVALID");
  const policies = input.policies ?? (await loadDeploymentPoliciesV1(input.config));
  const checkpoint = new SingleBindingV1("checkpoint.reference");
  const cleaning = new SingleBindingV1("C11→C15 cleaning");
  const acceptance = new SingleBindingV1("C24→C22 acceptance");
  const routeDecisions = new SingleBindingV1("C26→C41 decisions");
  const taskAuthority = new SingleBindingV1("C06→C08 task authority");
  const foundation = await createDeploymentFoundationV1({
    ...input,
    policies,
    downstreamAuthorizationPolicy: policies.downstreamAuthorization,
    registeredTaskReader: (...args) => taskAuthority.useMethod("getTask", ...args),
    validateCheckpointState: (...args) => checkpoint.use(...args),
    dataCleaningStore: {
      freezeIdentificationPreparation: (...args) =>
        cleaning.useMethod("freezeIdentificationPreparation", ...args),
      completeIdentificationPreparation: (command) =>
        cleaning.useMethod("completeIdentificationPreparation", command, {
          getTask: (...args) => taskAuthority.useMethod("getTask", ...args),
        }),
      // CH-4：工程工作区只读正式清洗结果与排除项，不经 Agent 任务面。
      listResultsForSubject: (...args) => cleaning.useMethod("listResultsForSubject", ...args),
      listPreparationsForSubject: (...args) =>
        cleaning.useMethod("listPreparationsForSubject", ...args),
      readResultExclusions: (...args) => cleaning.useMethod("readResultExclusions", ...args),
    },
    readPreparationCompletionOrigin: async (request) => {
      const origin = await cleaning.useMethod("readPreparationCompletionOrigin", request, {
        getTask: (...args) => taskAuthority.useMethod("getTask", ...args),
      });
      const manifest = await foundation.readArtifactManifest(
        request.projectId,
        origin.manifestArtifactRef,
      );
      if (manifest === undefined) throw new TypeError("DEPLOYMENT_PREPARATION_MANIFEST_MISSING");
      const original = await foundation.access.readDeploymentAuthorizationSource({
        authorizationContextRef: manifest.authorizationContextRef,
        projectId: request.projectId,
        actorId: request.actorId,
      });
      if (original === undefined) throw new TypeError("DEPLOYMENT_PREPARATION_SOURCE_MISSING");
      return { ...origin, preparationAuthorization: original.context };
    },
  });
  let consumer;
  try {
    const { config, access, artifactStore, transactionUnit, authorizationScope } = foundation;
    const db = foundation.runtime.db;
    const registry = new AgentTaskDefinitionRegistry();
    consumer = createPostgresIdempotentConsumer(
      deploymentConnectionV1(config, input.secrets, input.role),
    );
    const review = createPostgresReviewAuditAdapter({ db, transactionUnit, access });
    const approval = createPostgresApprovalAdapter({ db, transactionUnit });
    const tasks = new PostgresAgentTaskAdapter({
      db,
      registry,
      transactionUnit,
      authorization: access,
      artifactStore,
      referenceGuard: foundation.referenceGuard,
      resolveWorkflowRelease: foundation.workflowGovernance?.resolveTaskRelease,
    });
    taskAuthority.bind(tasks);
    const workflowAdapter = createPostgresWorkflowAdapter({
      db,
      transactionUnit,
      runBindingProof: transactionUnit,
      artifactStore,
      authorization: access,
    });
    const authorizeDownstream = authorizationScope.authorizeDownstream;
    const runtimeAuthorization = createDeploymentRuntimeAuthorizationV1({
      access,
      authorizationScope,
    });
    const modelGateway = createDeploymentModelGatewayV1({
      capacityPool: Number(input.finalMigrationVersion) >= 81 ? foundation.runtime.pool : undefined,
      config,
      secrets: input.secrets,
      access,
      artifactStore,
      readArtifactManifest: foundation.readArtifactManifest,
      observe: input.observe,
    });
    const datasets =
      input.retrievalDatasets ?? (await loadDeploymentRetrievalDatasetsV1(config, policies));
    const materials = createDeploymentMaterialsV1({ foundation, secrets: input.secrets });
    const qualityGate = createDeploymentRetrievalQualityGateV1({
      foundation,
      policies,
      datasets,
      modelGateway,
      materials,
      readKnowledge: async ({ source, authorization }) => {
        const members = [];
        for (const releaseRef of Object.values(source.memberReleaseRefs)) {
          const readAuthorization = await access.authorizeBusinessAction({
            actorId: authorization.actorId,
            projectId: authorization.projectId,
            branch: "knowledge-modeling.identification-basis",
            actions: [...requiredActionsForBranchV1("knowledge-modeling.identification-basis")],
            invocationId: `benchmark-read:${releaseRef.reference.entityId}:${releaseRef.reference.versionId}`,
            requestedSpatialScopeRefs: authorization.spatialScopeRefs,
            requestedSourceVersionRefs: [],
          });
          const result = await identification.compositions.knowledge.adapter.readExact({
            projectId: authorization.projectId,
            actorId: authorization.actorId,
            releaseRef,
            requestedAt: authorization.decidedAt,
            authorization: readAuthorization.context,
          });
          if (result.kind !== "succeeded")
            throw new TypeError("DEPLOYMENT_BENCHMARK_SOURCE_UNAVAILABLE");
          const pkg = result.read.package;
          const sourceKind = pkg.definitionType;
          if (
            sourceKind === "risk-mechanism" ||
            sourceKind === "standard-library" ||
            sourceKind === "case-library"
          )
            for (const entry of sourceKind === "risk-mechanism" ? pkg.mechanisms : pkg.entries)
              members.push({
                source: {
                  kind: "knowledge-entry",
                  ownerScope: source.ownerScope,
                  sourceKind,
                  sourceReleaseRef: releaseRef,
                  sourceEntryId:
                    sourceKind === "risk-mechanism" ? entry.mechanismId : entry.entryId,
                },
                text: retrievalMemberText(sourceKind, entry),
              });
        }
        return members;
      },
    });
    const scoring = createDeploymentScoringGovernanceV1({
      foundation,
      resolveDeploymentPolicies: policies,
      authorizeDownstream,
      review,
    });
    const projectRules = createDeploymentProjectRulesV1({
      foundation,
      materials,
      policies,
      registry,
      tasks,
      review,
      approval,
      workflowAdapter,
      scoring,
      knowledgeReader: {
        readExact: (input) => identification.compositions.knowledge.adapter.readExact(input),
      },
    });
    const identificationFacts = createDeploymentIdentificationRuleFactsV1({
      foundation,
      policies,
      ruleStore: projectRules.store,
      tasks,
      authorize: authorizeDownstream,
      extraction: () => ruleFacts,
      graphAdapter: () => identification.compositions.graph.adapter,
    });
    const identification = createDeploymentIdentificationV1({
      ruleFacts: identificationFacts,
      foundation,
      materials,
      projectRules,
      registry,
      modelGateway,
      checkpointer: foundation.checkpointer,
      idempotentConsumer: consumer,
      resolveDeploymentPolicies: policies,
      deploymentAuthorization: foundation.deploymentAuthorization,
      authorization: createDeploymentIdentificationAuthorizationV1({ access, authorizationScope }),
      approval,
      review: { port: review, pendingReviewReader: review, decisionReader: review },
      scoringBasisResolver: scoring.basis,
      assessmentConfigurationPolicy: scoring.configuration,
      scoringRulesPolicy: scoring.policy,
      agentTaskFailureEvidenceReader: tasks,
      qualityGate,
      acceptanceRoutes: { readRoutes: (...args) => acceptance.useMethod("readRoutes", ...args) },
    });
    cleaning.bind(identification.compositions.cleaning.store);
    scoring.bind(identification);
    const ruleFacts = createDeploymentRuleFactExtractionV1({
      foundation,
      policies,
      registry,
      review,
      sources: async (task, manifest, reader) =>
        (manifest.inputSnapshotRef.kind === "assessment-input-snapshot"
          ? createDeploymentAssessmentRuleFactSourcesV1({
              assessment: () => assessment.compositions.riskAssessment,
              ruleStore: projectRules.store,
              materials,
              monitoringStore: foundation.monitoringStore,
              authorize: authorizeDownstream,
            })
          : createDeploymentIdentificationRuleFactSourcesV1({
              readArtifactManifest: foundation.readArtifactManifest,
              inputSnapshots: identification.compositions.graph.adapter,
              preparationReader: identification.readers.preparationKnowledge,
              cleaningStore: identification.compositions.cleaning.store,
              ruleStore: projectRules.store,
              materials,
              monitoringStore: foundation.monitoringStore,
              authorize: authorizeDownstream,
            }))(task, manifest, reader),
    });
    acceptance.bind(
      createDeploymentAcceptanceRoutesV1({
        resultStore: identification.compositions.candidate.adapter,
        artifactStore,
        authorizeDownstream,
      }),
    );
    const siteReader = new SingleBindingV1("recommendation.site-context");
    const readCandidateSet = (input) => siteReader.useMethod("readCandidateSet", input);
    const persistArtifact = createDeploymentAgentArtifactWriterV1({
      authorizationScope,
      artifactStore,
      readCandidateSet,
    });
    const projects = new Map(
      config.projectBindings.map(({ projectId }) => [
        projectId,
        policies.resolveProject(projectId),
      ]),
    );
    const siteBindings = config.projectBindings.flatMap(({ projectId, siteContextBindings }) =>
      siteContextBindings.map((binding) => ({ projectId, ...binding })),
    );
    const commonAgent = { tasks, resolveProject: policies.resolveProject, authorizeDownstream };
    const cleaningModelStep = withDataCleaningModelStep({
      policy: projects.values().next().value.policies.cleaning,
      persistArtifact,
      loadFrozenInput: identification.compositions.cleaning.store.loadFrozenInput.bind(
        identification.compositions.cleaning.store,
      ),
      readObservation: (task, artifactRef) =>
        identification.compositions.cleaning.store.readModelObservation(task, artifactRef),
    });
    const innerSteps = {
      "data-cleaning": cleaningModelStep,
      "knowledge-authoring": identification.compositions.knowledge.modelStep,
      "retrieval-review": identification.compositions.context.modelStep,
      ...(projectRules.ready ? { "project-rule-compilation": projectRules.modelStep } : {}),
      ...(ruleFacts.ready ? { "rule-fact-extraction": ruleFacts } : {}),
    };
    const registeredWorkflowSteps = registerWorkflowModelStepsV1(innerSteps);
    const innerModelStep = Object.fromEntries(
      ["renderModelStep", "interpretModelStep"].map((method) => [
        method,
        (...args) => {
          const task = method === "renderModelStep" ? args[0] : args[1];
          return authorizationScope.runTask(task, () => registeredWorkflowSteps[method](...args));
        },
      ]),
    );
    const assessment = createDeploymentAssessmentV1({
      ruleFacts: () => ruleFacts,
      foundation,
      projectRules,
      registry,
      checkpointer: foundation.checkpointer,
      resolveDeploymentPolicies: policies,
      basis: scoring.basis,
      configuration: scoring.configuration,
      review,
      approval,
      runStart: { startRun: (command) => workflowHost.graph("risk-flow").startRun(command) },
      workflowAdapter,
      riskInputFacts: foundation.riskInputFacts,
      identificationRead: identification.api.riskIdentificationRead,
      governance: identification.api.knowledgeModeling,
      routeDecisions: {
        readRouteDecision: (...args) => routeDecisions.useMethod("readRouteDecision", ...args),
        readRouteDecisionByRef: (...args) =>
          routeDecisions.useMethod("readRouteDecisionByRef", ...args),
        readRouteDecisionRefsForRecommendations: (...args) =>
          routeDecisions.useMethod("readRouteDecisionRefsForRecommendations", ...args),
      },
      taskAuthorization: createDeploymentRecommendationTaskAuthorizationV1(authorizeDownstream),
      measureReleaseReader: scoring.measureReleaseReader,
      recommendationAgent: createDeploymentRecommendationAgentV1({
        ...commonAgent,
        readArtifactManifest: foundation.readArtifactManifest,
        policyCatalog: policies.reader,
        readCandidateSet,
        siteBindings,
        siteContextReader: { read: (...args) => siteReader.useMethod("read", ...args) },
      }),
      calibrationAgent: createDeploymentCalibrationAgentV1({
        ...commonAgent,
        readArtifactManifest: foundation.readArtifactManifest,
      }),
      calibrationTaskPort: createDeploymentCalibrationTaskPortV1({
        artifactStore,
        access,
        policyCatalog: policies.reader,
      }),
      policies: createDeploymentAssessmentGraphPoliciesV1({
        projects,
        basis: scoring.basis,
        configuration: scoring.configuration,
        authorizeDownstream,
      }),
      authorizeDownstream,
      runtimeAuthorization,
      siteBindings,
      persistArtifact,
      innerModelStep,
    });
    siteReader.bind({
      ...assessment.readers.siteContext,
      read: assessment.readers.siteContext.read.bind(assessment.readers.siteContext),
      readCandidateSet: assessment.compositions.recommendation.readMeasureCandidateSet.bind(
        assessment.compositions.recommendation,
      ),
    });
    const humans = new Map();
    for (const binding of config.projectBindings) {
      const projectRoute = new SingleBindingV1(`C41:${binding.projectId}`);
      humans.set(
        binding.projectId,
        createDeploymentHumanDecisionFeedbackV1({
          foundation,
          approval,
          authorizeDownstream,
          routeDecisionsBinding: projectRoute,
          assessmentProof: assessment.compositions.riskAssessment,
          recommendationForCandidate: assessment.compositions.recommendation,
          responseLifecycle: assessment.compositions.responseLifecycle,
          responseContext: assessment.readers.responseContext,
          resolveFeedbackPolicies: async (input) => {
            const authorization = await authorizeDownstream({
              projectId: input.projectId,
              actorId: input.authorization.actorId,
              branch: "knowledge-modeling.assessment-basis",
              invocationId: `${input.requestId}:feedback-policy`,
            });
            const result = await scoring.configuration.resolveConfigurationSet({
              requestId: `${input.requestId}:feedback-policy`,
              idempotencyKey: `${input.requestId}:feedback-policy`,
              projectId: input.projectId,
              actorId: authorization.actorId,
              requestedAt: input.requestedAt,
              authorization,
              requiredAt: input.requestedAt,
              asOfRecordedAt: input.requestedAt,
              purpose: "deviation",
            });
            if (result.kind !== "succeeded") return undefined;
            const member = result.configurationSet.members.find(
              (member) => member.definitionType === "deviation-policy",
            );
            const calibrationAgentPolicyRef = policies.resolveProject(input.projectId).policies
              .calibration?.policyRef;
            return member === undefined || calibrationAgentPolicyRef === undefined
              ? undefined
              : { deviationPolicyRef: member.releaseRef.reference, calibrationAgentPolicyRef };
          },
          workflowStartControl: {
            graphVersion: binding.graphVersions.riskFlow,
            retryPolicyRef: binding.policyRefs.retry,
          },
        }),
      );
    }
    const humanFor = (projectId) => {
      const value = humans.get(projectId);
      if (value === undefined) throw new TypeError("DEPLOYMENT_HUMAN_PROJECT_BINDING_MISSING");
      return value;
    };
    const humanDecisionFeedback = {
      record: (command) => humanFor(command.projectId).humanDecisionFeedback.record(command),
      verifyHumanDecisionCommitted: (query) =>
        humanFor(query.projectId).humanDecisionProof.verifyHumanDecisionCommitted(query),
      readRouteDecision: (query) =>
        humanFor(query.projectId).routeDecisions.readRouteDecision(query),
      readRouteDecisionByRef: (query) =>
        humanFor(query.projectId).routeDecisions.readRouteDecisionByRef(query),
      readRouteDecisionRefsForRecommendations: (query) =>
        humanFor(query.projectId).routeDecisions.readRouteDecisionRefsForRecommendations(query),
    };
    routeDecisions.bind(humanDecisionFeedback);
    const workflowHost = new WorkflowHostV1();
    workflowHost.register({
      id: "identification",
      entry: identification.compositions.graph.runtime,
    });
    workflowHost.register({ id: "assessment", entry: assessment.compositions.graph.runtime });
    if (projectRules.ready)
      workflowHost.register({ id: "rule-compilation", entry: projectRules.workflowPort });
    const riskFlow = createDeploymentRiskFlowV1({
      ...(projectRules.ready
        ? { projectRuleCompilation: workflowHost.graph("rule-compilation") }
        : {}),
      foundation,
      workflowGovernance: foundation.workflowGovernance,
      checkpointer: foundation.checkpointer,
      resolveDeploymentPolicies: policies,
      identificationRuntime: workflowHost.graph("identification"),
      assessmentRuntime: workflowHost.graph("assessment"),
      riskSpatialPairing: createDeploymentRiskSpatialPairingV1({
        riskInputFacts: foundation.riskInputFacts,
        authorizeDownstream,
      }),
      runtimeAuthorization,
      humanDecisionProof: humanDecisionFeedback,
      identificationPreparation: {
        async read({ spatialScopeRefs, sourceVersionRefs, ...request }) {
          const authorization = await authorizeDownstream({
            projectId: request.projectId,
            actorId: request.actorId,
            invocationId: request.requestId,
            branch: "engineering-data.evidence-access",
            requestedSpatialScopeRefs: spatialScopeRefs,
            requestedSourceVersionRefs: sourceVersionRefs,
          });
          const result = await identification.compositions.cleaning.store.readExactPreparation({
            ...request,
            authorization,
          });
          return result.kind === "ok"
            ? { kind: "ok", snapshot: result.snapshot }
            : { kind: "error", retryable: result.error.retryable === true };
        },
      },
    });
    workflowHost.register({ id: "risk-flow", entry: riskFlow.api.workflow });
    for (const human of humans.values())
      human.bindC30({
        workflow: workflowHost.graph("risk-flow"),
        bindingProof: workflowAdapter.bindingProof,
        runCompletionProof: workflowAdapter.runCompletionProof,
      });
    checkpoint.bind(createDeploymentCheckpointValidatorV1({ policies }));
    identification.assertReady();
    scoring.assertReady();
    assessment.assertReady();
    return {
      foundation,
      policies,
      registry,
      tasks,
      review,
      approval,
      workflowAdapter,
      workflowHost,
      consumer,
      modelGateway,
      identification,
      assessment,
      scoring,
      riskFlow,
      projectRules,
      ruleFacts,
      materials,
      humanDecisionFeedback,
      persistArtifact,
      async close() {
        try {
          await consumer.close();
        } finally {
          await foundation.close();
        }
      },
    };
  } catch (error) {
    await consumer?.close().catch(() => undefined);
    await foundation.close().catch(() => undefined);
    throw error;
  }
};

const resumeTaskParentV1 = async (
  host,
  { projectId, actorId, authorizationContextRef, childRunRef, cause, identity, expectedParentId },
) => {
  const { foundation, assessment, riskFlow } = host;
  const source = await foundation.access.readDeploymentAuthorizationSource({
    projectId,
    actorId,
    authorizationContextRef,
  });
  if (source === undefined) throw new TypeError("ASSESSMENT_SCORING_RESUME_SOURCE_MISSING");
  return foundation.authorizationScope.run(
    {
      authorization: source.context,
      causalRunRef: source.context.causalRunRef ?? childRunRef,
    },
    async () => {
      const invocationId = `${identity}:read`;
      const authorization = await foundation.authorizationScope.authorizeCurrent({
        projectId,
        actorId,
        branch: "workflow.resume-run",
        invocationId,
      });
      const read = {
        projectId,
        actorId,
        requestedAt: new Date().toISOString(),
        invocationId,
        authorization,
      };
      const registration = assessment.compositions.graph.registrationStore;
      const factFailure =
        cause.kind === "agent-task-failed" &&
        cause.agentTaskRef.taskType === "rule-fact-extraction";
      const parent = factFailure
        ? await host.workflowAdapter.readEventParentRun({
            ...read,
            identificationRunRef: childRunRef,
          })
        : (
            await registration.readLatestRunState({
              ...read,
              runId: childRunRef.reference.entityId,
            })
          )?.state.parentRunRef;
      if (factFailure && parent?.reference.entityId !== expectedParentId) return;
      if (!parent) throw new TypeError("AGENT_TASK_PARENT_MISSING");
      const latest = await registration.readLatestRunState({
        ...read,
        runId: parent.reference.entityId,
      });
      if (latest === undefined) throw new TypeError("AGENT_TASK_PARENT_PENDING");
      if (["completed", "cancelled", "terminal-failure"].includes(latest.state.status)) return;
      const waiting = latest.state.lastWaitingRef;
      if (
        cause.kind === "review-resolved"
          ? waiting?.kind !== "approval"
          : waiting?.kind !== "agent-task"
      )
        return;
      if (cause.kind !== "review-resolved") {
        const taskRef =
          cause.kind === "agent-task-completed"
            ? cause.agentTaskResultRef.agentTaskRef
            : cause.agentTaskRef;
        if (!isDeepStrictEqual(waiting.agentTaskRef, taskRef)) return;
      } else if (!isDeepStrictEqual(waiting.approvalSubmissionRef, cause.approvalSubmissionRef))
        return;
      const commandId = `${identity}:resume`;
      const resumeAuthorization = await foundation.authorizationScope.authorizeCurrent({
        projectId,
        actorId,
        branch: "workflow.resume-run",
        invocationId: commandId,
        causalRunRef: parent,
      });
      await foundation.authorizationScope.run(
        { authorization: resumeAuthorization, causalRunRef: parent },
        () =>
          riskFlow.api.workflow.resumeRun({
            kind: "resume-run",
            commandId,
            idempotencyKey: commandId,
            projectId,
            actorId,
            issuedAt: new Date().toISOString(),
            authorization: resumeAuthorization,
            payload: {
              workflowRunRef: parent,
              expectedStateVersion: latest.state.runVersionId,
              resumeCause: cause,
            },
          }),
      );
    },
  );
};

/** 所有任务共用原 runner，任务终态的领域恢复仍由宿主负责。 */
export const createDeploymentAgentRunnerV1 = (host) => {
  const { foundation, registry, tasks, modelGateway, assessment, identification, persistArtifact } =
    host;
  let assessmentAfterRunId;
  let factAfterRunId;
  const settleTask = async (task, expectedParentId) => {
    if (
      task.envelope.taskType === "rule-fact-extraction"
        ? task.state.status !== "terminal-failure"
        : task.envelope.taskType === "calibration-suggestion"
          ? task.state.status !== "completed"
          : task.envelope.taskType !== "assessment-scoring" ||
            !["completed", "terminal-failure", "cancelled"].includes(task.state.status)
    )
      return;
    const cause =
      task.state.status === "completed"
        ? { kind: "agent-task-completed", agentTaskResultRef: task.state.resultRef }
        : { kind: "agent-task-failed", agentTaskRef: task.envelope.agentTaskRef };
    await resumeTaskParentV1(host, {
      projectId: task.envelope.projectId,
      actorId: task.envelope.actorId,
      authorizationContextRef: task.envelope.authorization.authorizationContextRef,
      childRunRef: task.envelope.parentRunRef,
      expectedParentId,
      cause,
      identity: `${task.envelope.agentTaskRef.reference.entityId}:settled`,
    });
  };
  const existingModelStep = assessment.modelStep;
  let modelContextLimits;
  const modelContextLimitFor = (reference) =>
    (modelContextLimits ??= createDeploymentModelContextLimitsV1(foundation.config))(reference);
  const runner = createAgentRuntimeRunner({
    store: tasks,
    registry,
    readWorkflowPrompt: foundation.workflowGovernance?.readTaskPrompt,
    workerId: foundation.config.instanceId,
    leaseDurationMs: foundation.config.worker.leaseTimeoutMs,
    maxConcurrentTasks: foundation.config.worker.maxConcurrency,
    modelGateway,
    artifactStore: foundation.artifactStore,
    readToolObservation: createDeploymentToolObservationReaderV1(foundation),
    resolveHarnessPolicy: (reference) => host.policies.reader.resolveHarnessPolicy(reference),
    modelContextLimits: modelContextLimitFor,
    renderModelStep: (task, ...args) =>
      task.envelope.taskType === "source-ingestion"
        ? host.sourceIngestionRuntime.modelStep.renderModelStep(task, ...args)
        : existingModelStep.renderModelStep(task, ...args),
    interpretModelStep: (response, task, ...args) =>
      task.envelope.taskType === "source-ingestion"
        ? host.sourceIngestionRuntime.modelStep.interpretModelStep(response, task, ...args)
        : existingModelStep.interpretModelStep(response, task, ...args),
    persistArtifact,
    runTask: foundation.authorizationScope.runTask,
    onAction: foundation.authorizationScope.setTaskAction,
  });
  return new KnowledgeAuthoringRunner({
    runner,
    settleAuthoringFailures: async (signal) => {
      signal?.throwIfAborted();
      if (host.projectRules?.ready) await host.projectRules.settle(signal);
      if (host.workflowAdapter?.listAssessmentAgentWaits !== undefined) {
        const waits = await host.workflowAdapter.listAssessmentAgentWaits({
          afterRunId: assessmentAfterRunId,
        });
        for (const wait of waits) {
          signal?.throwIfAborted();
          const task = await tasks.getTask(wait.agentTaskRef);
          if (
            task !== undefined &&
            task.envelope.projectId === wait.projectId &&
            task.envelope.parentRunRef.reference.entityId === wait.runId
          )
            await settleTask(task);
        }
        assessmentAfterRunId = waits.length === 50 ? waits.at(-1).runId : undefined;
      }
      if (host.workflowAdapter?.listIdentificationFactWaits) {
        const waits = await host.workflowAdapter.listIdentificationFactWaits({
          afterRunId: factAfterRunId,
        });
        for (const wait of waits) {
          signal?.throwIfAborted();
          const task = await tasks.getTask(wait.agentTaskRef);
          if (
            task?.envelope.projectId !== wait.projectId ||
            !isDeepStrictEqual(task.envelope.agentTaskRef, wait.agentTaskRef)
          )
            continue;
          try {
            await settleTask(task, wait.runId);
          } catch (error) {
            signal?.throwIfAborted();
            process.emitWarning("Identification fact settlement failed for " + wait.runId, {
              code: error?.details?.code ?? "IDENTIFICATION_FACT_SETTLEMENT_FAILED",
            });
          }
        }
        factAfterRunId = waits.length === 50 ? waits.at(-1).runId : undefined;
      }
      const result = await identification.compositions.knowledge.adapter.settleAuthoringFailures(
        async (input, operation) => {
          signal?.throwIfAborted();
          const task = await tasks.getTask(input.taskRef);
          if (
            task === undefined ||
            !isDeepStrictEqual(task.envelope.agentTaskRef, input.taskRef) ||
            task.envelope.projectId !== input.projectId ||
            task.envelope.actorId !== input.actorId ||
            task.envelope.authorization.projectId !== input.projectId ||
            task.envelope.authorization.actorId !== input.actorId
          )
            throw new TypeError("DEPLOYMENT_KNOWLEDGE_FAILURE_SOURCE_INVALID");
          return foundation.authorizationScope.run(
            {
              authorization: task.envelope.authorization,
              causalRunRef: task.envelope.parentRunRef,
            },
            operation,
          );
        },
      );
      signal?.throwIfAborted();
      return result;
    },
  });
};

export const createDeploymentOutboxDispatchV1 = (host) => {
  const { foundation, identification, assessment, riskFlow, workflowAdapter, consumer } = host;
  const riskFlowConsumer = createDeploymentRiskFlowEventConsumerV1({
    consumer,
    adapter: workflowAdapter,
    eventRuntime: riskFlow.eventRuntime,
    authorizationScope: foundation.authorizationScope,
    access: foundation.access,
  });
  const registry = new OutboxDispatchRegistryV1();
  if (host.materials?.sourceImpacts) {
    const consumeSourceImpact = createProjectRuleSourceImpactConsumerV1({
      consumer,
      store: host.materials.sourceImpacts,
    });
    for (const eventType of [
      "materials.material-catalog-changed.v1",
      "materials.material-adoption-changed.v1",
      "materials.material-publication-changed.v1",
      "materials.material-parse-corrected.v1",
      "knowledge.structured-scoring-rule-published.v1",
    ])
      registry.register(eventType, "project-rule-source-impact", (event) =>
        consumeSourceImpact(event),
      );
  }
  registry.register("engineering.source-import-processing-requested.v1", "source-import", (event) =>
    host.sourceImports.consume(event),
  );
  registry.register("engineering.monitoring-import-requested.v1", "monitoring-import", (event) =>
    host.monitoringWorkspace.consume(event),
  );
  const bind = (eventType, name, operation) =>
    registry.register(eventType, name, (event, context) =>
      foundation.authorizationScope.runEvent(
        event,
        async (source) => {
          context.signal?.throwIfAborted();
          return ConsumerResultV1Schema.parse(await operation(event, source, context));
        },
        identification.compositions?.graph.registrationStore,
      ),
    );
  bind("knowledge.identification-basis-published.v1", "projection", async (event) => {
    const outcome = await identification.worker.handlers[event.eventType](event);
    if (outcome.kind !== "projected") throw new TypeError("DEPLOYMENT_PROJECTION_NOT_CONSUMED");
    return outcome.consumer;
  });
  bind(
    "materials.material-index-requested.v1",
    "materials-publication-retrieval-projection.v1",
    async (event) => {
      const handler = identification.worker.handlers[event.eventType];
      if (!handler) throw new TypeError("DEPLOYMENT_PUBLIC_RETRIEVAL_NOT_READY");
      const outcome = await handler(event);
      if (outcome.kind !== "projected") throw new TypeError("DEPLOYMENT_PROJECTION_NOT_CONSUMED");
      return outcome.consumer;
    },
  );
  bind("approval.decided.v1", "identification-recovery", async (event) => {
    const { approvalSubmissionRef, approvalDecisionRef, resumeRunRef } = event.payload;
    if (approvalSubmissionRef.approvalPoint === "identification-acceptance")
      return identification.worker.handlers[event.eventType](event);
    if (approvalSubmissionRef.approvalPoint === "scoring-acceptance") {
      if (!resumeRunRef) throw new TypeError("ASSESSMENT_SCORING_PARENT_MISSING");
      const proof = await host.approval.readDecisionForSubmission(
        event.projectId,
        approvalSubmissionRef,
        resumeRunRef,
      );
      if (!proof || !isDeepStrictEqual(proof.approvalDecisionRef, approvalDecisionRef))
        throw new TypeError("ASSESSMENT_SCORING_DECISION_PENDING");
      await resumeTaskParentV1(host, {
        projectId: event.projectId,
        actorId: proof.decidedByActorId,
        authorizationContextRef: proof.authorizationContextRef,
        childRunRef: resumeRunRef,
        cause: {
          kind: "review-resolved",
          approvalSubmissionRef: approvalWaitingRefV1(approvalSubmissionRef),
          approvalDecisionRef,
        },
        identity: `${event.eventId}:scoring`,
      });
    }
    return consumer.consume("identification-recovery", event, async () => ({
      resultRef: approvalDecisionRef,
    }));
  });
  bind("warning.warning-recorded.v1", "warning-notification", (event) =>
    consumeWarningRecordedForInAppNotification(
      { consumer, writer: assessment.compositions.warning },
      event,
    ),
  );
  for (const eventType of ["engineering.inputs-ready.v1", "identification.risk-record-accepted.v1"])
    bind(eventType, "risk-flow", riskFlowConsumer);
  return registry.assertReady();
};

/** Agent 与事件独立有限轮询；长模型调用不占用待投递事件租约。 */
export const createDeploymentWorkerV1 = async (input) => {
  if (input.config.projectBindings.length === 0) {
    let taskStore;
    const policies =
      input.policies ??
      (input.config.sourceIngestionBindings?.length ||
      input.config.governancePreparationBindings?.length
        ? await loadDeploymentPoliciesV1(input.config)
        : undefined);
    const preparationHost = input.config.governancePreparationBindings?.length
      ? await createDeploymentGovernanceFoundationV1({
          input: { ...input, policies },
          createFoundation: createDeploymentFoundationV1,
          createScoring: createDeploymentScoringGovernanceV1,
          createAuthorization: createDeploymentIdentificationAuthorizationV1,
        })
      : undefined;
    const preparation = preparationHost?.preparation;
    const foundation =
      preparationHost?.foundation ??
      (await createDeploymentFoundationV1({
        ...input,
        role: "api",
        downstreamAuthorizationPolicy: policies?.downstreamAuthorization,
        registeredTaskReader: (...args) => taskStore?.getTask(...args),
      }));
    const { sourceImports, monitoringWorkspace, sourceIngestion, sourceIngestionRuntime } =
      createDeploymentDocumentWorkspaceV1(foundation, {
        secrets: input.secrets,
        policies,
        registry: preparation?.registry,
        tasks: preparation?.tasks,
      });
    taskStore = sourceIngestionRuntime.tasks;
    let modelContextLimits;
    const modelContextLimitFor = (reference) =>
      (modelContextLimits ??= createDeploymentModelContextLimitsV1(input.config))(reference);
    const agentRunner =
      input.config.sourceIngestionBindings?.length || preparation?.cleaningEnabled
        ? createAgentRuntimeRunner({
            store: taskStore,
            registry: sourceIngestionRuntime.registry,
            readWorkflowPrompt: foundation.workflowGovernance?.readTaskPrompt,
            workerId: input.config.instanceId,
            leaseDurationMs: input.config.worker.leaseTimeoutMs,
            maxConcurrentTasks: input.config.worker.maxConcurrency,
            modelGateway: createDeploymentModelGatewayV1({
              capacityPool:
                Number(input.finalMigrationVersion) >= 81 ? foundation.runtime.pool : undefined,
              config: input.config,
              secrets: input.secrets,
              access: foundation.access,
              artifactStore: foundation.artifactStore,
              readArtifactManifest: foundation.readArtifactManifest,
            }),
            artifactStore: foundation.artifactStore,
            readToolObservation: createDeploymentToolObservationReaderV1(foundation),
            ...(policies === undefined
              ? {}
              : {
                  resolveHarnessPolicy: (reference) =>
                    policies.reader.resolveHarnessPolicy(reference),
                }),
            modelContextLimits: modelContextLimitFor,
            ...(preparation
              ? preparation.modelStep(sourceIngestionRuntime.modelStep)
              : sourceIngestionRuntime.modelStep),
            persistArtifact:
              preparation?.persistArtifact ??
              ((value) => sourceIngestion.persistAgentArtifact(value)),
            ...(preparation
              ? {
                  runTask: foundation.authorizationScope.runTask,
                  onAction: foundation.authorizationScope.setTaskAction,
                }
              : {}),
          })
        : undefined;
    const outbox = createPostgresOutbox(
      deploymentConnectionV1(input.config, input.secrets, "worker"),
    );
    const events = new WorkerLifecycleV1({
      pollMs: input.config.worker.pollMs,
      drainTimeoutMs: 180000,
      leaseTimeoutMs: 180000,
      poll: async () =>
        (
          await outbox.claimBatch({
            policy: input.config.outbox,
            leaseOwner: `${input.config.instanceId}:source-import`,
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
                ? monitoringWorkspace
                : sourceImports
            ).consume(claimed.event);
            signal.throwIfAborted();
            await outbox.acknowledge(lease);
          } catch (error) {
            if (signal.aborted || error?.code === "OUTBOX_LEASE_LOST") continue;
            try {
              await outbox.recordFailure({
                ...lease,
                policy: input.config.outbox,
                errorCode: error?.code ?? "DEPLOYMENT_EVENT_FAILED",
                diagnosticRef: error?.diagnosticRef ?? {
                  kind: "diagnostic-artifact",
                  reference: {
                    entityId: `deployment-event:${claimed.eventId}`,
                    versionId: claimed.leaseToken,
                  },
                },
              });
            } catch (failure) {
              if (failure?.code !== "OUTBOX_LEASE_LOST") throw failure;
            }
          }
        }
      },
    });
    const jobs = new WorkerLifecycleV1({
      pollMs: input.config.worker.pollMs,
      drainTimeoutMs: 180000,
      leaseTimeoutMs: 180000,
      poll: async () => true,
      dispatch: async () => {
        const result = await sourceImports.runOnce();
        await sourceIngestion.runOnce();
        await monitoringWorkspace.runOnce();
        return result;
      },
    });
    const agents = agentRunner
      ? new WorkerLifecycleV1({
          pollMs: input.config.worker.pollMs,
          drainTimeoutMs: input.config.worker.drainTimeoutMs,
          leaseTimeoutMs: input.config.worker.leaseTimeoutMs,
          poll: async () => true,
          dispatch: async () => agentRunner.runOnce(),
        })
      : undefined;
    let closed = false;
    return {
      capability: "source-processing",
      foundation,
      preparation,
      agents,
      sourceImports,
      monitoringWorkspace,
      events,
      sourceJobs: jobs,
      start() {
        if (closed) throw new TypeError("DEPLOYMENT_WORKER_CLOSED");
        events.start();
        jobs.start();
        agents?.start();
      },
      runOnce() {
        if (closed) throw new TypeError("DEPLOYMENT_WORKER_CLOSED");
        return Promise.all([events.runOnce(), jobs.runOnce(), agents?.runOnce()]);
      },
      async close() {
        if (closed) return { settled: true, remaining: 0 };
        const outcomes = await Promise.all([
          events.stop(),
          jobs.stop(),
          ...(agents ? [agents.stop()] : []),
        ]);
        if (outcomes.some(({ settled }) => !settled))
          return {
            settled: false,
            remaining: outcomes.reduce((count, result) => count + result.remaining, 0),
          };
        await outbox.close();
        await foundation.close();
        closed = true;
        return { settled: true, remaining: 0 };
      },
    };
  }
  const host = await createDeploymentGraphsV1({ ...input, role: "worker" });
  let outbox;
  try {
    const { config } = host.foundation;
    Object.assign(
      host,
      createDeploymentDocumentWorkspaceV1(host.foundation, {
        secrets: input.secrets,
        policies: host.policies,
        registry: host.registry,
        tasks: host.tasks,
      }),
    );
    const registry = createDeploymentOutboxDispatchV1(host);
    outbox = createPostgresOutbox(deploymentConnectionV1(config, input.secrets, "worker"));
    const runner = createDeploymentAgentRunnerV1(host);
    return createDeploymentWorkerRuntimeV1({ host, outbox, runner, registry });
  } catch (error) {
    await outbox?.close().catch(() => undefined);
    await host.close().catch(() => undefined);
    throw error;
  }
};

export const createDeploymentWorkerRuntimeV1 = ({ host, outbox, runner, registry }) => {
  const { config } = host.foundation;
  registry.assertReady();
  const lifecycleOptions = {
    pollMs: config.worker.pollMs,
    drainTimeoutMs: config.worker.drainTimeoutMs,
    leaseTimeoutMs: config.worker.leaseTimeoutMs,
  };
  const agents = new WorkerLifecycleV1({
    ...lifecycleOptions,
    poll: async () => true,
    dispatch: (_, { signal }) => runner.runOnce(signal),
  });
  const events = new WorkerLifecycleV1({
    ...lifecycleOptions,
    poll: async ({ signal }) => {
      signal.throwIfAborted();
      return (await outbox.claimBatch({ policy: config.outbox, leaseOwner: config.instanceId }))
        .events;
    },
    dispatch: async (batch, { signal }) => {
      let next = 0;
      let processed = 0;
      const worker = async () => {
        while (next < batch.length && !signal.aborted) {
          const claimed = batch[next++];
          const lease = {
            eventId: claimed.eventId,
            leaseOwner: claimed.leaseOwner,
            leaseToken: claimed.leaseToken,
          };
          if (Date.parse(claimed.leaseUntil) <= Date.now()) continue;
          try {
            const result = await registry.dispatch(claimed.event, { signal });
            signal.throwIfAborted();
            if (result.status !== "acknowledged")
              throw new TypeError("DEPLOYMENT_CONSUMER_RECEIPT_MISSING");
            await outbox.acknowledge(lease);
            processed += 1;
          } catch (error) {
            if (signal.aborted || error?.code === "OUTBOX_LEASE_LOST") continue;
            const errorCode =
              error instanceof UnknownOutboxEventError
                ? "UNKNOWN_OUTBOX_EVENT"
                : (error?.code ?? "DEPLOYMENT_EVENT_FAILED");
            try {
              await outbox.recordFailure({
                ...lease,
                policy: config.outbox,
                errorCode,
                diagnosticRef: error?.diagnosticRef ?? {
                  kind: "diagnostic-artifact",
                  reference: {
                    entityId: `deployment-event:${claimed.eventId}`,
                    versionId: claimed.leaseToken,
                  },
                },
              });
            } catch (failure) {
              if (failure?.code !== "OUTBOX_LEASE_LOST") throw failure;
            }
            if (error instanceof UnknownOutboxEventError) throw error;
          }
        }
      };
      await Promise.all(
        Array.from({ length: Math.min(config.worker.maxConcurrency, batch.length) }, worker),
      );
      return processed;
    },
  });
  const sourceJobs =
    host.sourceImports === undefined
      ? undefined
      : new WorkerLifecycleV1({
          ...lifecycleOptions,
          drainTimeoutMs: 180000,
          leaseTimeoutMs: 180000,
          poll: async () => true,
          dispatch: async () => {
            const result = await host.sourceImports.runOnce();
            await host.sourceIngestion?.runOnce();
            await host.monitoringWorkspace?.runOnce();
            return result;
          },
        });
  let closed = false;
  return {
    host,
    registry,
    runner,
    agents,
    events,
    sourceJobs,
    start() {
      if (closed) throw new TypeError("DEPLOYMENT_WORKER_CLOSED");
      registry.assertReady();
      agents.start();
      events.start();
      sourceJobs?.start();
    },
    async runOnce() {
      if (closed) throw new TypeError("DEPLOYMENT_WORKER_CLOSED");
      return Promise.all([agents.runOnce(), events.runOnce(), sourceJobs?.runOnce()]);
    },
    async close() {
      if (closed) return { settled: true, remaining: 0 };
      const outcomes = await Promise.all([
        agents.stop(),
        events.stop(),
        ...(sourceJobs ? [sourceJobs.stop()] : []),
      ]);
      if (outcomes.some(({ settled }) => !settled))
        return {
          settled: false,
          remaining: outcomes.reduce((count, result) => count + result.remaining, 0),
        };
      await outbox.close();
      await host.close();
      closed = true;
      return { settled: true, remaining: 0 };
    },
  };
};

/** 系统查询只观察实际服务及登记版本；端点探针不执行推理。 */
export const createDeploymentSystemOperationsV1 = (options) => {
  const { foundation, registry, secrets } = options;
  return {
    async probe(componentId, signal) {
      signal.throwIfAborted();
      if (componentId === "api")
        return { status: options.app.server.listening ? "available" : "unavailable" };
      if (componentId === "postgresql") {
        await foundation.runtime.pool.query({ text: "SELECT 1", query_timeout: 1_500 });
      } else if (componentId === "artifact-store") {
        const root = foundation.config.localRoots.artifactRoot;
        await assertControlledPathV1(dirname(root), root);
        if (!(await lstat(root)).isDirectory()) return { status: "unavailable" };
        await accessFile(root, constants.R_OK | constants.W_OK);
      } else if (componentId === "model-gateway") {
        for (const { backend, config } of foundation.config.models) {
          const path =
            backend === "llamacpp"
              ? "/health"
              : config.protocol === "ollama-embed"
                ? "/api/version"
                : "/models";
          const endpoint =
            backend === "network-api" && config.protocol === "openai-chat"
              ? `${config.baseUrl.replace(/\/$/, "")}${path}`
              : new globalThis.URL(path, config.baseUrl);
          const response = await globalThis.fetch(endpoint, {
            signal,
            redirect: "error",
            ...(config.protocol === "openai-chat"
              ? { headers: { Authorization: `Bearer ${secrets[config.credentialRef]}` } }
              : {}),
          });
          await response.body?.cancel();
          if (!response.ok)
            return { status: "unavailable", reasonCode: "MODEL_ENDPOINT_UNAVAILABLE" };
        }
      } else {
        throw new TypeError("DEPLOYMENT_HEALTH_COMPONENT_UNSUPPORTED");
      }
      signal.throwIfAborted();
      return { status: "available" };
    },
    async readModelVersions({ signal }) {
      signal.throwIfAborted();
      return registry.values().map(({ metadata, budgetPolicy }) => {
        const model = foundation.config.models.find(({ config }) =>
          sameRef(config.deploymentRef, budgetPolicy.modelDeploymentRef),
        )?.config;
        if (model === undefined) throw new TypeError("DEPLOYMENT_MODEL_VERSION_BINDING_MISSING");
        return {
          taskType: metadata.taskType,
          deploymentRef: model.deploymentRef,
          modelVersionRef: model.modelVersionRef,
          ...(model.serverBuildRef === undefined ? {} : { serverBuildRef: model.serverBuildRef }),
          promptTemplateRef: budgetPolicy.promptTemplateRef,
          toolPolicyRef: budgetPolicy.toolPolicyRef,
          budgetPolicyRef: budgetPolicy.policyRef,
          supportedTriggerModes: [...metadata.supportedTriggerModes],
        };
      });
    },
  };
};

/** 构造与监听分开；完整真实端口及请求来源作用域就绪后才能显式 listen。 */
export const createDeploymentDocumentWorkspaceV1 = (foundation, agentOptions = {}) => {
  const { access, artifactStore, config } = foundation;
  const materialServices =
    agentOptions.materials ??
    createDeploymentMaterialsV1({ foundation, secrets: agentOptions.secrets });
  const materials = new MaterialCatalogServiceV1(
    new PostgresMaterialCatalogWriterV1({
      transactions: foundation.transactionUnit,
      artifacts: foundation.referenceGuard,
      access,
    }),
    access,
  );
  const upload = new SourceFileUploadServiceV1({
    access,
    artifactStore,
    source: foundation.contextSource,
  });
  const processing = new SourceProcessingServiceV1({
    access,
    source: foundation.contextSource,
    converter: foundation.documentConverter,
    artifactStore,
    readManifest: foundation.readArtifactManifest,
    conversionPolicyRef: config.documentConversion.resourcePolicy.policyRef,
    qualityPolicyRef: config.documentConversion.qualityPolicyRef,
    converterDeploymentRef: config.documentConversion.converterDeploymentRef,
    mineruConfigured: config.documentConversion.mineru !== null,
  });
  const sourceDocuments = new SourceDocumentReaderV1({
    db: foundation.runtime.db,
    access,
    source: foundation.contextSource,
    artifactStore,
    readManifest: foundation.readArtifactManifest,
    converter: foundation.documentConverter,
    ruleUsage: new PostgresProjectRuleSourceUsageReaderV1({ db: foundation.runtime.db, access }),
  });
  let sourceImports;
  const ingestion = createDeploymentSourceIngestionV1({
    foundation,
    ...agentOptions,
    upload,
    processing,
    getDraft: (...args) => sourceImports.getDraft(...args),
  });
  sourceImports = new SourceImportServiceV1({
    materials: {
      store: materialServices.store,
      catalog: materialServices.catalog,
      convert: materialServices.conversion.convert,
    },
    db: foundation.runtime.db,
    transactionUnit: foundation.transactionUnit,
    access,
    artifactStore,
    parseDraft: ingestion.parseDraft,
    onDraftBatchParsed: ingestion.onDraftBatchParsed,
    conversionRefs: {
      conversionPolicyRef: config.documentConversion.resourcePolicy.policyRef,
      qualityPolicyRef: config.documentConversion.qualityPolicyRef,
      converterDeploymentRef: config.documentConversion.converterDeploymentRef,
    },
    register: (request) => upload.registerFromArtifact(request),
    parse: async (request) => {
      const result = await processing.parseAuthorized(request);
      if (result.kind === "failed") throw result.error;
      if (result.kind !== "succeeded") throw new TypeError("SOURCE_PARSE_NOT_COMPLETED");
    },
    authorizeWork: async (request) => {
      const scopes = request.metadata.spatialScopeRef
        ? [
            await access.readCurrentSpatialScopeRef(
              request.projectId,
              request.metadata.spatialScopeRef.reference.entityId,
            ),
          ]
        : [];
      if (scopes.some((scope) => !scope)) throw new TypeError("SOURCE_SCOPE_UNAVAILABLE");
      return (
        await access.authorizeSourceImportWork({
          projectId: request.projectId,
          batchId: request.batchId,
          itemId: request.itemId,
          jobId: request.jobId,
          invocationId: request.commandId,
          branch: "engineering-data.register-source-delivery",
          requestedSpatialScopeRefs: scopes,
          requestedSourceVersionRefs: request.sourceVersionRef ? [request.sourceVersionRef] : [],
        })
      ).context;
    },
    revise: async (request) => {
      if (request.payload.kind !== "revise-source") throw new TypeError("CONTRACT_INVALID");
      const ref = request.payload.sourceVersionRef;
      const resolved = await sourceDocuments.read({
        projectId: request.projectId,
        sessionToken: request.sessionToken,
        queryId: `${request.commandId}:metadata`,
        requestedAt: request.issuedAt,
        payload: { kind: "metadata", sourceVersionRef: ref },
      });
      if (resolved.result.kind !== "metadata") throw new TypeError("CONTRACT_INVALID");
      await materials.execute({
        principal: { sessionToken: request.sessionToken },
        ownerScope: { kind: "project", projectId: request.projectId },
        command: {
          schemaVersion: "1",
          commandId: request.commandId,
          idempotencyKey: request.idempotencyKey,
          issuedAt: request.issuedAt,
          action: {
            kind: "revise-metadata",
            materialId: resolved.result.item.sourceItemId,
            expectedRevision: request.payload.expectedRevision,
            metadata: request.payload.metadata,
          },
        },
      });
      return ref;
    },
  });
  const monitoringWorkspace = new MonitoringWorkspaceServiceV1({
    db: foundation.runtime.db,
    transactionUnit: foundation.transactionUnit,
    access,
    source: foundation.contextSource,
    converter: foundation.documentConverter,
    artifactStore,
    readManifest: foundation.readArtifactManifest,
    monitoring: foundation.monitoringStore,
    readPrepared: (request) => ingestion.sourceIngestion.readPrepared(request),
  });
  return {
    sourceImports,
    materialImports: sourceImports.materialImports,
    sourceDocuments,
    monitoringWorkspace,
    sourceIngestion: ingestion.sourceIngestion,
    sourceIngestionRuntime: ingestion,
  };
};

export const createDeploymentApiV1 = async (input) => {
  const administrationOnly = input.config.projectBindings.length === 0;
  if (administrationOnly && input.config.governancePreparationBindings?.length && !input.policies)
    input = { ...input, policies: await loadDeploymentPoliciesV1(input.config) };
  const host = administrationOnly
    ? await createDeploymentGovernanceFoundationV1({
        input,
        createFoundation: createDeploymentFoundationV1,
        createScoring: createDeploymentScoringGovernanceV1,
        createAuthorization: createDeploymentIdentificationAuthorizationV1,
      })
    : await createDeploymentGraphsV1({ ...input, role: "api" });
  const { foundation, identification, assessment, scoring, workflowAdapter } = host;
  const { access, artifactStore, authorizationScope, transactionUnit, config } = foundation;
  let app;
  try {
    const preparation =
      host.preparation ??
      createDeploymentGovernancePreparationV1({
        foundation,
        policies: host.policies ?? input.policies,
        createScoring: createDeploymentScoringGovernanceV1,
        authorization: config.governancePreparationBindings.length
          ? createDeploymentIdentificationAuthorizationV1({ access, authorizationScope })
          : undefined,
      });
    const materials =
      host.materials ?? createDeploymentMaterialsV1({ foundation, secrets: input.secrets });
    const sourceProcessing = new SourceProcessingServiceV1({
      access,
      source: foundation.contextSource,
      converter: foundation.documentConverter,
      artifactStore,
      readManifest: foundation.readArtifactManifest,
      conversionPolicyRef: config.documentConversion.resourcePolicy.policyRef,
      qualityPolicyRef: config.documentConversion.qualityPolicyRef,
      converterDeploymentRef: config.documentConversion.converterDeploymentRef,
      mineruConfigured: config.documentConversion.mineru !== null,
      ...(administrationOnly && !preparation?.cleaningEnabled
        ? {}
        : {
            cleaningPolicyRef: (projectId) =>
              administrationOnly
                ? config.governancePreparationBindings.find(
                    (binding) => binding.projectId === projectId && binding.enableSourcePreparation,
                  )?.policyRefs.cleaning
                : host.policies.resolveProject(projectId).policies.cleaning.policyRef,
            getTask: (ref) => (host.tasks ?? preparation.tasks).getTask(ref),
            readPreparationTask: (request) =>
              (identification ?? preparation).compositions.cleaning.store.readPreparationTask(
                request,
              ),
          }),
    });
    const basePorts = administrationOnly
      ? {
          ...createDeploymentBasicReadPortsV1(foundation).ports,
          sourceProcessing,
          engineeringDataRead: { read: (query) => foundation.contextSource.read(query) },
          unitMaintenance: (command) => foundation.contextSource.unitMaintenance(command),
          unitPreflight: (command) => foundation.contextSource.unitPreflight(command),
          sourceFileUpload: new SourceFileUploadServiceV1({
            access,
            source: foundation.contextSource,
            artifactStore,
          }),
          ...(config.sourceOriginal === undefined
            ? {}
            : {
                sourceOriginal: new SourceOriginalReaderV1({
                  access,
                  source: foundation.contextSource,
                  artifactStore,
                  readManifest: foundation.readArtifactManifest,
                  temporaryRoot: config.sourceOriginal.temporaryRoot,
                  policy: config.sourceOriginal,
                }),
              }),
          systemAdministration: access.systemAdministration,
          projectAccessPresentation: access.projectAccessPresentation,
          projectWorkspaceAccess: access.projectWorkspaceAccess,
          engineeringDataCatalog: createPostgresEngineeringDataCatalogAdapter({
            db: foundation.runtime.db,
            access,
            artifactStore,
            seriesObservations: createSeriesObservationsReader({
              access,
              monitoring: foundation.monitoringStore,
            }),
          }),
          engineeringWorkspace: createPostgresEngineeringWorkspaceAdapter({
            access,
            contextSource: foundation.contextSource,
            conversions: foundation.documentConverter,
            monitoring: foundation.monitoringStore,
          }),
        }
      : createDeploymentApiPortsV1({
          sourceProcessing,
          sourceFileUpload: new SourceFileUploadServiceV1({
            access,
            source: foundation.contextSource,
            artifactStore,
          }),
          ...(config.sourceOriginal === undefined
            ? {}
            : {
                sourceOriginal: new SourceOriginalReaderV1({
                  access,
                  source: foundation.contextSource,
                  artifactStore,
                  readManifest: foundation.readArtifactManifest,
                  temporaryRoot: config.sourceOriginal.temporaryRoot,
                  policy: config.sourceOriginal,
                }),
              }),
          db: foundation.runtime.db,
          access,
          artifactStore,
          // 治理读按精确登记工件取 manifest 选定合法用途（design D-06）。
          readManifest: foundation.readArtifactManifest,
          contextSource: foundation.contextSource,
          documentConverter: foundation.documentConverter,
          dataCleaningStore: foundation.dataCleaningStore,
          monitoringStore: foundation.monitoringStore,
          ...identification.api,
          applicableRuleSetAssembly: scoring.assembly,
          assessmentConfiguration: scoring.configuration,
          riskAssessment: assessment.api.riskAssessment,
          riskAssessmentRead: assessment.readers.riskAssessment,
          projectRuleBases: createProjectRuleReportBasisReaderV1({
            assessment: assessment.compositions,
            identification,
            ruleStore: host.projectRules.store,
            authorize: authorizationScope.authorizeDownstream,
          }),
          workflow: host.workflowHost.graph("risk-flow"),
          readRuleOptions: (command, nodeIds) =>
            readUnitRuleOptions(
              host.projectRules.store,
              authorizationScope.authorizeDownstream,
              command,
              nodeIds,
            ),
          readUnitRun: async (command) => {
            const current = await host.riskFlow.api.readUnitRun({
              ...command,
              authorization: await authorizationScope.authorizeDownstream({
                projectId: command.projectId,
                actorId: command.actorId,
                branch: "workflow.start-run",
                invocationId: command.commandId,
                requestedAt: command.issuedAt,
                requestedSpatialScopeRefs: command.authorization.spatialScopeRefs,
                requestedSourceVersionRefs: [],
              }),
            });
            if (typeof current !== "object") return current;
            const binding = config.projectBindings.find(
              (item) => item.projectId === command.projectId,
            );
            if (
              current.graphVersion &&
              !sameRef(current.graphVersion, binding?.graphVersions.riskFlow)
            )
              return {
                blocked: `请系统管理员恢复原流程版本（${current.graphVersion.versionId}），再继续本单元已有的识别任务。`,
              };
            const waiting = current.waiting;
            if (waiting?.kind === "agent-task") {
              const task = await host.tasks.getTask(waiting.agentTaskRef);
              if (
                task?.state.status !== "completed" ||
                task.envelope.projectId !== command.projectId ||
                task.envelope.parentRunRef?.reference.entityId !==
                  current.identificationRunRef.reference.entityId
              )
                return { blocked: "请在识别详情查看智能任务进度，完成后再继续。" };
              return {
                ...current,
                cause: { kind: "agent-task-completed", agentTaskResultRef: task.state.resultRef },
              };
            }
            if (waiting?.kind === "approval") {
              const decision = await host.approval.readDecisionForWaiting(
                command.projectId,
                waiting.approvalSubmissionRef,
                current.identificationRunRef,
              );
              if (!decision) return { blocked: "请项目管理员先在待办中核对本次识别结果。" };
              return {
                ...current,
                cause: {
                  kind: "review-resolved",
                  approvalSubmissionRef: waiting.approvalSubmissionRef,
                  approvalDecisionRef: decision.approvalDecisionRef,
                },
              };
            }
            return current;
          },
          unitRunPolicy: (projectId) => {
            const binding = config.projectBindings.find((item) => item.projectId === projectId);
            return (
              binding && {
                graphVersion: binding.graphVersions.riskFlow,
                retryPolicyRef: binding.policyRefs.retry,
              }
            );
          },
          humanDecisionFeedback: host.humanDecisionFeedback,
          reviewAudit: host.review,
          ruleFactSources: (context, manifest) => {
            const scope = {
              projectId: context.projectId,
              actorId: context.actorId,
              commandId: context.requestId,
              frozenAuthorization: context.authorization,
            };
            const options = {
              ruleStore: host.projectRules.store,
              materials,
              monitoringStore: foundation.monitoringStore,
              authorize: authorizationScope.authorizeDownstream,
            };
            return manifest.inputSnapshotRef.kind === "assessment-input-snapshot"
              ? createDeploymentAssessmentRuleFactSourcesV1({
                  ...options,
                  assessment: () => assessment.compositions.riskAssessment,
                })(scope, manifest)
              : createDeploymentIdentificationRuleFactSourcesV1({
                  readArtifactManifest: foundation.readArtifactManifest,
                  ...options,
                  inputSnapshots: identification.compositions.graph.adapter,
                  preparationReader: identification.readers.preparationKnowledge,
                  cleaningStore: identification.compositions.cleaning.store,
                })(scope, manifest);
          },
          agentTask: host.tasks,
          agentTaskRead: host.tasks,
          warningLifecycle: assessment.compositions.warning,
          generateRecommendation: assessment.compositions.generateRecommendation,
          recommendation: assessment.compositions.recommendation,
          responseLifecycle: assessment.compositions.responseLifecycle,
          calibration: assessment.compositions.calibration,
          transactionUnit,
          workflowRegistrationStore: workflowAdapter.registrationStore,
          workflowBodies: workflowAdapter.bodies,
          riskRecordTrace: createPostgresRiskRecordTraceReader({
            db: foundation.runtime.db,
            authorization: access,
          }),
          runEvents: foundation.runEvents,
          reportProjectIds: config.projectBindings.map(({ projectId }) => projectId),
          projectPolicies: host.policies,
          retrievalRelationshipResults: identification.compositions.context.adapter,
          hybridResultReader: createPostgresOfficialHybridResultReader({
            retrievalStore: new PostgresRetrievalAdapter({
              db: foundation.runtime.db,
              transactionUnit,
            }),
            artifactStore,
          }),
          knowledgeGovernanceReadAuthorizer: authorizationScope.authorizeDownstream,
          systemOperations: createDeploymentSystemOperationsV1({
            foundation,
            registry: host.registry,
            secrets: input.secrets,
            get app() {
              return app;
            },
          }),
        });
    const documentWorkspace = createDeploymentDocumentWorkspaceV1(foundation, {
      materials,
      secrets: input.secrets,
      policies: host.policies ?? input.policies,
      registry: host.registry ?? preparation?.registry,
      tasks: host.tasks ?? preparation?.tasks,
    });
    const ports = {
      ...basePorts,
      ...preparation?.ports(basePorts),
      knowledgeDraft: {
        async resolveScopes(projectId, sources, expectedBusinessScope) {
          if (
            ![...config.projectBindings, ...config.governancePreparationBindings].some(
              (binding) => binding.projectId === projectId,
            )
          )
            return;
          const scopes = new Map();
          const businessIds = new Set();
          for (const ref of sources) {
            const source = await foundation.contextSource.readSourceVersion(projectId, ref);
            if (source?.accessStatus !== "ready") return;
            if (
              expectedBusinessScope &&
              (!source.spatialScopeRefs.length ||
                source.spatialScopeRefs.some(
                  ({ reference }) =>
                    reference.entityId !== expectedBusinessScope.reference.entityId ||
                    reference.versionId !== expectedBusinessScope.reference.versionId,
                ))
            )
              return;
            const manifest = await foundation.readArtifactManifest(
              projectId,
              source.sourceArtifactRef,
            );
            if (!manifest) return;
            for (const scope of manifest.access.spatialScopeRefs)
              scopes.set(scope.reference.entityId, scope);
            for (const scope of source.spatialScopeRefs) businessIds.add(scope.reference.entityId);
          }
          for (const id of businessIds) {
            const current = await access.readCurrentSpatialScopeRef(projectId, id);
            if (!current) return;
            scopes.set(id, current);
          }
          return [...scopes.values()];
        },
        async store({
          candidatePackage,
          evidenceReferences,
          authorization,
          commandId,
          idempotencyKey,
          issuedAt,
        }) {
          const externalEvent = "externalEventKey" in candidatePackage;
          const put = async (
            value,
            purposeCode,
            mediaType,
            prefix = "draft",
            parentArtifactRefs = [],
          ) => {
            const { artifactRef } = await artifactStore.put(
              {
                schemaVersion: "1",
                projectId: authorization.projectId,
                actorId: authorization.actorId,
                authorization,
                requiredAction: externalEvent
                  ? "register-source-and-monitoring"
                  : "submit-rule-and-knowledge-revision",
                commandId: `${prefix}-${commandId}`,
                idempotencyKey: `${prefix}-${idempotencyKey}`,
                artifactId: `${prefix}-${commandId}`,
                issuedAt,
                artifactKind: "content",
                purposeCode,
                mediaType,
                parentArtifactRefs,
                evidenceReferences,
                additionalSpatialScopeRefs: externalEvent ? authorization.spatialScopeRefs : [],
                additionalSourceAccessGrantRefs: [],
              },
              [Buffer.from(JSON.stringify(value))],
            );
            return artifactRef;
          };
          if (externalEvent)
            return put(
              candidatePackage,
              "engineering-data.register-external-risk-event",
              "application/json",
              "event",
            );
          if ("members" in candidatePackage) {
            const configurationPackageArtifactRef = await put(
              candidatePackage,
              SCORING_RULE_CONFIGURATION_PACKAGE_PURPOSE_CODE_V1,
              "application/json",
              "scoring-package",
            );
            const {
              schemaVersion,
              projectRevisionRef,
              configurationSetRef,
              compatibilityRef,
              scoringPolicyRef,
              members,
            } = candidatePackage;
            const document = StructuredScoringRuleDocumentV1Schema.parse({
              schemaVersion,
              projectRevisionRef,
              configurationSetRef,
              compatibilityRef,
              scoringPolicyRef,
              configurationPackageArtifactRef,
              members: members.map(({ rule, binding }) => ({
                rule,
                binding: { ...binding, configurationPackageArtifactRef },
              })),
            });
            return put(
              document,
              STRUCTURED_SCORING_RULE_ARTIFACT_PURPOSE_CODE_V1,
              STRUCTURED_SCORING_RULE_MEDIA_TYPE_V1,
              "draft",
              [configurationPackageArtifactRef],
            );
          }
          return isAssessmentConfigurationDefinitionTypeV1(candidatePackage.definitionType)
            ? put(
                candidatePackage,
                ASSESSMENT_CONFIGURATION_ARTIFACT_PURPOSE_CODE_V1,
                ASSESSMENT_CONFIGURATION_MEDIA_TYPE_V1,
              )
            : put(
                candidatePackage,
                IDENTIFICATION_KNOWLEDGE_CANDIDATE_PURPOSE_V1,
                "application/json",
              );
        },
      },
      ...documentWorkspace,
      ...(!administrationOnly && Number(input.finalMigrationVersion) >= 82
        ? {
            assistant: createAssistantRuntime(host),
            ...assistantStarts(foundation.runtime.pool),
            ...(host.tasks
              ? {
                  assistantCalibrationResult: async (projectId, ref) => {
                    const task = await host.tasks.getTask(ref);
                    if (
                      task?.envelope.projectId === projectId &&
                      task.state.resultRef?.status === "completed"
                    )
                      return task.state.resultRef;
                  },
                }
              : {}),
            assistantDirectory: createAssistantDirectory(foundation.runtime.pool),
            assistantRunReader: createAssistantRunReader(foundation.runtime.pool),
            assistantIdentification: identificationFor(foundation),
          }
        : {}),
      ...(foundation.workflowGovernance
        ? { workflowManagement: foundation.workflowGovernance.management }
        : {}),
      materialCatalog: materials.catalogReader,
      materialCommands: materials.commands,
      projectMaterialMaintenance: materials.maintenance,
      materialAdoptions: materials.adoptions,
      materialAdoptionRead: materials.adoptions,
      materialDocuments: materials.documents,
      ...(host.projectRules?.http ? { ruleCompilation: host.projectRules.http } : {}),
      monitoringDeliveries: foundation.monitoringStore,
      agentTaskRead: host.tasks ?? documentWorkspace.sourceIngestionRuntime.tasks,
    };
    app = buildApi({
      access,
      ports,
      publicOrigin: config.publicOrigin,
      runRequest: authorizationScope?.runRequest,
      sourceOriginalTimeoutMs: config.sourceOriginal?.timeoutMs,
    });
    await app.ready();
    let lifecycle;
    let closed = false;
    return {
      ...host,
      preparation,
      materials,
      capability: administrationOnly ? "administration" : "business",
      app,
      ports,
      listen(listenOptions = config.api) {
        if (closed || lifecycle !== undefined)
          throw new TypeError("DEPLOYMENT_API_LISTEN_STATE_INVALID");
        lifecycle = new ApiLifecycleV1({ app, listenOptions });
        return lifecycle.listen(() => {
          if (!administrationOnly) {
            identification.assertReady();
            assessment.assertReady();
          }
        });
      },
      async close() {
        if (closed) return { settled: true, remaining: 0 };
        if (lifecycle !== undefined && lifecycle.state !== LifecycleStateV1.STOPPED) {
          const outcome = await lifecycle.close(config.transport.shutdownTimeoutMs);
          if (!outcome.settled) return outcome;
        } else {
          await app.close();
        }
        if (administrationOnly) await foundation.close();
        else await host.close();
        closed = true;
        return { settled: true, remaining: 0 };
      },
    };
  } catch (error) {
    await app?.close().catch(() => undefined);
    if (administrationOnly) await foundation.close().catch(() => undefined);
    else await host.close().catch(() => undefined);
    throw error;
  }
};

export const mainDeploymentV1 = async (args = process.argv.slice(2)) => {
  const { values } = parseArgs({
    args,
    options: {
      role: { type: "string" },
      config: { type: "string" },
      manifest: { type: "string" },
    },
  });
  if (!["api", "worker"].includes(values.role) || !values.config)
    throw new TypeError("DEPLOYMENT_START_ARGUMENTS_INVALID");
  const input = await loadDeploymentFoundationInputV1({
    role: values.role,
    configFile: values.config,
    manifestFile: values.manifest,
  });
  const runtime = await (values.role === "api"
    ? createDeploymentApiV1(input)
    : createDeploymentWorkerV1(input));
  let stop;
  const stopped = new Promise((resolve) => {
    stop = resolve;
  });
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
  let monitor;
  try {
    if (values.role === "api") await runtime.listen();
    else {
      runtime.start();
      monitor = setInterval(() => {
        if (
          (runtime.agents?.backgroundFailure ?? null) !== null ||
          runtime.events.backgroundFailure !== null ||
          (runtime.sourceJobs?.backgroundFailure ?? null) !== null
        ) {
          process.exitCode = 1;
          stop();
        }
      }, input.config.worker.pollMs);
    }
    process.stdout.write(
      `${JSON.stringify(safeLogRecordV1({ stage: runtime.capability === "administration" ? "administration-api" : values.role, status: "running", instanceId: input.config.instanceId }))}\n`,
    );
    await stopped;
  } finally {
    clearInterval(monitor);
    process.removeListener("SIGTERM", stop);
    process.removeListener("SIGINT", stop);
    const outcome = await runtime.close();
    process.stdout.write(
      `${JSON.stringify(safeLogRecordV1({ stage: values.role, status: outcome.settled ? "stopped" : "draining", count: outcome.remaining }))}\n`,
    );
    if (!outcome.settled) process.exitCode = 1;
  }
};

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  mainDeploymentV1().catch(() => {
    process.stderr.write("DEPLOYMENT_START_FAILED\n");
    process.exitCode = 1;
  });
}
