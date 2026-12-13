import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { sql, type Kysely, type Selectable } from "kysely";
import {
  SourceIngestionCommandV1Schema,
  SourceIngestionQueryV1Schema,
  SourceIngestionResultV1Schema,
  SourceIngestionWorkspaceV1Schema,
  SourceIngestionReviewV1Schema,
  SourceIngestionPlanV1Schema,
  SourceIngestionDocumentV1Schema,
  SourceImportBatchV1Schema,
  type SourceIngestionCommandV1,
  type SourceIngestionQueryV1,
  type SourceIngestionSessionV1,
  type SourceIngestionPortV1,
  type SourceIngestionResultV1,
  type SourceIngestionSourceRefV1,
  type SourceIngestionDocumentV1,
  type SourceIngestionSourceV1,
  type SourceIngestionWorkspaceV1,
  type SourceIngestionReviewV1,
  type SourceIngestionPlanV1,
} from "@riskflow/contracts/engineering-workspace";
import {
  ContentArtifactRefV1Schema,
  AgentTaskRefV1Schema,
  AgentTaskResultRefV1Schema,
  ModuleErrorV1Schema,
  type ContractReferenceV1,
  type ContentArtifactRefV1,
  type AuthorizationContextV2,
  type AgentTaskRefV1,
  type AgentTaskResultRefV1,
  type SourceVersionRefV1,
  type StructuredDocumentConversionRefV1,
} from "@riskflow/contracts/ports";
import { requiredActionsForBranchV1 } from "@riskflow/contracts/ports";
import {
  ArtifactPutCommandV1Schema,
  ArtifactReadRequestV1Schema,
  makeArtifactError,
  type ArtifactStoreV1,
  type ArtifactManifestV1,
} from "@riskflow/core/artifacts";
import {
  AtomicCommandV1Schema,
  sha256CanonicalJson,
  type TransactionUnitV1,
  type JsonValue,
  type AtomicCommitV1,
} from "@riskflow/core/persistence";
import {
  StructuredDocumentJsonLdV1Schema,
  STRUCTURED_DOCUMENT_JSON_LD_MAX_BYTES_V1,
} from "@riskflow/core/engineering-data/document-conversion";
import {
  SourceIngestionFrozenInputV1Schema,
  SourceIngestionCandidateV1Schema,
  SourceIngestionDraftBodyV1Schema,
  createSourceIngestionTaskDefinition,
  executeSourceIngestionPlan,
  readSourceIngestionValue,
  type SourceIngestionPolicyV1,
  type SourceIngestionFrozenInputV1,
  type SourceIngestionReadActionV1,
  type SourceIngestionCandidateV1,
} from "@riskflow/core/engineering-data/source-ingestion";
import {
  buildCompletedAgentTaskResult,
  AgentValidationResultV1Schema,
  type AgentTaskSnapshotV1,
  type AgentDomainToolExecutionContextV1,
  type AgentTaskDefinitionV1,
} from "@riskflow/core/agent-runtime";
import {
  MonitoringPreparedImportV1Schema,
  type MonitoringPreparedImportReadRequestV1,
} from "@riskflow/core/engineering-data/monitoring";
import { getPostgresTransaction } from "../../postgres/transaction-unit.js";
import type { PostgresDatabase } from "../../postgres/types.js";
import { PostgresMaterialStoreV1 } from "../../materials/postgres-material-store.js";
import type { SourceDocumentReaderOptionsV1 } from "../context-source/source-document-reader.js";
import { SourceMetadataV1Schema } from "@riskflow/core/engineering-data/context-source";

type Options = Pick<
  SourceDocumentReaderOptionsV1,
  "access" | "source" | "converter" | "readManifest"
> & {
  db: Kysely<PostgresDatabase>;
  transactionUnit: TransactionUnitV1;
  artifactStore: ArtifactStoreV1;
  policy?: SourceIngestionPolicyV1 | ((projectId: string) => SourceIngestionPolicyV1 | undefined);
  startTask?: (input: {
    workspaceId: string;
    projectId: string;
    ownerId: string;
    authorization: AuthorizationContextV2;
    inputRef: ContentArtifactRefV1;
    sources: readonly SourceIngestionSourceV1[];
    issuedAt: string;
  }) => Promise<AgentTaskRefV1>;
  readTask?: (
    taskRef: AgentTaskRefV1,
    authorization: AuthorizationContextV2,
  ) => Promise<{ status: string; resultRef?: AgentTaskResultRefV1; errorCode?: string }>;
  confirmDraft?: (input: {
    projectId: string;
    ownerId: string;
    source: SourceIngestionSourceV1;
    metadata: SourceIngestionReviewV1["metadata"][number]["metadata"];
    authorization: AuthorizationContextV2;
    commandId: string;
    issuedAt: string;
  }) => Promise<{
    sourceVersionRef: SourceVersionRefV1;
    conversionRef: StructuredDocumentConversionRefV1;
  }>;
};
type Row = Selectable<PostgresDatabase["business.source_ingestion_workspaces"]>;
type Context = {
  projectId: string;
  ownerId: string;
  id: string;
  at: string;
  authorization: AuthorizationContextV2;
};
const json = (value: unknown): never => value as never;
const hash = (...values: unknown[]) =>
  createHash("sha256").update(JSON.stringify(values)).digest("hex");
const denied = () => makeArtifactError("ARTIFACT_ACCESS_DENIED", "source-ingestion.authorization");
const invalid = (detail: string) =>
  makeArtifactError("ARTIFACT_INPUT_INVALID", "source-ingestion." + detail);
const needsSourceReview = (c: Context, target: ContractReferenceV1) =>
  ModuleErrorV1Schema.parse({
    code: "BUSINESS_BLOCKED",
    category: "business-blocked",
    retryable: false,
    blockerKind: "needs-source-review",
    blockerRef: target,
    stageCode: "source-ingestion.source",
    occurredAt: c.at,
    causalRunId: c.id,
  });
const ref = (id: string, revision: number) => ({
  kind: "source-ingestion-workspace" as const,
  reference: { entityId: id, versionId: String(revision) },
});
const MAX_BYTES = STRUCTURED_DOCUMENT_JSON_LD_MAX_BYTES_V1;
const tableSummary = ({
  tableId,
  rowCount,
  columnCount,
}: SourceIngestionDocumentV1["tables"][number]) => ({ tableId, rowCount, columnCount });

export class SourceIngestionServiceV1 implements SourceIngestionPortV1 {
  constructor(readonly options: Options) {}

  #policy(projectId: string) {
    return typeof this.options.policy === "function"
      ? this.options.policy(projectId)
      : this.options.policy;
  }

  async #scopeArtifacts(c: Context, manifests: readonly ArtifactManifestV1[], write: boolean) {
    const identity = (reference: { kind: string; reference: { entityId: string } }) =>
      reference.kind + "/" + reference.reference.entityId;
    const scopes = manifests.flatMap((manifest) => manifest.access.spatialScopeRefs);
    const grants = manifests.flatMap((manifest) => manifest.access.sourceAccessGrantRefs);
    if (
      scopes.every((scope) =>
        c.authorization.spatialScopeRefs.some((allowed) => identity(scope) === identity(allowed)),
      ) &&
      grants.every((grant) =>
        c.authorization.sourceAccessGrantRefs.some(
          (allowed) => identity(grant) === identity(allowed),
        ),
      )
    )
      return;
    if (c.authorization.grantedActions.includes("manage-assistant-task")) throw denied();
    const branch = write
      ? "engineering-data.register-source-delivery"
      : "engineering-data.source-catalog";
    const decision = await this.options.access.authorizeBusinessAction({
      invocationId: c.id + ":artifacts",
      projectId: c.projectId,
      actorId: c.ownerId,
      actions: [...requiredActionsForBranchV1(branch)],
      branch,
      requestedSpatialScopeRefs: [
        ...new Map(
          [...c.authorization.spatialScopeRefs, ...scopes].map((ref) => [identity(ref), ref]),
        ).values(),
      ],
      requestedSourceVersionRefs: [],
      requestedSourceAccessGrantRefs: [
        ...new Map(
          [...c.authorization.sourceAccessGrantRefs, ...grants].map((ref) => [identity(ref), ref]),
        ).values(),
      ],
    });
    if (decision.redacted || decision.context.actorId !== c.ownerId) throw denied();
    c.authorization = decision.context;
  }

  async #human(
    r: SourceIngestionSessionV1,
    id: string,
    at: string,
    write: boolean,
  ): Promise<Context> {
    const decision = await this.options.access.authorize({
      invocationId: id,
      projectId: r.projectId,
      requestedAt: at,
      branch: write
        ? "engineering-data.register-source-delivery"
        : "engineering-data.source-catalog",
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
      invocation: { kind: "human-session", sessionToken: r.sessionToken },
    });
    if (decision.redacted) throw denied();
    return {
      projectId: r.projectId,
      ownerId: decision.context.actorId,
      id,
      at,
      authorization: decision.context,
    };
  }

  async #put(
    c: Context,
    purpose: string,
    suffix: string,
    value: unknown,
    parents: ContentArtifactRefV1[] = [],
  ) {
    const bytes = Buffer.from(JSON.stringify(value));
    if (bytes.byteLength > MAX_BYTES) throw invalid("artifact-size");
    const manifests = await Promise.all(
      parents.map((ref) => this.options.readManifest(c.projectId, ref)),
    );
    if (manifests.some((manifest) => manifest === undefined)) throw denied();
    await this.#scopeArtifacts(
      c,
      manifests.filter((manifest): manifest is ArtifactManifestV1 => manifest !== undefined),
      true,
    );
    const result = await this.options.artifactStore.put(
      ArtifactPutCommandV1Schema.parse({
        schemaVersion: "1",
        commandId: c.id + ":" + suffix,
        idempotencyKey: c.id + ":" + suffix,
        issuedAt: c.at,
        projectId: c.projectId,
        actorId: c.ownerId,
        authorization: c.authorization,
        requiredAction: c.authorization.grantedActions.includes("register-source-and-monitoring")
          ? "register-source-and-monitoring"
          : "manage-assistant-task",
        artifactId: "ingestion-" + hash(c.projectId, c.id, suffix).slice(0, 40),
        artifactKind: "content",
        purposeCode: purpose,
        mediaType: "application/json",
        parentArtifactRefs: parents,
        evidenceReferences: [],
        additionalSpatialScopeRefs: [],
        additionalSourceAccessGrantRefs: [],
      }),
      (async function* () {
        yield bytes;
      })(),
    );
    return ContentArtifactRefV1Schema.parse(result.artifactRef);
  }

  async #open(c: Context, artifact: ContentArtifactRefV1): Promise<unknown> {
    const manifest = await this.options.readManifest(c.projectId, artifact);
    if (!manifest || manifest.content.byteLength > MAX_BYTES) throw denied();
    await this.#scopeArtifacts(
      c,
      [manifest],
      c.authorization.grantedActions.includes("register-source-and-monitoring"),
    );
    const requestId = c.id + ":" + hash(artifact).slice(0, 20);
    const handle = await this.options.artifactStore.open(
      ArtifactReadRequestV1Schema.parse({
        schemaVersion: "1",
        requestId,
        idempotencyKey: requestId,
        artifactRef: artifact,
        projectId: c.projectId,
        actorId: c.ownerId,
        requestedAt: c.at,
        purposeCode: manifest.purposeCode,
        requiredAction: c.authorization.grantedActions.includes("manage-assistant-task")
          ? "manage-assistant-task"
          : c.authorization.grantedActions.includes("register-source-and-monitoring")
            ? "register-source-and-monitoring"
            : c.authorization.grantedActions[0],
        authorization: c.authorization,
      }),
    );
    const chunks: Buffer[] = [];
    let length = 0;
    for await (const chunk of handle.content) {
      length += chunk.byteLength;
      if (length > MAX_BYTES) throw invalid("artifact-size");
      chunks.push(Buffer.from(chunk));
    }
    await handle.completed;
    return JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)),
    ) as unknown;
  }

  async #row(c: Context, id: string) {
    const row = await this.options.db
      .selectFrom("business.source_ingestion_workspaces")
      .selectAll()
      .where("workspace_id", "=", id)
      .where("project_id", "=", c.projectId)
      .where("owner_id", "=", c.ownerId)
      .executeTakeFirst();
    if (!row) throw denied();
    return row;
  }

  async #reference(c: Context, reference: SourceIngestionSourceRefV1, frozen = false) {
    if (reference.kind === "draft-item") {
      const row = await this.options.db
        .selectFrom("business.source_import_batches")
        .selectAll()
        .where("batch_id", "=", reference.batchId)
        .where("project_id", "=", c.projectId)
        .where("owner_id", "=", c.ownerId)
        .executeTakeFirst();
      if (!row) throw denied();
      const state = row.state as unknown as {
        batch: unknown;
        private: { artifactRefs: Record<string, ContentArtifactRefV1> };
      };
      const batch = SourceImportBatchV1Schema.parse(state.batch);
      const item = batch.items.find((i) => i.itemId === reference.itemId);
      if (
        !item ||
        !state.private.artifactRefs[item.itemId] ||
        (!frozen &&
          (item.parseStatus !== "succeeded" ||
            !isDeepStrictEqual(item.parsedBodyRef, reference.parsedBodyRef)))
      )
        throw denied();
      return { kind: "draft" as const, item, originalRef: state.private.artifactRefs[item.itemId] };
    }
    const source = await this.options.source.readSourceVersion(
      c.projectId,
      reference.sourceVersionRef,
    );
    if (!source || source.accessStatus !== "ready") throw denied();
    const decision = await this.options.access.authorizeBusinessAction({
      invocationId: c.id + ":source:" + reference.sourceVersionRef.reference.entityId,
      projectId: c.projectId,
      actorId: c.ownerId,
      actions: [...requiredActionsForBranchV1("engineering-data.source-catalog")],
      branch: "engineering-data.source-catalog",
      requestedSpatialScopeRefs: source.spatialScopeRefs,
      requestedSourceVersionRefs: [reference.sourceVersionRef],
    });
    if (decision.redacted) throw denied();
    return { kind: "registered" as const, source, authorization: decision.context };
  }

  async #resolve(
    c: Context,
    reference: SourceIngestionSourceRefV1,
    sourceKey: string,
    frozen = false,
  ): Promise<SourceIngestionDocumentV1> {
    const resolved = await this.#reference(c, reference, frozen);
    if (resolved.kind === "draft" && reference.kind === "draft-item") {
      const body = SourceIngestionDraftBodyV1Schema.parse(
        await this.#open(c, reference.parsedBodyRef),
      );
      if (
        body.projectId !== c.projectId ||
        body.batchId !== reference.batchId ||
        body.itemId !== reference.itemId ||
        !isDeepStrictEqual(body.sourceArtifactRef, resolved.originalRef)
      )
        throw denied();
      const { item } = resolved;
      return this.#fromBlocks(
        {
          sourceKey,
          reference,
          fileName: item.fileName,
          mediaType: item.mediaType,
          metadata: item.metadata,
        },
        body.parsedBody.blocks,
      );
    }
    if (resolved.kind !== "registered" || reference.kind !== "registered-source") throw denied();
    const { source } = resolved;
    let conversionRef = reference.conversionRef;
    if (frozen && !conversionRef) throw needsSourceReview(c, reference.sourceVersionRef);
    if (!conversionRef) {
      const materials = new PostgresMaterialStoreV1(this.options.db);
      const original = await materials.readSourceOriginal(c.projectId, reference.sourceVersionRef);
      const parsed = original && (await materials.readCurrentParse(original.originalRef));
      if (parsed?.status !== "succeeded") throw invalid("conversion-required");
      conversionRef = {
        kind: "structured-document-conversion",
        reference: parsed.parseResultRef.reference,
      };
    }
    const conversion = await this.options.converter.readRecordByRef(c.projectId, conversionRef);
    if (
      !conversion ||
      conversion.status !== "succeeded" ||
      !conversion.jsonLdArtifactRef ||
      !isDeepStrictEqual(conversion.sourceVersionRef, reference.sourceVersionRef)
    )
      throw invalid("conversion-required");
    const document = StructuredDocumentJsonLdV1Schema.parse(
      await this.#open(
        { ...c, authorization: resolved.authorization },
        conversion.jsonLdArtifactRef,
      ),
    );
    const delivery = (
      await sql<{ descriptor: unknown; source_name: string; source_metadata: unknown }>`
      SELECT descriptor, source_name, source_metadata FROM business.source_deliveries
      WHERE project_id = ${c.projectId} AND source_delivery_id = ${source.sourceDeliveryRef.reference.entityId}`.execute(
        this.options.db,
      )
    ).rows[0];
    const descriptor = delivery?.descriptor as
      { originalFileName?: string; mediaType?: string } | undefined;
    const sourceMetadata = SourceMetadataV1Schema.safeParse(delivery?.source_metadata);
    const sourceInfo: SourceIngestionSourceV1 = {
      sourceKey,
      reference: { ...reference, conversionRef: conversion.conversionRef },
      fileName: descriptor?.originalFileName ?? delivery?.source_name ?? source.sourceItemId,
      mediaType: document.metadata.mediaType,
      metadata: {
        name: delivery?.source_name ?? source.sourceItemId,
        projectRevisionRef: source.projectRevisionRef,
        ...(source.spatialScopeRefs.length === 1
          ? { spatialScopeRef: source.spatialScopeRefs[0] }
          : {}),
        ...(sourceMetadata.success
          ? {
              documentType: sourceMetadata.data.documentType,
              sourceOrganization: sourceMetadata.data.sourceOrganization,
              formedAt: sourceMetadata.data.formedAt,
              externalVersion: sourceMetadata.data.externalVersion,
            }
          : {}),
      },
    };
    const fields = document.tableFields ?? [];
    const tables: SourceIngestionDocumentV1["tables"] = [];
    for (const tableId of new Set(fields.map((f) => f.tableId))) {
      const group = fields.filter((f) => f.tableId === tableId);
      tables.push({
        tableId,
        rowCount: Math.max(...group.map((f) => f.row)),
        columnCount: Math.max(...group.map((f) => f.column)),
        cells: group.map((f) => ({
          row: f.row,
          column: f.column,
          text: typeof f.value === "object" ? "" : String(f.value ?? ""),
          ...(f.mergedRange
            ? {
                rowSpan: f.mergedRange.endRow - f.mergedRange.startRow + 1,
                columnSpan: f.mergedRange.endColumn - f.mergedRange.startColumn + 1,
              }
            : {}),
        })),
      });
    }
    const tableBlockIds = new Set(fields.map((field) => field.fieldId.replace(/^field-/u, "")));
    return SourceIngestionDocumentV1Schema.parse({
      source: sourceInfo,
      tables,
      blocks: document.textBlocks
        .filter((block) => !tableBlockIds.has(block.sourceBlockId))
        .map((b) => ({ blockId: b.sourceBlockId, text: b.text })),
    });
  }

  #fromBlocks(source: SourceIngestionSourceV1, raw: unknown[]): SourceIngestionDocumentV1 {
    const blocks = raw as Array<{
      blockId: string;
      kind: string;
      text: string;
      tableId?: string;
      row?: number;
      column?: number;
      rowSpan?: number;
      columnSpan?: number;
    }>;
    const tables: SourceIngestionDocumentV1["tables"] = [];
    for (const tableId of new Set(
      blocks.filter((b) => b.kind === "cell" && b.tableId).map((b) => b.tableId!),
    )) {
      const cells = blocks
        .filter((b) => b.kind === "cell" && b.tableId === tableId && b.row && b.column)
        .map((b) => ({
          row: b.row!,
          column: b.column!,
          text: b.text,
          ...(b.rowSpan ? { rowSpan: b.rowSpan } : {}),
          ...(b.columnSpan ? { columnSpan: b.columnSpan } : {}),
        }));
      tables.push({
        tableId,
        rowCount: Math.max(...cells.map((b) => b.row)),
        columnCount: Math.max(...cells.map((b) => b.column)),
        cells,
      });
    }
    return SourceIngestionDocumentV1Schema.parse({
      source,
      tables,
      blocks: blocks
        .filter((b) => b.kind !== "cell")
        .map((b) => ({ blockId: b.blockId, text: b.text })),
    });
  }

  async #frozen(c: Context, row: Row) {
    const frozen = SourceIngestionFrozenInputV1Schema.parse(
      await this.#open(c, ContentArtifactRefV1Schema.parse(row.input_artifact_ref)),
    );
    if (
      frozen.ownerId !== c.ownerId ||
      frozen.projectId !== c.projectId ||
      frozen.workspaceId !== row.workspace_id
    )
      throw denied();
    return frozen;
  }
  async #documents(c: Context, frozen: SourceIngestionFrozenInputV1) {
    return Promise.all(
      frozen.sources.map((source) => this.#resolve(c, source.reference, source.sourceKey, true)),
    );
  }

  async #view(c: Context, row: Row): Promise<SourceIngestionWorkspaceV1> {
    const frozen = await this.#frozen(c, row);
    const sources = await Promise.all(
      frozen.sources.map(async (source) => {
        const resolved = await this.#reference(c, source.reference, true);
        return resolved.kind === "draft" ? { ...source, metadata: resolved.item.metadata } : source;
      }),
    );
    let plan: SourceIngestionPlanV1 | undefined;
    let status = row.status;
    let error = row.error;
    if (row.plan_artifact_ref) {
      const value = await this.#open(c, ContentArtifactRefV1Schema.parse(row.plan_artifact_ref));
      plan = SourceIngestionCandidateV1Schema.parse(value).plan;
    }
    const taskRef = row.agent_task_ref ? AgentTaskRefV1Schema.parse(row.agent_task_ref) : undefined;
    if (
      taskRef &&
      row.status !== "confirmed" &&
      !row.review_artifact_ref &&
      this.options.readTask
    ) {
      const task = await this.options.readTask(taskRef, c.authorization);
      if (task.status === "completed" && task.resultRef) {
        const result = AgentTaskResultRefV1Schema.parse(task.resultRef);
        if (
          result.status !== "completed" ||
          !isDeepStrictEqual(result.agentTaskRef, taskRef) ||
          result.agentTaskRef.taskType !== "source-ingestion" ||
          !("incrementRef" in result) ||
          !result.incrementRef ||
          result.incrementRef.kind !== "content-artifact"
        )
          throw invalid("task-result");
        plan ??= SourceIngestionCandidateV1Schema.parse(
          await this.#open(c, result.incrementRef),
        ).plan;
        status = "review";
      } else if (["failed", "terminal-failure", "cancelled"].includes(task.status)) {
        status = "failed";
        error = { code: task.errorCode ?? "SOURCE_INGESTION_AGENT_FAILED" };
      } else status = "running";
    }
    const review = row.review_artifact_ref
      ? SourceIngestionReviewV1Schema.parse(
          await this.#open(c, ContentArtifactRefV1Schema.parse(row.review_artifact_ref)),
        )
      : undefined;
    return SourceIngestionWorkspaceV1Schema.parse({
      workspaceId: row.workspace_id,
      revision: row.revision,
      status,
      sources,
      ...(taskRef ? { agentTaskRef: taskRef } : {}),
      ...(plan ? { plan } : {}),
      ...(review ? { review } : {}),
      ...(row.prepared_artifact_ref ? { preparedArtifactRef: row.prepared_artifact_ref } : {}),
      ...(error ? { error } : {}),
      createdAt: new Date(row.created_at).toISOString(),
      updatedAt: new Date(row.updated_at).toISOString(),
    });
  }

  async execute(
    request: SourceIngestionCommandV1 & SourceIngestionSessionV1,
  ): Promise<SourceIngestionResultV1> {
    const command = SourceIngestionCommandV1Schema.parse({
      schemaVersion: request.schemaVersion,
      commandId: request.commandId,
      idempotencyKey: request.idempotencyKey,
      issuedAt: request.issuedAt,
      payload: request.payload,
    });
    const c = await this.#human(request, command.commandId, command.issuedAt, true);
    return this.executeAuthorized(command, c.authorization);
  }

  async executeAuthorized(
    command: SourceIngestionCommandV1,
    authorization: AuthorizationContextV2,
  ): Promise<SourceIngestionResultV1> {
    const c: Context = {
      projectId: authorization.projectId,
      ownerId: authorization.actorId,
      id: command.commandId,
      at: command.issuedAt,
      authorization,
    };
    if (!authorization.grantedActions.includes("register-source-and-monitoring")) throw denied();
    const p = command.payload;
    const replay = await this.options.db
      .selectFrom("business.command_receipts")
      .select(["actor_ref", "payload_sha256"])
      .where("project_id", "=", c.projectId)
      .where("command_kind", "=", "engineering-data.source-ingestion." + p.kind + ".v1")
      .where("idempotency_key", "=", command.idempotencyKey)
      .where("completed_at", "is not", null)
      .executeTakeFirst();
    if (
      replay &&
      (replay.actor_ref !== c.ownerId || replay.payload_sha256 !== sha256CanonicalJson(p))
    )
      throw invalid("idempotency-conflict");
    const policy = this.#policy(c.projectId);
    if (p.kind === "analyze") {
      const existing = await this.options.db
        .selectFrom("business.source_ingestion_workspaces")
        .selectAll()
        .where("workspace_id", "=", p.workspaceId)
        .executeTakeFirst();
      if (existing) {
        if (existing.owner_id !== c.ownerId || existing.project_id !== c.projectId) throw denied();
        const original = await this.options.db
          .selectFrom("business.command_receipts")
          .select("payload_sha256")
          .where("project_id", "=", c.projectId)
          .where("command_kind", "=", "engineering-data.source-ingestion.analyze.v1")
          .where("result_ref", "=", json(ref(p.workspaceId, 1)))
          .where("completed_at", "is not", null)
          .executeTakeFirst();
        if (!original || original.payload_sha256 !== sha256CanonicalJson(p))
          throw invalid("idempotency-conflict");
        await this.#resumeStart(c, existing);
        return this.#result({
          kind: "workspace",
          workspace: await this.#view(c, await this.#row(c, p.workspaceId)),
        });
      }
      const refs = [...p.sources, ...p.relatedSources];
      if (refs.length > 50 || new Set(refs.map((r) => JSON.stringify(r))).size !== refs.length)
        throw invalid("source-count");
      const documents = await Promise.all(refs.map((r, i) => this.#resolve(c, r, String(i + 1))));
      const frozen = SourceIngestionFrozenInputV1Schema.parse({
        schemaVersion: "1",
        workspaceId: p.workspaceId,
        projectId: c.projectId,
        ownerId: c.ownerId,
        sources: documents.map((d) => d.source),
        policyRef: policy?.policyRef ?? {
          entityId: "source-ingestion-unconfigured",
          versionId: "1",
        },
      });
      const parents: ContentArtifactRefV1[] = [];
      for (const source of frozen.sources) {
        if (source.reference.kind === "draft-item") parents.push(source.reference.parsedBodyRef);
        else {
          const registered = await this.options.source.readSourceVersion(
            c.projectId,
            source.reference.sourceVersionRef,
          );
          if (!registered) throw denied();
          parents.push(registered.sourceArtifactRef);
          if (source.reference.conversionRef) {
            const conversion = await this.options.converter.readRecordByRef(
              c.projectId,
              source.reference.conversionRef,
            );
            if (!conversion?.jsonLdArtifactRef) throw invalid("conversion-required");
            parents.push(conversion.jsonLdArtifactRef);
          }
        }
      }
      const inputRef = await this.#put(c, "source-ingestion-input", "input", frozen, parents);
      await this.#mutate(command, c, p.workspaceId, 1, async (tx) => {
        await tx
          .insertInto("business.source_ingestion_workspaces")
          .values({
            workspace_id: p.workspaceId,
            project_id: c.projectId,
            owner_id: c.ownerId,
            revision: 1,
            status: policy && this.options.startTask ? "pending" : "configuration-missing",
            input_artifact_ref: json(inputRef),
            agent_task_ref: null,
            plan_artifact_ref: null,
            review_artifact_ref: null,
            prepared_artifact_ref: null,
            error: null,
            created_at: c.at,
            updated_at: c.at,
          })
          .execute();
      });
      await this.#resumeStart(c, await this.#row(c, p.workspaceId));
      return this.#result({
        kind: "workspace",
        workspace: await this.#view(c, await this.#row(c, p.workspaceId)),
      });
    }
    const row = await this.#row(c, p.workspaceId);
    const view = await this.#view(c, row);
    if (!view.agentTaskRef || !view.plan || !["review", "confirmed"].includes(view.status))
      throw invalid("agent-not-completed");
    const revision = p.expectedRevision + 1;
    if (replay) {
      return this.#result({ kind: "workspace", workspace: view });
    }
    if (row.revision !== p.expectedRevision || row.status === "confirmed")
      throw invalid("stale-version");
    const frozen = await this.#frozen(c, row);
    const documents = await this.#documents(c, frozen);
    const review = p.kind === "save-review" ? p.review : view.review;
    if (!review) throw invalid("review-required");
    const validation = executeSourceIngestionPlan({
      documents,
      plan: review.plan,
      decisions: review.decisions,
      excludedPointIds: review.excludedPointIds,
    });
    if (p.kind === "confirm" && !validation.valid) throw invalid("unresolved-issues");
    const reviewRef = await this.#put(c, "source-ingestion-review", "review", review, [
      ContentArtifactRefV1Schema.parse(row.input_artifact_ref),
      ...(row.plan_artifact_ref ? [ContentArtifactRefV1Schema.parse(row.plan_artifact_ref)] : []),
      ...(row.review_artifact_ref
        ? [ContentArtifactRefV1Schema.parse(row.review_artifact_ref)]
        : []),
    ]);
    await this.#mutate(command, c, row.workspace_id, revision, async (tx) => {
      const locked = await tx
        .selectFrom("business.source_ingestion_workspaces")
        .selectAll()
        .where("workspace_id", "=", row.workspace_id)
        .forUpdate()
        .executeTakeFirstOrThrow();
      if (locked.revision !== p.expectedRevision || locked.status === "confirmed")
        throw invalid("stale-version");
      let preparedRef: ContentArtifactRefV1 | undefined;
      if (p.kind === "confirm") {
        const confirmedSources = [];
        for (const source of frozen.sources) {
          if (source.reference.kind === "registered-source") {
            if (!source.reference.conversionRef)
              throw needsSourceReview(c, source.reference.sourceVersionRef);
            confirmedSources.push({
              sourceKey: source.sourceKey,
              sourceVersionRef: source.reference.sourceVersionRef,
              conversionRef: source.reference.conversionRef,
            });
            continue;
          }
          const metadata = review.metadata.find((m) => m.sourceKey === source.sourceKey)?.metadata;
          if (!metadata || !this.options.confirmDraft) throw invalid("metadata-required");
          const binding = await this.options.confirmDraft({
            projectId: c.projectId,
            ownerId: c.ownerId,
            source,
            metadata,
            authorization: c.authorization,
            commandId: "ingestion-confirm-" + hash(row.workspace_id, source.sourceKey).slice(0, 40),
            issuedAt: new Date(row.created_at).toISOString(),
          });
          confirmedSources.push({ sourceKey: source.sourceKey, ...binding });
        }
        preparedRef = await this.#put(
          c,
          "source-ingestion-prepared",
          "prepared",
          MonitoringPreparedImportV1Schema.parse({
            schemaVersion: "1",
            workspaceRef: ref(row.workspace_id, revision),
            reviewRef: reviewRef.reference,
            sources: confirmedSources,
            rows: validation.rows,
            baselines: validation.baselines,
          }),
          [reviewRef],
        );
      }
      const updated = await tx
        .updateTable("business.source_ingestion_workspaces")
        .set({
          revision,
          review_artifact_ref: json(reviewRef),
          status: p.kind === "confirm" ? "confirmed" : "review",
          ...(preparedRef ? { prepared_artifact_ref: json(preparedRef) } : {}),
          updated_at: c.at,
        })
        .where("workspace_id", "=", row.workspace_id)
        .where("revision", "=", p.expectedRevision)
        .returning("workspace_id")
        .executeTakeFirst();
      if (!updated) throw invalid("stale-version");
    });
    return this.#result({
      kind: "workspace",
      workspace: await this.#view(c, await this.#row(c, row.workspace_id)),
    });
  }

  async #resumeStart(c: Context, row: Row) {
    const policy = this.#policy(c.projectId);
    if (row.status !== "pending" || row.agent_task_ref || !policy || !this.options.startTask)
      return;
    const frozen = await this.#frozen(c, row);
    await this.#documents(c, frozen);
    if (!isDeepStrictEqual(frozen.policyRef, policy.policyRef)) throw invalid("policy-version");
    const startTask = this.options.startTask;
    const commandId = "ingestion-task-bind-" + hash(row.workspace_id).slice(0, 40);
    let startFailure: { cause: unknown } | undefined;
    try {
      await this.options.transactionUnit.execute(
        AtomicCommandV1Schema.parse({
          projectId: c.projectId,
          commandKind: "engineering-data.source-ingestion.task-bind.v1",
          commandId,
          idempotencyKey: commandId,
          payload: {
            workspaceId: row.workspace_id,
            inputRef: row.input_artifact_ref,
            policyRef: frozen.policyRef,
          },
          actorRef: c.ownerId,
          authorizationContextRef: c.authorization.authorizationContextRef,
          issuedAt: c.at,
        }),
        async (context): Promise<AtomicCommitV1> => {
          let taskRef: AgentTaskRefV1;
          try {
            taskRef = await startTask({
              workspaceId: row.workspace_id,
              projectId: c.projectId,
              ownerId: c.ownerId,
              authorization: c.authorization,
              inputRef: ContentArtifactRefV1Schema.parse(row.input_artifact_ref),
              sources: frozen.sources,
              issuedAt: new Date(row.created_at).toISOString(),
            });
          } catch (cause) {
            startFailure = { cause };
            throw cause;
          }
          await getPostgresTransaction(context)
            .updateTable("business.source_ingestion_workspaces")
            .set({ agent_task_ref: json(taskRef), status: "running", updated_at: c.at })
            .where("workspace_id", "=", row.workspace_id)
            .where("status", "=", "pending")
            .execute();
          const target = ref(row.workspace_id, row.revision);
          return {
            resultRef: target,
            audit: {
              auditEntryId: "ingestion-task-audit-" + hash(commandId).slice(0, 40),
              projectId: c.projectId,
              action: "engineering-data.source-ingestion.task-bind",
              targetRef: target,
              actorRef: c.ownerId,
              authorizationContextRef: c.authorization.authorizationContextRef,
              occurredAt: c.at,
              recordedAt: c.at,
              version: target.reference,
              commandId,
              idempotencyKey: commandId,
            },
            events: [],
          };
        },
      );
    } catch (cause) {
      throw startFailure ? startFailure.cause : cause;
    }
  }

  /** 恢复已耐久受理但尚未绑定任务的分析；任务自身沿固定命令幂等创建。 */
  async runOnce() {
    const rows = await this.options.db
      .selectFrom("business.source_ingestion_workspaces")
      .selectAll()
      .where("status", "=", "pending")
      .where("agent_task_ref", "is", null)
      .orderBy("updated_at")
      .limit(50)
      .execute();
    for (const row of rows) {
      try {
        const id = "ingestion-resume-" + hash(row.workspace_id).slice(0, 40);
        const decision = await this.options.access.authorizeBusinessAction({
          invocationId: id,
          projectId: row.project_id,
          actorId: row.owner_id,
          actions: [...requiredActionsForBranchV1("engineering-data.register-source-delivery")],
          branch: "engineering-data.register-source-delivery",
          requestedSpatialScopeRefs: [],
          requestedSourceVersionRefs: [],
        });
        if (decision.redacted) continue;
        await this.#resumeStart(
          {
            projectId: row.project_id,
            ownerId: row.owner_id,
            id,
            at: new Date().toISOString(),
            authorization: decision.context,
          },
          row,
        );
      } catch (cause) {
        const detail = cause as {
          code?: string;
          retryable?: boolean;
          details?: { code?: string; retryable?: boolean };
        };
        const retryable = detail.details?.retryable ?? detail.retryable ?? false;
        await this.options.db
          .updateTable("business.source_ingestion_workspaces")
          .set({
            status: retryable ? "pending" : "failed",
            error: json({
              code: detail.details?.code ?? detail.code ?? "SOURCE_INGESTION_START_FAILED",
            }),
            updated_at: new Date(),
          })
          .where("workspace_id", "=", row.workspace_id)
          .where("status", "=", "pending")
          .where("agent_task_ref", "is", null)
          .execute();
      }
    }
  }

  async #mutate(
    command: SourceIngestionCommandV1,
    c: Context,
    id: string,
    revision: number,
    apply: (tx: ReturnType<typeof getPostgresTransaction>) => Promise<void>,
  ) {
    await this.options.transactionUnit.execute(
      AtomicCommandV1Schema.parse({
        projectId: c.projectId,
        commandKind: "engineering-data.source-ingestion." + command.payload.kind + ".v1",
        commandId: c.id,
        idempotencyKey: command.idempotencyKey,
        payload: command.payload,
        actorRef: c.ownerId,
        authorizationContextRef: c.authorization.authorizationContextRef,
        issuedAt: c.at,
      }),
      async (context): Promise<AtomicCommitV1> => {
        await apply(getPostgresTransaction(context));
        const target = ref(id, revision);
        return {
          resultRef: target,
          audit: {
            auditEntryId: "ingestion-audit-" + hash(c.id).slice(0, 40),
            projectId: c.projectId,
            action: "engineering-data.source-ingestion." + command.payload.kind,
            targetRef: target,
            actorRef: c.ownerId,
            authorizationContextRef: c.authorization.authorizationContextRef,
            occurredAt: c.at,
            recordedAt: c.at,
            version: target.reference,
            commandId: c.id,
            idempotencyKey: command.idempotencyKey,
          },
          events: [],
        };
      },
    );
  }

  async read(
    request: SourceIngestionQueryV1 & SourceIngestionSessionV1,
  ): Promise<SourceIngestionResultV1> {
    const query = SourceIngestionQueryV1Schema.parse({
      queryId: request.queryId,
      requestedAt: request.requestedAt,
      payload: request.payload,
    });
    const c = await this.#human(request, query.queryId, query.requestedAt, false);
    const p = query.payload;
    if (p.kind === "list") {
      let q = this.options.db
        .selectFrom("business.source_ingestion_workspaces")
        .selectAll()
        .where("project_id", "=", c.projectId)
        .where("owner_id", "=", c.ownerId);
      if (p.after) q = q.where("workspace_id", ">", p.after);
      const rows = await q.orderBy("workspace_id").limit(51).execute();
      return this.#result({
        kind: "list",
        items: await Promise.all(rows.slice(0, 50).map((row) => this.#view(c, row))),
        ...(rows.length > 50 ? { nextCursor: rows[49]!.workspace_id } : {}),
      });
    }
    const row = await this.#row(c, p.workspaceId);
    const view = await this.#view(c, row);
    if (p.kind === "workspace") return this.#result({ kind: "workspace", workspace: view });
    const frozen = await this.#frozen(c, row);
    const documents = await this.#documents(c, frozen);
    if (p.kind === "source-original") {
      const source = frozen.sources.find((s) => s.sourceKey === p.sourceKey);
      if (!source) throw denied();
      let artifactRef: ContentArtifactRefV1;
      if (source.reference.kind === "draft-item") {
        const body = SourceIngestionDraftBodyV1Schema.parse(
          await this.#open(c, source.reference.parsedBodyRef),
        );
        artifactRef = body.sourceArtifactRef;
      } else {
        const registered = await this.options.source.readSourceVersion(
          c.projectId,
          source.reference.sourceVersionRef,
        );
        if (!registered) throw denied();
        artifactRef = registered.sourceArtifactRef;
      }
      const manifest = await this.options.readManifest(c.projectId, artifactRef);
      if (!manifest || manifest.content.byteLength > 10 * 1024 * 1024) throw denied();
      const handle = await this.options.artifactStore.open(
        ArtifactReadRequestV1Schema.parse({
          schemaVersion: "1",
          requestId: c.id,
          idempotencyKey: c.id,
          projectId: c.projectId,
          actorId: c.ownerId,
          requestedAt: c.at,
          artifactRef,
          authorization: c.authorization,
          requiredAction: "read-project-business-facts",
          purposeCode: manifest.purposeCode,
        }),
      );
      const start = p.offset ?? 0;
      const end = Math.min(start + 256 * 1024, manifest.content.byteLength);
      const chunks: Buffer[] = [];
      let cursor = 0;
      for await (const chunk of handle.content) {
        if (cursor < end && cursor + chunk.byteLength > start)
          chunks.push(
            Buffer.from(chunk).subarray(
              Math.max(0, start - cursor),
              Math.min(chunk.byteLength, end - cursor),
            ),
          );
        cursor += chunk.byteLength;
        if (cursor > 10 * 1024 * 1024) throw invalid("original-size");
      }
      await handle.completed;
      return this.#result({
        kind: "source-original",
        fileName: source.fileName,
        mediaType: source.mediaType,
        byteLength: manifest.content.byteLength,
        contentBase64: Buffer.concat(chunks).toString("base64"),
        ...(end < manifest.content.byteLength ? { nextOffset: end } : {}),
      });
    }
    if (p.kind === "source-slice")
      return this.#result(this.#slice(documents, p.sourceKey, p.tableId, p.offset ?? 0));
    const review =
      view.review ??
      (view.plan
        ? { plan: view.plan, decisions: [], excludedPointIds: [], metadata: [] }
        : undefined);
    if (!review) throw invalid("plan-required");
    const result = executeSourceIngestionPlan({
      documents,
      plan: review.plan,
      decisions: review.decisions,
      excludedPointIds: review.excludedPointIds,
    });
    const start = p.offset ?? 0;
    return this.#result({
      kind: "preview",
      workspaceRef: ref(row.workspace_id, row.revision),
      valid: result.valid,
      total: result.rows.length,
      rows: result.rows.slice(start, start + 50),
      baselines: result.baselines,
      issues: result.issues.slice(0, 256),
      ...(start + 50 < result.rows.length ? { nextOffset: start + 50 } : {}),
    });
  }

  #slice(
    documents: SourceIngestionDocumentV1[],
    sourceKey: string,
    tableId: string | undefined,
    start: number,
  ) {
    const document = documents.find((d) => d.source.sourceKey === sourceKey);
    if (!document) throw denied();
    const table = tableId ? document.tables.find((t) => t.tableId === tableId) : undefined;
    if (tableId && !table) throw invalid("table-required");
    return {
      kind: "source-slice" as const,
      sourceKey,
      tables: document.tables.map(tableSummary),
      cells: table?.cells.filter((cell) => cell.row > start && cell.row <= start + 50) ?? [],
      blocks: table ? [] : document.blocks.slice(start, start + 50),
      ...(start + 50 < (table?.rowCount ?? document.blocks.length)
        ? { nextOffset: start + 50 }
        : {}),
    };
  }
  #result(value: unknown) {
    const result = SourceIngestionResultV1Schema.parse({ kind: "succeeded", result: value });
    if (Buffer.byteLength(JSON.stringify(result)) > 512 * 1024) throw invalid("response-size");
    return result;
  }

  #taskContext(task: AgentTaskSnapshotV1): Context {
    return {
      projectId: task.envelope.projectId,
      ownerId: task.envelope.actorId,
      id: task.envelope.agentTaskRef.reference.entityId,
      at: task.envelope.createdAt,
      authorization: task.envelope.authorization,
    };
  }
  async loadFrozenInput(task: AgentTaskSnapshotV1) {
    const c = this.#taskContext(task);
    const row = await this.#row(c, task.envelope.parentRunRef.reference.entityId);
    if (
      row.agent_task_ref
        ? !isDeepStrictEqual(row.agent_task_ref, task.envelope.agentTaskRef)
        : row.status !== "pending" ||
          task.envelope.commandId !==
            "source-ingestion-start-" + hash(c.projectId, row.workspace_id).slice(0, 40)
    )
      throw denied();
    if (!isDeepStrictEqual(row.input_artifact_ref, task.envelope.frozenInputRef)) throw denied();
    return this.#frozen(c, row);
  }
  async readObservation(
    task: AgentTaskSnapshotV1,
    artifact: import("@riskflow/core/artifacts").ArtifactRefV1,
  ) {
    const c = this.#taskContext(task);
    const frozen = await this.loadFrozenInput(task);
    await this.#documents(c, frozen);
    const wrapper = (await this.#open(c, ContentArtifactRefV1Schema.parse(artifact))) as {
      taskRef: unknown;
      actionId: string;
      observation: Record<string, unknown>;
    };
    if (!isDeepStrictEqual(wrapper.taskRef, task.envelope.agentTaskRef)) throw denied();
    const action = (
      await sql<{ result_artifact_ref: unknown }>`SELECT result_artifact_ref
      FROM business.agent_task_actions WHERE agent_task_id = ${task.envelope.agentTaskRef.reference.entityId}
      AND action_id = ${wrapper.actionId} AND action_type = 'domain-tool' AND status = 'completed'`.execute(
        this.options.db,
      )
    ).rows[0];
    if (!action) throw denied();
    const evidence = (await this.#open(
      c,
      ContentArtifactRefV1Schema.parse(action.result_artifact_ref),
    )) as {
      taskRef: unknown;
      actionId: string;
      observationArtifactRef: unknown;
    };
    if (
      !isDeepStrictEqual(evidence.taskRef, wrapper.taskRef) ||
      evidence.actionId !== wrapper.actionId ||
      !isDeepStrictEqual(evidence.observationArtifactRef, artifact)
    )
      throw denied();
    return wrapper.observation;
  }

  async #observations(task: AgentTaskSnapshotV1) {
    const c = this.#taskContext(task);
    const actions: Array<{ action_id: string; result_artifact_ref: unknown; sequence: number }> =
      [];
    let afterSequence = -1;
    for (;;) {
      const page = (
        await sql<{ action_id: string; result_artifact_ref: unknown; sequence: number }>`
      SELECT action_id, result_artifact_ref, sequence FROM business.agent_task_actions
      WHERE agent_task_id = ${task.envelope.agentTaskRef.reference.entityId}
        AND action_type = 'domain-tool' AND status = 'completed'
        AND sequence > ${afterSequence}
      ORDER BY sequence LIMIT 100`.execute(this.options.db)
      ).rows;
      actions.push(...page);
      if (page.length < 100) break;
      afterSequence = page.at(-1)!.sequence;
    }
    const values: Array<{
      ref: ContentArtifactRefV1;
      input: SourceIngestionReadActionV1;
      observation: Record<string, unknown>;
    }> = [];
    for (const action of actions) {
      const evidence = (await this.#open(
        c,
        ContentArtifactRefV1Schema.parse(action.result_artifact_ref),
      )) as { taskRef: unknown; actionId: string; observationArtifactRef?: unknown };
      if (
        !isDeepStrictEqual(evidence.taskRef, task.envelope.agentTaskRef) ||
        evidence.actionId !== action.action_id ||
        !evidence.observationArtifactRef
      )
        throw denied();
      const observationRef = ContentArtifactRefV1Schema.parse(evidence.observationArtifactRef);
      const wrapper = (await this.#open(c, observationRef)) as {
        taskRef: unknown;
        actionId: string;
        input: SourceIngestionReadActionV1;
        observation: Record<string, unknown>;
      };
      if (
        !isDeepStrictEqual(wrapper.taskRef, task.envelope.agentTaskRef) ||
        wrapper.actionId !== action.action_id
      )
        throw denied();
      values.push({ ref: observationRef, input: wrapper.input, observation: wrapper.observation });
    }
    return values;
  }
  async persistAgentArtifact(input: {
    task: AgentTaskSnapshotV1;
    actionId: string;
    purposeCode: string;
    value: JsonValue;
  }) {
    return this.#put(
      { ...this.#taskContext(input.task), id: input.actionId },
      input.purposeCode,
      input.purposeCode,
      input.value,
      [ContentArtifactRefV1Schema.parse(input.task.envelope.frozenInputRef)],
    );
  }

  async readPrepared(request: MonitoringPreparedImportReadRequestV1) {
    const c: Context = {
      projectId: request.projectId,
      ownerId: request.actorId,
      id: "ingestion-prepared:" + request.workspaceRef.reference.entityId,
      at: new Date().toISOString(),
      authorization: request.authorization,
    };
    const row = await this.#row(c, request.workspaceRef.reference.entityId);
    if (
      row.status !== "confirmed" ||
      String(row.revision) !== request.workspaceRef.reference.versionId ||
      !row.prepared_artifact_ref
    )
      throw invalid("prepared-version");
    const frozen = await this.#frozen(c, row);
    await this.#documents(c, frozen);
    const prepared = MonitoringPreparedImportV1Schema.parse(
      await this.#open(c, ContentArtifactRefV1Schema.parse(row.prepared_artifact_ref)),
    );
    if (!isDeepStrictEqual(prepared.workspaceRef, request.workspaceRef))
      throw invalid("prepared-version");
    return prepared;
  }
  async readTool(action: SourceIngestionReadActionV1, context: AgentDomainToolExecutionContextV1) {
    const c = { ...this.#taskContext(context.task), id: context.actionId };
    const frozen = await this.loadFrozenInput(context.task);
    const documents = await this.#documents(c, frozen);
    const document = documents.find((d) => d.source.sourceKey === action.sourceKey);
    if (!document) throw denied();
    const value =
      action.kind === "read-source-ingestion-catalog"
        ? {
            sourceKey: action.sourceKey,
            tables: document.tables.slice(action.offset, action.offset + 50).map(tableSummary),
            blocks: document.blocks
              .slice(action.offset, action.offset + 50)
              .map((b) => ({ blockId: b.blockId, length: b.text.length })),
            ...(action.offset + 50 < Math.max(document.tables.length, document.blocks.length)
              ? { nextOffset: action.offset + 50 }
              : {}),
          }
        : this.#slice(documents, action.sourceKey, action.tableId, action.offset);
    if (Buffer.byteLength(JSON.stringify(value)) > 512 * 1024) throw invalid("observation-size");
    const observationArtifactRef = await this.#put(
      c,
      "source-ingestion-observation",
      "observation",
      {
        taskRef: context.task.envelope.agentTaskRef,
        actionId: context.actionId,
        input: action,
        observation: value,
      },
      [ContentArtifactRefV1Schema.parse(context.task.envelope.frozenInputRef)],
    );
    return {
      observationArtifactRef,
      effect: "none" as const,
      usage: {
        objects:
          action.kind === "read-source-ingestion-catalog"
            ? document.tables.slice(action.offset, action.offset + 50).length +
              document.blocks.slice(action.offset, action.offset + 50).length
            : "cells" in value
              ? value.cells.length
              : 0,
      },
    };
  }
  createTaskDefinition(policy: SourceIngestionPolicyV1): AgentTaskDefinitionV1 {
    return createSourceIngestionTaskDefinition(policy, {
      read: (action, c) => this.readTool(action, c),
      validate: async (candidate, task) => this.#validateCandidate(candidate, task),
      complete: async (candidate, task) => {
        const c = this.#taskContext(task);
        const artifact = await this.#put(c, "source-ingestion-plan", "plan", candidate, [
          ContentArtifactRefV1Schema.parse(task.envelope.frozenInputRef),
        ]);
        const workspaceId = task.envelope.parentRunRef.reference.entityId;
        await this.options.transactionUnit.execute(
          AtomicCommandV1Schema.parse({
            projectId: c.projectId,
            commandKind: "engineering-data.source-ingestion.agent-plan.v1",
            commandId: c.id + ":agent-plan",
            idempotencyKey: c.id + ":agent-plan",
            payload: { workspaceId, artifact },
            actorRef: c.ownerId,
            authorizationContextRef: c.authorization.authorizationContextRef,
            issuedAt: c.at,
          }),
          async (context): Promise<AtomicCommitV1> => {
            await getPostgresTransaction(context)
              .updateTable("business.source_ingestion_workspaces")
              .set({ plan_artifact_ref: json(artifact), updated_at: c.at })
              .where("workspace_id", "=", workspaceId)
              .where("owner_id", "=", c.ownerId)
              .where("project_id", "=", c.projectId)
              .where("status", "in", ["pending", "running"])
              .execute();
            const target = ref(workspaceId, 1);
            return {
              resultRef: artifact,
              audit: {
                auditEntryId: "ingestion-plan-audit-" + hash(c.id).slice(0, 40),
                projectId: c.projectId,
                action: "engineering-data.source-ingestion.agent-plan",
                targetRef: target,
                actorRef: c.ownerId,
                authorizationContextRef: c.authorization.authorizationContextRef,
                occurredAt: c.at,
                recordedAt: c.at,
                version: target.reference,
                commandId: c.id + ":agent-plan",
                idempotencyKey: c.id + ":agent-plan",
              },
              events: [],
            };
          },
        );
        return buildCompletedAgentTaskResult(task.envelope.agentTaskRef, artifact);
      },
    });
  }
  async #validateCandidate(candidate: SourceIngestionCandidateV1, task: AgentTaskSnapshotV1) {
    const c = this.#taskContext(task),
      frozen = await this.loadFrozenInput(task),
      documents = await this.#documents(c, frozen);
    const parsed = SourceIngestionPlanV1Schema.parse(candidate.plan);
    const errors: string[] = [];
    const observations = await this.#observations(task);
    const checkLocation = (
      location: import("@riskflow/contracts/engineering-workspace").SourceIngestionLocationV1,
    ) => {
      const observed = observations.some((entry) => {
        if (
          entry.input.kind !== "read-source-ingestion-slice" ||
          entry.input.sourceKey !== location.sourceKey
        )
          return false;
        if (location.kind === "cell")
          return (
            entry.input.tableId === location.tableId &&
            location.row > entry.input.offset &&
            location.row <= entry.input.offset + 50
          );
        const blocks = entry.observation.blocks as Array<{ blockId: string }> | undefined;
        return !entry.input.tableId && blocks?.some((block) => block.blockId === location.blockId);
      });
      if (!observed) errors.push("position-not-observed");
      return readSourceIngestionValue(documents, location);
    };
    const contentSources = new Set(
      observations
        .filter(
          (o) =>
            o.input.kind === "read-source-ingestion-slice" &&
            ((Array.isArray(o.observation.cells) && o.observation.cells.length > 0) ||
              (Array.isArray(o.observation.blocks) && o.observation.blocks.length > 0)),
        )
        .map((o) => o.input.sourceKey),
    );
    if (
      parsed.documents.length !== documents.length ||
      new Set(parsed.documents.map((d) => d.sourceKey)).size !== documents.length
    )
      errors.push("classification-coverage");
    for (const d of parsed.documents)
      if (!contentSources.has(d.sourceKey)) errors.push("source-not-observed");
    for (const document of parsed.documents)
      if (!documents.some((d) => d.source.sourceKey === document.sourceKey))
        errors.push("source-not-frozen");
    for (const table of parsed.tables) {
      if (
        !observations.some(
          (o) =>
            o.input.kind === "read-source-ingestion-slice" &&
            o.input.sourceKey === table.sourceKey &&
            o.input.tableId === table.tableId &&
            Array.isArray(o.observation.cells) &&
            o.observation.cells.length > 0,
        )
      )
        errors.push("table-not-observed");
      if (
        !documents.some(
          (d) =>
            d.source.sourceKey === table.sourceKey &&
            d.tables.some((t) => t.tableId === table.tableId),
        )
      )
        errors.push("table-not-frozen");
    }
    try {
      for (const d of parsed.documents) for (const location of d.evidence) checkLocation(location);
      for (const table of parsed.tables) {
        const sourceTable = documents
          .find((d) => d.source.sourceKey === table.sourceKey)
          ?.tables.find((t) => t.tableId === table.tableId);
        if (
          !sourceTable ||
          table.dataRows.end > sourceTable.rowCount ||
          table.headerRows.some((r) => r > sourceTable.rowCount) ||
          table.columns.some((column) => column.column > sourceTable.columnCount)
        )
          errors.push("table-range-invalid");
        for (const baseline of table.baselines ?? []) {
          for (const value of baseline.values) checkLocation(value);
          checkLocation(baseline.unitSource);
        }
        if (table.unitSource) checkLocation(table.unitSource);
        for (const column of table.wideValueColumns ?? []) {
          checkLocation(column.pointIdSource);
          if (column.unitSource) checkLocation(column.unitSource);
        }
      }
      for (const correction of parsed.corrections) {
        if (checkLocation(correction.target) !== correction.originalValue)
          errors.push("original-value-mismatch");
        checkLocation(correction.replacement);
      }
      for (const issue of parsed.issues)
        for (const location of issue.evidence) checkLocation(location);
    } catch {
      errors.push("source-position-invalid");
    }
    const terminalReasons = new Set(["source-not-frozen", "table-not-frozen"]);
    const rejectionClass = errors.some((code) => terminalReasons.has(code))
      ? "terminal"
      : "repairable";
    const checks = errors.map((reasonCode, index) => ({
      checkId: "ingestion-" + index,
      disposition: "rejected",
      reasonCode,
      evidenceReferences: [],
      rejectionClass: terminalReasons.has(reasonCode) ? "terminal" : "repairable",
    }));
    const validationArtifactRef = await this.#put(
      c,
      "agent-validation",
      "validation-" + hash(candidate).slice(0, 16),
      { checks },
      [ContentArtifactRefV1Schema.parse(task.envelope.frozenInputRef)],
    );
    return AgentValidationResultV1Schema.parse({
      schemaVersion: "1",
      disposition: errors.length ? "rejected" : "accepted",
      items: checks,
      ...(errors.length ? { rejectionClass } : {}),
      validationArtifactRef,
      validatedAt: c.at,
    });
  }
}
