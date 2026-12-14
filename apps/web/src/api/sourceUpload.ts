import {
  SOURCE_FILE_MAX_BYTES_V1,
  SOURCE_FILE_MEDIA_TYPES_V1,
  SourceFileUploadPayloadV1Schema,
  SourceFileUploadRequestV1Schema,
  SourceFileUploadResultV1Schema,
  type SourceFileUploadPayloadV1,
} from "@riskflow/contracts/engineering-workspace";
import type { EngineeringDataApplySuccessV1 } from "@riskflow/contracts/ports";

import { clientError, nextCommandId, postRaw } from "./client.js";

type SourceFileUploadMetadataV1 = Omit<SourceFileUploadPayloadV1, "contentBase64">;
export type SourceFileUploadDraftV1 = Omit<SourceFileUploadMetadataV1, "fileName" | "mediaType">;

export type PreparedSourceFileUploadV1 = Readonly<{
  projectId: string;
  file: File;
  request: Readonly<{
    schemaVersion: "1";
    commandId: string;
    idempotencyKey: string;
    issuedAt: string;
    payload: Readonly<SourceFileUploadMetadataV1>;
  }>;
}>;

export const SOURCE_FILE_ACCEPT_V1 = Object.keys(SOURCE_FILE_MEDIA_TYPES_V1)
  .map((extension) => `.${extension}`)
  .join(",");

export const sourceFileMediaTypeV1 = (fileName: string): string | undefined => {
  const extension = /\.([^.]+)$/u.exec(fileName)?.[1]?.toLowerCase();
  if (extension === undefined) return undefined;
  return SOURCE_FILE_MEDIA_TYPES_V1[extension as keyof typeof SOURCE_FILE_MEDIA_TYPES_V1];
};

export const importFailureMessage = (code: string, stage: "登记" | "解析"): string => {
  switch (code) {
    case "AUTHORIZATION_DENIED":
    case "ARTIFACT_ACCESS_DENIED":
      return `无法${stage}，请联系管理员核对资料权限。`;
    case "STALE_VERSION":
      return `${stage}时资料或区段已更新，请刷新后核对。`;
    case "CONFIGURATION_DRIFT":
      return "解析配置已变更，请联系管理员核对。";
    default:
      return `${stage}未完成，请重试。若仍失败，请联系管理员。`;
  }
};

/** 选择阶段只核对名称和大小；内容在用户确认后由提交函数读取。 */
export const sourceFileIssueV1 = (file: File): string | undefined => {
  if (file.name.length > 200) return "文件名不能超过 200 个字符。";
  if (file.size === 0) return "文件不能为空。";
  if (file.size > SOURCE_FILE_MAX_BYTES_V1) return "文件不能超过 10 MiB。";
  if (sourceFileMediaTypeV1(file.name) === undefined)
    return "仅支持 PDF、PNG、JPEG、DOCX、XLSX、CSV、TXT 与 MD 文件。";
  return undefined;
};

const freezeMetadata = (payload: SourceFileUploadMetadataV1): SourceFileUploadMetadataV1 =>
  Object.freeze({
    projectRevisionRef: payload.projectRevisionRef,
    spatialScopeRef: payload.spatialScopeRef,
    sourceItemName: payload.sourceItemName,
    sourceCategory: payload.sourceCategory,
    documentType: payload.documentType,
    occurredAt: payload.occurredAt,
    fileName: payload.fileName,
    mediaType: payload.mediaType,
    ...(payload.formedAt === undefined ? {} : { formedAt: payload.formedAt }),
    ...(payload.sourceOrganization === undefined
      ? {}
      : { sourceOrganization: payload.sourceOrganization }),
    ...(payload.externalVersion === undefined ? {} : { externalVersion: payload.externalVersion }),
  });

/** 打开确认时冻结文件引用与全部业务元数据；不读取文件内容。 */
export const prepareSourceFileUpload = (input: {
  readonly projectId: string;
  readonly file: File;
  readonly draft: SourceFileUploadDraftV1;
  readonly commandId?: string;
}): PreparedSourceFileUploadV1 => {
  const fileIssue = sourceFileIssueV1(input.file);
  const mediaType = sourceFileMediaTypeV1(input.file.name);
  if (fileIssue !== undefined || mediaType === undefined) throw clientError("CONTRACT_INVALID");
  const commandId =
    input.commandId ?? nextCommandId(input.projectId, "engineering-data.register-source-delivery");
  const metadata = {
    ...input.draft,
    fileName: input.file.name,
    mediaType,
  };
  const parsed = SourceFileUploadPayloadV1Schema.safeParse({ ...metadata, contentBase64: "AA==" });
  if (!parsed.success) throw clientError("CONTRACT_INVALID");
  return Object.freeze({
    projectId: input.projectId,
    file: input.file,
    request: Object.freeze({
      schemaVersion: "1" as const,
      commandId,
      idempotencyKey: commandId,
      issuedAt: new Date().toISOString(),
      payload: freezeMetadata(metadata),
    }),
  });
};

const readFileBase64 = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(clientError("TRANSIENT_FAILURE", true));
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        reject(clientError("TERMINAL_FAILURE"));
        return;
      }
      const separator = reader.result.indexOf(",");
      if (separator < 0) {
        reject(clientError("TERMINAL_FAILURE"));
        return;
      }
      resolve(reader.result.slice(separator + 1));
    };
    reader.readAsDataURL(file);
  });

/** 唯一上传客户端：提交时读取冻结 File，并复用既有 postRaw 错误与 Cookie 语义。 */
export const sendSourceFileUpload = async (
  prepared: PreparedSourceFileUploadV1,
  signal?: AbortSignal,
): Promise<Extract<EngineeringDataApplySuccessV1, { kind: "register-source-delivery" }>> => {
  const fileIssue = sourceFileIssueV1(prepared.file);
  if (fileIssue !== undefined) throw clientError("CONTRACT_INVALID");
  const request = SourceFileUploadRequestV1Schema.safeParse({
    ...prepared.request,
    payload: {
      ...prepared.request.payload,
      contentBase64: await readFileBase64(prepared.file),
    },
  });
  if (!request.success) throw clientError("CONTRACT_INVALID");
  const parsed = SourceFileUploadResultV1Schema.safeParse(
    await postRaw({
      path: `/api/v1/projects/${encodeURIComponent(prepared.projectId)}/source-files`,
      body: request.data,
      ...(signal === undefined ? {} : { signal }),
    }),
  );
  if (!parsed.success) throw clientError("TERMINAL_FAILURE");
  if (parsed.data.kind === "failed")
    throw clientError(parsed.data.error.code, parsed.data.error.retryable);
  if (parsed.data.kind !== "succeeded") throw clientError("TERMINAL_FAILURE");
  if (parsed.data.result.kind !== "register-source-delivery") throw clientError("TERMINAL_FAILURE");
  return parsed.data.result;
};
