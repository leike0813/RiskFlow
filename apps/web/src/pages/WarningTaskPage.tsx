import { formatLocalDateTimeV1 } from "../components/HistoryBatchList";
import { ObjectScope } from "./responseShared.js";
import { useEffect, useMemo, useState, type ReactElement } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Card } from "../components/Card";
import { PageStateView } from "../components/PageStateView";
import { RiskBadge } from "../components/RiskBadge";
import { StatusTag } from "../components/StatusTag";
import { TechnicalDetails } from "../components/TechnicalDetails";
import {
  ResponseRecommendationSchema,
  WarningRecordSchema,
  type ResponseRecommendation,
} from "@riskflow/contracts/records";
import { useEngineering, usePageQuery, useProjectPath } from "../api/engineering";
import {
  locateWarningResponseRecord,
  readAssessmentRecordCatalog,
  readExecutionRecord,
  readFeedbackRecord,
  readResponseRecommendation,
  readWarningDecision,
  readWarningRecord,
  readRiskRecord,
  readWarningResponseResolve,
  readWarningTask,
  readWarningTaskRelations,
  type ExecutionView,
  type FeedbackView,
  type KindRef,
  type RecordCatalogView,
  type RiskRecordDetailView,
  type WarningResponseResolveView,
  type WarningTaskView,
  type WarningTaskRelationsView,
} from "../api/operations";
import { FieldRow, SemanticNotice } from "./assessmentResponseShared";
import ResponseRiskMainlineSection from "./ResponseRiskMainlineSection";
import ResponseRecommendationSection from "./ResponseRecommendationSection";
import GenerateRecommendation from "./GenerateRecommendation";
import ResponseForecastSection from "./ResponseForecastSection";
import ResponseExecutionSection from "./ResponseExecutionSection";
import ResponseFeedbackSection from "./ResponseFeedbackSection";
import ResponseCalibrationSection from "./ResponseCalibrationSection";
import { WarningRecordSection } from "./WarningDetailPage";
import { CloseTaskForm } from "./ReviewQueueSection";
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

export function EmptyTaskRelations({ relations }: { relations: WarningTaskRelationsView }) {
  if (relations.relationKind !== "recommendation")
    return <p className="ar-note">本环节暂无已登记事实。</p>;
  const check = relations.failedValidation;
  if (!check) return <p className="ar-note">暂无正式建议。</p>;
  const items = [
    {
      key: "trigger-consistency",
      label: "触发指标一致性",
      pass: check.triggerConsistency,
      failHint: "预警指标与措施目标未能匹配。请项目管理员核对指标映射和措施目标。",
    },
    {
      key: "standards-compliance",
      label: "规范合规性",
      pass: check.standardsCompliance,
      failHint: "规范校验未通过。请项目管理员核对已复核的规范依据、工程规则和措施禁忌。",
    },
    {
      key: "site-feasibility",
      label: "现场可执行性",
      pass: check.siteFeasibility,
      failHint: "现场条件未满足。请核对可用资源、工序状态和现场限制。",
    },
  ] as const;
  return (
    <div role="status" className="rf-prop-card is-blocked" data-failed-validation="true">
      <div>
        <strong>建议未通过校验，暂不能送审</strong>
        <p className="ar-note">最近一次可见校验 · {formatLocalDateTimeV1(check.recordedAt)}</p>
      </div>
      <div className="rf-check3-grid" data-validation-check3-grid="true">
        {items.map((item) => (
          <div
            key={item.key}
            className={`rf-check3-item ${item.pass ? "is-pass" : "is-fail"}`}
            data-validation-check={item.key}
            data-validation-pass={item.pass ? "true" : "false"}
          >
            <div className="rf-check3-head">
              <span>{item.label}</span>
              <StatusTag tone={item.pass ? "success" : "failed"}>
                {item.pass ? "通过" : "未通过"}
              </StatusTag>
            </div>
            {!item.pass && <p className="rf-check3-desc">{item.failHint}</p>}
          </div>
        ))}
      </div>
    </div>
  );
}

/** 关系目录的业务摘要：编号只留在技术详情，主标题说清是哪件事。 */
export interface RelationRecordFactsV1 {
  readonly primary: string;
  readonly secondary?: string;
}

export const recommendationRelationFactsV1 = (
  body: Pick<ResponseRecommendation, "implementationOrder" | "measureItems">,
  decisionState?: "adopted" | "declined",
): RelationRecordFactsV1 => {
  const firstId = body.implementationOrder[0];
  const first =
    firstId === undefined
      ? undefined
      : body.measureItems.find((item) => item.measureId === firstId);
  return {
    primary: first?.content ?? "措施内容未登记",
    secondary: `${body.measureItems.length} 项措施 · ${
      decisionState === "adopted" ? "已采纳" : decisionState === "declined" ? "已拒绝" : "待决定"
    }`,
  };
};

export const executionRelationFactsV1 = (
  value: Pick<ExecutionView, "occurredAt" | "source" | "feedbackRefs">,
  spatialScopeName?: string,
): RelationRecordFactsV1 => ({
  primary: `执行 ${formatLocalDateTimeV1(value.occurredAt)}`,
  secondary: `${spatialScopeName ?? "空间名称未登记"} · ${
    value.source.sourceKind === "adopted-recommendation" ? "采纳建议" : "独立行动"
  } · ${value.feedbackRefs.length === 0 ? "待效果复核" : `效果复核 ${value.feedbackRefs.length} 条`}`,
});

export const decisionRelationFactsV1 = (
  value: Pick<Awaited<ReturnType<typeof readWarningDecision>>, "state" | "decidedAt">,
): RelationRecordFactsV1 => ({
  primary: value.state === "adopted" ? "措施已采纳" : "措施已拒绝",
  secondary: formatLocalDateTimeV1(value.decidedAt),
});

export const feedbackRelationFactsV1 = (
  value: Pick<FeedbackView, "occurredAt" | "deviation" | "forecastAvailability">,
): RelationRecordFactsV1 => ({
  primary: `效果复核 ${formatLocalDateTimeV1(value.occurredAt)}`,
  secondary:
    value.deviation === undefined
      ? value.forecastAvailability.kind === "available"
        ? "偏差解释尚未登记"
        : "尚无预测可供对比"
      : "偏差解释已登记",
});

export const warningRelationFactsV1 = (
  value: Pick<Awaited<ReturnType<typeof readWarningRecord>>, "record" | "acknowledgement">,
): RelationRecordFactsV1 => {
  const body = WarningRecordSchema.safeParse(value.record);
  return {
    primary: body.success ? body.data.triggerType : "预警触发类型未登记",
    secondary: value.acknowledgement === undefined ? "待确认预警" : "预警已确认",
  };
};

/** 当前页逐条读取摘要；单条读取失败只回落编号，不影响其它条目。 */
export const readRelationRecordFactsV1 = async (
  projectId: string,
  relation: ResponseRelationKind,
  ref: KindRef,
  signal?: AbortSignal,
  spatialScopeName?: (ref: KindRef) => string | undefined,
): Promise<RelationRecordFactsV1 | null> => {
  switch (relation) {
    case "warning":
      return warningRelationFactsV1(await readWarningRecord(projectId, ref, {}, signal));
    case "recommendation": {
      const value = await readResponseRecommendation(projectId, ref, signal);
      const body = ResponseRecommendationSchema.safeParse(value.recommendation);
      if (!body.success) return { primary: "建议正文结构未登记" };
      const decisionState =
        value.decision.kind === "succeeded" ? value.decision.decision?.state : undefined;
      return recommendationRelationFactsV1(body.data, decisionState);
    }
    case "decision":
      return decisionRelationFactsV1(await readWarningDecision(projectId, ref, signal));
    case "execution": {
      const value = await readExecutionRecord(projectId, ref, {}, signal);
      return executionRelationFactsV1(value, spatialScopeName?.(value.spatialScopeRef));
    }
    case "feedback":
      return feedbackRelationFactsV1(await readFeedbackRecord(projectId, ref, {}, signal));
    default:
      return null;
  }
};

/** 当前页关系条目：摘要读面逐条有界，编号只作追溯辅助留在技术详情。 */
function RelationRecordList({
  relation,
  refs,
  selectedRecordRef,
  onSelect,
}: {
  readonly relation: ResponseRelationKind;
  readonly refs: readonly KindRef[];
  readonly selectedRecordRef: KindRef | null;
  readonly onSelect: (ref: KindRef) => void;
}) {
  const { state: engineering } = useEngineering();
  const [offset, setOffset] = useState(0);
  const page = refs.slice(offset, offset + 5);
  const refsKey = JSON.stringify(page);
  const summaries = usePageQuery<readonly (RelationRecordFactsV1 | null)[]>(
    async (projectId, signal) => {
      const nameOf = (ref: KindRef): string | undefined => {
        if (engineering.kind !== "ready") return undefined;
        return engineering.value.spatialScopes.find(
          (scope) =>
            scope.spatialScopeRef.reference.entityId === ref.reference.entityId &&
            scope.spatialScopeRef.reference.versionId === ref.reference.versionId,
        )?.name;
      };
      return Promise.all(
        page.map((ref) =>
          readRelationRecordFactsV1(projectId, relation, ref, signal, nameOf).catch(() => null),
        ),
      );
    },
    [relation, refsKey, engineering.kind],
  );
  return (
    <>
      <ul className="ar-ref-list" data-relation-records={relation}>
        {page.map((ref, index) => {
          const recordSelected =
            selectedRecordRef !== null &&
            selectedRecordRef.kind === ref.kind &&
            selectedRecordRef.reference.entityId === ref.reference.entityId &&
            selectedRecordRef.reference.versionId === ref.reference.versionId;
          const facts =
            summaries.state.kind === "ready" ? (summaries.state.value[index] ?? null) : null;
          return (
            <li key={`${ref.kind}-${ref.reference.entityId}-${ref.reference.versionId}`}>
              <button
                type="button"
                className={`ar-chip${recordSelected ? " wrt-record-chip--active" : ""}`}
                aria-current={recordSelected ? "true" : undefined}
                data-relation-index={index + 1}
                onClick={() => onSelect(ref)}
              >
                {facts === null
                  ? `${RESPONSE_RELATION_LABELS[relation]} ${index + 1}`
                  : facts.primary}
                {facts?.secondary !== undefined && (
                  <span className="ar-note"> · {facts.secondary}</span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      {offset > 0 && (
        <button className="ar-chip" onClick={() => setOffset(offset - 5)}>
          上一组
        </button>
      )}
      {offset + 5 < refs.length && (
        <button className="ar-chip" onClick={() => setOffset(offset + 5)}>
          下一组
        </button>
      )}
    </>
  );
}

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
                  <ObjectScope unit={value.unit} />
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
                    <FieldRow label="开立时间">{formatLocalDateTimeV1(value.occurredAt)}</FieldRow>
                    {value.closure === undefined ? null : (
                      <>
                        <FieldRow label="关闭时间">
                          {formatLocalDateTimeV1(value.closure.occurredAt)}
                        </FieldRow>
                        <FieldRow label="关闭原因">已登记关闭原因</FieldRow>
                      </>
                    )}
                  </dl>
                  <SemanticNotice tone="warn" title="任务关闭边界">
                    关闭仅表达停止该任务后续预警归集，不表示风险解除或八环全部完成；既有预警、建议、执行与反馈事实均原样保留。
                  </SemanticNotice>
                  {value.closure === undefined &&
                    value.actions.some(
                      (action) =>
                        action.branch === "warning-response.close-task" &&
                        action.availability === "allowed",
                    ) &&
                    searchParams.get("allScopes") !== "1" && (
                      <div style={{ marginTop: 12 }}>
                        <CloseTaskForm
                          task={value}
                          targetLabel={riskEvent ?? "处置任务"}
                          onClosed={(closedTaskRef) => {
                            const next = new URLSearchParams(searchParams);
                            next.set("version", closedTaskRef.reference.versionId);
                            setSearchParams(next, { replace: true });
                          }}
                        />
                      </div>
                    )}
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
                            { label: "关闭原因", value: value.closure.reasonCode },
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
              <Card title="处置闭环（八环事实导航）" style={{ marginTop: 16 }}>
                <p className="ar-note" style={{ marginBottom: 10 }}>
                  八环按真实登记事实分别组织，各环节可缺席、可独立失败，不按完成百分比汇总。
                </p>
                <nav className="rf-ring-rail" aria-label="八环事实" data-response-ring-rail="true">
                  {RESPONSE_EIGHT_RING_STEPS.map((step, index) => {
                    const label = stepLabel(step);
                    const selected = step === activeStep;
                    const readyRelations =
                      selected && relations.state.kind === "ready"
                        ? relations.state.value.relations
                        : undefined;
                    const hasFailedValidation =
                      readyRelations?.relationKind === "recommendation" &&
                      readyRelations.failedValidation !== undefined;
                    const activeModifier =
                      !selected || relations.state.kind === "loading"
                        ? ""
                        : readyRelations !== undefined
                          ? readyRelations.refs.length > 0
                            ? " is-done"
                            : hasFailedValidation
                              ? " is-blocked"
                              : ""
                          : relations.state.kind === "error" || relations.state.kind === "forbidden"
                            ? " is-alert"
                            : "";
                    const subText = !selected
                      ? step === "deviation"
                        ? "共用反馈读面"
                        : "点击读取"
                      : relations.state.kind === "loading"
                        ? "读取中"
                        : readyRelations !== undefined
                          ? readyRelations.refs.length > 0
                            ? `本页 ${readyRelations.refs.length} 条`
                            : hasFailedValidation
                              ? "校验未通过"
                              : "暂无登记"
                          : "读取受限/异常";
                    return (
                      <button
                        key={step}
                        type="button"
                        className={`rf-ring-btn${activeModifier}`}
                        aria-current={selected ? "step" : undefined}
                        data-response-ring={step}
                        onClick={() => selectStep(step)}
                      >
                        <span className="rf-ring-head">
                          <span className="rf-ring-num" aria-hidden="true">
                            {index + 1}
                          </span>
                        </span>
                        <span className="rf-ring-title">{label}</span>
                        <span className="rf-ring-sub">{subText}</span>
                      </button>
                    );
                  })}
                </nav>
                <div className="rf-ring-panel" id={`wrt-step-${activeStep}`}>
                  {(() => {
                    const label = stepLabel(activeStep);
                    return (
                      <>
                        <PageStateView
                          state={relations.state}
                          title={`${label}关系`}
                          emptyMessage="本环节暂无已登记事实。"
                          onRetry={relations.retry}
                        >
                          {(page) => (
                            <>
                              {page.relations.refs.length === 0 ? (
                                <>
                                  <EmptyTaskRelations relations={page.relations} />
                                  {page.relations.relationKind === "recommendation" &&
                                    !cursor &&
                                    loadedTask?.unit &&
                                    searchParams.get("allScopes") !== "1" &&
                                    loadedTask.actions.some(
                                      (a) =>
                                        a.branch === "warning-response.generate-recommendation" &&
                                        a.availability === "allowed",
                                    ) && (
                                      <GenerateRecommendation
                                        key={relationContext}
                                        task={loadedTask}
                                        refresh={relations.retry}
                                      />
                                    )}
                                </>
                              ) : (
                                <>
                                  <RelationRecordList
                                    key={JSON.stringify([relationContext, activeTab, cursor])}
                                    relation={activeTab}
                                    refs={page.relations.refs}
                                    selectedRecordRef={selectedRecordRef}
                                    onSelect={selectRecord}
                                  />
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
                      </>
                    );
                  })()}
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
      <RiskBadge
        levelId={level.levelId}
        ordinal={level.ordinal}
        displayName={`第 ${level.ordinal} 级`}
      />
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
      return (
        <ResponseRecommendationSection
          key={JSON.stringify(input.recordRef)}
          recordRef={input.recordRef}
        />
      );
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
            <FieldRow label="决定时间">{formatLocalDateTimeV1(value.decidedAt)}</FieldRow>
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
