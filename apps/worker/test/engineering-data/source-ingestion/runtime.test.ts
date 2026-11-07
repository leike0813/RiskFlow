import { createHash } from "node:crypto";

import { describe, expect, it, vi } from "vitest";

import {
  AgentTaskEnvelopeV1Schema,
  emptyAgentBudgetUsage,
  type AgentTaskSnapshotV1,
} from "@riskflow/core/agent-runtime";
import {
  SourceIngestionFrozenInputV1Schema,
  SourceIngestionPolicyV1Schema,
  type SourceIngestionFrozenInputV1,
  type SourceIngestionPolicyV1,
} from "@riskflow/core/engineering-data/source-ingestion";
import type { ArtifactRefV1 } from "@riskflow/core/artifacts";
import type { StructuredCompletionResultV1 } from "@riskflow/core/model";
import type { AgentTaskRefV1 } from "@riskflow/contracts/ports";

import {
  createSourceIngestionModelStep,
  interpretSourceIngestionModelStep,
  renderSourceIngestionModelStep,
  type SourceIngestionModelOptionsV1,
} from "../../../src/engineering-data/source-ingestion/runtime.js";

const EPOCH = "2030-01-01T00:00:00.000Z";

const versionRef = (entityId: string, versionId = "1") => ({ entityId, versionId });

const artifactRef = (entityId: string): ArtifactRefV1 => ({
  kind: "content-artifact",
  reference: {
    entityId,
    versionId: `sha256:${createHash("sha256").update(entityId).digest("hex")}`,
  },
});

const policy: SourceIngestionPolicyV1 = SourceIngestionPolicyV1Schema.parse({
  schemaVersion: "1",
  policyRef: versionRef("policy:source-ingestion"),
  definitionRef: versionRef("definition:source-ingestion"),
  toolPolicyRef: versionRef("tool-policy:source-ingestion"),
  incrementSchemaRef: versionRef("increment-schema:source-ingestion"),
  validationPolicyRef: versionRef("validation-policy:source-ingestion"),
  catalogToolRef: versionRef("tool:source-ingestion-catalog"),
  sliceToolRef: versionRef("tool:source-ingestion-slice"),
  budgetPolicy: {
    schemaVersion: "1",
    policyRef: versionRef("budget-policy:source-ingestion"),
    modelDeploymentRef: versionRef("model:source-ingestion"),
    promptTemplateRef: versionRef("prompt:source-ingestion"),
    toolPolicyRef: versionRef("tool-policy:source-ingestion"),
    maxModelInvocations: 8,
    maxToolInvocations: 16,
    maxContextTokens: 32_768,
    maxInputTokens: 32_768,
    maxOutputTokens: 4_096,
    maxInputBytes: 65_536,
    maxOutputBytes: 65_536,
    maxCandidates: 3,
    maxObjects: 4_096,
    maxSupplementarySearches: 0,
    maxCorrections: 2,
    maxTransientRetries: 1,
    maxConcurrentActions: 1,
    maxWallClockMs: 300_000,
  },
});

const taskRef: AgentTaskRefV1 = {
  kind: "agent-task",
  reference: versionRef("agent-task:workspace-1:command-1"),
  taskType: "source-ingestion",
  triggerMode: "embedded",
  modelDeploymentRef: policy.budgetPolicy.modelDeploymentRef,
  promptTemplateRef: policy.budgetPolicy.promptTemplateRef,
  toolPolicyRef: policy.toolPolicyRef,
  budgetPolicyRef: policy.budgetPolicy.policyRef,
  incrementSchemaRef: policy.incrementSchemaRef,
  validationPolicyRef: policy.validationPolicyRef,
};

const frozenInput: SourceIngestionFrozenInputV1 = SourceIngestionFrozenInputV1Schema.parse({
  schemaVersion: "1",
  workspaceId: "workspace-1",
  projectId: "project-1",
  ownerId: "actor-1",
  sources: [
    {
      sourceKey: "reading",
      reference: {
        kind: "registered-source",
        sourceVersionRef: {
          kind: "source-version",
          reference: versionRef("source-version:reading"),
        },
      },
      fileName: "reading.csv",
      mediaType: "text/csv",
      metadata: { name: "reading.csv" },
    },
    {
      sourceKey: "baseline",
      reference: {
        kind: "registered-source",
        sourceVersionRef: {
          kind: "source-version",
          reference: versionRef("source-version:baseline"),
        },
      },
      fileName: "baseline.csv",
      mediaType: "text/csv",
      metadata: { name: "baseline.csv" },
    },
  ],
  policyRef: policy.policyRef,
});

const task = {
  envelope: AgentTaskEnvelopeV1Schema.parse({
    schemaVersion: "1",
    agentTaskRef: taskRef,
    commandId: "command-1",
    idempotencyKey: "idempotency-1",
    taskType: "source-ingestion",
    triggerMode: "embedded",
    projectId: "project-1",
    actorId: "actor-1",
    parentRunRef: { kind: "workflow-run", reference: versionRef("workspace-1") },
    frozenInputRef: artifactRef("frozen-input"),
    modelDeploymentRef: policy.budgetPolicy.modelDeploymentRef,
    promptTemplateRef: policy.budgetPolicy.promptTemplateRef,
    toolPolicyRef: policy.toolPolicyRef,
    budgetPolicyRef: policy.budgetPolicy.policyRef,
    incrementSchemaRef: policy.incrementSchemaRef,
    validationPolicyRef: policy.validationPolicyRef,
    authorization: {
      schemaVersion: "1",
      authorizationContextRef: {
        kind: "authorization-context",
        reference: versionRef("authorization-1"),
      },
      actorId: "actor-1",
      projectId: "project-1",
      grantedCapabilities: ["agent-task.start"],
      spatialScopeRefs: [],
      sourceAccessGrantRefs: [],
      authorizationPolicyRef: versionRef("authorization-policy"),
      decidedAt: EPOCH,
      invocation: { kind: "human" },
    },
    frozenAuthorization: {
      schemaVersion: "1",
      authorizationContextRef: {
        kind: "authorization-context",
        reference: versionRef("authorization-1"),
      },
      actorId: "actor-1",
      projectId: "project-1",
      grantedCapabilities: ["agent-task.start"],
      spatialScopeRefs: [],
      sourceAccessGrantRefs: [],
      authorizationPolicyRef: versionRef("authorization-policy"),
      capturedAt: EPOCH,
    },
    createdAt: EPOCH,
  }),
  state: {
    schemaVersion: "1",
    agentTaskRef: taskRef,
    status: "running",
    taskVersion: 2,
    cancelRequested: false,
    latestCandidateVersion: 0,
    updatedAt: EPOCH,
  },
  budgetPolicy: policy.budgetPolicy,
  budgetLedger: {
    schemaVersion: "1",
    reserved: emptyAgentBudgetUsage(),
    used: emptyAgentBudgetUsage(),
    activeWallClockMs: 0,
    currentConcurrency: 0,
    ledgerVersion: 1,
    changedAt: EPOCH,
  },
} as unknown as AgentTaskSnapshotV1;

const catalogObservationRef = artifactRef("observation:catalog");
const sliceObservationRef = artifactRef("observation:slice");

const catalogCall = {
  toolRef: policy.catalogToolRef,
  input: { kind: "read-source-ingestion-catalog", sourceKey: "reading", offset: 0 },
  observationArtifactRef: catalogObservationRef,
};

const sliceCall = {
  toolRef: policy.sliceToolRef,
  input: {
    kind: "read-source-ingestion-slice",
    sourceKey: "reading",
    tableId: "table-1",
    offset: 0,
  },
  observationArtifactRef: sliceObservationRef,
};

const knownPlan = {
  schemaVersion: "1" as const,
  documents: [
    { sourceKey: "reading", documentType: "monitoring-observations" as const, evidence: [] },
  ],
  tables: [],
  issues: [],
  corrections: [],
};

const modelResponse = (value: unknown): StructuredCompletionResultV1<unknown> => ({
  schemaVersion: "1",
  invocationId: "agent-task:workspace-1:command-1:action:2",
  modelDeploymentRef: policy.budgetPolicy.modelDeploymentRef,
  serverBuildRef: versionRef("server-build"),
  modelVersionRef: versionRef("model-version"),
  usage: { available: true, inputTokens: 1, outputTokens: 1, totalTokens: 2 },
  rawResponseRef: { kind: "diagnostic-artifact", reference: versionRef("raw-response") },
  promptTemplateRef: policy.budgetPolicy.promptTemplateRef,
  outputSchemaRef: policy.incrementSchemaRef,
  value,
  finishReason: "stop",
});

const makeOptions = (
  overrides: Partial<SourceIngestionModelOptionsV1> = {},
): SourceIngestionModelOptionsV1 => ({
  policy,
  loadFrozenInput: async () => frozenInput,
  readObservation: async (_task, ref) => ({ observation: ref.reference.entityId }),
  persistArtifact: async () => artifactRef("candidate"),
  ...overrides,
});

describe("source ingestion model step", () => {
  it("separates per-call output from the cumulative task allowance", async () => {
    const expanded = { ...policy, maxOutputTokensPerInvocation: 16_384 };
    const taskWithRoom = {
      ...task,
      budgetPolicy: { ...task.budgetPolicy, maxOutputTokens: 131_072 },
    };
    const request = await renderSourceIngestionModelStep(
      makeOptions({
        policy: expanded,
        loadFrozenInput: async () => ({ ...frozenInput, sources: frozenInput.sources.slice(0, 1) }),
      }),
      taskWithRoom,
      {
        completedToolCalls: [catalogCall, sliceCall],
      },
    );
    expect(request.maxOutputTokens).toBe(16_384);
    const legacy = await renderSourceIngestionModelStep(
      makeOptions({
        loadFrozenInput: async () => ({ ...frozenInput, sources: frozenInput.sources.slice(0, 1) }),
      }),
      taskWithRoom,
      {
        completedToolCalls: [catalogCall, sliceCall],
      },
    );
    expect(legacy.maxOutputTokens).toBe(4_096);
  });
  it("renders frozen short source keys and only trusted completed observations", async () => {
    const readObservation = vi.fn(async () => ({ cells: [{ row: 1, column: 1, text: "P1" }] }));
    const options = makeOptions({
      readObservation,
      loadFrozenInput: async () => ({ ...frozenInput, sources: frozenInput.sources.slice(0, 1) }),
    });

    const request = await renderSourceIngestionModelStep(options, task, {
      completedToolCalls: [catalogCall, sliceCall],
    });

    const payload = JSON.parse(request.messages[1]!.content);
    expect(payload.sources).toEqual([
      { sourceKey: "reading", fileName: "reading.csv", mediaType: "text/csv" },
    ]);
    expect(payload.completedObservations).toEqual([
      {
        kind: "read-source-ingestion-catalog",
        sourceKey: "reading",
        offset: 0,
        observation: { cells: [{ row: 1, column: 1, text: "P1" }] },
      },
      {
        kind: "read-source-ingestion-slice",
        sourceKey: "reading",
        tableId: "table-1",
        offset: 0,
        observation: { cells: [[1, 1, "P1"]] },
      },
    ]);
    expect(readObservation).toHaveBeenCalledTimes(2);
    expect(readObservation).toHaveBeenCalledWith(task, catalogObservationRef);
    expect(readObservation).toHaveBeenCalledWith(task, sliceObservationRef);
    // 冻结清单只暴露短选项，不把真实来源引用或工件路径交给模型。
    expect(request.messages[1]!.content).not.toContain("source-version:reading");
    expect(request.messages[1]!.content).not.toContain("frozen-input");
  });

  it("keeps the model schema strict over the frozen source keys", async () => {
    const request = await renderSourceIngestionModelStep(
      makeOptions({
        loadFrozenInput: async () => ({ ...frozenInput, sources: frozenInput.sources.slice(0, 1) }),
      }),
      task,
      { completedToolCalls: [catalogCall, sliceCall] },
    );
    const schema = request.outputSchema;

    expect(
      schema?.safeParse({ kind: "read-source-ingestion-catalog", sourceKey: "reading" }).success,
    ).toBe(true);
    expect(
      schema?.safeParse({ kind: "read-source-ingestion-slice", sourceKey: "reading" }).success,
    ).toBe(true);
    expect(schema?.safeParse({ kind: "submit-ingestion-plan", plan: knownPlan }).success).toBe(
      true,
    );
    for (const invalid of [
      { kind: "read-source-ingestion-catalog", sourceKey: "unknown" },
      { kind: "read-source-ingestion-catalog", sourceKey: "reading", offset: 0 },
      { kind: "read-source-ingestion-catalog", sourceKey: "reading", sourceOption: 1 },
      {
        kind: "read-source-ingestion-slice",
        sourceKey: "reading",
        sourceVersionRef: {
          kind: "source-version",
          reference: versionRef("source-version:reading"),
        },
      },
      { kind: "submit-ingestion-plan", plan: { ...knownPlan, extra: true } },
      { kind: "unexpected-action" },
    ])
      expect(schema?.safeParse(invalid).success).toBe(false);
  });

  it.each([
    {
      name: "unknown source",
      call: { ...catalogCall, input: { ...catalogCall.input, sourceKey: "unknown" } },
    },
    {
      name: "invalid action",
      call: { ...catalogCall, input: { ...catalogCall.input, extra: true } },
    },
    {
      name: "tool mismatch",
      call: { ...catalogCall, toolRef: policy.sliceToolRef },
    },
    {
      name: "non content observation",
      call: {
        ...catalogCall,
        observationArtifactRef: {
          kind: "diagnostic-artifact",
          reference: versionRef("observation"),
        },
      },
    },
  ])("rejects an untrusted completed tool call: $name", async ({ call }) => {
    const readObservation = vi.fn(async () => ({}));
    await expect(
      renderSourceIngestionModelStep(makeOptions({ readObservation }), task, {
        completedToolCalls: [call],
      }),
    ).rejects.toMatchObject({ details: { code: "AGENT_INPUT_INVALID", retryable: false } });
    expect(readObservation).not.toHaveBeenCalled();
  });

  it("maps a short source key to the frozen read tool and advances paging on the host", async () => {
    const options = makeOptions();

    await expect(
      interpretSourceIngestionModelStep(
        options,
        modelResponse({ kind: "read-source-ingestion-catalog", sourceKey: "reading" }),
        task,
        { completedToolCalls: [catalogCall] },
      ),
    ).resolves.toEqual({
      kind: "tool-request",
      toolRef: policy.catalogToolRef,
      toolInput: {
        kind: "read-source-ingestion-catalog",
        sourceKey: "reading",
        offset: 50,
      },
    });

    await expect(
      interpretSourceIngestionModelStep(
        options,
        modelResponse({
          kind: "read-source-ingestion-slice",
          sourceKey: "reading",
          tableId: "table-1",
        }),
        task,
        { completedToolCalls: [sliceCall] },
      ),
    ).resolves.toEqual({
      kind: "tool-request",
      toolRef: policy.sliceToolRef,
      toolInput: {
        kind: "read-source-ingestion-slice",
        sourceKey: "reading",
        tableId: "table-1",
        offset: 50,
      },
    });
  });

  it("submits a plan as candidate and increment artifacts after a completed observation", async () => {
    const persistArtifact = vi.fn(async (input: { purposeCode: string }) =>
      artifactRef(input.purposeCode),
    );
    const outcome = await interpretSourceIngestionModelStep(
      makeOptions({ persistArtifact }),
      modelResponse({ kind: "submit-ingestion-plan", plan: knownPlan }),
      task,
      { completedToolCalls: [sliceCall] },
    );

    expect(outcome.kind).toBe("completed");
    if (outcome.kind !== "completed") throw new Error("expected a completed outcome");
    expect(outcome.candidatePayload).toEqual({ kind: "source-ingestion-plan", plan: knownPlan });
    expect(outcome.candidate).toMatchObject({
      candidateVersion: 1,
      parentCandidateVersion: 0,
      disposition: "pending",
    });
    expect(persistArtifact).toHaveBeenCalledTimes(2);
    expect(persistArtifact.mock.calls.map(([input]) => input.purposeCode)).toEqual([
      "agent-candidate",
      "agent-increment",
    ]);
  });

  it.each([
    { name: "no observation", context: undefined },
    {
      name: "unknown plan source",
      context: { completedToolCalls: [sliceCall] },
      plan: {
        ...knownPlan,
        documents: [
          { sourceKey: "unknown", documentType: "monitoring-observations" as const, evidence: [] },
        ],
      },
    },
  ])("refuses to submit a plan with $name", async ({ context, plan }) => {
    const persistArtifact = vi.fn(async () => artifactRef("candidate"));
    await expect(
      interpretSourceIngestionModelStep(
        makeOptions({ persistArtifact }),
        modelResponse({ kind: "submit-ingestion-plan", plan: plan ?? knownPlan }),
        task,
        context,
      ),
    ).rejects.toMatchObject({ details: { code: "AGENT_VALIDATION_REJECTED", retryable: true } });
    expect(persistArtifact).not.toHaveBeenCalled();
  });

  it("refuses an unknown short source and any extra model field", async () => {
    const persistArtifact = vi.fn(async () => artifactRef("candidate"));
    const options = makeOptions({ persistArtifact });

    await expect(
      interpretSourceIngestionModelStep(
        options,
        modelResponse({ kind: "read-source-ingestion-catalog", sourceKey: "unknown" }),
        task,
      ),
    ).rejects.toMatchObject({ details: { code: "AGENT_VALIDATION_REJECTED" } });
    await expect(
      interpretSourceIngestionModelStep(
        options,
        modelResponse({
          kind: "read-source-ingestion-catalog",
          sourceKey: "reading",
          extra: true,
        }),
        task,
      ),
    ).rejects.toMatchObject({ details: { code: "AGENT_VALIDATION_REJECTED" } });
    expect(persistArtifact).not.toHaveBeenCalled();
  });

  it("refuses a frozen input bound to another project or actor", async () => {
    await expect(
      renderSourceIngestionModelStep(
        makeOptions({
          loadFrozenInput: async () => ({ ...frozenInput, projectId: "project-2" }),
        }),
        task,
      ),
    ).rejects.toMatchObject({ details: { code: "AGENT_INPUT_INVALID" } });
  });

  it("exposes runner-shaped model callbacks without a second model loop", async () => {
    const step = createSourceIngestionModelStep(makeOptions());
    expect(typeof step.renderModelStep).toBe("function");
    expect(typeof step.interpretModelStep).toBe("function");
    await expect(step.renderModelStep(task, undefined, undefined)).resolves.toMatchObject({
      domainTool: {
        toolRef: policy.catalogToolRef,
        input: { kind: "read-source-ingestion-catalog", sourceKey: "reading", offset: 0 },
      },
    });
  });

  it("reads each frozen source through budgeted tools before the first model call", async () => {
    const step = createSourceIngestionModelStep(makeOptions());
    const catalog = await step.renderModelStep(task, undefined, {
      completedToolCalls: [catalogCall, sliceCall],
    });
    expect(catalog.domainTool).toMatchObject({
      input: { kind: "read-source-ingestion-catalog", sourceKey: "baseline", offset: 0 },
    });
  });
});
