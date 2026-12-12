/**
 * 合成样本、待甲方复核：本文件所有工程、参与者、命令身份与复核目标均为合成夹具，
 * 不代表生产数据，也不得作为生产回退来源。
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import {
  ACCESS_POLICY_REF_V1,
  AccessServiceError,
  type LocalIdentityAccessV1,
} from "@riskflow/core/access";
import {
  AuthorizationContextV2Schema,
  ReviewQueueReadQueryV1Schema,
  ReviewRequestV1Schema,
  ReviewTodoSourceRequestV1Schema,
  RiskDashboardReviewsSourceRequestV1Schema,
  SearchSourceRequestV1Schema,
  type AuthorizationContextV2,
  type ReviewQueueReadQueryV1,
  type ReviewRequestV1,
  type ReviewTargetRefV1,
  type ReviewTodoSourceRequestV1,
  type RiskDashboardReviewsSourceRequestV1,
  type RiskDashboardReviewsSourceResultV1,
  type SearchSourceRequestV1,
} from "@riskflow/contracts/ports";
import type { ActionV1 } from "@riskflow/contracts/vocabulary";

import {
  PostgresReviewAuditAdapter,
  PostgresReviewQueueReadAdapter,
} from "../../src/review-audit/index.js";
import {
  startReviewAuditFixture,
  REVIEW_TEST_TIMESTAMP,
  type ReviewAuditPostgresFixture,
} from "./fixture.js";

const nextId = (() => {
  let count = 0;
  return (prefix: string): string => `${prefix}-${++count}`;
})();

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
    grantedActions: options.actions ?? [
      "submit-rule-and-knowledge-revision",
      "accept-identification-results",
      "accept-or-revise-scoring",
      "adopt-and-close-response",
      "approve-calibration",
      "read-audit-and-trace",
    ],
    spatialScopeRefs: [],
    sourceAccessGrantRefs: [],
    authorizationPolicyRef: { entityId: "access-policy", versionId: "v1" },
    decidedAt: REVIEW_TEST_TIMESTAMP,
    invocation: { kind: "human" },
  });

const requestFor = (options: {
  readonly suffix: string;
  readonly projectId?: string;
  readonly issuedAt?: string;
  readonly reviewType?: "identification-group" | "knowledge-revision";
  readonly targetEntityId?: string;
  readonly targetVersionId?: string;
  readonly waitingRunEntityId?: string;
  readonly authorization?: AuthorizationContextV2;
}): ReviewRequestV1 => {
  const projectId = options.projectId ?? options.authorization?.projectId ?? "project-1";
  const reviewType = options.reviewType ?? "identification-group";
  const targetRef = {
    kind: reviewType,
    reference: {
      entityId: options.targetEntityId ?? `target-${options.suffix}`,
      versionId: options.targetVersionId ?? "1",
    },
  } as ReviewTargetRefV1;
  return ReviewRequestV1Schema.parse({
    kind: "request-review",
    commandId: nextId(`request-${options.suffix}`),
    idempotencyKey: nextId(`idempotency-${options.suffix}`),
    projectId,
    actorId: options.authorization?.actorId ?? "actor-1",
    issuedAt: options.issuedAt ?? REVIEW_TEST_TIMESTAMP,
    authorization: options.authorization ?? authorizationFor(projectId),
    payload: {
      reviewType,
      targetRef,
      validationSnapshotRef: {
        kind: "validation-snapshot",
        reference: { entityId: `validation-${options.suffix}`, versionId: "1" },
      },
      evidenceSnapshotRef: {
        kind: "evidence-snapshot",
        reference: { entityId: `evidence-${options.suffix}`, versionId: "1" },
      },
      waitingRunRef: {
        kind: "workflow-run",
        reference: {
          entityId: options.waitingRunEntityId ?? `run-${options.suffix}`,
          versionId: "1",
        },
      },
      reviewPolicyRef: { entityId: "review-policy", versionId: "1" },
    },
  });
};

const queueQueryFor = (
  projectId: string,
  authorization: AuthorizationContextV2,
  payload: ReviewQueueReadQueryV1["payload"] = {},
): ReviewQueueReadQueryV1 =>
  ReviewQueueReadQueryV1Schema.parse({
    queryId: nextId("queue-query"),
    projectId,
    actorId: authorization.actorId,
    requestedAt: REVIEW_TEST_TIMESTAMP,
    authorization,
    kind: "queue-read",
    payload,
  });

/** 搜索与待办共用同一读取时间上界：晚于全部夹具登记时间。 */
const READ_AS_OF = "2030-01-01T00:01:00.000000Z";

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

const todoRequestFor = (
  projectId: string,
  authorization: AuthorizationContextV2,
  options: {
    readonly after?: ReviewTodoSourceRequestV1["after"];
    readonly pageSize?: number;
  } = {},
): ReviewTodoSourceRequestV1 =>
  ReviewTodoSourceRequestV1Schema.parse({
    queryId: nextId("todo-query"),
    projectId,
    actorId: authorization.actorId,
    requestedAt: REVIEW_TEST_TIMESTAMP,
    authorization,
    source: "reviews",
    asOf: READ_AS_OF,
    ...(options.after === undefined ? {} : { after: options.after }),
    pageSize: options.pageSize ?? 10,
  });

const makeAccess = (authorization: AuthorizationContextV2) => {
  const verify = vi.fn(async () => ({
    context: authorization,
    contextRef: authorization.authorizationContextRef,
    redacted: false,
  }));
  return { verify, access: { verify } as unknown as LocalIdentityAccessV1 };
};

describe.sequential("PostgreSQL review queue read adapter (C33)", () => {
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

  const writeAdapterFor = (authorization: AuthorizationContextV2): PostgresReviewAuditAdapter =>
    new PostgresReviewAuditAdapter({
      db: requireFixture().runtime.db,
      transactionUnit: requireFixture().transactionUnit,
      access: makeAccess(authorization).access,
      now: () => new Date("2030-01-01T00:00:01.000Z"),
    });

  const readAdapterFor = (
    authorization: AuthorizationContextV2,
    verify?: ReturnType<typeof vi.fn>,
  ): PostgresReviewQueueReadAdapter =>
    new PostgresReviewQueueReadAdapter({
      db: requireFixture().runtime.db,
      authorization: { verify: verify ?? makeAccess(authorization).verify },
    });

  const requestTask = async (
    authorization: AuthorizationContextV2,
    options: Parameters<typeof requestFor>[0],
  ) => {
    const request = requestFor({ ...options, authorization });
    const result = await writeAdapterFor(authorization).requestReview(request);
    if (result.kind !== "succeeded") throw new TypeError("requestReview seeding failed");
    return { request, reviewTaskRef: result.result.reviewTaskRef };
  };

  it("返回携带完整任务引用的有界分页条目，游标稳定且不伪造触发原因", async () => {
    const projectId = "queue-project-page";
    const authorization = authorizationFor(projectId);
    const seeded = [
      await requestTask(authorization, { suffix: "page-a", issuedAt: "2030-01-01T00:00:01.000Z" }),
      await requestTask(authorization, { suffix: "page-b", issuedAt: "2030-01-01T00:00:02.000Z" }),
      await requestTask(authorization, { suffix: "page-c", issuedAt: "2030-01-01T00:00:03.000Z" }),
    ];
    const reader = readAdapterFor(authorization);

    const first = await reader.read(queueQueryFor(projectId, authorization, { pageSize: 2 }));
    if (first.kind !== "succeeded") throw new TypeError("first page read failed");
    expect(first.result.items.map((item) => item.reviewTaskRef)).toEqual(
      seeded.slice(0, 2).map((task) => task.reviewTaskRef),
    );
    const firstItem = first.result.items[0]!;
    expect(firstItem.reviewType).toBe("identification-group");
    expect(firstItem.submittedAt).toBe("2030-01-01T00:00:01.000Z");
    expect(firstItem.status).toBe("pending");
    expect(firstItem.stale).toBe(false);
    expect("triggerReason" in firstItem).toBe(false);

    const second = await reader.read(
      queueQueryFor(projectId, authorization, {
        pageSize: 2,
        cursor: first.result.nextCursor,
      }),
    );
    if (second.kind !== "succeeded") throw new TypeError("second page read failed");
    expect(second.result.items.map((item) => item.reviewTaskRef)).toEqual([
      seeded[2]!.reviewTaskRef,
    ]);
    expect(second.result.nextCursor).toBeUndefined();

    // 重复读取同一游标得到同一内容，不追加业务事实。
    const replay = await reader.read(
      queueQueryFor(projectId, authorization, {
        pageSize: 2,
        cursor: first.result.nextCursor,
      }),
    );
    expect(replay).toEqual(second);
  });

  it("按复核类型与状态筛选，队列条目可直接构造 decide-review 命令", async () => {
    const projectId = "queue-project-filter";
    const authorization = authorizationFor(projectId);
    const writer = writeAdapterFor(authorization);
    const group = await requestTask(authorization, { suffix: "filter-group" });
    const knowledge = await requestTask(authorization, {
      suffix: "filter-knowledge",
      reviewType: "knowledge-revision",
    });
    const decision = await writer.decideReview({
      kind: "decide-review",
      commandId: nextId("decide-filter"),
      idempotencyKey: nextId("idempotency-decide-filter"),
      projectId,
      actorId: authorization.actorId,
      issuedAt: REVIEW_TEST_TIMESTAMP,
      authorization,
      payload: {
        reviewTaskRef: knowledge.reviewTaskRef,
        targetRef: knowledge.request.payload.targetRef,
        decision: { reviewType: "knowledge-revision", kind: "approve-publication" },
        reasonCode: "reviewed",
      },
    });
    if (decision.kind !== "succeeded") throw new TypeError("decideReview seeding failed");

    const reader = readAdapterFor(authorization);
    const byType = await reader.read(
      queueQueryFor(projectId, authorization, { reviewType: "knowledge-revision" }),
    );
    if (byType.kind !== "succeeded") throw new TypeError("reviewType filter read failed");
    expect(byType.result.items.map((item) => item.reviewTaskRef)).toEqual([
      knowledge.reviewTaskRef,
    ]);
    expect(byType.result.items[0]!.status).toBe("decided");

    const pending = await reader.read(
      queueQueryFor(projectId, authorization, { status: "pending" }),
    );
    if (pending.kind !== "succeeded") throw new TypeError("status filter read failed");
    expect(pending.result.items.map((item) => item.reviewTaskRef)).toEqual([group.reviewTaskRef]);
  });

  it("目标版本被取代或任务被替代时由拥有方计算过期标记", async () => {
    const projectId = "queue-project-stale";
    const authorization = authorizationFor(projectId);
    const writer = writeAdapterFor(authorization);

    // 已决定任务：目标实体随后出现更新目标版本的更晚任务 → 过期。
    const decidedV1 = await requestTask(authorization, {
      suffix: "stale-decided",
      targetEntityId: "group-stale-decided",
      targetVersionId: "1",
      waitingRunEntityId: "run-stale-decided-1",
      issuedAt: "2030-01-01T00:00:01.000Z",
    });
    const decision = await writer.decideReview({
      kind: "decide-review",
      commandId: nextId("decide-stale"),
      idempotencyKey: nextId("idempotency-decide-stale"),
      projectId,
      actorId: authorization.actorId,
      issuedAt: REVIEW_TEST_TIMESTAMP,
      authorization,
      payload: {
        reviewTaskRef: decidedV1.reviewTaskRef,
        targetRef: decidedV1.request.payload.targetRef,
        decision: { reviewType: "identification-group", kind: "approve-unchanged" },
        reasonCode: "reviewed",
      },
    });
    if (decision.kind !== "succeeded") throw new TypeError("decideReview seeding failed");
    const newerV2 = await requestTask(authorization, {
      suffix: "stale-decided-v2",
      targetEntityId: "group-stale-decided",
      targetVersionId: "2",
      waitingRunEntityId: "run-stale-decided-2",
      issuedAt: "2030-01-01T00:00:02.000Z",
    });

    // 待处理任务被同目标更新版本的请求取代 → status superseded，过期。
    const supersededV1 = await requestTask(authorization, {
      suffix: "stale-pending",
      targetEntityId: "group-stale-pending",
      targetVersionId: "1",
      waitingRunEntityId: "run-stale-pending",
      issuedAt: "2030-01-01T00:00:03.000Z",
    });
    const replacementV2 = await requestTask(authorization, {
      suffix: "stale-pending-v2",
      targetEntityId: "group-stale-pending",
      targetVersionId: "2",
      waitingRunEntityId: "run-stale-pending",
      issuedAt: "2030-01-01T00:00:04.000Z",
    });

    const reader = readAdapterFor(authorization);
    const result = await reader.read(queueQueryFor(projectId, authorization));
    if (result.kind !== "succeeded") throw new TypeError("queue read failed");
    const byTaskId = new Map(
      result.result.items.map((item) => [item.reviewTaskRef.reference.entityId, item]),
    );
    expect(byTaskId.get(decidedV1.reviewTaskRef.reference.entityId)).toMatchObject({
      status: "decided",
      stale: true,
    });
    expect(byTaskId.get(newerV2.reviewTaskRef.reference.entityId)).toMatchObject({
      status: "pending",
      stale: false,
    });
    expect(byTaskId.get(supersededV1.reviewTaskRef.reference.entityId)).toMatchObject({
      status: "superseded",
      stale: true,
    });
    expect(byTaskId.get(replacementV2.reviewTaskRef.reference.entityId)).toMatchObject({
      status: "pending",
      stale: false,
    });
  });

  it("无权、伪造上下文、复验失败与游标篡改同形失败，跨工程返回空页", async () => {
    const projectId = "queue-project-denied";
    const authorization = authorizationFor(projectId);
    await requestTask(authorization, { suffix: "denied-seed" });
    const reader = readAdapterFor(authorization);

    const expectDenied = (result: Awaited<ReturnType<typeof reader.read>>): void => {
      if (result.kind !== "failed") throw new TypeError("expected a failed result");
      expect(result.error.code).toBe("AUTHORIZATION_DENIED");
      expect(result.error.category).toBe("authorization");
      expect(result.error.stageCode).toBe("review-audit.queue-read");
      expect(result.error).toMatchObject({
        retryable: false,
        requiredActions: ["read-audit-and-trace"],
        // 拒权错误引用当前授权策略版本；随策略升版变化，不在此钉死具体版本号。
        authorizationPolicyRef: ACCESS_POLICY_REF_V1,
      });
    };

    // 冻结上下文不持复核读能力：契约解析失败且呈伪造形状 → 同形授权失败。
    const noCapability = authorizationFor(projectId, {
      actions: ["submit-rule-and-knowledge-revision"],
    });
    expectDenied(
      await reader.read({
        queryId: nextId("queue-query"),
        projectId,
        actorId: noCapability.actorId,
        requestedAt: REVIEW_TEST_TIMESTAMP,
        authorization: noCapability,
        kind: "queue-read",
        payload: {},
      } as ReviewQueueReadQueryV1),
    );

    // 冻结上下文指向其它工程 → 同形授权失败。
    const crossProject = authorizationFor("queue-project-other");
    expectDenied(
      await reader.read({
        queryId: nextId("queue-query"),
        projectId,
        actorId: crossProject.actorId,
        requestedAt: REVIEW_TEST_TIMESTAMP,
        authorization: crossProject,
        kind: "queue-read",
        payload: {},
      } as ReviewQueueReadQueryV1),
    );

    // 当前授权复验拒绝（撤权后）→ 同形授权失败。
    const denial = new AccessServiceError({
      code: "AUTHORIZATION_DENIED",
      stage: "verify",
      occurredAt: REVIEW_TEST_TIMESTAMP,
      diagnosticRef: {
        kind: "diagnostic-artifact",
        reference: { entityId: "diagnostic-queue-denied", versionId: "1" },
      },
      contextRefs: [],
      retryable: false,
      requiredActions: ["read-audit-and-trace"],
      authorizationPolicyRef: { entityId: "access-policy", versionId: "v1" },
    });
    const revokedReader = readAdapterFor(
      authorization,
      vi.fn(async () => {
        throw denial;
      }),
    );
    expectDenied(await revokedReader.read(queueQueryFor(projectId, authorization)));

    // 游标篡改 → 同形授权失败，不披露区段可见性。
    expectDenied(
      await reader.read(queueQueryFor(projectId, authorization, { cursor: "cursor-9" })),
    );

    // 合法但无可见行的工程 → 空页而非失败。
    const emptyAuthorization = authorizationFor("queue-project-empty");
    const empty = await readAdapterFor(emptyAuthorization).read(
      queueQueryFor("queue-project-empty", emptyAuthorization),
    );
    if (empty.kind !== "succeeded") throw new TypeError("empty project read failed");
    expect(empty.result.items).toEqual([]);
    expect(empty.result.nextCursor).toBeUndefined();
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

  const readDashboardData = async (
    projectId: string,
    authorization: AuthorizationContextV2,
    spatialScopeRef?: RiskDashboardReviewsSourceRequestV1["spatialScopeRef"],
  ) => {
    const result = await readAdapterFor(authorization).readDashboard(
      dashboardRequestFor(projectId, authorization, spatialScopeRef),
    );
    if (result.kind !== "ready") throw new TypeError("review dashboard read failed");
    return result.data;
  };

  it("仪表盘复核摘要是工程级口径并按复核类型分组计数", async () => {
    const projectId = "queue-project-dashboard";
    const authorization = authorizationFor(projectId);
    await requestTask(authorization, { suffix: "dashboard-group-a" });
    await requestTask(authorization, { suffix: "dashboard-group-b" });
    await requestTask(authorization, {
      suffix: "dashboard-knowledge",
      reviewType: "knowledge-revision",
    });

    const data = await readDashboardData(projectId, authorization);
    expect(data.pendingCount).toBe(3);
    expect(data.reviewTypeCounts).toEqual([
      { reviewType: "identification-group", count: 2 },
      { reviewType: "knowledge-revision", count: 1 },
    ]);
  });

  it("目标版本被取代的 stale pending 仍计入工程待决定复核", async () => {
    const projectId = "queue-project-dashboard-stale";
    const authorization = authorizationFor(projectId);
    const staleV1 = await requestTask(authorization, {
      suffix: "dashboard-stale-v1",
      targetEntityId: "group-dashboard-stale",
      targetVersionId: "1",
      waitingRunEntityId: "run-dashboard-stale-1",
      issuedAt: "2030-01-01T00:00:01.000Z",
    });
    await requestTask(authorization, {
      suffix: "dashboard-stale-v2",
      targetEntityId: "group-dashboard-stale",
      targetVersionId: "2",
      waitingRunEntityId: "run-dashboard-stale-2",
      issuedAt: "2030-01-01T00:00:02.000Z",
    });

    // 队列口径确认被取代的目标版本仍是 pending 且 stale。
    const queue = await readAdapterFor(authorization).read(queueQueryFor(projectId, authorization));
    if (queue.kind !== "succeeded") throw new TypeError("queue read failed");
    expect(
      queue.result.items.find(
        (item) =>
          item.reviewTaskRef.reference.entityId === staleV1.reviewTaskRef.reference.entityId,
      ),
    ).toMatchObject({ status: "pending", stale: true });

    // stale 不等于已决定：仪表盘仍把两条 pending 都算入工程口径。
    const data = await readDashboardData(projectId, authorization);
    expect(data.pendingCount).toBe(2);
    expect(data.reviewTypeCounts).toEqual([{ reviewType: "identification-group", count: 2 }]);
  });

  it("已决定的复核不再计入待决定数与类型分组", async () => {
    const projectId = "queue-project-dashboard-decided";
    const authorization = authorizationFor(projectId);
    await requestTask(authorization, { suffix: "dashboard-decided-group" });
    const knowledge = await requestTask(authorization, {
      suffix: "dashboard-decided-knowledge",
      reviewType: "knowledge-revision",
    });
    const decision = await writeAdapterFor(authorization).decideReview({
      kind: "decide-review",
      commandId: nextId("decide-dashboard"),
      idempotencyKey: nextId("idempotency-decide-dashboard"),
      projectId,
      actorId: authorization.actorId,
      issuedAt: REVIEW_TEST_TIMESTAMP,
      authorization,
      payload: {
        reviewTaskRef: knowledge.reviewTaskRef,
        targetRef: knowledge.request.payload.targetRef,
        decision: { reviewType: "knowledge-revision", kind: "approve-publication" },
        reasonCode: "reviewed",
      },
    });
    if (decision.kind !== "succeeded") throw new TypeError("decideReview seeding failed");

    const data = await readDashboardData(projectId, authorization);
    expect(data.pendingCount).toBe(1);
    expect(data.reviewTypeCounts).toEqual([{ reviewType: "identification-group", count: 1 }]);
  });

  it("复核摘要是工程级，不受总览空间选择影响", async () => {
    const projectId = "queue-project-dashboard-spatial";
    const authorization = authorizationFor(projectId);
    await requestTask(authorization, { suffix: "dashboard-spatial-a" });
    await requestTask(authorization, { suffix: "dashboard-spatial-b" });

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
    await requestTask(authorization, { suffix: "dashboard-denied-seed" });
    const reader = readAdapterFor(authorization);

    const expectDenied = (result: RiskDashboardReviewsSourceResultV1): void => {
      expect(result.kind).toBe("failed");
      if (result.kind !== "failed") return;
      expect(result.error.code).toBe("AUTHORIZATION_DENIED");
      expect("data" in result).toBe(false);
    };

    // 冻结上下文不持复核读能力 → 同形授权失败。
    expectDenied(
      await reader.readDashboard(
        dashboardRequestFor(
          projectId,
          authorizationFor(projectId, { actions: ["submit-rule-and-knowledge-revision"] }),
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

  it("搜索按任务标识与目标实体命中复核任务，并返回精确主体引用", async () => {
    const projectId = "queue-project-search";
    const authorization = authorizationFor(projectId);
    const seeded = await requestTask(authorization, {
      suffix: "search-target",
      targetEntityId: "group-search-target",
      issuedAt: "2030-01-01T00:00:05.000Z",
    });
    const taskId = seeded.reviewTaskRef.reference.entityId;
    const reader = readAdapterFor(authorization);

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
    const own = await requestTask(authorizationFor(ownProject), {
      suffix: "search-own",
      targetEntityId: "group-search-cross",
    });
    const other = await requestTask(authorizationFor(otherProject), {
      suffix: "search-other",
      targetEntityId: "group-search-cross",
    });

    const ownAuthorization = authorizationFor(ownProject);
    const result = await readAdapterFor(ownAuthorization).search(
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
    await requestTask(authorization, { suffix: "search-empty" });

    const result = await readAdapterFor(authorization).search(
      searchRequestFor(projectId, authorization, "no-such-review-keyword"),
    );
    expect(result).toEqual({ kind: "ready", items: [] });
  });

  it("待办只返回 pending 复核任务，不含已决定与已取代任务", async () => {
    const projectId = "queue-project-todo-pending";
    const authorization = authorizationFor(projectId);
    const pending = await requestTask(authorization, {
      suffix: "todo-pending",
      issuedAt: "2030-01-01T00:00:01.000Z",
    });
    const decided = await requestTask(authorization, {
      suffix: "todo-decided",
      issuedAt: "2030-01-01T00:00:02.000Z",
    });
    const decision = await writeAdapterFor(authorization).decideReview({
      kind: "decide-review",
      commandId: nextId("decide-todo"),
      idempotencyKey: nextId("idempotency-decide-todo"),
      projectId,
      actorId: authorization.actorId,
      issuedAt: REVIEW_TEST_TIMESTAMP,
      authorization,
      payload: {
        reviewTaskRef: decided.reviewTaskRef,
        targetRef: decided.request.payload.targetRef,
        decision: { reviewType: "identification-group", kind: "approve-unchanged" },
        reasonCode: "reviewed",
      },
    });
    if (decision.kind !== "succeeded") throw new TypeError("decideReview seeding failed");

    // 同等待运行同目标实体换目标版本 → 旧 pending 行转 superseded。
    const superseded = await requestTask(authorization, {
      suffix: "todo-superseded",
      targetEntityId: "group-todo-superseded",
      targetVersionId: "1",
      waitingRunEntityId: "run-todo-superseded",
      issuedAt: "2030-01-01T00:00:03.000Z",
    });
    const replacement = await requestTask(authorization, {
      suffix: "todo-superseded-v2",
      targetEntityId: "group-todo-superseded",
      targetVersionId: "2",
      waitingRunEntityId: "run-todo-superseded",
      issuedAt: "2030-01-01T00:00:04.000Z",
    });

    const result = await readAdapterFor(authorization).readTodo(
      todoRequestFor(projectId, authorization),
    );
    if (result.kind !== "ready") throw new TypeError("todo read failed");
    const ids = result.items.map((item) => item.subjectRef.reference.entityId);
    expect(ids).toEqual([
      pending.reviewTaskRef.reference.entityId,
      replacement.reviewTaskRef.reference.entityId,
    ]);
    expect(ids).not.toContain(decided.reviewTaskRef.reference.entityId);
    expect(ids).not.toContain(superseded.reviewTaskRef.reference.entityId);
    for (const item of result.items) {
      if (item.source !== "reviews") throw new TypeError("unexpected todo source");
      expect(item.item.status).toBe("pending");
      // 内层沿用队列条目的毫秒形状；外层是排序键，必须是微秒形状。
      expect(item.item.submittedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u);
      expect(item.submittedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/u);
    }
  });

  it("待办包含目标版本被取代的 stale pending 并标记 stale", async () => {
    const projectId = "queue-project-todo-stale";
    const authorization = authorizationFor(projectId);
    const stale = await requestTask(authorization, {
      suffix: "todo-stale-v1",
      targetEntityId: "group-todo-stale",
      targetVersionId: "1",
      waitingRunEntityId: "run-todo-stale-1",
      issuedAt: "2030-01-01T00:00:01.000Z",
    });
    // 不同等待运行 → 前一条不被取代，仍为 pending，但目标版本已被更新版本顶替。
    const current = await requestTask(authorization, {
      suffix: "todo-stale-v2",
      targetEntityId: "group-todo-stale",
      targetVersionId: "2",
      waitingRunEntityId: "run-todo-stale-2",
      issuedAt: "2030-01-01T00:00:02.000Z",
    });

    const result = await readAdapterFor(authorization).readTodo(
      todoRequestFor(projectId, authorization),
    );
    if (result.kind !== "ready") throw new TypeError("todo read failed");
    const byId = new Map(result.items.map((item) => [item.subjectRef.reference.entityId, item]));
    const staleItem = byId.get(stale.reviewTaskRef.reference.entityId);
    const currentItem = byId.get(current.reviewTaskRef.reference.entityId);
    if (staleItem === undefined || currentItem === undefined) {
      throw new TypeError("todo items missing");
    }
    expect(staleItem.item).toMatchObject({ status: "pending", stale: true });
    expect(currentItem.item).toMatchObject({ status: "pending", stale: false });
  });

  it("待办续页按提交时间键集继续，无重复无遗漏", async () => {
    const projectId = "queue-project-todo-keyset";
    const authorization = authorizationFor(projectId);
    const seeded = [
      await requestTask(authorization, {
        suffix: "todo-keyset-a",
        issuedAt: "2030-01-01T00:00:01.000Z",
      }),
      await requestTask(authorization, {
        suffix: "todo-keyset-b",
        issuedAt: "2030-01-01T00:00:02.000Z",
      }),
      await requestTask(authorization, {
        suffix: "todo-keyset-c",
        issuedAt: "2030-01-01T00:00:03.000Z",
      }),
    ];

    const reader = readAdapterFor(authorization);
    const first = await reader.readTodo(todoRequestFor(projectId, authorization, { pageSize: 2 }));
    if (first.kind !== "ready" || first.nextAfter === undefined) {
      throw new TypeError("first todo page failed");
    }
    expect(first.items.map((item) => item.subjectRef.reference.entityId)).toEqual(
      seeded.slice(0, 2).map((task) => task.reviewTaskRef.reference.entityId),
    );
    expect(first.nextAfter.submittedAt).toBe("2030-01-01T00:00:02.000000Z");

    const second = await reader.readTodo(
      todoRequestFor(projectId, authorization, { pageSize: 2, after: first.nextAfter }),
    );
    if (second.kind !== "ready") throw new TypeError("second todo page failed");
    expect(second.items.map((item) => item.subjectRef.reference.entityId)).toEqual([
      seeded[2]!.reviewTaskRef.reference.entityId,
    ]);
    expect(second.nextAfter).toBeUndefined();

    const ids = [...first.items, ...second.items].map((item) => item.subjectRef.reference.entityId);
    expect(new Set(ids).size).toBe(seeded.length);
  });

  it("待办事项不输出触发原因、风险标识与助手关联", async () => {
    const projectId = "queue-project-todo-absent";
    const authorization = authorizationFor(projectId);
    await requestTask(authorization, { suffix: "todo-absent" });

    const result = await readAdapterFor(authorization).readTodo(
      todoRequestFor(projectId, authorization),
    );
    if (result.kind !== "ready") throw new TypeError("todo read failed");
    expect(result.items.length).toBeGreaterThan(0);
    for (const item of result.items) {
      if (item.source !== "reviews") throw new TypeError("unexpected todo source");
      // 复核任务登记行没有触发原因列、没有可比风险等级，也没有助手读缝：一律省略而非伪造。
      expect("triggerReason" in item.item).toBe(false);
      expect("risk" in item).toBe(false);
      expect("agentAssociation" in item).toBe(false);
      expect("availableReason" in item).toBe(false);
    }
  });
});
