import { Buffer } from "node:buffer";
import { z } from "zod";
import { sql, type Kysely, type SqlBool } from "kysely";

import {
  ACCESS_POLICY_REF_V1,
  AccessServiceError,
  type LocalIdentityAccessV1,
} from "@riskflow/core/access";
import type { JsonValue } from "@riskflow/core/persistence";
import {
  MODULE_BRANCH_CAPABILITY_V1,
  KnowledgeDefinitionTypeV1Schema,
  ModuleErrorV1Schema,
  ReviewQueueReadQueryV1Schema,
  ReviewTaskIdentityRefV1Schema,
  ReviewTaskRefV1Schema,
  ReviewTypeV1Schema,
  RiskDashboardReviewsSourceRequestV1Schema,
  RiskDashboardReviewsSourceResultV1Schema,
  searchSourceResumeV1,
  RiskDashboardTimestampV1Schema,
  searchSummaryV1,
  type AuthorizationContextV1,
  type ModuleErrorV1,
  type ReviewQueueReadPortV1,
  type ReviewQueueReadQueryV1,
  type ReviewQueueReadResultV1,
  type ReviewTodoItemV1,
  type ReviewTodoSourceRequestV1,
  type ReviewTodoSourceResultV1,
  type RiskDashboardReviewsSourceRequestV1,
  type RiskDashboardReviewsSourceResultV1,
  type SearchItemV1,
  type SearchSourceRequestV1,
  type SearchSourceResultV1,
} from "@riskflow/contracts/ports";

import type { PostgresDatabase } from "../postgres/types.js";

const REVIEW_TASKS_TABLE = "business.review_tasks";
const STAGE_CODE_V1 = "review-audit.queue-read";
const CAPABILITY_V1 = "review-audit.read";
const BRANCH_V1 = "review-audit.queue-read";
const DEFAULT_PAGE_SIZE_V1 = 50;
/** 仪表盘复核分组上限：复核类型是闭合枚举，超出即为登记事实异常。 */
const DASHBOARD_REVIEW_TYPE_LIMIT_V1 = 16;

type TimestampColumn = Date | string;

interface ReviewTaskQueueDbRow {
  project_id: string;
  review_task_id: string;
  version_id: string;
  review_type: string;
  target_kind: string;
  target_entity_id: string;
  target_version_id: string;
  review_task_ref: JsonValue;
  status: "pending" | "decided" | "superseded";
  requested_at: TimestampColumn;
}

/** 局部交集扩展 Kysely 类型，不改动既有 `PostgresDatabase` 定义。 */
type ReviewQueueReadDatabaseV1 = PostgresDatabase & {
  "business.review_tasks": ReviewTaskQueueDbRow;
  "business.knowledge_revisions": {
    project_id: string;
    revision_id: string;
    version_id: string;
    definition_type: string;
  };
};

/** 复核域窄读的共同受权入参：队列、搜索与待办共用同一分支复验。 */
interface ReviewQueueReadAuthorizationRequestV1 {
  readonly queryId: string;
  readonly projectId: string;
  readonly actorId: string;
  readonly authorization: AuthorizationContextV1;
}

const asIso = (value: TimestampColumn): string =>
  value instanceof Date ? value.toISOString() : new Date(value).toISOString();

const queueCursorSchema = z.strictObject({
  v: z.literal(1),
  projectId: z.string().min(1),
  reviewType: z.string().optional(),
  status: z.string().optional(),
  submittedAt: RiskDashboardTimestampV1Schema,
  entityId: z.string().min(1),
  versionId: z.string().min(1),
});

const stalePredicate = sql<boolean>`(
  task.status = 'superseded' OR EXISTS (
    SELECT 1 FROM business.review_tasks AS newer
    WHERE newer.project_id = task.project_id AND newer.review_type = task.review_type
      AND newer.target_kind = task.target_kind AND newer.target_entity_id = task.target_entity_id
      AND newer.target_version_id <> task.target_version_id AND newer.requested_at > task.requested_at
  )
)`;

/** 复核任务的精确主体引用：只由登记行的主键列构造，不接受自由文本。 */
const reviewTaskSubject = (entityId: string, versionId: string) =>
  ReviewTaskIdentityRefV1Schema.parse({
    kind: "review-task",
    reference: { entityId, versionId },
  });

const readError = (value: {
  readonly code: "AUTHORIZATION_DENIED" | "UNSUPPORTED_CONTRACT";
  readonly causalRunId: string;
  readonly occurredAt: string;
}): ModuleErrorV1 => {
  if (value.code === "AUTHORIZATION_DENIED") {
    return ModuleErrorV1Schema.parse({
      stageCode: STAGE_CODE_V1,
      occurredAt: value.occurredAt,
      causalRunId: value.causalRunId,
      code: value.code,
      category: "authorization",
      retryable: false,
      requiredCapability: MODULE_BRANCH_CAPABILITY_V1[BRANCH_V1],
      authorizationPolicyRef: ACCESS_POLICY_REF_V1,
    });
  }
  return ModuleErrorV1Schema.parse({
    stageCode: STAGE_CODE_V1,
    occurredAt: value.occurredAt,
    causalRunId: value.causalRunId,
    code: value.code,
    category: "technical",
    retryable: false,
    schemaVersion: "1",
  });
};

const failed = (error: ModuleErrorV1): ReviewQueueReadResultV1 => ({ kind: "failed", error });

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
    requiredCapability: MODULE_BRANCH_CAPABILITY_V1[BRANCH_V1],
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

/**
 * 指向其它工程、其它操作者或未持复核读能力的请求先按授权失败收口，伪造请求无法探出差异
 * （与 C32 `catalogRequestDenied` 同形）。
 */
const readRequestDenied = (value: unknown): boolean => {
  if (typeof value !== "object" || value === null) return false;
  const request = value as Record<string, unknown>;
  const authorization = request.authorization;
  if (typeof authorization !== "object" || authorization === null) return false;
  const context = authorization as Record<string, unknown>;
  if (
    typeof request.projectId === "string" &&
    typeof context.projectId === "string" &&
    request.projectId !== context.projectId
  ) {
    return true;
  }
  if (
    typeof request.actorId === "string" &&
    typeof context.actorId === "string" &&
    request.actorId !== context.actorId
  ) {
    return true;
  }
  const capabilities = context.grantedCapabilities;
  return Array.isArray(capabilities) && !capabilities.includes(CAPABILITY_V1);
};

export interface PostgresReviewQueueReadAdapterOptionsV1 {
  /** 传 `runtime.db` 即可；类型为 `Kysely<PostgresDatabase & 本模块只读行形状>`。 */
  readonly db: unknown;
  /** C05 当前授权复验端口：每条受保护读取在披露任何事实前按当前 actor/工程复验。 */
  readonly authorization: Pick<LocalIdentityAccessV1, "verify">;
  readonly now?: () => Date;
}

/**
 * C33 复核队列只读适配器（design D3，IP-04）：在 review-audit 所有权域内组合既有
 * `business.review_tasks` 登记行，不读其它模块私表、不新建表、不反写任务状态。
 * 每条查询先经 C05 `verify` 复验当前授权；无权、跨工程、游标非法统一收口为逐字相同的
 * AUTHORIZATION_DENIED（不提供存在性 oracle）。
 *
 * `stale` 由拥有方计算：任务已被取代（`superseded`），或同复核类型同目标实体存在更新
 * 目标版本的更晚任务。`triggerReason` 只在登记行存在触发原因事实时输出；复核任务登记行
 * 当前不存该字段，因此本适配器永不输出它（design D3：不得伪造）。
 */
export class PostgresReviewQueueReadAdapter implements ReviewQueueReadPortV1 {
  readonly #db: Kysely<ReviewQueueReadDatabaseV1>;
  readonly #authorization: Pick<LocalIdentityAccessV1, "verify">;
  readonly #now: () => Date;

  constructor(options: PostgresReviewQueueReadAdapterOptionsV1) {
    this.#db = options.db as unknown as Kysely<ReviewQueueReadDatabaseV1>;
    this.#authorization = options.authorization;
    this.#now = options.now ?? (() => new Date());
  }

  async read(query: ReviewQueueReadQueryV1): Promise<ReviewQueueReadResultV1> {
    const parsed = ReviewQueueReadQueryV1Schema.safeParse(query);
    if (!parsed.success) {
      const queryId =
        typeof (query as { queryId?: unknown } | null)?.queryId === "string"
          ? (query as { queryId: string }).queryId
          : STAGE_CODE_V1;
      const occurredAt = this.#now().toISOString();
      if (readRequestDenied(query)) {
        return failed(
          readError({ code: "AUTHORIZATION_DENIED", causalRunId: queryId, occurredAt }),
        );
      }
      return failed(readError({ code: "UNSUPPORTED_CONTRACT", causalRunId: queryId, occurredAt }));
    }
    const valid = parsed.data;
    try {
      await this.#verify(valid);
      return await this.#queueRead(valid);
    } catch {
      return failed(
        readError({
          code: "AUTHORIZATION_DENIED",
          causalRunId: valid.queryId,
          occurredAt: this.#now().toISOString(),
        }),
      );
    }
  }

  /** 当前授权复验（C32 目录读同形）：冻结上下文不替代当前收窄上下文；任何不符按拒绝收口。 */
  async #verify(request: ReviewQueueReadAuthorizationRequestV1): Promise<AuthorizationContextV1> {
    if (
      request.projectId !== request.authorization.projectId ||
      request.actorId !== request.authorization.actorId ||
      !request.authorization.grantedCapabilities.includes(CAPABILITY_V1)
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
      !decision.context.grantedCapabilities.includes(CAPABILITY_V1)
    ) {
      throw deniedError();
    }
    return decision.context;
  }

  /**
   * CH-3 仪表盘复核摘要（design D-04、D-05）。
   *
   * 复核摘要是工程级口径：不受总览空间筛选影响，只统计当前工程仍为 pending 的复核任务，
   * 并按复核类型分组。stale pending 仍计入——过期只表示目标版本已被取代，不等于已决定。
   * 这里不复用 #queueRead 的全量加载与 stale 双循环：SQL 直接按工程与状态分组计数。
   */
  async readDashboard(
    request: RiskDashboardReviewsSourceRequestV1,
  ): Promise<RiskDashboardReviewsSourceResultV1> {
    const parsed = RiskDashboardReviewsSourceRequestV1Schema.safeParse(request);
    if (!parsed.success) {
      return {
        kind: "failed",
        error: readError({
          code: "AUTHORIZATION_DENIED",
          causalRunId: request.queryId,
          occurredAt: this.#now().toISOString(),
        }),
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
          error: readError({
            code: "AUTHORIZATION_DENIED",
            causalRunId: valid.queryId,
            occurredAt: this.#now().toISOString(),
          }),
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
  ): Promise<AuthorizationContextV1> {
    if (
      request.projectId !== request.authorization.projectId ||
      request.actorId !== request.authorization.actorId ||
      !request.authorization.grantedCapabilities.includes(CAPABILITY_V1)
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
      !decision.context.grantedCapabilities.includes(CAPABILITY_V1)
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

  /**
   * CH-9 待办「待你复核」窄读（design D-03、D-06）。
   *
   * 只取 `status = 'pending'` 的复核任务：stale pending 仍是未决事项，因此照样进入待办并
   * 携带 `stale: true`——陈旧写禁止由决定路径负责，不在读侧丢弃事项。过期判定完全在 SQL
   * 内用相关 `EXISTS` 完成，不做全工程扫描，也不在 JS 侧双循环比对。
   *
   * `triggerReason` 与 `risk` 永不输出：复核任务登记行没有触发原因列，也没有可比较的风险等级；
   * `agentAssociation` 需要 Agent 读权与已登记的运行→助手任务引用，本适配器没有该读缝，
   * 因此整项省略而不是查私表或伪造。
   */
  async readTodo(request: ReviewTodoSourceRequestV1): Promise<ReviewTodoSourceResultV1> {
    const fail = (error: ModuleErrorV1): ReviewTodoSourceResultV1 => ({ kind: "failed", error });
    if (request.source !== "reviews") return fail(this.#deniedRead(request.queryId));
    try {
      await this.#verify(request);
      const after = request.after;
      let query = this.#db
        .selectFrom("business.review_tasks as task")
        .select([
          sql<string>`task.review_task_id`.as("review_task_id"),
          sql<string>`task.version_id`.as("version_id"),
          sql<JsonValue>`task.review_task_ref`.as("review_task_ref"),
          sql<"pending" | "decided" | "superseded">`task.status`.as("status"),
          sql<TimestampColumn>`task.requested_at`.as("requested_at"),
          sql<string>`to_char(task.requested_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`.as(
            "submitted_at",
          ),
          stalePredicate.as("stale"),
        ])
        .where(sql<SqlBool>`task.project_id = ${request.projectId}`)
        .where(sql<SqlBool>`task.status = 'pending'`)
        .where(sql<SqlBool>`task.requested_at <= ${request.asOf}::timestamptz`);

      if (after !== undefined) {
        const subject = after.subjectRef;
        // 续页主体与本来源不符：与游标篡改同形收口，不披露区段可见性。
        if (subject.kind !== "review-task") return fail(this.#deniedRead(request.queryId));
        query = query.where(sql<SqlBool>`(
          (task.requested_at, task.review_task_id COLLATE "C", task.version_id COLLATE "C")
            > (${after.submittedAt}::timestamptz,
               ${subject.reference.entityId},
               ${subject.reference.versionId})
        )`);
      }

      const rows = await query
        .orderBy("task.requested_at", "asc")
        .orderBy(sql`task.review_task_id COLLATE "C"`, "asc")
        .orderBy(sql`task.version_id COLLATE "C"`, "asc")
        .limit(request.pageSize + 1)
        .execute();

      const scanned = rows.slice(0, request.pageSize);
      const items: ReviewTodoItemV1[] = [];
      for (const row of scanned) {
        // 登记行由本模块写路径经 ReviewTaskRefV1Schema 构造；不可解析的行不进入待办（不伪造引用）。
        const reviewTaskRef = ReviewTaskRefV1Schema.safeParse(row.review_task_ref);
        if (!reviewTaskRef.success) continue;
        items.push({
          source: "reviews",
          subjectRef: reviewTaskSubject(row.review_task_id, row.version_id),
          submittedAt: row.submitted_at,
          summary: searchSummaryV1("复核任务", row.review_task_id),
          item: {
            reviewTaskRef: reviewTaskRef.data,
            reviewType: reviewTaskRef.data.reviewType,
            submittedAt: asIso(row.requested_at),
            status: row.status,
            stale: row.stale,
          },
        });
      }

      const last = scanned.at(-1);
      return {
        kind: "ready",
        items,
        ...(rows.length > request.pageSize && last !== undefined
          ? {
              nextAfter: {
                submittedAt: last.submitted_at,
                subjectRef: reviewTaskSubject(last.review_task_id, last.version_id),
              },
            }
          : {}),
      };
    } catch (error) {
      return fail(this.#readFailure(error, request.queryId));
    }
  }

  /** 窄读拒权：与队列读、仪表盘读同形，不提供存在性 oracle。 */
  #deniedRead(causalRunId: string): ModuleErrorV1 {
    return readError({
      code: "AUTHORIZATION_DENIED",
      causalRunId,
      occurredAt: this.#now().toISOString(),
    });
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

  async #queueRead(query: ReviewQueueReadQueryV1): Promise<ReviewQueueReadResultV1> {
    let cursor: z.infer<typeof queueCursorSchema> | undefined;
    if (query.payload.cursor !== undefined) {
      cursor = queueCursorSchema.parse(
        JSON.parse(Buffer.from(query.payload.cursor, "base64url").toString("utf8")),
      );
      if (
        cursor.projectId !== query.projectId ||
        cursor.reviewType !== query.payload.reviewType ||
        cursor.status !== query.payload.status
      )
        throw new Error("review queue cursor does not match the query");
    }
    const pageSize = query.payload.pageSize ?? DEFAULT_PAGE_SIZE_V1;
    let selected = this.#db
      .selectFrom("business.review_tasks as task")
      .leftJoin("business.knowledge_revisions as revision", (join) =>
        join
          .on("task.target_kind", "=", "knowledge-revision")
          .onRef("revision.project_id", "=", "task.project_id")
          .onRef("revision.revision_id", "=", "task.target_entity_id")
          .onRef("revision.version_id", "=", "task.target_version_id"),
      )
      .selectAll("task")
      .select([
        "revision.definition_type as knowledge_definition_type",
        stalePredicate.as("stale"),
        sql<string>`to_char(task.requested_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`.as(
          "submitted_at",
        ),
      ])
      .where("task.project_id", "=", query.projectId);
    if (query.payload.reviewType !== undefined)
      selected = selected.where("task.review_type", "=", query.payload.reviewType);
    if (query.payload.status !== undefined)
      selected = selected.where("task.status", "=", query.payload.status);
    if (cursor !== undefined)
      selected = selected.where(sql<SqlBool>`(
      task.requested_at > ${cursor.submittedAt}::timestamptz OR
      (task.requested_at = ${cursor.submittedAt}::timestamptz AND
        (task.review_task_id COLLATE "C", task.version_id COLLATE "C") > (${cursor.entityId}, ${cursor.versionId}))
    )`);
    const rows = await selected
      .orderBy("task.requested_at", "asc")
      .orderBy(sql`task.review_task_id COLLATE "C"`, "asc")
      .orderBy(sql`task.version_id COLLATE "C"`, "asc")
      .limit(pageSize + 1)
      .execute();
    const page = rows.slice(0, pageSize);
    const last = page.at(-1);
    return {
      kind: "succeeded",
      result: {
        kind: "queue-read",
        items: page.map((row) => {
          const reviewTaskRef = ReviewTaskRefV1Schema.parse(row.review_task_ref);
          const definitionType = KnowledgeDefinitionTypeV1Schema.safeParse(
            row.knowledge_definition_type,
          );
          return {
            reviewTaskRef,
            reviewType: reviewTaskRef.reviewType,
            ...(definitionType.success && { knowledgeDefinitionType: definitionType.data }),
            submittedAt: asIso(row.requested_at),
            status: row.status,
            stale: row.stale,
          };
        }),
        ...(rows.length <= pageSize || last === undefined
          ? {}
          : {
              nextCursor: Buffer.from(
                JSON.stringify({
                  v: 1,
                  projectId: query.projectId,
                  reviewType: query.payload.reviewType,
                  status: query.payload.status,
                  submittedAt: last.submitted_at,
                  entityId: last.review_task_id,
                  versionId: last.version_id,
                }),
              ).toString("base64url"),
            }),
      },
    };
  }
}

export const createPostgresReviewQueueReadAdapter = (
  options: PostgresReviewQueueReadAdapterOptionsV1,
): PostgresReviewQueueReadAdapter => new PostgresReviewQueueReadAdapter(options);
