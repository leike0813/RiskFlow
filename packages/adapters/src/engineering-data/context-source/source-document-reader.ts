import { TextDecoder, isDeepStrictEqual } from "node:util";
import {
  MaterialParseResultRefV1Schema,
  type MaterialParseResultRefV1,
} from "@riskflow/contracts/common";
import { PostgresMaterialStoreV1 } from "../../materials/postgres-material-store.js";
import {
  MaterialItemV1Schema,
  MaterialMetadataRevisionV1Schema,
  MaterialOriginalV1Schema,
  MaterialPlacementV1Schema,
  type MaterialOriginalV1,
} from "@riskflow/contracts/materials";

import { sql, type Kysely } from "kysely";

import {
  SourceDocumentLibraryItemV1Schema,
  SourceDocumentQueryV1Schema,
  SourceDocumentResultV1Schema,
  type SourceDocumentBlockV1,
  type SourceDocumentLibraryItemV1,
  type SourceDocumentQueryV1,
  type SourceDocumentResultV1,
  type SourceDocumentsPortV1,
  type SourceWorkspaceSessionV1,
} from "@riskflow/contracts/engineering-workspace";
import {
  ContentArtifactRefV1Schema,
  ModuleErrorV1Schema,
  ProjectRevisionRefV1Schema,
  SourceOriginalInfoV1Schema,
  SourceVersionRefV1Schema,
  SpatialScopeRefV1Schema,
  type AuthorizationContextV2,
  type ContentArtifactRefV1,
  type SourceVersionRefV1,
  type SpatialScopeRefV1,
  type StructuredDocumentConversionRecordV1,
} from "@riskflow/contracts/ports";
import type { ProjectRuleSourceUsageReaderV1 } from "@riskflow/core/project-rules";
import {
  ArtifactReadRequestV1Schema,
  makeArtifactError,
  type ArtifactManifestReaderV1,
  type ArtifactStoreV1,
} from "@riskflow/core/artifacts";
import {
  SourceDeliveryDescriptorV1Schema,
  type SourceProcessingInputV1,
} from "@riskflow/core/engineering-data/context-source";
import {
  STRUCTURED_DOCUMENT_JSON_LD_MAX_BYTES_V1,
  StructuredDocumentJsonLdV1Schema,
  type ParsedDocumentV1,
  type PersistedStructuredDocumentJsonLd,
  type TableFieldV1,
} from "@riskflow/core/engineering-data/document-conversion";
import type { JsonValue } from "@riskflow/core/persistence";

import type { PostgresLocalIdentityAccess } from "../../auth/postgres-local-identity-access.js";
import type { PostgresDatabase } from "../../postgres/types.js";
import { DocumentParserError } from "../document-conversion/schema.js";
import { parseCsv, parseDocx, parseTextPlain, parseXlsx } from "../document-conversion/parsers.js";
import type { PostgresEngineeringContextSourceRegistry } from "./postgres-engineering-context-source-registry.js";
import { sourceOriginalFileNameV1, sourceOriginalPreviewKindV1 } from "./source-original-reader.js";

const BRANCH = "engineering-data.source-catalog" as const;
/**
 * 正文与原件结构读的授权分支：工件读要求「读资料正文与原件」，
 * 因此签发分支必须授予该动作（目录读分支只授予读工程业务事实，不能签发）。
 */
const CONTENT_BRANCH = "engineering-data.source-segments" as const;
const PAGE_SIZE = 50;
const CONTENT_BYTES_MAX = 512 * 1024;
const CONTENT_ROWS_MAX = 50;
const SOURCE_FILE_BYTES_MAX = 10 * 1024 * 1024;

type JsonColumn = JsonValue;

interface DocumentSourceVersionRow {
  project_id: string;
  source_version_id: string;
  version_id: string;
  source_delivery_id: string;
  source_item_id: string;
  source_version_ref: JsonColumn;
  source_version_sequence: number;
  project_revision_ref: JsonColumn;
  spatial_scope_refs: JsonColumn;
  source_artifact_ref: JsonColumn;
  access_status: "pending-access" | "ready";
  previous_source_version_id: string | null;
  registered_by: string;
  recorded_at: Date;
}

interface DocumentDeliveryRow {
  source_delivery_id: string;
  project_id: string;
  source_category: string;
  descriptor: JsonColumn;
  occurred_at: Date;
}

interface DocumentSourceDatabase {
  "business.source_versions": DocumentSourceVersionRow;
  "business.source_deliveries": DocumentDeliveryRow;
}

type DocumentDatabase = PostgresDatabase & DocumentSourceDatabase;
type DocumentRow = Pick<
  DocumentSourceVersionRow,
  | "source_version_id"
  | "version_id"
  | "source_item_id"
  | "source_version_ref"
  | "source_version_sequence"
  | "project_revision_ref"
  | "spatial_scope_refs"
  | "source_artifact_ref"
  | "previous_source_version_id"
  | "registered_by"
  | "recorded_at"
> &
  Pick<DocumentDeliveryRow, "source_category" | "descriptor" | "occurred_at"> & {
    conversion_status: string | null;
    source_segment_count: number;
    material_revision: number;
    material_metadata: JsonColumn;
  };

export interface SourceDocumentReaderOptionsV1 {
  readonly db: Kysely<PostgresDatabase>;
  readonly access: PostgresLocalIdentityAccess;
  readonly source: PostgresEngineeringContextSourceRegistry;
  readonly artifactStore: ArtifactStoreV1;
  readonly readManifest: ArtifactManifestReaderV1;
  readonly ruleUsage?: Pick<ProjectRuleSourceUsageReaderV1, "readRuleUsage">;
  readonly converter: {
    listBySourceVersion(input: {
      readonly projectId: string;
      readonly sourceVersionRef: SourceVersionRefV1;
      readonly limit: number;
    }): Promise<readonly StructuredDocumentConversionRecordV1[]>;
    readRecordByRef(
      projectId: string,
      conversionRef: StructuredDocumentConversionRecordV1["conversionRef"],
    ): Promise<StructuredDocumentConversionRecordV1 | undefined>;
  };
}

const denied = () =>
  makeArtifactError("ARTIFACT_ACCESS_DENIED", "source-document-reader.authorization");
const stale = () =>
  makeArtifactError("ARTIFACT_REFERENCE_NOT_FOUND", "source-document-reader.reference");
const inputInvalid = (stage: string) => makeArtifactError("ARTIFACT_INPUT_INVALID", stage);
const tooLarge = (stage: string) => makeArtifactError("ARTIFACT_TOO_LARGE", stage);
const businessBlocked = (
  request: SourceDocumentQueryV1 & SourceWorkspaceSessionV1,
  blockerKind: string,
  blockerRef: ContentArtifactRefV1 | SourceVersionRefV1,
) =>
  ModuleErrorV1Schema.parse({
    code: "BUSINESS_BLOCKED",
    category: "business-blocked",
    retryable: false,
    stageCode: "source-document-reader.binding",
    occurredAt: request.requestedAt,
    causalRunId: request.queryId,
    blockerKind,
    blockerRef,
  });

const referenceKey = (value: {
  kind: string;
  reference: { entityId: string; versionId: string };
}) => `${value.kind}/${value.reference.entityId}/${value.reference.versionId}`;

const iso = (value: Date | string): string =>
  value instanceof Date ? value.toISOString() : new Date(value).toISOString();

const latestConversionStatus = sql<string | null>`(
  SELECT conversion.status
  FROM business.structured_document_conversions AS conversion
  WHERE conversion.project_id = version.project_id
    AND conversion.source_version_ref = version.source_version_ref
  ORDER BY (conversion.status = 'succeeded') DESC,
    (SELECT p.request_sequence FROM business.material_parse_results p
      WHERE p.owner_namespace = conversion.project_id AND p.parse_result_id = conversion.conversion_id
        AND p.version_id = conversion.version_id) DESC NULLS LAST,
    conversion.started_at DESC, conversion.conversion_id COLLATE "C" DESC,
    conversion.version_id COLLATE "C" DESC
  LIMIT 1
)`;

const sourceSegmentCount = sql<number>`(
  SELECT count(*)::int
  FROM business.source_segments AS segment
  WHERE segment.project_id = version.project_id
    AND segment.source_version_id = version.source_version_id
    AND segment.source_segment_set_id = coalesce((SELECT c.source_segment_set_ref#>>'{reference,entityId}'
      FROM business.structured_document_conversions c LEFT JOIN business.material_parse_results p
        ON p.owner_namespace = c.project_id AND p.parse_result_id = c.conversion_id AND p.version_id = c.version_id
      WHERE c.project_id = version.project_id AND c.source_version_ref = version.source_version_ref AND c.status = 'succeeded'
      ORDER BY p.request_sequence DESC NULLS LAST, c.started_at DESC, c.conversion_id DESC LIMIT 1),
      (SELECT s.source_segment_set_id FROM business.source_segment_sets s
       WHERE s.project_id = version.project_id AND s.source_version_id = version.source_version_id
         AND s.material_parse_result_ref IS NULL ORDER BY s.recorded_at DESC, s.source_segment_set_id DESC LIMIT 1))
)`;

const computedParseStatus = sql<string>`CASE
  WHEN ${latestConversionStatus} = 'failed' THEN 'failed'
  WHEN ${latestConversionStatus} = 'succeeded' THEN 'parsed'
  ELSE 'registered'
END`;

const encodeCursor = (value: unknown): string =>
  Buffer.from(JSON.stringify(value), "utf8").toString("base64url");

const decodeCursor = (value: string, stage: string): Record<string, unknown> => {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error();
    return parsed as Record<string, unknown>;
  } catch {
    throw inputInvalid(stage);
  }
};

const parseStatus = (row: DocumentRow): "registered" | "parsed" | "failed" => {
  if (row.conversion_status === "failed") return "failed";
  if (row.conversion_status === "succeeded") return "parsed";
  if (row.conversion_status !== null) throw new Error("unsupported document conversion status");
  return "registered";
};

const normalizedHeadingPath = (
  headingPath: readonly string[],
): { headingPath: string[]; pageNumber?: number } => {
  let pageNumber: number | undefined;
  const labels: string[] = [];
  for (const label of headingPath) {
    const page = /^page_(\d+)$/u.exec(label);
    if (page !== null) {
      const value = Number(page[1]);
      if (Number.isSafeInteger(value) && value > 0) {
        pageNumber ??= value;
        labels.push(`第 ${value} 页`);
      }
      continue;
    }
    if (label === "document" || /^heading_\d+$/u.test(label)) continue;
    labels.push(label);
  }
  return {
    headingPath: [...new Set(labels)],
    ...(pageNumber === undefined ? {} : { pageNumber }),
  };
};

const textValue = (value: TableFieldV1["value"]): string => (value === null ? "" : String(value));

type DocumentTableCell = NonNullable<SourceDocumentBlockV1["table"]>["cells"][number];

const tableWindow = (cells: readonly DocumentTableCell[], rowOffset: number) => {
  const rowCount = cells.reduce(
    (maximum, cell) => Math.max(maximum, cell.row + cell.rowSpan - 1),
    0,
  );
  const columnCount = cells.reduce(
    (maximum, cell) => Math.max(maximum, cell.column + cell.columnSpan - 1),
    0,
  );
  const offset = Math.max(0, rowOffset);
  const end = offset + CONTENT_ROWS_MAX;
  return {
    rowCount,
    columnCount,
    rowOffset: offset,
    cells: cells
      .filter((cell) => cell.row <= end && cell.row + cell.rowSpan - 1 > offset)
      .map(({ row, column, rowSpan, columnSpan, text }) => ({
        row,
        column,
        rowSpan,
        columnSpan,
        text,
      })),
    ...(end < rowCount ? { nextRowOffset: end } : {}),
  };
};

/** 将已冻结的 JSON-LD 投影为阅读块；表格按行窗口合并，正文块保持原 sequence。 */
export const mapStructuredDocumentContentBlocks = (
  document: PersistedStructuredDocumentJsonLd,
  options: { readonly tableId?: string; readonly rowOffset?: number } = {},
): SourceDocumentBlockV1[] => {
  const entityBySourceBlockId = new Map(
    document.entities.flatMap((entity) =>
      entity.sourceBlockId === undefined ? [] : [[entity.sourceBlockId, entity] as const],
    ),
  );
  const entityById = new Map(document.entities.map((entity) => [entity.entityId, entity] as const));
  const tableSourceByCellSource = new Map<string, string>();
  const tableEntityIds = new Set(
    document.entities
      .filter((entity) => entity.entityType === "table")
      .map((entity) => entity.entityId),
  );
  for (const relation of document.relations) {
    if (relation.relationType !== "has-cell" || !tableEntityIds.has(relation.fromEntityId))
      continue;
    const table = entityById.get(relation.fromEntityId);
    const cell = entityById.get(relation.toEntityId);
    if (table?.sourceBlockId !== undefined && cell?.sourceBlockId !== undefined) {
      tableSourceByCellSource.set(cell.sourceBlockId, table.sourceBlockId);
    }
  }
  const textBlockBySource = new Map(
    document.textBlocks.map((block) => [block.sourceBlockId, block] as const),
  );
  const tableEntities = document.entities.filter(
    (entity) => entity.entityType === "table" && entity.sourceBlockId !== undefined,
  );
  const fieldsByTable = new Map<string, TableFieldV1[]>();
  for (const field of document.tableFields ?? []) {
    const fields = fieldsByTable.get(field.tableId) ?? [];
    fields.push(field);
    fieldsByTable.set(field.tableId, fields);
  }
  const tableSourceBlockIds = new Set(tableSourceByCellSource.values());
  const tableBlocks: SourceDocumentBlockV1[] = [];
  for (const [ordinal, [tableId, fields]] of [...fieldsByTable.entries()].entries()) {
    const firstFieldSource = fields[0]?.fieldId.startsWith("field-")
      ? fields[0].fieldId.slice("field-".length)
      : undefined;
    const tableSourceBlockId =
      (firstFieldSource === undefined
        ? undefined
        : tableSourceByCellSource.get(firstFieldSource)) ?? tableEntities[ordinal]?.sourceBlockId;
    const marker =
      tableSourceBlockId === undefined ? undefined : textBlockBySource.get(tableSourceBlockId);
    const firstCell = fields
      .flatMap((field) => {
        const source = field.fieldId.startsWith("field-")
          ? field.fieldId.slice("field-".length)
          : undefined;
        const block = source === undefined ? undefined : textBlockBySource.get(source);
        return block === undefined ? [] : [block];
      })
      .sort((left, right) => left.sequence - right.sequence)[0];
    const context = marker ?? firstCell;
    const heading = normalizedHeadingPath(context?.headingPath ?? []);
    const pageNumber =
      context?.coordinate?.kind === "page" ? context.coordinate.pageNumber : heading.pageNumber;
    const cells = fields.map((field) => ({
      row: field.mergedRange?.startRow ?? field.row,
      column: field.mergedRange?.startColumn ?? field.column,
      rowSpan:
        field.mergedRange === undefined
          ? 1
          : field.mergedRange.endRow - field.mergedRange.startRow + 1,
      columnSpan:
        field.mergedRange === undefined
          ? 1
          : field.mergedRange.endColumn - field.mergedRange.startColumn + 1,
      text: textValue(field.value),
    }));
    const window = tableWindow(cells, options.tableId === tableId ? (options.rowOffset ?? 0) : 0);
    tableBlocks.push({
      blockId: tableSourceBlockId ?? `table-${tableId}`,
      kind: "table",
      text: "",
      sequence: context?.sequence ?? document.textBlocks.length + ordinal + 1,
      headingPath: heading.headingPath,
      ...(context === undefined ? {} : { sourceSegmentId: context.sourceSegmentId }),
      ...(pageNumber === undefined ? {} : { pageNumber }),
      ...(context?.coordinate?.kind !== "page"
        ? {}
        : {
            coordinate: {
              x: context.coordinate.x,
              y: context.coordinate.y,
              width: context.coordinate.width,
              height: context.coordinate.height,
            },
          }),
      table: { tableId, ...window },
    });
  }
  const textBlocks: SourceDocumentBlockV1[] = document.textBlocks.flatMap((block) => {
    const entity = entityBySourceBlockId.get(block.sourceBlockId);
    const entityType = entity?.entityType as string | undefined;
    if (
      block.text.trim().length === 0 ||
      entityType === "table" ||
      entityType === "cell" ||
      tableSourceBlockIds.has(block.sourceBlockId)
    ) {
      return [];
    }
    const heading = normalizedHeadingPath(block.headingPath);
    const pageNumber =
      block.coordinate?.kind === "page" ? block.coordinate.pageNumber : heading.pageNumber;
    const kind: SourceDocumentBlockV1["kind"] =
      entityType === "heading"
        ? "heading"
        : entityType === "caption"
          ? "caption"
          : entityType === "code"
            ? "code"
            : "paragraph";
    const level =
      kind === "heading"
        ? Math.min(
            6,
            Math.max(1, heading.headingPath.filter((label) => !/^第 \d+ 页$/u.test(label)).length),
          )
        : undefined;
    return [
      {
        blockId: block.blockId,
        kind,
        text: block.text,
        sequence: block.sequence,
        headingPath: heading.headingPath,
        sourceSegmentId: block.sourceSegmentId,
        ...(pageNumber === undefined ? {} : { pageNumber }),
        ...(level === undefined ? {} : { level }),
        ...(pageNumber === undefined ? {} : { locatorLabel: `第 ${pageNumber} 页` }),
        ...(block.coordinate?.kind !== "page"
          ? {}
          : {
              coordinate: {
                x: block.coordinate.x,
                y: block.coordinate.y,
                width: block.coordinate.width,
                height: block.coordinate.height,
              },
            }),
      },
    ];
  });
  const blocks = [...textBlocks, ...tableBlocks].sort(
    (left, right) => left.sequence - right.sequence,
  );
  return options.tableId === undefined
    ? blocks
    : blocks.filter((block) => block.table?.tableId === options.tableId);
};

type ParsedBlock = ParsedDocumentV1["blocks"][number];
type ParsedCell = DocumentTableCell & { tableId: string };

const cellsFromParsed = (blocks: readonly ParsedBlock[]): ParsedCell[] =>
  blocks.flatMap((block) =>
    block.kind === "cell" &&
    block.tableId !== undefined &&
    block.row !== undefined &&
    block.column !== undefined
      ? [
          {
            tableId: block.tableId,
            row: block.row,
            column: block.column,
            rowSpan: block.rowSpan ?? 1,
            columnSpan: block.columnSpan ?? 1,
            text:
              block.value === undefined
                ? block.text
                : block.value === null
                  ? ""
                  : String(block.value),
          },
        ]
      : [],
  );

/** 将确定性原件解析结果投影为结构块；不登记资料段，也不调用文档服务。 */
export const mapParsedDocumentStructureBlocks = (
  document: ParsedDocumentV1,
  options: { readonly tableId?: string; readonly rowOffset?: number } = {},
): SourceDocumentBlockV1[] => {
  const cells = cellsFromParsed(document.blocks);
  let currentHeading: string[] = [];
  const blocks: SourceDocumentBlockV1[] = [];
  document.blocks.forEach((block, index) => {
    if (block.kind === "cell" || block.kind === "page-break") return;
    const heading = normalizedHeadingPath(block.headingPath);
    if (block.kind === "heading") currentHeading = heading.headingPath;
    const locatorPage = block.locator.kind === "document" ? block.locator.pageNumber : undefined;
    if (block.kind === "table") {
      const table = tableWindow(
        cells.filter((cell) => cell.tableId === block.tableId),
        options.tableId === block.tableId ? (options.rowOffset ?? 0) : 0,
      );
      const tableHeading =
        heading.headingPath.length === 0 ||
        (heading.headingPath.length === 1 &&
          /^(?:table|csv|sheet)_\w+$/u.test(heading.headingPath[0]!))
          ? currentHeading
          : heading.headingPath;
      blocks.push({
        blockId: block.blockId,
        kind: "table",
        text: "",
        sequence: index + 1,
        headingPath: tableHeading,
        ...(block.tableId === undefined ? {} : { table: { tableId: block.tableId, ...table } }),
      });
      return;
    }
    if (block.text.trim().length === 0) return;
    const kind: SourceDocumentBlockV1["kind"] =
      block.kind === "heading" ? "heading" : block.kind === "caption" ? "caption" : "paragraph";
    const level =
      kind === "heading"
        ? Math.min(
            6,
            Math.max(1, heading.headingPath.filter((label) => !/^第 \d+ 页$/u.test(label)).length),
          )
        : undefined;
    blocks.push({
      blockId: block.blockId,
      kind,
      text: block.text,
      sequence: index + 1,
      headingPath: heading.headingPath,
      ...(locatorPage === undefined ? {} : { pageNumber: locatorPage }),
      ...(level === undefined ? {} : { level }),
      ...(locatorPage === undefined ? {} : { locatorLabel: `第 ${locatorPage} 页` }),
    });
  });
  return options.tableId === undefined
    ? blocks
    : blocks.filter((block) => block.table?.tableId === options.tableId);
};

interface PaginationOptions {
  readonly sourceVersionRef: SourceVersionRefV1;
  readonly parseResultRef?: MaterialParseResultRefV1;
  readonly state: "ready" | "not-parsed" | "failed";
  readonly originalStructure: boolean;
  readonly cursor?: string;
}

const blockBytes = (block: SourceDocumentBlockV1): number =>
  new TextEncoder().encode(JSON.stringify(block)).byteLength;

/** 表格块超出响应上限时按起始行收缩；跨页 rowSpan 的起始单元格始终保留。 */
const shrinkTableBlock = (
  block: SourceDocumentBlockV1,
  budget: number,
): SourceDocumentBlockV1 | undefined => {
  const table = block.table;
  if (table === undefined) return undefined;
  const rows = [...new Set(table.cells.map((cell) => cell.row))].sort(
    (left, right) => right - left,
  );
  for (const cutoff of rows) {
    // 只收缩当前窗口内的行；跨页锚点不能把 nextRowOffset 倒退到窗口之前。
    if (cutoff <= table.rowOffset) continue;
    const remaining = table.rowCount - cutoff;
    const candidate: SourceDocumentBlockV1 = {
      ...block,
      table: {
        tableId: table.tableId,
        rowCount: table.rowCount,
        columnCount: table.columnCount,
        rowOffset: table.rowOffset,
        cells: table.cells.filter((cell) => cell.row <= cutoff),
        ...(remaining > 0 ? { nextRowOffset: cutoff } : {}),
      },
    };
    if (blockBytes(candidate) <= budget) return candidate;
  }
  return undefined;
};

/** 有界分页：最多 50 块且整页序列化不超过 512 KiB。 */
export const pageSourceDocumentBlocks = (
  blocks: readonly SourceDocumentBlockV1[],
  options: PaginationOptions,
) => {
  let start = 0;
  if (options.cursor !== undefined) {
    const cursor = decodeCursor(options.cursor, "source-document-reader.content-cursor");
    if (
      typeof cursor.offset !== "number" ||
      !Number.isSafeInteger(cursor.offset) ||
      cursor.offset < 0
    ) {
      throw inputInvalid("source-document-reader.content-cursor");
    }
    start = cursor.offset;
  }
  const page = pageDocumentBlocks(blocks, start, PAGE_SIZE);
  const next = start + page.length;
  return {
    blocks: page,
    ...(next < blocks.length
      ? {
          nextCursor: encodeCursor({
            offset: next,
            ...(options.parseResultRef === undefined
              ? {}
              : { parseResultRef: options.parseResultRef }),
          }),
        }
      : {}),
  };
};

/** 共用块与表格字节窗口，身份和游标由各自 reader 绑定。 */
export const pageDocumentBlocks = (
  blocks: readonly SourceDocumentBlockV1[],
  start: number,
  limit: number,
) => {
  const page: SourceDocumentBlockV1[] = [];
  for (
    let index = start;
    index < blocks.length && page.length < Math.min(PAGE_SIZE, limit);
    index += 1
  ) {
    let block = blocks[index]!;
    if (blockBytes(block) > CONTENT_BYTES_MAX - 4096) {
      const shrunk = shrinkTableBlock(block, CONTENT_BYTES_MAX - 4096);
      if (shrunk === undefined) throw tooLarge("source-document-reader.content");
      block = shrunk;
    }
    const candidate = [...page, block];
    if (new TextEncoder().encode(JSON.stringify(candidate)).byteLength > CONTENT_BYTES_MAX - 4096)
      break;
    page.push(block);
  }
  if (page.length === 0 && start < blocks.length) {
    throw tooLarge("source-document-reader.content");
  }
  return page;
};

export class SourceDocumentReaderV1 implements SourceDocumentsPortV1 {
  readonly #options: SourceDocumentReaderOptionsV1;
  readonly #db: Kysely<DocumentDatabase>;

  constructor(options: SourceDocumentReaderOptionsV1) {
    this.#options = options;
    this.#db = options.db as unknown as Kysely<DocumentDatabase>;
  }

  #documentRows(projectId: string, metadataRevision?: number) {
    return this.#db
      .selectFrom("business.source_versions as version")
      .innerJoin("business.source_deliveries as delivery", (join) =>
        join
          .onRef("delivery.source_delivery_id", "=", "version.source_delivery_id")
          .onRef("delivery.project_id", "=", "version.project_id"),
      )
      .innerJoin("business.material_items as material", (join) =>
        join
          .onRef("material.material_id", "=", "version.source_item_id")
          .onRef("material.owner_namespace", "=", "version.project_id"),
      )
      .innerJoinLateral(
        (eb) => {
          let information = eb
            .selectFrom("business.material_metadata_revisions as information")
            .select("information.metadata")
            .whereRef("information.material_id", "=", "material.material_id");
          if (metadataRevision !== undefined)
            information = information.where("information.revision", "=", metadataRevision);
          return information.orderBy("information.revision", "desc").limit(1).as("information");
        },
        (join) => join.onTrue(),
      )
      .select([
        "version.source_version_id",
        "version.version_id",
        "version.source_item_id",
        "version.source_version_ref",
        "version.source_version_sequence",
        "version.project_revision_ref",
        "version.spatial_scope_refs",
        "version.source_artifact_ref",
        "version.previous_source_version_id",
        "version.registered_by",
        "version.recorded_at",
        "delivery.source_category",
        "delivery.descriptor",
        "delivery.occurred_at",
        "material.revision as material_revision",
        "information.metadata as material_metadata",
        latestConversionStatus.as("conversion_status"),
        sourceSegmentCount.as("source_segment_count"),
      ])
      .where("version.project_id", "=", projectId)
      .where("version.access_status", "=", "ready");
  }

  async #baseAuthorization(request: SourceDocumentQueryV1 & SourceWorkspaceSessionV1) {
    return this.#options.access.authorize({
      invocationId: `${request.queryId}:source-documents`,
      projectId: request.projectId,
      branch: BRANCH,
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
      requestedAt: request.requestedAt,
      invocation: { kind: "human-session", sessionToken: request.sessionToken },
    });
  }

  async #authorizeSource(
    request: SourceDocumentQueryV1 & SourceWorkspaceSessionV1,
    sourceVersionRef: SourceVersionRefV1,
    branch: typeof BRANCH | typeof CONTENT_BRANCH = BRANCH,
  ): Promise<{ input: SourceProcessingInputV1; authorization: AuthorizationContextV2 }> {
    const source = await this.#options.source.readSourceVersion(
      request.projectId,
      sourceVersionRef,
    );
    if (
      source === undefined ||
      source.accessStatus !== "ready" ||
      source.sourceAccessGrantRef === undefined
    ) {
      throw denied();
    }
    const resolvedScopes = await Promise.all(
      source.spatialScopeRefs.map((scope) =>
        this.#options.access.readCurrentSpatialScopeRef(
          request.projectId,
          scope.reference.entityId,
        ),
      ),
    );
    const scopes = resolvedScopes.filter(
      (scope): scope is SpatialScopeRefV1 => scope !== undefined,
    );
    if (scopes.length !== resolvedScopes.length) throw denied();
    const decision = await this.#options.access.authorize({
      invocationId: `${request.queryId}:source-documents:item`,
      projectId: request.projectId,
      branch,
      requestedSpatialScopeRefs: scopes,
      requestedSourceVersionRefs: [sourceVersionRef],
      requestedAt: request.requestedAt,
      invocation: { kind: "human-session", sessionToken: request.sessionToken },
    });
    if (decision.redacted) throw denied();
    const resolved = await this.#options.source.resolveSourceVersionForRead(
      {
        queryId: `${request.queryId}:source-documents:item`,
        projectId: request.projectId,
        actorId: decision.context.actorId,
        requestedAt: request.requestedAt,
        authorization: decision.context,
        sourceVersionRef,
      },
      { verifyBranch: branch },
    );
    if (resolved.kind !== "succeeded" || resolved.result.kind !== "source-processing-input") {
      throw denied();
    }
    return { input: resolved.result.input, authorization: decision.context };
  }

  async #readArtifact(
    request: SourceDocumentQueryV1 & SourceWorkspaceSessionV1,
    artifactRef: ContentArtifactRefV1,
    authorization: AuthorizationContextV2,
    suffix: string,
    maximumBytes: number,
  ): Promise<{ bytes: Uint8Array; mediaType: string }> {
    const manifest = await this.#options.readManifest(request.projectId, artifactRef);
    if (manifest === undefined || manifest.access.projectId !== request.projectId) throw denied();
    if (manifest.content.byteLength > maximumBytes) throw tooLarge(suffix);
    const handle = await this.#options.artifactStore.open(
      ArtifactReadRequestV1Schema.parse({
        schemaVersion: "1",
        requestId: `${request.queryId}:${suffix}`,
        idempotencyKey: `${request.queryId}:${suffix}`,
        artifactRef,
        projectId: request.projectId,
        actorId: authorization.actorId,
        requestedAt: request.requestedAt,
        purposeCode: manifest.purposeCode,
        requiredAction: "read-source-content-and-originals",
        authorization,
      }),
    );
    if (referenceKey(handle.manifest.artifactRef) !== referenceKey(artifactRef)) {
      throw makeArtifactError("ARTIFACT_INTEGRITY_FAILURE", `${suffix}.reference`);
    }
    const chunks: Uint8Array[] = [];
    let length = 0;
    for await (const chunk of handle.content) {
      length += chunk.byteLength;
      if (length > maximumBytes) throw tooLarge(suffix);
      chunks.push(Buffer.from(chunk));
    }
    await handle.completed;
    return {
      bytes: Buffer.concat(chunks),
      mediaType: manifest.mediaType.split(";")[0]!.trim().toLowerCase(),
    };
  }

  async #artifactFields(
    projectId: string,
    artifactRef: ContentArtifactRefV1,
  ): Promise<{ mediaType: string; byteLength: number } | undefined> {
    const manifest = await this.#options.readManifest(projectId, artifactRef);
    if (manifest === undefined) return undefined;
    if (manifest.access.projectId !== projectId) throw denied();
    return {
      mediaType: manifest.mediaType.split(";")[0]!.trim().toLowerCase(),
      byteLength: manifest.content.byteLength,
    };
  }

  async #toItem(row: DocumentRow, projectId: string): Promise<SourceDocumentLibraryItemV1> {
    const sourceVersionRef = SourceVersionRefV1Schema.parse(row.source_version_ref);
    if (
      sourceVersionRef.reference.entityId !== row.source_version_id ||
      sourceVersionRef.reference.versionId !== row.version_id
    ) {
      throw new Error("source document reference does not match its row");
    }
    if (!Array.isArray(row.spatial_scope_refs)) {
      throw new Error("source document scopes are invalid");
    }
    const scopes = row.spatial_scope_refs.map((scope) => SpatialScopeRefV1Schema.parse(scope));
    const projectRevisionRef = ProjectRevisionRefV1Schema.parse(row.project_revision_ref);
    const information = MaterialMetadataRevisionV1Schema.parse(row.material_metadata);
    if (information.materialId !== row.source_item_id) throw stale();
    const descriptor = SourceDeliveryDescriptorV1Schema.safeParse(row.descriptor);
    const media = await this.#artifactFields(
      projectId,
      ContentArtifactRefV1Schema.parse(row.source_artifact_ref),
    );
    return SourceDocumentLibraryItemV1Schema.parse({
      sourceItemId: row.source_item_id,
      revision: row.material_revision,
      metadataRevision: information.revision,
      sourceVersionRef,
      versionSequence: row.source_version_sequence,
      ...(row.previous_source_version_id === null
        ? {}
        : {
            previousSourceVersionRef: SourceVersionRefV1Schema.parse({
              kind: "source-version",
              reference: { entityId: row.previous_source_version_id, versionId: "1" },
            }),
          }),
      name: information.name,
      category: row.source_category,
      metadata: {
        name: information.name,
        category: row.source_category,
        ...(information.documentType !== undefined
          ? { documentType: information.documentType }
          : {}),
        ...(information.sourceOrganization !== undefined
          ? { sourceOrganization: information.sourceOrganization }
          : {}),
        ...(information.formedAt !== undefined ? { formedAt: information.formedAt } : {}),
        ...(information.externalVersion !== undefined
          ? { externalVersion: information.externalVersion }
          : {}),
        occurredAt: iso(row.occurred_at),
        projectRevisionRef,
        ...(scopes.length === 1 ? { spatialScopeRef: scopes[0]! } : {}),
      },
      ...(descriptor.success &&
      descriptor.data.kind === "file-upload" &&
      descriptor.data.originalFileName !== undefined
        ? { fileName: descriptor.data.originalFileName }
        : {}),
      ...(media === undefined ? {} : { mediaType: media.mediaType, byteLength: media.byteLength }),
      parseStatus: parseStatus(row),
      sourceSegmentCount: Math.max(0, row.source_segment_count),
    });
  }

  async #library(request: SourceDocumentQueryV1 & SourceWorkspaceSessionV1) {
    if (request.payload.kind !== "library") throw new Error("library query required");
    const decision = await this.#baseAuthorization(request);
    const visible = await this.#options.access.workspaceVisibility(decision.context, BRANCH);
    let query = this.#documentRows(request.projectId).where(
      visible(
        sql<unknown>`jsonb_build_array(version.source_version_ref)`,
        sql<unknown>`version.spatial_scope_refs`,
      ),
    ).where(sql<boolean>`NOT EXISTS (
        SELECT 1 FROM business.source_versions AS newer
        WHERE newer.project_id = version.project_id
          AND newer.source_item_id = version.source_item_id
          AND newer.source_version_sequence > version.source_version_sequence
      )`);
    if (request.payload.search !== undefined) {
      query = query.where(sql<boolean>`(
        position(lower(${request.payload.search}) in lower(information.metadata->>'name')) > 0
        OR position(lower(${request.payload.search}) in lower(delivery.source_category)) > 0
      )`);
    }
    if (request.payload.status !== undefined && request.payload.status !== "all") {
      query = query.where(sql<boolean>`${computedParseStatus} = ${request.payload.status}`);
    }
    if (request.payload.cursor !== undefined) {
      const cursor = decodeCursor(request.payload.cursor, "source-document-reader.library-cursor");
      if (
        typeof cursor.recordedAt !== "string" ||
        !Number.isFinite(Date.parse(cursor.recordedAt)) ||
        typeof cursor.sourceVersionId !== "string"
      ) {
        throw inputInvalid("source-document-reader.library-cursor");
      }
      query = query.where(sql<boolean>`(
        version.recorded_at < ${cursor.recordedAt}::timestamptz
        OR (version.recorded_at = ${cursor.recordedAt}::timestamptz
          AND version.source_version_id COLLATE "C" < ${cursor.sourceVersionId} COLLATE "C")
      )`);
    }
    const rows = await query
      .orderBy("version.recorded_at", "desc")
      .orderBy(sql`version.source_version_id COLLATE "C"`)
      .limit(PAGE_SIZE + 1)
      .execute();
    const page = rows.slice(0, PAGE_SIZE);
    const items = await Promise.all(page.map((row) => this.#toItem(row, request.projectId)));
    const last = page.at(-1);
    return SourceDocumentResultV1Schema.parse({
      kind: "succeeded",
      result: {
        kind: "library",
        items,
        ...(rows.length > PAGE_SIZE && last !== undefined
          ? {
              nextCursor: encodeCursor({
                recordedAt: iso(last.recorded_at),
                sourceVersionId: last.source_version_id,
              }),
            }
          : {}),
      },
    });
  }

  async #versions(request: SourceDocumentQueryV1 & SourceWorkspaceSessionV1) {
    if (request.payload.kind !== "versions") throw new Error("versions query required");
    const decision = await this.#baseAuthorization(request);
    const visible = await this.#options.access.workspaceVisibility(decision.context, BRANCH);
    let query = this.#documentRows(request.projectId)
      .where("version.source_item_id", "=", request.payload.sourceItemId)
      .where(
        visible(
          sql<unknown>`jsonb_build_array(version.source_version_ref)`,
          sql<unknown>`version.spatial_scope_refs`,
        ),
      );
    if (request.payload.cursor !== undefined) {
      const cursor = decodeCursor(request.payload.cursor, "source-document-reader.versions-cursor");
      if (
        typeof cursor.versionSequence !== "number" ||
        !Number.isSafeInteger(cursor.versionSequence) ||
        typeof cursor.sourceVersionId !== "string"
      ) {
        throw inputInvalid("source-document-reader.versions-cursor");
      }
      query = query.where(sql<boolean>`(
        version.source_version_sequence < ${cursor.versionSequence}
        OR (version.source_version_sequence = ${cursor.versionSequence}
          AND version.source_version_id COLLATE "C" > ${cursor.sourceVersionId} COLLATE "C")
      )`);
    }
    const rows = await query
      .orderBy("version.source_version_sequence", "desc")
      .orderBy(sql`version.source_version_id COLLATE "C"`)
      .limit(PAGE_SIZE + 1)
      .execute();
    const page = rows.slice(0, PAGE_SIZE);
    const items = await Promise.all(page.map((row) => this.#toItem(row, request.projectId)));
    const last = page.at(-1);
    return SourceDocumentResultV1Schema.parse({
      kind: "succeeded",
      result: {
        kind: "versions",
        items,
        ...(rows.length > PAGE_SIZE && last !== undefined
          ? {
              nextCursor: encodeCursor({
                versionSequence: last.source_version_sequence,
                sourceVersionId: last.source_version_id,
              }),
            }
          : {}),
      },
    });
  }

  async #metadata(request: SourceDocumentQueryV1 & SourceWorkspaceSessionV1) {
    if (request.payload.kind !== "metadata") throw new Error("metadata query required");
    const { input } = await this.#authorizeSource(request, request.payload.sourceVersionRef);
    const row = await this.#documentRows(request.projectId, request.payload.metadataRevision)
      .where("version.source_version_id", "=", request.payload.sourceVersionRef.reference.entityId)
      .where("version.version_id", "=", request.payload.sourceVersionRef.reference.versionId)
      .executeTakeFirst();
    if (row === undefined) throw stale();
    const materials = new PostgresMaterialStoreV1(this.#options.db);
    const original = await materials.readSourceOriginal(request.projectId, input.sourceVersionRef);
    if (original !== undefined) this.#assertMaterialBinding(request, input, original);
    const item = original === undefined ? undefined : await materials.readItem(original.materialId);
    const placement =
      item === undefined ? undefined : await materials.readPlacement(item.materialId);
    const material =
      original === undefined
        ? undefined
        : (() => {
            if (
              item === undefined ||
              item.materialId !== original.materialId ||
              item.materialId !== row.source_item_id ||
              item.revision !== row.material_revision ||
              item.ownerScope.kind !== "project" ||
              item.ownerScope.projectId !== request.projectId ||
              (placement !== undefined && placement.materialId !== item.materialId)
            )
              throw businessBlocked(
                request,
                "source-material-binding-invalid",
                input.sourceVersionRef,
              );
            return {
              item: MaterialItemV1Schema.parse(item),
              original: MaterialOriginalV1Schema.parse(original),
              ...(placement === undefined
                ? {}
                : { placement: MaterialPlacementV1Schema.parse(placement) }),
            };
          })();
    return SourceDocumentResultV1Schema.parse({
      kind: "succeeded",
      result: {
        kind: "metadata",
        item: await this.#toItem(row, request.projectId),
        original: await this.#originalInfo(row, request.projectId, input.sourceVersionRef),
        ...(material === undefined ? {} : { material }),
      },
    });
  }

  /**
   * 原件元数据（IP-05 R1）：原件读面退场后由本 kind 承载，字节仍走受权二进制通路。
   *
   * 只取已登记事实：交付 descriptor、材料信息与来源版本审计列；不打开原件字节。
   */
  async #originalInfo(row: DocumentRow, projectId: string, sourceVersionRef: SourceVersionRefV1) {
    const information = MaterialMetadataRevisionV1Schema.parse(row.material_metadata);
    const descriptor = SourceDeliveryDescriptorV1Schema.safeParse(row.descriptor);
    if (!descriptor.success) throw new Error("source document descriptor is invalid");
    const media = await this.#artifactFields(
      projectId,
      ContentArtifactRefV1Schema.parse(row.source_artifact_ref),
    );
    if (media === undefined) throw denied();
    const originalFileName =
      descriptor.data.kind === "file-upload" ? descriptor.data.originalFileName : undefined;
    return SourceOriginalInfoV1Schema.parse({
      kind: "source-original",
      sourceVersionRef,
      sourceName: information.name,
      registeredBy: row.registered_by,
      registeredAt: iso(row.recorded_at),
      deliveryKind: descriptor.data.kind,
      ...(originalFileName === undefined ? {} : { originalFileName }),
      fileName: sourceOriginalFileNameV1({
        ...(originalFileName === undefined ? {} : { originalFileName }),
        sourceName: information.name,
        mediaType: media.mediaType,
      }),
      mediaType: media.mediaType,
      byteLength: media.byteLength,
      previewKind: sourceOriginalPreviewKindV1(media.mediaType),
    });
  }

  async #resolvedOriginal(
    request: SourceDocumentQueryV1 & SourceWorkspaceSessionV1,
    sourceVersionRef: SourceVersionRefV1,
  ) {
    const { input } = await this.#authorizeSource(request, sourceVersionRef);
    const original = await new PostgresMaterialStoreV1(this.#options.db).readSourceOriginal(
      request.projectId,
      input.sourceVersionRef,
    );
    if (original === undefined)
      throw businessBlocked(request, "material-source-mapping-unavailable", input.sourceVersionRef);
    this.#assertMaterialBinding(request, input, original);
    return { input, original };
  }

  #assertMaterialBinding(
    request: SourceDocumentQueryV1 & SourceWorkspaceSessionV1,
    input: SourceProcessingInputV1,
    original: MaterialOriginalV1,
  ) {
    if (
      original.materialId !== input.sourceItemId ||
      original.ownerScope.kind !== "project" ||
      original.ownerScope.projectId !== request.projectId
    )
      throw businessBlocked(request, "source-material-binding-invalid", input.sourceVersionRef);
  }

  async #parses(request: SourceDocumentQueryV1 & SourceWorkspaceSessionV1) {
    if (request.payload.kind !== "parses") throw new Error("parses query required");
    const { input, original } = await this.#resolvedOriginal(
      request,
      request.payload.sourceVersionRef,
    );
    const binding = {
      kind: "parses",
      projectId: request.projectId,
      sourceVersionRef: input.sourceVersionRef,
      originalRef: original.originalRef,
      limit: request.payload.limit,
    };
    const materials = new PostgresMaterialStoreV1(this.#options.db);
    let after: MaterialParseResultRefV1 | undefined;
    if (request.payload.cursor !== undefined) {
      const cursor = decodeCursor(request.payload.cursor, "source-document-reader.parses-cursor");
      if (!isDeepStrictEqual(cursor.binding, binding)) {
        throw inputInvalid("source-document-reader.parses-cursor");
      }
      const parsed = MaterialParseResultRefV1Schema.safeParse(cursor.after);
      if (!parsed.success) throw inputInvalid("source-document-reader.parses-cursor");
      after = parsed.data;
    }
    const afterParse = after === undefined ? undefined : await materials.readParseResult(after);
    if (
      after !== undefined &&
      (afterParse === undefined ||
        referenceKey(afterParse.originalRef) !== referenceKey(original.originalRef))
    )
      throw inputInvalid("source-document-reader.parses-cursor");
    const rows = await materials.readParseHistory(
      original.originalRef,
      after,
      request.payload.limit + 1,
    );
    const items = rows.slice(0, request.payload.limit);
    return SourceDocumentResultV1Schema.parse({
      kind: "succeeded",
      result: {
        kind: "parses",
        originalRef: original.originalRef,
        items,
        ...(rows.length > request.payload.limit
          ? {
              nextCursor: encodeCursor({
                binding,
                after: items[items.length - 1]!.parseResultRef,
              }),
            }
          : {}),
      },
    });
  }

  async #ruleUsage(request: SourceDocumentQueryV1 & SourceWorkspaceSessionV1) {
    if (request.payload.kind !== "rule-usage") throw new Error("rule-usage query required");
    const { input, original } = await this.#resolvedOriginal(
      request,
      request.payload.sourceVersionRef,
    );
    const materials = new PostgresMaterialStoreV1(this.#options.db);
    const parse = await materials.readParseResult(request.payload.parseResultRef);
    if (
      parse === undefined ||
      parse.status !== "succeeded" ||
      referenceKey(parse.originalRef) !== referenceKey(original.originalRef) ||
      parse.contentHash !== original.contentHash
    ) {
      throw stale();
    }
    const port = this.#options.ruleUsage;
    if (port === undefined)
      throw businessBlocked(
        request,
        "project-rule-usage-reader-unavailable",
        input.sourceVersionRef,
      );
    const governance = await this.#options.access.authorize({
      invocationId: `${request.queryId}:source-documents:rule-usage`,
      projectId: request.projectId,
      branch: "knowledge-modeling.governance-read",
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
      requestedAt: request.requestedAt,
      invocation: { kind: "human-session", sessionToken: request.sessionToken },
    });
    if (governance.redacted) throw denied();
    const binding = {
      kind: "rule-usage",
      projectId: request.projectId,
      sourceVersionRef: input.sourceVersionRef,
      originalRef: original.originalRef,
      parseResultRef: parse.parseResultRef,
      limit: request.payload.limit,
    };
    let after: readonly [string, string, string] | undefined;
    if (request.payload.cursor !== undefined) {
      const cursor = decodeCursor(
        request.payload.cursor,
        "source-document-reader.rule-usage-cursor",
      );
      if (
        !isDeepStrictEqual(cursor.binding, binding) ||
        !Array.isArray(cursor.after) ||
        cursor.after.length !== 3 ||
        cursor.after.some((value: unknown) => typeof value !== "string" || value.length === 0)
      ) {
        throw inputInvalid("source-document-reader.rule-usage-cursor");
      }
      after = cursor.after as unknown as readonly [string, string, string];
    }
    const page = await port.readRuleUsage({
      projectId: request.projectId,
      materialId: original.materialId,
      parseResultRef: parse.parseResultRef,
      requestId: `${request.queryId}:source-documents:rule-usage`,
      authorization: governance.context,
      ...(after === undefined ? {} : { after }),
      limit: request.payload.limit,
    });
    return SourceDocumentResultV1Schema.parse({
      kind: "succeeded",
      result: {
        kind: "rule-usage",
        originalRef: original.originalRef,
        parseResultRef: parse.parseResultRef,
        items: page.items,
        ...(page.nextCursor === undefined
          ? {}
          : {
              nextCursor: encodeCursor({
                binding,
                after: page.nextCursor,
              }),
            }),
      },
    });
  }

  async #content(request: SourceDocumentQueryV1 & SourceWorkspaceSessionV1) {
    if (request.payload.kind !== "content") throw new Error("content query required");
    const { input, authorization } = await this.#authorizeSource(
      request,
      request.payload.sourceVersionRef,
      CONTENT_BRANCH,
    );
    const materials = new PostgresMaterialStoreV1(this.#options.db);
    const original = await materials.readSourceOriginal(request.projectId, input.sourceVersionRef);
    const cursorParse =
      request.payload.cursor === undefined
        ? undefined
        : decodeCursor(request.payload.cursor, "source-document-reader.content-cursor")
            .parseResultRef;
    const cursorRef =
      cursorParse === undefined ? undefined : MaterialParseResultRefV1Schema.parse(cursorParse);
    if (
      cursorRef !== undefined &&
      request.payload.parseResultRef !== undefined &&
      referenceKey(cursorRef) !== referenceKey(request.payload.parseResultRef)
    )
      throw inputInvalid("source-document-reader.content-cursor");
    const requestedParse = request.payload.parseResultRef ?? cursorRef;
    const parse =
      requestedParse !== undefined
        ? await materials.readParseResult(requestedParse)
        : request.payload.sourceSegmentId !== undefined
          ? await materials.readSegmentParse(request.projectId, request.payload.sourceSegmentId)
          : original === undefined
            ? undefined
            : await materials.readCurrentSourceParse(request.projectId, input.sourceVersionRef);
    if (
      (requestedParse !== undefined || request.payload.sourceSegmentId !== undefined) &&
      parse === undefined
    )
      throw stale();
    if (
      parse !== undefined &&
      (original === undefined ||
        referenceKey(parse.originalRef) !== referenceKey(original.originalRef) ||
        parse.contentHash !== original.contentHash)
    )
      throw stale();
    const conversion =
      parse === undefined
        ? (
            await this.#options.converter.listBySourceVersion({
              projectId: request.projectId,
              sourceVersionRef: input.sourceVersionRef,
              limit: 1,
            })
          )[0]
        : await this.#options.converter.readRecordByRef(request.projectId, {
            kind: "structured-document-conversion",
            reference: parse.parseResultRef.reference,
          });
    if (parse !== undefined && conversion === undefined) throw stale();
    if (conversion === undefined) {
      return SourceDocumentResultV1Schema.parse({
        kind: "succeeded",
        result: {
          kind: "content",
          sourceVersionRef: input.sourceVersionRef,
          blocks: [],
          totalBlocks: 0,
          state: "not-parsed",
          originalStructure: false,
        },
      });
    }
    if (conversion.status === "failed") {
      return SourceDocumentResultV1Schema.parse({
        kind: "succeeded",
        result: {
          kind: "content",
          sourceVersionRef: input.sourceVersionRef,
          blocks: [],
          totalBlocks: 0,
          state: "failed",
          originalStructure: false,
        },
      });
    }
    if (conversion.jsonLdArtifactRef === undefined) throw stale();
    const read = await this.#readArtifact(
      request,
      conversion.jsonLdArtifactRef,
      authorization,
      "jsonld",
      STRUCTURED_DOCUMENT_JSON_LD_MAX_BYTES_V1,
    );
    const document = StructuredDocumentJsonLdV1Schema.parse(
      JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(read.bytes)),
    );
    if (
      document.textBlocks.some(
        (block) => referenceKey(block.sourceVersionRef) !== referenceKey(input.sourceVersionRef),
      )
    ) {
      throw makeArtifactError("ARTIFACT_INTEGRITY_FAILURE", "source-document-reader.jsonld");
    }
    const blocks = mapStructuredDocumentContentBlocks(document, {
      ...(request.payload.tableId === undefined ? {} : { tableId: request.payload.tableId }),
      ...(request.payload.rowOffset === undefined ? {} : { rowOffset: request.payload.rowOffset }),
    });
    if (request.payload.tableId !== undefined && blocks.length === 0) throw stale();
    const sourceSegmentId = request.payload.sourceSegmentId;
    const selected =
      sourceSegmentId === undefined
        ? blocks
        : (() => {
            const index = blocks.findIndex((block) => block.sourceSegmentId === sourceSegmentId);
            if (index < 0) throw stale();
            return blocks.slice(index);
          })();
    const page = pageSourceDocumentBlocks(selected, {
      sourceVersionRef: input.sourceVersionRef,
      ...(parse === undefined ? {} : { parseResultRef: parse.parseResultRef }),
      state: "ready",
      originalStructure: false,
      ...(request.payload.cursor === undefined ? {} : { cursor: request.payload.cursor }),
    });
    return SourceDocumentResultV1Schema.parse({
      kind: "succeeded",
      result: {
        kind: "content",
        sourceVersionRef: input.sourceVersionRef,
        blocks: page.blocks,
        ...(parse === undefined ? {} : { parseResultRef: parse.parseResultRef }),
        ...(page.nextCursor === undefined ? {} : { nextCursor: page.nextCursor }),
        totalBlocks: selected.length,
        state: "ready",
        originalStructure: false,
      },
    });
  }

  async #originalStructure(request: SourceDocumentQueryV1 & SourceWorkspaceSessionV1) {
    if (request.payload.kind !== "original-structure") {
      throw new Error("original-structure query required");
    }
    const { input, authorization } = await this.#authorizeSource(
      request,
      request.payload.sourceVersionRef,
      CONTENT_BRANCH,
    );
    const read = await this.#readArtifact(
      request,
      input.sourceArtifactRef,
      authorization,
      "original-structure",
      SOURCE_FILE_BYTES_MAX,
    );
    const markdown = read.mediaType === "text/markdown";
    let parse: (() => Promise<ParsedDocumentV1>) | undefined;
    if (
      read.mediaType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    ) {
      parse = async () =>
        parseDocx(read.bytes, {
          source: input,
          inputKind: "docx",
          mediaType: read.mediaType,
        });
    } else if (
      read.mediaType === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    ) {
      parse = async () =>
        parseXlsx(read.bytes, {
          source: input,
          inputKind: "xlsx",
          mediaType: read.mediaType,
        });
    } else if (read.mediaType === "text/csv" || read.mediaType === "application/csv") {
      parse = async () =>
        parseCsv(read.bytes, {
          source: input,
          inputKind: "csv",
          mediaType: read.mediaType,
        });
    } else if (read.mediaType === "text/plain" || markdown) {
      parse = async () =>
        parseTextPlain(read.bytes, {
          source: input,
          inputKind: "text-plain",
          mediaType: read.mediaType,
          ...(markdown ? { format: "markdown" as const } : {}),
        });
    }
    if (parse === undefined) {
      return SourceDocumentResultV1Schema.parse({
        kind: "succeeded",
        result: {
          kind: "content",
          sourceVersionRef: input.sourceVersionRef,
          blocks: [],
          totalBlocks: 0,
          state: "not-parsed",
          originalStructure: true,
        },
      });
    }
    let parsed: ParsedDocumentV1;
    try {
      parsed = await parse();
    } catch (error) {
      if (!(error instanceof DocumentParserError)) throw error;
      return SourceDocumentResultV1Schema.parse({
        kind: "succeeded",
        result: {
          kind: "content",
          sourceVersionRef: input.sourceVersionRef,
          blocks: [],
          totalBlocks: 0,
          state: "failed",
          originalStructure: true,
        },
      });
    }
    const blocks = mapParsedDocumentStructureBlocks(parsed, {
      ...(request.payload.tableId === undefined ? {} : { tableId: request.payload.tableId }),
      ...(request.payload.rowOffset === undefined ? {} : { rowOffset: request.payload.rowOffset }),
    });
    const page = pageSourceDocumentBlocks(blocks, {
      sourceVersionRef: input.sourceVersionRef,
      state: "ready",
      originalStructure: true,
      ...(request.payload.cursor === undefined ? {} : { cursor: request.payload.cursor }),
    });
    return SourceDocumentResultV1Schema.parse({
      kind: "succeeded",
      result: {
        kind: "content",
        sourceVersionRef: input.sourceVersionRef,
        blocks: page.blocks,
        ...(page.nextCursor === undefined ? {} : { nextCursor: page.nextCursor }),
        totalBlocks: blocks.length,
        state: "ready",
        originalStructure: true,
      },
    });
  }

  async read(
    request: SourceDocumentQueryV1 & SourceWorkspaceSessionV1,
  ): Promise<SourceDocumentResultV1> {
    const query = SourceDocumentQueryV1Schema.parse({
      queryId: request.queryId,
      requestedAt: request.requestedAt,
      payload: request.payload,
    });
    const valid = { ...query, projectId: request.projectId, sessionToken: request.sessionToken };
    switch (query.payload.kind) {
      case "file-source": {
        const { originalRef, parseResultRef } = query.payload;
        const { rows } = await sql<{ source_entity_id: string; source_version_id: string }>`
          SELECT source_entity_id, source_version_id FROM business.material_source_aliases
          WHERE project_id = ${request.projectId} AND mapping_status = 'resolved'
            AND original_id = ${originalRef.reference.entityId}
            AND original_version_id = ${originalRef.reference.versionId}
          LIMIT 2`.execute(this.#options.db);
        if (rows.length !== 1) throw denied();
        const sourceVersionRef = SourceVersionRefV1Schema.parse({
          kind: "source-version",
          reference: { entityId: rows[0]!.source_entity_id, versionId: rows[0]!.source_version_id },
        });
        await this.#authorizeSource(valid, sourceVersionRef, CONTENT_BRANCH);
        const parse = await new PostgresMaterialStoreV1(this.#options.db).readParseResult(
          parseResultRef,
        );
        if (parse?.status !== "succeeded" || !isDeepStrictEqual(parse.originalRef, originalRef))
          throw denied();
        return { kind: "succeeded", result: { kind: "file-source", sourceVersionRef } };
      }
      case "library":
        return this.#library(valid);
      case "versions":
        return this.#versions(valid);
      case "metadata":
        return this.#metadata(valid);
      case "parses":
        return this.#parses(valid);
      case "rule-usage":
        return this.#ruleUsage(valid);
      case "content":
        return this.#content(valid);
      case "original-structure":
        return this.#originalStructure(valid);
    }
  }
}
