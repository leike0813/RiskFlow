import { afterAll, beforeAll, describe, expect, it } from "vitest";
import exceljs from "exceljs";
import {
  FileEvidenceReferenceV2Schema,
  MaterialOriginalRefV1Schema,
} from "@riskflow/contracts/common";
import { MaterialParseResultV1Schema } from "@riskflow/contracts/materials";
import {
  PostgresMaterialStoreV1,
  PostgresMaterialCatalogWriterV1,
  PostgresMaterialCatalogReaderV1,
  PostgresProjectMaterialAdoptionStoreV1,
  PostgresMaterialPublicationWriterV1,
} from "../../src/materials/postgres-material-store.js";
import {
  MaterialCatalogServiceV1,
  MaterialPublicationServiceV1,
  MaterialReaderV1,
  type MaterialPublicationLookupV1,
} from "@riskflow/core/materials";
import type { AuthorizationContextV2, KnowledgeReleaseRefV1 } from "@riskflow/contracts/ports";
import type { MaterialAccessDecisionV1 } from "@riskflow/core/access";
import type { ArtifactPutCommandV1 } from "@riskflow/core/artifacts";
import {
  createPostgresLocalIdentityAccess,
  bootstrapInitialSystemAdministrator,
} from "../../src/auth/index.js";
import { startArtifactFixture, type ArtifactTestFixture } from "../artifacts/fixture.js";
import type { MaterialCatalogMutationCommandV1 } from "@riskflow/contracts/materials";
import { startMaterialMigrationFixture, seedLegacyMaterialSnapshot } from "./fixture.js";
import { PostgresReviewAuditAdapter } from "../../src/review-audit/postgres-review-audit-adapter.js";
import { PostgresKnowledgeGovernanceAdapter } from "../../src/knowledge-governance/postgres-knowledge-governance-adapter.js";
import { PostgresMaterialPublicationReaderV1 } from "../../src/knowledge-governance/postgres-knowledge-governance-read.js";
import { startProjectRuleFixture } from "../project-rules/fixture.js";
import { MaterialArtifactReaderV1 } from "../../src/materials/material-reader.js";
import { MaterialDocumentConversionAdapterV1 } from "../../src/engineering-data/document-conversion/structured-document-converter.js";
import { DEFAULT_DOCUMENT_CONVERSION_RESOURCE_POLICY_V1 } from "../../src/engineering-data/document-conversion/schema.js";
import { SourceImportServiceV1 } from "../../src/engineering-data/context-source/source-import-service.js";
import { MaterialImportCommandV1Schema } from "@riskflow/contracts/engineering-workspace";
import { DomainEventV1Schema } from "@riskflow/contracts/events";

describe("规范化资料精确读取", () => {
  let fixture: Awaited<ReturnType<typeof startMaterialMigrationFixture>>;
  let store: PostgresMaterialStoreV1;
  beforeAll(async () => {
    fixture = await startMaterialMigrationFixture(67);
    await seedLegacyMaterialSnapshot(fixture);
    await fixture.migrateTo(72);
    store = new PostgresMaterialStoreV1(fixture.runtime.db);
  }, 120_000);
  afterAll(async () => {
    await fixture?.close();
  });

  it("读取实际原件、原归属及历史信息修订", async () => {
    const row = await fixture.runtime.db
      .selectFrom("business.material_originals")
      .selectAll()
      .executeTakeFirstOrThrow();
    const originalRef = MaterialOriginalRefV1Schema.parse({
      kind: "material-original",
      reference: { entityId: row.original_id, versionId: row.version_id },
    });
    expect(await store.readOriginal(originalRef)).toMatchObject({
      materialId: "legacy-material",
      ownerScope: { kind: "project", projectId: "legacy-project" },
      contentHash: "a".repeat(64),
      fileName: "legacy.txt",
    });
    expect(await store.readItem("legacy-material")).toMatchObject({ category: "engineering" });
    expect(await store.readMetadata("legacy-material", 1)).toMatchObject({
      revision: 1,
      documentType: "历史自定义分类",
    });
    expect(await store.readMetadata("legacy-material", 900)).toBeUndefined();
    const original = await store.readOriginal(originalRef);
    const targets = await store.readAccessTargets(["legacy-material"], [original!.artifactRef], {
      readCurrentPublication: async () => undefined,
      readPublicationForOriginal: async () => undefined,
    });
    expect(targets[0]?.sourceVersionRefs.map((ref) => ref.reference.entityId).sort()).toEqual([
      "legacy-source-1",
      "legacy-source-2",
    ]);
    expect(targets[0]?.artifactRefs).toContainEqual(original!.artifactRef);
  });

  it("失败的新请求保留原成功成果；历史读取固定精确解析", async () => {
    const rows = await fixture.runtime.db
      .selectFrom("business.material_parse_results")
      .selectAll()
      .orderBy("request_sequence")
      .execute();
    const first = MaterialParseResultV1Schema.parse(rows[0]!.result);
    const current = MaterialParseResultV1Schema.parse(rows.at(-1)!.result);
    const { requestedAt, originalRef, contentHash, policyRef, parserRef } = current;
    const failure = MaterialParseResultV1Schema.parse({
      requestedAt,
      originalRef,
      contentHash,
      policyRef,
      parserRef,
      parseResultRef: {
        kind: "material-parse-result",
        reference: { entityId: "failed-request", versionId: "1" },
      },
      requestId: "failed-request",
      requestSequence: 4,
      status: "failed",
      completedAt: "2030-01-01T00:10:00Z",
      errorCode: "PARSER_UNAVAILABLE",
    });
    await fixture.postgres.adminPool.query(
      `INSERT INTO business.material_parse_results(parse_result_id,version_id,original_id,original_version_id,owner_namespace,request_id,request_sequence,status,result,requested_at,completed_at)
       VALUES ('failed-request','1',$1,$2,'legacy-project','failed-request',4,'failed',$3,$4,'2030-01-01T00:10:00Z')`,
      [
        originalRef.reference.entityId,
        originalRef.reference.versionId,
        JSON.stringify(failure),
        requestedAt,
      ],
    );
    expect(await store.readCurrentParse(originalRef)).toEqual(current);
    expect(await store.readParseResult(first.parseResultRef)).toEqual(first);
    expect(await store.readParseResult(failure.parseResultRef)).toEqual(failure);
    const nextVersion = MaterialParseResultV1Schema.parse({
      ...failure,
      parseResultRef: {
        ...failure.parseResultRef,
        reference: { entityId: "failed-request", versionId: "2" },
      },
      requestId: "failed-request-v2",
      requestSequence: 7,
    });
    await fixture.postgres.adminPool.query(
      `INSERT INTO business.material_parse_results(parse_result_id,version_id,original_id,original_version_id,owner_namespace,request_id,request_sequence,status,result,requested_at,completed_at)
       VALUES ('failed-request','2',$1,$2,'legacy-project','failed-request-v2',7,'failed',$3,$4,'2030-01-01T00:10:00Z')`,
      [
        originalRef.reference.entityId,
        originalRef.reference.versionId,
        JSON.stringify(nextVersion),
        requestedAt,
      ],
    );
    const page = await store.readParseHistory(
      originalRef,
      {
        ...failure.parseResultRef,
        reference: { entityId: "failed-request", versionId: "0" },
      },
      1,
    );
    expect(page[0]).toEqual(failure);
    expect(await store.readParseHistory(originalRef, page[0]!.parseResultRef, 1)).toEqual([
      nextVersion,
    ]);
  });

  it("较早请求晚完成时不挤掉较新成功成果", async () => {
    const original = await fixture.runtime.db
      .selectFrom("business.material_originals")
      .selectAll()
      .executeTakeFirstOrThrow();
    const base = await store.readCurrentParse({
      kind: "material-original",
      reference: { entityId: original.original_id, versionId: original.version_id },
    });
    if (base?.status !== "succeeded") throw new Error("expected successful parse fixture");
    const results = [6, 5].map((sequence) =>
      MaterialParseResultV1Schema.parse({
        ...base,
        parseResultRef: {
          kind: "material-parse-result",
          reference: { entityId: `late-parse-${sequence}`, versionId: "1" },
        },
        requestId: `late-parse-${sequence}`,
        requestSequence: sequence,
        requestedAt: `2030-01-01T00:${sequence === 5 ? "20" : "21"}:00Z`,
        completedAt: `2030-01-01T00:${sequence === 5 ? "40" : "30"}:00Z`,
      }),
    );
    for (const result of results)
      await fixture.postgres.adminPool.query(
        `INSERT INTO business.material_parse_results(
      parse_result_id,version_id,original_id,original_version_id,owner_namespace,request_id,request_sequence,status,result,requested_at,completed_at)
      VALUES ($1,'1',$2,$3,'legacy-project',$1,$4,'succeeded',$5,$6,$7)`,
        [
          result.parseResultRef.reference.entityId,
          original.original_id,
          original.version_id,
          result.requestSequence,
          JSON.stringify(result),
          result.requestedAt,
          result.status === "succeeded" ? result.completedAt : null,
        ],
      );
    expect((await store.readCurrentParse(base.originalRef))?.requestSequence).toBe(6);
    expect((await store.readParseResult(results[1]!.parseResultRef))?.requestSequence).toBe(5);
  });

  it("两个工程共用公共原件，采用独立修订且审计故障全部回滚", async () => {
    const time = "2030-01-01T00:00:00.000Z";
    const artifact = {
      kind: "content-artifact" as const,
      reference: { entityId: "shared-standard-file", versionId: `sha256:${"d".repeat(64)}` },
    };
    const originalRef = {
      kind: "material-original" as const,
      reference: { entityId: "shared-standard", versionId: "1" },
    };
    await fixture.postgres.adminPool.query(`BEGIN;
      INSERT INTO business.engineering_projects(project_id,current_revision_id) VALUES ('second-project','second-revision');
      INSERT INTO business.engineering_project_revisions(revision_id,project_id,revision_no,project_revision_ref,name,lifecycle,
        applicability_metadata,effective_period,system_time,actor_id,authorization_context_ref,audit_entry_id,occurred_at)
      SELECT 'second-revision','second-project',1,
        '{"kind":"project-revision","reference":{"entityId":"second-project","versionId":"1"}}'::jsonb,
        '合成第二工程',lifecycle,applicability_metadata,effective_period,system_time,actor_id,authorization_context_ref,audit_entry_id,occurred_at
      FROM business.engineering_project_revisions WHERE revision_id = 'legacy-project-r1';
      INSERT INTO business.material_items(material_id,owner_namespace,owner_kind,category,revision,created_by,created_at)
        VALUES ('shared-standard','riskflow-system','system','standard',1,'legacy-manager','2030-01-01Z'); COMMIT;`);
    await fixture.postgres.adminPool.query(
      `INSERT INTO business.material_originals(original_id,version_id,material_id,content_sha256,artifact_ref,file_name,media_type,byte_length,recorded_at)
      VALUES ('shared-standard','1','shared-standard',$1,$2,'规范.txt','text/plain',20,'2030-01-01Z')`,
      ["d".repeat(64), JSON.stringify(artifact)],
    );
    const release = (id: string): KnowledgeReleaseRefV1 => ({
      kind: "knowledge-release",
      reference: { entityId: id, versionId: "1" },
    });
    const publication = (id: string) => ({
      materialId: "shared-standard",
      originalRef,
      parseResultRef: {
        kind: "material-parse-result" as const,
        reference: { entityId: `parse-${id}`, versionId: "1" },
      },
      publicationRef: release(id),
      status: "published" as const,
      visibility: { kind: "library-shared" as const },
      approval: {
        kind: "user-confirmed" as const,
        decisionRef: { entityId: "synthetic-decision", versionId: "1" },
      },
      audit: { actorId: "legacy-manager", action: "synthetic-fixture", recordedAt: time },
    });
    let current = publication("publication-v1");
    const publications: MaterialPublicationLookupV1 = {
      readCurrentPublication: async () => current,
      readPublicationForOriginal: async () => current,
      readPublication: async (ref) =>
        ["publication-v1", "publication-v2"].includes(ref.reference.entityId)
          ? publication(ref.reference.entityId)
          : undefined,
    };
    const authorization = (projectId: string): AuthorizationContextV2 => ({
      schemaVersion: "2",
      actorId: "legacy-manager",
      projectId,
      authorizationContextRef: {
        kind: "authorization-context",
        reference: { entityId: `adopt-${projectId}`, versionId: "1" },
      },
      grantedActions: [
        "submit-rule-and-knowledge-revision",
        "publish-deactivate-and-rollback",
        "assemble-applicable-rule-set",
      ],
      spatialScopeRefs: [
        { kind: "spatial-scope", reference: { entityId: `${projectId}-scope`, versionId: "1" } },
      ],
      sourceAccessGrantRefs: [],
      authorizationPolicyRef: { entityId: "test-policy", versionId: "1" },
      decidedAt: time,
      invocation: { kind: "human" },
    });
    const materialAccess: MaterialAccessDecisionV1 = {
      schemaVersion: "1",
      ownerScope: { kind: "system" },
      action: "read-source-content-and-originals",
      materialIds: ["shared-standard"],
      artifactRefs: [artifact],
      context: {
        ...authorization("riskflow-system"),
        grantedActions: ["read-source-content-and-originals"],
      },
    };
    const { PostgresTransactionUnit } = await import("../../src/postgres/transaction-unit.js");
    const { createPostgresRuntime } = await import("../../src/postgres/pool.js");
    const runtime = createPostgresRuntime(fixture.postgres.app, "riskflow_app");
    const allowed = { project: true, material: true };
    // 本用例验证真实采用事务；公共发布和C06返回为有界合成端口，不声称执行过正式公共发布。
    const adoption = new PostgresProjectMaterialAdoptionStoreV1({
      db: runtime.db,
      transactions: new PostgresTransactionUnit(runtime.db),
      publications,
      now: () => new Date(time),
      access: {
        verify: async (request) => {
          if (!allowed.project) throw new Error("denied-project");
          const context = authorization(request.projectId);
          return { context, contextRef: context.authorizationContextRef, redacted: false };
        },
        verifyMaterialAccessDecision: async () => allowed.material,
      },
    });
    const request = (
      projectId: string,
      id: string,
      expectedRevision = 0,
      publicationId = "publication-v1",
    ) => ({
      projectId,
      authorization: authorization(projectId),
      materialAccess,
      command: {
        schemaVersion: "1" as const,
        commandId: id,
        idempotencyKey: id,
        issuedAt: time,
        action: {
          kind: "adopt" as const,
          adoptionId: `${projectId}-adoption`,
          expectedRevision,
          publicationRef: release(publicationId),
          spatialScopeRefs: authorization(projectId).spatialScopeRefs,
          validFrom: time,
        },
      },
    });
    try {
      const first = request("legacy-project", "adopt-first");
      const result = await adoption.executeAdoption(first);
      expect((await adoption.executeAdoption(first)).resultRef).toEqual(result.resultRef);
      expect((await adoption.executeAdoption(first)).replayed).toBe(true);
      await adoption.executeAdoption(request("second-project", "adopt-second"));
      expect(
        (await adoption.readAdoption("legacy-project", "legacy-project-adoption"))?.originalRef,
      ).toEqual(originalRef);
      expect(
        (await adoption.readAdoption("second-project", "second-project-adoption"))?.originalRef,
      ).toEqual(originalRef);
      current = publication("publication-v2");
      expect(
        (await adoption.readAdoption("legacy-project", "legacy-project-adoption"))?.publicationRef,
      ).toEqual(release("publication-v1"));
      await expect(
        adoption.executeAdoption({
          ...first,
          command: {
            ...first.command,
            action: { ...first.command.action, publicationRef: release("publication-v2") },
          },
        }),
      ).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
      allowed.material = false;
      await expect(adoption.executeAdoption(first)).rejects.toMatchObject({
        code: "AUTHORIZATION_DENIED",
      });
      allowed.material = true;
      await fixture.postgres.adminPool.query("REVOKE INSERT ON audit.entries FROM riskflow_app");
      try {
        await expect(
          adoption.executeAdoption(
            request("legacy-project", "adopt-failed-revision", 1, "publication-v2"),
          ),
        ).rejects.toBeDefined();
      } finally {
        await fixture.postgres.adminPool.query("GRANT INSERT ON audit.entries TO riskflow_app");
      }
      expect(
        (await adoption.readAdoption("legacy-project", "legacy-project-adoption"))?.revision,
      ).toBe(1);
      const failed = await fixture.postgres.adminPool.query(
        "SELECT count(*)::int AS count FROM business.command_receipts WHERE command_id = 'adopt-failed-revision'",
      );
      expect(failed.rows).toEqual([{ count: 0 }]);
      await adoption.executeAdoption(request("legacy-project", "adopt-third", 1, "publication-v2"));
      expect(
        (await adoption.readAdoption("second-project", "second-project-adoption"))?.revision,
      ).toBe(1);
      const withdrew = {
        ...request("legacy-project", "withdraw-adoption"),
        command: {
          schemaVersion: "1" as const,
          commandId: "withdraw-adoption",
          idempotencyKey: "withdraw-adoption",
          issuedAt: time,
          action: {
            kind: "withdraw" as const,
            adoptionId: "legacy-project-adoption",
            expectedRevision: 2,
            reason: "更换采用范围",
          },
        },
      };
      allowed.material = false;
      await adoption.executeAdoption(withdrew);
      expect(
        await adoption.readAdoption("legacy-project", "legacy-project-adoption"),
      ).toMatchObject({ revision: 3, status: "withdrawn" });
      expect(
        await adoption.readAdoption("legacy-project", "legacy-project-adoption", 1),
      ).toMatchObject({ revision: 1, status: "active", publicationRef: release("publication-v1") });
      expect(
        await adoption.readAdoption("second-project", "legacy-project-adoption"),
      ).toBeUndefined();
      const originals = await fixture.postgres.adminPool.query(
        "SELECT count(*)::int AS count FROM business.material_originals WHERE material_id = 'shared-standard'",
      );
      expect(originals.rows).toEqual([{ count: 1 }]);
    } finally {
      await runtime.close();
    }
  });
});

describe.sequential("公共资料登记与事务", () => {
  let fixture: ArtifactTestFixture;
  let access: ReturnType<typeof createPostgresLocalIdentityAccess>;
  let service: MaterialCatalogServiceV1;
  let reader: PostgresMaterialStoreV1;
  let sessionToken: string;
  const materialId = "public-item";
  const time = "2030-01-01T00:00:00Z";
  const request = (command: MaterialCatalogMutationCommandV1) => ({
    principal: { sessionToken },
    ownerScope: { kind: "system" as const },
    command,
  });
  const envelope = (id: string) => ({
    schemaVersion: "1" as const,
    commandId: id,
    idempotencyKey: id,
    issuedAt: time,
  });
  const create = {
    ...envelope("create-public-item"),
    action: {
      kind: "create-material" as const,
      materialId,
      category: "standard" as const,
      fileName: "规范原件.txt",
    },
  };

  beforeAll(async () => {
    fixture = await startArtifactFixture();
    reader = new PostgresMaterialStoreV1(fixture.runtime.db);
    await bootstrapInitialSystemAdministrator({
      connection: fixture.postgres.migrator,
      loginName: "materialadmin",
      displayName: "合成测试管理员",
      password: "material-admin-initial-password",
      now: () => new Date(time),
    });
    access = createPostgresLocalIdentityAccess({
      ...fixture.postgres.app,
      hmacKey: new Uint8Array(32).fill(5),
      keyVersion: "test-key",
      now: () => new Date(time),
      materialAccessTargetReader: (ids, refs) =>
        reader.readAccessTargets(
          ids,
          refs,
          new PostgresMaterialPublicationReaderV1(fixture.runtime.db, () => new Date(time)),
          (projectId, ref) => fixture.registry.readManifest(projectId, ref),
        ),
    });
    const initial = await access.login({
      kind: "login",
      loginAttemptId: "login-material-admin",
      loginName: "materialadmin",
      password: "material-admin-initial-password",
    });
    const changed = await access.changePassword({
      kind: "change-password",
      sessionToken: initial.sessionToken,
      newPassword: "material-admin-confirmed-password",
    });
    sessionToken = changed.sessionToken;
    service = new MaterialCatalogServiceV1(
      new PostgresMaterialCatalogWriterV1({
        transactions: fixture.transactionUnit,
        artifacts: fixture.registry,
        access,
        now: () => new Date(time),
      }),
      access,
    );
  }, 180_000);
  afterAll(async () => {
    await access?.close();
    await fixture?.close();
  }, 60_000);

  it("无工程登记公共资料，回执幂等且名称默认真实文件名", async () => {
    const result = await service.execute(request(create));
    const replay = await service.execute(request(create));
    expect(replay.resultRef).toEqual(result.resultRef);
    expect(replay.replayed).toBe(true);
    expect(await reader.readMetadata(materialId)).toMatchObject({
      name: "规范原件.txt",
      revision: 1,
    });
    await expect(
      service.execute(
        request({ ...create, action: { ...create.action, fileName: "另一名称.txt" } }),
      ),
    ).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    expect(
      (
        await fixture.postgres.adminPool.query(
          "SELECT project_id FROM business.engineering_projects",
        )
      ).rows,
    ).toEqual([]);
    expect(
      (await fixture.postgres.adminPool.query("SELECT project_id FROM business.access_projects"))
        .rows,
    ).toEqual([]);
  });

  it("相同文件多次登记只保留一个原件版次，信息修订不创建解析", async () => {
    const decision = await access.authorizeMaterialBusinessAction({
      principal: { sessionToken },
      ownerScope: { kind: "system" },
      action: "manage-system",
      materialIds: [materialId],
      invocationId: "upload-public-original",
    });
    const context = decision.context;
    const stored = await fixture.store.put(
      {
        schemaVersion: "1",
        commandId: "put-public-original",
        idempotencyKey: "put-public-original",
        projectId: context.projectId,
        actorId: context.actorId,
        issuedAt: time,
        authorization: context,
        requiredAction: "manage-system",
        materialAccessDecisions: [decision],
        artifactId: "public-original",
        artifactKind: "content",
        purposeCode: "engineering-data.register-source-delivery",
        mediaType: "text/plain",
        parentArtifactRefs: [],
        evidenceReferences: [],
        additionalSpatialScopeRefs: [],
        additionalSourceAccessGrantRefs: [],
      },
      (async function* () {
        yield new TextEncoder().encode("合成规范原件");
      })(),
    );
    if (stored.artifactRef.kind !== "content-artifact")
      throw new Error("expected original content");
    const register = {
      ...envelope("register-public-original"),
      action: {
        kind: "register-original" as const,
        materialId,
        expectedRevision: 1,
        artifactRef: stored.artifactRef,
        fileName: "规范原件.txt",
      },
    };
    const first = await service.execute(request(register));
    const reused = await service.execute(
      request({ ...register, ...envelope("register-public-original-again") }),
    );
    expect(reused.resultRef).toEqual(first.resultRef);
    expect(
      (await fixture.postgres.adminPool.query("SELECT * FROM business.material_originals")).rows,
    ).toHaveLength(1);
    const revised = {
      ...envelope("revise-public-metadata"),
      action: {
        kind: "revise-metadata" as const,
        materialId,
        expectedRevision: 2,
        metadata: { name: "已整理的规范名称", documentType: "technical-reference" as const },
      },
    };
    await service.execute(request(revised));
    expect(await reader.readItem(materialId)).toMatchObject({ revision: 3 });
    expect(await reader.readMetadata(materialId)).toMatchObject({
      revision: 2,
      name: "已整理的规范名称",
    });
    expect(
      (await fixture.postgres.adminPool.query("SELECT * FROM business.material_parse_results"))
        .rows,
    ).toHaveLength(0);
    await expect(
      service.execute(request({ ...revised, ...envelope("stale-metadata") })),
    ).rejects.toMatchObject({ code: "STALE_VERSION" });
  });

  it("空工程库中公共原件可真实解析，重投和失败不改变原件或既有成功成果", async () => {
    const row = await fixture.runtime.db
      .selectFrom("business.material_originals")
      .selectAll()
      .where("material_id", "=", materialId)
      .executeTakeFirstOrThrow();
    const originalRef = MaterialOriginalRefV1Schema.parse({
      kind: "material-original",
      reference: { entityId: row.original_id, versionId: row.version_id },
    });
    const artifacts = new MaterialArtifactReaderV1(
      new MaterialReaderV1(reader, access),
      fixture.store,
      (projectId, ref) => fixture.registry.readManifest(projectId, ref),
      reader.readLegacySegmentLocator.bind(reader),
    );
    const converter = new MaterialDocumentConversionAdapterV1({
      materials: reader,
      reader: artifacts,
      artifacts: fixture.store,
      guard: fixture.registry,
      access,
      transactions: fixture.transactionUnit,
      now: () => new Date(time),
    });
    const request = {
      principal: { sessionToken },
      requestId: "public-parse-one",
      originalRef,
      parserRef: { entityId: "synthetic-native-parser", versionId: "1" },
      policyRef: { entityId: "synthetic-native-policy", versionId: "1" },
    };
    const first = await converter.convert(request);
    expect(first).toMatchObject({ status: "succeeded", requestSequence: 1, originalRef });
    expect(await converter.convert(request)).toEqual(first);
    if (first?.status !== "succeeded") throw new Error("public parse failed");
    const document = await artifacts.readParsedDocument({
      principal: { sessionToken },
      invocationId: "public-parse-read",
      originalRef,
      parseResultRef: first.parseResultRef,
    });
    expect(document.document).toMatchObject({
      schemaVersion: "2",
      metadata: {
        binding: {
          ownerScope: { kind: "system" },
          originalRef,
          parseResultRef: first.parseResultRef,
        },
      },
    });
    expect(document.document.textBlocks.map((block) => block.text).join("")).toContain(
      "合成规范原件",
    );
    const second = await converter.convert({ ...request, requestId: "public-parse-two" });
    expect(second).toMatchObject({ status: "succeeded", requestSequence: 2, originalRef });
    const broken = new MaterialDocumentConversionAdapterV1({
      materials: reader,
      reader: artifacts,
      artifacts: fixture.store,
      guard: fixture.registry,
      access,
      transactions: fixture.transactionUnit,
      resourcePolicy: { ...DEFAULT_DOCUMENT_CONVERSION_RESOURCE_POLICY_V1, maxInputBytes: 1 },
      now: () => new Date(time),
    });
    expect(await broken.convert({ ...request, requestId: "public-parse-failed" })).toMatchObject({
      status: "failed",
      requestSequence: 3,
    });
    expect(await reader.readCurrentParse(originalRef)).toEqual(second);
    expect(await reader.readParseResult(first.parseResultRef)).toEqual(first);
    let releaseLate!: () => void;
    let reachedLate!: () => void;
    const lateGate = new Promise<void>((resolve) => {
      releaseLate = resolve;
    });
    const lateReached = new Promise<void>((resolve) => {
      reachedLate = resolve;
    });
    const slow = new MaterialDocumentConversionAdapterV1({
      materials: reader,
      reader: artifacts,
      artifacts: {
        open: (request) => fixture.store.open(request),
        put: async (command, content) => {
          if (command.commandId === "public-parse-late:document") {
            reachedLate();
            await lateGate;
          }
          return fixture.store.put(command, content);
        },
      },
      guard: fixture.registry,
      access,
      transactions: fixture.transactionUnit,
      now: () => new Date(time),
    });
    const latePromise = slow.convert({ ...request, requestId: "public-parse-late" });
    await lateReached;
    let latest;
    try {
      latest = await converter.convert({ ...request, requestId: "public-parse-newer" });
    } finally {
      releaseLate();
    }
    const late = await latePromise;
    expect(late).toMatchObject({ status: "succeeded", requestSequence: 4 });
    expect(latest).toMatchObject({ status: "succeeded", requestSequence: 5 });
    expect(await reader.readCurrentParse(originalRef)).toEqual(latest);
    const faulted = new MaterialDocumentConversionAdapterV1({
      materials: reader,
      reader: artifacts,
      artifacts: fixture.store,
      guard: fixture.registry,
      access,
      now: () => new Date(time),
      transactions: {
        execute: async (command, handler, options) => {
          if (command.commandKind !== "materials.document-conversion-complete.v1")
            return fixture.transactionUnit.execute(command, handler, options);
          await fixture.postgres.adminPool.query(
            "REVOKE INSERT ON audit.entries FROM riskflow_app",
          );
          try {
            return await fixture.transactionUnit.execute(command, handler, options);
          } finally {
            await fixture.postgres.adminPool.query("GRANT INSERT ON audit.entries TO riskflow_app");
          }
        },
      },
    });
    await expect(
      faulted.convert({ ...request, requestId: "public-parse-audit-failed" }),
    ).rejects.toBeDefined();
    expect(
      await reader.readParseResult({
        kind: "material-parse-result",
        reference: { entityId: "public-parse-audit-failed", versionId: "1" },
      }),
    ).toMatchObject({ status: "queued" });
    expect(await reader.readCurrentParse(originalRef)).toEqual(latest);
    expect(
      await converter.convert({ ...request, requestId: "public-parse-audit-failed" }),
    ).toMatchObject({ status: "succeeded", requestSequence: 6 });
    for (const table of [
      "business.engineering_projects",
      "business.access_projects",
      "business.source_segment_sets",
    ])
      expect(
        (await fixture.postgres.adminPool.query(`SELECT count(*)::int AS n FROM ${table}`)).rows,
      ).toEqual([{ n: 0 }]);
    expect(
      (
        await fixture.postgres.adminPool.query(
          "SELECT count(*)::int AS n FROM business.material_originals",
        )
      ).rows,
    ).toEqual([{ n: 1 }]);
  }, 30_000);

  it("业务审计失败时目录、信息修订、事件和回执一起回滚", async () => {
    await fixture.postgres.adminPool.query("REVOKE INSERT ON audit.entries FROM riskflow_app");
    try {
      await expect(
        service.execute(
          request({
            ...envelope("metadata-audit-failure"),
            action: {
              kind: "revise-metadata",
              materialId,
              expectedRevision: 3,
              metadata: { name: "不得保存的名称", documentType: "other" },
            },
          }),
        ),
      ).rejects.toBeDefined();
    } finally {
      await fixture.postgres.adminPool.query("GRANT INSERT ON audit.entries TO riskflow_app");
    }
    expect(await reader.readItem(materialId)).toMatchObject({ revision: 3 });
    expect(await reader.readMetadata(materialId)).toMatchObject({
      revision: 2,
      name: "已整理的规范名称",
    });
    const outcomes = await fixture.postgres.adminPool.query(`SELECT
      (SELECT count(*) FROM business.command_receipts WHERE command_id = 'metadata-audit-failure')::int AS receipts,
      (SELECT count(*) FROM outbox.events WHERE producer_command_id = 'metadata-audit-failure')::int AS events`);
    expect(outcomes.rows).toEqual([{ receipts: 0, events: 0 }]);
  });

  it("目录按归属和过滤分页，游标不跨范围复用", async () => {
    await service.execute(
      request({
        ...create,
        ...envelope("create-other-reference"),
        action: {
          kind: "create-material",
          materialId: "z-public-reference",
          category: "reference",
          fileName: "参考.txt",
        },
      }),
    );
    const catalog = new PostgresMaterialCatalogReaderV1(fixture.runtime.db, {
      readCurrentPublication: async () => undefined,
      readPublicationForOriginal: async () => undefined,
    });
    const first = await catalog.readCatalogCandidates({ kind: "system" }, { limit: 1 });
    expect(first.items.map((entry) => entry.item.materialId)).toEqual([materialId]);
    expect(first.items[0]?.original?.fileName).toBe("规范原件.txt");
    expect(first.nextCursor).toBeDefined();
    const next = await catalog.readCatalogCandidates(
      { kind: "system" },
      { limit: 1, cursor: first.nextCursor! },
    );
    expect(next.items.map((entry) => entry.item.materialId)).toEqual(["z-public-reference"]);
    expect(next.nextCursor).toBeUndefined();
    expect(
      (
        await catalog.readCatalogCandidates(
          { kind: "system" },
          { limit: 50, category: "reference", search: "参考" },
        )
      ).items,
    ).toHaveLength(1);
    await expect(
      catalog.readCatalogCandidates(
        { kind: "project", projectId: "other" },
        { limit: 1, cursor: first.nextCursor! },
      ),
    ).rejects.toMatchObject({ code: "BUSINESS_BLOCKED" });
    await expect(
      catalog.readCatalogCandidates(
        { kind: "system" },
        { limit: 1, category: "reference", cursor: first.nextCursor! },
      ),
    ).rejects.toMatchObject({ code: "BUSINESS_BLOCKED" });
  });

  it("无工程确认真实决定和发布，故障全部回滚，可见范围修订与撤回保留历史", async () => {
    const id = "confirmed-public-standard";
    const at = (minute: number) => `2030-01-01T00:${String(minute).padStart(2, "0")}:00Z`;
    const publications = new PostgresMaterialPublicationReaderV1(
      fixture.runtime.db,
      () => new Date(at(30)),
    );
    await service.execute(
      request({
        ...envelope("create-confirmed-standard"),
        action: {
          kind: "create-material",
          materialId: id,
          category: "standard",
          fileName: "公共规范.txt",
        },
      }),
    );
    const decision = await access.authorizeMaterialBusinessAction({
      principal: { sessionToken },
      ownerScope: { kind: "system" },
      action: "manage-system",
      materialIds: [id],
      invocationId: "prepare-confirmed-standard",
    });
    const put = async (
      key: string,
      parents: typeof decision.artifactRefs,
      evidenceReferences: ArtifactPutCommandV1["evidenceReferences"] = [],
      authority = decision,
    ) => {
      const result = await fixture.store.put(
        {
          schemaVersion: "1",
          commandId: key,
          idempotencyKey: key,
          projectId: "riskflow-system",
          actorId: authority.context.actorId,
          issuedAt: time,
          authorization: authority.context,
          requiredAction: "manage-system",
          materialAccessDecisions: [authority],
          artifactId: key,
          artifactKind: "content",
          purposeCode: parents.length
            ? "source-parsed-document"
            : "engineering-data.register-source-delivery",
          mediaType: "text/plain",
          parentArtifactRefs: [...parents],
          // 合成解析证据；本测试不调用 MinerU，也不宣称验证了解析质量。
          evidenceReferences,
          additionalSpatialScopeRefs: [],
          additionalSourceAccessGrantRefs: [],
        },
        (async function* () {
          yield new TextEncoder().encode(key);
        })(),
      );
      if (result.artifactRef.kind !== "content-artifact") throw new Error("content expected");
      return { ...result, artifactRef: result.artifactRef };
    };
    const originalArtifact = await put("confirmed-original", []);
    await service.execute(
      request({
        ...envelope("register-confirmed-original"),
        action: {
          kind: "register-original",
          materialId: id,
          expectedRevision: 1,
          artifactRef:
            originalArtifact.artifactRef as import("@riskflow/contracts/ports").ContentArtifactRefV1,
          fileName: "公共规范.txt",
        },
      }),
    );
    const originalRef = {
      kind: "material-original" as const,
      reference: {
        entityId: id,
        versionId: `sha256:${originalArtifact.manifest.content.hash.value}`,
      },
    };
    const fileEvidence = {
      kind: "file" as const,
      originalRef,
      parseResultRef: {
        kind: "material-parse-result" as const,
        reference: { entityId: "confirmed-parse-result", versionId: "1" },
      },
      locator: {
        sourceSegmentId: "S01-c1-s1",
        location: { kind: "document" as const, headingPath: ["第一章"], pageNumber: 1 },
      },
    };
    const parsed = await put("confirmed-parse", [originalArtifact.artifactRef], [fileEvidence]);
    const parse = MaterialParseResultV1Schema.parse({
      status: "succeeded",
      parseResultRef: {
        kind: "material-parse-result",
        reference: { entityId: "confirmed-parse-result", versionId: "1" },
      },
      originalRef,
      contentHash: originalArtifact.manifest.content.hash.value,
      parserRef: { entityId: "synthetic-parser", versionId: "1" },
      policyRef: { entityId: "synthetic-policy", versionId: "1" },
      requestId: "confirmed-parse-request",
      requestSequence: 1,
      requestedAt: time,
      completedAt: time,
      documentArtifactRef: parsed.artifactRef,
      jsonLdArtifactRef: parsed.artifactRef,
      segmentSetRef: { entityId: "synthetic-public-segments", versionId: "1" },
    });
    await fixture.postgres.adminPool.query(
      `INSERT INTO business.material_parse_results(
      parse_result_id,version_id,original_id,original_version_id,owner_namespace,request_id,request_sequence,status,result,requested_at,completed_at)
      VALUES ('confirmed-parse-result','1',$1,$2,'riskflow-system','confirmed-parse-request',1,'succeeded',$3,$4,$4)`,
      [id, originalRef.reference.versionId, JSON.stringify(parse), time],
    );
    const review = new PostgresReviewAuditAdapter({
      db: fixture.runtime.db,
      transactionUnit: fixture.transactionUnit,
      access,
      materialAccess: access,
      now: () => new Date(at(10)),
    });
    const governance = new PostgresKnowledgeGovernanceAdapter({
      db: fixture.runtime.db,
      transactionUnit: fixture.transactionUnit,
      access,
      reviewAudit: review,
      materialAccess: access,
      now: () => new Date(at(10)),
    });
    const writer = new PostgresMaterialPublicationWriterV1({
      db: fixture.runtime.db,
      transactions: fixture.transactionUnit,
      artifacts: fixture.store,
      guard: fixture.registry,
      governance,
      access,
      now: () => new Date(at(10)),
    });
    const publisher = new MaterialPublicationServiceV1(writer, reader, publications, access);
    const publish = {
      ...envelope("confirm-public-standard"),
      issuedAt: at(1),
      action: {
        kind: "publish" as const,
        reason: "核对原件和解析结果后发布",
        materialId: id,
        expectedRevision: 2,
        originalRef,
        parseResultRef: parse.parseResultRef,
        visibility: { kind: "library-shared" as const },
      },
    };
    for (const table of ["business.knowledge_releases", "audit.entries", "outbox.events"]) {
      await fixture.postgres.adminPool.query(`REVOKE INSERT ON ${table} FROM riskflow_app`);
      try {
        await expect(
          publisher.execute({ principal: { sessionToken }, command: publish }),
        ).rejects.toBeDefined();
      } finally {
        await fixture.postgres.adminPool.query(`GRANT INSERT ON ${table} TO riskflow_app`);
      }
      const counts = await fixture.postgres.adminPool.query(`SELECT
        (SELECT count(*) FROM business.review_tasks)::int AS tasks,
        (SELECT count(*) FROM business.review_decisions)::int AS decisions,
        (SELECT count(*) FROM business.knowledge_revisions)::int AS revisions,
        (SELECT count(*) FROM business.knowledge_releases)::int AS releases,
        (SELECT count(*) FROM business.command_receipts WHERE command_id = 'confirm-public-standard')::int AS receipts,
        (SELECT count(*) FROM outbox.events WHERE producer_command_id = 'confirm-public-standard')::int AS events`);
      expect(counts.rows).toEqual([
        { tasks: 0, decisions: 0, revisions: 0, releases: 0, receipts: 0, events: 0 },
      ]);
      expect((await reader.readItem(id))?.revision).toBe(2);
    }
    const first = await publisher.execute({ principal: { sessionToken }, command: publish });
    expect(
      (await publisher.execute({ principal: { sessionToken }, command: publish })).replayed,
    ).toBe(true);
    const publicationRef = first.resultRef as KnowledgeReleaseRefV1;
    expect(await publications.readPublication(publicationRef)).toMatchObject({
      materialId: id,
      status: "published",
      approval: { kind: "command-confirmed", confirmedBy: decision.context.actorId },
    });
    const eventsFor = async (commandId: string) =>
      (
        await fixture.postgres.adminPool.query<{
          event_json: { eventType: string; payload: unknown };
        }>("SELECT event_json FROM outbox.events WHERE producer_command_id = $1", [commandId])
      ).rows.map(({ event_json }) => event_json);
    const indexEventType = "materials.material-index-requested.v1";
    const initialEvents = await eventsFor("confirm-public-standard");
    expect(
      initialEvents
        .filter((event) => event.eventType === indexEventType)
        .map((event) => event.payload),
    ).toEqual([{ publicationRef }]);
    expect(
      initialEvents.filter(
        (event) => event.eventType === "materials.material-publication-changed.v1",
      ),
    ).toMatchObject([{ payload: { publicationRef, status: "published" } }]);
    const tasks = await fixture.postgres.adminPool.query(
      "SELECT review_task_ref,waiting_run_ref,status FROM business.review_tasks",
    );
    expect(tasks.rows).toHaveLength(0);
    const v2 = await publisher.execute({
      principal: { sessionToken },
      command: {
        ...publish,
        ...envelope("confirm-public-standard-v2"),
        issuedAt: at(2),
        action: {
          ...publish.action,
          expectedRevision: 3,
          visibility: { kind: "specified", accountIds: [decision.context.actorId] },
        },
      },
    });
    const candidates = await fixture.postgres.adminPool.query(
      "SELECT candidate_artifact_ref FROM business.knowledge_revisions ORDER BY revision_id",
    );
    expect(
      new Set(
        candidates.rows.map((row: { candidate_artifact_ref: unknown }) =>
          JSON.stringify(row.candidate_artifact_ref),
        ),
      ).size,
    ).toBe(2);
    const headerTargets = await reader.readAccessTargets(
      [id],
      [candidates.rows[0].candidate_artifact_ref],
      publications,
    );
    expect(headerTargets[0]?.artifactRefs).toContainEqual(
      candidates.rows[0].candidate_artifact_ref,
    );
    await expect(
      publisher.execute({
        principal: { sessionToken },
        command: { ...publish, ...envelope("stale-confirmation") },
      }),
    ).rejects.toMatchObject({ code: "STALE_VERSION" });
    const v2Ref = v2.resultRef as KnowledgeReleaseRefV1;
    expect(
      (await eventsFor("confirm-public-standard-v2"))
        .filter((event) => event.eventType === indexEventType)
        .map((event) => event.payload),
    ).toEqual([{ publicationRef: v2Ref }]);
    await expect(
      publisher.execute({
        principal: { sessionToken },
        command: {
          ...publish,
          ...envelope("duplicate-effective-time"),
          issuedAt: at(2),
          action: { ...publish.action, expectedRevision: 4 },
        },
      }),
    ).rejects.toMatchObject({ code: "STALE_VERSION" });
    await publisher.execute({
      principal: { sessionToken },
      command: {
        ...envelope("withdraw-public-standard"),
        issuedAt: at(3),
        action: {
          kind: "withdraw",
          materialId: id,
          expectedRevision: 4,
          publicationRef: v2Ref,
          reason: "人工撤回",
        },
      },
    });
    expect(await publications.readPublication(v2Ref)).toMatchObject({ status: "withdrawn" });
    expect(await publications.readPublication(publicationRef)).toMatchObject({
      status: "published",
    });
    const withdrawalEvents = await eventsFor("withdraw-public-standard");
    expect(withdrawalEvents.filter((event) => event.eventType === indexEventType)).toEqual([]);
    expect(
      withdrawalEvents.filter(
        (event) => event.eventType === "materials.material-publication-changed.v1",
      ),
    ).toMatchObject([{ payload: { publicationRef: v2Ref, status: "withdrawn" } }]);
    const packageArtifact = await put("external-package-approval", [originalArtifact.artifactRef]);
    const preapproved = {
      ...publish,
      ...envelope("import-preapproved-public-standard"),
      issuedAt: at(4),
      action: { ...publish.action, expectedRevision: 5 },
    };
    const externalApproval = {
      kind: "preapproved-package" as const,
      packageRef:
        packageArtifact.artifactRef as import("@riskflow/contracts/ports").ContentArtifactRefV1,
      approvalRecord: "合成外部批准记录",
      approvedBy: "external-reviewer",
      approvedAt: time,
      registeredBy: decision.context.actorId,
    };
    await expect(
      publisher.executePreapproved(
        { principal: { sessionToken }, command: preapproved },
        { ...externalApproval, registeredBy: "another-account" },
      ),
    ).rejects.toMatchObject({ code: "AUTHORIZATION_DENIED" });
    const preset = await publisher.executePreapproved(
      { principal: { sessionToken }, command: preapproved },
      externalApproval,
    );
    const presetRef = preset.resultRef as KnowledgeReleaseRefV1;
    expect(await publications.readPublication(presetRef)).toMatchObject({
      approval: externalApproval,
      status: "published",
    });
    expect(
      (await eventsFor("import-preapproved-public-standard"))
        .filter((event) => event.eventType === indexEventType)
        .map((event) => event.payload),
    ).toEqual([{ publicationRef: presetRef }]);
    expect(
      (await fixture.postgres.adminPool.query("SELECT * FROM business.review_tasks")).rows,
    ).toHaveLength(0);
    const secondId = "another-confirmed-standard";
    await service.execute(
      request({
        ...envelope("create-second-confirmed"),
        action: {
          kind: "create-material",
          materialId: secondId,
          category: "standard",
          fileName: "另一规范.txt",
        },
      }),
    );
    const secondAccess = await access.authorizeMaterialBusinessAction({
      principal: { sessionToken },
      ownerScope: { kind: "system" },
      action: "manage-system",
      materialIds: [secondId],
      invocationId: "prepare-second-confirmed",
    });
    const secondOriginal = await put("second-confirmed-original", [], [], secondAccess);
    await service.execute(
      request({
        ...envelope("register-second-confirmed"),
        action: {
          kind: "register-original",
          materialId: secondId,
          expectedRevision: 1,
          artifactRef: secondOriginal.artifactRef,
          fileName: "另一规范.txt",
        },
      }),
    );
    const secondOriginalRef = {
      kind: "material-original" as const,
      reference: {
        entityId: secondId,
        versionId: `sha256:${secondOriginal.manifest.content.hash.value}`,
      },
    };
    const secondDocument = await put(
      "second-confirmed-parse",
      [secondOriginal.artifactRef],
      [
        {
          ...fileEvidence,
          originalRef: secondOriginalRef,
          parseResultRef: {
            kind: "material-parse-result",
            reference: { entityId: "second-parse-result", versionId: "1" },
          },
        },
      ],
      secondAccess,
    );
    const secondParse = MaterialParseResultV1Schema.parse({
      ...parse,
      originalRef: secondOriginalRef,
      contentHash: secondOriginal.manifest.content.hash.value,
      parseResultRef: {
        kind: "material-parse-result",
        reference: { entityId: "second-parse-result", versionId: "1" },
      },
      requestId: "second-parse-request",
      documentArtifactRef: secondDocument.artifactRef,
      jsonLdArtifactRef: secondDocument.artifactRef,
      segmentSetRef: { entityId: "synthetic-second-segments", versionId: "1" },
    });
    await fixture.postgres.adminPool.query(
      `INSERT INTO business.material_parse_results(
      parse_result_id,version_id,original_id,original_version_id,owner_namespace,request_id,request_sequence,status,result,requested_at,completed_at)
      VALUES ('second-parse-result','1',$1,$2,'riskflow-system','second-parse-request',1,'succeeded',$3,$4,$4)`,
      [secondId, secondOriginalRef.reference.versionId, JSON.stringify(secondParse), time],
    );
    await publisher.execute({
      principal: { sessionToken },
      command: {
        ...envelope("confirm-second-standard"),
        issuedAt: at(5),
        action: {
          kind: "publish",
          reason: "核对原件和解析结果后发布",
          materialId: secondId,
          expectedRevision: 2,
          originalRef: secondOriginalRef,
          parseResultRef: secondParse.parseResultRef,
          visibility: { kind: "library-shared" },
        },
      },
    });
    const definitions = await fixture.postgres.adminPool.query(
      "SELECT subject_key FROM business.knowledge_definitions WHERE definition_type = 'material-publication'",
    );
    expect(definitions.rows.map((row: { subject_key: string }) => row.subject_key).sort()).toEqual(
      [id, secondId].sort(),
    );
    expect(
      (await fixture.postgres.adminPool.query("SELECT * FROM business.engineering_projects")).rows,
    ).toHaveLength(0);
    expect(
      (await fixture.postgres.adminPool.query("SELECT * FROM business.access_projects")).rows,
    ).toHaveLength(0);
  }, 120_000);

  it.each(["csv", "xlsx"] as const)(
    "无工程库原生解析公共%s，保留单元格和首行原文",
    async (format) => {
      const id = `native-public-${format}`;
      const fileName = `公共观测.${format}`;
      await service.execute(
        request({
          ...envelope(`${id}:create`),
          action: {
            kind: "create-material",
            materialId: id,
            category: "reference",
            fileName,
          },
        }),
      );
      let bytes: Uint8Array;
      if (format === "csv") bytes = new TextEncoder().encode("测点,位移(mm)\nP01,12.5\n");
      else {
        const workbook = new exceljs.Workbook();
        workbook.addWorksheet("观测").addRows([
          ["测点", "位移(mm)"],
          ["P01", 12.5],
        ]);
        bytes = new Uint8Array(await workbook.xlsx.writeBuffer());
      }
      const mediaType =
        format === "csv"
          ? "text/csv"
          : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
      const decision = await access.authorizeMaterialBusinessAction({
        principal: { sessionToken },
        ownerScope: { kind: "system" },
        materialIds: [id],
        action: "manage-system",
        invocationId: `${id}:upload`,
      });
      const stored = await fixture.store.put(
        {
          schemaVersion: "1",
          commandId: `${id}:upload`,
          idempotencyKey: `${id}:upload`,
          artifactId: `${id}:original`,
          artifactKind: "content",
          projectId: decision.context.projectId,
          actorId: decision.context.actorId,
          issuedAt: time,
          authorization: decision.context,
          requiredAction: "manage-system",
          materialAccessDecisions: [decision],
          purposeCode: "engineering-data.register-source-delivery",
          mediaType,
          parentArtifactRefs: [],
          evidenceReferences: [],
          additionalSpatialScopeRefs: [],
          additionalSourceAccessGrantRefs: [],
        },
        (async function* () {
          yield bytes;
        })(),
      );
      if (stored.artifactRef.kind !== "content-artifact")
        throw new Error("original content expected");
      const registered = await service.execute(
        request({
          ...envelope(`${id}:register`),
          action: {
            kind: "register-original",
            materialId: id,
            expectedRevision: 1,
            artifactRef: stored.artifactRef,
            fileName,
          },
        }),
      );
      const originalRef = MaterialOriginalRefV1Schema.parse(registered.resultRef);
      const artifacts = new MaterialArtifactReaderV1(
        new MaterialReaderV1(reader, access),
        fixture.store,
        (projectId, ref) => fixture.registry.readManifest(projectId, ref),
        reader.readLegacySegmentLocator.bind(reader),
      );
      const converter = new MaterialDocumentConversionAdapterV1({
        materials: reader,
        reader: artifacts,
        artifacts: fixture.store,
        guard: fixture.registry,
        access,
        transactions: fixture.transactionUnit,
        now: () => new Date(time),
      });
      const result = await converter.convert({
        principal: { sessionToken },
        requestId: `${id}:parse`,
        originalRef,
        parserRef: { entityId: "synthetic-native-parser", versionId: "1" },
        policyRef: { entityId: "synthetic-native-policy", versionId: "1" },
      });
      expect(result).toMatchObject({ status: "succeeded" });
      if (result?.status !== "succeeded") throw new Error("public table parse failed");
      const { document } = await artifacts.readParsedDocument({
        principal: { sessionToken },
        invocationId: `${id}:read`,
        originalRef,
        parseResultRef: result.parseResultRef,
      });
      if (document.schemaVersion !== "2") throw new Error("material document v2 expected");
      const segment = document.sourceSegments[0]!;
      const evidence = FileEvidenceReferenceV2Schema.parse({
        kind: "file" as const,
        originalRef,
        parseResultRef: result.parseResultRef,
        locator: { sourceSegmentId: segment.sourceSegmentId, location: segment.locator },
      });
      const evidenceRead = {
        principal: { sessionToken },
        invocationId: `${id}:evidence`,
        evidence,
      };
      expect((await artifacts.readFileEvidence(evidenceRead)).blocks.length).toBeGreaterThan(0);
      const parseRequest = {
        principal: { sessionToken },
        invocationId: `${id}:compilation-page`,
        originalRef,
        parseResultRef: result.parseResultRef,
      };
      const sourcePage = await artifacts.readCompilationSourcePage(parseRequest, 0, 5, "P01");
      expect(sourcePage.blocks).toHaveLength(1);
      const row = sourcePage.blocks[0]?.evidence;
      if (row?.locator.location.kind !== "table") throw new Error("table row evidence expected");
      expect(row.locator.location.rowRange).toEqual({ start: 2, end: 2 });
      const forged = {
        ...row,
        locator: {
          ...row.locator,
          location: { ...row.locator.location, rowRange: { start: 3, end: 3 } },
        },
      };
      expect(await artifacts.readMissingCompilationEvidence(parseRequest, [row, forged])).toEqual([
        forged,
      ]);
      for (const locator of [
        { ...evidence.locator, sourceSegmentId: "missing-segment" },
        {
          ...evidence.locator,
          location: { kind: "text" as const, offsetRange: { start: 999999, end: 999999 } },
        },
      ])
        await expect(
          artifacts.readFileEvidence({
            ...evidenceRead,
            evidence: { ...evidence, locator },
          }),
        ).rejects.toMatchObject({ code: "BUSINESS_BLOCKED" });
      await expect(
        artifacts.readFileEvidence({
          ...evidenceRead,
          evidence: {
            ...evidence,
            parseResultRef: {
              ...evidence.parseResultRef,
              reference: { ...evidence.parseResultRef.reference, versionId: "missing" },
            },
          },
        }),
      ).rejects.toHaveProperty("code");
      expect(document.tableFields).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ row: 1, column: 2, value: "位移(mm)" }),
          expect.objectContaining({ row: 2, column: 1, value: "P01" }),
        ]),
      );
      expect(
        document.textBlocks.some(
          (block) =>
            block.coordinate?.kind === "cell" &&
            block.coordinate.row === 2 &&
            block.coordinate.column === 2 &&
            block.text === "12.5",
        ),
      ).toBe(true);
      for (const table of [
        "business.engineering_projects",
        "business.access_projects",
        "business.access_spatial_scopes",
        "business.engineering_spatial_segments",
        "business.project_memberships",
        "business.source_segment_sets",
      ])
        expect(
          (await fixture.postgres.adminPool.query(`SELECT count(*)::int AS n FROM ${table}`)).rows,
        ).toEqual([{ n: 0 }]);
    },
    30_000,
  );
  it("公共批次沿原作业链自动解析，重投不复制原件且解析审计失败可恢复", async () => {
    const materialReader = new MaterialReaderV1(reader, access);
    const artifacts = new MaterialArtifactReaderV1(
      materialReader,
      fixture.store,
      fixture.registry.readManifest.bind(fixture.registry),
      reader.readLegacySegmentLocator.bind(reader),
    );
    const converter = new MaterialDocumentConversionAdapterV1({
      materials: reader,
      reader: artifacts,
      artifacts: fixture.store,
      guard: fixture.registry,
      access,
      transactions: fixture.transactionUnit,
      resourcePolicy: DEFAULT_DOCUMENT_CONVERSION_RESOURCE_POLICY_V1,
      now: () => new Date(time),
    });
    const unavailable = async (): Promise<never> => {
      throw new Error("engineering branch unused");
    };
    const imports = new SourceImportServiceV1({
      db: fixture.runtime.db,
      transactionUnit: fixture.transactionUnit,
      access,
      artifactStore: fixture.store,
      materials: { store: reader, catalog: service, convert: (input) => converter.convert(input) },
      conversionRefs: {
        conversionPolicyRef: DEFAULT_DOCUMENT_CONVERSION_RESOURCE_POLICY_V1.policyRef,
        qualityPolicyRef: { entityId: "test-quality", versionId: "1" },
        converterDeploymentRef: { entityId: "native-parser", versionId: "1" },
      },
      register: unavailable,
      parse: unavailable,
      revise: unavailable,
      authorizeWork: unavailable,
    });
    const execute = (id: string, payload: unknown) =>
      imports.materialImports.execute({
        sessionToken,
        command: MaterialImportCommandV1Schema.parse({ ...envelope(id), payload }),
      });
    const text = "clause,requirement\nA,合成公共上传规范\n";
    const created = await execute("public-batch-create", {
      kind: "create-batch",
      batchId: "public-batch",
      files: [
        {
          itemId: "csv",
          fileName: "规范.csv",
          mediaType: "text/csv",
          byteLength: Buffer.byteLength(text),
          category: "standard",
        },
      ],
    });
    expect(created).toMatchObject({ kind: "batch", batch: { items: [{ uploaded: false }] } });
    const payload = {
      kind: "stage-file",
      batchId: "public-batch",
      itemId: "csv",
      contentBase64: Buffer.from(text).toString("base64"),
    };
    const staged = await execute("public-batch-stage", payload);
    expect(await execute("public-batch-stage", payload)).toEqual(staged);
    if (staged.kind !== "batch") throw new Error("batch required");
    const item = staged.batch.items[0]!;
    expect(item).toMatchObject({
      status: "queued",
      uploaded: true,
      originalRef: { kind: "material-original" },
      parseResultRef: { kind: "material-parse-result" },
    });
    const events = await fixture.postgres.adminPool.query(
      "SELECT event_json FROM outbox.events WHERE event_type = 'engineering.source-import-processing-requested.v1' AND project_id='riskflow-system'",
    );
    for (const row of events.rows) await imports.consume(DomainEventV1Schema.parse(row.event_json));
    expect(await imports.runOnce()).toEqual({ processed: 1, succeeded: 1, failed: 0 });
    const completed = await imports.materialImports.read({
      sessionToken,
      invocationId: "public-batch-read",
      query: { kind: "batch", batchId: "public-batch" },
    });
    expect(completed).toMatchObject({ kind: "batch", batch: { items: [{ status: "succeeded" }] } });
    const parsed = await artifacts.readParsedDocument({
      principal: { sessionToken },
      invocationId: "public-batch-content",
      originalRef: item.originalRef!,
      parseResultRef: item.parseResultRef!,
    });
    expect(parsed.document.schemaVersion).toBe("2");
    expect(
      parsed.document.textBlocks.some((block) => block.text.includes("合成公共上传规范")),
    ).toBe(true);
    const compilation = await artifacts.readCompilationSource({
      principal: { sessionToken },
      invocationId: "public-batch-compilation-source",
      originalRef: item.originalRef!,
      parseResultRef: item.parseResultRef!,
    });
    const compilationBlock = parsed.document.textBlocks.find(
      (block) => block.text.trim() && block.sourceSegmentId,
    )!;
    const compilationSegment = parsed.document.sourceSegments.find(
      (segment) => segment.sourceSegmentId === compilationBlock.sourceSegmentId,
    )!;
    expect(compilation.evidence).toEqual({
      kind: "file",
      originalRef: item.originalRef,
      parseResultRef: item.parseResultRef,
      locator: {
        sourceSegmentId: compilationBlock.sourceSegmentId,
        location: compilationSegment.locator,
      },
    });
    const compilationEvidence = await artifacts.readFileEvidence({
      principal: { sessionToken },
      invocationId: "public-batch-compilation-evidence",
      evidence: compilation.evidence,
    });
    expect(compilationEvidence.blocks.length).toBeGreaterThan(0);
    expect(
      compilationEvidence.blocks.every(
        (block) =>
          block.sourceSegmentId === compilationBlock.sourceSegmentId &&
          block.text.trim().length > 0,
      ),
    ).toBe(true);
    const reparse = await execute("public-reparse", {
      kind: "parse-original",
      originalRef: item.originalRef,
    });
    expect(reparse).toMatchObject({ kind: "parse", parseResult: { status: "queued" } });
    const queued = await fixture.postgres.adminPool.query(
      "SELECT event_json FROM outbox.events WHERE event_type = 'engineering.source-import-processing-requested.v1' AND project_id='riskflow-system'",
    );
    for (const row of queued.rows) await imports.consume(DomainEventV1Schema.parse(row.event_json));
    await fixture.postgres.adminPool.query(
      "CREATE FUNCTION audit.reject_material_import_finish() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action = 'materials.import.parse-completed' THEN RAISE EXCEPTION 'synthetic completion audit failure'; END IF; RETURN NEW; END $$",
    );
    await fixture.postgres.adminPool.query(
      "CREATE TRIGGER reject_material_import_finish BEFORE INSERT ON audit.entries FOR EACH ROW EXECUTE FUNCTION audit.reject_material_import_finish()",
    );
    try {
      await expect(imports.runOnce()).rejects.toMatchObject({ code: "TRANSACTION_FAILED" });
      expect(
        (
          await fixture.postgres.adminPool.query(
            "SELECT count(*)::int AS count FROM business.command_receipts WHERE command_kind='materials.import.parse-finished.v1' AND completed_at IS NOT NULL",
          )
        ).rows[0].count,
      ).toBe(1);
      const page = await imports.materialImports.read({
        sessionToken,
        invocationId: "failed-completion-read",
        query: { kind: "list", limit: 50 },
      });
      if (page.kind !== "batches") throw new Error("batches required");
      expect(
        page.items
          .flatMap((batch) => batch.items)
          .find(
            (value) =>
              value.parseResultRef?.reference.entityId ===
              (reparse.kind === "parse"
                ? reparse.parseResult.parseResultRef.reference.entityId
                : ""),
          )?.status,
      ).toBe("queued");
    } finally {
      await fixture.postgres.adminPool.query(
        "DROP TRIGGER reject_material_import_finish ON audit.entries",
      );
      await fixture.postgres.adminPool.query("DROP FUNCTION audit.reject_material_import_finish()");
    }
    await fixture.postgres.adminPool.query(
      "UPDATE business.source_import_jobs SET lease_until=clock_timestamp()-interval '1 minute' WHERE status='running' AND project_id='riskflow-system'",
    );
    expect(await imports.runOnce()).toEqual({ processed: 1, succeeded: 1, failed: 0 });
    expect(
      (
        await fixture.postgres.adminPool.query(
          "SELECT count(*)::int AS count FROM business.material_originals WHERE material_id=$1",
          [item.materialId],
        )
      ).rows,
    ).toEqual([{ count: 1 }]);
    expect(
      (
        await fixture.postgres.adminPool.query(
          "SELECT project_id FROM business.engineering_projects",
        )
      ).rows,
    ).toEqual([]);
  });
  it("公共批次转换失败可真实重试，撤权后旧命令、旧批次与在途解析均不成功", async () => {
    const created = await access.systemAdministration.execute({
      schemaVersion: "1",
      commandId: "material-maintainer-create",
      idempotencyKey: "material-maintainer-create",
      issuedAt: time,
      sessionToken,
      payload: {
        kind: "create-account",
        expectedVersion: "none",
        loginName: "publicmaintainer",
        displayName: "合成公共维护者",
        password: "public-maintainer-initial-password",
      },
    });
    if (created.kind !== "succeeded") throw new Error("maintainer account required");
    const accountId = created.result.resultRef.entityId;
    const initial = await access.login({
      kind: "login",
      loginAttemptId: "public-maintainer-login",
      loginName: "publicmaintainer",
      password: "public-maintainer-initial-password",
    });
    const maintainer = await access.changePassword({
      kind: "change-password",
      sessionToken: initial.sessionToken,
      newPassword: "public-maintainer-confirmed-password",
    });
    const maintainerToken = maintainer.sessionToken;
    expect(
      await access.systemAdministration.execute({
        schemaVersion: "1",
        commandId: "material-maintainer-grant",
        idempotencyKey: "material-maintainer-grant",
        issuedAt: time,
        sessionToken,
        payload: {
          kind: "revise-material-library-grant",
          expectedVersion: "none",
          accountId,
          canMaintain: true,
        },
      }),
    ).toMatchObject({ kind: "succeeded" });

    const materialReader = new MaterialReaderV1(reader, access);
    const artifacts = new MaterialArtifactReaderV1(
      materialReader,
      fixture.store,
      fixture.registry.readManifest.bind(fixture.registry),
      reader.readLegacySegmentLocator.bind(reader),
    );
    const converter = new MaterialDocumentConversionAdapterV1({
      materials: reader,
      reader: artifacts,
      artifacts: fixture.store,
      guard: fixture.registry,
      access,
      transactions: fixture.transactionUnit,
      resourcePolicy: DEFAULT_DOCUMENT_CONVERSION_RESOURCE_POLICY_V1,
      now: () => new Date(time),
    });
    // 资源策略只把首次转换压成真实失败；重试仍走同一真实转换器与处理链。
    const failingConverter = new MaterialDocumentConversionAdapterV1({
      materials: reader,
      reader: artifacts,
      artifacts: fixture.store,
      guard: fixture.registry,
      access,
      transactions: fixture.transactionUnit,
      resourcePolicy: { ...DEFAULT_DOCUMENT_CONVERSION_RESOURCE_POLICY_V1, maxInputBytes: 1 },
      now: () => new Date(time),
    });
    let attempts = 0;
    const unavailable = async (): Promise<never> => {
      throw new Error("engineering branch unused");
    };
    const imports = new SourceImportServiceV1({
      db: fixture.runtime.db,
      transactionUnit: fixture.transactionUnit,
      access,
      artifactStore: fixture.store,
      materials: {
        store: reader,
        catalog: service,
        convert: async (input) => {
          attempts += 1;
          return attempts === 1
            ? await failingConverter.convert(input)
            : await converter.convert(input);
        },
      },
      conversionRefs: {
        conversionPolicyRef: DEFAULT_DOCUMENT_CONVERSION_RESOURCE_POLICY_V1.policyRef,
        qualityPolicyRef: { entityId: "test-quality", versionId: "1" },
        converterDeploymentRef: { entityId: "native-parser", versionId: "1" },
      },
      register: unavailable,
      parse: unavailable,
      revise: unavailable,
      authorizeWork: unavailable,
    });
    const execute = (id: string, payload: unknown, token = maintainerToken) =>
      imports.materialImports.execute({
        sessionToken: token,
        command: MaterialImportCommandV1Schema.parse({ ...envelope(id), payload }),
      });
    const read = async (id: string, batchId: string, token = maintainerToken) => {
      const result = await imports.materialImports.read({
        sessionToken: token,
        invocationId: id,
        query: { kind: "batch", batchId },
      });
      if (result.kind !== "batch") throw new Error("batch required");
      return result.batch;
    };
    const eventsFor = async (batchId: string) =>
      (
        await fixture.postgres.adminPool.query(
          "SELECT event_json FROM outbox.events WHERE event_type = 'engineering.source-import-processing-requested.v1' AND correlation_id = $1 ORDER BY persisted_at, event_id",
          [batchId],
        )
      ).rows.map((row: { event_json: unknown }) => DomainEventV1Schema.parse(row.event_json));
    const deliver = async (batchId: string) => {
      for (const event of await eventsFor(batchId)) await imports.consume(event);
    };
    const text = "clause,requirement\nB,合成公共重试规范\n";
    const stage = {
      kind: "stage-file",
      batchId: "retry-batch",
      itemId: "retry-csv",
      contentBase64: Buffer.from(text).toString("base64"),
    };
    await execute("retry-batch-create", {
      kind: "create-batch",
      batchId: "retry-batch",
      files: [
        {
          itemId: "retry-csv",
          fileName: "重试规范.csv",
          mediaType: "text/csv",
          byteLength: Buffer.byteLength(text),
          category: "standard",
        },
      ],
    });
    const staged = await execute("retry-batch-stage", stage);
    if (staged.kind !== "batch") throw new Error("batch required");
    const item = staged.batch.items[0]!;
    await deliver("retry-batch");
    expect(await imports.runOnce()).toEqual({ processed: 1, succeeded: 0, failed: 1 });
    expect(attempts).toBe(1);
    const failed = await read("retry-batch-read-failed", "retry-batch");
    expect(failed.items[0]).toMatchObject({
      status: "failed",
      uploaded: true,
      originalRef: item.originalRef,
      parseResultRef: item.parseResultRef,
      error: { code: "DOCUMENT_CONVERSION_FAILED" },
    });
    expect(await reader.readParseResult(item.parseResultRef!)).toMatchObject({
      status: "failed",
    });

    const retried = await execute("retry-batch-retry", {
      kind: "retry-items",
      batchId: "retry-batch",
      expectedRevision: failed.revision,
      itemIds: ["retry-csv"],
    });
    if (retried.kind !== "batch") throw new Error("batch required");
    expect(retried.batch.items[0]).toMatchObject({
      status: "queued",
      originalRef: item.originalRef,
    });
    const retryJob = await fixture.runtime.db
      .selectFrom("business.source_import_jobs")
      .selectAll()
      .where("batch_id", "=", "retry-batch")
      .where("attempt", "=", 2)
      .executeTakeFirstOrThrow();
    const retryEvent = (await eventsFor("retry-batch")).find(
      (event) => event.payload.jobId === retryJob.job_id,
    );
    expect(retryEvent).toBeDefined();
    await imports.consume(retryEvent!);
    expect(await imports.runOnce()).toEqual({ processed: 1, succeeded: 1, failed: 0 });
    expect(attempts).toBe(2);
    const succeeded = await read("retry-batch-read-succeeded", "retry-batch");
    expect(succeeded.items[0]).toMatchObject({
      status: "succeeded",
      originalRef: item.originalRef,
    });
    expect(await reader.readParseResult(item.parseResultRef!)).toMatchObject({ status: "failed" });
    expect(succeeded.items[0]!.parseResultRef).not.toEqual(item.parseResultRef);
    expect(await reader.readCurrentParse(item.originalRef!)).toMatchObject({ status: "succeeded" });
    expect(
      (
        await fixture.postgres.adminPool.query(
          "SELECT (SELECT count(*)::int FROM business.material_originals WHERE material_id=$1) AS originals, (SELECT count(*)::int FROM business.material_items WHERE material_id=$1) AS items",
          [item.materialId],
        )
      ).rows,
    ).toEqual([{ originals: 1, items: 1 }]);

    const revokedText = "clause,requirement\nC,合成撤权规范\n";
    await execute("revoked-batch-create", {
      kind: "create-batch",
      batchId: "revoked-batch",
      files: [
        {
          itemId: "revoked-csv",
          fileName: "撤权规范.csv",
          mediaType: "text/csv",
          byteLength: Buffer.byteLength(revokedText),
          category: "reference",
        },
      ],
    });
    const revokedStage = await execute("revoked-batch-stage", {
      kind: "stage-file",
      batchId: "revoked-batch",
      itemId: "revoked-csv",
      contentBase64: Buffer.from(revokedText).toString("base64"),
    });
    if (revokedStage.kind !== "batch") throw new Error("batch required");
    const revokedItem = revokedStage.batch.items[0]!;
    await deliver("revoked-batch");
    const directory = await access.systemAdministration.read({
      kind: "accounts",
      schemaVersion: "1",
      queryId: "material-maintainer-read",
      requestedAt: time,
      sessionToken,
      pageSize: 50,
    });
    if (directory.kind !== "succeeded" || directory.result.kind !== "accounts")
      throw new Error("account directory required");
    const subject = directory.result.items.find((value) => value.accountRef.entityId === accountId);
    expect(
      await access.systemAdministration.execute({
        schemaVersion: "1",
        commandId: "material-maintainer-revoke",
        idempotencyKey: "material-maintainer-revoke",
        issuedAt: time,
        sessionToken,
        payload: {
          kind: "revise-material-library-grant",
          expectedVersion: subject!.materialLibraryAccess.revisionRef!,
          accountId,
          canMaintain: false,
        },
      }),
    ).toMatchObject({ kind: "succeeded" });

    expect(await imports.runOnce()).toEqual({ processed: 1, succeeded: 0, failed: 1 });
    const revokedState = (
      await fixture.postgres.adminPool.query<{
        state: { batch: { revision: number; items: Array<{ status: string }> } };
      }>("SELECT state FROM business.source_import_batches WHERE batch_id='revoked-batch'")
    ).rows[0]!.state;
    expect(revokedState.batch.items[0]).toMatchObject({ status: "failed" });
    expect(await reader.readCurrentParse(revokedItem.originalRef!)).toBeUndefined();
    const denied = { details: { code: "AUTHORIZATION_DENIED" } };
    await expect(execute("retry-batch-stage", stage)).rejects.toMatchObject(denied);
    await expect(
      execute("revoked-batch-create", {
        kind: "create-batch",
        batchId: "revoked-batch",
        files: [
          {
            itemId: "revoked-csv",
            fileName: "撤权规范.csv",
            mediaType: "text/csv",
            byteLength: Buffer.byteLength(revokedText),
            category: "reference",
          },
        ],
      }),
    ).rejects.toMatchObject(denied);
    await expect(
      execute("revoked-batch-retry", {
        kind: "retry-items",
        batchId: "revoked-batch",
        expectedRevision: revokedState.batch.revision,
        itemIds: ["revoked-csv"],
      }),
    ).rejects.toMatchObject(denied);
    await expect(read("retry-batch-read-denied", "retry-batch")).rejects.toMatchObject(denied);
  }, 60_000);
});

describe.sequential("工程资料 placement 与解析纠错", () => {
  let f: Awaited<ReturnType<typeof startProjectRuleFixture>>;
  let catalog: MaterialCatalogServiceV1;
  let reader: PostgresMaterialStoreV1;
  const time = "2030-01-01T00:00:00.000Z";
  const mutation = (
    id: string,
    action: MaterialCatalogMutationCommandV1["action"],
  ): MaterialCatalogMutationCommandV1 => ({
    schemaVersion: "1",
    commandId: id,
    idempotencyKey: id,
    issuedAt: time,
    action,
  });
  const execute = (command: MaterialCatalogMutationCommandV1) =>
    catalog.execute({
      principal: { actorId: f.world.uploaderId },
      ownerScope: { kind: "project", projectId: f.world.projectId },
      command,
    });

  beforeAll(async () => {
    f = await startProjectRuleFixture();
    reader = new PostgresMaterialStoreV1(f.fixture.runtime.db);
    catalog = new MaterialCatalogServiceV1(
      new PostgresMaterialCatalogWriterV1({
        transactions: f.fixture.transactionUnit,
        artifacts: f.fixture.artifactRegistry,
        access: f.materialAccess,
        now: () => new Date(time),
      }),
      f.materialAccess,
    );
  }, 180_000);
  afterAll(async () => {
    await f?.close();
  }, 60_000);

  const projectArtifacts = () =>
    new MaterialArtifactReaderV1(
      new MaterialReaderV1(reader, f.materialAccess),
      f.fixture.artifactStore,
      (projectId, ref) => f.fixture.artifactRegistry.readManifest(projectId, ref),
      reader.readLegacySegmentLocator.bind(reader),
    );

  it("资料正文按精确解析读取真实JSON-LD，合成简略结构不能冒充正式正文", async () => {
    const artifacts = projectArtifacts();
    const fact = f.materialSources.projectFact;
    const parsed = await artifacts.readParsedDocument({
      principal: { actorId: f.world.uploaderId },
      invocationId: "material-structured-read",
      originalRef: fact.originalRef,
      parseResultRef: fact.parseResultRef,
    });
    expect(parsed.material.parseResult?.parseResultRef).toEqual(fact.parseResultRef);
    expect(parsed.document.textBlocks.some((block) => block.text.includes("synthetic-fact"))).toBe(
      true,
    );
    const block = parsed.document.textBlocks[0]!;
    if (!("sourceVersionRef" in block)) throw new Error("legacy project document expected");
    const [evidence] = await f.fixture.monitoringStore.resolveFileEvidence(f.world.projectId, [
      {
        sourceVersion: block.sourceVersionRef.reference,
        locator: { sourceSegmentId: block.sourceSegmentId },
      },
    ]);
    if (!evidence) throw new Error("registered file segment expected");
    const evidenceRead = {
      principal: { actorId: f.world.uploaderId },
      invocationId: "material-legacy-evidence",
      evidence,
    };
    expect((await artifacts.readFileEvidence(evidenceRead)).blocks.length).toBeGreaterThan(0);
    await expect(
      artifacts.readFileEvidence({
        ...evidenceRead,
        evidence: {
          ...evidence,
          locator: {
            ...evidence.locator,
            location: { kind: "document", pageNumber: 999, headingPath: ["forged"] },
          },
        },
      }),
    ).rejects.toMatchObject({ code: "BUSINESS_BLOCKED" });
    await expect(
      artifacts.readParsedDocument({
        principal: { actorId: f.world.uploaderId },
        invocationId: "material-synthetic-public-read",
        originalRef: f.materialSources.standard.originalRef,
        parseResultRef: f.materialSources.standard.parseResultRef,
      }),
    ).rejects.toHaveProperty("name", "ZodError");
  });

  it("placement 移除与重新激活只追加实际范围，重投和陈旧命令不追加修订", async () => {
    const { materialId, originalRef } = f.materialSources.projectFact;
    const initialItem = await reader.readItem(materialId);
    const initialPlacement = await reader.readPlacement(materialId);
    const initialOriginal = await reader.readOriginal(originalRef);
    const initialParse = await reader.readCurrentParse(originalRef);
    if (initialItem === undefined || initialPlacement === undefined || initialParse === undefined)
      throw new Error("project-rule fixture project fact is incomplete");
    const initialCatalogRevision = await reader.readCatalogRevision(f.world.projectId);
    const readCounts = async () => {
      const result = await f.fixture.postgres.adminPool.query(
        `SELECT
          (SELECT count(*) FROM business.material_originals WHERE material_id = $1)::int AS originals,
          (SELECT count(*) FROM business.material_parse_results
            WHERE original_id = $2 AND original_version_id = $3)::int AS parses,
          (SELECT count(*) FROM business.material_placements WHERE material_id = $1)::int AS placements`,
        [materialId, originalRef.reference.entityId, originalRef.reference.versionId],
      );
      return result.rows[0] as { originals: number; parses: number; placements: number };
    };
    const initialCounts = await readCounts();
    const remove = mutation("project-fact-placement-remove", {
      kind: "revise-placement",
      materialId,
      expectedRevision: initialItem.revision,
      spatialScopeRefs: [f.world.spatialScopeRef],
      status: "removed",
      reason: "合成工程事实暂停使用",
    });
    const removedResult = await execute(remove);
    const removed = await reader.readPlacement(materialId);
    expect(removed).toMatchObject({
      revision: initialPlacement.revision + 1,
      spatialScopeRefs: [f.world.spatialScopeRef],
      status: "removed",
      audit: { reason: "合成工程事实暂停使用" },
    });
    expect(await reader.readCatalogRevision(f.world.projectId)).toBe(initialCatalogRevision + 1);

    expect(await execute(remove)).toMatchObject({
      replayed: true,
      resultRef: removedResult.resultRef,
    });
    expect(await reader.readPlacement(materialId)).toEqual(removed);
    expect(await readCounts()).toEqual({
      ...initialCounts,
      placements: initialCounts.placements + 1,
    });
    expect(await reader.readCatalogRevision(f.world.projectId)).toBe(initialCatalogRevision + 1);
    if (removed === undefined) throw new Error("removed placement is missing");

    await expect(
      execute(
        mutation("project-fact-placement-stale", {
          kind: "revise-placement",
          materialId,
          expectedRevision: initialItem.revision,
          spatialScopeRefs: [f.world.spatialScopeRef],
          status: "active",
          reason: "陈旧命令不得覆盖移除",
        }),
      ),
    ).rejects.toMatchObject({ code: "STALE_VERSION" });

    await execute(
      mutation("project-fact-placement-restore", {
        kind: "revise-placement",
        materialId,
        expectedRevision: removed.revision,
        spatialScopeRefs: [f.world.spatialScopeRef],
        status: "active",
        reason: "合成工程事实恢复使用",
      }),
    );
    expect(await reader.readPlacement(materialId)).toMatchObject({
      revision: removed.revision + 1,
      spatialScopeRefs: [f.world.spatialScopeRef],
      status: "active",
      audit: { reason: "合成工程事实恢复使用" },
    });
    expect(await reader.readOriginal(originalRef)).toEqual(initialOriginal);
    expect(await reader.readCurrentParse(originalRef)).toEqual(initialParse);
    expect(await readCounts()).toEqual({
      ...initialCounts,
      placements: initialCounts.placements + 2,
    });
    expect(await reader.readCatalogRevision(f.world.projectId)).toBe(initialCatalogRevision + 2);
  });

  it("同 Hash 重解析读取新成果但不自动纠错，显式纠错保留旧成果并发布精确事件", async () => {
    const { materialId, originalRef, parseResultRef } = f.materialSources.projectFact;
    const previous = await reader.readParseResult(parseResultRef);
    if (previous?.status !== "succeeded") throw new Error("project fact parse was not successful");
    const catalogRevisionBeforeReparse = await reader.readCatalogRevision(f.world.projectId);
    const corrected = MaterialParseResultV1Schema.parse({
      ...previous,
      parseResultRef: {
        kind: "material-parse-result",
        reference: { entityId: "synthetic-project-fact-reparse", versionId: "1" },
      },
      requestId: "synthetic-project-fact-reparse",
      requestSequence: previous.requestSequence + 1,
      requestedAt: "2030-01-01T00:10:00.000Z",
      completedAt: "2030-01-01T00:11:00.000Z",
    });
    expect(corrected.contentHash).toBe(previous.contentHash);
    // 合成成功解析：克隆已有完整成果以隔离验证目录语义，不代表调用过模型或 MinerU。
    await f.fixture.postgres.adminPool.query(
      `INSERT INTO business.material_parse_results(
        parse_result_id,version_id,original_id,original_version_id,owner_namespace,
        request_id,request_sequence,status,result,requested_at,completed_at)
       VALUES ($1,'1',$2,$3,$4,$5,$6,'succeeded',$7,$8,$8)`,
      [
        corrected.parseResultRef.reference.entityId,
        originalRef.reference.entityId,
        originalRef.reference.versionId,
        f.world.projectId,
        corrected.requestId,
        corrected.requestSequence,
        JSON.stringify(corrected),
        corrected.requestedAt,
      ],
    );
    expect(await reader.readCurrentParse(originalRef)).toEqual(corrected);
    expect(await reader.readParseResult(previous.parseResultRef)).toEqual(previous);
    const reparseOutcomes = await f.fixture.postgres.adminPool.query(
      `SELECT
        (SELECT count(*) FROM business.material_parse_corrections WHERE material_id = $1)::int AS corrections,
        (SELECT count(*) FROM outbox.events
          WHERE event_type IN ('materials.material-parse-corrected.v1',
            'knowledge.project-rule-set-source-invalidated.v1')
          AND event_json::text LIKE '%' || $2 || '%')::int AS invalidation_events`,
      [materialId, corrected.parseResultRef.reference.entityId],
    );
    expect(reparseOutcomes.rows).toEqual([{ corrections: 0, invalidation_events: 0 }]);
    expect(await reader.readCatalogRevision(f.world.projectId)).toBe(catalogRevisionBeforeReparse);

    const beforeCorrection = await reader.readItem(materialId);
    if (beforeCorrection === undefined) throw new Error("project fact item is missing");
    const correction = mutation("project-fact-explicit-parse-correction", {
      kind: "record-parse-correction",
      materialId,
      expectedRevision: beforeCorrection.revision,
      previousParseResultRef: previous.parseResultRef,
      correctedParseResultRef: corrected.parseResultRef,
      reason: "合成旧解析存在字段遗漏",
    });
    const correctionResult = await execute(correction);
    expect(await execute(correction)).toMatchObject({
      replayed: true,
      resultRef: correctionResult.resultRef,
    });
    const correctionRows = await f.fixture.postgres.adminPool.query(
      "SELECT correction FROM business.material_parse_corrections WHERE correction_id = $1",
      [correction.commandId],
    );
    expect(correctionRows.rows).toHaveLength(1);
    expect(correctionRows.rows[0]?.correction).toMatchObject({
      materialId,
      originalRef,
      previousParseResultRef: previous.parseResultRef,
      correctedParseResultRef: corrected.parseResultRef,
      reason: "合成旧解析存在字段遗漏",
    });
    const correctionEvents = await f.fixture.postgres.adminPool.query(
      "SELECT event_json FROM outbox.events WHERE producer_command_id = $1",
      [correction.commandId],
    );
    expect(correctionEvents.rows).toHaveLength(1);
    expect(correctionEvents.rows[0]?.event_json).toMatchObject({
      eventType: "materials.material-parse-corrected.v1",
      payload: {
        materialId,
        originalRef,
        previousParseResultRef: previous.parseResultRef,
        correctedParseResultRef: corrected.parseResultRef,
        reason: "合成旧解析存在字段遗漏",
      },
    });
    expect(await reader.readParseResult(previous.parseResultRef)).toEqual(previous);
    expect(await reader.readParseResult(corrected.parseResultRef)).toEqual(corrected);
    expect(await reader.readCatalogRevision(f.world.projectId)).toBe(catalogRevisionBeforeReparse);

    const afterCorrection = await reader.readItem(materialId);
    const standardParse = await reader.readParseResult(f.materialSources.standard.parseResultRef);
    if (afterCorrection === undefined || standardParse?.status !== "succeeded")
      throw new Error("project fact correction references are incomplete");
    await expect(
      execute(
        mutation("project-fact-correction-wrong-original", {
          kind: "record-parse-correction",
          materialId,
          expectedRevision: afterCorrection.revision,
          previousParseResultRef: previous.parseResultRef,
          correctedParseResultRef: standardParse.parseResultRef,
          reason: "不得跨原件纠错",
        }),
      ),
    ).rejects.toMatchObject({ code: "BUSINESS_BLOCKED" });
    await expect(
      execute(
        mutation("project-fact-correction-same-result", {
          kind: "record-parse-correction",
          materialId,
          expectedRevision: afterCorrection.revision,
          previousParseResultRef: corrected.parseResultRef,
          correctedParseResultRef: corrected.parseResultRef,
          reason: "不得把同一成果声明为纠错",
        }),
      ),
    ).rejects.toMatchObject({ code: "BUSINESS_BLOCKED" });
    expect(await reader.readItem(materialId)).toEqual(afterCorrection);
    expect(
      (
        await f.fixture.postgres.adminPool.query(
          "SELECT count(*)::int AS count FROM business.material_parse_corrections WHERE material_id = $1",
          [materialId],
        )
      ).rows,
    ).toEqual([{ count: 1 }]);
  });

  it("解析纠错在审计写入失败时整个事务回滚", async () => {
    const { materialId, parseResultRef } = f.materialSources.projectFact;
    const previous = await reader.readParseResult(parseResultRef);
    const corrected = await reader.readParseResult({
      kind: "material-parse-result",
      reference: { entityId: "synthetic-project-fact-reparse", versionId: "1" },
    });
    const before = await reader.readItem(materialId);
    if (
      previous?.status !== "succeeded" ||
      corrected?.status !== "succeeded" ||
      before === undefined
    )
      throw new Error("project fact correction history is incomplete");
    const command = mutation("project-fact-correction-audit-failure", {
      kind: "record-parse-correction",
      materialId,
      expectedRevision: before.revision,
      previousParseResultRef: previous.parseResultRef,
      correctedParseResultRef: corrected.parseResultRef,
      reason: "审计失败不得留下纠错事实",
    });
    await f.fixture.postgres.adminPool.query("REVOKE INSERT ON audit.entries FROM riskflow_app");
    try {
      await expect(execute(command)).rejects.toBeDefined();
    } finally {
      await f.fixture.postgres.adminPool.query("GRANT INSERT ON audit.entries TO riskflow_app");
    }
    expect(await reader.readItem(materialId)).toEqual(before);
    const outcomes = await f.fixture.postgres.adminPool.query(
      `SELECT
        (SELECT count(*) FROM business.material_parse_corrections
          WHERE correction_id = $1)::int AS corrections,
        (SELECT count(*) FROM outbox.events WHERE producer_command_id = $1)::int AS events,
        (SELECT count(*) FROM business.command_receipts WHERE command_id = $1)::int AS receipts,
        (SELECT count(*) FROM audit.entries WHERE command_id = $1)::int AS audits`,
      [command.commandId],
    );
    expect(outcomes.rows).toEqual([{ corrections: 0, events: 0, receipts: 0, audits: 0 }]);
  });

  it("资料移入子区段后仍能按原件和解析版次读取编制证据", async () => {
    const { materialId, originalRef, parseResultRef } = f.materialSources.projectFact;
    const item = await reader.readItem(materialId);
    await execute(
      mutation("project-fact-move-to-section", {
        kind: "revise-placement",
        materialId,
        expectedRevision: item!.revision,
        spatialScopeRefs: [f.spaces.A],
        status: "active",
        reason: "合成资料放入施工区段",
      }),
    );
    const result = await projectArtifacts().readCompilationSource({
      principal: { actorId: f.world.uploaderId },
      invocationId: "read-moved-compilation-source",
      originalRef,
      parseResultRef,
    });
    expect(result.evidence).toMatchObject({ originalRef, parseResultRef });
    expect((await reader.readPlacement(materialId))?.spatialScopeRefs).toEqual([f.spaces.A]);
  });
});
