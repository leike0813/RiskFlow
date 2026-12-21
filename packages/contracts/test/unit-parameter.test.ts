import { describe, expect, it } from "vitest";
import { z } from "zod";

import {
  CommandEnvelopeSchema,
  EngineeringProcessRefV1Schema,
  EvaluationUnitRefV1Schema,
} from "../src/common/index.js";
import {
  SpatialProcessPlanV1Schema,
  UnitBindingRevisionV1Schema,
  UnitPreflightCommandV1Schema,
  StartUnitCommandV1Schema,
  ReassignRiskRecordCommandV1Schema,
  UnitMaintenanceCommandV1Schema,
  AssessmentStartCommandV1Schema,
  AssessmentScoringCommandV1Schema,
  EngineeringDataCommandV1Schema,
  EngineeringDataQueryV1Schema,
  EngineeringFreezeCommandV1Schema,
  EvaluationUnitRefV1Schema as PortsEvaluationUnitRefV1Schema,
  IdentificationFinalizationCommandV1Schema,
  IdentificationSupplementCommandV1Schema,
  RecommendationCommandV1Schema,
  UNIT_SCOPED_COMMAND_BRANCHES_V1,
  WarningResponseRecordCommandV1Schema,
  isUnitScopedCommandBranchV1,
  requiredActionsForBranchV1,
  type ModuleBranchV1,
} from "../src/ports/index.js";

const ISSUED_AT = "2026-01-01T00:00:00+00:00";

const versionRef = (entityId: string) => ({ entityId, versionId: `${entityId}-v1` });
const ref = <const T extends string>(kind: T, entityId: string) => ({
  kind,
  reference: versionRef(entityId),
});

/** 业务侧空间区段：单元参数与授权范围共用同一引用形状，但语义各自独立。 */
const businessSpatialScopeRef = ref("spatial-scope", "scope-guangbai-01");
const unit = {
  businessSpatialScopeRef,
  engineeringProcessRef: ref("engineering-process", "process-excavation"),
};
it("同一工序在空间计划中只占一个位置，绑定修订必须保留来源与理由", () => {
  const planned = {
    processRef: unit.engineeringProcessRef,
    missingMaterials: ["盾构始发专项方案"],
  };
  expect(SpatialProcessPlanV1Schema.safeParse([planned]).success).toBe(true);
  expect(SpatialProcessPlanV1Schema.safeParse([planned, planned]).success).toBe(false);
  const binding = {
    kind: "bind-segment",
    bindingRef: ref("unit-binding", "binding"),
    versionNumber: 2,
    projectId: "p",
    actorId: "manager",
    recordedAt: ISSUED_AT,
    auditEntryId: "audit",
    reason: "调整归属",
    status: "inactive",
    sourceVersionRef: ref("source-version", "source"),
    sourceSegmentId: "src-ch-1",
    unit,
  };
  expect(UnitBindingRevisionV1Schema.safeParse(binding).success).toBe(true);
  expect(UnitBindingRevisionV1Schema.safeParse({ ...binding, reason: " " }).success).toBe(false);
  expect(UnitBindingRevisionV1Schema.safeParse({ ...binding, unit: undefined }).success).toBe(
    false,
  );
});

/** 审批提交引用：审批点限定审批对象类型，对象版本随引用冻结。 */
const approvalSubmissionRef = (approvalPoint: string, targetRef: unknown) => ({
  kind: "approval-submission" as const,
  reference: versionRef("approval-submission-01"),
  approvalPoint,
  targetRef,
});
const scoringTarget = ref("content-artifact", "scoring-candidate-01");
const responseTarget = ref("recommendation-candidate", "recommendation-candidate-01");

const agentTaskRef = (taskType: string) => ({
  kind: "agent-task" as const,
  reference: versionRef("agent-task-01"),
  taskType,
  triggerMode: "embedded" as const,
  modelDeploymentRef: versionRef("model-deployment"),
  promptTemplateRef: versionRef("prompt-template"),
  toolPolicyRef: versionRef("tool-policy"),
  budgetPolicyRef: versionRef("budget-policy"),
  incrementSchemaRef: versionRef("increment-schema"),
  validationPolicyRef: versionRef("validation-policy"),
});

const authorizationFor = (
  branch: ModuleBranchV1,
  spatialScopeRefs = [businessSpatialScopeRef],
) => ({
  schemaVersion: "2" as const,
  authorizationContextRef: ref("authorization-context", "authorization-context-01"),
  actorId: "actor-01",
  projectId: "project-01",
  spatialScopeRefs,
  sourceAccessGrantRefs: [],
  authorizationPolicyRef: versionRef("authorization-policy"),
  decidedAt: ISSUED_AT,
  grantedActions: [...requiredActionsForBranchV1(branch)],
  invocation: { kind: "human" as const },
});

const commandFor = (
  branch: ModuleBranchV1,
  kind: string,
  payload: unknown,
  unitValue: unknown = undefined,
) => ({
  kind,
  commandId: "command-01",
  idempotencyKey: "idempotency-01",
  projectId: "project-01",
  actorId: "actor-01",
  issuedAt: ISSUED_AT,
  authorization: authorizationFor(branch),
  payload,
  ...(unitValue === undefined ? {} : { unit: unitValue }),
});

const queryFor = (
  branch: ModuleBranchV1,
  kind: string,
  payload: unknown,
  unitValue: unknown = undefined,
) => ({
  queryId: "query-01",
  projectId: "project-01",
  actorId: "actor-01",
  requestedAt: ISSUED_AT,
  authorization: authorizationFor(branch),
  kind,
  payload,
  ...(unitValue === undefined ? {} : { unit: unitValue }),
});

type UnitScopedCommand = {
  readonly branch: ModuleBranchV1;
  readonly schema: z.ZodType;
  readonly kind: string;
  readonly payload: unknown;
};

/** 按单元落位的写命令：契约层要求信封必须携带单元参数。 */
const UNIT_SCOPED_COMMANDS: readonly UnitScopedCommand[] = [
  {
    branch: "risk-identification.preflight-unit",
    schema: UnitPreflightCommandV1Schema,
    kind: "preflight-unit",
    payload: { projectRevisionRef: ref("project-revision", "project") },
  },
  {
    branch: "risk-identification.start-unit",
    schema: StartUnitCommandV1Schema,
    kind: "start-unit",
    payload: { projectRevisionRef: ref("project-revision", "project") },
  },
  {
    branch: "risk-identification.reassign-record",
    schema: ReassignRiskRecordCommandV1Schema,
    kind: "reassign-record",
    payload: { riskRecordRef: ref("standardized-risk-record", "pending"), reason: "核实现场依据" },
  },
  {
    branch: "engineering-data.bind-segment",
    schema: UnitMaintenanceCommandV1Schema,
    kind: "bind-segment",
    payload: {
      operation: "create",
      sourceVersionRef: ref("source-version", "source"),
      sourceSegmentId: "doc-ch1-s1",
      reason: "限定本工序",
    },
  },
  {
    branch: "engineering-data.bind-monitoring-series",
    schema: UnitMaintenanceCommandV1Schema,
    kind: "bind-monitoring-series",
    payload: {
      operation: "create",
      monitoringSeriesRef: ref("monitoring-series", "monitoring"),
      reason: "现场记录",
    },
  },
  {
    branch: "engineering-data.identification-preparation",
    schema: EngineeringFreezeCommandV1Schema,
    kind: "identification-preparation",
    payload: {
      projectRevisionRef: ref("project-revision", "project-revision-01"),
      spatialScopeRefs: [businessSpatialScopeRef],
      sourceVersionRefs: [ref("source-version", "source-version-01")],
      dataProcessingPolicyRef: versionRef("data-processing-policy"),
    },
  },
  {
    branch: "engineering-data.complete-identification-preparation",
    schema: EngineeringFreezeCommandV1Schema,
    kind: "complete-identification-preparation",
    payload: { agentTaskRef: agentTaskRef("data-cleaning") },
  },
  {
    branch: "engineering-data.assessment-preparation",
    schema: EngineeringFreezeCommandV1Schema,
    kind: "assessment-preparation",
    payload: {
      riskInput: ref("standardized-risk-record", "standardized-risk-record-01"),
      projectRevisionRef: ref("project-revision", "project-revision-01"),
      spatialScopeRef: businessSpatialScopeRef,
      applicabilityMetadataSnapshotRef: ref(
        "applicability-metadata-snapshot",
        "applicability-metadata-snapshot-01",
      ),
      entryMode: "assess",
      triggerReasonCode: "initial-assessment",
    },
  },
  {
    branch: "engineering-data.monitoring-snapshot",
    schema: EngineeringFreezeCommandV1Schema,
    kind: "monitoring-snapshot",
    payload: {
      monitoringSeriesRef: ref("monitoring-series", "monitoring-series-01"),
      cutoff: ISSUED_AT,
      availabilityPolicyRef: versionRef("availability-policy"),
    },
  },
  {
    branch: "risk-identification.accept-groups",
    schema: IdentificationFinalizationCommandV1Schema,
    kind: "accept-groups",
    payload: {
      acceptanceRouteSetRef: ref("acceptance-route-set", "acceptance-route-set-01"),
      acceptedGroupRefs: [ref("identification-group", "identification-group-01")],
      decisionRefs: [ref("route-decision", "route-decision-01")],
    },
  },
  {
    branch: "risk-identification.supplement",
    schema: IdentificationSupplementCommandV1Schema,
    kind: "supplement",
    payload: {
      kind: "answer-question",
      agentTaskRef: agentTaskRef("retrieval-review"),
      expectedTaskVersion: 1,
      partialResultRef: ref("content-artifact", "partial-result-01"),
      answer: "该测点位于端头井北侧",
    },
  },
  {
    branch: "risk-assessment.initial",
    schema: AssessmentStartCommandV1Schema,
    kind: "initial",
    payload: {
      preparationSnapshotRef: ref(
        "assessment-preparation-snapshot",
        "assessment-preparation-snapshot-01",
      ),
      changedInputRefs: [ref("source-version", "source-version-01")],
      reason: "applicable-rule-set",
    },
  },
  {
    branch: "risk-assessment.reassessment",
    schema: AssessmentStartCommandV1Schema,
    kind: "reassessment",
    payload: {
      preparationSnapshotRef: ref(
        "assessment-preparation-snapshot",
        "assessment-preparation-snapshot-01",
      ),
      previousAssessmentRecordRef: ref("risk-assessment-record", "risk-assessment-record-01"),
      changedInputRefs: [ref("monitoring-snapshot", "monitoring-snapshot-01")],
      reason: "monitoring-snapshot",
    },
  },
  {
    branch: "risk-assessment.historical-backfill",
    schema: AssessmentStartCommandV1Schema,
    kind: "historical-backfill",
    payload: {
      preparationSnapshotRef: ref(
        "assessment-preparation-snapshot",
        "assessment-preparation-snapshot-01",
      ),
      assessmentBasisReleaseSetRef: ref(
        "assessment-basis-release-set",
        "assessment-basis-release-set-01",
      ),
      effectiveAt: ISSUED_AT,
      changedInputRefs: [ref("source-version", "source-version-01")],
      reason: "applicability-metadata",
    },
  },
  {
    branch: "risk-assessment.submit-scoring",
    schema: AssessmentScoringCommandV1Schema,
    kind: "submit-scoring",
    payload: { scoringCandidateRef: scoringTarget },
  },
  {
    branch: "risk-assessment.accept-scoring",
    schema: AssessmentScoringCommandV1Schema,
    kind: "accept-scoring",
    payload: {
      approvalSubmissionRef: approvalSubmissionRef("scoring-acceptance", scoringTarget),
      targetRef: scoringTarget,
      decision: { reviewType: "assessment-scoring", kind: "approve-candidate" },
    },
  },
  {
    branch: "risk-assessment.revise-scoring",
    schema: AssessmentScoringCommandV1Schema,
    kind: "revise-scoring",
    payload: {
      approvalSubmissionRef: approvalSubmissionRef("scoring-acceptance", scoringTarget),
      targetRef: scoringTarget,
      items: [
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
      ],
      reason: "按现场记录改判",
    },
  },
  {
    branch: "warning-response.generate-recommendation",
    schema: RecommendationCommandV1Schema,
    kind: "generate-recommendation",
    payload: { warningResponseTaskRef: ref("warning-response-task", "task") },
  },
  {
    branch: "warning-response.submit-recommendation",
    schema: RecommendationCommandV1Schema,
    kind: "submit-recommendation",
    payload: {
      recommendationCandidateRef: responseTarget,
      reason: "按现场条件提出处置建议",
    },
  },
  {
    branch: "warning-response.adopt-recommendation",
    schema: WarningResponseRecordCommandV1Schema,
    kind: "adopt-recommendation",
    payload: {
      approvalSubmissionRef: approvalSubmissionRef("response-adoption", responseTarget),
      targetRef: responseTarget,
      decision: {
        reviewType: "response-candidate",
        kind: "submit-revised-candidate",
        revisedCandidateRef: ref("recommendation-candidate", "recommendation-candidate-02"),
      },
    },
  },
  {
    branch: "warning-response.record-execution",
    schema: WarningResponseRecordCommandV1Schema,
    kind: "record-execution",
    payload: {
      actionSource: {
        kind: "adopted-recommendation",
        responseRecommendationRef: ref("response-recommendation", "response-recommendation-01"),
      },
      executedByActorId: "actor-02",
      recordedByActorId: "actor-01",
      occurredAt: ISSUED_AT,
      evidenceReferences: [
        {
          locator: { sourceSegmentId: "source-segment-01" },
          sourceVersion: versionRef("source-version-01"),
        },
      ],
    },
  },
  {
    branch: "warning-response.record-feedback",
    schema: WarningResponseRecordCommandV1Schema,
    kind: "record-feedback",
    payload: {
      executionRecordRef: ref("execution-record", "execution-record-01"),
      postActionMonitoringSnapshotRef: ref("monitoring-snapshot", "monitoring-snapshot-01"),
      feedbackArtifactRef: ref("content-artifact", "feedback-artifact-01"),
      occurredAt: ISSUED_AT,
    },
  },
  {
    branch: "warning-response.create-calibration-suggestion",
    schema: WarningResponseRecordCommandV1Schema,
    kind: "create-calibration-suggestion",
    payload: {
      deviationRecordRef: ref("deviation-record", "deviation-record-01"),
      agentTaskResultRef: {
        kind: "agent-task-result",
        reference: versionRef("agent-task-result-01"),
        agentTaskRef: agentTaskRef("calibration-suggestion"),
        status: "cancelled",
      },
      calibrationValidationPolicyRef: versionRef("calibration-validation-policy"),
    },
  },
];

/** 单元参数形状错误：问题落在 `unit` 之下。 */
const unitShapeIssue = (issues: readonly z.core.$ZodIssue[]) =>
  issues.some((issue) => issue.path[0] === "unit");

describe("单元参数", () => {
  it("单元引用由业务侧空间引用与工程侧工序版本化引用组成", () => {
    expect(EvaluationUnitRefV1Schema.parse(unit)).toEqual(unit);
    expect(EngineeringProcessRefV1Schema.parse(unit.engineeringProcessRef)).toEqual(
      unit.engineeringProcessRef,
    );
    expect(
      EvaluationUnitRefV1Schema.safeParse({
        businessSpatialScopeRef,
        engineeringProcessRef: ref("spatial-scope", "process-excavation"),
      }).success,
    ).toBe(false);
    expect(
      EvaluationUnitRefV1Schema.safeParse({
        businessSpatialScopeRef,
        engineeringProcessRef: unit.engineeringProcessRef,
        requestedSpatialScopeRefs: [businessSpatialScopeRef],
      }).success,
    ).toBe(false);
  });

  it("单元形状只在契约层声明一次", () => {
    expect(PortsEvaluationUnitRefV1Schema).toBe(EvaluationUnitRefV1Schema);
  });

  it("命令信封接受可选单元参数", () => {
    const base = {
      commandId: "command-01",
      idempotencyKey: "idempotency-01",
      projectId: "project-01",
      actorId: "actor-01",
      issuedAt: ISSUED_AT,
      payload: {},
    };
    expect(CommandEnvelopeSchema.parse(base)).toEqual(base);
    expect(CommandEnvelopeSchema.parse({ ...base, unit })).toEqual({ ...base, unit });
    expect(
      CommandEnvelopeSchema.safeParse({
        ...base,
        unit: { businessSpatialScopeRef, engineeringProcessRef: { kind: "engineering-process" } },
      }).success,
    ).toBe(false);
  });

  it("按单元落位的写命令分支清单在契约层声明一次且全部可解析", () => {
    expect(UNIT_SCOPED_COMMAND_BRANCHES_V1).toEqual(
      UNIT_SCOPED_COMMANDS.map((entry) => entry.branch),
    );
    for (const branch of UNIT_SCOPED_COMMAND_BRANCHES_V1) {
      expect(isUnitScopedCommandBranchV1(branch), branch).toBe(true);
      expect(requiredActionsForBranchV1(branch).length, branch).toBeGreaterThan(0);
    }
    expect(isUnitScopedCommandBranchV1("engineering-data.register-source-delivery")).toBe(false);
    expect(isUnitScopedCommandBranchV1("engineering-data.source-segments")).toBe(false);
  });

  it("领域命令契约的单元参数保持可选，传输层按分支清单强制", () => {
    for (const entry of UNIT_SCOPED_COMMANDS) {
      const withUnit = entry.schema.safeParse(
        commandFor(entry.branch, entry.kind, entry.payload, unit),
      );
      expect(withUnit.success, `${entry.branch} 携带单元参数应通过`).toBe(true);
      if (withUnit.success) {
        expect((withUnit.data as { readonly unit?: unknown }).unit, entry.branch).toEqual(unit);
      }
      const withoutUnit = entry.schema.safeParse(
        commandFor(entry.branch, entry.kind, entry.payload),
      );
      expect(withoutUnit.success, `${entry.branch} 领域契约不应拒绝缺省单元参数`).toBe(true);
    }
  });

  it("授权范围不得替代单元参数", () => {
    const entry = UNIT_SCOPED_COMMANDS[0];
    if (entry === undefined) throw new Error("missing fixture");
    const parsed = entry.schema.parse(commandFor(entry.branch, entry.kind, entry.payload)) as {
      readonly unit?: unknown;
      readonly authorization: { readonly spatialScopeRefs: readonly unknown[] };
    };
    // 授权范围已含同一业务空间引用，命令仍不得据此获得单元参数。
    expect(parsed.unit).toBeUndefined();
    expect(parsed.authorization.spatialScopeRefs).toEqual([businessSpatialScopeRef]);
  });

  it("单元参数与授权范围分别保留、互不替代", () => {
    const entry = UNIT_SCOPED_COMMANDS[0];
    if (entry === undefined) throw new Error("missing fixture");
    const parsed = entry.schema.parse(
      commandFor(entry.branch, entry.kind, entry.payload, unit),
    ) as {
      readonly unit: unknown;
      readonly authorization: { readonly spatialScopeRefs: readonly unknown[] };
    };
    expect(parsed.unit).toEqual(unit);
    expect(parsed.authorization.spatialScopeRefs).toEqual([businessSpatialScopeRef]);
  });

  it("单元参数不扩大授权范围", () => {
    const entry = UNIT_SCOPED_COMMANDS[0];
    if (entry === undefined) throw new Error("missing fixture");
    const authorizedScope = ref("spatial-scope", "scope-guangbai-02");
    const command = commandFor(entry.branch, entry.kind, entry.payload, unit);
    const parsed = entry.schema.parse({
      ...command,
      authorization: authorizationFor(entry.branch, [authorizedScope]),
    }) as { readonly authorization: { readonly spatialScopeRefs: readonly unknown[] } };
    expect(parsed.authorization.spatialScopeRefs).toEqual([authorizedScope]);
  });

  it("非按单元落位的命令接受可选单元参数", () => {
    const payload = {
      sourceConnectionRef: versionRef("source-connection-01"),
      deliveryKey: "delivery-01",
      sourceArtifactRef: ref("content-artifact", "source-artifact-01"),
      metadataArtifactRef: ref("content-artifact", "metadata-artifact-01"),
      occurredAt: ISSUED_AT,
    };
    const branch = "engineering-data.register-source-delivery" as const;
    expect(
      EngineeringDataCommandV1Schema.safeParse(
        commandFor(branch, "register-source-delivery", payload),
      ).success,
    ).toBe(true);
    expect(
      EngineeringDataCommandV1Schema.safeParse(
        commandFor(branch, "register-source-delivery", payload, unit),
      ).success,
    ).toBe(true);
  });

  it("业务读面的单元参数可选，缺省不携带过滤条件", () => {
    const branch = "engineering-data.source-segments" as const;
    const payload = { sourceSegmentSetRef: ref("source-segment-set", "source-segment-set-01") };
    const withoutUnit = EngineeringDataQueryV1Schema.parse(
      queryFor(branch, "source-segments", payload),
    ) as { readonly unit?: unknown };
    expect(withoutUnit.unit).toBeUndefined();
    const withUnit = EngineeringDataQueryV1Schema.parse(
      queryFor(branch, "source-segments", payload, unit),
    ) as { readonly unit?: unknown };
    expect(withUnit.unit).toEqual(unit);
  });

  it("读面单元参数形状错误以契约失败拒绝", () => {
    const result = EngineeringDataQueryV1Schema.safeParse(
      queryFor(
        "engineering-data.source-segments",
        "source-segments",
        {
          sourceSegmentSetRef: ref("source-segment-set", "source-segment-set-01"),
        },
        { businessSpatialScopeRef },
      ),
    );
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(unitShapeIssue(result.error.issues)).toBe(true);
    }
  });
});
