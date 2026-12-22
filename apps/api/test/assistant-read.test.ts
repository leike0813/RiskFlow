import { it, expect, vi } from "vitest";
import {
  readAssistantWorkflow,
  readAssistantFacts,
  resolveAssistantTarget,
} from "../src/assistant-read.js";
import type { AssistantToolContext } from "../src/assistant-tools.js";
vi.mock("../src/assistant-tools.js", () => ({
  invokeAssistant: async () => ({
    summary: {
      agentTaskRef: {
        taskType: "assessment-scoring",
        reference: { entityId: "a", versionId: "1" },
      },
      parentRunRef: { reference: { entityId: "p", versionId: "1" } },
      status: "completed",
    },
  }),
}));
it("已完成子任务不得解锁等待中的根运行", async () => {
  const task = { entityId: "a", versionId: "1" };
  const ctx = {
    ports: {
      assistantRunReader: async () => ({
        runRef: { entityId: "r", versionId: "1" },
        terminal: false,
      }),
    },
  } as unknown as AssistantToolContext;
  expect((await readAssistantWorkflow(ctx, task)).terminal).toBe(false);
  await expect(readAssistantFacts(ctx, "workflow", task)).rejects.toThrow();
});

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
    .mockRejectedValueOnce(new Error("DENIED"));
  const ctx = {
    ports: { sourceDocuments: { read } },
    signal: new AbortController().signal,
  } as unknown as AssistantToolContext;
  expect(await resolveAssistantTarget(ctx, "materials", "概述《工程记录》")).toBeUndefined();
  expect(await resolveAssistantTarget(ctx, "materials", "概述《工程记录》")).toEqual(target);
  expect((await readAssistantFacts(ctx, "materials", undefined, target)).facts).toMatchObject({
    excerpt: "监测结果",
    sources: [sourceVersionRef, parseResultRef],
  });
  await expect(readAssistantFacts(ctx, "materials", undefined, target)).rejects.toThrow();
});
