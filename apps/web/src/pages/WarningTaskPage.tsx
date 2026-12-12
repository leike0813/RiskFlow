import { randomId } from "../shared/randomId.js";
import { useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Card } from "../components/Card";
import { ConfirmButton, useProjectConfirmationScope } from "../components/ConfirmButton";
import { PageStateView } from "../components/PageStateView";
import { RiskBadge } from "../components/RiskBadge";
import { StatusTag } from "../components/StatusTag";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { useEngineering, usePageQuery, useProjectPath } from "../api/engineering";
import { clientError, type PreparedCommandV1 } from "../api/client";
import { availabilityFromBusiness } from "../shared/actions.js";
import type { CommandConfirmationPlanV1 } from "../shared/confirmation.js";
import {
  actionAvailability,
  asContractReference,
  locateWarningResponseRecord,
  prepareWarningTaskClosure,
  readAssessmentRecordCatalog,
  readWarningDecision,
  readRiskRecord,
  readWarningResponseResolve,
  readWarningTask,
  readWarningTaskRelations,
  sendWarningTaskClosure,
  type KindRef,
  type RecordCatalogView,
  type RiskRecordDetailView,
  type WarningResponseResolveView,
  type WarningTaskView,
} from "../api/operations";
import { FieldRow } from "./assessmentResponseShared";
import ResponseRiskMainlineSection from "./ResponseRiskMainlineSection";
import ResponseRecommendationSection from "./ResponseRecommendationSection";
import ResponseForecastSection from "./ResponseForecastSection";
import ResponseExecutionSection from "./ResponseExecutionSection";
import ResponseFeedbackSection from "./ResponseFeedbackSection";
import ResponseCalibrationSection from "./ResponseCalibrationSection";
import { WarningRecordSection } from "./WarningDetailPage";
import {
  RESPONSE_EIGHT_RING_STEPS,
  RESPONSE_LATEST_RISK_LEVEL_LABEL,
  RESPONSE_MEASURE_STATUS_FIELD_LABEL,
  RESPONSE_RELATION_KINDS,
  RESPONSE_RELATION_LABELS,
  RESPONSE_RELATION_RECORD_KINDS,
  parseResponseWorkspaceSelection,
  responseLatestRiskLevel,
  responseMeasureStatusLabel,
  responseRecordRef,
  responseRecordSelection,
  type ResponseRelationKind,
} from "./responseShared";
import "./assessment-response.css";

const DECISION_LABEL: Readonly<Record<string, string>> = {
  adopted: "已采纳",
  declined: "已拒绝",
};

type ResponseEightRingStep = (typeof RESPONSE_EIGHT_RING_STEPS)[number];

const relationOfStep = (step: ResponseEightRingStep): ResponseRelationKind =>
  step === "deviation" ? "feedback" : step;

const stepLabel = (step: ResponseEightRingStep): string =>
  step === "deviation" ? "偏差" : RESPONSE_RELATION_LABELS[step];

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

  const loadedTask = task.state.kind === "ready" ? task.state.value : undefined;
  const riskRecord = usePageQuery<RiskRecordDetailView | null>(
    (projectId, signal) =>
      loadedTask?.riskInput.kind === "standardized-risk-record"
        ? readRiskRecord(projectId, { riskRecordRef: loadedTask.riskInput }, signal)
        : Promise.resolve(null),
    [
      loadedTask?.riskInput.kind,
      loadedTask?.riskInput.reference.entityId,
      loadedTask?.riskInput.reference.versionId,
    ],
  );
  const riskEvent =
    riskRecord.state.kind === "ready" ? riskRecord.state.value?.record.riskEvent : undefined;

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

  const stepContext = JSON.stringify([
    taskId,
    selection.version.kind === "selected" ? selection.version.value : "",
    activeTab,
  ]);
  const [stepState, setStepState] = useState<{
    readonly context: string;
    readonly step: ResponseEightRingStep;
  }>();
  // 偏差与反馈共用 feedback 关系；页内保留最后点开的环，URL 仍只表达正式关系。
  const activeStep: ResponseEightRingStep =
    stepState?.context === stepContext ? stepState.step : activeTab;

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
    closeCommand.current = { identity: closeIdentity, id: randomId() };
  }

  const selectTab = (tab: ResponseRelationKind): void => {
    const next = new URLSearchParams(searchParams);
    next.set("tab", tab);
    next.delete("recordKind");
    next.delete("recordId");
    next.delete("recordVersion");
    setSearchParams(next, { replace: false });
  };

  const selectStep = (step: ResponseEightRingStep): void => {
    const relation = relationOfStep(step);
    setStepState({
      context: JSON.stringify([
        taskId,
        selection.version.kind === "selected" ? selection.version.value : "",
        relation,
      ]),
      step,
    });
    selectTab(relation);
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
      summary: {
        action: "关闭处置任务",
        target: "当前处置任务",
        impact: "关闭后停止归集后续预警；风险状态及既有记录保留。",
      },
      externalEffects: ["停止该处置任务后续预警归集；不表示风险解除，不取消既有运行"],
      impact: "high",
      commandId: request.envelope.commandId,
      idempotencyKey: request.envelope.idempotencyKey,
      request,
    };
  };

  return (
    <>
      <div className="page">
        <header className="page-header">
          <div>
            <h1 className="page-title">{riskEvent ?? "处置任务"}</h1>
            <p className="page-subtitle">处置任务 · 预警、建议、执行与反馈</p>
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
                <Card title={riskEvent ?? "任务概览"}>
                  <p className="ar-note">
                    {value.status === "open"
                      ? "该任务正在接收后续预警归集。"
                      : "该任务已停止接收后续预警归集；此状态不表示风险解除，既有事实仍保留。"}
                  </p>
                  <dl style={{ marginTop: 12 }}>
                    <FieldRow label={RESPONSE_MEASURE_STATUS_FIELD_LABEL}>
                      <span data-response-measure-status={value.status}>
                        <StatusTag tone={value.status === "open" ? "review" : "success"}>
                          {responseMeasureStatusLabel(value.status)}
                        </StatusTag>
                      </span>
                    </FieldRow>
                    <FieldRow label={RESPONSE_LATEST_RISK_LEVEL_LABEL}>
                      <LatestRiskLevelField riskInput={value.riskInput} />
                    </FieldRow>
                    <FieldRow label="风险主体">
                      {value.riskInput.kind === "external-risk-event"
                        ? "外部风险事件"
                        : (riskEvent ??
                          (riskRecord.state.kind === "error"
                            ? "风险名称暂不可读"
                            : "正在读取风险名称"))}
                    </FieldRow>
                    <FieldRow label="开立时间">{value.occurredAt.replace("T", " ")}</FieldRow>
                    {value.closure === undefined ? null : (
                      <>
                        <FieldRow label="关闭时间">
                          {value.closure.occurredAt.replace("T", " ")}
                        </FieldRow>
                        <FieldRow label="关闭原因">已登记关闭原因</FieldRow>
                      </>
                    )}
                  </dl>
                  {value.closure === undefined ? (
                    <p className="ar-note" style={{ marginTop: 12 }}>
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
                          actions: ["adopt-and-close-response"],
                        })}
                        requiredPermission={{
                          kind: "business",
                          actions: ["adopt-and-close-response"],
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
                    </div>
                  ) : null}
                  <TechnicalDetails
                    items={[
                      {
                        label: "处置任务",
                        value: `${value.taskRef.reference.entityId} · ${value.taskRef.reference.versionId}`,
                      },
                      {
                        label: "风险输入",
                        value: `${value.riskInput.reference.entityId} · ${value.riskInput.reference.versionId}`,
                      },
                      {
                        label: "空间范围",
                        value: `${value.spatialScopeRef.reference.entityId} · ${value.spatialScopeRef.reference.versionId}`,
                      },
                      ...(value.closure === undefined
                        ? []
                        : [
                            {
                              label: "关闭前任务版本",
                              value: `${value.closure.previousTaskRef.reference.entityId} · ${value.closure.previousTaskRef.reference.versionId}`,
                            },
                            { label: "关闭原因码", value: value.closure.reasonCode },
                            { label: "关闭操作者", value: value.closure.actorId },
                            {
                              label: "关闭审计",
                              value: `${value.closure.auditTrailRef.reference.entityId} · ${value.closure.auditTrailRef.reference.versionId}`,
                            },
                          ]),
                    ]}
                  />
                </Card>
              )}
            </PageStateView>

            {loadedTask === undefined ? null : (
              <ResponseRiskMainlineSection
                riskInput={loadedTask.riskInput}
                taskRef={loadedTask.taskRef}
              />
            )}

            {taskRef === null ? null : (
              <Card title="处置闭环" style={{ marginTop: 16 }}>
                <div role="group" aria-label="八环事实">
                  <ol className="wrt-timeline">
                    {RESPONSE_EIGHT_RING_STEPS.map((step, index) => {
                      const label = stepLabel(step);
                      const selected = step === activeStep;
                      return (
                        <li key={step} className={`wrt-step${selected ? " wrt-step--active" : ""}`}>
                          <span className="wrt-step-index" aria-hidden="true">
                            {String(index + 1).padStart(2, "0")}
                          </span>
                          <span className="wrt-step-rail" aria-hidden="true" />
                          <div className="wrt-step-main">
                            <button
                              type="button"
                              className="wrt-step-button"
                              aria-expanded={selected}
                              onClick={() => selectStep(step)}
                            >
                              {label}
                            </button>
                            {selected ? (
                              <div className="wrt-step-content" id={`wrt-step-${step}`}>
                                <PageStateView
                                  state={relations.state}
                                  title={`${label}关系`}
                                  emptyMessage="本环节暂无已登记事实。"
                                  onRetry={relations.retry}
                                >
                                  {(page) => (
                                    <>
                                      {page.relations.refs.length === 0 ? (
                                        <p className="ar-note">本环节暂无已登记事实。</p>
                                      ) : (
                                        <>
                                          <ul className="ar-ref-list">
                                            {page.relations.refs.map((ref, recordIndex) => {
                                              const recordSelected =
                                                selectedRecordRef !== null &&
                                                selectedRecordRef.kind === ref.kind &&
                                                selectedRecordRef.reference.entityId ===
                                                  ref.reference.entityId &&
                                                selectedRecordRef.reference.versionId ===
                                                  ref.reference.versionId;
                                              return (
                                                <li
                                                  key={`${ref.kind}-${ref.reference.entityId}-${ref.reference.versionId}`}
                                                >
                                                  <button
                                                    type="button"
                                                    className={`ar-chip${recordSelected ? " wrt-record-chip--active" : ""}`}
                                                    aria-current={
                                                      recordSelected ? "true" : undefined
                                                    }
                                                    onClick={() => selectRecord(ref)}
                                                  >
                                                    {label} {recordIndex + 1}
                                                  </button>
                                                </li>
                                              );
                                            })}
                                          </ul>
                                          <TechnicalDetails
                                            items={page.relations.refs.map((ref, recordIndex) => ({
                                              label: `${label} ${recordIndex + 1}`,
                                              value: `${ref.reference.entityId} · ${ref.reference.versionId}`,
                                            }))}
                                          />
                                        </>
                                      )}
                                      {page.nextCursor === undefined ? null : (
                                        <div className="ar-next-page">
                                          <button
                                            type="button"
                                            className="ar-chip"
                                            onClick={() => {
                                              if (page.nextCursor !== undefined)
                                                setCursorState({
                                                  key: relationContext,
                                                  value: page.nextCursor,
                                                });
                                            }}
                                          >
                                            续页（{label}）
                                          </button>
                                        </div>
                                      )}
                                    </>
                                  )}
                                </PageStateView>
                                {selectedRecordRef === null && activeTab === "execution" ? (
                                  <ResponseExecutionSection context={{ taskRef }} />
                                ) : selectedRecordRef === null ? (
                                  relations.state.kind === "ready" &&
                                  relations.state.value.relations.refs.length > 0 ? (
                                    <p className="ar-note">选择一条记录查看正文。</p>
                                  ) : null
                                ) : (
                                  <PageStateView
                                    state={located.state}
                                    title={`${label}正文`}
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
                              </div>
                            ) : null}
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              </Card>
            )}
          </>
        )}
      </div>
    </>
  );
}

/**
 * 最新风险等级行：只读该风险输入最新一条已登记评估记录的冻结矩阵落点。
 *
 * 等级取自评估记录自身冻结的矩阵落点，页面不重算 P/C、不按当前矩阵解释历史记录；
 * 读不到或无权时这一行单独收口，措施状态与其余处置事实照常可用。
 */
function LatestRiskLevelField({ riskInput }: { readonly riskInput: KindRef }): ReactElement {
  const catalog = usePageQuery<RecordCatalogView>(
    (projectId, signal) => readAssessmentRecordCatalog(projectId, { riskInput }, signal),
    [riskInput.kind, riskInput.reference.entityId, riskInput.reference.versionId],
  );
  if (catalog.state.kind !== "ready")
    return (
      <span className="ar-note" data-response-latest-level-state={catalog.state.kind}>
        {catalog.state.kind === "loading"
          ? "正在读取最新风险等级"
          : catalog.state.kind === "idle"
            ? "尚未选择工程"
            : "最新风险等级暂不可读"}
        {catalog.state.kind === "error" || catalog.state.kind === "unavailable" ? (
          <button type="button" className="ar-chip" onClick={catalog.retry}>
            重试
          </button>
        ) : null}
      </span>
    );
  const level = responseLatestRiskLevel(catalog.state.value.items);
  if (level === undefined)
    return (
      <span className="ar-note" data-response-latest-level-state="absent">
        该风险输入暂无已登记评估结论
      </span>
    );
  return (
    <span
      data-response-latest-level-state="present"
      data-response-latest-level-id={level.levelId}
      data-response-latest-level-ordinal={level.ordinal}
    >
      <RiskBadge levelId={level.levelId} ordinal={level.ordinal} />
    </span>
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
          <p className="ar-note">
            本决定只登记对正式处置建议的人工采纳或拒绝；现场执行与效果预测仍是独立事实。
          </p>
          <dl>
            <FieldRow label="决定结论">
              <StatusTag tone={value.state === "adopted" ? "success" : "review"}>
                {DECISION_LABEL[value.state] ?? "人工决定已登记"}
              </StatusTag>
            </FieldRow>
            <FieldRow label="决定时间">{value.decidedAt.replace("T", " ")}</FieldRow>
            <FieldRow label="后续路径">
              {value.state === "adopted"
                ? value.forecastRunRef === undefined
                  ? "已采纳，尚未登记预测运行"
                  : "已采纳，并已建立真实预测运行"
                : "已拒绝，不产生效果预测"}
            </FieldRow>
          </dl>
          <TechnicalDetails
            items={[
              {
                label: "人工决定",
                value: `${value.routeDecisionRef.reference.entityId} · ${value.routeDecisionRef.reference.versionId}`,
              },
              { label: "决定操作者", value: value.decidedByActorId },
              { label: "原因码", value: value.reasonCode },
              {
                label: "正式建议",
                value: `${value.recommendationRef.reference.entityId} · ${value.recommendationRef.reference.versionId}`,
              },
              {
                label: "所属任务",
                value: `${value.taskRef.reference.entityId} · ${value.taskRef.reference.versionId}`,
              },
              ...(value.forecastRunRef === undefined
                ? []
                : [
                    {
                      label: "预测运行",
                      value: `${value.forecastRunRef.reference.entityId} · ${value.forecastRunRef.reference.versionId}`,
                    },
                  ]),
            ]}
          />
        </Card>
      )}
    </PageStateView>
  );
}
