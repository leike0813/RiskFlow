import { describe, expect, it } from "vitest";

import {
  MODULE_BRANCH_CAPABILITY_V1,
  ReviewTodoItemV1Schema,
  ReviewTodoReadQueryV1Schema,
  ReviewTodoReadResultV1Schema,
  ReviewTodoSourceStatusV1Schema,
  ReviewTodoSourcesV1Schema,
  SearchItemV1Schema,
  SearchReadQueryV1Schema,
  SearchReadResultV1Schema,
  SearchSourceStatusV1Schema,
  SearchSourcesV1Schema,
} from "../src/ports/index.js";

const versionRef = (kind: string, entityId = "entity-1", versionId = "v1") => ({
  kind,
  reference: { entityId, versionId },
});

const authorization = {
  schemaVersion: "1",
  authorizationContextRef: versionRef("authorization-context", "auth-1"),
  actorId: "actor-1",
  projectId: "project-1",
  grantedCapabilities: ["projection.query", "review-todo.read"],
  spatialScopeRefs: [],
  sourceAccessGrantRefs: [],
  authorizationPolicyRef: { entityId: "policy-1", versionId: "v1" },
  decidedAt: "2026-10-22T00:00:00.000Z",
  invocation: { kind: "human" },
};

const queryBase = {
  queryId: "query-1",
  projectId: "project-1",
  actorId: "actor-1",
  requestedAt: "2026-10-22T00:00:00.000Z",
  authorization,
};

const asOf = "2026-10-22T00:00:00.000000Z";

const searchItem = {
  subjectRef: versionRef("standardized-risk-record", "record-1"),
  summary: "风险记录摘要",
  recordedAt: asOf,
};

const transientFailure = {
  code: "TRANSIENT_FAILURE",
  category: "technical",
  retryable: true,
  attempt: 1,
  retryPolicyRef: { entityId: "read-retry-policy", versionId: "v1" },
  diagnosticRef: versionRef("diagnostic-artifact"),
  stageCode: "search.source-read",
  occurredAt: "2026-10-22T00:00:00.000Z",
  causalRunId: "query-1",
};

describe("CH-9 搜索与待办只读契约", () => {
  it("搜索分支复用既有投影读能力且不新增 capability 位", () => {
    expect(MODULE_BRANCH_CAPABILITY_V1["projection.search"]).toBe("projection.query");
    expect(MODULE_BRANCH_CAPABILITY_V1["review-todo.read"]).toBe("review-todo.read");
  });

  it("搜索请求是 strict 载荷：关键词有界、游标互斥、契约外字段拒绝", () => {
    const valid = SearchReadQueryV1Schema.safeParse({
      ...queryBase,
      kind: "search",
      payload: { keyword: "  边坡  ", objectType: "standardized-risk-record", pageSize: 20 },
    });
    expect(valid.success).toBe(true);
    expect(valid.success && valid.data.payload.keyword).toBe("边坡");

    // 空关键词与超长关键词都不成立。
    expect(
      SearchReadQueryV1Schema.safeParse({
        ...queryBase,
        kind: "search",
        payload: { keyword: "  " },
      }).success,
    ).toBe(false);
    expect(
      SearchReadQueryV1Schema.safeParse({
        ...queryBase,
        kind: "search",
        payload: { keyword: "x".repeat(101) },
      }).success,
    ).toBe(false);

    // 未知对象类型、越界页大小与契约外字段一律拒绝。
    expect(
      SearchReadQueryV1Schema.safeParse({
        ...queryBase,
        kind: "search",
        payload: { keyword: "边坡", objectType: "knowledge-article" },
      }).success,
    ).toBe(false);
    expect(
      SearchReadQueryV1Schema.safeParse({
        ...queryBase,
        kind: "search",
        payload: { keyword: "边坡", pageSize: 51 },
      }).success,
    ).toBe(false);
    expect(
      SearchReadQueryV1Schema.safeParse({
        ...queryBase,
        kind: "search",
        payload: { keyword: "边坡", actorId: "actor-2" },
      }).success,
    ).toBe(false);

    // 正常续页游标与失败重试游标互斥。
    expect(
      SearchReadQueryV1Schema.safeParse({
        ...queryBase,
        kind: "search",
        payload: { keyword: "边坡", cursor: "c1", retryCursor: "c1" },
      }).success,
    ).toBe(false);
    expect(
      SearchReadQueryV1Schema.safeParse({
        ...queryBase,
        kind: "search",
        payload: { keyword: "边坡", cursor: "c1", retryCursor: "c2" },
      }).success,
    ).toBe(false);
  });

  it("搜索命中项只接受精确引用与安全摘要", () => {
    expect(SearchItemV1Schema.safeParse(searchItem).success).toBe(true);
    // 命中项不得携带任意 href 或 HTML。
    expect(SearchItemV1Schema.safeParse({ ...searchItem, href: "/records/1" }).success).toBe(false);
    expect(
      SearchItemV1Schema.safeParse({ ...searchItem, summary: "<script>x</script>" }).success,
    ).toBe(true);
    // 摘要长度有上界。
    expect(SearchItemV1Schema.safeParse({ ...searchItem, summary: "x".repeat(513) }).success).toBe(
      false,
    );
    // 引用判别键必须是五类正式对象之一。
    expect(
      SearchItemV1Schema.safeParse({
        ...searchItem,
        subjectRef: versionRef("knowledge-revision", "rev-1"),
      }).success,
    ).toBe(false);
  });

  it("搜索来源状态区分可用、拒权与不可用且失败保留原错误", () => {
    expect(SearchSourceStatusV1Schema.safeParse({ kind: "ready", pageCount: 3 }).success).toBe(
      true,
    );
    expect(SearchSourceStatusV1Schema.safeParse({ kind: "forbidden" }).success).toBe(true);
    expect(
      SearchSourceStatusV1Schema.safeParse({ kind: "unavailable", error: transientFailure })
        .success,
    ).toBe(true);
    // 技术失败不得被折算成拒权。
    expect(
      SearchSourceStatusV1Schema.safeParse({ kind: "forbidden", error: transientFailure }).success,
    ).toBe(false);
  });

  it("搜索来源键集合按本次查询种类闭合：无筛选五键齐全，指定类型仅一键", () => {
    const status = { kind: "ready", pageCount: 1 } as const;
    const all = {
      "standardized-risk-record": status,
      "source-version": status,
      "warning-response-task": status,
      "review-task": status,
      "risk-assessment-record": status,
    };
    expect(SearchSourcesV1Schema.safeParse(all).success).toBe(true);
    expect(SearchSourcesV1Schema.safeParse({ "review-task": status }).success).toBe(true);
    // 缺键或多余键都不成立。
    expect(
      SearchSourcesV1Schema.safeParse({
        "standardized-risk-record": status,
        "source-version": status,
      }).success,
    ).toBe(false);
    expect(SearchSourcesV1Schema.safeParse({ ...all, "knowledge-revision": status }).success).toBe(
      false,
    );
  });

  it("搜索结果把命中项放在顶层并让正常游标与重试游标互斥", () => {
    const base = {
      kind: "succeeded",
      result: {
        kind: "search",
        schemaVersion: "1",
        asOf,
        items: [searchItem],
        sources: { "standardized-risk-record": { kind: "ready", pageCount: 1 } },
        complete: true,
      },
    };
    expect(SearchReadResultV1Schema.safeParse(base).success).toBe(true);
    expect(
      SearchReadResultV1Schema.safeParse({
        ...base,
        result: { ...base.result, nextCursor: "c1", retryCursor: "c1" },
      }).success,
    ).toBe(false);
    // 失败保留原安全错误而不是空成功。
    expect(
      SearchReadResultV1Schema.safeParse({
        kind: "failed",
        error: transientFailure,
      }).success,
    ).toBe(true);
  });

  it("待办请求是 strict 载荷：来源闭合、游标互斥、契约外字段拒绝", () => {
    expect(
      ReviewTodoReadQueryV1Schema.safeParse({
        ...queryBase,
        kind: "todo-read",
        payload: { source: "reviews", pageSize: 20 },
      }).success,
    ).toBe(true);
    expect(
      ReviewTodoReadQueryV1Schema.safeParse({
        ...queryBase,
        kind: "todo-read",
        payload: { source: "agent-tasks" },
      }).success,
    ).toBe(false);
    expect(
      ReviewTodoReadQueryV1Schema.safeParse({
        ...queryBase,
        kind: "todo-read",
        payload: { source: "reviews", cursor: "c1", retryCursor: "c1" },
      }).success,
    ).toBe(false);
    expect(
      ReviewTodoReadQueryV1Schema.safeParse({
        ...queryBase,
        kind: "todo-read",
        payload: { source: "reviews", cursor: "c1", retryCursor: "c2" },
      }).success,
    ).toBe(false);
    expect(
      ReviewTodoReadQueryV1Schema.safeParse({
        ...queryBase,
        kind: "todo-read",
        payload: { source: "reviews", capability: "review-audit.decide" },
      }).success,
    ).toBe(false);
  });

  it("待办事项按来源判别且各自保留原形状", () => {
    const reviewItem = {
      source: "reviews",
      subjectRef: versionRef("review-task", "task-1"),
      submittedAt: asOf,
      summary: "识别复核待决",
      item: {
        reviewTaskRef: {
          kind: "review-task",
          reference: { entityId: "task-1", versionId: "v1" },
          waitingRunRef: versionRef("workflow-run", "run-1"),
          reviewType: "identification-group",
          targetRef: versionRef("identification-group", "group-1"),
        },
        reviewType: "identification-group",
        submittedAt: "2026-10-22T00:00:00.000Z",
        status: "pending",
        stale: false,
      },
    };
    expect(ReviewTodoItemV1Schema.safeParse(reviewItem).success).toBe(true);

    const warningItem = {
      source: "warnings",
      subjectRef: versionRef("warning-record", "warning-1"),
      submittedAt: asOf,
      summary: "预警未确认",
      status: "unacknowledged",
      item: {
        warningRecordRef: versionRef("warning-record", "warning-1"),
        assessmentRecordRef: versionRef("risk-assessment-record", "assessment-1"),
        taskRef: versionRef("warning-response-task", "task-1"),
        triggerType: "监测指标越限",
        warningLevel: "level-1",
        occurredAt: "2026-10-22T00:00:00.000Z",
        acknowledged: false,
      },
    };
    expect(ReviewTodoItemV1Schema.safeParse(warningItem).success).toBe(true);

    const commandItem = {
      source: "commands",
      subjectRef: versionRef("command-proposal", "proposal-1"),
      submittedAt: asOf,
      summary: "待确认命令",
      agentTaskRef: {
        kind: "agent-task",
        reference: { entityId: "agent-task-1", versionId: "v1" },
        taskType: "knowledge-authoring",
        triggerMode: "interactive",
        modelDeploymentRef: { entityId: "model-deployment", versionId: "v1" },
        promptTemplateRef: { entityId: "prompt-template", versionId: "v1" },
        toolPolicyRef: { entityId: "tool-policy", versionId: "v1" },
        budgetPolicyRef: { entityId: "budget-policy", versionId: "v1" },
        incrementSchemaRef: { entityId: "increment-schema", versionId: "v1" },
        validationPolicyRef: { entityId: "validation-policy", versionId: "v1" },
      },
      commandProposalRef: versionRef("command-proposal", "proposal-1"),
      status: "waiting",
      proposedAt: "2026-10-22T00:00:00.000Z",
      actions: [{ branch: "agent-task.confirm-command", availability: "allowed" }],
    };
    expect(ReviewTodoItemV1Schema.safeParse(commandItem).success).toBe(true);

    const recommendationItem = {
      source: "recommendations",
      subjectRef: versionRef("response-recommendation", "recommendation-1"),
      submittedAt: asOf,
      summary: "正式建议待决定",
      recommendationRef: versionRef("response-recommendation", "recommendation-1"),
      taskRef: versionRef("warning-response-task", "task-1"),
      decisionState: "undecided",
      actions: [{ branch: "warning-response.adopt-recommendation", availability: "allowed" }],
    };
    expect(ReviewTodoItemV1Schema.safeParse(recommendationItem).success).toBe(true);

    // 已决定的建议不再是待办事项。
    expect(
      ReviewTodoItemV1Schema.safeParse({ ...recommendationItem, decisionState: "adopted" }).success,
    ).toBe(false);
    // 来源判别键不得缺省。
    expect(
      ReviewTodoItemV1Schema.safeParse({ ...recommendationItem, source: undefined }).success,
    ).toBe(false);
  });

  it("待办来源状态各自独立，助手关联只在有真实关联时出现", () => {
    expect(
      ReviewTodoSourceStatusV1Schema.safeParse({ kind: "ready", items: [], pageCount: 0 }).success,
    ).toBe(true);
    expect(ReviewTodoSourceStatusV1Schema.safeParse({ kind: "forbidden" }).success).toBe(true);
    expect(
      ReviewTodoSourceStatusV1Schema.safeParse({
        kind: "unavailable",
        error: transientFailure,
        retryCursor: "c1",
      }).success,
    ).toBe(true);
    // 关联故障只收口在关联上，不抹掉合法正文。
    const withAssociation = {
      source: "reviews",
      subjectRef: versionRef("review-task", "task-1"),
      submittedAt: asOf,
      summary: "识别复核待决",
      agentAssociation: { kind: "unavailable", error: transientFailure },
      item: {
        reviewTaskRef: {
          kind: "review-task",
          reference: { entityId: "task-1", versionId: "v1" },
          waitingRunRef: versionRef("workflow-run", "run-1"),
          reviewType: "identification-group",
          targetRef: versionRef("identification-group", "group-1"),
        },
        reviewType: "identification-group",
        submittedAt: "2026-10-22T00:00:00.000Z",
        status: "pending",
        stale: false,
      },
    };
    expect(ReviewTodoItemV1Schema.safeParse(withAssociation).success).toBe(true);
  });

  it("待办来源键集合按本次请求闭合：无来源四键齐全，指定来源只返回该键", () => {
    const status = { kind: "ready", items: [], pageCount: 0 } as const;
    const all = {
      reviews: status,
      warnings: status,
      commands: status,
      recommendations: status,
    };
    expect(ReviewTodoSourcesV1Schema.safeParse(all).success).toBe(true);
    expect(ReviewTodoSourcesV1Schema.safeParse({ reviews: status }).success).toBe(true);
    expect(ReviewTodoSourcesV1Schema.safeParse({ reviews: status, warnings: status }).success).toBe(
      false,
    );
    expect(ReviewTodoSourcesV1Schema.safeParse({ ...all, agentTasks: status }).success).toBe(false);
  });

  it("待办结果携带四来源状态与固定时间上界", () => {
    const result = {
      kind: "succeeded",
      result: {
        kind: "todo-read",
        schemaVersion: "1",
        asOf,
        sources: {
          reviews: { kind: "ready", items: [], pageCount: 0 },
          warnings: { kind: "forbidden" },
          commands: { kind: "forbidden" },
          recommendations: { kind: "forbidden" },
        },
      },
    };
    expect(ReviewTodoReadResultV1Schema.safeParse(result).success).toBe(true);
    expect(
      ReviewTodoReadResultV1Schema.safeParse({
        kind: "failed",
        error: transientFailure,
      }).success,
    ).toBe(true);
  });
});
