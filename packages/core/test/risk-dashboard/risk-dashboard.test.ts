/**
 * 合成样本、待甲方复核：本文件所有工程、主体、引用与登记事实均为合成夹具，
 * 不代表生产数据，也不得作为生产回退来源。
 *
 * 覆盖组合层的可观察契约：六来源独立成败、拒权不外溢、变化页全序与续页位置、
 * 失败来源不推进成功来源、游标绑定工程／空间／上界。
 */
import { describe, expect, it } from "vitest";

import {
  AuthorizationContextV2Schema,
  ModuleErrorV1Schema,
  RiskDashboardReadQueryV1Schema,
  type AuthorizationContextV2,
  type ModuleErrorV1,
  type ReviewTodoAfterV1,
  type ReviewTodoSourceCollectionV1,
  type ReviewTodoSourceRequestV1,
  type ReviewTodoSourceResultV1,
  type RiskDashboardAssessmentsSourceResultV1,
  type RiskDashboardDocumentsSourceResultV1,
  type RiskDashboardMonitoringSourceResultV1,
  type RiskDashboardReadQueryV1,
  type RiskDashboardReviewsSourceResultV1,
  type RiskDashboardRiskRecordsSourceResultV1,
  type RiskDashboardSourcesV1,
  type RiskDashboardTimelineEventV1,
  type RiskDashboardWarningsSourceResultV1,
} from "@riskflow/contracts/ports";

import { AccessServiceError } from "../../src/access/index.js";
import { createRiskDashboardReadService } from "../../src/risk-dashboard/index.js";

const TIMESTAMP = "2030-01-01T00:00:00.000Z";

const authorizationFor = (
  projectId: string,
  actorId = "actor-1",
  grantedActions: readonly string[] = [
    // 入口与多数来源复用读工程业务事实动作；复核来源另需读审计与追溯动作。
    "read-project-business-facts",
    "read-audit-and-trace",
  ],
): AuthorizationContextV2 =>
  AuthorizationContextV2Schema.parse({
    schemaVersion: "2",
    authorizationContextRef: {
      kind: "authorization-context",
      reference: { entityId: `auth-${projectId}`, versionId: "1" },
    },
    actorId,
    projectId,
    grantedActions,
    spatialScopeRefs: [],
    sourceAccessGrantRefs: [],
    authorizationPolicyRef: { entityId: "access-policy", versionId: "v3" },
    decidedAt: TIMESTAMP,
    invocation: { kind: "human" },
  });

const queryFor = (
  projectId: string,
  payload: RiskDashboardReadQueryV1["payload"] = {},
  actorId = "actor-1",
): RiskDashboardReadQueryV1 =>
  RiskDashboardReadQueryV1Schema.parse({
    queryId: `dashboard-${projectId}`,
    projectId,
    actorId,
    requestedAt: TIMESTAMP,
    authorization: authorizationFor(projectId, actorId),
    kind: "read",
    payload,
  });

const deniedError = (action: string): ModuleErrorV1 =>
  ({
    code: "AUTHORIZATION_DENIED",
    category: "authorization",
    retryable: false,
    requiredActions: [action],
    authorizationPolicyRef: { entityId: "access-policy", versionId: "v3" },
    stageCode: "risk-dashboard.source-authorization",
    occurredAt: TIMESTAMP,
    causalRunId: "source-denied",
  }) as unknown as ModuleErrorV1;

const event = (
  source: "riskRecords" | "assessments" | "warnings",
  entityId: string,
  versionId: string,
  recordedAt: string,
): RiskDashboardTimelineEventV1 => {
  if (source === "riskRecords") {
    return {
      source,
      changeType: "risk-record-recorded",
      recordedAt,
      subjectRef: {
        kind: "standardized-risk-record",
        reference: { entityId, versionId },
      },
    };
  }
  if (source === "assessments") {
    return {
      source,
      changeType: "assessment-recorded",
      recordedAt,
      subjectRef: {
        kind: "risk-assessment-record",
        reference: { entityId, versionId },
      },
    };
  }
  return {
    source,
    changeType: "warning-recorded",
    recordedAt,
    subjectRef: { kind: "warning-record", reference: { entityId, versionId } },
  };
};

interface SourceStubV1 {
  readonly riskRecords?: RiskDashboardRiskRecordsSourceResultV1;
  readonly assessments?: RiskDashboardAssessmentsSourceResultV1;
  readonly warnings?: RiskDashboardWarningsSourceResultV1;
  readonly reviews?: RiskDashboardReviewsSourceResultV1;
  readonly documents?: RiskDashboardDocumentsSourceResultV1;
  readonly monitoring?: RiskDashboardMonitoringSourceResultV1;
  /** 记录每次调用，用于断言来源独立读取。 */
  readonly calls?: string[];
}

const sourcesFor = (stub: SourceStubV1): RiskDashboardSourcesV1 => {
  const calls = stub.calls ?? [];
  return {
    riskRecords: {
      readDashboard: async () => {
        calls.push("riskRecords");
        return (
          stub.riskRecords ?? {
            kind: "failed",
            error: deniedError("read-project-business-facts"),
          }
        );
      },
    },
    assessments: {
      readDashboard: async () => {
        calls.push("assessments");
        return (
          stub.assessments ?? {
            kind: "failed",
            error: deniedError("read-project-business-facts"),
          }
        );
      },
    },
    warnings: {
      readDashboard: async () => {
        calls.push("warnings");
        return (
          stub.warnings ?? {
            kind: "failed",
            error: deniedError("read-project-business-facts"),
          }
        );
      },
    },
    reviews: {
      readDashboard: async () => {
        calls.push("reviews");
        return (
          stub.reviews ?? {
            kind: "failed",
            error: deniedError("read-audit-and-trace"),
          }
        );
      },
    },
    documents: {
      readSourceDashboard: async () => {
        calls.push("documents");
        return (
          stub.documents ?? {
            kind: "failed",
            error: deniedError("read-project-business-facts"),
          }
        );
      },
    },
    monitoring: {
      readMonitoringDashboard: async () => {
        calls.push("monitoring");
        return (
          stub.monitoring ?? {
            kind: "failed",
            error: deniedError("read-project-business-facts"),
          }
        );
      },
    },
  };
};

/** 授权决策：只授予请求里列出的动作；未覆盖来源声明动作的来源按拒权收口。 */
const authorizerFor = (
  projectId: string,
  grantedActions: readonly string[],
): ((input: {
  readonly actions: readonly string[];
  readonly branch: string;
}) => Promise<{ readonly context: AuthorizationContextV2 }>) => {
  return async (input) => {
    if (!input.actions.every((action) => grantedActions.includes(action))) {
      // 无权按 C06 的授权失败形状抛出；技术故障是另一种异常，不得混成拒权。
      throw new AccessServiceError({
        code: "AUTHORIZATION_DENIED",
        stage: "authorize",
        occurredAt: TIMESTAMP,
        diagnosticRef: {
          kind: "diagnostic-artifact",
          reference: { entityId: "diagnostic-dashboard", versionId: "1" },
        },
        contextRefs: [],
        retryable: false,
        requiredActions: ["read-project-business-facts"],
        authorizationPolicyRef: { entityId: "access-policy", versionId: "v3" },
      });
    }
    return { context: authorizationFor(projectId, "actor-1", grantedActions) };
  };
};

const ALL_ACTIONS = ["read-project-business-facts", "read-audit-and-trace"] as const;

const serviceFor = (stub: SourceStubV1, grantedActions: readonly string[] = ALL_ACTIONS) =>
  createRiskDashboardReadService({
    sources: sourcesFor(stub),
    authorizeBusinessAction: authorizerFor("project-1", grantedActions) as never,
    now: () => new Date("2030-01-01T00:00:00.000Z"),
  });

describe("risk dashboard aggregation service (CH-3)", () => {
  it("六来源各自返回成功摘要，组合层不重新计数也不相加", async () => {
    const service = serviceFor({
      riskRecords: {
        kind: "ready",
        asOf: TIMESTAMP,
        data: {
          recordedVersionCount: 3,
          processCounts: [{ processNodeId: "node-a", count: 2 }],
        },
        events: [],
      },
      assessments: {
        kind: "ready",
        asOf: TIMESTAMP,
        data: {
          recordedAssessmentCount: 2,
          matrixLevelCounts: [
            {
              riskMatrixRef: { entityId: "matrix-1", versionId: "1" },
              riskLevelId: "high",
              count: 2,
            },
          ],
        },
        events: [],
      },
      warnings: {
        kind: "ready",
        asOf: TIMESTAMP,
        data: {
          openTaskCount: 1,
          openTaskWarningCount: 4,
          warningLevelCounts: [{ warningLevel: "high", count: 9 }],
          unacknowledgedWarningCount: 5,
          unacknowledgedLevelCounts: [{ warningLevel: "high", count: 5 }],
        },
        events: [],
      },
      reviews: {
        kind: "ready",
        asOf: TIMESTAMP,
        data: {
          pendingCount: 2,
          reviewTypeCounts: [{ reviewType: "knowledge-revision", count: 2 }],
        },
      },
      documents: {
        kind: "ready",
        asOf: TIMESTAMP,
        data: {
          sourceVersionCount: 7,
          parseStatusCounts: [{ parseStatus: "parsed", count: 7 }],
          cleaningStatusCounts: [{ status: { kind: "not-registered" }, count: 7 }],
        },
      },
      monitoring: {
        kind: "ready",
        asOf: TIMESTAMP,
        data: { seriesCount: 3, seriesWithBatchCount: 2, seriesWithSnapshotCount: 1 },
      },
    });

    const result = await service.read(queryFor("project-1"));
    if (result.kind !== "succeeded") throw new TypeError("dashboard read failed");
    expect(result.result.summaries.riskRecords).toMatchObject({
      kind: "ready",
      asOf: TIMESTAMP,
      scope: { kind: "authorized-spaces" },
    });
    if (result.result.summaries.riskRecords.kind !== "ready") {
      throw new TypeError("risk records summary missing");
    }
    expect(result.result.summaries.riskRecords.data.recordedVersionCount).toBe(3);
    // 复核是工程级口径，不受总览空间筛选影响。
    if (result.result.summaries.reviews.kind !== "ready") {
      throw new TypeError("reviews summary missing");
    }
    expect(result.result.summaries.reviews.scope).toEqual({ kind: "project" });
    // 不同口径的计数不合并成单一总量。
    if (result.result.summaries.warnings.kind !== "ready") {
      throw new TypeError("warnings summary missing");
    }
    expect(result.result.summaries.warnings.data.openTaskCount).toBe(1);
    expect(result.result.summaries.warnings.data.openTaskWarningCount).toBe(4);
    expect(result.result.summaries.warnings.data.unacknowledgedWarningCount).toBe(5);
  });

  it("单来源失败不伪造零值，也不影响其它来源的成功结果", async () => {
    const service = serviceFor({
      assessments: {
        kind: "failed",
        error: {
          code: "BUSINESS_BLOCKED",
          category: "business-blocked",
          retryable: false,
          blockerKind: "dashboard-group-limit",
          blockerRef: { kind: "query-result", reference: { entityId: "q", versionId: "1" } },
          stageCode: "risk-assessment.read.dashboard",
          occurredAt: TIMESTAMP,
          causalRunId: "q",
        } as unknown as ModuleErrorV1,
      },
      warnings: {
        kind: "ready",
        asOf: TIMESTAMP,
        data: {
          openTaskCount: 0,
          openTaskWarningCount: 0,
          warningLevelCounts: [],
          unacknowledgedWarningCount: 0,
          unacknowledgedLevelCounts: [],
        },
        events: [],
      },
    });

    const result = await service.read(queryFor("project-1"));
    if (result.kind !== "succeeded") throw new TypeError("dashboard read failed");
    expect(result.result.summaries.assessments.kind).toBe("failed");
    if (result.result.summaries.assessments.kind !== "failed") {
      throw new TypeError("assessments summary missing");
    }
    expect(result.result.summaries.assessments.error.code).toBe("BUSINESS_BLOCKED");
    // 其它来源保留自己的成功结果，零值来自真实空集合而不是失败折算。
    if (result.result.summaries.warnings.kind !== "ready") {
      throw new TypeError("warnings summary missing");
    }
    expect(result.result.summaries.warnings.data.openTaskCount).toBe(0);
    expect(result.result.summaries.riskRecords.kind).toBe("failed");
  });

  it("入口动作不含来源另需动作时，来源各自拒权而不是整页失败", async () => {
    // 只授予读工程业务事实动作：复核来源另需读审计与追溯动作，单独拒权。
    const service = serviceFor({}, ["read-project-business-facts"]);
    const result = await service.read(queryFor("project-1"));
    if (result.kind !== "succeeded") throw new TypeError("dashboard read failed");
    expect(result.result.summaries.reviews.kind).toBe("failed");
    if (result.result.summaries.reviews.kind !== "failed") {
      throw new TypeError("reviews summary missing");
    }
    expect(result.result.summaries.reviews.error.code).toBe("AUTHORIZATION_DENIED");
    // 拒权来源不参与合并，也不阻断续页。
    expect(result.result.timeline.nextCursor).toBeUndefined();
    expect(result.result.timeline.retryCursor).toBeUndefined();
  });

  it("授权判定的技术故障不折算成拒权，按可重试失败收口", async () => {
    const service = createRiskDashboardReadService({
      sources: sourcesFor({}),
      authorizeBusinessAction: (() => {
        throw new Error("access backend unavailable");
      }) as never,
      now: () => new Date("2030-01-01T00:00:00.000Z"),
    });
    const result = await service.read(queryFor("project-1"));
    if (result.kind !== "succeeded") throw new TypeError("dashboard read failed");
    if (result.result.summaries.riskRecords.kind !== "failed") {
      throw new TypeError("risk records summary missing");
    }
    expect(result.result.summaries.riskRecords.error.code).toBe("TRANSIENT_FAILURE");
    expect(result.result.summaries.riskRecords.error.retryable).toBe(true);
  });

  it("变化页按登记时刻降序合并三来源事件，续页位置完整", async () => {
    const service = serviceFor({
      riskRecords: {
        kind: "ready",
        asOf: TIMESTAMP,
        data: { recordedVersionCount: 1, processCounts: [] },
        events: [event("riskRecords", "record-1", "1", "2030-01-01T00:00:00.000000Z")],
      },
      assessments: {
        kind: "ready",
        asOf: TIMESTAMP,
        data: { recordedAssessmentCount: 1, matrixLevelCounts: [] },
        events: [event("assessments", "assessment-1", "1", "2030-01-01T00:00:00.500000Z")],
      },
      warnings: {
        kind: "ready",
        asOf: TIMESTAMP,
        data: {
          openTaskCount: 0,
          openTaskWarningCount: 0,
          warningLevelCounts: [],
          unacknowledgedWarningCount: 0,
          unacknowledgedLevelCounts: [],
        },
        events: [event("warnings", "warning-1", "1", "2030-01-01T00:00:00.250000Z")],
      },
    });

    const result = await service.read(queryFor("project-1", { timelinePageSize: 2 }));
    if (result.kind !== "succeeded") throw new TypeError("dashboard read failed");
    expect(result.result.timeline.items.map((item) => item.subjectRef.reference.entityId)).toEqual([
      "assessment-1",
      "warning-1",
    ]);
    expect(result.result.timeline.nextCursor).toBeDefined();
    expect(result.result.timeline.retryCursor).toBeUndefined();
  });

  it("参与来源故障时不推进成功来源，只给出原位重试游标", async () => {
    const service = serviceFor({
      riskRecords: {
        kind: "ready",
        asOf: TIMESTAMP,
        data: { recordedVersionCount: 1, processCounts: [] },
        events: [event("riskRecords", "record-1", "1", "2030-01-01T00:00:00.000000Z")],
      },
      assessments: {
        kind: "failed",
        error: {
          code: "BUSINESS_BLOCKED",
          category: "business-blocked",
          retryable: false,
          blockerKind: "dashboard-group-limit",
          blockerRef: { kind: "query-result", reference: { entityId: "q", versionId: "1" } },
          stageCode: "risk-assessment.read.dashboard",
          occurredAt: TIMESTAMP,
          causalRunId: "q",
        } as unknown as ModuleErrorV1,
      },
      warnings: {
        kind: "ready",
        asOf: TIMESTAMP,
        data: {
          openTaskCount: 0,
          openTaskWarningCount: 0,
          warningLevelCounts: [],
          unacknowledgedWarningCount: 0,
          unacknowledgedLevelCounts: [],
        },
        events: [],
      },
    });

    const result = await service.read(queryFor("project-1"));
    if (result.kind !== "succeeded") throw new TypeError("dashboard read failed");
    expect(result.result.timeline.nextCursor).toBeUndefined();
    expect(result.result.timeline.retryCursor).toBeDefined();
    expect(result.result.timeline.sources.assessments.kind).toBe("failed");
  });

  it("非法游标与错工程游标一律拒绝，不返回空页冒充成功", async () => {
    const service = serviceFor({});
    const invalid = await service.read(queryFor("project-1", { timelineCursor: "not-a-cursor" }));
    expect(invalid.kind).toBe("failed");
    if (invalid.kind !== "failed") throw new TypeError("invalid cursor accepted");
    expect(invalid.error.code).toBe("UNSUPPORTED_CONTRACT");

    const foreign = await service.read(queryFor("project-2", { timelineCursor: "eyJ2IjoxfQ" }));
    expect(foreign.kind).toBe("failed");
  });
});

/** 待办四来源的最小替身：每个来源按调用记录返回可编排的结果。 */
const todoSourcesFor = (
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
    recommendations: { readTodoRecommendations: handlers.recommendations ?? empty },
  };
};

const todoQueryFor = (
  payload: Extract<RiskDashboardReadQueryV1, { kind: "todo" }>["payload"],
): RiskDashboardReadQueryV1 =>
  RiskDashboardReadQueryV1Schema.parse({
    queryId: "todo-project-1",
    projectId: "project-1",
    actorId: "actor-1",
    requestedAt: TIMESTAMP,
    authorization: authorizationFor("project-1"),
    kind: "todo",
    payload,
  });

const todoServiceFor = (handlers: Parameters<typeof todoSourcesFor>[0] = {}) =>
  createRiskDashboardReadService({
    sources: sourcesFor({}),
    todoSources: todoSourcesFor(handlers),
    // 替身按请求的动作签发当前决定：来源读权与入口资格分开判定。
    authorizeBusinessAction: async (input) =>
      ({
        context: authorizationFor(input.projectId, input.actorId, [...input.actions]),
        redacted: false,
      }) as never,
    now: () => new Date(TIMESTAMP),
  });

describe("risk dashboard todo aggregation (CH-9 / D-25)", () => {
  const todoAsOf = "2030-01-01T00:00:00.000000Z";
  const submissionRef = {
    kind: "approval-submission",
    reference: { entityId: "submission-1", versionId: "v1" },
  } as const;
  const todoTransientError: ModuleErrorV1 = ModuleErrorV1Schema.parse({
    code: "TRANSIENT_FAILURE",
    category: "technical",
    retryable: true,
    attempt: 1,
    retryPolicyRef: { entityId: "read-retry-policy", versionId: "v1" },
    diagnosticRef: {
      kind: "diagnostic-artifact",
      reference: { entityId: "diagnostic", versionId: "v1" },
    },
    stageCode: "todo.source-read",
    occurredAt: TIMESTAMP,
    causalRunId: "todo-project-1",
  });

  it("四个来源各自独立返回一页与继续位置", async () => {
    const port = todoServiceFor({
      reviews: async () => ({
        kind: "ready",
        items: [],
        nextAfter: { submittedAt: todoAsOf, subjectRef: submissionRef },
      }),
    });
    const result = await port.read(todoQueryFor({}));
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
    const port = todoServiceFor({
      reviews: async () => {
        calls.push("reviews");
        return { kind: "ready", items: [] };
      },
      warnings: async () => {
        calls.push("warnings");
        return { kind: "ready", items: [] };
      },
    });
    const result = await port.read(todoQueryFor({ source: "reviews" }));
    expect(calls).toEqual(["reviews"]);
    if (result.kind !== "succeeded") throw new Error("expected succeeded result");
    expect(Object.keys(result.result.sources)).toEqual(["reviews"]);
  });

  it("来源游标绑定来源：错来源游标安全失败", async () => {
    const port = todoServiceFor({
      reviews: async () => ({
        kind: "ready",
        items: [],
        nextAfter: { submittedAt: todoAsOf, subjectRef: submissionRef },
      }),
    });
    const first = await port.read(todoQueryFor({ source: "reviews" }));
    if (first.kind !== "succeeded") throw new Error("expected succeeded result");
    const reviews = first.result.sources.reviews;
    if (reviews.kind !== "ready") throw new Error("expected ready reviews source");
    const cursor = reviews.nextCursor;
    if (cursor === undefined) throw new Error("expected next cursor");

    const wrongSource = await port.read(todoQueryFor({ source: "warnings", cursor }));
    expect(wrongSource.kind).toBe("failed");
  });

  it("来源故障保留原错误，其它来源不受影响", async () => {
    const port = todoServiceFor({
      reviews: async () => ({ kind: "failed", error: todoTransientError }),
      warnings: async () => ({ kind: "ready", items: [] }),
    });
    const result = await port.read(todoQueryFor({}));
    if (result.kind !== "succeeded") throw new Error("expected succeeded result");
    expect(result.result.sources.reviews).toMatchObject({
      kind: "unavailable",
      error: todoTransientError,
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
      submittedAt: todoAsOf,
      subjectRef: {
        kind: "approval-submission",
        reference: { entityId: "previous", versionId: "v1" },
      },
    };
    const seen: (ReviewTodoAfterV1 | undefined)[] = [];
    const cursor = Buffer.from(
      JSON.stringify({
        v: 1,
        mode: "todo",
        projectId: "project-1",
        source: "reviews",
        asOf: todoAsOf,
        after,
      }),
    ).toString("base64url");
    const port = todoServiceFor({
      reviews: async (request) => {
        seen.push(request.after);
        return { kind: "failed", error: todoTransientError };
      },
    });
    const first = await port.read(todoQueryFor({ source: "reviews", cursor }));
    if (first.kind !== "succeeded") throw new Error("expected succeeded result");
    const reviews = first.result.sources.reviews;
    if (reviews.kind !== "unavailable") throw new Error("expected unavailable reviews source");
    const retryCursor = reviews.retryCursor;
    if (retryCursor === undefined) throw new Error("expected retry cursor");

    // 重试游标回到同一位置：来源仍失败，且不会把失败伪装成空页。
    const retry = await port.read(todoQueryFor({ source: "reviews", retryCursor }));
    if (retry.kind !== "succeeded") throw new Error("expected succeeded result");
    const retried = retry.result.sources.reviews;
    if (retried.kind !== "unavailable") throw new Error("expected unavailable reviews source");
    expect(retried.retryCursor).toBeDefined();
    expect(retry.result.asOf).toBe(first.result.asOf);
    expect(seen).toEqual([after, after]);
  });
});
