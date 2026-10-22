import { useEffect, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";

import { StatusTag, type StatusTone } from "../components/StatusTag";
import { Card } from "../components/Card";
import { DataTable } from "../components/DataTable";
import { PageStateView } from "../components/PageStateView";
import { clientError } from "../api/client";
import { useEngineering, usePageQuery } from "../api/engineering";
import type {
  GovernanceBodyView,
  GovernanceLifecycleStatus,
  GovernanceListItemView,
  GovernanceListPageView,
  GovernanceReleaseView,
  GovernanceRevisionView,
  KindRef,
} from "../api/operations";
import {
  listKnowledgeDefinitions,
  readKnowledgeRelease,
  readKnowledgeRevision,
} from "../api/operations";

/** 治理域的规范地址与标题：路由、页面与内部链接共用同一份来源。 */
export const KNOWLEDGE_ROUTE_TITLES_V1 = {
  "/knowledge": "治理",
  "/knowledge/mechanisms": "风险源清单",
  "/knowledge/rules": "评分规则",
  "/knowledge/indicators": "指标体系与量化标准",
  "/knowledge/measures": "措施库",
  "/knowledge/matrix": "风险矩阵",
  "/knowledge/process-model": "工序模型治理",
  "/knowledge/standards": "规范标准库",
  "/knowledge/cases": "类比工程案例库",
  "/knowledge/retrieval-result": "检索结果",
} as const;

export type KnowledgeRoutePathV1 = keyof typeof KNOWLEDGE_ROUTE_TITLES_V1;

/** 治理二级入口：九个知识位置，审计与报告不属知识页签。 */
export const knowledgeTabs = [
  { to: "/knowledge/mechanisms", label: KNOWLEDGE_ROUTE_TITLES_V1["/knowledge/mechanisms"] },
  { to: "/knowledge/rules", label: KNOWLEDGE_ROUTE_TITLES_V1["/knowledge/rules"] },
  {
    to: "/knowledge/indicators",
    label: KNOWLEDGE_ROUTE_TITLES_V1["/knowledge/indicators"],
  },
  { to: "/knowledge/measures", label: KNOWLEDGE_ROUTE_TITLES_V1["/knowledge/measures"] },
  { to: "/knowledge/matrix", label: KNOWLEDGE_ROUTE_TITLES_V1["/knowledge/matrix"] },
  {
    to: "/knowledge/process-model",
    label: KNOWLEDGE_ROUTE_TITLES_V1["/knowledge/process-model"],
  },
  { to: "/knowledge/standards", label: KNOWLEDGE_ROUTE_TITLES_V1["/knowledge/standards"] },
  { to: "/knowledge/cases", label: KNOWLEDGE_ROUTE_TITLES_V1["/knowledge/cases"] },
  {
    to: "/knowledge/retrieval-result",
    label: KNOWLEDGE_ROUTE_TITLES_V1["/knowledge/retrieval-result"],
  },
];

/** 指标体系与量化标准的七类配置区域，各自独立读取与呈现。 */
export const INDICATOR_CONFIGURATION_TYPES_V1 = [
  "indicator-system",
  "indicator-field-mapping",
  "weight-set",
  "scoring-strategy",
  "risk-acceptance-threshold",
  "monitoring-warning-threshold",
  "joint-trigger-policy",
] as const;

export type IndicatorConfigurationTypeV1 = (typeof INDICATOR_CONFIGURATION_TYPES_V1)[number];

export const INDICATOR_CONFIGURATION_LABELS_V1: Record<IndicatorConfigurationTypeV1, string> = {
  "indicator-system": "指标体系",
  "indicator-field-mapping": "字段映射",
  "weight-set": "权重",
  "scoring-strategy": "评分策略",
  "risk-acceptance-threshold": "风险可接受阈值",
  "monitoring-warning-threshold": "监测预警阈值",
  "joint-trigger-policy": "联合触发规则",
};

/** 规则页可选的两类正文。 */
export const RULE_DEFINITION_TYPES_V1 = ["structured-scoring-rule", "applicable-rule-set"] as const;

export const LIFECYCLE_LABEL: Record<GovernanceLifecycleStatus, string> = {
  draft: "草稿",
  "in-review": "待审核",
  published: "已发布",
  deactivated: "已停用",
};

export const LIFECYCLE_TONE: Record<GovernanceLifecycleStatus, StatusTone> = {
  draft: "neutral",
  "in-review": "review",
  published: "success",
  deactivated: "failed",
};

export const LIFECYCLE_FILTERS: {
  value: GovernanceLifecycleStatus | undefined;
  label: string;
}[] = [
  { value: undefined, label: "全部" },
  { value: "draft", label: "草稿" },
  { value: "in-review", label: "待审核" },
  { value: "published", label: "已发布" },
  { value: "deactivated", label: "已停用" },
];

/** 审核状态筛选行（知识页共用）。 */
export function LifecycleFilters({
  value,
  onChange,
  className,
}: {
  value: GovernanceLifecycleStatus | undefined;
  onChange: (next: GovernanceLifecycleStatus | undefined) => void;
  className: string;
}) {
  return (
    <div className={className}>
      {LIFECYCLE_FILTERS.map((filter) => (
        <button
          key={filter.label}
          type="button"
          className={`kme-filter${value === filter.value ? " kme-filter--active" : ""}`}
          onClick={() => onChange(filter.value)}
        >
          {filter.label}
        </button>
      ))}
    </div>
  );
}

/** 治理条目精确读取：优先当前发布，否则最新修订；两者皆无返回 null（定义无版本）。 */
export const readGovernanceDetail = async (
  projectId: string,
  item: GovernanceListItemView,
  signal: AbortSignal,
): Promise<GovernanceReleaseView | GovernanceRevisionView | null> => {
  if (item.currentReleaseRef !== undefined) {
    return readKnowledgeRelease(projectId, item.currentReleaseRef, signal);
  }
  if (item.currentRevisionRef !== undefined) {
    return readKnowledgeRevision(projectId, item.currentRevisionRef, signal);
  }
  return null;
};

export const lifecycleStatusOf = (
  detail: GovernanceReleaseView | GovernanceRevisionView,
): GovernanceLifecycleStatus =>
  "releaseRef" in detail
    ? detail.deactivatedAt !== undefined
      ? "deactivated"
      : "published"
    : (detail.revisionStatus as GovernanceLifecycleStatus);

/** 治理状态标签（知识页共用）。 */
export function LifecycleTag({ status }: { status: GovernanceLifecycleStatus }) {
  return <StatusTag tone={LIFECYCLE_TONE[status]}>{LIFECYCLE_LABEL[status]}</StatusTag>;
}

/** 精确选择：发布与修订两套互斥成套参数，另带可选的正文类型与条目定位。 */
export type GovernanceExactSelectionV1 =
  | { readonly kind: "release"; readonly releaseRef: KindRef }
  | { readonly kind: "revision"; readonly revisionRef: KindRef }
  | { readonly kind: "none" };

const single = (values: readonly string[]): string | undefined => {
  if (values.length === 0) return undefined;
  // 重复、空值都视为非法选择：显式参数不允许含糊。
  if (values.length > 1) throw clientError("NOT_FOUND");
  const value = values[0] ?? "";
  if (value.length === 0) throw clientError("NOT_FOUND");
  return value;
};

/**
 * 读取成套精确选择参数。
 *
 * 发布用 `release/releaseVersion`，修订用 `knowledgeRevision/knowledgeRevisionVersion`；
 * 两套互斥，且各自必须成套。空值、重复、缺项与冲突一律安全拒绝，不回落当前发布或首条。
 */
export const readExactSelection = (
  searchParams: URLSearchParams,
  allowedDefinitionTypes?: readonly string[],
): GovernanceExactSelectionV1 => {
  const releases = searchParams.getAll("release");
  const releaseVersions = searchParams.getAll("releaseVersion");
  const revisions = searchParams.getAll("knowledgeRevision");
  const revisionVersions = searchParams.getAll("knowledgeRevisionVersion");
  const definitionTypes = searchParams.getAll("definitionType");
  const hasRelease = releases.length > 0 || releaseVersions.length > 0;
  const hasRevision = revisions.length > 0 || revisionVersions.length > 0;
  if (hasRelease && hasRevision) throw clientError("NOT_FOUND");
  if (definitionTypes.length > 0) {
    const definitionType = single(definitionTypes);
    if (definitionType === undefined) throw clientError("NOT_FOUND");
    if (allowedDefinitionTypes !== undefined && !allowedDefinitionTypes.includes(definitionType)) {
      throw clientError("NOT_FOUND");
    }
  }
  if (!hasRelease && !hasRevision) {
    // 条目定位必须成套：只给 entry 而不给精确版本是不完整选择，安全拒绝，不回落目录。
    if (searchParams.getAll("entry").length > 0) throw clientError("NOT_FOUND");
    return { kind: "none" };
  }
  if (hasRelease) {
    const entityId = single(releases);
    const versionId = single(releaseVersions);
    if (entityId === undefined || versionId === undefined) throw clientError("NOT_FOUND");
    return {
      kind: "release",
      releaseRef: {
        kind: "knowledge-release",
        reference: { entityId, versionId },
      },
    };
  }
  const entityId = single(revisions);
  const versionId = single(revisionVersions);
  if (entityId === undefined || versionId === undefined) throw clientError("NOT_FOUND");
  return {
    kind: "revision",
    revisionRef: {
      kind: "knowledge-revision",
      reference: { entityId, versionId },
    },
  };
};

/** 精确选择的稳定键：切换工程、类型或引用时重建查询。 */
export const exactSelectionKey = (selection: GovernanceExactSelectionV1): string =>
  selection.kind === "none"
    ? "none"
    : selection.kind === "release"
      ? `release:${selection.releaseRef.reference.entityId}@${selection.releaseRef.reference.versionId}`
      : `revision:${selection.revisionRef.reference.entityId}@${selection.revisionRef.reference.versionId}`;

/**
 * 治理目录查询：真实服务端有界页、状态筛选与游标续页。
 *
 * 筛选、工程或类型变化即清空旧游标，续页不串筛选；客户端不遍历目录补全正文。
 */
export function useGovernanceCatalog(
  definitionType: string,
  status: GovernanceLifecycleStatus | undefined,
) {
  const { selector } = useEngineering();
  const [cursor, setCursor] = useState<string | undefined>(undefined);
  useEffect(() => {
    setCursor(undefined);
  }, [selector.projectId, definitionType, status]);
  const query = usePageQuery<GovernanceListPageView>(
    (projectId, signal) =>
      listKnowledgeDefinitions(
        projectId,
        {
          definitionType,
          ...(status === undefined ? {} : { lifecycleStatus: status }),
          ...(cursor === undefined ? {} : { cursor }),
        },
        signal,
      ),
    [selector.projectId, definitionType, status, cursor],
  );
  return { ...query, cursor, setCursor };
}

/**
 * 目录点击写入服务端返回的完整精确引用：发布与修订两套互斥，不手输 ID，
 * 也不以缺版本推断最新。
 */
export const governanceSelectionPath = (
  base: string,
  item: GovernanceListItemView,
  search: URLSearchParams,
): string => {
  const next = new URLSearchParams(search);
  next.delete("release");
  next.delete("releaseVersion");
  next.delete("knowledgeRevision");
  next.delete("knowledgeRevisionVersion");
  if (item.currentReleaseRef !== undefined) {
    next.set("release", item.currentReleaseRef.reference.entityId);
    next.set("releaseVersion", item.currentReleaseRef.reference.versionId);
  } else if (item.currentRevisionRef !== undefined) {
    next.set("knowledgeRevision", item.currentRevisionRef.reference.entityId);
    next.set("knowledgeRevisionVersion", item.currentRevisionRef.reference.versionId);
  }
  return `${base}?${next.toString()}`;
};

/** 精确读取的正文与身份：版本、停用与生效时间都来自所选精确对象。 */
export interface GovernanceExactBodyV1 {
  readonly body: GovernanceBodyView;
  readonly ref: KindRef;
  readonly deactivatedAt?: string;
  readonly effectiveFrom?: string;
  readonly revisionStatus?: string;
}

/**
 * 精确正文读取：按成套参数直接读目标版本，类型不符即安全拒绝。
 *
 * 无精确选择时返回 null，由目录分支继续；精确详情不依赖目录首页。
 */
export const readExactGovernanceBody = async (
  projectId: string,
  selection: GovernanceExactSelectionV1,
  definitionType: string,
  signal: AbortSignal,
): Promise<GovernanceExactBodyV1 | null> => {
  if (selection.kind === "release") {
    const release = await readKnowledgeRelease(projectId, selection.releaseRef, signal);
    if (release.body.definitionType !== definitionType) throw clientError("NOT_FOUND");
    return {
      body: release.body,
      ref: release.releaseRef,
      ...(release.deactivatedAt === undefined ? {} : { deactivatedAt: release.deactivatedAt }),
      effectiveFrom: release.effectiveFrom,
    };
  }
  if (selection.kind === "revision") {
    const revision = await readKnowledgeRevision(projectId, selection.revisionRef, signal);
    if (revision.body.definitionType !== definitionType) throw clientError("NOT_FOUND");
    return {
      body: revision.body,
      ref: revision.revisionRef,
      revisionStatus: revision.revisionStatus,
    };
  }
  return null;
};

/** 正文条目定位：只定位本正文中实际存在的条目，不作为读取其它对象的线索。 */
export const readEntryParam = (searchParams: URLSearchParams): string | undefined => {
  const entries = searchParams.getAll("entry");
  if (entries.length === 0) return undefined;
  const entry = single(entries);
  if (entry === undefined) throw clientError("NOT_FOUND");
  return entry;
};

/**
 * 三键成套引用（种类 + 标识 + 版本）。
 *
 * 缺项、重复、空值与种类不符都不补齐：返回 invalid 让调用方拒绝，而不是回落整个工程、
 * 当前发布或另一个对象。这样查询参数只能是选择线索，不能变成读取别的对象的授权。
 */
export const readReferenceTriple = (
  searchParams: URLSearchParams,
  keys: readonly [string, string, string],
  expectedKind?: string,
): KindRef | undefined | "invalid" => {
  const values = keys.map((key) => searchParams.getAll(key));
  if (values.every((items) => items.length === 0)) return undefined;
  const [kind, entityId, versionId] = values.map((items) =>
    items.length === 1 && (items[0] ?? "").length > 0 ? items[0] : undefined,
  );
  if (kind === undefined || entityId === undefined || versionId === undefined) return "invalid";
  if (expectedKind !== undefined && kind !== expectedKind) return "invalid";
  return { kind, reference: { entityId, versionId } };
};

export interface GovernanceCatalogSectionPropsV1 {
  readonly definitionType: string;
  readonly title: string;
  readonly emptyMessage: string;
  readonly allowedDefinitionTypes?: readonly string[];
  /** 正文渲染器同时拿到所选精确引用：版本与条目定位不靠正文自身推断。 */
  readonly renderBody: (body: GovernanceBodyView, ref: KindRef) => ReactNode;
  /** 目录点击写回的规范地址；缺省用当前路径。 */
  readonly basePath?: string;
}

/**
 * 治理目录与精确正文：目录使用真实服务端有界页，精确详情独立读取。
 *
 * 精确选择优先于目录：带成套参数时直接读目标版本，不依赖目录首页；目录筛选、工程切换
 * 与精确选择变化都会清空旧内容与游标，迟到响应不覆盖新上下文。
 */
export function GovernanceCatalogSection({
  definitionType,
  title,
  emptyMessage,
  allowedDefinitionTypes,
  renderBody,
  basePath,
}: GovernanceCatalogSectionPropsV1) {
  const { selector } = useEngineering();
  const [searchParams, setSearchParams] = useSearchParams();
  // 目录点击只改查询串：规范地址与工程上下文由路由与选择器保持。
  const navigate = (path: string) => {
    const query = path.includes("?") ? path.slice(path.indexOf("?") + 1) : "";
    setSearchParams(new URLSearchParams(query));
  };
  const currentPath = basePath ?? `/knowledge/${definitionType}`;
  // 选择校验放在查询回调内：非法选择按失败态收口，不在渲染期抛错。
  const selectionKey = JSON.stringify([
    searchParams.getAll("release"),
    searchParams.getAll("releaseVersion"),
    searchParams.getAll("knowledgeRevision"),
    searchParams.getAll("knowledgeRevisionVersion"),
    searchParams.getAll("definitionType"),
    searchParams.getAll("entry"),
  ]);
  const [status, setStatus] = useState<GovernanceLifecycleStatus | undefined>(undefined);
  const [cursor, setCursor] = useState<string | undefined>(undefined);

  // 工程、筛选或精确选择变化即清空旧页：旧游标不串到新的筛选。
  useEffect(() => {
    setCursor(undefined);
  }, [selector.projectId, status, selectionKey]);

  const { state, retry } = usePageQuery<GovernanceCatalogSectionFacts>(
    async (projectId, signal) => {
      const selection = readExactSelection(searchParams, allowedDefinitionTypes);
      if (selection.kind === "release") {
        const release = await readKnowledgeRelease(projectId, selection.releaseRef, signal);
        if (release.body.definitionType !== definitionType) throw clientError("NOT_FOUND");
        return {
          exact: { body: release.body, ref: release.releaseRef },
          current: null,
          page: null,
        };
      }
      if (selection.kind === "revision") {
        const revision = await readKnowledgeRevision(projectId, selection.revisionRef, signal);
        if (revision.body.definitionType !== definitionType) throw clientError("NOT_FOUND");
        return {
          exact: { body: revision.body, ref: revision.revisionRef },
          current: null,
          page: null,
        };
      }
      const page: GovernanceListPageView = await listKnowledgeDefinitions(
        projectId,
        {
          definitionType,
          ...(status === undefined ? {} : { lifecycleStatus: status }),
          ...(cursor === undefined ? {} : { cursor }),
        },
        signal,
      );
      // 目录分支同时给出当前版本正文：目录条目与正文各按自己的精确引用读取。
      const first = page.items[0];
      if (first === undefined) return { exact: null, current: null, page };
      if (first.currentReleaseRef !== undefined) {
        const release = await readKnowledgeRelease(projectId, first.currentReleaseRef, signal);
        return { exact: null, current: { body: release.body, ref: release.releaseRef }, page };
      }
      if (first.currentRevisionRef !== undefined) {
        const revision = await readKnowledgeRevision(projectId, first.currentRevisionRef, signal);
        return { exact: null, current: { body: revision.body, ref: revision.revisionRef }, page };
      }
      return { exact: null, current: null, page };
    },
    [selector.projectId, definitionType, status, cursor, selectionKey],
  );

  return (
    <PageStateView state={state} title={title} emptyMessage={emptyMessage} onRetry={retry}>
      {({ exact, current, page }) => (
        <>
          <LifecycleFilters value={status} onChange={setStatus} className="kme-filter-row" />
          {exact !== null ? (
            <Card title={title}>{renderBody(exact.body, exact.ref)}</Card>
          ) : page === null ? null : (
            <Card title={title}>
              {page.items.length === 0 ? (
                <div className="kme-empty">{emptyMessage}</div>
              ) : (
                <DataTable
                  columns={[
                    { key: "definition", title: "定义标识" },
                    { key: "status", title: "治理状态" },
                    { key: "version", title: "当前版本" },
                    { key: "updatedAt", title: "更新时间" },
                  ]}
                  rows={page.items.map((item) => ({
                    key: item.definitionRef.reference.entityId,
                    definition: item.definitionRef.reference.entityId,
                    status: <LifecycleTag status={item.lifecycleStatus} />,
                    version: item.currentReleaseRef?.reference.entityId ?? "—",
                    updatedAt: item.updatedAt,
                  }))}
                  onRowClick={(row) => {
                    // 目录点击写入服务端返回的完整精确引用：不手输 ID，也不以缺版本推断最新。
                    const item = page.items.find(
                      (entry) =>
                        entry.definitionRef.reference.entityId ===
                        (row.definition as string | undefined),
                    );
                    if (item === undefined) return;
                    navigate(governanceSelectionPath(currentPath, item, searchParams));
                  }}
                />
              )}
              <div className="kme-pager">
                <span className="kme-count">共 {page.totalCount} 条</span>
                {page.nextCursor !== undefined && (
                  <button
                    type="button"
                    className="kme-more"
                    onClick={() => setCursor(page.nextCursor)}
                  >
                    继续下一页
                  </button>
                )}
              </div>
            </Card>
          )}
          {exact === null && current !== null && (
            <Card title={`${title}·当前版本`}>{renderBody(current.body, current.ref)}</Card>
          )}
        </>
      )}
    </PageStateView>
  );
}

interface GovernanceCatalogSectionFacts {
  readonly exact: { readonly body: GovernanceBodyView; readonly ref: KindRef } | null;
  /** 目录分支的当前版本正文：与精确选择各读各的引用。 */
  readonly current: { readonly body: GovernanceBodyView; readonly ref: KindRef } | null;
  readonly page: GovernanceListPageView | null;
}
