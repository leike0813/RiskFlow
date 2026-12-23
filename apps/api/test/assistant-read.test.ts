import { it, expect, vi } from "vitest";
import {
  readWorkAssessments,
  summarizeRuleFacts,
  readAssistantWorkflow,
  readAssistantFacts,
  resolveAssistantTarget,
} from "../src/assistant-read.js";
import { invokeAssistant, type AssistantToolContext } from "../src/assistant-tools.js";
vi.mock("../src/assistant-tools.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/assistant-tools.js")>()),
  invokeAssistant: vi.fn(async () => ({
    summary: {
      agentTaskRef: {
        taskType: "assessment-scoring",
        reference: { entityId: "a", versionId: "1" },
      },
      parentRunRef: { reference: { entityId: "p", versionId: "1" } },
      status: "completed",
    },
  })),
}));
it.each(["assessment-scoring", "rule-fact-extraction"])(
  "%s 子任务不得解锁等待中的根运行",
  async (taskType) => {
    const task = { entityId: "a", versionId: "1" };
    const ctx = {
      ports: {
        assistantRunReader: async () => ({
          runRef: { entityId: "r", versionId: "1" },
          terminal: false,
        }),
      },
    } as unknown as AssistantToolContext;
    const response = {
      summary: {
        agentTaskRef: { reference: task, taskType },
        parentRunRef: { reference: { entityId: "p", versionId: "1" } },
        status: "completed",
      },
    };
    vi.mocked(invokeAssistant).mockResolvedValueOnce(response).mockResolvedValueOnce(response);
    expect(await readAssistantWorkflow(ctx, task)).toMatchObject({
      workKind: "run",
      terminal: false,
      runRef: { entityId: "r" },
    });
    await expect(readAssistantFacts(ctx, "workflow", task)).rejects.toThrow();
  },
);

it.each([true, false])("编制摘要只说明同版草稿的问题，版本匹配 %s", async (same) => {
  const taskRef = { entityId: "agent", versionId: "1" };
  const runRef = { entityId: "run", versionId: "1" };
  const draftRef = { entityId: "draft", versionId: "3" };
  vi.mocked(invokeAssistant).mockResolvedValueOnce({
    summary: {
      agentTaskRef: { reference: taskRef, taskType: "project-rule-compilation" },
      parentRunRef: { reference: runRef },
      status: "completed",
    },
  });
  const read = vi
    .fn()
    .mockResolvedValueOnce({
      kind: "draft",
      draftRef,
      data: { section: "header", counts: { members: 1, clauses: 1, sources: 2, issues: 2 } },
    })
    .mockResolvedValueOnce({
      kind: "draft",
      draftRef: same ? draftRef : { ...draftRef, versionId: "2" },
      data: { section: "issues", items: [{ description: "压力测点未注明", status: "open" }] },
    });
  const ctx = {
    ports: {
      ruleCompilation: { read },
      assistantRunReader: async () => ({
        runRef,
        terminal: true,
        draft: { sessionId: "session", draftRef, at: "2026-12-23T00:00:00Z" },
      }),
    },
  } as unknown as AssistantToolContext;
  const result = await readAssistantWorkflow(ctx, taskRef);
  expect(result.terminal).toBe(true);
  expect(result.steps?.[0]?.summary?.includes("压力测点")).toBe(same);
});

it.each(["same", "stale", "denied"])(
  "知识编制只链接获权的本次修订，并采用修订登记时间 %s",
  async (mode) => {
    const taskRef = { entityId: "agent", versionId: "1" },
      runRef = { entityId: "run", versionId: "1" };
    const ref = { kind: "knowledge-revision", reference: { entityId: "revision", versionId: "2" } };
    const at = "2026-12-23T06:03:46.146Z";
    const invoke = vi.mocked(invokeAssistant).mockResolvedValueOnce({
      summary: {
        agentTaskRef: { reference: taskRef, taskType: "knowledge-authoring" },
        parentRunRef: { reference: runRef },
        status: "completed",
      },
    });
    if (mode === "denied") invoke.mockRejectedValueOnce(new Error("DENIED"));
    else
      invoke.mockResolvedValueOnce({
        kind: "read-definition-revision",
        definitionType: "process-model",
        revisionStatus: "draft",
        revisionRef:
          mode === "same" ? ref : { ...ref, reference: { ...ref.reference, versionId: "3" } },
        evidenceReferences: [{}],
      });
    const ctx = {
      ports: {
        assistantRunReader: async () => ({ runRef, terminal: true, revision: { ref, at } }),
      },
    } as unknown as AssistantToolContext;
    const step = (await readAssistantWorkflow(ctx, taskRef)).steps?.[0];
    expect(step?.at).toBe(at);
    if (mode === "same") expect(step?.link?.path).toContain("knowledgeRevisionVersion=2");
    else expect(step?.link).toBeUndefined();
  },
);

it("评估子任务按已核实的根运行开放只读追问", async () => {
  const runRef = { entityId: "root", versionId: "2" };
  const ctx = {
    ports: { assistantRunReader: async () => ({ runRef, terminal: true }) },
  } as unknown as AssistantToolContext;
  expect(await readAssistantWorkflow(ctx, { entityId: "a", versionId: "1" })).toMatchObject({
    runRef,
    terminal: true,
    facts: { task: { status: "completed" } },
  });
});

it("资料同名不代选，正文按已选版本读取并保留解析依据", async () => {
  const target = { entityId: "source", versionId: "2" };
  const sourceVersionRef = { kind: "source-version", reference: target };
  const parseResultRef = {
    kind: "material-parse-result",
    reference: { entityId: "parse", versionId: "1" },
  };
  const entry = { name: "工程记录", sourceVersionRef };
  const read = vi
    .fn()
    .mockResolvedValueOnce({ result: { kind: "library", items: [entry, entry] } })
    .mockResolvedValueOnce({ result: { kind: "library", items: [entry] } })
    .mockResolvedValueOnce({
      result: {
        kind: "content",
        sourceVersionRef,
        parseResultRef,
        state: "ready",
        blocks: [{ text: "监测结果" }],
      },
    })
    .mockResolvedValueOnce({ result: { kind: "metadata", item: { ...entry, versionSequence: 2 } } })
    .mockRejectedValueOnce(new Error("DENIED"));
  const ctx = {
    ports: { sourceDocuments: { read } },
    signal: new AbortController().signal,
  } as unknown as AssistantToolContext;
  expect(await resolveAssistantTarget(ctx, "materials", "概述《工程记录》")).toBeUndefined();
  expect(await resolveAssistantTarget(ctx, "materials", "概述《工程记录》")).toEqual(target);
  const result = await readAssistantFacts(ctx, "materials", undefined, target);
  expect(result.sources[0]?.label).toContain(entry.name);
  expect(result.facts).toMatchObject({
    excerpt: "监测结果",
    sources: [sourceVersionRef, parseResultRef],
  });
  await expect(readAssistantFacts(ctx, "materials", undefined, target)).rejects.toThrow();
});

it("同批缺证项只展示实际选中子运行的分数，不复用错版或无权的记录", async () => {
  const root = { entityId: "root", versionId: "1" };
  const child = { entityId: "a", versionId: "2" };
  const selected = { kind: "workflow-run", reference: child };
  const partial = {
    kind: "run-read",
    actorId: "actor",
    actorRef: "actor",
    runRef: { kind: "workflow-run", reference: root },
    entryMode: "assess",
    status: "completed",
    stage: "result-summary",
    graphVersion: root,
    stateVersion: root,
    startedAt: "2026-12-23T02:00:00Z",
    stages: [],
    resultRefs: [],
    reviewTaskRefs: [],
    actions: [],
    assessmentRunRefs: [selected],
    selectedAssessmentRunRef: selected,
    partialAssessment: {
      likelihoodScore: 0,
      scoredIndicators: [],
      triggerIndicators: [],
      coverage: { excludedIndicators: [], provisionalIndicators: [], undeterminedThresholdIds: [] },
    },
  };
  vi.mocked(invokeAssistant)
    .mockRejectedValueOnce(new Error("DENIED"))
    .mockResolvedValueOnce(partial)
    .mockResolvedValueOnce(partial)
    .mockResolvedValueOnce({
      ...partial,
      status: "waiting",
      partialAssessment: undefined,
      outcomes: {
        resultOffset: 0,
        assessmentRecordCount: 0,
        assessmentRecordRefs: [],
        warningRecordCount: 0,
        warningRecordRefs: [],
        selectedAssessment: {
          status: "waiting",
          stage: "A2",
          waitingRef: {
            kind: "business-preparation",
            stage: "A2",
            preparationRef: selected,
            missingKinds: ["materials"],
            missingInputs: ["掌子面压力"],
          },
        },
      },
      assessmentRunRefs: [{ ...selected, reference: root }],
      selectedAssessmentRunRef: { ...selected, reference: root },
    });
  const target = {
    risk: { kind: "standardized-risk-record", reference: root },
    record: null,
    child,
    at: null,
  };
  const result = await readWorkAssessments({ ports: {} } as AssistantToolContext, root, [
    { ...target, record: root },
    { ...target, child: { ...child, versionId: "1" } },
    target,
    { ...target, child: root },
  ]);
  expect(result.items).toHaveLength(2);
  expect(result.items[1]?.facts).toMatchObject({ missingInputs: ["掌子面压力"] });
  expect(result.items[0]?.facts).toMatchObject({ likelihoodScore: 0 });
  expect(
    new URL(result.items[0]!.link.path, "https://localhost").searchParams.get(
      "assessmentRunVersion",
    ),
  ).toBe("2");
});

it("规则事实只呈现本页核对分布，部分结果不能冒充全部", () => {
  const page = {
    kind: "facts",
    partialResultRef: {},
    totalCount: 51,
    rows: ["ready", "needs-review", "missing", "rejected"].map((status) => ({
      validation: { status },
      fact: { value: "私有现场描述" },
    })),
  };
  const summary = summarizeRuleFacts(page as unknown as Parameters<typeof summarizeRuleFacts>[0]);
  expect(summary).toContain("部分");
  expect(summary).toContain("51");
  expect(summary).toContain("缺失 1");
  expect(summary).not.toContain("私有现场描述");
});
