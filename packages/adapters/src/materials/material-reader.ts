import type { ContentArtifactRefV1 } from "@riskflow/contracts/ports";
import type { SourceSegmentLocatorV1 } from "@riskflow/core/engineering-data/context-source";
import type { MaterialParseResultRefV1, OwnerScopeV2 } from "@riskflow/contracts/common";
import type {
  ArtifactManifestReaderV1,
  ArtifactReadHandleV1,
  ArtifactStoreV1,
} from "@riskflow/core/artifacts";
import {
  MaterialError,
  type MaterialReaderV1,
  type MaterialReadRequestV1,
  type MaterialReadResultV1,
  type MaterialPublicationLookupV1,
  type MaterialDocumentReadPortV1,
  type MaterialReadStoreV1,
} from "@riskflow/core/materials";
import {
  PersistedStructuredDocumentJsonLdSchema,
  STRUCTURED_DOCUMENT_JSON_LD_MAX_BYTES_V1,
  type MaterialTextBlockV2,
  type TableFieldV1,
} from "@riskflow/core/engineering-data/document-conversion";
import { isDeepStrictEqual } from "node:util";
import {
  FileEvidenceReferenceV2Schema,
  MaterialParseResultRefV1Schema,
} from "@riskflow/contracts/common";
import {
  MaterialDocumentQueryV1Schema,
  MaterialDocumentResultV1Schema,
} from "@riskflow/contracts/engineering-workspace";
import {
  mapStructuredDocumentContentBlocks,
  pageDocumentBlocks,
} from "../engineering-data/context-source/source-document-reader.js";
import type {
  PublishedMaterialRetrievalSourceReaderV2,
  RetrievalMemberSourceV2,
} from "@riskflow/core/retrieval";

const blockFileEvidence = (
  block: MaterialTextBlockV2,
  originalRef: MaterialReadRequestV1["originalRef"],
  parseResultRef: NonNullable<MaterialReadRequestV1["parseResultRef"]>,
  field?: TableFieldV1,
) => {
  const coordinate = block.coordinate;
  if (coordinate?.kind === "cell" && !field) throw new TypeError("MATERIAL_TABLE_SOURCE_MISSING");
  return FileEvidenceReferenceV2Schema.parse({
    kind: "file",
    originalRef,
    parseResultRef,
    locator: {
      sourceSegmentId: block.sourceSegmentId,
      location:
        coordinate?.kind === "cell"
          ? {
              kind: "table",
              sheet: coordinate.sheet,
              table: field!.tableId,
              rowRange: { start: coordinate.row, end: coordinate.row + coordinate.rowSpan - 1 },
              columnRange: {
                start: coordinate.column,
                end: coordinate.column + coordinate.columnSpan - 1,
              },
            }
          : coordinate?.kind === "record"
            ? {
                kind: "record",
                dataset: coordinate.dataset,
                stableRecordKey: String(coordinate.row),
              }
            : {
                kind: "document",
                headingPath: block.headingPath,
                ...(coordinate?.kind === "page" ? { pageNumber: coordinate.pageNumber } : {}),
              },
    },
  });
};

export class MaterialArtifactReaderV1 {
  constructor(
    private readonly materials: MaterialReaderV1,
    private readonly artifacts: ArtifactStoreV1,
    private readonly readManifest: ArtifactManifestReaderV1,
    private readonly readLegacySegmentLocator: (
      ownerScope: OwnerScopeV2,
      parseResultRef: MaterialParseResultRefV1,
      sourceSegmentId: string,
    ) => Promise<SourceSegmentLocatorV1 | undefined>,
  ) {}

  async #open(
    material: MaterialReadResultV1,
    artifactRef: ContentArtifactRefV1,
    request: MaterialReadRequestV1,
    maximumBytes?: number,
  ): Promise<ArtifactReadHandleV1> {
    const authorization = material.access.context;
    const manifest = await this.readManifest(authorization.projectId, artifactRef);
    if (manifest === undefined) throw new MaterialError("AUTHORIZATION_DENIED");
    if (maximumBytes !== undefined && manifest.content.byteLength > maximumBytes)
      throw new RangeError("MATERIAL_PARSED_DOCUMENT_TOO_LARGE");
    return this.artifacts.open({
      schemaVersion: "1",
      requestId: request.invocationId,
      idempotencyKey: request.invocationId,
      artifactRef,
      authorization,
      projectId: authorization.projectId,
      actorId: authorization.actorId,
      requestedAt: authorization.decidedAt,
      purposeCode: manifest.purposeCode,
      requiredCapability:
        material.original.ownerScope.kind === "project"
          ? "engineering-data.read"
          : "material-library.read",
      materialAccessDecisions: [material.access],
    });
  }

  async openOriginal(request: MaterialReadRequestV1) {
    const material = await this.materials.read({
      principal: request.principal,
      invocationId: request.invocationId,
      originalRef: request.originalRef,
      ...(request.frozenDecision === undefined ? {} : { frozenDecision: request.frozenDecision }),
    });
    return {
      material,
      artifact: await this.#open(material, material.original.artifactRef, request),
    };
  }

  async openParsed(request: MaterialReadRequestV1, maximumBytes?: number) {
    const material = await this.materials.read(request);
    const parseResult = material.parseResult;
    if (parseResult?.status !== "succeeded") throw new MaterialError("BUSINESS_BLOCKED");
    return {
      material: { ...material, parseResult },
      artifact: await this.#open(material, parseResult.documentArtifactRef, request, maximumBytes),
    };
  }

  async readParsedDocument(request: MaterialReadRequestV1) {
    const { material, artifact } = await this.openParsed(
      request,
      STRUCTURED_DOCUMENT_JSON_LD_MAX_BYTES_V1,
    );
    void artifact.completed.catch(() => undefined);
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    for await (const chunk of artifact.content) {
      bytes += chunk.byteLength;
      if (bytes > STRUCTURED_DOCUMENT_JSON_LD_MAX_BYTES_V1)
        throw new RangeError("MATERIAL_PARSED_DOCUMENT_TOO_LARGE");
      chunks.push(chunk);
    }
    await artifact.completed;
    const document = PersistedStructuredDocumentJsonLdSchema.parse(
      JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks))),
    );
    if (
      document.schemaVersion === "2" &&
      (document.metadata.binding.materialId !== material.original.materialId ||
        !isDeepStrictEqual(document.metadata.binding.ownerScope, material.original.ownerScope) ||
        !isDeepStrictEqual(document.metadata.binding.originalRef, material.original.originalRef) ||
        !isDeepStrictEqual(
          document.metadata.binding.parseResultRef,
          material.parseResult.parseResultRef,
        ) ||
        !isDeepStrictEqual(
          document.metadata.binding.sourceArtifactRef,
          material.original.artifactRef,
        ) ||
        !isDeepStrictEqual(document.metadata.binding.parserRef, material.parseResult.parserRef) ||
        !isDeepStrictEqual(document.metadata.binding.policyRef, material.parseResult.policyRef) ||
        !isDeepStrictEqual(document.metadata.segmentSetRef, material.parseResult.segmentSetRef))
    )
      throw new TypeError("MATERIAL_PARSED_DOCUMENT_BINDING_MISMATCH");
    return { material, document };
  }

  async readCompilationSource(request: MaterialReadRequestV1) {
    const { material, document } = await this.readParsedDocument(request);
    const block = document.textBlocks.find((item) => item.text.trim() && item.sourceSegmentId);
    const parse = material.parseResult;
    if (!block || parse?.status !== "succeeded") throw new MaterialError("BUSINESS_BLOCKED");
    const locator =
      document.schemaVersion === "2"
        ? document.sourceSegments.find(
            (segment) => segment.sourceSegmentId === block.sourceSegmentId,
          )?.locator
        : await this.readLegacySegmentLocator(
            material.original.ownerScope,
            parse.parseResultRef,
            block.sourceSegmentId,
          );
    if (!locator) throw new MaterialError("BUSINESS_BLOCKED");
    return {
      material,
      evidence: FileEvidenceReferenceV2Schema.parse({
        kind: "file",
        originalRef: material.original.originalRef,
        parseResultRef: parse.parseResultRef,
        locator: { sourceSegmentId: block.sourceSegmentId, location: locator },
      }),
    };
  }

  async readFileEvidence(input: {
    principal: MaterialReadRequestV1["principal"];
    invocationId: string;
    evidence: ReturnType<typeof FileEvidenceReferenceV2Schema.parse>;
  }) {
    const evidence = FileEvidenceReferenceV2Schema.parse(input.evidence);
    const { material, document } = await this.readParsedDocument({
      principal: input.principal,
      invocationId: input.invocationId,
      originalRef: evidence.originalRef,
      parseResultRef: evidence.parseResultRef,
    });
    const blocks = document.textBlocks.filter(
      (block) => block.sourceSegmentId === evidence.locator.sourceSegmentId,
    );
    const locator =
      document.schemaVersion === "2"
        ? document.sourceSegments.find(
            (segment) => segment.sourceSegmentId === evidence.locator.sourceSegmentId,
          )?.locator
        : await this.readLegacySegmentLocator(
            material.original.ownerScope,
            evidence.parseResultRef,
            evidence.locator.sourceSegmentId,
          );
    if (!locator || !isDeepStrictEqual(locator, evidence.locator.location) || !blocks.length)
      throw new MaterialError("BUSINESS_BLOCKED");
    return { material, evidence, blocks };
  }
}

/** 公共正文从C16精确发布和C04成果读取，不借工程来源身份或当前解析替换。 */
export class MaterialDocumentReaderV1 implements MaterialDocumentReadPortV1 {
  constructor(
    private readonly store: MaterialReadStoreV1,
    private readonly reader: MaterialReaderV1,
    private readonly artifacts: MaterialArtifactReaderV1,
    private readonly publications: MaterialPublicationLookupV1,
  ) {}

  async #systemOriginal(originalRef: MaterialReadRequestV1["originalRef"]) {
    const original = await this.store.readOriginal(originalRef);
    if (original?.ownerScope.kind !== "system") throw new MaterialError("AUTHORIZATION_DENIED");
    return original;
  }
  async openOriginal(input: Parameters<MaterialDocumentReadPortV1["openOriginal"]>[0]) {
    await this.#systemOriginal(input.originalRef);
    const read = await this.artifacts.openOriginal({
      ...input,
      principal: { sessionToken: input.sessionToken },
    });
    return { original: read.material.original, artifact: read.artifact };
  }
  async read(input: Parameters<MaterialDocumentReadPortV1["read"]>[0]) {
    await this.#systemOriginal(input.originalRef);
    const query = MaterialDocumentQueryV1Schema.parse(input.query);
    const request = {
      originalRef: input.originalRef,
      invocationId: input.invocationId,
      principal: { sessionToken: input.sessionToken },
    };
    if (query.kind === "original") throw new MaterialError("BUSINESS_BLOCKED");
    if (query.kind === "metadata") {
      const material = await this.reader.read(request);
      const [item, metadata, publication] = await Promise.all([
        this.store.readItem(material.original.materialId),
        this.store.readMetadata(material.original.materialId),
        this.publications.readPublicationForOriginal(
          material.original.materialId,
          material.original.originalRef,
        ),
      ]);
      return MaterialDocumentResultV1Schema.parse({
        kind: "metadata",
        original: material.original,
        item,
        metadata,
        ...(material.parseResult ? { currentParse: material.parseResult } : {}),
        ...(publication ? { publication } : {}),
      });
    }
    const { cursor, ...selection } = query;
    const binding = { originalRef: input.originalRef, query: selection };
    let position: unknown;
    if (cursor) {
      try {
        const value = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
        if (!isDeepStrictEqual(value.binding, binding)) throw new Error("cursor binding");
        position = value.position;
      } catch {
        throw new MaterialError("BUSINESS_BLOCKED");
      }
    }
    const encode = (position: MaterialParseResultRefV1 | number) =>
      Buffer.from(JSON.stringify({ binding, position })).toString("base64url");
    if (query.kind === "parses") {
      await this.reader.read(request);
      const after =
        position === undefined ? undefined : MaterialParseResultRefV1Schema.safeParse(position);
      if (!this.store.readParseHistory || (after !== undefined && !after.success))
        throw new MaterialError("BUSINESS_BLOCKED");
      const items = await this.store.readParseHistory(
        input.originalRef,
        after?.success ? after.data : undefined,
        query.limit + 1,
      );
      return MaterialDocumentResultV1Schema.parse({
        kind: "parses",
        items: items.slice(0, query.limit),
        ...(items.length > query.limit
          ? { nextCursor: encode(items[query.limit - 1]!.parseResultRef) }
          : {}),
      });
    }
    if (
      position !== undefined &&
      (typeof position !== "number" || !Number.isSafeInteger(position) || position < 0)
    )
      throw new MaterialError("BUSINESS_BLOCKED");
    const parseResultRef = {
      kind: "material-parse-result" as const,
      reference: { entityId: query.parseResultId, versionId: query.parseResultVersionId },
    };
    const { document } = await this.artifacts.readParsedDocument({ ...request, parseResultRef });
    let blocks = mapStructuredDocumentContentBlocks(document, {
      ...(query.tableId === undefined ? {} : { tableId: query.tableId }),
      ...(query.rowOffset === undefined ? {} : { rowOffset: query.rowOffset }),
    });
    if (query.tableId && !blocks.length) throw new MaterialError("BUSINESS_BLOCKED");
    if (query.sourceSegmentId) {
      const index = blocks.findIndex((block) => block.sourceSegmentId === query.sourceSegmentId);
      if (index < 0) throw new MaterialError("BUSINESS_BLOCKED");
      blocks = blocks.slice(index);
    }
    const offset = (position as number | undefined) ?? 0;
    const page = pageDocumentBlocks(blocks, offset, query.limit);
    return MaterialDocumentResultV1Schema.parse({
      kind: "content",
      originalRef: input.originalRef,
      parseResultRef,
      blocks: page,
      totalBlocks: blocks.length,
      ...(offset + page.length < blocks.length ? { nextCursor: encode(offset + page.length) } : {}),
    });
  }
}

export class MaterialRetrievalSourceReaderV2 implements PublishedMaterialRetrievalSourceReaderV2 {
  constructor(
    private readonly publications: MaterialPublicationLookupV1,
    private readonly artifacts: MaterialArtifactReaderV1,
  ) {}

  async readExact(input: Parameters<PublishedMaterialRetrievalSourceReaderV2["readExact"]>[0]) {
    const publication = await this.publications.readPublication(input.publicationRef);
    if (!publication || publication.status !== "published")
      throw new MaterialError("BUSINESS_BLOCKED");
    const { material, document } = await this.artifacts.readParsedDocument({
      principal: input.principal,
      invocationId: input.invocationId,
      originalRef: publication.originalRef,
      parseResultRef: publication.parseResultRef,
    });
    if (material.original.ownerScope.kind !== "system") throw new MaterialError("BUSINESS_BLOCKED");
    const source = {
      kind: "published-material" as const,
      ownerScope: { kind: "system" as const },
      materialId: publication.materialId,
      publicationRef: publication.publicationRef,
      originalRef: publication.originalRef,
      parseResultRef: publication.parseResultRef,
    };
    const gridKey = (sheet: string, row: number, column: number) =>
      JSON.stringify([sheet, row, column]);
    const fields = new Map<string, TableFieldV1>();
    const firstRows = new Map<string, number>();
    const firstRowFields = new Map<string, TableFieldV1[]>();
    const tableKey = (field: TableFieldV1) => JSON.stringify([field.sheet, field.tableId]);
    for (const field of document.tableFields ?? []) {
      const key = gridKey(field.sheet, field.row, field.column);
      if (fields.has(key) && fields.get(key)!.tableId !== field.tableId)
        throw new TypeError("MATERIAL_TABLE_COORDINATE_AMBIGUOUS");
      fields.set(key, field);
      const table = tableKey(field);
      const first = firstRows.get(table);
      if (first === undefined || field.row < first) {
        firstRows.set(table, field.row);
        firstRowFields.set(table, [field]);
      } else if (field.row === first) firstRowFields.get(table)!.push(field);
    }
    const cells = new Map<string, MaterialTextBlockV2>();
    for (const block of document.textBlocks)
      if (block.coordinate?.kind === "cell") {
        const coordinate = block.coordinate;
        const key = gridKey(coordinate.sheet, coordinate.row, coordinate.column);
        if (!cells.has(key)) cells.set(key, block);
      }
    const evidenceFor = (block: MaterialTextBlockV2) => {
      const coordinate = block.coordinate;
      return blockFileEvidence(
        block,
        source.originalRef,
        source.parseResultRef,
        coordinate?.kind === "cell"
          ? fields.get(gridKey(coordinate.sheet, coordinate.row, coordinate.column))
          : undefined,
      );
    };
    const members: { source: RetrievalMemberSourceV2; text: string }[] = [];
    for (const block of document.textBlocks) {
      if (!block.text.trim()) continue;
      const contexts: MaterialTextBlockV2[] = [];
      const labels: string[] = [];
      if (block.coordinate?.kind === "cell") {
        const coordinate = block.coordinate;
        const field = fields.get(gridKey(coordinate.sheet, coordinate.row, coordinate.column));
        if (!field) throw new TypeError("MATERIAL_TABLE_SOURCE_MISSING");
        for (const header of firstRowFields.get(tableKey(field)) ?? []) {
          const start = header.mergedRange?.startColumn ?? header.column;
          const end = header.mergedRange?.endColumn ?? header.column;
          if (header.row === coordinate.row || coordinate.column < start || coordinate.column > end)
            continue;
          const context = cells.get(gridKey(header.sheet, header.row, header.column));
          if (context) {
            contexts.push(context);
            labels.push(String(header.value ?? ""));
          }
        }
      }
      const text = [...block.headingPath, ...labels, block.text].join("\n");
      if (
        Buffer.byteLength(text, "utf8") > input.policy.memberByteLimit ||
        members.length >= input.policy.memberLimit
      )
        throw new RangeError("MATERIAL_RETRIEVAL_SOURCE_LIMIT");
      members.push({
        source: {
          kind: "material-text",
          blockId: block.blockId,
          ownerScope: { kind: "system" },
          materialId: source.materialId,
          publicationRef: source.publicationRef,
          evidence: evidenceFor(block),
          ...(contexts.length ? { contextEvidence: contexts.map(evidenceFor) } : {}),
        },
        text,
      });
    }
    return {
      source,
      members,
      authorization: material.access.context,
      materialAccessDecisions: [material.access],
      parentArtifactRefs: [material.original.artifactRef, material.parseResult.documentArtifactRef],
    };
  }
}
