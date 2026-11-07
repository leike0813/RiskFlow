import {
  MonitoringWorkspaceCommandV1Schema,
  MonitoringWorkspaceQueryV1Schema,
  MonitoringWorkspaceResultV1Schema,
  type MonitoringImportJobV1,
  type MonitoringImportRequestV1,
  type MonitoringPreparedImportRequestV1,
  type MonitoringWorkspaceCommandV1,
  type MonitoringWorkspaceQueryV1,
  type MonitoringWorkspaceResultV1,
} from "@riskflow/contracts/engineering-workspace";
import type { MonitoringBatchRefV1, MonitoringSeriesRefV1 } from "@riskflow/contracts/ports";

import { clientError, nextCommandId, nextQueryId, postRaw } from "./client";

type QueryPayload = MonitoringWorkspaceQueryV1["payload"];
type CommandPayload = MonitoringWorkspaceCommandV1["payload"];
type Result = MonitoringWorkspaceResultV1["result"];
type ResultOf<K extends Result["kind"]> = Extract<Result, { kind: K }>;

export type PreparedMonitoringWorkspaceCommandV1 = Readonly<{
  projectId: string;
  command: MonitoringWorkspaceCommandV1;
}>;

const workspacePath = (projectId: string, kind: "queries" | "commands"): string =>
  `/api/v1/projects/${encodeURIComponent(projectId)}/monitoring-workspace/${kind}`;

const drift = () => clientError("TERMINAL_FAILURE");
const parseResult = (body: unknown): MonitoringWorkspaceResultV1 => {
  const parsed = MonitoringWorkspaceResultV1Schema.safeParse(body);
  if (!parsed.success) throw drift();
  return parsed.data;
};

const read = async (
  projectId: string,
  payload: QueryPayload,
  signal?: AbortSignal,
): Promise<Result> => {
  const query = MonitoringWorkspaceQueryV1Schema.parse({
    queryId: nextQueryId(projectId, "monitoring-workspace"),
    requestedAt: new Date().toISOString(),
    payload,
  });
  return parseResult(
    await postRaw({
      path: workspacePath(projectId, "queries"),
      body: query,
      ...(signal === undefined ? {} : { signal }),
    }),
  ).result;
};

const expectKind = <K extends Result["kind"]>(result: Result, kind: K): ResultOf<K> => {
  if (result.kind !== kind) throw drift();
  return result as ResultOf<K>;
};

export const previewMonitoringImport = async (
  projectId: string,
  input: MonitoringImportRequestV1,
  signal?: AbortSignal,
): Promise<ResultOf<"preview">> =>
  expectKind(await read(projectId, { kind: "preview", input }, signal), "preview");

export const previewPreparedMonitoringImport = async (
  projectId: string,
  input: MonitoringPreparedImportRequestV1,
  signal?: AbortSignal,
): Promise<ResultOf<"preview">> =>
  expectKind(await read(projectId, { kind: "preview-prepared", input }, signal), "preview");

export const listMonitoringImportJobs = async (
  projectId: string,
  signal?: AbortSignal,
): Promise<ResultOf<"jobs">> => expectKind(await read(projectId, { kind: "jobs" }, signal), "jobs");

export const readMonitoringImportJob = async (
  projectId: string,
  jobId: string,
  signal?: AbortSignal,
): Promise<MonitoringImportJobV1> =>
  expectKind(await read(projectId, { kind: "job", jobId }, signal), "job").job;

export const listMonitoringPolicies = async (
  projectId: string,
  monitoringSeriesRef: MonitoringSeriesRefV1,
  signal?: AbortSignal,
): Promise<ResultOf<"policies">> =>
  expectKind(await read(projectId, { kind: "policies", monitoringSeriesRef }, signal), "policies");

export type MonitoringSamplePositionV1 = Readonly<{
  sampledAt: string;
  sampleVersionId: string;
}>;
export type MonitoringSampleView = ResultOf<"samples">["items"][number];

export const listMonitoringSamples = async (
  projectId: string,
  monitoringBatchRef: MonitoringBatchRefV1,
  after?: MonitoringSamplePositionV1,
  signal?: AbortSignal,
): Promise<ResultOf<"samples">> =>
  expectKind(
    await read(
      projectId,
      {
        kind: "samples",
        monitoringBatchRef,
        ...(after === undefined ? {} : { after }),
      },
      signal,
    ),
    "samples",
  );

export const prepareMonitoringWorkspaceCommand = (
  projectId: string,
  payload: CommandPayload,
  commandId?: string,
): PreparedMonitoringWorkspaceCommandV1 => {
  const id = commandId ?? nextCommandId(projectId, "monitoring-workspace");
  const command = MonitoringWorkspaceCommandV1Schema.parse({
    schemaVersion: "1",
    commandId: id,
    idempotencyKey: id,
    issuedAt: new Date().toISOString(),
    payload,
  });
  return Object.freeze({ projectId, command: Object.freeze(command) });
};

const IMPORT_JOB_UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

export const newMonitoringImportJobId = (): string => {
  const value = globalThis.crypto?.randomUUID?.();
  if (value === undefined) throw drift();
  return value;
};

export const prepareCommitMonitoringImportCommand = (
  projectId: string,
  input: MonitoringImportRequestV1,
  jobId: string = newMonitoringImportJobId(),
): PreparedMonitoringWorkspaceCommandV1 => {
  if (!IMPORT_JOB_UUID_RE.test(jobId)) throw clientError("CONTRACT_INVALID");
  return prepareMonitoringWorkspaceCommand(projectId, { kind: "commit-import", jobId, input });
};

export const prepareCommitPreparedMonitoringImportCommand = (
  projectId: string,
  input: MonitoringPreparedImportRequestV1,
  jobId: string = newMonitoringImportJobId(),
): PreparedMonitoringWorkspaceCommandV1 => {
  if (!IMPORT_JOB_UUID_RE.test(jobId)) throw clientError("CONTRACT_INVALID");
  return prepareMonitoringWorkspaceCommand(projectId, {
    kind: "commit-prepared-import",
    jobId,
    input,
  });
};

export const prepareRetryMonitoringImportCommand = (
  projectId: string,
  jobId: string,
): PreparedMonitoringWorkspaceCommandV1 =>
  prepareMonitoringWorkspaceCommand(projectId, { kind: "retry-import", jobId });

export const prepareRegisterMonitoringPolicyCommand = (
  projectId: string,
  monitoringSeriesRef: MonitoringSeriesRefV1,
  policyRef: { readonly entityId: string; readonly versionId: string },
  settings: Extract<CommandPayload, { kind: "register-policy" }>["settings"],
): PreparedMonitoringWorkspaceCommandV1 =>
  prepareMonitoringWorkspaceCommand(projectId, {
    kind: "register-policy",
    monitoringSeriesRef,
    policyRef,
    settings,
  });

export const prepareFreezeMonitoringSnapshotCommand = (
  projectId: string,
  monitoringSeriesRef: MonitoringSeriesRefV1,
  availabilityPolicyRef: { readonly entityId: string; readonly versionId: string },
  cutoff: string,
): PreparedMonitoringWorkspaceCommandV1 =>
  prepareMonitoringWorkspaceCommand(projectId, {
    kind: "freeze-snapshot",
    monitoringSeriesRef,
    availabilityPolicyRef,
    cutoff,
  });

export const sendMonitoringWorkspaceCommand = async (
  prepared: PreparedMonitoringWorkspaceCommandV1,
  signal?: AbortSignal,
): Promise<Result> =>
  parseResult(
    await postRaw({
      path: workspacePath(prepared.projectId, "commands"),
      body: prepared.command,
      ...(signal === undefined ? {} : { signal }),
    }),
  ).result;
