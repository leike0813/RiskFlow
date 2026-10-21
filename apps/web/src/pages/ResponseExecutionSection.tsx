import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Card } from "../components/Card";
import { ConfirmButton, useProjectConfirmationScope } from "../components/ConfirmButton";
import { PageStateView } from "../components/PageStateView";
import { useEngineering, usePageQuery, useProjectPath, type PageState } from "../api/engineering";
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
  readWarningResponseResolve,
  readWarningTaskRelations,
  sendExecutionRecord,
  sendResponseFeedback,
  type EvidenceReferenceInput,
  type ExecutionView,
  type KindRef,
  type WarningLocateRecordView,
  type WarningResponseResolveView,
  type WarningTaskRelationsPageView,
} from "../api/operations";
import { FieldCard, FieldRow, VersionRefText } from "./assessmentResponseShared";
import { buildResponseWorkspacePath } from "./responseShared";
import "./assessment-response.css";

/**
 * P-RS-02 执行登记与反馈（design D-02、D-07、D-08）。
 *
 * 每种被引用实体都分「标识 + 版本」两个输入，正文不拿标识冒充版本、也不猜最新版本。
 * 采纳来源取任务下已成立的正式建议；独立行动按已发布措施登记，两类都不生成建议或预测。
 * 执行登记成功后就地进入新执行记录的规范地址，反馈区因此读到权威版本而不是 ID 代填。
 * 反馈成立后进入反馈正文；偏差由领域侧按冻结策略计算，正文不提交 P/C 或偏差数值。
 *
 * 无已登记执行时只呈现登记表单：任务由登记上下文给出，不读执行正文。
 */

interface ExecutionFormState {
  mode: "adopted-recommendation" | "independent-action";
  recommendationId: string;
  recommendationVersion: string;
  executedAt: string;
  evidenceSegment: string;
  evidenceSourceId: string;
  evidenceSourceVersion: string;
  measureRefs: { id: string; version: string }[];
}

interface FeedbackFormState {
  feedbackArtifactId: string;
  feedbackArtifactVersion: string;
  postActionSnapshotId: string;
  postActionSnapshotVersion: string;
  actualAssessmentId: string;
  actualAssessmentVersion: string;
  feedbackAt: string;
}

const emptyExecutionForm = (): ExecutionFormState => ({
  mode: "adopted-recommendation",
  recommendationId: "",
  recommendationVersion: "",
  executedAt: "",
  evidenceSegment: "",
  evidenceSourceId: "",
  evidenceSourceVersion: "",
  measureRefs: [{ id: "", version: "" }],
});

const emptyFeedbackForm = (): FeedbackFormState => ({
  feedbackArtifactId: "",
  feedbackArtifactVersion: "",
  postActionSnapshotId: "",
  postActionSnapshotVersion: "",
  actualAssessmentId: "",
  actualAssessmentVersion: "",
  feedbackAt: "",
});

/** 每个完整输入对应一个稳定命令身份：同载荷重试复用同一 UUID，改任一输入即新身份。 */
const useStableCommandId = () => {
  const ids = useRef(new Map<string, { key: string; id: string }>());
  return (prefix: string, input: unknown): string => {
    const key = `${prefix}:${JSON.stringify(input)}`;
    const existing = ids.current.get(prefix);
    if (existing?.key === key) return existing.id;
    const id = `${prefix}-${crypto.randomUUID()}`;
    ids.current.set(prefix, { key, id });
    return id;
  };
};

/** 执行／反馈登记所需的真实来源：目标任务与已登记执行。 */
export interface ResponseExecutionSectionContextV1 {
  /** 登记的目标任务：采纳来源的选择、允许的登记范围都据此判定。 */
  readonly taskRef?: KindRef;
  /** 已登记执行的引用（反馈登记的目标）。 */
  readonly executionRef?: KindRef;
}

export interface ResponseExecutionSectionProps {
  /** 已登记执行；缺省表示只登记、不展示既有执行正文。 */
  readonly recordRef?: KindRef;
  readonly context?: ResponseExecutionSectionContextV1;
  /** 规范地址导航回调：缺省时用 useProjectPath 自拼。 */
  readonly onNavigate?: (path: string) => void;
}

export default function ResponseExecutionSection({
  recordRef,
  context,
  onNavigate,
}: ResponseExecutionSectionProps) {
  const { selector } = useEngineering();
  const projectPath = useProjectPath();
  const navigate = useNavigate();
  const stableCommandId = useStableCommandId();
  const contextTaskRef = context?.taskRef;
  const executionRef: KindRef | null =
    recordRef === undefined ? null : (context?.executionRef ?? recordRef);
  const contextKey = JSON.stringify([
    selector.projectId,
    selector.revisionId,
    selector.assessmentSources,
    contextTaskRef?.reference.entityId ?? "",
    contextTaskRef?.reference.versionId ?? "",
    executionRef?.reference.entityId ?? "",
    executionRef?.reference.versionId ?? "",
  ]);
  const currentContext = useRef(contextKey);
  currentContext.current = contextKey;

  const [execForm, setExecForm] = useState<ExecutionFormState>(emptyExecutionForm);
  const [feedbackForm, setFeedbackForm] = useState<FeedbackFormState>(emptyFeedbackForm);
  const [feedbackCursor, setFeedbackCursor] = useState<string | undefined>(undefined);

  // 工程上下文切换时清空仍在编辑的录入状态：新工程不得继承旧工程的表单与失败残留。
  useEffect(() => {
    setExecForm(emptyExecutionForm());
    setFeedbackForm(emptyFeedbackForm());
    setFeedbackCursor(undefined);
  }, [contextKey]);

  const execution = usePageQuery<ExecutionView>(
    (projectId, signal) =>
      executionRef === null
        ? Promise.reject(new Error("no-execution"))
        : readExecutionRecord(
            projectId,
            executionRef,
            feedbackCursor === undefined ? {} : { feedbackCursor },
            signal,
          ),
    [
      executionRef?.reference.entityId ?? "",
      executionRef?.reference.versionId ?? "",
      feedbackCursor,
    ],
  );

  const located = usePageQuery<WarningLocateRecordView>(
    (projectId, signal) =>
      executionRef === null
        ? Promise.reject(new Error("no-execution"))
        : locateWarningResponseRecord(projectId, executionRef, undefined, signal),
    [executionRef?.reference.entityId ?? "", executionRef?.reference.versionId ?? ""],
  );
  const locatedState = located.state;
  const taskRef: KindRef | null =
    contextTaskRef ??
    (locatedState.kind === "ready" && locatedState.value.location.kind === "task"
      ? (locatedState.value.location.taskRef ?? null)
      : null);

  // 任务精确读不再内联执行分支授权：resolve 按任务类别给出 record-execution 的当前授权。
  const resolve = usePageQuery<WarningResponseResolveView>(
    (projectId, signal) =>
      taskRef === null
        ? Promise.reject(new Error("no-task"))
        : readWarningResponseResolve(
            projectId,
            {
              entityId: taskRef.reference.entityId,
              targetKind: "task",
              versionId: taskRef.reference.versionId,
            },
            signal,
          ),
    [taskRef?.reference.entityId ?? "", taskRef?.reference.versionId ?? ""],
  );

  const recommendations = usePageQuery<WarningTaskRelationsPageView>(
    (projectId, signal) =>
      taskRef === null
        ? Promise.reject(new Error("no-task"))
        : readWarningTaskRelations(projectId, taskRef, "recommendation", {}, signal),
    [taskRef?.reference.entityId ?? "", taskRef?.reference.versionId ?? ""],
  );
  const adoptedRecommendationRef: KindRef | null =
    recommendations.state.kind === "ready"
      ? (recommendations.state.value.relations.refs[0] ?? null)
      : null;

  // 采纳来源是任务下第一条已成立建议：只填两个输入，不拿标识冒充版本。
  useEffect(() => {
    if (adoptedRecommendationRef === null) return;
    setExecForm((form) =>
      form.recommendationId !== "" || form.recommendationVersion !== ""
        ? form
        : {
            ...form,
            recommendationId: adoptedRecommendationRef.reference.entityId,
            recommendationVersion: adoptedRecommendationRef.reference.versionId,
          },
    );
  }, [adoptedRecommendationRef?.reference.entityId, adoptedRecommendationRef?.reference.versionId]);

  const actorId = resolve.state.kind === "ready" ? resolve.state.value.actorId : "";
  const executionAvailability =
    resolve.state.kind === "ready"
      ? actionAvailability(resolve.state.value.actions, "warning-response.record-execution")
      : null;
  const feedbackAvailability =
    execution.state.kind === "ready"
      ? actionAvailability(execution.state.value.actions, "warning-response.record-feedback")
      : null;

  const measureRefs = execForm.measureRefs.filter((ref) => ref.id !== "" && ref.version !== "");
  const executionInputComplete =
    execForm.executedAt !== "" &&
    execForm.evidenceSegment !== "" &&
    execForm.evidenceSourceId !== "" &&
    execForm.evidenceSourceVersion !== "" &&
    (execForm.mode === "adopted-recommendation"
      ? execForm.recommendationId !== "" && execForm.recommendationVersion !== ""
      : measureRefs.length > 0 && measureRefs.length === execForm.measureRefs.length);
  const feedbackInputComplete =
    feedbackForm.feedbackArtifactId !== "" &&
    feedbackForm.feedbackArtifactVersion !== "" &&
    feedbackForm.postActionSnapshotId !== "" &&
    feedbackForm.postActionSnapshotVersion !== "" &&
    feedbackForm.actualAssessmentId !== "" &&
    feedbackForm.actualAssessmentVersion !== "" &&
    feedbackForm.feedbackAt !== "";

  const scope = useProjectConfirmationScope();

  const executionPlan = (): CommandConfirmationPlanV1<PreparedCommandV1> => {
    // 请求在打开确认这一刻定型：命令身份、幂等键与录入载荷此后不再重算。
    if (scope === undefined || scope.kind !== "project") throw clientError("CONTRACT_INVALID");
    const actionSource =
      execForm.mode === "adopted-recommendation"
        ? {
            kind: "adopted-recommendation" as const,
            responseRecommendationRef: {
              kind: "response-recommendation" as const,
              reference: {
                entityId: execForm.recommendationId,
                versionId: execForm.recommendationVersion,
              },
            },
          }
        : {
            kind: "independent-action" as const,
            measureReleaseRefs: measureRefs.map((ref) => ({
              kind: "measure-library-release" as const,
              reference: { entityId: ref.id, versionId: ref.version },
            })),
          };
    const evidenceReferences: readonly EvidenceReferenceInput[] = [
      {
        locator: { sourceSegmentId: execForm.evidenceSegment },
        sourceVersion: {
          entityId: execForm.evidenceSourceId,
          versionId: execForm.evidenceSourceVersion,
        },
      },
    ];
    const request = prepareExecutionRecord(scope.projectId, {
      commandId: stableCommandId("demo-exec", {
        contextKey,
        actionSource,
        executor: actorId,
        occurredAt: execForm.executedAt,
        evidenceReferences,
      }),
      actionSource,
      executedByActorId: actorId,
      occurredAt: new Date(execForm.executedAt).toISOString(),
      evidenceReferences,
    });
    return {
      confirmationId: `confirm-${request.envelope.commandId}`,
      operationId: "warning-response.record-execution",
      scope,
      targets:
        actionSource.kind === "adopted-recommendation"
          ? [asContractReference(actionSource.responseRecommendationRef)]
          : actionSource.measureReleaseRefs.map((ref) => asContractReference(ref)),
      inputVersions: [
        {
          entityId: execForm.evidenceSourceId,
          versionId: execForm.evidenceSourceVersion,
        },
      ],
      expectedFacts: ["warning-response-task:v1"],
      externalEffects: ["登记人工执行事实；采纳来源不被当作执行记录重复登记"],
      impact: "standard",
      commandId: request.envelope.commandId,
      idempotencyKey: request.envelope.idempotencyKey,
      request,
    };
  };

  const feedbackPlan = (
    executionRecordRef: KindRef,
  ): CommandConfirmationPlanV1<PreparedCommandV1> => {
    // 请求在打开确认这一刻定型：命令身份、幂等键与精确选择器此后不再重算。
    if (scope === undefined || scope.kind !== "project") throw clientError("CONTRACT_INVALID");
    const postActionMonitoringSnapshotRef = {
      kind: "monitoring-snapshot" as const,
      reference: {
        entityId: feedbackForm.postActionSnapshotId,
        versionId: feedbackForm.postActionSnapshotVersion,
      },
    };
    const feedbackArtifactRef = {
      kind: "content-artifact" as const,
      reference: {
        entityId: feedbackForm.feedbackArtifactId,
        versionId: feedbackForm.feedbackArtifactVersion,
      },
    };
    const actualAssessmentRecordRef = {
      kind: "risk-assessment-record" as const,
      reference: {
        entityId: feedbackForm.actualAssessmentId,
        versionId: feedbackForm.actualAssessmentVersion,
      },
    };
    const request = prepareResponseFeedback(scope.projectId, {
      commandId: stableCommandId("demo-feedback", {
        contextKey,
        executionRecordRef,
        postActionMonitoringSnapshotRef,
        feedbackArtifactRef,
        actualAssessmentRecordRef,
        occurredAt: feedbackForm.feedbackAt,
      }),
      executionRecordRef,
      postActionMonitoringSnapshotRef,
      feedbackArtifactRef,
      occurredAt: new Date(feedbackForm.feedbackAt).toISOString(),
      actualAssessmentRecordRef,
    });
    return {
      confirmationId: `confirm-${request.envelope.commandId}`,
      operationId: "warning-response.record-feedback",
      scope,
      targets: [
        asContractReference(executionRecordRef),
        asContractReference(feedbackArtifactRef),
        asContractReference(postActionMonitoringSnapshotRef),
        asContractReference(actualAssessmentRecordRef),
      ],
      inputVersions: [
        {
          entityId: executionRecordRef.reference.entityId,
          versionId: executionRecordRef.reference.versionId,
        },
      ],
      expectedFacts: ["execution-record:v1"],
      externalEffects: ["登记正式反馈事实；偏差由领域侧按冻结偏差策略计算"],
      impact: "standard",
      commandId: request.envelope.commandId,
      idempotencyKey: request.envelope.idempotencyKey,
      request,
    };
  };

  const go = (path: string): void => {
    const target = projectPath(path);
    if (onNavigate === undefined) navigate(target);
    else onNavigate(target);
  };

  /** 有任务归属的反馈走规范地址；独立执行没有任务，只能沿用其精确旧地址。 */
  const feedbackPath = (reference: {
    readonly entityId: string;
    readonly versionId: string;
  }): string =>
    taskRef === null
      ? `response/feedback/${reference.entityId}?version=${reference.versionId}`
      : buildResponseWorkspacePath({
          taskId: taskRef.reference.entityId,
          version: taskRef.reference.versionId,
          tab: "feedback",
          record: {
            recordKind: "feedback",
            recordId: reference.entityId,
            recordVersion: reference.versionId,
          },
        });

  /** 登记区的加载态：定位与授权未就绪时照实呈现并可重试，不静默隐藏该能力。 */
  const registrationState:
    PageState<KindRef> | { readonly kind: "empty"; readonly message: string } | null =
    taskRef !== null
      ? resolve.state.kind === "ready"
        ? { kind: "ready", value: taskRef }
        : resolve.state.kind === "loading"
          ? { kind: "loading", previous: null }
          : resolve.state
      : executionRef === null
        ? null
        : locatedState.kind !== "ready"
          ? locatedState.kind === "loading"
            ? { kind: "loading", previous: null }
            : locatedState
          : { kind: "empty", message: "该执行记录未归属处置任务，不能登记新的执行" };

  return (
    <>
      {registrationState === null ? null : (
        <Card title="登记执行">
          <p className="ar-note">
            采纳来源取所选任务下已成立的正式建议；独立行动按已发布措施登记。每个引用都分别填写
            标识与版本，页面不拿标识冒充版本，也不用建议替代执行记录。
          </p>
          <PageStateView
            state={registrationState}
            title="任务与建议"
            emptyMessage="该执行记录未归属处置任务，不能登记新的执行"
            onRetry={() => {
              located.retry();
              resolve.retry();
            }}
          >
            {(task) => (
              <>
                <dl>
                  <FieldRow label="处置任务">
                    <VersionRefText reference={task.reference} />
                  </FieldRow>
                  <FieldRow label="当前任务主体">
                    <span className="mono">{actorId}</span>
                  </FieldRow>
                  {adoptedRecommendationRef === null &&
                  recommendations.state.kind !== "ready" ? null : (
                    <FieldRow label="正式建议">
                      {adoptedRecommendationRef === null ? (
                        <span className="ar-note">该任务下暂无已成立的正式建议</span>
                      ) : (
                        <Link
                          className="mono"
                          to={projectPath(
                            buildResponseWorkspacePath({
                              taskId: task.reference.entityId,
                              version: task.reference.versionId,
                              tab: "recommendation",
                              record: {
                                recordKind: "response-recommendation",
                                recordId: adoptedRecommendationRef.reference.entityId,
                                recordVersion: adoptedRecommendationRef.reference.versionId,
                              },
                            }),
                          )}
                        >
                          {adoptedRecommendationRef.reference.entityId}
                        </Link>
                      )}
                    </FieldRow>
                  )}
                </dl>

                <div className="ar-two-col">
                  <FieldCard title="输入">
                    <label className="ar-form-field">
                      执行来源
                      <select
                        value={execForm.mode}
                        onChange={(event) =>
                          setExecForm((form) => ({
                            ...form,
                            mode: event.target.value as ExecutionFormState["mode"],
                          }))
                        }
                      >
                        <option value="adopted-recommendation">已采纳建议</option>
                        <option value="independent-action">独立行动（已发布措施）</option>
                      </select>
                    </label>
                    {execForm.mode === "adopted-recommendation" ? (
                      <div className="ar-two-col">
                        <label className="ar-form-field">
                          建议标识
                          <input
                            type="text"
                            value={execForm.recommendationId}
                            onChange={(event) =>
                              setExecForm((form) => ({
                                ...form,
                                recommendationId: event.target.value.trim(),
                              }))
                            }
                          />
                        </label>
                        <label className="ar-form-field">
                          建议版本
                          <input
                            type="text"
                            value={execForm.recommendationVersion}
                            onChange={(event) =>
                              setExecForm((form) => ({
                                ...form,
                                recommendationVersion: event.target.value.trim(),
                              }))
                            }
                          />
                        </label>
                      </div>
                    ) : (
                      <>
                        <p className="ar-note">措施发布引用（标识 + 版本），至少一项。</p>
                        {execForm.measureRefs.map((ref, index) => (
                          <div className="ar-two-col" key={index}>
                            <label className="ar-form-field">
                              措施发布标识
                              <input
                                type="text"
                                value={ref.id}
                                onChange={(event) =>
                                  setExecForm((form) => ({
                                    ...form,
                                    measureRefs: form.measureRefs.map((item, i) =>
                                      i === index
                                        ? { ...item, id: event.target.value.trim() }
                                        : item,
                                    ),
                                  }))
                                }
                              />
                            </label>
                            <label className="ar-form-field">
                              措施发布版本
                              <input
                                type="text"
                                value={ref.version}
                                onChange={(event) =>
                                  setExecForm((form) => ({
                                    ...form,
                                    measureRefs: form.measureRefs.map((item, i) =>
                                      i === index
                                        ? { ...item, version: event.target.value.trim() }
                                        : item,
                                    ),
                                  }))
                                }
                              />
                            </label>
                            {execForm.measureRefs.length > 1 && (
                              <button
                                type="button"
                                className="ar-chip"
                                onClick={() =>
                                  setExecForm((form) => ({
                                    ...form,
                                    measureRefs: form.measureRefs.filter((_, i) => i !== index),
                                  }))
                                }
                              >
                                移除
                              </button>
                            )}
                          </div>
                        ))}
                        <button
                          type="button"
                          className="ar-chip"
                          onClick={() =>
                            setExecForm((form) => ({
                              ...form,
                              measureRefs: [...form.measureRefs, { id: "", version: "" }],
                            }))
                          }
                        >
                          添加措施发布
                        </button>
                      </>
                    )}
                    <label className="ar-form-field">
                      执行发生时间
                      <input
                        type="datetime-local"
                        value={execForm.executedAt}
                        onChange={(event) =>
                          setExecForm((form) => ({ ...form, executedAt: event.target.value }))
                        }
                      />
                    </label>
                    <label className="ar-form-field">
                      证据来源段标识
                      <input
                        type="text"
                        value={execForm.evidenceSegment}
                        onChange={(event) =>
                          setExecForm((form) => ({
                            ...form,
                            evidenceSegment: event.target.value.trim(),
                          }))
                        }
                      />
                    </label>
                    <div className="ar-two-col">
                      <label className="ar-form-field">
                        证据来源版本标识
                        <input
                          type="text"
                          value={execForm.evidenceSourceId}
                          onChange={(event) =>
                            setExecForm((form) => ({
                              ...form,
                              evidenceSourceId: event.target.value.trim(),
                            }))
                          }
                        />
                      </label>
                      <label className="ar-form-field">
                        证据来源版本号
                        <input
                          type="text"
                          value={execForm.evidenceSourceVersion}
                          onChange={(event) =>
                            setExecForm((form) => ({
                              ...form,
                              evidenceSourceVersion: event.target.value.trim(),
                            }))
                          }
                        />
                      </label>
                    </div>
                    <p className="ar-note">
                      证据引用必须使用已登记的精确来源段与来源版本；本轮不引入文件上传或自由 URL。
                    </p>
                  </FieldCard>

                  <FieldCard title="登记">
                    <p className="ar-note">执行身份取当前已核实主体，不可自由编辑。</p>
                    <ConfirmButton
                      label="登记执行"
                      availability={availabilityFromBusiness(
                        executionAvailability === "allowed" && executionInputComplete
                          ? "allowed"
                          : "business-unavailable",
                        { kind: "business", capability: "warning-response.record" },
                      )}
                      requiredPermission={{
                        kind: "business",
                        capability: "warning-response.record",
                      }}
                      scope={scope}
                      intentRevision={contextKey + JSON.stringify(execForm)}
                      createPlan={executionPlan}
                      submit={async (plan) => ({
                        kind: "reference",
                        resultRef: asContractReference(
                          (await sendExecutionRecord(plan.request)).executionRecordRef,
                        ),
                      })}
                      onSucceeded={(result) => {
                        if (currentContext.current !== contextKey) return;
                        if (result.kind !== "reference" || !("reference" in result.resultRef))
                          return;
                        // 真实精确执行引用写回规范地址：反馈区据此读取权威版本，而不是复用录入标识。
                        go(
                          buildResponseWorkspacePath({
                            taskId: task.reference.entityId,
                            version: task.reference.versionId,
                            tab: "execution",
                            record: {
                              recordKind: "execution-record",
                              recordId: result.resultRef.reference.entityId,
                              recordVersion: result.resultRef.reference.versionId,
                            },
                          }),
                        );
                      }}
                    />
                  </FieldCard>
                </div>
              </>
            )}
          </PageStateView>
        </Card>
      )}

      {executionRef === null ? null : (
        <Card title="执行记录与反馈" style={registrationState === null ? {} : { marginTop: 16 }}>
          <PageStateView
            state={execution.state}
            title="执行记录"
            emptyMessage="该执行记录暂无登记事实"
            onRetry={execution.retry}
          >
            {(value) => (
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
                          <li key={ref.reference.entityId}>
                            <VersionRefText reference={ref.reference} />
                          </li>
                        ))}
                      </ul>
                    )}
                  </FieldRow>
                  <FieldRow label="执行 / 登记主体">
                    <span className="mono">
                      {value.executedByActorId} / {value.recordedByActorId}
                    </span>
                  </FieldRow>
                  <FieldRow label="发生时间">
                    <span className="mono">{value.occurredAt}</span>
                  </FieldRow>
                  <FieldRow label="证据引用">
                    <ul className="ar-ref-list">
                      {value.evidenceReferences.map((reference) => (
                        <li key={reference.sourceSegmentId} className="mono">
                          {reference.sourceSegmentId} · {reference.sourceVersionRef.versionId}
                        </li>
                      ))}
                    </ul>
                  </FieldRow>
                </dl>

                <div className="ar-two-col" style={{ marginTop: 14 }}>
                  <FieldCard title="登记反馈输入">
                    <div className="ar-two-col">
                      <label className="ar-form-field">
                        反馈工件标识
                        <input
                          type="text"
                          value={feedbackForm.feedbackArtifactId}
                          onChange={(event) =>
                            setFeedbackForm((form) => ({
                              ...form,
                              feedbackArtifactId: event.target.value.trim(),
                            }))
                          }
                        />
                      </label>
                      <label className="ar-form-field">
                        反馈工件版本
                        <input
                          type="text"
                          value={feedbackForm.feedbackArtifactVersion}
                          onChange={(event) =>
                            setFeedbackForm((form) => ({
                              ...form,
                              feedbackArtifactVersion: event.target.value.trim(),
                            }))
                          }
                        />
                      </label>
                    </div>
                    <div className="ar-two-col">
                      <label className="ar-form-field">
                        处置后监测快照标识
                        <input
                          type="text"
                          value={feedbackForm.postActionSnapshotId}
                          onChange={(event) =>
                            setFeedbackForm((form) => ({
                              ...form,
                              postActionSnapshotId: event.target.value.trim(),
                            }))
                          }
                        />
                      </label>
                      <label className="ar-form-field">
                        处置后监测快照版本
                        <input
                          type="text"
                          value={feedbackForm.postActionSnapshotVersion}
                          onChange={(event) =>
                            setFeedbackForm((form) => ({
                              ...form,
                              postActionSnapshotVersion: event.target.value.trim(),
                            }))
                          }
                        />
                      </label>
                    </div>
                    <div className="ar-two-col">
                      <label className="ar-form-field">
                        实际评估记录标识
                        <input
                          type="text"
                          value={feedbackForm.actualAssessmentId}
                          onChange={(event) =>
                            setFeedbackForm((form) => ({
                              ...form,
                              actualAssessmentId: event.target.value.trim(),
                            }))
                          }
                        />
                      </label>
                      <label className="ar-form-field">
                        实际评估记录版本
                        <input
                          type="text"
                          value={feedbackForm.actualAssessmentVersion}
                          onChange={(event) =>
                            setFeedbackForm((form) => ({
                              ...form,
                              actualAssessmentVersion: event.target.value.trim(),
                            }))
                          }
                        />
                      </label>
                    </div>
                    <label className="ar-form-field">
                      反馈发生时间
                      <input
                        type="datetime-local"
                        value={feedbackForm.feedbackAt}
                        onChange={(event) =>
                          setFeedbackForm((form) => ({ ...form, feedbackAt: event.target.value }))
                        }
                      />
                    </label>
                  </FieldCard>

                  <FieldCard title="已登记反馈">
                    {value.feedbackRefs.length === 0 ? (
                      <p className="ar-note">该执行记录下暂无已登记反馈。</p>
                    ) : (
                      <ul className="ar-ref-list">
                        {value.feedbackRefs.map((ref) => (
                          <li key={ref.reference.entityId}>
                            <Link className="mono" to={projectPath(feedbackPath(ref.reference))}>
                              {ref.reference.entityId}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                    {value.nextCursor !== undefined && (
                      <div className="ar-next-page">
                        <button
                          type="button"
                          className="ar-chip"
                          onClick={() => setFeedbackCursor(value.nextCursor)}
                        >
                          续页（反馈）
                        </button>
                      </div>
                    )}
                    <p className="ar-note">
                      反馈必须引用已成立的执行记录、已登记反馈工件、处置后监测快照与实际评估记录；
                      页面不提交 P/C，偏差由领域侧按冻结策略计算。
                    </p>
                    <ConfirmButton
                      label="登记反馈"
                      availability={availabilityFromBusiness(
                        feedbackAvailability === "allowed" && feedbackInputComplete
                          ? "allowed"
                          : "business-unavailable",
                        { kind: "business", capability: "warning-response.record" },
                      )}
                      requiredPermission={{
                        kind: "business",
                        capability: "warning-response.record",
                      }}
                      scope={scope}
                      intentRevision={contextKey + JSON.stringify(feedbackForm)}
                      createPlan={() => feedbackPlan(value.executionRecordRef)}
                      submit={async (plan) => ({
                        kind: "reference",
                        resultRef: asContractReference(
                          (await sendResponseFeedback(plan.request)).feedbackRef,
                        ),
                      })}
                      onSucceeded={(result) => {
                        if (currentContext.current !== contextKey) return;
                        if (result.kind !== "reference" || !("reference" in result.resultRef))
                          return;
                        go(feedbackPath(result.resultRef.reference));
                      }}
                    />
                  </FieldCard>
                </div>
              </>
            )}
          </PageStateView>
        </Card>
      )}
    </>
  );
}
