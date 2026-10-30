import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type { KnowledgeReleaseRefV1 } from "@riskflow/contracts/ports";
import { Card } from "../components/Card";
import { EvidenceLink } from "../components/EvidenceLink";
import { PageStateView } from "../components/PageStateView";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { usePageQuery, useProjectPath } from "../api/engineering";
import {
  readTraceChainLinks,
  type KindRef,
  type RiskRecordDetailView,
  type TraceLinkItemView,
  type VersionRef,
} from "../api/operations";
import "./RiskTraceSection.css";

export interface RiskTraceSectionProps {
  /** 已读到的精确风险记录正文：追溯链的上游事实来自它，不另找一份记录。 */
  readonly detail: RiskRecordDetailView;
  /** 资料段标识 → 来源版本引用：可证明时证据入口走真实 evidence-access 查询。 */
  readonly evidenceSources: ReadonlyMap<string, VersionRef>;
  /** 机理上下文不可用时重试同一条记录读取，不改读机理目录。 */
  readonly onRetry?: () => void;
}

/** 机理条目深链固定到记录冻结的发布与条目，不以无参数机理库地址冒充精确穿透。 */
const mechanismEntryPath = (releaseRef: KnowledgeReleaseRefV1, entryId: string): string =>
  `/knowledge/mechanisms?release=${encodeURIComponent(releaseRef.reference.entityId)}&releaseVersion=${encodeURIComponent(releaseRef.reference.versionId)}&entry=${encodeURIComponent(entryId)}`;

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

interface ChainNode {
  readonly order: number;
  readonly kind: string;
  readonly absent?: string;
  readonly content?: ReactNode;
}

/**
 * 风险记录详情内的追溯区域（design D-07）。
 *
 * 链边由该记录精确引用登记的 `trace-chain` 投影读取，按游标读尽完整有界结果；
 * 追溯与正文各有独立状态与重试：追溯失败或无权不清空已成立的正文。
 */
export function RiskTraceSection({ detail, evidenceSources, onRetry }: RiskTraceSectionProps) {
  const projectPath = useProjectPath();
  const recordRef = detail.riskRecordRef;
  const { state, retry } = usePageQuery<readonly TraceLinkItemView[]>(
    (projectId, signal) => readTraceChainLinks(projectId, recordRef, signal),
    [recordRef.reference.entityId, recordRef.reference.versionId],
  );

  return (
    <PageStateView
      state={state}
      title="端到端追溯链"
      emptyMessage="该记录暂无可证明的追溯链边"
      forbiddenHint="该追溯目标当前不可读取，请核对目标及访问范围"
      onRetry={retry}
    >
      {(links) => {
        const recordEntityId = recordRef.reference.entityId;
        const mechanismContext = detail.riskMechanismContext;
        const assessmentRef = downstreamRef(links, "risk-assessment", "risk-assessment-record");
        const warningRef = downstreamRef(links, "assessment-warning", "warning-record");
        const recommendationRef = downstreamRef(
          links,
          "warning-recommendation",
          "response-recommendation",
        );
        const deviationRef = downstreamRef(links, "feedback-deviation", "deviation-record");
        const calibrationRef = downstreamRef(
          links,
          "deviation-calibration",
          "calibration-suggestion",
        );

        const refNode = (
          kind: string,
          ref: KindRef | undefined,
          detailPath?: string,
        ): Pick<ChainNode, "absent" | "content"> =>
          ref === undefined
            ? { absent: "暂无该环节事实" }
            : {
                content: (
                  <>
                    <div className="et-head">
                      <span className="et-kind">{kind}</span>
                      {detailPath === undefined ? (
                        <span className="et-name">该环节已登记</span>
                      ) : (
                        <Link className="et-name et-jump" to={detailPath}>
                          查看该评估记录详情
                        </Link>
                      )}
                    </div>
                  </>
                ),
              };

        const nodes: ChainNode[] = [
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
                    `/identification/process-model?node=${encodeURIComponent(
                      detail.record.processNodeId,
                    )}`,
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
                  onRetry !== undefined && (
                    <button type="button" className="psv-retry" onClick={onRetry}>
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
              assessmentRef,
              assessmentRef === undefined
                ? undefined
                : projectPath(
                    `/assessment/records/${encodeURIComponent(
                      assessmentRef.reference.entityId,
                    )}?version=${encodeURIComponent(assessmentRef.reference.versionId)}`,
                  ),
            ),
          },
          { order: 6, kind: "预警信息", ...refNode("预警信息", warningRef) },
          { order: 7, kind: "处置建议", ...refNode("处置建议", recommendationRef) },
          {
            order: 8,
            kind: "偏差/校准",
            ...(deviationRef === undefined && calibrationRef === undefined
              ? { absent: "暂无该环节事实" }
              : {
                  content: (
                    <>
                      <div className="et-head">
                        <span className="et-kind">偏差/校准</span>
                      </div>
                      <div className="et-name">
                        {deviationRef !== undefined && (
                          <span className="et-evidence">已产生偏差记录</span>
                        )}
                        {calibrationRef !== undefined && (
                          <span className="et-evidence">已形成校准建议</span>
                        )}
                      </div>
                    </>
                  ),
                }),
          },
        ];

        return (
          <Card title="端到端追溯链">
            <div className="et-intro">
              按资料证据、工序、风险、评估与处置的顺序核对这条风险记录的来源和去向。
              资料段可打开证据定位，已有下游结果可直接进入。
            </div>
            <div className="et-intro">
              <Link
                className="et-jump"
                to={projectPath(
                  `/review-audit/audit?subjectKind=${encodeURIComponent(recordRef.kind)}&subjectId=${encodeURIComponent(recordEntityId)}&subjectVersion=${encodeURIComponent(recordRef.reference.versionId)}`,
                )}
              >
                查看该记录的审计活动
              </Link>
            </div>
            <div className="et-chain">
              {nodes.map((node, index) => (
                <div key={node.order}>
                  {index > 0 && <div className="et-connector" />}
                  <div className={`et-node${node.absent !== undefined ? " et-node--absent" : ""}`}>
                    <div className="et-order">{node.order}</div>
                    <div className="et-main">
                      {node.absent !== undefined ? (
                        <>
                          <div className="et-head">
                            <span className="et-kind">{node.kind}</span>
                          </div>
                          <div className="et-name">{node.absent}</div>
                        </>
                      ) : (
                        node.content
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <TechnicalDetails
              items={[
                {
                  label: "风险记录",
                  value: `${recordEntityId}@${recordRef.reference.versionId}`,
                },
                { label: "工序节点", value: detail.record.processNodeId },
                ...detail.riskMechanismEntryIds.map((entryId, index) => ({
                  label: `风险机理条目 ${index + 1}`,
                  value: entryId,
                })),
                ...detail.sourceSegmentIds.map((segmentId, index) => ({
                  label: `资料段 ${index + 1}`,
                  value: segmentId,
                })),
                ...(assessmentRef === undefined
                  ? []
                  : [
                      {
                        label: "评估记录",
                        value: `${assessmentRef.reference.entityId}@${assessmentRef.reference.versionId}`,
                      },
                    ]),
                ...(warningRef === undefined
                  ? []
                  : [
                      {
                        label: "预警信息",
                        value: `${warningRef.reference.entityId}@${warningRef.reference.versionId}`,
                      },
                    ]),
                ...(recommendationRef === undefined
                  ? []
                  : [
                      {
                        label: "处置建议",
                        value: `${recommendationRef.reference.entityId}@${recommendationRef.reference.versionId}`,
                      },
                    ]),
                ...(deviationRef === undefined
                  ? []
                  : [
                      {
                        label: "偏差记录",
                        value: `${deviationRef.reference.entityId}@${deviationRef.reference.versionId}`,
                      },
                    ]),
                ...(calibrationRef === undefined
                  ? []
                  : [
                      {
                        label: "校准建议",
                        value: `${calibrationRef.reference.entityId}@${calibrationRef.reference.versionId}`,
                      },
                    ]),
                { label: "审计引用", value: detail.auditTrailRef.reference.entityId },
              ]}
            />
          </Card>
        );
      }}
    </PageStateView>
  );
}
