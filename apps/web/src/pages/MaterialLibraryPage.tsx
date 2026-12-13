import { randomId } from "../shared/randomId.js";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Button, Drawer, Empty, Input, Modal, Segmented, Select, Space, Tabs, Tag } from "antd";
import {
  SOURCE_IMPORT_LIMITS_V1,
  type MaterialImportCommandV1,
  type MaterialImportBatchV1,
  type SourceDocumentBlockV1,
  type SourceDocumentLibraryItemV1,
} from "@riskflow/contracts/engineering-workspace";
import type {
  MaterialCatalogEntryV1,
  MaterialCommandV1,
  ProjectMaterialAdoptionCommandV1,
  ProjectMaterialAdoptionV1,
  MaterialVisibilityV1,
} from "@riskflow/contracts/materials";
import {
  MaterialMetadataInputV1Schema,
  MaterialVisibilityV1Schema,
} from "@riskflow/contracts/materials";
import { SpatialScopeRefV1Schema } from "@riskflow/contracts/ports";
import {
  prepareMaterialImport,
  readMaterialImports,
  readMaterialCatalog,
  readMaterialDocument,
  sendMaterialImport,
  prepareMaterialCommand,
  sendMaterialCommand,
  prepareMaterialAdoptionCommand,
  readMaterialAdoptions,
  sendMaterialAdoptionCommand,
} from "../api/materials";
import {
  readUploadBase64,
  uploadStagedFiles,
  matchRecoveryFiles,
  type RecoveryPairV1,
} from "../api/documentWorkspace";
import {
  SOURCE_FILE_ACCEPT_V1,
  sourceFileIssueV1,
  sourceFileMediaTypeV1,
} from "../api/sourceUpload";
import { useEngineering, usePageQuery, useProjectPath } from "../api/engineering";
import { readSourceDocument } from "../api/documentWorkspace";
import { PageStateView } from "../components/PageStateView";
import {
  listWorkspaceSpatialScopes,
  readEngineeringWorkspaceContext,
  listEngineeringWorkspaceSpatialRevisions,
} from "../api/engineeringWorkspace";
import { TechnicalDetails } from "../components/TechnicalDetails";
import {
  ConfirmButton,
  useProjectConfirmationScope,
  useSystemConfirmationScope,
} from "../components/ConfirmButton";
import type { CommandConfirmationPlanV1, CommandConfirmationScopeV1 } from "../shared/confirmation";
import { SystemReadView, useSystemRead } from "./ops/opsShared";
import { SourceDocumentContent } from "./SourceDocumentContent";
import {
  DocumentLibraryPane,
  type DocumentLibraryItemViewV1,
} from "./documents/DocumentLibraryPane";
import { DocumentReaderPane } from "./documents/DocumentReaderPane";
import { documentTypeOptions } from "./SourceIngestionReview";
import "./DocumentWorkspace.css";

const DocumentOriginalView = lazy(async () => ({
  default: (await import("./DocumentOriginalView")).DocumentOriginalView,
}));

export type PreparedMaterialImport = {
  readonly commands: readonly MaterialImportCommandV1[];
  readonly files: readonly File[];
};

export function preparePublicImport(
  files: readonly File[],
  category: "standard" | "reference",
): PreparedMaterialImport {
  if (
    !files.length ||
    files.length > SOURCE_IMPORT_LIMITS_V1.maxFiles ||
    files.reduce((sum, file) => sum + file.size, 0) > SOURCE_IMPORT_LIMITS_V1.maxBatchBytes ||
    files.some(sourceFileIssueV1)
  )
    throw new Error("INVALID_UPLOAD_FILES");
  const batchId = `material-import-${randomId()}`;
  const targets = files.map((file) => ({
    itemId: `file-${randomId()}`,
    fileName: file.name,
    mediaType: sourceFileMediaTypeV1(file.name)!,
    byteLength: file.size,
    category,
  }));
  return {
    commands: [
      prepareMaterialImport({ kind: "create-batch", batchId, files: targets }),
      ...targets.map(({ itemId }) =>
        prepareMaterialImport({ kind: "stage-file", batchId, itemId, contentBase64: "AAAA" }),
      ),
    ],
    files: [...files],
  };
}

export async function uploadPublicImport(
  prepared: PreparedMaterialImport,
  onBatch: (batch: MaterialImportBatchV1) => void,
): Promise<void> {
  const first = prepared.commands[0];
  if (!first) throw new Error("UPLOAD_BATCH_REQUIRED");
  const stages =
    first.payload.kind === "create-batch" ? prepared.commands.slice(1) : prepared.commands;
  if (first.payload.kind === "create-batch") {
    const created = await sendMaterialImport(first);
    if (created.kind !== "batch") throw new Error("UPLOAD_BATCH_REQUIRED");
    onBatch(created.batch);
  }
  let failure: unknown;
  const rememberFailure = async <T,>(operation: Promise<T>): Promise<T> => {
    try {
      return await operation;
    } catch (cause) {
      failure ??= cause;
      throw cause;
    }
  };
  const failed = await uploadStagedFiles(
    stages,
    prepared.files,
    async (command) => {
      const result = await rememberFailure(sendMaterialImport(command));
      if (result.kind === "batch") onBatch(result.batch);
    },
    (file) => rememberFailure(readUploadBase64(file)),
  );
  if (failed.length) throw failure ?? new Error("UPLOAD_ITEMS_FAILED");
}

export const preparePublicRecovery = (
  batchId: string,
  pairs: readonly RecoveryPairV1[],
): PreparedMaterialImport => ({
  commands: pairs.map((pair) =>
    prepareMaterialImport({
      kind: "stage-file",
      batchId,
      itemId: pair.itemId,
      contentBase64: "AAAA",
    }),
  ),
  files: pairs.map((pair) => pair.file),
});

const statusLabel = (status: string) =>
  ({
    draft: "未上传",
    queued: "已排队",
    running: "解析中",
    succeeded: "已解析",
    failed: "失败",
    parsing: "解析中",
    registering: "登记中",
  })[status] ?? status;
type MaterialMetadataInputV1 = Extract<
  MaterialCommandV1["action"],
  { kind: "revise-metadata" }
>["metadata"];
type MaterialIntent =
  | { kind: "import"; command: MaterialImportCommandV1 }
  | { kind: "material"; command: MaterialCommandV1 };

/** 跨页选择只增删本页引用；其他页已选资料保持原顺序。 */
export const materialSelectionAfterPage = (
  selected: readonly string[],
  pageKeys: readonly string[],
  checked: boolean,
): readonly string[] => {
  const page = new Set(pageKeys);
  const kept = [...new Set(selected)];
  return checked ? [...new Set([...kept, ...pageKeys])] : kept.filter((key) => !page.has(key));
};

export const prepareMaterialAdoptionWithdrawal = (
  projectId: string,
  adoption: ProjectMaterialAdoptionV1,
  reason: string,
): ProjectMaterialAdoptionCommandV1 =>
  prepareMaterialAdoptionCommand(projectId, {
    kind: "withdraw",
    adoptionId: adoption.adoptionId,
    expectedRevision: adoption.revision,
    reason,
  });

/** URL 中的修订只接受正整数；空值或非法值不代替服务端当前修订。 */
export const materialAdoptionRevision = (value: string | null | undefined): number | undefined => {
  if (value === null || value === undefined || !/^[1-9]\d*$/u.test(value.trim())) return undefined;
  const revision = Number(value);
  return Number.isSafeInteger(revision) ? revision : undefined;
};

const adoptionStatusLabel = (status: ProjectMaterialAdoptionV1["status"]): string =>
  status === "active" ? "生效" : "已撤回";

const adoptionScopeLabel = (adoption: ProjectMaterialAdoptionV1): string =>
  adoption.spatialScopeRefs
    .map((scope) => `${scope.reference.entityId}@${scope.reference.versionId}`)
    .join("、") || "无";

const adoptionTime = (value: string): string => new Date(value).toLocaleString("zh-CN");

export function MaterialAdoptionSummary({
  adoption,
  name,
  scopes = {},
  detail = false,
}: {
  readonly adoption: ProjectMaterialAdoptionV1;
  readonly name?: string;
  readonly scopes?: Readonly<Record<string, string>>;
  readonly detail?: boolean;
}) {
  return (
    <>
      <strong>{name ?? "资料名称暂不可读"}</strong>
      <p>
        发布版本 {adoption.publicationRef.reference.versionId} · 采用修订 {adoption.revision} ·{" "}
        {adoptionStatusLabel(adoption.status)}
      </p>
      <p>
        当前范围：
        {adoption.spatialScopeRefs
          .map((ref) => scopes[ref.reference.entityId] ?? "区段信息暂不可读")
          .join("、")}
      </p>
      <p>生效 {adoptionTime(adoption.validFrom)}</p>
      {detail && (
        <>
          <p>历史名称未记录；名称与区段属性按当前获准信息展示。</p>
          {adoption.audit.reason && <p>理由 {adoption.audit.reason}</p>}
          <TechnicalDetails
            items={[
              { label: "采用", value: `${adoption.adoptionId}@${adoption.revision}` },
              {
                label: "发布",
                value: `${adoption.publicationRef.reference.entityId}@${adoption.publicationRef.reference.versionId}`,
              },
              {
                label: "原件",
                value: `${adoption.originalRef.reference.entityId}@${adoption.originalRef.reference.versionId}`,
              },
              { label: "授权范围", value: adoptionScopeLabel(adoption) },
              { label: "记录时间", value: adoption.audit.recordedAt },
            ]}
          />
        </>
      )}
    </>
  );
}

/** 工程采用列表只呈现服务端当前修订，历史由 adoptionId + revision 单独读取。 */
export function MaterialAdoptionListPane({
  items,
  currentId,
  onOpen,
  canFirst,
  canNext,
  onFirst,
  onNext,
  names = {},
  scopes = {},
}: {
  readonly items: readonly ProjectMaterialAdoptionV1[];
  readonly currentId?: string;
  readonly onOpen: (adoption: ProjectMaterialAdoptionV1) => void;
  readonly canFirst: boolean;
  readonly canNext: boolean;
  readonly onFirst: () => void;
  readonly onNext: () => void;
  readonly names?: Readonly<Record<string, string>>;
  readonly scopes?: Readonly<Record<string, string>>;
}) {
  return (
    <>
      {items.length === 0 ? (
        <Empty description="当前工程尚未采用公共资料" />
      ) : (
        <ul className="dw-files" aria-label="工程已采用资料">
          {items.map((adoption) => (
            <li
              key={adoption.adoptionId}
              className={
                adoption.adoptionId === currentId ? "dw-file-row dw-current" : "dw-file-row"
              }
            >
              <button type="button" className="dw-file" onClick={() => onOpen(adoption)}>
                <span className="dw-file-type">采用</span>
                <span className="dw-file-name">
                  {names[adoption.originalRef.reference.entityId] ?? "资料名称暂不可读"}
                  <small>
                    发布版本 {adoption.publicationRef.reference.versionId} · 采用修订{" "}
                    {adoption.revision}
                    {" · "}
                    {adoption.spatialScopeRefs
                      .map((ref) => scopes[ref.reference.entityId] ?? "区段信息暂不可读")
                      .join("、")}
                  </small>
                </span>
                <Tag>{adoptionStatusLabel(adoption.status)}</Tag>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="dw-pager">
        <Button size="small" disabled={!canFirst} onClick={onFirst}>
          回到开头
        </Button>
        <Button size="small" disabled={!canNext} onClick={onNext}>
          下一批
        </Button>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ 资料库分区

/** 资料库分区参数：只表达页面内视图状态，不写范围上下文。 */
export const LIBRARY_PARTITION_PARAM_V1 = "partition";

export type LibraryPartitionV1 = "engineering" | "public";

/**
 * 分区选择：默认落在公共资料库分区，旧地址与既有深链继续由该分区承接。
 * 分区不是业务范围，因此不写 `WebContextV1`，页面内也不新增范围选择器。
 */
export const libraryPartitionFromSearchV1 = (search: string): LibraryPartitionV1 =>
  new URLSearchParams(search).get(LIBRARY_PARTITION_PARAM_V1) === "engineering"
    ? "engineering"
    : "public";

/** 分区切换：只改视图状态，不产生写命令，也不改写工程上下文。 */
function PartitionSwitch({ partition }: { readonly partition: LibraryPartitionV1 }) {
  const [, setParams] = useSearchParams();
  return (
    <div data-library-partition-switch="true">
      <Segmented
        aria-label="资料库分区"
        value={partition}
        options={[
          { value: "engineering", label: "工程资料库" },
          { value: "public", label: "公共资料库" },
        ]}
        onChange={(value) =>
          setParams((current) => {
            const next = new URLSearchParams(current);
            next.set(LIBRARY_PARTITION_PARAM_V1, String(value));
            return next;
          })
        }
      />
    </div>
  );
}

export default function MaterialLibraryPage() {
  const [params] = useSearchParams();
  const partition = libraryPartitionFromSearchV1(params.toString());
  return partition === "engineering" ? <EngineeringLibraryPartition /> : <PublicLibraryPartition />;
}

function PublicLibraryPartition() {
  const [params, setParams] = useSearchParams();
  const sessionScope = useSystemConfirmationScope();
  const maintenance = useSystemRead(
    async (signal) =>
      !!sessionScope &&
      (await readMaterialImports({ kind: "list", limit: 1 }, signal)).kind === "batches",
    [sessionScope],
  );
  const scope =
    maintenance.state.kind === "ready" && maintenance.state.value ? sessionScope : undefined;
  const { selector } = useEngineering();
  const projectScope = useProjectConfirmationScope();
  const [tick, setTick] = useState(0);
  const [files, setFiles] = useState<readonly File[]>([]);
  const [fileError, setFileError] = useState<string>();
  const [showUpload, setShowUpload] = useState(false);
  const [recoveryBatch, setRecoveryBatch] = useState<MaterialImportBatchV1>();
  const [recovery, setRecovery] = useState<{ batchId: string; pairs: readonly RecoveryPairV1[] }>();
  const [showHistory, setShowHistory] = useState(false);
  const [showSelection, setShowSelection] = useState(false);
  const [showMetadata, setShowMetadata] = useState(false);
  const [showAdoption, setShowAdoption] = useState(false);
  const [visibility, setVisibility] = useState<MaterialVisibilityV1>({ kind: "library-shared" });
  const [adoptionRevisionText, setAdoptionRevisionText] = useState("");
  const [withdrawReason, setWithdrawReason] = useState("");
  const [metadata, setMetadata] = useState<
    Omit<MaterialMetadataInputV1, "documentType"> & { documentType: string }
  >({
    name: "",
    documentType: "other",
  });
  const [scopeIds, setScopeIds] = useState<string[]>([]);
  const [adoptionScopes, setAdoptionScopes] = useState<
    readonly {
      reference: { entityId: string; versionId: string };
      label: string;
    }[]
  >([]);
  const [intent, setIntent] = useState<MaterialIntent>();
  const [reason, setReason] = useState("");
  const [highlight, setHighlight] = useState<{
    pageNumber?: number;
    coordinate?: SourceDocumentBlockV1["coordinate"];
  }>();
  const input = useRef<HTMLInputElement>(null);
  const recoveryInput = useRef<HTMLInputElement>(null);
  const adoptionProject = useRef(selector.projectId);
  const afterConfirmation = useRef<(() => void) | undefined>(undefined);
  const closeConfirmation = () => {
    const complete = afterConfirmation.current;
    afterConfirmation.current = undefined;
    complete?.();
  };
  const category = params.get("category") === "standard" ? "standard" : "reference";
  const section = params.get("section") === "imports" ? "imports" : "library";
  const id = params.get("original"),
    version = params.get("version");
  const parseId = params.get("parse"),
    parseVersion = params.get("parseVersion");
  const cursor = params.get("cursor") ?? undefined;
  const contentCursor = params.get("contentCursor") ?? undefined;
  const search = params.get("search") ?? "";
  const selected = params.getAll("selection");
  const view =
    params.get("view") === "original"
      ? "original"
      : params.get("view") === "compare"
        ? "compare"
        : "parsed";
  const tableId = params.get("table") ?? undefined;
  const rowOffset = Number(params.get("row") ?? 0);
  const historyCursor = params.get("historyCursor") ?? undefined;
  const showAdoptions = params.get("panel") === "adoptions";
  const adoptionCursor = params.get("adoptionCursor") ?? undefined;
  const selectedAdoptionId = params.get("adoption") ?? undefined;
  const selectedAdoptionRevision = materialAdoptionRevision(params.get("adoptionRevision"));
  const update = (changes: Record<string, string | undefined>) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      for (const [key, value] of Object.entries(changes)) {
        if (value === undefined) next.delete(key);
        else next.set(key, value);
      }
      return next;
    });
  const refresh = () => setTick((value) => value + 1);
  const catalog = useSystemRead(
    (signal) =>
      readMaterialCatalog({ category, search, ...(cursor ? { cursor } : {}), limit: 50 }, signal),
    [category, search, cursor, tick],
  );
  const batches = useSystemRead(
    (signal) =>
      section === "imports"
        ? readMaterialImports(
            {
              kind: "list",
              limit: 50,
              ...(params.get("importCursor") ? { cursor: params.get("importCursor")! } : {}),
            },
            signal,
          )
        : Promise.resolve(undefined),
    [section, params.get("importCursor"), tick],
  );
  const detail = useSystemRead(
    (signal) =>
      id && version
        ? readMaterialDocument(id, version, { kind: "metadata" }, signal)
        : Promise.resolve(undefined),
    [id, version, tick],
  );
  const content = useSystemRead(
    (signal) =>
      id && version && parseId && parseVersion
        ? readMaterialDocument(
            id,
            version,
            {
              kind: "content",
              parseResultId: parseId,
              parseResultVersionId: parseVersion,
              limit: 50,
              ...(contentCursor ? { cursor: contentCursor } : {}),
              ...(tableId
                ? {
                    tableId,
                    rowOffset: Number.isSafeInteger(rowOffset) && rowOffset >= 0 ? rowOffset : 0,
                  }
                : {}),
              ...(params.get("segment") ? { sourceSegmentId: params.get("segment")! } : {}),
            },
            signal,
          )
        : Promise.resolve(undefined),
    [
      id,
      version,
      parseId,
      parseVersion,
      contentCursor,
      tableId,
      rowOffset,
      params.get("segment"),
      tick,
    ],
  );
  const history = useSystemRead(
    (signal) =>
      showHistory && id && version
        ? readMaterialDocument(
            id,
            version,
            { kind: "parses", limit: 50, ...(historyCursor ? { cursor: historyCursor } : {}) },
            signal,
          )
        : Promise.resolve(undefined),
    [showHistory, id, version, historyCursor, tick],
  );
  const spatial = useSystemRead(
    (signal) =>
      showAdoption && selector.projectId
        ? listWorkspaceSpatialScopes(selector.projectId, signal, {
            ...(params.get("adoptScopeCursor") ? { cursor: params.get("adoptScopeCursor")! } : {}),
          })
        : Promise.resolve(undefined),
    [showAdoption, selector.projectId, params.get("adoptScopeCursor")],
  );
  const adoptionContext = useSystemRead(
    async (signal) => {
      if ((!showAdoption && !showAdoptions) || !selector.projectId) return undefined;
      const context = await readEngineeringWorkspaceContext(selector.projectId, {}, signal);
      const scopes = context.project
        ? await listEngineeringWorkspaceSpatialRevisions(
            selector.projectId,
            context.project.projectRevisionRef,
            signal,
            {
              ...(params.get("adoptBusinessCursor")
                ? { cursor: params.get("adoptBusinessCursor")! }
                : {}),
            },
          )
        : undefined;
      return { context, scopes };
    },
    [showAdoption, showAdoptions, selector.projectId, params.get("adoptBusinessCursor"), tick],
  );
  const adoptionList = useSystemRead(
    (signal) =>
      showAdoptions && selector.projectId
        ? readMaterialAdoptions(
            selector.projectId,
            {
              kind: "list",
              limit: 50,
              ...(adoptionCursor ? { cursor: adoptionCursor } : {}),
            },
            signal,
          )
        : Promise.resolve(undefined),
    [showAdoptions, selector.projectId, adoptionCursor, tick],
  );
  const adoptionDetail = useSystemRead(
    (signal) =>
      showAdoptions &&
      selector.projectId &&
      selectedAdoptionId &&
      selectedAdoptionRevision !== undefined
        ? readMaterialAdoptions(
            selector.projectId,
            {
              kind: "adoption",
              adoptionId: selectedAdoptionId,
              revision: selectedAdoptionRevision,
            },
            signal,
          )
        : Promise.resolve(undefined),
    [showAdoptions, selector.projectId, selectedAdoptionId, selectedAdoptionRevision, tick],
  );
  const currentAdoptionRead = useSystemRead(
    (signal) =>
      showAdoptions && selector.projectId && selectedAdoptionId
        ? readMaterialAdoptions(
            selector.projectId,
            { kind: "adoption", adoptionId: selectedAdoptionId },
            signal,
          )
        : Promise.resolve(undefined),
    [showAdoptions, selector.projectId, selectedAdoptionId, tick],
  );
  const items = catalog.state.kind === "ready" ? catalog.state.value.items : [];
  const adoption =
    adoptionDetail.state.kind === "ready" && adoptionDetail.state.value?.kind === "adoption"
      ? adoptionDetail.state.value.adoption
      : undefined;
  const currentAdoption =
    currentAdoptionRead.state.kind === "ready" &&
    currentAdoptionRead.state.value?.kind === "adoption"
      ? currentAdoptionRead.state.value.adoption
      : undefined;
  // 只有精确读取到当前修订时才显示撤回；历史修订和加载中的历史都不能借当前修订冒写。
  const displayedAdoption =
    selectedAdoptionRevision === undefined
      ? currentAdoption
      : adoption?.revision === selectedAdoptionRevision
        ? adoption
        : undefined;
  const adoptionItems =
    adoptionList.state.kind === "ready" && adoptionList.state.value?.kind === "adoptions"
      ? adoptionList.state.value.items
      : [];
  const adoptionOriginals = [
    ...new Map(
      [...adoptionItems, ...(displayedAdoption ? [displayedAdoption] : [])].map((item) => [
        JSON.stringify(item.originalRef),
        item.originalRef,
      ]),
    ).values(),
  ];
  const adoptionNames = useSystemRead(
    async (signal) =>
      Object.fromEntries(
        await Promise.all(
          adoptionOriginals.map(async (ref) => {
            try {
              const result = await readMaterialDocument(
                ref.reference.entityId,
                ref.reference.versionId,
                { kind: "metadata" },
                signal,
              );
              return [
                ref.reference.entityId,
                result.kind === "metadata" ? result.metadata.name : "资料名称暂不可读",
              ];
            } catch {
              signal.throwIfAborted();
              return [ref.reference.entityId, "资料名称暂不可读"];
            }
          }),
        ),
      ),
    [JSON.stringify(adoptionOriginals), selector.projectId, tick],
  );
  const names = adoptionNames.state.kind === "ready" ? adoptionNames.state.value : {};
  const currentAdoptionContext =
    adoptionContext.state.kind === "ready" ? adoptionContext.state.value : undefined;
  const scopeNames = Object.fromEntries(
    (currentAdoptionContext?.scopes?.items ?? []).map((item) => [
      item.spatialScopeRef.reference.entityId,
      `${item.name} · ${item.worksiteLocation}${item.chainage ? ` · ${item.chainage.start}–${item.chainage.end} 米` : ""}`,
    ]),
  );
  const material =
    detail.state.kind === "ready" && detail.state.value?.kind === "metadata"
      ? detail.state.value
      : undefined;
  const setSelected = (keys: readonly string[]) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      next.delete("selection");
      for (const key of new Set(keys)) next.append("selection", key);
      return next;
    });
  const open = (entry: MaterialCatalogEntryV1) => {
    if (!entry.original) return;
    setHighlight(undefined);
    update({
      original: entry.original.originalRef.reference.entityId,
      version: entry.original.originalRef.reference.versionId,
      parse:
        entry.currentParse?.status === "succeeded"
          ? entry.currentParse.parseResultRef.reference.entityId
          : undefined,
      parseVersion:
        entry.currentParse?.status === "succeeded"
          ? entry.currentParse.parseResultRef.reference.versionId
          : undefined,
      contentCursor: undefined,
      table: undefined,
      row: undefined,
      segment: undefined,
      page: undefined,
    });
  };
  useEffect(() => {
    if (
      section !== "imports" ||
      batches.state.kind !== "ready" ||
      batches.state.value?.kind !== "batches" ||
      !batches.state.value.items.some((batch) =>
        batch.items.some((item) => item.status === "queued" || item.status === "parsing"),
      )
    )
      return;
    const timer = document.visibilityState === "visible" ? setTimeout(refresh, 5000) : undefined;
    const visible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", visible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [section, batches.state, tick]);
  useEffect(() => {
    setAdoptionRevisionText(
      selectedAdoptionRevision === undefined
        ? currentAdoption === undefined
          ? ""
          : String(currentAdoption.revision)
        : String(selectedAdoptionRevision),
    );
    setWithdrawReason("");
  }, [selectedAdoptionId, selectedAdoptionRevision, currentAdoption?.revision]);
  useEffect(() => {
    if (adoptionProject.current === selector.projectId) return;
    adoptionProject.current = selector.projectId;
    setScopeIds([]);
    setAdoptionScopes([]);
    setShowAdoption(false);
    update({
      adoption: undefined,
      adoptionRevision: undefined,
      adoptionCursor: undefined,
      adoptScopeCursor: undefined,
      adoptBusinessCursor: undefined,
    });
  }, [selector.projectId]);
  const chooseFiles = (incoming: readonly File[]) => {
    if (!scope) return;
    const error = incoming.map(sourceFileIssueV1).find(Boolean);
    if (
      error ||
      incoming.length > SOURCE_IMPORT_LIMITS_V1.maxFiles ||
      incoming.reduce((sum, file) => sum + file.size, 0) > SOURCE_IMPORT_LIMITS_V1.maxBatchBytes
    ) {
      setFileError(error ?? "文件批次超过上限");
      return;
    }
    setFiles(incoming);
    setRecovery(undefined);
    setFileError(undefined);
    setShowUpload(true);
  };
  const plan = <T,>(
    request: T,
    command: { commandId: string; idempotencyKey: string },
    label: string,
    confirmationScope: CommandConfirmationScopeV1 | undefined = scope,
  ): CommandConfirmationPlanV1<T> => {
    if (!confirmationScope) throw new Error("SESSION_REQUIRED");
    return {
      confirmationId: `confirm-${command.commandId}`,
      operationId: "materials.command",
      scope: confirmationScope,
      targets: material ? [material.original.originalRef] : [],
      inputVersions: material
        ? [{ entityId: material.item.materialId, versionId: String(material.item.revision) }]
        : [],
      expectedFacts: [label],
      summary: {
        action: label,
        target: material?.metadata.name ?? files.map((file) => file.name).join("、"),
      },
      externalEffects: [label],
      impact: "standard",
      commandId: command.commandId,
      idempotencyKey: command.idempotencyKey,
      request,
    };
  };
  /**
   * 公共资料写入口：统一走既有维护能力位与隐藏式可用性。
   * 没有维护资格时入口整体不渲染，也不透露受限资料的数量、名称或存在性。
   */
  const action = (
    entryId: string,
    label: string,
    makeCommand: () => MaterialIntent,
    disabled = false,
  ) =>
    scope === undefined ? null : (
      <span data-library-entry={entryId}>
        <ConfirmButton
          label={label}
          requiredPermission={{ kind: "business", actions: ["manage-system"] }}
          availability={
            disabled
              ? { kind: "blocked", reasons: [{ code: "input-required" }] }
              : { kind: "allowed" }
          }
          scope={scope}
          intentRevision={JSON.stringify([
            metadata,
            visibility,
            reason,
            material?.item.revision,
            tick,
            intent,
          ])}
          createPlan={() => {
            const command = makeCommand();
            const confirmation = plan(command, command.command, label);
            if (command.kind === "material" && command.command.action.kind === "publish") {
              const access = command.command.action.visibility;
              const audience =
                access.kind === "library-shared"
                  ? "库内共享"
                  : `指定账号：${access.accountIds.join("、")}`;
              return {
                ...confirmation,
                expectedFacts: [...confirmation.expectedFacts, audience],
                summary: {
                  action: label,
                  target: material?.metadata.name ?? "公共资料",
                  impact: audience,
                },
              };
            }
            return confirmation;
          }}
          submit={async ({ request }) => {
            const result =
              request.kind === "import"
                ? await sendMaterialImport(request.command)
                : await sendMaterialCommand(request.command);
            return "resultRef" in result
              ? { kind: "reference", resultRef: result.resultRef }
              : { kind: "command-result", result: { kind: result.kind } };
          }}
          onSucceeded={() => {
            afterConfirmation.current = () => {
              setIntent(undefined);
              setShowMetadata(false);
              refresh();
            };
          }}
          onClosed={closeConfirmation}
        />
      </span>
    );
  const blocks =
    content.state.kind === "ready" && content.state.value?.kind === "content"
      ? content.state.value
      : undefined;
  return (
    <section
      className="dw-workspace"
      data-library-partition="public"
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        chooseFiles(Array.from(event.dataTransfer.files));
      }}
    >
      <header className="dw-toolbar">
        <h1>资料库</h1>
        <Space wrap>
          <PartitionSwitch partition="public" />
          <Select
            aria-label="资料分类"
            value={category}
            options={[
              { value: "standard", label: "规范" },
              { value: "reference", label: "参考" },
            ]}
            onChange={(value) => update({ category: value, cursor: undefined })}
          />
          <Input.Search
            aria-label="搜索公共资料"
            value={search}
            onChange={(event) => update({ search: event.target.value, cursor: undefined })}
          />
        </Space>
        <Space wrap>
          <Button
            onClick={() => {
              maintenance.reload();
              refresh();
            }}
          >
            刷新
          </Button>
          <Button
            disabled={!selector.projectId}
            onClick={() =>
              update({
                panel: showAdoptions ? undefined : "adoptions",
                adoption: undefined,
                adoptionRevision: undefined,
                adoptionCursor: undefined,
              })
            }
          >
            工程已采用
          </Button>
          {/* 写入口按资格呈现：没有维护资格时入口整体不渲染。 */}
          {scope ? (
            <Button data-library-entry="import" onClick={() => input.current?.click()}>
              导入文件
            </Button>
          ) : null}
        </Space>
        <input
          ref={input}
          type="file"
          hidden
          multiple
          accept={SOURCE_FILE_ACCEPT_V1}
          onChange={(event) => {
            chooseFiles(Array.from(event.target.files ?? []));
            event.target.value = "";
          }}
        />
      </header>
      {fileError && <p role="alert">{fileError}</p>}
      <input
        ref={recoveryInput}
        type="file"
        hidden
        multiple
        accept={SOURCE_FILE_ACCEPT_V1}
        onChange={(event) => {
          const incoming = Array.from(event.target.files ?? []);
          event.target.value = "";
          if (!recoveryBatch) return;
          const match = matchRecoveryFiles(recoveryBatch.items, incoming);
          if (!match.pairs.length) {
            setFileError("未找到同名、同大小的原批次文件");
            return;
          }
          setRecovery({ batchId: recoveryBatch.batchId, pairs: match.pairs });
          setFiles(match.pairs.map((pair) => pair.file));
          setShowUpload(true);
          setFileError(match.unmatchedFiles.length ? "未匹配文件未加入恢复" : undefined);
        }}
      />
      <div className="dw-body">
        <aside className="dw-library" aria-label="资料导航">
          <Tabs
            activeKey={section}
            onChange={(value) => update({ section: value })}
            items={[
              { key: "library", label: "资料" },
              ...(scope || section === "imports" ? [{ key: "imports", label: "导入记录" }] : []),
            ]}
          />
          {section === "library" ? (
            <SystemReadView title="公共资料列表" state={catalog.state} onRetry={catalog.reload}>
              {(page) => (
                <DocumentLibraryPane
                  items={page.items.map((entry) => ({
                    key: entry.item.materialId,
                    name: entry.metadata.name,
                    ...(entry.original?.fileName ? { fileName: entry.original.fileName } : {}),
                    detail: entry.publication?.status === "published" ? "已发布" : "草稿",
                    status: <Tag>{statusLabel(entry.currentParse?.status ?? "draft")}</Tag>,
                  }))}
                  {...(material ? { currentKey: material.item.materialId } : {})}
                  selectedKeys={selected}
                  selectedCount={selected.length}
                  onOpen={(key) => {
                    const entry = items.find((entry) => entry.item.materialId === key);
                    if (entry) open(entry);
                  }}
                  onToggle={(key) =>
                    setSelected(
                      selected.includes(key)
                        ? selected.filter((value) => value !== key)
                        : [...selected, key],
                    )
                  }
                  onTogglePage={(checked) =>
                    setSelected(
                      materialSelectionAfterPage(
                        selected,
                        page.items.map((entry) => entry.item.materialId),
                        checked,
                      ),
                    )
                  }
                  onShowSelection={() => setShowSelection(true)}
                  emptyDescription={
                    page.nextCursor ? "本页无匹配资料" : search ? "没有匹配的资料" : "暂无资料"
                  }
                  canFirst={!!cursor}
                  canNext={!!page.nextCursor}
                  onFirst={() => update({ cursor: undefined })}
                  onNext={() => update({ cursor: page.nextCursor })}
                />
              )}
            </SystemReadView>
          ) : (
            <SystemReadView title="导入记录" state={batches.state} onRetry={batches.reload}>
              {(value) => (
                <>
                  {value?.kind === "batches" &&
                    value.items.map((batch) => (
                      <section key={batch.batchId}>
                        <h3>{batch.batchId}</h3>
                        {batch.items.map((item) => (
                          <p key={item.itemId}>
                            {item.fileName} <Tag>{statusLabel(item.status)}</Tag>
                            {item.error && <span role="alert">{item.error.code}</span>}
                          </p>
                        ))}
                        {batch.items.some((item) => item.status === "failed") &&
                          action("retry", "重试失败项", () => ({
                            kind: "import",
                            command: prepareMaterialImport({
                              kind: "retry-items",
                              batchId: batch.batchId,
                              expectedRevision: batch.revision,
                              itemIds: batch.items
                                .filter((item) => item.status === "failed")
                                .map((item) => item.itemId),
                            }),
                          }))}
                        {scope &&
                          batch.items.some((item) => item.status === "draft" && !item.uploaded) && (
                            <Button
                              data-library-entry="restore"
                              onClick={() => {
                                setRecoveryBatch(batch);
                                recoveryInput.current?.click();
                              }}
                            >
                              恢复未上传文件
                            </Button>
                          )}
                      </section>
                    ))}
                  {value?.kind === "batches" && value.items.length === 0 && (
                    <Empty description="暂无导入记录" />
                  )}
                  <Button
                    disabled={!params.get("importCursor")}
                    onClick={() => update({ importCursor: undefined })}
                  >
                    回到开头
                  </Button>
                  <Button
                    disabled={value?.kind !== "batches" || !value.nextCursor}
                    onClick={() => {
                      if (value?.kind === "batches") update({ importCursor: value.nextCursor });
                    }}
                  >
                    下一批
                  </Button>
                </>
              )}
            </SystemReadView>
          )}
        </aside>
        <DocumentReaderPane
          selected={!!id && !!version}
          welcome={
            scope ? undefined : (
              <div className="dw-welcome">
                <h2>选择资料开始阅读</h2>
              </div>
            )
          }
          title={material?.metadata.name ?? "正在读取资料…"}
          metadata={
            material && (
              <>
                <Tag>{material.publication?.status === "published" ? "已发布" : "草稿"}</Tag>
                <span>原件 {version}</span>
                {parseId && (
                  <span>
                    解析 {parseId} / {parseVersion}
                  </span>
                )}
              </>
            )
          }
          actions={
            <>
              <Button
                onClick={() =>
                  update({
                    original: undefined,
                    version: undefined,
                    parse: undefined,
                    parseVersion: undefined,
                    contentCursor: undefined,
                    table: undefined,
                    row: undefined,
                    segment: undefined,
                    page: undefined,
                  })
                }
              >
                返回目录
              </Button>
              <Button
                disabled={!material}
                onClick={() => {
                  if (!material) return;
                  const { name, documentType, sourceOrganization, formedAt, externalVersion } =
                    material.metadata;
                  setMetadata({
                    name,
                    documentType: documentType ?? "other",
                    ...(sourceOrganization ? { sourceOrganization } : {}),
                    ...(formedAt ? { formedAt } : {}),
                    ...(externalVersion ? { externalVersion } : {}),
                  });
                  setVisibility(material.publication?.visibility ?? { kind: "library-shared" });
                  setShowMetadata(true);
                }}
              >
                资料信息
              </Button>
              <Button disabled={!material} onClick={() => setShowHistory(true)}>
                解析历史
              </Button>
              {scope && material ? (
                <Button
                  data-library-entry="reparse"
                  onClick={() =>
                    setIntent({
                      kind: "import",
                      command: prepareMaterialImport({
                        kind: "parse-original",
                        originalRef: material.original.originalRef,
                      }),
                    })
                  }
                >
                  重新解析
                </Button>
              ) : null}
              {projectScope && material ? (
                <Button
                  data-library-entry="adopt"
                  disabled={material.item.category !== "standard"}
                  onClick={() => {
                    setScopeIds([]);
                    setAdoptionScopes([]);
                    setShowAdoption(true);
                  }}
                >
                  采用到当前工程
                </Button>
              ) : null}
            </>
          }
          view={view}
          onViewChange={(value) => update({ view: value })}
          original={
            material && (
              <Suspense fallback={<p role="status">正在打开原件…</p>}>
                <DocumentOriginalView
                  materialOriginalRef={material.original.originalRef}
                  {...(highlight ? { highlight } : {})}
                />
              </Suspense>
            )
          }
          parsed={
            !parseId ? (
              <p>请从解析历史选择成功成果。</p>
            ) : (
              <SystemReadView title="解析正文" state={content.state} onRetry={content.reload}>
                {() => (
                  <>
                    <SourceDocumentContent
                      blocks={blocks?.blocks ?? []}
                      {...(params.get("segment")
                        ? { highlightSegmentId: params.get("segment")! }
                        : {})}
                      onLocate={(block: SourceDocumentBlockV1) => {
                        setHighlight({
                          ...(block.pageNumber === undefined
                            ? {}
                            : { pageNumber: block.pageNumber }),
                          ...(block.coordinate ? { coordinate: block.coordinate } : {}),
                        });
                        update({
                          segment: block.sourceSegmentId,
                          page:
                            block.pageNumber === undefined ? undefined : String(block.pageNumber),
                          view: "compare",
                        });
                      }}
                      onMoreTable={(table, row) =>
                        update({ table, row: String(row), contentCursor: undefined })
                      }
                    />
                    <Space>
                      <Button
                        disabled={!contentCursor && !tableId}
                        onClick={() =>
                          update({ contentCursor: undefined, table: undefined, row: undefined })
                        }
                      >
                        回到开头
                      </Button>
                      <Button
                        disabled={!blocks?.nextCursor}
                        onClick={() => update({ contentCursor: blocks?.nextCursor })}
                      >
                        下一页正文
                      </Button>
                    </Space>
                  </>
                )}
              </SystemReadView>
            )
          }
        />
      </div>
      <Drawer
        title="工程已采用"
        open={showAdoptions}
        onClose={() =>
          update({
            panel: undefined,
            adoption: undefined,
            adoptionRevision: undefined,
            adoptionCursor: undefined,
          })
        }
        width={640}
      >
        {selector.projectId ? (
          <>
            <p>当前工程：{currentAdoptionContext?.context.project?.name ?? "工程名称暂不可读"}</p>
            <Space wrap>
              <Button
                disabled={!params.get("adoptBusinessCursor")}
                onClick={() => update({ adoptBusinessCursor: undefined })}
              >
                区段开头
              </Button>
              <Button
                disabled={!currentAdoptionContext?.scopes?.nextCursor}
                onClick={() =>
                  update({ adoptBusinessCursor: currentAdoptionContext?.scopes?.nextCursor })
                }
              >
                下一批区段信息
              </Button>
            </Space>
            <SystemReadView
              title="工程采用列表"
              state={adoptionList.state}
              onRetry={adoptionList.reload}
            >
              {(page) => (
                <>
                  {page?.kind === "adoptions" && (
                    <MaterialAdoptionListPane
                      items={page.items}
                      names={names}
                      scopes={scopeNames}
                      {...(selectedAdoptionId ? { currentId: selectedAdoptionId } : {})}
                      onOpen={(item) => {
                        update({
                          adoption: item.adoptionId,
                          adoptionRevision: String(item.revision),
                        });
                      }}
                      canFirst={!!adoptionCursor}
                      canNext={!!page.nextCursor}
                      onFirst={() => update({ adoptionCursor: undefined })}
                      onNext={() => update({ adoptionCursor: page.nextCursor })}
                    />
                  )}
                </>
              )}
            </SystemReadView>
            {selectedAdoptionId && (
              <section aria-label="采用修订">
                <h3>精确修订</h3>
                <Space wrap>
                  <Input
                    aria-label="采用修订号"
                    value={adoptionRevisionText}
                    onChange={(event) => setAdoptionRevisionText(event.target.value)}
                    placeholder="修订号"
                  />
                  <Button
                    disabled={materialAdoptionRevision(adoptionRevisionText) === undefined}
                    onClick={() =>
                      update({
                        adoptionRevision:
                          materialAdoptionRevision(adoptionRevisionText) === undefined
                            ? undefined
                            : adoptionRevisionText.trim(),
                      })
                    }
                  >
                    读取该修订
                  </Button>
                </Space>
                <SystemReadView
                  title="采用修订"
                  state={
                    selectedAdoptionRevision === undefined
                      ? currentAdoptionRead.state
                      : adoptionDetail.state
                  }
                  onRetry={
                    selectedAdoptionRevision === undefined
                      ? currentAdoptionRead.reload
                      : adoptionDetail.reload
                  }
                >
                  {(value) =>
                    value?.kind === "adoption" && (
                      <MaterialAdoptionSummary
                        adoption={value.adoption}
                        name={names[value.adoption.originalRef.reference.entityId]}
                        scopes={scopeNames}
                        detail
                      />
                    )
                  }
                </SystemReadView>
                {currentAdoption ? (
                  currentAdoption.status === "active" ? (
                    currentAdoption.revision === displayedAdoption?.revision ? (
                      <>
                        <label>
                          撤回理由
                          <Input.TextArea
                            aria-label="撤回采用理由"
                            value={withdrawReason}
                            maxLength={4000}
                            onChange={(event) => setWithdrawReason(event.target.value)}
                          />
                        </label>
                        <span data-library-entry="withdraw-adopt">
                          <ConfirmButton
                            label="撤回采用"
                            tone="danger"
                            scope={projectScope}
                            requiredPermission={{
                              kind: "business",
                              actions: ["submit-rule-and-knowledge-revision"],
                            }}
                            availability={
                              projectScope === undefined
                                ? { kind: "hidden" }
                                : withdrawReason.trim()
                                  ? { kind: "allowed" }
                                  : { kind: "blocked", reasons: [{ code: "reason-required" }] }
                            }
                            intentRevision={JSON.stringify([
                              selector.projectId,
                              currentAdoption.adoptionId,
                              currentAdoption.revision,
                              withdrawReason,
                              tick,
                            ])}
                            createPlan={() => {
                              const command = prepareMaterialAdoptionWithdrawal(
                                selector.projectId!,
                                currentAdoption,
                                withdrawReason,
                              );
                              if (!projectScope) throw new Error("SESSION_REQUIRED");
                              return {
                                confirmationId: `confirm-${command.commandId}`,
                                operationId: "materials.command",
                                scope: projectScope,
                                targets: [
                                  {
                                    kind: "material-adoption" as const,
                                    reference: {
                                      entityId: currentAdoption.adoptionId,
                                      versionId: String(currentAdoption.revision),
                                    },
                                  },
                                  currentAdoption.publicationRef,
                                ],
                                inputVersions: [
                                  {
                                    entityId: currentAdoption.adoptionId,
                                    versionId: String(currentAdoption.revision),
                                  },
                                ],
                                expectedFacts: ["登记撤回采用修订"],
                                summary: {
                                  action: "撤回采用",
                                  target: currentAdoption.adoptionId,
                                  project: selector.projectId!,
                                  impact: withdrawReason,
                                },
                                externalEffects: ["该工程使用此规范的新依据需另行确认"],
                                impact: "standard",
                                commandId: command.commandId,
                                idempotencyKey: command.idempotencyKey,
                                request: command,
                              };
                            }}
                            submit={async ({
                              request,
                            }: CommandConfirmationPlanV1<ProjectMaterialAdoptionCommandV1>) => {
                              const result = await sendMaterialAdoptionCommand(
                                selector.projectId!,
                                request,
                              );
                              return { kind: "reference", resultRef: result.resultRef };
                            }}
                            onSucceeded={(result) => {
                              afterConfirmation.current = () => {
                                if (
                                  result.kind === "reference" &&
                                  result.resultRef.kind === "material-adoption"
                                )
                                  update({
                                    adoptionRevision: result.resultRef.reference.versionId,
                                  });
                                setWithdrawReason("");
                                refresh();
                              };
                            }}
                            onClosed={closeConfirmation}
                          />
                        </span>
                      </>
                    ) : (
                      <Button
                        onClick={() =>
                          update({
                            adoptionRevision: String(currentAdoption!.revision),
                          })
                        }
                      >
                        打开当前修订
                      </Button>
                    )
                  ) : null
                ) : null}
              </section>
            )}
          </>
        ) : (
          <Empty description="请先选择工程" />
        )}
      </Drawer>
      <Drawer
        title={recovery ? "恢复原批次上传" : "导入公共资料"}
        open={!!scope && showUpload}
        onClose={() => setShowUpload(false)}
        width={560}
      >
        <ul>
          {files.map((file, index) => (
            <li key={index}>
              {file.name} · {file.size} 字节
            </li>
          ))}
        </ul>
        <ConfirmButton
          label="确认导入"
          scope={scope}
          requiredPermission={{ kind: "business", actions: ["manage-system"] }}
          availability={scope && files.length ? { kind: "allowed" } : { kind: "hidden" }}
          intentRevision={JSON.stringify([
            category,
            files.map((file) => [file.name, file.size]),
            recovery?.batchId,
            recovery?.pairs.map((pair) => pair.itemId),
          ])}
          createPlan={() => {
            const prepared = recovery
              ? preparePublicRecovery(recovery.batchId, recovery.pairs)
              : preparePublicImport(files, category);
            return plan(prepared, prepared.commands[0]!, "导入公共资料并安排技术解析");
          }}
          submit={async ({ request }) => {
            await uploadPublicImport(request, () => refresh());
            return { kind: "command-result", result: { kind: "batch" } };
          }}
          onSucceeded={() => {
            afterConfirmation.current = () => {
              setShowUpload(false);
              setFiles([]);
              setRecovery(undefined);
              update({ section: "imports" });
              refresh();
            };
          }}
          onClosed={closeConfirmation}
        />
      </Drawer>
      <Drawer title="解析历史" open={showHistory} onClose={() => setShowHistory(false)}>
        <SystemReadView title="解析历史" state={history.state} onRetry={history.reload}>
          {(value) =>
            value?.kind === "parses" && (
              <>
                <ul>
                  {value.items.map((parse) => (
                    <li
                      key={`${parse.parseResultRef.reference.entityId}/${parse.parseResultRef.reference.versionId}`}
                    >
                      <Button
                        disabled={parse.status !== "succeeded"}
                        onClick={() => {
                          update({
                            parse: parse.parseResultRef.reference.entityId,
                            parseVersion: parse.parseResultRef.reference.versionId,
                            contentCursor: undefined,
                            table: undefined,
                            row: undefined,
                            segment: undefined,
                          });
                          setShowHistory(false);
                        }}
                      >
                        {parse.requestedAt} · {statusLabel(parse.status)}
                      </Button>
                    </li>
                  ))}
                </ul>
                <Button
                  disabled={!historyCursor}
                  onClick={() => update({ historyCursor: undefined })}
                >
                  回到开头
                </Button>
                <Button
                  disabled={!value.nextCursor}
                  onClick={() => update({ historyCursor: value.nextCursor })}
                >
                  下一批解析
                </Button>
              </>
            )
          }
        </SystemReadView>
      </Drawer>
      <Modal
        title="已选资料"
        open={showSelection}
        footer={null}
        onCancel={() => setShowSelection(false)}
      >
        <ul>
          {selected.map((key) => (
            <li key={key}>
              {items.find((entry) => entry.item.materialId === key)?.metadata.name ?? key}
              <Button onClick={() => setSelected(selected.filter((value) => value !== key))}>
                移除
              </Button>
            </li>
          ))}
        </ul>
      </Modal>
      <Modal
        title="资料信息"
        open={showMetadata}
        footer={null}
        onCancel={() => setShowMetadata(false)}
      >
        <label>
          名称
          <Input
            value={metadata.name}
            readOnly={!scope}
            onChange={(event) => setMetadata({ ...metadata, name: event.target.value })}
          />
        </label>
        <label>
          文档类型
          <Select
            value={metadata.documentType}
            disabled={!scope}
            options={documentTypeOptions(metadata.documentType)}
            onChange={(documentType) => setMetadata({ ...metadata, documentType })}
          />
        </label>
        {material &&
          action(
            "revise-metadata",
            "保存资料信息",
            () => ({
              kind: "material",
              command: prepareMaterialCommand({
                kind: "revise-metadata",
                materialId: material.item.materialId,
                expectedRevision: material.item.revision,
                metadata: MaterialMetadataInputV1Schema.parse(metadata),
              }),
            }),
            !MaterialMetadataInputV1Schema.safeParse(metadata).success,
          )}
        {scope &&
          material?.currentParse?.status === "succeeded" &&
          material.publication?.status !== "published" && (
            <>
              <label>
                可见范围
                <Select
                  aria-label="资料可见范围"
                  style={{ width: "100%" }}
                  value={visibility.kind}
                  options={[
                    { value: "library-shared", label: "库内共享" },
                    { value: "specified", label: "指定账号" },
                  ]}
                  onChange={(kind: MaterialVisibilityV1["kind"]) =>
                    setVisibility(kind === "library-shared" ? { kind } : { kind, accountIds: [] })
                  }
                />
              </label>
              {visibility.kind === "specified" && (
                <label>
                  账号标识
                  <Select
                    mode="tags"
                    aria-label="可见账号标识"
                    style={{ width: "100%" }}
                    value={visibility.accountIds}
                    tokenSeparators={[",", "，", " "]}
                    maxCount={1000}
                    onChange={(accountIds: string[]) =>
                      setVisibility({ kind: "specified", accountIds })
                    }
                  />
                </label>
              )}
              <label>
                发布理由
                <Input.TextArea
                  value={reason}
                  maxLength={4000}
                  onChange={(event) => setReason(event.target.value)}
                />
              </label>
              {action(
                "publish",
                "确认发布",
                () => ({
                  kind: "material",
                  command: prepareMaterialCommand({
                    kind: "publish",
                    reason,
                    materialId: material.item.materialId,
                    expectedRevision: material.item.revision,
                    originalRef: material.original.originalRef,
                    parseResultRef: material.currentParse!.parseResultRef,
                    visibility: MaterialVisibilityV1Schema.parse(visibility),
                  }),
                }),
                !reason.trim() || !MaterialVisibilityV1Schema.safeParse(visibility).success,
              )}
            </>
          )}
        {scope && material?.publication?.status === "published" && (
          <>
            <label>
              撤回理由
              <Input.TextArea value={reason} onChange={(event) => setReason(event.target.value)} />
            </label>
            {action(
              "withdraw-publish",
              "撤回发布",
              () => ({
                kind: "material",
                command: prepareMaterialCommand({
                  kind: "withdraw",
                  materialId: material.item.materialId,
                  expectedRevision: material.item.revision,
                  publicationRef: material.publication!.publicationRef,
                  reason,
                }),
              }),
              !reason.trim(),
            )}
          </>
        )}
      </Modal>
      <Modal
        title="采用到当前工程"
        open={showAdoption}
        footer={null}
        onCancel={() => setShowAdoption(false)}
      >
        <p>当前工程：{currentAdoptionContext?.context.project?.name ?? "工程名称暂不可读"}</p>
        <SystemReadView
          title="区段信息"
          state={adoptionContext.state}
          onRetry={adoptionContext.reload}
        >
          {(value) => (
            <Space wrap>
              <Button
                disabled={!params.get("adoptBusinessCursor")}
                onClick={() => update({ adoptBusinessCursor: undefined })}
              >
                区段开头
              </Button>
              <Button
                disabled={!value?.scopes?.nextCursor}
                onClick={() => update({ adoptBusinessCursor: value?.scopes?.nextCursor })}
              >
                下一批区段信息
              </Button>
            </Space>
          )}
        </SystemReadView>
        <SystemReadView title="工程范围" state={spatial.state} onRetry={spatial.reload}>
          {(value) => (
            <>
              <Select
                mode="multiple"
                aria-label="采用范围"
                style={{ width: "100%" }}
                value={scopeIds}
                onChange={(ids: string[]) => {
                  setScopeIds(ids);
                  setAdoptionScopes((previous) => [
                    ...previous.filter((item) => ids.includes(item.reference.entityId)),
                    ...(value?.items ?? [])
                      .filter(
                        (item) =>
                          ids.includes(item.scopeRef.entityId) &&
                          !previous.some(
                            (chosen) => chosen.reference.entityId === item.scopeRef.entityId,
                          ) &&
                          !!scopeNames[item.scopeRef.entityId],
                      )
                      .map((item) => ({
                        reference: item.scopeRef,
                        label: scopeNames[item.scopeRef.entityId]!,
                      })),
                  ]);
                }}
                options={[
                  ...adoptionScopes
                    .filter(
                      (chosen) =>
                        !value?.items.some(
                          (item) => item.scopeRef.entityId === chosen.reference.entityId,
                        ),
                    )
                    .map((chosen) => ({
                      value: chosen.reference.entityId,
                      label: chosen.label,
                      disabled: false,
                    })),
                  ...(value?.items.map((item) => ({
                    value: item.scopeRef.entityId,
                    label:
                      scopeNames[item.scopeRef.entityId] ?? "区段信息暂不可读，请读取对应区段信息",
                    disabled: !scopeNames[item.scopeRef.entityId],
                  })) ?? []),
                ]}
              />
              <Space wrap>
                <Button
                  disabled={!params.get("adoptScopeCursor")}
                  onClick={() => update({ adoptScopeCursor: undefined })}
                >
                  授权范围开头
                </Button>
                <Button
                  disabled={!value?.nextCursor}
                  onClick={() => update({ adoptScopeCursor: value?.nextCursor })}
                >
                  下一批授权范围
                </Button>
              </Space>
              {selector.projectId && material?.publication?.status === "published" && (
                <span data-library-entry="confirm-adopt">
                  <ConfirmButton
                    label="确认采用"
                    scope={projectScope}
                    requiredPermission={{
                      kind: "business",
                      actions: ["submit-rule-and-knowledge-revision"],
                    }}
                    availability={
                      projectScope === undefined
                        ? { kind: "hidden" }
                        : scopeIds.length && adoptionScopes.length === scopeIds.length
                          ? { kind: "allowed" }
                          : { kind: "blocked", reasons: [{ code: "scope-required" }] }
                    }
                    intentRevision={JSON.stringify([
                      selector.projectId,
                      material.publication.publicationRef,
                      scopeIds,
                      adoptionScopes,
                    ])}
                    createPlan={() => {
                      const command = prepareMaterialAdoptionCommand(selector.projectId!, {
                        kind: "adopt",
                        adoptionId: `adoption-${randomId()}`,
                        expectedRevision: 0,
                        publicationRef: material.publication!.publicationRef,
                        spatialScopeRefs: adoptionScopes.map((item) =>
                          SpatialScopeRefV1Schema.parse({
                            kind: "spatial-scope",
                            reference: item.reference,
                          }),
                        ),
                        validFrom: new Date().toISOString(),
                      });
                      return {
                        ...plan(command, command, "采用公共资料", projectScope),
                        summary: {
                          action: "采用公共资料",
                          target: material.metadata.name,
                          impact: `${currentAdoptionContext?.context.project?.name ?? "当前工程"} · ${adoptionScopes.map((item) => item.label).join("、")}`,
                        },
                      };
                    }}
                    submit={async ({
                      request,
                    }: CommandConfirmationPlanV1<ProjectMaterialAdoptionCommandV1>) => {
                      const result = await sendMaterialAdoptionCommand(
                        selector.projectId!,
                        request,
                      );
                      return { kind: "reference", resultRef: result.resultRef };
                    }}
                    onSucceeded={() => {
                      afterConfirmation.current = () => {
                        setShowAdoption(false);
                        refresh();
                      };
                    }}
                    onClosed={closeConfirmation}
                  />
                </span>
              )}
              {material?.publication?.status !== "published" && <p>请先确认发布资料。</p>}
            </>
          )}
        </SystemReadView>
      </Modal>
      <Modal title="重新解析" open={!!intent} footer={null} onCancel={() => setIntent(undefined)}>
        {intent && action("reparse-confirm", "确认重新解析", () => intent)}
      </Modal>
    </section>
  );
}

// ------------------------------------------------------------------ 工程资料库分区

/** 工程资料目录项的稳定键：精确来源版本引用，不做「最新」查找。 */
const engineeringSourceKeyV1 = (ref: {
  readonly reference: { readonly entityId: string; readonly versionId: string };
}): string => `${ref.reference.entityId}@${ref.reference.versionId}`;

/** 工程资料目录项：名称、真实版本与解析状态原样呈现。 */
const engineeringLibraryItemsV1 = (
  items: readonly SourceDocumentLibraryItemV1[],
): readonly DocumentLibraryItemViewV1[] =>
  items.map((entry) => ({
    key: engineeringSourceKeyV1(entry.sourceVersionRef),
    name: entry.name,
    ...(entry.fileName === undefined ? {} : { fileName: entry.fileName }),
    detail: `${entry.fileName ?? entry.category} · 版本 ${entry.versionSequence}`,
    status: (
      <Tag>
        {entry.parseStatus === "parsed"
          ? "已解析"
          : entry.parseStatus === "failed"
            ? "解析失败"
            : "未解析"}
      </Tag>
    ),
  }));

/**
 * 工程资料库分区：只读当前工程已登记资料。
 *
 * 未选择工程时停在真实空态与引导，不发请求，也不读取其它工程或公共资料；
 * 选中资料进入既有 `/projects/documents/:docId` 深链，工程资料工作区行为不变。
 */
function EngineeringLibraryPartition() {
  const projectPath = useProjectPath();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const search = params.get("docSearch") ?? "";
  const cursor = params.get("docCursor") ?? undefined;
  const library = usePageQuery(
    (projectId, signal) =>
      readSourceDocument(
        projectId,
        {
          kind: "library",
          search: search || undefined,
          status: "all",
          ...(cursor === undefined ? {} : { cursor }),
        },
        signal,
      ),
    [search, cursor],
  );
  const value = library.state.kind === "ready" ? library.state.value : undefined;
  const items = value !== undefined && value.kind === "library" ? value.items : [];
  const nextCursor = value !== undefined && value.kind === "library" ? value.nextCursor : undefined;
  const update = (changes: Record<string, string | undefined>) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      for (const [key, nextValue] of Object.entries(changes)) {
        if (nextValue === undefined) next.delete(key);
        else next.set(key, nextValue);
      }
      return next;
    });
  return (
    <section className="dw-workspace" data-library-partition="engineering">
      <header className="dw-toolbar">
        <h1>资料库</h1>
        <Space wrap>
          <PartitionSwitch partition="engineering" />
          <Input.Search
            aria-label="搜索工程资料"
            value={search}
            onChange={(event) => update({ docSearch: event.target.value, docCursor: undefined })}
          />
        </Space>
        <Space wrap>
          <Button onClick={library.retry}>刷新</Button>
        </Space>
      </header>
      <div className="dw-body">
        <aside className="dw-library" aria-label="工程资料导航">
          <PageStateView state={library.state} title="工程资料列表" onRetry={library.retry}>
            {() => (
              <DocumentLibraryPane
                items={engineeringLibraryItemsV1(items)}
                selectedKeys={[]}
                selectedCount={0}
                selectable={false}
                onOpen={(key) => {
                  const target = items.find(
                    (entry) => engineeringSourceKeyV1(entry.sourceVersionRef) === key,
                  );
                  if (target === undefined) return;
                  const reference = target.sourceVersionRef.reference;
                  navigate(
                    projectPath(
                      `/projects/documents/${encodeURIComponent(reference.entityId)}?version=${encodeURIComponent(reference.versionId)}`,
                    ),
                  );
                }}
                onToggle={() => undefined}
                onTogglePage={() => undefined}
                onShowSelection={() => undefined}
                emptyDescription={search ? "没有匹配的资料" : "暂无资料"}
                canFirst={cursor !== undefined}
                canNext={nextCursor !== undefined}
                onFirst={() => update({ docCursor: undefined })}
                onNext={() => update({ docCursor: nextCursor })}
              />
            )}
          </PageStateView>
        </aside>
        <DocumentReaderPane
          selected={false}
          title="工程资料"
          view="original"
          onViewChange={() => undefined}
          original={null}
          parsed={null}
          welcome={
            <div className="dw-welcome">
              <h2>选择工程资料</h2>
              <p>选中后进入工程资料工作区查看原件与解析结果。</p>
            </div>
          }
        />
      </div>
    </section>
  );
}
