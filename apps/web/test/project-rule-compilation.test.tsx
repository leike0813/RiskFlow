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
import {
  CompilationCoverageBody,
  CompilationDiffBody,
  RuleMemberBody,
  compilationConfirmAction,
  compilationPlan,
  compilationScopeSelection,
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
    );
    expect(action).toMatchObject({
      sessionId: "compilation-session",
      expectedRevision: 7,
      draftRef,
      clauseInventoryRef: ref("inventory", "2"),
      availableScopes: [scope("B")],
      selectedArtifactRefs: [artifact("draft-body"), artifact("scoring-body")],
    });
    expect(
      compilationConfirmAction(session, header, ["A"], [scope("A")], [artifactKey("draft-body")])
        .selectedArtifactRefs,
    ).toEqual([artifact("draft-body")]);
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
      compilationConfirmAction(session, header, scopes, [scope("A")], artifacts),
    ).toThrow();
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
        requiredPermission={{ kind: "business", capability: "knowledge-modeling.govern" }}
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
});
