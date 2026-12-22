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
