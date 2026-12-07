import { z } from "zod";
import {
  SourceIngestionLocationV1Schema,
  SourceIngestionBaselineResultV1Schema,
} from "./source-metadata.js";
import {
  EvidenceReferenceSchema,
  IdentifierSchema,
  IsoDateTimeSchema,
  VersionReferenceSchema,
  EvidenceReferenceV2Schema,
  PersistedEvidenceReferenceSchema,
  MonitoringDeliveryRefV1Schema,
} from "../common/index.js";
import { MonitoringIndicatorSchema } from "../vocabulary/index.js";
import {
  MonitoringBatchRefV1Schema,
  MonitoringSeriesRefV1Schema,
  MonitoringSnapshotRefV1Schema,
  SourceIngestionWorkspaceRefV1Schema,
  ProjectRevisionRefV1Schema,
  SourceVersionRefV1Schema,
  SpatialScopeRefV1Schema,
} from "../ports/index.js";

const text = z.string().trim().min(1).max(500);
const unit = z.string().regex(/^[\x21-\x7e]{1,32}$/u);
const positive = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const samplePosition = z.strictObject({
  sampledAt: IsoDateTimeSchema,
  sampleVersionId: IdentifierSchema,
});
export const MONITORING_WORKSPACE_LIMITS_V1 = {
  series: 50,
  samples: 100_000,
  previewRows: 50,
} as const;

export const MonitoringSourceMetadataV2Schema = z.strictObject({
  availableAt: IsoDateTimeSchema,
  sourceRecordedAt: IsoDateTimeSchema.optional(),
  reportedQuality: text.optional(),
  instrument: text.optional(),
  operator: text.optional(),
  note: z.string().max(4000).optional(),
});
export type MonitoringSourceMetadataV2 = z.infer<typeof MonitoringSourceMetadataV2Schema>;

export const MonitoringDeliverySourceV1Schema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("file"),
    preparedWorkspaceRef: SourceIngestionWorkspaceRefV1Schema,
    reviewRef: VersionReferenceSchema,
  }),
  z.strictObject({
    kind: z.literal("manual"),
    recordedBy: IdentifierSchema,
    recordedAt: IsoDateTimeSchema,
  }),
  z.strictObject({
    kind: z.literal("interface"),
    sourceRef: VersionReferenceSchema,
    originalDeliveryKey: IdentifierSchema,
  }),
]);
export type MonitoringDeliverySourceV1 = z.infer<typeof MonitoringDeliverySourceV1Schema>;
export const MonitoringSourceProvenanceV3Schema = z
  .strictObject({
    preparedWorkspaceRef: SourceIngestionWorkspaceRefV1Schema,
    reviewRef: VersionReferenceSchema,
    original: z.strictObject({
      value: z.string().max(200_000),
      unit: z.string().max(500),
      observedAt: z.string().max(500),
    }),
    origins: z.array(SourceIngestionLocationV1Schema).min(1).max(32),
    correctionIds: z.array(IdentifierSchema).max(256),
    baseline: SourceIngestionBaselineResultV1Schema.optional(),
  })
  .superRefine((value, context) => {
    for (const field of ["origins", "correctionIds"] as const) {
      const keys = value[field].map((entry) => JSON.stringify(entry));
      if (new Set(keys).size !== keys.length)
        context.addIssue({
          code: "custom",
          path: [field],
          message: "collection must not contain duplicates",
        });
    }
  });
export type MonitoringSourceProvenanceV3 = z.infer<typeof MonitoringSourceProvenanceV3Schema>;
export const NormalizedMonitoringObservationV1Schema = z.strictObject({
  recordKey: IdentifierSchema,
  monitoringSeriesRef: MonitoringSeriesRefV1Schema,
  observedAt: IsoDateTimeSchema,
  value: z.number().finite(),
  unit,
  quality: MonitoringSourceMetadataV2Schema,
  evidenceReferences: z.array(EvidenceReferenceV2Schema).min(1).max(128),
  sourceProvenance: MonitoringSourceProvenanceV3Schema.optional(),
  correctionOf: z
    .strictObject({ deliveryRef: MonitoringDeliveryRefV1Schema, recordKey: IdentifierSchema })
    .optional(),
});
export type NormalizedMonitoringObservationV1 = z.infer<
  typeof NormalizedMonitoringObservationV1Schema
>;
export const NormalizedMonitoringDeliveryV1Schema = z
  .strictObject({
    contractVersion: z.literal("1"),
    deliveryId: IdentifierSchema,
    sourceRef: MonitoringDeliverySourceV1Schema,
    observations: z
      .array(NormalizedMonitoringObservationV1Schema)
      .min(1)
      .max(MONITORING_WORKSPACE_LIMITS_V1.samples),
  })
  .superRefine((delivery, context) => {
    const keys = new Set<string>();
    for (const [index, observation] of delivery.observations.entries()) {
      if (keys.has(observation.recordKey))
        context.addIssue({
          code: "custom",
          path: ["observations", index, "recordKey"],
          message: "duplicate record key",
        });
      keys.add(observation.recordKey);
    }
  });
export type NormalizedMonitoringDeliveryV1 = z.infer<typeof NormalizedMonitoringDeliveryV1Schema>;

/** 公开交付入口只收真实观测；手工录入主体及时间由服务端登记。 */
export const MonitoringDeliveryCommandV1Schema = z.strictObject({
  schemaVersion: z.literal("1"),
  commandId: IdentifierSchema,
  idempotencyKey: IdentifierSchema,
  issuedAt: IsoDateTimeSchema,
  delivery: z.strictObject({
    ...NormalizedMonitoringDeliveryV1Schema.shape,
    sourceRef: z.discriminatedUnion("kind", [
      z.strictObject({ kind: z.literal("manual") }),
      MonitoringDeliverySourceV1Schema.options[2],
    ]),
  }),
});
export type MonitoringDeliveryCommandV1 = z.infer<typeof MonitoringDeliveryCommandV1Schema>;

export const MonitoringDeliveryReceiptV1Schema = z.strictObject({
  deliveryRef: MonitoringDeliveryRefV1Schema,
  sourceRef: MonitoringDeliverySourceV1Schema,
  recordedBy: IdentifierSchema,
  recordedAt: IsoDateTimeSchema,
  sequences: z
    .array(
      z.strictObject({
        monitoringSeriesRef: MonitoringSeriesRefV1Schema,
        status: z.enum(["succeeded", "failed"]),
        monitoringBatchRefs: z
          .array(MonitoringBatchRefV1Schema)
          .max(MONITORING_WORKSPACE_LIMITS_V1.samples),
        errorCode: IdentifierSchema.optional(),
      }),
    )
    .max(MONITORING_WORKSPACE_LIMITS_V1.series),
});
export type MonitoringDeliveryReceiptV1 = z.infer<typeof MonitoringDeliveryReceiptV1Schema>;

const sampleView = z.strictObject({
  sampleVersionRef: z.strictObject({
    kind: z.literal("monitoring-sample-version"),
    reference: VersionReferenceSchema,
  }),
  sourceSampleKey: IdentifierSchema,
  sampledAt: IsoDateTimeSchema,
  value: z.number().finite(),
  unit,
  canonicalValue: z.number().finite(),
  canonicalUnit: unit,
  sourceMetadata: MonitoringSourceMetadataV2Schema.optional(),
  sourceProvenance: MonitoringSourceProvenanceV3Schema.optional(),
  evidenceReferences: z.array(PersistedEvidenceReferenceSchema).min(1).max(128),
});
export const MonitoringMeasurementTransformV1Schema = z.strictObject({
  kind: z.literal("baseline-difference"),
  baselineValue: z.number().finite(),
  baselineUnit: unit,
  direction: z.enum(["baseline-minus-reading", "reading-minus-baseline"]),
  evidenceReferences: z.array(EvidenceReferenceSchema).min(1).max(128),
});
export type MonitoringMeasurementTransformV1 = z.infer<
  typeof MonitoringMeasurementTransformV1Schema
>;
export const MonitoringCalculationSettingsV1Schema = z
  .strictObject({
    windowDurationMs: positive,
    maxObservationAgeMs: z.number().int().nonnegative().optional(),
    intervalMs: positive,
    maxInterpolationGapMs: z.number().int().nonnegative(),
    slopeWindowSize: positive.min(2),
    accelerationWindowSize: positive.min(3),
    frequencyWindowSize: positive.min(2),
    anomalyBaselineSize: positive,
    anomalyScaleFloor: z.number().finite().positive(),
    frequencyPowerFloor: z.number().finite().nonnegative(),
    minimumCoverageRatio: z.number().min(0).max(1),
    maxFrequencySamples: positive.max(512),
  })
  .refine(
    (settings) =>
      settings.maxObservationAgeMs === undefined ||
      settings.maxObservationAgeMs <= settings.windowDurationMs,
    { path: ["maxObservationAgeMs"], message: "观测有效时限不得超过窗口时长" },
  );
export type MonitoringCalculationSettingsV1 = z.infer<typeof MonitoringCalculationSettingsV1Schema>;
export const MonitoringTableSelectionV1Schema = z.strictObject({
  sourceVersionRef: SourceVersionRefV1Schema,
  tableId: text,
});
export type MonitoringTableSelectionV1 = z.infer<typeof MonitoringTableSelectionV1Schema>;
export const MonitoringColumnMappingV1Schema = z.strictObject({
  sourceSampleKey: positive,
  pointId: positive,
  sampledAt: positive,
  value: positive,
  unit: positive,
  availableAt: positive.optional(),
  sourceRecordedAt: positive.optional(),
  reportedQuality: positive.optional(),
  instrument: positive.optional(),
  operator: positive.optional(),
  note: positive.optional(),
});
export type MonitoringColumnMappingV1 = z.infer<typeof MonitoringColumnMappingV1Schema>;
export const MonitoringBaselineSelectionV1Schema = z.strictObject({
  table: MonitoringTableSelectionV1Schema,
  row: positive,
  column: positive,
  unit,
  direction: z.enum(["baseline-minus-reading", "reading-minus-baseline"]),
});
export const MonitoringSeriesSetupV1Schema = z.strictObject({
  pointId: text,
  monitoringSeriesRef: MonitoringSeriesRefV1Schema,
  expectedVersion: z.union([VersionReferenceSchema, z.literal("none")]),
  projectRevisionRef: ProjectRevisionRefV1Schema,
  spatialScopeRef: SpatialScopeRefV1Schema,
  monitoringObject: text,
  monitoringIndicator: MonitoringIndicatorSchema,
  parameterCode: text,
  canonicalUnit: unit,
  unitConversions: z
    .array(
      z.strictObject({
        fromUnit: unit,
        scale: z
          .number()
          .finite()
          .refine((v) => v !== 0),
        offset: z.number().finite(),
      }),
    )
    .max(32),
  validFrom: IsoDateTimeSchema,
  baseline: MonitoringBaselineSelectionV1Schema.optional(),
});
export type MonitoringSeriesSetupV1 = z.infer<typeof MonitoringSeriesSetupV1Schema>;
export const MonitoringImportRequestV1Schema = z.strictObject({
  table: MonitoringTableSelectionV1Schema,
  headerRow: positive,
  columns: MonitoringColumnMappingV1Schema,
  availableAt: IsoDateTimeSchema.optional(),
  groups: z.array(MonitoringSeriesSetupV1Schema).min(1).max(50),
  excludedPointIds: z.array(text).max(1000),
});
export type MonitoringImportRequestV1 = z.infer<typeof MonitoringImportRequestV1Schema>;

export const MonitoringPreparedSeriesSetupV1Schema = MonitoringSeriesSetupV1Schema.omit({
  baseline: true,
}).extend({
  sourceValueKind: z.enum(["reading", "cumulative"]).optional(),
});
export type MonitoringPreparedSeriesSetupV1 = z.infer<typeof MonitoringPreparedSeriesSetupV1Schema>;
export const MonitoringPreparedImportRequestV1Schema = z.strictObject({
  workspaceRef: SourceIngestionWorkspaceRefV1Schema,
  groups: z.array(MonitoringPreparedSeriesSetupV1Schema).min(1).max(50),
  excludedPointIds: z.array(text).max(1000),
});
export type MonitoringPreparedImportRequestV1 = z.infer<
  typeof MonitoringPreparedImportRequestV1Schema
>;

export const MonitoringImportItemV1Schema = z.strictObject({
  pointId: text,
  status: z.enum(["queued", "running", "succeeded", "failed"]),
  monitoringSeriesRef: MonitoringSeriesRefV1Schema,
  monitoringBatchRef: MonitoringBatchRefV1Schema.optional(),
  errorCode: text.optional(),
});
export const MonitoringImportJobV1Schema = z.strictObject({
  jobId: IdentifierSchema,
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
  items: z.array(MonitoringImportItemV1Schema).max(50),
});
export type MonitoringImportJobV1 = z.infer<typeof MonitoringImportJobV1Schema>;
export const MonitoringWorkspaceQueryV1Schema = z.strictObject({
  queryId: IdentifierSchema,
  requestedAt: IsoDateTimeSchema,
  payload: z.discriminatedUnion("kind", [
    z.strictObject({
      kind: z.literal("preview-prepared"),
      input: MonitoringPreparedImportRequestV1Schema,
    }),
    z.strictObject({ kind: z.literal("preview"), input: MonitoringImportRequestV1Schema }),
    z.strictObject({ kind: z.literal("jobs") }),
    z.strictObject({ kind: z.literal("job"), jobId: IdentifierSchema }),
    z.strictObject({
      kind: z.literal("policies"),
      monitoringSeriesRef: MonitoringSeriesRefV1Schema,
    }),
    z.strictObject({
      kind: z.literal("samples"),
      monitoringBatchRef: MonitoringBatchRefV1Schema,
      after: samplePosition.optional(),
    }),
    z.strictObject({
      kind: z.literal("series-observations"),
      monitoringSeriesRef: MonitoringSeriesRefV1Schema,
      before: IsoDateTimeSchema.optional(),
    }),
  ]),
});
export type MonitoringWorkspaceQueryV1 = z.infer<typeof MonitoringWorkspaceQueryV1Schema>;
export const MonitoringWorkspaceCommandV1Schema = z.strictObject({
  schemaVersion: z.literal("1"),
  commandId: IdentifierSchema,
  idempotencyKey: IdentifierSchema,
  issuedAt: IsoDateTimeSchema,
  payload: z.discriminatedUnion("kind", [
    z.strictObject({
      kind: z.literal("commit-import"),
      jobId: IdentifierSchema,
      input: MonitoringImportRequestV1Schema,
    }),
    z.strictObject({
      kind: z.literal("commit-prepared-import"),
      jobId: IdentifierSchema,
      input: MonitoringPreparedImportRequestV1Schema,
    }),
    z.strictObject({ kind: z.literal("retry-import"), jobId: IdentifierSchema }),
    z.strictObject({ kind: z.literal("revise-series"), setup: MonitoringSeriesSetupV1Schema }),
    z.strictObject({
      kind: z.literal("register-policy"),
      monitoringSeriesRef: MonitoringSeriesRefV1Schema,
      policyRef: VersionReferenceSchema,
      settings: MonitoringCalculationSettingsV1Schema,
    }),
    z.strictObject({
      kind: z.literal("freeze-snapshot"),
      monitoringSeriesRef: MonitoringSeriesRefV1Schema,
      availabilityPolicyRef: VersionReferenceSchema,
      cutoff: IsoDateTimeSchema,
    }),
  ]),
});
export type MonitoringWorkspaceCommandV1 = z.infer<typeof MonitoringWorkspaceCommandV1Schema>;
export const MonitoringWorkspaceResultV1Schema = z.strictObject({
  kind: z.literal("succeeded"),
  result: z.discriminatedUnion("kind", [
    z.strictObject({
      kind: z.literal("preview"),
      valid: z.boolean(),
      sampleCount: z.number().int().nonnegative(),
      groups: z
        .array(z.strictObject({ pointId: text, sampleCount: z.number().int().nonnegative() }))
        .max(50),
      issues: z
        .array(
          z.strictObject({
            row: z.number().int().nonnegative(),
            code: text,
            pointId: text.optional(),
          }),
        )
        .max(50),
      rows: z
        .array(
          z.strictObject({
            row: positive,
            pointId: z.string(),
            sampledAt: z.string(),
            value: z.string(),
            unit: z.string(),
            canonicalValue: z.number().finite().optional(),
            canonicalUnit: unit.optional(),
            availableAt: z.string(),
          }),
        )
        .max(50),
    }),
    z.strictObject({ kind: z.literal("jobs"), jobs: z.array(MonitoringImportJobV1Schema).max(50) }),
    z.strictObject({ kind: z.literal("job"), job: MonitoringImportJobV1Schema }),
    z.strictObject({
      kind: z.literal("policies"),
      policies: z
        .array(
          z.strictObject({
            policyRef: VersionReferenceSchema,
            settings: MonitoringCalculationSettingsV1Schema,
          }),
        )
        .max(50),
    }),
    z.strictObject({
      kind: z.literal("samples"),
      monitoringBatchRef: MonitoringBatchRefV1Schema,
      items: z.array(sampleView).max(50),
      next: samplePosition.optional(),
    }),
    z.strictObject({
      kind: z.literal("series-observations"),
      monitoringSeriesRef: MonitoringSeriesRefV1Schema,
      items: z
        .array(
          sampleView.extend({
            monitoringBatchRef: MonitoringBatchRefV1Schema,
            previousSampleVersionRef: sampleView.shape.sampleVersionRef.optional(),
          }),
        )
        .max(50),
      conflictingTimes: z.array(IsoDateTimeSchema).max(50).optional(),
      nextBefore: IsoDateTimeSchema.optional(),
    }),
    z.strictObject({ kind: z.literal("series"), monitoringSeriesRef: MonitoringSeriesRefV1Schema }),
    z.strictObject({ kind: z.literal("policy"), policyRef: VersionReferenceSchema }),
    z.strictObject({
      kind: z.literal("snapshot"),
      monitoringSnapshotRef: MonitoringSnapshotRefV1Schema,
    }),
  ]),
});
export type MonitoringWorkspaceResultV1 = z.infer<typeof MonitoringWorkspaceResultV1Schema>;
export interface MonitoringWorkspaceSessionV1 {
  readonly projectId: string;
  readonly sessionToken: string;
}
export interface MonitoringWorkspacePortV1 {
  read(
    request: MonitoringWorkspaceQueryV1 & MonitoringWorkspaceSessionV1,
  ): Promise<MonitoringWorkspaceResultV1>;
  execute(
    request: MonitoringWorkspaceCommandV1 & MonitoringWorkspaceSessionV1,
  ): Promise<MonitoringWorkspaceResultV1>;
}
