/**
 * 合成样本、待甲方复核：本文件全部工程、参与者、命令身份、摘要与工件正文均为合成夹具，
 * 不代表生产数据，也不得作为生产回退来源。
 *
 * C30 父运行图/运行时行为验证（IP-03，实施计划 §6 的 R1/S4、R2/S2、R4/S1～S3）：
 * 真实 Testcontainers PostgreSQL + 完整生产迁移链 + 真实 C03 事务单元 + 真实 C04 文件系统
 * 工件存储 + 真实 PostgreSQL checkpointer + C30 登记/正文适配器。只有 C24 识别子图运行面、
 * 评估子运行运行面、逐空间配对解析、冻结重试预算与 C05 授权复验用可控替身注入——这些在生产
 * 组合根里同样是注入端口（`apps/worker/src/risk-flow/composition.ts`）。
 */
import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { AccessServiceError, type LocalIdentityAccessV1 } from "@riskflow/core/access";
import type { ArtifactStorePolicyV1 } from "@riskflow/core/artifacts";
import {
  AgentTaskRefV1Schema,
  AgentTaskResultRefV1Schema,
  AuthorizationContextV2Schema,
  ModuleErrorV1Schema,
  ApprovalDecisionRefV1Schema,
  type AgentTaskRefV1,
  type AgentTaskResultRefV1,
  type AuthorizationContextV2,
  type ContractReferenceV1,
  type HumanDecisionProofPortV1,
  type HumanDecisionProofQueryV1,
  type ModuleBranchV1,
  type ResumeCauseV1,
  type ResumeWorkflowRunCommandV1,
  type StandardizedRiskRecordRefV1,
  type StartWorkflowRunCommandV1,
  type WaitingRefV1,
  type WorkflowEntryModeV1,
  type WorkflowRunRefV1,
  type WorkflowRunStatusV1,
  type WorkflowPortV1,
} from "@riskflow/contracts/ports";
import {
  IdentificationGraphStateV1Schema,
  IdentificationPreparationSnapshotV1Schema,
  RiskFlowGraphStateV1Schema,
  type IdentificationGraphStateV1,
} from "@riskflow/contracts/workflows";
import type { ActionV1 } from "@riskflow/contracts/vocabulary";
import type {
  IdentificationGraphRunOutcomeV1,
  IdentificationGraphResumeCommandV1,
  IdentificationGraphRuntimeV1,
  IdentificationGraphStartCommandV1,
} from "@riskflow/core/identification/graph";
import { sha256CanonicalJson } from "@riskflow/core/persistence";
import { authorizationScopeDigest } from "@riskflow/core/retrieval";
import {
  WorkflowGraphRunStateV1Schema,
  segmentedAssessmentSubRunIdentityFor,
  workflowEntryIdentityFor,
  workflowRunIdentityFor,
  type WorkflowGraphBodyPortV1,
  type WorkflowGraphRegistrationStoreV1,
  type WorkflowGraphResultRowV1,
  type WorkflowGraphRunCommandV1,
  type WorkflowGraphRunOutcomeV1,
  type WorkflowGraphRunStateV1,
  type WorkflowGraphRuntimePortV1,
} from "@riskflow/core/workflow";

import { createArtifactStore } from "@riskflow/adapters/artifacts";
import { readLatestUnitRun } from "@riskflow/adapters";
import {
  createPostgresTransactionUnit,
  lockUnitRunInTransaction,
  readLatestUnitRunInTransaction,
  registerUnitIdentificationRunInTransaction,
  runPostgresMigrations,
  setupPostgresCheckpointer,
  type PostgresCheckpointer,
} from "@riskflow/adapters/postgres";
import {
  createPostgresWorkflowAdapter,
  type PostgresWorkflowAdapterV1,
} from "@riskflow/adapters/workflow";

import {
  createPostgresRuntime,
  makePersistenceError,
  type PostgresRuntime,
} from "../../../../packages/adapters/dist/postgres/pool.js";
import {
  startPostgresFixture,
  type PostgresTestFixture,
} from "../../../../packages/adapters/test/postgres/fixture.js";
import {
  createRiskFlowGraph,
  createRiskFlowGraphRuntime,
  type RiskFlowGraphPortsV1,
  type RiskFlowGraphRunnerV1,
  type RiskFlowGraphRuntimeV1,
  type RiskFlowStartCommandV1,
  type RiskFlowAssessmentPairingV1,
  type RiskSpatialPairingResolverV1,
  type RiskFlowGraphRuntimeOptionsV1,
} from "../../src/risk-flow/index.js";
import { IdentificationGraphRunErrorV1 } from "../../src/identification/graph/index.js";
import {
  assessmentEntryModeFor,
  pairingFrozenRefsV1,
  toRiskFlowGraphError,
} from "../../src/risk-flow/graph.js";

const PROJECT_ID = "project-c30-runtime";
const ACTOR_ID = "actor-c30-runtime";
const TIMESTAMP = "2030-03-01T00:00:00.000Z";
/**
 * 单调时钟：每次读取前进 1 秒。C30 的登记行以真实持久化时刻排序，固定时钟会让同一运行的
 * 多版运行状态时间戳相同、回读退化为按版本哈希排序，因此夹具必须提供可区分的时间序列。
 */
const clock = {
  current: new Date(TIMESTAMP),
  now(): Date {
    this.current = new Date(this.current.getTime() + 1_000);
    return this.current;
  },
};
const sha = (seed: string): string => createHash("sha256").update(seed).digest("hex");
const refKey = (ref: { readonly kind: string } & Record<string, unknown>): string =>
  sha(JSON.stringify(ref));

const PROJECT_REVISION_REF = {
  kind: "project-revision" as const,
  reference: { entityId: "revision-c30", versionId: "v1" },
};
const SOURCE_VERSION_REF = {
  kind: "source-version" as const,
  reference: { entityId: "source-c30", versionId: "v1" },
};
const SPACE_A = {
  kind: "spatial-scope" as const,
  reference: { entityId: "spatial-scope-a", versionId: "v1" },
};
const SPACE_B = {
  kind: "spatial-scope" as const,
  reference: { entityId: "spatial-scope-b", versionId: "v1" },
};
const APPLICABILITY_A = {
  kind: "applicability-metadata-snapshot" as const,
  reference: { entityId: "applicability-a", versionId: "v1" },
};
const APPLICABILITY_B = {
  kind: "applicability-metadata-snapshot" as const,
  reference: { entityId: "applicability-b", versionId: "v1" },
};
const MONITORING_A = {
  kind: "monitoring-snapshot" as const,
  reference: { entityId: "monitoring-a", versionId: "v1" },
};
const MONITORING_B = {
  kind: "monitoring-snapshot" as const,
  reference: { entityId: "monitoring-b", versionId: "v1" },
};
const PREPARATION_REF = {
  kind: "identification-preparation-snapshot" as const,
  reference: { entityId: "preparation-c30", versionId: "v1" },
};
const GRAPH_VERSION = { entityId: "risk-flow-graph", versionId: "v1" };
const RETRY_POLICY_REF = { entityId: "retry-policy", versionId: "v1" };
const SUB_GRAPH_VERSIONS = {
  identification: { entityId: "identification-graph", versionId: "v1" },
  assessment: { entityId: "assessment-graph", versionId: "v1" },
} as const;

const riskRecordRef = (name: string, version = "v1"): StandardizedRiskRecordRefV1 => ({
  kind: "standardized-risk-record",
  reference: { entityId: `risk-record-${name}`, versionId: version },
});

const ARTIFACT_POLICY: ArtifactStorePolicyV1 = {
  schemaVersion: "1",
  policyRef: { entityId: "artifact-policy", versionId: "v1" },
  maxArtifactBytes: 64 * 1024 * 1024,
  maxConcurrentWrites: 4,
  maxConcurrentReads: 4,
  stagingMaxBytes: 128 * 1024 * 1024,
  orphanGracePeriodMs: 30_000,
  registrationTimeoutMs: 1_000,
  maintenanceBatchSize: 250,
};

const authorizationFor = (
  action: ActionV1,
  scopes: readonly {
    readonly kind: "spatial-scope";
    readonly reference: { readonly entityId: string; readonly versionId: string };
  }[],
): AuthorizationContextV2 =>
  AuthorizationContextV2Schema.parse({
    schemaVersion: "2",
    authorizationContextRef: {
      kind: "authorization-context",
      reference: { entityId: `authorization:${action}`, versionId: "v1" },
    },
    actorId: ACTOR_ID,
    projectId: PROJECT_ID,
    grantedActions: [action],
    spatialScopeRefs: [...scopes],
    sourceAccessGrantRefs: [],
    authorizationPolicyRef: { entityId: "authorization-policy", versionId: "v1" },
    decidedAt: TIMESTAMP,
    invocation: { kind: "human" },
  });

/** 分支 → 动作（`BRANCH_REQUIRED_ACTIONS_V1` 的逆映射）：复验替身按请求分支回填动作。 */
const ACTIONS_BY_BRANCH: Readonly<Record<string, readonly ActionV1[]>> = {
  "workflow.start-run": ["start-assessment"],
  "workflow.resume-run": ["manage-assistant-task"],
  "workflow.cancel-run": ["manage-assistant-task"],
  "projection.query": ["read-project-business-facts"],
};

/** C05 复验替身（适配器侧）：只按签发身份放行，撤销后一律拒绝，并记录每次复验请求。 */
const createAccessStub = (authorization: AuthorizationContextV2) => {
  const calls: { readonly invocationId: string; readonly branch: ModuleBranchV1 }[] = [];
  let revoked = false;
  const port: Pick<LocalIdentityAccessV1, "verify"> = {
    verify: async (input) => {
      calls.push({ invocationId: input.invocationId, branch: input.branch });
      if (revoked) {
        throw new AccessServiceError({
          code: "AUTHORIZATION_DENIED",
          retryable: false,
          stage: "c30-runtime-test-verify",
          occurredAt: TIMESTAMP,
          diagnosticRef: {
            kind: "diagnostic-artifact",
            reference: { entityId: "access-diagnostic", versionId: "1" },
          },
          contextRefs: [],
          requiredActions: ["start-assessment"],
          authorizationPolicyRef: { entityId: "authorization-policy", versionId: "v1" },
        });
      }
      const actions = ACTIONS_BY_BRANCH[input.branch];
      if (actions === undefined) {
        throw new AccessServiceError({
          code: "AUTHORIZATION_DENIED",
          retryable: false,
          stage: "c30-runtime-test-branch",
          occurredAt: TIMESTAMP,
          diagnosticRef: {
            kind: "diagnostic-artifact",
            reference: { entityId: "access-diagnostic", versionId: "1" },
          },
          contextRefs: [],
          requiredActions: ["start-assessment"],
          authorizationPolicyRef: { entityId: "authorization-policy", versionId: "v1" },
        });
      }
      return {
        context: AuthorizationContextV2Schema.parse({
          ...authorization,
          grantedActions: [...actions],
          authorizationContextRef: input.authorizationContextRef,
        }),
      } as Awaited<ReturnType<LocalIdentityAccessV1["verify"]>>;
    },
  };
  return {
    port,
    calls,
    revoke: () => {
      revoked = true;
    },
  };
};

/** C05 复验替身（运行入口）：撤销或身份不符返回 `undefined`（运行入口按权限失败收口）。 */
const createRuntimeAuthorizationStub = () => {
  let revoked = false;
  const port = {
    verifyCurrent: async (input: { readonly authorization: AuthorizationContextV2 }) =>
      revoked ? undefined : input.authorization,
  };
  return {
    port,
    revoke: () => {
      revoked = true;
    },
    restore: () => {
      revoked = false;
    },
  };
};

/** C24 识别子图运行面替身：同一命令身份始终返回同一子运行，重复事件不产生第二个子运行。 */
const createIdentificationRuntimeStub = (options: {
  readonly acceptedRiskRecordRefs?: readonly StandardizedRiskRecordRefV1[];
  readonly reviewWaiting?: WaitingRefV1;
}) => {
  const commands: IdentificationGraphStartCommandV1[] = [];
  const resumes: IdentificationGraphResumeCommandV1[] = [];
  const runRefs = new Map<string, WorkflowRunRefV1>();
  const outcomes = new Map<string, IdentificationGraphRunOutcomeV1>();
  const startOutcomes: IdentificationGraphRunOutcomeV1[] = [];
  let acceptedRiskRecordRefs: readonly StandardizedRiskRecordRefV1[] =
    options.acceptedRiskRecordRefs ?? [];
  let reviewWaiting: WaitingRefV1 | undefined = options.reviewWaiting;
  let retryableFailure = false;
  /** 子运行状态正文：启动与恢复共用；恢复已离开等待，因此不再携带等待引用。 */
  const stateOf = (input: {
    readonly graphVersion: IdentificationGraphStartCommandV1["graphVersion"];
    readonly parentRiskFlowRunRef: IdentificationGraphStartCommandV1["parentRiskFlowRunRef"];
    readonly runRef: WorkflowRunRefV1;
    readonly threadId: string;
    readonly triggerReasonCode: string;
    readonly authorizationContextRef: AuthorizationContextV2["authorizationContextRef"];
    readonly preparationSnapshotRef: IdentificationGraphStartCommandV1["preparationSnapshotRef"];
    readonly status: "running" | "waiting" | "retryable-failure";
    readonly waiting?: WaitingRefV1;
  }): IdentificationGraphStateV1 =>
    IdentificationGraphStateV1Schema.parse({
      schemaVersion: "1",
      graphVersion: input.graphVersion,
      parentRiskFlowRunRef: input.parentRiskFlowRunRef,
      runRef: input.runRef,
      threadId: input.threadId,
      triggerType: "manual",
      triggerReasonCode: input.triggerReasonCode,
      authorizationContextRef: input.authorizationContextRef,
      preparationSnapshotRef: input.preparationSnapshotRef,
      status: input.status,
      ...(input.status === "retryable-failure"
        ? {
            lastErrorRef: {
              kind: "workflow-error",
              reference: { entityId: "synthetic-child-error", versionId: "v1" },
            },
          }
        : {}),
      stage: "I5",
      agentTaskRefs: [],
      acceptedRiskRecordRefs: [...acceptedRiskRecordRefs],
      approvalSubmissionRefs: [],
      rejectedGroupRefs: [],
      failedWorkItemRefs: [],
      ...(input.waiting === undefined ? {} : { waitingRef: input.waiting }),
    });
  const runtime: IdentificationGraphRuntimeV1 = {
    start: async (command) => {
      commands.push(command);
      const runRef =
        runRefs.get(command.commandId) ??
        ({
          kind: "workflow-run",
          reference: {
            entityId: `identification-run:${sha(command.parentRiskFlowRunRef.reference.entityId).slice(0, 16)}`,
            versionId: sha(command.commandId),
          },
        } satisfies WorkflowRunRefV1);
      runRefs.set(command.commandId, runRef);
      const outcome = {
        state: stateOf({
          graphVersion: command.graphVersion,
          parentRiskFlowRunRef: command.parentRiskFlowRunRef,
          runRef,
          threadId: `identification-run-thread:${sha(command.commandId).slice(0, 24)}`,
          triggerReasonCode: command.triggerReasonCode,
          authorizationContextRef: command.authorization.authorizationContextRef,
          preparationSnapshotRef: command.preparationSnapshotRef,
          status: retryableFailure
            ? "retryable-failure"
            : reviewWaiting === undefined
              ? "running"
              : "waiting",
          ...(reviewWaiting === undefined ? {} : { waiting: reviewWaiting }),
        }),
        runVersionId: sha(
          `identification-run-version:${command.commandId}:${sha256CanonicalJson(acceptedRiskRecordRefs)}`,
        ),
        disposition: "created",
      } satisfies IdentificationGraphRunOutcomeV1;
      outcomes.set(refKey(runRef), outcome);
      startOutcomes.push(outcome);
      return outcome;
    },
    resume: async (command) => {
      resumes.push(command);
      const started = outcomes.get(refKey(command.runRef));
      if (started === undefined) {
        throw new TypeError("identification stub resume has no matching started run");
      }
      const outcome = {
        state: stateOf({
          graphVersion: started.state.graphVersion,
          parentRiskFlowRunRef: started.state.parentRiskFlowRunRef,
          runRef: started.state.runRef,
          threadId: started.state.threadId,
          triggerReasonCode: started.state.triggerReasonCode,
          authorizationContextRef: command.authorization.authorizationContextRef,
          preparationSnapshotRef: started.state.preparationSnapshotRef,
          status: "running",
        }),
        runVersionId: sha(`identification-resume-version:${command.commandId}`),
        disposition: "resumed",
      } satisfies IdentificationGraphRunOutcomeV1;
      outcomes.set(refKey(outcome.state.runRef), outcome);
      return outcome;
    },
    cancel: async () => {
      throw new TypeError("identification stub cancel is outside this slice's evidence");
    },
  };
  return {
    runtime,
    commands,
    resumes,
    /** 每次 `start` 返回的完整结果（含父运行据以恢复的子运行版本）。 */
    startOutcomes,
    setAcceptedRiskRecordRefs: (refs: readonly StandardizedRiskRecordRefV1[]) => {
      acceptedRiskRecordRefs = refs;
    },
    setReviewWaiting: (waiting: WaitingRefV1 | undefined) => {
      reviewWaiting = waiting;
    },
    setRetryableFailure: (failure: boolean) => {
      retryableFailure = failure;
    },
  };
};

/**
 * 评估子运行运行面替身（`WorkflowGraphRuntimePortV1`）：像真实子图运行时那样把**自己的**
 * 运行状态正文写入 C04、把登记行写进 C30 表，因此父运行读取的是真实可回读的子运行事实；
 * 子运行是否继续由本替身的状态决定，父运行侧断言点始终是登记行/链边/启动命令。
 */
const createAssessmentRuntimeStub = (deps: {
  readonly transactionUnit: { execute: (...args: never[]) => Promise<unknown> };
  readonly registrationStore: WorkflowGraphRegistrationStoreV1;
  readonly bodies: WorkflowGraphBodyPortV1;
}) => {
  const commands: WorkflowGraphRunCommandV1[] = [];
  const runVersions = new Map<string, string>();
  let status: WorkflowRunStatusV1 = "waiting";
  let waitingRef: WaitingRefV1 | undefined;
  const record = async (
    command: WorkflowGraphRunCommandV1,
    status: WorkflowRunStatusV1,
    waitingRef?: WaitingRefV1,
    receipts: Partial<
      Pick<WorkflowGraphRunStateV1, "assessmentRecordRefs" | "warningRecordRefs" | "lastErrorRef">
    > = {},
  ): Promise<WorkflowGraphRunOutcomeV1> => {
    const runVersionId =
      runVersions.get(command.commandId) ??
      sha(`assessment-run-version:${command.commandId}:${status}`);
    runVersions.set(command.commandId, runVersionId);
    const state: WorkflowGraphRunStateV1 = WorkflowGraphRunStateV1Schema.parse({
      schemaVersion: "1",
      projectId: command.projectId,
      runId: command.runRef.reference.entityId,
      runVersionId,
      entryMode: command.entryMode,
      entryIdentity: command.entryIdentity,
      stage: "A0",
      status,
      parentRunRef: command.parentRunRef,
      assessmentRunRefs: [],
      acceptedRiskRecordRefs: [],
      assessmentRecordRefs: [],
      warningRecordRefs: [],
      responseRecommendationRefs: [],
      deviationRecordRefs: [],
      calibrationSuggestionRefs: [],
      recordedAt: TIMESTAMP,
      ...receipts,
      ...(waitingRef === undefined ? {} : { lastWaitingRef: waitingRef }),
    });
    const artifactRef = await deps.bodies.putBody({
      projectId: command.projectId,
      actorId: command.actorId,
      commandId: `${command.commandId}:body`,
      issuedAt: command.issuedAt,
      artifactId: `assessment-run-state:${command.runRef.reference.entityId}:${runVersionId}`,
      body: { bodyKind: "run-state", runState: state },
      invocationId: command.commandId,
      authorization: command.authorization,
    });
    const auditEntryId = `${command.commandId}:audit`;
    await deps.transactionUnit.execute(
      {
        projectId: command.projectId,
        commandKind: "assessment-graph.start-run",
        commandId: command.commandId,
        idempotencyKey: command.idempotencyKey,
        payload: { runId: command.runRef.reference.entityId, runVersionId },
        actorRef: command.actorId,
        authorizationContextRef: command.authorization.authorizationContextRef,
        issuedAt: command.issuedAt,
        runId: command.runRef.reference.entityId,
        threadId: command.threadId,
      } as never,
      (async (context: unknown) => {
        await deps.registrationStore.registerRow(
          {
            row: {
              schemaVersion: "1",
              projectId: command.projectId,
              resultKind: "run-state",
              resultId: artifactRef.reference.entityId,
              resultVersionId: runVersionId,
              runId: command.runRef.reference.entityId,
              runVersionId,
              parentRunId: command.parentRunRef?.reference.entityId,
              threadId: command.threadId,
              entryMode: command.entryMode,
              commandId: command.commandId,
              idempotencyKey: command.idempotencyKey,
              requestDigest: sha(`assessment-run-state:${command.commandId}:${runVersionId}`),
              actorRef: command.actorId,
              authorizationContextRef: command.authorization.authorizationContextRef,
              authorizationScopeDigest: authorizationScopeDigest(command.authorization),
              validAt: command.validAt,
              recordedAt: TIMESTAMP,
              persistedAt: clock.now().toISOString(),
              auditEntryId,
              artifactRef,
              stage: "A0",
              frozenRefs: [...command.frozenRefs],
            } satisfies WorkflowGraphResultRowV1,
            occurredAt: TIMESTAMP,
          },
          context,
        );
        return {
          resultRef: artifactRef as ContractReferenceV1,
          audit: {
            auditEntryId,
            projectId: command.projectId,
            action: "assessment-graph.start-run",
            targetRef: artifactRef as ContractReferenceV1,
            actorRef: command.actorId,
            authorizationContextRef: command.authorization.authorizationContextRef,
            occurredAt: TIMESTAMP,
            recordedAt: TIMESTAMP,
            version: artifactRef.reference,
            commandId: command.commandId,
            idempotencyKey: command.idempotencyKey,
            runId: command.runRef.reference.entityId,
            threadId: command.threadId,
          },
          events: [],
        };
      }) as never,
    );
    return {
      runRef: command.runRef,
      runVersionId,
      status: state.status,
      stage: state.stage,
      assessmentRunRefs: [],
      ...(state.lastWaitingRef === undefined ? {} : { lastWaitingRef: state.lastWaitingRef }),
    };
  };
  return {
    commands,
    record,
    setStatus: (nextStatus: WorkflowRunStatusV1, nextWaiting?: WaitingRefV1) => {
      status = nextStatus;
      waitingRef = nextWaiting;
    },
    runtime: {
      start: (command: WorkflowGraphRunCommandV1) => {
        commands.push(command);
        return record(command, status, waitingRef);
      },
      resume: async () => {
        throw new TypeError("assessment stub resume is outside this slice's evidence");
      },
      cancel: async () => {
        throw new TypeError("assessment stub cancel is outside this slice's evidence");
      },
    } satisfies WorkflowGraphRuntimePortV1,
  };
};

/** C41 人工采纳证明替身（design D2/D3）：记录每次核对请求，可切换为成功采纳或各类错配/失败。 */
type HumanDecisionProofModeV1 =
  "adopted" | "failed" | "wrong-run" | "wrong-recommendation" | "wrong-scope";

interface HumanDecisionProofStubV1 {
  readonly port: HumanDecisionProofPortV1;
  readonly queries: HumanDecisionProofQueryV1[];
  setMode(mode: HumanDecisionProofModeV1): void;
}

const createHumanDecisionProofStub = (input: {
  readonly spatialScopeRef: typeof SPACE_A | typeof SPACE_B;
}): HumanDecisionProofStubV1 => {
  const queries: HumanDecisionProofQueryV1[] = [];
  let mode: HumanDecisionProofModeV1 = "adopted";
  const port: HumanDecisionProofPortV1 = {
    verifyHumanDecisionCommitted: async (query) => {
      queries.push(query);
      if (mode === "failed") {
        return {
          kind: "failed",
          error: ModuleErrorV1Schema.parse({
            code: "TERMINAL_FAILURE",
            category: "technical",
            retryable: false,
            stageCode: "c30-runtime-test-proof",
            occurredAt: TIMESTAMP,
            causalRunId: query.projectId,
            diagnosticRef: {
              kind: "diagnostic-artifact",
              reference: { entityId: "human-decision-proof", versionId: "1" },
            },
          }),
        };
      }
      return {
        kind: "succeeded",
        result: {
          kind: "adopted",
          projectId: query.projectId,
          routeDecisionRef: query.payload.routeDecisionRef,
          workflowRunRef:
            mode === "wrong-run"
              ? {
                  kind: "workflow-run",
                  reference: { entityId: "risk-flow-run:other", versionId: sha("other-run") },
                }
              : query.payload.workflowRunRef,
          responseRecommendationRef:
            mode === "wrong-recommendation"
              ? {
                  kind: "response-recommendation",
                  reference: { entityId: "response-recommendation:other", versionId: "v1" },
                }
              : query.payload.responseRecommendationRef,
          spatialScopeRef: mode === "wrong-scope" ? SPACE_B : input.spatialScopeRef,
          decidedBy: ACTOR_ID,
          decidedAt: TIMESTAMP,
          auditTrailRef: {
            kind: "audit-trail",
            reference: { entityId: "human-decision-proof:audit", versionId: "v1" },
          },
        },
      };
    },
  };
  return {
    port,
    queries,
    setMode: (nextMode) => {
      mode = nextMode;
    },
  };
};

interface RiskFlowHarnessV1 {
  readonly postgres: PostgresTestFixture;
  readonly runtime: PostgresRuntime;
  readonly transactionUnit: ReturnType<typeof createPostgresTransactionUnit>;
  readonly artifactStore: Awaited<ReturnType<typeof createArtifactStore>>;
  readonly adapter: PostgresWorkflowAdapterV1;
  readonly access: ReturnType<typeof createAccessStub>;
  readonly runtimeAuthorization: ReturnType<typeof createRuntimeAuthorizationStub>;
  readonly identification: ReturnType<typeof createIdentificationRuntimeStub>;
  readonly assessment: ReturnType<typeof createAssessmentRuntimeStub>;
  readonly humanDecisionProof: HumanDecisionProofStubV1;
  readonly pairingSpaces: Map<string, typeof SPACE_A | typeof SPACE_B>;
  readonly ports: RiskFlowGraphPortsV1;
  readonly graph: RiskFlowGraphRunnerV1;
  readonly riskFlowRuntime: RiskFlowGraphRuntimeV1;
  readonly rootDirectory: string;
  close(): Promise<void>;
}

const startHarness = async (
  postgres: PostgresTestFixture,
  options: {
    readonly checkpointStageResultsUsable?: boolean;
    /** C05 复验签发身份的空间范围：必须与用例命令的授权范围一致，否则登记行摘要无法复验。 */
    readonly authorizationScopes?: readonly (typeof SPACE_A | typeof SPACE_B)[];
  } = {},
): Promise<RiskFlowHarnessV1> => {
  const runtime = createPostgresRuntime(postgres.app, "riskflow_app");
  const transactionUnit = createPostgresTransactionUnit(postgres.app);
  const rootDirectory = await mkdtemp(join(tmpdir(), "riskflow-c30-risk-flow-"));
  const authorization = authorizationFor(
    "start-assessment",
    options.authorizationScopes ?? [SPACE_A, SPACE_B],
  );
  const access = createAccessStub(authorization);
  const runtimeAuthorization = createRuntimeAuthorizationStub();
  try {
    const artifactStore = await createArtifactStore({
      ...postgres.app,
      rootDirectory,
      policy: ARTIFACT_POLICY,
    });
    const adapter = createPostgresWorkflowAdapter({
      db: runtime.db,
      transactionUnit,
      artifactStore,
      authorization: access.port,
      now: () => clock.now(),
    });
    // 故障注入：阶段提交后的进度保存失败，
    // 业务事实已提交而持久检查点停留在上一阶段（design D-08 的“业务领先”情形）。
    const startupAuthorizationContexts = new Map<string, string>();
    const checkpointer: PostgresCheckpointer = await setupPostgresCheckpointer({
      ...postgres.checkpointer,
      validateState: ({ state }) => {
        if (RiskFlowGraphStateV1Schema.safeParse(state).success) {
          const runKey = refKey(state.runRef);
          const authorizationKey = refKey(state.authorizationContextRef);
          if (!startupAuthorizationContexts.has(runKey)) {
            startupAuthorizationContexts.set(runKey, authorizationKey);
          }
          if (
            state.graphVersion.entityId !== GRAPH_VERSION.entityId ||
            state.graphVersion.versionId !== GRAPH_VERSION.versionId ||
            startupAuthorizationContexts.get(runKey) !== authorizationKey
          )
            return false;
        }
        return (
          options.checkpointStageResultsUsable !== false || state.lastStageResultRef === undefined
        );
      },
    });
    const identification = createIdentificationRuntimeStub({});
    const pairingSpaces = new Map<string, typeof SPACE_A | typeof SPACE_B>();
    const riskSpatialPairing: RiskSpatialPairingResolverV1 = {
      resolve: async (input) => pairingSpaces.get(refKey(input.riskRecordRef)),
    };
    const ports: RiskFlowGraphPortsV1 = {
      transactionUnit,
      unitRunReader: {
        readLatest: (input) => readLatestUnitRun(runtime.db, input),
        lockAndReadLatest: async (context, input) => {
          await lockUnitRunInTransaction(context, input);
          return await readLatestUnitRunInTransaction(context, input);
        },
        register: (context, input) => registerUnitIdentificationRunInTransaction(context, input),
      },
      registrationStore: adapter.registrationStore,
      bodies: adapter.bodies,
      identificationRuntime: identification.runtime,
      assessmentRuntime: {} as WorkflowGraphRuntimePortV1,
      riskSpatialPairing,
      retryPolicy: { read: async () => ({ maxAttempts: 2, backoffMs: 1_000 }) },
      subGraphVersions: SUB_GRAPH_VERSIONS,
      retryPolicyRef: RETRY_POLICY_REF,
      now: () => clock.now(),
    };
    const assessment = createAssessmentRuntimeStub({
      transactionUnit: transactionUnit as unknown as {
        execute: (...args: never[]) => Promise<unknown>;
      },
      registrationStore: adapter.registrationStore,
      bodies: adapter.bodies,
    });
    const wiredPorts: RiskFlowGraphPortsV1 = { ...ports, assessmentRuntime: assessment.runtime };
    const graph = createRiskFlowGraph({ ports: wiredPorts, checkpointer });
    const humanDecisionProof = createHumanDecisionProofStub({ spatialScopeRef: SPACE_A });
    const riskFlowRuntime = createRiskFlowGraphRuntime({
      ports: wiredPorts,
      graph,
      authorization: runtimeAuthorization.port,
      humanDecisionProof: humanDecisionProof.port,
      now: () => clock.now(),
    });
    return {
      postgres,
      runtime,
      transactionUnit,
      artifactStore,
      adapter,
      access,
      runtimeAuthorization,
      identification,
      assessment,
      humanDecisionProof,
      pairingSpaces,
      ports: wiredPorts,
      graph,
      riskFlowRuntime,
      rootDirectory,
      async close() {
        await checkpointer.end().catch(() => undefined);
        await artifactStore.close().catch(() => undefined);
        await transactionUnit.close().catch(() => undefined);
        await runtime.close().catch(() => undefined);
        await rm(rootDirectory, { recursive: true, force: true }).catch(() => undefined);
      },
    };
  } catch (error) {
    await transactionUnit.close().catch(() => undefined);
    await runtime.close().catch(() => undefined);
    await rm(rootDirectory, { recursive: true, force: true }).catch(() => undefined);
    throw error;
  }
};

/** 最新运行状态回读（真实适配器，按当前授权复验）：断言只针对可观察业务状态。 */
const readLatestState = async (
  harness: RiskFlowHarnessV1,
  runRef: WorkflowRunRefV1,
  action: ActionV1,
): Promise<WorkflowGraphRunStateV1 | undefined> =>
  (
    await harness.adapter.registrationStore.readLatestRunState({
      projectId: PROJECT_ID,
      runId: runRef.reference.entityId,
      actorId: ACTOR_ID,
      requestedAt: TIMESTAMP,
      invocationId: "risk-flow-cursor-read",
      authorization: authorizationFor(action, [SPACE_A, SPACE_B]),
    })
  )?.state;

/** 入口命令：一次性冻结引用与逐空间配对由调用方给出（生产由公共载荷门禁产出）。 */
const startCommandFor = (input: {
  readonly runKey: string;
  readonly entryMode?: WorkflowEntryModeV1;
  readonly frozenRefs: readonly ContractReferenceV1[];
  readonly pairing: readonly RiskFlowAssessmentPairingV1[];
  readonly action?: ActionV1;
  readonly primaryRiskRef?: ContractReferenceV1;
}): RiskFlowStartCommandV1 => {
  const entryMode: WorkflowEntryModeV1 = input.entryMode ?? "identify-and-assess";
  const entryIdentity = {
    entityId: `workflow-entry:${PROJECT_ID}:${entryMode}`,
    versionId: sha(`entry:${input.runKey}:${entryMode}`),
  };
  return {
    projectId: PROJECT_ID,
    actorId: ACTOR_ID,
    authorization: authorizationFor(input.action ?? "start-assessment", [SPACE_A, SPACE_B]),
    commandId: `c30-start:${input.runKey}`,
    idempotencyKey: `c30-start:${input.runKey}`,
    issuedAt: TIMESTAMP,
    validAt: TIMESTAMP,
    graphVersion: GRAPH_VERSION,
    retryPolicyRef: RETRY_POLICY_REF,
    entryMode,
    entryIdentity,
    frozenRefs: [...input.frozenRefs],
    pairing: [...input.pairing],
    runRef: {
      kind: "workflow-run",
      reference: {
        entityId: `risk-flow-run:${PROJECT_ID}:${input.runKey}`,
        versionId: sha(`run:${input.runKey}`),
      },
    },
    threadId: `risk-flow-run-thread:${input.runKey}`,
    ...(input.primaryRiskRef === undefined ? {} : { primaryRiskRef: input.primaryRiskRef }),
  };
};

const pairingOf = (input: {
  readonly space: typeof SPACE_A | typeof SPACE_B;
  readonly applicability: typeof APPLICABILITY_A | typeof APPLICABILITY_B;
  readonly monitoring: typeof MONITORING_A | typeof MONITORING_B;
}): RiskFlowAssessmentPairingV1 => ({
  spatialScopeRef: input.space,
  applicabilityMetadataSnapshotRef: input.applicability,
  monitoringSnapshotRefs: [input.monitoring],
});

const IDENTIFY_FROZEN_REFS: readonly ContractReferenceV1[] = [
  PROJECT_REVISION_REF,
  SPACE_A,
  SPACE_B,
  SOURCE_VERSION_REF,
  APPLICABILITY_A,
  APPLICABILITY_B,
  MONITORING_A,
  MONITORING_B,
];

it.each([true, false])("逐空间评估子运行只保留显式配对的现场工件：%s", (supplied) => {
  const site = {
    kind: "content-artifact" as const,
    reference: { entityId: "site", versionId: "v1" },
  };
  const frozen = pairingFrozenRefsV1({
    frozenRefs: [
      ...IDENTIFY_FROZEN_REFS,
      site,
      { ...site, reference: { ...site.reference, entityId: "other-site" } },
    ],
    pairing: {
      ...pairingOf({ space: SPACE_A, applicability: APPLICABILITY_A, monitoring: MONITORING_A }),
      ...(supplied ? { siteContextArtifactRef: site } : {}),
    },
  });
  expect(frozen.filter((ref) => ref.kind === "content-artifact")).toEqual(supplied ? [site] : []);
});

it("工程规则编制入口不进入评估子运行", () => {
  expect(() => assessmentEntryModeFor("project-rule-compilation")).toThrow(
    "ASSESSMENT_ENTRY_MODE_UNSUPPORTED",
  );
});

/** 评估子运行等待引用（替身用它表示子运行停在人工确认等待）。 */
const USER_CONFIRMATION_WAITING: WaitingRefV1 = {
  kind: "user-confirmation",
  userConfirmationRef: {
    kind: "user-confirmation",
    reference: { entityId: "user-confirmation-c30", versionId: "v1" },
  },
};

describe("C30 父运行图运行时（真实 PostgreSQL + 真实 LangGraph + 真实事务）", () => {
  let postgres: PostgresTestFixture;
  let harness: RiskFlowHarnessV1;

  beforeAll(async () => {
    postgres = await startPostgresFixture();
    await runPostgresMigrations({
      connection: postgres.migrator,
      migrationRoot: postgres.productionMigrationRoot,
      additionalMigrationRoots: [postgres.fixtureMigrationRoot],
    });
    harness = await startHarness(postgres);
  }, 300_000);

  afterAll(async () => {
    await harness?.close().catch(() => undefined);
    await postgres?.close().catch(() => undefined);
  }, 120_000);

  const rowsOf = (runRef: WorkflowRunRefV1): Promise<readonly WorkflowGraphResultRowV1[]> =>
    harness.adapter.registrationStore.listRunRows({
      projectId: PROJECT_ID,
      runId: runRef.reference.entityId,
    });
  const linksOf = (runRef: WorkflowRunRefV1) =>
    harness.adapter.registrationStore.listRunLinks({
      projectId: PROJECT_ID,
      runId: runRef.reference.entityId,
    });
  /** C30 业务事实的审计条目数（工件读访问审计不属于业务补写，不计入）。 */
  const auditCount = async (action?: string): Promise<number> => {
    const result = await postgres.adminPool.query<{ count: string }>(
      action === undefined
        ? "SELECT count(*)::text AS count FROM audit.entries WHERE project_id = $1 AND action LIKE 'risk-flow-%'"
        : "SELECT count(*)::text AS count FROM audit.entries WHERE project_id = $1 AND action = $2",
      action === undefined ? [PROJECT_ID] : [PROJECT_ID, action],
    );
    return Number(result.rows[0]?.count ?? "0");
  };
  const latestStateOf = async (runRef: WorkflowRunRefV1) => {
    const rows = await rowsOf(runRef);
    const runStates = rows.filter((row) => row.resultKind === "run-state");
    const runState = runStates.at(-1);
    if (runState === undefined) return undefined;
    return await readLatestState(harness, runRef, "start-assessment");
  };
  const runStateIds = (rows: readonly WorkflowGraphResultRowV1[]): readonly string[] =>
    rows
      .filter((row) => row.resultKind === "run-state")
      .map((row) => `${row.resultId}/${row.resultVersionId}`);

  it("公开编制入口分发独立工作流并复用原命令绑定，异载荷及撤权不进入编制", async () => {
    const startRun = vi.fn<WorkflowPortV1["startRun"]>(async () => ({
      kind: "succeeded",
      result: { workflowRunRef: runRef, disposition: "created" },
    }));
    const runtime = createRiskFlowGraphRuntime({
      ports: harness.ports,
      graph: harness.graph,
      authorization: harness.runtimeAuthorization.port,
      humanDecisionProof: harness.humanDecisionProof.port,
      projectRuleCompilation: { startRun, resumeRun: vi.fn(), cancelRun: vi.fn() },
      now: () => clock.now(),
    });
    const command: StartWorkflowRunCommandV1 = {
      kind: "start-run",
      projectId: PROJECT_ID,
      actorId: ACTOR_ID,
      commandId: "compilation-dispatch",
      idempotencyKey: "compilation-dispatch",
      issuedAt: TIMESTAMP,
      authorization: authorizationFor("start-assessment", [SPACE_A, SPACE_B]),
      payload: {
        entryMode: "project-rule-compilation",
        graphVersion: GRAPH_VERSION,
        retryPolicyRef: RETRY_POLICY_REF,
        projectRevisionRef: PROJECT_REVISION_REF,
        compilationSessionRef: {
          kind: "rule-compilation-session",
          reference: { entityId: "synthetic-session", versionId: "1" },
        },
        expectedRevision: 1,
        inputManifestRef: {
          kind: "content-artifact",
          reference: {
            entityId: "synthetic-manifest",
            versionId: `sha256:${sha("synthetic-manifest")}`,
          },
        },
        feedbackRefs: [],
        userRequest: "合成编制分发验收",
      },
    };
    if (command.payload.entryMode !== "project-rule-compilation")
      throw new Error("compilation expected");
    const runRef = workflowRunIdentityFor({
      projectId: PROJECT_ID,
      entryMode: command.payload.entryMode,
      graphVersion: GRAPH_VERSION,
      entryIdentity: workflowEntryIdentityFor({
        projectId: PROJECT_ID,
        entryMode: command.payload.entryMode,
        executionBatchId: command.commandId,
        frozenRefs: [
          command.payload.compilationSessionRef,
          command.payload.projectRevisionRef,
          command.payload.inputManifestRef,
        ],
      }),
    }).runRef;
    expect(await runtime.workflowPort.startRun(command)).toMatchObject({
      kind: "succeeded",
      result: { workflowRunRef: runRef },
    });
    expect(startRun).toHaveBeenCalledWith(command);
    expect(
      await runtime.workflowPort.startRun({
        ...command,
        payload: { ...command.payload, userRequest: "不同输入" },
      } as StartWorkflowRunCommandV1),
    ).toMatchObject({ kind: "failed" });
    expect(startRun).toHaveBeenCalledTimes(1);
    harness.runtimeAuthorization.revoke();
    try {
      expect(await runtime.workflowPort.startRun(command)).toMatchObject({
        kind: "failed",
        error: { code: "AUTHORIZATION_DENIED" },
      });
      expect(startRun).toHaveBeenCalledTimes(1);
    } finally {
      harness.runtimeAuthorization.restore();
    }
  });

  /** `identify-and-assess` 入口先等在识别阶段，`inputs-ready` 事件到达后才推进识别与评估。 */
  const applyPreparation = (runRef: WorkflowRunRefV1) =>
    harness.riskFlowRuntime.applyIdentificationPreparation({
      projectId: PROJECT_ID,
      actorId: ACTOR_ID,
      authorization: authorizationFor("manage-assistant-task", [SPACE_A, SPACE_B]),
      commandId: `c30-inputs-ready:${runRef.reference.entityId}`,
      // 该上下文按恢复分支签发：事件推进恢复必须带上同一个分支，子运行才复验得通。
      authorizationBranch: "workflow.resume-run",
      idempotencyKey: `c30-inputs-ready:${runRef.reference.entityId}`,
      issuedAt: TIMESTAMP,
      runRef,
      identificationPreparationSnapshotRef: PREPARATION_REF,
    });
  const startAndApplyPreparation = async (run: RiskFlowStartCommandV1) => {
    const started = await harness.riskFlowRuntime.start(run);
    expect(started.status).toBe("waiting");
    expect(started.lastWaitingRef?.kind).toBe("knowledge-preparation");
    return await applyPreparation(run.runRef);
  };

  it.each(["none", "terminal", "recovered"] as const)(
    "IP-03 十条风险按原空间定向续办并保留回执，单项失败状态=%s",
    async (failure) => {
      const mixed = failure !== "none";
      const risks = Array.from({ length: 10 }, (_, i) => riskRecordRef(`batch-${failure}-${i}`));
      const blocked = risks[9]!;
      const run = startCommandFor({
        runKey: `batch-${failure}`,
        frozenRefs: IDENTIFY_FROZEN_REFS,
        pairing: [
          pairingOf({ space: SPACE_A, applicability: APPLICABILITY_A, monitoring: MONITORING_A }),
          pairingOf({ space: SPACE_B, applicability: APPLICABILITY_B, monitoring: MONITORING_B }),
        ],
      });
      for (const risk of risks)
        harness.pairingSpaces.set(refKey(risk), risk === blocked ? SPACE_B : SPACE_A);
      harness.identification.setAcceptedRiskRecordRefs(risks);
      harness.identification.setReviewWaiting(undefined);
      const riskOf = (command: WorkflowGraphRunCommandV1) => {
        const risk = command.acceptedRiskRecordRef;
        if (risk?.kind !== "standardized-risk-record")
          throw new TypeError("expected accepted risk");
        return risk;
      };
      const receipts = (risk: StandardizedRiskRecordRefV1) => ({
        assessmentRecordRefs: [
          { kind: "risk-assessment-record" as const, reference: risk.reference },
        ],
        warningRecordRefs: [{ kind: "warning-record" as const, reference: risk.reference }],
      });
      const localError = {
        kind: "workflow-error" as const,
        reference: { entityId: "failed-risk", versionId: "1" },
      };
      const starts = vi
        .spyOn(harness.assessment.runtime, "start")
        .mockImplementation(async (command) => {
          const risk = riskOf(command);
          if (mixed && refKey(risk) === refKey(risks[1]!)) {
            return harness.assessment.record(
              command,
              failure === "terminal" ? "terminal-failure" : "retryable-failure",
              undefined,
              {
                ...receipts(risk),
                lastErrorRef: localError,
              },
            );
          }
          if (refKey(risk) === refKey(blocked) || (mixed && refKey(risk) === refKey(risks[0]!))) {
            return harness.assessment.record(command, "waiting", {
              kind: "business-preparation",
              stage: "A2",
              preparationRef: command.runRef,
              missingKinds: ["scoring-configuration"],
            });
          }
          return harness.assessment.record(command, "completed", undefined, receipts(risk));
        });
      let waitForResponse = mixed;
      const resumes = vi
        .spyOn(harness.ports.assessmentRuntime, "resume")
        .mockImplementation(async (command) => {
          const result = receipts(riskOf(command));
          if (waitForResponse) {
            waitForResponse = false;
            return harness.assessment.record(
              command,
              "waiting",
              {
                kind: "business-preparation",
                stage: "A4",
                preparationRef: command.runRef,
                missingKinds: ["response-configuration"],
              },
              result,
            );
          }
          return harness.assessment.record(command, "completed", undefined, result);
        });
      try {
        const parent = await startAndApplyPreparation(run);
        expect(parent.status).toBe("waiting");
        expect(starts).toHaveBeenCalledTimes(10);
        const before = (await latestStateOf(run.runRef))!;
        const alreadyScored = risks.slice(mixed ? 1 : 0, 9);
        expect(before.assessmentRecordRefs).toEqual(
          alreadyScored.flatMap((risk) => receipts(risk).assessmentRecordRefs),
        );
        expect(before.warningRecordRefs).toEqual(
          alreadyScored.flatMap((risk) => receipts(risk).warningRecordRefs),
        );
        if (mixed) expect(before.lastErrorRef).toEqual(localError);
        const readDetail = async () => {
          const result = await harness.adapter.runRead.readAssessmentRun({
            projectId: PROJECT_ID,
            actorId: ACTOR_ID,
            requestedAt: TIMESTAMP,
            authorization: authorizationFor("read-project-business-facts", [SPACE_A, SPACE_B]),
            workflowRunRef: run.runRef,
          });
          if (result.kind !== "succeeded") throw new Error(result.error.code);
          return result.projection;
        };
        if (mixed) expect((await readDetail()).error).toEqual(localError);
        if (failure === "recovered") {
          const [child] = starts.mock.calls.find(
            ([command]) => refKey(riskOf(command)) === refKey(risks[1]!),
          )!;
          await harness.assessment.record(
            { ...child, commandId: "recover-batch-child", idempotencyKey: "recover-batch-child" },
            "completed",
            undefined,
            receipts(risks[1]!),
          );
        }
        let parentVersion = parent.runVersionId;
        const targets = mixed ? [blocked, blocked, risks[0]!] : [blocked];
        for (const [index, risk] of targets.entries()) {
          const start = starts.mock.calls
            .map(([command]) => command)
            .find((command) => refKey(command.acceptedRiskRecordRef!) === refKey(risk))!;
          const previous = (await latestStateOf(start.runRef))!;
          const resumeCause = {
            kind: "business-preparation-ready" as const,
            preparationRef: start.runRef,
            supplementPreparationRef: {
              kind: "assessment-preparation-snapshot" as const,
              reference: { entityId: `supplement-${index}`, versionId: "1" },
            },
          };
          const outcome = await harness.riskFlowRuntime.workflowPort.resumeRun(
            publicResumeCommandFor({
              runRef: run.runRef,
              stateVersion: parentVersion,
              key: `batch-${failure}-${index}`,
              resumeCause,
            }),
          );
          expect(outcome.kind).toBe(
            index < targets.length - 1
              ? "waiting"
              : failure === "terminal"
                ? "failed"
                : "succeeded",
          );
          if (outcome.kind === "waiting") parentVersion = outcome.waitStateVersion!;
          if (mixed && index === 0) {
            const partial = await latestStateOf(run.runRef);
            expect(partial?.lastErrorRef).toEqual(failure === "terminal" ? localError : undefined);
            expect(partial?.assessmentRecordRefs).toContainEqual(
              receipts(risk).assessmentRecordRefs[0],
            );
            expect((await latestStateOf(start.runRef))?.lastWaitingRef).toMatchObject({
              stage: "A4",
            });
          }
          expect(resumes.mock.lastCall?.[0]).toMatchObject({
            runRef: start.runRef,
            resumeCause,
            expectedRunVersionId: previous.runVersionId,
            entryIdentity: start.entryIdentity,
            frozenRefs: start.frozenRefs,
            spatialScopeRef: start.spatialScopeRef,
          });
        }
        expect(resumes).toHaveBeenCalledTimes(targets.length);
        expect(starts).toHaveBeenCalledTimes(10);
        const final = (await latestStateOf(run.runRef))!;
        expect(final.status).toBe(failure === "terminal" ? "terminal-failure" : "completed");
        expect((await readDetail()).error).toEqual(failure === "terminal" ? localError : undefined);
        expect(final.assessmentRecordRefs).toEqual(
          risks.flatMap((risk) => receipts(risk).assessmentRecordRefs),
        );
        expect(final.warningRecordRefs).toEqual(
          risks.flatMap((risk) => receipts(risk).warningRecordRefs),
        );
      } finally {
        resumes.mockRestore();
        starts.mockRestore();
        harness.identification.setAcceptedRiskRecordRefs([]);
      }
    },
    120_000,
  );

  it.each([
    ["AUTHORIZATION_DENIED", false, "terminal-failure"],
    ["TRANSACTION_FAILED", true, "retryable-failure"],
  ] as const)(
    "IP-03 父图共享错误 %s 优先于子项等待",
    async (code, retryable, expectedStatus) => {
      const risks = [riskRecordRef(`waiting-${code}`), riskRecordRef(`sibling-${code}`)];
      for (const risk of risks) harness.pairingSpaces.set(refKey(risk), SPACE_A);
      harness.identification.setAcceptedRiskRecordRefs(risks);
      harness.identification.setReviewWaiting(undefined);
      harness.assessment.setStatus("waiting", USER_CONFIRMATION_WAITING);
      const run = startCommandFor({
        runKey: `shared-${code}`,
        frozenRefs: IDENTIFY_FROZEN_REFS,
        pairing: [
          pairingOf({ space: SPACE_A, applicability: APPLICABILITY_A, monitoring: MONITORING_A }),
        ],
      });
      const store = harness.ports.registrationStore;
      const read = store.readLatestRunState.bind(store);
      const reads = vi.spyOn(store, "readLatestRunState").mockImplementation(async (input) => {
        const child = harness.assessment.commands.find(
          (command) =>
            command.parentRunRef?.reference.entityId === run.runRef.reference.entityId &&
            command.acceptedRiskRecordRef?.kind === "standardized-risk-record" &&
            command.acceptedRiskRecordRef.reference.entityId === risks[1]!.reference.entityId,
        );
        if (child && input.runId === child.runRef.reference.entityId) throw { code, retryable };
        return read(input);
      });
      try {
        const outcome = await startAndApplyPreparation(run);
        expect(outcome.status).toBe(expectedStatus);
        expect(outcome.lastWaitingRef).toBeUndefined();
        expect(outcome.errorRef).toBeDefined();
        expect(
          (await rowsOf(run.runRef)).some(
            (row) =>
              row.resultKind === "workflow-error" &&
              row.workflowErrorRef?.reference.versionId === outcome.errorRef?.reference.versionId,
          ),
        ).toBe(true);
      } finally {
        reads.mockRestore();
        harness.identification.setAcceptedRiskRecordRefs([]);
      }
    },
    120_000,
  );

  it("配置准备完成只恢复绑定该准备的评估子运行", async () => {
    const waiting: WaitingRefV1 = {
      kind: "business-preparation",
      stage: "A1",
      preparationRef: {
        kind: "assessment-preparation-snapshot",
        reference: { entityId: "prepared-response", versionId: "1" },
      },
      missingKinds: ["scoring-configuration"],
    };
    harness.assessment.commands.length = 0;
    harness.assessment.setStatus("waiting", waiting);
    const run = startCommandFor({
      runKey: "business-preparation",
      entryMode: "assess",
      frozenRefs: IDENTIFY_FROZEN_REFS,
      pairing: [
        pairingOf({ space: SPACE_A, applicability: APPLICABILITY_A, monitoring: MONITORING_A }),
      ],
    });
    const started = await harness.riskFlowRuntime.start(run);
    expect(started.status).toBe("waiting");
    const child = harness.assessment.commands[0]!;
    const original = harness.assessment.runtime.resume;
    const resumed = vi.fn(async (command) => ({
      runRef: command.runRef,
      runVersionId: command.expectedRunVersionId,
      status: "waiting" as const,
      stage: "A1" as const,
      assessmentRunRefs: [],
      lastWaitingRef: waiting,
    }));
    harness.assessment.runtime.resume = resumed;
    try {
      const result = await harness.riskFlowRuntime.resume({
        projectId: run.projectId,
        actorId: run.actorId,
        authorization: authorizationFor("manage-assistant-task", [SPACE_A, SPACE_B]),
        commandId: "business-preparation-resume",
        idempotencyKey: "business-preparation-resume",
        issuedAt: TIMESTAMP,
        validAt: TIMESTAMP,
        runRef: run.runRef,
        expectedRunVersionId: started.runVersionId,
        resumeCause: { kind: "business-preparation-ready", preparationRef: waiting.preparationRef },
      });
      expect(result.status).toBe("waiting");
      expect(resumed).toHaveBeenCalledOnce();
      expect(resumed.mock.calls[0]?.[0]).toMatchObject({
        runRef: child.runRef,
        resumeCause: { preparationRef: waiting.preparationRef },
      });
    } finally {
      harness.assessment.runtime.resume = original;
      harness.assessment.setStatus("waiting", USER_CONFIRMATION_WAITING);
      harness.assessment.commands.length = 0;
    }
  });

  it.each(["matched", "reassess", "wrong-task", "wrong-version"] as const)(
    "D131 公开完成通知恢复原评估等待：%s",
    async (match) => {
      const matched = match === "matched" || match === "reassess";
      const fixture = completedAgentTaskResultFixture();
      const agentTaskRef = AgentTaskRefV1Schema.parse({
        ...fixture.agentTaskRef,
        taskType: "response-recommendation",
      });
      const result = AgentTaskResultRefV1Schema.parse({
        kind: "agent-task-result",
        reference: fixture.result.reference,
        status: "completed",
        agentTaskRef,
        candidateRef: {
          kind: "recommendation-candidate",
          reference: { entityId: "candidate-d131", versionId: "1" },
        },
      });
      const waiting: WaitingRefV1 = { kind: "agent-task", agentTaskRef };
      harness.assessment.commands.length = 0;
      harness.assessment.setStatus("waiting", waiting);
      const run = startCommandFor({
        runKey: `agent-assessment-${match}`,
        entryMode: match === "reassess" ? "reassess" : "assess",
        frozenRefs: IDENTIFY_FROZEN_REFS,
        pairing: [
          pairingOf({ space: SPACE_A, applicability: APPLICABILITY_A, monitoring: MONITORING_A }),
        ],
      });
      const started = await harness.riskFlowRuntime.start(
        match === "reassess"
          ? {
              ...run,
              reassessmentEntry: {
                previousAssessmentRecordRef: {
                  kind: "risk-assessment-record",
                  reference: { entityId: "previous-assessment", versionId: "1" },
                },
                reason: "monitoring-snapshot",
                changedInputRefs: [MONITORING_A],
              },
            }
          : run,
      );
      expect(started.lastWaitingRef).toEqual(waiting);
      const child = harness.assessment.commands[0]!;
      const childState = await latestStateOf(child.runRef);
      const original = harness.assessment.runtime.resume;
      const resumed = vi.fn(async (command) => ({
        runRef: command.runRef,
        runVersionId: command.expectedRunVersionId,
        status: "waiting" as const,
        stage: "A0" as const,
        assessmentRunRefs: [],
        lastWaitingRef: waiting,
      }));
      harness.assessment.runtime.resume = resumed;
      try {
        const notification = {
          ...result,
          agentTaskRef: {
            ...agentTaskRef,
            reference: {
              entityId: match === "wrong-task" ? "other-agent" : agentTaskRef.reference.entityId,
              versionId:
                match === "wrong-version" ? "other-version" : agentTaskRef.reference.versionId,
            },
          },
        };
        const command = publicResumeCommandFor({
          runRef: run.runRef,
          stateVersion: started.runVersionId,
          key: `assessment-${match}`,
          resumeCause: { kind: "agent-task-completed", agentTaskResultRef: notification },
        });
        const outcome = await harness.riskFlowRuntime.workflowPort.resumeRun(command);
        expect(outcome.kind).toBe(matched ? "waiting" : "failed");
        expect(resumed).toHaveBeenCalledTimes(matched ? 1 : 0);
        if (matched)
          expect(resumed.mock.calls[0]?.[0]).toMatchObject({
            runRef: child.runRef,
            parentRunRef: run.runRef,
            expectedRunVersionId: childState!.runVersionId,
            resumeCause: { kind: "agent-task-completed", agentTaskResultRef: result },
            issuedInvocationId: command.commandId,
            authorizationBranch: "workflow.resume-run",
            authorization: command.authorization,
          });
        expect(harness.assessment.commands).toHaveLength(1);
        expect((await latestStateOf(run.runRef))?.runVersionId).toBe(started.runVersionId);
      } finally {
        harness.assessment.runtime.resume = original;
        harness.assessment.setStatus("waiting", USER_CONFIRMATION_WAITING);
        harness.assessment.commands.length = 0;
      }
    },
  );

  /** 评估评分任务引用：完成与失败都只认这一条精确任务引用（评分任务类型为 `assessment-scoring`）。 */
  const scoringAgentTaskRef = () =>
    ({
      ...completedAgentTaskResultFixture().agentTaskRef,
      reference: { entityId: "agent-task-c30-ip06", versionId: "v1" },
      taskType: "assessment-scoring",
      triggerMode: "embedded",
    }) as const;

  /** 评估子运行停在指定等待上的父运行：启动后父如实登记子运行的同一等待。 */
  const startWaitingOnAssessmentTask = async (input: {
    readonly run: RiskFlowStartCommandV1;
    readonly waiting: (run: RiskFlowStartCommandV1) => WaitingRefV1;
  }) => {
    harness.assessment.commands.length = 0;
    const waiting = input.waiting(input.run);
    harness.assessment.setStatus("waiting", waiting);
    const started = await harness.riskFlowRuntime.start(input.run);
    expect(started.lastWaitingRef).toEqual(waiting);
    const child = harness.assessment.commands[0]!;
    const childState = await latestStateOf(child.runRef);
    const original = harness.assessment.runtime.resume;
    const resumed = vi.fn(
      async (command: WorkflowGraphRunCommandV1 & { readonly expectedRunVersionId: string }) => ({
        runRef: command.runRef,
        runVersionId: command.expectedRunVersionId,
        status: "waiting" as const,
        stage: "A3" as const,
        assessmentRunRefs: [],
        lastWaitingRef: input.waiting,
      }),
    );
    harness.assessment.runtime.resume = resumed;
    return { started, child, childState, resumed, original };
  };

  /** 分段入口的评估父运行命令：评估子运行按父运行与入口身份派生唯一身份。 */
  const assessmentRunCommandFor = (runKey: string): RiskFlowStartCommandV1 =>
    startCommandFor({
      runKey,
      entryMode: "assess",
      frozenRefs: IDENTIFY_FROZEN_REFS,
      pairing: [
        pairingOf({ space: SPACE_A, applicability: APPLICABILITY_A, monitoring: MONITORING_A }),
      ],
    });

  it.each(["facts", "checks"])("父图向原评估子运行转交规则恢复：%s", async (kind) => {
    const taskRef = AgentTaskRefV1Schema.parse({
      ...scoringAgentTaskRef(),
      taskType: "rule-fact-extraction",
    });
    const inputSnapshotRef = {
      kind: "assessment-input-snapshot" as const,
      reference: { entityId: "ra-input", versionId: "1" },
    };
    const artifactRef = {
      kind: "content-artifact" as const,
      reference: { entityId: "ra-facts", versionId: `sha256:${"a".repeat(64)}` },
    };
    const waiting: WaitingRefV1 =
      kind === "facts"
        ? { kind: "agent-task", agentTaskRef: taskRef }
        : { kind: "project-rule-check", inputSnapshotRef };
    const cause: ResumeCauseV1 =
      kind === "facts"
        ? { kind: "rule-facts-available", agentTaskRef: taskRef, factSetRef: artifactRef }
        : {
            kind: "project-rule-checks-ready",
            selections: [
              {
                requiredManifestRef: artifactRef,
                ruleRef: { entityId: "rule", versionId: "1" },
                checkRefs: [{ entityId: "check", versionId: "1" }],
              },
            ],
          };
    const run = assessmentRunCommandFor(`ra-rules-${kind}`);
    const { started, child, childState, resumed, original } = await startWaitingOnAssessmentTask({
      run,
      waiting: () => waiting,
    });
    try {
      const result = await harness.riskFlowRuntime.workflowPort.resumeRun(
        publicResumeCommandFor({
          runRef: run.runRef,
          stateVersion: started.runVersionId,
          key: `ra-rules-${kind}`,
          resumeCause: cause,
        }),
      );
      expect(result.kind).toBe("waiting");
      expect(resumed).toHaveBeenCalledOnce();
      expect(resumed.mock.calls[0]?.[0]).toMatchObject({
        runRef: child.runRef,
        expectedRunVersionId: childState!.runVersionId,
        resumeCause: cause,
      });
    } finally {
      harness.assessment.runtime.resume = original;
      harness.assessment.setStatus("waiting", USER_CONFIRMATION_WAITING);
      harness.assessment.commands.length = 0;
    }
  });

  it("IP06 父图按原评分提交转交审批决定", async () => {
    const approvalDecisionRef = ApprovalDecisionRefV1Schema.parse({
      kind: "approval-decision",
      reference: { entityId: "review-decision-c30-ip06", versionId: "v1" },
    });
    const run = assessmentRunCommandFor("ip06-review-resolved");
    const childIdentity = segmentedAssessmentSubRunIdentityFor({
      projectId: PROJECT_ID,
      parentRunRef: run.runRef,
      entryMode: "assess",
      entryIdentity: run.entryIdentity,
    });
    const waiting: WaitingRefV1 = {
      kind: "approval",
      approvalSubmissionRef: {
        kind: "approval-submission",
        reference: { entityId: "review-task-c30-ip06", versionId: "v1" },
        approvalPoint: "scoring-acceptance",
        targetRef: {
          kind: "content-artifact",
          reference: { entityId: "candidate-c30-ip06", versionId: "v1" },
        },
      },
    };
    const { started, child, childState, resumed, original } = await startWaitingOnAssessmentTask({
      run,
      waiting: () => waiting,
    });
    expect(child.runRef).toEqual(childIdentity.runRef);
    try {
      const command = publicResumeCommandFor({
        runRef: run.runRef,
        stateVersion: started.runVersionId,
        key: "ip06-review-resolved",
        resumeCause: {
          kind: "review-resolved",
          approvalDecisionRef,
          approvalSubmissionRef: waiting.approvalSubmissionRef,
        },
      });
      const outcome = await harness.riskFlowRuntime.workflowPort.resumeRun(command);
      expect(outcome.kind).toBe("waiting");
      expect(resumed).toHaveBeenCalledOnce();
      expect(resumed.mock.calls[0]?.[0]).toMatchObject({
        runRef: child.runRef,
        expectedRunVersionId: childState!.runVersionId,
        resumeCause: {
          kind: "review-resolved",
          approvalDecisionRef,
          approvalSubmissionRef: waiting.approvalSubmissionRef,
        },
        issuedInvocationId: command.commandId,
        authorizationBranch: "workflow.resume-run",
      });
    } finally {
      harness.assessment.runtime.resume = original;
      harness.assessment.setStatus("waiting", USER_CONFIRMATION_WAITING);
      harness.assessment.commands.length = 0;
    }
  });

  it("IP06 评估评分任务失败按原任务向子图传递", async () => {
    const agentTaskRef = scoringAgentTaskRef();
    const run = assessmentRunCommandFor("ip06-agent-failed");
    const { started, child, childState, resumed, original } = await startWaitingOnAssessmentTask({
      run,
      waiting: () => ({ kind: "agent-task", agentTaskRef }),
    });
    try {
      const command = publicResumeCommandFor({
        runRef: run.runRef,
        stateVersion: started.runVersionId,
        key: "ip06-agent-failed",
        resumeCause: { kind: "agent-task-failed", agentTaskRef },
      });
      const outcome = await harness.riskFlowRuntime.workflowPort.resumeRun(command);
      expect(outcome.kind).toBe("waiting");
      expect(resumed).toHaveBeenCalledOnce();
      expect(resumed.mock.calls[0]?.[0]).toMatchObject({
        runRef: child.runRef,
        expectedRunVersionId: childState!.runVersionId,
        resumeCause: { kind: "agent-task-failed", agentTaskRef },
      });
    } finally {
      harness.assessment.runtime.resume = original;
      harness.assessment.setStatus("waiting", USER_CONFIRMATION_WAITING);
      harness.assessment.commands.length = 0;
    }
  });

  it.each(["review-on-task", "task-on-review", "foreign-review"] as const)(
    "IP06 评估等待与恢复原因不符时拒绝推进：%s",
    async (mismatch) => {
      const agentTaskRef = scoringAgentTaskRef();
      const approvalDecisionRef = ApprovalDecisionRefV1Schema.parse({
        kind: "approval-decision",
        reference: { entityId: "review-decision-c30-ip06-mismatch", versionId: "v1" },
      });
      const run = assessmentRunCommandFor(`ip06-mismatch-${mismatch}`);
      const approvalSubmissionRef = {
        kind: "approval-submission",
        reference: { entityId: "submission-ip06-mismatch", versionId: "v1" },
        approvalPoint: "scoring-acceptance",
        targetRef: {
          kind: "content-artifact",
          reference: { entityId: "candidate-c30-ip06-mismatch", versionId: "v1" },
        },
      } as const;
      const { started, resumed, original } = await startWaitingOnAssessmentTask({
        run,
        waiting: () =>
          mismatch === "review-on-task"
            ? { kind: "agent-task", agentTaskRef }
            : { kind: "approval", approvalSubmissionRef },
      });
      try {
        const resumeCause: ResumeCauseV1 =
          mismatch === "task-on-review"
            ? { kind: "agent-task-failed", agentTaskRef }
            : {
                kind: "review-resolved",
                approvalDecisionRef,
                approvalSubmissionRef: {
                  ...approvalSubmissionRef,
                  reference: { entityId: "foreign-submission", versionId: "v1" },
                },
              };
        const outcome = await harness.riskFlowRuntime.workflowPort.resumeRun(
          publicResumeCommandFor({
            runRef: run.runRef,
            stateVersion: started.runVersionId,
            key: `ip06-mismatch-${mismatch}`,
            resumeCause,
          }),
        );
        if (mismatch === "review-on-task" || mismatch === "task-on-review") {
          // 等待种类与恢复原因不符：恢复被拒，原等待与原任务原样保留。
          expect(outcome.kind).toBe("failed");
          expect(resumed).not.toHaveBeenCalled();
          return;
        }
        // 复核等待的是别的运行：这份决定不推进本运行，父运行保持等待。
        expect(outcome.kind).toBe("waiting");
        expect(resumed).not.toHaveBeenCalled();
      } finally {
        harness.assessment.runtime.resume = original;
        harness.assessment.setStatus("waiting", USER_CONFIRMATION_WAITING);
        harness.assessment.commands.length = 0;
      }
    },
  );

  it("R1/S4 每条风险只使用本风险空间的配对上下文", async () => {
    const siteA = {
      kind: "content-artifact" as const,
      reference: { entityId: "site-a", versionId: "v1" },
    };
    const siteB = {
      kind: "content-artifact" as const,
      reference: { entityId: "site-b", versionId: "v1" },
    };
    const riskA = riskRecordRef("a");
    const riskB = riskRecordRef("b");
    harness.pairingSpaces.set(refKey(riskA), SPACE_A);
    harness.pairingSpaces.set(refKey(riskB), SPACE_B);
    harness.identification.setAcceptedRiskRecordRefs([riskA, riskB]);
    harness.identification.setReviewWaiting(undefined);
    harness.assessment.setStatus("waiting", USER_CONFIRMATION_WAITING);

    const run = startCommandFor({
      runKey: "pairing-per-space",
      frozenRefs: [...IDENTIFY_FROZEN_REFS, siteA, siteB],
      pairing: [
        {
          ...pairingOf({
            space: SPACE_A,
            applicability: APPLICABILITY_A,
            monitoring: MONITORING_A,
          }),
          siteContextArtifactRef: siteA,
        },
        {
          ...pairingOf({
            space: SPACE_B,
            applicability: APPLICABILITY_B,
            monitoring: MONITORING_B,
          }),
          siteContextArtifactRef: siteB,
        },
      ],
    });
    const outcome = await startAndApplyPreparation(run);
    expect(outcome.disposition).toBe("existing");
    expect(outcome.status).toBe("waiting");
    expect(outcome.stage).toBe("assessment");

    // 父运行启动了两个评估子运行（每条已验收风险版本一个），启动命令各自携带本风险空间的配对。
    expect(harness.assessment.commands).toHaveLength(2);
    const commandForA = harness.assessment.commands.find(
      (command) => command.acceptedRiskRecordRef?.reference.entityId === riskA.reference.entityId,
    );
    const commandForB = harness.assessment.commands.find(
      (command) => command.acceptedRiskRecordRef?.reference.entityId === riskB.reference.entityId,
    );
    expect(commandForA?.spatialScopeRef).toEqual(SPACE_A);
    expect(commandForA?.applicabilityMetadataSnapshotRef).toEqual(APPLICABILITY_A);
    expect(commandForA?.monitoringSnapshotRefs).toEqual([MONITORING_A]);
    expect(commandForB?.spatialScopeRef).toEqual(SPACE_B);
    expect(commandForB?.applicabilityMetadataSnapshotRef).toEqual(APPLICABILITY_B);
    expect(commandForB?.monitoringSnapshotRefs).toEqual([MONITORING_B]);
    // 绝不跨空间复用：每份冻结输入只含自己空间的空间/适用性/监测引用。
    expect(commandForA?.frozenRefs).not.toContainEqual(SPACE_B);
    expect(commandForA?.frozenRefs).not.toContainEqual(APPLICABILITY_B);
    expect(commandForA?.frozenRefs).not.toContainEqual(MONITORING_B);
    expect(commandForB?.frozenRefs).not.toContainEqual(SPACE_A);
    expect(commandForB?.frozenRefs).not.toContainEqual(APPLICABILITY_A);
    expect(commandForB?.frozenRefs).not.toContainEqual(MONITORING_A);
    expect(commandForA?.frozenRefs).toContainEqual(siteA);
    expect(commandForA?.frozenRefs).not.toContainEqual(siteB);
    expect(commandForB?.frozenRefs).toContainEqual(siteB);
    expect(commandForB?.frozenRefs).not.toContainEqual(siteA);

    // 登记面：两条子运行路由行、两条父子链边、父运行状态收录两个子运行。
    const rows = await rowsOf(run.runRef);
    const subRunRoutes = rows.filter(
      (row) => row.resultKind === "route-decision" && row.routeKind === "assessment-sub-run",
    );
    expect(subRunRoutes).toHaveLength(2);
    const links = await linksOf(run.runRef);
    const assessmentRunKeys = new Set(
      outcome.assessmentRunRefs.map(
        (child) => `${child.reference.entityId}/${child.reference.versionId}`,
      ),
    );
    const subRunLinks = links.filter(
      (link) =>
        link.relation === "parent-child" &&
        "reference" in link.toRef &&
        assessmentRunKeys.has(`${link.toRef.reference.entityId}/${link.toRef.reference.versionId}`),
    );
    expect(subRunLinks).toHaveLength(2);
    expect(outcome.assessmentRunRefs).toHaveLength(2);
    const state = await latestStateOf(run.runRef);
    expect(state?.status).toBe("waiting");
    expect(state?.stage).toBe("assessment");
    expect(state?.assessmentRunRefs).toHaveLength(2);
  }, 120_000);

  it("R1/S4 缺配对空间时阻断该风险的评估并保留其它风险已成立事实", async () => {
    harness.assessment.commands.length = 0;
    harness.identification.commands.length = 0;
    const riskA = riskRecordRef("a", "v2");
    const riskB = riskRecordRef("b", "v2");
    const riskC = riskRecordRef("c", "v1");
    harness.pairingSpaces.set(refKey(riskA), SPACE_A);
    harness.pairingSpaces.set(refKey(riskB), SPACE_B);
    harness.pairingSpaces.delete(refKey(riskC));
    harness.identification.setAcceptedRiskRecordRefs([riskA, riskB, riskC]);

    const run = startCommandFor({
      runKey: "pairing-blocked",
      frozenRefs: IDENTIFY_FROZEN_REFS,
      pairing: [
        pairingOf({ space: SPACE_A, applicability: APPLICABILITY_A, monitoring: MONITORING_A }),
        pairingOf({ space: SPACE_B, applicability: APPLICABILITY_B, monitoring: MONITORING_B }),
      ],
    });
    const outcome = await startAndApplyPreparation(run);

    // 阻断按正式失败收口：只阻断缺少配对的那条风险，不伪造评估子运行。
    expect(outcome.status).toBe("terminal-failure");
    expect(outcome.errorRef?.reference.entityId).toContain("spatial-pairing-missing");
    expect(harness.assessment.commands).toHaveLength(2);

    const rows = await rowsOf(run.runRef);
    const blockedRoute = rows.find(
      (row) => row.resultKind === "route-decision" && row.routeKind === "spatial-pairing-missing",
    );
    expect(blockedRoute).toBeDefined();
    const errorRow = rows.find((row) => row.resultKind === "workflow-error");
    expect(errorRow).toBeDefined();
    // 其它两条风险已成立事实保留：各自的路由行与父子链边都在。
    const subRunRoutes = rows.filter(
      (row) => row.resultKind === "route-decision" && row.routeKind === "assessment-sub-run",
    );
    expect(subRunRoutes).toHaveLength(2);
    const blockedRunChildLinks = (await linksOf(run.runRef)).filter(
      (link) => link.relation === "parent-child",
    );
    // 识别子运行 + 两条已成立评估子运行：链边保留，阻断风险不产生链边。
    expect(blockedRunChildLinks).toHaveLength(3);
    // 运行汇总如实记录缺席链尾与原因码，而不是占位结论。
    const runResultRow = rows.find((row) => row.resultKind === "run-result");
    expect(runResultRow).toBeDefined();
    const runResult = await harness.adapter.registrationStore.readRow({
      projectId: PROJECT_ID,
      runId: run.runRef.reference.entityId,
      resultKind: "run-result",
      resultId: runResultRow?.resultId ?? "",
      resultVersionId: runResultRow?.resultVersionId ?? "",
    });
    expect(runResult).toBeDefined();
    // 运行汇总如实指出被阻断的精确风险版本（缺席链尾的原因码 + 最后成立引用），不伪造评估结论。
    const resultRow = rows.find((row) => row.resultKind === "run-result");
    const runResultBody =
      resultRow?.runResultRef === undefined
        ? undefined
        : await harness.adapter.bodies.readBody({
            projectId: PROJECT_ID,
            artifactRef: resultRow.runResultRef,
            actorId: ACTOR_ID,
            requestedAt: TIMESTAMP,
            invocationId: `c30-body-read:${PROJECT_ID}:${resultRow.runResultRef.reference.entityId}`,
            authorization: authorizationFor("start-assessment", [SPACE_A, SPACE_B]),
          });
    expect(runResultBody?.bodyKind).toBe("run-result");
    expect(
      runResultBody?.bodyKind === "run-result"
        ? runResultBody.runResult.skippedTails.map((tail) => tail.reasonCode)
        : [],
    ).toEqual(["spatial-pairing-missing"]);
    expect(
      runResultBody?.bodyKind === "run-result"
        ? runResultBody.runResult.skippedTails.map((tail) => tail.lastEstablishedRef)
        : [],
    ).toEqual([expect.objectContaining({ kind: "standardized-risk-record" })]);
    expect((await latestStateOf(run.runRef))?.lastErrorRef?.reference.entityId).toContain(
      "spatial-pairing-missing",
    );
  }, 120_000);

  it("R2/S2 无合格风险时不创建空评估子运行（等待或类型化终态）", async () => {
    harness.assessment.commands.length = 0;
    harness.identification.commands.length = 0;
    // 变体一：只剩待复核 —— 如实登记等待，零评估子运行。
    harness.identification.setAcceptedRiskRecordRefs([]);
    const pendingRun = startCommandFor({
      runKey: "no-qualified-pending",
      frozenRefs: IDENTIFY_FROZEN_REFS,
      pairing: [
        pairingOf({ space: SPACE_A, applicability: APPLICABILITY_A, monitoring: MONITORING_A }),
      ],
    });
    harness.identification.setReviewWaiting({
      kind: "approval",
      approvalSubmissionRef: {
        kind: "approval-submission",
        reference: { entityId: "review-task-c30", versionId: "v1" },
        approvalPoint: "identification-acceptance",
        targetRef: {
          kind: "identification-group",
          reference: { entityId: "identification-group-pending", versionId: "v1" },
        },
      },
    });
    const pendingOutcome = await startAndApplyPreparation(pendingRun);
    expect(pendingOutcome.status).toBe("waiting");
    expect(pendingOutcome.stage).toBe("identification");
    expect(pendingOutcome.lastWaitingRef?.kind).toBe("approval");
    expect(pendingOutcome.assessmentRunRefs).toEqual([]);
    expect(harness.assessment.commands).toEqual([]);
    expect(
      (await rowsOf(pendingRun.runRef)).filter(
        (row) => row.resultKind === "route-decision" && row.routeKind === "assessment-sub-run",
      ),
    ).toEqual([]);

    // 变体二：没有已验收风险也没有待复核 —— 只登记 no-qualified-risk 与缺席链尾后完成。
    harness.identification.setReviewWaiting(undefined);
    const rejectedRun = startCommandFor({
      runKey: "no-qualified-rejected",
      frozenRefs: IDENTIFY_FROZEN_REFS,
      pairing: [
        pairingOf({ space: SPACE_A, applicability: APPLICABILITY_A, monitoring: MONITORING_A }),
      ],
    });
    const rejectedOutcome = await startAndApplyPreparation(rejectedRun);
    expect(rejectedOutcome.status).toBe("completed");
    expect(rejectedOutcome.assessmentRunRefs).toEqual([]);
    expect(harness.assessment.commands).toEqual([]);
    const rows = await rowsOf(rejectedRun.runRef);
    expect(
      rows.some(
        (row) => row.resultKind === "route-decision" && row.routeKind === "no-qualified-risk",
      ),
    ).toBe(true);
    expect(rows.some((row) => row.resultKind === "run-result")).toBe(true);
    const state = await latestStateOf(rejectedRun.runRef);
    expect(state?.status).toBe("completed");
    expect(state?.resultRef).toBeDefined();
    expect(state?.lastWaitingRef).toBeUndefined();
  }, 120_000);

  const bindingSnapshot = () =>
    IdentificationPreparationSnapshotV1Schema.parse({
      schemaVersion: "1",
      projectRevisionRef: PROJECT_REVISION_REF,
      spatialScopeRefs: [SPACE_A, SPACE_B],
      sourceVersionRefs: [SOURCE_VERSION_REF],
      includedSourceSegmentSetRefs: [
        { kind: "source-segment-set", reference: { entityId: "segments-c30", versionId: "v1" } },
      ],
      excludedSegmentDecisionRefs: [],
      dataProcessingPolicyRef: { entityId: "cleaning-policy", versionId: "v1" },
      dataProcessingToolRef: { entityId: "cleaning-tool", versionId: "v1" },
      dataProcessingModelRef: { entityId: "cleaning-model", versionId: "v1" },
      coverageDecisionRef: {
        kind: "route-decision",
        reference: { entityId: "coverage", versionId: "v1" },
      },
      authorizationContextRef: authorizationFor("manage-assistant-task", [SPACE_A, SPACE_B])
        .authorizationContextRef,
      auditTrailRef: {
        kind: "audit-trail",
        reference: { entityId: "preparation-audit", versionId: "v1" },
      },
      createdBy: ACTOR_ID,
      createdAt: TIMESTAMP,
    });
  const bindingStart = (key: string) => {
    const command = startCommandFor({
      runKey: key,
      frozenRefs: IDENTIFY_FROZEN_REFS,
      pairing: [
        pairingOf({ space: SPACE_A, applicability: APPLICABILITY_A, monitoring: MONITORING_A }),
        pairingOf({ space: SPACE_B, applicability: APPLICABILITY_B, monitoring: MONITORING_B }),
      ],
    });
    return {
      ...command,
      ...workflowRunIdentityFor({
        projectId: PROJECT_ID,
        entryMode: command.entryMode,
        entryIdentity: command.entryIdentity,
        graphVersion: GRAPH_VERSION,
      }),
    };
  };
  const bindingRuntime = (reader?: RiskFlowGraphRuntimeOptionsV1["identificationPreparation"]) =>
    createRiskFlowGraphRuntime({
      ports: harness.ports,
      graph: harness.graph,
      authorization: harness.runtimeAuthorization.port,
      humanDecisionProof: harness.humanDecisionProof.port,
      ...(reader === undefined ? {} : { identificationPreparation: reader }),
      now: () => clock.now(),
    });
  const bindingCommand = (runRef: WorkflowRunRefV1, stateVersion: string, key: string) => ({
    kind: "resume-run" as const,
    commandId: `binding:${key}`,
    idempotencyKey: `binding:${key}`,
    projectId: PROJECT_ID,
    actorId: ACTOR_ID,
    issuedAt: TIMESTAMP,
    authorization: authorizationFor("manage-assistant-task", [SPACE_A, SPACE_B]),
    payload: {
      workflowRunRef: runRef,
      expectedStateVersion: stateVersion,
      resumeCause: {
        kind: "identification-preparation-ready" as const,
        identificationPreparationSnapshotRef: PREPARATION_REF,
      },
    },
  });

  it.each([
    "revision",
    "scope",
    "sources",
    "extra-source",
    "actor",
    "monitoring",
    "unavailable",
    "missing-reader",
    "stale",
    "revoked",
    "cancelled",
    "run-version",
  ])(
    "D-51 %s 准备绑定失败不推进原运行",
    async (reason) => {
      const run = bindingStart(`binding-denied-${reason}`);
      harness.identification.setAcceptedRiskRecordRefs([]);
      harness.identification.setReviewWaiting(undefined);
      const waiting = await harness.riskFlowRuntime.start(run);
      if (reason === "cancelled")
        await harness.riskFlowRuntime.cancel({
          ...run,
          expectedRunVersionId: waiting.runVersionId,
          reasonCode: "user-cancelled",
        });
      const snapshot = bindingSnapshot();
      if (reason === "revision") snapshot.projectRevisionRef.reference.versionId = "wrong";
      if (reason === "scope") snapshot.spatialScopeRefs = [SPACE_A];
      if (reason === "sources") snapshot.sourceVersionRefs = [];
      if (reason === "extra-source")
        snapshot.sourceVersionRefs.push({
          ...SOURCE_VERSION_REF,
          reference: { entityId: "governance-source", versionId: "v1" },
        });
      if (reason === "actor") snapshot.createdBy = "other-actor";
      if (reason === "monitoring")
        snapshot.monitoringSnapshotRef = {
          ...MONITORING_A,
          reference: { entityId: "other-monitoring", versionId: "v1" },
        };
      const read = vi.fn(async () =>
        reason === "unavailable"
          ? { kind: "error" as const, retryable: false }
          : { kind: "ok" as const, snapshot },
      );
      const runtime = bindingRuntime(reason === "missing-reader" ? undefined : { read });
      const rowsBefore = await rowsOf(run.runRef);
      const startsBefore = harness.identification.commands.length;
      const command = bindingCommand(
        run.runRef,
        reason === "stale" ? "stale-version" : waiting.runVersionId,
        reason,
      );
      if (reason === "run-version")
        command.payload.workflowRunRef = {
          ...run.runRef,
          reference: { ...run.runRef.reference, versionId: sha("wrong-run-version") },
        };
      if (reason === "revoked") harness.runtimeAuthorization.revoke();
      try {
        expect(await runtime.workflowPort.resumeRun(command)).toMatchObject({
          kind: "failed",
          error: { retryable: false },
        });
      } finally {
        harness.runtimeAuthorization.restore();
      }
      expect(await rowsOf(run.runRef)).toEqual(rowsBefore);
      expect(harness.identification.commands).toHaveLength(startsBefore);
      const binding = await postgres.adminPool.query(
        "SELECT result_ref FROM business.command_receipts WHERE project_id = $1 AND command_kind = 'workflow.bind-identification-preparation' AND idempotency_key = $2",
        [PROJECT_ID, `workflow-preparation-binding:${run.runRef.reference.entityId}`],
      );
      expect(binding.rows).toHaveLength(0);
    },
    120_000,
  );

  it("D-51 正式恢复绑定匹配准备，保留图及监测并拒绝陈旧重投和替换", async () => {
    const run = bindingStart("binding-success");
    harness.identification.setAcceptedRiskRecordRefs([]);
    harness.identification.setReviewWaiting({
      kind: "user-confirmation",
      userConfirmationRef: {
        kind: "user-confirmation",
        reference: { entityId: "binding-child-confirmation", versionId: "v1" },
      },
    });
    const waiting = await harness.riskFlowRuntime.start(run);
    const snapshot = bindingSnapshot();
    snapshot.spatialScopeRefs.reverse();
    const read = vi.fn(async () => ({ kind: "ok" as const, snapshot }));
    const runtime = bindingRuntime({ read });
    const command = bindingCommand(run.runRef, waiting.runVersionId, "success");
    const startsBefore = harness.identification.commands.length;
    const result = await runtime.workflowPort.resumeRun(command);
    expect(result.kind, JSON.stringify(result)).toBe("waiting");
    expect(harness.identification.commands).toHaveLength(startsBefore + 1);
    expect(harness.identification.commands.at(-1)?.preparationSnapshotRef).toEqual(PREPARATION_REF);
    expect(harness.identification.commands.at(-1)).toMatchObject({
      issuedInvocationId: command.commandId,
      authorizationBranch: "workflow.resume-run",
    });
    expect(read.mock.calls[0]?.[0]).toMatchObject({
      preparationSnapshotRef: PREPARATION_REF,
      spatialScopeRefs: [SPACE_A, SPACE_B],
      sourceVersionRefs: [SOURCE_VERSION_REF],
    });
    const after = await readLatestState(harness, run.runRef, "manage-assistant-task");
    expect(after?.graphVersion).toEqual(GRAPH_VERSION);
    const rowsAfter = await rowsOf(run.runRef);
    expect(
      rowsAfter.some(
        (row) =>
          row.resultKind === "entry-snapshot" &&
          row.frozenRefs.some((ref) => ref.kind === "identification-preparation-snapshot"),
      ),
    ).toBe(true);
    const audit = await postgres.adminPool.query(
      "SELECT command_id, target_ref FROM audit.entries WHERE project_id = $1 AND action = 'workflow.bind-identification-preparation' AND run_id = $2",
      [PROJECT_ID, run.runRef.reference.entityId],
    );
    expect(audit.rows).toEqual([{ command_id: command.commandId, target_ref: PREPARATION_REF }]);
    expect(await runtime.workflowPort.resumeRun(command)).toMatchObject({
      kind: "failed",
      error: { code: "STALE_VERSION" },
    });
    const replacement = bindingCommand(run.runRef, after!.runVersionId, "replacement");
    replacement.payload.resumeCause.identificationPreparationSnapshotRef = {
      ...PREPARATION_REF,
      reference: { entityId: "other-preparation", versionId: "v1" },
    };
    expect(await runtime.workflowPort.resumeRun(replacement)).toMatchObject({ kind: "failed" });
    expect(await rowsOf(run.runRef)).toEqual(rowsAfter);
    expect(harness.identification.commands).toHaveLength(startsBefore + 1);
  }, 120_000);

  it("D-51 两个不同准备并发恢复只成立一个绑定和识别子运行", async () => {
    const run = bindingStart("binding-concurrent");
    harness.identification.setAcceptedRiskRecordRefs([]);
    harness.identification.setReviewWaiting(USER_CONFIRMATION_WAITING);
    const waiting = await harness.riskFlowRuntime.start(run);
    let entered = 0;
    let release!: () => void;
    const barrier = new Promise<void>((resolve) => {
      release = resolve;
    });
    const runtime = bindingRuntime({
      read: async () => {
        if (++entered === 2) release();
        await barrier;
        return { kind: "ok", snapshot: bindingSnapshot() };
      },
    });
    const a = bindingCommand(run.runRef, waiting.runVersionId, "concurrent-a");
    const b = bindingCommand(run.runRef, waiting.runVersionId, "concurrent-b");
    b.payload.resumeCause.identificationPreparationSnapshotRef = {
      ...PREPARATION_REF,
      reference: { entityId: "second-valid-preparation", versionId: "v1" },
    };
    const startsBefore = harness.identification.commands.length;
    const results = await Promise.all([
      runtime.workflowPort.resumeRun(a),
      runtime.workflowPort.resumeRun(b),
    ]);
    expect(results.filter((result) => result.kind === "waiting")).toHaveLength(1);
    expect(results.find((result) => result.kind === "failed")).toMatchObject({
      kind: "failed",
      error: { retryable: false },
    });
    expect(harness.identification.commands).toHaveLength(startsBefore + 1);
    const audit = await postgres.adminPool.query(
      "SELECT target_ref FROM audit.entries WHERE project_id = $1 AND action = 'workflow.bind-identification-preparation' AND run_id = $2",
      [PROJECT_ID, run.runRef.reference.entityId],
    );
    expect(audit.rows).toHaveLength(1);
    expect(audit.rows[0]?.target_ref).toEqual(
      harness.identification.commands.at(-1)?.preparationSnapshotRef,
    );
  }, 120_000);

  it("R4/S1 inputs-ready 恢复复用已提交结果，不产生第二个识别子运行或重复登记行", async () => {
    harness.assessment.commands.length = 0;
    harness.identification.commands.length = 0;
    const run = startCommandFor({
      runKey: "inputs-ready",
      frozenRefs: IDENTIFY_FROZEN_REFS,
      pairing: [
        pairingOf({ space: SPACE_A, applicability: APPLICABILITY_A, monitoring: MONITORING_A }),
      ],
    });
    harness.identification.setAcceptedRiskRecordRefs([]);
    harness.identification.setReviewWaiting({
      kind: "approval",
      approvalSubmissionRef: {
        kind: "approval-submission",
        reference: { entityId: "review-task-inputs-ready", versionId: "v1" },
        approvalPoint: "identification-acceptance",
        targetRef: {
          kind: "identification-group",
          reference: { entityId: "identification-group-inputs-ready", versionId: "v1" },
        },
      },
    });
    const started = await harness.riskFlowRuntime.start(run);
    expect(started.status).toBe("waiting");
    expect(started.lastWaitingRef?.kind).toBe("knowledge-preparation");
    expect(harness.identification.commands).toHaveLength(0);

    const applied = await harness.riskFlowRuntime.applyIdentificationPreparation({
      projectId: PROJECT_ID,
      actorId: ACTOR_ID,
      authorization: authorizationFor("manage-assistant-task", [SPACE_A, SPACE_B]),
      commandId: `c30-inputs-ready:${run.runRef.reference.entityId}`,
      authorizationBranch: "workflow.resume-run",
      idempotencyKey: `c30-inputs-ready:${run.runRef.reference.entityId}`,
      issuedAt: TIMESTAMP,
      runRef: run.runRef,
      identificationPreparationSnapshotRef: PREPARATION_REF,
    });
    expect(applied.status).toBe("waiting");
    expect(harness.identification.commands).toHaveLength(1);

    const rowsAfterFirst = await rowsOf(run.runRef);
    const linksAfterFirst = await linksOf(run.runRef);
    const auditAfterFirst = await auditCount();
    const stateAfterFirst = await latestStateOf(run.runRef);
    const identificationRunRef = stateAfterFirst?.identificationRunRef;
    expect(identificationRunRef).toBeDefined();

    // 同一 `inputs-ready` 事件重放：命中同一识别子运行身份、同一动作身份，登记面不增长。
    const replayed = await harness.riskFlowRuntime.applyIdentificationPreparation({
      projectId: PROJECT_ID,
      actorId: ACTOR_ID,
      authorization: authorizationFor("manage-assistant-task", [SPACE_A, SPACE_B]),
      commandId: `c30-inputs-ready:${run.runRef.reference.entityId}`,
      authorizationBranch: "workflow.resume-run",
      idempotencyKey: `c30-inputs-ready:${run.runRef.reference.entityId}`,
      issuedAt: TIMESTAMP,
      runRef: run.runRef,
      identificationPreparationSnapshotRef: PREPARATION_REF,
    });
    expect(replayed.status).toBe("waiting");
    // 识别子运行启动命令身份稳定：重放不产生第二个子运行。
    expect(new Set(harness.identification.commands.map((command) => command.commandId)).size).toBe(
      1,
    );
    expect(harness.identification.commands).toHaveLength(2);
    const rowsAfterReplay = await rowsOf(run.runRef);
    const linksAfterReplay = await linksOf(run.runRef);
    expect(runStateIds(rowsAfterReplay)).toEqual(runStateIds(rowsAfterFirst));
    expect(
      rowsAfterReplay.map((row) => `${row.resultKind}/${row.resultId}/${row.resultVersionId}`),
    ).toEqual(
      rowsAfterFirst.map((row) => `${row.resultKind}/${row.resultId}/${row.resultVersionId}`),
    );
    expect(linksAfterReplay.map((link) => link.linkId)).toEqual(
      linksAfterFirst.map((link) => link.linkId),
    );
    expect(await auditCount()).toBe(auditAfterFirst);
    expect((await latestStateOf(run.runRef))?.identificationRunRef).toEqual(identificationRunRef);
    // 等待引用保持唯一：待复核等待没有被重复登记。
    expect(rowsAfterReplay.filter((row) => row.resultKind === "waiting")).toHaveLength(
      rowsAfterFirst.filter((row) => row.resultKind === "waiting").length,
    );
  }, 120_000);

  it("R4/S2 检查点指向业务从未登记的阶段时以 CHECKPOINT_INCONSISTENT 零补写封闭", async () => {
    harness.identification.commands.length = 0;
    const run = startCommandFor({
      runKey: "checkpoint-fake",
      frozenRefs: IDENTIFY_FROZEN_REFS,
      pairing: [
        pairingOf({ space: SPACE_A, applicability: APPLICABILITY_A, monitoring: MONITORING_A }),
      ],
    });
    harness.identification.setAcceptedRiskRecordRefs([]);
    harness.identification.setReviewWaiting(undefined);
    const started = await harness.riskFlowRuntime.start(run);
    expect(started.status).toBe("waiting");
    const cursorBefore = await readLatestState(harness, run.runRef, "manage-assistant-task");
    expect(cursorBefore).toBeDefined();

    // 检查点被写到业务从未登记的位置（`result-summary`），业务侧仍停在识别等待：虚指检查点。
    const forged: WorkflowGraphRunContextV1 = {
      projectId: PROJECT_ID,
      actorId: ACTOR_ID,
      authorization: authorizationFor("manage-assistant-task", [SPACE_A, SPACE_B]),
      commandId: "c30-forge-checkpoint",
      idempotencyKey: "c30-forge-checkpoint",
      issuedAt: TIMESTAMP,
      validAt: TIMESTAMP,
      entryRecordedAt: TIMESTAMP,
      runRef: run.runRef,
      threadId: run.threadId,
      entryMode: run.entryMode,
      entryIdentity: run.entryIdentity,
      frozenRefs: [...run.frozenRefs],
      pairing: [...run.pairing],
      retryPolicyRef: RETRY_POLICY_REF,
      subGraphVersions: SUB_GRAPH_VERSIONS,
    };
    const forgedError = {
      kind: "workflow-error" as const,
      reference: { entityId: "workflow-error-forged", versionId: "v1" },
    };
    await harness.graph.recover(
      {
        schemaVersion: "1",
        graphVersion: GRAPH_VERSION,
        runRef: run.runRef,
        threadId: run.threadId,
        entryMode: run.entryMode,
        authorizationContextRef: run.authorization.authorizationContextRef,
        status: "terminal-failure",
        stage: "result-summary",
        assessmentRunRefs: [],
        waitingRefs: [],
        lastErrorRef: forgedError,
      },
      "summarize",
      { configurable: { thread_id: run.threadId, riskflowRiskFlowGraphRunV1: forged } },
    );

    const rowsBefore = await rowsOf(run.runRef);
    const linksBefore = await linksOf(run.runRef);
    const auditBefore = await auditCount();
    await expect(
      harness.riskFlowRuntime.resume({
        projectId: PROJECT_ID,
        actorId: ACTOR_ID,
        authorization: authorizationFor("manage-assistant-task", [SPACE_A, SPACE_B]),
        commandId: "c30-resume-checkpoint-fake",
        idempotencyKey: "c30-resume-checkpoint-fake",
        issuedAt: TIMESTAMP,
        validAt: TIMESTAMP,
        runRef: run.runRef,
        expectedRunVersionId: cursorBefore?.runVersionId ?? "",
        resumeCause: {
          kind: "inputs-ready",
          identificationPreparationSnapshotRef: PREPARATION_REF,
        },
      }),
    ).rejects.toMatchObject({
      error: {
        code: "CHECKPOINT_INCONSISTENT",
        retryable: false,
        detailCode: "checkpoint-inconsistent",
      },
    });
    // 零补写：不从检查点正文补写业务表，也不新增登记行、链边或审计。
    expect(
      (await rowsOf(run.runRef)).map(
        (row) => `${row.resultKind}/${row.resultId}/${row.resultVersionId}`,
      ),
    ).toEqual(rowsBefore.map((row) => `${row.resultKind}/${row.resultId}/${row.resultVersionId}`));
    expect((await linksOf(run.runRef)).map((link) => link.linkId)).toEqual(
      linksBefore.map((link) => link.linkId),
    );
    expect(await auditCount()).toBe(auditBefore);
    expect((await latestStateOf(run.runRef))?.status).toBe("waiting");
  }, 120_000);

  it("R4/S3 取消在部分提交后保留已提交事实、审计与链边，并停止未开始动作", async () => {
    harness.identification.commands.length = 0;
    const run = startCommandFor({
      runKey: "cancel",
      frozenRefs: IDENTIFY_FROZEN_REFS,
      pairing: [
        pairingOf({ space: SPACE_A, applicability: APPLICABILITY_A, monitoring: MONITORING_A }),
      ],
    });
    harness.identification.setAcceptedRiskRecordRefs([]);
    harness.identification.setReviewWaiting(undefined);
    const started = await harness.riskFlowRuntime.start(run);
    expect(started.status).toBe("waiting");

    const rowsBefore = await rowsOf(run.runRef);
    const linksBefore = await linksOf(run.runRef);
    const identificationStarts = harness.identification.commands.length;
    const cursor = await readLatestState(harness, run.runRef, "manage-assistant-task");
    const cancelled = await harness.riskFlowRuntime.cancel({
      projectId: PROJECT_ID,
      actorId: ACTOR_ID,
      authorization: authorizationFor("manage-assistant-task", [SPACE_A, SPACE_B]),
      commandId: "c30-cancel:partial",
      idempotencyKey: "c30-cancel:partial",
      issuedAt: TIMESTAMP,
      validAt: TIMESTAMP,
      runRef: run.runRef,
      expectedRunVersionId: cursor?.runVersionId ?? "",
      reasonCode: "operator-cancelled",
    });
    expect(cancelled.disposition).toBe("cancellation-recorded");
    expect(cancelled.status).toBe("cancelled");

    const rowsAfter = await rowsOf(run.runRef);
    // 已提交事实、链边与审计一律保留（并集），并追加取消路由、运行汇总与取消态运行状态。
    for (const before of rowsBefore) {
      expect(
        rowsAfter.some(
          (row) =>
            row.resultKind === before.resultKind &&
            row.resultId === before.resultId &&
            row.resultVersionId === before.resultVersionId,
        ),
      ).toBe(true);
    }
    for (const link of linksBefore) {
      expect((await linksOf(run.runRef)).some((item) => item.linkId === link.linkId)).toBe(true);
    }
    expect(
      rowsAfter.some((row) => row.resultKind === "route-decision" && row.routeKind === "cancelled"),
    ).toBe(true);
    expect(rowsAfter.some((row) => row.resultKind === "run-result")).toBe(true);
    expect(await auditCount("risk-flow-graph.cancel")).toBeGreaterThan(0);

    // 未开始动作停止：等待态被取消后不再推进识别节点，也不再登记新的事实。
    const rowsAtCancel = await rowsOf(run.runRef);
    const replayed = await harness.riskFlowRuntime.applyIdentificationPreparation({
      projectId: PROJECT_ID,
      actorId: ACTOR_ID,
      authorization: authorizationFor("manage-assistant-task", [SPACE_A, SPACE_B]),
      commandId: "c30-inputs-ready-after-cancel",
      authorizationBranch: "workflow.resume-run",
      idempotencyKey: "c30-inputs-ready-after-cancel",
      issuedAt: TIMESTAMP,
      runRef: run.runRef,
      identificationPreparationSnapshotRef: PREPARATION_REF,
    });
    expect(replayed.disposition).toBe("already-cancelled");
    expect(replayed.status).toBe("cancelled");
    expect(harness.identification.commands).toHaveLength(identificationStarts);
    expect(
      (await rowsOf(run.runRef)).map(
        (row) => `${row.resultKind}/${row.resultId}/${row.resultVersionId}`,
      ),
    ).toEqual(
      rowsAtCancel.map((row) => `${row.resultKind}/${row.resultId}/${row.resultVersionId}`),
    );
  }, 120_000);

  it("R4/S3 权限拒绝与陈旧版本以不可重试失败收口，不被重试绕过", async () => {
    harness.identification.commands.length = 0;
    const run = startCommandFor({
      runKey: "denied",
      frozenRefs: IDENTIFY_FROZEN_REFS,
      pairing: [
        pairingOf({ space: SPACE_A, applicability: APPLICABILITY_A, monitoring: MONITORING_A }),
      ],
    });
    harness.identification.setAcceptedRiskRecordRefs([]);
    harness.identification.setReviewWaiting(undefined);
    const started = await harness.riskFlowRuntime.start(run);
    expect(started.status).toBe("waiting");
    const rowsBefore = await rowsOf(run.runRef);
    const auditBefore = await auditCount();
    const cursor = await readLatestState(harness, run.runRef, "manage-assistant-task");

    // 权限失败：撤销后拒绝，且明确不可重试。
    harness.runtimeAuthorization.revoke();
    const denied = await harness.riskFlowRuntime.workflowPort.resumeRun({
      kind: "resume-run",
      commandId: "c30-resume-denied",
      idempotencyKey: "c30-resume-denied",
      projectId: PROJECT_ID,
      actorId: ACTOR_ID,
      issuedAt: TIMESTAMP,
      authorization: authorizationFor("manage-assistant-task", [SPACE_A, SPACE_B]),
      payload: {
        workflowRunRef: run.runRef,
        expectedStateVersion: cursor?.runVersionId ?? "",
        resumeCause: {
          kind: "transient-recovered",
          workflowErrorRef: {
            kind: "workflow-error",
            reference: { entityId: "workflow-error-c30", versionId: "v1" },
          },
          diagnosticArtifactRef: {
            kind: "diagnostic-artifact",
            reference: { entityId: "diagnostic-c30", versionId: "v1" },
          },
        },
      },
    });
    expect(denied).toMatchObject({
      kind: "failed",
      error: { code: "AUTHORIZATION_DENIED", category: "authorization", retryable: false },
    });
    // 重试（`transient-recovered`）不绕过权限失败：业务面零补写。
    expect(
      (await rowsOf(run.runRef)).map(
        (row) => `${row.resultKind}/${row.resultId}/${row.resultVersionId}`,
      ),
    ).toEqual(rowsBefore.map((row) => `${row.resultKind}/${row.resultId}/${row.resultVersionId}`));
    expect(await auditCount()).toBe(auditBefore);

    // 权限恢复后，陈旧版本仍以不可重试冲突收口：重试不绕过并发冲突。
    harness.runtimeAuthorization.restore();
    await expect(
      harness.riskFlowRuntime.resume({
        projectId: PROJECT_ID,
        actorId: ACTOR_ID,
        authorization: authorizationFor("manage-assistant-task", [SPACE_A, SPACE_B]),
        commandId: "c30-resume-stale",
        idempotencyKey: "c30-resume-stale",
        issuedAt: TIMESTAMP,
        validAt: TIMESTAMP,
        runRef: run.runRef,
        expectedRunVersionId: sha("stale-run-version"),
        resumeCause: { kind: "transient-recovered" },
      }),
    ).rejects.toMatchObject({
      error: { code: "VERSION_CONFLICT", retryable: false, detailCode: "stale_version" },
    });
    expect(
      (await rowsOf(run.runRef)).map(
        (row) => `${row.resultKind}/${row.resultId}/${row.resultVersionId}`,
      ),
    ).toEqual(rowsBefore.map((row) => `${row.resultKind}/${row.resultId}/${row.resultVersionId}`));
    expect(await auditCount()).toBe(auditBefore);
  }, 120_000);

  it("D55 显式批次隔离同输入运行，同批次重投且同键换批次拒绝", async () => {
    const command: StartWorkflowRunCommandV1 = {
      kind: "start-run",
      commandId: "d55-start-a",
      idempotencyKey: "d55-start-a",
      projectId: PROJECT_ID,
      actorId: ACTOR_ID,
      issuedAt: TIMESTAMP,
      authorization: authorizationFor("start-assessment", [SPACE_A, SPACE_B]),
      payload: {
        entryMode: "identify-and-assess",
        executionBatchId: "batch-a",
        graphVersion: GRAPH_VERSION,
        retryPolicyRef: RETRY_POLICY_REF,
        projectRevisionRef: PROJECT_REVISION_REF,
        spatialScopeRefs: [SPACE_A, SPACE_B],
        sourceVersionRefs: [SOURCE_VERSION_REF],
        assessmentContexts: [
          { spatialScopeRef: SPACE_A, applicabilityMetadataSnapshotRef: APPLICABILITY_A },
          { spatialScopeRef: SPACE_B, applicabilityMetadataSnapshotRef: APPLICABILITY_B },
        ],
      },
    };
    const first = await harness.riskFlowRuntime.workflowPort.startRun(command);
    expect(first.kind, JSON.stringify(first)).toBe("waiting");
    if (first.kind !== "waiting") return;
    const rowsBefore = await rowsOf(first.workflowRunRef);
    expect(await harness.riskFlowRuntime.workflowPort.startRun(command)).toEqual(first);
    expect(await rowsOf(first.workflowRunRef)).toEqual(rowsBefore);
    const payload = { ...command.payload, executionBatchId: "batch-b" };
    expect(
      await harness.riskFlowRuntime.workflowPort.startRun({ ...command, payload }),
    ).toMatchObject({ kind: "failed" });
    const second = await harness.riskFlowRuntime.workflowPort.startRun({
      ...command,
      commandId: "d55-start-b",
      idempotencyKey: "d55-start-b",
      payload,
    });
    expect(second.kind).toBe("waiting");
    if (second.kind !== "waiting") return;
    expect(second.workflowRunRef).not.toEqual(first.workflowRunRef);
    const firstRow = (await rowsOf(first.workflowRunRef)).find((r) => r.threadId !== undefined);
    const secondRow = (await rowsOf(second.workflowRunRef)).find((r) => r.threadId !== undefined);
    expect(secondRow?.threadId).not.toBe(firstRow?.threadId);
    expect(await rowsOf(first.workflowRunRef)).toEqual(rowsBefore);
  }, 120_000);

  it("同单元在途识别拒绝新批次，命令重放与其它单元启动独立", async () => {
    const processRef = {
      kind: "engineering-process" as const,
      reference: { entityId: "process-unit-run-lock", versionId: "v1" },
    };
    const unitA = { businessSpatialScopeRef: SPACE_A, engineeringProcessRef: processRef };
    const unitB = { businessSpatialScopeRef: SPACE_B, engineeringProcessRef: processRef };
    const command: StartWorkflowRunCommandV1 = {
      kind: "start-run",
      commandId: "unit-run-lock-a",
      idempotencyKey: "unit-run-lock-a",
      projectId: PROJECT_ID,
      actorId: ACTOR_ID,
      issuedAt: TIMESTAMP,
      authorization: authorizationFor("start-assessment", [SPACE_A, SPACE_B]),
      unit: unitA,
      payload: {
        entryMode: "identify-and-assess",
        executionBatchId: "unit-batch-a",
        graphVersion: GRAPH_VERSION,
        retryPolicyRef: RETRY_POLICY_REF,
        projectRevisionRef: PROJECT_REVISION_REF,
        spatialScopeRefs: [SPACE_A, SPACE_B],
        sourceVersionRefs: [SOURCE_VERSION_REF],
        assessmentContexts: [
          { spatialScopeRef: SPACE_A, applicabilityMetadataSnapshotRef: APPLICABILITY_A },
          { spatialScopeRef: SPACE_B, applicabilityMetadataSnapshotRef: APPLICABILITY_B },
        ],
      },
    };
    const first = await harness.riskFlowRuntime.workflowPort.startRun(command);
    expect(first.kind).toBe("waiting");
    expect(await harness.riskFlowRuntime.workflowPort.startRun(command)).toEqual(first);
    const blocked = await harness.riskFlowRuntime.workflowPort.startRun({
      ...command,
      commandId: "unit-run-lock-a-next",
      idempotencyKey: "unit-run-lock-a-next",
      payload: { ...command.payload, executionBatchId: "unit-batch-a-next" },
    });
    expect(blocked.kind).toBe("failed");
    const otherUnit = await harness.riskFlowRuntime.workflowPort.startRun({
      ...command,
      commandId: "unit-run-lock-b",
      idempotencyKey: "unit-run-lock-b",
      unit: unitB,
      payload: { ...command.payload, executionBatchId: "unit-batch-b" },
    });
    expect(otherUnit.kind).toBe("waiting");
  }, 120_000);

  it("D57 公共技术恢复将原retryable识别子运行交给C24.resume", async () => {
    const run = startCommandFor({
      runKey: "d57-child-retry",
      frozenRefs: IDENTIFY_FROZEN_REFS,
      pairing: [
        pairingOf({ space: SPACE_A, applicability: APPLICABILITY_A, monitoring: MONITORING_A }),
      ],
    });
    harness.identification.setAcceptedRiskRecordRefs([]);
    harness.identification.setReviewWaiting(undefined);
    harness.identification.resumes.length = 0;
    harness.identification.setRetryableFailure(true);
    try {
      await harness.riskFlowRuntime.start(run);
      await expect(applyPreparation(run.runRef)).resolves.toMatchObject({
        status: "retryable-failure",
      });
      const failed = await readLatestState(harness, run.runRef, "manage-assistant-task");
      expect(failed?.status).toBe("retryable-failure");
      const command = publicResumeCommandFor({
        runRef: run.runRef,
        stateVersion: failed!.runVersionId,
        key: "child-transient",
        resumeCause: {
          kind: "transient-recovered",
          workflowErrorRef: failed!.lastErrorRef!,
          diagnosticArtifactRef: {
            kind: "diagnostic-artifact",
            reference: { entityId: "synthetic-recovery-diagnostic", versionId: "v1" },
          },
        },
      });
      const resumed = await harness.riskFlowRuntime.workflowPort.resumeRun(command);
      expect(resumed.kind, JSON.stringify(resumed)).toBe("succeeded");
      expect(harness.identification.resumes).toHaveLength(1);
      const child = harness.identification.resumes[0]!;
      const latest = harness.identification.startOutcomes.at(-1)!;
      expect(child).toMatchObject({
        runRef: latest.state.runRef,
        expectedRunVersionId: latest.runVersionId,
        issuedInvocationId: command.commandId,
        authorizationBranch: "workflow.resume-run",
        resumeCause: { kind: "transient-recovered" },
      });
    } finally {
      harness.identification.setRetryableFailure(false);
    }
  }, 120_000);

  it("IP12 已完成识别保留历史复核引用时父图继续评估", async () => {
    const risk = riskRecordRef("ip12-historical-review");
    const run = startCommandFor({
      runKey: "ip12-historical-review",
      frozenRefs: IDENTIFY_FROZEN_REFS,
      pairing: [
        pairingOf({ space: SPACE_A, applicability: APPLICABILITY_A, monitoring: MONITORING_A }),
      ],
    });
    harness.pairingSpaces.set(refKey(risk), SPACE_A);
    harness.identification.setAcceptedRiskRecordRefs([risk]);
    harness.identification.setReviewWaiting(undefined);
    harness.assessment.setStatus("waiting", USER_CONFIRMATION_WAITING);
    const start = harness.identification.runtime.start.bind(harness.identification.runtime);
    const spy = vi
      .spyOn(harness.identification.runtime, "start")
      .mockImplementation(async (command) => {
        const result = await start(command);
        return {
          ...result,
          state: {
            ...result.state,
            status: "completed",
            approvalSubmissionRefs: [
              {
                kind: "approval-submission",
                reference: { entityId: "ip12-historical-review", versionId: "v1" },
                approvalPoint: "identification-acceptance",
                targetRef: {
                  kind: "identification-group",
                  reference: { entityId: "ip12-group", versionId: "v1" },
                },
              },
            ],
          },
        };
      });
    try {
      const result = await startAndApplyPreparation(run);
      expect(result).toMatchObject({ stage: "assessment", status: "waiting" });
      expect(result.assessmentRunRefs).toHaveLength(1);
      expect(result.lastWaitingRef).toEqual(USER_CONFIRMATION_WAITING);
    } finally {
      spy.mockRestore();
    }
  }, 120_000);

  it.each([false, true])(
    "IP12 识别技术恢复后的已验收风险继续进入评估，事件交错=%s",
    async (interleaved) => {
      const eventErrors: unknown[] = [];
      const risk = riskRecordRef("ip12-recovered");
      const risks = interleaved ? [risk, riskRecordRef("ip12-second")] : [risk];
      const run = startCommandFor({
        runKey: `ip12-child-retry-assess-${interleaved}`,
        frozenRefs: IDENTIFY_FROZEN_REFS,
        pairing: [
          pairingOf({ space: SPACE_A, applicability: APPLICABILITY_A, monitoring: MONITORING_A }),
        ],
      });
      for (const ref of risks) harness.pairingSpaces.set(refKey(ref), SPACE_A);
      harness.identification.setAcceptedRiskRecordRefs([]);
      harness.identification.setReviewWaiting(undefined);
      harness.identification.setRetryableFailure(true);
      harness.assessment.setStatus("waiting", USER_CONFIRMATION_WAITING);
      const assessmentBefore = harness.assessment.commands.length;
      try {
        await harness.riskFlowRuntime.start(run);
        const failed = await applyPreparation(run.runRef);
        expect(failed.status).toBe("retryable-failure");
        const failedState = await readLatestState(harness, run.runRef, "manage-assistant-task");
        harness.identification.setAcceptedRiskRecordRefs(risks);
        if (interleaved) {
          const originalResume = harness.identification.runtime.resume;
          const originalStart = harness.identification.runtime.start;
          let resumedChild: IdentificationGraphRunOutcomeV1 | undefined;
          vi.spyOn(harness.identification.runtime, "start").mockImplementation(
            async (command) => resumedChild ?? (await originalStart(command)),
          );
          vi.spyOn(harness.identification.runtime, "resume").mockImplementation(async (command) => {
            resumedChild = await originalResume(command);
            for (const ref of [...risks, risk])
              await harness.riskFlowRuntime
                .applyAcceptedRisk({
                  projectId: PROJECT_ID,
                  actorId: ACTOR_ID,
                  authorization: authorizationFor("manage-assistant-task", [SPACE_A, SPACE_B]),
                  authorizationBranch: "workflow.resume-run",
                  commandId: `ip12-risk-event:${ref.reference.entityId}`,
                  idempotencyKey: `ip12-risk-event:${ref.reference.entityId}`,
                  issuedAt: TIMESTAMP,
                  runRef: run.runRef,
                  identificationRunRef: resumedChild.state.runRef,
                  riskRecordRef: ref,
                })
                .catch((error: unknown) => {
                  eventErrors.push(error);
                });
            return resumedChild;
          });
        }
        const command = publicResumeCommandFor({
          runRef: run.runRef,
          stateVersion: failed.runVersionId,
          key: "ip12-recovered-risk",
          resumeCause: {
            kind: "transient-recovered",
            workflowErrorRef: failedState!.lastErrorRef!,
            diagnosticArtifactRef: {
              kind: "diagnostic-artifact",
              reference: { entityId: "ip12-diagnostic", versionId: "v1" },
            },
          },
        });
        const outcome = await harness.riskFlowRuntime.workflowPort.resumeRun(command);
        const latest = await readLatestState(harness, run.runRef, "manage-assistant-task");
        expect(latest, JSON.stringify(outcome)).toMatchObject({
          stage: "assessment",
          status: "waiting",
          acceptedRiskRecordRefs: risks,
        });
        expect(latest?.assessmentRunRefs).toHaveLength(risks.length);
        expect(harness.assessment.commands.slice(assessmentBefore)).toHaveLength(risks.length);
        for (const child of harness.assessment.commands.slice(assessmentBefore)) {
          expect(child.entryIdentity).toEqual(
            workflowEntryIdentityFor({
              entryMode: child.entryMode,
              projectId: child.projectId,
              frozenRefs: child.frozenRefs,
              reassessmentEntry: child.reassessmentEntry,
            }),
          );
        }
        const checkpoint = await harness.graph.getState({
          configurable: { thread_id: run.threadId },
        });
        expect(checkpoint.values).toMatchObject({ stage: latest?.stage, status: latest?.status });
        expect(eventErrors).toEqual([]);
      } finally {
        vi.restoreAllMocks();
        harness.identification.setRetryableFailure(false);
        harness.identification.setAcceptedRiskRecordRefs([]);
      }
    },
    120_000,
  );

  it.each(["run-version", "row", "receipt", "connection"] as const)(
    "IP12 C03 保留 %s 分类及已成立状态",
    async (fault) => {
      const run = startCommandFor({
        runKey: `ip12-conflict-${fault}`,
        frozenRefs: IDENTIFY_FROZEN_REFS,
        pairing: [
          pairingOf({ space: SPACE_A, applicability: APPLICABILITY_A, monitoring: MONITORING_A }),
        ],
      });
      harness.identification.setAcceptedRiskRecordRefs([]);
      harness.identification.setReviewWaiting(undefined);
      harness.identification.setRetryableFailure(true);
      try {
        await harness.riskFlowRuntime.start(run);
        const failed = await applyPreparation(run.runRef);
        const failedState = await readLatestState(harness, run.runRef, "manage-assistant-task");
        const rowsBefore = await rowsOf(run.runRef);
        if (fault === "receipt") {
          vi.spyOn(harness.ports.transactionUnit, "execute").mockRejectedValueOnce(
            makePersistenceError("IDEMPOTENCY_CONFLICT", "transaction.idempotency"),
          );
        } else if (fault === "row") {
          vi.spyOn(harness.ports.registrationStore, "registerRow").mockResolvedValueOnce({
            kind: "idempotency-conflict",
            priorCommandId: "ip12-existing-command",
          });
        } else {
          vi.spyOn(
            harness.ports.registrationStore,
            "assertCurrentRunVersion",
          ).mockRejectedValueOnce(
            makePersistenceError(
              fault === "connection" ? "CONNECTION_FAILED" : "IDEMPOTENCY_CONFLICT",
              "workflow-graph.run-version",
              fault === "connection",
            ),
          );
        }
        const resumed = await harness.riskFlowRuntime.workflowPort.resumeRun(
          publicResumeCommandFor({
            runRef: run.runRef,
            stateVersion: failed.runVersionId,
            key: `ip12-${fault}`,
            resumeCause: {
              kind: "transient-recovered",
              workflowErrorRef: failedState!.lastErrorRef!,
              diagnosticArtifactRef: {
                kind: "diagnostic-artifact",
                reference: { entityId: "ip12-diagnostic", versionId: "v1" },
              },
            },
          }),
        );
        expect(resumed).toMatchObject({
          kind: "failed",
          error: {
            code: fault === "connection" ? "TRANSIENT_FAILURE" : "IDEMPOTENCY_CONFLICT",
            retryable: fault === "connection",
          },
        });
        const latest = await readLatestState(harness, run.runRef, "manage-assistant-task");
        expect(latest?.status).toBe("retryable-failure");
        if (fault !== "connection") {
          expect(await rowsOf(run.runRef)).toEqual(rowsBefore);
          expect(latest?.runVersionId).toBe(failed.runVersionId);
          harness.identification.setRetryableFailure(false);
          const recovered = await harness.riskFlowRuntime.workflowPort.resumeRun(
            publicResumeCommandFor({
              runRef: run.runRef,
              stateVersion: failed.runVersionId,
              key: `ip12-after-${fault}`,
              resumeCause: {
                kind: "transient-recovered",
                workflowErrorRef: failedState!.lastErrorRef!,
                diagnosticArtifactRef: {
                  kind: "diagnostic-artifact",
                  reference: { entityId: "ip12-diagnostic", versionId: "v1" },
                },
              },
            }),
          );
          expect(recovered.kind).toBe("succeeded");
          expect(
            (await readLatestState(harness, run.runRef, "manage-assistant-task"))?.status,
          ).toBe("completed");
        }
      } finally {
        vi.restoreAllMocks();
        harness.identification.setRetryableFailure(false);
      }
    },
    120_000,
  );

  /** 识别阶段停在某个已知等待任务上的父运行：启动 → 绑定准备 → C24.start 返回该等待。 */
  const startWaitingOnIdentificationTask = async (input: {
    readonly key: string;
    readonly waitingFor: (runRef: WorkflowRunRefV1) => WaitingRefV1;
  }) => {
    harness.identification.commands.length = 0;
    harness.identification.resumes.length = 0;
    harness.identification.setAcceptedRiskRecordRefs([]);
    const run = startCommandFor({
      runKey: input.key,
      frozenRefs: IDENTIFY_FROZEN_REFS,
      pairing: [
        pairingOf({ space: SPACE_A, applicability: APPLICABILITY_A, monitoring: MONITORING_A }),
      ],
    });
    const waiting = input.waitingFor(run.runRef);
    harness.identification.setReviewWaiting(waiting);
    const started = await harness.riskFlowRuntime.start(run);
    expect(started.lastWaitingRef?.kind).toBe("knowledge-preparation");
    const applied = await applyPreparation(run.runRef);
    // 父运行如实登记子运行等待的同一任务，且尚未转交任何恢复结果。
    expect(applied.lastWaitingRef).toEqual(waiting);
    expect(harness.identification.resumes).toEqual([]);
    const assessmentBefore = harness.assessment.commands.length;
    return { run, waiting, stateVersion: applied.runVersionId, assessmentBefore };
  };

  it.each([
    { code: "AUTHORIZATION_DENIED", retryable: false },
    { code: "CHECKPOINT_INCONSISTENT", retryable: false },
    { code: "RETRYABLE_INFRASTRUCTURE_FAILURE", retryable: true },
  ] as const)("D79 父恢复保留C24运行异常分类 $code", async ({ code, retryable }) => {
    const { agentTaskRef, result } = completedAgentTaskResultFixture();
    const { run, stateVersion, assessmentBefore } = await startWaitingOnIdentificationTask({
      key: `d79-${code}`,
      waitingFor: () => ({ kind: "agent-task", agentTaskRef }),
    });
    const failure = new IdentificationGraphRunErrorV1({
      schemaVersion: "1",
      code,
      retryable,
      stage: "I4",
      detailCode: "child-stable-failure",
      occurredAt: TIMESTAMP,
    });
    expect(
      toRiskFlowGraphError({ stage: "identification", error: failure, occurredAt: TIMESTAMP }),
    ).toMatchObject({
      code,
      retryable,
      stage: "identification",
      detailCode: "child-stable-failure",
    });
    const resumeChild = harness.identification.runtime.resume;
    harness.identification.runtime.resume = async () => {
      throw failure;
    };
    try {
      const outcome = await harness.riskFlowRuntime.workflowPort.resumeRun(
        publicResumeCommandFor({
          runRef: run.runRef,
          stateVersion,
          key: `d79-${code}`,
          resumeCause: { kind: "agent-task-completed", agentTaskResultRef: result },
        }),
      );
      expect(outcome.kind).toBe("failed");
      const state = await readLatestState(harness, run.runRef, "manage-assistant-task");
      expect(state?.status).toBe(retryable ? "retryable-failure" : "terminal-failure");
      expect(state?.lastErrorRef?.reference.entityId).toContain("child-stable-failure");
      expect(harness.assessment.commands).toHaveLength(assessmentBefore);
    } finally {
      harness.identification.runtime.resume = resumeChild;
    }
  });

  it.each([
    { failed: false, failOnce: false },
    { failed: false, failOnce: true },
    { failed: true, failOnce: false },
    { failed: true, failOnce: true },
  ])(
    "D54/D105 公共任务通知保留原识别等待，任务失败：$failed，父先技术失败：$failOnce",
    async ({ failed, failOnce }) => {
      const { agentTaskRef, result } = completedAgentTaskResultFixture();
      const resumeCause: ResumeCauseV1 = failed
        ? { kind: "agent-task-failed", agentTaskRef }
        : { kind: "agent-task-completed", agentTaskResultRef: result };
      const { run, waiting, stateVersion, assessmentBefore } =
        await startWaitingOnIdentificationTask({
          key: `d54-agent-task-${failed}-${failOnce}`,
          waitingFor: () => ({ kind: "agent-task", agentTaskRef }),
        });
      let command = publicResumeCommandFor({
        runRef: run.runRef,
        stateVersion,
        key: `agent-task-${failed}-${failOnce}`,
        resumeCause,
      });

      if (failed && !failOnce) {
        const wrongTask = publicResumeCommandFor({
          runRef: run.runRef,
          stateVersion,
          key: "wrong-failed-task",
          resumeCause: {
            kind: "agent-task-failed",
            agentTaskRef: {
              ...agentTaskRef,
              reference: { ...agentTaskRef.reference, versionId: "wrong" },
            },
          },
        });
        expect((await harness.riskFlowRuntime.workflowPort.resumeRun(wrongTask)).kind).toBe(
          "failed",
        );
        expect(harness.identification.resumes).toHaveLength(0);
        expect(
          (await readLatestState(harness, run.runRef, "manage-assistant-task"))?.runVersionId,
        ).toBe(stateVersion);
      }

      if (failOnce) {
        const resumeChild = harness.identification.runtime.resume;
        harness.identification.runtime.resume = async () => {
          throw new TypeError("injected child resume failure before effects");
        };
        try {
          expect((await harness.riskFlowRuntime.workflowPort.resumeRun(command)).kind).toBe(
            "failed",
          );
        } finally {
          harness.identification.runtime.resume = resumeChild;
        }
        const failed = await readLatestState(harness, run.runRef, "manage-assistant-task");
        expect(failed?.status).toBe("retryable-failure");
        expect(harness.identification.resumes).toHaveLength(0);
        command = publicResumeCommandFor({
          runRef: run.runRef,
          stateVersion: failed!.runVersionId,
          key: `agent-task-after-technical-failure-${failed}`,
          resumeCause,
        });
      }
      const outcome = await harness.riskFlowRuntime.workflowPort.resumeRun(command);
      expect(outcome.kind, JSON.stringify(outcome)).toBe("succeeded");

      // 恰恰一次 C24 恢复，保留原通知与任务身份。
      expect(harness.identification.resumes).toHaveLength(1);
      const child = harness.identification.resumes[0]!;
      expect(child.resumeCause).toEqual(failed ? resumeCause : { ...resumeCause, agentTaskRef });
      // 同一等待任务：转交的任务就是父运行按其等待事实登记的那一个。
      expect(child.resumeCause).toMatchObject({ agentTaskRef: waiting.agentTaskRef });
      // 精确子运行与版本：只沿用 C24.start 交给父运行的那一个。
      const childStart = harness.identification.startOutcomes.at(-1)!;
      expect(child.runRef).toEqual(childStart.state.runRef);
      expect(child.expectedRunVersionId).toBe(childStart.runVersionId);
      // 父控制身份与分支：本次公开恢复命令的签发身份，不是子运行自己的入口。
      expect(child).toMatchObject({
        projectId: PROJECT_ID,
        actorId: ACTOR_ID,
        issuedInvocationId: command.commandId,
        authorizationBranch: "workflow.resume-run",
        authorization: command.authorization,
      });
      // 转交后父可观察状态按真实子结果收口：本替身恢复为运行中且无已验收风险。
      const state = await readLatestState(harness, run.runRef, "manage-assistant-task");
      expect(state?.status).toBe("completed");
      expect(state?.identificationRunRef).toEqual(childStart.state.runRef);
      expect(state?.lastWaitingRef).toBeUndefined();
      expect(state?.resultRef).toBeDefined();
      expect(harness.assessment.commands).toHaveLength(assessmentBefore);
    },
    120_000,
  );

  it.each(["checks", "facts"] as const)(
    "规则补充经公开恢复传到原C24子运行，其他等待不能借用：%s",
    async (kind) => {
      const taskRef = {
        ...completedAgentTaskResultFixture().agentTaskRef,
        taskType: "rule-fact-extraction" as const,
      };
      const { run, stateVersion } = await startWaitingOnIdentificationTask({
        key: `project-rule-supplement-${kind}`,
        waitingFor: () =>
          kind === "facts"
            ? { kind: "agent-task", agentTaskRef: taskRef }
            : {
                kind: "project-rule-check",
                inputSnapshotRef: {
                  kind: "identification-input-snapshot",
                  reference: { entityId: "original-input", versionId: "1" },
                },
                workItemRefs: [
                  {
                    kind: "identification-work-item",
                    reference: { entityId: "original-work", versionId: "1" },
                  },
                ],
              },
      });
      const cause =
        kind === "facts"
          ? {
              kind: "rule-facts-available" as const,
              agentTaskRef: taskRef,
              factSetRef: {
                kind: "content-artifact" as const,
                reference: { entityId: "partial-facts", versionId: `sha256:${"a".repeat(64)}` },
              },
            }
          : {
              kind: "project-rule-checks-ready" as const,
              selections: [
                {
                  requiredManifestRef: {
                    kind: "content-artifact" as const,
                    reference: {
                      entityId: "original-required",
                      versionId: `sha256:${"a".repeat(64)}`,
                    },
                  },
                  ruleRef: { entityId: "rule", versionId: "1" },
                  checkRefs: [{ entityId: "check", versionId: "1" }],
                },
              ],
            };
      const command = publicResumeCommandFor({
        runRef: run.runRef,
        stateVersion,
        key: `rule-check-resume-${kind}`,
        resumeCause: cause,
      });
      expect(await harness.riskFlowRuntime.workflowPort.resumeRun(command)).toMatchObject({
        kind: "succeeded",
      });
      expect(harness.identification.resumes).toHaveLength(1);
      const child = harness.identification.resumes[0]!;
      expect(child.resumeCause).toEqual(cause);
      expect(child.runRef).toEqual(harness.identification.startOutcomes.at(-1)!.state.runRef);
      const other = await startWaitingOnIdentificationTask({
        key: `wrong-rule-check-wait-${kind}`,
        waitingFor: () => ({
          kind: "knowledge-preparation",
          knowledgePreparationTaskRef: {
            kind: "knowledge-preparation-task",
            reference: { entityId: "other-wait", versionId: "1" },
          },
        }),
      });
      expect(
        await harness.riskFlowRuntime.workflowPort.resumeRun(
          publicResumeCommandFor({
            runRef: other.run.runRef,
            stateVersion: other.stateVersion,
            key: `wrong-rule-check-${kind}`,
            resumeCause: cause,
          }),
        ),
      ).toMatchObject({ kind: "failed" });
      expect(harness.identification.resumes).toHaveLength(0);
    },
    120_000,
  );

  it("D54 review-resolved 恢复沿用精确 C24 子运行与原公开命令身份", async () => {
    const approvalDecisionRef = ApprovalDecisionRefV1Schema.parse({
      kind: "approval-decision",
      reference: { entityId: "review-decision-c30-d54", versionId: "v1" },
    });
    const approvalSubmissionRef = {
      kind: "approval-submission",
      reference: { entityId: "review-task-c30-d54", versionId: "v1" },
      approvalPoint: "identification-acceptance",
      targetRef: {
        kind: "identification-group",
        reference: { entityId: "identification-group-c30-d54", versionId: "v1" },
      },
    } as const;
    const { run, stateVersion } = await startWaitingOnIdentificationTask({
      key: "d54-review-resolved",
      waitingFor: () => ({ kind: "approval", approvalSubmissionRef }),
    });
    const command = publicResumeCommandFor({
      runRef: run.runRef,
      stateVersion,
      key: "review-resolved",
      resumeCause: { kind: "review-resolved", approvalDecisionRef, approvalSubmissionRef },
    });

    expect((await harness.riskFlowRuntime.workflowPort.resumeRun(command)).kind).toBe("succeeded");
    expect(harness.identification.resumes).toHaveLength(1);
    const child = harness.identification.resumes[0]!;
    expect(child.resumeCause).toEqual({
      kind: "review-resolved",
      approvalDecisionRef,
      approvalSubmissionRef,
    });
    const childStart = harness.identification.startOutcomes.at(-1)!;
    expect(child.runRef).toEqual(childStart.state.runRef);
    expect(child.expectedRunVersionId).toBe(childStart.runVersionId);
    expect(child).toMatchObject({
      issuedInvocationId: command.commandId,
      authorizationBranch: "workflow.resume-run",
      authorization: command.authorization,
    });
    const state = await readLatestState(harness, run.runRef, "manage-assistant-task");
    expect(state?.status).toBe("completed");
    expect(state?.identificationRunRef).toEqual(childStart.state.runRef);
  }, 120_000);
});

/** D54 公共 `workflow.resume-run` 命令：恢复原因就是事件正文，父运行必须原样转交。 */
const publicResumeCommandFor = (input: {
  readonly runRef: WorkflowRunRefV1;
  readonly stateVersion: string;
  readonly key: string;
  readonly resumeCause: ResumeCauseV1;
}): ResumeWorkflowRunCommandV1 => ({
  kind: "resume-run",
  commandId: `c30-d54-resume:${input.key}`,
  idempotencyKey: `c30-d54-resume:${input.key}`,
  projectId: PROJECT_ID,
  actorId: ACTOR_ID,
  issuedAt: TIMESTAMP,
  authorization: authorizationFor("manage-assistant-task", [SPACE_A, SPACE_B]),
  payload: {
    workflowRunRef: input.runRef,
    expectedStateVersion: input.stateVersion,
    resumeCause: input.resumeCause,
  },
});

/** 合成样本：D54 恢复所用的已启动检索复核任务与完成结果引用，不代表真实业务数据。 */
const completedAgentTaskResultFixture = (): {
  readonly agentTaskRef: AgentTaskRefV1;
  readonly result: AgentTaskResultRefV1;
} => {
  const agentTaskRef = AgentTaskRefV1Schema.parse({
    kind: "agent-task",
    reference: { entityId: "agent-task-c30-d54", versionId: "v1" },
    taskType: "retrieval-review",
    triggerMode: "embedded",
    modelDeploymentRef: { entityId: "model-deployment-c30-d54", versionId: "v1" },
    promptTemplateRef: { entityId: "prompt-template-c30-d54", versionId: "v1" },
    toolPolicyRef: { entityId: "tool-policy-c30-d54", versionId: "v1" },
    budgetPolicyRef: { entityId: "budget-policy-c30-d54", versionId: "v1" },
    incrementSchemaRef: { entityId: "increment-schema-c30-d54", versionId: "v1" },
    validationPolicyRef: { entityId: "validation-policy-c30-d54", versionId: "v1" },
  });
  return {
    agentTaskRef,
    result: AgentTaskResultRefV1Schema.parse({
      kind: "agent-task-result",
      reference: { entityId: "agent-task-result-c30-d54", versionId: "v1" },
      status: "completed",
      agentTaskRef,
      incrementRef: {
        kind: "retrieval-artifact-set",
        reference: { entityId: "retrieval-artifact-set-c30-d54", versionId: "v1" },
      },
    }),
  };
};

describe("C30 父运行图运行时（检查点写入失败后恢复对账）", () => {
  let postgres: PostgresTestFixture;
  let harness: RiskFlowHarnessV1;
  const checkpointOptions = { checkpointStageResultsUsable: false };

  beforeAll(async () => {
    postgres = await startPostgresFixture();
    await runPostgresMigrations({
      connection: postgres.migrator,
      migrationRoot: postgres.productionMigrationRoot,
      additionalMigrationRoots: [postgres.fixtureMigrationRoot],
    });
    harness = await startHarness(postgres, checkpointOptions);
  }, 300_000);

  afterAll(async () => {
    await harness?.close().catch(() => undefined);
    await postgres?.close().catch(() => undefined);
  }, 120_000);

  it("已登记准备事实领先检查点时从原运行恢复到真实等待点", async () => {
    const run = startCommandFor({
      runKey: "checkpoint-provable-recovery",
      frozenRefs: IDENTIFY_FROZEN_REFS,
      pairing: [
        pairingOf({ space: SPACE_A, applicability: APPLICABILITY_A, monitoring: MONITORING_A }),
      ],
    });
    checkpointOptions.checkpointStageResultsUsable = false;
    await expect(harness.riskFlowRuntime.start(run)).rejects.toMatchObject({
      error: { code: "CHECKPOINT_INCONSISTENT", retryable: false },
    });
    const cursor = await readLatestState(harness, run.runRef, "manage-assistant-task");
    expect(cursor?.stage).toBe("identification");
    checkpointOptions.checkpointStageResultsUsable = true;
    try {
      const recovered = await harness.riskFlowRuntime.resume({
        projectId: PROJECT_ID,
        actorId: ACTOR_ID,
        authorization: authorizationFor("manage-assistant-task", [SPACE_A, SPACE_B]),
        commandId: "c30-recover-committed-prepare",
        idempotencyKey: "c30-recover-committed-prepare",
        issuedAt: TIMESTAMP,
        validAt: TIMESTAMP,
        runRef: run.runRef,
        expectedRunVersionId: cursor!.runVersionId,
        resumeCause: { kind: "reevaluate", reasonCode: "checkpoint-write-recovered" },
      });
      expect(recovered.runRef).toEqual(run.runRef);
      expect(recovered.status).toBe("waiting");
      expect(recovered.lastWaitingRef?.kind).toBe("knowledge-preparation");
    } finally {
      checkpointOptions.checkpointStageResultsUsable = false;
    }
  }, 120_000);
});

/**
 * C41 接线等待/恢复门：等待模式的预测运行只认人工采纳事实。
 *
 * 与上一组用例相同只能真实 PostgreSQL + 真实 LangGraph + 真实 C03/C04，唯一差别是 C05 复验身份
 * 只授权一个空间（等待门要求唯一已授权空间，且登记行的授权范围摘要必须与复验结果逐项一致）。
 */
describe("C30 人工决定等待门（唯一已授权空间）", () => {
  let postgres: PostgresTestFixture;
  let harness: RiskFlowHarnessV1;

  beforeAll(async () => {
    postgres = await startPostgresFixture();
    await runPostgresMigrations({
      connection: postgres.migrator,
      migrationRoot: postgres.productionMigrationRoot,
      additionalMigrationRoots: [postgres.fixtureMigrationRoot],
    });
    harness = await startHarness(postgres, { authorizationScopes: [SPACE_A] });
    // 评估子运行替身停在人工确认等待：父运行据此如实登记等待，不猜测结论。
    harness.assessment.setStatus("waiting", USER_CONFIRMATION_WAITING);
  }, 300_000);

  afterAll(async () => {
    await harness?.close().catch(() => undefined);
    await postgres?.close().catch(() => undefined);
  }, 120_000);

  const rowsOf = (runRef: WorkflowRunRefV1): Promise<readonly WorkflowGraphResultRowV1[]> =>
    harness.adapter.registrationStore.listRunRows({
      projectId: PROJECT_ID,
      runId: runRef.reference.entityId,
    });

  /** C30 业务事实的审计条目数（工件读访问审计不属于业务补写，不计入）。 */
  const auditCount = async (): Promise<number> => {
    const result = await postgres.adminPool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM audit.entries WHERE project_id = $1 AND action LIKE 'risk-flow-%'",
      [PROJECT_ID],
    );
    return Number(result.rows[0]?.count ?? "0");
  };

  /** 每个用例一份独立冻结输入：运行身份由冻结引用派生，用例之间不得命中同一运行。 */
  const forecastEntryFor = (variant: string, waitForDecision: boolean) => {
    const refs = {
      adoptedRecommendationRef: {
        kind: "response-recommendation" as const,
        reference: { entityId: `response-recommendation-c30-${variant}`, versionId: "v1" },
      },
      preActionMonitoringSnapshotRef: {
        kind: "monitoring-snapshot" as const,
        reference: { entityId: `monitoring-forecast-c30-${variant}`, versionId: "v1" },
      },
      assessmentBasisReleaseSetRef: {
        kind: "assessment-basis-release-set" as const,
        reference: { entityId: `basis-forecast-c30-${variant}`, versionId: "v1" },
      },
      frozenAssessmentBasisRef: {
        kind: "assessment-input-snapshot" as const,
        reference: { entityId: `assessment-input-forecast-c30-${variant}`, versionId: "v1" },
      },
    };
    const { adoptedRecommendationRef, preActionMonitoringSnapshotRef } = refs;
    return {
      refs,
      runRef: workflowRunIdentityFor({
        projectId: PROJECT_ID,
        entryMode: "forecast-response",
        entryIdentity: workflowEntryIdentityFor({
          entryMode: "forecast-response",
          projectId: PROJECT_ID,
          frozenRefs: [
            adoptedRecommendationRef,
            preActionMonitoringSnapshotRef,
            refs.assessmentBasisReleaseSetRef,
            refs.frozenAssessmentBasisRef,
          ],
        }),
        graphVersion: GRAPH_VERSION,
      }).runRef,
      payload: {
        entryMode: "forecast-response" as const,
        graphVersion: GRAPH_VERSION,
        retryPolicyRef: RETRY_POLICY_REF,
        ...refs,
        ...(waitForDecision ? { waitForDecision: true as const } : {}),
      },
    };
  };

  it("命令身份绑定先于图调用：同键异载荷失败，重放不产生第二次绑定审计", async () => {
    harness.assessment.commands.length = 0;
    const entry = forecastEntryFor("binding", true);
    const command: StartWorkflowRunCommandV1 = {
      kind: "start-run",
      commandId: "c30-start-run-bound",
      idempotencyKey: "c30-start-run-bound",
      projectId: PROJECT_ID,
      actorId: ACTOR_ID,
      issuedAt: TIMESTAMP,
      authorization: authorizationFor("start-assessment", [SPACE_A]),
      payload: entry.payload,
    };
    /** 命令身份绑定审计：只按命令身份查，不按运行分区（绑定早于任何图登记）。 */
    const boundAuditRows = async () => {
      const result = await postgres.adminPool.query<{ action: string; command_id: string }>(
        "SELECT action, command_id FROM audit.entries WHERE project_id = $1 AND command_id = $2 AND action = 'workflow.start-run-bound'",
        [PROJECT_ID, command.commandId],
      );
      return result.rows;
    };
    const started = await harness.riskFlowRuntime.workflowPort.startRun(command);
    expect(started.kind).toBe("waiting");
    if (started.kind !== "waiting") return;
    expect(started.workflowRunRef).toEqual(entry.runRef);

    // 绑定审计与运行登记审计分别描述各自事实；绑定只写一次。
    const boundAudit = await boundAuditRows();
    expect(boundAudit).toHaveLength(1);
    expect(boundAudit[0]).toMatchObject({ action: "workflow.start-run-bound" });

    // 同命令身份重放：不重复绑定审计，也不产生第二个运行。
    const replay = await harness.riskFlowRuntime.workflowPort.startRun(command);
    expect(replay.kind === "waiting" ? replay.workflowRunRef : undefined).toEqual(entry.runRef);
    expect(await boundAuditRows()).toHaveLength(1);

    // 同键异载荷：绑定阶段即失败，不进入第二个图/评估运行。
    const conflicting = await harness.riskFlowRuntime.workflowPort.startRun({
      ...command,
      payload: forecastEntryFor("binding-other", true).payload,
    });
    expect(conflicting.kind).toBe("failed");
    expect(harness.assessment.commands).toEqual([]);
    expect(await boundAuditRows()).toHaveLength(1);
  }, 120_000);

  it("C41/S1 等待模式的预测运行只登记等待与入口事实，同键重放返回同一运行引用", async () => {
    harness.assessment.commands.length = 0;
    harness.humanDecisionProof.queries.length = 0;
    const entry = forecastEntryFor("waiting-replay", true);
    const command: StartWorkflowRunCommandV1 = {
      kind: "start-run",
      commandId: "c30-forecast-waiting",
      idempotencyKey: "c30-forecast-waiting",
      projectId: PROJECT_ID,
      actorId: ACTOR_ID,
      issuedAt: TIMESTAMP,
      authorization: authorizationFor("start-assessment", [SPACE_A]),
      payload: entry.payload,
    };
    const started = await harness.riskFlowRuntime.workflowPort.startRun(command);
    expect(started.kind).toBe("waiting");
    if (started.kind !== "waiting") return;
    // 等待引用自带精确建议与唯一已授权空间；运行引用由公式派生并原样返回，调用方不自行派生。
    expect(started.waiting).toMatchObject({
      kind: "human-decision",
      responseRecommendationRef: entry.refs.adoptedRecommendationRef,
      spatialScopeRef: SPACE_A,
    });
    expect(started.workflowRunRef).toEqual(entry.runRef);

    // 等待态零评估、零预测：没有评估子运行启动，也没有评估子运行路由行。
    expect(harness.assessment.commands).toEqual([]);
    const rows = await rowsOf(entry.runRef);
    expect(rows.filter((row) => row.resultKind === "waiting")).toHaveLength(1);
    expect(
      rows.filter(
        (row) => row.resultKind === "route-decision" && row.routeKind === "assessment-sub-run",
      ),
    ).toEqual([]);
    const waitingRow = rows.find((row) => row.resultKind === "waiting");
    if (waitingRow?.waitingRef?.kind !== "human-decision") {
      throw new TypeError("waiting row must carry the human decision reference");
    }
    // 等待行的决定路由引用就是本运行登记的入口路由引用（同一身份，可据它请求采纳证明）。
    expect(
      rows.some(
        (row) =>
          row.resultKind === "route-decision" &&
          row.routeKind === "entry-accepted" &&
          row.routeDecisionRef?.reference.entityId ===
            waitingRow.waitingRef.routeDecisionRef.reference.entityId &&
          row.routeDecisionRef?.reference.versionId ===
            waitingRow.waitingRef.routeDecisionRef.reference.versionId,
      ),
    ).toBe(true);
    const state = await readLatestState(harness, entry.runRef, "start-assessment");
    expect(state?.status).toBe("waiting");
    expect(state?.stage).toBe("assessment");

    // 同一命令身份重放：命中同一运行引用与同一登记事实，不产生第二个等待或子运行。
    const replay = await harness.riskFlowRuntime.workflowPort.startRun(command);
    expect(replay.kind).toBe("waiting");
    expect(replay.kind === "waiting" ? replay.workflowRunRef : undefined).toEqual(entry.runRef);
    expect(harness.assessment.commands).toEqual([]);
    const rowsAfterReplay = await rowsOf(entry.runRef);
    expect(
      rowsAfterReplay.map((row) => `${row.resultKind}/${row.resultId}/${row.resultVersionId}`),
    ).toEqual(rows.map((row) => `${row.resultKind}/${row.resultId}/${row.resultVersionId}`));
  }, 120_000);

  it("C41/S1 等待中的预测运行收到其它恢复原因一律失败关闭且零预测", async () => {
    harness.assessment.commands.length = 0;
    const entry = forecastEntryFor("other-cause", true);
    const started = await harness.riskFlowRuntime.workflowPort.startRun({
      kind: "start-run",
      commandId: "c30-forecast-waiting-other-cause",
      idempotencyKey: "c30-forecast-waiting-other-cause",
      projectId: PROJECT_ID,
      actorId: ACTOR_ID,
      issuedAt: TIMESTAMP,
      authorization: authorizationFor("start-assessment", [SPACE_A]),
      payload: entry.payload,
    });
    if (started.kind !== "waiting" || started.workflowRunRef === undefined) {
      throw new TypeError("waiting mode must return the registered run reference");
    }
    const runRef = started.workflowRunRef;
    const cursor = await readLatestState(harness, runRef, "manage-assistant-task");
    expect(cursor?.status).toBe("waiting");
    const rowsBefore = await rowsOf(runRef);
    const auditBefore = await auditCount();
    harness.humanDecisionProof.queries.length = 0;

    for (const resumeCause of [
      {
        kind: "user-confirmed" as const,
        userConfirmationRef: {
          kind: "user-confirmation" as const,
          reference: { entityId: "user-confirmation-waiting-gate", versionId: "v1" },
        },
      },
      {
        kind: "transient-recovered" as const,
        workflowErrorRef: {
          kind: "workflow-error" as const,
          reference: { entityId: "workflow-error-waiting-gate", versionId: "v1" },
        },
        diagnosticArtifactRef: {
          kind: "diagnostic-artifact" as const,
          reference: { entityId: "diagnostic-waiting-gate", versionId: "v1" },
        },
      },
    ]) {
      const denied = await harness.riskFlowRuntime.workflowPort.resumeRun({
        kind: "resume-run",
        commandId: `c30-resume-waiting-denied:${resumeCause.kind}`,
        idempotencyKey: `c30-resume-waiting-denied:${resumeCause.kind}`,
        projectId: PROJECT_ID,
        actorId: ACTOR_ID,
        issuedAt: TIMESTAMP,
        authorization: authorizationFor("manage-assistant-task", [SPACE_A]),
        payload: {
          workflowRunRef: runRef,
          expectedStateVersion: cursor?.runVersionId ?? "",
          resumeCause,
        },
      });
      expect(denied).toMatchObject({
        kind: "failed",
        error: { code: "BUSINESS_BLOCKED", category: "business-blocked", retryable: false },
      });
    }
    // 零预测、零补写，也不向 C41 证明端口发问。
    expect(harness.assessment.commands).toEqual([]);
    expect(harness.humanDecisionProof.queries).toEqual([]);
    expect(
      (await rowsOf(runRef)).map(
        (row) => `${row.resultKind}/${row.resultId}/${row.resultVersionId}`,
      ),
    ).toEqual(rowsBefore.map((row) => `${row.resultKind}/${row.resultId}/${row.resultVersionId}`));
    expect(await auditCount()).toBe(auditBefore);
    expect((await readLatestState(harness, runRef, "manage-assistant-task"))?.status).toBe(
      "waiting",
    );
  }, 120_000);

  it("C41/S2 人工采纳证明核对通过后恢复等待运行并建立唯一评估子运行", async () => {
    harness.assessment.commands.length = 0;
    const preparationWaiting: WaitingRefV1 = {
      kind: "business-preparation",
      stage: "A0",
      preparationRef: {
        kind: "workflow-run",
        reference: { entityId: "forecast-preparation-d136", versionId: "1" },
      },
      missingKinds: ["forecast-configuration"],
    };
    harness.assessment.setStatus("waiting", preparationWaiting);
    harness.humanDecisionProof.setMode("adopted");
    harness.humanDecisionProof.queries.length = 0;
    const entry = forecastEntryFor("commit", true);
    const started = await harness.riskFlowRuntime.workflowPort.startRun({
      kind: "start-run",
      commandId: "c30-forecast-commit",
      idempotencyKey: "c30-forecast-commit",
      projectId: PROJECT_ID,
      actorId: ACTOR_ID,
      issuedAt: TIMESTAMP,
      authorization: authorizationFor("start-assessment", [SPACE_A]),
      payload: entry.payload,
    });
    if (started.kind !== "waiting" || started.workflowRunRef === undefined) {
      throw new TypeError("waiting mode must return the registered run reference");
    }
    const runRef = started.workflowRunRef;
    const waitingRow = (await rowsOf(runRef)).find(
      (row) => row.resultKind === "waiting" && row.waitingRef?.kind === "human-decision",
    );
    if (waitingRow?.waitingRef?.kind !== "human-decision") {
      throw new TypeError("waiting row must carry the human decision reference");
    }
    const decisionRef = waitingRow.waitingRef.routeDecisionRef;
    const cursor = await readLatestState(harness, runRef, "manage-assistant-task");
    expect(cursor?.status).toBe("waiting");

    const resumed = await harness.riskFlowRuntime.workflowPort.resumeRun({
      kind: "resume-run",
      commandId: "c30-resume-human-decision-committed",
      idempotencyKey: "c30-resume-human-decision-committed",
      projectId: PROJECT_ID,
      actorId: ACTOR_ID,
      issuedAt: TIMESTAMP,
      authorization: authorizationFor("manage-assistant-task", [SPACE_A]),
      payload: {
        workflowRunRef: runRef,
        expectedStateVersion: cursor?.runVersionId ?? "",
        resumeCause: { kind: "human-decision-committed", routeDecisionRef: decisionRef },
      },
    });
    // 决定成立后父运行推进到评估阶段；子运行替身停在人工确认等待，因此父运行如实保持等待。
    expect(resumed.kind).toBe("waiting");
    expect(harness.humanDecisionProof.queries).toHaveLength(1);
    // 证明按恢复命令自身身份复验（真实 C05 下签发 id 与复验 id 必须一致）。
    expect(harness.humanDecisionProof.queries[0]?.queryId).toBe(
      "c30-resume-human-decision-committed",
    );
    expect(harness.humanDecisionProof.queries[0]?.payload).toEqual({
      routeDecisionRef: decisionRef,
      workflowRunRef: runRef,
      responseRecommendationRef: entry.refs.adoptedRecommendationRef,
    });
    // 恰好一个评估子运行，且它携带已证实的采纳决定引用与唯一已授权空间（A0/A2 的精确输入）。
    expect(harness.assessment.commands).toHaveLength(1);
    const childCommand = harness.assessment.commands[0];
    expect(childCommand?.parentRunRef).toEqual(runRef);
    expect(childCommand?.entryMode).toBe("forecast-response");
    expect(childCommand?.frozenRefs).toContainEqual(decisionRef);
    expect(childCommand?.frozenRefs).toContainEqual(SPACE_A);
    expect(childCommand?.frozenRefs).toContainEqual(entry.refs.frozenAssessmentBasisRef);
    expect(childCommand?.frozenRefs.filter((ref) => ref.kind === "route-decision")).toEqual([
      decisionRef,
    ]);
    // 决定引用以精确路由行登记，父运行据此可追溯来源。
    expect(
      (await rowsOf(runRef)).filter(
        (row) =>
          row.resultKind === "route-decision" && row.routeKind === "human-decision-committed",
      ),
    ).toHaveLength(1);
    const awaiting = await readLatestState(harness, runRef, "manage-assistant-task");
    expect(awaiting?.lastWaitingRef).toEqual(preparationWaiting);
    const original = harness.assessment.runtime.resume;
    const childResume = vi.fn(async (command) => ({
      runRef: command.runRef,
      runVersionId: command.expectedRunVersionId,
      status: "waiting" as const,
      stage: "A0" as const,
      assessmentRunRefs: [],
      lastWaitingRef: preparationWaiting,
    }));
    harness.assessment.runtime.resume = childResume;
    try {
      const continued = await harness.riskFlowRuntime.workflowPort.resumeRun(
        publicResumeCommandFor({
          runRef,
          stateVersion: awaiting!.runVersionId,
          key: "d136-after-adoption",
          resumeCause: {
            kind: "business-preparation-ready",
            preparationRef: preparationWaiting.preparationRef,
          },
        }),
      );
      expect(continued.kind).toBe("waiting");
      expect(childResume).toHaveBeenCalledOnce();
      expect(childResume.mock.calls[0]?.[0].runRef).toEqual(childCommand?.runRef);
      expect(harness.assessment.commands).toHaveLength(1);
      expect(harness.humanDecisionProof.queries).toHaveLength(1);
    } finally {
      harness.assessment.runtime.resume = original;
      harness.assessment.setStatus("waiting", USER_CONFIRMATION_WAITING);
    }
  }, 120_000);

  it("C41/S2 采纳证明失败或错配（运行/建议/空间）时保持等待且零预测", async () => {
    for (const mode of ["failed", "wrong-run", "wrong-recommendation", "wrong-scope"] as const) {
      harness.assessment.commands.length = 0;
      harness.humanDecisionProof.setMode("adopted");
      const entry = forecastEntryFor(`proof-${mode}`, true);
      const started = await harness.riskFlowRuntime.workflowPort.startRun({
        kind: "start-run",
        commandId: `c30-forecast-proof-${mode}`,
        idempotencyKey: `c30-forecast-proof-${mode}`,
        projectId: PROJECT_ID,
        actorId: ACTOR_ID,
        issuedAt: TIMESTAMP,
        authorization: authorizationFor("start-assessment", [SPACE_A]),
        payload: entry.payload,
      });
      if (started.kind !== "waiting" || started.workflowRunRef === undefined) {
        throw new TypeError("waiting mode must return the registered run reference");
      }
      const runRef = started.workflowRunRef;
      const waitingRow = (await rowsOf(runRef)).find(
        (row) => row.resultKind === "waiting" && row.waitingRef?.kind === "human-decision",
      );
      if (waitingRow?.waitingRef?.kind !== "human-decision") {
        throw new TypeError("waiting row must carry the human decision reference");
      }
      const cursor = await readLatestState(harness, runRef, "manage-assistant-task");
      const rowsBefore = await rowsOf(runRef);
      harness.humanDecisionProof.setMode(mode);

      const denied = await harness.riskFlowRuntime.workflowPort.resumeRun({
        kind: "resume-run",
        commandId: `c30-resume-proof-denied:${mode}`,
        idempotencyKey: `c30-resume-proof-denied:${mode}`,
        projectId: PROJECT_ID,
        actorId: ACTOR_ID,
        issuedAt: TIMESTAMP,
        authorization: authorizationFor("manage-assistant-task", [SPACE_A]),
        payload: {
          workflowRunRef: runRef,
          expectedStateVersion: cursor?.runVersionId ?? "",
          resumeCause: {
            kind: "human-decision-committed",
            routeDecisionRef: waitingRow.waitingRef.routeDecisionRef,
          },
        },
      });
      expect(denied).toMatchObject({
        kind: "failed",
        error: { code: "BUSINESS_BLOCKED", blockerKind: "human-decision-not-committed" },
      });
      // 保持等待、零预测、零补写：不追加决定路由行，也不启动评估子运行。
      expect(harness.assessment.commands).toEqual([]);
      const rowsAfter = await rowsOf(runRef);
      expect(
        rowsAfter.map((row) => `${row.resultKind}/${row.resultId}/${row.resultVersionId}`),
      ).toEqual(
        rowsBefore.map((row) => `${row.resultKind}/${row.resultId}/${row.resultVersionId}`),
      );
      expect(rowsAfter.filter((row) => row.routeKind === "human-decision-committed")).toEqual([]);
      expect((await readLatestState(harness, runRef, "manage-assistant-task"))?.status).toBe(
        "waiting",
      );
    }
    harness.humanDecisionProof.setMode("adopted");
  }, 300_000);

  it("C41/S2 等待模式之外不改变入口语义，且不猜测空间", async () => {
    harness.assessment.commands.length = 0;
    // 非等待调度：`forecast-response` 保持原语义（冻结集合不含空间与决定引用，直接进入评估阶段）。
    const entry = forecastEntryFor("default-semantics", false);
    const started = await harness.riskFlowRuntime.workflowPort.startRun({
      kind: "start-run",
      commandId: "c30-forecast-default-semantics",
      idempotencyKey: "c30-forecast-default-semantics",
      projectId: PROJECT_ID,
      actorId: ACTOR_ID,
      issuedAt: TIMESTAMP,
      authorization: authorizationFor("start-assessment", [SPACE_A]),
      payload: entry.payload,
    });
    expect(started.kind).not.toBe("failed");
    expect(harness.assessment.commands).toHaveLength(1);
    expect(harness.assessment.commands[0]?.frozenRefs).not.toContainEqual(SPACE_A);
    expect(
      harness.assessment.commands[0]?.frozenRefs.filter((ref) => ref.kind === "route-decision"),
    ).toEqual([]);

    // 等待模式但不支持的空间范围（多于一个已授权空间）：类型化失败收口，绝不猜测空间。
    const ambiguous = forecastEntryFor("ambiguous-space", true);
    const denied = await harness.riskFlowRuntime.workflowPort.startRun({
      kind: "start-run",
      commandId: "c30-forecast-waiting-ambiguous-space",
      idempotencyKey: "c30-forecast-waiting-ambiguous-space",
      projectId: PROJECT_ID,
      actorId: ACTOR_ID,
      issuedAt: TIMESTAMP,
      authorization: authorizationFor("start-assessment", [SPACE_A, SPACE_B]),
      payload: ambiguous.payload,
    });
    expect(denied).toMatchObject({
      kind: "failed",
      error: {
        code: "BUSINESS_BLOCKED",
        blockerKind: "wait-for-decision-unsupported",
        stageCode: "preparing",
      },
    });
    expect(harness.assessment.commands).toHaveLength(1);
  }, 120_000);
});

describe("C30 风险验收入口（写路由前的精确子运行与取消态核对）", () => {
  let postgres: PostgresTestFixture;
  let harness: RiskFlowHarnessV1;

  beforeAll(async () => {
    postgres = await startPostgresFixture();
    await runPostgresMigrations({
      connection: postgres.migrator,
      migrationRoot: postgres.productionMigrationRoot,
      additionalMigrationRoots: [postgres.fixtureMigrationRoot],
    });
    harness = await startHarness(postgres);
  }, 300_000);

  afterAll(async () => {
    await harness?.close().catch(() => undefined);
    await postgres?.close().catch(() => undefined);
  }, 120_000);

  const rowsOf = (runRef: WorkflowRunRefV1): Promise<readonly WorkflowGraphResultRowV1[]> =>
    harness.adapter.registrationStore.listRunRows({
      projectId: PROJECT_ID,
      runId: runRef.reference.entityId,
    });
  const rowKeys = (rows: readonly WorkflowGraphResultRowV1[]): readonly string[] =>
    rows.map((row) => `${row.resultKind}/${row.resultId}/${row.resultVersionId}`);
  const auditCount = async (): Promise<number> => {
    const result = await postgres.adminPool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM audit.entries WHERE project_id = $1 AND action LIKE 'risk-flow-%'",
      [PROJECT_ID],
    );
    return Number(result.rows[0]?.count ?? "0");
  };
  /** 验收路由登记面：拒绝用例断言它为零，正常/重投用例断言它恰好一条。 */
  const acceptedRouteRows = async (
    runRef: WorkflowRunRefV1,
  ): Promise<readonly WorkflowGraphResultRowV1[]> =>
    (await rowsOf(runRef)).filter(
      (row) => row.resultKind === "route-decision" && row.routeKind === "risk-record-accepted",
    );

  const reviewWaitingFor = (runKey: string): WaitingRefV1 => ({
    kind: "approval",
    approvalSubmissionRef: {
      kind: "approval-submission",
      reference: { entityId: `review-task-${runKey}`, versionId: "v1" },
      approvalPoint: "identification-acceptance",
      targetRef: {
        kind: "identification-group",
        reference: { entityId: `identification-group-${runKey}`, versionId: "v1" },
      },
    },
  });

  /** 起点：识别子运行已建立并停在待复核等待，父运行本身仍处等待态。 */
  const startWaitingAtIdentification = async (input: {
    readonly runKey: string;
    readonly riskRecordRef: StandardizedRiskRecordRefV1;
  }) => {
    harness.assessment.commands.length = 0;
    harness.identification.commands.length = 0;
    harness.pairingSpaces.set(refKey(input.riskRecordRef), SPACE_A);
    const run = startCommandFor({
      runKey: input.runKey,
      frozenRefs: IDENTIFY_FROZEN_REFS,
      pairing: [
        pairingOf({ space: SPACE_A, applicability: APPLICABILITY_A, monitoring: MONITORING_A }),
      ],
    });
    harness.identification.setAcceptedRiskRecordRefs([]);
    harness.identification.setReviewWaiting(reviewWaitingFor(input.runKey));
    await harness.riskFlowRuntime.start(run);
    const applied = await harness.riskFlowRuntime.applyIdentificationPreparation({
      projectId: PROJECT_ID,
      actorId: ACTOR_ID,
      authorization: authorizationFor("manage-assistant-task", [SPACE_A, SPACE_B]),
      commandId: `c30-inputs-ready:${input.runKey}`,
      authorizationBranch: "workflow.resume-run",
      idempotencyKey: `c30-inputs-ready:${input.runKey}`,
      issuedAt: TIMESTAMP,
      runRef: run.runRef,
      identificationPreparationSnapshotRef: PREPARATION_REF,
    });
    expect(applied.status).toBe("waiting");
    const state = await readLatestState(harness, run.runRef, "manage-assistant-task");
    expect(state?.identificationRunRef).toBeDefined();
    return { run, identificationRunRef: state?.identificationRunRef as WorkflowRunRefV1 };
  };

  const applyAccepted = async (input: {
    readonly run: RiskFlowStartCommandV1;
    readonly identificationRunRef: WorkflowRunRefV1;
    readonly riskRecordRef: StandardizedRiskRecordRefV1;
    readonly commandKey: string;
  }) =>
    await harness.riskFlowRuntime.applyAcceptedRisk({
      projectId: PROJECT_ID,
      actorId: ACTOR_ID,
      authorization: authorizationFor("manage-assistant-task", [SPACE_A, SPACE_B]),
      commandId: `c30-accepted:${input.commandKey}`,
      authorizationBranch: "workflow.resume-run",
      idempotencyKey: `c30-accepted:${input.commandKey}`,
      issuedAt: TIMESTAMP,
      runRef: input.run.runRef,
      identificationRunRef: input.identificationRunRef,
      riskRecordRef: input.riskRecordRef,
    });

  it("D21/S1 验收事件的子运行版本不符时拒绝事件且零路由事实", async () => {
    const riskA = riskRecordRef("accepted-version");
    const { run, identificationRunRef } = await startWaitingAtIdentification({
      runKey: "accepted-version",
      riskRecordRef: riskA,
    });
    harness.identification.setAcceptedRiskRecordRefs([riskA]);
    const rowsBefore = await rowsOf(run.runRef);
    const auditBefore = await auditCount();
    const assessmentBefore = harness.assessment.commands.length;

    // 同一子运行实体、错版本：只比对实体标识的旧实现会先写路由事实再失败。
    await expect(
      applyAccepted({
        run,
        identificationRunRef: {
          ...identificationRunRef,
          reference: { ...identificationRunRef.reference, versionId: sha("other-child-version") },
        },
        riskRecordRef: riskA,
        commandKey: "accepted-version-wrong",
      }),
    ).rejects.toMatchObject({
      error: { code: "UPSTREAM_WAITING", retryable: false, detailCode: "run-reference-mismatch" },
    });

    expect(await acceptedRouteRows(run.runRef)).toHaveLength(0);
    expect(rowKeys(await rowsOf(run.runRef))).toEqual(rowKeys(rowsBefore));
    expect(await auditCount()).toBe(auditBefore);
    expect(harness.assessment.commands).toHaveLength(assessmentBefore);
  }, 120_000);

  it("D21/S1 正常验收重投不重复登记，评估子运行沿用同一 child 身份", async () => {
    const riskA = riskRecordRef("accepted-replay");
    const { run, identificationRunRef } = await startWaitingAtIdentification({
      runKey: "accepted-replay",
      riskRecordRef: riskA,
    });
    harness.identification.setAcceptedRiskRecordRefs([riskA]);

    const applied = await applyAccepted({
      run,
      identificationRunRef,
      riskRecordRef: riskA,
      commandKey: "accepted-replay",
    });
    expect(applied.status).toBe("waiting");
    expect(await acceptedRouteRows(run.runRef)).toHaveLength(1);
    expect(harness.assessment.commands).toHaveLength(1);
    const rowsAfterFirst = await rowsOf(run.runRef);
    const linksAfterFirst = await harness.adapter.registrationStore.listRunLinks({
      projectId: PROJECT_ID,
      runId: run.runRef.reference.entityId,
    });
    const childRunIds = new Set(
      harness.assessment.commands.map((command) => command.runRef.reference.entityId),
    );

    // 同一验收事件重投：路由面不增长，评估子运行身份不变。重投只重驱运行，审计条目按
    // 追加语义记录这次重驱，因此“是否重复登记”只断言业务登记行与链边。
    const replayed = await applyAccepted({
      run,
      identificationRunRef,
      riskRecordRef: riskA,
      commandKey: "accepted-replay",
    });
    expect(replayed.status).toBe("waiting");
    expect(await acceptedRouteRows(run.runRef)).toHaveLength(1);
    expect(rowKeys(await rowsOf(run.runRef))).toEqual(rowKeys(rowsAfterFirst));
    expect(
      (
        await harness.adapter.registrationStore.listRunLinks({
          projectId: PROJECT_ID,
          runId: run.runRef.reference.entityId,
        })
      ).map((link) => link.linkId),
    ).toEqual(linksAfterFirst.map((link) => link.linkId));
    expect(
      new Set(harness.assessment.commands.map((command) => command.runRef.reference.entityId)),
    ).toEqual(childRunIds);
    expect(
      (await readLatestState(harness, run.runRef, "manage-assistant-task"))?.acceptedRiskRecordRefs,
    ).toEqual([riskA]);
  }, 120_000);

  it("D21/S1 已取消运行的验收返回 already-cancelled 且零写", async () => {
    const riskA = riskRecordRef("accepted-cancelled");
    const { run, identificationRunRef } = await startWaitingAtIdentification({
      runKey: "accepted-cancelled",
      riskRecordRef: riskA,
    });
    harness.identification.setAcceptedRiskRecordRefs([riskA]);
    const cursor = await readLatestState(harness, run.runRef, "manage-assistant-task");
    const cancelled = await harness.riskFlowRuntime.cancel({
      projectId: PROJECT_ID,
      actorId: ACTOR_ID,
      authorization: authorizationFor("manage-assistant-task", [SPACE_A, SPACE_B]),
      commandId: "c30-cancel:accepted",
      idempotencyKey: "c30-cancel:accepted",
      issuedAt: TIMESTAMP,
      validAt: TIMESTAMP,
      runRef: run.runRef,
      expectedRunVersionId: cursor?.runVersionId ?? "",
      reasonCode: "operator-cancelled",
    });
    expect(cancelled.status).toBe("cancelled");
    const rowsAtCancel = await rowsOf(run.runRef);
    const auditAtCancel = await auditCount();
    const assessmentAtCancel = harness.assessment.commands.length;

    const outcome = await applyAccepted({
      run,
      identificationRunRef,
      riskRecordRef: riskA,
      commandKey: "accepted-cancelled",
    });
    expect(outcome.disposition).toBe("already-cancelled");
    expect(outcome.status).toBe("cancelled");
    expect(await acceptedRouteRows(run.runRef)).toHaveLength(0);
    expect(rowKeys(await rowsOf(run.runRef))).toEqual(rowKeys(rowsAtCancel));
    expect(await auditCount()).toBe(auditAtCancel);
    expect(harness.assessment.commands).toHaveLength(assessmentAtCancel);
  }, 120_000);
});
