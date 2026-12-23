import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { registerUnitPlacement } from "../../src/evaluation-units/unit-placement.js";
import { sql } from "kysely";

import {
  ACCESS_POLICY_REF_V1,
  AccessServiceError,
  type AuthorizationVerificationRequestV1,
  type LocalIdentityAccessV1,
} from "@riskflow/core/access";
import {
  AgentCommandProposalV1Schema,
  AgentTaskDefinitionRegistry,
  type AgentTaskExecutionAuthorityRequestV1,
  buildCompletedAgentTaskResult,
  emptyAgentBudgetUsage,
  makeAgentError,
  type AgentTaskCompletedResultReadRequestV1,
  type AgentTaskCompletedResultReadResultV1,
  type AgentTaskDefinitionV1,
  type AgentTaskFailureEvidenceReadRequestV1,
  prepareAgentTaskStart,
} from "@riskflow/core/agent-runtime";
import { ArtifactPutCommandV1Schema } from "@riskflow/core/artifacts";
import { z } from "@riskflow/core/model";
import {
  requiredActionsForBranchV1,
  type AgentTaskRefV1,
  type AgentTaskResultRefV1,
  type AgentTaskTypeV1,
  type AuthorizationContextV2,
  type ModuleErrorV1,
  type ReviewTodoSourceRequestV1,
} from "@riskflow/contracts/ports";

import { createIdentificationSupplementPortV1 } from "../../src/identification/candidate-finalization/approval-finalization-port.js";
import { PostgresAgentTaskAdapter } from "../../src/agent-runtime/index.js";
import {
  bootstrapInitialSystemAdministrator,
  createPostgresLocalIdentityAccess,
  type PostgresLocalIdentityAccess,
} from "../../src/auth/index.js";
import {
  ARTIFACT_TEST_TIMESTAMP,
  startArtifactFixture,
  type ArtifactTestFixture,
} from "../artifacts/fixture.js";

const ref = (entityId: string, versionId = "1") => ({ entityId, versionId });
const artifact = (kind: "content-artifact" | "diagnostic-artifact", entityId: string) => ({
  kind,
  reference: { entityId, versionId: `sha256:${"b".repeat(64)}` },
});
const authorization = {
  schemaVersion: "2" as const,
  authorizationContextRef: { kind: "authorization-context" as const, reference: ref("auth-1") },
  actorId: "actor-1",
  projectId: "project-1",
  grantedActions: ["manage-assistant-task"] as const,
  spatialScopeRefs: [],
  sourceAccessGrantRefs: [],
  authorizationPolicyRef: ref("access-policy"),
  decidedAt: "2030-01-01T00:00:00.000Z",
  invocation: { kind: "human" as const },
};

const confirmAuthorization = {
  ...authorization,
  grantedActions: ["confirm-assistant-command"] as const,
};
const cancelAuthorization = {
  ...authorization,
  grantedActions: ["manage-assistant-task"] as const,
};
const policy = {
  schemaVersion: "1" as const,
  policyRef: ref("cleaning-budget"),
  modelDeploymentRef: ref("cleaning-model"),
  promptTemplateRef: ref("cleaning-prompt"),
  toolPolicyRef: ref("cleaning-tools"),
  maxModelInvocations: 1,
  maxToolInvocations: 1,
  maxContextTokens: 100,
  maxInputBytes: 1_000,
  maxOutputBytes: 1_000,
  maxCandidates: 1,
  maxObjects: 5,
  maxSupplementarySearches: 0,
  maxCorrections: 0,
  maxTransientRetries: 0,
  maxConcurrentActions: 1,
  maxWallClockMs: 60_000,
};
const cleaningDefinition: AgentTaskDefinitionV1 = {
  metadata: {
    schemaVersion: "1",
    definitionRef: ref("cleaning-definition"),
    taskType: "data-cleaning",
    toolPolicyRef: policy.toolPolicyRef,
    incrementSchemaRef: ref("cleaning-increment"),
    validationPolicyRef: ref("cleaning-validation"),
    supportedTriggerModes: ["embedded", "interactive"],
    allowedToolRefs: [],
    resultFamilies: ["content-artifact"],
  },
  budgetPolicy: policy,
  actionSchema: z.strictObject({ operation: z.literal("candidate") }),
  incrementSchema: z.strictObject({ operation: z.literal("candidate") }),
  candidateSchema: z.strictObject({ operation: z.literal("candidate") }),
  tools: [],
  measureCandidateUsage: () => ({ candidates: 1, objects: 1 }),
  validateCandidate: () => ({
    schemaVersion: "1",
    items: [],
    disposition: "accepted",
    validationArtifactRef: artifact("diagnostic-artifact", "validation"),
    validatedAt: "2030-01-01T00:00:00.000Z",
  }),
  finalizeCandidate: (_candidate, context) =>
    buildCompletedAgentTaskResult(
      context.envelope.agentTaskRef,
      artifact("content-artifact", "cleaned-result"),
    ),
};

/**
 * C29 校准建议定义：与数据清洗定义共用同一预算、工具策略与 schema，
 * 只替换任务类型与结果族，用于以真实 `calibration-suggestion` 任务验证完成结果窄读。
 */
const calibrationDefinition: AgentTaskDefinitionV1 = {
  ...cleaningDefinition,
  metadata: {
    ...cleaningDefinition.metadata,
    definitionRef: ref("calibration-definition"),
    taskType: "calibration-suggestion",
    resultFamilies: ["calibration-suggestion"],
  },
  finalizeCandidate: (_candidate, context) =>
    buildCompletedAgentTaskResult(context.envelope.agentTaskRef, {
      kind: "calibration-suggestion",
      reference: ref("calibration-suggestion-1"),
    }),
};

const definition = new AgentTaskDefinitionRegistry([cleaningDefinition, calibrationDefinition]);
const startCommand = {
  kind: "start-task" as const,
  commandId: "command-start-1",
  idempotencyKey: "idempotency-start-1",
  projectId: "project-1",
  actorId: "actor-1",
  issuedAt: "2030-01-01T00:00:00.000Z",
  authorization,
  payload: {
    taskType: "data-cleaning" as const,
    triggerMode: "embedded" as const,
    parentRunRef: { kind: "workflow-run" as const, reference: ref("run-1") },
    frozenInputRef: { kind: "project-revision" as const, reference: ref("project-revision-1") },
    modelDeploymentRef: policy.modelDeploymentRef,
    promptTemplateRef: policy.promptTemplateRef,
    toolPolicyRef: policy.toolPolicyRef,
    budgetPolicyRef: policy.policyRef,
    incrementSchemaRef: ref("cleaning-increment"),
    validationPolicyRef: ref("cleaning-validation"),
  },
};

const executedCommands: Array<{ readonly command: unknown; readonly proposalRef: unknown }> = [];
const READ_BRANCH = "agent-task.read-failure-evidence";
const READ_CLOCK = "2030-01-01T00:00:00.000Z";
const READ_REQUESTED_AT = "2030-01-01T00:50:00.000Z";
/** 完成结果窄读复用同一 `agent-task.read` 分支；自身不得写入该阶段码的回执或审计。 */
const COMPLETED_RESULT_KIND = "agent-task.read-completed-result";
const HMAC_KEY = new Uint8Array(32).fill(7);
const adminPassword = "admin-password-v1";
const adminPasswordChanged = "admin-password-changed-v1";
const managerPassword = "manager-password-v1";
const managerPasswordChanged = "manager-password-changed-v1";

it("only claims task types registered by the current host before queue pagination", async () => {
  const fixture = await startArtifactFixture();
  const options = {
    db: fixture.runtime.db,
    transactionUnit: fixture.transactionUnit,
    artifactStore: fixture.store,
    referenceGuard: fixture.registry,
  };
  const shared = new PostgresAgentTaskAdapter({ ...options, registry: definition });
  const cleaningOnly = new PostgresAgentTaskAdapter({
    ...options,
    registry: new AgentTaskDefinitionRegistry([cleaningDefinition]),
  });
  try {
    const other = await shared.startTask({
      ...startCommand,
      commandId: "other-type",
      idempotencyKey: "other-type",
      payload: { ...startCommand.payload, taskType: "calibration-suggestion" },
    });
    const wanted = await shared.startTask({
      ...startCommand,
      commandId: "wanted-type",
      idempotencyKey: "wanted-type",
    });
    expect(other.kind).toBe("succeeded");
    expect(wanted.kind).toBe("succeeded");
    if (other.kind !== "succeeded" || wanted.kind !== "succeeded") return;
    const request = {
      workerId: "source-host",
      leaseDurationMs: 30_000,
      now: "2030-01-01T00:00:01.000Z",
    };
    const claims = await Promise.all([cleaningOnly.claim(request), cleaningOnly.claim(request)]);
    const acquired = claims.filter(Boolean);
    expect(acquired).toHaveLength(1);
    const [claim] = acquired;
    expect(claim?.task.envelope.agentTaskRef).toEqual(wanted.result.agentTaskRef);
    expect((await shared.getTask(other.result.agentTaskRef))?.state.status).toBe("pending");
    expect(
      await cleaningOnly.claim({
        workerId: "source-host",
        leaseDurationMs: 30_000,
        now: "2030-01-01T00:00:02.000Z",
      }),
    ).toBeUndefined();
  } finally {
    await fixture.close();
  }
}, 120_000);

it("does not claim a pending task after cancellation", async () => {
  const fixture = await startArtifactFixture();
  const adapter = new PostgresAgentTaskAdapter({
    db: fixture.runtime.db,
    registry: definition,
    transactionUnit: fixture.transactionUnit,
    artifactStore: fixture.store,
    referenceGuard: fixture.registry,
  });
  try {
    const started = await adapter.startTask({
      ...startCommand,
      commandId: "pending-cancel-start",
      idempotencyKey: "pending-cancel-start",
    });
    expect(started.kind).toBe("succeeded");
    if (started.kind !== "succeeded") return;
    const taskRef = started.result.agentTaskRef;
    const cancelled = await adapter.cancelTask({
      kind: "cancel-task",
      commandId: "pending-cancel",
      idempotencyKey: "pending-cancel",
      projectId: authorization.projectId,
      actorId: authorization.actorId,
      issuedAt: "2030-01-01T00:00:01.000Z",
      authorization: cancelAuthorization,
      payload: { agentTaskRef: taskRef, reasonCode: "user-request" },
    });

    expect(cancelled.kind).toBe("succeeded");
    expect((await adapter.getTask(taskRef))?.state).toMatchObject({
      status: "cancelled",
      cancelRequested: true,
      cancelReasonCode: "user-request",
    });
    expect(
      await adapter.claim({
        workerId: "pending-cancel-worker",
        leaseDurationMs: 30_000,
        now: "2030-01-01T00:00:02.000Z",
      }),
    ).toBeUndefined();
    expect(
      await fixture.runtime.db
        .selectFrom("business.agent_task_attempts")
        .selectAll()
        .where("agent_task_id", "=", taskRef.reference.entityId)
        .execute(),
    ).toEqual([]);
    expect(
      await fixture.runtime.db
        .selectFrom("business.agent_task_actions")
        .selectAll()
        .where("agent_task_id", "=", taskRef.reference.entityId)
        .execute(),
    ).toEqual([]);
    const receipts = await fixture.postgres.adminPool.query(
      `SELECT command_kind, audit_entry_id
         FROM business.command_receipts
        WHERE command_id = 'pending-cancel'`,
    );
    expect(receipts.rows).toMatchObject([
      { command_kind: "agent-task.cancel-task", audit_entry_id: expect.any(String) },
    ]);
  } finally {
    await fixture.close();
  }
}, 120_000);

it("only claims tasks inside the deployment claim scope before queue pagination", async () => {
  const fixture = await startArtifactFixture();
  const options = {
    db: fixture.runtime.db,
    transactionUnit: fixture.transactionUnit,
    artifactStore: fixture.store,
    referenceGuard: fixture.registry,
    // 固定时钟让队列顺序只由 agent_task_id 决定，授权项落在未授权队列之后。
    now: () => "2030-01-01T00:00:00.000Z",
  };
  const shared = new PostgresAgentTaskAdapter({ ...options, registry: definition });
  const scoped = new PostgresAgentTaskAdapter({
    ...options,
    registry: definition,
    claimScope: [{ taskType: "data-cleaning", projectIds: ["project-2"] }],
  });
  const closedScope = new PostgresAgentTaskAdapter({
    ...options,
    registry: definition,
    claimScope: [],
  });
  const unregisteredScope = new PostgresAgentTaskAdapter({
    ...options,
    registry: new AgentTaskDefinitionRegistry([cleaningDefinition]),
    claimScope: [{ taskType: "calibration-suggestion", projectIds: ["project-2"] }],
  });
  try {
    const start = async (commandId: string, projectId: string, taskType: AgentTaskTypeV1) => {
      const started = await shared.startTask({
        ...startCommand,
        commandId,
        idempotencyKey: commandId,
        projectId,
        authorization: { ...authorization, projectId },
        payload: { ...startCommand.payload, taskType },
      });
      expect(started.kind).toBe("succeeded");
      if (started.kind !== "succeeded") throw new Error(commandId);
      return started.result.agentTaskRef;
    };
    // 33 条同类型跨工程任务排在授权项之前，仍不得挤掉分页窗口里的合法任务。
    const unauthorizedRefs: AgentTaskRefV1[] = [];
    for (let index = 0; index < 33; index += 1)
      unauthorizedRefs.push(
        await start(`a-unauthorized-project-${index}`, "project-1", "data-cleaning"),
      );
    const otherTypeRef = await start("a-unauthorized-type", "project-2", "calibration-suggestion");
    const wantedRef = await start("z-authorized", "project-2", "data-cleaning");

    const claim = await scoped.claim({
      workerId: "scoped-host",
      leaseDurationMs: 30_000,
      now: "2030-01-01T00:00:01.000Z",
    });
    expect(claim?.task.envelope.agentTaskRef).toEqual(wantedRef);
    expect(claim?.task.envelope.projectId).toBe("project-2");

    const unauthorizedIds = [...unauthorizedRefs, otherTypeRef].map(
      (ref) => ref.reference.entityId,
    );
    for (const ref of [...unauthorizedRefs, otherTypeRef])
      expect((await shared.getTask(ref))?.state.status).toBe("pending");
    expect(
      await fixture.runtime.db
        .selectFrom("business.agent_task_attempts")
        .selectAll()
        .where("agent_task_id", "in", unauthorizedIds)
        .execute(),
    ).toEqual([]);

    expect(
      await closedScope.claim({
        workerId: "closed-host",
        leaseDurationMs: 30_000,
        now: "2030-01-01T00:00:02.000Z",
      }),
    ).toBeUndefined();
    expect(
      await unregisteredScope.claim({
        workerId: "unregistered-host",
        leaseDurationMs: 30_000,
        now: "2030-01-01T00:00:03.000Z",
      }),
    ).toBeUndefined();

    // 未设置范围时行为不变：跨工程任务照常被领取。
    const unscoped = await shared.claim({
      workerId: "unscoped-host",
      leaseDurationMs: 30_000,
      now: "2030-01-01T00:00:04.000Z",
    });
    expect(unscoped?.task.envelope.projectId).toBe("project-1");
  } finally {
    await fixture.close();
  }
}, 180_000);

describe("postgres agent runtime adapter", () => {
  let fixture: ArtifactTestFixture;
  let adapter: PostgresAgentTaskAdapter;
  let readerAdapter: PostgresAgentTaskAdapter;
  let access: PostgresLocalIdentityAccess | undefined;
  let managerAccountId: string | undefined;
  let managerSessionToken: string | undefined;
  let terminalFailureTaskRef: AgentTaskRefV1 | undefined;
  let cancelledTaskRef: AgentTaskRefV1 | undefined;
  let completedTaskRef: AgentTaskRefV1 | undefined;
  let completedResultRef: AgentTaskResultRefV1 | undefined;

  beforeAll(async () => {
    fixture = await startArtifactFixture();
    adapter = new PostgresAgentTaskAdapter({
      db: fixture.runtime.db,
      registry: definition,
      transactionUnit: fixture.transactionUnit,
      artifactStore: fixture.store,
      referenceGuard: fixture.registry,
      commandExecutor: {
        async execute({ command, proposal }) {
          executedCommands.push({ command, proposalRef: proposal.commandProposalRef });
          return { resultRef: proposal.targetRef };
        },
      },
    });
    const clock = () => new Date(READ_CLOCK);
    await bootstrapInitialSystemAdministrator({
      connection: fixture.postgres.migrator,
      loginName: "admin001",
      displayName: "Initial administrator",
      password: adminPassword,
      accountId: "account-admin",
      now: clock,
    });
    access = createPostgresLocalIdentityAccess({
      ...fixture.postgres.app,
      hmacKey: HMAC_KEY,
      keyVersion: "key-v1",
      now: clock,
    });
    const admin = await access.login({
      kind: "login",
      loginAttemptId: "login-admin",
      loginName: "admin001",
      password: adminPassword,
    });
    const changedAdmin = await access.changePassword({
      kind: "change-password",
      sessionToken: admin.sessionToken,
      newPassword: adminPasswordChanged,
    });
    const manager = await access.administerIdentity({
      kind: "create-account",
      commandId: "command-create-read-manager",
      idempotencyKey: "idem-create-read-manager",
      expectedVersion: "none",
      authorizationContextRef: changedAdmin.systemAdministrationContextRef!,
      loginName: "manager001",
      displayName: "Risk manager",
      password: managerPassword,
    });
    managerAccountId = manager.resultRef.entityId;
    for (const [projectId, commandId] of [
      ["project-1", "command-open-read-project-one"],
      ["project-2", "command-open-read-project-two"],
    ] as const) {
      await access.administerProject({
        kind: "open-project",
        projectId,
        commandId,
        idempotencyKey: `idem-${commandId}`,
        expectedVersion: "none",
        authorizationContextRef: changedAdmin.systemAdministrationContextRef!,
        initialRiskManagerAccountId: managerAccountId,
      });
    }
    const managerLogin = await access.login({
      kind: "login",
      loginAttemptId: "login-manager",
      loginName: "manager001",
      password: managerPassword,
    });
    const changedManager = await access.changePassword({
      kind: "change-password",
      sessionToken: managerLogin.sessionToken,
      newPassword: managerPasswordChanged,
    });
    managerSessionToken = changedManager.sessionToken;
    readerAdapter = new PostgresAgentTaskAdapter({
      db: fixture.runtime.db,
      registry: definition,
      transactionUnit: fixture.transactionUnit,
      artifactStore: fixture.store,
      referenceGuard: fixture.registry,
      authorization: access,
    });
  }, 180_000);

  afterAll(async () => {
    await access?.close().catch(() => undefined);
    await fixture?.close();
  });

  /** C06 把授权上下文的 invocationId 绑定到读取请求，读取前为每个 requestId 取得新鲜授权。 */
  const readAuthorizationFor = async (
    requestId: string,
    projectId = "project-1",
  ): Promise<AuthorizationContextV2> => {
    const decision = await access!.authorize({
      invocation: { kind: "human-session", sessionToken: managerSessionToken! },
      invocationId: requestId,
      projectId,
      branch: READ_BRANCH,
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
    });
    return decision.context;
  };

  const readRequest = async (
    requestId: string,
    overrides: {
      readonly projectId?: string;
      readonly actorId?: string;
      readonly requestedAt?: string;
      readonly taskRef?: AgentTaskRefV1;
      readonly expectedTaskType?: AgentTaskTypeV1;
      readonly authorization?: AuthorizationContextV2;
    } = {},
  ): Promise<AgentTaskFailureEvidenceReadRequestV1> => {
    const projectId = overrides.projectId ?? "project-1";
    return {
      projectId,
      actorId: overrides.actorId ?? managerAccountId!,
      requestId,
      requestedAt: overrides.requestedAt ?? READ_REQUESTED_AT,
      taskRef: overrides.taskRef ?? terminalFailureTaskRef!,
      expectedTaskType: overrides.expectedTaskType ?? "data-cleaning",
      authorization: overrides.authorization ?? (await readAuthorizationFor(requestId, projectId)),
    };
  };

  /** 完成结果窄读沿用同一 `agent-task.read` 请求构造，只多出期望任务类型与精确结果引用。 */
  const completedReadRequestFor = (
    requestId: string,
    authorizationContext: AuthorizationContextV2,
    overrides: Partial<AgentTaskCompletedResultReadRequestV1> = {},
  ): AgentTaskCompletedResultReadRequestV1 => ({
    projectId: "project-1",
    actorId: managerAccountId!,
    requestId,
    requestedAt: READ_REQUESTED_AT,
    taskRef: completedTaskRef!,
    resultRef: completedResultRef!,
    expectedTaskType: "calibration-suggestion",
    authorization: authorizationContext,
    ...overrides,
  });

  /**
   * 完成结果窄读是只读路径：阶段码回执/审计行数为零，且读取前后库内回执、审计与事件总量不变。
   */
  const readSideEffectCounters = async () => {
    const scalar = async (statement: string, values: readonly unknown[] = []) =>
      (await fixture.postgres.adminPool.query<{ count: string }>(statement, [...values])).rows[0]
        ?.count;
    return {
      completedResultReceipts: await scalar(
        "SELECT count(*)::text AS count FROM business.command_receipts WHERE command_kind = $1",
        [COMPLETED_RESULT_KIND],
      ),
      completedResultAudits: await scalar(
        "SELECT count(*)::text AS count FROM audit.entries WHERE action = $1",
        [COMPLETED_RESULT_KIND],
      ),
      totalReceipts: await scalar("SELECT count(*)::text AS count FROM business.command_receipts"),
      totalAudits: await scalar("SELECT count(*)::text AS count FROM audit.entries"),
      totalEvents: await scalar("SELECT count(*)::text AS count FROM outbox.events"),
    };
  };

  /**
   * 授权先于存在性：包一层 Kysely 统计读入口调用（`selectFrom`/`transaction`），
   * 证明拒绝路径从未回到 C08 存储；写副作用另由 `readSideEffectCounters` 的总量取证。
   */
  const countingStorage = (calls: { count: number }) =>
    new Proxy(fixture.runtime.db, {
      get(target, property, receiver) {
        const value: unknown = Reflect.get(target, property, receiver);
        if (typeof value !== "function") return value;
        const bound = value.bind(target);
        if (property !== "selectFrom" && property !== "transaction") return bound;
        return (...args: unknown[]) => {
          calls.count += 1;
          return bound(...args);
        };
      },
    });

  const putArtifact = async (
    artifactId: string,
    artifactKind: "content" | "diagnostic",
    purposeCode: string,
    value?: unknown,
  ) => {
    const command = ArtifactPutCommandV1Schema.parse({
      schemaVersion: "1",
      commandId: `put-${artifactId}`,
      idempotencyKey: `put-${artifactId}`,
      projectId: authorization.projectId,
      actorId: authorization.actorId,
      issuedAt: ARTIFACT_TEST_TIMESTAMP,
      authorization,
      requiredAction: "manage-assistant-task",
      artifactId,
      artifactKind,
      purposeCode,
      mediaType: "application/json",
      parentArtifactRefs: [],
      evidenceReferences: [],
      additionalSpatialScopeRefs: [],
      additionalSourceAccessGrantRefs: [],
    });
    const content = new TextEncoder().encode(JSON.stringify(value ?? { artifactId, purposeCode }));
    const result = await fixture.store.put(
      command,
      (async function* () {
        yield content;
      })(),
    );
    return result.artifactRef;
  };

  it("applies the 000005 tables and fixture without adding an outbox event", async () => {
    const tables = await sql<{ table_name: string }>`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'business' AND table_name IN (
        'agent_tasks', 'agent_task_attempts', 'agent_task_actions',
        'agent_task_candidates', 'agent_command_confirmations', 'agent_task_fixture'
      )
    `.execute(fixture.runtime.db);
    expect(tables.rows).toHaveLength(6);
    const outbox = await fixture.postgres.adminPool.query("SELECT event_id FROM outbox.events");
    expect(outbox.rows).toHaveLength(0);
  });

  it.each([
    { outcome: "complete", repairable: false },
    { outcome: "fail", repairable: false },
    { outcome: "fail", repairable: true },
  ] as const)("结算失败后重试：$outcome，候选修正=$repairable", async ({ outcome, repairable }) => {
    const retryPolicy = {
      ...policy,
      maxToolInvocations: 3,
      maxTransientRetries: repairable ? 0 : 1,
      maxCorrections: repairable ? 1 : 0,
    };
    const registry = new AgentTaskDefinitionRegistry([
      { ...cleaningDefinition, budgetPolicy: retryPolicy },
    ]);
    const retryAdapter = new PostgresAgentTaskAdapter({
      db: fixture.runtime.db,
      registry,
      transactionUnit: fixture.transactionUnit,
      artifactStore: fixture.store,
      referenceGuard: fixture.registry,
    });
    const id = "retry-tool-" + outcome + (repairable ? "-repair" : "");
    const started = await retryAdapter.startTask({
      ...startCommand,
      commandId: id,
      idempotencyKey: id,
    });
    expect(started.kind).toBe("succeeded");
    if (started.kind !== "succeeded") return;
    const taskRef = started.result.agentTaskRef;
    const claim = await retryAdapter.claim({
      workerId: id,
      leaseDurationMs: 30_000,
      now: "2030-01-01T00:00:01.000Z",
    });
    expect(claim?.task.envelope.agentTaskRef).toEqual(taskRef);
    if (claim === undefined) return;
    const intent = await putArtifact(id + "-intent", "diagnostic", "agent-action-intent");
    const observation = await putArtifact(
      id + "-observation",
      "diagnostic",
      "agent-tool-observation",
    );
    const action = {
      taskRef,
      workerId: claim.workerId,
      leaseToken: claim.leaseToken,
      actionId: id + "-action",
      actionType: "domain-tool" as const,
      sequence: 1,
      idempotencyKey: id + "-action",
      intentArtifactRef: intent,
    };
    await retryAdapter.reserveAction({
      ...action,
      reservationId: id + "-first",
      now: "2030-01-01T00:00:02.000Z",
    });
    const transient = makeAgentError({
      code: repairable ? "AGENT_VALIDATION_REJECTED" : "AGENT_TOOL_FAILURE",
      category: repairable ? "validation" : "tool",
      retryable: true,
      stage: "test.retry",
    });
    await retryAdapter.failAction({
      ...action,
      error: transient,
      now: "2030-01-01T00:00:03.000Z",
    });
    await retryAdapter.releaseLease({ ...action, now: "2030-01-01T00:00:03.100Z" });
    const retryClaim = await retryAdapter.claim({
      workerId: id,
      leaseDurationMs: 30_000,
      now: "2030-01-01T00:00:03.200Z",
    });
    expect(retryClaim?.task.envelope.agentTaskRef).toEqual(taskRef);
    if (retryClaim === undefined) return;
    action.leaseToken = retryClaim.leaseToken;
    const second = await retryAdapter.reserveAction({
      ...action,
      reservationId: id + "-retry",
      now: "2030-01-01T00:00:04.000Z",
    });
    expect(second.reservation.amount.transientRetries).toBe(repairable ? 0 : 1);
    expect(second.reservation.amount.corrections).toBe(repairable ? 1 : 0);
    const used = {
      ...emptyAgentBudgetUsage(),
      toolInvocations: 1,
      corrections: repairable ? 1 : 0,
    };
    const settled =
      outcome === "complete"
        ? await retryAdapter.completeAction({
            ...action,
            resultArtifactRef: observation,
            usage: used,
            now: "2030-01-01T00:00:05.000Z",
          })
        : await retryAdapter.failAction({
            ...action,
            error: transient,
            usage: used,
            now: "2030-01-01T00:00:05.000Z",
          });
    expect(settled.budgetLedger.used).toMatchObject({
      toolInvocations: 2,
      transientRetries: repairable ? 0 : 1,
      corrections: repairable ? 1 : 0,
    });
    expect(settled.budgetLedger.currentConcurrency).toBe(0);
    if (outcome === "fail") {
      await retryAdapter.releaseLease({ ...action, now: "2030-01-01T00:00:05.100Z" });
      const exhaustedClaim = await retryAdapter.claim({
        workerId: id,
        leaseDurationMs: 30_000,
        now: "2030-01-01T00:00:05.200Z",
      });
      expect(exhaustedClaim).toBeDefined();
      if (exhaustedClaim === undefined) return;
      action.leaseToken = exhaustedClaim.leaseToken;
      await expect(
        retryAdapter.reserveAction({
          ...action,
          reservationId: id + "-exhausted",
          now: "2030-01-01T00:00:06.000Z",
        }),
      ).rejects.toMatchObject({ details: { code: "AGENT_BUDGET_EXHAUSTED", retryable: false } });
      expect((await retryAdapter.getTask(taskRef))?.budgetLedger.used.transientRetries).toBe(
        repairable ? 0 : 1,
      );
    }
    await retryAdapter.failTask({
      ...action,
      error: { ...transient, retryable: false },
      now: "2030-01-01T00:00:07.000Z",
    });
    expect(
      await retryAdapter.claim({
        workerId: id,
        leaseDurationMs: 30_000,
        now: "2030-01-01T00:00:08.000Z",
      }),
    ).toBeUndefined();
  });

  it("uses C03 idempotency, SKIP LOCKED claim, CAS versioning and action reuse", async () => {
    const first = await adapter.startTask(startCommand);
    expect(first.kind).toBe("succeeded");
    const replay = await adapter.startTask(startCommand);
    expect(replay.kind).toBe("succeeded");
    if (first.kind !== "succeeded" || replay.kind !== "succeeded") return;
    expect(replay.result.agentTaskRef).toEqual(first.result.agentTaskRef);

    const claim = await adapter.claim({
      workerId: "worker-1",
      leaseDurationMs: 30_000,
      now: "2030-01-01T00:00:01.000Z",
    });
    expect(claim?.task.state.status).toBe("running");
    if (claim === undefined) return;
    const intent = await putArtifact("intent", "diagnostic", "agent-action-intent");
    const output = await putArtifact("cleaned-output", "content", "agent-candidate");
    const increment = await putArtifact("increment", "diagnostic", "agent-increment");
    const resultArtifact = await putArtifact("action-result", "diagnostic", "agent-action-result");
    const reserved = await adapter.reserveAction({
      taskRef: claim.task.envelope.agentTaskRef,
      workerId: claim.workerId,
      leaseToken: claim.leaseToken,
      actionId: "action-1",
      reservationId: "reservation-1",
      actionType: "model-invocation",
      sequence: 1,
      idempotencyKey: "action-idempotency-1",
      intentArtifactRef: intent,
      now: "2030-01-01T00:00:02.000Z",
    });
    expect(await adapter.findAction(claim.task.envelope.agentTaskRef, "action-1")).toMatchObject({
      status: "started",
      intentArtifactRef: intent,
    });
    await adapter.recordCandidate({
      candidate: {
        schemaVersion: "1",
        taskRef: claim.task.envelope.agentTaskRef,
        candidateVersion: 1,
        parentCandidateVersion: 0,
        candidateArtifactRef: output,
        incrementArtifactRef: increment,
        disposition: "accepted",
        createdAt: "2030-01-01T00:00:02.500Z",
      },
      workerId: claim.workerId,
      leaseToken: claim.leaseToken,
    });
    expect(
      (await adapter.getTask(claim.task.envelope.agentTaskRef))?.state.latestCandidateVersion,
    ).toBe(1);
    await adapter.completeAction({
      taskRef: claim.task.envelope.agentTaskRef,
      workerId: claim.workerId,
      leaseToken: claim.leaseToken,
      actionId: "action-1",
      resultRef: output,
      resultArtifactRef: resultArtifact,
      usage: { ...reserved.reservation.amount, modelInvocations: 1 },
      activeWallClockMs: 1_000,
      now: "2030-01-01T00:00:03.000Z",
    });
    expect(
      (await adapter.getTask(claim.task.envelope.agentTaskRef))?.budgetLedger.activeWallClockMs,
    ).toBe(1_000);
    const result = buildCompletedAgentTaskResult(claim.task.envelope.agentTaskRef, output);
    await adapter.completeTask({
      taskRef: claim.task.envelope.agentTaskRef,
      workerId: claim.workerId,
      leaseToken: claim.leaseToken,
      resultRef: result,
      now: "2030-01-01T00:00:04.000Z",
    });
    expect((await adapter.getTask(claim.task.envelope.agentTaskRef))?.state.status).toBe(
      "completed",
    );
    expect(await adapter.findAction(claim.task.envelope.agentTaskRef, "action-1")).toMatchObject({
      status: "completed",
    });
    const receipts = await fixture.postgres.adminPool.query(
      `SELECT command_kind, audit_entry_id
         FROM business.command_receipts
        WHERE project_id = 'project-1'
          AND command_kind LIKE 'agent-task.%'`,
    );
    expect(receipts.rows.length).toBeGreaterThanOrEqual(5);
    expect(receipts.rows.every((row) => row.audit_entry_id !== null)).toBe(true);
  });
  it("executes a confirmed command through the domain port", async () => {
    const started = await adapter.startTask({
      ...startCommand,
      commandId: "command-interactive-1",
      idempotencyKey: "idempotency-interactive-1",
      payload: { ...startCommand.payload, triggerMode: "interactive" },
    });
    expect(started.kind).toBe("succeeded");
    if (started.kind !== "succeeded") return;
    const claim = await adapter.claim({
      workerId: "worker-confirm",
      leaseDurationMs: 30_000,
      now: "2030-01-01T00:01:00.000Z",
    });
    expect(claim).toBeDefined();
    if (claim === undefined) return;
    const targetRef = await putArtifact("confirmed-target", "content", "agent-candidate");
    const commandArtifactRef = await putArtifact("command-payload", "diagnostic", "agent-command", {
      commandKind: "fixture-cleaning.apply",
      targetRef,
    });
    const proposal = AgentCommandProposalV1Schema.parse({
      schemaVersion: "1",
      commandProposalRef: {
        kind: "command-proposal",
        reference: ref("proposal-confirmed", "1"),
      },
      taskRef: claim.task.envelope.agentTaskRef,
      projectId: authorization.projectId,
      targetRef,
      expectedTargetVersion: targetRef.reference,
      commandArtifactRef,
      commandIdempotencyKey: "fixture-cleaning-apply-1",
      expectedEffect: "cleaning-applied",
      externalEffects: ["business-write"],
      proposedAt: "2030-01-01T00:01:01.000Z",
    });
    const proposalArtifactRef = await putArtifact(
      "command-proposal",
      "diagnostic",
      "agent-command-proposal",
      proposal,
    );
    await adapter.markWaiting({
      taskRef: claim.task.envelope.agentTaskRef,
      workerId: claim.workerId,
      leaseToken: claim.leaseToken,
      proposalRef: proposal.commandProposalRef,
      proposalArtifactRef,
      now: "2030-01-01T00:01:02.000Z",
    });
    const confirmed = await adapter.confirmCommand({
      kind: "confirm-command",
      commandId: "command-confirm-1",
      idempotencyKey: "idempotency-confirm-1",
      projectId: authorization.projectId,
      actorId: authorization.actorId,
      issuedAt: "2030-01-01T00:01:03.000Z",
      authorization: confirmAuthorization,
      payload: {
        agentTaskRef: claim.task.envelope.agentTaskRef,
        commandProposalRef: proposal.commandProposalRef,
        confirmation: "confirmed",
      },
    });
    expect(confirmed.kind).toBe("succeeded");
    expect(executedCommands).toContainEqual({
      command: { commandKind: "fixture-cleaning.apply", targetRef },
      proposalRef: proposal.commandProposalRef,
    });
    const completed = await adapter.getTask(claim.task.envelope.agentTaskRef);
    expect(completed?.state.status).toBe("completed");
    expect(completed?.state.resultRef).toBeDefined();
    const confirmation = await sql<{ command_result_ref: unknown }>`
      SELECT command_result_ref
      FROM business.agent_command_confirmations
      WHERE agent_task_id = ${claim.task.envelope.agentTaskRef.reference.entityId}
    `.execute(fixture.runtime.db);
    expect(confirmation.rows[0]?.command_result_ref).toEqual(targetRef);
  });

  it("settles actual over-budget usage as a terminal failure and cannot claim it again", async () => {
    const started = await adapter.startTask({
      ...startCommand,
      commandId: "command-over-budget",
      idempotencyKey: "idempotency-over-budget",
    });
    expect(started.kind).toBe("succeeded");
    if (started.kind !== "succeeded") return;
    const taskRef = started.result.agentTaskRef;
    const claim = await adapter.claim({
      workerId: "worker-over-budget",
      leaseDurationMs: 30_000,
      now: "2030-01-01T00:09:00.000Z",
    });
    expect(claim?.task.envelope.agentTaskRef).toEqual(taskRef);
    if (claim === undefined) return;
    const intent = await putArtifact("over-budget-intent", "diagnostic", "agent-action-intent");
    const result = await putArtifact("over-budget-result", "diagnostic", "agent-action-result");
    const action = {
      taskRef,
      workerId: claim.workerId,
      leaseToken: claim.leaseToken,
      actionId: "over-budget-action",
    };
    await adapter.reserveAction({
      ...action,
      reservationId: "over-budget-reservation",
      actionType: "model-invocation",
      sequence: 1,
      idempotencyKey: "over-budget-action",
      intentArtifactRef: intent,
      amount: { inputTokens: 10 },
      now: "2030-01-01T00:09:01.000Z",
    });
    const failed = await adapter.failAction({
      ...action,
      resultArtifactRef: result,
      usage: { ...emptyAgentBudgetUsage(), modelInvocations: 1, inputTokens: 11 },
      error: makeAgentError({
        code: "AGENT_BUDGET_EXHAUSTED",
        category: "budget",
        retryable: false,
        stage: "budget.settle.inputTokens",
      }),
      now: "2030-01-01T00:09:02.000Z",
    });
    expect(failed.state.status).toBe("terminal-failure");
    expect(failed.budgetLedger.used.inputTokens).toBe(11);
    expect(failed.budgetLedger.reserved.inputTokens).toBe(0);
    await adapter.releaseLease({ ...action, now: "2030-01-01T00:09:03.000Z" });
    expect(
      await adapter.claim({
        workerId: claim.workerId,
        leaseDurationMs: 30_000,
        now: "2030-01-01T00:09:04.000Z",
      }),
    ).toBeUndefined();
    expect((await adapter.findAction(taskRef, action.actionId))?.resultArtifactRef).toEqual(result);
  });

  it("reads terminal-failure evidence and preserves committed budget and references", async () => {
    const started = await adapter.startTask({
      ...startCommand,
      commandId: "command-read-terminal",
      idempotencyKey: "idempotency-read-terminal",
    });
    expect(started.kind).toBe("succeeded");
    if (started.kind !== "succeeded") return;
    const taskRef = started.result.agentTaskRef;
    terminalFailureTaskRef = taskRef;
    const claim = await adapter.claim({
      workerId: "worker-read-terminal",
      leaseDurationMs: 30_000,
      now: "2030-01-01T00:10:00.000Z",
    });
    expect(claim?.task.envelope.agentTaskRef).toEqual(taskRef);
    if (claim === undefined) return;
    const intent = await putArtifact("read-intent", "diagnostic", "agent-action-intent");
    const actionResult = await putArtifact(
      "read-action-result",
      "diagnostic",
      "agent-action-result",
    );
    const outputOne = await putArtifact("read-output-1", "content", "agent-candidate");
    const outputTwo = await putArtifact("read-output-2", "content", "agent-candidate");
    const incrementOne = await putArtifact("read-increment-1", "diagnostic", "agent-increment");
    const incrementTwo = await putArtifact("read-increment-2", "diagnostic", "agent-increment");
    const validationRef = await putArtifact("read-validation", "diagnostic", "agent-validation");
    const reserved = await adapter.reserveAction({
      taskRef,
      workerId: claim.workerId,
      leaseToken: claim.leaseToken,
      actionId: "action-read-1",
      reservationId: "reservation-read-1",
      actionType: "model-invocation",
      sequence: 1,
      idempotencyKey: "action-read-idempotency-1",
      intentArtifactRef: intent,
      amount: { inputTokens: 10 },
      now: "2030-01-01T00:10:01.000Z",
    });
    await expect(
      adapter.completeAction({
        taskRef,
        workerId: claim.workerId,
        leaseToken: claim.leaseToken,
        actionId: "action-read-1",
        resultArtifactRef: actionResult,
        usage: { ...reserved.reservation.amount, inputTokens: 11 },
        now: "2030-01-01T00:10:01.500Z",
      }),
    ).rejects.toMatchObject({ details: { code: "AGENT_BUDGET_EXHAUSTED", retryable: false } });
    expect((await adapter.getTask(taskRef))?.budgetLedger).toEqual(reserved.task.budgetLedger);
    await adapter.completeAction({
      taskRef,
      workerId: claim.workerId,
      leaseToken: claim.leaseToken,
      actionId: "action-read-1",
      resultRef: outputOne,
      resultArtifactRef: actionResult,
      usage: { ...reserved.reservation.amount, inputTokens: 4 },
      activeWallClockMs: 1_000,
      now: "2030-01-01T00:10:02.000Z",
    });
    const secondReservation = await adapter.reserveAction({
      taskRef,
      workerId: claim.workerId,
      leaseToken: claim.leaseToken,
      actionId: "action-read-2",
      reservationId: "reservation-read-2",
      actionType: "deterministic-validation",
      sequence: 2,
      idempotencyKey: "action-read-idempotency-2",
      intentArtifactRef: intent,
      now: "2030-01-01T00:10:03.000Z",
    });
    await adapter.completeAction({
      taskRef,
      workerId: claim.workerId,
      leaseToken: claim.leaseToken,
      actionId: "action-read-2",
      resultRef: outputTwo,
      resultArtifactRef: actionResult,
      usage: secondReservation.reservation.amount,
      activeWallClockMs: 500,
      now: "2030-01-01T00:10:04.000Z",
    });
    for (const [candidateVersion, outputArtifact, incrementArtifact] of [
      [1, outputOne, incrementOne],
      [2, outputTwo, incrementTwo],
    ] as const) {
      await adapter.recordCandidate({
        candidate: {
          schemaVersion: "1",
          taskRef,
          candidateVersion,
          parentCandidateVersion: candidateVersion - 1,
          candidateArtifactRef: outputArtifact,
          incrementArtifactRef: incrementArtifact,
          validation: {
            schemaVersion: "1",
            items: [],
            disposition: "accepted",
            validationArtifactRef: validationRef,
            validatedAt: "2030-01-01T00:10:05.000Z",
          },
          disposition: "accepted",
          createdAt: "2030-01-01T00:10:05.000Z",
        },
        workerId: claim.workerId,
        leaseToken: claim.leaseToken,
      });
    }
    await adapter.failTask({
      taskRef,
      workerId: claim.workerId,
      leaseToken: claim.leaseToken,
      error: {
        schemaVersion: "1",
        code: "AGENT_VALIDATION_REJECTED",
        category: "validation",
        retryable: false,
        stage: "reader.terminal-failure",
        occurredAt: "2030-01-01T00:10:06.000Z",
      },
      now: "2030-01-01T00:10:06.000Z",
    });
    const snapshot = await adapter.getTask(taskRef);
    expect(snapshot?.state.status).toBe("terminal-failure");
    const read = await readerAdapter.readTerminalFailure(
      await readRequest("read-request-terminal"),
    );
    expect(read.kind).toBe("succeeded");
    if (read.kind !== "succeeded") return;
    expect(read.evidence.taskRef).toEqual(taskRef);
    expect(read.evidence.taskType).toBe("data-cleaning");
    expect(read.evidence.terminalStatus).toBe("terminal-failure");
    expect(read.evidence.error?.code).toBe("AGENT_VALIDATION_REJECTED");
    expect(read.evidence.usage).toEqual(snapshot?.budgetLedger.used);
    expect(read.evidence.usage.modelInvocations).toBe(1);
    expect(read.evidence.usage.inputTokens).toBe(4);
    expect(read.evidence.actionRefs).toEqual([
      { entityId: "action-read-1", versionId: "1" },
      { entityId: "action-read-2", versionId: "2" },
    ]);
    expect(read.evidence.candidateArtifactRefs).toEqual([outputOne, outputTwo]);
    expect(read.evidence.validationArtifactRefs).toEqual([validationRef]);
    expect(Object.keys(read.evidence).sort()).toEqual([
      "actionRefs",
      "candidateArtifactRefs",
      "error",
      "taskRef",
      "taskType",
      "terminalStatus",
      "usage",
      "validationArtifactRefs",
    ]);
    const serialized = JSON.stringify(read.evidence);
    for (const marker of [
      "envelope",
      "frozen",
      "intentArtifactRef",
      "incrementArtifactRef",
      "modelResponse",
      "authorizationContextRef",
    ]) {
      expect(serialized).not.toContain(marker);
    }
  });

  it("reads cancelled evidence with its cancel reason and committed references", async () => {
    const started = await adapter.startTask({
      ...startCommand,
      commandId: "command-read-cancelled",
      idempotencyKey: "idempotency-read-cancelled",
    });
    expect(started.kind).toBe("succeeded");
    if (started.kind !== "succeeded") return;
    const taskRef = started.result.agentTaskRef;
    cancelledTaskRef = taskRef;
    const claim = await adapter.claim({
      workerId: "worker-read-cancelled",
      leaseDurationMs: 30_000,
      now: "2030-01-01T00:20:00.000Z",
    });
    expect(claim?.task.envelope.agentTaskRef).toEqual(taskRef);
    if (claim === undefined) return;
    const intent = await putArtifact("cancel-intent", "diagnostic", "agent-action-intent");
    const actionResult = await putArtifact(
      "cancel-action-result",
      "diagnostic",
      "agent-action-result",
    );
    const output = await putArtifact("cancel-output", "content", "agent-candidate");
    const increment = await putArtifact("cancel-increment", "diagnostic", "agent-increment");
    const validationRef = await putArtifact("cancel-validation", "diagnostic", "agent-validation");
    const reserved = await adapter.reserveAction({
      taskRef,
      workerId: claim.workerId,
      leaseToken: claim.leaseToken,
      actionId: "action-cancel-1",
      reservationId: "reservation-cancel-1",
      actionType: "model-invocation",
      sequence: 1,
      idempotencyKey: "action-cancel-idempotency-1",
      intentArtifactRef: intent,
      now: "2030-01-01T00:20:01.000Z",
    });
    await adapter.completeAction({
      taskRef,
      workerId: claim.workerId,
      leaseToken: claim.leaseToken,
      actionId: "action-cancel-1",
      resultRef: output,
      resultArtifactRef: actionResult,
      usage: { ...reserved.reservation.amount, modelInvocations: 1 },
      activeWallClockMs: 250,
      now: "2030-01-01T00:20:02.000Z",
    });
    await adapter.recordCandidate({
      candidate: {
        schemaVersion: "1",
        taskRef,
        candidateVersion: 1,
        parentCandidateVersion: 0,
        candidateArtifactRef: output,
        incrementArtifactRef: increment,
        validation: {
          schemaVersion: "1",
          items: [],
          disposition: "accepted",
          validationArtifactRef: validationRef,
          validatedAt: "2030-01-01T00:20:03.000Z",
        },
        disposition: "accepted",
        createdAt: "2030-01-01T00:20:03.000Z",
      },
      workerId: claim.workerId,
      leaseToken: claim.leaseToken,
    });
    const cancelled = await adapter.cancelTask({
      kind: "cancel-task",
      commandId: "command-read-cancel",
      idempotencyKey: "idempotency-read-cancel",
      projectId: authorization.projectId,
      actorId: authorization.actorId,
      issuedAt: "2030-01-01T00:20:04.000Z",
      authorization: cancelAuthorization,
      payload: { agentTaskRef: taskRef, reasonCode: "user-request" },
    });
    expect(cancelled.kind).toBe("succeeded");
    const snapshot = await adapter.getTask(taskRef);
    expect(snapshot?.state.status).toBe("cancelled");
    const read = await readerAdapter.readTerminalFailure(
      await readRequest("read-request-cancelled", { taskRef }),
    );
    expect(read.kind).toBe("succeeded");
    if (read.kind !== "succeeded") return;
    expect(read.evidence.terminalStatus).toBe("cancelled");
    expect(read.evidence.cancelReasonCode).toBe("user-request");
    expect(read.evidence.error).toBeUndefined();
    expect(read.evidence.usage).toEqual(snapshot?.budgetLedger.used);
    expect(read.evidence.usage.modelInvocations).toBe(1);
    expect(read.evidence.actionRefs).toEqual([{ entityId: "action-cancel-1", versionId: "1" }]);
    expect(read.evidence.candidateArtifactRefs).toEqual([output]);
    expect(read.evidence.validationArtifactRefs).toEqual([validationRef]);
  });

  it("keeps every non-enumerable failure boundary in one denial shape", async () => {
    expect(terminalFailureTaskRef).toBeDefined();
    const pending = await adapter.startTask({
      ...startCommand,
      commandId: "command-read-pending",
      idempotencyKey: "idempotency-read-pending",
    });
    expect(pending.kind).toBe("succeeded");
    if (pending.kind !== "succeeded") return;
    const pendingRef = pending.result.agentTaskRef;
    const knownRef = terminalFailureTaskRef!;
    const forgedSource = await readAuthorizationFor("read-forged-context-source");
    const cases = [
      {
        name: "unknown task",
        request: await readRequest("read-deny-unknown", {
          taskRef: {
            ...knownRef,
            reference: { entityId: "agent-task:project-1:missing", versionId: "1" },
          },
        }),
      },
      {
        name: "cross project target",
        request: await readRequest("read-deny-cross-project", {
          projectId: "project-2",
          taskRef: knownRef,
        }),
      },
      {
        name: "drifted exact task reference",
        request: await readRequest("read-deny-drifted-ref", {
          taskRef: { ...knownRef, promptTemplateRef: ref("other-prompt") },
        }),
      },
      {
        name: "wrong expected task type",
        request: await readRequest("read-deny-expected-type", {
          expectedTaskType: "knowledge-authoring",
        }),
      },
      {
        name: "non-terminal task",
        request: await readRequest("read-deny-non-terminal", { taskRef: pendingRef }),
      },
      {
        name: "capability without read",
        request: await readRequest("read-deny-capability", {
          authorization: { ...forgedSource, grantedActions: ["confirm-assistant-command"] },
        }),
      },
      {
        name: "unregistered authorization context",
        request: await readRequest("read-deny-context", {
          authorization: {
            ...forgedSource,
            authorizationContextRef: {
              kind: "authorization-context",
              reference: ref("missing-authorized-context"),
            },
          },
        }),
      },
      {
        name: "missing verifier",
        request: await readRequest("read-deny-verifier"),
        reader: adapter,
      },
    ] as const;
    const denials: ModuleErrorV1[] = [];
    for (const testCase of cases) {
      const reader = "reader" in testCase ? testCase.reader : readerAdapter;
      const result = await reader.readTerminalFailure(testCase.request);
      expect(result.kind, testCase.name).toBe("failed");
      if (result.kind !== "failed") continue;
      denials.push(result.error);
    }
    expect(denials).toHaveLength(cases.length);
    for (const denial of denials) {
      expect(denial).toMatchObject({
        code: "AUTHORIZATION_DENIED",
        category: "authorization",
        retryable: false,
        requiredActions: ["read-project-business-facts"],
      });
      const serialized = JSON.stringify(denial);
      for (const marker of [
        knownRef.reference.entityId,
        pendingRef.reference.entityId,
        "terminal-failure",
        "cancelled",
        "data-cleaning",
      ]) {
        expect(serialized).not.toContain(marker);
      }
    }
    const shapes = denials.map((denial) =>
      JSON.stringify({ ...denial, occurredAt: "normalized", causalRunId: "normalized" }),
    );
    expect(new Set(shapes).size).toBe(1);

    const claim = await adapter.claim({
      workerId: "worker-read-cleanup",
      leaseDurationMs: 30_000,
      now: "2030-01-01T00:30:00.000Z",
    });
    expect(claim?.task.envelope.agentTaskRef).toEqual(pendingRef);
    if (claim === undefined) return;
    await adapter.failTask({
      taskRef: pendingRef,
      workerId: claim.workerId,
      leaseToken: claim.leaseToken,
      error: {
        schemaVersion: "1",
        code: "AGENT_VALIDATION_REJECTED",
        category: "validation",
        retryable: false,
        stage: "reader.pending-cleanup",
        occurredAt: "2030-01-01T00:30:01.000Z",
      },
      now: "2030-01-01T00:30:01.000Z",
    });
    expect((await adapter.getTask(pendingRef))?.state.status).toBe("terminal-failure");
  });

  it("records each successful access without command receipts or outbox events", async () => {
    const otherProjectStart = await adapter.startTask({
      ...startCommand,
      commandId: "command-read-project-two",
      idempotencyKey: "idempotency-read-project-two",
      projectId: "project-2",
      authorization: { ...authorization, projectId: "project-2" },
    });
    expect(otherProjectStart.kind).toBe("succeeded");
    if (otherProjectStart.kind !== "succeeded") return;
    const projectTwoTaskRef = otherProjectStart.result.agentTaskRef;
    const otherProjectClaim = await adapter.claim({
      workerId: "worker-read-project-two",
      leaseDurationMs: 30_000,
      now: "2030-01-01T00:40:00.000Z",
    });
    expect(otherProjectClaim?.task.envelope.agentTaskRef).toEqual(projectTwoTaskRef);
    if (otherProjectClaim === undefined) return;
    await adapter.failTask({
      taskRef: projectTwoTaskRef,
      workerId: otherProjectClaim.workerId,
      leaseToken: otherProjectClaim.leaseToken,
      error: {
        schemaVersion: "1",
        code: "AGENT_VALIDATION_REJECTED",
        category: "validation",
        retryable: false,
        stage: "reader.project-two",
        occurredAt: "2030-01-01T00:40:01.000Z",
      },
      now: "2030-01-01T00:40:01.000Z",
    });
    expect((await adapter.getTask(projectTwoTaskRef))?.state.status).toBe("terminal-failure");

    const requestId = "read-request-idempotent";
    const request = await readRequest(requestId);
    const first = await readerAdapter.readTerminalFailure(request);
    expect(first.kind).toBe("succeeded");
    if (first.kind !== "succeeded") return;
    const initialReceipts = await fixture.postgres.adminPool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM business.command_receipts WHERE command_kind = $1 AND idempotency_key = $2",
      ["agent-task.read-failure-evidence", requestId],
    );
    expect(initialReceipts.rows[0]?.count).toBe("0");
    const initialAudits = await fixture.postgres.adminPool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM audit.entries WHERE action = $1 AND command_id = $2",
      ["agent-task.read-failure-evidence", requestId],
    );
    expect(initialAudits.rows[0]?.count).toBe("1");
    const replay = await readerAdapter.readTerminalFailure(request);
    expect(replay).toEqual(first);
    const replayedReceipts = await fixture.postgres.adminPool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM business.command_receipts WHERE command_kind = $1 AND idempotency_key = $2",
      ["agent-task.read-failure-evidence", requestId],
    );
    expect(replayedReceipts.rows[0]?.count).toBe("0");
    const replayedAudits = await fixture.postgres.adminPool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM audit.entries WHERE action = $1 AND command_id = $2",
      ["agent-task.read-failure-evidence", requestId],
    );
    expect(replayedAudits.rows[0]?.count).toBe("2");
    const events = await fixture.postgres.adminPool.query<{ event_id: string }>(
      "SELECT event_id FROM outbox.events WHERE producer_command_id = $1",
      [requestId],
    );
    expect(events.rows).toHaveLength(0);

    const otherTarget = await readerAdapter.readTerminalFailure(
      await readRequest(requestId, { taskRef: cancelledTaskRef! }),
    );
    expect(otherTarget).toMatchObject({ kind: "succeeded" });
    const otherType = await readerAdapter.readTerminalFailure(
      await readRequest(requestId, { expectedTaskType: "knowledge-authoring" }),
    );
    expect(otherType).toMatchObject({ kind: "failed", error: { code: "AUTHORIZATION_DENIED" } });
    const sameRequestOtherProject = await readerAdapter.readTerminalFailure(
      await readRequest(requestId, { projectId: "project-2", taskRef: projectTwoTaskRef }),
    );
    expect(sameRequestOtherProject).toMatchObject({
      kind: "succeeded",
    });
  });

  /**
   * C29 IP-04 成功路径：真实 `calibration-suggestion` 任务完成后，精确结果窄读
   * 只回传冻结输入、真实父运行、候选工件与已提交预算，且不写回执/审计/事件。
   */
  it("reads a completed calibration-suggestion result with frozen input, parent run and candidate refs", async () => {
    const started = await adapter.startTask({
      ...startCommand,
      commandId: "command-read-completed",
      idempotencyKey: "idempotency-read-completed",
      payload: { ...startCommand.payload, taskType: "calibration-suggestion" },
    });
    expect(started.kind).toBe("succeeded");
    if (started.kind !== "succeeded") return;
    const taskRef = started.result.agentTaskRef;
    expect(taskRef.taskType).toBe("calibration-suggestion");
    completedTaskRef = taskRef;
    const claim = await adapter.claim({
      workerId: "worker-read-completed",
      leaseDurationMs: 30_000,
      now: "2030-01-01T01:00:00.000Z",
    });
    expect(claim?.task.envelope.agentTaskRef).toEqual(taskRef);
    if (claim === undefined) return;
    const intent = await putArtifact("completed-intent", "diagnostic", "agent-action-intent");
    const actionResult = await putArtifact(
      "completed-action-result",
      "diagnostic",
      "agent-action-result",
    );
    const candidateArtifact = await putArtifact(
      "completed-candidate",
      "content",
      "agent-candidate",
    );
    const incrementArtifact = await putArtifact(
      "completed-increment",
      "diagnostic",
      "agent-increment",
    );
    const validationArtifact = await putArtifact(
      "completed-validation",
      "diagnostic",
      "agent-validation",
    );
    const validation = {
      schemaVersion: "1" as const,
      items: [],
      disposition: "accepted" as const,
      validationArtifactRef: validationArtifact,
      validatedAt: "2030-01-01T01:00:02.500Z",
    };
    const resultRef = buildCompletedAgentTaskResult(
      taskRef,
      { kind: "calibration-suggestion", reference: ref("calibration-suggestion-1") },
      { kind: "validation-snapshot", reference: ref("calibration-validation-1") },
    );
    completedResultRef = resultRef;
    const reserved = await adapter.reserveAction({
      taskRef,
      workerId: claim.workerId,
      leaseToken: claim.leaseToken,
      actionId: "action-completed-1",
      reservationId: "reservation-completed-1",
      actionType: "model-invocation",
      sequence: 1,
      idempotencyKey: "action-completed-idempotency-1",
      intentArtifactRef: intent,
      amount: { inputTokens: 10 },
      now: "2030-01-01T01:00:01.000Z",
    });
    await adapter.recordCandidate({
      candidate: {
        schemaVersion: "1",
        taskRef,
        candidateVersion: 1,
        parentCandidateVersion: 0,
        candidateArtifactRef: candidateArtifact,
        incrementArtifactRef: incrementArtifact,
        validation,
        resultRef,
        disposition: "accepted",
        createdAt: "2030-01-01T01:00:02.000Z",
      },
      workerId: claim.workerId,
      leaseToken: claim.leaseToken,
    });
    await adapter.completeAction({
      taskRef,
      workerId: claim.workerId,
      leaseToken: claim.leaseToken,
      actionId: "action-completed-1",
      resultRef: candidateArtifact,
      resultArtifactRef: actionResult,
      usage: { ...reserved.reservation.amount, inputTokens: 4 },
      activeWallClockMs: 1_000,
      now: "2030-01-01T01:00:03.000Z",
    });
    await adapter.completeTask({
      taskRef,
      workerId: claim.workerId,
      leaseToken: claim.leaseToken,
      resultRef,
      now: "2030-01-01T01:00:04.000Z",
    });
    const snapshot = await adapter.getTask(taskRef);
    expect(snapshot?.state.status).toBe("completed");
    expect(snapshot?.state.resultRef).toEqual(resultRef);

    const okRequest = completedReadRequestFor(
      "read-completed-result-ok",
      await readAuthorizationFor("read-completed-result-ok"),
    );
    const wrongVersionRequest = completedReadRequestFor(
      "read-completed-result-wrong-version",
      await readAuthorizationFor("read-completed-result-wrong-version"),
      { taskRef: { ...taskRef, reference: { ...taskRef.reference, versionId: "2" } } },
    );
    const before = await readSideEffectCounters();
    const read = await readerAdapter.readCompletedResult(okRequest);
    expect(read.kind).toBe("succeeded");
    if (read.kind !== "succeeded") return;
    expect(read.result.taskRef).toEqual(taskRef);
    expect(read.result.taskType).toBe("calibration-suggestion");
    expect(read.result.resultRef).toEqual(resultRef);
    expect(read.result.frozenInputRef).toEqual(startCommand.payload.frozenInputRef);
    expect(read.result.parentRunRef).toEqual(startCommand.payload.parentRunRef);
    expect(read.result.candidateVersion).toBe(1);
    expect(read.result.candidateArtifactRef).toEqual(candidateArtifact);
    expect(read.result.incrementArtifactRef).toEqual(incrementArtifact);
    expect(read.result.validation).toEqual(validation);
    expect(read.result.usage).toEqual(snapshot?.budgetLedger.used);
    expect(read.result.usage.modelInvocations).toBe(1);
    expect(read.result.actionRefs).toEqual([{ entityId: "action-completed-1", versionId: "1" }]);
    expect(Object.keys(read.result).sort()).toEqual([
      "actionRefs",
      "candidateArtifactRef",
      "candidateVersion",
      "frozenInputRef",
      "incrementArtifactRef",
      "parentRunRef",
      "resultRef",
      "taskRef",
      "taskType",
      "usage",
      "validation",
    ]);
    const serialized = JSON.stringify(read.result);
    for (const marker of [
      "envelope",
      "modelResponse",
      "authorizationContextRef",
      "intentArtifactRef",
    ]) {
      expect(serialized).not.toContain(marker);
    }

    const refused = await readerAdapter.readCompletedResult(wrongVersionRequest);
    expect(refused.kind).toBe("failed");
    const after = await readSideEffectCounters();
    expect(after).toEqual(before);
  });

  /**
   * C29 IP-04 失败路径：完成结果窄读的每一个边界（工程、版本、任务类型、结果引用、存在性、能力）
   * 都折叠成同一个不可枚举 `AUTHORIZATION_DENIED`；授权先于存在性，且整条路径零写入。
   */
  it("folds every completed-result read boundary into one denial without writing", async () => {
    expect(completedTaskRef).toBeDefined();
    expect(completedResultRef).toBeDefined();
    const taskRef = completedTaskRef!;
    const resultRef = completedResultRef!;
    const requestId = "read-completed-result-denied";
    // 固定时钟让 `occurredAt` 可比较：同一 requestId 下所有拒绝必须逐字段相同。
    const denialReader = new PostgresAgentTaskAdapter({
      db: fixture.runtime.db,
      registry: definition,
      transactionUnit: fixture.transactionUnit,
      artifactStore: fixture.store,
      referenceGuard: fixture.registry,
      authorization: access,
      now: () => READ_CLOCK,
    });
    const authorization = await readAuthorizationFor(requestId);
    const projectTwoAuthorization = await readAuthorizationFor(requestId, "project-2");
    const cases: ReadonlyArray<readonly [string, AgentTaskCompletedResultReadRequestV1]> = [
      [
        "跨工程",
        completedReadRequestFor(requestId, projectTwoAuthorization, { projectId: "project-2" }),
      ],
      [
        "错任务版本",
        completedReadRequestFor(requestId, authorization, {
          taskRef: { ...taskRef, reference: { ...taskRef.reference, versionId: "2" } },
        }),
      ],
      [
        "错期望任务类型",
        completedReadRequestFor(requestId, authorization, { expectedTaskType: "data-cleaning" }),
      ],
      [
        "错结果引用",
        completedReadRequestFor(requestId, authorization, {
          resultRef: {
            ...resultRef,
            reference: { ...resultRef.reference, entityId: "agent-result:other" },
          },
        }),
      ],
      [
        "任务不存在",
        completedReadRequestFor(requestId, authorization, {
          taskRef: {
            ...taskRef,
            reference: { entityId: "agent-task:project-1:missing", versionId: "1" },
          },
        }),
      ],
      [
        "非完成状态",
        completedReadRequestFor(requestId, authorization, { taskRef: terminalFailureTaskRef! }),
      ],
      [
        "缺读取能力",
        completedReadRequestFor(requestId, authorization, {
          authorization: { ...authorization, grantedActions: ["confirm-assistant-command"] },
        }),
      ],
    ];
    const expectedDenial: AgentTaskCompletedResultReadResultV1 = {
      kind: "failed",
      error: {
        stageCode: "agent-task.read-failure-evidence",
        occurredAt: READ_CLOCK,
        causalRunId: requestId,
        code: "AUTHORIZATION_DENIED",
        category: "authorization",
        retryable: false,
        requiredActions: ["read-project-business-facts"],
        // 引用当前授权策略版本；随策略升版变化，不在此钉死具体版本号。
        authorizationPolicyRef: ACCESS_POLICY_REF_V1,
      },
    };
    // 非完成状态用例必须命中真实存在的行：否则拒绝可能只来自“查不到”，钉不住状态门。
    const nonCompletedRow = await sql<{ status: string }>`
      SELECT status FROM business.agent_tasks
      WHERE agent_task_id = ${terminalFailureTaskRef!.reference.entityId}
        AND project_id = 'project-1'
        AND version_id = ${terminalFailureTaskRef!.reference.versionId}
    `.execute(fixture.runtime.db);
    expect(nonCompletedRow.rows).toEqual([{ status: "terminal-failure" }]);

    const before = await readSideEffectCounters();
    const denials: AgentTaskCompletedResultReadResultV1[] = [];
    for (const [name, caseRequest] of cases) {
      const result = await denialReader.readCompletedResult(caseRequest);
      expect(result.kind, name).toBe("failed");
      if (result.kind !== "failed") continue;
      denials.push(result);
    }
    expect(denials).toHaveLength(cases.length);
    for (const denial of denials) expect(denial).toEqual(expectedDenial);
    const serialized = JSON.stringify(denials);
    for (const marker of [
      taskRef.reference.entityId,
      resultRef.reference.entityId,
      "calibration-suggestion",
    ]) {
      expect(serialized).not.toContain(marker);
    }

    // 结果必须命中候选保存的公共结果引用：摘掉候选结果引用后同一请求必须同样拒绝，恢复后又能读到。
    const candidateRow = await sql<{ result_ref: unknown }>`
      SELECT result_ref FROM business.agent_task_candidates
      WHERE agent_task_id = ${taskRef.reference.entityId}
    `.execute(fixture.runtime.db);
    expect(candidateRow.rows).toHaveLength(1);
    try {
      await fixture.postgres.adminPool.query(
        "UPDATE business.agent_task_candidates SET result_ref = NULL WHERE agent_task_id = $1",
        [taskRef.reference.entityId],
      );
      const orphaned = await denialReader.readCompletedResult(
        completedReadRequestFor(requestId, authorization),
      );
      expect(orphaned).toEqual(expectedDenial);
    } finally {
      await fixture.postgres.adminPool.query(
        "UPDATE business.agent_task_candidates SET result_ref = $2::jsonb WHERE agent_task_id = $1",
        [taskRef.reference.entityId, JSON.stringify(candidateRow.rows[0]!.result_ref)],
      );
    }
    const restored = await denialReader.readCompletedResult(
      completedReadRequestFor(requestId, authorization),
    );
    expect(restored).toEqual({
      kind: "succeeded",
      result: expect.objectContaining({ taskRef, resultRef, candidateVersion: 1 }),
    });

    // 授权先行：C06 复核直接抛拒绝时，读路径一次都不得回到 C08 存储取行。
    const storageCalls = { count: 0 };
    const verifyCalls: AuthorizationVerificationRequestV1[] = [];
    const verify = vi.fn(async (request: AuthorizationVerificationRequestV1) => {
      verifyCalls.push(request);
      throw new AccessServiceError({
        code: "AUTHORIZATION_DENIED",
        stage: "verify",
        occurredAt: READ_CLOCK,
        diagnosticRef: {
          kind: "diagnostic-artifact",
          reference: ref("read-completed-access-denied"),
        },
        contextRefs: [],
        retryable: false,
        requiredActions: ["read-project-business-facts"],
        authorizationPolicyRef: { entityId: "access-policy", versionId: "v1" },
      });
    });
    const spyReader = new PostgresAgentTaskAdapter({
      db: countingStorage(storageCalls),
      registry: definition,
      transactionUnit: fixture.transactionUnit,
      artifactStore: fixture.store,
      referenceGuard: fixture.registry,
      authorization: { verify } as unknown as LocalIdentityAccessV1,
      now: () => READ_CLOCK,
    });
    const verifyDenied = await spyReader.readCompletedResult(
      completedReadRequestFor(requestId, authorization),
    );
    expect(verifyDenied).toEqual(expectedDenial);
    expect(verify).toHaveBeenCalledTimes(1);
    expect(verifyCalls[0]).toMatchObject({
      branch: "agent-task.read-failure-evidence",
      invocationId: requestId,
      projectId: "project-1",
    });
    expect(storageCalls.count).toBe(0);
    // 反证计数有效：同一口径的代理上真实查询必须被计入，`toBe(0)` 才不是空断言。
    await countingStorage(storageCalls)
      .selectFrom("business.agent_tasks")
      .select("agent_task_id")
      .limit(1)
      .execute();
    expect(storageCalls.count).toBe(1);
    const after = await readSideEffectCounters();
    expect(after).toEqual(before);
  });

  /**
   * C35 只读面：授权先于存在性——跨工程、缺能力与游标错配都在命中存储前收口；
   * 读取本身不写回执、审计或事件。
   */
  it("serves the bounded UI read face without leaking authority or write effects", async () => {
    const uiReadAuthorizationFor = async (requestId: string, projectId = "project-1") => {
      const decision = await access!.authorize({
        invocation: { kind: "human-session", sessionToken: managerSessionToken! },
        invocationId: requestId,
        projectId,
        branch: "agent-task.read",
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
      });
      return decision.context;
    };
    const uiQuery = async (
      requestId: string,
      kind: string,
      payload: object,
      overrides: Record<string, unknown> = {},
    ) =>
      readerAdapter.read({
        queryId: requestId,
        projectId: "project-1",
        actorId: managerAccountId!,
        requestedAt: READ_REQUESTED_AT,
        authorization: await uiReadAuthorizationFor(requestId),
        kind,
        payload,
        ...overrides,
      } as never);

    const before = await readSideEffectCounters();

    // 缺能力：一律拒绝，且不泄露目标是否存在。
    const missingCapability = await readerAdapter.read({
      queryId: "ui-read-missing-capability",
      projectId: "project-1",
      actorId: managerAccountId!,
      requestedAt: READ_REQUESTED_AT,
      authorization: {
        ...(await readAuthorizationFor("ui-read-missing-capability")),
        grantedActions: [],
      },
      kind: "list",
      payload: {},
    } as never);
    expect(missingCapability.kind).toBe("failed");
    if (missingCapability.kind !== "failed") return;
    expect(missingCapability.error.code).toBe("AUTHORIZATION_DENIED");

    // 跨工程：读面只服务当前工程内获准任务。
    const crossProject = await readerAdapter.read({
      queryId: "ui-read-cross-project",
      projectId: "project-1",
      actorId: managerAccountId!,
      requestedAt: READ_REQUESTED_AT,
      authorization: await uiReadAuthorizationFor("ui-read-cross-project", "project-2"),
      kind: "detail",
      payload: { agentTaskRef: terminalFailureTaskRef! },
    } as never);
    expect(crossProject.kind).toBe("failed");

    // 列表：按公共状态返回摘要，公共 failed 同时覆盖可重试与终局失败两类内部状态。
    const list = await uiQuery("ui-read-list", "list", { pageSize: 2 });
    expect(list.kind).toBe("succeeded");
    if (list.kind !== "succeeded" || list.result.kind !== "list") return;
    const publicFailed = await uiQuery("ui-read-list-failed", "list", {
      status: "failed",
      pageSize: 25,
    });
    expect(publicFailed.kind).toBe("succeeded");
    if (publicFailed.kind !== "succeeded" || publicFailed.result.kind !== "list") return;
    const internalStatuses = new Set(
      (
        await fixture.postgres.adminPool.query<{ status: string }>(
          "SELECT status FROM business.agent_tasks WHERE project_id = $1",
          ["project-1"],
        )
      ).rows.map((row) => row.status),
    );
    // 公共 failed 必须等于内部 retryable-failure 与 terminal-failure 的合计，不能只算其一。
    const expectedFailed = (
      await fixture.postgres.adminPool.query<{ count: string }>(
        "SELECT count(*)::text AS count FROM business.agent_tasks WHERE project_id = $1 AND status IN ($2, $3)",
        ["project-1", "retryable-failure", "terminal-failure"],
      )
    ).rows[0]?.count;
    const expectedFailedCount = Number(expectedFailed);
    // 至少存在终局失败任务，公共 failed 的条数必须等于两类内部失败状态的行数合计。
    expect(internalStatuses.has("terminal-failure")).toBe(true);
    expect(expectedFailedCount).toBeGreaterThan(0);
    expect(publicFailed.result.items.length).toBe(expectedFailedCount);
    expect(publicFailed.result.items.every((item) => item.status === "failed")).toBe(true);
    expect(list.result.asOfRecordedAt).toBe(READ_REQUESTED_AT);
    for (const item of list.result.items) {
      expect(item.agentTaskRef.kind).toBe("agent-task");
      // 摘要不含输入正文、预算或行动。
      expect(Object.keys(item).sort()).toEqual(
        [
          "agentTaskRef",
          "createdAt",
          "frozenInputRef",
          "initiatorActorId",
          "parentRunRef",
          "status",
          "taskVersion",
          "updatedAt",
        ].sort(),
      );
    }

    // 游标绑定：伪造或错配的游标失败关闭，而不是从头返回一页。
    const forged = await uiQuery("ui-read-forged-cursor", "list", {
      pageSize: 2,
      cursor: "bm90LWEtY3Vyc29y",
    });
    expect(forged.kind).toBe("failed");
    const rebound = await uiQuery("ui-read-rebound-cursor", "list", {
      pageSize: 2,
      cursor: list.result.nextCursor,
    });
    expect(rebound, JSON.stringify(rebound)).toMatchObject({ kind: "succeeded" });
    if (rebound.kind !== "succeeded" || rebound.result.kind !== "list") return;
    const expected = await fixture.postgres.adminPool.query<{ agent_task_id: string }>(
      "SELECT agent_task_id FROM business.agent_tasks WHERE project_id = $1 AND created_at <= $2 ORDER BY created_at DESC, agent_task_id DESC LIMIT 4",
      ["project-1", READ_REQUESTED_AT],
    );
    expect(
      [...list.result.items, ...rebound.result.items].map(
        (item) => item.agentTaskRef.reference.entityId,
      ),
    ).toEqual(expected.rows.map((row) => row.agent_task_id));
    const changedFilter = await uiQuery("ui-read-rebound-cursor", "list", {
      pageSize: 2,
      taskType: "data-cleaning",
      cursor: list.result.nextCursor,
    });
    expect(changedFilter.kind).toBe("failed");
    const changedScope = await uiQuery(
      "ui-read-new-scope",
      "list",
      {
        pageSize: 2,
        cursor: list.result.nextCursor,
      },
      {
        authorization: {
          ...(await uiReadAuthorizationFor("ui-read-new-scope")),
          sourceAccessGrantRefs: [],
        },
      },
    );
    expect(changedScope.kind).toBe("succeeded");
    const failedRead = vi.spyOn(fixture.runtime.db, "selectFrom").mockImplementationOnce(() => {
      throw Object.assign(new Error("database unavailable"), { code: "ECONNRESET" });
    });
    try {
      const failed = await uiQuery("ui-read-database-failure", "list", { pageSize: 2 });
      expect(failed).toMatchObject({
        kind: "failed",
        error: {
          code: "TRANSIENT_FAILURE",
          retryable: true,
          diagnosticRef: { kind: "diagnostic-artifact" },
        },
      });
    } finally {
      failedRead.mockRestore();
    }

    // 详情：原预算策略与台账整体呈现，安全错误只有结构化字段。
    const detail = await uiQuery("ui-read-detail", "detail", {
      agentTaskRef: terminalFailureTaskRef!,
    });
    expect(detail.kind).toBe("succeeded");
    if (detail.kind !== "succeeded" || detail.result.kind !== "detail") return;
    expect(detail.result.budget.policy).toBeDefined();
    expect(detail.result.budget.ledger).toBeDefined();
    expect(
      await uiQuery("ui-read-detail-by-identity", "detail", {
        agentTaskRef: { kind: "agent-task", reference: terminalFailureTaskRef!.reference },
      }),
    ).toMatchObject({
      kind: "succeeded",
      result: { kind: "detail", summary: { agentTaskRef: terminalFailureTaskRef! } },
    });
    expect(detail.result.safeError?.code).toBe("AGENT_VALIDATION_REJECTED");
    expect(Object.keys(detail.result.safeError ?? {}).sort()).not.toContain("message");
    // 终局任务无法恢复/取消，也没有待确认提案。
    expect(detail.result.actions.map((action) => action.branch).sort()).toEqual([
      "agent-task.cancel-task",
      "agent-task.confirm-command",
      "agent-task.resume-task",
    ]);

    // 行动、候选与逐项校验按页返回引用与实际用量，不返回命令或模型正文。
    const actions = await uiQuery("ui-read-actions", "actions", {
      agentTaskRef: terminalFailureTaskRef!,
    });
    expect(actions.kind).toBe("succeeded");
    if (actions.kind !== "succeeded" || actions.result.kind !== "actions") return;
    expect(actions.result.items.length).toBe(2);
    for (const entry of actions.result.items) {
      expect(Object.keys(entry).sort()).not.toContain("modelOutput");
      expect(entry.usage).toBeDefined();
    }

    const candidates = await uiQuery("ui-read-candidates", "candidates", {
      agentTaskRef: terminalFailureTaskRef!,
    });
    expect(candidates.kind).toBe("succeeded");
    if (candidates.kind !== "succeeded" || candidates.result.kind !== "candidates") return;
    expect(candidates.result.items.map((entry) => entry.candidateVersion)).toEqual([1, 2]);

    const validation = await uiQuery("ui-read-validation", "validation", {
      agentTaskRef: terminalFailureTaskRef!,
      candidateVersion: 1,
    });
    expect(validation.kind).toBe("succeeded");
    if (validation.kind !== "succeeded" || validation.result.kind !== "validation") return;
    expect(validation.result.candidateVersion).toBe(1);
    const persistedValidation = await fixture.postgres.adminPool.query<{
      validation: { validationArtifactRef: unknown };
    }>(
      "SELECT validation FROM business.agent_task_candidates WHERE agent_task_id = $1 AND candidate_version = 1",
      [terminalFailureTaskRef!.reference.entityId],
    );
    expect(candidates.result.items[0]?.validationArtifactRef).toEqual(
      persistedValidation.rows[0]?.validation.validationArtifactRef,
    );

    // 未知候选版本的校验引用不可见：整页安全失败，不用替代内容填补。
    const unknownCandidate = await uiQuery("ui-read-validation-unknown", "validation", {
      agentTaskRef: terminalFailureTaskRef!,
      candidateVersion: 99,
    });
    expect(unknownCandidate.kind).toBe("failed");

    // 启动上下文：终局任务不能作为交互启动来源。
    const launch = await uiQuery("ui-read-launch", "launch-context", {
      sourceAgentTaskRef: terminalFailureTaskRef!,
    });
    expect(launch.kind).toBe("succeeded");
    if (launch.kind !== "succeeded" || launch.result.kind !== "launch-context") return;
    expect(launch.result.launchContext).toEqual({
      supported: false,
      reasonCode: "SOURCE_TASK_TERMINAL",
    });

    // 只读面不产生任何回执、审计或事件。
    expect(await readSideEffectCounters()).toEqual(before);
  });

  /**
   * CH-9 待办「待你执行 · 命令」来源：只有当前操作者发起、仍在等待确认、且该提案还没有
   * 确认或驳回记录的任务才算未决命令。种子走真实写入路径后把行置为等待确认，避免全局
   * claim 的排队不确定性；排序时刻是任务的 updated_at，提案时间另存于持久提案工件。
   */
  /**
   * 回归：带当前提案的任务必须能读出详情与提案。
   *
   * 详情读要把提案正文从受保护工件读出并按 Schema 解析；读不到正文时不能把失败
   * 折算成「任务没有提案」，也不能整体收口成技术失败。
   */
  it("reads the detail of a task that has a current proposal", async () => {
    const prepared = prepareAgentTaskStart(
      {
        ...startCommand,
        commandId: "command-detail-proposal",
        idempotencyKey: "idempotency-detail-proposal",
        payload: { ...startCommand.payload, triggerMode: "interactive" },
      },
      cleaningDefinition,
      "2030-01-01T00:30:00.000Z",
    );
    await adapter.createTask(prepared);
    const targetRef = await putArtifact("detail-target", "content", "agent-candidate");
    const commandArtifactRef = await putArtifact("detail-command", "diagnostic", "agent-command", {
      commandKind: "fixture-cleaning.apply",
      targetRef,
    });
    const proposal = AgentCommandProposalV1Schema.parse({
      schemaVersion: "1",
      commandProposalRef: {
        kind: "command-proposal",
        reference: ref("proposal-detail", "1"),
      },
      taskRef: prepared.taskRef,
      projectId: authorization.projectId,
      targetRef,
      expectedTargetVersion: targetRef.reference,
      commandArtifactRef,
      commandIdempotencyKey: "detail-apply",
      expectedEffect: "cleaning-applied",
      externalEffects: [],
      proposedAt: "2030-01-01T00:29:00.000Z",
    });
    const proposalArtifactRef = await putArtifact(
      "detail-proposal",
      "diagnostic",
      "agent-command-proposal",
      proposal,
    );
    await fixture.postgres.adminPool.query(
      `UPDATE business.agent_tasks
          SET status = 'waiting-user-confirmation',
              current_proposal_ref = $1::jsonb,
              current_proposal_artifact_ref = $2::jsonb,
              updated_at = $3
        WHERE agent_task_id = $4`,
      [
        JSON.stringify(proposal.commandProposalRef),
        JSON.stringify(proposalArtifactRef),
        "2030-01-01T00:30:00.000Z",
        prepared.taskRef.reference.entityId,
      ],
    );

    const readAuthorization = await access!.authorize({
      invocation: { kind: "human-session", sessionToken: managerSessionToken! },
      invocationId: "detail-proposal-read",
      projectId: "project-1",
      branch: "agent-task.read",
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
    });
    const detail = await readerAdapter.read({
      queryId: "detail-proposal-read",
      projectId: "project-1",
      actorId: managerAccountId!,
      requestedAt: READ_REQUESTED_AT,
      authorization: readAuthorization.context,
      kind: "detail",
      payload: { agentTaskRef: prepared.taskRef },
    } as never);
    expect(detail.kind).toBe("succeeded");
    if (detail.kind !== "succeeded" || detail.result.kind !== "detail") return;
    expect(detail.result.currentProposal?.commandProposalRef.reference.entityId).toBe(
      "proposal-detail",
    );
    expect(detail.result.currentProposal?.commandProposalRef.reference.versionId).toBe("1");
  });

  it("lists only the current actor's unconfirmed command proposals with bounded keyset paging", async () => {
    const todoAuthorizationFor = async (requestId: string) => {
      const decision = await access!.authorize({
        invocation: { kind: "human-session", sessionToken: managerSessionToken! },
        invocationId: requestId,
        projectId: "project-1",
        branch: "agent-task.read",
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
      });
      return decision.context;
    };
    const todoRequest = async (
      queryId: string,
      overrides: {
        readonly after?: ReviewTodoSourceRequestV1["after"];
        readonly pageSize?: number;
      } = {},
    ): Promise<ReviewTodoSourceRequestV1> => ({
      queryId,
      projectId: "project-1",
      actorId: managerAccountId!,
      requestedAt: READ_REQUESTED_AT,
      authorization: await todoAuthorizationFor(queryId),
      source: "commands",
      asOf: "2030-01-01T01:00:00.000Z",
      pageSize: overrides.pageSize ?? 25,
      ...(overrides.after === undefined ? {} : { after: overrides.after }),
    });

    /**
     * 造一条等待确认的任务：真实 C06 启动载荷 + 一次等待态写入，提案正文落在工件里。
     * 只有这样才有 current_proposal_ref／artifact_ref 与真实 envelope.actorId 可供过滤。
     */
    const seed = async (input: {
      readonly id: string;
      readonly actorId: string;
      readonly submittedAt: string;
      readonly proposedAt: string;
      readonly status?: "waiting-user-confirmation" | "running";
      readonly proposal?: boolean;
      readonly decided?: boolean;
    }) => {
      const frozenAuthorization =
        input.actorId === managerAccountId
          ? (
              await access!.authorizeBusinessAction({
                actorId: input.actorId,
                projectId: "project-1",
                invocationId: `command-todo-${input.id}`,
                branch: "agent-task.start-task",
                actions: [...requiredActionsForBranchV1("agent-task.start-task")],
                requestedSpatialScopeRefs: [],
                requestedSourceVersionRefs: [],
              })
            ).context
          : { ...authorization, actorId: input.actorId };
      const prepared = prepareAgentTaskStart(
        {
          ...startCommand,
          commandId: `command-todo-${input.id}`,
          idempotencyKey: `idempotency-todo-${input.id}`,
          actorId: input.actorId,
          authorization: frozenAuthorization,
          payload: { ...startCommand.payload, triggerMode: "interactive" },
        },
        cleaningDefinition,
        input.submittedAt,
      );
      await adapter.createTask(prepared);
      const targetRef = await putArtifact(`todo-target-${input.id}`, "content", "agent-candidate");
      const commandArtifactRef = await putArtifact(
        `todo-command-${input.id}`,
        "diagnostic",
        "agent-command",
        { commandKind: "fixture-cleaning.apply", targetRef },
      );
      const proposal = AgentCommandProposalV1Schema.parse({
        schemaVersion: "1",
        commandProposalRef: {
          kind: "command-proposal",
          reference: ref(`proposal-todo-${input.id}`, "1"),
        },
        taskRef: prepared.taskRef,
        projectId: authorization.projectId,
        targetRef,
        expectedTargetVersion: targetRef.reference,
        commandArtifactRef,
        commandIdempotencyKey: `todo-apply-${input.id}`,
        expectedEffect: "cleaning-applied",
        externalEffects: [],
        proposedAt: input.proposedAt,
      });
      const proposalArtifactRef = await putArtifact(
        `todo-proposal-${input.id}`,
        "diagnostic",
        "agent-command-proposal",
        proposal,
      );
      const withProposal = input.proposal !== false;
      await fixture.postgres.adminPool.query(
        `UPDATE business.agent_tasks
            SET status = $1,
                current_proposal_ref = $2::jsonb,
                current_proposal_artifact_ref = $3::jsonb,
                updated_at = $4
          WHERE agent_task_id = $5`,
        [
          input.status ?? "waiting-user-confirmation",
          withProposal ? JSON.stringify(proposal.commandProposalRef) : null,
          withProposal ? JSON.stringify(proposalArtifactRef) : null,
          input.submittedAt,
          prepared.taskRef.reference.entityId,
        ],
      );
      if (input.decided === true) {
        await fixture.postgres.adminPool.query(
          `INSERT INTO business.agent_command_confirmations
             (agent_task_id, proposal_entity_id, proposal_version_id, proposal_ref, decision,
              actor_id, authorization_context_ref, target_version_ref, command_idempotency_key,
              decided_at)
           VALUES ($1, $2, $3, $4::jsonb, 'confirmed', $5, $6::jsonb, $7::jsonb, $8, $9)`,
          [
            prepared.taskRef.reference.entityId,
            proposal.commandProposalRef.reference.entityId,
            proposal.commandProposalRef.reference.versionId,
            JSON.stringify(proposal.commandProposalRef),
            input.actorId,
            JSON.stringify(authorization.authorizationContextRef),
            JSON.stringify(targetRef.reference),
            `todo-confirm-${input.id}`,
            input.submittedAt,
          ],
        );
      }
      return { taskRef: prepared.taskRef, proposalRef: proposal.commandProposalRef };
    };

    const actor = managerAccountId!;
    const first = await seed({
      id: "first",
      actorId: actor,
      submittedAt: "2030-01-01T00:20:00.000Z",
      proposedAt: "2030-01-01T00:19:00.000Z",
    });
    // 同刻的两条：续页键集必须靠提案引用区分，不能靠 agent_task_id。
    const second = await seed({
      id: "second",
      actorId: actor,
      submittedAt: "2030-01-01T00:21:00.000Z",
      proposedAt: "2030-01-01T00:21:00.000Z",
    });
    const third = await seed({
      id: "third",
      actorId: actor,
      submittedAt: "2030-01-01T00:21:00.000Z",
      proposedAt: "2030-01-01T00:20:30.000Z",
    });
    const decided = await seed({
      id: "decided",
      actorId: actor,
      submittedAt: "2030-01-01T00:22:00.000Z",
      proposedAt: "2030-01-01T00:22:00.000Z",
      decided: true,
    });
    const running = await seed({
      id: "running",
      actorId: actor,
      submittedAt: "2030-01-01T00:23:00.000Z",
      proposedAt: "2030-01-01T00:23:00.000Z",
      status: "running",
    });
    const foreign = await seed({
      id: "foreign",
      actorId: "account-other",
      submittedAt: "2030-01-01T00:24:00.000Z",
      proposedAt: "2030-01-01T00:24:00.000Z",
    });
    const proposalless = await seed({
      id: "proposalless",
      actorId: actor,
      submittedAt: "2030-01-01T00:25:00.000Z",
      proposedAt: "2030-01-01T00:25:00.000Z",
      proposal: false,
    });

    const pageOne = await readerAdapter.readTodoCommands(
      await todoRequest("todo-commands-page-one", { pageSize: 2 }),
    );
    expect(pageOne.kind, JSON.stringify(pageOne)).toBe("ready");
    if (pageOne.kind !== "ready") return;
    expect(pageOne.items).toHaveLength(2);
    const [head, secondItem] = pageOne.items;
    expect(head?.source).toBe("commands");
    expect(secondItem?.source).toBe("commands");
    if (head === undefined || head.source !== "commands") return;
    if (secondItem === undefined || secondItem.source !== "commands") return;
    // 命中项只保留本工程内、当前操作者发起、仍待确认且尚无决定的那三条。
    expect(head.commandProposalRef).toEqual(first.proposalRef);
    expect(head.subjectRef).toEqual(first.proposalRef);
    expect(head.agentTaskRef).toEqual(first.taskRef);
    expect(head.status).toBe("waiting");
    expect(head.summary).toContain("待确认命令");
    expect(head.agentAssociation).toBeUndefined();
    // 当前经理可独立取得确认资格，读上下文仍只有读能力。
    expect(head.actions).toEqual([
      { branch: "agent-task.confirm-command", availability: "allowed" },
    ]);
    expect(secondItem.commandProposalRef).toEqual(second.proposalRef);
    // 提案时间与排序时刻是两个事实：proposedAt 来自持久提案工件。
    expect(head.proposedAt).toBe("2030-01-01T00:19:00.000Z");
    expect(head.submittedAt).not.toBe(head.proposedAt);
    const persistedSubmittedAt = await fixture.postgres.adminPool.query<{
      submitted_at: string;
    }>(
      `SELECT to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS submitted_at
         FROM business.agent_tasks
        WHERE agent_task_id = $1`,
      [first.taskRef.reference.entityId],
    );
    expect(head.submittedAt).toBe(persistedSubmittedAt.rows[0]?.submitted_at);
    expect(pageOne.nextAfter).toMatchObject({ subjectRef: second.proposalRef });
    expect(pageOne.nextAfter?.submittedAt).toMatch(/^2030-01-01T00:21:00\.000000Z$/u);
    const nextAfter = pageOne.nextAfter;
    if (nextAfter === undefined) return;

    const pageTwo = await readerAdapter.readTodoCommands(
      await todoRequest("todo-commands-page-two", {
        pageSize: 2,
        after: nextAfter,
      }),
    );
    expect(pageTwo.kind, JSON.stringify(pageTwo)).toBe("ready");
    if (pageTwo.kind !== "ready") return;
    // 同刻的第二条仍在内，既无重复也无缺口。
    expect(pageTwo.items).toHaveLength(1);
    const [thirdItem] = pageTwo.items;
    expect(thirdItem?.source).toBe("commands");
    if (thirdItem === undefined || thirdItem.source !== "commands") return;
    expect(thirdItem.commandProposalRef).toEqual(third.proposalRef);
    expect(pageTwo.nextAfter).toBeUndefined();
    expect(
      [...pageOne.items, ...pageTwo.items].map((item) =>
        item.source === "commands" ? item.commandProposalRef : undefined,
      ),
    ).toEqual([first.proposalRef, second.proposalRef, third.proposalRef]);

    // 已决定、非等待状态、他人发起与无提案的任务都不在本次待办里。
    const excluded = [decided, running, foreign, proposalless].map((seed) => seed.proposalRef);
    const excludedTasks = [decided, running, foreign, proposalless].map(
      (seed) => seed.taskRef.reference.entityId,
    );
    const everything = await readerAdapter.readTodoCommands(await todoRequest("todo-commands-all"));
    expect(everything.kind).toBe("ready");
    if (everything.kind !== "ready") return;
    const visibleProposals = everything.items.map((item) =>
      item.source === "commands" ? item.commandProposalRef : undefined,
    );
    const visibleTasks = everything.items.map((item) =>
      item.source === "commands" ? item.agentTaskRef.reference.entityId : undefined,
    );
    for (const proposal of excluded) expect(visibleProposals).not.toContainEqual(proposal);
    for (const taskRef of excludedTasks) expect(visibleTasks).not.toContain(taskRef);

    // 来源守卫与读权：错来源或缺读能力都按拒权收口，不落到存储层。
    const wrongSource = await readerAdapter.readTodoCommands({
      ...(await todoRequest("todo-commands-wrong-source")),
      source: "warnings",
    });
    expect(wrongSource).toMatchObject({
      kind: "failed",
      error: { code: "AUTHORIZATION_DENIED" },
    });
    const capabilityless = await todoRequest("todo-commands-no-capability");
    const missingCapability = await readerAdapter.readTodoCommands({
      ...capabilityless,
      authorization: { ...capabilityless.authorization, grantedActions: [] },
    });
    expect(missingCapability).toMatchObject({
      kind: "failed",
      error: { code: "AUTHORIZATION_DENIED" },
    });

    // 确认资格来自当前 C06 决定，不往读上下文伪造第二项能力。
    const confirmable = await todoRequest("todo-commands-confirm-capability", {
      pageSize: 1,
    });
    const allowed = await readerAdapter.readTodoCommands(confirmable);
    expect(allowed.kind, JSON.stringify(allowed)).toBe("ready");
    if (allowed.kind !== "ready") return;
    expect(allowed.items[0]?.actions).toEqual([
      { branch: "agent-task.confirm-command", availability: "allowed" },
    ]);
  });

  /**
   * IP-05/IP-16 C08 检查点引用证明（D-21）：等待中与已终态任务都按原 invocationId、
   * 当前授权与精确 parentRunRef 证明；错版本、元数据、工程、主体、父运行、撤权、脱敏与
   * 冻结空间/来源许可收窄一律不证明。复验先于任务查询，证明只读一次任务行，
   * 全程零回执、审计、事件与工件事实写入。
   */
  it("proves the exact agent task checkpoint reference without bodies or writes", async () => {
    type CheckpointInput = Parameters<PostgresAgentTaskAdapter["verifyCheckpointReference"]>[0];
    const checkpointAuthorizationFor = async (invocationId: string) => {
      const decision = await access!.authorize({
        invocation: { kind: "human-session", sessionToken: managerSessionToken! },
        invocationId,
        projectId: "project-1",
        branch: "agent-task.read",
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
      });
      return decision.context;
    };
    // 本块新建的任务以受权主体启动，令“原主体”约束与真实 C06 上下文一致；
    // 既有 actor-1 终态任务改用受控复验上下文证明，不改写任务历史。
    const checkpointStartCommand = {
      ...startCommand,
      actorId: managerAccountId!,
      authorization: { ...authorization, actorId: managerAccountId! },
    };
    // 冻结空间与来源许可非空的任务：证明必须随本次授权范围收窄而失效。
    const scopedAuthorization = {
      ...checkpointStartCommand.authorization,
      spatialScopeRefs: [{ kind: "spatial-scope" as const, reference: ref("scope-1") }],
      sourceAccessGrantRefs: [{ kind: "source-access-grant" as const, reference: ref("grant-1") }],
    };
    const scopedStart = await adapter.startTask({
      ...checkpointStartCommand,
      commandId: "command-checkpoint-scoped",
      idempotencyKey: "idempotency-checkpoint-scoped",
      authorization: scopedAuthorization,
    });
    expect(scopedStart.kind).toBe("succeeded");
    if (scopedStart.kind !== "succeeded") return;
    const scopedRef = scopedStart.result.agentTaskRef;
    const pendingStart = await adapter.startTask({
      ...checkpointStartCommand,
      commandId: "command-checkpoint-pending",
      idempotencyKey: "idempotency-checkpoint-pending",
    });
    expect(pendingStart.kind).toBe("succeeded");
    if (pendingStart.kind !== "succeeded") return;
    const pendingRef = pendingStart.result.agentTaskRef;
    expect((await adapter.getTask(pendingRef))?.state.status).toBe("pending");
    expect(completedTaskRef).toBeDefined();

    const before = await readSideEffectCounters();
    const artifactFacts = async () =>
      (
        await fixture.postgres.adminPool.query<{ manifests: string; accesses: string }>(
          `SELECT (SELECT count(*) FROM business.artifact_manifests)::text AS manifests,
                  (SELECT count(*) FROM business.artifact_access_records)::text AS accesses`,
        )
      ).rows[0];
    const artifactsBefore = await artifactFacts();
    const checkpointRequest = async (
      invocationId: string,
      overrides: Partial<CheckpointInput> = {},
    ): Promise<CheckpointInput> => ({
      projectId: "project-1",
      actorId: managerAccountId!,
      invocationId,
      requestedAt: READ_REQUESTED_AT,
      taskRef: pendingRef,
      parentRunRef: startCommand.payload.parentRunRef,
      ...overrides,
      authorization: overrides.authorization ?? (await checkpointAuthorizationFor(invocationId)),
    });

    const controlledVerify =
      (context: AuthorizationContextV2, redacted = false): LocalIdentityAccessV1["verify"] =>
      async () =>
        ({ context, redacted }) as Awaited<ReturnType<LocalIdentityAccessV1["verify"]>>;
    const controlledReader = (verify: LocalIdentityAccessV1["verify"], db = fixture.runtime.db) =>
      new PostgresAgentTaskAdapter({
        db,
        registry: definition,
        transactionUnit: fixture.transactionUnit,
        artifactStore: fixture.store,
        referenceGuard: fixture.registry,
        authorization: { verify } as unknown as LocalIdentityAccessV1,
      });

    // 等待中任务可按原 invocationId 与精确父运行证明，不要求完成，也不返回任务正文。
    expect(
      await readerAdapter.verifyCheckpointReference(await checkpointRequest("checkpoint-pending")),
    ).toBe(true);
    // 既有终态任务按其原主体 actor-1 证明：完成状态同样可证。
    const actorOneContext: AuthorizationContextV2 = {
      ...(await checkpointAuthorizationFor("checkpoint-completed")),
      actorId: "actor-1",
    };
    expect(
      await controlledReader(controlledVerify(actorOneContext)).verifyCheckpointReference(
        await checkpointRequest("checkpoint-completed", {
          actorId: "actor-1",
          taskRef: completedTaskRef!,
          authorization: actorOneContext,
        }),
      ),
    ).toBe(true);

    const denials: ReadonlyArray<readonly [string, Partial<CheckpointInput>]> = [
      [
        "错任务版本",
        { taskRef: { ...pendingRef, reference: { ...pendingRef.reference, versionId: "2" } } },
      ],
      ["错任务元数据", { taskRef: { ...pendingRef, promptTemplateRef: ref("other-prompt") } }],
      [
        "错父运行精确版本",
        { parentRunRef: { kind: "workflow-run", reference: ref("run-1", "2") } },
      ],
      ["错工程", { projectId: "project-2" }],
      // 终态任务的原主体是 actor-1：真实 manager 上下文证明不了它，主体约束不得降级。
      ["错主体", { taskRef: completedTaskRef! }],
    ];
    for (const [index, [name, overrides]] of denials.entries()) {
      expect(
        await readerAdapter.verifyCheckpointReference(
          await checkpointRequest(`checkpoint-deny-${index}`, overrides),
        ),
        name,
      ).toBe(false);
    }

    // 受控 C06 复验：脱敏与撤权收口在证明之前或证明阶段，冻结范围收窄无法再证明同一引用。
    const scopedContext: AuthorizationContextV2 = {
      ...(await checkpointAuthorizationFor("checkpoint-scoped")),
      spatialScopeRefs: scopedAuthorization.spatialScopeRefs,
      sourceAccessGrantRefs: scopedAuthorization.sourceAccessGrantRefs,
    };
    const scopedCalls = { count: 0 };
    const scopedReader = controlledReader(
      controlledVerify(scopedContext),
      countingStorage(scopedCalls),
    );
    expect(
      await scopedReader.verifyCheckpointReference(
        await checkpointRequest("checkpoint-scoped-ok", {
          taskRef: scopedRef,
          authorization: scopedContext,
        }),
      ),
    ).toBe(true);
    // 成功证明只发生一次任务行读取：没有正文、动作、候选或工件读取。
    expect(scopedCalls.count).toBe(1);

    const narrowings: ReadonlyArray<readonly [string, AuthorizationContextV2]> = [
      ["脱敏复验", scopedContext],
      ["空间范围收窄", { ...scopedContext, spatialScopeRefs: [] }],
      ["来源许可收窄", { ...scopedContext, sourceAccessGrantRefs: [] }],
    ];
    for (const [index, [name, context]] of narrowings.entries()) {
      expect(
        await controlledReader(
          controlledVerify(context, name === "脱敏复验"),
        ).verifyCheckpointReference(
          await checkpointRequest(`checkpoint-scope-${index}`, {
            taskRef: scopedRef,
            authorization: context,
          }),
        ),
        name,
      ).toBe(false);
    }

    // 撤权：复验拒绝既不证明通过，也不回到 C08 存储查询任务行。
    const revokedCalls = { count: 0 };
    const revoke = vi.fn(async () => {
      throw new AccessServiceError({
        code: "AUTHORIZATION_DENIED",
        stage: "verify",
        occurredAt: READ_CLOCK,
        diagnosticRef: {
          kind: "diagnostic-artifact",
          reference: ref("checkpoint-access-revoked"),
        },
        contextRefs: [],
        retryable: false,
        requiredActions: ["read-project-business-facts"],
        authorizationPolicyRef: { entityId: "access-policy", versionId: "v1" },
      });
    });
    const revoked = await controlledReader(
      revoke as unknown as LocalIdentityAccessV1["verify"],
      countingStorage(revokedCalls),
    )
      .verifyCheckpointReference(
        await checkpointRequest("checkpoint-revoked", {
          taskRef: scopedRef,
          authorization: scopedContext,
        }),
      )
      .then(
        () => true,
        () => false,
      );
    expect(revoked).toBe(false);
    expect(revoke).toHaveBeenCalledTimes(1);
    expect(revokedCalls.count).toBe(0);

    expect(await readSideEffectCounters()).toEqual(before);
    expect(await artifactFacts()).toEqual(artifactsBefore);
  });

  /**
   * D-48 任务执行授权依据：只认真实任务行与当前有效 Worker 租约，读面自身不写任何台账；
   * 原预算按已用量超额关闭（顶到上限仍可继续持久化），墙钟按余量耗尽关闭。
   */
  it("reads execution authority only for a real task, live lease and unspent budget", async () => {
    const claim = await adapter.claim({
      workerId: "worker-authority",
      leaseDurationMs: 30_000,
      now: "2030-01-01T00:40:00.000Z",
    });
    expect(claim?.task.state.status).toBe("running");
    if (claim === undefined) throw new Error("execution authority fixture did not claim a task");
    const taskRef = claim.task.envelope.agentTaskRef;
    const request = { taskRef, workerId: claim.workerId, leaseToken: claim.leaseToken };

    const before = await readSideEffectCounters();
    expect(await adapter.readExecutionAuthority(request)).toEqual(await adapter.getTask(taskRef));
    expect(await readSideEffectCounters()).toEqual(before);

    const denials: ReadonlyArray<{
      readonly name: string;
      readonly input: AgentTaskExecutionAuthorityRequestV1;
      readonly details: { readonly code: string; readonly category: string };
    }> = [
      {
        name: "伪造租约",
        input: { ...request, leaseToken: "forged-lease" },
        details: { code: "AGENT_STALE_VERSION", category: "concurrency" },
      },
      {
        name: "他人 Worker",
        input: { ...request, workerId: "worker-someone-else" },
        details: { code: "AGENT_STALE_VERSION", category: "concurrency" },
      },
      {
        name: "漂移的精确任务引用",
        input: { ...request, taskRef: { ...taskRef, promptTemplateRef: ref("other-prompt") } },
        details: { code: "AGENT_AUTHORIZATION_DENIED", category: "authorization" },
      },
      {
        name: "未知任务",
        input: {
          ...request,
          taskRef: {
            ...taskRef,
            reference: { entityId: "agent-task:project-1:missing", versionId: "1" },
          },
        },
        details: { code: "AGENT_TASK_NOT_FOUND", category: "not-found" },
      },
    ];
    for (const denial of denials)
      await expect(adapter.readExecutionAuthority(denial.input), denial.name).rejects.toMatchObject(
        { details: denial.details },
      );

    const patchLedger = (patch: Record<string, unknown>) =>
      fixture.postgres.adminPool.query(
        "UPDATE business.agent_tasks SET budget_ledger = budget_ledger || $1::jsonb WHERE agent_task_id = $2",
        [JSON.stringify(patch), taskRef.reference.entityId],
      );
    const { maxObjects, maxWallClockMs } = claim.task.budgetPolicy;
    await patchLedger({ used: { ...emptyAgentBudgetUsage(), objects: maxObjects } });
    expect((await adapter.readExecutionAuthority(request)).budgetLedger.used.objects).toBe(
      maxObjects,
    );
    await patchLedger({ activeWallClockMs: maxWallClockMs });
    await expect(adapter.readExecutionAuthority(request)).rejects.toMatchObject({
      details: { code: "AGENT_WALL_CLOCK_EXCEEDED", category: "budget" },
    });
    await patchLedger({
      activeWallClockMs: 0,
      used: { ...emptyAgentBudgetUsage(), objects: maxObjects + 1 },
    });
    await expect(adapter.readExecutionAuthority(request)).rejects.toMatchObject({
      details: { code: "AGENT_BUDGET_EXHAUSTED", category: "budget" },
    });

    const cancelled = await adapter.cancelTask({
      kind: "cancel-task",
      commandId: "command-authority-cancel",
      idempotencyKey: "idempotency-authority-cancel",
      projectId: claim.task.envelope.projectId,
      actorId: authorization.actorId,
      issuedAt: "2030-01-01T00:40:01.000Z",
      authorization: { ...cancelAuthorization, projectId: claim.task.envelope.projectId },
      payload: { agentTaskRef: taskRef, reasonCode: "user-request" },
    });
    expect(cancelled.kind).toBe("succeeded");
    await expect(adapter.readExecutionAuthority(request)).rejects.toMatchObject({
      details: { code: "AGENT_CANCELLED", category: "cancelled" },
    });
  });
});

/** C08 V2：turn/loop 归属、打回反馈、重试关联与余额耗尽都落在同一执行台账。 */
describe("postgres agent runtime adapter V2 execution", () => {
  let fixture: ArtifactTestFixture;
  let adapter: PostgresAgentTaskAdapter;

  const v2Policy = {
    schemaVersion: "2" as const,
    policyRef: ref("cleaning-budget-v2"),
    modelDeploymentRef: policy.modelDeploymentRef,
    promptTemplateRef: policy.promptTemplateRef,
    toolPolicyRef: policy.toolPolicyRef,
    harnessPolicyRef: ref("agent-harness-policy"),
    maxTurns: 2,
    maxWeightedTokens: 1_000,
    outputTokenWeight: 4,
    maxCandidates: 1,
    maxObjects: 5,
    maxTransientRetries: 2,
    maxConcurrentActions: 1,
    maxWallClockMs: 60_000,
  };
  // 合成 rule-fact-extraction 定义只替换任务类型；预算、工具与 schema 引用保持同源。
  const ruleFactDefinition: AgentTaskDefinitionV1 = {
    ...cleaningDefinition,
    metadata: {
      ...cleaningDefinition.metadata,
      definitionRef: ref("rule-fact-extraction-definition"),
      taskType: "rule-fact-extraction",
    },
  };
  const registry = new AgentTaskDefinitionRegistry([
    { ...cleaningDefinition, budgetPolicy: v2Policy },
    { ...ruleFactDefinition, budgetPolicy: v2Policy },
  ]);

  beforeAll(async () => {
    fixture = await startArtifactFixture();
    adapter = new PostgresAgentTaskAdapter({
      db: fixture.runtime.db,
      registry,
      transactionUnit: fixture.transactionUnit,
      artifactStore: fixture.store,
      referenceGuard: fixture.registry,
    });
  }, 180_000);

  afterAll(async () => {
    await fixture?.close();
  });

  const recordGrants = [{ kind: "source-access-grant" as const, reference: ref("record-source") }];
  const putArtifact = async (
    artifactId: string,
    purposeCode: string,
    artifactKind = "diagnostic",
    evidenceReferences: unknown[] = [],
    sourceAccessGrantRefs: typeof recordGrants = [],
  ) => {
    const command = ArtifactPutCommandV1Schema.parse({
      schemaVersion: "1",
      commandId: `put-${artifactId}`,
      idempotencyKey: `put-${artifactId}`,
      projectId: authorization.projectId,
      actorId: authorization.actorId,
      issuedAt: ARTIFACT_TEST_TIMESTAMP,
      authorization: { ...authorization, sourceAccessGrantRefs },
      requiredAction: "manage-assistant-task",
      artifactId,
      artifactKind,
      purposeCode,
      mediaType: "application/json",
      parentArtifactRefs: [],
      evidenceReferences,
      additionalSpatialScopeRefs: [],
      additionalSourceAccessGrantRefs: sourceAccessGrantRefs,
    });
    const content = new TextEncoder().encode(JSON.stringify({ artifactId, purposeCode }));
    const result = await fixture.store.put(
      command,
      (async function* () {
        yield content;
      })(),
    );
    return result.artifactRef;
  };

  const startTask = async (commandId: string, taskType: AgentTaskTypeV1 = "data-cleaning") => {
    const started = await adapter.startTask({
      ...startCommand,
      commandId,
      idempotencyKey: commandId,
      payload: { ...startCommand.payload, taskType, budgetPolicyRef: v2Policy.policyRef },
    });
    expect(started.kind).toBe("succeeded");
    if (started.kind !== "succeeded") throw new Error(commandId);
    return started.result.agentTaskRef;
  };

  const claimTask = async (workerId: string, now: string) => {
    const claim = await adapter.claim({ workerId, leaseDurationMs: 60_000, now });
    expect(claim).toBeDefined();
    if (claim === undefined) throw new Error(workerId);
    return claim;
  };

  /** 每个用例只读自己的任务：结束租约前的任务必须终态，避免后续claim命中遗留。 */
  const closeTask = async (
    taskRef: AgentTaskRefV1,
    claim: { readonly workerId: string; readonly leaseToken: string },
    now: string,
  ) => {
    await adapter.failTask({
      taskRef,
      workerId: claim.workerId,
      leaseToken: claim.leaseToken,
      error: makeAgentError({
        code: "AGENT_INPUT_INVALID",
        category: "input",
        retryable: false,
        stage: "test.cleanup",
      }),
      now,
    });
  };

  const guardState = { interactions: [] };

  it("keeps legacy and versioned queued tasks on their frozen budgets after publication", async () => {
    const oldTask = await startTask("v2-before-workflow-governance");
    let releaseVersion = "1";
    const governed = new PostgresAgentTaskAdapter({
      db: fixture.runtime.db,
      registry,
      transactionUnit: fixture.transactionUnit,
      artifactStore: fixture.store,
      referenceGuard: fixture.registry,
      resolveWorkflowRelease: async () => ({
        releaseRef: ref("data-cleaning", releaseVersion),
        workflowId: "data-cleaning",
        codeVersion: "1",
        action: "publish",
        configuration: {
          prompts: { system: "合成资料清洗指令" },
          parameters: { maxTurns: 1, maxWeightedTokens: releaseVersion === "1" ? 800 : 600 },
        },
      }),
    });
    const startGoverned = async (commandId: string) => {
      const result = await governed.startTask({
        ...startCommand,
        commandId,
        idempotencyKey: commandId,
        payload: { ...startCommand.payload, budgetPolicyRef: v2Policy.policyRef },
      });
      if (result.kind !== "succeeded") throw new Error(commandId);
      return result.result.agentTaskRef;
    };
    const first = await startGoverned("v2-workflow-before-publication");
    releaseVersion = "2";
    expect(await startGoverned("v2-before-workflow-governance")).toEqual(oldTask);
    expect(await startGoverned("v2-workflow-before-publication")).toEqual(first);
    const second = await startGoverned("v2-workflow-after-publication");
    const expected = new Map([
      [oldTask.reference.entityId, { version: undefined, maxTurns: 2, maxWeightedTokens: 1000 }],
      [first.reference.entityId, { version: "1", maxTurns: 1, maxWeightedTokens: 800 }],
      [second.reference.entityId, { version: "2", maxTurns: 1, maxWeightedTokens: 600 }],
    ]);
    for (let count = 0; count < 3; count++) {
      const now = new Date().toISOString();
      const claim = await governed.claim({
        workerId: "workflow-publication-worker",
        leaseDurationMs: 60_000,
        now,
      });
      if (!claim) throw new Error("Expected a queued workflow task");
      const taskRef = claim.task.envelope.agentTaskRef;
      const frozen = expected.get(taskRef.reference.entityId);
      expect(claim.task.envelope.workflowReleaseRef?.versionId).toBe(frozen?.version);
      expect(claim.task.budgetPolicy).toMatchObject({
        maxTurns: frozen?.maxTurns,
        maxWeightedTokens: frozen?.maxWeightedTokens,
      });
      expect(expected.delete(taskRef.reference.entityId)).toBe(true);
      await closeTask(taskRef, claim, now);
    }
  });

  /**
   * 领域复核等待：旧 C07 复核任务与新 input-required 补充等待共用同一条租约事务，
   * 审计写失败时等待状态、租约释放、部分结果与用量必须一起回滚。
   */
  const domainReviewCases = [
    [
      "旧C07复核任务",
      {
        taskType: "data-cleaning",
        commandId: "v2-domain-review-c07",
        workerId: "worker-domain-review-c07",
        branch: "c07",
        expectation: "waited",
      },
    ],
    [
      "新补充输入等待",
      {
        taskType: "rule-fact-extraction",
        commandId: "v2-domain-review-input",
        workerId: "worker-domain-review-input",
        branch: "input-required",
        expectation: "waited",
      },
    ],
    [
      "非规则事实任务的部分结果等待",
      {
        taskType: "data-cleaning",
        commandId: "v2-domain-review-wrong-type",
        workerId: "worker-domain-review-wrong-type",
        branch: "input-required",
        expectation: "rejected",
      },
    ],
    [
      "用户文字补充恢复",
      {
        taskType: "rule-fact-extraction",
        commandId: "v2-domain-review-text",
        workerId: "worker-domain-review-text",
        branch: "input-required",
        expectation: "waited",
        typed: true,
      },
    ],
    ...(["answer-question", "attach-record", "not-clear"] as const).map(
      (answer) =>
        [
          answer,
          {
            taskType: "rule-fact-extraction",
            commandId: `v2-domain-${answer}`,
            workerId: `worker-${answer}`,
            branch: "input-required",
            expectation: "waited",
            typed: true,
            answer,
          },
        ] as const,
    ),
  ] as const;

  const attemptStatuses = (taskRef: AgentTaskRefV1) =>
    fixture.runtime.db
      .selectFrom("business.agent_task_attempts")
      .select("status")
      .where("agent_task_id", "=", taskRef.reference.entityId)
      .execute();

  it.each(domainReviewCases)(
    "领域复核等待（%s）持久化精确候选，错误绑定不释放租约且原用量不变",
    async (_name, testCase) => {
      const taskRef = await startTask(testCase.commandId, testCase.taskType);
      const claim = await claimTask(testCase.workerId, "2030-01-01T10:00:01.000Z");
      expect(claim.task.envelope.agentTaskRef).toEqual(taskRef);
      const base = { taskRef, workerId: claim.workerId, leaseToken: claim.leaseToken };
      const started = await adapter.saveExecution({
        ...base,
        execution: {
          turnNumber: 1,
          loopNumber: 1,
          phase: "turn-finished",
          lastTranscriptSequence: 0,
          guardState,
        },
        entries: [],
        expectedSequence: 0,
        now: "2030-01-01T10:00:02.000Z",
      });
      const candidateArtifactRef = await putArtifact(
        testCase.commandId + "-candidate",
        "agent-candidate",
        "content",
      );
      const incrementArtifactRef = await putArtifact(
        testCase.commandId + "-increment",
        "agent-increment",
      );
      const validationArtifactRef = await putArtifact(
        testCase.commandId + "-validation",
        "agent-validation",
      );
      const partialResultRef =
        testCase.branch === "input-required"
          ? {
              kind: "content-artifact" as const,
              reference: (
                await putArtifact(
                  testCase.commandId + "-partial",
                  "knowledge-modeling.rule-runtime-facts",
                  "content",
                )
              ).reference,
            }
          : undefined;
      await adapter.recordCandidate({
        ...base,
        candidate: {
          schemaVersion: "1",
          taskRef,
          candidateVersion: 1,
          parentCandidateVersion: 0,
          candidateArtifactRef,
          incrementArtifactRef,
          validation: {
            schemaVersion: "1",
            disposition: "accepted",
            items: [],
            validationArtifactRef,
            validatedAt: ARTIFACT_TEST_TIMESTAMP,
          },
          disposition: "accepted",
          createdAt: "2030-01-01T10:00:02.000Z",
        },
      });
      const review =
        partialResultRef === undefined
          ? {
              reviewTaskRef: {
                kind: "review-task" as const,
                reference: ref(testCase.commandId + "-review"),
                reviewType: "rule-facts" as const,
                targetRef: { ...candidateArtifactRef, kind: "content-artifact" as const },
                waitingRunRef: claim.task.envelope.parentRunRef,
              },
              candidateArtifactRef,
              candidateVersion: 1,
              validationArtifactRef,
              frozenInputRef: claim.task.envelope.frozenInputRef,
            }
          : {
              kind: "input-required" as const,
              candidateArtifactRef,
              candidateVersion: 1,
              validationArtifactRef,
              frozenInputRef: claim.task.envelope.frozenInputRef,
              partialResultRef,
            };
      if (testCase.expectation === "rejected") {
        // 部分结果等待只允许 rule-fact-extraction 任务；其它绑定都成立时仍必须被拒。
        await expect(
          adapter.markDomainReviewWaiting({
            ...base,
            review,
            now: "2030-01-01T10:00:03.000Z",
          }),
        ).rejects.toThrow();
        const rejected = await adapter.getTask(taskRef);
        expect(rejected?.state.status).toBe("running");
        expect(rejected?.execution?.domainReview).toBeUndefined();
        expect(rejected?.execution?.partialResultRef).toBeUndefined();
        expect(rejected?.budgetLedger).toEqual(started.budgetLedger);
        expect(await attemptStatuses(taskRef)).toEqual([{ status: "active" }]);
        await closeTask(taskRef, claim, "2030-01-01T10:00:04.000Z");
        return;
      }
      await expect(
        adapter.markDomainReviewWaiting({
          ...base,
          review: { ...review, candidateVersion: 2 },
          now: "2030-01-01T10:00:03.000Z",
        }),
      ).rejects.toThrow();
      const beforeWait = await adapter.getTask(taskRef);
      expect(beforeWait?.state.status).toBe("running");
      expect(beforeWait?.execution?.domainReview).toBeUndefined();
      expect(beforeWait?.execution?.partialResultRef).toBeUndefined();
      expect(await attemptStatuses(taskRef)).toEqual([{ status: "active" }]);
      await fixture.postgres.adminPool.query(
        "ALTER TABLE audit.entries ADD CONSTRAINT test_domain_review_audit_failure CHECK (action <> 'agent-task.domain-review-wait') NOT VALID",
      );
      try {
        await expect(
          adapter.markDomainReviewWaiting({ ...base, review, now: "2030-01-01T10:00:04.000Z" }),
        ).rejects.toThrow();
        const rolledBack = await adapter.getTask(taskRef);
        expect(rolledBack?.state.status).toBe("running");
        expect(rolledBack?.execution?.domainReview).toBeUndefined();
        expect(rolledBack?.execution?.partialResultRef).toBeUndefined();
        expect(rolledBack?.budgetLedger).toEqual(started.budgetLedger);
        // 租约释放与等待写入同事务，审计失败后 attempt 必须仍可续办。
        expect(await attemptStatuses(taskRef)).toEqual([{ status: "active" }]);
      } finally {
        await fixture.postgres.adminPool.query(
          "ALTER TABLE audit.entries DROP CONSTRAINT test_domain_review_audit_failure",
        );
      }
      const waited = await adapter.markDomainReviewWaiting({
        ...base,
        review,
        now: "2030-01-01T10:00:04.000Z",
      });
      expect(waited.state.status).toBe("waiting-user-confirmation");
      expect(waited.execution?.domainReview).toEqual(review);
      expect(waited.execution?.partialResultRef).toEqual(partialResultRef);
      expect(waited.state.currentProposalRef).toBeUndefined();
      expect(waited.budgetLedger).toEqual(started.budgetLedger);
      expect(await attemptStatuses(taskRef)).toEqual([{ status: "released" }]);
      const replay = await adapter.markDomainReviewWaiting({
        ...base,
        review,
        now: "2030-01-01T10:00:04.000Z",
      });
      expect(replay).toEqual(waited);
      if (testCase.branch === "input-required") {
        // 恢复凭据在同一命令事务登记：审计失败时不入待处理，也不留凭据。
        let resumeEvidenceRef = {
          kind: "diagnostic-artifact" as const,
          reference: (
            await putArtifact(testCase.commandId + "-resume-evidence", "agent-resume-evidence")
          ).reference,
        };
        const resumeCommand = {
          kind: "resume-task" as const,
          commandId: testCase.commandId + "-resume",
          idempotencyKey: testCase.commandId + "-resume",
          projectId: authorization.projectId,
          actorId: authorization.actorId,
          issuedAt: "2030-01-01T10:00:05.000Z",
          authorization: { ...authorization, grantedActions: ["manage-assistant-task"] as const },
          payload: {
            agentTaskRef: taskRef,
            resumeReason: "user-confirmed" as const,
            ...("typed" in testCase
              ? {
                  ruleFactInput: {
                    expectedTaskVersion: waited.state.taskVersion,
                    partialResultRef: partialResultRef!,
                    text: "复核原文中的沉降值，仍使用冻结来源",
                  },
                }
              : { resumeEvidenceRef }),
          },
        };
        if ("answer" in testCase) {
          const anchor = {
            agentTaskRef: taskRef,
            expectedTaskVersion: waited.state.taskVersion,
            partialResultRef: partialResultRef!,
          };
          const evidenceReferences = [
            {
              locator: { sourceSegmentId: "synthetic-segment" },
              sourceVersion: ref("synthetic-document"),
            },
          ];
          const payload =
            testCase.answer === "attach-record"
              ? {
                  ...anchor,
                  kind: testCase.answer,
                  recordArtifactRef: await putArtifact(
                    testCase.commandId + "-record",
                    "site-record",
                    "content",
                    evidenceReferences,
                    recordGrants,
                  ),
                  evidenceReferences,
                }
              : testCase.answer === "answer-question"
                ? { ...anchor, kind: testCase.answer, answer: "位于端头井北侧" }
                : { ...anchor, kind: testCase.answer };
          const cmd = {
            ...resumeCommand,
            kind: "supplement" as const,
            authorization: {
              ...authorization,
              grantedActions: ["supplement-site-facts-and-corrections" as const],
            },
            payload,
          };
          let revoked = true;
          const recordAdapter = new PostgresAgentTaskAdapter({
            db: fixture.runtime.db,
            registry,
            transactionUnit: fixture.transactionUnit,
            artifactStore: fixture.store,
            referenceGuard: fixture.registry,
            authorization: {
              verify: async () => ({ context: cmd.authorization }),
              authorizeBusinessAction: async ({
                requestedSourceAccessGrantRefs,
              }: {
                requestedSourceAccessGrantRefs: typeof recordGrants;
              }) => ({
                redacted: revoked,
                context: {
                  ...cmd.authorization,
                  sourceAccessGrantRefs: requestedSourceAccessGrantRefs,
                },
              }),
            } as unknown as PostgresLocalIdentityAccess,
          });
          const port = createIdentificationSupplementPortV1(
            testCase.answer === "attach-record" ? recordAdapter : adapter,
            {
              correctCandidate: async () => {
                throw new Error("unexpected candidate correction");
              },
            },
          );
          expect(
            (await port.supplement({ ...cmd, authorization: resumeCommand.authorization })).kind,
          ).toBe("failed");
          expect(
            (
              await port.supplement({
                ...cmd,
                commandId: cmd.commandId + "-stale",
                idempotencyKey: cmd.idempotencyKey + "-stale",
                payload: { ...payload, expectedTaskVersion: waited.state.taskVersion - 1 },
              })
            ).kind,
          ).toBe("failed");
          expect((await adapter.getTask(taskRef))?.state).toEqual(waited.state);
          if (payload.kind === "answer-question") {
            const unit = {
              businessSpatialScopeRef: { kind: "spatial-scope", reference: ref("site") },
              engineeringProcessRef: { kind: "engineering-process", reference: ref("process") },
            } as const;
            const parent = waited.envelope.parentRunRef!;
            await registerUnitPlacement(fixture.runtime.db, {
              unit,
              projectId: cmd.projectId,
              commandId: cmd.commandId,
              fact: { factKind: parent.kind, ...parent.reference },
            });
            const note = {
              ...cmd,
              unit,
              commandId: cmd.commandId + "-note",
              idempotencyKey: cmd.idempotencyKey + "-note",
              payload: { ...anchor, kind: "record-site-note" as const, text: "端头井北侧" },
            };
            expect(
              (
                await port.supplement({
                  ...note,
                  commandId: note.commandId + "-stale",
                  idempotencyKey: note.idempotencyKey + "-stale",
                  payload: { ...note.payload, expectedTaskVersion: anchor.expectedTaskVersion - 1 },
                })
              ).kind,
            ).toBe("failed");
            expect(
              (
                await port.supplement({
                  ...note,
                  commandId: note.commandId + "-outside",
                  idempotencyKey: note.idempotencyKey + "-outside",
                  unit: {
                    ...unit,
                    engineeringProcessRef: { kind: "engineering-process", reference: ref("other") },
                  },
                })
              ).kind,
            ).toBe("failed");
            const recorded = await port.supplement(note);
            expect(recorded, JSON.stringify(recorded)).toMatchObject({
              kind: "succeeded",
              result: { kind: "site-note-recorded" },
            });
            expect((await port.supplement(note)).kind).toBe("succeeded");
            expect(await adapter.getTask(taskRef)).toMatchObject({
              state: waited.state,
              execution: { domainReview: { siteNote: note.payload.text } },
            });
          }
          if (payload.kind === "attach-record") {
            expect((await port.supplement(cmd)).kind).toBe("failed");
            expect((await adapter.getTask(taskRef))?.state).toEqual(waited.state);
            revoked = false;
            for (const [index, invalid] of [
              {
                ...payload,
                recordArtifactRef: {
                  kind: "content-artifact",
                  reference: ref("other-project-record"),
                },
              },
              {
                ...payload,
                evidenceReferences: [
                  { locator: { sourceSegmentId: "outside" }, sourceVersion: ref("other-source") },
                ],
              },
            ].entries()) {
              const key = cmd.commandId + "-denied-" + index;
              expect(
                await port.supplement({
                  ...cmd,
                  commandId: key,
                  idempotencyKey: key,
                  payload: invalid,
                }),
              ).toMatchObject({ kind: "failed" });
              expect((await adapter.getTask(taskRef))?.state).toEqual(waited.state);
            }
          }
          const resumed = await port.supplement(cmd);
          expect(resumed, JSON.stringify(resumed)).toMatchObject({
            kind: "succeeded",
            result: { agentTaskRef: taskRef },
          });
          expect(await port.supplement(cmd)).toEqual(resumed);
          const after = await adapter.getTask(taskRef);
          expect(after?.state.status).toBe("pending");
          expect(after?.budgetLedger).toEqual(waited.budgetLedger);
          expect(after?.execution?.domainReview).toHaveProperty("resumeEvidenceRef");
          await adapter.cancelTask({
            ...resumeCommand,
            kind: "cancel-task",
            authorization: cancelAuthorization,
            commandId: cmd.commandId + "-cancel",
            idempotencyKey: cmd.idempotencyKey + "-cancel",
            payload: { agentTaskRef: taskRef, reasonCode: "test-cleanup" },
          });
          return;
        }
        if (!("typed" in testCase)) {
          expect(await adapter.resumeTask(resumeCommand)).toMatchObject({
            kind: "failed",
            error: { code: "BUSINESS_BLOCKED" },
          });
          expect((await adapter.getTask(taskRef))?.state).toEqual(waited.state);
          return;
        }
        if ("typed" in testCase) {
          const stale = await adapter.resumeTask({
            ...resumeCommand,
            commandId: `${resumeCommand.commandId}:stale`,
            idempotencyKey: `${resumeCommand.idempotencyKey}:stale`,
            payload: {
              agentTaskRef: taskRef,
              resumeReason: "user-confirmed",
              ruleFactInput: {
                expectedTaskVersion: waited.state.taskVersion - 1,
                partialResultRef: partialResultRef!,
                text: "陈旧补充",
              },
            },
          });
          expect(stale.kind).toBe("failed");
          expect((await adapter.getTask(taskRef))?.state.status).toBe("waiting-user-confirmation");
        }
        await fixture.postgres.adminPool.query(
          "ALTER TABLE audit.entries ADD CONSTRAINT test_resume_task_audit_failure CHECK (action <> 'agent-task.resume-task') NOT VALID",
        );
        try {
          const failed = await adapter.resumeTask(resumeCommand);
          expect(failed.kind, "resumeTask returned " + JSON.stringify(failed)).toBe("failed");
        } finally {
          await fixture.postgres.adminPool.query(
            "ALTER TABLE audit.entries DROP CONSTRAINT test_resume_task_audit_failure",
          );
        }
        const afterFailure = await adapter.getTask(taskRef);
        expect(afterFailure?.state.status).toBe("waiting-user-confirmation");
        expect(afterFailure?.execution?.domainReview).toEqual({
          kind: "input-required",
          candidateArtifactRef,
          candidateVersion: 1,
          validationArtifactRef,
          frozenInputRef: claim.task.envelope.frozenInputRef,
          partialResultRef,
        });
        expect(afterFailure?.budgetLedger).toEqual(waited.budgetLedger);

        const resumed = await adapter.resumeTask(resumeCommand);
        expect(resumed.kind, "resumeTask returned " + JSON.stringify(resumed)).toBe("succeeded");
        const afterResume = await adapter.getTask(taskRef);
        expect(afterResume?.state.status).toBe("pending");
        if ("typed" in testCase) {
          const wait = afterResume?.execution?.domainReview;
          expect(wait && "kind" in wait && wait.resumeEvidenceRef).toBeTruthy();
          if (wait && "kind" in wait && wait.resumeEvidenceRef)
            resumeEvidenceRef = wait.resumeEvidenceRef;
        }
        expect(afterResume?.execution?.domainReview).toEqual({
          kind: "input-required",
          candidateArtifactRef,
          candidateVersion: 1,
          validationArtifactRef,
          frozenInputRef: claim.task.envelope.frozenInputRef,
          partialResultRef,
          resumeEvidenceRef,
        });
        expect(afterResume?.budgetLedger).toEqual(waited.budgetLedger);

        const resumeReplay = await adapter.resumeTask(resumeCommand);
        expect(
          resumeReplay.kind,
          "resumeTask replay returned " + JSON.stringify(resumeReplay),
        ).toBe("succeeded");
        const afterReplay = await adapter.getTask(taskRef);
        expect(afterReplay?.state.status).toBe("pending");
        expect(afterReplay?.budgetLedger).toEqual(waited.budgetLedger);

        // 恢复后的 pending 任务必须离场，避免后续 claim 用例命中它。
        const cancelled = await adapter.cancelTask({
          kind: "cancel-task" as const,
          commandId: testCase.commandId + "-cancel",
          idempotencyKey: testCase.commandId + "-cancel",
          projectId: authorization.projectId,
          actorId: authorization.actorId,
          issuedAt: "2030-01-01T10:00:06.000Z",
          authorization: cancelAuthorization,
          payload: { agentTaskRef: taskRef, reasonCode: "test-cleanup" },
        });
        expect(cancelled.kind, "cancelTask returned " + JSON.stringify(cancelled)).toBe(
          "succeeded",
        );
      }
    },
  );

  it("行动登记前复验工件资料权限，撤权时回滚预算", async () => {
    const taskRef = await startTask("v2-material-reserve");
    const claim = await claimTask("worker-material-reserve", "2030-01-01T14:00:01.000Z");
    expect(claim.task.envelope.agentTaskRef).toEqual(taskRef);
    const materialAuthorization = {
      ...authorization,
      grantedActions: ["manage-assistant-task", "read-source-content-and-originals"] as const,
    };
    const materialDecision = {
      schemaVersion: "1" as const,
      context: materialAuthorization,
      action: "read-source-content-and-originals" as const,
      ownerScope: { kind: "project" as const, projectId: authorization.projectId },
      materialIds: ["material-reserve-test"],
      artifactRefs: [],
    };
    const intent = await fixture.store.put(
      ArtifactPutCommandV1Schema.parse({
        schemaVersion: "1",
        commandId: "put-v2-material-reserve-intent",
        idempotencyKey: "put-v2-material-reserve-intent",
        projectId: authorization.projectId,
        actorId: authorization.actorId,
        issuedAt: ARTIFACT_TEST_TIMESTAMP,
        authorization: materialAuthorization,
        requiredAction: "manage-assistant-task",
        materialAccessDecisions: [materialDecision],
        artifactId: "v2-material-reserve-intent",
        artifactKind: "diagnostic",
        purposeCode: "agent-action-intent",
        mediaType: "application/json",
        parentArtifactRefs: [],
        evidenceReferences: [],
        additionalSpatialScopeRefs: [],
        additionalSourceAccessGrantRefs: [],
      }),
      (async function* () {
        yield new TextEncoder().encode("{}");
      })(),
    );
    expect(intent.manifest.access.materialAccessRequirements).toEqual([
      {
        ownerScope: materialDecision.ownerScope,
        materialIds: materialDecision.materialIds,
        artifactRefs: [intent.artifactRef],
      },
    ]);
    const authorizedMaterialDecision = {
      ...materialDecision,
      artifactRefs: [intent.artifactRef],
    };
    const authorizeMaterialBusinessAction = vi
      .fn()
      .mockRejectedValueOnce(
        new AccessServiceError({
          code: "AUTHORIZATION_DENIED",
          stage: "authorize.material-business-action",
          occurredAt: ARTIFACT_TEST_TIMESTAMP,
          diagnosticRef: { kind: "diagnostic-artifact", reference: ref("revoked-material") },
          contextRefs: [],
          retryable: false,
          requiredAction: "read-source-content-and-originals",
          authorizationPolicyRef: authorization.authorizationPolicyRef,
        }),
      )
      .mockResolvedValue(authorizedMaterialDecision);
    const guardedAdapter = new PostgresAgentTaskAdapter({
      db: fixture.runtime.db,
      registry,
      transactionUnit: fixture.transactionUnit,
      artifactStore: fixture.store,
      referenceGuard: fixture.registry,
      authorization: { authorizeMaterialBusinessAction } as unknown as PostgresLocalIdentityAccess,
    });
    const reserve = () =>
      guardedAdapter.reserveAction({
        taskRef,
        workerId: claim.workerId,
        leaseToken: claim.leaseToken,
        actionId: "v2-material-reserve-action",
        sequence: 1,
        idempotencyKey: "v2-material-reserve-action-key",
        reservationId: "v2-material-reserve-reservation",
        actionType: "model-invocation",
        intentArtifactRef: intent.artifactRef,
        amount: { inputTokens: 5, outputTokens: 2 },
        now: "2030-01-01T14:00:02.000Z",
      });

    await expect(reserve()).rejects.toMatchObject({ details: { code: "AUTHORIZATION_DENIED" } });
    expect(authorizeMaterialBusinessAction).toHaveBeenCalledWith({
      principal: { actorId: claim.task.envelope.authorization.actorId },
      ownerScope: materialDecision.ownerScope,
      action: "read-source-content-and-originals",
      materialIds: materialDecision.materialIds,
      requestedArtifactRefs: [intent.artifactRef],
      invocationId: claim.task.envelope.commandId,
    });
    expect(await guardedAdapter.findAction(taskRef, "v2-material-reserve-action")).toBeUndefined();
    expect((await guardedAdapter.getTask(taskRef))?.budgetLedger).toEqual(claim.task.budgetLedger);

    const reserved = await reserve();
    expect(reserved.reservation.amount).toMatchObject({ inputTokens: 5, outputTokens: 2 });
    expect(await guardedAdapter.findAction(taskRef, "v2-material-reserve-action")).toMatchObject({
      status: "started",
    });
  });

  it("只把turn+1计入回合，同一turn的phase推进与重放不重复计数", async () => {
    const taskRef = await startTask("v2-turn-cursor");
    const workerId = "worker-v2-turn-cursor";
    const claim = await claimTask(workerId, "2030-01-01T10:00:01.000Z");
    expect(claim.task.envelope.agentTaskRef).toEqual(taskRef);
    const base = { taskRef, workerId, leaseToken: claim.leaseToken };

    const first = await adapter.saveExecution({
      ...base,
      execution: {
        turnNumber: 1,
        loopNumber: 0,
        phase: "awaiting-model",
        lastTranscriptSequence: 0,
        guardState,
      },
      entries: [],
      expectedSequence: 0,
      now: "2030-01-01T10:00:02.000Z",
    });
    expect(first.budgetLedger).toMatchObject({ schemaVersion: "2", startedTurns: 1 });

    const replay = await adapter.saveExecution({
      ...base,
      execution: {
        turnNumber: 1,
        loopNumber: 0,
        phase: "awaiting-model",
        lastTranscriptSequence: 0,
        guardState,
      },
      entries: [],
      expectedSequence: 0,
      now: "2030-01-01T10:00:02.400Z",
    });
    expect(replay.budgetLedger).toMatchObject({ startedTurns: 1 });

    const entry = await putArtifact("v2-turn-cursor-entry", "agent-transcript");
    const awaitingTool = await adapter.saveExecution({
      ...base,
      execution: {
        turnNumber: 1,
        loopNumber: 1,
        phase: "awaiting-tool",
        lastTranscriptSequence: 1,
        guardState,
      },
      entries: [
        {
          sequence: 1,
          turnNumber: 1,
          loopNumber: 1,
          kind: "task-input",
          contentArtifactRef: entry,
        },
      ],
      expectedSequence: 0,
      now: "2030-01-01T10:00:03.000Z",
    });
    expect(awaitingTool.budgetLedger).toMatchObject({ startedTurns: 1 });
    expect(awaitingTool.execution).toMatchObject({
      turnNumber: 1,
      loopNumber: 1,
      phase: "awaiting-tool",
      lastTranscriptSequence: 1,
    });
    expect(
      (await adapter.readTranscript({ taskRef, afterSequence: 0, pageSize: 10 })).map(
        (item) => item.sequence,
      ),
    ).toEqual([1]);

    // 同一游标下替换上下文投影必须得到独立回执，不能与先前phase键冲突。
    const projection = await putArtifact("v2-turn-cursor-projection", "agent-transcript");
    const projected = await adapter.saveExecution({
      ...base,
      execution: {
        turnNumber: 1,
        loopNumber: 1,
        phase: "awaiting-tool",
        lastTranscriptSequence: 1,
        currentProjectionRef: projection,
        guardState,
      },
      entries: [],
      expectedSequence: 1,
      now: "2030-01-01T10:00:03.200Z",
    });
    expect(projected.execution).toMatchObject({ currentProjectionRef: projection });
    const nextProjection = await putArtifact("v2-turn-cursor-projection-2", "agent-transcript");
    const reprojected = await adapter.saveExecution({
      ...base,
      execution: {
        turnNumber: 1,
        loopNumber: 1,
        phase: "awaiting-tool",
        lastTranscriptSequence: 1,
        currentProjectionRef: nextProjection,
        guardState,
      },
      entries: [],
      expectedSequence: 1,
      now: "2030-01-01T10:00:03.400Z",
    });
    expect(reprojected.execution).toMatchObject({ currentProjectionRef: nextProjection });

    await expect(
      adapter.saveExecution({
        ...base,
        execution: {
          turnNumber: 2,
          loopNumber: 0,
          phase: "awaiting-model",
          lastTranscriptSequence: 1,
          guardState,
        },
        entries: [],
        expectedSequence: 0,
        now: "2030-01-01T10:00:03.500Z",
      }),
    ).rejects.toMatchObject({ details: { code: "AGENT_STALE_VERSION" } });

    await adapter.saveExecution({
      ...base,
      execution: {
        turnNumber: 1,
        loopNumber: 1,
        phase: "turn-finished",
        lastTranscriptSequence: 1,
        guardState,
      },
      entries: [],
      expectedSequence: 1,
      now: "2030-01-01T10:00:04.000Z",
    });
    const second = await adapter.saveExecution({
      ...base,
      execution: {
        turnNumber: 2,
        loopNumber: 0,
        phase: "awaiting-model",
        lastTranscriptSequence: 1,
        guardState,
      },
      entries: [],
      expectedSequence: 1,
      now: "2030-01-01T10:00:05.000Z",
    });
    expect(second.budgetLedger).toMatchObject({ startedTurns: 2 });

    await adapter.saveExecution({
      ...base,
      execution: {
        turnNumber: 2,
        loopNumber: 0,
        phase: "turn-finished",
        lastTranscriptSequence: 1,
        guardState,
      },
      entries: [],
      expectedSequence: 1,
      now: "2030-01-01T10:00:06.000Z",
    });
    await expect(
      adapter.saveExecution({
        ...base,
        execution: {
          turnNumber: 3,
          loopNumber: 0,
          phase: "awaiting-model",
          lastTranscriptSequence: 1,
          guardState,
        },
        entries: [],
        expectedSequence: 1,
        now: "2030-01-01T10:00:07.000Z",
      }),
    ).rejects.toMatchObject({
      details: { code: "AGENT_BUDGET_EXHAUSTED", category: "budget", reasonCode: "turn-limit" },
    });
    await closeTask(taskRef, claim, "2030-01-01T10:00:08.000Z");
  });

  it("可修复打回在一个事务保存候选反馈、用量质量与执行游标", async () => {
    const taskRef = await startTask("v2-repair-feedback");
    const workerId = "worker-v2-repair-feedback";
    const claim = await claimTask(workerId, "2030-01-01T11:00:01.000Z");
    expect(claim.task.envelope.agentTaskRef).toEqual(taskRef);
    await adapter.saveExecution({
      taskRef,
      workerId,
      leaseToken: claim.leaseToken,
      execution: {
        turnNumber: 1,
        loopNumber: 0,
        phase: "awaiting-model",
        lastTranscriptSequence: 0,
        guardState,
      },
      entries: [],
      expectedSequence: 0,
      now: "2030-01-01T11:00:02.000Z",
    });
    const intent = await putArtifact("v2-repair-intent", "agent-action-intent");
    const feedback = await putArtifact("v2-repair-feedback-artifact", "agent-action-result");
    const feedbackTranscript = await putArtifact(
      "v2-repair-feedback-transcript",
      "agent-transcript",
    );
    const action = {
      taskRef,
      workerId,
      leaseToken: claim.leaseToken,
      actionId: `${taskRef.reference.entityId}:action:1`,
      sequence: 1,
      idempotencyKey: `${taskRef.reference.entityId}:action-key:1`,
    };
    const usage = {
      ...emptyAgentBudgetUsage(),
      modelInvocations: 1,
      inputTokens: 10,
      outputTokens: 5,
      contextTokens: 15,
    };
    await adapter.reserveAction({
      ...action,
      reservationId: "v2-repair-reservation-1",
      actionType: "model-invocation",
      intentArtifactRef: intent,
      amount: usage,
      now: "2030-01-01T11:00:03.000Z",
    });
    const execution = {
      turnNumber: 1,
      loopNumber: 0,
      phase: "turn-finished" as const,
      lastTranscriptSequence: 1,
      guardState,
    };
    const entries = [
      {
        sequence: 1,
        turnNumber: 1,
        loopNumber: 0,
        kind: "validation-feedback" as const,
        contentArtifactRef: feedbackTranscript,
      },
    ];
    const completed = await adapter.completeAction({
      ...action,
      resultArtifactRef: feedback,
      usage,
      execution,
      entries,
      usageQuality: "reported",
      now: "2030-01-01T11:00:04.000Z",
    });
    expect(completed.budgetLedger).toMatchObject({
      schemaVersion: "2",
      startedTurns: 1,
      usedWeightedTokens: 30,
      reservedWeightedTokens: 0,
      usageQuality: "reported",
    });
    expect(completed.execution).toMatchObject({
      phase: "turn-finished",
      lastTranscriptSequence: 1,
    });
    expect(await adapter.findAction(taskRef, action.actionId)).toMatchObject({
      status: "completed",
      turnNumber: 1,
      loopNumber: 0,
    });

    const replay = await adapter.completeAction({
      ...action,
      resultArtifactRef: feedback,
      usage,
      execution,
      entries,
      usageQuality: "reported",
      now: "2030-01-01T11:00:04.500Z",
    });
    expect(replay.budgetLedger).toMatchObject({ usedWeightedTokens: 30 });
    expect(
      (await adapter.readTranscript({ taskRef, afterSequence: 0, pageSize: 10 })).map(
        (item) => item.kind,
      ),
    ).toEqual(["validation-feedback"]);
    await closeTask(taskRef, claim, "2030-01-01T11:00:05.000Z");
  });

  it("失败行动保留原用量，新attempt关联priorActionId并累计重试遥测", async () => {
    const taskRef = await startTask("v2-retry-link");
    const workerId = "worker-v2-retry-link";
    const firstClaim = await claimTask(workerId, "2030-01-01T12:00:01.000Z");
    expect(firstClaim.task.envelope.agentTaskRef).toEqual(taskRef);
    await adapter.saveExecution({
      taskRef,
      workerId,
      leaseToken: firstClaim.leaseToken,
      execution: {
        turnNumber: 1,
        loopNumber: 0,
        phase: "awaiting-model",
        lastTranscriptSequence: 0,
        guardState,
      },
      entries: [],
      expectedSequence: 0,
      now: "2030-01-01T12:00:02.000Z",
    });
    const intent = await putArtifact("v2-retry-intent", "agent-action-intent");
    const evidence = await putArtifact("v2-retry-failed", "agent-action-result");
    const evidenceTranscript = await putArtifact("v2-retry-transcript", "agent-transcript");
    const first = {
      taskRef,
      workerId,
      leaseToken: firstClaim.leaseToken,
      actionId: `${taskRef.reference.entityId}:action:1`,
      sequence: 1,
      idempotencyKey: `${taskRef.reference.entityId}:action-key:1`,
    };
    const usage = {
      ...emptyAgentBudgetUsage(),
      modelInvocations: 1,
      inputTokens: 10,
      outputTokens: 5,
      contextTokens: 15,
    };
    await adapter.reserveAction({
      ...first,
      reservationId: "v2-retry-reservation-1",
      actionType: "model-invocation",
      intentArtifactRef: intent,
      amount: usage,
      now: "2030-01-01T12:00:03.000Z",
    });
    const failed = await adapter.failAction({
      ...first,
      error: makeAgentError({
        code: "AGENT_MODEL_FAILURE",
        category: "model",
        retryable: true,
        stage: "test.v2-retry",
      }),
      resultArtifactRef: evidence,
      usage,
      execution: {
        turnNumber: 1,
        loopNumber: 0,
        phase: "turn-finished",
        lastTranscriptSequence: 1,
        guardState,
      },
      entries: [
        {
          sequence: 1,
          turnNumber: 1,
          loopNumber: 0,
          kind: "assistant",
          contentArtifactRef: evidenceTranscript,
        },
      ],
      now: "2030-01-01T12:00:04.000Z",
    });
    expect(failed.state.status).toBe("retryable-failure");
    expect(failed.budgetLedger).toMatchObject({ startedTurns: 1, usedWeightedTokens: 30 });
    expect(failed.execution).toMatchObject({ phase: "turn-finished", lastTranscriptSequence: 1 });
    expect(await adapter.findAction(taskRef, first.actionId)).toMatchObject({
      status: "failed",
      usage,
    });

    await adapter.releaseLease({
      taskRef,
      workerId,
      leaseToken: firstClaim.leaseToken,
      now: "2030-01-01T12:00:04.500Z",
    });
    const secondClaim = await claimTask(workerId, "2030-01-01T12:00:05.000Z");
    expect(secondClaim.task.envelope.agentTaskRef).toEqual(taskRef);
    await adapter.saveExecution({
      taskRef,
      workerId,
      leaseToken: secondClaim.leaseToken,
      execution: {
        turnNumber: 2,
        loopNumber: 0,
        phase: "awaiting-model",
        lastTranscriptSequence: 1,
        guardState,
      },
      entries: [],
      expectedSequence: 1,
      now: "2030-01-01T12:00:06.000Z",
    });

    await expect(
      adapter.reserveAction({
        ...first,
        leaseToken: secondClaim.leaseToken,
        reservationId: "v2-retry-reservation-1b",
        actionType: "model-invocation",
        intentArtifactRef: intent,
        amount: usage,
        now: "2030-01-01T12:00:06.500Z",
      }),
    ).rejects.toMatchObject({ details: { code: "AGENT_INPUT_INVALID" } });
    expect(await adapter.findAction(taskRef, first.actionId)).toMatchObject({
      status: "failed",
      usage,
    });

    const retryIntent = await putArtifact("v2-retry-intent-2", "agent-action-intent");
    const attempt = await adapter.reserveAction({
      taskRef,
      workerId,
      leaseToken: secondClaim.leaseToken,
      actionId: `${taskRef.reference.entityId}:action:2`,
      sequence: 2,
      idempotencyKey: `${taskRef.reference.entityId}:action-key:2`,
      reservationId: "v2-retry-reservation-2",
      actionType: "model-invocation",
      intentArtifactRef: retryIntent,
      priorActionId: first.actionId,
      amount: { inputTokens: 20, outputTokens: 10, contextTokens: 30 },
      now: "2030-01-01T12:00:07.000Z",
    });
    expect(attempt.reservation.amount.transientRetries).toBe(1);
    expect(
      await adapter.findAction(taskRef, `${taskRef.reference.entityId}:action:2`),
    ).toMatchObject({
      status: "started",
      turnNumber: 2,
      loopNumber: 0,
      priorActionId: first.actionId,
    });
    await closeTask(taskRef, secondClaim, "2030-01-01T12:00:08.000Z");
  });

  it("余额恰好用尽仍接受该次完成，拒绝后续新domain-tool与模型loop", async () => {
    const taskRef = await startTask("v2-exhausted");
    const workerId = "worker-v2-exhausted";
    const claim = await claimTask(workerId, "2030-01-01T13:00:01.000Z");
    expect(claim.task.envelope.agentTaskRef).toEqual(taskRef);
    await adapter.saveExecution({
      taskRef,
      workerId,
      leaseToken: claim.leaseToken,
      execution: {
        turnNumber: 1,
        loopNumber: 0,
        phase: "awaiting-model",
        lastTranscriptSequence: 0,
        guardState,
      },
      entries: [],
      expectedSequence: 0,
      now: "2030-01-01T13:00:02.000Z",
    });
    const intent = await putArtifact("v2-exhaust-intent", "agent-action-intent");
    const result = await putArtifact("v2-exhaust-result", "agent-action-result");
    const usage = {
      ...emptyAgentBudgetUsage(),
      modelInvocations: 1,
      inputTokens: 200,
      outputTokens: 200,
      contextTokens: 400,
    };
    await adapter.reserveAction({
      taskRef,
      workerId,
      leaseToken: claim.leaseToken,
      actionId: `${taskRef.reference.entityId}:action:1`,
      sequence: 1,
      idempotencyKey: `${taskRef.reference.entityId}:action-key:1`,
      reservationId: "v2-exhaust-reservation-1",
      actionType: "model-invocation",
      intentArtifactRef: intent,
      amount: usage,
      now: "2030-01-01T13:00:03.000Z",
    });
    await adapter.completeAction({
      taskRef,
      workerId,
      leaseToken: claim.leaseToken,
      actionId: `${taskRef.reference.entityId}:action:1`,
      resultArtifactRef: result,
      usage,
      now: "2030-01-01T13:00:04.000Z",
    });
    // 加权恰好等于上限的已完成响应仍可结算，其最终候选由该行动继续确定性校验。
    expect((await adapter.getTask(taskRef))?.budgetLedger).toMatchObject({
      usedWeightedTokens: 1_000,
      reservedWeightedTokens: 0,
    });

    const toolIntent = await putArtifact("v2-exhaust-tool-intent", "agent-action-intent");
    await expect(
      adapter.reserveAction({
        taskRef,
        workerId,
        leaseToken: claim.leaseToken,
        actionId: `${taskRef.reference.entityId}:action:2`,
        sequence: 2,
        idempotencyKey: `${taskRef.reference.entityId}:action-key:2`,
        reservationId: "v2-exhaust-reservation-2",
        actionType: "domain-tool",
        intentArtifactRef: toolIntent,
        now: "2030-01-01T13:00:05.000Z",
      }),
    ).rejects.toMatchObject({
      details: {
        code: "AGENT_BUDGET_EXHAUSTED",
        category: "budget",
        reasonCode: "task-token-limit",
      },
    });

    await expect(
      adapter.reserveAction({
        taskRef,
        workerId,
        leaseToken: claim.leaseToken,
        actionId: `${taskRef.reference.entityId}:action:3`,
        sequence: 3,
        idempotencyKey: `${taskRef.reference.entityId}:action-key:3`,
        reservationId: "v2-exhaust-reservation-3",
        actionType: "model-invocation",
        intentArtifactRef: toolIntent,
        amount: { inputTokens: 1, outputTokens: 1 },
        now: "2030-01-01T13:00:06.000Z",
      }),
    ).rejects.toMatchObject({
      details: {
        code: "AGENT_BUDGET_EXHAUSTED",
        category: "budget",
        reasonCode: "task-token-limit",
      },
    });

    // 确定性校验不新耗模型/工具余额，余额恰好为零时仍可登记。
    const validation = await adapter.reserveAction({
      taskRef,
      workerId,
      leaseToken: claim.leaseToken,
      actionId: `${taskRef.reference.entityId}:action:4`,
      sequence: 4,
      idempotencyKey: `${taskRef.reference.entityId}:action-key:4`,
      reservationId: "v2-exhaust-reservation-4",
      actionType: "deterministic-validation",
      intentArtifactRef: toolIntent,
      now: "2030-01-01T13:00:06.500Z",
    });
    expect(validation.reservation.amount.toolInvocations).toBe(0);
    await closeTask(taskRef, claim, "2030-01-01T13:00:07.000Z");
  });
});
