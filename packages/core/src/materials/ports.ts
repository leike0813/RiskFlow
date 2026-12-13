import type {
  MaterialOriginalRefV1,
  MaterialParseResultRefV1,
  OwnerScopeV2,
} from "@riskflow/contracts/common";
import type {
  MaterialItemV1,
  MaterialMetadataRevisionV1,
  MaterialOriginalV1,
  MaterialParseResultV1,
  MaterialPublicationV1,
  MaterialCatalogMutationCommandV1,
  MaterialCatalogQueryV1,
  MaterialCatalogPageV1,
  ProjectMaterialAdoptionCommandV1,
  ProjectMaterialMaintenanceCommandV1,
  ProjectMaterialAdoptionV1,
  MaterialCommandV1,
  MaterialPublicationSourceV1,
  MaterialPackageApprovalV1,
} from "@riskflow/contracts/materials";
import type { MaterialAccessDecisionV1 } from "../access/index.js";
import type {
  AtomicCommitReceiptV1,
  TransactionContextV1,
  AtomicCommandV1,
  AtomicCommitV1,
} from "../persistence/index.js";
import type {
  AuthorizationContextV2,
  KnowledgeReleaseRefV1,
  ContentArtifactRefV1,
} from "@riskflow/contracts/ports";
import type { PersistedEvidenceReference } from "@riskflow/contracts/common";

export type MaterialPublicationCommandV1 = Omit<MaterialCommandV1, "action"> & {
  readonly action: Extract<MaterialCommandV1["action"], { kind: "publish" | "withdraw" }>;
};

export interface ProjectMaterialMaintenancePortV1 {
  execute(input: {
    readonly projectId: string;
    readonly sessionToken: string;
    readonly command: ProjectMaterialMaintenanceCommandV1;
  }): Promise<AtomicCommitReceiptV1>;
}

export interface MaterialPublicationWriteStoreV1 {
  executePublication(
    command: MaterialPublicationCommandV1,
    access: MaterialAccessDecisionV1,
  ): Promise<AtomicCommitReceiptV1>;
  executePreapprovedPublication(
    command: MaterialPublicationCommandV1,
    access: MaterialAccessDecisionV1,
    approval: MaterialPackageApprovalV1,
  ): Promise<AtomicCommitReceiptV1>;
}

export interface MaterialPublicationGovernancePortV1 {
  appendMaterialPublication(
    context: TransactionContextV1,
    input: {
      readonly command: AtomicCommandV1;
      readonly access: MaterialAccessDecisionV1;
      readonly audit: AtomicCommitV1["audit"];
      readonly reason: string;
      readonly source: MaterialPublicationSourceV1;
      readonly candidateArtifactRef: ContentArtifactRefV1;
      readonly evidenceReferences: readonly PersistedEvidenceReference[];
      readonly packageApproval?: MaterialPackageApprovalV1;
    },
  ): Promise<AtomicCommitV1>;
  appendMaterialWithdrawal(
    context: TransactionContextV1,
    input: {
      readonly command: AtomicCommandV1;
      readonly access: MaterialAccessDecisionV1;
      readonly audit: AtomicCommitV1["audit"];
      readonly materialId: string;
      readonly publicationRef: KnowledgeReleaseRefV1;
      readonly reason: string;
    },
  ): Promise<AtomicCommitV1>;
}

export interface MaterialReadStoreV1 {
  readParseHistory?(
    reference: MaterialOriginalRefV1,
    after: MaterialParseResultRefV1 | undefined,
    limit: number,
  ): Promise<readonly MaterialParseResultV1[]>;
  readItem(materialId: string): Promise<MaterialItemV1 | undefined>;
  readOriginal(reference: MaterialOriginalRefV1): Promise<MaterialOriginalV1 | undefined>;
  readMetadata(
    materialId: string,
    revision?: number,
  ): Promise<MaterialMetadataRevisionV1 | undefined>;
  readParseResult(reference: MaterialParseResultRefV1): Promise<MaterialParseResultV1 | undefined>;
  readCurrentParse(reference: MaterialOriginalRefV1): Promise<MaterialParseResultV1 | undefined>;
}

export interface MaterialDocumentReadPortV1 {
  read(input: {
    readonly sessionToken: string;
    readonly invocationId: string;
    readonly originalRef: MaterialOriginalRefV1;
    readonly query: Exclude<
      import("@riskflow/contracts/engineering-workspace").MaterialDocumentQueryV1,
      { kind: "original" }
    >;
  }): Promise<import("@riskflow/contracts/engineering-workspace").MaterialDocumentResultV1>;
  openOriginal(input: {
    readonly sessionToken: string;
    readonly invocationId: string;
    readonly originalRef: MaterialOriginalRefV1;
  }): Promise<{
    readonly original: MaterialOriginalV1;
    readonly artifact: import("../artifacts/index.js").ArtifactReadHandleV1;
  }>;
}

/** 当前发布读取由 C16 提供，解析成果读取不借此替换历史版本。 */
export interface MaterialPublicationReaderV1 {
  readCurrentPublication(materialId: string): Promise<MaterialPublicationV1 | undefined>;
  readPublicationForOriginal(
    materialId: string,
    originalRef: MaterialOriginalRefV1,
  ): Promise<MaterialPublicationV1 | undefined>;
}

export interface MaterialPublicationLookupV1 extends MaterialPublicationReaderV1 {
  readPublication(
    reference: KnowledgeReleaseRefV1,
    context?: TransactionContextV1,
  ): Promise<MaterialPublicationV1 | undefined>;
}

export interface ProjectMaterialAdoptionStoreV1 {
  readAdoptions?(input: {
    readonly projectId: string;
    readonly authorization: AuthorizationContextV2;
    readonly after?: string;
    readonly limit: number;
  }): Promise<readonly ProjectMaterialAdoptionV1[]>;
  readAdoption(
    projectId: string,
    adoptionId: string,
    revision?: number,
  ): Promise<ProjectMaterialAdoptionV1 | undefined>;
  executeAdoption(input: {
    readonly projectId: string;
    readonly command: ProjectMaterialAdoptionCommandV1;
    readonly authorization: AuthorizationContextV2;
    readonly materialAccess?: MaterialAccessDecisionV1;
  }): Promise<AtomicCommitReceiptV1>;
}

export interface MaterialCatalogWriteStoreV1 {
  executeCatalogMutation(
    command: MaterialCatalogMutationCommandV1,
    access: MaterialAccessDecisionV1,
  ): Promise<AtomicCommitReceiptV1>;
}

export interface MaterialCatalogReadStoreV1 {
  readCatalogCandidates(
    ownerScope: OwnerScopeV2,
    query: MaterialCatalogQueryV1,
  ): Promise<MaterialCatalogPageV1>;
}

export type MaterialDerivedSharingCommandV1 = Omit<MaterialCommandV1, "action"> & {
  readonly action: Extract<MaterialCommandV1["action"], { kind: "share-derived" }>;
};

export interface MaterialDerivedSharingPortV1 {
  execute(input: {
    readonly sessionToken: string;
    readonly command: MaterialDerivedSharingCommandV1;
  }): Promise<AtomicCommitReceiptV1>;
}

export interface MaterialDerivedSharingStoreV1 {
  executeSharing(input: {
    readonly command: MaterialDerivedSharingCommandV1;
    readonly sourceAuthorization: AuthorizationContextV2;
    readonly publicAccess: MaterialAccessDecisionV1;
  }): Promise<AtomicCommitReceiptV1>;
}

export interface MaterialDerivedSourcePublicationPortV1 {
  readPublishedArtifactReleases(input: {
    readonly projectId: string;
    readonly artifactRef: ContentArtifactRefV1;
    readonly transaction?: TransactionContextV1;
  }): Promise<readonly KnowledgeReleaseRefV1[]>;
  areReleasesActive(input: {
    readonly projectId: string;
    readonly releaseRefs: readonly KnowledgeReleaseRefV1[];
    readonly transaction?: TransactionContextV1;
  }): Promise<boolean>;
}
