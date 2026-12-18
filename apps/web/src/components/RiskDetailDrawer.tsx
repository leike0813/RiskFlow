import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { KnowledgeReleaseRefV1 } from "@riskflow/contracts/ports";

import { usePageQuery, useProjectPath } from "../api/engineering";
import {
  readRiskRecord,
  type KindRef,
  type RiskRecordDetailView,
  type VersionRef,
} from "../api/operations";
import { restoreFocus } from "../shared/focus.js";
import { Card } from "./Card";
import { EvidenceLink } from "./EvidenceLink";
import { ExcerptDrawer } from "./ExcerptDrawer";
import { Icon } from "./icons";
import { PageStateView } from "./PageStateView";
import { StatusTag } from "./StatusTag";
import { TechnicalDetails } from "./TechnicalDetails";
import { CONFIDENCE_BASIS_LABEL, processNodeLabel } from "../pages/identificationShared.js";
import type { EvidenceTarget } from "./EvidenceDrawer.js";
import type { RiskCardSubjectV1 } from "./RiskCard.js";

/** 机理条目深链固定到记录冻结的发布与条目，不以无参数机理库地址冒充精确穿透。 */
const mechanismEntryPath = (releaseRef: KnowledgeReleaseRefV1, entryId: string): string =>
  "/knowledge/mechanisms?release=" +
  encodeURIComponent(releaseRef.reference.entityId) +
  "&releaseVersion=" +
  encodeURIComponent(releaseRef.reference.versionId) +
  "&entry=" +
  encodeURIComponent(entryId);

export interface RiskIdentificationBodyPropsV1 {
  readonly detail: RiskRecordDetailView;
  /** 资料段标识 → 来源版本引用：可证明时证据入口走真实 evidence-access 查询。 */
  readonly evidenceSources: ReadonlyMap<string, VersionRef>;
  /** 端到端追溯链的精确地址；缺省时不呈现追溯入口。 */
  readonly traceHref?: string | undefined;
  /** 依据入口的承载：缺省走既有证据抽屉，给出时由宿主承载（如侧滑依据抽屉）。 */
  readonly onOpenEvidence?: ((target: EvidenceTarget) => void) | undefined;
  /** 就地评估入口：评估域入口只留在完整详情页，识别侧抽屉不呈现。 */
  readonly assessmentEntryHref?: string | undefined;
  /** 重新读取该记录：机理条目读取失败且可重试时由宿主提供，缺省时不渲染重试控件。 */
  readonly onRetry?: (() => void) | undefined;
}

/**
 * 识别侧正文（七字段与记录信封）。
 *
 * 完整详情页与侧滑抽屉共用这一份正文，识别事实只有一处。
 * 正文不混入评估等级、P/C、预警或处置正文。
 */
export function RiskIdentificationBody({
  detail,
  evidenceSources,
  traceHref,
  onOpenEvidence,
  assessmentEntryHref,
  onRetry,
}: RiskIdentificationBodyPropsV1) {
  const projectPath = useProjectPath();
  const mechanismContext = detail.riskMechanismContext;
  return (
    <>
      <Card title="风险记录">
        <div className="rf-causal-chain" data-risk-causal-chain="true" aria-label="风险构成因果链">
          <div className="rf-causal-node">
            <span className="rf-causal-label">风险源</span>
            <span className="rf-causal-text">{detail.record.riskSource}</span>
          </div>
          <div className="rf-causal-arrow" aria-hidden="true">
            →
          </div>
          <div className="rf-causal-node">
            <span className="rf-causal-label">风险因素</span>
            <span className="rf-causal-text">{detail.record.riskFactor}</span>
          </div>
          <div className="rf-causal-arrow" aria-hidden="true">
            →
          </div>
          <div className="rf-causal-node rf-causal-node--event">
            <span className="rf-causal-label">风险事件</span>
            <span className="rf-causal-text">{detail.record.riskEvent}</span>
          </div>
        </div>
        <dl className="rdp-fields" data-risk-body="identification">
          <div className="rdp-field">
            <dt>风险事件</dt>
            <dd>{detail.record.riskEvent}</dd>
          </div>
          <div className="rdp-field">
            <dt>风险源</dt>
            <dd>{detail.record.riskSource}</dd>
          </div>
          <div className="rdp-field">
            <dt>风险因素</dt>
            <dd>{detail.record.riskFactor}</dd>
          </div>
          <div className="rdp-field">
            <dt>工序节点</dt>
            <dd>{processNodeLabel(detail.processNodeName)}</dd>
          </div>
          <div className="rdp-field">
            <dt>风险要素关系</dt>
            <dd>
              <ul className="rdp-relations">
                {detail.record.riskElementRelations.map((relation, index) => (
                  <li key={index}>
                    <span className="mono">{relation.sourceElement}</span>
                    <span className="rdp-dim"> —{relation.relation}→ </span>
                    <span className="mono">{relation.targetElement}</span>
                  </li>
                ))}
              </ul>
            </dd>
          </div>
          <div className="rdp-field">
            <dt>证据定位信息</dt>
            <dd className="rdp-field-ev">
              {detail.sourceSegmentIds.map((segmentId) => {
                const sourceVersionRef = evidenceSources.get(segmentId);
                return sourceVersionRef === undefined ? (
                  <span key={segmentId} className="rdp-dim">
                    证据定位暂不可读
                    <TechnicalDetails items={[{ label: "资料段", value: segmentId }]} />
                  </span>
                ) : (
                  <EvidenceLink
                    key={segmentId}
                    segmentId={segmentId}
                    sourceVersionRef={sourceVersionRef}
                    referencedBy={detail.riskRecordRef.reference.entityId}
                    {...(onOpenEvidence === undefined ? {} : { onOpen: onOpenEvidence })}
                  />
                );
              })}
            </dd>
          </div>
          <div className="rdp-field">
            <dt>模型置信度</dt>
            <dd>
              <span className="mono rdp-confidence">
                {detail.record.modelConfidence.toFixed(2)}
              </span>
              {detail.acceptanceDecisionRef.kind === "review-decision" && (
                <StatusTag tone="review">经人工复核验收</StatusTag>
              )}
            </dd>
          </div>
        </dl>
      </Card>

      <Card title="记录信息">
        <dl className="rdp-fields" data-risk-body-envelope="identification">
          <div className="rdp-field">
            <dt>风险机理条目</dt>
            <dd>
              {mechanismContext.kind === "ready" ? (
                detail.riskMechanismEntryIds.map((entryId, index) => (
                  <Link
                    key={entryId}
                    className="rdp-ref-chip"
                    to={projectPath(mechanismEntryPath(mechanismContext.releaseRef, entryId))}
                  >
                    {"查看风险机理条目 " + (index + 1)}
                  </Link>
                ))
              ) : (
                <>
                  <span className="rdp-dim">
                    {"风险机理条目暂不可用（" + mechanismContext.error.code + "）"}
                  </span>
                  {mechanismContext.error.retryable && onRetry !== undefined && (
                    <button
                      type="button"
                      className="psv-retry"
                      data-mechanism-retry="true"
                      onClick={onRetry}
                    >
                      重试
                    </button>
                  )}
                </>
              )}
            </dd>
          </div>
          <div className="rdp-field">
            <dt>识别任务</dt>
            <dd>
              <Link
                to={projectPath(
                  "/identification/runs/" +
                    encodeURIComponent(detail.identificationRunRef.reference.entityId) +
                    "?version=" +
                    encodeURIComponent(detail.identificationRunRef.reference.versionId),
                )}
              >
                查看本次识别任务
              </Link>
            </dd>
          </div>
          <div className="rdp-field">
            <dt>综合置信度</dt>
            <dd>
              <span className="mono rdp-confidence">
                {detail.compositeConfidence.value.toFixed(2)}
              </span>
            </dd>
          </div>
          <div className="rdp-field">
            <dt>形成依据</dt>
            <dd>
              <ul className="rdp-relations">
                {detail.compositeConfidence.basis.map((basis) => (
                  <li key={basis} className="mono">
                    {CONFIDENCE_BASIS_LABEL[basis] ?? "其它已登记依据"}
                  </li>
                ))}
              </ul>
            </dd>
          </div>
          <div className="rdp-field">
            <dt>验收决定</dt>
            <dd>
              <StatusTag
                tone={
                  detail.acceptanceDecisionRef.kind === "review-decision" ? "review" : "success"
                }
              >
                {detail.acceptanceDecisionRef.kind === "review-decision"
                  ? "人工复核决定"
                  : "自动路由决定"}
              </StatusTag>
            </dd>
          </div>
          <div className="rdp-field">
            <dt>审计</dt>
            <dd>该风险记录的操作已登记审计</dd>
          </div>
          {assessmentEntryHref === undefined ? null : (
            <div className="rdp-field">
              <dt>就地评估</dt>
              <dd>
                <Link to={projectPath(assessmentEntryHref)}>在评估工作区就地评估该风险</Link>
              </dd>
            </div>
          )}
          {detail.supersededBy === undefined ? null : (
            <div className="rdp-field">
              <dt>取代关系</dt>
              <dd>
                <Link
                  to={projectPath(
                    "/identification/records/" +
                      encodeURIComponent(detail.supersededBy.reference.entityId) +
                      "?version=" +
                      encodeURIComponent(detail.supersededBy.reference.versionId),
                  )}
                >
                  查看取代后的风险记录
                </Link>
                <span className="rdp-dim">（当前记录已被新版本取代）</span>
              </dd>
            </div>
          )}
        </dl>
        <div data-risk-body-technical="true">
          <TechnicalDetails
            items={[
              { label: "记录号", value: detail.riskRecordRef.reference.entityId },
              { label: "版本", value: detail.riskRecordRef.reference.versionId },
              { label: "工序节点", value: detail.record.processNodeId },
              {
                label: "识别任务",
                value:
                  detail.identificationRunRef.reference.entityId +
                  "@" +
                  detail.identificationRunRef.reference.versionId,
              },
              {
                label: "验收决定",
                value:
                  detail.acceptanceDecisionRef.reference.entityId +
                  "@" +
                  detail.acceptanceDecisionRef.reference.versionId,
              },
              { label: "审计引用", value: detail.auditTrailRef.reference.entityId },
              ...detail.compositeConfidence.basis.map((basis) => ({
                label: "置信度依据",
                value: basis,
              })),
              ...detail.riskMechanismEntryIds.map((entryId, index) => ({
                label: "风险机理条目 " + (index + 1),
                value: entryId,
              })),
              ...(detail.supersededBy === undefined
                ? []
                : [
                    {
                      label: "取代记录",
                      value:
                        detail.supersededBy.reference.entityId +
                        "@" +
                        detail.supersededBy.reference.versionId,
                    },
                  ]),
            ]}
          />
        </div>
        {traceHref === undefined ? null : (
          <div className="rdp-chain-entry">
            <Link to={traceHref}>查看端到端追溯链</Link>
          </div>
        )}
      </Card>
    </>
  );
}

export interface RiskDetailDrawerPropsV1 {
  readonly open: boolean;
  readonly subject: RiskCardSubjectV1 | null;
  readonly onClose: () => void;
  /** 打开抽屉的卡片控件：抽屉关闭后焦点归还到它。 */
  readonly returnFocus?: HTMLElement | null;
  /** 精确记录引用：缺省时按 subject 的精确引用读取。 */
  readonly recordRef?: KindRef | null;
  /** 跟随精确地址离开时由宿主关闭抽屉。 */
  readonly onOpenFullDetail?: (() => void) | undefined;
}

function RiskDetailDrawerBody({
  subject,
  recordRef,
  onOpenFullDetail,
  onOpenEvidence,
}: {
  readonly subject: RiskCardSubjectV1;
  readonly recordRef: KindRef | null;
  readonly onOpenFullDetail: (() => void) | undefined;
  readonly onOpenEvidence: (target: EvidenceTarget) => void;
}) {
  const projectPath = useProjectPath();
  const identity = useMemo(
    () =>
      recordRef ?? {
        kind: subject.kind,
        reference: { entityId: subject.entityId, versionId: subject.versionId },
      },
    [recordRef, subject],
  );
  const { state, retry } = usePageQuery<RiskRecordDetailView>(
    (projectId, signal) => readRiskRecord(projectId, { riskRecordRef: identity }, signal),
    [identity.kind, identity.reference.entityId, identity.reference.versionId],
  );
  const recordPath = "/identification/records/" + encodeURIComponent(subject.entityId);
  const preciseHref = projectPath(recordPath + "?version=" + encodeURIComponent(subject.versionId));
  const traceHref = projectPath(
    recordPath + "?version=" + encodeURIComponent(subject.versionId) + "&tab=trace",
  );
  return (
    <div className="risk-detail-drawer-content">
      <nav className="risk-detail-drawer-links" aria-label="风险记录精确地址">
        <Link to={preciseHref} onClick={onOpenFullDetail}>
          打开完整详情
        </Link>
        <Link to={traceHref}>查看端到端追溯链</Link>
      </nav>
      <PageStateView
        state={state}
        title="风险记录详情"
        emptyMessage="未找到该风险记录"
        forbiddenHint="无法查看该风险记录，请确认访问范围或返回风险记录列表"
        onRetry={retry}
      >
        {(detail) => (
          <RiskIdentificationBody
            detail={detail}
            evidenceSources={
              new Map(
                detail.evidenceReferences.map((ref) => [ref.sourceSegmentId, ref.sourceVersionRef]),
              )
            }
            traceHref={traceHref}
            onOpenEvidence={onOpenEvidence}
            onRetry={retry}
          />
        )}
      </PageStateView>
    </div>
  );
}

/**
 * 识别侧详情抽屉：按精确引用读取记录正文，不离开当前清单。
 *
 * 评估域下游目录与完整详情仍属精确详情地址；抽屉关闭后焦点归还到打开它的卡片，范围不变。
 */
export function RiskDetailDrawer({
  open,
  subject,
  onClose,
  returnFocus,
  recordRef,
  onOpenFullDetail,
}: RiskDetailDrawerPropsV1) {
  const [excerptTarget, setExcerptTarget] = useState<EvidenceTarget | null>(null);

  // 关闭动作会把 open 与 returnFocus 在同一次渲染里一起置空，关闭后必须用打开时
  // 记下的触发元素归还焦点；随精确地址离开或随页面卸载时不抢走导航焦点。
  const wasOpenRef = useRef(false);
  const openerRef = useRef<HTMLElement | null>(null);
  const leavingRef = useRef(false);
  useEffect(() => {
    if (open) {
      wasOpenRef.current = true;
      leavingRef.current = false;
      openerRef.current = returnFocus ?? null;
      return;
    }
    if (!wasOpenRef.current) return;
    wasOpenRef.current = false;
    const opener = openerRef.current;
    openerRef.current = null;
    if (leavingRef.current) return;
    if (opener === null || !opener.isConnected) return;
    restoreFocus(opener);
  }, [open, returnFocus]);

  // 跟随精确地址离开：宿主据此关闭抽屉，这条路径不归还焦点。
  const leave = (): void => {
    leavingRef.current = true;
    onOpenFullDetail?.();
  };

  if (!open || subject === null) return null;
  return (
    <aside
      className="risk-detail-drawer"
      data-risk-detail-drawer="open"
      data-risk-detail-drawer-return-focus={
        returnFocus === undefined || returnFocus === null ? undefined : "true"
      }
      aria-label="风险记录详情"
    >
      <header className="risk-detail-drawer-header">
        <span className="risk-detail-drawer-title">
          <Icon name="doc" size={16} />
          风险记录详情
        </span>
        <button
          type="button"
          className="evidence-drawer-close"
          onClick={onClose}
          aria-label="关闭风险记录详情抽屉"
        >
          <Icon name="close" size={16} />
        </button>
      </header>
      <div className="risk-detail-drawer-body">
        <RiskDetailDrawerBody
          subject={subject}
          recordRef={recordRef ?? null}
          onOpenFullDetail={onOpenFullDetail === undefined ? undefined : leave}
          onOpenEvidence={setExcerptTarget}
        />
      </div>
      <ExcerptDrawer
        open={excerptTarget !== null}
        target={excerptTarget}
        onClose={() => setExcerptTarget(null)}
        title="依据定位"
      />
    </aside>
  );
}
