import {
  Annotation,
  END,
  START,
  StateGraph,
  interrupt,
  type BaseCheckpointSaver,
  type LangGraphRunnableConfig,
} from "@langchain/langgraph";
import type { AgentTaskRefV1, ProjectRuleDraftRefV1 } from "@riskflow/contracts/ports";
import type { WorkflowRunRefV1 } from "@riskflow/contracts/ports";
import type { VersionReference } from "@riskflow/contracts/common";

const state = Annotation.Root({
  threadId: Annotation<string>(),
  runRef: Annotation<WorkflowRunRefV1>(),
  graphVersion: Annotation<VersionReference>(),
  stage: Annotation<"prepare" | "authoring" | "finalize">(),
  taskRef: Annotation<AgentTaskRefV1 | undefined>(),
  resultRef: Annotation<ProjectRuleDraftRefV1 | undefined>(),
});

/** 节点只调用领域端口；模型、工具和修正循环由同一 C08 任务负责。 */
export const createProjectRuleCompilationGraph = (options: {
  checkpointer: BaseCheckpointSaver;
  prepare(config: LangGraphRunnableConfig): Promise<AgentTaskRefV1>;
  authoring(
    taskRef: AgentTaskRefV1,
    config: LangGraphRunnableConfig,
  ): Promise<
    | { kind: "waiting" }
    | { kind: "failed" }
    | { kind: "completed"; draftRef: ProjectRuleDraftRefV1 }
  >;
  finalize(
    draftRef: ProjectRuleDraftRefV1,
    taskRef: AgentTaskRefV1,
    config: LangGraphRunnableConfig,
  ): Promise<void>;
}) =>
  new StateGraph(state)
    .addNode("prepare-input", async (_value, config) => ({
      stage: "authoring" as const,
      taskRef: await options.prepare(config),
    }))
    .addNode("compile", async (value, config) => {
      if (!value.taskRef) throw new TypeError("RULE_COMPILATION_TASK_MISSING");
      const result = await options.authoring(value.taskRef, config);
      if (result.kind === "failed") return { stage: "finalize" as const };
      if (result.kind === "waiting") {
        interrupt({ kind: "agent-task", agentTaskRef: value.taskRef });
        // 恢复后在同一节点重新读取 C08 事实，不在图中重跑或重建任务。
        const resumed = await options.authoring(value.taskRef, config);
        if (resumed.kind === "failed") return { stage: "finalize" as const };
        if (resumed.kind !== "completed") throw new TypeError("RULE_COMPILATION_TASK_NOT_READY");
        return { stage: "finalize" as const, resultRef: resumed.draftRef };
      }
      return { stage: "finalize" as const, resultRef: result.draftRef };
    })
    .addNode("record-draft", async (value, config) => {
      if (!value.taskRef) throw new TypeError("RULE_COMPILATION_DRAFT_MISSING");
      if (!value.resultRef) return { stage: "finalize" as const };
      await options.finalize(value.resultRef, value.taskRef, config);
      return { stage: "finalize" as const };
    })
    .addEdge(START, "prepare-input")
    .addEdge("prepare-input", "compile")
    .addEdge("compile", "record-draft")
    .addEdge("record-draft", END)
    .compile({ checkpointer: options.checkpointer });
