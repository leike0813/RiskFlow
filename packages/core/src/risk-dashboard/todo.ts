/**
 * 看板读面的待办四来源聚合（design D-25，IP-05／IP-13）。
 *
 * 待办入口由 `projection.dashboard-read` 的 `todo` 查询承载：四个来源各自独立授权、
 * 独立计数、有界分页与独立失败；组合层不读跨域私表，也不产生任何业务事实。
 * 游标按来源绑定：指定来源续页必须携该来源的原游标，未指定来源时不接受游标。
 */
import { z } from "zod";

import {
  ModuleErrorV1Schema,
  REVIEW_TODO_SOURCE_KEYS_V1,
  ReviewTodoAfterV1Schema,
  ReviewTodoSourceResultV1Schema,
  RiskDashboardReadResultV1Schema,
  RiskDashboardTodoReadSuccessV1Schema,
  type ModuleBranchV1,
  type ModuleErrorV1,
  type ReviewTodoAfterV1,
  type ReviewTodoItemV1,
  type ReviewTodoSourceCollectionV1,
  type ReviewTodoSourceRequestV1,
  type ReviewTodoSourceResultV1,
  type ReviewTodoSourceV1,
  type RiskDashboardReadQueryV1,
  type RiskDashboardReadResultV1,
} from "@riskflow/contracts/ports";

import {
  AccessServiceError,
  branchActions,
  type AuthorizationDecisionV1,
  type BusinessActionAuthorizationInputV1,
} from "../access/index.js";

import { dashboardTimestampV1 } from "./timestamp.js";

/** 待办四个来源各自的业务读分支（design D-05；D-21 不得签发已退场分支）。 */
const TODO_SOURCE_BRANCHES_V1 = {
  reviews: "review-audit.read",
  warnings: "warning-response.read",
  commands: "agent-task.read",
  recommendations: "warning-response.read",
} as const satisfies Record<keyof ReviewTodoSourceCollectionV1, ModuleBranchV1>;

/** 待办来源与来源键的固定对应：每个来源只服务一个来源键。 */
const TODO_SOURCE_KEYS_V1 = {
  reviews: "reviews",
  warnings: "warnings",
  commands: "commands",
  recommendations: "recommendations",
} as const satisfies Record<keyof ReviewTodoSourceCollectionV1, ReviewTodoSourceV1>;

/** 待办来源的窄读方法名：与所属 adapter 的公开窄读方法同名。 */
const TODO_SOURCE_METHODS_V1 = {
  reviews: "readTodo",
  warnings: "readTodoWarnings",
  commands: "readTodoCommands",
  recommendations: "readTodoRecommendations",
} as const satisfies Record<TodoSourceKey, string>;

type TodoSourceKey = keyof typeof TODO_SOURCE_BRANCHES_V1;

/** 默认页大小与上限：与契约的 50 条上限一致。 */
const PAGE_SIZE_DEFAULT_V1 = 20;
const PAGE_SIZE_MAX_V1 = 50;

const todoCursorSchema = z.strictObject({
  v: z.literal(1),
  mode: z.literal("todo"),
  projectId: z.string().trim().min(1),
  source: z.enum(REVIEW_TODO_SOURCE_KEYS_V1),
  asOf: z.string().trim().min(1),
  after: ReviewTodoAfterV1Schema.optional(),
});

const encodeCursorV1 = (cursor: unknown): string =>
  Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");

/** 待办游标解码：工程与来源不一致一律拒绝，不静默退化为第一页。 */
const decodeTodoCursorV1 = (
  encoded: string | undefined,
  projectId: string,
  source: ReviewTodoSourceV1,
): { readonly asOf: string; readonly after?: ReviewTodoAfterV1 } | undefined => {
  if (encoded === undefined) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  } catch {
    return undefined;
  }
  const decoded = todoCursorSchema.safeParse(parsed);
  if (!decoded.success) return undefined;
  const value = decoded.data;
  if (value.v !== 1 || value.projectId !== projectId || value.source !== source) return undefined;
  return { asOf: value.asOf, ...(value.after === undefined ? {} : { after: value.after }) };
};

/** 授权判定的技术故障：按 transient 收口，不 catch 成拒权。 */
const transientErrorV1 = (stageCode: string, queryId: string, occurredAt: string): ModuleErrorV1 =>
  ModuleErrorV1Schema.parse({
    code: "TRANSIENT_FAILURE",
    category: "technical",
    retryable: true,
    attempt: 1,
    retryPolicyRef: { entityId: "read-retry-policy", versionId: "v1" },
    diagnosticRef: {
      kind: "diagnostic-artifact",
      reference: { entityId: "risk-dashboard-authorization", versionId: "v1" },
    },
    stageCode,
    occurredAt,
    causalRunId: queryId,
  });

/** 游标非法或来源契约不合：安全失败，不退化为第一页、不伪装成功。 */
const contractErrorV1 = (stageCode: string, queryId: string, occurredAt: string): ModuleErrorV1 =>
  ModuleErrorV1Schema.parse({
    code: "UNSUPPORTED_CONTRACT",
    category: "technical",
    retryable: false,
    schemaVersion: "1",
    stageCode,
    occurredAt,
    causalRunId: queryId,
  });

type AuthorizationOutcomeV1 =
  | { readonly kind: "granted"; readonly decision: AuthorizationDecisionV1 }
  | { readonly kind: "denied" }
  | { readonly kind: "failed"; readonly error: ModuleErrorV1 };

export interface DashboardTodoOptionsV1 {
  /** 四个待办来源的窄读实现；未注入的方法按该来源不可用收口。 */
  readonly todoSources?: ReviewTodoSourceCollectionV1;
  /** 当前授权决定：按来源分支单独签发，不复用入口能力。 */
  readonly authorizeBusinessAction: (
    input: BusinessActionAuthorizationInputV1,
  ) => Promise<AuthorizationDecisionV1>;
  readonly now?: () => Date;
}

export type DashboardTodoQueryV1 = Extract<RiskDashboardReadQueryV1, { kind: "todo" }>;

export const createDashboardTodoRead = (
  options: DashboardTodoOptionsV1,
): { read(query: DashboardTodoQueryV1): Promise<RiskDashboardReadResultV1> } => {
  const now = options.now ?? (() => new Date());

  const authorizeSource = async (
    branch: ModuleBranchV1,
    query: { actorId: string; projectId: string; queryId: string },
  ): Promise<AuthorizationOutcomeV1> => {
    const actions = branchActions(branch);
    try {
      const decision = await options.authorizeBusinessAction({
        actorId: query.actorId,
        projectId: query.projectId,
        actions,
        branch,
        invocationId: `${query.queryId}-${branch}`,
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
      });
      if (
        decision.redacted ||
        decision.context.actorId !== query.actorId ||
        decision.context.projectId !== query.projectId ||
        !actions.every((action) => decision.context.grantedActions.includes(action))
      ) {
        return { kind: "denied" };
      }
      return { kind: "granted", decision };
    } catch (error) {
      if (
        error instanceof AccessServiceError &&
        error.details.code !== "ACCESS_TRANSIENT_FAILURE" &&
        error.details.code !== "ACCESS_TERMINAL_FAILURE"
      ) {
        return { kind: "denied" };
      }
      return {
        kind: "failed",
        error: transientErrorV1(
          "todo.source-authorization",
          query.queryId,
          dashboardTimestampV1(now()),
        ),
      };
    }
  };

  return {
    read: async (query: DashboardTodoQueryV1): Promise<RiskDashboardReadResultV1> => {
      const occurredAt = dashboardTimestampV1(now());
      const requestedSource = query.payload.source;
      const pageSize = Math.min(query.payload.pageSize ?? PAGE_SIZE_DEFAULT_V1, PAGE_SIZE_MAX_V1);

      const sourceKeys = (Object.keys(TODO_SOURCE_BRANCHES_V1) as TodoSourceKey[]).filter(
        (key) => requestedSource === undefined || TODO_SOURCE_KEYS_V1[key] === requestedSource,
      );

      let cursorPosition: { readonly asOf: string; readonly after?: ReviewTodoAfterV1 } | undefined;
      const cursor = query.payload.cursor ?? query.payload.retryCursor;
      if (cursor !== undefined) {
        if (requestedSource === undefined) {
          return RiskDashboardReadResultV1Schema.parse({
            kind: "failed",
            error: contractErrorV1("todo.cursor", query.queryId, occurredAt),
          });
        }
        const decoded = decodeTodoCursorV1(cursor, query.projectId, requestedSource);
        if (decoded === undefined) {
          return RiskDashboardReadResultV1Schema.parse({
            kind: "failed",
            error: contractErrorV1("todo.cursor", query.queryId, occurredAt),
          });
        }
        cursorPosition = decoded;
      }

      const results = await Promise.all(
        sourceKeys.map(async (key) => {
          const branch = TODO_SOURCE_BRANCHES_V1[key];
          const authorization = await authorizeSource(branch, query);
          if (authorization.kind === "denied") {
            return { key, status: { kind: "forbidden" as const } };
          }
          if (authorization.kind === "failed") {
            return { key, status: { kind: "unavailable" as const, error: authorization.error } };
          }
          const request: ReviewTodoSourceRequestV1 = {
            queryId: query.queryId,
            projectId: query.projectId,
            actorId: query.actorId,
            requestedAt: query.requestedAt,
            authorization: authorization.decision.context,
            source: TODO_SOURCE_KEYS_V1[key],
            asOf: cursorPosition?.asOf ?? occurredAt,
            ...(cursorPosition?.after === undefined ? {} : { after: cursorPosition.after }),
            pageSize,
          };
          try {
            const reader = options.todoSources?.[key] as unknown as
              Record<string, unknown> | undefined;
            const method = reader?.[TODO_SOURCE_METHODS_V1[key]];
            if (typeof method !== "function") {
              return {
                key,
                status: {
                  kind: "unavailable" as const,
                  error: contractErrorV1("todo.source-not-injected", query.queryId, occurredAt),
                },
              };
            }
            const output = await (
              method as (input: ReviewTodoSourceRequestV1) => Promise<unknown>
            ).call(reader, request);
            const parsed = ReviewTodoSourceResultV1Schema.safeParse(output);
            if (!parsed.success) {
              return {
                key,
                status: {
                  kind: "unavailable" as const,
                  error: contractErrorV1("todo.source-result", query.queryId, occurredAt),
                },
              };
            }
            return { key, output: parsed.data };
          } catch {
            return {
              key,
              status: {
                kind: "unavailable" as const,
                error: transientErrorV1("todo.source-read", query.queryId, occurredAt),
              },
            };
          }
        }),
      );

      const sources: Record<string, unknown> = {};
      for (const result of results) {
        // 失败来源的重试游标绑定原上界与原位置：重试重放同一页，不悄悄跳到下一页。
        const retryCursorFor = (key: TodoSourceKey): string =>
          encodeCursorV1({
            v: 1,
            mode: "todo",
            projectId: query.projectId,
            source: TODO_SOURCE_KEYS_V1[key],
            asOf: cursorPosition?.asOf ?? occurredAt,
            ...(cursorPosition?.after === undefined ? {} : { after: cursorPosition.after }),
          });
        if ("status" in result) {
          sources[result.key] =
            result.status.kind === "forbidden"
              ? { kind: "forbidden" }
              : {
                  kind: "unavailable",
                  error: result.status.error,
                  retryCursor: retryCursorFor(result.key),
                };
          continue;
        }
        const output: ReviewTodoSourceResultV1 = result.output;
        if (output.kind === "failed") {
          const denied = output.error.code === "AUTHORIZATION_DENIED";
          sources[result.key] = denied
            ? { kind: "forbidden" }
            : {
                kind: "unavailable",
                error: output.error,
                retryCursor: retryCursorFor(result.key),
              };
          continue;
        }
        const items: ReviewTodoItemV1[] = output.items;
        const nextAfter = output.nextAfter;
        sources[result.key] = {
          kind: "ready",
          items,
          pageCount: items.length,
          ...(nextAfter === undefined
            ? {}
            : {
                nextCursor: encodeCursorV1({
                  v: 1,
                  mode: "todo",
                  projectId: query.projectId,
                  source: TODO_SOURCE_KEYS_V1[result.key],
                  asOf: cursorPosition?.asOf ?? occurredAt,
                  after: nextAfter,
                }),
              }),
        };
      }

      return RiskDashboardReadResultV1Schema.parse({
        kind: "succeeded",
        result: RiskDashboardTodoReadSuccessV1Schema.parse({
          kind: "todo-read",
          schemaVersion: "1",
          asOf: cursorPosition?.asOf ?? occurredAt,
          sources,
        }),
      });
    },
  };
};
