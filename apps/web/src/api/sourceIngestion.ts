import {
  SourceIngestionCommandV1Schema,
  SourceIngestionQueryV1Schema,
  SourceIngestionResultV1Schema,
  type SourceIngestionCommandV1,
  type SourceIngestionQueryV1,
  type SourceIngestionResultV1,
  type SourceIngestionWorkspaceV1,
} from "@riskflow/contracts/engineering-workspace";

import { clientError, nextCommandId, nextQueryId, postRaw } from "./client";

type QueryPayload = SourceIngestionQueryV1["payload"];
type CommandPayload = SourceIngestionCommandV1["payload"];
type Result = SourceIngestionResultV1["result"];
type ResultOf<K extends Result["kind"]> = Extract<Result, { kind: K }>;

export type PreparedSourceIngestionCommandV1 = Readonly<{
  projectId: string;
  command: SourceIngestionCommandV1;
}>;

const workspacePath = (projectId: string, kind: "queries" | "commands"): string =>
  `/api/v1/projects/${encodeURIComponent(projectId)}/source-ingestion/${kind}`;

const drift = () => clientError("TERMINAL_FAILURE");

const parseResult = (body: unknown): SourceIngestionResultV1 => {
  const parsed = SourceIngestionResultV1Schema.safeParse(body);
  if (!parsed.success) throw drift();
  return parsed.data;
};

const expectKind = <K extends Result["kind"]>(result: Result, kind: K): ResultOf<K> => {
  if (result.kind !== kind) throw drift();
  return result as ResultOf<K>;
};

const read = async (
  projectId: string,
  payload: QueryPayload,
  signal?: AbortSignal,
): Promise<Result> =>
  parseResult(
    await postRaw({
      path: workspacePath(projectId, "queries"),
      body: SourceIngestionQueryV1Schema.parse({
        queryId: nextQueryId(projectId, "source-ingestion"),
        requestedAt: new Date().toISOString(),
        payload,
      }),
      ...(signal === undefined ? {} : { signal }),
    }),
  ).result;

export const prepareSourceIngestionCommand = (
  projectId: string,
  payload: CommandPayload,
  commandId = nextCommandId(projectId, "source-ingestion"),
): PreparedSourceIngestionCommandV1 =>
  Object.freeze({
    projectId,
    command: Object.freeze(
      SourceIngestionCommandV1Schema.parse({
        schemaVersion: "1",
        commandId,
        idempotencyKey: commandId,
        issuedAt: new Date().toISOString(),
        payload,
      }),
    ),
  });

export const sendSourceIngestionCommand = async (
  prepared: PreparedSourceIngestionCommandV1,
  signal?: AbortSignal,
): Promise<Result> =>
  parseResult(
    await postRaw({
      path: workspacePath(prepared.projectId, "commands"),
      body: prepared.command,
      ...(signal === undefined ? {} : { signal }),
    }),
  ).result;

export const newSourceIngestionWorkspaceId = (): string => {
  const value = globalThis.crypto?.randomUUID?.();
  if (value === undefined) throw drift();
  return `source-ingestion-${value}`;
};

export const readSourceIngestionWorkspace = async (
  projectId: string,
  workspaceId: string,
  signal?: AbortSignal,
): Promise<SourceIngestionWorkspaceV1> =>
  expectKind(await read(projectId, { kind: "workspace", workspaceId }, signal), "workspace")
    .workspace;

export const listSourceIngestionWorkspaces = async (
  projectId: string,
  after?: string,
  signal?: AbortSignal,
): Promise<ResultOf<"list">> =>
  expectKind(
    await read(projectId, { kind: "list", ...(after === undefined ? {} : { after }) }, signal),
    "list",
  );

export type SourceIngestionPreviewView = ResultOf<"preview">;

export const previewSourceIngestionWorkspace = async (
  projectId: string,
  workspaceId: string,
  offset?: number,
  signal?: AbortSignal,
): Promise<SourceIngestionPreviewView> =>
  expectKind(
    await read(
      projectId,
      { kind: "preview", workspaceId, ...(offset === undefined ? {} : { offset }) },
      signal,
    ),
    "preview",
  );

export type SourceIngestionSliceView = ResultOf<"source-slice">;

export const readSourceIngestionSlice = async (
  projectId: string,
  workspaceId: string,
  sourceKey: string,
  tableId?: string,
  offset?: number,
  signal?: AbortSignal,
): Promise<SourceIngestionSliceView> =>
  expectKind(
    await read(
      projectId,
      {
        kind: "source-slice",
        workspaceId,
        sourceKey,
        ...(tableId === undefined ? {} : { tableId }),
        ...(offset === undefined ? {} : { offset }),
      },
      signal,
    ),
    "source-slice",
  );

export type SourceIngestionOriginalView = Readonly<{
  fileName: string;
  mediaType: string;
  byteLength: number;
  blob: Blob;
}>;

/** 服务端每页 256KiB，上限 10MiB；页数与偏移同时受控，避免无限拉取原件。 */
const ORIGINAL_PAGE_BYTES = 256 * 1024;
const ORIGINAL_MAX_BYTES = 10 * 1024 * 1024;
const ORIGINAL_MAX_PAGES = 40;

const decodeBase64 = (value: string): Uint8Array<ArrayBuffer> => {
  const binary = globalThis.atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
};

/**
 * 按 nextOffset 严格前进地读完一份原件。偏移不前进、页数超限或字节数与声明不符时
 * 直接失败，不把不完整原件当作可读结果。
 */
export const readSourceIngestionOriginal = async (
  projectId: string,
  workspaceId: string,
  sourceKey: string,
  signal?: AbortSignal,
): Promise<SourceIngestionOriginalView> => {
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;
  let fileName: string | undefined;
  let mediaType: string | undefined;
  let byteLength: number | undefined;
  for (let page = 0; page < ORIGINAL_MAX_PAGES; page += 1) {
    const value = expectKind(
      await read(projectId, { kind: "source-original", workspaceId, sourceKey, offset }, signal),
      "source-original",
    );
    if (fileName === undefined) {
      fileName = value.fileName;
      mediaType = value.mediaType;
      byteLength = value.byteLength;
    } else if (
      value.fileName !== fileName ||
      value.mediaType !== mediaType ||
      value.byteLength !== byteLength
    ) {
      throw drift();
    }
    if (byteLength > ORIGINAL_MAX_BYTES) throw drift();
    const bytes = decodeBase64(value.contentBase64);
    if (bytes.byteLength === 0 || bytes.byteLength > ORIGINAL_PAGE_BYTES) throw drift();
    if (offset + bytes.byteLength > ORIGINAL_MAX_BYTES) throw drift();
    chunks.push(bytes);
    offset += bytes.byteLength;
    if (value.nextOffset === undefined) {
      if (offset !== byteLength) throw drift();
      return {
        fileName,
        mediaType,
        byteLength,
        blob: new Blob(chunks, { type: mediaType }),
      };
    }
    if (value.nextOffset !== offset || value.nextOffset > byteLength) throw drift();
  }
  throw drift();
};
