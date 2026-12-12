import { useRef, useState } from "react";

import { clientError, type PreparedCommandV1 } from "../api/client";
import type {
  CommandConfirmationPlanV1,
  CommandConfirmationResultV1,
} from "../shared/confirmation";
import { Link, useSearchParams } from "react-router-dom";
import { Card } from "../components/Card";
import { ConfirmButton, useProjectConfirmationScope } from "../components/ConfirmButton";
import { DataTable, type DataTableColumn } from "../components/DataTable";
import { PageStateView } from "../components/PageStateView";
import { StatusTag } from "../components/StatusTag";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { usePageQuery, useProjectPath } from "../api/engineering";
import {
  asContractReference,
  readReviewQueue,
  type ReviewQueueItemView,
  type ReviewQueuePageView,
} from "../api/operations";
import { safeHttpErrorOf } from "../quality/QualityPage";
import {
  REVIEW_STATUS_LABEL,
  REVIEW_STATUS_TONE,
  reviewDecisionOptions,
  prepareReviewTaskDecision,
  sendReviewTaskDecision,
  type ReviewDecisionOption,
} from "./ReviewDetailPage";
import { REVIEW_TYPE_LABEL } from "./identificationShared";
import { definitionTypeLabel } from "./knowledgeShared";
import "./ReviewQueueSection.css";

/**
 * 逐项「通过」选项：取该复核类型在契约联合中的原样通过分支。
 * 需要候选集引用的修正分支不进入批量原样通过（响应-candidate 也没有原样通过形态）。
 */
const approveOptionOf = (reviewType: string): ReviewDecisionOption | undefined =>
  reviewDecisionOptions(reviewType).find(
    (option) => !option.requiresCandidateRef && option.kind.startsWith("approve"),
  );

const rejectOptionOf = (reviewType: string): ReviewDecisionOption | undefined =>
  reviewDecisionOptions(reviewType).find((option) => option.kind === "reject");

const taskEntityId = (item: ReviewQueueItemView) =>
  item.reviewTaskRef.reviewTaskRef.reference.entityId;

const taskVersionId = (item: ReviewQueueItemView) =>
  item.reviewTaskRef.reviewTaskRef.reference.versionId;

const taskKey = (item: ReviewQueueItemView) =>
  JSON.stringify(item.reviewTaskRef.reviewTaskRef.reference);

interface DecisionOutcome {
  readonly entityId: string;
  readonly decisionLabel: string;
  readonly ok: boolean;
  readonly code?: string;
  readonly decisionRefId?: string;
  readonly waitingRunId?: string;
}

/**
 * 复核队列区域（CH-9 起由 `/overview?tab=todo` 承载）。
 *
 * 类型/状态筛选落在地址栏，深链因此可复现；除去了页面级 AppShell 与 h1，
 * 单项/批量决定、确认流与结果呈现保持原样。
 */
export default function ReviewQueueSection() {
  const projectPath = useProjectPath();
  const [searchParams, setSearchParams] = useSearchParams();
  const typeFilter = searchParams.get("reviewType") ?? "全部";
  const statusFilter = searchParams.get("status") ?? "全部";
  const filterKey = `${typeFilter}:${statusFilter}`;
  const [paging, setPaging] = useState<{ key: string; cursor: string } | undefined>();
  const cursor = paging?.key === filterKey ? paging.cursor : undefined;
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [outcomes, setOutcomes] = useState<DecisionOutcome[]>([]);
  const batchResults = useRef(
    new Map<
      string,
      Extract<CommandConfirmationResultV1, { kind: "batch-result" }>["items"][number]
    >(),
  );

  /**
   * 筛选进入 URL；改动筛选即换掉旧游标，
   * 并清空上一筛选的选择，避免决定落到已看不见的行上。
   */
  const applyFilter = (name: "reviewType" | "status", value: string): void => {
    const next = new URLSearchParams(searchParams);
    if (value === "全部") next.delete(name);
    else next.set(name, value);
    setSearchParams(next, { replace: true });
    setSelected(new Set());
    setPaging(undefined);
  };

  const { state, retry } = usePageQuery<ReviewQueuePageView>(
    (projectId, signal) =>
      readReviewQueue(
        projectId,
        {
          ...(typeFilter === "全部" ? {} : { reviewType: typeFilter }),
          ...(statusFilter === "全部" ? {} : { status: statusFilter }),
          ...(cursor === undefined ? {} : { cursor }),
        },
        signal,
      ),
    [typeFilter, statusFilter, cursor],
  );

  const scope = useProjectConfirmationScope();

  /**
   * CH-2 D-10：一项复核决定的请求在打开确认这一刻构造。
   *
   * 批量确认只是冻结多份同样的单条命令，逐项按原幂等与事务执行；不新增 bulk API。
   */
  const decisionRequest = (
    item: ReviewQueueItemView,
    option: ReviewDecisionOption,
  ): PreparedCommandV1 => {
    if (scope === undefined || scope.kind !== "project") throw clientError("CONTRACT_INVALID");
    return prepareReviewTaskDecision({
      projectId: scope.projectId,
      reviewTaskRef: item.reviewTaskRef,
      reviewType: item.reviewTaskRef.reviewType,
      option,
    });
  };

  const decisionPlan = (
    item: ReviewQueueItemView,
    option: ReviewDecisionOption,
    commandId: string,
    idempotencyKey: string,
    request: PreparedCommandV1,
  ): CommandConfirmationPlanV1<PreparedCommandV1> => {
    if (scope === undefined) throw clientError("CONTRACT_INVALID");
    return {
      confirmationId: `confirm-${commandId}`,
      operationId: "review-audit.decide-review",
      scope,
      targets: [asContractReference(item.reviewTaskRef.targetRef)],
      inputVersions: [
        {
          entityId: item.reviewTaskRef.targetRef.reference.entityId,
          versionId: item.reviewTaskRef.targetRef.reference.versionId,
        },
      ],
      expectedFacts: [`review-decision:${taskEntityId(item)}`],
      externalEffects: ["决定写入复核审计且不可撤销"],
      impact: "standard",
      commandId,
      idempotencyKey,
      request,
    };
  };

  const recordOutcome = (
    item: ReviewQueueItemView,
    option: ReviewDecisionOption,
    ok: boolean,
    detail: string,
  ) =>
    setOutcomes((prev) => [
      {
        entityId: taskEntityId(item),
        decisionLabel: option.label,
        ok,
        ...(ok ? { decisionRefId: detail } : { code: detail }),
        ...(ok && item.reviewTaskRef.waitingRunRef !== undefined
          ? { waitingRunId: item.reviewTaskRef.waitingRunRef.reference.entityId }
          : {}),
      },
      ...prev,
    ]);

  const columns: DataTableColumn[] = [
    {
      key: "select",
      title: "",
      width: 40,
      render: (row) => {
        const item = row as unknown as ReviewQueueItemView;
        if (item.status !== "pending" || item.stale) return null;
        const id = taskKey(item);
        return (
          <input
            type="checkbox"
            className="rq-check"
            checked={selected.has(id)}
            onChange={() =>
              setSelected((prev) => {
                const next = new Set(prev);
                if (next.has(id)) next.delete(id);
                else next.add(id);
                return next;
              })
            }
            aria-label={`选择 ${taskEntityId(item)}`}
          />
        );
      },
    },
    {
      key: "task",
      title: "复核任务",
      width: 280,
      render: (row) => {
        const item = row as unknown as ReviewQueueItemView;
        return (
          <span className="rq-target">
            <span className="rq-task-title">
              {item.knowledgeDefinitionType
                ? definitionTypeLabel(item.knowledgeDefinitionType)
                : (REVIEW_TYPE_LABEL[item.reviewTaskRef.reviewType] ?? "复核类型未登记")}
            </span>
            {item.knowledgeDefinitionType && (
              <span className="rq-target-id">
                版本 {item.reviewTaskRef.targetRef.reference.versionId}
              </span>
            )}
            <span className="rq-target-id">{item.submittedAt}</span>
          </span>
        );
      },
    },
    {
      key: "triggerReason",
      title: "触发原因",
      width: 170,
      render: (row) => {
        const reason = (row as unknown as ReviewQueueItemView).triggerReason;
        return reason === undefined ? (
          <span className="rq-target-id">—</span>
        ) : (
          <span>{reason}</span>
        );
      },
    },
    {
      key: "status",
      title: "状态",
      width: 130,
      render: (row) => {
        const item = row as unknown as ReviewQueueItemView;
        return (
          <span className="rq-target">
            <StatusTag tone={REVIEW_STATUS_TONE[item.status] ?? "neutral"}>
              {REVIEW_STATUS_LABEL[item.status] ?? item.status}
            </StatusTag>
            {item.stale && <StatusTag tone="failed">已过期</StatusTag>}
          </span>
        );
      },
    },
    {
      key: "actions",
      title: "操作",
      width: 250,
      render: (row) => {
        const item = row as unknown as ReviewQueueItemView;
        if (item.status !== "pending") return null;
        if (item.stale) {
          return (
            <div className="rq-row-actions">
              <button type="button" className="rq-btn-disabled rq-btn-disabled--row" disabled>
                通过
              </button>
              <button type="button" className="rq-btn-disabled rq-btn-disabled--row" disabled>
                拒绝
              </button>
              <span className="rq-target-id">目标版本已被取代，请重新领取</span>
              <Link
                className="rq-link-action"
                to={projectPath(
                  `/review-audit/tasks/${encodeURIComponent(taskEntityId(item))}?version=${encodeURIComponent(taskVersionId(item))}`,
                )}
              >
                详情
              </Link>
            </div>
          );
        }
        const approveOption = approveOptionOf(item.reviewTaskRef.reviewType);
        const rejectOption = rejectOptionOf(item.reviewTaskRef.reviewType);
        return (
          <div className="rq-row-actions">
            {approveOption !== undefined && (
              <ConfirmButton
                label="通过"
                availability={{ kind: "allowed" }}
                requiredPermission={{
                  kind: "business",
                  actions: [
                    "accept-identification-results",
                    "accept-or-revise-scoring",
                    "adopt-and-close-response",
                    "approve-calibration",
                  ],
                }}
                scope={scope}
                intentRevision={`${taskEntityId(item)}|${approveOption.kind}`}
                createPlan={() => {
                  const request = decisionRequest(item, approveOption);
                  return decisionPlan(
                    item,
                    approveOption,
                    request.envelope.commandId,
                    request.envelope.idempotencyKey,
                    request,
                  );
                }}
                submit={async (plan) => {
                  try {
                    const submitted = await sendReviewTaskDecision(plan.request);
                    recordOutcome(
                      item,
                      approveOption,
                      true,
                      submitted.reviewDecisionRef.reference.entityId,
                    );
                    retry();
                    return {
                      kind: "reference",
                      resultRef: asContractReference(submitted.reviewDecisionRef),
                    };
                  } catch (error) {
                    recordOutcome(
                      item,
                      approveOption,
                      false,
                      error instanceof Error ? error.message : "TERMINAL_FAILURE",
                    );
                    throw error;
                  }
                }}
              />
            )}
            {rejectOption !== undefined && (
              <ConfirmButton
                label="拒绝"
                availability={{ kind: "allowed" }}
                requiredPermission={{
                  kind: "business",
                  actions: [
                    "accept-identification-results",
                    "accept-or-revise-scoring",
                    "adopt-and-close-response",
                    "approve-calibration",
                  ],
                }}
                scope={scope}
                intentRevision={`${taskEntityId(item)}|${rejectOption.kind}`}
                createPlan={() => {
                  const request = decisionRequest(item, rejectOption);
                  return decisionPlan(
                    item,
                    rejectOption,
                    request.envelope.commandId,
                    request.envelope.idempotencyKey,
                    request,
                  );
                }}
                submit={async (plan) => {
                  try {
                    const submitted = await sendReviewTaskDecision(plan.request);
                    recordOutcome(
                      item,
                      rejectOption,
                      true,
                      submitted.reviewDecisionRef.reference.entityId,
                    );
                    retry();
                    return {
                      kind: "reference",
                      resultRef: asContractReference(submitted.reviewDecisionRef),
                    };
                  } catch (error) {
                    recordOutcome(
                      item,
                      rejectOption,
                      false,
                      error instanceof Error ? error.message : "TERMINAL_FAILURE",
                    );
                    throw error;
                  }
                }}
              />
            )}
            <Link
              className="rq-link-action"
              to={projectPath(
                `/review-audit/tasks/${encodeURIComponent(taskEntityId(item))}?version=${encodeURIComponent(taskVersionId(item))}`,
              )}
            >
              详情
            </Link>
          </div>
        );
      },
    },
  ];

  const filters = (
    <div className="rq-filter" data-review-queue-filters="true" role="group" aria-label="复核筛选">
      <span className="rq-filter-label">类型</span>
      {["全部", ...Object.keys(REVIEW_TYPE_LABEL)].map((value) => (
        <button
          key={value}
          type="button"
          data-rq-filter="reviewType"
          data-rq-filter-value={value}
          className={`rq-chip${typeFilter === value ? " rq-chip--active" : ""}`}
          aria-pressed={typeFilter === value}
          onClick={() => applyFilter("reviewType", value)}
        >
          {value === "全部" ? value : REVIEW_TYPE_LABEL[value]}
        </button>
      ))}
      <span className="rq-filter-label">状态</span>
      {["全部", "pending", "decided", "superseded"].map((value) => (
        <button
          key={value}
          type="button"
          data-rq-filter="status"
          data-rq-filter-value={value}
          className={`rq-chip${statusFilter === value ? " rq-chip--active" : ""}`}
          aria-pressed={statusFilter === value}
          onClick={() => applyFilter("status", value)}
        >
          {value === "全部" ? value : REVIEW_STATUS_LABEL[value]}
        </button>
      ))}
    </div>
  );

  return (
    <section className="rq-section" data-review-queue-section="true" aria-label="复核队列">
      {filters}

      {outcomes.length > 0 && (
        <Card title="决定提交结果" style={{ marginBottom: 16 }}>
          <ul className="rq-outcomes">
            {outcomes.map((outcome, index) => (
              <li key={index}>
                {outcome.ok ? (
                  <>
                    <span className="mono">{outcome.entityId}</span> {outcome.decisionLabel}
                    已登记（决定 {outcome.decisionRefId}）
                    {outcome.waitingRunId !== undefined && (
                      <>
                        {" · "}
                        <Link
                          to={projectPath(
                            `/identification/runs/${encodeURIComponent(outcome.waitingRunId)}`,
                          )}
                        >
                          查看等待运行
                        </Link>
                      </>
                    )}
                  </>
                ) : (
                  <>
                    <span className="mono">{outcome.entityId}</span> {outcome.decisionLabel}
                    失败（{outcome.code}）
                  </>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <PageStateView
        state={state}
        title="复核队列"
        emptyMessage="当前筛选下暂无复核任务"
        forbiddenHint="当前角色不具备复核队列的读取权限"
        onRetry={retry}
      >
        {(page) => {
          const items = [...new Map(page.items.map((item) => [taskKey(item), item])).values()];
          const pendingActionable = items.filter(
            (item) => item.status === "pending" && !item.stale,
          );
          const selectedItems = pendingActionable.filter((item) => selected.has(taskKey(item)));
          const batchApprovable =
            selectedItems.length > 0 &&
            selectedItems.every(
              (item) => approveOptionOf(item.reviewTaskRef.reviewType) !== undefined,
            );
          return (
            <Card
              title="复核任务"
              extra={
                <span>
                  待决定 {items.filter((item) => item.status === "pending").length} 项 · 本页{" "}
                  {items.length} 项
                </span>
              }
            >
              <div className="rq-toolbar">
                <span className="rq-toolbar-info">
                  已选 {selectedItems.length} / {pendingActionable.length} 项可决定任务
                  {selected.size > 0 && (
                    <button
                      type="button"
                      className="rq-link-btn"
                      onClick={() => setSelected(new Set())}
                    >
                      清空选择
                    </button>
                  )}
                  {selectedItems.length === 0 && pendingActionable.length > 0 && (
                    <button
                      type="button"
                      className="rq-link-btn"
                      onClick={() => setSelected(new Set(pendingActionable.map(taskKey)))}
                    >
                      全选可决定
                    </button>
                  )}
                </span>
                {selectedItems.length === 0 ? (
                  <button type="button" className="rq-btn-disabled" disabled>
                    批量通过
                  </button>
                ) : batchApprovable ? (
                  <ConfirmButton
                    label="批量通过"
                    availability={{ kind: "allowed" }}
                    requiredPermission={{
                      kind: "business",
                      actions: [
                        "accept-identification-results",
                        "accept-or-revise-scoring",
                        "adopt-and-close-response",
                        "approve-calibration",
                      ],
                    }}
                    scope={scope}
                    intentRevision={selectedItems.map((item) => taskEntityId(item)).join(",")}
                    createPlan={() => {
                      if (scope === undefined) throw clientError("CONTRACT_INVALID");
                      batchResults.current.clear();
                      const batchRequests = selectedItems.flatMap((item) => {
                        const option = approveOptionOf(item.reviewTaskRef.reviewType);
                        return option === undefined ? [] : [decisionRequest(item, option)];
                      });
                      const first = batchRequests[0];
                      if (first === undefined) throw clientError("CONTRACT_INVALID");
                      return {
                        confirmationId: `confirm-batch-${first.envelope.commandId}`,
                        operationId: "review-audit.decide-review",
                        scope,
                        targets: selectedItems.map((item) =>
                          asContractReference(item.reviewTaskRef.targetRef),
                        ),
                        inputVersions: selectedItems.map((item) => ({
                          entityId: item.reviewTaskRef.targetRef.reference.entityId,
                          versionId: item.reviewTaskRef.targetRef.reference.versionId,
                        })),
                        expectedFacts: selectedItems.map(
                          (item) => `review-decision:${taskEntityId(item)}`,
                        ),
                        externalEffects: ["所选决定逐项写入复核审计且不可撤销"],
                        // 批量复核是既有高影响动作：默认焦点落在取消，提交需额外确认。
                        impact: "high",
                        summary: {
                          action: "批量通过所选复核任务",
                          target: `${selectedItems.length} 项复核任务`,
                          impact: "逐项写入复核审计且不可撤销",
                        },
                        commandId: first.envelope.commandId,
                        idempotencyKey: first.envelope.idempotencyKey,
                        request: batchRequests,
                      };
                    }}
                    submit={async (plan) => {
                      const items = [];
                      for (const [index, request] of plan.request.entries()) {
                        const previous = batchResults.current.get(request.envelope.commandId);
                        if (
                          previous !== undefined &&
                          (previous.outcome.kind === "succeeded" ||
                            !previous.outcome.error.retryable)
                        ) {
                          items.push(previous);
                          continue;
                        }
                        const item = selectedItems[index];
                        if (item === undefined) continue;
                        const option = approveOptionOf(item.reviewTaskRef.reviewType);
                        if (option === undefined) continue;
                        try {
                          const submitted = await sendReviewTaskDecision(request);
                          items.push({
                            commandId: request.envelope.commandId,
                            outcome: {
                              kind: "succeeded" as const,
                              result: {
                                kind: "reference" as const,
                                resultRef: asContractReference(submitted.reviewDecisionRef),
                              },
                            },
                          });
                          recordOutcome(
                            item,
                            option,
                            true,
                            submitted.reviewDecisionRef.reference.entityId,
                          );
                        } catch (error) {
                          items.push({
                            commandId: request.envelope.commandId,
                            outcome: {
                              kind: "failed" as const,
                              error: safeHttpErrorOf(error),
                            },
                          });
                          recordOutcome(item, option, false, safeHttpErrorOf(error).code);
                        }
                      }
                      for (const item of items) batchResults.current.set(item.commandId, item);
                      return { kind: "batch-result", items };
                    }}
                    onSucceeded={() => {
                      batchResults.current.clear();
                      setSelected(new Set());
                      retry();
                    }}
                  />
                ) : (
                  <button
                    type="button"
                    className="rq-btn-disabled"
                    disabled
                    title="所选含不支持原样通过的复核类型"
                  >
                    批量通过
                  </button>
                )}
              </div>

              {items.length === 0 ? (
                <div className="rq-target-id">当前筛选下暂无复核任务</div>
              ) : (
                <DataTable columns={columns} rows={items.map((item) => ({ ...item }))} />
              )}
              <TechnicalDetails
                items={items.flatMap((item, index) => [
                  {
                    label: `复核任务 ${index + 1}`,
                    value: `${taskEntityId(item)}@${taskVersionId(item)}`,
                  },
                  {
                    label: `复核对象 ${index + 1}`,
                    value: `${item.reviewTaskRef.targetRef.reference.entityId}@${item.reviewTaskRef.targetRef.reference.versionId}`,
                  },
                  ...(item.reviewTaskRef.waitingRunRef === undefined
                    ? []
                    : [
                        {
                          label: `等待中的识别任务 ${index + 1}`,
                          value: item.reviewTaskRef.waitingRunRef.reference.entityId,
                        },
                      ]),
                  { label: `复核类型 ${index + 1}`, value: item.reviewType },
                ])}
              />
              {page.nextCursor !== undefined && (
                <button
                  type="button"
                  data-review-queue-continue="true"
                  onClick={() => {
                    setSelected(new Set());
                    setPaging({ key: filterKey, cursor: page.nextCursor! });
                  }}
                >
                  继续读取复核队列
                </button>
              )}
            </Card>
          );
        }}
      </PageStateView>
    </section>
  );
}
