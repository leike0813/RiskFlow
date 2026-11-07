import { z } from "zod";
import { IdentifierSchema, IsoDateTimeSchema } from "../common/index.js";
import { ProjectRevisionRefV1Schema, SpatialScopeRefV1Schema } from "../ports/index.js";
import { SourceFileUploadPayloadV1Schema } from "./source-upload.js";

export const SourceWorkspaceMetadataV1Schema = z.strictObject({
  name: SourceFileUploadPayloadV1Schema.shape.sourceItemName.optional(),
  category: SourceFileUploadPayloadV1Schema.shape.sourceCategory.optional(),
  documentType: SourceFileUploadPayloadV1Schema.shape.documentType.optional(),
  sourceOrganization: SourceFileUploadPayloadV1Schema.shape.sourceOrganization,
  formedAt: IsoDateTimeSchema.optional(),
  externalVersion: z.string().trim().min(1).max(500).optional(),
  occurredAt: IsoDateTimeSchema.optional(),
  projectRevisionRef: ProjectRevisionRefV1Schema.optional(),
  spatialScopeRef: SpatialScopeRefV1Schema.optional(),
});
export type SourceWorkspaceMetadataV1 = z.infer<typeof SourceWorkspaceMetadataV1Schema>;

const position = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const offset = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const span = z.strictObject({ start: offset, end: position }).refine((v) => v.end > v.start);
const text = z.string().trim().min(1).max(500);
export const SourceIngestionLocationV1Schema = z
  .discriminatedUnion("kind", [
    z.strictObject({
      kind: z.literal("cell"),
      sourceKey: IdentifierSchema,
      tableId: text,
      row: position,
      column: position,
      range: span.optional(),
    }),
    z.strictObject({
      kind: z.literal("text"),
      sourceKey: IdentifierSchema,
      blockId: text,
      range: span,
    }),
  ])
  .meta({ id: "SourceIngestionLocationV1" });
export type SourceIngestionLocationV1 = z.infer<typeof SourceIngestionLocationV1Schema>;
export const SourceIngestionBaselineResultV1Schema = z.strictObject({
  pointId: text,
  value: z.number().finite(),
  unit: text,
  direction: z.enum(["baseline-minus-reading", "reading-minus-baseline"]),
  origins: z.array(SourceIngestionLocationV1Schema).min(1).max(512),
  correctionIds: z.array(IdentifierSchema).max(256).optional(),
});
export type SourceIngestionBaselineResultV1 = z.infer<typeof SourceIngestionBaselineResultV1Schema>;
