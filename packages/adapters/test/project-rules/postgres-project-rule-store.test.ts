import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isDeepStrictEqual } from "node:util";
import type { VersionReference } from "@riskflow/contracts/common";
import {
  ContentArtifactRefV1Schema,
  type AgentTaskRefV1,
  type AuthorizationContextV2,
} from "@riskflow/contracts/ports";
import {
  StructuredScoringRuleSchema,
  type StructuredScoringRule,
} from "@riskflow/contracts/records";
import {
  ProjectRuleDraftDocumentV1Schema,
  ProjectRuleSetDocumentV1Schema,
  ProjectRuleValidationResultV1Schema,
  RuleClauseInventoryV1Schema,
  RuleCompilationActionV1Schema,
  RuleCompilationCandidateV1Schema,
  RuleCompilationCommandV1Schema,
  RuleCompilationRevisionV1Schema,
  RuleCompilationQueryV1Schema,
} from "@riskflow/contracts/project-rules";
import { ProjectRuleCompilationInputSnapshotV1Schema } from "@riskflow/contracts/workflows";
import {
  AgentTaskBudgetPolicySchema,
  AgentTaskDefinitionMetadataV1Schema,
  AgentTaskDefinitionRegistry,
  buildCompletedAgentTaskResult,
  prepareAgentTaskStart,
  type AgentTaskDefinitionV1,
} from "@riskflow/core/agent-runtime";
import { ArtifactPutCommandV1Schema } from "@riskflow/core/artifacts";
import { authorizationScopeDigest } from "@riskflow/core/retrieval";
import { StructuredScoringRuleDocumentV1Schema } from "@riskflow/core/scoring-rules";
import {
  initialRunVersionId,
  workflowEntryIdentityFor,
  workflowRequestDigest,
  workflowRunIdentityFor,
  WorkflowGraphResultRowV1Schema,
  WorkflowGraphRunStateV1Schema,
} from "@riskflow/core/workflow";
import { PostgresAgentTaskAdapter } from "../../src/agent-runtime/index.js";
import { startProjectRuleFixture } from "./fixture.js";
import { CLEANING_TEST_TIMESTAMP as at } from "../engineering-data/cleaning/fixture.js";
import { DomainEventV1Schema } from "@riskflow/contracts/events";
import { MaterialReaderV1 } from "@riskflow/core/materials";
import { PostgresIdempotentConsumer } from "../../src/postgres/idempotent-consumer.js";
import { createPostgresRuntime } from "../../src/postgres/pool.js";
import { createDeploymentGovernedRuleRuntimeV2 } from "../../../../scripts/deployment/composition/identification.mjs";
import { PROJECT_RULE_RUNTIME_SUPPLEMENT_PURPOSE_V1 } from "@riskflow/core/project-rules";
import { PostgresProjectRuleSourceUsageReaderV1 } from "../../src/project-rules/index.js";

const versionRef = (entityId: string, versionId = "1"): VersionReference => ({
  entityId,
  versionId,
});

const syntheticCompilationPolicy = AgentTaskBudgetPolicySchema.parse({
  schemaVersion: "1",
  policyRef: versionRef("synthetic-project-rule-budget"),
  modelDeploymentRef: versionRef("synthetic-project-rule-model"),
  promptTemplateRef: versionRef("synthetic-project-rule-prompt"),
  toolPolicyRef: versionRef("synthetic-project-rule-tools"),
  maxModelInvocations: 2,
  maxToolInvocations: 2,
  maxContextTokens: 4_096,
  maxInputBytes: 262_144,
  maxOutputBytes: 262_144,
  maxCandidates: 2,
  maxObjects: 16,
  maxSupplementarySearches: 0,
  maxCorrections: 0,
  maxTransientRetries: 0,
  maxConcurrentActions: 1,
  maxWallClockMs: 600_000,
});

/** 合成定义只驱动真实 C08 状态机；模型与领域工具由 worker 测试覆盖。 */
const syntheticCompilationDefinition: AgentTaskDefinitionV1 = {
  metadata: AgentTaskDefinitionMetadataV1Schema.parse({
    schemaVersion: "1",
    definitionRef: versionRef("synthetic-project-rule-definition"),
    taskType: "project-rule-compilation",
    toolPolicyRef: syntheticCompilationPolicy.toolPolicyRef,
    incrementSchemaRef: versionRef("synthetic-project-rule-increment"),
    validationPolicyRef: versionRef("synthetic-project-rule-validation"),
    supportedTriggerModes: ["embedded"],
    allowedToolRefs: [],
    resultFamilies: ["project-rule-draft"],
  }),
  budgetPolicy: syntheticCompilationPolicy,
  actionSchema: RuleCompilationActionV1Schema,
  incrementSchema: RuleCompilationCandidateV1Schema,
  candidateSchema: RuleCompilationCandidateV1Schema,
  tools: [],
  measureCandidateUsage: () => ({ candidates: 1, objects: 0 }),
  validateCandidate: () => {
    throw new Error("synthetic definition does not run validation");
  },
  finalizeCandidate: () => {
    throw new Error("synthetic definition does not run finalization");
  },
};

describe.sequential("工程规则编制会话持久化", () => {
  let f: Awaited<ReturnType<typeof startProjectRuleFixture>>;
  let agentTasks: PostgresAgentTaskAdapter;
  beforeAll(async () => {
    f = await startProjectRuleFixture();
    agentTasks = new PostgresAgentTaskAdapter({
      db: f.fixture.runtime.db,
      registry: new AgentTaskDefinitionRegistry([syntheticCompilationDefinition]),
      transactionUnit: f.fixture.transactionUnit,
      artifactStore: f.fixture.artifactStore,
      referenceGuard: f.fixture.artifactRegistry,
      authorization: f.fixture.access,
      now: () => new Date(at),
    });
  }, 120_000);
  afterAll(async () => {
    await f?.close();
  });
  const input = async (
    id: string,
    action: unknown,
    artifactRef: Awaited<ReturnType<typeof f.put>>,
  ) => ({
    projectId: f.world.projectId,
    command: RuleCompilationCommandV1Schema.parse({
      schemaVersion: "1",
      commandId: id,
      idempotencyKey: id,
      issuedAt: at,
      action,
    }),
    authorization: await f.world.authorizeBranch(id, "knowledge-modeling.submit-revision", []),
    artifactRef,
  });
  const read = async (sessionId: string) =>
    f.store.readSession({
      projectId: f.world.projectId,
      sessionId,
      requestId: `read:${sessionId}`,
      authorization: await f.world.authorizeBranch(
        `read:${sessionId}`,
        "knowledge-modeling.governance-read",
        [],
      ),
    });
  const secondAt = (seconds: number): string =>
    new Date(Date.parse(at) + seconds * 1_000).toISOString();
  const readPublished = async (
    requestId: string,
    releaseRef?: import("@riskflow/contracts/ports").KnowledgeReleaseRefV1,
  ) =>
    f.store.readPublishedDocuments({
      projectId: f.world.projectId,
      requestId,
      limit: 128,
      ...(releaseRef ? { releaseRef } : {}),
      authorization: await f.world.authorizeBranch(
        requestId,
        "knowledge-modeling.governance-read",
        [],
      ),
    });
  const runtimeGate = async (
    requestId: string,
    releaseRef: import("@riskflow/contracts/ports").KnowledgeReleaseRefV1,
    phase: "preparation" | "in-flight" = "in-flight",
  ) =>
    f.store.checkRuntimeSources({
      projectId: f.world.projectId,
      requestId,
      releaseRef,
      scopeId: "A",
      phase,
      authorization: await f.world.authorizeBranch(
        requestId,
        "knowledge-modeling.governance-read",
        [],
      ),
    });
  const prepareCurrent = async (requestId: string, sessionId = "session-create") => {
    const session = await read(sessionId);
    if (session === undefined) throw new Error("project-rule session is missing");
    return f.store.readPreparation({
      projectId: f.world.projectId,
      sessionId: session.sessionId,
      expectedRevision: session.revision,
      requestId,
      authorization: await f.world.authorizeBranch(
        requestId,
        "knowledge-modeling.governance-read",
        [],
      ),
    });
  };
  const readRevision = async (reference: VersionReference, requestId: string) =>
    f.store.readRevision({
      projectId: f.world.projectId,
      reference,
      requestId,
      authorization: await f.world.authorizeBranch(
        requestId,
        "knowledge-modeling.governance-read",
        [],
      ),
    });
  const putAgentArtifact = async (
    authorization: AuthorizationContextV2,
    artifactId: string,
    purposeCode: string,
    body: unknown,
    artifactKind: "content" | "diagnostic",
  ) => {
    const action = authorization.grantedActions[0];
    if (action === undefined) throw new Error("agent authorization has no action");
    return (
      await f.fixture.artifactStore.put(
        ArtifactPutCommandV1Schema.parse({
          schemaVersion: "1",
          commandId: `${artifactId}:put`,
          idempotencyKey: `${artifactId}:put`,
          projectId: authorization.projectId,
          actorId: authorization.actorId,
          issuedAt: authorization.decidedAt,
          authorization,
          requiredAction: action,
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
          yield new TextEncoder().encode(JSON.stringify(body));
        })(),
      )
    ).artifactRef;
  };
  const createAttempt = async (options: {
    id: string;
    baseSecond: number;
    preparation: Awaited<ReturnType<typeof prepareCurrent>>;
    status: "ready" | "failed";
    sessionVersionId?: string;
    artifactDraftReference?: VersionReference;
    publicationReady?: boolean;
    missingInput?: boolean;
    manualSourceIds?: readonly string[];
    scoringRule?: { rule: StructuredScoringRule; sourceIds: readonly string[] };
    retainedScoringMembers?: ReturnType<
      typeof StructuredScoringRuleDocumentV1Schema.parse
    >["members"];
  }) => {
    const baseAt = secondAt(options.baseSecond);
    const taskAt = secondAt(options.baseSecond + 1);
    const completedAt = secondAt(options.baseSecond + 6);
    const sessionRef = {
      kind: "rule-compilation-session" as const,
      reference: {
        entityId: options.preparation.session.sessionId,
        versionId: options.sessionVersionId ?? String(options.preparation.session.revision),
      },
    };
    const expectedRevision = Number(sessionRef.reference.versionId);
    const draftRef = versionRef(`${options.id}:draft`);
    const publishedBase = options.preparation.publishedBase;
    const inventoryRef =
      publishedBase?.inventory.reference ?? versionRef(`${options.id}:inventory`);
    const graphVersion = versionRef("synthetic-project-rule-graph");
    const entryIdentity = workflowEntryIdentityFor({
      projectId: f.world.projectId,
      entryMode: "project-rule-compilation",
      frozenRefs: [options.preparation.session.inputManifestRef, sessionRef],
      executionBatchId: options.id,
    });
    const identity = workflowRunIdentityFor({
      projectId: f.world.projectId,
      entryMode: "project-rule-compilation",
      entryIdentity,
      graphVersion,
    });
    const workflowAuthorization = await f.world.authorizeBranch(
      options.id,
      "workflow.start-run",
      [],
    );
    const runVersionId = initialRunVersionId({
      runId: identity.runRef.reference.entityId,
      entryMode: "project-rule-compilation",
      recordedAt: baseAt,
    });
    const runState = WorkflowGraphRunStateV1Schema.parse({
      schemaVersion: "1",
      projectId: f.world.projectId,
      runId: identity.runRef.reference.entityId,
      runVersionId,
      entryMode: "project-rule-compilation",
      entryIdentity,
      graphVersion,
      stage: "finalize",
      status: "running",
      assessmentRunRefs: [],
      acceptedRiskRecordRefs: [],
      assessmentRecordRefs: [],
      warningRecordRefs: [],
      responseRecommendationRefs: [],
      deviationRecordRefs: [],
      calibrationSuggestionRefs: [],
      recordedAt: baseAt,
    });
    const runStateArtifactRef = await f.workflow.bodies.putBody({
      projectId: f.world.projectId,
      actorId: workflowAuthorization.actorId,
      commandId: `${options.id}:run-body`,
      invocationId: options.id,
      issuedAt: baseAt,
      artifactId: `synthetic-project-rule-run-state:${options.id}`,
      body: { bodyKind: "run-state", runState },
      authorization: workflowAuthorization,
    });
    const runRow = WorkflowGraphResultRowV1Schema.parse({
      schemaVersion: "1",
      projectId: f.world.projectId,
      resultKind: "run-state",
      resultId: identity.runRef.reference.entityId,
      resultVersionId: runVersionId,
      runId: identity.runRef.reference.entityId,
      runVersionId,
      threadId: identity.threadId,
      entryMode: "project-rule-compilation",
      commandId: `${options.id}:run-state`,
      idempotencyKey: `${options.id}:run-state`,
      requestDigest: workflowRequestDigest(runState),
      actorRef: workflowAuthorization.actorId,
      authorizationContextRef: workflowAuthorization.authorizationContextRef,
      authorizationScopeDigest: authorizationScopeDigest(workflowAuthorization),
      validAt: baseAt,
      recordedAt: baseAt,
      persistedAt: baseAt,
      auditEntryId: `${options.id}:run-state:audit`,
      artifactRef: runStateArtifactRef,
      stage: "finalize",
      frozenRefs: [options.preparation.session.inputManifestRef, sessionRef],
    });
    await f.fixture.transactionUnit.execute(
      {
        projectId: f.world.projectId,
        commandKind: "workflow.project-rule-state",
        commandId: runRow.commandId,
        idempotencyKey: runRow.idempotencyKey,
        payload: { runId: runRow.runId, resultId: runRow.resultId },
        actorRef: runRow.actorRef,
        authorizationContextRef: runRow.authorizationContextRef,
        issuedAt: runRow.recordedAt,
      },
      async (context) => {
        await f.workflow.registrationStore.assertCurrentRunVersion(
          {
            projectId: f.world.projectId,
            runId: runRow.runId,
            expectedRunVersionId: undefined,
          },
          context,
        );
        const registered = await f.workflow.registrationStore.registerRow(
          { row: runRow, occurredAt: runRow.recordedAt },
          context,
        );
        if (registered.kind !== "registered")
          throw new Error("synthetic C30 run registration conflicted");
        return {
          resultRef: identity.runRef,
          events: [],
          audit: {
            auditEntryId: runRow.auditEntryId,
            projectId: f.world.projectId,
            actorRef: runRow.actorRef,
            action: "workflow.project-rule-state",
            targetRef: identity.runRef,
            version: identity.runRef.reference,
            authorizationContextRef: runRow.authorizationContextRef,
            occurredAt: baseAt,
            recordedAt: baseAt,
            commandId: runRow.commandId,
            idempotencyKey: runRow.idempotencyKey,
          },
        };
      },
    );
    const taskAuthorization = await f.world.authorizeBranch(
      `${options.id}:task`,
      "agent-task.start-task",
      [],
    );
    const frozenInput = ProjectRuleCompilationInputSnapshotV1Schema.parse({
      schemaVersion: "1",
      workflowRunRef: identity.runRef,
      compilationSessionRef: sessionRef,
      projectRevisionRef: options.preparation.manifest.projectRevisionRef,
      inputManifestRef: options.preparation.session.inputManifestRef,
      ...(options.preparation.baseRevision === undefined
        ? {}
        : { baseDraftRef: options.preparation.baseRevision.draftArtifactRef }),
      feedbackRefs: options.preparation.feedbackRefs,
      createdBy: taskAuthorization.actorId,
      createdAt: baseAt,
    });
    const frozenInputRef = await f.put(
      `${options.id}-frozen-input`,
      "knowledge-modeling.project-rule-input-snapshot",
      frozenInput,
    );
    const prepared = prepareAgentTaskStart(
      {
        kind: "start-task",
        commandId: `${options.id}:task`,
        idempotencyKey: `${options.id}:task`,
        projectId: f.world.projectId,
        actorId: taskAuthorization.actorId,
        issuedAt: taskAt,
        authorization: taskAuthorization,
        payload: {
          taskType: "project-rule-compilation",
          triggerMode: "embedded",
          parentRunRef: identity.runRef,
          frozenInputRef,
          modelDeploymentRef: syntheticCompilationPolicy.modelDeploymentRef,
          promptTemplateRef: syntheticCompilationPolicy.promptTemplateRef,
          toolPolicyRef: syntheticCompilationPolicy.toolPolicyRef,
          budgetPolicyRef: syntheticCompilationPolicy.policyRef,
          incrementSchemaRef: syntheticCompilationDefinition.metadata.incrementSchemaRef,
          validationPolicyRef: syntheticCompilationDefinition.metadata.validationPolicyRef,
        },
      },
      syntheticCompilationDefinition,
      taskAt,
    );
    await agentTasks.createTask(prepared);
    const claim = await agentTasks.claim({
      workerId: `worker:${options.id}`,
      leaseDurationMs: 600_000,
      now: secondAt(options.baseSecond + 2),
    });
    if (
      claim?.task.envelope.agentTaskRef.reference.entityId !== prepared.taskRef.reference.entityId
    )
      throw new Error(`real C08 task ${options.id} was not claimed`);
    if (options.status === "ready") {
      const taskAuthorizationFromClaim = claim.task.envelope.authorization;
      const intentArtifactRef = await putAgentArtifact(
        taskAuthorizationFromClaim,
        `${options.id}:intent`,
        "agent-action-intent",
        { action: "synthetic-project-rule-completion" },
        "diagnostic",
      );
      const actionResultArtifactRef = await putAgentArtifact(
        taskAuthorizationFromClaim,
        `${options.id}:action-result`,
        "agent-action-result",
        { outcome: "completed" },
        "diagnostic",
      );
      const actionId = `${options.id}:action`;
      const reservation = await agentTasks.reserveAction({
        taskRef: prepared.taskRef,
        workerId: claim.workerId,
        leaseToken: claim.leaseToken,
        actionId,
        reservationId: `${actionId}:reservation`,
        actionType: "model-invocation",
        sequence: 1,
        idempotencyKey: `${actionId}:idempotency`,
        intentArtifactRef,
        now: secondAt(options.baseSecond + 3),
      });
      await agentTasks.completeAction({
        taskRef: prepared.taskRef,
        workerId: claim.workerId,
        leaseToken: claim.leaseToken,
        actionId,
        resultRef: { kind: "project-rule-draft", reference: draftRef },
        resultArtifactRef: actionResultArtifactRef,
        usage: { ...reservation.reservation.amount, modelInvocations: 1 },
        activeWallClockMs: 1_000,
        now: secondAt(options.baseSecond + 4),
      });
      await agentTasks.completeTask({
        taskRef: prepared.taskRef,
        workerId: claim.workerId,
        leaseToken: claim.leaseToken,
        resultRef: buildCompletedAgentTaskResult(prepared.taskRef, {
          kind: "project-rule-draft",
          reference: draftRef,
        }),
        now: secondAt(options.baseSecond + 5),
      });
    } else {
      await agentTasks.failTask({
        taskRef: prepared.taskRef,
        workerId: claim.workerId,
        leaseToken: claim.leaseToken,
        error: {
          schemaVersion: "1",
          code: "AGENT_VALIDATION_REJECTED",
          category: "validation",
          retryable: false,
          stage: "project-rule.synthetic-failure",
          occurredAt: secondAt(options.baseSecond + 3),
        },
        now: secondAt(options.baseSecond + 3),
      });
    }
    const supplement = options.preparation.manifest.sources[0]!;
    const scoringRule =
      options.scoringRule === undefined
        ? undefined
        : StructuredScoringRuleSchema.parse({
            ...options.scoringRule.rule,
            evidenceLocator: {
              kind: "project-rule-clause",
              clauseInventoryRef: inventoryRef,
              clauseId: "A",
            },
          });
    const draft = ProjectRuleDraftDocumentV1Schema.parse({
      schemaVersion: "1",
      reference: options.artifactDraftReference ?? draftRef,
      projectId: f.world.projectId,
      projectRevisionRef: options.preparation.manifest.projectRevisionRef,
      applicabilitySnapshotRef: options.preparation.manifest.applicabilitySnapshotRef,
      sources: options.preparation.manifest.sources,
      clauseInventoryRef: inventoryRef,
      members: scoringRule
        ? [
            ...(publishedBase?.document.members.filter(
              (member) => member.ruleId !== scoringRule.ruleId,
            ) ?? []),
            {
              ruleId: scoringRule.ruleId,
              versionId: scoringRule.ruleVersion.versionId,
              name: "合成评分规则候选，待甲方复核",
              scopeIds: ["A"],
              applicability: scoringRule.applicabilityConditions,
              inputs: [],
              sourceIds: [...options.scoringRule!.sourceIds],
              exceptionRuleRefs: [],
              purpose: "objective-scoring",
              scoringCandidateRef: scoringRule.ruleVersion,
            },
          ]
        : (publishedBase?.document.members ?? [
            {
              ruleId: `${options.id}:manual-rule`,
              versionId: "1",
              name: "合成人工核查规则",
              scopeIds: ["A"],
              applicability: {
                constructionMethod: ["synthetic-shield"],
                stratumCondition: ["synthetic-soft-soil"],
                engineeringStage: ["synthetic-construction"],
              },
              inputs: [],
              sourceIds: options.manualSourceIds
                ? [...options.manualSourceIds]
                : [supplement.sourceId],
              exceptionRuleRefs: [],
              purpose: "manual-check",
              target: "synthetic-process",
              requirement: "核验合成支护状态，待甲方复核",
              requiredEvidence: ["synthetic-field-record"],
            },
          ]),
      coverage: options.publicationReady
        ? [
            scoringRule
              ? {
                  coverageId: `${options.id}:coverage`,
                  clauseId: "A",
                  sourceId: supplement.sourceId,
                  clause: "合成评分条款A，待甲方复核",
                  scopeIds: ["A"],
                  status: "rule" as const,
                  ruleRefs: [scoringRule.ruleVersion],
                }
              : {
                  coverageId: `${options.id}:coverage`,
                  clauseId: "A",
                  sourceId: supplement.sourceId,
                  clause: "合成条款A",
                  scopeIds: ["A"],
                  status: publishedBase?.document.coverage[0]?.status ?? ("manual-check" as const),
                  ruleRefs: publishedBase?.document.coverage[0]?.ruleRefs ?? [
                    { entityId: `${options.id}:manual-rule`, versionId: "1" },
                  ],
                },
          ]
        : [],
      issues:
        options.publicationReady && !options.missingInput
          ? []
          : [
              {
                issueId: `${options.id}:issue`,
                scopeIds: ["A"],
                reason: options.missingInput ? "missing-input" : "coverage-unknown",
                description: "合成规则编制样本，待甲方复核",
                status: "open",
              },
            ],
      availableScopes: options.preparation.manifest.scopes,
      configurationRefs: [],
    });
    const inventory =
      publishedBase?.inventory ??
      RuleClauseInventoryV1Schema.parse({
        schemaVersion: "1",
        reference: inventoryRef,
        projectId: f.world.projectId,
        projectRevisionRef: options.preparation.manifest.projectRevisionRef,
        applicabilitySnapshotRef: options.preparation.manifest.applicabilitySnapshotRef,
        sources: options.preparation.manifest.sources,
        clauses: options.publicationReady
          ? [
              {
                clauseId: "A",
                sourceId: supplement.sourceId,
                chapter: "A",
                requirement: "合成人工核查要求，待甲方复核",
                evidence: supplement.kind === "user-supplement" ? [] : supplement.evidence,
                scopeIds: ["A"],
                mandatory: false,
                applicability: { status: "applicable" },
              },
            ]
          : [],
        changes: [],
      });
    const validation = ProjectRuleValidationResultV1Schema.parse({
      valid: options.status === "ready",
      findings:
        options.status === "ready"
          ? []
          : [
              {
                code: "synthetic-open-issue",
                path: "issues/0",
                scopeIds: ["A"],
              },
            ],
    });
    const [draftArtifactRef, clauseInventoryArtifactRef, validationRef] = await Promise.all([
      f.put(`${options.id}-draft`, "knowledge-modeling.project-rule-draft", draft),
      f.put(
        `${options.id}-inventory`,
        "knowledge-modeling.project-rule-clause-inventory",
        inventory,
      ),
      f.put(`${options.id}-validation`, "knowledge-modeling.project-rule-validation", validation),
    ]);
    let scoringCandidateArtifacts:
      RuleCompilationRevisionV1["scoringCandidateArtifacts"] | undefined;
    if (scoringRule !== undefined) {
      const scoringDraftRef = {
        kind: "project-rule-draft" as const,
        reference: draftRef,
      };
      const compilation = {
        kind: "project-rule-compilation" as const,
        sessionRef,
        draftRef: scoringDraftRef,
        clauseInventoryRef: inventoryRef,
        clauseInventoryArtifactRef,
        inputManifestRef: options.preparation.session.inputManifestRef,
        agentTaskRef: prepared.taskRef,
        validationArtifactRef: validationRef,
      };
      const sources = options.scoringRule!.sourceIds.map((sourceId) => {
        const source = options.preparation.manifest.sources.find(
          (candidate) => candidate.sourceId === sourceId,
        );
        if (source === undefined)
          throw new Error(`scoring candidate source ${sourceId} is missing`);
        return source;
      });
      const scoringConfiguration = options.preparation.manifest.scoringConfiguration;
      if (scoringConfiguration === undefined)
        throw new Error("scoring fixture manifest has no frozen configuration");
      const scoringArtifactRef = await f.put(
        `${options.id}-scoring`,
        "knowledge-modeling.structured-scoring-rule",
        StructuredScoringRuleDocumentV1Schema.parse({
          schemaVersion: "2",
          projectRevisionRef: options.preparation.manifest.projectRevisionRef,
          configurationSetRef: scoringConfiguration.configurationSetRef,
          compatibilityRef: scoringConfiguration.compatibilityRef,
          scoringPolicyRef: scoringConfiguration.scoringPolicyRef,
          compilation,
          members: [
            ...(options.retainedScoringMembers ?? []),
            {
              rule: scoringRule,
              binding: {
                ...compilation,
                sourceIds: [...options.scoringRule!.sourceIds],
                sources,
                evidenceReferences: [
                  scoringRule.evidenceLocator,
                  ...sources.flatMap((source) =>
                    source.kind === "user-supplement" ? [] : source.evidence,
                  ),
                ],
              },
            },
          ].sort((a, b) => a.rule.ruleId.localeCompare(b.rule.ruleId)),
        }),
      );
      scoringCandidateArtifacts = [
        { candidateRef: scoringRule.ruleVersion, artifactRef: scoringArtifactRef },
      ];
    }
    const revision = RuleCompilationRevisionV1Schema.parse({
      reference: draftRef,
      sessionRef,
      draftArtifactRef,
      clauseInventoryArtifactRef,
      ...(scoringCandidateArtifacts === undefined ? {} : { scoringCandidateArtifacts }),
      ...(options.preparation.session.currentDraftRef === undefined
        ? {}
        : { baseRevisionRef: options.preparation.session.currentDraftRef }),
      inputManifestRef: options.preparation.session.inputManifestRef,
      feedbackRefs: options.preparation.feedbackRefs,
      agentTaskRef: prepared.taskRef,
      workflowRunRef: identity.runRef,
      validationRef,
      status: options.status,
      ...(options.missingInput ? { readyScopeIds: [] } : {}),
      requestedAt: baseAt,
      completedAt,
      recordedAt: completedAt,
    });
    return {
      revision,
      inventoryRef,
      taskRef: prepared.taskRef,
      sessionRef,
      scoringCandidateArtifacts,
      appendInput: {
        projectId: f.world.projectId,
        commandId: options.id,
        expectedRevision,
        revision,
        authorization: await f.world.authorizeBranch(
          options.id,
          "knowledge-modeling.submit-revision",
          [],
        ),
        workflowAuthorization,
      },
    };
  };
  it("创建只引用实际manifest，重投不新增会话或审计", async () => {
    const artifactRef = await f.put(
      "session-manifest",
      "knowledge-modeling.project-rule-manifest",
      f.manifest,
    );
    const request = await input(
      "session-create",
      { kind: "create-session", manifest: f.manifest },
      artifactRef,
    );
    const first = await f.store.mutate(request);
    const second = await f.store.mutate(request);
    expect(second).toMatchObject({ replayed: true, resultRef: first.resultRef });
    expect(await read("session-create")).toMatchObject({
      revision: 1,
      inputManifestRef: artifactRef,
    });
    const audits = await f.fixture.runtime.db
      .selectFrom("audit.entries")
      .select("audit_entry_id")
      .where("command_id", "=", "session-create")
      .where("action", "=", "knowledge.project-rule.create-session")
      .execute();
    expect(audits).toHaveLength(1);
  });
  it("同时提交意见只有一个预期修订成立，失败者保留自己的原始工件", async () => {
    const makeFeedback = async (id: string) => {
      const action = {
        kind: "submit-feedback",
        sessionId: "session-create",
        expectedRevision: 1,
        feedback: id,
      };
      const artifactRef = await f.put(id, "knowledge-modeling.project-rule-feedback", {
        sessionId: action.sessionId,
        expectedRevision: action.expectedRevision,
        feedback: action.feedback,
      });
      return input(id, action, artifactRef);
    };
    const requests = await Promise.all([makeFeedback("opinion-A"), makeFeedback("opinion-B")]);
    const results = await Promise.allSettled(requests.map((request) => f.store.mutate(request)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find((r) => r.status === "rejected")).toMatchObject({
      reason: { code: "STALE_VERSION" },
    });
    expect(await read("session-create")).toMatchObject({ revision: 2 });
    const feedback = await f.fixture.runtime.db
      .selectFrom("business.rule_compilation_feedback")
      .selectAll()
      .where("session_id", "=", "session-create")
      .execute();
    expect(feedback).toHaveLength(1);
    const winner = results[0]!.status === "fulfilled" ? "opinion-A" : "opinion-B";
    const action = {
      kind: "submit-feedback",
      sessionId: "session-create",
      expectedRevision: 1,
      feedback: winner,
    };
    const row = feedback[0]!;
    const retry = await f.store.mutate(
      await input(winner, action, row.feedback_artifact_ref as Awaited<ReturnType<typeof f.put>>),
    );
    expect(retry.replayed).toBe(true);
  });
  it("工件正文不匹配和跨工程请求在协作写入前拒绝", async () => {
    const artifactRef = await f.put(
      "wrong-manifest",
      "knowledge-modeling.project-rule-manifest",
      f.manifest,
    );
    const changed = { ...f.manifest, selection: { ...f.manifest.selection, catalogRevision: 9 } };
    const request = await input(
      "mismatch",
      { kind: "create-session", manifest: changed },
      artifactRef,
    );
    await expect(f.store.mutate(request)).rejects.toMatchObject({ code: "BUSINESS_BLOCKED" });
    await expect(f.store.mutate({ ...request, projectId: "other-project" })).rejects.toMatchObject({
      code: "AUTHORIZATION_DENIED",
    });
    expect(await read("mismatch")).toBeUndefined();
  });
  it("审计失败回滚会话修订和反馈，修复后原命令可重试", async () => {
    const action = {
      kind: "submit-feedback",
      sessionId: "session-create",
      expectedRevision: 2,
      feedback: "audited opinion",
    };
    const artifactRef = await f.put("audit-feedback", "knowledge-modeling.project-rule-feedback", {
      sessionId: action.sessionId,
      expectedRevision: action.expectedRevision,
      feedback: action.feedback,
    });
    const request = await input("audit-failure", action, artifactRef);
    await f.fixture.postgres.adminPool.query("REVOKE INSERT ON audit.entries FROM riskflow_app");
    try {
      await expect(f.store.mutate(request)).rejects.toBeDefined();
    } finally {
      await f.fixture.postgres.adminPool.query("GRANT INSERT ON audit.entries TO riskflow_app");
    }
    expect(await read("session-create")).toMatchObject({ revision: 2 });
    expect(await f.store.mutate(request)).toMatchObject({ replayed: false });
    expect(await read("session-create")).toMatchObject({ revision: 3 });
  });
  it("真实完成任务登记ready草稿，并读回精确修订和currentDraft", async () => {
    const preparation = await prepareCurrent("ready-prepare");
    const attempt = await createAttempt({
      id: "ready-append",
      baseSecond: 100,
      preparation,
      status: "ready",
    });
    const receipt = await f.store.appendRevision(attempt.appendInput);
    expect(receipt).toMatchObject({
      replayed: false,
      resultRef: { kind: "project-rule-draft", reference: attempt.revision.reference },
    });
    expect((await agentTasks.getTask(attempt.taskRef))?.state.status).toBe("completed");
    expect(await read("session-create")).toMatchObject({
      revision: preparation.session.revision + 1,
      currentDraftRef: attempt.revision.reference,
    });
    const stored = await readRevision(attempt.revision.reference, "ready-read-revision");
    expect(stored).toMatchObject({
      reference: attempt.revision.reference,
      sessionRef: attempt.sessionRef,
      draftArtifactRef: attempt.revision.draftArtifactRef,
      clauseInventoryArtifactRef: attempt.revision.clauseInventoryArtifactRef,
      validationRef: attempt.revision.validationRef,
      agentTaskRef: attempt.taskRef,
      workflowRunRef: attempt.revision.workflowRunRef,
      status: "ready",
    });
    const readCompilation = async (query: unknown) =>
      f.store.readCompilation({
        projectId: f.world.projectId,
        requestId: "read-compilation-pages",
        authorization: await f.world.authorizeBranch(
          "read-compilation-pages",
          "knowledge-modeling.governance-read",
          [],
        ),
        query: RuleCompilationQueryV1Schema.parse(query),
        readSourceLabel: async () => {
          throw new Error("file label not requested");
        },
        readSource: async () => {
          throw new Error("source not requested");
        },
      });
    const target = { sessionId: "session-create", draftRef: attempt.revision.reference };
    expect(
      await readCompilation({ kind: "read-session", sessionId: "session-create" }),
    ).toMatchObject({
      kind: "session",
      session: { currentDraftRef: attempt.revision.reference },
      latestRevision: { reference: attempt.revision.reference },
    });
    const header = await readCompilation({ kind: "read-draft", ...target, section: "header" });
    expect(header).toMatchObject({
      kind: "draft",
      draftRef: target.draftRef,
      data: { section: "header", counts: { members: 1 } },
    });
    if (header.kind === "draft" && header.data.section === "header")
      expect(header.data.processModelReleaseRef).toBeUndefined();
    const members = await readCompilation({
      kind: "read-draft",
      ...target,
      section: "members",
      limit: 1,
    });
    expect(members).toMatchObject({
      kind: "draft",
      data: { section: "members", items: [{ ruleId: expect.any(String) }] },
    });
    const difference = await readCompilation({ kind: "read-diff", ...target, limit: 1 });
    expect(difference).toMatchObject({
      kind: "diff",
      items: [expect.objectContaining({ change: "added" })],
    });
    if (difference.kind === "diff" && difference.nextCursor) {
      const next = await readCompilation({
        kind: "read-diff",
        ...target,
        limit: 1,
        cursor: difference.nextCursor,
      });
      expect(next.kind).toBe("diff");
      await expect(
        readCompilation({ kind: "read-coverage", ...target, cursor: difference.nextCursor }),
      ).rejects.toMatchObject({ code: "BUSINESS_BLOCKED" });
    }
    await expect(
      readCompilation({
        kind: "read-draft",
        ...target,
        sessionId: "different-session",
        section: "header",
      }),
    ).rejects.toMatchObject({ code: "AUTHORIZATION_DENIED" });
    const nextPreparation = await prepareCurrent("ready-prepare-after");
    expect(nextPreparation.baseRevision?.reference).toEqual(attempt.revision.reference);
  }, 30_000);
  it("真实失败任务可追加failed，并保留原成功currentDraft", async () => {
    const before = await read("session-create");
    const previousDraft = before?.currentDraftRef;
    if (before === undefined || previousDraft === undefined)
      throw new Error("ready draft was not retained before failure");
    const preparation = await prepareCurrent("failed-prepare");
    const attempt = await createAttempt({
      id: "failed-append",
      baseSecond: 200,
      preparation,
      status: "failed",
    });
    await f.store.appendRevision(attempt.appendInput);
    expect((await agentTasks.getTask(attempt.taskRef))?.state.status).toBe("terminal-failure");
    expect(await read("session-create")).toMatchObject({
      revision: before.revision + 1,
      currentDraftRef: previousDraft,
    });
    expect(await readRevision(attempt.revision.reference, "failed-read-revision")).toMatchObject({
      status: "failed",
      baseRevisionRef: previousDraft,
      validationRef: attempt.revision.validationRef,
    });
    const nextPreparation = await prepareCurrent("failed-prepare-after");
    expect(nextPreparation.baseRevision?.reference).toEqual(previousDraft);
    expect(nextPreparation.previousRevision?.agentTaskRef).toEqual(attempt.taskRef);
  }, 30_000);
  it("审计故障回滚ready追加，修复后原命令重投幂等", async () => {
    const preparation = await prepareCurrent("audit-append-prepare");
    const attempt = await createAttempt({
      id: "audit-append",
      baseSecond: 300,
      preparation,
      status: "ready",
    });
    await f.fixture.postgres.adminPool.query("REVOKE INSERT ON audit.entries FROM riskflow_app");
    try {
      await expect(f.store.appendRevision(attempt.appendInput)).rejects.toBeDefined();
    } finally {
      await f.fixture.postgres.adminPool.query("GRANT INSERT ON audit.entries TO riskflow_app");
    }
    expect(await read("session-create")).toMatchObject({
      revision: preparation.session.revision,
      ...(preparation.session.currentDraftRef === undefined
        ? {}
        : { currentDraftRef: preparation.session.currentDraftRef }),
    });
    expect(
      await readRevision(attempt.revision.reference, "audit-read-rolled-back"),
    ).toBeUndefined();
    expect(
      await f.fixture.runtime.db
        .selectFrom("business.rule_compilation_revisions")
        .select("revision_id")
        .where("revision_id", "=", attempt.revision.reference.entityId)
        .execute(),
    ).toHaveLength(0);
    expect(await f.store.appendRevision(attempt.appendInput)).toMatchObject({ replayed: false });
    expect(await f.store.appendRevision(attempt.appendInput)).toMatchObject({ replayed: true });
    expect(await read("session-create")).toMatchObject({
      revision: preparation.session.revision + 1,
      currentDraftRef: attempt.revision.reference,
    });
    expect(
      await f.fixture.runtime.db
        .selectFrom("audit.entries")
        .select("audit_entry_id")
        .where("command_id", "=", attempt.appendInput.commandId)
        .where("action", "=", "knowledge.project-rule.revision-recorded")
        .execute(),
    ).toHaveLength(1);
  }, 30_000);
  it("错误draft引用和陈旧session revision在协作写入前拒绝", async () => {
    const before = await read("session-create");
    if (before === undefined) throw new Error("project-rule session is missing");
    const artifactPreparation = await prepareCurrent("wrong-artifact-prepare");
    const wrongArtifact = await createAttempt({
      id: "wrong-artifact-append",
      baseSecond: 400,
      preparation: artifactPreparation,
      status: "ready",
      artifactDraftReference: versionRef("synthetic-wrong-draft-reference"),
    });
    await expect(f.store.appendRevision(wrongArtifact.appendInput)).rejects.toMatchObject({
      code: "BUSINESS_BLOCKED",
    });
    expect(await read("session-create")).toMatchObject({
      revision: before.revision,
      currentDraftRef: before.currentDraftRef,
    });
    expect(
      await readRevision(wrongArtifact.revision.reference, "wrong-artifact-read-revision"),
    ).toBeUndefined();

    const stalePreparation = await prepareCurrent("stale-session-prepare");
    const stale = await createAttempt({
      id: "stale-session-append",
      baseSecond: 500,
      preparation: stalePreparation,
      status: "ready",
      sessionVersionId: String(before.revision - 1),
    });
    await expect(f.store.appendRevision(stale.appendInput)).rejects.toMatchObject({
      code: "STALE_VERSION",
    });
    expect(await read("session-create")).toMatchObject({
      revision: before.revision,
      currentDraftRef: before.currentDraftRef,
    });
    expect(await readRevision(stale.revision.reference, "stale-read-revision")).toBeUndefined();
  }, 30_000);
  it("工程草稿一次确认直接发布，审计失败整体回滚后可重试", async () => {
    const setup = "publish-session-create";
    const sessionArtifactRef = await f.put(
      "publish-session-manifest",
      "knowledge-modeling.project-rule-manifest",
      f.manifest,
    );
    await f.store.mutate(
      await input(setup, { kind: "create-session", manifest: f.manifest }, sessionArtifactRef),
    );
    const preparation = await prepareCurrent("publish-prepare", setup);
    const attempt = await createAttempt({
      id: "publish-attempt",
      missingInput: true,
      baseSecond: 600,
      preparation,
      status: "ready",
      publicationReady: true,
    });
    await f.store.appendRevision(attempt.appendInput);
    const session = (await read(setup))!;
    expect(session).toMatchObject({
      revision: preparation.session.revision + 1,
      currentDraftRef: attempt.revision.reference,
      inputManifestRef: preparation.session.inputManifestRef,
    });
    const id = "confirm-project-rules";
    const authorization = await f.world.authorizeBranch(
      id,
      "knowledge-modeling.publish-approved-release",
      [],
    );
    const request = {
      projectId: f.world.projectId,
      authorization,
      authorize: (requestId: string, branch: import("@riskflow/contracts/ports").ModuleBranchV1) =>
        f.world.authorizeBranch(requestId, branch, []),
      command: RuleCompilationCommandV1Schema.parse({
        schemaVersion: "1",
        commandId: id,
        idempotencyKey: id,
        issuedAt: at,
        action: {
          kind: "confirm-and-publish",
          reason: "已核对本次发布范围和条款",
          sessionId: session.sessionId,
          expectedRevision: session.revision,
          draftRef: attempt.revision.reference,
          resolvedIssueIds: ["publish-attempt:issue"],
          clauseInventoryRef: { entityId: "publish-attempt:inventory", versionId: "1" },
          selectedArtifactRefs: [attempt.revision.draftArtifactRef],
          availableScopes: f.manifest.scopes,
          inputManifestRef: session.inputManifestRef,
        },
      }),
    };
    for (const resolvedIssueIds of [
      undefined,
      ["other"],
      ["publish-attempt:issue", "publish-attempt:issue"],
    ]) {
      await expect(
        f.store.confirmAndPublish({
          ...request,
          command: RuleCompilationCommandV1Schema.parse({
            ...request.command,
            action: JSON.parse(JSON.stringify({ ...request.command.action, resolvedIssueIds })),
          }),
        }),
      ).rejects.toMatchObject({ code: "BUSINESS_BLOCKED" });
    }
    await f.fixture.postgres.adminPool.query("REVOKE INSERT ON audit.entries FROM riskflow_app");
    try {
      await expect(f.store.confirmAndPublish(request)).rejects.toBeDefined();
    } finally {
      await f.fixture.postgres.adminPool.query("GRANT INSERT ON audit.entries TO riskflow_app");
    }
    expect(
      await f.fixture.runtime.db
        .selectFrom("business.project_rule_publication_batches")
        .select("batch_id")
        .where("batch_id", "=", id)
        .execute(),
    ).toHaveLength(0);
    const decisions = f.fixture.runtime.db
      .selectFrom("business.review_decisions")
      .select("waiting_run_ref")
      .where("project_id", "=", f.world.projectId)
      .where("waiting_run_ref", "=", JSON.stringify(attempt.revision.workflowRunRef));
    expect(await decisions.execute()).toHaveLength(0);
    expect(
      await f.fixture.runtime.db
        .selectFrom("business.knowledge_releases")
        .select("release_id")
        .where("project_id", "=", f.world.projectId)
        .where("definition_type", "in", ["project-rule-set", "structured-scoring-rule"])
        .execute(),
    ).toHaveLength(0);
    expect(
      await f.fixture.runtime.db
        .selectFrom("audit.entries")
        .select("audit_entry_id")
        .where("command_id", "=", id)
        .execute(),
    ).toHaveLength(0);
    expect(
      await f.fixture.runtime.db
        .selectFrom("business.command_receipts")
        .select("command_id")
        .where("command_id", "=", id)
        .execute(),
    ).toHaveLength(0);
    const first = await f.store.confirmAndPublish(request);
    expect(first.resultRef.kind).toBe("knowledge-release");
    expect(await f.store.confirmAndPublish(request)).toMatchObject({
      replayed: true,
      resultRef: first.resultRef,
    });
    expect(
      await f.fixture.runtime.db
        .selectFrom("business.command_receipts")
        .select("command_id")
        .where("command_id", "=", id)
        .execute(),
    ).toHaveLength(1);
    const releases = await f.fixture.runtime.db
      .selectFrom("business.knowledge_releases")
      .selectAll()
      .where("project_id", "=", f.world.projectId)
      .execute();
    const ruleReleases = releases.filter((release) =>
      ["project-rule-set", "structured-scoring-rule"].includes(release.definition_type),
    );
    expect(ruleReleases).toHaveLength(1);
    expect(ruleReleases[0]!.review_decision_ref).toBeNull();
    expect(await decisions.execute()).toHaveLength(0);
    expect(
      await f.fixture.runtime.db
        .selectFrom("audit.entries")
        .select("audit_entry_id")
        .where("command_id", "=", id)
        .execute(),
    ).toHaveLength(1);
    if (request.command.action.kind !== "confirm-and-publish") throw new Error();
    const readAuthorization = await f.world.authorizeBranch(
      "read-published-issues",
      "knowledge-modeling.governance-read",
      [],
    );
    expect(
      await f.store.readCompilation({
        projectId: f.world.projectId,
        requestId: "read-published-issues",
        authorization: readAuthorization,
        query: RuleCompilationQueryV1Schema.parse({
          kind: "read-draft",
          sessionId: session.sessionId,
          draftRef: attempt.revision.reference,
          section: "header",
        }),
        readSourceLabel: async () => undefined,
        readSource: async () => ({ blocks: [] }),
      }),
    ).toMatchObject({ data: { publishedScopeIds: ["A"] } });
    const { candidate_artifact_ref } = await f.fixture.runtime.db
      .selectFrom("business.knowledge_revisions")
      .select("candidate_artifact_ref")
      .where("project_id", "=", f.world.projectId)
      .where("revision_id", "=", ruleReleases[0]!.revision_id)
      .where("version_id", "=", ruleReleases[0]!.revision_version_id)
      .executeTakeFirstOrThrow();
    expect(
      await f.fixture.readArtifact(
        ContentArtifactRefV1Schema.parse(candidate_artifact_ref),
        readAuthorization,
        "knowledge-modeling.project-rule-set",
      ),
    ).toMatchObject({
      issues: [
        {
          issueId: "publish-attempt:issue",
          status: "resolved",
          resolution: request.command.action.reason,
        },
      ],
    });
    expect(
      await f.fixture.readArtifact(
        attempt.revision.draftArtifactRef,
        readAuthorization,
        "knowledge-modeling.project-rule-draft",
      ),
    ).toMatchObject({ issues: [{ issueId: "publish-attempt:issue", status: "open" }] });
    const runtimeId = "prepare-published-rule-runtime";
    const frozen = await f.store.prepareRuntimeSnapshot({
      projectId: f.world.projectId,
      requestId: runtimeId,
      projectRevisionRef: f.manifest.projectRevisionRef,
      applicabilitySnapshotRef: f.manifest.applicabilitySnapshotRef,
      target: "synthetic-process",
      observedAt: at,
      scopes: [
        {
          scopeId: "A",
          applicability: {
            constructionMethod: "synthetic-shield",
            stratumCondition: "synthetic-soft-soil",
            engineeringStage: "synthetic-construction",
          },
        },
      ],
      authorization: await f.world.authorizeBranch(
        runtimeId,
        "knowledge-modeling.governance-read",
        [],
      ),
      persistRequiredManifest: (manifest) =>
        f.put(
          "runtime-required-manifest",
          "knowledge-modeling.project-rule-required-manifest",
          manifest,
        ),
    });
    expect(frozen).toMatchObject({
      kind: "prepared",
      snapshot: { bindings: [{ scopeId: "A", releaseRef: first.resultRef, manualCheckRefs: [] }] },
      readiness: {
        scopes: [
          {
            scopeId: "A",
            ready: false,
            findings: [expect.objectContaining({ code: "manual-check-missing" })],
          },
        ],
      },
    });
    if (frozen.kind !== "prepared") throw new Error("runtime snapshot was not prepared");
    const runtimeRead = {
      projectId: f.world.projectId,
      requestId: "read-required-runtime-rules",
      snapshot: frozen.snapshot,
      nodeId: f.manifest.scopes.find((scope) => scope.scopeId === "A")!.processNodeIds[0]!,
      authorization: await f.world.authorizeBranch(
        "read-required-runtime-rules",
        "knowledge-modeling.governance-read",
        [],
      ),
    };
    expect(await f.store.readRuntimeRules(runtimeRead)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          scopeId: "A",
          releaseRef: first.resultRef,
          rule: expect.objectContaining({
            ruleId: "publish-attempt:manual-rule",
            purpose: "manual-check",
          }),
        }),
      ]),
    );
    await expect(
      f.store.readRuntimeRules({
        ...runtimeRead,
        snapshot: {
          ...frozen.snapshot,
          bindings: frozen.snapshot.bindings.map((binding) => ({
            ...binding,
            documentRef: {
              ...binding.documentRef,
              reference: { ...binding.documentRef.reference, versionId: "wrong-version" },
            },
          })),
        },
      }),
    ).rejects.toMatchObject({ code: "BUSINESS_BLOCKED" });
    const subject = {
      kind: "process-node" as const,
      processModelReleaseRef: {
        kind: "process-model-release" as const,
        reference: versionRef("synthetic-runtime-model"),
      },
      nodeId: runtimeRead.nodeId,
    };
    const spatialScopeRef = f.manifest.scopes.find((scope) => scope.scopeId === "A")!
      .spatialScopeRefs[0]!;
    const runtimeV2 = await f.store.prepareRuntimeSnapshot({
      projectId: f.world.projectId,
      requestId: "runtime-v2-prepare",
      projectRevisionRef: f.manifest.projectRevisionRef,
      observedAt: at,
      scopes: [
        {
          scopeId: "A",
          releaseRef: first.resultRef as import("@riskflow/contracts/ports").KnowledgeReleaseRefV1,
          contexts: [
            {
              subject,
              spatialScopeRef,
              applicabilitySnapshotRef: f.manifest.applicabilitySnapshotRef,
              applicability: {
                constructionMethod: "synthetic-shield",
                stratumCondition: "synthetic-soft-soil",
                engineeringStage: "synthetic-construction",
              },
            },
          ],
        },
      ],
      authorization: runtimeRead.authorization,
      resolveTargets: async () => [subject],
      persistRequiredManifest: (manifest) =>
        f.put("runtime-v2-required", "knowledge-modeling.project-rule-required-manifest", manifest),
    });
    expect(runtimeV2).toMatchObject({
      kind: "prepared",
      snapshot: { schemaVersion: "2" },
      readiness: { contexts: [{ context: { spatialScopeRef }, ready: false }] },
    });
    if (runtimeV2.kind !== "prepared") throw new Error("V2 runtime not prepared");
    const v2Read = {
      ...runtimeRead,
      requestId: "runtime-v2-read",
      snapshot: runtimeV2.snapshot,
      subject,
      spatialScopeRefs: [spatialScopeRef],
    };
    const members = await f.store.readRuntimeRules(v2Read);
    const riskSubject = {
      kind: "risk-event" as const,
      riskInput: {
        kind: "external-risk-event" as const,
        reference: versionRef("synthetic-assessment-event"),
      },
    };
    const riskRuntime = await f.store.prepareRuntimeSnapshot({
      projectId: f.world.projectId,
      requestId: "runtime-risk-event-prepare",
      projectRevisionRef: f.manifest.projectRevisionRef,
      observedAt: at,
      scopes: [
        {
          scopeId: "A",
          releaseRef: runtimeV2.snapshot.bindings[0]!.releaseRef,
          contexts: [
            {
              subject: riskSubject,
              spatialScopeRef,
              applicabilitySnapshotRef: f.manifest.applicabilitySnapshotRef,
              applicability: {
                constructionMethod: "synthetic-shield",
                stratumCondition: "synthetic-soft-soil",
                engineeringStage: "synthetic-construction",
              },
            },
          ],
        },
      ],
      authorization: runtimeRead.authorization,
      resolveTargets: async () => [riskSubject],
      persistRequiredManifest: (manifest) =>
        f.put(
          "runtime-risk-event-required",
          "knowledge-modeling.project-rule-required-manifest",
          manifest,
        ),
    });
    if (riskRuntime.kind !== "prepared") throw new Error("risk-event runtime not prepared");
    const riskRead = {
      projectId: f.world.projectId,
      requestId: "runtime-risk-event-read",
      snapshot: riskRuntime.snapshot,
      subject: riskSubject,
      spatialScopeRefs: [spatialScopeRef],
      authorization: runtimeRead.authorization,
    };
    const riskMembers = await f.store.readRuntimeRules(riskRead);
    expect(riskMembers).toEqual([]);
    expect(await f.store.readRuntimeReadiness(riskRead)).toMatchObject({
      contexts: [{ context: { subject: riskSubject }, ready: true }],
    });
    expect(await f.store.readRuntimeReadiness(v2Read)).toMatchObject({
      contexts: [
        {
          context: { spatialScopeRef },
          ready: false,
          findings: [expect.objectContaining({ code: "manual-check-missing" })],
        },
      ],
    });
    expect(members.length).toBeGreaterThan(0);
    expect(
      members.every(
        (member) =>
          "context" in member &&
          member.context.subject.kind === "process-node" &&
          member.context.subject.nodeId === subject.nodeId &&
          member.context.spatialScopeRef.reference.entityId === spatialScopeRef.reference.entityId,
      ),
    ).toBe(true);
    await expect(
      f.store.readRuntimeRules({ ...v2Read, spatialScopeRefs: [] }),
    ).rejects.toMatchObject({ code: "BUSINESS_BLOCKED" });
    const manual = members.find((member) => member.rule.purpose === "manual-check")!.rule;
    const pending = () =>
      f.store.pendingManualChecks({
        ...v2Read,
        spatialScopeRef,
        nodeIds: [subject.nodeId],
      });
    expect(await pending()).toMatchObject([{ name: manual.name, ready: false, checkRefs: [] }]);
    const requestCheck = async (
      id: string,
      result: "unknown" | "satisfied",
      supersedesCheckRefs?: VersionReference[],
    ) => ({
      projectId: f.world.projectId,
      command: RuleCompilationCommandV1Schema.parse({
        schemaVersion: "1",
        commandId: id,
        idempotencyKey: id,
        issuedAt: at,
        action: {
          kind: "record-manual-check",
          check: {
            schemaVersion: "2",
            ruleSetReleaseRef: first.resultRef,
            ruleRef: { entityId: manual.ruleId, versionId: manual.versionId },
            targetRef: subject,
            spatialScopeRef,
            observedAt: at,
            result,
            evidence: [
              {
                kind: "manual",
                deliveryRef: {
                  kind: "monitoring-delivery",
                  reference: versionRef("synthetic-verified-delivery"),
                },
                recordKey: "synthetic-field-check",
              },
            ],
            ...(supersedesCheckRefs
              ? { supersedesCheckRefs, correctionReason: "现场复核后明确纠正原结果" }
              : {}),
          },
        },
      }),
      authorization: await f.world.authorizeBranch(id, "knowledge-modeling.submit-revision", []),
      readAuthorization: await f.world.authorizeBranch(
        id,
        "knowledge-modeling.governance-read",
        [],
      ),
      // 此用例验证真实C03/C06核查写入；对象和监测证据验证器是明确的合成窄端口。
      validateCheck: async ({
        check,
      }: Parameters<Parameters<typeof f.store.recordManualCheck>[0]["validateCheck"]>[0]) =>
        check.targetRef.kind === "process-node" && check.targetRef.nodeId === subject.nodeId,
    });
    const unknownRequest = await requestCheck("manual-unknown", "unknown");
    const unknown = await f.store.recordManualCheck(unknownRequest);
    expect(await f.store.recordManualCheck(unknownRequest)).toMatchObject({
      replayed: true,
      resultRef: unknown.resultRef,
    });
    const correctionRequest = await requestCheck("manual-corrected", "satisfied", [
      unknown.resultRef.reference,
    ]);
    const corrected = await f.store.recordManualCheck(correctionRequest);
    expect(await pending()).toMatchObject([
      {
        ready: true,
        checkRefs: expect.arrayContaining([
          unknown.resultRef.reference,
          corrected.resultRef.reference,
        ]),
      },
    ]);
    expect(await f.store.readRuntimeReadiness(v2Read)).toMatchObject({
      contexts: [{ ready: false }],
    });
    const boundSnapshot = {
      ...v2Read.snapshot,
      bindings: v2Read.snapshot.bindings.map((binding) => ({
        ...binding,
        contexts: binding.contexts.map((context) => ({
          ...context,
          manualChecks: context.manualChecks.map((check) => ({
            ...check,
            checkRefs: [unknown.resultRef.reference, corrected.resultRef.reference],
          })),
        })),
      })),
    };
    expect(
      await f.store.readRuntimeReadiness({ ...v2Read, snapshot: boundSnapshot }),
    ).toMatchObject({ contexts: [{ ready: true }] });
    for (const [result, blockerKind] of [
      [false, "manual-check-evidence-invalid"],
      ["target-invalid", "manual-check-target-invalid"],
    ] as const) {
      await expect(
        f.store.recordManualCheck({
          ...(await requestCheck(blockerKind, "satisfied")),
          validateCheck: async () => result,
        }),
      ).rejects.toMatchObject({ code: "BUSINESS_BLOCKED", blockerKind });
    }
    await expect(
      f.store.recordManualCheck(
        await requestCheck("manual-missing-correction", "satisfied", [versionRef("missing")]),
      ),
    ).rejects.toMatchObject({ code: "BUSINESS_BLOCKED" });
    await expect(
      f.store.recordManualCheck({
        ...correctionRequest,
        command: {
          ...correctionRequest.command,
          action: {
            ...correctionRequest.command.action,
            kind: "record-manual-check",
            check: {
              ...(
                correctionRequest.command.action as Extract<
                  typeof correctionRequest.command.action,
                  { kind: "record-manual-check" }
                >
              ).check,
              result: "unsatisfied",
            },
          },
        },
      }),
    ).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    const auditRequest = await requestCheck("manual-audit-failure", "satisfied");
    await f.fixture.postgres.adminPool.query("REVOKE INSERT ON audit.entries FROM riskflow_app");
    try {
      await expect(f.store.recordManualCheck(auditRequest)).rejects.toBeDefined();
    } finally {
      await f.fixture.postgres.adminPool.query("GRANT INSERT ON audit.entries TO riskflow_app");
    }
    expect(
      await f.fixture.runtime.db
        .selectFrom("business.project_rule_manual_checks")
        .select("check_id")
        .where("check_id", "=", "manual-rule-check:manual-audit-failure")
        .execute(),
    ).toHaveLength(0);
    expect(await f.store.recordManualCheck(auditRequest)).toMatchObject({ replayed: false });
    const originRef = {
      kind: "identification-input-snapshot" as const,
      reference: versionRef("synthetic-frozen-rule-input"),
    };
    const originalContext = runtimeV2.snapshot.bindings[0]!.contexts[0]!;
    const supplement = {
      schemaVersion: "1" as const,
      projectId: f.world.projectId,
      inputSnapshotRef: originRef,
      createdBy: runtimeRead.authorization.actorId,
      createdAt: at,
      members: [
        {
          scopeId: "A",
          releaseRef: first.resultRef,
          ruleRef: { entityId: manual.ruleId, versionId: manual.versionId },
          context: {
            subject,
            spatialScopeRef,
            applicabilitySnapshotRef: originalContext.applicabilitySnapshotRef,
          },
          targetRef: subject,
          checkRefs: [unknown.resultRef.reference, corrected.resultRef.reference],
        },
      ],
    };
    const supplementRef = await f.put(
      "runtime-exact-supplement",
      PROJECT_RULE_RUNTIME_SUPPLEMENT_PURPOSE_V1,
      supplement,
    );
    expect(
      await f.store.readRuntimeSupplement({
        projectId: f.world.projectId,
        requestId: runtimeRead.requestId,
        authorization: runtimeRead.authorization,
        supplementRef,
      }),
    ).toEqual(supplement);
    expect(
      await f.store.readManualChecks({
        projectId: f.world.projectId,
        requestId: runtimeRead.requestId,
        authorization: runtimeRead.authorization,
        checkRefs: supplement.members[0]!.checkRefs,
      }),
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ reference: unknown.resultRef.reference, result: "unknown" }),
        expect.objectContaining({ reference: corrected.resultRef.reference, result: "satisfied" }),
      ]),
    );
    await expect(
      f.store.readManualChecks({
        projectId: f.world.projectId,
        requestId: runtimeRead.requestId,
        authorization: runtimeRead.authorization,
        checkRefs: [versionRef("unregistered-check")],
      }),
    ).rejects.toMatchObject({ code: "BUSINESS_BLOCKED" });
    const governed = createDeploymentGovernedRuleRuntimeV2({
      ruleStore: f.store,
      artifactStore: f.fixture.artifactStore,
      authorize: ({
        invocationId,
        branch,
      }: {
        invocationId: string;
        branch: Parameters<typeof f.world.authorizeBranch>[1];
      }) => f.world.authorizeBranch(invocationId, branch, []),
      // 发布、核查、工件、授权与补充解析是真实实现；此处工序模型身份仍为明确合成输入。
      validateTarget: async ({ member }: { member: (typeof supplement.members)[number] }) =>
        member.targetRef.nodeId === subject.nodeId,
    });
    const workItem = { nodeId: subject.nodeId, spatialScopeRefs: [spatialScopeRef] };
    const runtimeInput = {
      projectId: f.world.projectId,
      actorId: runtimeRead.authorization.actorId,
      requestId: runtimeRead.requestId,
      requestedAt: at,
      authorization: runtimeRead.authorization,
      inputSnapshotRef: originRef,
      inputSnapshot: {
        schemaVersion: "2",
        processModelReleaseRef: subject.processModelReleaseRef,
        projectRuleSnapshot: runtimeV2.snapshot,
      },
      workItem,
    };
    expect(await governed.inspect(runtimeInput)).toEqual({ ready: false });
    expect(
      await governed.inspect({ ...runtimeInput, projectRuleSupplementRef: supplementRef }),
    ).toEqual({ ready: true });
    await governed.acceptSupplement({ ...runtimeInput, workItems: [workItem], supplementRef });
    const beforeSupplement = structuredClone(runtimeV2.snapshot);
    const resolved = await governed.resolveRuleSnapshot({
      snapshot: runtimeInput.inputSnapshot,
      inputSnapshotRef: originRef,
      projectRuleSupplementRef: supplementRef,
      requestId: runtimeRead.requestId,
      authorization: runtimeRead.authorization,
    });
    expect(resolved).toEqual(boundSnapshot);
    expect(runtimeV2.snapshot).toEqual(beforeSupplement);
    const selectionInput = {
      ...runtimeInput,
      workItems: [workItem],
      selections: [
        {
          requiredManifestRef: originalContext.requiredManifestRef,
          ruleRef: supplement.members[0]!.ruleRef,
          checkRefs: supplement.members[0]!.checkRefs,
        },
      ],
    };
    const generatedRef = await governed.prepareSupplement(selectionInput);
    expect(await governed.prepareSupplement(selectionInput)).toEqual(generatedRef);
    expect(
      await f.store.readRuntimeSupplement({
        projectId: f.world.projectId,
        requestId: runtimeRead.requestId,
        authorization: runtimeRead.authorization,
        supplementRef: generatedRef,
      }),
    ).toEqual(supplement);
    expect(
      await governed.inspect({ ...runtimeInput, projectRuleSupplementRef: generatedRef }),
    ).toEqual({ ready: true });
    expect(runtimeV2.snapshot).toEqual(beforeSupplement);
    for (const selections of [
      [...selectionInput.selections, ...selectionInput.selections],
      [{ ...selectionInput.selections[0]!, ruleRef: versionRef("unregistered-rule") }],
      [{ ...selectionInput.selections[0]!, checkRefs: [versionRef("unregistered-check")] }],
      [{ ...selectionInput.selections[0]!, requiredManifestRef: supplementRef }],
    ])
      await expect(
        governed.prepareSupplement({ ...selectionInput, selections }),
      ).rejects.toBeDefined();
    await expect(
      governed.inspect({
        ...runtimeInput,
        inputSnapshotRef: { ...originRef, reference: versionRef("other-input") },
        projectRuleSupplementRef: supplementRef,
      }),
    ).rejects.toThrow(TypeError);
    await expect(
      governed.acceptSupplement({
        ...runtimeInput,
        workItems: [{ ...workItem, nodeId: "other-node" }],
        supplementRef,
      }),
    ).rejects.toThrow(TypeError);
    await expect(
      governed.acceptSupplement({
        ...runtimeInput,
        workItems: [workItem],
        supplementRef,
        projectRuleSupplementRef: {
          ...supplementRef,
          reference: { ...supplementRef.reference, entityId: "other-previous-supplement" },
        },
      }),
    ).rejects.toThrow(TypeError);
    expect(await decisions.execute()).toHaveLength(0);
  }, 30_000);

  it("没有真实编制任务时不能靠自报run和工件引用登记草稿", async () => {
    const requestId = "missing-compilation-task";
    const authorization = await f.world.authorizeBranch(
      requestId,
      "knowledge-modeling.submit-revision",
      [],
    );
    const artifactRef = await f.put(
      "missing-task-manifest",
      "knowledge-modeling.project-rule-manifest",
      f.manifest,
    );
    const current = await read("session-create");
    if (current === undefined) throw new Error("project-rule session is missing");
    const missingTaskRef: AgentTaskRefV1 = {
      kind: "agent-task",
      reference: { entityId: "agent-task:project-rule-compilation:missing", versionId: "1" },
      taskType: "project-rule-compilation",
      triggerMode: "embedded",
      modelDeploymentRef: syntheticCompilationPolicy.modelDeploymentRef,
      promptTemplateRef: syntheticCompilationPolicy.promptTemplateRef,
      toolPolicyRef: syntheticCompilationPolicy.toolPolicyRef,
      budgetPolicyRef: syntheticCompilationPolicy.policyRef,
      incrementSchemaRef: syntheticCompilationDefinition.metadata.incrementSchemaRef,
      validationPolicyRef: syntheticCompilationDefinition.metadata.validationPolicyRef,
    };
    await expect(
      f.store.appendRevision({
        projectId: f.world.projectId,
        commandId: requestId,
        expectedRevision: current.revision,
        authorization,
        workflowAuthorization: authorization,
        revision: {
          reference: { entityId: "unregistered-draft", versionId: "1" },
          sessionRef: {
            kind: "rule-compilation-session",
            reference: { entityId: "session-create", versionId: String(current.revision) },
          },
          draftArtifactRef: artifactRef,
          clauseInventoryArtifactRef: artifactRef,
          inputManifestRef: artifactRef,
          feedbackRefs: [],
          agentTaskRef: missingTaskRef,
          workflowRunRef: {
            kind: "workflow-run",
            reference: { entityId: "unregistered-run", versionId: "1" },
          },
          validationRef: artifactRef,
          status: "ready",
          requestedAt: at,
          completedAt: at,
          recordedAt: at,
        },
      }),
    ).rejects.toMatchObject({ code: "BUSINESS_BLOCKED" });
    expect(await read("session-create")).toMatchObject({ revision: current.revision });
    expect(
      await f.fixture.runtime.db
        .selectFrom("business.rule_compilation_revisions")
        .select("revision_id")
        .where("revision_id", "=", "unregistered-draft")
        .execute(),
    ).toHaveLength(0);
  });

  it("选中资料必须同时冻结精确来源，不能只登记资料ID", async () => {
    const manifest = {
      ...f.manifest,
      selection: {
        ...f.manifest.selection,
        selectedMaterialIds: [f.materialSources.projectFact.materialId],
        catalogRevision: await f.store.readCatalogRevision(f.world.projectId),
      },
    };
    const ref = await f.put(
      "selected-without-source",
      "knowledge-modeling.project-rule-manifest",
      manifest,
    );
    await expect(
      f.store.mutate(
        await input("selected-without-source", { kind: "create-session", manifest }, ref),
      ),
    ).rejects.toMatchObject({ code: "BUSINESS_BLOCKED" });
    expect(await read("selected-without-source")).toBeUndefined();
  });

  it("精确解析的规则使用按发布范围分页，跨工程和无权空间不泄露", async () => {
    const parseResultRef = f.materialSources.projectFact.parseResultRef;
    const releaseId = "synthetic-source-usage";
    const entries = [
      ["usage-A", f.spaces.A],
      ["usage-B", f.spaces.B],
      [
        "usage-hidden",
        { kind: "spatial-scope", reference: versionRef("unregistered-usage-scope") },
      ],
    ] as const;
    // 合成依赖投影只验证分页与当前资格，正式编制发布由相邻用例验证。
    for (const [scopeId, spatial] of entries) {
      await f.fixture.postgres.adminPool.query(
        `INSERT INTO business.project_rule_input_ranges
        (project_id,release_id,release_version_id,scope_id,spatial_scope_id,material_role,catalog_revision,members_indexed,input_manifest_ref)
        VALUES ($1,$2,'1',$3,$4,'project-fact',0,true,'{}')`,
        [f.world.projectId, releaseId, scopeId, spatial.reference.entityId],
      );
      await f.fixture.postgres.adminPool.query(
        `INSERT INTO business.project_rule_source_dependencies
        (project_id,release_id,release_version_id,scope_id,rule_id,source_kind,source_entity_id,source_version_id)
        VALUES ($1,$2,'1',$3,$4,'material-parse-result',$5,$6)`,
        [
          f.world.projectId,
          releaseId,
          scopeId,
          `rule:${scopeId}`,
          parseResultRef.reference.entityId,
          parseResultRef.reference.versionId,
        ],
      );
    }
    const usage = new PostgresProjectRuleSourceUsageReaderV1({
      db: f.fixture.runtime.db,
      access: f.materialAccess,
    });
    const requestId = "source-usage-read";
    const request = {
      projectId: f.world.projectId,
      materialId: f.materialSources.projectFact.materialId,
      parseResultRef,
      requestId,
      authorization: await f.world.authorizeBranch(requestId, "knowledge-modeling.governance-read"),
      limit: 1,
    };
    const first = await usage.readRuleUsage(request);
    expect(first.items).toEqual([
      {
        releaseRef: { kind: "knowledge-release", reference: versionRef(releaseId) },
        scopeId: "usage-A",
        ruleIds: ["rule:usage-A"],
      },
    ]);
    expect(first.nextCursor).toEqual([releaseId, "1", "usage-A"]);
    const second = await usage.readRuleUsage({ ...request, after: first.nextCursor! });
    expect(second.items.map((item) => item.scopeId)).toEqual(["usage-B"]);
    const hidden = await usage.readRuleUsage({ ...request, after: second.nextCursor! });
    expect(hidden.items).toEqual([]);
    expect(hidden.nextCursor).toBeUndefined();
    expect(
      (
        await usage.readRuleUsage({
          ...request,
          parseResultRef: { kind: "material-parse-result", reference: versionRef("other-parse") },
        })
      ).items,
    ).toEqual([]);
    await expect(usage.readRuleUsage({ ...request, projectId: "other-project" })).rejects.toThrow(
      "RULE_USAGE_INPUT_INVALID",
    );
  });

  it("真实公共标准与工程事实可确认，撤回发布后不再形成工程规则发布", async () => {
    f.setCurrentTime(secondAt(800));
    const startMaterialSession = async (
      sessionId: string,
      manifestSecond: number,
      citeFact = true,
      sourceManifest = f.materialManifest,
    ) => {
      const manifest = {
        ...sourceManifest,
        selection: {
          ...sourceManifest.selection,
          selectedMaterialIds: [f.materialSources.projectFact.materialId],
          catalogRevision: await f.store.readCatalogRevision(f.world.projectId),
        },
      };
      const manifestRef = await f.put(
        `${sessionId}-manifest`,
        "knowledge-modeling.project-rule-manifest",
        manifest,
      );
      await f.store.mutate(
        await input(sessionId, { kind: "create-session", manifest }, manifestRef),
      );
      const preparation = await prepareCurrent(`${sessionId}-prepare`, sessionId);
      const attempt = await createAttempt({
        id: `${sessionId}-draft`,
        baseSecond: manifestSecond,
        preparation,
        status: "ready",
        publicationReady: true,
        manualSourceIds: manifest.sources
          .filter((source) => citeFact || source.kind !== "project-fact")
          .map((source) => source.sourceId),
      });
      await f.store.appendRevision(attempt.appendInput);
      return { preparation, attempt };
    };
    const confirm = async (
      sessionId: string,
      preparation: Awaited<ReturnType<typeof prepareCurrent>>,
      attempt: Awaited<ReturnType<typeof createAttempt>>,
      commandId: string,
      issuedSecond = 800,
    ) => {
      const session = (await read(sessionId))!;
      return f.store.confirmAndPublish({
        projectId: f.world.projectId,
        authorization: await f.world.authorizeBranch(
          commandId,
          "knowledge-modeling.publish-approved-release",
          [],
        ),
        authorize: (requestId, branch) => f.world.authorizeBranch(requestId, branch, []),
        command: RuleCompilationCommandV1Schema.parse({
          schemaVersion: "1",
          commandId,
          idempotencyKey: commandId,
          issuedAt: secondAt(issuedSecond),
          action: {
            kind: "confirm-and-publish",
            reason: "已核对本次发布范围和条款",
            sessionId,
            expectedRevision: session.revision,
            draftRef: attempt.revision.reference,
            clauseInventoryRef: attempt.inventoryRef,
            selectedArtifactRefs: [attempt.revision.draftArtifactRef],
            availableScopes: preparation.manifest.scopes,
            inputManifestRef: session.inputManifestRef,
          },
        }),
      });
    };
    const first = await startMaterialSession("session-material-sources", 810);
    await f.reviseProjectFactName();
    const sourceReader = new MaterialReaderV1(f.materialStore, f.materialAccess);
    const labelReads: string[] = [];
    let unreadable = false;
    const readSources = async (cursor?: string, sessionId = "session-material-sources") =>
      f.store.readCompilation({
        projectId: f.world.projectId,
        requestId: "source-label-page",
        authorization: await f.world.authorizeBranch(
          "source-label-page",
          "knowledge-modeling.governance-read",
          [],
        ),
        query: RuleCompilationQueryV1Schema.parse({
          kind: "read-draft",
          sessionId,
          draftRef: first.attempt.revision.reference,
          section: "sources",
          limit: 1,
          ...(cursor ? { cursor } : {}),
        }),
        readSourceLabel: async (source) => {
          labelReads.push(source.sourceId);
          if (unreadable) return undefined;
          const material = await sourceReader.read({
            principal: { actorId: f.world.uploaderId },
            invocationId: `source-label:${source.sourceId}`,
            originalRef: source.originalRef,
            parseResultRef: source.parseResultRef,
          });
          return material.original.fileName;
        },
        readSource: async () => {
          throw new Error("source body not requested");
        },
      });
    const firstPage = await readSources();
    expect(firstPage).toMatchObject({
      kind: "draft",
      data: { section: "sources", sourceLabels: [] },
    });
    expect(labelReads).toEqual([]);
    if (firstPage.kind !== "draft" || firstPage.data.section !== "sources")
      throw new Error("sources expected");
    const filePage = await readSources(firstPage.data.nextCursor);
    expect(filePage).toMatchObject({
      kind: "draft",
      data: {
        section: "sources",
        sourceLabels: [
          { sourceId: "synthetic-standard-source", fileName: "project-rule-standard.csv" },
        ],
      },
    });
    expect(labelReads).toEqual(["synthetic-standard-source"]);
    unreadable = true;
    const unavailable = await readSources(firstPage.data.nextCursor);
    expect(unavailable).toMatchObject({
      kind: "draft",
      data: { section: "sources", sourceLabels: [{ sourceId: "synthetic-standard-source" }] },
    });
    if (unavailable.kind !== "draft" || unavailable.data.section !== "sources")
      throw new Error("sources expected");
    expect(unavailable.data.sourceLabels).toEqual([{ sourceId: "synthetic-standard-source" }]);
    const calls = labelReads.length;
    await expect(readSources(undefined, "different-session")).rejects.toMatchObject({
      code: "AUTHORIZATION_DENIED",
    });
    expect(labelReads).toHaveLength(calls);
    const firstPublication = await confirm(
      "session-material-sources",
      first.preparation,
      first.attempt,
      "confirm-material-sources",
    );
    expect(await f.readStandardPublication()).toMatchObject({ status: "published" });
    const unused = await startMaterialSession("session-selected-unused", 818, false);
    const unusedPublication = await confirm(
      "session-selected-unused",
      unused.preparation,
      unused.attempt,
      "confirm-selected-unused",
    );
    const selectedMember = await f.fixture.runtime.db
      .selectFrom("business.project_rule_input_members")
      .selectAll()
      .where("release_id", "=", unusedPublication.resultRef.reference.entityId)
      .where("material_id", "=", f.materialSources.projectFact.materialId)
      .executeTakeFirstOrThrow();
    expect(selectedMember).toMatchObject({
      original_ref: f.materialSources.projectFact.originalRef,
      parse_result_ref: f.materialSources.projectFact.parseResultRef,
      metadata_revision: f.materialSources.projectFact.metadataRevision,
      explicitly_selected: true,
    });

    const workerRuntime = createPostgresRuntime(f.fixture.postgres.worker);
    const consumer = new PostgresIdempotentConsumer(workerRuntime.db);
    const registerSourceDelivery = async (category: "engineering" | "reference", id: string) => {
      if (category === "reference") {
        await f.materialCatalog.execute({
          principal: { actorId: "c15-admin-account" },
          ownerScope: { kind: "system" },
          command: {
            schemaVersion: "1",
            commandId: id,
            idempotencyKey: id,
            issuedAt: secondAt(800),
            action: {
              kind: "create-material",
              materialId: id,
              category: "reference",
              fileName: `${id}.txt`,
            },
          },
        });
        return;
      }
      await f.registerProjectSourceDelivery(id, "engineering-document");
    };
    const consume = async (
      commandId: string,
      eventType = "materials.material-catalog-changed.v1",
    ) => {
      const row = (
        await f.fixture.postgres.adminPool.query(
          "SELECT event_json FROM outbox.events WHERE producer_command_id = $1 AND event_type = $2",
          [commandId, eventType],
        )
      ).rows[0];
      const event = DomainEventV1Schema.parse(row.event_json);
      return consumer.consume("project-rule-source-impact", event, (context, registered) =>
        f.store.recordSourceImpacts(context, registered),
      );
    };
    await f.republishStandard();
    await consume("project-rule-standard:republish", "materials.material-publication-changed.v1");
    const originalAdoption = await f.fixture.runtime.db
      .selectFrom("business.material_adoptions")
      .select("publication_ref")
      .where("adoption_id", "=", f.materialSources.standard.adoptionRef.entityId)
      .orderBy("revision", "desc")
      .limit(1)
      .executeTakeFirstOrThrow();
    expect(originalAdoption.publication_ref).toEqual(f.materialSources.standard.publicationRef);
    expect(await runtimeGate("runtime-standard-notice", firstPublication.resultRef)).toEqual({
      ready: true,
    });
    await registerSourceDelivery("reference", "source-impact-unrelated-reference");
    await consume("source-impact-unrelated-reference");
    expect(
      await f.store.assertManifestCurrent({
        projectId: f.world.projectId,
        manifest: first.preparation.manifest,
      }),
    ).toBe(true);
    // 补一个合成B范围投影，单独验证实际A发布不会清除未覆盖范围的待办。
    await f.fixture.postgres.adminPool.query(
      `INSERT INTO business.project_rule_input_ranges
      (project_id, release_id, release_version_id, scope_id, spatial_scope_id, material_role, catalog_revision, members_indexed, input_manifest_ref)
      SELECT project_id, release_id, release_version_id, 'B', spatial_scope_id, material_role, catalog_revision, members_indexed, input_manifest_ref
      FROM business.project_rule_input_ranges WHERE release_id = $1 AND scope_id = 'A' AND material_role = 'project-fact'`,
      [firstPublication.resultRef.reference.entityId],
    );
    await registerSourceDelivery("engineering", "source-impact-added-fact");
    expect(
      await runtimeGate("runtime-added-preparation", firstPublication.resultRef, "preparation"),
    ).toMatchObject({ ready: false, reasonCode: "source-revision-required" });
    expect(await runtimeGate("runtime-added-in-flight", firstPublication.resultRef)).toEqual({
      ready: true,
    });
    expect(
      await f.store.assertManifestCurrent({
        projectId: f.world.projectId,
        manifest: first.preparation.manifest,
      }),
    ).toBe(false);
    await f.fixture.postgres.adminPool.query(
      "REVOKE INSERT ON business.project_rule_impacts FROM riskflow_app",
    );
    try {
      await expect(consume("source-impact-added-fact")).rejects.toBeDefined();
      expect(
        await f.fixture.runtime.db
          .selectFrom("business.project_rule_impacts")
          .select("impact_id")
          .where("reason_code", "=", "source-added")
          .execute(),
      ).toHaveLength(0);
    } finally {
      await f.fixture.postgres.adminPool.query(
        "GRANT INSERT ON business.project_rule_impacts TO riskflow_app",
      );
    }
    await consume("source-impact-added-fact");
    expect(await consume("source-impact-added-fact")).toMatchObject({ replayed: true });
    const impacts = await f.store.readImpacts({
      projectId: f.world.projectId,
      requestId: "source-impact-read",
      authorization: await f.world.authorizeBranch(
        "source-impact-read",
        "knowledge-modeling.governance-read",
        [],
      ),
      releaseRef:
        firstPublication.resultRef as import("@riskflow/contracts/ports").KnowledgeReleaseRefV1,
      scopeId: "A",
    });
    expect(impacts.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          reason: "source-added",
          severity: "new-preparation",
          scopeId: "A",
          ruleIds: [],
        }),
        expect.objectContaining({ reason: "source-changed", severity: "notice", scopeId: "A" }),
      ]),
    );
    expect(
      await f.fixture.runtime.db
        .selectFrom("business.project_rule_input_members")
        .select("material_id")
        .where("release_id", "=", firstPublication.resultRef.reference.entityId)
        .execute(),
    ).toHaveLength(2);

    await registerSourceDelivery("engineering", "source-impact-late-fact");
    const baseSession = (await read("session-material-sources"))!;
    const revisedManifest = {
      ...first.preparation.manifest,
      publicationBase: {
        projectRuleReleaseRef:
          firstPublication.resultRef as import("@riskflow/contracts/ports").KnowledgeReleaseRefV1,
      },
      clauseInventoryBaselineRef: first.attempt.inventoryRef,
      selection: {
        ...first.preparation.manifest.selection,
        catalogRevision: await f.store.readCatalogRevision(f.world.projectId),
      },
    };
    f.setCurrentTime(secondAt(840));
    const revisedManifestRef = await f.put(
      "impact-resolution-manifest",
      "knowledge-modeling.project-rule-manifest",
      revisedManifest,
    );
    await f.store.mutate(
      await input(
        "impact-resolution-request",
        {
          kind: "request-source-revision",
          sessionId: baseSession.sessionId,
          expectedRevision: baseSession.revision,
          manifest: revisedManifest,
          reason: "审阅新增资料后的范围修订",
        },
        revisedManifestRef,
      ),
    );
    const revisedPreparation = await prepareCurrent(
      "impact-resolution-prepare",
      baseSession.sessionId,
    );
    const revisedAttempt = await createAttempt({
      id: "impact-resolution-draft",
      baseSecond: 830,
      preparation: revisedPreparation,
      status: "ready",
      publicationReady: true,
    });
    await f.store.appendRevision(revisedAttempt.appendInput);
    const revisedPublication = await confirm(
      baseSession.sessionId,
      revisedPreparation,
      revisedAttempt,
      "impact-resolution-confirm",
      840,
    );
    await consume("source-impact-late-fact");
    const resolved = await f.store.readImpacts({
      projectId: f.world.projectId,
      requestId: "source-impact-resolved",
      authorization: await f.world.authorizeBranch(
        "source-impact-resolved",
        "knowledge-modeling.governance-read",
        [],
      ),
      releaseRef:
        firstPublication.resultRef as import("@riskflow/contracts/ports").KnowledgeReleaseRefV1,
      scopeId: "A",
    });
    expect(resolved.items).toHaveLength(3);
    expect(
      resolved.items.every(
        (impact) =>
          JSON.stringify(impact.resolutionReleaseRef) ===
          JSON.stringify(revisedPublication.resultRef),
      ),
    ).toBe(true);
    const uncovered = await f.fixture.runtime.db
      .selectFrom("business.project_rule_impacts")
      .select("resolution_release_ref")
      .where("release_id", "=", firstPublication.resultRef.reference.entityId)
      .where("scope_id", "=", "B")
      .execute();
    expect(uncovered).toHaveLength(2);
    expect(uncovered.every((impact) => impact.resolution_release_ref === null)).toBe(true);

    const second = await startMaterialSession("session-material-withdrawn", 820);
    const projectRuleReleaseCount = async () =>
      (
        await f.fixture.runtime.db
          .selectFrom("business.knowledge_releases")
          .select("release_id")
          .where("project_id", "=", f.world.projectId)
          .where("definition_type", "=", "project-rule-set")
          .execute()
      ).length;
    const beforeWithdrawal = await projectRuleReleaseCount();
    await f.withdrawStandard();
    expect(await f.readStandardPublication()).toMatchObject({ status: "withdrawn" });
    expect(
      await runtimeGate("runtime-withdrawn-before-impact", firstPublication.resultRef),
    ).toMatchObject({ ready: false, reasonCode: "source-withdrawn" });
    await expect(
      confirm(
        "session-material-withdrawn",
        second.preparation,
        second.attempt,
        "confirm-material-withdrawn",
      ),
    ).rejects.toMatchObject({ code: "BUSINESS_BLOCKED" });
    expect(await projectRuleReleaseCount()).toBe(beforeWithdrawal);
    expect(
      await f.fixture.runtime.db
        .selectFrom("business.project_rule_publication_batches")
        .select("batch_id")
        .where("project_id", "=", f.world.projectId)
        .where("batch_id", "=", "confirm-material-withdrawn")
        .execute(),
    ).toHaveLength(0);
    const withdrawal = (
      await f.fixture.postgres.adminPool.query(
        "SELECT event_json FROM outbox.events WHERE event_type = 'materials.material-publication-changed.v1' AND event_json->'payload'->>'status' = 'withdrawn' ORDER BY recorded_at DESC LIMIT 1",
      )
    ).rows[0];
    await consumer.consume(
      "project-rule-source-impact",
      DomainEventV1Schema.parse(withdrawal.event_json),
      (context, registered) => f.store.recordSourceImpacts(context, registered),
    );
    const fact = f.materialSources.projectFact;
    const source = f.materialManifest.sources.find((s) => s.kind === "project-fact")!;
    const fresh = {
      ...f.materialManifest,
      sources: [source],
      selection: {
        ...f.materialManifest.selection,
        materialRoles: ["project-fact" as const],
        catalogRevision: await f.store.readCatalogRevision(f.world.projectId),
      },
    };
    const parseId = "synthetic-impact-corrected-parse";
    const factOnly = await startMaterialSession("session-fact-only-runtime", 850, true, fresh);
    const factOnlyPublication = await confirm(
      "session-fact-only-runtime",
      factOnly.preparation,
      factOnly.attempt,
      "confirm-fact-only-runtime",
      860,
    );
    f.setCurrentTime(secondAt(860));
    // 合成成功重解析沿用已有正文，用于验证精确成果身份和纠错；不冒充真实解析质量。
    await f.fixture.postgres.adminPool.query(
      `INSERT INTO business.material_parse_results
      (parse_result_id, version_id, original_id, original_version_id, owner_namespace, request_id, request_sequence, status, result, requested_at, completed_at)
      SELECT $1, '1', original_id, original_version_id, owner_namespace, $1, request_sequence + 1, 'succeeded',
        result || jsonb_build_object('parseResultRef', jsonb_build_object('kind','material-parse-result','reference',jsonb_build_object('entityId',$1::text,'versionId','1')),
          'requestId',$1::text,'requestSequence',request_sequence + 1), requested_at, completed_at
      FROM business.material_parse_results WHERE parse_result_id = $2 AND version_id = $3`,
      [parseId, fact.parseResultRef.reference.entityId, fact.parseResultRef.reference.versionId],
    );
    expect(
      await f.store.assertManifestCurrent({ projectId: f.world.projectId, manifest: fresh }),
    ).toBe(true);
    expect(await runtimeGate("runtime-ordinary-reparse", factOnlyPublication.resultRef)).toEqual({
      ready: true,
    });
    const materialRow = await f.fixture.runtime.db
      .selectFrom("business.material_items")
      .select("revision")
      .where("material_id", "=", fact.materialId)
      .executeTakeFirstOrThrow();
    await f.materialCatalog.execute({
      principal: { actorId: f.world.uploaderId },
      ownerScope: { kind: "project", projectId: f.world.projectId },
      command: {
        schemaVersion: "1",
        commandId: "source-impact-correction",
        idempotencyKey: "source-impact-correction",
        issuedAt: secondAt(800),
        action: {
          kind: "record-parse-correction",
          materialId: fact.materialId,
          expectedRevision: materialRow.revision,
          previousParseResultRef: fact.parseResultRef,
          correctedParseResultRef: {
            kind: "material-parse-result",
            reference: versionRef(parseId),
          },
          reason: "合成解析纠错声明",
        },
      },
    });
    expect(
      await f.store.assertManifestCurrent({ projectId: f.world.projectId, manifest: fresh }),
    ).toBe(false);
    expect(
      await runtimeGate("runtime-correction-before-impact", factOnlyPublication.resultRef),
    ).toMatchObject({ ready: false, reasonCode: "parse-corrected" });
    await consume("source-impact-correction", "materials.material-parse-corrected.v1");
    const allImpacts = await f.store.readImpacts({
      projectId: f.world.projectId,
      requestId: "source-impact-read-final",
      authorization: await f.world.authorizeBranch(
        "source-impact-read-final",
        "knowledge-modeling.governance-read",
        [],
      ),
      releaseRef:
        firstPublication.resultRef as import("@riskflow/contracts/ports").KnowledgeReleaseRefV1,
    });
    expect(allImpacts.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          reason: "source-withdrawn",
          severity: "in-flight",
          ruleIds: [`session-material-sources-draft:manual-rule`],
        }),
        expect.objectContaining({
          reason: "parse-corrected",
          severity: "in-flight",
          ruleIds: [`session-material-sources-draft:manual-rule`],
        }),
      ]),
    );
    const pageInput = {
      projectId: f.world.projectId,
      requestId: "source-impact-page",
      limit: 1,
      authorization: await f.world.authorizeBranch(
        "source-impact-page",
        "knowledge-modeling.governance-read",
        [],
      ),
      releaseRef:
        firstPublication.resultRef as import("@riskflow/contracts/ports").KnowledgeReleaseRefV1,
    };
    const page = await f.store.readImpacts(pageInput);
    expect(page.items).toHaveLength(1);
    expect(page.nextCursor).toBeDefined();
    const following = await f.store.readImpacts({ ...pageInput, after: page.nextCursor! });
    expect(following.items[0]?.reference).not.toEqual(page.items[0]!.reference);
    const unusedImpacts = async () =>
      f.store.readImpacts({
        ...pageInput,
        limit: 50,
        releaseRef:
          unusedPublication.resultRef as import("@riskflow/contracts/ports").KnowledgeReleaseRefV1,
      });
    expect((await unusedImpacts()).items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          reason: "parse-corrected",
          severity: "new-preparation",
          ruleIds: [],
        }),
      ]),
    );
    const beforeRemoval = await f.materialStore.readItem(fact.materialId);
    await f.materialCatalog.execute({
      principal: { actorId: f.world.uploaderId },
      ownerScope: { kind: "project", projectId: f.world.projectId },
      command: {
        schemaVersion: "1",
        commandId: "selected-unused-remove",
        idempotencyKey: "selected-unused-remove",
        issuedAt: secondAt(850),
        action: {
          kind: "revise-placement",
          materialId: fact.materialId,
          expectedRevision: beforeRemoval!.revision,
          spatialScopeRefs: [f.world.spatialScopeRef],
          status: "removed",
          reason: "核对选中但未被规则引用的成员移除",
        },
      },
    });
    await consume("selected-unused-remove");
    expect((await unusedImpacts()).items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          reason: "source-changed",
          severity: "new-preparation",
          ruleIds: [],
        }),
      ]),
    );
    await workerRuntime.close();
  }, 120_000);

  it("资料从A/B移入B/C只影响A和C，保留范围B仍可准备", async () => {
    const fact = f.materialSources.projectFact;
    const { A, B, C } = f.spaces;
    const place = async (id: string, refs: (typeof A)[]) =>
      f.materialCatalog.execute({
        principal: { actorId: f.world.uploaderId },
        ownerScope: { kind: "project", projectId: f.world.projectId },
        command: {
          schemaVersion: "1",
          commandId: id,
          idempotencyKey: id,
          issuedAt: secondAt(860),
          action: {
            kind: "revise-placement",
            materialId: fact.materialId,
            expectedRevision: (await f.materialStore.readItem(fact.materialId))!.revision,
            spatialScopeRefs: refs,
            status: "active",
            reason: "合成多空间范围变更",
          },
        },
      });
    await place("range-placement-initial", [A, B]);
    const catalogRevision = await f.store.readCatalogRevision(f.world.projectId);
    const releaseId = "synthetic-range-impact-release";
    // 合成发布投影隔离验证范围查询；资料移动仍经过真实C06/C03目录服务，实际发布另由上例验证。
    for (const [scopeId, spatial] of Object.entries(f.spaces)) {
      await f.fixture.postgres.adminPool.query(
        `INSERT INTO business.project_rule_input_ranges
        (project_id, release_id, release_version_id, scope_id, spatial_scope_id, material_role, catalog_revision, members_indexed, input_manifest_ref)
        VALUES ($1,$2,'1',$3,$4,'project-fact',$5,true,'{}')`,
        [f.world.projectId, releaseId, scopeId, spatial.reference.entityId, catalogRevision],
      );
      if (scopeId === "C") continue;
      await f.fixture.postgres.adminPool.query(
        `INSERT INTO business.project_rule_input_members
        (project_id, release_id, release_version_id, scope_id, material_id, source_id, material_role, original_ref, parse_result_ref, metadata_revision, explicitly_selected)
        VALUES ($1,$2,'1',$3,$4,'synthetic-selected','project-fact',$5,$6,$7,true)`,
        [
          f.world.projectId,
          releaseId,
          scopeId,
          fact.materialId,
          JSON.stringify(fact.originalRef),
          JSON.stringify(
            (await f.materialStore.readCurrentParse(fact.originalRef))!.parseResultRef,
          ),
          fact.metadataRevision,
        ],
      );
    }
    const manifest = {
      ...f.manifest,
      scopes: Object.entries(f.spaces).map(([scopeId, spatial]) => ({
        ...f.manifest.scopes[0]!,
        scopeId,
        spatialScopeRefs: [spatial],
      })),
      selection: {
        ...f.manifest.selection,
        materialRoles: ["project-fact" as const],
        spatialScopeRefs: [A, B, C],
        catalogRevision,
      },
    };
    await place("range-placement-move", [B, C]);
    const row = (
      await f.fixture.postgres.adminPool.query(
        "SELECT event_json FROM outbox.events WHERE producer_command_id = $1 AND event_type = 'materials.material-catalog-changed.v1'",
        ["range-placement-move"],
      )
    ).rows[0];
    const worker = createPostgresRuntime(f.fixture.postgres.worker);
    try {
      await new PostgresIdempotentConsumer(worker.db).consume(
        "project-rule-source-impact",
        DomainEventV1Schema.parse(row.event_json),
        (context, event) => f.store.recordSourceImpacts(context, event),
      );
      const impacts = await f.fixture.runtime.db
        .selectFrom("business.project_rule_impacts")
        .select("scope_id")
        .where("release_id", "=", releaseId)
        .orderBy("scope_id")
        .execute();
      expect(impacts.map((item) => item.scope_id)).toEqual(["A", "C"]);
      for (const scopeId of ["A", "B", "C"])
        expect(
          await f.store.assertManifestCurrent({
            projectId: f.world.projectId,
            manifest,
            scopeIds: [scopeId],
          }),
        ).toBe(scopeId === "B");
    } finally {
      await worker.close();
    }
  }, 60_000);

  it("真实C04评分候选与C18冻结配置在一次确认中原子发布并建立精确索引", async () => {
    const sharedFixture = f;
    const sharedAgentTasks = agentTasks;
    const isolated = await startProjectRuleFixture();
    f = isolated;
    agentTasks = new PostgresAgentTaskAdapter({
      db: f.fixture.runtime.db,
      registry: new AgentTaskDefinitionRegistry([syntheticCompilationDefinition]),
      transactionUnit: f.fixture.transactionUnit,
      artifactStore: f.fixture.artifactStore,
      referenceGuard: f.fixture.artifactRegistry,
      authorization: f.fixture.access,
      now: () => new Date(at),
    });
    try {
      f.setCurrentTime(secondAt(700));
      const manifestArtifactRef = await f.put(
        "session-create-manifest",
        "knowledge-modeling.project-rule-manifest",
        f.manifest,
      );
      await f.store.mutate(
        await input(
          "session-create",
          { kind: "create-session", manifest: f.manifest },
          manifestArtifactRef,
        ),
      );
      const preparation = await prepareCurrent("scoring-publish-prepare");
      const scoringConfiguration = f.manifest.scoringConfiguration;
      if (scoringConfiguration === undefined)
        throw new Error("frozen scoring configuration is missing");
      const scoringRule = StructuredScoringRuleSchema.parse({
        ruleId: "rule-synthetic-project-scoring",
        applicabilityConditions: {
          constructionMethod: ["synthetic-shield"],
          stratumCondition: ["synthetic-soft-soil"],
          engineeringStage: ["synthetic-construction"],
        },
        indicatorItem: scoringConfiguration.indicatorIds[0]!,
        scoringThresholds: [
          { thresholdId: "synthetic-scoring-threshold", operator: "gte", value: 0, score: 2 },
        ],
        gradeIntervals: [{ grade: "synthetic-grade" }],
        exceptionClauses: [],
        evidenceLocator: {
          kind: "project-rule-clause",
          clauseInventoryRef: versionRef("replaced-by-draft-inventory"),
          clauseId: "A",
        },
        ruleVersion: {
          entityId: "rule-synthetic-project-scoring",
          versionId: "1",
        },
        reviewStatus: "pending",
      });
      const attempt = await createAttempt({
        id: "scoring-publish",
        baseSecond: 600,
        preparation,
        status: "ready",
        publicationReady: true,
        scoringRule: {
          rule: scoringRule,
          sourceIds: f.manifest.sources.map((source) => source.sourceId),
        },
      });
      await f.store.appendRevision(attempt.appendInput);
      const storedRevision = await readRevision(
        attempt.revision.reference,
        "scoring-publish-read-revision",
      );
      expect(storedRevision?.scoringCandidateArtifacts).toHaveLength(1);
      const scoringArtifactRef = storedRevision!.scoringCandidateArtifacts![0]!.artifactRef;
      const artifactAuthorization = await f.world.authorizeBranch(
        "scoring-publish-read-candidate",
        "knowledge-modeling.governance-read",
        [],
      );
      const candidateDocument = StructuredScoringRuleDocumentV1Schema.parse(
        await f.fixture.readArtifact(
          scoringArtifactRef,
          artifactAuthorization,
          "knowledge-modeling.structured-scoring-rule",
        ),
      );
      if (!("compilation" in candidateDocument))
        throw new Error("expected a project-compiled scoring candidate");
      expect(candidateDocument).toMatchObject({
        schemaVersion: "2",
        configurationSetRef: scoringConfiguration.configurationSetRef,
        compatibilityRef: scoringConfiguration.compatibilityRef,
        scoringPolicyRef: scoringConfiguration.scoringPolicyRef,
        compilation: {
          sessionRef: attempt.sessionRef,
          draftRef: { kind: "project-rule-draft", reference: attempt.revision.reference },
          clauseInventoryRef: attempt.inventoryRef,
          clauseInventoryArtifactRef: attempt.revision.clauseInventoryArtifactRef,
          inputManifestRef: attempt.revision.inputManifestRef,
          agentTaskRef: attempt.taskRef,
          validationArtifactRef: attempt.revision.validationRef,
        },
      });
      const candidateRule = candidateDocument.members[0]!.rule;
      expect(
        await f.scoring.prepareRevision({
          projectId: f.world.projectId,
          definitionType: "structured-scoring-rule",
          candidateArtifactRef: scoringArtifactRef,
          authorization: await f.world.authorizeBranch(
            "scoring-publish-c19-prepare",
            "knowledge-modeling.submit-revision",
            [],
          ),
        }),
      ).toMatchObject({
        definitionType: "structured-scoring-rule",
        itemCount: 1,
        contentDigest: expect.stringMatching(/^[0-9a-f]{64}$/),
      });

      const session = (await read("session-create"))!;
      const id = "confirm-scoring-project-rules";
      const request = {
        projectId: f.world.projectId,
        authorization: await f.world.authorizeBranch(
          id,
          "knowledge-modeling.publish-approved-release",
          [],
        ),
        authorize: (
          requestId: string,
          branch: import("@riskflow/contracts/ports").ModuleBranchV1,
        ) => f.world.authorizeBranch(requestId, branch, []),
        command: RuleCompilationCommandV1Schema.parse({
          schemaVersion: "1",
          commandId: id,
          idempotencyKey: id,
          issuedAt: secondAt(700),
          action: {
            kind: "confirm-and-publish",
            reason: "已核对本次发布范围和条款",
            sessionId: session.sessionId,
            expectedRevision: session.revision,
            draftRef: attempt.revision.reference,
            clauseInventoryRef: attempt.inventoryRef,
            selectedArtifactRefs: [attempt.revision.draftArtifactRef, scoringArtifactRef],
            availableScopes: f.manifest.scopes,
            inputManifestRef: session.inputManifestRef,
          },
        }),
      };
      const governedReleases = async () =>
        (
          await f.fixture.runtime.db
            .selectFrom("business.knowledge_releases")
            .selectAll()
            .where("project_id", "=", f.world.projectId)
            .execute()
        ).filter((release) =>
          ["structured-scoring-rule", "project-rule-set"].includes(release.definition_type),
        );
      const batchRows = async () =>
        f.fixture.runtime.db
          .selectFrom("business.project_rule_publication_batches")
          .selectAll()
          .where("project_id", "=", f.world.projectId)
          .execute();
      const indexCounts = async () => ({
        dependencies: (
          await f.fixture.runtime.db
            .selectFrom("business.project_rule_source_dependencies")
            .select("rule_id")
            .where("project_id", "=", f.world.projectId)
            .execute()
        ).length,
        ranges: (
          await f.fixture.runtime.db
            .selectFrom("business.project_rule_input_ranges")
            .select("scope_id")
            .where("project_id", "=", f.world.projectId)
            .execute()
        ).length,
      });
      const releaseKey = (release: { release_id: string; version_id: string }) =>
        `${release.release_id}@${release.version_id}`;
      const beforeReleases = (await governedReleases()).map(releaseKey).sort();
      const beforeBatches = (await batchRows()).map((row) => row.batch_id).sort();
      const beforeIndexCounts = await indexCounts();

      await f.fixture.postgres.adminPool.query(
        "REVOKE INSERT ON business.project_rule_source_dependencies FROM riskflow_app",
      );
      try {
        await expect(f.store.confirmAndPublish(request)).rejects.toBeDefined();
      } finally {
        await f.fixture.postgres.adminPool.query(
          "GRANT INSERT ON business.project_rule_source_dependencies TO riskflow_app",
        );
      }
      expect((await governedReleases()).map(releaseKey).sort()).toEqual(beforeReleases);
      expect((await batchRows()).map((row) => row.batch_id).sort()).toEqual(beforeBatches);
      expect(await indexCounts()).toEqual(beforeIndexCounts);
      expect(
        (
          await f.fixture.postgres.adminPool.query<{ event_id: string }>(
            "SELECT event_id FROM outbox.events WHERE producer_command_id = $1",
            [id],
          )
        ).rows,
      ).toHaveLength(0);

      const first = await f.store.confirmAndPublish(request);
      const releases = await governedReleases();
      expect(releases).toHaveLength(beforeReleases.length + 2);
      const addedReleases = releases.filter(
        (release) => !beforeReleases.includes(releaseKey(release)),
      );
      const scoringRelease = addedReleases.find(
        (release) => release.definition_type === "structured-scoring-rule",
      );
      const projectRuleRelease = addedReleases.find(
        (release) => release.definition_type === "project-rule-set",
      );
      expect(scoringRelease).toBeDefined();
      expect(projectRuleRelease).toBeDefined();
      expect(first.resultRef.reference).toEqual({
        entityId: projectRuleRelease!.release_id,
        versionId: projectRuleRelease!.version_id,
      });
      const scoringReleaseRef = {
        kind: "knowledge-release" as const,
        reference: {
          entityId: scoringRelease!.release_id,
          versionId: scoringRelease!.version_id,
        },
      };
      expect(
        await f.scoring.readScoringMember({
          projectId: f.world.projectId,
          requestId: "scoring-publish-read-member",
          releaseRef: scoringReleaseRef,
          memberRef: candidateRule.ruleVersion,
          authorization: await f.world.authorizeBranch(
            "scoring-publish-read-member",
            "knowledge-modeling.assessment-basis",
            [],
          ),
        }),
      ).toEqual(candidateRule);

      const projectRevision = await f.fixture.runtime.db
        .selectFrom("business.knowledge_revisions")
        .select("candidate_artifact_ref")
        .where("project_id", "=", f.world.projectId)
        .where("revision_id", "=", projectRuleRelease!.revision_id)
        .where("version_id", "=", projectRuleRelease!.revision_version_id)
        .executeTakeFirstOrThrow();
      const formalArtifactRef = ContentArtifactRefV1Schema.parse(
        projectRevision.candidate_artifact_ref,
      );
      const formal = ProjectRuleSetDocumentV1Schema.parse(
        await f.fixture.readArtifact(
          formalArtifactRef,
          artifactAuthorization,
          "knowledge-modeling.project-rule-set",
        ),
      );
      const formalScoringMember = formal.members.find(
        (member) =>
          member.purpose === "objective-scoring" && member.ruleId === candidateRule.ruleId,
      );
      if (formalScoringMember === undefined || !("scoringRuleReleaseRef" in formalScoringMember))
        throw new Error("formal project rule did not retain the published scoring member");
      expect("scoringCandidateRef" in formalScoringMember).toBe(false);
      expect(formalScoringMember.scoringRuleReleaseRef).toEqual(scoringReleaseRef);
      expect(formalScoringMember.scoringRuleMemberRef).toEqual(candidateRule.ruleVersion);

      const sourceById = new Map(formal.sources.map((source) => [source.sourceId, source]));
      const expectedDependencies = new Set<string>();
      const addDependency = (kind: string, entityId: string, versionId: string) =>
        expectedDependencies.add(
          JSON.stringify([
            formalScoringMember.scopeIds[0],
            formalScoringMember.ruleId,
            kind,
            entityId,
            versionId,
          ]),
        );
      for (const sourceId of formalScoringMember.sourceIds) {
        const source = sourceById.get(sourceId)!;
        if (source.kind === "user-supplement") {
          addDependency(source.kind, source.sourceId, source.recordedAt);
          continue;
        }
        addDependency(
          source.originalRef.kind,
          source.originalRef.reference.entityId,
          source.originalRef.reference.versionId,
        );
        addDependency(
          source.parseResultRef.kind,
          source.parseResultRef.reference.entityId,
          source.parseResultRef.reference.versionId,
        );
        if (source.kind === "adopted-standard")
          addDependency(
            "material-adoption",
            source.adoptionRef.entityId,
            source.adoptionRef.versionId,
          );
        if (source.kind === "project-fact")
          addDependency(
            "material-metadata",
            source.originalRef.reference.entityId,
            String(source.metadataRevision),
          );
        if ("publicationRef" in source && source.publicationRef)
          addDependency(
            source.publicationRef.kind,
            source.publicationRef.reference.entityId,
            source.publicationRef.reference.versionId,
          );
      }
      addDependency(
        formalScoringMember.scoringRuleReleaseRef.kind,
        formalScoringMember.scoringRuleReleaseRef.reference.entityId,
        formalScoringMember.scoringRuleReleaseRef.reference.versionId,
      );
      addDependency(
        "scoring-rule-member",
        formalScoringMember.scoringRuleMemberRef.entityId,
        formalScoringMember.scoringRuleMemberRef.versionId,
      );
      const dependencies = await f.fixture.runtime.db
        .selectFrom("business.project_rule_source_dependencies")
        .selectAll()
        .where("project_id", "=", f.world.projectId)
        .where("release_id", "=", projectRuleRelease!.release_id)
        .where("release_version_id", "=", projectRuleRelease!.version_id)
        .execute();
      expect(
        dependencies.map((row) =>
          JSON.stringify([
            row.scope_id,
            row.rule_id,
            row.source_kind,
            row.source_entity_id,
            row.source_version_id,
          ]),
        ),
      ).toHaveLength(expectedDependencies.size);
      expect(
        new Set(
          dependencies.map((row) =>
            JSON.stringify([
              row.scope_id,
              row.rule_id,
              row.source_kind,
              row.source_entity_id,
              row.source_version_id,
            ]),
          ),
        ),
      ).toEqual(expectedDependencies);

      const expectedRanges = new Set<string>();
      for (const scope of formal.availableScopes)
        for (const spatial of scope.spatialScopeRefs)
          for (const role of f.manifest.selection.materialRoles)
            expectedRanges.add(
              JSON.stringify([
                scope.scopeId,
                spatial.reference.entityId,
                role,
                f.manifest.selection.catalogRevision,
              ]),
            );
      const ranges = await f.fixture.runtime.db
        .selectFrom("business.project_rule_input_ranges")
        .selectAll()
        .where("project_id", "=", f.world.projectId)
        .where("release_id", "=", projectRuleRelease!.release_id)
        .where("release_version_id", "=", projectRuleRelease!.version_id)
        .execute();
      expect(
        new Set(
          ranges.map((row) =>
            JSON.stringify([
              row.scope_id,
              row.spatial_scope_id,
              row.material_role,
              row.catalog_revision,
            ]),
          ),
        ),
      ).toEqual(expectedRanges);
      expect(ranges).toHaveLength(expectedRanges.size);
      expect(
        ranges.every(
          (row) =>
            JSON.stringify(row.input_manifest_ref) === JSON.stringify(session.inputManifestRef),
        ),
      ).toBe(true);

      const batches = await batchRows();
      const batch = batches.find((row) => row.batch_id === id)!;
      expect(batch.decision_refs).toHaveLength(0);
      expect(batch.release_refs).toHaveLength(2);
      const eventRows = (
        await f.fixture.postgres.adminPool.query<{ event_json: Record<string, unknown> }>(
          `SELECT event_json FROM outbox.events
          WHERE project_id = $1
            AND event_type = 'knowledge.project-rule-set-published.v1'
            AND producer_command_id = $2`,
          [f.world.projectId, id],
        )
      ).rows;
      expect(eventRows).toHaveLength(1);
      expect(eventRows[0]!.event_json).toMatchObject({
        causationId: id,
        correlationId: attempt.revision.workflowRunRef.reference.entityId,
        auditTrailRef: {
          kind: "audit-trail",
          reference: { entityId: batch.audit_entry_id, versionId: projectRuleRelease!.version_id },
        },
        payload: { releaseRef: first.resultRef },
      });

      const releasesAfterSuccess = (await governedReleases()).map(releaseKey).sort();
      const countsAfterSuccess = await indexCounts();
      expect(await f.store.confirmAndPublish(request)).toMatchObject({
        replayed: true,
        resultRef: first.resultRef,
      });
      expect((await governedReleases()).map(releaseKey).sort()).toEqual(releasesAfterSuccess);
      expect(await indexCounts()).toEqual(countsAfterSuccess);
      expect(
        (
          await f.fixture.postgres.adminPool.query<{ event_id: string }>(
            `SELECT event_id FROM outbox.events
            WHERE event_type = 'knowledge.project-rule-set-published.v1'
              AND producer_command_id = $1`,
            [id],
          )
        ).rows,
      ).toHaveLength(1);
      let projectBase = first.resultRef;
      let scoreBase = scoringReleaseRef;
      expect((await readPublished("initial-formal-rules")).items).toMatchObject([
        { releaseRef: projectBase, document: { reference: attempt.revision.reference } },
      ]);
      for (const [round, changeScore] of [
        [1, true],
        [2, true],
        [3, false],
      ] as const) {
        const prefix = `successive-revision-${round}`;
        f.setCurrentTime(secondAt(700 + round * 100));
        const oldSession = (await read("session-create"))!;
        const manifest = {
          ...f.manifest,
          publicationBase: { projectRuleReleaseRef: projectBase, scoringRuleReleaseRef: scoreBase },
          clauseInventoryBaselineRef: attempt.inventoryRef,
        };
        const manifestRef = await f.put(
          `${prefix}:manifest`,
          "knowledge-modeling.project-rule-manifest",
          manifest,
        );
        await f.store.mutate(
          await input(
            `${prefix}:request`,
            {
              kind: "request-source-revision",
              sessionId: oldSession.sessionId,
              expectedRevision: oldSession.revision,
              manifest,
              reason: "用户发起下一次正式修订",
            },
            manifestRef,
          ),
        );
        const preparation = await prepareCurrent(`${prefix}:prepare`);
        expect(preparation.publishedBase?.document.reference).toEqual(
          round === 1
            ? attempt.revision.reference
            : versionRef(`successive-revision-${round - 1}:draft`),
        );
        const readId = `${prefix}:scoring-base`;
        const base = await f.scoring.readScoringBaseline({
          projectId: f.world.projectId,
          requestId: readId,
          releaseRef: scoreBase,
          authorization: await f.world.authorizeBranch(
            readId,
            "knowledge-modeling.assessment-basis",
            [],
          ),
        });
        expect(base).toBeDefined();
        const updated =
          round === 1
            ? StructuredScoringRuleSchema.parse({
                ...scoringRule,
                ruleId: "rule-synthetic-project-scoring-z",
                ruleVersion: versionRef("rule-synthetic-project-scoring-z"),
                applicabilityConditions: {
                  ...scoringRule.applicabilityConditions,
                  stratumCondition: ["synthetic-other-stratum"],
                },
              })
            : StructuredScoringRuleSchema.parse({
                ...base!.members.find((member) => member.rule.ruleId === scoringRule.ruleId)!.rule,
                ruleVersion: versionRef(scoringRule.ruleId, "2"),
                scoringThresholds: scoringRule.scoringThresholds.map((threshold) => ({
                  ...threshold,
                  thresholdId: "revised-threshold-name",
                })),
              });
        const next = await createAttempt({
          id: prefix,
          baseSecond: 701 + round * 100,
          preparation,
          status: "ready",
          publicationReady: true,
          ...(changeScore
            ? {
                scoringRule: {
                  rule: updated,
                  sourceIds: manifest.sources.map((source) => source.sourceId),
                },
                retainedScoringMembers: base!.members.filter(
                  (member) => member.rule.ruleId !== updated.ruleId,
                ),
              }
            : {}),
        });
        await f.store.appendRevision(next.appendInput);
        f.setCurrentTime(secondAt(710 + round * 100));
        const currentSession = (await read("session-create"))!;
        const commandId = `${prefix}:confirm`;
        const nextRequest = {
          ...request,
          authorization: await f.world.authorizeBranch(
            commandId,
            "knowledge-modeling.publish-approved-release",
            [],
          ),
          command: RuleCompilationCommandV1Schema.parse({
            ...request.command,
            commandId,
            idempotencyKey: commandId,
            issuedAt: secondAt(710 + round * 100),
            action: {
              kind: "confirm-and-publish",
              reason: "已核对本次发布范围和条款",
              sessionId: currentSession.sessionId,
              expectedRevision: currentSession.revision,
              draftRef: next.revision.reference,
              clauseInventoryRef: next.inventoryRef,
              availableScopes: manifest.scopes,
              inputManifestRef: currentSession.inputManifestRef,
              selectedArtifactRefs: [
                next.revision.draftArtifactRef,
                ...(next.scoringCandidateArtifacts ?? []).map((item) => item.artifactRef),
              ],
            },
          }),
        };
        const before = await governedReleases();
        const previousProjectBase = projectBase;
        const previousScoreBase = scoreBase;
        const frozenTaskBefore = await agentTasks.getTask(next.taskRef);
        projectBase = (await f.store.confirmAndPublish(nextRequest))
          .resultRef as typeof projectBase;
        expect((await readPublished(`${prefix}:runtime-current`)).items).toMatchObject([
          { releaseRef: projectBase, document: { reference: next.revision.reference } },
        ]);
        expect(
          (await readPublished(`${prefix}:runtime-frozen`, first.resultRef)).items,
        ).toMatchObject([
          { releaseRef: first.resultRef, document: { reference: attempt.revision.reference } },
        ]);
        const added = (await governedReleases()).filter(
          (row) => !before.some((old) => releaseKey(old) === releaseKey(row)),
        );
        expect(added).toHaveLength(changeScore ? 2 : 1);
        const losingId = `${prefix}:concurrent-confirm`;
        await expect(
          f.store.confirmAndPublish({
            ...nextRequest,
            authorization: await f.world.authorizeBranch(
              losingId,
              "knowledge-modeling.publish-approved-release",
              [],
            ),
            command: { ...nextRequest.command, commandId: losingId, idempotencyKey: losingId },
          }),
        ).rejects.toMatchObject({ code: "STALE_VERSION" });
        expect(await agentTasks.getTask(next.taskRef)).toEqual(frozenTaskBefore);
        expect(await f.store.confirmAndPublish(nextRequest)).toMatchObject({ replayed: true });
        expect((await governedReleases()).map(releaseKey).sort()).toEqual(
          [...before, ...added].map(releaseKey).sort(),
        );
        const scoreRelease = added.find((row) => row.definition_type === "structured-scoring-rule");
        if (scoreRelease) {
          scoreBase = {
            kind: "knowledge-release",
            reference: versionRef(scoreRelease.release_id, scoreRelease.version_id),
          };
          const publishedEvent = (
            await f.fixture.postgres.adminPool.query<{ event_json: unknown }>(
              "SELECT event_json FROM outbox.events WHERE project_id = $1 AND event_type = 'knowledge.structured-scoring-rule-published.v1' AND event_json->'payload'->'releaseRef' = $2::jsonb",
              [f.world.projectId, JSON.stringify(scoreBase)],
            )
          ).rows[0];
          expect(publishedEvent).toBeDefined();
          const event = DomainEventV1Schema.parse(publishedEvent!.event_json);
          expect(event).toMatchObject({
            payload: { releaseRef: scoreBase, previousReleaseRef: previousScoreBase },
          });
          expect(
            await runtimeGate(`${prefix}:old-preparation`, previousProjectBase, "preparation"),
          ).toMatchObject({ ready: false, reasonCode: "scoring-rule-revision-required" });
          expect(
            await runtimeGate(`${prefix}:old-inflight`, previousProjectBase, "in-flight"),
          ).toEqual({ ready: true });
          expect(
            await runtimeGate(`${prefix}:new-preparation`, projectBase, "preparation"),
          ).toEqual({ ready: true });
          const worker = createPostgresRuntime(f.fixture.postgres.worker);
          try {
            const consumer = new PostgresIdempotentConsumer(worker.db);
            const consume = () =>
              consumer.consume("project-rule-source-impact", event, (context, registered) =>
                f.store.recordSourceImpacts(context, registered),
              );
            expect(await consume()).toMatchObject({ replayed: false });
            expect(await consume()).toMatchObject({ replayed: true });
            const impacts = await f.fixture.runtime.db
              .selectFrom("business.project_rule_impacts")
              .select(["reason_code", "severity", "resolution_release_ref"])
              .where("project_id", "=", f.world.projectId)
              .where("source_event_id", "=", event.eventId)
              .execute();
            expect(impacts.length).toBeGreaterThan(0);
            expect(
              impacts.every(
                (impact) =>
                  impact.reason_code === "source-changed" &&
                  impact.severity === "new-preparation" &&
                  isDeepStrictEqual(impact.resolution_release_ref, projectBase),
              ),
            ).toBe(true);
          } finally {
            await worker.close();
          }
        }
        const verifyId = `${prefix}:verify`;
        const full = await f.scoring.readScoringBaseline({
          projectId: f.world.projectId,
          requestId: verifyId,
          releaseRef: scoreBase,
          authorization: await f.world.authorizeBranch(
            verifyId,
            "knowledge-modeling.assessment-basis",
            [],
          ),
        });
        expect(full?.members).toHaveLength(2);
        for (const member of base!.members.filter(
          (member) => member.rule.ruleId !== updated.ruleId || !changeScore,
        ))
          expect(full?.members.find((item) => item.rule.ruleId === member.rule.ruleId)).toEqual(
            member,
          );
      }
    } finally {
      f = sharedFixture;
      agentTasks = sharedAgentTasks;
      await isolated.close();
    }
  }, 120_000);
});
