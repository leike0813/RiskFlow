import { Buffer } from "node:buffer";
import { createHash, randomUUID } from "node:crypto";
import { sql, type Kysely, type Selectable } from "kysely";
import { z } from "zod";
import {
  EvidenceReferenceSchema,
  type EvidenceReference,
  IsoDateTimeSchema,
} from "@riskflow/contracts/common";
import { DomainEventV1Schema, type DomainEventV1 } from "@riskflow/contracts/events";
import {
  MonitoringImportRequestV1Schema,
  MonitoringImportJobV1Schema,
  MonitoringPreparedImportRequestV1Schema,
  MonitoringWorkspaceCommandV1Schema,
  MonitoringWorkspaceQueryV1Schema,
  MonitoringWorkspaceResultV1Schema,
  MonitoringCalculationSettingsV1Schema,
  type MonitoringImportRequestV1,
  type MonitoringPreparedImportRequestV1,
  type MonitoringPreparedSeriesSetupV1,
  type MonitoringSeriesSetupV1,
  type MonitoringWorkspaceCommandV1,
  type MonitoringWorkspaceQueryV1,
  type MonitoringWorkspacePortV1,
  type MonitoringWorkspaceSessionV1,
  type MonitoringWorkspaceResultV1,
  type MonitoringMeasurementTransformV1,
  type SourceIngestionLocationV1,
  type SourceIngestionBaselineResultV1,
} from "@riskflow/contracts/engineering-workspace";
import {
  AuthorizationContextV1Schema,
  ContentArtifactRefV1Schema,
  SourceSegmentSetRefV1Schema,
  EngineeringDataCommandV1Schema,
  EngineeringFreezeCommandV1Schema,
  type AuthorizationContextV1,
  type ModuleBranchV1,
  type SourceVersionRefV1,
  ModuleErrorV1Schema,
  type SourceSegmentSetRefV1,
  type SpatialScopeRefV1,
  type ContentArtifactRefV1,
} from "@riskflow/contracts/ports";
import {
  ArtifactReadRequestV1Schema,
  ArtifactPutCommandV1Schema,
  makeArtifactError,
  type ArtifactStoreV1,
} from "@riskflow/core/artifacts";
import {
  StructuredDocumentJsonLdV1Schema,
  STRUCTURED_DOCUMENT_JSON_LD_MAX_BYTES_V1,
  type StructuredDocumentJsonLdV1,
  type TableFieldV1,
} from "@riskflow/core/engineering-data/document-conversion";
import {
  MonitoringPreparedImportV1Schema,
  MonitoringPreparedSourceV1Schema,
  MonitoringSampleArtifactEnvelopeV3Schema,
  MonitoringSampleInputV2Schema,
  MonitoringSampleInputV3Schema,
  MonitoringSampleArtifactEnvelopeV2Schema,
  ReviseMonitoringSeriesCommandV1Schema,
  RegisterMonitoringAvailabilityPolicyCommandV1Schema,
  normalizeMonitoringMeasurement,
  type MonitoringSampleInputV2,
  type MonitoringSampleInputV3,
  type MonitoringPreparedImportReadRequestV1,
  type MonitoringPreparedImportReadResultV1,
  type MonitoringPreparedImportV1,
} from "@riskflow/core/engineering-data/monitoring";
import {
  AtomicCommandV1Schema,
  ConsumerResultV1Schema,
  type AtomicCommitV1,
} from "@riskflow/core/persistence";
import type { SourceImportServiceOptionsV1 } from "../context-source/source-import-service.js";
import type { SourceDocumentReaderOptionsV1 } from "../context-source/source-document-reader.js";
import { getPostgresTransaction } from "../../postgres/transaction-unit.js";
import type { PostgresDatabase } from "../../postgres/types.js";
import type { PostgresMonitoringStoreV1 } from "./postgres-monitoring-store.js";

type Options = Pick<
  SourceDocumentReaderOptionsV1,
  "access" | "source" | "converter" | "readManifest"
> & {
  db: Kysely<PostgresDatabase>;
  artifactStore: ArtifactStoreV1;
  transactionUnit: SourceImportServiceOptionsV1["transactionUnit"];
  monitoring: PostgresMonitoringStoreV1;
  /** 由宿主注入：读取服务端已解析并按当前权限确认的 prepared 整理结果。 */
  readPrepared?: (
    request: MonitoringPreparedImportReadRequestV1,
  ) => Promise<MonitoringPreparedImportReadResultV1>;
};
type Row = Selectable<PostgresDatabase["business.monitoring_import_jobs"]>;
const frozenTable = z.strictObject({
  artifactRef: ContentArtifactRefV1Schema,
  segmentSetRef: SourceSegmentSetRefV1Schema,
});
type FrozenTable = z.infer<typeof frozenTable>;
type Request = MonitoringWorkspaceSessionV1 & {
  id: string;
  at: string;
  actorId?: string;
  tables?: Record<string, FrozenTable>;
  loaded?: Map<string, Table>;
  prepared?: Map<string, PreparedSource>;
};
type Table = {
  document: StructuredDocumentJsonLdV1;
  fields: TableFieldV1[];
  artifactRef: ContentArtifactRefV1;
  segmentSetRef: NonNullable<
    Awaited<ReturnType<Options["converter"]["listBySourceVersion"]>>[number]["sourceSegmentSetRef"]
  >;
};
type PreparedSource = {
  sourceKey: string;
  sourceVersionRef: SourceVersionRefV1;
  artifactRef: ContentArtifactRefV1;
  segmentSetRef: SourceSegmentSetRefV1;
  document: StructuredDocumentJsonLdV1;
  fields: TableFieldV1[];
};
type RunSample = MonitoringSampleInputV2 | MonitoringSampleInputV3;
type RunPreparation = {
  readonly preview: { readonly valid: boolean };
  readonly transforms: ReadonlyMap<string, MonitoringMeasurementTransformV1>;
  readonly samples: ReadonlyMap<string, readonly RunSample[]>;
  readonly parentRefs: readonly ContentArtifactRefV1[];
  readonly envelopeFor: (group: MonitoringSeriesSetupV1) => unknown;
};
const storedWork = z.record(
  z.string(),
  z.strictObject({
    authorization: AuthorizationContextV1Schema,
    issuedAt: z.iso.datetime({ offset: true }),
  }),
);
const storedInput = z.union([
  z.strictObject({
    mode: z.literal("prepared"),
    input: MonitoringPreparedImportRequestV1Schema,
    sources: z.array(MonitoringPreparedSourceV1Schema).max(50),
    work: storedWork,
  }),
  z.strictObject({
    mode: z.literal("table").default("table"),
    input: MonitoringImportRequestV1Schema,
    tables: z.record(z.string(), frozenTable),
    work: storedWork,
  }),
]);
const json = (value: unknown): never => JSON.stringify(value) as never;
const key = (...values: string[]) =>
  createHash("sha256").update(JSON.stringify(values)).digest("hex").slice(0, 40);
const ref = (jobId: string) => ({
  kind: "query-result" as const,
  reference: { entityId: jobId, versionId: "1" },
});
const denied = () =>
  makeArtifactError("ARTIFACT_ACCESS_DENIED", "monitoring-workspace.authorization");
const invalid = (stage: string) =>
  makeArtifactError("ARTIFACT_INPUT_INVALID", "monitoring-workspace." + stage);
const now = () => new Date().toISOString();
const sourceRefs = (input: MonitoringImportRequestV1) => [
  ...new Map(
    [
      input.table.sourceVersionRef,
      ...input.groups.flatMap((g) => (g.baseline ? [g.baseline.table.sourceVersionRef] : [])),
    ].map((r) => [JSON.stringify(r), r]),
  ).values(),
];
const instant = (value: string): string => {
  // 来源日期必须携带时区，避免宿主时区改变观测事实。
  if (!IsoDateTimeSchema.safeParse(value).success) throw invalid("time");
  return new Date(value).toISOString();
};
const number = (value: string): number => {
  if (
    !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/u.test(value.trim()) ||
    !Number.isFinite(Number(value))
  )
    throw invalid("number");
  return Number(value);
};
const evidence = (
  blocks: ReadonlyMap<string, string>,
  field: TableFieldV1,
  source: SourceVersionRefV1,
) => {
  const block = blocks.get(field.fieldId.replace(/^field-/u, ""));
  if (!block) throw invalid("cell-evidence");
  return { sourceVersion: source.reference, locator: { sourceSegmentId: block } };
};

/** 已登记表格到监测样本的确定性映射；不采用浏览器回传的预览数值。 */
export function mapMonitoringTableV1(
  input: MonitoringImportRequestV1,
  table: Table,
  transforms: ReadonlyMap<string, MonitoringMeasurementTransformV1>,
) {
  const cells = new Map(table.fields.map((f) => [`${f.row}:${f.column}`, f]));
  const blocks = new Map(
    table.document.textBlocks.map((b) => [b.sourceBlockId, b.sourceSegmentId]),
  );
  const read = (row: number, column: number | undefined) =>
    column === undefined ? "" : String(cells.get(`${row}:${column}`)?.value ?? "").trim();
  const rows = [
    ...new Set(table.fields.filter((f) => f.row > input.headerRow).map((f) => f.row)),
  ].sort((a, b) => a - b);
  if (rows.length > 100_000)
    throw makeArtifactError("ARTIFACT_TOO_LARGE", "monitoring-workspace.rows");
  const groups = new Map(input.groups.map((g) => [g.pointId, g]));
  const samples = new Map(input.groups.map((g) => [g.pointId, [] as MonitoringSampleInputV2[]]));
  const issues: { row: number; code: string; pointId?: string }[] = [];
  const preview: {
    row: number;
    pointId: string;
    sampledAt: string;
    value: string;
    unit: string;
    availableAt: string;
  }[] = [];
  const add = (row: number, code: string, pointId?: string) => {
    if (issues.length < 50) issues.push({ row, code, ...(pointId ? { pointId } : {}) });
  };
  if (
    groups.size !== input.groups.length ||
    new Set(input.groups.map((g) => g.monitoringSeriesRef.reference.entityId)).size !==
      input.groups.length
  )
    add(0, "DUPLICATE_GROUP");
  let sampleCount = 0;
  for (const row of rows) {
    const pointId = read(row, input.columns.pointId);
    if (input.excludedPointIds.includes(pointId)) continue;
    sampleCount++;
    const view = {
      row,
      pointId,
      sampledAt: read(row, input.columns.sampledAt),
      value: read(row, input.columns.value),
      unit: read(row, input.columns.unit),
      availableAt: read(row, input.columns.availableAt) || input.availableAt || "",
    };
    if (preview.length < 50) preview.push(view);
    const group = groups.get(pointId);
    if (!group) {
      add(row, "UNMAPPED_POINT", pointId);
      continue;
    }
    try {
      const field = cells.get(`${row}:${input.columns.value}`);
      if (!field || (field.formula !== undefined && field.cachedValue === undefined))
        throw invalid("value-cell");
      const metadata: Record<string, string> = { availableAt: instant(view.availableAt) };
      for (const name of [
        "sourceRecordedAt",
        "reportedQuality",
        "instrument",
        "operator",
        "note",
      ] as const) {
        const value = read(row, input.columns[name]);
        if (value) metadata[name] = name === "sourceRecordedAt" ? instant(value) : value;
      }
      const sample = MonitoringSampleInputV2Schema.parse({
        sourceSampleKey: read(row, input.columns.sourceSampleKey),
        sampledAt: instant(view.sampledAt),
        value: number(view.value),
        unit: view.unit,
        sourceMetadata: metadata,
        evidenceReferences: [evidence(blocks, field, input.table.sourceVersionRef)],
      });
      if (Date.parse(sample.sampledAt) < Date.parse(group.validFrom))
        throw invalid("effective-period");
      normalizeMonitoringMeasurement(
        sample.value,
        sample.unit,
        group.canonicalUnit,
        group.unitConversions,
        transforms.get(pointId),
      );
      samples.get(pointId)!.push(sample);
    } catch {
      add(row, "INVALID_SAMPLE", pointId);
    }
  }
  for (const [pointId, values] of samples) {
    values.sort((a, b) => Date.parse(a.sampledAt) - Date.parse(b.sampledAt));
    if (!values.length) add(0, "EMPTY_GROUP", pointId);
    if (
      new Set(values.map((s) => s.sourceSampleKey)).size !== values.length ||
      new Set(values.map((s) => s.sampledAt)).size !== values.length
    )
      add(0, "DUPLICATE_SAMPLE", pointId);
  }
  return {
    samples,
    preview: {
      kind: "preview" as const,
      valid: issues.length === 0,
      sampleCount,
      groups: [...samples].map(([pointId, s]) => ({ pointId, sampleCount: s.length })),
      issues,
      rows: preview,
    },
  };
}

const monitoringSampleView = (
  sample: Awaited<ReturnType<PostgresMonitoringStoreV1["listSamplesByBatch"]>>[number],
) => ({
  sampleVersionRef: sample.sampleVersionRef,
  sourceSampleKey: sample.sourceSampleKey,
  sampledAt: sample.sampledAt,
  value: sample.value,
  unit: sample.unit,
  canonicalValue: sample.canonicalValue,
  canonicalUnit: sample.canonicalUnit,
  ...(sample.sourceMetadata ? { sourceMetadata: sample.sourceMetadata } : {}),
  ...("sourceProvenance" in sample ? { sourceProvenance: sample.sourceProvenance } : {}),
  evidenceReferences: sample.evidenceReferences,
});

export class MonitoringWorkspaceServiceV1 implements MonitoringWorkspacePortV1 {
  #running = false;
  constructor(private readonly options: Options) {}

  async #authorize(
    r: Request,
    branch: ModuleBranchV1,
    scopes: SpatialScopeRefV1[],
    sources: SourceVersionRefV1[],
    existing?: AuthorizationContextV1,
  ) {
    const resolved = await Promise.all(
      scopes.map((s) =>
        this.options.access.readCurrentSpatialScopeRef(r.projectId, s.reference.entityId),
      ),
    );
    if (resolved.some((s) => !s)) throw denied();
    const invocationId =
      "monitoring-auth-" + key(r.id, branch, JSON.stringify(resolved), JSON.stringify(sources));
    const decision = r.actorId
      ? await this.options.access.authorizeBusinessAction({
          projectId: r.projectId,
          actorId: r.actorId,
          capability:
            branch === "engineering-data.monitoring-snapshot"
              ? "engineering-data.freeze"
              : branch === "engineering-data.register-monitoring-batch"
                ? "engineering-data.write"
                : "engineering-data.read",
          branch,
          invocationId,
          requestedSpatialScopeRefs: resolved as SpatialScopeRefV1[],
          requestedSourceVersionRefs: sources,
          ...(existing ? { authorizationContextRef: existing.authorizationContextRef } : {}),
        })
      : await this.options.access.authorize({
          invocationId,
          projectId: r.projectId,
          branch,
          requestedSpatialScopeRefs: resolved as SpatialScopeRefV1[],
          requestedSourceVersionRefs: sources,
          requestedAt: r.at,
          invocation: { kind: "human-session", sessionToken: r.sessionToken },
        });
    if (decision.redacted) throw denied();
    return existing ?? decision.context;
  }

  async #table(r: Request, selection: MonitoringImportRequestV1["table"]): Promise<Table> {
    const source = await this.options.source.readSourceVersion(
      r.projectId,
      selection.sourceVersionRef,
    );
    if (!source || source.accessStatus !== "ready") throw denied();
    const authorization = await this.#authorize(
      r,
      "engineering-data.source-catalog",
      source.spatialScopeRefs,
      [selection.sourceVersionRef],
    );
    const tableKey = JSON.stringify(selection);
    const loaded = r.loaded?.get(tableKey);
    if (loaded) return loaded;
    let frozen = r.tables?.[tableKey];
    if (!frozen) {
      const conversion = (
        await this.options.converter.listBySourceVersion({
          projectId: r.projectId,
          sourceVersionRef: selection.sourceVersionRef,
          limit: 1,
        })
      )[0];
      if (
        !conversion?.jsonLdArtifactRef ||
        !conversion.sourceSegmentSetRef ||
        !["csv", "xlsx"].includes(conversion.input.kind)
      )
        throw invalid("parsed-table-required");
      frozen = {
        artifactRef: conversion.jsonLdArtifactRef,
        segmentSetRef: conversion.sourceSegmentSetRef,
      };
      if (r.tables) r.tables[tableKey] = frozen;
    }
    const document = await this.#jsonLd(
      r,
      frozen,
      authorization,
      "monitoring-table-" + key(r.id, tableKey, JSON.stringify(frozen)),
    );
    const fields = (document.tableFields ?? []).filter((f) => f.tableId === selection.tableId);
    if (!fields.length) throw invalid("table-not-found");
    const result = {
      document,
      fields,
      artifactRef: frozen.artifactRef,
      segmentSetRef: frozen.segmentSetRef,
    };
    r.loaded?.set(tableKey, result);
    return result;
  }

  async #jsonLd(
    r: Request,
    frozen: FrozenTable,
    authorization: AuthorizationContextV1,
    artifactRequestId: string,
  ): Promise<StructuredDocumentJsonLdV1> {
    const manifest = await this.options.readManifest(r.projectId, frozen.artifactRef);
    if (!manifest || manifest.content.byteLength > STRUCTURED_DOCUMENT_JSON_LD_MAX_BYTES_V1)
      throw invalid("table-size");
    const handle = await this.options.artifactStore.open(
      ArtifactReadRequestV1Schema.parse({
        schemaVersion: "1",
        requestId: artifactRequestId,
        idempotencyKey: artifactRequestId,
        projectId: r.projectId,
        actorId: authorization.actorId,
        requestedAt: r.at,
        purposeCode: manifest.purposeCode,
        requiredCapability: authorization.grantedCapabilities.includes("engineering-data.write")
          ? "engineering-data.write"
          : "engineering-data.read",
        authorization,
        artifactRef: frozen.artifactRef,
      }),
    );
    const chunks: Buffer[] = [];
    let length = 0;
    for await (const chunk of handle.content) {
      length += chunk.byteLength;
      if (length > STRUCTURED_DOCUMENT_JSON_LD_MAX_BYTES_V1) throw invalid("table-size");
      chunks.push(Buffer.from(chunk));
    }
    await handle.completed;
    return StructuredDocumentJsonLdV1Schema.parse(
      JSON.parse(Buffer.concat(chunks).toString("utf8")),
    );
  }

  /** 当前权限复验后读取准备时固定的解析，缺少历史绑定须核对来源。 */
  async #preparedSources(
    r: Request,
    prepared: MonitoringPreparedImportV1,
    authorization: AuthorizationContextV1,
  ): Promise<Map<string, PreparedSource>> {
    const resolved = new Map<string, PreparedSource>();
    for (const source of prepared.sources) {
      const current = await this.options.source.readSourceVersion(
        r.projectId,
        source.sourceVersionRef,
      );
      if (!current || current.accessStatus !== "ready") throw denied();
      if (!source.conversionRef)
        throw ModuleErrorV1Schema.parse({
          code: "BUSINESS_BLOCKED",
          category: "business-blocked",
          retryable: false,
          blockerKind: "needs-source-review",
          blockerRef: prepared.workspaceRef,
          stageCode: "monitoring-prepared.source",
          occurredAt: r.at,
          causalRunId: r.id,
        });
      const conversion = await this.options.converter.readRecordByRef(
        r.projectId,
        source.conversionRef,
      );
      if (
        conversion?.status !== "succeeded" ||
        !conversion.jsonLdArtifactRef ||
        !conversion.sourceSegmentSetRef ||
        JSON.stringify(conversion.sourceVersionRef) !== JSON.stringify(source.sourceVersionRef)
      )
        throw invalid("prepared-source-conversion");
      const frozen = {
        artifactRef: conversion.jsonLdArtifactRef,
        segmentSetRef: conversion.sourceSegmentSetRef,
      };
      const document = await this.#jsonLd(
        r,
        frozen,
        authorization,
        "monitoring-prepared-" + key(r.id, source.sourceKey),
      );
      resolved.set(source.sourceKey, {
        sourceKey: source.sourceKey,
        sourceVersionRef: source.sourceVersionRef,
        artifactRef: frozen.artifactRef,
        segmentSetRef: frozen.segmentSetRef,
        document,
        fields: document.tableFields ?? [],
      });
    }
    return resolved;
  }

  /** 把整理位置还原为已登记来源的真实段证据；无对应段即拒绝。 */
  #originEvidence(
    sources: ReadonlyMap<string, PreparedSource>,
    origins: readonly SourceIngestionLocationV1[],
  ): EvidenceReference[] {
    const found = new Map<string, EvidenceReference>();
    for (const origin of origins) {
      const source = sources.get(origin.sourceKey);
      if (!source) throw invalid("prepared-source-missing");
      const segmentId =
        origin.kind === "cell"
          ? source.document.textBlocks.find(
              (block) =>
                block.sourceBlockId ===
                source.fields
                  .find(
                    (field) =>
                      field.tableId === origin.tableId &&
                      field.row === origin.row &&
                      field.column === origin.column,
                  )
                  ?.fieldId.replace(/^field-/u, ""),
            )?.sourceSegmentId
          : source.document.textBlocks.find((block) => block.sourceBlockId === origin.blockId)
              ?.sourceSegmentId;
      if (!segmentId) throw invalid("prepared-origin-unresolved");
      const reference = EvidenceReferenceSchema.parse({
        sourceVersion: source.sourceVersionRef.reference,
        locator: { sourceSegmentId: segmentId },
      });
      found.set(
        `${reference.sourceVersion.entityId}/${reference.sourceVersion.versionId}/${reference.locator.sourceSegmentId}`,
        reference,
      );
    }
    return [...found.values()];
  }

  async #transform(r: Request, group: MonitoringSeriesSetupV1) {
    if (!group.baseline) return undefined;
    const table = await this.#table(r, group.baseline.table);
    const field = table.fields.find(
      (f) => f.row === group.baseline!.row && f.column === group.baseline!.column,
    );
    if (!field || (field.formula !== undefined && field.cachedValue === undefined))
      throw invalid("baseline-cell");
    return {
      kind: "baseline-difference" as const,
      baselineValue: number(String(field.value ?? "")),
      baselineUnit: group.baseline.unit,
      direction: group.baseline.direction,
      evidenceReferences: [
        evidence(
          new Map(table.document.textBlocks.map((b) => [b.sourceBlockId, b.sourceSegmentId])),
          field,
          group.baseline.table.sourceVersionRef,
        ),
      ],
    };
  }

  async #prepare(r: Request, input: MonitoringImportRequestV1) {
    const preparedRequest = { ...r, tables: r.tables ?? {}, loaded: new Map<string, Table>() };
    await this.#authorize(
      r,
      "engineering-data.register-monitoring-batch",
      input.groups.map((g) => g.spatialScopeRef),
      sourceRefs(input),
    );
    const table = await this.#table(preparedRequest, input.table);
    const transforms = new Map<string, MonitoringMeasurementTransformV1>();
    for (const group of input.groups) {
      const transform = await this.#transform(preparedRequest, group);
      if (transform) transforms.set(group.pointId, transform);
    }
    return {
      table,
      tables: preparedRequest.tables,
      transforms,
      ...mapMonitoringTableV1(input, table, transforms),
    };
  }

  /** 已确认整理结果的确定性准备：读取服务端 prepared、复验全部来源并派生 V3 样本。 */
  async #preparePrepared(r: Request, input: MonitoringPreparedImportRequestV1) {
    const reader = this.options.readPrepared;
    if (!reader) throw invalid("prepared-reader-required");
    const preliminary = await this.#authorize(
      r,
      "engineering-data.register-monitoring-batch",
      [],
      [],
    );
    const raw = await reader({
      projectId: r.projectId,
      actorId: preliminary.actorId,
      authorization: preliminary,
      workspaceRef: input.workspaceRef,
    });
    if (!raw) throw denied();
    const parsed = MonitoringPreparedImportV1Schema.safeParse(raw);
    if (!parsed.success) throw invalid("prepared-invalid");
    const prepared: MonitoringPreparedImportV1 = parsed.data;
    if (JSON.stringify(prepared.workspaceRef) !== JSON.stringify(input.workspaceRef))
      throw invalid("prepared-workspace-mismatch");
    const authorization = await this.#authorize(
      r,
      "engineering-data.register-monitoring-batch",
      input.groups.map((g) => g.spatialScopeRef),
      [
        ...new Map(
          prepared.sources.map((s) => [JSON.stringify(s.sourceVersionRef), s.sourceVersionRef]),
        ).values(),
      ],
    );
    const sources = await this.#preparedSources(r, prepared, authorization);
    const issues: { row: number; code: string; pointId?: string }[] = [];
    const add = (row: number, code: string, pointId?: string) => {
      if (issues.length < 50) issues.push({ row, code, ...(pointId ? { pointId } : {}) });
    };
    const groups = new Map<string, MonitoringPreparedSeriesSetupV1>();
    for (const group of input.groups) {
      if (groups.has(group.pointId)) {
        add(0, "DUPLICATE_GROUP", group.pointId);
        continue;
      }
      groups.set(group.pointId, group);
    }
    const baselines = new Map<string, SourceIngestionBaselineResultV1>();
    for (const baseline of prepared.baselines) {
      if (baselines.has(baseline.pointId)) {
        add(0, "DUPLICATE_BASELINE", baseline.pointId);
        continue;
      }
      baselines.set(baseline.pointId, baseline);
    }
    const transforms = new Map<string, MonitoringMeasurementTransformV1>();
    for (const group of groups.values()) {
      const baseline = baselines.get(group.pointId);
      if (!baseline || group.sourceValueKind === "cumulative") continue;
      transforms.set(group.pointId, {
        kind: "baseline-difference",
        baselineValue: baseline.value,
        baselineUnit: baseline.unit,
        direction: baseline.direction,
        evidenceReferences: this.#originEvidence(sources, baseline.origins),
      });
    }
    const samples = new Map<string, MonitoringSampleInputV3[]>(
      [...groups.keys()].map((pointId) => [pointId, []]),
    );
    const primary = new Map<string, PreparedSource>();
    const preview: {
      row: number;
      pointId: string;
      sampledAt: string;
      value: string;
      unit: string;
      availableAt: string;
      canonicalValue: number;
      canonicalUnit: string;
    }[] = [];
    let sampleCount = 0;
    const rows = prepared.rows.filter((row) => !input.excludedPointIds.includes(row.pointId));
    for (const [index, row] of rows.entries()) {
      sampleCount++;
      const group = groups.get(row.pointId);
      if (!group) {
        add(index + 1, "UNMAPPED_POINT", row.pointId);
        continue;
      }
      const baseline = baselines.get(group.pointId);
      try {
        const sample = MonitoringSampleInputV3Schema.parse({
          sourceSampleKey: row.sourceSampleKey,
          sampledAt: instant(row.sampledAt),
          value: row.value,
          unit: row.unit,
          sourceMetadata: {
            ...row.sourceMetadata,
            availableAt: instant(row.sourceMetadata.availableAt),
          },
          sourceProvenance: {
            preparedWorkspaceRef: prepared.workspaceRef,
            reviewRef: prepared.reviewRef,
            original: row.original,
            origins: row.origins,
            correctionIds: row.correctionIds,
            ...(baseline ? { baseline } : {}),
          },
          evidenceReferences: this.#originEvidence(
            sources,
            baseline && group.sourceValueKind === "cumulative"
              ? [...row.origins, ...baseline.origins]
              : row.origins,
          ),
        });
        if (Date.parse(sample.sampledAt) < Date.parse(group.validFrom))
          throw invalid("effective-period");
        const canonicalValue = normalizeMonitoringMeasurement(
          sample.value,
          sample.unit,
          group.canonicalUnit,
          group.unitConversions,
          transforms.get(group.pointId),
        );
        samples.get(group.pointId)!.push(sample);
        const source = sources.get(row.origins[0]?.sourceKey ?? "");
        if (source && !primary.has(group.pointId)) primary.set(group.pointId, source);
        if (preview.length < 50)
          preview.push({
            row: index + 1,
            pointId: row.pointId,
            sampledAt: sample.sampledAt,
            value: String(row.value),
            unit: row.unit,
            availableAt: sample.sourceMetadata.availableAt,
            canonicalValue,
            canonicalUnit: group.canonicalUnit,
          });
      } catch {
        add(index + 1, "INVALID_SAMPLE", row.pointId);
      }
    }
    for (const [pointId, values] of samples) {
      values.sort((left, right) => Date.parse(left.sampledAt) - Date.parse(right.sampledAt));
      if (!values.length) add(0, "EMPTY_GROUP", pointId);
      if (
        new Set(values.map((s) => s.sourceSampleKey)).size !== values.length ||
        new Set(values.map((s) => s.sampledAt)).size !== values.length
      )
        add(0, "DUPLICATE_SAMPLE", pointId);
    }
    return {
      prepared,
      authorization,
      sources,
      primary,
      transforms,
      samples,
      preview: {
        kind: "preview" as const,
        valid: issues.length === 0,
        sampleCount,
        groups: [...samples].map(([pointId, values]) => ({
          pointId,
          sampleCount: values.length,
        })),
        issues,
        rows: preview,
      },
    };
  }

  async #job(r: Request, jobId: string, actorId: string) {
    const row = await this.options.db
      .selectFrom("business.monitoring_import_jobs")
      .selectAll()
      .where("project_id", "=", r.projectId)
      .where("actor_id", "=", actorId)
      .where("job_id", "=", jobId)
      .executeTakeFirst();
    if (!row) throw denied();
    const state = storedInput.parse(row.input);
    await this.#authorize(
      r,
      "engineering-data.source-catalog",
      state.input.groups.map((g) => g.spatialScopeRef),
      state.mode === "prepared"
        ? state.sources.map((s) => s.sourceVersionRef)
        : sourceRefs(state.input),
    );
    return row;
  }
  #public(row: Row) {
    return MonitoringImportJobV1Schema.parse({
      jobId: row.job_id,
      createdAt: new Date(row.created_at).toISOString(),
      updatedAt: new Date(row.updated_at).toISOString(),
      items: row.items,
    });
  }
  #result(result: unknown) {
    const parsed = MonitoringWorkspaceResultV1Schema.parse({ kind: "succeeded", result });
    if (Buffer.byteLength(JSON.stringify(parsed)) > 512 * 1024) throw invalid("response-size");
    return parsed;
  }

  async read(
    request: MonitoringWorkspaceQueryV1 & MonitoringWorkspaceSessionV1,
  ): Promise<MonitoringWorkspaceResultV1> {
    const query = MonitoringWorkspaceQueryV1Schema.parse({
      queryId: request.queryId,
      requestedAt: request.requestedAt,
      payload: request.payload,
    });
    const r = { ...request, id: query.queryId, at: query.requestedAt };
    const authorization = await this.#authorize(r, "engineering-data.source-catalog", [], []);
    const p = query.payload;
    if (p.kind === "preview-prepared")
      return this.#result((await this.#preparePrepared(r, p.input)).preview);
    if (p.kind === "preview") return this.#result((await this.#prepare(r, p.input)).preview);
    if (p.kind === "job")
      return this.#result({
        kind: "job",
        job: this.#public(await this.#job(r, p.jobId, authorization.actorId)),
      });
    if (p.kind === "jobs") {
      const rows = await this.options.db
        .selectFrom("business.monitoring_import_jobs")
        .selectAll()
        .where("project_id", "=", r.projectId)
        .where("actor_id", "=", authorization.actorId)
        .orderBy("created_at", "desc")
        .limit(50)
        .execute();
      const jobs = [];
      for (const row of rows) {
        await this.#job(r, row.job_id, authorization.actorId);
        jobs.push(this.#public(row));
      }
      return this.#result({ kind: "jobs", jobs });
    }
    if (p.kind === "series-observations") {
      const branch = "engineering-data.monitoring-snapshot-query";
      const seriesAuthorization = await this.#seriesAuthorization(r, p.monitoringSeriesRef, branch);
      const rows = await this.options.monitoring.listSeriesObservations({
        projectId: r.projectId,
        monitoringSeriesRef: p.monitoringSeriesRef,
        ...(p.before ? { before: p.before } : {}),
        visibility: await this.options.access.workspaceVisibility(seriesAuthorization, branch),
      });
      const page = rows.slice(0, 50);
      const nextBefore = rows.length > 50 ? page.at(-1)?.sample.sampledAt : undefined;
      const conflictingTimes = page
        .filter(({ conflicting }) => conflicting)
        .map(({ sample }) => sample.sampledAt)
        .reverse();
      return this.#result({
        kind: "series-observations",
        monitoringSeriesRef: p.monitoringSeriesRef,
        items: page
          .filter(({ conflicting }) => !conflicting)
          .map(({ sample }) => ({
            ...monitoringSampleView(sample),
            monitoringBatchRef: sample.monitoringBatchRef,
            ...(sample.previousSampleVersionRef
              ? {
                  previousSampleVersionRef: sample.previousSampleVersionRef,
                }
              : {}),
          }))
          .reverse(),
        ...(conflictingTimes.length > 0 && { conflictingTimes }),
        ...(nextBefore === undefined ? {} : { nextBefore }),
      });
    }
    if (p.kind === "samples") {
      const batch = await this.options.monitoring.readBatchDefinition(
        r.projectId,
        p.monitoringBatchRef,
      );
      if (!batch) throw denied();
      await this.#seriesAuthorization(
        r,
        batch.monitoringSeriesRef,
        "engineering-data.monitoring-snapshot-query",
      );
      await this.#authorize(
        r,
        "engineering-data.monitoring-snapshot-query",
        [batch.spatialScopeRef],
        "sourceVersionRef" in batch
          ? [batch.sourceVersionRef]
          : batch.deliverySource.sources.map((source) => source.sourceVersionRef),
      );
      const rows = await this.options.monitoring.listSamplesByBatch({
        projectId: r.projectId,
        monitoringBatchRef: p.monitoringBatchRef,
        limit: 51,
        ...(p.after ? { after: p.after } : {}),
      });
      const page = rows.slice(0, 50);
      const last = rows.length > 50 ? page.at(-1) : undefined;
      return this.#result({
        kind: "samples",
        monitoringBatchRef: p.monitoringBatchRef,
        items: page.map(monitoringSampleView),
        ...(last
          ? {
              next: {
                sampledAt: last.sampledAt,
                sampleVersionId: last.sampleVersionRef.reference.entityId,
              },
            }
          : {}),
      });
    }
    await this.#seriesAuthorization(
      r,
      p.monitoringSeriesRef,
      "engineering-data.monitoring-snapshot-query",
    );
    const policies = await this.options.monitoring.listAvailabilityPolicies(
      r.projectId,
      p.monitoringSeriesRef,
    );
    return this.#result({
      kind: "policies",
      policies: policies.map((p) => ({
        policyRef: p.availabilityPolicyRef,
        settings: MonitoringCalculationSettingsV1Schema.parse(
          Object.fromEntries(
            Object.keys(MonitoringCalculationSettingsV1Schema.shape).map((k) => [
              k,
              p[k as keyof typeof p],
            ]),
          ),
        ),
      })),
    });
  }

  async #seriesAuthorization(
    r: Request,
    seriesRef: MonitoringSeriesSetupV1["monitoringSeriesRef"],
    branch: ModuleBranchV1,
  ) {
    const series = await this.options.monitoring.readSeriesDefinition(r.projectId, seriesRef);
    if (!series) throw denied();
    return this.#authorize(
      r,
      branch,
      [series.spatialScopeRef],
      (series.measurementTransform?.evidenceReferences ?? []).map((e) => ({
        kind: "source-version",
        reference: e.sourceVersion,
      })),
    );
  }

  async execute(
    request: MonitoringWorkspaceCommandV1 & MonitoringWorkspaceSessionV1,
  ): Promise<MonitoringWorkspaceResultV1> {
    const command = MonitoringWorkspaceCommandV1Schema.parse({
      schemaVersion: request.schemaVersion,
      commandId: request.commandId,
      idempotencyKey: request.idempotencyKey,
      issuedAt: request.issuedAt,
      payload: request.payload,
    });
    const r = { ...request, id: command.commandId, at: command.issuedAt };
    const p = command.payload;
    if (p.kind === "commit-prepared-import") {
      return this.#commitPrepared(r, command, p);
    }
    if (p.kind === "commit-import" || p.kind === "retry-import") {
      const existingAuth = await this.#authorize(
        r,
        "engineering-data.register-monitoring-batch",
        [],
        [],
      );
      const before =
        p.kind === "retry-import" ? await this.#job(r, p.jobId, existingAuth.actorId) : undefined;
      let input: MonitoringImportRequestV1;
      let tables: Record<string, FrozenTable> | undefined;
      let groups: MonitoringSeriesSetupV1[];
      let authorizedSources: SourceVersionRefV1[];
      let valid: boolean;
      let jobTables: Record<string, FrozenTable> = {};
      if (p.kind === "commit-import") {
        input = p.input;
        const prepared = await this.#prepare(r, input);
        groups = input.groups;
        authorizedSources = sourceRefs(input);
        valid = prepared.preview.valid;
        jobTables = prepared.tables;
      } else {
        const beforeState = storedInput.parse(before!.input);
        if (beforeState.mode === "prepared") {
          const prepared = await this.#preparePrepared(r, beforeState.input);
          groups = beforeState.input.groups;
          authorizedSources = prepared.prepared.sources.map((s) => s.sourceVersionRef);
          valid = prepared.preview.valid;
        } else {
          input = beforeState.input;
          tables = beforeState.tables;
          const prepared = await this.#prepare(
            { ...r, ...(tables === undefined ? {} : { tables }) },
            input,
          );
          groups = input.groups;
          authorizedSources = sourceRefs(input);
          valid = prepared.preview.valid;
          jobTables = prepared.tables;
        }
      }
      if (!valid) throw invalid("mapping");
      const auth = await this.#authorize(
        r,
        "engineering-data.register-monitoring-batch",
        groups.map((g) => g.spatialScopeRef),
        authorizedSources,
      );
      await this.options.transactionUnit.execute(
        AtomicCommandV1Schema.parse({
          projectId: r.projectId,
          commandKind: "monitoring-workspace." + p.kind,
          commandId: command.commandId,
          idempotencyKey: command.idempotencyKey,
          payload: p,
          actorRef: auth.actorId,
          authorizationContextRef: auth.authorizationContextRef,
          issuedAt: command.issuedAt,
        }),
        async (context) => {
          const tx = getPostgresTransaction(context);
          let attempt = 1;
          if (p.kind === "commit-import") {
            await tx
              .insertInto("business.monitoring_import_jobs")
              .values({
                job_id: p.jobId,
                project_id: r.projectId,
                actor_id: auth.actorId,
                input: json({ input, tables: jobTables, work: {} }),
                items: json(
                  input.groups.map((g) => ({
                    pointId: g.pointId,
                    status: "queued",
                    monitoringSeriesRef: g.monitoringSeriesRef,
                  })),
                ),
                status: "queued",
                created_at: now(),
                updated_at: now(),
                lease_until: null,
                lease_owner: null,
                attempt,
              })
              .execute();
          } else {
            const row = await tx
              .selectFrom("business.monitoring_import_jobs")
              .selectAll()
              .where("job_id", "=", p.jobId)
              .where("project_id", "=", r.projectId)
              .where("actor_id", "=", auth.actorId)
              .forUpdate()
              .executeTakeFirst();
            if (!row || row.status !== "failed") throw invalid("retry-state");
            attempt = row.attempt + 1;
            const items = this.#public(row).items.map((i) =>
              i.status === "failed" ? { ...i, status: "queued" as const, errorCode: undefined } : i,
            );
            await tx
              .updateTable("business.monitoring_import_jobs")
              .set({
                items: json(items),
                status: "queued",
                updated_at: now(),
                lease_until: null,
                lease_owner: null,
                attempt,
              })
              .where("job_id", "=", p.jobId)
              .execute();
          }
          const auditEntryId = "monitoring-import-audit-" + key(command.commandId);
          const target = ref(p.jobId);
          const audit = {
            auditEntryId,
            projectId: r.projectId,
            action: "monitoring-workspace." + p.kind,
            targetRef: target,
            actorRef: auth.actorId,
            authorizationContextRef: auth.authorizationContextRef,
            occurredAt: r.at,
            recordedAt: now(),
            version: target.reference,
            commandId: command.commandId,
            idempotencyKey: command.idempotencyKey,
          };
          const event = DomainEventV1Schema.parse({
            schemaVersion: "1",
            eventId: "monitoring-import-event-" + key(p.jobId, String(attempt)),
            eventType: "engineering.monitoring-import-requested.v1",
            eventVersion: 1,
            projectId: r.projectId,
            aggregateRef: target,
            occurredAt: r.at,
            recordedAt: now(),
            causationId: command.commandId,
            correlationId: p.jobId,
            producerCommandId: command.commandId,
            idempotencyKey: command.idempotencyKey,
            authorizationContextRef: auth.authorizationContextRef,
            auditTrailRef: {
              kind: "audit-trail",
              reference: { entityId: auditEntryId, versionId: "1" },
            },
            payload: { jobId: p.jobId },
          });
          return { resultRef: target, audit, events: [event] } satisfies AtomicCommitV1;
        },
      );
      return this.#result({
        kind: "job",
        job: this.#public(await this.#job(r, p.jobId, auth.actorId)),
      });
    }
    if (p.kind === "revise-series") {
      const transform = await this.#transform(r, p.setup);
      const authorization = await this.#authorize(
        r,
        "engineering-data.register-monitoring-batch",
        [p.setup.spatialScopeRef],
        transform
          ? transform.evidenceReferences.map((e) => ({
              kind: "source-version",
              reference: e.sourceVersion,
            }))
          : [],
      );
      await this.#revise(r, p.setup, transform, authorization, command.idempotencyKey);
      return this.#result({ kind: "series", monitoringSeriesRef: p.setup.monitoringSeriesRef });
    }
    const authorization = await this.#seriesAuthorization(
      r,
      p.monitoringSeriesRef,
      p.kind === "freeze-snapshot"
        ? "engineering-data.monitoring-snapshot"
        : "engineering-data.register-monitoring-batch",
    );
    const base = {
      commandId: command.commandId,
      idempotencyKey: command.idempotencyKey,
      projectId: r.projectId,
      actorId: authorization.actorId,
      issuedAt: r.at,
      authorization,
    };
    if (p.kind === "register-policy") {
      const result = await this.options.monitoring.registerAvailabilityPolicy(
        RegisterMonitoringAvailabilityPolicyCommandV1Schema.parse({
          ...base,
          policy: {
            ...p.settings,
            availabilityPolicyRef: p.policyRef,
            projectId: r.projectId,
            monitoringSeriesRef: p.monitoringSeriesRef,
            algorithmVersions: {
              alignment: "linear-v1",
              slope: "least-squares-v1",
              acceleration: "slope-difference-v1",
              frequency: "dft-v1",
              anomaly: "mad-v1",
            },
            recordedAt: r.at,
            audit: {
              actorId: authorization.actorId,
              action: "register-monitoring-policy",
              recordedAt: r.at,
            },
          },
        }),
      );
      if (result.kind === "failed") throw result.error;
      return this.#result({ kind: "policy", policyRef: p.policyRef });
    }
    const freeze = EngineeringFreezeCommandV1Schema.parse({
      ...base,
      kind: "monitoring-snapshot",
      payload: {
        monitoringSeriesRef: p.monitoringSeriesRef,
        availabilityPolicyRef: p.availabilityPolicyRef,
        cutoff: p.cutoff,
      },
    });
    if (freeze.kind !== "monitoring-snapshot") throw invalid("freeze-command");
    const result = await this.options.monitoring.freezeSnapshot(freeze);
    if (result.kind !== "succeeded")
      throw result.kind === "failed" ? result.error : invalid("freeze");
    if (result.result.kind !== "monitoring-snapshot") throw invalid("freeze-result");
    return this.#result({
      kind: "snapshot",
      monitoringSnapshotRef: result.result.monitoringSnapshotRef,
    });
  }

  /** 已确认整理来源的登记：只保存精确 workspace 修订与测点设置，沿既有 job 与 Outbox。 */
  async #commitPrepared(
    r: Request,
    command: MonitoringWorkspaceCommandV1,
    payload: Extract<MonitoringWorkspaceCommandV1["payload"], { kind: "commit-prepared-import" }>,
  ) {
    const prepared = await this.#preparePrepared(r, payload.input);
    if (!prepared.preview.valid) throw invalid("mapping");
    const auth = prepared.authorization;
    await this.options.transactionUnit.execute(
      AtomicCommandV1Schema.parse({
        projectId: r.projectId,
        commandKind: "monitoring-workspace.commit-prepared-import",
        commandId: command.commandId,
        idempotencyKey: command.idempotencyKey,
        payload,
        actorRef: auth.actorId,
        authorizationContextRef: auth.authorizationContextRef,
        issuedAt: command.issuedAt,
      }),
      async (context) => {
        const tx = getPostgresTransaction(context);
        await tx
          .insertInto("business.monitoring_import_jobs")
          .values({
            job_id: payload.jobId,
            project_id: r.projectId,
            actor_id: auth.actorId,
            input: json({
              mode: "prepared",
              input: payload.input,
              sources: prepared.prepared.sources,
              work: {},
            }),
            items: json(
              payload.input.groups.map((g) => ({
                pointId: g.pointId,
                status: "queued",
                monitoringSeriesRef: g.monitoringSeriesRef,
              })),
            ),
            status: "queued",
            created_at: now(),
            updated_at: now(),
            lease_until: null,
            lease_owner: null,
            attempt: 1,
          })
          .execute();
        const auditEntryId = "monitoring-import-audit-" + key(command.commandId);
        const target = ref(payload.jobId);
        const audit = {
          auditEntryId,
          projectId: r.projectId,
          action: "monitoring-workspace.commit-prepared-import",
          targetRef: target,
          actorRef: auth.actorId,
          authorizationContextRef: auth.authorizationContextRef,
          occurredAt: r.at,
          recordedAt: now(),
          version: target.reference,
          commandId: command.commandId,
          idempotencyKey: command.idempotencyKey,
        };
        const event = DomainEventV1Schema.parse({
          schemaVersion: "1",
          eventId: "monitoring-import-event-" + key(payload.jobId, "1"),
          eventType: "engineering.monitoring-import-requested.v1",
          eventVersion: 1,
          projectId: r.projectId,
          aggregateRef: target,
          occurredAt: r.at,
          recordedAt: now(),
          causationId: command.commandId,
          correlationId: payload.jobId,
          producerCommandId: command.commandId,
          idempotencyKey: command.idempotencyKey,
          authorizationContextRef: auth.authorizationContextRef,
          auditTrailRef: {
            kind: "audit-trail",
            reference: { entityId: auditEntryId, versionId: "1" },
          },
          payload: { jobId: payload.jobId },
        });
        return { resultRef: target, audit, events: [event] } satisfies AtomicCommitV1;
      },
    );
    return this.#result({
      kind: "job",
      job: this.#public(await this.#job(r, payload.jobId, auth.actorId)),
    });
  }

  async #revise(
    r: Request,
    group: MonitoringSeriesSetupV1,
    transform: MonitoringMeasurementTransformV1 | undefined,
    authorization: AuthorizationContextV1,
    idempotencyKey: string,
  ) {
    if (
      group.expectedVersion !== "none" &&
      group.expectedVersion.versionId === group.monitoringSeriesRef.reference.versionId
    ) {
      const current = await this.options.monitoring.readSeriesDefinition(
        r.projectId,
        group.monitoringSeriesRef,
      );
      if (
        !current ||
        current.parameterCode !== group.parameterCode ||
        current.canonicalUnit !== group.canonicalUnit ||
        current.monitoringIndicator !== group.monitoringIndicator ||
        current.monitoringObject !== group.monitoringObject ||
        JSON.stringify(current.unitConversions) !== JSON.stringify(group.unitConversions) ||
        JSON.stringify(current.measurementTransform) !== JSON.stringify(transform) ||
        JSON.stringify(current.projectRevisionRef) !== JSON.stringify(group.projectRevisionRef) ||
        JSON.stringify(current.spatialScopeRef) !== JSON.stringify(group.spatialScopeRef) ||
        Date.parse(current.effectivePeriod.validFrom) !== Date.parse(group.validFrom)
      )
        throw invalid("series-definition-mismatch");
      return;
    }
    const result = await this.options.monitoring.reviseSeries(
      ReviseMonitoringSeriesCommandV1Schema.parse({
        monitoringSeriesRef: group.monitoringSeriesRef,
        expectedVersion: group.expectedVersion,
        projectRevisionRef: group.projectRevisionRef,
        spatialScopeRef: group.spatialScopeRef,
        monitoringObject: group.monitoringObject,
        monitoringIndicator: group.monitoringIndicator,
        parameterCode: group.parameterCode,
        canonicalUnit: group.canonicalUnit,
        unitConversions: group.unitConversions,
        commandId: r.id,
        idempotencyKey,
        projectId: r.projectId,
        actorId: authorization.actorId,
        issuedAt: r.at,
        authorization,
        effectivePeriod: { validFrom: group.validFrom },
        ...(transform ? { measurementTransform: transform } : {}),
      }),
    );
    if (result.kind === "failed") throw result.error;
  }

  async consume(event: DomainEventV1) {
    if (event.eventType !== "engineering.monitoring-import-requested.v1") throw invalid("event");
    await this.options.db
      .updateTable("business.monitoring_import_jobs")
      .set({ status: "ready", updated_at: now() })
      .where("project_id", "=", event.projectId)
      .where("job_id", "=", event.payload.jobId)
      .where("status", "=", "queued")
      .execute();
    return ConsumerResultV1Schema.parse({ resultRef: ref(event.payload.jobId), replayed: false });
  }

  async runOnce() {
    if (this.#running) return { processed: 0 };
    this.#running = true;
    let heartbeat: ReturnType<typeof setInterval> | undefined;
    const leaseOwner = randomUUID();
    try {
      const row = await this.options.db.transaction().execute(async (tx) => {
        const next = await tx
          .selectFrom("business.monitoring_import_jobs")
          .selectAll()
          .where((eb) =>
            eb.or([
              eb("status", "=", "ready"),
              eb.and([
                eb("status", "=", "running"),
                eb("lease_until", "<", sql<Date>`clock_timestamp()`),
              ]),
            ]),
          )
          .orderBy("created_at")
          .forUpdate()
          .skipLocked()
          .limit(1)
          .executeTakeFirst();
        if (!next) return undefined;
        await tx
          .updateTable("business.monitoring_import_jobs")
          .set({
            status: "running",
            lease_owner: leaseOwner,
            lease_until: new Date(Date.now() + 180_000).toISOString(),
            updated_at: now(),
          })
          .where("job_id", "=", next.job_id)
          .execute();
        return next;
      });
      if (!row) return { processed: 0 };
      let leaseLost = false;
      const owned = () =>
        this.options.db
          .updateTable("business.monitoring_import_jobs")
          .where("job_id", "=", row.job_id)
          .where("lease_owner", "=", leaseOwner)
          .where("status", "=", "running")
          .where("lease_until", ">", sql<Date>`clock_timestamp()`);
      const assertOwned = async () => {
        const result = await owned()
          .set({ lease_until: new Date(Date.now() + 180_000).toISOString() })
          .executeTakeFirst();
        if (result.numUpdatedRows !== 1n || leaseLost) throw invalid("lease-lost");
      };
      heartbeat = setInterval(() => {
        void owned()
          .set({ lease_until: new Date(Date.now() + 180_000).toISOString() })
          .executeTakeFirst()
          .then((result) => {
            if (result.numUpdatedRows !== 1n) leaseLost = true;
          })
          .catch(() => {
            leaseLost = true;
          });
      }, 30_000);
      heartbeat.unref();
      const state = storedInput.parse(row.input);
      const items = this.#public(row).items;
      const groups: MonitoringSeriesSetupV1[] = state.input.groups;
      const r: Request = {
        projectId: row.project_id,
        sessionToken: "",
        actorId: row.actor_id,
        id: row.job_id,
        at: now(),
        ...(state.mode === "table" ? { tables: state.tables } : {}),
      };
      const prepare = async (): Promise<RunPreparation> => {
        if (state.mode === "prepared") {
          const prepared = await this.#preparePrepared(r, state.input);
          return {
            preview: prepared.preview,
            transforms: prepared.transforms,
            samples: prepared.samples,
            parentRefs: [...prepared.sources.values()].map((source) => source.artifactRef),
            envelopeFor: (group) => {
              const primary = prepared.primary.get(group.pointId);
              if (!primary) throw invalid("prepared-source-missing");
              return MonitoringSampleArtifactEnvelopeV3Schema.parse({
                schemaVersion: "3",
                mediaType: "application/x-ndjson",
                monitoringSeriesRef: group.monitoringSeriesRef,
                projectRevisionRef: group.projectRevisionRef,
                spatialScopeRef: group.spatialScopeRef,
                sourceVersionRef: primary.sourceVersionRef,
                sourceSegmentSetRef: primary.segmentSetRef,
                productionStrategyRef: {
                  entityId: "monitoring-prepared-import",
                  versionId: "1",
                },
                sampleCount: prepared.samples.get(group.pointId)?.length ?? 0,
                preparedWorkspaceRef: prepared.prepared.workspaceRef,
                reviewRef: prepared.prepared.reviewRef,
                sources: [...prepared.sources.values()].map((source) => ({
                  sourceKey: source.sourceKey,
                  sourceVersionRef: source.sourceVersionRef,
                  sourceSegmentSetRef: source.segmentSetRef,
                })),
              });
            },
          };
        }
        const prepared = await this.#prepare(r, state.input);
        return {
          preview: prepared.preview,
          transforms: prepared.transforms,
          samples: prepared.samples,
          parentRefs: [prepared.table.artifactRef],
          envelopeFor: (group) =>
            MonitoringSampleArtifactEnvelopeV2Schema.parse({
              schemaVersion: "2",
              mediaType: "application/x-ndjson",
              monitoringSeriesRef: group.monitoringSeriesRef,
              projectRevisionRef: group.projectRevisionRef,
              spatialScopeRef: group.spatialScopeRef,
              sourceVersionRef: state.input.table.sourceVersionRef,
              sourceSegmentSetRef: prepared.table.segmentSetRef,
              productionStrategyRef: { entityId: "monitoring-table-mapping", versionId: "1" },
              sampleCount: prepared.samples.get(group.pointId)?.length ?? 0,
            }),
        };
      };
      let preparation: ReturnType<typeof prepare> | undefined;
      for (const item of items) {
        if (leaseLost) throw invalid("lease-lost");
        if (item.status === "succeeded") continue;
        item.status = "running";
        try {
          preparation ??= prepare();
          const prepared = await preparation;
          if (!prepared.preview.valid) throw invalid("mapping");
          const group = groups.find((g) => g.pointId === item.pointId)!;
          const saved = state.work[item.pointId];
          const authorization = await this.#authorize(
            r,
            "engineering-data.register-monitoring-batch",
            groups.map((g) => g.spatialScopeRef),
            state.mode === "prepared"
              ? state.sources.map((s) => s.sourceVersionRef)
              : sourceRefs(state.input),
            saved?.authorization,
          );
          const work = saved ?? { authorization, issuedAt: now() };
          state.work[item.pointId] = work;
          const savedWork = await owned()
            .set({
              input: json(state),
              items: json(items),
              lease_until: new Date(Date.now() + 180_000).toISOString(),
              updated_at: now(),
            })
            .executeTakeFirst();
          if (savedWork.numUpdatedRows !== 1n || leaseLost) throw invalid("lease-lost");
          const workId = "monitoring-work-" + key(row.job_id, item.pointId);
          const workRequest = { ...r, id: workId + ":series", at: work.issuedAt };
          await this.#revise(
            workRequest,
            group,
            prepared.transforms.get(item.pointId),
            work.authorization,
            workId + ":series",
          );
          const samples = prepared.samples.get(item.pointId)!;
          const envelope = prepared.envelopeFor(group);
          if (state.mode === "prepared") {
            const sourceEnvelope = MonitoringSampleArtifactEnvelopeV3Schema.parse(envelope);
            const baseline = prepared.transforms.get(item.pointId)?.evidenceReferences ?? [];
            const references = [
              ...samples.flatMap((sample) => sample.evidenceReferences),
              ...baseline,
            ];
            const resolved = await this.options.monitoring.resolveFileEvidence(
              r.projectId,
              references,
            );
            const evidenceById = new Map(
              resolved.map((evidence) => [evidence.locator.sourceSegmentId, evidence]),
            );
            const observations = [];
            for (const sample of samples) {
              observations.push({
                recordKey: sample.sourceSampleKey,
                monitoringSeriesRef: group.monitoringSeriesRef,
                observedAt: sample.sampledAt,
                value: sample.value,
                unit: sample.unit,
                quality: sample.sourceMetadata,
                evidenceReferences: [...sample.evidenceReferences, ...baseline].map((evidence) =>
                  evidenceById.get(evidence.locator.sourceSegmentId)!,
                ),
                ...("sourceProvenance" in sample
                  ? { sourceProvenance: sample.sourceProvenance }
                  : {}),
              });
            }
            await assertOwned();
            const receipt = await this.options.monitoring.registerDelivery({
              commandId: workId + ":delivery",
              idempotencyKey: workId + ":delivery",
              projectId: r.projectId,
              actorId: r.actorId!,
              issuedAt: work.issuedAt,
              authorization: work.authorization,
              delivery: {
                contractVersion: "1",
                deliveryId: workId,
                sourceRef: {
                  kind: "file",
                  preparedWorkspaceRef: sourceEnvelope.preparedWorkspaceRef,
                  reviewRef: sourceEnvelope.reviewRef,
                },
                observations,
              },
              fileSources: sourceEnvelope.sources,
              parentArtifactRefs: prepared.parentRefs,
            });
            const sequence = receipt.sequences.find(
              (s) =>
                JSON.stringify(s.monitoringSeriesRef) === JSON.stringify(group.monitoringSeriesRef),
            );
            if (sequence?.status !== "succeeded" || !sequence.monitoringBatchRefs[0])
              throw { code: sequence?.errorCode ?? "MONITORING_IMPORT_FAILED" };
            item.monitoringBatchRef = sequence.monitoringBatchRefs[0];
          } else {
            const bytes = Buffer.from(
              [envelope, ...samples].map((s) => JSON.stringify(s)).join("\n") + "\n",
            );
            if (
              bytes.byteLength > 10 * 1024 * 1024 ||
              samples.some((s) => Buffer.byteLength(JSON.stringify(s)) > 16 * 1024)
            )
              throw makeArtifactError("ARTIFACT_TOO_LARGE", "monitoring-workspace.samples");
            await assertOwned();
            const artifact = await this.options.artifactStore.put(
              ArtifactPutCommandV1Schema.parse({
                schemaVersion: "1",
                commandId: workId + ":artifact",
                idempotencyKey: workId + ":artifact",
                projectId: r.projectId,
                actorId: r.actorId,
                issuedAt: work.issuedAt,
                authorization: work.authorization,
                requiredCapability: "engineering-data.write",
                artifactId: workId,
                artifactKind: "content",
                purposeCode: "engineering-data.register-monitoring-batch",
                mediaType: "application/x-ndjson",
                parentArtifactRefs: [...prepared.parentRefs],
                evidenceReferences: [],
                additionalSpatialScopeRefs: work.authorization.spatialScopeRefs,
                additionalSourceAccessGrantRefs: work.authorization.sourceAccessGrantRefs,
              }),
              (async function* () {
                yield bytes;
              })(),
            );
            const batch = EngineeringDataCommandV1Schema.parse({
              commandId: workId + ":batch",
              idempotencyKey: workId + ":batch",
              projectId: r.projectId,
              actorId: r.actorId,
              issuedAt: work.issuedAt,
              authorization: work.authorization,
              kind: "register-monitoring-batch",
              payload: {
                monitoringSeriesRef: group.monitoringSeriesRef,
                deliveryKey: workId,
                sampleArtifactRef: artifact.artifactRef,
                window: {
                  from: samples[0]!.sampledAt,
                  to: new Date(Date.parse(samples.at(-1)!.sampledAt) + 1).toISOString(),
                },
                relation: { kind: "original" },
              },
            });
            if (batch.kind !== "register-monitoring-batch") throw invalid("batch-command");
            await assertOwned();
            const result = await this.options.monitoring.registerBatch(batch);
            if (result.kind !== "succeeded" || result.result.kind !== "register-monitoring-batch")
              throw result.kind === "failed" ? result.error : invalid("batch-result");
            item.monitoringBatchRef = result.result.monitoringBatchRef;
          }
          item.status = "succeeded";
          delete item.errorCode;
        } catch (error) {
          item.status = "failed";
          item.errorCode =
            typeof error === "object" &&
            error !== null &&
            "code" in error &&
            typeof error.code === "string"
              ? error.code
              : "MONITORING_IMPORT_FAILED";
        }
        const savedItems = await owned()
          .set({
            items: json(items),
            updated_at: now(),
            lease_until: new Date(Date.now() + 180_000).toISOString(),
          })
          .executeTakeFirst();
        if (savedItems.numUpdatedRows !== 1n || leaseLost) throw invalid("lease-lost");
      }
      await owned()
        .set({
          status: items.some((i) => i.status === "failed") ? "failed" : "succeeded",
          lease_until: null,
          lease_owner: null,
          updated_at: now(),
        })
        .execute();
      return { processed: 1 };
    } finally {
      if (heartbeat) clearInterval(heartbeat);
      this.#running = false;
    }
  }
}
