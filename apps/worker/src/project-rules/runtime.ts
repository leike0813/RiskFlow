import type { VersionReference } from "@riskflow/contracts/common";
import type { DomainEventV1 } from "@riskflow/contracts/events";
import type { IdempotentConsumerV1 } from "@riskflow/core/persistence";
import type { ProjectRuleSourceImpactPortV1 } from "@riskflow/core/project-rules";
import {
  RuleCompilationActionV1Schema,
  RuleCompilationReadActionV1Schema,
  type RuleCompilationReadActionV1,
} from "@riskflow/contracts/project-rules";
import {
  ProjectRuleCompilationInputSnapshotSchema,
  type ProjectRuleCompilationInputSnapshot,
} from "@riskflow/contracts/workflows";
import {
  AgentCandidateVersionV1Schema,
  AgentRuntimeError,
  agentRequestTokenLimits,
  emptyAgentBudgetUsage,
  makeAgentError,
  type AgentContextEntry,
  type AgentTaskDefinitionV1,
  type AgentTaskSnapshotV1,
} from "@riskflow/core/agent-runtime";
import type { ArtifactRefV1 } from "@riskflow/core/artifacts";
import type { StructuredCompletionResultV1 } from "@riskflow/core/model";
import type {
  AgentCompletedToolCallV1,
  AgentModelStepContextV1,
  AgentModelStepRequestV1,
  AgentRuntimeRunnerOptionsV1,
  AgentStepOutcomeV1,
} from "../agent-runtime/runner.js";
import {
  defaultPrompt,
  engineeringRulesV2Prompt,
  legacyPrompt,
} from "../workflows/project-rule-compilation/prompt.js";

export const createProjectRuleSourceImpactConsumerV1 =
  (input: { consumer: IdempotentConsumerV1; store: ProjectRuleSourceImpactPortV1 }) =>
  (event: DomainEventV1) =>
    input.consumer.consume("project-rule-source-impact", event, (context, registered) =>
      input.store.recordSourceImpacts(context, registered),
    );

const PROJECT_RULE_COMPILATION_TASK_TYPE = "project-rule-compilation";

const engineeringRulePromptRef = {
  entityId: "project-rule-compilation-prompt",
  versionId: "engineering-rules-v2",
} satisfies VersionReference;

const CANDIDATE_PURPOSE_CODE = "agent-candidate";
const CANDIDATE_INCREMENT_PURPOSE_CODE = "agent-increment";

const sameRef = (left: VersionReference, right: VersionReference): boolean =>
  left.entityId === right.entityId && left.versionId === right.versionId;

export const usesEngineeringRulePrompt = (task: AgentTaskSnapshotV1): boolean =>
  sameRef(task.envelope.promptTemplateRef, engineeringRulePromptRef);

const inputInvalid = (task: AgentTaskSnapshotV1, stage: string): AgentRuntimeError =>
  new AgentRuntimeError(
    makeAgentError({
      code: "AGENT_INPUT_INVALID",
      category: "input",
      retryable: false,
      stage,
      taskRef: task.envelope.agentTaskRef,
    }),
  );

const repairableModelOutput = (
  task: AgentTaskSnapshotV1,
  actionId: string,
  stage: string,
  reasonCode = "model-output-schema-invalid",
): AgentRuntimeError =>
  new AgentRuntimeError(
    makeAgentError({
      code: "AGENT_VALIDATION_REJECTED",
      category: "validation",
      retryable: true,
      reasonCode,
      stage,
      taskRef: task.envelope.agentTaskRef,
      actionId,
    }),
  );

export interface ProjectRuleCompilationModelStepOptionsV1 {
  readonly loadPreviousContext?: (
    task: AgentTaskSnapshotV1,
    input: ProjectRuleCompilationInputSnapshot,
  ) => Promise<readonly AgentContextEntry[]>;
  readonly catalogToolRef: VersionReference;
  readonly sourceToolRef: VersionReference;
  readonly loadFrozenInput: (
    task: AgentTaskSnapshotV1,
  ) => Promise<ProjectRuleCompilationInputSnapshot>;
  readonly loadModelContext?: (task: AgentTaskSnapshotV1) => Promise<{
    frozen: ProjectRuleCompilationInputSnapshot;
    revisionContext?: unknown;
  }>;
  readonly readObservation: (task: AgentTaskSnapshotV1, ref: ArtifactRefV1) => Promise<unknown>;
  readonly persistArtifact: (input: {
    readonly task: AgentTaskSnapshotV1;
    readonly actionId: string;
    readonly purposeCode: string;
    readonly value: unknown;
  }) => Promise<ArtifactRefV1>;
  readonly now?: () => string;
}

interface TrustedReadV1 {
  readonly input: RuleCompilationReadActionV1;
  readonly observationArtifactRef: ArtifactRefV1;
}

const assertProjectRuleDefinition = (
  options: ProjectRuleCompilationModelStepOptionsV1,
  task: AgentTaskSnapshotV1,
  definition: AgentTaskDefinitionV1,
): void => {
  const metadata = definition.metadata;
  if (
    task.envelope.taskType !== PROJECT_RULE_COMPILATION_TASK_TYPE ||
    task.envelope.agentTaskRef.taskType !== PROJECT_RULE_COMPILATION_TASK_TYPE ||
    metadata.taskType !== PROJECT_RULE_COMPILATION_TASK_TYPE ||
    !metadata.supportedTriggerModes.includes(task.envelope.triggerMode) ||
    !sameRef(task.envelope.toolPolicyRef, metadata.toolPolicyRef) ||
    !sameRef(task.envelope.incrementSchemaRef, metadata.incrementSchemaRef) ||
    !sameRef(task.envelope.validationPolicyRef, metadata.validationPolicyRef) ||
    !sameRef(definition.budgetPolicy.policyRef, task.envelope.budgetPolicyRef) ||
    !metadata.allowedToolRefs.some((ref) => sameRef(ref, options.catalogToolRef)) ||
    !metadata.allowedToolRefs.some((ref) => sameRef(ref, options.sourceToolRef)) ||
    sameRef(options.catalogToolRef, options.sourceToolRef)
  )
    throw inputInvalid(task, "worker.project-rule.definition-binding");
};

const loadFrozenInput = async (
  options: ProjectRuleCompilationModelStepOptionsV1,
  task: AgentTaskSnapshotV1,
  frozenInput?: ProjectRuleCompilationInputSnapshot,
): Promise<ProjectRuleCompilationInputSnapshot> => {
  const parsed = ProjectRuleCompilationInputSnapshotSchema.safeParse(
    frozenInput ?? (await options.loadFrozenInput(task)),
  );
  if (!parsed.success) throw inputInvalid(task, "worker.project-rule.frozen-input.schema");
  const frozen = parsed.data;
  if (
    task.envelope.frozenInputRef.kind !== "content-artifact" ||
    frozen.createdBy !== task.envelope.actorId ||
    frozen.createdBy !== task.envelope.authorization.actorId ||
    frozen.createdBy !== task.envelope.frozenAuthorization.actorId ||
    !sameRef(frozen.workflowRunRef.reference, task.envelope.parentRunRef.reference)
  )
    throw inputInvalid(task, "worker.project-rule.frozen-input.binding");
  return frozen;
};

const trustedCompletedReads = (
  options: ProjectRuleCompilationModelStepOptionsV1,
  task: AgentTaskSnapshotV1,
  calls: ReadonlyArray<AgentCompletedToolCallV1>,
): ReadonlyArray<TrustedReadV1> => {
  if (
    task.budgetPolicy.schemaVersion === "1" &&
    calls.length > task.budgetPolicy.maxToolInvocations
  )
    throw inputInvalid(task, "worker.project-rule.completed-tool-count");
  return calls.map((call) => {
    const parsed = RuleCompilationReadActionV1Schema.safeParse(call.input);
    if (!parsed.success) throw inputInvalid(task, "worker.project-rule.completed-tool-input");
    const action = parsed.data;
    const expectedToolRef =
      action.kind === "read-rule-compilation-catalog"
        ? options.catalogToolRef
        : options.sourceToolRef;
    if (
      !sameRef(call.toolRef, expectedToolRef) ||
      call.observationArtifactRef.kind !== "content-artifact"
    )
      throw inputInvalid(task, "worker.project-rule.completed-tool-binding");
    return { input: action, observationArtifactRef: call.observationArtifactRef };
  });
};

const render = async (
  options: ProjectRuleCompilationModelStepOptionsV1,
  task: AgentTaskSnapshotV1,
  definition: AgentTaskDefinitionV1,
  context?: AgentModelStepContextV1,
): Promise<AgentModelStepRequestV1> => {
  assertProjectRuleDefinition(options, task, definition);
  const modelContext = await options.loadModelContext?.(task);
  const frozen = await loadFrozenInput(options, task, modelContext?.frozen);
  // 新冻结输入只保留前序任务引用作审计，不再继承前序 transcript。
  const previousTaskRef = frozen.schemaVersion === "1" ? frozen.previousTaskRef : undefined;
  if (previousTaskRef && !options.loadPreviousContext)
    throw inputInvalid(task, "worker.project-rule.previous-context-unavailable");
  const initialContext = previousTaskRef
    ? await options.loadPreviousContext!(task, frozen)
    : undefined;
  const revisionContext = modelContext?.revisionContext;
  const completedReads = await Promise.all(
    trustedCompletedReads(options, task, context?.completedToolCalls ?? []).map(async (read) => ({
      input: read.input,
      observation: await options.readObservation(task, read.observationArtifactRef),
    })),
  );
  const latestCandidateVersion = task.state.latestCandidateVersion ?? 0;
  return {
    ...(initialContext ? { initialContext } : {}),
    messages: [
      {
        role: "system",
        content:
          frozen.schemaVersion === "2"
            ? defaultPrompt
            : usesEngineeringRulePrompt(task)
              ? engineeringRulesV2Prompt
              : legacyPrompt,
      },
      {
        role: "user",
        content: JSON.stringify({
          frozenInputRef: task.envelope.frozenInputRef,
          inputSnapshot: frozen,
          ...(revisionContext === undefined ? {} : { revisionContext }),
          expectedCandidateVersion: latestCandidateVersion + 1,
          completedReads,
        }),
      },
    ],
    outputSchema: RuleCompilationActionV1Schema,
    maxOutputTokens: agentRequestTokenLimits(task).maxOutputTokens,
  };
};

const interpret = async (
  options: ProjectRuleCompilationModelStepOptionsV1,
  response: StructuredCompletionResultV1<unknown>,
  task: AgentTaskSnapshotV1,
  definition: AgentTaskDefinitionV1,
): Promise<AgentStepOutcomeV1> => {
  assertProjectRuleDefinition(options, task, definition);
  await loadFrozenInput(options, task);
  const parsed = RuleCompilationActionV1Schema.safeParse(response.value);
  if (!parsed.success)
    throw repairableModelOutput(task, response.invocationId, "worker.project-rule.action.schema");
  const action = parsed.data;
  if (action.kind === "read-rule-compilation-catalog")
    return {
      kind: "tool-request",
      toolRef: options.catalogToolRef,
      toolInput: action,
    };
  if (action.kind === "read-rule-compilation-source")
    return {
      kind: "tool-request",
      toolRef: options.sourceToolRef,
      toolInput: action,
    };

  const parentCandidateVersion = task.state.latestCandidateVersion ?? 0;
  if (action.candidate.candidateVersion !== parentCandidateVersion + 1)
    throw repairableModelOutput(
      task,
      response.invocationId,
      "worker.project-rule.candidate-version",
      "candidate-version-mismatch",
    );
  const candidate = action.candidate;
  const actionId = response.invocationId;
  const [candidateArtifactRef, incrementArtifactRef] = await Promise.all([
    options.persistArtifact({
      task,
      actionId,
      purposeCode: CANDIDATE_PURPOSE_CODE,
      value: candidate,
    }),
    options.persistArtifact({
      task,
      actionId,
      purposeCode: CANDIDATE_INCREMENT_PURPOSE_CODE,
      value: candidate,
    }),
  ]);
  return {
    kind: "completed",
    candidate: AgentCandidateVersionV1Schema.parse({
      schemaVersion: "1",
      taskRef: task.envelope.agentTaskRef,
      candidateVersion: candidate.candidateVersion,
      parentCandidateVersion,
      candidateArtifactRef,
      incrementArtifactRef,
      disposition: "pending",
      createdAt: (options.now ?? (() => new Date().toISOString()))(),
    }),
    candidatePayload: candidate,
    increment: candidate,
    usage: {
      ...emptyAgentBudgetUsage(),
      candidates: 1,
      objects: candidate.increments.length,
    },
  };
};

/** C08 runner 的两个模型步回调；循环、上下文投影和预算结算仍由 runner 负责。 */
export const createProjectRuleCompilationModelStep = (
  options: ProjectRuleCompilationModelStepOptionsV1,
): Required<Pick<AgentRuntimeRunnerOptionsV1, "renderModelStep" | "interpretModelStep">> => ({
  renderModelStep: (task, definition, context) => render(options, task, definition, context),
  interpretModelStep: (response, task, definition) =>
    interpret(options, response, task, definition),
});
