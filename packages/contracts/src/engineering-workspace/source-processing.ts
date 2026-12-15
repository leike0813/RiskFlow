import { z } from "zod";
import { IdentifierSchema, IsoDateTimeSchema, VersionReferenceSchema } from "../common/index.js";
import {
  AgentTaskRefV1Schema,
  EngineeringFreezeResultV1Schema,
  ProjectRevisionRefV1Schema,
  SourceVersionRefV1Schema,
  SpatialScopeRefV1Schema,
  StructuredDocumentConversionRecordV1Schema,
  StructuredDocumentConversionRefV1Schema,
  StructuredDocumentConversionResultV1Schema,
} from "../ports/index.js";

const additionalSourceVersionRefs = z.array(SourceVersionRefV1Schema).min(1).max(49).optional();
const additionalDocuments = z
  .array(
    z.strictObject({
      sourceVersionRef: SourceVersionRefV1Schema,
      conversionRef: StructuredDocumentConversionRefV1Schema,
    }),
  )
  .min(1)
  .max(49)
  .optional();

export const SourceProcessingQueryV1Schema = z.strictObject({
  queryId: IdentifierSchema,
  requestedAt: IsoDateTimeSchema,
  payload: z.strictObject({
    sourceVersionRef: SourceVersionRefV1Schema,
    additionalSourceVersionRefs,
  }),
});
export const SourceProcessingViewV1Schema = z.strictObject({
  sourceVersionRef: SourceVersionRefV1Schema,
  sourceName: z.string().min(1),
  projectRevisionRef: ProjectRevisionRefV1Schema,
  spatialScopeRefs: z.array(SpatialScopeRefV1Schema).min(1),
  conversionPolicyRef: VersionReferenceSchema,
  qualityPolicyRef: VersionReferenceSchema,
  converterDeploymentRef: VersionReferenceSchema,
  conversion: StructuredDocumentConversionRecordV1Schema.nullable(),
  parse: z.strictObject({
    available: z.boolean(),
    reason: z.enum(["ready", "unsupported-format", "mineru-not-configured", "already-parsed"]),
  }),
  cleaning: z.strictObject({
    available: z.boolean(),
    reason: z.enum(["ready", "parse-required", "cleaning-not-configured"]),
    policyRef: VersionReferenceSchema.optional(),
    additionalDocuments,
    preparationTaskRef: AgentTaskRefV1Schema.optional(),
  }),
});
export const SourceProcessingReadResultV1Schema = z.strictObject({
  kind: z.literal("succeeded"),
  result: SourceProcessingViewV1Schema,
});
export const SourceProcessingCommandV1Schema = z.strictObject({
  schemaVersion: z.literal("1"),
  commandId: IdentifierSchema,
  idempotencyKey: IdentifierSchema,
  issuedAt: IsoDateTimeSchema,
  payload: z.discriminatedUnion("kind", [
    z.strictObject({
      kind: z.literal("parse"),
      sourceVersionRef: SourceVersionRefV1Schema,
      conversionPolicyRef: VersionReferenceSchema,
      qualityPolicyRef: VersionReferenceSchema,
      converterDeploymentRef: VersionReferenceSchema,
    }),
    z.strictObject({
      kind: z.literal("clean"),
      sourceVersionRef: SourceVersionRefV1Schema,
      conversionRef: StructuredDocumentConversionRefV1Schema,
      additionalDocuments,
      policyRef: VersionReferenceSchema,
    }),
    z.strictObject({
      kind: z.literal("complete-cleaning"),
      additionalSourceVersionRefs,
      sourceVersionRef: SourceVersionRefV1Schema,
      agentTaskRef: AgentTaskRefV1Schema,
    }),
  ]),
});
export const SourceProcessingCommandResultV1Schema = z.union([
  StructuredDocumentConversionResultV1Schema,
  EngineeringFreezeResultV1Schema,
]);
export type SourceProcessingQueryV1 = z.infer<typeof SourceProcessingQueryV1Schema>;
export type SourceProcessingViewV1 = z.infer<typeof SourceProcessingViewV1Schema>;
export type SourceProcessingCommandV1 = z.infer<typeof SourceProcessingCommandV1Schema>;
export type SourceProcessingCommandResultV1 = z.infer<typeof SourceProcessingCommandResultV1Schema>;
