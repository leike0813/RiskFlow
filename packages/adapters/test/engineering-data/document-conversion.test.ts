import { readFile } from "node:fs/promises";

import { Workbook } from "exceljs";
import { strToU8, unzipSync, zipSync } from "fflate";
import { describe, expect, it } from "vitest";

import {
  DEFAULT_DOCUMENT_CONVERSION_RESOURCE_POLICY_V1,
  DocumentParserError,
  parseDraftDocument,
  parseMaterialDocument,
  parseCsv,
  parseDocx,
  parseStructuredDocument,
  parseTextPlain,
  parseTextPdf,
  parseXlsx,
  StructuredDocumentConversionAdapter,
} from "../../src/engineering-data/document-conversion/index.js";
import {
  bindParsedDocumentBody,
  convertParsedDocument,
  DraftParsedDocumentBodyV1Schema,
} from "@riskflow/core/engineering-data/document-conversion";
import type {
  ArtifactPutCommandV1,
  ArtifactPutResultV1,
  ArtifactReadHandleV1,
  ArtifactStoreV1,
} from "@riskflow/core/artifacts";
import type {
  ContextSourceResultV1,
  EngineeringContextSourceRegistryV1,
  SourceProcessingInputV1,
} from "@riskflow/core/engineering-data/context-source";
import {
  AuthorizationContextV2Schema,
  StructuredDocumentConversionCommandV1Schema,
  StructuredDocumentConversionQueryV1Schema,
} from "@riskflow/contracts/ports";

const source = {
  sourceVersionRef: {
    kind: "source-version" as const,
    reference: { entityId: "source_1", versionId: "v1" },
  },
  projectId: "project_1",
  sourceId: "source_1",
  sourceItemId: "item_1",
  projectRevisionRef: {
    kind: "project-revision" as const,
    reference: { entityId: "project_1", versionId: "v1" },
  },
  spatialScopeRefs: [
    { kind: "spatial-scope" as const, reference: { entityId: "scope_1", versionId: "v1" } },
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
    reference: { entityId: "grant_1", versionId: "v1" },
  },
  applicabilityMetadataSnapshotRef: {
    kind: "applicability-metadata-snapshot" as const,
    reference: { entityId: "snapshot_1", versionId: "v1" },
  },
};

const context = (
  inputKind: "text-plain" | "docx" | "text-pdf" | "xlsx" | "csv" | "ocr-layout",
  mediaType: string,
  format?: "plain" | "markdown",
) => ({
  source,
  inputKind,
  mediaType,
  ...(format === undefined ? {} : { format }),
});

const minimalTextPdf = (text: string): Uint8Array => {
  const content = `BT\n/F1 12 Tf\n72 120 Td\n(${text}) Tj\nET`;
  const byteLength = (value: string): number => new TextEncoder().encode(value).byteLength;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${byteLength(content)} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (const [index, object] of objects.entries()) {
    offsets.push(byteLength(pdf));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xrefOffset = byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Root 1 0 R /Size ${objects.length + 1} >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
};

const codeOf = (run: () => unknown): string => {
  try {
    run();
  } catch (error) {
    if (error instanceof DocumentParserError) return error.code;
    throw error;
  }
  throw new Error("expected parser to fail");
};

const fixture = async (name: string): Promise<Uint8Array> =>
  new Uint8Array(
    await readFile(new URL(`../fixtures/structured-document-conversion/${name}`, import.meta.url)),
  );

const docxBytes = (documentXml: string): Uint8Array =>
  zipSync({
    "[Content_Types].xml": strToU8(`<?xml version="1.0"?>
      <Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
        <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
      </Types>`),
    "_rels/.rels": strToU8(`<?xml version="1.0"?>
      <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
      </Relationships>`),
    "word/document.xml": strToU8(documentXml),
  });

const docxInput = context(
  "docx",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
);

describe("structured document format adapters", () => {
  it("parses an unregistered draft body and binds it without rewriting parsed blocks", async () => {
    const bytes = new TextEncoder().encode("测点,值\nP1,1.2\n");
    const draft = await parseDraftDocument({
      draftRef: { batchId: "batch_1", itemId: "item_1" },
      projectId: "project_1",
      sourceArtifactRef: source.sourceArtifactRef,
      bytes,
      mediaType: "text/csv",
      fileName: "观测.csv",
    });
    expect(DraftParsedDocumentBodyV1Schema.parse(draft.parsedBody)).toEqual(draft.parsedBody);
    expect(draft.parsedBody).not.toHaveProperty("sourceVersionRef");

    const bound = bindParsedDocumentBody(draft.parsedBody, source);
    const converted = convertParsedDocument(bound, { strategyVersion: "draft-bind-test" });

    expect(bound.blocks).toEqual(draft.parsedBody.blocks);
    expect(bound.sourceVersionRef).toEqual(source.sourceVersionRef);
    expect(converted.document.sourceSegments.length).toBeGreaterThan(0);
    expect(converted.jsonLd.metadata).toMatchObject({
      projectId: "project_1",
      mediaType: "text/csv",
    });
  });

  it("parses a public material body with its real binding and no project or draft identity", async () => {
    const bytes = new TextEncoder().encode("测点,值\nP1,1.2\n");
    const binding = {
      ownerScope: { kind: "system" as const },
      materialId: "material_1",
      originalRef: {
        kind: "material-original" as const,
        reference: { entityId: "original_1", versionId: "1" },
      },
      parseResultRef: {
        kind: "material-parse-result" as const,
        reference: { entityId: "parse_1", versionId: "1" },
      },
      sourceArtifactRef: {
        kind: "content-artifact" as const,
        reference: { entityId: "original_1", versionId: `sha256:${"d".repeat(64)}` },
      },
      parserRef: { entityId: "mineru-deployment", versionId: "v1" },
      policyRef: { entityId: "document-conversion-policy", versionId: "1" },
    };

    const outcome = await parseMaterialDocument({
      binding,
      bytes,
      mediaType: "text/csv",
      fileName: "公共观测.csv",
    });

    expect(DraftParsedDocumentBodyV1Schema.parse(outcome.parsedBody)).toEqual(outcome.parsedBody);
    expect(outcome.parsedBody).not.toHaveProperty("sourceVersionRef");
    expect(outcome.parsedBody.blocks.some((block) => block.text === "P1")).toBe(true);
    expect(outcome.diagnostic).toMatchObject({ parser: "csv", materialBinding: binding });
    expect(JSON.stringify(outcome.diagnostic)).not.toContain("draftRef");
    expect(JSON.stringify(outcome.diagnostic)).not.toContain("projectId");
  });

  it("preserves horizontal and vertical DOCX cell spans and rejects orphan continuations", async () => {
    const entries = unzipSync(await fixture("sample.docx"));
    const makeTable = (merge: string) =>
      zipSync({
        ...entries,
        "word/document.xml": strToU8(`
      <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:tbl>
      <w:tr><w:tc><w:tcPr><w:gridSpan w:val="2"/><w:vMerge w:val="${merge}"/></w:tcPr><w:p><w:r><w:t>合并值</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>一</w:t></w:r></w:p></w:tc></w:tr>
      <w:tr><w:tc><w:tcPr><w:gridSpan w:val="2"/><w:vMerge/></w:tcPr><w:p/></w:tc><w:tc><w:p><w:r><w:t>1.20</w:t></w:r></w:p></w:tc></w:tr>
      </w:tbl></w:body></w:document>`),
      });
    const input = context(
      "docx",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    const parsed = parseDocx(makeTable("restart"), input);
    expect(parsed.blocks.filter(({ kind }) => kind === "cell")).toHaveLength(3);
    expect(parsed.blocks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          text: "合并值",
          row: 1,
          column: 1,
          rowSpan: 2,
          columnSpan: 2,
          coordinate: { kind: "cell", sheet: "docx", row: 1, column: 1, rowSpan: 2, columnSpan: 2 },
        }),
        expect.objectContaining({ text: "1.20", row: 2, column: 3 }),
      ]),
    );
    expect(codeOf(() => parseDocx(makeTable("continue"), input))).toBe("DOCX_TABLE_INVALID");
  });

  it("accepts package-root XLSX relationships and preserves formula cache", async () => {
    const entries = unzipSync(await fixture("sample.xlsx"));
    const name = "xl/_rels/workbook.xml.rels";
    entries[name] = strToU8(
      new TextDecoder()
        .decode(entries[name])
        .replace(/Target="worksheets\//gu, 'Target="/xl/worksheets/'),
    );
    const parsed = await parseXlsx(
      zipSync(entries),
      context("xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
    );
    expect(parsed.blocks).toEqual(
      expect.arrayContaining([expect.objectContaining({ formula: "1+1", cachedValue: 2 })]),
    );
  });

  it.each([
    "https://external.example/sheet.xml",
    "../../../outside.xml",
    "/../xl/worksheets/sheet1.xml",
  ])("rejects unsafe package relationships: %s", async (target) => {
    const entries = unzipSync(await fixture("sample.xlsx"));
    const name = "xl/_rels/workbook.xml.rels";
    entries[name] = strToU8(
      new TextDecoder().decode(entries[name]).replace(/Target="[^"]+"/u, `Target="${target}"`),
    );
    await expect(
      parseXlsx(
        zipSync(entries),
        context("xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
      ),
    ).rejects.toBeInstanceOf(DocumentParserError);
  });

  it("parses the on-disk DOCX, PDF, XLSX and CSV fixtures", async () => {
    const [docx, pdf, xlsx, csv] = await Promise.all([
      fixture("sample.docx"),
      fixture("sample.pdf"),
      fixture("sample.xlsx"),
      fixture("sample.csv"),
    ]);
    const parsedDocx = parseDocx(
      docx,
      context("docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
    );
    expect(parsedDocx.blocks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: "heading", text: "工序标题" }),
        expect.objectContaining({ kind: "cell", text: "表格值" }),
      ]),
    );
    const parsedPdf = await parseTextPdf(pdf, context("text-pdf", "application/pdf"));
    expect(parsedPdf.blocks).toEqual(
      expect.arrayContaining([expect.objectContaining({ text: "C12 fixture PDF" })]),
    );
    const parsedXlsx = await parseXlsx(
      xlsx,
      context("xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
    );
    expect(parsedXlsx.blocks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ text: "指标" }),
        expect.objectContaining({ formula: "1+1", cachedValue: 2 }),
        expect.objectContaining({ value: 1.2 }),
      ]),
    );
    const parsedCsv = parseCsv(csv, context("csv", "text/csv"));
    expect(parsedCsv.blocks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ row: 2, column: 1, text: "地表沉降" }),
        expect.objectContaining({ row: 2, column: 2, text: "第一行\n第二行" }),
      ]),
    );
  });

  it("keeps DOCX structure, caption, table values and explicit page breaks", () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
        <w:body>
          <w:p><w:pPr><w:pStyle w:val="heading_custom"/></w:pPr><w:r><w:t>标题</w:t></w:r></w:p>
          <w:p><w:pPr><w:pStyle w:val="Caption"/></w:pPr><w:r><w:t>图注</w:t></w:r></w:p>
          <w:p><w:r><w:t>第一页</w:t><w:br w:type="page"/></w:r></w:p>
          <w:tbl><w:tr><w:tc><w:p><w:r><w:t>表格值</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
        </w:body>
      </w:document>`;
    const bytes = zipSync({
      "[Content_Types].xml": strToU8(`<?xml version="1.0"?>
        <Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
          <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
        </Types>`),
      "_rels/.rels": strToU8(`<?xml version="1.0"?>
        <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
          <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
        </Relationships>`),
      "word/styles.xml": strToU8(`<?xml version="1.0"?>
        <w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
          <w:style w:type="paragraph" w:styleId="heading_custom"><w:name w:val="标题1"/></w:style>
        </w:styles>`),
      "word/document.xml": strToU8(xml),
    });
    const document = parseDocx(
      bytes,
      context("docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
    );
    expect(document.blocks.map((block) => block.kind)).toEqual([
      "heading",
      "caption",
      "paragraph",
      "page-break",
      "table",
      "cell",
    ]);
    expect(document.blocks[0]).toMatchObject({
      headingPath: ["标题"],
      locator: { kind: "document", pageNumber: 1 },
    });
    expect(document.blocks.at(-1)?.text).toBe("表格值");
  });

  it.each([
    ["&quot;", '"'],
    ["&apos;", "'"],
    ["&lt;", "<"],
    ["&gt;", ">"],
    ["&amp;", "&"],
    ["&#34;", '"'],
    ["&#0000034;", '"'],
    ["&#x22;", '"'],
    ["&#x000022;", '"'],
    ["&#9;", "\t"],
    ["&#xA;", "\n"],
    ["&amp;quot;", "&quot;"],
    ["&amp;#34;", "&#34;"],
    ["&nbsp;", "&nbsp;"],
    ["&#0;", "&#0;"],
    ["&#xD800;", "&#xD800;"],
    ["&#xFFFE;", "&#xFFFE;"],
    ["&#1114112;", "&#1114112;"],
  ])(
    "turns XML character references in DOCX text into their characters: %s",
    (reference, expected) => {
      const parsed = parseDocx(
        docxBytes(
          `<w:document xmlns:w="urn:w"><w:body><w:p><w:r><w:t>${reference}</w:t></w:r></w:p></w:body></w:document>`,
        ),
        docxInput,
      );
      expect(parsed.blocks.find(({ kind }) => kind === "paragraph")?.text).toBe(expected);
    },
  );

  it("keeps CDATA literal while decoding standard references beside it", () => {
    const parsed = parseDocx(
      docxBytes(`<w:document xmlns:w="urn:w"><w:body>
        <w:p><w:r><w:t>风险&quot;<![CDATA[&quot;原始 &amp;]]>&#34;</w:t></w:r></w:p>
        <w:p><w:r><w:t><![CDATA[&lt;字面&gt;]]></w:t></w:r></w:p>
      </w:body></w:document>`),
      docxInput,
    );
    expect(
      parsed.blocks.filter(({ kind }) => kind === "paragraph").map(({ text }) => text),
    ).toEqual(['风险"&quot;原始 &amp;"', "&lt;字面&gt;"]);
  });

  it("rejects DTD and entity declarations in DOCX parts before parsing them", () => {
    const declared = `<?xml version="1.0"?>
      <!DOCTYPE w:document [<!ENTITY xxe "boom">]>
      <w:document xmlns:w="urn:w"><w:body><w:p><w:r><w:t>&xxe;</w:t></w:r></w:p></w:body></w:document>`;
    expect(codeOf(() => parseDocx(docxBytes(declared), docxInput))).toBe("XML_EXTERNAL_ENTITY");
    const relationships = unzipSync(
      docxBytes(`<w:document xmlns:w="urn:w"><w:body/></w:document>`),
    );
    relationships["_rels/.rels"] = strToU8(`<?xml version="1.0"?>
      <!DOCTYPE Relationships [<!ENTITY xxe "word/document.xml">]>
      <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="&xxe;"/></Relationships>`);
    expect(codeOf(() => parseDocx(zipSync(relationships), docxInput))).toBe("XML_EXTERNAL_ENTITY");
  });

  it("keeps XLSX formula/cache and CSV quoting, BOM, newline and coordinates", async () => {
    const workbook = new Workbook();
    const sheet = workbook.addWorksheet("指标");
    sheet.getCell("A1").value = "指标";
    sheet.getCell("B1").value = { formula: "1+1", result: 2 };
    sheet.mergeCells("A2:B2");
    sheet.getCell("A2").value = "合并值";
    sheet.getCell("D5").value = false;
    const xlsx = new Uint8Array(await workbook.xlsx.writeBuffer());
    const parsedXlsx = await parseXlsx(
      xlsx,
      context("xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
    );
    const formula = parsedXlsx.blocks.find((block) => block.formula !== undefined);
    expect(formula).toMatchObject({ formula: "1+1", cachedValue: 2, row: 1, column: 2 });
    expect(parsedXlsx.blocks.find((block) => block.row === 5 && block.column === 4)).toMatchObject({
      value: false,
      text: "false",
    });
    expect(parsedXlsx.blocks.some((block) => block.rowSpan === 1 && block.columnSpan === 2)).toBe(
      true,
    );
    const oversizedMerge = unzipSync(xlsx);
    oversizedMerge["xl/worksheets/sheet1.xml"] = strToU8(
      new TextDecoder()
        .decode(oversizedMerge["xl/worksheets/sheet1.xml"])
        .replace('ref="A2:B2"', 'ref="A1:XFD1048576"'),
    );
    await expect(
      parseXlsx(
        zipSync(oversizedMerge),
        context("xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
      ),
    ).rejects.toMatchObject({ code: "XLSX_LIMIT_EXCEEDED" });

    const csv = parseCsv(
      new TextEncoder().encode('\uFEFF指标,备注\n"值,一","第一行\n第二行"\n'),
      context("csv", "text/csv"),
    );
    expect(csv.blocks.find((block) => block.row === 1 && block.column === 1)?.text).toBe("指标");
    expect(csv.blocks.find((block) => block.row === 2 && block.column === 1)?.text).toBe("值,一");
    expect(csv.blocks.find((block) => block.row === 2 && block.column === 2)?.text).toBe(
      "第一行\n第二行",
    );
  });

  it("keeps text PDF page coordinates and routes empty text layers to C13", async () => {
    const parsed = await parseTextPdf(
      minimalTextPdf("PDF risk"),
      context("text-pdf", "application/pdf"),
    );
    expect(parsed.blocks.find((block) => block.text === "PDF risk")).toMatchObject({
      locator: { kind: "document", pageNumber: 1 },
      coordinate: { kind: "page", pageNumber: 1, x: 72 },
    });
    await expect(
      parseTextPdf(minimalTextPdf(""), context("text-pdf", "application/pdf")),
    ).rejects.toMatchObject({ code: "PDF_TEXT_LAYER_MISSING" });
  });

  it("rejects non-UTF-8 CSV and delegates OCR without an empty success", async () => {
    expect(codeOf(() => parseCsv(new Uint8Array([0xff, 0xfe]), context("csv", "text/csv")))).toBe(
      "INPUT_ENCODING_INVALID",
    );
    await expect(
      parseStructuredDocument(new Uint8Array(), context("ocr-layout", "application/json")),
    ).rejects.toMatchObject({ code: "OCR_DELEGATED_TO_C13" });
    const xml = `<?xml version="1.0"?><w:document xmlns:w="urn:w"><w:body/></w:document>`;
    expect(
      codeOf(() =>
        parseDocx(
          zipSync({
            "word/document.xml": strToU8(xml),
            "word/embeddings/object.bin": strToU8("x"),
          }),
          context(
            "docx",
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          ),
        ),
      ),
    ).toBe("EMBEDDED_OBJECT_UNSUPPORTED");
  });

  it("parses UTF-8 plain text by natural paragraph and preserves real line ranges", async () => {
    const literalMarkdown = "  [链接](https://example.test/风险) <b>盾构</b>\t";
    const parsed = await parseStructuredDocument(
      new TextEncoder().encode(`# 风险原文\r\n\r\n${literalMarkdown}\n\n  保存  空格  \r隧道 🚇\n`),
      context("text-plain", "text/plain"),
    );
    expect(
      parsed.blocks.map(
        ({ text, kind, headingPath, locator, coordinate, chapterId, segmentId }) => ({
          text,
          kind,
          headingPath,
          locator,
          coordinate,
          chapterId,
          segmentId,
        }),
      ),
    ).toEqual([
      {
        text: "# 风险原文",
        kind: "paragraph",
        headingPath: ["document"],
        locator: { kind: "record", dataset: "text-plain", stableRecordKey: "lines:1-1" },
        coordinate: { kind: "record", dataset: "text-plain", row: 1 },
        chapterId: "document",
        segmentId: "lines_1_1",
      },
      {
        text: literalMarkdown,
        kind: "paragraph",
        headingPath: ["document"],
        locator: { kind: "record", dataset: "text-plain", stableRecordKey: "lines:3-3" },
        coordinate: { kind: "record", dataset: "text-plain", row: 3 },
        chapterId: "document",
        segmentId: "lines_3_3",
      },
      {
        text: "  保存  空格  \n隧道 🚇",
        kind: "paragraph",
        headingPath: ["document"],
        locator: { kind: "record", dataset: "text-plain", stableRecordKey: "lines:5-6" },
        coordinate: { kind: "record", dataset: "text-plain", row: 5 },
        chapterId: "document",
        segmentId: "lines_5_6",
      },
    ]);
    expect(parsed.blocks.every((block) => block.confidence === undefined)).toBe(true);
    expect(parsed).not.toHaveProperty("pageExtents");
  });

  it("parses Markdown only when the context selects it and keeps headings, list, code and pipe tables", () => {
    const sourceText = [
      "# 工程概要",
      "",
      "第一自然段",
      "续行",
      "",
      "## 风险清单",
      "",
      "- 清单一",
      "  - 子项",
      "",
      "```ts",
      "const risk = 1;",
      "```",
      "",
      "| 指标 | 值 |",
      "| --- | --- |",
      "| 风险 | [链接](https://example.test/private) <script>alert(1)</script> |",
    ].join("\n");
    const bytes = new TextEncoder().encode(sourceText);
    const plain = parseTextPlain(bytes, context("text-plain", "text/plain"));
    expect(plain.blocks[0]).toMatchObject({ kind: "paragraph", text: "# 工程概要" });

    const parsed = parseTextPlain(bytes, context("text-plain", "text/plain", "markdown"));
    expect(
      parsed.blocks
        .filter((block) => block.kind === "heading")
        .map(({ text, headingPath }) => ({
          text,
          headingPath,
        })),
    ).toEqual([
      { text: "工程概要", headingPath: ["工程概要"] },
      { text: "风险清单", headingPath: ["工程概要", "风险清单"] },
    ]);
    expect(parsed.blocks.find((block) => block.text === "第一自然段\n续行")).toMatchObject({
      kind: "paragraph",
      headingPath: ["工程概要"],
      locator: { kind: "record", dataset: "markdown", stableRecordKey: "lines:3-4" },
      coordinate: { kind: "record", dataset: "markdown", row: 3 },
    });
    expect(
      parsed.blocks
        .filter((block) => block.kind === "paragraph" && block.text.trimStart().startsWith("-"))
        .map((block) => block.text),
    ).toEqual(["- 清单一", "  - 子项"]);
    expect(parsed.blocks.find((block) => block.text === "const risk = 1;")).toMatchObject({
      kind: "paragraph",
      locator: { kind: "record", dataset: "markdown", stableRecordKey: "lines:11-13" },
    });
    const table = parsed.blocks.find((block) => block.kind === "table");
    expect(table).toMatchObject({
      headingPath: ["工程概要", "风险清单"],
      locator: {
        kind: "table",
        sheet: "markdown",
        rowRange: { start: 1, end: 2 },
        columnRange: { start: 1, end: 2 },
      },
    });
    expect(parsed.blocks.find((block) => block.row === 2 && block.column === 2)).toMatchObject({
      kind: "cell",
      text: "链接 <script>alert(1)</script>",
      coordinate: { kind: "cell", sheet: "markdown", row: 2, column: 2 },
    });
    expect(parsed.blocks.some((block) => block.text.includes("example.test/private"))).toBe(false);
    expect(
      parsed.blocks
        .filter((block) => block.locator.kind === "record")
        .every(
          (block) =>
            block.locator.kind === "record" &&
            block.locator.dataset === "markdown" &&
            /^lines:[1-9][0-9]*-[1-9][0-9]*$/u.test(block.locator.stableRecordKey),
        ),
    ).toBe(true);
  });

  it("keeps Markdown source blocks separate from 512-code-point text blocks", () => {
    const body = "😀".repeat(513);
    const parsed = parseTextPlain(
      new TextEncoder().encode(body),
      context("text-plain", "text/plain", "markdown"),
    );
    expect(parsed.blocks).toHaveLength(1);
    expect(Array.from(parsed.blocks[0]!.text)).toHaveLength(513);
    expect(parsed.blocks[0]).toMatchObject({
      locator: { kind: "record", dataset: "markdown", stableRecordKey: "lines:1-1" },
      coordinate: { kind: "record", dataset: "markdown", row: 1 },
    });

    const normalized = convertParsedDocument(parsed, { strategyVersion: "markdown-chunk-test-v1" });
    const chunks = normalized.document.textBlocks.filter(
      (block) => block.sourceBlockId === parsed.blocks[0]!.blockId,
    );
    expect(chunks.map((block) => Array.from(block.text).length)).toEqual([512, 1]);
    expect(normalized.document.sourceSegments).toHaveLength(1);
    expect(normalized.document.sourceSegments[0]).toMatchObject({
      locator: { kind: "record", dataset: "markdown", stableRecordKey: "lines:1-1" },
    });
    expect(normalized.document.sourceSegments[0]!.sourceSegmentId).toMatch(
      /^[A-Za-z0-9_]+-[A-Za-z0-9_]+-[A-Za-z0-9_]+$/u,
    );
  });

  it.each([
    ["empty", new Uint8Array()],
    ["whitespace-only", new TextEncoder().encode(" \r\n\t\n\u00a0")],
  ])("rejects %s plain text without a partial success", (_name, bytes) => {
    expect(codeOf(() => parseTextPlain(bytes, context("text-plain", "text/plain")))).toBe(
      "FORMAT_INVALID",
    );
  });

  it("rejects invalid UTF-8 plain text", () => {
    expect(
      codeOf(() =>
        parseTextPlain(new Uint8Array([0x66, 0x80]), context("text-plain", "text/plain")),
      ),
    ).toBe("INPUT_ENCODING_INVALID");
  });

  it("enforces plain-text input, block and paragraph field limits", () => {
    expect(
      codeOf(() =>
        parseTextPlain(new TextEncoder().encode("abc"), context("text-plain", "text/plain"), {
          ...DEFAULT_DOCUMENT_CONVERSION_RESOURCE_POLICY_V1,
          maxInputBytes: 2,
        }),
      ),
    ).toBe("INPUT_LIMIT_EXCEEDED");
    expect(
      codeOf(() =>
        parseTextPlain(
          new TextEncoder().encode("一\n\n二\n\n三"),
          context("text-plain", "text/plain"),
          { ...DEFAULT_DOCUMENT_CONVERSION_RESOURCE_POLICY_V1, maxOutputBlocks: 2 },
        ),
      ),
    ).toBe("OUTPUT_LIMIT_EXCEEDED");
    const maximum = parseTextPlain(
      new TextEncoder().encode("x".repeat(200_000)),
      context("text-plain", "text/plain"),
    );
    expect(maximum.blocks[0]?.text).toHaveLength(200_000);
    expect(
      codeOf(() =>
        parseTextPlain(
          new TextEncoder().encode("x".repeat(200_001)),
          context("text-plain", "text/plain"),
        ),
      ),
    ).toBe("OUTPUT_LIMIT_EXCEEDED");
  });

  it("lists the conversions of one exact source and projects only the safe failure summary", async () => {
    const authorization = AuthorizationContextV2Schema.parse({
      schemaVersion: "2",
      authorizationContextRef: {
        kind: "authorization-context",
        reference: { entityId: "auth_1", versionId: "v1" },
      },
      actorId: "actor_1",
      projectId: "project_1",
      grantedActions: ["read-project-business-facts", "register-source-and-monitoring"],
      spatialScopeRefs: source.spatialScopeRefs,
      sourceAccessGrantRefs: [source.sourceAccessGrantRef],
      authorizationPolicyRef: { entityId: "access-policy", versionId: "v1" },
      decidedAt: "2030-01-01T00:00:00.000Z",
      invocation: { kind: "human" },
    });
    const bytes = new TextEncoder().encode("指标,备注\n盾构,稳定\n");
    let diagnosticBytes: Uint8Array | undefined;
    const contextSource = {
      resolveSourceProcessingInput: async (): Promise<ContextSourceResultV1> => ({
        kind: "succeeded",
        result: { kind: "source-processing-input", input: source },
      }),
      resolveSourceVersionForRead: async (): Promise<ContextSourceResultV1> => ({
        kind: "succeeded",
        result: { kind: "source-processing-input", input: source },
      }),
      registerSegments: async (): Promise<ContextSourceResultV1> =>
        ({
          kind: "succeeded",
          result: {
            kind: "source-segment-set",
            segmentSet: {
              sourceSegmentSetRef: {
                kind: "source-segment-set",
                reference: { entityId: "segments_1", versionId: "v1" },
              },
            },
          },
        }) as unknown as ContextSourceResultV1,
    } as unknown as EngineeringContextSourceRegistryV1;
    const artifactStore: ArtifactStoreV1 = {
      async open(): Promise<ArtifactReadHandleV1> {
        const content = diagnosticBytes ?? bytes;
        return {
          manifest: {
            artifactRef: source.sourceArtifactRef,
            mediaType: "text/csv",
          },
          content: (async function* () {
            yield content;
          })(),
          completed: Promise.resolve({} as never),
        } as unknown as ArtifactReadHandleV1;
      },
      async put(
        command: ArtifactPutCommandV1,
        content: AsyncIterable<Uint8Array>,
      ): Promise<ArtifactPutResultV1> {
        if (command.artifactKind === "diagnostic") {
          const chunks: Uint8Array[] = [];
          for await (const chunk of content) chunks.push(chunk);
          const size = chunks.reduce((total, chunk) => total + chunk.byteLength, 0);
          const merged = new Uint8Array(size);
          let offset = 0;
          for (const chunk of chunks) {
            merged.set(chunk, offset);
            offset += chunk.byteLength;
          }
          diagnosticBytes = merged;
        }
        return {
          artifactRef: {
            kind:
              command.artifactKind === "diagnostic"
                ? ("diagnostic-artifact" as const)
                : ("content-artifact" as const),
            reference: {
              entityId: command.artifactId,
              versionId: `sha256:${"c".repeat(64)}`,
            },
          },
          manifest: {} as never,
          manifestSha256: "a".repeat(64),
          replayed: false,
          deduplicated: false,
        };
      },
    };
    const adapter = new StructuredDocumentConversionAdapter({
      contextSource,
      artifactStore,
      qualityPolicyRef: { entityId: "quality-policy", versionId: "v1" },
      converterDeploymentRef: { entityId: "converter", versionId: "v1" },
    });
    const failed = await adapter.convert(
      StructuredDocumentConversionCommandV1Schema.parse({
        schemaVersion: "1",
        conversionId: "conversion_fail_1",
        idempotencyKey: "conversion_fail_1",
        runId: "run_1",
        threadId: "thread_1",
        issuedAt: "2030-01-01T00:00:00.000Z",
        deadlineAt: "2030-01-01T01:00:00.000Z",
        projectId: "project_1",
        actorId: "actor_1",
        authorization,
        sourceVersionRef: source.sourceVersionRef,
        sourceArtifactRef: source.sourceArtifactRef,
        mediaType: "text/csv",
        input: { kind: "text-pdf" },
        conversionPolicyRef: { entityId: "document-conversion-policy", versionId: "1" },
        qualityPolicyRef: { entityId: "quality-policy", versionId: "v1" },
        converterDeploymentRef: { entityId: "converter", versionId: "v1" },
      }),
    );
    expect(failed).toMatchObject({ kind: "failed", error: { code: "TERMINAL_FAILURE" } });
    const listed = await adapter.listBySourceVersion({
      projectId: "project_1",
      sourceVersionRef: source.sourceVersionRef,
      limit: 10,
    });
    expect(listed).toHaveLength(1);
    expect(listed[0]?.status).toBe("failed");
    const summary = await adapter.readFailureSummary({
      projectId: "project_1",
      conversionRef: listed[0]!.conversionRef,
      actorId: "actor_1",
      requestedAt: "2030-01-01T01:00:00.000Z",
      authorization,
    });
    expect(summary?.reasonCode).toBe("MINERU_DEPLOYMENT_NOT_FOUND");
    expect(summary).not.toHaveProperty("sourceSegmentId");
    const otherSource = await adapter.listBySourceVersion({
      projectId: "project_1",
      sourceVersionRef: {
        kind: "source-version",
        reference: { entityId: "other_source", versionId: "v1" },
      },
      limit: 10,
    });
    expect(otherSource).toHaveLength(0);
  });

  it("converts through the C11/C04 seam and replays the same in-memory result", async () => {
    const authorization = AuthorizationContextV2Schema.parse({
      schemaVersion: "2",
      authorizationContextRef: {
        kind: "authorization-context",
        reference: { entityId: "auth_1", versionId: "v1" },
      },
      actorId: "actor_1",
      projectId: "project_1",
      grantedActions: ["read-project-business-facts", "register-source-and-monitoring"],
      spatialScopeRefs: source.spatialScopeRefs,
      sourceAccessGrantRefs: [source.sourceAccessGrantRef],
      authorizationPolicyRef: { entityId: "access-policy", versionId: "v1" },
      decidedAt: "2030-01-01T00:00:00.000Z",
      invocation: { kind: "human" },
    });
    const input: SourceProcessingInputV1 = source;
    const contextSource = {
      resolveSourceProcessingInput: async (): Promise<ContextSourceResultV1> => ({
        kind: "succeeded",
        result: { kind: "source-processing-input", input },
      }),
      resolveSourceVersionForRead: async (): Promise<ContextSourceResultV1> => ({
        kind: "succeeded",
        result: { kind: "source-processing-input", input },
      }),
      registerSegments: async (): Promise<ContextSourceResultV1> => {
        segmentCount += 1;
        return {
          kind: "succeeded",
          result: {
            kind: "source-segment-set",
            segmentSet: {
              sourceSegmentSetRef: {
                kind: "source-segment-set",
                reference: { entityId: "segments_1", versionId: "v1" },
              },
            },
          },
        } as unknown as ContextSourceResultV1;
      },
    } as unknown as EngineeringContextSourceRegistryV1;
    const bytes = new TextEncoder().encode("指标,备注\n盾构,稳定\n");
    let openCount = 0;
    let putCount = 0;
    let segmentCount = 0;
    let completedReads = 0;
    let diagnostic: Record<string, unknown> | undefined;
    const artifactStore: ArtifactStoreV1 = {
      async open(): Promise<ArtifactReadHandleV1> {
        openCount += 1;
        return {
          manifest: {
            artifactRef: source.sourceArtifactRef,
            mediaType: "text/csv",
          },
          content: (async function* () {
            yield bytes;
            completedReads += 1;
          })(),
          completed: Promise.resolve({} as never),
        } as unknown as ArtifactReadHandleV1;
      },
      async put(
        command: ArtifactPutCommandV1,
        content: AsyncIterable<Uint8Array>,
      ): Promise<ArtifactPutResultV1> {
        putCount += 1;
        if (command.artifactKind === "diagnostic") {
          const chunks: Uint8Array[] = [];
          for await (const chunk of content) chunks.push(chunk);
          const bytes = new Uint8Array(chunks.reduce((size, chunk) => size + chunk.byteLength, 0));
          let offset = 0;
          for (const chunk of chunks) {
            bytes.set(chunk, offset);
            offset += chunk.byteLength;
          }
          diagnostic = JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
        }
        const artifactRef =
          command.artifactKind === "diagnostic"
            ? {
                kind: "diagnostic-artifact" as const,
                reference: { entityId: command.artifactId, versionId: "v1" },
              }
            : {
                kind: "content-artifact" as const,
                reference: { entityId: command.artifactId, versionId: "v1" },
              };
        return {
          artifactRef,
          manifest: {} as never,
          manifestSha256: "a".repeat(64),
          replayed: false,
          deduplicated: false,
        };
      },
    };
    const command = StructuredDocumentConversionCommandV1Schema.parse({
      schemaVersion: "1",
      conversionId: "conversion_1",
      idempotencyKey: "conversion_idempotency_1",
      runId: "run_1",
      threadId: "thread_1",
      issuedAt: "2030-01-01T00:00:00.000Z",
      deadlineAt: "2030-01-01T01:00:00.000Z",
      projectId: "project_1",
      actorId: "actor_1",
      authorization,
      sourceVersionRef: source.sourceVersionRef,
      sourceArtifactRef: source.sourceArtifactRef,
      mediaType: "text/csv",
      input: { kind: "csv" },
      conversionPolicyRef: { entityId: "document-conversion-policy", versionId: "1" },
      qualityPolicyRef: { entityId: "quality-policy", versionId: "v1" },
      converterDeploymentRef: { entityId: "converter", versionId: "v1" },
    });
    const adapter = new StructuredDocumentConversionAdapter({
      contextSource,
      artifactStore,
      qualityPolicyRef: { entityId: "quality-policy", versionId: "v1" },
      converterDeploymentRef: { entityId: "converter", versionId: "v1" },
    });
    const blocked = await adapter.convert(
      StructuredDocumentConversionCommandV1Schema.parse({
        ...command,
        conversionId: "conversion_blocked",
        idempotencyKey: "conversion_idempotency_blocked",
        conversionPolicyRef: { entityId: "wrong-policy", versionId: "1" },
      }),
    );
    expect(blocked).toMatchObject({ kind: "failed", error: { code: "BUSINESS_BLOCKED" } });
    expect(openCount).toBe(0);
    const first = await adapter.convert(command);
    expect(first.kind).toBe("succeeded");
    const second = await adapter.convert(command);
    expect(second).toEqual(first);
    expect(
      await adapter.convert({
        ...command,
        authorization: {
          ...authorization,
          authorizationContextRef: {
            kind: "authorization-context",
            reference: { entityId: "current-auth", versionId: "1" },
          },
          decidedAt: "2030-01-01T00:01:00.000Z",
        },
      }),
    ).toEqual(first);
    expect(openCount).toBe(1);
    expect(putCount).toBe(1);
    expect(segmentCount).toBe(1);
    const failedConversion = await adapter.convert(
      StructuredDocumentConversionCommandV1Schema.parse({
        ...command,
        conversionId: "conversion_2",
        idempotencyKey: "conversion_idempotency_2",
        mediaType: "text/csv",
        input: { kind: "text-pdf" },
      }),
    );
    expect(failedConversion).toMatchObject({ kind: "failed", error: { code: "TERMINAL_FAILURE" } });
    expect(diagnostic).toMatchObject({
      reasonCode: "MINERU_DEPLOYMENT_NOT_FOUND",
      retryable: false,
      inputBytes: bytes.byteLength,
    });
    expect(segmentCount).toBe(1);
    expect(putCount).toBe(2);
    const mismatchedMedia = await adapter.convert({
      ...command,
      conversionId: "conversion_media_mismatch",
      idempotencyKey: "conversion_media_mismatch",
      mediaType: "application/pdf",
    });
    expect(mismatchedMedia).toMatchObject({ kind: "failed" });
    expect(completedReads).toBe(openCount);
    if (first.kind !== "succeeded") return;
    const read = await adapter.read(
      StructuredDocumentConversionQueryV1Schema.parse({
        schemaVersion: "1",
        queryId: "query_1",
        projectId: "project_1",
        actorId: "actor_1",
        requestedAt: "2030-01-01T01:00:00.000Z",
        authorization,
        conversionRef: first.result.conversionRef,
      }),
    );
    expect(read).toMatchObject({
      kind: "succeeded",
      result: { conversion: { status: "succeeded", runId: "run_1", threadId: "thread_1" } },
    });
  });
});
