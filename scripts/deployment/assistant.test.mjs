import { it, expect } from "vitest";
import { readAssistantPrompt } from "./composition/workflows.mjs";
import { createAssistantRunReader } from "./composition/assistant-read.mjs";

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
