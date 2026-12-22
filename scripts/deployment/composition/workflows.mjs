import { createPostgresWorkflowGovernance } from "../../../packages/adapters/dist/postgres/index.js";
import {
  previousWorkflowDefaults,
  workflowPackageDescriptorsV1,
} from "../../../apps/worker/dist/index.js";

export async function readAssistantPrompt(governance, pool, ref) {
  const entityId = "assistant-dialog";
  if (!ref) {
    const { rows } = await pool.query(
      "select release from business.workflow_package_releases where workflow_id=$1 order by revision desc limit 1",
      [entityId],
    );
    const descriptor = workflowPackageDescriptorsV1().find((d) => d.id === entityId);
    ref = rows[0]?.release.releaseRef ?? {
      entityId,
      versionId: "default-" + descriptor.codeVersion,
    };
  }
  const release = await governance.exact(ref);
  if (release?.workflowId !== entityId || release.action === "deactivate")
    throw new Error("ASSISTANT_PROMPT_UNAVAILABLE");
  return { releaseRef: ref, prompt: release.configuration.prompts.system };
}
const min = (left, right) => (left === undefined ? right : Math.min(left, right));

const limitsFor = (config, policies) => {
  const limits = {};
  if (!policies) return limits;
  const projectIds = new Set([
    ...config.projectBindings.map(({ projectId }) => projectId),
    ...config.governancePreparationBindings.map(({ projectId }) => projectId),
  ]);
  const apply = (taskType, budget) => {
    if (budget?.schemaVersion !== "2") return;
    const current = limits[taskType] ?? {};
    limits[taskType] = {
      maxTurns: min(current.maxTurns, budget.maxTurns),
      maxWeightedTokens: min(current.maxWeightedTokens, budget.maxWeightedTokens),
    };
  };
  for (const projectId of projectIds) {
    const { policies: bound } = policies.resolveProject(projectId);
    apply("data-cleaning", bound.cleaning?.agent);
    apply("knowledge-authoring", bound["knowledge-validation"]?.agent);
    apply("retrieval-review", bound["retrieval-review"]?.budgetPolicy ?? bound["retrieval-review"]);
    for (const [taskType, policyType] of [
      ["response-recommendation", "response-agent"],
      ["assessment-scoring", "assessment-scoring"],
      ["calibration-suggestion", "calibration"],
      ["project-rule-compilation", "project-rule-compilation"],
      ["rule-fact-extraction", "rule-fact-extraction"],
    ])
      apply(taskType, bound[policyType]?.budgetPolicy);
    const retrieval = bound["hybrid-retrieval"];
    if (retrieval)
      limits.identification = {
        topK: min(
          limits.identification?.topK,
          Math.min(
            retrieval.densePrefetchLimit,
            retrieval.bm25PrefetchLimit,
            retrieval.memberLimit,
          ),
        ),
      };
  }
  for (const binding of config.sourceIngestionBindings) {
    const source = policies.reader.resolve({
      projectId: binding.projectId,
      policyRef: binding.policyRef,
      policyType: "source-ingestion",
    });
    apply("source-ingestion", source.budgetPolicy);
  }
  return limits;
};

const derivedPolicyPrefix = "workflow-top-k-";
const retrievalPrefixFor = (base) =>
  base.rankingMode === "priority-pools"
    ? `workflow-priority-top-k:${encodeURIComponent(base.policyRef.versionId)}:`
    : derivedPolicyPrefix;

export function createDeploymentWorkflowGovernanceV1(foundation, policies, finalMigrationVersion) {
  if (Number(finalMigrationVersion) < 75) return undefined;
  const store = createPostgresWorkflowGovernance({
    db: foundation.runtime.db,
    transactionUnit: foundation.transactionUnit,
    access: foundation.access,
    descriptors: workflowPackageDescriptorsV1(limitsFor(foundation.config, policies)),
    previousDefaults: previousWorkflowDefaults,
  });
  async function readRunRelease(projectId, runId, workflowId) {
    const ref = (await store.readBinding(projectId, runId))?.[workflowId];
    if (!ref) return undefined;
    const release = await store.exact(ref);
    if (!release) throw new TypeError("FROZEN_WORKFLOW_RELEASE_UNAVAILABLE");
    return release;
  }
  return {
    ...store,
    async resolveTaskRelease({ projectId, payload }) {
      const runId = payload.parentRunRef.reference.entityId;
      const existing = await readRunRelease(projectId, runId, payload.taskType);
      if (existing) return existing;
      if (await store.isRegisteredGraphRun(projectId, runId)) return undefined;
      const ref = (await store.freeze(projectId, runId))?.[payload.taskType];
      const release = ref && (await store.exact(ref));
      if (!release) throw new TypeError("FROZEN_WORKFLOW_RELEASE_UNAVAILABLE");
      return release;
    },
    async readTaskPrompt(task) {
      const release = await store.exact(task.envelope.workflowReleaseRef);
      if (release?.workflowId !== task.envelope.taskType)
        throw new TypeError("FROZEN_WORKFLOW_RELEASE_UNAVAILABLE");
      // 初代默认沿任务原渲染器保留完整系统消息，后续版本读取冻结正文。
      return release.action === "default" && release.codeVersion === "1"
        ? undefined
        : release.configuration.prompts.system;
    },
    async readCandidatePrompt(projectId, runId) {
      const release = await readRunRelease(projectId, runId, "risk-candidate-generation");
      return release?.configuration.prompts.system;
    },
    async activeRetrievalPolicy(projectId, runId, base) {
      const release = await readRunRelease(projectId, runId, "identification");
      return release ? deriveRetrievalPolicy(base, release) : base;
    },
    async exactRetrievalPolicy(ref, base) {
      if (!ref || ref.entityId !== base.policyRef.entityId) return undefined;
      if (ref.versionId === base.policyRef.versionId) return base;
      const prefix = retrievalPrefixFor(base);
      if (!ref.versionId.startsWith(prefix)) return undefined;
      const release = await store.exact({
        entityId: "identification",
        versionId: ref.versionId.slice(prefix.length),
      });
      const derived = release && deriveRetrievalPolicy(base, release);
      return derived?.policyRef.versionId === ref.versionId ? derived : undefined;
    },
  };
}

function deriveRetrievalPolicy(base, release) {
  const { topK } = release.configuration.parameters;
  if (topK === undefined) return base;
  if (topK > Math.min(base.densePrefetchLimit, base.bm25PrefetchLimit, base.memberLimit))
    throw new TypeError("FROZEN_RETRIEVAL_LIMIT_INCOMPATIBLE");
  return {
    ...base,
    topK,
    policyRef: {
      ...base.policyRef,
      versionId: retrievalPrefixFor(base) + release.releaseRef.versionId,
    },
  };
}
