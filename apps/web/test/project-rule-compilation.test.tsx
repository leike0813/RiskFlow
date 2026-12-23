import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ProjectRuleDraftMemberV1Schema,
  RuleCompilationResultV1Schema,
  type ProjectRuleScopeV1,
  type RuleCompilationCommandV1,
  type RuleCompilationResultV1,
  type RuleCoverageV1,
} from "@riskflow/contracts/project-rules";
import type { GovernanceReleaseView } from "../src/api/operations";
import {
  CompilationCoverageBody,
  CompilationDraftEmptyState,
  CompilationDiffBody,
  RuleMemberBody,
  compilationConfirmAction,
  compilationPlan,
  compilationScopeSelection,
  firstVisibleEvidenceSegment,
  frozenProcessNodeLabel,
} from "../src/pages/ProjectRuleCompilationPage";
import { prepareRuleCompilation, sendRuleCompilation } from "../src/api/projectRules";
import { createConfirmationController } from "../src/shared/confirmation";
import { CommandConfirmationDialog } from "../src/shared/CommandConfirmationDialog";
import { EngineeringProvider, engineeringContextValueFrom } from "../src/api/engineering";
import { SystemReadView } from "../src/pages/ops/opsShared";

// 合成编制结果，只验证精确版本和用户操作，不代表甲方规则。
const ref = (entityId: string, versionId = "1") => ({ entityId, versionId });
const artifact = (id: string) => ({ kind: "content-artifact" as const, reference: ref(id) });
const draftRef = ref("draft", "3");
const scope = (scopeId: string): ProjectRuleScopeV1 => ({
  scopeId,
  processNodeIds: [`node-${scopeId}`],
  spatialScopeRefs: [{ kind: "spatial-scope", reference: ref(`space-${scopeId}`) }],
  purposes: ["manual-check"],
});
const time = "2026-11-13T01:00:00.000Z";
const session = RuleCompilationResultV1Schema.parse({
  kind: "session",
  session: {
    sessionId: "compilation-session",
    projectId: "project-1",
    createdBy: "user-1",
    revision: 7,
    inputManifestRef: artifact("manifest"),
    currentDraftRef: draftRef,
    createdAt: time,
    updatedAt: time,
  },
  latestRevision: {
    reference: draftRef,
    sessionRef: { kind: "rule-compilation-session", reference: ref("compilation-session", "7") },
    draftArtifactRef: artifact("draft-body"),
    clauseInventoryArtifactRef: artifact("inventory-body"),
    scoringCandidateArtifacts: [
      { candidateRef: ref("scoring-candidate"), artifactRef: artifact("scoring-body") },
    ],
    inputManifestRef: artifact("manifest"),
    feedbackRefs: [],
    agentTaskRef: {
      kind: "agent-task",
      reference: ref("compilation-task"),
      taskType: "project-rule-compilation",
      triggerMode: "embedded",
      modelDeploymentRef: ref("model"),
      promptTemplateRef: ref("prompt"),
      toolPolicyRef: ref("tools"),
      budgetPolicyRef: ref("budget"),
      incrementSchemaRef: ref("increment"),
      validationPolicyRef: ref("validation"),
    },
    workflowRunRef: { kind: "workflow-run", reference: ref("run") },
    validationRef: artifact("validation"),
    status: "ready",
    requestedAt: time,
    completedAt: time,
    recordedAt: time,
  },
}) as Extract<RuleCompilationResultV1, { kind: "session" }>;
const header = RuleCompilationResultV1Schema.parse({
  kind: "draft",
  draftRef,
  data: {
    section: "header",
    reference: ref("document"),
    projectId: "project-1",
    projectRevisionRef: { kind: "project-revision", reference: ref("project-1") },
    applicabilitySnapshotRef: {
      kind: "applicability-metadata-snapshot",
      reference: ref("applicability"),
    },
    clauseInventoryRef: ref("inventory", "2"),
    counts: {
      members: 1,
      clauses: 1,
      sources: 1,
      issues: 0,
      scopes: 2,
      configuration: 0,
      findings: 0,
      changes: 0,
    },
  },
}) as Extract<RuleCompilationResultV1, { kind: "draft" }>;
const confirmationScope = {
  kind: "project" as const,
  projectId: "project-1",
  contextRevision: 4,
  sessionRef: ref("login-session"),
};
const artifactKey = (id: string) => `${id} / 1`;
const renderInProject = (content: ReactNode) =>
  renderToStaticMarkup(
    <EngineeringProvider
      value={engineeringContextValueFrom(
        { revision: 4, projectId: "project-1", spatialScopeRef: null, processNodeId: null },
        () => undefined,
      )}
    >
      {content}
    </EngineeringProvider>,
  );

afterEach(() => vi.restoreAllMocks());

describe("工程规则编制工作区", () => {
  it("重读草稿按冻结工序模型命名，名称或权限不可读时保留节点和版本", () => {
    const processModelReleaseRef = {
      kind: "process-model-release" as const,
      reference: ref("process-model", "10"),
    };
    const frozenRelease: Pick<GovernanceReleaseView, "releaseRef" | "definitionType" | "body"> = {
      releaseRef: { kind: "knowledge-release", reference: ref("process-model", "10") },
      definitionType: "process-model",
      body: {
        definitionType: "process-model",
        nodes: [
          {
            nodeId: "node-1",
            processKind: "盾体扩径",
            inputs: [],
            outputs: [],
            equipmentRefs: [],
            structuralComponentRefs: [],
            stateParameters: [],
            monitoringIndicators: [],
            evidence: [],
          },
        ],
        dependencyEdges: [],
      },
    };
    expect(frozenProcessNodeLabel("node-1", processModelReleaseRef, frozenRelease)).toBe(
      "盾体扩径",
    );
    expect(
      frozenProcessNodeLabel("node-1", processModelReleaseRef, {
        ...frozenRelease,
        releaseRef: {
          kind: "knowledge-release",
          reference: ref("process-model", "11"),
        },
      }),
    ).toBe("node-1（工序模型 process-model / 10）");
    expect(frozenProcessNodeLabel("node-1", undefined, undefined)).toBe("node-1");
  });
  it("已确认未装配显示不可用，而不是错误或成功空会话", () => {
    const markup = renderToStaticMarkup(
      <SystemReadView title="编制会话" state={{ kind: "unavailable" }}>
        {() => <p>empty sessions</p>}
      </SystemReadView>,
    );
    expect(markup).toContain('data-page-state="unavailable"');
    expect(markup).not.toContain('data-page-state="error"');
    expect(markup).not.toContain("empty sessions");
  });
  it("发布只携带明确选择的范围、候选及同一草稿的条款清单", () => {
    const action = compilationConfirmAction(
      session,
      header,
      ["B"],
      [scope("A"), scope("B")],
      [artifactKey("draft-body"), artifactKey("scoring-body")],
      "已核对条款",
    );
    expect(action).toMatchObject({
      reason: "已核对条款",
      sessionId: "compilation-session",
      expectedRevision: 7,
      draftRef,
      clauseInventoryRef: ref("inventory", "2"),
      availableScopes: [scope("B")],
      selectedArtifactRefs: [artifact("draft-body"), artifact("scoring-body")],
    });
    expect(
      compilationConfirmAction(
        session,
        header,
        ["A"],
        [scope("A")],
        [artifactKey("draft-body")],
        "已核对条款",
      ).selectedArtifactRefs,
    ).toEqual([artifact("draft-body")]);
  });

  it("条款清单为空时拒绝发布", () => {
    const emptyHeader = structuredClone(header);
    emptyHeader.data.counts.clauses = 0;
    expect(() =>
      compilationConfirmAction(
        session,
        emptyHeader,
        ["A"],
        [scope("A")],
        [artifactKey("draft-body")],
        "已核对条款",
      ),
    ).toThrow("CLAUSE_INVENTORY_EMPTY");
  });

  it.each(["history", "failed", "superseded"])("拒绝%s草稿确认，原草稿仍可读取", (kind) => {
    const before = structuredClone(session);
    const changed = structuredClone(session);
    const selectedHeader = structuredClone(header);
    if (kind === "history") selectedHeader.draftRef = ref("draft", "2");
    if (kind === "failed") changed.latestRevision!.status = "failed";
    if (kind === "superseded") changed.session.currentDraftRef = ref("draft", "4");
    expect(() =>
      compilationConfirmAction(
        changed,
        selectedHeader,
        ["A"],
        [scope("A")],
        [artifactKey("draft-body")],
        "已核对条款",
      ),
    ).toThrow();
    expect(session).toEqual(before);
  });

  it.each([
    { scopes: ["missing"], artifacts: [artifactKey("draft-body")] },
    { scopes: ["A"], artifacts: [artifactKey("scoring-body")] },
    { scopes: ["A"], artifacts: [artifactKey("draft-body"), artifactKey("other-task")] },
  ])("未解析的范围或工件不被静默丢弃", ({ scopes, artifacts }) => {
    expect(() =>
      compilationConfirmAction(session, header, scopes, [scope("A")], artifacts, "已核对条款"),
    ).toThrow();
  });

  it("确认只接受当前草稿的就绪范围", () => {
    const current = structuredClone(session);
    current.latestRevision!.readyScopeIds = ["A"];
    const selected = [artifactKey("draft-body")];
    expect(() =>
      compilationConfirmAction(current, header, ["B"], [scope("B")], selected, "已核对条款"),
    ).toThrow();
    expect(
      compilationConfirmAction(current, header, ["A"], [scope("A")], selected, "已核对条款")
        .availableScopes,
    ).toEqual([scope("A")]);
  });

  it("发布仅处理选中范围内已核对的缺项，其他阻断仍生效", () => {
    const draft = structuredClone(header);
    if (draft.data.section !== "header") throw new Error();
    draft.data.issueReview = [
      { scopeId: "A", required: 1 },
      { scopeId: "B", required: null },
    ];
    const current = structuredClone(session);
    current.latestRevision!.readyScopeIds = [];
    const issues = ["A", "B"].map((id) => ({ issueId: "issue-" + id, scopeIds: [id] }));
    const submit = (id: string, selected = issues) =>
      compilationConfirmAction(
        current,
        draft,
        [id],
        [scope(id)],
        [artifactKey("draft-body")],
        "已核对补充依据",
        selected,
      );
    expect(() => submit("A", [])).toThrow();
    expect(() => submit("B")).toThrow();
    expect(submit("A").resolvedIssueIds).toEqual(["issue-A"]);
    draft.data.publishedScopeIds = ["A"];
    expect(() => submit("A")).toThrow();
  });

  it("逐页选择和取消范围只改变该页，发布保留其它页的精确空间", () => {
    const first = compilationScopeSelection([], [scope("A")], ["A"]);
    const both = compilationScopeSelection(first, [scope("B")], ["B"]);
    const selected = compilationScopeSelection(both, [scope("A")], []);
    const action = compilationConfirmAction(
      session,
      header,
      selected.map((item) => item.scopeId),
      selected,
      [artifactKey("draft-body")],
      "已核对条款",
    );
    expect(action.availableScopes).toEqual([scope("B")]);
  });

  it("发布确认展示实际范围和用途，取消后没有 HTTP 写入", async () => {
    const fetch = vi.spyOn(globalThis, "fetch");
    const action = compilationConfirmAction(
      session,
      header,
      ["B"],
      [scope("B")],
      [artifactKey("draft-body")],
      "已核对条款",
    );
    const plan = compilationPlan(
      confirmationScope,
      prepareRuleCompilation("project-1", action),
      "发布工程规则",
      { target: "扩径准备编制", scopes: ["东侧区段 · 人工核查"] },
    );
    const controller = createConfirmationController<RuleCompilationCommandV1>();
    controller.open(plan, { kind: "allowed" });
    const html = renderToStaticMarkup(
      <CommandConfirmationDialog
        state={controller.getState()}
        requiredPermission={{
          kind: "business",
          actions: ["submit-rule-and-knowledge-revision"],
        }}
        onCancel={() => controller.cancel()}
      />,
    );
    expect(html).toContain("东侧区段");
    expect(html).toContain("人工核查");
    expect(plan.summary.target).toBe("扩径准备编制");
    expect(plan.request.action).toEqual(action);
    controller.cancel();
    expect(
      await controller.confirm(async ({ request }) => {
        await sendRuleCompilation("project-1", request);
        return { kind: "command-result", result: { kind: "workflow" } };
      }),
    ).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each(["submit-feedback", "compile-revision"] as const)(
    "%s在提交前固定精确会话修订",
    async (kind) => {
      const action =
        kind === "submit-feedback"
          ? {
              kind,
              sessionId: session.session.sessionId,
              expectedRevision: session.session.revision,
              feedback: "补充时点",
            }
          : {
              kind,
              sessionId: session.session.sessionId,
              expectedRevision: session.session.revision,
              userRequest: "补充时点",
            };
      const command = prepareRuleCompilation("project-1", action);
      const plan = compilationPlan(confirmationScope, command, "编制意见");
      const controller = createConfirmationController<RuleCompilationCommandV1>();
      controller.open(plan, { kind: "allowed" });
      command.action = {
        kind: "submit-feedback",
        sessionId: "another-session",
        expectedRevision: 8,
        feedback: "新的意见",
      };
      await controller.confirm(async ({ request, inputVersions }) => {
        expect(request.action).toEqual(action);
        expect(inputVersions).toEqual([ref("compilation-session", "7")]);
        return { kind: "command-result", result: { kind: "workflow" } };
      });
    },
  );

  it("规则正文保留输入含义、时空、值域、断言及所需证据", () => {
    const member = ProjectRuleDraftMemberV1Schema.parse({
      ruleId: "support-check",
      versionId: "2",
      name: "支护变形",
      scopeIds: ["A"],
      purpose: "identification-constraint",
      applicability: {
        constructionMethod: ["shield"],
        stratumCondition: ["soft"],
        engineeringStage: ["excavation"],
      },
      inputs: [
        {
          inputId: "X",
          meaning: "当次位移",
          dataType: "number",
          unit: "mm",
          valueDomain: { min: 0, max: 10 },
          target: "point-A",
          time: "当次观测",
          space: "工作面A",
          aggregation: "单次",
          allowedSourceKinds: ["manual"],
          runtimeBinding: {
            target: { kind: "context-subject" },
            time: { kind: "observed-at" },
            valueSource: { kind: "evidence" },
          },
        },
      ],
      sourceIds: ["standard-1"],
      exceptionRuleRefs: [],
      requirement: "核对实测位移",
      requiredEvidence: ["displacement-record"],
      assertion: {
        kind: "lt",
        left: { kind: "input", inputId: "X" },
        right: { kind: "literal", value: 10, unit: "mm" },
      },
      assertionSemantics: "engineering-condition",
    });
    const html = renderInProject(
      <RuleMemberBody
        member={member}
        labels={{
          scopes: { A: "东侧区段" },
          sources: { "standard-1": "位移监测规范.pdf" },
        }}
      />,
    );
    for (const value of [
      "当次位移",
      "东侧区段",
      "位移监测规范.pdf",
      "point-A",
      "当次观测",
      "工作面A",
      "单次",
      "displacement-record",
      "10 mm",
      "运行观测时点",
    ])
      expect(html).toContain(value);
  });

  it("规则卡片按要求、适用、输入和所需证据呈现，并直接打开来源", () => {
    const member = ProjectRuleDraftMemberV1Schema.parse({
      ruleId: "support-check",
      versionId: "2",
      name: "支护变形",
      scopeIds: ["A"],
      purpose: "identification-constraint",
      applicability: {
        constructionMethod: ["shield"],
        stratumCondition: ["soft"],
        engineeringStage: ["excavation"],
      },
      inputs: [
        {
          inputId: "X",
          meaning: "当次位移",
          dataType: "number",
          unit: "mm",
          target: "point-A",
          allowedSourceKinds: ["file"],
        },
      ],
      sourceIds: ["standard-1"],
      exceptionRuleRefs: [],
      requirement: "核对实测位移",
      requiredEvidence: ["位移监测记录"],
    });
    const html = renderInProject(
      <RuleMemberBody
        member={member}
        labels={{ scopes: { A: "东侧区段" }, sources: { "standard-1": "位移监测规范.pdf" } }}
        onOpenSource={() => undefined}
      />,
    );
    for (const value of [
      "规则要求",
      "适用范围",
      "输入",
      "所需证据",
      "东侧区段",
      "位移监测规范.pdf",
      "查看来源：位移监测规范.pdf",
    ])
      expect(html).toContain(value);
  });

  it("规则、覆盖和缺项的空态如实可见", () => {
    for (const section of ["members", "coverage", "issues"] as const) {
      const html = renderToStaticMarkup(<CompilationDraftEmptyState section={section} />);
      expect(html).toContain('role="status"');
      expect(html).toContain(`data-empty-section="${section}"`);
    }
  });

  it("证据段只在当前页已有段落上定位", () => {
    expect(firstVisibleEvidenceSegment(["seg-2", "seg-1"], [{ sourceSegmentId: "seg-1" }])).toBe(
      "seg-1",
    );
    expect(firstVisibleEvidenceSegment(["seg-2"], [{ sourceSegmentId: "seg-1" }])).toBeUndefined();
  });

  it("正式评分链接固定发布版本并保留当前工程", () => {
    const member = ProjectRuleDraftMemberV1Schema.parse({
      ruleId: "score",
      versionId: "2",
      name: "位移评分",
      scopeIds: ["A"],
      purpose: "objective-scoring",
      applicability: {
        constructionMethod: ["shield"],
        stratumCondition: ["soft"],
        engineeringStage: ["excavation"],
      },
      inputs: [],
      sourceIds: ["standard-1"],
      exceptionRuleRefs: [],
      scoringRuleReleaseRef: { kind: "knowledge-release", reference: ref("scoring-release", "3") },
      scoringRuleMemberRef: ref("scoring-rule", "2"),
    });
    const html = renderInProject(<RuleMemberBody member={member} />);
    expect(html).toContain("release=scoring-release");
    expect(html).toContain("releaseVersion=3");
    expect(html).toContain("project=project-1");
  });

  it("覆盖保留阻断原因与关联问题，差异显示前后真实来源", () => {
    const coverage: RuleCoverageV1 = {
      coverageId: "coverage-1",
      clauseId: "clause-1",
      sourceId: "source-1",
      clause: "位移核查",
      scopeIds: ["A"],
      status: "needs-input",
      issueIds: ["missing-point"],
    };
    const html = renderToStaticMarkup(<CompilationCoverageBody coverage={coverage} />);
    expect(html).toContain("missing-point");
    const source = {
      kind: "user-supplement" as const,
      sourceId: "source-1",
      proposedBy: "user-1",
      content: "原取值口径",
      confirmed: true,
      recordedAt: time,
    };
    const diff = renderToStaticMarkup(
      <CompilationDiffBody
        entry={{
          kind: "source",
          key: "source-1",
          change: "changed",
          before: source,
          after: { ...source, content: "修订取值口径" },
          reason: "补充观测时点",
        }}
      />,
    );
    for (const value of ["原取值口径", "修订取值口径", "补充观测时点"])
      expect(diff).toContain(value);
  });

  it("成员差异只强调变化的业务字段并保留前后两侧", () => {
    const member = (requirement: string) =>
      ProjectRuleDraftMemberV1Schema.parse({
        ruleId: "support-check",
        versionId: "2",
        name: "支护变形",
        scopeIds: ["A"],
        purpose: "identification-constraint",
        applicability: {
          constructionMethod: ["shield"],
          stratumCondition: ["soft"],
          engineeringStage: ["excavation"],
        },
        inputs: [],
        sourceIds: ["standard-1"],
        exceptionRuleRefs: [],
        requirement,
        requiredEvidence: ["位移监测记录"],
      });
    const html = renderInProject(
      <CompilationDiffBody
        entry={{
          kind: "member",
          key: "support-check",
          change: "changed",
          before: member("原要求文本"),
          after: member("修订要求文本"),
          reason: "补充同测点比较口径",
        }}
      />,
    );
    for (const value of [
      "修改前",
      "修改后",
      "规则要求",
      "原要求文本",
      "修订要求文本",
      "变更理由",
      "补充同测点比较口径",
    ])
      expect(html).toContain(value);
  });

  it("移除的历史差异不借用当前稿来源名称", () => {
    const before = ProjectRuleDraftMemberV1Schema.parse({
      ruleId: "legacy-check",
      versionId: "1",
      name: "历史规则",
      scopeIds: ["A"],
      purpose: "identification-constraint",
      applicability: {
        constructionMethod: ["shield"],
        stratumCondition: ["soft"],
        engineeringStage: ["excavation"],
      },
      inputs: [],
      sourceIds: ["legacy-source"],
      exceptionRuleRefs: [],
      requirement: "历史要求",
      requiredEvidence: [],
    });
    const html = renderInProject(
      <CompilationDiffBody
        entry={{ kind: "member", key: "legacy-check", change: "removed", before }}
        labels={{ sources: { "legacy-source": "当前稿资料名称.pdf" } }}
      />,
    );
    expect(html).toContain("移除前内容");
    expect(html).not.toContain("当前稿资料名称.pdf");
  });
});
