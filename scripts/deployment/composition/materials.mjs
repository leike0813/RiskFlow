import {
  MaterialCatalogReaderV1,
  MaterialCatalogServiceV1,
  MaterialPublicationServiceV1,
  MaterialReaderV1,
  ProjectMaterialAdoptionServiceV1,
  MaterialDerivedSharingServiceV1,
  MaterialLibraryCommandServiceV1,
} from "../../../packages/core/dist/materials/index.js";
import {
  MaterialArtifactReaderV1,
  MaterialDocumentReaderV1,
  MaterialRetrievalSourceReaderV2,
  PostgresMaterialCatalogReaderV1,
  PostgresMaterialCatalogWriterV1,
  PostgresMaterialPublicationWriterV1,
  PostgresMaterialStoreV1,
  PostgresProjectMaterialAdoptionStoreV1,
  PostgresMaterialDerivedSharingStoreV1,
} from "../../../packages/adapters/dist/materials/index.js";
import {
  PostgresKnowledgeGovernanceAdapter,
  PostgresMaterialPublicationReaderV1,
} from "../../../packages/adapters/dist/knowledge-governance/index.js";
import { createPostgresReviewAuditAdapter } from "../../../packages/adapters/dist/review-audit/index.js";
import { recordProjectRuleSourceImpacts } from "../../../packages/adapters/dist/project-rules/index.js";
import { isDeepStrictEqual } from "node:util";
import {
  MaterialDocumentConversionAdapterV1,
  createMineruDocumentParser,
} from "../../../packages/adapters/dist/engineering-data/document-conversion/index.js";

/** 原件维护和人工发布不依赖工程绑定、模型或编制策略。 */
export const createDeploymentMaterialsV1 = ({ foundation, secrets, now }) => {
  const { access, artifactStore, transactionUnit, referenceGuard } = foundation;
  const db = foundation.runtime.db;
  const store = new PostgresMaterialStoreV1(db);
  const publications = new PostgresMaterialPublicationReaderV1(db, now);
  const reader = new MaterialReaderV1(store, access);
  const artifacts = new MaterialArtifactReaderV1(
    reader,
    artifactStore,
    foundation.readArtifactManifest,
    store.readLegacySegmentLocator.bind(store),
  );
  let converter;
  const conversion = {
    convert: (input) => {
      const config = foundation.config.documentConversion;
      if (!config) throw new TypeError("MATERIAL_CONVERSION_CONFIGURATION_MISSING");
      if (
        (input.parserRef && !isDeepStrictEqual(input.parserRef, config.converterDeploymentRef)) ||
        (input.policyRef && !isDeepStrictEqual(input.policyRef, config.resourcePolicy.policyRef))
      )
        throw new TypeError("MATERIAL_CONVERSION_CONFIGURATION_DRIFT");
      converter ??= new MaterialDocumentConversionAdapterV1({
        materials: store,
        reader: artifacts,
        artifacts: artifactStore,
        guard: referenceGuard,
        access,
        transactions: transactionUnit,
        resourcePolicy: config.resourcePolicy,
        parseTimeoutMs: config.materialParseTimeoutMs,
        ...(config.mineru
          ? {
              documentServiceParser: createMineruDocumentParser({
                config: config.mineru,
                credentials: secrets,
              }),
            }
          : {}),
        ...(now ? { now } : {}),
      });
      return converter.convert({
        ...input,
        parserRef: config.converterDeploymentRef,
        policyRef: config.resourcePolicy.policyRef,
      });
    },
  };
  const review = createPostgresReviewAuditAdapter({
    db,
    transactionUnit,
    access,
    materialAccess: access,
    now,
  });
  const governance = new PostgresKnowledgeGovernanceAdapter({
    db,
    transactionUnit,
    access,
    materialAccess: access,
    reviewAudit: review,
    materialReview: review,
    now,
  });
  const adoptions = new PostgresProjectMaterialAdoptionStoreV1({
    db,
    transactions: transactionUnit,
    access,
    publications,
    now,
  });
  const catalog = new MaterialCatalogServiceV1(
    new PostgresMaterialCatalogWriterV1({
      transactions: transactionUnit,
      artifacts: referenceGuard,
      access,
      now,
    }),
    access,
  );
  const sharingStore = new PostgresMaterialDerivedSharingStoreV1({
    db,
    transactions: transactionUnit,
    access,
    artifacts: artifactStore,
    readManifest: foundation.readArtifactManifest,
    catalog,
    materials: store,
    sources: publications,
    convert: conversion.convert,
    now,
    async validateEvidence({ projectId, actorId, requestId, evidence }) {
      if (evidence.kind === "file") {
        await artifacts.readFileEvidence({
          principal: { actorId },
          invocationId: requestId,
          evidence,
        });
        return;
      }
      const decision = await access.authorizeBusinessAction({
        projectId,
        actorId,
        invocationId: requestId,
        branch: "engineering-data.monitoring-catalog",
        actions: ["read-project-business-facts"],
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
      });
      const records = await foundation.monitoringStore.readDeliveryRecordEvidence({
        projectId,
        actorId,
        commandId: requestId,
        issuedAt: decision.context.decidedAt,
        authorization: decision.context,
        deliveryRef: evidence.deliveryRef,
        recordKey: evidence.recordKey,
      });
      if (
        decision.redacted ||
        records.length === 0 ||
        records.some(
          (record) =>
            !record.evidenceReferences.some((actual) => isDeepStrictEqual(actual, evidence)),
        )
      )
        throw new TypeError("MATERIAL_SHARED_EVIDENCE_UNAVAILABLE");
    },
  });
  const sharing = new MaterialDerivedSharingServiceV1(sharingStore, access);
  const publication = new MaterialPublicationServiceV1(
    new PostgresMaterialPublicationWriterV1({
      db,
      transactions: transactionUnit,
      artifacts: artifactStore,
      guard: referenceGuard,
      governance,
      access,
      readManifest: foundation.readArtifactManifest,
      now,
      assertSharedSource: (input) => sharingStore.assertPublishableSource(input),
    }),
    store,
    publications,
    access,
  );
  return {
    sourceImpacts: { recordSourceImpacts: recordProjectRuleSourceImpacts },
    store,
    publications,
    reader,
    artifacts,
    documents: new MaterialDocumentReaderV1(store, reader, artifacts, publications),
    retrievalSource: new MaterialRetrievalSourceReaderV2(publications, artifacts),
    conversion,
    catalogReader: new MaterialCatalogReaderV1(
      new PostgresMaterialCatalogReaderV1(db, publications),
      access,
    ),
    catalog,
    publication,
    sharing,
    commands: new MaterialLibraryCommandServiceV1({ catalog, publication, sharing }),
    adoptionStore: adoptions,
    adoptions: new ProjectMaterialAdoptionServiceV1(adoptions, store, publications, access),
  };
};
