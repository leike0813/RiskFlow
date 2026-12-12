import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { TextEncoder, TextDecoder } from "node:util";
import { URLSearchParams } from "node:url";
import {
  createDeploymentProjectRulesV1,
  createDeploymentRuleFactExtractionV1,
  createDeploymentRuleFactSourceReaderV1,
  createDeploymentIdentificationRuleFactSourcesV1,
  createDeploymentIdentificationRuleFactsV1,
} from "./composition/project-rules.mjs";
import {
  createDeploymentGovernedIdentificationInputV2,
  createDeploymentGovernedRuleRuntimeV2,
  createDeploymentRuleTargetReaderV2,
  createReviewInputAuthorizer,
} from "./composition/identification.mjs";
import { IDENTIFICATION_KNOWLEDGE_CANDIDATE_PURPOSE_V1 } from "../../packages/adapters/dist/identification-knowledge/index.js";
import { PostgresReviewAuditAdapter } from "../../packages/adapters/dist/review-audit/index.js";
import {
  startIdentificationKnowledgeFixture,
  processModelPackage,
  riskMechanismPackage,
  standardLibraryPackage,
  caseLibraryPackage,
  retrievalEvidenceBasePackage,
} from "../../packages/adapters/test/identification-knowledge/fixture.ts";
import {
  freezeIdentificationPreparation,
  completeCleaningTask,
  CLEANING_TEST_TIMESTAMP,
} from "../../packages/adapters/test/engineering-data/cleaning/fixture.ts";
import { createDeploymentMaterialsV1 } from "./composition/materials.mjs";
import {
  MaterialArtifactReaderV1,
  MaterialRetrievalSourceReaderV2,
} from "../../packages/adapters/dist/materials/material-reader.js";
import { MaterialReaderV1, MaterialError } from "../../packages/core/dist/materials/index.js";
import { AccessServiceError } from "../../packages/core/dist/access/index.js";
import { importMaterialPackageV1 } from "./import-material-package.mjs";
import { convertMaterialDocument } from "../../packages/core/dist/engineering-data/document-conversion/index.js";
import { buildApi, HTTP_COOKIE_NAME_V1 } from "../../apps/api/dist/index.js";
import {
  createDeploymentCheckpointValidatorV1,
  createDeploymentAuthorizedArtifactStoreV1,
  createDeploymentAuthorizedModelGatewayV1,
  createDeploymentAuthorizationScopeV1,
  createDeploymentRetrievalQualityGateV1,
} from "./start.mjs";
import {
  VersionedHybridRetrievalProjectionHandler,
  createIdentificationContextComposition,
  createIdentificationGraphComposition,
  createRiskFlowGraphComposition,
} from "../../apps/worker/dist/index.js";
import { reviewPolicy as syntheticRetrievalReviewPolicy } from "../../apps/worker/test/identification/context/fixture.ts";
import {
  PostgresRetrievalAdapter,
  RetrievalFrozenFactReaderV2,
  QdrantRetrievalProjection,
} from "../../packages/adapters/dist/retrieval/index.js";
import { createPostgresIdempotentConsumer } from "../../packages/adapters/dist/postgres/index.js";
import { startQdrantRetrievalFixture } from "../../packages/adapters/test/retrieval/qdrant-container.ts";
import {
  retrievalAcceptancePolicy,
  loadRetrievalAcceptancePolicy,
} from "../../packages/adapters/test/retrieval/fixture.ts";
import {
  retrievalGenerationRefForV2,
  retrievalMemberText,
  HybridRetrievalService,
} from "../../packages/core/dist/retrieval/index.js";
import { startProjectRuleFixture } from "../../packages/adapters/test/project-rules/fixture.ts";
import {
  createPostgresCheckpointer,
  createPostgresTransactionUnit,
} from "../../packages/adapters/dist/postgres/index.js";
import { createPostgresArtifactReferenceGuard } from "../../packages/adapters/dist/artifacts/index.js";
import { createPostgresWorkflowAdapter } from "../../packages/adapters/dist/workflow/index.js";
import { AgentTaskDefinitionRegistry } from "../../packages/core/dist/agent-runtime/index.js";
import {
  identificationInputSnapshotRefFor,
  resolveIdentificationInputSnapshot,
} from "../../packages/core/dist/identification/graph/index.js";
import { RuleCompilationCommandV1Schema } from "../../packages/contracts/dist/project-rules/index.js";
import {
  StartWorkflowRunCommandV1Schema,
  MODULE_BRANCH_ACTION_V1,
} from "../../packages/contracts/dist/ports/index.js";
import { DEFAULT_DOCUMENT_CONVERSION_RESOURCE_POLICY_V1 } from "../../packages/adapters/dist/engineering-data/document-conversion/index.js";

const ref = (entityId, versionId = "1") => ({ entityId, versionId });

it("公共原文索引按资料段分辨同页表格的相同坐标", async () => {
  const publication = {
    status: "published",
    materialId: "indexed-standard",
    publicationRef: { kind: "knowledge-release", reference: ref("published-standard") },
    originalRef: { kind: "material-original", reference: ref("original") },
    parseResultRef: { kind: "material-parse-result", reference: ref("parse") },
  };
  const tables = [
    { id: "table-a", header: "支护参数", value: "甲" },
    { id: "table-b", header: "监测指标", value: "乙" },
  ];
  const cells = tables.flatMap((table) =>
    [table.header, table.value].map((text, index) => ({
      tableId: table.id,
      row: index + 1,
      text,
    })),
  );
  const document = {
    schemaVersion: "2",
    sourceSegments: tables.map(({ id }) => ({
      sourceSegmentId: id,
      locator: { kind: "table", sheet: "pdf", table: id },
    })),
    tableFields: cells.map(({ tableId, row, text }) => ({
      tableId,
      sheet: "pdf",
      row,
      column: 1,
      value: text,
    })),
    textBlocks: cells.map(({ tableId, row, text }) => ({
      blockId: `${tableId}-${row}`,
      sourceSegmentId: tableId,
      headingPath: [],
      text,
      coordinate: { kind: "cell", sheet: "pdf", row, column: 1, rowSpan: 1, columnSpan: 1 },
    })),
  };
  const artifacts = {
    segmentLocator: MaterialArtifactReaderV1.prototype.segmentLocator,
    async readParsedDocument() {
      return {
        document,
        material: {
          original: { ownerScope: { kind: "system" } },
          parseResult: {},
          access: { context: {} },
        },
      };
    },
  };
  const reader = new MaterialRetrievalSourceReaderV2(
    { readPublication: async () => publication },
    artifacts,
  );
  const { members } = await reader.readExact({
    publicationRef: publication.publicationRef,
    principal: { actorId: "reader" },
    invocationId: "two-public-tables",
    policy: { memberLimit: 100, memberByteLimit: 8192 },
  });
  for (const { id, header } of tables) {
    const member = members.find(({ source }) => source.blockId === `${id}-2`);
    expect(member.text).toContain(header);
    expect(member.text).not.toContain(tables.find((table) => table.id !== id).header);
    expect(member.source.evidence.locator.location.table).toBe(id);
    expect(member.source.contextEvidence.map((item) => item.locator.location.table)).toEqual([id]);
  }
});
const identificationGraphVersion = ref("synthetic-governed-identification-graph");
const riskFlowGraphVersion = ref("synthetic-governed-risk-flow-graph");

describe("工程规则正式部署组合", () => {
  let f;
  let checkpointer;
  let qdrant;
  beforeAll(async () => {
    f = await startProjectRuleFixture();
  }, 120_000);
  afterAll(async () => {
    await checkpointer?.end();
    await qdrant?.stop();
    await f?.close();
  }, 120_000);

  it("预置包从真实工件字节登记新资料与精确解析，保留外部批准并可重投", async () => {
    const transactionUnit = createPostgresTransactionUnit(f.fixture.runtime);
    const foundation = {
      runtime: f.fixture.runtime,
      access: f.materialAccess,
      transactionUnit,
      artifactStore: f.fixture.artifactStore,
      referenceGuard: createPostgresArtifactReferenceGuard({
        db: f.fixture.runtime.db,
        transactionUnit,
        pool: f.fixture.runtime.pool,
      }),
      readArtifactManifest: f.fixture.artifactRegistry.readManifest.bind(
        f.fixture.artifactRegistry,
      ),
    };
    const at = new Date().toISOString();
    const actorId = "c15-admin-account";
    const files = new Map();
    const artifact = (id, bytes) => {
      const reference = {
        kind: "content-artifact",
        reference: ref(id, `sha256:${createHash("sha256").update(bytes).digest("hex")}`),
      };
      files.set(JSON.stringify(reference.reference), bytes);
      return reference;
    };
    const packageRef = artifact(
      "synthetic-package-external-approval",
      new TextEncoder().encode("合成整包外部批准记录"),
    );
    const entries = ["standard", "reference"].map((category, index) => {
      const materialId = `synthetic-package-item-${index}`;
      const originalBytes = new TextEncoder().encode(`合成已批准资料${index}，待甲方复核。`);
      const artifactRef = artifact(`${materialId}:original`, originalBytes);
      const contentHash = createHash("sha256").update(originalBytes).digest("hex");
      const originalRef = {
        kind: "material-original",
        reference: ref(materialId, `sha256:${contentHash}`),
      };
      const parseResultRef = {
        kind: "material-parse-result",
        reference: ref(`${materialId}:parse`),
      };
      const parserRef = ref("synthetic-package-parser"),
        policyRef = ref("synthetic-package-policy");
      // 已审核包的解析正文为显式合成输入；转换/身份绑定、C04、权限与发布事务均真实。
      const converted = convertMaterialDocument(
        {
          schemaVersion: "1",
          inputKind: "text-plain",
          mediaType: "text/plain",
          inputBytes: originalBytes.byteLength,
          blocks: [
            {
              blockId: "paragraph-1",
              kind: "paragraph",
              chapterId: "c1",
              segmentId: "s1",
              text: new TextDecoder().decode(originalBytes),
              headingPath: ["合成正文"],
              locator: { kind: "document", pageNumber: 1, headingPath: ["合成正文"] },
            },
          ],
        },
        {
          ownerScope: { kind: "system" },
          materialId,
          originalRef,
          parseResultRef,
          sourceArtifactRef: artifactRef,
          parserRef,
          policyRef,
        },
        { strategyVersion: "synthetic-package-v1" },
      );
      const documentRef = artifact(
        `${materialId}:document`,
        new TextEncoder().encode(JSON.stringify(converted.jsonLd)),
      );
      return {
        item: {
          materialId,
          ownerScope: { kind: "system" },
          category,
          revision: 1,
          createdBy: actorId,
          createdAt: at,
        },
        original: {
          materialId,
          ownerScope: { kind: "system" },
          originalRef,
          artifactRef,
          contentHash,
          fileName: `${materialId}.txt`,
          mediaType: "text/plain",
          byteLength: originalBytes.byteLength,
          recordedAt: at,
        },
        metadata: {
          materialId,
          revision: 1,
          name: `合成预置资料${index}`,
          documentType: "other",
          audit: { actorId, action: "synthetic-external-approval", recordedAt: at },
        },
        parseResult: {
          status: "succeeded",
          parseResultRef,
          originalRef,
          contentHash,
          parserRef,
          policyRef,
          requestId: parseResultRef.reference.entityId,
          requestSequence: 1,
          requestedAt: at,
          completedAt: at,
          documentArtifactRef: documentRef,
          jsonLdArtifactRef: documentRef,
          segmentSetRef: converted.document.metadata.segmentSetRef,
        },
        visibility: { kind: "library-shared" },
        approval: {
          kind: "preapproved-package",
          packageRef,
          approvalRecord: `合成外部批准${index}`,
          approvedBy: "synthetic-external-reviewer",
          approvedAt: at,
          registeredBy: actorId,
        },
      };
    });
    const bundle = { schemaVersion: "1", packageId: "synthetic-package-batch", items: entries };
    const materials = createDeploymentMaterialsV1({ foundation });
    const input = {
      foundation,
      materials,
      package: bundle,
      principal: { actorId },
      issuedAt: at,
      readArtifact: async (reference) => files.get(JSON.stringify(reference.reference)),
    };
    await expect(
      importMaterialPackageV1({
        ...input,
        package: {
          ...bundle,
          items: [
            {
              ...entries[0],
              approval: { ...entries[0].approval, registeredBy: "another-account" },
            },
          ],
        },
      }),
    ).rejects.toThrow("MATERIAL_PACKAGE_REGISTRAR_MISMATCH");
    await expect(
      importMaterialPackageV1({ ...input, readArtifact: async () => new Uint8Array([1]) }),
    ).rejects.toThrow("MATERIAL_PACKAGE_ARTIFACT_MISMATCH");
    expect(await materials.store.readItem(entries[0].item.materialId)).toBeUndefined();
    const result = await importMaterialPackageV1(input);
    expect(result.items).toHaveLength(2);
    expect(await importMaterialPackageV1(input)).toEqual(result);
    for (const [index, entry] of entries.entries()) {
      const registered = await materials.store.readOriginal(entry.original.originalRef);
      expect(registered.artifactRef).toEqual(entry.original.artifactRef);
      expect((await materials.store.readParseResult(entry.parseResult.parseResultRef)).status).toBe(
        "succeeded",
      );
      const published = await materials.publications.readPublication(
        result.items[index].publicationRef,
      );
      expect(published.approval).toEqual(entry.approval);
      expect(published.parseResultRef).toEqual(entry.parseResult.parseResultRef);
    }
  }, 120_000);

  it("事实来源工具读取真实解析正文（冻结投影为合成输入）", async () => {
    const transactionUnit = createPostgresTransactionUnit(f.fixture.runtime);
    const materials = createDeploymentMaterialsV1({
      foundation: {
        config: {
          projectBindings: [],
          documentConversion: {
            resourcePolicy: DEFAULT_DOCUMENT_CONVERSION_RESOURCE_POLICY_V1,
            converterDeploymentRef: ref("synthetic-fact-source-parser"),
            mineru: null,
          },
        },
        runtime: f.fixture.runtime,
        access: f.materialAccess,
        transactionUnit,
        artifactStore: f.fixture.artifactStore,
        referenceGuard: createPostgresArtifactReferenceGuard({
          db: f.fixture.runtime.db,
          transactionUnit,
          pool: f.fixture.runtime.pool,
        }),
        readArtifactManifest: f.fixture.artifactRegistry.readManifest.bind(
          f.fixture.artifactRegistry,
        ),
      },
    });
    const source = f.materialSources.standard;
    const parsed = await materials.conversion.convert({
      principal: { actorId: f.world.uploaderId },
      requestId: "fact-source-real-conversion",
      originalRef: source.originalRef,
    });
    expect(parsed.status).toBe("succeeded");
    const read = await materials.artifacts.readParsedDocument({
      principal: { actorId: f.world.uploaderId },
      invocationId: "fact-source-real-document",
      originalRef: source.originalRef,
      parseResultRef: parsed.parseResultRef,
    });
    const block = read.document.textBlocks[0];
    const segment = read.document.sourceSegments.find(
      (item) => item.sourceSegmentId === block.sourceSegmentId,
    );
    const evidence = {
      kind: "file",
      originalRef: source.originalRef,
      parseResultRef: parsed.parseResultRef,
      locator: { sourceSegmentId: segment.sourceSegmentId, location: segment.locator },
    };
    const inputSnapshotRef = {
      kind: "identification-input-snapshot",
      reference: ref("synthetic-frozen-fact-input"),
    };
    const manifest = { projectId: f.world.projectId, inputSnapshotRef };
    const reader = createDeploymentRuleFactSourceReaderV1({
      task: {
        envelope: {
          projectId: f.world.projectId,
          actorId: f.world.uploaderId,
          commandId: "fact-source-real",
        },
      },
      frozen: { ...manifest, evidenceReferences: [evidence], monitoringSnapshotRefs: [] },
      readInput: async () => ({ allowedSourceKinds: ["file"] }),
      materialStore: materials.store,
      materialArtifacts: materials.artifacts,
    });
    const page = await reader.listSources({ manifest, requirement: {}, offset: 0, limit: 50 });
    const result = await reader.readSource({ manifest, requirement: {}, source: page.sources[0] });
    expect(result).toMatchObject({
      kind: "semantic",
      evidence: [evidence],
      text: expect.stringContaining(block.text),
    });
    expect(
      await reader.readSource({
        manifest,
        requirement: {},
        source: {
          ...page.sources[0],
          evidence: {
            ...evidence,
            parseResultRef: { kind: "material-parse-result", reference: ref("not-frozen") },
          },
        },
      }),
    ).toMatchObject({ kind: "unavailable", code: "source-outside-frozen-input" });
  });

  it("无工程绑定及模型策略仍可维护公共目录、读取原件和完成人工发布", async () => {
    const db = f.fixture.runtime.db;
    const projectsBefore = await db
      .selectFrom("business.engineering_projects")
      .selectAll()
      .execute();
    const runsBefore = await db.selectFrom("business.workflow_graph_results").selectAll().execute();
    const transactionUnit = createPostgresTransactionUnit(f.fixture.runtime);
    const authenticatedArtifacts = createDeploymentAuthorizedArtifactStoreV1({
      access: f.materialAccess,
      store: {
        put: f.fixture.artifactStore.put.bind(f.fixture.artifactStore),
        open: f.fixture.artifactStore.open.bind(f.fixture.artifactStore),
        readManifest: f.fixture.artifactRegistry.readManifest.bind(f.fixture.artifactRegistry),
      },
    });
    const materials = createDeploymentMaterialsV1({
      foundation: {
        config: {
          projectBindings: [],
          documentConversion: {
            resourcePolicy: DEFAULT_DOCUMENT_CONVERSION_RESOURCE_POLICY_V1,
            converterDeploymentRef: ref("synthetic-native-parser"),
            mineru: null,
          },
        },
        runtime: f.fixture.runtime,
        access: f.materialAccess,
        transactionUnit,
        artifactStore: authenticatedArtifacts,
        referenceGuard: createPostgresArtifactReferenceGuard({
          db,
          pool: f.fixture.runtime.pool,
          transactionUnit,
        }),
        readArtifactManifest: f.fixture.artifactRegistry.readManifest.bind(
          f.fixture.artifactRegistry,
        ),
      },
      now: () => new Date("2030-01-01T00:01:00.000Z"),
    });
    const principal = { actorId: f.world.uploaderId };
    const id = "synthetic-basic-material";
    const command = {
      schemaVersion: "1",
      commandId: id,
      idempotencyKey: id,
      issuedAt: "2030-01-01T00:00:00.000Z",
      action: {
        kind: "create-material",
        materialId: id,
        category: "reference",
        fileName: "参考.txt",
      },
    };
    const request = { principal, ownerScope: { kind: "system" }, command };
    const created = await materials.catalog.execute(request);
    expect(await materials.catalog.execute(request)).toEqual({ ...created, replayed: true });
    const page = await materials.catalogReader.read({
      principal,
      ownerScope: { kind: "system" },
      invocationId: `${id}:list`,
      query: { category: "reference", limit: 50 },
    });
    expect(page.items.find((entry) => entry.item.materialId === id)?.metadata.name).toBe(
      "参考.txt",
    );
    const source = f.materialSources.standard;
    const opened = await materials.artifacts.openOriginal({
      principal,
      invocationId: `${id}:read`,
      originalRef: source.originalRef,
    });
    const bytes = [];
    for await (const chunk of opened.artifact.content) bytes.push(chunk);
    await opened.artifact.completed;
    expect(Buffer.concat(bytes).byteLength).toBeGreaterThan(0);
    const item = await materials.store.readItem(source.materialId);
    const parsed = await materials.conversion.convert({
      principal,
      requestId: `${id}:parse`,
      originalRef: source.originalRef,
    });
    expect(parsed, JSON.stringify(parsed)).toMatchObject({
      status: "succeeded",
      originalRef: source.originalRef,
    });
    const parsedRead = await materials.artifacts.readParsedDocument({
      principal,
      invocationId: `${id}:parsed-read`,
      originalRef: source.originalRef,
      parseResultRef: parsed.parseResultRef,
    });
    expect(parsedRead.document.schemaVersion).toBe("2");
    const qualityRow = await db
      .selectFrom("business.artifact_manifests")
      .select(["artifact_id", "version_id"])
      .where("artifact_id", "=", `${id}:parse:quality`)
      .executeTakeFirstOrThrow();
    const qualityRef = {
      kind: "diagnostic-artifact",
      reference: { entityId: qualityRow.artifact_id, versionId: qualityRow.version_id },
    };
    const targets = await materials.store.readAccessTargets(
      [source.materialId],
      [qualityRef],
      materials.publications,
      (projectId, ref) => f.fixture.artifactRegistry.readManifest(projectId, ref),
    );
    expect(targets[0].artifactRefs).toContainEqual(qualityRef);
    expect(targets[0].publishedArtifactRefs).not.toContainEqual(qualityRef);
    await expect(
      f.materialAccess.authorizeMaterialBusinessAction({
        principal,
        ownerScope: { kind: "system" },
        action: "manage-system",
        materialIds: [source.materialId],
        requestedArtifactRefs: [qualityRef],
        invocationId: `${id}:quality-read`,
      }),
    ).resolves.toMatchObject({ artifactRefs: [qualityRef] });
    await expect(
      f.materialAccess.authorizeMaterialBusinessAction({
        principal: { actorId: f.world.freezerId },
        ownerScope: { kind: "system" },
        action: "read-source-content-and-originals",
        materialIds: [source.materialId],
        requestedArtifactRefs: [qualityRef],
        invocationId: `${id}:quality-public-denied`,
      }),
    ).rejects.toMatchObject({ details: { code: "AUTHORIZATION_DENIED" } });
    await expect(
      f.materialAccess.authorizeMaterialBusinessAction({
        principal,
        ownerScope: { kind: "system" },
        action: "manage-system",
        materialIds: [id],
        requestedArtifactRefs: [qualityRef],
        invocationId: `${id}:quality-foreign-denied`,
      }),
    ).rejects.toMatchObject({ details: { code: "AUTHORIZATION_DENIED" } });
    const publication = await materials.publication.execute({
      principal,
      command: {
        ...command,
        commandId: `${id}:publish`,
        idempotencyKey: `${id}:publish`,
        issuedAt: "2030-01-01T00:01:00.000Z",
        action: {
          kind: "publish",
          materialId: source.materialId,
          expectedRevision: item.revision,
          originalRef: source.originalRef,
          parseResultRef: parsed.parseResultRef,
          visibility: { kind: "library-shared" },
        },
      },
    });
    expect(await materials.publications.readPublication(publication.resultRef)).toMatchObject({
      status: "published",
      originalRef: source.originalRef,
      approval: { kind: "user-confirmed" },
    });
    const publicLogin = await f.materialAccess.login({
      kind: "login",
      loginAttemptId: "material-http-public-read",
      loginName: "c15-uploader",
      password: "c15-uploader-password-changed",
    });
    const publicHeaders = { cookie: `${HTTP_COOKIE_NAME_V1}=${publicLogin.sessionToken}` };
    const publicApi = buildApi({
      access: f.materialAccess,
      publicOrigin: "https://ui.example",
      ports: { materialDocuments: materials.documents, materialAdoptionRead: materials.adoptions },
      now: () => new Date("2030-01-01T00:01:00.000Z"),
    });
    const publicUrl = `/api/v1/material-library/materials/${encodeURIComponent(source.originalRef.reference.entityId)}/originals/${encodeURIComponent(source.originalRef.reference.versionId)}`;
    try {
      const metadata = await publicApi.inject({
        method: "GET",
        url: `${publicUrl}?kind=metadata`,
        headers: publicHeaders,
      });
      expect(metadata.statusCode, metadata.body).toBe(200);
      expect(metadata.json().original.originalRef).toEqual(source.originalRef);
      const raw = await publicApi.inject({
        method: "GET",
        url: `${publicUrl}?kind=original`,
        headers: publicHeaders,
      });
      expect(raw.statusCode, raw.body).toBe(200);
      expect(raw.rawPayload).toEqual(Buffer.concat(bytes));
      const parses = await publicApi.inject({
        method: "GET",
        url: `${publicUrl}?kind=parses&limit=1`,
        headers: publicHeaders,
      });
      expect(parses.statusCode, parses.body).toBe(200);
      expect(parses.json().items).toHaveLength(1);
      const history = [...parses.json().items];
      let parseCursor = parses.json().nextCursor;
      while (parseCursor) {
        const next = await publicApi.inject({
          method: "GET",
          url: `${publicUrl}?kind=parses&limit=1&cursor=${encodeURIComponent(parseCursor)}`,
          headers: publicHeaders,
        });
        expect(next.statusCode, next.body).toBe(200);
        history.push(...next.json().items);
        parseCursor = next.json().nextCursor;
        expect(history.length).toBeLessThanOrEqual(10);
      }
      expect(new Set(history.map((entry) => entry.parseResultRef.reference.entityId)).size).toBe(
        history.length,
      );
      expect(
        history.some(
          (entry) =>
            entry.parseResultRef.reference.entityId === parsed.parseResultRef.reference.entityId,
        ),
      ).toBe(true);
      const contentQuery = new URLSearchParams({
        kind: "content",
        parseResultId: parsed.parseResultRef.reference.entityId,
        parseResultVersionId: parsed.parseResultRef.reference.versionId,
        limit: "1",
      });
      const content = await publicApi.inject({
        method: "GET",
        url: `${publicUrl}?${contentQuery}`,
        headers: publicHeaders,
      });
      expect(content.statusCode, content.body).toBe(200);
      expect(content.json()).toMatchObject({
        parseResultRef: parsed.parseResultRef,
        originalRef: source.originalRef,
      });
      expect(content.json().blocks.length).toBeGreaterThan(0);
      const table = content.json().blocks.find((block) => block.kind === "table");
      expect(table).toBeDefined();
      const tableQuery = new URLSearchParams(contentQuery);
      tableQuery.set("tableId", table.table.tableId);
      tableQuery.set("rowOffset", "1");
      const tablePage = await publicApi.inject({
        method: "GET",
        url: `${publicUrl}?${tableQuery}`,
        headers: publicHeaders,
      });
      expect(tablePage.statusCode, tablePage.body).toBe(200);
      expect(tablePage.json().blocks[0].table.rowOffset).toBe(1);
      const wrongParse = new URLSearchParams(contentQuery);
      wrongParse.set("parseResultId", "unregistered-parse");
      expect(
        (
          await publicApi.inject({
            method: "GET",
            url: `${publicUrl}?${wrongParse}`,
            headers: publicHeaders,
          })
        ).statusCode,
      ).toBe(422);
      if (parses.json().nextCursor) {
        const wrongBinding = new URLSearchParams(contentQuery);
        wrongBinding.set("cursor", parses.json().nextCursor);
        expect(
          (
            await publicApi.inject({
              method: "GET",
              url: `${publicUrl}?${wrongBinding}`,
              headers: publicHeaders,
            })
          ).statusCode,
        ).toBe(422);
      }
      const privateOriginal = f.materialSources.projectFact.originalRef;
      expect(
        (
          await publicApi.inject({
            method: "GET",
            headers: publicHeaders,
            url: `/api/v1/material-library/materials/${encodeURIComponent(privateOriginal.reference.entityId)}/originals/${encodeURIComponent(privateOriginal.reference.versionId)}?kind=metadata`,
          })
        ).statusCode,
      ).toBe(404);
      const adoptions = await publicApi.inject({
        method: "GET",
        headers: publicHeaders,
        url: `/api/v1/projects/${f.world.projectId}/material-adoptions?kind=list&limit=1`,
      });
      expect(adoptions.statusCode, adoptions.body).toBe(200);
      expect(adoptions.json().items).toHaveLength(1);
      const adopted = adoptions.json().items[0];
      const historical = await publicApi.inject({
        method: "GET",
        headers: publicHeaders,
        url: `/api/v1/projects/${f.world.projectId}/material-adoptions?kind=adoption&adoptionId=${encodeURIComponent(adopted.adoptionId)}&revision=${adopted.revision}`,
      });
      expect(historical.statusCode, historical.body).toBe(200);
      expect(historical.json().adoption).toEqual(adopted);
    } finally {
      await publicApi.close();
    }
    const indexedSource = await materials.retrievalSource.readExact({
      publicationRef: publication.resultRef,
      principal,
      invocationId: `${id}:retrieval-source`,
      policy: { memberLimit: 256, memberByteLimit: 8192 },
    });
    expect(indexedSource.members.length).toBeGreaterThan(0);
    expect(indexedSource.members.every((member) => member.source.kind === "material-text")).toBe(
      true,
    );
    // 真实 PG/C04/C06/Qdrant 宿主链；Embedding 固定向量仅验证接线，不代表真实模型质量。
    qdrant ??= await startQdrantRetrievalFixture();
    const logRoot = await mkdtemp(join(tmpdir(), "riskflow-public-quality-"));
    const consumer = createPostgresIdempotentConsumer(f.fixture.postgres.worker);
    try {
      const acceptance = {
        ...loadRetrievalAcceptancePolicy(),
        acceptancePolicyRef: ref("synthetic-public-host-acceptance"),
        datasetRef: ref("synthetic-public-host-dataset"),
        warmupRuns: 5,
        measuredRuns: 20,
      };
      const policy = {
        ...retrievalAcceptancePolicy(),
        acceptancePolicyRef: acceptance.acceptancePolicyRef,
        queryInstruction: "synthetic-public-query",
      };
      const benchmarkQuery = "合成公共标准条款";
      const relevantMembers = indexedSource.members.filter((member) =>
        member.text.includes(benchmarkQuery),
      );
      expect(relevantMembers.length).toBeGreaterThan(0);
      const budgetPolicyRef = ref("synthetic-public-embedding-budget");
      const modelRequests = [];
      const modelGateway = createDeploymentAuthorizedModelGatewayV1({
        access: f.materialAccess,
        gateway: {
          async embed(request) {
            modelRequests.push(request);
            return {
              schemaVersion: "1",
              invocationId: request.invocationId,
              modelDeploymentRef: request.modelDeploymentRef,
              serverBuildRef: ref("synthetic-embedding"),
              modelVersionRef: ref("synthetic-embedding"),
              usage: { available: false },
              rawResponseRef: { kind: "diagnostic-artifact", reference: ref("synthetic-response") },
              dimensions: policy.dense.dimensions,
              vectors: request.texts.map((text) =>
                Array.from({ length: policy.dense.dimensions }, (_, index) =>
                  index === (text.includes(benchmarkQuery) ? 0 : 1) ? 1 : 0,
                ),
              ),
            };
          },
        },
      });
      const generationStore = new PostgresRetrievalAdapter({ db, transactionUnit });
      const projection = new QdrantRetrievalProjection({ baseUrl: qdrant.baseUrl });
      const gate = createDeploymentRetrievalQualityGateV1({
        foundation: {
          config: {
            instanceId: "synthetic-public-host",
            releaseId: "synthetic",
            configRef: ref("synthetic-public-host"),
            projectBindings: [],
            localRoots: { logRoot },
            qdrant: { baseUrl: qdrant.baseUrl },
            retrievalQuality: { timeoutMs: 60_000, containerRuntime: "testcontainers" },
          },
          runtime: f.fixture.runtime,
          transactionUnit,
          access: f.materialAccess,
        },
        policies: { publicRetrieval: { policy, acceptance, budgetPolicyRef } },
        datasets: [
          {
            schemaVersion: "2",
            ownerScope: { kind: "system" },
            datasetRef: acceptance.datasetRef,
            sources: [indexedSource.source],
            syntheticSample: true,
            sampleNotice: "合成样本、待甲方复核",
            queries: [
              {
                queryId: "public-source",
                queryText: benchmarkQuery,
                relevance: relevantMembers.map((member) => ({ source: member.source, grade: 3 })),
              },
            ],
          },
        ],
        modelGateway,
        materials,
      });
      const unused = () => {
        throw new Error("public index must not use project sources");
      };
      const handler = new VersionedHybridRetrievalProjectionHandler({
        idempotentConsumer: consumer,
        sourceFacts: { readExact: unused },
        modelGateway,
        generationStore,
        projection,
        policyProvider: { resolveExact: unused },
        qualityGate: gate,
        artifactStore: authenticatedArtifacts,
        authorize: unused,
        budgetPolicyRef,
        shared: {
          generationStore,
          projection,
          materials: materials.retrievalSource,
          artifactStore: authenticatedArtifacts,
          budgetPolicyRef,
          resolveMaterialPolicy: async () => policy,
          authorize: async ({ authorizationContextRef }) => {
            const registered =
              await f.materialAccess.readMaterialAccessDecision(authorizationContextRef);
            expect(
              await f.materialAccess.verifyMaterialAccessDecision(registered, "synthetic-index"),
            ).toBe(true);
            return registered.context;
          },
        },
      });
      const { rows } = await f.fixture.postgres.adminPool.query(
        "SELECT event_json FROM outbox.events WHERE project_id = $1",
        ["riskflow-system"],
      );
      const event = rows
        .map((row) => row.event_json)
        .find(
          (event) =>
            event.eventType === "materials.material-index-requested.v1" &&
            event.payload.publicationRef.reference.entityId ===
              publication.resultRef.reference.entityId &&
            event.payload.publicationRef.reference.versionId ===
              publication.resultRef.reference.versionId,
        );
      expect(event).toBeDefined();
      const scope = createDeploymentAuthorizationScopeV1({ access: f.materialAccess });
      const outcome = await scope.runEvent(event, () => handler.handle(event));
      expect(outcome, JSON.stringify(outcome)).toMatchObject({ kind: "projected" });
      const generationRef = retrievalGenerationRefForV2({
        source: indexedSource.source,
        policyRef: policy.policyRef,
        modelDeploymentRef: policy.modelDeploymentRef,
        projectionCompatibilityRef: policy.projectionCompatibilityRef,
      });
      expect(await generationStore.readGenerationStatus(generationRef)).toBe("active");
      const registeredGeneration = await generationStore.readExactGeneration(generationRef);
      const afterQualityGate = await projection.inspectSharedGeneration({
        collectionName: registeredGeneration.collectionName,
        generationRef,
        pageSize: 50,
        maxPoints: policy.memberLimit,
      });
      expect(afterQualityGate.complete).toBe(true);
      expect(afterQualityGate.points).toHaveLength(registeredGeneration.expectedMemberCount);
      for (const point of afterQualityGate.points)
        expect(point.payload.authorizationScopeDigest).toBe(
          registeredGeneration.authorizationScopeDigest,
        );
      const frozenReader = new RetrievalFrozenFactReaderV2({
        generations: generationStore,
        artifacts: authenticatedArtifacts,
        materials: materials.retrievalSource,
        knowledge: { readExact: unused },
      });
      const freezeAuthorization = (
        await f.materialAccess.authorizeBusinessAction({
          actorId: f.world.freezerId,
          projectId: f.world.projectId,
          invocationId: `${id}:freeze-authorization`,
          actions: [...MODULE_BRANCH_ACTION_V1["knowledge-modeling.hybrid-evidence"]],
          branch: "knowledge-modeling.hybrid-evidence",
          requestedSpatialScopeRefs: [],
          requestedSourceVersionRefs: [],
        })
      ).context;
      const frozenMembers = await frozenReader.freezeVisibleMembers({
        projectId: f.world.projectId,
        actorId: f.world.freezerId,
        invocationId: `${id}:frozen-members`,
        requestedAt: freezeAuthorization.decidedAt,
        authorization: freezeAuthorization,
        policy,
        sources: [indexedSource.source],
      });
      const frozenManifest = await f.fixture.artifactRegistry.readManifest(
        f.world.projectId,
        frozenMembers.visibleMembersRef,
      );
      expect(frozenManifest.access.materialAccessRequirements).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            ownerScope: { kind: "system" },
            materialIds: [source.materialId],
          }),
        ]),
      );
      expect(frozenManifest.parentArtifactRefs).toContainEqual(
        (await generationStore.readExactGeneration(generationRef)).manifestArtifactRef,
      );
      expect(frozenMembers.generationRefs).toEqual([generationRef]);
      const files = await readdir(join(logRoot, "retrieval-quality"));
      expect(files).toHaveLength(1);
      const saved = JSON.parse(
        await readFile(join(logRoot, "retrieval-quality", files[0]), "utf8"),
      );
      expect(saved).toMatchObject({
        report: { overall: "passed" },
        qualityContext: {
          schemaVersion: "2",
          policyRef: policy.policyRef,
          datasetRef: acceptance.datasetRef,
          generationRefs: [generationRef],
          serviceVersion: qdrant.serviceVersion,
        },
      });
      expect(modelRequests.length).toBeGreaterThan(1);
      expect(
        modelRequests.filter((request) => request.texts.includes(indexedSource.members[0].text)),
      ).toHaveLength(1);
      expect(
        modelRequests.every(
          (request) =>
            request.projectId === "riskflow-system" &&
            request.budgetPolicyRef.entityId === budgetPolicyRef.entityId &&
            request.materialAccessDecisions.length > 0,
        ),
      ).toBe(true);
      const calls = modelRequests.length;
      expect(await scope.runEvent(event, () => handler.handle(event))).toMatchObject({
        consumer: { replayed: true },
      });
      expect(modelRequests).toHaveLength(calls);
    } finally {
      await consumer.close();
      await rm(logRoot, { recursive: true, force: true });
    }
    expect(await db.selectFrom("business.engineering_projects").selectAll().execute()).toEqual(
      projectsBefore,
    );
    expect(await db.selectFrom("business.workflow_graph_results").selectAll().execute()).toEqual(
      runsBefore,
    );
  });

  it("工程采用HTTP逐页读取当前撤回事实并固定历史修订", async () => {
    const isolated = await startProjectRuleFixture();
    let api;
    try {
      const { ProjectMaterialAdoptionServiceV1 } =
        await import("../../packages/core/dist/materials/index.js");
      const { PostgresProjectMaterialAdoptionStoreV1 } =
        await import("../../packages/adapters/dist/materials/index.js");
      const { PostgresMaterialPublicationReaderV1 } =
        await import("../../packages/adapters/dist/knowledge-governance/index.js");
      const publications = new PostgresMaterialPublicationReaderV1(
        isolated.fixture.runtime.db,
        () => new Date(CLEANING_TEST_TIMESTAMP),
      );
      const store = new PostgresProjectMaterialAdoptionStoreV1({
        db: isolated.fixture.runtime.db,
        transactions: createPostgresTransactionUnit(isolated.fixture.runtime),
        access: isolated.materialAccess,
        publications,
        now: () => new Date(CLEANING_TEST_TIMESTAMP),
      });
      const adoptions = new ProjectMaterialAdoptionServiceV1(
        store,
        isolated.materialStore,
        publications,
        isolated.materialAccess,
      );
      api = buildApi({
        access: isolated.materialAccess,
        publicOrigin: "https://ui.example",
        ports: { materialAdoptionRead: adoptions },
        now: () => new Date(CLEANING_TEST_TIMESTAMP),
      });
      const login = await isolated.materialAccess.login({
        kind: "login",
        loginAttemptId: "http-adoption-history",
        loginName: "c15-uploader",
        password: "c15-uploader-password-changed",
      });
      const headers = { cookie: `${HTTP_COOKIE_NAME_V1}=${login.sessionToken}` };
      const command = (commandId, action) =>
        adoptions.execute({
          projectId: isolated.world.projectId,
          sessionToken: login.sessionToken,
          command: {
            schemaVersion: "1",
            commandId,
            idempotencyKey: commandId,
            issuedAt: CLEANING_TEST_TIMESTAMP,
            action,
          },
        });
      await command("http-adopt-second", {
        kind: "adopt",
        adoptionId: "http-secondary-adoption",
        expectedRevision: 0,
        publicationRef: isolated.materialSources.standard.publicationRef,
        spatialScopeRefs: [isolated.world.spatialScopeRef],
        validFrom: CLEANING_TEST_TIMESTAMP,
      });
      await command("http-withdraw-second", {
        kind: "withdraw",
        adoptionId: "http-secondary-adoption",
        expectedRevision: 1,
        reason: "合成分页及撤回历史验证",
      });
      const path = `/api/v1/projects/${isolated.world.projectId}/material-adoptions`;
      const items = [];
      let cursor;
      do {
        const query = new URLSearchParams({
          kind: "list",
          limit: "1",
          ...(cursor ? { cursor } : {}),
        });
        const response = await api.inject({ method: "GET", headers, url: `${path}?${query}` });
        expect(response.statusCode, response.body).toBe(200);
        items.push(...response.json().items);
        cursor = response.json().nextCursor;
        expect(items.length).toBeLessThanOrEqual(2);
      } while (cursor);
      expect(items).toHaveLength(2);
      expect(items).toContainEqual(
        expect.objectContaining({
          adoptionId: "http-secondary-adoption",
          revision: 2,
          status: "withdrawn",
        }),
      );
      const historical = await api.inject({
        method: "GET",
        headers,
        url: `${path}?kind=adoption&adoptionId=http-secondary-adoption&revision=1`,
      });
      expect(historical.statusCode, historical.body).toBe(200);
      expect(historical.json().adoption.status).toBe("active");
    } finally {
      await api?.close();
      await isolated.close();
    }
  });

  it("未配置编制策略时不登记空任务", () => {
    const registry = new AgentTaskDefinitionRegistry();
    expect(
      createDeploymentProjectRulesV1({
        foundation: { config: { projectBindings: [] }, runtime: {} },
        registry,
        policies: { resolveProject: vi.fn() },
      }),
    ).toEqual({ ready: false });
    expect(registry.has("project-rule-compilation")).toBe(false);
  });

  it("未配置编制策略的已绑定工程仍保留正式规则读取与人工核查入口", async () => {
    const registry = new AgentTaskDefinitionRegistry();
    const bindCompilation = vi.fn();
    const composition = createDeploymentProjectRulesV1({
      now: () => new Date("2030-01-01T00:00:00.000Z"),
      foundation: {
        config: {
          projectBindings: [
            { projectId: f.world.projectId, policyRefs: { retry: ref("synthetic-retry") } },
          ],
        },
        runtime: f.fixture.runtime,
        access: f.materialAccess,
        transactionUnit: f.fixture.transactionUnit,
        artifactStore: f.fixture.artifactStore,
        referenceGuard: f.fixture.artifactRegistry,
        readArtifactManifest: f.fixture.artifactRegistry.readManifest.bind(
          f.fixture.artifactRegistry,
        ),
        authorizationScope: {
          authorizeDownstream: ({ invocationId, branch }) =>
            f.world.authorizeBranch(invocationId, branch, []),
          run: createDeploymentAuthorizationScopeV1({ access: f.materialAccess }).run,
        },
      },
      registry,
      policies: { resolveProject: () => ({ policies: {} }) },
      workflowAdapter: f.workflow,
      review: {},
      scoring: { bindCompilation },
    });
    expect(composition.ready).toBe(false);
    expect(registry.has("project-rule-compilation")).toBe(false);
    expect(composition.recordManualCheck).toBeTypeOf("function");
    expect(bindCompilation).toHaveBeenCalledWith(composition.store);
    const readId = "deployment-rules-without-compilation";
    expect(
      await composition.store.readPublishedDocuments({
        projectId: f.world.projectId,
        requestId: readId,
        limit: 1,
        authorization: await f.world.authorizeBranch(
          readId,
          "knowledge-modeling.governance-read",
          [],
        ),
      }),
    ).toMatchObject({ items: [] });
  });

  it("未配置编制策略的HTTP仍可读且编制明确未就绪", async () => {
    const registry = new AgentTaskDefinitionRegistry();
    const composition = createDeploymentProjectRulesV1({
      foundation: {
        config: { projectBindings: [{ projectId: f.world.projectId }] },
        runtime: f.fixture.runtime,
        access: f.materialAccess,
        transactionUnit: f.fixture.transactionUnit,
        artifactStore: f.fixture.artifactStore,
        referenceGuard: f.fixture.artifactRegistry,
        authorizationScope: createDeploymentAuthorizationScopeV1({ access: f.materialAccess }),
      },
      registry,
      policies: { resolveProject: () => ({ policies: {} }) },
      workflowAdapter: f.workflow,
      review: {},
      scoring: { bindCompilation: vi.fn() },
      now: () => new Date("2030-01-01T00:00:00.000Z"),
    });
    const login = await f.materialAccess.login({
      kind: "login",
      loginAttemptId: "compilation-disabled-http-login",
      loginName: "c15-uploader",
      password: "c15-uploader-password-changed",
    });
    const api = buildApi({
      access: f.materialAccess,
      publicOrigin: "https://ui.example",
      ports: { ruleCompilation: composition.http },
      now: () => new Date("2030-01-01T00:00:00.000Z"),
    });
    try {
      const url = `/api/v1/projects/${f.world.projectId}/rule-compilation`;
      const headers = {
        origin: "https://ui.example",
        cookie: `${HTTP_COOKIE_NAME_V1}=${login.sessionToken}`,
      };
      const list = await api.inject({
        method: "GET",
        url: `${url}?query=${encodeURIComponent(JSON.stringify({ kind: "list", limit: 1 }))}`,
        headers,
      });
      expect(list.statusCode, list.body).toBe(200);
      expect(list.json()).toMatchObject({ kind: "sessions", items: [] });
      const disabled = await api.inject({
        method: "POST",
        url,
        headers,
        payload: {
          schemaVersion: "1",
          commandId: "disabled-compilation",
          idempotencyKey: "disabled-compilation",
          issuedAt: "2030-01-01T00:00:00.000Z",
          action: {
            kind: "compile-revision",
            sessionId: "missing-session",
            expectedRevision: 1,
            userRequest: "合成输入",
          },
        },
      });
      expect(disabled.statusCode, disabled.body).toBe(422);
      expect(disabled.json()).toMatchObject({ code: "BUSINESS_BLOCKED" });
      expect(registry.has("project-rule-compilation")).toBe(false);
      const file = f.materialManifest.sources.find((source) => source.kind === "adopted-standard");
      const labelRead = vi
        .spyOn(composition.store, "readCompilation")
        .mockImplementation(async (input) => {
          const original = await f.materialStore.readOriginal(file.originalRef);
          expect(await input.readSourceLabel(file)).toBe(original.fileName);
          const materialRead = vi.spyOn(MaterialReaderV1.prototype, "read");
          try {
            for (const code of ["AUTHORIZATION_DENIED", "BUSINESS_BLOCKED"]) {
              materialRead.mockRejectedValueOnce(new MaterialError(code));
              expect(await input.readSourceLabel(file)).toBeUndefined();
            }
            materialRead.mockRejectedValueOnce(
              new AccessServiceError({ code: "AUTHORIZATION_DENIED" }),
            );
            expect(await input.readSourceLabel(file)).toBeUndefined();
            materialRead.mockRejectedValueOnce(new Error("database unavailable"));
            await expect(input.readSourceLabel(file)).rejects.toThrow("database unavailable");
          } finally {
            materialRead.mockRestore();
          }
          return { kind: "sessions", items: [] };
        });
      try {
        const labels = await api.inject({
          method: "GET",
          headers,
          url: `${url}?query=${encodeURIComponent(JSON.stringify({ kind: "list", limit: 1 }))}`,
        });
        expect(labels.statusCode, labels.body).toBe(200);
      } finally {
        labelRead.mockRestore();
      }
    } finally {
      await api.close();
    }
  });

  const createCompilationHost = async ({
    knowledgeReader,
    materials,
    currentTime = "2030-01-01T00:00:00.000Z",
  } = {}) => {
    const policy = {
      policyRef: ref("synthetic-compilation-policy"),
      graphVersion: ref("synthetic-compilation-graph"),
      definitionRef: ref("synthetic-compilation-definition"),
      incrementSchemaRef: ref("synthetic-compilation-increments"),
      validationPolicyRef: ref("synthetic-compilation-validation"),
      catalogToolRef: ref("synthetic-compilation-catalog-tool"),
      sourceToolRef: ref("synthetic-compilation-source-tool"),
      budgetPolicy: {
        schemaVersion: "2",
        policyRef: ref("synthetic-compilation-budget"),
        modelDeploymentRef: ref("synthetic-compilation-model"),
        promptTemplateRef: ref("synthetic-compilation-prompt"),
        toolPolicyRef: ref("synthetic-compilation-tools"),
        harnessPolicyRef: ref("synthetic-compilation-harness"),
        maxTurns: 2,
        maxWeightedTokens: 524288,
        outputTokenWeight: 4,
        maxCandidates: 2,
        maxObjects: 16,
        maxTransientRetries: 0,
        maxConcurrentActions: 1,
        maxWallClockMs: 600000,
      },
    };
    const policies = {
      resolveProject: () => ({
        binding: {
          graphVersions: {
            identification: identificationGraphVersion,
            riskFlow: riskFlowGraphVersion,
          },
        },
        policies: { "project-rule-compilation": policy, "scoring-rules": f.scoringPolicy },
      }),
    };
    checkpointer ??= createPostgresCheckpointer({
      ...f.fixture.postgres.checkpointer,
      validateState: createDeploymentCheckpointValidatorV1({ policies }),
    });
    await checkpointer.setup();
    const registry = new AgentTaskDefinitionRegistry();
    const { PostgresAgentTaskAdapter } =
      await import("../../packages/adapters/dist/agent-runtime/index.js");
    const transactionUnit = createPostgresTransactionUnit(f.fixture.runtime);
    const referenceGuard = createPostgresArtifactReferenceGuard({
      db: f.fixture.runtime.db,
      pool: f.fixture.runtime.pool,
      transactionUnit,
    });
    const workflow = createPostgresWorkflowAdapter({
      db: f.fixture.runtime.db,
      transactionUnit,
      artifactStore: f.fixture.artifactStore,
      authorization: f.fixture.access,
    });
    const tasks = new PostgresAgentTaskAdapter({
      db: f.fixture.runtime.db,
      registry,
      transactionUnit,
      artifactStore: f.fixture.artifactStore,
      referenceGuard,
      authorization: f.fixture.access,
    });
    const authorize = ({ invocationId, branch, requestedSourceVersionRefs }) =>
      f.world.authorizeBranch(invocationId, branch, requestedSourceVersionRefs);
    const httpScope = createDeploymentAuthorizationScopeV1({ access: f.materialAccess });
    let httpActive = false;
    const composition = createDeploymentProjectRulesV1({
      foundation: {
        config: {
          projectBindings: [
            { projectId: f.world.projectId, policyRefs: { retry: ref("synthetic-retry") } },
          ],
        },
        runtime: f.fixture.runtime,
        access: httpScope.access,
        transactionUnit,
        artifactStore: createDeploymentAuthorizedArtifactStoreV1({
          access: httpScope.access,
          store: {
            put: f.fixture.artifactStore.put.bind(f.fixture.artifactStore),
            open: f.fixture.artifactStore.open.bind(f.fixture.artifactStore),
            readManifest: f.fixture.artifactRegistry.readManifest.bind(f.fixture.artifactRegistry),
          },
        }),
        referenceGuard,
        checkpointer,
        readArtifactManifest: f.fixture.artifactRegistry.readManifest.bind(
          f.fixture.artifactRegistry,
        ),
        monitoringStore: f.fixture.monitoringStore,
        contextSource: f.fixture.registry,
        authorizationScope: {
          authorizeDownstream: (input) =>
            httpActive ? httpScope.authorizeDownstream(input) : authorize(input),
          authorizeCurrent: (input) =>
            httpActive ? httpScope.authorizeCurrent(input) : authorize(input),
          run: (source, operation) =>
            httpScope.run(source, async () => {
              httpActive = true;
              try {
                return await operation();
              } finally {
                httpActive = false;
              }
            }),
        },
      },
      policies,
      ...(knowledgeReader ? { knowledgeReader } : {}),
      ...(materials ? { materials } : {}),
      now: () => new Date(currentTime),
      registry,
      tasks,
      workflowAdapter: workflow,
      review: new PostgresReviewAuditAdapter({
        db: f.fixture.runtime.db,
        transactionUnit,
        access: f.fixture.access,
      }),
      scoring: {
        bindCompilation: vi.fn(),
        configuration: f.scoringConfiguration,
        readScoringBaseline: (input) => f.scoring.readScoringBaseline(input),
        readScoringMember: (input) => f.scoring.readScoringMember(input),
      },
    });
    return { composition, registry, tasks, workflow, authorize, policy };
  };

  it("同库C15准备至I1冻结，C30核查补录恢复原运行并登记C21/C08任务", async () => {
    const freeze = () =>
      freezeIdentificationPreparation(f.world.pipeline.store, f.world, {
        commandId: "governed-I1-real-preparation",
        actor: "uploader",
      });
    expect((await freeze()).result).toMatchObject({
      kind: "failed",
      error: { blockerKind: "data-cleaning-task-incomplete" },
    });
    await completeCleaningTask(f.world.pipeline, f.fixture, {
      workerId: "governed-I1-cleaner",
      projectId: f.world.projectId,
    });
    const frozen = (await freeze()).result;
    expect(frozen).toMatchObject({
      kind: "succeeded",
      result: { kind: "identification-preparation" },
    });
    const preparationSnapshotRef = frozen.result.identificationPreparationSnapshotRef;
    const knowledge = await startIdentificationKnowledgeFixture({
      cleaning: f.fixture,
      world: f.world,
      preparationSnapshotRef,
    });
    expect(knowledge.cleaning).toBe(f.fixture);
    expect(knowledge.world.projectId).toBe(f.world.projectId);
    const { adapter } = knowledge.createIdentificationKnowledgeAdapter({ withPolicySet: true });
    let sequence = 0;
    let clock = Date.parse("2030-01-02T00:00:00.000Z");
    const tick = () => new Date((clock += 60_000)).toISOString();
    const govern = async (kind, payload) => {
      const commandId = `governed-I1-c17:${++sequence}:${kind}`;
      const branch = {
        "submit-revision": "knowledge-modeling.submit-revision",
        "request-review": "knowledge-modeling.request-review",
        "publish-approved-release": "knowledge-modeling.publish-approved-release",
        "deactivate-release": "knowledge-modeling.deactivate-release",
      }[kind];
      const authorization = await knowledge.authorizationFor(commandId, branch);
      const result = await adapter.govern({
        kind,
        commandId,
        idempotencyKey: commandId,
        projectId: f.world.projectId,
        actorId: authorization.actorId,
        issuedAt: tick(),
        authorization,
        payload,
      });
      expect(result.kind).toBe("succeeded");
      if (result.kind !== "succeeded") throw new Error(JSON.stringify(result));
      return result.result;
    };
    const sharedSourceCandidates = new Map();
    const publish = async (definitionType, value) => {
      const candidateArtifactRef = await knowledge.putArtifact(
        value,
        IDENTIFICATION_KNOWLEDGE_CANDIDATE_PURPOSE_V1,
      );
      const revision = await govern("submit-revision", {
        definitionType,
        candidateArtifactRef,
        evidenceReferences: knowledge.world.evidence.slice(0, 1),
      });
      const review = await govern("request-review", {
        revisionRef: revision.knowledgeRevisionRef,
        reviewPolicyRef: ref("c17-review-policy"),
      });
      const commandId = `governed-I1-c17:decide:${++sequence}`;
      const authorization = await knowledge.authorizationFor(
        commandId,
        "review-audit.decide-review",
      );
      const decision = await knowledge.reviewAudit.decideReview({
        kind: "decide-review",
        commandId,
        idempotencyKey: commandId,
        projectId: f.world.projectId,
        actorId: authorization.actorId,
        issuedAt: tick(),
        authorization,
        payload: {
          reviewTaskRef: review.reviewTaskRef,
          targetRef: review.reviewTaskRef.targetRef,
          decision: { reviewType: "knowledge-revision", kind: "approve-publication" },
          reasonCode: "reviewed",
        },
      });
      expect(decision.kind).toBe("succeeded");
      const release = await govern("publish-approved-release", {
        revisionRef: revision.knowledgeRevisionRef,
        reviewDecisionRef: decision.result.reviewDecisionRef,
        effectiveFrom: tick(),
      });
      sharedSourceCandidates.set(definitionType, candidateArtifactRef);
      return release.knowledgeReleaseRef;
    };
    const builder = knowledge.builderInput();
    const process = await publish("process-model", processModelPackage(builder));
    const mechanism = await publish(
      "risk-mechanism",
      riskMechanismPackage({ ...builder, processModelReleaseRef: process.reference }),
    );
    const standard = await publish("standard-library", standardLibraryPackage(builder));
    const cases = await publish("case-library", caseLibraryPackage(builder));
    const evidence = await publish(
      "retrieval-evidence-base",
      retrievalEvidenceBasePackage({
        ...builder,
        riskMechanismReleaseRef: mechanism,
        standardLibraryReleaseRef: standard,
        caseLibraryReleaseRef: cases,
      }),
    );
    const producer = createDeploymentGovernedIdentificationInputV2({
      preparationReader: knowledge.preparationReader,
      knowledgeReader: adapter,
      contextSource: f.fixture.registry,
      ruleStore: f.store,
      authorize: ({ invocationId, branch }) => knowledge.authorizationFor(invocationId, branch),
    });
    const result = await producer.prepare({
      projectId: f.world.projectId,
      actorId: knowledge.world.readAuthorization.actorId,
      requestId: "governed-I1-real",
      requestedAt: tick(),
      preparationSnapshotRef,
      processModelReleaseRef: { kind: "process-model-release", reference: process.reference },
      retrievalEvidenceBaseReleaseRef: {
        kind: "retrieval-evidence-base-release",
        reference: evidence.reference,
      },
    });
    expect(result).toEqual({ kind: "waiting", reasonCode: "project-rules-not-ready" });
    const sharedTransactions = createPostgresTransactionUnit(f.fixture.runtime);
    const sharedArtifacts = createDeploymentAuthorizedArtifactStoreV1({
      access: f.materialAccess,
      store: {
        put: f.fixture.artifactStore.put.bind(f.fixture.artifactStore),
        open: f.fixture.artifactStore.open.bind(f.fixture.artifactStore),
        readManifest: f.fixture.artifactRegistry.readManifest.bind(f.fixture.artifactRegistry),
      },
    });
    let materialsAt = new Date(tick());
    f.setCurrentTime(materialsAt.toISOString());
    const materialFoundation = {
      config: {
        projectBindings: [{ projectId: f.world.projectId }],
        documentConversion: {
          resourcePolicy: DEFAULT_DOCUMENT_CONVERSION_RESOURCE_POLICY_V1,
          converterDeploymentRef: ref("synthetic-shared-text-parser"),
          mineru: null,
        },
      },
      runtime: f.fixture.runtime,
      access: f.materialAccess,
      transactionUnit: sharedTransactions,
      artifactStore: f.fixture.artifactStore,
      referenceGuard: createPostgresArtifactReferenceGuard({
        db: f.fixture.runtime.db,
        pool: f.fixture.runtime.pool,
        transactionUnit: sharedTransactions,
      }),
      readArtifactManifest: f.fixture.artifactRegistry.readManifest.bind(
        f.fixture.artifactRegistry,
      ),
    };
    const materials = createDeploymentMaterialsV1({
      foundation: materialFoundation,
      now: () => new Date(materialsAt),
    });
    const selectionKnowledge = knowledge.createIdentificationKnowledgeAdapter({
      withPolicySet: true,
      artifactStore: sharedArtifacts,
    }).adapter;
    const standardSource = f.materialSources.standard;
    const standardParsed = await materials.conversion.convert({
      principal: { actorId: f.world.uploaderId },
      requestId: "selection-standard-parse",
      originalRef: standardSource.originalRef,
    });
    expect(standardParsed.status).toBe("succeeded");
    const standardPublished = await materials.publication.execute({
      principal: { actorId: f.world.uploaderId },
      command: {
        schemaVersion: "1",
        commandId: "selection-standard-publish",
        idempotencyKey: "selection-standard-publish",
        issuedAt: materialsAt.toISOString(),
        action: {
          kind: "publish",
          materialId: standardSource.materialId,
          expectedRevision: (await materials.store.readItem(standardSource.materialId)).revision,
          originalRef: standardSource.originalRef,
          parseResultRef: standardParsed.parseResultRef,
          visibility: { kind: "library-shared" },
        },
      },
    });
    const priorAdoption = await materials.adoptionStore.readAdoption(
      f.world.projectId,
      standardSource.adoptionRef.entityId,
    );
    const selectionLogin = await f.materialAccess.login({
      kind: "login",
      loginAttemptId: "selection-http-login",
      loginName: "c15-uploader",
      password: "c15-uploader-password-changed",
    });
    expect(
      await materials.publications.readPublication(standardPublished.resultRef),
      JSON.stringify(standardPublished),
    ).toMatchObject({ status: "published" });
    await materials.adoptions.execute({
      sessionToken: selectionLogin.sessionToken,
      projectId: f.world.projectId,
      command: {
        schemaVersion: "1",
        commandId: "selection-standard-adopt",
        idempotencyKey: "selection-standard-adopt",
        issuedAt: tick(),
        action: {
          kind: "adopt",
          adoptionId: priorAdoption.adoptionId,
          expectedRevision: priorAdoption.revision,
          publicationRef: standardPublished.resultRef,
          spatialScopeRefs: [f.world.spatialScopeRef],
          validFrom: materialsAt.toISOString(),
        },
      },
    });
    const host = await createCompilationHost({
      knowledgeReader: selectionKnowledge,
      materials,
      currentTime: tick(),
    });
    const selectionCommand = {
      schemaVersion: "1",
      commandId: "prepared-selection-session",
      idempotencyKey: "prepared-selection-session",
      issuedAt: tick(),
      action: {
        kind: "prepare-session",
        selection: {
          processModelReleaseRef: {
            kind: "process-model-release",
            reference: process.reference,
          },
          scopes: [
            {
              scopeId: "A",
              processNodeIds: ["node-1"],
              spatialScopeRefs: [f.world.spatialScopeRef],
              purposes: ["manual-check"],
            },
          ],
          selectedReferenceMaterialIds: [],
          userSupplements: [{ sourceId: "selection-user", content: "合成选择输入，待甲方复核" }],
        },
      },
    };
    // 合成移除资料占满首个候选窗口；真实来源位于后窗，准备命令必须继续收集。
    const emptyWindowIds = Array.from(
      { length: 50 },
      (_, index) => `000-empty-selection-${String(index).padStart(3, "0")}`,
    );
    await f.fixture.runtime.db
      .insertInto("business.material_items")
      .values(
        emptyWindowIds.map((materialId) => ({
          material_id: materialId,
          owner_namespace: f.world.projectId,
          owner_kind: "project",
          project_id: f.world.projectId,
          category: "engineering",
          revision: 1,
          created_by: "synthetic-selection",
          created_at: materialsAt,
        })),
      )
      .execute();
    await f.fixture.runtime.db
      .insertInto("business.material_placements")
      .values(
        emptyWindowIds.map((materialId) => ({
          material_id: materialId,
          revision: 1,
          project_id: f.world.projectId,
          status: "removed",
          spatial_scope_refs: JSON.stringify([f.world.spatialScopeRef]),
          audit: JSON.stringify({
            actorId: "synthetic-selection",
            action: "synthetic-empty-window",
            recordedAt: materialsAt.toISOString(),
          }),
        })),
      )
      .execute();
    const preparedSession = await host.composition.http.execute({
      projectId: f.world.projectId,
      sessionToken: selectionLogin.sessionToken,
      command: selectionCommand,
    });
    expect(preparedSession).toMatchObject({
      kind: "commit",
      receipt: { resultRef: { kind: "rule-compilation-session" } },
    });
    const preparedInput = await host.composition.store.readPreparation({
      projectId: f.world.projectId,
      sessionId: selectionCommand.commandId,
      expectedRevision: 1,
      requestId: "selection-read-frozen",
      authorization: await knowledge.authorizationFor(
        "selection-read-frozen",
        "knowledge-modeling.governance-read",
      ),
    });
    expect(preparedInput.manifest.sources.map((source) => source.kind)).toEqual(
      expect.arrayContaining(["project-fact", "adopted-standard", "user-supplement"]),
    );
    expect(preparedInput.manifest.scoringConfiguration.configurationSetRef).toEqual(
      f.manifest.scoringConfiguration.configurationSetRef,
    );
    expect(preparedInput.manifest.processModelReleaseRef).toEqual(
      selectionCommand.action.selection.processModelReleaseRef,
    );
    // 工程事实和采用按范围自动收集，不冒充用户逐项点选。
    expect(preparedInput.manifest.selection.selectedMaterialIds).toEqual([]);
    expect(
      await host.composition.http.execute({
        projectId: f.world.projectId,
        sessionToken: selectionLogin.sessionToken,
        command: selectionCommand,
      }),
    ).toMatchObject({
      kind: "commit",
      receipt: { replayed: true, resultRef: preparedSession.receipt.resultRef },
    });
    const executeSelection = (command) =>
      host.composition.http.execute({
        projectId: f.world.projectId,
        sessionToken: selectionLogin.sessionToken,
        command,
      });
    const selectionVariant = (id, selection) => ({
      ...selectionCommand,
      commandId: id,
      idempotencyKey: id,
      action: { kind: "prepare-session", selection },
    });
    await expect(
      executeSelection(
        selectionVariant("selection-wrong-scope", {
          ...selectionCommand.action.selection,
          scopes: [
            {
              ...selectionCommand.action.selection.scopes[0],
              spatialScopeRefs: [{ kind: "spatial-scope", reference: ref("unregistered-scope") }],
            },
          ],
        }),
      ),
    ).rejects.toBeDefined();
    await expect(
      executeSelection(
        selectionVariant("selection-wrong-node", {
          ...selectionCommand.action.selection,
          scopes: [
            {
              ...selectionCommand.action.selection.scopes[0],
              processNodeIds: ["unregistered-node"],
            },
          ],
        }),
      ),
    ).rejects.toMatchObject({ code: "BUSINESS_BLOCKED", blockerKind: "process-node-unavailable" });
    await expect(
      executeSelection(
        selectionVariant("selection-stale-process-model", {
          ...selectionCommand.action.selection,
          processModelReleaseRef: {
            ...selectionCommand.action.selection.processModelReleaseRef,
            reference: {
              ...selectionCommand.action.selection.processModelReleaseRef.reference,
              versionId: "stale-version",
            },
          },
        }),
      ),
    ).rejects.toMatchObject({
      code: "BUSINESS_BLOCKED",
      blockerKind: "process-model-release-changed",
    });
    const catalogRevision = await materials.store.readCatalogRevision(f.world.projectId);
    const changedCatalog = vi
      .spyOn(materials.store, "readCatalogRevision")
      .mockResolvedValueOnce(catalogRevision - 1);
    try {
      await expect(
        executeSelection(
          selectionVariant("selection-stale-catalog", selectionCommand.action.selection),
        ),
      ).rejects.toMatchObject({ code: "STALE_VERSION" });
    } finally {
      changedCatalog.mockRestore();
    }
    const reviseSelection = {
      ...selectionCommand,
      commandId: "prepared-selection-revision",
      idempotencyKey: "prepared-selection-revision",
      action: {
        kind: "prepare-source-revision",
        sessionId: selectionCommand.commandId,
        expectedRevision: 1,
        reason: "合成来源补充",
        selection: {
          ...selectionCommand.action.selection,
          userSupplements: [
            { sourceId: "selection-user", content: "补充后的合成说明，待甲方复核" },
          ],
        },
      },
    };
    await expect(
      executeSelection({
        ...reviseSelection,
        commandId: "selection-stale-session",
        idempotencyKey: "selection-stale-session",
        action: { ...reviseSelection.action, expectedRevision: 99 },
      }),
    ).rejects.toMatchObject({ code: "STALE_VERSION" });
    expect(await executeSelection(reviseSelection)).toMatchObject({
      kind: "commit",
      receipt: {
        resultRef: { reference: { entityId: selectionCommand.commandId, versionId: "2" } },
      },
    });
    const revisedInput = await host.composition.store.readPreparation({
      projectId: f.world.projectId,
      sessionId: selectionCommand.commandId,
      expectedRevision: 2,
      requestId: "selection-revised-read",
      authorization: await knowledge.authorizationFor(
        "selection-revised-read",
        "knowledge-modeling.governance-read",
      ),
    });
    expect(
      revisedInput.manifest.sources.find((source) => source.kind === "user-supplement"),
    ).toMatchObject({ content: reviseSelection.action.selection.userSupplements[0].content });
    const manifest = {
      ...f.manifest,
      selection: {
        ...f.manifest.selection,
        catalogRevision: await materials.store.readCatalogRevision(f.world.projectId),
      },
      scopes: ["node-1", "node-5"].map((nodeId) => ({
        scopeId: nodeId,
        processNodeIds: [nodeId],
        spatialScopeRefs: [f.world.spatialScopeRef],
        purposes: ["manual-check", "identification-constraint"],
      })),
    };
    delete manifest.scoringConfiguration;
    const id = "governed-I1-real-rules";
    const manifestRef = await f.put(id, "knowledge-modeling.project-rule-manifest", manifest);
    const commandFor = (commandId, action) => ({
      schemaVersion: "1",
      commandId,
      idempotencyKey: commandId,
      issuedAt: "2030-01-01T00:00:00.000Z",
      action,
    });
    await host.composition.store.mutate({
      projectId: f.world.projectId,
      command: commandFor(id, { kind: "create-session", manifest }),
      artifactRef: manifestRef,
      authorization: await host.authorize({
        invocationId: id,
        branch: "knowledge-modeling.submit-revision",
      }),
    });
    const commandId = `${id}:compile`;
    const started = await host.composition.workflowPort.startRun({
      kind: "start-run",
      commandId,
      idempotencyKey: commandId,
      projectId: f.world.projectId,
      actorId: f.world.uploaderId,
      issuedAt: "2030-01-01T00:00:00.000Z",
      authorization: await host.authorize({
        invocationId: commandId,
        branch: "workflow.start-run",
      }),
      payload: {
        entryMode: "project-rule-compilation",
        graphVersion: host.policy.graphVersion,
        retryPolicyRef: ref("synthetic-retry"),
        compilationSessionRef: { kind: "rule-compilation-session", reference: ref(id) },
        expectedRevision: 1,
        projectRevisionRef: manifest.projectRevisionRef,
        inputManifestRef: manifestRef,
        feedbackRefs: [],
        userRequest: "合成多工序现场核查规则，待甲方复核",
      },
    });
    expect(started.kind).toBe("waiting");
    const claim = await host.tasks.claim({
      workerId: "governed-I1-author",
      leaseDurationMs: 600000,
      now: "2030-01-01T00:00:01.000Z",
    });
    expect(claim.task.envelope.agentTaskRef).toEqual(started.waiting.agentTaskRef);
    const candidate = {
      schemaVersion: "1",
      candidateVersion: 1,
      increments: manifest.scopes.flatMap((scope) => [
        {
          operation: "upsert-rule",
          member: {
            ruleId: `settlement:${scope.scopeId}`,
            versionId: "1",
            name: "合成监测输入约束",
            scopeIds: [scope.scopeId],
            applicability: {
              constructionMethod: ["variable-diameter-shield"],
              stratumCondition: ["soft-soil"],
              engineeringStage: ["expansion-preparation"],
            },
            inputs: [
              {
                inputId: "settlement",
                meaning: "累计沉降",
                dataType: "number",
                unit: "mm",
                target: "settlement-series",
                allowedSourceKinds: ["interface"],
                valueDomain: { min: -1000, max: 1000 },
                runtimeBinding: {
                  target: { kind: "context-subject" },
                  time: { kind: "observed-at" },
                  valueSource: { kind: "evidence" },
                },
              },
            ],
            sourceIds: [manifest.sources[0].sourceId],
            exceptionRuleRefs: [],
            purpose: "identification-constraint",
            requirement: "核验冻结监测窗口",
            requiredEvidence: [],
            assertion: { kind: "literal", value: true },
            assertionSemantics: "engineering-condition",
          },
        },
        {
          operation: "upsert-clause",
          reason: "合成输入绑定要求，待甲方复核",
          clause: {
            clauseId: `${scope.scopeId}:settlement`,
            sourceId: manifest.sources[0].sourceId,
            chapter: scope.scopeId,
            requirement: "核验冻结监测窗口",
            evidence: [],
            scopeIds: [scope.scopeId],
            mandatory: false,
            applicability: { status: "applicable" },
          },
        },
        {
          operation: "upsert-clause",
          reason: "合成用户核查要求，待甲方复核",
          clause: {
            clauseId: scope.scopeId,
            sourceId: manifest.sources[0].sourceId,
            chapter: scope.scopeId,
            requirement: "现场核查",
            evidence: [],
            scopeIds: [scope.scopeId],
            mandatory: false,
            applicability: { status: "applicable" },
          },
        },
        {
          operation: "upsert-rule",
          member: {
            ruleId: `check:${scope.scopeId}`,
            versionId: "1",
            name: "合成现场核查",
            scopeIds: [scope.scopeId],
            applicability: {
              constructionMethod: ["variable-diameter-shield"],
              stratumCondition: ["soft-soil"],
              engineeringStage: ["expansion-preparation"],
            },
            inputs: [],
            sourceIds: [manifest.sources[0].sourceId],
            exceptionRuleRefs: [],
            purpose: "manual-check",
            target: scope.scopeId,
            requirement: "核验现场条件",
            requiredEvidence: ["现场记录"],
          },
        },
        {
          operation: "record-coverage",
          coverage: {
            coverageId: `coverage:${scope.scopeId}`,
            clauseId: scope.scopeId,
            sourceId: manifest.sources[0].sourceId,
            clause: "现场核查",
            scopeIds: [scope.scopeId],
            status: "manual-check",
            ruleRefs: [ref(`check:${scope.scopeId}`)],
          },
        },
        {
          operation: "record-coverage",
          coverage: {
            coverageId: `coverage:settlement:${scope.scopeId}`,
            clauseId: `${scope.scopeId}:settlement`,
            sourceId: manifest.sources[0].sourceId,
            clause: "现场核查",
            scopeIds: [scope.scopeId],
            status: "rule",
            ruleRefs: [ref(`settlement:${scope.scopeId}`)],
          },
        },
      ]),
    };
    const definition = host.registry.get("project-rule-compilation");
    const validation = await definition.validateCandidate(candidate, claim.task);
    expect(validation, JSON.stringify(validation)).toMatchObject({ disposition: "accepted" });
    const completed = await definition.finalizeCandidate(candidate, claim.task);
    const candidateArtifactRef = await f.put(`${id}:candidate`, "agent-candidate", candidate);
    const incrementArtifactRef = await f.put(
      `${id}:increments`,
      "agent-increment",
      candidate.increments,
    );
    const actionId = `${id}:model`;
    // 候选为合成模型输出；定义校验、C08行动/结果登记及C30收口使用真实实现。
    const intentArtifactRef = await f.put(`${id}:intent`, "agent-action-intent", {
      synthetic: true,
    });
    const actionResultArtifactRef = await f.put(`${id}:result`, "agent-action-result", {
      synthetic: true,
      resultRef: completed,
    });
    const reservation = await host.tasks.reserveAction({
      taskRef: claim.task.envelope.agentTaskRef,
      workerId: claim.workerId,
      leaseToken: claim.leaseToken,
      actionId,
      reservationId: `${actionId}:reservation`,
      actionType: "model-invocation",
      sequence: 1,
      idempotencyKey: actionId,
      intentArtifactRef,
      now: "2030-01-01T00:00:02.000Z",
    });
    await host.tasks.completeAction({
      taskRef: claim.task.envelope.agentTaskRef,
      workerId: claim.workerId,
      leaseToken: claim.leaseToken,
      actionId,
      resultRef: completed,
      resultArtifactRef: actionResultArtifactRef,
      usage: { ...reservation.reservation.amount, modelInvocations: 1 },
      activeWallClockMs: 1000,
      now: "2030-01-01T00:00:03.000Z",
    });
    await host.tasks.recordCandidate({
      workerId: claim.workerId,
      leaseToken: claim.leaseToken,
      candidate: {
        schemaVersion: "1",
        taskRef: claim.task.envelope.agentTaskRef,
        candidateVersion: 1,
        parentCandidateVersion: 0,
        candidateArtifactRef,
        incrementArtifactRef,
        validation,
        resultRef: completed,
        disposition: "completed",
        createdAt: "2030-01-01T00:00:04.000Z",
      },
    });
    await host.tasks.completeTask({
      taskRef: claim.task.envelope.agentTaskRef,
      workerId: claim.workerId,
      leaseToken: claim.leaseToken,
      resultRef: completed,
      now: "2030-01-01T00:00:05.000Z",
    });
    await host.composition.settle();
    const readId = `${id}:read`;
    const authorization = await host.authorize({
      invocationId: readId,
      branch: "knowledge-modeling.governance-read",
    });
    const session = await host.composition.store.readSession({
      projectId: f.world.projectId,
      sessionId: id,
      requestId: readId,
      authorization,
    });
    const revision = await host.composition.store.readRevision({
      projectId: f.world.projectId,
      reference: session.currentDraftRef,
      requestId: readId,
      authorization,
    });
    expect(revision.status).toBe("ready");
    const handle = await f.fixture.artifactStore.open({
      schemaVersion: "1",
      requestId: readId,
      idempotencyKey: readId,
      projectId: f.world.projectId,
      actorId: authorization.actorId,
      requestedAt: "2030-01-01T00:00:06.000Z",
      authorization,
      requiredAction: "read-project-business-facts",
      artifactRef: revision.clauseInventoryArtifactRef,
      purposeCode: "knowledge-modeling.project-rule-clause-inventory",
    });
    const chunks = [];
    for await (const chunk of handle.content) chunks.push(chunk);
    await handle.completed;
    const inventory = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    const confirmId = `${id}:confirm`;
    const publication = await host.composition.store.confirmAndPublish({
      projectId: f.world.projectId,
      authorization: await host.authorize({
        invocationId: confirmId,
        branch: "knowledge-modeling.publish-approved-release",
      }),
      authorize: (invocationId, branch) => host.authorize({ invocationId, branch }),
      command: commandFor(confirmId, {
        kind: "confirm-and-publish",
        sessionId: id,
        expectedRevision: session.revision,
        draftRef: session.currentDraftRef,
        clauseInventoryRef: inventory.reference,
        selectedArtifactRefs: [revision.draftArtifactRef],
        availableScopes: manifest.scopes,
        inputManifestRef: manifestRef,
      }),
    });
    expect(
      (
        await host.composition.store.readPublishedDocuments({
          projectId: f.world.projectId,
          requestId: readId,
          authorization,
          limit: 50,
        })
      ).items,
    ).toHaveLength(1);
    const sourceRefresh = await executeSelection({
      ...reviseSelection,
      commandId: "selection-refresh-after-publication",
      idempotencyKey: "selection-refresh-after-publication",
      action: { ...reviseSelection.action, sessionId: id, expectedRevision: session.revision },
    });
    expect(sourceRefresh).toMatchObject({
      kind: "commit",
      receipt: {
        resultRef: { reference: { entityId: id, versionId: String(session.revision + 1) } },
      },
    });
    const refreshed = await host.composition.store.readPreparation({
      projectId: f.world.projectId,
      sessionId: id,
      expectedRevision: session.revision + 1,
      requestId: readId,
      authorization,
    });
    expect(refreshed.manifest.publicationBase?.projectRuleReleaseRef).toEqual(
      publication.resultRef,
    );
    const acceptance = {
      ...loadRetrievalAcceptancePolicy(),
      acceptancePolicyRef: ref("synthetic-project-host-acceptance"),
      datasetRef: ref("synthetic-project-host-dataset"),
      warmupRuns: 5,
      measuredRuns: 20,
    };
    const retrievalPolicy = {
      ...retrievalAcceptancePolicy(),
      acceptancePolicyRef: acceptance.acceptancePolicyRef,
    };
    const businessTransactions = createPostgresTransactionUnit(f.fixture.runtime);
    const generationStore = new PostgresRetrievalAdapter({
      db: f.fixture.runtime.db,
      transactionUnit: businessTransactions,
    });
    const priorityPolicy = {
      ...retrievalPolicy,
      policyRef: ref("synthetic-governed-priority-policy"),
      rankingMode: "priority-pools",
    };
    const frozenFacts = new RetrievalFrozenFactReaderV2({
      generations: generationStore,
      artifacts: sharedArtifacts,
      materials: materials.retrievalSource,
      knowledge: adapter,
    });
    const freezeVisible = vi.spyOn(frozenFacts, "freezeVisibleMembers");
    const readyRules = createDeploymentGovernedIdentificationInputV2({
      preparationReader: knowledge.preparationReader,
      knowledgeReader: adapter,
      contextSource: f.fixture.registry,
      ruleStore: host.composition.store,
      materials,
      artifactStore: sharedArtifacts,
      frozenFacts,
      authorize: ({ invocationId, branch }) => knowledge.authorizationFor(invocationId, branch),
      readRetrievalPolicy: async ({ policyRef }) =>
        policyRef.entityId === priorityPolicy.policyRef.entityId ? priorityPolicy : retrievalPolicy,
    });
    expect(
      await readyRules.prepare({
        projectId: f.world.projectId,
        actorId: knowledge.world.readAuthorization.actorId,
        requestId: "governed-I1-real-with-rules",
        requestedAt: tick(),
        preparationSnapshotRef,
        processModelReleaseRef: { kind: "process-model-release", reference: process.reference },
        retrievalEvidenceBaseReleaseRef: {
          kind: "retrieval-evidence-base-release",
          reference: evidence.reference,
        },
        policySet: { retrievalPolicyRef: retrievalPolicy.policyRef },
      }),
    ).toEqual({ kind: "waiting", reasonCode: "retrieval-index-not-ready" });
    qdrant ??= await startQdrantRetrievalFixture();
    const logRoot = await mkdtemp(join(tmpdir(), "riskflow-project-quality-"));
    const consumer = createPostgresIdempotentConsumer(f.fixture.postgres.worker);
    let recordApi;
    try {
      const source = {
        kind: "knowledge",
        ownerScope: { kind: "project", projectId: f.world.projectId },
        evidenceBaseReleaseRef: {
          kind: "retrieval-evidence-base-release",
          reference: evidence.reference,
        },
        memberReleaseRefs: {
          riskMechanismRef: mechanism,
          standardLibraryRef: standard,
          caseLibraryRef: cases,
        },
      };
      const budgetPolicyRef = ref("synthetic-project-embedding-budget");
      // 固定向量只验证正式索引、质量门和冻结接线，不能作为真实模型质量证据。
      const modelGateway = createDeploymentAuthorizedModelGatewayV1({
        access: f.materialAccess,
        gateway: {
          async embed(request) {
            return {
              schemaVersion: "1",
              invocationId: request.invocationId,
              modelDeploymentRef: request.modelDeploymentRef,
              serverBuildRef: ref("synthetic-embedding"),
              modelVersionRef: ref("synthetic-embedding"),
              usage: { available: false },
              rawResponseRef: { kind: "diagnostic-artifact", reference: ref("synthetic-response") },
              dimensions: retrievalPolicy.dense.dimensions,
              vectors: request.texts.map((text) => {
                const hash = createHash("sha256").update(text).digest();
                return Array.from({ length: retrievalPolicy.dense.dimensions }, (_, index) =>
                  index === (text.includes("GB-50446") ? 0 : 1) ? 1 : (hash[index] + 1) / 2560,
                );
              }),
            };
          },
        },
      });
      const projection = new QdrantRetrievalProjection({ baseUrl: qdrant.baseUrl });
      const publicSources = await materials.catalogReader.read({
        principal: { actorId: f.world.uploaderId },
        ownerScope: { kind: "system" },
        invocationId: "governed-public-dataset",
        query: { limit: 50 },
      });
      expect(publicSources.nextCursor).toBeUndefined();
      const publicIndexed = await Promise.all(
        publicSources.items
          .filter((entry) => entry.publication?.status === "published")
          .map((entry) =>
            materials.retrievalSource.readExact({
              principal: { actorId: f.world.uploaderId },
              publicationRef: entry.publication.publicationRef,
              invocationId: `governed-public-dataset:${entry.item.materialId}`,
              policy: retrievalPolicy,
            }),
          ),
      );
      const qualityGate = createDeploymentRetrievalQualityGateV1({
        foundation: {
          config: {
            instanceId: "synthetic-project-host",
            releaseId: "synthetic",
            configRef: ref("synthetic-project-host"),
            projectBindings: [
              { projectId: f.world.projectId, retrievalBudgetPolicyRef: budgetPolicyRef },
            ],
            localRoots: { logRoot },
            qdrant: { baseUrl: qdrant.baseUrl },
            retrievalQuality: { timeoutMs: 60000, containerRuntime: "testcontainers" },
          },
          runtime: f.fixture.runtime,
          transactionUnit: f.fixture.transactionUnit,
          access: f.materialAccess,
        },
        policies: {
          resolveProject: () => ({ policies: { "retrieval-acceptance": acceptance } }),
          publicRetrieval: { policy: retrievalPolicy, acceptance, budgetPolicyRef },
        },
        datasets: [
          {
            schemaVersion: "2",
            ownerScope: { kind: "system" },
            datasetRef: acceptance.datasetRef,
            sources: publicIndexed.map((entry) => entry.source),
            syntheticSample: true,
            sampleNotice: "合成样本、待甲方复核",
            queries: publicIndexed.map((entry, index) => ({
              queryId: `public-${index}`,
              queryText: entry.members[0].text,
              relevance: [{ source: entry.members[0].source, grade: 3 }],
            })),
          },
          {
            schemaVersion: "2",
            ownerScope: source.ownerScope,
            datasetRef: acceptance.datasetRef,
            sources: [source],
            syntheticSample: true,
            sampleNotice: "合成样本、待甲方复核",
            queries: [
              {
                queryId: "project-standard",
                queryText: "GB-50446",
                relevance: [
                  {
                    source: {
                      kind: "knowledge-entry",
                      ownerScope: source.ownerScope,
                      sourceKind: "standard-library",
                      sourceReleaseRef: standard,
                      sourceEntryId: "standard-1",
                    },
                    grade: 3,
                  },
                ],
              },
            ],
          },
        ],
        modelGateway,
        materials,
        readKnowledge: async ({ source, authorization }) =>
          (
            await adapter.readVisibleEntries({
              projectId: f.world.projectId,
              releaseRefs: Object.values(source.memberReleaseRefs),
              authorization,
            })
          ).map((entry) => ({
            source: {
              kind: "knowledge-entry",
              ownerScope: source.ownerScope,
              sourceKind: entry.sourceKind,
              sourceReleaseRef: entry.sourceReleaseRef,
              sourceEntryId: entry.sourceEntryId,
            },
            text: retrievalMemberText(entry.sourceKind, entry.entry),
          })),
      });
      const handler = new VersionedHybridRetrievalProjectionHandler({
        idempotentConsumer: consumer,
        sourceFacts: {
          readExact: async (input) =>
            adapter.readExact({
              ...input,
              authorization: await knowledge.authorizationFor(
                input.invocationId,
                "knowledge-modeling.identification-basis",
              ),
            }),
        },
        modelGateway,
        generationStore,
        projection,
        policyProvider: { resolveExact: async () => retrievalPolicy },
        qualityGate,
        budgetPolicyRef,
        authorize: ({ eventId }) =>
          knowledge.authorizationFor(eventId, "knowledge-modeling.hybrid-evidence"),
        artifactStore: sharedArtifacts,
        shared: {
          generationStore,
          projection,
          materials: materials.retrievalSource,
          artifactStore: f.fixture.artifactStore,
          authorize: async ({ authorizationContextRef }) =>
            (await f.materialAccess.readMaterialAccessDecision(authorizationContextRef)).context,
          resolveMaterialPolicy: async () => retrievalPolicy,
        },
      });
      const { rows } = await f.fixture.postgres.adminPool.query(
        "SELECT event_json FROM outbox.events WHERE project_id = $1 AND event_type = 'knowledge.identification-basis-published.v1'",
        [f.world.projectId],
      );
      const event = rows
        .map((row) => row.event_json)
        .find(
          (event) =>
            event.payload.retrievalEvidenceBaseReleaseRef.reference.entityId ===
            evidence.reference.entityId,
        );
      expect(event).toBeDefined();
      const outcome = await handler.handle(event);
      expect(outcome, JSON.stringify(outcome)).toMatchObject({ kind: "projected" });
      for (const indexed of publicIndexed) {
        const publicEvent = await f.fixture.postgres.adminPool.query(
          "SELECT event_json FROM outbox.events WHERE event_type='materials.material-index-requested.v1' AND event_json->'payload'->'publicationRef'=$1::jsonb",
          [JSON.stringify(indexed.source.publicationRef)],
        );
        expect(publicEvent.rows).toHaveLength(1);
        const publicScope = createDeploymentAuthorizationScopeV1({ access: f.materialAccess });
        expect(
          await publicScope.runEvent(publicEvent.rows[0].event_json, () =>
            handler.handle(publicEvent.rows[0].event_json),
          ),
        ).toMatchObject({ kind: "projected" });
      }
      expect(
        await generationStore.readGenerationStatus(
          retrievalGenerationRefForV2({
            source,
            policyRef: retrievalPolicy.policyRef,
            modelDeploymentRef: retrievalPolicy.modelDeploymentRef,
            projectionCompatibilityRef: retrievalPolicy.projectionCompatibilityRef,
          }),
        ),
      ).toBe("active");
      const pooled = await readyRules.prepare({
        projectId: f.world.projectId,
        actorId: knowledge.world.readAuthorization.actorId,
        requestId: "governed-I1-priority-pools-ready",
        requestedAt: tick(),
        preparationSnapshotRef,
        processModelReleaseRef: { kind: "process-model-release", reference: process.reference },
        retrievalEvidenceBaseReleaseRef: source.evidenceBaseReleaseRef,
        policySet: { retrievalPolicyRef: priorityPolicy.policyRef },
      });
      expect(pooled, JSON.stringify(pooled)).toMatchObject({
        kind: "prepared",
        context: { retrievalVisibleMembersRef: { kind: "content-artifact" } },
      });
      expect(freezeVisible.mock.lastCall?.[0].priorityBasis).toMatchObject({
        adoptions: expect.arrayContaining([
          expect.objectContaining({
            publicationRef: standardPublished.resultRef,
            spatialScopeIds: [f.world.spatialScopeRef.reference.entityId],
          }),
        ]),
        standards: expect.arrayContaining([
          expect.objectContaining({
            applicability: expect.any(Object),
          }),
        ]),
      });
      const prepared = await readyRules.prepare({
        projectId: f.world.projectId,
        actorId: knowledge.world.readAuthorization.actorId,
        requestId: "governed-I1-real-ready",
        requestedAt: tick(),
        preparationSnapshotRef,
        processModelReleaseRef: { kind: "process-model-release", reference: process.reference },
        retrievalEvidenceBaseReleaseRef: source.evidenceBaseReleaseRef,
        policySet: { retrievalPolicyRef: retrievalPolicy.policyRef },
      });
      expect(prepared, JSON.stringify(prepared)).toMatchObject({
        kind: "prepared",
        context: { projectRuleSnapshot: { schemaVersion: "2" } },
      });
      expect(prepared.readiness.contexts).toHaveLength(2);
      expect(prepared.readiness.contexts.every((context) => !context.ready)).toBe(true);
      const ruleSnapshot = structuredClone(prepared.context.projectRuleSnapshot);
      const runtimeId = "governed-I1-runtime";
      const authorization = await knowledge.authorizationFor(runtimeId, "workflow.resume-run");
      const inputSnapshot = resolveIdentificationInputSnapshot({
        preparationSnapshotRef,
        processModelReleaseRef: process.reference,
        riskMechanismReleaseRef: mechanism.reference,
        retrievalEvidenceBaseReleaseRef: evidence.reference,
        policySet: {
          policySetRef: {
            kind: "identification-policy-set",
            reference: ref("synthetic-I1-policy-set"),
          },
          retrievalPolicyRef: retrievalPolicy.policyRef,
          retrievalReviewAgentPolicyRef: ref("synthetic-review-policy"),
          repairPolicyRef: ref("synthetic-repair-policy"),
          confidencePolicyRef: ref("synthetic-confidence-policy"),
          forcedReviewPolicyRef: ref("synthetic-forced-review-policy"),
          retryPolicyRef: ref("synthetic-retry-policy"),
          modelDeploymentRef: ref("synthetic-candidate-model"),
          promptTemplateRef: ref("synthetic-candidate-prompt"),
        },
        authorizationContextRef: authorization.authorizationContextRef,
        auditTrailRef: knowledge.world.snapshot.auditTrailRef,
        createdBy: authorization.actorId,
        createdAt: ruleSnapshot.observedAt,
        governedContext: prepared.context,
      });
      const inputSnapshotRef = identificationInputSnapshotRefFor({
        projectId: f.world.projectId,
        preparationSnapshotRef,
        policySetRef: inputSnapshot.identificationPolicySetRef,
        processModelReleaseRef: process.reference,
        retrievalEvidenceBaseReleaseRef: evidence.reference,
      });
      const authorizeRuntime = ({ invocationId, branch }) =>
        knowledge.authorizationFor(invocationId, branch);
      const runtime = createDeploymentGovernedRuleRuntimeV2({
        ruleStore: host.composition.store,
        artifactStore: f.fixture.artifactStore,
        authorize: authorizeRuntime,
        validateTarget: createDeploymentRuleTargetReaderV2({
          knowledgeReader: selectionKnowledge,
          authorize: authorizeRuntime,
          contextSource: f.fixture.registry,
          monitoringStore: f.fixture.monitoringStore,
        }),
      });
      const runtimeRead = {
        projectId: f.world.projectId,
        actorId: authorization.actorId,
        requestId: runtimeId,
        requestedAt: tick(),
        authorization,
        inputSnapshotRef,
        inputSnapshot,
      };
      const workItems = ruleSnapshot.bindings.flatMap((binding) =>
        binding.contexts.map((context) => ({
          nodeId: context.subject.nodeId,
          spatialScopeRefs: [context.spatialScopeRef],
        })),
      );
      await expect(runtime.inspect({ ...runtimeRead, workItem: workItems[0] })).resolves.toEqual({
        ready: false,
      });
      const checkEvidence = await f.fixture.monitoringStore.resolveFileEvidence(
        f.world.projectId,
        knowledge.world.evidence.slice(0, 1),
      );
      expect(checkEvidence).toHaveLength(1);
      await expect(
        materials.artifacts.readFileEvidence({
          principal: { actorId: authorization.actorId },
          invocationId: `${runtimeId}:evidence-direct`,
          evidence: checkEvidence[0],
        }),
      ).resolves.toBeDefined();
      const recordLogin = await f.materialAccess.login({
        kind: "login",
        loginAttemptId: "governed-record-check-uploader",
        loginName: "c15-uploader",
        password: "c15-uploader-password-changed",
      });
      const recordHeaders = {
        origin: "https://ui.example",
        cookie: `${HTTP_COOKIE_NAME_V1}=${recordLogin.sessionToken}`,
      };
      const recordPath = `/api/v1/projects/${f.world.projectId}/rule-compilation`;
      recordApi = buildApi({
        access: f.materialAccess,
        publicOrigin: "https://ui.example",
        ports: { ruleCompilation: host.composition.http },
        now: () => new Date(clock),
      });
      const adminLogin = await f.materialAccess.login({
        kind: "login",
        loginAttemptId: "governed-record-check-admin",
        loginName: "c15-admin",
        password: "c15-admin-password-changed",
      });
      const adminHeaders = {
        origin: "https://ui.example",
        cookie: `${HTTP_COOKIE_NAME_V1}=${adminLogin.sessionToken}`,
      };
      const manualCheckCount = async () =>
        (
          await f.fixture.postgres.adminPool.query(
            "SELECT count(*)::int AS count FROM business.project_rule_manual_checks WHERE project_id = $1",
            [f.world.projectId],
          )
        ).rows[0].count;
      const sendManualCheck = (headers, command) =>
        recordApi.inject({ method: "POST", url: recordPath, headers, payload: command });
      let checkedGovernanceDenial = false;
      const recordChecks = async (snapshot, requestId) => {
        const selections = [];
        for (const [index, binding] of snapshot.bindings.entries()) {
          const context = binding.contexts[0];
          const ruleRef = ref(`check:${binding.scopeId}`);
          const commandId = `${requestId}:check:${index}`;
          const command = commandFor(commandId, {
            kind: "record-manual-check",
            check: {
              schemaVersion: "2",
              ruleSetReleaseRef: binding.releaseRef,
              ruleRef,
              targetRef: context.subject,
              spatialScopeRef: context.spatialScopeRef,
              observedAt: snapshot.observedAt,
              result: "satisfied",
              evidence: checkEvidence,
            },
          });
          if (!checkedGovernanceDenial) {
            const countBeforeDeniedCheck = await manualCheckCount();
            const deniedCheck = await sendManualCheck(adminHeaders, command);
            expect(deniedCheck.statusCode, deniedCheck.body).toBe(404);
            expect(deniedCheck.json()).toMatchObject({ code: "NOT_FOUND", retryable: false });
            expect(await manualCheckCount()).toBe(countBeforeDeniedCheck);
            checkedGovernanceDenial = true;
          }
          const response = await sendManualCheck(recordHeaders, command);
          expect(response.statusCode, response.body).toBe(200);
          const recorded = response.json().receipt;
          expect(recorded).toMatchObject({ replayed: false });
          selections.push({
            requiredManifestRef: context.requiredManifestRef,
            ruleRef,
            checkRefs: [recorded.resultRef.reference],
          });
        }
        return selections;
      };
      const selections = await recordChecks(ruleSnapshot, runtimeId);
      await expect(runtime.inspect({ ...runtimeRead, workItem: workItems[0] })).resolves.toEqual({
        ready: false,
      });
      const supplementRef = await runtime.prepareSupplement({
        ...runtimeRead,
        workItems,
        selections,
      });
      await runtime.acceptSupplement({ ...runtimeRead, workItems, supplementRef });
      for (const workItem of workItems)
        expect(
          await runtime.inspect({
            ...runtimeRead,
            workItem,
            projectRuleSupplementRef: supplementRef,
          }),
        ).toEqual({ ready: true });
      expect(prepared.context.projectRuleSnapshot).toEqual(ruleSnapshot);
      const unavailable = vi.fn(() => {
        throw new Error("outside this acceptance stage");
      });
      const businessArtifacts = createDeploymentAuthorizedArtifactStoreV1({
        access: f.materialAccess,
        store: {
          put: f.fixture.artifactStore.put.bind(f.fixture.artifactStore),
          open: f.fixture.artifactStore.open.bind(f.fixture.artifactStore),
          readManifest: f.fixture.artifactRegistry.readManifest.bind(f.fixture.artifactRegistry),
        },
      });
      const authorizeBranch = ({ invocationId, branch }) =>
        knowledge.authorizationFor(invocationId, branch);
      const runtimeAuthorization = {
        async verifyCurrent(input) {
          const decision = await f.fixture.access.verify({
            authorizationContextRef: input.authorization.authorizationContextRef,
            projectId: f.world.projectId,
            invocationId: input.invocationId,
            branch: input.branch,
            requestedSpatialScopeRefs: input.authorization.spatialScopeRefs,
            requestedSourceVersionRefs: [],
          });
          return decision.redacted ? undefined : decision.context;
        },
      };
      const reviewPolicy = syntheticRetrievalReviewPolicy();
      const retryPolicy = {
        schemaVersion: "1",
        policyRef: ref("synthetic-governed-retry"),
        maxAttempts: 2,
        backoffMs: 0,
      };
      const policySet = {
        schemaVersion: "1",
        policySetRef: {
          kind: "identification-policy-set",
          reference: ref(`policy-set-${f.world.projectId}`),
        },
        retrievalPolicyRef: retrievalPolicy.policyRef,
        retrievalReviewAgentPolicyRef: reviewPolicy.policyRef,
        repairPolicyRef: ref("synthetic-repair-policy"),
        confidencePolicyRef: ref("synthetic-confidence-policy"),
        forcedReviewPolicyRef: ref("synthetic-forced-review-policy"),
        mergePolicyRef: ref("synthetic-merge-policy"),
        ruleValidationPolicyRef: ref("synthetic-rule-validation"),
        retryPolicyRef: retryPolicy.policyRef,
        modelDeploymentRef: reviewPolicy.modelDeploymentRef,
        promptTemplateRef: reviewPolicy.promptTemplateRef,
        retryPolicy,
      };
      const facts = new RetrievalFrozenFactReaderV2({
        generations: generationStore,
        artifacts: businessArtifacts,
        materials: materials.retrievalSource,
        knowledge: adapter,
      });
      let graph;
      let context;
      const retrievalFailures = [];
      const retrievalService = new HybridRetrievalService({
        inputReader: { readExact: (input) => context.queryInputReader.readExact(input) },
        generationStore,
        projection,
        sourceFacts: adapter,
        modelGateway,
        artifactStore: businessArtifacts,
        shared: { generationStore, projection, sourceFacts: facts },
        budgetPolicyRef,
        failureSink: {
          record: async (failure) => {
            retrievalFailures.push(failure);
          },
        },
      });
      const authorizeRules = (requestId) =>
        knowledge.authorizationFor(requestId, "knowledge-modeling.governance-read");
      context = createIdentificationContextComposition({
        db: f.fixture.runtime.db,
        transactionUnit: businessTransactions,
        artifactStore: businessArtifacts,
        inputReader: { readExact: (input) => graph.adapter.contextInputReader.readExact(input) },
        authorization: {
          issueReadContext: authorizeBranch,
          verifyCurrent: (input) => runtimeAuthorization.verifyCurrent(input),
        },
        knowledgeReader: adapter,
        hybridPolicy: { resolveExact: async () => retrievalPolicy },
        hybridStore: generationStore,
        retrievalService,
        taskReader: host.tasks,
        reviewPolicy,
        registry: host.registry,
        now: () => new Date(clock),
        shared: {
          facts,
          authorizeReviewInputs: createReviewInputAuthorizer(
            materialFoundation.readArtifactManifest,
            async (request) =>
              (
                await f.materialAccess.authorizeBusinessAction({
                  ...request,
                  actions: [...MODULE_BRANCH_ACTION_V1["agent-task.start-task"]],
                  requestedSourceVersionRefs: [],
                })
              ).context,
          ),
          resolveRuleSnapshot: runtime.resolveRuleSnapshot,
          readRules: async ({ snapshot, nodeId, spatialScopeRefs, requestId }) =>
            host.composition.store.readRuntimeRules({
              projectId: f.world.projectId,
              requestId,
              snapshot: snapshot.projectRuleSnapshot,
              nodeId,
              spatialScopeRefs,
              subject: {
                kind: "process-node",
                processModelReleaseRef: snapshot.processModelReleaseRef,
                nodeId,
              },
              authorization: await authorizeRules(requestId),
            }),
          checkRules: async ({ snapshot, nodeId, spatialScopeRefs, requestId }) =>
            (
              await host.composition.store.readRuntimeReadiness({
                projectId: f.world.projectId,
                requestId,
                snapshot: snapshot.projectRuleSnapshot,
                nodeId,
                spatialScopeRefs,
                subject: {
                  kind: "process-node",
                  processModelReleaseRef: snapshot.processModelReleaseRef,
                  nodeId,
                },
                authorization: await authorizeRules(requestId),
              })
            ).contexts.every((entry) => entry.ready),
        },
      });
      graph = createIdentificationGraphComposition({
        governedInput: readyRules,
        governedRules: runtime,
        db: f.fixture.runtime.db,
        transactionUnit: businessTransactions,
        artifactStore: businessArtifacts,
        authorization: f.fixture.access,
        runtimeAuthorization,
        authorizeDownstream: authorizeBranch,
        issueReadContext: async (input) => ({
          authorization: await authorizeBranch(input),
          invocationId: input.invocationId,
        }),
        checkpointer,
        policyProvider: { resolveExact: async () => policySet },
        reviewPolicy: async () => reviewPolicy,
        basisResolver: adapter,
        preparationReader: knowledge.preparationReader,
        knowledgeReleaseReader: adapter,
        contextService: context.service,
        agentTasks: host.tasks,
        agentTaskReader: host.tasks,
        finalizationService: {
          analyze: unavailable,
          finalize: unavailable,
          readZeroResult: unavailable,
        },
        reviewDecisionReader: { readExact: unavailable },
        acceptanceRoutes: { readExact: unavailable },
        recoveryConsumer: consumer,
        recoveryAuthorization: unavailable,
        now: () => new Date(clock),
      });
      const parent = createRiskFlowGraphComposition({
        db: f.fixture.runtime.db,
        transactionUnit: businessTransactions,
        artifactStore: businessArtifacts,
        authorization: f.fixture.access,
        runtimeAuthorization,
        checkpointer,
        identificationRuntime: graph.runtime,
        humanDecisionProof: { verifyHumanDecisionCommitted: unavailable },
        assessmentRuntime: { start: unavailable, resume: unavailable, cancel: unavailable },
        identificationPreparation: {
          read: (input) => knowledge.preparationReader.readExactPreparation(input),
        },
        riskSpatialPairing: { resolve: unavailable },
        retryPolicy: { read: async () => retryPolicy },
        subGraphVersions: {
          identification: identificationGraphVersion,
          assessment: ref("synthetic-unused-assessment"),
        },
        retryPolicyRef: retryPolicy.policyRef,
        now: () => new Date(clock),
      });
      const startId = "governed-parent-start";
      const parentStart = await parent.runtime.workflowPort.startRun({
        kind: "start-run",
        projectId: f.world.projectId,
        actorId: authorization.actorId,
        commandId: startId,
        idempotencyKey: startId,
        issuedAt: tick(),
        authorization: await knowledge.authorizationFor(startId, "workflow.start-run"),
        payload: {
          entryMode: "identify-and-assess",
          graphVersion: riskFlowGraphVersion,
          retryPolicyRef: retryPolicy.policyRef,
          projectRevisionRef: knowledge.world.snapshot.projectRevisionRef,
          spatialScopeRefs: knowledge.world.spatialScopeRefs,
          sourceVersionRefs: knowledge.world.sourceVersionRefs,
          assessmentContexts: [
            {
              spatialScopeRef: f.world.spatialScopeRef,
              applicabilityMetadataSnapshotRef: f.world.applicabilitySnapshotRef,
            },
          ],
        },
      });
      expect(parentStart, JSON.stringify(parentStart)).toMatchObject({ kind: "waiting" });
      const bindId = "governed-parent-bind-preparation";
      const bound = await parent.runtime.applyIdentificationPreparation({
        projectId: f.world.projectId,
        actorId: authorization.actorId,
        authorization: await knowledge.authorizationFor(bindId, "workflow.resume-run"),
        authorizationBranch: "workflow.resume-run",
        commandId: bindId,
        idempotencyKey: bindId,
        issuedAt: tick(),
        runRef: parentStart.workflowRunRef,
        identificationPreparationSnapshotRef: preparationSnapshotRef,
      });
      expect(bound).toMatchObject({
        status: "waiting",
        stage: "identification",
        lastWaitingRef: { kind: "project-rule-check" },
      });
      const parentReadId = "governed-parent-read";
      const parentCursor = await parent.registrationStore.readLatestRunState({
        projectId: f.world.projectId,
        runId: bound.runRef.reference.entityId,
        actorId: authorization.actorId,
        invocationId: parentReadId,
        requestedAt: tick(),
        authorization: await knowledge.authorizationFor(parentReadId, "workflow.resume-run"),
      });
      const childRef = parentCursor.state.identificationRunRef;
      expect(childRef).toBeDefined();
      const readChild = async () =>
        graph.registrationStore.readLatestRunState({
          projectId: f.world.projectId,
          runId: childRef.reference.entityId,
          actorId: authorization.actorId,
          requestedAt: tick(),
          authorization: await knowledge.authorizationFor(
            "governed-child-read",
            "risk-identification.plan",
          ),
        });
      const before = await readChild();
      expect(before.state).toMatchObject({
        status: "waiting",
        lastWaitingRef: { kind: "project-rule-check" },
      });
      const childRows = async () =>
        graph.registrationStore.listRunRows({
          projectId: f.world.projectId,
          runId: childRef.reference.entityId,
          actorId: authorization.actorId,
          requestedAt: tick(),
          authorization: await knowledge.authorizationFor(
            "governed-child-rows",
            "risk-identification.plan",
          ),
        });
      const beforeRows = await childRows();
      const planRow = beforeRows.find((row) => row.resultKind === "work-plan");
      expect(planRow).toBeDefined();
      const readPlan = async () =>
        graph.adapter.workPlanReader.readExact({
          projectId: f.world.projectId,
          workPlanRef: planRow.workPlanRef,
          actorId: authorization.actorId,
          requestedAt: tick(),
          authorization: await knowledge.authorizationFor(
            "governed-plan-read",
            "risk-identification.plan",
          ),
        });
      const plan = await readPlan();
      expect(plan.kind).toBe("succeeded");
      const actualSnapshot = plan.read.inputSnapshot.projectRuleSnapshot;
      const factManifest = {
        projectId: f.world.projectId,
        inputSnapshotRef: plan.read.inputSnapshotRef,
        projectRuleSnapshot: actualSnapshot,
      };
      const factTask = {
        envelope: {
          projectId: f.world.projectId,
          actorId: authorization.actorId,
          commandId: "governed-fact-source",
          parentRunRef: childRef,
        },
      };
      const factSources = await createDeploymentIdentificationRuleFactSourcesV1({
        readArtifactManifest: f.fixture.artifactRegistry.readManifest.bind(
          f.fixture.artifactRegistry,
        ),
        inputSnapshots: graph.adapter,
        preparationReader: knowledge.preparationReader,
        ruleStore: host.composition.store,
        materials,
        monitoringStore: f.fixture.monitoringStore,
        authorize: authorizeBranch,
        now: tick,
      })(factTask, factManifest);
      const factPreparation = await knowledge.preparationReader.readExactPreparation({
        projectId: f.world.projectId,
        actorId: authorization.actorId,
        requestId: "governed-fact-source-expected",
        requestedAt: tick(),
        preparationSnapshotRef,
      });
      expect(factPreparation.kind).toBe("ok");
      const retainedInput = factPreparation.result.inputs.find(
        (item) => item.retainedSegmentIds.length,
      );
      const factOriginal = await materials.store.readSourceOriginal(
        f.world.projectId,
        retainedInput.sourceVersionRef,
      );
      const factParse = await materials.store.readSegmentParse(
        f.world.projectId,
        retainedInput.retainedSegmentIds[0],
      );
      const factEvidence = {
        kind: "file",
        originalRef: factOriginal.originalRef,
        parseResultRef: factParse.parseResultRef,
        locator: {
          sourceSegmentId: retainedInput.retainedSegmentIds[0],
          location: await materials.store.readLegacySegmentLocator(
            factOriginal.ownerScope,
            factParse.parseResultRef,
            retainedInput.retainedSegmentIds[0],
          ),
        },
      };
      const factRead = await factSources.readSource({
        manifest: factManifest,
        requirement: { context: actualSnapshot.bindings[0].contexts[0] },
        source: { kind: "document-statement", evidence: factEvidence },
      });
      expect(factRead).toMatchObject({ kind: "semantic", evidence: [factEvidence] });
      expect(factRead.text.length).toBeGreaterThan(0);
      const factPolicy = {
        schemaVersion: "1",
        policyRef: ref("governed-fact-policy"),
        definitionRef: ref("governed-fact-definition"),
        incrementSchemaRef: ref("governed-fact-increments"),
        validationPolicyRef: ref("governed-fact-validation"),
        catalogToolRef: ref("governed-fact-catalog"),
        sourceToolRef: ref("governed-fact-source"),
        budgetPolicyRef: ref("governed-fact-budget"),
        budgetPolicy: {
          schemaVersion: "2",
          policyRef: ref("governed-fact-budget"),
          modelDeploymentRef: ref("governed-fact-model"),
          promptTemplateRef: ref("governed-fact-prompt"),
          toolPolicyRef: ref("governed-fact-tools"),
          harnessPolicyRef: ref("governed-fact-harness"),
          maxTurns: 4,
          maxWeightedTokens: 2097152,
          outputTokenWeight: 4,
          maxCandidates: 100,
          maxObjects: 10000,
          maxTransientRetries: 2,
          maxConcurrentActions: 1,
          maxWallClockMs: 600000,
        },
      };
      const factExtraction = createDeploymentRuleFactExtractionV1({
        foundation: {
          config: { projectBindings: [{ projectId: f.world.projectId }] },
          artifactStore: f.fixture.artifactStore,
          authorizationScope: {
            authorizeDownstream: async ({ invocationId, branch }) =>
              knowledge.authorizationFor(invocationId, branch),
          },
        },
        policies: { resolveProject: () => ({ policies: { "rule-fact-extraction": factPolicy } }) },
        registry: host.registry,
        review: new PostgresReviewAuditAdapter({
          db: f.fixture.runtime.db,
          transactionUnit: businessTransactions,
          access: f.fixture.access,
        }),
        sources: async () => {
          throw new Error("prepare must not read sources");
        },
        now: tick,
      });
      expect(factExtraction.ready).toBe(true);
      const factRuntime = createDeploymentIdentificationRuleFactsV1({
        foundation: {
          artifactStore: f.fixture.artifactStore,
          readArtifactManifest: f.fixture.artifactRegistry.readManifest.bind(
            f.fixture.artifactRegistry,
          ),
        },
        policies: { resolveProject: () => ({ policies: { "rule-fact-extraction": factPolicy } }) },
        ruleStore: host.composition.store,
        tasks: host.tasks,
        extraction: () => factExtraction,
        graphAdapter: () => graph.adapter,
        authorize: ({ invocationId, branch }) => knowledge.authorizationFor(invocationId, branch),
      });
      const factInput = {
        projectId: f.world.projectId,
        actorId: authorization.actorId,
        requestId: "governed-I2-facts",
        requestedAt: tick(),
        authorization,
        inputSnapshotRef: plan.read.inputSnapshotRef,
        inputSnapshot: plan.read.inputSnapshot,
      };
      const firstFactTaskRef = await factRuntime.prepare(factInput);
      expect(firstFactTaskRef).toBeDefined();
      const firstFactTask = await host.tasks.getTask(firstFactTaskRef);
      expect(firstFactTask).toMatchObject({
        envelope: {
          taskType: "rule-fact-extraction",
          parentRunRef: plan.read.inputSnapshot.identificationRunRef,
          budgetPolicyRef: factPolicy.budgetPolicy.policyRef,
        },
        budgetLedger: { used: expect.objectContaining({}), currentConcurrency: 0 },
      });
      const manifestHandle = await f.fixture.artifactStore.open({
        schemaVersion: "1",
        requestId: "governed-facts-manifest-read",
        idempotencyKey: "governed-facts-manifest-read",
        projectId: f.world.projectId,
        actorId: firstFactTask.envelope.actorId,
        requestedAt: tick(),
        authorization: firstFactTask.envelope.authorization,
        requiredAction: firstFactTask.envelope.authorization.grantedActions[0],
        artifactRef: firstFactTask.envelope.frozenInputRef,
        purposeCode: "knowledge-modeling.rule-fact-manifest",
      });
      const manifestChunks = [];
      for await (const chunk of manifestHandle.content) manifestChunks.push(chunk);
      await manifestHandle.completed;
      const producedManifest = JSON.parse(Buffer.concat(manifestChunks).toString("utf8"));
      expect(producedManifest).toMatchObject({
        inputSnapshotRef: plan.read.inputSnapshotRef,
        requirements: expect.arrayContaining([
          expect.objectContaining({
            inputId: "settlement",
            valueSource: { kind: "evidence" },
            timeScope: { kind: "instant", at: actualSnapshot.observedAt },
          }),
        ]),
      });
      expect(producedManifest.projectRuleSnapshot).toEqual(actualSnapshot);
      expect(
        new Set(producedManifest.requirements.map((item) => item.context.subject.nodeId)),
      ).toEqual(new Set(["node-1", "node-5"]));
      expect(await factRuntime.prepare(factInput)).toEqual(firstFactTaskRef);
      const replayedFactTask = await host.tasks.getTask(firstFactTaskRef);
      expect(replayedFactTask.envelope.frozenInputRef).toEqual(
        firstFactTask.envelope.frozenInputRef,
      );
      expect(replayedFactTask.budgetLedger).toEqual(firstFactTask.budgetLedger);
      const factTaskRows = await f.fixture.postgres.adminPool.query(
        "SELECT count(*)::int AS count FROM business.agent_tasks WHERE project_id = $1 AND task_type = $2",
        [f.world.projectId, "rule-fact-extraction"],
      );
      expect(factTaskRows.rows[0].count).toBe(1);
      const actualSelections = await recordChecks(actualSnapshot, "governed-actual-check");
      const resumeId = "governed-parent-resume-checks";
      const resume = {
        kind: "resume-run",
        commandId: resumeId,
        idempotencyKey: resumeId,
        projectId: f.world.projectId,
        actorId: authorization.actorId,
        issuedAt: tick(),
        authorization: await knowledge.authorizationFor(resumeId, "workflow.resume-run"),
        payload: {
          workflowRunRef: bound.runRef,
          expectedStateVersion: bound.runVersionId,
          resumeCause: { kind: "project-rule-checks-ready", selections: actualSelections },
        },
      };
      const staleId = "governed-parent-resume-stale-checks";
      await expect(
        parent.runtime.workflowPort.resumeRun({
          ...resume,
          commandId: staleId,
          idempotencyKey: staleId,
          authorization: await knowledge.authorizationFor(staleId, "workflow.resume-run"),
          payload: {
            ...resume.payload,
            resumeCause: {
              kind: "project-rule-checks-ready",
              selections: actualSelections.map((selection) => ({
                ...selection,
                requiredManifestRef: {
                  ...selection.requiredManifestRef,
                  reference: {
                    ...selection.requiredManifestRef.reference,
                    versionId: `sha256:${"f".repeat(64)}`,
                  },
                },
              })),
            },
          },
        }),
      ).resolves.toMatchObject({
        kind: "failed",
        error: { code: "STALE_VERSION", retryable: false },
      });
      expect(await readChild()).toEqual(before);
      const readParent = async () =>
        parent.registrationStore.readLatestRunState({
          projectId: f.world.projectId,
          runId: bound.runRef.reference.entityId,
          actorId: authorization.actorId,
          invocationId: parentReadId,
          requestedAt: tick(),
          authorization: await knowledge.authorizationFor(parentReadId, "workflow.resume-run"),
        });
      const faultId = "governed-parent-resume-interrupted";
      const faultAuthorization = await knowledge.authorizationFor(faultId, "workflow.resume-run");
      vi.spyOn(graph.runtime, "resume").mockRejectedValueOnce(
        new Error("synthetic transport fault"),
      );
      await expect(
        parent.runtime.workflowPort.resumeRun({
          ...resume,
          commandId: faultId,
          idempotencyKey: faultId,
          authorization: faultAuthorization,
        }),
      ).resolves.toMatchObject({ kind: "failed", error: { code: "TRANSIENT_FAILURE" } });
      const interrupted = await readParent();
      expect(interrupted.state.status).toBe("retryable-failure");
      const recoverId = "governed-parent-recover";
      const recovered = await parent.runtime.resume({
        projectId: f.world.projectId,
        actorId: authorization.actorId,
        commandId: recoverId,
        idempotencyKey: recoverId,
        issuedAt: tick(),
        validAt: tick(),
        authorization: await knowledge.authorizationFor(recoverId, "workflow.resume-run"),
        runRef: bound.runRef,
        expectedRunVersionId: interrupted.state.runVersionId,
        resumeCause: { kind: "transient-recovered" },
      });
      expect(recovered).toMatchObject({
        status: "waiting",
        lastWaitingRef: bound.lastWaitingRef,
      });
      resume.payload.expectedStateVersion = recovered.runVersionId;
      const resumed = await parent.runtime.workflowPort.resumeRun(resume);
      const after = await readChild();
      expect(
        resumed,
        JSON.stringify({
          resumed,
          childError: after.state.lastErrorRef,
          retrievalFailures,
        }),
      ).toMatchObject({ kind: "waiting" });
      expect(after.state).toMatchObject({
        runId: childRef.reference.entityId,
        status: "waiting",
        stage: "I3",
        lastWaitingRef: { kind: "retrieval-review-agent" },
      });
      expect(after.state.projectRuleSupplementRef).toBeDefined();
      const taskRef = after.state.lastWaitingRef.agentTaskRef;
      const taskBeforeReplay = await host.tasks.getTask(taskRef);
      expect(taskBeforeReplay.envelope.taskType).toBe("retrieval-review");
      const reviewInput = await context.service.readReviewModelInput(taskBeforeReplay);
      expect(reviewInput.candidateSet).toMatchObject({
        schemaVersion: "2",
        inputSnapshotRef: plan.read.inputSnapshotRef,
        projectRuleSupplementRef: after.state.projectRuleSupplementRef,
      });
      expect(reviewInput.candidateSet.members.length).toBeGreaterThan(0);
      expect(reviewInput.candidateSet.members.every((member) => member.entry.text.length > 0)).toBe(
        true,
      );
      await expect(parent.runtime.workflowPort.resumeRun(resume)).resolves.toMatchObject({
        kind: "failed",
        error: { code: "STALE_VERSION" },
      });
      expect((await readChild()).state.lastWaitingRef.agentTaskRef).toEqual(taskRef);
      expect((await host.tasks.getTask(taskRef)).budgetLedger).toEqual(
        taskBeforeReplay.budgetLedger,
      );
      expect(
        (await childRows()).filter((row) =>
          ["input-snapshot", "work-plan"].includes(row.resultKind),
        ),
      ).toEqual(
        beforeRows.filter((row) => ["input-snapshot", "work-plan"].includes(row.resultKind)),
      );
      expect(await readPlan()).toEqual(plan);
      expect(unavailable).not.toHaveBeenCalled();

      materialsAt = new Date("2030-01-03T00:00:00.000Z");
      f.setCurrentTime(materialsAt.toISOString());
      const sharingMaterials = createDeploymentMaterialsV1({
        foundation: { ...materialFoundation, artifactStore: sharedArtifacts },
        now: () => new Date(materialsAt),
      });
      const sharedSession = await f.materialAccess.login({
        kind: "login",
        loginAttemptId: "shared-source-login",
        loginName: "c15-uploader",
        password: "c15-uploader-password-changed",
      });
      const sourceDocument = await sharingMaterials.artifacts.readParsedDocument({
        principal: { sessionToken: sharedSession.sessionToken },
        invocationId: "sharing-file-evidence",
        originalRef: f.materialSources.projectFact.originalRef,
        parseResultRef: f.materialSources.projectFact.parseResultRef,
      });
      const sharedSegment = sourceDocument.document.textBlocks.find(
        (block) => block.sourceSegmentId,
      );
      expect(sharedSegment).toBeDefined();
      const sharedLocation = await sharingMaterials.store.readLegacySegmentLocator(
        { kind: "project", projectId: f.world.projectId },
        f.materialSources.projectFact.parseResultRef,
        sharedSegment.sourceSegmentId,
      );
      const shareCommand = {
        schemaVersion: "1",
        commandId: "synthetic-explicit-shared-case",
        idempotencyKey: "synthetic-explicit-shared-case",
        issuedAt: "2030-01-03T00:00:00.000Z",
        action: {
          kind: "share-derived",
          sourceProjectId: f.world.projectId,
          artifactRef: sharedSourceCandidates.get("case-library"),
          sharedText: "经人工脱敏的合成案例摘要，待甲方复核。",
          evidence: [
            {
              kind: "file",
              originalRef: f.materialSources.projectFact.originalRef,
              parseResultRef: f.materialSources.projectFact.parseResultRef,
              locator: { sourceSegmentId: sharedSegment.sourceSegmentId, location: sharedLocation },
            },
          ],
          name: "脱敏合成案例",
          visibility: { kind: "library-shared" },
        },
      };
      const shared = await sharingMaterials.commands.execute({
        sessionToken: sharedSession.sessionToken,
        command: shareCommand,
      });
      const sharedOriginal = await sharingMaterials.store.readOriginal(shared.resultRef);
      expect(sharedOriginal.ownerScope).toEqual({ kind: "system" });
      const sharedManifest = await f.fixture.artifactRegistry.readManifest(
        "riskflow-system",
        sharedOriginal.artifactRef,
      );
      expect(sharedManifest.parentArtifactRefs).toEqual([]);
      expect(sharedManifest.evidenceReferences).toEqual([]);
      expect(
        await sharingMaterials.publications.readCurrentPublication(sharedOriginal.materialId),
      ).toBeUndefined();
      const sharedReplay = await sharingMaterials.commands.execute({
        sessionToken: sharedSession.sessionToken,
        command: shareCommand,
      });
      expect(sharedReplay.resultRef).toEqual(shared.resultRef);
      expect(sharedReplay.replayed).toBe(true);
      await expect(
        sharingMaterials.commands.execute({
          sessionToken: sharedSession.sessionToken,
          command: { ...shareCommand, action: { ...shareCommand.action, sharedText: "不同正文" } },
        }),
      ).rejects.toMatchObject({ code: expect.stringContaining("IDEMPOTENCY_CONFLICT") });
      const readShared = await sharingMaterials.artifacts.openOriginal({
        principal: { sessionToken: sharedSession.sessionToken },
        invocationId: "read-shared-summary",
        originalRef: shared.resultRef,
      });
      const sharedBytes = [];
      for await (const chunk of readShared.artifact.content) sharedBytes.push(chunk);
      await readShared.artifact.completed;
      expect(Buffer.concat(sharedBytes).toString("utf8")).toBe(shareCommand.action.sharedText);
      const sharedItem = await sharingMaterials.store.readItem(sharedOriginal.materialId);
      const sharedParsed = await sharingMaterials.store.readCurrentParse(shared.resultRef);
      const publishedSummary = await sharingMaterials.commands.execute({
        sessionToken: sharedSession.sessionToken,
        command: {
          schemaVersion: "1",
          commandId: "publish-shared-case",
          idempotencyKey: "publish-shared-case",
          issuedAt: "2030-01-03T00:00:00.000Z",
          action: {
            kind: "publish",
            materialId: sharedOriginal.materialId,
            expectedRevision: sharedItem.revision,
            originalRef: shared.resultRef,
            parseResultRef: sharedParsed.parseResultRef,
            visibility: { kind: "library-shared" },
          },
        },
      });
      expect(
        await sharingMaterials.publications.readPublication(publishedSummary.resultRef),
      ).toMatchObject({
        approval: { kind: "user-confirmed" },
        originalRef: shared.resultRef,
        status: "published",
      });
      const rejectionCode = (promise) =>
        promise.then(
          () => "unexpected-success",
          (error) => error.details?.code ?? error.code,
        );
      const sharingAdmin = await f.materialAccess.login({
        kind: "login",
        loginAttemptId: "sharing-reader-admin",
        loginName: "c15-admin",
        password: "c15-admin-password-changed",
      });
      expect(
        await f.materialAccess.systemAdministration.execute({
          schemaVersion: "1",
          commandId: "create-sharing-public-reader",
          idempotencyKey: "create-sharing-public-reader",
          issuedAt: materialsAt.toISOString(),
          sessionToken: sharingAdmin.sessionToken,
          payload: {
            kind: "create-account",
            expectedVersion: "none",
            loginName: "shared-public-reader",
            displayName: "无工程资格的公共读者",
            password: "synthetic-sharing-reader-password",
          },
        }),
      ).toMatchObject({ kind: "succeeded" });
      const sharingReaderLogin = await f.materialAccess.login({
        kind: "login",
        loginAttemptId: "sharing-public-reader",
        loginName: "shared-public-reader",
        password: "synthetic-sharing-reader-password",
      });
      const sharingReader = await f.materialAccess.changePassword({
        kind: "change-password",
        sessionToken: sharingReaderLogin.sessionToken,
        newPassword: "synthetic-sharing-reader-changed-password",
      });
      const publicPrincipal = { sessionToken: sharingReader.sessionToken };
      const publicSummary = await sharingMaterials.artifacts.openOriginal({
        principal: publicPrincipal,
        invocationId: "public-summary-only",
        originalRef: shared.resultRef,
      });
      const publicBytes = [];
      for await (const chunk of publicSummary.artifact.content) publicBytes.push(chunk);
      await publicSummary.artifact.completed;
      expect(Buffer.concat(publicBytes).toString("utf8")).toBe(shareCommand.action.sharedText);
      const readerApi = buildApi({
        access: f.materialAccess,
        publicOrigin: "https://ui.example",
        ports: { materialDocuments: sharingMaterials.documents },
        now: () => materialsAt,
      });
      try {
        const summaryUrl = `/api/v1/material-library/materials/${encodeURIComponent(shared.resultRef.reference.entityId)}/originals/${encodeURIComponent(shared.resultRef.reference.versionId)}`;
        const readerHeaders = { cookie: `${HTTP_COOKIE_NAME_V1}=${sharingReader.sessionToken}` };
        const response = await readerApi.inject({
          method: "GET",
          url: `${summaryUrl}?kind=original`,
          headers: readerHeaders,
        });
        expect(response.statusCode, response.body).toBe(200);
        expect(response.body).toBe(shareCommand.action.sharedText);
        const parsedResponse = await readerApi.inject({
          method: "GET",
          url: `${summaryUrl}?kind=parses&limit=1`,
          headers: readerHeaders,
        });
        expect(parsedResponse.statusCode, parsedResponse.body).toBe(200);
        const summaryParse = await sharingMaterials.store.readCurrentParse(shared.resultRef);
        const query = new URLSearchParams({
          kind: "content",
          parseResultId: summaryParse.parseResultRef.reference.entityId,
          parseResultVersionId: summaryParse.parseResultRef.reference.versionId,
        });
        const summaryContent = await readerApi.inject({
          method: "GET",
          url: `${summaryUrl}?${query}`,
          headers: readerHeaders,
        });
        expect(summaryContent.statusCode, summaryContent.body).toBe(200);
        expect(
          summaryContent
            .json()
            .blocks.map((block) => block.text)
            .join("\n"),
        ).toContain(shareCommand.action.sharedText);
        const privateOriginal = f.materialSources.projectFact.originalRef;
        expect(
          (
            await readerApi.inject({
              method: "GET",
              url: `/api/v1/material-library/materials/${encodeURIComponent(privateOriginal.reference.entityId)}/originals/${encodeURIComponent(privateOriginal.reference.versionId)}?kind=original`,
              headers: readerHeaders,
            })
          ).statusCode,
        ).toBe(404);
      } finally {
        await readerApi.close();
      }
      expect(
        await rejectionCode(
          sharingMaterials.artifacts.openOriginal({
            principal: publicPrincipal,
            invocationId: "public-reader-private-original",
            originalRef: f.materialSources.projectFact.originalRef,
          }),
        ),
      ).toBe("AUTHORIZATION_DENIED");
      const sourceLink = (
        await f.fixture.postgres.adminPool.query(
          "SELECT reason_ref FROM audit.entries WHERE project_id='riskflow-system' AND audit_entry_id=$1",
          [`derived-sharing:${sharedOriginal.materialId}:ready`],
        )
      ).rows[0].reason_ref;
      expect(
        await rejectionCode(
          f.materialAccess.authorizeMaterialBusinessAction({
            principal: publicPrincipal,
            ownerScope: { kind: "system" },
            action: "read-source-content-and-originals",
            materialIds: [sharedOriginal.materialId],
            requestedArtifactRefs: [sourceLink],
            invocationId: "public-reader-source-link",
          }),
        ),
      ).toBe("AUTHORIZATION_DENIED");
      const unpublishedSource = await f.put(
        "unpublished-shared-source",
        IDENTIFICATION_KNOWLEDGE_CANDIDATE_PURPOSE_V1,
        caseLibraryPackage(builder),
      );
      expect(
        await rejectionCode(
          sharingMaterials.commands.execute({
            sessionToken: sharedSession.sessionToken,
            command: {
              ...shareCommand,
              commandId: "shared-unpublished",
              idempotencyKey: "shared-unpublished",
              action: { ...shareCommand.action, artifactRef: unpublishedSource },
            },
          }),
        ),
      ).toBe("AUTHORIZATION_DENIED");
      expect(
        await rejectionCode(
          sharingMaterials.commands.execute({
            sessionToken: sharedSession.sessionToken,
            command: {
              ...shareCommand,
              commandId: "shared-foreign",
              idempotencyKey: "shared-foreign",
              action: { ...shareCommand.action, sourceProjectId: "unreadable-project" },
            },
          }),
        ),
      ).toBe("AUTHORIZATION_DENIED");
      const pool = f.fixture.postgres.adminPool;
      const grant = (
        await pool.query(
          "SELECT revision, can_maintain FROM business.material_library_grants WHERE account_id=$1 ORDER BY revision DESC LIMIT 1",
          [f.world.uploaderId],
        )
      ).rows[0];
      await pool.query(
        "UPDATE business.material_library_grants SET can_maintain=false WHERE account_id=$1 AND revision=$2",
        [f.world.uploaderId, grant.revision],
      );
      try {
        expect(
          await rejectionCode(
            sharingMaterials.commands.execute({
              sessionToken: sharedSession.sessionToken,
              command: shareCommand,
            }),
          ),
        ).toBe("AUTHORIZATION_DENIED");
      } finally {
        await pool.query(
          "UPDATE business.material_library_grants SET can_maintain=$3 WHERE account_id=$1 AND revision=$2",
          [f.world.uploaderId, grant.revision, grant.can_maintain],
        );
      }
      const failedShare = {
        ...shareCommand,
        commandId: "shared-audit-failure",
        idempotencyKey: "shared-audit-failure",
        action: { ...shareCommand.action, name: "共享审计故障草稿" },
      };
      await pool.query(
        "CREATE FUNCTION audit.reject_shared_commit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action = 'materials.share-derived' THEN RAISE EXCEPTION 'synthetic shared audit failure'; END IF; RETURN NEW; END $$",
      );
      await pool.query(
        "CREATE TRIGGER reject_shared_commit BEFORE INSERT ON audit.entries FOR EACH ROW EXECUTE FUNCTION audit.reject_shared_commit()",
      );
      try {
        expect(
          await rejectionCode(
            sharingMaterials.commands.execute({
              sessionToken: sharedSession.sessionToken,
              command: failedShare,
            }),
          ),
        ).toBe("TRANSACTION_FAILED");
        expect(
          (
            await pool.query(
              "SELECT count(*)::int AS count FROM business.command_receipts WHERE command_id=$1 AND completed_at IS NOT NULL",
              [failedShare.commandId],
            )
          ).rows[0].count,
        ).toBe(0);
      } finally {
        await pool.query("DROP TRIGGER reject_shared_commit ON audit.entries");
        await pool.query("DROP FUNCTION audit.reject_shared_commit()");
      }
      const failedDrafts = await sharingMaterials.catalogReader.read({
        principal: { sessionToken: sharedSession.sessionToken },
        ownerScope: { kind: "system" },
        invocationId: "read-failed-shared-draft",
        query: { search: failedShare.action.name, limit: 50 },
      });
      expect(failedDrafts.items).toHaveLength(1);
      const failedDraft = failedDrafts.items[0];
      const failedPublish = {
        schemaVersion: "1",
        commandId: "publish-incomplete-share",
        idempotencyKey: "publish-incomplete-share",
        issuedAt: shareCommand.issuedAt,
        action: {
          kind: "publish",
          materialId: failedDraft.item.materialId,
          expectedRevision: failedDraft.item.revision,
          originalRef: failedDraft.original.originalRef,
          parseResultRef: failedDraft.currentParse.parseResultRef,
          visibility: { kind: "library-shared" },
        },
      };
      expect(
        await rejectionCode(
          sharingMaterials.commands.execute({
            sessionToken: sharedSession.sessionToken,
            command: failedPublish,
          }),
        ),
      ).toBe("BUSINESS_BLOCKED");
      const recoveredSharing = await sharingMaterials.commands.execute({
        sessionToken: sharedSession.sessionToken,
        command: failedShare,
      });
      expect(recoveredSharing.resultRef).toEqual(failedDraft.original.originalRef);
      expect(
        await sharingMaterials.publications.readCurrentPublication(failedDraft.item.materialId),
      ).toBeUndefined();
      expect(await readPlan()).toEqual(plan);
      clock = Date.parse("2030-01-04T00:00:00.000Z");
      materialsAt = new Date("2030-01-04T00:01:00.000Z");
      f.setCurrentTime(materialsAt.toISOString());
      const withdrawnSourceSession = await f.materialAccess.login({
        kind: "login",
        loginAttemptId: "shared-withdrawn-source-login",
        loginName: "c15-uploader",
        password: "c15-uploader-password-changed",
      });
      expect(
        await sharingMaterials.commands.execute({
          sessionToken: withdrawnSourceSession.sessionToken,
          command: shareCommand,
        }),
      ).toMatchObject({ replayed: true, resultRef: shared.resultRef });
      await govern("deactivate-release", {
        releaseRef: cases,
        reasonCode: "synthetic-source-withdrawal",
      });
      expect(
        await rejectionCode(
          sharingMaterials.commands.execute({
            sessionToken: withdrawnSourceSession.sessionToken,
            command: {
              ...failedPublish,
              commandId: "publish-withdrawn-shared-source",
              idempotencyKey: "publish-withdrawn-shared-source",
            },
          }),
        ),
      ).toBe("BUSINESS_BLOCKED");
      expect(
        await rejectionCode(
          sharingMaterials.commands.execute({
            sessionToken: withdrawnSourceSession.sessionToken,
            command: shareCommand,
          }),
        ),
      ).toBe("AUTHORIZATION_DENIED");
      expect(
        await sharingMaterials.publications.readPublication(publishedSummary.resultRef),
      ).toMatchObject({ status: "published" });
      expect(await readPlan()).toEqual(plan);
    } finally {
      f.setCurrentTime(CLEANING_TEST_TIMESTAMP);
      await recordApi?.close();
      await consumer.close();
      await rm(logRoot, { recursive: true, force: true });
    }
    await knowledge.close();
    expect(
      await f.fixture.runtime.db
        .selectFrom("business.engineering_projects")
        .selectAll()
        .where("project_id", "=", f.world.projectId)
        .executeTakeFirst(),
    ).toBeDefined();
  }, 120_000);

  it("真实PostgreSQL编制等待可收口失败，重投沿用同一任务和预算", async () => {
    f.manifest.selection.catalogRevision = await f.store.readCatalogRevision(f.world.projectId);
    const { composition, registry, tasks, workflow, authorize, policy } =
      await createCompilationHost();
    const now = "2030-01-01T00:00:00.000Z";
    const id = "synthetic-deployment-compilation-session";
    const manifestRef = await f.put(id, "knowledge-modeling.project-rule-manifest", f.manifest);
    await composition.store.mutate({
      projectId: f.world.projectId,
      command: RuleCompilationCommandV1Schema.parse({
        schemaVersion: "1",
        commandId: id,
        idempotencyKey: id,
        issuedAt: now,
        action: { kind: "create-session", manifest: f.manifest },
      }),
      authorization: await authorize({
        invocationId: id,
        branch: "knowledge-modeling.submit-revision",
      }),
      artifactRef: manifestRef,
    });
    const commandId = `${id}:compile`;
    const command = StartWorkflowRunCommandV1Schema.parse({
      kind: "start-run",
      projectId: f.world.projectId,
      actorId: f.world.uploaderId,
      commandId,
      idempotencyKey: commandId,
      issuedAt: now,
      authorization: await authorize({ invocationId: commandId, branch: "workflow.start-run" }),
      payload: {
        entryMode: "project-rule-compilation",
        graphVersion: policy.graphVersion,
        retryPolicyRef: ref("synthetic-retry"),
        compilationSessionRef: { kind: "rule-compilation-session", reference: ref(id) },
        expectedRevision: 1,
        projectRevisionRef: f.manifest.projectRevisionRef,
        inputManifestRef: manifestRef,
        feedbackRefs: [],
        userRequest: "请编制合成工程规则",
      },
    });
    const started = await composition.workflowPort.startRun(command);
    expect(started.kind).toBe("waiting");
    const runRef = started.workflowRunRef;
    const readId = `${id}:run-read`;
    const state = await workflow.registrationStore.readLatestRunState({
      projectId: f.world.projectId,
      runId: runRef.reference.entityId,
      actorId: f.world.uploaderId,
      requestedAt: now,
      invocationId: readId,
      authorization: await authorize({ invocationId: readId, branch: "workflow.start-run" }),
    });
    expect(state.state).toMatchObject({
      status: "waiting",
      stage: "authoring",
      entryMode: "project-rule-compilation",
      lastWaitingRef: { kind: "agent-task" },
    });
    const waits = await workflow.listProjectRuleCompilationWaits({});
    expect(waits).toEqual([
      {
        projectId: f.world.projectId,
        runId: runRef.reference.entityId,
        agentTaskRef: state.state.lastWaitingRef.agentTaskRef,
      },
    ]);
    const before = await tasks.getTask(waits[0].agentTaskRef);
    expect(await composition.workflowPort.startRun(command)).toMatchObject({ kind: "waiting" });
    expect(await tasks.getTask(waits[0].agentTaskRef)).toEqual(before);
    expect(await workflow.listProjectRuleCompilationWaits({ afterRunId: waits[0].runId })).toEqual(
      [],
    );
    expect(() =>
      composition.workflowPort.startRun({
        ...command,
        payload: { ...command.payload, graphVersion: ref("other-graph") },
      }),
    ).toThrow(TypeError);
    const claim = await tasks.claim({
      workerId: "synthetic-compilation-worker",
      leaseDurationMs: 600000,
      now: new Date().toISOString(),
    });
    expect(claim.task.envelope.agentTaskRef).toEqual(waits[0].agentTaskRef);
    const history = {
      sequence: 1,
      turnNumber: 1,
      loopNumber: 1,
      required: false,
      message: { role: "assistant", content: "合成历史：已核实支护条款，等待用户补充" },
    };
    const transcriptRef = await f.put(`${id}:history`, "agent-transcript", { entry: history });
    await tasks.saveExecution({
      taskRef: waits[0].agentTaskRef,
      workerId: claim.workerId,
      leaseToken: claim.leaseToken,
      execution: {
        turnNumber: 1,
        loopNumber: 1,
        phase: "awaiting-model",
        lastTranscriptSequence: 1,
        guardState: { interactions: [] },
      },
      entries: [
        {
          sequence: 1,
          turnNumber: 1,
          loopNumber: 1,
          kind: "assistant",
          contentArtifactRef: transcriptRef,
        },
      ],
      expectedSequence: 0,
      now: new Date().toISOString(),
    });
    await tasks.failTask({
      taskRef: waits[0].agentTaskRef,
      workerId: claim.workerId,
      leaseToken: claim.leaseToken,
      error: {
        schemaVersion: "1",
        code: "AGENT_BUDGET_EXHAUSTED",
        category: "budget",
        retryable: false,
        stage: "synthetic-compilation",
        occurredAt: new Date().toISOString(),
      },
      now: new Date().toISOString(),
    });
    const failedTask = await tasks.getTask(waits[0].agentTaskRef);
    await composition.settle();
    await composition.settle();
    expect(await tasks.getTask(waits[0].agentTaskRef)).toEqual(failedTask);
    expect(await workflow.listProjectRuleCompilationWaits({})).toEqual([]);
    const failedState = await workflow.registrationStore.readLatestRunState({
      projectId: f.world.projectId,
      runId: runRef.reference.entityId,
      actorId: f.world.uploaderId,
      requestedAt: now,
      invocationId: readId,
      authorization: await authorize({ invocationId: readId, branch: "workflow.start-run" }),
    });
    expect(failedState.state.status).toBe("terminal-failure");
    const nextCommandId = `${commandId}:user-revision`;
    const nextCommand = {
      ...command,
      commandId: nextCommandId,
      idempotencyKey: nextCommandId,
      authorization: await authorize({ invocationId: nextCommandId, branch: "workflow.start-run" }),
      payload: {
        ...command.payload,
        expectedRevision: 2,
        compilationSessionRef: { kind: "rule-compilation-session", reference: ref(id, "2") },
        userRequest: "请按新的用户意见继续修订",
      },
    };
    const nextStart = await composition.workflowPort.startRun(nextCommand);
    expect(nextStart.kind).toBe("waiting");
    const nextTask = await tasks.getTask(nextStart.waiting.agentTaskRef);
    const frozen = await composition.composition.loadFrozenInput(nextTask);
    expect(frozen.previousTaskRef).toEqual(waits[0].agentTaskRef);
    const rendered = await composition.modelStep.renderModelStep(
      nextTask,
      registry.get("project-rule-compilation"),
    );
    expect(rendered.initialContext).toBeUndefined();
    expect(await tasks.getTask(waits[0].agentTaskRef)).toEqual(failedTask);
    const httpLogin = await f.materialAccess.login({
      kind: "login",
      loginAttemptId: "compilation-http-login",
      loginName: "c15-uploader",
      password: "c15-uploader-password-changed",
    });
    const api = buildApi({
      access: f.materialAccess,
      publicOrigin: "https://ui.example",
      ports: { ruleCompilation: composition.http },
      now: () => new Date(now),
    });
    try {
      const path = `/api/v1/projects/${f.world.projectId}/rule-compilation`;
      const headers = {
        origin: "https://ui.example",
        cookie: `${HTTP_COOKIE_NAME_V1}=${httpLogin.sessionToken}`,
      };
      const execute = async (commandId, action) => {
        const response = await api.inject({
          method: "POST",
          url: path,
          headers,
          payload: {
            schemaVersion: "1",
            commandId,
            idempotencyKey: commandId,
            issuedAt: now,
            action,
          },
        });
        expect(response.statusCode, response.body).toBe(200);
        return response.json();
      };
      const read = async (query) => {
        const response = await api.inject({
          method: "GET",
          url: `${path}?query=${encodeURIComponent(JSON.stringify(query))}`,
          headers,
        });
        expect(response.statusCode, response.body).toBe(200);
        return response.json();
      };
      const sessionId = "http-compilation-session";
      const incompleteSessionId = `${sessionId}:missing-indicators`;
      await execute(incompleteSessionId, { kind: "create-session", manifest: f.manifest });
      const blocked = await api.inject({
        method: "POST",
        url: path,
        headers,
        payload: {
          schemaVersion: "1",
          commandId: `${incompleteSessionId}:compile`,
          idempotencyKey: `${incompleteSessionId}:compile`,
          issuedAt: now,
          action: {
            kind: "compile-revision",
            sessionId: incompleteSessionId,
            expectedRevision: 1,
            userRequest: "合成缺少已发布指标输入",
          },
        },
      });
      expect(blocked.statusCode, blocked.body).toBe(422);
      expect(blocked.json()).toMatchObject({ code: "BUSINESS_BLOCKED" });
      expect(await read({ kind: "read-session", sessionId: incompleteSessionId })).toMatchObject({
        session: { revision: 1 },
      });
      const httpManifest = structuredClone(f.manifest);
      delete httpManifest.scoringConfiguration;
      httpManifest.scopes = httpManifest.scopes.map((scope) => ({
        ...scope,
        purposes: ["manual-check"],
      }));
      expect(
        await execute(sessionId, { kind: "create-session", manifest: httpManifest }),
      ).toMatchObject({
        kind: "commit",
        receipt: { resultRef: { kind: "rule-compilation-session" } },
      });
      expect(await read({ kind: "read-session", sessionId })).toMatchObject({
        kind: "session",
        session: { revision: 1 },
      });
      const feedback = {
        kind: "submit-feedback",
        sessionId,
        expectedRevision: 1,
        feedback: "合成HTTP编制意见",
      };
      const firstFeedback = await execute("http-compilation-feedback", feedback);
      expect(await execute("http-compilation-feedback", feedback)).toEqual({
        ...firstFeedback,
        receipt: { ...firstFeedback.receipt, replayed: true },
      });
      const action = {
        kind: "compile-revision",
        sessionId,
        expectedRevision: 2,
        userRequest: "按合成来源编制规则",
      };
      const requested = await execute("http-compilation-start", action);
      expect(requested).toMatchObject({ kind: "workflow", result: { kind: "waiting" } });
      const active = await read({ kind: "read-session", sessionId });
      expect(active.workflowRunRef.reference.entityId).toBe(
        requested.result.workflowRunRef.reference.entityId,
      );
      expect(active.agentTaskRef).toEqual(requested.result.waiting.agentTaskRef);
      const originalTask = await tasks.getTask(active.agentTaskRef);
      await execute("http-compilation-later-feedback", {
        ...feedback,
        expectedRevision: 2,
        feedback: "后续意见不改变原任务冻结输入",
      });
      expect(await execute("http-compilation-start", action)).toMatchObject({
        kind: "workflow",
        result: { workflowRunRef: requested.result.workflowRunRef },
      });
      expect(await tasks.getTask(active.agentTaskRef)).toEqual(originalTask);
      expect((await read({ kind: "list", limit: 1 })).items).toHaveLength(1);
    } finally {
      await api.close();
    }
  }, 60_000);
});
