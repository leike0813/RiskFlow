import { randomId } from "../shared/randomId.js";
import { useEffect, useMemo, useRef, useState } from "react";
import { EvidenceReferenceSchema, type EvidenceReference } from "@riskflow/contracts/common";
import { ContentArtifactRefV1Schema, type ContentArtifactRefV1 } from "@riskflow/contracts/ports";
import { Link, useNavigate } from "react-router-dom";
import { Card } from "../components/Card";
import { ConfirmButton, useProjectConfirmationScope } from "../components/ConfirmButton";
import { PageStateView } from "../components/PageStateView";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { useCurrentUnit, useEngineering, usePageQuery, useProjectPath } from "../api/engineering";
import { clientError, type PreparedCommandV1 } from "../api/client";
import { availabilityFromBusiness } from "../shared/actions.js";
import type { CommandConfirmationPlanV1 } from "../shared/confirmation.js";
import {
  actionAvailability,
  asContractReference,
  locateWarningResponseRecord,
  prepareExecutionRecord,
  prepareResponseFeedback,
  readExecutionRecord,
  readFeedbackArtifactCatalog,
  readWarningResponseResolve,
  readWarningTaskRelations,
  readResponseRecommendation,
  readAssessmentRecordCatalog,
  readWarningTask,
  listMonitoringSeries,
  readMonitoringSeriesDetail,
  listKnowledgeDefinitions,
  listSourceCatalog,
  readSourceSegments,
  sendExecutionRecord,
  sendResponseFeedback,
  type KindRef,
  type SourceCatalogItemView,
  type SourceCatalogPageView,
  type SourceSegmentSetView,
  type SourceSegmentView,
} from "../api/operations";
import { FieldCard, FieldRow, NextPageButton, VersionRefText } from "./assessmentResponseShared";
import { buildResponseWorkspacePath } from "./responseShared";
import "./assessment-response.css";

export interface ResponseExecutionSectionContextV1 {
  readonly taskRef?: KindRef;
  readonly executionRef?: KindRef;
}
export interface ResponseExecutionSectionProps {
  readonly recordRef?: KindRef;
  readonly context?: ResponseExecutionSectionContextV1;
  readonly onNavigate?: (path: string) => void;
}

/** 上下文切换重新挂载表单，避免新工程短暂消费旧输入或旧游标。 */
export default function ResponseExecutionSection(props: ResponseExecutionSectionProps) {
  const { selector, context } = useEngineering();
  return (
    <ExecutionContent
      key={JSON.stringify([selector, context.revision, props.recordRef, props.context])}
      {...props}
    />
  );
}

/** 每次只读一页序列及用户所选序列的一页快照，不自动选择最新值。 */
export function ResponseMonitoringPicker({
  label,
  value,
  onChange,
}: {
  readonly label: string;
  readonly value: KindRef | null;
  readonly onChange: (reference: KindRef | null) => void;
}) {
  const [seriesCursor, setSeriesCursor] = useState<string>();
  const [snapshotCursor, setSnapshotCursor] = useState<string>();
  const [seriesRef, setSeriesRef] = useState<KindRef | null>(null);
  const series = usePageQuery(
    (projectId, signal) =>
      listMonitoringSeries(
        projectId,
        seriesCursor === undefined ? {} : { cursor: seriesCursor },
        signal,
      ),
    [seriesCursor],
  );
  const snapshots = usePageQuery(
    (projectId, signal) =>
      seriesRef === null
        ? Promise.resolve(null)
        : readMonitoringSeriesDetail(
            projectId,
            seriesRef,
            signal,
            snapshotCursor === undefined ? {} : { cursor: snapshotCursor },
          ),
    [seriesRef?.reference.entityId, seriesRef?.reference.versionId, snapshotCursor],
  );
  return (
    <fieldset className="ar-form-field">
      <legend>{label}</legend>
      {value === null ? (
        <p className="ar-note">尚未选择监测快照。</p>
      ) : (
        <VersionRefText reference={value.reference} />
      )}
      <PageStateView state={series.state} title="监测序列" onRetry={series.retry}>
        {(page) => (
          <>
            <label className="ar-form-field">
              {`${label}序列`}
              <select
                value={seriesRef === null ? "" : JSON.stringify(seriesRef)}
                onChange={(event) => {
                  setSeriesRef(
                    page.items.find(
                      (item) => JSON.stringify(item.monitoringSeriesRef) === event.target.value,
                    )?.monitoringSeriesRef ?? null,
                  );
                  setSnapshotCursor(undefined);
                  onChange(null);
                }}
              >
                <option value="">请选择监测序列</option>
                {page.items.map((item) => (
                  <option
                    key={JSON.stringify(item.monitoringSeriesRef)}
                    value={JSON.stringify(item.monitoringSeriesRef)}
                  >
                    {item.monitoringObject} · {item.monitoringIndicator}
                  </option>
                ))}
              </select>
            </label>
            {page.nextCursor === undefined ? null : (
              <button
                type="button"
                className="ar-chip"
                onClick={() => setSeriesCursor(page.nextCursor)}
              >
                续页（{label}序列）
              </button>
            )}
          </>
        )}
      </PageStateView>
      {seriesRef === null ? null : (
        <PageStateView state={snapshots.state} title={label} onRetry={snapshots.retry}>
          {(page) =>
            page === null ? null : (
              <>
                <label className="ar-form-field">
                  {`${label}快照`}
                  <select
                    value={value === null ? "" : JSON.stringify(value)}
                    onChange={(event) =>
                      onChange(
                        page.snapshots.find(
                          (item) =>
                            JSON.stringify(item.monitoringSnapshotRef) === event.target.value,
                        )?.monitoringSnapshotRef ?? null,
                      )
                    }
                  >
                    <option value="">请选择精确快照</option>
                    {page.snapshots.map((item) => (
                      <option
                        key={JSON.stringify(item.monitoringSnapshotRef)}
                        value={JSON.stringify(item.monitoringSnapshotRef)}
                      >
                        {item.cutoff} ·{" "}
                        {item.availability === "available"
                          ? "可用"
                          : item.availability === "partial"
                            ? "部分可用"
                            : "不可用"}
                      </option>
                    ))}
                  </select>
                </label>
                {page.nextCursor === undefined ? null : (
                  <button
                    type="button"
                    className="ar-chip"
                    onClick={() => setSnapshotCursor(page.nextCursor)}
                  >
                    续页（{label}快照）
                  </button>
                )}
              </>
            )
          }
        </PageStateView>
      )}
    </fieldset>
  );
}

interface SelectedEvidenceView {
  readonly reference: EvidenceReference;
  readonly sourceLabel: string;
  readonly heading: string;
}

const evidenceKey = (reference: EvidenceReference): string =>
  JSON.stringify([
    reference.sourceVersion.entityId,
    reference.sourceVersion.versionId,
    reference.locator.sourceSegmentId,
  ]);

const sourceLabel = (item: SourceCatalogItemView): string => item.sourceName ?? "资料名称未登记";

const segmentHeading = (segment: SourceSegmentView): string =>
  `${segment.headingPath.join(" / ") || segment.chapterId}${
    segment.pageNumber === undefined ? "" : ` · 第 ${segment.pageNumber} 页`
  }`;

const SEGMENT_KIND_LABEL: Readonly<Record<string, string>> = {
  chapter: "章节",
  table: "表格",
  "monitoring-window": "监测时段",
};

/** 来源资料有界分页；选中来源后再读该资料的一页段结构，不扫描全库。 */
function ResponseEvidencePicker({
  value,
  onChange,
}: {
  readonly value: readonly SelectedEvidenceView[];
  readonly onChange: (next: readonly SelectedEvidenceView[]) => void;
}) {
  const [cursor, setCursor] = useState<string>();
  const [activeSource, setActiveSource] = useState<SourceCatalogItemView | null>(null);
  const sources = usePageQuery<SourceCatalogPageView>(
    (projectId, signal) =>
      listSourceCatalog(projectId, cursor === undefined ? {} : { cursor }, signal),
    [cursor],
  );
  const segments = usePageQuery<SourceSegmentSetView | null>(
    (projectId, signal) =>
      activeSource === null || activeSource.sourceSegmentSetRef === undefined
        ? Promise.resolve(null)
        : readSourceSegments(
            projectId,
            activeSource.sourceSegmentSetRef,
            activeSource.sourceVersionRef,
            signal,
          ),
    [
      activeSource?.sourceVersionRef.reference.entityId,
      activeSource?.sourceVersionRef.reference.versionId,
      activeSource?.sourceSegmentSetRef?.reference.entityId,
      activeSource?.sourceSegmentSetRef?.reference.versionId,
    ],
  );
  const toggle = (item: SourceCatalogItemView, segment: SourceSegmentView): void => {
    const parsed = EvidenceReferenceSchema.safeParse({
      locator: { sourceSegmentId: segment.sourceSegmentId },
      sourceVersion: item.sourceVersionRef.reference,
    });
    if (!parsed.success) return;
    const key = evidenceKey(parsed.data);
    onChange(
      value.some((selected) => evidenceKey(selected.reference) === key)
        ? value.filter((selected) => evidenceKey(selected.reference) !== key)
        : [
            ...value,
            {
              reference: parsed.data,
              sourceLabel: sourceLabel(item),
              heading: segmentHeading(segment),
            },
          ],
    );
  };
  return (
    <fieldset className="ar-form-field">
      <legend>执行证据</legend>
      {value.length === 0 ? (
        <p className="ar-note">尚未选择执行证据。</p>
      ) : (
        <ul className="ar-ref-list">
          {value.map((selected) => (
            <li key={evidenceKey(selected.reference)}>
              {selected.sourceLabel} · {selected.heading}
              <TechnicalDetails
                items={[
                  {
                    label: "证据来源段",
                    value: `${selected.reference.sourceVersion.entityId} · ${selected.reference.sourceVersion.versionId} · ${selected.reference.locator.sourceSegmentId}`,
                  },
                ]}
              />
              <button
                type="button"
                className="ar-chip"
                onClick={() =>
                  onChange(
                    value.filter(
                      (item) => evidenceKey(item.reference) !== evidenceKey(selected.reference),
                    ),
                  )
                }
              >
                移除
              </button>
            </li>
          ))}
        </ul>
      )}
      <PageStateView
        state={sources.state}
        title="来源资料"
        emptyMessage="当前工程暂无已登记资料"
        onRetry={sources.retry}
      >
        {(page) => (
          <>
            <label className="ar-form-field">
              来源资料
              <select
                value={activeSource === null ? "" : JSON.stringify(activeSource.sourceVersionRef)}
                onChange={(event) => {
                  const found = page.items.find(
                    (item) => JSON.stringify(item.sourceVersionRef) === event.target.value,
                  );
                  setActiveSource(found ?? null);
                }}
              >
                <option value="">请选择来源资料</option>
                {page.items.map((item) => (
                  <option
                    key={JSON.stringify(item.sourceVersionRef)}
                    value={JSON.stringify(item.sourceVersionRef)}
                  >
                    {sourceLabel(item)} · {item.documentType ?? "类型未登记"} ·{" "}
                    {item.formedAt === undefined
                      ? "时间未登记"
                      : item.formedAt.slice(0, 16).replace("T", " ")}
                  </option>
                ))}
              </select>
            </label>
            {activeSource !== null && (
              <TechnicalDetails
                items={[
                  {
                    label: "资料版本",
                    value: `${activeSource.sourceVersionRef.reference.entityId} · ${activeSource.sourceVersionRef.reference.versionId}`,
                  },
                ]}
              />
            )}
            <NextPageButton
              nextCursor={page.nextCursor}
              onContinue={setCursor}
              label="续页（来源资料）"
            />
          </>
        )}
      </PageStateView>
      {activeSource === null ? null : activeSource.sourceSegmentSetRef === undefined ? (
        <p className="ar-note">该资料尚未登记可选择的资料段。</p>
      ) : (
        <PageStateView
          state={segments.state}
          title="资料段"
          emptyMessage="该资料暂无已登记资料段"
          onRetry={segments.retry}
        >
          {(page) =>
            page === null ? null : (
              <ul className="ar-ref-list">
                {page.segments.map((segment) => {
                  const selected = value.some(
                    (item) =>
                      item.reference.locator.sourceSegmentId === segment.sourceSegmentId &&
                      item.reference.sourceVersion.entityId ===
                        activeSource.sourceVersionRef.reference.entityId &&
                      item.reference.sourceVersion.versionId ===
                        activeSource.sourceVersionRef.reference.versionId,
                  );
                  return (
                    <li key={segment.sourceSegmentId}>
                      <label>
                        <input
                          type="checkbox"
                          checked={selected}
                          onChange={() => toggle(activeSource, segment)}
                        />{" "}
                        {segmentHeading(segment)}
                        {"（"}
                        {SEGMENT_KIND_LABEL[segment.kind] ?? "资料段"}
                        {"）"}
                      </label>
                    </li>
                  );
                })}
              </ul>
            )
          }
        </PageStateView>
      )}
    </fieldset>
  );
}

function ExecutionContent({ recordRef, context, onNavigate }: ResponseExecutionSectionProps) {
  const projectPath = useProjectPath();
  const navigate = useNavigate();
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const identities = useRef(new Map<string, { key: string; id: string }>());
  const commandId = (prefix: string, input: unknown): string => {
    const key = JSON.stringify(input);
    const previous = identities.current.get(prefix);
    if (previous?.key === key) return previous.id;
    const id = `${prefix}-${randomId()}`;
    identities.current.set(prefix, { key, id });
    return id;
  };
  const [mode, setMode] = useState<"adopted-recommendation" | "independent-action">(
    "adopted-recommendation",
  );
  const [recommendationRef, setRecommendationRef] = useState<KindRef | null>(null);
  const [measureRefs, setMeasureRefs] = useState<KindRef[]>([]);
  const [executedAt, setExecutedAt] = useState("");
  const [selectedEvidence, setSelectedEvidence] = useState<readonly SelectedEvidenceView[]>([]);
  const [feedbackArtifact, setFeedbackArtifact] = useState<ContentArtifactRefV1 | null>(null);
  const [artifactCursor, setArtifactCursor] = useState<string>();
  const [snapshotRef, setSnapshotRef] = useState<KindRef | null>(null);
  const [assessmentRef, setAssessmentRef] = useState<KindRef | null>(null);
  const [feedbackAt, setFeedbackAt] = useState("");
  const [feedbackCursor, setFeedbackCursor] = useState<string>();
  const [recommendationCursor, setRecommendationCursor] = useState<string>();
  const [measureCursor, setMeasureCursor] = useState<string>();
  const [assessmentCursor, setAssessmentCursor] = useState<string>();
  const executionRef = recordRef === undefined ? null : (context?.executionRef ?? recordRef);
  const artifacts = usePageQuery(
    (projectId, signal) =>
      executionRef === null
        ? Promise.resolve(null)
        : readFeedbackArtifactCatalog(projectId, artifactCursor, signal),
    [executionRef?.reference.entityId, executionRef?.reference.versionId, artifactCursor],
  );
  const execution = usePageQuery(
    (projectId, signal) =>
      executionRef === null
        ? Promise.resolve(null)
        : readExecutionRecord(
            projectId,
            executionRef,
            feedbackCursor === undefined ? {} : { feedbackCursor },
            signal,
          ),
    [executionRef?.reference.entityId, executionRef?.reference.versionId, feedbackCursor],
  );
  const located = usePageQuery(
    (projectId, signal) =>
      executionRef === null
        ? Promise.resolve(null)
        : locateWarningResponseRecord(
            projectId,
            executionRef,
            context?.taskRef === undefined ? {} : { warningResponseTaskRef: context.taskRef },
            signal,
          ),
    [
      executionRef?.reference.entityId,
      executionRef?.reference.versionId,
      context?.taskRef?.reference.entityId,
      context?.taskRef?.reference.versionId,
    ],
  );
  const taskRef =
    context?.taskRef ??
    (located.state.kind === "ready" && located.state.value?.location.kind === "task"
      ? located.state.value.location.taskRef
      : undefined);
  const resolve = usePageQuery(
    (projectId, signal) =>
      taskRef === undefined
        ? Promise.resolve(null)
        : readWarningResponseResolve(
            projectId,
            { targetKind: "task", ...taskRef.reference },
            signal,
          ),
    [taskRef?.reference.entityId, taskRef?.reference.versionId],
  );
  const task = usePageQuery(
    (projectId, signal) =>
      taskRef === undefined ? Promise.resolve(null) : readWarningTask(projectId, taskRef, signal),
    [taskRef?.reference.entityId, taskRef?.reference.versionId],
  );
  const recommendations = usePageQuery(
    (projectId, signal) =>
      taskRef === undefined || mode !== "adopted-recommendation"
        ? Promise.resolve(null)
        : readWarningTaskRelations(
            projectId,
            taskRef,
            "recommendation",
            recommendationCursor === undefined ? {} : { cursor: recommendationCursor },
            signal,
          ),
    [taskRef?.reference.entityId, taskRef?.reference.versionId, mode, recommendationCursor],
  );
  const selectedRecommendation = usePageQuery(
    (projectId, signal) =>
      recommendationRef === null
        ? Promise.resolve(null)
        : readResponseRecommendation(projectId, recommendationRef, signal),
    [recommendationRef?.reference.entityId, recommendationRef?.reference.versionId],
  );
  const measures = usePageQuery(
    (projectId, signal) =>
      mode !== "independent-action"
        ? Promise.resolve(null)
        : listKnowledgeDefinitions(
            projectId,
            {
              definitionType: "measure-library",
              lifecycleStatus: "published",
              ...(measureCursor === undefined ? {} : { cursor: measureCursor }),
            },
            signal,
          ),
    [mode, measureCursor],
  );
  const actualAssessments = usePageQuery(
    (projectId, signal) =>
      executionRef === null
        ? Promise.resolve(null)
        : readAssessmentRecordCatalog(
            projectId,
            {
              ...(task.state.kind === "ready" && task.state.value !== null
                ? { riskInput: task.state.value.riskInput }
                : {}),
              ...(assessmentCursor === undefined ? {} : { cursor: assessmentCursor }),
            },
            signal,
          ),
    [
      executionRef?.reference.entityId,
      executionRef?.reference.versionId,
      task.state.kind === "ready" ? JSON.stringify(task.state.value?.riskInput) : "",
      assessmentCursor,
    ],
  );
  const evidence = useMemo(() => {
    const parsed = EvidenceReferenceSchema.array()
      .min(1)
      .safeParse(selectedEvidence.map((item) => item.reference));
    return parsed.success ? parsed.data : null;
  }, [selectedEvidence]);
  const scope = useProjectConfirmationScope();
  const currentUnit = useCurrentUnit();
  const executionUnit =
    mode === "adopted-recommendation" && selectedRecommendation.state.kind === "ready"
      ? (selectedRecommendation.state.value?.unit ?? currentUnit)
      : currentUnit;
  const actorId = resolve.state.kind === "ready" ? (resolve.state.value?.actorId ?? "") : "";
  const executionActions =
    resolve.state.kind === "ready" ? (resolve.state.value?.actions ?? []) : [];
  const feedbackActions =
    execution.state.kind === "ready" ? (execution.state.value?.actions ?? []) : [];
  const adopted =
    selectedRecommendation.state.kind === "ready" &&
    selectedRecommendation.state.value?.decision.kind === "succeeded" &&
    selectedRecommendation.state.value.decision.decision?.state === "adopted";
  const executionComplete =
    executionUnit !== undefined &&
    evidence !== null &&
    Number.isFinite(Date.parse(executedAt)) &&
    (mode === "adopted-recommendation"
      ? recommendationRef !== null && adopted
      : measureRefs.length > 0);
  const feedbackComplete =
    currentUnit !== undefined &&
    feedbackArtifact !== null &&
    snapshotRef !== null &&
    assessmentRef !== null &&
    Number.isFinite(Date.parse(feedbackAt));
  const executionPlan = (): CommandConfirmationPlanV1<PreparedCommandV1> => {
    if (scope?.kind !== "project" || !executionComplete || evidence === null)
      throw clientError("CONTRACT_INVALID");
    const actionSource =
      mode === "adopted-recommendation" && recommendationRef !== null
        ? { kind: "adopted-recommendation" as const, responseRecommendationRef: recommendationRef }
        : { kind: "independent-action" as const, measureReleaseRefs: measureRefs };
    const request = prepareExecutionRecord(scope.projectId, {
      unit: executionUnit,
      commandId: commandId("execution", [actionSource, actorId, executedAt, evidence]),
      actionSource,
      executedByActorId: actorId,
      occurredAt: new Date(executedAt).toISOString(),
      evidenceReferences: evidence,
    });
    return {
      confirmationId: `confirm-${request.envelope.commandId}`,
      operationId: "warning-response.record-execution",
      scope,
      targets:
        actionSource.kind === "adopted-recommendation"
          ? [asContractReference(actionSource.responseRecommendationRef)]
          : actionSource.measureReleaseRefs.map(asContractReference),
      inputVersions: evidence.map((item) => item.sourceVersion),
      expectedFacts: ["execution-record:v1"],
      summary: {
        action: "登记执行",
        target: "已选择的处置措施",
        impact: "保存执行人、执行时间及证据，不自动关闭任务。",
      },
      externalEffects: ["登记人工执行事实，不自动采纳建议或关闭任务"],
      impact: "standard",
      commandId: request.envelope.commandId,
      idempotencyKey: request.envelope.idempotencyKey,
      request,
    };
  };
  const feedbackPlan = (target: KindRef): CommandConfirmationPlanV1<PreparedCommandV1> => {
    if (
      scope?.kind !== "project" ||
      !feedbackComplete ||
      feedbackArtifact === null ||
      snapshotRef === null ||
      assessmentRef === null
    )
      throw clientError("CONTRACT_INVALID");
    const request = prepareResponseFeedback(scope.projectId, {
      unit: currentUnit,
      commandId: commandId("feedback", [
        target,
        feedbackArtifact,
        snapshotRef,
        assessmentRef,
        feedbackAt,
      ]),
      executionRecordRef: target,
      postActionMonitoringSnapshotRef: snapshotRef,
      feedbackArtifactRef: feedbackArtifact,
      actualAssessmentRecordRef: assessmentRef,
      occurredAt: new Date(feedbackAt).toISOString(),
    });
    return {
      confirmationId: `confirm-${request.envelope.commandId}`,
      operationId: "warning-response.record-feedback",
      scope,
      targets: [target, feedbackArtifact, snapshotRef, assessmentRef].map(asContractReference),
      inputVersions: [target.reference],
      expectedFacts: ["feedback:v1"],
      summary: {
        action: "登记处置反馈",
        target: "当前执行记录",
        impact: "保存执行后监测及实际评估，按已有策略检查偏差。",
      },
      externalEffects: ["登记正式反馈；偏差按冻结策略计算"],
      impact: "standard",
      commandId: request.envelope.commandId,
      idempotencyKey: request.envelope.idempotencyKey,
      request,
    };
  };
  const go = (path: string) => {
    if (!alive.current) return;
    const target = projectPath(path);
    if (onNavigate === undefined) navigate(target);
    else onNavigate(target);
  };
  const recordPath = (
    kind: "execution-record" | "feedback",
    reference: KindRef["reference"],
    independent = false,
  ) =>
    taskRef === undefined || independent
      ? kind === "execution-record"
        ? `response/executions/register?execution=${encodeURIComponent(reference.entityId)}&version=${encodeURIComponent(reference.versionId)}`
        : `response/feedback/${encodeURIComponent(reference.entityId)}?version=${encodeURIComponent(reference.versionId)}`
      : buildResponseWorkspacePath({
          taskId: taskRef.reference.entityId,
          version: taskRef.reference.versionId,
          tab: kind === "execution-record" ? "execution" : "feedback",
          record: {
            recordKind: kind,
            recordId: reference.entityId,
            recordVersion: reference.versionId,
          },
        });
  const clearInputs = () => {
    setFeedbackArtifact(null);
    setArtifactCursor(undefined);
    setRecommendationRef(null);
    setMeasureRefs([]);
    setExecutedAt("");
    setSelectedEvidence([]);
    setSnapshotRef(null);
    setAssessmentRef(null);
    setFeedbackAt("");
    setFeedbackCursor(undefined);
    setMeasureCursor(undefined);
    setAssessmentCursor(undefined);
  };
  return (
    <>
      {taskRef === undefined ? (
        executionRef === null ? (
          <p className="ar-note">请从处置任务选择执行登记入口。</p>
        ) : null
      ) : (
        <Card title="登记执行">
          <PageStateView state={resolve.state} title="任务与建议" onRetry={resolve.retry}>
            {(value) =>
              value === null ? null : (
                <>
                  <dl>
                    <FieldRow label="处置任务">
                      <VersionRefText reference={taskRef.reference} />
                    </FieldRow>
                    <FieldRow label="执行登记">由当前登录账号登记</FieldRow>
                    <TechnicalDetails items={[{ label: "登记账号", value: actorId }]} />
                  </dl>
                  <div className="ar-two-col">
                    <FieldCard title="输入">
                      <label className="ar-form-field">
                        执行来源
                        <select
                          value={mode}
                          onChange={(event) => {
                            clearInputs();
                            setRecommendationCursor(undefined);
                            setMode(event.target.value as typeof mode);
                          }}
                        >
                          <option value="adopted-recommendation">已采纳建议</option>
                          <option value="independent-action">独立行动（已发布措施）</option>
                        </select>
                      </label>
                      {mode === "adopted-recommendation" ? (
                        <PageStateView
                          state={recommendations.state}
                          title="正式建议"
                          onRetry={recommendations.retry}
                        >
                          {(page) =>
                            page === null ? null : (
                              <>
                                <label className="ar-form-field">
                                  正式建议
                                  <select
                                    value={
                                      recommendationRef === null
                                        ? ""
                                        : JSON.stringify(recommendationRef)
                                    }
                                    onChange={(event) => {
                                      const ref =
                                        page.relations.refs.find(
                                          (item) => JSON.stringify(item) === event.target.value,
                                        ) ?? null;
                                      clearInputs();
                                      setRecommendationRef(ref);
                                    }}
                                  >
                                    <option value="">请选择正式建议</option>
                                    {page.relations.refs.map((ref, index) => (
                                      <option key={JSON.stringify(ref)} value={JSON.stringify(ref)}>
                                        正式建议 {index + 1} · 版本 {ref.reference.versionId}
                                      </option>
                                    ))}
                                  </select>
                                </label>
                                {page.nextCursor === undefined ? null : (
                                  <button
                                    type="button"
                                    className="ar-chip"
                                    onClick={() => setRecommendationCursor(page.nextCursor)}
                                  >
                                    续页（建议选择）
                                  </button>
                                )}
                                {recommendationRef === null ? null : (
                                  <PageStateView
                                    state={selectedRecommendation.state}
                                    title="建议决定"
                                    onRetry={selectedRecommendation.retry}
                                  >
                                    {() => (
                                      <p className="ar-note">
                                        {adopted
                                          ? "该建议已经采纳。"
                                          : "建议尚未采纳或决定来源不可用，不能登记执行。"}
                                      </p>
                                    )}
                                  </PageStateView>
                                )}
                              </>
                            )
                          }
                        </PageStateView>
                      ) : (
                        <PageStateView
                          state={measures.state}
                          title="已发布措施"
                          onRetry={measures.retry}
                        >
                          {(page) =>
                            page === null ? null : (
                              <>
                                <ul className="ar-ref-list">
                                  {page.items
                                    .flatMap((item) =>
                                      item.currentReleaseRef === undefined
                                        ? []
                                        : [item.currentReleaseRef],
                                    )
                                    .map((release, index) => {
                                      const ref = {
                                        kind: "measure-library-release",
                                        reference: release.reference,
                                      };
                                      const selected = measureRefs.some(
                                        (item) => JSON.stringify(item) === JSON.stringify(ref),
                                      );
                                      return (
                                        <li key={JSON.stringify(ref)}>
                                          <label>
                                            <input
                                              type="checkbox"
                                              checked={selected}
                                              onChange={() =>
                                                setMeasureRefs(
                                                  selected
                                                    ? measureRefs.filter(
                                                        (item) =>
                                                          JSON.stringify(item) !==
                                                          JSON.stringify(ref),
                                                      )
                                                    : [...measureRefs, ref],
                                                )
                                              }
                                            />
                                            措施库 {index + 1} · 版本 {release.reference.versionId}
                                          </label>
                                        </li>
                                      );
                                    })}
                                </ul>
                                <p className="ar-note">已选择 {measureRefs.length} 项措施发布。</p>
                                {page.nextCursor === undefined ? null : (
                                  <button
                                    type="button"
                                    className="ar-chip"
                                    onClick={() => setMeasureCursor(page.nextCursor)}
                                  >
                                    续页（措施发布）
                                  </button>
                                )}
                              </>
                            )
                          }
                        </PageStateView>
                      )}
                      <label className="ar-form-field">
                        执行发生时间
                        <input
                          type="datetime-local"
                          step="0.001"
                          value={executedAt}
                          onChange={(event) => setExecutedAt(event.target.value)}
                        />
                      </label>
                      <ResponseEvidencePicker
                        value={selectedEvidence}
                        onChange={setSelectedEvidence}
                      />
                    </FieldCard>
                    <FieldCard title="登记">
                      <p className="ar-note">执行身份取当前已核实主体，不可自由编辑。</p>
                      <ConfirmButton
                        label="登记执行"
                        availability={availabilityFromBusiness(
                          actionAvailability(
                            executionActions,
                            "warning-response.record-execution",
                          ) === "allowed" && executionComplete
                            ? "allowed"
                            : "business-unavailable",
                          { kind: "business", actions: ["record-execution-and-feedback"] },
                        )}
                        requiredPermission={{
                          kind: "business",
                          actions: ["record-execution-and-feedback"],
                        }}
                        scope={scope}
                        intentRevision={JSON.stringify([
                          mode,
                          recommendationRef,
                          measureRefs,
                          executedAt,
                          selectedEvidence.map((item) => item.reference),
                        ])}
                        createPlan={executionPlan}
                        submit={async (plan) => ({
                          kind: "reference",
                          resultRef: asContractReference(
                            (await sendExecutionRecord(plan.request)).executionRecordRef,
                          ),
                        })}
                        onSucceeded={(result) => {
                          if (result.kind === "reference" && "reference" in result.resultRef)
                            go(
                              recordPath(
                                "execution-record",
                                result.resultRef.reference,
                                mode === "independent-action",
                              ),
                            );
                        }}
                      />
                    </FieldCard>
                  </div>
                </>
              )
            }
          </PageStateView>
        </Card>
      )}
      {executionRef === null ? null : (
        <Card title="执行记录与反馈" style={{ marginTop: 16 }}>
          <PageStateView state={execution.state} title="执行记录" onRetry={execution.retry}>
            {(value) =>
              value === null ? null : (
                <>
                  <dl>
                    <FieldRow label="执行引用">
                      <VersionRefText reference={value.executionRecordRef.reference} />
                    </FieldRow>
                    <FieldRow label="来源">
                      {value.source.sourceKind === "adopted-recommendation" ? (
                        <VersionRefText reference={value.source.recommendationRef.reference} />
                      ) : (
                        <ul className="ar-ref-list">
                          {value.source.measureReleaseRefs.map((ref) => (
                            <li key={JSON.stringify(ref)}>
                              <VersionRefText reference={ref.reference} />
                            </li>
                          ))}
                        </ul>
                      )}
                    </FieldRow>
                    <TechnicalDetails
                      items={[
                        { label: "执行账号", value: value.executedByActorId },
                        { label: "登记账号", value: value.recordedByActorId },
                      ]}
                    />
                    <FieldRow label="发生时间">{value.occurredAt}</FieldRow>
                    <FieldRow label="证据引用">
                      共 {value.evidenceReferences.length} 条已登记证据
                      <TechnicalDetails
                        items={value.evidenceReferences.map((ref, index) => ({
                          label: `执行证据 ${index + 1}`,
                          value: `${ref.sourceVersionRef.entityId} · ${ref.sourceVersionRef.versionId} · ${ref.sourceSegmentId}`,
                        }))}
                      />
                    </FieldRow>
                  </dl>
                  <div className="ar-two-col">
                    <FieldCard title="登记反馈输入">
                      <PageStateView
                        state={artifacts.state}
                        title="反馈资料"
                        onRetry={artifacts.retry}
                      >
                        {(page) =>
                          page === null ? null : (
                            <>
                              <label className="ar-form-field">
                                反馈资料
                                <select
                                  value={
                                    feedbackArtifact === null
                                      ? ""
                                      : JSON.stringify(feedbackArtifact)
                                  }
                                  onChange={(event) => {
                                    const item = page.items.find(
                                      (entry) =>
                                        JSON.stringify(entry.artifactRef) === event.target.value,
                                    );
                                    setFeedbackArtifact(
                                      item === undefined
                                        ? null
                                        : ContentArtifactRefV1Schema.parse(item.artifactRef),
                                    );
                                  }}
                                >
                                  <option value="">请选择已登记的反馈资料</option>
                                  {feedbackArtifact !== null &&
                                  !page.items.some(
                                    (item) =>
                                      JSON.stringify(item.artifactRef) ===
                                      JSON.stringify(feedbackArtifact),
                                  ) ? (
                                    <option value={JSON.stringify(feedbackArtifact)}>
                                      已选择的反馈资料
                                    </option>
                                  ) : null}
                                  {page.items.map((item) => (
                                    <option
                                      key={JSON.stringify(item.artifactRef)}
                                      value={JSON.stringify(item.artifactRef)}
                                    >
                                      反馈资料 · {item.recordedAt.slice(0, 19).replace("T", " ")} ·{" "}
                                      {item.mediaType}
                                    </option>
                                  ))}
                                </select>
                              </label>
                              {page.items.length === 0 ? (
                                <p className="ar-note">
                                  当前来源范围内没有可选择的反馈资料，可在顶栏工程菜单中调整来源。
                                </p>
                              ) : null}
                              <NextPageButton
                                nextCursor={page.nextCursor}
                                onContinue={setArtifactCursor}
                              />
                            </>
                          )
                        }
                      </PageStateView>
                      {feedbackArtifact === null ? null : (
                        <TechnicalDetails
                          items={[
                            {
                              label: "反馈资料",
                              value: `${feedbackArtifact.reference.entityId}@${feedbackArtifact.reference.versionId}`,
                            },
                          ]}
                        />
                      )}
                      <ResponseMonitoringPicker
                        label="处置后监测"
                        value={snapshotRef}
                        onChange={(reference) => {
                          setSnapshotRef(reference);
                          setAssessmentRef(null);
                          setAssessmentCursor(undefined);
                        }}
                      />
                      <PageStateView
                        state={actualAssessments.state}
                        title="实际评估"
                        onRetry={actualAssessments.retry}
                      >
                        {(page) =>
                          page === null ? null : (
                            <>
                              <label className="ar-form-field">
                                实际评估记录
                                <select
                                  value={
                                    assessmentRef === null ? "" : JSON.stringify(assessmentRef)
                                  }
                                  onChange={(event) =>
                                    setAssessmentRef(
                                      page.items.find(
                                        (item) =>
                                          JSON.stringify(item.assessmentRecordRef) ===
                                          event.target.value,
                                      )?.assessmentRecordRef ?? null,
                                    )
                                  }
                                >
                                  <option value="">请选择实际评估记录</option>
                                  {page.items.map((item) => (
                                    <option
                                      key={JSON.stringify(item.assessmentRecordRef)}
                                      value={JSON.stringify(item.assessmentRecordRef)}
                                    >
                                      {item.riskEventSummary ?? "实际评估"} ·{" "}
                                      {item.occurredAt.slice(0, 19).replace("T", " ")}
                                    </option>
                                  ))}
                                </select>
                              </label>
                              {page.nextCursor === undefined ? null : (
                                <button
                                  type="button"
                                  className="ar-chip"
                                  onClick={() => setAssessmentCursor(page.nextCursor)}
                                >
                                  续页（实际评估）
                                </button>
                              )}
                            </>
                          )
                        }
                      </PageStateView>
                      <label className="ar-form-field">
                        反馈发生时间
                        <input
                          type="datetime-local"
                          step="0.001"
                          value={feedbackAt}
                          onChange={(event) => setFeedbackAt(event.target.value)}
                        />
                      </label>
                    </FieldCard>
                    <FieldCard title="已登记反馈">
                      {value.feedbackRefs.length === 0 ? (
                        <p className="ar-note">该执行记录下暂无已登记反馈。</p>
                      ) : (
                        <ul className="ar-ref-list">
                          {value.feedbackRefs.map((ref, index) => (
                            <li key={JSON.stringify(ref)}>
                              <Link to={projectPath(recordPath("feedback", ref.reference))}>
                                查看反馈 {index + 1}
                              </Link>
                            </li>
                          ))}
                        </ul>
                      )}
                      {value.nextCursor === undefined ? null : (
                        <button
                          type="button"
                          className="ar-chip"
                          onClick={() => setFeedbackCursor(value.nextCursor)}
                        >
                          续页（反馈）
                        </button>
                      )}
                      <p className="ar-note">
                        反馈引用正式执行、已登记工件、处置后监测和实际评估；偏差由领域侧计算。
                      </p>
                      <ConfirmButton
                        label="登记反馈"
                        availability={availabilityFromBusiness(
                          actionAvailability(
                            feedbackActions,
                            "warning-response.record-feedback",
                          ) === "allowed" && feedbackComplete
                            ? "allowed"
                            : "business-unavailable",
                          { kind: "business", actions: ["record-execution-and-feedback"] },
                        )}
                        requiredPermission={{
                          kind: "business",
                          actions: ["record-execution-and-feedback"],
                        }}
                        scope={scope}
                        intentRevision={JSON.stringify([
                          executionRef,
                          feedbackArtifact,
                          snapshotRef,
                          assessmentRef,
                          feedbackAt,
                        ])}
                        createPlan={() => feedbackPlan(value.executionRecordRef)}
                        submit={async (plan) => ({
                          kind: "reference",
                          resultRef: asContractReference(
                            (await sendResponseFeedback(plan.request)).feedbackRef,
                          ),
                        })}
                        onSucceeded={(result) => {
                          if (result.kind === "reference" && "reference" in result.resultRef)
                            go(recordPath("feedback", result.resultRef.reference));
                        }}
                      />
                    </FieldCard>
                  </div>
                </>
              )
            }
          </PageStateView>
        </Card>
      )}
    </>
  );
}
