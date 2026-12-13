import {
  ContentArtifactRefV1Schema,
  KnowledgeReleaseRefV1Schema,
  StructuredDocumentConversionCommandV1Schema,
  StructuredDocumentConversionRecordV1Schema,
  type SpatialScopeRefV1,
} from "@riskflow/contracts/ports";
import type { PersistedEvidenceReference } from "@riskflow/contracts/common";
import {
  MaterialCatalogMutationCommandV1Schema,
  MaterialCommandV1Schema,
  ProjectMaterialAdoptionCommandV1Schema,
} from "@riskflow/contracts/materials";
import { RuleCompilationManifestV1Schema } from "@riskflow/contracts/project-rules";
import { ArtifactPutCommandV1Schema } from "@riskflow/core/artifacts";
import type { AssessmentConfigurationGovernancePolicyV1 } from "@riskflow/core/assessment-config";
import { SourceDeliveryMetadataEnvelopeV1Schema } from "@riskflow/core/engineering-data/context-source";
import {
  MaterialCatalogServiceV1,
  MaterialPublicationServiceV1,
  MaterialReaderV1,
} from "@riskflow/core/materials";
import { makeAssessmentConfigurationFixtureSet } from "../../../core/test/assessment-config/fixture.js";
import { createPostgresLocalIdentityAccess } from "../../src/auth/index.js";
import { createPostgresWorkflowAdapter } from "../../src/workflow/postgres-workflow-adapter.js";
import { PostgresProjectRuleStoreV1 } from "../../src/project-rules/index.js";
import { PostgresKnowledgeGovernanceAdapter } from "../../src/knowledge-governance/index.js";
import { PostgresMaterialPublicationReaderV1 } from "../../src/knowledge-governance/postgres-knowledge-governance-read.js";
import {
  PostgresMaterialCatalogWriterV1,
  PostgresMaterialPublicationWriterV1,
  PostgresMaterialStoreV1,
  PostgresProjectMaterialAdoptionStoreV1,
} from "../../src/materials/index.js";
import { SYSTEM_NAMESPACE } from "../../src/postgres/transaction-unit.js";
import { PostgresReviewAuditAdapter } from "../../src/review-audit/index.js";
import {
  PostgresScoringRulesAdapter,
  type PostgresScoringRulesAdapterOptionsV1,
} from "../../src/scoring-rules/index.js";
import { CLEANING_TEST_TIMESTAMP } from "../engineering-data/cleaning/fixture.js";
import { startScoringRulesFixture } from "../scoring-rules/fixture.js";

/** 合成业务输入，工件/权限/事务全部使用实际PostgreSQL与C04。 */
export const startProjectRuleFixture = async () => {
  const scoringFixture = await startScoringRulesFixture();
  const fixture = scoringFixture.cleaning;
  /** 工程事实是合成 CSV 经现有 C15/C12 成功解析；不调用模型或 MinerU。 */
  const world = await fixture.createWorld({
    suffix: "rule-session",
    documents: [
      {
        inputKind: "csv",
        mediaType: "text/csv",
        content: new TextEncoder().encode("item,value\nsynthetic-fact,1\n"),
      },
    ],
    monitoring: false,
  });
  let currentTime = CLEANING_TEST_TIMESTAMP;
  const now = () => new Date(currentTime);
  const configuration = makeAssessmentConfigurationFixtureSet({
    projectId: world.projectId,
    projectRevisionRef: world.projectRevisionRef,
    configurationSetRef: { entityId: `${world.projectId}:scoring-configuration`, versionId: "1" },
  });
  scoringFixture.setActiveWorld(world);
  await scoringFixture.publishConfigurationSet({
    projectId: world.projectId,
    documents: configuration.documents,
  });
  const indicatorIds = (
    configuration.documents["indicator-system"] as unknown as {
      readonly content: { readonly indicators: readonly { readonly indicatorId: string }[] };
    }
  ).content.indicators.map((indicator) => indicator.indicatorId);
  const workflow = createPostgresWorkflowAdapter({
    db: fixture.runtime.db,
    transactionUnit: fixture.transactionUnit,
    artifactStore: fixture.artifactStore,
    authorization: fixture.access,
    now,
  });
  const materialStore = new PostgresMaterialStoreV1(fixture.runtime.db);
  const materialPublications = new PostgresMaterialPublicationReaderV1(fixture.runtime.db, now);
  const materialAccess = createPostgresLocalIdentityAccess({
    ...fixture.postgres.app,
    hmacKey: new Uint8Array(32).fill(8),
    keyVersion: "project-rule-material-fixture",
    now,
    materialAccessTargetReader: (ids, refs) =>
      materialStore.readAccessTargets(ids, refs, materialPublications, (projectId, ref) =>
        fixture.artifactRegistry.readManifest(projectId, ref),
      ),
  });
  const administrator = await fixture.access.login({
    kind: "login",
    loginAttemptId: "project-rule-material-admin-login",
    loginName: "c15-admin",
    password: "c15-admin-password-changed",
  });
  const grant = await fixture.access.systemAdministration.execute({
    schemaVersion: "1",
    commandId: "project-rule-material-grant",
    idempotencyKey: "project-rule-material-grant",
    issuedAt: now().toISOString(),
    sessionToken: administrator.sessionToken,
    payload: {
      kind: "revise-material-library-grant",
      expectedVersion: "none",
      accountId: world.uploaderId,
      canMaintain: true,
    },
  });
  if (grant.kind !== "succeeded")
    throw new Error("project-rule fixture could not grant public material maintenance");
  const materialReader = new MaterialReaderV1(materialStore, materialAccess);
  const materialCatalog = new MaterialCatalogServiceV1(
    new PostgresMaterialCatalogWriterV1({
      transactions: fixture.transactionUnit,
      artifacts: fixture.artifactRegistry,
      access: materialAccess,
      now,
    }),
    materialAccess,
  );
  const materialAdoptions = new PostgresProjectMaterialAdoptionStoreV1({
    db: fixture.runtime.db,
    transactions: fixture.transactionUnit,
    access: materialAccess,
    publications: materialPublications,
    now,
  });
  const rootScope = await fixture.postgres.adminPool.query<{
    scope_id: string;
    revision_id: string;
  }>(
    `SELECT scope.scope_id, scope.current_revision_id AS revision_id
     FROM business.access_spatial_scopes scope
     JOIN business.access_projects project ON project.root_scope_id = scope.scope_id
     WHERE project.project_id = $1`,
    [world.projectId],
  );
  if (rootScope.rows.length !== 1)
    throw new Error("project-rule fixture C06 root scope is missing");
  const parentScopeRef: SpatialScopeRefV1 = {
    kind: "spatial-scope",
    reference: {
      entityId: rootScope.rows[0]!.scope_id,
      versionId: rootScope.rows[0]!.revision_id,
    },
  };
  const uploaderSession = await fixture.access.login({
    kind: "login",
    loginAttemptId: "project-rule-space-login",
    loginName: "c15-uploader",
    password: "c15-uploader-password-changed",
  });
  const authorizeScopes = async (
    invocationId: string,
    spatialScopeRefs: readonly SpatialScopeRefV1[],
  ) =>
    (
      await fixture.access.authorize({
        invocation: { kind: "human-session", sessionToken: uploaderSession.sessionToken },
        invocationId,
        projectId: world.projectId,
        branch: "engineering-data.register-source-delivery",
        requestedSpatialScopeRefs: [...spatialScopeRefs],
        requestedSourceVersionRefs: [],
      })
    ).context;
  const registerSpace = async (scopeId: string): Promise<SpatialScopeRefV1> => {
    const manager = await world.authorizeBranch(
      `${scopeId}:manager`,
      "engineering-data.register-source-delivery",
      [],
    );
    await fixture.access.administerProject({
      kind: "create-spatial-scope",
      projectId: world.projectId,
      commandId: `${scopeId}:access`,
      idempotencyKey: `${scopeId}:access`,
      expectedVersion: "none",
      authorizationContextRef: manager.authorizationContextRef,
      scopeId,
      parentScopeRef,
    });
    const accessScope = await fixture.postgres.adminPool.query<{ revision_id: string }>(
      `SELECT current_revision_id AS revision_id FROM business.access_spatial_scopes
       WHERE project_id = $1 AND scope_id = $2`,
      [world.projectId, scopeId],
    );
    if (accessScope.rows.length !== 1) throw new Error(`C06 scope ${scopeId} is missing`);
    const accessRef: SpatialScopeRefV1 = {
      kind: "spatial-scope",
      reference: { entityId: scopeId, versionId: accessScope.rows[0]!.revision_id },
    };
    const result = await fixture.registry.reviseContext({
      commandId: `${scopeId}:business`,
      idempotencyKey: `${scopeId}:business`,
      projectId: world.projectId,
      actorId: world.uploaderId,
      issuedAt: now().toISOString(),
      authorization: await authorizeScopes(`${scopeId}:business`, [accessRef]),
      kind: "spatial",
      spatialScopeRef: {
        kind: "spatial-scope",
        reference: { entityId: scopeId, versionId: "1" },
      },
      projectRevisionRef: world.projectRevisionRef,
      expectedVersion: "none",
      name: `project-rule ${scopeId}`,
      worksiteLocation: `worksite ${scopeId}`,
      applicabilityOverrides: {},
      status: "active",
      effectivePeriod: { validFrom: now().toISOString() },
    });
    if (result.kind !== "succeeded" || result.result.kind !== "spatial-revision")
      throw new Error(`C11 scope ${scopeId} failed`);
    return result.result.revision.spatialScopeRef;
  };
  const spaces = {
    A: await registerSpace("project-rule-space-a"),
    B: await registerSpace("project-rule-space-b"),
    C: await registerSpace("project-rule-space-c"),
  };
  const review = new PostgresReviewAuditAdapter({
    db: fixture.runtime.db,
    transactionUnit: fixture.transactionUnit,
    access: fixture.access,
    materialAccess,
    now,
  });
  const governanceHolder: { current?: PostgresKnowledgeGovernanceAdapter } = {};
  const scoringHolder: { current?: PostgresScoringRulesAdapter } = {};
  const store = new PostgresProjectRuleStoreV1({
    db: fixture.runtime.db,
    transactionUnit: fixture.transactionUnit,
    artifacts: fixture.artifactStore,
    artifactReferences: fixture.artifactRegistry,
    access: fixture.access,
    tasks: fixture.agentTaskAdapter,
    runs: workflow.registrationStore,
    now,
    governance: {
      readProjectRulePublications: (input) =>
        governanceHolder.current!.readProjectRulePublications(input),
      readCompilationPublicationBase: (input) =>
        governanceHolder.current!.readCompilationPublicationBase(input),
      appendConfirmedProjectRevision: (context, input) =>
        governanceHolder.current!.appendConfirmedProjectRevision(context, input),
    },
    scoring: {
      readScoringBaseline: (input) => scoringHolder.current!.readScoringBaseline(input),
      readScoringMember: (input) => scoringHolder.current!.readScoringMember(input),
    },
    materials: {
      reader: materialReader,
      catalog: materialStore,
      adoptions: materialAdoptions,
      publications: materialPublications,
    },
  });
  const scoring = new PostgresScoringRulesAdapter({
    db: fixture.runtime.db,
    transactionUnit: fixture.transactionUnit,
    artifactStore: fixture.artifactStore,
    artifactReferenceGuard: fixture.artifactRegistry,
    access: fixture.access,
    taskStore: fixture.agentTaskAdapter,
    dataCleaning: fixture.store,
    configuration: {
      readPublishedConfigurationMember: (input) =>
        scoringFixture.configuration.readPublishedConfigurationMember(input),
      resolveConfigurationSet: (request) =>
        scoringFixture.configuration.resolveConfigurationSet(request),
    },
    governedReleases: {
      resolveGovernedReleases: (input) => governanceHolder.current!.resolveGovernedReleases(input),
    },
    preparationSnapshot: {
      readAssessmentPreparationSnapshot: async () => {
        throw new Error("project-rule fixture does not start C19 authoring");
      },
    },
    submitRevision: {
      submitRevision: async () => {
        throw new Error("project-rule fixture publishes through C03 confirmation");
      },
    },
    startAgentTask: async () => {
      throw new Error("project-rule fixture does not start C19 authoring");
    },
    authorizeConfigurationRead: (input) => world.authorizeBranch(input.invocationId, input.branch),
    compilationRevisions: {
      assertScoringCandidate: (input) => store.assertScoringCandidate(input),
    },
    policy: scoringFixture.policy,
    now,
  } as PostgresScoringRulesAdapterOptionsV1);
  scoringHolder.current = scoring;
  const governance = new PostgresKnowledgeGovernanceAdapter({
    db: fixture.runtime.db,
    transactionUnit: fixture.transactionUnit,
    access: fixture.access,
    reviewAudit: review,
    materialAccess,
    projectRuleReview: review,
    assessmentConfigurationPolicy:
      scoringFixture.configuration as unknown as AssessmentConfigurationGovernancePolicyV1,
    scoringRulesPolicy: scoring,
    now,
  });
  governanceHolder.current = governance;
  const systemActorId = "c15-admin-account";
  const standardMaterialId = "project-rule-adopted-standard";
  const standardParseId = "project-rule-adopted-standard-parse";
  const adoptionId = "project-rule-adopted-standard-adoption";
  const authorizeMaterial = (
    scope: { kind: "system" } | { kind: "project"; projectId: string },
    actorId: string,
    action: "read-source-content-and-originals" | "manage-system",
    materialIds: readonly string[],
    invocationId: string,
    requestedArtifactRefs: readonly import("@riskflow/contracts/ports").ContentArtifactRefV1[] = [],
  ) =>
    materialAccess.authorizeMaterialBusinessAction({
      principal: { actorId },
      ownerScope: scope,
      action,
      materialIds,
      requestedArtifactRefs,
      invocationId,
    });
  const executeCatalog = (
    scope: { kind: "system" } | { kind: "project"; projectId: string },
    actorId: string,
    command: import("@riskflow/contracts/materials").MaterialCatalogMutationCommandV1,
  ) => materialCatalog.execute({ principal: { actorId }, ownerScope: scope, command });
  const namespaceOf = (scope: { kind: "system" } | { kind: "project"; projectId: string }) =>
    scope.kind === "system" ? SYSTEM_NAMESPACE : scope.projectId;
  const putMaterialArtifact = async (input: {
    scope: { kind: "system" } | { kind: "project"; projectId: string };
    actorId: string;
    materialId: string;
    artifactId: string;
    purposeCode: string;
    mediaType: string;
    content: Uint8Array;
    parentArtifactRefs?: readonly import("@riskflow/contracts/ports").ContentArtifactRefV1[];
    evidenceReferences?: readonly PersistedEvidenceReference[];
  }) => {
    const access = await authorizeMaterial(
      input.scope,
      input.actorId,
      "manage-system",
      [input.materialId],
      `${input.artifactId}:access`,
    );
    const stored = await fixture.artifactStore.put(
      ArtifactPutCommandV1Schema.parse({
        schemaVersion: "1",
        commandId: `${input.artifactId}:put`,
        idempotencyKey: `${input.artifactId}:put`,
        projectId: namespaceOf(input.scope),
        actorId: input.actorId,
        issuedAt: now().toISOString(),
        authorization: access.context,
        requiredAction: "manage-system",
        materialAccessDecisions: [access],
        artifactId: input.artifactId,
        artifactKind: "content",
        purposeCode: input.purposeCode,
        mediaType: input.mediaType,
        parentArtifactRefs: [...(input.parentArtifactRefs ?? [])],
        evidenceReferences: [...(input.evidenceReferences ?? [])],
        additionalSpatialScopeRefs: [],
        additionalSourceAccessGrantRefs: [],
      }),
      (async function* () {
        yield input.content;
      })(),
    );
    return {
      artifactRef: ContentArtifactRefV1Schema.parse(stored.artifactRef),
      manifest: stored.manifest,
      access,
    };
  };

  const registerProjectSourceDelivery = async (
    id: string,
    sourceCategory: string,
  ): Promise<string> => {
    const deliveryAuthorization = await authorizeScopes(id, [world.spatialScopeRef]);
    const sourceBytes = new TextEncoder().encode(`item,value\n${id},1\n`);
    const putDeliveryArtifact = async (
      artifactId: string,
      purposeCode: string,
      mediaType: string,
      content: Uint8Array,
    ) => {
      const stored = await fixture.artifactStore.put(
        ArtifactPutCommandV1Schema.parse({
          schemaVersion: "1",
          commandId: `${artifactId}:put`,
          idempotencyKey: `${artifactId}:put`,
          projectId: world.projectId,
          actorId: world.uploaderId,
          issuedAt: now().toISOString(),
          authorization: deliveryAuthorization,
          requiredAction: "register-source-and-monitoring",
          artifactId,
          artifactKind: "content",
          purposeCode,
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
      return ContentArtifactRefV1Schema.parse(stored.artifactRef);
    };
    const sourceArtifactRef = await putDeliveryArtifact(
      `${id}:source`,
      "engineering-data.register-source-delivery",
      "text/csv",
      sourceBytes,
    );
    const metadata = SourceDeliveryMetadataEnvelopeV1Schema.parse({
      schemaVersion: "1",
      projectRevisionRef: world.projectRevisionRef,
      spatialScopeRefs: [world.spatialScopeRef],
      registeredByAccountId: world.uploaderId,
      sourceItemId: id,
      sourceItemName: id,
      sourceCategory,
      sourceMetadata: {
        documentType: sourceCategory,
        formedAt: now().toISOString(),
        sourceOrganization: "owner",
      },
      descriptor: { kind: "file-upload", contentFingerprint: id, originalFileName: `${id}.csv` },
      applicabilityMetadataSnapshotRef: world.applicabilitySnapshotRef,
    });
    const metadataArtifactRef = await putDeliveryArtifact(
      `${id}:metadata`,
      "engineering-data.register-source-delivery",
      "application/json",
      new TextEncoder().encode(JSON.stringify(metadata)),
    );
    const delivery = await fixture.registry.apply({
      commandId: id,
      idempotencyKey: id,
      projectId: world.projectId,
      actorId: world.uploaderId,
      issuedAt: now().toISOString(),
      authorization: deliveryAuthorization,
      kind: "register-source-delivery",
      payload: {
        sourceConnectionRef: { entityId: "file-upload", versionId: "1" },
        deliveryKey: id,
        sourceArtifactRef,
        metadataArtifactRef,
        occurredAt: now().toISOString(),
      },
    });
    if (delivery.kind !== "succeeded" || delivery.result.kind !== "register-source-delivery")
      throw new Error(`project-rule source registration failed: ${JSON.stringify(delivery)}`);
    return id;
  };

  await executeCatalog(
    { kind: "system" },
    systemActorId,
    MaterialCatalogMutationCommandV1Schema.parse({
      schemaVersion: "1",
      commandId: "project-rule-standard:create",
      idempotencyKey: "project-rule-standard:create",
      issuedAt: now().toISOString(),
      action: {
        kind: "create-material",
        materialId: standardMaterialId,
        category: "standard",
        fileName: "project-rule-standard.csv",
      },
    }),
  );
  const originalBytes = new TextEncoder().encode("clause,requirement\nA,合成公共标准条款\n");
  const standardOriginalArtifact = await putMaterialArtifact({
    scope: { kind: "system" },
    actorId: systemActorId,
    materialId: standardMaterialId,
    artifactId: "project-rule-standard-original",
    purposeCode: "engineering-data.register-source-delivery",
    mediaType: "text/csv",
    content: originalBytes,
  });
  await executeCatalog(
    { kind: "system" },
    systemActorId,
    MaterialCatalogMutationCommandV1Schema.parse({
      schemaVersion: "1",
      commandId: "project-rule-standard:original",
      idempotencyKey: "project-rule-standard:original",
      issuedAt: now().toISOString(),
      action: {
        kind: "register-original",
        materialId: standardMaterialId,
        expectedRevision: 1,
        artifactRef: standardOriginalArtifact.artifactRef,
        fileName: "project-rule-standard.csv",
      },
    }),
  );
  const standardOriginalRef = {
    kind: "material-original" as const,
    reference: {
      entityId: standardMaterialId,
      versionId: `sha256:${standardOriginalArtifact.manifest.content.hash.value}`,
    },
  };
  const standardEvidence = {
    kind: "file" as const,
    originalRef: standardOriginalRef,
    parseResultRef: {
      kind: "material-parse-result" as const,
      reference: { entityId: standardParseId, versionId: "1" },
    },
    locator: {
      sourceSegmentId: "synthetic-standard-segment",
      location: { kind: "document" as const, pageNumber: 1, headingPath: ["A"] },
    },
  };
  const standardParsedContent = new TextEncoder().encode(
    JSON.stringify({
      schemaVersion: "1",
      segments: [
        {
          sourceSegmentId: "synthetic-standard-segment",
          text: "A 合成公共标准条款",
        },
      ],
    }),
  );
  const standardParsedArtifact = await putMaterialArtifact({
    scope: { kind: "system" },
    actorId: systemActorId,
    materialId: standardMaterialId,
    artifactId: "project-rule-standard-parsed",
    purposeCode: "source-parsed-document",
    mediaType: "application/json",
    content: standardParsedContent,
    parentArtifactRefs: [standardOriginalArtifact.artifactRef],
    evidenceReferences: [standardEvidence],
  });
  const standardSourceVersionRef = {
    kind: "source-version" as const,
    reference: { entityId: "project-rule-standard-source", versionId: "1" },
  };
  const standardSourceEnvelope = SourceDeliveryMetadataEnvelopeV1Schema.parse({
    schemaVersion: "1",
    projectRevisionRef: world.projectRevisionRef,
    spatialScopeRefs: [world.spatialScopeRef],
    registeredByAccountId: systemActorId,
    sourceItemId: standardMaterialId,
    sourceItemName: "合成公共标准",
    sourceCategory: "technical-reference",
    sourceMetadata: { documentType: "technical-reference", formedAt: now().toISOString() },
    descriptor: {
      kind: "file-upload",
      contentFingerprint: "project-rule-standard",
      originalFileName: "project-rule-standard.csv",
    },
    applicabilityMetadataSnapshotRef: world.applicabilitySnapshotRef,
  });
  const parseAuthorization = {
    ...standardOriginalArtifact.access.context,
    grantedActions: [
      ...standardOriginalArtifact.access.context.grantedActions,
      "register-source-and-monitoring" as const,
    ],
  };
  const conversionCommand = StructuredDocumentConversionCommandV1Schema.parse({
    schemaVersion: "1",
    conversionId: standardParseId,
    idempotencyKey: standardParseId,
    runId: "project-rule-standard-parse-run",
    threadId: "project-rule-standard-parse-thread",
    issuedAt: now().toISOString(),
    deadlineAt: new Date(Date.parse(now().toISOString()) + 3_600_000).toISOString(),
    projectId: SYSTEM_NAMESPACE,
    actorId: systemActorId,
    authorization: parseAuthorization,
    sourceVersionRef: standardSourceVersionRef,
    sourceArtifactRef: standardOriginalArtifact.artifactRef,
    mediaType: "text/csv",
    input: { kind: "csv" },
    conversionPolicyRef: { entityId: "synthetic-project-rule-parser-policy", versionId: "1" },
    qualityPolicyRef: { entityId: "synthetic-project-rule-parser-quality", versionId: "1" },
    converterDeploymentRef: {
      entityId: "synthetic-project-rule-parser",
      versionId: "1",
    },
  });
  const parseRecord = StructuredDocumentConversionRecordV1Schema.parse({
    schemaVersion: "1",
    conversionRef: {
      kind: "structured-document-conversion",
      reference: { entityId: standardParseId, versionId: "1" },
    },
    projectId: SYSTEM_NAMESPACE,
    sourceVersionRef: standardSourceVersionRef,
    sourceArtifactRef: standardOriginalArtifact.artifactRef,
    input: { kind: "csv" },
    mediaType: "text/csv",
    conversionPolicyRef: conversionCommand.conversionPolicyRef,
    qualityPolicyRef: conversionCommand.qualityPolicyRef,
    converterDeploymentRef: conversionCommand.converterDeploymentRef,
    status: "succeeded",
    statistics: {
      inputBytes: originalBytes.byteLength,
      outputBytes: standardParsedContent.byteLength,
      textBlockCount: 1,
      sourceSegmentCount: 1,
      pageCount: 0,
      tableCount: 0,
      cellCount: 0,
      durationMs: 0,
    },
    jsonLdArtifactRef: standardParsedArtifact.artifactRef,
    sourceSegmentSetRef: {
      kind: "source-segment-set",
      reference: { entityId: "project-rule-standard-segments", versionId: "1" },
    },
    authorizationPolicyRef: parseAuthorization.authorizationPolicyRef,
    commandId: `${standardParseId}:command`,
    idempotencyKey: standardParseId,
    runId: conversionCommand.runId,
    threadId: conversionCommand.threadId,
    actorId: systemActorId,
    startedAt: now().toISOString(),
    completedAt: now().toISOString(),
    auditTrailRef: {
      kind: "audit-trail",
      reference: { entityId: `${standardParseId}:audit`, versionId: "1" },
    },
  });
  await fixture.transactionUnit.execute(
    {
      projectId: SYSTEM_NAMESPACE,
      commandKind: "project-rule.fixture-material-parse.v1",
      commandId: standardParseId,
      idempotencyKey: standardParseId,
      actorRef: systemActorId,
      authorizationContextRef: standardOriginalArtifact.access.context.authorizationContextRef,
      issuedAt: now().toISOString(),
      payload: JSON.parse(
        JSON.stringify({ materialId: standardMaterialId, parseResultId: standardParseId }),
      ) as import("@riskflow/core/persistence").JsonObject,
    },
    async (context) => {
      const sourceManifest = await fixture.artifactRegistry.assertUsable(context, {
        schemaVersion: "1",
        artifactRef: standardOriginalArtifact.artifactRef,
        projectId: SYSTEM_NAMESPACE,
        purposeCode: "engineering-data.register-source-delivery",
        requiredAction: "manage-system",
        authorization: standardOriginalArtifact.access.context,
        materialAccessDecisions: [standardOriginalArtifact.access],
      });
      await materialStore.registerSourceDelivery(context, {
        projectId: SYSTEM_NAMESPACE,
        sourceVersionRef: standardSourceVersionRef,
        envelope: standardSourceEnvelope,
        sourceManifest,
        actorId: systemActorId,
        recordedAt: now().toISOString(),
      });
      const queued = await materialStore.beginParse(context, conversionCommand);
      const completed = await materialStore.completeParse(context, parseRecord);
      return {
        resultRef: completed.result.parseResultRef,
        audit: {
          auditEntryId: `${standardParseId}:audit`,
          projectId: SYSTEM_NAMESPACE,
          action: "project-rule.fixture-material-parse",
          targetRef: queued.parseResultRef,
          actorRef: systemActorId,
          authorizationContextRef: parseAuthorization.authorizationContextRef,
          version: queued.parseResultRef.reference,
          occurredAt: parseRecord.completedAt,
          recordedAt: parseRecord.completedAt,
          commandId: standardParseId,
          idempotencyKey: standardParseId,
        },
        events: [],
      };
    },
  );
  const standardOriginal = await materialStore.readOriginal(standardOriginalRef);
  const standardParse = await materialStore.readParseResult({
    kind: "material-parse-result",
    reference: { entityId: standardParseId, versionId: "1" },
  });
  if (standardOriginal === undefined || standardParse?.status !== "succeeded")
    throw new Error("project-rule fixture did not register the public standard source");
  const publicationService = new MaterialPublicationServiceV1(
    new PostgresMaterialPublicationWriterV1({
      db: fixture.runtime.db,
      transactions: fixture.transactionUnit,
      artifacts: fixture.artifactStore,
      guard: fixture.artifactRegistry,
      governance,
      access: materialAccess,
      now,
    }),
    materialStore,
    materialPublications,
    materialAccess,
  );
  const standardItemBeforePublication = await materialStore.readItem(standardMaterialId);
  if (standardItemBeforePublication === undefined)
    throw new Error("project-rule fixture public standard item is missing");
  const standardPublication = await publicationService.execute({
    principal: { actorId: systemActorId },
    command: MaterialCommandV1Schema.parse({
      schemaVersion: "1",
      commandId: "project-rule-standard:publish",
      idempotencyKey: "project-rule-standard:publish",
      issuedAt: now().toISOString(),
      action: {
        kind: "publish",
        materialId: standardMaterialId,
        expectedRevision: standardItemBeforePublication.revision,
        originalRef: standardOriginalRef,
        parseResultRef: standardParse.parseResultRef,
        visibility: { kind: "library-shared" },
        reason: "project-rule 来源发布回归",
      },
    }),
  });
  const standardPublicationRef = KnowledgeReleaseRefV1Schema.parse(standardPublication.resultRef);
  const adoptionAuthorization = await world.authorizeBranch(
    "project-rule-standard:adopt",
    "knowledge-modeling.submit-revision",
    [],
  );
  const standardReadAccess = await authorizeMaterial(
    { kind: "system" },
    adoptionAuthorization.actorId,
    "read-source-content-and-originals",
    [standardMaterialId],
    "project-rule-standard:adopt-material",
    [
      standardOriginal.artifactRef,
      standardParse.documentArtifactRef,
      standardParse.jsonLdArtifactRef,
    ],
  );
  const adoption = await materialAdoptions.executeAdoption({
    projectId: world.projectId,
    authorization: adoptionAuthorization,
    materialAccess: standardReadAccess,
    command: ProjectMaterialAdoptionCommandV1Schema.parse({
      schemaVersion: "1",
      commandId: "project-rule-standard:adopt",
      idempotencyKey: "project-rule-standard:adopt",
      issuedAt: now().toISOString(),
      action: {
        kind: "adopt",
        adoptionId,
        expectedRevision: 0,
        publicationRef: standardPublicationRef,
        spatialScopeRefs: [world.spatialScopeRef],
        validFrom: now().toISOString(),
      },
    }),
  });
  const factDocument = world.documents[0];
  if (factDocument === undefined) throw new Error("project-rule fixture fact document is missing");
  const factOriginal = await materialStore.readSourceOriginal(
    world.projectId,
    factDocument.sourceVersionRef,
  );
  const factParse = await materialStore.readParseResult({
    kind: "material-parse-result",
    reference: factDocument.conversionRef.reference,
  });
  if (factOriginal === undefined || factParse?.status !== "succeeded")
    throw new Error("project-rule fixture did not register the synthetic project fact");
  const factMetadata = await materialStore.readMetadata(factOriginal.materialId);
  if (factMetadata === undefined)
    throw new Error("project-rule fixture project fact metadata is missing");
  const factEvidence = {
    kind: "file" as const,
    originalRef: factOriginal.originalRef,
    parseResultRef: factParse.parseResultRef,
    locator: {
      sourceSegmentId: "synthetic-fact-segment",
      location: { kind: "document" as const, pageNumber: 2, headingPath: ["B"] },
    },
  };
  const manifestBase = {
    projectRevisionRef: world.projectRevisionRef,
    applicabilitySnapshotRef: world.applicabilitySnapshotRef,
    scopes: [
      {
        scopeId: "A",
        processNodeIds: ["synthetic-process"],
        spatialScopeRefs: [world.spatialScopeRef],
        purposes: ["manual-check", "objective-scoring"],
      },
    ],
    selection: {
      spatialScopeRefs: [world.spatialScopeRef],
      materialRoles: ["adopted-standard", "project-fact"],
      selectedMaterialIds: [],
      catalogRevision: await materialStore.readCatalogRevision(world.projectId),
    },
    scoringConfiguration: {
      configurationSetRef: configuration.configurationSetRef,
      compatibilityRef: scoringFixture.policy.compatibilityRef,
      scoringPolicyRef: scoringFixture.policy.policyRef,
      indicatorIds,
    },
  };
  const supplement = {
    kind: "user-supplement" as const,
    sourceId: "synthetic-supplement",
    proposedBy: world.freezerId,
    content: "合成规则编制资料，待甲方复核",
    confirmed: true,
    recordedAt: CLEANING_TEST_TIMESTAMP,
  };
  const manifest = RuleCompilationManifestV1Schema.parse({
    ...manifestBase,
    sources: [supplement],
  });
  const materialManifest = RuleCompilationManifestV1Schema.parse({
    ...manifestBase,
    sources: [
      supplement,
      {
        kind: "adopted-standard",
        sourceId: "synthetic-standard-source",
        originalRef: standardEvidence.originalRef,
        parseResultRef: standardEvidence.parseResultRef,
        evidence: [standardEvidence],
        adoptionRef: adoption.resultRef.reference,
        publicationRef: standardPublicationRef,
      },
      {
        kind: "project-fact",
        sourceId: "synthetic-project-fact",
        originalRef: factEvidence.originalRef,
        parseResultRef: factEvidence.parseResultRef,
        evidence: [factEvidence],
        metadataRevision: factMetadata.revision,
      },
    ],
  });
  const reviseProjectFactName = async () => {
    const item = await materialStore.readItem(factOriginal.materialId);
    if (item === undefined) throw new Error("project-rule fixture project fact is missing");
    await executeCatalog(
      { kind: "project", projectId: world.projectId },
      world.freezerId,
      MaterialCatalogMutationCommandV1Schema.parse({
        schemaVersion: "1",
        commandId: "project-rule-fact:metadata-name",
        idempotencyKey: "project-rule-fact:metadata-name",
        issuedAt: now().toISOString(),
        action: {
          kind: "revise-metadata",
          materialId: factOriginal.materialId,
          expectedRevision: item.revision,
          metadata: { name: "合成工程事实名称已更新", documentType: "engineering-context" },
        },
      }),
    );
  };
  const withdrawStandard = async () => {
    const item = await materialStore.readItem(standardMaterialId);
    if (item === undefined) throw new Error("project-rule fixture public standard is missing");
    await publicationService.execute({
      principal: { actorId: systemActorId },
      command: MaterialCommandV1Schema.parse({
        schemaVersion: "1",
        commandId: "project-rule-standard:withdraw",
        idempotencyKey: "project-rule-standard:withdraw",
        issuedAt: now().toISOString(),
        action: {
          kind: "withdraw",
          materialId: standardMaterialId,
          expectedRevision: item.revision,
          publicationRef: standardPublicationRef,
          reason: "project-rule 来源资格撤回回归",
        },
      }),
    });
  };
  const republishStandard = async () => {
    const item = await materialStore.readItem(standardMaterialId);
    if (!item) throw new Error("project-rule fixture public standard is missing");
    return publicationService.execute({
      principal: { actorId: systemActorId },
      command: {
        schemaVersion: "1",
        commandId: "project-rule-standard:republish",
        idempotencyKey: "project-rule-standard:republish",
        issuedAt: now().toISOString(),
        action: {
          kind: "publish",
          materialId: standardMaterialId,
          expectedRevision: item.revision,
          originalRef: standardOriginalRef,
          parseResultRef: standardParse.parseResultRef,
          visibility: { kind: "library-shared" },
          reason: "project-rule 来源重新发布回归",
        },
      },
    });
  };
  const put = async (id: string, purposeCode: string, body: unknown) => {
    const authorization = await world.authorizeBranch(
      `${id}:put`,
      "knowledge-modeling.submit-revision",
      [],
    );
    const stored = await fixture.artifactStore.put(
      {
        schemaVersion: "1",
        commandId: `${id}:put`,
        idempotencyKey: `${id}:put`,
        projectId: world.projectId,
        actorId: authorization.actorId,
        issuedAt: CLEANING_TEST_TIMESTAMP,
        authorization,
        requiredAction: "submit-rule-and-knowledge-revision",
        artifactId: id,
        artifactKind: "content",
        purposeCode,
        mediaType: "application/json",
        parentArtifactRefs: [],
        evidenceReferences: [],
        additionalSpatialScopeRefs: [],
        additionalSourceAccessGrantRefs: [],
      },
      (async function* () {
        yield new TextEncoder().encode(JSON.stringify(body));
      })(),
    );
    return ContentArtifactRefV1Schema.parse(stored.artifactRef);
  };
  return {
    fixture,
    world,
    store,
    workflow,
    manifest,
    materialManifest,
    materialSources: {
      standard: {
        materialId: standardMaterialId,
        originalRef: standardOriginalRef,
        parseResultRef: standardParse.parseResultRef,
        publicationRef: standardPublicationRef,
        adoptionRef: adoption.resultRef.reference,
      },
      projectFact: {
        materialId: factOriginal.materialId,
        originalRef: factOriginal.originalRef,
        parseResultRef: factParse.parseResultRef,
        metadataRevision: factMetadata.revision,
      },
    },
    materialAccess,
    materialCatalog,
    materialStore,
    registerProjectSourceDelivery,
    spaces,
    reviseProjectFactName,
    withdrawStandard,
    republishStandard,
    readStandardPublication: () => materialPublications.readPublication(standardPublicationRef),
    put,
    scoring,
    scoringConfiguration: scoringFixture.configuration,
    scoringPolicy: scoringFixture.policy,
    setCurrentTime: (at: string) => {
      currentTime = at;
    },
    close: async () => {
      try {
        await materialAccess.close();
      } finally {
        await scoringFixture.close();
      }
    },
  };
};
