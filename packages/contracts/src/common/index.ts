import { z } from "zod";

const NonEmptyStringSchema = z.string().trim().min(1);

export const IdentifierSchema = NonEmptyStringSchema;
export type Identifier = z.infer<typeof IdentifierSchema>;

export const IsoDateTimeSchema = z.iso.datetime({ offset: true });
export type IsoDateTime = z.infer<typeof IsoDateTimeSchema>;

export const VersionReferenceSchema = z.strictObject({
  entityId: IdentifierSchema,
  versionId: IdentifierSchema,
});
export type VersionReference = z.infer<typeof VersionReferenceSchema>;

export const EffectivePeriodSchema = z
  .strictObject({
    validFrom: IsoDateTimeSchema,
    validTo: IsoDateTimeSchema.optional(),
  })
  .superRefine((period, context) => {
    if (
      period.validTo !== undefined &&
      Date.parse(period.validTo) <= Date.parse(period.validFrom)
    ) {
      context.addIssue({
        code: "custom",
        path: ["validTo"],
        message: "validTo must be later than validFrom",
      });
    }
  });
export type EffectivePeriod = z.infer<typeof EffectivePeriodSchema>;

export const SystemRecordTimeSchema = z
  .strictObject({
    recordedAt: IsoDateTimeSchema,
    supersededAt: IsoDateTimeSchema.optional(),
  })
  .superRefine((time, context) => {
    if (
      time.supersededAt !== undefined &&
      Date.parse(time.supersededAt) <= Date.parse(time.recordedAt)
    ) {
      context.addIssue({
        code: "custom",
        path: ["supersededAt"],
        message: "supersededAt must be later than recordedAt",
      });
    }
  });
export type SystemRecordTime = z.infer<typeof SystemRecordTimeSchema>;

export const VersionedRecordInfoSchema = z.strictObject({
  reference: VersionReferenceSchema,
  effectivePeriod: EffectivePeriodSchema,
  systemTime: SystemRecordTimeSchema,
});
export type VersionedRecordInfo = z.infer<typeof VersionedRecordInfoSchema>;

export const EvidenceLocatorSchema = z.strictObject({
  sourceSegmentId: IdentifierSchema,
});
export type EvidenceLocator = z.infer<typeof EvidenceLocatorSchema>;

export const EvidenceReferenceSchema = z.strictObject({
  locator: EvidenceLocatorSchema,
  sourceVersion: VersionReferenceSchema,
});
export type EvidenceReference = z.infer<typeof EvidenceReferenceSchema>;

export const OwnerScopeV2Schema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("system") }),
  z.strictObject({ kind: z.literal("project"), projectId: IdentifierSchema }),
]);
export type OwnerScopeV2 = z.infer<typeof OwnerScopeV2Schema>;

export const ContentHashV1Schema = z.string().regex(/^[0-9a-f]{64}$/u);
export const MaterialItemRefV1Schema = z.strictObject({
  kind: z.literal("material-item"),
  reference: VersionReferenceSchema,
});
export type MaterialItemRefV1 = z.infer<typeof MaterialItemRefV1Schema>;
export const MaterialAdoptionRefV1Schema = z.strictObject({
  kind: z.literal("material-adoption"),
  reference: VersionReferenceSchema,
});
export type MaterialAdoptionRefV1 = z.infer<typeof MaterialAdoptionRefV1Schema>;
export const MaterialOriginalRefV1Schema = z.strictObject({
  kind: z.literal("material-original"),
  reference: VersionReferenceSchema,
});
export type MaterialOriginalRefV1 = z.infer<typeof MaterialOriginalRefV1Schema>;
export const MaterialParseResultRefV1Schema = z.strictObject({
  kind: z.literal("material-parse-result"),
  reference: VersionReferenceSchema,
});
export type MaterialParseResultRefV1 = z.infer<typeof MaterialParseResultRefV1Schema>;

const locationRange = z
  .strictObject({ start: z.number().int().nonnegative(), end: z.number().int().nonnegative() })
  .refine((range) => range.end >= range.start, { path: ["end"] });
export const MaterialEvidenceLocationV1Schema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("document"),
    pageNumber: z.number().int().positive().optional(),
    headingPath: z.array(IdentifierSchema).max(64),
  }),
  z.strictObject({
    kind: z.literal("text"),
    offsetRange: locationRange,
  }),
  z.strictObject({
    kind: z.literal("table"),
    sheet: IdentifierSchema,
    table: IdentifierSchema,
    rowRange: locationRange,
    columnRange: locationRange,
  }),
  z.strictObject({
    kind: z.literal("record"),
    dataset: IdentifierSchema,
    stableRecordKey: IdentifierSchema,
  }),
]);
export type MaterialEvidenceLocationV1 = z.infer<typeof MaterialEvidenceLocationV1Schema>;

export const MonitoringDeliveryRefV1Schema = z.strictObject({
  kind: z.literal("monitoring-delivery"),
  reference: VersionReferenceSchema,
});
export type MonitoringDeliveryRefV1 = z.infer<typeof MonitoringDeliveryRefV1Schema>;

export const FileEvidenceReferenceV2Schema = z.strictObject({
  kind: z.literal("file"),
  originalRef: MaterialOriginalRefV1Schema,
  parseResultRef: MaterialParseResultRefV1Schema,
  locator: z.strictObject({
    sourceSegmentId: IdentifierSchema,
    location: MaterialEvidenceLocationV1Schema,
  }),
});
export type FileEvidenceReferenceV2 = z.infer<typeof FileEvidenceReferenceV2Schema>;
export const ManualEvidenceReferenceV2Schema = z.strictObject({
  kind: z.literal("manual"),
  deliveryRef: MonitoringDeliveryRefV1Schema,
  recordKey: IdentifierSchema,
});
export const InterfaceEvidenceReferenceV2Schema = z.strictObject({
  kind: z.literal("interface"),
  sourceRef: VersionReferenceSchema,
  deliveryRef: MonitoringDeliveryRefV1Schema,
  recordKey: IdentifierSchema,
});
export const EvidenceReferenceV2Schema = z.discriminatedUnion("kind", [
  FileEvidenceReferenceV2Schema,
  ManualEvidenceReferenceV2Schema,
  InterfaceEvidenceReferenceV2Schema,
]);
export type EvidenceReferenceV2 = z.infer<typeof EvidenceReferenceV2Schema>;

export const ProjectRuleClauseLocatorV1Schema = z.strictObject({
  kind: z.literal("project-rule-clause"),
  clauseInventoryRef: VersionReferenceSchema,
  clauseId: IdentifierSchema,
});
export type ProjectRuleClauseLocatorV1 = z.infer<typeof ProjectRuleClauseLocatorV1Schema>;

export const ScoringRuleEvidenceLocatorV1Schema = z.union([
  EvidenceLocatorSchema,
  ProjectRuleClauseLocatorV1Schema,
]);
export type ScoringRuleEvidenceLocatorV1 = z.infer<typeof ScoringRuleEvidenceLocatorV1Schema>;

export const PersistedEvidenceReferenceSchema = z.union([
  ProjectRuleClauseLocatorV1Schema,
  EvidenceReferenceV2Schema.overwrite((value) => {
    if (
      value.kind !== "file" ||
      value.locator.location.kind !== "document" ||
      value.locator.location.pageNumber !== undefined
    )
      return value;
    return {
      ...value,
      locator: {
        ...value.locator,
        location: { kind: "document" as const, headingPath: value.locator.location.headingPath },
      },
    };
  }),
  EvidenceReferenceSchema,
]);
export type PersistedEvidenceReference = z.infer<typeof PersistedEvidenceReferenceSchema>;

export const EvidenceReadResolutionV2Schema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("resolved"), evidence: EvidenceReferenceV2Schema }),
  z.strictObject({
    kind: z.literal("needs-source-review"),
    legacyEvidence: EvidenceReferenceSchema,
  }),
]);
export type EvidenceReadResolutionV2 = z.infer<typeof EvidenceReadResolutionV2Schema>;

export function decodeEvidenceReferenceV2(value: unknown): EvidenceReadResolutionV2 {
  const current = EvidenceReferenceV2Schema.safeParse(value);
  if (current.success) return { kind: "resolved", evidence: current.data };
  return { kind: "needs-source-review", legacyEvidence: EvidenceReferenceSchema.parse(value) };
}

export const AuditInfoSchema = z.strictObject({
  actorId: IdentifierSchema,
  action: IdentifierSchema,
  recordedAt: IsoDateTimeSchema,
  reason: NonEmptyStringSchema.optional(),
});
export type AuditInfo = z.infer<typeof AuditInfoSchema>;

export const ReviewStatusSchema = z.enum(["pending", "approved", "rejected"]);
export type ReviewStatus = z.infer<typeof ReviewStatusSchema>;

export const ValidationResultSchema = z.strictObject({
  passed: z.boolean(),
  issues: z.array(NonEmptyStringSchema),
});
export type ValidationResult = z.infer<typeof ValidationResultSchema>;

export const CommandEnvelopeSchema = z.strictObject({
  commandId: IdentifierSchema,
  idempotencyKey: IdentifierSchema,
  projectId: IdentifierSchema,
  actorId: IdentifierSchema,
  issuedAt: IsoDateTimeSchema,
  payload: z.unknown(),
});
export type CommandEnvelope = z.infer<typeof CommandEnvelopeSchema>;

export const ErrorEnvelopeSchema = z.strictObject({
  code: IdentifierSchema,
  retryable: z.boolean(),
  message: NonEmptyStringSchema.optional(),
  details: z.record(z.string(), z.unknown()).optional(),
});
export type ErrorEnvelope = z.infer<typeof ErrorEnvelopeSchema>;
