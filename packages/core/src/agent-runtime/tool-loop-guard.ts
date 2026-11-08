import { canonicalJson } from "../persistence/index.js";
import type { AgentHarnessPolicyV1, AgentToolLoopGuardStateV1 } from "./schema.js";

export type AgentToolLoopDecision = {
  state: AgentToolLoopGuardStateV1;
  disposition: "continue" | "nudge" | "stop";
};

/** 调用方先解析业务输入，仅去掉宿主信封，业务时间和分页游标保持。 */
export const agentToolCallIdentity = (tool: unknown, businessInput: unknown): string =>
  canonicalJson({ tool, input: businessInput });

export const observeAgentToolInteraction = (
  previous: AgentToolLoopGuardStateV1,
  interaction: AgentToolLoopGuardStateV1["interactions"][number],
  policy: AgentHarnessPolicyV1,
): AgentToolLoopDecision => {
  const interactions = [...previous.interactions, interaction].slice(-policy.toolHistoryWindow);
  const same = (a: typeof interaction, b: typeof interaction) =>
    a.call === b.call && a.observation === b.observation && a.error === b.error;
  let count = 0;
  for (let i = interactions.length - 1; i >= 0; i--) {
    if (!same(interactions[i]!, interaction)) break;
    count++;
  }
  let pattern: string | undefined;
  if (
    count >=
    (interaction.error ? policy.repeatedErrorNudgeThreshold : policy.repeatedObservationThreshold)
  )
    pattern = canonicalJson([interaction]);
  for (const period of [2, 3]) {
    if (pattern !== undefined) break;
    const size = period * policy.cycleRepetitions;
    if (interactions.length < size) continue;
    const tail = interactions.slice(-size);
    if (
      new Set(tail.slice(0, period).map((item) => item.call)).size > 1 &&
      tail.every((item, i) => same(item, tail[i % period]!))
    )
      pattern = canonicalJson(tail.slice(-period));
  }
  const state: AgentToolLoopGuardStateV1 = { interactions };
  if (pattern === undefined) return { state, disposition: "continue" };
  state.nudgedPattern = pattern;
  if (
    (previous.nudgedPattern !== undefined && previous.nudgedPattern === pattern) ||
    (interaction.error && count >= policy.repeatedErrorStopThreshold)
  )
    return { state, disposition: "stop" };
  return { state, disposition: "nudge" };
};

export const repeatsNudgedToolCall = (state: AgentToolLoopGuardStateV1, call: string): boolean => {
  if (state.nudgedPattern === undefined) return false;
  const pattern = JSON.parse(state.nudgedPattern) as Array<{ call: string }>;
  return pattern.some((item) => item.call === call);
};
