/**
 * P-RS-03 效果预测正文（design D-02、D-05）。
 *
 * 可用性由登记事实给出：`unavailable` 只呈现原因码，不补预测值、不伪造趋势曲线。
 * 方法、步长、目标指标与冻结依据都取该预测登记的引用。
 * 正文由处置任务工作区组合，本组件不持有 AppShell 与主标题。
 */
import { Link } from "react-router-dom";
import { Card } from "../components/Card";
import { PageStateView } from "../components/PageStateView";
import { StatusTag } from "../components/StatusTag";
import { usePageQuery, useProjectPath } from "../api/engineering";
import { readEffectForecast, type ForecastView, type KindRef } from "../api/operations";
import { FieldCard, FieldRow, VersionRefText } from "./assessmentResponseShared";
import { buildResponseWorkspacePath } from "./responseShared";
import "./assessment-response.css";

export interface ResponseForecastSectionContextV1 {
  /** 所属处置任务的精确引用；给出时关联建议沿规范地址跳转。 */
  readonly taskRef?: KindRef;
}

export interface ResponseForecastSectionProps {
  /** 子记录的精确引用。 */
  readonly recordRef: KindRef;
  /** 动作上下文：所属任务引用，供规范地址链接使用。 */
  readonly context?: ResponseForecastSectionContextV1;
  /** 规范地址导航回调：给页面内的链接用。缺省时用 useProjectPath 自拼。 */
  readonly onNavigate?: (path: string) => void;
}

export default function ResponseForecastSection({
  recordRef,
  context,
  onNavigate,
}: ResponseForecastSectionProps) {
  const projectPath = useProjectPath();
  const forecast = usePageQuery<ForecastView>(
    (projectId, signal) => readEffectForecast(projectId, recordRef, signal),
    [recordRef.kind, recordRef.reference.entityId, recordRef.reference.versionId],
  );

  const taskRef = context?.taskRef;
  const recommendationPath = (value: ForecastView): string | null =>
    taskRef === undefined
      ? null
      : buildResponseWorkspacePath({
          taskId: taskRef.reference.entityId,
          version: taskRef.reference.versionId,
          tab: "recommendation",
          record: {
            recordKind: "response-recommendation",
            recordId: value.recommendationRef.reference.entityId,
            recordVersion: value.recommendationRef.reference.versionId,
          },
        });

  return (
    <PageStateView
      state={forecast.state}
      title="预测详情"
      emptyMessage="该预测暂无登记事实"
      onRetry={forecast.retry}
    >
      {(value) => {
        const path = recommendationPath(value);
        return (
          <>
            <Card title="预测登记">
              <dl>
                <FieldRow label="预测引用">
                  <VersionRefText reference={value.effectForecastRef.reference} />
                </FieldRow>
                <FieldRow label="关联建议">
                  {path === null ? (
                    <VersionRefText reference={value.recommendationRef.reference} />
                  ) : (
                    <Link
                      className="mono"
                      to={projectPath(path)}
                      onClick={(event) => {
                        if (onNavigate === undefined) return;
                        event.preventDefault();
                        onNavigate(path);
                      }}
                    >
                      {value.recommendationRef.reference.entityId}
                    </Link>
                  )}
                </FieldRow>
                <FieldRow label="路由决定">
                  <VersionRefText reference={value.routeDecisionRef.reference} />
                </FieldRow>
                <FieldRow label="预测运行">
                  <VersionRefText reference={value.runRef.reference} />
                </FieldRow>
                <FieldRow label="输入快照">
                  <VersionRefText reference={value.inputSnapshotRef.reference} />
                </FieldRow>
                <FieldRow label="冻结评估依据">
                  <VersionRefText reference={value.frozenAssessmentBasisRef.reference} />
                </FieldRow>
                <FieldRow label="执行前监测快照">
                  <VersionRefText reference={value.preActionMonitoringSnapshotRef.reference} />
                </FieldRow>
                <FieldRow label="基准评估记录">
                  <VersionRefText reference={value.baselineAssessmentRecordRef.reference} />
                </FieldRow>
                <FieldRow label="预测策略">
                  <VersionRefText reference={value.forecastPolicyRef.reference} />
                </FieldRow>
              </dl>
            </Card>

            <div className="ar-two-col" style={{ marginTop: 16 }}>
              <FieldCard title="预测方法">
                <dl>
                  <FieldRow label="方法">
                    <span className="mono">{value.method}</span>
                  </FieldRow>
                  <FieldRow label="目标指标">
                    <span className="mono">{value.targetIndicatorId}</span>
                  </FieldRow>
                  <FieldRow label="单位">
                    <span className="mono">{value.unit}</span>
                  </FieldRow>
                  <FieldRow label="预测步长">
                    <span className="mono">{value.horizonSteps}</span>
                  </FieldRow>
                </dl>
              </FieldCard>

              <FieldCard title="预测结果">
                {value.availability.kind === "available" ? (
                  <dl>
                    <FieldRow label="可用性">
                      <StatusTag tone="success">已给出预测值</StatusTag>
                    </FieldRow>
                    <FieldRow label="预测取值">
                      <span className="mono">
                        {JSON.stringify(value.availability.predictedValue)}
                      </span>
                    </FieldRow>
                    {value.availability.predictedRiskState !== undefined && (
                      <>
                        <FieldRow label="预测 P">
                          <span className="mono">
                            {value.availability.predictedRiskState.likelihoodScore}
                          </span>
                        </FieldRow>
                        <FieldRow label="预测 C">
                          <span className="mono">
                            {value.availability.predictedRiskState.consequenceScore}
                          </span>
                        </FieldRow>
                        <FieldRow label="预测风险等级">
                          <span className="mono">
                            {value.availability.predictedRiskState.riskLevel}
                          </span>
                        </FieldRow>
                      </>
                    )}
                  </dl>
                ) : (
                  <dl>
                    <FieldRow label="可用性">
                      <StatusTag tone="review">不可用（{value.availability.reasonCode}）</StatusTag>
                    </FieldRow>
                  </dl>
                )}
                <p className="ar-note">不可用时页面只呈现原因码，不补预测值、不绘制趋势曲线。</p>
              </FieldCard>
            </div>
          </>
        );
      }}
    </PageStateView>
  );
}
