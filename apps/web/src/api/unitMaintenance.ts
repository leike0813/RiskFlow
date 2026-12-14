import {
  EngineeringWorkspaceReadSuccessV1Schema,
  type EngineeringWorkspaceReadPayloadV1,
  type EngineeringWorkspaceReadSuccessV1,
} from "@riskflow/contracts/engineering-workspace";
import type { EvaluationUnitRefV1, SpatialScopeRefV1 } from "@riskflow/contracts/common";
import {
  UnitMaintenanceResultV1Schema,
  type UnitBindingRevisionV1,
} from "@riskflow/contracts/ports";

import {
  clientError,
  nextCommandId,
  nextQueryId,
  prepareCommand,
  postRaw,
  sendPreparedCommand,
  unwrapQueryResult,
  type PreparedCommandV1,
} from "./client.js";

type BindingSource = Extract<
  EngineeringWorkspaceReadPayloadV1,
  { kind: "unit-bindings" }
>["source"];
type BindingKind = UnitBindingRevisionV1["kind"];

const unwrap = (value: unknown): EngineeringWorkspaceReadSuccessV1 => {
  const parsed = EngineeringWorkspaceReadSuccessV1Schema.safeParse(unwrapQueryResult(value));
  if (!parsed.success) throw clientError("TERMINAL_FAILURE");
  return parsed.data;
};

/** 只读取给定精确对象的现行绑定；不合并候选，也不接受技术标识自由输入。 */
export const readUnitBindings = async (
  projectId: string,
  source: BindingSource,
  signal?: AbortSignal,
  afterBindingId?: string,
): Promise<{ readonly items: readonly UnitBindingRevisionV1[]; readonly nextCursor?: string }> => {
  const response = await postRaw({
    path: `/api/v1/projects/${encodeURIComponent(projectId)}/engineering-workspace/queries`,
    body: {
      queryId: nextQueryId(projectId, "unit-bindings-read"),
      requestedAt: new Date().toISOString(),
      payload: {
        kind: "unit-bindings",
        source,
        pageSize: 50,
        ...(afterBindingId === undefined ? {} : { afterBindingId }),
      },
    },
    ...(signal === undefined ? {} : { signal }),
  });
  const result = unwrap(response);
  if (result.kind !== "unit-bindings") throw clientError("TERMINAL_FAILURE");
  return {
    items: result.items,
    ...(result.nextBindingId === undefined ? {} : { nextCursor: result.nextBindingId }),
  };
};

export const readEngineeringProcessKinds = async (
  projectId: string,
  signal?: AbortSignal,
  afterSubjectKey?: string,
): Promise<{
  readonly items: Extract<EngineeringWorkspaceReadSuccessV1, { kind: "process-kinds" }>["items"];
  readonly nextCursor?: string;
}> => {
  const response = await postRaw({
    path: `/api/v1/projects/${encodeURIComponent(projectId)}/engineering-workspace/queries`,
    body: {
      queryId: nextQueryId(projectId, "process-kinds-read"),
      requestedAt: new Date().toISOString(),
      payload: {
        kind: "process-kinds",
        pageSize: 50,
        ...(afterSubjectKey === undefined ? {} : { afterSubjectKey }),
      },
    },
    ...(signal === undefined ? {} : { signal }),
  });
  const result = unwrap(response);
  if (result.kind !== "process-kinds") throw clientError("TERMINAL_FAILURE");
  return {
    items: result.items,
    ...(result.nextSubjectKey === undefined ? {} : { nextCursor: result.nextSubjectKey }),
  };
};

export const prepareUnitBinding = (input: {
  readonly projectId: string;
  readonly accessScope?: SpatialScopeRefV1;
  readonly kind: BindingKind;
  readonly payload: Record<string, unknown>;
  readonly unit?: EvaluationUnitRefV1;
}): PreparedCommandV1 =>
  prepareCommand({
    projectId: input.projectId,
    branch: `engineering-data.${input.kind}`,
    spatialScopeRefs: input.accessScope ? [input.accessScope] : [],
    payload: input.payload,
    ...(input.unit === undefined ? {} : { unit: input.unit }),
    ...(input.kind === "bind-segment"
      ? { sourceVersionRefs: [input.payload.sourceVersionRef] }
      : {}),
    commandId: nextCommandId(input.projectId, input.kind),
  });

export const prepareUnitProcessMaintenance = (input: {
  readonly projectId: string;
  readonly accessScope: SpatialScopeRefV1;
  readonly payload: Record<string, unknown>;
}): PreparedCommandV1 =>
  prepareCommand({
    projectId: input.projectId,
    branch: "engineering-data.maintain-process",
    spatialScopeRefs: [input.accessScope],
    payload: input.payload,
    commandId: nextCommandId(input.projectId, "maintain-process"),
  });

const sendUnitMaintenance = async (
  request: PreparedCommandV1,
  expected: "binding" | "process",
): Promise<void> => {
  const result = UnitMaintenanceResultV1Schema.safeParse(await sendPreparedCommand(request));
  if (result.success && result.data.kind === "failed")
    throw clientError(result.data.error.code, result.data.error.retryable);
  if (!result.success || result.data.kind !== "succeeded" || result.data.result.kind !== expected)
    throw clientError("TERMINAL_FAILURE");
};

export const sendUnitBinding = (request: PreparedCommandV1): Promise<void> =>
  sendUnitMaintenance(request, "binding");
export const sendUnitProcessMaintenance = (request: PreparedCommandV1): Promise<void> =>
  sendUnitMaintenance(request, "process");
