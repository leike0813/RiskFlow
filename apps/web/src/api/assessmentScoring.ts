/**
 * 评分复核接线（IP-07）。
 *
 * 读取走既有风险评估读分支的 `scoring-read` 操作，返回评分上下文与候选；
 * 修订走评分所有者分支 `risk-assessment.revise-scoring`（能力与复核决定相同），
 * 传输载荷是契约里 revise-scoring 的分支载荷，不额外包一层 `kind`。
 *
 * 页面只拿到这里定义的轻量视图：core 的评分 Schema 不进入 web，形状漂移
 * 一律收敛为 TERMINAL_FAILURE，页面据此进入失败态而不是渲染半个结果。
 */
import {
  ApprovalDecisionRefV1Schema,
  ContentArtifactRefV1Schema,
  type ApprovalSubmissionDetailV1,
} from "@riskflow/contracts/ports";
import {
  PersistedEvidenceReferenceSchema,
  type PersistedEvidenceReference,
} from "@riskflow/contracts/common";
import {
  clientError,
  prepareCommand,
  sendPreparedCommand,
  submitQuery,
  type PreparedCommandV1,
} from "./client.js";

import { asScoringThreshold, thresholdText } from "./operations";

export const ASSESSMENT_SCORING_READ_BRANCH = "risk-assessment.read";
export const ASSESSMENT_SCORING_REVISION_BRANCH = "risk-assessment.revise-scoring";

const drift = () => clientError("TERMINAL_FAILURE");

const asRecord = (value: unknown): Record<string, unknown> => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw drift();
  return value as Record<string, unknown>;
};

const asArray = (value: unknown): unknown[] => {
  if (!Array.isArray(value)) throw drift();
  return value;
};

const asString = (value: unknown): string => {
  if (typeof value !== "string" || value.length === 0) throw drift();
  return value;
};

const asNumber = (value: unknown): number => {
  if (typeof value !== "number" || !Number.isFinite(value)) throw drift();
  return value;
};

const asBoolean = (value: unknown): boolean => {
  if (typeof value !== "boolean") throw drift();
  return value;
};

export interface ScoringArtifactRef {
  readonly entityId: string;
  readonly versionId: string;
}

export type ScoringEvidenceReferenceView = PersistedEvidenceReference;

export interface ScoringRubricLevelView {
  readonly levelId: string;
  readonly description: string;
  readonly minScore: number;
  readonly maxScore: number;
}

export interface ScoringRubricView {
  readonly instruction: string;
  readonly allowNumericEstimation: boolean;
  readonly requireReview: boolean;
  /** 证据要求按顺序编号，复核覆盖以下标确认。 */
  readonly evidenceRequirements: readonly string[];
  readonly levels: readonly ScoringRubricLevelView[];
}

export interface ScoringIndicatorView {
  readonly indicatorId: string;
  readonly name: string;
  readonly valueKind: string;
  readonly canonicalUnit?: string;
  readonly rubric: ScoringRubricView;
  readonly conservativeEvidence?: readonly ScoringEvidenceReferenceView[];
}

export interface ScoringEvidenceView {
  readonly evidenceId: string;
  readonly evidenceReference: ScoringEvidenceReferenceView;
  readonly text: string;
}

export interface ScoringContextView {
  readonly indicators: readonly ScoringIndicatorView[];
  readonly evidence: readonly ScoringEvidenceView[];
}

export interface ScoringCandidateItemView {
  readonly indicatorId: string;
  readonly status: "scored" | "insufficient-evidence";
  readonly levelId?: string;
  readonly baseScore?: number;
  readonly judgedValue?: number | boolean | string;
  readonly unit?: string;
  readonly evidenceReferences: readonly ScoringEvidenceReferenceView[];
  readonly reason: string;
  readonly issues: readonly string[];
  readonly evidenceRequirementsCovered: readonly number[];
}

export interface ScoringCandidateView {
  readonly items: readonly ScoringCandidateItemView[];
}

export interface AssessmentScoringReviewView {
  readonly contextRef: ScoringArtifactRef;
  readonly candidateRef: ScoringArtifactRef;
  readonly context: ScoringContextView;
  readonly candidate: ScoringCandidateView;
}

/** 修订载荷项：与契约 revise-scoring 的分支载荷逐字段对齐。 */
export interface ScoringRevisionItem {
  readonly indicatorId: string;
  readonly levelId: string;
  readonly baseScore: number;
  readonly judgedValue?: number | boolean | string;
  readonly unit?: string;
  readonly reason: string;
  readonly evidenceReferences: readonly ScoringEvidenceReferenceView[];
  readonly evidenceRequirementsCovered: readonly number[];
}

const artifactRefOf = (ref: ScoringArtifactRef) => ({
  kind: "content-artifact" as const,
  reference: { entityId: ref.entityId, versionId: ref.versionId },
});

const decodeEvidenceReference = (value: unknown): ScoringEvidenceReferenceView => {
  const parsed = PersistedEvidenceReferenceSchema.safeParse(value);
  if (!parsed.success) throw drift();
  return parsed.data;
};

const decodeRubric = (value: unknown): ScoringRubricView => {
  const record = asRecord(value);
  return {
    instruction: asString(record.instruction),
    allowNumericEstimation: asBoolean(record.allowNumericEstimation),
    requireReview: asBoolean(record.requireReview),
    evidenceRequirements: asArray(record.evidenceRequirements).map(asString),
    levels: asArray(record.levels).map((item) => {
      const level = asRecord(item);
      return {
        levelId: asString(level.levelId),
        description: asString(level.description),
        minScore: asNumber(level.minScore),
        maxScore: asNumber(level.maxScore),
      };
    }),
  };
};

const decodeContext = (value: unknown): ScoringContextView => {
  const record = asRecord(value);
  return {
    indicators: asArray(record.indicators).map((item, index) => {
      const indicator = asRecord(item);
      const rule = asRecord(indicator.rule);
      const conservativeEvidence =
        indicator.conservativeEvidence === undefined
          ? undefined
          : asArray(indicator.conservativeEvidence).map(decodeEvidenceReference);
      return {
        indicatorId: asString(indicator.indicatorId),
        name:
          indicator.name === indicator.indicatorId
            ? `指标 ${index + 1}${indicator.canonicalUnit ? `（${asString(indicator.canonicalUnit)}）` : ""}`
            : asString(indicator.name),
        valueKind: asString(indicator.valueKind),
        ...(indicator.canonicalUnit === undefined
          ? {}
          : { canonicalUnit: asString(indicator.canonicalUnit) }),
        ...(conservativeEvidence === undefined ? {} : { conservativeEvidence }),
        rubric:
          conservativeEvidence === undefined
            ? decodeRubric(rule.judgmentRubric)
            : {
                instruction: "根据该指标的历史观测复核暂评档位。",
                allowNumericEstimation: false,
                requireReview: false,
                evidenceRequirements: [],
                levels: asArray(rule.scoringThresholds).map((item) => {
                  const tier = asScoringThreshold(item);
                  const score = tier.score;
                  return {
                    levelId: tier.thresholdId,
                    description: thresholdText(
                      tier,
                      indicator.canonicalUnit === undefined
                        ? ""
                        : asString(indicator.canonicalUnit),
                    ),
                    minScore: score,
                    maxScore: score,
                  };
                }),
              },
      };
    }),
    evidence: asArray(record.evidence).map((item) => {
      const evidence = asRecord(item);
      return {
        evidenceId: asString(evidence.evidenceId),
        evidenceReference: decodeEvidenceReference(evidence.evidenceReference),
        text: asString(evidence.text),
      };
    }),
  };
};

const decodeCandidate = (value: unknown): ScoringCandidateView => {
  const record = asRecord(value);
  return {
    items: asArray(record.items).map((item) => {
      const candidate = asRecord(item);
      const status = asString(candidate.status);
      if (status !== "scored" && status !== "insufficient-evidence") throw drift();
      const judgedValue = candidate.judgedValue;
      return {
        indicatorId: asString(candidate.indicatorId),
        status,
        ...(candidate.levelId === undefined ? {} : { levelId: asString(candidate.levelId) }),
        ...(candidate.baseScore === undefined ? {} : { baseScore: asNumber(candidate.baseScore) }),
        ...(judgedValue === undefined || judgedValue === null
          ? {}
          : { judgedValue: asScalar(judgedValue) }),
        ...(candidate.unit === undefined ? {} : { unit: asString(candidate.unit) }),
        evidenceReferences: asArray(candidate.evidenceReferences).map(decodeEvidenceReference),
        reason: asString(candidate.reason),
        issues: asArray(candidate.issues).map(asString),
        evidenceRequirementsCovered: asArray(candidate.evidenceRequirementsCovered).map(asNumber),
      };
    }),
  };
};

const asScalar = (value: unknown): number | boolean | string => {
  if (typeof value === "number") return asNumber(value);
  if (typeof value === "boolean") return value;
  return asString(value);
};

/** 评分上下文与候选的窄读：只按精确工件引用读取，不接受手填标识。 */
export const readAssessmentScoringReview = async (
  projectId: string,
  refs: {
    readonly contextRef?: ScoringArtifactRef;
    readonly candidateRef: ScoringArtifactRef;
  },
  signal?: AbortSignal,
): Promise<AssessmentScoringReviewView> => {
  const result = asRecord(
    await submitQuery({
      projectId,
      branch: ASSESSMENT_SCORING_READ_BRANCH,
      payload: {
        operation: "scoring-read",
        ...(refs.contextRef ? { contextRef: artifactRefOf(refs.contextRef) } : {}),
        candidateRef: artifactRefOf(refs.candidateRef),
      },
      ...(signal === undefined ? {} : { signal }),
    }),
  );
  if (result.kind !== "scoring-read") throw drift();
  const context = decodeContext(result.context);
  const candidate = decodeCandidate(result.candidate);
  // 候选必须覆盖上下文的全部指标，缺项时逐项复核无从谈起。
  const covered = new Set(candidate.items.map((item) => item.indicatorId));
  if (context.indicators.some((indicator) => !covered.has(indicator.indicatorId))) throw drift();
  return {
    contextRef: ContentArtifactRefV1Schema.parse(result.contextRef).reference,
    candidateRef: refs.candidateRef,
    context,
    candidate,
  };
};

export const prepareScoringRevision = (input: {
  readonly detail: Pick<ApprovalSubmissionDetailV1, "projectId" | "approvalSubmissionRef" | "unit">;
  readonly items: readonly ScoringRevisionItem[];
}): PreparedCommandV1 => {
  const { projectId, approvalSubmissionRef, unit } = input.detail;
  if (!unit || approvalSubmissionRef.approvalPoint !== "scoring-acceptance" || !input.items.length)
    throw clientError("CONTRACT_INVALID");
  return prepareCommand({
    projectId,
    branch: ASSESSMENT_SCORING_REVISION_BRANCH,
    unit,
    payload: {
      approvalSubmissionRef,
      targetRef: approvalSubmissionRef.targetRef,
      items: input.items,
      reason: input.items
        .map((item) => item.reason)
        .join("；")
        .slice(0, 4000),
    },
  });
};

export const sendScoringRevision = async (prepared: PreparedCommandV1, signal?: AbortSignal) => {
  const envelope = asRecord(await sendPreparedCommand(prepared, signal));
  if (envelope.kind === "failed") {
    const error = asRecord(envelope.error);
    throw clientError(typeof error.code === "string" ? error.code : "TERMINAL_FAILURE");
  }
  if (envelope.kind !== "succeeded") throw drift();
  const result = asRecord(envelope.result);
  if (result.kind !== "decided") throw drift();
  return ApprovalDecisionRefV1Schema.parse(result.approvalDecisionRef);
};

/** 复核者逐项改判的草稿：一项对应一个指标的档位、分数、依据、证据与覆盖确认。 */
export interface ScoringItemDraft {
  readonly levelId: string;
  readonly baseScore: string;
  readonly judgedValue: string;
  readonly reason: string;
  readonly evidenceIds: readonly string[];
  readonly coveredRequirements: readonly number[];
}

export interface ScoringRevisionIssue {
  readonly indicatorId: string;
  readonly message: string;
}

export interface ScoringRevisionPlan {
  /** 无问题且存在改判项时才可提交。 */
  readonly ok: boolean;
  readonly items: readonly ScoringRevisionItem[];
  readonly issues: readonly ScoringRevisionIssue[];
}

const evidenceKey = (reference: ScoringEvidenceReferenceView): string =>
  "sourceVersion" in reference
    ? `${reference.locator.sourceSegmentId}/${reference.sourceVersion.entityId}/${reference.sourceVersion.versionId}`
    : JSON.stringify(reference);

const sameSet = (left: readonly string[], right: readonly string[]): boolean =>
  left.length === right.length && left.every((item) => right.includes(item));

/** 证据引用回指上下文证据标识；上下文没有的引用视为已失效。 */
const evidenceIdOf = (
  reference: ScoringEvidenceReferenceView,
  context: ScoringContextView,
): string | undefined =>
  context.evidence.find((item) => evidenceKey(item.evidenceReference) === evidenceKey(reference))
    ?.evidenceId;

/** 候选证据引用回指上下文证据标识；上下文没有的引用不计入。 */
export const scoringEvidenceIds = (
  references: readonly ScoringEvidenceReferenceView[],
  context: ScoringContextView,
): string[] =>
  references
    .map((reference) => evidenceIdOf(reference, context))
    .filter((id): id is string => id !== undefined);

/**
 * 由草稿构造修订载荷：只提交复核者实际改判的指标，逐项校验档位、分数范围、
 * 依据、证据与证据要求覆盖。缺证据的指标不给分——它只能退回补资料。
 */
export const buildScoringRevision = (input: {
  readonly context: ScoringContextView;
  readonly candidate: ScoringCandidateView;
  readonly drafts: Readonly<Record<string, ScoringItemDraft>>;
}): ScoringRevisionPlan => {
  const items: ScoringRevisionItem[] = [];
  const issues: ScoringRevisionIssue[] = [];
  for (const indicator of input.context.indicators) {
    const original = input.candidate.items.find(
      (item) => item.indicatorId === indicator.indicatorId,
    );
    if (original === undefined) {
      issues.push({ indicatorId: indicator.indicatorId, message: "候选缺少该指标，无法复核" });
      continue;
    }
    const draft = input.drafts[indicator.indicatorId];
    if (draft === undefined) continue;
    if (
      original.status !== "scored" &&
      draft.levelId === "" &&
      draft.baseScore.trim() === "" &&
      draft.reason.trim() === ""
    )
      continue;
    const rubric = indicator.rubric;
    const level = rubric.levels.find((item) => item.levelId === draft.levelId);
    const baseScore = Number(draft.baseScore);
    const estimateText = draft.judgedValue.trim();
    const hasEstimate = estimateText.length > 0;
    const estimate = hasEstimate ? Number(estimateText) : undefined;
    const estimatedValue =
      estimate !== undefined && Number.isFinite(estimate) ? estimate : undefined;
    // 数值估计的单位固定为指标准义单位，界面不提供单位输入。
    const estimatedUnit = estimatedValue === undefined ? "" : (indicator.canonicalUnit ?? "");
    // 数值估计只在准则明确允许且指标为数值型时成立，单位固定为指标准义单位。
    const estimationAllowed = rubric.allowNumericEstimation && indicator.valueKind === "numeric";
    const originalEvidenceIds = original.evidenceReferences
      .map((reference) => evidenceIdOf(reference, input.context))
      .filter((id): id is string => id !== undefined);
    const evidenceLost = originalEvidenceIds.length !== original.evidenceReferences.length;
    const changed =
      draft.levelId !== (original.levelId ?? "") ||
      !Number.isFinite(baseScore) ||
      baseScore !== original.baseScore ||
      (estimationAllowed ? estimatedValue : undefined) !==
        (typeof original.judgedValue === "number" ? original.judgedValue : undefined) ||
      draft.reason !== original.reason ||
      !sameSet(draft.evidenceIds, originalEvidenceIds) ||
      evidenceLost;
    if (!changed) continue;
    if (level === undefined) {
      issues.push({ indicatorId: indicator.indicatorId, message: "请选择该指标的判断档位" });
      continue;
    }
    if (draft.baseScore.trim() === "" || !Number.isFinite(baseScore)) {
      issues.push({ indicatorId: indicator.indicatorId, message: "请填写档位范围内的分数" });
      continue;
    }
    if (baseScore < level.minScore || baseScore > level.maxScore) {
      issues.push({
        indicatorId: indicator.indicatorId,
        message: `分数需落在 ${level.minScore} 与 ${level.maxScore} 之间`,
      });
      continue;
    }
    if (draft.reason.trim().length === 0) {
      issues.push({ indicatorId: indicator.indicatorId, message: "请填写改判依据" });
      continue;
    }
    if (draft.evidenceIds.length === 0) {
      issues.push({
        indicatorId: indicator.indicatorId,
        message: "缺证据时不能凭经验给分，请补充资料或退回补资料",
      });
      continue;
    }
    const selected = draft.evidenceIds.map((id) =>
      input.context.evidence.find((item) => item.evidenceId === id),
    );
    if (selected.some((item) => item === undefined)) {
      issues.push({ indicatorId: indicator.indicatorId, message: "证据引用已失效，请重新选择" });
      continue;
    }
    if (draft.coveredRequirements.length === 0) {
      issues.push({
        indicatorId: indicator.indicatorId,
        message: "请逐项确认该指标覆盖的证据要求",
      });
      continue;
    }
    if (hasEstimate && !estimationAllowed) {
      issues.push({
        indicatorId: indicator.indicatorId,
        message: "该指标的准则不允许数值估计",
      });
      continue;
    }
    if (hasEstimate && estimatedValue === undefined) {
      issues.push({ indicatorId: indicator.indicatorId, message: "数值估计必须是数字" });
      continue;
    }
    if (estimatedValue !== undefined && estimatedUnit === "") {
      issues.push({
        indicatorId: indicator.indicatorId,
        message: "该指标缺少单位，无法提交数值估计",
      });
      continue;
    }
    if (
      draft.coveredRequirements.some(
        (index) => index < 0 || index >= rubric.evidenceRequirements.length,
      )
    ) {
      issues.push({ indicatorId: indicator.indicatorId, message: "证据要求覆盖超出可用范围" });
      continue;
    }
    const judgedValue =
      estimatedValue ??
      (typeof original.judgedValue === "boolean" || typeof original.judgedValue === "string"
        ? original.judgedValue
        : undefined);
    const item: ScoringRevisionItem = {
      indicatorId: indicator.indicatorId,
      levelId: level.levelId,
      baseScore,
      ...(judgedValue === undefined ? {} : { judgedValue }),
      reason: draft.reason.trim(),
      evidenceReferences: selected.map((item) => item!.evidenceReference),
      evidenceRequirementsCovered: [...draft.coveredRequirements],
    };
    if (estimatedValue !== undefined) items.push({ ...item, unit: estimatedUnit });
    else items.push(item);
  }
  return { ok: issues.length === 0 && items.length > 0, items, issues };
};
