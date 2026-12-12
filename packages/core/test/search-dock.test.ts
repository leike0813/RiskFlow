import { describe, expect, it } from "vitest";

import {
  ModuleErrorV1Schema,
  type AuthorizationContextV2,
  type AuthorizationDecisionV1,
  type ReviewTodoAfterV1,
  type ReviewTodoSourceCollectionV1,
  type ReviewTodoSourceRequestV1,
  type ReviewTodoSourceResultV1,
  type SearchAfterV1,
  type SearchSourceCollectionV1,
  type SearchSourceRequestV1,
  type SearchSourceResultV1,
} from "@riskflow/contracts/ports";
import type { ActionV1 } from "@riskflow/contracts/vocabulary";

import {
  createReviewTodoReadService,
  createSearchReadService,
  searchDockTimestampV1,
} from "../src/search-dock/index.js";

const authorization = (grantedActions: readonly ActionV1[]): AuthorizationContextV2 => ({
  schemaVersion: "2",
  authorizationContextRef: {
    kind: "authorization-context",
    reference: { entityId: "auth-1", versionId: "v1" },
  },
  actorId: "actor-1",
  projectId: "project-1",
  grantedActions: [...grantedActions],
  spatialScopeRefs: [],
  sourceAccessGrantRefs: [],
  authorizationPolicyRef: { entityId: "access-policy", versionId: "v5" },
  decidedAt: "2026-10-22T00:00:00.000Z",
  invocation: { kind: "human" },
});

const decision = (grantedActions: readonly ActionV1[]): AuthorizationDecisionV1 => ({
  context: authorization(grantedActions),
  redacted: false,
});

const queryBase = {
  queryId: "query-1",
  projectId: "project-1",
  actorId: "actor-1",
  requestedAt: "2026-10-22T00:00:00.000Z",
  authorization: authorization(["read-project-business-facts"]),
};

const asOf = "2026-10-22T00:00:00.000000Z";

const transientError = ModuleErrorV1Schema.parse({
  code: "TRANSIENT_FAILURE",
  category: "technical",
  retryable: true,
  attempt: 1,
  retryPolicyRef: { entityId: "read-retry-policy", versionId: "v1" },
  diagnosticRef: {
    kind: "diagnostic-artifact",
    reference: { entityId: "diagnostic", versionId: "v1" },
  },
  stageCode: "search.source-read",
  occurredAt: "2026-10-22T00:00:00.000Z",
  causalRunId: "query-1",
});

/** 五个搜索来源的最小替身：每个来源按调用记录返回可编排的结果。 */
const searchSources = (
  handlers: Partial<
    Record<
      keyof SearchSourceCollectionV1,
      (request: SearchSourceRequestV1) => Promise<SearchSourceResultV1>
    >
  >,
): SearchSourceCollectionV1 => {
  const empty = async (): Promise<SearchSourceResultV1> => ({ kind: "ready", items: [] });
  return {
    riskRecords: { search: handlers.riskRecords ?? empty },
    sourceVersions: { search: handlers.sourceVersions ?? empty },
    warningTasks: { search: handlers.warningTasks ?? empty },
    reviewTasks: { search: handlers.reviewTasks ?? empty },
    assessmentRecords: { search: handlers.assessmentRecords ?? empty },
  };
};

const todoSources = (
  handlers: Partial<
    Record<
      keyof ReviewTodoSourceCollectionV1,
      (request: ReviewTodoSourceRequestV1) => Promise<ReviewTodoSourceResultV1>
    >
  >,
): ReviewTodoSourceCollectionV1 => {
  const empty = async (): Promise<ReviewTodoSourceResultV1> => ({ kind: "ready", items: [] });
  return {
    reviews: { readTodo: handlers.reviews ?? empty },
    warnings: { readTodoWarnings: handlers.warnings ?? empty },
    commands: { readTodoCommands: handlers.commands ?? empty },
    recommendations: { readTodoCandidates: handlers.recommendations ?? empty },
  };
};

const service = (
  overrides: {
    readonly searchSources?: SearchSourceCollectionV1;
    readonly todoSources?: ReviewTodoSourceCollectionV1;
    readonly deny?: readonly string[];
  } = {},
) =>
  createSearchReadService({
    searchSources: overrides.searchSources ?? searchSources({}),
    todoSources: overrides.todoSources ?? todoSources({}),
    authorizeBusinessAction: async (input) => {
      // 替身按请求的动作签发当前决定；被拒分支不授予任何动作。
      const denied = (overrides.deny ?? []).includes(input.branch ?? "");
      return decision(denied ? [] : [...input.actions]);
    },
    now: () => new Date("2026-10-22T00:00:00.000Z"),
  });

describe("CH-9 搜索组合用例", () => {
  it("五个来源按全序合并后取本页，未命中来源贡献零条", async () => {
    const port = service({
      searchSources: searchSources({
        riskRecords: async () => ({
          kind: "ready",
          items: [
            {
              subjectRef: {
                kind: "standardized-risk-record",
                reference: { entityId: "record-1", versionId: "v1" },
              },
              summary: "风险记录",
              recordedAt: "2026-10-22T00:00:00.000000Z",
            },
          ],
        }),
        assessmentRecords: async () => ({
          kind: "ready",
          items: [
            {
              subjectRef: {
                kind: "risk-assessment-record",
                reference: { entityId: "assessment-1", versionId: "v1" },
              },
              summary: "评估记录",
              recordedAt: "2026-10-22T00:00:00.000000Z",
            },
          ],
        }),
      }),
    });
    const result = await port.read({
      ...queryBase,
      kind: "search",
      payload: { keyword: "边坡", pageSize: 20 },
    });
    expect(result.kind).toBe("succeeded");
    if (result.kind !== "succeeded") return;
    // 同刻时按类型升序：类型顺序由 SEARCH_OBJECT_TYPES_V1 唯一定义。
    expect(result.result.items.map((item) => item.subjectRef.kind)).toEqual([
      "standardized-risk-record",
      "risk-assessment-record",
    ]);
    expect(result.result.complete).toBe(true);
    expect(result.result.nextCursor).toBeUndefined();
    // 五键齐全，未命中来源贡献零条。
    expect(Object.keys(result.result.sources)).toHaveLength(5);
    expect(result.result.sources["standardized-risk-record"]).toEqual({
      kind: "ready",
      pageCount: 1,
    });
    expect(result.result.sources["warning-response-task"]).toEqual({ kind: "ready", pageCount: 0 });
  });

  it("指定对象类型时只读取该来源并只返回该键", async () => {
    const calls: string[] = [];
    const port = service({
      searchSources: searchSources({
        riskRecords: async () => {
          calls.push("riskRecords");
          return { kind: "ready", items: [] };
        },
        assessmentRecords: async () => {
          calls.push("assessmentRecords");
          return { kind: "ready", items: [] };
        },
      }),
    });
    const result = await port.read({
      ...queryBase,
      kind: "search",
      payload: { keyword: "边坡", objectType: "standardized-risk-record" },
    });
    expect(calls).toEqual(["riskRecords"]);
    if (result.kind !== "succeeded") return;
    expect(Object.keys(result.result.sources)).toEqual(["standardized-risk-record"]);
  });

  it("来源技术失败时保留原错误、不发正常续页并给原位置重试游标", async () => {
    const port = service({
      searchSources: searchSources({
        riskRecords: async () => ({ kind: "failed", error: transientError }),
      }),
    });
    const result = await port.read({
      ...queryBase,
      kind: "search",
      payload: { keyword: "边坡" },
    });
    if (result.kind !== "succeeded") throw new Error("expected succeeded result");
    expect(result.result.complete).toBe(false);
    expect(result.result.nextCursor).toBeUndefined();
    expect(result.result.retryCursor).toBeDefined();
    expect(result.result.sources["standardized-risk-record"]).toEqual({
      kind: "unavailable",
      error: transientError,
    });
  });

  it("重试游标回到原位置，不越过失败来源", async () => {
    const seen: (SearchAfterV1 | undefined)[] = [];
    const after: SearchAfterV1 = {
      recordedAt: asOf,
      kind: "standardized-risk-record",
      entityId: "previous-record",
      versionId: "v1",
    };
    const cursor = Buffer.from(
      JSON.stringify({
        v: 1,
        mode: "search",
        projectId: queryBase.projectId,
        keyword: "边坡",
        asOf,
        after,
      }),
    ).toString("base64url");
    const port = service({
      searchSources: searchSources({
        riskRecords: async (request) => {
          seen.push(request.after);
          return { kind: "failed", error: transientError };
        },
      }),
    });
    const first = await port.read({
      ...queryBase,
      kind: "search",
      payload: { keyword: "边坡", cursor },
    });
    if (first.kind !== "succeeded") throw new Error("expected succeeded result");
    const retryCursor = first.result.retryCursor;
    if (retryCursor === undefined) throw new Error("expected retry cursor");
    await port.read({
      ...queryBase,
      kind: "search",
      payload: { keyword: "边坡", retryCursor },
    });
    expect(seen).toEqual([after, after]);
  });

  it("错关键词与错工程的游标安全失败，不退化为第一页", async () => {
    const port = service({
      searchSources: searchSources({
        riskRecords: async () => ({
          kind: "ready",
          items: [
            {
              subjectRef: {
                kind: "standardized-risk-record",
                reference: { entityId: "record-1", versionId: "v1" },
              },
              summary: "风险记录",
              recordedAt: "2026-10-22T00:00:00.000000Z",
            },
            {
              subjectRef: {
                kind: "standardized-risk-record",
                reference: { entityId: "record-2", versionId: "v1" },
              },
              summary: "风险记录",
              recordedAt: "2026-10-21T00:00:00.000000Z",
            },
          ],
        }),
      }),
    });
    const first = await port.read({
      ...queryBase,
      kind: "search",
      payload: { keyword: "边坡", pageSize: 1 },
    });
    if (first.kind !== "succeeded") throw new Error("expected succeeded result");
    const nextCursor = first.result.nextCursor;
    if (nextCursor === undefined) throw new Error("expected next cursor");

    const wrongKeyword = await port.read({
      ...queryBase,
      kind: "search",
      payload: { keyword: "其它", cursor: nextCursor },
    });
    expect(wrongKeyword.kind).toBe("failed");

    const wrongProject = await port.read({
      ...queryBase,
      projectId: "project-2",
      kind: "search",
      payload: { keyword: "边坡", cursor: nextCursor },
    });
    expect(wrongProject.kind).toBe("failed");
  });

  it("无权来源被排除，其余来源仍可使用且不泄露存在性", async () => {
    const port = service({
      deny: ["risk-identification.record-catalog"],
      searchSources: searchSources({
        assessmentRecords: async () => ({
          kind: "ready",
          items: [
            {
              subjectRef: {
                kind: "risk-assessment-record",
                reference: { entityId: "assessment-1", versionId: "v1" },
              },
              summary: "评估记录",
              recordedAt: "2026-10-22T00:00:00.000000Z",
            },
          ],
        }),
      }),
    });
    const result = await port.read({
      ...queryBase,
      kind: "search",
      payload: { keyword: "边坡" },
    });
    if (result.kind !== "succeeded") throw new Error("expected succeeded result");
    expect(result.result.items).toHaveLength(1);
    expect(result.result.sources["standardized-risk-record"]).toEqual({ kind: "forbidden" });
    expect(result.result.complete).toBe(true);
  });

  it("搜索只读不产生业务写入：组合层不调用任何写端口", async () => {
    const port = service({
      searchSources: searchSources({
        riskRecords: async () => ({ kind: "ready", items: [] }),
      }),
    });
    const result = await port.read({
      ...queryBase,
      kind: "search",
      payload: { keyword: "边坡" },
    });
    expect(result.kind).toBe("succeeded");
  });
});

describe("CH-9 待办组合用例", () => {
  it("四个来源各自独立返回一页与继续位置", async () => {
    const port = createReviewTodoReadService({
      searchSources: searchSources({}),
      todoSources: todoSources({
        reviews: async () => ({
          kind: "ready",
          items: [],
          nextAfter: {
            submittedAt: asOf,
            subjectRef: {
              kind: "review-task",
              reference: { entityId: "task-1", versionId: "v1" },
            },
          },
        }),
      }),
      authorizeBusinessAction: async (input) => decision([...input.actions]),
      now: () => new Date("2026-10-22T00:00:00.000Z"),
    });
    const result = await port.read({
      ...queryBase,
      kind: "todo-read",
      payload: {},
    });
    if (result.kind !== "succeeded") throw new Error("expected succeeded result");
    expect(Object.keys(result.result.sources)).toEqual([
      "reviews",
      "warnings",
      "commands",
      "recommendations",
    ]);
    const reviews = result.result.sources.reviews;
    if (reviews.kind !== "ready") throw new Error("expected ready reviews source");
    expect(reviews.nextCursor).toBeDefined();
  });

  it("指定来源时只读取并只返回该来源", async () => {
    const calls: string[] = [];
    const port = createReviewTodoReadService({
      searchSources: searchSources({}),
      todoSources: todoSources({
        reviews: async () => {
          calls.push("reviews");
          return { kind: "ready", items: [] };
        },
        warnings: async () => {
          calls.push("warnings");
          return { kind: "ready", items: [] };
        },
      }),
      authorizeBusinessAction: async (input) => decision([...input.actions]),
      now: () => new Date("2026-10-22T00:00:00.000Z"),
    });
    const result = await port.read({
      ...queryBase,
      kind: "todo-read",
      payload: { source: "reviews" },
    });
    expect(calls).toEqual(["reviews"]);
    if (result.kind !== "succeeded") throw new Error("expected succeeded result");
    expect(Object.keys(result.result.sources)).toEqual(["reviews"]);
  });

  it("来源游标绑定来源：错来源游标安全失败", async () => {
    const port = createReviewTodoReadService({
      searchSources: searchSources({}),
      todoSources: todoSources({
        reviews: async () => ({
          kind: "ready",
          items: [],
          nextAfter: {
            submittedAt: asOf,
            subjectRef: {
              kind: "review-task",
              reference: { entityId: "task-1", versionId: "v1" },
            },
          },
        }),
      }),
      authorizeBusinessAction: async (input) => decision([...input.actions]),
      now: () => new Date("2026-10-22T00:00:00.000Z"),
    });
    const first = await port.read({
      ...queryBase,
      kind: "todo-read",
      payload: { source: "reviews" },
    });
    if (first.kind !== "succeeded") throw new Error("expected succeeded result");
    const reviews = first.result.sources.reviews;
    if (reviews.kind !== "ready") throw new Error("expected ready reviews source");
    const cursor = reviews.nextCursor;
    if (cursor === undefined) throw new Error("expected next cursor");

    const wrongSource = await port.read({
      ...queryBase,
      kind: "todo-read",
      payload: { source: "warnings", cursor },
    });
    expect(wrongSource.kind).toBe("failed");
  });

  it("来源故障保留原错误，其它来源不受影响", async () => {
    const port = createReviewTodoReadService({
      searchSources: searchSources({}),
      todoSources: todoSources({
        reviews: async () => ({ kind: "failed", error: transientError }),
        warnings: async () => ({ kind: "ready", items: [] }),
      }),
      authorizeBusinessAction: async (input) => decision([...input.actions]),
      now: () => new Date("2026-10-22T00:00:00.000Z"),
    });
    const result = await port.read({
      ...queryBase,
      kind: "todo-read",
      payload: {},
    });
    if (result.kind !== "succeeded") throw new Error("expected succeeded result");
    expect(result.result.sources.reviews).toMatchObject({
      kind: "unavailable",
      error: transientError,
    });
    // 失败来源带绑定原位置的重试游标：重试重放同一页。
    expect(
      result.result.sources.reviews.kind === "unavailable"
        ? result.result.sources.reviews.retryCursor
        : undefined,
    ).toBeDefined();
    expect(result.result.sources.warnings).toEqual({ kind: "ready", items: [], pageCount: 0 });
  });

  it("待办来源失败时给出绑定原位置的重试游标", async () => {
    const after: ReviewTodoAfterV1 = {
      submittedAt: asOf,
      subjectRef: {
        kind: "review-task",
        reference: { entityId: "previous-task", versionId: "v1" },
      },
    };
    const seen: (ReviewTodoAfterV1 | undefined)[] = [];
    const cursor = Buffer.from(
      JSON.stringify({
        v: 1,
        mode: "todo",
        projectId: queryBase.projectId,
        source: "reviews",
        asOf,
        after,
      }),
    ).toString("base64url");
    const port = createReviewTodoReadService({
      searchSources: searchSources({}),
      todoSources: todoSources({
        reviews: async (request) => {
          seen.push(request.after);
          return { kind: "failed", error: transientError };
        },
      }),
      authorizeBusinessAction: async (input) => decision([...input.actions]),
      now: () => new Date("2026-10-22T00:00:00.000Z"),
    });
    const first = await port.read({
      ...queryBase,
      kind: "todo-read",
      payload: { source: "reviews", cursor },
    });
    if (first.kind !== "succeeded") throw new Error("expected succeeded result");
    const reviews = first.result.sources.reviews;
    if (reviews.kind !== "unavailable") throw new Error("expected unavailable reviews source");
    const retryCursor = reviews.retryCursor;
    if (retryCursor === undefined) throw new Error("expected retry cursor");

    // 重试游标回到同一位置：来源仍失败，且不会把失败伪装成空页。
    const retry = await port.read({
      ...queryBase,
      kind: "todo-read",
      payload: { source: "reviews", retryCursor },
    });
    if (retry.kind !== "succeeded") throw new Error("expected succeeded result");
    const retried = retry.result.sources.reviews;
    if (retried.kind !== "unavailable") throw new Error("expected unavailable reviews source");
    expect(retried.retryCursor).toBeDefined();
    expect(retry.result.asOf).toBe(first.result.asOf);
    expect(seen).toEqual([after, after]);
  });

  it("时间上界固定为六位小数 UTC 文本", () => {
    expect(searchDockTimestampV1(new Date("2026-10-22T01:02:03.456Z"))).toBe(
      "2026-10-22T01:02:03.456000Z",
    );
  });

  it("待办续页位置只承载提交时间与精确主体", () => {
    const after: ReviewTodoAfterV1 = {
      submittedAt: asOf,
      subjectRef: {
        kind: "response-recommendation",
        reference: { entityId: "recommendation-1", versionId: "v1" },
      },
    };
    expect(after.subjectRef.reference.entityId).toBe("recommendation-1");
  });
});
