import { z } from "zod";
import {
  AuditInfoSchema,
  ContentHashV1Schema,
  EvidenceReferenceV2Schema,
  IdentifierSchema,
  IsoDateTimeSchema,
  MaterialOriginalRefV1Schema,
  MaterialParseResultRefV1Schema,
  OwnerScopeV2Schema,
  VersionReferenceSchema,
} from "../common/index.js";
import {
  ContentArtifactRefV1Schema,
  KnowledgeReleaseRefV1Schema,
  SpatialScopeRefV1Schema,
} from "../ports/index.js";
import { MaterialCategoryV1Schema, SourceDocumentTypeV1Schema } from "../vocabulary/index.js";

export const MaterialVisibilityV1Schema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("library-shared") }),
  z.strictObject({
    kind: z.literal("specified"),
    accountIds: z.array(IdentifierSchema).min(1).max(1000),
  }),
]);
export type MaterialVisibilityV1 = z.infer<typeof MaterialVisibilityV1Schema>;

export const MaterialItemV1Schema = z
  .strictObject({
    materialId: IdentifierSchema,
    ownerScope: OwnerScopeV2Schema,
    category: MaterialCategoryV1Schema,
    revision: z.number().int().positive(),
    createdBy: IdentifierSchema,
    createdAt: IsoDateTimeSchema,
  })
  .refine(
    (item) =>
      item.ownerScope.kind === "project" || ["standard", "reference"].includes(item.category),
    { path: ["category"] },
  );
export type MaterialItemV1 = z.infer<typeof MaterialItemV1Schema>;

export const MaterialOriginalV1Schema = z.strictObject({
  originalRef: MaterialOriginalRefV1Schema,
  materialId: IdentifierSchema,
  ownerScope: OwnerScopeV2Schema,
  contentHash: ContentHashV1Schema,
  artifactRef: ContentArtifactRefV1Schema,
  fileName: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .refine(
      // eslint-disable-next-line no-control-regex -- 文件名不可携带控制字符或路径。
      (name) => !/[\u0000-\u001f\u007f/\\]/u.test(name),
    )
    .optional(),
  mediaType: z.string().min(1).max(200),
  byteLength: z
    .number()
    .int()
    .positive()
    .max(10 * 1024 * 1024),
  recordedAt: IsoDateTimeSchema,
});
export type MaterialOriginalV1 = z.infer<typeof MaterialOriginalV1Schema>;

export const MaterialMetadataRevisionV1Schema = z.strictObject({
  materialId: IdentifierSchema,
  revision: z.number().int().positive(),
  name: z.string().trim().min(1).max(200),
  documentType: z.string().trim().min(1).max(200).optional(),
  sourceOrganization: z.string().trim().min(1).max(200).optional(),
  formedAt: IsoDateTimeSchema.optional(),
  externalVersion: z.string().trim().min(1).max(500).optional(),
  audit: AuditInfoSchema,
});
export type MaterialMetadataRevisionV1 = z.infer<typeof MaterialMetadataRevisionV1Schema>;

export const MaterialMetadataInputV1Schema = MaterialMetadataRevisionV1Schema.omit({
  materialId: true,
  revision: true,
  audit: true,
}).extend({ documentType: SourceDocumentTypeV1Schema });

const parseBase = {
  parseResultRef: MaterialParseResultRefV1Schema,
  originalRef: MaterialOriginalRefV1Schema,
  contentHash: ContentHashV1Schema,
  parserRef: VersionReferenceSchema,
  policyRef: VersionReferenceSchema,
  requestId: IdentifierSchema,
  requestSequence: z.number().int().positive(),
  requestedAt: IsoDateTimeSchema,
};
export const MaterialParseResultV1Schema = z.discriminatedUnion("status", [
  z.strictObject({ ...parseBase, status: z.literal("queued") }),
  z.strictObject({ ...parseBase, status: z.literal("running"), startedAt: IsoDateTimeSchema }),
  z.strictObject({
    ...parseBase,
    status: z.literal("succeeded"),
    completedAt: IsoDateTimeSchema,
    documentArtifactRef: ContentArtifactRefV1Schema,
    jsonLdArtifactRef: ContentArtifactRefV1Schema,
    segmentSetRef: VersionReferenceSchema,
  }),
  z.strictObject({
    ...parseBase,
    status: z.literal("failed"),
    completedAt: IsoDateTimeSchema,
    errorCode: IdentifierSchema,
  }),
]);
export type MaterialParseResultV1 = z.infer<typeof MaterialParseResultV1Schema>;

export const MaterialPlacementV1Schema = z.strictObject({
  materialId: IdentifierSchema,
  revision: z.number().int().positive(),
  spatialScopeRefs: z.array(SpatialScopeRefV1Schema).max(128),
  status: z.enum(["active", "removed", "needs-source-review"]),
  audit: AuditInfoSchema,
});
export type MaterialPlacementV1 = z.infer<typeof MaterialPlacementV1Schema>;

export const MaterialParseCorrectionV1Schema = z.strictObject({
  reference: VersionReferenceSchema,
  materialId: IdentifierSchema,
  originalRef: MaterialOriginalRefV1Schema,
  previousParseResultRef: MaterialParseResultRefV1Schema,
  correctedParseResultRef: MaterialParseResultRefV1Schema,
  reason: z.string().trim().min(1).max(4000),
  audit: AuditInfoSchema,
});
export type MaterialParseCorrectionV1 = z.infer<typeof MaterialParseCorrectionV1Schema>;

export const MaterialPlacementActionV1Schema = z.strictObject({
  kind: z.literal("revise-placement"),
  materialId: IdentifierSchema,
  expectedRevision: z.number().int().positive(),
  spatialScopeRefs: z.array(SpatialScopeRefV1Schema).min(1).max(128),
  status: z.enum(["active", "removed"]),
  reason: z.string().trim().min(1).max(4000),
});
export const MaterialParseCorrectionActionV1Schema = z.strictObject({
  kind: z.literal("record-parse-correction"),
  materialId: IdentifierSchema,
  expectedRevision: z.number().int().positive(),
  previousParseResultRef: MaterialParseResultRefV1Schema,
  correctedParseResultRef: MaterialParseResultRefV1Schema,
  reason: z.string().trim().min(1).max(4000),
});
export const MaterialCatalogChangeV1Schema = z.strictObject({
  ownerScope: OwnerScopeV2Schema,
  materialId: IdentifierSchema,
  category: MaterialCategoryV1Schema,
  spatialScopeRefs: z.array(VersionReferenceSchema).max(128),
  previousRevision: z.number().int().nonnegative(),
  revision: z.number().int().positive(),
  changeKind: z.enum(["added", "metadata", "original-replaced", "removed", "scope-changed"]),
  previousSpatialScopeRefs: z.array(VersionReferenceSchema).max(128).optional(),
  catalogRevision: z.number().int().positive().optional(),
  previousOriginalRef: MaterialOriginalRefV1Schema.optional(),
  originalRef: MaterialOriginalRefV1Schema.optional(),
});

export const ProjectMaterialAdoptionV1Schema = z.strictObject({
  adoptionId: IdentifierSchema,
  revision: z.number().int().positive(),
  projectId: IdentifierSchema,
  spatialScopeRefs: z.array(SpatialScopeRefV1Schema).min(1).max(128),
  originalRef: MaterialOriginalRefV1Schema,
  publicationRef: KnowledgeReleaseRefV1Schema,
  status: z.enum(["active", "withdrawn"]),
  validFrom: IsoDateTimeSchema,
  audit: AuditInfoSchema,
});
export type ProjectMaterialAdoptionV1 = z.infer<typeof ProjectMaterialAdoptionV1Schema>;

export const ProjectMaterialAdoptionQueryV1Schema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("list"),
    cursor: z.string().min(1).optional(),
    limit: z.number().int().min(1).max(50).default(50),
  }),
  z.strictObject({
    kind: z.literal("adoption"),
    adoptionId: IdentifierSchema,
    revision: z.number().int().positive().optional(),
  }),
]);
export type ProjectMaterialAdoptionQueryV1 = z.infer<typeof ProjectMaterialAdoptionQueryV1Schema>;
export const ProjectMaterialAdoptionResultV1Schema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("adoptions"),
    items: z.array(ProjectMaterialAdoptionV1Schema).max(50),
    nextCursor: z.string().min(1).optional(),
  }),
  z.strictObject({ kind: z.literal("adoption"), adoption: ProjectMaterialAdoptionV1Schema }),
]);
export type ProjectMaterialAdoptionResultV1 = z.infer<typeof ProjectMaterialAdoptionResultV1Schema>;

export const MaterialPackageApprovalV1Schema = z.strictObject({
  kind: z.literal("preapproved-package"),
  packageRef: ContentArtifactRefV1Schema,
  approvalRecord: z.string().trim().min(1).max(4000),
  approvedBy: IdentifierSchema,
  approvedAt: IsoDateTimeSchema,
  registeredBy: IdentifierSchema,
});
export type MaterialPackageApprovalV1 = z.infer<typeof MaterialPackageApprovalV1Schema>;
export const MaterialPublicationApprovalV1Schema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("user-confirmed"), decisionRef: VersionReferenceSchema }),
  // 发布命令自带人工确认（design D-06）：知识发布不再有独立复核决定，确认人即发布命令执行者；
  // 读面只给出确认人，理由正文不进入读面。
  z.strictObject({ kind: z.literal("command-confirmed"), confirmedBy: IdentifierSchema }),
  MaterialPackageApprovalV1Schema,
]);
export type MaterialPublicationApprovalV1 = z.infer<typeof MaterialPublicationApprovalV1Schema>;

export const MaterialPublicationSourceV1Schema = z.strictObject({
  materialId: IdentifierSchema,
  originalRef: MaterialOriginalRefV1Schema,
  parseResultRef: MaterialParseResultRefV1Schema,
  visibility: MaterialVisibilityV1Schema,
});
export type MaterialPublicationSourceV1 = z.infer<typeof MaterialPublicationSourceV1Schema>;

export const MaterialPublicationV1Schema = MaterialPublicationSourceV1Schema.extend({
  publicationRef: KnowledgeReleaseRefV1Schema,
  approval: MaterialPublicationApprovalV1Schema,
  status: z.enum(["published", "withdrawn"]),
  audit: AuditInfoSchema,
});
export type MaterialPublicationV1 = z.infer<typeof MaterialPublicationV1Schema>;

export const MaterialPackageV1Schema = z.strictObject({
  schemaVersion: z.literal("1"),
  packageId: IdentifierSchema,
  items: z
    .array(
      z.strictObject({
        item: MaterialItemV1Schema,
        original: MaterialOriginalV1Schema,
        metadata: MaterialMetadataRevisionV1Schema,
        parseResult: MaterialParseResultV1Schema,
        visibility: MaterialVisibilityV1Schema,
        approval: MaterialPackageApprovalV1Schema,
      }),
    )
    .min(1)
    .max(50),
});
export type MaterialPackageV1 = z.infer<typeof MaterialPackageV1Schema>;

export const MaterialCatalogQueryV1Schema = z.strictObject({
  category: MaterialCategoryV1Schema.optional(),
  search: z.string().max(200).optional(),
  cursor: z.string().min(1).max(2000).optional(),
  limit: z.number().int().min(1).max(50).default(50),
});
export type MaterialCatalogQueryV1 = z.infer<typeof MaterialCatalogQueryV1Schema>;
export const MaterialCatalogEntryV1Schema = z.strictObject({
  item: MaterialItemV1Schema,
  metadata: MaterialMetadataRevisionV1Schema,
  original: MaterialOriginalV1Schema.optional(),
  currentParse: MaterialParseResultV1Schema.optional(),
  publication: MaterialPublicationV1Schema.optional(),
  placement: MaterialPlacementV1Schema.optional(),
});
export type MaterialCatalogEntryV1 = z.infer<typeof MaterialCatalogEntryV1Schema>;

export const MaterialCatalogPageV1Schema = z.strictObject({
  items: z.array(MaterialCatalogEntryV1Schema).max(50),
  nextCursor: z.string().max(2000).optional(),
});
export type MaterialCatalogPageV1 = z.infer<typeof MaterialCatalogPageV1Schema>;

const materialCommandIdentity = {
  schemaVersion: z.literal("1"),
  commandId: IdentifierSchema,
  idempotencyKey: IdentifierSchema,
  issuedAt: IsoDateTimeSchema,
};
export const ProjectMaterialAdoptionCommandV1Schema = z.strictObject({
  ...materialCommandIdentity,
  action: z.discriminatedUnion("kind", [
    z.strictObject({
      kind: z.literal("adopt"),
      adoptionId: IdentifierSchema,
      expectedRevision: z.number().int().nonnegative(),
      publicationRef: KnowledgeReleaseRefV1Schema,
      spatialScopeRefs: z.array(SpatialScopeRefV1Schema).min(1).max(128),
      validFrom: IsoDateTimeSchema,
    }),
    z.strictObject({
      kind: z.literal("withdraw"),
      adoptionId: IdentifierSchema,
      expectedRevision: z.number().int().positive(),
      reason: z.string().trim().min(1).max(4000),
    }),
  ]),
});
export type ProjectMaterialAdoptionCommandV1 = z.infer<
  typeof ProjectMaterialAdoptionCommandV1Schema
>;
const materialCatalogActions = [
  z.strictObject({
    kind: z.literal("create-material"),
    materialId: IdentifierSchema,
    category: MaterialCategoryV1Schema,
    fileName: MaterialOriginalV1Schema.shape.fileName.unwrap(),
    spatialScopeRefs: z.array(SpatialScopeRefV1Schema).min(1).max(128).optional(),
  }),
  z.strictObject({
    kind: z.literal("register-original"),
    materialId: IdentifierSchema,
    expectedRevision: z.number().int().positive(),
    artifactRef: ContentArtifactRefV1Schema,
    fileName: MaterialOriginalV1Schema.shape.fileName.unwrap(),
  }),
  z.strictObject({
    kind: z.literal("revise-metadata"),
    materialId: IdentifierSchema,
    expectedRevision: z.number().int().positive(),
    metadata: MaterialMetadataInputV1Schema,
  }),
  MaterialPlacementActionV1Schema,
  MaterialParseCorrectionActionV1Schema,
] as const;
export const MaterialCatalogMutationCommandV1Schema = z.strictObject({
  ...materialCommandIdentity,
  action: z.discriminatedUnion("kind", materialCatalogActions),
});
export type MaterialCatalogMutationCommandV1 = z.infer<
  typeof MaterialCatalogMutationCommandV1Schema
>;

/**
 * 工程资料材料维护命令（MAT-R11）：工程域材料的适用放置与解析纠错由本工程项目管理员受理，
 * 与公共库目录维护分属不同对象层级；两条 action 与公共库共用同一形状，载荷字段只声明一次。
 * 工程归属由服务端按路由确定，客户端不自报归属。
 */
export const ProjectMaterialMaintenanceCommandV1Schema = z.strictObject({
  ...materialCommandIdentity,
  action: z.discriminatedUnion("kind", [
    MaterialPlacementActionV1Schema,
    MaterialParseCorrectionActionV1Schema,
  ]),
});
export type ProjectMaterialMaintenanceCommandV1 = z.infer<
  typeof ProjectMaterialMaintenanceCommandV1Schema
>;

export const MaterialCommandV1Schema = z.strictObject({
  ...materialCommandIdentity,
  action: z.discriminatedUnion("kind", [
    ...materialCatalogActions,
    z.strictObject({
      kind: z.literal("publish"),
      reason: z.string().trim().min(1).max(4000),
      materialId: IdentifierSchema,
      expectedRevision: z.number().int().positive(),
      originalRef: MaterialOriginalRefV1Schema,
      parseResultRef: MaterialParseResultRefV1Schema,
      visibility: MaterialVisibilityV1Schema,
    }),
    z.strictObject({
      kind: z.literal("withdraw"),
      materialId: IdentifierSchema,
      expectedRevision: z.number().int().positive(),
      publicationRef: KnowledgeReleaseRefV1Schema,
      reason: z.string().trim().min(1).max(4000),
    }),
    z.strictObject({
      kind: z.literal("share-derived"),
      sourceProjectId: IdentifierSchema,
      sharedText: z
        .string()
        .min(1)
        .refine(
          (value) =>
            value.trim().length > 0 && new TextEncoder().encode(value).byteLength <= 256 * 1024,
        ),
      artifactRef: ContentArtifactRefV1Schema,
      evidence: z.array(EvidenceReferenceV2Schema).min(1).max(128),
      name: z.string().trim().min(1).max(200),
      visibility: MaterialVisibilityV1Schema,
    }),
  ]),
});
export type MaterialCommandV1 = z.infer<typeof MaterialCommandV1Schema>;
