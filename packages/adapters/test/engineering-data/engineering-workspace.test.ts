import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { bootstrapInitialSystemAdministrator } from "../../src/auth/index.js";
import { createPostgresEngineeringWorkspaceAdapter } from "../../src/engineering-data/workspace/postgres-engineering-workspace-adapter.js";
import {
  startEngineeringContextSourceFixture,
  type EngineeringContextSourcePostgresFixture,
} from "./context-source/fixture.js";

const now = "2030-01-01T00:00:00.000Z";
const projectId = "project-workspace-01";
const adminPassword = "workspace-admin-password";
const managerPassword = "workspace-manager-password";

describe("C11/C12 工程工作区窄读适配器", () => {
  let fixture: EngineeringContextSourcePostgresFixture;
  let clock = now;
  let managerSessionToken = "";
  let workspace: ReturnType<typeof createPostgresEngineeringWorkspaceAdapter>;
  let basicWorkspace: ReturnType<typeof createPostgresEngineeringWorkspaceAdapter>;

  beforeAll(async () => {
    fixture = await startEngineeringContextSourceFixture({ now: () => new Date(clock) });
    const admin = await bootstrapInitialSystemAdministrator({
      connection: fixture.postgres.migrator,
      loginName: "workspace-admin",
      displayName: "Workspace Administrator",
      password: adminPassword,
      accountId: "workspace-admin-account",
      now: () => new Date(now),
    });
    if (admin.kind !== "account") throw new Error("workspace admin bootstrap failed");
    const adminLogin = await fixture.access.login({
      kind: "login",
      loginAttemptId: "workspace-admin-login",
      loginName: "workspace-admin",
      password: adminPassword,
    });
    const adminChanged = await fixture.access.changePassword({
      kind: "change-password",
      sessionToken: adminLogin.sessionToken,
      newPassword: `${adminPassword}-changed`,
    });
    const manager = await fixture.access.administerIdentity({
      kind: "create-account",
      commandId: "workspace-create-manager",
      idempotencyKey: "workspace-create-manager",
      expectedVersion: "none",
      authorizationContextRef: adminChanged.systemAdministrationContextRef!,
      loginName: "workspace-manager",
      displayName: "Workspace Manager",
      password: managerPassword,
    });
    if (manager.kind !== "account") throw new Error("workspace manager creation failed");
    const managerLogin = await fixture.access.login({
      kind: "login",
      loginAttemptId: "workspace-manager-login",
      loginName: "workspace-manager",
      password: managerPassword,
    });
    const managerChanged = await fixture.access.changePassword({
      kind: "change-password",
      sessionToken: managerLogin.sessionToken,
      newPassword: `${managerPassword}-changed`,
    });
    managerSessionToken = managerChanged.sessionToken;
    await fixture.access.administerProject({
      kind: "open-project",
      projectId,
      commandId: "workspace-open-project",
      idempotencyKey: "workspace-open-project",
      expectedVersion: "none",
      authorizationContextRef: adminChanged.systemAdministrationContextRef!,
      initialRiskManagerAccountId: manager.resultRef.entityId,
    });
    workspace = createPostgresEngineeringWorkspaceAdapter({
      access: fixture.access,
      contextSource: fixture.registry,
      conversions: {
        listBySourceVersion: async () => [],
        readRecordByRef: async () => undefined,
        readFailureSummary: async () => undefined,
      },
      cleaning: {
        listResultsForSubject: async () => [],
        listPreparationsForSubject: async () => [],
        readResultExclusions: async () => [],
      },
      monitoring: fixture.monitoringStore,
    });
    basicWorkspace = createPostgresEngineeringWorkspaceAdapter({
      access: fixture.access,
      contextSource: fixture.registry,
      conversions: {
        listBySourceVersion: async () => [],
        readRecordByRef: async () => undefined,
        readFailureSummary: async () => undefined,
      },
      monitoring: fixture.monitoringStore,
    });
  }, 240_000);

  afterAll(async () => {
    await fixture?.close();
  }, 60_000);

  const readContext = async (payload: Record<string, unknown>) => {
    const result = await workspace.read({
      queryId: `workspace-read-${Math.random().toString(36).slice(2)}`,
      requestedAt: now,
      sessionToken: managerSessionToken,
      projectId,
      payload: { kind: "context", ...payload } as never,
    });
    return result;
  };

  it("工程尚无业务修订时上下文读返回空投影而不是工程不存在", async () => {
    const result = await readContext({});
    expect(result.kind).toBe("succeeded");
    if (result.kind !== "succeeded") return;
    expect(result.result.kind).toBe("context");
    if (result.result.kind !== "context") return;
    expect(result.result.project).toBeNull();
    expect(result.result.spatial).toBeNull();
    expect(result.result.spatialScopes).toEqual([]);
    expect(result.result.missingApplicabilityDimensions).toEqual([
      "施工工法数据",
      "地层条件数据",
      "工程阶段数据",
    ]);
  });

  it("基础维护不依赖清洗 reader，处理读取仍拒绝未登记来源", async () => {
    const query = {
      queryId: "basic-workspace-read",
      requestedAt: now,
      sessionToken: managerSessionToken,
      projectId,
    };
    expect(await basicWorkspace.read({ ...query, payload: { kind: "context" } })).toMatchObject({
      kind: "succeeded",
      result: { kind: "context" },
    });
    expect(
      await basicWorkspace.read({
        ...query,
        queryId: "basic-workspace-ingestion",
        payload: {
          kind: "ingestion",
          subject: {
            kind: "source-version",
            reference: { entityId: "unregistered", versionId: "1" },
          },
        },
      }),
    ).toMatchObject({ kind: "failed", error: { code: "AUTHORIZATION_DENIED" } });
  });

  it("修订后当前修订可读，历史修订按精确版本保留且不改写当前", async () => {
    const first = await workspace.revise({
      commandId: "workspace-revise-project-1",
      idempotencyKey: "workspace-revise-project-1",
      issuedAt: now,
      sessionToken: managerSessionToken,
      projectId,
      payload: {
        kind: "project",
        expectedVersion: "none",
        name: "一号工程",
        lifecycle: "preparing",
        applicabilityMetadata: {
          constructionMethod: "method-1",
          stratumCondition: "stratum-1",
          engineeringStage: "stage-1",
        },
        effectivePeriod: { validFrom: now },
      },
    });
    expect(first.kind).toBe("succeeded");
    if (first.kind !== "succeeded" || first.result.kind !== "project-revision") return;
    const firstRevisionRef = first.result.revision.projectRevisionRef;

    const current = await readContext({});
    expect(current.kind).toBe("succeeded");
    if (current.kind !== "succeeded" || current.result.kind !== "context") return;
    expect(current.result.project?.projectRevisionRef).toEqual(firstRevisionRef);
    // 适用性维度随修订解析齐全；该修订尚未登记空间修订，空间区段树为空。
    expect(current.result.missingApplicabilityDimensions).toEqual([]);
    expect(current.result.spatialScopes).toEqual([]);

    const second = await workspace.revise({
      commandId: "workspace-revise-project-2",
      idempotencyKey: "workspace-revise-project-2",
      issuedAt: now,
      sessionToken: managerSessionToken,
      projectId,
      payload: {
        kind: "project",
        expectedVersion: {
          entityId: firstRevisionRef.reference.entityId,
          versionId: firstRevisionRef.reference.versionId,
        },
        name: "一号工程（更新）",
        lifecycle: "active",
        applicabilityMetadata: {
          constructionMethod: "method-1",
          stratumCondition: "stratum-1",
          engineeringStage: "stage-1",
        },
        effectivePeriod: { validFrom: now },
      },
    });
    expect(second.kind).toBe("succeeded");
    if (second.kind !== "succeeded" || second.result.kind !== "project-revision") return;
    expect(second.result.revision.projectRevisionRef.reference.versionId).not.toBe(
      firstRevisionRef.reference.versionId,
    );

    const historical = await readContext({ projectRevisionRef: firstRevisionRef });
    expect(historical.kind).toBe("succeeded");
    if (historical.kind !== "succeeded" || historical.result.kind !== "context") return;
    expect(historical.result.project?.projectRevisionRef).toEqual(firstRevisionRef);
    expect(historical.result.project?.name).toBe("一号工程");

    const stillCurrent = await readContext({});
    expect(stillCurrent.kind).toBe("succeeded");
    if (stillCurrent.kind !== "succeeded" || stillCurrent.result.kind !== "context") return;
    expect(stillCurrent.result.project?.name).toBe("一号工程（更新）");
  });

  it.each([
    {
      projectRevisionRef: {
        kind: "project-revision",
        reference: { entityId: "another-project", versionId: "1" },
      },
    },
    {
      projectRevisionRef: {
        kind: "project-revision",
        reference: { entityId: projectId, versionId: "missing" },
      },
    },
    { scopeId: "another-project-scope" },
  ])("拒绝不存在或错工程的上下文精确目标 %j", async (payload) => {
    const result = await readContext(payload);
    expect(result).toMatchObject({ kind: "failed", error: { code: "AUTHORIZATION_DENIED" } });
  });

  it("空间业务版本与授权版本分离后仍可连续追加并读取历史", async () => {
    const directory = await fixture.access.projectWorkspaceAccess.read({
      sessionToken: managerSessionToken,
      payload: {
        kind: "spatial-scopes",
        projectId,
        queryId: "workspace-spatial-directory",
        requestedAt: now,
        pageSize: 50,
      },
    });
    if (directory.kind !== "succeeded" || directory.result.kind !== "spatial-scopes")
      throw new Error("fixture scope unavailable");
    const scopeId = directory.result.items[0]!.scopeRef.entityId;
    const project = await readContext({});
    if (
      project.kind !== "succeeded" ||
      project.result.kind !== "context" ||
      project.result.project === null
    )
      throw new Error("fixture project unavailable");
    const payload = {
      kind: "spatial" as const,
      spatialScopeRef: {
        kind: "spatial-scope" as const,
        reference: { entityId: scopeId, versionId: "1" },
      },
      projectRevisionRef: project.result.project.projectRevisionRef,
      expectedVersion: "none" as const,
      name: "一号区段",
      worksiteLocation: "合成工点",
      applicabilityOverrides: {},
      status: "active" as const,
      effectivePeriod: { validFrom: now },
    };
    const first = await workspace.revise({
      commandId: "workspace-spatial-1",
      idempotencyKey: "workspace-spatial-1",
      issuedAt: now,
      sessionToken: managerSessionToken,
      projectId,
      payload,
    });
    expect(first.kind).toBe("succeeded");
    if (first.kind !== "succeeded" || first.result.kind !== "spatial-revision") return;
    const firstRef = first.result.revision.spatialScopeRef;
    const second = await workspace.revise({
      commandId: "workspace-spatial-2",
      idempotencyKey: "workspace-spatial-2",
      issuedAt: now,
      sessionToken: managerSessionToken,
      projectId,
      payload: {
        ...payload,
        spatialScopeRef: firstRef,
        expectedVersion: firstRef.reference,
        name: "一号区段第二修订",
      },
    });
    expect(second.kind).toBe("succeeded");
    const current = await readContext({ scopeId });
    expect(current).toMatchObject({
      kind: "succeeded",
      result: { spatial: { name: "一号区段第二修订" } },
    });
    if (current.kind !== "succeeded" || current.result.kind !== "context") return;
    // 空间区段树随上下文读一并给出，只含该工程修订下仍生效的空间修订。
    expect(current.result.spatialScopes).toHaveLength(1);
    expect(current.result.spatialScopes[0]).toMatchObject({ name: "一号区段第二修订" });
    expect(current.result.missingApplicabilityDimensions).toEqual([]);
    expect(await readContext({ spatialScopeRef: firstRef })).toMatchObject({
      kind: "succeeded",
      result: { spatial: { name: "一号区段" } },
    });
  });

  it("陈旧预期版本不追加新事实", async () => {
    const before = await fixture.postgres.adminPool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM business.engineering_project_revisions WHERE project_id = $1",
      [projectId],
    );
    const stale = await workspace.revise({
      commandId: "workspace-revise-project-stale",
      idempotencyKey: "workspace-revise-project-stale",
      issuedAt: now,
      sessionToken: managerSessionToken,
      projectId,
      payload: {
        kind: "project",
        expectedVersion: { entityId: projectId, versionId: "1" },
        name: "陈旧提交",
        lifecycle: "active",
        applicabilityMetadata: {
          constructionMethod: "method-1",
          stratumCondition: "stratum-1",
          engineeringStage: "stage-1",
        },
        effectivePeriod: { validFrom: now },
      },
    });
    expect(stale.kind).toBe("failed");
    if (stale.kind !== "failed") return;
    expect(stale.error.code).toBe("STALE_VERSION");
    const after = await fixture.postgres.adminPool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM business.engineering_project_revisions WHERE project_id = $1",
      [projectId],
    );
    expect(after.rows[0]?.count).toBe(before.rows[0]?.count);
  });

  it("无权主体按安全边界拒绝，不泄露目标是否存在", async () => {
    const admin = await fixture.access.login({
      kind: "login",
      loginAttemptId: "workspace-admin-login-2",
      loginName: "workspace-admin",
      password: `${adminPassword}-changed`,
    });
    const outsider = await fixture.access.administerIdentity({
      kind: "create-account",
      commandId: "workspace-create-outsider",
      idempotencyKey: "workspace-create-outsider",
      expectedVersion: "none",
      authorizationContextRef: admin.systemAdministrationContextRef!,
      loginName: "workspace-outsider",
      displayName: "Workspace Outsider",
      password: "workspace-outsider-password",
    });
    if (outsider.kind !== "account") throw new Error("workspace outsider creation failed");
    const outsiderLogin = await fixture.access.login({
      kind: "login",
      loginAttemptId: "workspace-outsider-login",
      loginName: "workspace-outsider",
      password: "workspace-outsider-password",
    });
    const denied = await workspace.read({
      queryId: "workspace-read-outsider",
      requestedAt: now,
      sessionToken: outsiderLogin.sessionToken,
      projectId,
      payload: { kind: "context" } as never,
    });
    expect(denied.kind).toBe("failed");
    if (denied.kind !== "failed") return;
    expect(denied.error.code).toBe("AUTHORIZATION_DENIED");
  });

  it("工程与空间业务修订目录按精确版本分页，历史工程修订不借用当前区段", async () => {
    const readRevisions = async (payload: Record<string, unknown>) =>
      workspace.read({
        queryId: `workspace-revisions-${Math.random().toString(36).slice(2)}`,
        requestedAt: now,
        sessionToken: managerSessionToken,
        projectId,
        payload,
      });

    const all = await readRevisions({ kind: "project-revisions", pageSize: 50 });
    expect(all.kind).toBe("succeeded");
    if (all.kind !== "succeeded" || all.result.kind !== "project-revisions") return;
    expect(all.result.items.length).toBeGreaterThanOrEqual(2);
    const historical = all.result.items.find(
      (item) => item.projectRevisionRef.reference.versionId === "1",
    );
    const current = all.result.items.find(
      (item) => item.projectRevisionRef.reference.versionId !== "1",
    );
    if (historical === undefined || current === undefined)
      throw new Error("revision fixture missing");

    // 最大页只多读一行：pageSize=1 时给出续页游标，第二页不重复第一页。
    const firstPage = await readRevisions({ kind: "project-revisions", pageSize: 1 });
    if (firstPage.kind !== "succeeded" || firstPage.result.kind !== "project-revisions") return;
    expect(firstPage.result.items).toHaveLength(1);
    expect(firstPage.result.nextCursor).toBeDefined();
    const secondPage = await readRevisions({
      kind: "project-revisions",
      pageSize: 1,
      cursor: firstPage.result.nextCursor,
    });
    if (secondPage.kind !== "succeeded" || secondPage.result.kind !== "project-revisions") return;
    expect(secondPage.result.items[0]?.projectRevisionRef).not.toEqual(
      firstPage.result.items[0]?.projectRevisionRef,
    );

    // 空间目录固定该工程修订：当前修订有区段，历史修订尚无区段。
    const currentSpatial = await readRevisions({
      kind: "spatial-revisions",
      projectRevisionRef: current.projectRevisionRef,
      pageSize: 50,
    });
    if (currentSpatial.kind !== "succeeded" || currentSpatial.result.kind !== "spatial-revisions")
      return;
    expect(currentSpatial.result.items.length).toBeGreaterThan(0);
    expect(
      currentSpatial.result.items.every(
        (item) =>
          item.projectRevisionRef.reference.versionId ===
          current.projectRevisionRef.reference.versionId,
      ),
    ).toBe(true);

    const historicalSpatial = await readRevisions({
      kind: "spatial-revisions",
      projectRevisionRef: historical.projectRevisionRef,
      pageSize: 50,
    });
    expect(historicalSpatial).toMatchObject({
      kind: "succeeded",
      result: { kind: "spatial-revisions", items: [] },
    });

    // 其它工程修订与跨操作游标都按安全边界拒绝，不区分存在性。
    expect(
      await readRevisions({
        kind: "spatial-revisions",
        projectRevisionRef: {
          kind: "project-revision",
          reference: { entityId: "another-project", versionId: "1" },
        },
      }),
    ).toMatchObject({ kind: "failed", error: { code: "AUTHORIZATION_DENIED" } });
    expect(
      await readRevisions({
        kind: "spatial-revisions",
        projectRevisionRef: current.projectRevisionRef,
        cursor: firstPage.result.nextCursor,
      }),
    ).toMatchObject({ kind: "failed", error: { code: "AUTHORIZATION_DENIED" } });
  });

  it("登录过期的工程读写保留认证失败，供 HTTP 提示重新登录", async () => {
    clock = "2030-01-01T12:00:00.000Z";
    try {
      const expired = { details: { code: "SESSION_EXPIRED" } };
      await expect(
        basicWorkspace.revise({
          commandId: "workspace-expired",
          idempotencyKey: "workspace-expired",
          issuedAt: clock,
          sessionToken: managerSessionToken,
          projectId,
          payload: {
            kind: "project",
            expectedVersion: "none",
            name: "未登记工程",
            lifecycle: "preparing",
            applicabilityMetadata: {
              constructionMethod: "method-1",
              stratumCondition: "stratum-1",
              engineeringStage: "stage-1",
            },
            effectivePeriod: { validFrom: now },
          },
        }),
      ).rejects.toMatchObject(expired);
      await expect(readContext({})).rejects.toMatchObject(expired);
    } finally {
      clock = now;
    }
  });
});
