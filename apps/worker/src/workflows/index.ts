import {
  WorkflowPackageDescriptorV1Schema,
  WorkflowPackageIdV1Schema,
  type WorkflowPackageDescriptorV1,
  type WorkflowPackageConfigurationV1,
  type WorkflowPackageIdV1,
} from "@riskflow/contracts/workflows";
import type { AgentTaskTypeV1, WorkflowPortV1 } from "@riskflow/contracts/ports";
import type { TransactionContextV1 } from "@riskflow/core/persistence";
import type { AgentRuntimeRunnerOptionsV1 } from "../agent-runtime/runner.js";
import type { RiskFlowGraphPortsV1 } from "../risk-flow/graph.js";

import { graphDefinition as assessment } from "./assessment/graph-definition.js";
import { graphDefinition as identification } from "./identification/graph-definition.js";
import { graphDefinition as riskFlow } from "./risk-flow/graph-definition.js";
import { graphDefinition as ruleCompilation } from "./rule-compilation/graph-definition.js";
import { defaultPrompt as scoringPrompt } from "./assessment-scoring/prompt.js";
import { defaultPrompt as calibrationPrompt } from "./calibration-suggestion/prompt.js";
import { defaultPrompt as cleaningPrompt } from "./data-cleaning/prompt.js";
import { defaultPrompt as authoringPrompt } from "./knowledge-authoring/prompt.js";
import { defaultPrompt as rulePrompt } from "./project-rule-compilation/prompt.js";
import { defaultPrompt as responsePrompt } from "./response-recommendation/prompt.js";
import {
  defaultPrompt as retrievalPrompt,
  defaultPromptV1 as retrievalPromptV1,
} from "./retrieval-review/prompt.js";
import {
  defaultPrompt as candidatePrompt,
  defaultPromptV1 as candidatePromptV1,
} from "./risk-candidate-generation/prompt.js";
import { defaultPrompt as ruleFactPrompt } from "./rule-fact-extraction/prompt.js";
import { defaultPrompt as sourcePrompt } from "./source-ingestion/prompt.js";

const graphPackages = [
  { id: "risk-flow", title: "风险识别与评估", definition: riskFlow },
  { id: "identification", title: "风险识别", definition: identification },
  { id: "assessment", title: "风险评估", definition: assessment },
  { id: "rule-compilation", title: "工程规则编制流程", definition: ruleCompilation },
] as const;

import { defaultPrompt as assistantPrompt } from "./assistant-dialog/prompt.js";
const modelPackages = {
  "assistant-dialog": { title: "工程助手", prompt: assistantPrompt },
  "data-cleaning": { title: "资料清洗", prompt: cleaningPrompt },
  "knowledge-authoring": { title: "知识编制", prompt: authoringPrompt },
  "retrieval-review": { title: "检索审阅", prompt: retrievalPrompt },
  "response-recommendation": { title: "处置建议", prompt: responsePrompt },
  "calibration-suggestion": { title: "校准建议", prompt: calibrationPrompt },
  "assessment-scoring": { title: "辅助评分", prompt: scoringPrompt },
  "source-ingestion": { title: "资料摄取", prompt: sourcePrompt },
  "project-rule-compilation": { title: "工程规则编制", prompt: rulePrompt },
  "rule-fact-extraction": { title: "规则事实提取", prompt: ruleFactPrompt },
  "risk-candidate-generation": { title: "风险候选生成", prompt: candidatePrompt },
} satisfies Record<
  AgentTaskTypeV1 | "risk-candidate-generation" | "assistant-dialog",
  { title: string; prompt: string }
>;

const boundedStages = [
  { id: "frozen-input", label: "读取冻结输入" },
  { id: "model", label: "生成候选或提出资料读取" },
  { id: "tool", label: "读取授权资料" },
  { id: "validate", label: "校验候选" },
  { id: "result", label: "收口并登记结果" },
];
const boundedEdges = [
  { from: "frozen-input", to: "model" },
  { from: "model", to: "tool", condition: "读工具动作" },
  { from: "tool", to: "model" },
  { from: "model", to: "validate", condition: "返回候选" },
  { from: "validate", to: "model", condition: "可修复且有剩余额度" },
  { from: "validate", to: "result" },
];
const candidateStages = boundedStages.filter((stage) => stage.id !== "tool");

type ParameterLimits = WorkflowPackageDescriptorV1["parameterLimits"];
// 按发布顺序追加，数组首项对应已冻结的 default-1。
export const previousWorkflowDefaults: Partial<
  Record<WorkflowPackageIdV1, readonly WorkflowPackageConfigurationV1[]>
> = {
  "retrieval-review": [{ prompts: { system: retrievalPromptV1 }, parameters: {} }],
  "risk-candidate-generation": [{ prompts: { system: candidatePromptV1 }, parameters: {} }],
};
export const workflowPackageDescriptorsV1 = (
  limits: Partial<Record<WorkflowPackageIdV1, ParameterLimits>> = {},
): readonly WorkflowPackageDescriptorV1[] => {
  const raw = [
    ...graphPackages.map(({ id, title, definition }) => ({
      id,
      title,
      kind: "graph",
      stages: definition.stages,
      edges: definition.edges,
      defaultConfiguration: { prompts: {}, parameters: {} },
    })),
    ...Object.entries(modelPackages).map(([id, { title, prompt }]) => {
      const candidate = id === "risk-candidate-generation" || id === "assistant-dialog";
      return {
        id,
        title,
        kind: candidate ? "model" : "agent",
        stages: candidate ? candidateStages : boundedStages,
        edges: candidate
          ? boundedEdges.filter(
              ({ from, to }) =>
                (from !== "tool" && to !== "tool" && from !== "validate") || to === "result",
            )
          : boundedEdges,
        defaultConfiguration: { prompts: { system: prompt }, parameters: {} },
      };
    }),
  ];
  return raw.map((descriptor) => {
    const id = WorkflowPackageIdV1Schema.parse(descriptor.id);
    return WorkflowPackageDescriptorV1Schema.parse({
      ...descriptor,
      codeVersion: String((previousWorkflowDefaults[id]?.length ?? 0) + 1),
      parameterLimits: limits[id] ?? {},
    });
  });
};

export const defaultWorkflowPromptV1 = (id: keyof typeof modelPackages): string =>
  modelPackages[id].prompt;

type AgentModelSteps = Required<
  Pick<AgentRuntimeRunnerOptionsV1, "renderModelStep" | "interpretModelStep">
>;

type GraphEntries = {
  "risk-flow": WorkflowPortV1;
  "rule-compilation": WorkflowPortV1;
  identification: RiskFlowGraphPortsV1["identificationRuntime"];
  assessment: RiskFlowGraphPortsV1["assessmentRuntime"];
};

export type WorkflowPackageV1<Id extends keyof GraphEntries = keyof GraphEntries> = {
  readonly id: Id;
  readonly entry: GraphEntries[Id];
};

export class WorkflowHostV1 {
  readonly #graphs: Partial<GraphEntries> = {};

  register<Id extends keyof GraphEntries>({ id, entry }: WorkflowPackageV1<Id>): void {
    if (this.#graphs[id]) throw new TypeError("DUPLICATE_WORKFLOW_PACKAGE");
    this.#graphs[id] = entry;
  }

  graph<Id extends keyof GraphEntries>(id: Id): GraphEntries[Id] {
    const entry = this.#graphs[id];
    if (!entry) throw new TypeError("WORKFLOW_PACKAGE_NOT_REGISTERED");
    return entry;
  }
}

export type WorkflowBindingWriterV1 = (
  projectId: string,
  runId: string,
  parentRunId?: string,
  context?: TransactionContextV1,
) => Promise<unknown>;

export const registerWorkflowModelStepsV1 = (
  entries: Readonly<Partial<Record<AgentTaskTypeV1, AgentModelSteps>>>,
): AgentModelSteps => {
  const registered = new Map(Object.entries(entries));
  const stepFor = (taskType: AgentTaskTypeV1) => {
    const step = registered.get(taskType);
    if (!step) throw new TypeError("WORKFLOW_MODEL_STEP_NOT_REGISTERED");
    return step;
  };
  return {
    renderModelStep: (task, ...args) =>
      stepFor(task.envelope.taskType).renderModelStep(task, ...args),
    interpretModelStep: (result, task, ...args) =>
      stepFor(task.envelope.taskType).interpretModelStep(result, task, ...args),
  };
};
