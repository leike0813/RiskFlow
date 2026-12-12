/**
 * 评分复核编辑器（IP-07）。
 *
 * 呈现冻结的评分上下文与候选：原候选的档位、分数、短依据与证据逐项可读，
 * 复核者按已发布准则改判档位与分数、确认证据与证据要求覆盖后保存修订。
 * 人工改判必须引用冻结证据；资料仍不足时退回补充资料。
 *
 * 保存走既有确认控件：命令在打开确认这一刻定型，用户确认后才发出；
 * 取消确认不写任何业务事实。修订成功后由复核决定面板批准新候选。
 */
import { useMemo, useState } from "react";

import { Card } from "../components/Card";
import { ConfirmButton, useProjectConfirmationScope } from "../components/ConfirmButton";
import { PageStateView } from "../components/PageStateView";
import { usePageQuery } from "../api/engineering";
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
  type ScoringArtifactRef,
  type ScoringCandidateItemView,
  type ScoringContextView,
  type ScoringIndicatorView,
  type ScoringItemDraft,
} from "../api/assessmentScoring";

export interface AssessmentScoringReviewProps {
  readonly contextRef: ScoringArtifactRef;
  readonly candidateRef: ScoringArtifactRef;
  /** 修订命令的可用性取服务端对该复核任务的真实判定，界面不自行放行。 */
  readonly availability: WebActionAvailabilityV1;
  /** 修订成功后把新候选引用交给复核决定面板，由它提交批准决定。 */
  readonly onRevised: (candidateRef: ScoringArtifactRef) => void;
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
  contextRef,
  candidateRef,
  availability,
  onRevised,
}: AssessmentScoringReviewProps) {
  const { state, retry } = usePageQuery(
    (projectId, signal) =>
      readAssessmentScoringReview(projectId, { contextRef, candidateRef }, signal),
    [contextRef.entityId, contextRef.versionId, candidateRef.entityId, candidateRef.versionId],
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
          <Card title="评分候选与依据">
            <ScoringReviewForm
              key={review.candidateRef.entityId + "@" + review.candidateRef.versionId}
              review={review}
              availability={availability}
              onRevised={onRevised}
            />
          </Card>
        )}
      </PageStateView>
    </div>
  );
}

export function ScoringReviewForm({
  review,
  availability,
  onRevised,
}: {
  readonly review: AssessmentScoringReviewView;
  readonly availability: WebActionAvailabilityV1;
  readonly onRevised: (candidateRef: ScoringArtifactRef) => void;
}) {
  const [drafts, setDrafts] = useState<Readonly<Record<string, ScoringItemDraft>>>(() =>
    initialDrafts(review),
  );
  const [savedRef, setSavedRef] = useState<ScoringArtifactRef | undefined>(undefined);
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
    if (scope === undefined || scope.kind !== "project") throw clientError("CONTRACT_INVALID");
    const planned = buildScoringRevision({
      context: review.context,
      candidate: review.candidate,
      drafts,
    });
    if (!planned.ok) throw clientError("CONTRACT_INVALID");
    const request = prepareScoringRevision({
      projectId: scope.projectId,
      contextRef: review.contextRef,
      candidateRef: review.candidateRef,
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
      externalEffects: ["生成新的评分候选工件；原候选保持不变，仍需在复核决定中批准"],
      impact: "standard",
      summary: {
        action: "保存评分修订",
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
    const revised = await sendScoringRevision(confirmation.request);
    setSavedRef(revised.candidateRef);
    onRevised(revised.candidateRef);
    return {
      kind: "reference" as const,
      resultRef: asContractReference({
        kind: "content-artifact",
        reference: {
          entityId: revised.candidateRef.entityId,
          versionId: revised.candidateRef.versionId,
        },
      }),
    };
  };

  return (
    <div className="rv-stack">
      <ScoringCandidateTable context={review.context} candidate={review.candidate} />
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
      <div data-scoring-revision="true">
        {revision.issues.length > 0 && (
          <ul className="rv-outcomes">
            {revision.issues.map((issue) => (
              <li key={issue.indicatorId} className="rv-fail">
                {issue.indicatorId + "：" + issue.message}
              </li>
            ))}
          </ul>
        )}
        {revision.items.length === 0 && revision.issues.length === 0 && (
          <p className="rv-muted">
            尚未改判任何指标。可接受原候选，或根据现有证据改判；资料不足时请退回补充资料。
          </p>
        )}
        {savedRef === undefined ? null : (
          <p className="rv-ok" data-scoring-revision-saved="true">
            {"已生成修订候选 " +
              savedRef.entityId +
              "@" +
              savedRef.versionId +
              "，请在下方候选中选中该修订候选后提交「批准修订评分」。"}
          </p>
        )}
        {revision.ok ? (
          <ConfirmButton
            label="保存修订候选"
            availability={availability}
            requiredPermission={{ kind: "business", actions: ["accept-or-revise-scoring"] }}
            scope={scope}
            intentRevision={intentRevision}
            createPlan={createPlan}
            submit={submit}
          />
        ) : (
          <button type="button" className="rv-btn" disabled>
            保存修订候选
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
        </tr>
      </thead>
      <tbody>
        {context.indicators.map((indicator) => {
          const item = candidate.items.find(
            (candidateItem) => candidateItem.indicatorId === indicator.indicatorId,
          );
          return (
            <tr key={indicator.indicatorId} data-scoring-candidate-row={indicator.indicatorId}>
              <td>{indicator.name + "（" + indicator.indicatorId + "）"}</td>
              <td>{item?.status === "scored" ? "已评分" : "缺证据"}</td>
              <td>{item?.status === "scored" ? (item.levelId ?? "—") : "—"}</td>
              <td className="mono">{item?.status === "scored" ? (item.baseScore ?? "—") : "—"}</td>
              <td>{item?.reason ?? "—"}</td>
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
    <fieldset className="rv-candidates" data-scoring-item={indicator.indicatorId}>
      <legend>{indicator.name + "（" + indicator.indicatorId + "）"}</legend>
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
                onChange={(event) => onChange({ levelId: event.target.value })}
              >
                <option value="">请选择档位</option>
                {rubric.levels.map((levelOption) => (
                  <option key={levelOption.levelId} value={levelOption.levelId}>
                    {levelOption.levelId +
                      "｜" +
                      levelOption.description +
                      "（" +
                      levelOption.minScore +
                      "~" +
                      levelOption.maxScore +
                      "）"}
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
              <span>{evidence.evidenceId + "：" + evidence.text}</span>
            </label>
          ))}
        </div>
      )}
      {item === undefined || draft === undefined ? null : (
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
