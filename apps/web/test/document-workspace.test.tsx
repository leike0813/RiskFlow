import { afterEach, describe, expect, it, vi } from "vitest";

import type { SourceImportItemV1 } from "@riskflow/contracts/engineering-workspace";

import {
  matchRecoveryFiles,
  mergeMetadata,
  prepareNewImport,
  prepareRecoveryImport,
  readerPagesReducer,
  uploadStagedFiles,
} from "../src/pages/DocumentWorkspace";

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
});
