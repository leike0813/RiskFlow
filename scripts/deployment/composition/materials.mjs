import {
  MaterialCatalogReaderV1,
  MaterialCatalogServiceV1,
  MaterialPublicationServiceV1,
  MaterialReaderV1,
  ProjectMaterialAdoptionServiceV1,
} from "../../../packages/core/dist/materials/index.js";
import {
  MaterialArtifactReaderV1,
  MaterialRetrievalSourceReaderV2,
  PostgresMaterialCatalogReaderV1,
  PostgresMaterialCatalogWriterV1,
  PostgresMaterialPublicationWriterV1,
  PostgresMaterialStoreV1,
  PostgresProjectMaterialAdoptionStoreV1,
} from "../../../packages/adapters/dist/materials/index.js";
import {
  PostgresKnowledgeGovernanceAdapter,
  PostgresMaterialPublicationReaderV1,
} from "../../../packages/adapters/dist/knowledge-governance/index.js";
import { createPostgresReviewAuditAdapter } from "../../../packages/adapters/dist/review-audit/index.js";
import { recordProjectRuleSourceImpacts } from "../../../packages/adapters/dist/project-rules/index.js";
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
  );
  let converter;
  const conversion = {
    convert: (input) => {
      const config = foundation.config.documentConversion;
      if (!config) throw new TypeError("MATERIAL_CONVERSION_CONFIGURATION_MISSING");
      converter ??= new MaterialDocumentConversionAdapterV1({
        materials: store,
        reader: artifacts,
        artifacts: artifactStore,
        guard: referenceGuard,
        access,
        transactions: transactionUnit,
        resourcePolicy: config.resourcePolicy,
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
  return {
    sourceImpacts: { recordSourceImpacts: recordProjectRuleSourceImpacts },
    store,
    publications,
    reader,
    artifacts,
    retrievalSource: new MaterialRetrievalSourceReaderV2(publications, artifacts),
    conversion,
    catalogReader: new MaterialCatalogReaderV1(
      new PostgresMaterialCatalogReaderV1(db, publications),
      access,
    ),
    catalog: new MaterialCatalogServiceV1(
      new PostgresMaterialCatalogWriterV1({
        transactions: transactionUnit,
        artifacts: referenceGuard,
        access,
        now,
      }),
      access,
    ),
    publication: new MaterialPublicationServiceV1(
      new PostgresMaterialPublicationWriterV1({
        db,
        transactions: transactionUnit,
        artifacts: artifactStore,
        guard: referenceGuard,
        governance,
        access,
        now,
      }),
      store,
      publications,
      access,
    ),
    adoptionStore: adoptions,
    adoptions: new ProjectMaterialAdoptionServiceV1(adoptions, store, publications, access),
  };
};
