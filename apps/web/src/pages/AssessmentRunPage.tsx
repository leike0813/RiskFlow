import { randomId } from "../shared/randomId.js";
import { Dialog } from "../agent/AssistantDialog";
import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Card } from "../components/Card";
import { ConfirmButton, useProjectConfirmationScope } from "../components/ConfirmButton";
import { PageStateView } from "../components/PageStateView";
import { SectionTabs } from "../components/SectionTabs";
import { StageBar, type StageItem } from "../components/StageBar";
import { StatusTag } from "../components/StatusTag";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { formatLocalDateTimeV1 } from "../components/HistoryBatchList";
import { RuleFactRunContinuation } from "../agent/AgentTaskContent";
import { RUN_STATUS_LABEL } from "./identificationShared";
import { pages } from "../app/pageAddressTable";
import {
  useCurrentUnit,
  useEngineering,
  usePageQuery,
  useProjectPath,
  type PageState,
} from "../api/engineering";
import { clientError } from "../api/client";
import { availabilityFromBusiness } from "../shared/actions.js";
import {
  actionAvailability,
  asContractReference,
  prepareAssessmentPreparationResume,
  readAssessmentResolve,
  readAssessmentRun,
  selectedAssessmentWaiting,
  sendAssessmentPreparationResume,
  type AssessmentResolveView,
  type AssessmentRunView,
} from "../api/operations";
import {
  AssessmentRunResults,
  AssessmentEvidenceCoverage,
  AssessmentWaitingFields,
  FieldCard,
  FieldRow,
  NextPageButton,
  VersionRefText,
  stateTone,
} from "./assessmentResponseShared";
import {
  ASSESSMENT_ROUTE_TITLES,
  ASSESSMENT_STAGE_LABELS,
  assessmentTabsFor,
  parseAssessmentRunSelection,
  pendingRiskStartPathV1,
} from "./assessmentShared";
import "./assessment-response.css";

/** 终态运行停止轮询；等待中与可重试失败保持单轮询观察，不做高频刷新。 */
const POLL_INTERVAL_MS = 5000;
const isTerminal = (status: string): boolean =>
  status === "completed" || status === "terminal-failure" || status === "cancelled";

const STAGE_STATE_LABELS: Readonly<Record<string, string>> = {
  recorded: "已登记",
  ready: "已就绪",
  waiting: "等待处理",
  succeeded: "已完成",
  completed: "已完成",
  running: "进行中",
  "in-progress": "进行中",
  failed: "失败",
  "terminal-failure": "终止失败",
  "retryable-failure": "可重试失败",
};

const stageItemStatus = (state: string): StageItem["status"] => {
  if (state === "completed" || state === "succeeded" || state === "recorded" || state === "ready") {
    return "done";
  }
  if (state === "running" || state === "in-progress") return "current";
  if (state === "waiting" || state === "pending-review") return "waiting";
  if (state === "failed" || state === "terminal-failure" || state === "retryable-failure") {
    return "failed";
  }
  return "pending";
};

const stageStateLabel = (state: string): string =>
  RUN_STATUS_LABEL[state] ?? STAGE_STATE_LABELS[state] ?? "状态待核对";

/**
 * P-RA-03 评估运行（design D-02、D-04）。
 *
 * 阶段按登记的 stageCode 呈现，父运行的 R 阶段不改称 A 阶段。父运行有多个空间子运行时，
 * 由用户显式选择后读取该子运行的阶段；未选择时只列子运行引用，不合成一条阶段轨迹。
 * 只含实体 ID 的书签先经显式 resolve 取可见版本，随后替换 URL 为带 version 的深链。
 */
export default function AssessmentRunPage() {
  const assistant = useContext(Dialog);
  const { runId } = useParams<{ runId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { selector } = useEngineering();
  const projectPath = useProjectPath();
  const selection = useMemo(() => parseAssessmentRunSelection(searchParams), [searchParams]);
  const invalidSelection =
    selection.version.kind === "unavailable" || selection.assessmentRun.kind === "unavailable";
  const version = selection.version.kind === "selected" ? selection.version.value : null;
  const assessmentRunRef =
    selection.assessmentRun.kind === "selected" ? selection.assessmentRun.value : null;
  const [tick, setTick] = useState(0);
  const [visible, setVisible] = useState(() => document.visibilityState === "visible");
  const [editingResume, setEditingResume] = useState(false);
  const [selectedStage, setSelectedStage] = useState<{
    readonly key: string;
    readonly stageCode: string;
  }>();
  // 续页游标绑定当前运行身份：切换父/子运行或版本即失效，不把上一集合的游标带过去。
  // 正式结果、子运行及登记行共享服务端返回的不透明续页游标。
  const [pageCursor, setPageCursor] = useState<{ readonly key: string; readonly cursor: string }>();
  const runKey = [
    selector.projectId,
    selector.revisionId,
    selector.assessmentSources,
    runId ?? "",
    version ?? "",
    assessmentRunRef?.reference.entityId ?? "",
    assessmentRunRef?.reference.versionId ?? "",
  ].join("|");
  const cursor =
    pageCursor !== undefined && pageCursor.key === runKey ? pageCursor.cursor : undefined;
  useEffect(() => setEditingResume(false), [runKey]);

  // 显式版本直接读原完整运行引用；缺版本先经所属解析取得稳定身份，写回 URL 后才读，
  // 不发空版本请求。
  const run = usePageQuery<AssessmentRunView | null>(
    (projectId, signal) =>
      invalidSelection || runId === undefined || version === null
        ? Promise.resolve(null)
        : readAssessmentRun(
            projectId,
            {
              workflowRunRef: {
                kind: "workflow-run",
                reference: { entityId: runId, versionId: version },
              },
              ...(assessmentRunRef === null ? {} : { assessmentRunRef: assessmentRunRef }),
              ...(cursor === undefined ? {} : { resultCursor: cursor }),
            },
            signal,
          ),
    [
      invalidSelection,
      runId,
      version,
      assessmentRunRef?.reference.entityId,
      assessmentRunRef?.reference.versionId,
      cursor,
      tick,
    ],
  );

  useEffect(() => {
    const onChange = () => setVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);

  // 单在途轮询：本轮结果落地（run.state 变化）后才排下一次；隐藏页与终态都不排。
  useEffect(() => {
    if (run.state.kind !== "ready" || run.state.value === null) return;
    if (isTerminal(run.state.value.status) || !visible || editingResume) return;
    const timer = window.setTimeout(() => setTick((value) => value + 1), POLL_INTERVAL_MS);
    return () => window.clearTimeout(timer);
  }, [run.state, visible, editingResume]);

  // 首次只含实体 ID 的书签：经显式 resolve 取得可见版本后替换 URL，带 version 后不再解析。
  const resolve = usePageQuery<AssessmentResolveView | null>(
    (projectId, signal) =>
      invalidSelection || runId === undefined || version !== null
        ? Promise.resolve(null)
        : readAssessmentResolve(projectId, { entityId: runId, targetKind: "run" }, signal),
    [invalidSelection, runId, version],
  );

  useEffect(() => {
    if (
      invalidSelection ||
      version !== null ||
      resolve.state.kind !== "ready" ||
      resolve.state.value === null
    )
      return;
    const ref = resolve.state.value.workflowRunRef;
    if (ref === undefined) return;
    const next = new URLSearchParams(searchParams);
    next.set("version", ref.reference.versionId);
    setSearchParams(next, { replace: true });
  }, [invalidSelection, resolve.state, version, searchParams, setSearchParams]);

  const resumeAvailability =
    run.state.kind === "ready" && run.state.value !== null
      ? actionAvailability(run.state.value.actions, "workflow.resume-run")
      : null;
  const scope = useProjectConfirmationScope();
  const resumeCommand = useRef({ key: "", commandId: "" });
  const readyRun = run.state.kind === "ready" ? run.state.value : null;
  const unit = useCurrentUnit();
  const start = readyRun?.partialStart;
  const startPath =
    readyRun &&
    start &&
    unit &&
    JSON.stringify(unit) === JSON.stringify(start.unit) &&
    actionAvailability(readyRun.actions, "risk-assessment.initial") === "allowed"
      ? pendingRiskStartPathV1(projectPath, start.riskInput, searchParams.get("allScopes") === "1")
      : null;
  const childWaiting = readyRun ? selectedAssessmentWaiting(readyRun) : undefined;
  const activeWaiting = assessmentRunRef ? childWaiting : readyRun?.waitingRef;
  const canSupplement =
    activeWaiting?.stage === "A2" && activeWaiting.missingKinds?.includes("materials");
  const waitKey = JSON.stringify([runKey, readyRun?.stateVersion, activeWaiting?.ref]);
  const [draft, setDraft] = useState({ key: "", entityId: "", versionId: "" });
  const supplement =
    canSupplement && draft.key === waitKey ? draft : { entityId: "", versionId: "" };
  const entityId = supplement.entityId.trim();
  const versionId = supplement.versionId.trim();
  const incomplete = Boolean(entityId) !== Boolean(versionId);
  const supplementRef =
    entityId && versionId
      ? { kind: "assessment-preparation-snapshot" as const, reference: { entityId, versionId } }
      : undefined;
  const intent = JSON.stringify([waitKey, entityId, versionId]);
  const resolveState = resolve.state;
  const runState: PageState<AssessmentRunView | null> = invalidSelection
    ? { kind: "unavailable", reasons: [{ code: "ASSESSMENT_SELECTION_INVALID" }] }
    : version !== null
      ? run.state
      : resolveState.kind === "ready"
        ? resolveState.value?.workflowRunRef === undefined
          ? { kind: "unavailable", reasons: [{ code: "run-version-unresolved" }] }
          : { kind: "loading", previous: null }
        : resolveState.kind === "loading"
          ? { kind: "loading", previous: null }
          : resolveState;

  return (
    <>
      <div className="page">
        <header className="page-header">
          <div>
            <h1 className="page-title">{ASSESSMENT_ROUTE_TITLES["/assessment/runs/:runId"]}</h1>
            <p className="page-subtitle">登记阶段轨迹与已成立结果引用</p>
          </div>
        </header>
        <SectionTabs items={assessmentTabsFor(searchParams.get("allScopes") === "1")} />

        <PageStateView
          state={runState}
          title="运行详情"
          emptyMessage="该运行暂无登记事实"
          onRetry={version === null ? resolve.retry : run.retry}
        >
          {(value) =>
            value === null ? (
              <Card title="运行详情">
                <p className="ar-note">
                  {version === null
                    ? resolve.state.kind === "error"
                      ? `内容加载失败：${resolve.state.error.code}`
                      : resolve.state.kind === "forbidden"
                        ? "无权或不存在该运行。"
                        : "正在解析该运行的稳定启动身份。"
                    : "该运行暂无可读正文。"}
                </p>
              </Card>
            ) : (
              <>
                <Card title="运行登记">
                  {assistant && (
                    <button
                      className="rf-btn"
                      type="button"
                      disabled={!!assistant.pending}
                      onClick={() =>
                        assistant.openWork({ kind: "run", ref: value.runRef.reference })
                      }
                    >
                      查看本次工作
                    </button>
                  )}
                  <dl>
                    <FieldRow label="运行引用">
                      <VersionRefText reference={value.runRef.reference} />
                    </FieldRow>
                    <FieldRow label="状态">
                      <StatusTag tone={stateTone(value.status)}>
                        {RUN_STATUS_LABEL[value.status] ?? "状态未登记"}
                      </StatusTag>
                    </FieldRow>
                    {value.status === "waiting" && value.waitingRef && (
                      <AssessmentWaitingFields waiting={value.waitingRef} stage={value.stage} />
                    )}
                    <FieldRow label="入口模式">
                      <span>{value.entryMode === "reassess" ? "重新评估" : "初次评估"}</span>
                    </FieldRow>
                    <FieldRow label="当前阶段">
                      <span>{ASSESSMENT_STAGE_LABELS[value.stage] ?? "阶段未登记"}</span>
                    </FieldRow>
                    <FieldRow label="图版本">
                      <VersionRefText reference={value.graphVersion} />
                    </FieldRow>
                    <FieldRow label="发起主体">
                      <TechnicalDetails items={[{ label: "发起主体", value: value.actorRef }]} />
                    </FieldRow>
                    <FieldRow label="登记时间">
                      <span>{formatLocalDateTimeV1(value.startedAt)}</span>
                    </FieldRow>
                    <FieldRow label="状态版本">
                      <VersionRefText reference={value.stateVersion} />
                    </FieldRow>
                    {value.error !== undefined && (
                      <FieldRow label="失败引用">
                        <VersionRefText reference={value.error.reference} />
                      </FieldRow>
                    )}
                  </dl>
                </Card>

                {value.partialAssessment === undefined ? (
                  <AssessmentRunResults run={value} />
                ) : (
                  <Card title="部分评分 · 未定级">
                    <dl>
                      <FieldRow label="发生可能性 P">
                        {value.partialAssessment.likelihoodScore ?? "缺少评分依据"}
                      </FieldRow>
                      <FieldRow label="后果严重性 C">
                        {value.partialAssessment.consequenceScore ?? "缺少评分依据"}
                      </FieldRow>
                      {value.partialAssessment.scoredIndicators.map((item, index) => (
                        <FieldRow
                          key={item.indicatorId}
                          label={item.indicatorName ?? `评分项 ${index + 1}`}
                        >
                          基础分 {item.baseScore}，计入 {item.weightedScore}
                        </FieldRow>
                      ))}
                    </dl>
                    <AssessmentEvidenceCoverage coverage={value.partialAssessment.coverage} />
                    {startPath && <Link to={startPath}>补充依据后重新评估该风险</Link>}
                    {value.partialAssessment.triggerIndicators.length > 0 && (
                      <dl>
                        {value.partialAssessment.triggerIndicators.map((item) => (
                          <FieldRow key={item.indicatorItem} label={item.triggerType}>
                            {item.indicatorItem}
                            {item.actualValue === undefined ? "" : `（${item.actualValue}）`}
                          </FieldRow>
                        ))}
                      </dl>
                    )}
                  </Card>
                )}

                <Card title="阶段轨迹" style={{ marginTop: 16 }}>
                  {value.stages.length === 0 ? (
                    <p className="ar-note">
                      该运行尚未选中具体的评估子运行，请从下方子运行引用中选择后再查看阶段。
                    </p>
                  ) : (
                    (() => {
                      const activeStageCode =
                        (selectedStage?.key === runKey &&
                        value.stages.some((item) => item.stageCode === selectedStage.stageCode)
                          ? selectedStage.stageCode
                          : undefined) ??
                        (value.stages.some(
                          (item) =>
                            item.stageCode ===
                            (value.outcomes?.selectedAssessment?.stage ?? value.stage),
                        )
                          ? (value.outcomes?.selectedAssessment?.stage ?? value.stage)
                          : value.stages[value.stages.length - 1]?.stageCode);
                      const inspectedStage =
                        value.stages.find((item) => item.stageCode === activeStageCode) ??
                        value.stages[0];
                      const stageItems: StageItem[] = value.stages.map((stage) => ({
                        id: stage.stageCode,
                        code: stage.stageCode,
                        label: ASSESSMENT_STAGE_LABELS[stage.stageCode] ?? "阶段未登记",
                        hint: stageStateLabel(stage.state),
                        status: stageItemStatus(stage.state),
                      }));
                      const matchesCurrentStage =
                        inspectedStage !== undefined &&
                        inspectedStage.stageCode ===
                          (value.outcomes?.selectedAssessment?.stage ?? value.stage);
                      return (
                        <>
                          <StageBar
                            stages={stageItems}
                            {...(activeStageCode === undefined
                              ? {}
                              : { selectedId: activeStageCode })}
                            onSelect={(stageCode) => setSelectedStage({ key: runKey, stageCode })}
                          />
                          {inspectedStage !== undefined && (
                            <section
                              className="rf-stage-inspector"
                              aria-label="阶段检查器"
                              data-stage-inspector={inspectedStage.stageCode}
                            >
                              <div className="rf-stage-inspector__head">
                                <strong>
                                  {inspectedStage.stageCode} ·{" "}
                                  {ASSESSMENT_STAGE_LABELS[inspectedStage.stageCode] ??
                                    "阶段未登记"}
                                </strong>
                                <StatusTag tone={stateTone(inspectedStage.state)}>
                                  {stageStateLabel(inspectedStage.state)}
                                </StatusTag>
                              </div>
                              <div className="rf-stage-inspector__meta">
                                <span>登记阶段码：{inspectedStage.stageCode}</span>
                                <span>登记状态：{stageStateLabel(inspectedStage.state)}</span>
                              </div>
                              {matchesCurrentStage &&
                                value.status === "waiting" &&
                                activeWaiting && (
                                  <dl>
                                    <AssessmentWaitingFields
                                      waiting={activeWaiting}
                                      stage={inspectedStage.stageCode}
                                    />
                                  </dl>
                                )}
                              {matchesCurrentStage && value.error !== undefined && (
                                <dl>
                                  <FieldRow label="失败引用">
                                    <VersionRefText reference={value.error.reference} />
                                  </FieldRow>
                                </dl>
                              )}
                            </section>
                          )}
                        </>
                      );
                    })()
                  )}
                </Card>

                {(value.assessmentRunRefs.length > 0 || value.selectedAssessmentRunRef) && (
                  <Card title="评估子运行" style={{ marginTop: 16 }}>
                    <ul className="ar-ref-list">
                      {value.assessmentRunRefs.map((ref, index) => (
                        <li key={ref.reference.entityId}>
                          <button
                            type="button"
                            className={`ar-chip${
                              assessmentRunRef?.reference.entityId === ref.reference.entityId
                                ? " ar-chip--active"
                                : ""
                            }`}
                            onClick={() => {
                              const next = new URLSearchParams(searchParams);
                              next.set("assessmentRun", ref.reference.entityId);
                              next.set("assessmentRunVersion", ref.reference.versionId);
                              setSearchParams(next);
                            }}
                          >
                            评估过程 {(value.outcomes?.resultOffset ?? 0) + index + 1}
                          </button>
                        </li>
                      ))}
                    </ul>
                    {value.selectedAssessmentRunRef !== undefined && (
                      <div className="ar-note">
                        当前选中：
                        <VersionRefText reference={value.selectedAssessmentRunRef.reference} />
                        {value.outcomes?.selectedAssessment && (
                          <dl>
                            <FieldRow label="子运行状态">
                              {RUN_STATUS_LABEL[value.outcomes.selectedAssessment.status]}
                            </FieldRow>
                            <FieldRow label="子运行阶段">
                              {ASSESSMENT_STAGE_LABELS[value.outcomes.selectedAssessment.stage] ??
                                "阶段未登记"}
                            </FieldRow>
                            {childWaiting && (
                              <AssessmentWaitingFields
                                waiting={childWaiting}
                                stage={value.outcomes.selectedAssessment.stage}
                              />
                            )}
                          </dl>
                        )}
                      </div>
                    )}
                  </Card>
                )}

                <div className="ar-two-col" style={{ marginTop: 16 }}>
                  <FieldCard title="已登记结果引用">
                    {value.resultRefs.length === 0 ? (
                      <p className="ar-note">暂无已登记结果引用。</p>
                    ) : (
                      <ul className="ar-ref-list">
                        {value.resultRefs.map((ref) => (
                          <li key={ref.reference.entityId}>
                            <VersionRefText label={ref.kind} reference={ref.reference} />
                          </li>
                        ))}
                      </ul>
                    )}
                    <NextPageButton
                      nextCursor={value.nextCursor}
                      onContinue={(next) => setPageCursor({ key: runKey, cursor: next })}
                    />
                  </FieldCard>

                  <FieldCard title="人工复核任务">
                    {value.reviewTaskRefs.length === 0 ? (
                      <p className="ar-note">暂无关联复核任务。</p>
                    ) : (
                      <ul className="ar-ref-list">
                        {value.reviewTaskRefs.map((ref) => (
                          <li key={ref.reference.entityId}>
                            <Link to={projectPath(pages.F1.path)}>查看决定队列</Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </FieldCard>
                </div>

                <Card title="运行控制" style={{ marginTop: 16 }}>
                  {value.status === "waiting" &&
                  activeWaiting?.kind === "agent-task" &&
                  activeWaiting.agentTaskType === "rule-fact-extraction" &&
                  activeWaiting.ref ? (
                    <RuleFactRunContinuation
                      key={`${value.stateVersion.versionId}:${activeWaiting.ref.reference.entityId}`}
                      taskReference={activeWaiting.ref}
                      workflowRunRef={value.runRef}
                      onContinued={() => setTick((current) => current + 1)}
                    />
                  ) : null}
                  {value.status === "waiting" && activeWaiting?.kind === "business-preparation" ? (
                    <div>
                      {canSupplement && resumeAvailability === "allowed" && (
                        <fieldset
                          className="ar-form-field"
                          data-supplement-auxiliary="true"
                          onFocus={() => setEditingResume(true)}
                          onBlur={() => setEditingResume(false)}
                        >
                          <legend>已登记的补充准备（可选）</legend>
                          <p className="ar-note">
                            准备快照引用是已登记辅助输入：只填写该引用的标识与版本，由系统核验它是否存在并已获授权。
                          </p>
                          <label>
                            准备快照标识
                            <input
                              value={supplement.entityId}
                              onChange={(event) =>
                                setDraft({
                                  ...supplement,
                                  key: waitKey,
                                  entityId: event.target.value,
                                })
                              }
                            />
                          </label>
                          <label>
                            准备快照版本
                            <input
                              value={supplement.versionId}
                              onChange={(event) =>
                                setDraft({
                                  ...supplement,
                                  key: waitKey,
                                  versionId: event.target.value,
                                })
                              }
                            />
                          </label>
                          {incomplete && <p>请同时提供准备快照的标识和版本。</p>}
                        </fieldset>
                      )}
                      <ConfirmButton
                        label={supplementRef ? "使用补充准备，继续" : "准备完成，继续"}
                        availability={availabilityFromBusiness(
                          incomplete && resumeAvailability === "allowed"
                            ? "business-unavailable"
                            : (resumeAvailability ?? "hidden"),
                          {
                            kind: "business",
                            actions: ["manage-assistant-task"],
                          },
                        )}
                        requiredPermission={{
                          kind: "business",
                          actions: ["manage-assistant-task"],
                        }}
                        scope={scope}
                        intentRevision={intent}
                        createPlan={() => {
                          // 请求在打开确认这一刻定型：命令身份与幂等键此后不再重算。
                          if (scope === undefined || scope.kind !== "project")
                            throw clientError("CONTRACT_INVALID");
                          const key = intent;
                          if (resumeCommand.current.key !== key)
                            resumeCommand.current = { key, commandId: randomId() };
                          const request = prepareAssessmentPreparationResume(scope.projectId, {
                            commandId: resumeCommand.current.commandId,
                            run: value,
                            selectedAssessment: assessmentRunRef !== null,
                            ...(supplementRef ? { supplementPreparationRef: supplementRef } : {}),
                          });
                          setEditingResume(true);
                          return {
                            confirmationId: `confirm-${request.envelope.commandId}`,
                            operationId: "workflow.resume-run",
                            scope,
                            targets: [asContractReference(value.runRef)],
                            inputVersions: [
                              {
                                entityId: value.runRef.reference.entityId,
                                versionId: value.stateVersion.versionId,
                              },
                              ...(activeWaiting.ref ? [activeWaiting.ref.reference] : []),
                              ...(supplementRef ? [supplementRef.reference] : []),
                            ],
                            expectedFacts: ["workflow-run:v1"],
                            externalEffects: ["重新检查本阶段所需资料与配置，齐备后继续本次运行"],
                            impact: "standard",
                            commandId: request.envelope.commandId,
                            idempotencyKey: request.envelope.idempotencyKey,
                            request,
                          };
                        }}
                        submit={async (plan) => {
                          await sendAssessmentPreparationResume(plan.request);
                          return {
                            kind: "reference",
                            resultRef: asContractReference(value.runRef),
                          };
                        }}
                        onClosed={() => setEditingResume(false)}
                        onSucceeded={run.retry}
                      />
                    </div>
                  ) : (
                    <p className="ar-note">
                      {isTerminal(value.status)
                        ? "本次运行已结束，可查看已登记结果。"
                        : value.status === "waiting"
                          ? "请先处理当前等待事项。"
                          : "运行进行中，状态会自动刷新。"}
                    </p>
                  )}
                </Card>
              </>
            )
          }
        </PageStateView>
      </div>
    </>
  );
}
