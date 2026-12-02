import {
  SOURCE_INGESTION_LIMITS_V1,
  type MonitoringSourceMetadataV2,
  type SourceIngestionBaselineResultV1,
  type SourceIngestionCorrectionDecisionV1,
  type SourceIngestionCorrectionV1,
  type SourceIngestionDocumentV1,
  type SourceIngestionIssueV1,
  type SourceIngestionLocationV1,
  type SourceIngestionObservationV1,
  type SourceIngestionPlanV1,
  type SourceIngestionTablePlanV1,
  type SourceIngestionTableV1,
} from "@riskflow/contracts/engineering-workspace";
import type { SourceColumnSemanticV1 } from "@riskflow/contracts/vocabulary";

type SourceIngestionBaselineV1 = NonNullable<SourceIngestionTablePlanV1["baselines"]>[number];
type SourceIngestionCellV1 = SourceIngestionTableV1["cells"][number];

type LocationErrorCode = "SOURCE_NOT_FOUND" | "POSITION_INVALID";

class SourceLocationError extends Error {
  constructor(
    readonly code: LocationErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "SourceLocationError";
  }
}

interface SourceIngestionReader {
  readonly sources: ReadonlyMap<string, readonly SourceIngestionDocumentV1[]>;
  readonly tables: ReadonlyMap<string, readonly SourceIngestionTableV1[]>;
  readonly blocks: ReadonlyMap<
    string,
    readonly { readonly blockId: string; readonly text: string }[]
  >;
  readonly cells: Map<SourceIngestionTableV1, Map<string, SourceIngestionCellV1[]>>;
}

interface EffectiveValue {
  readonly text: string;
  readonly originalText: string;
  readonly origins: readonly SourceIngestionLocationV1[];
  readonly correctionIds: readonly string[];
}

interface AcceptedCorrection {
  readonly id: string;
  readonly replacement: SourceIngestionLocationV1;
}

interface WideValueColumn {
  readonly column: number;
  readonly pointIdSource: SourceIngestionLocationV1;
  readonly unitSource?: SourceIngestionLocationV1;
}

interface TableConfiguration {
  readonly plan: SourceIngestionTablePlanV1;
  readonly columns: ReadonlyMap<SourceColumnSemanticV1, number>;
  readonly wideValueColumns: readonly WideValueColumn[];
  readonly unitSource?: SourceIngestionLocationV1;
  readonly availableAt?: string;
  readonly dataRowCount: number;
}

interface SharedRow {
  readonly sample?: EffectiveValue;
  readonly observedOriginal: string;
  readonly sampledAt: string;
  readonly availableAt: string;
  readonly recordedAt?: string;
  readonly quality?: string;
  readonly instrument?: string;
  readonly operator?: string;
  readonly note?: string;
  readonly origins: readonly SourceIngestionLocationV1[];
  readonly correctionIds: readonly string[];
}

interface TimestampResult {
  readonly ok: boolean;
  readonly value?: string;
  readonly code?: "DATE_INVALID" | "TIMEZONE_REQUIRED" | "MAPPING_INCOMPLETE";
}

const keyed = (left: string, right: string): string => left + "\u0000" + right;

const tableKey = (tableId: string, source: string): string => keyed(source, tableId);

const locationKey = (location: SourceIngestionLocationV1): string =>
  location.kind === "cell"
    ? [
        location.kind,
        location.sourceKey,
        location.tableId,
        location.row,
        location.column,
        location.range?.start ?? "",
        location.range?.end ?? "",
      ].join("\u0000")
    : [
        location.kind,
        location.sourceKey,
        location.blockId,
        location.range.start,
        location.range.end,
      ].join("\u0000");

const uniqueLocations = (
  locations: readonly SourceIngestionLocationV1[],
): SourceIngestionLocationV1[] => [
  ...new Map(locations.map((location) => [locationKey(location), location])).values(),
];

const uniqueStrings = (values: readonly string[]): string[] => [...new Set(values)];

const createReader = (documents: readonly SourceIngestionDocumentV1[]): SourceIngestionReader => {
  const sources = new Map<string, SourceIngestionDocumentV1[]>();
  const tables = new Map<string, SourceIngestionTableV1[]>();
  const blocks = new Map<string, { blockId: string; text: string }[]>();
  for (const document of documents) {
    const sourceMatches = sources.get(document.source.sourceKey) ?? [];
    sourceMatches.push(document);
    sources.set(document.source.sourceKey, sourceMatches);
    for (const table of document.tables) {
      const tableMatches = tables.get(tableKey(table.tableId, document.source.sourceKey)) ?? [];
      tableMatches.push(table);
      tables.set(tableKey(table.tableId, document.source.sourceKey), tableMatches);
    }
    for (const block of document.blocks) {
      const blockKey = keyed(document.source.sourceKey, block.blockId);
      const blockMatches = blocks.get(blockKey) ?? [];
      blockMatches.push(block);
      blocks.set(blockKey, blockMatches);
    }
  }
  return { sources, tables, blocks, cells: new Map() };
};

const sliceRange = (
  value: string,
  range: { readonly start: number; readonly end: number } | undefined,
): string => {
  if (range === undefined) return value;
  if (
    !Number.isSafeInteger(range.start) ||
    !Number.isSafeInteger(range.end) ||
    range.start < 0 ||
    range.end <= range.start ||
    range.end > value.length
  ) {
    throw new SourceLocationError("POSITION_INVALID", "range is outside the referenced text");
  }
  return value.slice(range.start, range.end);
};

const readLocation = (
  reader: SourceIngestionReader,
  location: SourceIngestionLocationV1,
): string => {
  const sourceMatches = reader.sources.get(location.sourceKey);
  if (sourceMatches === undefined || sourceMatches.length === 0) {
    throw new SourceLocationError("SOURCE_NOT_FOUND", "source is not in the frozen input");
  }
  if (sourceMatches.length !== 1) {
    throw new SourceLocationError("POSITION_INVALID", "source key is ambiguous");
  }

  if (location.kind === "text") {
    const matches = reader.blocks.get(keyed(location.sourceKey, location.blockId));
    if (matches === undefined || matches.length === 0) {
      throw new SourceLocationError("POSITION_INVALID", "text block does not exist");
    }
    if (matches.length !== 1) {
      throw new SourceLocationError("POSITION_INVALID", "text block id is ambiguous");
    }
    return sliceRange(matches[0]!.text, location.range);
  }

  const tableMatches = reader.tables.get(tableKey(location.tableId, location.sourceKey));
  if (tableMatches === undefined || tableMatches.length === 0) {
    throw new SourceLocationError("POSITION_INVALID", "table does not exist");
  }
  if (tableMatches.length !== 1) {
    throw new SourceLocationError("POSITION_INVALID", "table id is ambiguous");
  }
  const table = tableMatches[0]!;
  if (
    !Number.isSafeInteger(location.row) ||
    !Number.isSafeInteger(location.column) ||
    location.row < 1 ||
    location.column < 1 ||
    location.row > table.rowCount ||
    location.column > table.columnCount
  ) {
    throw new SourceLocationError("POSITION_INVALID", "cell is outside the declared table");
  }

  let cells = reader.cells.get(table);
  if (cells === undefined) {
    cells = new Map();
    for (const cell of table.cells) {
      const cellKey = keyed(String(cell.row), String(cell.column));
      const matches = cells.get(cellKey) ?? [];
      matches.push(cell);
      cells.set(cellKey, matches);
    }
    reader.cells.set(table, cells);
  }
  const matches = cells.get(keyed(String(location.row), String(location.column)));
  if (matches === undefined || matches.length === 0) {
    throw new SourceLocationError("POSITION_INVALID", "cell does not exist at the given position");
  }
  if (matches.length !== 1) {
    throw new SourceLocationError("POSITION_INVALID", "cell position is ambiguous");
  }
  return sliceRange(matches[0]!.text, location.range);
};

export const readSourceIngestionValue = (
  documents: readonly SourceIngestionDocumentV1[],
  location: SourceIngestionLocationV1,
): string => readLocation(createReader(documents), location);

const readEffective = (
  reader: SourceIngestionReader,
  corrections: ReadonlyMap<string, AcceptedCorrection>,
  location: SourceIngestionLocationV1,
): EffectiveValue => {
  const raw = readLocation(reader, location);
  const correction = corrections.get(locationKey(location));
  if (correction === undefined) {
    return { text: raw, originalText: raw, origins: [location], correctionIds: [] };
  }
  return {
    text: readLocation(reader, correction.replacement),
    originalText: raw,
    origins: [location, correction.replacement],
    correctionIds: [correction.id],
  };
};

const createIssueCollector = () => {
  const issues: SourceIngestionIssueV1[] = [];
  let blocked = false;
  let sequence = 0;
  const include = (issue: SourceIngestionIssueV1, applies: boolean = true): void => {
    if (applies && issue.severity === "blocking") blocked = true;
    if (issues.length < SOURCE_INGESTION_LIMITS_V1.issues) issues.push(issue);
  };
  const add = (
    code: string,
    message: string,
    evidence: readonly SourceIngestionLocationV1[] = [],
    pointId?: string,
  ): void => {
    sequence += 1;
    blocked = true;
    if (issues.length >= SOURCE_INGESTION_LIMITS_V1.issues) return;
    const suffix = code.toLowerCase().replace(/[^a-z0-9]+/gu, "-");
    const issue: SourceIngestionIssueV1 = {
      id: "source-ingestion-" + suffix + "-" + sequence,
      code,
      severity: "blocking",
      message,
      evidence: uniqueLocations(evidence).slice(0, 16),
      ...(pointId === undefined || pointId.trim() === "" ? {} : { pointId }),
    };
    issues.push(issue);
  };
  return {
    issues,
    add,
    include,
    isBlocked: () => blocked,
  };
};

const DAYS_PER_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

const validCalendarDate = (year: number, month: number, day: number): boolean => {
  if (year < 1 || year > 9_999 || month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const maximum = month === 2 && leap ? 29 : DAYS_PER_MONTH[month - 1]!;
  return day <= maximum;
};

const orderedDate = (
  raw: string,
  dateOrder: "ymd" | "dmy" | "mdy",
): { year: number; month: number; day: number } | undefined => {
  const match = /^(\d{1,4})[./-](\d{1,2})[./-](\d{1,4})$/u.exec(raw.trim());
  if (match === null) return undefined;
  const first = match[1]!;
  const second = match[2]!;
  const third = match[3]!;
  const values =
    dateOrder === "ymd"
      ? { yearText: first, monthText: second, dayText: third }
      : dateOrder === "dmy"
        ? { yearText: third, monthText: second, dayText: first }
        : { yearText: third, monthText: first, dayText: second };
  if (values.yearText.length !== 4) return undefined;
  const year = Number(values.yearText);
  const month = Number(values.monthText);
  const day = Number(values.dayText);
  if (!validCalendarDate(year, month, day)) return undefined;
  return { year, month, day };
};

const clockTime = (
  raw: string,
): { hour: number; minute: number; second: number; millisecond: number } | undefined => {
  const match = /^(\d{1,2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/u.exec(raw.trim());
  if (match === null) return undefined;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const second = Number(match[3] ?? "0");
  const millisecond = Number((match[4] ?? "0").padEnd(3, "0"));
  if (hour > 23 || minute > 59 || second > 59) return undefined;
  return { hour, minute, second, millisecond };
};

const timezoneOffset = (raw: string): number | undefined => {
  if (raw === "Z") return 0;
  const match = /^([+-])(\d{2}):(\d{2})$/u.exec(raw);
  if (match === null) return undefined;
  const hour = Number(match[2]);
  const minute = Number(match[3]);
  if (hour > 14 || minute > 59) return undefined;
  const offset = hour * 60 + minute;
  return match[1] === "+" ? offset : -offset;
};

const buildTimestamp = (
  date: { year: number; month: number; day: number },
  time: { hour: number; minute: number; second: number; millisecond: number },
  offsetMinutes: number,
): string => {
  const instant = new Date(0);
  instant.setUTCFullYear(date.year, date.month - 1, date.day);
  instant.setUTCHours(time.hour, time.minute, time.second, time.millisecond);
  const value = instant.getTime() - offsetMinutes * 60_000;
  if (!Number.isFinite(value)) throw new RangeError("timestamp is outside the supported range");
  return new Date(value).toISOString();
};

const parseTimestamp = (
  raw: string,
  dateOrder: "ymd" | "dmy" | "mdy" | undefined,
  timezone: string | undefined,
): TimestampResult => {
  if (raw.trim() === "") return { ok: false, code: "MAPPING_INCOMPLETE" };
  const match =
    /^(\d{1,4}[./-]\d{1,2}[./-]\d{1,4})[T\s]+(\d{1,2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?)(?:\s*(Z|[+-]\d{2}:\d{2}))?$/u.exec(
      raw.trim(),
    );
  if (match === null) return { ok: false, code: "DATE_INVALID" };
  const dateToken = match[1]!;
  const date = orderedDate(dateToken, /^\d{4}/u.test(dateToken) ? "ymd" : (dateOrder ?? "ymd"));
  const time = clockTime(match[2]!);
  if (date === undefined || time === undefined) return { ok: false, code: "DATE_INVALID" };
  const rawOffset = match[3];
  const offset =
    rawOffset === undefined
      ? timezone === undefined
        ? undefined
        : timezoneOffset(timezone)
      : timezoneOffset(rawOffset);
  if (offset === undefined) return { ok: false, code: "TIMEZONE_REQUIRED" };
  try {
    return { ok: true, value: buildTimestamp(date, time, offset) };
  } catch {
    return { ok: false, code: "DATE_INVALID" };
  }
};

const parseSplitTimestamp = (
  dateRaw: string,
  timeRaw: string,
  dateOrder: "ymd" | "dmy" | "mdy" | undefined,
  timezone: string | undefined,
): TimestampResult => {
  if (dateRaw.trim() === "" || timeRaw.trim() === "") {
    return { ok: false, code: "MAPPING_INCOMPLETE" };
  }
  if (dateOrder === undefined) return { ok: false, code: "MAPPING_INCOMPLETE" };
  if (timezone === undefined) return { ok: false, code: "TIMEZONE_REQUIRED" };
  const date = orderedDate(dateRaw, dateOrder);
  const time = clockTime(timeRaw);
  const offset = timezoneOffset(timezone);
  if (date === undefined || time === undefined) return { ok: false, code: "DATE_INVALID" };
  if (offset === undefined) return { ok: false, code: "TIMEZONE_REQUIRED" };
  try {
    return { ok: true, value: buildTimestamp(date, time, offset) };
  } catch {
    return { ok: false, code: "DATE_INVALID" };
  }
};

const parseNumber = (raw: string): number | undefined => {
  const value = raw.trim();
  if (
    !/^[+-]?(?:(?:\d{1,3}(?:,\d{3})+)(?:\.\d+)?|\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/u.test(value)
  ) {
    return undefined;
  }
  const parsed = Number(value.replaceAll(",", ""));
  return Number.isFinite(parsed) ? parsed : undefined;
};

const fnv1a = (value: string): string => {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
};

const sourceSampleKey = (
  explicit: string | undefined,
  source: string,
  tableId: string,
  row: number,
  column: number,
): string => {
  const value = explicit?.trim();
  if (value !== undefined && value !== "") return value;
  const positional = source + "/" + tableId + "/" + row + "/" + column;
  return positional.length <= 500 ? positional : "si-" + fnv1a(positional);
};

const cellAt = (
  source: string,
  tableId: string,
  row: number,
  column: number,
): SourceIngestionLocationV1 => ({
  kind: "cell",
  sourceKey: source,
  tableId,
  row,
  column,
});

const correctionDecisions = (
  decisions: readonly SourceIngestionCorrectionDecisionV1[],
): ReadonlyMap<string, readonly SourceIngestionCorrectionDecisionV1[]> => {
  const result = new Map<string, SourceIngestionCorrectionDecisionV1[]>();
  for (const decision of decisions) {
    const matches = result.get(decision.correctionId) ?? [];
    matches.push(decision);
    result.set(decision.correctionId, matches);
  }
  return result;
};

export const executeSourceIngestionPlan = (input: {
  readonly documents: readonly SourceIngestionDocumentV1[];
  readonly plan: SourceIngestionPlanV1;
  readonly decisions: readonly SourceIngestionCorrectionDecisionV1[];
  readonly excludedPointIds?: readonly string[];
}): {
  rows: SourceIngestionObservationV1[];
  baselines: SourceIngestionBaselineResultV1[];
  issues: SourceIngestionIssueV1[];
  valid: boolean;
} => {
  const { documents, plan, decisions } = input;
  const reader = createReader(documents);
  const collector = createIssueCollector();
  const rows: SourceIngestionObservationV1[] = [];
  const baselines: SourceIngestionBaselineResultV1[] = [];
  const excludedPoints = new Set(
    (input.excludedPointIds ?? []).map((pointId) => pointId.trim()).filter(Boolean),
  );
  for (const issue of plan.issues) {
    const pointId = issue.pointId?.trim();
    collector.include(issue, pointId === undefined || !excludedPoints.has(pointId));
  }

  if (documents.length > SOURCE_INGESTION_LIMITS_V1.sources) {
    collector.add("SOURCE_LIMIT", "冻结来源数量超过整理上限。");
  }
  if (plan.documents.length > SOURCE_INGESTION_LIMITS_V1.sources) {
    collector.add("DOCUMENT_LIMIT", "资料分类数量超过整理上限。");
  }
  if (plan.tables.length > SOURCE_INGESTION_LIMITS_V1.tables) {
    collector.add("TABLE_LIMIT", "表格方案数量超过整理上限。");
  }
  if (plan.corrections.length > SOURCE_INGESTION_LIMITS_V1.corrections) {
    collector.add("CORRECTION_LIMIT", "更正候选数量超过整理上限。");
  }

  const validateReadableLocation = (
    location: SourceIngestionLocationV1,
    label: string,
  ): boolean => {
    try {
      readLocation(reader, location);
      return true;
    } catch (error) {
      if (!(error instanceof SourceLocationError)) throw error;
      collector.add(error.code, label + "无效：" + error.message, [location]);
      return false;
    }
  };

  const documentTypes = new Map<string, (typeof plan.documents)[number]>();
  for (const document of plan.documents) {
    for (const evidence of document.evidence) {
      validateReadableLocation(evidence, "分类证据位置");
    }
    if (documentTypes.has(document.sourceKey)) {
      collector.add(
        "DOCUMENT_TYPE_CONFLICT",
        "同一来源只能有一个固定资料类型。",
        document.evidence,
      );
      continue;
    }
    documentTypes.set(document.sourceKey, document);
    const matches = reader.sources.get(document.sourceKey) ?? [];
    if (matches.length === 0) {
      collector.add("SOURCE_NOT_FOUND", "分类引用的来源不在冻结输入中。", document.evidence);
    } else if (matches.length > 1) {
      collector.add("SOURCE_CONFLICT", "冻结输入包含重复来源键。", document.evidence);
    }
  }
  for (const source of reader.sources.keys()) {
    if (!documentTypes.has(source)) {
      collector.add("MAPPING_INCOMPLETE", "冻结来源缺少唯一资料类型。");
    }
  }
  for (const issue of plan.issues) {
    for (const evidence of issue.evidence) {
      validateReadableLocation(evidence, "方案疑点位置");
    }
  }

  const decisionMap = correctionDecisions(decisions);
  const knownCorrectionIds = new Set(plan.corrections.map((correction) => correction.id));
  for (const [correctionId, matches] of decisionMap) {
    if (!knownCorrectionIds.has(correctionId)) {
      collector.add("CORRECTION_NOT_FOUND", "人工决定引用了不存在的更正候选。");
    }
    if (matches.length > 1) {
      collector.add("CORRECTION_CONFLICT", "同一更正候选存在重复人工决定。");
    }
  }

  const correctionsById = new Map<string, SourceIngestionCorrectionV1>();
  for (const correction of plan.corrections) {
    if (correctionsById.has(correction.id)) {
      collector.add("CORRECTION_CONFLICT", "同一更正候选 id 重复。", [
        correction.target,
        correction.replacement,
      ]);
      continue;
    }
    correctionsById.set(correction.id, correction);
  }

  const acceptedCandidates = new Map<string, AcceptedCorrection>();
  const correctionTargetCounts = new Map<string, number>();
  for (const correction of correctionsById.values()) {
    const { target, replacement } = correction;
    const correctionKey = locationKey(target);
    correctionTargetCounts.set(correctionKey, (correctionTargetCounts.get(correctionKey) ?? 0) + 1);
    let targetValue: string | undefined;
    try {
      targetValue = readLocation(reader, target);
    } catch (error) {
      if (!(error instanceof SourceLocationError)) throw error;
      collector.add(error.code, "更正目标位置无效：" + error.message, [target]);
    }
    const replacementReadable = validateReadableLocation(replacement, "更正替代位置");
    const matchesOriginal = targetValue !== undefined && targetValue === correction.originalValue;
    if (targetValue !== undefined && !matchesOriginal) {
      collector.add("CORRECTION_ORIGINAL_MISMATCH", "更正 originalValue 与冻结来源值不一致。", [
        target,
        replacement,
      ]);
    }
    const decision = decisionMap.get(correction.id);
    if (decision === undefined) {
      collector.add("CORRECTION_PENDING", "更正候选尚未接受或拒绝。", [target, replacement]);
      continue;
    }
    if (decision.length !== 1) continue;
    if (
      decision[0]!.decision === "accept" &&
      targetValue !== undefined &&
      replacementReadable &&
      matchesOriginal
    ) {
      acceptedCandidates.set(locationKey(target), {
        id: correction.id,
        replacement,
      });
    }
  }

  for (const count of correctionTargetCounts.values()) {
    if (count > 1) {
      collector.add("CORRECTION_CONFLICT", "同一位置存在多个更正候选。");
    }
  }
  const accepted = new Map<string, AcceptedCorrection>();
  for (const [target, correction] of acceptedCandidates) {
    if ((correctionTargetCounts.get(target) ?? 0) !== 1) {
      continue;
    }
    accepted.set(target, correction);
  }

  const readAt = (
    location: SourceIngestionLocationV1,
    label: string,
    pointId?: string,
  ): EffectiveValue | undefined => {
    try {
      return readEffective(reader, accepted, location);
    } catch (error) {
      if (!(error instanceof SourceLocationError)) throw error;
      collector.add(error.code, label + "无效：" + error.message, [location], pointId);
      return undefined;
    }
  };

  const configurations: TableConfiguration[] = [];
  const seenTablePlans = new Set<string>();
  for (const tablePlan of plan.tables) {
    const planTableKey = tableKey(tablePlan.tableId, tablePlan.sourceKey);
    let usable = true;
    const fail = (
      code: string,
      message: string,
      evidence: readonly SourceIngestionLocationV1[] = [],
    ): void => {
      usable = false;
      collector.add(code, message, evidence);
    };
    if (seenTablePlans.has(planTableKey)) {
      fail("TABLE_CONFLICT", "同一来源表格存在多个整理方案。");
      continue;
    }
    seenTablePlans.add(planTableKey);

    const sourceMatches = reader.sources.get(tablePlan.sourceKey) ?? [];
    if (sourceMatches.length === 0) {
      fail("SOURCE_NOT_FOUND", "表格方案引用的来源不存在。");
      continue;
    }
    if (sourceMatches.length > 1) {
      fail("SOURCE_CONFLICT", "表格方案引用的来源键不唯一。");
      continue;
    }
    if (!documentTypes.has(tablePlan.sourceKey)) {
      fail("MAPPING_INCOMPLETE", "表格来源缺少唯一资料类型。");
    }
    const tableMatches = reader.tables.get(planTableKey) ?? [];
    if (tableMatches.length === 0) {
      fail("TABLE_NOT_FOUND", "表格方案引用的真实表格不存在。");
      continue;
    }
    if (tableMatches.length > 1) {
      fail("POSITION_INVALID", "表格方案引用的 tableId 不唯一。");
      continue;
    }
    const table = tableMatches[0]!;

    const seenHeaders = new Set<number>();
    for (const row of tablePlan.headerRows) {
      if (!Number.isSafeInteger(row) || row < 1 || row > table.rowCount || seenHeaders.has(row)) {
        fail("POSITION_INVALID", "表头行超出真实表格或重复。");
      }
      seenHeaders.add(row);
    }
    const dataStart = tablePlan.dataRows.start;
    const dataEnd = tablePlan.dataRows.end;
    if (
      !Number.isSafeInteger(dataStart) ||
      !Number.isSafeInteger(dataEnd) ||
      dataStart < 1 ||
      dataEnd < dataStart ||
      dataEnd > table.rowCount
    ) {
      fail("POSITION_INVALID", "数据行范围超出真实表格。");
    }
    for (let row = dataStart; row <= dataEnd; row += 1) {
      if (seenHeaders.has(row)) {
        fail("POSITION_INVALID", "数据行与表头行重叠。");
        break;
      }
    }
    const dataRowCount = Math.max(0, dataEnd - dataStart + 1);
    if (dataRowCount > SOURCE_INGESTION_LIMITS_V1.samples) {
      fail("ROW_LIMIT", "单一表格的数据行超过整理上限。");
    }

    const columns = new Map<SourceColumnSemanticV1, number>();
    const assignedColumns = new Map<number, SourceColumnSemanticV1>();
    for (const mapping of tablePlan.columns) {
      if (
        !Number.isSafeInteger(mapping.column) ||
        mapping.column < 1 ||
        mapping.column > table.columnCount
      ) {
        fail("POSITION_INVALID", "列语义引用超出真实表格列范围。");
        continue;
      }
      const assigned = assignedColumns.get(mapping.column);
      if (assigned !== undefined && (assigned !== "ignore" || mapping.semantic !== "ignore")) {
        fail("MAPPING_CONFLICT", "同一列被赋予了冲突语义。");
      }
      assignedColumns.set(mapping.column, mapping.semantic);
      if (mapping.semantic === "ignore") continue;
      if (columns.has(mapping.semantic)) {
        fail("MAPPING_CONFLICT", "同一源列语义重复。");
        continue;
      }
      columns.set(mapping.semantic, mapping.column);
    }

    const observedColumn = columns.get("observed-at");
    const dateColumn = columns.get("date");
    const timeColumn = columns.get("time");
    if (observedColumn !== undefined && (dateColumn !== undefined || timeColumn !== undefined)) {
      fail("MAPPING_CONFLICT", "完整观测时间与拆分日期时间语义冲突。");
    }
    const splitTime = dateColumn !== undefined || timeColumn !== undefined;
    if (observedColumn === undefined && (dateColumn === undefined || timeColumn === undefined)) {
      fail("MAPPING_INCOMPLETE", "缺少完整观测时间或日期与时刻组合。");
    }
    if (splitTime && tablePlan.dateOrder === undefined) {
      fail("MAPPING_INCOMPLETE", "拆分日期时间缺少显式 dateOrder。");
    }
    if (splitTime && tablePlan.timezone === undefined) {
      fail("TIMEZONE_REQUIRED", "拆分日期时间缺少显式 timezone。");
    }
    if (tablePlan.timezone !== undefined && timezoneOffset(tablePlan.timezone) === undefined) {
      fail("TIMEZONE_REQUIRED", "表格方案时区无效。");
    }

    const unitSource = tablePlan.unitSource;
    if (unitSource !== undefined && !validateReadableLocation(unitSource, "表头单位位置")) {
      usable = false;
    }
    const unitColumn = columns.get("unit");

    const availableColumn = columns.get("available-at");
    let availableAt: string | undefined;
    if (tablePlan.availableAt !== undefined) {
      const parsed = parseTimestamp(
        tablePlan.availableAt,
        tablePlan.dateOrder ?? "ymd",
        tablePlan.timezone,
      );
      if (!parsed.ok || parsed.value === undefined) {
        fail(parsed.code ?? "DATE_INVALID", "方案 availableAt 不是有效带时区时间。");
      } else {
        availableAt = parsed.value;
      }
    }
    if (availableColumn === undefined && availableAt === undefined) {
      fail("AVAILABLE_AT_REQUIRED", "观测缺少可用时间来源。");
    }

    const wideColumns: WideValueColumn[] = [];
    if (tablePlan.layout === "long") {
      if (columns.get("point-id") === undefined) {
        fail("MAPPING_INCOMPLETE", "长表缺少测点语义。");
      }
      if (columns.get("value") === undefined) {
        fail("MAPPING_INCOMPLETE", "长表缺少观测值语义。");
      }
      if (unitColumn === undefined && unitSource === undefined) {
        fail("UNIT_REQUIRED", "长表缺少观测单位来源。");
      }
      if ((tablePlan.wideValueColumns?.length ?? 0) > 0) {
        fail("MAPPING_CONFLICT", "长表不应声明测点分列宽表值列。");
      }
    } else {
      if (columns.get("point-id") !== undefined || columns.get("value") !== undefined) {
        fail("MAPPING_CONFLICT", "宽表测点和值必须由 wideValueColumns 声明。");
      }
      const wideValues = tablePlan.wideValueColumns ?? [];
      if (wideValues.length === 0) {
        fail("MAPPING_INCOMPLETE", "宽表缺少测点值列。");
      }
      const seenValueColumns = new Set<number>();
      for (const wide of wideValues) {
        if (
          !Number.isSafeInteger(wide.column) ||
          wide.column < 1 ||
          wide.column > table.columnCount ||
          seenValueColumns.has(wide.column)
        ) {
          fail("POSITION_INVALID", "宽表测点值列超出真实表格或重复。");
          continue;
        }
        const assigned = assignedColumns.get(wide.column);
        if (assigned !== undefined && assigned !== "ignore") {
          fail("MAPPING_CONFLICT", "宽表值列与普通列语义冲突。");
        }
        seenValueColumns.add(wide.column);
        if (!validateReadableLocation(wide.pointIdSource, "宽表测点位置")) {
          usable = false;
        }
        if (
          wide.unitSource !== undefined &&
          !validateReadableLocation(wide.unitSource, "宽表单位位置")
        ) {
          usable = false;
        }
        const unitAvailable =
          wide.unitSource !== undefined || unitColumn !== undefined || unitSource !== undefined;
        if (!unitAvailable) {
          fail("UNIT_REQUIRED", "宽表测点列缺少观测单位来源。");
        }
        wideColumns.push({
          column: wide.column,
          pointIdSource: wide.pointIdSource,
          ...(wide.unitSource === undefined ? {} : { unitSource: wide.unitSource }),
        });
      }
    }

    if (dataRowCount * Math.max(1, wideColumns.length) > SOURCE_INGESTION_LIMITS_V1.samples) {
      fail("ROW_LIMIT", "表格展开后的观测数超过整理上限。");
    }
    if (!usable) continue;
    configurations.push({
      plan: tablePlan,
      columns,
      wideValueColumns: wideColumns,
      ...(unitSource === undefined ? {} : { unitSource }),
      ...(availableAt === undefined ? {} : { availableAt }),
      dataRowCount,
    });
  }

  const potentialRows = configurations.reduce(
    (total, configuration) =>
      total +
      configuration.dataRowCount *
        (configuration.plan.layout === "wide" ? configuration.wideValueColumns.length : 1),
    0,
  );
  if (potentialRows > SOURCE_INGESTION_LIMITS_V1.samples) {
    collector.add("ROW_LIMIT", "方案总观测数超过整理上限。");
  }

  const readSharedRow = (
    configuration: TableConfiguration,
    row: number,
    pointId?: string,
  ): SharedRow | undefined => {
    let failed = false;
    const origins: SourceIngestionLocationV1[] = [];
    const correctionIds: string[] = [];
    const remember = (field: EffectiveValue | undefined): EffectiveValue | undefined => {
      if (field === undefined) return undefined;
      origins.push(...field.origins);
      correctionIds.push(...field.correctionIds);
      return field;
    };
    const readSemantic = (semantic: SourceColumnSemanticV1): EffectiveValue | undefined => {
      const column = configuration.columns.get(semantic);
      if (column === undefined) return undefined;
      const field = readAt(
        cellAt(configuration.plan.sourceKey, configuration.plan.tableId, row, column),
        "源列 " + semantic,
        pointId,
      );
      if (field === undefined) failed = true;
      return remember(field);
    };

    const sample = readSemantic("sample-key");
    const observedField = readSemantic("observed-at");
    const dateField = readSemantic("date");
    const timeField = readSemantic("time");
    let observedOriginal = "";
    let sampledAt: string | undefined;
    if (observedField !== undefined) {
      observedOriginal = observedField.originalText.trim();
      const parsed = parseTimestamp(
        observedField.text,
        configuration.plan.dateOrder ?? "ymd",
        configuration.plan.timezone,
      );
      if (!parsed.ok || parsed.value === undefined) {
        failed = true;
        collector.add(
          parsed.code ?? "DATE_INVALID",
          "观测时间无效。",
          observedField.origins,
          pointId,
        );
      } else {
        sampledAt = parsed.value;
      }
    } else if (dateField !== undefined && timeField !== undefined) {
      observedOriginal = dateField.originalText.trim() + " " + timeField.originalText.trim();
      const parsed = parseSplitTimestamp(
        dateField.text,
        timeField.text,
        configuration.plan.dateOrder,
        configuration.plan.timezone,
      );
      if (!parsed.ok || parsed.value === undefined) {
        failed = true;
        collector.add(
          parsed.code ?? "DATE_INVALID",
          "拆分日期时间无效。",
          [...dateField.origins, ...timeField.origins],
          pointId,
        );
      } else {
        sampledAt = parsed.value;
      }
    } else {
      failed = true;
      collector.add("MAPPING_INCOMPLETE", "观测时间语义不完整。", origins, pointId);
    }

    const availableField = readSemantic("available-at");
    let availableAt = configuration.availableAt;
    if (availableField !== undefined) {
      const parsed = parseTimestamp(
        availableField.text,
        configuration.plan.dateOrder ?? "ymd",
        configuration.plan.timezone,
      );
      if (!parsed.ok || parsed.value === undefined) {
        failed = true;
        collector.add(
          parsed.code ?? "DATE_INVALID",
          "来源可用时间无效。",
          availableField.origins,
          pointId,
        );
      } else {
        availableAt = parsed.value;
      }
    }
    if (availableAt === undefined) {
      failed = true;
      collector.add("AVAILABLE_AT_REQUIRED", "观测缺少可用时间。", origins, pointId);
    }

    const recordedField = readSemantic("recorded-at");
    let recordedAt: string | undefined;
    if (recordedField !== undefined && recordedField.text.trim() !== "") {
      const parsed = parseTimestamp(
        recordedField.text,
        configuration.plan.dateOrder ?? "ymd",
        configuration.plan.timezone,
      );
      if (!parsed.ok || parsed.value === undefined) {
        failed = true;
        collector.add(
          parsed.code ?? "DATE_INVALID",
          "来源记录时间无效。",
          recordedField.origins,
          pointId,
        );
      } else {
        recordedAt = parsed.value;
      }
    }

    const metadataValue = (
      field: EffectiveValue | undefined,
      semantic: string,
      maximum: number,
    ): string | undefined => {
      if (field === undefined) return undefined;
      const value = field.text.trim();
      if (value === "") return undefined;
      if (value.length > maximum) {
        failed = true;
        collector.add("METADATA_INVALID", semantic + "超过允许长度。", field.origins, pointId);
        return undefined;
      }
      return value;
    };
    const quality = metadataValue(readSemantic("quality"), "quality", 500);
    const instrument = metadataValue(readSemantic("instrument"), "instrument", 500);
    const operator = metadataValue(readSemantic("operator"), "operator", 500);
    const note = metadataValue(readSemantic("note"), "note", 4_000);

    if (failed || sampledAt === undefined || availableAt === undefined) return undefined;
    return {
      ...(sample === undefined ? {} : { sample }),
      observedOriginal,
      sampledAt,
      availableAt,
      ...(recordedAt === undefined ? {} : { recordedAt }),
      ...(quality === undefined ? {} : { quality }),
      ...(instrument === undefined ? {} : { instrument }),
      ...(operator === undefined ? {} : { operator }),
      ...(note === undefined ? {} : { note }),
      origins: uniqueLocations(origins),
      correctionIds: uniqueStrings(correctionIds),
    };
  };

  const seenSampleKeys = new Set<string>();
  const makeObservation = (args: {
    readonly configuration: TableConfiguration;
    readonly row: number;
    readonly valueColumn: number;
    readonly pointId: string;
    readonly pointField: EffectiveValue;
    readonly valueField: EffectiveValue;
    readonly unitField: EffectiveValue;
    readonly shared: SharedRow;
  }): SourceIngestionObservationV1 | undefined => {
    const pointId = args.pointId.trim();
    const unit = args.unitField.text.trim();
    const value = parseNumber(args.valueField.text);
    if (pointId === "" || pointId.length > 500) {
      collector.add("MAPPING_INCOMPLETE", "测点编号为空或超长。", args.pointField.origins);
      return undefined;
    }
    if (unit === "" || unit.length > 500) {
      collector.add("UNIT_REQUIRED", "观测单位为空或超长。", args.unitField.origins, pointId);
      return undefined;
    }
    if (value === undefined) {
      collector.add("VALUE_INVALID", "观测值不是有限数值。", args.valueField.origins, pointId);
      return undefined;
    }
    const suppliedSampleKey = args.shared.sample?.text.trim();
    if (suppliedSampleKey !== undefined && suppliedSampleKey.length > 500) {
      collector.add("SAMPLE_KEY_INVALID", "sample-key 超过允许长度。", args.shared.sample?.origins);
      return undefined;
    }
    const sampleKey = sourceSampleKey(
      suppliedSampleKey,
      args.configuration.plan.sourceKey,
      args.configuration.plan.tableId,
      args.row,
      args.valueColumn,
    );
    const occurrence = keyed(pointId, sampleKey);
    const origins = uniqueLocations([
      ...args.pointField.origins,
      ...args.valueField.origins,
      ...args.unitField.origins,
      ...(args.shared.sample?.origins ?? []),
      ...args.shared.origins,
    ]);
    if (seenSampleKeys.has(occurrence)) {
      collector.add("SAMPLE_KEY_DUPLICATE", "同一测点的观测来源键重复。", origins, pointId);
      return undefined;
    }
    if (origins.length > 32) {
      collector.add("ORIGIN_LIMIT", "观测证据位置超过允许数量。", origins, pointId);
      return undefined;
    }
    seenSampleKeys.add(occurrence);
    const correctionIds = uniqueStrings([
      ...args.pointField.correctionIds,
      ...args.valueField.correctionIds,
      ...args.unitField.correctionIds,
      ...(args.shared.sample?.correctionIds ?? []),
      ...args.shared.correctionIds,
    ]);
    const sourceMetadata: MonitoringSourceMetadataV2 = {
      availableAt: args.shared.availableAt,
      ...(args.shared.recordedAt === undefined ? {} : { sourceRecordedAt: args.shared.recordedAt }),
      ...(args.shared.quality === undefined ? {} : { reportedQuality: args.shared.quality }),
      ...(args.shared.instrument === undefined ? {} : { instrument: args.shared.instrument }),
      ...(args.shared.operator === undefined ? {} : { operator: args.shared.operator }),
      ...(args.shared.note === undefined ? {} : { note: args.shared.note }),
    };
    return {
      sourceSampleKey: sampleKey,
      pointId,
      sampledAt: args.shared.sampledAt,
      value,
      unit,
      sourceMetadata,
      original: {
        value: args.valueField.originalText,
        unit: args.unitField.originalText,
        observedAt: args.shared.observedOriginal,
      },
      origins,
      correctionIds,
    };
  };

  const seenBaselinePoints = new Set<string>();
  const addBaseline = (baseline: SourceIngestionBaselineV1): void => {
    const pointId = baseline.pointId.trim();
    if (pointId === "" || pointId.length > 500) {
      collector.add("BASELINE_INVALID", "基准测点编号为空或超长。");
      return;
    }
    if (excludedPoints.has(pointId)) return;
    if (seenBaselinePoints.has(pointId)) {
      collector.add("BASELINE_DUPLICATE", "同一测点存在多个基准方案。", [], pointId);
      return;
    }
    if (baseline.method === "single" && baseline.values.length !== 1) {
      collector.add("BASELINE_INVALID", "单值基准必须引用一个位置。", [], pointId);
      return;
    }
    const values: number[] = [];
    const origins: SourceIngestionLocationV1[] = [];
    const correctionIds = new Set<string>();
    for (const location of baseline.values) {
      const field = readAt(location, "基准值位置", pointId);
      if (field === undefined) return;
      origins.push(...field.origins);
      for (const id of field.correctionIds) correctionIds.add(id);
      const value = parseNumber(field.text);
      if (value === undefined) {
        collector.add("VALUE_INVALID", "基准值不是有限数值。", field.origins, pointId);
        return;
      }
      values.push(value);
    }
    const unitField = readAt(baseline.unitSource, "基准单位位置", pointId);
    if (unitField === undefined) return;
    origins.push(...unitField.origins);
    for (const id of unitField.correctionIds) correctionIds.add(id);
    const unit = unitField.text.trim();
    if (unit === "") {
      collector.add("UNIT_REQUIRED", "基准单位为空。", unitField.origins, pointId);
      return;
    }
    const value =
      baseline.method === "single"
        ? values[0]!
        : values.reduce((total, item) => total + item, 0) / values.length;
    if (!Number.isFinite(value)) {
      collector.add("VALUE_INVALID", "基准计算结果不是有限数值。", origins, pointId);
      return;
    }
    const uniqueOrigins = uniqueLocations(origins);
    if (uniqueOrigins.length > 512) {
      collector.add("ORIGIN_LIMIT", "基准证据位置超过允许数量。", uniqueOrigins, pointId);
      return;
    }
    seenBaselinePoints.add(pointId);
    baselines.push({
      pointId,
      value,
      unit,
      direction: baseline.direction,
      origins: uniqueOrigins,
      ...(correctionIds.size ? { correctionIds: [...correctionIds] } : {}),
    });
  };

  const appendObservation = (observation: SourceIngestionObservationV1): boolean => {
    if (rows.length >= SOURCE_INGESTION_LIMITS_V1.samples) {
      collector.add("ROW_LIMIT", "返回观测数达到整理上限。");
      return false;
    }
    rows.push(observation);
    return true;
  };

  outer: for (const configuration of configurations) {
    for (const baseline of configuration.plan.baselines ?? []) {
      addBaseline(baseline);
    }
    const { start, end } = configuration.plan.dataRows;
    for (let row = start; row <= end; row += 1) {
      if (configuration.plan.layout === "long") {
        const pointColumn = configuration.columns.get("point-id");
        const valueColumn = configuration.columns.get("value");
        if (pointColumn === undefined || valueColumn === undefined) continue;
        const pointField = readAt(
          cellAt(configuration.plan.sourceKey, configuration.plan.tableId, row, pointColumn),
          "测点编号",
        );
        if (pointField === undefined) continue;
        const pointId = pointField.text.trim();
        if (pointId === "") {
          collector.add("MAPPING_INCOMPLETE", "测点编号为空。", pointField.origins);
          continue;
        }
        if (excludedPoints.has(pointId)) continue;
        const shared = readSharedRow(configuration, row, pointId);
        if (shared === undefined) continue;
        const valueField = readAt(
          cellAt(configuration.plan.sourceKey, configuration.plan.tableId, row, valueColumn),
          "观测值",
          pointId,
        );
        if (valueField === undefined) continue;
        const configuredUnitColumn = configuration.columns.get("unit");
        const unitField =
          configuredUnitColumn === undefined
            ? configuration.unitSource === undefined
              ? undefined
              : readAt(configuration.unitSource, "观测单位", pointId)
            : readAt(
                cellAt(
                  configuration.plan.sourceKey,
                  configuration.plan.tableId,
                  row,
                  configuredUnitColumn,
                ),
                "观测单位",
                pointId,
              );
        if (unitField === undefined) continue;
        const observation = makeObservation({
          configuration,
          row,
          valueColumn,
          pointId,
          pointField,
          valueField,
          unitField,
          shared,
        });
        if (observation !== undefined && !appendObservation(observation)) break outer;
        continue;
      }

      const points = configuration.wideValueColumns.map((wide) => {
        const pointField = readAt(wide.pointIdSource, "宽表测点编号", undefined);
        const pointId = pointField?.text.trim() ?? "";
        if (pointField !== undefined && pointId === "") {
          collector.add("MAPPING_INCOMPLETE", "宽表测点编号为空。", pointField.origins);
        }
        return { wide, pointField, pointId };
      });
      const activePoints = points.filter(
        (point) =>
          point.pointField !== undefined &&
          point.pointId !== "" &&
          !excludedPoints.has(point.pointId),
      );
      if (activePoints.length === 0) continue;
      const shared = readSharedRow(configuration, row);
      if (shared === undefined) continue;
      const pointIds = new Set<string>();
      for (const point of activePoints) {
        if (pointIds.has(point.pointId)) {
          collector.add(
            "MAPPING_CONFLICT",
            "同一宽表行中的测点编号重复。",
            point.pointField?.origins,
            point.pointId,
          );
          continue;
        }
        pointIds.add(point.pointId);
        const valueField = readAt(
          cellAt(configuration.plan.sourceKey, configuration.plan.tableId, row, point.wide.column),
          "宽表观测值",
          point.pointId,
        );
        if (valueField === undefined) continue;
        const unitSource =
          point.wide.unitSource ??
          (configuration.columns.get("unit") === undefined ? configuration.unitSource : undefined);
        const configuredUnitColumn = configuration.columns.get("unit");
        const unitField =
          point.wide.unitSource !== undefined
            ? readAt(point.wide.unitSource, "宽表观测单位", point.pointId)
            : configuredUnitColumn === undefined
              ? unitSource === undefined
                ? undefined
                : readAt(unitSource, "宽表观测单位", point.pointId)
              : readAt(
                  cellAt(
                    configuration.plan.sourceKey,
                    configuration.plan.tableId,
                    row,
                    configuredUnitColumn,
                  ),
                  "宽表观测单位",
                  point.pointId,
                );
        if (unitField === undefined || point.pointField === undefined) continue;
        const observation = makeObservation({
          configuration,
          row,
          valueColumn: point.wide.column,
          pointId: point.pointId,
          pointField: point.pointField,
          valueField,
          unitField,
          shared,
        });
        if (observation !== undefined && !appendObservation(observation)) break outer;
      }
    }
  }

  return {
    rows,
    baselines,
    issues: collector.issues,
    valid: !collector.isBlocked(),
  };
};

export const validateSourceIngestionPlan = (input: {
  readonly documents: readonly SourceIngestionDocumentV1[];
  readonly plan: SourceIngestionPlanV1;
  readonly decisions: readonly SourceIngestionCorrectionDecisionV1[];
  readonly excludedPointIds?: readonly string[];
}): SourceIngestionIssueV1[] => executeSourceIngestionPlan(input).issues;
