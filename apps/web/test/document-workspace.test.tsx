import { ViewModeProvider } from "../src/app/viewMode.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import type { SourceImportItemV1 } from "@riskflow/contracts/engineering-workspace";

import { C09HttpError } from "../src/api/http.js";
import { CommandConfirmationDialog } from "../src/shared/CommandConfirmationDialog.js";
import type { ConfirmationStateV1 } from "../src/shared/confirmation.js";
import { readSourceIngestionOriginal } from "../src/api/sourceIngestion";
import { importFailureMessage } from "../src/api/sourceUpload";
import {
  collectMissingMaterialsV1,
  documentWorkspaceParams,
  matchRecoveryFiles,
  mergeMetadata,
  prepareNewImport,
  prepareRecoveryImport,
  readerPagesReducer,
  registrationConfirmationFactsV1,
  sourceRegistrationModeV1,
  uploadStagedFiles,
  withDocumentFileName,
} from "../src/pages/DocumentWorkspace";
import {
  filterComparableMonitoringSeriesV1,
  monitoringScopeCaliberV1,
} from "../src/pages/MonitoringDetailPage";
import { projectIngestionNavigationItemsV1 } from "../src/pages/project/projectNavigation";
import { cleaningTaskActionStateV1 } from "../src/pages/project/SourceProcessingActions";
import { documentTypeOptions } from "../src/pages/SourceIngestionReview";
import { DocumentLibraryPane } from "../src/pages/documents/DocumentLibraryPane";
import { DocumentReaderPane } from "../src/pages/documents/DocumentReaderPane";
import MaterialLibraryPage, {
  MaterialAdoptionListPane,
  MaterialAdoptionSummary,
  materialAdoptionRevision,
  materialSelectionAfterPage,
  prepareMaterialAdoptionWithdrawal,
} from "../src/pages/MaterialLibraryPage";
import { MemoryRouter } from "react-router-dom";
import { EngineeringProvider, engineeringContextValueFrom } from "../src/api/engineering.js";
import { SessionProvider, type SessionContextValue } from "../src/api/session.js";
import type { ProjectMaterialAdoptionV1 } from "@riskflow/contracts/materials";

const item = (
  itemId: string,
  fileName: string,
  byteLength: number,
  overrides: Partial<SourceImportItemV1> = {},
): SourceImportItemV1 => ({
  itemId,
  fileName,
  mediaType: "text/plain",
  byteLength,
  metadata: {},
  status: "draft",
  uploaded: false,
  ...overrides,
});

afterEach(() => vi.restoreAllMocks());

const originalPage = (value: {
  readonly byteLength: number;
  readonly contentBase64: string;
  readonly nextOffset?: number;
}): Response =>
  new Response(
    JSON.stringify({
      kind: "succeeded",
      result: {
        kind: "source-original",
        fileName: "监测记录.txt",
        mediaType: "text/plain",
        ...value,
      },
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );

describe("工程资料工作区局部交互", () => {
  it("已有解析结果直接登记，确认摘要列出类型、交付时间和覆盖区段", () => {
    const parsed = item("item-parsed", "编制依据.docx", 8, { parseStatus: "succeeded" });
    expect(sourceRegistrationModeV1([parsed])).toEqual({
      label: "登记为工程资料",
      parse: false,
    });
    expect(sourceRegistrationModeV1([item("item-new", "施工日志.docx", 8)])).toEqual({
      label: "登记并解析",
      parse: true,
    });

    expect(
      registrationConfirmationFactsV1([
        {
          fileName: "编制依据.docx",
          documentTypeLabel: "施工组织设计",
          deliveredAtLabel: "2026-12-15 09:30",
          scopeLabel: "始发段",
        },
      ]),
    ).toEqual([
      "资料：编制依据.docx",
      "资料类型：施工组织设计",
      "交付时间：2026-12-15 09:30",
      "覆盖区段：始发段",
    ]);
  });

  it("只有已完成清洗任务给出完成入口，失败任务允许重新发起", () => {
    expect(cleaningTaskActionStateV1("completed")).toMatchObject({
      canComplete: true,
      canRestart: false,
    });
    expect(cleaningTaskActionStateV1("failed")).toMatchObject({
      canComplete: false,
      canRestart: true,
    });
    expect(cleaningTaskActionStateV1("running")).toMatchObject({
      canComplete: false,
      canRestart: false,
    });
  });

  it.each(["登记", "解析"] as const)("导入失败说明%s环节和恢复办法，不显示内部错误码", (stage) => {
    const message = importFailureMessage("TERMINAL_FAILURE", stage);
    expect(message).toContain(stage);
    expect(message).toContain("重试");
    expect(message).not.toContain("TERMINAL_FAILURE");
    expect(importFailureMessage("AUTHORIZATION_DENIED", stage)).toContain("权限");
  });

  it("共享摘要确认明示完整拟共享正文，取消时不提交命令", () => {
    const sharedText = "脱敏后的工程规则摘要全文\n第二段正文";
    const state: ConfirmationStateV1<{ kind: "share-derived" }> = {
      kind: "reviewing",
      plan: {
        confirmationId: "confirm-share-summary",
        operationId: "materials.command",
        scope: {
          kind: "project",
          projectId: "project-1",
          contextRevision: 1,
          sessionRef: { entityId: "session-1", versionId: "v1" },
        },
        targets: [
          { kind: "content-artifact", reference: { entityId: "candidate-1", versionId: "v1" } },
        ],
        inputVersions: [{ entityId: "release-1", versionId: "v1" }],
        expectedFacts: [`拟共享全文：\n${sharedText}`],
        externalEffects: ["登记独立公共资料草稿"],
        impact: "standard",
        commandId: "command-share-summary",
        idempotencyKey: "share-summary-key",
        request: { kind: "share-derived" },
      },
      acknowledged: false,
    };
    const submit = vi.fn();
    const html = renderToStaticMarkup(
      <CommandConfirmationDialog
        state={state}
        availability={{ kind: "allowed" }}
        requiredPermission={{
          kind: "business",
          actions: ["submit-rule-and-knowledge-revision"],
        }}
        onConfirm={submit}
        onCancel={() => undefined}
      />,
    );

    expect(html).toContain("脱敏后的工程规则摘要全文");
    expect(html).toContain("第二段正文");
    expect(html).toContain("登记独立公共资料草稿");
    expect(submit).not.toHaveBeenCalled();
  });

  it("打开导入确认时冻结批次和项目标识，未提交不发出写入", () => {
    const fetch = vi.spyOn(globalThis, "fetch");
    const files = [new File(["abc"], "a.txt")];
    const prepared = prepareNewImport("project-1", files, {
      batchId: "frozen-batch",
      itemIds: ["frozen-item"],
    });

    const create = prepared.commands[0];
    const stage = prepared.commands[1];
    expect(create?.payload).toMatchObject({
      kind: "create-batch",
      batchId: "frozen-batch",
      files: [{ itemId: "frozen-item", fileName: "a.txt", byteLength: 3 }],
    });
    expect(stage?.payload).toMatchObject({
      kind: "stage-file",
      batchId: "frozen-batch",
      itemId: "frozen-item",
      contentBase64: "AAAA",
    });
    expect(prepared.files).toEqual(files);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("单个上传失败后同一 worker 继续处理余项", async () => {
    const files = [new File(["a"], "a.txt"), new File(["b"], "b.txt"), new File(["c"], "c.txt")];
    const prepared = prepareNewImport("project-1", files, {
      batchId: "batch-1",
      itemIds: ["item-a", "item-b", "item-c"],
    });
    const stage = prepared.commands.filter((command) => command.payload.kind === "stage-file");
    const sent: string[] = [];
    const failed = await uploadStagedFiles(
      stage,
      prepared.files ?? [],
      async (command) => {
        if (command.payload.kind !== "stage-file") throw new Error("EXPECTED_STAGE");
        sent.push(command.payload.itemId);
        if (command.payload.itemId === "item-b") throw new Error("UPLOAD_FAILED");
      },
      async () => "YQ==",
    );

    expect(failed).toEqual(["item-b"]);
    expect(new Set(sent)).toEqual(new Set(["item-a", "item-b", "item-c"]));
  });

  it("同名同大小的原文件恢复原批次项身份", () => {
    const items = [
      item("item-a", "a.txt", 3),
      item("item-b", "b.txt", 5),
      item("already", "a.txt", 3, { uploaded: true }),
    ];
    const files = [new File(["abc"], "a.txt"), new File(["12345"], "b.txt")];
    const match = matchRecoveryFiles(items, files);

    expect(match.pairs.map((pair) => pair.itemId)).toEqual(["item-a", "item-b"]);
    expect(match.unmatchedFiles).toEqual([]);
    const prepared = prepareRecoveryImport("project-1", "batch-1", match.pairs);
    expect(
      prepared.commands.map((command) =>
        command.payload.kind === "stage-file" ? command.payload.itemId : undefined,
      ),
    ).toEqual(["item-a", "item-b"]);

    const wrong = matchRecoveryFiles([item("item-a", "a.txt", 3)], [new File(["abcd"], "a.txt")]);
    expect(wrong.pairs).toEqual([]);
    expect(wrong.unmatchedFiles).toHaveLength(1);
  });

  it("原件与解析结果分页互不影响，翻页清除各自表格偏移", () => {
    const original = { cursor: "original-1", table: { tableId: "t1", rowOffset: 50 } };
    const parsed = { cursor: "parsed-1" };
    let pages = readerPagesReducer(
      { original, parsed },
      { type: "next", reader: "parsed", cursor: "parsed-2" },
    );
    expect(pages.original).toEqual(original);
    expect(pages.parsed).toEqual({ cursor: "parsed-2" });

    pages = readerPagesReducer(pages, {
      type: "table",
      reader: "original",
      tableId: "t1",
      rowOffset: 100,
    });
    expect(pages.parsed).toEqual({ cursor: "parsed-2" });
    expect(pages.original).toEqual({
      cursor: "original-1",
      table: { tableId: "t1", rowOffset: 100 },
    });

    pages = readerPagesReducer(pages, { type: "next", reader: "original", cursor: "original-2" });
    expect(pages.original).toEqual({ cursor: "original-2" });
    expect(pages.parsed).toEqual({ cursor: "parsed-2" });
  });

  it("公共字段留空不覆盖原值", () => {
    const merged = mergeMetadata(
      {
        name: "施工日志",
        documentType: "log",
        category: "engineering-document",
      },
      { name: "", category: "monitoring-report" },
    );
    expect(merged).toMatchObject({
      name: "施工日志",
      documentType: "log",
      category: "monitoring-report",
    });
  });

  it("资料名称缺省时回退原文件名，固定分类保留旧值但不再扩展选项", () => {
    expect(withDocumentFileName({}, "监测记录.xlsx")).toEqual({ name: "监测记录.xlsx" });
    expect(withDocumentFileName({ name: "现场记录" }, "监测记录.xlsx")).toEqual({
      name: "现场记录",
    });

    const current = documentTypeOptions("旧版自由类型");
    expect(current[0]).toEqual({
      value: "旧版自由类型",
      label: "旧版自由类型（历史值）",
      disabled: true,
    });
    expect(current.filter((entry) => !entry.disabled).map((entry) => entry.value)).not.toContain(
      "旧版自由类型",
    );
  });

  it("资料目录与详情共用导航状态并保留监测返回目标", () => {
    const query = documentWorkspaceParams({
      search: "监测",
      filter: "parsed",
      section: "drafts",
      importCursor: "cursor-1",
      returnTarget: "monitoring-import",
    });
    expect(query.get("return")).toBe("monitoring-import");
    expect(query.get("section")).toBe("drafts");
    expect(query.get("importCursor")).toBe("cursor-1");
    expect(query.get("search")).toBe("监测");

    const plain = documentWorkspaceParams({
      search: "",
      filter: "all",
      section: "library",
    });
    expect(plain.toString()).toBe("");
  });

  it("原件按 nextOffset 严格前进地读取并合成完整字节", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (_input, init) => {
      const body = JSON.parse(String(init?.body)) as {
        readonly payload: { readonly offset?: number };
      };
      return (body.payload.offset ?? 0) === 0
        ? originalPage({ byteLength: 6, contentBase64: "YWJj", nextOffset: 3 })
        : originalPage({ byteLength: 6, contentBase64: "ZGVm" });
    });

    const original = await readSourceIngestionOriginal("project-1", "workspace-1", "source-1");

    expect(await original.blob.text()).toBe("abcdef");
    expect(original.fileName).toBe("监测记录.txt");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("偏移不前进或页数超限时拒绝返回不完整原件", async () => {
    const stalled = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () =>
        originalPage({ byteLength: 6, contentBase64: "YWJj", nextOffset: 0 }),
      );
    await expect(
      readSourceIngestionOriginal("project-1", "workspace-1", "source-1"),
    ).rejects.toBeInstanceOf(C09HttpError);
    expect(stalled).toHaveBeenCalledTimes(1);

    stalled.mockClear();
    stalled.mockImplementation(async (_input, init) => {
      const body = JSON.parse(String(init?.body)) as {
        readonly payload: { readonly offset?: number };
      };
      const offset = body.payload.offset ?? 0;
      return originalPage({
        byteLength: 100,
        contentBase64: "YQ==",
        nextOffset: offset + 1,
      });
    });
    await expect(
      readSourceIngestionOriginal("project-1", "workspace-1", "source-1"),
    ).rejects.toBeInstanceOf(C09HttpError);
    expect(stalled).toHaveBeenCalledTimes(40);
  });
});

describe("资料列表与阅读器接缝", () => {
  it("列表只呈现传入项与分页选择状态", () => {
    const markup = renderToStaticMarkup(
      <DocumentLibraryPane
        items={[
          {
            key: "doc@2",
            name: "监测记录",
            fileName: "monitor.xlsx",
            detail: "monitor.xlsx · 版本 2",
            status: <span>已解析</span>,
          },
          {
            key: "doc@3",
            name: "施工日志",
            detail: "日志 · 版本 3",
            status: <span>未解析</span>,
          },
        ]}
        currentKey="doc@2"
        selectedKeys={["doc@2"]}
        selectedCount={1}
        onOpen={() => undefined}
        onToggle={() => undefined}
        onTogglePage={() => undefined}
        onShowSelection={() => undefined}
        emptyDescription="暂无资料"
        canFirst
        canNext={false}
        onFirst={() => undefined}
        onNext={() => undefined}
      />,
    );
    expect(markup).toContain("XLSX");
    expect(markup).toContain("monitor.xlsx · 版本 2");
    expect(markup).toContain("1 项已选");
    expect(markup).toContain("dw-current");
    expect(markup).toContain("已解析");
    expect(markup).toContain("未解析");
  });

  it("无选择时呈现欢迎语，选择后按视图组合原件与解析区", () => {
    const welcome = renderToStaticMarkup(
      <DocumentReaderPane
        selected={false}
        title="标题"
        view="original"
        onViewChange={() => undefined}
        original={null}
        parsed={null}
      />,
    );
    expect(welcome).toContain("选择资料开始阅读");

    const compare = renderToStaticMarkup(
      <DocumentReaderPane
        selected
        title="监测记录"
        metadata={<span>版本 2</span>}
        actions={<button type="button">返回目录</button>}
        view="compare"
        onViewChange={() => undefined}
        original={<p>原件正文</p>}
        parsed={<p>解析正文</p>}
      />,
    );
    expect(compare).toContain("监测记录");
    expect(compare).toContain("版本 2");
    expect(compare).toContain("dw-compare");
    expect(compare).toContain("原件正文");
    expect(compare).toContain("解析正文");

    const parsedOnly = renderToStaticMarkup(
      <DocumentReaderPane
        selected
        title="监测记录"
        view="parsed"
        onViewChange={() => undefined}
        original={<p>原件正文</p>}
        parsed={<p>解析正文</p>}
      />,
    );
    expect(parsedOnly).not.toContain("原件正文");
    expect(parsedOnly).toContain("解析正文");
  });
});

describe("工程采用读取、历史与撤回", () => {
  const adoption = (revision: number, status: "active" | "withdrawn" = "active") =>
    ({
      adoptionId: "adoption-1",
      revision,
      projectId: "project-1",
      spatialScopeRefs: [
        { kind: "spatial-scope", reference: { entityId: "scope-1", versionId: "v1" } },
      ],
      originalRef: {
        kind: "material-original",
        reference: { entityId: "material-1", versionId: "v1" },
      },
      publicationRef: {
        kind: "knowledge-release",
        reference: { entityId: "release-1", versionId: "v2" },
      },
      status,
      validFrom: "2026-01-01T00:00:00.000Z",
      audit: {
        actorId: "account-1",
        action: status === "active" ? "materials.adopt-standard" : "materials.withdraw-standard",
        recordedAt: "2026-01-01T00:00:00.000Z",
        ...(status === "withdrawn" ? { reason: "规范换版" } : {}),
      },
    }) satisfies ProjectMaterialAdoptionV1;

  it("撤回固定当前采用的标识、实际修订与理由", () => {
    const command = prepareMaterialAdoptionWithdrawal("project-1", adoption(3), "停止采用");
    expect(command.action).toEqual({
      kind: "withdraw",
      adoptionId: "adoption-1",
      expectedRevision: 3,
      reason: "停止采用",
    });
    expect(command).not.toHaveProperty("projectId");
  });

  it("修订号只接受正整数，不用非法值回落当前修订", () => {
    expect(materialAdoptionRevision("2")).toBe(2);
    expect(materialAdoptionRevision(" 12 ")).toBe(12);
    for (const value of [undefined, null, "", "0", "-1", "1.5", "abc"])
      expect(materialAdoptionRevision(value)).toBeUndefined();
  });

  it("跨页选择只增删本页资料，其他页引用保持", () => {
    expect(materialSelectionAfterPage(["page-a", "page-b"], ["page-b", "page-c"], true)).toEqual([
      "page-a",
      "page-b",
      "page-c",
    ]);
    expect(materialSelectionAfterPage(["page-a", "page-b"], ["page-b"], false)).toEqual(["page-a"]);
    expect(materialSelectionAfterPage(["foreign"], ["page-b"], false)).toEqual(["foreign"]);
    expect(materialSelectionAfterPage(["page-a", "page-a"], ["page-a"], true)).toEqual(["page-a"]);
  });

  it("采用列表呈现实际范围、状态与精确发布版及其分页", () => {
    const markup = renderToStaticMarkup(
      <MaterialAdoptionListPane
        items={[adoption(2), adoption(1, "withdrawn")]}
        currentId="adoption-1"
        onOpen={() => undefined}
        canFirst
        canNext
        names={{ "material-1": "合成施工规范" }}
        scopes={{ "scope-1": "盾构区段 · 东工点 · 0–100 米" }}
        onFirst={() => undefined}
        onNext={() => undefined}
      />,
    );
    expect(markup).toContain("合成施工规范");
    expect(markup).toContain("盾构区段");
    expect(markup).not.toContain("release-1");
    expect(markup).not.toContain("scope-1@v1");
    expect(markup).toContain("生效");
    expect(markup).toContain("已撤回");
    expect(markup).toContain("下一批");

    const empty = renderToStaticMarkup(
      <MaterialAdoptionListPane
        items={[]}
        onOpen={() => undefined}
        canFirst={false}
        canNext={false}
        onFirst={() => undefined}
        onNext={() => undefined}
      />,
    );
    expect(empty).toContain("当前工程尚未采用公共资料");
  });

  it("采用详情区分当前标签与历史缺项，精确引用仍在追溯详情", () => {
    const markup = renderToStaticMarkup(
      <ViewModeProvider accountId="manager" projectAdministrator>
        <MaterialAdoptionSummary
          adoption={adoption(2)}
          name="现行施工规范"
          scopes={{ "scope-1": "东区段" }}
          detail
        />
      </ViewModeProvider>,
    );
    expect(markup).toContain("现行施工规范");
    expect(markup).toContain("东区段");
    expect(markup).toContain("<details");
    expect(markup).toContain("release-1@v2");
    expect(markup).toContain("历史名称未记录");
  });
});

describe("资料库分区", () => {
  const metadata = {
    schemaVersion: "1" as const,
    sessionRef: { entityId: "session-1", versionId: "v1" },
    accountRef: { entityId: "account-1", versionId: "v1" },
    passwordChangeRequired: false,
    restricted: false,
    expiresAt: "2026-01-01T00:00:00.000Z",
  };

  const librarySession: SessionContextValue = {
    state: { kind: "authenticated", metadata },
    login: async () => false,
    changePassword: async () => false,
    logout: async () => false,
    retryRestore: () => undefined,
    metadata,
  };

  /** 资料库承载的统一渲染：路由、工程上下文与会话按生产接线给出。 */
  const renderLibrary = (search: string, projectId: string | null): string =>
    renderToStaticMarkup(
      <MemoryRouter
        initialEntries={[`${projectId ? "/scope/adoption" : "/ops/materials"}${search}`]}
      >
        <SessionProvider value={librarySession}>
          <EngineeringProvider
            value={engineeringContextValueFrom(
              { revision: 1, projectId, spatialScopeRef: null, processNodeId: null },
              () => undefined,
            )}
          >
            <MaterialLibraryPage />
          </EngineeringProvider>
        </SessionProvider>
      </MemoryRouter>,
    );

  const hookValues = (html: string, hook: string): string[] =>
    (html.match(new RegExp(hook + '="([^"]*)"', "g")) ?? []).map((match) =>
      match.slice(hook.length + 2, -1),
    );

  it("公共资料库分区只读呈现：没有维护资格时不渲染任何写入口", () => {
    const html = renderLibrary("", null);
    expect(html).toContain('data-library-partition="public"');
    expect(hookValues(html, "data-library-entry")).toEqual([]);
  });

  it("工程采用不能通过分区参数进入维护模式", () => {
    const html = renderLibrary("?partition=engineering&section=imports", "project-1");
    expect(html).toContain('data-library-partition="public"');
    expect(hookValues(html, "data-library-entry")).toEqual([]);
  });
});

describe("S2 资料缺项只读汇总、监测口径与受权绑定导航", () => {
  it("只读汇总当前工程上下文已登记的缺项，并按当前范围收窄去重", () => {
    const spatialScopes = [
      {
        spatialScopeRef: {
          kind: "spatial-scope",
          reference: { entityId: "scope-1", versionId: "1" },
        },
        name: "区间一",
        processes: [
          {
            processRef: {
              kind: "engineering-process",
              reference: { entityId: "proc-1", versionId: "1" },
            },
            name: "盾构掘进",
            status: "active" as const,
            ownership: "project" as const,
            missingMaterials: ["地质补充勘察报告", "地质补充勘察报告"],
          },
          {
            processRef: {
              kind: "engineering-process",
              reference: { entityId: "proc-2", versionId: "1" },
            },
            name: "管片拼装",
            status: "active" as const,
            ownership: "project" as const,
            missingMaterials: ["管片质量检验证明"],
          },
        ],
      },
    ];
    expect(collectMissingMaterialsV1(spatialScopes)).toEqual([
      { material: "地质补充勘察报告", scopeName: "区间一", processName: "盾构掘进" },
      { material: "管片质量检验证明", scopeName: "区间一", processName: "管片拼装" },
    ]);
    expect(
      collectMissingMaterialsV1(
        spatialScopes,
        { reference: { entityId: "scope-1" } },
        { reference: { entityId: "proc-1" } },
      ),
    ).toEqual([{ material: "地质补充勘察报告", scopeName: "区间一", processName: "盾构掘进" }]);
  });

  it("监测双口径切换与手动并排对比排除当前序列本身", () => {
    expect(monitoringScopeCaliberV1(false, true).caliber).toBe("current-unit");
    expect(monitoringScopeCaliberV1(true, true).caliber).toBe("project-all");
    expect(monitoringScopeCaliberV1(false, false).caliber).toBe("project-all");

    const series = [
      {
        monitoringSeriesRef: {
          kind: "monitoring-series",
          reference: { entityId: "series-a", versionId: "1" },
        },
        monitoringObject: "测点 A",
        monitoringIndicator: "地表沉降",
        canonicalUnit: "mm",
        batchCount: 2,
      },
      {
        monitoringSeriesRef: {
          kind: "monitoring-series",
          reference: { entityId: "series-b", versionId: "1" },
        },
        monitoringObject: "测点 B",
        monitoringIndicator: "地下水位",
        canonicalUnit: "m",
        batchCount: 1,
      },
    ];
    expect(
      filterComparableMonitoringSeriesV1(series, "series-a").map(
        (entry) => entry.monitoringSeriesRef.reference.entityId,
      ),
    ).toEqual(["series-b"]);
  });

  it("资料与监测页内分区仅向具工程维护权限者展示评估单元绑定入口", () => {
    expect(
      projectIngestionNavigationItemsV1(false).some((entry) => entry.to.includes("tab=binding")),
    ).toBe(false);
    expect(
      projectIngestionNavigationItemsV1(true).some((entry) => entry.to.includes("tab=binding")),
    ).toBe(true);
  });
});
