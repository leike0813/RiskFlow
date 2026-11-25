#!/usr/bin/env node
import { open } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs, isDeepStrictEqual, TextDecoder } from "node:util";
import { createHash } from "node:crypto";
import {
  MaterialPackageV1Schema,
  MaterialMetadataInputV1Schema,
} from "../../packages/contracts/dist/materials/index.js";
import {
  IsoDateTimeSchema,
  FileEvidenceReferenceV2Schema,
} from "../../packages/contracts/dist/common/index.js";
import { ContentArtifactRefV1Schema } from "../../packages/contracts/dist/ports/index.js";
import {
  PersistedStructuredDocumentJsonLdSchema,
  STRUCTURED_DOCUMENT_JSON_LD_MAX_BYTES_V1,
} from "../../packages/core/dist/engineering-data/document-conversion/index.js";
import { createDeploymentFoundationV1, loadDeploymentFoundationInputV1 } from "./start.mjs";
import { createDeploymentMaterialsV1 } from "./composition/materials.mjs";

const key = (ref) => JSON.stringify([ref.kind, ref.reference.entityId, ref.reference.versionId]);
const fail = (code) => {
  throw new TypeError(code);
};
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const readLimited = async (path, maximum) => {
  const file = await open(path, "r");
  try {
    const info = await file.stat();
    if (!info.isFile() || info.size > maximum) fail("MATERIAL_PACKAGE_FILE_LIMIT");
    const bytes = await file.readFile();
    if (bytes.byteLength > maximum) fail("MATERIAL_PACKAGE_FILE_LIMIT");
    return bytes;
  } finally {
    await file.close();
  }
};

/** 输入文件只补齐包内精确工件的字节；业务身份和外部批准仍取唯一包 Schema。 */
export const importMaterialPackageV1 = async ({
  foundation,
  materials = createDeploymentMaterialsV1({ foundation }),
  package: raw,
  principal,
  readArtifact,
  issuedAt: rawIssuedAt,
  now = () => new Date(),
}) => {
  const bundle = MaterialPackageV1Schema.parse(raw);
  const issuedAt = IsoDateTimeSchema.parse(rawIssuedAt);
  const ids = new Set();
  const prepared = [];
  let total = 0;
  // 全包先核对可解析性、身份和字节，不在后半包格式失败时留下已发布的前半包。
  for (const entry of bundle.items) {
    const { item, original, parseResult: parse, approval } = entry;
    if (
      ids.has(item.materialId) ||
      item.ownerScope.kind !== "system" ||
      original.ownerScope.kind !== "system" ||
      original.materialId !== item.materialId ||
      entry.metadata.materialId !== item.materialId ||
      original.originalRef.reference.entityId !== item.materialId ||
      original.originalRef.reference.versionId !== `sha256:${original.contentHash}` ||
      !original.fileName ||
      parse.status !== "succeeded" ||
      !isDeepStrictEqual(parse.originalRef, original.originalRef) ||
      parse.contentHash !== original.contentHash ||
      parse.parseResultRef.reference.entityId !== parse.requestId ||
      parse.parseResultRef.reference.versionId !== "1"
    )
      fail("MATERIAL_PACKAGE_BINDING_INVALID");
    ids.add(item.materialId);
    const { materialId: _id, revision: _revision, audit: _audit, ...fields } = entry.metadata;
    void [_id, _revision, _audit];
    const metadata = MaterialMetadataInputV1Schema.parse(fields);
    const bytes = new Map();
    for (const ref of [
      original.artifactRef,
      parse.documentArtifactRef,
      parse.jsonLdArtifactRef,
      approval.packageRef,
    ]) {
      if (bytes.has(key(ref))) continue;
      const data = await readArtifact(ref);
      if (
        !(data instanceof Uint8Array) ||
        !data.byteLength ||
        data.byteLength > STRUCTURED_DOCUMENT_JSON_LD_MAX_BYTES_V1
      )
        fail("MATERIAL_PACKAGE_FILE_LIMIT");
      total += data.byteLength;
      if (total > 128 * 1024 * 1024) fail("MATERIAL_PACKAGE_TOTAL_LIMIT");
      if (ref.reference.versionId !== `sha256:${hash(data)}`)
        fail("MATERIAL_PACKAGE_ARTIFACT_MISMATCH");
      bytes.set(key(ref), data);
    }
    const originalBytes = bytes.get(key(original.artifactRef));
    if (
      originalBytes.byteLength !== original.byteLength ||
      hash(originalBytes) !== original.contentHash
    )
      fail("MATERIAL_PACKAGE_ORIGINAL_MISMATCH");
    let evidenceReferences;
    for (const ref of [parse.documentArtifactRef, parse.jsonLdArtifactRef]) {
      const document = PersistedStructuredDocumentJsonLdSchema.parse(
        JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.get(key(ref)))),
      );
      if (
        document.schemaVersion !== "2" ||
        !isDeepStrictEqual(document.metadata.binding, {
          ownerScope: item.ownerScope,
          materialId: item.materialId,
          originalRef: original.originalRef,
          parseResultRef: parse.parseResultRef,
          sourceArtifactRef: original.artifactRef,
          parserRef: parse.parserRef,
          policyRef: parse.policyRef,
        }) ||
        !isDeepStrictEqual(document.metadata.segmentSetRef, parse.segmentSetRef)
      )
        fail("MATERIAL_PACKAGE_PARSE_MISMATCH");
      evidenceReferences = document.sourceSegments.map((segment) =>
        FileEvidenceReferenceV2Schema.parse({
          kind: "file",
          originalRef: original.originalRef,
          parseResultRef: parse.parseResultRef,
          locator: { sourceSegmentId: segment.sourceSegmentId, location: segment.locator },
        }),
      );
    }
    const authorization = await foundation.access.authorizeMaterialBusinessAction({
      principal,
      ownerScope: { kind: "system" },
      capability: "material-library.maintain",
      materialIds: [],
      invocationId: `package:${bundle.packageId}:${item.materialId}:preflight`,
    });
    if (authorization.context.actorId !== approval.registeredBy)
      fail("MATERIAL_PACKAGE_REGISTRAR_MISMATCH");
    const existing = await materials.store.readItem(item.materialId);
    if (existing && (existing.ownerScope.kind !== "system" || existing.category !== item.category))
      fail("MATERIAL_PACKAGE_EXISTING_ITEM_MISMATCH");
    prepared.push({ entry, metadata, bytes, evidenceReferences });
  }
  for (const { entry } of prepared) {
    const prefix = `package:${bundle.packageId}:${entry.item.materialId}`;
    await materials.catalog.execute({
      principal,
      ownerScope: { kind: "system" },
      command: {
        schemaVersion: "1",
        commandId: `${prefix}:create`,
        idempotencyKey: `${prefix}:create`,
        issuedAt,
        action: {
          kind: "create-material",
          materialId: entry.item.materialId,
          category: entry.item.category,
          fileName: entry.original.fileName,
        },
      },
    });
  }
  const results = [];
  for (const { entry, metadata, bytes, evidenceReferences } of prepared) {
    const { item, original, parseResult: parse, approval } = entry;
    const prefix = `package:${bundle.packageId}:${item.materialId}`;
    const identity = (suffix) => ({
      schemaVersion: "1",
      commandId: `${prefix}:${suffix}`,
      idempotencyKey: `${prefix}:${suffix}`,
      issuedAt,
    });
    const execute = (suffix, action) =>
      materials.catalog.execute({
        principal,
        ownerScope: { kind: "system" },
        command: { ...identity(suffix), action },
      });
    // 固定命令身份使中断后重投读回原阶段；同包同ID异载荷由原C03拒绝。
    const authorize = (suffix, materialIds = [item.materialId]) =>
      foundation.access.authorizeMaterialBusinessAction({
        principal,
        ownerScope: { kind: "system" },
        capability: "material-library.maintain",
        materialIds,
        invocationId: `${prefix}:${suffix}`,
      });
    const put = async (ref, purposeCode, mediaType, parents) => {
      const decision = await authorize(
        `artifact:${ref.reference.entityId}`,
        purposeCode === "materials.preapproved-package" ? [...ids] : [item.materialId],
      );
      const content = bytes.get(key(ref));
      const result = await foundation.artifactStore.put(
        {
          ...identity(`artifact:${ref.reference.entityId}`),
          projectId: decision.context.projectId,
          actorId: decision.context.actorId,
          authorization: decision.context,
          requiredCapability: "material-library.maintain",
          materialAccessDecisions: [decision],
          artifactId: ref.reference.entityId,
          artifactKind: "content",
          purposeCode,
          mediaType,
          expectedHash: { algorithm: "sha256", value: hash(content) },
          expectedByteLength: content.byteLength,
          parentArtifactRefs: parents,
          evidenceReferences:
            purposeCode === "materials.document-conversion" ? evidenceReferences : [],
          additionalSpatialScopeRefs: [],
          additionalSourceAccessGrantRefs: [],
        },
        (async function* () {
          yield content;
        })(),
      );
      if (!isDeepStrictEqual(result.artifactRef, ref)) fail("MATERIAL_PACKAGE_ARTIFACT_MISMATCH");
    };
    const stored = new Set();
    const putOnce = async (ref, purpose, media, parents) => {
      if (stored.has(key(ref))) return;
      await put(ref, purpose, media, parents);
      stored.add(key(ref));
    };
    await putOnce(
      original.artifactRef,
      "engineering-data.register-source-delivery",
      original.mediaType,
      [],
    );
    await execute("original", {
      kind: "register-original",
      materialId: item.materialId,
      expectedRevision: 1,
      artifactRef: original.artifactRef,
      fileName: original.fileName,
    });
    await execute("metadata", {
      kind: "revise-metadata",
      materialId: item.materialId,
      expectedRevision: 2,
      metadata,
    });
    await putOnce(parse.documentArtifactRef, "materials.document-conversion", "application/json", [
      original.artifactRef,
    ]);
    await putOnce(parse.jsonLdArtifactRef, "materials.document-conversion", "application/json", [
      original.artifactRef,
    ]);
    if (!(await foundation.readArtifactManifest("riskflow-system", approval.packageRef)))
      await putOnce(
        approval.packageRef,
        "materials.preapproved-package",
        "application/octet-stream",
        [],
      );
    const decision = await authorize("parse", [...ids]);
    const atomic = {
      projectId: decision.context.projectId,
      commandKind: "materials.package-parse.v1",
      commandId: `${prefix}:parse`,
      idempotencyKey: `${prefix}:parse`,
      actorRef: decision.context.actorId,
      authorizationContextRef: decision.context.authorizationContextRef,
      issuedAt,
      payload: { parseResult: parse, packageId: bundle.packageId },
    };
    await foundation.transactionUnit.execute(atomic, async (context) => {
      if (!(await foundation.access.verifyMaterialAccessDecision(decision, atomic.commandId)))
        fail("MATERIAL_PACKAGE_AUTHORIZATION_DENIED");
      const pending = await materials.store.beginMaterialParse(context, {
        ownerScope: item.ownerScope,
        originalRef: original.originalRef,
        parserRef: parse.parserRef,
        policyRef: parse.policyRef,
        requestId: parse.requestId,
        requestedAt: parse.requestedAt,
      });
      if (
        pending.requestSequence !== parse.requestSequence ||
        !isDeepStrictEqual(pending.parseResultRef, parse.parseResultRef)
      )
        fail("MATERIAL_PACKAGE_PARSE_MISMATCH");
      for (const ref of [
        original.artifactRef,
        parse.documentArtifactRef,
        parse.jsonLdArtifactRef,
        approval.packageRef,
      ]) {
        const manifest = await foundation.readArtifactManifest(decision.context.projectId, ref);
        if (!manifest) fail("MATERIAL_PACKAGE_ARTIFACT_MISSING");
        await foundation.referenceGuard.assertUsable(context, {
          schemaVersion: "1",
          projectId: decision.context.projectId,
          artifactRef: ref,
          purposeCode: manifest.purposeCode,
          requiredCapability: "material-library.maintain",
          authorization: decision.context,
          materialAccessDecisions: [decision],
        });
      }
      await materials.store.completeMaterialParse(context, {
        ownerScope: item.ownerScope,
        parseResultRef: parse.parseResultRef,
        completedAt: parse.completedAt,
        outcome: {
          status: "succeeded",
          documentArtifactRef: parse.documentArtifactRef,
          jsonLdArtifactRef: parse.jsonLdArtifactRef,
          segmentSetRef: parse.segmentSetRef,
        },
      });
      return {
        resultRef: parse.parseResultRef,
        events: [],
        audit: {
          auditEntryId: `${prefix}:parse-audit`,
          projectId: atomic.projectId,
          action: "materials.package-parse-imported",
          targetRef: parse.parseResultRef,
          actorRef: atomic.actorRef,
          authorizationContextRef: atomic.authorizationContextRef,
          commandId: atomic.commandId,
          idempotencyKey: atomic.idempotencyKey,
          occurredAt: issuedAt,
          recordedAt: now().toISOString(),
          version: parse.parseResultRef.reference,
        },
      };
    });
    const source = await materials.artifacts.readParsedDocument({
      principal,
      invocationId: `${prefix}:read`,
      originalRef: original.originalRef,
      parseResultRef: parse.parseResultRef,
    });
    if (source.document.schemaVersion !== "2") fail("MATERIAL_PACKAGE_PARSE_MISMATCH");
    const publication = await materials.publication.executePreapproved(
      {
        principal,
        command: {
          ...identity("publish"),
          action: {
            kind: "publish",
            materialId: item.materialId,
            expectedRevision: 3,
            originalRef: original.originalRef,
            parseResultRef: parse.parseResultRef,
            visibility: entry.visibility,
          },
        },
      },
      approval,
    );
    results.push({
      materialId: item.materialId,
      originalRef: original.originalRef,
      parseResultRef: parse.parseResultRef,
      publicationRef: publication.resultRef,
    });
  }
  return { packageId: bundle.packageId, items: results };
};

export const main = async (argv = process.argv.slice(2)) => {
  const { values } = parseArgs({
    args: argv,
    options: {
      config: { type: "string" },
      manifest: { type: "string" },
      package: { type: "string" },
      files: { type: "string" },
      actor: { type: "string" },
      output: { type: "string" },
      "issued-at": { type: "string" },
    },
    allowPositionals: false,
    strict: true,
  });
  if (
    !values.config ||
    !values.manifest ||
    !values.package ||
    !values.files ||
    !values.actor ||
    !values.output ||
    !values["issued-at"]
  )
    fail("MATERIAL_PACKAGE_ARGUMENT_REQUIRED");
  const bundle = MaterialPackageV1Schema.parse(
    JSON.parse(await readLimited(values.package, 4 * 1024 * 1024)),
  );
  // 文件表为部署CLI的本地输入，不扩展业务包Schema。
  const files = JSON.parse(await readLimited(values.files, 1_048_576));
  if (
    !Array.isArray(files) ||
    files.length > 200 ||
    files.some((item) => !item || typeof item.path !== "string" || !item.artifactRef)
  )
    fail("MATERIAL_PACKAGE_FILES_INVALID");
  const paths = new Map(
    files.map((item) => [
      key(ContentArtifactRefV1Schema.parse(item.artifactRef)),
      resolve(dirname(resolve(values.files)), item.path),
    ]),
  );
  if (paths.size !== files.length) fail("MATERIAL_PACKAGE_FILES_INVALID");
  const output = await open(resolve(values.output), "wx", 0o600);
  let foundation;
  try {
    const input = await loadDeploymentFoundationInputV1({
      configFile: values.config,
      manifestFile: values.manifest,
      role: "provision",
    });
    foundation = await createDeploymentFoundationV1(input);
    const result = await importMaterialPackageV1({
      foundation,
      package: bundle,
      principal: { actorId: values.actor },
      issuedAt: values["issued-at"],
      readArtifact: async (ref) => {
        const path = paths.get(key(ref));
        if (!path) fail("MATERIAL_PACKAGE_ARTIFACT_MISSING");
        return readLimited(path, STRUCTURED_DOCUMENT_JSON_LD_MAX_BYTES_V1);
      },
    });
    await output.writeFile(JSON.stringify(result, null, 2) + "\n");
  } finally {
    await output.close();
    await foundation?.close();
  }
};
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main().catch((error) => {
    const code =
      error?.code ?? (error instanceof TypeError ? error.message : "MATERIAL_PACKAGE_FAILED");
    process.stderr.write(`${code}\n`);
    process.exitCode = 1;
  });
}
