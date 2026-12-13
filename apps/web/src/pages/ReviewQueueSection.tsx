import { randomId } from "../shared/randomId";
import { availabilityFromBusiness } from "../shared/actions";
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
  readWarningCatalog,
  readWarningTaskCatalog,
  readWarningTask,
  actionAvailability,
  prepareWarningTaskClosure,
  sendWarningTaskClosure,
  type WarningTaskCatalogItemView,
  sendApproval,
  type WarningCatalogView,
} from "../api/operations";
import { Card } from "../components/Card";
import { ConfirmButton, useProjectConfirmationScope } from "../components/ConfirmButton";
import { PageStateView } from "../components/PageStateView";
import { safeHttpErrorOf } from "../quality/QualityPage";
import type { CommandConfirmationResultV1 } from "../shared/confirmation";
import { pages, objectPath } from "../app/pageAddressTable";
import { approvalLabels, canSubmitApproval, prepareApproval } from "./ReviewDetailPage";
import "./ReviewQueueSection.css";

const batchDecision = {
  "identification-acceptance": "approve-unchanged",
  "scoring-acceptance": "approve-candidate",
  "calibration-approval": "approve-draft-creation",
};
type BatchItem = Extract<CommandConfirmationResultV1, { kind: "batch-result" }>["items"][number];

function QueueItems({
  page,
  retry,
  readOnly,
}: {
  page: DecisionQueuePageV1;
  retry: () => void;
  readOnly: boolean;
}) {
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
    [JSON.stringify(rows.map((row) => row.approvalSubmissionRef.reference))],
  );
  if (!page.items.length) return <p>没有待决定的提交</p>;
  return (
    <>
      <ul className="rq-list">
        {page.items.map(({ approvalSubmissionRef: ref, submittedAt, submittedBy, stale }) => {
          const { entityId, versionId } = ref.reference;
          return (
            <li key={entityId} className="rq-item">
              {!readOnly && !stale && ref.approvalPoint !== "response-adoption" && (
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
                  objectPath(pages.F1.path + pages.F1.children[0].suffix, entityId) +
                    "?version=" +
                    encodeURIComponent(versionId) +
                    (readOnly ? "&allScopes=1" : ""),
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
      {readOnly && <p>全部范围仅供查看；请先选择具体范围再决定。</p>}
      {!readOnly && rows.length > 0 && (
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

function OpenTasks() {
  const unit = useCurrentUnit();
  const [cursor, setCursor] = useState<string>();
  const [selected, setSelected] = useState<WarningTaskCatalogItemView>();
  const { state, retry } = usePageQuery(
    (projectId, signal) =>
      readWarningTaskCatalog(
        projectId,
        { unit, status: "open", ...(cursor ? { cursor } : {}) },
        signal,
      ),
    [cursor],
  );
  return (
    <Card title="开放的处置任务">
      <PageStateView state={state} title="处置任务" onRetry={retry}>
        {(page) => (
          <>
            {page.items.map((item) => (
              <div key={item.taskRef.reference.entityId}>
                <button type="button" onClick={() => setSelected(item)}>
                  {item.riskEventSummary ?? "处置任务"} · {item.occurredAt}
                </button>
                {selected === item && (
                  <CloseTask
                    item={item}
                    onClosed={() => {
                      setSelected(undefined);
                      retry();
                    }}
                  />
                )}
              </div>
            ))}
            {!page.items.length && <p>本页没有开放任务</p>}
            {cursor && (
              <button type="button" onClick={() => setCursor(undefined)}>
                返回首页
              </button>
            )}
            {page.nextCursor && (
              <button type="button" onClick={() => setCursor(page.nextCursor)}>
                下一页
              </button>
            )}
          </>
        )}
      </PageStateView>
    </Card>
  );
}

function CloseTask({ item, onClosed }: { item: WarningTaskCatalogItemView; onClosed: () => void }) {
  const [reason, setReason] = useState("");
  const scope = useProjectConfirmationScope();
  const { taskRef } = item;
  const { state, retry } = usePageQuery(
    (projectId, signal) => readWarningTask(projectId, taskRef, signal),
    [taskRef.reference.entityId, taskRef.reference.versionId],
  );
  const permission = { kind: "business", actions: ["adopt-and-close-response"] } as const;
  return (
    <PageStateView state={state} title="关闭任务" onRetry={retry}>
      {(task) => {
        const availability = actionAvailability(task.actions, "warning-response.close-task");
        if (!task.unit || availability !== "allowed") return <p>当前任务不可关闭</p>;
        const unit = task.unit;
        return (
          <>
            <label>
              关闭原因码
              <input value={reason} onChange={(event) => setReason(event.target.value)} />
            </label>
            <ConfirmButton
              label="关闭任务"
              tone="danger"
              scope={scope}
              requiredPermission={permission}
              availability={
                reason.trim()
                  ? availabilityFromBusiness(availability, permission)
                  : { kind: "unavailable", reason: "context-incomplete" }
              }
              intentRevision={JSON.stringify([taskRef, unit, reason])}
              createPlan={() => {
                if (scope?.kind !== "project" || !reason.trim())
                  throw clientError("CONTRACT_INVALID");
                const request = prepareWarningTaskClosure(scope.projectId, {
                  unit,
                  commandId: randomId(),
                  warningResponseTaskRef: taskRef,
                  reasonCode: reason.trim(),
                });
                const { commandId, idempotencyKey } = request.envelope;
                return {
                  confirmationId: "confirm-" + commandId,
                  operationId: request.branch,
                  scope,
                  targets: [asContractReference(taskRef)],
                  inputVersions: [taskRef.reference],
                  expectedFacts: ["warning-response-task-closure:v1"],
                  summary: {
                    action: "关闭处置任务",
                    target: item.riskEventSummary ?? item.occurredAt,
                    impact: "停止归集后续预警，保留风险状态及现有记录。",
                  },
                  externalEffects: ["关闭不表示风险解除，也不取消在途运行"],
                  impact: "high",
                  commandId,
                  idempotencyKey,
                  request,
                };
              }}
              submit={async (plan) => ({
                kind: "reference",
                resultRef: asContractReference(
                  (await sendWarningTaskClosure(plan.request)).warningResponseTaskRef,
                ),
              })}
              onSucceeded={onClosed}
            />
          </>
        );
      }}
    </PageStateView>
  );
}

export default function ReviewQueueSection() {
  const [search, setSearch] = useSearchParams();
  const unit = useCurrentUnit();
  const allScopes = search.get("allScopes") === "1";
  if (!allScopes && !unit)
    return (
      <Card title="决定队列">
        <p>请选择评估单元和本次工序。</p>
        <button
          type="button"
          onClick={() => {
            const next = new URLSearchParams(search);
            next.set("allScopes", "1");
            setSearch(next, { replace: true });
          }}
        >
          查看全部范围（只读）
        </button>
      </Card>
    );
  return <ScopedQueue key={JSON.stringify([unit, allScopes])} />;
}

function ScopedQueue() {
  const [search, setSearch] = useSearchParams();
  const allScopes = search.get("allScopes") === "1";
  const projectPath = useProjectPath();
  const point = ApprovalPointV1Schema.safeParse(search.get("approvalPoint")).data;
  const unit = useCurrentUnit();
  const [warningCursor, setWarningCursor] = useState<string>();
  const key = JSON.stringify([point, unit, allScopes]);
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
        allScopes ? undefined : unit,
      ),
    [key, cursor, allScopes],
  );
  const warnings = usePageQuery<WarningCatalogView>(
    (projectId, signal) => {
      return readWarningCatalog(
        projectId,
        {
          ...(allScopes ? {} : { unit: unit! }),
          ...(warningCursor ? { cursor: warningCursor } : {}),
        },
        signal,
      );
    },
    [allScopes, unit, warningCursor],
  );
  return (
    <section className="page" data-review-queue-section="true">
      <Card title="决定队列">
        <div data-review-queue-filters="true">
          <label>
            <input
              type="checkbox"
              checked={allScopes}
              onChange={(event) => {
                const next = new URLSearchParams(search);
                if (event.target.checked) next.set("allScopes", "1");
                else next.delete("allScopes");
                setSearch(next, { replace: true });
                setPaging(undefined);
                setWarningCursor(undefined);
              }}
            />
            全部范围（只读）
          </label>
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
              <QueueItems
                key={JSON.stringify([key, cursor, allScopes])}
                page={page}
                retry={retry}
                readOnly={allScopes}
              />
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
      {point === "response-adoption" && !allScopes && <OpenTasks />}
      <Card title="预警确认">
        <PageStateView
          state={warnings.state}
          title="待确认预警"
          emptyMessage="当前范围没有待确认预警"
          forbiddenHint="无法读取预警目录"
          onRetry={warnings.retry}
        >
          {(warningPage) => {
            const pending = warningPage.items.filter((item) => !item.acknowledged);
            return (
              <>
                {pending.length ? (
                  <ul className="rq-list">
                    {pending.map((item) => {
                      const warning = item.warningRecordRef.reference;
                      const target =
                        pages.S5.path +
                        objectPath(pages.S5.children[0]!.suffix, warning.entityId) +
                        "?version=" +
                        encodeURIComponent(warning.versionId);
                      return (
                        <li key={`${warning.entityId}:${warning.versionId}`} className="rq-item">
                          <Link to={projectPath(target + (allScopes ? "&allScopes=1" : ""))}>
                            {item.riskEventSummary ?? item.triggerType} · {item.occurredAt}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p>当前页没有待确认预警</p>
                )}
                {warningPage.nextCursor && (
                  <button type="button" onClick={() => setWarningCursor(warningPage.nextCursor)}>
                    查看更多预警
                  </button>
                )}
              </>
            );
          }}
        </PageStateView>
      </Card>
    </section>
  );
}
