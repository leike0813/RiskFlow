import { describe, expect, it } from "vitest";

import {
  ProjectRuleInputV1Schema,
  ProjectRuleSetDocumentV1Schema,
  ProjectRuleDraftDocumentV1Schema,
  RuleClauseInventoryV1Schema,
  RuleCompilationCandidateV1Schema,
  ProjectRuleRequiredManifestV2Schema,
  type ManualRuleCheckV1,
  type ManualRuleCheckV2,
  type RuleRuntimeTargetV1,
  type RuleExpressionV1,
} from "@riskflow/contracts/project-rules";
import {
  validateProjectRuleDocument,
  projectRuleScoringKey,
} from "../src/project-rules/validation.js";
import {
  applyRuleCompilationCandidate,
  prepareProjectRuleDocument,
  resolveProjectRuleDraft,
  projectRulePublicationReadiness,
  projectRuleManualCheckReadiness,
  resolveProjectRuleRuntimeScope,
  prepareProjectRuleRuntimeSnapshot,
  prepareProjectRuleRuntimeSnapshotV2,
  projectRuleRuntimeReadinessV2,
  resolveManualRuleCheckCorrectionsV2,
  applyProjectRuleRuntimeSupplementV1,
} from "../src/project-rules/service.js";
import { makeScoringRule } from "./scoring-rules/fixture.js";
import { evaluateScoringRule } from "../src/scoring-rules/index.js";
import { AuthorizationContextV2Schema } from "@riskflow/contracts/ports";

import {
  evaluateRuleExpression,
  validateRuleExpression,
  type EvaluateRuleExpressionInput,
  type RuleEvaluationMethodRegistration,
  type RuleEvaluationResult,
} from "../src/project-rules/evaluation.js";

const inputs = [
  ProjectRuleInputV1Schema.parse({
    inputId: "X",
    meaning: "measured displacement",
    dataType: "number",
    unit: "mm",
    valueDomain: { min: 0, max: 100 },
    target: "monitoring-point",
    allowedSourceKinds: ["manual"],
  }),
  ProjectRuleInputV1Schema.parse({
    inputId: "status",
    meaning: "reviewed state",
    dataType: "string",
    valueDomain: { values: ["stable", "unstable"] },
    target: "support",
    allowedSourceKinds: ["manual"],
  }),
  ProjectRuleInputV1Schema.parse({
    inputId: "active",
    meaning: "activity flag",
    dataType: "boolean",
    target: "workface",
    allowedSourceKinds: ["manual"],
  }),
];

const evaluate = (
  expression: RuleExpressionV1,
  values: EvaluateRuleExpressionInput["values"],
  methods: readonly RuleEvaluationMethodRegistration[] = [],
): RuleEvaluationResult => evaluateRuleExpression({ expression, inputs, values, methods });

const input = (inputId: string): RuleExpressionV1 => ({ kind: "input", inputId });
const literal = (value: string | number | boolean, unit?: string): RuleExpressionV1 => ({
  kind: "literal",
  value,
  ...(unit === undefined ? {} : { unit }),
});

const firstIssueCode = (result: RuleEvaluationResult): string | undefined =>
  result.ok ? undefined : result.issues[0]?.code;

describe("project rule expression evaluation", () => {
  it("派生复合单位可以与同量纲的明确声明比较，保持单位标识而不隐式换算", () => {
    expect(
      evaluate(
        {
          kind: "eq",
          left: { kind: "divide", left: literal(10, "mm"), right: literal(2, "s") },
          right: literal(5, "mm/s"),
        },
        {},
      ),
    ).toMatchObject({ ok: true, value: true });
    expect(
      evaluate(
        {
          kind: "eq",
          left: { kind: "multiply", left: literal(5, "mm/s"), right: literal(2, "s") },
          right: literal(10, "mm"),
        },
        {},
      ),
    ).toMatchObject({ ok: true, value: true });
    expect(
      firstIssueCode(
        evaluate({ kind: "eq", left: literal(1, "m"), right: literal(1000, "mm") }, {}),
      ),
    ).toBe("unit-mismatch");
  });
  it("evaluates finite arithmetic, comparisons, enum checks and boolean logic", () => {
    const expression: RuleExpressionV1 = {
      kind: "all",
      operands: [
        {
          kind: "gte",
          left: {
            kind: "add",
            left: input("X"),
            right: literal(2, "mm"),
          },
          right: literal(12, "mm"),
        },
        {
          kind: "lte",
          left: {
            kind: "subtract",
            left: input("X"),
            right: literal(2, "mm"),
          },
          right: literal(8, "mm"),
        },
        {
          kind: "lt",
          left: { kind: "abs", operand: literal(-3, "mm") },
          right: literal(4, "mm"),
        },
        {
          kind: "eq",
          left: { kind: "multiply", left: input("X"), right: literal(0.5) },
          right: literal(5, "mm"),
        },
        {
          kind: "gte",
          left: { kind: "divide", left: input("X"), right: literal(2) },
          right: literal(5, "mm"),
        },
        { kind: "in", value: input("status"), values: ["stable"] },
        {
          kind: "interval",
          value: input("X"),
          lower: 10,
          upper: 20,
          includeLower: true,
          includeUpper: false,
          unit: "mm",
        },
        {
          kind: "any",
          operands: [
            input("active"),
            { kind: "eq", left: input("status"), right: literal("stable") },
          ],
        },
        { kind: "not", operand: input("active") },
      ],
    };

    expect(
      evaluate(expression, {
        X: { value: 10, unit: "mm" },
        status: { value: "stable" },
        active: { value: false },
      }),
    ).toEqual({ ok: true, value: true });
  });

  it("renders declared unit products and quotients without conversion", () => {
    expect(
      evaluate(
        { kind: "multiply", left: input("X"), right: literal(2, "mm") },
        { X: { value: 10, unit: "mm" } },
      ),
    ).toEqual({ ok: true, value: 20, unit: "mm*mm" });
    expect(
      evaluate(
        { kind: "divide", left: input("X"), right: literal(2, "s") },
        { X: { value: 10, unit: "mm" } },
      ),
    ).toEqual({ ok: true, value: 5, unit: "mm/s" });
    expect(
      evaluate(
        {
          kind: "divide",
          left: {
            kind: "multiply",
            left: literal(2, "mm"),
            right: literal(3, "s"),
          },
          right: literal(2, "s"),
        },
        {},
      ),
    ).toEqual({ ok: true, value: 3, unit: "mm" });
  });

  it("reports a missing input even when boolean short-circuiting could hide it", () => {
    const missing = evaluate(
      {
        kind: "any",
        operands: [literal(true), input("X")],
      },
      {},
    );

    expect(missing).toEqual({
      ok: false,
      issues: [
        {
          code: "missing-input",
          path: "$.operands[1]",
          message: "input value is unavailable",
          inputId: "X",
        },
      ],
    });
  });

  it("rejects input type, unit and domain violations", () => {
    expect(firstIssueCode(evaluate(input("X"), { X: { value: "10", unit: "mm" } }))).toBe(
      "type-mismatch",
    );
    expect(firstIssueCode(evaluate(input("X"), { X: { value: 10, unit: "m" } }))).toBe(
      "unit-mismatch",
    );
    expect(firstIssueCode(evaluate(input("X"), { X: { value: 101, unit: "mm" } }))).toBe(
      "domain-violation",
    );
    expect(
      firstIssueCode(evaluate({ kind: "add", left: literal(1, "mm"), right: literal(1, "m") }, {})),
    ).toBe("unit-mismatch");
  });

  it("evaluates interval boundaries with their declared inclusion", () => {
    const interval = (value: number): RuleExpressionV1 => ({
      kind: "interval",
      value: literal(value, "mm"),
      lower: 10,
      upper: 20,
      includeLower: true,
      includeUpper: false,
      unit: "mm",
    });

    expect(evaluate(interval(10), {})).toEqual({ ok: true, value: true });
    expect(evaluate(interval(20), {})).toEqual({ ok: true, value: false });
  });

  it("rejects division by zero and non-finite arithmetic", () => {
    expect(
      firstIssueCode(
        evaluate({ kind: "divide", left: literal(1, "mm"), right: literal(0, "mm") }, {}),
      ),
    ).toBe("division-by-zero");
    expect(
      firstIssueCode(evaluate({ kind: "multiply", left: literal(1e308), right: literal(10) }, {})),
    ).toBe("non-finite");
  });

  it("resolves only exact reviewed method versions", () => {
    const methodRef = { entityId: "settlement-method", versionId: "1" };
    const expression: RuleExpressionV1 = {
      kind: "method",
      methodRef,
      arguments: { value: input("X") },
    };
    const method: RuleEvaluationMethodRegistration = {
      methodRef,
      evaluate: (arguments_) => ({
        value: typeof arguments_.value?.value === "number" && arguments_.value.value > 5,
      }),
    };

    expect(evaluate(expression, { X: { value: 10, unit: "mm" } }, [method])).toEqual({
      ok: true,
      value: true,
    });
    expect(firstIssueCode(evaluate(expression, {}))).toBe("unsupported-method");
    expect(
      firstIssueCode(
        evaluate(
          {
            ...expression,
            methodRef: { entityId: "settlement-method", versionId: "2" },
          },
          { X: { value: 10, unit: "mm" } },
          [method],
        ),
      ),
    ).toBe("unsupported-method");
  });

  it("enforces the shared expression schema before evaluation", () => {
    let deep: RuleExpressionV1 = literal(true);
    for (let index = 0; index < 33; index += 1) {
      deep = { kind: "not", operand: deep };
    }
    expect(firstIssueCode(evaluate(deep, {}))).toBe("invalid-expression");

    const tooManyNodes: RuleExpressionV1 = {
      kind: "all",
      operands: Array.from({ length: 1024 }, () => literal(true)),
    };
    expect(firstIssueCode(evaluate(tooManyNodes, {}))).toBe("invalid-expression");
  });
});

describe("规则发布前静态校验", () => {
  it("不依赖观测值即可检查所有表达式分支和复合量纲", () => {
    const expression: RuleExpressionV1 = { kind: "gt", left: input("X"), right: literal(10, "mm") };
    expect(validateRuleExpression({ expression, inputs, expectedType: "boolean" })).toMatchObject({
      ok: true,
      dataType: "boolean",
    });
    for (const [expression, code] of [
      [{ kind: "all", operands: [literal(true), input("X")] }, "type-mismatch"],
      [{ kind: "eq", left: input("X"), right: literal(1, "m") }, "unit-mismatch"],
      [{ kind: "gt", left: input("unknown"), right: literal(10) }, "unknown-input"],
      [{ kind: "divide", left: literal(10), right: literal(0) }, "division-by-zero"],
    ] as const) {
      const result = validateRuleExpression({ expression: expression as RuleExpressionV1, inputs });
      expect(result).toMatchObject({
        ok: false,
        issues: expect.arrayContaining([expect.objectContaining({ code })]),
      });
    }
  });
  it("方法只校验精确签名，不执行领域计算", () => {
    let calls = 0;
    const method = {
      methodRef: { entityId: "reviewed-method", versionId: "1" },
      signature: {
        arguments: { value: { dataType: "number" as const, unit: "mm" } },
        result: { dataType: "boolean" as const },
      },
      evaluate: () => {
        calls++;
        return { value: true };
      },
    };
    const expression: RuleExpressionV1 = {
      kind: "method",
      methodRef: method.methodRef,
      arguments: { value: input("X") },
    };
    expect(
      validateRuleExpression({ expression, inputs, methods: [method], expectedType: "boolean" }),
    ).toMatchObject({ ok: true });
    expect(calls).toBe(0);
    expect(
      validateRuleExpression({
        expression: { ...expression, methodRef: { ...method.methodRef, versionId: "2" } },
        inputs,
        methods: [method],
      }),
    ).toMatchObject({
      ok: false,
      issues: [expect.objectContaining({ code: "unsupported-method" })],
    });
  });
  it("运行时执行方法前复核签名，并拒绝违反结果签名的返回", () => {
    let calls = 0;
    const method: RuleEvaluationMethodRegistration = {
      methodRef: { entityId: "method", versionId: "1" },
      signature: {
        arguments: { reading: { dataType: "number", unit: "m" } },
        result: { dataType: "boolean" },
      },
      evaluate: () => {
        calls++;
        return { value: 1 };
      },
    };
    const expression: RuleExpressionV1 = {
      kind: "method",
      methodRef: method.methodRef,
      arguments: { reading: input("X") },
    };
    expect(evaluate(expression, { X: { value: 10, unit: "mm" } }, [method])).toMatchObject({
      ok: false,
      issues: [expect.objectContaining({ code: "unit-mismatch" })],
    });
    expect(calls).toBe(0);
    const matching: RuleEvaluationMethodRegistration = {
      ...method,
      signature: {
        arguments: { reading: { dataType: "number", unit: "mm" } },
        result: { dataType: "boolean" },
      },
    };
    expect(evaluate(expression, { X: { value: 10, unit: "mm" } }, [matching])).toMatchObject({
      ok: false,
      issues: [expect.objectContaining({ code: "invalid-method-result" })],
    });
    expect(calls).toBe(1);
  });
});

describe("工程规则目录及既有评分成员", () => {
  const releaseRef = {
    kind: "knowledge-release" as const,
    reference: { entityId: "synthetic-scoring-release", versionId: "1" },
  };
  const scoring = makeScoringRule({
    ruleId: "synthetic-score",
    scoringThresholds: [
      { thresholdId: "low", operator: "between", value: 0, upperValue: 10, score: 1 },
      { thresholdId: "high", operator: "gte", value: 10, score: 2 },
    ],
    gradeIntervals: [
      { grade: "low", lowerBound: 0, upperBound: 10 },
      { grade: "high", lowerBound: 10 },
    ],
  });
  const source = {
    kind: "user-supplement" as const,
    sourceId: "synthetic-supplement",
    proposedBy: "owner",
    content: "合成辅助测试规则，待甲方复核",
    confirmed: true,
    recordedAt: "2030-01-01T00:00:00Z",
  };
  const base = ProjectRuleSetDocumentV1Schema.parse({
    schemaVersion: "1",
    reference: { entityId: "rules", versionId: "1" },
    projectId: "project",
    projectRevisionRef: {
      kind: "project-revision",
      reference: { entityId: "project", versionId: "1" },
    },
    applicabilitySnapshotRef: {
      kind: "applicability-metadata-snapshot",
      reference: { entityId: "applicability", versionId: "1" },
    },
    sources: [source],
    clauseInventoryRef: { entityId: "clause-inventory", versionId: "1" },
    members: [
      {
        ruleId: "catalog-score",
        versionId: "1",
        name: "位移评分",
        scopeIds: ["A"],
        applicability: scoring.applicabilityConditions,
        inputs: [inputs[0]],
        sourceIds: [source.sourceId],
        exceptionRuleRefs: [],
        purpose: "objective-scoring",
        scoringRuleReleaseRef: releaseRef,
        scoringRuleMemberRef: scoring.ruleVersion,
      },
    ],
    coverage: [
      {
        coverageId: "coverage",
        clauseId: "clause-A",
        sourceId: source.sourceId,
        clause: "合成条款A",
        scopeIds: ["A"],
        status: "rule",
        ruleRefs: [{ entityId: "catalog-score", versionId: "1" }],
      },
    ],
    issues: [],
    availableScopes: [
      {
        scopeId: "A",
        processNodeIds: ["process-A"],
        spatialScopeRefs: [
          { kind: "spatial-scope", reference: { entityId: "scope", versionId: "1" } },
        ],
        purposes: ["objective-scoring"],
      },
    ],
    configurationRefs: [],
  });
  it("正式运行保留全部适用成员，多个覆盖定义须选择精确发布", async () => {
    const documentRef = {
      kind: "content-artifact" as const,
      reference: { entityId: "synthetic-formal-rules", versionId: "a".repeat(64) },
    };
    const many = {
      ...base,
      members: Array.from({ length: 60 }, (_, index) => ({
        ...base.members[0]!,
        ruleId: `required-${index}`,
      })),
    };
    const publication = { releaseRef, documentRef, document: many };
    const request = {
      projectId: base.projectId,
      scopeId: "A",
      publications: [publication],
      applicability: {
        constructionMethod: scoring.applicabilityConditions.constructionMethod[0]!,
        stratumCondition: scoring.applicabilityConditions.stratumCondition[0]!,
        engineeringStage: scoring.applicabilityConditions.engineeringStage[0]!,
      },
      target: "point-A",
      observedAt: source.recordedAt,
      checks: [],
    };
    const resolved = resolveProjectRuleRuntimeScope(request);
    expect(resolved.kind).toBe("resolved");
    if (resolved.kind !== "resolved") throw new Error("formal rules did not resolve");
    expect(resolved.requiredManifest.requiredMemberRefs).toHaveLength(60);
    const other = {
      ...publication,
      releaseRef: {
        ...releaseRef,
        reference: { entityId: "another-definition-release", versionId: "2" },
      },
    };
    const ambiguous = { ...request, publications: [publication, other] };
    expect(resolveProjectRuleRuntimeScope(ambiguous)).toMatchObject({
      kind: "blocked",
      reasonCode: "project-rule-selection-required",
    });
    expect(resolveProjectRuleRuntimeScope({ ...ambiguous, releaseRef })).toMatchObject({
      kind: "resolved",
      publication: { releaseRef },
    });
    expect(resolveProjectRuleRuntimeScope({ ...request, scopeId: "B" })).toMatchObject({
      kind: "blocked",
      reasonCode: "project-rules-unavailable",
    });
    const excluded = resolveProjectRuleRuntimeScope({
      ...request,
      applicability: { ...request.applicability, engineeringStage: "another-stage" },
    });
    expect(excluded).toMatchObject({
      kind: "resolved",
      requiredManifest: { requiredMemberRefs: [] },
    });
    const saved: unknown[] = [];
    const preparation = {
      projectId: base.projectId,
      projectRevisionRef: base.projectRevisionRef,
      applicabilitySnapshotRef: base.applicabilitySnapshotRef,
      target: request.target,
      observedAt: request.observedAt,
      scopes: [{ scopeId: "A", applicability: request.applicability }],
      readManualChecks: async () => [],
      readPublications: async () => [publication],
      checkSources: async () => ({ ready: true }),
      persistRequiredManifest: async (manifest: unknown) => {
        saved.push(manifest);
        return {
          ...documentRef,
          reference: { entityId: "required-manifest", versionId: "b".repeat(64) },
        };
      },
    };
    const frozen = await prepareProjectRuleRuntimeSnapshot(preparation);
    expect(frozen).toMatchObject({
      kind: "prepared",
      snapshot: {
        bindings: [
          {
            scopeId: "A",
            releaseRef,
            documentRef,
            requiredManifestRef: { reference: { entityId: "required-manifest" } },
          },
        ],
      },
      readiness: { scopes: [{ scopeId: "A", ready: true }] },
    });
    expect(saved).toMatchObject([
      { requiredMemberRefs: resolved.requiredManifest.requiredMemberRefs },
    ]);
    saved.length = 0;
    expect(
      await prepareProjectRuleRuntimeSnapshot({
        ...preparation,
        checkSources: async () => ({ ready: false, reasonCode: "parse-corrected" }),
      }),
    ).toMatchObject({ kind: "blocked", scopeId: "A", reasonCode: "parse-corrected" });
    expect(saved).toHaveLength(0);
    expect(
      await prepareProjectRuleRuntimeSnapshot({
        ...preparation,
        readPublications: async () => [publication, other],
      }),
    ).toMatchObject({ kind: "blocked", reasonCode: "project-rule-selection-required" });
    expect(saved).toHaveLength(0);
  });
  const scoringRules = new Map([[projectRuleScoringKey(releaseRef, scoring.ruleVersion), scoring]]);
  const authorization = AuthorizationContextV2Schema.parse({
    schemaVersion: "2",
    actorId: "owner",
    projectId: "project",
    authorizationContextRef: {
      kind: "authorization-context",
      reference: { entityId: "synthetic-auth", versionId: "1" },
    },
    grantedActions: ["assemble-applicable-rule-set", "read-project-business-facts"],
    spatialScopeRefs: [],
    sourceAccessGrantRefs: [],
    authorizationPolicyRef: { entityId: "synthetic-policy", versionId: "1" },
    decidedAt: source.recordedAt,
    invocation: { kind: "human" },
  });
  const manifest = {
    projectRevisionRef: base.projectRevisionRef,
    applicabilitySnapshotRef: base.applicabilitySnapshotRef,
    scopes: base.availableScopes,
    sources: base.sources,
    selection: {
      spatialScopeRefs: base.availableScopes[0]!.spatialScopeRefs,
      materialRoles: ["project-fact" as const],
      selectedMaterialIds: [],
      catalogRevision: 1,
    },
  };
  const evidence = [
    {
      kind: "manual" as const,
      deliveryRef: {
        kind: "monitoring-delivery" as const,
        reference: { entityId: "synthetic-input", versionId: "1" },
      },
      recordKey: "supplement-A",
    },
  ];
  const inventory = RuleClauseInventoryV1Schema.parse({
    schemaVersion: "1",
    reference: base.clauseInventoryRef,
    projectId: base.projectId,
    projectRevisionRef: base.projectRevisionRef,
    applicabilitySnapshotRef: base.applicabilitySnapshotRef,
    sources: base.sources,
    clauses: [
      {
        clauseId: "clause-A",
        sourceId: source.sourceId,
        chapter: "A",
        requirement: "合成位移评分要求",
        evidence: [],
        scopeIds: ["A"],
        mandatory: false,
        applicability: { status: "applicable" },
      },
    ],
    changes: [],
  });
  it("目录只固定评分引用，阈值端点继续由C19求值", () => {
    expect(
      validateProjectRuleDocument({ document: base, manifest, inventory, scoringRules }),
    ).toMatchObject({
      valid: true,
    });
    expect(evaluateScoringRule(scoring, 10)).toMatchObject({ kind: "evaluated", score: 2 });
    expect(evaluateScoringRule(scoring, -1)).toMatchObject({
      kind: "rejected",
      reasonCode: "scoring-value-out-of-range",
    });
    expect(base.members[0]).not.toHaveProperty("scoringThresholds");
  });
  it("草稿可使用本批次精确评分候选，正式文档只接受确认后发布引用", async () => {
    const {
      scoringRuleReleaseRef: _release,
      scoringRuleMemberRef: _member,
      ...fields
    } = base.members[0]! as Extract<
      (typeof base.members)[number],
      { purpose: "objective-scoring" }
    >;
    void _release;
    void _member;
    const draft = ProjectRuleDraftDocumentV1Schema.parse({
      ...base,
      members: [{ ...fields, scoringCandidateRef: scoring.ruleVersion }],
    });
    expect(ProjectRuleSetDocumentV1Schema.safeParse(draft).success).toBe(false);
    const prepared = await prepareProjectRuleDocument({
      document: draft,
      manifest,
      inventory,
      requestId: "compile-new-score",
      authorization,
      scoring: {
        readScoringMember: async () => {
          throw new Error("candidate must not require a prior release");
        },
      },
      scoringCandidates: new Map([
        [JSON.stringify([scoring.ruleVersion.entityId, scoring.ruleVersion.versionId]), scoring],
      ]),
    });
    expect(prepared.validation.valid).toBe(true);
    expect(() =>
      resolveProjectRuleDraft({ document: draft, publishedCandidates: new Map() }),
    ).toThrow();
    const formal = resolveProjectRuleDraft({
      document: draft,
      publishedCandidates: new Map([
        [
          JSON.stringify([scoring.ruleVersion.entityId, scoring.ruleVersion.versionId]),
          { releaseRef, memberRef: scoring.ruleVersion },
        ],
      ]),
    });
    expect(ProjectRuleSetDocumentV1Schema.safeParse(formal).success).toBe(true);
    expect(formal.members[0]).not.toHaveProperty("scoringCandidateRef");
    const applied = applyRuleCompilationCandidate({
      projectId: base.projectId,
      manifest,
      documentReference: { ...base.reference, versionId: "2" },
      inventoryReference: inventory.reference,
      baseDocument: draft,
      baseInventory: inventory,
      candidate: RuleCompilationCandidateV1Schema.parse({
        schemaVersion: "1",
        candidateVersion: 1,
        increments: [
          {
            operation: "upsert-scoring-rule",
            candidate: {
              rule: Object.fromEntries(
                Object.entries(scoring).filter(([key]) => key !== "evidenceLocator"),
              ),
              sourceIds: [source.sourceId],
              clauseId: "clause-A",
            },
          },
        ],
      }),
    });
    expect(applied.scoringCandidates[0]?.rule).toEqual({
      ...scoring,
      evidenceLocator: {
        kind: "project-rule-clause",
        clauseInventoryRef: inventory.reference,
        clauseId: "clause-A",
      },
    });
  });
  it("候选不能扩大冻结来源，其余增量仍可独立应用", () => {
    const result = applyRuleCompilationCandidate({
      manifest,
      projectId: base.projectId,
      documentReference: { ...base.reference, versionId: "2" },
      inventoryReference: { ...inventory.reference, versionId: "2" },
      baseDocument: base,
      baseInventory: inventory,
      candidate: {
        schemaVersion: "1",
        candidateVersion: 1,
        increments: [
          { operation: "link-source", source: { ...source, confirmed: false } },
          {
            operation: "upsert-rule",
            member: { ...base.members[0]!, versionId: "2", name: "更新后的评分" },
          },
          {
            operation: "record-coverage",
            coverage: {
              ...base.coverage[0]!,
              clause: "更新后的覆盖",
              ruleRefs: [{ entityId: "catalog-score", versionId: "2" }],
            },
          },
        ],
      },
    });
    expect(result.increments).toEqual([
      {
        index: 0,
        operation: "link-source",
        disposition: "rejected",
        reasonCode: "source-not-frozen",
      },
      { index: 1, operation: "upsert-rule", disposition: "accepted" },
      { index: 2, operation: "record-coverage", disposition: "accepted" },
    ]);
    expect(result.document.sources).toEqual(manifest.sources);
    expect(result.document.members).toEqual([
      expect.objectContaining({ ruleId: "catalog-score", versionId: "2", name: "更新后的评分" }),
    ]);
    expect(result.document.coverage).toEqual([
      expect.objectContaining({ coverageId: "coverage", clause: "更新后的覆盖" }),
    ]);
    expect(result.inventory).toEqual(inventory);
  });
  it("提案不关闭问题，人工裁决不能被候选覆盖", () => {
    const open = {
      issueId: "open-issue",
      scopeIds: ["A"],
      reason: "missing-input" as const,
      description: "待补输入",
      status: "open" as const,
    };
    const resolved = {
      issueId: "resolved-issue",
      scopeIds: ["A"],
      reason: "conflict" as const,
      description: "人工裁决",
      status: "resolved" as const,
      resolution: "人工确认采用先序规则",
    };
    const document = ProjectRuleSetDocumentV1Schema.parse({
      ...base,
      issues: [open, resolved],
    });
    const result = applyRuleCompilationCandidate({
      manifest,
      projectId: base.projectId,
      documentReference: { ...base.reference, versionId: "2" },
      inventoryReference: { ...inventory.reference, versionId: "2" },
      baseDocument: document,
      baseInventory: inventory,
      candidate: {
        schemaVersion: "1",
        candidateVersion: 1,
        increments: [
          { operation: "propose-resolution", issueId: "open-issue", proposal: "补充监测输入" },
          { operation: "propose-resolution", issueId: "resolved-issue", proposal: "改判" },
          {
            operation: "raise-issue",
            issue: {
              ...open,
              status: "resolved",
              resolution: "模型自行关闭",
            },
          },
          {
            operation: "raise-issue",
            issue: { ...resolved, description: "模型改写人工裁决" },
          },
          {
            operation: "raise-issue",
            issue: {
              issueId: "new-issue",
              scopeIds: ["A"],
              reason: "pending-review",
              description: "待人工核对",
              status: "open",
            },
          },
          { operation: "propose-resolution", issueId: "new-issue", proposal: "补齐依据" },
        ],
      },
    });
    expect(result.increments).toEqual([
      {
        index: 0,
        operation: "propose-resolution",
        disposition: "accepted",
        proposal: "补充监测输入",
      },
      {
        index: 1,
        operation: "propose-resolution",
        disposition: "rejected",
        reasonCode: "issue-decision-locked",
      },
      {
        index: 2,
        operation: "raise-issue",
        disposition: "rejected",
        reasonCode: "issue-resolution-not-allowed",
      },
      {
        index: 3,
        operation: "raise-issue",
        disposition: "rejected",
        reasonCode: "issue-decision-locked",
      },
      { index: 4, operation: "raise-issue", disposition: "accepted" },
      {
        index: 5,
        operation: "propose-resolution",
        disposition: "accepted",
        proposal: "补齐依据",
      },
    ]);
    expect(result.document.issues).toEqual([
      open,
      resolved,
      expect.objectContaining({ issueId: "new-issue", status: "open" }),
    ]);
    expect(result.document.issues[2]).not.toHaveProperty("resolution");
  });
  it("清单未改动时复用基线引用及原变更记录", () => {
    const baseline = RuleClauseInventoryV1Schema.parse({
      ...inventory,
      changes: [{ clauseId: "clause-A", reason: "既有基线修订理由" }],
    });
    const result = applyRuleCompilationCandidate({
      manifest,
      projectId: base.projectId,
      documentReference: { ...base.reference, versionId: "2" },
      inventoryReference: { ...baseline.reference, versionId: "2" },
      baseDocument: base,
      baseInventory: baseline,
      baseline,
      candidate: {
        schemaVersion: "1",
        candidateVersion: 1,
        increments: [{ operation: "link-source", source }],
      },
    });
    expect(result.inventory.reference).toEqual(baseline.reference);
    expect(result.inventory.changes).toEqual(baseline.changes);
    expect(result.document).toEqual({ ...base, reference: { ...base.reference, versionId: "2" } });
  });
  it("来源修订沿用旧草稿进行修改，清单头随冻结输入形成新版", () => {
    const revised = { ...source, content: "合成修订后的用户依据，待甲方复核" };
    const result = applyRuleCompilationCandidate({
      manifest: {
        ...manifest,
        sources: [revised],
        clauseInventoryBaselineRef: inventory.reference,
      },
      projectId: base.projectId,
      documentReference: { ...base.reference, versionId: "2" },
      inventoryReference: { ...inventory.reference, versionId: "2" },
      baseDocument: base,
      baseInventory: inventory,
      baseline: inventory,
      candidate: {
        schemaVersion: "1",
        candidateVersion: 1,
        increments: [{ operation: "link-source", source: revised }],
      },
    });
    expect(result.inventory.reference.versionId).toBe("2");
    expect(result.document.sources).toEqual([revised]);
    expect(result.inventory.sources).toEqual([revised]);
    expect(inventory.sources).toEqual([source]);
  });
  it("清单改动生成新版本并保留理由，拒绝同版本改内容", () => {
    const candidate = {
      schemaVersion: "1",
      candidateVersion: 1,
      increments: [
        {
          operation: "upsert-clause",
          clause: { ...inventory.clauses[0]!, requirement: "根据甲方反馈修订" },
          reason: "甲方集中审阅意见",
        },
      ],
    } as const;
    const result = applyRuleCompilationCandidate({
      manifest,
      projectId: base.projectId,
      documentReference: { ...base.reference, versionId: "2" },
      inventoryReference: { ...inventory.reference, versionId: "2" },
      baseDocument: base,
      baseInventory: inventory,
      baseline: inventory,
      candidate,
    });
    expect(result.inventory.reference.versionId).toBe("2");
    expect(result.inventory.changes).toEqual([
      { clauseId: "clause-A", reason: "甲方集中审阅意见" },
    ]);
    expect(result.document.clauseInventoryRef).toEqual(result.inventory.reference);
    expect(inventory.clauses[0]!.requirement).toBe("合成位移评分要求");
    expect(() =>
      applyRuleCompilationCandidate({
        manifest,
        projectId: base.projectId,
        documentReference: { ...base.reference, versionId: "2" },
        inventoryReference: inventory.reference,
        baseDocument: base,
        baseInventory: inventory,
        baseline: inventory,
        candidate,
      }),
    ).toThrow("new version");
    expect(() =>
      applyRuleCompilationCandidate({
        manifest,
        projectId: base.projectId,
        documentReference: base.reference,
        inventoryReference: { ...inventory.reference, versionId: "2" },
        baseDocument: base,
        baseInventory: inventory,
        baseline: inventory,
        candidate,
      }),
    ).toThrow("rule document content changed");
  });
  it("拒绝伪覆盖、缺失评分版本和未确认补充依据", () => {
    const missing = validateProjectRuleDocument({
      document: base,
      manifest,
      inventory,
      scoringRules: new Map(),
    });
    expect(missing.findings.map((f) => f.code)).toContain("scoring-member-unavailable");
    const invalid = validateProjectRuleDocument({
      document: {
        ...base,
        sources: [{ ...source, confirmed: false }],
        coverage: [
          {
            ...base.coverage[0]!,
            status: "rule",
            ruleRefs: [{ entityId: "absent", versionId: "1" }],
          },
        ],
      },
      manifest,
      inventory,
      scoringRules,
    });
    expect(invalid.findings.map((f) => f.code)).toEqual(
      expect.arrayContaining(["supplement-unconfirmed", "coverage-rule-mismatch"]),
    );
  });
  it("读取精确成员时不换用新版，缺席保留校验问题", async () => {
    const requested: unknown[] = [];
    const prepared = await prepareProjectRuleDocument({
      document: base,
      manifest,
      inventory,
      requestId: "validate-rules",
      authorization,
      scoring: {
        readScoringMember: async (request) => {
          requested.push(request);
          return scoring;
        },
      },
    });
    expect(requested).toEqual([
      expect.objectContaining({ releaseRef, memberRef: scoring.ruleVersion }),
    ]);
    expect(prepared.validation.valid).toBe(true);
    await expect(
      prepareProjectRuleDocument({
        document: base,
        manifest,
        inventory,
        requestId: "other-project",
        authorization: { ...authorization, projectId: "other" },
        scoring: {
          readScoringMember: async () => {
            throw new Error("must reject before read");
          },
        },
      }),
    ).rejects.toMatchObject({ code: "AUTHORIZATION_DENIED" });
  });
  it("不能通过候选改写已冻结来源或范围，例外依赖不能构成环", () => {
    const changed = validateProjectRuleDocument({
      document: { ...base, sources: [{ ...source, content: "偷偷修改来源" }] },
      manifest,
      inventory,
      scoringRules,
    });
    expect(changed.findings.map((f) => f.code)).toContain("source-manifest-mismatch");
    const member = base.members[0]!;
    const cyclic = validateProjectRuleDocument({
      document: {
        ...base,
        members: [
          { ...member, exceptionRuleRefs: [{ entityId: "other", versionId: "1" }] },
          {
            ...member,
            ruleId: "other",
            exceptionRuleRefs: [{ entityId: member.ruleId, versionId: member.versionId }],
          },
        ],
      },
      manifest,
      inventory,
      scoringRules,
    });
    expect(cyclic.findings.map((f) => f.code)).toContain("exception-dependency-cycle");
  });
  it("覆盖缺失只阻止所属范围，不能把缺值当成不适用", () => {
    const scopeB = { ...base.availableScopes[0]!, scopeId: "B" };
    const expanded = { ...base, availableScopes: [...base.availableScopes, scopeB] };
    const expandedManifest = { ...manifest, scopes: expanded.availableScopes };
    const expandedInventory = {
      ...inventory,
      clauses: [
        ...inventory.clauses,
        { ...inventory.clauses[0]!, clauseId: "clause-B", scopeIds: ["B"] },
      ],
    };
    const readiness = projectRulePublicationReadiness({
      document: expanded,
      manifest: expandedManifest,
      inventory: expandedInventory,
      scoringRules,
    });
    expect(readiness.scopes).toMatchObject([
      { scopeId: "A", ready: true },
      { scopeId: "B", ready: false },
    ]);
    expect(readiness.scopes[1]!.findings.map((f) => f.code)).toContain("clause-coverage-missing");
    const excludedDocument = ProjectRuleSetDocumentV1Schema.parse({
      ...base,
      coverage: [
        {
          coverageId: "coverage",
          clauseId: "clause-A",
          sourceId: source.sourceId,
          clause: "合成条款A",
          scopeIds: ["A"],
          status: "not-applicable",
          reason: "没有观测值",
          evidence,
        },
      ],
    });
    const excluded = projectRulePublicationReadiness({
      document: excludedDocument,
      manifest,
      inventory,
      scoringRules,
    });
    expect(excluded.scopes[0]!.ready).toBe(false);
    expect(excluded.scopes[0]!.findings.map((f) => f.code)).toContain("applicable-clause-excluded");
    expect(
      projectRulePublicationReadiness({
        document: excludedDocument,
        manifest,
        scoringRules,
        inventory: {
          ...inventory,
          clauses: inventory.clauses.map((clause) => ({
            ...clause,
            applicability: { status: "not-applicable", reason: "经审阅确认不在本范围", evidence },
          })),
        },
      }).scopes[0]!.ready,
    ).toBe(true);
    const pending = projectRulePublicationReadiness({
      document: expanded,
      manifest: expandedManifest,
      scoringRules,
      inventory: {
        ...expandedInventory,
        clauses: expandedInventory.clauses.map((c) =>
          c.clauseId === "clause-B"
            ? { ...c, applicability: { status: "pending-review" as const, reason: "资料缺页" } }
            : c,
        ),
      },
    });
    expect(pending.scopes).toMatchObject([
      { scopeId: "A", ready: true },
      { scopeId: "B", ready: false },
    ]);
    expect(pending.scopes[1]!.findings.map((f) => f.code)).toContain(
      "clause-applicability-pending",
    );
    const duplicate = projectRulePublicationReadiness({
      document: {
        ...base,
        coverage: [base.coverage[0]!, { ...base.coverage[0]!, coverageId: "duplicate" }],
      },
      manifest,
      inventory,
      scoringRules,
    });
    expect(duplicate.scopes[0]!.findings.map((f) => f.code)).toContain("clause-coverage-conflict");
  });

  it("要求可执行的约束拒绝重复触发条件的断言和无绑定输入", () => {
    const sourceRule = base.members[0]!;
    const scope = { ...base.availableScopes[0]!, purposes: ["identification-constraint" as const] };
    const displacement = inputs[0]!;
    const condition: RuleExpressionV1 = {
      kind: "gte",
      left: { kind: "abs", operand: input(displacement.inputId) },
      right: { kind: "literal", value: 8, unit: "mm" },
    };
    const member = {
      ruleId: sourceRule.ruleId,
      versionId: sourceRule.versionId,
      name: "达到累计位移控制值后的人工复核",
      scopeIds: [scope.scopeId],
      applicability: sourceRule.applicability,
      sourceIds: sourceRule.sourceIds,
      exceptionRuleRefs: [],
      purpose: "identification-constraint" as const,
      requirement: "累计位移达到控制值后应完成现场复核。",
      requiredEvidence: [],
      condition,
      assertionSemantics: "engineering-condition" as const,
    };
    const validationFor = (
      assertion: RuleExpressionV1,
      declarations: (typeof base.members)[number]["inputs"],
    ) =>
      validateProjectRuleDocument({
        document: {
          ...base,
          availableScopes: [scope],
          members: [{ ...member, assertion, inputs: declarations }],
        },
        manifest: { ...manifest, scopes: [scope] },
        inventory,
        scoringRules,
        requireExecutableConstraints: true,
      });
    expect(validationFor(condition, [displacement]).findings.map((item) => item.code)).toEqual(
      expect.arrayContaining(["assertion-guaranteed-by-condition", "input-binding-missing"]),
    );

    const runtimeBinding = {
      target: { kind: "context-subject" as const },
      time: { kind: "observed-at" as const },
      valueSource: { kind: "evidence" as const },
    };
    const confirmed = {
      inputId: "review-confirmed",
      meaning: "本工点已完成复核签认",
      target: "作业点",
      dataType: "boolean" as const,
      allowedSourceKinds: ["file" as const],
      runtimeBinding,
    };
    expect(
      validationFor(input(confirmed.inputId), [{ ...displacement, runtimeBinding }, confirmed]),
    ).toMatchObject({ valid: true });
  });
  it("多空间适用性和不同核查对象分别冻结，缺项不冒充其它context就绪", async () => {
    const original = base.members[0]!;
    const documentRef = {
      kind: "content-artifact" as const,
      reference: { entityId: "runtime-document", versionId: "1" },
    };
    const modelRef = {
      kind: "process-model-release" as const,
      reference: { entityId: "process-model", versionId: "1" },
    };
    const nodeId = base.availableScopes[0]!.processNodeIds[0]!;
    const subject = { kind: "process-node" as const, processModelReleaseRef: modelRef, nodeId };
    const spaceA = base.availableScopes[0]!.spatialScopeRefs[0]!;
    const spaceB = { ...spaceA, reference: { ...spaceA.reference, entityId: "space-B" } };
    const targetA = subject;
    const targetB: RuleRuntimeTargetV1 = {
      kind: "structural-component",
      processModelReleaseRef: modelRef,
      nodeId,
      component: "锚杆",
    };
    const manual = (ruleId: string, target: string) => ({
      ruleId,
      versionId: original.versionId,
      name: ruleId,
      scopeIds: original.scopeIds,
      inputs: [],
      sourceIds: original.sourceIds,
      exceptionRuleRefs: [],
      applicability: {
        ...original.applicability,
        stratumCondition: ["soil-A", scoring.applicabilityConditions.stratumCondition[0]!],
      },
      purpose: "manual-check" as const,
      target,
      requirement: "现场核验",
      requiredEvidence: ["现场记录"],
    });
    const document = ProjectRuleSetDocumentV1Schema.parse({
      ...base,
      availableScopes: [{ ...base.availableScopes[0]!, spatialScopeRefs: [spaceA, spaceB] }],
      members: [
        manual("workface", "工作面"),
        manual("support", "支护"),
        {
          purpose: "identification-constraint",
          requirement: "工作面核验",
          requiredEvidence: [],
          versionId: original.versionId,
          name: original.name,
          scopeIds: original.scopeIds,
          inputs: original.inputs,
          sourceIds: original.sourceIds,
          exceptionRuleRefs: [],
          ruleId: "only-A",
          applicability: { ...original.applicability, stratumCondition: ["soil-A"] },
        },
      ],
    });
    const applicability = {
      constructionMethod: scoring.applicabilityConditions.constructionMethod[0]!,
      stratumCondition: scoring.applicabilityConditions.stratumCondition[0]!,
      engineeringStage: scoring.applicabilityConditions.engineeringStage[0]!,
    };
    const check = (ruleId: string, targetRef: RuleRuntimeTargetV1): ManualRuleCheckV2 => ({
      schemaVersion: "2",
      reference: { entityId: `check-${ruleId}`, versionId: "1" },
      projectId: base.projectId,
      ruleSetReleaseRef: releaseRef,
      ruleRef: { entityId: ruleId, versionId: original.versionId },
      targetRef,
      spatialScopeRef: spaceA,
      observedAt: source.recordedAt,
      result: "satisfied",
      evidence,
      audit: { actorId: "owner", action: "record-manual-check", recordedAt: source.recordedAt },
    });
    let checks = [check("workface", targetA), check("support", targetB)];
    const saved: unknown[] = [];
    const request = {
      projectId: base.projectId,
      projectRevisionRef: base.projectRevisionRef,
      observedAt: source.recordedAt,
      scopes: [
        {
          scopeId: "A",
          contexts: [
            {
              subject,
              spatialScopeRef: spaceA,
              applicabilitySnapshotRef: base.applicabilitySnapshotRef,
              applicability: { ...applicability, stratumCondition: "soil-A" },
            },
            {
              subject,
              spatialScopeRef: spaceB,
              applicabilitySnapshotRef: {
                ...base.applicabilitySnapshotRef,
                reference: { entityId: "app-B", versionId: "1" },
              },
              applicability,
            },
          ],
        },
      ],
      readPublications: async () => [{ document, documentRef, releaseRef }],
      readManualChecks: async () => checks,
      resolveTargets: async ({ rule }: { rule: { ruleId: string } }) => [
        rule.ruleId === "workface" ? targetA : targetB,
      ],
      checkSources: async () => ({ ready: true }),
      persistRequiredManifest: async (manifest: unknown) => {
        saved.push(manifest);
        return documentRef;
      },
    };
    const result = await prepareProjectRuleRuntimeSnapshotV2(request);
    expect(result).toMatchObject({
      kind: "prepared",
      snapshot: { schemaVersion: "2" },
      readiness: {
        contexts: [
          { context: { spatialScopeRef: spaceA }, ready: true },
          { context: { spatialScopeRef: spaceB }, ready: false },
        ],
      },
    });
    expect(saved).toMatchObject([
      {
        requiredMemberRefs: [
          expect.objectContaining({ entityId: "only-A" }),
          expect.objectContaining({ entityId: "support" }),
          expect.objectContaining({ entityId: "workface" }),
        ],
      },
      {
        requiredMemberRefs: [
          expect.objectContaining({ entityId: "support" }),
          expect.objectContaining({ entityId: "workface" }),
        ],
      },
    ]);
    if (result.kind !== "prepared") throw new Error("V2 runtime not prepared");
    const members = saved.flatMap((value) => {
      const manifest = ProjectRuleRequiredManifestV2Schema.parse(value);
      return manifest.requiredMemberRefs.map((ref) => ({
        scopeId: manifest.scopeId,
        releaseRef: manifest.releaseRef,
        context: manifest.context,
        rule: document.members.find(
          (rule) => rule.ruleId === ref.entityId && rule.versionId === ref.versionId,
        )!,
      }));
    });
    expect(
      projectRuleRuntimeReadinessV2({ snapshot: result.snapshot, members, checks }),
    ).toMatchObject({
      contexts: [{ ready: true }, { ready: false }],
    });
    const laterChecks = checks.map((check) => ({
      ...check,
      reference: { ...check.reference, entityId: `later-${check.reference.entityId}` },
      spatialScopeRef: spaceB,
    }));
    const frozenBefore = structuredClone(result.snapshot);
    const snapshotRef = {
      kind: "identification-input-snapshot" as const,
      reference: { entityId: "frozen-input", versionId: "1" },
    };
    const supplement = {
      schemaVersion: "1" as const,
      projectId: base.projectId,
      inputSnapshotRef: snapshotRef,
      members: laterChecks.map((check) => ({
        scopeId: "A",
        releaseRef,
        ruleRef: check.ruleRef,
        context: {
          subject,
          spatialScopeRef: spaceB,
          applicabilitySnapshotRef: request.scopes[0]!.contexts[1]!.applicabilitySnapshotRef,
        },
        targetRef: check.targetRef,
        checkRefs: [check.reference],
      })),
      createdBy: "owner",
      createdAt: source.recordedAt,
    };
    const supplemented = await applyProjectRuleRuntimeSupplementV1({
      snapshot: result.snapshot,
      members,
      inputSnapshotRef: snapshotRef,
      supplement,
      validateTarget: async () => true,
    });
    expect(result.snapshot).toEqual(frozenBefore);
    expect(
      projectRuleRuntimeReadinessV2({
        snapshot: supplemented,
        members,
        checks: [...checks, ...laterChecks],
      }),
    ).toMatchObject({
      contexts: [{ ready: true }, { ready: true }],
    });
    for (const invalid of [
      { ...supplement, projectId: "another-project" },
      {
        ...supplement,
        inputSnapshotRef: {
          ...snapshotRef,
          reference: { ...snapshotRef.reference, versionId: "2" },
        },
      },
      {
        ...supplement,
        members: supplement.members.map((member) => ({ ...member, targetRef: targetA })),
      },
      {
        ...supplement,
        members: supplement.members.map((member) => ({
          ...member,
          ruleRef: { entityId: "not-required", versionId: "1" },
        })),
      },
    ]) {
      await expect(
        applyProjectRuleRuntimeSupplementV1({
          snapshot: result.snapshot,
          members,
          inputSnapshotRef: snapshotRef,
          supplement: invalid,
          validateTarget: async () => true,
        }),
      ).rejects.toThrow(TypeError);
    }
    await expect(
      applyProjectRuleRuntimeSupplementV1({
        snapshot: result.snapshot,
        members,
        inputSnapshotRef: snapshotRef,
        supplement,
        validateTarget: async () => false,
      }),
    ).rejects.toThrow(TypeError);
    const oldCheck = { ...checks[0]!, result: "unknown" as const };
    const corrected = {
      ...checks[0]!,
      reference: { entityId: "correction", versionId: "1" },
      supersedesCheckRefs: [oldCheck.reference],
      correctionReason: "重新核验后修正",
    };
    expect(resolveManualRuleCheckCorrectionsV2([oldCheck, corrected])).toMatchObject({
      valid: true,
      checks: [corrected],
    });
    for (const records of [
      [corrected],
      [oldCheck, { ...corrected, spatialScopeRef: spaceB }],
      [
        { ...oldCheck, supersedesCheckRefs: [corrected.reference], correctionReason: "形成循环" },
        corrected,
      ],
    ])
      expect(resolveManualRuleCheckCorrectionsV2(records).valid).toBe(false);
    const correctionBinding = {
      ...result.snapshot,
      bindings: result.snapshot.bindings.map((binding) => ({
        ...binding,
        contexts: binding.contexts.map((context) => ({
          ...context,
          manualChecks: context.manualChecks.map((manual) =>
            manual.ruleRef.entityId === oldCheck.ruleRef.entityId
              ? { ...manual, checkRefs: [oldCheck.reference, corrected.reference] }
              : manual,
          ),
        })),
      })),
    };
    expect(
      projectRuleRuntimeReadinessV2({
        snapshot: correctionBinding,
        members,
        checks: [oldCheck, corrected, checks[1]!],
      }),
    ).toMatchObject({ contexts: [{ ready: true }, { ready: false }] });
    const conflict = {
      ...corrected,
      reference: { entityId: "parallel-correction", versionId: "1" },
      result: "unsatisfied" as const,
    };
    correctionBinding.bindings[0]!.contexts[0]!.manualChecks.find(
      (manual) => manual.ruleRef.entityId === oldCheck.ruleRef.entityId,
    )!.checkRefs.push(conflict.reference);
    expect(
      projectRuleRuntimeReadinessV2({
        snapshot: correctionBinding,
        members,
        checks: [oldCheck, corrected, conflict, checks[1]!],
      }),
    ).toMatchObject({
      contexts: [
        { ready: false, findings: [expect.objectContaining({ code: "manual-check-conflict" })] },
        { ready: false },
      ],
    });
    expect(
      projectRuleRuntimeReadinessV2({
        snapshot: result.snapshot,
        members,
        checks: [...checks, ...laterChecks],
      }),
    ).toMatchObject({
      contexts: [{ ready: true }, { ready: false }],
    });
    for (const changed of [
      { ...checks[1]!, targetRef: targetA },
      { ...checks[1]!, spatialScopeRef: spaceB },
      { ...checks[1]!, observedAt: "2030-01-02T00:00:00Z" },
      { ...checks[1]!, result: "unknown" as const },
      { ...checks[1]!, result: "unsatisfied" as const },
    ]) {
      expect(
        projectRuleRuntimeReadinessV2({
          snapshot: result.snapshot,
          members,
          checks: [checks[0]!, changed],
        }),
      ).toMatchObject({ contexts: [{ ready: false }, { ready: false }] });
    }
    for (const changed of [
      { ...checks[1]!, targetRef: targetA },
      { ...checks[1]!, spatialScopeRef: spaceB },
      { ...checks[1]!, observedAt: "2030-01-02T00:00:00Z" },
      { ...checks[1]!, result: "unknown" as const },
      { ...checks[1]!, result: "unsatisfied" as const },
    ]) {
      checks = [check("workface", targetA), changed];
      expect(await prepareProjectRuleRuntimeSnapshotV2(request)).toMatchObject({
        kind: "prepared",
        readiness: { contexts: [{ ready: false }, expect.anything()] },
      });
    }
    saved.length = 0;
    checks = [check("workface", targetA), check("support", targetB)];
    expect(
      await prepareProjectRuleRuntimeSnapshotV2({
        ...request,
        resolveTargets: async ({ rule, context }) =>
          context.spatialScopeRef.reference.entityId === spaceA.reference.entityId
            ? [rule.ruleId === "workface" ? targetA : targetB]
            : [targetA, targetB],
      }),
    ).toMatchObject({
      kind: "prepared",
      readiness: {
        contexts: [
          { ready: true },
          {
            ready: false,
            findings: expect.arrayContaining([
              expect.objectContaining({ code: "target-binding-required" }),
            ]),
          },
        ],
      },
    });
    expect(saved).toHaveLength(2);
    const newSpace = { ...spaceA, reference: { ...spaceA.reference, versionId: "2" } };
    const newContext = { ...request.scopes[0]!.contexts[0]!, spatialScopeRef: newSpace };
    expect(
      await prepareProjectRuleRuntimeSnapshotV2({
        ...request,
        scopes: [{ scopeId: "A", contexts: [newContext] }],
      }),
    ).toMatchObject({ kind: "prepared", readiness: { contexts: [{ ready: false }] } });
    const risk = {
      kind: "risk-event" as const,
      riskInput: {
        kind: "external-risk-event" as const,
        reference: { entityId: "risk-A", versionId: "1" },
      },
    };
    saved.length = 0;
    expect(
      await prepareProjectRuleRuntimeSnapshotV2({
        ...request,
        readPublications: async () => [
          {
            document: {
              ...document,
              members: [manual("node-check", nodeId), manual("support-check", "锚杆")],
            },
            documentRef,
            releaseRef,
          },
        ],
        checkSources: async () => ({ ready: false, reasonCode: "source-revision-required" }),
        scopes: [{ scopeId: "A", contexts: [{ ...newContext, subject: risk }] }],
      }),
    ).toMatchObject({ kind: "prepared", readiness: { contexts: [{ ready: true }] } });
    expect(saved).toMatchObject([
      { context: { subject: risk, spatialScopeRef: newSpace }, requiredMemberRefs: [] },
    ]);
    expect(
      await prepareProjectRuleRuntimeSnapshotV2({
        ...request,
        scopes: [{ scopeId: "A", contexts: [{ ...newContext, subject: risk }] }],
        resolveTargets: async () => [],
        checkSources: async () => ({ ready: false, reasonCode: "source-withdrawn" }),
      }),
    ).toMatchObject({ kind: "blocked", reasonCode: "source-withdrawn" });
  });
  it("核查定义可发布，精确运行结果只有satisfied放行", () => {
    const original = base.members[0]!;
    const document = ProjectRuleSetDocumentV1Schema.parse({
      ...base,
      members: [
        {
          ruleId: original.ruleId,
          versionId: original.versionId,
          name: "现场核查",
          scopeIds: ["A"],
          applicability: original.applicability,
          inputs: [],
          sourceIds: original.sourceIds,
          exceptionRuleRefs: [],
          purpose: "manual-check",
          target: "point-A",
          requirement: "核验合成支护状态",
          requiredEvidence: ["现场记录"],
        },
      ],
      availableScopes: [{ ...base.availableScopes[0]!, purposes: ["manual-check"] }],
      coverage: [{ ...base.coverage[0]!, status: "manual-check" }],
    });
    expect(
      projectRulePublicationReadiness({
        document,
        manifest: { ...manifest, scopes: document.availableScopes },
        inventory,
        scoringRules,
      }).scopes[0]!.ready,
    ).toBe(true);
    const request = {
      document,
      ruleSetReleaseRef: releaseRef,
      scopeIds: ["A"],
      target: "point-A",
      observedAt: source.recordedAt,
    };
    const scopeB = { ...document.availableScopes[0]!, scopeId: "B" };
    expect(
      projectRuleManualCheckReadiness({
        ...request,
        document: { ...document, availableScopes: [...document.availableScopes, scopeB] },
        scopeIds: ["A", "B"],
        checks: [],
      }).scopes,
    ).toMatchObject([
      { scopeId: "A", ready: false },
      { scopeId: "B", ready: true },
    ]);
    const check = {
      reference: { entityId: "synthetic-check", versionId: "1" },
      projectId: base.projectId,
      ruleSetReleaseRef: releaseRef,
      ruleRef: { entityId: original.ruleId, versionId: original.versionId },
      target: "point-A",
      observedAt: source.recordedAt,
      result: "satisfied",
      evidence,
      audit: { actorId: "owner", action: "record-manual-check", recordedAt: source.recordedAt },
    } satisfies ManualRuleCheckV1;
    for (const [checks, ready] of [
      [[], false],
      [[check], true],
      [[{ ...check, result: "unknown" }], false],
      [[{ ...check, observedAt: "2030-01-01T00:00:00.000Z" }], true],
      [[{ ...check, projectId: "other" }], false],
      [[{ ...check, target: "point-B" }], false],
      [[{ ...check, result: "unsatisfied" }], false],
      [[check, { ...check, result: "unsatisfied" }], false],
      [[{ ...check, observedAt: "2030-01-02T00:00:00Z" }], false],
      [[{ ...check, ruleRef: { ...check.ruleRef, versionId: "2" } }], false],
      [
        [
          {
            ...check,
            ruleSetReleaseRef: {
              ...releaseRef,
              reference: { ...releaseRef.reference, versionId: "2" },
            },
          },
        ],
        false,
      ],
    ] as const)
      expect(
        projectRuleManualCheckReadiness({
          ...request,
          checks: checks as readonly ManualRuleCheckV1[],
        }).scopes[0]!.ready,
      ).toBe(ready);
  });
  it("已冻结的适用强制条款不能被删去、降级或排除", () => {
    const fileSource = {
      kind: "adopted-standard" as const,
      sourceId: "standard",
      originalRef: {
        kind: "material-original" as const,
        reference: { entityId: "standard", versionId: "1" },
      },
      parseResultRef: {
        kind: "material-parse-result" as const,
        reference: { entityId: "standard-parse", versionId: "1" },
      },
      adoptionRef: { entityId: "adoption", versionId: "1" },
      publicationRef: releaseRef,
    };
    const fileEvidence = [
      {
        kind: "file" as const,
        originalRef: fileSource.originalRef,
        parseResultRef: fileSource.parseResultRef,
        locator: {
          sourceSegmentId: "standard-clause-A",
          location: { kind: "document" as const, pageNumber: 1, headingPath: ["A"] },
        },
      },
    ];
    const standard = { ...fileSource, evidence: fileEvidence };
    const baseline = {
      ...inventory,
      sources: [standard],
      clauses: [
        {
          ...inventory.clauses[0]!,
          sourceId: standard.sourceId,
          mandatory: true,
          evidence: fileEvidence,
        },
      ],
    };
    const updated = {
      ...baseline,
      reference: { ...baseline.reference, versionId: "2" },
      changes: [{ clauseId: "clause-A", reason: "合成修订意见" }],
    };
    const document = {
      ...base,
      clauseInventoryRef: updated.reference,
      sources: [standard],
      members: base.members.map((m) => ({ ...m, sourceIds: [standard.sourceId] })),
      coverage: base.coverage.map((c) => ({ ...c, sourceId: standard.sourceId })),
    };
    const frozen = {
      ...manifest,
      sources: [standard],
      clauseInventoryBaselineRef: baseline.reference,
    };
    for (const clauses of [
      [],
      [{ ...updated.clauses[0]!, mandatory: false }],
      [
        {
          ...updated.clauses[0]!,
          applicability: {
            status: "not-applicable" as const,
            reason: "合成排除",
            evidence: fileEvidence,
          },
        },
      ],
    ]) {
      expect(
        validateProjectRuleDocument({
          document,
          manifest: frozen,
          inventory: { ...updated, clauses },
          baseline,
          scoringRules,
        }).findings.map((f) => f.code),
      ).toContain("mandatory-clause-excluded");
    }
    const changed = {
      ...updated,
      changes: [],
      clauses: [{ ...updated.clauses[0]!, requirement: "修订后的要求" }],
    };
    expect(
      validateProjectRuleDocument({
        document,
        manifest: frozen,
        inventory: changed,
        baseline,
        scoringRules,
      }).findings.map((f) => f.code),
    ).toContain("clause-change-reason-missing");
    const excluded = {
      ...document,
      coverage: [
        {
          coverageId: "coverage",
          clauseId: "clause-A",
          sourceId: standard.sourceId,
          clause: "合成条款A",
          scopeIds: ["A"],
          status: "not-applicable" as const,
          reason: "合成排除",
          evidence: fileEvidence,
        },
      ],
    };
    expect(
      projectRulePublicationReadiness({
        document: excluded,
        manifest: frozen,
        inventory: updated,
        baseline,
        scoringRules,
      }).scopes[0]!.findings.map((f) => f.code),
    ).toContain("mandatory-clause-excluded");
    expect(
      validateProjectRuleDocument({
        document,
        manifest: frozen,
        inventory: updated,
        scoringRules,
      }).findings.map((f) => f.code),
    ).toContain("inventory-baseline-unavailable");
  });
});
