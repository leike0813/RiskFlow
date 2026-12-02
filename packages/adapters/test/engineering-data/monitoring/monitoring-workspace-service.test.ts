import { describe, expect, it, vi } from "vitest";
import { normalizeMonitoringMeasurement } from "@riskflow/core/engineering-data/monitoring";
import {
  MonitoringImportRequestV1Schema,
  type NormalizedMonitoringDeliveryV1,
} from "@riskflow/contracts/engineering-workspace";
import type { EvidenceReference, EvidenceReferenceV2 } from "@riskflow/contracts/common";
import { StructuredDocumentJsonLdV1Schema } from "@riskflow/core/engineering-data/document-conversion";
import {
  mapMonitoringTableV1,
  MonitoringWorkspaceServiceV1,
} from "../../../src/engineering-data/monitoring/monitoring-workspace-service.js";
import { bindPostgresTransaction } from "../../../src/postgres/transaction-unit.js";

const at = "2030-01-01T00:00:00Z";
const input = MonitoringImportRequestV1Schema.parse({
  table: {
    sourceVersionRef: { kind: "source-version", reference: { entityId: "source", versionId: "1" } },
    tableId: "table",
  },
  headerRow: 1,
  columns: {
    sourceSampleKey: 1,
    pointId: 2,
    sampledAt: 3,
    value: 4,
    unit: 5,
    availableAt: 6,
    reportedQuality: 7,
  },
  excludedPointIds: [],
  groups: [
    {
      pointId: "SUP-01",
      monitoringSeriesRef: {
        kind: "monitoring-series",
        reference: { entityId: "SUP-01", versionId: "1" },
      },
      expectedVersion: "none",
      projectRevisionRef: {
        kind: "project-revision",
        reference: { entityId: "project", versionId: "1" },
      },
      spatialScopeRef: { kind: "spatial-scope", reference: { entityId: "scope", versionId: "1" } },
      monitoringObject: "SUP-01",
      monitoringIndicator: "支护结构变形",
      parameterCode: "cumulative",
      canonicalUnit: "mm",
      unitConversions: [],
      validFrom: at,
    },
  ],
});
const table = (rows: unknown[][]) =>
  ({
    artifactRef: {
      kind: "content-artifact",
      reference: { entityId: "artifact", versionId: `sha256:${"a".repeat(64)}` },
    },
    segmentSetRef: {
      kind: "source-segment-set",
      reference: { entityId: "segments", versionId: "1" },
    },
    fields: rows.flatMap((values, r) =>
      values.map((value, c) => ({
        fieldId: `field-cell-${r + 2}-${c + 1}`,
        tableId: "table",
        sheet: "csv",
        row: r + 2,
        column: c + 1,
        value,
      })),
    ),
    document: {
      textBlocks: rows.flatMap((values, r) =>
        values.map((_, c) => ({
          sourceBlockId: `cell-${r + 2}-${c + 1}`,
          sourceSegmentId: `source-chapter-row_${r + 2}`,
        })),
      ),
    },
  }) as unknown as Parameters<typeof mapMonitoringTableV1>[1];
const raw = ["sample-1", "SUP-01", at, 6199.2, "mm", "2030-01-02T00:00:00Z", "待复核"];
describe("monitoring workspace mapping", () => {
  it("preserves source time, quality, raw value and evidence while calculating a separate canonical value", () => {
    const transform = {
      kind: "baseline-difference" as const,
      baselineValue: 6200,
      baselineUnit: "mm",
      direction: "baseline-minus-reading" as const,
      evidenceReferences: [
        {
          sourceVersion: { entityId: "baseline", versionId: "1" },
          locator: { sourceSegmentId: "baseline-chapter-cell" },
        },
      ],
    };
    const result = mapMonitoringTableV1(input, table([raw]), new Map([["SUP-01", transform]]));
    expect(result.preview.valid).toBe(true);
    const sample = result.samples.get("SUP-01")![0]!;
    expect(sample.value).toBe(6199.2);
    expect(sample.sourceMetadata).toMatchObject({
      availableAt: "2030-01-02T00:00:00.000Z",
      reportedQuality: "待复核",
    });
    expect(sample.evidenceReferences[0]?.sourceVersion).toEqual(
      input.table.sourceVersionRef.reference,
    );
    expect(
      normalizeMonitoringMeasurement(sample.value, sample.unit, "mm", [], transform),
    ).toBeCloseTo(0.8);
  });
  it.each([
    ["ambiguous time", [...raw.slice(0, 2), "2030-01-01 12:00", ...raw.slice(3)]],
    ["invalid calendar time", [...raw.slice(0, 2), "2030-02-30T00:00:00Z", ...raw.slice(3)]],
    ["invalid availability date", [...raw.slice(0, 5), "2030-02-30T00:00:00Z", raw[6]]],
    ["boolean value", [...raw.slice(0, 3), true, ...raw.slice(4)]],
    ["missing value", [...raw.slice(0, 3), "", ...raw.slice(4)]],
    ["unmapped unit", [...raw.slice(0, 4), "cm", ...raw.slice(5)]],
    ["missing available time", [...raw.slice(0, 5), "", raw[6]]],
  ])("rejects %s", (_name, row) => {
    expect(mapMonitoringTableV1(input, table([row]), new Map()).preview.valid).toBe(false);
  });
  it("rejects duplicate keys/time and unconfigured points unless explicitly excluded", () => {
    expect(
      mapMonitoringTableV1(input, table([raw, raw]), new Map()).preview.issues.some(
        (i) => i.code === "DUPLICATE_SAMPLE",
      ),
    ).toBe(true);
    const other = ["sample-2", "OTHER", ...raw.slice(2)];
    expect(mapMonitoringTableV1(input, table([raw, other]), new Map()).preview.valid).toBe(false);
    expect(
      mapMonitoringTableV1(
        { ...input, excludedPointIds: ["OTHER"] },
        table([raw, other]),
        new Map(),
      ).preview.valid,
    ).toBe(true);
  });
  it("bounds the visible preview without dropping source samples", () => {
    const rows = Array.from({ length: 80 }, (_, i) => [
      "sample-" + i,
      "SUP-01",
      new Date(Date.parse(at) + i * 1000).toISOString(),
      i,
      "mm",
      raw[5],
      raw[6],
    ]);
    const result = mapMonitoringTableV1(input, table(rows), new Map());
    expect(result.preview.valid).toBe(true);
    expect(result.preview.rows).toHaveLength(50);
    expect(result.samples.get("SUP-01")).toHaveLength(80);
  });
});

const workspace = () => {
  const mapped = table([raw]);
  const group = input.groups[0]!;
  const authorization = {
    schemaVersion: "1",
    actorId: "actor",
    projectId: "project",
    authorizationContextRef: {
      kind: "authorization-context",
      reference: { entityId: "auth", versionId: "1" },
    },
    grantedCapabilities: ["engineering-data.write", "engineering-data.read"],
    spatialScopeRefs: [group.spatialScopeRef],
    sourceAccessGrantRefs: [],
    authorizationPolicyRef: { entityId: "policy", versionId: "1" },
    decidedAt: at,
    invocation: { kind: "human" },
  };
  const document = StructuredDocumentJsonLdV1Schema.parse({
    "@context": { "@version": 1.1, riskflow: "urn:riskflow:structured-document:v1#" },
    "@id": "document",
    "@type": "riskflow:StructuredDocument",
    schemaVersion: "1",
    metadata: {
      projectId: "project",
      sourceId: "source",
      sourceItemId: "item",
      mediaType: "text/csv",
    },
    textBlocks: mapped.document.textBlocks.map((b, i) => ({
      ...b,
      blockId: `block-${i}`,
      sequence: i + 1,
      text: "cell",
      headingPath: [],
      sourceVersionRef: input.table.sourceVersionRef,
    })),
    evidenceFragments: [
      {
        evidenceId: "evidence",
        sourceVersionRef: input.table.sourceVersionRef,
        sourceSegmentId: "source-chapter-row_2",
        textBlockIds: ["block-0"],
      },
    ],
    entities: [{ entityId: "document", entityType: "document" }],
    relations: [],
    tableFields: mapped.fields,
  });
  let leaseValid = true;
  const row = {
    job_id: "job",
    project_id: "project",
    actor_id: "actor",
    attempt: 1,
    created_at: at,
    updated_at: at,
    input: { input, tables: {}, work: {} },
    items: [
      { pointId: group.pointId, status: "queued", monitoringSeriesRef: group.monitoringSeriesRef },
    ],
  };
  const builder = () => {
    let update = false;
    const q = {
      selectAll: () => q,
      where: () => q,
      orderBy: () => q,
      forUpdate: () => q,
      skipLocked: () => q,
      limit: () => q,
      set: () => {
        update = true;
        return q;
      },
      executeTakeFirst: async () => (update ? { numUpdatedRows: leaseValid ? 1n : 0n } : row),
      execute: async () => [],
    };
    return q;
  };
  const db = {
    selectFrom: builder,
    updateTable: builder,
    transaction: () => ({ execute: async (f: (tx: unknown) => unknown) => f(db) }),
  };
  const authorize = vi.fn(async (...args: unknown[]) => ({
    context: {
      ...authorization,
      grantedCapabilities: [
        (args[0] as { branch?: string } | undefined)?.branch === "engineering-data.source-catalog"
          ? "engineering-data.read"
          : "engineering-data.write",
      ],
    },
    redacted: false,
  }));
  const options = {
    db,
    access: {
      readCurrentSpatialScopeRef: async () => group.spatialScopeRef,
      authorize,
      authorizeBusinessAction: authorize,
    },
    source: {
      readSourceVersion: async () => ({
        accessStatus: "ready",
        spatialScopeRefs: [group.spatialScopeRef],
      }),
    },
    converter: {
      listBySourceVersion: async () => [
        {
          input: { kind: "csv" },
          jsonLdArtifactRef: mapped.artifactRef,
          sourceSegmentSetRef: mapped.segmentSetRef,
        },
      ],
    },
    readManifest: async () => ({
      content: { byteLength: 4096 },
      purposeCode: "engineering-data.convert-document",
    }),
    artifactStore: {
      open: async () => ({
        content: (async function* () {
          yield Buffer.from(JSON.stringify(document));
        })(),
        completed: Promise.resolve(),
      }),
      put: vi.fn(async () => ({ artifactRef: mapped.artifactRef })),
    },
    monitoring: {
      reviseSeries: vi.fn(async () => ({ kind: "succeeded" })),
      registerBatch: vi.fn(async () => ({
        kind: "succeeded",
        result: {
          kind: "register-monitoring-batch",
          monitoringBatchRef: {
            kind: "monitoring-batch",
            reference: { entityId: "batch", versionId: "1" },
          },
        },
      })),
      readBatchDefinition: vi.fn(async () => ({
        monitoringSeriesRef: group.monitoringSeriesRef,
        spatialScopeRef: group.spatialScopeRef,
        sourceVersionRef: input.table.sourceVersionRef,
      })),
      readSeriesDefinition: vi.fn(async () => ({
        ...group,
        measurementTransform: {
          evidenceReferences: [{ sourceVersion: { entityId: "baseline", versionId: "1" } }],
        },
      })),
      listSamplesByBatch: vi.fn(async () => []),
    },
  };
  const service = new MonitoringWorkspaceServiceV1(
    options as unknown as ConstructorParameters<typeof MonitoringWorkspaceServiceV1>[0],
  );
  return {
    service,
    options,
    loseLease: () => {
      leaseValid = false;
    },
  };
};

describe("monitoring workspace action boundaries", () => {
  it.each(["series", "artifact"] as const)(
    "stops after losing its lease during %s",
    async (stage) => {
      const { service, options, loseLease } = workspace();
      if (stage === "series")
        options.monitoring.reviseSeries.mockImplementationOnce(async () => {
          loseLease();
          return { kind: "succeeded" };
        });
      else
        options.artifactStore.put.mockImplementationOnce(async () => {
          loseLease();
          return { artifactRef: table([raw]).artifactRef };
        });
      await expect(service.runOnce()).rejects.toMatchObject({ code: "ARTIFACT_INPUT_INVALID" });
      expect(options.monitoring.reviseSeries).toHaveBeenCalledOnce();
      expect(options.artifactStore.put).toHaveBeenCalledTimes(stage === "series" ? 0 : 1);
      expect(options.monitoring.registerBatch).not.toHaveBeenCalled();
    },
  );

  it.each(["source", "baseline"])(
    "does not return batch samples when %s is revoked",
    async (revoked) => {
      const { service, options } = workspace();
      const allowed = await options.access.authorize();
      options.access.authorize.mockImplementation(async (...args: unknown[]) => {
        const request = args[0] as {
          requestedSourceVersionRefs: { reference: { entityId: string } }[];
        };
        if (request.requestedSourceVersionRefs.some((r) => r.reference.entityId === revoked))
          throw { code: "ARTIFACT_ACCESS_DENIED" };
        return allowed;
      });
      await expect(
        service.read({
          queryId: "samples",
          requestedAt: at,
          projectId: "project",
          sessionToken: "session",
          payload: {
            kind: "samples",
            monitoringBatchRef: {
              kind: "monitoring-batch",
              reference: { entityId: "batch", versionId: "1" },
            },
          },
        }),
      ).rejects.toMatchObject({ code: "ARTIFACT_ACCESS_DENIED" });
      expect(options.monitoring.listSamplesByBatch).not.toHaveBeenCalled();
    },
  );
});

const preparedWorkspace = (
  status: "queued" | "failed" = "queued",
  sourceValueKind?: "cumulative",
) => {
  const observation = ["sample-1", "SUP-01", at, 6199.2, "mm", "2030-01-02T00:00:00Z", "待复核"];
  const baseline = ["base-1", "SUP-01", at, 6200, "mm", "2030-01-02T00:00:00Z", "基准"];
  const mapped = table([observation, baseline]);
  const group = input.groups[0]!;
  const authorization = {
    schemaVersion: "1",
    actorId: "actor",
    projectId: "project",
    authorizationContextRef: {
      kind: "authorization-context",
      reference: { entityId: "auth", versionId: "1" },
    },
    grantedCapabilities: ["engineering-data.write", "engineering-data.read"],
    spatialScopeRefs: [group.spatialScopeRef],
    sourceAccessGrantRefs: [],
    authorizationPolicyRef: { entityId: "policy", versionId: "1" },
    decidedAt: at,
    invocation: { kind: "human" },
  };
  const document = StructuredDocumentJsonLdV1Schema.parse({
    "@context": { "@version": 1.1, riskflow: "urn:riskflow:structured-document:v1#" },
    "@id": "document",
    "@type": "riskflow:StructuredDocument",
    schemaVersion: "1",
    metadata: {
      projectId: "project",
      sourceId: "source",
      sourceItemId: "item",
      mediaType: "text/csv",
    },
    textBlocks: mapped.document.textBlocks.map((b, i) => ({
      ...b,
      blockId: `block-${i}`,
      sequence: i + 1,
      text: "cell",
      headingPath: [],
      sourceVersionRef: input.table.sourceVersionRef,
    })),
    evidenceFragments: [
      {
        evidenceId: "evidence",
        sourceVersionRef: input.table.sourceVersionRef,
        sourceSegmentId: "source-chapter-row_2",
        textBlockIds: ["block-0"],
      },
    ],
    entities: [{ entityId: "document", entityType: "document" }],
    relations: [],
    tableFields: mapped.fields,
  });
  const workspaceRef = {
    kind: "source-ingestion-workspace" as const,
    reference: { entityId: "ingestion-1", versionId: "3" },
  };
  const baselineSourceRef = {
    kind: "source-version" as const,
    reference: { entityId: "baseline-source", versionId: "1" },
  };
  const prepared = {
    schemaVersion: "1" as const,
    workspaceRef,
    reviewRef: { entityId: "review-1", versionId: "1" },
    sources: [
      {
        sourceKey: "s1",
        sourceVersionRef: input.table.sourceVersionRef,
        conversionRef: {
          kind: "structured-document-conversion" as const,
          reference: { entityId: "parse-s1", versionId: "1" },
        },
      },
      {
        sourceKey: "s2",
        sourceVersionRef: baselineSourceRef,
        conversionRef: {
          kind: "structured-document-conversion" as const,
          reference: { entityId: "parse-s2", versionId: "1" },
        },
      },
    ],
    rows: [
      {
        sourceSampleKey: "sample-1",
        pointId: "SUP-01",
        sampledAt: at,
        value: 6199.2,
        unit: "mm",
        sourceMetadata: { availableAt: "2030-01-02T00:00:00.000Z", reportedQuality: "待复核" },
        original: { value: "6199.2", unit: "mm", observedAt: "2030-01-01 00:00" },
        origins: [{ kind: "cell" as const, sourceKey: "s1", tableId: "table", row: 2, column: 4 }],
        correctionIds: ["correction-1"],
      },
    ],
    baselines: [
      {
        pointId: "SUP-01",
        value: 6200,
        unit: "mm",
        direction: "baseline-minus-reading" as const,
        origins: [{ kind: "cell" as const, sourceKey: "s2", tableId: "table", row: 3, column: 4 }],
      },
    ],
  };
  const preparedInput = {
    workspaceRef,
    groups: [{ ...group, ...(sourceValueKind && { sourceValueKind }) }],
    excludedPointIds: [],
  };
  const row = {
    job_id: "job-prepared",
    project_id: "project",
    actor_id: "actor",
    attempt: 1,
    created_at: at,
    updated_at: at,
    input: { mode: "prepared", input: preparedInput, sources: prepared.sources, work: {} },
    status,
    items: [
      {
        pointId: group.pointId,
        status: status === "failed" ? "failed" : "queued",
        monitoringSeriesRef: group.monitoringSeriesRef,
        ...(status === "failed" ? { errorCode: "ARTIFACT_ACCESS_DENIED" } : {}),
      },
    ],
  };
  const builder = () => {
    let update = false;
    const q = {
      selectAll: () => q,
      where: () => q,
      orderBy: () => q,
      forUpdate: () => q,
      skipLocked: () => q,
      limit: () => q,
      set: () => {
        update = true;
        return q;
      },
      executeTakeFirst: async () => (update ? { numUpdatedRows: 1n } : row),
      execute: async () => [],
    };
    return q;
  };
  const db = {
    selectFrom: builder,
    updateTable: builder,
    transaction: () => ({ execute: async (f: (tx: unknown) => unknown) => f(db) }),
  };
  const authorize = vi.fn(async (...args: unknown[]) => ({
    context: {
      ...authorization,
      grantedCapabilities: [
        (args[0] as { branch?: string } | undefined)?.branch === "engineering-data.source-catalog"
          ? "engineering-data.read"
          : "engineering-data.write",
      ],
    },
    redacted: false,
  }));
  const readPrepared = vi.fn(async () => prepared);
  const options = {
    db,
    transactionUnit: {
      execute: async (_command: unknown, apply: (context: unknown) => unknown) => {
        const context = {};
        bindPostgresTransaction(context as never, db as never);
        return apply(context);
      },
    },
    access: {
      readCurrentSpatialScopeRef: async () => group.spatialScopeRef,
      authorize,
      authorizeBusinessAction: authorize,
    },
    source: {
      readSourceVersion: async () => ({
        accessStatus: "ready",
        spatialScopeRefs: [group.spatialScopeRef],
      }),
    },
    converter: {
      readRecordByRef: vi.fn(
        async (_projectId: string, conversionRef: { reference: { entityId: string } }) => ({
          status: "succeeded",
          sourceVersionRef:
            conversionRef.reference.entityId === "parse-s1"
              ? input.table.sourceVersionRef
              : baselineSourceRef,
          input: { kind: "csv" },
          jsonLdArtifactRef: mapped.artifactRef,
          sourceSegmentSetRef: mapped.segmentSetRef,
        }),
      ),
      listBySourceVersion: vi.fn(async () => [
        {
          status: "succeeded",
          jsonLdArtifactRef: {
            kind: "content-artifact",
            reference: { entityId: "newer-different-content", versionId: "2" },
          },
        },
      ]),
    },
    readManifest: async () => ({
      content: { byteLength: 4096 },
      purposeCode: "engineering-data.convert-document",
    }),
    artifactStore: {
      open: async () => ({
        content: (async function* () {
          yield Buffer.from(JSON.stringify(document));
        })(),
        completed: Promise.resolve(),
      }),
      put: vi.fn(async () => ({ artifactRef: mapped.artifactRef })),
    },
    monitoring: {
      reviseSeries: vi.fn(async () => ({ kind: "succeeded" })),
      resolveFileEvidence: vi.fn(
        async (_projectId: string, references: readonly EvidenceReference[]) =>
          references.map(syntheticFileEvidence),
      ),
      registerDelivery: vi.fn(async (command: { delivery: NormalizedMonitoringDeliveryV1 }) => ({
        deliveryRef: {
          kind: "monitoring-delivery",
          reference: { entityId: "delivery", versionId: "1" },
        },
        sourceRef: {
          kind: "file",
          preparedWorkspaceRef: workspaceRef,
          reviewRef: prepared.reviewRef,
        },
        recordedBy: "actor",
        recordedAt: at,
        sequences: [
          {
            monitoringSeriesRef: command.delivery.observations[0]!.monitoringSeriesRef,
            status: "succeeded",
            monitoringBatchRefs: [
              {
                kind: "monitoring-batch",
                reference: { entityId: "batch-v4", versionId: "1" },
              },
            ],
          },
        ],
      })),
      registerBatch: vi.fn(async () => ({
        kind: "succeeded",
        result: {
          kind: "register-monitoring-batch",
          monitoringBatchRef: {
            kind: "monitoring-batch",
            reference: { entityId: "batch", versionId: "1" },
          },
        },
      })),
      readBatchDefinition: vi.fn(async () => ({
        monitoringSeriesRef: group.monitoringSeriesRef,
        spatialScopeRef: group.spatialScopeRef,
        sourceVersionRef: input.table.sourceVersionRef,
      })),
      readSeriesDefinition: vi.fn(async () => ({ ...group })),
      listSamplesByBatch: vi.fn(async () => []),
    },
    readPrepared,
  };
  const service = new MonitoringWorkspaceServiceV1(
    options as unknown as ConstructorParameters<typeof MonitoringWorkspaceServiceV1>[0],
  );
  return { service, options, prepared, preparedInput, baselineSourceRef };
};

const syntheticFileEvidence = (reference: EvidenceReference): EvidenceReferenceV2 => {
  // Synthetic V2 refs: the observation uses a table locator, the baseline a document locator.
  const baseline = reference.sourceVersion.entityId === "baseline-source";
  const role = baseline ? "baseline" : "observation";
  return {
    kind: "file",
    originalRef: {
      kind: "material-original",
      reference: { entityId: `synthetic-${role}-original`, versionId: "1" },
    },
    parseResultRef: {
      kind: "material-parse-result",
      reference: { entityId: `synthetic-${role}-parse`, versionId: "1" },
    },
    locator: {
      sourceSegmentId: reference.locator.sourceSegmentId,
      location: baseline
        ? { kind: "document", headingPath: ["synthetic-baseline-section"] }
        : {
            kind: "table",
            sheet: "synthetic-sheet",
            table: "synthetic-table",
            rowRange: { start: 1, end: 2 },
            columnRange: { start: 3, end: 4 },
          },
    },
  };
};

describe("monitoring prepared import", () => {
  it("keeps cumulative values and baseline evidence through preview and delivery", async () => {
    const { service, options, preparedInput, prepared } = preparedWorkspace("queued", "cumulative");
    const response = await service.read({
      projectId: "project",
      sessionToken: "token",
      queryId: "cumulative-preview",
      requestedAt: at,
      payload: { kind: "preview-prepared", input: preparedInput },
    });
    expect(response.result).toMatchObject({ valid: true, rows: [{ canonicalValue: 6199.2 }] });
    await service.runOnce();
    const revision = options.monitoring.reviseSeries.mock.calls[0]![0];
    expect(revision).not.toHaveProperty("measurementTransform");
    const command = options.monitoring.registerDelivery.mock.calls[0]![0] as {
      delivery: NormalizedMonitoringDeliveryV1;
    };
    const [sample] = command.delivery.observations;
    expect(sample).toMatchObject({
      value: 6199.2,
      sourceProvenance: { baseline: prepared.baselines[0] },
    });
    expect(sample?.evidenceReferences.map((entry) => entry.locator.sourceSegmentId)).toEqual([
      "source-chapter-row_2",
      "source-chapter-row_3",
    ]);
  });
  it("previews the canonical measurement before committing the prepared import", async () => {
    const { service, preparedInput } = preparedWorkspace();
    const response = await service.read({
      projectId: "project",
      sessionToken: "token",
      queryId: "prepared-preview",
      requestedAt: at,
      payload: { kind: "preview-prepared", input: preparedInput },
    });
    expect(response.result.kind).toBe("preview");
    if (response.result.kind !== "preview") return;
    expect(response.result.valid).toBe(true);
    expect(response.result.rows[0]?.canonicalValue).toBeCloseTo(0.8);
  });
  it("delivers confirmed prepared values with V2 file evidence and source provenance", async () => {
    const { service, options, prepared, preparedInput, baselineSourceRef } = preparedWorkspace();
    await service.runOnce();
    expect(options.readPrepared).toHaveBeenCalledWith(
      expect.objectContaining({ workspaceRef: prepared.workspaceRef, actorId: "actor" }),
    );
    expect(options.access.authorize).toHaveBeenCalledWith(
      expect.objectContaining({
        requestedSourceVersionRefs: expect.arrayContaining([
          prepared.sources[0]!.sourceVersionRef,
          prepared.sources[1]!.sourceVersionRef,
        ]),
      }),
    );
    const command = options.monitoring.registerDelivery.mock.calls[0]![0] as {
      delivery: NormalizedMonitoringDeliveryV1;
    };
    const [observation] = command.delivery.observations;
    expect(command.delivery.sourceRef).toEqual({
      kind: "file",
      preparedWorkspaceRef: prepared.workspaceRef,
      reviewRef: prepared.reviewRef,
    });
    expect(observation).toMatchObject({
      recordKey: "sample-1",
      monitoringSeriesRef: preparedInput.groups[0]!.monitoringSeriesRef,
      observedAt: new Date(at).toISOString(),
      value: 6199.2,
      unit: "mm",
      sourceProvenance: {
        preparedWorkspaceRef: prepared.workspaceRef,
        reviewRef: prepared.reviewRef,
        original: {
          value: "6199.2",
          unit: "mm",
          observedAt: "2030-01-01 00:00",
        },
        origins: prepared.rows[0]!.origins,
        correctionIds: ["correction-1"],
        baseline: prepared.baselines[0],
      },
    });
    const requestedEvidence = [
      {
        sourceVersion: prepared.sources[0]!.sourceVersionRef.reference,
        locator: { sourceSegmentId: "source-chapter-row_2" },
      },
      {
        sourceVersion: baselineSourceRef.reference,
        locator: { sourceSegmentId: "source-chapter-row_3" },
      },
    ] satisfies EvidenceReference[];
    expect(observation?.evidenceReferences).toEqual(requestedEvidence.map(syntheticFileEvidence));
    expect(
      observation?.evidenceReferences.map((evidence) => evidence.locator.location.kind),
    ).toEqual(["table", "document"]);
    expect(options.monitoring.resolveFileEvidence).toHaveBeenCalledWith(
      "project",
      requestedEvidence,
    );
    expect(options.monitoring.reviseSeries).toHaveBeenCalledWith(
      expect.objectContaining({
        measurementTransform: expect.objectContaining({ baselineValue: 6200 }),
      }),
    );
    expect(options.monitoring.registerDelivery).toHaveBeenCalledOnce();
    expect(options.monitoring.registerBatch).not.toHaveBeenCalled();
    expect(options.artifactStore.put).not.toHaveBeenCalled();
    expect(options.converter.listBySourceVersion).not.toHaveBeenCalled();
    for (const source of prepared.sources)
      expect(options.converter.readRecordByRef).toHaveBeenCalledWith(
        "project",
        source.conversionRef,
      );
    expect(preparedInput.groups[0]!.pointId).toBe("SUP-01");
  });

  it("keeps the confirmed parse when a newer parse has different cells", async () => {
    const { service, options, prepared, preparedInput } = preparedWorkspace();
    const result = await service.read({
      projectId: "project",
      sessionToken: "session",
      queryId: "frozen-parse",
      requestedAt: at,
      payload: { kind: "preview-prepared", input: preparedInput },
    });
    if (result.result.kind !== "preview") throw new Error("preview required");
    expect(result.result.rows[0]?.value).toBe(String(prepared.rows[0]!.value));
    expect(options.converter.listBySourceVersion).not.toHaveBeenCalled();
  });

  it("requires review for historical prepared input without an exact parse", async () => {
    const { service, options, prepared, preparedInput } = preparedWorkspace();
    Reflect.deleteProperty(prepared.sources[0]!, "conversionRef");
    await expect(
      service.read({
        projectId: "project",
        sessionToken: "session",
        queryId: "missing-parse",
        requestedAt: at,
        payload: { kind: "preview-prepared", input: preparedInput },
      }),
    ).rejects.toMatchObject({ code: "BUSINESS_BLOCKED", blockerKind: "needs-source-review" });
    expect(options.converter.readRecordByRef).not.toHaveBeenCalled();
    expect(options.monitoring.registerDelivery).not.toHaveBeenCalled();
    expect(options.monitoring.registerBatch).not.toHaveBeenCalled();
  });

  it("does not register a delivery when a prepared source is revoked", async () => {
    const { service, options, baselineSourceRef } = preparedWorkspace();
    const allowed = await options.access.authorize();
    options.access.authorize.mockImplementation(async (...args: unknown[]) => {
      const request = args[0] as {
        requestedSourceVersionRefs: { reference: { entityId: string } }[];
      };
      if (
        request.requestedSourceVersionRefs.some(
          (ref) => ref.reference.entityId === baselineSourceRef.reference.entityId,
        )
      )
        throw { code: "ARTIFACT_ACCESS_DENIED" };
      return allowed;
    });
    await service.runOnce();
    expect(options.readPrepared).toHaveBeenCalledOnce();
    expect(options.monitoring.resolveFileEvidence).not.toHaveBeenCalled();
    expect(options.monitoring.registerDelivery).not.toHaveBeenCalled();
    expect(options.monitoring.registerBatch).not.toHaveBeenCalled();
  });

  it("requeues a failed prepared job for explicit continuation", async () => {
    const { service, options } = preparedWorkspace("failed");
    const result = await service.execute({
      schemaVersion: "1",
      commandId: "monitoring-retry-prepared",
      idempotencyKey: "monitoring-retry-prepared",
      issuedAt: at,
      projectId: "project",
      sessionToken: "session",
      payload: { kind: "retry-import", jobId: "job-prepared" },
    });
    expect(result).toMatchObject({ kind: "succeeded", result: { kind: "job" } });
    expect(options.readPrepared).toHaveBeenCalledOnce();
    expect(options.monitoring.registerDelivery).not.toHaveBeenCalled();
    expect(options.monitoring.registerBatch).not.toHaveBeenCalled();
  });
});
