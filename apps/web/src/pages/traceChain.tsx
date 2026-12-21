import { objectPath, pages } from "../app/pageAddressTable.js";
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ResponseRecordLink } from "./responseShared";
import type { KnowledgeReleaseRefV1 } from "@riskflow/contracts/ports";

import { EvidenceLink } from "../components/EvidenceLink";
import { PageStateView } from "../components/PageStateView";
import { StatusTag } from "../components/StatusTag";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { usePageQuery, useProjectPath, type PageState } from "../api/engineering";
import {
  readAssessmentRecord,
  readTraceChainLinks,
  type AssessmentRecordView,
  type KindRef,
  type RiskRecordDetailView,
  type TraceLinkItemView,
  type VersionRef,
} from "../api/operations";
import "./RiskTraceSection.css";

/**
 * 全链路追溯链的单一构造点（S07 D-06）。
 *
 * 链边来自该记录精确引用登记的 `trace-chain` 投影结果，上游事实来自宿主已读到的
 * 记录正文；页签内追溯与同屏检查器共用这里的环节节点，页面上不出现第二套链事实。
 */

/** 追溯链的环节节点：固定顺序、环节种类、缺席说明与环节内容。 */
export interface TraceChainNodeV1 {
  readonly order: number;
  readonly kind: string;
  readonly absent?: string;
  readonly content?: ReactNode;
}

/** 链边解析出的下游引用：按既有关系与种类规则取另一端的指定种类引用。 */
export interface TraceChainRefsV1 {
  readonly assessment: KindRef | undefined;
  readonly warning: KindRef | undefined;
  readonly recommendation: KindRef | undefined;
  readonly deviation: KindRef | undefined;
  readonly calibration: KindRef | undefined;
}

/** 链读取的输入：宿主已读到的记录正文、证据来源与宿主重试入口。 */
export interface RiskTraceChainInputV1 {
  readonly detail: RiskRecordDetailView;
  readonly warning?: {
    readonly assessmentRecordRef: KindRef;
    readonly warningRecordRef: KindRef;
    readonly responseRecommendationRef?: KindRef;
  };
  /** 资料段标识 → 来源版本引用；缺省时按记录正文自带的证据引用派生。 */
  readonly evidenceSources?: ReadonlyMap<string, VersionRef> | undefined;
  /** 机理上下文不可用时重试宿主记录读取；与链读取重试相互独立。 */
  readonly onRecordRetry?: (() => void) | undefined;
}

/** 链读取的结果：七态、环节节点与解析出的下游引用。 */
export interface RiskTraceChainV1 {
  readonly state: PageState<readonly TraceLinkItemView[]>;
  readonly chain: readonly TraceChainNodeV1[];
  readonly refs: TraceChainRefsV1;
  readonly retry: () => void;
}

/** 机理条目深链固定到记录冻结的发布与条目，不以无参数机理库地址冒充精确穿透。 */
const mechanismEntryPath = (releaseRef: KnowledgeReleaseRefV1, entryId: string): string =>
  `/knowledge/mechanisms?release=${encodeURIComponent(releaseRef.reference.entityId)}&releaseVersion=${encodeURIComponent(releaseRef.reference.versionId)}&entry=${encodeURIComponent(entryId)}`;

const warningDetailPath = (ref: KindRef): string =>
  `${pages.S5.path}${objectPath(pages.S5.children[0].suffix, ref.reference.entityId)}?version=${encodeURIComponent(ref.reference.versionId)}`;

const deviationDetailPath = (ref: KindRef): string =>
  `${pages.S5.path}${pages.S5.children[1].suffix}?recordKind=${encodeURIComponent(ref.kind)}&recordId=${encodeURIComponent(ref.reference.entityId)}&recordVersion=${encodeURIComponent(ref.reference.versionId)}`;

const calibrationDetailPath = (ref: KindRef): string =>
  `${pages.S5.path}?recordKind=${encodeURIComponent(ref.kind)}&recordId=${encodeURIComponent(ref.reference.entityId)}&recordVersion=${encodeURIComponent(ref.reference.versionId)}`;

/** 下游链对象：按链关系取另一端的指定种类引用；投影未返回时保持缺席。 */
const downstreamRef = (
  links: readonly TraceLinkItemView[],
  relation: string,
  kind: string,
): KindRef | undefined => {
  for (const link of links) {
    if (link.relation !== relation) continue;
    if (link.toRef.kind === kind) return link.toRef;
    if (link.fromRef.kind === kind) return link.fromRef;
  }
  return undefined;
};

/** 资料段标识 → 来源版本引用：宿主给定优先，缺省按记录正文自带的证据引用派生。 */
const evidenceSourcesOf = (input: RiskTraceChainInputV1): ReadonlyMap<string, VersionRef> =>
  input.evidenceSources ??
  new Map(
    input.detail.evidenceReferences.map((ref) => [ref.sourceSegmentId, ref.sourceVersionRef]),
  );

/** 下游环节节点：已登记给出精确入口与版本，未登记按既有结果说明缺席。 */
const refNode = (
  kind: string,
  ref: KindRef | undefined,
  detailPath?: string,
  linkLabel = "查看该记录详情",
): Pick<TraceChainNodeV1, "absent" | "content"> =>
  ref === undefined
    ? { absent: "暂无该环节事实" }
    : {
        content: (
          <>
            <div className="et-head">
              <span className="et-kind">{kind}</span>
              <span className="et-version mono">{ref.reference.versionId}</span>
            </div>
            {ref.kind === "response-recommendation" ? (
              <span data-trace-link-kind={ref.kind}>
                <ResponseRecordLink recordRef={ref}>{linkLabel}</ResponseRecordLink>
              </span>
            ) : detailPath === undefined ? (
              <span className="et-name">该环节已登记</span>
            ) : (
              <Link className="et-name et-jump" to={detailPath} data-trace-link-kind={ref.kind}>
                {linkLabel}
              </Link>
            )}
          </>
        ),
      };

/** 链边 → 下游引用：按既有关系与种类规则取另一端的指定种类引用。 */
const sameRef = (a: KindRef, b: KindRef) =>
  a.kind === b.kind &&
  a.reference.entityId === b.reference.entityId &&
  a.reference.versionId === b.reference.versionId;

export const traceChainRefs = (
  links: readonly TraceLinkItemView[],
  target?: RiskTraceChainInputV1["warning"],
): TraceChainRefsV1 => ({
  assessment: downstreamRef(links, "risk-assessment", "risk-assessment-record"),
  warning: target
    ? links.find(
        (link) =>
          link.relation === "assessment-warning" &&
          sameRef(link.fromRef, target.assessmentRecordRef) &&
          sameRef(link.toRef, target.warningRecordRef),
      )?.toRef
    : downstreamRef(links, "assessment-warning", "warning-record"),
  recommendation: target
    ? target.responseRecommendationRef
    : downstreamRef(links, "warning-recommendation", "response-recommendation"),
  deviation: downstreamRef(links, "feedback-deviation", "deviation-record"),
  calibration: downstreamRef(links, "deviation-calibration", "calibration-suggestion"),
});

/**
 * 八个环节的拼装：顺序、链边判定规则与缺席语义都在这里定死。
 *
 * 上游四个环节取自入参记录正文，下游四个环节取自该主体登记的链边；未登记的环节按
 * 既有结果说明缺席，不由客户端按名称或当前版本补造。
 */
export const buildTraceChainNodes = (
  detail: RiskRecordDetailView,
  evidenceSources: ReadonlyMap<string, VersionRef>,
  refs: TraceChainRefsV1,
  projectPath: (path: string) => string,
  onRecordRetry: (() => void) | undefined,
): readonly TraceChainNodeV1[] => {
  const recordRef = detail.riskRecordRef;
  const recordEntityId = recordRef.reference.entityId;
  const mechanismContext = detail.riskMechanismContext;

  return [
    {
      order: 1,
      kind: "资料段标识",
      content: (
        <>
          <div className="et-head">
            <span className="et-kind">资料段标识</span>
          </div>
          <div className="et-name">
            {detail.sourceSegmentIds.map((segmentId) => {
              const sourceVersionRef = evidenceSources.get(segmentId);
              return (
                <span key={segmentId} className="et-evidence">
                  {sourceVersionRef === undefined ? (
                    <span className="mono">
                      资料来源暂不可读
                      <TechnicalDetails items={[{ label: "资料段", value: segmentId }]} />
                    </span>
                  ) : (
                    <EvidenceLink
                      segmentId={segmentId}
                      sourceVersionRef={sourceVersionRef}
                      referencedBy={recordEntityId}
                    />
                  )}
                </span>
              );
            })}
          </div>
        </>
      ),
    },
    {
      order: 2,
      kind: "工序节点",
      content: (
        <>
          <div className="et-head">
            <span className="et-kind">工序节点</span>
            <span className="et-name">{detail.processNodeName ?? "工序名称未登记"}</span>
          </div>
          <Link
            className="et-name et-jump"
            to={projectPath(
              `${pages.F2.path}/process-model?node=${encodeURIComponent(detail.record.processNodeId)}`,
            )}
          >
            查看工序模型
          </Link>
        </>
      ),
    },
    {
      order: 3,
      kind: "风险机理条目",
      content: (
        <>
          <div className="et-head">
            <span className="et-kind">风险机理条目</span>
            {mechanismContext.kind === "ready" ? (
              detail.riskMechanismEntryIds.map((entryId, index) => (
                <Link
                  key={entryId}
                  className="et-name et-jump"
                  to={projectPath(mechanismEntryPath(mechanismContext.releaseRef, entryId))}
                >
                  {`查看风险机理条目 ${index + 1}`}
                </Link>
              ))
            ) : (
              <span className="et-name">
                {`风险机理条目暂不可用（${mechanismContext.error.code}）`}
              </span>
            )}
          </div>
          {mechanismContext.kind === "unavailable" &&
            mechanismContext.error.retryable &&
            onRecordRetry !== undefined && (
              <button type="button" className="psv-retry" onClick={onRecordRetry}>
                重试
              </button>
            )}
        </>
      ),
    },
    {
      order: 4,
      kind: "标准化风险记录",
      content: (
        <>
          <div className="et-head">
            <span className="et-kind">标准化风险记录</span>
            <span className="et-name">{detail.record.riskEvent}</span>
          </div>
          <Link
            className="et-name et-jump"
            to={projectPath(
              `/identification/records/${encodeURIComponent(recordEntityId)}?version=${encodeURIComponent(recordRef.reference.versionId)}`,
            )}
          >
            查看风险记录正文
          </Link>
        </>
      ),
    },
    {
      order: 5,
      kind: "风险评估记录",
      ...refNode(
        "风险评估记录",
        refs.assessment,
        refs.assessment === undefined
          ? undefined
          : projectPath(
              `/assessment/records/${encodeURIComponent(
                refs.assessment.reference.entityId,
              )}?version=${encodeURIComponent(refs.assessment.reference.versionId)}`,
            ),
        "查看该评估记录详情",
      ),
    },
    {
      order: 6,
      kind: "预警信息",
      ...refNode(
        "预警信息",
        refs.warning,
        refs.warning === undefined ? undefined : projectPath(warningDetailPath(refs.warning)),
        "查看该预警详情",
      ),
    },
    {
      order: 7,
      kind: "处置建议",
      ...refNode("处置建议", refs.recommendation, undefined, "查看该处置建议"),
    },
    {
      order: 8,
      kind: "偏差/校准",
      ...(refs.deviation === undefined && refs.calibration === undefined
        ? { absent: "暂无该环节事实" }
        : {
            content: (
              <>
                <div className="et-head">
                  <span className="et-kind">偏差/校准</span>
                </div>
                <div className="et-name et-link-stack">
                  {refs.deviation !== undefined && (
                    <span className="et-evidence">
                      <Link
                        className="et-jump"
                        to={projectPath(deviationDetailPath(refs.deviation))}
                        data-trace-link-kind={refs.deviation.kind}
                      >
                        查看偏差记录详情
                      </Link>
                      <span className="et-version mono">{refs.deviation.reference.versionId}</span>
                    </span>
                  )}
                  {refs.calibration !== undefined && (
                    <span className="et-evidence">
                      <Link
                        className="et-jump"
                        to={projectPath(calibrationDetailPath(refs.calibration))}
                        data-trace-link-kind={refs.calibration.kind}
                      >
                        查看校准建议详情
                      </Link>
                      <span className="et-version mono">
                        {refs.calibration.reference.versionId}
                      </span>
                    </span>
                  )}
                </div>
              </>
            ),
          }),
    },
  ];
};

/**
 * 环节列表：按固定顺序呈现八个环节。
 *
 * 页签内追溯与同屏检查器共用这一份渲染，链的顺序与缺席说明因此始终一致。
 */
export function TraceChainView({ chain }: { readonly chain: readonly TraceChainNodeV1[] }) {
  const ordered = [...chain].sort((left, right) => left.order - right.order);
  return (
    <div className="rf-trace-grid" data-trace-chain="true">
      {ordered.map((node, index) => {
        const missing = node.absent !== undefined;
        const nextMissing = ordered[index + 1]?.absent !== undefined;
        const provedEdge = !missing && index < ordered.length - 1 && !nextMissing;
        return (
          <div key={node.order} className="rf-trace-node-wrap">
            {index < ordered.length - 1 && (
              <div
                className={`rf-trace-connector${provedEdge ? " is-proved" : ""}`}
                aria-hidden="true"
              />
            )}
            <article
              className={`rf-trace-step${missing ? " is-missing et-node--absent" : " is-linked"}`}
              data-trace-node={node.order}
              data-trace-absent={missing ? "true" : undefined}
            >
              <div className="rf-trace-step__top">
                <span className="et-order">{node.order}</span>
                <span className="et-kind">{node.kind}</span>
                <span className={`et-state-chip${missing ? " is-missing" : ""}`}>
                  {missing ? "未成立" : "已证明"}
                </span>
              </div>
              <div className="et-main">
                {missing ? <div className="et-name">{node.absent}</div> : node.content}
              </div>
            </article>
          </div>
        );
      })}
    </div>
  );
}

function AssessmentFrozenBasisBody({ assessmentRef }: { readonly assessmentRef: KindRef }) {
  const projectPath = useProjectPath();
  const { state, retry } = usePageQuery<AssessmentRecordView>(
    (projectId, signal) => readAssessmentRecord(projectId, assessmentRef, signal),
    [assessmentRef.reference.entityId, assessmentRef.reference.versionId],
  );
  const detailPath = projectPath(
    `/assessment/records/${encodeURIComponent(assessmentRef.reference.entityId)}?version=${encodeURIComponent(assessmentRef.reference.versionId)}`,
  );

  return (
    <PageStateView
      state={state}
      title="评估冻结配置"
      emptyMessage="未读取到该评估记录的冻结配置"
      forbiddenHint="当前账号无权读取该评估记录的冻结配置"
      onRetry={retry}
    >
      {(assessment) => (
        <div className="rf-frozen-detail">
          <dl className="rf-frozen-grid">
            <div>
              <dt>输入快照</dt>
              <dd className="mono">
                {assessment.inputSnapshotRef.reference.entityId}@
                {assessment.inputSnapshotRef.reference.versionId}
              </dd>
            </div>
            <div>
              <dt>评分策略</dt>
              <dd className="mono">
                {assessment.configurationRefs.scoringStrategyRef.entityId}@
                {assessment.configurationRefs.scoringStrategyRef.versionId}
              </dd>
            </div>
            <div>
              <dt>风险矩阵</dt>
              <dd className="mono">
                {assessment.matrixPlot.riskMatrixRef.entityId}@
                {assessment.matrixPlot.riskMatrixRef.versionId}
              </dd>
            </div>
            <div>
              <dt>权重配置</dt>
              <dd className="mono">
                {assessment.configurationRefs.weightSetRef.entityId}@
                {assessment.configurationRefs.weightSetRef.versionId}
              </dd>
            </div>
            <div>
              <dt>指标体系</dt>
              <dd className="mono">
                {assessment.configurationRefs.indicatorSystemRef.entityId}@
                {assessment.configurationRefs.indicatorSystemRef.versionId}
              </dd>
            </div>
            <div>
              <dt>矩阵落点</dt>
              <dd>
                第 {assessment.matrixPlot.riskLevelOrdinal} 级（P=
                {assessment.axes.possibility.publicScore} · C=
                {assessment.axes.consequence.publicScore}）
              </dd>
            </div>
          </dl>
          <div className="rf-frozen-footer">
            <Link className="et-jump" to={detailPath}>
              打开评估记录完整依据 →
            </Link>
          </div>
        </div>
      )}
    </PageStateView>
  );
}

/**
 * 第 5 段评估冻结配置按需只读引导盒（D-02）：
 * 默认收起，展开时仅按需调用既有 `readAssessmentRecord` 只读呈现冻结配置元数据，
 * 不伪造重放核对执行按钮或零偏差结果。
 */
export function AssessmentFrozenBasisBox({
  assessmentRef,
}: {
  readonly assessmentRef: KindRef | undefined;
}) {
  const projectPath = useProjectPath();
  const [expanded, setExpanded] = useState(false);

  if (assessmentRef === undefined) return null;

  const detailPath = projectPath(
    `/assessment/records/${encodeURIComponent(assessmentRef.reference.entityId)}?version=${encodeURIComponent(assessmentRef.reference.versionId)}`,
  );

  return (
    <section
      className="rf-frozen-box"
      data-trace-frozen-basis="true"
      aria-label="第 5 段评估冻结配置（只读）"
    >
      <div className="rf-frozen-head">
        <div>
          <h3 className="rf-frozen-title">第 5 段评估冻结配置（只读）</h3>
          <p className="rf-frozen-sub">
            核对本次评估记录登记的输入快照、评分策略、矩阵与权重冻结版本；只读展示历史登记事实。
          </p>
        </div>
        <StatusTag tone="neutral">只读依据</StatusTag>
      </div>
      <div className="rf-frozen-actions">
        <button
          type="button"
          className="rf-frozen-btn"
          aria-expanded={expanded}
          onClick={() => setExpanded((open) => !open)}
        >
          {expanded ? "收起冻结配置" : "展开核对冻结配置"}
        </button>
        <Link className="et-jump" to={detailPath}>
          前往评估详情页
        </Link>
      </div>
      {expanded && <AssessmentFrozenBasisBody assessmentRef={assessmentRef} />}
    </section>
  );
}

/**
 * 追溯链读取：唯一一次 `trace-chain` 投影查询与八环节拼装。
 *
 * 链读取与宿主正文各有独立状态与重试：链失败或无权不清空宿主正文。
 */
export const useRiskTraceChain = (input: RiskTraceChainInputV1): RiskTraceChainV1 => {
  const projectPath = useProjectPath();
  // 预警和风险记录都与本次评估相邻。
  const subject = input.warning?.assessmentRecordRef ?? input.detail.riskRecordRef;
  const { state, retry } = usePageQuery<readonly TraceLinkItemView[]>(
    (projectId, signal) => readTraceChainLinks(projectId, subject, signal),
    [subject.kind, subject.reference.entityId, subject.reference.versionId],
  );
  const links = state.kind === "ready" ? state.value : [];
  const refs = traceChainRefs(links, input.warning);
  return {
    state,
    chain:
      state.kind === "ready"
        ? buildTraceChainNodes(
            input.detail,
            evidenceSourcesOf(input),
            refs,
            projectPath,
            input.onRecordRetry,
          )
        : [],
    refs,
    retry,
  };
};
