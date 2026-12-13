/**
 * 合成样本、待甲方复核：本文件所有工程、参与者、命令身份与复核目标均为合成夹具，
 * 不代表生产数据，也不得作为生产回退来源。
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { AccessServiceError, type LocalIdentityAccessV1 } from "@riskflow/core/access";
import {
  AuthorizationContextV2Schema,
  RiskDashboardReviewsSourceRequestV1Schema,
  SearchSourceRequestV1Schema,
  requiredActionsForBranchV1,
  type ActionV1,
  type AuthorizationContextV2,
  type ReviewDecisionV1,
  type ReviewTargetRefV1,
  type RiskDashboardReviewsSourceRequestV1,
  type RiskDashboardReviewsSourceResultV1,
  type SearchSourceRequestV1,
  type WorkflowRunRefV1,
} from "@riskflow/contracts/ports";

import { PostgresReviewQueueReadAdapter } from "../../src/review-audit/index.js";
import {
  REVIEW_TEST_TIMESTAMP,
  seedReviewTask,
  startReviewAuditFixture,
  type ReviewAuditPostgresFixture,
} from "./fixture.js";

const nextId = (() => {
  let count = 0;
  return (prefix: string): string => `${prefix}-${++count}`;
})();

/** 搜索与仪表盘共用同一读取时间上界：晚于全部夹具登记时间。 */
const READ_AS_OF = "2030-01-01T00:01:00.000000Z";

/** 复核读面的声明动作：搜索与仪表盘来源按同一分支复验当前授权。 */
const READ_ACTIONS = [...requiredActionsForBranchV1("review-audit.read")];

const authorizationFor = (
  projectId: string,
  options: { readonly actorId?: string; readonly actions?: readonly ActionV1[] } = {},
): AuthorizationContextV2 =>
  AuthorizationContextV2Schema.parse({
    schemaVersion: "2",
    authorizationContextRef: {
      kind: "authorization-context",
      reference: { entityId: `authorization-${projectId}`, versionId: "1" },
    },
    actorId: options.actorId ?? "actor-1",
    projectId,
    grantedActions: options.actions ?? READ_ACTIONS,
    spatialScopeRefs: [],
    sourceAccessGrantRefs: [],
    authorizationPolicyRef: { entityId: "access-policy", versionId: "v1" },
    decidedAt: REVIEW_TEST_TIMESTAMP,
    invocation: { kind: "human" },
  });

type SeededReviewType = "identification-group" | "knowledge-revision";

const decisionFor = (reviewType: SeededReviewType): ReviewDecisionV1 =>
  (reviewType === "knowledge-revision"
    ? { reviewType, kind: "approve-publication" }
    : { reviewType, kind: "approve-unchanged" }) as ReviewDecisionV1;

/** 历史复核任务只保留只读：按登记行形状播种，不经已退场的复核请求与决定入口。 */
const seedTask = (
  fixture: ReviewAuditPostgresFixture,
  projectId: string,
  suffix: string,
  options: {
    readonly reviewType?: SeededReviewType;
    readonly targetEntityId?: string;
    readonly targetVersionId?: string;
    readonly waitingRunEntityId?: string;
    readonly requestedAt?: string;
    readonly decided?: boolean;
  } = {},
) => {
  const reviewType = options.reviewType ?? "identification-group";
  const target = {
    kind: reviewType,
    reference: {
      entityId: options.targetEntityId ?? `target-${suffix}`,
      versionId: options.targetVersionId ?? "1",
    },
  } as ReviewTargetRefV1;
  const waitingRunRef = {
    kind: "workflow-run",
    reference: { entityId: options.waitingRunEntityId ?? `run-${suffix}`, versionId: "1" },
  } as WorkflowRunRefV1;
  return seedReviewTask(fixture, {
    projectId,
    suffix,
    reviewType,
    target,
    waitingRunRef,
    ...(options.requestedAt === undefined ? {} : { requestedAt: options.requestedAt }),
    ...(options.decided === true ? { decision: decisionFor(reviewType) } : {}),
  });
};

const makeAccess = (authorization: AuthorizationContextV2) => {
  const verify = vi.fn(async () => ({
    context: authorization,
    contextRef: authorization.authorizationContextRef,
    redacted: false,
  }));
  return { verify, access: { verify } as unknown as LocalIdentityAccessV1 };
};

const readAdapterFor = (
  fixture: ReviewAuditPostgresFixture,
  authorization: AuthorizationContextV2,
  verify?: ReturnType<typeof vi.fn>,
): PostgresReviewQueueReadAdapter =>
  new PostgresReviewQueueReadAdapter({
    db: fixture.runtime.db,
    authorization: { verify: verify ?? makeAccess(authorization).verify },
  });

const searchRequestFor = (
  projectId: string,
  authorization: AuthorizationContextV2,
  keyword: string,
  options: {
    readonly after?: SearchSourceRequestV1["after"];
    readonly pageSize?: number;
  } = {},
): SearchSourceRequestV1 =>
  SearchSourceRequestV1Schema.parse({
    queryId: nextId("search-query"),
    projectId,
    actorId: authorization.actorId,
    requestedAt: REVIEW_TEST_TIMESTAMP,
    authorization,
    keyword,
    objectType: "review-task",
    asOf: READ_AS_OF,
    ...(options.after === undefined ? {} : { after: options.after }),
    pageSize: options.pageSize ?? 10,
  });

const dashboardRequestFor = (
  projectId: string,
  authorization: AuthorizationContextV2,
  spatialScopeRef?: RiskDashboardReviewsSourceRequestV1["spatialScopeRef"],
): RiskDashboardReviewsSourceRequestV1 =>
  RiskDashboardReviewsSourceRequestV1Schema.parse({
    queryId: nextId("dashboard-query"),
    projectId,
    actorId: authorization.actorId,
    requestedAt: REVIEW_TEST_TIMESTAMP,
    authorization,
    ...(spatialScopeRef === undefined ? {} : { spatialScopeRef }),
  });

describe.sequential("PostgreSQL review search and dashboard sources", () => {
  let fixture: ReviewAuditPostgresFixture | undefined;

  beforeAll(async () => {
    fixture = await startReviewAuditFixture();
  }, 180_000);

  afterAll(async () => {
    await fixture?.close();
  });

  const requireFixture = (): ReviewAuditPostgresFixture => {
    if (fixture === undefined) throw new TypeError("fixture not started");
    return fixture;
  };

  const readDashboardData = async (
    projectId: string,
    authorization: AuthorizationContextV2,
    spatialScopeRef?: RiskDashboardReviewsSourceRequestV1["spatialScopeRef"],
  ) => {
    const result = await readAdapterFor(requireFixture(), authorization).readDashboard(
      dashboardRequestFor(projectId, authorization, spatialScopeRef),
    );
    if (result.kind !== "ready") throw new TypeError("review dashboard read failed");
    return result.data;
  };

  it("搜索按任务标识与目标实体命中复核任务，并返回精确主体引用", async () => {
    const projectId = "queue-project-search";
    const authorization = authorizationFor(projectId);
    const seeded = await seedTask(requireFixture(), projectId, "search-target", {
      targetEntityId: "group-search-target",
      requestedAt: "2030-01-01T00:00:05.000Z",
    });
    const taskId = seeded.reviewTaskRef.reference.entityId;
    const reader = readAdapterFor(requireFixture(), authorization);

    const byTaskId = await reader.search(searchRequestFor(projectId, authorization, taskId));
    if (byTaskId.kind !== "ready") throw new TypeError("search by task id failed");
    expect(byTaskId.items).toEqual([
      {
        subjectRef: { kind: "review-task", reference: { entityId: taskId, versionId: "1" } },
        summary: `复核任务 · ${taskId}`,
        recordedAt: "2030-01-01T00:00:05.000000Z",
      },
    ]);

    const byTarget = await reader.search(
      searchRequestFor(projectId, authorization, "group-search-target"),
    );
    if (byTarget.kind !== "ready") throw new TypeError("search by target failed");
    expect(byTarget.items).toEqual(byTaskId.items);
  });

  it("搜索不返回其它工程的复核任务", async () => {
    const ownProject = "queue-project-search-own";
    const otherProject = "queue-project-search-other";
    const own = await seedTask(requireFixture(), ownProject, "search-own", {
      targetEntityId: "group-search-cross",
    });
    const other = await seedTask(requireFixture(), otherProject, "search-other", {
      targetEntityId: "group-search-cross",
    });

    const ownAuthorization = authorizationFor(ownProject);
    const result = await readAdapterFor(requireFixture(), ownAuthorization).search(
      searchRequestFor(ownProject, ownAuthorization, "group-search-cross"),
    );
    if (result.kind !== "ready") throw new TypeError("cross project search failed");
    const ids = result.items.map((item) => item.subjectRef.reference.entityId);
    expect(ids).toEqual([own.reviewTaskRef.reference.entityId]);
    expect(ids).not.toContain(other.reviewTaskRef.reference.entityId);
  });

  it("搜索未命中时返回空成功页而非失败", async () => {
    const projectId = "queue-project-search-empty";
    const authorization = authorizationFor(projectId);
    await seedTask(requireFixture(), projectId, "search-empty");

    const result = await readAdapterFor(requireFixture(), authorization).search(
      searchRequestFor(projectId, authorization, "no-such-review-keyword"),
    );
    expect(result).toEqual({ kind: "ready", items: [] });
  });

  it("搜索无权、伪造上下文与复验失败同形失败，不披露存在性", async () => {
    const projectId = "queue-project-search-denied";
    const authorization = authorizationFor(projectId);
    await seedTask(requireFixture(), projectId, "search-denied-seed");
    const reader = readAdapterFor(requireFixture(), authorization);

    const expectDenied = (result: Awaited<ReturnType<typeof reader.search>>): void => {
      if (result.kind !== "failed") throw new TypeError("expected a failed search");
      expect(result.error.code).toBe("AUTHORIZATION_DENIED");
      expect(result.error.requiredActions).toEqual(READ_ACTIONS);
    };

    // 冻结上下文不持读审计与追溯动作 → 同形授权失败。
    expectDenied(
      await reader.search(
        searchRequestFor(
          projectId,
          authorizationFor(projectId, { actions: ["read-project-business-facts"] }),
          "search-denied",
        ),
      ),
    );

    // 冻结上下文指向其它工程 → 同形授权失败。
    expectDenied(
      await reader.search(
        searchRequestFor(
          projectId,
          authorizationFor("queue-project-search-denied-other"),
          "search-denied",
        ),
      ),
    );

    // 当前授权复验拒绝（撤权后）→ 同形授权失败。
    const revoked = readAdapterFor(
      requireFixture(),
      authorization,
      vi.fn(async () => {
        throw new AccessServiceError({
          code: "AUTHORIZATION_DENIED",
          stage: "verify",
          occurredAt: REVIEW_TEST_TIMESTAMP,
          diagnosticRef: {
            kind: "diagnostic-artifact",
            reference: { entityId: "diagnostic-search-denied", versionId: "1" },
          },
          contextRefs: [],
          retryable: false,
          requiredActions: READ_ACTIONS,
          authorizationPolicyRef: { entityId: "access-policy", versionId: "v1" },
        });
      }),
    );
    expectDenied(await revoked.search(searchRequestFor(projectId, authorization, "search-denied")));
  });

  it("仪表盘复核摘要是工程级口径并按复核类型分组计数", async () => {
    const projectId = "queue-project-dashboard";
    const authorization = authorizationFor(projectId);
    await seedTask(requireFixture(), projectId, "dashboard-group-a");
    await seedTask(requireFixture(), projectId, "dashboard-group-b");
    await seedTask(requireFixture(), projectId, "dashboard-knowledge", {
      reviewType: "knowledge-revision",
    });

    const data = await readDashboardData(projectId, authorization);
    expect(data.pendingCount).toBe(3);
    expect(data.reviewTypeCounts).toEqual([
      { reviewType: "identification-group", count: 2 },
      { reviewType: "knowledge-revision", count: 1 },
    ]);
  });

  it("目标版本被取代的 pending 仍计入工程待决定复核", async () => {
    const projectId = "queue-project-dashboard-stale";
    const authorization = authorizationFor(projectId);
    await seedTask(requireFixture(), projectId, "dashboard-stale-v1", {
      targetEntityId: "group-dashboard-stale",
      targetVersionId: "1",
      waitingRunEntityId: "run-dashboard-stale-1",
      requestedAt: "2030-01-01T00:00:01.000Z",
    });
    await seedTask(requireFixture(), projectId, "dashboard-stale-v2", {
      targetEntityId: "group-dashboard-stale",
      targetVersionId: "2",
      waitingRunEntityId: "run-dashboard-stale-2",
      requestedAt: "2030-01-01T00:00:02.000Z",
    });

    // 队列过期判定随队列读面退场；仪表盘仍按登记状态把两条 pending 都算入工程口径。
    const data = await readDashboardData(projectId, authorization);
    expect(data.pendingCount).toBe(2);
    expect(data.reviewTypeCounts).toEqual([{ reviewType: "identification-group", count: 2 }]);
  });

  it("已决定的复核不再计入待决定数与类型分组", async () => {
    const projectId = "queue-project-dashboard-decided";
    const authorization = authorizationFor(projectId);
    await seedTask(requireFixture(), projectId, "dashboard-decided-group");
    await seedTask(requireFixture(), projectId, "dashboard-decided-knowledge", {
      reviewType: "knowledge-revision",
      decided: true,
    });

    const data = await readDashboardData(projectId, authorization);
    expect(data.pendingCount).toBe(1);
    expect(data.reviewTypeCounts).toEqual([{ reviewType: "identification-group", count: 1 }]);
  });

  it("复核摘要是工程级，不受总览空间选择影响", async () => {
    const projectId = "queue-project-dashboard-spatial";
    const authorization = authorizationFor(projectId);
    await seedTask(requireFixture(), projectId, "dashboard-spatial-a");
    await seedTask(requireFixture(), projectId, "dashboard-spatial-b");

    const engineering = await readDashboardData(projectId, authorization);
    const spatial = await readDashboardData(projectId, authorization, {
      kind: "spatial-scope",
      reference: { entityId: "scope-not-in-this-project", versionId: "1" },
    });
    expect(engineering).toEqual(spatial);
    expect(spatial.pendingCount).toBe(2);
  });

  it("仪表盘复核摘要无权同形失败且不返回计数", async () => {
    const projectId = "queue-project-dashboard-denied";
    const authorization = authorizationFor(projectId);
    await seedTask(requireFixture(), projectId, "dashboard-denied-seed");
    const reader = readAdapterFor(requireFixture(), authorization);

    const expectDenied = (result: RiskDashboardReviewsSourceResultV1): void => {
      expect(result.kind).toBe("failed");
      if (result.kind !== "failed") return;
      expect(result.error.code).toBe("AUTHORIZATION_DENIED");
      expect("data" in result).toBe(false);
    };

    // 冻结上下文不持读审计与追溯动作 → 同形授权失败。
    expectDenied(
      await reader.readDashboard(
        dashboardRequestFor(
          projectId,
          authorizationFor(projectId, { actions: ["read-project-business-facts"] }),
        ),
      ),
    );

    // 冻结上下文指向其它工程 → 同形授权失败。
    expectDenied(
      await reader.readDashboard(
        dashboardRequestFor(projectId, authorizationFor("queue-project-dashboard-other")),
      ),
    );
  });
});
