import { createHash } from "node:crypto";
import { TextDecoder } from "node:util";
import { isDeepStrictEqual } from "node:util";
import {
  SourceProcessingViewV1Schema,
  type SourceProcessingViewV1,
} from "@riskflow/contracts/engineering-workspace";
import {
  ModuleErrorV1Schema,
  ContentArtifactRefV1Schema,
  type AgentTaskRefV1,
  type ModuleBranchV1,
  type SourceVersionRefV1,
  type StructuredDocumentInputV1,
} from "@riskflow/contracts/ports";
import type { VersionReference } from "@riskflow/contracts/common";
import { SourceIngestionDraftBodyV1Schema } from "@riskflow/core/engineering-data/source-ingestion";
import type { AgentTaskSnapshotV1 } from "@riskflow/core/agent-runtime";
import { CleaningPreparationManifestV1Schema } from "@riskflow/core/engineering-data/cleaning";
import {
  ArtifactReadRequestV1Schema,
  makeArtifactError,
  type ArtifactStoreV1,
  type ArtifactManifestReaderV1,
} from "@riskflow/core/artifacts";
import {
  SourceDeliveryMetadataEnvelopeV1Schema,
  type SourceProcessingPortV1,
} from "@riskflow/core/engineering-data/context-source";
import type { PostgresLocalIdentityAccess } from "../../auth/postgres-local-identity-access.js";
import type { PostgresDataCleaningStore } from "../cleaning/postgres-data-cleaning-store.js";
import type { StructuredDocumentConversionAdapter } from "../document-conversion/structured-document-converter.js";
import type { PostgresEngineeringContextSourceRegistry } from "./postgres-engineering-context-source-registry.js";

interface Options {
  readonly access: PostgresLocalIdentityAccess;
  readonly source: PostgresEngineeringContextSourceRegistry;
  readonly converter: StructuredDocumentConversionAdapter;
  readonly artifactStore: ArtifactStoreV1;
  readonly readManifest: ArtifactManifestReaderV1;
  readonly conversionPolicyRef: VersionReference;
  readonly qualityPolicyRef: VersionReference;
  readonly converterDeploymentRef: VersionReference;
  readonly mineruConfigured: boolean;
  readonly cleaningPolicyRef?: (projectId: string) => VersionReference | undefined;
  readonly readPreparationTask?: PostgresDataCleaningStore["readPreparationTask"];
  readonly getTask?: (ref: AgentTaskRefV1) => Promise<AgentTaskSnapshotV1 | undefined>;
}

const same = (a: VersionReference, b: VersionReference) =>
  a.entityId === b.entityId && a.versionId === b.versionId;
const inputKinds: Readonly<Record<string, StructuredDocumentInputV1["kind"]>> = {
  "text/plain": "text-plain",
  "text/csv": "csv",
  "application/csv": "csv",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/pdf": "text-pdf",
  "image/png": "ocr-layout",
  "image/jpeg": "ocr-layout",
};
const denied = () => makeArtifactError("ARTIFACT_ACCESS_DENIED", "source-processing.target");
const stale = (id: string, ref: SourceVersionRefV1) =>
  ModuleErrorV1Schema.parse({
    code: "STALE_VERSION",
    category: "concurrency",
    retryable: false,
    stageCode: "source-processing.version",
    occurredAt: new Date().toISOString(),
    causalRunId: id,
    targetRef: ref,
  });
const blocked = (id: string, ref: SourceVersionRefV1, kind: string) =>
  ModuleErrorV1Schema.parse({
    code: "BUSINESS_BLOCKED",
    category: "business-blocked",
    retryable: false,
    stageCode: "source-processing.configuration",
    occurredAt: new Date().toISOString(),
    causalRunId: id,
    blockerKind: kind,
    blockerRef: ref,
  });

/** 入口解析来源和部署事实，处理及事务仍由转换/C15拥有。 */
export class SourceProcessingServiceV1 implements SourceProcessingPortV1 {
  constructor(private readonly options: Options) {}

  async parseAuthorized(request: {
    projectId: string;
    commandId: string;
    idempotencyKey: string;
    issuedAt: string;
    authorization: import("@riskflow/contracts/ports").AuthorizationContextV2;
    sourceVersionRef: SourceVersionRefV1;
    parsedBodyRef?: import("@riskflow/contracts/ports").ContentArtifactRefV1;
  }) {
    const source = await this.options.source.readSourceVersion(
      request.projectId,
      request.sourceVersionRef,
    );
    if (!source) throw denied();
    const manifest = await this.options.readManifest(request.projectId, source.sourceArtifactRef);
    if (!manifest) throw denied();
    const mediaType = manifest.mediaType.split(";")[0]!.trim().toLowerCase();
    const inputKind = inputKinds[mediaType];
    if (!inputKind)
      throw blocked(request.commandId, request.sourceVersionRef, "unsupported-format");
    if (["docx", "text-pdf", "ocr-layout"].includes(inputKind) && !this.options.mineruConfigured)
      throw blocked(request.commandId, request.sourceVersionRef, "mineru-not-configured");
    const key = createHash("sha256")
      .update(JSON.stringify([request.projectId, request.idempotencyKey]))
      .digest("hex");
    const format =
      inputKind === "text-plain"
        ? await this.#textFormat(source, request.authorization, request.commandId, request.issuedAt)
        : undefined;
    let control: import("../document-conversion/structured-document-converter.js").StructuredDocumentConversionControlV1 =
      {};
    if (request.parsedBodyRef) {
      const handle = await this.options.artifactStore.open(
        ArtifactReadRequestV1Schema.parse({
          schemaVersion: "1",
          requestId: request.commandId + ":draft-body",
          idempotencyKey: request.commandId + ":draft-body",
          projectId: request.projectId,
          actorId: request.authorization.actorId,
          requestedAt: request.issuedAt,
          artifactRef: request.parsedBodyRef,
          purposeCode: "source-ingestion-draft-body",
          requiredAction: "register-source-and-monitoring",
          authorization: request.authorization,
        }),
      );
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of handle.content) {
        size += chunk.byteLength;
        if (size > 16 * 1024 * 1024) throw denied();
        chunks.push(Buffer.from(chunk));
      }
      await handle.completed;
      const draft = SourceIngestionDraftBodyV1Schema.parse(
        JSON.parse(Buffer.concat(chunks).toString("utf8")),
      );
      if (
        draft.projectId !== request.projectId ||
        !isDeepStrictEqual(draft.sourceArtifactRef, source.sourceArtifactRef) ||
        !same(draft.conversionPolicyRef, this.options.conversionPolicyRef) ||
        !same(draft.qualityPolicyRef, this.options.qualityPolicyRef) ||
        !same(draft.converterDeploymentRef, this.options.converterDeploymentRef)
      )
        throw denied();
      control = {
        parsedBody: draft.parsedBody,
        additionalParentArtifactRefs: [
          request.parsedBodyRef,
          ...draft.additionalParentArtifactRefs,
        ],
      };
    }
    return this.options.converter.convert(
      {
        schemaVersion: "1",
        conversionId: `source-parse-${key}`,
        idempotencyKey: request.idempotencyKey,
        runId: `source-parse-${key}`,
        threadId: `source-parse-${key}`,
        issuedAt: request.issuedAt,
        deadlineAt: new Date(Date.parse(request.issuedAt) + 120000).toISOString(),
        projectId: request.projectId,
        actorId: request.authorization.actorId,
        authorization: request.authorization,
        sourceVersionRef: request.sourceVersionRef,
        sourceArtifactRef: source.sourceArtifactRef,
        mediaType,
        input:
          inputKind === "text-plain" ? { kind: inputKind, format: format! } : { kind: inputKind },
        conversionPolicyRef: this.options.conversionPolicyRef,
        qualityPolicyRef: this.options.qualityPolicyRef,
        converterDeploymentRef: this.options.converterDeploymentRef,
      },
      control,
    );
  }

  async #textFormat(
    source: {
      projectId: string;
      metadataArtifactRef: import("@riskflow/contracts/ports").ContentArtifactRefV1;
    },
    authorization: import("@riskflow/contracts/ports").AuthorizationContextV2,
    id: string,
    at: string,
  ): Promise<"plain" | "markdown"> {
    const manifest = await this.options.readManifest(source.projectId, source.metadataArtifactRef);
    if (!manifest) throw denied();
    const handle = await this.options.artifactStore.open(
      ArtifactReadRequestV1Schema.parse({
        schemaVersion: "1",
        requestId: `${id}:format`,
        idempotencyKey: `${id}:format`,
        projectId: source.projectId,
        actorId: authorization.actorId,
        authorization,
        artifactRef: source.metadataArtifactRef,
        requestedAt: at,
        purposeCode: manifest.purposeCode,
        requiredAction: "register-source-and-monitoring",
      }),
    );
    let size = 0;
    const chunks: Uint8Array[] = [];
    for await (const chunk of handle.content) {
      size += chunk.byteLength;
      if (size > 1048576)
        throw makeArtifactError("ARTIFACT_TOO_LARGE", "source-processing.metadata");
      chunks.push(chunk);
    }
    await handle.completed;
    const envelope = SourceDeliveryMetadataEnvelopeV1Schema.parse(
      JSON.parse(new TextDecoder().decode(Buffer.concat(chunks))),
    );
    return envelope.descriptor.kind === "file-upload" &&
      /\.md$/i.test(envelope.descriptor.originalFileName ?? "")
      ? "markdown"
      : "plain";
  }

  async #resolve(
    request: { projectId: string; sessionToken: string },
    refs: SourceVersionRefV1[],
    id: string,
    at: string,
    branch: ModuleBranchV1,
  ) {
    if (new Set(refs.map((ref) => ref.reference.entityId)).size !== refs.length) throw denied();
    const sources = await Promise.all(
      refs.map((ref) => this.options.source.readSourceVersion(request.projectId, ref)),
    );
    const source = sources[0];
    // 来源保存业务修订；授权消费同一空间实体的当前访问版本。
    const scopes = await Promise.all(
      (source?.spatialScopeRefs ?? []).map((scope) =>
        this.options.access.readCurrentSpatialScopeRef(request.projectId, scope.reference.entityId),
      ),
    );
    const decision = await this.options.access.authorize({
      invocationId: id,
      projectId: request.projectId,
      branch,
      requestedSpatialScopeRefs: scopes.filter((scope) => scope !== undefined),
      requestedSourceVersionRefs: refs,
      requestedAt: at,
      invocation: { kind: "human-session", sessionToken: request.sessionToken },
    });
    if (
      source === undefined ||
      sources.some(
        (item) =>
          item?.accessStatus !== "ready" ||
          !isDeepStrictEqual(item.projectRevisionRef, source.projectRevisionRef) ||
          !isDeepStrictEqual(item.spatialScopeRefs, source.spatialScopeRefs),
      ) ||
      scopes.some((scope) => scope === undefined) ||
      decision.redacted
    )
      throw denied();
    const manifest = await this.options.readManifest(request.projectId, source.sourceArtifactRef);
    if (manifest === undefined) throw denied();
    const mediaType = manifest.mediaType.split(";")[0]!.trim().toLowerCase();
    return { source, sources, authorization: decision.context, inputKind: inputKinds[mediaType] };
  }

  async read(request: Parameters<SourceProcessingPortV1["read"]>[0]) {
    const ref = request.payload.sourceVersionRef;
    const refs = [ref, ...(request.payload.additionalSourceVersionRefs ?? [])];
    const { source, authorization, inputKind } = await this.#resolve(
      request,
      refs,
      request.queryId,
      request.requestedAt,
      "engineering-data.source-catalog",
    );
    const metadataManifest = await this.options.readManifest(
      request.projectId,
      source.metadataArtifactRef,
    );
    if (metadataManifest === undefined) throw denied();
    const handle = await this.options.artifactStore.open(
      ArtifactReadRequestV1Schema.parse({
        schemaVersion: "1",
        requestId: request.queryId,
        idempotencyKey: request.queryId,
        projectId: request.projectId,
        actorId: authorization.actorId,
        authorization,
        artifactRef: source.metadataArtifactRef,
        requestedAt: request.requestedAt,
        purposeCode: metadataManifest.purposeCode,
        requiredAction: "read-project-business-facts",
      }),
    );
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of handle.content) {
      size += chunk.byteLength;
      if (size > 1_048_576)
        throw makeArtifactError("ARTIFACT_TOO_LARGE", "source-processing.metadata");
      chunks.push(chunk);
    }
    await handle.completed;
    const envelope = SourceDeliveryMetadataEnvelopeV1Schema.parse(
      JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks))),
    );
    const conversions = await Promise.all(
      refs.map(
        async (sourceVersionRef) =>
          (
            await this.options.converter.listBySourceVersion({
              projectId: request.projectId,
              sourceVersionRef,
              limit: 1,
            })
          )[0],
      ),
    );
    const conversion = conversions[0] ?? null;
    const documents = conversions.flatMap((item) =>
      item?.status === "succeeded"
        ? [{ sourceVersionRef: item.sourceVersionRef, conversionRef: item.conversionRef }]
        : [],
    );
    const allParsed = documents.length === refs.length;
    const parsed = conversion?.status === "succeeded";
    const requiresMineru =
      inputKind !== undefined && ["docx", "text-pdf", "ocr-layout"].includes(inputKind);
    const reason: SourceProcessingViewV1["parse"]["reason"] =
      inputKind === undefined
        ? "unsupported-format"
        : requiresMineru && !this.options.mineruConfigured
          ? "mineru-not-configured"
          : parsed
            ? "already-parsed"
            : "ready";
    const policy = this.options.cleaningPolicyRef?.(request.projectId);
    const preparationTaskRef =
      allParsed && policy
        ? await this.options.readPreparationTask?.({
            projectId: request.projectId,
            actorId: authorization.actorId,
            documents,
            policyRef: policy,
          })
        : undefined;
    return {
      kind: "succeeded" as const,
      result: SourceProcessingViewV1Schema.parse({
        sourceVersionRef: ref,
        sourceName: envelope.sourceItemName,
        projectRevisionRef: source.projectRevisionRef,
        spatialScopeRefs: source.spatialScopeRefs,
        conversionPolicyRef: this.options.conversionPolicyRef,
        qualityPolicyRef: this.options.qualityPolicyRef,
        converterDeploymentRef: this.options.converterDeploymentRef,
        conversion,
        parse: { available: reason === "ready" || reason === "already-parsed", reason },
        cleaning: {
          available: allParsed && policy !== undefined,
          ...(allParsed && refs.length > 1 ? { additionalDocuments: documents.slice(1) } : {}),
          reason: !allParsed
            ? "parse-required"
            : policy === undefined
              ? "cleaning-not-configured"
              : "ready",
          ...(policy === undefined ? {} : { policyRef: policy }),
          ...(preparationTaskRef === undefined ? {} : { preparationTaskRef }),
        },
      }),
    };
  }

  async execute(request: Parameters<SourceProcessingPortV1["execute"]>[0]) {
    const p = request.payload;
    const branch =
      p.kind === "parse"
        ? "engineering-data.register-source-delivery"
        : p.kind === "clean"
          ? "engineering-data.identification-preparation"
          : "engineering-data.complete-identification-preparation";
    const additionalRefs =
      p.kind === "clean"
        ? p.additionalDocuments?.map((d) => d.sourceVersionRef)
        : p.kind === "complete-cleaning"
          ? p.additionalSourceVersionRefs
          : undefined;
    const refs = [p.sourceVersionRef, ...(additionalRefs ?? [])];
    const { source, sources, authorization, inputKind } = await this.#resolve(
      request,
      refs,
      request.commandId,
      request.issuedAt,
      branch,
    );
    if (p.kind === "parse") {
      if (
        !same(p.conversionPolicyRef, this.options.conversionPolicyRef) ||
        !same(p.qualityPolicyRef, this.options.qualityPolicyRef) ||
        !same(p.converterDeploymentRef, this.options.converterDeploymentRef)
      )
        throw stale(request.commandId, p.sourceVersionRef);
      if (inputKind === undefined)
        throw blocked(request.commandId, p.sourceVersionRef, "unsupported-format");
      if (["docx", "text-pdf", "ocr-layout"].includes(inputKind) && !this.options.mineruConfigured)
        throw blocked(request.commandId, p.sourceVersionRef, "mineru-not-configured");
      return this.parseAuthorized({
        projectId: request.projectId,
        commandId: request.commandId,
        idempotencyKey: request.idempotencyKey,
        issuedAt: request.issuedAt,
        authorization,
        sourceVersionRef: p.sourceVersionRef,
      });
    }
    const policy = this.options.cleaningPolicyRef?.(request.projectId);
    if (policy === undefined)
      throw blocked(request.commandId, p.sourceVersionRef, "cleaning-not-configured");
    const base = {
      commandId: request.commandId,
      idempotencyKey: request.idempotencyKey,
      issuedAt: request.issuedAt,
      projectId: request.projectId,
      actorId: authorization.actorId,
      authorization,
    };
    if (p.kind === "clean") {
      if (!same(p.policyRef, policy)) throw stale(request.commandId, p.sourceVersionRef);
      for (const document of [p, ...(p.additionalDocuments ?? [])]) {
        const conversion = await this.options.converter.readRecordByRef(
          request.projectId,
          document.conversionRef,
        );
        if (
          conversion === undefined ||
          conversion.projectId !== request.projectId ||
          !same(conversion.sourceVersionRef.reference, document.sourceVersionRef.reference)
        )
          throw denied();
        if (conversion.status !== "succeeded")
          throw blocked(request.commandId, document.sourceVersionRef, "parse-required");
      }
      return this.options.source.freeze({
        ...base,
        kind: "identification-preparation",
        payload: {
          projectRevisionRef: source.projectRevisionRef,
          spatialScopeRefs: source.spatialScopeRefs,
          sourceVersionRefs: refs,
          dataProcessingPolicyRef: policy,
        },
      });
    }
    const task = await this.options.getTask?.(p.agentTaskRef);
    if (
      task === undefined ||
      task.envelope.projectId !== request.projectId ||
      task.envelope.actorId !== authorization.actorId ||
      task.envelope.taskType !== "data-cleaning" ||
      !sources.every((item) =>
        task.envelope.authorization.sourceAccessGrantRefs.some(
          (grant) => grant.reference.entityId === item?.sourceAccessGrantRef?.reference.entityId,
        ),
      )
    )
      throw denied();
    const frozenInputRef = ContentArtifactRefV1Schema.parse(task.envelope.frozenInputRef);
    const frozenManifest = await this.options.readManifest(request.projectId, frozenInputRef);
    if (frozenManifest === undefined) throw denied();
    const frozenHandle = await this.options.artifactStore.open(
      ArtifactReadRequestV1Schema.parse({
        schemaVersion: "1",
        requestId: `${request.commandId}:cleaning-input`,
        idempotencyKey: request.idempotencyKey,
        projectId: request.projectId,
        actorId: authorization.actorId,
        authorization,
        artifactRef: task.envelope.frozenInputRef,
        requestedAt: request.issuedAt,
        purposeCode: frozenManifest.purposeCode,
        requiredAction: "freeze-identification-and-assessment-input",
      }),
    );
    const pieces: Uint8Array[] = [];
    let length = 0;
    for await (const piece of frozenHandle.content) {
      length += piece.byteLength;
      if (length > 1_048_576)
        throw makeArtifactError("ARTIFACT_TOO_LARGE", "source-processing.cleaning-input");
      pieces.push(piece);
    }
    await frozenHandle.completed;
    const frozen = CleaningPreparationManifestV1Schema.parse(
      JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(pieces))),
    );
    if (
      frozen.monitoring !== undefined ||
      !isDeepStrictEqual(
        frozen.documents.map((document) => document.sourceVersionRef),
        refs,
      )
    )
      throw denied();
    return this.options.source.freeze({
      ...base,
      kind: "complete-identification-preparation",
      payload: { agentTaskRef: p.agentTaskRef },
    });
  }
}
