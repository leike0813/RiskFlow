import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  SourceImportBatchV1Schema,
  SourceIngestionCommandV1Schema,
  SourceIngestionQueryV1Schema,
  type SourceIngestionCommandV1,
  type SourceIngestionPlanV1,
  type SourceIngestionQueryV1,
  type SourceIngestionResultV1,
  type SourceWorkspaceMetadataV1,
} from "@riskflow/contracts/engineering-workspace";
import {
  AuthorizationContextV2Schema,
  type AgentTaskRefV1,
  type AuthorizationContextV2,
  type ContentArtifactRefV1,
  type SpatialScopeRefV1,
} from "@riskflow/contracts/ports";
import type { ActionV1 } from "@riskflow/contracts/vocabulary";
import { AuthorizationDecisionV1Schema } from "@riskflow/core/access";
import { ArtifactPutCommandV1Schema } from "@riskflow/core/artifacts";
import { SourceIngestionDraftBodyV1Schema } from "@riskflow/core/engineering-data/source-ingestion";
import { SourceIngestionPolicyV1Schema } from "@riskflow/core/engineering-data/source-ingestion";
import {
  buildCompletedAgentTaskResult,
  type AgentTaskSnapshotV1,
} from "@riskflow/core/agent-runtime";
import type { PostgresLocalIdentityAccess } from "../../../src/auth/postgres-local-identity-access.js";
import type { StructuredDocumentConversionAdapter } from "../../../src/engineering-data/document-conversion/structured-document-converter.js";
import { SourceIngestionServiceV1 } from "../../../src/engineering-data/source-ingestion/service.js";
import {
  startEngineeringContextSourceFixture,
  type EngineeringContextSourcePostgresFixture,
} from "../context-source/fixture.js";

const projectId = "ingestion-project";
const otherProjectId = "ingestion-other-project";
const at = "2030-01-01T00:00:00.000Z";
const scopeRef: SpatialScopeRefV1 = {
  kind: "spatial-scope",
  reference: { entityId: "ingestion-scope", versionId: "1" },
};
const projectRevisionRef = {
  kind: "project-revision" as const,
  reference: { entityId: projectId, versionId: "1" },
};
const json = (value: unknown): never => value as never;
const policy = SourceIngestionPolicyV1Schema.parse(
  JSON.parse(
    readFileSync(
      new URL("../../../../../deployment/source-ingestion-policy.example.json", import.meta.url),
      "utf8",
    ),
  ),
);

const buildAuthorization = (
  actorId: string,
  actions: readonly ActionV1[],
  project = projectId,
): AuthorizationContextV2 =>
  AuthorizationContextV2Schema.parse({
    schemaVersion: "2",
    authorizationContextRef: {
      kind: "authorization-context",
      reference: { entityId: `auth-${actorId}-${project}`, versionId: "1" },
    },
    actorId,
    projectId: project,
    grantedActions: [...actions],
    spatialScopeRefs: [scopeRef],
    sourceAccessGrantRefs: [],
    authorizationPolicyRef: { entityId: "access-policy", versionId: "v1" },
    decidedAt: at,
    invocation: { kind: "human" },
  });

const ownerAuthorization = () =>
  buildAuthorization("owner-a", ["read-project-business-facts", "register-source-and-monitoring"]);

interface SessionProfileV1 {
  readonly actorId: string;
  readonly capabilities: readonly ActionV1[];
  readonly redacted: boolean;
}

const sessions = new Map<string, SessionProfileV1>([
  [
    "owner-token",
    {
      actorId: "owner-a",
      capabilities: ["read-project-business-facts", "register-source-and-monitoring"],
      redacted: false,
    },
  ],
  [
    "other-token",
    { actorId: "owner-b", capabilities: ["read-project-business-facts"], redacted: false },
  ],
  [
    "revoked-token",
    { actorId: "owner-a", capabilities: ["read-project-business-facts"], redacted: true },
  ],
]);

const decision = (profile: SessionProfileV1, action: ActionV1) => {
  const context = buildAuthorization(
    profile.actorId,
    profile.capabilities.includes(action) ? profile.capabilities : [action],
  );
  return AuthorizationDecisionV1Schema.parse({
    context,
    contextRef: context.authorizationContextRef,
    redacted: profile.redacted,
  });
};

const access = {
  authorize: async (request: {
    readonly branch: string;
    readonly invocation: { readonly kind: string; readonly sessionToken?: string };
  }) => {
    const profile = sessions.get(request.invocation.sessionToken ?? "");
    if (profile === undefined) throw new Error("unknown session");
    return decision(
      profile,
      request.branch === "engineering-data.source-catalog"
        ? "read-project-business-facts"
        : "register-source-and-monitoring",
    );
  },
  authorizeBusinessAction: async (request: {
    readonly actorId: string;
    readonly actions: readonly ActionV1[];
  }) => {
    const profile =
      [...sessions.values()].find((candidate) => candidate.actorId === request.actorId) ??
      sessions.get("owner-token")!;
    return decision(profile, "read-project-business-facts");
  },
} as unknown as PostgresLocalIdentityAccess;

const draftMetadata: SourceWorkspaceMetadataV1 = {
  name: "监测记录.txt",
  category: "engineering-document",
  documentType: "监测原始记录",
  sourceOrganization: "甲方",
  formedAt: at,
  occurredAt: at,
  projectRevisionRef,
  spatialScopeRef: scopeRef,
};

const cellBlock = (tableId: string, row: number, column: number, text: string) => ({
  blockId: `cell-${tableId}-${row}-${column}`,
  kind: "cell" as const,
  text,
  headingPath: [],
  tableId,
  sheet: "sheet-1",
  row,
  column,
  locator: {
    kind: "table" as const,
    sheet: "sheet-1",
    table: tableId,
    rowRange: { start: row, end: row },
    columnRange: { start: column, end: column },
  },
});

const paragraphBlock = (blockId: string, text: string) => ({
  blockId,
  kind: "paragraph" as const,
  text,
  headingPath: [],
  locator: { kind: "document" as const, pageNumber: 1, headingPath: ["正文"] },
});

const draftBlocks = [
  cellBlock("table-1", 1, 1, "测点"),
  cellBlock("table-1", 1, 2, "日期"),
  cellBlock("table-1", 1, 3, "时刻"),
  cellBlock("table-1", 1, 4, "沉降(mm)"),
  cellBlock("table-1", 2, 1, "P1"),
  cellBlock("table-1", 2, 2, "2026-02-28"),
  cellBlock("table-1", 2, 3, "08:30:00"),
  cellBlock("table-1", 2, 4, "1O.5"),
  paragraphBlock("correction-source", "10.5"),
];

const cell = (
  sourceKey: string,
  tableId: string,
  row: number,
  column: number,
  range?: { readonly start: number; readonly end: number },
) => ({
  kind: "cell" as const,
  sourceKey,
  tableId,
  row,
  column,
  ...(range === undefined ? {} : { range }),
});

const textLocation = (sourceKey: string, blockId: string, start: number, end: number) => ({
  kind: "text" as const,
  sourceKey,
  blockId,
  range: { start, end },
});

const plan: SourceIngestionPlanV1 = {
  schemaVersion: "1",
  documents: [
    {
      sourceKey: "1",
      documentType: "monitoring-observations",
      evidence: [cell("1", "table-1", 1, 1)],
    },
  ],
  tables: [
    {
      sourceKey: "1",
      tableId: "table-1",
      headerRows: [1],
      dataRows: { start: 2, end: 2 },
      layout: "long",
      columns: [
        { column: 1, semantic: "point-id" },
        { column: 2, semantic: "date" },
        { column: 3, semantic: "time" },
        { column: 4, semantic: "value" },
      ],
      unitSource: cell("1", "table-1", 1, 4, { start: 3, end: 5 }),
      timezone: "+08:00",
      dateOrder: "ymd",
      availableAt: "2026-03-02T00:00:00+08:00",
    },
  ],
  issues: [],
  corrections: [
    {
      id: "correction-value",
      target: cell("1", "table-1", 2, 4),
      originalValue: "1O.5",
      replacement: textLocation("1", "correction-source", 0, 4),
      reason: "扫描件把小数点识别成了字母。",
    },
  ],
};

const review = {
  plan,
  decisions: [{ correctionId: "correction-value", decision: "accept" as const }],
  metadata: [{ sourceKey: "1", metadata: draftMetadata }],
  excludedPointIds: [],
};

const workspaceOf = (result: SourceIngestionResultV1) => {
  if (result.result.kind !== "workspace") throw new Error("workspace result expected");
  return result.result.workspace;
};
const previewOf = (result: SourceIngestionResultV1) => {
  if (result.result.kind !== "preview") throw new Error("preview result expected");
  return result.result;
};
const sliceOf = (result: SourceIngestionResultV1) => {
  if (result.result.kind !== "source-slice") throw new Error("source-slice result expected");
  return result.result;
};
describe("SourceIngestionServiceV1 PostgreSQL workspace", () => {
  let fixture: EngineeringContextSourcePostgresFixture;
  let service: SourceIngestionServiceV1;
  let sequence = 0;
  const confirmedDrafts: Array<{ readonly sourceKey: string; readonly commandId: string }> = [];

  const nextId = (prefix: string) => prefix + "-" + String(++sequence);

  const frozenInputRefOf = async (workspaceId: string) =>
    (
      await fixture.runtime.db
        .selectFrom("business.source_ingestion_workspaces")
        .select("input_artifact_ref")
        .where("workspace_id", "=", workspaceId)
        .executeTakeFirstOrThrow()
    ).input_artifact_ref;

  const command = (
    payload: SourceIngestionCommandV1["payload"],
    commandId = nextId("ingestion-command"),
  ) =>
    SourceIngestionCommandV1Schema.parse({
      schemaVersion: "1",
      commandId,
      idempotencyKey: commandId,
      issuedAt: at,
      payload,
    });

  const query = (payload: SourceIngestionQueryV1["payload"], sessionToken = "owner-token") => ({
    ...SourceIngestionQueryV1Schema.parse({
      queryId: nextId("ingestion-query"),
      requestedAt: at,
      payload,
    }),
    projectId,
    sessionToken,
  });

  const putArtifact = async (
    artifactId: string,
    content: string,
    purposeCode: string,
    actorId = "owner-a",
  ): Promise<ContentArtifactRefV1> => {
    const result = await fixture.artifactStore.put(
      ArtifactPutCommandV1Schema.parse({
        schemaVersion: "1",
        commandId: artifactId + "-put",
        idempotencyKey: artifactId + "-put",
        projectId,
        actorId,
        issuedAt: at,
        authorization: buildAuthorization(actorId, [
          "read-project-business-facts",
          "register-source-and-monitoring",
        ]),
        requiredAction: "register-source-and-monitoring",
        artifactId,
        artifactKind: "content",
        purposeCode,
        mediaType: "application/json",
        parentArtifactRefs: [],
        evidenceReferences: [],
        additionalSpatialScopeRefs: [],
        additionalSourceAccessGrantRefs: [],
      }),
      (async function* () {
        yield Buffer.from(content, "utf8");
      })(),
    );
    return result.artifactRef;
  };

  /** 登记一份已解析成功的草稿资料，返回冻结引用所需的批次与正文工件。 */
  const seedDraft = async (options: {
    readonly batchId: string;
    readonly itemId: string;
    readonly ownerId?: string;
    readonly project?: string;
  }) => {
    const originalRef = await putArtifact(
      options.batchId + "-original",
      "原始监测记录",
      "engineering-data.register-source-delivery",
      options.ownerId ?? "owner-a",
    );
    const body = SourceIngestionDraftBodyV1Schema.parse({
      schemaVersion: "1",
      projectId: options.project ?? projectId,
      batchId: options.batchId,
      itemId: options.itemId,
      sourceArtifactRef: originalRef,
      conversionPolicyRef: { entityId: "conversion-policy", versionId: "1" },
      qualityPolicyRef: { entityId: "quality-policy", versionId: "1" },
      converterDeploymentRef: { entityId: "converter-deployment", versionId: "1" },
      parsedBody: {
        schemaVersion: "1",
        inputKind: "text-plain",
        mediaType: "text/plain",
        blocks: draftBlocks,
        inputBytes: 42,
      },
      additionalParentArtifactRefs: [],
      diagnostic: null,
    });
    const bodyRef = await putArtifact(
      options.batchId + "-body",
      JSON.stringify(body),
      "source-ingestion.draft-body",
      options.ownerId ?? "owner-a",
    );
    const batch = SourceImportBatchV1Schema.parse({
      batchId: options.batchId,
      revision: 1,
      createdAt: at,
      updatedAt: at,
      items: [
        {
          itemId: options.itemId,
          fileName: "监测记录.txt",
          mediaType: "text/plain",
          byteLength: 42,
          metadata: draftMetadata,
          status: "draft",
          uploaded: true,
          parseStatus: "succeeded",
          parsedBodyRef: bodyRef,
        },
      ],
    });
    await fixture.runtime.db
      .insertInto("business.source_import_batches")
      .values({
        batch_id: options.batchId,
        project_id: options.project ?? projectId,
        owner_id: options.ownerId ?? "owner-a",
        state: json({ batch, private: { artifactRefs: { [options.itemId]: originalRef } } }),
        revision: 1,
        created_at: at,
        updated_at: at,
      })
      .execute();
    return {
      batch,
      bodyRef,
      body,
      reference: {
        kind: "draft-item" as const,
        batchId: options.batchId,
        itemId: options.itemId,
        parsedBodyRef: bodyRef,
      },
    };
  };

  const makeService = (
    overrides: Partial<ConstructorParameters<typeof SourceIngestionServiceV1>[0]> = {},
  ) => {
    const results = new Map<string, ReturnType<typeof buildCompletedAgentTaskResult>>();
    return new SourceIngestionServiceV1({
      db: fixture.runtime.db,
      transactionUnit: fixture.transactionUnit,
      artifactStore: fixture.artifactStore,
      access,
      source: fixture.registry,
      converter: {} as unknown as StructuredDocumentConversionAdapter,
      readManifest: fixture.artifactRegistry.readManifest.bind(fixture.artifactRegistry),
      policy,
      // 合成 Agent 完成证据仅用于事务测试；真实模型验收另行执行。
      startTask: async ({ workspaceId }) => {
        const artifact = await putArtifact(
          workspaceId + "-agent-plan",
          JSON.stringify({
            kind: "source-ingestion-plan",
            plan,
          }),
          "source-ingestion-plan",
        );
        const taskRef: AgentTaskRefV1 = {
          kind: "agent-task",
          reference: { entityId: workspaceId + "-task", versionId: "1" },
          taskType: "source-ingestion",
          triggerMode: "embedded",
          modelDeploymentRef: policy.budgetPolicy.modelDeploymentRef,
          promptTemplateRef: policy.budgetPolicy.promptTemplateRef,
          toolPolicyRef: policy.toolPolicyRef,
          budgetPolicyRef: policy.budgetPolicy.policyRef,
          incrementSchemaRef: policy.incrementSchemaRef,
          validationPolicyRef: policy.validationPolicyRef,
        };
        await fixture.runtime.db
          .updateTable("business.source_ingestion_workspaces")
          .set({ plan_artifact_ref: json(artifact) })
          .where("workspace_id", "=", workspaceId)
          .execute();
        results.set(taskRef.reference.entityId, buildCompletedAgentTaskResult(taskRef, artifact));
        return taskRef;
      },
      readTask: async (taskRef) => ({
        status: "completed",
        resultRef: results.get(taskRef.reference.entityId),
      }),
      confirmDraft: async ({ source, commandId }) => {
        confirmedDrafts.push({ sourceKey: source.sourceKey, commandId });
        return {
          sourceVersionRef: {
            kind: "source-version",
            reference: { entityId: `source-version-${source.sourceKey}`, versionId: "1" },
          },
          conversionRef: {
            kind: "structured-document-conversion",
            reference: { entityId: `source-parse-${source.sourceKey}`, versionId: "1" },
          },
        };
      },
      ...overrides,
    });
  };

  beforeAll(async () => {
    fixture = await startEngineeringContextSourceFixture({ now: () => new Date(at) });
    service = makeService();
  }, 240_000);

  afterAll(async () => {
    await fixture?.close();
  }, 60_000);

  it("无模型配置时草稿仍可分析并读取来源切片", async () => {
    const service = makeService({ policy: undefined, startTask: undefined });
    const draft = await seedDraft({ batchId: nextId("draft-batch"), itemId: "draft-item" });
    const workspaceId = nextId("workspace");
    const workspace = workspaceOf(
      await service.executeAuthorized(
        command({
          kind: "analyze",
          workspaceId,
          sources: [draft.reference],
          relatedSources: [],
        }),
        ownerAuthorization(),
      ),
    );
    expect(workspace.status).toBe("configuration-missing");
    expect(workspace.agentTaskRef).toBeUndefined();
    expect(workspace.sources).toHaveLength(1);
    expect(workspace.sources[0]).toMatchObject({
      sourceKey: "1",
      fileName: "监测记录.txt",
      reference: { kind: "draft-item", batchId: draft.batch.batchId },
    });

    const slice = sliceOf(
      await service.read(
        query({ kind: "source-slice", workspaceId, sourceKey: "1", tableId: "table-1" }),
      ),
    );
    expect(slice.sourceKey).toBe("1");
    expect(slice.tables).toEqual([{ tableId: "table-1", rowCount: 2, columnCount: 4 }]);
    expect(slice.cells).toContainEqual({ row: 2, column: 4, text: "1O.5" });
    expect(slice.cells).toContainEqual({ row: 2, column: 2, text: "2026-02-28" });
    await expect(
      service.executeAuthorized(
        command({
          kind: "save-review",
          workspaceId,
          expectedRevision: workspace.revision,
          review,
        }),
        ownerAuthorization(),
      ),
    ).rejects.toMatchObject({
      code: "ARTIFACT_INPUT_INVALID",
      stage: "source-ingestion.agent-not-completed",
    });
  });

  it("草稿重解析后既有工作区仍读取原正文，新分析不能冒用旧引用", async () => {
    const isolated = makeService({ policy: undefined, startTask: undefined });
    const draft = await seedDraft({ batchId: nextId("reparse-draft"), itemId: "item" });
    const workspaceId = nextId("frozen-workspace");
    await isolated.executeAuthorized(
      command({
        kind: "analyze",
        workspaceId,
        sources: [draft.reference],
        relatedSources: [],
      }),
      ownerAuthorization(),
    );
    const nextBody = SourceIngestionDraftBodyV1Schema.parse({
      ...draft.body,
      parsedBody: {
        ...draft.body.parsedBody,
        blocks: draft.body.parsedBody.blocks.map((block) =>
          block.blockId === "cell-table-1-2-4" ? { ...block, text: "99.9" } : block,
        ),
      },
    });
    const newBodyRef = await putArtifact(
      nextId("new-parse"),
      JSON.stringify(nextBody),
      "source-ingestion.draft-body",
    );
    const stored = await fixture.runtime.db
      .selectFrom("business.source_import_batches")
      .select("state")
      .where("batch_id", "=", draft.batch.batchId)
      .executeTakeFirstOrThrow();
    const state = stored.state as unknown as { batch: unknown; private: unknown };
    await fixture.runtime.db
      .updateTable("business.source_import_batches")
      .set({
        revision: 2,
        state: json({
          batch: {
            ...draft.batch,
            revision: 2,
            items: draft.batch.items.map((item) => ({ ...item, parsedBodyRef: newBodyRef })),
          },
          private: state.private,
        }),
      })
      .where("batch_id", "=", draft.batch.batchId)
      .execute();
    const slice = sliceOf(
      await isolated.read(
        query({ kind: "source-slice", workspaceId, sourceKey: "1", tableId: "table-1" }),
      ),
    );
    expect(slice.cells.some((cell) => cell.text === "1O.5")).toBe(true);
    await expect(
      isolated.executeAuthorized(
        command({
          kind: "analyze",
          workspaceId: nextId("stale-workspace"),
          sources: [draft.reference],
          relatedSources: [],
        }),
        ownerAuthorization(),
      ),
    ).rejects.toMatchObject({ code: "ARTIFACT_ACCESS_DENIED" });
    const newerWorkspace = nextId("newer-workspace");
    await isolated.executeAuthorized(
      command({
        kind: "analyze",
        workspaceId: newerWorkspace,
        sources: [{ ...draft.reference, parsedBodyRef: newBodyRef }],
        relatedSources: [],
      }),
      ownerAuthorization(),
    );
    const newer = sliceOf(
      await isolated.read(
        query({
          kind: "source-slice",
          workspaceId: newerWorkspace,
          sourceKey: "1",
          tableId: "table-1",
        }),
      ),
    );
    expect(newer.cells.some((cell) => cell.text === "99.9")).toBe(true);
  });

  it.each(["running", "terminal-failure"])("Agent 为 %s 时不能保存或确认方案", async (status) => {
    const unfinished = makeService({ readTask: async () => ({ status }) });
    const draft = await seedDraft({ batchId: nextId("unfinished-batch"), itemId: "item" });
    const workspaceId = nextId("unfinished-workspace");
    await unfinished.executeAuthorized(
      command({ kind: "analyze", workspaceId, sources: [draft.reference], relatedSources: [] }),
      ownerAuthorization(),
    );
    for (const payload of [
      { kind: "save-review" as const, workspaceId, expectedRevision: 1, review },
      { kind: "confirm" as const, workspaceId, expectedRevision: 1 },
    ]) {
      await expect(
        unfinished.executeAuthorized(command(payload), ownerAuthorization()),
      ).rejects.toMatchObject({
        code: "ARTIFACT_INPUT_INVALID",
        stage: "source-ingestion.agent-not-completed",
      });
    }
  });

  it("未经已完成工具观察的候选不能成为正式方案", async () => {
    const draft = await seedDraft({ batchId: nextId("observation-batch"), itemId: "item" });
    const workspaceId = nextId("observation-workspace");
    const workspace = workspaceOf(
      await service.executeAuthorized(
        command({ kind: "analyze", workspaceId, sources: [draft.reference], relatedSources: [] }),
        ownerAuthorization(),
      ),
    );
    const task = {
      envelope: {
        agentTaskRef: workspace.agentTaskRef,
        projectId,
        actorId: "owner-a",
        parentRunRef: {
          kind: "workflow-run",
          reference: { entityId: workspaceId, versionId: "1" },
        },
        frozenInputRef: await frozenInputRefOf(workspaceId),
        authorization: ownerAuthorization(),
        createdAt: at,
      },
      budgetPolicy: policy.budgetPolicy,
    } as unknown as AgentTaskSnapshotV1;
    const validation = await service
      .createTaskDefinition(policy)
      .validateCandidate({ kind: "source-ingestion-plan", plan }, task);
    expect(validation.disposition).toBe("rejected");
    expect(validation.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ reasonCode: "source-not-observed" }),
        expect.objectContaining({ reasonCode: "table-not-observed" }),
      ]),
    );
  });

  it("草稿原件引用被替换后拒绝读取原正文", async () => {
    const draft = await seedDraft({ batchId: nextId("original-batch"), itemId: "item" });
    const workspaceId = nextId("original-workspace");
    await service.executeAuthorized(
      command({ kind: "analyze", workspaceId, sources: [draft.reference], relatedSources: [] }),
      ownerAuthorization(),
    );
    const other = await putArtifact(
      nextId("other-original"),
      "其它原件",
      "engineering-data.register-source-delivery",
    );
    await fixture.runtime.db
      .updateTable("business.source_import_batches")
      .set({ state: json({ batch: draft.batch, private: { artifactRefs: { item: other } } }) })
      .where("batch_id", "=", draft.batch.batchId)
      .execute();
    await expect(
      service.read(query({ kind: "source-slice", workspaceId, sourceKey: "1" })),
    ).rejects.toMatchObject({ code: "ARTIFACT_ACCESS_DENIED" });
  });

  it("草稿解析结果被替换后拒绝继续整理", async () => {
    const draft = await seedDraft({ batchId: nextId("draft-batch"), itemId: "draft-item" });
    const workspaceId = nextId("workspace");
    await service.executeAuthorized(
      command({ kind: "analyze", workspaceId, sources: [draft.reference], relatedSources: [] }),
      ownerAuthorization(),
    );
    const replacement = await seedDraft({
      batchId: nextId("draft-batch"),
      itemId: "draft-item",
    });
    await fixture.runtime.db
      .updateTable("business.source_import_batches")
      .set({
        state: json({
          batch: {
            ...draft.batch,
            items: [{ ...draft.batch.items[0], parsedBodyRef: replacement.bodyRef }],
          },
          private: { artifactRefs: {} },
        }),
      })
      .where("batch_id", "=", draft.batch.batchId)
      .execute();
    await expect(
      service.executeAuthorized(
        command({ kind: "save-review", workspaceId, expectedRevision: 1, review }),
        ownerAuthorization(),
      ),
    ).rejects.toMatchObject({ code: "ARTIFACT_ACCESS_DENIED" });
  });

  it("保存方案、预览与确认保留原始值与更正证据，重复确认与陈旧修订被拒绝", async () => {
    const draftsBefore = confirmedDrafts.length;
    const draft = await seedDraft({ batchId: nextId("draft-batch"), itemId: "draft-item" });
    const workspaceId = nextId("workspace");
    const analyzed = workspaceOf(
      await service.executeAuthorized(
        command({ kind: "analyze", workspaceId, sources: [draft.reference], relatedSources: [] }),
        ownerAuthorization(),
      ),
    );
    const frozenInputRef = await frozenInputRefOf(workspaceId);
    const saved = workspaceOf(
      await service.executeAuthorized(
        command({
          kind: "save-review",
          workspaceId,
          expectedRevision: analyzed.revision,
          review,
        }),
        ownerAuthorization(),
      ),
    );
    expect(saved.revision).toBe(analyzed.revision + 1);
    expect(saved.status).toBe("review");
    expect(await frozenInputRefOf(workspaceId)).toEqual(frozenInputRef);
    expect(saved.review?.decisions).toEqual([
      { correctionId: "correction-value", decision: "accept" },
    ]);

    const preview = previewOf(await service.read(query({ kind: "preview", workspaceId })));
    expect(preview.valid).toBe(true);
    expect(preview.rows).toHaveLength(1);
    expect(preview.rows[0]).toMatchObject({
      pointId: "P1",
      value: 10.5,
      unit: "mm",
      sampledAt: "2026-02-28T00:30:00.000Z",
      original: { value: "1O.5", unit: "mm", observedAt: "2026-02-28 08:30:00" },
      correctionIds: ["correction-value"],
    });
    expect(preview.rows[0]?.origins).toContainEqual(cell("1", "table-1", 2, 4));
    expect(preview.rows[0]?.origins).toContainEqual(textLocation("1", "correction-source", 0, 4));

    const confirmCommand = command({
      kind: "confirm",
      workspaceId,
      expectedRevision: saved.revision,
    });
    const confirmed = workspaceOf(
      await service.executeAuthorized(confirmCommand, ownerAuthorization()),
    );
    expect(confirmed.status).toBe("confirmed");
    expect(confirmed.revision).toBe(saved.revision + 1);
    expect(confirmed.preparedArtifactRef).toBeDefined();
    expect(confirmedDrafts).toHaveLength(draftsBefore + 1);
    expect(await frozenInputRefOf(workspaceId)).toEqual(frozenInputRef);

    const prepared = await service.readPrepared({
      projectId,
      actorId: "owner-a",
      authorization: ownerAuthorization(),
      workspaceRef: {
        kind: "source-ingestion-workspace",
        reference: { entityId: workspaceId, versionId: String(confirmed.revision) },
      },
    });
    expect(prepared?.sources).toEqual([
      {
        sourceKey: "1",
        sourceVersionRef: {
          kind: "source-version",
          reference: { entityId: "source-version-1", versionId: "1" },
        },
        conversionRef: {
          kind: "structured-document-conversion",
          reference: { entityId: "source-parse-1", versionId: "1" },
        },
      },
    ]);
    expect(prepared?.rows[0]).toMatchObject({
      value: 10.5,
      original: { value: "1O.5", unit: "mm" },
      correctionIds: ["correction-value"],
    });

    const replayed = workspaceOf(
      await service.executeAuthorized(confirmCommand, ownerAuthorization()),
    );
    expect(replayed.revision).toBe(confirmed.revision);
    expect(replayed.preparedArtifactRef).toEqual(confirmed.preparedArtifactRef);
    expect(confirmedDrafts).toHaveLength(draftsBefore + 1);

    await expect(
      service.executeAuthorized(
        command({ kind: "confirm", workspaceId, expectedRevision: saved.revision }),
        ownerAuthorization(),
      ),
    ).rejects.toMatchObject({
      code: "ARTIFACT_INPUT_INVALID",
      stage: "source-ingestion.stale-version",
    });
    await expect(
      service.executeAuthorized(
        command({ kind: "save-review", workspaceId, expectedRevision: analyzed.revision, review }),
        ownerAuthorization(),
      ),
    ).rejects.toMatchObject({
      code: "ARTIFACT_INPUT_INVALID",
      stage: "source-ingestion.stale-version",
    });
  });

  it("撤权后拒绝读取与提交且不披露来源值", async () => {
    const draftsBefore = confirmedDrafts.length;
    const draft = await seedDraft({ batchId: nextId("draft-batch"), itemId: "draft-item" });
    const workspaceId = nextId("workspace");
    const analyzed = workspaceOf(
      await service.executeAuthorized(
        command({ kind: "analyze", workspaceId, sources: [draft.reference], relatedSources: [] }),
        ownerAuthorization(),
      ),
    );
    await service.executeAuthorized(
      command({
        kind: "save-review",
        workspaceId,
        expectedRevision: analyzed.revision,
        review,
      }),
      ownerAuthorization(),
    );

    const readError = await service
      .read(
        query(
          { kind: "source-slice", workspaceId, sourceKey: "1", tableId: "table-1" },
          "revoked-token",
        ),
      )
      .then(
        () => undefined,
        (error: unknown) => error,
      );
    expect(readError).toMatchObject({ code: "ARTIFACT_ACCESS_DENIED" });
    expect(JSON.stringify(readError)).not.toContain("1O.5");
    expect(JSON.stringify(readError)).not.toContain("10.5");

    const writeError = await service
      .executeAuthorized(
        command({
          kind: "save-review",
          workspaceId,
          expectedRevision: analyzed.revision + 1,
          review,
        }),
        buildAuthorization("owner-a", ["read-project-business-facts"]),
      )
      .then(
        () => undefined,
        (error: unknown) => error,
      );
    expect(writeError).toMatchObject({ code: "ARTIFACT_ACCESS_DENIED" });
    expect(JSON.stringify(writeError)).not.toContain("1O.5");
    expect(confirmedDrafts).toHaveLength(draftsBefore);
  });

  it("partial registration failure and a later review retry retain one source identity", async () => {
    const registrations = new Map<
      string,
      { kind: "source-version"; reference: { entityId: string; versionId: string } }
    >();
    const attempted: string[] = [];
    let failAfterRegistration = true;
    const recoveryService = makeService({
      confirmDraft: async ({ commandId }) => {
        attempted.push(commandId);
        const result = registrations.get(commandId) ?? {
          kind: "source-version" as const,
          reference: { entityId: "registered-once", versionId: "1" },
        };
        registrations.set(commandId, result);
        if (failAfterRegistration) {
          failAfterRegistration = false;
          throw new Error("simulated interruption after registration");
        }
        return {
          sourceVersionRef: result,
          conversionRef: {
            kind: "structured-document-conversion",
            reference: { entityId: "registered-parse", versionId: "1" },
          },
        };
      },
    });
    const draft = await seedDraft({ batchId: nextId("recovery-batch"), itemId: "item" });
    const workspaceId = nextId("recovery-workspace");
    const analyzed = workspaceOf(
      await recoveryService.executeAuthorized(
        command({ kind: "analyze", workspaceId, sources: [draft.reference], relatedSources: [] }),
        ownerAuthorization(),
      ),
    );
    const saved = workspaceOf(
      await recoveryService.executeAuthorized(
        command({ kind: "save-review", workspaceId, expectedRevision: analyzed.revision, review }),
        ownerAuthorization(),
      ),
    );
    await expect(
      recoveryService.executeAuthorized(
        command({ kind: "confirm", workspaceId, expectedRevision: saved.revision }),
        ownerAuthorization(),
      ),
    ).rejects.toThrow();
    const edited = workspaceOf(
      await recoveryService.executeAuthorized(
        command({ kind: "save-review", workspaceId, expectedRevision: saved.revision, review }),
        ownerAuthorization(),
      ),
    );
    const confirmed = workspaceOf(
      await recoveryService.executeAuthorized(
        command({ kind: "confirm", workspaceId, expectedRevision: edited.revision }),
        ownerAuthorization(),
      ),
    );
    expect(confirmed.status).toBe("confirmed");
    expect(registrations.size).toBe(1);
    expect(attempted).toHaveLength(2);
    expect(attempted[1]).toBe(attempted[0]);
  });

  it("rejects a replay with changed review data under the same idempotency key", async () => {
    const draft = await seedDraft({ batchId: nextId("conflict-batch"), itemId: "item" });
    const workspaceId = nextId("conflict-workspace");
    const analyzed = workspaceOf(
      await service.executeAuthorized(
        command({ kind: "analyze", workspaceId, sources: [draft.reference], relatedSources: [] }),
        ownerAuthorization(),
      ),
    );
    const original = command({
      kind: "save-review",
      workspaceId,
      expectedRevision: analyzed.revision,
      review,
    });
    await service.executeAuthorized(original, ownerAuthorization());
    await expect(
      service.executeAuthorized(
        {
          ...original,
          payload: {
            ...original.payload,
            kind: "save-review",
            workspaceId,
            expectedRevision: analyzed.revision,
            review: { ...review, excludedPointIds: ["P1"] },
          },
        },
        ownerAuthorization(),
      ),
    ).rejects.toMatchObject({
      code: "ARTIFACT_INPUT_INVALID",
      stage: "source-ingestion.idempotency-conflict",
    });
  });

  it("任务启动中断后并发续办仍绑定同一个任务，且隔离其它工作区的失败", async () => {
    const interrupted = makeService({
      startTask: async () => {
        throw { code: "TEMPORARY_START_FAILURE", retryable: true };
      },
    });
    const workspaceIds: string[] = [];
    for (let index = 0; index < 2; index++) {
      const draft = await seedDraft({ batchId: nextId("resume-batch"), itemId: "item" });
      const workspaceId = nextId("resume-workspace");
      workspaceIds.push(workspaceId);
      await expect(
        interrupted.executeAuthorized(
          command({ kind: "analyze", workspaceId, sources: [draft.reference], relatedSources: [] }),
          ownerAuthorization(),
        ),
      ).rejects.toMatchObject({ code: "TEMPORARY_START_FAILURE" });
    }
    const [failedId, recoveredId] = workspaceIds as [string, string];
    const frozenInput = await frozenInputRefOf(recoveredId);
    let recoveredStarts = 0;
    const recovering = makeService({
      startTask: async (input) => {
        recoveredStarts++;
        return service.options.startTask!(input);
      },
      policy: (project) => {
        expect(project).toBe(projectId);
        return policy;
      },
    });
    // 只有一个工作区的来源已撤销，不能阻止其它耐久请求续办。
    await fixture.runtime.db
      .updateTable("business.source_ingestion_workspaces")
      .set({ owner_id: "owner-without-source-access" })
      .where("workspace_id", "=", failedId)
      .execute();
    await Promise.all([recovering.runOnce(), recovering.runOnce()]);
    expect(recoveredStarts).toBe(1);
    const rows = await fixture.runtime.db
      .selectFrom("business.source_ingestion_workspaces")
      .selectAll()
      .where("workspace_id", "in", workspaceIds)
      .execute();
    expect(rows.find((row) => row.workspace_id === failedId)?.status).toBe("failed");
    const recovered = rows.find((row) => row.workspace_id === recoveredId);
    expect(recovered?.status).toBe("running");
    expect(recovered?.agent_task_ref).toMatchObject({
      reference: { entityId: recoveredId + "-task" },
    });
    expect(await frozenInputRefOf(recoveredId)).toEqual(frozenInput);
    await recovering.runOnce();
    expect(
      workspaceOf(await recovering.read(query({ kind: "workspace", workspaceId: recoveredId })))
        .agentTaskRef,
    ).toEqual(recovered?.agent_task_ref);
  });

  it("工作区按创建者与工程隔离", async () => {
    const draft = await seedDraft({ batchId: nextId("draft-batch"), itemId: "draft-item" });
    const workspaceId = nextId("workspace");
    await service.executeAuthorized(
      command({ kind: "analyze", workspaceId, sources: [draft.reference], relatedSources: [] }),
      ownerAuthorization(),
    );

    await expect(
      service.executeAuthorized(
        command({ kind: "analyze", workspaceId, sources: [draft.reference], relatedSources: [] }),
        buildAuthorization("owner-b", [
          "read-project-business-facts",
          "register-source-and-monitoring",
        ]),
      ),
    ).rejects.toMatchObject({ code: "ARTIFACT_ACCESS_DENIED" });
    await expect(
      service.executeAuthorized(
        command({ kind: "analyze", workspaceId, sources: [draft.reference], relatedSources: [] }),
        buildAuthorization(
          "owner-a",
          ["read-project-business-facts", "register-source-and-monitoring"],
          otherProjectId,
        ),
      ),
    ).rejects.toMatchObject({ code: "ARTIFACT_ACCESS_DENIED" });
    await expect(
      service.read(query({ kind: "workspace", workspaceId }, "other-token")),
    ).rejects.toMatchObject({ code: "ARTIFACT_ACCESS_DENIED" });

    const foreignDraft = await seedDraft({
      batchId: nextId("draft-batch"),
      itemId: "draft-item",
      project: otherProjectId,
    });
    await expect(
      service.executeAuthorized(
        command({
          kind: "analyze",
          workspaceId: nextId("workspace"),
          sources: [foreignDraft.reference],
          relatedSources: [],
        }),
        ownerAuthorization(),
      ),
    ).rejects.toMatchObject({ code: "ARTIFACT_ACCESS_DENIED" });
  });

  it("已登记来源缺少正式资料时拒绝分析且不留工作区", async () => {
    const workspaceId = nextId("workspace");
    await expect(
      service.executeAuthorized(
        command({
          kind: "analyze",
          workspaceId,
          sources: [
            {
              kind: "registered-source",
              sourceVersionRef: {
                kind: "source-version",
                reference: { entityId: "missing-source-version", versionId: "1" },
              },
            },
          ],
          relatedSources: [],
        }),
        ownerAuthorization(),
      ),
    ).rejects.toMatchObject({ code: "ARTIFACT_ACCESS_DENIED" });
    const rows = await fixture.runtime.db
      .selectFrom("business.source_ingestion_workspaces")
      .selectAll()
      .where("workspace_id", "=", workspaceId)
      .execute();
    expect(rows).toHaveLength(0);
  });
});
