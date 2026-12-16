import { Buffer } from "node:buffer";
import { readFile } from "node:fs/promises";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { StructuredDocumentJsonLdV1Schema } from "@riskflow/core/engineering-data/document-conversion";
import type { SourceProcessingInputV1 } from "@riskflow/core/engineering-data/context-source";
import { SourceDocumentResultV1Schema } from "@riskflow/contracts/engineering-workspace";
import { MaterialParseResultV1Schema } from "@riskflow/contracts/materials";
import type { SourceVersionRefV1 } from "@riskflow/contracts/ports";
import {
  SourceDocumentReaderV1,
  mapParsedDocumentStructureBlocks,
  mapStructuredDocumentContentBlocks,
  pageSourceDocumentBlocks,
  type SourceDocumentReaderOptionsV1,
} from "../../../src/engineering-data/context-source/source-document-reader.js";
import { parseDocx, parseXlsx } from "../../../src/engineering-data/document-conversion/parsers.js";
import { startProjectRuleFixture } from "../../project-rules/fixture.js";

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

describe("source document maintenance reads", () => {
  let fixture: Awaited<ReturnType<typeof startProjectRuleFixture>>;
  let sourceVersionRef: SourceVersionRefV1;
  let sessionToken: string;

  beforeAll(async () => {
    fixture = await startProjectRuleFixture();
    const document = fixture.world.documents[0];
    if (document === undefined) throw new Error("synthetic project source is missing");
    sourceVersionRef = document.sourceVersionRef;
    sessionToken = (
      await fixture.fixture.access.login({
        kind: "login",
        loginAttemptId: "source-document-maintenance-login",
        loginName: "c15-uploader",
        password: "c15-uploader-password-changed",
      })
    ).sessionToken;
  }, 180_000);

  afterAll(async () => {
    await fixture?.close();
  }, 60_000);

  const makeReader = (
    options: Pick<SourceDocumentReaderOptionsV1, "ruleUsage"> = {},
    access: SourceDocumentReaderOptionsV1["access"] = fixture.fixture.access,
  ) =>
    new SourceDocumentReaderV1({
      db: fixture.fixture.runtime.db,
      access,
      source: fixture.fixture.registry,
      artifactStore: fixture.fixture.artifactStore,
      readManifest: fixture.fixture.artifactRegistry.readManifest.bind(
        fixture.fixture.artifactRegistry,
      ),
      converter: {
        listBySourceVersion: async () => [],
        readRecordByRef: async () => undefined,
      },
      ...options,
    });

  const request = (
    suffix: string,
    payload: Parameters<SourceDocumentReaderV1["read"]>[0]["payload"],
  ) => ({
    queryId: `source-document-${suffix}`,
    requestedAt: "2030-01-01T00:00:00.000Z",
    projectId: fixture.world.projectId,
    sessionToken,
    payload,
  });

  it("maps metadata to the exact project material, original and placement", async () => {
    const original = await fixture.materialStore.readSourceOriginal(
      fixture.world.projectId,
      sourceVersionRef,
    );
    if (original === undefined) throw new Error("synthetic project source mapping is missing");
    const detail = await makeReader().read(
      request("metadata", { kind: "metadata", sourceVersionRef }),
    );
    if (detail.result.kind !== "metadata") throw new Error("expected metadata result");
    expect(detail.result.material).toBeDefined();
    expect(detail.result.material?.original).toEqual(original);
    expect(detail.result.material?.item).toMatchObject({
      materialId: original.materialId,
      ownerScope: { kind: "project", projectId: fixture.world.projectId },
    });
    expect(detail.result.material?.placement).toMatchObject({
      materialId: original.materialId,
      status: "active",
    });
    expect(detail.result.item.revision).toBe(detail.result.material?.item.revision);
    const target = {
      kind: "file-source" as const,
      originalRef: original.originalRef,
      parseResultRef: fixture.materialSources.projectFact.parseResultRef,
    };
    expect(await makeReader().read(request("frozen", target))).toMatchObject({
      result: { kind: "file-source", sourceVersionRef },
    });
    await expect(
      makeReader().read(
        request("mismatch", {
          ...target,
          parseResultRef: fixture.materialSources.standard.parseResultRef,
        }),
      ),
    ).rejects.toMatchObject({ code: "ARTIFACT_ACCESS_DENIED" });
  });

  it("rejects an inconsistent source mapping instead of guessing", async () => {
    const alias = await fixture.fixture.postgres.adminPool.query(
      `SELECT original_id, original_version_id FROM business.material_source_aliases
       WHERE project_id = $1 AND source_entity_id = $2 AND source_version_id = $3`,
      [
        fixture.world.projectId,
        sourceVersionRef.reference.entityId,
        sourceVersionRef.reference.versionId,
      ],
    );
    if (alias.rows.length !== 1) throw new Error("synthetic source alias is missing");
    try {
      await fixture.fixture.postgres.adminPool.query(
        `UPDATE business.material_source_aliases
         SET original_id = $1, original_version_id = $2
         WHERE project_id = $3 AND source_entity_id = $4 AND source_version_id = $5`,
        [
          fixture.materialSources.standard.originalRef.reference.entityId,
          fixture.materialSources.standard.originalRef.reference.versionId,
          fixture.world.projectId,
          sourceVersionRef.reference.entityId,
          sourceVersionRef.reference.versionId,
        ],
      );
      await expect(
        makeReader().read(
          request("metadata-invalid-binding", { kind: "metadata", sourceVersionRef }),
        ),
      ).rejects.toMatchObject({ code: "BUSINESS_BLOCKED" });
      await expect(
        makeReader().read(request("parses-invalid-binding", { kind: "parses", sourceVersionRef })),
      ).rejects.toMatchObject({ code: "BUSINESS_BLOCKED" });
    } finally {
      await fixture.fixture.postgres.adminPool.query(
        `UPDATE business.material_source_aliases
         SET original_id = $1, original_version_id = $2
         WHERE project_id = $3 AND source_entity_id = $4 AND source_version_id = $5`,
        [
          alias.rows[0]!.original_id,
          alias.rows[0]!.original_version_id,
          fixture.world.projectId,
          sourceVersionRef.reference.entityId,
          sourceVersionRef.reference.versionId,
        ],
      );
    }
  });

  it("pages the exact original parse history, including failed attempts", async () => {
    const original = await fixture.materialStore.readSourceOriginal(
      fixture.world.projectId,
      sourceVersionRef,
    );
    if (original === undefined) throw new Error("synthetic project source mapping is missing");
    const current = await fixture.materialStore.readCurrentParse(original.originalRef);
    if (current?.status !== "succeeded") throw new Error("synthetic successful parse is missing");
    const sequence = await fixture.fixture.postgres.adminPool.query<{ sequence: number }>(
      `SELECT coalesce(max(request_sequence), 0)::int AS sequence
       FROM business.material_parse_results WHERE original_id = $1 AND original_version_id = $2`,
      [original.originalRef.reference.entityId, original.originalRef.reference.versionId],
    );
    const insert = async (id: string, status: "failed" | "succeeded", offset: number) => {
      const record = MaterialParseResultV1Schema.parse({
        parseResultRef: {
          kind: "material-parse-result",
          reference: { entityId: id, versionId: "1" },
        },
        originalRef: original.originalRef,
        contentHash: original.contentHash,
        parserRef: current.parserRef,
        policyRef: current.policyRef,
        requestId: `source-reader-${id}`,
        requestSequence: sequence.rows[0]!.sequence + offset,
        requestedAt: "2030-01-01T00:00:00.000Z",
        status,
        completedAt: "2030-01-01T00:00:01.000Z",
        ...(status === "failed"
          ? { errorCode: "SYNTHETIC_READER_FAILURE" }
          : {
              documentArtifactRef: current.documentArtifactRef,
              jsonLdArtifactRef: current.jsonLdArtifactRef,
              segmentSetRef: current.segmentSetRef,
            }),
      });
      await fixture.fixture.postgres.adminPool.query(
        `INSERT INTO business.material_parse_results
         (parse_result_id, version_id, original_id, original_version_id, owner_namespace, request_id,
          request_sequence, status, result, requested_at, completed_at)
         VALUES ($1, '1', $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10)`,
        [
          id,
          original.originalRef.reference.entityId,
          original.originalRef.reference.versionId,
          fixture.world.projectId,
          record.requestId,
          record.requestSequence,
          record.status,
          JSON.stringify(record),
          record.requestedAt,
          record.completedAt ?? null,
        ],
      );
    };
    await insert("source-reader-history-a", "failed", 1);
    await insert("source-reader-history-b", "succeeded", 2);
    const expected = await fixture.fixture.postgres.adminPool.query<{
      parse_result_id: string;
    }>(
      `SELECT parse_result_id FROM business.material_parse_results
       WHERE original_id = $1 AND original_version_id = $2 ORDER BY parse_result_id`,
      [original.originalRef.reference.entityId, original.originalRef.reference.versionId],
    );
    const seen: string[] = [];
    const statuses = new Map<string, string>();
    let cursor: string | undefined;
    do {
      const page = await makeReader().read(
        request("parses", {
          kind: "parses",
          sourceVersionRef,
          limit: 1,
          ...(cursor === undefined ? {} : { cursor }),
        }),
      );
      if (page.result.kind !== "parses") throw new Error("expected parse history");
      expect(page.result.originalRef).toEqual(original.originalRef);
      for (const item of page.result.items) {
        seen.push(item.parseResultRef.reference.entityId);
        statuses.set(item.parseResultRef.reference.entityId, item.status);
      }
      cursor = page.result.nextCursor;
    } while (cursor !== undefined);
    expect(seen).toEqual(expected.rows.map((row) => row.parse_result_id));
    expect(statuses.get("source-reader-history-a")).toBe("failed");
    expect(statuses.get("source-reader-history-b")).toBe("succeeded");
    await expect(
      makeReader().read(
        request("rule-usage-failed-parse", {
          kind: "rule-usage",
          sourceVersionRef,
          parseResultRef: {
            kind: "material-parse-result",
            reference: { entityId: "source-reader-history-a", versionId: "1" },
          },
        }),
      ),
    ).rejects.toMatchObject({ code: "ARTIFACT_REFERENCE_NOT_FOUND" });
  });

  it("binds parse and rule-usage cursors to the exact source, original and limit", async () => {
    const first = await makeReader().read(
      request("parses-cursor", { kind: "parses", sourceVersionRef, limit: 1 }),
    );
    if (first.result.kind !== "parses" || first.result.nextCursor === undefined)
      throw new Error("expected a paged parse history");
    const cursor = JSON.parse(
      Buffer.from(first.result.nextCursor, "base64url").toString("utf8"),
    ) as { binding: { limit: number; parseResultRef?: unknown }; after: unknown };
    cursor.binding.limit = 2;
    await expect(
      makeReader().read(
        request("parses-cursor-tampered", {
          kind: "parses",
          sourceVersionRef,
          limit: 1,
          cursor: Buffer.from(JSON.stringify(cursor)).toString("base64url"),
        }),
      ),
    ).rejects.toMatchObject({ code: "ARTIFACT_INPUT_INVALID" });
    cursor.binding.limit = 1;
    cursor.binding.parseResultRef = {
      kind: "material-parse-result",
      reference: { entityId: "other-parse", versionId: "1" },
    };
    await expect(
      makeReader().read(
        request("parses-cursor-wrong-parse", {
          kind: "parses",
          sourceVersionRef,
          limit: 1,
          cursor: Buffer.from(JSON.stringify(cursor)).toString("base64url"),
        }),
      ),
    ).rejects.toMatchObject({ code: "ARTIFACT_INPUT_INVALID" });

    const calls: Parameters<
      NonNullable<SourceDocumentReaderOptionsV1["ruleUsage"]>["readRuleUsage"]
    >[0][] = [];
    const usage = makeReader({
      ruleUsage: {
        readRuleUsage: async (input) => {
          calls.push(input);
          return input.after === undefined
            ? {
                items: [
                  {
                    releaseRef: {
                      kind: "knowledge-release" as const,
                      reference: { entityId: "reader-release", versionId: "1" },
                    },
                    scopeId: "scope-reader",
                    ruleIds: ["reader-rule"],
                  },
                ],
                nextCursor: ["reader-release", "1", "scope-reader"] as const,
              }
            : { items: [] };
        },
      },
    });
    const parseResultRef = fixture.materialSources.projectFact.parseResultRef;
    const firstUsage = await usage.read(
      request("rule-usage", { kind: "rule-usage", sourceVersionRef, parseResultRef, limit: 1 }),
    );
    if (firstUsage.result.kind !== "rule-usage") throw new Error("expected rule usage");
    expect(firstUsage.result.items).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      projectId: fixture.world.projectId,
      materialId: fixture.materialSources.projectFact.materialId,
      parseResultRef,
      limit: 1,
    });
    // 规则使用读走「知识治理只读」分支，该分支声明「读工程业务事实」。
    expect(calls[0]!.authorization.grantedActions).toContain("read-project-business-facts");
    if (firstUsage.result.nextCursor === undefined) throw new Error("expected a paged rule usage");
    const encoded = JSON.parse(
      Buffer.from(firstUsage.result.nextCursor, "base64url").toString("utf8"),
    ) as { after: unknown };
    expect(encoded.after).toEqual(["reader-release", "1", "scope-reader"]);
    await usage.read(
      request("rule-usage-next", {
        kind: "rule-usage",
        sourceVersionRef,
        parseResultRef,
        limit: 1,
        cursor: firstUsage.result.nextCursor,
      }),
    );
    expect(calls[1]?.after).toEqual(["reader-release", "1", "scope-reader"]);
    await expect(
      usage.read(
        request("rule-usage-tampered", {
          kind: "rule-usage",
          sourceVersionRef,
          parseResultRef,
          limit: 2,
          cursor: firstUsage.result.nextCursor,
        }),
      ),
    ).rejects.toMatchObject({ code: "ARTIFACT_INPUT_INVALID" });
  });

  it("rejects wrong originals, projects and redacted governance reads before the rule port", async () => {
    let called = 0;
    const usage = makeReader({
      ruleUsage: {
        readRuleUsage: async () => {
          called += 1;
          return { items: [] };
        },
      },
    });
    await expect(
      usage.read(
        request("rule-usage-wrong-original", {
          kind: "rule-usage",
          sourceVersionRef,
          parseResultRef: fixture.materialSources.standard.parseResultRef,
        }),
      ),
    ).rejects.toMatchObject({ code: "ARTIFACT_REFERENCE_NOT_FOUND" });
    await expect(
      usage.read({
        ...request("metadata-other-project", { kind: "metadata", sourceVersionRef }),
        projectId: "other-project",
      }),
    ).rejects.toMatchObject({ code: "ARTIFACT_ACCESS_DENIED" });

    const deniedAccess = new Proxy(fixture.fixture.access, {
      get(target, property) {
        if (property === "authorize")
          return async (input: Parameters<typeof target.authorize>[0]) => {
            const decision = await target.authorize(input);
            return input.branch === "knowledge-modeling.governance-read"
              ? { ...decision, redacted: true }
              : decision;
          };
        const value = Reflect.get(target, property, target) as unknown;
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    await expect(
      makeReader({ ruleUsage: { readRuleUsage: async () => ({ items: [] }) } }, deniedAccess).read(
        request("rule-usage-redacted", {
          kind: "rule-usage",
          sourceVersionRef,
          parseResultRef: fixture.materialSources.projectFact.parseResultRef,
        }),
      ),
    ).rejects.toMatchObject({ code: "ARTIFACT_ACCESS_DENIED" });
    expect(called).toBe(0);
  });

  it("keeps unmapped legacy sources readable but blocks exact history and usage", async () => {
    const alias = await fixture.fixture.postgres.adminPool.query<{
      original_id: string;
      original_version_id: string;
      mapping_status: string;
      reason_code: string | null;
    }>(
      `SELECT original_id, original_version_id, mapping_status, reason_code
       FROM business.material_source_aliases
       WHERE project_id = $1 AND source_entity_id = $2 AND source_version_id = $3`,
      [
        fixture.world.projectId,
        sourceVersionRef.reference.entityId,
        sourceVersionRef.reference.versionId,
      ],
    );
    if (alias.rows.length !== 1) throw new Error("synthetic source alias is missing");
    try {
      await fixture.fixture.postgres.adminPool.query(
        `UPDATE business.material_source_aliases
         SET original_id = NULL, original_version_id = NULL,
             mapping_status = 'needs-source-review', reason_code = 'legacy-original-unresolved'
         WHERE project_id = $1 AND source_entity_id = $2 AND source_version_id = $3`,
        [
          fixture.world.projectId,
          sourceVersionRef.reference.entityId,
          sourceVersionRef.reference.versionId,
        ],
      );
      const metadata = await makeReader().read(
        request("metadata-unmapped", { kind: "metadata", sourceVersionRef }),
      );
      if (metadata.result.kind !== "metadata") throw new Error("expected metadata result");
      expect(metadata.result.material).toBeUndefined();
      await expect(
        makeReader().read(request("parses-unmapped", { kind: "parses", sourceVersionRef })),
      ).rejects.toMatchObject({ code: "BUSINESS_BLOCKED" });
      await expect(
        makeReader().read(
          request("rule-usage-unmapped", {
            kind: "rule-usage",
            sourceVersionRef,
            parseResultRef: fixture.materialSources.projectFact.parseResultRef,
          }),
        ),
      ).rejects.toMatchObject({ code: "BUSINESS_BLOCKED" });
    } finally {
      await fixture.fixture.postgres.adminPool.query(
        `UPDATE business.material_source_aliases
         SET original_id = $1, original_version_id = $2, mapping_status = $3, reason_code = $4
         WHERE project_id = $5 AND source_entity_id = $6 AND source_version_id = $7`,
        [
          alias.rows[0]!.original_id,
          alias.rows[0]!.original_version_id,
          alias.rows[0]!.mapping_status,
          alias.rows[0]!.reason_code,
          fixture.world.projectId,
          sourceVersionRef.reference.entityId,
          sourceVersionRef.reference.versionId,
        ],
      );
    }
  });

  it("reports a missing rule-usage reader as an explicit business blocker", async () => {
    await expect(
      makeReader().read(
        request("rule-usage-no-port", {
          kind: "rule-usage",
          sourceVersionRef,
          parseResultRef: fixture.materialSources.projectFact.parseResultRef,
        }),
      ),
    ).rejects.toMatchObject({
      code: "BUSINESS_BLOCKED",
      blockerKind: "project-rule-usage-reader-unavailable",
    });
  });
});
