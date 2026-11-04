import { z } from "zod";
import { IdentifierSchema, IsoDateTimeSchema } from "../common/index.js";
import {
  EngineeringDataApplyResultV1Schema,
  ProjectRevisionRefV1Schema,
  SpatialScopeRefV1Schema,
} from "../ports/index.js";

export const SOURCE_FILE_MAX_BYTES_V1 = 10 * 1024 * 1024;
export const SOURCE_FILE_HTTP_MAX_BYTES_V1 = 14 * 1024 * 1024;
export const SOURCE_FILE_MEDIA_TYPES_V1 = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  csv: "text/csv",
  txt: "text/plain",
  md: "text/plain",
} as const;

const text = z.string().trim().min(1).max(200);
export const SourceFileUploadPayloadV1Schema = z
  .strictObject({
    projectRevisionRef: ProjectRevisionRefV1Schema,
    spatialScopeRef: SpatialScopeRefV1Schema,
    sourceItemName: text,
    sourceCategory: text,
    documentType: text,
    formedAt: IsoDateTimeSchema.optional(),
    sourceOrganization: text.optional(),
    externalVersion: z.string().trim().min(1).max(500).optional(),
    occurredAt: IsoDateTimeSchema,
    // eslint-disable-next-line no-control-regex -- 上传文件名不得包含控制字符或路径分隔符。
    fileName: text.refine((value) => !/[\x00-\x1f\x7f/\\]/u.test(value), "invalid file name"),
    mediaType: z.string().min(1).max(200),
    contentBase64: z
      .string()
      .min(4)
      .max(4 * Math.ceil(SOURCE_FILE_MAX_BYTES_V1 / 3)),
  })
  .superRefine((value, context) => {
    const extension = value.fileName.split(".").at(-1)?.toLowerCase();
    const mediaType =
      SOURCE_FILE_MEDIA_TYPES_V1[extension as keyof typeof SOURCE_FILE_MEDIA_TYPES_V1];
    if (mediaType === undefined || mediaType !== value.mediaType)
      context.addIssue({ code: "custom", path: ["mediaType"], message: "unsupported file type" });
    if (
      value.contentBase64.length % 4 !== 0 ||
      !/^[A-Za-z0-9+/]*={0,2}$/u.test(value.contentBase64)
    )
      context.addIssue({ code: "custom", path: ["contentBase64"], message: "invalid base64" });
  });
export type SourceFileUploadPayloadV1 = z.infer<typeof SourceFileUploadPayloadV1Schema>;

export const SourceFileUploadRequestV1Schema = z.strictObject({
  schemaVersion: z.literal("1"),
  commandId: IdentifierSchema,
  idempotencyKey: IdentifierSchema,
  issuedAt: IsoDateTimeSchema,
  payload: SourceFileUploadPayloadV1Schema,
});
export type SourceFileUploadRequestV1 = z.infer<typeof SourceFileUploadRequestV1Schema>;
export const SourceFileUploadResultV1Schema = EngineeringDataApplyResultV1Schema;
