import { useEffect, useState } from "react";
import type { CalibrationChangeSummaryV1 } from "@riskflow/contracts/ports";
import { Card } from "../components/Card";
import { ConfirmButton, useProjectConfirmationScope } from "../components/ConfirmButton";
import { PageStateView } from "../components/PageStateView";
import { StatusTag } from "../components/StatusTag";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { useEngineering, usePageQuery } from "../api/engineering";
import { clientError, type PreparedCommandV1 } from "../api/client";
import { availabilityFromBusiness } from "../shared/actions.js";
import type { CommandConfirmationPlanV1 } from "../shared/confirmation.js";
import {
  actionAvailability,
  asContractReference,
  prepareCalibrationGovernanceDraft,
  prepareCalibrationReviewOutcome,
  readCalibrationSuggestion,
  sendCalibrationGovernanceDraft,
  sendCalibrationReviewOutcome,
  type CalibrationReviewOutcomeV1,
  type CalibrationView,
  type KindRef,
} from "../api/operations";
import { FieldCard, FieldRow, stateTone } from "./assessmentResponseShared";
import { readReviewTaskDetail } from "../api/agentAuditOperations";

const CALIBRATION_STATUS_LABEL: Readonly<Record<string, string>> = {
  "pending-review": "待复核",
  returned: "已退回修订",
  rejected: "已拒绝",
  "approved-for-draft": "已批准生成草案",
};

const TARGET_KIND_LABEL: Readonly<Record<string, string>> = {
  "weight-set": "权重集",
  "risk-matrix": "风险矩阵",
  "risk-acceptance-threshold": "风险可接受阈值",
  "monitoring-warning-threshold": "监测预警阈值",
  "deviation-policy": "偏差策略",
  "structured-scoring-rule": "结构化评分规则",
};

const AXIS_LABEL: Readonly<Record<string, string>> = {
  possibility: "发生可能性",
  consequence: "后果严重性",
};

const REVIEW_KIND_LABEL: Readonly<Record<string, string>> = {
  "approve-draft-creation": "批准生成校准草案",
  reject: "拒绝校准建议",
  "return-for-revision": "退回修订",
};

const COMPARISON_OPERATOR_LABEL: Readonly<Record<string, string>> = {
  gt: ">",
  gte: "≥",
  lt: "<",
  lte: "≤",
};

const comparisonText = (comparison: {
  readonly operator: string;
  readonly boundary?: string;
  readonly lower?: string;
  readonly upper?: string;
}): string => {
  if (comparison.operator === "outside") {
    return `落在 ${comparison.lower ?? "未登记"}–${comparison.upper ?? "未登记"} 之外`;
  }
  const operator = COMPARISON_OPERATOR_LABEL[comparison.operator] ?? "按已登记边界";
  return `${operator} ${comparison.boundary ?? "未登记"}`;
};

const scoringReplacementText = (
  replacement: Extract<
    CalibrationChangeSummaryV1,
    { readonly kind: "replace-scoring-rule-interval" }
  >["replacement"],
): string => {
  if (replacement.kind === "threshold") {
    const threshold = replacement.threshold;
    return threshold.operator === "between"
      ? `取值区间 ${threshold.value}–${threshold.upperValue}，得分 ${threshold.score}`
      : `取值 ${threshold.operator} ${threshold.value}，得分 ${threshold.score}`;
  }
  return `评分等级 ${replacement.interval.grade}，下界 ${replacement.interval.lowerBound ?? "无"}，上界 ${replacement.interval.upperBound ?? "无"}`;
};

export const calibrationOperationSummary = (
  operation: CalibrationChangeSummaryV1,
): { readonly title: string; readonly detail: string } => {
  switch (operation.kind) {
    case "replace-weight-entry":
      return {
        title: "调整指标权重",
        detail: `${AXIS_LABEL[operation.axis]}轴 · 新权重 ${(operation.basisPoints / 100).toFixed(2)}%`,
      };
    case "replace-risk-matrix-band":
      return {
        title: "调整风险矩阵分带",
        detail: `${AXIS_LABEL[operation.axis]}轴 · 区间 ${operation.lower}–${operation.upper}`,
      };
    case "replace-risk-acceptance-threshold":
      return {
        title: "调整风险可接受阈值",
        detail: "候选重新指定最高可接受等级；精确等级标识见辅助详情。",
      };
    case "replace-monitoring-warning-threshold":
      return {
        title: "调整监测预警阈值",
        detail: `${operation.monitoringIndicator}${operation.metric === undefined ? "" : ` · ${operation.metric}`} · ${comparisonText(operation.comparison)}${operation.unit === undefined ? "" : ` ${operation.unit}`}`,
      };
    case "replace-deviation-policy":
      return {
        title: "调整偏差策略",
        detail:
          operation.basis === "level-step"
            ? `按风险等级步长判断，步长 ${operation.levelStep}`
            : operation.basis === "minimum-baseline"
              ? `偏差阈值 ${operation.threshold}，最小基线 ${operation.minimumBaseline}`
              : `偏差阈值 ${operation.threshold}`,
      };
    case "replace-scoring-rule-interval":
      return {
        title: "调整评分规则区间",
        detail: scoringReplacementText(operation.replacement),
      };
  }
};

const operationTechnicalValue = (operation: CalibrationChangeSummaryV1): string => {
  switch (operation.kind) {
    case "replace-weight-entry":
      return `${operation.kind} · ${operation.axis} · ${operation.indicatorId}`;
    case "replace-risk-matrix-band":
      return `${operation.kind} · ${operation.axis} · ${operation.bandId}`;
    case "replace-risk-acceptance-threshold":
      return `${operation.kind} · ${operation.thresholdId} · ${operation.maximumAcceptedLevelId}`;
    case "replace-monitoring-warning-threshold":
      return `${operation.kind} · ${operation.thresholdId} · ${operation.warningLevelId}`;
    case "replace-deviation-policy":
      return `${operation.kind} · ${operation.policyId} · ${operation.basis}`;
    case "replace-scoring-rule-interval":
      return `${operation.kind} · ${operation.ruleId} · ${operation.replacement.kind}`;
  }
};

export interface ResponseCalibrationSectionProps {
  /** 子记录的精确引用。 */
  readonly recordRef: KindRef;
}

/**
 * P-RS-05 校准建议正文（design D-02、D-08）。
 *
 * 状态取当前偏差记录版本，不是不可变的建议行。收口（拒绝/退回）与创建草案是两个独立
 * 分支、各自确认：批准只生成未发布修订，页面不显示为已发布知识，也不代专家作决定。
 * 冻结策略来源读取失败只替换该区域，不隐藏候选正文。
 */
export default function ResponseCalibrationSection({ recordRef }: ResponseCalibrationSectionProps) {
  const { selector, context } = useEngineering();
  const [tick, setTick] = useState(0);
  const [selectedDecision, setSelectedDecision] = useState<KindRef | null>(null);
  const contextKey = JSON.stringify([
    selector.projectId,
    selector.revisionId,
    selector.assessmentSources,
    context.revision,
    recordRef.reference.entityId,
    recordRef.reference.versionId,
  ]);
  useEffect(() => {
    setSelectedDecision(null);
  }, [contextKey]);

  const calibration = usePageQuery<CalibrationView>(
    (projectId, signal) => readCalibrationSuggestion(projectId, recordRef, signal),
    [
      recordRef.kind,
      recordRef.reference.entityId,
      recordRef.reference.versionId,
      context.revision,
      tick,
    ],
  );
  const reviewTaskRef =
    calibration.state.kind === "ready" ? calibration.state.value.reviewTaskRef : undefined;
  const review = usePageQuery(
    (projectId, signal) =>
      reviewTaskRef === undefined
        ? Promise.resolve(null)
        : readReviewTaskDetail(
            projectId,
            { kind: "review-task", reference: reviewTaskRef.reference },
            signal,
          ),
    [reviewTaskRef?.reference.entityId, reviewTaskRef?.reference.versionId, context.revision, tick],
  );

  const scope = useProjectConfirmationScope();

  const calibrationPlan = (
    suggestionRef: KindRef,
    reviewDecisionRef: KindRef,
    outcome: CalibrationReviewOutcomeV1 | "approve-draft-creation",
  ): CommandConfirmationPlanV1<PreparedCommandV1> => {
    // 请求在打开确认这一刻定型：命令身份、幂等键与两条收口分支各自的载荷此后不再重算。
    if (scope === undefined || scope.kind !== "project") throw clientError("CONTRACT_INVALID");
    const commandId = `demo-cal-${outcome}-${suggestionRef.reference.entityId}-${suggestionRef.reference.versionId}-${reviewDecisionRef.reference.entityId}-${reviewDecisionRef.reference.versionId}`;
    const request =
      outcome === "approve-draft-creation"
        ? prepareCalibrationGovernanceDraft(scope.projectId, {
            commandId,
            calibrationSuggestionRef: suggestionRef,
            reviewDecisionRef,
          })
        : prepareCalibrationReviewOutcome(scope.projectId, {
            commandId,
            calibrationSuggestionRef: suggestionRef,
            reviewDecisionRef,
            outcome,
          });
    return {
      confirmationId: `confirm-${request.envelope.commandId}`,
      operationId:
        outcome === "approve-draft-creation"
          ? "warning-response.calibration-governance-draft"
          : "warning-response.calibration-review-outcome",
      scope,
      targets: [asContractReference(suggestionRef), asContractReference(reviewDecisionRef)],
      inputVersions: [
        {
          entityId: suggestionRef.reference.entityId,
          versionId: suggestionRef.reference.versionId,
        },
      ],
      expectedFacts: ["calibration-suggestion:v1"],
      summary: {
        action:
          outcome === "approve-draft-creation"
            ? "批准生成校准草案"
            : outcome === "reject"
              ? "拒绝校准建议"
              : "退回校准建议",
        target: "完整校准建议",
        impact: "决定针对整个建议，批准仅生成待审核草案。",
      },
      externalEffects:
        outcome === "approve-draft-creation"
          ? ["创建未发布草案修订；页面不显示为已发布知识"]
          : outcome === "reject"
            ? ["收口为 rejected 并登记偏差记录版本；不创建后继候选"]
            : ["收口为 returned 并登记偏差记录版本；不发布任何知识"],
      impact: "standard",
      commandId: request.envelope.commandId,
      idempotencyKey: request.envelope.idempotencyKey,
      request,
    };
  };

  const decideRef = (value: CalibrationView): KindRef | null =>
    value.reviewDecisionRef ?? selectedDecision;

  const actions = calibration.state.kind === "ready" ? calibration.state.value.actions : [];
  const outcomeAvailability = actionAvailability(
    actions,
    "warning-response.calibration-review-outcome",
  );
  const draftAvailability = actionAvailability(
    actions,
    "warning-response.calibration-governance-draft",
  );
  const hasDecisionFor = (outcome: string): boolean => {
    const decision = review.state.kind === "ready" ? review.state.value?.decision : undefined;
    return (
      calibration.state.kind === "ready" &&
      decideRef(calibration.state.value) !== null &&
      decision?.decision.kind === outcome
    );
  };

  return (
    <PageStateView
      state={calibration.state}
      title="校准详情"
      emptyMessage="该校准建议暂无登记事实"
      onRetry={calibration.retry}
    >
      {(value) => (
        <>
          <Card title="校准建议">
            {value.rationale === "" ? null : (
              <p className="ar-note">
                <strong>{value.rationale}</strong>
              </p>
            )}
            <dl>
              <FieldRow label="状态">
                <StatusTag tone={stateTone(value.status)}>
                  {CALIBRATION_STATUS_LABEL[value.status] ?? "状态已登记"}
                </StatusTag>
              </FieldRow>
              <FieldRow label="校准目标">
                {TARGET_KIND_LABEL[value.targetKind] ?? "已登记校准目标"}
              </FieldRow>
              {value.knowledgeRevisionRef !== undefined && (
                <FieldRow label="治理结果">已批准并生成未发布修订，发布仍由知识治理负责</FieldRow>
              )}
              <FieldRow label="决定口径">
                人工对整个校准建议作决定；下方逐项校验只供查看，不单独接受或拒绝。
              </FieldRow>
            </dl>
          </Card>

          <Card title="变化内容与逐项校验" style={{ marginTop: 16 }}>
            {value.operations.length === 0 ? (
              <p className="ar-note">暂无变化摘要。</p>
            ) : (
              <ol style={{ paddingLeft: 20 }}>
                {value.operations.map((entry, index) => {
                  const summary = calibrationOperationSummary(
                    entry.operation as CalibrationChangeSummaryV1,
                  );
                  return (
                    <li key={index} style={{ padding: "5px 0" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                        <strong>{summary.title}</strong>
                        <StatusTag tone={entry.valid ? "success" : "failed"}>
                          {entry.valid ? "校验通过" : "校验未通过"}
                        </StatusTag>
                      </div>
                      <div className="ar-note">{summary.detail}</div>
                    </li>
                  );
                })}
              </ol>
            )}
            <p className="ar-note">
              摘要只用于呈现，完整重建入口是候选工件引用；摘要不能作为写命令载荷。
            </p>
          </Card>

          <Card title="证据与冻结策略" style={{ marginTop: 16 }}>
            <dl>
              <FieldRow label="证据引用">
                {value.evidenceReferences.length === 0 ? (
                  <span className="ar-note">暂无证据引用。</span>
                ) : (
                  <ul className="ar-ref-list">
                    {value.evidenceReferences.map((reference) => (
                      <li key={reference.sourceSegmentId} className="mono">
                        {reference.sourceSegmentId} · {reference.sourceVersionRef.versionId}
                      </li>
                    ))}
                  </ul>
                )}
              </FieldRow>
              <FieldRow label="冻结策略来源">
                {value.agentPolicy.kind === "succeeded" ? (
                  <span>模型、提示、工具与预算策略均已冻结，精确版本见辅助详情。</span>
                ) : (
                  <span className="ar-note">
                    冻结策略来源读取失败（{value.agentPolicy.errorCode}）。
                    <button type="button" className="ar-chip" onClick={calibration.retry}>
                      重试冻结策略
                    </button>
                  </span>
                )}
              </FieldRow>
            </dl>
          </Card>

          {(outcomeAvailability === "allowed" || draftAvailability === "allowed") && (
            <Card title="复核决定" style={{ marginTop: 16 }}>
              <PageStateView state={review.state} title="复核决定" onRetry={review.retry}>
                {(task) =>
                  task?.decision === undefined ? (
                    <p className="ar-note">请先在该建议的复核任务中完成整体决定。</p>
                  ) : (
                    <label className="ar-form-field">
                      已有整体决定
                      <select
                        value={decideRef(value) === null ? "" : JSON.stringify(decideRef(value))}
                        onChange={(event) =>
                          setSelectedDecision(
                            event.target.value === "" ? null : task.decision!.reviewDecisionRef,
                          )
                        }
                      >
                        <option value="">请选择已登记决定</option>
                        <option value={JSON.stringify(task.decision.reviewDecisionRef)}>
                          {REVIEW_KIND_LABEL[String(task.decision.decision.kind)] ??
                            "已登记整体决定"}
                        </option>
                      </select>
                    </label>
                  )
                }
              </PageStateView>
            </Card>
          )}
          <div className="ar-two-col" style={{ marginTop: 16 }}>
            <FieldCard title="记录拒绝 / 退回">
              <p className="ar-note">
                两条收口分支各走各自的公共命令。收口成功输出偏差记录引用与版本； 不创建后继候选。
              </p>
              <ConfirmButton
                label="记录拒绝"
                tone="danger"
                availability={availabilityFromBusiness(
                  outcomeAvailability === "hidden" || outcomeAvailability === null
                    ? "hidden"
                    : outcomeAvailability === "allowed" && hasDecisionFor("reject")
                      ? "allowed"
                      : "business-unavailable",
                  { kind: "business", capability: "warning-response.record" },
                )}
                requiredPermission={{
                  kind: "business",
                  capability: "warning-response.record",
                }}
                scope={scope}
                intentRevision={JSON.stringify([contextKey, selectedDecision])}
                createPlan={() => {
                  const reviewDecisionRef = decideRef(value);
                  if (reviewDecisionRef === null) throw clientError("CONTRACT_INVALID");
                  return calibrationPlan(
                    value.calibrationSuggestionRef,
                    reviewDecisionRef,
                    "reject",
                  );
                }}
                submit={async (plan) => ({
                  kind: "reference",
                  resultRef: asContractReference(
                    (await sendCalibrationReviewOutcome(plan.request)).deviationRecordRef,
                  ),
                })}
                onSucceeded={() => setTick((value) => value + 1)}
              />
              <ConfirmButton
                label="记录退回"
                availability={availabilityFromBusiness(
                  outcomeAvailability === "hidden" || outcomeAvailability === null
                    ? "hidden"
                    : outcomeAvailability === "allowed" && hasDecisionFor("return-for-revision")
                      ? "allowed"
                      : "business-unavailable",
                  { kind: "business", capability: "warning-response.record" },
                )}
                requiredPermission={{
                  kind: "business",
                  capability: "warning-response.record",
                }}
                scope={scope}
                intentRevision={JSON.stringify([contextKey, selectedDecision])}
                createPlan={() => {
                  const reviewDecisionRef = decideRef(value);
                  if (reviewDecisionRef === null) throw clientError("CONTRACT_INVALID");
                  return calibrationPlan(
                    value.calibrationSuggestionRef,
                    reviewDecisionRef,
                    "return-for-revision",
                  );
                }}
                submit={async (plan) => ({
                  kind: "reference",
                  resultRef: asContractReference(
                    (await sendCalibrationReviewOutcome(plan.request)).deviationRecordRef,
                  ),
                })}
                onSucceeded={() => setTick((value) => value + 1)}
              />
            </FieldCard>

            <FieldCard title="创建治理草案">
              <p className="ar-note">
                批准只生成未发布修订：草案、知识修订与候选工件按精确引用登记，
                发布仍由既有知识治理负责。
              </p>
              <ConfirmButton
                label="创建治理草案"
                availability={availabilityFromBusiness(
                  draftAvailability === "hidden" || draftAvailability === null
                    ? "hidden"
                    : draftAvailability === "allowed" && hasDecisionFor("approve-draft-creation")
                      ? "allowed"
                      : "business-unavailable",
                  { kind: "business", capability: "warning-response.record" },
                )}
                requiredPermission={{
                  kind: "business",
                  capability: "warning-response.record",
                }}
                scope={scope}
                intentRevision={JSON.stringify([contextKey, selectedDecision])}
                createPlan={() => {
                  const reviewDecisionRef = decideRef(value);
                  if (reviewDecisionRef === null) throw clientError("CONTRACT_INVALID");
                  return calibrationPlan(
                    value.calibrationSuggestionRef,
                    reviewDecisionRef,
                    "approve-draft-creation",
                  );
                }}
                submit={async (plan) => ({
                  kind: "reference",
                  resultRef: asContractReference(
                    (await sendCalibrationGovernanceDraft(plan.request)).knowledgeRevisionRef,
                  ),
                })}
                onSucceeded={() => setTick((value) => value + 1)}
              />
            </FieldCard>
          </div>
          <Card title="追溯与重放" style={{ marginTop: 16 }}>
            <p className="ar-note">以下为校准建议、偏差事实、候选工件与冻结策略引用。</p>
            <TechnicalDetails
              items={[
                {
                  label: "校准建议",
                  value: `${value.calibrationSuggestionRef.reference.entityId} · ${value.calibrationSuggestionRef.reference.versionId}`,
                },
                {
                  label: "目标发布",
                  value: `${value.targetReleaseRef.reference.entityId} · ${value.targetReleaseRef.reference.versionId}`,
                },
                {
                  label: "冻结输入",
                  value: `${value.inputSnapshotRef.reference.entityId} · ${value.inputSnapshotRef.reference.versionId}`,
                },
                {
                  label: "校验策略",
                  value: `${value.validationPolicyRef.entityId} · ${value.validationPolicyRef.versionId}`,
                },
                {
                  label: "偏差记录",
                  value: `${value.deviationRecordRef.reference.entityId} · ${value.deviationRecordVersionId}`,
                },
                ...(value.reviewTaskRef === undefined
                  ? []
                  : [
                      {
                        label: "复核任务",
                        value: `${value.reviewTaskRef.reference.entityId} · ${value.reviewTaskRef.reference.versionId}`,
                      },
                    ]),
                ...(value.reviewDecisionRef === undefined
                  ? []
                  : [
                      {
                        label: "复核决定",
                        value: `${value.reviewDecisionRef.reference.entityId} · ${value.reviewDecisionRef.reference.versionId}`,
                      },
                    ]),
                ...(value.candidateArtifactRef === undefined
                  ? []
                  : [
                      {
                        label: "候选工件",
                        value: `${value.candidateArtifactRef.reference.entityId} · ${value.candidateArtifactRef.reference.versionId}`,
                      },
                    ]),
                ...(value.knowledgeRevisionRef === undefined
                  ? []
                  : [
                      {
                        label: "知识修订",
                        value: `${value.knowledgeRevisionRef.reference.entityId} · ${value.knowledgeRevisionRef.reference.versionId}`,
                      },
                    ]),
                ...value.operations.flatMap((entry, index) => [
                  {
                    label: `变化 ${index + 1}`,
                    value: operationTechnicalValue(entry.operation as CalibrationChangeSummaryV1),
                  },
                  ...(entry.reasonCode === undefined
                    ? []
                    : [{ label: `变化 ${index + 1} 原因码`, value: entry.reasonCode }]),
                ]),
                ...value.evidenceReferences.map((reference, index) => ({
                  label: `证据 ${index + 1}`,
                  value: `${reference.sourceSegmentId} · ${reference.sourceVersionRef.entityId} · ${reference.sourceVersionRef.versionId}`,
                })),
                ...(value.agentPolicy.kind === "succeeded"
                  ? [
                      {
                        label: "模型部署",
                        value: `${value.agentPolicy.modelDeploymentRef.entityId} · ${value.agentPolicy.modelDeploymentRef.versionId}`,
                      },
                      {
                        label: "提示模板",
                        value: `${value.agentPolicy.promptTemplateRef.entityId} · ${value.agentPolicy.promptTemplateRef.versionId}`,
                      },
                      {
                        label: "工具策略",
                        value: `${value.agentPolicy.toolPolicyRef.entityId} · ${value.agentPolicy.toolPolicyRef.versionId}`,
                      },
                      {
                        label: "预算策略",
                        value: `${value.agentPolicy.budgetPolicyRef.entityId} · ${value.agentPolicy.budgetPolicyRef.versionId}`,
                      },
                    ]
                  : [{ label: "冻结策略来源错误", value: value.agentPolicy.errorCode }]),
              ]}
            />
          </Card>
        </>
      )}
    </PageStateView>
  );
}
