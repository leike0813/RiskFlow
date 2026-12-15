import {
  createPostgresDataCleaningComposition,
  createPostgresIdentificationKnowledgeComposition,
} from "../../../apps/worker/dist/index.js";
import { AgentTaskDefinitionRegistry } from "../../../packages/core/dist/agent-runtime/index.js";
import { createPostgresReviewAuditAdapter } from "../../../packages/adapters/dist/review-audit/index.js";
import { PostgresAgentTaskAdapter } from "../../../packages/adapters/dist/agent-runtime/index.js";
import { withDataCleaningModelStep } from "../../../apps/worker/dist/index.js";
import { ArtifactPutCommandV1Schema } from "../../../packages/core/dist/artifacts/index.js";
import { ModuleErrorV1Schema } from "../../../packages/contracts/dist/ports/index.js";

/** 准备与完整宿主共享同一治理、清洗存储和领域校验装配。 */
export const createDeploymentGovernanceCompositionV1 = ({
  foundation,
  registry,
  review,
  policies,
  authorization,
  assessmentConfigurationPolicy,
  scoringRulesPolicy,
  assessmentBasisResolver,
  agentTaskFailureEvidenceReader,
  retrievalDelegate,
  policySetProvider,
}) => {
  const { access, artifactStore, referenceGuard, transactionUnit, monitoringStore, contextSource } =
    foundation;
  const db = foundation.runtime.db;
  const cleaning = createPostgresDataCleaningComposition({
    agentTask: { resolveWorkflowRelease: foundation.workflowGovernance?.resolveTaskRelease },
    store: {
      db,
      transactionUnit,
      access,
      artifactStore,
      artifactReferenceGuard: referenceGuard,
      monitoringStore,
      policy: policies.cleaning,
    },
    resolveStartAuthorizationInvocation: authorization.resolveCleaningStartAuthorizationInvocation,
    registry,
  });
  const knowledge = createPostgresIdentificationKnowledgeComposition({
    agentTask: { resolveWorkflowRelease: foundation.workflowGovernance?.resolveTaskRelease },
    db,
    transactionUnit,
    access,
    artifactStore,
    artifactReferenceGuard: referenceGuard,
    systemAdministration: access,
    preparationRead: cleaning.store,
    engineeringData: contextSource,
    reviewAudit: review,
    validationPolicy: policies["knowledge-validation"],
    assessmentConfigurationPolicy,
    scoringRulesPolicy,
    assessmentBasisResolver,
    agentTaskFailureEvidenceReader: agentTaskFailureEvidenceReader ?? cleaning.agentTaskAdapter,
    resolveAuthorizationSource: authorization.resolveKnowledgeAuthorizationSource,
    ...(retrievalDelegate ? { retrievalDelegate } : {}),
    ...(policySetProvider ? { policySetProvider } : {}),
    registry,
  });
  return { cleaning, knowledge };
};

const unavailable = (command) => ({
  kind: "failed",
  error: ModuleErrorV1Schema.parse({
    code: "BUSINESS_BLOCKED",
    category: "business-blocked",
    retryable: false,
    blockerKind: "governance-preparation-operation-unavailable",
    blockerRef: {
      kind: "query-result",
      reference: { entityId: command.commandId ?? command.queryId, versionId: "1" },
    },
    stageCode: "deployment.governance-preparation",
    occurredAt: command.issuedAt ?? command.requestedAt,
    causalRunId: command.commandId ?? command.queryId,
  }),
});

/** 只开放首个正式治理发布所需动作；没有推理任务或替代发布结果。 */
export const createDeploymentGovernancePreparationV1 = ({
  foundation,
  policies,
  createScoring,
  authorization,
}) => {
  const bindings = foundation.config.governancePreparationBindings;
  if (!bindings.length) return undefined;
  const governanceRegistry = new AgentTaskDefinitionRegistry();
  const review = createPostgresReviewAuditAdapter({
    db: foundation.runtime.db,
    transactionUnit: foundation.transactionUnit,
    access: foundation.access,
  });
  const scoring = createScoring({
    foundation,
    resolveDeploymentPolicies: policies,
    authorizeDownstream: foundation.authorizationScope.authorizeDownstream,
    review,
    bindings,
  });
  const compositions = createDeploymentGovernanceCompositionV1({
    foundation,
    registry: governanceRegistry,
    review,
    policies: policies.resolveProject(bindings[0].projectId).policies,
    authorization,
    assessmentConfigurationPolicy: scoring.configuration,
    scoringRulesPolicy: scoring.policy,
    assessmentBasisResolver: scoring.basis,
  });
  scoring.bind({ compositions });
  scoring.assertReady();
  const projectIds = new Set(bindings.map((binding) => binding.projectId));
  const cleaningProjects = bindings
    .filter((binding) => binding.enableSourcePreparation)
    .map((binding) => binding.projectId);
  const registry = new AgentTaskDefinitionRegistry();
  if (cleaningProjects.length)
    registry.register(compositions.cleaning.store.createTaskDefinition());
  const tasks = new PostgresAgentTaskAdapter({
    db: foundation.runtime.db,
    transactionUnit: foundation.transactionUnit,
    artifactStore: foundation.artifactStore,
    authorization: foundation.access,
    referenceGuard: foundation.referenceGuard,
    resolveWorkflowRelease: foundation.workflowGovernance?.resolveTaskRelease,
    registry,
    claimScope: [
      { taskType: "data-cleaning", projectIds: cleaningProjects },
      {
        taskType: "source-ingestion",
        projectIds: foundation.config.sourceIngestionBindings.map((binding) => binding.projectId),
      },
    ],
  });
  const persistArtifact = async ({ task, actionId, purposeCode, value, signal }) => {
    signal?.throwIfAborted();
    const result = await foundation.artifactStore.put(
      ArtifactPutCommandV1Schema.parse({
        schemaVersion: "1",
        commandId: `${actionId}:${purposeCode}:put`,
        idempotencyKey: `${actionId}:${purposeCode}:put`,
        artifactId: `${actionId}:${purposeCode}`,
        projectId: task.envelope.projectId,
        actorId: task.envelope.actorId,
        issuedAt: task.envelope.createdAt,
        authorization: task.envelope.authorization,
        requiredAction: task.envelope.authorization.grantedActions[0],
        artifactKind: "content",
        purposeCode,
        mediaType: "application/json",
        parentArtifactRefs: [task.envelope.frozenInputRef],
        evidenceReferences: [],
        additionalSpatialScopeRefs: [],
        additionalSourceAccessGrantRefs: [],
      }),
      (async function* () {
        yield Buffer.from(JSON.stringify(value));
      })(),
    );
    signal?.throwIfAborted();
    return result.artifactRef;
  };
  const cleaningModelStep = cleaningProjects.length
    ? withDataCleaningModelStep({
        policy: policies.resolveProject(cleaningProjects[0]).policies.cleaning,
        persistArtifact,
        loadFrozenInput: (task) => compositions.cleaning.store.loadFrozenInput(task),
        readObservation: (task, artifactRef) =>
          compositions.cleaning.store.readModelObservation(task, artifactRef),
      })
    : undefined;
  const allowed = new Set(["submit-revision", "publish-approved-release"]);
  return {
    registry,
    review,
    scoring,
    compositions,
    tasks,
    cleaningEnabled: cleaningProjects.length > 0,
    persistArtifact,
    modelStep(inner) {
      return {
        renderModelStep: (task, ...args) =>
          task.envelope.taskType === "data-cleaning"
            ? cleaningModelStep.renderModelStep(task, ...args)
            : inner.renderModelStep(task, ...args),
        interpretModelStep: (response, task, ...args) =>
          task.envelope.taskType === "data-cleaning"
            ? cleaningModelStep.interpretModelStep(response, task, ...args)
            : inner.interpretModelStep(response, task, ...args),
      };
    },
    ports(base = {}) {
      const use = (method, command) => {
        if (!projectIds.has(command.projectId))
          return base.knowledgeModeling?.[method]?.(command) ?? unavailable(command);
        if (
          method === "resolve" &&
          command.kind === "identification-basis" &&
          command.payload?.prepareRetrievalFor
        )
          return compositions.knowledge.adapter.resolve(command);
        return method === "govern" && allowed.has(command.kind)
          ? compositions.knowledge.adapter.govern(command)
          : unavailable(command);
      };
      return {
        ...(cleaningProjects.length
          ? {
              engineeringData: {
                apply: (command) => base.engineeringData?.apply(command) ?? unavailable(command),
                read: (query) => foundation.contextSource.read(query),
                freeze: (command) =>
                  cleaningProjects.includes(command.projectId) &&
                  ["identification-preparation", "complete-identification-preparation"].includes(
                    command.kind,
                  )
                    ? foundation.contextSource.freeze(command)
                    : (base.engineeringData?.freeze(command) ?? unavailable(command)),
              },
            }
          : {}),
        systemKnowledgeGovernance:
          base.systemKnowledgeGovernance ?? compositions.knowledge.systemKnowledgeGovernance,
        knowledgeModeling: {
          govern: (command) => use("govern", command),
          resolve: (command) => use("resolve", command),
          retrieve: (command) => use("retrieve", command),
        },
        reviewAudit: base.reviewAudit ?? review,
      };
    },
  };
};

/** C15 先获得同一基础存储，构造完成后再绑定；与完整宿主使用相同完成任务检查。 */
export const createDeploymentGovernanceFoundationV1 = async ({
  input,
  createFoundation,
  createScoring,
  createAuthorization,
}) => {
  let preparation;
  const enabled = input.config.governancePreparationBindings?.some(
    (binding) => binding.enableSourcePreparation,
  );
  const store = () => preparation.compositions.cleaning.store;
  const foundation = await createFoundation({
    ...input,
    role: "api",
    downstreamAuthorizationPolicy: input.policies?.downstreamAuthorization,
    registeredTaskReader: (...args) => preparation?.tasks.getTask(...args),
    ...(enabled
      ? {
          dataCleaningStore: {
            freezeIdentificationPreparation: (command) =>
              store().freezeIdentificationPreparation(command),
            completeIdentificationPreparation: (command) =>
              store().completeIdentificationPreparation(command, preparation.tasks),
            listResultsForSubject: (...args) => store().listResultsForSubject(...args),
            listPreparationsForSubject: (...args) => store().listPreparationsForSubject(...args),
            readResultExclusions: (...args) => store().readResultExclusions(...args),
          },
        }
      : {}),
  });
  try {
    preparation = createDeploymentGovernancePreparationV1({
      foundation,
      policies: input.policies,
      createScoring,
      authorization: foundation.config.governancePreparationBindings.length
        ? createAuthorization(foundation)
        : undefined,
    });
    return { foundation, preparation };
  } catch (error) {
    await foundation.close().catch(() => undefined);
    throw error;
  }
};
