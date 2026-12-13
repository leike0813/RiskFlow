import { type ActionV1 } from "@riskflow/contracts/vocabulary";
/**
 * CH-9 搜索组合服务（design D-01～D-07）。待办四来源聚合已并入看板读面（design D-25）。
 *
 * 纯组合层：按来源分别取得当前授权决定，分别调用所属模块的窄读，再把结果组合成一次公共读。
 * 组合层不读跨域私表、不累计目录页、不评分、不调用模型，也不产生任何业务事实。
 *
 * 授权：入口资格与来源读权是两件事。入口只证明「可以请求」，
 * 五类搜索对象各自按自己的业务分支重新取得当前决定；
 * 无权来源只产生该来源的失败，不影响其它来源，也不把入口能力当成来源能力。
 */
import { z } from "zod";

import {
  compareSearchIdentifiersV1,
  ModuleErrorV1Schema,
  SearchObjectTypeV1Schema,
  SearchReadResultV1Schema,
  SearchSourceResultV1Schema,
  searchSourceOrderV1,
  type ModuleBranchV1,
  type ModuleErrorV1,
  type SearchAfterV1,
  type SearchItemV1,
  type SearchObjectTypeV1,
  type SearchReadQueryV1,
  type SearchReadResultV1,
  type SearchSourceCollectionV1,
  type SearchSourceRequestV1,
} from "@riskflow/contracts/ports";

import {
  ACCESS_POLICY_REF_V1,
  AccessServiceError,
  branchActions,
  type AuthorizationDecisionV1,
  type BusinessActionAuthorizationInputV1,
} from "../access/index.js";

/** 搜索五个来源各自的业务读分支与能力位（design D-03）。 */
const SEARCH_SOURCE_BRANCHES_V1 = {
  riskRecords: "risk-identification.record-catalog",
  sourceVersions: "engineering-data.source-catalog",
  warningTasks: "warning-response.read",
  reviewTasks: "review-audit.read",
  assessmentRecords: "risk-assessment.read",
} as const satisfies Record<keyof SearchSourceCollectionV1, ModuleBranchV1>;

/** 搜索来源与对象类型的固定对应：每个来源只服务一种对象类型（design D-03）。 */
const SEARCH_SOURCE_OBJECT_TYPES_V1 = {
  riskRecords: "standardized-risk-record",
  sourceVersions: "source-version",
  warningTasks: "warning-response-task",
  reviewTasks: "review-task",
  assessmentRecords: "risk-assessment-record",
} as const satisfies Record<keyof SearchSourceCollectionV1, SearchObjectTypeV1>;

type SearchSourceKey = keyof typeof SEARCH_SOURCE_BRANCHES_V1;

/** 默认页大小与上限：与契约的 50 条上限一致（design D-02）。 */
const PAGE_SIZE_DEFAULT_V1 = 20;
const PAGE_SIZE_MAX_V1 = 50;

/** 搜索合并一次最多进入组合的候选数：五个来源各至多 pageSize+1（design D-04）。 */
const SEARCH_CANDIDATE_LIMIT_V1 = 5 * (PAGE_SIZE_MAX_V1 + 1);

const searchCursorSchema = z.strictObject({
  v: z.literal(1),
  mode: z.literal("search"),
  projectId: z.string().trim().min(1),
  keyword: z.string().trim().min(1).max(100),
  objectType: SearchObjectTypeV1Schema.optional(),
  asOf: z.string().trim().min(1),
  after: z
    .strictObject({
      recordedAt: z.string().trim().min(1),
      kind: SearchObjectTypeV1Schema,
      entityId: z.string().trim().min(1),
      versionId: z.string().trim().min(1),
    })
    .optional(),
});

/** 六位小数 UTC 时间文本：字符串序与时间序一致，可直接用于游标比较。 */
export const searchDockTimestampV1 = (value: Date): string => {
  const iso = value.toISOString();
  return `${iso.slice(0, 19)}.${iso.slice(20, 23)}000Z`;
};

const encodeCursorV1 = (cursor: unknown): string =>
  Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");

/**
 * 搜索游标解码：工程、关键词与对象类型不一致一律拒绝，位置必须落在上界之内。
 * 错工程、错关键词、错类型的游标在这里安全失败，不静默退化为第一页（design D-04）。
 */
const decodeSearchCursorV1 = (
  encoded: string | undefined,
  projectId: string,
  keyword: string,
  objectType: SearchObjectTypeV1 | undefined,
): { readonly asOf: string; readonly after?: SearchAfterV1 } | undefined => {
  if (encoded === undefined) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  } catch {
    return undefined;
  }
  const decoded = searchCursorSchema.safeParse(parsed);
  if (!decoded.success) return undefined;
  const value = decoded.data;
  if (value.v !== 1 || value.projectId !== projectId || value.keyword !== keyword) return undefined;
  if ((value.objectType ?? undefined) !== objectType) return undefined;
  return { asOf: value.asOf, ...(value.after === undefined ? {} : { after: value.after }) };
};

/** 无权来源的稳定错误：不区分「无权」与「不存在」，也不附带任何来源事实。 */
const deniedErrorV1 = (
  requiredActions: readonly ActionV1[],
  stageCode: string,
  queryId: string,
  occurredAt: string,
): ModuleErrorV1 =>
  ModuleErrorV1Schema.parse({
    code: "AUTHORIZATION_DENIED",
    category: "authorization",
    retryable: false,
    requiredActions: [...requiredActions],
    authorizationPolicyRef: ACCESS_POLICY_REF_V1,
    stageCode,
    occurredAt,
    causalRunId: queryId,
  });

/** 授权判定的技术故障：按 transient 收口，不 catch 成拒权（design D-07）。 */
const transientErrorV1 = (stageCode: string, queryId: string, occurredAt: string): ModuleErrorV1 =>
  ModuleErrorV1Schema.parse({
    code: "TRANSIENT_FAILURE",
    category: "technical",
    retryable: true,
    attempt: 1,
    retryPolicyRef: { entityId: "read-retry-policy", versionId: "v1" },
    diagnosticRef: {
      kind: "diagnostic-artifact",
      reference: { entityId: "search-dock-authorization", versionId: "v1" },
    },
    stageCode,
    occurredAt,
    causalRunId: queryId,
  });

/** 游标非法或来源契约不合：安全失败，不退化为第一页、不伪装成功（design D-04）。 */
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

export interface SearchDockServiceOptionsV1 {
  /** 五个搜索来源的窄读实现；由所属模块提供，组合层只调用其公开窄读方法。 */
  readonly searchSources: SearchSourceCollectionV1;
  /** 当前授权决定：按来源分支单独签发，不复用入口能力。 */
  readonly authorizeBusinessAction: (
    input: BusinessActionAuthorizationInputV1,
  ) => Promise<AuthorizationDecisionV1>;
  readonly now?: () => Date;
}

type AuthorizationOutcomeV1 =
  | { readonly kind: "granted"; readonly decision: AuthorizationDecisionV1 }
  | { readonly kind: "denied" }
  | { readonly kind: "failed"; readonly error: ModuleErrorV1 };

/** 搜索命中全序：登记时间降序、类型升序、实体标识升序、版本标识升序（design D-04）。 */
const compareSearchItemsV1 = (left: SearchItemV1, right: SearchItemV1): number => {
  if (left.recordedAt !== right.recordedAt) return left.recordedAt < right.recordedAt ? 1 : -1;
  const leftKind = left.subjectRef.kind;
  const rightKind = right.subjectRef.kind;
  if (leftKind !== rightKind) {
    const leftOrder = searchSourceOrderV1(leftKind);
    const rightOrder = searchSourceOrderV1(rightKind);
    if (leftOrder !== rightOrder) return leftOrder < rightOrder ? -1 : 1;
  }
  const leftEntity = left.subjectRef.reference.entityId;
  const rightEntity = right.subjectRef.reference.entityId;
  if (leftEntity !== rightEntity) return compareSearchIdentifiersV1(leftEntity, rightEntity);
  const leftVersion = left.subjectRef.reference.versionId;
  const rightVersion = right.subjectRef.reference.versionId;
  if (leftVersion !== rightVersion) return compareSearchIdentifiersV1(leftVersion, rightVersion);
  return 0;
};

export const createSearchReadService = (
  options: SearchDockServiceOptionsV1,
): { read(query: SearchReadQueryV1): Promise<SearchReadResultV1> } => {
  const now = options.now ?? (() => new Date());

  /** 来源授权：按该来源的业务分支单独取得当前决定；无权只影响该来源。 */
  const authorizeSource = async (
    branch: ModuleBranchV1,
    query: { actorId: string; projectId: string; queryId: string },
    stageCode: string,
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
        error: transientErrorV1(stageCode, query.queryId, searchDockTimestampV1(now())),
      };
    }
  };

  return {
    read: async (query: SearchReadQueryV1): Promise<SearchReadResultV1> => {
      const occurredAt = searchDockTimestampV1(now());
      const keyword = query.payload.keyword;
      const objectType = query.payload.objectType;
      const pageSize = Math.min(query.payload.pageSize ?? PAGE_SIZE_DEFAULT_V1, PAGE_SIZE_MAX_V1);
      const cursor = query.payload.cursor ?? query.payload.retryCursor;
      const decoded = decodeSearchCursorV1(cursor, query.projectId, keyword, objectType);
      if (cursor !== undefined && decoded === undefined) {
        return SearchReadResultV1Schema.parse({
          kind: "failed",
          error: contractErrorV1("search.cursor", query.queryId, occurredAt),
        });
      }
      const asOf = decoded?.asOf ?? occurredAt;
      const after = decoded?.after;

      const sourceKeys = (Object.keys(SEARCH_SOURCE_BRANCHES_V1) as SearchSourceKey[]).filter(
        (key) => objectType === undefined || SEARCH_SOURCE_OBJECT_TYPES_V1[key] === objectType,
      );

      const results = await Promise.all(
        sourceKeys.map(async (key) => {
          const branch = SEARCH_SOURCE_BRANCHES_V1[key];
          const authorization = await authorizeSource(branch, query, "search.source-authorization");
          if (authorization.kind === "denied") {
            return {
              key,
              status: {
                kind: "forbidden" as const,
                error: deniedErrorV1(
                  branchActions(branch),
                  "search.source-authorization",
                  query.queryId,
                  occurredAt,
                ),
              },
            };
          }
          if (authorization.kind === "failed") {
            return { key, status: { kind: "unavailable" as const, error: authorization.error } };
          }
          const request: SearchSourceRequestV1 = {
            queryId: query.queryId,
            projectId: query.projectId,
            actorId: query.actorId,
            requestedAt: query.requestedAt,
            authorization: authorization.decision.context,
            keyword,
            objectType: SEARCH_SOURCE_OBJECT_TYPES_V1[key],
            asOf,
            ...(after === undefined ? {} : { after }),
            pageSize,
          };
          try {
            const output = await options.searchSources[key].search(request);
            const parsed = SearchSourceResultV1Schema.safeParse(output);
            if (!parsed.success) {
              return {
                key,
                status: {
                  kind: "unavailable" as const,
                  error: contractErrorV1("search.source-result", query.queryId, occurredAt),
                },
              };
            }
            return { key, output: parsed.data };
          } catch {
            return {
              key,
              status: {
                kind: "unavailable" as const,
                error: transientErrorV1("search.source-read", query.queryId, occurredAt),
              },
            };
          }
        }),
      );

      // 合并：全部成功来源的候选按全序合并后取前 pageSize 条；
      // 任一来源技术失败时本页不完整，只给绑定原上界与原位置的 retryCursor。
      const candidates: SearchItemV1[] = [];
      const sourceStatus = new Map<
        SearchSourceKey,
        { kind: "ready" } | { kind: "forbidden" } | { kind: "unavailable"; error: ModuleErrorV1 }
      >();
      let incomplete = false;
      for (const result of results) {
        if ("status" in result) {
          sourceStatus.set(result.key, result.status);
          if (result.status.kind === "unavailable") incomplete = true;
          continue;
        }
        if (result.output.kind === "failed") {
          const denied = result.output.error.code === "AUTHORIZATION_DENIED";
          sourceStatus.set(
            result.key,
            denied ? { kind: "forbidden" } : { kind: "unavailable", error: result.output.error },
          );
          if (!denied) incomplete = true;
          continue;
        }
        candidates.push(...result.output.items);
        sourceStatus.set(result.key, { kind: "ready" });
      }
      if (candidates.length > SEARCH_CANDIDATE_LIMIT_V1) {
        return SearchReadResultV1Schema.parse({
          kind: "failed",
          error: contractErrorV1("search.candidate-limit", query.queryId, occurredAt),
        });
      }
      candidates.sort(compareSearchItemsV1);
      const items = candidates.slice(0, pageSize);
      const pageCounts = new Map<SearchSourceKey, number>();
      for (const item of items) {
        const key = (Object.keys(SEARCH_SOURCE_OBJECT_TYPES_V1) as SearchSourceKey[]).find(
          (candidate) => SEARCH_SOURCE_OBJECT_TYPES_V1[candidate] === item.subjectRef.kind,
        );
        if (key === undefined) continue;
        pageCounts.set(key, (pageCounts.get(key) ?? 0) + 1);
      }
      const sources: Record<string, unknown> = {};
      for (const key of sourceKeys) {
        const status = sourceStatus.get(key);
        // 来源键按对象类型登记：调用方据此知道哪一类对象被查询过、被拒权或不可用。
        sources[SEARCH_SOURCE_OBJECT_TYPES_V1[key]] =
          status === undefined || status.kind === "ready"
            ? { kind: "ready", pageCount: pageCounts.get(key) ?? 0 }
            : status.kind === "forbidden"
              ? { kind: "forbidden" }
              : { kind: "unavailable", error: status.error };
      }

      const last = items[items.length - 1];
      const cursorBase = {
        v: 1 as const,
        mode: "search" as const,
        projectId: query.projectId,
        keyword,
        ...(objectType === undefined ? {} : { objectType }),
        asOf,
      };
      if (incomplete) {
        // 失败来源不越过：重试沿同一上界与原位置重放，不推进成功来源。
        return SearchReadResultV1Schema.parse({
          kind: "succeeded",
          result: {
            kind: "search",
            schemaVersion: "1",
            asOf,
            items,
            sources,
            complete: false,
            retryCursor: encodeCursorV1(
              after === undefined ? cursorBase : { ...cursorBase, after },
            ),
          },
        });
      }
      const hasMore = candidates.length > pageSize;
      return SearchReadResultV1Schema.parse({
        kind: "succeeded",
        result: {
          kind: "search",
          schemaVersion: "1",
          asOf,
          items,
          sources,
          complete: true,
          ...(hasMore && last !== undefined
            ? {
                nextCursor: encodeCursorV1({
                  ...cursorBase,
                  after: {
                    recordedAt: last.recordedAt,
                    kind: last.subjectRef.kind,
                    entityId: last.subjectRef.reference.entityId,
                    versionId: last.subjectRef.reference.versionId,
                  },
                }),
              }
            : {}),
        },
      });
    },
  };
};
