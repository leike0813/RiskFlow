import { describe, expect, it } from "vitest";

import {
  ApprovalDecisionRefV1Schema,
  ApprovalDecisionV1Schema,
  ApprovalSubmissionIdentityRefV1Schema,
  ApprovalSubmissionRefV1Schema,
  ApprovalSubmissionV1Schema,
  AssessmentScoringCommandV1Schema,
  CalibrationGovernanceCommandV1Schema,
  IdentificationFinalizationCommandV1Schema,
  IdentificationSupplementCommandV1Schema,
  KnowledgeGovernanceCommandV1Schema,
  RecommendationCommandV1Schema,
  SystemKnowledgeGovernanceCommandResultV1Schema,
  SystemKnowledgeGovernanceCommandV1Schema,
  WarningResponseRecordCommandV1Schema,
  requiredActionsForBranchV1,
  type ModuleBranchV1,
} from "../src/ports/index.js";
import { RuleFactRevisionCommandV1Schema } from "../src/project-rules/index.js";
import {
  WorkflowManagementCommandResultV1Schema,
  WorkflowManagementCommandV1Schema,
} from "../src/workflows/governance.js";
import {
  APPROVAL_POINT_V1_VALUES,
  APPROVAL_SUBMISSION_STATUS_V1_VALUES,
  ApprovalPointV1Schema,
  ApprovalSubmissionStatusV1Schema,
} from "../src/vocabulary/index.js";

const ISSUED_AT = "2026-01-01T00:00:00+00:00";

const versionRef = (entityId: string) => ({ entityId, versionId: `${entityId}-v1` });
const ref = <const T extends string>(kind: T, entityId: string) => ({
  kind,
  reference: versionRef(entityId),
});

const scopeRef = ref("spatial-scope", "scope-01");

const authorizationFor = (branch: ModuleBranchV1) => ({
  schemaVersion: "2" as const,
  authorizationContextRef: ref("authorization-context", "authorization-context-01"),
  actorId: "actor-01",
  projectId: "project-01",
  spatialScopeRefs: [scopeRef],
  sourceAccessGrantRefs: [],
  authorizationPolicyRef: versionRef("authorization-policy"),
  decidedAt: ISSUED_AT,
  grantedActions: [...requiredActionsForBranchV1(branch)],
  invocation: { kind: "human" as const },
});

const commandFor = (branch: ModuleBranchV1, kind: string, payload: unknown) => ({
  kind,
  commandId: "command-01",
  idempotencyKey: "idempotency-01",
  projectId: "project-01",
  actorId: "actor-01",
  issuedAt: ISSUED_AT,
  authorization: authorizationFor(branch),
  payload,
});

const submissionRef = (approvalPoint: string, targetRef: unknown) => ({
  kind: "approval-submission" as const,
  reference: versionRef("approval-submission-01"),
  approvalPoint,
  targetRef,
});

const identificationTarget = ref("identification-group", "group-01");
const scoringTarget = ref("content-artifact", "scoring-candidate-01");
const responseTarget = ref("recommendation-candidate", "recommendation-candidate-01");
const calibrationTarget = ref("calibration-suggestion", "calibration-suggestion-01");

const scoringItems = [
  {
    indicatorId: "indicator-01",
    levelId: "level-03",
    baseScore: 3,
    reason: "现场记录与规则条款一致",
    evidenceReferences: [
      {
        kind: "project-rule-clause",
        clauseInventoryRef: versionRef("clause-inventory-01"),
        clauseId: "clause-01",
      },
    ],
    evidenceRequirementsCovered: [],
  },
];

const issueAt = (issues: readonly { readonly path: readonly PropertyKey[] }[], path: string) =>
  issues.some((issue) => issue.path.join(".") === path);

describe("审批契约", () => {
  it("审批点与提交状态是闭合清单", () => {
    expect(APPROVAL_POINT_V1_VALUES).toEqual([
      "identification-acceptance",
      "scoring-acceptance",
      "response-adoption",
      "calibration-approval",
    ]);
    expect(APPROVAL_SUBMISSION_STATUS_V1_VALUES).toEqual([
      "submitted",
      "approved",
      "returned",
      "withdrawn",
      "superseded",
    ]);
    expect(ApprovalPointV1Schema.safeParse("rule-facts").success).toBe(false);
    expect(ApprovalSubmissionStatusV1Schema.safeParse("decided").success).toBe(false);
  });

  it("提交引用按审批点限定审批对象类型", () => {
    expect(
      ApprovalSubmissionRefV1Schema.safeParse(
        submissionRef("identification-acceptance", identificationTarget),
      ).success,
    ).toBe(true);
    // 审批点与对象类型错配以契约失败拒绝：提交不复制上游正文，也不接受跨审批点对象。
    expect(
      ApprovalSubmissionRefV1Schema.safeParse(
        submissionRef("identification-acceptance", calibrationTarget),
      ).success,
    ).toBe(false);
    expect(
      ApprovalSubmissionRefV1Schema.safeParse(submissionRef("scoring-acceptance", scoringTarget))
        .success,
    ).toBe(true);
    expect(
      ApprovalSubmissionRefV1Schema.safeParse(submissionRef("response-adoption", responseTarget))
        .success,
    ).toBe(true);
    expect(
      ApprovalSubmissionRefV1Schema.safeParse(
        submissionRef("calibration-approval", calibrationTarget),
      ).success,
    ).toBe(true);
  });

  it("提交与决定只保存跨模块引用", () => {
    const submissionRefValue = submissionRef("scoring-acceptance", scoringTarget);
    const submission = ApprovalSubmissionV1Schema.parse({
      approvalSubmissionRef: submissionRefValue,
      submittedByActorId: "actor-01",
      submittedAt: ISSUED_AT,
      status: "submitted",
    });
    expect(submission.approvalDecisionRef).toBeUndefined();
    const decision = ApprovalDecisionV1Schema.parse({
      approvalSubmissionRef: submissionRefValue,
      approvalDecisionRef: { kind: "approval-decision", reference: versionRef("decision-01") },
      decision: { reviewType: "assessment-scoring", kind: "approve-candidate" },
      reason: "候选与规则一致",
      decidedByActorId: "actor-02",
      decidedAt: ISSUED_AT,
    });
    expect(decision.approvalSubmissionRef).toEqual(submissionRefValue);
    expect(ApprovalSubmissionIdentityRefV1Schema.safeParse(submissionRefValue).success).toBe(false);
    expect(ApprovalDecisionRefV1Schema.parse(decision.approvalDecisionRef)).toEqual(
      decision.approvalDecisionRef,
    );
  });

  it("四个审批点的批准命令只接受批准类决定", () => {
    const cases = [
      {
        branch: "risk-identification.approve-acceptance" as const,
        schema: IdentificationFinalizationCommandV1Schema,
        kind: "approve-acceptance",
        payload: {
          approvalSubmissionRef: submissionRef("identification-acceptance", identificationTarget),
          targetRef: identificationTarget,
          decision: { reviewType: "identification-group", kind: "approve-unchanged" },
        },
        rejected: { reviewType: "identification-group", kind: "reject" },
      },
      {
        branch: "risk-assessment.accept-scoring" as const,
        schema: AssessmentScoringCommandV1Schema,
        kind: "accept-scoring",
        payload: {
          approvalSubmissionRef: submissionRef("scoring-acceptance", scoringTarget),
          targetRef: scoringTarget,
          decision: { reviewType: "assessment-scoring", kind: "approve-candidate" },
        },
        rejected: { reviewType: "assessment-scoring", kind: "return-for-revision" },
      },
      {
        branch: "warning-response.adopt-recommendation" as const,
        schema: WarningResponseRecordCommandV1Schema,
        kind: "adopt-recommendation",
        payload: {
          approvalSubmissionRef: submissionRef("response-adoption", responseTarget),
          targetRef: responseTarget,
          decision: {
            reviewType: "response-candidate",
            kind: "submit-revised-candidate",
            revisedCandidateRef: ref("recommendation-candidate", "recommendation-candidate-02"),
          },
        },
        rejected: { reviewType: "response-candidate", kind: "reject" },
      },
      {
        branch: "warning-response.approve-calibration" as const,
        schema: CalibrationGovernanceCommandV1Schema,
        kind: "approve-calibration",
        payload: {
          approvalSubmissionRef: submissionRef("calibration-approval", calibrationTarget),
          targetRef: calibrationTarget,
          decision: { reviewType: "calibration-suggestion", kind: "approve-draft-creation" },
        },
        rejected: { reviewType: "calibration-suggestion", kind: "return-for-revision" },
      },
    ];
    for (const entry of cases) {
      expect(
        entry.schema.safeParse(commandFor(entry.branch, entry.kind, entry.payload)).success,
        `${entry.branch} 批准类决定应通过`,
      ).toBe(true);
      const rejected = entry.schema.safeParse(
        commandFor(entry.branch, entry.kind, {
          ...entry.payload,
          decision: entry.rejected,
        }),
      );
      expect(rejected.success, `${entry.branch} 退回类决定应被批准命令拒绝`).toBe(false);
    }
  });

  it("退回命令必须写理由，批准命令的理由可选", () => {
    const returnPayload = {
      approvalSubmissionRef: submissionRef("scoring-acceptance", scoringTarget),
      targetRef: scoringTarget,
      decision: { reviewType: "assessment-scoring", kind: "return-for-revision" },
    };
    const missingReason = AssessmentScoringCommandV1Schema.safeParse(
      commandFor("risk-assessment.return-scoring", "return-scoring", returnPayload),
    );
    expect(missingReason.success).toBe(false);
    if (!missingReason.success) {
      expect(issueAt(missingReason.error.issues, "payload.reason")).toBe(true);
    }
    expect(
      AssessmentScoringCommandV1Schema.safeParse(
        commandFor("risk-assessment.return-scoring", "return-scoring", {
          ...returnPayload,
          reason: "补齐监测证据后重提",
        }),
      ).success,
    ).toBe(true);
    expect(
      AssessmentScoringCommandV1Schema.safeParse(
        commandFor("risk-assessment.accept-scoring", "accept-scoring", {
          approvalSubmissionRef: submissionRef("scoring-acceptance", scoringTarget),
          targetRef: scoringTarget,
          decision: { reviewType: "assessment-scoring", kind: "approve-candidate" },
        }),
      ).success,
    ).toBe(true);
  });

  it("决定命令的审批对象与提交冻结的对象不一致以契约失败拒绝", () => {
    const result = AssessmentScoringCommandV1Schema.safeParse(
      commandFor("risk-assessment.accept-scoring", "accept-scoring", {
        approvalSubmissionRef: submissionRef("scoring-acceptance", scoringTarget),
        targetRef: ref("content-artifact", "scoring-candidate-02"),
        decision: { reviewType: "assessment-scoring", kind: "approve-candidate" },
      }),
    );
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(issueAt(result.error.issues, "payload.targetRef")).toBe(true);
    }
  });

  it("提交不属于本命令审批点以契约失败拒绝", () => {
    const result = AssessmentScoringCommandV1Schema.safeParse(
      commandFor("risk-assessment.withdraw-scoring", "withdraw-scoring", {
        approvalSubmissionRef: submissionRef("calibration-approval", calibrationTarget),
      }),
    );
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(issueAt(result.error.issues, "payload.approvalSubmissionRef.approvalPoint")).toBe(
        true,
      );
    }
  });

  it("撤回后可补充理由重提，不能替换冻结对象或省略理由", () => {
    const withdrawn = submissionRef("scoring-acceptance", scoringTarget);
    expect(
      AssessmentScoringCommandV1Schema.safeParse(
        commandFor("risk-assessment.withdraw-scoring", "withdraw-scoring", {
          approvalSubmissionRef: withdrawn,
        }),
      ).success,
    ).toBe(true);
    const resubmit = (targetRef: typeof scoringTarget, reason?: string) =>
      AssessmentScoringCommandV1Schema.safeParse(
        commandFor("risk-assessment.resubmit-scoring", "resubmit-scoring", {
          approvalSubmissionRef: withdrawn,
          targetRef,
          reason,
        }),
      ).success;
    expect(resubmit(scoringTarget, "补齐说明后重提")).toBe(true);
    expect(resubmit(scoringTarget)).toBe(false);
    expect(
      resubmit(
        { ...scoringTarget, reference: { ...scoringTarget.reference, versionId: "2" } },
        "更换对象",
      ),
    ).toBe(false);
  });

  it("改判命令保留逐指标修订内容并必填理由", () => {
    const payload = {
      approvalSubmissionRef: submissionRef("scoring-acceptance", scoringTarget),
      targetRef: scoringTarget,
      items: scoringItems,
      reason: "按现场记录改判",
    };
    expect(
      AssessmentScoringCommandV1Schema.safeParse(
        commandFor("risk-assessment.revise-scoring", "revise-scoring", payload),
      ).success,
    ).toBe(true);
    const missingReason = AssessmentScoringCommandV1Schema.safeParse(
      commandFor("risk-assessment.revise-scoring", "revise-scoring", {
        approvalSubmissionRef: payload.approvalSubmissionRef,
        targetRef: scoringTarget,
        items: scoringItems,
      }),
    );
    expect(missingReason.success).toBe(false);
  });

  it("十四条审批命令分支全部可解析且按提交侧或决定侧动作判权", () => {
    const decisionSide: readonly [ModuleBranchV1, string][] = [
      ["risk-identification.approve-acceptance", "accept-identification-results"],
      ["risk-identification.return-acceptance", "accept-identification-results"],
      ["risk-assessment.return-scoring", "accept-or-revise-scoring"],
      ["warning-response.return-recommendation", "adopt-and-close-response"],
      ["warning-response.approve-calibration", "approve-calibration"],
      ["warning-response.return-calibration", "approve-calibration"],
    ];
    const submissionSide: readonly [ModuleBranchV1, string][] = [
      ["risk-identification.withdraw-acceptance", "start-identification"],
      ["risk-identification.resubmit-acceptance", "start-identification"],
      ["risk-assessment.withdraw-scoring", "perform-scoring"],
      ["risk-assessment.resubmit-scoring", "perform-scoring"],
      ["warning-response.withdraw-recommendation", "propose-response-recommendation"],
      ["warning-response.resubmit-recommendation", "propose-response-recommendation"],
      ["warning-response.withdraw-calibration", "submit-calibration-suggestion"],
      ["warning-response.resubmit-calibration", "submit-calibration-suggestion"],
    ];
    for (const [branch, action] of [...decisionSide, ...submissionSide]) {
      expect([...requiredActionsForBranchV1(branch)], branch).toEqual([action]);
    }
  });

  it("识别验收以审批决定引用收口", () => {
    expect(requiredActionsForBranchV1("risk-identification.accept-groups")).toEqual([
      "start-identification",
    ]);
    const approvalDecisionRef = { kind: "approval-decision", reference: versionRef("decision-01") };
    expect(
      IdentificationFinalizationCommandV1Schema.safeParse(
        commandFor("risk-identification.accept-groups", "accept-groups", {
          acceptanceRouteSetRef: ref("acceptance-route-set", "acceptance-route-set-01"),
          acceptedGroupRefs: [identificationTarget],
          decisionRefs: [approvalDecisionRef],
        }),
      ).success,
    ).toBe(true);
    expect(
      IdentificationFinalizationCommandV1Schema.safeParse(
        commandFor("risk-identification.accept-groups", "accept-groups", {
          acceptanceRouteSetRef: ref("acceptance-route-set", "acceptance-route-set-01"),
          acceptedGroupRefs: [identificationTarget],
          decisionRefs: [{ kind: "review-decision", reference: versionRef("review-decision-01") }],
        }),
      ).success,
    ).toBe(false);
  });

  it("校准两条写命令的前置是审批决定引用", () => {
    const base = {
      schemaVersion: "1",
      calibrationSuggestionRef: calibrationTarget,
      approvalDecisionRef: { kind: "approval-decision", reference: versionRef("decision-01") },
      outcome: "reject",
    };
    expect(
      CalibrationGovernanceCommandV1Schema.safeParse(
        commandFor(
          "warning-response.calibration-review-outcome",
          "record-calibration-review-outcome",
          base,
        ),
      ).success,
    ).toBe(true);
    expect(
      CalibrationGovernanceCommandV1Schema.safeParse(
        commandFor(
          "warning-response.calibration-review-outcome",
          "record-calibration-review-outcome",
          {
            ...base,
            approvalDecisionRef: undefined,
            reviewDecisionRef: {
              kind: "review-decision",
              reference: versionRef("review-decision-01"),
            },
          },
        ),
      ).success,
    ).toBe(false);
  });

  it("知识发布与回滚自带必填理由，不再接受复核决定引用", () => {
    const publish = {
      revisionRef: ref("knowledge-revision", "knowledge-revision-01"),
      effectiveFrom: ISSUED_AT,
      reason: "治理内审核通过",
    };
    expect(
      KnowledgeGovernanceCommandV1Schema.safeParse(
        commandFor(
          "knowledge-modeling.publish-approved-release",
          "publish-approved-release",
          publish,
        ),
      ).success,
    ).toBe(true);
    const missingReason = KnowledgeGovernanceCommandV1Schema.safeParse(
      commandFor("knowledge-modeling.publish-approved-release", "publish-approved-release", {
        revisionRef: publish.revisionRef,
        effectiveFrom: ISSUED_AT,
      }),
    );
    expect(missingReason.success).toBe(false);
    const rollback = {
      historicalReleaseRef: ref("knowledge-release", "knowledge-release-01"),
      reasonCode: "rollback",
      reason: "规则冲突回滚",
    };
    expect(
      KnowledgeGovernanceCommandV1Schema.safeParse(
        commandFor(
          "knowledge-modeling.rollback-by-new-release",
          "rollback-by-new-release",
          rollback,
        ),
      ).success,
    ).toBe(true);
    expect(
      KnowledgeGovernanceCommandV1Schema.safeParse(
        commandFor("knowledge-modeling.rollback-by-new-release", "rollback-by-new-release", {
          ...rollback,
          reviewDecisionRef: {
            kind: "review-decision",
            reference: versionRef("review-decision-01"),
          },
        }),
      ).success,
    ).toBe(false);
  });

  it("规则事实修订不再携带复核任务引用", () => {
    expect(Object.keys(RuleFactRevisionCommandV1Schema.shape)).not.toContain("reviewTaskRef");
    expect(Object.keys(RuleFactRevisionCommandV1Schema.shape)).toContain("reason");
  });
});

describe("提交侧命令、系统级知识治理与工作流停用回滚", () => {
  const agentTaskRef = {
    kind: "agent-task" as const,
    reference: versionRef("agent-task-01"),
    taskType: "retrieval-review",
    triggerMode: "embedded" as const,
    modelDeploymentRef: versionRef("model-deployment"),
    promptTemplateRef: versionRef("prompt-template"),
    toolPolicyRef: versionRef("tool-policy"),
    budgetPolicyRef: versionRef("budget-policy"),
    incrementSchemaRef: versionRef("increment-schema"),
    validationPolicyRef: versionRef("validation-policy"),
  };
  const pendingQuestion = {
    agentTaskRef,
    expectedTaskVersion: 1,
    partialResultRef: ref("content-artifact", "partial-result-01"),
  };
  const clauseEvidence = {
    kind: "project-rule-clause" as const,
    clauseInventoryRef: versionRef("clause-inventory-01"),
    clauseId: "clause-01",
  };

  it("提交评分只携带精确候选与修订引用", () => {
    const submit = (payload: unknown) =>
      AssessmentScoringCommandV1Schema.safeParse(
        commandFor("risk-assessment.submit-scoring", "submit-scoring", payload),
      ).success;
    expect(
      submit({
        scoringCandidateRef: scoringTarget,
        revisedScoringRef: ref("content-artifact", "scoring-candidate-02"),
      }),
    ).toBe(true);
    // 提交不得自报决定、运行身份或空载荷。
    for (const payload of [
      {},
      {
        scoringCandidateRef: scoringTarget,
        decision: { reviewType: "assessment-scoring", kind: "approve-candidate" },
      },
      { scoringCandidateRef: scoringTarget, workflowRunRef: ref("workflow-run", "run-01") },
    ]) {
      expect(submit(payload)).toBe(false);
    }
  });

  it("提出处置建议必须带非空理由且不接受采纳结论", () => {
    const submit = (payload: unknown) =>
      RecommendationCommandV1Schema.safeParse(
        commandFor("warning-response.submit-recommendation", "submit-recommendation", payload),
      ).success;
    const payload = {
      recommendationCandidateRef: responseTarget,
      reason: "按现场条件提出处置建议",
    };
    expect(submit(payload)).toBe(true);
    expect(submit({ recommendationCandidateRef: responseTarget })).toBe(false);
    expect(submit({ ...payload, adopted: true })).toBe(false);
  });

  it("补充现场事实与修正四类各只接受所属种类的必填字段", () => {
    const supplement = (payload: unknown) =>
      IdentificationSupplementCommandV1Schema.safeParse(
        commandFor("risk-identification.supplement", "supplement", payload),
      ).success;
    const correction = {
      groupRef: ref("identification-group", "group-01"),
      sourceCandidateSetRef: ref("identification-candidate-set", "set-01"),
      sourceValidatedCandidateSetRef: ref("validated-candidate-set", "validated-01"),
      candidateRef: ref("content-artifact", "candidate-01"),
    };
    expect(
      supplement({ kind: "answer-question", ...pendingQuestion, answer: "位于端头井北侧" }),
    ).toBe(true);
    expect(supplement({ kind: "not-clear", ...pendingQuestion })).toBe(true);
    expect(
      supplement({
        kind: "attach-record",
        ...pendingQuestion,
        recordArtifactRef: ref("content-artifact", "record-01"),
        evidenceReferences: [clauseEvidence],
      }),
    ).toBe(true);
    expect(
      supplement({ kind: "result-correction", ...correction, changes: { riskEvent: "修正" } }),
    ).toBe(true);
    // 每类只提交所属种类的必填字段；修正不得改写模型置信度或提交空修订。
    expect(supplement({ kind: "answer-question", ...pendingQuestion })).toBe(false);
    expect(supplement({ kind: "not-clear", ...pendingQuestion, answer: "不知道" })).toBe(false);
    expect(supplement({ kind: "result-correction", ...correction, changes: {} })).toBe(false);
    expect(
      supplement({ kind: "result-correction", ...correction, changes: { modelConfidence: 0.5 } }),
    ).toBe(false);
  });

  it("系统级知识治理命令作用域固定为系统范围并按 kind 核对结果", () => {
    const envelope = {
      schemaVersion: "1",
      commandId: "system-01",
      idempotencyKey: "system-01",
      issuedAt: ISSUED_AT,
    };
    const submitRevision = {
      ...envelope,
      scope: "system",
      action: {
        kind: "submit-revision",
        definitionType: "risk-mechanism",
        candidateArtifactRef: ref("content-artifact", "candidate-01"),
        evidenceReferences: [clauseEvidence],
      },
    };
    expect(SystemKnowledgeGovernanceCommandV1Schema.safeParse(submitRevision).success).toBe(true);
    // 工程范围事实不得借用系统范围命令。
    expect(
      SystemKnowledgeGovernanceCommandV1Schema.safeParse({
        ...submitRevision,
        scope: "project",
      }).success,
    ).toBe(false);
    const revisionResult = {
      kind: "succeeded",
      result: { kind: "revision", knowledgeRevisionRef: ref("knowledge-revision", "revision-01") },
    };
    expect(
      SystemKnowledgeGovernanceCommandResultV1Schema.safeParse({
        command: submitRevision,
        result: revisionResult,
      }).success,
    ).toBe(true);
    expect(
      SystemKnowledgeGovernanceCommandResultV1Schema.safeParse({
        command: submitRevision,
        result: {
          kind: "succeeded",
          result: { kind: "release", knowledgeReleaseRef: ref("knowledge-release", "release-01") },
        },
      }).success,
    ).toBe(false);
  });

  it("工作流包停用与回滚是独立 kind 并返回真实登记引用", () => {
    const base = {
      workflowId: "risk-flow",
      expectedReleaseRef: versionRef("risk-flow"),
      idempotencyKey: "workflow-01",
    };
    expect(
      WorkflowManagementCommandV1Schema.safeParse({
        kind: "deactivate",
        ...base,
        reasonCode: "package-retired",
      }).success,
    ).toBe(true);
    expect(
      WorkflowManagementCommandV1Schema.safeParse({
        kind: "rollback",
        ...base,
        historicalReleaseRef: versionRef("risk-flow"),
        reasonCode: "rollback",
      }).success,
    ).toBe(true);
    expect(
      WorkflowManagementCommandV1Schema.safeParse({ kind: "deactivate", ...base }).success,
    ).toBe(false);
    expect(
      WorkflowManagementCommandV1Schema.safeParse({
        kind: "rollback",
        ...base,
        reasonCode: "rollback",
      }).success,
    ).toBe(false);

    const release = {
      releaseRef: versionRef("risk-flow"),
      workflowId: "risk-flow",
      codeVersion: "1",
      configuration: { prompts: {}, parameters: {} },
      action: "deactivate",
      reasonCode: "package-retired",
    };
    expect(
      WorkflowManagementCommandResultV1Schema.safeParse({ kind: "deactivated", release }).success,
    ).toBe(true);
    expect(
      WorkflowManagementCommandResultV1Schema.safeParse({
        kind: "rolled-back",
        release: { ...release, action: "rollback", basedOnReleaseRef: versionRef("risk-flow") },
      }).success,
    ).toBe(true);
    // 停用与回滚不得以发布结果冒充。
    expect(
      WorkflowManagementCommandResultV1Schema.safeParse({ kind: "published", release }).success,
    ).toBe(false);
  });
});
