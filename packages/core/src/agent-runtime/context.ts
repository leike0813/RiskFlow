import type { ModelMessageV1 } from "../model/schema.js";
import { AgentRuntimeError, makeAgentError } from "./runtime.js";

export interface AgentContextEntry {
  sequence: number;
  turnNumber: number;
  loopNumber: number;
  message: ModelMessageV1;
  summary?: ModelMessageV1;
  required: boolean;
}

export const projectAgentContext = (input: {
  entries: readonly AgentContextEntry[];
  maxInputTokens: number;
  maxInputBytes: number;
  maxMessages: number;
  countTokens: (messages: readonly ModelMessageV1[]) => number;
  highWatermark: number;
  targetWatermark: number;
  recentLoopsToKeep: number;
}): {
  messages: ModelMessageV1[];
  entries: AgentContextEntry[];
  projected: boolean;
  throughSequence: number;
} => {
  const bytes = (messages: readonly ModelMessageV1[]) =>
    new TextEncoder().encode(JSON.stringify(messages)).byteLength;
  const fits = (messages: readonly ModelMessageV1[], fraction: number) =>
    messages.length <= Math.floor(input.maxMessages * fraction) &&
    bytes(messages) <= Math.floor(input.maxInputBytes * fraction) &&
    input.countTokens(messages) <= Math.floor(input.maxInputTokens * fraction);
  const messages = input.entries.map((e) => e.message);
  const throughSequence = input.entries.reduce((max, entry) => Math.max(max, entry.sequence), 0);
  if (fits(messages, input.highWatermark))
    return { messages, entries: [...input.entries], projected: false, throughSequence };
  const loops = [
    ...new Set(
      input.entries.filter((e) => e.loopNumber > 0).map((e) => `${e.turnNumber}:${e.loopNumber}`),
    ),
  ];
  const retained = new Set(loops.slice(-input.recentLoopsToKeep));
  let entries = [...input.entries];
  for (let index = 0; index < entries.length; index++) {
    if (
      fits(
        entries.map((entry) => entry.message),
        input.targetWatermark,
      )
    )
      break;
    const entry = entries[index]!;
    if (
      !entry.required &&
      !retained.has(`${entry.turnNumber}:${entry.loopNumber}`) &&
      entry.summary !== undefined
    )
      entries[index] = { ...entry, message: entry.summary };
  }
  const old = entries.filter(
    (e) =>
      !e.required && !retained.has(`${e.turnNumber}:${e.loopNumber}`) && e.summary !== undefined,
  );
  if (old.length > 1) {
    const summaries = old.flatMap((entry) => {
      try {
        const prior = JSON.parse(entry.message.content) as { earlierInteractions?: string[] };
        if (Array.isArray(prior.earlierInteractions)) return prior.earlierInteractions;
      } catch {
        /* 普通消息正文仍按原文保留。 */
      }
      return [entry.message.content];
    });
    const summary: ModelMessageV1 = {
      role: "user",
      content: JSON.stringify({ earlierInteractions: summaries }),
    };
    const first = old[0]!;
    const summarized = new Set(old.map((e) => e.sequence));
    entries = entries.flatMap((entry) =>
      entry.sequence === first.sequence
        ? [{ ...first, message: summary, summary }]
        : summarized.has(entry.sequence)
          ? []
          : [entry],
    );
  }
  const projection = entries.map((entry) => entry.message);
  if (!fits(projection, 1))
    throw new AgentRuntimeError(
      makeAgentError({
        code: "AGENT_MODEL_FAILURE",
        category: "model",
        retryable: false,
        stage: "worker.context-projection",
      }),
    );
  // 必要证据和完整交互优先于整理目标，不截断无法重新取得的正文。
  return { messages: projection, entries, projected: true, throughSequence };
};
