import { pages, objectPath } from "../app/pageAddressTable.js";
/**
 * CH-9 搜索与待办的客户端接缝（design D-07、D-08）。
 *
 * 沿既有 `submitQuery` 走同一条查询传输路径：同一 Cookie、同一信封、同一取消语义，
 * 同一份契约 Schema 解码。本模块不提供通用 RPC，也不接受任意路径：
 * 搜索与待办只有两条登记分支，对象链接只由精确引用构造。
 */
import {
  RiskDashboardTodoReadSuccessV1Schema,
  SearchReadSuccessV1Schema,
  type RiskDashboardTodoReadSuccessV1,
  type SearchItemV1,
  type SearchObjectTypeV1,
  type SearchReadResultV1,
} from "@riskflow/contracts/ports";

import { submitQuery } from "./client.js";

/** 搜索查询分支：与 API 路由目录同名的唯一入口。 */
export const SEARCH_QUERY_BRANCH = "projection.search";
/** 待办查询分支：与 API 路由目录同名的唯一入口。 */
export const REVIEW_TODO_QUERY_BRANCH = "projection.dashboard-read";

export interface SearchRequestV1 {
  readonly keyword: string;
  readonly objectType?: SearchObjectTypeV1;
  readonly cursor?: string;
  readonly retryCursor?: string;
  readonly pageSize?: number;
}

export interface ReviewTodoRequestV1 {
  readonly source?: "reviews" | "warnings" | "commands" | "recommendations";
  readonly cursor?: string;
  readonly retryCursor?: string;
  readonly pageSize?: number;
}

/**
 * 搜索读：返回契约形状的命中项与逐来源状态。
 *
 * `submitQuery` 已经剥掉 moduleResult 信封，交给这里的是成功体本身，
 * 因此按成功体 Schema 解析，而不是再解一次信封。
 */
export const readSearch = async (
  projectId: string,
  request: SearchRequestV1,
  signal?: AbortSignal,
): Promise<SearchReadResultV1> => {
  const result = await submitQuery({
    projectId,
    branch: SEARCH_QUERY_BRANCH,
    payload: {
      keyword: request.keyword,
      ...(request.objectType === undefined ? {} : { objectType: request.objectType }),
      ...(request.cursor === undefined ? {} : { cursor: request.cursor }),
      ...(request.retryCursor === undefined ? {} : { retryCursor: request.retryCursor }),
      ...(request.pageSize === undefined ? {} : { pageSize: request.pageSize }),
    },
    ...(signal === undefined ? {} : { signal }),
  });
  // `submitQuery` 已经剥掉 moduleResult 信封；这里按成功体解析后重新包回统一结果形状，
  // 调用方因此只面对一种结果联合。
  return { kind: "succeeded", result: SearchReadSuccessV1Schema.parse(result) };
};

/** 待办读：返回四个来源各自的状态、一页与继续位置。 */
export const readReviewTodo = async (
  projectId: string,
  request: ReviewTodoRequestV1,
  signal?: AbortSignal,
): Promise<RiskDashboardTodoReadSuccessV1> => {
  const result = await submitQuery({
    projectId,
    branch: REVIEW_TODO_QUERY_BRANCH,
    payload: {
      kind: "todo",
      ...(request.source === undefined ? {} : { source: request.source }),
      ...(request.cursor === undefined ? {} : { cursor: request.cursor }),
      ...(request.retryCursor === undefined ? {} : { retryCursor: request.retryCursor }),
      ...(request.pageSize === undefined ? {} : { pageSize: request.pageSize }),
    },
    ...(signal === undefined ? {} : { signal }),
  });
  return RiskDashboardTodoReadSuccessV1Schema.parse(result);
};

/**
 * 命中项的规范承载路径：只由精确引用构造，不接受任意 href 或路径片段。
 * 资料版本沿用资料详情的实际版本参数（`?version=`），其余按所属详情路由。
 */
export const searchItemPath = (item: SearchItemV1): string => {
  const { entityId, versionId } = item.subjectRef.reference;
  const encoded = encodeURIComponent(entityId);
  switch (item.subjectRef.kind) {
    case "standardized-risk-record":
      return `${objectPath(pages.S6.path, entityId)}?version=${encodeURIComponent(versionId)}`;
    case "source-version":
      return `${pages.S2.path}/${encoded}?version=${encodeURIComponent(versionId)}`;
    case "warning-response-task":
      return `${objectPath(pages.S7.path, entityId)}?version=${encodeURIComponent(versionId)}`;
    case "review-task":
      return reviewAuditPath(entityId, versionId);
    case "risk-assessment-record":
      return `${pages.S4.path}/records/${encoded}?version=${encodeURIComponent(versionId)}`;
  }
};

export function reviewAuditPath(entityId: string, versionId: string) {
  return (
    pages.F4.path +
    "?" +
    new URLSearchParams({
      subjectKind: "review-task",
      subjectId: entityId,
      subjectVersion: versionId,
    })
  );
}
