import { it, expect } from "vitest";
import { readAssistantPrompt } from "./composition/workflows.mjs";
import {
  createAssistantDirectory,
  createAssistantRunReader,
} from "./composition/assistant-read.mjs";

it("同阶段从等待任务转为等待审批时保留两个事件", async () => {
  const ref = { entityId: "run", versionId: "1" };
  const rows = ["approval", "agent-task", "agent-task"].map((waiting_kind, i) => ({
    root: ref,
    kind: "wait",
    stage: "assessment",
    waiting_kind,
    recorded_at: 3000 - i * 1000,
  }));
  const pool = {
    query: async () => ({ rows: [...rows], rowCount: 0 }),
  };
  const run = await createAssistantRunReader(pool)("project", ref, ref, "member");
  expect(run.steps.map((step) => step.waitingKind)).toEqual(["agent-task", "approval"]);
});

it("父运行已因评估失败终止时不再提示继续", async () => {
  const work = { kind: "run", ref: { entityId: "assessment", versionId: "1" } };
  const results = [
    [
      {
        ...work,
        created_at: new Date(),
        entry_mode: "assess",
        result_kind: "run-state",
        stage: "result-summary",
      },
    ],
    [],
    [{ kind: "failure", stage: "result-summary", recorded_at: new Date() }],
  ];
  const directory = createAssistantDirectory({
    query: async () => ({ rows: results.shift() ?? [] }),
  });
  expect(await directory("project", "member", { work }, "scope")).toMatchObject({
    items: [{ status: "failed" }],
    steps: [{ kind: "failure", summary: expect.any(String) }],
  });
});
it("发布新提示不替换会话已冻结的版本", async () => {
  const ref = { entityId: "assistant-dialog", versionId: "1" };
  const governance = {
    exact: async (r) => ({
      workflowId: r.entityId,
      configuration: { prompts: { system: r.versionId } },
    }),
  };
  const pool = {
    query: async () => ({ rows: [{ release: { releaseRef: { ...ref, versionId: "2" } } }] }),
  };
  expect((await readAssistantPrompt(governance, pool, ref)).prompt).toBe("1");
  expect((await readAssistantPrompt(governance, pool)).prompt).toBe("2");
});

it("待本人回应的规则事实任务在工作与关联任务中均为等待", async () => {
  const ref = { entityId: "extract", versionId: "1" };
  const work = { kind: "run", ref };
  const taskType = "rule-fact-extraction";
  const status = "waiting-user-confirmation";
  const at = new Date();
  const factTask = { reference: ref, taskType };
  const results = [
    [{ ...work, created_at: at, entry_mode: "identify-and-assess", result_kind: "waiting" }],
    [{ taskRef: ref, taskType, factTask, status, at }],
  ];
  const directory = createAssistantDirectory({
    query: async () => ({ rows: results.shift() ?? [] }),
  });
  const result = await directory("project", "member", { work }, "scope");
  expect(result).toMatchObject({
    items: [{ status: "waiting" }],
    tasks: [{ status: "waiting" }],
    factTask,
  });
});
