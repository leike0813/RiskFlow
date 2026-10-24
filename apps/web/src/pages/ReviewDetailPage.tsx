import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import AppShell from "../components/AppShell";
import { Card } from "../components/Card";
import { ConfirmButton, useProjectConfirmationScope } from "../components/ConfirmButton";
import { PageStateView } from "../components/PageStateView";
import { StatusTag, type StatusTone } from "../components/StatusTag";
import { VersionTag } from "../components/VersionTag";
import { useEngineering, usePageQuery, useProjectPath, type PageState } from "../api/engineering";
import { clientError, type PreparedCommandV1 } from "../api/client";
import { availabilityFromBusiness } from "../shared/actions.js";
import type { CommandConfirmationPlanV1 } from "../shared/confirmation.js";
import {
  asContractReference,
  prepareReviewDecision,
  readCalibrationSuggestion,
  readIdentificationRun,
  sendReviewDecision,
  type CalibrationView,
  type ReviewTaskRefView as ReviewTaskRef,
} from "../api/operations";
import { readReviewTaskDetail, type ReviewTaskDetailView } from "../api/agentAuditOperations";
import "./ReviewDetailPage.css";

/** 复核类型中文呈现（契约 ReviewTypeV1 五值，UI 不扩张取值）。 */
export const REVIEW_TYPE_LABEL: Record<string, string> = {
  "identification-group": "识别候选复核",
  "knowledge-revision": "知识草案复核",
  "rule-conflict": "规则冲突复核",
  "response-candidate": "处置建议复核",
  "calibration-suggestion": "校准建议复核",
};

export const REVIEW_STATUS_LABEL: Record<string, string> = {
  pending: "待决定",
  decided: "已决定",
  superseded: "已取代",
};

export const REVIEW_STATUS_TONE: Record<string, StatusTone> = {
  pending: "review",
  decided: "success",
  superseded: "neutral",
};

/** 决定写动作的分支：只读授权不等于写权，写可用性只取该分支的 actions 判定。 */
export const REVIEW_DECIDE_BRANCH = "review-audit.decide-review";

/** 契约要求的精确候选集版本引用：实体标识与身份版本缺一不可，UI 不代填。 */
export interface RevisedCandidateRefInput {
  readonly entityId: string;
  readonly versionId: string;
}

export interface ReviewDecisionOption {
  readonly kind: string;
  readonly label: string;
  /** 需要候选集精确引用的决定：识别「修正并通过」与处置「提交修正候选」。 */
  readonly requiresCandidateRef: boolean;
}

/**
 * 契约 ReviewDecisionV1 五类判别联合在 UI 侧的选项表：逐复核类型只列其自身合法分支，
 * 不归并为通用「原样通过」，也不新增第六种决定。
 */
const REVIEW_DECISION_OPTIONS: Readonly<Record<string, readonly ReviewDecisionOption[]>> = {
  "identification-group": [
    { kind: "approve-unchanged", label: "按原样通过", requiresCandidateRef: false },
    { kind: "approve-revised-candidate", label: "修正并通过", requiresCandidateRef: true },
    { kind: "confirm-merge", label: "确认合并", requiresCandidateRef: false },
    { kind: "keep-separate", label: "保持分离", requiresCandidateRef: false },
    { kind: "reject", label: "拒绝", requiresCandidateRef: false },
    { kind: "return-upstream", label: "退回上游", requiresCandidateRef: false },
  ],
  "knowledge-revision": [
    { kind: "approve-publication", label: "批准发布", requiresCandidateRef: false },
    { kind: "reject", label: "拒绝", requiresCandidateRef: false },
    { kind: "return-for-revision", label: "退回修订", requiresCandidateRef: false },
  ],
  "rule-conflict": [
    { kind: "approve-publication", label: "批准发布", requiresCandidateRef: false },
    { kind: "reject", label: "拒绝", requiresCandidateRef: false },
    { kind: "return-for-revision", label: "退回修订", requiresCandidateRef: false },
  ],
  "response-candidate": [
    { kind: "submit-revised-candidate", label: "提交修正候选", requiresCandidateRef: true },
    { kind: "return-upstream", label: "退回上游", requiresCandidateRef: false },
    { kind: "reject", label: "拒绝", requiresCandidateRef: false },
  ],
  "calibration-suggestion": [
    { kind: "approve-draft-creation", label: "批准生成草稿", requiresCandidateRef: false },
    { kind: "reject", label: "拒绝", requiresCandidateRef: false },
    { kind: "return-for-revision", label: "退回修订", requiresCandidateRef: false },
  ],
};

/** 未知复核类型不猜测分支：返回空集合由页面按缺席呈现。 */
export const reviewDecisionOptions = (reviewType: string): readonly ReviewDecisionOption[] =>
  REVIEW_DECISION_OPTIONS[reviewType] ?? [];

const reasonCodeFor = (kind: string): string =>
  kind.startsWith("return-")
    ? "review-return"
    : kind === "reject"
      ? "review-reject"
      : "review-approve";

const candidateKindFor = (reviewType: string): string => {
  if (reviewType === "identification-group") return "identification-candidate-set";
  if (reviewType === "response-candidate") return "recommendation-candidate";
  throw new Error(`复核类型 ${reviewType} 没有候选集引用形态`);
};

/**
 * 统一决定构造器：按复核类型冻结输入，只接受该类型在契约联合中的合法分支；
 * 需要候选集引用的决定必须携带所属模块给出的实体标识与身份版本，UI 不自造候选。
 */
export const buildReviewDecision = (
  reviewType: string,
  option: ReviewDecisionOption,
  candidateRef?: RevisedCandidateRefInput,
): Record<string, unknown> => {
  const target = reviewDecisionOptions(reviewType).find((item) => item.kind === option.kind);
  if (target === undefined) {
    throw new Error(`复核类型 ${reviewType} 不存在决定分支 ${option.kind}`);
  }
  if (!target.requiresCandidateRef) return { reviewType, kind: target.kind };
  if (
    candidateRef === undefined ||
    candidateRef.entityId.trim().length === 0 ||
    candidateRef.versionId.trim().length === 0
  ) {
    throw new Error(`${target.label} 需要所属模块提供的候选集精确版本引用`);
  }
  return {
    reviewType,
    kind: target.kind,
    revisedCandidateRef: {
      kind: candidateKindFor(reviewType),
      reference: { entityId: candidateRef.entityId, versionId: candidateRef.versionId },
    },
  };
};

/** 决定命令幂等键：同一任务同一决定形态重放不重复生效。 */
const decisionCommandId = (
  taskRef: ReviewTaskRef,
  option: ReviewDecisionOption,
  candidateRef?: RevisedCandidateRefInput,
): string => {
  const base = `decide-${taskRef.reviewTaskRef.reference.entityId}-${option.kind}`;
  return candidateRef === undefined ? base : `${base}-${candidateRef.entityId}`;
};

/**
 * 全部复核页面共用的唯一决定请求构造：命令身份、幂等键与决定联合在此定型。
 * 陈旧版本与授权仍由服务端闭合。
 */
export const prepareReviewTaskDecision = (request: {
  readonly projectId: string;
  readonly reviewTaskRef: ReviewTaskRef;
  readonly reviewType: string;
  readonly option: ReviewDecisionOption;
  readonly candidateRef?: RevisedCandidateRefInput;
}): PreparedCommandV1 =>
  prepareReviewDecision(request.projectId, {
    reviewTaskRef: request.reviewTaskRef,
    decision: buildReviewDecision(request.reviewType, request.option, request.candidateRef),
    reasonCode: reasonCodeFor(request.option.kind),
    commandId: decisionCommandId(request.reviewTaskRef, request.option, request.candidateRef),
  });

/** 全部复核页面共用的唯一决定提交路径：只消费已冻结的请求。 */
export const sendReviewTaskDecision = sendReviewDecision;

export type DecisionAvailability = "allowed" | "denied" | "business-unavailable" | "hidden";

/** 动作可用性只取 decide-review 分支的读判定；缺项按无权处理，不假设可用。 */
export const decideAvailability = (detail: ReviewTaskDetailView): DecisionAvailability => {
  const action = detail.actions.find((item) => item.branch === REVIEW_DECIDE_BRANCH);
  const availability = action?.availability ?? "denied";
  if (availability === "business-unavailable" || availability === "hidden") return availability;
  if (availability === "allowed")
    return detail.status === "pending" ? "allowed" : "business-unavailable";
  return "denied";
};

/** 不可用原因码取服务端判定，页面不自行解释为权限或业务结论。 */
const decideReasonCode = (detail: ReviewTaskDetailView): string | undefined =>
  detail.actions.find((item) => item.branch === REVIEW_DECIDE_BRANCH)?.reasonCode;

export interface ReviewDecisionOutcome {
  readonly label: string;
  readonly ok: boolean;
  readonly detail: string;
}

interface DetailQueryResult {
  readonly kind: "missing-identity" | "detail";
  readonly taskRef?: ReviewTaskRef;
  readonly detail?: ReviewTaskDetailView;
}

/**
 * 复核决定面板：队列、详情与识别复核三处共用同一构造器与提交路径，
 * 按钮可用性取 decide-review 分支的真实判定，任务非 pending 时只读。
 */
export function ReviewDecisionPanel({
  taskRef,
  detail,
  candidateOptions,
  onDecided,
}: {
  readonly taskRef: ReviewTaskRef;
  readonly detail: ReviewTaskDetailView;
  /** 候选集引用来自所属模块；缺身份版本的条目只能定位，不能据此构造决定。 */
  readonly candidateOptions: readonly { readonly entityId: string; readonly versionId?: string }[];
  readonly onDecided: (outcome: ReviewDecisionOutcome) => void;
}) {
  const [candidateIndex, setCandidateIndex] = useState(0);
  const options = reviewDecisionOptions(detail.reviewType);
  const availability = decideAvailability(detail);
  const scope = useProjectConfirmationScope();
  const selected = candidateOptions[candidateIndex];
  const candidateRef =
    selected !== undefined && selected.versionId !== undefined && selected.versionId.length > 0
      ? { entityId: selected.entityId, versionId: selected.versionId }
      : undefined;

  if (options.length === 0) {
    return (
      <div className="rv-muted">该复核类型在契约中没有可提交的决定分支，暂不支持在此决定。</div>
    );
  }

  const plan = (option: ReviewDecisionOption): CommandConfirmationPlanV1<PreparedCommandV1> => {
    // 请求在打开确认这一刻定型：命令身份、幂等键与决定联合此后不再重算。
    if (scope === undefined || scope.kind !== "project") throw clientError("CONTRACT_INVALID");
    if (option.requiresCandidateRef && candidateRef === undefined)
      throw clientError("CONTRACT_INVALID");
    const candidateInput = option.requiresCandidateRef ? candidateRef : undefined;
    const request = prepareReviewTaskDecision({
      projectId: scope.projectId,
      reviewTaskRef: taskRef,
      reviewType: detail.reviewType,
      option,
      ...(candidateInput === undefined ? {} : { candidateRef: candidateInput }),
    });
    return {
      confirmationId: `confirm-${request.envelope.commandId}`,
      operationId: REVIEW_DECIDE_BRANCH,
      scope,
      targets: [asContractReference(request.envelope.payload.reviewTaskRef)],
      inputVersions: [
        {
          entityId: taskRef.reviewTaskRef.reference.entityId,
          versionId: taskRef.reviewTaskRef.reference.versionId,
        },
        {
          entityId: detail.targetRef.reference.entityId,
          versionId: detail.targetRef.reference.versionId,
        },
        ...(candidateInput === undefined ? [] : [candidateInput]),
      ],
      expectedFacts: ["review-task:v1"],
      externalEffects: [`${option.label}：决定写入审计日志且不可撤销，等待中的运行据此恢复或改道`],
      impact: "standard",
      commandId: request.envelope.commandId,
      idempotencyKey: request.envelope.idempotencyKey,
      request,
    };
  };

  const submit = async (option: ReviewDecisionOption, prepared: PreparedCommandV1) => {
    try {
      const submitted = await sendReviewDecision(prepared);
      onDecided({
        label: option.label,
        ok: true,
        detail: `已登记决定 ${submitted.reviewDecisionRef.reference.entityId}`,
      });
      return {
        kind: "reference" as const,
        resultRef: asContractReference(submitted.reviewDecisionRef),
      };
    } catch (error) {
      const code = error instanceof Error ? error.message : "TERMINAL_FAILURE";
      onDecided({ label: option.label, ok: false, detail: `提交失败（${code}）` });
      throw error;
    }
  };

  return (
    <>
      <ul className="rv-decision-list" data-review-decisions="true">
        {options.map((option) => {
          const missingRef = option.requiresCandidateRef && candidateRef === undefined;
          const effective: DecisionAvailability =
            missingRef && availability === "allowed" ? "business-unavailable" : availability;
          const reasonCode = decideReasonCode(detail);
          const reason =
            availability !== "allowed"
              ? `${detail.status === "pending" ? "服务端判定该决定分支当前不可提交" : `任务已${REVIEW_STATUS_LABEL[detail.status] ?? detail.status}，只读`}${reasonCode === undefined ? "" : `（${reasonCode}）`}`
              : missingRef
                ? "当前修正候选缺少精确版本，暂不能用于决定"
                : undefined;
          return (
            <li key={option.kind} className="rv-decision-item" data-review-decision={option.kind}>
              <ConfirmButton
                label={option.label}
                availability={availabilityFromBusiness(effective, {
                  kind: "business",
                  capability: "review-audit.decide",
                })}
                requiredPermission={{ kind: "business", capability: "review-audit.decide" }}
                scope={scope}
                intentRevision={`${detail.reviewTaskRef.reference.entityId}-${detail.reviewTaskRef.reference.versionId}-${candidateRef?.entityId ?? ""}-${candidateRef?.versionId ?? ""}`}
                createPlan={() => plan(option)}
                submit={(frozen) => submit(option, frozen.request)}
              />
              {reason === undefined ? null : <p className="rv-muted">{reason}</p>}
            </li>
          );
        })}
      </ul>
      {candidateOptions.length > 0 && (
        <fieldset className="rv-candidates">
          <legend>修正候选（取自复核详情返回的候选引用）</legend>
          {candidateOptions.map((candidate, index) => (
            <label key={candidate.entityId} className="rv-candidate">
              <input
                type="radio"
                name="revised-candidate"
                checked={candidateIndex === index}
                onChange={() => setCandidateIndex(index)}
              />
              <span className="mono">{candidate.entityId}</span>
              <span className="rv-muted">
                {candidate.versionId === undefined
                  ? "详情只给出候选标识，未给出身份版本，不能据此构造精确决定"
                  : candidate.versionId}
              </span>
            </label>
          ))}
        </fieldset>
      )}
    </>
  );
}

/** 复核任务详情的只读区块：身份、目标、动作可用性与已登记决定，全部来自复核详情读。 */
export function ReviewTaskFactsCard({ detail }: { readonly detail: ReviewTaskDetailView }) {
  return (
    <Card
      title="复核任务"
      extra={
        <StatusTag tone={REVIEW_STATUS_TONE[detail.status] ?? "neutral"}>
          {REVIEW_STATUS_LABEL[detail.status] ?? detail.status}
        </StatusTag>
      }
    >
      <dl className="rv-field-grid" data-review-facts="true">
        <div className="rv-field">
          <dt>任务标识</dt>
          <dd className="mono">{detail.reviewTaskRef.reference.entityId}</dd>
        </div>
        <div className="rv-field">
          <dt>任务身份版本</dt>
          <dd>
            <VersionTag>{detail.reviewTaskRef.reference.versionId}</VersionTag>
          </dd>
        </div>
        <div className="rv-field">
          <dt>复核类型</dt>
          <dd>{REVIEW_TYPE_LABEL[detail.reviewType] ?? detail.reviewType}</dd>
        </div>
        <div className="rv-field">
          <dt>复核对象</dt>
          <dd className="mono">
            {detail.targetRef.kind} · {detail.targetRef.reference.entityId}
          </dd>
        </div>
        <div className="rv-field">
          <dt>目标版本</dt>
          <dd>
            <VersionTag>{detail.targetRef.reference.versionId}</VersionTag>
          </dd>
        </div>
        <div className="rv-field">
          <dt>等待运行</dt>
          <dd className={detail.reviewTaskRef.waitingRunRef === undefined ? "rv-muted" : "mono"}>
            {detail.reviewTaskRef.waitingRunRef === undefined
              ? "详情未返回等待运行引用"
              : `${detail.reviewTaskRef.waitingRunRef.kind} · ${detail.reviewTaskRef.waitingRunRef.reference.entityId}`}
          </dd>
        </div>
        <div className="rv-field">
          <dt>请求人</dt>
          <dd>{detail.requestedBy}</dd>
        </div>
        <div className="rv-field">
          <dt>请求时间</dt>
          <dd className="mono">{detail.requestedAt}</dd>
        </div>
        <div className="rv-field">
          <dt>决定时间</dt>
          <dd className={detail.decidedAt === undefined ? "rv-muted" : "mono"}>
            {detail.decidedAt ?? "尚未决定"}
          </dd>
        </div>
        <div className="rv-field">
          <dt>取代时间</dt>
          <dd className={detail.supersededAt === undefined ? "rv-muted" : "mono"}>
            {detail.supersededAt ?? "未被取代"}
          </dd>
        </div>
      </dl>
    </Card>
  );
}

/** 已登记决定：原样呈现原五类决定形态，不改写为通用结论。 */
export function ReviewDecisionRecordCard({ detail }: { readonly detail: ReviewTaskDetailView }) {
  return (
    <Card title="已登记决定">
      <div data-review-decision-records="true">
        {detail.decision === undefined ? (
          <div className="rv-muted">该复核任务尚无决定记录。</div>
        ) : (
          <dl className="rv-field-grid">
            <div className="rv-field">
              <dt>决定引用</dt>
              <dd className="mono">{detail.decision.reviewDecisionRef.reference.entityId}</dd>
            </div>
            <div className="rv-field">
              <dt>决定形态</dt>
              <dd className="mono">
                {String(detail.decision.decision.kind)} ·{" "}
                {String(detail.decision.decision.reviewType)}
              </dd>
            </div>
            <div className="rv-field">
              <dt>原因码</dt>
              <dd className="mono">{detail.decision.reasonCode}</dd>
            </div>
            <div className="rv-field">
              <dt>决定人</dt>
              <dd>{detail.decision.actorRef}</dd>
            </div>
            <div className="rv-field">
              <dt>决定时间</dt>
              <dd className="mono">{detail.decision.decidedAt}</dd>
            </div>
            {detail.decision.decision.revisedCandidateRef !== undefined && (
              <div className="rv-field">
                <dt>所选候选</dt>
                <dd className="mono">
                  {String(
                    (
                      detail.decision.decision.revisedCandidateRef as {
                        reference?: { entityId?: string; versionId?: string };
                      }
                    ).reference?.entityId,
                  )}{" "}
                  <VersionTag>
                    {String(
                      (
                        detail.decision.decision.revisedCandidateRef as {
                          reference?: { entityId?: string; versionId?: string };
                        }
                      ).reference?.versionId,
                    )}
                  </VersionTag>
                </dd>
              </div>
            )}
          </dl>
        )}
      </div>
    </Card>
  );
}

/**
 * 识别候选／证据：只读呈现上游已生成的精确候选引用。
 * 六种分支由统一决定面板按 `identification-group` 给出；页面不生成、不编辑候选。
 */
export function IdentificationCandidateSection({
  detail,
}: {
  readonly detail: ReviewTaskDetailView;
}) {
  return (
    <Card title="识别候选与证据">
      <div
        data-review-candidates="true"
        data-review-candidates-state={detail.revisedCandidateRefs.length === 0 ? "empty" : "ready"}
      >
        <dl className="rv-field-grid">
          <div className="rv-field">
            <dt>复核对象</dt>
            <dd className="mono">
              {detail.targetRef.kind} · {detail.targetRef.reference.entityId}
            </dd>
          </div>
          <div className="rv-field">
            <dt>对象版本</dt>
            <dd>
              <VersionTag>{detail.targetRef.reference.versionId}</VersionTag>
            </dd>
          </div>
        </dl>
        {detail.revisedCandidateRefs.length === 0 ? (
          <p className="rv-muted">当前没有可用的修正候选。</p>
        ) : (
          <ul className="rv-candidate-refs">
            {detail.revisedCandidateRefs.map((candidateRef) => (
              <li
                key={`${candidateRef.kind}:${candidateRef.reference.entityId}:${candidateRef.reference.versionId}`}
                data-identification-candidate={candidateRef.reference.entityId}
              >
                <span className="mono">
                  {candidateRef.kind} · {candidateRef.reference.entityId}
                </span>{" "}
                <VersionTag>{candidateRef.reference.versionId}</VersionTag>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}

/**
 * 校准逐项确定性校验：只读列表。
 * 逐项结果不构成部分接受——人工决定始终是整个建议的批准生成草稿／拒绝／退回。
 */
export function CalibrationValidationList({
  validation,
}: {
  readonly validation: CalibrationView;
}) {
  return (
    <div className="rv-calibration">
      <dl className="rv-field-grid">
        <div className="rv-field">
          <dt>建议状态</dt>
          <dd className="mono">{validation.status}</dd>
        </div>
        <div className="rv-field">
          <dt>校验策略</dt>
          <dd>
            <VersionTag>{validation.validationPolicyRef.versionId}</VersionTag>
          </dd>
        </div>
      </dl>
      {validation.operations.length === 0 ? (
        <p className="rv-muted">该建议没有登记确定性校验项。</p>
      ) : (
        <ul className="rv-calibration-items">
          {validation.operations.map((operation, index) => (
            <li
              key={`${String(operation.operation)}-${index}`}
              className="rv-calibration-item"
              data-review-calibration-item="true"
            >
              <span className="mono">{String(operation.operation)}</span>{" "}
              <StatusTag tone={operation.valid ? "success" : "failed"}>
                {operation.valid ? "通过" : "拒绝"}
              </StatusTag>
              {operation.reasonCode === undefined ? null : (
                <span className="mono rv-muted">{operation.reasonCode}</span>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="rv-muted" data-review-calibration-decision="whole-suggestion">
        逐项校验只读；人工决定只作用于整个建议，不提供逐项接受、也不直接改配置。
      </p>
    </div>
  );
}

/**
 * 按精确目标引用读取校准建议的逐项校验（原 `calibration-read`）。
 * 失败只在本区显示，整体三类决定仍然可用。
 */
export function CalibrationValidationPanel({
  targetRef,
}: {
  readonly targetRef: ReviewTaskDetailView["targetRef"];
}) {
  const { state } = usePageQuery<CalibrationView>(
    (projectId, signal) => readCalibrationSuggestion(projectId, targetRef, signal),
    [targetRef.kind, targetRef.reference.entityId, targetRef.reference.versionId],
  );
  return (
    <Card title="校准逐项确定性校验">
      <section
        aria-label="校准逐项确定性校验"
        data-review-calibration-validation="true"
        data-review-calibration-state={state.kind}
      >
        {state.kind === "ready" ? (
          <CalibrationValidationList validation={state.value} />
        ) : (
          <p className="rv-muted">
            {state.kind === "error"
              ? `读取逐项校验失败（${state.error.code}），整体决定仍可提交。`
              : state.kind === "forbidden"
                ? "当前角色不具备读取该建议逐项校验的权限，整体决定仍可提交。"
                : "正在读取校准逐项校验…"}
          </p>
        )}
      </section>
    </Card>
  );
}

export function ReviewTaskBody(props: Parameters<typeof ReviewTaskBodyContent>[0]) {
  return props.detail.reviewType === "identification-group" &&
    props.detail.status === "pending" &&
    props.detail.revisedCandidateRefs.length === 0 ? (
    <IdentificationReviewTaskBody {...props} />
  ) : (
    <ReviewTaskBodyContent {...props} />
  );
}

function IdentificationReviewTaskBody(props: Parameters<typeof ReviewTaskBodyContent>[0]) {
  const task = props.taskRef;
  const { state, retry } = usePageQuery(
    async (projectId, signal) => {
      const run = await readIdentificationRun(
        projectId,
        { runId: task.waitingRunRef.reference.entityId },
        signal,
      );
      if (
        !run.reviewTaskRefs.some(
          (item) =>
            item.reviewTaskRef.reference.entityId === task.reviewTaskRef.reference.entityId &&
            item.reviewTaskRef.reference.versionId === task.reviewTaskRef.reference.versionId,
        )
      )
        throw clientError("STALE_VERSION");
      return run.revisedCandidateRefs ?? [];
    },
    [
      task.waitingRunRef.reference.entityId,
      task.reviewTaskRef.reference.entityId,
      task.reviewTaskRef.reference.versionId,
    ],
  );
  const detail =
    state.kind === "ready" ? { ...props.detail, revisedCandidateRefs: state.value } : props.detail;
  return (
    <>
      {state.kind === "ready" ? null : (
        <Card title="修正候选">
          <section data-review-candidate-read={state.kind}>
            <p className="rv-muted">
              {state.kind === "loading"
                ? "修正候选读取中…"
                : state.kind === "idle"
                  ? "请先选择工程。"
                  : "修正候选当前不可用，原复核任务仍可查看。"}
            </p>
            {state.kind === "loading" || state.kind === "idle" ? null : (
              <button type="button" onClick={retry}>
                重试
              </button>
            )}
          </section>
        </Card>
      )}
      <ReviewTaskBodyContent {...props} detail={detail} />
    </>
  );
}

/**
 * 统一复核正文：同一页面承载五类复核。
 * 识别补上候选／证据与六分支，校准补上逐项只读校验，其余三类只按自身决定集合呈现。
 */
function ReviewTaskBodyContent({
  taskRef,
  detail,
  projectId,
  onDecided,
}: {
  readonly taskRef: ReviewTaskRef;
  readonly detail: ReviewTaskDetailView;
  readonly projectId: string | null;
  readonly onDecided: (outcome: ReviewDecisionOutcome) => void;
}) {
  return (
    <div className="rv-stack" data-review-body="v1" data-review-type={detail.reviewType}>
      <ReviewTaskFactsCard detail={detail} />

      {detail.reviewType === "identification-group" ? (
        <IdentificationCandidateSection detail={detail} />
      ) : null}

      {detail.reviewType === "calibration-suggestion" ? (
        <CalibrationValidationPanel targetRef={detail.targetRef} />
      ) : null}

      <Card title="提交决定">
        {projectId === null ? (
          <div className="rv-muted">尚未选择工程，无法提交决定。</div>
        ) : (
          <ReviewDecisionPanel
            taskRef={taskRef}
            detail={detail}
            candidateOptions={detail.revisedCandidateRefs.map((candidateRef) => ({
              entityId: candidateRef.reference.entityId,
              versionId: candidateRef.reference.versionId,
            }))}
            onDecided={onDecided}
          />
        )}
      </Card>

      <ReviewDecisionRecordCard detail={detail} />
    </div>
  );
}

/**
 * 深链按精确身份窄读；决定所需完整任务引用只取所属详情返回值。
 */
export const useLocatedReviewTask = (
  taskId: string | undefined,
  versionId: string | null,
): {
  readonly state: PageState<DetailQueryResult> | { readonly kind: "idle" };
  readonly retry: () => void;
} =>
  usePageQuery<DetailQueryResult>(
    async (projectId, signal) => {
      if (taskId === undefined || versionId === null) return { kind: "missing-identity" };
      const detail = await readReviewTaskDetail(
        projectId,
        { kind: "review-task", reference: { entityId: taskId, versionId } },
        signal,
      );
      return {
        kind: "detail",
        taskRef: {
          reviewTaskRef: { kind: "review-task", reference: detail.reviewTaskRef.reference },
          reviewType: detail.reviewTaskRef.reviewType,
          targetRef: detail.reviewTaskRef.targetRef,
          waitingRunRef: detail.reviewTaskRef.waitingRunRef,
        },
        detail,
      };
    },
    [taskId, versionId],
  );

export default function ReviewDetailPage() {
  const { selector } = useEngineering();
  const projectPath = useProjectPath();
  const { taskId } = useParams();
  const [searchParams] = useSearchParams();
  const versionId = searchParams.get("version");
  const [outcomes, setOutcomes] = useState<readonly ReviewDecisionOutcome[]>([]);

  const { state, retry } = useLocatedReviewTask(taskId, versionId);
  // 复核类型与状态由任务自身决定，不由页签决定；未读出前两个属性一律缺席。
  const locatedOnPage = state.kind === "ready" ? state.value.detail : undefined;

  return (
    <AppShell
      activeNav="review"
      agentContext={
        selector.projectId === null
          ? []
          : [selector.projectId, taskId ?? ""].filter((tag) => tag.length > 0)
      }
    >
      <div
        className="page"
        data-review-detail="true"
        data-review-type={locatedOnPage?.reviewType}
        data-review-status={locatedOnPage?.status}
      >
        <header className="page-header">
          <div>
            <h1 className="page-title">复核详情</h1>
            <p className="page-subtitle">按实体标识与身份版本定位的复核任务、决定与后续精确引用</p>
          </div>
        </header>

        {outcomes.length > 0 && (
          <Card title="决定提交结果" style={{ marginBottom: 16 }}>
            <ul className="rv-outcomes">
              {outcomes.map((outcome, index) => (
                <li key={index} className={outcome.ok ? "rv-ok" : "rv-fail"}>
                  {outcome.label}：{outcome.detail}
                </li>
              ))}
            </ul>
          </Card>
        )}

        <PageStateView
          state={state}
          title="复核详情"
          emptyMessage="未找到该复核任务"
          forbiddenHint="复核任务不存在，或当前角色不具备复核详情读取权限"
          onRetry={retry}
        >
          {(result) => {
            if (result.kind === "missing-identity") {
              return (
                <Card title="复核详情">
                  <div className="rv-muted">
                    缺少复核任务的身份版本。请从复核队列点击任务进入，并在地址栏携带
                    <span className="mono"> ?version=&lt;身份版本&gt;</span>。
                  </div>
                  <Link className="rv-back" to={projectPath("/review")}>
                    返回复核队列
                  </Link>
                </Card>
              );
            }
            if (result.taskRef === undefined || result.detail === undefined) {
              return (
                <Card title="复核详情">
                  <div className="rv-muted">复核任务不可用，请返回复核队列选择任务。</div>
                  <Link className="rv-back" to={projectPath("/review")}>
                    返回复核队列
                  </Link>
                </Card>
              );
            }
            return (
              <ReviewTaskBody
                taskRef={result.taskRef}
                detail={result.detail}
                projectId={selector.projectId}
                onDecided={(outcome) => {
                  setOutcomes((prev) => [outcome, ...prev]);
                  retry();
                }}
              />
            );
          }}
        </PageStateView>
      </div>
    </AppShell>
  );
}
