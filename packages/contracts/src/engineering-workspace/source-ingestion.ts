import { z } from "zod";
import { IdentifierSchema, IsoDateTimeSchema } from "../common/index.js";
import {
  AgentTaskRefV1Schema,
  ContentArtifactRefV1Schema,
  SourceIngestionWorkspaceRefV1Schema,
  SourceVersionRefV1Schema,
  StructuredDocumentConversionRefV1Schema,
} from "../ports/index.js";
import { SourceColumnSemanticV1Schema, SourceDocumentTypeV1Schema } from "../vocabulary/index.js";
import { MonitoringSourceMetadataV2Schema } from "./monitoring-workspace.js";
import {
  SourceWorkspaceMetadataV1Schema,
  SourceIngestionLocationV1Schema,
  SourceIngestionBaselineResultV1Schema,
} from "./source-metadata.js";
export {
  SourceIngestionLocationV1Schema,
  SourceIngestionBaselineResultV1Schema,
  type SourceIngestionLocationV1,
  type SourceIngestionBaselineResultV1,
} from "./source-metadata.js";

const text = z.string().trim().min(1).max(500);
const position = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const offset = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const SOURCE_INGESTION_LIMITS_V1 = {
  sources: 50,
  tables: 50,
  columns: 512,
  issues: 256,
  corrections: 256,
  previewRows: 50,
  responseBytes: 512 * 1024,
  samples: 100_000,
} as const;

export const SourceIngestionSourceRefV1Schema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("draft-item"),
    batchId: IdentifierSchema,
    itemId: IdentifierSchema,
    parsedBodyRef: ContentArtifactRefV1Schema,
  }),
  z.strictObject({
    kind: z.literal("registered-source"),
    sourceVersionRef: SourceVersionRefV1Schema,
    conversionRef: StructuredDocumentConversionRefV1Schema.optional(),
  }),
]);
export type SourceIngestionSourceRefV1 = z.infer<typeof SourceIngestionSourceRefV1Schema>;
export const SourceIngestionSourceV1Schema = z.strictObject({
  sourceKey: IdentifierSchema,
  reference: SourceIngestionSourceRefV1Schema,
  fileName: text,
  mediaType: text,
  metadata: SourceWorkspaceMetadataV1Schema,
});
export type SourceIngestionSourceV1 = z.infer<typeof SourceIngestionSourceV1Schema>;
export const SourceIngestionCellV1Schema = z.strictObject({
  row: position,
  column: position,
  text: z.string().max(200_000),
  rowSpan: position.optional(),
  columnSpan: position.optional(),
});
export const SourceIngestionTableV1Schema = z.strictObject({
  tableId: text,
  rowCount: position,
  columnCount: position,
  cells: z.array(SourceIngestionCellV1Schema).max(1_000_000),
});
export type SourceIngestionTableV1 = z.infer<typeof SourceIngestionTableV1Schema>;
export const SourceIngestionDocumentV1Schema = z.strictObject({
  source: SourceIngestionSourceV1Schema,
  tables: z.array(SourceIngestionTableV1Schema).max(256),
  blocks: z.array(z.strictObject({ blockId: text, text: z.string().max(200_000) })).max(10_000),
});
export type SourceIngestionDocumentV1 = z.infer<typeof SourceIngestionDocumentV1Schema>;

export const SourceIngestionBaselineV1Schema = z.strictObject({
  pointId: text,
  method: z.enum(["single", "mean"]),
  values: z.array(SourceIngestionLocationV1Schema).min(1).max(256),
  unitSource: SourceIngestionLocationV1Schema,
  direction: z.enum(["baseline-minus-reading", "reading-minus-baseline"]),
});
export const SourceIngestionTablePlanV1Schema = z.strictObject({
  sourceKey: IdentifierSchema,
  tableId: text,
  headerRows: z.array(position).min(1).max(16),
  dataRows: z.strictObject({ start: position, end: position }).refine((v) => v.end >= v.start),
  layout: z.enum(["long", "wide"]),
  columns: z
    .array(z.strictObject({ column: position, semantic: SourceColumnSemanticV1Schema }))
    .max(512),
  wideValueColumns: z
    .array(
      z.strictObject({
        column: position,
        pointIdSource: SourceIngestionLocationV1Schema,
        unitSource: SourceIngestionLocationV1Schema.optional(),
      }),
    )
    .max(512)
    .optional(),
  unitSource: SourceIngestionLocationV1Schema.optional(),
  timezone: z
    .string()
    .regex(/^[+-](?:0\d|1[0-4]):[0-5]\d$/u)
    .optional(),
  dateOrder: z.enum(["ymd", "dmy", "mdy"]).optional(),
  availableAt: IsoDateTimeSchema.optional(),
  baselines: z.array(SourceIngestionBaselineV1Schema).max(50).optional(),
});
export type SourceIngestionTablePlanV1 = z.infer<typeof SourceIngestionTablePlanV1Schema>;
export const SourceIngestionIssueV1Schema = z.strictObject({
  id: IdentifierSchema,
  code: text,
  severity: z.enum(["warning", "blocking"]),
  message: z.string().min(1).max(2000),
  evidence: z.array(SourceIngestionLocationV1Schema).max(16),
  pointId: text.optional(),
});
export type SourceIngestionIssueV1 = z.infer<typeof SourceIngestionIssueV1Schema>;
export const SourceIngestionCorrectionV1Schema = z.strictObject({
  id: IdentifierSchema,
  target: SourceIngestionLocationV1Schema,
  originalValue: z.string().max(200_000),
  replacement: SourceIngestionLocationV1Schema,
  reason: z.string().min(1).max(2000),
});
export type SourceIngestionCorrectionV1 = z.infer<typeof SourceIngestionCorrectionV1Schema>;
export const SourceIngestionPlanV1Schema = z.strictObject({
  schemaVersion: z.literal("1"),
  documents: z
    .array(
      z.strictObject({
        sourceKey: IdentifierSchema,
        documentType: SourceDocumentTypeV1Schema,
        evidence: z.array(SourceIngestionLocationV1Schema).max(16),
      }),
    )
    .max(50),
  tables: z.array(SourceIngestionTablePlanV1Schema).max(50),
  issues: z.array(SourceIngestionIssueV1Schema).max(256),
  corrections: z.array(SourceIngestionCorrectionV1Schema).max(256),
});
export type SourceIngestionPlanV1 = z.infer<typeof SourceIngestionPlanV1Schema>;
export const SourceIngestionCorrectionDecisionV1Schema = z.strictObject({
  correctionId: IdentifierSchema,
  decision: z.enum(["accept", "reject"]),
});
export type SourceIngestionCorrectionDecisionV1 = z.infer<
  typeof SourceIngestionCorrectionDecisionV1Schema
>;
export const SourceIngestionReviewV1Schema = z.strictObject({
  plan: SourceIngestionPlanV1Schema,
  decisions: z.array(SourceIngestionCorrectionDecisionV1Schema).max(256),
  metadata: z
    .array(
      z.strictObject({
        sourceKey: IdentifierSchema,
        metadata: SourceWorkspaceMetadataV1Schema,
      }),
    )
    .max(50),
  excludedPointIds: z.array(text).max(1000),
});
export type SourceIngestionReviewV1 = z.infer<typeof SourceIngestionReviewV1Schema>;
export const SourceIngestionObservationV1Schema = z.strictObject({
  sourceSampleKey: text,
  pointId: text,
  sampledAt: IsoDateTimeSchema,
  value: z.number().finite(),
  unit: text,
  sourceMetadata: MonitoringSourceMetadataV2Schema,
  original: z.strictObject({ value: z.string(), unit: z.string(), observedAt: z.string() }),
  origins: z.array(SourceIngestionLocationV1Schema).min(1).max(32),
  correctionIds: z.array(IdentifierSchema).max(256),
});
export type SourceIngestionObservationV1 = z.infer<typeof SourceIngestionObservationV1Schema>;
export const SourceIngestionWorkspaceV1Schema = z.strictObject({
  workspaceId: IdentifierSchema,
  revision: position,
  status: z.enum(["configuration-missing", "pending", "running", "review", "confirmed", "failed"]),
  sources: z.array(SourceIngestionSourceV1Schema).max(50),
  agentTaskRef: AgentTaskRefV1Schema.optional(),
  plan: SourceIngestionPlanV1Schema.optional(),
  review: SourceIngestionReviewV1Schema.optional(),
  preparedArtifactRef: ContentArtifactRefV1Schema.optional(),
  error: z.strictObject({ code: text, message: z.string().max(2000).optional() }).optional(),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});
export type SourceIngestionWorkspaceV1 = z.infer<typeof SourceIngestionWorkspaceV1Schema>;
const target = { workspaceId: IdentifierSchema, expectedRevision: position };
export const SourceIngestionCommandV1Schema = z.strictObject({
  schemaVersion: z.literal("1"),
  commandId: IdentifierSchema,
  idempotencyKey: IdentifierSchema,
  issuedAt: IsoDateTimeSchema,
  payload: z.discriminatedUnion("kind", [
    z.strictObject({
      kind: z.literal("analyze"),
      workspaceId: IdentifierSchema,
      sources: z.array(SourceIngestionSourceRefV1Schema).min(1).max(50),
      relatedSources: z.array(SourceIngestionSourceRefV1Schema).max(50),
    }),
    z.strictObject({
      kind: z.literal("save-review"),
      ...target,
      review: SourceIngestionReviewV1Schema,
    }),
    z.strictObject({ kind: z.literal("confirm"), ...target }),
  ]),
});
export type SourceIngestionCommandV1 = z.infer<typeof SourceIngestionCommandV1Schema>;
export const SourceIngestionQueryV1Schema = z.strictObject({
  queryId: IdentifierSchema,
  requestedAt: IsoDateTimeSchema,
  payload: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("workspace"), workspaceId: IdentifierSchema }),
    z.strictObject({ kind: z.literal("list"), after: z.string().optional() }),
    z.strictObject({
      kind: z.literal("preview"),
      workspaceId: IdentifierSchema,
      offset: offset.optional(),
    }),
    z.strictObject({
      kind: z.literal("source-slice"),
      workspaceId: IdentifierSchema,
      sourceKey: IdentifierSchema,
      tableId: text.optional(),
      offset: offset.optional(),
    }),
    z.strictObject({
      kind: z.literal("source-original"),
      workspaceId: IdentifierSchema,
      sourceKey: IdentifierSchema,
      offset: offset.optional(),
    }),
  ]),
});
export type SourceIngestionQueryV1 = z.infer<typeof SourceIngestionQueryV1Schema>;
export const SourceIngestionResultV1Schema = z.strictObject({
  kind: z.literal("succeeded"),
  result: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("workspace"), workspace: SourceIngestionWorkspaceV1Schema }),
    z.strictObject({
      kind: z.literal("list"),
      items: z.array(SourceIngestionWorkspaceV1Schema).max(50),
      nextCursor: text.optional(),
    }),
    z.strictObject({
      kind: z.literal("preview"),
      workspaceRef: SourceIngestionWorkspaceRefV1Schema,
      valid: z.boolean(),
      total: offset,
      rows: z.array(SourceIngestionObservationV1Schema).max(50),
      baselines: z.array(SourceIngestionBaselineResultV1Schema).max(50),
      issues: z.array(SourceIngestionIssueV1Schema).max(256),
      nextOffset: offset.optional(),
    }),
    z.strictObject({
      kind: z.literal("source-slice"),
      sourceKey: IdentifierSchema,
      tables: z.array(SourceIngestionTableV1Schema.omit({ cells: true })).max(256),
      cells: z.array(SourceIngestionCellV1Schema).max(25_600),
      blocks: z.array(z.strictObject({ blockId: text, text: z.string().max(200_000) })).max(50),
      nextOffset: offset.optional(),
    }),
    z.strictObject({
      kind: z.literal("source-original"),
      fileName: text,
      mediaType: text,
      contentBase64: z.string().max(350_000),
      byteLength: offset,
      nextOffset: offset.optional(),
    }),
  ]),
});
export type SourceIngestionResultV1 = z.infer<typeof SourceIngestionResultV1Schema>;
export interface SourceIngestionSessionV1 {
  readonly projectId: string;
  readonly sessionToken: string;
}
export interface SourceIngestionPortV1 {
  execute(
    request: SourceIngestionCommandV1 & SourceIngestionSessionV1,
  ): Promise<SourceIngestionResultV1>;
  read(
    request: SourceIngestionQueryV1 & SourceIngestionSessionV1,
  ): Promise<SourceIngestionResultV1>;
}
