import { createRuleFactExtractionTaskPortV1 } from "@riskflow/adapters/project-rules";
import {
  createRuleFactExtractionTaskDefinition,
  type RuleFactExtractionPolicyV1,
} from "@riskflow/core/project-rules";
import type { AgentTaskBudgetPolicyV2 } from "@riskflow/core/agent-runtime";
import { createRuleFactExtractionModelStepsV1 } from "./fact-runtime.js";

export const createRuleFactExtractionCompositionV1 = (
  options: Parameters<typeof createRuleFactExtractionTaskPortV1>[0] & {
    readonly policy: RuleFactExtractionPolicyV1 & {
      readonly budgetPolicy: AgentTaskBudgetPolicyV2;
    };
  },
) => {
  const port = createRuleFactExtractionTaskPortV1(options);
  return {
    facts: port,
    definition: createRuleFactExtractionTaskDefinition(options.policy, port),
    ...createRuleFactExtractionModelStepsV1(options.policy, port),
  };
};
