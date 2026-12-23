import { METRIC_LABEL } from "./knowledgeShared";
import { Link, useSearchParams } from "react-router-dom";
import { pages } from "../app/pageAddressTable";
import { useState } from "react";
import type { CalibrationChangeSummaryV1 } from "@riskflow/contracts/ports";
import { Card } from "../components/Card";
import { ConfirmButton, useProjectConfirmationScope } from "../components/ConfirmButton";
import { PageStateView } from "../components/PageStateView";
import { StatusTag } from "../components/StatusTag";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { useEngineering, usePageQuery, useProjectPath } from "../api/engineering";
import { clientError, type PreparedCommandV1 } from "../api/client";
import { availabilityFromBusiness } from "../shared/actions.js";
import type { CommandConfirmationPlanV1 } from "../shared/confirmation.js";
import {
  actionAvailability,
  asContractReference,
  prepareCalibrationOutcome,
  readCalibrationSuggestion,
  sendCalibrationOutcome,
  type CalibrationReviewOutcomeV1,
  type CalibrationView,
  type KindRef,
} from "../api/operations";
import { FieldRow, SemanticNotice, stateTone } from "./assessmentResponseShared";
import { readApprovalSubmission } from "../api/operations";
import "./assessment-response.css";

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
        detail: `${operation.monitoringIndicator}${operation.metric === undefined ? "" : ` · ${METRIC_LABEL[operation.metric] ?? "监测特征"}`} · ${comparisonText(operation.comparison)}${operation.unit === undefined ? "" : ` ${operation.unit}`}`,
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
 * 状态取当前偏差记录版本，不是不可变的建议行。审批决定保存后，草案或收口结果是独立的
 * 后续登记：批准只生成未发布修订，页面不显示为已发布知识，也不代专家作决定。
 * 冻结策略来源读取失败只替换该区域，不隐藏候选正文。
 */
export default function ResponseCalibrationSection({ recordRef }: ResponseCalibrationSectionProps) {
  const { selector, context } = useEngineering();
  const [tick, setTick] = useState(0);
  const contextKey = JSON.stringify([
    selector.projectId,
    selector.revisionId,
    selector.assessmentSources,
    context.revision,
    recordRef.reference.entityId,
    recordRef.reference.versionId,
  ]);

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
  const approvalSubmissionRef =
    calibration.state.kind === "ready" ? calibration.state.value.approvalSubmissionRef : undefined;
  const review = usePageQuery(
    (projectId, signal) =>
      approvalSubmissionRef === undefined
        ? Promise.resolve(null)
        : readApprovalSubmission(projectId, approvalSubmissionRef.reference, signal),
    [
      approvalSubmissionRef?.reference.entityId,
      approvalSubmissionRef?.reference.versionId,
      context.revision,
      tick,
    ],
  );

  const scope = useProjectConfirmationScope();
  const projectPath = useProjectPath();
  const [params] = useSearchParams();

  const calibrationPlan = (
    suggestionRef: KindRef,
    approvalDecisionRef: KindRef,
    outcome: CalibrationReviewOutcomeV1,
  ): CommandConfirmationPlanV1<PreparedCommandV1> => {
    // 请求在打开确认这一刻定型：后续登记沿用已保存的审批决定引用，不再重复批准。
    if (scope === undefined || scope.kind !== "project") throw clientError("CONTRACT_INVALID");
    const request = prepareCalibrationOutcome(
      scope.projectId,
      suggestionRef,
      approvalDecisionRef,
      outcome,
    );
    const draft = outcome === "approve-draft-creation";
    const impact = draft ? "创建未发布草案" : "保存校准处理结果";
    return {
      confirmationId: `confirm-${request.envelope.commandId}`,
      operationId: request.branch,
      scope,
      targets: [asContractReference(suggestionRef), asContractReference(approvalDecisionRef)],
      inputVersions: [suggestionRef.reference, approvalDecisionRef.reference],
      expectedFacts: ["calibration-suggestion:v1"],
      summary: { action: "继续办理", target: "校准建议", impact },
      externalEffects: [impact],
      impact: "standard",
      commandId: request.envelope.commandId,
      idempotencyKey: request.envelope.idempotencyKey,
      request,
    };
  };

  const actions = calibration.state.kind === "ready" ? calibration.state.value.actions : [];
  const outcomeAvailability = actionAvailability(
    actions,
    "warning-response.calibration-review-outcome",
  );
  const draftAvailability = actionAvailability(
    actions,
    "warning-response.calibration-governance-draft",
  );

  return (
    <PageStateView
      state={calibration.state}
      title="校准详情"
      emptyMessage="该校准建议暂无登记事实"
      onRetry={calibration.retry}
    >
      {(value) => {
        const hasOutOfBounds = value.operations.some((entry) => !entry.valid);
        return (
          <>
            <Card title="校准建议">
              <div
                className={`rf-cal-card${hasOutOfBounds ? " is-oob" : ""}`}
                data-calibration-guard={hasOutOfBounds ? "oob" : "valid"}
              >
                <SemanticNotice tone="warn" title="校准治理边界">
                  批准只生成 F2 未发布知识治理草案，不直接改写现行生效阈值或历史冻结评估。
                </SemanticNotice>
                {hasOutOfBounds && (
                  <SemanticNotice tone="error" title="护栏校验阻断">
                    存在未通过确定性校验的类型化变化项，下方已标红提示；整体批准或退回决定仍须经 F1
                    审批完成。
                  </SemanticNotice>
                )}
                {approvalSubmissionRef && review.state.kind === "ready" && review.state.value && (
                  <div>
                    <Link
                      className="ar-chip"
                      to={projectPath(
                        pages.F1.path +
                          "/" +
                          encodeURIComponent(approvalSubmissionRef.reference.entityId) +
                          "?version=" +
                          encodeURIComponent(approvalSubmissionRef.reference.versionId) +
                          (params.get("allScopes") === "1" ? "&allScopes=1" : ""),
                      )}
                    >
                      前往 F1 查看校准建议审批提交
                    </Link>
                  </div>
                )}
                {value.rationale === "" ? null : (
                  <p className="ar-note">
                    <strong>{value.rationale}</strong>
                  </p>
                )}
                <div className="rf-cal-metrics">
                  <div className="rf-metric-cell">
                    <span className="rf-metric-label">状态</span>
                    <span className="rf-metric-value">
                      <StatusTag tone={stateTone(value.status)}>
                        {CALIBRATION_STATUS_LABEL[value.status] ?? "状态已登记"}
                      </StatusTag>
                    </span>
                  </div>
                  <div className="rf-metric-cell">
                    <span className="rf-metric-label">校准目标</span>
                    <span className="rf-metric-value">
                      {TARGET_KIND_LABEL[value.targetKind] ?? "已登记校准目标"}
                    </span>
                  </div>
                  <div className="rf-metric-cell">
                    <span className="rf-metric-label">变化项校验</span>
                    <span className="rf-metric-value">
                      <StatusTag tone={hasOutOfBounds ? "failed" : "success"}>
                        {hasOutOfBounds ? "含未通过项" : `共 ${value.operations.length} 项通过`}
                      </StatusTag>
                    </span>
                  </div>
                </div>
                <dl>
                  {value.knowledgeRevisionRef !== undefined && (
                    <FieldRow label="治理结果">
                      已批准并生成未发布修订，发布仍由知识治理负责
                    </FieldRow>
                  )}
                  <FieldRow label="决定口径">
                    人工对整个校准建议作决定；下方逐项校验只供查看，不单独接受或拒绝。
                  </FieldRow>
                </dl>
              </div>
            </Card>

            <Card title="变化内容与逐项校验" style={{ marginTop: 16 }}>
              {value.operations.length === 0 ? (
                <p className="ar-note">暂无变化摘要。</p>
              ) : (
                <ol className="rf-cal-op-list">
                  {value.operations.map((entry, index) => {
                    const summary = calibrationOperationSummary(
                      entry.operation as CalibrationChangeSummaryV1,
                    );
                    return (
                      <li
                        key={index}
                        className={`rf-cal-op-item${entry.valid ? "" : " is-invalid"}`}
                        data-calibration-op-valid={entry.valid ? "true" : "false"}
                      >
                        <div>
                          <strong>{summary.title}</strong>
                          <div className="ar-note">{summary.detail}</div>
                        </div>
                        <StatusTag tone={entry.valid ? "success" : "failed"}>
                          {entry.valid ? "校验通过" : "校验未通过"}
                        </StatusTag>
                      </li>
                    );
                  })}
                </ol>
              )}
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

            {approvalSubmissionRef &&
              (outcomeAvailability === "allowed" || draftAvailability === "allowed") && (
                <Card title="审批决定" style={{ marginTop: 16 }}>
                  <PageStateView state={review.state} title="审批决定" onRetry={review.retry}>
                    {(task) => {
                      if (!task?.decision)
                        return (
                          <p className="ar-note">
                            {task?.status === "withdrawn" ? "提交已撤回" : "等待校准审批"}
                          </p>
                        );
                      const { approvalDecisionRef, decision } = task.decision;
                      if (
                        decision.reviewType !== "calibration-suggestion" ||
                        task.approvalSubmissionRef.targetRef.kind !==
                          value.calibrationSuggestionRef.kind ||
                        task.approvalSubmissionRef.targetRef.reference.entityId !==
                          value.calibrationSuggestionRef.reference.entityId ||
                        task.approvalSubmissionRef.targetRef.reference.versionId !==
                          value.calibrationSuggestionRef.reference.versionId
                      )
                        return <p className="ar-note">无法核对审批对象</p>;
                      const outcome = decision.kind;
                      const draft = outcome === "approve-draft-creation";
                      const allowed = draft ? draftAvailability : outcomeAvailability;
                      const completed = value.status !== "pending-review";
                      return (
                        <>
                          <p>
                            {REVIEW_KIND_LABEL[outcome]} {task.decision.reason}
                          </p>
                          {allowed === "allowed" && !completed && (
                            <>
                              <p className="ar-note" data-review-calibration-continue="true">
                                决定已保存，请继续完成登记。
                              </p>
                              <ConfirmButton
                                label={
                                  draft
                                    ? "创建治理草案"
                                    : outcome === "reject"
                                      ? "继续登记拒绝"
                                      : "继续登记退回"
                                }
                                tone={outcome === "reject" ? "danger" : "primary"}
                                availability={availabilityFromBusiness(allowed, {
                                  kind: "business",
                                  actions: ["approve-calibration"],
                                })}
                                requiredPermission={{
                                  kind: "business",
                                  actions: ["approve-calibration"],
                                }}
                                scope={scope}
                                intentRevision={JSON.stringify([contextKey, approvalDecisionRef])}
                                createPlan={() =>
                                  calibrationPlan(
                                    value.calibrationSuggestionRef,
                                    approvalDecisionRef,
                                    outcome,
                                  )
                                }
                                submit={async (plan) => ({
                                  kind: "reference",
                                  resultRef: await sendCalibrationOutcome(plan.request),
                                })}
                                onSucceeded={() => setTick((value) => value + 1)}
                              />
                            </>
                          )}
                        </>
                      );
                    }}
                  </PageStateView>
                </Card>
              )}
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
                  ...(value.approvalSubmissionRef === undefined
                    ? []
                    : [
                        {
                          label: "复核任务",
                          value: `${value.approvalSubmissionRef.reference.entityId} · ${value.approvalSubmissionRef.reference.versionId}`,
                        },
                      ]),
                  ...(value.approvalDecisionRef === undefined
                    ? []
                    : [
                        {
                          label: "审批决定",
                          value: `${value.approvalDecisionRef.reference.entityId} · ${value.approvalDecisionRef.reference.versionId}`,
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
        );
      }}
    </PageStateView>
  );
}
