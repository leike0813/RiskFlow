import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { SourceDocumentBlockV1 } from "@riskflow/contracts/engineering-workspace";

import { SourceDocumentContent } from "../src/pages/SourceDocumentContent.js";

describe("SourceDocumentContent", () => {
  it("keeps crossing merged cells visible and bounds sparse table rendering to one page", () => {
    const markup = renderToStaticMarkup(
      <SourceDocumentContent
        blocks={[
          {
            blockId: "sparse-table",
            kind: "table",
            text: "",
            sequence: 0,
            headingPath: [],
            table: {
              tableId: "sparse-table",
              rowCount: 100000,
              columnCount: 16000,
              rowOffset: 50,
              nextRowOffset: 100,
              cells: [
                { row: 49, column: 1, rowSpan: 5, columnSpan: 1, text: "跨页单元格" },
                { row: 51, column: 16000, rowSpan: 1, columnSpan: 1, text: "末列" },
              ],
            },
          },
        ]}
      />,
    );
    expect(markup).toContain("跨页单元格");
    expect(markup).toContain("末列");
    expect(markup.match(/<tr>/g)).toHaveLength(50);
    expect(markup.match(/<td\b/g)!.length).toBeLessThan(60);
  });
  it("renders safe semantic content in sequence and preserves table spans", () => {
    const blocks: readonly SourceDocumentBlockV1[] = [
      {
        blockId: "parameters",
        kind: "table",
        text: "主要参数",
        sequence: 3,
        headingPath: ["工程概况"],
        table: {
          tableId: "table-1",
          rowCount: 4,
          columnCount: 3,
          rowOffset: 0,
          nextRowOffset: 2,
          cells: [
            { row: 1, column: 3, rowSpan: 1, columnSpan: 1, text: "指标" },
            { row: 1, column: 1, rowSpan: 2, columnSpan: 2, text: "合并" },
            { row: 2, column: 3, rowSpan: 1, columnSpan: 1, text: "值" },
          ],
        },
      },
      {
        blockId: "paragraph",
        kind: "paragraph",
        text: "<script>alert(1)</script>",
        sequence: 2,
        headingPath: ["工程概况"],
        sourceSegmentId: "segment-2",
        pageNumber: 3,
      },
      {
        blockId: "heading",
        kind: "heading",
        text: "工程概况",
        sequence: 1,
        headingPath: ["工程概况"],
        level: 2,
        sourceSegmentId: "segment-1",
        pageNumber: 3,
      },
    ];

    const markup = renderToStaticMarkup(
      <SourceDocumentContent
        blocks={blocks}
        onLocate={() => undefined}
        onMoreTable={() => undefined}
      />,
    );

    const heading = /<h2[^>]*>工程概况<\/h2>/.exec(markup);
    const headingIndex = heading?.index ?? -1;
    const paragraphIndex = markup.indexOf("&lt;script&gt;alert(1)&lt;/script&gt;");
    const tableIndex = markup.indexOf("主要参数");
    expect(headingIndex).toBeGreaterThanOrEqual(0);
    expect(paragraphIndex).toBeGreaterThan(headingIndex);
    expect(tableIndex).toBeGreaterThan(paragraphIndex);
    expect(markup).not.toContain("<script>");
    expect(markup).toMatch(/\browspan="2"/i);
    expect(markup).toMatch(/\bcolspan="2"/i);
    expect(markup.match(/<tr>/g)).toHaveLength(2);
    expect(markup.match(/<td\b/g)).toHaveLength(3);
  });
});
