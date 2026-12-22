import { Pool } from "pg";
import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SpatialScopeRefV1 } from "@riskflow/contracts/ports";

import { ACCESS_POLICY_REF_V1, type MaterialAccessTargetV1 } from "@riskflow/core/access";
import {
  activePasswordDerivations,
  bootstrapInitialSystemAdministrator,
  createSessionToken,
  createPostgresLocalIdentityAccess,
  createRegisteredResourceAuthorizerV1,
  decodeAndVerifySessionToken,
  derivePassword,
  makeDummyCredential,
  PASSWORD_POLICY_V1,
  SESSION_TOKEN_POLICY_V1,
  verifyPassword,
} from "../../src/auth/index.js";
import type { PostgresLocalIdentityAccess } from "../../src/auth/index.js";
import { startAuthPostgresFixture, type AuthPostgresFixture } from "./fixture.js";
import { createPostgresRuntime } from "../../src/postgres/pool.js";
import { createPostgresRunEventReaderV1 } from "../../src/workflow/index.js";
import * as workflowRunEventsMigration from "../../src/postgres/migrations/workflow/deliver-offline-private-deployment-and-operations/000057_workflow_run_events.js";
import {
  agentAuthorizationBoundaryFromContext,
  type AgentTaskSnapshotV1,
} from "@riskflow/core/agent-runtime";

const ADMIN_PASSWORD = "admin-password-v1";
const USER_PASSWORD = "user-password-v1";
const USER_PASSWORD_CHANGED = "user-password-changed-v1";
const REVIEWER_PASSWORD = "reviewer-password-v1";
const RESPONDER_PASSWORD = "responder-password-v1";
const VIEWER_PASSWORD = "viewer-password-v1";
const CHILD_PASSWORD = "child-password-v1";
const THROTTLE_PASSWORD = "throttle-password-v1";
const ADMIN_CHANGED_PASSWORD = "admin-password-changed-v1";
const OPERATIONS_PASSWORD = "operations-password-v1";
const OPERATIONS_PASSWORD_CHANGED = "operations-password-changed-v1";
const HMAC_KEY = new Uint8Array(32).fill(7);

const mutableClock = () => {
  let current = new Date("2030-01-01T00:00:00.000Z");
  return {
    now: () => new Date(current),
    advance(milliseconds: number) {
      current = new Date(current.getTime() + milliseconds);
    },
  };
};

describe.sequential("local identity and project authorization", () => {
  let fixture: AuthPostgresFixture | undefined;
  let access: PostgresLocalIdentityAccess | undefined;
  let adminContext:
    | NonNullable<
        Awaited<ReturnType<PostgresLocalIdentityAccess["login"]>>["systemAdministrationContextRef"]
      >
    | undefined;
  let adminSessionToken: string | undefined;
  // 系统管理面使用的当前管理员会话；测试不缓存登录时的旧管理引用。
  let administrationSessionToken: string | undefined;
  let userAccountId: string | undefined;
  let managerSessionToken: string | undefined;
  let managerRegistrationContext:
    | NonNullable<Awaited<ReturnType<PostgresLocalIdentityAccess["authorize"]>>>["context"]
    | undefined;
  const roleAccountIds: Partial<
    Record<"reviewer" | "field-responder" | "business-viewer" | "child" | "throttle", string>
  > = {};
  const roleSessionTokens: Partial<
    Record<"reviewer" | "field-responder" | "business-viewer" | "child", string>
  > = {};
  let rootScopeRef: SpatialScopeRefV1 | undefined;
  let childScopeRef: SpatialScopeRefV1 | undefined;
  let sourceGrantId: string | undefined;
  let sourceTwoGrantId: string | undefined;
  let projectBRootScopeId: string | undefined;
  let viewerProjectionDecision:
    Awaited<ReturnType<PostgresLocalIdentityAccess["authorize"]>> | undefined;
  const clock = mutableClock();
  const connection = () => ({
    ...fixture!.app,
    hmacKey: HMAC_KEY,
    keyVersion: "key-v1",
    now: clock.now,
  });
  const persistRunEvent = async (event: {
    readonly eventId: string;
    readonly eventVersion: 1;
    readonly projectId: string;
    readonly aggregateRef: unknown;
    readonly authorizationContextRef: unknown;
    readonly payload?: unknown;
  }) => {
    await fixture!.adminPool.query(
      `INSERT INTO outbox.events
        (event_id, event_version, event_type, schema_version, occurred_at, recorded_at,
         causation_id, project_id, correlation_id, producer_command_id, idempotency_key,
         aggregate_ref, audit_trail_ref, event_json, payload_sha256, authorization_context_ref)
       VALUES ($1, 1, 'review.review-resolved.v1', '1', $2, $2,
         $1, $3, $1, $1, $1, $4::jsonb, $5::jsonb, $6::jsonb, repeat('a', 64), $7::jsonb)`,
      [
        event.eventId,
        clock.now().toISOString(),
        event.projectId,
        JSON.stringify(event.aggregateRef),
        JSON.stringify({
          kind: "audit-trail",
          reference: { entityId: event.eventId, versionId: "1" },
        }),
        JSON.stringify(event),
        JSON.stringify(event.authorizationContextRef),
      ],
    );
  };
  const currentSecurityVersion = async (accountId: string): Promise<string> => {
    const row = await fixture!.adminPool.query<{ security_version: number }>(
      "SELECT security_version FROM business.local_accounts WHERE account_id = $1",
      [accountId],
    );
    return String(row.rows[0]!.security_version);
  };

  beforeAll(async () => {
    fixture = await startAuthPostgresFixture();
    await bootstrapInitialSystemAdministrator({
      connection: fixture.migrator,
      loginName: "admin001",
      displayName: "Initial administrator",
      password: ADMIN_PASSWORD,
      accountId: "account-admin",
      now: clock.now,
    });
    access = createPostgresLocalIdentityAccess(connection());
  }, 180_000);

  afterAll(async () => {
    await access?.close().catch(() => undefined);
    await fixture?.close().catch(() => undefined);
  });

  it("migration and database privileges", async () => {
    expect(fixture).toBeDefined();
    const tables = await fixture!.adminPool.query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'business' AND table_name LIKE 'local_%' ORDER BY table_name",
    );
    expect(tables.rows.map((row) => row.table_name)).toEqual(
      expect.arrayContaining([
        "local_accounts",
        "local_credentials",
        "local_login_attempts",
        "local_sessions",
      ]),
    );
    const grants = await fixture!.adminPool.query<{ privilege_type: string }>(
      "SELECT privilege_type FROM information_schema.role_table_grants WHERE grantee = 'riskflow_app' AND table_schema = 'business' AND table_name = 'security_audit_events'",
    );
    expect(grants.rows.map((row) => row.privilege_type)).toEqual(["INSERT", "SELECT"]);
    const appPool = new Pool(fixture!.app);
    try {
      await expect(
        appPool.query("DELETE FROM business.security_audit_events"),
      ).rejects.toBeDefined();
      await expect(
        appPool.query("ALTER TABLE business.local_accounts ADD COLUMN should_not_exist text"),
      ).rejects.toBeDefined();
      await expect(
        appPool.query("UPDATE business.local_login_attempts SET attempt_count = attempt_count"),
      ).rejects.toBeDefined();
      await expect(
        appPool.query("UPDATE business.authorization_contexts SET branch = branch"),
      ).rejects.toBeDefined();
    } finally {
      await appPool.end();
    }
  });

  it("password and token primitives", async () => {
    expect(PASSWORD_POLICY_V1).toMatchObject({
      algorithm: "scrypt",
      cost: 131072,
      blockSize: 8,
      parallelization: 1,
      keyLength: 32,
      saltLength: 16,
      maxmem: 268435456,
      maxConcurrent: 4,
    });
    expect(SESSION_TOKEN_POLICY_V1).toMatchObject({
      sessionIdBytes: 16,
      nonceBytes: 16,
      macBytes: 32,
    });
    const first = await derivePassword("primitive-password-v1");
    const second = await derivePassword("primitive-password-v1");
    expect(first.salt).not.toEqual(second.salt);
    expect(await verifyPassword("riskflow-dummy-password-v1", await makeDummyCredential())).toBe(
      true,
    );
    const tokenKey = { keyVersion: "key-v1", hmacKey: HMAC_KEY };
    const generated = createSessionToken(tokenKey);
    expect(generated.sessionId).toHaveLength(SESSION_TOKEN_POLICY_V1.sessionIdBytes);
    expect(generated.nonce).toHaveLength(SESSION_TOKEN_POLICY_V1.nonceBytes);
    expect(decodeAndVerifySessionToken(generated.token, tokenKey)).toMatchObject({
      sessionId: generated.sessionId,
      nonce: generated.nonce,
    });
    expect(
      decodeAndVerifySessionToken(generated.token.replace(/^v1/, "v2"), tokenKey),
    ).toBeUndefined();
    const tamperedToken = `${generated.token.slice(0, -1)}${generated.token.endsWith("A") ? "B" : "A"}`;
    expect(decodeAndVerifySessionToken(tamperedToken, tokenKey)).toBeUndefined();
    const concurrent = Array.from({ length: 5 }, () => derivePassword("concurrent-password-v1"));
    expect(activePasswordDerivations()).toBe(PASSWORD_POLICY_V1.maxConcurrent);
    await Promise.all(concurrent);
    expect(activePasswordDerivations()).toBe(0);
  });

  it("bootstrap|account administration", async () => {
    const login = await access!.login({
      kind: "login",
      loginAttemptId: "login-admin-1",
      loginName: " admin001 ",
      password: ADMIN_PASSWORD,
    });
    expect(login.passwordChangeRequired).toBe(true);
    expect(login.systemAdministrationContextRef).toBeDefined();
    await expect(
      access!.administerIdentity({
        kind: "create-account",
        commandId: "command-create-before-admin-password-change",
        idempotencyKey: "idem-create-before-admin-password-change",
        expectedVersion: "none",
        authorizationContextRef: login.systemAdministrationContextRef!,
        loginName: "blocked001",
        displayName: "Blocked account",
        password: USER_PASSWORD,
      }),
    ).rejects.toMatchObject({ details: { code: "PASSWORD_CHANGE_REQUIRED" } });
    const changed = await access!.changePassword({
      kind: "change-password",
      sessionToken: login.sessionToken,
      newPassword: "admin-password-changed-v1",
    });
    expect(changed.passwordChangeRequired).toBe(false);
    adminContext = changed.systemAdministrationContextRef;
    adminSessionToken = changed.sessionToken;
    const created = await access!.administerIdentity({
      kind: "create-account",
      commandId: "command-create-user",
      idempotencyKey: "idem-create-user",
      expectedVersion: "none",
      authorizationContextRef: changed.systemAdministrationContextRef!,
      loginName: "user001",
      displayName: "User One",
      password: USER_PASSWORD,
    });
    expect(created.kind).toBe("account");
    userAccountId = created.resultRef.entityId;
    const duplicate = await access!.administerIdentity({
      kind: "create-account",
      commandId: "command-create-user",
      idempotencyKey: "idem-create-user",
      expectedVersion: "none",
      authorizationContextRef: changed.systemAdministrationContextRef!,
      loginName: " USER001 ",
      displayName: "User One",
      password: USER_PASSWORD,
    });
    expect(duplicate).toEqual(created);

    const additionalAccounts = [
      ["review001", "Reviewer One", REVIEWER_PASSWORD, "reviewer"],
      ["respond001", "Responder One", RESPONDER_PASSWORD, "field-responder"],
      ["viewer001", "Viewer One", VIEWER_PASSWORD, "business-viewer"],
      ["child001", "Child Viewer", CHILD_PASSWORD, "child"],
      ["throttle001", "Throttle User", THROTTLE_PASSWORD, "throttle"],
    ] as const;
    for (const [loginName, displayName, password, role] of additionalAccounts) {
      const result = await access!.administerIdentity({
        kind: "create-account",
        commandId: `command-create-${role}`,
        idempotencyKey: `idem-create-${role}`,
        expectedVersion: "none",
        authorizationContextRef: changed.systemAdministrationContextRef!,
        loginName,
        displayName,
        password,
      });
      roleAccountIds[role] = result.resultRef.entityId;
    }
  });

  it("project|membership|spatial|authorize|verify", async () => {
    expect(adminContext).toBeDefined();
    expect(userAccountId).toBeDefined();
    const opened = await access!.administerProject({
      kind: "open-project",
      projectId: "project-a",
      name: "  广白演练工程  ",
      commandId: "command-open-project",
      idempotencyKey: "idem-open-project",
      expectedVersion: "none",
      authorizationContextRef: adminContext!,
      initialRiskManagerAccountId: userAccountId!,
    });
    expect(opened.kind).toBe("project");
    const root = await fixture!.adminPool.query<{ scope_id: string; revision_id: string }>(
      "SELECT scope.scope_id, scope.current_revision_id AS revision_id FROM business.access_spatial_scopes scope WHERE scope.project_id = $1",
      ["project-a"],
    );
    rootScopeRef = {
      kind: "spatial-scope",
      reference: { entityId: root.rows[0]!.scope_id, versionId: root.rows[0]!.revision_id },
    };
    const userLogin = await access!.login({
      kind: "login",
      loginAttemptId: "login-user-project",
      loginName: "user001",
      password: USER_PASSWORD,
    });
    expect(userLogin.restricted).toBe(true);
    const userChanged = await access!.changePassword({
      kind: "change-password",
      sessionToken: userLogin.sessionToken,
      newPassword: USER_PASSWORD_CHANGED,
    });
    managerSessionToken = userChanged.sessionToken;
    const managerRegistration = await access!.authorize({
      invocation: { kind: "human-session", sessionToken: userChanged.sessionToken },
      invocationId: "authorize-manager-registration",
      projectId: "project-a",
      branch: "engineering-data.register-source-delivery",
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
    });
    managerRegistrationContext = managerRegistration.context;
    const decision = await access!.authorize({
      invocation: { kind: "human-session", sessionToken: userChanged.sessionToken },
      invocationId: "authorize-project-query",
      projectId: "project-a",
      branch: "projection.query",
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
    });
    expect(decision.context.grantedActions).toEqual(["read-project-business-facts"]);
    const verified = await access!.verify({
      authorizationContextRef: decision.contextRef,
      invocationId: "authorize-project-query",
      projectId: "project-a",
      branch: "projection.query",
      requestedSpatialScopeRefs: decision.context.spatialScopeRefs,
      requestedSourceVersionRefs: [],
    });
    expect(verified.contextRef).toEqual(decision.contextRef);
    const deploymentVerification = {
      authorizationContextRef: decision.contextRef,
      projectId: decision.context.projectId,
      actorId: decision.context.actorId,
      requiredActions: ["read-project-business-facts"] as const,
      requestedSpatialScopeRefs: decision.context.spatialScopeRefs,
      requestedSourceVersionRefs: [],
      requestedAt: "2030-01-01T00:00:00.000Z",
    };
    await expect(access!.verifyDeploymentContext(deploymentVerification)).resolves.toEqual(
      verified,
    );
    const invalidDeploymentBindings = [
      {
        authorizationContextRef: {
          ...decision.contextRef,
          reference: { entityId: "missing-deployment-context", versionId: "1" },
        },
      },
      { authorizationContextRef: adminContext! },
      { requiredActions: ["export-report"] as const },
      { actorId: "wrong-deployment-actor" },
      { projectId: "project-b" },
    ];
    for (const binding of invalidDeploymentBindings) {
      await expect(
        access!.verifyDeploymentContext({ ...deploymentVerification, ...binding }),
      ).rejects.toMatchObject({ details: { code: "AUTHORIZATION_DENIED" } });
    }
  });

  it("preset roles, project isolation, spatial closure, and causal narrowing", async () => {
    expect(managerRegistrationContext).toBeDefined();
    expect(rootScopeRef).toBeDefined();
    // 复核人、现场处置人员与查看者在动作平表下同属 operator：角色差异已按 D-07 合并。
    const roleCases = ["reviewer", "field-responder", "business-viewer"] as const;
    for (const role of roleCases) {
      await access!.administerProject({
        kind: "revise-membership",
        projectId: "project-a",
        commandId: `command-membership-${role}`,
        idempotencyKey: `idem-membership-${role}`,
        expectedVersion: "none",
        authorizationContextRef: managerRegistrationContext!.authorizationContextRef,
        membershipId: `membership-${role}`,
        accountId: roleAccountIds[role]!,
        role: "operator",
        spatialScopeRefs: [rootScopeRef!],
        status: "active",
      });
      const login = await access!.login({
        kind: "login",
        loginAttemptId: `login-${role}`,
        loginName:
          role === "reviewer"
            ? "review001"
            : role === "field-responder"
              ? "respond001"
              : "viewer001",
        password:
          role === "reviewer"
            ? REVIEWER_PASSWORD
            : role === "field-responder"
              ? RESPONDER_PASSWORD
              : VIEWER_PASSWORD,
      });
      const changed = await access!.changePassword({
        kind: "change-password",
        sessionToken: login.sessionToken,
        newPassword:
          role === "reviewer"
            ? REVIEWER_PASSWORD
            : role === "field-responder"
              ? RESPONDER_PASSWORD
              : VIEWER_PASSWORD,
      });
      roleSessionTokens[role] = changed.sessionToken;
    }
    // operator 持有现场处置动作，但四类审批动作只归项目管理员。
    for (const role of roleCases) {
      const allowed = await access!.authorize({
        invocation: { kind: "human-session", sessionToken: roleSessionTokens[role]! },
        invocationId: `authorize-${role}-allowed`,
        projectId: "project-a",
        branch: "warning-response.record-execution",
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
      });
      expect(allowed.context.grantedActions).toEqual(["record-execution-and-feedback"]);
      await expect(
        access!.authorize({
          invocation: { kind: "human-session", sessionToken: roleSessionTokens[role]! },
          invocationId: `authorize-${role}-denied`,
          projectId: "project-a",
          branch: "risk-identification.approve-acceptance",
          requestedSpatialScopeRefs: [],
          requestedSourceVersionRefs: [],
        }),
      ).rejects.toMatchObject({ details: { code: "AUTHORIZATION_DENIED" } });
    }

    // CH-7 关闭分支：现场处置人员的执行／反馈映射同一记录能力，但关闭权只归项目风险经理。
    // 复用上面已建立的真实角色会话，直接走真实 C06 授权服务。
    for (const role of ["reviewer", "field-responder", "business-viewer"] as const) {
      await expect(
        access!.authorize({
          invocation: { kind: "human-session", sessionToken: roleSessionTokens[role]! },
          invocationId: `authorize-${role}-close-task`,
          projectId: "project-a",
          branch: "warning-response.close-task",
          requestedSpatialScopeRefs: [],
          requestedSourceVersionRefs: [],
        }),
      ).rejects.toMatchObject({ details: { code: "AUTHORIZATION_DENIED" } });
    }
    // 现场处置人员确实持有记录能力：被拒的是关闭这一条分支，不是整体记录能力。
    const responderRecord = await access!.authorize({
      invocation: { kind: "human-session", sessionToken: roleSessionTokens["field-responder"]! },
      invocationId: "authorize-responder-record-execution",
      projectId: "project-a",
      branch: "warning-response.record-execution",
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
    });
    expect(responderRecord.context.grantedActions).toEqual(["record-execution-and-feedback"]);

    // CH-9 搜索入口分支：三个非经理工程角色都取得搜索入口资格，
    // 复用既有投影读能力，不新增 capability 位，也不顺带取得来源或写权。
    for (const role of ["reviewer", "field-responder", "business-viewer"] as const) {
      const searchDecision = await access!.authorize({
        invocation: { kind: "human-session", sessionToken: roleSessionTokens[role]! },
        invocationId: `authorize-${role}-search`,
        projectId: "project-a",
        branch: "projection.search",
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
      });
      expect(searchDecision.context.grantedActions).toEqual(["read-project-business-facts"]);
    }
    // 系统管理员没有工程成员资格，因此没有搜索入口。
    await expect(
      access!.authorize({
        invocation: { kind: "human-session", sessionToken: adminSessionToken! },
        invocationId: "authorize-admin-search",
        projectId: "project-a",
        branch: "projection.search",
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
      }),
    ).rejects.toMatchObject({ details: { code: "AUTHORIZATION_DENIED" } });
    // 动作合并后资料目录与搜索入口同属「读工程业务事实」，operator 两者都持有；
    // 审计追溯是另一个动作，operator 不持有。
    const responderCatalog = await access!.authorize({
      invocation: { kind: "human-session", sessionToken: roleSessionTokens["field-responder"]! },
      invocationId: "authorize-responder-source-catalog",
      projectId: "project-a",
      branch: "engineering-data.source-catalog",
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
    });
    expect(responderCatalog.context.grantedActions).toEqual(["read-project-business-facts"]);
    await expect(
      access!.authorize({
        invocation: { kind: "human-session", sessionToken: roleSessionTokens["field-responder"]! },
        invocationId: "authorize-responder-audit-trace",
        projectId: "project-a",
        branch: "review-audit.trace",
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
      }),
    ).rejects.toMatchObject({ details: { code: "AUTHORIZATION_DENIED" } });

    const childScope = await access!.administerProject({
      kind: "create-spatial-scope",
      projectId: "project-a",
      commandId: "command-create-child-scope",
      idempotencyKey: "idem-create-child-scope",
      expectedVersion: "none",
      authorizationContextRef: managerRegistrationContext!.authorizationContextRef,
      scopeId: "scope-child",
      parentScopeRef: rootScopeRef,
    });
    childScopeRef = {
      kind: "spatial-scope",
      reference: { entityId: childScope.resultRef.entityId, versionId: "scope-child" },
    };
    const childRevision = await fixture!.adminPool.query<{ revision_id: string }>(
      "SELECT current_revision_id AS revision_id FROM business.access_spatial_scopes WHERE scope_id = $1",
      ["scope-child"],
    );
    childScopeRef = {
      kind: "spatial-scope",
      reference: { entityId: "scope-child", versionId: childRevision.rows[0]!.revision_id },
    };
    await access!.administerProject({
      kind: "revise-membership",
      projectId: "project-a",
      commandId: "command-membership-child",
      idempotencyKey: "idem-membership-child",
      expectedVersion: "none",
      authorizationContextRef: managerRegistrationContext!.authorizationContextRef,
      membershipId: "membership-child",
      accountId: roleAccountIds.child!,
      role: "operator",
      spatialScopeRefs: [childScopeRef],
      status: "active",
    });
    const childLogin = await access!.login({
      kind: "login",
      loginAttemptId: "login-child",
      loginName: "child001",
      password: CHILD_PASSWORD,
    });
    const childChanged = await access!.changePassword({
      kind: "change-password",
      sessionToken: childLogin.sessionToken,
      newPassword: CHILD_PASSWORD,
    });
    roleSessionTokens.child = childChanged.sessionToken;
    await access!.authorize({
      invocation: { kind: "human-session", sessionToken: childChanged.sessionToken },
      invocationId: "authorize-child-scope",
      projectId: "project-a",
      branch: "projection.query",
      requestedSpatialScopeRefs: [childScopeRef],
      requestedSourceVersionRefs: [],
    });
    await expect(
      access!.authorize({
        invocation: { kind: "human-session", sessionToken: childChanged.sessionToken },
        invocationId: "authorize-child-parent",
        projectId: "project-a",
        branch: "projection.query",
        requestedSpatialScopeRefs: [rootScopeRef!],
        requestedSourceVersionRefs: [],
      }),
    ).rejects.toMatchObject({ details: { code: "AUTHORIZATION_DENIED" } });

    await expect(
      access!.authorize({
        invocation: { kind: "human-session", sessionToken: adminSessionToken! },
        invocationId: "authorize-admin-no-membership",
        projectId: "project-a",
        branch: "projection.query",
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
      }),
    ).rejects.toMatchObject({ details: { code: "AUTHORIZATION_DENIED" } });
    await expect(
      access!.authorize({
        invocation: { kind: "human-session", sessionToken: roleSessionTokens["business-viewer"]! },
        invocationId: "authorize-cross-project",
        projectId: "project-missing",
        branch: "projection.query",
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
      }),
    ).rejects.toMatchObject({ details: { code: "AUTHORIZATION_DENIED" } });

    const parent = await access!.authorize({
      invocation: { kind: "human-session", sessionToken: roleSessionTokens.reviewer! },
      invocationId: "authorize-reviewer-parent",
      projectId: "project-a",
      branch: "projection.query",
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
    });
    const workflowRunRef = {
      kind: "workflow-run" as const,
      reference: { entityId: "run-causal", versionId: "1" },
    };
    const agentTaskRef = {
      kind: "agent-task" as const,
      reference: { entityId: "task-causal", versionId: "1" },
      taskType: "retrieval-review" as const,
      triggerMode: "embedded" as const,
      modelDeploymentRef: { entityId: "model", versionId: "1" },
      promptTemplateRef: { entityId: "prompt", versionId: "1" },
      toolPolicyRef: { entityId: "tool-policy", versionId: "1" },
      budgetPolicyRef: { entityId: "budget", versionId: "1" },
      incrementSchemaRef: { entityId: "increment", versionId: "1" },
      validationPolicyRef: { entityId: "validation", versionId: "1" },
    };
    const agentChild = await access!.authorize({
      invocation: { kind: "agent-task", agentTaskRef },
      invocationId: "authorize-agent-child",
      projectId: "project-a",
      branch: "projection.query",
      requestedSpatialScopeRefs: [parent.context.spatialScopeRefs[0]!],
      requestedSourceVersionRefs: [],
      parentContext: parent.context,
      causalRunRef: workflowRunRef,
    });
    expect(agentChild.context.invocation.kind).toBe("agent-task");
    await expect(
      access!.authorize({
        invocation: {
          kind: "agent-task",
          agentTaskRef: {
            ...agentTaskRef,
            reference: { entityId: "task-causal-other", versionId: "1" },
          },
        },
        invocationId: "authorize-agent-child",
        projectId: "project-a",
        branch: "projection.query",
        requestedSpatialScopeRefs: [parent.context.spatialScopeRefs[0]!],
        requestedSourceVersionRefs: [],
        parentContext: parent.context,
        causalRunRef: workflowRunRef,
      }),
    ).rejects.toMatchObject({ details: { code: "IDEMPOTENCY_CONFLICT" } });
    await expect(
      access!.authorize({
        invocation: { kind: "agent-task", agentTaskRef },
        invocationId: "authorize-agent-widen",
        projectId: "project-a",
        branch: "warning-response.record-execution",
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
        parentContext: parent.context,
        causalRunRef: workflowRunRef,
      }),
    ).rejects.toMatchObject({ details: { code: "AUTHORIZATION_DENIED" } });
    const systemChild = await access!.authorize({
      invocation: {
        kind: "system",
        systemActorId: parent.context.actorId,
        reasonCode: "scheduled-query",
      },
      invocationId: "authorize-system-child",
      projectId: "project-a",
      branch: "projection.query",
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
      parentContext: parent.context,
      causalRunRef: workflowRunRef,
    });
    expect(systemChild.context.invocation.kind).toBe("system");
    await expect(
      access!.authorize({
        invocation: { kind: "human-session", sessionToken: roleSessionTokens.reviewer! },
        invocationId: "authorize-fake-client-capability",
        projectId: "project-a",
        branch: "projection.query",
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
        grantedActions: ["perform-scoring"],
      } as never),
    ).rejects.toMatchObject({ details: { code: "ACCESS_CONTRACT_INVALID" } });
  });

  it("工程工作区经理作用域目录只向工程风险管理员披露本工程事实", async () => {
    expect(managerSessionToken).toBeDefined();
    expect(rootScopeRef).toBeDefined();
    const workspace = access!.projectWorkspaceAccess;
    const read = async (payload: Record<string, unknown>) =>
      workspace.read({
        sessionToken: managerSessionToken!,
        payload: {
          queryId: `workspace-read-${Math.random().toString(36).slice(2)}`,
          requestedAt: clock.now().toISOString(),
          projectId: "project-a",
          ...payload,
        } as never,
      });
    const memberships = await read({ kind: "memberships", pageSize: 50 });
    expect(memberships.kind).toBe("succeeded");
    if (memberships.kind !== "succeeded" || memberships.result.kind !== "memberships") return;
    expect(memberships.result.items.length).toBeGreaterThan(0);
    const manager = memberships.result.items.find(
      (item) => item.accountRef.entityId === userAccountId,
    );
    expect(manager?.displayName).toBeTruthy();
    expect(manager?.role).toBe("project-administrator");
    const scopes = await read({ kind: "spatial-scopes", pageSize: 50 });
    expect(scopes.kind).toBe("succeeded");
    if (scopes.kind !== "succeeded" || scopes.result.kind !== "spatial-scopes") return;
    expect(
      scopes.result.items.some(
        (item) => item.scopeRef.entityId === rootScopeRef!.reference.entityId,
      ),
    ).toBe(true);
    const options = await read({ kind: "member-options", pageSize: 50 });
    expect(options.kind).toBe("succeeded");
    if (options.kind !== "succeeded" || options.result.kind !== "member-options") return;
    expect(options.result.items.every((item) => item.displayName.length > 0)).toBe(true);

    // 非工程风险管理员（复核人）不得读取成员目录。
    const reviewerToken = roleSessionTokens.reviewer;
    expect(reviewerToken).toBeDefined();
    const denied = await workspace.read({
      sessionToken: reviewerToken!,
      payload: {
        kind: "memberships",
        queryId: "workspace-read-reviewer",
        requestedAt: clock.now().toISOString(),
        projectId: "project-a",
        pageSize: 50,
      } as never,
    });
    expect(denied.kind).toBe("failed");
    if (denied.kind !== "failed") return;
    expect(denied.error.code).toBe("AUTHORIZATION_DENIED");
  });

  it("目录精确版本可用于原修改，陈旧版本被拒绝，经理不能新增非成员", async () => {
    const workspace = access!.projectWorkspaceAccess;
    const outsider = await access!.administerIdentity({
      kind: "create-account",
      commandId: "workspace-roundtrip-account",
      idempotencyKey: "workspace-roundtrip-account",
      expectedVersion: "none",
      authorizationContextRef: adminContext!,
      loginName: "workspace-roundtrip",
      displayName: "工作区往返成员",
      password: USER_PASSWORD,
    });
    if (outsider.kind !== "account") throw new Error("fixture account creation failed");
    const payload = {
      kind: "revise-membership" as const,
      expectedVersion: "none" as const,
      membershipId: "workspace-roundtrip-member",
      accountId: outsider.resultRef.entityId,
      role: "operator" as const,
      spatialScopeRefs: [rootScopeRef!],
      status: "active" as const,
    };
    const denied = await workspace.execute({
      commandId: "workspace-no-create",
      idempotencyKey: "workspace-no-create",
      issuedAt: clock.now().toISOString(),
      projectId: "project-a",
      sessionToken: managerSessionToken!,
      payload,
    });
    expect(denied).toMatchObject({ kind: "failed", error: { code: "AUTHORIZATION_DENIED" } });
    const created = await access!.administerProject({
      ...payload,
      commandId: "workspace-member-original-create",
      idempotencyKey: "workspace-member-original-create",
      projectId: "project-a",
      authorizationContextRef: adminContext!,
    });
    expect(created.kind).toBe("membership");
    const read = await workspace.read({
      sessionToken: managerSessionToken!,
      payload: {
        kind: "memberships",
        queryId: "workspace-roundtrip-read",
        requestedAt: clock.now().toISOString(),
        projectId: "project-a",
        pageSize: 50,
      },
    });
    if (read.kind !== "succeeded" || read.result.kind !== "memberships")
      throw new Error("fixture membership read failed");
    const member = read.result.items.find(
      (item) => item.accountRef.entityId === outsider.resultRef.entityId,
    )!;
    expect(member).toBeDefined();
    const revisedPayload = {
      ...payload,
      expectedVersion: member.membershipRef,
      role: "operator" as const,
    };
    const revised = await workspace.execute({
      commandId: "workspace-member-revise",
      idempotencyKey: "workspace-member-revise",
      issuedAt: clock.now().toISOString(),
      projectId: "project-a",
      sessionToken: managerSessionToken!,
      payload: revisedPayload,
    });
    expect(revised).toMatchObject({ kind: "succeeded", result: { kind: "membership" } });
    const stale = await workspace.execute({
      commandId: "workspace-member-stale",
      idempotencyKey: "workspace-member-stale",
      issuedAt: clock.now().toISOString(),
      projectId: "project-a",
      sessionToken: managerSessionToken!,
      payload: revisedPayload,
    });
    expect(stale).toMatchObject({ kind: "failed", error: { code: "STALE_ACCESS_VERSION" } });

    const sourceVersionRef = {
      kind: "source-version" as const,
      reference: { entityId: "workspace-roundtrip-source", versionId: "1" },
    };
    await access!.administerProject({
      kind: "revise-source-access",
      commandId: "workspace-source-original-create",
      idempotencyKey: "workspace-source-original-create",
      projectId: "project-a",
      authorizationContextRef: managerRegistrationContext!.authorizationContextRef,
      expectedVersion: "none",
      sourceVersionRef,
      visibility: "project-shared",
      allowedAccountIds: [],
      registeredByAccountId: userAccountId!,
      spatialScopeRefs: [rootScopeRef!],
    });
    const source = await workspace.read({
      sessionToken: managerSessionToken!,
      payload: {
        kind: "source-access",
        queryId: "workspace-source-read",
        requestedAt: clock.now().toISOString(),
        projectId: "project-a",
        sourceVersionRef,
      },
    });
    if (source.kind !== "succeeded" || source.result.kind !== "source-access")
      throw new Error("fixture source read failed");
    const changed = await workspace.execute({
      commandId: "workspace-source-revise",
      idempotencyKey: "workspace-source-revise",
      projectId: "project-a",
      issuedAt: clock.now().toISOString(),
      sessionToken: managerSessionToken!,
      payload: {
        kind: "revise-source-access",
        expectedVersion: source.result.sourceGrantRef,
        sourceVersionRef,
        visibility: "restricted",
        allowedAccountIds: [userAccountId!],
        spatialScopeRefs: source.result.spatialScopeRefs,
      },
    });
    expect(changed).toMatchObject({ kind: "succeeded", result: { kind: "source-access" } });
  });

  it("issues and verifies the exact terminal failure evidence read capability", async () => {
    expect(managerSessionToken).toBeDefined();
    const readBranch = "agent-task.read-failure-evidence" as const;
    const issued = await access!.authorize({
      invocation: { kind: "human-session", sessionToken: managerSessionToken! },
      invocationId: "authorize-agent-task-read",
      projectId: "project-a",
      branch: readBranch,
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
    });
    expect(issued.context.grantedActions).toEqual(["read-project-business-facts"]);
    const verified = await access!.verify({
      authorizationContextRef: issued.contextRef,
      invocationId: "authorize-agent-task-read",
      projectId: "project-a",
      branch: readBranch,
      requestedSpatialScopeRefs: issued.context.spatialScopeRefs,
      requestedSourceVersionRefs: [],
    });
    expect(verified.context.grantedActions).toEqual(["read-project-business-facts"]);
    expect(verified.contextRef).toEqual(issued.contextRef);
    // 复验按请求分支重新判权：签发上下文只携带失败证据读动作，
    // 换成分支声明了其它动作的分支时缺一动作即拒绝。
    await expect(
      access!.verify({
        authorizationContextRef: issued.contextRef,
        invocationId: "authorize-agent-task-read",
        projectId: "project-a",
        branch: "agent-task.start-task",
        requestedSpatialScopeRefs: issued.context.spatialScopeRefs,
        requestedSourceVersionRefs: [],
      }),
    ).rejects.toMatchObject({ details: { code: "AUTHORIZATION_DENIED" } });
    // operator 持有读工程业务事实，失败证据读分支同样可签发。
    for (const role of ["reviewer", "field-responder", "business-viewer"] as const) {
      const roleIssued = await access!.authorize({
        invocation: { kind: "human-session", sessionToken: roleSessionTokens[role]! },
        invocationId: `authorize-agent-task-read-${role}`,
        projectId: "project-a",
        branch: readBranch,
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
      });
      expect(roleIssued.context.grantedActions).toEqual(["read-project-business-facts"]);
    }
  });

  it("cross-project, invalid scope graph, and concurrent revision boundaries", async () => {
    await access!.administerProject({
      kind: "open-project",
      projectId: "project-b",
      commandId: "command-open-project-b",
      idempotencyKey: "idem-open-project-b",
      expectedVersion: "none",
      authorizationContextRef: adminContext!,
      initialRiskManagerAccountId: userAccountId!,
    });
    const otherRoot = await fixture!.adminPool.query<{ scope_id: string; revision_id: string }>(
      "SELECT scope.scope_id, scope.current_revision_id AS revision_id FROM business.access_spatial_scopes scope WHERE scope.project_id = $1",
      ["project-b"],
    );
    projectBRootScopeId = otherRoot.rows[0]!.scope_id;
    await expect(
      access!.administerProject({
        kind: "create-spatial-scope",
        projectId: "project-a",
        commandId: "command-cross-project-scope",
        idempotencyKey: "idem-cross-project-scope",
        expectedVersion: "none",
        authorizationContextRef: managerRegistrationContext!.authorizationContextRef,
        scopeId: "scope-cross-project",
        parentScopeRef: {
          kind: "spatial-scope",
          reference: {
            entityId: otherRoot.rows[0]!.scope_id,
            versionId: otherRoot.rows[0]!.revision_id,
          },
        },
      }),
    ).rejects.toMatchObject({ details: { code: "AUTHORIZATION_DENIED" } });
    await expect(
      access!.administerProject({
        kind: "revise-spatial-scope",
        projectId: "project-a",
        commandId: "command-cycle-scope",
        idempotencyKey: "idem-cycle-scope",
        expectedVersion: { entityId: "scope-child", versionId: "1" },
        authorizationContextRef: managerRegistrationContext!.authorizationContextRef,
        scopeId: "scope-child",
        status: "active",
        parentScopeRef: childScopeRef,
      }),
    ).rejects.toMatchObject({ details: { code: "ACCESS_CONTRACT_INVALID" } });

    const reviewerRevision = await fixture!.adminPool.query<{ current_revision_id: string }>(
      "SELECT current_revision_id FROM business.project_memberships WHERE membership_id = 'membership-reviewer'",
    );
    const appPool = new Pool(fixture!.app);
    try {
      await expect(
        appPool.query(
          "INSERT INTO business.project_membership_revision_scopes (revision_id, project_id, scope_id) VALUES ($1, $2, $3)",
          [reviewerRevision.rows[0]!.current_revision_id, "project-b", projectBRootScopeId],
        ),
      ).rejects.toBeDefined();
    } finally {
      await appPool.end();
    }

    const concurrentResults = await Promise.allSettled([
      access!.administerProject({
        kind: "revise-membership",
        projectId: "project-a",
        commandId: "command-concurrent-membership-a",
        idempotencyKey: "idem-concurrent-membership-a",
        expectedVersion: { entityId: "membership-reviewer", versionId: "1" },
        authorizationContextRef: managerRegistrationContext!.authorizationContextRef,
        membershipId: "membership-reviewer",
        accountId: roleAccountIds.reviewer!,
        role: "operator",
        spatialScopeRefs: [rootScopeRef!],
        status: "active",
      }),
      access!.administerProject({
        kind: "revise-membership",
        projectId: "project-a",
        commandId: "command-concurrent-membership-b",
        idempotencyKey: "idem-concurrent-membership-b",
        expectedVersion: { entityId: "membership-reviewer", versionId: "1" },
        authorizationContextRef: managerRegistrationContext!.authorizationContextRef,
        membershipId: "membership-reviewer",
        accountId: roleAccountIds.reviewer!,
        role: "operator",
        spatialScopeRefs: [rootScopeRef!],
        status: "active",
      }),
    ]);
    expect(concurrentResults.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = concurrentResults.find((result) => result.status === "rejected");
    expect(rejected?.status === "rejected" ? rejected.reason : undefined).toMatchObject({
      details: { code: "STALE_ACCESS_VERSION" },
    });

    await access!.administerProject({
      kind: "revise-membership",
      projectId: "project-a",
      commandId: "command-promote-reviewer-manager",
      idempotencyKey: "idem-promote-reviewer-manager",
      expectedVersion: { entityId: "membership-reviewer", versionId: "2" },
      authorizationContextRef: managerRegistrationContext!.authorizationContextRef,
      membershipId: "membership-reviewer",
      accountId: roleAccountIds.reviewer!,
      role: "project-administrator",
      spatialScopeRefs: [rootScopeRef!],
      status: "active",
    });
    const materialRequest = {
      principal: { actorId: roleAccountIds.reviewer! },
      ownerScope: { kind: "project" as const, projectId: "project-a" },
      materialIds: [],
      requestedSpatialScopeRefs: [rootScopeRef!],
      invocationId: "material-admin",
      action: "manage-project" as const,
    };
    const maintenance = await access!.authorizeMaterialBusinessAction(materialRequest);
    expect(maintenance.context.grantedActions).toEqual(["manage-project"]);
    const originalManager = await fixture!.adminPool.query<{
      membership_id: string;
      revision_no: number;
    }>(
      "SELECT membership.membership_id, revision.revision_no FROM business.project_memberships membership JOIN business.project_membership_revisions revision ON revision.revision_id = membership.current_revision_id WHERE membership.project_id = 'project-a' AND membership.account_id = $1",
      [userAccountId],
    );
    const lastManagerRace = await Promise.allSettled([
      access!.administerProject({
        kind: "revise-membership",
        projectId: "project-a",
        commandId: "command-remove-original-manager",
        idempotencyKey: "idem-remove-original-manager",
        expectedVersion: {
          entityId: originalManager.rows[0]!.membership_id,
          versionId: String(originalManager.rows[0]!.revision_no),
        },
        authorizationContextRef: managerRegistrationContext!.authorizationContextRef,
        membershipId: originalManager.rows[0]!.membership_id,
        accountId: userAccountId!,
        role: "project-administrator",
        spatialScopeRefs: [rootScopeRef!],
        status: "removed",
      }),
      access!.administerProject({
        kind: "revise-membership",
        projectId: "project-a",
        commandId: "command-remove-promoted-manager",
        idempotencyKey: "idem-remove-promoted-manager",
        expectedVersion: { entityId: "membership-reviewer", versionId: "3" },
        authorizationContextRef: managerRegistrationContext!.authorizationContextRef,
        membershipId: "membership-reviewer",
        accountId: roleAccountIds.reviewer!,
        role: "project-administrator",
        spatialScopeRefs: [rootScopeRef!],
        status: "removed",
      }),
    ]);
    expect(lastManagerRace.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const membershipState = await fixture!.adminPool.query<{
      membership_id: string;
      account_id: string;
      revision_no: number;
      status: "active" | "removed";
    }>(
      "SELECT membership.membership_id, revision.account_id, revision.revision_no, revision.status FROM business.project_memberships membership JOIN business.project_membership_revisions revision ON revision.revision_id = membership.current_revision_id WHERE membership.project_id = 'project-a' AND membership.membership_id = ANY($1::text[])",
      [[originalManager.rows[0]!.membership_id, "membership-reviewer"]],
    );
    const originalState = membershipState.rows.find((row) => row.account_id === userAccountId)!;
    if (originalState.status === "removed") {
      await access!.administerProject({
        kind: "revise-membership",
        projectId: "project-a",
        commandId: "command-restore-original-manager",
        idempotencyKey: "idem-restore-original-manager",
        expectedVersion: {
          entityId: originalState.membership_id,
          versionId: String(originalState.revision_no),
        },
        authorizationContextRef: adminContext!,
        membershipId: originalState.membership_id,
        accountId: userAccountId!,
        role: "project-administrator",
        spatialScopeRefs: [rootScopeRef!],
        status: "active",
      });
    }
    const reviewerState = membershipState.rows.find(
      (row) => row.account_id === roleAccountIds.reviewer,
    )!;
    await access!.administerProject({
      kind: "revise-membership",
      projectId: "project-a",
      commandId: "command-restore-reviewer-role",
      idempotencyKey: "idem-restore-reviewer-role",
      expectedVersion: {
        entityId: reviewerState.membership_id,
        versionId: String(reviewerState.revision_no),
      },
      authorizationContextRef: adminContext!,
      membershipId: reviewerState.membership_id,
      accountId: roleAccountIds.reviewer!,
      role: "operator",
      spatialScopeRefs: [rootScopeRef!],
      status: "active",
    });
    const denied = { details: { code: "AUTHORIZATION_DENIED" } };
    await expect(
      access!.verifyMaterialAccessDecision(maintenance, "revoked"),
    ).rejects.toMatchObject(denied);
    for (const actorId of [roleAccountIds.reviewer!, "account-admin"]) {
      await expect(
        access!.authorizeMaterialBusinessAction({
          ...materialRequest,
          principal: { actorId },
        }),
      ).rejects.toMatchObject(denied);
    }
    await expect(
      access!.authorizeMaterialBusinessAction({
        ...materialRequest,
        action: "register-source-and-monitoring",
      }),
    ).resolves.toMatchObject({ context: { grantedActions: ["register-source-and-monitoring"] } });
  });

  it("source access, default restriction, derived intersection, and redacted projection", async () => {
    expect(managerRegistrationContext).toBeDefined();
    expect(rootScopeRef).toBeDefined();
    const sourceOne = {
      kind: "source-version" as const,
      reference: { entityId: "source-a", versionId: "1" },
    };
    const sourceTwo = {
      kind: "source-version" as const,
      reference: { entityId: "source-b", versionId: "1" },
    };
    const sourceDefault = {
      kind: "source-version" as const,
      reference: { entityId: "source-default", versionId: "1" },
    };
    const sourceCreated = await access!.administerProject({
      kind: "revise-source-access",
      projectId: "project-a",
      commandId: "command-source-one",
      idempotencyKey: "idem-source-one",
      expectedVersion: "none",
      authorizationContextRef: managerRegistrationContext!.authorizationContextRef,
      sourceVersionRef: sourceOne,
      visibility: "restricted",
      allowedAccountIds: [roleAccountIds["business-viewer"]!],
      spatialScopeRefs: [rootScopeRef!],
      registeredByAccountId: roleAccountIds["business-viewer"]!,
    });
    sourceGrantId = sourceCreated.resultRef.entityId;
    const shared = { ...sourceOne, reference: { entityId: "shared-basis", versionId: "1" } };
    const viewer = roleAccountIds["business-viewer"]!;
    await access!.administerProject({
      kind: "revise-source-access",
      projectId: "project-a",
      commandId: "shared-basis",
      idempotencyKey: "shared-basis",
      expectedVersion: "none",
      authorizationContextRef: managerRegistrationContext!.authorizationContextRef,
      sourceVersionRef: shared,
      visibility: "restricted",
      allowedAccountIds: [viewer, roleAccountIds.child!],
      spatialScopeRefs: [rootScopeRef!, childScopeRef!],
      registeredByAccountId: viewer,
    });
    for (const actorId of [viewer, roleAccountIds.child!, roleAccountIds["field-responder"]!]) {
      const { context } = await access!.authorizeBusinessAction({
        actorId,
        projectId: "project-a",
        branch: "knowledge-modeling.hybrid-evidence",
        actions: ["start-identification"],
        invocationId: `shared-basis-${actorId}`,
        requestedSpatialScopeRefs: [childScopeRef!],
        requestedSourceVersionRefs: [],
      });
      expect(
        await access!.filterVisibleSources!({
          authorization: context,
          sourceVersionRefs: [shared, sourceOne],
        }),
      ).toEqual(actorId === viewer ? [shared] : []);
    }
    const viewerEvidence = await access!.authorize({
      invocation: { kind: "human-session", sessionToken: roleSessionTokens["business-viewer"]! },
      invocationId: "authorize-viewer-source-one",
      projectId: "project-a",
      branch: "engineering-data.evidence-access",
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [sourceOne],
    });
    expect(viewerEvidence.context.sourceAccessGrantRefs).toHaveLength(1);
    const responderProjection = await access!.authorize({
      invocation: { kind: "human-session", sessionToken: roleSessionTokens["field-responder"]! },
      invocationId: "authorize-responder-source-one-projection",
      projectId: "project-a",
      branch: "projection.query",
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [sourceOne],
    });
    expect(responderProjection.redacted).toBe(true);
    expect(responderProjection.context.sourceAccessGrantRefs).toHaveLength(0);
    // 合成事件经真实触发器登记；用真实 C06 验证空授权不能扩大、逐事件签发可读及脱敏拒绝。
    const workflowRunRef = {
      kind: "workflow-run" as const,
      reference: { entityId: "run-sse-source-access", versionId: "1" },
    };
    const event = {
      eventId: "event-sse-source-access",
      eventVersion: 1 as const,
      projectId: "project-a",
      aggregateRef: workflowRunRef,
      authorizationContextRef: viewerEvidence.context.authorizationContextRef,
    };
    await persistRunEvent(event);
    const sseRuntime = createPostgresRuntime(fixture!.app, "riskflow_app");
    try {
      const reader = createPostgresRunEventReaderV1({ db: sseRuntime.db, access: access! });
      let signed = 0;
      const subscribe = async (sessionToken: string, perEvent: boolean) => {
        const queryId = `sse-base-${++signed}`;
        const base = await access!.authorize({
          invocation: { kind: "human-session", sessionToken },
          invocationId: queryId,
          projectId: "project-a",
          branch: "projection.subscribe",
          requestedSpatialScopeRefs: [],
          requestedSourceVersionRefs: [],
        });
        const request = {
          queryId,
          projectId: "project-a",
          actorId: base.context.actorId,
          requestedAt: clock.now().toISOString(),
          authorization: base.context,
          kind: "subscribe" as const,
          payload: { workflowRunRef },
        };
        if (!perEvent) return reader.subscribe(request);
        return reader.subscribeWithSourceAuthorization(request, async (scope) => {
          const queryId = `sse-event-${++signed}`;
          const authorized = await access!.authorize({
            invocation: { kind: "human-session", sessionToken },
            invocationId: queryId,
            projectId: "project-a",
            branch: "projection.subscribe",
            requestedSpatialScopeRefs: [...scope.spatialScopeRefs],
            requestedSourceVersionRefs: [...scope.sourceVersionRefs],
          });
          return { queryId, authorization: authorized.context };
        });
      };
      await expect(subscribe(roleSessionTokens["business-viewer"]!, false)).resolves.toMatchObject({
        kind: "succeeded",
      });
      await expect(subscribe(roleSessionTokens["business-viewer"]!, true)).resolves.toEqual({
        kind: "succeeded",
        result: { eventRefs: [{ kind: "domain-event", eventId: event.eventId, eventVersion: 1 }] },
      });
      await expect(subscribe(roleSessionTokens["field-responder"]!, true)).resolves.toMatchObject({
        kind: "failed",
        error: { code: "AUTHORIZATION_DENIED" },
      });
    } finally {
      await sseRuntime.close();
    }
    await expect(
      access!.authorize({
        invocation: { kind: "human-session", sessionToken: roleSessionTokens["field-responder"]! },
        invocationId: "authorize-responder-source-one-body",
        projectId: "project-a",
        branch: "engineering-data.evidence-access",
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [sourceOne],
      }),
    ).rejects.toMatchObject({ details: { code: "AUTHORIZATION_DENIED" } });

    await access!
      .administerProject({
        kind: "revise-source-access",
        projectId: "project-a",
        commandId: "command-source-two",
        idempotencyKey: "idem-source-two",
        expectedVersion: "none",
        authorizationContextRef: managerRegistrationContext!.authorizationContextRef,
        sourceVersionRef: sourceTwo,
        visibility: "restricted",
        allowedAccountIds: [userAccountId!],
        spatialScopeRefs: [rootScopeRef!],
        registeredByAccountId: userAccountId!,
      })
      .then((result) => {
        sourceTwoGrantId = result.resultRef.entityId;
      });
    const derivedProjection = await access!.authorize({
      invocation: { kind: "human-session", sessionToken: roleSessionTokens["business-viewer"]! },
      invocationId: "authorize-viewer-derived-projection",
      projectId: "project-a",
      branch: "projection.query",
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [sourceOne, sourceTwo],
    });
    expect(derivedProjection.redacted).toBe(true);
    expect(derivedProjection.context.sourceAccessGrantRefs).toHaveLength(0);
    const redactedExport = await access!.authorize({
      invocation: { kind: "human-session", sessionToken: roleSessionTokens["business-viewer"]! },
      invocationId: "authorize-viewer-redacted-export",
      projectId: "project-a",
      branch: "projection.export",
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [sourceTwo],
    });
    expect(redactedExport.redacted).toBe(true);
    expect(redactedExport.context.sourceAccessGrantRefs).toHaveLength(0);
    const sourceTwoRevision = await fixture!.adminPool.query<{ current_revision_id: string }>(
      "SELECT current_revision_id FROM business.source_access_policies WHERE source_access_grant_id = $1",
      [sourceTwoGrantId],
    );
    const appPool = new Pool(fixture!.app);
    try {
      await expect(
        appPool.query(
          "INSERT INTO business.source_access_policy_revision_scopes (revision_id, project_id, scope_id) VALUES ($1, $2, $3)",
          [sourceTwoRevision.rows[0]!.current_revision_id, "project-b", projectBRootScopeId],
        ),
      ).rejects.toBeDefined();
    } finally {
      await appPool.end();
    }
    await access!.administerProject({
      kind: "revise-source-access",
      projectId: "project-a",
      commandId: "command-source-default",
      idempotencyKey: "idem-source-default",
      expectedVersion: "none",
      authorizationContextRef: managerRegistrationContext!.authorizationContextRef,
      sourceVersionRef: sourceDefault,
      visibility: "restricted",
      allowedAccountIds: [],
      spatialScopeRefs: [],
      registeredByAccountId: roleAccountIds["business-viewer"]!,
    });
    const defaultSource = await access!.authorize({
      invocation: { kind: "human-session", sessionToken: roleSessionTokens["business-viewer"]! },
      invocationId: "authorize-viewer-default-source",
      projectId: "project-a",
      branch: "engineering-data.evidence-access",
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [sourceDefault],
    });
    expect(defaultSource.context.sourceAccessGrantRefs).toHaveLength(1);
    const grantInput = {
      actorId: defaultSource.context.actorId,
      projectId: "project-a",
      branch: "engineering-data.evidence-access" as const,
      actions: ["read-source-content-and-originals"] as const,
      invocationId: "artifact-grant-current-read",
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
      requestedSourceAccessGrantRefs: defaultSource.context.sourceAccessGrantRefs,
    };
    expect(
      (await access!.authorizeBusinessAction(grantInput)).context.sourceAccessGrantRefs,
    ).toEqual(defaultSource.context.sourceAccessGrantRefs);
    expect(
      (
        await access!.verifyDeploymentContext({
          actorId: grantInput.actorId,
          projectId: grantInput.projectId,
          requestedSpatialScopeRefs: [],
          requestedSourceVersionRefs: [],
          requestedSourceAccessGrantRefs: grantInput.requestedSourceAccessGrantRefs,
          authorizationContextRef: defaultSource.contextRef,
          requiredActions: ["read-source-content-and-originals"],
          requestedAt: clock.now().toISOString(),
        })
      ).context.sourceAccessGrantRefs,
    ).toEqual(defaultSource.context.sourceAccessGrantRefs);
    for (const changed of [
      { ...grantInput, projectId: "project-b" },
      {
        ...grantInput,
        requestedSourceAccessGrantRefs: [
          {
            kind: "source-access-grant" as const,
            reference: { entityId: "unknown-grant", versionId: "1" },
          },
        ],
      },
    ])
      await expect(access!.authorizeBusinessAction(changed)).rejects.toThrow();
    await expect(
      access!.administerProject({
        kind: "revise-source-access",
        projectId: "project-a",
        commandId: "command-source-shared-accounts",
        idempotencyKey: "idem-source-shared-accounts",
        expectedVersion: "none",
        authorizationContextRef: managerRegistrationContext!.authorizationContextRef,
        sourceVersionRef: {
          kind: "source-version",
          reference: { entityId: "source-invalid", versionId: "1" },
        },
        visibility: "project-shared",
        allowedAccountIds: [roleAccountIds["business-viewer"]!],
        spatialScopeRefs: [rootScopeRef!],
        registeredByAccountId: userAccountId!,
      }),
    ).rejects.toMatchObject({ details: { code: "ACCESS_CONTRACT_INVALID" } });

    viewerProjectionDecision = await access!.authorize({
      invocation: { kind: "human-session", sessionToken: roleSessionTokens["business-viewer"]! },
      invocationId: "authorize-viewer-source-one-projection-before-shrink",
      projectId: "project-a",
      branch: "projection.query",
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [sourceOne],
    });
    expect(viewerProjectionDecision.redacted).toBe(false);
    const currentViewer = await access!.authorize({
      invocation: { kind: "human-session", sessionToken: roleSessionTokens["business-viewer"]! },
      invocationId: "search-visible-before-source-shrink",
      projectId: "project-a",
      branch: "projection.search",
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
    });
    const readVisibility = async () => {
      const runtime = createPostgresRuntime(fixture!.app);
      try {
        const sources = await access!.workspaceVisibility(
          currentViewer.context,
          "projection.search",
        );
        const registered = await access!.registeredResourceVisibility(
          currentViewer.context,
          "projection.search",
        );
        const result = await sql<{ source: boolean; registered: boolean }>`SELECT
          ${sources(sql`${JSON.stringify([sourceOne])}::jsonb`, sql`'[]'::jsonb`)} AS source,
          ${registered(sql`${JSON.stringify(viewerProjectionDecision!.context.authorizationContextRef)}::jsonb`)} AS registered
        `.execute(runtime.db);
        return result.rows[0];
      } finally {
        await runtime.close();
      }
    };
    expect(await readVisibility()).toEqual({ source: true, registered: true });
    await access!.administerProject({
      kind: "revise-source-access",
      projectId: "project-a",
      commandId: "command-source-one-shrink",
      idempotencyKey: "idem-source-one-shrink",
      expectedVersion: { entityId: sourceGrantId!, versionId: "1" },
      authorizationContextRef: managerRegistrationContext!.authorizationContextRef,
      sourceVersionRef: sourceOne,
      visibility: "restricted",
      allowedAccountIds: [userAccountId!],
      spatialScopeRefs: [rootScopeRef!],
      registeredByAccountId: userAccountId!,
    });
    expect(await readVisibility()).toEqual({ source: false, registered: false });
    const narrowed = await access!.verify({
      authorizationContextRef: viewerProjectionDecision.contextRef,
      invocationId: "authorize-viewer-source-one-projection-before-shrink",
      projectId: "project-a",
      branch: "projection.query",
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
    });
    expect(narrowed.redacted).toBe(true);
    expect(narrowed.context.sourceAccessGrantRefs).toHaveLength(0);
    await expect(
      access!.authorizeBusinessAction({
        ...grantInput,
        invocationId: "artifact-grant-after-revocation",
        requestedSourceAccessGrantRefs: viewerEvidence.context.sourceAccessGrantRefs,
      }),
    ).rejects.toMatchObject({ details: { code: "AUTHORIZATION_DENIED" } });
    await expect(
      access!.verify({
        authorizationContextRef: viewerEvidence.contextRef,
        invocationId: "authorize-viewer-source-one",
        projectId: "project-a",
        branch: "engineering-data.evidence-access",
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
      }),
    ).rejects.toMatchObject({ details: { code: "AUTHORIZATION_DENIED" } });
    await expect(
      access!.verifyDeploymentContext({
        authorizationContextRef: viewerEvidence.contextRef,
        projectId: viewerEvidence.context.projectId,
        actorId: viewerEvidence.context.actorId,
        requiredActions: viewerEvidence.context.grantedActions,
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [sourceOne],
        requestedAt: "2030-01-01T00:00:00.000Z",
      }),
    ).rejects.toMatchObject({ details: { code: "AUTHORIZATION_DENIED" } });
    expect(sourceTwoGrantId).toBeDefined();
  });

  it("任务跨旧有效期继续，读取和提交仍检查当前账号与冻结范围", async () => {
    const admission = await access!.authorize({
      invocation: { kind: "human-session", sessionToken: managerSessionToken! },
      invocationId: "task-admission-expiry",
      projectId: "project-a",
      branch: "agent-task.start-task",
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
    });
    const versionRef = { entityId: "task-policy", versionId: "1" };
    const documentAdmission = await access!.authorize({
      invocation: { kind: "human-session", sessionToken: managerSessionToken! },
      invocationId: "task-document-admission",
      projectId: "project-a",
      branch: "engineering-data.source-segments",
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
    });
    const taskRef = {
      kind: "agent-task" as const,
      reference: { entityId: "leased-task", versionId: "1" },
      taskType: "data-cleaning" as const,
      triggerMode: "embedded" as const,
      modelDeploymentRef: versionRef,
      promptTemplateRef: versionRef,
      toolPolicyRef: versionRef,
      budgetPolicyRef: versionRef,
      incrementSchemaRef: versionRef,
      validationPolicyRef: versionRef,
    };
    let task = {
      envelope: {
        agentTaskRef: taskRef,
        authorization: admission.context,
        frozenAuthorization: agentAuthorizationBoundaryFromContext(
          admission.context,
          admission.context.decidedAt,
        ),
        projectId: "project-a",
        actorId: admission.context.actorId,
        parentRunRef: {
          kind: "workflow-run",
          reference: { entityId: "task-parent", versionId: "1" },
        },
      },
    } as unknown as AgentTaskSnapshotV1;
    let taskNow = clock.now();
    const advance = () => {
      taskNow = new Date(taskNow.getTime() + 5 * 60 * 1000 + 1);
    };
    const authority = createPostgresLocalIdentityAccess({
      ...connection(),
      now: () => taskNow,
      registeredTaskReader: async () => task,
    });
    const input = {
      taskRef,
      actions: ["manage-assistant-task"] as const,
      causalRunRef: task.envelope.parentRunRef,
      projectId: admission.context.projectId,
      actorId: admission.context.actorId,
      branch: "agent-task.start-task" as const,
      invocationId: "task-action-current",
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
    };
    try {
      advance();
      await expect(
        authority.verify({
          authorizationContextRef: admission.contextRef,
          invocationId: "task-admission-expiry",
          projectId: "project-a",
          branch: input.branch,
          requestedSpatialScopeRefs: [],
          requestedSourceVersionRefs: [],
        }),
      ).resolves.toMatchObject({ redacted: false });
      const decision = await authority.authorizeBusinessAction(input);
      expect(decision.context.invocation).toEqual({ kind: "agent-task", agentTaskRef: taskRef });
      expect(decision.context.causalRunRef).toEqual(task.envelope.parentRunRef);
      expect(decision.context.authorizationContextRef).not.toEqual(admission.contextRef);
      const documentDecision = await authority.authorizeBusinessAction({
        ...input,
        branch: "engineering-data.source-segments",
        actions: ["read-source-content-and-originals"],
        invocationId: "task-document-action-current",
      });
      expect(documentDecision.context.grantedActions).toEqual(
        documentAdmission.context.grantedActions,
      );
      await expect(
        authority.authorizeBusinessAction({
          ...input,
          requestedSourceAccessGrantRefs: [
            {
              kind: "source-access-grant",
              reference: { entityId: sourceGrantId!, versionId: "1" },
            },
          ],
        }),
      ).rejects.toMatchObject({ details: { code: "AUTHORIZATION_DENIED" } });
      await expect(
        authority.verify({
          authorizationContextRef: decision.contextRef,
          invocationId: "task-action-current",
          projectId: "project-a",
          branch: input.branch,
          requestedSpatialScopeRefs: [],
          requestedSourceVersionRefs: [],
        }),
      ).resolves.toMatchObject({ redacted: false });
      for (const changed of [
        { ...input, projectId: "project-b" },
        { ...input, actorId: "wrong-actor" },
        {
          ...input,
          requestedSourceVersionRefs: [
            {
              kind: "source-version" as const,
              reference: { entityId: "not-frozen", versionId: "1" },
            },
          ],
        },
      ])
        await expect(authority.authorizeBusinessAction(changed)).rejects.toThrow();
      task = { ...task, envelope: { ...task.envelope, actorId: "other-account" } };
      await expect(authority.authorizeBusinessAction(input)).rejects.toThrow();
      await expect(
        authority.verify({
          authorizationContextRef: decision.contextRef,
          invocationId: "task-reuse-after-owner-change",
          projectId: "project-a",
          branch: input.branch,
          requestedSpatialScopeRefs: [],
          requestedSourceVersionRefs: [],
        }),
      ).rejects.toThrow();
      task = { ...task, envelope: { ...task.envelope, actorId: admission.context.actorId } };
      await fixture!.adminPool.query(
        "UPDATE business.local_accounts SET status = 'disabled' WHERE account_id = $1",
        [admission.context.actorId],
      );
      try {
        await expect(
          authority.authorizeBusinessAction({ ...input, invocationId: "task-security-revoked" }),
        ).rejects.toBeDefined();
      } finally {
        await fixture!.adminPool.query(
          "UPDATE business.local_accounts SET status = 'active' WHERE account_id = $1",
          [admission.context.actorId],
        );
      }
      await fixture!.adminPool.query(
        "REVOKE INSERT ON business.security_audit_events FROM riskflow_app",
      );
      try {
        await expect(
          authority.authorizeBusinessAction({ ...input, invocationId: "task-audit-failure" }),
        ).rejects.toThrow();
      } finally {
        await fixture!.adminPool.query(
          "GRANT INSERT ON business.security_audit_events TO riskflow_app",
        );
      }
      advance();
      await expect(
        authority.verify({
          authorizationContextRef: decision.contextRef,
          invocationId: "task-action-current",
          projectId: "project-a",
          branch: input.branch,
          requestedSpatialScopeRefs: [],
          requestedSourceVersionRefs: [],
        }),
      ).resolves.toMatchObject({ redacted: false });
    } finally {
      await authority.close();
    }
  });

  it("throttle, reset clearing, tamper rejection, and non-enumeration", async () => {
    const unknown = access!.login({
      kind: "login",
      loginAttemptId: "login-unknown-account",
      loginName: "unknown001",
      password: "wrong-password-v1",
    });
    const unknownError = await unknown.catch((error: unknown) => error);
    const wrong = await access!
      .login({
        kind: "login",
        loginAttemptId: "login-user-wrong-password",
        loginName: "user001",
        password: "wrong-password-v1",
      })
      .catch((error: unknown) => error);
    expect(unknownError).toMatchObject({ details: { code: "AUTHENTICATION_REJECTED" } });
    expect(wrong).toMatchObject({ details: { code: "AUTHENTICATION_REJECTED" } });

    for (let attempt = 1; attempt <= 5; attempt += 1) {
      await expect(
        access!.login({
          kind: "login",
          loginAttemptId: `login-throttle-${attempt}`,
          loginName: "throttle001",
          password: "wrong-password-v1",
        }),
      ).rejects.toMatchObject({ details: { code: "AUTHENTICATION_REJECTED" } });
    }
    await expect(
      access!.login({
        kind: "login",
        loginAttemptId: "login-throttle-locked",
        loginName: "throttle001",
        password: THROTTLE_PASSWORD,
      }),
    ).rejects.toMatchObject({ details: { code: "AUTHENTICATION_REJECTED" } });
    await access!.administerIdentity({
      kind: "reset-password",
      commandId: "command-reset-throttle",
      idempotencyKey: "idem-reset-throttle",
      expectedVersion: { entityId: roleAccountIds.throttle!, versionId: "1" },
      authorizationContextRef: adminContext!,
      accountId: roleAccountIds.throttle!,
      password: THROTTLE_PASSWORD,
    });
    const unlocked = await access!.login({
      kind: "login",
      loginAttemptId: "login-throttle-unlocked",
      loginName: "throttle001",
      password: THROTTLE_PASSWORD,
    });
    expect(unlocked.restricted).toBe(true);
    await expect(
      access!.authorize({
        invocation: { kind: "human-session", sessionToken: unlocked.sessionToken },
        invocationId: "authorize-restricted-before-change",
        projectId: "project-a",
        branch: "projection.query",
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
      }),
    ).rejects.toMatchObject({ details: { code: "PASSWORD_CHANGE_REQUIRED" } });

    const tampered =
      roleSessionTokens.reviewer!.slice(0, -1) +
      (roleSessionTokens.reviewer!.endsWith("A") ? "B" : "A");
    await expect(
      access!.authorize({
        invocation: { kind: "human-session", sessionToken: tampered },
        invocationId: "authorize-tampered-token",
        projectId: "project-a",
        branch: "projection.query",
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
      }),
    ).rejects.toMatchObject({ details: { code: "SESSION_REVOKED" } });
    const managerRefresh = await access!.login({
      kind: "login",
      loginAttemptId: "login-manager-refresh",
      loginName: "user001",
      password: USER_PASSWORD_CHANGED,
    });
    managerSessionToken = managerRefresh.sessionToken;
  }, 30_000);

  it("login|session|password change|throttle", async () => {
    const userLogin = await access!.login({
      kind: "login",
      loginAttemptId: "login-user-1",
      loginName: "USER001",
      password: USER_PASSWORD_CHANGED,
    });
    expect(userLogin.restricted).toBe(false);
    const replay = await access!.login({
      kind: "login",
      loginAttemptId: "login-user-1",
      loginName: "user001",
      password: USER_PASSWORD_CHANGED,
    });
    expect(replay.sessionToken).toBe(userLogin.sessionToken);
    await expect(
      access!.login({
        kind: "login",
        loginAttemptId: "login-user-1",
        loginName: "user001",
        password: "incorrect-password-v1",
      }),
    ).rejects.toMatchObject({ details: { code: "AUTHENTICATION_REJECTED" } });
    const userChanged = await access!.changePassword({
      kind: "change-password",
      sessionToken: userLogin.sessionToken,
      newPassword: USER_PASSWORD_CHANGED,
    });
    managerSessionToken = userChanged.sessionToken;
    expect(userChanged.restricted).toBe(false);
    await access!.logout({ kind: "logout", sessionToken: userChanged.sessionToken });
    await expect(
      access!.authorize({
        invocation: { kind: "human-session", sessionToken: userChanged.sessionToken },
        invocationId: "auth-after-logout",
        projectId: "project-missing",
        branch: "projection.query",
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
      }),
    ).rejects.toMatchObject({ details: { code: "SESSION_REVOKED" } });
    const managerRefresh = await access!.login({
      kind: "login",
      loginAttemptId: "login-manager-refresh-after-logout",
      loginName: "user001",
      password: USER_PASSWORD_CHANGED,
    });
    managerSessionToken = managerRefresh.sessionToken;
  });

  it("audit closure, sensitive-field filtering, and transactional rollback", async () => {
    await expect(
      bootstrapInitialSystemAdministrator({
        connection: fixture!.migrator,
        loginName: "second-admin",
        displayName: "Second administrator",
        password: "second-admin-password-v1",
        accountId: "account-second-admin",
        now: clock.now,
      }),
    ).rejects.toMatchObject({ details: { code: "ACCESS_TERMINAL_FAILURE" } });

    const auditText = await fixture!.adminPool.query<{ value: string }>(
      "SELECT coalesce(string_agg(concat_ws('|', event_kind, outcome, reason_code, subject_ref, project_ref, request_ref, context_ref::text, diagnostic_ref::text), E'\\n'), '') AS value FROM business.security_audit_events",
    );
    const receiptText = await fixture!.adminPool.query<{ value: string }>(
      "SELECT coalesce(string_agg(payload_sha256 || ':' || coalesce(result_ref::text, ''), E'\\n'), '') AS value FROM business.command_receipts",
    );
    expect(auditText.rows[0]!.value).not.toContain(ADMIN_PASSWORD);
    expect(auditText.rows[0]!.value).not.toContain(USER_PASSWORD);
    expect(auditText.rows[0]!.value).not.toContain(USER_PASSWORD_CHANGED);
    expect(auditText.rows[0]!.value).not.toContain("v1.");
    expect(receiptText.rows[0]!.value).not.toContain(USER_PASSWORD);

    await fixture!.adminPool.query("REVOKE INSERT ON TABLE audit.entries FROM riskflow_app");
    await expect(
      access!.administerIdentity({
        kind: "create-account",
        commandId: "command-audit-rollback-account",
        idempotencyKey: "idem-audit-rollback-account",
        expectedVersion: "none",
        authorizationContextRef: adminContext!,
        loginName: "rollback001",
        displayName: "Rollback account",
        password: "rollback-password-v1",
      }),
    ).rejects.toMatchObject({ details: { code: "ACCESS_TERMINAL_FAILURE" } });
    await fixture!.adminPool.query("GRANT INSERT ON TABLE audit.entries TO riskflow_app");
    const rolledBackAccount = await fixture!.adminPool.query<{ account_id: string }>(
      "SELECT account_id FROM business.local_accounts WHERE login_name = 'rollback001'",
    );
    expect(rolledBackAccount.rows).toHaveLength(0);
    await expect(
      access!.administerIdentity({
        kind: "create-account",
        commandId: "command-audit-rollback-account",
        idempotencyKey: "idem-audit-rollback-account",
        expectedVersion: "none",
        authorizationContextRef: adminContext!,
        loginName: "rollback001",
        displayName: "Rollback account",
        password: "rollback-password-v1",
      }),
    ).resolves.toMatchObject({ kind: "account" });

    const beforeContexts = await fixture!.adminPool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM business.authorization_contexts",
    );
    await fixture!.adminPool.query(
      "REVOKE INSERT ON TABLE business.security_audit_events FROM riskflow_app",
    );
    await expect(
      access!.authorize({
        invocation: { kind: "human-session", sessionToken: managerSessionToken! },
        invocationId: "authorize-audit-write-failure",
        projectId: "project-a",
        branch: "projection.query",
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
      }),
    ).rejects.toMatchObject({ details: { code: "ACCESS_TERMINAL_FAILURE" } });
    await fixture!.adminPool.query(
      "GRANT INSERT ON TABLE business.security_audit_events TO riskflow_app",
    );
    const afterContexts = await fixture!.adminPool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM business.authorization_contexts",
    );
    expect(afterContexts.rows[0]!.count).toBe(beforeContexts.rows[0]!.count);
  });

  it("authorization performance", async () => {
    let sessionToken = managerSessionToken;
    let projectId = "project-a";
    if (sessionToken === undefined) {
      projectId = "project-performance";
      const adminLogin = await access!.login({
        kind: "login",
        loginAttemptId: "login-performance-admin",
        loginName: "admin001",
        password: ADMIN_PASSWORD,
      });
      const adminChanged = await access!.changePassword({
        kind: "change-password",
        sessionToken: adminLogin.sessionToken,
        newPassword: "admin-performance-password-v1",
      });
      const performanceManager = await access!.administerIdentity({
        kind: "create-account",
        commandId: "command-create-performance-manager",
        idempotencyKey: "idem-create-performance-manager",
        expectedVersion: "none",
        authorizationContextRef: adminChanged.systemAdministrationContextRef!,
        loginName: "perform001",
        displayName: "Performance manager",
        password: "performance-manager-password-v1",
      });
      await access!.administerProject({
        kind: "open-project",
        projectId,
        commandId: "command-open-performance-project",
        idempotencyKey: "idem-open-performance-project",
        expectedVersion: "none",
        authorizationContextRef: adminChanged.systemAdministrationContextRef!,
        initialRiskManagerAccountId: performanceManager.resultRef.entityId,
      });
      const managerLogin = await access!.login({
        kind: "login",
        loginAttemptId: "login-performance-manager",
        loginName: "perform001",
        password: "performance-manager-password-v1",
      });
      sessionToken = (
        await access!.changePassword({
          kind: "change-password",
          sessionToken: managerLogin.sessionToken,
          newPassword: "performance-manager-changed-v1",
        })
      ).sessionToken;
    }
    for (let warmup = 0; warmup < 5; warmup += 1) {
      await access!.authorize({
        invocation: { kind: "human-session", sessionToken },
        invocationId: `authorize-performance-warmup-${warmup}`,
        projectId,
        branch: "projection.query",
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
      });
    }
    const durations: number[] = [];
    const decisions: string[] = [];
    for (let sample = 0; sample < 200; sample += 1) {
      const started = performance.now();
      const decision = await access!.authorize({
        invocation: { kind: "human-session", sessionToken },
        invocationId: `authorize-performance-${sample}`,
        projectId,
        branch: "projection.query",
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
      });
      durations.push(performance.now() - started);
      decisions.push(
        JSON.stringify({
          actions: decision.context.grantedActions,
          scopes: decision.context.spatialScopeRefs,
          sources: decision.context.sourceAccessGrantRefs,
        }),
      );
    }
    const sorted = [...durations].sort((left, right) => left - right);
    const p95 = sorted[Math.ceil(sorted.length * 0.95) - 1]!;
    expect(durations).toHaveLength(200);
    expect(new Set(decisions).size).toBe(1);
    expect(p95).toBeLessThanOrEqual(100);
  }, 180_000);

  it("session introspection reports token-free metadata without extending the deadline", async () => {
    const managerMetadata = await access!.readSession({
      kind: "introspect-session",
      sessionToken: managerSessionToken!,
    });
    // 自省只回报元数据：没有 token，也没有工程或系统管理授权上下文。
    expect(managerMetadata).not.toHaveProperty("sessionToken");
    expect(managerMetadata).not.toHaveProperty("systemAdministrationContextRef");
    expect(managerMetadata.sessionRef.entityId).toBeTruthy();
    expect(managerMetadata.accountRef.entityId).toBeTruthy();
    expect(managerMetadata.passwordChangeRequired).toBe(false);
    expect(managerMetadata.restricted).toBe(false);

    clock.advance(60 * 1000);
    const afterRead = await access!.readSession({
      kind: "introspect-session",
      sessionToken: managerSessionToken!,
    });
    expect(afterRead.expiresAt).toBe(managerMetadata.expiresAt);
  }, 180_000);

  it("session introspection keeps restricted sessions introspectable", async () => {
    const metadata = await access!.readSession({
      kind: "introspect-session",
      sessionToken: roleSessionTokens.child!,
    });
    // 自省不返回 token，标志来自同一账号事实。
    expect(metadata).not.toHaveProperty("sessionToken");
    expect(metadata).not.toHaveProperty("systemAdministrationContextRef");
    // 同一账号重新登录后的标志与自省完全一致，两条路径不各判一套受限状态。
    const fresh = await access!.login({
      kind: "login",
      loginAttemptId: "login-introspect-restricted",
      loginName: "child001",
      password: CHILD_PASSWORD,
    });
    expect(metadata.restricted).toBe(fresh.restricted);
    expect(metadata.passwordChangeRequired).toBe(fresh.passwordChangeRequired);
    // 受限会话下业务授权限制仍生效：自省通过不等于放行。
    const denial = access!.authorize({
      invocation: { kind: "human-session", sessionToken: fresh.sessionToken },
      invocationId: "authorize-restricted-after-introspect",
      projectId: "project-a",
      branch: "projection.query",
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
    });
    await (fresh.restricted
      ? expect(denial).rejects.toMatchObject({
          details: { code: "PASSWORD_CHANGE_REQUIRED" },
        })
      : expect(denial).resolves.toBeDefined());
    await access!.logout({ kind: "logout", sessionToken: fresh.sessionToken });
  }, 180_000);

  it("session introspection rejects revoked, disabled, and version-mismatched sessions", async () => {
    await expect(
      access!.readSession({ kind: "introspect-session", sessionToken: "not-a-session-token" }),
    ).rejects.toMatchObject({ details: { code: "SESSION_REVOKED" } });
    const revoked = await access!.login({
      kind: "login",
      loginAttemptId: "login-introspect-revoked",
      loginName: "user001",
      password: USER_PASSWORD_CHANGED,
    });
    await access!.logout({ kind: "logout", sessionToken: revoked.sessionToken });
    await expect(
      access!.readSession({
        kind: "introspect-session",
        sessionToken: revoked.sessionToken,
      }),
    ).rejects.toMatchObject({ details: { code: "SESSION_REVOKED" } });
    const keyAccess = createPostgresLocalIdentityAccess({
      ...fixture!.app,
      hmacKey: new Uint8Array(32).fill(9),
      keyVersion: "key-v-introspect",
      now: clock.now,
    });
    await expect(
      keyAccess.readSession({
        kind: "introspect-session",
        sessionToken: roleSessionTokens.reviewer!,
      }),
    ).rejects.toMatchObject({ details: { code: "SESSION_REVOKED" } });
    await keyAccess.close();
  }, 180_000);

  it("system administration identity and directory come from the current session", async () => {
    // 管理面只用服务端会话证明身份，不复用登录时签发的旧管理引用。
    // 重新登录取得当前会话；不改动管理员密码，因此不影响其它用例持有的安全修订。
    const adminLogin = await access!.login({
      kind: "login",
      loginAttemptId: "login-administration-admin",
      loginName: "admin001",
      password: ADMIN_CHANGED_PASSWORD,
    });
    expect(adminLogin.passwordChangeRequired).toBe(false);
    administrationSessionToken = adminLogin.sessionToken;
    const adminIdentity = await access!.systemAdministration.read({
      kind: "identity",
      schemaVersion: "1",
      queryId: "query-admin-identity",
      requestedAt: "2030-01-01T00:00:00.000Z",
      sessionToken: administrationSessionToken!,
    });
    expect(adminIdentity).toMatchObject({
      kind: "succeeded",
      result: { kind: "identity", isSystemAdministrator: true },
    });
    expect(
      adminIdentity.kind === "succeeded" && adminIdentity.result.kind === "identity"
        ? adminIdentity.result.allowedActions
        : [],
    ).toEqual([
      "create-account",
      "disable-account",
      "reset-password",
      "open-project",
      "suspend-project",
      "revise-membership",
      "revise-material-library-grant",
    ]);

    // 页大小是硬上界；游标是上一页最后一个账号标识，遍历整本目录必须恰好覆盖全部账号一次。
    const seenAccountRefs: string[] = [];
    const loginNames: string[] = [];
    let cursor: string | undefined;
    let pages = 0;
    do {
      const page = await access!.systemAdministration.read({
        kind: "accounts",
        schemaVersion: "1",
        queryId: `query-accounts-page-${pages}`,
        requestedAt: "2030-01-01T00:00:00.000Z",
        sessionToken: administrationSessionToken!,
        pageSize: 2,
        ...(cursor === undefined ? {} : { cursor }),
      });
      expect(page.kind).toBe("succeeded");
      if (page.kind !== "succeeded" || page.result.kind !== "accounts")
        throw new Error("expected account directory");
      expect(page.result.items.length).toBeLessThanOrEqual(2);
      seenAccountRefs.push(...page.result.items.map((item) => item.accountRef.entityId));
      loginNames.push(...page.result.items.map((item) => item.loginName));
      // 目录只投影显示身份、状态与当前版本，不含凭据派生值或会话 token。
      expect(JSON.stringify(page.result)).not.toContain(ADMIN_PASSWORD);
      expect(JSON.stringify(page.result)).not.toContain(administrationSessionToken!);
      cursor = page.result.nextCursor;
      pages += 1;
    } while (cursor !== undefined && pages < 50);
    expect(new Set(seenAccountRefs).size).toBe(seenAccountRefs.length);
    const allAccounts = await fixture!.adminPool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM business.local_accounts",
    );
    expect(seenAccountRefs).toHaveLength(Number(allAccounts.rows[0]!.count));
    expect(loginNames).toContain("admin001");
    expect(loginNames).toContain("user001");
    expect(seenAccountRefs).toContain(userAccountId!);
    const adminItem = await access!.systemAdministration.read({
      kind: "accounts",
      schemaVersion: "1",
      queryId: "query-accounts-admin-item",
      requestedAt: "2030-01-01T00:00:00.000Z",
      sessionToken: administrationSessionToken!,
    });
    if (adminItem.kind !== "succeeded" || adminItem.result.kind !== "accounts")
      throw new Error("expected account directory");
    expect(adminItem.result.items.find((item) => item.loginName === "admin001")).toMatchObject({
      displayName: "Initial administrator",
      status: "active",
      passwordChangeRequired: false,
    });

    const projects = await access!.systemAdministration.read({
      kind: "projects",
      schemaVersion: "1",
      queryId: "query-projects",
      requestedAt: "2030-01-01T00:00:00.000Z",
      sessionToken: administrationSessionToken!,
    });
    if (projects.kind !== "succeeded" || projects.result.kind !== "projects")
      throw new Error("expected project directory");
    expect(projects.result.items.map((item) => item.projectId)).toContain("project-a");
    const projectA = projects.result.items.find((item) => item.projectId === "project-a")!;
    expect(projectA.status).toBe("active");
    expect(projectA.name).toBe("广白演练工程");
    expect(projectA.rootScopeRef?.reference.entityId).toBe(rootScopeRef?.reference.entityId);

    const memberships = await access!.systemAdministration.read({
      kind: "memberships",
      schemaVersion: "1",
      queryId: "query-memberships",
      requestedAt: "2030-01-01T00:00:00.000Z",
      sessionToken: administrationSessionToken!,
      projectId: "project-a",
    });
    if (memberships.kind !== "succeeded" || memberships.result.kind !== "memberships")
      throw new Error("expected membership directory");
    // 管理员自己的工程成员身份不在此出现：管理面不授予工程业务角色。
    expect(
      memberships.result.items.map((item) => ({
        account: item.accountRef.entityId,
        role: item.role,
      })),
    ).toEqual(expect.arrayContaining([{ account: userAccountId, role: "project-administrator" }]));

    const scopes = await access!.systemAdministration.read({
      kind: "spatial-scopes",
      schemaVersion: "1",
      queryId: "query-scopes",
      requestedAt: "2030-01-01T00:00:00.000Z",
      sessionToken: administrationSessionToken!,
      projectId: "project-a",
    });
    if (scopes.kind !== "succeeded" || scopes.result.kind !== "spatial-scopes")
      throw new Error("expected scope directory");
    expect(scopes.result.items.map((item) => item.scopeRef.reference.entityId)).toContain(
      rootScopeRef?.reference.entityId,
    );
  }, 180_000);

  it("deployment project access uses the current administrator session and replays the original command", async () => {
    const command = {
      kind: "open-project" as const,
      projectId: "project-deployment-access",
      commandId: "deployment-project-open",
      idempotencyKey: "deployment-project-open",
      expectedVersion: "none" as const,
      initialRiskManagerAccountId: userAccountId!,
    };
    const opened = await access!.executeDeploymentProjectAccess({
      sessionToken: administrationSessionToken!,
      command,
    });
    expect(opened.kind).toBe("project");
    await expect(
      access!.executeDeploymentProjectAccess({
        sessionToken: administrationSessionToken!,
        command,
      }),
    ).resolves.toEqual(opened);

    const ordinarySession = await access!.login({
      kind: "login",
      loginAttemptId: "deployment-project-ordinary-login",
      loginName: "user001",
      password: USER_PASSWORD_CHANGED,
    });
    await expect(
      access!.executeDeploymentProjectAccess({
        sessionToken: ordinarySession.sessionToken,
        command: {
          ...command,
          commandId: "deployment-project-ordinary",
          idempotencyKey: "deployment-project-ordinary",
        },
      }),
    ).rejects.toMatchObject({ details: { code: "AUTHORIZATION_DENIED" } });

    await expect(
      access!.executeDeploymentProjectAccess({
        sessionToken: administrationSessionToken!,
        command: { ...command, authorizationContextRef: adminContext } as never,
      }),
    ).rejects.toMatchObject({ details: { code: "ACCESS_CONTRACT_INVALID" } });
    await expect(
      access!.executeDeploymentProjectAccess({
        sessionToken: administrationSessionToken!,
        command: { ...command, actorId: "account-admin" } as never,
      }),
    ).rejects.toMatchObject({ details: { code: "ACCESS_CONTRACT_INVALID" } });

    const revoked = await access!.login({
      kind: "login",
      loginAttemptId: "deployment-project-revoked-login",
      loginName: "admin001",
      password: ADMIN_CHANGED_PASSWORD,
    });
    await access!.logout({ kind: "logout", sessionToken: revoked.sessionToken });
    await expect(
      access!.executeDeploymentProjectAccess({
        sessionToken: revoked.sessionToken,
        command: {
          ...command,
          commandId: "deployment-project-revoked",
          idempotencyKey: "deployment-project-revoked",
        },
      }),
    ).rejects.toMatchObject({ details: { code: "SESSION_REVOKED" } });
  }, 180_000);

  it("system administration refuses directory and writes for non-administrator sessions", async () => {
    const userLogin = await access!.login({
      kind: "login",
      loginAttemptId: "login-user-administration",
      loginName: "user001",
      password: USER_PASSWORD_CHANGED,
    });
    const ordinarySessionToken = userLogin.sessionToken;
    const identity = await access!.systemAdministration.read({
      kind: "identity",
      schemaVersion: "1",
      queryId: "query-user-identity",
      requestedAt: "2030-01-01T00:00:00.000Z",
      sessionToken: ordinarySessionToken,
    });
    // 普通有效会话唯一能成功返回的读是 identity，且不披露管理员身份。
    expect(identity).toMatchObject({
      kind: "succeeded",
      result: { kind: "identity", isSystemAdministrator: false, allowedActions: [] },
    });
    // 目录与写入在读取目标之前就拒绝，因此无法用差异响应探测工程是否存在。
    for (const kind of ["accounts", "projects"] as const) {
      const denied = await access!.systemAdministration.read({
        kind,
        schemaVersion: "1",
        queryId: `query-user-${kind}`,
        requestedAt: "2030-01-01T00:00:00.000Z",
        sessionToken: ordinarySessionToken,
      });
      expect(denied).toMatchObject({ kind: "failed", error: { code: "AUTHORIZATION_DENIED" } });
    }
    const unknownProject = await access!.systemAdministration.read({
      kind: "memberships",
      schemaVersion: "1",
      queryId: "query-user-memberships-unknown",
      requestedAt: "2030-01-01T00:00:00.000Z",
      sessionToken: ordinarySessionToken,
      projectId: "project-does-not-exist",
    });
    const knownProject = await access!.systemAdministration.read({
      kind: "memberships",
      schemaVersion: "1",
      queryId: "query-user-memberships-known",
      requestedAt: "2030-01-01T00:00:00.000Z",
      sessionToken: ordinarySessionToken,
      projectId: "project-a",
    });
    expect(unknownProject).toEqual(knownProject);
    expect(unknownProject).toMatchObject({
      kind: "failed",
      error: { code: "AUTHORIZATION_DENIED" },
    });

    const deniedWrite = await access!.systemAdministration.execute({
      schemaVersion: "1",
      commandId: "command-user-disable",
      idempotencyKey: "idem-user-disable",
      issuedAt: "2030-01-01T00:00:00.000Z",
      sessionToken: ordinarySessionToken,
      payload: {
        kind: "disable-account",
        expectedVersion: "none",
        accountId: userAccountId!,
      },
    });
    expect(deniedWrite).toMatchObject({ kind: "failed", error: { code: "AUTHORIZATION_DENIED" } });

    // 客户端无法提交、覆盖或重放管理授权引用：载荷联合里根本没有这个字段。
    const forged = await access!.systemAdministration.execute({
      schemaVersion: "1",
      commandId: "command-user-forge-context",
      idempotencyKey: "idem-user-forge-context",
      issuedAt: "2030-01-01T00:00:00.000Z",
      sessionToken: ordinarySessionToken,
      payload: {
        kind: "disable-account",
        expectedVersion: "none",
        accountId: userAccountId!,
        authorizationContextRef: adminContext!,
      },
    } as never);
    expect(forged).toMatchObject({ kind: "failed", error: { code: "ACCESS_CONTRACT_INVALID" } });
    const stillActive = await fixture!.adminPool.query<{ status: string }>(
      "SELECT status FROM business.local_accounts WHERE account_id = $1",
      [userAccountId!],
    );
    expect(stillActive.rows[0]!.status).toBe("active");
    await access!.logout({ kind: "logout", sessionToken: ordinarySessionToken });
  }, 180_000);

  it("system administration executes the six original commands with version and audit boundaries", async () => {
    const envelope = (commandId: string) => ({
      schemaVersion: "1" as const,
      commandId,
      idempotencyKey: `idem-${commandId}`,
      issuedAt: "2030-01-01T00:00:00.000Z",
      sessionToken: administrationSessionToken!,
    });

    // 1) create-account：预期版本仍被强制，密码只存在于本次请求对象中。
    const created = await access!.systemAdministration.execute({
      ...envelope("command-administration-create"),
      payload: {
        kind: "create-account",
        expectedVersion: "none",
        loginName: "ops001",
        displayName: "Operations account",
        password: OPERATIONS_PASSWORD,
      },
    });
    expect(created.kind).toBe("succeeded");
    if (created.kind !== "succeeded") throw new Error("expected account creation");
    expect(created.result.kind).toBe("account");
    const operationsAccountId = created.result.resultRef.entityId;
    const replayed = await access!.systemAdministration.execute({
      ...envelope("command-administration-create"),
      payload: {
        kind: "create-account",
        expectedVersion: "none",
        loginName: "ops001",
        displayName: "Operations account",
        password: OPERATIONS_PASSWORD,
      },
    });
    // 幂等身份沿用原收据：重放返回同一引用，不产生第二个账号。
    expect(replayed).toEqual(created);
    const duplicateLogin = await fixture!.adminPool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM business.local_accounts WHERE login_name = 'ops001'",
    );
    expect(duplicateLogin.rows[0]!.count).toBe("1");

    // 2) reset-password：预期版本仍被强制。
    const staleReset = await access!.systemAdministration.execute({
      ...envelope("command-administration-reset-stale"),
      payload: {
        kind: "reset-password",
        expectedVersion: { entityId: operationsAccountId, versionId: "999" },
        accountId: operationsAccountId,
        password: OPERATIONS_PASSWORD_CHANGED,
      },
    });
    expect(staleReset).toMatchObject({ kind: "failed", error: { code: "STALE_ACCESS_VERSION" } });
    const accountDirectory = await access!.systemAdministration.read({
      kind: "accounts",
      schemaVersion: "1",
      queryId: "query-accounts-operations",
      requestedAt: "2030-01-01T00:00:00.000Z",
      sessionToken: administrationSessionToken!,
    });
    if (accountDirectory.kind !== "succeeded" || accountDirectory.result.kind !== "accounts")
      throw new Error("expected account directory");
    const operationsItem = accountDirectory.result.items.find(
      (item) => item.accountRef.entityId === operationsAccountId,
    )!;
    expect(operationsItem.passwordChangeRequired).toBe(true);
    const reset = await access!.systemAdministration.execute({
      ...envelope("command-administration-reset"),
      payload: {
        kind: "reset-password",
        expectedVersion: {
          entityId: operationsAccountId,
          versionId: operationsItem.accountRef.versionId,
        },
        accountId: operationsAccountId,
        password: OPERATIONS_PASSWORD_CHANGED,
      },
    });
    expect(reset).toMatchObject({ kind: "succeeded", result: { kind: "account" } });

    // 3) open-project / 4) revise-membership：纯管理员无需工程身份即可完成访问登记。
    const opened = await access!.systemAdministration.execute({
      ...envelope("command-administration-open-project"),
      payload: {
        kind: "open-project",
        projectId: "project-ops",
        expectedVersion: "none",
        initialRiskManagerAccountId: operationsAccountId,
      },
    });
    expect(opened).toMatchObject({ kind: "succeeded", result: { kind: "project" } });
    const projectScopes = await access!.systemAdministration.read({
      kind: "spatial-scopes",
      schemaVersion: "1",
      queryId: "query-scopes-ops",
      requestedAt: "2030-01-01T00:00:00.000Z",
      sessionToken: administrationSessionToken!,
      projectId: "project-ops",
    });
    if (projectScopes.kind !== "succeeded" || projectScopes.result.kind !== "spatial-scopes")
      throw new Error("expected scope directory");
    const opsRootScopeRef = projectScopes.result.items[0]!.scopeRef;
    const membership = await access!.systemAdministration.execute({
      ...envelope("command-administration-membership"),
      payload: {
        kind: "revise-membership",
        projectId: "project-ops",
        expectedVersion: "none",
        membershipId: "membership-ops",
        // 工程经理身份已由 open-project 登记，同一账号不能有第二条成员记录。
        accountId: roleAccountIds.reviewer!,
        role: "operator",
        spatialScopeRefs: [opsRootScopeRef],
        status: "active",
      },
    });
    expect(membership).toMatchObject({ kind: "succeeded", result: { kind: "membership" } });
    const membershipDirectory = await access!.systemAdministration.read({
      kind: "memberships",
      schemaVersion: "1",
      queryId: "query-memberships-ops",
      requestedAt: "2030-01-01T00:00:00.000Z",
      sessionToken: administrationSessionToken!,
      projectId: "project-ops",
    });
    if (
      membershipDirectory.kind !== "succeeded" ||
      membershipDirectory.result.kind !== "memberships"
    )
      throw new Error("expected membership directory");
    expect(
      membershipDirectory.result.items.find(
        (item) => item.membershipRef.entityId === "membership-ops",
      ),
    ).toMatchObject({
      accountRef: { entityId: roleAccountIds.reviewer! },
      role: "operator",
      status: "active",
      spatialScopeRefs: [opsRootScopeRef],
    });

    // 5) suspend-project：预期版本仍被强制。
    const staleSuspend = await access!.systemAdministration.execute({
      ...envelope("command-administration-suspend-stale"),
      payload: {
        kind: "suspend-project",
        projectId: "project-ops",
        expectedVersion: { entityId: "project-ops", versionId: "999" },
      },
    });
    expect(staleSuspend).toMatchObject({
      kind: "failed",
      error: { code: "STALE_ACCESS_VERSION" },
    });
    const suspended = await access!.systemAdministration.execute({
      ...envelope("command-administration-suspend"),
      payload: {
        kind: "suspend-project",
        projectId: "project-ops",
        expectedVersion: { entityId: "project-ops", versionId: "1" },
      },
    });
    expect(suspended).toMatchObject({ kind: "succeeded", result: { kind: "project" } });

    // 6) disable-account：预期版本仍被强制，凭据撤销沿原会话语义。
    const staleDisable = await access!.systemAdministration.execute({
      ...envelope("command-administration-disable-stale"),
      payload: {
        kind: "disable-account",
        expectedVersion: { entityId: operationsAccountId, versionId: "1" },
        accountId: operationsAccountId,
      },
    });
    expect(staleDisable).toMatchObject({ kind: "failed", error: { code: "STALE_ACCESS_VERSION" } });
    const disabled = await access!.systemAdministration.execute({
      ...envelope("command-administration-disable"),
      payload: {
        kind: "disable-account",
        expectedVersion: {
          entityId: operationsAccountId,
          versionId: await currentSecurityVersion(operationsAccountId),
        },
        accountId: operationsAccountId,
      },
    });
    expect(disabled).toMatchObject({ kind: "succeeded", result: { kind: "account" } });

    // 审计与收据都不含密码：管理面复用原命令的密码边界。
    const auditText = await fixture!.adminPool.query<{ value: string }>(
      "SELECT coalesce(string_agg(concat_ws('|', event_kind, outcome, reason_code, subject_ref, project_ref, request_ref, context_ref::text), E'\\n'), '') AS value FROM business.security_audit_events",
    );
    const receiptText = await fixture!.adminPool.query<{ value: string }>(
      "SELECT coalesce(string_agg(payload_sha256 || ':' || coalesce(result_ref::text, ''), E'\\n'), '') AS value FROM business.command_receipts",
    );
    expect(auditText.rows[0]!.value).not.toContain(OPERATIONS_PASSWORD);
    expect(auditText.rows[0]!.value).not.toContain(OPERATIONS_PASSWORD_CHANGED);
    expect(receiptText.rows[0]!.value).not.toContain(OPERATIONS_PASSWORD);
    // 管理动作确实落到了原安全审计上。
    expect(auditText.rows[0]!.value).toContain("command-administration-disable");
  }, 180_000);

  it("公共维护资格独立授予，幂等、并发版本和撤销沿原管理员事务收口", async () => {
    const command = {
      schemaVersion: "1" as const,
      commandId: "grant-library-maintenance",
      idempotencyKey: "grant-library-maintenance",
      issuedAt: clock.now().toISOString(),
      sessionToken: administrationSessionToken!,
      payload: {
        kind: "revise-material-library-grant" as const,
        expectedVersion: "none" as const,
        accountId: userAccountId!,
        canMaintain: true,
      },
    };
    const granted = await access!.systemAdministration.execute(command);
    expect(granted).toMatchObject({ kind: "succeeded" });
    expect(await access!.systemAdministration.execute(command)).toEqual(granted);
    expect(
      await access!.systemAdministration.execute({
        ...command,
        payload: { ...command.payload, canMaintain: false },
      }),
    ).toMatchObject({ kind: "failed", error: { code: "IDEMPOTENCY_CONFLICT" } });
    const directory = await access!.systemAdministration.read({
      kind: "accounts",
      schemaVersion: "1",
      queryId: "read-library-grant",
      requestedAt: clock.now().toISOString(),
      sessionToken: administrationSessionToken!,
      pageSize: 50,
    });
    if (directory.kind !== "succeeded" || directory.result.kind !== "accounts")
      throw new Error("expected account directory");
    const subject = directory.result.items.find(
      (item) => item.accountRef.entityId === userAccountId,
    );
    expect(subject?.materialLibraryAccess).toMatchObject({
      canMaintain: true,
      inherited: false,
    });
    const ordinary = await access!.login({
      kind: "login",
      loginAttemptId: "library-maintainer-login",
      loginName: "user001",
      password: USER_PASSWORD_CHANGED,
    });
    const target: MaterialAccessTargetV1 = {
      item: {
        materialId: "public-standard",
        ownerScope: { kind: "system" },
        category: "standard",
        revision: 1,
        createdBy: "account-admin",
        createdAt: clock.now().toISOString(),
      },
      publication: {
        materialId: "public-standard",
        originalRef: {
          kind: "material-original",
          reference: { entityId: "public-original", versionId: "1" },
        },
        parseResultRef: {
          kind: "material-parse-result",
          reference: { entityId: "public-parse", versionId: "1" },
        },
        publicationRef: {
          kind: "knowledge-release",
          reference: { entityId: "public-release", versionId: "1" },
        },
        visibility: { kind: "library-shared" },
        status: "published",
        approval: {
          kind: "user-confirmed",
          decisionRef: { entityId: "public-decision", versionId: "1" },
        },
        audit: {
          actorId: "account-admin",
          action: "publish",
          recordedAt: clock.now().toISOString(),
        },
      },
      spatialScopeRefs: [],
      sourceVersionRefs: [],
      artifactRefs: [
        {
          kind: "content-artifact",
          reference: { entityId: "public-file", versionId: `sha256:${"a".repeat(64)}` },
        },
        {
          kind: "content-artifact",
          reference: { entityId: "draft-file", versionId: `sha256:${"b".repeat(64)}` },
        },
      ],
      publishedArtifactRefs: [
        {
          kind: "content-artifact",
          reference: { entityId: "public-file", versionId: `sha256:${"a".repeat(64)}` },
        },
      ],
    };
    let currentTarget = target;
    const materialAccess = createPostgresLocalIdentityAccess({
      ...connection(),
      materialAccessTargetReader: async (ids) =>
        ids.includes(currentTarget.item.materialId) ? [currentTarget] : [],
    });
    const materialRequest = {
      principal: { sessionToken: ordinary.sessionToken },
      ownerScope: { kind: "system" as const },
      invocationId: "library-permission-check",
      materialIds: ["public-standard"],
    };
    const revoke = {
      ...command,
      commandId: "revoke-library-maintenance",
      idempotencyKey: "revoke-library-maintenance",
      payload: {
        ...command.payload,
        expectedVersion: subject!.materialLibraryAccess!.revisionRef!,
        canMaintain: false,
      },
    };
    try {
      await expect(
        materialAccess.authorizeMaterialBusinessAction({
          ...materialRequest,
          action: "manage-system",
        }),
      ).resolves.toMatchObject({
        context: { actorId: userAccountId },
        ownerScope: { kind: "system" },
      });
      const frozen = await materialAccess.authorizeMaterialBusinessAction({
        ...materialRequest,
        action: "read-source-content-and-originals",
      });
      expect(
        await materialAccess.readMaterialAccessDecision(frozen.context.authorizationContextRef),
      ).toEqual(frozen);
      expect(
        await materialAccess.readMaterialAccessDecision({
          ...frozen.context.authorizationContextRef,
          reference: { ...frozen.context.authorizationContextRef.reference, versionId: "missing" },
        }),
      ).toBeUndefined();
      const beforeVerify = await fixture!.adminPool.query(
        "SELECT count(*) FROM business.authorization_contexts",
      );
      expect(
        await materialAccess.verifyMaterialAccessDecision(frozen, "verify-material-read"),
      ).toBe(true);
      const afterVerify = await fixture!.adminPool.query(
        "SELECT count(*) FROM business.authorization_contexts",
      );
      expect(afterVerify.rows).toEqual(beforeVerify.rows);
      await expect(
        materialAccess.verifyMaterialAccessDecision(
          {
            ...frozen,
            context: {
              ...frozen.context,
              grantedActions: [...frozen.context.grantedActions, "register-source-and-monitoring"],
            },
          },
          "forged-material-grants",
        ),
      ).rejects.toMatchObject({ details: { code: "AUTHORIZATION_DENIED" } });
      currentTarget = {
        ...target,
        publication: {
          ...target.publication!,
          visibility: { kind: "specified", accountIds: ["account-admin"] },
        },
      };
      await expect(
        materialAccess.authorizeMaterialBusinessAction({
          ...materialRequest,
          action: "read-source-content-and-originals",
          frozenDecision: frozen,
        }),
      ).rejects.toMatchObject({ details: { code: "AUTHORIZATION_DENIED" } });
      await expect(
        materialAccess.authorizeMaterialBusinessAction({
          ...materialRequest,
          action: "manage-system",
        }),
      ).rejects.toMatchObject({ details: { code: "AUTHORIZATION_DENIED" } });
      currentTarget = {
        ...target,
        item: { ...target.item, ownerScope: { kind: "project", projectId: "project-b" } },
      };
      await expect(
        materialAccess.authorizeMaterialBusinessAction({
          ...materialRequest,
          ownerScope: { kind: "project", projectId: "project-b" },
          action: "read-source-content-and-originals",
        }),
      ).rejects.toMatchObject({ details: { code: "AUTHORIZATION_DENIED" } });
      currentTarget = target;
      expect(
        await access!.systemAdministration.execute({
          ...command,
          commandId: "self-grant",
          idempotencyKey: "self-grant",
          sessionToken: ordinary.sessionToken,
        }),
      ).toMatchObject({ kind: "failed", error: { code: "AUTHORIZATION_DENIED" } });
      expect(await access!.systemAdministration.execute(revoke)).toMatchObject({
        kind: "succeeded",
      });
      await expect(
        materialAccess.authorizeMaterialBusinessAction({
          ...materialRequest,
          action: "manage-system",
        }),
      ).rejects.toMatchObject({ details: { code: "AUTHORIZATION_DENIED" } });
      await expect(
        materialAccess.authorizeMaterialBusinessAction({
          ...materialRequest,
          action: "read-source-content-and-originals",
        }),
      ).resolves.toMatchObject({ materialIds: ["public-standard"] });
      const publishedRead = await materialAccess.authorizeMaterialBusinessAction({
        ...materialRequest,
        action: "read-source-content-and-originals",
        requestedArtifactRefs: target.publishedArtifactRefs!,
      });
      expect(publishedRead.artifactRefs).toEqual(target.publishedArtifactRefs);
      await expect(
        materialAccess.authorizeMaterialBusinessAction({
          ...materialRequest,
          action: "read-source-content-and-originals",
          requestedArtifactRefs: [target.artifactRefs![1]!],
        }),
      ).rejects.toMatchObject({ details: { code: "AUTHORIZATION_DENIED" } });
      currentTarget = { item: target.item, spatialScopeRefs: [], sourceVersionRefs: [] };
      await expect(
        materialAccess.authorizeMaterialBusinessAction({
          ...materialRequest,
          action: "read-source-content-and-originals",
        }),
      ).rejects.toMatchObject({ details: { code: "AUTHORIZATION_DENIED" } });
    } finally {
      await materialAccess.close();
    }
    expect(
      await access!.systemAdministration.execute({
        ...revoke,
        commandId: "stale-library-maintenance",
        idempotencyKey: "stale-library-maintenance",
      }),
    ).toMatchObject({ kind: "failed", error: { code: "STALE_ACCESS_VERSION" } });
    const grants = await fixture!.adminPool.query(
      "SELECT revision, can_maintain FROM business.material_library_grants WHERE account_id = $1 ORDER BY revision",
      [userAccountId],
    );
    expect(grants.rows).toEqual([
      { revision: 1, can_maintain: true },
      { revision: 2, can_maintain: false },
    ]);
    const account = await fixture!.adminPool.query(
      "SELECT system_administrator FROM business.local_accounts WHERE account_id = $1",
      [userAccountId],
    );
    expect(account.rows[0]!.system_administrator).toBe(false);
  });

  it("system administration forwards audit failures with rollback and honours revocation immediately", async () => {
    // 安全审计写入失败时管理写入整体回滚，账号不留下半条事实。
    await fixture!.adminPool.query("REVOKE INSERT ON TABLE audit.entries FROM riskflow_app");
    try {
      const failed = await access!.systemAdministration.execute({
        schemaVersion: "1",
        commandId: "command-administration-audit-rollback",
        idempotencyKey: "idem-administration-audit-rollback",
        issuedAt: "2030-01-01T00:00:00.000Z",
        sessionToken: administrationSessionToken!,
        payload: {
          kind: "create-account",
          expectedVersion: "none",
          loginName: "rollbackops",
          displayName: "Rollback operations",
          password: OPERATIONS_PASSWORD,
        },
      });
      expect(failed).toMatchObject({ kind: "failed", error: { code: "ACCESS_TERMINAL_FAILURE" } });
    } finally {
      await fixture!.adminPool.query("GRANT INSERT ON TABLE audit.entries TO riskflow_app");
    }
    const rolledBack = await fixture!.adminPool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM business.local_accounts WHERE login_name = 'rollbackops'",
    );
    expect(rolledBack.rows[0]!.count).toBe("0");

    // 撤权立即生效：管理身份不是缓存，每次调用都重新验证当前授予与安全修订。
    const temporaryAdmin = await access!.systemAdministration.execute({
      schemaVersion: "1",
      commandId: "command-administration-create-admin",
      idempotencyKey: "idem-administration-create-admin",
      issuedAt: "2030-01-01T00:00:00.000Z",
      sessionToken: administrationSessionToken!,
      payload: {
        kind: "create-account",
        expectedVersion: "none",
        loginName: "opsadmin",
        displayName: "Operations administrator",
        password: OPERATIONS_PASSWORD,
      },
    });
    if (temporaryAdmin.kind !== "succeeded") throw new Error("expected account creation");
    const temporaryAdminId = temporaryAdmin.result.resultRef.entityId;
    await fixture!.adminPool.query(
      "UPDATE business.local_accounts SET system_administrator = TRUE WHERE account_id = $1",
      [temporaryAdminId],
    );
    const temporaryLogin = await access!.login({
      kind: "login",
      loginAttemptId: "login-operations-admin",
      loginName: "opsadmin",
      password: OPERATIONS_PASSWORD,
    });
    const temporarySession = (
      await access!.changePassword({
        kind: "change-password",
        sessionToken: temporaryLogin.sessionToken,
        newPassword: OPERATIONS_PASSWORD_CHANGED,
      })
    ).sessionToken;
    const temporaryIdentity = await access!.systemAdministration.read({
      kind: "identity",
      schemaVersion: "1",
      queryId: "query-operations-admin-identity",
      requestedAt: "2030-01-01T00:00:00.000Z",
      sessionToken: temporarySession,
    });
    expect(temporaryIdentity).toMatchObject({
      kind: "succeeded",
      result: { kind: "identity", isSystemAdministrator: true },
    });

    await fixture!.adminPool.query(
      "UPDATE business.local_accounts SET system_administrator = FALSE, security_version = security_version + 1 WHERE account_id = $1",
      [temporaryAdminId],
    );
    const afterRevocation = await access!.systemAdministration.read({
      kind: "accounts",
      schemaVersion: "1",
      queryId: "query-operations-admin-revoked",
      requestedAt: "2030-01-01T00:00:00.000Z",
      sessionToken: temporarySession,
    });
    expect(afterRevocation).toMatchObject({
      kind: "failed",
      error: { code: "SESSION_REVOKED" },
    });
  }, 180_000);

  it("system administration never grants project business capability", async () => {
    // 纯管理员账号没有任何工程成员身份，因此管理面成功不等于拿到业务能力。
    const identities = [
      administrationSessionToken!,
      (
        await access!.login({
          kind: "login",
          loginAttemptId: "login-opsadmin-business",
          loginName: "opsadmin",
          password: OPERATIONS_PASSWORD_CHANGED,
        })
      ).sessionToken,
    ];
    for (const sessionToken of identities) {
      for (const branch of [
        "projection.query",
        "engineering-data.source-catalog",
        "risk-identification.approve-acceptance",
      ] as const) {
        await expect(
          access!.authorize({
            invocation: { kind: "human-session", sessionToken },
            invocationId: `authorize-administrator-business-${branch}`,
            projectId: "project-a",
            branch,
            requestedSpatialScopeRefs: [],
            requestedSourceVersionRefs: [],
          }),
        ).rejects.toMatchObject({ details: { code: "AUTHORIZATION_DENIED" } });
      }
    }
  }, 180_000);

  it("credential revocation, key-version invalidation, and session timeouts", async () => {
    const resetAccount = await fixture!.adminPool.query<{ security_version: number }>(
      "SELECT security_version FROM business.local_accounts WHERE account_id = $1",
      [roleAccountIds.child!],
    );
    await access!.administerIdentity({
      kind: "disable-account",
      commandId: "command-disable-child",
      idempotencyKey: "idem-disable-child",
      expectedVersion: {
        entityId: roleAccountIds.child!,
        versionId: String(resetAccount.rows[0]!.security_version),
      },
      authorizationContextRef: adminContext!,
      accountId: roleAccountIds.child!,
    });
    await expect(
      access!.authorize({
        invocation: { kind: "human-session", sessionToken: roleSessionTokens.child! },
        invocationId: "authorize-disabled-child",
        projectId: "project-a",
        branch: "projection.query",
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
      }),
    ).rejects.toMatchObject({ details: { code: "AUTHORIZATION_DENIED" } });
    const disabled = await fixture!.adminPool.query<{ status: string; revoked: string }>(
      "SELECT account.status, count(session.session_id)::text AS revoked FROM business.local_accounts account LEFT JOIN business.local_sessions session ON session.account_id = account.account_id AND session.revoked_at IS NOT NULL WHERE account.account_id = $1 GROUP BY account.status",
      [roleAccountIds.child!],
    );
    expect(disabled.rows[0]!.status).toBe("disabled");
    expect(Number(disabled.rows[0]!.revoked)).toBeGreaterThan(0);

    const keyAccess = createPostgresLocalIdentityAccess({
      ...fixture!.app,
      hmacKey: new Uint8Array(32).fill(8),
      keyVersion: "key-v2",
      now: clock.now,
    });
    await expect(
      keyAccess.authorize({
        invocation: { kind: "human-session", sessionToken: roleSessionTokens.reviewer! },
        invocationId: "authorize-key-version-invalidated",
        projectId: "project-a",
        branch: "projection.query",
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
      }),
    ).rejects.toMatchObject({ details: { code: "SESSION_REVOKED" } });
    await keyAccess.close();

    const throttleLogin = await access!.login({
      kind: "login",
      loginAttemptId: "login-throttle-timeout",
      loginName: "throttle001",
      password: THROTTLE_PASSWORD,
    });
    const timeoutSession = await access!.changePassword({
      kind: "change-password",
      sessionToken: throttleLogin.sessionToken,
      newPassword: THROTTLE_PASSWORD,
    });
    expect(Date.parse(timeoutSession.expiresAt) - clock.now().getTime()).toBe(12 * 60 * 60 * 1000);
    // 独立测试库保留一笔旧的较早截止时间，确保升级不会恢复过期会话。
    await fixture!.adminPool.query(
      "UPDATE business.local_sessions SET idle_expires_at = created_at + interval '30 minutes' WHERE session_id = $1",
      [timeoutSession.sessionRef.entityId],
    );
    clock.advance(30 * 60 * 1000);
    await expect(
      access!.authorize({
        invocation: { kind: "human-session", sessionToken: timeoutSession.sessionToken },
        invocationId: "authorize-previous-deadline",
        projectId: "project-a",
        branch: "projection.query",
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
      }),
    ).rejects.toMatchObject({ details: { code: "SESSION_EXPIRED" } });
    clock.advance(30 * 60 * 1000);
    const active = await access!.readSession({
      kind: "introspect-session",
      sessionToken: managerSessionToken!,
    });
    clock.advance(Date.parse(active.expiresAt) - clock.now().getTime());
    await expect(
      access!.authorize({
        invocation: { kind: "human-session", sessionToken: managerSessionToken! },
        invocationId: "authorize-absolute-timeout",
        projectId: "project-a",
        branch: "projection.query",
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
      }),
    ).rejects.toMatchObject({ details: { code: "SESSION_EXPIRED" } });
  }, 180_000);

  it("业务动作沿用账号权限，不依赖旧调用编号或网页登录期限", async () => {
    const login = await access!.login({
      kind: "login",
      loginAttemptId: "business-action-login",
      loginName: "user001",
      password: USER_PASSWORD_CHANGED,
    });
    const admission = await access!.authorize({
      invocation: { kind: "human-session", sessionToken: login.sessionToken },
      invocationId: "business-action-admission",
      projectId: "project-a",
      branch: "workflow.resume-run",
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
    });
    await access!.logout({ kind: "logout", sessionToken: login.sessionToken });
    clock.advance(5 * 60 * 1000 + 1);
    const input = {
      actorId: admission.context.actorId,
      projectId: "project-a",
      actions: ["perform-scoring"] as const,
      branch: "risk-assessment.evaluate" as const,
      invocationId: "business-action-after-logout",
      requestedSpatialScopeRefs: admission.context.spatialScopeRefs,
      requestedSourceVersionRefs: [],
    };
    const result = await access!.authorizeBusinessAction(input);
    expect(result.context.grantedActions).toEqual(["perform-scoring"]);
    // 工程成员都持有评分动作；无工程成员身份的系统管理员不在动作平表内，仍按当前权限拒绝。
    await expect(
      access!.authorizeBusinessAction({
        ...input,
        actorId: "account-admin",
      }),
    ).rejects.toMatchObject({ details: { code: "AUTHORIZATION_DENIED" } });
    await fixture!.adminPool.query(
      "UPDATE business.local_accounts SET status = 'disabled' WHERE account_id = $1",
      [input.actorId],
    );
    try {
      await expect(access!.authorizeBusinessAction(input)).rejects.toBeDefined();
    } finally {
      await fixture!.adminPool.query(
        "UPDATE business.local_accounts SET status = 'active' WHERE account_id = $1",
        [input.actorId],
      );
    }
  });

  it("C37 D-20 来源窄读：原签发事实、真实父因果关联与拒绝边界", async () => {
    const login = await access!.login({
      kind: "login",
      loginAttemptId: "login-d20-source",
      loginName: "user001",
      password: USER_PASSWORD_CHANGED,
    });
    const sessionToken = login.sessionToken;
    const sourceTwo = {
      kind: "source-version" as const,
      reference: { entityId: "source-b", versionId: "1" },
    };

    // 合法 human 会话来源：原 invocation/branch/source 逐项读回，无父、无因果。
    const human = await access!.authorize({
      invocation: { kind: "human-session", sessionToken },
      invocationId: "invocation-d20-human",
      projectId: "project-a",
      branch: "projection.query",
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [sourceTwo],
    });
    const humanSource = await access!.readDeploymentAuthorizationSource({
      authorizationContextRef: human.contextRef,
      projectId: human.context.projectId,
      actorId: human.context.actorId,
    });
    expect(humanSource).toBeDefined();
    expect(humanSource!.context).toEqual(human.context);
    expect(humanSource!.invocationId).toBe("invocation-d20-human");
    expect(humanSource!.branch).toBe("projection.query");
    expect(humanSource!.parentContextRef).toBeUndefined();
    expect(humanSource!.causalRunRef).toBeUndefined();
    expect(humanSource!.sourceVersionRefs).toEqual([sourceTwo]);
    const entry = await access!.authorize({
      invocation: { kind: "human-session", sessionToken },
      invocationId: "registered-query-entry",
      projectId: "project-a",
      branch: "projection.result-read",
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
    });
    expect(entry.context.sourceAccessGrantRefs).toHaveLength(0);
    const authorizeResource = createRegisteredResourceAuthorizerV1(access!);
    const resourceInput = {
      authorization: entry.context,
      resourceAuthorizationContextRef: human.contextRef,
      branch: "projection.result-read" as const,
      invocationId: "registered-query-resource",
    };
    const resource = await authorizeResource(resourceInput);
    expect(resource?.sourceAccessGrantRefs).toEqual(human.context.sourceAccessGrantRefs);
    expect(resource?.sourceAccessGrantRefs.length).toBeGreaterThan(0);
    await fixture!.adminPool.query(
      "UPDATE business.local_accounts SET status = 'disabled' WHERE account_id = $1",
      [entry.context.actorId],
    );
    try {
      await expect(authorizeResource(resourceInput)).rejects.toBeDefined();
    } finally {
      await fixture!.adminPool.query(
        "UPDATE business.local_accounts SET status = 'active' WHERE account_id = $1",
        [entry.context.actorId],
      );
    }
    await expect(
      access!.readDeploymentAuthorizationSource({
        authorizationContextRef: human.contextRef,
        projectId: human.context.projectId,
      }),
    ).resolves.toEqual(humanSource);

    // system 签发的子上下文：真实父行引用与原因果运行引用。
    const causalRunRef = {
      kind: "workflow-run" as const,
      reference: { entityId: "run-d20", versionId: "1" },
    };
    const systemChild = await access!.authorize({
      invocation: {
        kind: "system",
        systemActorId: human.context.actorId,
        reasonCode: "deployment-source-read",
      },
      invocationId: "invocation-d20-system",
      projectId: "project-a",
      branch: "projection.query",
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
      parentContext: human.context,
      causalRunRef,
    });
    const systemSource = await access!.readDeploymentAuthorizationSource({
      authorizationContextRef: systemChild.contextRef,
      projectId: systemChild.context.projectId,
      actorId: systemChild.context.actorId,
    });
    expect(systemSource).toBeDefined();
    expect(systemSource!.invocationId).toBe("invocation-d20-system");
    expect(systemSource!.causalRunRef).toEqual(causalRunRef);
    expect(systemSource!.parentContextRef).toEqual({
      kind: "authorization-context",
      reference: human.contextRef.reference,
    });
    await expect(
      access!.readDeploymentAuthorizationSource({
        authorizationContextRef: systemChild.contextRef,
        projectId: systemChild.context.projectId,
      }),
    ).resolves.toEqual(systemSource);

    const waitingRunRef = {
      kind: "workflow-run" as const,
      reference: { entityId: "run-d20-review", versionId: "2" },
    };
    await persistRunEvent({
      eventId: "event-d20-causal-and-explicit",
      eventVersion: 1,
      projectId: "project-a",
      aggregateRef: {
        kind: "review-decision",
        reference: { entityId: "review-d20", versionId: "1" },
      },
      authorizationContextRef: systemChild.contextRef,
      payload: { waitingRunRef, resumeRunRef: waitingRunRef },
    });
    const associations = async () =>
      (
        await fixture!.adminPool.query(
          "SELECT run_id, run_version_id, event_order FROM business.workflow_run_events WHERE event_id = $1 ORDER BY run_id",
          ["event-d20-causal-and-explicit"],
        )
      ).rows;
    const rows = await associations();
    expect(rows.map(({ run_id, run_version_id }) => ({ run_id, run_version_id }))).toEqual([
      { run_id: causalRunRef.reference.entityId, run_version_id: "1" },
      { run_id: waitingRunRef.reference.entityId, run_version_id: "2" },
    ]);
    expect(new Set(rows.map((row) => row.event_order)).size).toBe(1);
    const migrationRuntime = createPostgresRuntime(fixture!.migrator, "riskflow_migrator");
    try {
      await migrationRuntime.db.transaction().execute(async (tx) => {
        await workflowRunEventsMigration.down(tx);
        await workflowRunEventsMigration.up(tx);
      });
      expect(
        (await associations()).map(({ run_id, run_version_id }) => ({ run_id, run_version_id })),
      ).toEqual(rows.map(({ run_id, run_version_id }) => ({ run_id, run_version_id })));
    } finally {
      await migrationRuntime.close();
    }

    // 错主体、错工程、假引用与系统管理上下文一律拒绝（undefined）。
    const rejected = [
      { actorId: "wrong-actor" },
      { projectId: "project-b" },
      {
        authorizationContextRef: {
          kind: "authorization-context" as const,
          reference: { entityId: "missing-d20-context", versionId: "1" },
        },
      },
      { authorizationContextRef: adminContext! },
    ];
    for (const binding of rejected) {
      await expect(
        access!.readDeploymentAuthorizationSource({
          authorizationContextRef: human.contextRef,
          projectId: human.context.projectId,
          actorId: human.context.actorId,
          ...binding,
        }),
      ).resolves.toBeUndefined();
    }
  }, 180_000);
  it("CH-2 入口能力呈现只来自当前工程成员事实并按当前权限收敛", async () => {
    const present = async (sessionToken: string, projectId: string) =>
      access!.projectAccessPresentation.read({
        requestId: `ch2-present-${projectId}`,
        requestedAt: "2030-01-01T00:00:00.000Z",
        sessionToken,
        projectId,
      });
    // 自建账号与成员：本用例不依赖其它用例留下的成员状态或过期管理上下文。
    const adminLogin = await access!.login({
      kind: "login",
      loginAttemptId: "ch2-login-admin",
      loginName: "admin001",
      password: ADMIN_CHANGED_PASSWORD,
    });
    const ch2AdminContext = adminLogin.systemAdministrationContextRef!;
    const account = await access!.administerIdentity({
      kind: "create-account",
      commandId: "ch2-command-create-reviewer",
      idempotencyKey: "ch2-idem-create-reviewer",
      expectedVersion: "none",
      authorizationContextRef: ch2AdminContext,
      loginName: "ch2review001",
      displayName: "CH-2 reviewer",
      password: "ch2-reviewer-password-v1",
    });
    await access!.administerProject({
      kind: "revise-membership",
      projectId: "project-a",
      commandId: "ch2-command-membership-reviewer",
      idempotencyKey: "ch2-idem-membership-reviewer",
      expectedVersion: "none",
      authorizationContextRef: ch2AdminContext,
      membershipId: "ch2-membership-reviewer",
      accountId: account.resultRef.entityId,
      role: "operator",
      spatialScopeRefs: [rootScopeRef!],
      status: "active",
    });
    const reviewerLogin = await access!.login({
      kind: "login",
      loginAttemptId: "ch2-login-reviewer",
      loginName: "ch2review001",
      password: "ch2-reviewer-password-v1",
    });
    const reviewerSession = reviewerLogin.restricted
      ? (
          await access!.changePassword({
            kind: "change-password",
            sessionToken: reviewerLogin.sessionToken,
            newPassword: "ch2-reviewer-password-v1",
          })
        ).sessionToken
      : reviewerLogin.sessionToken;

    // 字段面严格只有那四项，入口资格不含来源范围、角色或会话凭证。
    const reviewerPresentation = await present(reviewerSession, "project-a");
    const memberProjects = await access!.projectAccessPresentation.list!({
      requestId: "ui-member-projects",
      requestedAt: "2030-01-01T00:00:00.000Z",
      sessionToken: reviewerSession,
    });
    expect(memberProjects.items).toEqual([{ projectId: "project-a", name: "广白演练工程" }]);
    expect(memberProjects).not.toHaveProperty("sessionToken");
    await expect(
      access!.projectAccessPresentation.list!({
        requestId: "ui-member-invalid-session",
        requestedAt: "2030-01-01T00:00:00.000Z",
        sessionToken: "invalid",
      }),
    ).rejects.toMatchObject({ details: { code: "SESSION_REVOKED" } });
    expect(Object.keys(reviewerPresentation).sort()).toEqual([
      "actions",
      "authorizationPolicyRef",
      "projectId",
      "schemaVersion",
    ]);
    expect(reviewerPresentation.projectId).toBe("project-a");
    // 引用当前授权策略版本；随策略升版变化，不在此钉死具体版本号。
    expect(reviewerPresentation.authorizationPolicyRef).toEqual(ACCESS_POLICY_REF_V1);
    expect(reviewerPresentation.actions).toContain("read-project-business-facts");
    expect(reviewerPresentation.actions).toContain("read-source-content-and-originals");
    expect(reviewerPresentation).not.toHaveProperty("roles");
    expect(reviewerPresentation).not.toHaveProperty("sourceAccessGrantRefs");
    expect(reviewerPresentation).not.toHaveProperty("sessionToken");

    // 未登记字段按请求契约拒绝：接口不接受 actor/角色/能力。
    await expect(
      access!.projectAccessPresentation.read({
        requestId: "ch2-present-forged",
        requestedAt: "2030-01-01T00:00:00.000Z",
        sessionToken: reviewerSession,
        projectId: "project-a",
        actorId: userAccountId!,
      } as never),
    ).rejects.toMatchObject({ details: { code: "ACCESS_CONTRACT_INVALID" } });

    // 无效会话与未知工程按原边界失败，不解释为"没有任何能力"。
    await expect(present("not-a-session-token", "project-a")).rejects.toMatchObject({
      details: { code: "SESSION_REVOKED" },
    });
    await expect(present(reviewerSession, "project-missing")).rejects.toMatchObject({
      details: { code: "AUTHORIZATION_DENIED" },
    });

    // 当前撤权立即生效；既有成功审计行不被抹掉。
    const auditCount = async () =>
      Number(
        (
          await fixture!.adminPool.query<{ count: string }>(
            "SELECT count(*)::text AS count FROM business.security_audit_events WHERE event_kind = 'project-access.read' AND outcome = 'success'",
          )
        ).rows[0]!.count,
      );
    const auditBefore = await auditCount();
    expect(auditBefore).toBeGreaterThan(0);
    await access!.administerProject({
      kind: "revise-membership",
      projectId: "project-a",
      commandId: "ch2-command-remove-reviewer",
      idempotencyKey: "ch2-idem-remove-reviewer",
      expectedVersion: { entityId: "ch2-membership-reviewer", versionId: "1" },
      authorizationContextRef: ch2AdminContext,
      membershipId: "ch2-membership-reviewer",
      accountId: account.resultRef.entityId,
      role: "operator",
      spatialScopeRefs: [rootScopeRef!],
      status: "removed",
    });
    await expect(present(reviewerSession, "project-a")).rejects.toMatchObject({
      details: { code: "AUTHORIZATION_DENIED" },
    });
    const removedProjects = await access!.projectAccessPresentation.list!({
      requestId: "ui-member-removed",
      requestedAt: "2030-01-01T00:00:00.000Z",
      sessionToken: reviewerSession,
    });
    expect(removedProjects.items).toHaveLength(0);
    expect(await auditCount()).toBe(auditBefore);

    // 原件读取仍逐次检查来源权限：补齐分支不等于来源可见。
    const responderLogin = await access!.login({
      kind: "login",
      loginAttemptId: "ch2-login-responder",
      loginName: "respond001",
      password: RESPONDER_PASSWORD,
    });
    const responderSession = responderLogin.restricted
      ? (
          await access!.changePassword({
            kind: "change-password",
            sessionToken: responderLogin.sessionToken,
            newPassword: RESPONDER_PASSWORD,
          })
        ).sessionToken
      : responderLogin.sessionToken;
    const responder = await present(responderSession, "project-a");
    expect(responder.actions).toContain("read-project-business-facts");
    // 角色合并后 operator 持有原件读取动作：补齐分支不等于来源可见，
    // 签发的上下文不携带任何来源授权，来源可见性仍逐次判定。
    const responderOriginal = await access!.authorize({
      invocation: { kind: "human-session", sessionToken: responderSession },
      invocationId: "ch2-responder-source-original",
      projectId: "project-a",
      branch: "engineering-data.source-segments",
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
    });
    expect(responderOriginal.context.grantedActions).toEqual(["read-source-content-and-originals"]);
    expect(responderOriginal.context.sourceAccessGrantRefs).toEqual([]);

    const viewerLogin = await access!.login({
      kind: "login",
      loginAttemptId: "ch2-login-viewer",
      loginName: "viewer001",
      password: VIEWER_PASSWORD,
    });
    const viewerSession = viewerLogin.restricted
      ? (
          await access!.changePassword({
            kind: "change-password",
            sessionToken: viewerLogin.sessionToken,
            newPassword: VIEWER_PASSWORD,
          })
        ).sessionToken
      : viewerLogin.sessionToken;
    const viewerOriginal = await access!.authorize({
      invocation: { kind: "human-session", sessionToken: viewerSession },
      invocationId: "ch2-viewer-source-original",
      projectId: "project-a",
      branch: "engineering-data.source-segments",
      requestedSpatialScopeRefs: [rootScopeRef!],
      requestedSourceVersionRefs: [],
    });
    // 查看者已取得原件读取分支；具体来源是否可读仍由该分支自己的来源授权逐次判定。
    expect(viewerOriginal.context.grantedActions).toEqual(["read-source-content-and-originals"]);
    const viewerPresentation = await present(viewerSession, "project-a");
    expect(viewerPresentation.actions).toContain("read-project-business-facts");
  }, 180_000);

  it("CH-2 策略升版后历史快照仍可解析而当前动作按当前权限判权", async () => {
    // 一条已登记的 v1 策略快照：旧行不改写，只用于恢复登记来源与范围。
    const viewerLogin = await access!.login({
      kind: "login",
      loginAttemptId: "login-ch2-legacy-viewer",
      loginName: "viewer001",
      password: VIEWER_PASSWORD,
    });
    const legacyContext = await access!.authorize({
      invocation: {
        kind: "human-session",
        sessionToken: viewerLogin.sessionToken,
      },
      invocationId: "ch2-legacy-v1-source",
      projectId: "project-a",
      branch: "projection.query",
      requestedSpatialScopeRefs: [rootScopeRef!],
      requestedSourceVersionRefs: [],
    });
    await fixture!.adminPool.query(
      "UPDATE business.authorization_contexts SET context_json = jsonb_set(context_json, '{authorizationPolicyRef,versionId}', to_jsonb($3::text)) WHERE context_id = $1 AND version_id = $2",
      [
        legacyContext.contextRef.reference.entityId,
        legacyContext.contextRef.reference.versionId,
        "v1",
      ],
    );
    const legacySource = await access!.readDeploymentAuthorizationSource({
      authorizationContextRef: legacyContext.contextRef,
      projectId: "project-a",
      actorId: legacyContext.context.actorId,
    });
    // 历史 v1 快照仍可解析出登记来源，正文读取随后单独按当前权限执行。
    expect(legacySource).toBeDefined();
    expect(legacySource!.invocationId).toBe("ch2-legacy-v1-source");
    const currentRequest = {
      actorId: legacyContext.context.actorId,
      projectId: "project-a",
      branch: "projection.query" as const,
      actions: ["read-project-business-facts"] as const,
      invocationId: "ch2-current-from-v1",
      authorizationContextRef: legacyContext.contextRef,
      requestedSpatialScopeRefs: [rootScopeRef!],
      requestedSourceVersionRefs: [],
    };
    // 当前动作按当前策略判权：授权上下文引用的是当前已登记策略版本，不回退到旧快照。
    await expect(access!.authorizeBusinessAction(currentRequest)).resolves.toMatchObject({
      context: {
        authorizationPolicyRef: {
          entityId: "access-policy",
          versionId: ACCESS_POLICY_REF_V1.versionId,
        },
      },
    });
    const v2Context = await access!.authorize({
      invocation: { kind: "human-session", sessionToken: viewerLogin.sessionToken },
      invocationId: "ch3-legacy-v2-source",
      projectId: "project-a",
      branch: "projection.query",
      requestedSpatialScopeRefs: [rootScopeRef!],
      requestedSourceVersionRefs: [],
    });
    await fixture!.adminPool.query(
      "UPDATE business.authorization_contexts SET context_json = jsonb_set(context_json, '{authorizationPolicyRef,versionId}', '\"v2\"'::jsonb) WHERE context_id = $1 AND version_id = $2",
      [v2Context.contextRef.reference.entityId, v2Context.contextRef.reference.versionId],
    );
    const v2Request = {
      ...currentRequest,
      invocationId: "ch3-current-from-v2",
      authorizationContextRef: v2Context.contextRef,
    };
    await expect(access!.authorizeBusinessAction(v2Request)).resolves.toMatchObject({
      context: {
        authorizationPolicyRef: {
          entityId: "access-policy",
          versionId: ACCESS_POLICY_REF_V1.versionId,
        },
      },
    });
    const adminLogin = await access!.login({
      kind: "login",
      loginAttemptId: "ch2-history-admin",
      loginName: "admin001",
      password: ADMIN_CHANGED_PASSWORD,
    });
    const member = await fixture!.adminPool.query<{
      membership_id: string;
      revision_no: number;
    }>(
      "SELECT m.membership_id, r.revision_no FROM business.project_memberships m JOIN business.project_membership_revisions r ON r.revision_id = m.current_revision_id WHERE m.project_id = $1 AND r.account_id = $2",
      ["project-a", legacyContext.context.actorId],
    );
    const membership = member.rows[0]!;
    await access!.administerProject({
      kind: "revise-membership",
      projectId: "project-a",
      commandId: "ch2-history-remove-viewer",
      idempotencyKey: "ch2-history-remove-viewer",
      expectedVersion: {
        entityId: membership.membership_id,
        versionId: String(membership.revision_no),
      },
      authorizationContextRef: adminLogin.systemAdministrationContextRef!,
      membershipId: membership.membership_id,
      accountId: legacyContext.context.actorId,
      role: "operator",
      spatialScopeRefs: [rootScopeRef!],
      status: "removed",
    });
    await expect(access!.authorizeBusinessAction(currentRequest)).rejects.toMatchObject({
      details: { code: "AUTHORIZATION_DENIED" },
    });
    // 撤权只影响当前决定，不删除旧范围或刷新历史快照。
    await expect(access!.authorizeBusinessAction(v2Request)).rejects.toBeDefined();
    await expect(
      access!.readDeploymentAuthorizationSource({
        authorizationContextRef: v2Context.contextRef,
        projectId: "project-a",
        actorId: legacyContext.context.actorId,
      }),
    ).resolves.toBeDefined();
    const unchangedV2 = await fixture!.adminPool.query<{
      context_json: { authorizationPolicyRef: { versionId: string } };
    }>(
      "SELECT context_json FROM business.authorization_contexts WHERE context_id = $1 AND version_id = $2",
      [v2Context.contextRef.reference.entityId, v2Context.contextRef.reference.versionId],
    );
    expect(unchangedV2.rows[0]!.context_json.authorizationPolicyRef.versionId).toBe("v2");
    await expect(
      access!.readDeploymentAuthorizationSource({
        authorizationContextRef: legacyContext.contextRef,
        projectId: "project-a",
        actorId: legacyContext.context.actorId,
      }),
    ).resolves.toBeDefined();
    const unchanged = await fixture!.adminPool.query<{
      context_json: { authorizationPolicyRef: { versionId: string } };
    }>(
      "SELECT context_json FROM business.authorization_contexts WHERE context_id = $1 AND version_id = $2",
      [legacyContext.contextRef.reference.entityId, legacyContext.contextRef.reference.versionId],
    );
    expect(unchanged.rows[0]!.context_json.authorizationPolicyRef.versionId).toBe("v1");

    // 未登记策略身份一律拒绝。
    await fixture!.adminPool.query(
      "UPDATE business.authorization_contexts SET context_json = jsonb_set(context_json, '{authorizationPolicyRef,versionId}', to_jsonb($3::text)) WHERE context_id = $1 AND version_id = $2",
      [
        legacyContext.contextRef.reference.entityId,
        legacyContext.contextRef.reference.versionId,
        "v99",
      ],
    );
    await expect(
      access!.readDeploymentAuthorizationSource({
        authorizationContextRef: legacyContext.contextRef,
        projectId: "project-a",
        actorId: legacyContext.context.actorId,
      }),
    ).resolves.toBeUndefined();
    // 历史行本身不被改写：仍是调用方写入的那一行。
    const historicalRow = await fixture!.adminPool.query<{ context_json: unknown }>(
      "SELECT context_json FROM business.authorization_contexts WHERE context_id = $1 AND version_id = $2",
      [legacyContext.contextRef.reference.entityId, legacyContext.contextRef.reference.versionId],
    );
    expect(
      (historicalRow.rows[0]!.context_json as { authorizationPolicyRef: { versionId: string } })
        .authorizationPolicyRef.versionId,
    ).toBe("v99");
  }, 180_000);
});
