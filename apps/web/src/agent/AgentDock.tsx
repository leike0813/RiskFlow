import { useContext, useMemo } from "react";
import type { AgentContributionV1 } from "../shell/dock/RightDock";
import { useAgentTaskOptional } from "./AgentTaskProvider";
import { AssistantDialog, Dialog } from "./AssistantDialog";
import "./AgentDock.css";
export function AgentDock() {
  return <AssistantDialog />;
}
export const useAgentDockContribution = (): AgentContributionV1 => {
  const tasks = useAgentTaskOptional();
  const focus = useContext(Dialog)?.focus;
  const available = tasks !== null;
  return useMemo(
    () =>
      available
        ? {
            kind: "ready",
            slot: () => <AgentDock />,
            ...(focus ? { focusKey: String(focus) } : {}),
          }
        : { kind: "unavailable" },
    [available, focus],
  );
};
