import {
  ProjectRuleInputV1Schema,
  RuleRuntimeFactManifestV1Schema,
  RuleRuntimeFactCandidateV1Schema,
  RuleRuntimeFactSourceV1Schema,
} from "@riskflow/contracts/project-rules";
import {
  validateRuleRuntimeFactCandidate,
  type RuleRuntimeFactValidationPortsV1,
} from "../src/project-rules/runtime-facts.js";
import {
  AgentTaskEnvelopeV1Schema,
  AgentTaskBudgetPolicyV2Schema,
  createAgentTaskState,
  initialAgentBudgetLedger,
  type AgentTaskSnapshotV1,
} from "../src/agent-runtime/index.js";
import type { ContentArtifactRefV1 } from "@riskflow/contracts/ports";

export const ref = (entityId: string) => ({ entityId, versionId: "1" });
export const content = (entityId: string) => ({
  kind: "content-artifact" as const,
  reference: ref(entityId),
});
export const at = "2030-01-01T00:00:00Z";
export const taskFixture = (
  id: string,
  manifestRef: ContentArtifactRefV1 = content("fact-manifest"),
): AgentTaskSnapshotV1 => {
  const refs = {
    modelDeploymentRef: ref("synthetic-model"),
    promptTemplateRef: ref("fact-prompt"),
    toolPolicyRef: ref("fact-tools"),
    budgetPolicyRef: ref("fact-budget"),
    incrementSchemaRef: ref("fact-increment"),
    validationPolicyRef: ref("fact-validation"),
  };
  const agentTaskRef = {
    kind: "agent-task",
    reference: ref(id),
    taskType: "rule-fact-extraction",
    triggerMode: "embedded",
    ...refs,
  };
  const authorization = {
    schemaVersion: "2",
    authorizationContextRef: {
      kind: "authorization-context",
      reference: ref("synthetic-authorization"),
    },
    actorId: "synthetic-reader",
    projectId: "project-a",
    grantedActions: [
      "manage-assistant-task",
      "submit-rule-and-knowledge-revision",
      "read-audit-and-trace",
      "accept-identification-results",
      "accept-or-revise-scoring",
      "adopt-and-close-response",
      "approve-calibration",
    ],
    spatialScopeRefs: [],
    sourceAccessGrantRefs: [],
    authorizationPolicyRef: ref("synthetic-authorization-policy"),
    decidedAt: at,
    invocation: { kind: "human" },
  };
  const envelope = AgentTaskEnvelopeV1Schema.parse({
    schemaVersion: "1",
    agentTaskRef,
    commandId: id,
    idempotencyKey: id,
    taskType: "rule-fact-extraction",
    triggerMode: "embedded",
    projectId: "project-a",
    actorId: "synthetic-reader",
    parentRunRef: { kind: "workflow-run", reference: ref(`${id}:parent`) },
    frozenInputRef: manifestRef,
    ...refs,
    authorization,
    frozenAuthorization: {
      schemaVersion: "1",
      authorizationContextRef: authorization.authorizationContextRef,
      actorId: authorization.actorId,
      projectId: authorization.projectId,
      grantedActions: authorization.grantedActions,
      spatialScopeRefs: [],
      sourceAccessGrantRefs: [],
      authorizationPolicyRef: authorization.authorizationPolicyRef,
      capturedAt: at,
    },
    createdAt: at,
  });
  const budgetPolicy = AgentTaskBudgetPolicyV2Schema.parse({
    schemaVersion: "2",
    policyRef: refs.budgetPolicyRef,
    modelDeploymentRef: refs.modelDeploymentRef,
    promptTemplateRef: refs.promptTemplateRef,
    toolPolicyRef: refs.toolPolicyRef,
    harnessPolicyRef: ref("shared-harness"),
    maxTurns: 4,
    maxWeightedTokens: 2097152,
    outputTokenWeight: 4,
    maxCandidates: 100,
    maxObjects: 10000,
    maxTransientRetries: 2,
    maxConcurrentActions: 1,
    maxWallClockMs: 600000,
  });
  return {
    envelope,
    state: createAgentTaskState({ envelope, now: at }),
    budgetPolicy,
    budgetLedger: initialAgentBudgetLedger(budgetPolicy, at),
  };
};
export const fixture = () => {
  const release = { kind: "knowledge-release", reference: ref("rules") } as const;
  const context = {
    subject: {
      kind: "process-node",
      processModelReleaseRef: { kind: "process-model-release", reference: ref("process") },
      nodeId: "node-a",
    },
    spatialScopeRef: { kind: "spatial-scope", reference: ref("space-a") },
    applicabilitySnapshotRef: {
      kind: "applicability-metadata-snapshot",
      reference: ref("applicability-a"),
    },
  } as const;
  const targetRef = {
    kind: "monitoring-point",
    monitoringSeriesRef: { kind: "monitoring-series", reference: ref("settlement-series") },
  } as const;
  const manifest = RuleRuntimeFactManifestV1Schema.parse({
    schemaVersion: "1",
    projectId: "project-a",
    inputSnapshotRef: { kind: "identification-input-snapshot", reference: ref("input-a") },
    projectRuleSnapshot: {
      schemaVersion: "2",
      projectId: "project-a",
      projectRevisionRef: { kind: "project-revision", reference: ref("project-a") },
      observedAt: at,
      bindings: [
        {
          scopeId: "scope-a",
          releaseRef: release,
          documentRef: content("rule-document"),
          contexts: [
            { ...context, requiredManifestRef: content("required-manifest"), manualChecks: [] },
          ],
        },
      ],
    },
    requirements: [
      {
        requirementId: "settlement",
        requiredManifestRef: content("required-manifest"),
        ruleSetReleaseRef: release,
        ruleRef: ref("settlement-rule"),
        inputId: "S",
        context,
        targetRef,
        timeScope: { kind: "instant", at },
      },
    ],
    createdBy: "synthetic-reader",
    createdAt: at,
  });
  const source = RuleRuntimeFactSourceV1Schema.parse({
    kind: "monitoring-sample",
    monitoringSnapshotRef: { kind: "monitoring-snapshot", reference: ref("monitoring-a") },
    monitoringSeriesRef: targetRef.monitoringSeriesRef,
    sampleVersionRef: { kind: "monitoring-sample-version", reference: ref("sample-a") },
  });
  const evidence = {
    kind: "file",
    originalRef: { kind: "material-original", reference: ref("original") },
    parseResultRef: { kind: "material-parse-result", reference: ref("parse") },
    locator: {
      sourceSegmentId: "sample-row",
      location: {
        kind: "table",
        sheet: "监测",
        table: "测点",
        rowRange: { start: 1, end: 1 },
        columnRange: { start: 2, end: 2 },
      },
    },
  } as const;
  const declaration = ProjectRuleInputV1Schema.parse({
    inputId: "S",
    meaning: "累计沉降",
    dataType: "number",
    unit: "mm",
    target: "settlement-series",
    allowedSourceKinds: ["file"],
    valueDomain: { min: -1000, max: 1000 },
  });
  const candidate = RuleRuntimeFactCandidateV1Schema.parse({
    schemaVersion: "1",
    candidateVersion: 1,
    manifestRef: content("fact-manifest"),
    operations: [
      {
        operation: "propose-fact",
        requirementId: "settlement",
        source,
        value: 12,
        unit: "mm",
        rationale: "冻结测点读数",
      },
    ],
  });
  const ports: RuleRuntimeFactValidationPortsV1 = {
    readInput: async () => declaration,
    readSource: async () => ({
      kind: "registered",
      source,
      targetRef,
      timeScope: { kind: "instant", at },
      evidence: [evidence],
      value: { value: 12, unit: "mm" },
    }),
  };
  const run = (value = candidate) =>
    validateRuleRuntimeFactCandidate({
      manifest,
      manifestRef: candidate.manifestRef,
      candidate: value,
      ports,
    });
  return { manifest, candidate, declaration, ports, source, targetRef, evidence, run };
};
