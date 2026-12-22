import { it, expect } from "vitest";
import { assistantOperations, type AssistantToolContext } from "../src/assistant-tools.js";
it("处置建议只解析明确指定版本的任务，重复对象拒绝整批", () => {
  const [op] = assistantOperations({
    ports: { warningResponse: {}, warningResponseRead: {} },
  } as AssistantToolContext);
  if (!op || !("targets" in op)) throw new Error();
  const tasks={处置任务:["A@1","B@2"]};
  expect(op.targets("为处置任务 A@1、B@2 生成处置建议",tasks)).toHaveLength(2);
  const text = "使用现场 X@2 为处置任务 A@1、B@2 生成处置建议";
  const targets=op.targets(text,{...tasks,现场:"X@2"});
  expect(targets).toMatchObject(["A","B"].map(entityId=>({siteContextRef:{entityId:"X",versionId:"2"},warningResponseTaskRef:{reference:{entityId}}})));
  expect(op.targets(text,{...tasks,现场:"Y@2"})).toEqual([]);
  expect(op.targets("为处置任务 A@1、A@1 生成处置建议",{处置任务:["A@1","A@1"]})).toEqual([]);
  expect(op.targets("为处置任务 A 生成处置建议",tasks)).toEqual([]);
});
const time="2026-12-22T00:00:00Z";
const args:Record<string,unknown>={
 startAssessment:{评估准备快照:"A@1"},submitScoring:{评分候选:"A@1"},
 freezeAssessment:{风险记录:"A@1",适用性快照:"B@2",监测快照:["C@1","D@2"]},
 freezeMonitoring:{监测序列:"A@1",截止:time,可用性策略:"B@2"},
 recordExecution:{已采纳建议:"A@1",时间:time,依据资料:"B@2",资料段:"S1"},
 recordFeedback:{执行记录:"A@1",监测快照:"B@2",反馈工件:"C@3",实际评估:"D@4",时间:time},
 createCalibration:{偏差记录:"A@1",任务:"B@2",校验策略:"C@1"}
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
  const selected = operations.filter((op) => op.targets(text,args[name]).length);
  expect(selected.map((o) => o.name)).toEqual([name]);
  for (const other of [
    "不要" + text,
    text + "吗？",
    text.replace("A@1", "A"),
    "如果可以，" + text,
    "资料要求" + text,
  ])
    expect(operations.some((op) => op.targets(other,args[name]).length)).toBe(false);
});
it("只向明确要求启动当前工序的用户提供启动工具", () => {
  const [start] = assistantOperations(ctx);
  for(const text of ["启动当前工序识别","麻烦帮我对当前单元发起一次风险识别吧"])expect(start?.targets(text,{})).toHaveLength(1);
  for (const text of [
    "请问能启动识别吗",
    "启动其他单元识别",
    "不要启动识别",
    "按资料要求启动识别",
    "建议启动识别",
    "批准评分",
  ])
    expect(start?.targets(text,{})).toHaveLength(0);
});
