import { useEffect, useState } from "react";
import { Card } from "../components/Card";
import { ConfirmButton, useProjectConfirmationScope } from "../components/ConfirmButton";
import { PageStateView } from "../components/PageStateView";
import { StatusTag } from "../components/StatusTag";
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
import { FieldCard, FieldRow, VersionRefText, stateTone } from "./assessmentResponseShared";
import { readReviewTaskDetail } from "../api/agentAuditOperations";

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
          <Card title="建议登记">
            <dl>
              <FieldRow label="建议引用">
                <VersionRefText reference={value.calibrationSuggestionRef.reference} />
              </FieldRow>
              <FieldRow label="目标类型">
                <span className="mono">{value.targetKind}</span>
              </FieldRow>
              <FieldRow label="目标发布">
                <VersionRefText reference={value.targetReleaseRef.reference} />
              </FieldRow>
              <FieldRow label="冻结输入">
                <VersionRefText reference={value.inputSnapshotRef.reference} />
              </FieldRow>
              <FieldRow label="校验策略">
                <VersionRefText reference={value.validationPolicyRef} />
              </FieldRow>
              <FieldRow label="状态">
                <StatusTag tone={stateTone(value.status)}>{value.status}</StatusTag>
              </FieldRow>
              <FieldRow label="偏差记录">
                <VersionRefText reference={value.deviationRecordRef.reference} />
                <span className="ar-note"> · 版本 {value.deviationRecordVersionId}</span>
              </FieldRow>
              {value.reviewTaskRef !== undefined && (
                <FieldRow label="复核任务">
                  <VersionRefText reference={value.reviewTaskRef.reference} />
                </FieldRow>
              )}
              {value.reviewDecisionRef !== undefined && (
                <FieldRow label="复核决定">
                  <VersionRefText reference={value.reviewDecisionRef.reference} />
                </FieldRow>
              )}
              {value.candidateArtifactRef !== undefined && (
                <FieldRow label="候选工件">
                  <VersionRefText reference={value.candidateArtifactRef.reference} />
                </FieldRow>
              )}
              {value.knowledgeRevisionRef !== undefined && (
                <FieldRow label="知识修订">
                  <VersionRefText reference={value.knowledgeRevisionRef.reference} />
                  <span className="ar-note"> · 未发布草案，发布由知识治理负责</span>
                </FieldRow>
              )}
            </dl>
          </Card>

          <Card title="类型化变化摘要" style={{ marginTop: 16 }}>
            {value.operations.length === 0 ? (
              <p className="ar-note">暂无变化摘要。</p>
            ) : (
              <div
                className="ar-table-scroll"
                tabIndex={0}
                role="region"
                aria-label="校准操作与校验"
              >
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>操作</th>
                      <th>校验</th>
                      <th>原因码</th>
                    </tr>
                  </thead>
                  <tbody>
                    {value.operations.map((operation, index) => (
                      <tr key={index}>
                        <td>
                          <pre className="ar-record-body">
                            {JSON.stringify(operation.operation, null, 2)}
                          </pre>
                        </td>
                        <td>
                          <StatusTag tone={operation.valid ? "success" : "failed"}>
                            {operation.valid ? "通过" : "未通过"}
                          </StatusTag>
                        </td>
                        <td className="mono">{operation.reasonCode ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="ar-note">
              摘要只用于呈现，完整重建入口是候选工件引用；摘要不能作为写命令载荷。
            </p>
          </Card>

          <Card title="候选理由与冻结策略" style={{ marginTop: 16 }}>
            <dl>
              <FieldRow label="理由">
                {value.rationale === "" ? (
                  <span className="ar-note">暂无理由。</span>
                ) : (
                  <p>{value.rationale}</p>
                )}
              </FieldRow>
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
                  <span className="ar-ref-list">
                    <VersionRefText
                      label="模型部署"
                      reference={value.agentPolicy.modelDeploymentRef}
                    />
                    <VersionRefText
                      label="提示模板"
                      reference={value.agentPolicy.promptTemplateRef}
                    />
                    <VersionRefText label="工具策略" reference={value.agentPolicy.toolPolicyRef} />
                    <VersionRefText
                      label="预算策略"
                      reference={value.agentPolicy.budgetPolicyRef}
                    />
                  </span>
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
                          {String(task.decision.decision.kind)} ·{" "}
                          {task.decision.reviewDecisionRef.reference.entityId}@
                          {task.decision.reviewDecisionRef.reference.versionId}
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
        </>
      )}
    </PageStateView>
  );
}
