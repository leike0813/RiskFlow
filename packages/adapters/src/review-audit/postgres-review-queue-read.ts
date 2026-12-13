import { sql, type Kysely, type SqlBool } from "kysely";

import {
  ACCESS_POLICY_REF_V1,
  AccessServiceError,
  grantsBranchActions,
  type LocalIdentityAccessV1,
} from "@riskflow/core/access";
import {
  requiredActionsForBranchV1,
  ModuleErrorV1Schema,
  ReviewTaskIdentityRefV1Schema,
  ReviewTypeV1Schema,
  RiskDashboardReviewsSourceRequestV1Schema,
  RiskDashboardReviewsSourceResultV1Schema,
  searchSourceResumeV1,
  searchSummaryV1,
  type AuthorizationContextV2,
  type ModuleErrorV1,
  type RiskDashboardReviewsSourceRequestV1,
  type RiskDashboardReviewsSourceResultV1,
  type SearchItemV1,
  type SearchSourceRequestV1,
  type SearchSourceResultV1,
} from "@riskflow/contracts/ports";

import type { PostgresDatabase } from "../postgres/types.js";

const REVIEW_TASKS_TABLE = "business.review_tasks";
/**
 * 授权分支与错误阶段同为复核读面（design D-21）：队列读分支已退场，适配器 MUST NOT 再签发已退场
 * 分支；保留的搜索与仪表盘来源按 `review-audit.read` 复验当前授权。
 */
const STAGE_CODE_V1 = "review-audit.read";
const BRANCH_V1 = "review-audit.read";
/** 仪表盘复核分组上限：复核类型是闭合枚举，超出即为登记事实异常。 */
const DASHBOARD_REVIEW_TYPE_LIMIT_V1 = 16;

type TimestampColumn = Date | string;

interface ReviewTaskQueueDbRow {
  project_id: string;
  review_task_id: string;
  version_id: string;
  review_type: string;
  target_entity_id: string;
  target_version_id: string;
  status: "pending" | "decided" | "superseded";
  requested_at: TimestampColumn;
}

/** 局部交集扩展 Kysely 类型，不改动既有 `PostgresDatabase` 定义。 */
type ReviewQueueReadDatabaseV1 = PostgresDatabase & {
  "business.review_tasks": ReviewTaskQueueDbRow;
};

/** 复核域窄读的共同受权入参：搜索与仪表盘共用同一分支复验。 */
interface ReviewQueueReadAuthorizationRequestV1 {
  readonly queryId: string;
  readonly projectId: string;
  readonly actorId: string;
  readonly authorization: AuthorizationContextV2;
}

/** 复核任务的精确主体引用：只由登记行的主键列构造，不接受自由文本。 */
const reviewTaskSubject = (entityId: string, versionId: string) =>
  ReviewTaskIdentityRefV1Schema.parse({
    kind: "review-task",
    reference: { entityId, versionId },
  });

/** 窄读拒权：仪表盘读与搜索同形，不提供存在性 oracle。 */
const deniedReadError = (causalRunId: string, occurredAt: string): ModuleErrorV1 =>
  ModuleErrorV1Schema.parse({
    stageCode: STAGE_CODE_V1,
    occurredAt,
    causalRunId,
    code: "AUTHORIZATION_DENIED",
    category: "authorization",
    retryable: false,
    requiredActions: [...requiredActionsForBranchV1(BRANCH_V1)],
    authorizationPolicyRef: ACCESS_POLICY_REF_V1,
  });

/** 仪表盘分组超界：整来源失败，不截断后宣称完整。 */
const dashboardBlocked = (queryId: string, blockerKind: string): ModuleErrorV1 =>
  ModuleErrorV1Schema.parse({
    code: "BUSINESS_BLOCKED",
    category: "business-blocked",
    retryable: false,
    blockerKind,
    blockerRef: { kind: "query-result", reference: { entityId: queryId, versionId: "1" } },
    stageCode: STAGE_CODE_V1,
    occurredAt: new Date().toISOString(),
    causalRunId: queryId,
  });

/** 授权不符：C06 的授权失败形状，让调用方能区分拒权与技术故障。 */
const deniedError = (): AccessServiceError =>
  new AccessServiceError({
    code: "AUTHORIZATION_DENIED",
    stage: "verify",
    occurredAt: new Date().toISOString(),
    diagnosticRef: {
      kind: "diagnostic-artifact",
      reference: { entityId: "review-queue-dashboard-denied", versionId: "1" },
    },
    contextRefs: [],
    retryable: false,
    requiredActions: [...requiredActionsForBranchV1(BRANCH_V1)],
    authorizationPolicyRef: ACCESS_POLICY_REF_V1,
  });

/**
 * 仪表盘来源的技术故障：按 transient 收口，不折算成权限拒绝（design D-07）。
 * 拒权与技术失败对调用方的含义不同：前者不可重试，后者可重试。
 */
const dashboardFailed = (queryId: string, occurredAt: string): ModuleErrorV1 =>
  ModuleErrorV1Schema.parse({
    code: "TRANSIENT_FAILURE",
    category: "technical",
    retryable: true,
    attempt: 1,
    retryPolicyRef: { entityId: "read-retry-policy", versionId: "v1" },
    diagnosticRef: {
      kind: "diagnostic-artifact",
      reference: { entityId: "review-queue-dashboard-failure", versionId: "1" },
    },
    stageCode: STAGE_CODE_V1,
    occurredAt,
    causalRunId: queryId,
  });

/**
 * 窄读技术故障：按 transient 收口（design D-07），不折算成权限拒绝，也不返回空成功。
 * 拒权与技术失败对调用方的含义不同：前者不可重试，后者可重试。
 */
const readTransientFailed = (causalRunId: string, occurredAt: string): ModuleErrorV1 =>
  ModuleErrorV1Schema.parse({
    code: "TRANSIENT_FAILURE",
    category: "technical",
    retryable: true,
    attempt: 1,
    retryPolicyRef: { entityId: "read-retry-policy", versionId: "v1" },
    diagnosticRef: {
      kind: "diagnostic-artifact",
      reference: { entityId: "review-queue-read-failure", versionId: "1" },
    },
    stageCode: STAGE_CODE_V1,
    occurredAt,
    causalRunId,
  });

export interface PostgresReviewQueueReadAdapterOptionsV1 {
  /** 传 `runtime.db` 即可；类型为 `Kysely<PostgresDatabase & 本模块只读行形状>`。 */
  readonly db: unknown;
  /** C05 当前授权复验端口：每条受保护读取在披露任何事实前按当前 actor/工程复验。 */
  readonly authorization: Pick<LocalIdentityAccessV1, "verify">;
  readonly now?: () => Date;
}

/**
 * 复核域搜索与仪表盘来源适配器：在 review-audit 所有权域内组合既有 `business.review_tasks`
 * 登记行，不读其它模块私表、不新建表、不反写任务状态。每条查询先经 C05 `verify` 复验当前
 * 授权；无权与跨工程统一收口为逐字相同的 AUTHORIZATION_DENIED（不提供存在性 oracle）。
 *
 * 复核队列读与待办读随复核任务机制退场，待决对象改由决定队列读面按审批点承接；本适配器
 * 只保留搜索与仪表盘两个来源，并按 `review-audit.read` 复验当前授权（不得签发已退场分支）。
 */
export class PostgresReviewQueueReadAdapter {
  readonly #db: Kysely<ReviewQueueReadDatabaseV1>;
  readonly #authorization: Pick<LocalIdentityAccessV1, "verify">;
  readonly #now: () => Date;

  constructor(options: PostgresReviewQueueReadAdapterOptionsV1) {
    this.#db = options.db as unknown as Kysely<ReviewQueueReadDatabaseV1>;
    this.#authorization = options.authorization;
    this.#now = options.now ?? (() => new Date());
  }

  /** 当前授权复验（C32 目录读同形）：冻结上下文不替代当前收窄上下文；任何不符按拒绝收口。 */
  async #verify(request: ReviewQueueReadAuthorizationRequestV1): Promise<AuthorizationContextV2> {
    if (
      request.projectId !== request.authorization.projectId ||
      request.actorId !== request.authorization.actorId ||
      !grantsBranchActions(request.authorization.grantedActions, BRANCH_V1)
    ) {
      throw deniedError();
    }
    const decision = await this.#authorization.verify({
      authorizationContextRef: request.authorization.authorizationContextRef,
      invocationId: request.queryId,
      projectId: request.projectId,
      branch: BRANCH_V1,
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
      requestedAt: request.authorization.decidedAt,
    });
    if (
      decision.redacted ||
      decision.context.actorId !== request.actorId ||
      decision.context.projectId !== request.projectId ||
      !grantsBranchActions(decision.context.grantedActions, BRANCH_V1)
    ) {
      throw deniedError();
    }
    return decision.context;
  }

  /**
   * CH-3 仪表盘复核摘要（design D-04、D-05）。
   *
   * 复核摘要是工程级口径：不受总览空间筛选影响，只统计当前工程仍为 pending 的复核任务，
   * 并按复核类型分组。
   */
  async readDashboard(
    request: RiskDashboardReviewsSourceRequestV1,
  ): Promise<RiskDashboardReviewsSourceResultV1> {
    const parsed = RiskDashboardReviewsSourceRequestV1Schema.safeParse(request);
    if (!parsed.success) {
      return {
        kind: "failed",
        error: deniedReadError(request.queryId, this.#now().toISOString()),
      };
    }
    const valid = parsed.data;
    try {
      // 复核摘要是工程级口径：只按当前授权复验，不按空间筛选。
      await this.#verifyDashboard(valid);
      const rows = await this.#db
        .selectFrom(REVIEW_TASKS_TABLE)
        .select(["review_type"])
        .select((eb) => eb.fn.countAll<string>().as("count"))
        .where("project_id", "=", valid.projectId)
        .where("status", "=", "pending")
        .groupBy("review_type")
        .orderBy("review_type", "asc")
        .limit(DASHBOARD_REVIEW_TYPE_LIMIT_V1 + 1)
        .execute();
      if (rows.length > DASHBOARD_REVIEW_TYPE_LIMIT_V1) {
        return {
          kind: "failed",
          error: dashboardBlocked(valid.queryId, "dashboard-group-limit"),
        };
      }
      const reviewTypeCounts = rows.map(({ review_type: reviewType, count: rawCount }) => {
        const count = Number(rawCount);
        if (!Number.isSafeInteger(count) || count < 0) {
          throw dashboardBlocked(valid.queryId, "dashboard-count-overflow");
        }
        const parsedType = ReviewTypeV1Schema.safeParse(reviewType);
        if (!parsedType.success) {
          throw new Error("review task type is not a known review type");
        }
        return { reviewType: parsedType.data, count };
      });
      const pendingCount = reviewTypeCounts.reduce((total, group) => total + group.count, 0);
      if (!Number.isSafeInteger(pendingCount)) {
        throw dashboardBlocked(valid.queryId, "dashboard-count-overflow");
      }
      return RiskDashboardReviewsSourceResultV1Schema.parse({
        kind: "ready",
        asOf: this.#now().toISOString(),
        data: {
          pendingCount,
          reviewTypeCounts,
        },
      });
    } catch (error) {
      const blocked = ModuleErrorV1Schema.safeParse(error);
      if (blocked.success) return { kind: "failed", error: blocked.data };
      // 授权不符按拒权；未知 DB／I/O 异常按 transient 收口，不折算成权限拒绝。
      if (
        error instanceof AccessServiceError &&
        error.details.code !== "ACCESS_TRANSIENT_FAILURE" &&
        error.details.code !== "ACCESS_TERMINAL_FAILURE"
      ) {
        return {
          kind: "failed",
          error: deniedReadError(valid.queryId, this.#now().toISOString()),
        };
      }
      return {
        kind: "failed",
        error: dashboardFailed(valid.queryId, this.#now().toISOString()),
      };
    }
  }

  /** 当前授权复验：按复核队列分支重新判定当前权限。 */
  async #verifyDashboard(
    request: RiskDashboardReviewsSourceRequestV1,
  ): Promise<AuthorizationContextV2> {
    if (
      request.projectId !== request.authorization.projectId ||
      request.actorId !== request.authorization.actorId ||
      !grantsBranchActions(request.authorization.grantedActions, BRANCH_V1)
    ) {
      throw deniedError();
    }
    const decision = await this.#authorization.verify({
      authorizationContextRef: request.authorization.authorizationContextRef,
      invocationId: request.queryId,
      projectId: request.projectId,
      branch: BRANCH_V1,
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
      requestedAt: request.authorization.decidedAt,
    });
    if (
      decision.redacted ||
      decision.context.projectId !== request.projectId ||
      decision.context.actorId !== request.actorId ||
      !grantsBranchActions(decision.context.grantedActions, BRANCH_V1)
    ) {
      throw deniedError();
    }
    return decision.context;
  }

  /**
   * CH-9 关键词搜索（design D-03）：在复核任务所有权域内按字面子串匹配登记字段。
   *
   * 复核队列是工程级口径，可见性谓词只有工程边界一条，且在 ORDER BY／LIMIT 之前生效；
   * 关键词只作字面子串（沿知识目录同一写法），不接受正则、通配符或任何命令语义。
   * 排序与全局搜索一致：登记时间降序、实体标识升序、版本标识升序。
   */
  async search(request: SearchSourceRequestV1): Promise<SearchSourceResultV1> {
    const fail = (error: ModuleErrorV1): SearchSourceResultV1 => ({ kind: "failed", error });
    if (request.objectType !== "review-task") return fail(this.#deniedRead(request.queryId));
    try {
      await this.#verify(request);
      const keyword = request.keyword;
      let query = this.#db
        .selectFrom("business.review_tasks as task")
        .select([
          sql<string>`task.review_task_id`.as("review_task_id"),
          sql<string>`task.version_id`.as("version_id"),
          sql<string>`to_char(task.requested_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`.as(
            "recorded_at",
          ),
        ])
        .where(sql<SqlBool>`task.project_id = ${request.projectId}`)
        .where(sql<SqlBool>`task.requested_at <= ${request.asOf}::timestamptz`).where(sql<SqlBool>`(
          position(lower(${keyword}) in lower(task.review_task_id)) > 0
          OR position(lower(${keyword}) in lower(task.version_id)) > 0
          OR position(lower(${keyword}) in lower(task.review_type)) > 0
          OR position(lower(${keyword}) in lower(task.target_entity_id)) > 0
          OR position(lower(${keyword}) in lower(task.target_version_id)) > 0
        )`);

      const after = request.after;
      if (after !== undefined) {
        const resume = searchSourceResumeV1("review-task", after);
        if (resume.kind === "before") {
          query = query.where(sql<SqlBool>`task.requested_at < ${resume.recordedAt}::timestamptz`);
        } else if (resume.kind === "at-or-before") {
          query = query.where(sql<SqlBool>`task.requested_at <= ${resume.recordedAt}::timestamptz`);
        } else {
          // 时间降序、标识升序：元组比较展开为「更早，或同刻且标识更大」。
          query = query.where(sql<SqlBool>`(
            task.requested_at < ${resume.recordedAt}::timestamptz
            OR (task.requested_at = ${resume.recordedAt}::timestamptz
                AND (task.review_task_id COLLATE "C", task.version_id COLLATE "C")
                    > (${resume.entityId}, ${resume.versionId}))
          )`);
        }
      }

      const rows = await query
        .orderBy("task.requested_at", "desc")
        .orderBy(sql`task.review_task_id COLLATE "C"`, "asc")
        .orderBy(sql`task.version_id COLLATE "C"`, "asc")
        .limit(request.pageSize + 1)
        .execute();

      const items: SearchItemV1[] = rows.map((row) => ({
        subjectRef: reviewTaskSubject(row.review_task_id, row.version_id),
        summary: searchSummaryV1("复核任务", row.review_task_id),
        recordedAt: row.recorded_at,
      }));
      return { kind: "ready", items };
    } catch (error) {
      return fail(this.#readFailure(error, request.queryId));
    }
  }

  /** 窄读拒权：与仪表盘读同形，不提供存在性 oracle。 */
  #deniedRead(causalRunId: string): ModuleErrorV1 {
    return deniedReadError(causalRunId, this.#now().toISOString());
  }

  /**
   * 窄读失败收口（design D-07）：授权不符按拒权，未知 DB／I/O 异常按 transient，
   * 不 catch 成拒权，也不返回空成功。`#verify` 的拒权固定是 AccessServiceError。
   */
  #readFailure(error: unknown, causalRunId: string): ModuleErrorV1 {
    if (
      error instanceof AccessServiceError &&
      error.details.code !== "ACCESS_TRANSIENT_FAILURE" &&
      error.details.code !== "ACCESS_TERMINAL_FAILURE"
    ) {
      return this.#deniedRead(causalRunId);
    }
    return readTransientFailed(causalRunId, this.#now().toISOString());
  }
}

export const createPostgresReviewQueueReadAdapter = (
  options: PostgresReviewQueueReadAdapterOptionsV1,
): PostgresReviewQueueReadAdapter => new PostgresReviewQueueReadAdapter(options);
