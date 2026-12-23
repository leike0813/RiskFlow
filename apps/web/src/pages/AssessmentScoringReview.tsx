/**
 * 评分复核编辑器（IP-07）。
 *
 * 呈现冻结的评分上下文与候选：原候选的档位、分数、短依据与证据逐项可读，
 * 复核者按已发布准则改判档位与分数、确认证据与证据要求覆盖后保存修订。
 * 人工改判必须引用冻结证据；资料仍不足时退回补充资料。
 *
 * 保存走既有确认控件：命令在打开确认这一刻定型，用户确认后才发出；
 * 取消确认不写任何业务事实。改判即为决定。
 */
import type { ApprovalSubmissionDetailV1 } from "@riskflow/contracts/ports";
import { useMemo, useState } from "react";

import { Card } from "../components/Card";
import { ConfirmButton, useProjectConfirmationScope } from "../components/ConfirmButton";
import { PageStateView } from "../components/PageStateView";
import { StatusTag } from "../components/StatusTag";
import { usePageQuery } from "../api/engineering";
import { formatLocalDateTimeV1 } from "../components/HistoryBatchList";
import "./assessment-response.css";
import { clientError, type PreparedCommandV1 } from "../api/client";
import { asContractReference } from "../api/operations";
import type { WebActionAvailabilityV1 } from "../shared/actions";
import type { CommandConfirmationPlanV1 } from "../shared/confirmation";
import {
  ASSESSMENT_SCORING_REVISION_BRANCH,
  buildScoringRevision,
  prepareScoringRevision,
  readAssessmentScoringReview,
  scoringEvidenceIds,
  sendScoringRevision,
  type AssessmentScoringReviewView,
  type ScoringCandidateItemView,
  type ScoringContextView,
  type ScoringIndicatorView,
  type ScoringItemDraft,
} from "../api/assessmentScoring";

export interface AssessmentScoringReviewProps {
  readonly detail: ApprovalSubmissionDetailV1;
  readonly availability: WebActionAvailabilityV1;
  readonly actions: (scored: boolean) => React.ReactNode;
  readonly onRevised: () => void;
}

/** 草稿初值来自候选事实；证据要求覆盖不预选，由复核者逐项确认。 */
const initialDrafts = (
  review: AssessmentScoringReviewView,
): Readonly<Record<string, ScoringItemDraft>> => {
  const drafts: Record<string, ScoringItemDraft> = {};
  for (const indicator of review.context.indicators) {
    const item = review.candidate.items.find(
      (candidate) => candidate.indicatorId === indicator.indicatorId,
    );
    if (item === undefined) continue;
    drafts[indicator.indicatorId] = {
      levelId: item.status === "scored" ? (item.levelId ?? "") : "",
      baseScore:
        item.status === "scored" && item.baseScore !== undefined ? String(item.baseScore) : "",
      judgedValue:
        item.status === "scored" && typeof item.judgedValue === "number"
          ? String(item.judgedValue)
          : "",
      reason: item.status === "scored" ? item.reason : "",
      evidenceIds: scoringEvidenceIds(item.evidenceReferences, review.context),
      coveredRequirements: [],
    };
  }
  return drafts;
};

export function AssessmentScoringReview({
  detail,
  availability,
  onRevised,
  actions,
}: AssessmentScoringReviewProps) {
  const candidateRef = detail.approvalSubmissionRef.targetRef.reference;
  const { state, retry } = usePageQuery(
    (projectId, signal) => readAssessmentScoringReview(projectId, { candidateRef }, signal),
    [candidateRef.entityId, candidateRef.versionId],
  );
  return (
    <div data-assessment-scoring-review="true" data-assessment-scoring-state={state.kind}>
      <PageStateView
        state={state}
        title="评分候选与依据"
        emptyMessage="暂无评分候选"
        forbiddenHint="无法读取评分候选，请确认访问范围或返回复核队列。"
        onRetry={retry}
      >
        {(review) => (
          <>
            <Card title="评分候选与依据">
              {detail.status === "submitted" && detail.unit && availability.kind === "allowed" ? (
                <ScoringReviewForm
                  detail={detail}
                  key={review.candidateRef.entityId + "@" + review.candidateRef.versionId}
                  review={review}
                  availability={availability}
                  onRevised={onRevised}
                />
              ) : (
                <ScoringCandidateTable context={review.context} candidate={review.candidate} />
              )}
            </Card>
            {actions(
              review.context.indicators.length > 0 &&
                review.context.indicators.every((indicator) =>
                  review.candidate.items.some(
                    (item) =>
                      item.indicatorId === indicator.indicatorId && item.status === "scored",
                  ),
                ),
            )}
          </>
        )}
      </PageStateView>
    </div>
  );
}

export function ScoringReviewForm({
  detail,
  review,
  availability,
  onRevised,
}: {
  readonly review: AssessmentScoringReviewView;
  readonly detail: ApprovalSubmissionDetailV1;
  readonly availability: WebActionAvailabilityV1;
  readonly onRevised: () => void;
}) {
  const [drafts, setDrafts] = useState<Readonly<Record<string, ScoringItemDraft>>>(() =>
    initialDrafts(review),
  );
  const scope = useProjectConfirmationScope();
  const revision = useMemo(
    () => buildScoringRevision({ context: review.context, candidate: review.candidate, drafts }),
    [review, drafts],
  );
  // 草稿变化即让已打开的确认失效：确认过的载荷必须与当前编辑内容一致。
  const intentRevision = useMemo(() => JSON.stringify(drafts), [drafts]);

  const update = (indicatorId: string, patch: Partial<ScoringItemDraft>): void => {
    setDrafts((previous) => {
      const current = previous[indicatorId];
      if (current === undefined) return previous;
      return { ...previous, [indicatorId]: { ...current, ...patch } };
    });
  };

  const createPlan = (): CommandConfirmationPlanV1<PreparedCommandV1> => {
    // 请求在打开确认这一刻定型：命令身份、幂等键与修订载荷此后不再重算。
    if (scope === undefined || scope.kind !== "project" || scope.projectId !== detail.projectId)
      throw clientError("CONTRACT_INVALID");
    const planned = buildScoringRevision({
      context: review.context,
      candidate: review.candidate,
      drafts,
    });
    if (!planned.ok) throw clientError("CONTRACT_INVALID");
    const request = prepareScoringRevision({
      detail,
      items: planned.items,
    });
    return {
      confirmationId: `confirm-${request.envelope.commandId}`,
      operationId: ASSESSMENT_SCORING_REVISION_BRANCH,
      scope,
      targets: [
        asContractReference({
          kind: "content-artifact",
          reference: {
            entityId: review.candidateRef.entityId,
            versionId: review.candidateRef.versionId,
          },
        }),
      ],
      inputVersions: [
        { entityId: review.contextRef.entityId, versionId: review.contextRef.versionId },
        { entityId: review.candidateRef.entityId, versionId: review.candidateRef.versionId },
      ],
      expectedFacts: ["assessment-scoring:v1"],
      externalEffects: ["改判后立即冻结评分并登记审批决定"],
      impact: "standard",
      summary: {
        action: "确认改判",
        target: "评分候选",
        impact: `修订 ${planned.items.length} 个指标的评分`,
      },
      commandId: request.envelope.commandId,
      idempotencyKey: request.envelope.idempotencyKey,
      request,
    };
  };

  const submit = async (
    confirmation: CommandConfirmationPlanV1<PreparedCommandV1>,
  ): Promise<{
    readonly kind: "reference";
    readonly resultRef: ReturnType<typeof asContractReference>;
  }> => {
    return { kind: "reference", resultRef: await sendScoringRevision(confirmation.request) };
  };

  return (
    <div className="rv-stack">
      <div className="rf-review-split" data-scoring-review-split="true">
        <section className="rf-review-pane" aria-label="冻结原候选对照">
          <h4 className="rf-review-pane-title">冻结原候选（只读对照）</h4>
          <div className="ar-table-scroll" role="region" aria-label="原候选评分表" tabIndex={0}>
            <ScoringCandidateTable context={review.context} candidate={review.candidate} />
          </div>
        </section>
        <section className="rf-review-pane" aria-label="逐项改判草稿">
          <h4 className="rf-review-pane-title">逐项改判表单</h4>
          {review.context.indicators.map((indicator) => (
            <ScoringItemEditor
              key={indicator.indicatorId}
              indicator={indicator}
              item={review.candidate.items.find(
                (candidate) => candidate.indicatorId === indicator.indicatorId,
              )}
              context={review.context}
              draft={drafts[indicator.indicatorId]}
              onChange={(patch) => update(indicator.indicatorId, patch)}
            />
          ))}
        </section>
      </div>
      <div data-scoring-revision="true">
        {revision.issues.length > 0 && (
          <ul className="rv-outcomes">
            {revision.issues.map((issue) => (
              <li key={issue.indicatorId} className="rv-fail">
                {(review.context.indicators.find((item) => item.indicatorId === issue.indicatorId)
                  ?.name ?? "评分") +
                  "：" +
                  issue.message}
              </li>
            ))}
          </ul>
        )}
        {revision.items.length === 0 && revision.issues.length === 0 && (
          <p className="rv-muted">
            {review.candidate.items.some((item) => item.status !== "scored")
              ? "部分指标缺少证据。可依据已有证据改判，仍无法评分时请填写理由，退回补资料。"
              : "请核对各项依据。接受评分将采用原候选，改判时须选择相应证据。"}
          </p>
        )}
        {revision.ok ? (
          <ConfirmButton
            label="确认改判"
            availability={availability}
            requiredPermission={{ kind: "business", actions: ["accept-or-revise-scoring"] }}
            scope={scope}
            intentRevision={intentRevision}
            createPlan={createPlan}
            submit={submit}
            onSucceeded={onRevised}
          />
        ) : (
          <button type="button" className="rv-btn" disabled>
            确认改判
          </button>
        )}
      </div>
    </div>
  );
}

/** 原候选只读呈现：档位、分数、短依据与候选声称覆盖的证据要求。 */
function ScoringCandidateTable({
  context,
  candidate,
}: {
  readonly context: ScoringContextView;
  readonly candidate: AssessmentScoringReviewView["candidate"];
}) {
  return (
    <table className="data-table" data-scoring-candidate-table="true">
      <thead>
        <tr>
          <th>指标</th>
          <th>状态</th>
          <th>档位</th>
          <th>分数</th>
          <th>候选依据</th>
          <th>覆盖证据</th>
        </tr>
      </thead>
      <tbody>
        {context.indicators.map((indicator) => {
          const item = candidate.items.find(
            (candidateItem) => candidateItem.indicatorId === indicator.indicatorId,
          );
          return (
            <tr key={indicator.indicatorId} data-scoring-candidate-row={indicator.indicatorId}>
              <td>{indicator.name}</td>
              <td>
                <StatusTag tone={item?.status === "scored" ? "success" : "warn"}>
                  {item?.status === "scored" ? "已评分" : "缺证据"}
                </StatusTag>
              </td>
              <td>
                {item?.status === "scored"
                  ? (indicator.rubric.levels.find((level) => level.levelId === item.levelId)
                      ?.description ?? "—")
                  : "—"}
              </td>
              <td className="mono">{item?.status === "scored" ? (item.baseScore ?? "—") : "—"}</td>
              <td>{item?.reason ?? "—"}</td>
              <td className="mono">{item ? `${item.evidenceReferences.length} 条` : "—"}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function ScoringItemEditor({
  indicator,
  item,
  context,
  draft,
  onChange,
}: {
  readonly indicator: ScoringIndicatorView;
  readonly item: ScoringCandidateItemView | undefined;
  readonly context: ScoringContextView;
  readonly draft: ScoringItemDraft | undefined;
  readonly onChange: (patch: Partial<ScoringItemDraft>) => void;
}) {
  const rubric = indicator.rubric;
  const allowedEvidenceIds =
    indicator.conservativeEvidence === undefined
      ? []
      : scoringEvidenceIds(indicator.conservativeEvidence, context);
  const level =
    draft === undefined ? undefined : rubric.levels.find((item) => item.levelId === draft.levelId);
  const estimationAllowed = rubric.allowNumericEstimation && indicator.valueKind === "numeric";

  return (
    <fieldset className="rv-candidates rf-model-card" data-scoring-item={indicator.indicatorId}>
      <legend>{indicator.name}</legend>
      <p className="rv-muted">{rubric.instruction}</p>
      {item === undefined ? (
        <p className="rv-muted">候选缺少该指标，无法复核。</p>
      ) : context.evidence.length === 0 ? (
        <p className="rv-chip-note" data-scoring-insufficient="true">
          {"当前没有可引用的评分证据，请补充资料后重新评估，或使用「退回补资料」。候选依据：" +
            item.reason}
        </p>
      ) : draft === undefined ? null : (
        <div className="rv-field-grid">
          <div className="rv-field">
            <dt>判断档位</dt>
            <dd>
              <select
                value={draft.levelId}
                onChange={(event) => {
                  const levelId = event.target.value;
                  const picked = rubric.levels.find((option) => option.levelId === levelId);
                  onChange({
                    levelId,
                    baseScore:
                      picked && picked.minScore === picked.maxScore ? String(picked.minScore) : "",
                  });
                }}
              >
                <option value="">请选择档位</option>
                {rubric.levels.map((levelOption) => (
                  <option key={levelOption.levelId} value={levelOption.levelId}>
                    {levelOption.description}（
                    {levelOption.minScore === levelOption.maxScore
                      ? levelOption.minScore
                      : `${levelOption.minScore}～${levelOption.maxScore}`}{" "}
                    分）
                  </option>
                ))}
              </select>
            </dd>
          </div>
          <div className="rv-field">
            <dt>分数</dt>
            <dd>
              <input
                type="number"
                step="any"
                readOnly={level !== undefined && level.minScore === level.maxScore}
                value={draft.baseScore}
                min={level?.minScore}
                max={level?.maxScore}
                onChange={(event) => onChange({ baseScore: event.target.value })}
              />
            </dd>
          </div>
          {estimationAllowed ? (
            <div className="rv-field">
              <dt>{"数值估计（" + (indicator.canonicalUnit ?? "") + "）"}</dt>
              <dd>
                <input
                  type="number"
                  step="any"
                  value={draft.judgedValue}
                  onChange={(event) => onChange({ judgedValue: event.target.value })}
                />
              </dd>
            </div>
          ) : null}
          <div className="rv-field">
            <dt>改判依据</dt>
            <dd>
              <textarea
                rows={2}
                value={draft.reason}
                onChange={(event) => onChange({ reason: event.target.value })}
              />
            </dd>
          </div>
        </div>
      )}
      {item === undefined || draft === undefined ? null : (
        <div className="rv-chips">
          <span className="rv-muted">证据选择</span>
          {(indicator.conservativeEvidence === undefined
            ? context.evidence
            : context.evidence.filter((evidence) =>
                allowedEvidenceIds.includes(evidence.evidenceId),
              )
          ).map((evidence) => (
            <label key={evidence.evidenceId} className="rv-chip">
              <input
                type="checkbox"
                checked={draft.evidenceIds.includes(evidence.evidenceId)}
                onChange={(event) =>
                  onChange({
                    evidenceIds: event.target.checked
                      ? [...draft.evidenceIds, evidence.evidenceId]
                      : draft.evidenceIds.filter((id) => id !== evidence.evidenceId),
                  })
                }
              />
              <span>
                {indicator.conservativeEvidence ? observationText(evidence.text) : evidence.text}
              </span>
            </label>
          ))}
        </div>
      )}
      {item === undefined || draft === undefined || !rubric.evidenceRequirements.length ? null : (
        <div className="rv-chips" data-scoring-requirements="true">
          <span className="rv-muted">证据要求覆盖（逐项确认）</span>
          {rubric.evidenceRequirements.map((requirement, index) => (
            <label key={requirement} className="rv-chip">
              <input
                type="checkbox"
                checked={draft.coveredRequirements.includes(index)}
                onChange={(event) =>
                  onChange({
                    coveredRequirements: event.target.checked
                      ? [...draft.coveredRequirements, index]
                      : draft.coveredRequirements.filter((value) => value !== index),
                  })
                }
              />
              <span>{String(index + 1) + ". " + requirement}</span>
            </label>
          ))}
        </div>
      )}
    </fieldset>
  );
}

function observationText(text: string): string {
  try {
    const observation = JSON.parse(text);
    if (
      observation?.sampleVersionRef?.kind === "monitoring-sample-version" &&
      typeof observation.value === "number" &&
      typeof observation.unit === "string" &&
      typeof observation.sampledAt === "string"
    ) {
      return `${formatLocalDateTimeV1(observation.sampledAt)} 采样 · ${observation.value} ${observation.unit}`;
    }
  } catch {
    // 同一引用也可能来自原始资料段。
  }
  return text;
}
