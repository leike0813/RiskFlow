import { createAssistantStore } from "../../../packages/adapters/dist/postgres/index.js";
import { withDialogWait } from "./assistant-capacity.mjs";
import { readAssistantPrompt } from "./workflows.mjs";
export function createAssistantRuntime(host) {
  const { foundation, modelGateway, policies } = host;
  const { runtime, config, workflowGovernance } = foundation;
  return {
    store: createAssistantStore(runtime.pool),
    gateway: modelGateway,
    withWait: withDialogWait,
    prompt: (ref) => readAssistantPrompt(workflowGovernance, runtime.pool, ref),
    model(
      projectId,
      ref = policies.resolveProject(projectId).policies["identification-graph"].modelDeploymentRef,
    ) {
      const deployment = config.models.find(
        ({ config: { deploymentRef: r } }) =>
          r.entityId === ref.entityId && r.versionId === ref.versionId,
      )?.config;
      if (!deployment?.maxOutputTokens) throw new Error("ASSISTANT_MODEL_UNAVAILABLE");
      return {
        ref,
        timeoutMs: deployment.requestTimeoutMs,
        maxOutputTokens: deployment.maxOutputTokens,
      };
    },
  };
}
