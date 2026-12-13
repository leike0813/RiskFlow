import {
  KnowledgeGovernanceResultV1Schema,
  SystemKnowledgeGovernanceCommandResultV1Schema,
  SystemKnowledgeGovernanceCommandV1Schema,
  type KnowledgeGovernanceResultV1,
  type SystemKnowledgeGovernanceCommandV1,
} from "@riskflow/contracts/ports";
import { nextCommandId, postRaw } from "./client.js";

const SYSTEM_KNOWLEDGE_COMMANDS_PATH = "/api/v1/operations/knowledge/commands";

/** Prepare a system scoped governance command with its idempotency identity fixed. */
export const prepareSystemKnowledgeGovernanceCommand = (
  action: SystemKnowledgeGovernanceCommandV1["action"],
): SystemKnowledgeGovernanceCommandV1 => {
  const commandId = nextCommandId("system", "knowledge-governance");
  return SystemKnowledgeGovernanceCommandV1Schema.parse({
    schemaVersion: "1",
    commandId,
    idempotencyKey: commandId,
    issuedAt: new Date().toISOString(),
    scope: "system",
    action,
  });
};

/** Submit the frozen command through the system administration route. */
export const sendSystemKnowledgeGovernanceCommand = async (
  command: SystemKnowledgeGovernanceCommandV1,
  signal?: AbortSignal,
): Promise<KnowledgeGovernanceResultV1> => {
  const request = SystemKnowledgeGovernanceCommandV1Schema.parse(command);
  const result = KnowledgeGovernanceResultV1Schema.parse(
    await postRaw({
      path: SYSTEM_KNOWLEDGE_COMMANDS_PATH,
      body: request,
      ...(signal === undefined ? {} : { signal }),
    }),
  );
  return SystemKnowledgeGovernanceCommandResultV1Schema.parse({
    command: request,
    result,
  }).result;
};
