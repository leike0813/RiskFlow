import { useState } from "react";
import { Link } from "react-router-dom";
import {
  IdentificationGroupRefV1Schema,
  type IdentificationCandidateRevisionV1,
  type IdentificationGroupRefV1,
  type EvaluationUnitRefV1,
} from "@riskflow/contracts/ports";

import { pages } from "../../app/pageAddressTable.js";
import { ConfirmButton, useProjectConfirmationScope } from "../../components/ConfirmButton";
import { PageStateView } from "../../components/PageStateView";
import { StatusTag } from "../../components/StatusTag";
import { TechnicalDetails } from "../../components/TechnicalDetails";
import { useEngineering, usePageQuery, useProjectPath } from "../../api/engineering";
import { C09_CLIENT_V1 } from "../../api/http";
import { clientError } from "../../api/client";
import {
  prepareIdentificationCandidateCorrection,
  sendIdentificationCandidateCorrection,
} from "../../api/identificationSupplement";
import {
  readIdentificationRun,
  asContractReference,
  type IdentificationReviewCandidateView,
  type IdentificationRunDetailView,
  type KindRef,
} from "../../api/operations";
import { availabilityFromBusiness } from "../../shared/actions";
import { Card } from "../../components/Card";

const SUPPLEMENT_BRANCH = "risk-identification.supplement";
const SUPPLEMENT_PERMISSION = {
  kind: "business" as const,
  actions: ["supplement-site-facts-and-corrections" as const],
};

const refKey = (ref: KindRef): string =>
  `${ref.kind}:${ref.reference.entityId}@${ref.reference.versionId}`;

export function IdentificationCandidateCorrection({
  runRef,
  unit,
  pendingReviewGroupRefs,
  approvalSubmissionRefs = [],
  onCorrected,
}: {
  readonly runRef: KindRef;
  readonly unit: EvaluationUnitRefV1;
  readonly pendingReviewGroupRefs: readonly KindRef[];
  readonly approvalSubmissionRefs?: readonly KindRef[];
  readonly onCorrected: () => void;
}) {
  const { selector } = useEngineering();
  const projectPath = useProjectPath();
  const [groupSelection, setGroupSelection] = useState({ projectId: selector.projectId, key: "" });
  const [revisedByCandidate, setRevisedByCandidate] = useState<Record<string, KindRef>>({});
  const selectedGroup =
    groupSelection.projectId === selector.projectId
      ? pendingReviewGroupRefs.find((ref) => refKey(ref) === groupSelection.key)
      : undefined;

  return (
    <Card
      title="候选修正与重校验"
      extra={<Link to={projectPath(pages.F1.path)}>前往 F1 决定队列验收/退回</Link>}
    >
      <div className="rf-guide-bar rf-guide-bar--muted" style={{ marginBottom: 12 }}>
        <span>
          此处仅提交契约允许字段修正并生成新候选版本，不绕过 F1 审批直接写入风险记录；修正后请前往
          F1 决定队列由有权人员验收或退回。
        </span>
        {approvalSubmissionRefs.length > 0 && (
          <div className="rf-guide-bar__actions">
            {approvalSubmissionRefs.map((ref, index) => (
              <Link
                key={ref.reference.entityId}
                to={projectPath(
                  `${pages.F1.path}/${encodeURIComponent(ref.reference.entityId)}?version=${encodeURIComponent(ref.reference.versionId)}`,
                )}
              >
                打开审批提交 {index + 1}
              </Link>
            ))}
          </div>
        )}
      </div>
      {pendingReviewGroupRefs.length === 0 ? (
        <p>当前运行没有待审批组。</p>
      ) : (
        <>
          <label>
            待审批组
            <select
              value={selectedGroup === undefined ? "" : groupSelection.key}
              onChange={(event) =>
                setGroupSelection({ projectId: selector.projectId, key: event.target.value })
              }
            >
              <option value="">选择待审批组</option>
              {pendingReviewGroupRefs.map((ref, index) => (
                <option key={refKey(ref)} value={refKey(ref)}>
                  第 {index + 1} 组
                </option>
              ))}
            </select>
          </label>
          {selectedGroup === undefined ? null : (
            <CandidateGroup
              key={`${refKey(runRef)}:${refKey(selectedGroup)}`}
              runRef={runRef}
              unit={unit}
              groupRef={IdentificationGroupRefV1Schema.parse(selectedGroup)}
              revisedByCandidate={revisedByCandidate}
              onCorrected={(candidateKey, revisedRef) => {
                setRevisedByCandidate((current) => ({ ...current, [candidateKey]: revisedRef }));
                onCorrected();
              }}
            />
          )}
        </>
      )}
    </Card>
  );
}

function CandidateGroup({
  runRef,
  unit,
  groupRef,
  revisedByCandidate,
  onCorrected,
}: {
  readonly runRef: KindRef;
  readonly unit: EvaluationUnitRefV1;
  readonly groupRef: IdentificationGroupRefV1;
  readonly revisedByCandidate: Readonly<Record<string, KindRef>>;
  readonly onCorrected: (candidateKey: string, revisedRef: KindRef) => void;
}) {
  const { selector } = useEngineering();
  const { state, retry } = usePageQuery<{
    readonly detail: IdentificationRunDetailView;
    readonly canSupplement: boolean | undefined;
  }>(
    async (projectId, signal) => {
      const [detail, access] = await Promise.allSettled([
        readIdentificationRun(projectId, { runRef, reviewGroupRef: groupRef }, signal),
        C09_CLIENT_V1.readProjectAccessPresentation(projectId, signal),
      ]);
      if (detail.status === "rejected") throw detail.reason;
      return {
        detail: detail.value,
        canSupplement:
          access.status === "fulfilled"
            ? access.value.actions.includes("supplement-site-facts-and-corrections")
            : undefined,
      };
    },
    [refKey(runRef), refKey(groupRef)],
  );

  return (
    <PageStateView state={state} title="组内候选" onRetry={retry}>
      {({ detail, canSupplement }) =>
        detail.reviewCandidates === undefined || detail.reviewCandidates.length === 0 ? (
          <p>该待审批组没有可读取的候选正文。</p>
        ) : (
          <div className="rf-cand-list">
            {detail.reviewCandidates.map((candidate) => {
              const candidateKey = `${selector.projectId ?? ""}:${refKey(groupRef)}:${refKey(candidate.candidateRef)}`;
              return (
                <CandidateCorrection
                  key={candidateKey}
                  projectId={selector.projectId}
                  unit={unit}
                  groupRef={groupRef}
                  candidate={candidate}
                  canSupplement={canSupplement}
                  revisedCandidateRef={revisedByCandidate[candidateKey]}
                  onCorrected={retry}
                  onCandidateRevised={(revisedRef) => onCorrected(candidateKey, revisedRef)}
                />
              );
            })}
          </div>
        )
      }
    </PageStateView>
  );
}

function CandidateCorrection({
  projectId,
  unit,
  groupRef,
  candidate,
  canSupplement,
  revisedCandidateRef,
  onCorrected,
  onCandidateRevised,
}: {
  readonly projectId: string | null;
  readonly unit: EvaluationUnitRefV1;
  readonly groupRef: IdentificationGroupRefV1;
  readonly candidate: IdentificationReviewCandidateView;
  readonly canSupplement: boolean | undefined;
  readonly revisedCandidateRef: KindRef | undefined;
  readonly onCorrected: () => void;
  readonly onCandidateRevised: (ref: KindRef) => void;
}) {
  const scope = useProjectConfirmationScope();
  const [values, setValues] = useState(() => ({
    riskSource: candidate.output.riskSource,
    riskFactor: candidate.output.riskFactor,
    riskEvent: candidate.output.riskEvent,
  }));
  const changes = Object.fromEntries(
    (Object.keys(values) as (keyof typeof values)[]).flatMap((key) => {
      const value = values[key].trim();
      return value !== "" && value !== candidate.output[key] ? [[key, value]] : [];
    }),
  ) as IdentificationCandidateRevisionV1["changes"];
  const changed = Object.keys(changes).length > 0;
  const hasCorrectionSource = candidate.correctionSource !== undefined;
  const availability = availabilityFromBusiness(
    !hasCorrectionSource
      ? "business-unavailable"
      : projectId === null || scope === undefined
        ? "business-unavailable"
        : canSupplement === undefined
          ? undefined
          : canSupplement === false
            ? "denied"
            : changed && revisedCandidateRef === undefined
              ? "allowed"
              : "business-unavailable",
    SUPPLEMENT_PERMISSION,
    !hasCorrectionSource ? "correction-source-unavailable" : undefined,
  );

  return (
    <article
      className={`rf-cand-card${revisedCandidateRef !== undefined ? " is-revised" : ""}`}
      data-identification-candidate={candidate.candidateRef.reference.entityId}
    >
      <div className="rf-cand-card__head">
        <h3>待复核候选</h3>
        <StatusTag tone={revisedCandidateRef !== undefined ? "running" : "review"}>
          {revisedCandidateRef !== undefined ? "已形成修正候选，待 F1 验收" : "待人工复核"}
        </StatusTag>
      </div>
      {hasCorrectionSource ? (
        <div className="rf-cand-fields">
          <label>
            风险源
            <input
              value={values.riskSource}
              disabled={!canSupplement}
              onChange={(event) =>
                setValues((current) => ({ ...current, riskSource: event.target.value }))
              }
            />
          </label>
          <label>
            风险因素
            <input
              value={values.riskFactor}
              disabled={!canSupplement}
              onChange={(event) =>
                setValues((current) => ({ ...current, riskFactor: event.target.value }))
              }
            />
          </label>
          <label>
            风险事件
            <input
              value={values.riskEvent}
              disabled={!canSupplement}
              onChange={(event) =>
                setValues((current) => ({ ...current, riskEvent: event.target.value }))
              }
            />
          </label>
        </div>
      ) : (
        <>
          <dl>
            <dt>风险源</dt>
            <dd>{candidate.output.riskSource}</dd>
            <dt>风险因素</dt>
            <dd>{candidate.output.riskFactor}</dd>
            <dt>风险事件</dt>
            <dd>{candidate.output.riskEvent}</dd>
          </dl>
          <p>该候选缺少完整来源集合，当前不能修正。</p>
        </>
      )}
      {canSupplement === undefined && hasCorrectionSource ? (
        <p>权限信息暂不可读，当前不能修正。</p>
      ) : null}
      {hasCorrectionSource ? (
        <ConfirmButton
          label="修正并重新校验"
          scope={scope}
          availability={availability}
          requiredPermission={SUPPLEMENT_PERMISSION}
          intentRevision={JSON.stringify([
            unit,
            groupRef,
            candidate.candidateRef,
            candidate.correctionSource,
            values,
          ])}
          createPlan={() => {
            if (scope === undefined || projectId === null) throw clientError("CONTRACT_INVALID");
            const request = prepareIdentificationCandidateCorrection(
              projectId,
              unit,
              groupRef,
              candidate,
              changes,
            );
            const source = candidate.correctionSource;
            if (!source) throw clientError("CONTRACT_INVALID");
            return {
              confirmationId: `confirm-${request.envelope.commandId}`,
              operationId: SUPPLEMENT_BRANCH,
              scope,
              targets: [asContractReference(groupRef)],
              inputVersions: [
                source.sourceCandidateSetRef.reference,
                source.sourceValidatedCandidateSetRef.reference,
                candidate.candidateRef.reference,
              ],
              expectedFacts: ["candidate-revised"],
              externalEffects: [],
              impact: "standard",
              summary: { action: "修正识别候选", target: candidate.output.riskEvent },
              commandId: request.envelope.commandId,
              idempotencyKey: request.envelope.idempotencyKey,
              request,
            };
          }}
          submit={async (plan) => ({
            kind: "reference",
            resultRef: await sendIdentificationCandidateCorrection(plan.request),
          })}
          onSucceeded={(result) => {
            if (
              result.kind === "reference" &&
              result.resultRef.kind === "identification-candidate-set"
            )
              onCandidateRevised(result.resultRef);
            onCorrected();
          }}
        />
      ) : null}
      {revisedCandidateRef === undefined ? null : (
        <>
          <p role="status">新候选已形成并重新校验，尚待有权人员验收。</p>
          <TechnicalDetails
            items={[
              {
                label: "修正候选集",
                value: `${revisedCandidateRef.reference.entityId}@${revisedCandidateRef.reference.versionId}`,
              },
            ]}
          />
        </>
      )}
      <TechnicalDetails
        items={[
          {
            label: "候选引用",
            value: `${candidate.candidateRef.reference.entityId}@${candidate.candidateRef.reference.versionId}`,
          },
        ]}
      />
      {revisedCandidateRef === undefined && hasCorrectionSource ? (
        <p>修正候选将按已冻结的校验策略重新校验。</p>
      ) : null}
    </article>
  );
}
