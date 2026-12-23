import { FrozenEvidenceLink } from "../components/EvidenceLink";
import {
  EvidenceAccessBody,
  useEvidenceAccess,
  type EvidenceTarget,
} from "../components/EvidenceDrawer";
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
import { projectPathWithSelector } from "../api/context";
import { useEngineering, usePageQuery, useProjectPath, type PageState } from "../api/engineering";
import { clientError, prepareCommand, type PreparedCommandV1 } from "../api/client";
import { availabilityFromBusiness } from "../shared/actions.js";
import { pages, objectPath } from "../app/pageAddressTable";
import type { CommandConfirmationPlanV1 } from "../shared/confirmation.js";
import {
  asContractReference,
  readCalibrationSuggestion,
  readIdentificationRun,
  readApprovalDetail,
  readApprovalSubmission,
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
  scored = false,
  revisions = [],
  candidates = [],
  readOnly = false,
}: BodyProps & {
  scored?: boolean;
  candidates?: readonly IdentificationReviewCandidateView[] | undefined;
  revisions?: readonly KindRef[];
}) {
  const navigate = useNavigate();
  const path = useProjectPath();
  const [reason, setReason] = useState("");
  const [snapshot, setSnapshot] = useState<KindRef | null>(null);
  const [index, setIndex] = useState(0);
  const [calibrationIssue, setCalibrationIssue] = useState<KindRef>();
  const scope = useProjectConfirmationScope();
  const ref = detail.approvalSubmissionRef;
  const revision = revisions[index];
  const revisionLabel = (item: KindRef, i: number) => {
    const revised = candidates
      .flatMap((c) => c.revisions ?? [])
      .find(
        (r) =>
          r.candidateSetRef.reference.entityId === item.reference.entityId &&
          r.candidateSetRef.reference.versionId === item.reference.versionId,
      );
    return revised ? "修正 " + (i + 1) + " · " + revised.output.riskEvent : "修正候选 " + (i + 1);
  };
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
      (kind !== "approve-candidate" || scored) &&
      ((kind !== "confirm-merge" && kind !== "keep-separate") || candidates.length > 1) &&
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
      summary: {
        action: actionLabel(kind),
        target:
          kind === "approve-revised-candidate" && revision
            ? revisionLabel(revision, index)
            : (candidates[0]?.output.riskEvent ?? approvalLabels[ref.approvalPoint]),
        impact,
      },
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
      {revisions.length > 1 && actions.includes("approve-revised-candidate") && (
        <label className="rv-form-field">
          <span>修正候选</span>
          <select value={index} onChange={(event) => setIndex(Number(event.target.value))}>
            {revisions.map((item, i) => (
              <option key={item.reference.versionId} value={i}>
                {revisionLabel(item, i)}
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

function CandidateSource({ target, label }: { target: EvidenceTarget; label: string }) {
  const [open, setOpen] = useState(false);
  const state = useEvidenceAccess(open ? target : null);
  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>{label}</summary>
      {open && <EvidenceAccessBody target={target} state={state} />}
    </details>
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
        {detail.revisedCandidateRefs.length > 0 && (
          <TechnicalDetails
            items={detail.revisedCandidateRefs.map((candidateRef, index) => ({
              label: `修正候选 ${index + 1}`,
              value: `${candidateRef.reference.entityId}@${candidateRef.reference.versionId}`,
            }))}
          />
        )}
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
                        <dt>模型置信度</dt>
                        <dd className="mono">{candidate.output.modelConfidence.toFixed(2)}</dd>
                      </div>
                    </dl>
                    {candidate.revisions?.map(({ candidateSetRef, output }) => {
                      const number =
                        detail.revisedCandidateRefs.findIndex(
                          (r) =>
                            r.reference.entityId === candidateSetRef.reference.entityId &&
                            r.reference.versionId === candidateSetRef.reference.versionId,
                        ) + 1;
                      const relations = (value: typeof output) =>
                        value.riskElementRelations
                          .map((r) => r.sourceElement + " —" + r.relation + "→ " + r.targetElement)
                          .join("、");
                      return (
                        <section
                          key={
                            candidateSetRef.reference.entityId +
                            "@" +
                            candidateSetRef.reference.versionId
                          }
                        >
                          <h5>
                            修正 {number} · {output.riskEvent}
                          </h5>
                          {(
                            [
                              ["风险源", candidate.output.riskSource, output.riskSource],
                              ["风险因素", candidate.output.riskFactor, output.riskFactor],
                              ["风险事件", candidate.output.riskEvent, output.riskEvent],
                              ["要素关系", relations(candidate.output), relations(output)],
                            ] as const
                          ).map(([field, before, after]) =>
                            before === after ? null : (
                              <p key={field}>
                                {field} · <del>{before}</del> → <ins>{after}</ins>
                              </p>
                            ),
                          )}
                          {candidate.output.evidenceLocator.sourceSegmentId !==
                            output.evidenceLocator.sourceSegmentId && (
                            <TechnicalDetails title="机理依据已更换">
                              <code>
                                {candidate.output.evidenceLocator.sourceSegmentId} →{" "}
                                {output.evidenceLocator.sourceSegmentId}
                              </code>
                            </TechnicalDetails>
                          )}
                        </section>
                      );
                    })}
                    {candidate.evidenceReferences?.map((evidence, i) => {
                      if (!("locator" in evidence)) return null;
                      const segmentId = evidence.locator.sourceSegmentId;
                      const label =
                        segmentId === candidate.output.evidenceLocator.sourceSegmentId
                          ? "机理依据"
                          : "现场依据";
                      return "kind" in evidence ? (
                        <div key={i}>
                          {label}
                          <FrozenEvidenceLink evidence={evidence} />
                        </div>
                      ) : (
                        <CandidateSource
                          key={i}
                          label={label}
                          target={{ segmentId, sourceVersionRef: evidence.sourceVersion }}
                        />
                      );
                    })}
                    <TechnicalDetails
                      items={[
                        {
                          label: `候选 ${index + 1} 引用`,
                          value: `${reference.entityId}@${reference.versionId}`,
                        },
                        {
                          label: "机理依据段",
                          value: candidate.output.evidenceLocator.sourceSegmentId,
                        },
                        ...(candidate.output.siteEvidenceLocator
                          ? [
                              {
                                label: "现场依据段",
                                value: candidate.output.siteEvidenceLocator.sourceSegmentId,
                              },
                            ]
                          : []),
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
      {validation.rationale && (
        <TechnicalDetails title="查看建议原文">
          <p>{validation.rationale}</p>
        </TechnicalDetails>
      )}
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
                  {operation.valid ? "规则检查通过" : "规则检查未通过"}
                </StatusTag>
                {operation.reasonCode === undefined ? null : (
                  <TechnicalDetails title="查看检查原因">
                    <code>{operation.reasonCode}</code>
                  </TechnicalDetails>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p className="rv-muted" data-review-calibration-decision="whole-suggestion">
        规则检查结果不代表已批准。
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
    <Card title="建议变更与规则检查">
      <section
        aria-label="建议变更与规则检查"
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

async function readSubmittedCandidates(
  detail: ApprovalSubmissionDetailV1,
  projectId: string,
  signal: AbortSignal,
) {
  const { approvalSubmissionRef: ref, waitingRunRef: run } = detail;
  if (!run) throw clientError("CONTRACT_INVALID");
  const result = await readIdentificationRun(
    projectId,
    {
      runId: run.reference.entityId,
      ...(ref.targetRef.kind === "identification-group" ? { reviewGroupRef: ref.targetRef } : {}),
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
}

export function RiskEventPreview({ submission }: { submission: ApprovalSubmissionRefV1 }) {
  const ref = submission.reference;
  const { state, retry } = usePageQuery(
    async (projectId, signal) => {
      const detail = await readApprovalSubmission(projectId, ref, signal);
      const run = await readSubmittedCandidates(detail, projectId, signal);
      return run.reviewCandidates?.map((c) => c.output.riskEvent).join("、");
    },
    [ref.entityId, ref.versionId],
  );
  if (state.kind === "ready") return <p>{state.value || "未登记风险事件"}</p>;
  if (state.kind === "forbidden") return <p>无权查看风险事件</p>;
  if (state.kind === "error")
    return (
      <button type="button" onClick={retry}>
        重试读取风险事件
      </button>
    );
  return <p>正在读取风险事件…</p>;
}

function IdentificationBody({ detail, onDecided, readOnly }: BodyProps) {
  const { approvalSubmissionRef: ref, waitingRunRef: run } = detail;
  const { state, retry } = usePageQuery(
    (projectId, signal) => readSubmittedCandidates(detail, projectId, signal),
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
        candidates={data?.reviewCandidates}
        onDecided={onDecided}
        readOnly={readOnly ?? false}
      />
    </>
  );
}

export function ApprovalBody({ detail, onDecided, readOnly = false }: BodyProps) {
  const { approvalSubmissionRef: ref, decision } = detail;
  const { selector } = useEngineering();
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
        {readOnly && detail.status === "submitted" && (
          <p role="status">
            全部范围仅供查看。{" "}
            {detail.actions.some((a) => canSubmitApproval(detail, a.branch)) ? (
              <Link
                to={projectPathWithSelector(
                  "/decisions/" +
                    encodeURIComponent(ref.reference.entityId) +
                    "?version=" +
                    encodeURIComponent(ref.reference.versionId),
                  {
                    ...selector,
                    spatialScopeRef: detail.unit?.businessSpatialScopeRef ?? null,
                    engineeringProcessRef: detail.unit?.engineeringProcessRef ?? null,
                  },
                )}
              >
                切换到该事项的办理范围
              </Link>
            ) : (
              "当前账号仅可查看。"
            )}
          </p>
        )}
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
            <dd>{detail.submitterName ?? "未登记姓名"}</dd>
          </div>
          <div className="rv-field">
            <dt>提交建议或理由</dt>
            <dd>{detail.submissionReason ?? "未填写"}</dd>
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
      {ref.approvalPoint === "scoring-acceptance" ? (
        <AssessmentScoringReview
          detail={detail}
          availability={
            readOnly
              ? { kind: "unavailable", reason: "business-unavailable" }
              : actionAvailability(detail, "risk-assessment.revise-scoring")
          }
          actions={(scored) => (
            <ApprovalPanel
              detail={detail}
              scored={scored}
              onDecided={onDecided}
              readOnly={readOnly}
            />
          )}
          onRevised={onDecided}
        />
      ) : ref.approvalPoint === "identification-acceptance" ? (
        <IdentificationBody detail={detail} onDecided={onDecided} readOnly={readOnly} />
      ) : (
        <ApprovalPanel detail={detail} onDecided={onDecided} readOnly={readOnly} />
      )}
    </div>
  );
}

export function HistoricalReview({
  detail,
}: {
  detail: import("@riskflow/contracts/ports").HistoricalReviewV1;
}) {
  const { decision, reviewTaskRef, reviewPolicyRef } = detail;
  const target = reviewTaskRef.targetRef.reference;
  return (
    <Card title="历史复核记录">
      <p>
        {formatLocalDateTimeV1(detail.requestedAt)} ·{" "}
        {detail.status === "decided"
          ? "已决定"
          : detail.status === "superseded"
            ? "已被取代"
            : "未决定"}
      </p>
      {decision && (
        <p>
          {decisionLabels[decision.decision.kind] ?? "已记录决定"} ·{" "}
          {formatLocalDateTimeV1(decision.decidedAt)}
        </p>
      )}
      <TechnicalDetails
        items={[
          { label: "发起人", value: detail.requestedBy },
          { label: "对象", value: target.entityId + " · " + target.versionId },
          ...(decision
            ? [
                { label: "决定人", value: decision.actorRef },
                { label: "决定类型", value: decision.decision.kind },
                { label: "原因码", value: decision.reasonCode },
              ]
            : []),
          {
            label: "复核策略",
            value: reviewPolicyRef.entityId + " · " + reviewPolicyRef.versionId,
          },
          { label: "证据快照", value: JSON.stringify(detail.evidenceSnapshotRef) },
          { label: "校验快照", value: JSON.stringify(detail.validationSnapshotRef) },
        ]}
      />
    </Card>
  );
}

export default function ReviewDetailPage() {
  const { submissionId: taskId } = useParams();
  const [search] = useSearchParams();
  const allScopes = search.get("allScopes") === "1";
  const versionId = search.get("version");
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
            <HistoricalReview detail={detail} />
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
