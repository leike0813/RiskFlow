import { Buffer } from "node:buffer";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { DomainEventV1Schema, type DomainEventV1 } from "@riskflow/contracts/events";
import {
  SourceImportCommandV1Schema,
  SourceImportQueryV1Schema,
  type SourceImportBatchV1,
  type SourceImportCommandV1,
  type SourceImportQueryV1,
  type SourceWorkspaceMetadataV1,
  type SourceWorkspaceSessionV1,
} from "@riskflow/contracts/engineering-workspace";
import {
  AuthorizationContextV2Schema,
  type AuthorizationContextV2,
  type ContentArtifactRefV1,
  type SourceVersionRefV1,
  type SpatialScopeRefV1,
} from "@riskflow/contracts/ports";
import { AuthorizationDecisionV1Schema } from "@riskflow/core/access";
import type { PostgresLocalIdentityAccess } from "../../../src/auth/postgres-local-identity-access.js";
import { bootstrapInitialSystemAdministrator } from "../../../src/auth/index.js";
import {
  SourceImportServiceV1,
  SOURCE_IMPORT_PROCESSING_EVENT_TYPE_V1,
  type SourceImportServiceOptionsV1,
} from "../../../src/engineering-data/context-source/source-import-service.js";
import {
  startEngineeringContextSourceFixture,
  type EngineeringContextSourcePostgresFixture,
} from "./fixture.js";

const projectId = "source-import-project";
const scopeRef: SpatialScopeRefV1 = {
  kind: "spatial-scope",
  reference: { entityId: "source-import-scope", versionId: "scope-v1" },
};
const projectRevisionRef = {
  kind: "project-revision" as const,
  reference: { entityId: projectId, versionId: "project-v1" },
};
const ownerToken = "owner-a-token";
const otherToken = "owner-b-token";

type ImportRequestV1 = SourceImportCommandV1 & SourceWorkspaceSessionV1;
type ImportQueryRequestV1 = SourceImportQueryV1 & SourceWorkspaceSessionV1;

interface InternalBatchStateV1 {
  readonly batch: SourceImportBatchV1;
  readonly private: {
    readonly artifactRefs: Readonly<Record<string, ContentArtifactRefV1>>;
    readonly parentContext: AuthorizationContextV2;
    readonly draftAutoAnalysis?: {
      readonly status: string;
      readonly generation: string;
      readonly workspaceId?: string;
    };
  };
}

type ProcessingEventV1 = Extract<
  DomainEventV1,
  { readonly eventType: typeof SOURCE_IMPORT_PROCESSING_EVENT_TYPE_V1 }
>;

describe("SourceImportServiceV1 PostgreSQL workspace", () => {
  it.each([
    { fileName: "archive.zip", mediaType: "application/zip", byteLength: 1 },
    { fileName: "report.pdf", mediaType: "text/plain", byteLength: 1 },
    { fileName: "../report.txt", mediaType: "text/plain", byteLength: 1 },
    { fileName: "empty.txt", mediaType: "text/plain", byteLength: 0 },
  ])(
    "rejects unsupported or invalid file descriptors before creating a draft: $fileName",
    (descriptor) => {
      expect(
        SourceImportCommandV1Schema.safeParse({
          schemaVersion: "1",
          commandId: "invalid-file",
          idempotencyKey: "invalid-file",
          issuedAt: new Date().toISOString(),
          payload: {
            kind: "create-batch",
            batchId: "invalid-batch",
            files: [{ itemId: "invalid-item", ...descriptor }],
          },
        }).success,
      ).toBe(false);
    },
  );
  let fixture: EngineeringContextSourcePostgresFixture;
  let service: SourceImportServiceV1;
  let sequence = 0;
  let registerCalls: Array<{
    readonly fileName: string;
    readonly idempotencyKey: string;
  }>;
  let parseCalls: SourceVersionRefV1[];
  let failParseRef: string | undefined;

  const now = () => new Date().toISOString();
  const nextId = (prefix: string) => prefix + "-" + String(++sequence);

  const authorization = (
    actorId: string,
    invocationId: string,
    action: "register-source-and-monitoring" | "read-project-business-facts",
    decidedAt = now(),
  ) =>
    AuthorizationContextV2Schema.parse({
      schemaVersion: "2",
      authorizationContextRef: {
        kind: "authorization-context",
        reference: { entityId: "auth-" + invocationId, versionId: "1" },
      },
      actorId,
      projectId,
      grantedActions: [action],
      spatialScopeRefs: [scopeRef],
      sourceAccessGrantRefs: [],
      authorizationPolicyRef: { entityId: "access-policy", versionId: "v1" },
      decidedAt,
      invocation: { kind: "human" },
    });

  const buildAccess = (): PostgresLocalIdentityAccess => {
    let workSequence = 0;
    return {
      authorize: async (request: Parameters<PostgresLocalIdentityAccess["authorize"]>[0]) => {
        const actorId =
          request.invocation.kind === "human-session" &&
          request.invocation.sessionToken === otherToken
            ? "owner-b"
            : "owner-a";
        const action =
          request.branch === "engineering-data.source-catalog"
            ? "read-project-business-facts"
            : "register-source-and-monitoring";
        return AuthorizationDecisionV1Schema.parse({
          context: authorization(
            actorId,
            request.invocationId,
            action,
            request.requestedAt ?? now(),
          ),
          contextRef: authorization(
            actorId,
            request.invocationId,
            action,
            request.requestedAt ?? now(),
          ).authorizationContextRef,
          redacted: false,
        });
      },
      verify: async (request: Parameters<PostgresLocalIdentityAccess["verify"]>[0]) => {
        const context = authorization(
          "owner-a",
          request.invocationId,
          "register-source-and-monitoring",
          request.requestedAt ?? now(),
        );
        return AuthorizationDecisionV1Schema.parse({
          context,
          contextRef: context.authorizationContextRef,
          redacted: false,
        });
      },
      authorizeBusinessAction: async (
        request: Parameters<PostgresLocalIdentityAccess["authorizeBusinessAction"]>[0],
      ) => {
        const context = authorization(
          request.actorId,
          request.invocationId,
          request.actions.includes("read-project-business-facts")
            ? "read-project-business-facts"
            : "register-source-and-monitoring",
        );
        return AuthorizationDecisionV1Schema.parse({
          context,
          contextRef: context.authorizationContextRef,
          redacted: false,
        });
      },
      authorizeSourceImportWork: async () => {
        const context = authorization(
          "owner-a",
          "unused-work-" + String(++workSequence),
          "register-source-and-monitoring",
        );
        return AuthorizationDecisionV1Schema.parse({
          context,
          contextRef: context.authorizationContextRef,
          redacted: false,
        });
      },
    } as unknown as PostgresLocalIdentityAccess;
  };

  const makeService = (overrides: Partial<SourceImportServiceOptionsV1> = {}) => {
    let sourceSequence = 0;
    const options: SourceImportServiceOptionsV1 = {
      db: fixture.runtime.db,
      transactionUnit: fixture.transactionUnit,
      access: buildAccess(),
      artifactStore: fixture.artifactStore,
      conversionRefs: {
        conversionPolicyRef: { entityId: "conversion-policy", versionId: "1" },
        qualityPolicyRef: { entityId: "quality-policy", versionId: "1" },
        converterDeploymentRef: {
          entityId: "converter-deployment",
          versionId: "1",
        },
      },
      register: async (input) => {
        registerCalls.push({
          fileName: input.fileName,
          idempotencyKey: input.idempotencyKey,
        });
        return {
          kind: "source-version",
          reference: {
            entityId: "source-version-" + String(++sourceSequence),
            versionId: "1",
          },
        };
      },
      parse: async (input) => {
        parseCalls.push(input.sourceVersionRef);
        expect(input.expectedRefs).toEqual({
          conversionPolicyRef: {
            entityId: "conversion-policy",
            versionId: "1",
          },
          qualityPolicyRef: { entityId: "quality-policy", versionId: "1" },
          converterDeploymentRef: {
            entityId: "converter-deployment",
            versionId: "1",
          },
        });
        const rows = await fixture.runtime.db
          .selectFrom("business.source_import_batches")
          .selectAll()
          .where("project_id", "=", input.projectId)
          .execute();
        const item = rows
          .map((row) => row.state as unknown as InternalBatchStateV1)
          .flatMap((state) => state.batch.items)
          .find(
            (candidate) =>
              candidate.sourceVersionRef?.reference.entityId ===
              input.sourceVersionRef.reference.entityId,
          );
        expect(item?.status).toBe("parsing");
        expect(item?.sourceVersionRef).toEqual(input.sourceVersionRef);
        if (failParseRef === input.sourceVersionRef.reference.entityId) {
          const failure = new Error("parse failed") as Error & { code: string };
          failure.code = "PARSE_FAILED";
          throw failure;
        }
      },
      revise: async (request) => {
        if (request.payload.kind !== "revise-source") throw new Error("revision required");
        return request.payload.sourceVersionRef;
      },
      authorizeWork: async (input) =>
        AuthorizationContextV2Schema.parse({
          ...input.parentContext,
          authorizationContextRef: {
            kind: "authorization-context",
            reference: { entityId: nextId("work-auth"), versionId: "1" },
          },
          grantedActions: ["register-source-and-monitoring"],
          invocation: {
            kind: "system",
            systemActorId: input.parentContext.actorId,
            reasonCode: "confirmed-source-import",
          },
          causalCommandRef: {
            kind: "command",
            commandId: input.causalCommandRef.commandId,
            authorizationContextRef: input.causalCommandRef.authorizationContextRef,
          },
          decidedAt: input.issuedAt,
        }),
      ...overrides,
    };
    return { service: new SourceImportServiceV1(options), options };
  };

  const command = (
    payload: SourceImportCommandV1["payload"],
    token = ownerToken,
    commandId = nextId("source-import-command"),
  ): ImportRequestV1 => ({
    ...SourceImportCommandV1Schema.parse({
      schemaVersion: "1",
      commandId,
      idempotencyKey: commandId,
      issuedAt: now(),
      payload,
    }),
    projectId,
    sessionToken: token,
  });

  const query = (
    payload: SourceImportQueryV1["payload"],
    token = ownerToken,
  ): ImportQueryRequestV1 => ({
    ...SourceImportQueryV1Schema.parse({
      queryId: nextId("source-import-query"),
      requestedAt: now(),
      payload,
    }),
    projectId,
    sessionToken: token,
  });

  const createAndStage = async (
    batchId: string,
    files: ReadonlyArray<{ itemId: string; name: string; content: string }>,
    token = ownerToken,
  ) => {
    await service.execute(
      command(
        {
          kind: "create-batch",
          batchId,
          files: files.map((file) => ({
            itemId: file.itemId,
            fileName: file.name,
            mediaType: "text/plain",
            byteLength: Buffer.byteLength(file.content),
          })),
        },
        token,
      ),
    );
    for (const file of files) {
      await service.execute(
        command(
          {
            kind: "stage-file",
            batchId,
            itemId: file.itemId,
            contentBase64: Buffer.from(file.content).toString("base64"),
          },
          token,
        ),
      );
    }
  };

  const metadata = (name: string): SourceWorkspaceMetadataV1 => ({
    name,
    documentType: "施工方案",
    sourceOrganization: "甲方",
    formedAt: now(),
    occurredAt: now(),
    projectRevisionRef,
    spatialScopeRef: scopeRef,
  });

  const currentBatch = async (
    batchId: string,
    token = ownerToken,
  ): Promise<SourceImportBatchV1> => {
    const result = await service.read(query({ kind: "batch", batchId }, token));
    if (result.kind !== "succeeded" || result.result.kind !== "batch")
      throw new Error("batch missing");
    return result.result.batch;
  };

  const eventsFor = async (batchId: string): Promise<ProcessingEventV1[]> => {
    const rows = await fixture.postgres.adminPool.query<{
      event_json: unknown;
    }>("SELECT event_json FROM outbox.events WHERE event_type = $1 ORDER BY event_id", [
      SOURCE_IMPORT_PROCESSING_EVENT_TYPE_V1,
    ]);
    return rows.rows.flatMap((row) => {
      const event = DomainEventV1Schema.parse(row.event_json);
      return event.eventType === SOURCE_IMPORT_PROCESSING_EVENT_TYPE_V1 &&
        event.payload.batchId === batchId
        ? [event]
        : [];
    });
  };

  beforeAll(async () => {
    fixture = await startEngineeringContextSourceFixture();
  }, 240_000);

  afterAll(async () => {
    await fixture?.close();
  }, 60_000);

  it("persists owner-isolated drafts, staged original refs and optimistic edits", async () => {
    registerCalls = [];
    parseCalls = [];
    failParseRef = undefined;
    service = makeService().service;
    const batchId = nextId("draft-batch");
    await service.execute(
      command({
        kind: "create-batch",
        batchId,
        files: [
          {
            itemId: "draft-item",
            fileName: "方案.txt",
            mediaType: "text/plain",
            byteLength: 5,
          },
        ],
      }),
    );
    await expect(
      service.execute(
        command({
          kind: "stage-file",
          batchId,
          itemId: "draft-item",
          contentBase64: Buffer.from("four").toString("base64"),
        }),
      ),
    ).rejects.toThrow("SOURCE_IMPORT_BYTE_LENGTH_MISMATCH");
    const stageCommand = command({
      kind: "stage-file",
      batchId,
      itemId: "draft-item",
      contentBase64: Buffer.from("hello").toString("base64"),
    });
    const staged = await service.execute(stageCommand);
    expect(
      staged.kind === "succeeded" &&
        staged.result.kind === "batch" &&
        staged.result.batch.items[0]?.uploaded,
    ).toBe(true);
    const revision =
      staged.kind === "succeeded" && staged.result.kind === "batch"
        ? staged.result.batch.revision
        : 0;
    await service.execute(
      command({
        kind: "update-items",
        batchId,
        expectedRevision: revision,
        items: [{ itemId: "draft-item", metadata: metadata("施工方案正文") }],
      }),
    );
    await expect(
      service.execute(
        command({
          kind: "update-items",
          batchId,
          expectedRevision: revision,
          items: [{ itemId: "draft-item", metadata: metadata("过期修订") }],
        }),
      ),
    ).rejects.toMatchObject({ code: "STALE_VERSION" });
    const afterUpdate = await currentBatch(batchId);
    const discarded = await service.execute(
      command({
        kind: "discard-items",
        batchId,
        expectedRevision: afterUpdate.revision,
        itemIds: ["draft-item"],
      }),
    );
    expect(
      discarded.kind === "succeeded" &&
        discarded.result.kind === "batch" &&
        discarded.result.batch.items[0],
    ).toMatchObject({ status: "discarded", uploaded: false });
    const replay = await service.execute(stageCommand);
    expect(replay).toEqual({
      kind: "succeeded",
      result: { kind: "batch", batch: await currentBatch(batchId) },
    });
    await expect(service.read(query({ kind: "batch", batchId }, otherToken))).rejects.toMatchObject(
      { code: "ARTIFACT_ACCESS_DENIED" },
    );
    const listed = await service.read(query({ kind: "list" }));
    expect(listed).toMatchObject({
      kind: "succeeded",
      result: { kind: "batches" },
    });
    const row = await fixture.runtime.db
      .selectFrom("business.source_import_batches")
      .selectAll()
      .where("batch_id", "=", batchId)
      .executeTakeFirstOrThrow();
    const persisted = JSON.stringify(row.state);
    expect(persisted).not.toContain(Buffer.from("hello").toString("base64"));
    expect(persisted).not.toContain(ownerToken);
  });

  it("commits jobs and outbox events atomically, then consumes and processes without re-registration", async () => {
    registerCalls = [];
    parseCalls = [];
    failParseRef = undefined;
    service = makeService().service;
    const batchId = nextId("commit-batch");
    await createAndStage(batchId, [
      { itemId: "item-a", name: "A.txt", content: "alpha" },
      { itemId: "item-b", name: "B.txt", content: "bravo" },
    ]);
    let batch = await currentBatch(batchId);
    await service.execute(
      command({
        kind: "update-items",
        batchId,
        expectedRevision: batch.revision,
        items: batch.items.map((item) => ({
          itemId: item.itemId,
          metadata: metadata("资料-" + item.itemId),
        })),
      }),
    );
    batch = await currentBatch(batchId);
    const commitRequest = command({
      kind: "commit-batch",
      batchId,
      expectedRevision: batch.revision,
      itemIds: batch.items.map((item) => item.itemId),
      parse: true,
    });
    const committed = await service.execute(commitRequest);
    const jobs = await fixture.runtime.db
      .selectFrom("business.source_import_jobs")
      .selectAll()
      .where("batch_id", "=", batchId)
      .orderBy("job_id")
      .execute();
    expect(jobs.map((job) => job.status)).toEqual(["queued", "queued"]);
    const events = await eventsFor(batchId);
    expect(events).toHaveLength(2);
    for (const event of events) {
      const first = await service.consume(event);
      expect(first.replayed).toBe(false);
      const replay = await service.consume(event);
      expect(replay).toMatchObject({
        resultRef: first.resultRef,
        replayed: true,
      });
    }
    expect((await service.runOnce()).succeeded).toBe(1);
    expect((await service.runOnce()).succeeded).toBe(1);
    expect((await service.runOnce()).processed).toBe(0);
    expect(registerCalls).toHaveLength(2);
    expect(parseCalls).toHaveLength(2);
    expect((await currentBatch(batchId)).items.map((item) => item.status)).toEqual([
      "succeeded",
      "succeeded",
    ]);
    expect(await service.execute(commitRequest)).toEqual({
      kind: "succeeded",
      result: { kind: "batch", batch: await currentBatch(batchId) },
    });
    expect(committed.kind).toBe("succeeded");
  });

  it("continues after one parse failure, retries a new attempt, and refuses successful items", async () => {
    registerCalls = [];
    parseCalls = [];
    const badRef: SourceVersionRefV1 = {
      kind: "source-version",
      reference: { entityId: "retry-bad-source", versionId: "1" },
    };
    const goodRef: SourceVersionRefV1 = {
      kind: "source-version",
      reference: { entityId: "retry-good-source", versionId: "1" },
    };
    failParseRef = badRef.reference.entityId;
    const setup = makeService({
      register: async (input) => {
        registerCalls.push({
          fileName: input.fileName,
          idempotencyKey: input.idempotencyKey,
        });
        return input.fileName === "bad.txt" ? badRef : goodRef;
      },
    });
    service = setup.service;
    const batchId = nextId("retry-batch");
    await createAndStage(batchId, [
      { itemId: "bad-item", name: "bad.txt", content: "bad" },
      { itemId: "good-item", name: "good.txt", content: "good" },
    ]);
    let batch = await currentBatch(batchId);
    await service.execute(
      command({
        kind: "update-items",
        batchId,
        expectedRevision: batch.revision,
        items: batch.items.map((item) => ({
          itemId: item.itemId,
          metadata: metadata(item.itemId),
        })),
      }),
    );
    batch = await currentBatch(batchId);
    await service.execute(
      command({
        kind: "commit-batch",
        batchId,
        expectedRevision: batch.revision,
        itemIds: batch.items.map((item) => item.itemId),
        parse: true,
      }),
    );
    for (const event of await eventsFor(batchId)) await service.consume(event);
    await service.runOnce();
    await service.runOnce();
    batch = await currentBatch(batchId);
    expect(batch.items.find((item) => item.itemId === "bad-item")).toMatchObject({
      status: "failed",
      error: { code: "PARSE_FAILED" },
    });
    expect(batch.items.find((item) => item.itemId === "good-item")?.status).toBe("succeeded");
    failParseRef = undefined;
    const registerBefore = registerCalls.filter((call) => call.fileName === "bad.txt").length;
    await service.execute(
      command({
        kind: "retry-items",
        batchId,
        expectedRevision: batch.revision,
        itemIds: ["bad-item"],
      }),
    );
    const retryJob = await fixture.runtime.db
      .selectFrom("business.source_import_jobs")
      .selectAll()
      .where("batch_id", "=", batchId)
      .where("attempt", "=", 2)
      .executeTakeFirstOrThrow();
    const retryEvent = (await eventsFor(batchId)).find(
      (event) => event.payload.jobId === retryJob.job_id,
    );
    expect(retryEvent).toBeDefined();
    await service.consume(retryEvent!);
    expect((await service.runOnce()).succeeded).toBe(1);
    batch = await currentBatch(batchId);
    expect(batch.items.find((item) => item.itemId === "bad-item")?.status).toBe("succeeded");
    expect(registerCalls.filter((call) => call.fileName === "bad.txt")).toHaveLength(
      registerBefore,
    );
    await expect(
      service.execute(
        command({
          kind: "retry-items",
          batchId,
          expectedRevision: batch.revision,
          itemIds: ["good-item"],
        }),
      ),
    ).rejects.toThrow("SOURCE_IMPORT_ITEM_NOT_FAILED");
  });

  it("fails a queued parse when deployment conversion references drifted", async () => {
    registerCalls = [];
    parseCalls = [];
    failParseRef = undefined;
    service = makeService().service;
    const batchId = nextId("drift-batch");
    await createAndStage(batchId, [{ itemId: "drift-item", name: "drift.txt", content: "drift" }]);
    let batch = await currentBatch(batchId);
    await service.execute(
      command({
        kind: "update-items",
        batchId,
        expectedRevision: batch.revision,
        items: [{ itemId: "drift-item", metadata: metadata("配置漂移资料") }],
      }),
    );
    batch = await currentBatch(batchId);
    await service.execute(
      command({
        kind: "commit-batch",
        batchId,
        expectedRevision: batch.revision,
        itemIds: ["drift-item"],
        parse: true,
      }),
    );
    for (const event of await eventsFor(batchId)) await service.consume(event);
    service = makeService({
      conversionRefs: {
        conversionPolicyRef: { entityId: "conversion-policy", versionId: "2" },
        qualityPolicyRef: { entityId: "quality-policy", versionId: "1" },
        converterDeploymentRef: { entityId: "converter-deployment", versionId: "1" },
      },
    }).service;
    expect((await service.runOnce()).failed).toBe(1);
    expect(parseCalls).toHaveLength(0);
    expect((await currentBatch(batchId)).items[0]).toMatchObject({
      status: "failed",
      error: { code: "SOURCE_IMPORT_CONFIGURATION_DRIFT" },
    });
  });

  it("uses one persisted C06 invocation id through authorization and restart verification", async () => {
    registerCalls = [];
    parseCalls = [];
    failParseRef = undefined;
    const stamp = now();
    const admin = await bootstrapInitialSystemAdministrator({
      connection: fixture.postgres.migrator,
      loginName: "source-import-admin",
      displayName: "Source Import Administrator",
      password: "source-import-admin-password",
      accountId: "source-import-admin-account",
      now: () => new Date(stamp),
    });
    expect(admin.kind).toBe("account");
    const adminLogin = await fixture.access.login({
      kind: "login",
      loginAttemptId: "source-import-admin-login",
      loginName: "source-import-admin",
      password: "source-import-admin-password",
    });
    const adminChanged = await fixture.access.changePassword({
      kind: "change-password",
      sessionToken: adminLogin.sessionToken,
      newPassword: "source-import-admin-password-changed",
    });
    const manager = await fixture.access.administerIdentity({
      kind: "create-account",
      commandId: "source-import-create-manager",
      idempotencyKey: "source-import-create-manager",
      expectedVersion: "none",
      authorizationContextRef: adminChanged.systemAdministrationContextRef!,
      loginName: "source-import-manager",
      displayName: "Source Import Manager",
      password: "source-import-manager-password",
    });
    const managerLogin = await fixture.access.login({
      kind: "login",
      loginAttemptId: "source-import-manager-login",
      loginName: "source-import-manager",
      password: "source-import-manager-password",
    });
    const managerChanged = await fixture.access.changePassword({
      kind: "change-password",
      sessionToken: managerLogin.sessionToken,
      newPassword: "source-import-manager-password-changed",
    });
    await fixture.access.administerProject({
      kind: "open-project",
      projectId,
      commandId: "source-import-open-project",
      idempotencyKey: "source-import-open-project",
      expectedVersion: "none",
      authorizationContextRef: adminChanged.systemAdministrationContextRef!,
      initialRiskManagerAccountId: manager.resultRef.entityId,
    });
    const root = await fixture.postgres.adminPool.query<{
      scope_id: string;
      revision_id: string;
    }>(
      "SELECT scope_id, current_revision_id AS revision_id FROM business.access_spatial_scopes WHERE project_id = $1",
      [projectId],
    );
    const accessScopeRef: SpatialScopeRefV1 = {
      kind: "spatial-scope",
      reference: { entityId: root.rows[0]!.scope_id, versionId: root.rows[0]!.revision_id },
    };
    const managerToken = managerChanged.sessionToken;
    const managerId = manager.resultRef.entityId;
    let failRegistration = true;
    const realOptions: SourceImportServiceOptionsV1 = {
      db: fixture.runtime.db,
      transactionUnit: fixture.transactionUnit,
      access: fixture.access,
      artifactStore: fixture.artifactStore,
      conversionRefs: {
        conversionPolicyRef: { entityId: "conversion-policy", versionId: "1" },
        qualityPolicyRef: { entityId: "quality-policy", versionId: "1" },
        converterDeploymentRef: { entityId: "converter-deployment", versionId: "1" },
      },
      register: async (input) => {
        registerCalls.push({ fileName: input.fileName, idempotencyKey: input.idempotencyKey });
        if (failRegistration) {
          const failure = new Error("registration interrupted") as Error & { code: string };
          failure.code = "REGISTER_TEMP_FAILED";
          throw failure;
        }
        return { kind: "source-version", reference: { entityId: "c06-source", versionId: "1" } };
      },
      parse: async () => undefined,
      revise: async () => ({
        kind: "source-version",
        reference: { entityId: "unused", versionId: "1" },
      }),
      authorizeWork: async (input) =>
        (
          await fixture.access.authorizeSourceImportWork({
            projectId: input.projectId,
            batchId: input.batchId,
            itemId: input.itemId,
            jobId: input.jobId,
            invocationId: input.commandId,
            branch: "engineering-data.register-source-delivery",
            requestedSpatialScopeRefs:
              input.metadata.spatialScopeRef === undefined ? [] : [input.metadata.spatialScopeRef],
            requestedSourceVersionRefs:
              input.sourceVersionRef === undefined ? [] : [input.sourceVersionRef],
          })
        ).context,
    };
    service = new SourceImportServiceV1(realOptions);
    const batchId = nextId("c06-batch");
    await createAndStage(
      batchId,
      [{ itemId: "c06-item", name: "c06.txt", content: "c06" }],
      managerToken,
    );
    let batch = await currentBatch(batchId, managerToken);
    await service.execute(
      command(
        {
          kind: "update-items",
          batchId,
          expectedRevision: batch.revision,
          items: [
            {
              itemId: "c06-item",
              metadata: {
                ...metadata("C06 续办资料"),
                spatialScopeRef: accessScopeRef,
              },
            },
          ],
        },
        managerToken,
      ),
    );
    batch = await currentBatch(batchId, managerToken);
    await service.execute(
      command(
        {
          kind: "commit-batch",
          batchId,
          expectedRevision: batch.revision,
          itemIds: ["c06-item"],
          parse: false,
        },
        managerToken,
      ),
    );
    for (const event of await eventsFor(batchId)) await service.consume(event);
    expect((await service.runOnce()).failed).toBe(1);
    failRegistration = false;
    batch = await currentBatch(batchId, managerToken);
    expect(batch.items[0]).toMatchObject({
      status: "failed",
      error: { code: "REGISTER_TEMP_FAILED" },
    });
    await service.execute(
      command(
        {
          kind: "retry-items",
          batchId,
          expectedRevision: batch.revision,
          itemIds: ["c06-item"],
        },
        managerToken,
      ),
    );
    const retryJob = await fixture.runtime.db
      .selectFrom("business.source_import_jobs")
      .selectAll()
      .where("batch_id", "=", batchId)
      .where("attempt", "=", 2)
      .executeTakeFirstOrThrow();
    const retryEvents = (await eventsFor(batchId)).filter(
      (event) => event.payload.jobId === retryJob.job_id,
    );
    expect(retryEvents).toHaveLength(1);
    await service.consume(retryEvents[0]!);
    expect((await service.runOnce()).succeeded).toBe(1);
    const persisted = retryJob.payload as unknown as {
      registerWork: { commandId: string };
    };
    const invocation = await fixture.runtime.db
      .selectFrom("business.authorization_contexts")
      .select(["invocation_id"])
      .where("project_id", "=", projectId)
      .where("actor_id", "=", managerId)
      .where("branch", "=", "engineering-data.register-source-delivery")
      .where("invocation_id", "=", persisted.registerWork.commandId)
      .executeTakeFirst();
    expect(invocation?.invocation_id).toBe(persisted.registerWork.commandId);
  }, 60_000);

  it("rejects a batch above the aggregate byte budget before writing a draft", async () => {
    service = makeService().service;
    const batchId = nextId("oversize-batch");
    await expect(
      service.execute(
        command({
          kind: "create-batch",
          batchId,
          files: Array.from({ length: 11 }, (_, index) => ({
            itemId: "oversize-" + String(index),
            fileName: "oversize-" + String(index) + ".txt",
            mediaType: "text/plain",
            byteLength: 10 * 1024 * 1024,
          })),
        }),
      ),
    ).rejects.toMatchObject({ code: "ARTIFACT_TOO_LARGE" });
    expect(
      await fixture.runtime.db
        .selectFrom("business.source_import_batches")
        .select("batch_id")
        .where("batch_id", "=", batchId)
        .executeTakeFirst(),
    ).toBeUndefined();
  });

  it("retries a failed draft parse and durably starts one automatic analysis", async () => {
    registerCalls = [];
    parseCalls = [];
    failParseRef = undefined;
    const batchId = nextId("draft-queue-batch");
    const bodyRef: ContentArtifactRefV1 = {
      kind: "content-artifact",
      reference: { entityId: "draft-parsed-body", versionId: "b".repeat(64) },
    };
    let parseAttempts = 0;
    const analyses: Array<{ workspaceId: string; itemIds: readonly string[] }> = [];
    let interruptAnalysis = true;
    service = makeService({
      parseDraft: async () => {
        parseAttempts += 1;
        if (parseAttempts === 1) {
          const failure = new Error("draft parse failed") as Error & { code: string };
          failure.code = "DRAFT_PARSE_FAILED";
          throw failure;
        }
        return bodyRef;
      },
      onDraftBatchParsed: async (input) => {
        analyses.push({
          workspaceId: input.workspaceId,
          itemIds: input.batch.items.map((item) => item.itemId),
        });
        if (interruptAnalysis) {
          interruptAnalysis = false;
          throw new Error("analysis interrupted");
        }
        return {
          kind: "source-ingestion-workspace" as const,
          reference: { entityId: input.workspaceId, versionId: "1" },
        };
      },
    }).service;
    await createAndStage(batchId, [{ itemId: "draft-item", name: "draft.txt", content: "draft" }]);
    for (const event of await eventsFor(batchId)) await service.consume(event);
    expect((await service.runOnce()).failed).toBe(1);
    let batch = await currentBatch(batchId);
    expect(batch.items[0]).toMatchObject({
      status: "draft",
      parseStatus: "failed",
      error: { code: "DRAFT_PARSE_FAILED" },
    });
    expect(analyses).toHaveLength(0);
    const draft = await service.getDraft(projectId, "owner-a", batchId, "draft-item");
    expect(draft.item.parseStatus).toBe("failed");
    expect(draft.sourceArtifactRef.kind).toBe("content-artifact");
    await expect(
      service.getDraft(projectId, "owner-b", batchId, "draft-item"),
    ).rejects.toMatchObject({ code: "ARTIFACT_ACCESS_DENIED" });
    await service.execute(
      command({
        kind: "retry-items",
        batchId,
        expectedRevision: batch.revision,
        itemIds: ["draft-item"],
      }),
    );
    const retryJob = await fixture.runtime.db
      .selectFrom("business.source_import_jobs")
      .selectAll()
      .where("batch_id", "=", batchId)
      .orderBy("attempt", "desc")
      .executeTakeFirstOrThrow();
    const retryEvent = (await eventsFor(batchId)).find(
      (event) => event.payload.jobId === retryJob.job_id,
    );
    expect(retryEvent).toBeDefined();
    await service.consume(retryEvent!);
    expect((await service.runOnce()).succeeded).toBe(1);
    batch = await currentBatch(batchId);
    expect(batch.items[0]).toMatchObject({
      status: "draft",
      parseStatus: "succeeded",
      parsedBodyRef: bodyRef,
    });
    expect(batch.items[0]?.ingestionRef).toBeUndefined();
    expect(analyses).toHaveLength(1);
    const workspaceId = analyses[0]!.workspaceId;
    service = makeService({
      parseDraft: async () => bodyRef,
      onDraftBatchParsed: async (input) => {
        analyses.push({
          workspaceId: input.workspaceId,
          itemIds: input.batch.items.map((item) => item.itemId),
        });
        return {
          kind: "source-ingestion-workspace" as const,
          reference: { entityId: input.workspaceId, versionId: "1" },
        };
      },
    }).service;
    await service.runOnce();
    batch = await currentBatch(batchId);
    expect(analyses).toHaveLength(2);
    expect(analyses[1]?.workspaceId).toBe(workspaceId);
    expect(batch.items[0]?.ingestionRef).toEqual({
      kind: "source-ingestion-workspace",
      reference: { entityId: workspaceId, versionId: "1" },
    });
    const stored = await fixture.runtime.db
      .selectFrom("business.source_import_batches")
      .selectAll()
      .where("batch_id", "=", batchId)
      .executeTakeFirstOrThrow();
    const marker = (stored.state as unknown as InternalBatchStateV1).private.draftAutoAnalysis;
    expect(marker?.status).toBe("completed");
    expect(marker?.workspaceId).toBe(workspaceId);
    service = makeService({
      parseDraft: async () => bodyRef,
      onDraftBatchParsed: async (input) => {
        analyses.push({
          workspaceId: input.workspaceId,
          itemIds: input.batch.items.map((item) => item.itemId),
        });
        return undefined;
      },
    }).service;
    await service.runOnce();
    expect(analyses).toHaveLength(2);
  });

  it("binds a completed draft body on formal commit without parsing the draft again", async () => {
    registerCalls = [];
    parseCalls = [];
    const batchId = nextId("reuse-draft-batch");
    const bodyRef: ContentArtifactRefV1 = {
      kind: "content-artifact",
      reference: { entityId: "reuse-draft-body", versionId: "a".repeat(64) },
    };
    let draftParses = 0;
    const formalParses: Parameters<SourceImportServiceOptionsV1["parse"]>[0][] = [];
    service = makeService({
      parseDraft: async () => {
        draftParses++;
        return bodyRef;
      },
      parse: async (input) => {
        formalParses.push(input);
      },
    }).service;
    await createAndStage(batchId, [{ itemId: "reuse-item", name: "reuse.txt", content: "draft" }]);
    for (const event of await eventsFor(batchId)) await service.consume(event);
    expect((await service.runOnce()).succeeded).toBe(1);
    const draft = await currentBatch(batchId);
    expect(draft.items[0]?.parsedBodyRef).toEqual(bodyRef);
    await service.execute(
      command({
        kind: "update-items",
        batchId,
        expectedRevision: draft.revision,
        items: [{ itemId: "reuse-item", metadata: metadata("复用草稿") }],
      }),
    );
    const ready = await currentBatch(batchId);
    const commit = command({
      kind: "commit-batch",
      batchId,
      expectedRevision: ready.revision,
      itemIds: ["reuse-item"],
      parse: true,
    });
    await service.execute(commit);
    for (const event of await eventsFor(batchId)) await service.consume(event);
    expect((await service.runOnce()).succeeded).toBe(1);
    const registered = await currentBatch(batchId);
    expect(formalParses).toHaveLength(1);
    expect(formalParses[0]).toMatchObject({
      parsedBodyRef: bodyRef,
      sourceVersionRef: registered.items[0]?.sourceVersionRef,
    });
    await service.execute(commit);
    await service.runOnce();
    expect(draftParses).toBe(1);
    expect(registerCalls).toHaveLength(1);
    expect(formalParses).toHaveLength(1);
  });

  it("refuses a formal commit while the draft parse is still running", async () => {
    registerCalls = [];
    parseCalls = [];
    const batchId = nextId("draft-commit-batch");
    const bodyRef: ContentArtifactRefV1 = {
      kind: "content-artifact",
      reference: { entityId: "draft-commit-body", versionId: "c".repeat(64) },
    };
    let entered: (() => void) | undefined;
    let release: ((ref: ContentArtifactRefV1) => void) | undefined;
    const enteredPromise = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const bodyPromise = new Promise<ContentArtifactRefV1>((resolve) => {
      release = resolve;
    });
    service = makeService({
      parseDraft: async () => {
        entered?.();
        return bodyPromise;
      },
    }).service;
    await createAndStage(batchId, [{ itemId: "draft-item", name: "draft.txt", content: "draft" }]);
    const batch = await currentBatch(batchId);
    await service.execute(
      command({
        kind: "update-items",
        batchId,
        expectedRevision: batch.revision,
        items: [{ itemId: "draft-item", metadata: metadata("草稿正文") }],
      }),
    );
    for (const event of await eventsFor(batchId)) await service.consume(event);
    const running = service.runOnce();
    await enteredPromise;
    const active = await currentBatch(batchId);
    expect(active.items[0]?.parseStatus).toBe("running");
    await expect(
      service.execute(
        command({
          kind: "commit-batch",
          batchId,
          expectedRevision: active.revision,
          itemIds: ["draft-item"],
          parse: true,
        }),
      ),
    ).rejects.toThrow("SOURCE_IMPORT_DRAFT_PARSE_ACTIVE");
    release?.(bodyRef);
    await running;
    expect((await currentBatch(batchId)).items[0]).toMatchObject({
      parseStatus: "succeeded",
    });
  });

  it("keeps an expired draft parse lease from overwriting the current worker state", async () => {
    registerCalls = [];
    parseCalls = [];
    const batchId = nextId("draft-lease-batch");
    const bodyA: ContentArtifactRefV1 = {
      kind: "content-artifact",
      reference: { entityId: "draft-body-a", versionId: "a".repeat(64) },
    };
    const bodyB: ContentArtifactRefV1 = {
      kind: "content-artifact",
      reference: { entityId: "draft-body-b", versionId: "b".repeat(64) },
    };
    let entered: (() => void) | undefined;
    let release: ((ref: ContentArtifactRefV1) => void) | undefined;
    const enteredPromise = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const bodyPromise = new Promise<ContentArtifactRefV1>((resolve) => {
      release = resolve;
    });
    const workerA = makeService({
      parseDraft: async () => {
        entered?.();
        return bodyPromise;
      },
    }).service;
    const workerB = makeService({ parseDraft: async () => bodyB }).service;
    service = workerA;
    await createAndStage(batchId, [{ itemId: "draft-item", name: "draft.txt", content: "draft" }]);
    for (const event of await eventsFor(batchId)) await workerA.consume(event);
    const stale = workerA.runOnce();
    await enteredPromise;
    await fixture.runtime.db
      .updateTable("business.source_import_jobs")
      .set({ lease_until: new Date(Date.now() - 1000) })
      .where("batch_id", "=", batchId)
      .execute();
    expect((await workerB.runOnce()).succeeded).toBe(1);
    release?.(bodyA);
    await stale;
    const draft = await workerA.getDraft(projectId, "owner-a", batchId, "draft-item");
    expect(draft.item.parsedBodyRef).toEqual(bodyB);
    const job = await fixture.runtime.db
      .selectFrom("business.source_import_jobs")
      .selectAll()
      .where("batch_id", "=", batchId)
      .executeTakeFirstOrThrow();
    expect(job.status).toBe("succeeded");
    expect((job.payload as unknown as { parsedBodyRef?: unknown }).parsedBodyRef).toEqual(bodyB);
  });
});
