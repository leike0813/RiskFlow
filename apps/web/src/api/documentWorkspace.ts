import {
  SourceImportCommandV1Schema,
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
