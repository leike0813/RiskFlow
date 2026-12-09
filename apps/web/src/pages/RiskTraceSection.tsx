import { Link } from "react-router-dom";
import { Card } from "../components/Card";
import { PageStateView } from "../components/PageStateView";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { useProjectPath } from "../api/engineering";
import type { RiskRecordDetailView, VersionRef } from "../api/operations";
import { TraceChainView, useRiskTraceChain } from "./traceChain";
import "./RiskTraceSection.css";

export interface RiskTraceSectionProps {
  /** 已读到的精确风险记录正文：追溯链的上游事实来自它，不另找一份记录。 */
  readonly detail: RiskRecordDetailView;
  /** 资料段标识 → 来源版本引用：可证明时证据入口走真实 evidence-access 查询。 */
  readonly evidenceSources: ReadonlyMap<string, VersionRef>;
  /** 机理上下文不可用时重试同一条记录读取，不改读机理目录。 */
  readonly onRetry?: () => void;
}

/**
 * 风险记录详情内的追溯区域（design D-07）。
 *
 * 链边由该记录精确引用登记的 `trace-chain` 投影读取，按游标读尽完整有界结果；
 * 追溯与正文各有独立状态与重试：追溯失败或无权不清空已成立的正文。
 * 环节节点取自共享构造点，本页不再另拼一套链事实。
 */
export function RiskTraceSection({ detail, evidenceSources, onRetry }: RiskTraceSectionProps) {
  const projectPath = useProjectPath();
  const { state, chain, refs, retry } = useRiskTraceChain({
    detail,
    evidenceSources,
    onRecordRetry: onRetry,
  });
  const recordRef = detail.riskRecordRef;
  const recordEntityId = recordRef.reference.entityId;

  return (
    <PageStateView
      state={state}
      title="端到端追溯链"
      emptyMessage="该记录暂无可证明的追溯链边"
      forbiddenHint="该追溯目标当前不可读取，请核对目标及访问范围"
      onRetry={retry}
    >
      {() => (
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
          <TraceChainView chain={chain} />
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
              ...(refs.assessment === undefined
                ? []
                : [
                    {
                      label: "评估记录",
                      value: `${refs.assessment.reference.entityId}@${refs.assessment.reference.versionId}`,
                    },
                  ]),
              ...(refs.warning === undefined
                ? []
                : [
                    {
                      label: "预警信息",
                      value: `${refs.warning.reference.entityId}@${refs.warning.reference.versionId}`,
                    },
                  ]),
              ...(refs.recommendation === undefined
                ? []
                : [
                    {
                      label: "处置建议",
                      value: `${refs.recommendation.reference.entityId}@${refs.recommendation.reference.versionId}`,
                    },
                  ]),
              ...(refs.deviation === undefined
                ? []
                : [
                    {
                      label: "偏差记录",
                      value: `${refs.deviation.reference.entityId}@${refs.deviation.reference.versionId}`,
                    },
                  ]),
              ...(refs.calibration === undefined
                ? []
                : [
                    {
                      label: "校准建议",
                      value: `${refs.calibration.reference.entityId}@${refs.calibration.reference.versionId}`,
                    },
                  ]),
              { label: "审计引用", value: detail.auditTrailRef.reference.entityId },
            ]}
          />
        </Card>
      )}
    </PageStateView>
  );
}
