import type { ContractReferenceV1 } from "@riskflow/contracts/ports";

import { safeHttpErrorOf } from "../quality/QualityPage";
import type { CommandConfirmationResultV1 } from "./confirmation";

export type BatchItem = Extract<
  CommandConfirmationResultV1,
  { kind: "batch-result" }
>["items"][number];

export const submitCommandBatch = async <
  T extends { readonly envelope: { readonly commandId: string } },
>(
  requests: readonly T[],
  results: Map<string, BatchItem>,
  send: (request: T) => Promise<ContractReferenceV1>,
): Promise<Extract<CommandConfirmationResultV1, { kind: "batch-result" }>> => {
  for (const request of requests) {
    const { commandId } = request.envelope;
    const previous = results.get(commandId)?.outcome;
    if (previous && (previous.kind === "succeeded" || !previous.error.retryable)) continue;
    try {
      const resultRef = await send(request);
      results.set(commandId, {
        commandId,
        outcome: { kind: "succeeded", result: { kind: "reference", resultRef } },
      });
    } catch (error) {
      results.set(commandId, {
        commandId,
        outcome: { kind: "failed", error: safeHttpErrorOf(error) },
      });
    }
  }
  return { kind: "batch-result", items: [...results.values()] };
};
