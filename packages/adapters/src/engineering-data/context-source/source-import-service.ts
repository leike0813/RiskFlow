import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";

import { sql, type Kysely, type Selectable, type Transaction } from "kysely";
import { z } from "zod";

import { DomainEventV1Schema, type DomainEventV1 } from "@riskflow/contracts/events";
import {
  VersionReferenceSchema,
  MaterialOriginalRefV1Schema,
  MaterialParseResultRefV1Schema,
  type MaterialOriginalRefV1,
  type VersionReference,
} from "@riskflow/contracts/common";
import type { MaterialAccessDecisionV1 } from "@riskflow/core/access";
import { MaterialError } from "@riskflow/core/materials";
import type { PostgresMaterialStoreV1 } from "../../materials/postgres-material-store.js";
import type { MaterialParseResultV1 } from "@riskflow/contracts/materials";
import {
  SOURCE_IMPORT_LIMITS_V1,
  MaterialImportCommandV1Schema,
  MaterialImportQueryV1Schema,
  MaterialImportBatchV1Schema,
  MaterialImportResultV1Schema,
  type MaterialImportCommandV1,
  type MaterialImportQueryV1,
  type MaterialImportsPortV1,
  SourceImportBatchV1Schema,
  SourceImportCommandV1Schema,
  SourceImportQueryV1Schema,
  SourceImportResultV1Schema,
  SourceWorkspaceMetadataV1Schema,
  type SourceImportBatchV1,
  type SourceImportCommandV1,
  type SourceImportItemV1,
  type SourceImportQueryV1,
  type SourceImportResultV1,
  type SourceWorkspaceMetadataV1,
  type SourceWorkspaceSessionV1,
} from "@riskflow/contracts/engineering-workspace";
import {
  AuthorizationContextV1Schema,
  CommandCausalRefV1Schema,
  ContentArtifactRefV1Schema,
  ModuleErrorV1Schema,
  SourceVersionRefV1Schema,
  SourceIngestionWorkspaceRefV1Schema,
  type AuthorizationContextV1,
  type CommandCausalRefV1,
  type ContentArtifactRefV1,
  type SourceVersionRefV1,
  type SourceIngestionWorkspaceRefV1,
} from "@riskflow/contracts/ports";
import {
  ArtifactPutCommandV1Schema,
  makeArtifactError,
  type ArtifactStoreV1,
} from "@riskflow/core/artifacts";
import type { SourceImportsPortV1 } from "@riskflow/core/engineering-data/context-source";
import {
  AtomicCommandV1Schema,
  ConsumerResultV1Schema,
  type AtomicCommitV1,
  type ConsumerResultV1,
  type TransactionUnitV1,
} from "@riskflow/core/persistence";

import type { PostgresLocalIdentityAccess } from "../../auth/postgres-local-identity-access.js";
import { getPostgresTransaction, SYSTEM_NAMESPACE } from "../../postgres/transaction-unit.js";
import type { PostgresDatabase } from "../../postgres/types.js";

export const SOURCE_IMPORT_JOB_LEASE_MS_V1 = 180_000;
export const SOURCE_IMPORT_PROCESSING_EVENT_TYPE_V1 =
  "engineering.source-import-processing-requested.v1" as const;
// 草稿解析与正式登记共享 (batch,item,attempt) 唯一键，草稿使用独立负数命名空间。
const SOURCE_IMPORT_DRAFT_ATTEMPT_BASE_V1 = -1_000_000;

export interface SourceImportAuthorizeWorkInputV1 {
  readonly projectId: string;
  readonly batchId: string;
  readonly itemId: string;
  readonly jobId: string;
  readonly parentContext: AuthorizationContextV1;
  readonly causalCommandRef: CommandCausalRefV1;
  readonly metadata: SourceWorkspaceMetadataV1;
  readonly sourceVersionRef?: SourceVersionRefV1;
  readonly commandId: string;
  readonly issuedAt: string;
}

export interface SourceImportConversionRefsV1 {
  readonly conversionPolicyRef: VersionReference;
  readonly qualityPolicyRef: VersionReference;
  readonly converterDeploymentRef: VersionReference;
}

export interface SourceImportServiceOptionsV1 {
  readonly materials?: {
    readonly store: PostgresMaterialStoreV1;
    readonly catalog: Pick<import("@riskflow/core/materials").MaterialCatalogServiceV1, "execute">;
    readonly convert: (input: {
      principal: { actorId: string };
      requestId: string;
      originalRef: MaterialOriginalRefV1;
      parserRef: VersionReference;
      policyRef: VersionReference;
    }) => Promise<MaterialParseResultV1>;
  };
  readonly materialCatalog?: Pick<
    import("@riskflow/core/materials").MaterialCatalogServiceV1,
    "execute"
  >;
  readonly db: Kysely<PostgresDatabase>;
  readonly transactionUnit: TransactionUnitV1;
  readonly access: PostgresLocalIdentityAccess;
  readonly artifactStore: ArtifactStoreV1;
  readonly conversionRefs: SourceImportConversionRefsV1;
  readonly parseDraft?: (input: {
    projectId: string;
    ownerId: string;
    batchId: string;
    itemId: string;
    fileName: string;
    mediaType: string;
    sourceArtifactRef: ContentArtifactRefV1;
    authorization: AuthorizationContextV1;
    commandId: string;
  }) => Promise<ContentArtifactRefV1>;
  readonly onDraftBatchParsed?: (input: {
    projectId: string;
    ownerId: string;
    workspaceId: string;
    batch: SourceImportBatchV1;
  }) => Promise<SourceIngestionWorkspaceRefV1 | undefined>;
  readonly register: (input: {
    readonly projectId: string;
    readonly commandId: string;
    readonly idempotencyKey: string;
    readonly issuedAt: string;
    readonly authorization: AuthorizationContextV1;
    readonly metadata: SourceWorkspaceMetadataV1;
    readonly sourceArtifactRef: ContentArtifactRefV1;
    readonly fileName: string;
    readonly mediaType: string;
    readonly byteLength: number;
  }) => Promise<SourceVersionRefV1>;
  readonly parse: (input: {
    readonly projectId: string;
    readonly commandId: string;
    readonly idempotencyKey: string;
    readonly issuedAt: string;
    readonly authorization: AuthorizationContextV1;
    readonly sourceVersionRef: SourceVersionRefV1;
    readonly expectedRefs: SourceImportConversionRefsV1;
    readonly parsedBodyRef?: ContentArtifactRefV1;
  }) => Promise<void>;
  readonly revise: (
    request: SourceImportCommandV1 & SourceWorkspaceSessionV1,
  ) => Promise<SourceVersionRefV1>;
  readonly authorizeWork: (
    input: SourceImportAuthorizeWorkInputV1,
  ) => Promise<AuthorizationContextV1>;
}

export interface SourceImportRunOnceResultV1 {
  readonly processed: number;
  readonly succeeded: number;
  readonly failed: number;
}

export interface SourceImportDraftV1 {
  readonly item: SourceImportItemV1;
  readonly sourceArtifactRef: ContentArtifactRefV1;
}

const draftAutoAnalysis = z.strictObject({
  status: z.enum(["pending", "completed"]),
  generation: z.string().min(1),
  workspaceId: z.string().min(1).optional(),
  completedAt: z.iso.datetime({ offset: true }).optional(),
});

const storedBatchState = z
  .strictObject({
    batch: SourceImportBatchV1Schema,
    private: z.strictObject({
      artifactRefs: z.record(z.string(), ContentArtifactRefV1Schema),
      parentContext: AuthorizationContextV1Schema,
      draftAutoAnalysis: draftAutoAnalysis.optional(),
    }),
  })
  .superRefine((value, context) => {
    const itemIds = new Set(value.batch.items.map((item) => item.itemId));
    for (const itemId of Object.keys(value.private.artifactRefs)) {
      if (!itemIds.has(itemId))
        context.addIssue({
          code: "custom",
          path: ["private", "artifactRefs"],
          message: "unknown item",
        });
    }
    for (const item of value.batch.items) {
      const artifact = value.private.artifactRefs[item.itemId];
      if (item.uploaded !== (artifact !== undefined))
        context.addIssue({
          code: "custom",
          path: ["private", "artifactRefs"],
          message: "upload mismatch",
        });
    }
  });

type StoredBatchStateV1 = z.infer<typeof storedBatchState>;
type BatchRow = Selectable<PostgresDatabase["business.source_import_batches"]>;
type TransactionDb = Transaction<PostgresDatabase>;
type ProjectImportCommandV1 = SourceImportCommandV1 & {
  readonly projectId: string;
};

const workAuthorization = z.strictObject({
  commandId: z.string().min(1),
  idempotencyKey: z.string().min(1),
  issuedAt: z.iso.datetime({ offset: true }),
  authorization: AuthorizationContextV1Schema,
});
type WorkAuthorizationV1 = z.infer<typeof workAuthorization>;

const conversionRefs = z.strictObject({
  conversionPolicyRef: VersionReferenceSchema,
  qualityPolicyRef: VersionReferenceSchema,
  converterDeploymentRef: VersionReferenceSchema,
});

const jobPayload = z.strictObject({
  schemaVersion: z.literal("1"),
  mode: z.enum(["register", "draft-parse"]).optional(),
  batchId: z.string().min(1),
  itemId: z.string().min(1),
  jobId: z.string().min(1),
  projectId: z.string().min(1),
  ownerId: z.string().min(1),
  metadata: SourceWorkspaceMetadataV1Schema,
  sourceArtifactRef: ContentArtifactRefV1Schema,
  fileName: z.string().min(1),
  mediaType: z.string().min(1),
  byteLength: z.number().int().positive().max(SOURCE_IMPORT_LIMITS_V1.maxFileBytes),
  parse: z.boolean(),
  conversionRefs,
  parentContext: AuthorizationContextV1Schema,
  causalCommandRef: CommandCausalRefV1Schema,
  sourceVersionRef: SourceVersionRefV1Schema.optional(),
  parsedBodyRef: ContentArtifactRefV1Schema.optional(),
  registerWork: workAuthorization.optional(),
  parseWork: workAuthorization.optional(),
});
type JobPayloadV1 = z.infer<typeof jobPayload>;
interface ClaimedJobV1 {
  payload: JobPayloadV1;
  readonly jobId: string;
  leaseUntil: Date;
}

const materialBatchState = z.strictObject({
  kind: z.literal("material"),
  batch: MaterialImportBatchV1Schema,
});
type MaterialBatchState = z.infer<typeof materialBatchState>;
const materialJobPayload = z.strictObject({
  mode: z.literal("material-parse"),
  batchId: z.string().min(1),
  itemId: z.string().min(1),
  jobId: z.string().min(1),
  projectId: z.literal(SYSTEM_NAMESPACE),
  ownerId: z.string().min(1),
  sourceArtifactRef: ContentArtifactRefV1Schema,
  originalRef: MaterialOriginalRefV1Schema,
  parseResultRef: MaterialParseResultRefV1Schema,
  parserRef: VersionReferenceSchema,
  policyRef: VersionReferenceSchema,
  parentContext: AuthorizationContextV1Schema,
});
type MaterialClaim = {
  kind: "material";
  payload: z.infer<typeof materialJobPayload>;
  jobId: string;
  leaseUntil: Date;
};

const storedJobStatus = z.enum(["queued", "ready", "running", "succeeded", "failed"]);

const cursorSchema = z.strictObject({
  createdAt: z.iso.datetime({ offset: true }),
  batchId: z.string().min(1),
});

const jsonValue = (value: unknown): never => value as never;
const hash = (...parts: readonly string[]): string =>
  createHash("sha256").update(JSON.stringify(parts)).digest("hex");
const draftAutoGeneration = (batchId: string, revision: number): string =>
  "draft-auto-" + hash(batchId, String(revision)).slice(0, 40);
const draftAnalysisItems = (batch: SourceImportBatchV1): readonly SourceImportItemV1[] =>
  batch.items
    .filter(
      (item) =>
        item.uploaded && item.parseStatus === "succeeded" && item.parsedBodyRef !== undefined,
    )
    .sort((left, right) => left.itemId.localeCompare(right.itemId));
const draftAnalysisId = (
  projectId: string,
  ownerId: string,
  batchId: string,
  items: readonly SourceImportItemV1[],
): string =>
  "source-ingestion-auto-" +
  hash(
    projectId,
    ownerId,
    batchId,
    ...items.map((item) =>
      JSON.stringify({ itemId: item.itemId, parsedBodyRef: item.parsedBodyRef }),
    ),
  ).slice(0, 40);
const draftParseActive = (item: SourceImportItemV1): boolean =>
  item.parseStatus === "queued" || item.parseStatus === "running";
const draftBatchTerminal = (batch: SourceImportBatchV1): boolean =>
  batch.items.every(
    (item) => item.uploaded && (item.parseStatus === "succeeded" || item.parseStatus === "failed"),
  );
const leaseTime = (value: Date | string): number =>
  value instanceof Date ? value.getTime() : new Date(value).getTime();
const jobIdFor = (batchId: string, itemId: string, attempt: number): string =>
  "source-import-job-" + hash(batchId, itemId, String(attempt)).slice(0, 40);
const eventIdFor = (batchId: string, itemId: string, attempt: number): string =>
  "source-import-event-" + hash(batchId, itemId, String(attempt)).slice(0, 40);
const auditIdFor = (commandId: string): string =>
  "source-import-audit-" + hash(commandId).slice(0, 40);
const batchReference = (batchId: string, revision: number) => ({
  kind: "query-result" as const,
  reference: { entityId: batchId, versionId: String(revision) },
});
const stale = (commandId: string, batchId: string, expected: number, current: number) =>
  ModuleErrorV1Schema.parse({
    code: "STALE_VERSION",
    category: "concurrency",
    retryable: false,
    stageCode: "source-import.revision",
    occurredAt: new Date().toISOString(),
    causalRunId: commandId,
    targetRef: batchReference(batchId, expected),
    currentRef: batchReference(batchId, current),
  });
const accessDenied = () => makeArtifactError("ARTIFACT_ACCESS_DENIED", "source-import.owner");
const incomplete = () => new TypeError("SOURCE_METADATA_INCOMPLETE");
const invalidState = (detail: string) => new TypeError("SOURCE_IMPORT_" + detail);

const decodeOriginal = (contentBase64: string): Buffer => {
  if (contentBase64.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/u.test(contentBase64))
    throw new z.ZodError([
      {
        code: "custom",
        path: ["payload", "contentBase64"],
        message: "invalid base64",
      },
    ]);
  const bytes = Buffer.from(contentBase64, "base64");
  if (
    bytes.length === 0 ||
    bytes.length > SOURCE_IMPORT_LIMITS_V1.maxFileBytes ||
    bytes.toString("base64") !== contentBase64
  )
    throw makeArtifactError("ARTIFACT_TOO_LARGE", "source-import.size");
  return bytes;
};

const metadataComplete = (
  metadata: SourceWorkspaceMetadataV1,
): metadata is SourceWorkspaceMetadataV1 & {
  name: string;
  documentType: string;
  occurredAt: string;
  projectRevisionRef: NonNullable<SourceWorkspaceMetadataV1["projectRevisionRef"]>;
  spatialScopeRef: NonNullable<SourceWorkspaceMetadataV1["spatialScopeRef"]>;
} =>
  metadata.name !== undefined &&
  metadata.documentType !== undefined &&
  metadata.occurredAt !== undefined &&
  metadata.projectRevisionRef !== undefined &&
  metadata.spatialScopeRef !== undefined;

const sameConversionRefs = (
  left: SourceImportConversionRefsV1,
  right: SourceImportConversionRefsV1,
) =>
  left.conversionPolicyRef.entityId === right.conversionPolicyRef.entityId &&
  left.conversionPolicyRef.versionId === right.conversionPolicyRef.versionId &&
  left.qualityPolicyRef.entityId === right.qualityPolicyRef.entityId &&
  left.qualityPolicyRef.versionId === right.qualityPolicyRef.versionId &&
  left.converterDeploymentRef.entityId === right.converterDeploymentRef.entityId &&
  left.converterDeploymentRef.versionId === right.converterDeploymentRef.versionId;

const errorCode = (error: unknown): string => {
  if (error instanceof z.ZodError) return "SOURCE_IMPORT_CONTRACT_INVALID";
  if (typeof error === "object" && error !== null) {
    if (
      "details" in error &&
      typeof error.details === "object" &&
      error.details !== null &&
      "code" in error.details &&
      typeof error.details.code === "string"
    )
      return error.details.code;
    if ("code" in error && typeof error.code === "string") return error.code;
  }
  if (error instanceof Error && /^[A-Z][A-Z0-9_]*$/u.test(error.message)) return error.message;
  return "SOURCE_IMPORT_FAILED";
};

const parseState = (value: unknown): StoredBatchStateV1 => storedBatchState.parse(value);
const parseJob = (value: unknown): JobPayloadV1 => jobPayload.parse(value);

const processingEvent = (
  command: Pick<ProjectImportCommandV1, "projectId" | "commandId" | "idempotencyKey" | "issuedAt">,
  authorization: AuthorizationContextV1,
  auditEntryId: string,
  batchId: string,
  itemId: string,
  jobId: string,
  attempt: number,
  artifactRef: ContentArtifactRefV1,
  auditVersion: string,
): DomainEventV1 =>
  DomainEventV1Schema.parse({
    schemaVersion: "1",
    eventId: eventIdFor(batchId, itemId, attempt),
    eventType: SOURCE_IMPORT_PROCESSING_EVENT_TYPE_V1,
    eventVersion: 1,
    projectId: command.projectId,
    aggregateRef: artifactRef,
    occurredAt: command.issuedAt,
    recordedAt: new Date().toISOString(),
    causationId: command.commandId,
    correlationId: batchId,
    producerCommandId: command.commandId,
    idempotencyKey: command.idempotencyKey,
    authorizationContextRef: authorization.authorizationContextRef,
    auditTrailRef: {
      kind: "audit-trail",
      reference: { entityId: auditEntryId, versionId: auditVersion },
    },
    payload: { batchId, itemId, jobId },
  });

const consumerReceipt = (artifactRef: ContentArtifactRefV1, replayed: boolean): ConsumerResultV1 =>
  ConsumerResultV1Schema.parse({ resultRef: artifactRef, replayed });

/** 耐久草稿与逐项后台处理的唯一接缝；命令正文和 Cookie 均不进入批状态。 */
export class SourceImportServiceV1 implements SourceImportsPortV1 {
  #running = false;

  readonly materialImports: MaterialImportsPortV1 = {
    execute: (input) => this.#executeMaterial(input),
    read: (input) => this.#readMaterial(input),
  };

  constructor(private readonly options: SourceImportServiceOptionsV1) {}

  #materialOptions() {
    if (!this.options.materials) throw new MaterialError("BUSINESS_BLOCKED");
    return this.options.materials;
  }

  #materialAuthority(
    principal: { sessionToken: string } | { actorId: string },
    invocationId: string,
    materialIds: readonly string[] = [],
  ) {
    return this.options.access.authorizeMaterialBusinessAction({
      principal,
      ownerScope: { kind: "system" },
      capability: "material-library.maintain",
      materialIds,
      invocationId,
    });
  }

  #materialAtomic(
    command: MaterialImportCommandV1,
    access: MaterialAccessDecisionV1,
    payload: object,
  ) {
    return AtomicCommandV1Schema.parse({
      projectId: SYSTEM_NAMESPACE,
      commandKind: `materials.import.${command.payload.kind}.v1`,
      commandId: command.commandId,
      idempotencyKey: command.idempotencyKey,
      payload,
      actorRef: access.context.actorId,
      authorizationContextRef: access.context.authorizationContextRef,
      issuedAt: command.issuedAt,
    });
  }

  #materialCommit(
    command: MaterialImportCommandV1,
    access: MaterialAccessDecisionV1,
    resultRef: AtomicCommitV1["resultRef"],
    events: readonly DomainEventV1[] = [],
  ): AtomicCommitV1 {
    if (!("reference" in resultRef)) throw invalidState("RESULT_REFERENCE");
    return {
      resultRef,
      events: events.map((event) =>
        DomainEventV1Schema.parse({
          ...event,
          authorizationContextRef: access.context.authorizationContextRef,
          auditTrailRef: {
            kind: "audit-trail",
            reference: {
              entityId: auditIdFor(command.commandId),
              versionId: resultRef.reference.versionId,
            },
          },
        }),
      ),
      audit: {
        auditEntryId: auditIdFor(command.commandId),
        projectId: SYSTEM_NAMESPACE,
        action: `materials.import.${command.payload.kind}`,
        targetRef: resultRef,
        actorRef: access.context.actorId,
        authorizationContextRef: access.context.authorizationContextRef,
        version: resultRef.reference,
        commandId: command.commandId,
        idempotencyKey: command.idempotencyKey,
        occurredAt: command.issuedAt,
        recordedAt: new Date().toISOString(),
      },
    };
  }

  async #materialState(ownerId: string, batchId: string) {
    const row = await this.#readOwnedBatchRow(SYSTEM_NAMESPACE, ownerId, batchId);
    if (!row) throw accessDenied();
    return materialBatchState.parse(row.state);
  }

  async #executeMaterial(input: { sessionToken: string; command: MaterialImportCommandV1 }) {
    const services = this.#materialOptions();
    const command = MaterialImportCommandV1Schema.parse(input.command);
    const action = command.payload;
    const principal = { sessionToken: input.sessionToken };
    const access = await this.#materialAuthority(principal, command.commandId);
    const actorId = access.context.actorId;
    if (action.kind === "create-batch") {
      if (new Set(action.files.map((file) => file.itemId)).size !== action.files.length)
        throw invalidState("DUPLICATE_ITEM");
      if (
        action.files.reduce((sum, file) => sum + file.byteLength, 0) >
        SOURCE_IMPORT_LIMITS_V1.maxBatchBytes
      )
        throw makeArtifactError("ARTIFACT_TOO_LARGE", "material-import.batch-size");
      await this.options.transactionUnit.execute(
        this.#materialAtomic(command, access, { command, actorId }),
        async (context) => {
          if (!(await this.options.access.verifyMaterialAccessDecision(access, command.commandId)))
            throw accessDenied();
          const batch = MaterialImportBatchV1Schema.parse({
            batchId: action.batchId,
            revision: 1,
            createdAt: command.issuedAt,
            updatedAt: command.issuedAt,
            items: action.files.map((file) => ({
              ...file,
              uploaded: false,
              status: "draft",
              metadata: file.metadata ?? { name: file.fileName, documentType: "other" },
            })),
          });
          await getPostgresTransaction(context)
            .insertInto("business.source_import_batches")
            .values({
              batch_id: batch.batchId,
              project_id: SYSTEM_NAMESPACE,
              owner_id: actorId,
              state: jsonValue({ kind: "material", batch }),
              revision: 1,
              created_at: command.issuedAt,
              updated_at: command.issuedAt,
            })
            .execute();
          return this.#materialCommit(command, access, batchReference(batch.batchId, 1));
        },
      );
      return MaterialImportResultV1Schema.parse({
        kind: "batch",
        batch: (await this.#materialState(actorId, action.batchId)).batch,
      });
    }
    if (action.kind === "stage-file") {
      const bytes = decodeOriginal(action.contentBase64);
      const state = await this.#materialState(actorId, action.batchId);
      const item = state.batch.items.find((value) => value.itemId === action.itemId);
      if (!item) throw accessDenied();
      if (item.byteLength !== bytes.byteLength) throw invalidState("BYTE_LENGTH_MISMATCH");
      const materialId = `material-import-${hash(actorId, action.batchId, action.itemId).slice(0, 40)}`;
      const catalog = (
        suffix: string,
        operation: import("@riskflow/contracts/materials").MaterialCatalogMutationCommandV1["action"],
      ) =>
        services.catalog.execute({
          principal,
          ownerScope: { kind: "system" },
          command: {
            schemaVersion: "1",
            commandId: `${materialId}:${suffix}`,
            idempotencyKey: `${materialId}:${suffix}`,
            issuedAt: state.batch.createdAt,
            action: operation,
          },
        });
      await catalog("create", {
        kind: "create-material",
        materialId,
        category: item.category,
        fileName: item.fileName,
      });
      const writeAccess = await this.#materialAuthority(
        principal,
        `${command.commandId}:original`,
        [materialId],
      );
      const stored = await this.options.artifactStore.put(
        ArtifactPutCommandV1Schema.parse({
          schemaVersion: "1",
          commandId: `${command.commandId}:original`,
          idempotencyKey: `${command.idempotencyKey}:original`,
          projectId: SYSTEM_NAMESPACE,
          actorId,
          issuedAt: command.issuedAt,
          authorization: writeAccess.context,
          requiredCapability: "material-library.maintain",
          materialAccessDecisions: [writeAccess],
          artifactId: `${materialId}:original`,
          artifactKind: "content",
          purposeCode: "engineering-data.register-source-delivery",
          mediaType: item.mediaType,
          parentArtifactRefs: [],
          evidenceReferences: [],
          additionalSpatialScopeRefs: [],
          additionalSourceAccessGrantRefs: [],
        }),
        (async function* () {
          yield bytes;
        })(),
      );
      const artifactRef = ContentArtifactRefV1Schema.parse(stored.artifactRef);
      const registered = await catalog("register", {
        kind: "register-original",
        materialId,
        expectedRevision: 1,
        artifactRef,
        fileName: item.fileName,
      });
      const originalRef = MaterialOriginalRefV1Schema.parse(registered.resultRef);
      await catalog("metadata", {
        kind: "revise-metadata",
        materialId,
        expectedRevision: 2,
        metadata: item.metadata,
      });
      await this.options.transactionUnit.execute(
        this.#materialAtomic(command, access, {
          actorId,
          batchId: action.batchId,
          itemId: action.itemId,
          originalRef,
          artifactRef,
        }),
        async (context) => {
          if (
            !(await this.options.access.verifyMaterialAccessDecision(
              writeAccess,
              command.commandId,
            ))
          )
            throw accessDenied();
          const tx = getPostgresTransaction(context);
          const row = await this.#lockedBatch(tx, SYSTEM_NAMESPACE, actorId, action.batchId);
          const current = materialBatchState.parse(row.state);
          const target = current.batch.items.find((value) => value.itemId === action.itemId);
          if (!target || target.uploaded) throw invalidState("ITEM_ALREADY_UPLOADED");
          const event = await this.#queueMaterialParse(
            context,
            command,
            writeAccess,
            current,
            action.itemId,
            originalRef,
            artifactRef,
          );
          await this.#writeState(tx, row, current);
          return this.#materialCommit(
            command,
            access,
            batchReference(action.batchId, current.batch.revision),
            [event],
          );
        },
      );
      return MaterialImportResultV1Schema.parse({
        kind: "batch",
        batch: (await this.#materialState(actorId, action.batchId)).batch,
      });
    }
    if (action.kind === "retry-items") {
      await this.options.transactionUnit.execute(
        this.#materialAtomic(command, access, { actorId, command }),
        async (context) => {
          if (!(await this.options.access.verifyMaterialAccessDecision(access, command.commandId)))
            throw accessDenied();
          const tx = getPostgresTransaction(context);
          const row = await this.#lockedBatch(tx, SYSTEM_NAMESPACE, actorId, action.batchId);
          const state = materialBatchState.parse(row.state);
          if (state.batch.revision !== action.expectedRevision)
            throw stale(
              command.commandId,
              action.batchId,
              action.expectedRevision,
              state.batch.revision,
            );
          const events: DomainEventV1[] = [];
          for (const itemId of action.itemIds) {
            const item = state.batch.items.find((value) => value.itemId === itemId);
            if (item?.status !== "failed" || !item.originalRef)
              throw invalidState("ITEM_NOT_FAILED");
            const original = await services.store.readOriginal(item.originalRef);
            if (!original || original.ownerScope.kind !== "system") throw accessDenied();
            const currentAccess = await this.#materialAuthority(
              principal,
              `${command.commandId}:${itemId}`,
              [original.materialId],
            );
            events.push(
              await this.#queueMaterialParse(
                context,
                command,
                currentAccess,
                state,
                itemId,
                original.originalRef,
                original.artifactRef,
              ),
            );
          }
          await this.#writeState(tx, row, state);
          return this.#materialCommit(
            command,
            access,
            batchReference(action.batchId, state.batch.revision),
            events,
          );
        },
      );
      return MaterialImportResultV1Schema.parse({
        kind: "batch",
        batch: (await this.#materialState(actorId, action.batchId)).batch,
      });
    }
    const original = await services.store.readOriginal(action.originalRef);
    const item = original ? await services.store.readItem(original.materialId) : undefined;
    const metadata = original ? await services.store.readMetadata(original.materialId) : undefined;
    if (
      original?.ownerScope.kind !== "system" ||
      !item ||
      !metadata ||
      (item.category !== "standard" && item.category !== "reference")
    )
      throw accessDenied();
    const currentAccess = await this.#materialAuthority(principal, `${command.commandId}:parse`, [
      original.materialId,
    ]);
    const receipt = await this.options.transactionUnit.execute(
      this.#materialAtomic(command, access, { actorId, command }),
      async (context) => {
        if (
          !(await this.options.access.verifyMaterialAccessDecision(
            currentAccess,
            command.commandId,
          ))
        )
          throw accessDenied();
        const batchId = `material-reparse-${hash(actorId, command.commandId).slice(0, 40)}`;
        const state = materialBatchState.parse({
          kind: "material",
          batch: {
            batchId,
            revision: 1,
            createdAt: command.issuedAt,
            updatedAt: command.issuedAt,
            items: [
              {
                itemId: original.materialId,
                category: item.category,
                fileName: original.fileName ?? metadata.name,
                mediaType: original.mediaType,
                byteLength: original.byteLength,
                metadata: { name: metadata.name, documentType: "other" },
                status: "draft",
                uploaded: true,
                materialId: original.materialId,
                originalRef: original.originalRef,
              },
            ],
          },
        });
        const event = await this.#queueMaterialParse(
          context,
          command,
          currentAccess,
          state,
          original.materialId,
          original.originalRef,
          original.artifactRef,
          true,
        );
        return this.#materialCommit(command, access, state.batch.items[0]!.parseResultRef!, [
          event,
        ]);
      },
    );
    const parsed = await services.store.readParseResult(
      MaterialParseResultRefV1Schema.parse(receipt.resultRef),
    );
    return MaterialImportResultV1Schema.parse({ kind: "parse", parseResult: parsed });
  }

  async #queueMaterialParse(
    context: import("@riskflow/core/persistence").TransactionContextV1,
    command: MaterialImportCommandV1,
    access: MaterialAccessDecisionV1,
    state: MaterialBatchState,
    itemId: string,
    originalRef: MaterialOriginalRefV1,
    sourceArtifactRef: ContentArtifactRefV1,
    createBatch = false,
  ) {
    const tx = getPostgresTransaction(context);
    const requestId = `material-parse-${hash(access.context.actorId, command.commandId, itemId).slice(0, 40)}`;
    const parse = await this.#materialOptions().store.beginMaterialParse(context, {
      ownerScope: { kind: "system" },
      originalRef,
      parserRef: this.options.conversionRefs.converterDeploymentRef,
      policyRef: this.options.conversionRefs.conversionPolicyRef,
      requestId,
      requestedAt: command.issuedAt,
    });
    const jobId = jobIdFor(state.batch.batchId, itemId, parse.requestSequence);
    const payload = materialJobPayload.parse({
      mode: "material-parse",
      batchId: state.batch.batchId,
      itemId,
      jobId,
      projectId: SYSTEM_NAMESPACE,
      ownerId: access.context.actorId,
      originalRef,
      sourceArtifactRef,
      parseResultRef: parse.parseResultRef,
      parserRef: parse.parserRef,
      policyRef: parse.policyRef,
      parentContext: access.context,
    });
    state.batch = {
      ...state.batch,
      revision: state.batch.revision + 1,
      updatedAt: command.issuedAt,
      items: state.batch.items.map((item) =>
        item.itemId === itemId
          ? {
              ...item,
              materialId: originalRef.reference.entityId,
              originalRef,
              parseResultRef: parse.parseResultRef,
              uploaded: true,
              status: "queued",
              error: undefined,
            }
          : item,
      ),
    };
    if (createBatch)
      await tx
        .insertInto("business.source_import_batches")
        .values({
          batch_id: state.batch.batchId,
          project_id: SYSTEM_NAMESPACE,
          owner_id: access.context.actorId,
          state: jsonValue(state),
          revision: state.batch.revision,
          created_at: command.issuedAt,
          updated_at: command.issuedAt,
        })
        .execute();
    await tx
      .insertInto("business.source_import_jobs")
      .values({
        job_id: jobId,
        batch_id: state.batch.batchId,
        item_id: itemId,
        project_id: SYSTEM_NAMESPACE,
        owner_id: access.context.actorId,
        attempt: parse.requestSequence,
        status: "queued",
        payload: jsonValue(payload),
        created_at: command.issuedAt,
        updated_at: command.issuedAt,
      })
      .execute();
    return processingEvent(
      { ...command, projectId: SYSTEM_NAMESPACE },
      access.context,
      auditIdFor(command.commandId),
      state.batch.batchId,
      itemId,
      jobId,
      parse.requestSequence,
      sourceArtifactRef,
      String(state.batch.revision),
    );
  }

  async #readMaterial(input: {
    sessionToken: string;
    invocationId: string;
    query: MaterialImportQueryV1;
  }) {
    this.#materialOptions();
    const query = MaterialImportQueryV1Schema.parse(input.query);
    const access = await this.#materialAuthority(
      { sessionToken: input.sessionToken },
      input.invocationId,
    );
    const ownerId = access.context.actorId;
    if (query.kind === "batch")
      return MaterialImportResultV1Schema.parse({
        kind: "batch",
        batch: (await this.#materialState(ownerId, query.batchId)).batch,
      });
    let cursor: string | undefined;
    if (query.cursor) {
      try {
        const value = JSON.parse(Buffer.from(query.cursor, "base64url").toString("utf8"));
        if (value.ownerId !== ownerId || value.kind !== "material-batches")
          throw new Error("binding");
        cursor = Buffer.from(JSON.stringify(cursorSchema.parse(value.position))).toString(
          "base64url",
        );
      } catch {
        throw new MaterialError("BUSINESS_BLOCKED");
      }
    }
    const rows = await this.#listRows(SYSTEM_NAMESPACE, ownerId, cursor, query.limit);
    const last = rows[query.limit - 1];
    return MaterialImportResultV1Schema.parse({
      kind: "batches",
      items: rows.slice(0, query.limit).map((row) => materialBatchState.parse(row.state).batch),
      ...(rows.length > query.limit && last
        ? {
            nextCursor: Buffer.from(
              JSON.stringify({
                kind: "material-batches",
                ownerId,
                position: {
                  batchId: last.batch_id,
                  createdAt: new Date(last.created_at).toISOString(),
                },
              }),
            ).toString("base64url"),
          }
        : {}),
    });
  }

  async #runMaterialJob(claim: MaterialClaim): Promise<SourceImportRunOnceResultV1> {
    const { payload } = claim;
    let authority: MaterialAccessDecisionV1 | undefined;
    let failure: string | undefined;
    try {
      authority = await this.#materialAuthority(
        { actorId: payload.ownerId },
        `${claim.jobId}:execute`,
        [payload.originalRef.reference.entityId],
      );
      const result = await this.#materialOptions().convert({
        principal: { actorId: payload.ownerId },
        requestId: payload.parseResultRef.reference.entityId,
        originalRef: payload.originalRef,
        parserRef: payload.parserRef,
        policyRef: payload.policyRef,
      });
      if (result.status !== "succeeded")
        failure = result.status === "failed" ? result.errorCode : "MATERIAL_PARSE_NOT_COMPLETED";
    } catch (cause) {
      failure = errorCode(cause);
    }
    // 失败记账保留原请求主体；撤权后只允许记失败，不授权正文或成功结果。
    const authorization = authority?.context ?? payload.parentContext;
    const commandId = `${claim.jobId}:finished`;
    await this.options.transactionUnit.execute(
      AtomicCommandV1Schema.parse({
        projectId: SYSTEM_NAMESPACE,
        commandKind: "materials.import.parse-finished.v1",
        commandId,
        idempotencyKey: commandId,
        actorRef: payload.ownerId,
        authorizationContextRef: authorization.authorizationContextRef,
        payload: {
          jobId: claim.jobId,
          parseResultRef: payload.parseResultRef,
          ...(failure ? { failure } : {}),
        },
      }),
      async (context) => {
        if (
          !failure &&
          (!authority ||
            !(await this.options.access.verifyMaterialAccessDecision(authority, commandId)))
        )
          throw accessDenied();
        const tx = getPostgresTransaction(context);
        const row = await tx
          .selectFrom("business.source_import_jobs")
          .selectAll()
          .where("job_id", "=", claim.jobId)
          .forUpdate()
          .executeTakeFirst();
        if (
          !row ||
          row.status !== "running" ||
          row.lease_until === null ||
          leaseTime(row.lease_until) !== claim.leaseUntil.getTime()
        )
          throw invalidState("JOB_LEASE_LOST");
        const batch = await this.#lockedBatch(
          tx,
          SYSTEM_NAMESPACE,
          payload.ownerId,
          payload.batchId,
        );
        const state = materialBatchState.parse(batch.state);
        state.batch = {
          ...state.batch,
          revision: state.batch.revision + 1,
          updatedAt: new Date().toISOString(),
          items: state.batch.items.map((item) =>
            item.itemId === payload.itemId
              ? {
                  ...item,
                  status: failure ? "failed" : "succeeded",
                  ...(failure ? { error: { code: failure } } : {}),
                }
              : item,
          ),
        };
        await this.#writeState(tx, batch, state);
        await tx
          .updateTable("business.source_import_jobs")
          .set({
            status: failure ? "failed" : "succeeded",
            lease_until: null,
            updated_at: new Date(),
          })
          .where("job_id", "=", claim.jobId)
          .execute();
        return {
          resultRef: payload.parseResultRef,
          events: [],
          audit: {
            auditEntryId: auditIdFor(commandId),
            projectId: SYSTEM_NAMESPACE,
            action: failure ? "materials.import.parse-failed" : "materials.import.parse-completed",
            targetRef: payload.parseResultRef,
            actorRef: payload.ownerId,
            authorizationContextRef: authorization.authorizationContextRef,
            version: payload.parseResultRef.reference,
            commandId,
            idempotencyKey: commandId,
            occurredAt: new Date().toISOString(),
            recordedAt: new Date().toISOString(),
          },
        };
      },
    );
    return { processed: 1, succeeded: failure ? 0 : 1, failed: failure ? 1 : 0 };
  }

  async execute(
    request: SourceImportCommandV1 & SourceWorkspaceSessionV1,
  ): Promise<SourceImportResultV1> {
    const command: ProjectImportCommandV1 = {
      ...SourceImportCommandV1Schema.parse({
        schemaVersion: request.schemaVersion,
        commandId: request.commandId,
        idempotencyKey: request.idempotencyKey,
        issuedAt: request.issuedAt,
        payload: request.payload,
      }),
      projectId: request.projectId,
    };
    if (
      command.payload.kind === "revise-placement" ||
      command.payload.kind === "record-parse-correction"
    ) {
      if (!this.options.materialCatalog) throw new TypeError("MATERIAL_CATALOG_UNAVAILABLE");
      const receipt = await this.options.materialCatalog.execute({
        principal: { sessionToken: request.sessionToken },
        ownerScope: { kind: "project", projectId: request.projectId },
        command: {
          schemaVersion: command.schemaVersion,
          commandId: command.commandId,
          idempotencyKey: command.idempotencyKey,
          issuedAt: command.issuedAt,
          action: command.payload,
        },
      });
      if (receipt.resultRef.kind !== "material-item")
        throw new TypeError("MATERIAL_REVISION_REFERENCE_MISMATCH");
      return SourceImportResultV1Schema.parse({
        kind: "succeeded",
        result: {
          kind: "material-revision",
          resultRef: {
            kind:
              command.payload.kind === "revise-placement"
                ? "material-placement"
                : "material-parse-correction",
            reference:
              command.payload.kind === "revise-placement"
                ? receipt.resultRef.reference
                : { entityId: command.commandId, versionId: "1" },
          },
        },
      });
    }
    if (command.payload.kind === "revise-source") {
      const sourceVersionRef = await this.options.revise({
        ...command,
        projectId: request.projectId,
        sessionToken: request.sessionToken,
      });
      return SourceImportResultV1Schema.parse({
        kind: "succeeded",
        result: { kind: "revision", sourceVersionRef },
      });
    }
    const decision = await this.#authorizeHuman(
      request,
      command.commandId,
      command.issuedAt,
      "engineering-data.register-source-delivery",
    );
    const ownerId = decision.context.actorId;
    switch (command.payload.kind) {
      case "create-batch":
        await this.#createBatch(command, decision.context);
        return this.#batchResult(command.projectId, ownerId, command.payload.batchId);
      case "stage-file":
        await this.#stageFile(command, decision.context);
        return this.#batchResult(command.projectId, ownerId, command.payload.batchId);
      case "update-items":
        await this.#updateItems(command, decision.context);
        return this.#batchResult(command.projectId, ownerId, command.payload.batchId);
      case "discard-items":
        await this.#discardItems(command, decision.context);
        return this.#batchResult(command.projectId, ownerId, command.payload.batchId);
      case "commit-batch":
        await this.#commitBatch(command, decision.context);
        return this.#batchResult(command.projectId, ownerId, command.payload.batchId);
      case "retry-items":
        await this.#retryItems(command, decision.context);
        return this.#batchResult(command.projectId, ownerId, command.payload.batchId);
    }
  }

  async read(
    request: SourceImportQueryV1 & SourceWorkspaceSessionV1,
  ): Promise<SourceImportResultV1> {
    const query = SourceImportQueryV1Schema.parse({
      queryId: request.queryId,
      requestedAt: request.requestedAt,
      payload: request.payload,
    });
    const decision = await this.#authorizeHuman(
      request,
      query.queryId,
      query.requestedAt,
      "engineering-data.source-catalog",
    );
    if (query.payload.kind === "batch")
      return this.#batchResult(request.projectId, decision.context.actorId, query.payload.batchId);
    const rows = await this.#listRows(
      request.projectId,
      decision.context.actorId,
      query.payload.cursor,
    );
    const batches = rows
      .slice(0, SOURCE_IMPORT_LIMITS_V1.maxFiles)
      .map((row) => this.#batchFromRow(row));
    const last = rows.length > SOURCE_IMPORT_LIMITS_V1.maxFiles ? batches.at(-1) : undefined;
    return SourceImportResultV1Schema.parse({
      kind: "succeeded",
      result: {
        kind: "batches",
        batches,
        ...(last === undefined
          ? {}
          : {
              nextCursor: Buffer.from(
                JSON.stringify({
                  createdAt: last.createdAt,
                  batchId: last.batchId,
                }),
              ).toString("base64url"),
            }),
      },
    });
  }

  /** 草稿原件读取只认精确的工程与创建者；不通过公开查询暴露其它归属。 */
  async getDraft(
    projectId: string,
    ownerId: string,
    batchId: string,
    itemId: string,
  ): Promise<SourceImportDraftV1> {
    const row = await this.#readOwnedBatchRow(projectId, ownerId, batchId);
    if (row === undefined) throw accessDenied();
    const state = this.#stateFromRow(row);
    const item = state.batch.items.find((candidate) => candidate.itemId === itemId);
    const sourceArtifactRef = state.private.artifactRefs[itemId];
    if (item === undefined || sourceArtifactRef === undefined) throw accessDenied();
    return { item, sourceArtifactRef };
  }

  /** Outbox 消费者只把每个已提交项推进为可执行，并在同一事务内形成耐久事实。 */
  async consume(event: DomainEventV1): Promise<ConsumerResultV1> {
    const parsed = DomainEventV1Schema.parse(event);
    if (parsed.eventType !== SOURCE_IMPORT_PROCESSING_EVENT_TYPE_V1)
      throw invalidState("EVENT_UNSUPPORTED");
    const target = parsed;
    return this.options.db.transaction().execute(async (transaction) => {
      const row = await transaction
        .selectFrom("business.source_import_jobs")
        .selectAll()
        .where("job_id", "=", target.payload.jobId)
        .forUpdate()
        .executeTakeFirst();
      if (
        row === undefined ||
        row.batch_id !== target.payload.batchId ||
        row.item_id !== target.payload.itemId ||
        row.project_id !== target.projectId
      )
        throw invalidState("EVENT_JOB_MISMATCH");
      const payload = z.union([jobPayload, materialJobPayload]).parse(row.payload);
      const status = storedJobStatus.parse(row.status);
      if (status === "queued") {
        await transaction
          .updateTable("business.source_import_jobs")
          .set({ status: "ready", updated_at: new Date() })
          .where("job_id", "=", row.job_id)
          .where("status", "=", "queued")
          .execute();
        return consumerReceipt(payload.sourceArtifactRef, false);
      }
      return consumerReceipt(payload.sourceArtifactRef, true);
    });
  }

  /** 每轮至多处理一个可执行项；宿主循环调用即可跨项继续且保持单并发。 */
  async runOnce(): Promise<SourceImportRunOnceResultV1> {
    if (this.#running) return { processed: 0, succeeded: 0, failed: 0 };
    this.#running = true;
    try {
      await this.#runDraftAutoAnalysis();
      const claimed = await this.#claimNextJob();
      if (claimed === undefined) return { processed: 0, succeeded: 0, failed: 0 };
      if (claimed.kind === "material") return await this.#runMaterialJob(claimed);
      try {
        await this.#processJob(claimed);
        const finished = await this.#finishJob(claimed, undefined);
        await this.#runDraftAutoAnalysis();
        return finished
          ? { processed: 1, succeeded: 1, failed: 0 }
          : { processed: 0, succeeded: 0, failed: 0 };
      } catch (error) {
        const finished = await this.#finishJob(claimed, errorCode(error));
        await this.#runDraftAutoAnalysis();
        return finished
          ? { processed: 1, succeeded: 0, failed: 1 }
          : { processed: 0, succeeded: 0, failed: 0 };
      }
    } finally {
      this.#running = false;
    }
  }

  async #authorizeHuman(
    request: { readonly projectId: string; readonly sessionToken: string },
    invocationId: string,
    issuedAt: string,
    branch: "engineering-data.register-source-delivery" | "engineering-data.source-catalog",
  ) {
    const decision = await this.options.access.authorize({
      invocationId,
      projectId: request.projectId,
      branch,
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
      requestedAt: issuedAt,
      invocation: { kind: "human-session", sessionToken: request.sessionToken },
    });
    if (decision.redacted) throw accessDenied();
    return decision;
  }

  #atomic(command: ProjectImportCommandV1, authorization: AuthorizationContextV1, payload: object) {
    return AtomicCommandV1Schema.parse({
      projectId: command.projectId,
      commandKind: this.#commandKind(command),
      commandId: command.commandId,
      idempotencyKey: command.idempotencyKey,
      payload,
      actorRef: authorization.actorId,
      authorizationContextRef: authorization.authorizationContextRef,
      issuedAt: command.issuedAt,
    });
  }

  #commandKind(command: ProjectImportCommandV1) {
    return "engineering-data.source-import." + command.payload.kind + ".v1";
  }

  async #isReplay(command: ProjectImportCommandV1): Promise<boolean> {
    const receipt = await this.options.db
      .selectFrom("business.command_receipts")
      .select("command_id")
      .where("project_id", "=", command.projectId)
      .where("command_kind", "=", this.#commandKind(command))
      .where("idempotency_key", "=", command.idempotencyKey)
      .where("completed_at", "is not", null)
      .executeTakeFirst();
    return receipt !== undefined;
  }

  #commit(
    command: ProjectImportCommandV1,
    authorization: AuthorizationContextV1,
    batchId: string,
    revision: number,
    events: readonly DomainEventV1[] = [],
  ): AtomicCommitV1 {
    const target = batchReference(batchId, revision);
    return {
      resultRef: target,
      audit: {
        auditEntryId: auditIdFor(command.commandId),
        projectId: command.projectId,
        action: "engineering-data.source-import." + command.payload.kind,
        targetRef: target,
        actorRef: authorization.actorId,
        authorizationContextRef: authorization.authorizationContextRef,
        occurredAt: command.issuedAt,
        recordedAt: new Date().toISOString(),
        version: target.reference,
        commandId: command.commandId,
        idempotencyKey: command.idempotencyKey,
      },
      events: [...events],
    };
  }

  async #createBatch(command: ProjectImportCommandV1, authorization: AuthorizationContextV1) {
    if (command.payload.kind !== "create-batch") throw invalidState("COMMAND_KIND");
    const p = command.payload;
    if (new Set(p.files.map((file) => file.itemId)).size !== p.files.length)
      throw invalidState("DUPLICATE_ITEM");
    if (
      p.files.reduce((total, file) => total + file.byteLength, 0) >
      SOURCE_IMPORT_LIMITS_V1.maxBatchBytes
    )
      throw makeArtifactError("ARTIFACT_TOO_LARGE", "source-import.batch-size");
    await this.options.transactionUnit.execute(
      this.#atomic(command, authorization, {
        batchId: p.batchId,
        itemCount: p.files.length,
        byteLength: p.files.reduce((total, file) => total + file.byteLength, 0),
      }),
      async (context) => {
        const transaction = getPostgresTransaction(context);
        const existing = await transaction
          .selectFrom("business.source_import_batches")
          .select("batch_id")
          .where("batch_id", "=", p.batchId)
          .executeTakeFirst();
        if (existing !== undefined) throw invalidState("BATCH_EXISTS");
        const now = command.issuedAt;
        const batch: SourceImportBatchV1 = {
          batchId: p.batchId,
          revision: 1,
          createdAt: now,
          updatedAt: now,
          items: p.files.map((file) => ({
            itemId: file.itemId,
            fileName: file.fileName,
            mediaType: file.mediaType,
            byteLength: file.byteLength,
            metadata: { name: file.fileName },
            status: "draft",
            uploaded: false,
          })),
        };
        const state: StoredBatchStateV1 = {
          batch,
          private: { artifactRefs: {}, parentContext: authorization },
        };
        await transaction
          .insertInto("business.source_import_batches")
          .values({
            batch_id: p.batchId,
            project_id: command.projectId,
            owner_id: authorization.actorId,
            state: jsonValue(state),
            revision: 1,
            created_at: now,
            updated_at: now,
          })
          .execute();
        return this.#commit(command, authorization, p.batchId, 1);
      },
    );
  }

  async #stageFile(command: ProjectImportCommandV1, authorization: AuthorizationContextV1) {
    if (command.payload.kind !== "stage-file") throw invalidState("COMMAND_KIND");
    const p = command.payload;
    const bytes = decodeOriginal(p.contentBase64);
    const before = await this.#readOwnedBatchRow(
      command.projectId,
      authorization.actorId,
      p.batchId,
    );
    if (before === undefined) throw accessDenied();
    const beforeState = this.#stateFromRow(before);
    const item = beforeState.batch.items.find((candidate) => candidate.itemId === p.itemId);
    if (item === undefined) throw accessDenied();
    if (item.byteLength !== bytes.byteLength) throw invalidState("BYTE_LENGTH_MISMATCH");
    const stored = await this.options.artifactStore.put(
      ArtifactPutCommandV1Schema.parse({
        schemaVersion: "1",
        commandId: command.commandId + ":original",
        idempotencyKey: command.idempotencyKey + ":original",
        projectId: command.projectId,
        actorId: authorization.actorId,
        issuedAt: command.issuedAt,
        authorization,
        requiredCapability: "engineering-data.write",
        artifactId:
          "source-import-original-" + hash(command.projectId, p.batchId, p.itemId).slice(0, 40),
        artifactKind: "content",
        purposeCode: "engineering-data.register-source-delivery",
        mediaType: item.mediaType,
        parentArtifactRefs: [],
        evidenceReferences: [],
        additionalSpatialScopeRefs: [],
        additionalSourceAccessGrantRefs: [],
      }),
      (async function* () {
        yield bytes;
      })(),
    );
    const artifactRef = ContentArtifactRefV1Schema.parse(stored.artifactRef);
    await this.options.transactionUnit.execute(
      this.#atomic(command, authorization, {
        batchId: p.batchId,
        itemId: p.itemId,
        byteLength: bytes.byteLength,
        contentSha256: artifactRef.reference.versionId,
      }),
      async (context) => {
        const transaction = getPostgresTransaction(context);
        const row = await this.#lockedBatch(
          transaction,
          command.projectId,
          authorization.actorId,
          p.batchId,
        );
        const state = this.#stateFromRow(row);
        const current = state.batch.items.find((candidate) => candidate.itemId === p.itemId);
        if (current === undefined) throw accessDenied();
        const existing = state.private.artifactRefs[p.itemId];
        if (existing !== undefined) {
          if (JSON.stringify(existing) === JSON.stringify(artifactRef))
            return this.#commit(command, authorization, p.batchId, state.batch.revision);
          throw invalidState("ITEM_ALREADY_UPLOADED");
        }
        if (current.status !== "draft" || current.uploaded) throw invalidState("ITEM_NOT_DRAFT");
        const next: StoredBatchStateV1 = {
          ...state,
          batch: {
            ...state.batch,
            revision: state.batch.revision + 1,
            updatedAt: new Date().toISOString(),
            items: state.batch.items.map((value) =>
              value.itemId === p.itemId
                ? {
                    ...value,
                    uploaded: true,
                    ...(this.options.parseDraft ? { parseStatus: "queued" as const } : {}),
                  }
                : value,
            ),
          },
          private: {
            ...state.private,
            artifactRefs: {
              ...state.private.artifactRefs,
              [p.itemId]: artifactRef,
            },
            ...(this.options.parseDraft
              ? {
                  draftAutoAnalysis: {
                    status: "pending" as const,
                    generation: draftAutoGeneration(p.batchId, state.batch.revision + 1),
                  },
                }
              : {}),
          },
        };
        if (this.options.parseDraft) {
          const jobId = "source-import-draft-" + hash(p.batchId, p.itemId).slice(0, 40);
          const payload: JobPayloadV1 = {
            schemaVersion: "1",
            mode: "draft-parse",
            batchId: p.batchId,
            itemId: p.itemId,
            jobId,
            projectId: command.projectId,
            ownerId: authorization.actorId,
            metadata: current.metadata,
            sourceArtifactRef: artifactRef,
            fileName: current.fileName,
            mediaType: current.mediaType,
            byteLength: current.byteLength,
            parse: true,
            conversionRefs: this.options.conversionRefs,
            parentContext: authorization,
            causalCommandRef: {
              kind: "command",
              commandId: command.commandId,
              authorizationContextRef: authorization.authorizationContextRef,
            },
          };
          await transaction
            .insertInto("business.source_import_jobs")
            .values({
              job_id: jobId,
              batch_id: p.batchId,
              item_id: p.itemId,
              project_id: command.projectId,
              owner_id: authorization.actorId,
              attempt: SOURCE_IMPORT_DRAFT_ATTEMPT_BASE_V1,
              status: "queued",
              payload: jsonValue(payload),
              lease_until: null,
              created_at: command.issuedAt,
              updated_at: command.issuedAt,
            })
            .execute();
          await this.#writeState(transaction, row, next);
          return this.#commit(command, authorization, p.batchId, next.batch.revision, [
            processingEvent(
              command,
              authorization,
              auditIdFor(command.commandId),
              p.batchId,
              p.itemId,
              jobId,
              SOURCE_IMPORT_DRAFT_ATTEMPT_BASE_V1,
              artifactRef,
              String(next.batch.revision),
            ),
          ]);
        }
        await this.#writeState(transaction, row, next);
        return this.#commit(command, authorization, p.batchId, next.batch.revision);
      },
    );
  }

  async #updateItems(command: ProjectImportCommandV1, authorization: AuthorizationContextV1) {
    if (command.payload.kind !== "update-items") throw invalidState("COMMAND_KIND");
    const p = command.payload;
    if (new Set(p.items.map((item) => item.itemId)).size !== p.items.length)
      throw invalidState("DUPLICATE_ITEM");
    if (!(await this.#isReplay(command)))
      await this.#precheckItems(
        command,
        authorization,
        p.batchId,
        p.expectedRevision,
        p.items.map((item) => item.itemId),
        (item) => {
          if (item.status !== "draft") throw invalidState("ITEM_NOT_DRAFT");
        },
      );
    await this.options.transactionUnit.execute(
      this.#atomic(command, authorization, {
        batchId: p.batchId,
        expectedRevision: p.expectedRevision,
        itemIds: p.items.map((item) => item.itemId),
      }),
      async (context) => {
        const transaction = getPostgresTransaction(context);
        const row = await this.#lockedBatch(
          transaction,
          command.projectId,
          authorization.actorId,
          p.batchId,
        );
        const state = this.#stateFromRow(row);
        this.#assertRevision(command, state, p.expectedRevision);
        const nextById = new Map(p.items.map((item) => [item.itemId, item.metadata]));
        for (const itemId of nextById.keys()) {
          const item = state.batch.items.find((candidate) => candidate.itemId === itemId);
          if (item === undefined) throw accessDenied();
          if (item.status !== "draft") throw invalidState("ITEM_NOT_DRAFT");
        }
        const next: StoredBatchStateV1 = {
          ...state,
          batch: {
            ...state.batch,
            revision: state.batch.revision + 1,
            updatedAt: new Date().toISOString(),
            items: state.batch.items.map((item) => {
              const metadata = nextById.get(item.itemId);
              return metadata === undefined ? item : { ...item, metadata };
            }),
          },
        };
        await this.#writeState(transaction, row, next);
        return this.#commit(command, authorization, p.batchId, next.batch.revision);
      },
    );
  }

  async #discardItems(command: ProjectImportCommandV1, authorization: AuthorizationContextV1) {
    if (command.payload.kind !== "discard-items") throw invalidState("COMMAND_KIND");
    const p = command.payload;
    if (new Set(p.itemIds).size !== p.itemIds.length) throw invalidState("DUPLICATE_ITEM");
    if (!(await this.#isReplay(command)))
      await this.#precheckItems(
        command,
        authorization,
        p.batchId,
        p.expectedRevision,
        p.itemIds,
        (item) => {
          if (item.status !== "draft" && item.status !== "discarded")
            throw invalidState("ITEM_NOT_DRAFT");
        },
      );
    await this.options.transactionUnit.execute(
      this.#atomic(command, authorization, {
        batchId: p.batchId,
        expectedRevision: p.expectedRevision,
        itemIds: p.itemIds,
      }),
      async (context) => {
        const transaction = getPostgresTransaction(context);
        const row = await this.#lockedBatch(
          transaction,
          command.projectId,
          authorization.actorId,
          p.batchId,
        );
        const state = this.#stateFromRow(row);
        this.#assertRevision(command, state, p.expectedRevision);
        for (const itemId of p.itemIds) {
          const item = state.batch.items.find((candidate) => candidate.itemId === itemId);
          if (item === undefined) throw accessDenied();
          if (item.status !== "draft" && item.status !== "discarded")
            throw invalidState("ITEM_NOT_DRAFT");
        }
        const ids = new Set(p.itemIds);
        const artifactRefs = { ...state.private.artifactRefs };
        for (const itemId of ids) delete artifactRefs[itemId];
        const next: StoredBatchStateV1 = {
          ...state,
          batch: {
            ...state.batch,
            revision: state.batch.revision + 1,
            updatedAt: new Date().toISOString(),
            items: state.batch.items.map((item) =>
              ids.has(item.itemId) ? { ...item, uploaded: false, status: "discarded" } : item,
            ),
          },
          private: { ...state.private, artifactRefs },
        };
        await this.#writeState(transaction, row, next);
        return this.#commit(command, authorization, p.batchId, next.batch.revision);
      },
    );
  }

  async #commitBatch(command: ProjectImportCommandV1, authorization: AuthorizationContextV1) {
    if (command.payload.kind !== "commit-batch") throw invalidState("COMMAND_KIND");
    const p = command.payload;
    if (new Set(p.itemIds).size !== p.itemIds.length) throw invalidState("DUPLICATE_ITEM");
    if (!(await this.#isReplay(command)))
      await this.#precheckItems(
        command,
        authorization,
        p.batchId,
        p.expectedRevision,
        p.itemIds,
        (item, state) => {
          if (
            item.status !== "draft" ||
            !item.uploaded ||
            state.private.artifactRefs[item.itemId] === undefined ||
            !metadataComplete(item.metadata)
          )
            throw incomplete();
          if (draftParseActive(item)) throw invalidState("DRAFT_PARSE_ACTIVE");
        },
      );
    const auditId = auditIdFor(command.commandId);
    await this.options.transactionUnit.execute(
      this.#atomic(command, authorization, {
        batchId: p.batchId,
        expectedRevision: p.expectedRevision,
        itemIds: p.itemIds,
        parse: p.parse,
      }),
      async (context) => {
        const transaction = getPostgresTransaction(context);
        const row = await this.#lockedBatch(
          transaction,
          command.projectId,
          authorization.actorId,
          p.batchId,
        );
        const state = this.#stateFromRow(row);
        this.#assertRevision(command, state, p.expectedRevision);
        const ids = new Set(p.itemIds);
        const selected = state.batch.items.filter((item) => ids.has(item.itemId));
        if (selected.length !== ids.size) throw accessDenied();
        if (
          selected.reduce((total, item) => total + item.byteLength, 0) >
          SOURCE_IMPORT_LIMITS_V1.maxBatchBytes
        )
          throw makeArtifactError("ARTIFACT_TOO_LARGE", "source-import.batch-size");
        for (const item of selected) {
          if (
            item.status !== "draft" ||
            !item.uploaded ||
            state.private.artifactRefs[item.itemId] === undefined ||
            !metadataComplete(item.metadata)
          )
            throw incomplete();
          if (draftParseActive(item)) throw invalidState("DRAFT_PARSE_ACTIVE");
        }
        const events: DomainEventV1[] = [];
        const nextRevision = state.batch.revision + 1;
        const now = new Date().toISOString();
        for (const item of selected) {
          const metadata = {
            ...item.metadata,
            category: item.metadata.category ?? "engineering-document",
          };
          const jobId = jobIdFor(p.batchId, item.itemId, 1);
          const payload: JobPayloadV1 = {
            schemaVersion: "1",
            batchId: p.batchId,
            itemId: item.itemId,
            jobId,
            projectId: command.projectId,
            ownerId: authorization.actorId,
            metadata,
            sourceArtifactRef: state.private.artifactRefs[item.itemId]!,
            fileName: item.fileName,
            mediaType: item.mediaType,
            byteLength: item.byteLength,
            parse: p.parse,
            ...(item.parsedBodyRef ? { parsedBodyRef: item.parsedBodyRef } : {}),
            conversionRefs: this.options.conversionRefs,
            parentContext: authorization,
            causalCommandRef: {
              kind: "command",
              commandId: command.commandId,
              authorizationContextRef: authorization.authorizationContextRef,
            },
          };
          await transaction
            .insertInto("business.source_import_jobs")
            .values({
              job_id: jobId,
              batch_id: p.batchId,
              item_id: item.itemId,
              project_id: command.projectId,
              owner_id: authorization.actorId,
              attempt: 1,
              status: "queued",
              payload: jsonValue(payload),
              lease_until: null,
              created_at: now,
              updated_at: now,
            })
            .execute();
          events.push(
            processingEvent(
              command,
              authorization,
              auditId,
              p.batchId,
              item.itemId,
              jobId,
              1,
              payload.sourceArtifactRef,
              String(nextRevision),
            ),
          );
        }
        const next: StoredBatchStateV1 = {
          ...state,
          batch: {
            ...state.batch,
            revision: state.batch.revision + 1,
            updatedAt: now,
            items: state.batch.items.map((item) =>
              ids.has(item.itemId)
                ? {
                    ...item,
                    metadata: {
                      ...item.metadata,
                      category: item.metadata.category ?? "engineering-document",
                    },
                    status: "queued",
                    error: undefined,
                  }
                : item,
            ),
          },
          private: { ...state.private, parentContext: authorization },
        };
        await this.#writeState(transaction, row, next);
        return this.#commit(command, authorization, p.batchId, next.batch.revision, events);
      },
    );
  }

  async #retryItems(command: ProjectImportCommandV1, authorization: AuthorizationContextV1) {
    if (command.payload.kind !== "retry-items") throw invalidState("COMMAND_KIND");
    const p = command.payload;
    if (new Set(p.itemIds).size !== p.itemIds.length) throw invalidState("DUPLICATE_ITEM");
    if (!(await this.#isReplay(command)))
      await this.#precheckItems(
        command,
        authorization,
        p.batchId,
        p.expectedRevision,
        p.itemIds,
        (item) => {
          if (
            item.status !== "failed" &&
            !(item.status === "draft" && item.parseStatus === "failed")
          )
            throw invalidState("ITEM_NOT_FAILED");
        },
      );
    const auditId = auditIdFor(command.commandId);
    await this.options.transactionUnit.execute(
      this.#atomic(command, authorization, {
        batchId: p.batchId,
        expectedRevision: p.expectedRevision,
        itemIds: p.itemIds,
      }),
      async (context) => {
        const transaction = getPostgresTransaction(context);
        const row = await this.#lockedBatch(
          transaction,
          command.projectId,
          authorization.actorId,
          p.batchId,
        );
        const state = this.#stateFromRow(row);
        this.#assertRevision(command, state, p.expectedRevision);
        const ids = new Set(p.itemIds);
        const selected = state.batch.items.filter((item) => ids.has(item.itemId));
        if (selected.length !== ids.size) throw accessDenied();
        if (
          selected.some(
            (item) =>
              item.status !== "failed" &&
              !(item.status === "draft" && item.parseStatus === "failed"),
          )
        )
          throw invalidState("ITEM_NOT_FAILED");
        const jobs = await transaction
          .selectFrom("business.source_import_jobs")
          .selectAll()
          .where("batch_id", "=", p.batchId)
          .where("item_id", "in", p.itemIds)
          .orderBy("attempt", "desc")
          .execute();
        const latest = new Map<string, (typeof jobs)[number]>();
        for (const job of jobs) if (!latest.has(job.item_id)) latest.set(job.item_id, job);
        const events: DomainEventV1[] = [];
        const draftRetryItemIds = new Set<string>();
        const nextRevision = state.batch.revision + 1;
        const now = new Date().toISOString();
        for (const item of selected) {
          const previous = latest.get(item.itemId);
          if (previous === undefined || previous.status !== "failed")
            throw invalidState("JOB_NOT_FAILED");
          const previousPayload = parseJob(previous.payload);
          const isDraft = previousPayload.mode === "draft-parse";
          if (isDraft && (item.status !== "draft" || item.parseStatus !== "failed"))
            throw invalidState("ITEM_NOT_FAILED");
          const attempt = previous.attempt + 1;
          const jobId = jobIdFor(p.batchId, item.itemId, attempt);
          const causalCommandRef = {
            kind: "command" as const,
            commandId: command.commandId,
            authorizationContextRef: authorization.authorizationContextRef,
          };
          const payload: JobPayloadV1 = isDraft
            ? {
                ...previousPayload,
                jobId,
                parentContext: authorization,
                causalCommandRef,
                parsedBodyRef: undefined,
                parseWork: undefined,
              }
            : {
                ...previousPayload,
                jobId,
                parentContext: authorization,
                causalCommandRef,
                ...(previousPayload.sourceVersionRef === undefined
                  ? {}
                  : { sourceVersionRef: previousPayload.sourceVersionRef }),
                ...(previousPayload.sourceVersionRef === undefined &&
                "registerWork" in previousPayload
                  ? { registerWork: previousPayload.registerWork }
                  : {}),
                parseWork: undefined,
              };
          if (isDraft) draftRetryItemIds.add(item.itemId);
          await transaction
            .insertInto("business.source_import_jobs")
            .values({
              job_id: jobId,
              batch_id: p.batchId,
              item_id: item.itemId,
              project_id: command.projectId,
              owner_id: authorization.actorId,
              attempt,
              status: "queued",
              payload: jsonValue(payload),
              lease_until: null,
              created_at: now,
              updated_at: now,
            })
            .execute();
          events.push(
            processingEvent(
              command,
              authorization,
              auditId,
              p.batchId,
              item.itemId,
              jobId,
              attempt,
              payload.sourceArtifactRef,
              String(nextRevision),
            ),
          );
        }
        const next: StoredBatchStateV1 = {
          ...state,
          batch: {
            ...state.batch,
            revision: state.batch.revision + 1,
            updatedAt: now,
            items: state.batch.items.map((item) =>
              ids.has(item.itemId)
                ? draftRetryItemIds.has(item.itemId)
                  ? { ...item, parseStatus: "queued" as const, error: undefined }
                  : { ...item, status: "queued" as const, error: undefined }
                : item,
            ),
          },
          private: {
            ...state.private,
            parentContext: authorization,
            ...(draftRetryItemIds.size > 0
              ? {
                  draftAutoAnalysis: {
                    status: "pending" as const,
                    generation: draftAutoGeneration(p.batchId, nextRevision),
                  },
                }
              : {}),
          },
        };
        await this.#writeState(transaction, row, next);
        return this.#commit(command, authorization, p.batchId, next.batch.revision, events);
      },
    );
  }

  #assertRevision(command: ProjectImportCommandV1, state: StoredBatchStateV1, expected: number) {
    if (state.batch.revision !== expected)
      throw stale(command.commandId, state.batch.batchId, expected, state.batch.revision);
  }

  async #precheckItems(
    command: ProjectImportCommandV1,
    authorization: AuthorizationContextV1,
    batchId: string,
    expected: number,
    itemIds: readonly string[],
    check: (item: SourceImportItemV1, state: StoredBatchStateV1) => void,
  ) {
    const row = await this.#readOwnedBatchRow(command.projectId, authorization.actorId, batchId);
    if (row === undefined) throw accessDenied();
    const state = this.#stateFromRow(row);
    this.#assertRevision(command, state, expected);
    for (const itemId of itemIds) {
      const item = state.batch.items.find((candidate) => candidate.itemId === itemId);
      if (item === undefined) throw accessDenied();
      check(item, state);
    }
  }

  async #lockedBatch(
    transaction: TransactionDb,
    projectId: string,
    ownerId: string,
    batchId: string,
  ) {
    const row = await transaction
      .selectFrom("business.source_import_batches")
      .selectAll()
      .where("batch_id", "=", batchId)
      .where("project_id", "=", projectId)
      .where("owner_id", "=", ownerId)
      .forUpdate()
      .executeTakeFirst();
    if (row === undefined) throw accessDenied();
    return row;
  }

  async #writeState(
    transaction: TransactionDb,
    row: { readonly batch_id: string; readonly revision: number },
    state: StoredBatchStateV1 | MaterialBatchState,
  ) {
    const updated = await transaction
      .updateTable("business.source_import_batches")
      .set({
        state: jsonValue(state),
        revision: state.batch.revision,
        updated_at: state.batch.updatedAt,
      })
      .where("batch_id", "=", row.batch_id)
      .where("revision", "=", row.revision)
      .returning("batch_id")
      .executeTakeFirst();
    if (updated === undefined) throw invalidState("WRITE_CONFLICT");
  }

  #stateFromRow(row: BatchRow): StoredBatchStateV1 {
    const state = parseState(row.state);
    if (state.batch.batchId !== row.batch_id || state.batch.revision !== row.revision)
      throw invalidState("STATE_MISMATCH");
    return state;
  }

  #batchFromRow(row: BatchRow): SourceImportBatchV1 {
    return this.#stateFromRow(row).batch;
  }

  async #readOwnedBatchRow(projectId: string, ownerId: string, batchId: string) {
    return this.options.db
      .selectFrom("business.source_import_batches")
      .selectAll()
      .where("batch_id", "=", batchId)
      .where("project_id", "=", projectId)
      .where("owner_id", "=", ownerId)
      .executeTakeFirst();
  }

  async #batchResult(
    projectId: string,
    ownerId: string,
    batchId: string,
  ): Promise<SourceImportResultV1> {
    const row = await this.#readOwnedBatchRow(projectId, ownerId, batchId);
    if (row === undefined) throw accessDenied();
    return SourceImportResultV1Schema.parse({
      kind: "succeeded",
      result: { kind: "batch", batch: this.#batchFromRow(row) },
    });
  }

  async #listRows(
    projectId: string,
    ownerId: string,
    cursor: string | undefined,
    limit: number = SOURCE_IMPORT_LIMITS_V1.maxFiles,
  ) {
    let query = this.options.db
      .selectFrom("business.source_import_batches")
      .selectAll()
      .where("project_id", "=", projectId)
      .where("owner_id", "=", ownerId);
    if (cursor !== undefined) {
      let decoded: unknown;
      try {
        decoded = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as unknown;
      } catch {
        throw invalidState("CURSOR_INVALID");
      }
      const position = cursorSchema.safeParse(decoded);
      if (!position.success) throw invalidState("CURSOR_INVALID");
      const at = new Date(position.data.createdAt);
      query = query.where((eb) =>
        eb.or([
          eb("created_at", "<", at),
          eb.and([eb("created_at", "=", at), eb("batch_id", "<", position.data.batchId)]),
        ]),
      );
    }
    return query
      .orderBy("created_at", "desc")
      .orderBy("batch_id", "desc")
      .limit(limit + 1)
      .execute();
  }

  async #claimNextJob() {
    const now = new Date();
    const leaseUntil = new Date(now.getTime() + SOURCE_IMPORT_JOB_LEASE_MS_V1);
    return this.options.db.transaction().execute(async (transaction) => {
      const row = await transaction
        .selectFrom("business.source_import_jobs")
        .selectAll()
        .where((eb) =>
          eb.or([
            eb.and([
              eb("status", "=", "ready"),
              eb.or([eb("lease_until", "is", null), eb("lease_until", "<=", now)]),
            ]),
            eb.and([
              eb("status", "=", "running"),
              eb("lease_until", "is not", null),
              eb("lease_until", "<=", now),
            ]),
          ]),
        )
        .orderBy("created_at", "asc")
        .orderBy("job_id", "asc")
        .forUpdate()
        .skipLocked()
        .executeTakeFirst();
      if (row === undefined) return undefined;
      if (row.project_id === SYSTEM_NAMESPACE) {
        const payload = materialJobPayload.parse(row.payload);
        if (
          payload.jobId !== row.job_id ||
          payload.ownerId !== row.owner_id ||
          payload.batchId !== row.batch_id ||
          payload.itemId !== row.item_id
        )
          throw invalidState("JOB_PAYLOAD_MISMATCH");
        const batch = await this.#lockedBatch(
          transaction,
          SYSTEM_NAMESPACE,
          row.owner_id,
          row.batch_id,
        );
        const state = materialBatchState.parse(batch.state);
        if (
          !state.batch.items.some(
            (item) =>
              item.itemId === row.item_id &&
              item.parseResultRef?.reference.entityId === payload.parseResultRef.reference.entityId,
          )
        )
          throw invalidState("JOB_ITEM_MISSING");
        await transaction
          .updateTable("business.source_import_jobs")
          .set({ status: "running", lease_until: leaseUntil, updated_at: now })
          .where("job_id", "=", row.job_id)
          .execute();
        return { kind: "material" as const, payload, jobId: row.job_id, leaseUntil };
      }
      const payload = parseJob(row.payload);
      const batch = await transaction
        .selectFrom("business.source_import_batches")
        .selectAll()
        .where("batch_id", "=", row.batch_id)
        .where("project_id", "=", row.project_id)
        .where("owner_id", "=", row.owner_id)
        .forUpdate()
        .executeTakeFirst();
      if (batch === undefined) throw invalidState("JOB_BATCH_MISSING");
      const state = this.#stateFromRow(batch);
      if (
        payload.ownerId !== row.owner_id ||
        payload.batchId !== row.batch_id ||
        payload.itemId !== row.item_id ||
        payload.jobId !== row.job_id
      )
        throw invalidState("JOB_PAYLOAD_MISMATCH");
      const item = state.batch.items.find((candidate) => candidate.itemId === row.item_id);
      if (item === undefined) throw invalidState("JOB_ITEM_MISSING");
      const itemStatus = payload.sourceVersionRef === undefined ? "registering" : "parsing";
      if (payload.mode === "draft-parse" && item.status !== "draft")
        throw invalidState("ITEM_NOT_DRAFT");
      if (payload.mode !== "draft-parse" && row.status === "ready" && item.status !== "queued")
        throw invalidState("ITEM_NOT_QUEUED");
      if (
        payload.mode !== "draft-parse" &&
        row.status === "running" &&
        item.status !== "registering" &&
        item.status !== "parsing"
      )
        throw invalidState("ITEM_NOT_RUNNING");
      await transaction
        .updateTable("business.source_import_jobs")
        .set({ status: "running", lease_until: leaseUntil, updated_at: now })
        .where("job_id", "=", row.job_id)
        .execute();
      const next: StoredBatchStateV1 = {
        ...state,
        batch: {
          ...state.batch,
          revision: state.batch.revision + 1,
          updatedAt: now.toISOString(),
          items: state.batch.items.map((value) =>
            value.itemId === row.item_id
              ? {
                  ...value,
                  ...(payload.mode === "draft-parse"
                    ? { parseStatus: "running" as const }
                    : { status: itemStatus }),
                  sourceVersionRef: payload.sourceVersionRef,
                  error: undefined,
                }
              : value,
          ),
        },
      };
      await this.#writeState(transaction, batch, next);
      return { kind: "project" as const, payload, jobId: row.job_id, leaseUntil };
    });
  }

  async #processJob(claim: ClaimedJobV1) {
    let current = claim.payload;
    if (claim.payload.mode === "draft-parse") {
      if (!this.options.parseDraft) throw invalidState("DRAFT_PARSER_UNAVAILABLE");
      if (!sameConversionRefs(claim.payload.conversionRefs, this.options.conversionRefs))
        throw invalidState("CONFIGURATION_DRIFT");
      const decision = await this.options.access.authorizeBusinessAction({
        invocationId: claim.jobId + ":parse",
        projectId: claim.payload.projectId,
        actorId: claim.payload.ownerId,
        capability: "engineering-data.write",
        branch: "engineering-data.register-source-delivery",
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
      });
      if (decision.redacted) throw accessDenied();
      const parsedBodyRef = ContentArtifactRefV1Schema.parse(
        await this.options.parseDraft({
          projectId: claim.payload.projectId,
          ownerId: claim.payload.ownerId,
          batchId: claim.payload.batchId,
          itemId: claim.payload.itemId,
          fileName: claim.payload.fileName,
          mediaType: claim.payload.mediaType,
          sourceArtifactRef: claim.payload.sourceArtifactRef,
          authorization: decision.context,
          commandId: claim.jobId,
        }),
      );
      const updated = await this.options.db
        .updateTable("business.source_import_jobs")
        .set({
          payload: jsonValue({ ...claim.payload, parsedBodyRef }),
          updated_at: new Date(),
        })
        .where("job_id", "=", claim.jobId)
        .where("status", "=", "running")
        .where("lease_until", "=", claim.leaseUntil)
        .returning("job_id")
        .executeTakeFirst();
      if (updated === undefined) throw invalidState("JOB_LEASE_LOST");
      claim.payload = { ...claim.payload, parsedBodyRef };
      return;
    }
    if (
      current.parentContext.actorId !== current.ownerId ||
      current.parentContext.projectId !== current.projectId
    )
      throw invalidState("PARENT_CONTEXT_MISMATCH");
    if (current.sourceVersionRef === undefined) {
      if (current.registerWork === undefined) {
        const commandId =
          "source-import-register-" + hash(current.batchId, current.itemId).slice(0, 40);
        const work = await this.#authorizeWork(current, "register", commandId);
        current = await this.#persistWork(current, "registerWork", work, claim.leaseUntil);
        claim.payload = current;
      } else {
        await this.#verifyPersistedWork(current, "register", current.registerWork);
      }
      const work = current.registerWork!;
      const sourceVersionRef = SourceVersionRefV1Schema.parse(
        await this.options.register({
          projectId: current.projectId,
          commandId: work.commandId,
          idempotencyKey: work.idempotencyKey,
          issuedAt: work.issuedAt,
          authorization: work.authorization,
          metadata: current.metadata,
          sourceArtifactRef: current.sourceArtifactRef,
          fileName: current.fileName,
          mediaType: current.mediaType,
          byteLength: current.byteLength,
        }),
      );
      const persisted = await this.#persistSourceVersion(
        current,
        sourceVersionRef,
        claim.leaseUntil,
      );
      current = persisted.payload;
      claim.payload = current;
      claim.leaseUntil = persisted.leaseUntil;
    }
    if (!current.parse) return;
    if (!sameConversionRefs(current.conversionRefs, this.options.conversionRefs))
      throw invalidState("CONFIGURATION_DRIFT");
    if (current.parseWork === undefined) {
      const commandId =
        "source-import-parse-" + hash(current.batchId, current.itemId, current.jobId).slice(0, 40);
      const work = await this.#authorizeWork(current, "parse", commandId);
      current = await this.#persistWork(current, "parseWork", work, claim.leaseUntil);
      claim.payload = current;
    } else {
      await this.#verifyPersistedWork(current, "parse", current.parseWork);
    }
    const work = current.parseWork!;
    await this.options.parse({
      projectId: current.projectId,
      commandId: work.commandId,
      idempotencyKey: work.idempotencyKey,
      issuedAt: work.issuedAt,
      authorization: work.authorization,
      sourceVersionRef: current.sourceVersionRef!,
      expectedRefs: current.conversionRefs,
      ...(current.parsedBodyRef ? { parsedBodyRef: current.parsedBodyRef } : {}),
    });
  }

  async #authorizeWork(
    payload: JobPayloadV1,
    stage: "register" | "parse",
    commandId: string,
  ): Promise<WorkAuthorizationV1> {
    const issuedAt = new Date().toISOString();
    const authorization = AuthorizationContextV1Schema.parse(
      await this.options.authorizeWork({
        projectId: payload.projectId,
        batchId: payload.batchId,
        itemId: payload.itemId,
        jobId: payload.jobId,
        parentContext: payload.parentContext,
        causalCommandRef: payload.causalCommandRef,
        metadata: payload.metadata,
        ...(payload.sourceVersionRef === undefined
          ? {}
          : { sourceVersionRef: payload.sourceVersionRef }),
        commandId,
        issuedAt,
      }),
    );
    this.#assertWorkAuthorization(authorization, payload);
    return workAuthorization.parse({
      commandId,
      idempotencyKey:
        "source-import-" +
        stage +
        "-" +
        hash(payload.projectId, payload.batchId, payload.itemId, payload.jobId).slice(0, 40),
      issuedAt,
      authorization,
    });
  }

  async #verifyPersistedWork(
    payload: JobPayloadV1,
    stage: "register" | "parse",
    work: WorkAuthorizationV1,
  ) {
    if (stage === "parse" && payload.sourceVersionRef === undefined)
      throw invalidState("SOURCE_VERSION_MISSING");
    const decision = await this.options.access.verify({
      authorizationContextRef: work.authorization.authorizationContextRef,
      invocationId: work.commandId,
      projectId: payload.projectId,
      branch: "engineering-data.register-source-delivery",
      requestedSpatialScopeRefs:
        payload.metadata.spatialScopeRef === undefined ? [] : [payload.metadata.spatialScopeRef],
      requestedSourceVersionRefs: stage === "parse" ? [payload.sourceVersionRef!] : [],
      requestedAt: new Date().toISOString(),
    });
    if (decision.context.actorId !== payload.ownerId) throw invalidState("WORK_ACTOR_MISMATCH");
  }

  #assertWorkAuthorization(authorization: AuthorizationContextV1, payload: JobPayloadV1) {
    if (
      authorization.projectId !== payload.projectId ||
      authorization.actorId !== payload.ownerId ||
      !authorization.grantedCapabilities.includes("engineering-data.write") ||
      (payload.metadata.spatialScopeRef !== undefined &&
        !authorization.spatialScopeRefs.some(
          (scope) =>
            scope.reference.entityId === payload.metadata.spatialScopeRef!.reference.entityId,
        ))
    )
      throw invalidState("WORK_AUTHORIZATION_INVALID");
  }

  async #persistWork(
    payload: JobPayloadV1,
    field: "registerWork" | "parseWork",
    work: WorkAuthorizationV1,
    leaseUntil: Date,
  ) {
    return this.options.db.transaction().execute(async (transaction) => {
      const row = await transaction
        .selectFrom("business.source_import_jobs")
        .selectAll()
        .where("job_id", "=", payload.jobId)
        .where("status", "=", "running")
        .where("lease_until", "=", leaseUntil)
        .forUpdate()
        .executeTakeFirst();
      if (row === undefined) throw invalidState("JOB_LEASE_LOST");
      const stored = parseJob(row.payload);
      const next: JobPayloadV1 = { ...stored, [field]: work };
      await transaction
        .updateTable("business.source_import_jobs")
        .set({ payload: jsonValue(next), updated_at: new Date() })
        .where("job_id", "=", row.job_id)
        .where("lease_until", "=", leaseUntil)
        .execute();
      return next;
    });
  }

  async #persistSourceVersion(
    payload: JobPayloadV1,
    sourceVersionRef: SourceVersionRefV1,
    leaseUntil: Date,
  ) {
    const now = new Date();
    const nextLeaseUntil = new Date(now.getTime() + SOURCE_IMPORT_JOB_LEASE_MS_V1);
    return this.options.db.transaction().execute(async (transaction) => {
      const row = await transaction
        .selectFrom("business.source_import_jobs")
        .selectAll()
        .where("job_id", "=", payload.jobId)
        .where("status", "=", "running")
        .where("lease_until", "=", leaseUntil)
        .forUpdate()
        .executeTakeFirst();
      if (row === undefined) throw invalidState("JOB_LEASE_LOST");
      const stored = parseJob(row.payload);
      const nextPayload: JobPayloadV1 = { ...stored, sourceVersionRef };
      await transaction
        .updateTable("business.source_import_jobs")
        .set({
          payload: jsonValue(nextPayload),
          lease_until: nextLeaseUntil,
          updated_at: now,
        })
        .where("job_id", "=", row.job_id)
        .where("lease_until", "=", leaseUntil)
        .execute();
      const batch = await transaction
        .selectFrom("business.source_import_batches")
        .selectAll()
        .where("batch_id", "=", row.batch_id)
        .where("project_id", "=", row.project_id)
        .where("owner_id", "=", row.owner_id)
        .forUpdate()
        .executeTakeFirst();
      if (batch === undefined) throw invalidState("JOB_BATCH_MISSING");
      const state = this.#stateFromRow(batch);
      const next: StoredBatchStateV1 = {
        ...state,
        batch: {
          ...state.batch,
          revision: state.batch.revision + 1,
          updatedAt: now.toISOString(),
          items: state.batch.items.map((item) =>
            item.itemId === row.item_id ? { ...item, sourceVersionRef, status: "parsing" } : item,
          ),
        },
      };
      await this.#writeState(transaction, batch, next);
      return { payload: nextPayload, leaseUntil: nextLeaseUntil };
    });
  }

  async #finishJob(claim: ClaimedJobV1, failureCode: string | undefined): Promise<boolean> {
    const now = new Date();
    return this.options.db.transaction().execute(async (transaction) => {
      const row = await transaction
        .selectFrom("business.source_import_jobs")
        .selectAll()
        .where("job_id", "=", claim.jobId)
        .forUpdate()
        .executeTakeFirst();
      if (row === undefined || row.status === "succeeded") return false;
      if (
        row.status !== "running" ||
        row.lease_until === null ||
        leaseTime(row.lease_until) !== claim.leaseUntil.getTime()
      )
        return false;
      const stored = parseJob(row.payload);
      const finalPayload: JobPayloadV1 = failureCode === undefined ? stored : { ...stored };
      await transaction
        .updateTable("business.source_import_jobs")
        .set({
          status: failureCode === undefined ? "succeeded" : "failed",
          lease_until: null,
          payload: jsonValue(finalPayload),
          updated_at: now,
        })
        .where("job_id", "=", row.job_id)
        .where("lease_until", "=", claim.leaseUntil)
        .execute();
      const batch = await transaction
        .selectFrom("business.source_import_batches")
        .selectAll()
        .where("batch_id", "=", row.batch_id)
        .where("project_id", "=", row.project_id)
        .where("owner_id", "=", row.owner_id)
        .forUpdate()
        .executeTakeFirst();
      if (batch === undefined) throw invalidState("JOB_BATCH_MISSING");
      const state = this.#stateFromRow(batch);
      const next: StoredBatchStateV1 = {
        ...state,
        batch: {
          ...state.batch,
          revision: state.batch.revision + 1,
          updatedAt: now.toISOString(),
          items: state.batch.items.map((item) =>
            item.itemId === row.item_id
              ? {
                  ...item,
                  ...(stored.mode === "draft-parse"
                    ? {
                        parseStatus:
                          failureCode === undefined ? ("succeeded" as const) : ("failed" as const),
                        ...(stored.parsedBodyRef ? { parsedBodyRef: stored.parsedBodyRef } : {}),
                      }
                    : {
                        status:
                          failureCode === undefined ? ("succeeded" as const) : ("failed" as const),
                      }),
                  sourceVersionRef: stored.sourceVersionRef,
                  ...(failureCode === undefined
                    ? { error: undefined }
                    : { error: { code: failureCode } }),
                }
              : item,
          ),
        },
      };
      await this.#writeState(transaction, batch, next);
      return true;
    });
  }

  /**
   * 扫描已终态的新草稿批次并幂等触发资料理解。
   * 只有带私有标记的新批次会进入扫描，历史批次不会因补齐回调而被重放。
   */
  async #runDraftAutoAnalysis(): Promise<void> {
    const callback = this.options.onDraftBatchParsed;
    if (callback === undefined) return;
    const rows = await this.options.db
      .selectFrom("business.source_import_batches")
      .selectAll()
      .where(
        sql<boolean>`
          ${sql.ref("state")} #>> '{private,draftAutoAnalysis,status}' = 'pending'
          AND NOT EXISTS (
            SELECT 1 FROM jsonb_array_elements(${sql.ref("state")} #> '{batch,items}') AS draft_item
            WHERE COALESCE((draft_item ->> 'uploaded')::boolean, false) IS DISTINCT FROM true
               OR COALESCE(draft_item ->> 'parseStatus', '') NOT IN ('succeeded', 'failed')
          )
        `,
      )
      .orderBy("updated_at", "asc")
      .orderBy("batch_id", "asc")
      .limit(50)
      .execute();
    for (const row of rows) {
      const state = this.#stateFromRow(row);
      const marker = state.private.draftAutoAnalysis;
      if (marker === undefined || marker.status !== "pending") continue;
      if (!draftBatchTerminal(state.batch)) continue;
      const items = draftAnalysisItems(state.batch);
      const workspaceId =
        items.length === 0
          ? undefined
          : draftAnalysisId(row.project_id, row.owner_id, row.batch_id, items);
      let ingestionRef: SourceIngestionWorkspaceRefV1 | undefined;
      if (items.length > 0) {
        try {
          const result = await callback({
            projectId: row.project_id,
            ownerId: row.owner_id,
            workspaceId: workspaceId!,
            batch: state.batch,
          });
          ingestionRef =
            result === undefined ? undefined : SourceIngestionWorkspaceRefV1Schema.parse(result);
        } catch {
          continue;
        }
      }
      await this.#completeDraftAutoAnalysis(row, marker.generation, workspaceId, ingestionRef);
      return;
    }
  }

  /** 写入自动处理结果：成功项保存整理引用，其余情况只保存内部完成标记。 */
  async #completeDraftAutoAnalysis(
    row: BatchRow,
    generation: string,
    workspaceId: string | undefined,
    ingestionRef: SourceIngestionWorkspaceRefV1 | undefined,
  ): Promise<void> {
    await this.options.db.transaction().execute(async (transaction) => {
      const locked = await transaction
        .selectFrom("business.source_import_batches")
        .selectAll()
        .where("batch_id", "=", row.batch_id)
        .where("project_id", "=", row.project_id)
        .where("owner_id", "=", row.owner_id)
        .forUpdate()
        .executeTakeFirst();
      if (locked === undefined) return;
      const state = this.#stateFromRow(locked);
      const marker = state.private.draftAutoAnalysis;
      if (marker === undefined || marker.status !== "pending" || marker.generation !== generation)
        return;
      if (!draftBatchTerminal(state.batch)) return;
      const items = draftAnalysisItems(state.batch);
      const currentWorkspaceId =
        items.length === 0
          ? undefined
          : draftAnalysisId(locked.project_id, locked.owner_id, locked.batch_id, items);
      if (currentWorkspaceId !== workspaceId) return;
      const analyzed = new Set(items.map((item) => item.itemId));
      const now = new Date().toISOString();
      const next: StoredBatchStateV1 = {
        ...state,
        batch: {
          ...state.batch,
          revision: state.batch.revision + 1,
          updatedAt: now,
          items: state.batch.items.map((item) =>
            ingestionRef !== undefined && analyzed.has(item.itemId)
              ? { ...item, ingestionRef }
              : item,
          ),
        },
        private: {
          ...state.private,
          draftAutoAnalysis: {
            status: "completed",
            generation,
            ...(workspaceId === undefined ? {} : { workspaceId }),
            completedAt: now,
          },
        },
      };
      await this.#writeState(transaction, locked, next);
    });
  }
}
