import { describe, expect, it } from "vitest";

import {
  MonitoringAvailabilityPolicyV1Schema,
  MonitoringSampleArtifactEnvelopeV1Schema,
  MonitoringSampleArtifactEnvelopeV2Schema,
  MonitoringSampleArtifactEnvelopeV3Schema,
  MonitoringSampleInputV1Schema,
  MonitoringSampleInputV2Schema,
  MonitoringSampleInputV3Schema,
  MonitoringSampleVersionV3Schema,
  MonitoringStoredSourceMetadataV3Schema,
  MonitoringSeriesReadResultV1Schema,
  MonitoringSeriesRevisionReadV1Schema,
  MonitoringSeriesRevisionV1Schema,
  ReadMonitoringSeriesRevisionQueryV1Schema,
  alignMonitoringSamples,
  computeMonitoringFeatures,
  convertMonitoringValue,
  normalizeMonitoringMeasurement,
  selectMonitoringObservations,
} from "../../src/engineering-data/monitoring/index.js";
import { MonitoringSourceMetadataV2Schema } from "@riskflow/contracts/engineering-workspace";

const seriesRef = {
  kind: "monitoring-series" as const,
  reference: { entityId: "series-1", versionId: "1" },
};
const scopeRef = {
  kind: "spatial-scope" as const,
  reference: { entityId: "scope-1", versionId: "1" },
};

describe("观测更正与冲突选择", () => {
  const sample = (id: string, value: number, prior?: string) => ({
    sampleVersionRef: {
      kind: "monitoring-sample-version" as const,
      reference: { entityId: id, versionId: "1" },
    },
    canonicalValue: value,
    relationKind: prior === undefined ? ("original" as const) : ("correction" as const),
    ...(prior === undefined
      ? {}
      : {
          previousSampleVersionRef: {
            kind: "monitoring-sample-version" as const,
            reference: { entityId: prior, versionId: "1" },
          },
        }),
  });
  it("只替代明确被更正的样本，同值多来源仍保留", () => {
    const original = sample("a", 10);
    const corrected = sample("b", 11, "a");
    expect(selectMonitoringObservations([corrected, original])).toEqual([corrected]);
    const same = sample("c", 11);
    expect(selectMonitoringObservations([original, same, corrected])).toEqual([same, corrected]);
  });
  it("不同来源异值及并行分叉更正不会按到达顺序胜出", () => {
    const original = sample("a", 10);
    for (const values of [
      [original, sample("other", 20)],
      [original, sample("b", 11, "a"), sample("c", 12, "a")],
    ])
      expect(() => selectMonitoringObservations(values)).toThrow(RangeError);
  });
});

const policy = MonitoringAvailabilityPolicyV1Schema.parse({
  availabilityPolicyRef: { entityId: "monitoring-policy", versionId: "1" },
  projectId: "project-1",
  monitoringSeriesRef: seriesRef,
  windowDurationMs: 10_000,
  intervalMs: 1_000,
  maxInterpolationGapMs: 2_000,
  slopeWindowSize: 5,
  accelerationWindowSize: 5,
  frequencyWindowSize: 5,
  anomalyBaselineSize: 2,
  anomalyScaleFloor: 0.1,
  frequencyPowerFloor: 0,
  minimumCoverageRatio: 0.5,
  maxFrequencySamples: 32,
  algorithmVersions: {
    alignment: "alignment-v1",
    slope: "slope-v1",
    acceleration: "acceleration-v1",
    frequency: "frequency-v1",
    anomaly: "anomaly-v1",
  },
  recordedAt: "2030-01-01T00:00:00.000Z",
  audit: { actorId: "actor-1", action: "policy", recordedAt: "2030-01-01T00:00:00.000Z" },
});

const sampleEvidence = [
  {
    locator: { sourceSegmentId: "source-1-1-1" },
    sourceVersion: { entityId: "source-1", versionId: "1" },
  },
];

const sampleAt = (second: number, value: number) => ({
  sourceSampleKey: `sample-${second}`,
  sampledAt: `2030-01-01T00:00:${String(second).padStart(2, "0")}.000Z`,
  value,
  unit: "mm",
  evidenceReferences: sampleEvidence,
});

const sampleAtMillis = (offsetMs: number, value: number) => ({
  sourceSampleKey: `sample-${offsetMs}`,
  sampledAt: new Date(Date.parse("2030-01-01T00:00:00.000Z") + offsetMs).toISOString(),
  value,
  unit: "mm",
  evidenceReferences: sampleEvidence,
});

describe("C14 monitoring features", () => {
  it("keeps the series schema strict and applies explicit affine units", () => {
    expect(
      MonitoringSeriesRevisionV1Schema.safeParse({
        monitoringSeriesRef: seriesRef,
        seriesId: "series-1",
        projectId: "project-1",
        projectRevisionRef: {
          kind: "project-revision",
          reference: { entityId: "project-1", versionId: "1" },
        },
        spatialScopeRef: scopeRef,
        monitoringObject: "settlement sensor",
        monitoringIndicator: "地表沉降",
        parameterCode: "settlement",
        canonicalUnit: "mm",
        unitConversions: [],
        effectivePeriod: { validFrom: "2030-01-01T00:00:00.000Z" },
        recordedAt: "2030-01-01T00:00:00.000Z",
        audit: { actorId: "actor-1", action: "series", recordedAt: "2030-01-01T00:00:00.000Z" },
        unexpected: true,
      }).success,
    ).toBe(false);
    expect(convertMonitoringValue(2, "cm", "mm", [{ fromUnit: "cm", scale: 10, offset: 0 }])).toBe(
      20,
    );
  });

  it("keeps baseline normalization raw and separates V1 and V2 artifacts strictly", () => {
    const transform = {
      kind: "baseline-difference" as const,
      baselineValue: 1_000,
      baselineUnit: "mm",
      direction: "baseline-minus-reading" as const,
      evidenceReferences: sampleEvidence,
    };
    expect(
      normalizeMonitoringMeasurement(
        100.1,
        "cm",
        "mm",
        [{ fromUnit: "cm", scale: 10, offset: 0 }],
        transform,
      ),
    ).toBe(-1);
    expect(
      normalizeMonitoringMeasurement(1, "m", "mm", [{ fromUnit: "m", scale: 1_000, offset: 0 }], {
        ...transform,
        baselineValue: 2,
        baselineUnit: "m",
        direction: "reading-minus-baseline",
      }),
    ).toBe(-1_000);

    const envelope = {
      schemaVersion: "1" as const,
      mediaType: "application/x-ndjson" as const,
      monitoringSeriesRef: seriesRef,
      projectRevisionRef: {
        kind: "project-revision" as const,
        reference: { entityId: "project-1", versionId: "1" },
      },
      spatialScopeRef: scopeRef,
      sourceVersionRef: {
        kind: "source-version" as const,
        reference: sampleEvidence[0]!.sourceVersion,
      },
      sourceSegmentSetRef: {
        kind: "source-segment-set" as const,
        reference: { entityId: "source-1", versionId: "1" },
      },
      productionStrategyRef: { entityId: "monitoring-production", versionId: "1" },
      sampleCount: 1,
    };
    const v1Sample = sampleAt(1, 10);
    const sourceMetadata = {
      availableAt: "2030-01-01T00:00:03.000Z",
      reportedQuality: "verified",
    };
    expect(MonitoringSampleArtifactEnvelopeV1Schema.safeParse(envelope).success).toBe(true);
    expect(
      MonitoringSampleArtifactEnvelopeV2Schema.safeParse({
        ...envelope,
        schemaVersion: "2",
      }).success,
    ).toBe(true);
    expect(
      MonitoringSampleArtifactEnvelopeV1Schema.safeParse({
        ...envelope,
        unexpected: true,
      }).success,
    ).toBe(false);
    expect(MonitoringSampleInputV1Schema.safeParse(v1Sample).success).toBe(true);
    expect(MonitoringSampleInputV1Schema.safeParse({ ...v1Sample, sourceMetadata }).success).toBe(
      false,
    );
    expect(MonitoringSampleInputV2Schema.safeParse(v1Sample).success).toBe(false);
    expect(MonitoringSampleInputV2Schema.safeParse({ ...v1Sample, sourceMetadata }).success).toBe(
      true,
    );
    expect(
      MonitoringSampleInputV2Schema.safeParse({
        ...v1Sample,
        sourceMetadata: { ...sourceMetadata, unexpected: true },
      }).success,
    ).toBe(false);
  });

  it.each([
    ["slopeWindowSize", 1],
    ["accelerationWindowSize", 2],
    ["frequencyWindowSize", 1],
  ] as const)("rejects an uncomputable %s", (field, value) => {
    expect(
      MonitoringAvailabilityPolicyV1Schema.safeParse({ ...policy, [field]: value }).success,
    ).toBe(false);
  });

  it("aligns with bounded interpolation and computes deterministic features", () => {
    const samples = Array.from({ length: 10 }, (_, index) => sampleAt(index + 1, (index + 1) * 2));
    const computed = computeMonitoringFeatures({
      samples,
      cutoff: "2030-01-01T00:00:10.000Z",
      canonicalUnit: "mm",
      policy,
    });
    expect(computed.alignedPoints.every((point) => point.status === "available")).toBe(true);
    expect(computed.features.shortTermSlope.value).toBeCloseTo(2, 10);
    expect(computed.features.acceleration.value).toBeCloseTo(0, 10);
    expect(computed.features.dominantFrequency.status).toBe("available");
    expect(computed.features.anomalyScore.status).toBe("available");
    expect(computed.availability).toBe("available");

    const interpolated = alignMonitoringSamples(
      [sampleAt(9, 18), sampleAt(11, 22)],
      "2030-01-01T00:00:10.000Z",
      "mm",
      MonitoringAvailabilityPolicyV1Schema.parse({ ...policy, windowDurationMs: 2_000 }),
    );
    expect(interpolated.at(-1)?.status).toBe("interpolated");
    expect(interpolated.at(-1)?.value).toBe(20);
  });

  it("retains missing grid points and marks a feature unavailable", () => {
    const computed = computeMonitoringFeatures({
      samples: [sampleAt(10, 20)],
      cutoff: "2030-01-01T00:00:10.000Z",
      canonicalUnit: "mm",
      policy: MonitoringAvailabilityPolicyV1Schema.parse({ ...policy, minimumCoverageRatio: 0.9 }),
    });
    expect(computed.alignedPoints.some((point) => point.status === "missing")).toBe(true);
    expect(computed.availability).toBe("unavailable");
    expect(computed.features.shortTermSlope.status).toBe("unavailable");
  });

  it.each([1, 2])("cross-checks the four features for a quadratic scaled by %s", (scale) => {
    const input = {
      samples: [1, 2, 3, 4, 5].map((t) => sampleAt(t, scale * t * t)),
      cutoff: "2030-01-01T00:00:05.000Z",
      canonicalUnit: "mm",
      policy: MonitoringAvailabilityPolicyV1Schema.parse({ ...policy, windowDurationMs: 5_000 }),
    };
    const result = computeMonitoringFeatures(input);
    // t²: OLS 斜率 = 6；相邻斜率 3,5,7,9 的 OLS 斜率 = 2。
    expect(result.features.shortTermSlope.value).toBeCloseTo(6 * scale, 10);
    expect(result.features.acceleration.value).toBeCloseTo(2 * scale, 10);
    // 去均值后 Hann 窗序列为 [0,-3.5,-2,2.5,0]，正频率主峰为 k=1。
    expect(result.features.dominantFrequency.value).toBeCloseTo(1 / 5, 10);
    // 前序基线 [9,16]：median=12.5，MAD=3.5；当前值 25。
    expect(result.features.anomalyScore.value).toBeCloseTo(12.5 / (1.4826 * 3.5), 10);
    expect(computeMonitoringFeatures(input)).toEqual(result);
  });

  it("keeps constant values and uses the MAD floor while reporting partial availability", () => {
    const constant = computeMonitoringFeatures({
      samples: [1, 2, 3, 4, 5].map((t) => sampleAt(t, 7)),
      cutoff: "2030-01-01T00:00:05.000Z",
      canonicalUnit: "mm",
      policy: MonitoringAvailabilityPolicyV1Schema.parse({ ...policy, windowDurationMs: 5_000 }),
    });
    expect(constant.availability).toBe("partial");
    expect(constant.features.dominantFrequency.reasonCode).toBe("no-dominant-frequency");
    expect(constant.features.anomalyScore.value).toBe(0);
    // D145：16 点/100ms 恒值 6.8mm 曾因去均值浮点残差误报 0.625Hz 主峰。
    const constant16 = computeMonitoringFeatures({
      samples: Array.from({ length: 16 }, (_, index) => sampleAtMillis(index * 100, 6.8)),
      cutoff: "2030-01-01T00:00:01.500Z",
      canonicalUnit: "mm",
      policy: MonitoringAvailabilityPolicyV1Schema.parse({
        ...policy,
        windowDurationMs: 1_600,
        intervalMs: 100,
        frequencyWindowSize: 16,
        frequencyPowerFloor: 0,
      }),
    });
    expect(constant16.alignedPoints).toHaveLength(16);
    expect(constant16.features.dominantFrequency.status).toBe("unavailable");
    expect(constant16.features.dominantFrequency.reasonCode).toBe("no-dominant-frequency");
    expect(constant16.features.dominantFrequency.inputCount).toBe(16);
    expect(constant16.availability).toBe("partial");
    // 有限数值检查先于恒值短路：求和溢出的恒值窗口仍是 numeric-degenerate。
    const overflowing = computeMonitoringFeatures({
      samples: Array.from({ length: 16 }, (_, index) => sampleAtMillis(index * 100, 1e308)),
      cutoff: "2030-01-01T00:00:01.500Z",
      canonicalUnit: "mm",
      policy: MonitoringAvailabilityPolicyV1Schema.parse({
        ...policy,
        windowDurationMs: 1_600,
        intervalMs: 100,
        frequencyWindowSize: 16,
      }),
    });
    expect(overflowing.features.dominantFrequency.status).toBe("unavailable");
    expect(overflowing.features.dominantFrequency.reasonCode).toBe("numeric-degenerate");
    const short = computeMonitoringFeatures({
      samples: [sampleAt(3, 7), sampleAt(4, 7), sampleAt(5, 8)],
      cutoff: "2030-01-01T00:00:05.000Z",
      canonicalUnit: "mm",
      policy: MonitoringAvailabilityPolicyV1Schema.parse({
        ...policy,
        windowDurationMs: 5_000,
        slopeWindowSize: 2,
      }),
    });
    expect(short.availability).toBe("partial");
    expect(short.features.shortTermSlope.value).toBe(1);
    expect(short.features.acceleration.status).toBe("unavailable");
    expect(short.features.anomalyScore.value).toBe(10);
    expect(short.alignedPoints.at(-1)?.value).toBe(8);
  });

  it("chooses the lowest frequency when positive-frequency powers tie", () => {
    const result = computeMonitoringFeatures({
      // 去均值、Hann 加窗后只有一个非零项，全部频点功率相同。
      samples: [0, 2, 1, 1].map((value, index) => sampleAt(index + 1, value)),
      cutoff: "2030-01-01T00:00:04.000Z",
      canonicalUnit: "mm",
      policy: MonitoringAvailabilityPolicyV1Schema.parse({
        ...policy,
        windowDurationMs: 4_000,
        frequencyWindowSize: 4,
      }),
    });
    expect(result.features.dominantFrequency.value).toBe(1 / 4);
  });
});

describe("C14 monitoring series reader contract", () => {
  const revisionRef = {
    kind: "monitoring-series" as const,
    reference: { entityId: "series-1", versionId: "2" },
  };
  const projection = {
    monitoringSeriesRef: revisionRef,
    seriesId: "series-1",
    projectId: "project-1",
    projectRevisionRef: {
      kind: "project-revision" as const,
      reference: { entityId: "project-1", versionId: "1" },
    },
    spatialScopeRef: scopeRef,
    monitoringObject: "settlement sensor",
    monitoringIndicator: "地表沉降",
    parameterCode: "settlement",
    canonicalUnit: "mm",
    unitConversions: [{ fromUnit: "cm", scale: 10, offset: 0 }],
    effectivePeriod: { validFrom: "2030-01-01T00:00:00.000Z" },
    recordedAt: "2030-01-01T00:00:00.000Z",
    previousRevisionRef: {
      kind: "monitoring-series" as const,
      reference: { entityId: "series-1", versionId: "1" },
    },
    status: "current" as const,
  };
  const authorization = {
    schemaVersion: "1" as const,
    authorizationContextRef: {
      kind: "authorization-context" as const,
      reference: { entityId: "auth-read", versionId: "1" },
    },
    actorId: "account-1",
    projectId: "project-1",
    grantedCapabilities: ["engineering-data.read" as const],
    spatialScopeRefs: [scopeRef],
    sourceAccessGrantRefs: [],
    authorizationPolicyRef: { entityId: "access-policy", versionId: "v1" },
    decidedAt: "2030-01-01T00:00:00.000Z",
    invocation: { kind: "human" as const },
  };
  const query = {
    queryId: "read-1",
    projectId: "project-1",
    actorId: "account-1",
    requestedAt: "2030-01-01T00:00:00.000Z",
    authorization,
    monitoringSeriesRef: revisionRef,
  };

  it("accepts only the bounded revision projection", () => {
    expect(MonitoringSeriesRevisionReadV1Schema.safeParse(projection).success).toBe(true);
    expect(
      MonitoringSeriesReadResultV1Schema.safeParse({ kind: "succeeded", result: projection })
        .success,
    ).toBe(true);
    for (const forbidden of [
      "audit",
      "value",
      "canonicalValue",
      "samples",
      "alignedPoints",
      "features",
      "evidenceReferences",
    ]) {
      expect(
        MonitoringSeriesRevisionReadV1Schema.safeParse({ ...projection, [forbidden]: [] }).success,
      ).toBe(false);
    }
    expect(
      MonitoringSeriesRevisionReadV1Schema.safeParse({ ...projection, status: "archived" }).success,
    ).toBe(false);
    expect(
      MonitoringSeriesRevisionReadV1Schema.safeParse({ ...projection, seriesId: "series-2" })
        .success,
    ).toBe(false);
    expect(
      MonitoringSeriesRevisionReadV1Schema.safeParse({
        ...projection,
        canonicalUnit: "cm",
      }).success,
    ).toBe(false);
  });

  it("binds the reader query to the authorization context and read capability", () => {
    expect(ReadMonitoringSeriesRevisionQueryV1Schema.safeParse(query).success).toBe(true);
    expect(
      ReadMonitoringSeriesRevisionQueryV1Schema.safeParse({ ...query, actorId: "account-2" })
        .success,
    ).toBe(false);
    expect(
      ReadMonitoringSeriesRevisionQueryV1Schema.safeParse({ ...query, projectId: "project-2" })
        .success,
    ).toBe(false);
    expect(
      ReadMonitoringSeriesRevisionQueryV1Schema.safeParse({
        ...query,
        authorization: { ...authorization, grantedCapabilities: ["engineering-data.write"] },
      }).success,
    ).toBe(false);
    expect(
      ReadMonitoringSeriesRevisionQueryV1Schema.safeParse({ ...query, unexpected: true }).success,
    ).toBe(false);
  });
});

describe("C14 monitoring V3 prepared provenance", () => {
  const provenance = {
    preparedWorkspaceRef: {
      kind: "source-ingestion-workspace" as const,
      reference: { entityId: "ingestion-1", versionId: "3" },
    },
    reviewRef: { entityId: "review-1", versionId: "1" },
    original: { value: "12.5", unit: "mm", observedAt: "2030-01-01 00:00:00" },
    origins: [{ kind: "cell" as const, sourceKey: "s1", tableId: "t1", row: 2, column: 4 }],
    correctionIds: ["correction-1"],
  };
  const sample = {
    sourceSampleKey: "prepared-1",
    sampledAt: "2030-01-01T00:00:01.000Z",
    value: 12.5,
    unit: "mm",
    evidenceReferences: sampleEvidence,
    sourceMetadata: { availableAt: "2030-01-01T00:00:01.000Z" },
  };
  const envelope = {
    schemaVersion: "3",
    mediaType: "application/x-ndjson",
    monitoringSeriesRef: seriesRef,
    projectRevisionRef: {
      kind: "project-revision" as const,
      reference: { entityId: "project-1", versionId: "1" },
    },
    spatialScopeRef: scopeRef,
    sourceVersionRef: {
      kind: "source-version" as const,
      reference: { entityId: "source-1", versionId: "1" },
    },
    sourceSegmentSetRef: {
      kind: "source-segment-set" as const,
      reference: { entityId: "source-1", versionId: "1" },
    },
    productionStrategyRef: { entityId: "monitoring-prepared-import", versionId: "1" },
    sampleCount: 1,
    preparedWorkspaceRef: provenance.preparedWorkspaceRef,
    reviewRef: provenance.reviewRef,
    sources: [
      {
        sourceKey: "s1",
        sourceVersionRef: {
          kind: "source-version" as const,
          reference: { entityId: "source-1", versionId: "1" },
        },
        sourceSegmentSetRef: {
          kind: "source-segment-set" as const,
          reference: { entityId: "source-1", versionId: "1" },
        },
      },
    ],
  };

  it("keeps V1 and V2 semantics unchanged", () => {
    expect(MonitoringSampleArtifactEnvelopeV2Schema.safeParse(envelope).success).toBe(false);
    expect(
      MonitoringSampleInputV2Schema.safeParse({ ...sample, sourceProvenance: provenance }).success,
    ).toBe(false);
    expect(MonitoringSampleInputV1Schema.safeParse(sample).success).toBe(false);
  });

  it("keeps raw value, position, corrections and effective input in one V3 sample", () => {
    expect(MonitoringSampleArtifactEnvelopeV3Schema.safeParse(envelope).success).toBe(true);
    const parsed = MonitoringSampleInputV3Schema.parse({ ...sample, sourceProvenance: provenance });
    expect(parsed.sourceProvenance.original.value).toBe("12.5");
    expect(parsed.sourceProvenance.correctionIds).toEqual(["correction-1"]);
    expect(parsed.sourceProvenance.origins[0]).toMatchObject({ sourceKey: "s1", row: 2 });
    expect(parsed.value).toBe(12.5);
    expect(MonitoringSampleInputV3Schema.safeParse(sample).success).toBe(false);
    expect(
      MonitoringSampleInputV3Schema.safeParse({
        ...sample,
        sourceProvenance: { ...provenance, origins: [] },
      }).success,
    ).toBe(false);
  });

  it("stores the V3 provenance next to the available time without changing V2 metadata", () => {
    const stored = MonitoringStoredSourceMetadataV3Schema.parse({
      ...sample.sourceMetadata,
      sourceProvenance: provenance,
    });
    expect(stored.availableAt).toBe("2030-01-01T00:00:01.000Z");
    expect(stored.sourceProvenance.original.unit).toBe("mm");
    expect(MonitoringSourceMetadataV2Schema.safeParse(stored).success).toBe(false);
    expect(
      MonitoringSampleVersionV3Schema.safeParse({
        sampleVersionRef: {
          kind: "monitoring-sample-version",
          reference: { entityId: "sample-1", versionId: "1" },
        },
        monitoringBatchRef: {
          kind: "monitoring-batch",
          reference: { entityId: "batch-1", versionId: "1" },
        },
        monitoringSeriesRef: seriesRef,
        sourceSampleKey: "prepared-1",
        sampledAt: "2030-01-01T00:00:01.000Z",
        value: 12.5,
        unit: "mm",
        canonicalValue: 12.5,
        canonicalUnit: "mm",
        relationKind: "original",
        evidenceReferences: sampleEvidence,
        sourceVersionRef: envelope.sourceVersionRef,
        sourceSegmentSetRef: envelope.sourceSegmentSetRef,
        recordedAt: "2030-01-01T00:00:02.000Z",
        sourceMetadata: sample.sourceMetadata,
        sourceProvenance: provenance,
      }).success,
    ).toBe(true);
  });
});
