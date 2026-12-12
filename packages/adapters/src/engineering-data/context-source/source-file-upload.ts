import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import { z } from "zod";
import {
  ModuleErrorV1Schema,
  ContentArtifactRefV1Schema,
  type AuthorizationContextV2,
  type ContentArtifactRefV1,
  type SourceVersionRefV1,
} from "@riskflow/contracts/ports";
import {
  SOURCE_FILE_MAX_BYTES_V1,
  SourceFileUploadRequestV1Schema,
  type SourceWorkspaceMetadataV1,
} from "@riskflow/contracts/engineering-workspace";
import type { ArtifactStoreV1 } from "@riskflow/core/artifacts";
import { ArtifactPutCommandV1Schema, makeArtifactError } from "@riskflow/core/artifacts";
import {
  SourceDeliveryMetadataEnvelopeV1Schema,
  type SourceFileUploadPortV1,
} from "@riskflow/core/engineering-data/context-source";
import type { PostgresLocalIdentityAccess } from "../../auth/postgres-local-identity-access.js";
import type { PostgresEngineeringContextSourceRegistry } from "./postgres-engineering-context-source-registry.js";

interface Options {
  readonly access: PostgresLocalIdentityAccess;
  readonly source: PostgresEngineeringContextSourceRegistry;
  readonly artifactStore: ArtifactStoreV1;
}

/** 浏览器文件入口只组合 C04/C06/C11，资料版本与访问收口仍由所属领域负责。 */
export class SourceFileUploadServiceV1 implements SourceFileUploadPortV1 {
  constructor(private readonly options: Options) {}

  async registerFromArtifact(input: {
    projectId: string;
    commandId: string;
    idempotencyKey: string;
    issuedAt: string;
    authorization: AuthorizationContextV2;
    metadata: SourceWorkspaceMetadataV1;
    sourceArtifactRef: ContentArtifactRefV1;
    fileName: string;
    mediaType: string;
    byteLength: number;
    sourceItemId?: string;
    expectedSourceVersionRef?: SourceVersionRefV1;
  }): Promise<SourceVersionRefV1> {
    const m = input.metadata;
    if (!m.projectRevisionRef || !m.spatialScopeRef || !m.name || !m.documentType || !m.occurredAt)
      throw new TypeError("SOURCE_METADATA_INCOMPLETE");
    const spatial = await this.options.source.readCurrentSpatialRevision(
      input.projectId,
      m.spatialScopeRef.reference.entityId,
    );
    if (
      !spatial ||
      spatial.spatialScopeRef.reference.versionId !== m.spatialScopeRef.reference.versionId
    )
      throw new TypeError("STALE_VERSION");
    const base = {
      commandId: input.commandId,
      idempotencyKey: input.idempotencyKey,
      issuedAt: input.issuedAt,
      projectId: input.projectId,
      actorId: input.authorization.actorId,
      authorization: input.authorization,
    };
    const snapshot = await this.options.source.createApplicabilitySnapshot({
      ...base,
      commandId: `${input.commandId}:snapshot`,
      idempotencyKey: `${input.idempotencyKey}:snapshot`,
      projectRevisionRef: m.projectRevisionRef,
      spatialScopeRef: m.spatialScopeRef,
      formedAt: m.occurredAt,
    });
    if (snapshot.kind !== "succeeded") throw snapshot.error;
    if (snapshot.result.kind !== "applicability-snapshot") throw new TypeError("CONTRACT_INVALID");
    const envelope = SourceDeliveryMetadataEnvelopeV1Schema.parse({
      schemaVersion: "1",
      projectRevisionRef: m.projectRevisionRef,
      spatialScopeRefs: [m.spatialScopeRef],
      registeredByAccountId: base.actorId,
      sourceItemId:
        input.sourceItemId ??
        `import-item-${createHash("sha256")
          .update(JSON.stringify([input.projectId, input.idempotencyKey]))
          .digest("hex")}`,
      sourceItemName: m.name,
      sourceCategory: m.category ?? "engineering-document",
      sourceMetadata: {
        documentType: m.documentType,
        sourceOrganization: m.sourceOrganization,
        formedAt: m.formedAt,
        externalVersion: m.externalVersion,
        worksiteLocation: spatial.worksiteLocation,
        chainage: spatial.chainage,
      },
      descriptor: {
        kind: "file-upload",
        originalFileName: input.fileName,
        contentFingerprint: input.sourceArtifactRef.reference.versionId,
      },
      applicabilityMetadataSnapshotRef: snapshot.result.snapshot.snapshotRef,
      ...(input.expectedSourceVersionRef
        ? { expectedSourceVersionRef: input.expectedSourceVersionRef }
        : {}),
    });
    const bytes = Buffer.from(JSON.stringify(envelope));
    const stored = await this.options.artifactStore.put(
      ArtifactPutCommandV1Schema.parse({
        schemaVersion: "1",
        ...base,
        commandId: `${input.commandId}:metadata`,
        idempotencyKey: `${input.idempotencyKey}:metadata`,
        requiredAction: "register-source-and-monitoring",
        artifactId: `import-metadata-${createHash("sha256").update(input.idempotencyKey).digest("hex")}`,
        artifactKind: "content",
        purposeCode: "engineering-data.register-source-delivery",
        mediaType: "application/json",
        parentArtifactRefs: [input.sourceArtifactRef],
        evidenceReferences: [],
        additionalSpatialScopeRefs: [],
        additionalSourceAccessGrantRefs: [],
      }),
      (async function* () {
        yield bytes;
      })(),
    );
    const result = await this.options.source.apply({
      ...base,
      kind: "register-source-delivery",
      payload: {
        sourceConnectionRef: { entityId: "file-upload", versionId: "1" },
        deliveryKey: `import-${input.idempotencyKey}`,
        sourceArtifactRef: input.sourceArtifactRef,
        metadataArtifactRef: ContentArtifactRefV1Schema.parse(stored.artifactRef),
        occurredAt: m.occurredAt,
      },
    });
    if (result.kind === "failed") throw result.error;
    if (result.kind !== "succeeded") throw new TypeError("SOURCE_REGISTRATION_WAITING");
    if (result.result.kind !== "register-source-delivery") throw new TypeError("CONTRACT_INVALID");
    return result.result.sourceVersionRef;
  }

  async upload(request: Parameters<SourceFileUploadPortV1["upload"]>[0]) {
    const body = SourceFileUploadRequestV1Schema.parse({
      schemaVersion: request.schemaVersion,
      commandId: request.commandId,
      idempotencyKey: request.idempotencyKey,
      issuedAt: request.issuedAt,
      payload: request.payload,
    });
    const { projectId, sessionToken } = request;
    const p = body.payload;
    const scopeId = p.spatialScopeRef.reference.entityId;
    const accessScope = await this.options.access.readCurrentSpatialScopeRef(projectId, scopeId);
    const decision = await this.options.access.authorize({
      invocationId: body.commandId,
      projectId,
      branch: "engineering-data.register-source-delivery",
      requestedSpatialScopeRefs: accessScope === undefined ? [] : [accessScope],
      requestedSourceVersionRefs: [],
      requestedAt: body.issuedAt,
      invocation: { kind: "human-session", sessionToken },
    });
    if (accessScope === undefined)
      throw makeArtifactError("ARTIFACT_ACCESS_DENIED", "source-upload.scope");
    const project = await this.options.source.readCurrentProjectRevision(projectId);
    const spatial = await this.options.source.readCurrentSpatialRevision(projectId, scopeId);
    if (project === undefined || spatial === undefined)
      throw makeArtifactError("ARTIFACT_ACCESS_DENIED", "source-upload.context");
    const sameRef = (a: { reference: { entityId: string; versionId: string } }, b: typeof a) =>
      a.reference.entityId === b.reference.entityId &&
      a.reference.versionId === b.reference.versionId;
    if (
      !sameRef(project.projectRevisionRef, p.projectRevisionRef) ||
      !sameRef(spatial.spatialScopeRef, p.spatialScopeRef) ||
      !sameRef(spatial.projectRevisionRef, p.projectRevisionRef)
    )
      throw ModuleErrorV1Schema.parse({
        code: "STALE_VERSION",
        category: "concurrency",
        retryable: false,
        stageCode: "source-upload.context",
        occurredAt: body.issuedAt,
        causalRunId: body.commandId,
        targetRef: p.projectRevisionRef,
      });
    const bytes = Buffer.from(p.contentBase64, "base64");
    if (bytes.length === 0 || bytes.length > SOURCE_FILE_MAX_BYTES_V1)
      throw makeArtifactError("ARTIFACT_TOO_LARGE", "source-upload.size");
    if (bytes.toString("base64") !== p.contentBase64)
      throw new z.ZodError([
        { code: "custom", path: ["payload", "contentBase64"], message: "invalid base64" },
      ]);
    const key = createHash("sha256")
      .update(JSON.stringify([projectId, body.idempotencyKey]))
      .digest("hex");
    const base = {
      commandId: body.commandId,
      idempotencyKey: body.idempotencyKey,
      issuedAt: body.issuedAt,
      projectId,
      actorId: decision.context.actorId,
      authorization: decision.context,
    };
    // C11 负责当前修订、生命周期、适用性与同键重放，不从客户端制造快照引用。
    const snapshot = await this.options.source.createApplicabilitySnapshot({
      ...base,
      commandId: `upload-snapshot-${key}`,
      idempotencyKey: `upload-snapshot-${key}`,
      projectRevisionRef: p.projectRevisionRef,
      spatialScopeRef: p.spatialScopeRef,
      formedAt: p.occurredAt,
    });
    if (snapshot.kind !== "succeeded") throw snapshot.error;
    if (snapshot.result.kind !== "applicability-snapshot")
      throw new Error("invalid snapshot result");
    const put = async (suffix: string, content: Uint8Array, mediaType: string) =>
      this.options.artifactStore.put(
        ArtifactPutCommandV1Schema.parse({
          schemaVersion: "1",
          ...base,
          commandId: `upload-${suffix}-${key}`,
          idempotencyKey: `upload-${suffix}-${key}`,
          requiredAction: "register-source-and-monitoring",
          artifactId: `upload-${suffix}-${key}`,
          artifactKind: "content",
          purposeCode: "engineering-data.register-source-delivery",
          mediaType,
          parentArtifactRefs: [],
          evidenceReferences: [],
          additionalSpatialScopeRefs: [],
          additionalSourceAccessGrantRefs: [],
        }),
        (async function* () {
          yield content;
        })(),
      );
    const original = await put("original", bytes, p.mediaType);
    const envelope = SourceDeliveryMetadataEnvelopeV1Schema.parse({
      schemaVersion: "1",
      projectRevisionRef: p.projectRevisionRef,
      spatialScopeRefs: [p.spatialScopeRef],
      registeredByAccountId: base.actorId,
      sourceItemId: `upload-item-${key}`,
      sourceItemName: p.sourceItemName,
      sourceCategory: p.sourceCategory,
      sourceMetadata: {
        documentType: p.documentType,
        ...(p.formedAt === undefined ? {} : { formedAt: p.formedAt }),
        ...(p.sourceOrganization === undefined ? {} : { sourceOrganization: p.sourceOrganization }),
        ...(p.externalVersion === undefined ? {} : { externalVersion: p.externalVersion }),
        worksiteLocation: spatial.worksiteLocation,
        ...(spatial.chainage === undefined ? {} : { chainage: spatial.chainage }),
      },
      descriptor: {
        kind: "file-upload",
        originalFileName: p.fileName,
        contentFingerprint: original.manifest.content.hash.value,
      },
      applicabilityMetadataSnapshotRef: snapshot.result.snapshot.snapshotRef,
    });
    const metadata = await put(
      "metadata",
      Buffer.from(JSON.stringify(envelope)),
      "application/json",
    );
    return this.options.source.apply({
      ...base,
      kind: "register-source-delivery",
      payload: {
        sourceConnectionRef: { entityId: "file-upload", versionId: "1" },
        deliveryKey: `upload-${key}`,
        sourceArtifactRef: ContentArtifactRefV1Schema.parse(original.artifactRef),
        metadataArtifactRef: ContentArtifactRefV1Schema.parse(metadata.artifactRef),
        occurredAt: p.occurredAt,
      },
    });
  }
}
