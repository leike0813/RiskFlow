import { TextDecoder } from "node:util";

import { sql, type InsertObject, type Kysely, type Transaction } from "kysely";

import {
  ArtifactPutCommandV1Schema,
  ArtifactReadRequestV1Schema,
  ArtifactRefV1Schema,
  ArtifactStoreError,
  mergeEvidenceReferences,
  normalizeArtifactReferences,
  normalizeEvidenceReferences,
  type ArtifactPutResultV1,
  type ArtifactReadHandleV1,
  type ArtifactRefV1,
  type ArtifactStoreV1,
} from "@riskflow/core/artifacts";
import {
  bindParsedDocumentBody,
  bindDocumentParseNamespace,
  convertParsedDocument,
  DraftParsedDocumentBodyV1Schema,
  DocumentConversionValidationError,
  type DocumentConversionStrategyV1,
  type DraftParsedDocumentBodyV1,
  type NormalizedDocumentResultV1,
  type ParsedDocumentV1,
  convertMaterialDocument,
  STRUCTURED_DOCUMENT_JSON_LD_MAX_BYTES_V1,
} from "@riskflow/core/engineering-data/document-conversion";
import {
  type EngineeringContextSourceRegistryV1,
  type ContextSourceResultV1,
  type SourceProcessingInputV1,
  type SourceSegmentV1,
  type ResolveSourceProcessingInputQueryV1,
  type ResolveSourceVersionForReadQueryV1,
  type MaterialDocumentConversionInputV1,
  ResolveSourceProcessingInputQueryV1Schema,
  ResolveSourceVersionForReadQueryV1Schema,
} from "@riskflow/core/engineering-data/context-source";
import {
  SourceSegmentIdV1Schema,
  type EngineeringWorkspaceReadPositionV1,
} from "@riskflow/contracts/engineering-workspace";
import {
  AtomicCommandV1Schema,
  type AtomicCommitV1,
  type AtomicCommandV1,
  type JsonValue,
  type TransactionUnitV1,
  sha256CanonicalJson,
} from "@riskflow/core/persistence";
import {
  ContentArtifactRefV1Schema,
  DiagnosticArtifactRefV1Schema,
  ModuleErrorV1Schema,
  StructuredDocumentConversionCommandV1Schema,
  StructuredDocumentConversionQueryV1Schema,
  StructuredDocumentConversionReadResultV1Schema,
  StructuredDocumentConversionRecordV1Schema,
  StructuredDocumentConversionResultV1Schema,
  StructuredDocumentConversionRefV1Schema,
  type AuthorizationContextV1,
  type DiagnosticArtifactRefV1,
  type ModuleErrorV1,
  type StructuredDocumentConversionCommandV1,
  type StructuredDocumentConversionPortV1,
  type StructuredDocumentConversionQueryV1,
  type StructuredDocumentConversionReadResultV1,
  type SourceVersionRefV1,
  type StructuredDocumentConversionRecordV1,
  type StructuredDocumentConversionResultV1,
} from "@riskflow/contracts/ports";
import {
  IdentifierSchema,
  FileEvidenceReferenceV2Schema,
  MaterialOriginalRefV1Schema,
  VersionReferenceSchema,
  type MaterialOriginalRefV1,
  type VersionReference,
  type EvidenceReference,
} from "@riskflow/contracts/common";
import type { MaterialAuthorizationPortV1 } from "@riskflow/core/access";
import type { ArtifactReferenceGuardV1 } from "@riskflow/core/artifacts";
import { MaterialArtifactReaderV1 } from "../../materials/material-reader.js";
import { PostgresMaterialStoreV1 } from "../../materials/postgres-material-store.js";
import { MaterialError } from "@riskflow/core/materials";
import { makePersistenceError, PostgresPersistenceError } from "../../postgres/pool.js";
import { DomainEventV1Schema } from "@riskflow/contracts/events";
import { getPostgresTransaction } from "../../postgres/transaction-unit.js";
import type { PostgresDatabase } from "../../postgres/types.js";
import {
  DEFAULT_DOCUMENT_CONVERSION_RESOURCE_POLICY_V1,
  DocumentParserError,
  parseResourcePolicy,
  type DocumentServiceRawHttpResponseV1,
  type DocumentConversionResourcePolicyV1,
  type DocumentParserContextV1,
  type PersistedDocumentServiceRawResponseV1,
  type PersistDocumentServiceRawResponseV1,
  type MaterialDocumentServiceParserV1,
} from "./schema.js";
import { parseStructuredDocument, parseMaterialDocument } from "./parsers.js";
import { MINERU_ERROR_CODES_V1 } from "./mineru/schema.js";

export type {
  DocumentServiceRawHttpResponseV1,
  DraftDocumentServiceParserOutcomeV1,
  DraftDocumentServiceParserRequestV1,
  DraftDocumentServiceParserV1,
  ParseDraftDocumentInputV1,
  PersistedDocumentServiceRawResponseV1,
  PersistDocumentServiceRawResponseV1,
} from "./schema.js";

type JsonColumn = JsonValue;
type Timestamp = Date | string;

type ConversionRow = {
  schema_version: string;
  conversion_id: string;
  version_id: string;
  project_id: string;
  command_kind: string;
  source_version_ref: JsonColumn;
  source_artifact_ref: JsonColumn;
  material_original_ref: JsonColumn | null;
  material_parse_result_ref: JsonColumn | null;
  input_kind: "text-plain" | "docx" | "text-pdf" | "xlsx" | "csv" | "ocr-layout";
  media_type: string;
  conversion_policy_ref: JsonColumn;
  quality_policy_ref: JsonColumn;
  converter_deployment_ref: JsonColumn;
  parser_set_version: string;
  status: "succeeded" | "failed";
  jsonld_artifact_ref: JsonColumn | null;
  source_segment_set_ref: JsonColumn | null;
  diagnostic_ref: JsonColumn | null;
  authorization_policy_ref: JsonColumn;
  command_id: string;
  idempotency_key: string;
  actor_id: string;
  run_id: string;
  thread_id: string;
  statistics: JsonColumn;
  started_at: Timestamp;
  completed_at: Timestamp;
  audit_entry_id: string;
  created_at: Timestamp;
};

type ConversionDatabase = PostgresDatabase & {
  "business.structured_document_conversions": ConversionRow;
};
type ConversionTransaction = Transaction<ConversionDatabase>;

const COMMAND_KIND = "engineering-data.structured-document-conversion.v1";
// 当前授权在入口重查；审计快照变化不改变已确认转换的业务身份。
const conversionPayload = ({
  authorization,
  ...payload
}: StructuredDocumentConversionCommandV1) => {
  void authorization;
  return payload;
};
/** 失败诊断摘要的读取上限：与 HTTP 体积上限一致，正文不整体返回。 */
const DIAGNOSTIC_READ_LIMIT_BYTES = 1_048_576;
const recordCommandId = (conversionId: string): string => `${conversionId}:record`;
const recordAuditEntryId = (conversionId: string): string => `audit-record-${conversionId}`;
const PURPOSE = "engineering-data.structured-document-conversion";
const SCHEMA_VERSION = "1" as const;

const jsonValue = (value: unknown): JsonValue => {
  const serialized = JSON.stringify(value);
  if (serialized === undefined) throw new TypeError("value is not JSON serializable");
  return serialized as JsonValue;
};

const referenceKey = (value: {
  kind: string;
  reference: { entityId: string; versionId: string };
}): string => `${value.kind}/${value.reference.entityId}/${value.reference.versionId}`;

const versionKey = (value: { entityId: string; versionId: string }): string =>
  `${value.entityId}/${value.versionId}`;

const compareKeys = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0;

const sameVersion = (
  left: { entityId: string; versionId: string },
  right: { entityId: string; versionId: string },
): boolean => versionKey(left) === versionKey(right);

const iso = (clock: () => Date): string => {
  const value = clock();
  if (Number.isNaN(value.getTime())) throw new TypeError("clock returned an invalid date");
  return value.toISOString();
};

const asIso = (value: Timestamp): string =>
  value instanceof Date ? value.toISOString() : new Date(value).toISOString();

const staticDiagnosticRef = (conversionId: string): DiagnosticArtifactRefV1 =>
  DiagnosticArtifactRefV1Schema.parse({
    kind: "diagnostic-artifact",
    reference: { entityId: `conversion-diagnostic-${conversionId}`, versionId: "1" },
  });

const moduleError = (
  code: "TERMINAL_FAILURE" | "TRANSIENT_FAILURE" | "BUSINESS_BLOCKED",
  causalRunId: string,
  diagnosticRef?: DiagnosticArtifactRefV1,
): ModuleErrorV1 => {
  if (code === "BUSINESS_BLOCKED") {
    return ModuleErrorV1Schema.parse({
      stageCode: "engineering-data.document-conversion",
      occurredAt: new Date().toISOString(),
      causalRunId,
      code,
      category: "business-blocked",
      retryable: false,
      blockerKind: "structured-document-conversion",
      blockerRef: {
        kind: "structured-document-conversion",
        reference: { entityId: causalRunId, versionId: "1" },
      },
    });
  }
  const ref = diagnosticRef ?? staticDiagnosticRef(causalRunId);
  return ModuleErrorV1Schema.parse({
    stageCode: "engineering-data.document-conversion",
    occurredAt: new Date().toISOString(),
    causalRunId,
    code,
    category: "technical",
    retryable: code === "TRANSIENT_FAILURE",
    ...(code === "TRANSIENT_FAILURE"
      ? {
          attempt: 1,
          retryPolicyRef: { entityId: "document-conversion-retry-policy", versionId: "1" },
          diagnosticRef: ref,
        }
      : { diagnosticRef: ref }),
  });
};

const failed = (error: ModuleErrorV1): StructuredDocumentConversionResultV1 =>
  StructuredDocumentConversionResultV1Schema.parse({ kind: "failed", error });

const sourceInputFromResult = (
  result: ContextSourceResultV1,
): SourceProcessingInputV1 | ModuleErrorV1 => {
  if (result.kind === "failed") return result.error;
  if (result.result.kind !== "source-processing-input") {
    return ModuleErrorV1Schema.parse({
      stageCode: "engineering-data.document-conversion.source",
      occurredAt: new Date().toISOString(),
      causalRunId: "source-processing-input",
      code: "TERMINAL_FAILURE",
      category: "technical",
      retryable: false,
      diagnosticRef: staticDiagnosticRef("source-processing-input"),
    });
  }
  return result.result.input;
};

const toEvidenceReferences = (
  sourceVersionRef: SourceProcessingInputV1["sourceVersionRef"],
  segments: readonly { sourceSegmentId: string }[],
): EvidenceReference[] =>
  [...segments]
    .map((segment) => ({
      locator: { sourceSegmentId: segment.sourceSegmentId },
      sourceVersion: sourceVersionRef.reference,
    }))
    .sort((left, right) => {
      const leftKey = `${left.locator.sourceSegmentId}/${versionKey(left.sourceVersion)}`;
      const rightKey = `${right.locator.sourceSegmentId}/${versionKey(right.sourceVersion)}`;
      return leftKey < rightKey ? -1 : leftKey > rightKey ? 1 : 0;
    });

const toSourceSegments = (result: NormalizedDocumentResultV1): SourceSegmentV1[] =>
  result.document.sourceSegments.map((segment) => ({
    sourceSegmentId: SourceSegmentIdV1Schema.parse(segment.sourceSegmentId),
    chapterId: segment.chapterId,
    segmentId: segment.segmentId,
    kind: segment.kind,
    spatialScopeRefs: segment.spatialScopeRefs,
    locator: segment.locator,
  }));

async function* one(bytes: Uint8Array): AsyncIterable<Uint8Array> {
  yield bytes;
}

const artifactCommand = (
  command: StructuredDocumentConversionCommandV1,
  source: SourceProcessingInputV1,
  artifactId: string,
  artifactKind: "content" | "diagnostic",
  mediaType: string,
  parentArtifactRefs: readonly ArtifactRefV1[],
  evidenceReferences: readonly EvidenceReference[],
  keySuffix: string = artifactKind,
): Parameters<ArtifactStoreV1["put"]>[0] => {
  const parents = normalizeArtifactReferences(parentArtifactRefs);
  const evidence = normalizeEvidenceReferences(evidenceReferences);
  const spatialScopeRefs = [...command.authorization.spatialScopeRefs].sort((left, right) =>
    compareKeys(referenceKey(left), referenceKey(right)),
  );
  const sourceAccessGrantRefs = [...command.authorization.sourceAccessGrantRefs];
  return ArtifactPutCommandV1Schema.parse({
    schemaVersion: SCHEMA_VERSION,
    commandId: `${command.conversionId}:${keySuffix}`,
    idempotencyKey: `${command.idempotencyKey}:${keySuffix}`,
    projectId: command.projectId,
    actorId: command.actorId,
    issuedAt: command.issuedAt,
    authorization: command.authorization,
    requiredCapability: "engineering-data.write",
    artifactId,
    artifactKind,
    purposeCode: PURPOSE,
    mediaType,
    parentArtifactRefs: parents,
    evidenceReferences: evidence,
    additionalSpatialScopeRefs: spatialScopeRefs,
    additionalSourceAccessGrantRefs: sourceAccessGrantRefs,
  });
};

const auditTrailRef = (auditEntryId: string) => ({
  kind: "audit-trail" as const,
  reference: { entityId: auditEntryId, versionId: "1" },
});

const atomicCommand = (
  command: StructuredDocumentConversionCommandV1,
  payload: object,
  commandId = command.conversionId,
): AtomicCommandV1 =>
  AtomicCommandV1Schema.parse({
    projectId: command.projectId,
    commandKind: COMMAND_KIND,
    commandId,
    idempotencyKey: command.idempotencyKey,
    payload: JSON.parse(JSON.stringify(payload)) as Record<string, JsonValue>,
    actorRef: command.actorId,
    authorizationContextRef: command.authorization.authorizationContextRef,
    issuedAt: command.issuedAt,
    runId: command.runId,
    threadId: command.threadId,
  });

const conversionCommit = (
  command: StructuredDocumentConversionCommandV1,
  record: StructuredDocumentConversionRecordV1,
): AtomicCommitV1 => ({
  resultRef: record.conversionRef,
  audit: {
    auditEntryId: record.auditTrailRef.reference.entityId,
    projectId: command.projectId,
    action: PURPOSE,
    targetRef: record.conversionRef,
    actorRef: command.actorId,
    authorizationContextRef: command.authorization.authorizationContextRef,
    occurredAt: command.issuedAt,
    recordedAt: record.completedAt,
    version: record.conversionRef.reference,
    commandId: record.commandId,
    idempotencyKey: command.idempotencyKey,
    runId: command.runId,
    threadId: command.threadId,
  },
  events: [],
});

const rowToRecord = (row: ConversionRow): StructuredDocumentConversionRecordV1 => {
  if (row.schema_version !== SCHEMA_VERSION || row.command_kind !== COMMAND_KIND) {
    throw new Error("unsupported structured document conversion row version");
  }
  return StructuredDocumentConversionRecordV1Schema.parse({
    schemaVersion: SCHEMA_VERSION,
    conversionRef: StructuredDocumentConversionRefV1Schema.parse({
      kind: "structured-document-conversion",
      reference: { entityId: row.conversion_id, versionId: row.version_id },
    }),
    projectId: row.project_id,
    sourceVersionRef: row.source_version_ref,
    sourceArtifactRef: row.source_artifact_ref,
    input: { kind: row.input_kind },
    mediaType: row.media_type,
    conversionPolicyRef: row.conversion_policy_ref,
    qualityPolicyRef: row.quality_policy_ref,
    converterDeploymentRef: row.converter_deployment_ref,
    status: row.status,
    statistics: row.statistics,
    ...(row.jsonld_artifact_ref === null ? {} : { jsonLdArtifactRef: row.jsonld_artifact_ref }),
    ...(row.source_segment_set_ref === null
      ? {}
      : { sourceSegmentSetRef: row.source_segment_set_ref }),
    ...(row.diagnostic_ref === null ? {} : { diagnosticRef: row.diagnostic_ref }),
    authorizationPolicyRef: row.authorization_policy_ref,
    commandId: row.command_id,
    idempotencyKey: row.idempotency_key,
    actorId: row.actor_id,
    runId: row.run_id,
    threadId: row.thread_id,
    startedAt: asIso(row.started_at),
    completedAt: asIso(row.completed_at),
    auditTrailRef: auditTrailRef(row.audit_entry_id),
  });
};

type ExistingConversion =
  | { record?: StructuredDocumentConversionRecordV1; conflict?: false }
  | { conflict: true; error: ModuleErrorV1 };

const usesDocumentService = (kind: string): boolean =>
  kind === "docx" || kind === "text-pdf" || kind === "ocr-layout";

export interface DocumentServiceParserRequestV1 {
  readonly command: StructuredDocumentConversionCommandV1;
  readonly source: SourceProcessingInputV1;
  readonly bytes: Uint8Array;
  readonly resourcePolicy: DocumentConversionResourcePolicyV1;
  readonly signal: AbortSignal | undefined;
  readonly persistRawResponse: PersistDocumentServiceRawResponseV1;
}

export interface DocumentServiceParserOutcomeV1 {
  readonly parsedDocument: ParsedDocumentV1;
  readonly additionalParentArtifactRefs: readonly ArtifactRefV1[];
  readonly additionalEvidenceReferences: readonly EvidenceReference[];
  readonly diagnostic: JsonValue;
}

export interface DocumentServiceParserV1 {
  parse(request: DocumentServiceParserRequestV1): Promise<DocumentServiceParserOutcomeV1>;
}

export interface DocumentServiceParserFailureV1 {
  readonly code: string;
  readonly stage: string;
  readonly retryable: boolean;
  readonly message?: string;
  readonly parents?: readonly ArtifactRefV1[];
  readonly evidence?: readonly EvidenceReference[];
  readonly diagnostic?: JsonValue;
  readonly sourceSegmentId?: string;
  readonly observedBytes?: number;
}

export class DocumentServiceParserError extends DocumentParserError {
  readonly stage: string;
  readonly parents: readonly ArtifactRefV1[];
  readonly evidence: readonly EvidenceReference[];
  readonly diagnostic: JsonValue | undefined;

  constructor(failure: DocumentServiceParserFailureV1) {
    super(
      failure.code,
      failure.message ?? `document service parser failed at ${failure.stage}`,
      failure.retryable,
      failure.sourceSegmentId,
      failure.observedBytes,
    );
    this.name = "DocumentServiceParserError";
    this.stage = failure.stage;
    this.parents = [...(failure.parents ?? [])];
    this.evidence = [...(failure.evidence ?? [])];
    this.diagnostic = failure.diagnostic;
  }
}

export interface StructuredDocumentConversionControlV1 {
  readonly signal?: AbortSignal;
  readonly parsedBody?: DraftParsedDocumentBodyV1;
  readonly additionalParentArtifactRefs?: readonly ArtifactRefV1[];
}

export interface StructuredDocumentConversionAdapterOptionsV1 {
  readonly db?: Kysely<PostgresDatabase>;
  readonly transactionUnit?: TransactionUnitV1;
  readonly contextSource: EngineeringContextSourceRegistryV1;
  readonly artifactStore: ArtifactStoreV1;
  readonly resourcePolicy?: DocumentConversionResourcePolicyV1;
  readonly qualityPolicyRef: StructuredDocumentConversionCommandV1["qualityPolicyRef"];
  readonly converterDeploymentRef: StructuredDocumentConversionCommandV1["converterDeploymentRef"];
  readonly documentServiceParser?: DocumentServiceParserV1;
  readonly now?: () => Date;
}

export class StructuredDocumentConversionAdapter implements StructuredDocumentConversionPortV1 {
  readonly #db: Kysely<ConversionDatabase> | undefined;
  readonly #transactionUnit: TransactionUnitV1 | undefined;
  readonly #contextSource: EngineeringContextSourceRegistryV1;
  readonly #artifactStore: ArtifactStoreV1;
  readonly #policy: DocumentConversionResourcePolicyV1;
  readonly #qualityPolicyRef: StructuredDocumentConversionCommandV1["qualityPolicyRef"];
  readonly #converterDeploymentRef: StructuredDocumentConversionCommandV1["converterDeploymentRef"];
  readonly #documentServiceParser: DocumentServiceParserV1 | undefined;
  readonly #now: () => Date;
  readonly #memoryRecords = new Map<
    string,
    { hash: string; record: StructuredDocumentConversionRecordV1 }
  >();

  constructor(options: StructuredDocumentConversionAdapterOptionsV1) {
    this.#db = options.db as Kysely<ConversionDatabase> | undefined;
    this.#transactionUnit = options.transactionUnit;
    this.#contextSource = options.contextSource;
    this.#artifactStore = options.artifactStore;
    this.#qualityPolicyRef = options.qualityPolicyRef;
    this.#converterDeploymentRef = options.converterDeploymentRef;
    this.#documentServiceParser = options.documentServiceParser;
    this.#policy = parseResourcePolicy(
      options.resourcePolicy ?? DEFAULT_DOCUMENT_CONVERSION_RESOURCE_POLICY_V1,
    );
    this.#now = options.now ?? (() => new Date());
    if ((this.#db === undefined) !== (this.#transactionUnit === undefined)) {
      throw new TypeError("document conversion db and transactionUnit must be provided together");
    }
  }

  async convert(
    request: StructuredDocumentConversionCommandV1,
    control: StructuredDocumentConversionControlV1 = {},
  ): Promise<StructuredDocumentConversionResultV1> {
    const parsed = StructuredDocumentConversionCommandV1Schema.safeParse(request);
    if (!parsed.success) {
      return failed(
        ModuleErrorV1Schema.parse({
          stageCode: "engineering-data.document-conversion.contract",
          occurredAt: new Date().toISOString(),
          causalRunId: "structured-document-conversion",
          code: "UNSUPPORTED_CONTRACT",
          category: "technical",
          retryable: false,
          schemaVersion: SCHEMA_VERSION,
        }),
      );
    }
    const command = parsed.data;
    if (
      !sameVersion(command.conversionPolicyRef, this.#policy.policyRef) ||
      !sameVersion(command.qualityPolicyRef, this.#qualityPolicyRef) ||
      !sameVersion(command.converterDeploymentRef, this.#converterDeploymentRef)
    ) {
      return failed(moduleError("BUSINESS_BLOCKED", command.runId));
    }
    const sourceQuery: ResolveSourceProcessingInputQueryV1 =
      ResolveSourceProcessingInputQueryV1Schema.parse({
        queryId: command.conversionId,
        projectId: command.projectId,
        actorId: command.actorId,
        requestedAt: command.issuedAt,
        authorization: command.authorization,
        sourceVersionRef: command.sourceVersionRef,
      });
    let source: SourceProcessingInputV1;
    try {
      const sourceResult = sourceInputFromResult(
        await this.#contextSource.resolveSourceProcessingInput(sourceQuery),
      );
      if ("code" in sourceResult) return failed(sourceResult);
      source = sourceResult;
    } catch {
      return failed(moduleError("TERMINAL_FAILURE", command.runId));
    }
    if (
      referenceKey(source.sourceArtifactRef) !== referenceKey(command.sourceArtifactRef) ||
      referenceKey(source.sourceVersionRef) !== referenceKey(command.sourceVersionRef)
    ) {
      return failed(
        usesDocumentService(command.input.kind)
          ? this.#serviceAuthorizationDenied(command)
          : moduleError("BUSINESS_BLOCKED", command.runId),
      );
    }

    let existing: ExistingConversion;
    try {
      existing = await this.#readExisting(command);
    } catch {
      return failed(moduleError("TRANSIENT_FAILURE", command.runId));
    }
    if (existing.conflict === true) return failed(existing.error);
    if (existing.record !== undefined) {
      if (
        existing.record.status !== "succeeded" ||
        existing.record.jsonLdArtifactRef === undefined ||
        existing.record.sourceSegmentSetRef === undefined
      ) {
        return failed(
          moduleError("TERMINAL_FAILURE", command.runId, existing.record.diagnosticRef),
        );
      }
      return existing.record.status === "succeeded"
        ? StructuredDocumentConversionResultV1Schema.parse({
            kind: "succeeded",
            result: {
              conversionRef: existing.record.conversionRef,
              jsonLdArtifactRef: existing.record.jsonLdArtifactRef,
              sourceSegmentSetRef: existing.record.sourceSegmentSetRef,
            },
          })
        : failed(moduleError("TERMINAL_FAILURE", command.runId, existing.record.diagnosticRef));
    }

    if (this.#db !== undefined && this.#transactionUnit !== undefined) {
      try {
        const atomic = atomicCommand(
          command,
          conversionPayload(command),
          `${command.conversionId}:parse-request`,
        );
        await this.#transactionUnit.execute(
          {
            ...atomic,
            commandKind: "materials.request-parse.v1",
            idempotencyKey: `${command.idempotencyKey}:parse-request`,
          },
          async (context) => {
            const result = await new PostgresMaterialStoreV1(
              this.#db! as unknown as Kysely<PostgresDatabase>,
            )
              .beginParse(context, command)
              .catch((error: unknown) => {
                if (error instanceof MaterialError)
                  throw Object.assign(
                    makePersistenceError("TRANSACTION_FAILED", "materials.parse-request"),
                    { materialFailure: error },
                  );
                throw error;
              });
            return {
              resultRef: result.parseResultRef,
              audit: {
                auditEntryId: `audit-parse-request-${command.conversionId}`,
                projectId: command.projectId,
                action: "materials.request-parse",
                targetRef: result.parseResultRef,
                actorRef: command.actorId,
                authorizationContextRef: command.authorization.authorizationContextRef,
                occurredAt: command.issuedAt,
                recordedAt: iso(this.#now),
                version: result.parseResultRef.reference,
              },
              events: [],
            };
          },
        );
      } catch (error) {
        if (
          error instanceof PostgresPersistenceError &&
          "materialFailure" in error &&
          error.materialFailure instanceof MaterialError
        )
          return failed(
            error.materialFailure.code === "AUTHORIZATION_DENIED"
              ? this.#serviceAuthorizationDenied(command)
              : moduleError("BUSINESS_BLOCKED", command.runId),
          );
        return failed(moduleError("TRANSIENT_FAILURE", command.runId));
      }
    }

    const startedAt = iso(this.#now);
    let bytes: Uint8Array;
    try {
      bytes = await this.#readInput(command, source);
    } catch (error) {
      if (usesDocumentService(command.input.kind)) {
        const unauthorized =
          error instanceof ArtifactStoreError
            ? error.code === "ARTIFACT_REFERENCE_NOT_FOUND" ||
              error.code === "ARTIFACT_ACCESS_DENIED"
            : error instanceof DocumentParserError && error.code === "ARTIFACT_REFERENCE_INVALID";
        // 缺失、跨工程或引用不符的工件在联系 OCR 前与 C11 拒绝同形，不写存在性细节。
        if (unauthorized) return failed(this.#serviceAuthorizationDenied(command));
      }
      return this.#finishFailure(command, source, startedAt, "input", error);
    }

    let parsedDocument: DocumentServiceParserOutcomeV1;
    if (control.parsedBody === undefined) {
      try {
        parsedDocument = await this.#parseDocument(command, source, bytes, control);
      } catch (error) {
        return this.#finishFailure(
          command,
          source,
          startedAt,
          "parse",
          error,
          [],
          bytes.byteLength,
        );
      }
    } else {
      try {
        const body = DraftParsedDocumentBodyV1Schema.parse(control.parsedBody);
        if (
          body.inputKind !== command.input.kind ||
          body.mediaType !== command.mediaType ||
          body.inputBytes !== bytes.byteLength
        ) {
          throw new DocumentParserError(
            "PARSED_DOCUMENT_BODY_MISMATCH",
            "parsed draft body does not match the formal source input",
          );
        }
        parsedDocument = {
          parsedDocument: bindParsedDocumentBody(body, source),
          additionalParentArtifactRefs: control.additionalParentArtifactRefs ?? [],
          additionalEvidenceReferences: [],
          diagnostic: {
            schemaVersion: SCHEMA_VERSION,
            parser: command.input.kind,
            source: "draft-body",
          },
        };
      } catch (error) {
        return this.#finishFailure(
          command,
          source,
          startedAt,
          "parse",
          error,
          [],
          bytes.byteLength,
        );
      }
    }
    return this.#finalizeParsedDocument(
      command,
      source,
      startedAt,
      bytes.byteLength,
      parsedDocument,
      control,
    );
  }

  /**
   * D-01 OCR 前的授权归一：缺失、跨工程或引用不符的 source/artifact/manifest
   * 与 C11 的 AUTHORIZATION_DENIED 对调用方不可区分，且不写存在性细节。
   */
  #serviceAuthorizationDenied(command: StructuredDocumentConversionCommandV1): ModuleErrorV1 {
    return ModuleErrorV1Schema.parse({
      stageCode: "engineering-data.document-conversion.authorization",
      occurredAt: new Date().toISOString(),
      causalRunId: command.runId,
      code: "AUTHORIZATION_DENIED",
      category: "authorization",
      retryable: false,
      requiredCapability: "engineering-data.write",
      authorizationPolicyRef: command.authorization.authorizationPolicyRef,
    });
  }

  async #parseDocument(
    command: StructuredDocumentConversionCommandV1,
    source: SourceProcessingInputV1,
    bytes: Uint8Array,
    control: StructuredDocumentConversionControlV1,
  ): Promise<DocumentServiceParserOutcomeV1> {
    if (usesDocumentService(command.input.kind)) {
      if (this.#documentServiceParser === undefined) {
        throw new DocumentServiceParserError({
          code: "MINERU_DEPLOYMENT_NOT_FOUND",
          stage: "deployment",
          retryable: false,
        });
      }
      return this.#documentServiceParser.parse({
        command,
        source,
        bytes,
        resourcePolicy: this.#policy,
        signal: control.signal,
        persistRawResponse: (response) => this.#persistRawResponse(command, source, response),
      });
    }
    const context: DocumentParserContextV1 = {
      source,
      inputKind: command.input.kind,
      mediaType: command.mediaType,
      ...(command.input.kind === "text-plain" && command.input.format !== undefined
        ? { format: command.input.format }
        : {}),
    };
    const document = await parseStructuredDocument(bytes, context, this.#policy);
    return {
      parsedDocument: document,
      additionalParentArtifactRefs: [],
      additionalEvidenceReferences: [],
      diagnostic: { schemaVersion: SCHEMA_VERSION, parser: command.input.kind },
    };
  }

  async #finalizeParsedDocument(
    command: StructuredDocumentConversionCommandV1,
    source: SourceProcessingInputV1,
    startedAt: string,
    inputBytes: number,
    parsed: DocumentServiceParserOutcomeV1,
    control: StructuredDocumentConversionControlV1,
  ): Promise<StructuredDocumentConversionResultV1> {
    const assertControl = (): void => {
      if (!usesDocumentService(command.input.kind)) return;
      const failure = control.signal?.aborted
        ? MINERU_ERROR_CODES_V1.aborted
        : control.parsedBody === undefined && Date.now() >= Date.parse(command.deadlineAt)
          ? MINERU_ERROR_CODES_V1.timeout
          : undefined;
      if (failure !== undefined) {
        throw new DocumentServiceParserError({
          ...failure,
          parents: parsed.additionalParentArtifactRefs,
          evidence: parsed.additionalEvidenceReferences,
          diagnostic: parsed.diagnostic,
        });
      }
    };
    let converted: NormalizedDocumentResultV1;
    try {
      assertControl();
      const strategy: DocumentConversionStrategyV1 = {
        strategyVersion: [
          command.conversionPolicyRef,
          command.qualityPolicyRef,
          command.converterDeploymentRef,
        ]
          .map((reference) => `${reference.entityId}@${reference.versionId}`)
          .join("|"),
      };
      const document =
        this.#db === undefined
          ? parsed.parsedDocument
          : bindDocumentParseNamespace(parsed.parsedDocument, {
              kind: "material-parse-result",
              reference: { entityId: command.conversionId, versionId: "1" },
            });
      converted = convertParsedDocument(document, strategy);
      if (converted.document.textBlocks.length > this.#policy.maxOutputBlocks) {
        throw new DocumentParserError(
          "OUTPUT_LIMIT_EXCEEDED",
          "normalized document exceeds policy output block limit",
        );
      }
    } catch (error) {
      return this.#finishFailure(
        command,
        source,
        startedAt,
        "parse",
        error,
        parsed.additionalParentArtifactRefs,
        inputBytes,
      );
    }

    const evidenceReferences = mergeEvidenceReferences([
      toEvidenceReferences(source.sourceVersionRef, converted.document.sourceSegments),
      parsed.additionalEvidenceReferences,
    ]);
    let normalizationDiagnosticRef: ArtifactRefV1 | undefined;
    if (usesDocumentService(command.input.kind)) {
      try {
        normalizationDiagnosticRef = await this.#persistServiceNormalizationDiagnostic(
          command,
          source,
          parsed,
        );
      } catch {
        return this.#finishFailure(
          command,
          source,
          startedAt,
          "output",
          new DocumentServiceParserError({
            code: "MINERU_ARTIFACT_PERSISTENCE_FAILED",
            stage: "artifact",
            retryable: true,
            message: "document service diagnostic could not be durably stored and re-read",
            parents: parsed.additionalParentArtifactRefs,
          }),
          parsed.additionalParentArtifactRefs,
          inputBytes,
        );
      }
    }
    const parentArtifactRefs = normalizeArtifactReferences([
      source.sourceArtifactRef,
      ...parsed.additionalParentArtifactRefs,
      ...(normalizationDiagnosticRef === undefined ? [] : [normalizationDiagnosticRef]),
    ]);
    let jsonLdArtifact: ArtifactPutResultV1;
    try {
      assertControl();
      const bytesOut = new TextEncoder().encode(JSON.stringify(converted.jsonLd));
      const putCommand = artifactCommand(
        command,
        source,
        `conversion-${command.conversionId}`,
        "content",
        "application/ld+json",
        parentArtifactRefs,
        evidenceReferences,
      );
      jsonLdArtifact = await this.#artifactStore.put(putCommand, one(bytesOut));
    } catch (error) {
      return this.#finishFailure(
        command,
        source,
        startedAt,
        "output",
        error,
        parentArtifactRefs,
        inputBytes,
      );
    }

    const segmentCommand = {
      commandId: command.conversionId,
      idempotencyKey: `${command.idempotencyKey}:segments`,
      projectId: command.projectId,
      actorId: command.actorId,
      issuedAt: command.issuedAt,
      authorization: command.authorization,
      sourceVersionRef: source.sourceVersionRef,
      ...(this.#db === undefined
        ? {}
        : {
            materialParseResultRef: {
              kind: "material-parse-result" as const,
              reference: { entityId: command.conversionId, versionId: "1" },
            },
          }),
      sourceId: source.sourceId,
      segments: toSourceSegments(converted),
    };
    let segmentResult: ContextSourceResultV1;
    try {
      assertControl();
      segmentResult = await this.#contextSource.registerSegments(segmentCommand);
    } catch (error) {
      return this.#finishFailure(
        command,
        source,
        startedAt,
        "segments",
        error,
        [ContentArtifactRefV1Schema.parse(jsonLdArtifact.artifactRef)],
        inputBytes,
      );
    }
    if (segmentResult.kind === "failed") {
      return this.#finishFailure(
        command,
        source,
        startedAt,
        "segments",
        segmentResult.error,
        [ContentArtifactRefV1Schema.parse(jsonLdArtifact.artifactRef)],
        inputBytes,
      );
    }
    if (segmentResult.result.kind !== "source-segment-set") {
      return this.#finishFailure(
        command,
        source,
        startedAt,
        "segments",
        new Error("source segment registration returned an unexpected result"),
        [ContentArtifactRefV1Schema.parse(jsonLdArtifact.artifactRef)],
        inputBytes,
      );
    }

    const completedAt = iso(this.#now);
    const record = StructuredDocumentConversionRecordV1Schema.parse({
      schemaVersion: SCHEMA_VERSION,
      conversionRef: {
        kind: "structured-document-conversion",
        reference: { entityId: command.conversionId, versionId: "1" },
      },
      projectId: command.projectId,
      sourceVersionRef: source.sourceVersionRef,
      sourceArtifactRef: source.sourceArtifactRef,
      input: command.input,
      mediaType: command.mediaType,
      conversionPolicyRef: command.conversionPolicyRef,
      qualityPolicyRef: command.qualityPolicyRef,
      converterDeploymentRef: command.converterDeploymentRef,
      status: "succeeded",
      statistics: {
        ...converted.document.statistics,
        durationMs: Math.max(0, Date.parse(completedAt) - Date.parse(startedAt)),
      },
      jsonLdArtifactRef: ContentArtifactRefV1Schema.parse(jsonLdArtifact.artifactRef),
      sourceSegmentSetRef: segmentResult.result.segmentSet.sourceSegmentSetRef,
      authorizationPolicyRef: command.authorization.authorizationPolicyRef,
      commandId: recordCommandId(command.conversionId),
      idempotencyKey: command.idempotencyKey,
      runId: command.runId,
      threadId: command.threadId,
      actorId: command.actorId,
      startedAt,
      completedAt,
      auditTrailRef: auditTrailRef(recordAuditEntryId(command.conversionId)),
    });
    try {
      const persisted = await this.#persist(command, record);
      return StructuredDocumentConversionResultV1Schema.parse({
        kind: "succeeded",
        result: {
          conversionRef: persisted.conversionRef,
          jsonLdArtifactRef: persisted.jsonLdArtifactRef,
          sourceSegmentSetRef: persisted.sourceSegmentSetRef,
        },
      });
    } catch {
      return failed(moduleError("TRANSIENT_FAILURE", command.runId));
    }
  }

  async read(
    query: StructuredDocumentConversionQueryV1,
  ): Promise<StructuredDocumentConversionReadResultV1> {
    const parsed = StructuredDocumentConversionQueryV1Schema.safeParse(query);
    if (!parsed.success) {
      return StructuredDocumentConversionReadResultV1Schema.parse({
        kind: "failed",
        error: ModuleErrorV1Schema.parse({
          stageCode: "engineering-data.document-conversion.contract",
          occurredAt: new Date().toISOString(),
          causalRunId: "structured-document-conversion-read",
          code: "UNSUPPORTED_CONTRACT",
          category: "technical",
          retryable: false,
          schemaVersion: SCHEMA_VERSION,
        }),
      });
    }
    const valid = parsed.data;
    const denied = StructuredDocumentConversionReadResultV1Schema.parse({
      kind: "failed",
      error: {
        stageCode: "engineering-data.document-conversion.read",
        occurredAt: new Date().toISOString(),
        causalRunId: valid.queryId,
        code: "AUTHORIZATION_DENIED",
        category: "authorization",
        retryable: false,
        requiredCapability: "engineering-data.read",
        authorizationPolicyRef: valid.authorization.authorizationPolicyRef,
      },
    });
    let record: StructuredDocumentConversionRecordV1 | undefined;
    try {
      record = await this.#readByRef(valid.projectId, valid.conversionRef);
    } catch {
      return StructuredDocumentConversionReadResultV1Schema.parse({
        kind: "failed",
        error: moduleError("TRANSIENT_FAILURE", valid.queryId),
      });
    }
    if (record === undefined || record.sourceVersionRef === undefined) {
      return denied;
    }
    let authorizationResult: ContextSourceResultV1;
    try {
      const authorizationQuery: ResolveSourceVersionForReadQueryV1 =
        ResolveSourceVersionForReadQueryV1Schema.parse({
          queryId: valid.queryId,
          projectId: valid.projectId,
          actorId: valid.actorId,
          requestedAt: valid.requestedAt,
          authorization: valid.authorization,
          sourceVersionRef: record.sourceVersionRef,
        });
      authorizationResult =
        await this.#contextSource.resolveSourceVersionForRead(authorizationQuery);
    } catch {
      return StructuredDocumentConversionReadResultV1Schema.parse({
        kind: "failed",
        error: moduleError("TRANSIENT_FAILURE", valid.queryId),
      });
    }
    if (authorizationResult.kind === "failed") {
      if (authorizationResult.error.code === "AUTHORIZATION_DENIED") return denied;
      return StructuredDocumentConversionReadResultV1Schema.parse(authorizationResult);
    }
    return StructuredDocumentConversionReadResultV1Schema.parse({
      kind: "succeeded",
      result: { conversion: record },
    });
  }

  async #readInput(
    command: StructuredDocumentConversionCommandV1,
    source: SourceProcessingInputV1,
  ): Promise<Uint8Array> {
    const request = ArtifactReadRequestV1Schema.parse({
      schemaVersion: SCHEMA_VERSION,
      requestId: `${command.conversionId}:input`,
      idempotencyKey: `${command.idempotencyKey}:input`,
      artifactRef: source.sourceArtifactRef,
      projectId: command.projectId,
      actorId: command.actorId,
      requestedAt: command.issuedAt,
      purposeCode: "engineering-data.register-source-delivery",
      requiredCapability: "engineering-data.write",
      authorization: command.authorization,
    });
    const handle = await this.#artifactStore.open(request);
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of handle.content) {
      if (!(chunk instanceof Uint8Array))
        throw new DocumentParserError("ARTIFACT_INVALID", "input artifact chunk is invalid");
      size += chunk.byteLength;
      if (size > this.#policy.maxInputBytes)
        throw new DocumentParserError(
          "INPUT_LIMIT_EXCEEDED",
          "input exceeds policy limit",
          false,
          undefined,
          size,
        );
      chunks.push(chunk);
    }
    await handle.completed;
    if (referenceKey(handle.manifest.artifactRef) !== referenceKey(source.sourceArtifactRef)) {
      throw new DocumentParserError(
        "ARTIFACT_REFERENCE_INVALID",
        "input artifact reference mismatch",
        false,
        undefined,
        size,
      );
    }
    if (handle.manifest.mediaType !== command.mediaType) {
      throw new DocumentParserError(
        "MEDIA_TYPE_UNSUPPORTED",
        "input artifact media type mismatch",
        false,
        undefined,
        size,
      );
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return bytes;
  }

  async #persistRawResponse(
    command: StructuredDocumentConversionCommandV1,
    source: SourceProcessingInputV1,
    response: DocumentServiceRawHttpResponseV1,
  ): Promise<PersistedDocumentServiceRawResponseV1> {
    const envelope = {
      schemaVersion: SCHEMA_VERSION,
      stage: "document-service-raw-response",
      conversionRef: {
        kind: "structured-document-conversion",
        reference: { entityId: command.conversionId, versionId: "1" },
      },
      projectId: command.projectId,
      sourceVersionRef: source.sourceVersionRef,
      sourceArtifactRef: source.sourceArtifactRef,
      converterDeploymentRef: command.converterDeploymentRef,
      qualityPolicyRef: command.qualityPolicyRef,
      attempt: response.attempt,
      httpStatus: response.httpStatus,
      responseBytes: response.bytes.byteLength,
      trace: response.trace,
      responseBodyBase64: Buffer.from(response.bytes).toString("base64"),
    };
    const bytes = new TextEncoder().encode(JSON.stringify(envelope));
    const result = await this.#artifactStore.put(
      artifactCommand(
        command,
        source,
        `document-service-raw-response-${command.conversionId}-attempt-${response.attempt}`,
        "diagnostic",
        "application/json",
        [source.sourceArtifactRef],
        [],
        `document-service-raw:${response.attempt}`,
      ),
      one(bytes),
    );
    const artifactRef = ArtifactRefV1Schema.parse(result.artifactRef);
    return {
      artifactRef,
      bytes: await this.#readRawResponse(
        command,
        artifactRef,
        response.attempt,
        bytes.byteLength,
        response.maxBytes,
      ),
    };
  }

  async #readRawResponse(
    command: StructuredDocumentConversionCommandV1,
    artifactRef: ArtifactRefV1,
    attempt: number,
    envelopeByteLength: number,
    maxBytes: number,
  ): Promise<Uint8Array> {
    const handle: ArtifactReadHandleV1 = await this.#artifactStore.open(
      ArtifactReadRequestV1Schema.parse({
        schemaVersion: SCHEMA_VERSION,
        requestId: `${command.conversionId}:document-service-raw:${attempt}`,
        idempotencyKey: `${command.idempotencyKey}:document-service-raw:${attempt}`,
        artifactRef,
        projectId: command.projectId,
        actorId: command.actorId,
        requestedAt: command.issuedAt,
        purposeCode: PURPOSE,
        requiredCapability: "engineering-data.write",
        authorization: command.authorization,
      }),
    );
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of handle.content) {
      if (!(chunk instanceof Uint8Array)) throw new TypeError("raw response chunk is invalid");
      size += chunk.byteLength;
      if (size > envelopeByteLength) {
        throw new RangeError("raw response envelope exceeds its persisted byte length");
      }
      chunks.push(chunk);
    }
    await handle.completed;
    if (size !== envelopeByteLength) {
      throw new RangeError("raw response envelope byte length changed after persistence");
    }
    if (referenceKey(handle.manifest.artifactRef) !== referenceKey(artifactRef)) {
      throw new TypeError("raw response artifact reference mismatch");
    }
    const envelopeBytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      envelopeBytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    const envelope = JSON.parse(new TextDecoder().decode(envelopeBytes)) as {
      readonly responseBodyBase64?: unknown;
    };
    if (typeof envelope.responseBodyBase64 !== "string") {
      throw new TypeError("raw response envelope is missing its response body");
    }
    const bytes = new Uint8Array(Buffer.from(envelope.responseBodyBase64, "base64"));
    if (bytes.byteLength > maxBytes) {
      throw new RangeError("raw response exceeds the frozen response limit");
    }
    return bytes;
  }

  /**
   * D-02/D-11：把 parser 的成功诊断以既有 C04 normalization `diagnostic` 耐久
   * 保存并受权复验；完整服务版本仍由 raw diagnostic parents 提供。
   */
  async #persistServiceNormalizationDiagnostic(
    command: StructuredDocumentConversionCommandV1,
    source: SourceProcessingInputV1,
    parsed: DocumentServiceParserOutcomeV1,
  ): Promise<ArtifactRefV1> {
    const bytes = new TextEncoder().encode(
      JSON.stringify({
        schemaVersion: SCHEMA_VERSION,
        stage: "document-service-normalization-diagnostic",
        conversionRef: {
          kind: "structured-document-conversion",
          reference: { entityId: command.conversionId, versionId: "1" },
        },
        projectId: command.projectId,
        sourceVersionRef: source.sourceVersionRef,
        sourceArtifactRef: source.sourceArtifactRef,
        converterDeploymentRef: command.converterDeploymentRef,
        qualityPolicyRef: command.qualityPolicyRef,
        diagnostic: parsed.diagnostic,
      }),
    );
    const result = await this.#artifactStore.put(
      artifactCommand(
        command,
        source,
        `document-service-normalization-diagnostic-${command.conversionId}`,
        "diagnostic",
        "application/json",
        [source.sourceArtifactRef, ...parsed.additionalParentArtifactRefs],
        [],
        "document-service-normalization-diagnostic",
      ),
      one(bytes),
    );
    const artifactRef = ArtifactRefV1Schema.parse(result.artifactRef);
    await this.#readVerifiedDiagnostic(
      command,
      artifactRef,
      "document-service-normalization-diagnostic",
      bytes.byteLength,
    );
    return artifactRef;
  }

  async #readVerifiedDiagnostic(
    command: StructuredDocumentConversionCommandV1,
    artifactRef: ArtifactRefV1,
    keySuffix: string,
    byteLength: number,
  ): Promise<void> {
    const handle: ArtifactReadHandleV1 = await this.#artifactStore.open(
      ArtifactReadRequestV1Schema.parse({
        schemaVersion: SCHEMA_VERSION,
        requestId: `${command.conversionId}:${keySuffix}`,
        idempotencyKey: `${command.idempotencyKey}:${keySuffix}`,
        artifactRef,
        projectId: command.projectId,
        actorId: command.actorId,
        requestedAt: command.issuedAt,
        purposeCode: PURPOSE,
        requiredCapability: "engineering-data.write",
        authorization: command.authorization,
      }),
    );
    let size = 0;
    for await (const chunk of handle.content) {
      if (!(chunk instanceof Uint8Array)) throw new TypeError("diagnostic chunk is invalid");
      size += chunk.byteLength;
      if (size > byteLength) {
        throw new RangeError("diagnostic exceeds its persisted byte length");
      }
    }
    await handle.completed;
    if (size !== byteLength) {
      throw new RangeError("diagnostic byte length changed after persistence");
    }
    if (referenceKey(handle.manifest.artifactRef) !== referenceKey(artifactRef)) {
      throw new TypeError("diagnostic artifact reference mismatch");
    }
  }

  async #finishFailure(
    command: StructuredDocumentConversionCommandV1,
    source: SourceProcessingInputV1,
    startedAt: string,
    stage: string,
    reason: unknown,
    parents: readonly ArtifactRefV1[] = [],
    inputBytes = 0,
  ): Promise<StructuredDocumentConversionResultV1> {
    let diagnosticRef: DiagnosticArtifactRefV1 | undefined;
    try {
      const serviceFailure = reason instanceof DocumentServiceParserError ? reason : undefined;
      const complianceIssue =
        reason instanceof DocumentConversionValidationError ? reason.report.issues[0] : undefined;
      const reasonCode =
        reason instanceof DocumentParserError
          ? reason.code
          : (complianceIssue?.code ??
            (typeof reason === "object" && reason !== null && "code" in reason
              ? String((reason as { code: unknown }).code)
              : "CONVERSION_FAILED"));
      const retryable =
        reason instanceof DocumentParserError
          ? reason.retryable
          : typeof reason === "object" && reason !== null && "retryable" in reason
            ? Boolean((reason as { retryable?: unknown }).retryable)
            : false;
      const failureReason = reason instanceof Error ? reason.message : reasonCode;
      const detail = {
        schemaVersion: SCHEMA_VERSION,
        stage,
        reasonCode,
        failureReason,
        retryable,
        ...(reasonCode.includes("LIMIT") ? { limitCode: reasonCode } : {}),
        inputBytes:
          inputBytes > 0
            ? inputBytes
            : reason instanceof DocumentParserError
              ? (reason.observedBytes ?? 0)
              : 0,
        inputKind: command.input.kind,
        sourceVersionRef: source.sourceVersionRef,
        ...(serviceFailure === undefined
          ? {}
          : { serviceStage: serviceFailure.stage, serviceDiagnostic: serviceFailure.diagnostic }),
        sourceSegmentId:
          reason instanceof DocumentParserError
            ? reason.sourceSegmentId
            : complianceIssue?.sourceSegmentId,
      };
      const bytes = new TextEncoder().encode(JSON.stringify(detail));
      const parentRefs = normalizeArtifactReferences([
        source.sourceArtifactRef,
        ...parents,
        ...(serviceFailure?.parents ?? []),
      ]);
      const evidence = mergeEvidenceReferences([
        toEvidenceReferences(source.sourceVersionRef, []),
        serviceFailure?.evidence ?? [],
      ]);
      const result = await this.#artifactStore.put(
        artifactCommand(
          command,
          source,
          `conversion-diagnostic-${command.conversionId}`,
          "diagnostic",
          "application/json",
          parentRefs,
          evidence,
        ),
        one(bytes),
      );
      diagnosticRef = DiagnosticArtifactRefV1Schema.parse(result.artifactRef);
    } catch {
      diagnosticRef = undefined;
    }
    if (diagnosticRef === undefined) {
      return failed(moduleError("TRANSIENT_FAILURE", command.runId));
    }
    const error = moduleError("TERMINAL_FAILURE", command.runId, diagnosticRef);
    const completedAt = iso(this.#now);
    const record = StructuredDocumentConversionRecordV1Schema.parse({
      schemaVersion: SCHEMA_VERSION,
      conversionRef: {
        kind: "structured-document-conversion",
        reference: { entityId: command.conversionId, versionId: "1" },
      },
      projectId: command.projectId,
      sourceVersionRef: source.sourceVersionRef,
      sourceArtifactRef: source.sourceArtifactRef,
      input: command.input,
      mediaType: command.mediaType,
      conversionPolicyRef: command.conversionPolicyRef,
      qualityPolicyRef: command.qualityPolicyRef,
      converterDeploymentRef: command.converterDeploymentRef,
      status: "failed",
      statistics: {
        inputBytes:
          inputBytes > 0
            ? inputBytes
            : reason instanceof DocumentParserError
              ? (reason.observedBytes ?? 0)
              : 0,
        outputBytes: 0,
        textBlockCount: 0,
        sourceSegmentCount: 0,
        pageCount: 0,
        tableCount: 0,
        cellCount: 0,
        durationMs: Math.max(0, Date.parse(completedAt) - Date.parse(startedAt)),
        ...(reason instanceof DocumentParserError && reason.code.includes("LIMIT")
          ? { limitCode: reason.code }
          : {}),
      },
      ...(diagnosticRef === undefined ? {} : { diagnosticRef }),
      authorizationPolicyRef: command.authorization.authorizationPolicyRef,
      commandId: recordCommandId(command.conversionId),
      idempotencyKey: command.idempotencyKey,
      runId: command.runId,
      threadId: command.threadId,
      actorId: command.actorId,
      startedAt,
      completedAt,
      auditTrailRef: auditTrailRef(recordAuditEntryId(command.conversionId)),
    });
    try {
      await this.#persist(command, record);
    } catch {
      return failed(moduleError("TRANSIENT_FAILURE", command.runId, diagnosticRef));
    }
    return failed(error);
  }

  async #persist(
    command: StructuredDocumentConversionCommandV1,
    record: StructuredDocumentConversionRecordV1,
  ): Promise<StructuredDocumentConversionRecordV1> {
    const key = `${command.projectId}\u0000${COMMAND_KIND}\u0000${command.idempotencyKey}`;
    const hash = sha256CanonicalJson(conversionPayload(command));
    if (this.#db === undefined || this.#transactionUnit === undefined) {
      const prior = this.#memoryRecords.get(key);
      if (prior !== undefined && prior.hash !== hash) throw new Error("idempotency conflict");
      if (prior !== undefined) return prior.record;
      this.#memoryRecords.set(key, { hash, record });
      return record;
    }
    const db = this.#db;
    const transactionUnit = this.#transactionUnit;
    const atomic = atomicCommand(command, conversionPayload(command), record.commandId);
    await transactionUnit.execute(atomic, async (context) => {
      const transaction = getPostgresTransaction(context) as unknown as ConversionTransaction;
      await transaction
        .insertInto("business.structured_document_conversions")
        .values({
          schema_version: record.schemaVersion,
          conversion_id: record.conversionRef.reference.entityId,
          version_id: record.conversionRef.reference.versionId,
          project_id: record.projectId,
          command_kind: COMMAND_KIND,
          source_version_ref: jsonValue(record.sourceVersionRef),
          source_artifact_ref: jsonValue(record.sourceArtifactRef),
          material_parse_result_ref: jsonValue({
            kind: "material-parse-result",
            reference: record.conversionRef.reference,
          }),
          material_original_ref: sql`(SELECT jsonb_build_object('kind', 'material-original', 'reference',
            jsonb_build_object('entityId', original_id, 'versionId', original_version_id))
            FROM business.material_parse_results WHERE parse_result_id = ${record.conversionRef.reference.entityId}
              AND version_id = ${record.conversionRef.reference.versionId} AND owner_namespace = ${record.projectId})`,
          input_kind: record.input.kind,
          media_type: record.mediaType,
          conversion_policy_ref: jsonValue(record.conversionPolicyRef),
          quality_policy_ref: jsonValue(record.qualityPolicyRef),
          converter_deployment_ref: jsonValue(record.converterDeploymentRef),
          parser_set_version: `${record.converterDeploymentRef.entityId}@${record.converterDeploymentRef.versionId}`,
          status: record.status,
          jsonld_artifact_ref:
            record.jsonLdArtifactRef === undefined ? null : jsonValue(record.jsonLdArtifactRef),
          source_segment_set_ref:
            record.sourceSegmentSetRef === undefined ? null : jsonValue(record.sourceSegmentSetRef),
          diagnostic_ref:
            record.diagnosticRef === undefined ? null : jsonValue(record.diagnosticRef),
          authorization_policy_ref: jsonValue(record.authorizationPolicyRef),
          command_id: record.commandId,
          idempotency_key: record.idempotencyKey,
          actor_id: record.actorId,
          run_id: record.runId,
          thread_id: record.threadId,
          statistics: jsonValue(record.statistics),
          started_at: record.startedAt,
          completed_at: record.completedAt,
          audit_entry_id: record.auditTrailRef.reference.entityId,
          created_at: sql`clock_timestamp()`,
        } satisfies InsertObject<ConversionDatabase, "business.structured_document_conversions">)
        .execute();
      const parsed = await new PostgresMaterialStoreV1(
        db as unknown as Kysely<PostgresDatabase>,
      ).completeParse(context, record);
      const committed = conversionCommit(command, record);
      return {
        ...committed,
        events: [
          ...committed.events,
          DomainEventV1Schema.parse({
            schemaVersion: "1",
            eventId: `material-parse:${command.conversionId}`,
            eventVersion: 1,
            eventType: "materials.material-parse-completed.v1",
            projectId: command.projectId,
            aggregateRef: parsed.result.parseResultRef,
            occurredAt: record.completedAt,
            recordedAt: record.completedAt,
            causationId: record.commandId,
            correlationId: record.runId,
            producerCommandId: atomic.commandId,
            idempotencyKey: atomic.idempotencyKey,
            authorizationContextRef: atomic.authorizationContextRef,
            auditTrailRef: {
              kind: "audit-trail",
              reference: {
                entityId: committed.audit.auditEntryId,
                versionId: committed.audit.version.versionId,
              },
            },
            payload: {
              ownerScope: { kind: "project", projectId: record.projectId },
              materialId: parsed.materialId,
              originalRef: parsed.result.originalRef,
              parseResultRef: parsed.result.parseResultRef,
              status: record.status,
            },
          }),
        ],
      };
    });
    const persisted = await db
      .selectFrom("business.structured_document_conversions")
      .selectAll()
      .where("project_id", "=", record.projectId)
      .where("conversion_id", "=", record.conversionRef.reference.entityId)
      .where("version_id", "=", record.conversionRef.reference.versionId)
      .executeTakeFirst();
    if (persisted === undefined) throw new Error("conversion record was not persisted");
    return rowToRecord(persisted);
  }

  async #readExisting(command: StructuredDocumentConversionCommandV1): Promise<ExistingConversion> {
    const key = `${command.projectId}\u0000${COMMAND_KIND}\u0000${command.idempotencyKey}`;
    const hash = sha256CanonicalJson(conversionPayload(command));
    if (this.#db === undefined) {
      const prior = this.#memoryRecords.get(key);
      if (prior === undefined) return {};
      return prior.hash === hash
        ? { record: prior.record }
        : {
            conflict: true,
            error: ModuleErrorV1Schema.parse({
              stageCode: "engineering-data.document-conversion.idempotency",
              occurredAt: new Date().toISOString(),
              causalRunId: command.conversionId,
              code: "IDEMPOTENCY_CONFLICT",
              category: "idempotency",
              retryable: false,
              idempotencyKey: command.idempotencyKey,
              priorCommandId: prior.record.commandId,
            }),
          };
    }
    const receipt = await this.#db
      .selectFrom("business.command_receipts")
      .select(["command_id", "payload_sha256", "completed_at", "result_ref"])
      .where("project_id", "=", command.projectId)
      .where("command_kind", "=", COMMAND_KIND)
      .where("idempotency_key", "=", command.idempotencyKey)
      .executeTakeFirst();
    if (receipt === undefined) return {};
    if (
      receipt.payload_sha256 !== hash &&
      receipt.payload_sha256 !== sha256CanonicalJson(command)
    ) {
      return {
        conflict: true,
        error: ModuleErrorV1Schema.parse({
          stageCode: "engineering-data.document-conversion.idempotency",
          occurredAt: new Date().toISOString(),
          causalRunId: command.conversionId,
          code: "IDEMPOTENCY_CONFLICT",
          category: "idempotency",
          retryable: false,
          idempotencyKey: command.idempotencyKey,
          priorCommandId: receipt.command_id,
        }),
      };
    }
    if (receipt.completed_at === null) return {};
    const row = await this.#db
      .selectFrom("business.structured_document_conversions")
      .selectAll()
      .where("project_id", "=", command.projectId)
      .where("conversion_id", "=", command.conversionId)
      .where("version_id", "=", "1")
      .executeTakeFirst();
    return row === undefined ? {} : { record: rowToRecord(row) };
  }

  /**
   * 按来源精确版本分页列出转换记录（design D-06）。
   *
   * 只读已登记记录：同一来源的多次转换按完成时间降序、引用升序稳定返回，
   * 不新建转换，也不从目录首页推断关系。
   */
  async listBySourceVersion(input: {
    readonly projectId: string;
    readonly sourceVersionRef: SourceVersionRefV1;
    readonly limit: number;
    readonly after?: EngineeringWorkspaceReadPositionV1;
  }): Promise<readonly StructuredDocumentConversionRecordV1[]> {
    const ordered = (
      left: StructuredDocumentConversionRecordV1,
      right: StructuredDocumentConversionRecordV1,
    ): number => {
      const byTime = right.completedAt.localeCompare(left.completedAt);
      if (byTime !== 0) return byTime;
      return (
        compareKeys(
          left.conversionRef.reference.entityId,
          right.conversionRef.reference.entityId,
        ) ||
        compareKeys(left.conversionRef.reference.versionId, right.conversionRef.reference.versionId)
      );
    };
    if (this.#db === undefined) {
      const after = input.after;
      const afterTime = after === undefined ? undefined : new Date(after.recordedAt).toISOString();
      return [...this.#memoryRecords.values()]
        .map((item) => item.record)
        .filter((record) => {
          if (
            record.projectId !== input.projectId ||
            referenceKey(record.sourceVersionRef) !== referenceKey(input.sourceVersionRef)
          )
            return false;
          if (after === undefined) return true;
          if (record.completedAt !== afterTime) return record.completedAt < afterTime!;
          const byRef =
            compareKeys(record.conversionRef.reference.entityId, after.entityId) ||
            compareKeys(record.conversionRef.reference.versionId, after.versionId);
          return byRef > 0 || (byRef === 0 && "conversion" > after.stage);
        })
        .sort(ordered)
        .slice(0, input.limit);
    }
    let query = this.#db
      .selectFrom("business.structured_document_conversions")
      .selectAll()
      .where("project_id", "=", input.projectId)
      .where(sql<boolean>`source_version_ref = ${JSON.stringify(input.sourceVersionRef)}::jsonb`);
    if (input.after !== undefined) {
      const after = input.after;
      query = query.where(sql<boolean>`completed_at < ${after.recordedAt}::timestamptz OR
        (completed_at = ${after.recordedAt}::timestamptz AND
          ((conversion_id COLLATE "C", version_id COLLATE "C") >
            (${after.entityId} COLLATE "C", ${after.versionId} COLLATE "C") OR
            (conversion_id = ${after.entityId} AND version_id = ${after.versionId} AND ${"conversion" > after.stage})))`);
    }
    const rows = await query
      .orderBy("completed_at", "desc")
      .orderBy(sql`conversion_id COLLATE "C"`)
      .orderBy(sql`version_id COLLATE "C"`)
      .limit(input.limit)
      .execute();
    return rows.map(rowToRecord);
  }

  /**
   * 按精确转换引用读取已登记记录（design D-06）。
   *
   * 只读登记事实；记录不存在时缺席，不补造转换或默认状态。
   */
  async readRecordByRef(
    projectId: string,
    conversionRef: StructuredDocumentConversionRecordV1["conversionRef"],
  ): Promise<StructuredDocumentConversionRecordV1 | undefined> {
    return this.#readByRef(projectId, conversionRef);
  }

  /**
   * 失败转换的安全诊断摘要（design D-06）。
   *
   * 只在已登记的诊断工件内读取原因码与段定位：定位缺失即缺省，不生成定位，
   * 也不返回服务诊断、原始响应或任何完整诊断正文。原件读取不受此影响。
   */
  async readFailureSummary(input: {
    readonly projectId: string;
    readonly conversionRef: StructuredDocumentConversionRecordV1["conversionRef"];
    readonly actorId: string;
    readonly requestedAt: string;
    readonly authorization: AuthorizationContextV1;
  }): Promise<{ readonly reasonCode: string; readonly sourceSegmentId?: string } | undefined> {
    const record = await this.#readByRef(input.projectId, input.conversionRef);
    if (record === undefined || record.status !== "failed" || record.diagnosticRef === undefined) {
      return undefined;
    }
    const handle = await this.#artifactStore.open(
      ArtifactReadRequestV1Schema.parse({
        schemaVersion: SCHEMA_VERSION,
        requestId: `${input.conversionRef.reference.entityId}:conversion-failure-diagnostic`,
        idempotencyKey: `${input.conversionRef.reference.entityId}:conversion-failure-diagnostic`,
        artifactRef: record.diagnosticRef,
        projectId: input.projectId,
        actorId: input.actorId,
        requestedAt: input.requestedAt,
        purposeCode: PURPOSE,
        requiredCapability: "engineering-data.read",
        authorization: input.authorization,
      }),
    );
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of handle.content) {
      if (!(chunk instanceof Uint8Array)) throw new TypeError("diagnostic chunk is invalid");
      size += chunk.byteLength;
      if (size > DIAGNOSTIC_READ_LIMIT_BYTES) {
        throw new RangeError("conversion diagnostic exceeds the bounded read limit");
      }
      chunks.push(chunk);
    }
    await handle.completed;
    const detail = JSON.parse(new TextDecoder().decode(Buffer.concat(chunks))) as {
      readonly reasonCode?: unknown;
      readonly sourceSegmentId?: unknown;
    };
    if (typeof detail.reasonCode !== "string" || detail.reasonCode.length === 0) return undefined;
    return {
      reasonCode: detail.reasonCode,
      ...(typeof detail.sourceSegmentId === "string" && detail.sourceSegmentId.length > 0
        ? { sourceSegmentId: detail.sourceSegmentId }
        : {}),
    };
  }

  async #readByRef(
    projectId: string,
    conversionRef: StructuredDocumentConversionRecordV1["conversionRef"],
  ): Promise<StructuredDocumentConversionRecordV1 | undefined> {
    if (this.#db === undefined) {
      for (const item of this.#memoryRecords.values()) {
        if (
          item.record.projectId === projectId &&
          referenceKey(item.record.conversionRef) === referenceKey(conversionRef)
        )
          return item.record;
      }
      return undefined;
    }
    const row = await this.#db
      .selectFrom("business.structured_document_conversions")
      .selectAll()
      .where("project_id", "=", projectId)
      .where("conversion_id", "=", conversionRef.reference.entityId)
      .where("version_id", "=", conversionRef.reference.versionId)
      .executeTakeFirst();
    return row === undefined ? undefined : rowToRecord(row);
  }
}

export const createStructuredDocumentConversionAdapter = (
  options: StructuredDocumentConversionAdapterOptionsV1,
): StructuredDocumentConversionAdapter => new StructuredDocumentConversionAdapter(options);

/** 公共原件复用解析台账；系统命名空间只用于事务和工件记账。 */
export class MaterialDocumentConversionAdapterV1 {
  constructor(
    private readonly options: {
      materials: PostgresMaterialStoreV1;
      reader: MaterialArtifactReaderV1;
      artifacts: Pick<ArtifactStoreV1, "put" | "open">;
      guard: ArtifactReferenceGuardV1;
      access: MaterialAuthorizationPortV1;
      transactions: TransactionUnitV1;
      documentServiceParser?: MaterialDocumentServiceParserV1;
      parseTimeoutMs?: number;
      resourcePolicy?: DocumentConversionResourcePolicyV1;
      now?: () => Date;
    },
  ) {}

  async convert(input: {
    principal: { sessionToken: string } | { actorId: string };
    requestId: string;
    originalRef: MaterialOriginalRefV1;
    parserRef: VersionReference;
    policyRef: VersionReference;
    signal?: AbortSignal;
  }) {
    IdentifierSchema.parse(input.requestId);
    MaterialOriginalRefV1Schema.parse(input.originalRef);
    VersionReferenceSchema.parse(input.parserRef);
    VersionReferenceSchema.parse(input.policyRef);
    const original = await this.options.materials.readOriginal(input.originalRef);
    if (!original || original.ownerScope.kind !== "system")
      throw new MaterialError("AUTHORIZATION_DENIED");
    const authorize = (invocationId: string) =>
      this.options.access.authorizeMaterialBusinessAction({
        principal: input.principal,
        ownerScope: original.ownerScope,
        materialIds: [original.materialId],
        requestedArtifactRefs: [original.artifactRef],
        capability: "material-library.maintain",
        invocationId,
      });
    const decision = await authorize(`${input.requestId}:begin`);
    const now = () => (this.options.now?.() ?? new Date()).toISOString();
    const requestedAt = now();
    const payload = {
      originalRef: original.originalRef,
      parserRef: input.parserRef,
      policyRef: input.policyRef,
    };
    const commit = (
      command: AtomicCommandV1,
      ref: AtomicCommitV1["resultRef"],
      action: string,
    ): AtomicCommitV1 => ({
      resultRef: ref,
      events: [],
      audit: {
        auditEntryId: `audit:${command.commandId!}`,
        projectId: command.projectId,
        action,
        targetRef: ref,
        actorRef: command.actorRef,
        authorizationContextRef: command.authorizationContextRef,
        version:
          "reference" in ref
            ? ref.reference
            : { entityId: ref.eventId, versionId: String(ref.eventVersion) },
        commandId: command.commandId!,
        idempotencyKey: command.idempotencyKey,
        occurredAt: command.issuedAt ?? requestedAt,
        recordedAt: now(),
      },
    });
    const commandFor = (suffix: string, authorization: AuthorizationContextV1, value: unknown) =>
      AtomicCommandV1Schema.parse({
        projectId: authorization.projectId,
        commandKind: `materials.document-conversion-${suffix}.v1`,
        commandId: `${input.requestId}:${suffix}`,
        idempotencyKey: `${input.requestId}:${suffix}`,
        payload: value,
        actorRef: authorization.actorId,
        authorizationContextRef: authorization.authorizationContextRef,
        issuedAt: requestedAt,
      });
    const begin = commandFor("begin", decision.context, payload);
    await this.options.transactions.execute(begin, async (context) => {
      const queued = await this.options.materials.beginMaterialParse(context, {
        ownerScope: original.ownerScope,
        ...payload,
        requestId: input.requestId,
        requestedAt,
      });
      return commit(begin, queued.parseResultRef, "materials.document-conversion-requested");
    });
    const parseResultRef = {
      kind: "material-parse-result" as const,
      reference: { entityId: input.requestId, versionId: "1" },
    };
    const queued = await this.options.materials.readParseResult(parseResultRef);
    if (!queued) throw new MaterialError("BUSINESS_BLOCKED");
    if (queued.status === "succeeded" || queued.status === "failed") return queued;
    const binding: MaterialDocumentConversionInputV1 = {
      ownerScope: original.ownerScope,
      materialId: original.materialId,
      originalRef: original.originalRef,
      parseResultRef,
      sourceArtifactRef: original.artifactRef,
      parserRef: queued.parserRef,
      policyRef: queued.policyRef,
    };
    const policy = parseResourcePolicy(this.options.resourcePolicy);
    const purposeCode = "materials.document-conversion";
    const write = async (
      id: string,
      content: Uint8Array,
      artifactKind: "content" | "diagnostic",
      parents: readonly ArtifactRefV1[],
      evidenceReferences: Parameters<ArtifactStoreV1["put"]>[0]["evidenceReferences"] = [],
    ) => {
      const current = await authorize(id);
      return this.options.artifacts.put(
        {
          schemaVersion: "1",
          commandId: id,
          idempotencyKey: id,
          artifactId: id,
          projectId: current.context.projectId,
          actorId: current.context.actorId,
          issuedAt: now(),
          authorization: current.context,
          requiredCapability: "material-library.maintain",
          materialAccessDecisions: [current],
          artifactKind,
          purposeCode,
          mediaType: artifactKind === "content" ? "application/ld+json" : "application/json",
          parentArtifactRefs: [...parents],
          evidenceReferences,
          additionalSpatialScopeRefs: [],
          additionalSourceAccessGrantRefs: [],
        },
        one(content),
      );
    };
    let outcome: Parameters<PostgresMaterialStoreV1["completeMaterialParse"]>[1]["outcome"];
    const diagnosticArtifactRefs: ArtifactRefV1[] = [];
    try {
      input.signal?.throwIfAborted();
      const { artifact } = await this.options.reader.openOriginal({
        principal: input.principal,
        invocationId: `${input.requestId}:original`,
        originalRef: original.originalRef,
      });
      const bytes = await this.#read(artifact, policy.maxInputBytes);
      const parsed = await parseMaterialDocument({
        binding,
        bytes,
        mediaType: original.mediaType,
        fileName: original.fileName ?? original.materialId,
        resourcePolicy: policy,
        timeoutMs: this.options.parseTimeoutMs,
        ...(this.options.documentServiceParser
          ? { documentServiceParser: this.options.documentServiceParser }
          : {}),
        ...(input.signal ? { signal: input.signal } : {}),
        persistRawResponse: async (response) => {
          const envelope = new TextEncoder().encode(
            JSON.stringify({
              binding,
              attempt: response.attempt,
              httpStatus: response.httpStatus,
              trace: response.trace,
              body: Buffer.from(response.bytes).toString("base64"),
            }),
          );
          const saved = await write(
            `${input.requestId}:raw:${response.attempt}`,
            envelope,
            "diagnostic",
            [original.artifactRef],
          );
          diagnosticArtifactRefs.push(saved.artifactRef);
          const current = await authorize(`${input.requestId}:raw-read:${response.attempt}`);
          const handle = await this.options.artifacts.open({
            schemaVersion: "1",
            requestId: `${input.requestId}:raw-read:${response.attempt}`,
            idempotencyKey: `${input.requestId}:raw-read:${response.attempt}`,
            artifactRef: saved.artifactRef,
            projectId: current.context.projectId,
            actorId: current.context.actorId,
            requestedAt: now(),
            authorization: current.context,
            requiredCapability: "material-library.maintain",
            materialAccessDecisions: [current],
            purposeCode,
          });
          const stored = JSON.parse(
            new TextDecoder("utf-8", { fatal: true }).decode(
              await this.#read(handle, envelope.byteLength),
            ),
          ) as { body: string };
          const restored = Buffer.from(stored.body, "base64");
          if (restored.byteLength > response.maxBytes)
            throw new RangeError("material parser raw response limit");
          return { artifactRef: saved.artifactRef, bytes: restored };
        },
      });
      const converted = convertMaterialDocument(parsed.parsedBody, binding, {
        strategyVersion: `${queued.parserRef.entityId}@${queued.parserRef.versionId}`,
      });
      const bytesOut = new TextEncoder().encode(JSON.stringify(converted.jsonLd));
      if (bytesOut.byteLength > STRUCTURED_DOCUMENT_JSON_LD_MAX_BYTES_V1)
        throw new RangeError("material document output limit");
      const saved = await write(
        `${input.requestId}:document`,
        bytesOut,
        "content",
        [original.artifactRef],
        converted.document.sourceSegments.map((segment) =>
          FileEvidenceReferenceV2Schema.parse({
            kind: "file",
            originalRef: original.originalRef,
            parseResultRef,
            locator: { sourceSegmentId: segment.sourceSegmentId, location: segment.locator },
          }),
        ),
      );
      // 内部诊断单独追溯，避免正文继承诊断原文的读取要求。
      const quality = await write(
        `${input.requestId}:quality`,
        new TextEncoder().encode(
          JSON.stringify({
            binding,
            statistics: converted.document.statistics,
            compliance: converted.compliance,
            parserDiagnostic: parsed.diagnostic,
          }),
        ),
        "diagnostic",
        [original.artifactRef, ...parsed.additionalParentArtifactRefs, saved.artifactRef],
      );
      diagnosticArtifactRefs.push(...parsed.additionalParentArtifactRefs, quality.artifactRef);
      outcome = {
        status: "succeeded",
        documentArtifactRef: ContentArtifactRefV1Schema.parse(saved.artifactRef),
        jsonLdArtifactRef: ContentArtifactRefV1Schema.parse(saved.artifactRef),
        segmentSetRef: converted.document.metadata.segmentSetRef,
      };
    } catch (error) {
      outcome = {
        status: "failed",
        errorCode: error instanceof DocumentParserError ? error.code : "DOCUMENT_CONVERSION_FAILED",
      };
    }
    const current = await authorize(`${input.requestId}:complete`);
    const completedAt = now();
    const complete = commandFor("complete", current.context, {
      ...payload,
      outcome,
      diagnosticArtifactRefs: normalizeArtifactReferences(diagnosticArtifactRefs),
    });
    await this.options.transactions.execute(complete, async (context) => {
      if (outcome.status === "succeeded")
        await this.options.guard.assertUsable(context, {
          schemaVersion: "1",
          artifactRef: outcome.documentArtifactRef,
          projectId: current.context.projectId,
          authorization: current.context,
          requiredCapability: "material-library.maintain",
          materialAccessDecisions: [current],
          purposeCode,
        });
      const parsed = await this.options.materials.completeMaterialParse(context, {
        ownerScope: original.ownerScope,
        parseResultRef,
        completedAt,
        outcome,
      });
      const committed = commit(
        complete,
        parsed.result.parseResultRef,
        "materials.document-conversion-completed",
      );
      return {
        ...committed,
        events: [
          DomainEventV1Schema.parse({
            schemaVersion: "1",
            eventId: `material-parse:${input.requestId}`,
            eventVersion: 1,
            eventType: "materials.material-parse-completed.v1",
            projectId: current.context.projectId,
            aggregateRef: parsed.result.parseResultRef,
            occurredAt: completedAt,
            recordedAt: completedAt,
            causationId: complete.commandId,
            correlationId: input.requestId,
            producerCommandId: complete.commandId,
            idempotencyKey: complete.idempotencyKey,
            authorizationContextRef: current.context.authorizationContextRef,
            auditTrailRef: {
              kind: "audit-trail",
              reference: { entityId: committed.audit.auditEntryId, versionId: "1" },
            },
            payload: {
              ownerScope: original.ownerScope,
              materialId: original.materialId,
              originalRef: original.originalRef,
              parseResultRef,
              status: parsed.result.status,
            },
          }),
        ],
      };
    });
    return this.options.materials.readParseResult(parseResultRef);
  }

  async #read(handle: ArtifactReadHandleV1, maxBytes: number) {
    void handle.completed.catch(() => undefined);
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    for await (const chunk of handle.content) {
      bytes += chunk.byteLength;
      if (bytes > maxBytes) throw new RangeError("material conversion input limit");
      chunks.push(chunk);
    }
    await handle.completed;
    return Buffer.concat(chunks);
  }
}

export type { ConversionDatabase };
