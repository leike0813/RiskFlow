import { describe, expect, it } from "vitest";

import {
  RuleRuntimeFactCandidateV1Schema,
  RuleRuntimeFactSourceV1Schema,
  ProjectRuleRuntimeMemberV2Schema,
  ProjectRuleInputBindingV1Schema,
} from "@riskflow/contracts/project-rules";
import {
  createRuleFactExtractionTaskDefinition,
  RuleFactExtractionPolicyV1Schema,
  acceptRuleRuntimeFactCandidate,
  evaluateRuleRuntimeConstraints,
  prepareRuleRuntimeFactManifest,
  validateRuleRuntimeFactCandidate,
} from "../src/project-rules/runtime-facts.js";
import {
  AgentTaskDefinitionRegistry,
  AgentTaskBudgetPolicyV2Schema,
  buildCompletedAgentTaskResult,
} from "../src/agent-runtime/index.js";

import { ref, content, at, fixture, taskFixture } from "./project-rules-runtime-facts.fixture.js";
import { ReviewDecisionStateV1Schema } from "../src/review-audit/index.js";
import { createRuleFactReviewServiceV1 } from "../src/project-rules/fact-review.js";

describe("运行事实有界复核（合成来源）", () => {
  const setup = () => {
    const data = fixture();
    const task = taskFixture("fact-review");
    const candidateRef = content("review-candidate");
    const target = { kind: "task" as const, agentTaskRef: task.envelope.agentTaskRef };
    const context = {
      projectId: data.manifest.projectId,
      actorId: task.envelope.actorId,
      requestId: "review-read",
      requestedAt: at,
      authorization: task.envelope.authorization,
    };
    const bundle = {
      manifest: data.manifest,
      manifestRef: data.candidate.manifestRef,
      candidate: data.candidate,
      candidateRef,
      validationRef: content("review-validation"),
      reviewStatus: "pending" as const,
    };
    let saved: unknown;
    const service = createRuleFactReviewServiceV1({
      load: async () => bundle,
      loadRevision: async () => {
        throw new Error("not requested");
      },
      sources: async () => ({
        ...data.ports,
        listSources: async () => ({ sources: [data.source] }),
      }),
      save: async (_context, _command, prepare) => {
        saved = await prepare();
        return {
          revisionRef: content("revision"),
          revisedCandidateRef: content("revised"),
          validationRef: content("validation"),
        };
      },
    });
    return { data, target, context, bundle, service, saved: () => saved, candidateRef };
  };
  it("按manifest分页保留末页缺项，并只读明确选择来源", async () => {
    const f = setup();
    const requirement = f.data.manifest.requirements[0]!;
    f.bundle.manifest = {
      ...f.data.manifest,
      requirements: Array.from({ length: 51 }, (_, i) => ({
        ...requirement,
        requirementId: `requirement-${i}`,
      })),
    };
    const page = await f.service.query(f.context, {
      kind: "facts",
      target: f.target,
      offset: 50,
      limit: 25,
    });
    expect(page).toMatchObject({
      kind: "facts",
      totalCount: 51,
      rows: [
        { requirement: { requirementId: "requirement-50" }, validation: { status: "missing" } },
      ],
    });
    expect("nextOffset" in page).toBe(false);
    const source = await f.service.query(f.context, {
      kind: "source",
      target: f.target,
      requirementId: "requirement-50",
      source: f.data.source,
    });
    expect(source).toMatchObject({ kind: "source", source: { kind: "registered" } });
  });
  it("只替换列出的操作，登记观测改值和重复项拒绝", async () => {
    const f = setup();
    const requirement = f.data.manifest.requirements[0]!;
    const original = f.data.candidate.operations[0]!;
    f.bundle.manifest = {
      ...f.data.manifest,
      requirements: [requirement, { ...requirement, requirementId: "second" }],
    };
    f.bundle.candidate = {
      ...f.data.candidate,
      operations: [
        original,
        {
          operation: "report-input-issue",
          requirementId: "second",
          code: "missing",
          evidence: [],
          explanation: "合成缺项",
        },
      ],
    };
    const reviewTaskRef = ReviewDecisionStateV1Schema.parse({
      reviewDecisionRef: { kind: "review-decision", reference: ref("decision") },
      projectId: f.context.projectId,
      reviewTaskRef: {
        kind: "review-task",
        reference: ref("review"),
        reviewType: "rule-facts",
        targetRef: f.candidateRef,
        waitingRunRef: taskFixture("fact-review").envelope.parentRunRef,
      },
      targetRef: f.candidateRef,
      validationSnapshotRef: f.bundle.validationRef,
      evidenceSnapshotRef: f.bundle.manifestRef,
      reviewPolicyRef: ref("policy"),
      waitingRunRef: taskFixture("fact-review").envelope.parentRunRef,
      decision: { reviewType: "rule-facts", kind: "approve-candidate" },
      reasonCode: "synthetic",
      actorRef: f.context.actorId,
      authorizationContextRef: f.context.authorization.authorizationContextRef,
      decidedAt: at,
      recordedAt: at,
    }).reviewTaskRef;
    const command = {
      schemaVersion: "1" as const,
      commandId: "revise",
      idempotencyKey: "revise",
      issuedAt: at,
      reviewTaskRef,
      candidateRef: f.candidateRef,
      replacements: [original],
      reason: "核对",
    };
    await f.service.revise(f.context, command);
    expect(f.saved()).toMatchObject({
      candidate: {
        manifestRef: f.bundle.manifestRef,
        candidateVersion: f.data.candidate.candidateVersion,
        operations: [original, { requirementId: "second", operation: "report-input-issue" }],
      },
    });
    await expect(
      f.service.revise(f.context, { ...command, replacements: [original, original] }),
    ).rejects.toMatchObject({ reasonCode: "RULE_FACT_DUPLICATE_REVISION" });
    if (original.operation === "propose-fact")
      await expect(
        f.service.revise(f.context, { ...command, replacements: [{ ...original, value: 999 }] }),
      ).rejects.toMatchObject({ reasonCode: "RULE_FACT_REVISION_INVALID" });
  });
});

describe("运行事实候选接纳前校验（合成输入）", () => {
  it("无输入约束直接确定性求值；未提供事实的有输入规则仍待补充", () => {
    const f = fixture();
    const requirement = f.manifest.requirements[0]!;
    const member = ProjectRuleRuntimeMemberV2Schema.parse({
      scopeId: "scope-a",
      releaseRef: requirement.ruleSetReleaseRef,
      context: requirement.context,
      rule: {
        ruleId: requirement.ruleRef.entityId,
        versionId: requirement.ruleRef.versionId,
        name: "合成条件",
        scopeIds: ["scope-a"],
        applicability: {
          constructionMethod: ["synthetic-shield"],
          stratumCondition: ["synthetic-soft-soil"],
          engineeringStage: ["synthetic-construction"],
        },
        inputs: [],
        sourceIds: ["synthetic-source"],
        exceptionRuleRefs: [],
        purpose: "identification-constraint",
        requirement: "检查已声明条件",
        requiredEvidence: [],
        assertionSemantics: "engineering-condition",
        assertion: { kind: "literal", value: false },
      },
    });
    expect(evaluateRuleRuntimeConstraints({ members: [member] })).toMatchObject([
      { status: "violated", blocksCandidate: false },
    ]);
    expect(
      evaluateRuleRuntimeConstraints({
        members: [{ ...member, rule: { ...member.rule, inputs: [f.declaration] } }],
      }),
    ).toMatchObject([{ status: "pending", reasonCodes: ["missing-input-binding"] }]);
  });
  it.each(["observed-at", "window", "context-subject", "unbound"] as const)(
    "冻结声明生成需求，不从自由说明猜绑定：%s",
    async (kind) => {
      const f = fixture();
      const requirement = f.manifest.requirements[0]!;
      const binding = ProjectRuleInputBindingV1Schema.parse({
        target:
          kind === "context-subject"
            ? { kind: "context-subject" }
            : { kind: "exact", targetRef: f.targetRef },
        time:
          kind === "window"
            ? { kind: "window", from: at, to: "2030-01-02T00:00:00Z" }
            : { kind: "observed-at" },
        valueSource:
          kind === "window"
            ? { kind: "monitoring-feature", featureType: "short-term-slope" }
            : { kind: kind === "context-subject" ? "evidence" : "monitoring-sample" },
      });
      const member = ProjectRuleRuntimeMemberV2Schema.parse({
        scopeId: "scope-a",
        releaseRef: requirement.ruleSetReleaseRef,
        context: requirement.context,
        rule: {
          ruleId: requirement.ruleRef.entityId,
          versionId: requirement.ruleRef.versionId,
          name: "累计沉降",
          scopeIds: ["scope-a"],
          purpose: "identification-constraint",
          applicability: {
            constructionMethod: ["method"],
            stratumCondition: ["stratum"],
            engineeringStage: ["stage"],
          },
          requirement: "检查冻结数值",
          requiredEvidence: [],
          sourceIds: ["report"],
          exceptionRuleRefs: [],
          inputs: [
            { ...f.declaration, ...(kind === "unbound" ? {} : { runtimeBinding: binding }) },
          ],
          assertionSemantics: "engineering-condition",
          assertion: { kind: "literal", value: true },
        },
      });
      if (f.manifest.projectRuleSnapshot.schemaVersion !== "2")
        throw new Error("V2 fixture required");
      const input = {
        projectId: f.manifest.projectId,
        inputSnapshotRef: f.manifest.inputSnapshotRef,
        projectRuleSnapshot: f.manifest.projectRuleSnapshot,
        members: [member],
        createdBy: "reader",
        createdAt: at,
      };
      const result = prepareRuleRuntimeFactManifest(input);
      if (kind === "unbound") {
        expect(result.manifest).toBeUndefined();
        expect(result.issues).toMatchObject([{ inputId: "S", code: "input-binding-required" }]);
        return;
      }
      const manifest = result.manifest!;
      expect(result.issues).toEqual([]);
      expect(manifest.requirements).toMatchObject([
        {
          requiredManifestRef: requirement.requiredManifestRef,
          context: requirement.context,
          targetRef: kind === "context-subject" ? requirement.context.subject : f.targetRef,
          timeScope: kind === "window" ? binding.time : { kind: "instant", at },
          valueSource: binding.valueSource,
        },
      ]);
      expect(() => prepareRuleRuntimeFactManifest({ ...input, members: [member, member] })).toThrow(
        "RULE_FACT_DUPLICATE_INPUT",
      );
      if (kind === "observed-at" && member.rule.purpose === "identification-constraint") {
        f.ports.readInput = async () =>
          member.rule.purpose === "identification-constraint" ? member.rule.inputs[0] : undefined;
        const candidate = {
          ...f.candidate,
          operations: [
            {
              ...f.candidate.operations[0]!,
              requirementId: manifest.requirements[0]!.requirementId,
            },
          ],
        };
        expect(
          (
            await validateRuleRuntimeFactCandidate({
              manifest,
              manifestRef: f.candidate.manifestRef,
              candidate,
              ports: f.ports,
            })
          ).valid,
        ).toBe(true);
        const drift = structuredClone(manifest);
        drift.requirements[0]!.targetRef = requirement.context.subject;
        expect(
          (
            await validateRuleRuntimeFactCandidate({
              manifest: drift,
              manifestRef: f.candidate.manifestRef,
              candidate,
              ports: f.ports,
            })
          ).outcomes,
        ).toMatchObject([{ status: "rejected", code: "input-binding-mismatch" }]);
        const wrongSource = {
          ...candidate,
          operations: [
            {
              ...candidate.operations[0]!,
              source: { kind: "document-statement" as const, evidence: f.evidence },
            },
          ],
        };
        expect(
          (
            await validateRuleRuntimeFactCandidate({
              manifest,
              manifestRef: f.candidate.manifestRef,
              candidate: wrongSource,
              ports: f.ports,
            })
          ).outcomes,
        ).toMatchObject([{ status: "rejected", code: "input-source-binding-mismatch" }]);
      }
    },
  );
  it("监测字段要求真实监测对象，时间窗口必须有效", () => {
    expect(
      ProjectRuleInputBindingV1Schema.safeParse({
        target: { kind: "context-subject" },
        time: { kind: "observed-at" },
        valueSource: { kind: "monitoring-sample" },
      }).success,
    ).toBe(false);
    const f = fixture();
    expect(
      ProjectRuleInputBindingV1Schema.safeParse({
        target: { kind: "exact", targetRef: f.targetRef },
        time: { kind: "window", from: at, to: at },
        valueSource: { kind: "monitoring-feature", featureType: "short-term-slope" },
      }).success,
    ).toBe(false);
  });
  it.each(["engineering-condition", "candidate-validity"] as const)(
    "按精确事实求值，区分安全违反与记录合法性：%s",
    async (assertionSemantics) => {
      const f = fixture();
      const requirement = f.manifest.requirements[0]!;
      const member = ProjectRuleRuntimeMemberV2Schema.parse({
        scopeId: "scope-a",
        releaseRef: requirement.ruleSetReleaseRef,
        context: requirement.context,
        rule: {
          ruleId: requirement.ruleRef.entityId,
          versionId: requirement.ruleRef.versionId,
          name: "累计沉降检查",
          scopeIds: ["scope-a"],
          applicability: {
            constructionMethod: ["synthetic-method"],
            stratumCondition: ["synthetic-stratum"],
            engineeringStage: ["synthetic-stage"],
          },
          purpose: "identification-constraint",
          requirement: "累计沉降小于10mm",
          requiredEvidence: [],
          sourceIds: ["report"],
          exceptionRuleRefs: [],
          inputs: [f.declaration],
          assertionSemantics,
          assertion: {
            kind: "lt",
            left: { kind: "input", inputId: "S" },
            right: { kind: "literal", value: 10, unit: "mm" },
          },
        },
      });
      const factSet = await acceptRuleRuntimeFactCandidate({
        task: taskFixture("constraint-facts"),
        manifest: f.manifest,
        manifestRef: f.candidate.manifestRef,
        candidate: f.candidate,
        candidateRef: content("candidate"),
        validationRef: content("validation"),
        ports: f.ports,
      });
      const evaluate = (facts = factSet, selected = member) =>
        evaluateRuleRuntimeConstraints({
          members: [selected],
          manifest: f.manifest,
          manifestRef: f.candidate.manifestRef,
          factSet: facts,
        });
      expect(evaluate()).toMatchObject([
        {
          status: "violated",
          blocksCandidate: assertionSemantics === "candidate-validity",
          requirementIds: [requirement.requirementId],
        },
      ]);
      if (member.rule.purpose !== "identification-constraint")
        throw new Error("fixture rule purpose mismatch");
      const conditional = {
        ...member,
        rule: { ...member.rule, condition: { kind: "literal" as const, value: false } },
      };
      expect(evaluate({ ...factSet, facts: [] }, conditional)).toMatchObject([
        { status: "pending", reasonCodes: ["missing-input"] },
      ]);
      expect(evaluate(factSet, conditional)).toMatchObject([{ status: "not-applicable" }]);
      const legacyRule = { ...member.rule };
      delete legacyRule.assertionSemantics;
      expect(evaluate(factSet, { ...member, rule: legacyRule })).toMatchObject([
        { status: "pending", reasonCodes: ["unsupported-rule-semantics"] },
      ]);
      expect(
        evaluate(factSet, {
          ...member,
          context: {
            ...member.context,
            spatialScopeRef: { ...member.context.spatialScopeRef, reference: ref("other-space") },
          },
        }),
      ).toMatchObject([{ status: "pending", reasonCodes: ["missing-input-binding"] }]);
      expect(evaluate({ ...factSet, facts: [...factSet.facts, ...factSet.facts] })).toMatchObject([
        { status: "pending", reasonCodes: ["conflicting-input"] },
      ]);
    },
  );
  it("自动事实保存确定性证明，原文陈述必须有精确C07决定，缺项保留为问题", async () => {
    const f = fixture();
    const task = taskFixture("accept-facts");
    const input = {
      task,
      manifest: f.manifest,
      manifestRef: f.candidate.manifestRef,
      candidate: f.candidate,
      candidateRef: content("candidate"),
      validationRef: content("validation"),
      ports: f.ports,
    };
    expect(await acceptRuleRuntimeFactCandidate(input)).toMatchObject({
      facts: [{ acceptance: { kind: "deterministic" }, value: 12 }],
      issues: [],
    });
    const missing = RuleRuntimeFactCandidateV1Schema.parse({
      ...f.candidate,
      operations: [
        {
          operation: "report-input-issue",
          requirementId: "settlement",
          code: "missing",
          evidence: [],
          explanation: "无该时点读数",
        },
      ],
    });
    expect(await acceptRuleRuntimeFactCandidate({ ...input, candidate: missing })).toMatchObject({
      facts: [],
      issues: [{ requirementId: "settlement", code: "missing" }],
    });
    const source = RuleRuntimeFactSourceV1Schema.parse({
      kind: "document-statement",
      evidence: f.evidence,
    });
    f.ports.readSource = async () => ({
      kind: "semantic",
      source,
      evidence: [f.evidence],
      text: "累计沉降12mm",
    });
    const candidate = RuleRuntimeFactCandidateV1Schema.parse({
      ...f.candidate,
      operations: [{ ...f.candidate.operations[0], source }],
    });
    await expect(acceptRuleRuntimeFactCandidate({ ...input, candidate })).rejects.toThrow(
      "RULE_FACT_REVIEW_REQUIRED",
    );
    const review = ReviewDecisionStateV1Schema.parse({
      reviewDecisionRef: { kind: "review-decision", reference: ref("decision") },
      reviewTaskRef: {
        kind: "review-task",
        reference: ref("review"),
        reviewType: "rule-facts",
        targetRef: input.candidateRef,
        waitingRunRef: task.envelope.parentRunRef,
      },
      projectId: f.manifest.projectId,
      targetRef: input.candidateRef,
      decision: { reviewType: "rule-facts", kind: "approve-candidate" },
      reasonCode: "human-confirmed",
      validationSnapshotRef: input.validationRef,
      evidenceSnapshotRef: input.manifestRef,
      waitingRunRef: task.envelope.parentRunRef,
      reviewPolicyRef: task.envelope.validationPolicyRef,
      actorRef: "human-reviewer",
      authorizationContextRef: task.envelope.authorization.authorizationContextRef,
      decidedAt: at,
      recordedAt: at,
    });
    expect(await acceptRuleRuntimeFactCandidate({ ...input, candidate, review })).toMatchObject({
      facts: [
        {
          source: { kind: "document-statement" },
          acceptance: { kind: "human", reviewDecisionRef: review.reviewDecisionRef },
        },
      ],
    });
    await expect(
      acceptRuleRuntimeFactCandidate({
        ...input,
        candidate,
        review: { ...review, evidenceSnapshotRef: content("other-manifest") },
      }),
    ).rejects.toThrow("RULE_FACT_REVIEW_BINDING_MISMATCH");
    const revised = RuleRuntimeFactCandidateV1Schema.parse({
      ...candidate,
      operations: [{ ...candidate.operations[0], value: 13, rationale: "人工核对原表后纠正" }],
    });
    expect(
      await acceptRuleRuntimeFactCandidate({
        ...input,
        candidate,
        review: {
          ...review,
          decision: {
            reviewType: "rule-facts",
            kind: "approve-revised-candidate",
            revisedCandidateRef: content("human-revision"),
          },
        },
        revisedCandidate: { reference: content("human-revision"), candidate: revised },
      }),
    ).toMatchObject({
      candidateRef: input.candidateRef,
      facts: [{ value: 13, source: { kind: "human-statement" }, acceptance: { kind: "human" } }],
    });
  });
  it("独立事实任务经原C08注册，只接受冻结候选及白名单工具", () => {
    const policy = {
      schemaVersion: "1",
      policyRef: ref("fact-policy"),
      definitionRef: ref("fact-definition"),
      incrementSchemaRef: ref("fact-increment"),
      validationPolicyRef: ref("fact-validation"),
      catalogToolRef: ref("fact-catalog"),
      sourceToolRef: ref("fact-source"),
      budgetPolicyRef: ref("fact-budget"),
      budgetPolicy: {
        schemaVersion: "2",
        policyRef: ref("fact-budget"),
        modelDeploymentRef: ref("synthetic-model"),
        promptTemplateRef: ref("fact-prompt"),
        toolPolicyRef: ref("fact-tools"),
        harnessPolicyRef: ref("shared-harness"),
        maxTurns: 4,
        maxWeightedTokens: 2097152,
        outputTokenWeight: 4,
        maxCandidates: 100,
        maxObjects: 10000,
        maxTransientRetries: 2,
        maxConcurrentActions: 1,
        maxWallClockMs: 600000,
      },
    };
    const unused = async () => {
      throw new Error("registry test does not execute worker ports");
    };
    const { budgetPolicy, ...policyBody } = policy;
    const registry = new AgentTaskDefinitionRegistry([
      createRuleFactExtractionTaskDefinition(
        {
          ...RuleFactExtractionPolicyV1Schema.parse(policyBody),
          budgetPolicy: AgentTaskBudgetPolicyV2Schema.parse(budgetPolicy),
        },
        {
          read: unused,
          validate: unused,
          complete: unused,
          requestReview: unused,
          resolveReview: unused,
        },
      ),
    ]);
    const candidate = fixture().candidate;
    const definition = registry.get("rule-fact-extraction");
    expect(
      buildCompletedAgentTaskResult(
        {
          kind: "agent-task",
          reference: ref("actual-extraction-task"),
          taskType: "rule-fact-extraction",
          triggerMode: "embedded",
          modelDeploymentRef: definition.budgetPolicy.modelDeploymentRef,
          promptTemplateRef: definition.budgetPolicy.promptTemplateRef,
          toolPolicyRef: definition.metadata.toolPolicyRef,
          budgetPolicyRef: definition.budgetPolicy.policyRef,
          incrementSchemaRef: definition.metadata.incrementSchemaRef,
          validationPolicyRef: definition.metadata.validationPolicyRef,
        },
        content("accepted-fact-set"),
      ),
    ).toMatchObject({ status: "completed", incrementRef: content("accepted-fact-set") });
    expect(registry.parseCandidate("rule-fact-extraction", candidate)).toEqual(candidate);
    expect(
      registry.assertToolAllowed(
        "rule-fact-extraction",
        policy.sourceToolRef,
        policy.budgetPolicy.toolPolicyRef,
      ).toolRef,
    ).toEqual(policy.sourceToolRef);
    expect(() =>
      registry.assertToolAllowed(
        "rule-fact-extraction",
        ref("unlisted-tool"),
        policy.budgetPolicy.toolPolicyRef,
      ),
    ).toThrow();
    expect(() =>
      registry.parseCandidate("rule-fact-extraction", { ...candidate, confirmed: true }),
    ).toThrow();
  });

  it("登记值由服务端读取，候选不能改值；等价时区不误拒绝", async () => {
    const f = fixture();
    f.ports.readSource = async () => ({
      kind: "registered",
      source: f.source,
      targetRef: f.targetRef,
      timeScope: { kind: "instant", at: "2030-01-01T08:00:00+08:00" },
      evidence: [f.evidence],
      value: { value: 12, unit: "mm" },
    });
    expect(await f.run()).toMatchObject({ valid: true, complete: true, ready: true });
    const candidate = RuleRuntimeFactCandidateV1Schema.parse({
      ...f.candidate,
      operations: [{ ...f.candidate.operations[0], value: 13 }],
    });
    expect(await f.run(candidate)).toMatchObject({
      valid: false,
      ready: false,
      outcomes: [{ status: "rejected", code: "registered-value-mismatch" }],
    });
  });

  it("原文语义陈述只形成待复核候选，估计须先被规则允许", async () => {
    const f = fixture();
    for (const source of [
      { kind: "document-statement", evidence: f.evidence },
      { kind: "model-estimate", evidence: [f.evidence], explanation: "依据报告作出的估计" },
    ]) {
      const candidate = RuleRuntimeFactCandidateV1Schema.parse({
        ...f.candidate,
        operations: [{ ...f.candidate.operations[0], source }],
      });
      const parsedSource = RuleRuntimeFactSourceV1Schema.parse(source);
      f.ports.readSource = async () => ({
        kind: "semantic",
        source: parsedSource,
        evidence: [f.evidence],
        text: "累计沉降12mm",
      });
      if (source.kind === "model-estimate") {
        expect(await f.run(candidate)).toMatchObject({
          valid: false,
          outcomes: [{ code: "model-estimate-not-allowed" }],
        });
        f.declaration.allowModelEstimate = true;
      }
      expect(await f.run(candidate)).toMatchObject({
        valid: true,
        complete: true,
        ready: false,
        outcomes: [{ status: "needs-review" }],
      });
    }
  });

  it("缺项是可报告结果，不能被视为已取得输入；越出清单或重复候选拒绝", async () => {
    const f = fixture();
    const missing = RuleRuntimeFactCandidateV1Schema.parse({
      ...f.candidate,
      operations: [
        {
          operation: "report-input-issue",
          requirementId: "settlement",
          code: "missing",
          evidence: [],
          explanation: "无本时点记录",
        },
      ],
    });
    expect(await f.run(missing)).toMatchObject({
      valid: true,
      complete: true,
      ready: false,
      outcomes: [{ status: "missing" }],
    });
    const duplicate = {
      ...f.candidate,
      operations: [...f.candidate.operations, ...f.candidate.operations],
    };
    expect(await f.run(duplicate)).toMatchObject({ valid: false, ready: false });
    const foreign = RuleRuntimeFactCandidateV1Schema.parse({
      ...f.candidate,
      operations: [{ ...f.candidate.operations[0], requirementId: "another-context" }],
    });
    expect(await f.run(foreign)).toMatchObject({
      valid: false,
      outcomes: expect.arrayContaining([
        expect.objectContaining({ code: "input-outside-manifest" }),
      ]),
    });
  });

  it.each(["context", "time", "unit", "withdrawn"])(
    "%s异常不能被候选格式正确掩盖",
    async (scenario) => {
      const f = fixture();
      f.ports.readSource = async () =>
        scenario === "withdrawn"
          ? { kind: "unavailable", code: "source-withdrawn" }
          : {
              kind: "registered",
              source: f.source,
              targetRef:
                scenario === "context"
                  ? {
                      ...f.targetRef,
                      monitoringSeriesRef: {
                        ...f.targetRef.monitoringSeriesRef,
                        reference: ref("other-point"),
                      },
                    }
                  : f.targetRef,
              timeScope: { kind: "instant", at: scenario === "time" ? "2030-01-02T00:00:00Z" : at },
              evidence: [f.evidence],
              value: { value: 12, unit: scenario === "unit" ? "cm" : "mm" },
            };
      expect(await f.run()).toMatchObject({ valid: false, ready: false });
    },
  );
});
