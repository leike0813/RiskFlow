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
  readApprovalDetail,
  readDecisionQueue,
  readApprovalSubmission,
  readWarningCatalog,
  readWarningRecord,
  readWarningTaskCatalog,
  readWarningTask,
  actionAvailability,
  prepareWarningAcknowledgement,
  sendWarningAcknowledgement,
  prepareWarningTaskClosure,
  sendWarningTaskClosure,
  type WarningCatalogItemView,
  type WarningRecordView,
  type WarningTaskCatalogItemView,
  type WarningTaskView,
  sendApproval,
  type WarningCatalogView,
} from "../api/operations";
import { Card } from "../components/Card";
import { ConfirmButton, useProjectConfirmationScope } from "../components/ConfirmButton";
import { formatLocalDateTimeV1 } from "../components/HistoryBatchList";
import { KpiCard } from "../components/KpiCard";
import { PageStateView } from "../components/PageStateView";
import { StatusTag } from "../components/StatusTag";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { submitCommandBatch, type BatchItem } from "../shared/commandBatch";
import { pages, objectPath } from "../app/pageAddressTable";
import {
  ApprovalBody,
  approvalLabels,
  canSubmitApproval,
  prepareApproval,
} from "./ReviewDetailPage";
import "./ReviewQueueSection.css";

const batchDecision = {
  "identification-acceptance": "approve-unchanged",
  "scoring-acceptance": "approve-candidate",
  "calibration-approval": "approve-draft-creation",
} as const;

const pointEffectHint = {
  "identification-acceptance": "阻塞识别入账生效",
  "scoring-acceptance": "阻塞评估定级生效",
  "response-adoption": "单独逐项采纳 · 不参与批量",
  "calibration-approval": "批准生成未发布草案",
} as const;

const targetKindLabels: Record<string, string> = {
  "identification-group": "识别候选分组",
  "assessment-record": "风险评估记录",
  "recommendation-candidate": "处置建议候选",
  "calibration-suggestion": "校准建议",
};

function submissionPath(entityId: string, versionId: string, readOnly: boolean) {
  return (
    objectPath(pages.F1.path + pages.F1.children[0].suffix, entityId) +
    "?version=" +
    encodeURIComponent(versionId) +
    (readOnly ? "&allScopes=1" : "")
  );
}

function QueueDetailInspector({
  item,
  readOnly,
  onDecided,
}: {
  item: DecisionQueuePageV1["items"][number] | undefined;
  readOnly: boolean;
  onDecided: () => void;
}) {
  const projectPath = useProjectPath();
  const ref = item?.approvalSubmissionRef.reference;
  const { state, retry } = usePageQuery(
    (projectId, signal) => {
      if (!ref) return Promise.reject(clientError("CONTRACT_INVALID"));
      return readApprovalDetail(projectId, ref, signal);
    },
    [ref?.entityId, ref?.versionId],
  );

  if (!item || !ref) {
    return (
      <Card title="决定核对检查器">
        <p className="rq-empty">请在左侧队列选择一条待决提交查看精确依据与审批动作。</p>
      </Card>
    );
  }

  const fullPath = projectPath(submissionPath(ref.entityId, ref.versionId, readOnly));

  return (
    <div className="rq-inspector">
      <div className="rq-inspector-head">
        <h3 className="rq-inspector-title">同屏核对 · {approvalLabels[item.approvalPoint]}</h3>
        <Link className="rq-link-action" to={fullPath}>
          全屏打开详情
        </Link>
      </div>
      <PageStateView
        state={state}
        title="待决提交详情"
        emptyMessage="未读取到提交详情"
        forbiddenHint="当前账号无权读取该条提交详情"
        onRetry={retry}
      >
        {(detail) =>
          detail.kind === "historical-review" ? (
            <Card title="历史复核记录">
              <p>
                {detail.requestedBy} · {formatLocalDateTimeV1(detail.requestedAt)} ·{" "}
                {detail.status === "decided"
                  ? "已决定"
                  : detail.status === "superseded"
                    ? "已被取代"
                    : "未决定"}
              </p>
              <TechnicalDetails
                items={[
                  {
                    label: "对象引用",
                    value: `${detail.reviewTaskRef.targetRef.reference.entityId}@${detail.reviewTaskRef.targetRef.reference.versionId}`,
                  },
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
              onDecided={() => {
                retry();
                onDecided();
              }}
              readOnly={readOnly}
            />
          )
        }
      </PageStateView>
    </div>
  );
}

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
  const [activeId, setActiveId] = useState<string | undefined>(
    page.items[0]?.approvalSubmissionRef.reference.entityId,
  );
  const results = useRef(new Map<string, BatchItem>());
  const rows = page.items.filter((item) =>
    selected.includes(item.approvalSubmissionRef.reference.entityId),
  );
  const point = rows[0]?.approvalPoint;
  const branch = point && APPROVAL_POINT_COMMAND_BRANCHES_V1[point].approve;
  const activeItem =
    page.items.find((item) => item.approvalSubmissionRef.reference.entityId === activeId) ??
    page.items[0];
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

  if (!page.items.length) return <p className="rq-empty">没有待决定的提交</p>;

  return (
    <>
      {readOnly && (
        <div className="rq-readonly-banner" role="note">
          <span>
            全部范围仅供只读查看；切换该开关不会改动顶部范围三元组，请落回具体范围后再决定。
          </span>
        </div>
      )}
      {!readOnly && rows.length > 0 && point && point !== "response-adoption" && (
        <div className="rf-batch-bar" data-review-batch-bar="true">
          <div className="rf-batch-bar-info">
            <span className="rf-batch-bar-title">
              已选 {rows.length} 项 · {approvalLabels[point]}
            </span>
            <span className="rf-batch-bar-note">
              逐项顺序发送独立决定命令（不合并批量接口，部分失败逐项隔离；处置采纳与预警确认排除批量）。
            </span>
          </div>
          <div className="rf-batch-bar-actions">
            <button type="button" className="rq-link-action" onClick={() => setSelected([])}>
              清空选择
            </button>
            <PageStateView
              state={state}
              title="核对选中项"
              emptyMessage="未选中提交"
              onRetry={retrySelection}
            >
              {(details) =>
                branch && details.length > 0 ? (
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
                        inputVersions: refs.flatMap((ref) => [
                          ref.reference,
                          ref.targetRef.reference,
                        ]),
                        expectedFacts: refs.map(
                          (ref) => "approval.decided:" + ref.reference.entityId,
                        ),
                        externalEffects: [
                          point === "calibration-approval"
                            ? "逐项创建未发布的校准草案"
                            : "逐项写入审批决定",
                        ],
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
                    submit={(plan) =>
                      submitCommandBatch(
                        plan.request,
                        results.current,
                        async (request) => (await sendApproval(request)).resultRef,
                      )
                    }
                    onSucceeded={() => {
                      setSelected([]);
                      retry();
                    }}
                  />
                ) : null
              }
            </PageStateView>
          </div>
        </div>
      )}

      <div className="rf-dec-layout">
        <div className="rq-table-wrap">
          <table className="rq-table">
            <thead>
              <tr>
                <th style={{ width: 34 }} aria-label="批量选择" />
                <th>审批点</th>
                <th>目标引用与摘要</th>
                <th>提交信息</th>
                <th>状态</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {page.items.map((item) => {
                const { approvalSubmissionRef: ref, submittedAt, submittedBy, stale } = item;
                const { entityId, versionId } = ref.reference;
                const isSelected =
                  activeItem?.approvalSubmissionRef.reference.entityId === entityId;
                const canBatch = !readOnly && !stale && ref.approvalPoint !== "response-adoption";
                const targetKindLabel = targetKindLabels[ref.targetRef.kind] ?? ref.targetRef.kind;
                return (
                  <tr
                    key={entityId}
                    className={`rf-dec-row${isSelected ? " is-selected" : ""}`}
                    data-review-queue-row={entityId}
                  >
                    <td>
                      {canBatch ? (
                        <input
                          className="rq-check"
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
                      ) : (
                        <span className="rq-point-hint">—</span>
                      )}
                    </td>
                    <td>
                      <div className="rq-point-cell">
                        <span className="rq-point-name">{approvalLabels[ref.approvalPoint]}</span>
                        <span className="rq-point-hint">{pointEffectHint[ref.approvalPoint]}</span>
                      </div>
                    </td>
                    <td>
                      <div className="rq-target">
                        <button
                          type="button"
                          className="rq-target-btn"
                          onClick={() => setActiveId(entityId)}
                        >
                          {targetKindLabel} · {ref.targetRef.reference.entityId}
                        </button>
                        <div className="rq-target-meta">
                          <span className="mono">{ref.targetRef.reference.versionId}</span>
                          {item.triggerReason && <span>触发：{item.triggerReason}</span>}
                        </div>
                      </div>
                    </td>
                    <td>
                      <div className="rq-submitter">
                        <span className="rq-submitter-id mono">{submittedBy}</span>
                        <span className="rq-submitter-time">
                          {formatLocalDateTimeV1(submittedAt)}
                        </span>
                      </div>
                    </td>
                    <td>
                      {stale ? (
                        <StatusTag tone="warn">版本已变更</StatusTag>
                      ) : (
                        <StatusTag tone="review">待决定</StatusTag>
                      )}
                    </td>
                    <td>
                      <div className="rq-row-actions">
                        <button
                          type="button"
                          className={`rq-link-action${isSelected ? " rq-link-action--active" : ""}`}
                          onClick={() => setActiveId(entityId)}
                        >
                          核对
                        </button>
                        <Link
                          className="rq-link-action"
                          to={path(submissionPath(entityId, versionId, readOnly))}
                        >
                          详情
                        </Link>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <QueueDetailInspector item={activeItem} readOnly={readOnly} onDecided={retry} />
      </div>
    </>
  );
}

function WarningAckPanel({
  item,
  onAcknowledged,
}: {
  item: WarningCatalogItemView;
  onAcknowledged: () => void;
}) {
  const scope = useProjectConfirmationScope();
  const { warningRecordRef, taskRef } = item;
  const { state, retry } = usePageQuery<WarningRecordView>(
    (projectId, signal) => readWarningRecord(projectId, warningRecordRef, {}, signal),
    [warningRecordRef.reference.entityId, warningRecordRef.reference.versionId],
  );
  return (
    <div
      className="rq-warning-ack-box"
      data-warning-ack-panel={warningRecordRef.reference.entityId}
    >
      <PageStateView
        state={state}
        title="预警确认"
        emptyMessage="未读取到预警详情"
        forbiddenHint="当前账号无权读取该条预警确认资格"
        onRetry={retry}
      >
        {(warning) => {
          if (warning.acknowledgement !== undefined) {
            return (
              <span className="rq-item-meta">
                <StatusTag tone="success">已登记确认</StatusTag>
                <span>{formatLocalDateTimeV1(warning.acknowledgement.acknowledgedAt)}</span>
              </span>
            );
          }
          const availability = actionAvailability(warning.actions, "warning-response.acknowledge");
          const permission = { kind: "business", actions: ["acknowledge-warning"] } as const;
          return (
            <>
              <span className="rq-item-meta">
                仅登记已读接管事实，不关闭关联处置任务，也不表示风险解除。
              </span>
              <ConfirmButton
                label="确认预警"
                availability={availabilityFromBusiness(availability, permission)}
                requiredPermission={permission}
                scope={scope}
                intentRevision={JSON.stringify([
                  warningRecordRef.reference,
                  taskRef.reference,
                  availability,
                ])}
                createPlan={() => {
                  if (scope?.kind !== "project") throw clientError("CONTRACT_INVALID");
                  const request = prepareWarningAcknowledgement(scope.projectId, {
                    commandId: randomId(),
                    warningRecordRef,
                    warningResponseTaskRef: taskRef,
                  });
                  return {
                    confirmationId: "confirm-" + request.envelope.commandId,
                    operationId: "warning-response.acknowledge",
                    scope,
                    targets: [asContractReference(warningRecordRef), asContractReference(taskRef)],
                    inputVersions: [warningRecordRef.reference],
                    expectedFacts: ["warning-record:v1"],
                    summary: {
                      action: "确认预警",
                      target: item.riskEventSummary ?? item.triggerType,
                      impact: "仅登记已读接管事实，不关闭关联处置任务。",
                    },
                    externalEffects: ["该预警进入已确认状态，关联处置任务保持不变"],
                    impact: "standard",
                    commandId: request.envelope.commandId,
                    idempotencyKey: request.envelope.idempotencyKey,
                    request,
                  };
                }}
                submit={async (plan) => ({
                  kind: "reference",
                  resultRef: asContractReference(
                    (await sendWarningAcknowledgement(plan.request)).warningRecordRef,
                  ),
                })}
                onSucceeded={onAcknowledged}
              />
            </>
          );
        }}
      </PageStateView>
    </div>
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
            {page.items.length ? (
              <div className="rq-task-grid">
                {page.items.map((item) => {
                  const isSel =
                    selected?.taskRef.reference.entityId === item.taskRef.reference.entityId;
                  return (
                    <article
                      key={item.taskRef.reference.entityId}
                      className={`rq-task-card${isSel ? " is-selected" : ""}`}
                    >
                      <div className="rq-item-top">
                        <span className="rq-task-title">
                          {item.riskEventSummary ?? "开放处置任务"}
                        </span>
                        <StatusTag tone="warn">开放中</StatusTag>
                      </div>
                      <div className="rq-item-meta">
                        <span>{formatLocalDateTimeV1(item.occurredAt)}</span>
                        <span>归集预警 {item.warningCount} 条</span>
                        {item.spatialScopeName && <span>{item.spatialScopeName}</span>}
                      </div>
                      <div className="rq-row-actions">
                        <button
                          type="button"
                          className={`rq-link-action${isSel ? " rq-link-action--active" : ""}`}
                          onClick={() => setSelected(isSel ? undefined : item)}
                        >
                          {isSel ? "收起关闭表单" : "核对并关闭任务"}
                        </button>
                      </div>
                      {isSel && (
                        <CloseTask
                          item={item}
                          onClosed={() => {
                            setSelected(undefined);
                            retry();
                          }}
                        />
                      )}
                    </article>
                  );
                })}
              </div>
            ) : (
              <p className="rq-empty">本页没有开放任务</p>
            )}
            {(cursor || page.nextCursor) && (
              <div className="rq-pager">
                {cursor && (
                  <button
                    type="button"
                    className="rq-link-action"
                    onClick={() => setCursor(undefined)}
                  >
                    返回首页
                  </button>
                )}
                {page.nextCursor && (
                  <button
                    type="button"
                    className="rq-link-action"
                    onClick={() => setCursor(page.nextCursor)}
                  >
                    下一页
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </PageStateView>
    </Card>
  );
}

function CloseTask({ item, onClosed }: { item: WarningTaskCatalogItemView; onClosed: () => void }) {
  const { taskRef } = item;
  const { state, retry } = usePageQuery(
    (projectId, signal) => readWarningTask(projectId, taskRef, signal),
    [taskRef.reference.entityId, taskRef.reference.versionId],
  );
  return (
    <PageStateView state={state} title="关闭任务" onRetry={retry}>
      {(task) => (
        <CloseTaskForm
          task={task}
          targetLabel={item.riskEventSummary ?? item.occurredAt}
          onClosed={() => onClosed()}
        />
      )}
    </PageStateView>
  );
}

export function CloseTaskForm({
  task,
  targetLabel,
  onClosed,
}: {
  task: WarningTaskView;
  targetLabel: string;
  onClosed?: (taskRef: WarningTaskView["taskRef"]) => void;
}) {
  const [reason, setReason] = useState("");
  const scope = useProjectConfirmationScope();
  const { taskRef } = task;
  const permission = { kind: "business", actions: ["adopt-and-close-response"] } as const;
  const availability = actionAvailability(task.actions, "warning-response.close-task");
  if (!task.unit || availability !== "allowed") return <p className="rv-muted">当前任务不可关闭</p>;
  const unit = task.unit;
  return (
    <div className="rq-close-form">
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
          if (scope?.kind !== "project" || !reason.trim()) throw clientError("CONTRACT_INVALID");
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
              target: targetLabel,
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
        onSucceeded={(result) => {
          if (result.kind !== "reference" || result.resultRef.kind !== "warning-response-task")
            return;
          onClosed?.(result.resultRef);
        }}
      />
    </div>
  );
}

export default function ReviewQueueSection() {
  const [search, setSearch] = useSearchParams();
  const unit = useCurrentUnit();
  const allScopes = search.get("allScopes") === "1";
  if (!allScopes && !unit)
    return (
      <section className="page rq-page" data-review-queue-section="true">
        <header className="page-header">
          <div>
            <h1 className="page-title">决定队列</h1>
            <p className="page-subtitle">
              按四类审批点分组核对与决定；预警确认单列处理且不关闭处置任务。
            </p>
          </div>
        </header>
        <Card title="决定队列">
          <p className="rv-muted">请先在顶部范围条选择评估单元和本次工序，再执行范围决定。</p>
          <button
            type="button"
            className="rq-link-action"
            onClick={() => {
              const next = new URLSearchParams(search);
              next.set("allScopes", "1");
              setSearch(next, { replace: true });
            }}
          >
            查看全部范围（只读）
          </button>
        </Card>
      </section>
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
  const [activeAckId, setActiveAckId] = useState<string>();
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

  const queueItems = state.kind === "ready" ? state.value.items : [];
  const batchEligibleCount = queueItems.filter(
    (item) => !item.stale && item.approvalPoint !== "response-adoption",
  ).length;
  const staleCount = queueItems.filter((item) => item.stale).length;
  const pendingWarnings =
    warnings.state.kind === "ready"
      ? warnings.state.value.items.filter((item) => !item.acknowledged)
      : [];

  return (
    <section className="page rq-page" data-review-queue-section="true">
      <header className="page-header">
        <div>
          <h1 className="page-title">决定队列</h1>
          <p className="page-subtitle">
            四类审批点分组核对与顺序批量提交；预警确认单列登记且不关闭处置任务。
          </p>
        </div>
      </header>

      <div className="rq-kpi-grid">
        <KpiCard
          label="本页待决提交"
          value={state.kind === "ready" ? queueItems.length : "—"}
          unit="项"
          tag={point ? approvalLabels[point] : "四类审批点"}
          meta={allScopes ? "全部范围只读模式" : "按当前选定评估单元与工序收窄"}
          tone="blue"
        />
        <KpiCard
          label="可批量同点待决"
          value={state.kind === "ready" ? batchEligibleCount : "—"}
          unit="项"
          meta="排除处置采纳、预警确认与版本已变更项"
        />
        <KpiCard
          label="版本已变更"
          value={state.kind === "ready" ? staleCount : "—"}
          unit="项"
          tone={staleCount > 0 ? "warn" : "default"}
          meta="已过期提交需在详情重新核对最新状态"
        />
        <KpiCard
          label="本页待确认预警"
          value={warnings.state.kind === "ready" ? pendingWarnings.length : "—"}
          unit="条"
          tag="单列确认"
          tone={pendingWarnings.length > 0 ? "warn" : "default"}
          meta="仅登记已读接管，不进入审批批量"
        />
      </div>

      <Card title="审批待决队列">
        <div className="rq-filter" data-review-queue-filters="true">
          <div className="rq-filter-chips">
            <span className="rq-filter-label">审批点</span>
            {["", ...ApprovalPointV1Schema.options].map((value) => {
              const active = value === (point ?? "");
              return (
                <button
                  type="button"
                  className={`rq-chip${active ? " rq-chip--active" : ""}`}
                  key={value}
                  data-rq-filter-value={value}
                  aria-pressed={active}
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
              );
            })}
          </div>
          <label className="rq-scope-toggle">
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
                setActiveAckId(undefined);
              }}
            />
            全部范围（只读）
          </label>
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
              {(cursor || page.nextCursor) && (
                <div className="rq-pager">
                  {cursor && (
                    <button
                      type="button"
                      className="rq-link-action"
                      onClick={() => setPaging(undefined)}
                    >
                      返回首页
                    </button>
                  )}
                  {page.nextCursor && (
                    <button
                      type="button"
                      className="rq-link-action"
                      onClick={() => setPaging({ key, cursor: page.nextCursor! })}
                    >
                      下一页
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </PageStateView>
      </Card>

      {point === "response-adoption" && !allScopes && <OpenTasks />}

      <Card title="预警确认（单列）">
        <div className="rq-warning-banner" role="note">
          预警确认单独成组，不进入批准/退回或批量提交；确认仅登记已读接管事实，不关闭关联处置任务。
        </div>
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
                      const itemKey = `${warning.entityId}:${warning.versionId}`;
                      const target =
                        pages.S5.path +
                        objectPath(pages.S5.children[0]!.suffix, warning.entityId) +
                        "?version=" +
                        encodeURIComponent(warning.versionId);
                      const ackExpanded = !allScopes && activeAckId === itemKey;
                      return (
                        <li key={itemKey} className="rq-item">
                          <div className="rq-item-top">
                            <div>
                              <div className="rq-item-title">
                                {item.riskEventSummary ?? item.triggerType}
                              </div>
                              <div className="rq-item-meta">
                                <span>触发：{item.triggerType}</span>
                                <span>级别：{item.warningLevel}</span>
                                <span>发生时间：{formatLocalDateTimeV1(item.occurredAt)}</span>
                              </div>
                            </div>
                            <div className="rq-row-actions">
                              {!allScopes && (
                                <button
                                  type="button"
                                  className={`rq-link-action${ackExpanded ? " rq-link-action--active" : ""}`}
                                  onClick={() => setActiveAckId(ackExpanded ? undefined : itemKey)}
                                >
                                  {ackExpanded ? "收起确认" : "核对并确认"}
                                </button>
                              )}
                              <Link
                                className="rq-link-action"
                                to={projectPath(target + (allScopes ? "&allScopes=1" : ""))}
                              >
                                查看预警详情
                              </Link>
                            </div>
                          </div>
                          {ackExpanded && (
                            <WarningAckPanel
                              item={item}
                              onAcknowledged={() => {
                                setActiveAckId(undefined);
                                warnings.retry();
                              }}
                            />
                          )}
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="rq-empty">当前页没有待确认预警</p>
                )}
                {warningPage.nextCursor && (
                  <div className="rq-pager">
                    <button
                      type="button"
                      className="rq-link-action"
                      onClick={() => setWarningCursor(warningPage.nextCursor)}
                    >
                      查看更多预警
                    </button>
                  </div>
                )}
              </>
            );
          }}
        </PageStateView>
      </Card>
    </section>
  );
}
