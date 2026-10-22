import { useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import AppShell from "../components/AppShell";
import { Card } from "../components/Card";
import { ConfirmButton, useProjectConfirmationScope } from "../components/ConfirmButton";
import { PageStateView } from "../components/PageStateView";
import { StatusTag } from "../components/StatusTag";
import { useEngineering, usePageQuery, useProjectPath } from "../api/engineering";
import { clientError, type PreparedCommandV1 } from "../api/client";
import { availabilityFromBusiness } from "../shared/actions.js";
import type { CommandConfirmationPlanV1 } from "../shared/confirmation.js";
import {
  actionAvailability,
  asContractReference,
  locateWarningResponseRecord,
  prepareWarningTaskClosure,
  readWarningDecision,
  readWarningResponseResolve,
  readWarningTask,
  readWarningTaskRelations,
  sendWarningTaskClosure,
  type KindRef,
  type WarningResponseResolveView,
  type WarningTaskView,
} from "../api/operations";
import { FieldRow, VersionRefText } from "./assessmentResponseShared";
import ResponseRecommendationSection from "./ResponseRecommendationSection";
import ResponseForecastSection from "./ResponseForecastSection";
import ResponseExecutionSection from "./ResponseExecutionSection";
import ResponseFeedbackSection from "./ResponseFeedbackSection";
import ResponseCalibrationSection from "./ResponseCalibrationSection";
import { WarningRecordSection } from "./WarningDetailPage";
import {
  RESPONSE_EIGHT_RING_STEPS,
  RESPONSE_RELATION_KINDS,
  RESPONSE_RELATION_LABELS,
  RESPONSE_RELATION_RECORD_KINDS,
  parseResponseWorkspaceSelection,
  responseRecordRef,
  responseRecordSelection,
  type ResponseRelationKind,
} from "./responseShared";
import "./assessment-response.css";

/**
 * 处置任务工作区（design D-01、D-06、D-07、D-08）。
 *
 * 单一标题与「预警／处置任务」两个二级入口；任务正文、当前页关系与选定子记录分别管理：
 * 任务正文不等待七类关系，关系按需单类有界续页，选定子记录按完整精确引用直接读取。
 * 关闭是独立人工操作，只表达停止该任务后续预警归集，不显示为风险解除。
 */
export default function WarningTaskPage() {
  const { taskId } = useParams<{ taskId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { selector, context } = useEngineering();
  const projectPath = useProjectPath();
  const selection = useMemo(() => parseResponseWorkspaceSelection(searchParams), [searchParams]);
  const recordSelection = responseRecordSelection(selection);
  // 缺项、重复、空值或矛盾一律安全失败，不退回「无选择」表单。
  const invalidSelection =
    selection.version.kind === "unavailable" || recordSelection.kind === "unavailable";
  // 游标身份包含完整选择器、修订、任务版本与页签；上下文变化即从第一页读取。
  const relationContext = JSON.stringify([
    selector,
    context.revision,
    taskId,
    selection.version,
    selection.tab,
  ]);
  const [cursorState, setCursorState] = useState<{ key: string; value: string }>();
  const cursor = cursorState?.key === relationContext ? cursorState.value : undefined;
  const [tick, setTick] = useState(0);

  const taskRef: KindRef | null =
    invalidSelection || taskId === undefined || selection.version.kind !== "selected"
      ? null
      : {
          kind: "warning-response-task",
          reference: { entityId: taskId, versionId: selection.version.value },
        };

  const task = usePageQuery<WarningTaskView>(
    (projectId, signal) =>
      taskRef === null
        ? Promise.reject(new Error("missing task"))
        : readWarningTask(projectId, taskRef, signal),
    [
      taskId,
      invalidSelection,
      selection.version.kind === "selected" ? selection.version.value : "",
      context.revision,
      tick,
    ],
  );

  const resolve = usePageQuery<WarningResponseResolveView>(
    (projectId, signal) =>
      invalidSelection || taskId === undefined
        ? Promise.reject(new Error("missing task"))
        : readWarningResponseResolve(
            projectId,
            {
              entityId: taskId,
              targetKind: "task",
              ...(selection.version.kind === "selected"
                ? { versionId: selection.version.value }
                : {}),
            },
            signal,
          ),
    [
      context.revision,
      taskId,
      invalidSelection,
      selection.version.kind === "selected" ? selection.version.value : "",
    ],
  );

  // 旧地址或缺版本入口：只接受唯一可见任务版本，再回填地址。
  useEffect(() => {
    if (selection.version.kind !== "absent" || resolve.state.kind !== "ready") return;
    const ref = resolve.state.value.refs[0];
    if (ref === undefined || resolve.state.value.refs.length !== 1) return;
    const next = new URLSearchParams(searchParams);
    next.set("version", ref.reference.versionId);
    if (!next.has("tab")) next.set("tab", RESPONSE_RELATION_KINDS[0]);
    setSearchParams(next, { replace: true });
  }, [resolve.state, selection.version.kind, searchParams, setSearchParams]);

  const activeTab: ResponseRelationKind =
    selection.tab.kind === "selected" ? selection.tab.value : RESPONSE_RELATION_KINDS[0];

  const relations = usePageQuery(
    (projectId, signal) =>
      taskRef === null
        ? Promise.reject(new Error("missing task"))
        : readWarningTaskRelations(
            projectId,
            taskRef,
            activeTab,
            {
              ...(cursor === undefined ? {} : { cursor }),
            },
            signal,
          ),
    [
      taskId,
      activeTab,
      cursor,
      selection.version.kind === "selected" ? selection.version.value : "",
      context.revision,
    ],
  );

  const selectedRecordRef: KindRef | null =
    recordSelection.kind === "selected" && taskRef !== null
      ? responseRecordRef(recordSelection.value)
      : null;

  // 定位依赖包含任务版本与上下文修订：切换空间／工序后旧结果不延续。
  const located = usePageQuery(
    (projectId, signal) =>
      selectedRecordRef === null
        ? Promise.reject(new Error("missing record"))
        : locateWarningResponseRecord(
            projectId,
            selectedRecordRef,
            taskRef === null ? {} : { warningResponseTaskRef: taskRef },
            signal,
          ),
    [
      selectedRecordRef?.kind ?? "",
      selectedRecordRef?.reference.entityId ?? "",
      selectedRecordRef?.reference.versionId ?? "",
      taskId,
      selection.version.kind === "selected" ? selection.version.value : "",
      context.revision,
    ],
  );

  const scope = useProjectConfirmationScope();
  const closeAvailability =
    task.state.kind === "ready"
      ? actionAvailability(task.state.value.actions, "warning-response.close-task")
      : "denied";
  const [closeReason, setCloseReason] = useState("");
  const closeCommand = useRef({ identity: "", id: "" });
  // 关闭确认身份包含完整工程上下文、空间／工序修订、任务引用与原因。
  const closeContext = JSON.stringify([selector, context.revision, taskRef]);
  useEffect(() => {
    setCloseReason("");
  }, [closeContext]);
  const closeIdentity = JSON.stringify([closeContext, closeReason]);
  if (closeCommand.current.identity !== closeIdentity) {
    closeCommand.current = { identity: closeIdentity, id: crypto.randomUUID() };
  }

  const selectTab = (tab: ResponseRelationKind): void => {
    const next = new URLSearchParams(searchParams);
    next.set("tab", tab);
    next.delete("recordKind");
    next.delete("recordId");
    next.delete("recordVersion");
    setSearchParams(next, { replace: false });
  };

  const selectRecord = (ref: KindRef): void => {
    const next = new URLSearchParams(searchParams);
    next.set("tab", activeTab);
    next.set("recordKind", ref.kind);
    next.set("recordId", ref.reference.entityId);
    next.set("recordVersion", ref.reference.versionId);
    setSearchParams(next, { replace: false });
  };

  /**
   * 关闭计划（design D-02）：高影响确认——关闭终止该任务后续预警归集，
   * 目标版本、原因码与预计事实在打开确认这一刻定型，此后不再重算。
   */
  const closePlan = (taskRef: KindRef): CommandConfirmationPlanV1<PreparedCommandV1> => {
    if (scope === undefined || scope.kind !== "project") throw clientError("CONTRACT_INVALID");
    if (closeReason.trim() === "") throw clientError("CONTRACT_INVALID");
    const request = prepareWarningTaskClosure(scope.projectId, {
      commandId: `warning-task-close-${closeCommand.current.id}`,
      warningResponseTaskRef: taskRef,
      reasonCode: closeReason.trim(),
    });
    return {
      confirmationId: `confirm-${request.envelope.commandId}`,
      operationId: "warning-response.close-task",
      scope,
      targets: [asContractReference(taskRef)],
      inputVersions: [
        {
          entityId: taskRef.reference.entityId,
          versionId: taskRef.reference.versionId,
        },
      ],
      expectedFacts: ["warning-response-task-closure:v1"],
      externalEffects: ["停止该处置任务后续预警归集；不表示风险解除，不取消既有运行"],
      impact: "high",
      commandId: request.envelope.commandId,
      idempotencyKey: request.envelope.idempotencyKey,
      request,
    };
  };

  return (
    <AppShell
      activeNav="warnings"
      agentContext={selector.projectId === null ? [] : [selector.projectId]}
    >
      <div className="page">
        <header className="page-header">
          <div>
            <h1 className="page-title">处置任务</h1>
            <p className="page-subtitle">任务登记事实、七类处置关系与选定记录正文</p>
          </div>
          <nav className="wc-filter" aria-label="处置域二级入口">
            {[
              { to: "/warnings", label: "预警" },
              { to: "/warnings/tasks", label: "处置任务" },
            ].map((entry) => (
              <Link key={entry.to} className="wc-chip" to={projectPath(entry.to.slice(1))}>
                {entry.label}
              </Link>
            ))}
          </nav>
        </header>

        {invalidSelection ? (
          <Card title="无法定位">
            <p className="ar-note">任务或记录选择缺项、重复、空值或互相矛盾。</p>
          </Card>
        ) : (
          <>
            <PageStateView
              state={task.state}
              title="任务详情"
              emptyMessage="该任务暂无登记事实"
              onRetry={task.retry}
            >
              {(value) => (
                <Card title="任务登记">
                  <dl>
                    <FieldRow label="任务引用">
                      <VersionRefText reference={value.taskRef.reference} />
                    </FieldRow>
                    <FieldRow label="状态">
                      <StatusTag tone={value.status === "open" ? "review" : "success"}>
                        {value.status}
                      </StatusTag>
                    </FieldRow>
                    <FieldRow label="风险输入">
                      <VersionRefText
                        label={value.riskInput.kind}
                        reference={value.riskInput.reference}
                      />
                    </FieldRow>
                    <FieldRow label="空间范围">
                      <VersionRefText reference={value.spatialScopeRef.reference} />
                    </FieldRow>
                    <FieldRow label="登记时间">
                      <span className="mono">{value.occurredAt}</span>
                    </FieldRow>
                    {value.closure === undefined ? null : (
                      <FieldRow label="关闭事实">
                        <dl>
                          <FieldRow label="前驱版本">
                            <VersionRefText reference={value.closure.previousTaskRef.reference} />
                          </FieldRow>
                          <FieldRow label="关闭原因">
                            <span className="mono">{value.closure.reasonCode}</span>
                          </FieldRow>
                          <FieldRow label="操作者">
                            <span className="mono">{value.closure.actorId}</span>
                          </FieldRow>
                          <FieldRow label="发生时间">
                            <span className="mono">{value.closure.occurredAt}</span>
                          </FieldRow>
                        </dl>
                      </FieldRow>
                    )}
                  </dl>
                  {value.closure === undefined ? (
                    <p className="ar-note">
                      关闭只终止该任务后续预警归集，不代表风险解除，也不取消既有运行。
                    </p>
                  ) : null}
                  {value.closure === undefined ? (
                    <div className="ar-form" style={{ marginTop: 12 }}>
                      <label className="ar-field">
                        <span>关闭原因码</span>
                        <input
                          value={closeReason}
                          onChange={(event) => setCloseReason(event.target.value)}
                          disabled={closeAvailability !== "allowed"}
                        />
                      </label>
                      <ConfirmButton
                        label="关闭任务"
                        tone="danger"
                        availability={availabilityFromBusiness(closeAvailability, {
                          kind: "business",
                          capability: "warning-response.record",
                        })}
                        requiredPermission={{
                          kind: "business",
                          capability: "warning-response.record",
                        }}
                        createPlan={() => closePlan(value.taskRef)}
                        submit={async (plan) => {
                          const result = await sendWarningTaskClosure(plan.request);
                          setTick((current) => current + 1);
                          return {
                            kind: "command-result" as const,
                            result: {
                              kind: "task-closure",
                              resultRef: asContractReference(result.warningResponseTaskRef),
                            },
                          };
                        }}
                        scope={scope}
                        intentRevision={closeIdentity}
                        onSucceeded={(result) => {
                          // 关闭后当前任务版本失效：选择新 closed 版本，旧记录选择随之失效。
                          if (
                            result.kind !== "command-result" ||
                            result.result.kind !== "task-closure" ||
                            result.result.resultRef?.kind !== "warning-response-task"
                          )
                            return;
                          const next = new URLSearchParams(searchParams);
                          next.set("version", result.result.resultRef.reference.versionId);
                          next.delete("recordKind");
                          next.delete("recordId");
                          next.delete("recordVersion");
                          setSearchParams(next, { replace: true });
                        }}
                      />
                      <p className="ar-note">
                        关闭是高影响操作：确认后追加新的 closed 版本，当前版本随后失效。
                      </p>
                    </div>
                  ) : null}
                </Card>
              )}
            </PageStateView>

            {taskRef === null ? null : (
              <>
                <Card title="处置事实" style={{ marginTop: 16 }}>
                  <div className="wc-filter" role="group" aria-label="八环事实">
                    <span className="wc-filter-label">事实链</span>
                    {RESPONSE_EIGHT_RING_STEPS.map((step) => (
                      <button
                        key={step}
                        type="button"
                        className={`wc-chip${activeTab === (step === "deviation" ? "feedback" : step) ? " wc-chip--active" : ""}`}
                        onClick={() => selectTab(step === "deviation" ? "feedback" : step)}
                      >
                        {step === "deviation" ? "偏差" : RESPONSE_RELATION_LABELS[step]}
                      </button>
                    ))}
                  </div>
                  <p className="ar-note">
                    八环是可缺席的事实组织，不是必须顺序完成的状态机，也不表达进度。
                  </p>
                  <PageStateView
                    state={relations.state}
                    title="处置关系"
                    emptyMessage="该类关系当前没有已登记引用"
                    onRetry={relations.retry}
                  >
                    {(page) => (
                      <>
                        <ul className="ar-ref-list">
                          {page.relations.refs.map((ref) => (
                            <li
                              key={`${ref.kind}-${ref.reference.entityId}-${ref.reference.versionId}`}
                            >
                              <button
                                type="button"
                                className="ar-chip mono"
                                onClick={() => selectRecord(ref)}
                              >
                                {ref.reference.entityId}
                              </button>
                            </li>
                          ))}
                        </ul>
                        {page.nextCursor === undefined ? null : (
                          <div className="ar-next-page">
                            <button
                              type="button"
                              className="ar-chip"
                              onClick={() => {
                                if (page.nextCursor !== undefined)
                                  setCursorState({ key: relationContext, value: page.nextCursor });
                              }}
                            >
                              续页（{RESPONSE_RELATION_LABELS[activeTab]}）
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </PageStateView>
                </Card>

                <Card title="选定记录" style={{ marginTop: 16 }}>
                  {selectedRecordRef === null && activeTab === "execution" ? (
                    <ResponseExecutionSection context={{ taskRef }} />
                  ) : selectedRecordRef === null ? (
                    <p className="ar-note">从上方关系中选择一条记录查看其正文。</p>
                  ) : (
                    <PageStateView
                      state={located.state}
                      title="记录正文"
                      emptyMessage="该记录暂无登记事实"
                      onRetry={located.retry}
                    >
                      {() => (
                        <div className="ar-scroll">
                          <ResponseRecordBody
                            relation={activeTab}
                            recordRef={selectedRecordRef}
                            taskRef={taskRef}
                          />
                        </div>
                      )}
                    </PageStateView>
                  )}
                </Card>
              </>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}

/** 选定记录正文：按关系类别使用对应的共享正文组件，不另造一份渲染。 */
const ResponseRecordBody = (input: {
  readonly relation: ResponseRelationKind;
  readonly recordRef: KindRef;
  readonly taskRef: KindRef;
}): ReactElement => {
  const recordKind = RESPONSE_RELATION_RECORD_KINDS[input.relation];
  switch (recordKind) {
    case "warning-record":
      return <WarningRecordSection recordRef={input.recordRef} />;
    case "route-decision":
      return <ResponseDecisionBody recordRef={input.recordRef} />;
    case "response-recommendation":
      return <ResponseRecommendationSection recordRef={input.recordRef} />;
    case "effect-forecast":
      return (
        <ResponseForecastSection recordRef={input.recordRef} context={{ taskRef: input.taskRef }} />
      );
    case "execution-record":
      return (
        <ResponseExecutionSection
          recordRef={input.recordRef}
          context={{ taskRef: input.taskRef }}
        />
      );
    case "feedback":
      return <ResponseFeedbackSection recordRef={input.recordRef} />;
    case "calibration-suggestion":
      return <ResponseCalibrationSection recordRef={input.recordRef} />;
    default:
      return <p className="ar-note">该类别暂无独立正文，请按上方引用打开对应的正式记录。</p>;
  }
};

/** 决定正文直接读取 route-decision 自身，不把决定标识当任务标识。 */
function ResponseDecisionBody({ recordRef }: { readonly recordRef: KindRef }) {
  const decision = usePageQuery(
    (projectId, signal) => readWarningDecision(projectId, recordRef, signal),
    [recordRef.reference.entityId, recordRef.reference.versionId],
  );
  return (
    <PageStateView state={decision.state} title="人工决定" onRetry={decision.retry}>
      {(value) => (
        <Card title="人工决定">
          <dl>
            <FieldRow label="决定引用">
              <VersionRefText reference={value.routeDecisionRef.reference} />
            </FieldRow>
            <FieldRow label="决定">
              <StatusTag tone={value.state === "adopted" ? "success" : "review"}>
                {value.state}
              </StatusTag>
            </FieldRow>
            <FieldRow label="操作者">{value.decidedByActorId}</FieldRow>
            <FieldRow label="发生时间">{value.decidedAt}</FieldRow>
            <FieldRow label="原因码">{value.reasonCode}</FieldRow>
            <FieldRow label="正式建议">
              <VersionRefText reference={value.recommendationRef.reference} />
            </FieldRow>
            <FieldRow label="所属任务">
              <VersionRefText reference={value.taskRef.reference} />
            </FieldRow>
            {value.forecastRunRef === undefined ? null : (
              <FieldRow label="预测运行">
                <VersionRefText reference={value.forecastRunRef.reference} />
              </FieldRow>
            )}
          </dl>
        </Card>
      )}
    </PageStateView>
  );
}
