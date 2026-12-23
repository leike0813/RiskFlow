import { appendWorkPage } from "../src/api/assistant";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { it, expect, vi } from "vitest";
import { AssistantDialog, AssistantProvider } from "../src/agent/AssistantDialog";
vi.mock("../src/api/session", () => ({ useSession: () => ({ metadata: null }) }));
vi.mock("../src/api/engineering", () => ({
  useEngineering: () => ({ state: { kind: "empty" } }),
  useCurrentUnit: () => undefined,
  useProjectPath: () => String,
}));
vi.mock("../src/agent/AgentTaskProvider", () => ({
  useAgentTaskOptional: () => ({ list: { items: [] } }),
}));
it.each([true, false])("发送资格控制输入区 %s", (canSend) => {
  const html = renderToStaticMarkup(
    <MemoryRouter>
      <AssistantProvider project="p" canSend={canSend}>
        <AssistantDialog />
      </AssistantProvider>
    </MemoryRouter>,
  );
  expect(html.match(/role="tab"/g)).toHaveLength(2);
  expect(html.includes("<textarea")).toBe(canSend);
});

it("关联任务和步骤可分别续读，旧工作或重复的响应不能修改当前记录", () => {
  const runRef = { entityId: "a", versionId: "v" };
  const first = {
    kind: "workflow" as const,
    runRef,
    terminal: true,
    work: { kind: "run" as const, ref: runRef },
    nextCursor: "events",
    nextTaskCursor: "tasks",
  };
  const next = {
    ...first,
    nextTaskCursor: undefined,
    tasks: [
      {
        taskRef: { entityId: "t", versionId: "1" },
        taskType: "data-cleaning",
        status: "completed",
        at: "2026-12-23T00:00:00.000Z",
      },
    ],
  };
  const merged = appendWorkPage(first, next, "tasks");
  expect(merged.tasks).toEqual(next.tasks);
  expect(merged.nextCursor).toBe("events");
  expect(appendWorkPage(merged, next, "tasks")).toEqual(merged);
  expect(
    appendWorkPage(first, { ...next, work: { kind: "standalone", ref: runRef } }, "tasks"),
  ).toEqual(first);
});
