import { isDeepStrictEqual } from "node:util";

import { RuleRuntimeFactCandidateV1Schema } from "@riskflow/contracts/project-rules";
import {
  AgentRuntimeError,
  agentRequestTokenLimits,
  makeAgentError,
} from "@riskflow/core/agent-runtime";
import {
  RuleRuntimeFactReadActionV1Schema,
  type RuleFactExtractionPolicyV1,
} from "@riskflow/core/project-rules";
import type { createRuleFactExtractionTaskPortV1 } from "@riskflow/adapters/project-rules";
import type { AgentRuntimeRunnerOptionsV1 } from "../agent-runtime/runner.js";
import { defaultPrompt } from "../workflows/rule-fact-extraction/prompt.js";

export const createRuleFactExtractionModelStepsV1 = (
  policy: RuleFactExtractionPolicyV1,
  port: ReturnType<typeof createRuleFactExtractionTaskPortV1>,
): Pick<
  AgentRuntimeRunnerOptionsV1,
  "renderModelStep" | "interpretModelStep" | "readToolObservation"
> => ({
  readToolObservation: port.readObservation,
  async renderModelStep(task) {
    const { manifestRef, manifest } = await port.loadManifest(task);
    return {
      messages: [
        {
          role: "system",
          content: defaultPrompt,
        },
        {
          role: "user",
          content: JSON.stringify({
            manifestRef,
            inputSnapshotRef: manifest.inputSnapshotRef,
            projectId: manifest.projectId,
            requiredInputCount: manifest.requirements.length,
          }),
        },
      ],
      maxOutputTokens: agentRequestTokenLimits(task).maxOutputTokens,
    };
  },
  async interpretModelStep(response, task) {
    const action = RuleRuntimeFactReadActionV1Schema.safeParse(response.value);
    if (action.success)
      return {
        kind: "tool-request",
        toolRef:
          action.data.kind === "read-rule-fact-requirements"
            ? policy.catalogToolRef
            : policy.sourceToolRef,
        toolInput: action.data,
      };
    const parsed = RuleRuntimeFactCandidateV1Schema.safeParse(response.value);
    const invalid = (reasonCode: string, retryable: boolean): never => {
      throw new AgentRuntimeError(
        makeAgentError({
          code: "AGENT_VALIDATION_REJECTED",
          category: "validation",
          retryable,
          reasonCode,
          stage: "worker.rule-facts.output",
          taskRef: task.envelope.agentTaskRef,
          actionId: response.invocationId,
        }),
      );
    };
    if (!parsed.success) return invalid("model-output-schema-invalid", true);
    const candidate = parsed.data;
    if (candidate.candidateVersion !== (task.state.latestCandidateVersion ?? 0) + 1)
      return invalid("candidate-version-mismatch", true);
    if (!isDeepStrictEqual(candidate.manifestRef, task.envelope.frozenInputRef))
      return invalid("source-outside-frozen-input", false);
    const recorded = await port.persistCandidate(candidate, task, response.rawResponseRef);
    return {
      kind: "completed",
      candidate: recorded,
      candidatePayload: candidate,
      increment: candidate,
    };
  },
});
