import {
  RuleCompilationCommandResultV1Schema,
  RuleCompilationCommandV1Schema,
  RuleCompilationQueryV1Schema,
  RuleCompilationResultV1Schema,
  type RuleCompilationCommandResultV1,
  type RuleCompilationCommandV1,
  type RuleCompilationQueryV1,
  type RuleCompilationResultV1,
} from "@riskflow/contracts/project-rules";
import { getRaw, nextCommandId, postRaw } from "./client";

const ruleCompilationPath = (projectId: string): string =>
  `/api/v1/projects/${encodeURIComponent(projectId)}/rule-compilation`;

export const prepareRuleCompilation = (
  projectId: string,
  action: RuleCompilationCommandV1["action"],
): RuleCompilationCommandV1 => {
  const commandId = nextCommandId(projectId, "rule-compilation");
  return RuleCompilationCommandV1Schema.parse({
    schemaVersion: "1",
    commandId,
    idempotencyKey: commandId,
    issuedAt: new Date().toISOString(),
    action,
  });
};

export const sendRuleCompilation = async (
  projectId: string,
  command: RuleCompilationCommandV1,
  signal?: AbortSignal,
): Promise<RuleCompilationCommandResultV1> =>
  RuleCompilationCommandResultV1Schema.parse(
    await postRaw({
      path: ruleCompilationPath(projectId),
      body: RuleCompilationCommandV1Schema.parse(command),
      ...(signal ? { signal } : {}),
    }),
  );

export const readRuleCompilation = async (
  projectId: string,
  query: RuleCompilationQueryV1,
  signal?: AbortSignal,
): Promise<RuleCompilationResultV1> => {
  const params = new URLSearchParams({
    query: JSON.stringify(RuleCompilationQueryV1Schema.parse(query)),
  });
  return RuleCompilationResultV1Schema.parse(
    await getRaw({
      path: `${ruleCompilationPath(projectId)}?${params.toString()}`,
      ...(signal ? { signal } : {}),
    }),
  );
};
