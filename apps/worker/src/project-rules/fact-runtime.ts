import { isDeepStrictEqual } from "node:util";

import {
  RuleRuntimeFactCandidateV1Schema,
  RuleRuntimeFactOperationV1Schema,
  RuleRuntimeFactSourceReadV1Schema,
  RuleRuntimeFactSourceV1Schema,
  type RuleRuntimeFactOperationV1,
  type RuleRuntimeFactSourceReadV1,
} from "@riskflow/contracts/project-rules";
import { z } from "@riskflow/core/model";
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

const sourceNumber = z.number().int().positive();
const [proposal, issue] = RuleRuntimeFactOperationV1Schema.options;
const numberedProposal = proposal.omit({ source: true }).extend({ sourceNumber });
const [textValue, numericValue, booleanValue] = proposal.shape.value.options;
const shortCandidate = RuleRuntimeFactCandidateV1Schema.pick({ candidateVersion: true }).extend({
  operations: z
    .array(
      z.union([
        numberedProposal.extend({ value: numericValue }),
        numberedProposal.omit({ unit: true }).extend({ value: z.union([textValue, booleanValue]) }),
        issue.omit({ evidence: true }).extend({ sourceNumbers: z.array(sourceNumber).max(128) }),
      ]),
    )
    .min(1)
    .max(10000),
});
const [requirements, readSource, listSources] = RuleRuntimeFactReadActionV1Schema.options;
const selectSource = readSource.omit({ source: true }).extend({
  catalogNumber: sourceNumber,
  sourceIndex: z.number().int().min(0).max(49),
});
const catalogPage = z.object({ sources: z.array(RuleRuntimeFactSourceV1Schema).max(50) });
const modelOutput = z.union([
  requirements,
  listSources,
  selectSource,
  readSource.extend({ source: RuleRuntimeFactSourceV1Schema.options[4] }),
  shortCandidate,
]);
type ReadSource = Pick<
  Exclude<RuleRuntimeFactSourceReadV1, { kind: "unavailable" }>,
  "source" | "evidence"
>;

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
            ...(task.budgetPolicy.schemaVersion === "1"
              ? { expectedCandidateVersion: (task.state.latestCandidateVersion ?? 0) + 1 }
              : {
                  candidateFormat:
                    "打开目录来源时提交 kind=read-rule-fact-source、requirementId、catalogNumber（该目录的 observationNumber）和 sourceIndex（本页从 0 起）。提交候选只填 candidateVersion 和 operations。事实用 sourceNumber，缺项用 sourceNumbers（无证据时为空数组）。取成功读取正文的 observationNumber，同一来源适用于多项时可以复用。仅数值使用声明中的单位；布尔和文本值省略 unit 字段。清单和完整证据由系统还原。",
                }),
          }),
        },
      ],
      maxOutputTokens: agentRequestTokenLimits(task).maxOutputTokens,
      ...(task.budgetPolicy.schemaVersion === "2" ? { outputSchema: modelOutput } : {}),
    };
  },
  async interpretModelStep(response, task, _definition, context) {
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
    const selected = selectSource.safeParse(response.value);
    if (task.budgetPolicy.schemaVersion === "2" && selected.success) {
      const { catalogNumber, requirementId, sourceIndex, kind } = selected.data;
      const call = context?.completedToolCalls?.[catalogNumber - 1];
      const listing = listSources.safeParse(call?.input);
      if (
        !call ||
        !isDeepStrictEqual(call.toolRef, policy.sourceToolRef) ||
        !listing.success ||
        listing.data.requirementId !== requirementId
      )
        return invalid("unknown-source-catalog", true);
      const page = catalogPage.safeParse(
        await port.readObservation(task, call.observationArtifactRef),
      );
      const source = page.success ? page.data.sources[sourceIndex] : undefined;
      if (!source) return invalid("unknown-source-index", true);
      return {
        kind: "tool-request",
        toolRef: policy.sourceToolRef,
        toolInput: { kind, requirementId, source },
      };
    }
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
    let value = response.value;
    if (task.budgetPolicy.schemaVersion === "2") {
      const output = shortCandidate.safeParse(value);
      if (!output.success) return invalid("model-output-schema-invalid", true);
      const reads = new Map<number, ReadSource>();
      const resolve = async (number: number) => {
        const saved = reads.get(number);
        if (saved) return saved;
        const call = context?.completedToolCalls?.[number - 1];
        const action = RuleRuntimeFactReadActionV1Schema.safeParse(call?.input);
        if (
          !call ||
          !isDeepStrictEqual(call.toolRef, policy.sourceToolRef) ||
          !action.success ||
          action.data.kind !== "read-rule-fact-source"
        )
          return invalid("unread-source-number", true);
        const observation = RuleRuntimeFactSourceReadV1Schema.safeParse(
          await port.readObservation(task, call.observationArtifactRef),
        );
        if (
          !observation.success ||
          observation.data.kind === "unavailable" ||
          !isDeepStrictEqual(observation.data.source, action.data.source)
        )
          return invalid("unread-source-number", true);
        const { source, evidence } = observation.data;
        const read = { source, evidence };
        reads.set(number, read);
        return read;
      };
      const operations: RuleRuntimeFactOperationV1[] = [];
      for (const operation of output.data.operations) {
        if (operation.operation === "propose-fact") {
          const { sourceNumber, ...fields } = operation;
          operations.push({ ...fields, source: (await resolve(sourceNumber)).source });
        } else {
          const { sourceNumbers, ...fields } = operation;
          const evidence = [];
          for (const number of new Set(sourceNumbers))
            evidence.push(...(await resolve(number)).evidence);
          operations.push({ ...fields, evidence });
        }
      }
      value = {
        schemaVersion: "1",
        candidateVersion: output.data.candidateVersion,
        manifestRef: task.envelope.frozenInputRef,
        operations,
      };
    }
    const parsed = RuleRuntimeFactCandidateV1Schema.safeParse(value);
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
