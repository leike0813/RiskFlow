import { useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  APPROVAL_POINT_COMMAND_BRANCHES_V1,
  APPROVAL_POINT_REVIEW_TYPE_V1,
  approvalWaitingRefV1,
  CalibrationChangeSummaryV1Schema,
  isUnitScopedCommandBranchV1,
  requiredActionsForBranchV1,
  type ApprovalSubmissionDetailV1,
  type ApprovalSubmissionRefV1,
  type ModuleBranchV1,
} from "@riskflow/contracts/ports";
import type { ApprovalPointV1 } from "@riskflow/contracts/vocabulary";
import { Card } from "../components/Card";
import { ConfirmButton, useProjectConfirmationScope } from "../components/ConfirmButton";
import { PageStateView } from "../components/PageStateView";
import { StatusTag } from "../components/StatusTag";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { formatLocalDateTimeV1 } from "../components/HistoryBatchList";
import { usePageQuery, useProjectPath, type PageState } from "../api/engineering";
import { clientError, prepareCommand, type PreparedCommandV1 } from "../api/client";
import { availabilityFromBusiness } from "../shared/actions.js";
import { pages, objectPath } from "../app/pageAddressTable";
import type { CommandConfirmationPlanV1 } from "../shared/confirmation.js";
import {
  asContractReference,
  readCalibrationSuggestion,
  readIdentificationRun,
  readApprovalDetail,
  sendApproval,
  type CalibrationView,
  type IdentificationReviewCandidateView,
  type KindRef,
} from "../api/operations";
import { useResponseReceipt } from "./assessmentResponseShared";
import { ResponseMonitoringPicker } from "./ResponseExecutionSection";
import { AssessmentScoringReview } from "./AssessmentScoringReview";
import { calibrationOperationSummary } from "./ResponseCalibrationSection";
import { ResponseRecordLink, UnitLabel } from "./responseShared";
import "./ReviewDetailPage.css";

type IdentificationReviewDetailView = {
  readonly revisedCandidateRefs: readonly KindRef[];
  readonly reviewCandidates?: readonly IdentificationReviewCandidateView[] | undefined;
  readonly reviewCandidateReadState?: PageState<unknown>["kind"];
};

export const approvalLabels = {
  "identification-acceptance": "识别验收",
  "scoring-acceptance": "指标评分",
  "response-adoption": "处置建议",
  "calibration-approval": "校准建议",
};

const targetKindLabels: Record<string, string> = {
  "identification-group": "识别候选分组",
  "assessment-record": "风险评估记录",
  "recommendation-candidate": "处置建议候选",
  "calibration-suggestion": "校准建议",
};

export const approvalTargetLabel = (ref: ApprovalSubmissionRefV1) =>
  targetKindLabels[ref.targetRef.kind] ?? approvalLabels[ref.approvalPoint];

export const approvalPointEffect: Record<ApprovalPointV1, string> = {
  "identification-acceptance": "阻塞识别入账生效",
  "scoring-acceptance": "阻塞评估定级生效",
  "response-adoption": "单独逐项采纳 · 不参与批量",
  "calibration-approval": "批准生成未发布草案",
};

export const approvalPointConsequence: Record<ApprovalPointV1, string> = {
  "identification-acceptance": "通过后识别候选可按原结果登记；退回只回到本次提交处理。",
  "scoring-acceptance": "通过后评分定级生效；退回需补充或修订依据。",
  "response-adoption": "采纳后生成正式处置建议，不自动执行。",
  "calibration-approval": "批准只生成未发布校准草案，不直接改变现行配置。",
};
const statusLabels = {
  submitted: "待决定",
  approved: "已批准",
  returned: "已退回",
  superseded: "已被取代",
  withdrawn: "已撤回",
};
const decisionLabels: Record<string, string> = {
  "approve-unchanged": "按原结果通过",
  "approve-revised-candidate": "修正并通过",
  "confirm-merge": "确认合并",
  "keep-separate": "保持分立",
  reject: "拒绝",
  "return-upstream": "退回上游",
  "approve-candidate": "接受评分",
  "return-for-revision": "退回修订",
  "submit-revised-candidate": "采纳建议",
  "approve-draft-creation": "批准生成草案",
  withdraw: "撤回提交",
  resubmit: "修改理由并重提",
};
const options = {
  "identification-acceptance": [
    "approve-unchanged",
    "approve-revised-candidate",
    "confirm-merge",
    "keep-separate",
    "reject",
    "return-upstream",
  ],
  "scoring-acceptance": ["approve-candidate", "return-for-revision"],
  "response-adoption": ["submit-revised-candidate", "reject", "return-upstream"],
  "calibration-approval": ["approve-draft-creation", "reject", "return-for-revision"],
};

const isReturn = (kind: string) => kind === "reject" || kind.startsWith("return-");
const branchFor = (ref: ApprovalSubmissionRefV1, kind: string) => {
  const branches = APPROVAL_POINT_COMMAND_BRANCHES_V1[ref.approvalPoint];
  return kind === "resubmit"
    ? branches.resubmit
    : kind === "withdraw"
      ? branches.withdraw
      : isReturn(kind)
        ? branches.return
        : branches.approve;
};

export const canSubmitApproval = (detail: ApprovalSubmissionDetailV1, branch: ModuleBranchV1) =>
  (!isUnitScopedCommandBranchV1(branch) || detail.unit !== undefined) &&
  detail.actions.some((action) => action.branch === branch && action.availability === "allowed");

export function prepareApproval(
  detail: ApprovalSubmissionDetailV1,
  kind: string,
  reason: string,
  revision?: KindRef,
  snapshot?: KindRef | null,
) {
  const { approvalSubmissionRef: ref, unit } = detail;
  const branch = branchFor(ref, kind);
  if (
    detail.status !== (kind === "resubmit" ? "withdrawn" : "submitted") ||
    (kind === "resubmit" && (!reason.trim() || reason.trim() === detail.submissionReason)) ||
    !canSubmitApproval(detail, branch) ||
    (kind !== "withdraw" && kind !== "resubmit" && !options[ref.approvalPoint].includes(kind)) ||
    (isReturn(kind) && !reason.trim())
  )
    throw clientError("CONTRACT_INVALID");
  const revisedCandidateRef =
    kind === "submit-revised-candidate"
      ? ref.targetRef
      : kind === "approve-revised-candidate"
        ? revision
        : undefined;
  if (
    (kind === "submit-revised-candidate" &&
      revisedCandidateRef?.kind !== "recommendation-candidate") ||
    (kind === "approve-revised-candidate" &&
      revisedCandidateRef?.kind !== "identification-candidate-set")
  )
    throw clientError("CONTRACT_INVALID");
  return prepareCommand({
    projectId: detail.projectId,
    branch,
    ...(unit && isUnitScopedCommandBranchV1(branch) ? { unit } : {}),
    payload: {
      approvalSubmissionRef: ref,
      ...(kind === "submit-revised-candidate" && snapshot
        ? { preActionMonitoringSnapshotRef: snapshot }
        : {}),
      ...(reason.trim() ? { reason: reason.trim() } : {}),
      ...(kind === "withdraw"
        ? {}
        : kind === "resubmit"
          ? { targetRef: ref.targetRef }
          : {
              targetRef: ref.targetRef,
              decision: {
                reviewType: APPROVAL_POINT_REVIEW_TYPE_V1[ref.approvalPoint],
                kind,
                ...(revisedCandidateRef ? { revisedCandidateRef } : {}),
              },
            }),
    },
  });
}

const permission = (branch: ModuleBranchV1) =>
  ({ kind: "business", actions: requiredActionsForBranchV1(branch) }) as const;
const actionAvailability = (detail: ApprovalSubmissionDetailV1, branch: ModuleBranchV1) => {
  const action = detail.actions.find((item) => item.branch === branch);
  return availabilityFromBusiness(
    action?.availability ?? "hidden",
    permission(branch),
    action?.reasonCode,
  );
};

type BodyProps = { detail: ApprovalSubmissionDetailV1; onDecided: () => void; readOnly?: boolean };

export function ApprovalPanel({
  detail,
  onDecided,
  revisions = [],
  readOnly = false,
}: BodyProps & { revisions?: readonly KindRef[] }) {
  const navigate = useNavigate();
  const path = useProjectPath();
  const [reason, setReason] = useState("");
  const [snapshot, setSnapshot] = useState<KindRef | null>(null);
  const [index, setIndex] = useState(0);
  const [calibrationIssue, setCalibrationIssue] = useState<KindRef>();
  const scope = useProjectConfirmationScope();
  const ref = detail.approvalSubmissionRef;
  const revision = revisions[index];
  const withdrawn = detail.status === "withdrawn";
  const actionLabel = (kind: string) =>
    ref.approvalPoint === "scoring-acceptance" && kind === "return-for-revision"
      ? "退回补资料"
      : decisionLabels[kind]!;
  const receipt = useResponseReceipt(
    JSON.stringify([detail.projectId, ref]),
    (request) => sendApproval(request, setCalibrationIssue),
    (resultRef) => {
      if (withdrawn && resultRef.kind === "approval-submission") {
        const { entityId, versionId } = resultRef.reference;
        navigate(
          path(
            objectPath(pages.F1.path + pages.F1.children[0].suffix, entityId) +
              "?version=" +
              encodeURIComponent(versionId),
          ),
        );
      } else onDecided();
    },
  );
  if (readOnly || (!withdrawn && detail.status !== "submitted")) return null;
  const actions = (withdrawn ? ["resubmit"] : [...options[ref.approvalPoint], "withdraw"]).filter(
    (kind) =>
      (kind !== "approve-revised-candidate" || revision) &&
      (kind !== "submit-revised-candidate" || ref.targetRef.kind === "recommendation-candidate") &&
      canSubmitApproval(detail, branchFor(ref, kind)),
  );
  if (!actions.length) return <p className="rv-muted">当前仅可查看这项提交。</p>;
  const plan = (kind: string): CommandConfirmationPlanV1<PreparedCommandV1> => {
    if (scope?.kind !== "project" || scope.projectId !== detail.projectId)
      throw clientError("CONTRACT_INVALID");
    const request = prepareApproval(detail, kind, reason, revision, snapshot);
    const { commandId, idempotencyKey } = request.envelope;
    const impact = withdrawn
      ? "保留已撤回记录，以新理由提交同一份材料"
      : kind === "withdraw"
        ? "该提交将退出决定队列"
        : kind === "approve-draft-creation"
          ? "创建未发布的校准草案"
          : ref.approvalPoint === "calibration-approval"
            ? "保存校准决定并登记处理结果"
            : "决定将写入审计记录，提交后不可撤销";
    return {
      confirmationId: "confirm-" + commandId,
      operationId: request.branch,
      scope,
      targets: [asContractReference({ kind: ref.kind, reference: ref.reference })],
      inputVersions: [
        ref.reference,
        ref.targetRef.reference,
        ...(kind === "submit-revised-candidate" && snapshot ? [snapshot.reference] : []),
        ...(kind === "approve-revised-candidate" && revision ? [revision.reference] : []),
      ],
      expectedFacts: [
        withdrawn
          ? "approval.submitted"
          : kind === "withdraw"
            ? "approval.withdrawn"
            : "approval.decided",
      ],
      externalEffects: [impact],
      impact: "standard",
      summary: { action: actionLabel(kind), target: approvalLabels[ref.approvalPoint], impact },
      commandId,
      idempotencyKey,
      request,
    };
  };
  if (receipt.notice) return receipt.notice;
  if (calibrationIssue)
    return (
      <p role="alert">
        校准决定已保存，后续登记未完成。请到
        <ResponseRecordLink recordRef={calibrationIssue}>校准详情</ResponseRecordLink>继续。
      </p>
    );
  return (
    <Card title="处理提交">
      {actions.includes("approve-revised-candidate") && (
        <label className="rv-form-field">
          <span>修正候选</span>
          <select value={index} onChange={(event) => setIndex(Number(event.target.value))}>
            {revisions.map((item, i) => (
              <option key={i} value={i}>
                候选 {i + 1} · {item.reference.versionId}
              </option>
            ))}
          </select>
        </label>
      )}
      {actions.includes("submit-revised-candidate") && (
        <ResponseMonitoringPicker label="执行前监测" value={snapshot} onChange={setSnapshot} />
      )}
      <label className="rv-form-field">
        <span>{withdrawn ? "新的提交理由" : "理由（退回或拒绝时必填）"}</span>
        <textarea
          maxLength={4000}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </label>
      <ul className="rv-decision-list">
        {actions.map((kind) => {
          const branch = branchFor(ref, kind);
          return (
            <li key={kind} className="rv-decision-item" data-review-decision={kind}>
              <ConfirmButton
                label={actionLabel(kind)}
                scope={scope}
                requiredPermission={permission(branch)}
                availability={
                  (isReturn(kind) && !reason.trim()) ||
                  (withdrawn && (!reason.trim() || reason.trim() === detail.submissionReason))
                    ? { kind: "unavailable", reason: "context-incomplete" }
                    : actionAvailability(detail, branch)
                }
                intentRevision={JSON.stringify([ref, reason, revision, snapshot])}
                createPlan={() => plan(kind)}
                submit={receipt.submit}
                onSucceeded={receipt.onSucceeded}
              />
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

export function IdentificationCandidateSection({
  detail,
}: {
  readonly detail: IdentificationReviewDetailView;
}) {
  const candidateBodyState =
    detail.reviewCandidates !== undefined && detail.reviewCandidates.length > 0
      ? "ready"
      : detail.reviewCandidateReadState === "loading" || detail.reviewCandidateReadState === "idle"
        ? "loading"
        : detail.reviewCandidateReadState === "error"
          ? "error"
          : detail.reviewCandidateReadState === "forbidden"
            ? "forbidden"
            : detail.reviewCandidates === undefined
              ? "unavailable"
              : "empty";
  return (
    <Card title="识别候选与证据">
      <div
        data-review-candidates="true"
        data-review-candidates-state={detail.revisedCandidateRefs.length === 0 ? "empty" : "ready"}
      >
        {detail.revisedCandidateRefs.length === 0 ? (
          <p className="rv-muted">当前没有可用的修正候选。</p>
        ) : (
          <ul className="rv-candidate-refs">
            {detail.revisedCandidateRefs.map((candidateRef, index) => (
              <li
                key={`${candidateRef.kind}:${candidateRef.reference.entityId}:${candidateRef.reference.versionId}`}
                data-identification-candidate={candidateRef.reference.entityId}
              >
                修正候选 {index + 1}
              </li>
            ))}
          </ul>
        )}
        <TechnicalDetails
          items={detail.revisedCandidateRefs.map((candidateRef, index) => ({
            label: `修正候选 ${index + 1}`,
            value: `${candidateRef.reference.entityId}@${candidateRef.reference.versionId}`,
          }))}
        />
        <div data-review-candidate-body-state={candidateBodyState}>
          {candidateBodyState === "ready" ? (
            <div data-review-candidate-bodies="true">
              {detail.reviewCandidates?.map((candidate, index) => {
                const reference = candidate.candidateRef.reference;
                return (
                  <article
                    key={`${candidate.candidateRef.kind}:${reference.entityId}:${reference.versionId}`}
                    className="rv-candidate-card"
                    data-identification-candidate-body={reference.entityId}
                  >
                    <h4>{`候选 ${index + 1}`}</h4>
                    <dl className="rv-field-grid">
                      <div className="rv-field">
                        <dt>风险源</dt>
                        <dd>{candidate.output.riskSource}</dd>
                      </div>
                      <div className="rv-field">
                        <dt>风险因素</dt>
                        <dd>{candidate.output.riskFactor}</dd>
                      </div>
                      <div className="rv-field">
                        <dt>风险事件</dt>
                        <dd>{candidate.output.riskEvent}</dd>
                      </div>
                      <div className="rv-field">
                        <dt>风险要素关系</dt>
                        <dd>
                          {candidate.output.riskElementRelations.length === 0 ? (
                            <span className="rv-muted">未登记</span>
                          ) : (
                            <ul className="rv-candidate-refs">
                              {candidate.output.riskElementRelations.map(
                                (relation, relationIndex) => (
                                  <li key={`${relationIndex}:${relation.sourceElement}`}>
                                    <span className="mono">{relation.sourceElement}</span> —
                                    {relation.relation}→{" "}
                                    <span className="mono">{relation.targetElement}</span>
                                  </li>
                                ),
                              )}
                            </ul>
                          )}
                        </dd>
                      </div>
                      <div className="rv-field">
                        <dt>机理证据定位</dt>
                        <dd className="mono">{candidate.output.evidenceLocator.sourceSegmentId}</dd>
                      </div>
                      {candidate.output.siteEvidenceLocator && (
                        <div className="rv-field">
                          <dt>现场证据定位</dt>
                          <dd className="mono">
                            {candidate.output.siteEvidenceLocator.sourceSegmentId}
                          </dd>
                        </div>
                      )}
                      <div className="rv-field">
                        <dt>模型置信度</dt>
                        <dd className="mono">{candidate.output.modelConfidence.toFixed(2)}</dd>
                      </div>
                    </dl>
                    <TechnicalDetails
                      items={[
                        {
                          label: `候选 ${index + 1} 引用`,
                          value: `${reference.entityId}@${reference.versionId}`,
                        },
                        { label: `候选 ${index + 1} 标识`, value: candidate.candidateId },
                        {
                          label: `候选 ${index + 1} 版本`,
                          value: String(candidate.candidateVersion),
                        },
                        { label: `候选 ${index + 1} 工序节点`, value: candidate.nodeId },
                      ]}
                    />
                  </article>
                );
              })}
            </div>
          ) : (
            <p className="rv-muted">
              {candidateBodyState === "loading"
                ? "候选正文读取中…"
                : candidateBodyState === "error"
                  ? "候选正文读取失败，当前不能核对候选内容。"
                  : candidateBodyState === "forbidden"
                    ? "当前角色无权读取候选正文。"
                    : candidateBodyState === "empty"
                      ? "该复核任务目标没有可读取的候选正文。"
                      : "候选正文当前不可得，只能核对已登记的候选引用。"}
            </p>
          )}
        </div>
      </div>
    </Card>
  );
}

/**
 * 校准建议明细：只读列表。
 * 逐项结果不构成部分接受——人工决定始终是整个建议的批准生成草稿／拒绝／退回。
 */
export function CalibrationValidationList({
  validation,
}: {
  readonly validation: CalibrationView;
}) {
  return (
    <div className="rv-calibration">
      {validation.rationale && <p>{validation.rationale}</p>}
      {validation.operations.length === 0 ? (
        <p className="rv-muted">该建议没有登记确定性校验项。</p>
      ) : (
        <ul className="rv-calibration-items">
          {validation.operations.map((operation, index) => {
            const parsed = CalibrationChangeSummaryV1Schema.safeParse(operation.operation);
            const description = parsed.success
              ? calibrationOperationSummary(parsed.data).detail
              : typeof operation.operation === "string"
                ? operation.operation
                : "校验项";
            return (
              <li
                key={`${description}-${index}`}
                className="rv-calibration-item"
                data-review-calibration-item="true"
              >
                <span>{description}</span>{" "}
                <StatusTag tone={operation.valid ? "success" : "failed"}>
                  {operation.valid ? "通过" : "拒绝"}
                </StatusTag>
                {operation.reasonCode === undefined ? null : (
                  <span className="mono rv-muted">{operation.reasonCode}</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p className="rv-muted" data-review-calibration-decision="whole-suggestion">
        本次决定适用于整份建议。
      </p>
      <TechnicalDetails
        items={[{ label: "校验策略", value: validation.validationPolicyRef.versionId }]}
      />
    </div>
  );
}

/**
 * 按精确目标引用读取校准建议的逐项校验（原 `calibration-read`）。
 * 失败只在本区显示，整体三类决定仍然可用。
 */
export function CalibrationValidationPanel({ targetRef }: { readonly targetRef: KindRef }) {
  const { state } = usePageQuery<CalibrationView>(
    (projectId, signal) => readCalibrationSuggestion(projectId, targetRef, signal),
    [targetRef.kind, targetRef.reference.entityId, targetRef.reference.versionId],
  );
  return (
    <Card title="校准逐项确定性校验">
      <section
        aria-label="校准逐项确定性校验"
        data-review-calibration-validation="true"
        data-review-calibration-state={state.kind}
      >
        {state.kind === "ready" ? (
          <CalibrationValidationList validation={state.value} />
        ) : (
          <p className="rv-muted">
            {state.kind === "error"
              ? `读取逐项校验失败（${state.error.code}），整体决定仍可提交。`
              : state.kind === "forbidden"
                ? "当前角色不具备读取该建议逐项校验的权限，整体决定仍可提交。"
                : "正在读取校准逐项校验…"}
          </p>
        )}
      </section>
    </Card>
  );
}

function IdentificationBody({ detail, onDecided, readOnly }: BodyProps) {
  const { approvalSubmissionRef: ref, waitingRunRef: run } = detail;
  const { state, retry } = usePageQuery(
    async (projectId, signal) => {
      if (!run) throw clientError("CONTRACT_INVALID");
      const result = await readIdentificationRun(
        projectId,
        {
          runId: run.reference.entityId,
          ...(ref.targetRef.kind === "identification-group"
            ? { reviewGroupRef: ref.targetRef }
            : {}),
        },
        signal,
      );
      const waiting = approvalWaitingRefV1(ref);
      if (
        !result.approvalSubmissionRefs.some(
          (item) =>
            item.reference.entityId === waiting.reference.entityId &&
            item.reference.versionId === waiting.reference.versionId,
        )
      )
        throw clientError("STALE_VERSION");
      return result;
    },
    [run?.reference.entityId, ref.reference.entityId, ref.reference.versionId],
  );
  const data = state.kind === "ready" ? state.value : undefined;
  const revisions = data?.revisedCandidateRefs ?? [];
  return (
    <>
      <IdentificationCandidateSection
        detail={{
          revisedCandidateRefs: revisions,
          reviewCandidates: data?.reviewCandidates,
          reviewCandidateReadState: state.kind,
        }}
      />
      {(state.kind === "error" || state.kind === "forbidden") && (
        <button type="button" onClick={retry}>
          重试读取识别依据
        </button>
      )}
      <ApprovalPanel
        detail={detail}
        revisions={revisions}
        onDecided={onDecided}
        readOnly={readOnly ?? false}
      />
    </>
  );
}

export function ApprovalBody({ detail, onDecided, readOnly = false }: BodyProps) {
  const { approvalSubmissionRef: ref, decision } = detail;
  const statusTone =
    detail.status === "approved"
      ? "success"
      : detail.status === "returned"
        ? "failed"
        : detail.status === "submitted"
          ? "review"
          : "neutral";
  return (
    <div
      className="rv-stack"
      data-review-type={APPROVAL_POINT_REVIEW_TYPE_V1[ref.approvalPoint]}
      data-review-status={detail.status}
    >
      <Card title={approvalLabels[ref.approvalPoint]}>
        <div className="rv-summary-row">
          <StatusTag tone={statusTone}>{statusLabels[detail.status]}</StatusTag>
          <span className="rv-summary-time">{formatLocalDateTimeV1(detail.submittedAt)}</span>
        </div>
        <dl className="rv-field-grid" data-approval-summary="true">
          <div className="rv-field">
            <dt>对象类型</dt>
            <dd>{approvalTargetLabel(ref)}</dd>
          </div>
          <div className="rv-field">
            <dt>办理范围</dt>
            <dd>{detail.unit ? <UnitLabel unit={detail.unit} /> : "工程范围"}</dd>
          </div>
          <div className="rv-field">
            <dt>提交人</dt>
            <dd>{detail.submitterName ?? detail.submittedByActorId}</dd>
          </div>
          <div className="rv-field">
            <dt>提交建议或理由</dt>
            <dd>{detail.submissionReason ?? "未登记；请逐项核对对象与依据"}</dd>
          </div>
          <div className="rv-field">
            <dt>决定后果</dt>
            <dd>{approvalPointConsequence[ref.approvalPoint]}</dd>
          </div>
        </dl>
        {decision && (
          <div className="rv-reason-box">
            <strong>{decisionLabels[decision.decision.kind] ?? decision.decision.kind}</strong> ·{" "}
            {formatLocalDateTimeV1(decision.decidedAt)}
            {decision.reason ? ` · ${decision.reason}` : ""}
          </div>
        )}
        <TechnicalDetails
          items={[
            { label: "提交人", value: detail.submittedByActorId },
            {
              label: "对象",
              value: ref.targetRef.reference.entityId + " · " + ref.targetRef.reference.versionId,
            },
            ...(decision ? [{ label: "决定人", value: decision.decidedByActorId }] : []),
            { label: "审批提交", value: ref.reference.entityId + " · " + ref.reference.versionId },
            ...(detail.waitingRunRef
              ? [{ label: "等待运行", value: detail.waitingRunRef.reference.entityId }]
              : []),
            ...(decision
              ? [{ label: "审批决定", value: decision.approvalDecisionRef.reference.entityId }]
              : []),
          ]}
        />
      </Card>
      {ref.approvalPoint === "calibration-approval" && (
        <CalibrationValidationPanel targetRef={ref.targetRef} />
      )}
      {ref.approvalPoint === "scoring-acceptance" && (
        <AssessmentScoringReview
          detail={detail}
          availability={
            readOnly
              ? { kind: "unavailable", reason: "business-unavailable" }
              : actionAvailability(detail, "risk-assessment.revise-scoring")
          }
          onRevised={onDecided}
        />
      )}
      {ref.approvalPoint === "identification-acceptance" ? (
        <IdentificationBody detail={detail} onDecided={onDecided} readOnly={readOnly} />
      ) : (
        <ApprovalPanel detail={detail} onDecided={onDecided} readOnly={readOnly} />
      )}
    </div>
  );
}

export default function ReviewDetailPage() {
  const { submissionId: taskId } = useParams();
  const [search] = useSearchParams();
  const allScopes = search.get("allScopes") === "1";
  const versionId = search.get("version");
  const projectPath = useProjectPath();
  const { state, retry } = usePageQuery(
    async (projectId, signal) => {
      if (!taskId || !versionId) throw clientError("CONTRACT_INVALID");
      return readApprovalDetail(projectId, { entityId: taskId, versionId }, signal);
    },
    [taskId, versionId],
  );
  return (
    <div className="page" data-review-detail="true">
      <header className="page-header">
        <h1 className="page-title">审批详情</h1>
        <Link to={projectPath(pages.F1.path + (allScopes ? "?allScopes=1" : ""))}>
          返回决定队列
        </Link>
      </header>
      <PageStateView
        state={state}
        title="审批详情"
        emptyMessage="未找到提交"
        forbiddenHint="无法读取这项提交"
        onRetry={retry}
      >
        {(detail) =>
          detail.kind === "historical-review" ? (
            <Card title="历史复核记录">
              <p>
                {detail.requestedBy} · {detail.requestedAt} ·{" "}
                {detail.status === "decided"
                  ? "已决定"
                  : detail.status === "superseded"
                    ? "已被取代"
                    : "未决定"}
              </p>
              <p>
                {detail.reviewTaskRef.targetRef.reference.entityId} ·{" "}
                {detail.reviewTaskRef.targetRef.reference.versionId}
              </p>
              {detail.decision && (
                <p>
                  {decisionLabels[detail.decision.decision.kind] ?? detail.decision.decision.kind} ·{" "}
                  {detail.decision.actorRef} · {detail.decision.decidedAt} ·{" "}
                  {detail.decision.reasonCode}
                </p>
              )}
              <TechnicalDetails
                items={[
                  {
                    label: "复核策略",
                    value:
                      detail.reviewPolicyRef.entityId + " · " + detail.reviewPolicyRef.versionId,
                  },
                  { label: "证据快照", value: JSON.stringify(detail.evidenceSnapshotRef) },
                  { label: "校验快照", value: JSON.stringify(detail.validationSnapshotRef) },
                ]}
              />
            </Card>
          ) : (
            <ApprovalBody
              key={JSON.stringify([
                detail.projectId,
                detail.approvalSubmissionRef.reference,
                detail.status,
              ])}
              detail={detail}
              onDecided={retry}
              readOnly={allScopes}
            />
          )
        }
      </PageStateView>
    </div>
  );
}
