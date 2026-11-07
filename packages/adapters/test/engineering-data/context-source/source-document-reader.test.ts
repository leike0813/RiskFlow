import { readFile } from "node:fs/promises";

import { describe, expect, it } from "vitest";

import { StructuredDocumentJsonLdV1Schema } from "@riskflow/core/engineering-data/document-conversion";
import type { SourceProcessingInputV1 } from "@riskflow/core/engineering-data/context-source";
import { SourceDocumentResultV1Schema } from "@riskflow/contracts/engineering-workspace";
import {
  mapParsedDocumentStructureBlocks,
  mapStructuredDocumentContentBlocks,
  pageSourceDocumentBlocks,
} from "../../../src/engineering-data/context-source/source-document-reader.js";
import { parseDocx, parseXlsx } from "../../../src/engineering-data/document-conversion/parsers.js";

const sourceVersionRef = {
  kind: "source-version" as const,
  reference: { entityId: "source_1", versionId: "1" },
};

const source: SourceProcessingInputV1 = {
  sourceVersionRef,
  projectId: "project_1",
  sourceId: "source_1",
  sourceItemId: "item_1",
  projectRevisionRef: {
    kind: "project-revision" as const,
    reference: { entityId: "project_1", versionId: "1" },
  },
  spatialScopeRefs: [
    { kind: "spatial-scope" as const, reference: { entityId: "scope_1", versionId: "1" } },
  ],
  sourceArtifactRef: {
    kind: "content-artifact" as const,
    reference: { entityId: "source_1", versionId: `sha256:${"a".repeat(64)}` },
  },
  metadataArtifactRef: {
    kind: "content-artifact" as const,
    reference: { entityId: "metadata_1", versionId: `sha256:${"b".repeat(64)}` },
  },
  sourceAccessGrantRef: {
    kind: "source-access-grant" as const,
    reference: { entityId: "grant_1", versionId: "1" },
  },
  applicabilityMetadataSnapshotRef: {
    kind: "applicability-metadata-snapshot" as const,
    reference: { entityId: "snapshot_1", versionId: "1" },
  },
};

const textBlock = (
  blockId: string,
  sourceBlockId: string,
  sequence: number,
  text: string,
  headingPath: string[],
  sourceSegmentId: string,
) => ({
  blockId,
  sourceBlockId,
  sourceVersionRef,
  sourceSegmentId,
  sequence,
  text,
  headingPath,
});

const jsonLd = () =>
  StructuredDocumentJsonLdV1Schema.parse({
    "@context": {
      "@version": 1.1,
      riskflow: "urn:riskflow:structured-document:v1#",
    },
    "@id": "source-version-source_1-1",
    "@type": "riskflow:StructuredDocument",
    schemaVersion: "1",
    metadata: {
      projectId: "project_1",
      sourceId: "source_1",
      sourceItemId: "item_1",
      mediaType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    },
    textBlocks: [
      textBlock("tb-heading", "docx-1", 1, "第一章", ["第一章"], "source_1-chapter_1-segment_1"),
      textBlock("tb-page", "docx-2", 2, "第一页正文", ["page_1"], "source_1-page_1-segment_1"),
      textBlock("tb-table", "docx-table-1", 3, "", ["table_1"], "source_1-table_1-segment_1"),
      textBlock("tb-cell", "docx-cell-1", 4, "值1", ["table_1"], "source_1-table_1-segment_1"),
    ],
    evidenceFragments: [
      {
        evidenceId: "evidence-1",
        sourceVersionRef,
        sourceSegmentId: "source_1-chapter_1-segment_1",
        textBlockIds: ["tb-heading"],
      },
    ],
    entities: [
      { entityId: "entity-document", entityType: "document" },
      { entityId: "entity-heading", entityType: "heading", sourceBlockId: "docx-1" },
      { entityId: "entity-table", entityType: "table", sourceBlockId: "docx-table-1" },
      { entityId: "entity-cell", entityType: "cell", sourceBlockId: "docx-cell-1" },
    ],
    relations: [
      {
        relationId: "relation-has-cell",
        relationType: "has-cell",
        fromEntityId: "entity-table",
        toEntityId: "entity-cell",
        sourceVersionRef,
      },
    ],
    tableFields: [
      ...Array.from({ length: 51 }, (_, index) => ({
        fieldId: index === 0 ? "field-docx-cell-1" : `field-cell-${index + 1}`,
        tableId: "table_1",
        sheet: "docx",
        row: index + 1,
        column: 1,
        value: `值${index + 1}`,
        ...(index === 48
          ? {
              mergedRange: {
                startRow: 49,
                endRow: 51,
                startColumn: 1,
                endColumn: 1,
              },
            }
          : {}),
      })),
    ],
  });

describe("source document reader projection", () => {
  it("keeps real order, merges table cells and keeps a cross-page rowSpan anchor reachable", () => {
    const blocks = mapStructuredDocumentContentBlocks(jsonLd());
    expect(blocks.map((block) => block.kind)).toEqual(["heading", "paragraph", "table"]);
    expect(blocks.map((block) => block.sequence)).toEqual([1, 2, 3]);

    const heading = blocks[0]!;
    expect(heading.headingPath).toEqual(["第一章"]);
    expect(heading.level).toBe(1);

    const page = blocks[1]!;
    expect(page.headingPath).toEqual(["第 1 页"]);
    expect(page.pageNumber).toBe(1);

    const table = blocks[2]!;
    expect(table.table?.tableId).toBe("table_1");
    expect(table.table?.rowCount).toBe(51);
    expect(table.table?.nextRowOffset).toBe(50);
    expect(table.table?.cells).toHaveLength(50);
    expect(table.table?.cells[0]).toMatchObject({ row: 1, column: 1, text: "值1" });

    const secondPage = mapStructuredDocumentContentBlocks(jsonLd(), {
      tableId: "table_1",
      rowOffset: 50,
    });
    expect(secondPage).toHaveLength(1);
    const anchor = secondPage[0]!.table?.cells.find((cell) => cell.row === 49);
    expect(anchor).toMatchObject({ row: 49, rowSpan: 3, columnSpan: 1 });
    expect(secondPage[0]!.table?.nextRowOffset).toBeUndefined();
  });

  it("projects real DOCX and XLSX parses through the complete public page schema", async () => {
    const fixtures = [
      {
        fileName: "sample.docx",
        inputKind: "docx" as const,
        mediaType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        expectedText: "表格值",
      },
      {
        fileName: "sample.xlsx",
        inputKind: "xlsx" as const,
        mediaType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        expectedText: "指标",
      },
    ];

    for (const fixture of fixtures) {
      const bytes = new Uint8Array(
        await readFile(
          new URL(
            `../../fixtures/structured-document-conversion/${fixture.fileName}`,
            import.meta.url,
          ),
        ),
      );
      const parsed =
        fixture.inputKind === "docx"
          ? parseDocx(bytes, { source, inputKind: fixture.inputKind, mediaType: fixture.mediaType })
          : await parseXlsx(bytes, {
              source,
              inputKind: fixture.inputKind,
              mediaType: fixture.mediaType,
            });
      const blocks = mapParsedDocumentStructureBlocks(parsed);
      const page = pageSourceDocumentBlocks(blocks, {
        sourceVersionRef,
        state: "ready",
        originalStructure: true,
      });

      SourceDocumentResultV1Schema.parse({
        kind: "succeeded",
        result: {
          kind: "content",
          sourceVersionRef,
          blocks: page.blocks,
          totalBlocks: blocks.length,
          state: "ready",
          originalStructure: true,
        },
      });
      const tableCells = page.blocks.flatMap((block) => block.table?.cells ?? []);
      expect(tableCells.some((cell) => cell.text === fixture.expectedText)).toBe(true);
    }
  });

  it("bounds the response page by block count and serialized size", () => {
    const blocks = Array.from({ length: 60 }, (_, index) => ({
      blockId: `paragraph-${index}`,
      kind: "paragraph" as const,
      text: "x".repeat(10_000),
      sequence: index + 1,
      headingPath: [],
    }));
    const page = pageSourceDocumentBlocks(blocks, {
      sourceVersionRef,
      state: "ready",
      originalStructure: false,
    });
    expect(page.blocks.length).toBeGreaterThan(0);
    expect(page.blocks.length).toBeLessThan(60);
    expect(page.nextCursor).toBeDefined();
    const result = SourceDocumentResultV1Schema.parse({
      kind: "succeeded",
      result: {
        kind: "content",
        sourceVersionRef,
        blocks: page.blocks,
        totalBlocks: blocks.length,
        state: "ready",
        originalStructure: false,
      },
    });
    expect(new TextEncoder().encode(JSON.stringify(result)).byteLength).toBeLessThanOrEqual(
      512 * 1024,
    );
  });

  it("shrinks an oversized table block by rows and keeps the first row reachable", () => {
    const cells = Array.from({ length: 50 }, (_, index) => ({
      row: index + 1,
      column: 1,
      rowSpan: 1,
      columnSpan: 1,
      text: "y".repeat(20_000),
    }));
    const page = pageSourceDocumentBlocks(
      [
        {
          blockId: "table-1",
          kind: "table",
          text: "",
          sequence: 1,
          headingPath: [],
          table: { tableId: "table_1", rowCount: 50, columnCount: 1, rowOffset: 0, cells },
        },
      ],
      { sourceVersionRef, state: "ready", originalStructure: true },
    );
    const table = page.blocks[0]!.table!;
    expect(table.cells.length).toBeGreaterThan(0);
    expect(table.cells.length).toBeLessThan(50);
    expect(table.cells[0]!.row).toBe(1);
    expect(table.nextRowOffset).toBeGreaterThan(0);
  });
});
