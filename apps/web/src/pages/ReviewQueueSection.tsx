import { useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ApprovalPointV1Schema } from "@riskflow/contracts/vocabulary";
import {
  APPROVAL_POINT_COMMAND_BRANCHES_V1,
  requiredActionsForBranchV1,
  type ApprovalSubmissionDetailV1,
  type DecisionQueuePageV1,
} from "@riskflow/contracts/ports";
import { clientError } from "../api/client";
import { useCurrentUnit, usePageQuery, useProjectPath } from "../api/engineering";
import {
  asContractReference,
  readDecisionQueue,
  readApprovalSubmission,
  sendApproval,
} from "../api/operations";
import { Card } from "../components/Card";
import { ConfirmButton, useProjectConfirmationScope } from "../components/ConfirmButton";
import { PageStateView } from "../components/PageStateView";
import { safeHttpErrorOf } from "../quality/QualityPage";
import type { CommandConfirmationResultV1 } from "../shared/confirmation";
import { approvalLabels, canSubmitApproval, prepareApproval } from "./ReviewDetailPage";
import "./ReviewQueueSection.css";

const batchDecision = {
  "identification-acceptance": "approve-unchanged",
  "scoring-acceptance": "approve-candidate",
  "calibration-approval": "approve-draft-creation",
};
type BatchItem = Extract<CommandConfirmationResultV1, { kind: "batch-result" }>["items"][number];

function QueueItems({ page, retry }: { page: DecisionQueuePageV1; retry: () => void }) {
  const path = useProjectPath();
  const scope = useProjectConfirmationScope();
  const [selected, setSelected] = useState<string[]>([]);
  const results = useRef(new Map<string, BatchItem>());
  const rows = page.items.filter((item) =>
    selected.includes(item.approvalSubmissionRef.reference.entityId),
  );
  const point = rows[0]?.approvalPoint;
  const branch = point && APPROVAL_POINT_COMMAND_BRANCHES_V1[point].approve;
  const { state, retry: retrySelection } = usePageQuery(
    async (projectId, signal) => {
      const details: ApprovalSubmissionDetailV1[] = [];
      for (const row of rows) {
        const detail = await readApprovalSubmission(
          projectId,
          row.approvalSubmissionRef.reference,
          signal,
        );
        if (detail.approvalSubmissionRef.approvalPoint !== point || detail.status !== "submitted")
          throw clientError("STALE_VERSION");
        details.push(detail);
      }
      return details;
    },
    [selected, rows.map((row) => row.approvalSubmissionRef.reference)],
  );
  if (!page.items.length) return <p>没有待决定的提交</p>;
  return (
    <>
      <ul className="rq-list">
        {page.items.map(({ approvalSubmissionRef: ref, submittedAt, submittedBy, stale }) => {
          const { entityId, versionId } = ref.reference;
          return (
            <li key={entityId} className="rq-item">
              {!stale && ref.approvalPoint !== "response-adoption" && (
                <input
                  type="checkbox"
                  aria-label={"选择 " + ref.targetRef.reference.entityId}
                  disabled={point !== undefined && ref.approvalPoint !== point}
                  checked={selected.includes(entityId)}
                  onChange={(event) =>
                    setSelected(
                      event.target.checked
                        ? [...selected, entityId]
                        : selected.filter((id) => id !== entityId),
                    )
                  }
                />
              )}
              <Link
                to={path(
                  "/review-audit/tasks/" +
                    encodeURIComponent(entityId) +
                    "?version=" +
                    encodeURIComponent(versionId),
                )}
              >
                {approvalLabels[ref.approvalPoint]} · {ref.targetRef.reference.entityId}
              </Link>{" "}
              · {submittedBy} · {submittedAt}
              {stale && " · 版本已变更"}
            </li>
          );
        })}
      </ul>
      {rows.length > 0 && (
        <PageStateView
          state={state}
          title="核对选中项"
          emptyMessage="未选中提交"
          onRetry={retrySelection}
        >
          {(details) =>
            branch && point && point !== "response-adoption" && details.length > 0 ? (
              <ConfirmButton
                label={"批量通过（" + details.length + "）"}
                availability={
                  details.every((detail) => canSubmitApproval(detail, branch))
                    ? { kind: "allowed" }
                    : { kind: "unavailable", reason: "business-unavailable" }
                }
                requiredPermission={{
                  kind: "business",
                  actions: requiredActionsForBranchV1(branch),
                }}
                scope={scope}
                intentRevision={JSON.stringify(selected)}
                createPlan={() => {
                  if (
                    scope?.kind !== "project" ||
                    details.some((detail) => detail.projectId !== scope.projectId)
                  )
                    throw clientError("CONTRACT_INVALID");
                  results.current.clear();
                  const requests = details.map((detail) =>
                    prepareApproval(detail, batchDecision[point], ""),
                  );
                  const { commandId, idempotencyKey } = requests[0]!.envelope;
                  const refs = details.map((detail) => detail.approvalSubmissionRef);
                  return {
                    confirmationId: "confirm-batch-" + commandId,
                    operationId: branch,
                    scope,
                    targets: refs.map(({ kind, reference }) =>
                      asContractReference({ kind, reference }),
                    ),
                    inputVersions: refs.flatMap((ref) => [ref.reference, ref.targetRef.reference]),
                    expectedFacts: refs.map((ref) => "approval.decided:" + ref.reference.entityId),
                    externalEffects: ["逐项写入审批决定"],
                    impact: "high",
                    summary: {
                      action: "批量通过",
                      target: details.length + " 项" + approvalLabels[point],
                      impact: "各项独立生效，决定不可撤销",
                    },
                    commandId,
                    idempotencyKey,
                    request: requests,
                  };
                }}
                submit={async (plan) => {
                  for (const request of plan.request) {
                    const { commandId } = request.envelope;
                    const prev = results.current.get(commandId)?.outcome;
                    if (prev && (prev.kind === "succeeded" || !prev.error.retryable)) continue;
                    try {
                      const resultRef = await sendApproval(request);
                      results.current.set(commandId, {
                        commandId,
                        outcome: { kind: "succeeded", result: { kind: "reference", resultRef } },
                      });
                    } catch (error) {
                      results.current.set(commandId, {
                        commandId,
                        outcome: { kind: "failed", error: safeHttpErrorOf(error) },
                      });
                    }
                  }
                  return { kind: "batch-result", items: [...results.current.values()] };
                }}
                onSucceeded={() => {
                  setSelected([]);
                  retry();
                }}
              />
            ) : null
          }
        </PageStateView>
      )}
    </>
  );
}

export default function ReviewQueueSection() {
  const [search, setSearch] = useSearchParams();
  const point = ApprovalPointV1Schema.safeParse(search.get("approvalPoint")).data;
  const unit = useCurrentUnit();
  const key = JSON.stringify([point, unit]);
  const [paging, setPaging] = useState<{ key: string; cursor: string }>();
  const cursor = paging?.key === key ? paging.cursor : undefined;
  const { state, retry } = usePageQuery(
    (projectId, signal) =>
      readDecisionQueue(
        projectId,
        {
          ...(point ? { approvalPoint: point } : {}),
          ...(cursor ? { cursor } : {}),
        },
        signal,
        unit,
      ),
    [key, cursor],
  );
  return (
    <section data-review-queue-section="true">
      <Card title="决定队列">
        <div data-review-queue-filters="true">
          {["", ...ApprovalPointV1Schema.options].map((value) => (
            <button
              type="button"
              className="rq-link-btn"
              key={value}
              data-rq-filter-value={value}
              aria-pressed={value === (point ?? "")}
              onClick={() => {
                const next = new URLSearchParams(search);
                if (value) next.set("approvalPoint", value);
                else next.delete("approvalPoint");
                setSearch(next, { replace: true });
                setPaging(undefined);
              }}
            >
              {value ? approvalLabels[ApprovalPointV1Schema.parse(value)] : "全部"}
            </button>
          ))}
        </div>
        <PageStateView
          state={state}
          title="决定队列"
          emptyMessage="没有待决定的提交"
          forbiddenHint="无法读取决定队列"
          onRetry={retry}
        >
          {(page) => (
            <>
              <QueueItems key={JSON.stringify([key, cursor])} page={page} retry={retry} />
              {cursor && (
                <button type="button" onClick={() => setPaging(undefined)}>
                  返回首页
                </button>
              )}
              {page.nextCursor && (
                <button type="button" onClick={() => setPaging({ key, cursor: page.nextCursor! })}>
                  下一页
                </button>
              )}
            </>
          )}
        </PageStateView>
      </Card>
    </section>
  );
}
