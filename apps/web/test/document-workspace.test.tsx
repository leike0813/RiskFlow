import { afterEach, describe, expect, it, vi } from "vitest";

import type { SourceImportItemV1 } from "@riskflow/contracts/engineering-workspace";

import { C09HttpError } from "../src/api/http.js";
import { readSourceIngestionOriginal } from "../src/api/sourceIngestion";
import {
  documentWorkspaceParams,
  matchRecoveryFiles,
  mergeMetadata,
  prepareNewImport,
  prepareRecoveryImport,
  readerPagesReducer,
  uploadStagedFiles,
  withDocumentFileName,
} from "../src/pages/DocumentWorkspace";
import { documentTypeOptions } from "../src/pages/SourceIngestionReview";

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
