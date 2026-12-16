import { z } from "zod";
import {
  IdentifierSchema,
  IsoDateTimeSchema,
  MaterialParseResultRefV1Schema,
  MaterialOriginalRefV1Schema,
} from "../common/index.js";
import {
  SourceVersionRefV1Schema,
  ContentArtifactRefV1Schema,
  SourceIngestionWorkspaceRefV1Schema,
  KnowledgeReleaseRefV1Schema,
  SourceOriginalInfoV1Schema,
} from "../ports/index.js";
import { SourceWorkspaceMetadataV1Schema } from "./source-metadata.js";
import {
  MaterialMetadataInputV1Schema,
  MaterialItemV1Schema,
  MaterialOriginalV1Schema,
  MaterialMetadataRevisionV1Schema,
  MaterialParseResultV1Schema,
  MaterialPlacementV1Schema,
  MaterialPublicationV1Schema,
} from "../materials/index.js";
export {
  SourceWorkspaceMetadataV1Schema,
  type SourceWorkspaceMetadataV1,
} from "./source-metadata.js";
import {
  SOURCE_FILE_MAX_BYTES_V1,
  SOURCE_FILE_MEDIA_TYPES_V1,
  SourceFileUploadPayloadV1Schema,
} from "./source-upload.js";

export const SOURCE_IMPORT_LIMITS_V1 = {
  maxFiles: 50,
  maxBatchBytes: 100 * 1024 * 1024,
  maxFileBytes: SOURCE_FILE_MAX_BYTES_V1,
  uploadConcurrency: 2,
  processingConcurrency: 1,
} as const;
const text = z.string().trim().min(1).max(500);
export const SourceImportStatusV1Schema = z.enum([
  "draft",
  "queued",
  "registering",
  "parsing",
  "succeeded",
  "failed",
  "discarded",
]);
export const SourceImportItemV1Schema = z.strictObject({
  itemId: IdentifierSchema,
  fileName: SourceFileUploadPayloadV1Schema.shape.fileName,
  mediaType: SourceFileUploadPayloadV1Schema.shape.mediaType,
  byteLength: z.number().int().nonnegative().max(SOURCE_FILE_MAX_BYTES_V1),
  metadata: SourceWorkspaceMetadataV1Schema,
  status: SourceImportStatusV1Schema,
  uploaded: z.boolean(),
  parseStatus: z.enum(["queued", "running", "succeeded", "failed"]).optional(),
  parsedBodyRef: ContentArtifactRefV1Schema.optional(),
  ingestionRef: SourceIngestionWorkspaceRefV1Schema.optional(),
  sourceVersionRef: SourceVersionRefV1Schema.optional(),
  error: z.strictObject({ code: text, message: text.optional() }).optional(),
});
export type SourceImportItemV1 = z.infer<typeof SourceImportItemV1Schema>;
export const SourceImportBatchV1Schema = z.strictObject({
  batchId: IdentifierSchema,
  revision: z.number().int().positive(),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
  items: z.array(SourceImportItemV1Schema).max(SOURCE_IMPORT_LIMITS_V1.maxFiles),
});
export type SourceImportBatchV1 = z.infer<typeof SourceImportBatchV1Schema>;
const batchTarget = { batchId: IdentifierSchema, expectedRevision: z.number().int().positive() };
const itemIds = z.array(IdentifierSchema).min(1).max(50);
const importFile = SourceImportItemV1Schema.pick({
  itemId: true,
  fileName: true,
  mediaType: true,
  byteLength: true,
})
  .extend({ byteLength: z.number().int().positive().max(SOURCE_FILE_MAX_BYTES_V1) })
  .superRefine((file, context) => {
    const extension = file.fileName.split(".").at(-1)?.toLowerCase();
    if (
      SOURCE_FILE_MEDIA_TYPES_V1[extension as keyof typeof SOURCE_FILE_MEDIA_TYPES_V1] !==
      file.mediaType
    )
      context.addIssue({ code: "custom", path: ["mediaType"], message: "unsupported file type" });
  });
const stageImportFile = z.strictObject({
  kind: z.literal("stage-file"),
  batchId: IdentifierSchema,
  itemId: IdentifierSchema,
  contentBase64: z
    .string()
    .min(4)
    .max(4 * Math.ceil(SOURCE_FILE_MAX_BYTES_V1 / 3)),
});
/**
 * 工程资料导入入口（MAT-R11）：只承载工程资料对象；材料的适用放置与解析纠错已归位到
 * `ProjectMaterialMaintenanceCommandV1Schema`，同一入口不再产生第二类对象。
 */
export const SourceImportCommandPayloadV1Schema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("create-batch"),
    batchId: IdentifierSchema,
    files: z.array(importFile).min(1).max(50),
  }),
  stageImportFile,
  z.strictObject({
    kind: z.literal("update-items"),
    ...batchTarget,
    items: z
      .array(
        z.strictObject({ itemId: IdentifierSchema, metadata: SourceWorkspaceMetadataV1Schema }),
      )
      .min(1)
      .max(50),
  }),
  z.strictObject({ kind: z.literal("discard-items"), ...batchTarget, itemIds }),
  z.strictObject({ kind: z.literal("commit-batch"), ...batchTarget, itemIds, parse: z.boolean() }),
  z.strictObject({ kind: z.literal("retry-items"), ...batchTarget, itemIds }),
  z.strictObject({
    kind: z.literal("revise-source"),
    sourceVersionRef: SourceVersionRefV1Schema,
    expectedRevision: z.number().int().positive(),
    metadata: MaterialMetadataInputV1Schema,
  }),
]);
const commandEnvelope = {
  schemaVersion: z.literal("1"),
  commandId: IdentifierSchema,
  idempotencyKey: IdentifierSchema,
  issuedAt: IsoDateTimeSchema,
};
export const SourceImportCommandV1Schema = z.strictObject({
  ...commandEnvelope,
  payload: SourceImportCommandPayloadV1Schema,
});
export type SourceImportCommandV1 = z.infer<typeof SourceImportCommandV1Schema>;
export const SourceImportQueryV1Schema = z.strictObject({
  queryId: IdentifierSchema,
  requestedAt: IsoDateTimeSchema,
  payload: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("list"), cursor: text.optional() }),
    z.strictObject({ kind: z.literal("batch"), batchId: IdentifierSchema }),
  ]),
});
export type SourceImportQueryV1 = z.infer<typeof SourceImportQueryV1Schema>;
export const SourceImportResultV1Schema = z.strictObject({
  kind: z.literal("succeeded"),
  result: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("batch"), batch: SourceImportBatchV1Schema }),
    z.strictObject({
      kind: z.literal("batches"),
      batches: z.array(SourceImportBatchV1Schema).max(50),
      nextCursor: text.optional(),
    }),
    z.strictObject({ kind: z.literal("revision"), sourceVersionRef: SourceVersionRefV1Schema }),
  ]),
});
export type SourceImportResultV1 = z.infer<typeof SourceImportResultV1Schema>;

const materialImportFile = importFile.safeExtend({
  category: z.enum(["standard", "reference"]).default("reference"),
  metadata: MaterialMetadataInputV1Schema.optional(),
});
export const MaterialImportCommandV1Schema = z.strictObject({
  ...commandEnvelope,
  payload: z.discriminatedUnion("kind", [
    z.strictObject({
      kind: z.literal("create-batch"),
      batchId: IdentifierSchema,
      files: z.array(materialImportFile).min(1).max(SOURCE_IMPORT_LIMITS_V1.maxFiles),
    }),
    stageImportFile,
    z.strictObject({ kind: z.literal("retry-items"), ...batchTarget, itemIds }),
    z.strictObject({ kind: z.literal("parse-original"), originalRef: MaterialOriginalRefV1Schema }),
  ]),
});
export type MaterialImportCommandV1 = z.infer<typeof MaterialImportCommandV1Schema>;
export const MaterialImportQueryV1Schema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("list"),
    cursor: text.optional(),
    limit: z.number().int().min(1).max(50).default(50),
  }),
  z.strictObject({ kind: z.literal("batch"), batchId: IdentifierSchema }),
]);
export type MaterialImportQueryV1 = z.infer<typeof MaterialImportQueryV1Schema>;
export const MaterialImportItemV1Schema = SourceImportItemV1Schema.pick({
  itemId: true,
  fileName: true,
  mediaType: true,
  byteLength: true,
  status: true,
  uploaded: true,
  error: true,
}).extend({
  category: z.enum(["standard", "reference"]),
  metadata: MaterialMetadataInputV1Schema,
  materialId: IdentifierSchema.optional(),
  originalRef: MaterialOriginalRefV1Schema.optional(),
  parseResultRef: MaterialParseResultRefV1Schema.optional(),
});
export const MaterialImportBatchV1Schema = SourceImportBatchV1Schema.omit({ items: true }).extend({
  items: z.array(MaterialImportItemV1Schema).max(SOURCE_IMPORT_LIMITS_V1.maxFiles),
});
export type MaterialImportBatchV1 = z.infer<typeof MaterialImportBatchV1Schema>;
export const MaterialImportResultV1Schema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("batch"), batch: MaterialImportBatchV1Schema }),
  z.strictObject({
    kind: z.literal("batches"),
    items: z.array(MaterialImportBatchV1Schema).max(50),
    nextCursor: text.optional(),
  }),
  z.strictObject({ kind: z.literal("parse"), parseResult: MaterialParseResultV1Schema }),
]);
export type MaterialImportResultV1 = z.infer<typeof MaterialImportResultV1Schema>;
export interface MaterialImportsPortV1 {
  execute(input: {
    sessionToken: string;
    command: MaterialImportCommandV1;
  }): Promise<MaterialImportResultV1>;
  read(input: {
    sessionToken: string;
    invocationId: string;
    query: MaterialImportQueryV1;
  }): Promise<MaterialImportResultV1>;
}

const sourceTarget = { sourceVersionRef: SourceVersionRefV1Schema };
const pagedSourceTarget = {
  ...sourceTarget,
  cursor: z.string().min(1).optional(),
  limit: z.number().int().min(1).max(50).default(50),
};
export const SourceDocumentQueryV1Schema = z.strictObject({
  queryId: IdentifierSchema,
  requestedAt: IsoDateTimeSchema,
  payload: z.discriminatedUnion("kind", [
    z.strictObject({
      kind: z.literal("file-source"),
      originalRef: MaterialOriginalRefV1Schema,
      parseResultRef: MaterialParseResultRefV1Schema,
    }),
    z.strictObject({
      kind: z.literal("library"),
      cursor: text.optional(),
      search: z.string().trim().max(200).optional(),
      status: z.enum(["all", "registered", "parsed"]).optional(),
    }),
    z.strictObject({
      kind: z.literal("versions"),
      sourceItemId: IdentifierSchema,
      cursor: text.optional(),
    }),
    z.strictObject({
      kind: z.literal("metadata"),
      ...sourceTarget,
      metadataRevision: z.number().int().positive().optional(),
    }),
    z.strictObject({ kind: z.literal("parses"), ...pagedSourceTarget }),
    z.strictObject({
      kind: z.literal("rule-usage"),
      ...pagedSourceTarget,
      parseResultRef: MaterialParseResultRefV1Schema,
    }),
    z.strictObject({
      kind: z.literal("content"),
      ...sourceTarget,
      parseResultRef: MaterialParseResultRefV1Schema.optional(),
      cursor: text.optional(),
      sourceSegmentId: text.optional(),
      tableId: text.optional(),
      rowOffset: z.number().int().nonnegative().optional(),
    }),
    z.strictObject({
      kind: z.literal("original-structure"),
      ...sourceTarget,
      cursor: text.optional(),
      tableId: text.optional(),
      rowOffset: z.number().int().nonnegative().optional(),
    }),
  ]),
});
export type SourceDocumentQueryV1 = z.infer<typeof SourceDocumentQueryV1Schema>;
export const SourceDocumentCellV1Schema = z.strictObject({
  row: z.number().int().positive(),
  column: z.number().int().positive(),
  rowSpan: z.number().int().positive(),
  columnSpan: z.number().int().positive(),
  text: z.string(),
});
export const SourceDocumentBlockV1Schema = z.strictObject({
  blockId: text,
  kind: z.enum(["heading", "paragraph", "code", "table", "caption"]),
  text: z.string(),
  sequence: z.number().int().nonnegative(),
  headingPath: z.array(z.string()),
  sourceSegmentId: text.optional(),
  pageNumber: z.number().int().positive().optional(),
  level: z.number().int().min(1).max(6).optional(),
  locatorLabel: text.optional(),
  coordinate: z
    .strictObject({ x: z.number(), y: z.number(), width: z.number(), height: z.number() })
    .optional(),
  table: z
    .strictObject({
      tableId: text,
      rowCount: z.number().int().nonnegative(),
      columnCount: z.number().int().nonnegative(),
      rowOffset: z.number().int().nonnegative(),
      cells: z.array(SourceDocumentCellV1Schema),
      nextRowOffset: z.number().int().nonnegative().optional(),
    })
    .optional(),
});
export type SourceDocumentBlockV1 = z.infer<typeof SourceDocumentBlockV1Schema>;

export const MaterialDocumentQueryV1Schema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("metadata") }),
  z.strictObject({ kind: z.literal("original") }),
  z.strictObject({
    kind: z.literal("parses"),
    cursor: z.string().min(1).optional(),
    limit: z.number().int().min(1).max(50).default(50),
  }),
  z.strictObject({
    kind: z.literal("content"),
    parseResultId: IdentifierSchema,
    parseResultVersionId: IdentifierSchema,
    cursor: z.string().min(1).optional(),
    limit: z.number().int().min(1).max(50).default(50),
    sourceSegmentId: IdentifierSchema.optional(),
    tableId: IdentifierSchema.optional(),
    rowOffset: z.number().int().nonnegative().optional(),
  }),
]);
export type MaterialDocumentQueryV1 = z.infer<typeof MaterialDocumentQueryV1Schema>;
export const MaterialDocumentResultV1Schema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("metadata"),
    original: MaterialOriginalV1Schema,
    item: MaterialItemV1Schema,
    metadata: MaterialMetadataRevisionV1Schema,
    currentParse: MaterialParseResultV1Schema.optional(),
    publication: MaterialPublicationV1Schema.optional(),
  }),
  z.strictObject({
    kind: z.literal("parses"),
    items: z.array(MaterialParseResultV1Schema).max(50),
    nextCursor: z.string().min(1).optional(),
  }),
  z.strictObject({
    kind: z.literal("content"),
    originalRef: MaterialOriginalV1Schema.shape.originalRef,
    parseResultRef: MaterialParseResultRefV1Schema,
    blocks: z.array(SourceDocumentBlockV1Schema).max(50),
    totalBlocks: z.number().int().nonnegative(),
    nextCursor: z.string().min(1).optional(),
  }),
]);
export type MaterialDocumentResultV1 = z.infer<typeof MaterialDocumentResultV1Schema>;
export const SourceDocumentLibraryItemV1Schema = z.strictObject({
  sourceItemId: IdentifierSchema,
  revision: z.number().int().positive(),
  metadataRevision: z.number().int().positive(),
  sourceVersionRef: SourceVersionRefV1Schema,
  versionSequence: z.number().int().positive(),
  previousSourceVersionRef: SourceVersionRefV1Schema.optional(),
  name: text,
  category: text,
  metadata: SourceWorkspaceMetadataV1Schema,
  fileName: text.optional(),
  mediaType: text.optional(),
  byteLength: z.number().int().nonnegative().optional(),
  parseStatus: z.enum(["registered", "parsed", "failed"]),
  sourceSegmentCount: z.number().int().nonnegative().optional(),
});
export type SourceDocumentLibraryItemV1 = z.infer<typeof SourceDocumentLibraryItemV1Schema>;
export const SourceDocumentResultV1Schema = z.strictObject({
  kind: z.literal("succeeded"),
  result: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("file-source"), sourceVersionRef: SourceVersionRefV1Schema }),
    z.strictObject({
      kind: z.literal("library"),
      items: z.array(SourceDocumentLibraryItemV1Schema).max(50),
      nextCursor: text.optional(),
    }),
    z.strictObject({
      kind: z.literal("versions"),
      items: z.array(SourceDocumentLibraryItemV1Schema).max(50),
      nextCursor: text.optional(),
    }),
    z.strictObject({
      kind: z.literal("metadata"),
      item: SourceDocumentLibraryItemV1Schema,
      /** 原件元数据：原件读面退场后由本 kind 承载，字节仍走受权二进制通路。 */
      original: SourceOriginalInfoV1Schema,
      material: z
        .strictObject({
          item: MaterialItemV1Schema,
          original: MaterialOriginalV1Schema,
          placement: MaterialPlacementV1Schema.optional(),
        })
        .optional(),
    }),
    z.strictObject({
      kind: z.literal("parses"),
      originalRef: MaterialOriginalRefV1Schema,
      items: z.array(MaterialParseResultV1Schema).max(50),
      nextCursor: z.string().min(1).optional(),
    }),
    z.strictObject({
      kind: z.literal("rule-usage"),
      originalRef: MaterialOriginalRefV1Schema,
      parseResultRef: MaterialParseResultRefV1Schema,
      items: z
        .array(
          z.strictObject({
            releaseRef: KnowledgeReleaseRefV1Schema,
            scopeId: IdentifierSchema,
            ruleIds: z.array(IdentifierSchema).max(10000),
          }),
        )
        .max(50),
      nextCursor: z.string().min(1).optional(),
    }),
    z.strictObject({
      kind: z.literal("content"),
      sourceVersionRef: SourceVersionRefV1Schema,
      parseResultRef: MaterialParseResultRefV1Schema.optional(),
      blocks: z.array(SourceDocumentBlockV1Schema).max(50),
      nextCursor: text.optional(),
      totalBlocks: z.number().int().nonnegative(),
      state: z.enum(["ready", "not-parsed", "failed"]),
      originalStructure: z.boolean(),
    }),
  ]),
});
export type SourceDocumentResultV1 = z.infer<typeof SourceDocumentResultV1Schema>;
export interface SourceWorkspaceSessionV1 {
  readonly projectId: string;
  readonly sessionToken: string;
}
export interface SourceImportsPortV1 {
  execute(request: SourceImportCommandV1 & SourceWorkspaceSessionV1): Promise<SourceImportResultV1>;
  read(request: SourceImportQueryV1 & SourceWorkspaceSessionV1): Promise<SourceImportResultV1>;
}
export interface SourceDocumentsPortV1 {
  read(request: SourceDocumentQueryV1 & SourceWorkspaceSessionV1): Promise<SourceDocumentResultV1>;
}
