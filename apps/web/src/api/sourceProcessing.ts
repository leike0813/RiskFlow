import {
  SourceProcessingCommandResultV1Schema,
  SourceProcessingCommandV1Schema,
  SourceProcessingReadResultV1Schema,
  type SourceProcessingCommandResultV1,
  type SourceProcessingCommandV1,
  type SourceProcessingViewV1,
} from "@riskflow/contracts/engineering-workspace";
import {
  AgentTaskRefV1Schema,
  type AgentTaskRefV1,
  type ContractReferenceV1,
  type ModuleErrorV1,
  type SourceVersionRefV1,
} from "@riskflow/contracts/ports";

import { C09HttpError, clientError, nextCommandId, nextQueryId, postRaw } from "./client.js";
import type { HttpErrorCodeV1 } from "./errors.js";
import { makeSafeHttpError } from "./http.js";

const processingPath = (projectId: string, suffix: "queries" | "commands"): string =>
  `/api/v1/projects/${encodeURIComponent(projectId)}/source-processing/${suffix}`;

export const readSourceProcessing = async (
  projectId: string,
  sourceVersionRef: SourceVersionRefV1,
  signal?: AbortSignal,
  additionalSourceVersionRefs?: readonly SourceVersionRefV1[],
): Promise<SourceProcessingViewV1> => {
  const parsed = SourceProcessingReadResultV1Schema.safeParse(
    await postRaw({
      path: processingPath(projectId, "queries"),
      body: {
        queryId: nextQueryId(projectId, "engineering-data.source-processing-read"),
        requestedAt: new Date().toISOString(),
        payload: { sourceVersionRef, additionalSourceVersionRefs },
      },
      ...(signal === undefined ? {} : { signal }),
    }),
  );
  if (!parsed.success) throw clientError("TERMINAL_FAILURE");
  return parsed.data.result;
};

export type SourceProcessingCommandPayloadV1 = SourceProcessingCommandV1["payload"];

export type PreparedSourceProcessingCommandV1 = Readonly<{
  projectId: string;
  request: SourceProcessingCommandV1;
}>;

/** 在打开确认时固定命令、幂等键、时间与三项解析策略引用。 */
export const prepareSourceProcessingCommand = (input: {
  readonly projectId: string;
  readonly payload: SourceProcessingCommandPayloadV1;
  readonly commandId?: string;
}): PreparedSourceProcessingCommandV1 => {
  const commandId =
    input.commandId ??
    nextCommandId(input.projectId, `engineering-data.source-processing-${input.payload.kind}`);
  const parsed = SourceProcessingCommandV1Schema.safeParse({
    schemaVersion: "1",
    commandId,
    idempotencyKey: commandId,
    issuedAt: new Date().toISOString(),
    payload: input.payload,
  });
  if (!parsed.success) throw clientError("CONTRACT_INVALID");
  return Object.freeze({ projectId: input.projectId, request: Object.freeze(parsed.data) });
};

export const sendSourceProcessingCommand = async (
  prepared: PreparedSourceProcessingCommandV1,
  signal?: AbortSignal,
): Promise<SourceProcessingCommandResultV1> => {
  const parsed = SourceProcessingCommandResultV1Schema.safeParse(
    await postRaw({
      path: processingPath(prepared.projectId, "commands"),
      body: prepared.request,
      ...(signal === undefined ? {} : { signal }),
    }),
  );
  if (!parsed.success) throw clientError("TERMINAL_FAILURE");
  return parsed.data;
};

const moduleHttpCode = (code: ModuleErrorV1["code"]): HttpErrorCodeV1 => {
  if (code === "AUTHORIZATION_DENIED" || code === "ENTITY_NOT_FOUND") return "NOT_FOUND";
  return code;
};

const moduleReferences = (error: ModuleErrorV1): readonly ContractReferenceV1[] => {
  if (error.code === "BUSINESS_BLOCKED") return [error.blockerRef];
  if (error.code === "ENTITY_NOT_FOUND") return [error.targetRef];
  if (error.code === "STALE_VERSION")
    return error.currentRef === undefined ? [error.targetRef] : [error.targetRef, error.currentRef];
  if (error.code === "TRANSIENT_FAILURE" || error.code === "TERMINAL_FAILURE")
    return [error.diagnosticRef];
  return [];
};

/** 模块失败仍走原确认器的统一错误出口；只保留契约声明的可公开引用。 */
export const sourceProcessingCommandFailure = (error: ModuleErrorV1): C09HttpError =>
  new C09HttpError(
    makeSafeHttpError({
      requestId: "web-source-processing",
      code: moduleHttpCode(error.code),
      retryable: error.retryable,
      occurredAt: error.occurredAt,
      references: moduleReferences(error),
    }),
  );

/** 仅冻结 C15 已明确报告的未完成任务；其它业务失败不得被解释成任务已发起。 */
export const cleaningTaskFromCommandResult = (
  result: SourceProcessingCommandResultV1,
): AgentTaskRefV1 | undefined => {
  if (result.kind !== "failed") return undefined;
  const error = result.error;
  if (error.code !== "BUSINESS_BLOCKED" || error.blockerKind !== "data-cleaning-task-incomplete")
    return undefined;
  const parsed = AgentTaskRefV1Schema.safeParse(error.blockerRef);
  return parsed.success ? parsed.data : undefined;
};
