import { it, expect } from "vitest";
import { AssistantRequestSchema, type AssistantSelection } from "@riskflow/contracts";
import {
  executeAssistantOperation,
  assistantOperations,
  type AssistantToolContext,
} from "../src/assistant-tools.js";
it("处置建议只解析明确指定版本的任务，重复对象拒绝整批", () => {
  const [op] = assistantOperations({
    ports: { warningResponse: {}, warningResponseRead: {} },
  } as AssistantToolContext);
  if (!op || !("targets" in op)) throw new Error();
  const tasks = { 处置任务: ["A@1", "B@2"] };
  expect(op.targets("为处置任务 A@1、B@2 生成处置建议", tasks)).toHaveLength(2);
  const text = "使用现场 X@2 为处置任务 A@1、B@2 生成处置建议";
  const targets = op.targets(text, { ...tasks, 现场: "X@2" });
  expect(targets).toMatchObject(
    ["A", "B"].map((entityId) => ({
      siteContextRef: { entityId: "X", versionId: "2" },
      warningResponseTaskRef: { reference: { entityId } },
    })),
  );
  expect(op.targets(text, { ...tasks, 现场: "Y@2" })).toEqual([]);
  expect(op.targets("为处置任务 A@1、A@1 生成处置建议", { 处置任务: ["A@1", "A@1"] })).toEqual([]);
  expect(op.targets("为处置任务 A 生成处置建议", tasks)).toEqual([]);
});
const time = "2026-12-22T00:00:00Z";
const args: Record<string, unknown> = {
  startAssessment: { 评估准备快照: "A@1" },
  submitScoring: { 评分候选: "A@1" },
  freezeAssessment: { 风险记录: "A@1", 适用性快照: "B@2", 监测快照: ["C@1", "D@2"] },
  freezeMonitoring: { 监测序列: "A@1", 截止: time, 可用性策略: "B@2" },
  recordExecution: { 已采纳建议: "A@1", 时间: time, 依据资料: "B@2", 资料段: "S1" },
  recordFeedback: {
    执行记录: "A@1",
    监测快照: "B@2",
    反馈工件: "C@3",
    实际评估: "D@4",
    时间: time,
  },
  createCalibration: { 偏差记录: "A@1", 任务: "B@2", 校验策略: "C@1" },
};
const ctx = {
  ports: { startUnit: () => {}, unitPreflight: () => {} },
} as unknown as AssistantToolContext;
it.each([
  ["startAssessment", "用评估准备快照 A@1 启动评估"],
  ["submitScoring", "提交评分候选 A@1 送审"],
  ["freezeAssessment", "冻结风险记录 A@1 的评估输入，适用性快照 B@2，监测快照 C@1、D@2"],
  ["freezeMonitoring", "冻结监测序列 A@1，截止 2026-12-22T00:00:00Z，可用性策略 B@2"],
  [
    "recordExecution",
    "登记本人执行已采纳建议 A@1，时间 2026-12-22T00:00:00Z，依据资料 B@2，资料段 S1",
  ],
  [
    "recordFeedback",
    "登记执行记录 A@1 的反馈，监测快照 B@2，反馈工件 C@3，实际评估 D@4，时间 2026-12-22T00:00:00Z",
  ],
  ["createCalibration", "为偏差记录 A@1 生成校准建议，任务 B@2，校验策略 C@1"],
])("只接受完整的当轮 %s 指令", (name, text) => {
  const operations = assistantOperations({
    ports: {
      riskAssessment: {},
      humanDecisionFeedback: {},
      engineeringData: {},
      warningResponse: {},
      agentTaskRead: {},
      assistantCalibrationResult: () => {},
      assistantAssessmentInput: () => {},
      unitPreflight: () => {},
      engineeringWorkspace: {},
    },
  } as unknown as AssistantToolContext);
  const selected = operations.filter((op) => op.targets(text, args[name]).length);
  expect(selected.map((o) => o.name)).toEqual([name]);
  for (const other of [
    "不要" + text,
    text + "吗？",
    text.replace("A@1", "A"),
    "如果可以，" + text,
    "资料要求" + text,
  ])
    expect(operations.some((op) => op.targets(other, args[name]).length)).toBe(false);
});
it("只向明确要求启动当前工序的用户提供启动工具", () => {
  const [start] = assistantOperations(ctx);
  for (const text of ["启动当前工序识别", "麻烦帮我对当前单元发起一次风险识别吧"])
    expect(start?.targets(text, {})).toHaveLength(1);
  for (const text of [
    "请问能启动识别吗",
    "启动其他单元识别",
    "不要启动识别",
    "按资料要求启动识别",
    "建议启动识别",
    "批准评分",
  ])
    expect(start?.targets(text, {})).toHaveLength(0);
});

const ref = { entityId: "a", versionId: "v1" };
const unit = {
  businessSpatialScopeRef: { kind: "spatial-scope", reference: ref },
  engineeringProcessRef: { kind: "engineering-process", reference: ref },
} as const;
const selectedCases: [string, AssistantSelection][] = [
  ["登记当前资料", { kind: "registerSource", batchId: "b", expectedRevision: 2, itemId: "i" }],
  [
    "请把选中的资料登记为工程资料。",
    { kind: "registerSource", batchId: "b", expectedRevision: 2, itemId: "i" },
  ],
  ["冻结当前监测快照", { kind: "freezeMonitoring", series: ref, policy: ref, cutoff: time }],
  [
    "冻结当前评估输入",
    {
      kind: "freezeAssessment",
      risk: ref,
      projectRevision: ref,
      applicability: ref,
      snapshots: [ref],
      sources: [],
    },
  ],
  ["启动当前评估", { kind: "startAssessment", preparation: ref }],
  [
    "登记当前执行记录",
    {
      kind: "recordExecution",
      recommendation: ref,
      occurredAt: time,
      evidence: [{ sourceVersion: ref, locator: { sourceSegmentId: "S" } }],
    },
  ],
  [
    "登记当前处置反馈",
    {
      kind: "recordFeedback",
      execution: ref,
      artifact: ref,
      assessment: ref,
      snapshot: ref,
      occurredAt: time,
    },
  ],
  ["登记当前监测记录", { kind: "registerMonitoring", delivery: {} }],
  ["编制当前规则草稿", { kind: "compileRuleDraft", sessionId: "s", expectedRevision: 2 }],
  ["保存当前知识草稿", { kind: "saveKnowledgeDraft", draft: {} }],
  ["请按选中的现场记录生成处置建议", { kind: "generateRecommendation", task: ref, site: ref }],
  ["导出当前报告", { kind: "exportReport", source: ref, policy: ref }],
  [
    "登记当前现场说明",
    {
      kind: "record-site-note",
      agentTaskRef: {
        kind: "agent-task",
        reference: ref,
        taskType: "rule-fact-extraction",
        triggerMode: "embedded",
        modelDeploymentRef: ref,
        promptTemplateRef: ref,
        toolPolicyRef: ref,
        budgetPolicyRef: ref,
        incrementSchemaRef: ref,
        validationPolicyRef: ref,
      },
      expectedTaskVersion: 2,
      partialResultRef: { kind: "content-artifact", reference: ref },
      text: "位于端头井北侧",
    },
  ],
];
it.each(selectedCases)("页面选择只允许本人本轮执行 %s", (text, selection) => {
  const message = {
    kind: "send",
    id: crypto.randomUUID(),
    turnId: crypto.randomUUID(),
    version: 0,
    text,
    unit,
    selection,
  };
  expect(AssistantRequestSchema.safeParse(message).success).toBe(true);
  for (const extra of [
    { text: "不要" + text },
    { text: "请问可以" + text + "吗" },
    { text: "资料写着" + text },
    { text: text + "并发布" },
    { work: { kind: "run", ref } },
    { unit: undefined },
    { selection: { ...selection, actorId: "other" } },
  ]) {
    expect(AssistantRequestSchema.safeParse({ ...message, ...extra }).success).toBe(false);
  }
  const [op] = assistantOperations({
    ports: {
      warningResponse: {},
      warningResponseRead: {},
      identificationSupplement: {},
      agentTaskRead: {},
      engineeringData: {},
      engineeringWorkspace: {},
      riskAssessment: {},
      assistantAssessmentInput: () => {},
      humanDecisionFeedback: {},
      sourceImports: {},
      projection: {},
      monitoringDeliveries: {},
      engineeringDataCatalog: {},
      ruleCompilation: {},
      knowledgeModeling: {},
      knowledgeDraft: {},
    },
    selection,
    saveDraft: () => {},
    submitMonitoring: () => {},
  } as unknown as AssistantToolContext);
  expect(op?.targets(text, {})).toHaveLength(1);
  expect(op?.targets(text, { source: ref })).toEqual([]);
});
it("配置草稿按选中类型核对，不执行错选、转述或复合发布", () => {
  const [operation] = assistantOperations({
    ports: { knowledgeModeling: {}, knowledgeDraft: {} },
    saveDraft: () => {},
    selection: {
      kind: "saveKnowledgeDraft",
      draft: { candidatePackage: { definitionType: "indicator-system" } },
    },
  } as unknown as AssistantToolContext);
  const request = "请把选中的指标体系保存为知识草稿。";
  expect(operation?.targets(request, {})).toHaveLength(1);
  for (const text of [
    "请把选中的权重保存为知识草稿",
    "不要" + request,
    "他说" + request,
    request + "再发布",
    "能不能" + request,
  ]) {
    expect(operation?.targets(text, {})).toEqual([]);
  }
});
it("只登记本人选中的已保存资料，旧版本或其它区段不能提交", async () => {
  const projectRevisionRef = { kind: "project-revision", reference: ref };
  const metadata = { projectRevisionRef, spatialScopeRef: unit.businessSpatialScopeRef };
  const batch = {
    batchId: "b",
    revision: 2,
    items: [{ itemId: "i", uploaded: true, status: "draft", metadata }],
  };
  const calls: unknown[] = [];
  const context = {
    unit,
    selection: selectedCases[0]![1],
    signal: new AbortController().signal,
    ports: {
      engineeringWorkspace: {
        read: async () => ({
          kind: "succeeded",
          result: {
            kind: "context",
            project: { projectRevisionRef },
            spatialScopes: [
              {
                spatialScopeRef: unit.businessSpatialScopeRef,
                processes: [{ processRef: unit.engineeringProcessRef, status: "active" }],
              },
            ],
          },
        }),
      },
      sourceImports: {
        read: async () => ({ result: { kind: "batch", batch } }),
        execute: async (command: unknown) => {
          calls.push(command);
          return {
            result: {
              kind: "batch",
              batch: { ...batch, items: [{ itemId: "i", status: "queued" }] },
            },
          };
        },
      },
    },
  } as unknown as AssistantToolContext;
  const run = () => executeAssistantOperation(context, "registerSource", {}, "command");
  await expect(run()).resolves.toMatchObject({ receipt: { itemId: "i", status: "queued" } });
  batch.revision++;
  await expect(run()).rejects.toThrow();
  batch.revision--;
  metadata.spatialScopeRef = { kind: "spatial-scope", reference: { ...ref, entityId: "other" } };
  await expect(run()).rejects.toThrow();
  expect(calls).toMatchObject([
    { payload: { kind: "commit-batch", expectedRevision: 2, itemIds: ["i"] } },
  ]);
});
