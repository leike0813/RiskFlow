import {
  SourceImportCommandV1Schema,
  SOURCE_IMPORT_LIMITS_V1,
  type MaterialImportCommandV1,
  type SourceImportItemV1,
  SourceImportResultV1Schema,
  SourceDocumentQueryV1Schema,
  SourceDocumentResultV1Schema,
  SourceImportQueryV1Schema,
  type SourceImportCommandV1,
  type SourceImportQueryV1,
  type SourceDocumentQueryV1,
} from "@riskflow/contracts/engineering-workspace";
import { postRaw, nextCommandId, nextQueryId } from "./client";

export const prepareSourceImport = (
  projectId: string,
  payload: SourceImportCommandV1["payload"],
): SourceImportCommandV1 => {
  const commandId = nextCommandId(projectId, "source-import");
  return SourceImportCommandV1Schema.parse({
    schemaVersion: "1",
    commandId,
    idempotencyKey: commandId,
    issuedAt: new Date().toISOString(),
    payload,
  });
};
export const sendSourceImport = async (projectId: string, command: SourceImportCommandV1) =>
  SourceImportResultV1Schema.parse(
    await postRaw({
      path: `/api/v1/projects/${encodeURIComponent(projectId)}/source-imports/commands`,
      body: command,
    }),
  );
export const readSourceImports = async (
  projectId: string,
  payload: SourceImportQueryV1["payload"],
  signal?: AbortSignal,
) =>
  SourceImportResultV1Schema.parse(
    await postRaw({
      path: `/api/v1/projects/${encodeURIComponent(projectId)}/source-imports/queries`,
      body: SourceImportQueryV1Schema.parse({
        queryId: nextQueryId(projectId, "source-import"),
        requestedAt: new Date().toISOString(),
        payload,
      }),
      ...(signal ? { signal } : {}),
    }),
  ).result;
export const readSourceDocument = async (
  projectId: string,
  payload: SourceDocumentQueryV1["payload"],
  signal?: AbortSignal,
) =>
  SourceDocumentResultV1Schema.parse(
    await postRaw({
      path: `/api/v1/projects/${encodeURIComponent(projectId)}/source-documents/queries`,
      body: SourceDocumentQueryV1Schema.parse({
        queryId: nextQueryId(projectId, "source-document"),
        requestedAt: new Date().toISOString(),
        payload,
      }),
      ...(signal ? { signal } : {}),
    }),
  ).result;

export const readUploadBase64 = async (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === "string"
        ? resolve(reader.result.slice(reader.result.indexOf(",") + 1))
        : reject(new Error("FILE_READ_FAILED"));
    reader.onerror = () => reject(new Error("FILE_READ_FAILED"));
    reader.readAsDataURL(file);
  });

export type RecoveryPairV1 = Readonly<{
  itemId: string;
  fileName: string;
  byteLength: number;
  file: File;
}>;

type RecoveryMatchV1 = Readonly<{
  pairs: readonly RecoveryPairV1[];
  unmatchedFiles: readonly File[];
  remainingItemIds: readonly string[];
}>;

/** Recovery matches only the frozen name and byte length, never a newly generated item id. */
export function matchRecoveryFiles(
  items: readonly Pick<
    SourceImportItemV1,
    "itemId" | "fileName" | "byteLength" | "status" | "uploaded"
  >[],
  files: readonly File[],
): RecoveryMatchV1 {
  const available = new Map<
    string,
    Pick<SourceImportItemV1, "itemId" | "fileName" | "byteLength" | "status" | "uploaded">[]
  >();
  for (const item of items) {
    if (item.status !== "draft" || item.uploaded) continue;
    const key = `${item.fileName}\u0000${item.byteLength}`;
    const queue = available.get(key) ?? [];
    queue.push(item);
    available.set(key, queue);
  }
  const pairs: RecoveryPairV1[] = [];
  const unmatchedFiles: File[] = [];
  for (const file of files) {
    const queue = available.get(`${file.name}\u0000${file.size}`);
    const item = queue?.shift();
    if (item === undefined) {
      unmatchedFiles.push(file);
      continue;
    }
    pairs.push({ itemId: item.itemId, fileName: item.fileName, byteLength: item.byteLength, file });
  }
  return {
    pairs,
    unmatchedFiles,
    remainingItemIds: [...available.values()].flatMap((queue) => queue.map((item) => item.itemId)),
  };
}

/** One failed file is recorded and the same worker continues with its remaining queue. */
export async function uploadStagedFiles(
  commands: readonly (SourceImportCommandV1 | MaterialImportCommandV1)[],
  files: readonly File[],
  send: (
    command: Omit<SourceImportCommandV1, "payload"> & {
      payload: Extract<SourceImportCommandV1["payload"], { kind: "stage-file" }>;
    },
  ) => Promise<unknown>,
  read: (file: File) => Promise<string>,
): Promise<readonly string[]> {
  const uploads = commands.flatMap((command, index) =>
    command.payload.kind === "stage-file" && files[index] !== undefined
      ? [{ command, file: files[index]! }]
      : [],
  );
  const failed: string[] = [];
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < uploads.length) {
      const upload = uploads[next++];
      if (upload === undefined) return;
      try {
        const contentBase64 = await read(upload.file);
        if (upload.command.payload.kind !== "stage-file") return;
        await send({
          ...upload.command,
          payload: {
            kind: "stage-file",
            batchId: upload.command.payload.batchId,
            itemId: upload.command.payload.itemId,
            contentBase64,
          },
        });
      } catch {
        if (upload.command.payload.kind === "stage-file")
          failed.push(upload.command.payload.itemId);
      }
    }
  };
  await Promise.all(
    Array.from({ length: SOURCE_IMPORT_LIMITS_V1.uploadConcurrency }, () => worker()),
  );
  return failed;
}
