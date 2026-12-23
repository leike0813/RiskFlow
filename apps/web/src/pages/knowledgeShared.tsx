import { DEFINITION_TYPE_LABELS_V1 } from "@riskflow/contracts";
import { useAssistantSelection } from "../agent/AssistantDialog";
import { formatLocalDateTimeV1 } from "../components/HistoryBatchList";
import { useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { Input } from "antd";
import {
  KNOWLEDGE_MODELING_ASSEMBLE_APPLICABLE_RULE_SET_REQUIRED_ACTIONS as basisActions,
  KNOWLEDGE_MODELING_PUBLISH_APPROVED_RELEASE_REQUIRED_ACTIONS as publishActions,
  KNOWLEDGE_MODELING_SUBMIT_REVISION_REQUIRED_ACTIONS as submitActions,
  type KnowledgeReleaseRefV1,
  type KnowledgeRevisionRefV1,
} from "@riskflow/contracts/ports";

import { StatusTag, type StatusTone } from "../components/StatusTag";
import { Card } from "../components/Card";
import { DataTable } from "../components/DataTable";
import { PageStateView } from "../components/PageStateView";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { ConfirmButton, useProjectConfirmationScope } from "../components/ConfirmButton";
import { clientError, type PreparedCommandV1 } from "../api/client";
import { C09_CLIENT_V1 } from "../api/http";
import { useEngineering, usePageQuery } from "../api/engineering";
import type {
  GovernanceBodyView,
  GovernanceLifecycleStatus,
  GovernanceListItemView,
  GovernanceListPageView,
  KindRef,
  MechanismView,
} from "../api/operations";
import {
  isKnowledgeDraftType,
  listKnowledgeDefinitions,
  readKnowledgeDraft,
  prepareKnowledgeDraft,
  prepareKnowledgePublication,
  prepareRetrievalBasis,
  readKnowledgeRelease,
  readKnowledgeRevision,
  sendKnowledgeChange,
  sendRetrievalBasis,
} from "../api/operations";
import { GOVERNANCE_MECHANISM_ENTRIES_V1, governancePathTitlesV1 } from "./governanceGroups";
import "./governance.css";

/** 治理域的规范地址与标题：路由、页面与内部链接共用同一份来源。 */
export const KNOWLEDGE_ROUTE_TITLES_V1 = governancePathTitlesV1(GOVERNANCE_MECHANISM_ENTRIES_V1);

export type KnowledgeRoutePathV1 = keyof typeof KNOWLEDGE_ROUTE_TITLES_V1;

export { DEFINITION_TYPE_LABELS_V1 };

export const definitionTypeLabel = (definitionType: string): string =>
  (DEFINITION_TYPE_LABELS_V1 as Readonly<Record<string, string>>)[definitionType] ?? "知识对象";

/** 治理二级入口：九个知识位置，审计与报告不属知识页签。 */
export const knowledgeTabs = GOVERNANCE_MECHANISM_ENTRIES_V1.slice(1).map((entry) => ({
  to: entry.path,
  label: entry.label,
}));

export { INDICATOR_CONFIGURATION_TYPES_V1 } from "../api/operations";
export const INDICATOR_CONFIGURATION_LABELS_V1 = DEFINITION_TYPE_LABELS_V1;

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

export const METRIC_LABEL: Record<string, string> = {
  value: "原始读数",
  "short-term-slope": "短期斜率",
  acceleration: "加速度",
  "dominant-frequency": "主频",
  "anomaly-score": "异常评分",
};

/** 治理状态标签（知识页共用）。 */
export function LifecycleTag({ status }: { status: string }) {
  const lifecycle = status as GovernanceLifecycleStatus;
  return (
    <StatusTag tone={LIFECYCLE_TONE[lifecycle] ?? "neutral"}>
      {LIFECYCLE_LABEL[lifecycle] ?? status}
    </StatusTag>
  );
}

/** 紧凑统计条：用同一行事实说明当前知识对象的规模。 */
export function GovernanceStats({
  items,
}: {
  readonly items: readonly { readonly label: string; readonly value: ReactNode }[];
}) {
  return (
    <dl className="gov-stats">
      {items.map((item) => (
        <div className="gov-stat" key={item.label}>
          <dt>{item.label}</dt>
          <dd>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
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
 * 目录点击写入服务端返回的完整精确引用：发布与修订两套互斥，不手输 ID，
 * 也不以缺版本推断最新。
 */
export const governanceSelectionPath = (
  base: string,
  item: Pick<GovernanceListItemView, "definitionType" | "currentReleaseRef" | "currentRevisionRef">,
  search: URLSearchParams,
): string => {
  const next = new URLSearchParams(search);
  next.delete("release");
  next.delete("releaseVersion");
  next.delete("knowledgeRevision");
  next.delete("knowledgeRevisionVersion");
  next.delete("entry");
  next.set("definitionType", item.definitionType);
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
  readonly ref: KnowledgeRevisionRefV1 | KnowledgeReleaseRefV1;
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

export const assertGovernanceEntry = (
  body: GovernanceBodyView,
  entry: string | undefined,
): void => {
  if (entry === undefined) return;
  let found = false;
  switch (body.definitionType) {
    case "process-model":
      found = body.nodes.some((item) => item.nodeId === entry);
      break;
    case "risk-mechanism":
      found = body.mechanisms.some((item) => item.mechanismId === entry);
      break;
    case "structured-scoring-rule":
      found = body.members.some((item) => item.rule.ruleId === entry);
      break;
    case "applicable-rule-set":
      found =
        body.includedMembers.some((item) => item.ruleId === entry) ||
        body.decisions.some((item) => item.ruleId === entry);
      break;
    case "measure-library":
      found = body.measures.some((item) => item.measureId === entry);
      break;
    case "standard-library":
    case "case-library":
      found = body.entries.some((item) => item.entryId === entry);
      break;
    case "indicator-system":
      found = body.indicators.some((item) => item.indicatorId === entry);
      break;
    case "indicator-field-mapping":
      found = body.mappings.some((item) => item.mappingId === entry);
      break;
    case "risk-acceptance-threshold":
    case "monitoring-warning-threshold":
      found = body.thresholds.some((item) => item.thresholdId === entry);
      break;
    case "joint-trigger-policy":
      found = body.rules.some((item) => item.ruleId === entry);
      break;
    case "weight-set":
    case "scoring-strategy":
    case "risk-matrix":
      break;
  }
  if (!found) throw clientError("NOT_FOUND");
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
export function GovernanceCatalogSection(props: GovernanceCatalogSectionPropsV1) {
  const { selector } = useEngineering();
  const [searchParams] = useSearchParams();
  return (
    <GovernanceCatalogContent
      key={JSON.stringify([selector, props.definitionType, searchParams.toString()])}
      {...props}
    />
  );
}

export function useKnowledgeAction(
  required?: typeof basisActions | typeof publishActions | typeof submitActions,
) {
  const { state, selector } = useEngineering();
  const scope = useProjectConfirmationScope();
  const access = usePageQuery(C09_CLIENT_V1.readProjectAccessPresentation, []);
  if (
    scope?.kind !== "project" ||
    scope.projectId !== selector.projectId ||
    state.kind !== "ready" ||
    access.state.kind !== "ready"
  )
    return null;
  const { actions } = access.state.value;
  if (required && !required.every((action) => actions.includes(action))) return null;
  return {
    scope,
    project: state.value.projectName || "当前工程",
    actions,
    revision: state.value.currentProjectRevisionRef?.reference,
  };
}

function RetrievalBasisAction({
  release,
  mechanisms,
}: {
  release: KnowledgeReleaseRefV1;
  mechanisms: readonly MechanismView[];
}) {
  const context = useKnowledgeAction(basisActions);
  const [prepared, setPrepared] = useState(false);
  if (!context) return null;
  const { scope, project } = context;
  const label = "准备检索依据";
  return (
    <div className="gov-release">
      <ConfirmButton<PreparedCommandV1>
        label={label}
        scope={scope}
        requiredPermission={{ kind: "business", actions: basisActions }}
        availability={{ kind: "allowed" }}
        intentRevision={JSON.stringify(release)}
        createPlan={() => {
          const request = prepareRetrievalBasis(scope.projectId, release, mechanisms);
          const { commandId, idempotencyKey } = request.envelope;
          return {
            confirmationId: `confirm-${commandId}`,
            operationId: request.branch,
            scope,
            targets: [release],
            inputVersions: [release.reference],
            expectedFacts: ["风险源清单、规范标准库与类比工程案例库已生效"],
            summary: {
              action: label,
              target: `风险源清单 · 第 ${release.reference.versionId} 版`,
              project,
              impact: "组合本工程生效的风险源清单、规范和案例。内容未变化时复用已有版本。",
            },
            externalEffects: ["登记检索依据，索引状态另行核对"],
            impact: "standard",
            commandId,
            idempotencyKey,
            request,
          };
        }}
        submit={async ({ request }) => ({
          kind: "reference",
          resultRef: await sendRetrievalBasis(request),
        })}
        onSucceeded={() => setPrepared(true)}
      />
      {prepared && <span role="status">已取得检索依据，索引状态请另行核对。</span>}
    </div>
  );
}

function DraftAction({
  revision,
  definitionType,
  onSaved,
}: {
  revision?: KnowledgeRevisionRefV1;
  definitionType: string;
  onSaved: (ref: KnowledgeReleaseRefV1 | KnowledgeRevisionRefV1) => void;
}) {
  const required = revision ? publishActions : submitActions;
  const context = useKnowledgeAction(required);
  const [reason, setReason] = useState("");
  const [draft, setDraft] = useState<Awaited<ReturnType<typeof readKnowledgeDraft>>>();
  const [fileError, setFileError] = useState("");
  useAssistantSelection(
    context?.scope.projectId,
    !revision && draft
      ? { kind: "saveKnowledgeDraft", draft: { candidatePackage: draft.candidatePackage } }
      : undefined,
    ({ resultRef }) => {
      if (resultRef) {
        setDraft(undefined);
        onSaved({ kind: "knowledge-revision", reference: resultRef });
      }
    },
  );
  if (!context) return null;
  const { scope, project } = context;

  const name = definitionTypeLabel(definitionType);
  const label = revision ? `发布${name}` : `登记${name}草稿`;
  return (
    <div className="gov-release">
      {revision ? (
        <>
          <label htmlFor="publication-reason">发布理由</label>
          <Input.TextArea
            id="publication-reason"
            required
            maxLength={4000}
            autoSize={{ minRows: 1, maxRows: 4 }}
            style={{ flex: "1 1 18rem" }}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </>
      ) : (
        <>
          <label htmlFor="draft-package">导入首版{name}（JSON）</label>
          <input
            id="draft-package"
            type="file"
            accept=".json,application/json"
            onChange={async (event) => {
              const input = event.currentTarget;
              const file = input.files?.[0];
              setDraft(undefined);
              setFileError("");
              if (!file) return;
              try {
                const next = await readKnowledgeDraft(scope.projectId, definitionType, file);
                if (input.files?.[0] === file) setDraft(next);
              } catch {
                if (input.files?.[0] === file)
                  setFileError(`请选择本工程的${name}候选包，文件应为 1 MB 以内的 JSON。`);
              }
            }}
          />
          {fileError && <span role="alert">{fileError}</span>}
          {draft && <span role="status">{draft.count} 项</span>}
        </>
      )}
      <ConfirmButton<PreparedCommandV1>
        label={label}
        scope={scope}
        requiredPermission={{ kind: "business", actions: required }}
        availability={
          (revision ? reason.trim() : draft)
            ? { kind: "allowed" }
            : { kind: "unavailable", reason: "context-incomplete" }
        }
        intentRevision={JSON.stringify([revision, reason, draft?.fileName])}
        createPlan={() => {
          const action = revision
            ? {
                request: prepareKnowledgePublication(scope.projectId, revision, reason),
                target: revision,
                title: `${name} · 草稿版本 ${revision.reference.versionId}`,
              }
            : draft && {
                request: prepareKnowledgeDraft(scope.projectId, draft),
                target: draft.target,
                title: `${draft.fileName} · ${draft.count} 项`,
              };
          if (!action) throw clientError("CONTRACT_INVALID");
          const { request, target } = action;
          const { commandId, idempotencyKey } = request.envelope;
          return {
            confirmationId: `confirm-${commandId}`,
            operationId: request.branch,
            scope,
            targets: [target],
            inputVersions: [target.reference],
            expectedFacts: [revision ? "所选草稿尚未发布" : "核对工程、来源及证据"],
            summary: {
              action: label,
              target: action.title,
              project,
              impact: revision
                ? `确认后在本工程生效。发布理由为“${reason.trim()}”。`
                : "校验通过后登记为草稿，核对正文后另行发布。",
            },
            externalEffects: [revision ? `生成${name}正式版本并记录发布理由` : label],
            impact: "standard",
            commandId,
            idempotencyKey,
            request,
          };
        }}
        submit={async ({ request }) => ({
          kind: "reference",
          resultRef: await sendKnowledgeChange(request),
        })}
        onSucceeded={(result) => {
          if (
            result.kind === "reference" &&
            (result.resultRef.kind === "knowledge-release" ||
              result.resultRef.kind === "knowledge-revision")
          )
            onSaved(result.resultRef);
        }}
      />
    </div>
  );
}

function definitionSummary(body: GovernanceBodyView) {
  const names = (entries: (string | undefined)[]) => entries.filter(Boolean).slice(0, 3).join("、");
  switch (body.definitionType) {
    case "process-model":
      return names(body.nodes.map((n) => n.processKind));
    case "risk-mechanism":
      return names(body.mechanisms.map((m) => m.mechanismType));
    case "structured-scoring-rule":
      return names(
        body.members.map(({ indicatorName, rule }) => {
          const threshold = rule.scoringThresholds[0];
          return [indicatorName, threshold && `阈值 ${threshold.value} · 评分 ${threshold.score}`]
            .filter(Boolean)
            .join(" · ");
        }),
      );
    case "indicator-system":
      return names(body.indicators.map((i) => i.name));
    case "measure-library":
      return names(body.measures.map((m) => m.steps[0]?.instruction));
    case "standard-library":
      return names(body.entries.map((e) => e.standardIdentity + " " + e.standardVersion));
    case "case-library":
      return names(body.entries.flatMap((e) => e.events));
    case "applicable-rule-set":
      return body.includedMembers.length + " 条适用规则";
    case "risk-matrix":
      return body.matrix.riskLevels.length + " 个风险等级";
    default:
      return "";
  }
}

function GovernanceCatalogContent({
  definitionType,
  title,
  emptyMessage,
  allowedDefinitionTypes = [definitionType],
  renderBody,
  basePath,
}: GovernanceCatalogSectionPropsV1) {
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedType = searchParams.get("definitionType") ?? allowedDefinitionTypes[0];
  const lifecycleValues = searchParams.getAll("lifecycleStatus");
  const status =
    selectedType === definitionType
      ? (lifecycleValues[0] as GovernanceLifecycleStatus | undefined)
      : undefined;
  const [cursor, setCursor] = useState<string | undefined>(undefined);
  const currentPath = basePath ?? `/knowledge/${definitionType}`;
  const selectionParams = (item: Parameters<typeof governanceSelectionPath>[1]) => {
    const path = governanceSelectionPath(currentPath, item, searchParams);
    return new URLSearchParams(path.slice(path.indexOf("?") + 1));
  };
  const supportsDraft = isKnowledgeDraftType(definitionType);
  const onSaved = (ref: KnowledgeRevisionRefV1 | KnowledgeReleaseRefV1) => {
    const next = selectionParams(
      ref.kind === "knowledge-release"
        ? { definitionType, currentReleaseRef: ref }
        : { definitionType, currentRevisionRef: ref },
    );
    next.delete("lifecycleStatus");
    setSearchParams(next, { replace: true });
  };
  const selectionKey = searchParams.toString();
  const selectionForSection = () => {
    if (
      lifecycleValues.length > 1 ||
      (lifecycleValues.length === 1 && !Object.hasOwn(LIFECYCLE_LABEL, lifecycleValues[0]!))
    ) {
      throw clientError("NOT_FOUND");
    }
    const selection = readExactSelection(searchParams, allowedDefinitionTypes);
    const entry = readEntryParam(searchParams);
    return {
      selection: selectedType === definitionType ? selection : { kind: "none" as const },
      entry: selectedType === definitionType ? entry : undefined,
    };
  };
  const catalog = usePageQuery<GovernanceListPageView | null>(
    async (projectId, signal) => {
      if (selectionForSection().selection.kind !== "none") return null;
      return listKnowledgeDefinitions(
        projectId,
        {
          definitionType,
          ...(status === undefined ? {} : { lifecycleStatus: status }),
          ...(cursor === undefined ? {} : { cursor }),
        },
        signal,
      );
    },
    [definitionType, status, cursor, selectionKey],
  );
  const [preview, setPreview] = useState<string>();
  const entries = catalog.state.kind === "ready" ? catalog.state.value?.items : undefined;
  const first =
    entries?.find((item) => item.definitionRef.reference.entityId === preview) ?? entries?.[0];
  const currentSelection: GovernanceExactSelectionV1 =
    first?.currentReleaseRef !== undefined
      ? { kind: "release", releaseRef: first.currentReleaseRef }
      : first?.currentRevisionRef !== undefined
        ? { kind: "revision", revisionRef: first.currentRevisionRef }
        : { kind: "none" };
  const detail = usePageQuery<GovernanceExactBodyV1 | null>(
    async (projectId, signal) => {
      const { selection, entry } = selectionForSection();
      const result = await readExactGovernanceBody(
        projectId,
        selection.kind === "none" ? currentSelection : selection,
        definitionType,
        signal,
      );
      if (result !== null) assertGovernanceEntry(result.body, entry);
      return result;
    },
    [definitionType, selectionKey, status, cursor, exactSelectionKey(currentSelection)],
  );

  return (
    <>
      <LifecycleFilters
        value={status}
        onChange={(nextStatus) => {
          const next = new URLSearchParams(searchParams);
          next.set("definitionType", definitionType);
          if (nextStatus === undefined) next.delete("lifecycleStatus");
          else next.set("lifecycleStatus", nextStatus);
          for (const key of [
            "release",
            "releaseVersion",
            "knowledgeRevision",
            "knowledgeRevisionVersion",
            "entry",
          ])
            next.delete(key);
          setSearchParams(next);
        }}
        className="kme-filter-row"
      />
      <PageStateView
        state={catalog.state}
        title={title}
        emptyMessage={emptyMessage}
        onRetry={catalog.retry}
      >
        {(page) =>
          page === null ? null : (
            <Card title={title}>
              {page.items.length === 0 ? (
                <>
                  <div className="kme-empty">{emptyMessage}</div>
                  {supportsDraft &&
                    page.totalCount === 0 &&
                    !status &&
                    !cursor &&
                    searchParams.get("allScopes") !== "1" && (
                      <DraftAction definitionType={definitionType} onSaved={onSaved} />
                    )}
                </>
              ) : (
                <DataTable
                  columns={[
                    { key: "name", title: "对象与适用内容" },
                    { key: "status", title: "治理状态" },
                    { key: "version", title: "当前版本" },
                    { key: "updatedAt", title: "更新时间" },
                  ]}
                  rows={page.items.map((item) => {
                    const ref = item.currentReleaseRef ?? item.currentRevisionRef;
                    return {
                      key: item.definitionRef.reference.entityId,
                      definition: item.definitionRef.reference.entityId,
                      name: (
                        <>
                          {item.summary && <div>{item.summary}</div>}
                          {first === item && detail.state.kind === "ready" && detail.state.value ? (
                            definitionSummary(detail.state.value.body) ||
                            definitionTypeLabel(item.definitionType)
                          ) : (
                            <button
                              type="button"
                              className="kme-chip"
                              onClick={() => setPreview(item.definitionRef.reference.entityId)}
                            >
                              查看{definitionTypeLabel(item.definitionType)}摘要
                            </button>
                          )}
                        </>
                      ),
                      status: <LifecycleTag status={item.lifecycleStatus} />,
                      version: ref === undefined ? "—" : ref.reference.versionId,
                      updatedAt: formatLocalDateTimeV1(item.updatedAt),
                    };
                  })}
                  onRowClick={(row) => {
                    const item = page.items.find(
                      (candidate) => candidate.definitionRef.reference.entityId === row.definition,
                    );
                    if (item === undefined) return;
                    setSearchParams(selectionParams(item));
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
          )
        }
      </PageStateView>
      <PageStateView
        state={detail.state}
        title={`${title}正文`}
        emptyMessage={emptyMessage}
        onRetry={detail.retry}
      >
        {(value) =>
          value === null ? null : (
            <Card title={`${title}·所选版本`}>
              <div className="gov-version-bar">
                <span>
                  {value.ref.kind === "knowledge-release" ? "已发布版本" : "审核版本"} ·{" "}
                  {value.ref.reference.versionId}
                </span>
                {value.ref.kind === "knowledge-release" ? (
                  <LifecycleTag
                    status={value.deactivatedAt === undefined ? "published" : "deactivated"}
                  />
                ) : (
                  <LifecycleTag status={value.revisionStatus ?? "—"} />
                )}
                {value.effectiveFrom !== undefined && <span>生效 {value.effectiveFrom}</span>}
                {value.deactivatedAt !== undefined && <span>停用 {value.deactivatedAt}</span>}
              </div>
              {value.ref.kind === "knowledge-release" &&
                value.body.definitionType === "risk-mechanism" &&
                !value.deactivatedAt &&
                !searchParams.has("entry") &&
                searchParams.get("allScopes") !== "1" && (
                  <RetrievalBasisAction
                    key={JSON.stringify(value.ref)}
                    release={value.ref}
                    mechanisms={value.body.mechanisms}
                  />
                )}
              {value.ref.kind === "knowledge-revision" &&
                value.revisionStatus === "draft" &&
                supportsDraft &&
                !searchParams.has("entry") &&
                searchParams.get("allScopes") !== "1" && (
                  <DraftAction
                    revision={value.ref}
                    definitionType={definitionType}
                    onSaved={onSaved}
                  />
                )}
              <TechnicalDetails
                title={`${title}详细内容`}
                open={
                  searchParams.has("entry") || (supportsDraft && value.revisionStatus === "draft")
                }
              >
                {renderBody(value.body, value.ref)}
              </TechnicalDetails>
              <TechnicalDetails
                items={[
                  {
                    label: title,
                    value: `${value.ref.reference.entityId}@${value.ref.reference.versionId}`,
                  },
                ]}
              />
            </Card>
          )
        }
      </PageStateView>
    </>
  );
}
