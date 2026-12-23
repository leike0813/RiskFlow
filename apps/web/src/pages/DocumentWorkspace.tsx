import { useAssistantSelection } from "../agent/AssistantDialog";
import { useViewMode } from "../app/viewMode.js";
import { pages } from "../app/pageAddressTable.js";
import { ProjectNavigationGroups } from "./project/ProjectNavigationGroups.js";
import { monitoringImportPath } from "./project/projectNavigation.js";
import { randomId } from "../shared/randomId.js";
import { lazy, Suspense, useEffect, useReducer, useRef, useState, type ReactNode } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Button, Checkbox, Drawer, Empty, Input, Modal, Select, Space, Tabs, Tag } from "antd";
import {
  SourceVersionRefV1Schema,
  type SourceVersionRefV1,
  type SpatialScopeRefV1,
} from "@riskflow/contracts/ports";
import {
  MaterialParseResultRefV1Schema,
  type EvidenceReferenceV2,
  type MaterialParseResultRefV1,
} from "@riskflow/contracts/common";
import {
  MaterialMetadataInputV1Schema,
  type ProjectMaterialMaintenanceCommandV1,
} from "@riskflow/contracts/materials";
import { ContentArtifactRefV1Schema } from "@riskflow/contracts/ports";
import {
  SOURCE_IMPORT_LIMITS_V1,
  type SourceDocumentBlockV1,
  type SourceImportCommandV1,
  type SourceImportItemV1,
  type SourceIngestionWorkspaceV1,
  type SourceWorkspaceMetadataV1,
} from "@riskflow/contracts/engineering-workspace";
import type { SourceDocumentTypeV1 } from "@riskflow/contracts/vocabulary";
import { sourceOriginalPath } from "../api/client";
import { useEngineering, usePageQuery, useProjectPath } from "../api/engineering";
import { C09_CLIENT_V1 } from "../api/http";
import { readEngineeringWorkspaceContext } from "../api/engineeringWorkspace";
import {
  prepareSourceImport,
  readSourceDocument,
  readSourceImports,
  readUploadBase64,
  matchRecoveryFiles,
  uploadStagedFiles,
  type RecoveryPairV1,
  sendSourceImport,
} from "../api/documentWorkspace";
import { readSourceIngestionWorkspace } from "../api/sourceIngestion";
import {
  readCurrentReleaseSet,
  readPublishedProjectRuleSet,
  readShareableKnowledgeRelease,
} from "../api/operations";
import {
  prepareMaterialMaintenance,
  sendMaterialMaintenance,
  prepareMaterialCommand,
  sendMaterialCommand,
} from "../api/materials";
import {
  SOURCE_FILE_ACCEPT_V1,
  importFailureMessage,
  sourceFileIssueV1,
  sourceFileMediaTypeV1,
} from "../api/sourceUpload";
import { ConfirmButton, useProjectConfirmationScope } from "../components/ConfirmButton";
import { PageStateView } from "../components/PageStateView";
import { StatusTag } from "../components/StatusTag";
import { TechnicalDetails } from "../components/TechnicalDetails";
import type { SpatialScopeNodeView } from "../api/operations";
import { formatLocalDateTimeV1 } from "../components/HistoryBatchList";
import type { CommandConfirmationPlanV1 } from "../shared/confirmation";
import { SourceDocumentContent } from "./SourceDocumentContent";
import { DocumentLibraryPane } from "./documents/DocumentLibraryPane";
import { DocumentReaderPane } from "./documents/DocumentReaderPane";
import { documentTypeOptions } from "./SourceIngestionReview";
import { SourceProcessingActions } from "./project/SourceProcessingActions";
import "./DocumentWorkspace.css";

const DocumentOriginalView = lazy(async () => ({
  default: (await import("./DocumentOriginalView")).DocumentOriginalView,
}));

export { matchRecoveryFiles, uploadStagedFiles } from "../api/documentWorkspace";
export type { RecoveryPairV1 } from "../api/documentWorkspace";

type WorkspaceView = "original" | "parsed" | "compare";
type WorkspaceSection = "library" | "drafts" | "tasks";
type LibraryFilter = "all" | "registered" | "parsed";
type Reader = "original" | "parsed";

export type ReaderPositionV1 = Readonly<{
  cursor?: string;
  table?: Readonly<{ tableId: string; rowOffset: number }>;
}>;
export type ReaderPagesV1 = Readonly<Record<Reader, ReaderPositionV1>>;
type ReaderActionV1 =
  | Readonly<{ type: "setCursor"; reader: Reader; cursor?: string | undefined }>
  | Readonly<{ type: "start"; reader: Reader }>
  | Readonly<{ type: "next"; reader: Reader; cursor?: string | undefined }>
  | Readonly<{ type: "table"; reader: Reader; tableId: string; rowOffset: number }>
  | Readonly<{ type: "reset" }>;

export function readerPagesReducer(state: ReaderPagesV1, action: ReaderActionV1): ReaderPagesV1 {
  if (action.type === "reset") return { original: {}, parsed: {} };
  const current = state[action.reader];
  switch (action.type) {
    case "setCursor":
      if (current.cursor === action.cursor) return state;
      return { ...state, [action.reader]: action.cursor ? { cursor: action.cursor } : {} };
    case "start":
      return current.cursor === undefined && current.table === undefined
        ? state
        : { ...state, [action.reader]: {} };
    case "next":
      return { ...state, [action.reader]: action.cursor ? { cursor: action.cursor } : {} };
    case "table":
      return {
        ...state,
        [action.reader]: {
          ...(current.cursor === undefined ? {} : { cursor: current.cursor }),
          table: { tableId: action.tableId, rowOffset: action.rowOffset },
        },
      };
  }
  return state;
}

const releaseEvidence = (release: {
  candidateEvidenceReferences: readonly EvidenceReferenceV2[];
}) => [...release.candidateEvidenceReferences];

export type PreparedImportV1 = Readonly<{
  commands: readonly SourceImportCommandV1[];
  files?: readonly File[];
  metadataBaseline?: readonly Pick<SourceImportItemV1, "itemId" | "metadata">[];
}>;

type ImportIdentities = Readonly<{ batchId: string; itemIds: readonly string[] }>;

const importId = (): string => `import-${randomId()}`;

/** Confirm opens with stable item identities; file bytes are read only after submit. */
export function prepareNewImport(
  projectId: string,
  files: readonly File[],
  identities?: ImportIdentities,
): PreparedImportV1 {
  const batchId = identities?.batchId ?? importId();
  const itemIds = identities?.itemIds ?? files.map(() => `file-${randomId()}`);
  if (itemIds.length !== files.length) throw new Error("IMPORT_IDENTITIES_MISMATCH");
  const targets = files.map((file, index) => {
    const mediaType = sourceFileMediaTypeV1(file.name);
    if (mediaType === undefined) throw new Error("UNSUPPORTED_FILE_TYPE");
    return {
      itemId: itemIds[index]!,
      fileName: file.name,
      mediaType,
      byteLength: file.size,
    };
  });
  const stage = files.map((_, index) =>
    prepareSourceImport(projectId, {
      kind: "stage-file",
      batchId,
      itemId: itemIds[index]!,
      contentBase64: "AAAA",
    }),
  );
  return {
    commands: [
      prepareSourceImport(projectId, { kind: "create-batch", batchId, files: targets }),
      ...stage,
    ],
    files: [...files],
  };
}

export function prepareRecoveryImport(
  projectId: string,
  batchId: string,
  pairs: readonly RecoveryPairV1[],
): PreparedImportV1 {
  return {
    commands: pairs.map((pair) =>
      prepareSourceImport(projectId, {
        kind: "stage-file",
        batchId,
        itemId: pair.itemId,
        contentBase64: "AAAA",
      }),
    ),
    files: pairs.map((pair) => pair.file),
  };
}

/** Empty public fields inherit their existing item value. */
export function mergeMetadata(
  original: SourceWorkspaceMetadataV1,
  changes: SourceWorkspaceMetadataV1,
): SourceWorkspaceMetadataV1 {
  const merged = { ...original };
  for (const key of Object.keys(changes) as (keyof SourceWorkspaceMetadataV1)[]) {
    const value = changes[key];
    if (value !== undefined && value !== "") Object.assign(merged, { [key]: value });
  }
  return merged;
}

export const withDocumentFileName = (
  metadata: SourceWorkspaceMetadataV1,
  fileName: string,
): SourceWorkspaceMetadataV1 =>
  metadata.name === undefined || metadata.name.trim() === ""
    ? { ...metadata, name: fileName }
    : metadata;

const PARSE_STATUS_LABEL: Record<NonNullable<SourceImportItemV1["parseStatus"]>, string> = {
  queued: "解析排队",
  running: "解析中",
  succeeded: "解析完成",
  failed: "解析失败",
};

const UNDERSTANDING_STATUS_LABEL: Record<SourceIngestionWorkspaceV1["status"], string> = {
  "configuration-missing": "理解未配置",
  pending: "理解排队",
  running: "理解中",
  review: "理解待核对",
  confirmed: "整理已确认",
  failed: "理解失败",
};

const metadataComplete = (metadata: SourceWorkspaceMetadataV1): boolean =>
  Boolean(
    metadata.name &&
    metadata.documentType &&
    metadata.occurredAt &&
    metadata.projectRevisionRef &&
    metadata.spatialScopeRef,
  );

const STATUS_LABELS = {
  draft: "待整理",
  queued: "排队中",
  registering: "登记中",
  parsing: "解析中",
  succeeded: "已完成",
  failed: "失败",
  discarded: "已移除",
} as const;
const ACTIVE_STATUSES = new Set<SourceImportItemV1["status"]>(["queued", "registering", "parsing"]);
const refKey = (ref?: SourceVersionRefV1): string =>
  ref ? `${ref.reference.entityId}@${ref.reference.versionId}` : "";
const localTime = (value?: string): string => {
  if (value === undefined) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.valueOf())) return "";
  return new Date(parsed.valueOf() - parsed.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
};

export interface RegistrationConfirmationFactItemV1 {
  readonly fileName: string;
  readonly documentTypeLabel: string;
  readonly deliveredAtLabel: string;
  readonly scopeLabel: string;
}

export const registrationConfirmationFactsV1 = (
  items: readonly RegistrationConfirmationFactItemV1[],
): readonly string[] =>
  items.flatMap((item) => [
    `资料：${item.fileName}`,
    `资料类型：${item.documentTypeLabel}`,
    `交付时间：${item.deliveredAtLabel}`,
    `覆盖区段：${item.scopeLabel}`,
  ]);

const documentTypeLabel = (value: string | undefined): string =>
  documentTypeOptions(value).find((option) => option.value === value)?.label ?? "未填写";
const parseView = (value: string | null): WorkspaceView =>
  value === "parsed" || value === "compare" ? value : "original";
const parseSection = (value: string | null): WorkspaceSection =>
  value === "drafts" || value === "tasks" ? value : "library";
const parseFilter = (value: string | null): LibraryFilter =>
  value === "registered" || value === "parsed" ? value : "all";
const parsePage = (value: string | null): number | undefined => {
  const page = Number(value);
  return Number.isSafeInteger(page) && page > 0 ? page : undefined;
};
const isSameSource = (left: SourceVersionRefV1, right: SourceVersionRefV1): boolean =>
  left.reference.entityId === right.reference.entityId &&
  left.reference.versionId === right.reference.versionId;

export interface RegisteredMissingMaterialViewV1 {
  readonly material: string;
  readonly scopeName: string;
  readonly processName: string;
}

/** 只读汇总当前工程上下文已登记的缺项名称，不虚构缺失资料实体或前端消缺。 */
export function collectMissingMaterialsV1(
  spatialScopes: readonly SpatialScopeNodeView[],
  spatialScopeRef?: { readonly reference: { readonly entityId: string } } | null,
  engineeringProcessRef?: { readonly reference: { readonly entityId: string } } | null,
): readonly RegisteredMissingMaterialViewV1[] {
  const scopeId = spatialScopeRef?.reference.entityId;
  const processId = engineeringProcessRef?.reference.entityId;
  const scoped =
    scopeId !== undefined
      ? spatialScopes.filter((scope) => scope.spatialScopeRef.reference.entityId === scopeId)
      : spatialScopes;
  const seen = new Set<string>();
  const results: RegisteredMissingMaterialViewV1[] = [];
  for (const scope of scoped) {
    for (const process of scope.processes ?? []) {
      if (processId !== undefined && process.processRef.reference.entityId !== processId) continue;
      for (const raw of process.missingMaterials ?? []) {
        const material = raw.trim();
        if (material === "") continue;
        const key = `${scope.name}|${process.name}|${material}`;
        if (seen.has(key)) continue;
        seen.add(key);
        results.push({ material, scopeName: scope.name, processName: process.name });
      }
    }
  }
  return results;
}

/** 资料列表与详情共用同一组导航状态，监测返回目标在其中不丢失。 */
export const documentWorkspaceParams = (input: {
  readonly search: string;
  readonly filter: LibraryFilter;
  readonly section: WorkspaceSection;
  readonly libraryCursor?: string | undefined;
  readonly importCursor?: string | undefined;
  readonly returnTarget?: string | undefined;
}): URLSearchParams => {
  const query = new URLSearchParams();
  if (input.search) query.set("search", input.search);
  if (input.filter !== "all") query.set("filter", input.filter);
  if (input.section !== "library") query.set("section", input.section);
  if (input.libraryCursor) query.set("cursor", input.libraryCursor);
  if (input.importCursor) query.set("importCursor", input.importCursor);
  if (input.returnTarget === "monitoring-import") query.set("return", "monitoring-import");
  return query;
};

export default function DocumentWorkspace() {
  const { selector } = useEngineering();
  return (
    <>
      <ProjectNavigationGroups />
      <Workspace key={selector.projectId ?? "none"} />
    </>
  );
}

function Workspace() {
  const { selector, context: engineeringContext, state: engineeringState } = useEngineering();
  const projectId = selector.projectId;
  const navigate = useNavigate();
  const path = useProjectPath();
  const { documentId: docId } = useParams<{ documentId: string }>();
  const [params, setParams] = useSearchParams();
  const confirmationScope = useProjectConfirmationScope();

  const search = params.get("search") ?? "";
  const filter = parseFilter(params.get("filter"));
  const section = parseSection(params.get("section"));
  const view = parseView(params.get("view"));
  const page = parsePage(params.get("page"));
  const segment = params.get("segment") ?? undefined;
  const returnToMonitoring = params.get("return") === "monitoring-import";
  const libraryCursor = params.get("cursor") ?? undefined;
  const originalCursor = params.get("originalCursor") ?? undefined;
  const parsedCursor = params.get("parsedCursor") ?? undefined;
  const focusedSegment = params.get("focusSegment") ?? undefined;
  const importCursor =
    section === "library" ? undefined : (params.get("importCursor") ?? undefined);
  const historyCursor = params.get("historyCursor") ?? undefined;
  const parsedId = params.get("parseId");
  const parsedVersion = params.get("parseVersion");
  const selectedParse =
    parsedId && parsedVersion
      ? MaterialParseResultRefV1Schema.parse({
          kind: "material-parse-result",
          reference: { entityId: parsedId, versionId: parsedVersion },
        })
      : undefined;
  const selectedLibrary = [...new Set(params.getAll("selection"))].slice(0, 50);

  const [revision, setRevision] = useState(0);
  const [originalRevision, setOriginalRevision] = useState(0);
  const [maximized, setMaximized] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [fileError, setFileError] = useState<string>();
  const [dragging, setDragging] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [showEditor, setShowEditor] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [maintenance, setMaintenance] = useState<"placement" | "correction" | "parses">();
  const [placementScopes, setPlacementScopes] = useState<SpatialScopeRefV1[]>([]);
  const [placementStatus, setPlacementStatus] = useState<"active" | "removed">("active");
  const [maintenanceReason, setMaintenanceReason] = useState("");
  const [parseCursor, setParseCursor] = useState<string>();
  const [correctionFrom, setCorrectionFrom] = useState<MaterialParseResultRefV1>();
  const [correctionTo, setCorrectionTo] = useState<MaterialParseResultRefV1>();
  const [usageCursor, setUsageCursor] = useState<string>();
  const [showProcessing, setShowProcessing] = useState(false);
  const [showLibrarySelection, setShowLibrarySelection] = useState(false);
  const [showRecovery, setShowRecovery] = useState(false);
  const [editingFormal, setEditingFormal] = useState(false);
  const [metadata, setMetadata] = useState<SourceWorkspaceMetadataV1>({});
  const [dirty, setDirty] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareReleaseKey, setShareReleaseKey] = useState("");
  const [shareName, setShareName] = useState("");
  const [shareText, setShareText] = useState("");
  const [shareVisibility, setShareVisibility] = useState<"shared" | "specified">("shared");
  const [shareAccounts, setShareAccounts] = useState("");
  const [batchId, setBatchId] = useState<string>();
  const [retryFiles, setRetryFiles] = useState<{ batchId: string; pairs: RecoveryPairV1[] }>();
  const [recovery, setRecovery] = useState<
    Readonly<{
      batchId: string;
      pairs: readonly RecoveryPairV1[];
    }>
  >();
  const [processingRef, setProcessingRef] = useState<SourceVersionRefV1>();
  const [pendingDiscard, setPendingDiscard] = useState<{ run: () => void }>();
  const [located, setLocated] = useState<{
    key: string;
    highlight: { pageNumber?: number; coordinate?: SourceDocumentBlockV1["coordinate"] };
  }>();
  const [readerPages, dispatchReader] = useReducer(readerPagesReducer, {
    original: originalCursor ? { cursor: originalCursor } : {},
    parsed: parsedCursor ? { cursor: parsedCursor } : {},
  } as ReaderPagesV1);
  const fileInput = useRef<HTMLInputElement>(null);
  const recoveryInput = useRef<HTMLInputElement>(null);
  const previousSource = useRef<string | undefined>(undefined);
  const previousSegment = useRef<string | undefined>(segment);
  const afterConfirmation = useRef<(() => void) | undefined>(undefined);

  const refresh = (): void => setRevision((value) => value + 1);
  const updateParams = (change: (next: URLSearchParams) => void, replace = true): void => {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        change(next);
        return next;
      },
      { replace },
    );
  };
  const setParam = (key: string, value: string | undefined): void =>
    updateParams((next) => {
      if (value) next.set(key, value);
      else next.delete(key);
    });
  const setSelectionParam = (values: readonly string[]): void =>
    updateParams((next) => {
      next.delete("selection");
      for (const value of [...new Set(values)].slice(0, 50)) next.append("selection", value);
    });
  const protectDirty = (run: () => void): void => {
    if (dirty) setPendingDiscard({ run });
    else run();
  };

  const sourceRef: SourceVersionRefV1 | undefined = docId
    ? {
        kind: "source-version",
        reference: { entityId: docId, versionId: params.get("version") ?? "1" },
      }
    : undefined;
  const sourceKey = refKey(sourceRef);

  useEffect(() => {
    if (previousSource.current !== undefined && previousSource.current !== sourceKey)
      dispatchReader({ type: "reset" });
    previousSource.current = sourceKey;
  }, [sourceKey]);
  useEffect(() => {
    if (previousSegment.current !== segment) {
      dispatchReader({ type: "start", reader: "parsed" });
      previousSegment.current = segment;
    }
  }, [segment]);
  useEffect(() => {
    dispatchReader({ type: "setCursor", reader: "original", cursor: originalCursor });
  }, [originalCursor]);
  useEffect(() => {
    dispatchReader({ type: "setCursor", reader: "parsed", cursor: parsedCursor });
  }, [parsedCursor]);
  useEffect(() => {
    if (!dirty) return;
    const before = (event: BeforeUnloadEvent): void => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", before);
    return () => window.removeEventListener("beforeunload", before);
  }, [dirty]);

  const base = usePageQuery(async (id, signal) => {
    const [access, context] = await Promise.all([
      C09_CLIENT_V1.readProjectAccessPresentation(id, signal),
      readEngineeringWorkspaceContext(id, {}, signal),
    ]);
    return { access, context };
  }, []);
  const scopes = base.state.kind === "ready" ? base.state.value.context.spatialScopes : [];
  const scopeOptions = scopes.map(({ spatialScopeRef, name }) => ({
    value: spatialScopeRef.reference.entityId,
    label: name,
  }));
  const writable =
    base.state.kind === "ready" &&
    base.state.value.access.actions.includes("register-source-and-monitoring");
  const canMaintain =
    base.state.kind === "ready" && base.state.value.access.actions.includes("manage-project");
  const canEditMetadata = editingFormal ? canMaintain : writable;
  const { systemAdministrator } = useViewMode();
  const shareEligible =
    systemAdministrator &&
    base.state.kind === "ready" &&
    base.state.value.access.actions.includes("submit-rule-and-knowledge-revision");
  const published = usePageQuery(
    async (id, signal) => (shareOpen ? readCurrentReleaseSet(id, signal) : []),
    [shareOpen, revision],
  );
  const shareOptions = published.state.kind === "ready" ? published.state.value : [];
  const selectedMember = shareOptions.find(
    (release) =>
      `${release.releaseRef.reference.entityId}@${release.releaseRef.reference.versionId}` ===
      shareReleaseKey,
  );
  const selectedShare = usePageQuery(
    async (id, signal) =>
      selectedMember
        ? selectedMember.definitionType === "project-rule-set"
          ? readPublishedProjectRuleSet(id, selectedMember.releaseRef, signal)
          : readShareableKnowledgeRelease(id, selectedMember.releaseRef, signal)
        : undefined,
    [shareReleaseKey, shareOpen],
  );
  const selectedShareValue =
    selectedShare.state.kind === "ready" ? selectedShare.state.value : undefined;
  const library = usePageQuery(
    async (id, signal) =>
      readSourceDocument(
        id,
        {
          kind: "library",
          search: search || undefined,
          status: filter,
          ...(libraryCursor ? { cursor: libraryCursor } : {}),
        },
        signal,
      ),
    [search, filter, libraryCursor, revision],
  );
  const imports = usePageQuery(
    async (id, signal) =>
      readSourceImports(
        id,
        { kind: "list", ...(importCursor ? { cursor: importCursor } : {}) },
        signal,
      ),
    [revision, importCursor],
  );
  const batches =
    imports.state.kind === "ready" && imports.state.value.kind === "batches"
      ? imports.state.value.batches
      : [];
  const batch = batches.find((entry) => entry.batchId === batchId) ?? batches[0];
  const missingFiles =
    batch?.items.filter((entry) => !entry.uploaded && entry.status === "draft") ?? [];
  const retryPairs =
    retryFiles && retryFiles.batchId === batch?.batchId
      ? retryFiles.pairs.filter((pair) => missingFiles.some((item) => item.itemId === pair.itemId))
      : [];
  /** 只读当前批次引用的整理工作区；不罗列全库，超过一页的整理任务同样可见。 */
  const batchIngestionIds = [
    ...new Set(
      (batch?.items ?? [])
        .map((entry) => entry.ingestionRef?.reference.entityId)
        .filter((value): value is string => value !== undefined),
    ),
  ];
  const ingestionWorkspaces = usePageQuery(
    async (id, signal) =>
      Promise.all(
        batchIngestionIds.map((workspaceId) =>
          readSourceIngestionWorkspace(id, workspaceId, signal),
        ),
      ),
    [batchIngestionIds.join("|"), revision],
  );
  const ingestionByWorkspaceId = new Map(
    (ingestionWorkspaces.state.kind === "ready" ? ingestionWorkspaces.state.value : []).map(
      (workspace) => [workspace.workspaceId, workspace] as const,
    ),
  );
  const understandingFor = (entry: SourceImportItemV1): SourceIngestionWorkspaceV1 | undefined =>
    entry.ingestionRef === undefined
      ? undefined
      : ingestionByWorkspaceId.get(entry.ingestionRef.reference.entityId);
  const active =
    batches.some((entry) =>
      entry.items.some(
        (item) =>
          ACTIVE_STATUSES.has(item.status) ||
          item.parseStatus === "queued" ||
          item.parseStatus === "running",
      ),
    ) ||
    (ingestionWorkspaces.state.kind === "ready" &&
      ingestionWorkspaces.state.value.some(
        (workspace) => workspace.status === "pending" || workspace.status === "running",
      ));
  useEffect(() => {
    if (!active || showEditor) return;
    const timer = window.setInterval(refresh, 3000);
    return () => window.clearInterval(timer);
  }, [active, showEditor]);

  const detail = usePageQuery(
    async (id, signal) =>
      sourceRef
        ? readSourceDocument(id, { kind: "metadata", sourceVersionRef: sourceRef }, signal)
        : null,
    [sourceKey, revision],
  );
  const item =
    detail.state.kind === "ready" && detail.state.value?.kind === "metadata"
      ? detail.state.value.item
      : undefined;
  const material =
    detail.state.kind === "ready" && detail.state.value?.kind === "metadata"
      ? detail.state.value.material
      : undefined;
  const parseHistory = usePageQuery(
    async (id, signal) =>
      sourceRef && maintenance && maintenance !== "placement"
        ? readSourceDocument(
            id,
            {
              kind: "parses",
              sourceVersionRef: sourceRef,
              limit: 50,
              ...(parseCursor ? { cursor: parseCursor } : {}),
            },
            signal,
          )
        : null,
    [sourceKey, maintenance, parseCursor, revision],
  );
  const parseHistoryPage =
    parseHistory.state.kind === "ready" && parseHistory.state.value?.kind === "parses"
      ? parseHistory.state.value
      : undefined;
  const usage = usePageQuery(
    async (id, signal) =>
      sourceRef && maintenance === "correction" && correctionFrom
        ? readSourceDocument(
            id,
            {
              kind: "rule-usage",
              sourceVersionRef: sourceRef,
              parseResultRef: correctionFrom,
              limit: 50,
              ...(usageCursor ? { cursor: usageCursor } : {}),
            },
            signal,
          )
        : null,
    [sourceKey, maintenance, JSON.stringify(correctionFrom), usageCursor, revision],
  );
  const content = usePageQuery(
    async (id, signal) => {
      if (!sourceRef || view === "original") return null;
      const position = readerPages.parsed;
      return readSourceDocument(
        id,
        {
          kind: "content",
          sourceVersionRef: sourceRef,
          ...(selectedParse ? { parseResultRef: selectedParse } : {}),
          ...(position.cursor ? { cursor: position.cursor } : {}),
          ...(segment && !position.cursor ? { sourceSegmentId: segment } : {}),
          ...(position.table ?? {}),
        },
        signal,
      );
    },
    [
      sourceKey,
      parsedId,
      parsedVersion,
      view,
      readerPages.parsed.cursor,
      readerPages.parsed.table?.tableId,
      readerPages.parsed.table?.rowOffset,
      segment,
      revision,
    ],
  );
  const structural = Boolean(item && /\.(docx|xlsx)$/iu.test(item.fileName ?? ""));
  const originalStructure = usePageQuery(
    async (id, signal) => {
      if (!sourceRef || !structural || view === "parsed") return null;
      const position = readerPages.original;
      return readSourceDocument(
        id,
        {
          kind: "original-structure",
          sourceVersionRef: sourceRef,
          ...(position.cursor ? { cursor: position.cursor } : {}),
          ...(position.table ?? {}),
        },
        signal,
      );
    },
    [
      sourceKey,
      structural,
      view,
      readerPages.original.cursor,
      readerPages.original.table?.tableId,
      readerPages.original.table?.rowOffset,
    ],
  );
  const history = usePageQuery(
    async (id, signal) =>
      showHistory && item
        ? readSourceDocument(
            id,
            {
              kind: "versions",
              sourceItemId: item.sourceItemId,
              ...(historyCursor ? { cursor: historyCursor } : {}),
            },
            signal,
          )
        : null,
    [showHistory, item?.sourceItemId, historyCursor, revision],
  );
  const items =
    library.state.kind === "ready" && library.state.value.kind === "library"
      ? library.state.value.items
      : [];
  const libraryNextCursor =
    library.state.kind === "ready" && library.state.value.kind === "library"
      ? library.state.value.nextCursor
      : undefined;
  const registeredMissingMaterials =
    engineeringState.kind === "ready"
      ? collectMissingMaterialsV1(
          engineeringState.value.spatialScopes,
          engineeringContext.spatialScopeRef,
          engineeringContext.engineeringProcessRef,
        )
      : [];
  const selectedLibraryNames = selectedLibrary.map((key) => {
    const matched = items.find((entry) => refKey(entry.sourceVersionRef) === key);
    return matched?.name ?? key.slice(0, key.lastIndexOf("@"));
  });
  const libraryItems = items.map((entry) => ({
    key: refKey(entry.sourceVersionRef),
    name: entry.name,
    ...(entry.fileName === undefined ? {} : { fileName: entry.fileName }),
    detail: `版本 ${entry.versionSequence}`,
    status: (
      <StatusTag
        tone={
          entry.parseStatus === "parsed"
            ? "success"
            : entry.parseStatus === "failed"
              ? "failed"
              : "neutral"
        }
      >
        {entry.parseStatus === "parsed"
          ? "已解析"
          : entry.parseStatus === "failed"
            ? "解析失败"
            : "未解析"}
      </StatusTag>
    ),
  }));
  const selectionDetails = usePageQuery(
    async (id, signal) => {
      if (!showLibrarySelection) return [];
      return Promise.all(
        [...selectedLibrary].sort().map(async (key) => {
          const split = key.lastIndexOf("@");
          const target = SourceVersionRefV1Schema.parse({
            kind: "source-version",
            reference: { entityId: key.slice(0, split), versionId: key.slice(split + 1) },
          });
          const result = await readSourceDocument(
            id,
            { kind: "metadata", sourceVersionRef: target },
            signal,
          );
          if (result.kind !== "metadata") throw new Error("CONTRACT_INVALID");
          return result.item;
        }),
      );
    },
    [showLibrarySelection, selectedLibrary.join("|"), revision],
  );
  const importsNextCursor =
    imports.state.kind === "ready" && imports.state.value.kind === "batches"
      ? imports.state.value.nextCursor
      : undefined;
  const historyNextCursor =
    history.state.kind === "ready" && history.state.value?.kind === "versions"
      ? history.state.value.nextCursor
      : undefined;
  const draftItems = batch?.items.filter((entry) => entry.status === "draft") ?? [];
  const selectedDrafts = draftItems.filter((entry) => selected.includes(entry.itemId));
  const selectedMetadata = selectedDrafts.map((entry) =>
    withDocumentFileName(mergeMetadata(entry.metadata, metadata), entry.fileName),
  );
  const scopeIds = [
    ...new Set(
      [
        ...selectedMetadata,
        ...(item ? [mergeMetadata(item.metadata, metadata)] : []),
        ...(batch?.items
          .filter((entry) => entry.status === "failed")
          .map((entry) => entry.metadata) ?? []),
      ].flatMap((entry) =>
        entry.spatialScopeRef ? [entry.spatialScopeRef.reference.entityId] : [],
      ),
    ),
  ];
  const confirmationScopes = usePageQuery(
    async (id, signal) =>
      Promise.all(
        scopeIds.map(async (scopeId) => {
          const context = await readEngineeringWorkspaceContext(id, { scopeId }, signal);
          if (!context.spatial) throw new Error("SOURCE_SCOPE_UNAVAILABLE");
          return { scopeId, name: context.spatial.name };
        }),
      ),
    [scopeIds.join("|")],
  );
  const scopeNames = new Map(
    confirmationScopes.state.kind === "ready"
      ? confirmationScopes.state.value.map((entry) => [entry.scopeId, entry.name])
      : [],
  );
  const canCommitSelected =
    selectedDrafts.length > 0 &&
    selectedDrafts.every((entry) => entry.uploaded) &&
    selectedMetadata.every(metadataComplete) &&
    confirmationScopes.state.kind === "ready";
  useAssistantSelection(
    projectId,
    writable &&
      canCommitSelected &&
      batch &&
      selectedDrafts.length === 1 &&
      !Object.keys(metadata).length
      ? {
          kind: "registerSource",
          batchId: batch.batchId,
          expectedRevision: batch.revision,
          itemId: selectedDrafts[0]!.itemId,
        }
      : undefined,
    refresh,
  );
  const registrationLabel = selectedDrafts.every((item) => item.parseStatus === "succeeded")
    ? "登记为工程资料"
    : "登记并解析";

  useEffect(() => {
    if (imports.state.kind !== "ready") return;
    const editable = new Set(draftItems.map((entry) => entry.itemId));
    setSelected((current) => {
      const next = current.filter((itemId) => editable.has(itemId));
      return next.length === current.length ? current : next;
    });
  }, [batch?.batchId, batch?.revision, imports.state.kind]);

  const closeDiscardPrompt = (): void => setPendingDiscard(undefined);
  const discardChanges = (): void => {
    const pending = pendingDiscard;
    setPendingDiscard(undefined);
    setDirty(false);
    setShowEditor(false);
    setMetadata({});
    pending?.run();
  };
  const closeEditor = (): void => {
    protectDirty(() => {
      setShowEditor(false);
      setDirty(false);
      setMetadata({});
    });
  };
  const setSection = (next: WorkspaceSection): void => setParam("section", next);
  const changeSection = (next: WorkspaceSection): void => {
    protectDirty(() => {
      setSection(next);
      setSelected([]);
    });
  };
  const changeView = (next: WorkspaceView): void => {
    protectDirty(() => setParam("view", next));
  };
  const toggleLibrary = (key: string): void => {
    setSelectionParam(
      selectedLibrary.includes(key)
        ? selectedLibrary.filter((value) => value !== key)
        : [...selectedLibrary, key],
    );
  };
  const documentQuery = (
    target: SourceVersionRefV1,
    selections: readonly string[],
  ): URLSearchParams => {
    const query = documentWorkspaceParams({
      search,
      filter,
      section,
      libraryCursor,
      importCursor,
      returnTarget: returnToMonitoring ? "monitoring-import" : undefined,
    });
    query.set("version", target.reference.versionId);
    query.set("view", view);
    for (const value of selections) query.append("selection", value);
    if (sourceRef && isSameSource(sourceRef, target)) {
      if (parsedId && parsedVersion) {
        query.set("parseId", parsedId);
        query.set("parseVersion", parsedVersion);
      }
      if (segment) query.set("segment", segment);
      if (page !== undefined) query.set("page", String(page));
      if (originalCursor) query.set("originalCursor", originalCursor);
      if (parsedCursor) query.set("parsedCursor", parsedCursor);
    }
    return query;
  };
  const go = (target: SourceVersionRefV1): void => {
    protectDirty(() => {
      setDirty(false);
      setShowEditor(false);
      setMaintenance(undefined);
      const query = documentQuery(target, selectedLibrary);
      navigate(path(`${pages.S2.path}/${encodeURIComponent(target.reference.entityId)}?${query}`));
    });
  };
  const returnToLibrary = (): void => {
    protectDirty(() => {
      setDirty(false);
      setShowEditor(false);
      const query = documentWorkspaceParams({
        search,
        filter,
        section,
        libraryCursor,
        importCursor,
        returnTarget: returnToMonitoring ? "monitoring-import" : undefined,
      });
      for (const value of selectedLibrary) query.append("selection", value);
      const queryText = query.toString();
      navigate(path(`${pages.S2.path}${queryText ? `?${queryText}` : ""}`));
    });
  };
  const chooseFiles = (incoming: File[]): void => {
    const issue = incoming.map(sourceFileIssueV1).find(Boolean);
    if (
      issue ||
      incoming.length > SOURCE_IMPORT_LIMITS_V1.maxFiles ||
      incoming.reduce((total, file) => total + file.size, 0) > SOURCE_IMPORT_LIMITS_V1.maxBatchBytes
    ) {
      setFileError(issue ?? "每批最多 50 个文件，合计不超过 100 MiB。");
      setShowImport(true);
      return;
    }
    setFileError(undefined);
    setFiles(incoming);
    setShowImport(true);
  };
  const chooseRecoveryFiles = (incoming: File[]): void => {
    if (!batch) return;
    const issue = incoming.map(sourceFileIssueV1).find(Boolean);
    if (issue) {
      setFileError(issue);
      return;
    }
    const match = matchRecoveryFiles(batch.items, incoming);
    if (match.pairs.length === 0) {
      setFileError("无法唯一匹配待上传文件，请核对文件名和大小。");
      return;
    }
    setRecovery({ batchId: batch.batchId, pairs: match.pairs });
    setFileError(
      match.unmatchedFiles.length > 0
        ? `${match.unmatchedFiles.length} 个文件无法唯一匹配，未加入恢复。`
        : undefined,
    );
    setShowRecovery(true);
  };
  const plan = (
    prepared: PreparedImportV1,
    action: string,
    target: string,
  ): CommandConfirmationPlanV1<PreparedImportV1> => {
    if (!confirmationScope) throw new Error("CONTEXT_REQUIRED");
    const first = prepared.commands[0];
    if (!first) throw new Error("COMMAND_REQUIRED");
    const targetRef =
      first.payload.kind === "revise-source" ? first.payload.sourceVersionRef : undefined;
    const affectedFiles = new Map<
      string,
      { fileName: string; byteLength?: number; metadata: SourceWorkspaceMetadataV1 }
    >();
    for (const command of prepared.commands) {
      const payload = command.payload;
      if (payload.kind === "update-items")
        for (const update of payload.items) {
          const entry = batch?.items.find((entry) => entry.itemId === update.itemId);
          if (entry) affectedFiles.set(entry.itemId, { ...entry, metadata: update.metadata });
        }
      if ("itemIds" in payload)
        for (const id of payload.itemIds) {
          const entry = batch?.items.find((entry) => entry.itemId === id);
          if (entry && !affectedFiles.has(id)) affectedFiles.set(id, entry);
        }
      if (payload.kind === "revise-source" && item)
        affectedFiles.set(item.sourceItemId, {
          fileName: item.fileName ?? item.name,
          ...(item.byteLength === undefined ? {} : { byteLength: item.byteLength }),
          metadata: mergeMetadata(item.metadata, payload.metadata),
        });
    }
    const fileSummary = [...affectedFiles.values()]
      .map(
        (entry) =>
          `${entry.fileName}${entry.byteLength === undefined ? "" : ` · ${entry.byteLength} 字节`} · 覆盖区段：${entry.metadata.spatialScopeRef ? (scopeNames.get(entry.metadata.spatialScopeRef.reference.entityId) ?? "待核对") : "尚未填写"}`,
      )
      .join("；");
    const registrationFacts = registrationConfirmationFactsV1(
      [...affectedFiles.values()].map((entry) => ({
        fileName: entry.fileName,
        documentTypeLabel: documentTypeLabel(entry.metadata.documentType),
        deliveredAtLabel: localTime(entry.metadata.occurredAt) || "未填写",
        scopeLabel: entry.metadata.spatialScopeRef
          ? (scopeNames.get(entry.metadata.spatialScopeRef.reference.entityId) ?? "区段名称未登记")
          : "尚未填写",
      })),
    );
    return {
      confirmationId: `confirm-${first.commandId}`,
      operationId: "engineering-data.source-import",
      scope: confirmationScope,
      targets: targetRef ? [targetRef] : [],
      inputVersions: targetRef ? [targetRef.reference] : [],
      expectedFacts: [action, ...registrationFacts],
      summary: {
        action,
        target,
        ...(base.state.kind === "ready" && base.state.value.context.project
          ? { project: base.state.value.context.project.name }
          : {}),
        impact:
          prepared.files && prepared.files.length > 0
            ? prepared.files.map((file) => `${file.name} · ${file.size} 字节`).join("；")
            : fileSummary || target,
      },
      externalEffects: [prepared.files && prepared.files.length > 0 ? "保存到待整理列表" : action],
      impact: "standard",
      commandId: first.commandId,
      idempotencyKey: first.idempotencyKey,
      request: {
        ...prepared,
        ...(prepared.commands.some((command) => command.payload.kind === "update-items")
          ? {
              metadataBaseline: selectedDrafts.map(({ itemId, metadata }) => ({
                itemId,
                metadata,
              })),
            }
          : {}),
      },
    };
  };
  const submit = async (confirmed: CommandConfirmationPlanV1<PreparedImportV1>) => {
    if (!projectId) throw new Error("CONTEXT_REQUIRED");
    const { commands, files: uploadFiles = [] } = confirmed.request;
    const stageCommands = commands.filter((command) => command.payload.kind === "stage-file");
    let revisionRef: SourceVersionRefV1 | undefined;
    let failedUploads: readonly string[] = [];
    let updatedBatch: { batchId: string; revision: number } | undefined;
    for (let command of commands) {
      if (command.payload.kind === "stage-file") continue;
      if (command.payload.kind === "update-items" && confirmed.request.metadataBaseline) {
        const current = await readSourceImports(projectId, {
          kind: "batch",
          batchId: command.payload.batchId,
        });
        if (current.kind !== "batch") throw new Error("BATCH_REQUIRED");
        for (const original of confirmed.request.metadataBaseline) {
          const latest = current.batch.items.find((entry) => entry.itemId === original.itemId);
          if (
            latest?.status !== "draft" ||
            JSON.stringify(latest.metadata) !== JSON.stringify(original.metadata)
          )
            throw new Error("SOURCE_METADATA_CHANGED");
        }
        // 技术解析更新批次修订；只有业务信息未变时才沿用用户已确认的编辑。
        command = {
          ...command,
          payload: { ...command.payload, expectedRevision: current.batch.revision },
        };
      }
      if (
        command.payload.kind === "commit-batch" &&
        command.payload.batchId === updatedBatch?.batchId
      )
        command = {
          ...command,
          payload: { ...command.payload, expectedRevision: updatedBatch.revision },
        };
      const response = await sendSourceImport(projectId, command);
      if (command.payload.kind === "update-items" && response.result.kind === "batch")
        updatedBatch = response.result.batch;
      if (response.result.kind === "revision") revisionRef = response.result.sourceVersionRef;
    }
    if (stageCommands.length > 0) {
      failedUploads = await uploadStagedFiles(
        stageCommands,
        uploadFiles,
        (command) => sendSourceImport(projectId, command),
        readUploadBase64,
      );
    }
    afterConfirmation.current = () => {
      const batchCommand = stageCommands[0];
      if (batchCommand?.payload.kind === "stage-file") {
        setBatchId(batchCommand.payload.batchId);
        setSection("drafts");
        const pairs = stageCommands.flatMap(({ payload }, index) => {
          const file = uploadFiles[index];
          return payload.kind === "stage-file" && file && failedUploads.includes(payload.itemId)
            ? [{ itemId: payload.itemId, fileName: file.name, byteLength: file.size, file }]
            : [];
        });
        setRetryFiles(pairs.length ? { batchId: batchCommand.payload.batchId, pairs } : undefined);
      }
      setFileError(
        failedUploads.length > 0
          ? `${failedUploads.length} 个文件未上传。可单独重试，已上传的文件会保留。`
          : undefined,
      );
      setSelected([]);
      setDirty(false);
      setShowImport(false);
      setShowRecovery(false);
      setShowEditor(false);
      setMaintenance(undefined);
      setRecovery(undefined);
      setFiles([]);
      setMetadata({});
      if (revisionRef) {
        const targetKey = refKey(revisionRef);
        setSelectionParam([targetKey]);
        const query = documentQuery(revisionRef, [targetKey]);
        navigate(
          path(`${pages.S2.path}/${encodeURIComponent(revisionRef.reference.entityId)}?${query}`),
        );
      }
      refresh();
    };
    return { kind: "command-result", result: { kind: "source-import-accepted" } } as const;
  };
  const batchCommands = (register: boolean): SourceImportCommandV1[] => {
    if (!projectId || !batch) throw new Error("BATCH_REQUIRED");
    const updates = selectedDrafts.map((entry) => ({
      itemId: entry.itemId,
      metadata: withDocumentFileName(mergeMetadata(entry.metadata, metadata), entry.fileName),
    }));
    const command = prepareSourceImport(projectId, {
      kind: "update-items",
      batchId: batch.batchId,
      expectedRevision: batch.revision,
      items: updates,
    });
    return register
      ? [
          command,
          prepareSourceImport(projectId, {
            kind: "commit-batch",
            batchId: batch.batchId,
            expectedRevision: batch.revision + 1,
            itemIds: selectedDrafts.map((entry) => entry.itemId),
            parse: true,
          }),
        ]
      : [command];
  };
  const action = (
    label: string,
    create: () => CommandConfirmationPlanV1<PreparedImportV1>,
    enabled = true,
    permission:
      "register-source-and-monitoring" | "manage-project" = "register-source-and-monitoring",
  ): ReactNode => (
    <ConfirmButton
      label={label}
      availability={
        enabled && (permission === "manage-project" ? canMaintain : writable)
          ? { kind: "allowed" }
          : { kind: "unavailable", reason: "context-incomplete" }
      }
      requiredPermission={{ kind: "business", actions: [permission] }}
      scope={confirmationScope}
      intentRevision={JSON.stringify([
        metadata,
        selected,
        files.map((file) => [file.name, file.size]),
        recovery?.pairs.map((pair) => [pair.itemId, pair.fileName, pair.byteLength]),
        batch?.revision,
        sourceKey,
        material?.item.revision,
        placementScopes,
        placementStatus,
        maintenanceReason,
        correctionFrom,
        correctionTo,
      ])}
      createPlan={create}
      submit={submit}
      onClosed={() => {
        const complete = afterConfirmation.current;
        afterConfirmation.current = undefined;
        complete?.();
        refresh();
      }}
    />
  );
  /** 选定区段后按当前工程上下文补齐修订引用；资料自身的业务事实仍由用户填写。 */
  const applyScope = async (scopeId: string): Promise<void> => {
    if (!projectId) return;
    const context = await readEngineeringWorkspaceContext(projectId, { scopeId });
    if (!context.project || !context.spatial) return;
    setMetadata((current) => ({
      ...current,
      projectRevisionRef: context.project!.projectRevisionRef,
      spatialScopeRef: context.spatial!.spatialScopeRef,
    }));
    setDirty(true);
  };
  const openEditor = (formal: boolean): void => {
    setEditingFormal(formal);
    const initial = formal
      ? mergeMetadata(item?.metadata ?? {}, {})
      : selectedDrafts.length === 1
        ? selectedDrafts[0]!.metadata
        : {};
    setMetadata(initial);
    setDirty(false);
    setShowEditor(true);
    const scopeId = initial.spatialScopeRef?.reference.entityId;
    if (!formal && scopeId !== undefined && initial.projectRevisionRef === undefined)
      void applyScope(scopeId);
  };
  const setField = (key: keyof SourceWorkspaceMetadataV1, value: string): void => {
    setMetadata((current) => ({ ...current, [key]: value || undefined }));
    setDirty(true);
  };
  const setReaderCursor = (reader: Reader, cursor: string | undefined): void => {
    if (cursor) dispatchReader({ type: "next", reader, cursor });
    else dispatchReader({ type: "start", reader });
    setParam(reader === "original" ? "originalCursor" : "parsedCursor", cursor);
  };
  const setReaderTable = (reader: Reader, tableId: string, rowOffset: number): void => {
    dispatchReader({ type: "table", reader, tableId, rowOffset });
  };
  const locate = (block: SourceDocumentBlockV1): void => {
    const nextSegment = block.sourceSegmentId;
    const nextPage = block.pageNumber;
    const key = `${sourceKey}|${nextSegment ?? ""}|${nextPage ?? ""}`;
    setLocated({
      key,
      highlight: {
        ...(nextPage === undefined ? {} : { pageNumber: nextPage }),
        ...(block.coordinate === undefined ? {} : { coordinate: block.coordinate }),
      },
    });
    updateParams((next) => {
      next.set("view", "compare");
      if (nextSegment) next.set("focusSegment", nextSegment);
      else next.delete("focusSegment");
      if (nextPage === undefined) next.delete("page");
      else next.set("page", String(nextPage));
    }, false);
  };
  const openProcessing = (target = sourceRef): void => {
    if (!target) return;
    setProcessingRef(target);
    setShowProcessing(true);
    setShowLibrarySelection(false);
  };

  const blocks =
    content.state.kind === "ready" && content.state.value?.kind === "content"
      ? content.state.value
      : undefined;
  const original =
    originalStructure.state.kind === "ready" && originalStructure.state.value?.kind === "content"
      ? originalStructure.state.value
      : undefined;
  const activeSegment = focusedSegment ?? segment;
  const locationKey = `${sourceKey}|${activeSegment ?? ""}|${page ?? ""}`;
  const activeBlock =
    activeSegment === undefined
      ? undefined
      : blocks?.blocks.find(
          (block) => block.sourceSegmentId === activeSegment && block.pageNumber === page,
        );
  const highlight =
    located?.key === locationKey
      ? located.highlight
      : page === undefined
        ? undefined
        : { pageNumber: page, coordinate: activeBlock?.coordinate };
  const pager = (reader: Reader, nextCursor: string | undefined, label: string): ReactNode => {
    const position = readerPages[reader];
    return (
      <div className="dw-pager" role="group" aria-label={label}>
        <Button
          onClick={() => setReaderCursor(reader, undefined)}
          disabled={!position.cursor && !position.table}
        >
          回到开头
        </Button>
        <Button onClick={() => setReaderCursor(reader, nextCursor)} disabled={!nextCursor}>
          下一部分
        </Button>
      </div>
    );
  };
  const showOriginal = (): ReactNode => {
    if (structural) {
      const downloadHref =
        projectId && sourceRef
          ? `${sourceOriginalPath(
              projectId,
              sourceRef.reference.entityId,
              sourceRef.reference.versionId,
            )}?disposition=attachment`
          : undefined;
      return (
        <>
          {downloadHref && (
            <div className="dw-original-file-bar">
              <span>{item?.fileName ?? item?.name}</span>
              <a href={downloadHref} download={item?.fileName}>
                下载原件
              </a>
            </div>
          )}
          <PageStateView state={originalStructure.state} title="原件结构">
            {() => (
              <>
                <SourceDocumentContent
                  blocks={original?.blocks ?? []}
                  onMoreTable={(tableId, rowOffset) =>
                    setReaderTable("original", tableId, rowOffset)
                  }
                />
                {pager("original", original?.nextCursor, "原件结构翻页")}
              </>
            )}
          </PageStateView>
        </>
      );
    }
    return sourceRef ? (
      <Suspense fallback={<p role="status">正在打开原件…</p>}>
        <DocumentOriginalView
          key={`${sourceKey}-${originalRevision}`}
          sourceVersionRef={sourceRef}
          initialPage={page}
          highlight={highlight}
        />
      </Suspense>
    ) : null;
  };
  const showContent = (): ReactNode => (
    <PageStateView state={content.state} title="解析结果">
      {() =>
        blocks?.state === "ready" ? (
          <>
            {blocks.parseResultRef && (
              <TechnicalDetails
                items={[
                  {
                    label: "解析版本",
                    value:
                      blocks.parseResultRef.reference.entityId +
                      "@" +
                      blocks.parseResultRef.reference.versionId,
                  },
                ]}
              />
            )}
            <SourceDocumentContent
              blocks={blocks.blocks}
              {...(activeSegment ? { highlightSegmentId: activeSegment } : {})}
              onLocate={locate}
              onMoreTable={(tableId, rowOffset) => setReaderTable("parsed", tableId, rowOffset)}
            />
            {pager("parsed", blocks.nextCursor, "解析结果翻页")}
          </>
        ) : (
          <Empty
            description={
              blocks?.state === "failed"
                ? "解析失败，可在处理记录中查看并重试。"
                : "该版本尚未解析。"
            }
          >
            {sourceRef && <Button onClick={() => openProcessing()}>处理与清洗</Button>}
          </Empty>
        )
      }
    </PageStateView>
  );

  return (
    <div
      className={`dw-workspace${maximized ? " dw-maximized" : ""}`}
      aria-busy={active}
      onDragOver={(event) => {
        if (writable && event.dataTransfer.types.includes("Files")) {
          event.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        if (writable) chooseFiles(Array.from(event.dataTransfer.files));
      }}
    >
      <header className="dw-toolbar">
        <div className="dw-toolbar-title">
          <h1>工程资料</h1>
          {active && <span role="status">后台处理中</span>}
        </div>
        <div className="dw-toolbar-controls">
          {returnToMonitoring && (
            <Button onClick={() => navigate(path(monitoringImportPath))}>返回监测导入</Button>
          )}
          <Input.Search
            aria-label="搜索资料"
            placeholder="搜索资料名称"
            value={search}
            allowClear
            onChange={(event) => {
              updateParams((next) => {
                next.delete("cursor");
                if (event.target.value) next.set("search", event.target.value);
                else next.delete("search");
              });
            }}
          />
          <Select<LibraryFilter>
            aria-label="解析状态筛选"
            value={filter}
            onChange={(value) => {
              updateParams((next) => {
                next.delete("cursor");
                if (value === "all") next.delete("filter");
                else next.set("filter", value);
              });
            }}
            options={[
              { value: "all", label: "全部状态" },
              { value: "registered", label: "待解析" },
              { value: "parsed", label: "已解析" },
            ]}
          />
        </div>
        <div className="dw-toolbar-actions">
          <Button
            onClick={() => {
              refresh();
              setOriginalRevision((value) => value + 1);
            }}
          >
            刷新
          </Button>
          {writable && (
            <Button type="primary" onClick={() => fileInput.current?.click()}>
              导入文件
            </Button>
          )}
          {projectId && shareEligible && (
            <Button onClick={() => setShareOpen(true)}>共享摘要</Button>
          )}
          <Button onClick={() => setMaximized((value) => !value)}>
            {maximized ? "退出最大化" : "最大化阅读"}
          </Button>
        </div>
        <input
          ref={fileInput}
          type="file"
          multiple
          accept={SOURCE_FILE_ACCEPT_V1}
          hidden
          onChange={(event) => {
            chooseFiles(Array.from(event.target.files ?? []));
            event.target.value = "";
          }}
        />
        <input
          ref={recoveryInput}
          type="file"
          multiple
          accept={SOURCE_FILE_ACCEPT_V1}
          hidden
          onChange={(event) => {
            chooseRecoveryFiles(Array.from(event.target.files ?? []));
            event.target.value = "";
          }}
        />
      </header>
      {dragging && <div className="dw-drop-overlay">释放文件以导入</div>}

      {((section === "library" && selectedLibrary.length > 0) ||
        registeredMissingMaterials.length > 0) && (
        <div className="dw-top-bars">
          {section === "library" && selectedLibrary.length > 0 && (
            <div className="rf-batch-bar" role="region" aria-label="共同清洗多选操作条">
              <div className="rf-batch-bar__info">
                <span className="rf-batch-bar__title">
                  工程资料共同清洗准备 · 已勾选 {selectedLibrary.length} 份
                </span>
                <span className="rf-batch-bar__names">已选：{selectedLibraryNames.join("、")}</span>
              </div>
              <div className="rf-batch-bar__actions">
                <Button size="small" type="primary" onClick={() => setShowLibrarySelection(true)}>
                  查看已选并联合清洗（{selectedLibrary.length}）
                </Button>
                <Button size="small" onClick={() => setSelectionParam([])}>
                  清空勾选
                </Button>
              </div>
            </div>
          )}
          {registeredMissingMaterials.length > 0 && (
            <div className="dw-missing-bar" role="status" data-missing-materials="readonly">
              <span className="dw-missing-bar__head">
                工程上下文登记缺项（只读，{registeredMissingMaterials.length} 项）：
              </span>
              <ul className="dw-missing-bar__list">
                {registeredMissingMaterials.map((entry) => (
                  <li
                    key={`${entry.scopeName}|${entry.processName}|${entry.material}`}
                    className="dw-missing-bar__item"
                  >
                    {entry.material}（{entry.scopeName} · {entry.processName}）
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <div className="dw-body" data-reading={!!sourceRef && section === "library"}>
        <aside className="dw-library" aria-label="资料导航">
          <Tabs
            activeKey={section}
            onChange={(value) => changeSection(parseSection(value))}
            items={[
              { key: "library", label: "资料" },
              { key: "drafts", label: "待整理" },
              { key: "tasks", label: "处理任务" },
            ]}
          />
          {section === "library" ? (
            <PageStateView state={library.state} title="资料列表">
              {() => (
                <DocumentLibraryPane
                  items={libraryItems}
                  {...(sourceKey ? { currentKey: sourceKey } : {})}
                  selectedKeys={selectedLibrary}
                  selectedCount={selectedLibrary.length}
                  onOpen={(key) => {
                    const target = items.find((entry) => refKey(entry.sourceVersionRef) === key);
                    if (target) go(target.sourceVersionRef);
                  }}
                  onToggle={toggleLibrary}
                  onTogglePage={(checked) =>
                    setSelectionParam(checked ? libraryItems.map((entry) => entry.key) : [])
                  }
                  onShowSelection={() => setShowLibrarySelection(true)}
                  emptyDescription={search ? "没有匹配的资料" : "暂无资料"}
                  canFirst={Boolean(libraryCursor)}
                  canNext={Boolean(libraryNextCursor)}
                  onFirst={() => setParam("cursor", undefined)}
                  onNext={() => setParam("cursor", libraryNextCursor)}
                />
              )}
            </PageStateView>
          ) : (
            <PageStateView state={imports.state} title="导入记录">
              {() =>
                batches.length === 0 ? (
                  <Empty description="暂无导入记录" />
                ) : (
                  <>
                    <Select
                      aria-label="导入批次"
                      value={batch?.batchId}
                      onChange={(value) => {
                        setBatchId(value);
                        setSelected([]);
                      }}
                      options={batches.map((entry) => ({
                        value: entry.batchId,
                        label: `批次创建 ${localTime(entry.createdAt)} · ${entry.items.length} 个文件`,
                      }))}
                    />
                    {fileError && (
                      <p className="dw-alert" role="alert">
                        {fileError}
                      </p>
                    )}
                    {batch && missingFiles.length > 0 && (
                      <div className="dw-recovery">
                        <span>
                          尚未上传：{missingFiles.map((entry) => entry.fileName).join("、")}
                        </span>
                        {retryPairs.length > 0 &&
                          action("重试未上传文件", () =>
                            plan(
                              prepareRecoveryImport(projectId!, batch.batchId, retryPairs),
                              "重试未上传文件",
                              `${retryPairs.length} 个文件`,
                            ),
                          )}
                        <Button onClick={() => recoveryInput.current?.click()} disabled={!writable}>
                          重新选择未上传文件
                        </Button>
                      </div>
                    )}
                    <div className="dw-list-tools">
                      <Checkbox
                        checked={
                          draftItems.length > 0 &&
                          draftItems.every((entry) => selected.includes(entry.itemId))
                        }
                        indeterminate={
                          selectedDrafts.length > 0 && selectedDrafts.length < draftItems.length
                        }
                        disabled={draftItems.length === 0}
                        onChange={(event) =>
                          setSelected(
                            event.target.checked ? draftItems.map((entry) => entry.itemId) : [],
                          )
                        }
                      >
                        本批待整理
                      </Checkbox>
                      <Button
                        disabled={selectedDrafts.length === 0 || !writable}
                        onClick={() => openEditor(false)}
                      >
                        编辑信息
                      </Button>
                      {action(
                        registrationLabel,
                        () => {
                          if (!projectId || !batch) throw new Error("BATCH_REQUIRED");
                          return plan(
                            {
                              commands: [
                                prepareSourceImport(projectId, {
                                  kind: "commit-batch",
                                  batchId: batch.batchId,
                                  expectedRevision: batch.revision,
                                  itemIds: selectedDrafts.map((entry) => entry.itemId),
                                  parse: true,
                                }),
                              ],
                            },
                            registrationLabel,
                            `${selectedDrafts.length} 个文件`,
                          );
                        },
                        canCommitSelected,
                      )}
                    </div>
                    <ul className="dw-drafts" aria-label="待整理文件">
                      {batch?.items
                        .filter((entry) => entry.status !== "discarded")
                        .map((entry) => {
                          const editable = entry.status === "draft";
                          const processing = ACTIVE_STATUSES.has(entry.status);
                          const understanding = understandingFor(entry);
                          const reviewable = Boolean(entry.sourceVersionRef ?? entry.ingestionRef);
                          const current =
                            entry.sourceVersionRef !== undefined &&
                            sourceRef !== undefined &&
                            isSameSource(sourceRef, entry.sourceVersionRef);
                          return (
                            <li key={entry.itemId} className={current ? "dw-current" : undefined}>
                              <Checkbox
                                aria-label={
                                  editable
                                    ? `选择 ${entry.fileName}`
                                    : `${entry.fileName} 当前不可选择`
                                }
                                checked={selected.includes(entry.itemId)}
                                disabled={!editable || processing}
                                onChange={(event) =>
                                  setSelected((current) =>
                                    event.target.checked
                                      ? [...current, entry.itemId]
                                      : current.filter((id) => id !== entry.itemId),
                                  )
                                }
                              />
                              <div className="dw-draft-body">
                                <button
                                  type="button"
                                  className="dw-draft-read"
                                  aria-current={current ? "page" : undefined}
                                  aria-label={`${entry.sourceVersionRef ? "阅读" : "查看解析与整理"} ${entry.metadata.name ?? entry.fileName}`}
                                  disabled={!reviewable}
                                  onClick={() => {
                                    if (entry.sourceVersionRef) go(entry.sourceVersionRef);
                                    else if (entry.ingestionRef)
                                      navigate(
                                        path(
                                          `${monitoringImportPath}&ingestion=${encodeURIComponent(entry.ingestionRef.reference.entityId)}&ingestionRevision=${encodeURIComponent(entry.ingestionRef.reference.versionId)}&return=${returnToMonitoring ? "monitoring-import" : "documents"}`,
                                        ),
                                      );
                                  }}
                                >
                                  <strong>{entry.metadata.name ?? entry.fileName}</strong>
                                  <small>
                                    {entry.fileName} · {entry.byteLength} 字节
                                  </small>
                                </button>
                                <div className="dw-draft-actions">
                                  <Tag>
                                    {entry.uploaded ? STATUS_LABELS[entry.status] : "待上传"}
                                  </Tag>
                                  {entry.parseStatus && (
                                    <Tag
                                      color={entry.parseStatus === "failed" ? "error" : "default"}
                                    >
                                      {PARSE_STATUS_LABEL[entry.parseStatus]}
                                    </Tag>
                                  )}
                                  <Tag
                                    color={
                                      understanding?.status === "failed"
                                        ? "error"
                                        : understanding?.status === "confirmed"
                                          ? "success"
                                          : understanding?.status === "review"
                                            ? "warning"
                                            : "default"
                                    }
                                  >
                                    {understanding === undefined
                                      ? entry.ingestionRef === undefined
                                        ? "理解未启动"
                                        : ingestionWorkspaces.state.kind === "loading"
                                          ? "理解状态读取中"
                                          : "理解状态未载入"
                                      : UNDERSTANDING_STATUS_LABEL[understanding.status]}
                                  </Tag>
                                  {entry.error && (
                                    <span className="dw-alert" role="alert">
                                      {importFailureMessage(
                                        entry.error.code,
                                        entry.sourceVersionRef || entry.parseStatus === "failed"
                                          ? "解析"
                                          : "登记",
                                      )}
                                    </span>
                                  )}
                                  {(entry.status === "failed" ||
                                    (editable && entry.parseStatus === "failed")) &&
                                    action(
                                      "重试",
                                      () =>
                                        plan(
                                          {
                                            commands: [
                                              prepareSourceImport(projectId!, {
                                                kind: "retry-items",
                                                batchId: batch.batchId,
                                                expectedRevision: batch.revision,
                                                itemIds: [entry.itemId],
                                              }),
                                            ],
                                          },
                                          "重试失败项",
                                          entry.fileName,
                                        ),
                                      writable,
                                    )}
                                  {entry.sourceVersionRef && (
                                    <Button type="link" onClick={() => go(entry.sourceVersionRef!)}>
                                      查看资料
                                    </Button>
                                  )}
                                  {entry.ingestionRef && (
                                    <Button
                                      type="link"
                                      onClick={() =>
                                        navigate(
                                          path(
                                            `${monitoringImportPath}&ingestion=${encodeURIComponent(entry.ingestionRef!.reference.entityId)}&ingestionRevision=${encodeURIComponent(entry.ingestionRef!.reference.versionId)}&return=${returnToMonitoring ? "monitoring-import" : "documents"}`,
                                          ),
                                        )
                                      }
                                    >
                                      核对整理结果
                                    </Button>
                                  )}
                                </div>
                              </div>
                            </li>
                          );
                        })}
                    </ul>
                    {selectedDrafts.length > 0 && (
                      <Space wrap>
                        {action(
                          "移除待整理文件",
                          () =>
                            plan(
                              {
                                commands: [
                                  prepareSourceImport(projectId!, {
                                    kind: "discard-items",
                                    batchId: batch!.batchId,
                                    expectedRevision: batch!.revision,
                                    itemIds: selectedDrafts.map((entry) => entry.itemId),
                                  }),
                                ],
                              },
                              "移除待整理文件",
                              `${selectedDrafts.length} 个文件`,
                            ),
                          writable,
                        )}
                      </Space>
                    )}
                    <div className="dw-pager" role="group" aria-label="导入批次翻页">
                      <Button
                        size="small"
                        disabled={!importCursor}
                        onClick={() => setParam("importCursor", undefined)}
                      >
                        回到开头
                      </Button>
                      <Button
                        size="small"
                        disabled={!importsNextCursor}
                        onClick={() => setParam("importCursor", importsNextCursor)}
                      >
                        下一批
                      </Button>
                    </div>
                  </>
                )
              }
            </PageStateView>
          )}
        </aside>

        <DocumentReaderPane
          selected={Boolean(sourceRef)}
          title={item?.name ?? "正在读取资料…"}
          metadata={
            item && (
              <>
                <span>版本 {item.versionSequence}</span>
                {material && (
                  <span>登记于 {formatLocalDateTimeV1(material.original.recordedAt)}</span>
                )}
                <StatusTag
                  tone={
                    item.parseStatus === "parsed"
                      ? "success"
                      : item.parseStatus === "failed"
                        ? "failed"
                        : "neutral"
                  }
                >
                  {item.parseStatus === "parsed"
                    ? "已解析"
                    : item.parseStatus === "failed"
                      ? "解析失败"
                      : "未解析"}
                </StatusTag>
              </>
            )
          }
          actions={
            <>
              {item && !material && <Tag>资料归属待核对</Tag>}
              <Button onClick={returnToLibrary}>返回目录</Button>
              <Button disabled={!item} onClick={() => openEditor(true)}>
                资料信息
              </Button>
              <Button disabled={!item} onClick={() => setShowHistory(true)}>
                历史版本
              </Button>
              <Button
                disabled={!material}
                onClick={() => {
                  setParseCursor(undefined);
                  setMaintenance("parses");
                }}
              >
                解析历史
              </Button>
              {canMaintain && (
                <>
                  <Button
                    disabled={!material}
                    onClick={() => {
                      setPlacementScopes(material?.placement?.spatialScopeRefs ?? []);
                      setPlacementStatus(
                        material?.placement?.status === "removed" ? "removed" : "active",
                      );
                      setMaintenanceReason("");
                      setMaintenance("placement");
                    }}
                  >
                    适用范围
                  </Button>
                  <Button
                    disabled={!material}
                    onClick={() => {
                      setParseCursor(undefined);
                      setCorrectionFrom(undefined);
                      setCorrectionTo(undefined);
                      setUsageCursor(undefined);
                      setMaintenanceReason("");
                      setMaintenance("correction");
                    }}
                  >
                    登记解析纠错
                  </Button>
                </>
              )}
              <Button onClick={() => openProcessing()}>处理与清洗</Button>
            </>
          }
          view={view}
          onViewChange={changeView}
          original={showOriginal()}
          parsed={showContent()}
        />
      </div>

      <Drawer
        title={
          maintenance === "placement"
            ? "资料适用范围"
            : maintenance === "correction"
              ? "登记解析纠错"
              : "解析历史"
        }
        open={maintenance !== undefined}
        onClose={() => setMaintenance(undefined)}
        width={640}
      >
        {material && (
          <p>
            资料修订 {material.item.revision} ·{" "}
            {material.placement?.status === "active"
              ? "适用"
              : material.placement?.status === "removed"
                ? "已移除"
                : "待核对"}
          </p>
        )}
        {maintenance === "placement" ? (
          <Space direction="vertical" style={{ width: "100%" }}>
            <Select
              mode="multiple"
              aria-label="资料适用空间"
              style={{ width: "100%" }}
              value={placementScopes.map((scope) => scope.reference.entityId)}
              options={[
                ...scopeOptions,
                ...placementScopes
                  .filter(
                    (scope) =>
                      !scopeOptions.some((entry) => entry.value === scope.reference.entityId),
                  )
                  .map((scope) => ({
                    value: scope.reference.entityId,
                    label: scope.reference.entityId,
                  })),
              ]}
              onChange={(ids: string[]) =>
                setPlacementScopes(
                  ids.map((id) => {
                    const existing = placementScopes.find(
                      (scope) => scope.reference.entityId === id,
                    );
                    if (existing) return existing;
                    const entry = scopes.find(
                      (scope) => scope.spatialScopeRef.reference.entityId === id,
                    );
                    if (!entry) throw new Error("SOURCE_SCOPE_UNAVAILABLE");
                    return entry.spatialScopeRef;
                  }),
                )
              }
            />
            <Select
              aria-label="资料适用状态"
              value={placementStatus}
              onChange={setPlacementStatus}
              options={[
                { value: "active", label: "适用" },
                { value: "removed", label: "已移除" },
              ]}
            />
          </Space>
        ) : (
          <PageStateView state={parseHistory.state} title="解析历史" onRetry={parseHistory.retry}>
            {() => (
              <>
                <ul className="dw-history">
                  {parseHistoryPage?.items.map((parse) => (
                    <li key={JSON.stringify(parse.parseResultRef)}>
                      <span>
                        第 {parse.requestSequence} 次解析 ·{" "}
                        {formatLocalDateTimeV1(parse.requestedAt)} ·{" "}
                        {parse.status === "succeeded"
                          ? "成功"
                          : parse.status === "failed"
                            ? "失败"
                            : parse.status === "running"
                              ? "解析中"
                              : "排队"}
                      </span>
                      {parse.status === "succeeded" && (
                        <Space wrap>
                          <Button
                            onClick={() => {
                              updateParams((next) => {
                                next.set("parseId", parse.parseResultRef.reference.entityId);
                                next.set("parseVersion", parse.parseResultRef.reference.versionId);
                                next.set("view", "parsed");
                                next.delete("parsedCursor");
                                next.delete("segment");
                              });
                              dispatchReader({ type: "start", reader: "parsed" });
                              setMaintenance(undefined);
                            }}
                          >
                            阅读此解析
                          </Button>
                          {maintenance === "correction" && (
                            <>
                              <Button
                                onClick={() => {
                                  setCorrectionFrom(parse.parseResultRef);
                                  setUsageCursor(undefined);
                                }}
                              >
                                原解析
                              </Button>
                              <Button onClick={() => setCorrectionTo(parse.parseResultRef)}>
                                更正解析
                              </Button>
                            </>
                          )}
                        </Space>
                      )}
                    </li>
                  ))}
                </ul>
                <Space>
                  <Button disabled={!parseCursor} onClick={() => setParseCursor(undefined)}>
                    解析开头
                  </Button>
                  <Button
                    disabled={!parseHistoryPage?.nextCursor}
                    onClick={() => setParseCursor(parseHistoryPage?.nextCursor)}
                  >
                    下一批解析
                  </Button>
                </Space>
              </>
            )}
          </PageStateView>
        )}
        {maintenance === "correction" && (
          <>
            <p>
              原解析：
              {correctionFrom
                ? `${correctionFrom.reference.entityId}@${correctionFrom.reference.versionId}`
                : "尚未选择"}
            </p>
            <p>
              更正解析：
              {correctionTo
                ? `${correctionTo.reference.entityId}@${correctionTo.reference.versionId}`
                : "尚未选择"}
            </p>
            {correctionFrom && (
              <PageStateView state={usage.state} title="引用此解析的规则" onRetry={usage.retry}>
                {(value) =>
                  value?.kind === "rule-usage" ? (
                    <>
                      <ul>
                        {value.items.map((entry) => (
                          <li key={JSON.stringify([entry.releaseRef, entry.scopeId])}>
                            {entry.releaseRef.reference.entityId}@
                            {entry.releaseRef.reference.versionId} · 范围 {entry.scopeId} ·{" "}
                            {entry.ruleIds.length ? entry.ruleIds.join("、") : "输入成员"}
                          </li>
                        ))}
                      </ul>
                      {value.items.length === 0 && <p>本页没有可见规则引用。</p>}
                      <Space>
                        <Button disabled={!usageCursor} onClick={() => setUsageCursor(undefined)}>
                          引用开头
                        </Button>
                        <Button
                          disabled={!value.nextCursor}
                          onClick={() => setUsageCursor(value.nextCursor)}
                        >
                          下一批引用
                        </Button>
                      </Space>
                    </>
                  ) : null
                }
              </PageStateView>
            )}
          </>
        )}
        {(maintenance === "placement" || maintenance === "correction") && (
          <>
            <Input.TextArea
              aria-label="资料维护理由"
              placeholder="填写理由"
              value={maintenanceReason}
              maxLength={4000}
              onChange={(event) => setMaintenanceReason(event.target.value)}
            />
            {canMaintain && projectId && material && confirmationScope && (
              <ConfirmButton<ProjectMaterialMaintenanceCommandV1>
                label="确认资料修订"
                scope={confirmationScope}
                requiredPermission={{ kind: "business", actions: ["manage-project"] }}
                availability={
                  maintenanceReason.trim() &&
                  (maintenance === "placement"
                    ? placementScopes.length > 0
                    : correctionFrom &&
                      correctionTo &&
                      JSON.stringify(correctionFrom) !== JSON.stringify(correctionTo) &&
                      usage.state.kind === "ready" &&
                      usage.state.value?.kind === "rule-usage")
                    ? { kind: "allowed" }
                    : { kind: "blocked", reasons: [{ code: "input-required" }] }
                }
                intentRevision={JSON.stringify([
                  sourceKey,
                  material.item.revision,
                  maintenance,
                  maintenanceReason,
                  placementScopes,
                  placementStatus,
                  correctionFrom,
                  correctionTo,
                ])}
                createPlan={() => {
                  const payload: ProjectMaterialMaintenanceCommandV1["action"] =
                    maintenance === "placement"
                      ? {
                          kind: "revise-placement",
                          materialId: material.item.materialId,
                          expectedRevision: material.item.revision,
                          spatialScopeRefs: placementScopes,
                          status: placementStatus,
                          reason: maintenanceReason,
                        }
                      : {
                          kind: "record-parse-correction",
                          materialId: material.item.materialId,
                          expectedRevision: material.item.revision,
                          previousParseResultRef: correctionFrom!,
                          correctedParseResultRef: correctionTo!,
                          reason: maintenanceReason,
                        };
                  const request = prepareMaterialMaintenance(projectId, payload);
                  const action =
                    payload.kind === "revise-placement"
                      ? payload.status === "removed"
                        ? "移除资料"
                        : "调整适用范围"
                      : "登记解析纠错";
                  const impact =
                    payload.kind === "revise-placement"
                      ? payload.spatialScopeRefs
                          .map(
                            (scope) =>
                              scopeNames.get(scope.reference.entityId) ?? scope.reference.entityId,
                          )
                          .join("、")
                      : `${payload.previousParseResultRef.reference.versionId} → ${payload.correctedParseResultRef.reference.versionId}`;
                  return {
                    confirmationId: `confirm-${request.commandId}`,
                    operationId: "material-maintenance.execute",
                    scope: confirmationScope,
                    targets: sourceRef ? [sourceRef] : [],
                    inputVersions: [
                      { entityId: payload.materialId, versionId: String(payload.expectedRevision) },
                    ],
                    expectedFacts: [action, payload.reason],
                    summary: {
                      action,
                      target: item?.name ?? payload.materialId,
                      impact: `${impact} · ${payload.reason}`,
                    },
                    externalEffects: [action],
                    impact: "standard",
                    commandId: request.commandId,
                    idempotencyKey: request.idempotencyKey,
                    request,
                  };
                }}
                submit={async ({ request }) => {
                  const receipt = await sendMaterialMaintenance(projectId, request);
                  setMaintenance(undefined);
                  base.retry();
                  refresh();
                  return { kind: "reference", resultRef: receipt.resultRef };
                }}
                onClosed={() => {}}
              />
            )}
          </>
        )}
      </Drawer>

      <Drawer title="导入文件" open={showImport} onClose={() => setShowImport(false)} width={560}>
        <p className="dw-drawer-copy">确认后保存到待整理列表；取消不会写入。</p>
        {fileError && (
          <p className="dw-alert" role="alert">
            {fileError}
          </p>
        )}
        <ul className="dw-file-queue">
          {files.map((file, index) => (
            <li key={`${index}-${file.name}-${file.size}`}>
              <span>{file.name}</span>
              <small>{file.size} 字节</small>
            </li>
          ))}
        </ul>
        {action(
          "确认导入",
          () =>
            plan(prepareNewImport(projectId!, files), "导入待整理文件", `${files.length} 个文件`),
          files.length > 0 && !fileError,
        )}
      </Drawer>

      <Drawer
        title="恢复未上传文件"
        open={showRecovery}
        onClose={() => {
          setShowRecovery(false);
          setRecovery(undefined);
        }}
        width={520}
      >
        <p className="dw-drawer-copy">请核对以下文件确为原件。仅补传清单中的文件。</p>
        {fileError && (
          <p className="dw-alert" role="alert">
            {fileError}
          </p>
        )}
        <ul className="dw-file-queue">
          {recovery?.pairs.map((pair) => (
            <li key={pair.itemId}>
              <span>{pair.fileName}</span>
              <small>{pair.byteLength} 字节</small>
            </li>
          ))}
        </ul>
        {recovery &&
          action(
            "确认恢复",
            () =>
              plan(
                prepareRecoveryImport(projectId!, recovery.batchId, recovery.pairs),
                "恢复未上传文件",
                `${recovery.pairs.length} 个文件`,
              ),
            recovery.pairs.length > 0,
          )}
      </Drawer>

      <Drawer
        title={editingFormal ? "资料信息" : `整理 ${selectedDrafts.length} 个文件`}
        open={showEditor}
        onClose={closeEditor}
        width={500}
      >
        <form className="dw-metadata" onSubmit={(event) => event.preventDefault()}>
          {!editingFormal && selectedDrafts.length > 1 && (
            <>
              <p>仅将填写的字段应用到这 {selectedDrafts.length} 份资料，其余保留各自原值。</p>
              <dl>
                {(
                  [
                    ["资料类型", (m) => documentTypeLabel(m.documentType)],
                    ["提供单位", (m) => m.sourceOrganization],
                    ["形成时间", (m) => localTime(m.formedAt)],
                    ["交付时间", (m) => localTime(m.occurredAt)],
                    [
                      "覆盖区段",
                      (m) =>
                        scopes.find(
                          (s) =>
                            s.spatialScopeRef.reference.entityId ===
                            m.spatialScopeRef?.reference.entityId,
                        )?.name,
                    ],
                  ] as [string, (m: SourceWorkspaceMetadataV1) => string | undefined][]
                ).map(([label, read]) => {
                  const values = new Set(
                    selectedDrafts.map((entry) => read(entry.metadata) || "未填写"),
                  );
                  return (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{values.size === 1 ? [...values][0] : "各份不同"}</dd>
                    </div>
                  );
                })}
              </dl>
            </>
          )}
          {(editingFormal || selectedDrafts.length === 1) && (
            <label>
              资料名称
              <Input
                aria-label="资料名称"
                value={
                  metadata.name ??
                  (editingFormal
                    ? (item?.name ?? item?.fileName ?? "")
                    : (selectedDrafts[0]?.fileName ?? ""))
                }
                disabled={!canEditMetadata}
                onChange={(event) => setField("name", event.target.value)}
              />
              <small className="dw-field-note">未填写时沿用原文件名。</small>
            </label>
          )}
          <label>
            资料类型（必填）
            <Select<SourceDocumentTypeV1>
              aria-label="资料类型"
              virtual={false}
              value={(metadata.documentType as SourceDocumentTypeV1 | undefined) ?? null}
              disabled={!canEditMetadata}
              options={documentTypeOptions(metadata.documentType)}
              onChange={(value) => setField("documentType", value)}
            />
            <small className="dw-field-note">请选择最贴近资料内容的分类。</small>
          </label>
          <label>
            资料提供单位（可选）
            <Input
              value={metadata.sourceOrganization ?? ""}
              placeholder="填写资料来源或编制单位"
              disabled={!canEditMetadata}
              onChange={(event) => setField("sourceOrganization", event.target.value)}
            />
            <small className="dw-field-note">填写提供或编制这份资料的单位。</small>
          </label>
          <label>
            形成时间（可选）
            <input
              type="datetime-local"
              value={localTime(metadata.formedAt)}
              disabled={!canEditMetadata}
              onChange={(event) =>
                setField(
                  "formedAt",
                  event.target.value ? new Date(event.target.value).toISOString() : "",
                )
              }
            />
          </label>
          <label>
            来源文件版次（可选）
            <Input
              value={metadata.externalVersion ?? ""}
              placeholder="填写原文件自带的版次"
              disabled={!canEditMetadata}
              onChange={(event) => setField("externalVersion", event.target.value)}
            />
            <small className="dw-field-note">
              仅记录来源文件版次，与系统自动生成的资料版本分开。
            </small>
          </label>
          <label>
            交付时间（必填）
            <input
              aria-label="交付时间"
              type="datetime-local"
              value={localTime(metadata.occurredAt)}
              disabled={!writable || editingFormal}
              onChange={(event) =>
                setField(
                  "occurredAt",
                  event.target.value ? new Date(event.target.value).toISOString() : "",
                )
              }
            />
            <small className="dw-field-note">按资料实际交付时间填写；系统不推断交付时间。</small>
          </label>
          <label>
            覆盖业务区段
            <Select
              aria-label="覆盖业务区段"
              value={metadata.spatialScopeRef?.reference.entityId}
              placeholder="选择覆盖区段"
              disabled={!writable || editingFormal}
              options={scopeOptions}
              onChange={(scopeId) => {
                if (!scopeId) return;
                void applyScope(scopeId);
              }}
            />
          </label>
        </form>
        <Space wrap>
          {editingFormal ? (
            canMaintain &&
            action(
              "保存修订",
              () => {
                if (!sourceRef || !item) throw new Error("SOURCE_REQUIRED");
                const revisionMetadata = withDocumentFileName(
                  { ...item.metadata, ...metadata },
                  item.fileName ?? item.name,
                );
                return plan(
                  {
                    commands: [
                      prepareSourceImport(projectId!, {
                        kind: "revise-source",
                        sourceVersionRef: sourceRef,
                        expectedRevision: item.revision,
                        metadata: MaterialMetadataInputV1Schema.strip().parse(revisionMetadata),
                      }),
                    ],
                  },
                  "保存资料信息修订",
                  item.name,
                );
              },
              Boolean(item) && dirty && confirmationScopes.state.kind === "ready",
              "manage-project",
            )
          ) : (
            <>
              {action(
                "保存信息",
                () =>
                  plan(
                    { commands: batchCommands(false) },
                    "保存待整理信息",
                    `${selectedDrafts.length} 个文件`,
                  ),
                writable && selectedDrafts.length > 0 && dirty,
              )}
              {action(
                registrationLabel,
                () =>
                  plan(
                    { commands: batchCommands(true) },
                    registrationLabel,
                    `${selectedDrafts.length} 个文件`,
                  ),
                writable && canCommitSelected,
              )}
            </>
          )}
        </Space>
      </Drawer>

      <Drawer title="历史版本" open={showHistory} onClose={() => setShowHistory(false)} width={420}>
        <PageStateView state={history.state} title="版本历史">
          {() =>
            history.state.kind === "ready" && history.state.value?.kind === "versions" ? (
              <>
                <ul className="dw-history">
                  {history.state.value.items.map((entry) => (
                    <li key={refKey(entry.sourceVersionRef)}>
                      <Button
                        type="link"
                        onClick={() => {
                          go(entry.sourceVersionRef);
                          setShowHistory(false);
                        }}
                      >
                        版本 {entry.versionSequence} · {entry.name}
                      </Button>
                    </li>
                  ))}
                </ul>
                <div className="dw-pager" role="group" aria-label="历史版本翻页">
                  <Button
                    size="small"
                    disabled={!historyCursor}
                    onClick={() => setParam("historyCursor", undefined)}
                  >
                    回到开头
                  </Button>
                  <Button
                    size="small"
                    disabled={!historyNextCursor}
                    onClick={() => setParam("historyCursor", historyNextCursor)}
                  >
                    下一批
                  </Button>
                </div>
              </>
            ) : null
          }
        </PageStateView>
      </Drawer>

      <Drawer
        title="处理与清洗"
        open={showProcessing}
        onClose={() => setShowProcessing(false)}
        width={600}
      >
        {processingRef && (
          <SourceProcessingActions
            key={refKey(processingRef)}
            sourceVersionRef={processingRef}
            onChanged={refresh}
          />
        )}
      </Drawer>

      <Drawer
        title="已选资料"
        open={showLibrarySelection}
        onClose={() => setShowLibrarySelection(false)}
        width={520}
      >
        <PageStateView state={selectionDetails.state} title="已选资料">
          {(entries) =>
            entries.length === 0 ? (
              <Empty description="尚未选择资料" />
            ) : (
              <>
                <ul className="dw-selected-list">
                  {entries.map((entry) => (
                    <li key={refKey(entry.sourceVersionRef)}>
                      <div>
                        <strong>{entry.name}</strong>
                        <small>{entry.fileName ?? entry.category}</small>
                      </div>
                      <Space>
                        <Button
                          onClick={() => {
                            setShowLibrarySelection(false);
                            go(entry.sourceVersionRef);
                          }}
                        >
                          查看
                        </Button>
                        {entry.parseStatus !== "parsed" && (
                          <Button onClick={() => openProcessing(entry.sourceVersionRef)}>
                            处理
                          </Button>
                        )}
                      </Space>
                    </li>
                  ))}
                </ul>
                {entries.length > 1 && (
                  <SourceProcessingActions
                    key={JSON.stringify(entries.map((entry) => refKey(entry.sourceVersionRef)))}
                    sourceVersionRef={entries[0]!.sourceVersionRef}
                    additionalSourceVersionRefs={entries
                      .slice(1)
                      .map((entry) => entry.sourceVersionRef)}
                    selectionLabel={`共 ${entries.length} 份 · ${entries.map((entry) => entry.fileName ?? entry.name).join("、")}`}
                  />
                )}
              </>
            )
          }
        </PageStateView>
      </Drawer>

      <Modal
        title="共享工程摘要"
        open={shareOpen}
        onCancel={() => setShareOpen(false)}
        footer={null}
        destroyOnClose
      >
        <Space direction="vertical" style={{ width: "100%" }}>
          <Select
            aria-label="已发布成果"
            placeholder="选择已发布成果"
            {...(shareReleaseKey ? { value: shareReleaseKey } : {})}
            onChange={setShareReleaseKey}
            loading={published.state.kind === "loading"}
            options={shareOptions
              .filter((release) => release.definitionType !== "material-publication")
              .map((release) => ({
                value: `${release.releaseRef.reference.entityId}@${release.releaseRef.reference.versionId}`,
                label: `${release.definitionType === "project-rule-set" ? "工程规则集" : release.definitionType === "applicable-rule-set" ? "适用规则集" : release.definitionType} · ${release.releaseRef.reference.entityId}`,
              }))}
          />
          <Input
            aria-label="摘要名称"
            placeholder="摘要名称"
            value={shareName}
            onChange={(event) => setShareName(event.target.value)}
          />
          <Input.TextArea
            aria-label="拟共享正文"
            placeholder="填写拟公开的脱敏正文"
            rows={6}
            value={shareText}
            onChange={(event) => setShareText(event.target.value)}
          />
          <Select
            aria-label="共享范围"
            value={shareVisibility}
            onChange={setShareVisibility}
            options={[
              { value: "shared", label: "公共共享" },
              { value: "specified", label: "指定账号" },
            ]}
          />
          {shareVisibility === "specified" && (
            <Input
              aria-label="指定账号"
              placeholder="账号 ID，以逗号分隔"
              value={shareAccounts}
              onChange={(event) => setShareAccounts(event.target.value)}
            />
          )}
          {selectedShareValue && selectedMember && projectId && confirmationScope && (
            <ConfirmButton
              label="登记共享草稿"
              availability={
                shareText.trim() &&
                shareName.trim() &&
                selectedShareValue.candidateEvidenceReferences.length > 0 &&
                (shareVisibility === "shared" ||
                  shareAccounts.split(",").some((account) => account.trim()))
                  ? { kind: "allowed" }
                  : { kind: "blocked", reasons: [{ code: "input-required" }] }
              }
              requiredPermission={{
                kind: "business",
                actions: ["submit-rule-and-knowledge-revision", "manage-system"],
              }}
              scope={confirmationScope}
              intentRevision={`${shareReleaseKey}:${shareName}:${shareText}:${shareVisibility}:${shareAccounts}`}
              createPlan={() => {
                const evidence = releaseEvidence(selectedShareValue);
                const command = prepareMaterialCommand({
                  kind: "share-derived",
                  sourceProjectId: projectId,
                  sharedText: shareText,
                  artifactRef: ContentArtifactRefV1Schema.parse(
                    selectedShareValue.candidateArtifactRef,
                  ),
                  evidence,
                  name: shareName,
                  visibility:
                    shareVisibility === "shared"
                      ? { kind: "library-shared" }
                      : {
                          kind: "specified",
                          accountIds: [
                            ...new Set(
                              shareAccounts
                                .split(",")
                                .map((account) => account.trim())
                                .filter(Boolean),
                            ),
                          ],
                        },
                });
                return {
                  confirmationId: `confirm-${command.commandId}`,
                  operationId: "materials.command",
                  scope: confirmationScope,
                  targets: [selectedShareValue.candidateArtifactRef],
                  inputVersions: [
                    {
                      entityId: selectedMember.releaseRef.reference.entityId,
                      versionId: selectedMember.releaseRef.reference.versionId,
                    },
                  ],
                  expectedFacts: [
                    selectedMember.definitionType,
                    selectedMember.releaseRef.reference.versionId,
                    `拟共享全文：\n${shareText}`,
                  ],
                  summary: {
                    action: "共享摘要",
                    target: shareName,
                    impact: `${shareVisibility === "shared" ? "公共共享" : "指定账号"}\n${shareText}`,
                  },
                  externalEffects: ["登记独立公共资料草稿"],
                  impact: "standard",
                  commandId: command.commandId,
                  idempotencyKey: command.idempotencyKey,
                  request: command,
                };
              }}
              submit={async ({ request }) => {
                const receipt = await sendMaterialCommand(request);
                setShareOpen(false);
                refresh();
                return { kind: "reference", resultRef: receipt.resultRef };
              }}
              onClosed={() => {}}
            />
          )}
        </Space>
      </Modal>

      <Modal
        title="放弃未保存的信息？"
        open={pendingDiscard !== undefined}
        okText="放弃修改"
        cancelText="继续编辑"
        okButtonProps={{ danger: true }}
        onOk={discardChanges}
        onCancel={closeDiscardPrompt}
      >
        <p>当前编辑内容尚未保存。</p>
      </Modal>
    </div>
  );
}
