import { useState, type MouseEvent } from "react";
import { Link } from "react-router-dom";
import { ResponseRecommendationSchema } from "@riskflow/contracts/records";
import { Card } from "../components/Card";
import { ConfirmButton, useProjectConfirmationScope } from "../components/ConfirmButton";
import { PageStateView } from "../components/PageStateView";
import { StatusTag } from "../components/StatusTag";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { useEngineering, usePageQuery, useProjectPath } from "../api/engineering";
import { clientError } from "../api/client";
import { availabilityFromBusiness } from "../shared/actions.js";
import {
  actionAvailability,
  asContractReference,
  prepareRecommendationSubmission,
  readResponseRecommendation,
  sendRecommendationSubmission,
  type KindRef,
  type RecommendationView,
} from "../api/operations";
import { FieldRow, useResponseReceipt } from "./assessmentResponseShared";
import { buildResponseWorkspacePath } from "./responseShared";
import { ResponseMonitoringPicker } from "./ResponseExecutionSection";
import "./assessment-response.css";

const RECOMMENDATION_CHECK_LABEL: Readonly<Record<string, string>> = {
  "trigger-consistency": "触发指标一致性",
  "standards-compliance": "规范合规性",
  "site-feasibility": "现场资源与工序可执行性",
};

export interface ResponseRecommendationSectionProps {
  /** 正式建议的精确引用。 */
  readonly recordRef: KindRef;
  /** 规范地址导航回调：缺省时按工程上下文自拼链接。 */
  readonly onNavigate?: (path: string) => void;
}

export default function ResponseRecommendationSection({
  recordRef,
  onNavigate,
}: ResponseRecommendationSectionProps) {
  const { context } = useEngineering();
  const projectPath = useProjectPath();
  const [reason, setReason] = useState("");
  const [snapshot, setSnapshot] = useState<KindRef | null>(null);
  const [submitted, setSubmitted] = useState<string>();
  const recordKey = JSON.stringify([context.revision, recordRef]);

  const receipt = useResponseReceipt(recordKey, sendRecommendationSubmission, (resultRef) => {
    if (resultRef.kind === "approval-submission") setSubmitted(recordKey);
    else recommendation.retry();
  });
  const recommendation = usePageQuery<RecommendationView>(
    (projectId, signal) => readResponseRecommendation(projectId, recordRef, signal),
    [recordRef.reference.entityId, recordRef.reference.versionId, context.revision],
  );

  const scope = useProjectConfirmationScope();

  return (
    <PageStateView
      state={recommendation.state}
      title="建议详情"
      emptyMessage="该建议暂无登记事实"
      onRetry={recommendation.retry}
    >
      {(value) => {
        const body = ResponseRecommendationSchema.parse(value.recommendation);
        const adopt =
          actionAvailability(value.actions, "warning-response.adopt-recommendation") === "allowed";
        const permission = adopt
          ? ({ kind: "business", actions: ["adopt-and-close-response"] } as const)
          : ({ kind: "business", actions: ["propose-response-recommendation"] } as const);
        const label = adopt ? "采纳建议" : "提交建议";
        const impact = adopt
          ? "登记采纳决定并启动效果预测，现场执行另行登记"
          : "提交项目管理员决定";
        const taskPath = buildResponseWorkspacePath({
          taskId: value.taskRef.reference.entityId,
          version: value.taskRef.reference.versionId,
          tab: "recommendation",
        });
        // 宿主提供导航回调时由宿主接管，未提供时仍是普通链接。
        const openTask = (event: MouseEvent<HTMLAnchorElement>): void => {
          event.preventDefault();
          onNavigate?.(taskPath);
        };
        const decisionState =
          value.decision.kind === "succeeded" ? value.decision.decision?.state : undefined;
        const hasValidationFailure = value.validationResults.some((item) => !item.pass);
        const propCardTone =
          decisionState === "adopted"
            ? " is-adopted"
            : decisionState === "declined" || hasValidationFailure
              ? " is-blocked"
              : "";
        return (
          <>
            <Card title="处置建议">
              <div className={`rf-prop-card${propCardTone}`}>
                <ol className="rf-step-ol">
                  {body.implementationOrder.map((measureId, index) => {
                    const measure = body.measureItems.find((item) => item.measureId === measureId);
                    return (
                      <li key={measureId}>
                        <strong>第 {index + 1} 步</strong>
                        <div>{measure?.content ?? "该步骤内容未登记"}</div>
                      </li>
                    );
                  })}
                </ol>
                <dl>
                  <FieldRow label="所属任务">
                    <Link
                      to={projectPath(taskPath)}
                      onClick={onNavigate === undefined ? undefined : openTask}
                    >
                      查看所属处置任务
                    </Link>
                  </FieldRow>
                </dl>
              </div>
            </Card>

            <Card title="目标与现场条件" style={{ marginTop: 16 }}>
              <div className="ar-two-col">
                <div>
                  <p className="ar-note">目标指标</p>
                  <ul className="ar-ref-list">
                    {body.targetIndicators.map((target, index) => (
                      <li key={`${target.indicatorItem}-${index}`}>
                        目标指标 {index + 1}：{String(target.targetValue)}
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="ar-note">现场资源与工序约束</p>
                  <ul className="ar-ref-list">
                    {body.resourceRequirements.map((resource, index) => (
                      <li key={`${resource}-${index}`}>{resource}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </Card>

            <Card title="三项确定性校验" style={{ marginTop: 16 }}>
              {value.validationResults.length === 0 ? (
                <p className="ar-note">暂无验证结果。</p>
              ) : (
                <div className="rf-check3-grid" data-recommendation-check3-grid="true">
                  {value.validationResults.map((check) => (
                    <div
                      key={check.checkId}
                      className={`rf-check3-item ${check.pass ? "is-pass" : "is-fail"}`}
                    >
                      <div className="rf-check3-head">
                        <span>{RECOMMENDATION_CHECK_LABEL[check.checkId] ?? "已登记校验项"}</span>
                        <StatusTag tone={check.pass ? "success" : "failed"}>
                          {check.pass ? "通过" : "未通过"}
                        </StatusTag>
                      </div>
                      <p className="rf-check3-desc">
                        关联依据：{check.evidenceReferences.length} 条
                      </p>
                    </div>
                  ))}
                </div>
              )}
              <p className="ar-note" style={{ marginTop: 8 }}>
                三项校验通过只使建议成为正式建议；采纳与执行仍由人决定。
              </p>
            </Card>

            <Card title="人工决定" style={{ marginTop: 16 }}>
              {receipt.notice ||
                (value.decision.kind === "failed" ? (
                  <p className="ar-note">
                    暂时无法读取决定。
                    <button type="button" className="ar-chip" onClick={recommendation.retry}>
                      重试决定来源
                    </button>
                  </p>
                ) : value.decision.decision === undefined ? (
                  <p className="ar-note">
                    {submitted === recordKey ? "已提交，等待项目管理员决定。" : "尚未采纳"}
                  </p>
                ) : (
                  <dl>
                    <FieldRow label="结论">
                      <StatusTag
                        tone={value.decision.decision.state === "adopted" ? "success" : "failed"}
                      >
                        {value.decision.decision.state === "adopted" ? "已采纳" : "已拒绝"}
                      </StatusTag>
                    </FieldRow>
                    <FieldRow label="决定时间">
                      {value.decision.decision.decidedAt.replace("T", " ")}
                    </FieldRow>
                    <FieldRow label="后续路径">
                      {value.decision.decision.state === "adopted"
                        ? value.decision.decision.forecastRunRef === undefined
                          ? "已采纳，预测运行尚不可读"
                          : "已采纳，已建立真实预测运行"
                        : "已拒绝，不产生预测运行"}
                    </FieldRow>
                  </dl>
                ))}
            </Card>

            {!receipt.notice &&
              value.decision.kind === "succeeded" &&
              value.decision.decision === undefined &&
              submitted !== recordKey &&
              value.unit && (
                <Card title={adopt ? "采纳处置建议" : "提出建议"}>
                  {adopt && (
                    <ResponseMonitoringPicker
                      label="执行前监测"
                      value={snapshot}
                      onChange={setSnapshot}
                    />
                  )}
                  <label>
                    {adopt ? "采纳理由（选填）" : "提出理由"}
                    <textarea
                      value={reason}
                      maxLength={4000}
                      onChange={(e) => setReason(e.target.value)}
                    />
                  </label>
                  <ConfirmButton
                    label={label}
                    scope={scope}
                    requiredPermission={permission}
                    availability={
                      (!adopt && !reason.trim()) ||
                      value.validationResults.length !== 3 ||
                      value.validationResults.some((item) => !item.pass)
                        ? { kind: "unavailable", reason: "context-incomplete" }
                        : availabilityFromBusiness(
                            actionAvailability(
                              value.actions,
                              adopt
                                ? "warning-response.adopt-recommendation"
                                : "warning-response.submit-recommendation",
                            ),
                            permission,
                          )
                    }
                    intentRevision={JSON.stringify([
                      recordKey,
                      reason,
                      value.unit,
                      adopt,
                      snapshot,
                    ])}
                    createPlan={() => {
                      if (scope?.kind !== "project") throw clientError("CONTRACT_INVALID");
                      const request = prepareRecommendationSubmission(
                        scope.projectId,
                        value,
                        reason,
                        snapshot,
                      );
                      const { commandId, idempotencyKey } = request.envelope;
                      return {
                        confirmationId: "confirm-" + commandId,
                        operationId: request.branch,
                        scope,
                        request,
                        targets: [asContractReference(value.recommendationCandidateRef)],
                        inputVersions: [
                          value.responseRecommendationRef.reference,
                          value.recommendationCandidateRef.reference,
                          ...(adopt && snapshot ? [snapshot.reference] : []),
                        ],
                        expectedFacts: [adopt ? "approval.decided" : "approval.submitted"],
                        externalEffects: [impact],
                        impact: "standard",
                        commandId,
                        idempotencyKey,
                        summary: {
                          action: label,
                          target: "当前处置建议",
                          impact,
                        },
                      };
                    }}
                    submit={receipt.submit}
                    onSucceeded={receipt.onSucceeded}
                  />
                </Card>
              )}
            <Card title="追溯与重放" style={{ marginTop: 16 }}>
              <p className="ar-note">以下为建议、政策与人工决定的精确引用，供审计核对。</p>
              <TechnicalDetails
                items={[
                  {
                    label: "处置建议",
                    value: `${value.responseRecommendationRef.reference.entityId} · ${value.responseRecommendationRef.reference.versionId}`,
                  },
                  {
                    label: "所属任务",
                    value: `${value.taskRef.reference.entityId} · ${value.taskRef.reference.versionId}`,
                  },
                  {
                    label: "生成策略",
                    value: `${value.generationPolicyRef.entityId} · ${value.generationPolicyRef.versionId}`,
                  },
                  {
                    label: "验证策略",
                    value: `${value.validationPolicyRef.entityId} · ${value.validationPolicyRef.versionId}`,
                  },
                  ...value.measureReleaseRefs.map((ref, index) => ({
                    label: `措施发布 ${index + 1}`,
                    value: `${ref.kind} · ${ref.reference.entityId} · ${ref.reference.versionId}`,
                  })),
                  ...body.implementationOrder.map((measureId, index) => ({
                    label: `第 ${index + 1} 步措施`,
                    value: measureId,
                  })),
                  ...body.targetIndicators.map((target, index) => ({
                    label: `目标指标 ${index + 1}`,
                    value: target.indicatorItem,
                  })),
                  ...value.validationResults.flatMap((check, index) => [
                    { label: `校验 ${index + 1}`, value: check.checkId },
                    ...(check.reasonCode === undefined
                      ? []
                      : [{ label: `校验 ${index + 1} 原因码`, value: check.reasonCode }]),
                  ]),
                  ...(value.decision.kind === "failed"
                    ? [{ label: "决定来源错误", value: value.decision.errorCode }]
                    : value.decision.decision === undefined
                      ? []
                      : [
                          {
                            label: "人工决定",
                            value: `${value.decision.decision.decisionRef.reference.entityId} · ${value.decision.decision.decisionRef.reference.versionId}`,
                          },
                          { label: "决定操作者", value: value.decision.decision.actorId },
                          { label: "决定原因码", value: value.decision.decision.reasonCode },
                          ...(value.decision.decision.forecastRunRef === undefined
                            ? []
                            : [
                                {
                                  label: "预测运行",
                                  value: `${value.decision.decision.forecastRunRef.reference.entityId} · ${value.decision.decision.forecastRunRef.reference.versionId}`,
                                },
                              ]),
                        ]),
                ]}
              />
            </Card>
          </>
        );
      }}
    </PageStateView>
  );
}
