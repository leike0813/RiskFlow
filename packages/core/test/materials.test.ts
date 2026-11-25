import { describe, expect, it } from "vitest";
import {
  MaterialReaderV1,
  MaterialCatalogReaderV1,
  MaterialError,
  MaterialPublicationServiceV1,
  MaterialDerivedSharingServiceV1,
  ProjectMaterialAdoptionServiceV1,
  type MaterialReadStoreV1,
  type MaterialPublicationCommandV1,
  type MaterialPublicationLookupV1,
  type ProjectMaterialAdoptionStoreV1,
} from "../src/materials/index.js";
import type {
  AuthorizationDecisionV1,
  LocalIdentityAccessV1,
  MaterialAccessDecisionV1,
  MaterialAuthorizationPortV1,
  MaterialBusinessActionAuthorizationInputV1,
} from "../src/access/index.js";
import type { AtomicCommitReceiptV1 } from "../src/persistence/index.js";
import type {
  MaterialItemV1,
  MaterialPackageApprovalV1,
  MaterialOriginalV1,
  MaterialParseResultV1,
  MaterialPublicationV1,
  ProjectMaterialAdoptionCommandV1,
  ProjectMaterialAdoptionV1,
} from "@riskflow/contracts/materials";
import type { KnowledgeReleaseRefV1, SpatialScopeRefV1 } from "@riskflow/contracts/ports";
import { MaterialCommandV1Schema } from "@riskflow/contracts/materials";

describe("工程派生摘要共享入口", () => {
  const command = () =>
    MaterialCommandV1Schema.parse({
      schemaVersion: "1",
      commandId: "shared-summary",
      idempotencyKey: "shared-summary",
      issuedAt: "2030-01-01T00:00:00Z",
      action: {
        kind: "share-derived",
        sourceProjectId: "source-project",
        sharedText: "明确公开的脱敏摘要",
        artifactRef: {
          kind: "content-artifact",
          reference: { entityId: "published-source", versionId: "1" },
        },
        evidence: [
          {
            kind: "manual",
            deliveryRef: {
              kind: "monitoring-delivery",
              reference: { entityId: "observation", versionId: "1" },
            },
            recordKey: "row",
          },
        ],
        name: "公开案例摘要",
        visibility: { kind: "library-shared" },
      },
    });
  it.each(["allowed", "public-denied", "source-denied", "actor-mismatch"] as const)(
    "两类当前资格：%s",
    async (mode) => {
      const received: unknown[] = [];
      const service = new MaterialDerivedSharingServiceV1(
        {
          async executeSharing(input) {
            received.push(input);
            return {
              resultRef: original.originalRef,
              auditEntryId: "shared-audit",
              eventRefs: [],
              replayed: false,
            };
          },
        },
        {
          async authorizeMaterialBusinessAction(input) {
            expect(input.principal).toEqual({ sessionToken: "current-session" });
            expect(input.ownerScope).toEqual({ kind: "system" });
            if (mode === "public-denied") throw new MaterialError("AUTHORIZATION_DENIED");
            return {
              ...decision,
              capability: "material-library.maintain",
              context: {
                ...decision.context,
                grantedCapabilities: ["material-library.maintain"],
              },
            };
          },
          async authorize(input) {
            expect(input.projectId).toBe("source-project");
            expect(input.branch).toBe("knowledge-modeling.submit-revision");
            if (mode === "source-denied") throw new MaterialError("AUTHORIZATION_DENIED");
            const context = {
              ...decision.context,
              projectId: input.projectId,
              actorId: mode === "actor-mismatch" ? "another-actor" : decision.context.actorId,
              grantedCapabilities: ["knowledge-modeling.govern" as const],
            };
            return { context, contextRef: context.authorizationContextRef, redacted: false };
          },
        },
      );
      const parsed = command();
      if (parsed.action.kind !== "share-derived") throw new Error("invalid fixture");
      const result = service.execute({
        sessionToken: "current-session",
        command: { ...parsed, action: parsed.action },
      });
      if (mode === "allowed") {
        await expect(result).resolves.toMatchObject({ resultRef: original.originalRef });
        expect(received).toMatchObject([
          { command: parsed, sourceAuthorization: { projectId: "source-project" } },
        ]);
      } else {
        await expect(result).rejects.toMatchObject({ code: "AUTHORIZATION_DENIED" });
        expect(received).toHaveLength(0);
      }
    },
  );
  it("共享正文按UTF-8字节限制，缺来源工程或超限不进入共享", () => {
    const parsed = command();
    const sharedText = "  人工确认的正文\n";
    expect(
      MaterialCommandV1Schema.parse({
        ...parsed,
        action: { ...parsed.action, sharedText },
      }).action,
    ).toMatchObject({ sharedText });
    expect(
      MaterialCommandV1Schema.safeParse({
        ...parsed,
        action: { ...parsed.action, sharedText: " \n\t" },
      }).success,
    ).toBe(false);
    expect(
      MaterialCommandV1Schema.safeParse({
        ...parsed,
        action: { ...parsed.action, sourceProjectId: "" },
      }).success,
    ).toBe(false);
    expect(
      MaterialCommandV1Schema.safeParse({
        ...parsed,
        action: { ...parsed.action, sharedText: "汉".repeat(90_000) },
      }).success,
    ).toBe(false);
  });
});

const original: MaterialOriginalV1 = {
  originalRef: { kind: "material-original", reference: { entityId: "material", versionId: "1" } },
  materialId: "material",
  ownerScope: { kind: "system" },
  contentHash: "a".repeat(64),
  artifactRef: {
    kind: "content-artifact",
    reference: { entityId: "original-bytes", versionId: `sha256:${"a".repeat(64)}` },
  },
  fileName: "规范.pdf",
  mediaType: "application/pdf",
  byteLength: 12,
  recordedAt: "2030-01-01T00:00:00Z",
};
const parsed = (id: string, sequence: number): MaterialParseResultV1 => ({
  parseResultRef: { kind: "material-parse-result", reference: { entityId: id, versionId: "1" } },
  originalRef: original.originalRef,
  contentHash: original.contentHash,
  parserRef: { entityId: "parser", versionId: "1" },
  policyRef: { entityId: "policy", versionId: "1" },
  requestId: id,
  requestSequence: sequence,
  requestedAt: "2030-01-01T00:00:00Z",
  status: "succeeded",
  completedAt: "2030-01-01T00:01:00Z",
  documentArtifactRef: {
    kind: "content-artifact",
    reference: { entityId: `${id}-body`, versionId: `sha256:${"b".repeat(64)}` },
  },
  jsonLdArtifactRef: {
    kind: "content-artifact",
    reference: { entityId: `${id}-json`, versionId: `sha256:${"c".repeat(64)}` },
  },
  segmentSetRef: { entityId: `${id}-segments`, versionId: "1" },
});
const decision: MaterialAccessDecisionV1 = {
  schemaVersion: "1",
  ownerScope: { kind: "system" },
  capability: "material-library.read",
  materialIds: ["material"],
  artifactRefs: [],
  context: {
    schemaVersion: "1",
    actorId: "reader",
    projectId: "riskflow-system",
    authorizationContextRef: {
      kind: "authorization-context",
      reference: { entityId: "read-access", versionId: "1" },
    },
    grantedCapabilities: ["material-library.read"],
    spatialScopeRefs: [],
    sourceAccessGrantRefs: [],
    authorizationPolicyRef: { entityId: "access-policy", versionId: "test" },
    invocation: { kind: "human" },
    decidedAt: "2030-01-01T00:00:00Z",
  },
};
const request = {
  principal: { actorId: "reader" },
  invocationId: "read-material",
  originalRef: original.originalRef,
};
const store = (
  exact: MaterialParseResultV1 | undefined,
  current: MaterialParseResultV1 | undefined,
): MaterialReadStoreV1 => ({
  readItem: async () => undefined,
  readMetadata: async () => undefined,
  readOriginal: async () => original,
  readParseResult: async () => exact,
  readCurrentParse: async () => current,
});

const projectId = "project-a";
const sessionToken = "governor-session";
const scope: SpatialScopeRefV1 = {
  kind: "spatial-scope",
  reference: { entityId: "station", versionId: "2" },
};
const projectAuthorizationRef = {
  kind: "authorization-context",
  reference: { entityId: "project-governance", versionId: "1" },
} as const;
const publicationRef: KnowledgeReleaseRefV1 = {
  kind: "knowledge-release",
  reference: { entityId: "material-publication", versionId: "3" },
};
const publishedParse = parsed("published-parse", 1);
const standardItem: MaterialItemV1 = {
  materialId: original.materialId,
  ownerScope: { kind: "system" },
  category: "standard",
  revision: 1,
  createdBy: "publisher",
  createdAt: original.recordedAt,
};
const publication: MaterialPublicationV1 = {
  materialId: original.materialId,
  originalRef: original.originalRef,
  parseResultRef: publishedParse.parseResultRef,
  publicationRef,
  approval: {
    kind: "user-confirmed",
    decisionRef: { entityId: "publication-approval", versionId: "1" },
  },
  visibility: { kind: "library-shared" },
  status: "published",
  audit: { actorId: "publisher", action: "publish", recordedAt: original.recordedAt },
};
const allowedProjectDecision: AuthorizationDecisionV1 = {
  context: {
    schemaVersion: "1",
    authorizationContextRef: projectAuthorizationRef,
    actorId: "governor",
    projectId,
    grantedCapabilities: ["knowledge-modeling.govern"],
    spatialScopeRefs: [scope],
    sourceAccessGrantRefs: [],
    authorizationPolicyRef: { entityId: "project-access-policy", versionId: "1" },
    invocation: { kind: "human" },
    decidedAt: "2030-01-01T00:00:00Z",
  },
  contextRef: projectAuthorizationRef,
  redacted: false,
};
const materialDecision: MaterialAccessDecisionV1 = {
  ...decision,
  materialIds: [original.materialId],
  artifactRefs: [
    original.artifactRef,
    publishedParse.documentArtifactRef,
    publishedParse.jsonLdArtifactRef,
  ],
};
const adoptCommand: ProjectMaterialAdoptionCommandV1 = {
  schemaVersion: "1",
  commandId: "adopt-standard",
  idempotencyKey: "adopt-standard-request",
  issuedAt: "2030-01-01T00:00:00Z",
  action: {
    kind: "adopt",
    adoptionId: "adoption-material",
    expectedRevision: 0,
    publicationRef,
    spatialScopeRefs: [scope],
    validFrom: "2030-01-01T00:00:00Z",
  },
};
const withdrawCommand: ProjectMaterialAdoptionCommandV1 = {
  schemaVersion: "1",
  commandId: "withdraw-standard",
  idempotencyKey: "withdraw-standard-request",
  issuedAt: "2030-02-01T00:00:00Z",
  action: {
    kind: "withdraw",
    adoptionId: "adoption-material",
    expectedRevision: 1,
    reason: "工程范围调整",
  },
};
const activeAdoption: ProjectMaterialAdoptionV1 = {
  adoptionId: "adoption-material",
  revision: 1,
  projectId,
  spatialScopeRefs: [scope],
  originalRef: original.originalRef,
  publicationRef,
  status: "active",
  validFrom: "2030-01-01T00:00:00Z",
  audit: {
    actorId: "governor",
    action: "materials.adopt-standard",
    recordedAt: original.recordedAt,
  },
};
const adoptionReceipt: AtomicCommitReceiptV1 = {
  resultRef: {
    kind: "material-adoption",
    reference: { entityId: activeAdoption.adoptionId, versionId: "2" },
  },
  auditEntryId: "adoption-audit",
  eventRefs: [],
  replayed: false,
};

type AdoptionHarnessOptions = {
  readonly publication?: MaterialPublicationV1;
  readonly item?: MaterialItemV1;
  readonly original?: MaterialOriginalV1;
  readonly parseResult?: MaterialParseResultV1;
  readonly adoption?: ProjectMaterialAdoptionV1;
  readonly projectDecision?: AuthorizationDecisionV1;
  readonly materialDecision?: MaterialAccessDecisionV1;
  readonly denyMaterialAccess?: boolean;
};

// 合成端口只验证服务调用边界，不执行真实权限或发布状态迁移。
const adoptionHarness = (options: AdoptionHarnessOptions = {}) => {
  const projectAuthorizations: Parameters<LocalIdentityAccessV1["authorize"]>[0][] = [];
  const materialAuthorizations: MaterialBusinessActionAuthorizationInputV1[] = [];
  const publicationReads: KnowledgeReleaseRefV1[] = [];
  const adoptionReads: { projectId: string; adoptionId: string }[] = [];
  const materialReads: string[] = [];
  const adoptionWrites: Parameters<ProjectMaterialAdoptionStoreV1["executeAdoption"]>[0][] = [];
  const item = options.item ?? standardItem;
  const originalValue = options.original ?? original;
  const parseResult = options.parseResult ?? publishedParse;
  const publicationValue = options.publication ?? publication;
  const projectDecision = options.projectDecision ?? allowedProjectDecision;
  const materialDecisionValue = options.materialDecision ?? materialDecision;

  const adoptionStore: ProjectMaterialAdoptionStoreV1 = {
    readAdoptions: async () => [activeAdoption, { ...activeAdoption, adoptionId: "adoption-next" }],
    readAdoption: async (requestedProjectId, adoptionId) => {
      adoptionReads.push({ projectId: requestedProjectId, adoptionId });
      return options.adoption;
    },
    executeAdoption: async (input) => {
      adoptionWrites.push(input);
      return adoptionReceipt;
    },
  };
  const materials: MaterialReadStoreV1 = {
    readItem: async (materialId) => {
      materialReads.push(`item:${materialId}`);
      return item;
    },
    readMetadata: async () => undefined,
    readOriginal: async () => {
      materialReads.push("original");
      return originalValue;
    },
    readParseResult: async () => {
      materialReads.push("parse-result");
      return parseResult;
    },
    readCurrentParse: async () => undefined,
  };
  const publications: MaterialPublicationLookupV1 = {
    readCurrentPublication: async () => undefined,
    readPublicationForOriginal: async () => undefined,
    readPublication: async (reference) => {
      publicationReads.push(reference);
      return publicationValue;
    },
  };
  const access: Pick<LocalIdentityAccessV1, "authorize"> &
    Pick<MaterialAuthorizationPortV1, "authorizeMaterialBusinessAction"> = {
    authorize: async (request) => {
      projectAuthorizations.push(request);
      return projectDecision;
    },
    authorizeMaterialBusinessAction: async (input) => {
      materialAuthorizations.push(input);
      if (options.denyMaterialAccess === true) throw new MaterialError("AUTHORIZATION_DENIED");
      return materialDecisionValue;
    },
  };
  const service = new ProjectMaterialAdoptionServiceV1(
    adoptionStore,
    materials,
    publications,
    access,
  );

  return {
    service,
    projectAuthorizations,
    materialAuthorizations,
    publicationReads,
    adoptionReads,
    materialReads,
    adoptionWrites,
  };
};

describe("资料精确读取", () => {
  it("采用列表与精确历史读取不借用公共正文权限，游标不能跨工程", async () => {
    const harness = adoptionHarness({ adoption: activeAdoption, denyMaterialAccess: true });
    const request = {
      projectId,
      sessionToken: "current",
      invocationId: "adoption-read",
      requestedAt: original.recordedAt,
      query: { kind: "list" as const, limit: 1 },
    };
    const page = await harness.service.read(request);
    expect(page).toMatchObject({ kind: "adoptions", items: [activeAdoption] });
    if (page.kind !== "adoptions" || !page.nextCursor) throw new Error("missing cursor");
    await expect(
      harness.service.read({
        ...request,
        projectId: "another-project",
        query: { ...request.query, cursor: page.nextCursor },
      }),
    ).rejects.toMatchObject({ code: "BUSINESS_BLOCKED" });
    expect(
      await harness.service.read({
        ...request,
        query: { kind: "adoption", adoptionId: activeAdoption.adoptionId, revision: 1 },
      }),
    ).toMatchObject({ kind: "adoption", adoption: activeAdoption });
    expect(harness.materialAuthorizations).toHaveLength(0);
  });
  it("目录逐项隐藏无权资料并保留后续游标，技术故障不冒充空目录", async () => {
    const item = (materialId: string) => ({
      item: {
        materialId,
        ownerScope: { kind: "system" as const },
        category: "standard" as const,
        revision: 1,
        createdBy: "owner",
        createdAt: original.recordedAt,
      },
      metadata: {
        materialId,
        revision: 1,
        name: materialId,
        audit: { actorId: "owner", action: "create", recordedAt: original.recordedAt },
      },
    });
    const page = { items: [item("visible"), item("restricted")], nextCursor: "next-page" };
    const request = {
      principal: { actorId: "reader" },
      ownerScope: { kind: "system" as const },
      invocationId: "catalog-read",
      query: { limit: 2 },
    };
    const reader = new MaterialCatalogReaderV1(
      { readCatalogCandidates: async () => page },
      {
        authorizeMaterialBusinessAction: async (input) => {
          if (input.materialIds.includes("restricted"))
            throw new MaterialError("AUTHORIZATION_DENIED");
          return decision;
        },
      },
    );
    expect(await reader.read(request)).toEqual({
      items: [item("visible")],
      nextCursor: "next-page",
    });
    const failed = new MaterialCatalogReaderV1(
      { readCatalogCandidates: async () => page },
      {
        authorizeMaterialBusinessAction: async (input) => {
          if (input.materialIds.length > 0) throw new Error("database-unavailable");
          return decision;
        },
      },
    );
    await expect(failed.read(request)).rejects.toThrow("database-unavailable");
  });

  it("历史请求保留实际解析，当前阅读可以采用较新的成功成果", async () => {
    const old = parsed("old-parse", 1);
    const latest = parsed("new-parse", 2);
    const reader = new MaterialReaderV1(store(old, latest), {
      authorizeMaterialBusinessAction: async () => decision,
    });
    expect(
      (await reader.read({ ...request, parseResultRef: old.parseResultRef })).parseResult,
    ).toEqual(old);
    expect((await reader.read(request)).parseResult).toEqual(latest);
  });

  it.each(["hash", "original", "missing"])("拒绝不匹配的精确解析：%s", async (mismatch) => {
    const parse = parsed("parse", 1);
    const invalid =
      mismatch === "missing"
        ? undefined
        : mismatch === "hash"
          ? { ...parse, contentHash: "d".repeat(64) }
          : {
              ...parse,
              originalRef: {
                ...original.originalRef,
                reference: { entityId: "other", versionId: "1" },
              },
            };
    const reader = new MaterialReaderV1(store(invalid, parsed("new-parse", 2)), {
      authorizeMaterialBusinessAction: async () => decision,
    });
    await expect(
      reader.read({ ...request, parseResultRef: parse.parseResultRef }),
    ).rejects.toMatchObject({ code: "BUSINESS_BLOCKED" });
  });

  it("尚无成功解析时原件仍可读取，当前撤权拒绝资料读取", async () => {
    const reader = new MaterialReaderV1(store(undefined, undefined), {
      authorizeMaterialBusinessAction: async () => decision,
    });
    expect((await reader.read(request)).original).toEqual(original);
    const denied = new MaterialReaderV1(store(undefined, undefined), {
      authorizeMaterialBusinessAction: async () => {
        throw new Error("AUTHORIZATION_DENIED");
      },
    });
    await expect(denied.read(request)).rejects.toThrow("AUTHORIZATION_DENIED");
  });
});

describe("公共资料预置发布", () => {
  it("预置入口只接受发布", async () => {
    const unexpected = async (): Promise<never> => {
      throw new Error("unexpected material publication side effect");
    };
    const publisher = new MaterialPublicationServiceV1(
      { executePublication: unexpected, executePreapprovedPublication: unexpected },
      {
        readItem: unexpected,
        readMetadata: unexpected,
        readOriginal: unexpected,
        readParseResult: unexpected,
        readCurrentParse: unexpected,
      },
      {
        readCurrentPublication: unexpected,
        readPublicationForOriginal: unexpected,
        readPublication: unexpected,
      },
      { authorizeMaterialBusinessAction: unexpected },
    );
    const command: MaterialPublicationCommandV1 = {
      schemaVersion: "1",
      commandId: "preapproved-withdraw",
      idempotencyKey: "preapproved-withdraw-request",
      issuedAt: original.recordedAt,
      action: {
        kind: "withdraw",
        materialId: original.materialId,
        expectedRevision: 1,
        publicationRef,
        reason: "预置包不能撤回发布",
      },
    };
    const approval: MaterialPackageApprovalV1 = {
      kind: "preapproved-package",
      packageRef: original.artifactRef,
      approvalRecord: "外部批准记录",
      approvedBy: "external-reviewer",
      approvedAt: original.recordedAt,
      registeredBy: "publisher",
    };

    await expect(
      publisher.executePreapproved({ principal: { actorId: "publisher" }, command }, approval),
    ).rejects.toMatchObject({ code: "BUSINESS_BLOCKED" });
  });
});

const rejectedAdoptions = [
  {
    name: "当前工程提交修订授权被拒",
    overrides: { projectDecision: { ...allowedProjectDecision, redacted: true } },
    code: "AUTHORIZATION_DENIED",
  },
  {
    name: "公共发布已撤回",
    overrides: { publication: { ...publication, status: "withdrawn" } },
    code: "BUSINESS_BLOCKED",
  },
  {
    name: "公共资料不是规范",
    overrides: { item: { ...standardItem, category: "reference" } },
    code: "BUSINESS_BLOCKED",
  },
  {
    name: "解析成果与原件不匹配",
    overrides: {
      parseResult: {
        ...publishedParse,
        originalRef: {
          kind: "material-original",
          reference: { entityId: "other-material", versionId: "1" },
        },
      },
    },
    code: "BUSINESS_BLOCKED",
  },
] satisfies readonly {
  name: string;
  overrides: AdoptionHarnessOptions;
  code: ConstructorParameters<typeof MaterialError>[0];
}[];

describe("工程资料采用", () => {
  it("复验当前工程提交修订并请求精确公共工件读取", async () => {
    const harness = adoptionHarness();

    expect(await harness.service.execute({ projectId, sessionToken, command: adoptCommand })).toBe(
      adoptionReceipt,
    );
    expect(harness.projectAuthorizations).toEqual([
      {
        invocation: { kind: "human-session", sessionToken },
        projectId,
        branch: "knowledge-modeling.submit-revision",
        invocationId: adoptCommand.commandId,
        requestedAt: adoptCommand.issuedAt,
        requestedSpatialScopeRefs: [scope],
        requestedSourceVersionRefs: [],
      },
    ]);
    expect(harness.publicationReads).toEqual([publicationRef]);
    expect(harness.materialReads).toEqual([
      `item:${original.materialId}`,
      "original",
      "parse-result",
    ]);
    expect(harness.materialAuthorizations).toHaveLength(1);
    expect(harness.materialAuthorizations[0]).toMatchObject({
      principal: { sessionToken },
      ownerScope: { kind: "system" },
      capability: "material-library.read",
      materialIds: [original.materialId],
      invocationId: `${adoptCommand.commandId}:standard`,
    });
    expect(harness.materialAuthorizations[0]?.requestedArtifactRefs).toEqual([
      original.artifactRef,
      publishedParse.documentArtifactRef,
      publishedParse.jsonLdArtifactRef,
    ]);
    expect(harness.adoptionWrites).toEqual([
      {
        projectId,
        command: adoptCommand,
        authorization: allowedProjectDecision.context,
        materialAccess: materialDecision,
      },
    ]);
  });

  it.each(rejectedAdoptions)("$name时拒绝采用且不写入", async ({ overrides, code }) => {
    const harness = adoptionHarness(overrides);

    await expect(
      harness.service.execute({ projectId, sessionToken, command: adoptCommand }),
    ).rejects.toMatchObject({ code });
    expect(harness.adoptionWrites).toEqual([]);
  });

  it("指定范围读取被拒不能由工程治理或公共维护替代", async () => {
    const publicMaintainer: AuthorizationDecisionV1 = {
      ...allowedProjectDecision,
      context: {
        ...allowedProjectDecision.context,
        grantedCapabilities: ["knowledge-modeling.govern", "material-library.maintain"],
      },
    };
    const harness = adoptionHarness({
      projectDecision: publicMaintainer,
      publication: {
        ...publication,
        visibility: { kind: "specified", accountIds: ["another-account"] },
      },
      denyMaterialAccess: true,
    });

    await expect(
      harness.service.execute({ projectId, sessionToken, command: adoptCommand }),
    ).rejects.toMatchObject({ code: "AUTHORIZATION_DENIED" });
    expect(harness.materialAuthorizations[0]).toMatchObject({
      capability: "material-library.read",
      materialIds: [original.materialId],
    });
    expect(harness.adoptionWrites).toEqual([]);
  });

  it("撤回既有采用只复验工程治理，失去公共读取后仍可执行", async () => {
    const harness = adoptionHarness({ adoption: activeAdoption, denyMaterialAccess: true });

    expect(
      await harness.service.execute({ projectId, sessionToken, command: withdrawCommand }),
    ).toBe(adoptionReceipt);
    expect(harness.projectAuthorizations).toEqual([
      {
        invocation: { kind: "human-session", sessionToken },
        projectId,
        branch: "knowledge-modeling.submit-revision",
        invocationId: withdrawCommand.commandId,
        requestedAt: withdrawCommand.issuedAt,
        requestedSpatialScopeRefs: [scope],
        requestedSourceVersionRefs: [],
      },
    ]);
    expect(harness.adoptionReads).toEqual([{ projectId, adoptionId: activeAdoption.adoptionId }]);
    expect(harness.publicationReads).toEqual([]);
    expect(harness.materialReads).toEqual([]);
    expect(harness.materialAuthorizations).toEqual([]);
    expect(harness.adoptionWrites).toEqual([
      {
        projectId,
        command: withdrawCommand,
        authorization: allowedProjectDecision.context,
      },
    ]);
  });
});
