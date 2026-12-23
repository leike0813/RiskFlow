import { randomUUID } from "node:crypto";
import type { ActionV1 } from "@riskflow/contracts/vocabulary";
import type { ProjectRuleSourceUsageReaderV1 } from "@riskflow/core/project-rules";
import { isDeepStrictEqual } from "node:util";
import { sql, type Kysely, type Selectable } from "kysely";
import {
  RuleCompilationCommandV1Schema,
  RuleCompilationQueryV1Schema,
  RuleCompilationResultV1Schema,
  RuleCompilationDiffV1Schema,
  type RuleCompilationQueryV1,
  type ProjectRuleSourceV1,
  type RuleCompilationDiffV1,
  RuleCompilationManifestV1Schema,
  RuleCompilationSessionV1Schema,
  RuleCompilationRevisionV1Schema,
  ProjectRuleDraftDocumentV1Schema,
  ProjectRuleSetDocumentV1Schema,
  RuleClauseInventoryV1Schema,
  ProjectRuleValidationResultV1Schema,
  ProjectRuleSourceImpactV1Schema,
  type RuleCompilationCommandV1,
  type RuleCompilationRevisionV1,
  type RuleCompilationManifestV1,
  type RuleClauseInventoryV1,
  type ProjectRuleSourceImpactPageV1,
  ProjectRuleRuntimeMemberV1Schema,
  type ProjectRuleRuntimeSnapshotV1,
  PersistedManualRuleCheckSchema,
  PersistedProjectRuleRequiredManifestSchema,
  ProjectRuleRuntimeMemberV2Schema,
  type PersistedProjectRuleRuntimeSnapshot,
  type PersistedProjectRuleRuntimeMember,
  type RuleRuntimeSubjectV1,
  type ManualRuleCheckV1,
  type ManualRuleCheckV2,
  type ProjectRuleRuntimeSnapshotV2,
  ManualRuleCheckV2Schema,
  type ProjectRuleMemberV1,
  ProjectRuleRuntimeSupplementV1Schema,
} from "@riskflow/contracts/project-rules";
import {
  ContentArtifactRefV1Schema,
  KnowledgeReleaseRefV1Schema,
  SpatialScopeRefV1Schema,
  ModuleErrorV1Schema,
  ManualRuleCheckRefV1Schema,
  requiredActionsForBranchV1,
  type AuthorizationContextV2,
  type ContentArtifactRefV1,
  type ModuleBranchV1,
  type ProjectRuleScoringProvenanceV1,
  type KnowledgeReleaseRefV1,
  type SpatialScopeRefV1,
} from "@riskflow/contracts/ports";
import {
  MaterialOriginalRefV1Schema,
  MaterialParseResultRefV1Schema,
  type VersionReference,
} from "@riskflow/contracts/common";
import {
  ACCESS_POLICY_REF_V1,
  AccessServiceError,
  type LocalIdentityAccessV1,
} from "@riskflow/core/access";
import type {
  AtomicCommandV1,
  JsonObject,
  JsonValue,
  TransactionHandlerV1,
  TransactionContextV1,
  TransactionUnitV1,
} from "@riskflow/core/persistence";
import { canonicalJson, sha256CanonicalJson } from "@riskflow/core/persistence";
import {
  ArtifactReadRequestV1Schema,
  type ArtifactStoreV1,
  type ArtifactReferenceGuardV1,
} from "@riskflow/core/artifacts";
import {
  workflowRunIdentityFor,
  type WorkflowGraphRegistrationStoreV1,
} from "@riskflow/core/workflow";
import type { AgentTaskStoreV1 } from "@riskflow/core/agent-runtime";
import { ProjectRuleCompilationInputSnapshotSchema } from "@riskflow/contracts/workflows";
import { StructuredScoringRuleDocumentV1Schema } from "@riskflow/core/scoring-rules";
import {
  prepareProjectRuleDocument,
  resolveProjectRuleDraft,
  prepareProjectRuleRuntimeSnapshot,
  prepareProjectRuleRuntimeSnapshotV2,
  selectProjectRuleRuntimeContexts,
  projectRuleScopeCoversSpace,
  projectRuleRuntimeReadinessV2,
  matchingManualChecksV2,
  resolveManualRuleCheckCorrectionsV2,
  PROJECT_RULE_RUNTIME_SUPPLEMENT_PURPOSE_V1,
  type ProjectRuleRuntimePreparationV1,
  type ProjectRuleRuntimePreparationV2,
  type ProjectRuleScoringMemberReaderV1,
  type ProjectRulePublicationReaderV1,
  type PublishedProjectRuleDocumentV1,
} from "@riskflow/core/project-rules";
import type { PostgresKnowledgeGovernanceAdapter } from "../knowledge-governance/postgres-knowledge-governance-adapter.js";
import type {
  MaterialReaderV1,
  ProjectMaterialAdoptionStoreV1,
  MaterialPublicationLookupV1,
  MaterialReadStoreV1,
} from "@riskflow/core/materials";
import { DomainEventV1Schema, type DomainEventV1 } from "@riskflow/contracts/events";
import type { PostgresDatabase } from "../postgres/types.js";
import { getPostgresTransaction } from "../postgres/transaction-unit.js";
import { PostgresMaterialStoreV1 } from "../materials/postgres-material-store.js";
import type { PostgresLocalIdentityAccess } from "../auth/postgres-local-identity-access.js";

type SessionRow = Selectable<PostgresDatabase["business.rule_compilation_sessions"]>;
const jsonValue = (value: unknown): JsonValue => JSON.parse(JSON.stringify(value)) as JsonValue;
type RuntimePreparationInputV1 = ProjectRuleRuntimePreparationV1 & {
  requestId: string;
  authorization: AuthorizationContextV2;
  persistRequiredManifest: Parameters<
    typeof prepareProjectRuleRuntimeSnapshot
  >[0]["persistRequiredManifest"];
};
type RuntimePreparationInputV2 = ProjectRuleRuntimePreparationV2 & {
  requestId: string;
  authorization: AuthorizationContextV2;
  persistRequiredManifest: Parameters<
    typeof prepareProjectRuleRuntimeSnapshotV2
  >[0]["persistRequiredManifest"];
  resolveTargets: Parameters<typeof prepareProjectRuleRuntimeSnapshotV2>[0]["resolveTargets"];
};
const sessionFrom = (row: SessionRow) =>
  RuleCompilationSessionV1Schema.parse({
    sessionId: row.session_id,
    projectId: row.project_id,
    createdBy: row.created_by,
    revision: row.revision,
    inputManifestRef: row.input_manifest_ref,
    ...(row.current_draft_ref === null ? {} : { currentDraftRef: row.current_draft_ref }),
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  });

/** 会话只追加协作事实；模型循环、任务预算和正式发布由原模块负责。 */
export class PostgresProjectRuleStoreV1 {
  constructor(
    private readonly options: {
      db: Kysely<PostgresDatabase>;
      transactionUnit: TransactionUnitV1;
      artifacts: ArtifactStoreV1;
      artifactReferences: ArtifactReferenceGuardV1;
      access: Pick<LocalIdentityAccessV1, "verify"> &
        Pick<PostgresLocalIdentityAccess, "readCurrentSpatialScopeRef">;
      tasks: Pick<AgentTaskStoreV1, "getTask">;
      runs: Pick<WorkflowGraphRegistrationStoreV1, "readLatestRunState">;
      now?: () => Date;
      governance?: Pick<
        PostgresKnowledgeGovernanceAdapter,
        | "appendConfirmedProjectRevision"
        | "readCompilationPublicationBase"
        | "readProjectRulePublications"
      >;
      scoring?: ProjectRuleScoringMemberReaderV1;
      materials?: {
        reader: Pick<MaterialReaderV1, "read">;
        catalog: Pick<MaterialReadStoreV1, "readMetadata">;
        adoptions: Pick<ProjectMaterialAdoptionStoreV1, "readAdoption">;
        publications: Pick<MaterialPublicationLookupV1, "readPublication">;
      };
    },
  ) {}

  async readCatalogRevision(projectId: string) {
    return new PostgresMaterialStoreV1(this.options.db).readCatalogRevision(projectId);
  }

  /** 工序维护会推进区段业务修订，授权树按同一区段的当前授权修订判断覆盖。 */
  async resolveAccessScopes(
    projectId: string,
    requestId: string,
    refs: readonly SpatialScopeRefV1[],
  ) {
    const scopes: SpatialScopeRefV1[] = [];
    for (const id of new Set(refs.map((ref) => ref.reference.entityId))) {
      const scope = await this.options.access.readCurrentSpatialScopeRef(projectId, id);
      if (!scope) this.#fail("AUTHORIZATION_DENIED", requestId, id, "read-project-business-facts");
      scopes.push(scope);
    }
    return scopes;
  }

  async readPublishedDocuments(
    input: Parameters<ProjectRulePublicationReaderV1["readProjectRulePublications"]>[0],
  ): Promise<{ items: PublishedProjectRuleDocumentV1[]; nextCursor?: string }> {
    const authorization = await this.#verify(
      input.projectId,
      input.requestId,
      input.authorization,
      "knowledge-modeling.governance-read",
    );
    if (!this.options.governance)
      this.#fail("BUSINESS_BLOCKED", input.requestId, "publication-reader-unavailable");
    const page = await this.options.governance.readProjectRulePublications({
      ...input,
      authorization,
    });
    const items: PublishedProjectRuleDocumentV1[] = [];
    for (const publication of page.items) {
      const document = ProjectRuleSetDocumentV1Schema.parse(
        await this.#readArtifact(
          publication.documentRef,
          authorization,
          input.requestId,
          "knowledge-modeling.project-rule-set",
          "read-project-business-facts",
        ),
      );
      if (document.projectId !== input.projectId)
        this.#fail("BUSINESS_BLOCKED", input.requestId, "publication-project-mismatch");
      items.push({ ...publication, document });
    }
    return { items, ...(page.nextCursor ? { nextCursor: page.nextCursor } : {}) };
  }

  prepareRuntimeSnapshot(
    input: RuntimePreparationInputV1,
  ): ReturnType<typeof prepareProjectRuleRuntimeSnapshot>;
  prepareRuntimeSnapshot(
    input: RuntimePreparationInputV2,
  ): ReturnType<typeof prepareProjectRuleRuntimeSnapshotV2>;
  async prepareRuntimeSnapshot(input: RuntimePreparationInputV1 | RuntimePreparationInputV2) {
    const authorization = await this.#verify(
      input.projectId,
      input.requestId,
      input.authorization,
      "knowledge-modeling.governance-read",
    );
    const publications = new Map<string, PublishedProjectRuleDocumentV1[]>();
    const checks = new Map<string, ReturnType<typeof PersistedManualRuleCheckSchema.parse>[]>();
    const legacyTarget = "target" in input ? input.target : undefined;
    const readManualChecks = async (releaseRef: KnowledgeReleaseRefV1) => {
      const key = JSON.stringify(releaseRef.reference);
      if (checks.has(key)) return checks.get(key)!;
      const items = await this.#checksAt(
        input.projectId,
        input.observedAt,
        releaseRef,
        legacyTarget,
      );
      checks.set(key, items);
      return items;
    };
    const readers = {
      readPublications: async (releaseRef?: KnowledgeReleaseRefV1) => {
        const key = releaseRef ? JSON.stringify(releaseRef.reference) : "current";
        if (publications.has(key)) return publications.get(key)!;
        const items: PublishedProjectRuleDocumentV1[] = [];
        let afterDefinitionId: string | undefined;
        do {
          const page = await this.readPublishedDocuments({
            projectId: input.projectId,
            requestId: input.requestId,
            authorization,
            limit: 128,
            ...(releaseRef ? { releaseRef } : {}),
            ...(afterDefinitionId ? { afterDefinitionId } : {}),
          });
          items.push(...page.items);
          if (items.length > 10000) throw new RangeError("project rule definition limit");
          afterDefinitionId = page.nextCursor;
        } while (afterDefinitionId);
        publications.set(key, items);
        return items;
      },
      checkSources: (scopeId: string, releaseRef: KnowledgeReleaseRefV1) =>
        this.checkRuntimeSources({
          projectId: input.projectId,
          requestId: input.requestId,
          authorization,
          releaseRef,
          scopeId,
          phase: "preparation",
        }),
    };
    return "target" in input
      ? prepareProjectRuleRuntimeSnapshot({
          ...input,
          ...readers,
          readManualChecks: async (releaseRef) =>
            (await readManualChecks(releaseRef)).filter(
              (check): check is ManualRuleCheckV1 => "target" in check,
            ),
        })
      : prepareProjectRuleRuntimeSnapshotV2({
          ...input,
          ...readers,
          readManualChecks: async (releaseRef) =>
            (await readManualChecks(releaseRef)).filter(
              (check): check is ManualRuleCheckV2 => "schemaVersion" in check,
            ),
        });
  }

  async #checksAt(
    projectId: string,
    observedAt: string,
    releaseRef: KnowledgeReleaseRefV1,
    legacyTarget?: string,
  ) {
    const rows = await this.options.db
      .selectFrom("business.project_rule_manual_checks")
      .select("check_record")
      .where("project_id", "=", projectId)
      .$if(legacyTarget !== undefined, (query) => query.where("target", "=", legacyTarget!))
      .where(sql<boolean>`observed_at = ${observedAt}::timestamptz`)
      .where(sql<boolean>`rule_set_release_ref = ${JSON.stringify(releaseRef)}::jsonb`)
      .orderBy("check_id")
      .orderBy("version_id")
      .limit(10001)
      .execute();
    if (rows.length > 10000) throw new RangeError("project rule runtime manual check limit");
    return rows.map((row) => PersistedManualRuleCheckSchema.parse(row.check_record));
  }

  async pendingManualChecks(input: {
    projectId: string;
    requestId: string;
    authorization: AuthorizationContextV2;
    snapshot: ProjectRuleRuntimeSnapshotV2;
    nodeIds: readonly string[];
    spatialScopeRef: SpatialScopeRefV1;
  }) {
    const { snapshot, projectId, spatialScopeRef } = input;
    const pending = [];
    for (const binding of snapshot.bindings) {
      const contexts = binding.contexts.filter(
        (c) =>
          c.subject.kind === "process-node" &&
          input.nodeIds.includes(c.subject.nodeId) &&
          isDeepStrictEqual(c.spatialScopeRef, spatialScopeRef) &&
          c.manualChecks.length,
      );
      if (!contexts.length) continue;
      const checks = (
        await this.#checksAt(projectId, snapshot.observedAt, binding.releaseRef)
      ).filter((c): c is ManualRuleCheckV2 => "schemaVersion" in c);
      for (const context of contexts) {
        const members = await this.readRuntimeRules({
          ...input,
          snapshot: { ...snapshot, bindings: [{ ...binding, contexts: [context] }] },
          subject: context.subject,
          spatialScopeRefs: [spatialScopeRef],
        });
        for (const { ruleRef, targetRef } of context.manualChecks) {
          const rule = members.find(
            ({ rule }) => rule.ruleId === ruleRef.entityId && rule.versionId === ruleRef.versionId,
          )?.rule;
          if (rule?.purpose !== "manual-check") continue;
          const { matching, active, code } = matchingManualChecksV2({
            projectId,
            releaseRef: binding.releaseRef,
            ruleRef,
            targetRef,
            spatialScopeRef,
            observedAt: snapshot.observedAt,
            checks,
          });
          pending.push({
            ruleSetReleaseRef: binding.releaseRef,
            requiredManifestRef: context.requiredManifestRef,
            ruleRef,
            targetRef,
            spatialScopeRef,
            observedAt: snapshot.observedAt,
            name: rule.name,
            target: rule.target,
            requirement: rule.requirement,
            requiredEvidence: rule.requiredEvidence,
            checkRefs: (code ? active : matching).map((c) => c.reference),
            ready: !code,
          });
        }
      }
    }
    return pending;
  }

  async readRuntimeRules(input: {
    projectId: string;
    requestId: string;
    nodeId?: string;
    snapshot: PersistedProjectRuleRuntimeSnapshot;
    subject?: RuleRuntimeSubjectV1;
    spatialScopeRefs?: readonly SpatialScopeRefV1[];
    authorization: AuthorizationContextV2;
  }): Promise<PersistedProjectRuleRuntimeMember[]> {
    if (input.snapshot.projectId !== input.projectId)
      this.#fail("BUSINESS_BLOCKED", input.requestId, "runtime-project-mismatch");
    if (input.snapshot.schemaVersion === "2" && (!input.subject || !input.spatialScopeRefs?.length))
      this.#fail("BUSINESS_BLOCKED", input.requestId, "runtime-context-required");
    const nodeId =
      input.snapshot.schemaVersion === "1"
        ? input.nodeId
        : input.subject?.kind === "process-node"
          ? input.subject.nodeId
          : undefined;
    if (input.snapshot.schemaVersion === "1" && !nodeId)
      this.#fail("BUSINESS_BLOCKED", input.requestId, "runtime-node-required");
    if (
      input.subject?.kind === "process-node" &&
      input.nodeId !== undefined &&
      input.nodeId !== nodeId
    )
      this.#fail("BUSINESS_BLOCKED", input.requestId, "runtime-context-mismatch");
    const selected =
      input.snapshot.schemaVersion === "1"
        ? input.snapshot.bindings
        : selectProjectRuleRuntimeContexts(input.snapshot, input.subject!, input.spatialScopeRefs!);
    const rules: PersistedProjectRuleRuntimeMember[] = [];
    for (const binding of selected) {
      const page = await this.readPublishedDocuments({
        ...input,
        releaseRef: binding.releaseRef,
        limit: 1,
      });
      const publication = page.items[0];
      if (!publication || !isDeepStrictEqual(publication.documentRef, binding.documentRef))
        this.#fail("BUSINESS_BLOCKED", input.requestId, "runtime-document-mismatch");
      const scope = publication.document.availableScopes.find(
        (scope) => scope.scopeId === binding.scopeId,
      );
      if (!scope) this.#fail("BUSINESS_BLOCKED", input.requestId, "runtime-scope-mismatch");
      if (nodeId !== undefined && !scope.processNodeIds.includes(nodeId)) continue;
      for (const runtimeContext of "contexts" in binding ? binding.contexts : [undefined]) {
        const manifest = PersistedProjectRuleRequiredManifestSchema.parse(
          await this.#readArtifact(
            runtimeContext
              ? runtimeContext.requiredManifestRef
              : (binding as ProjectRuleRuntimeSnapshotV1["bindings"][number]).requiredManifestRef,
            input.authorization,
            input.requestId,
            "knowledge-modeling.project-rule-required-manifest",
            "read-project-business-facts",
          ),
        );
        if (
          manifest.projectId !== input.projectId ||
          manifest.scopeId !== binding.scopeId ||
          !isDeepStrictEqual(manifest.releaseRef, binding.releaseRef) ||
          !isDeepStrictEqual(manifest.documentRef, binding.documentRef) ||
          (runtimeContext !== undefined &&
            (manifest.schemaVersion !== "2" ||
              !isDeepStrictEqual(manifest.context, {
                subject: runtimeContext.subject,
                spatialScopeRef: runtimeContext.spatialScopeRef,
                applicabilitySnapshotRef: runtimeContext.applicabilitySnapshotRef,
              }))) ||
          (runtimeContext === undefined && manifest.schemaVersion !== "1")
        )
          this.#fail("BUSINESS_BLOCKED", input.requestId, "runtime-manifest-mismatch");
        for (const ref of manifest.requiredMemberRefs) {
          const rule = publication.document.members.find(
            (member) => member.ruleId === ref.entityId && member.versionId === ref.versionId,
          );
          if (!rule || !rule.scopeIds.includes(binding.scopeId))
            this.#fail("BUSINESS_BLOCKED", input.requestId, "runtime-member-missing");
          rules.push(
            (runtimeContext
              ? ProjectRuleRuntimeMemberV2Schema
              : ProjectRuleRuntimeMemberV1Schema
            ).parse({
              scopeId: binding.scopeId,
              releaseRef: binding.releaseRef,
              rule,
              ...(runtimeContext
                ? {
                    context: {
                      subject: runtimeContext.subject,
                      spatialScopeRef: runtimeContext.spatialScopeRef,
                      applicabilitySnapshotRef: runtimeContext.applicabilitySnapshotRef,
                    },
                  }
                : {}),
            }),
          );
          if (rules.length > 10000) throw new RangeError("project rule runtime member limit");
        }
      }
    }
    return rules;
  }

  async readRuntimeReadiness(input: {
    projectId: string;
    requestId: string;
    nodeId?: string;
    subject: RuleRuntimeSubjectV1;
    spatialScopeRefs: readonly SpatialScopeRefV1[];
    snapshot: ProjectRuleRuntimeSnapshotV2;
    authorization: AuthorizationContextV2;
  }) {
    const authorization = await this.#verify(
      input.projectId,
      input.requestId,
      input.authorization,
      "knowledge-modeling.governance-read",
    );
    const members = await this.readRuntimeRules({ ...input, authorization });
    const bindings = selectProjectRuleRuntimeContexts(
      input.snapshot,
      input.subject,
      input.spatialScopeRefs,
    );
    const refs = new Map<string, VersionReference>();
    for (const binding of bindings)
      for (const context of binding.contexts)
        for (const check of context.manualChecks)
          for (const ref of check.checkRefs) {
            refs.set(JSON.stringify(ref), ref);
            if (refs.size > 10000) throw new RangeError("project rule runtime manual check limit");
          }
    const checks = (await this.#readManualCheckRecords(input.projectId, [...refs.values()])).filter(
      (check): check is ManualRuleCheckV2 => "schemaVersion" in check,
    );
    // 无依赖context无需核查；有依赖时只读原manifest与原核查，不重选发布。
    return bindings.length === 0
      ? { contexts: [] }
      : projectRuleRuntimeReadinessV2({
          snapshot: { ...input.snapshot, bindings },
          members: members.map((member) => ProjectRuleRuntimeMemberV2Schema.parse(member)),
          checks,
        });
  }

  async #readManualCheckRecords(
    projectId: string,
    references: readonly VersionReference[],
    context?: TransactionContextV1,
  ) {
    const refs = [...new Map(references.map((ref) => [canonicalJson(ref), ref])).values()];
    if (refs.length > 10000) throw new RangeError("project rule runtime manual check limit");
    if (!refs.length) return [];
    const rows = (
      await sql<{ check_record: unknown }>`
      SELECT checks.check_record FROM business.project_rule_manual_checks checks
      JOIN jsonb_to_recordset(${JSON.stringify(refs)}::jsonb) AS wanted("entityId" text, "versionId" text)
        ON checks.check_id = wanted."entityId" AND checks.version_id = wanted."versionId"
      WHERE checks.project_id = ${projectId}
    `.execute(context ? getPostgresTransaction(context) : this.options.db)
    ).rows;
    return rows.map((row) => PersistedManualRuleCheckSchema.parse(row.check_record));
  }

  async readManualChecks(input: {
    projectId: string;
    requestId: string;
    authorization: AuthorizationContextV2;
    checkRefs: readonly VersionReference[];
  }): Promise<ManualRuleCheckV2[]> {
    const authorization = await this.#verify(
      input.projectId,
      input.requestId,
      input.authorization,
      "knowledge-modeling.governance-read",
    );
    const checks = await this.#readManualCheckRecords(input.projectId, input.checkRefs);
    const expected = new Set(input.checkRefs.map((ref) => canonicalJson(ref)));
    if (
      checks.length !== expected.size ||
      checks.some(
        (check) =>
          !("schemaVersion" in check) ||
          check.projectId !== input.projectId ||
          !expected.has(canonicalJson(check.reference)),
      )
    )
      this.#fail("BUSINESS_BLOCKED", input.requestId, "manual-check-reference-unavailable");
    const scopes = await this.resolveAccessScopes(
      input.projectId,
      input.requestId,
      (checks as ManualRuleCheckV2[]).map((check) => check.spatialScopeRef),
    );
    const decision = await this.options.access.verify({
      authorizationContextRef: authorization.authorizationContextRef,
      projectId: input.projectId,
      invocationId: input.requestId,
      branch: "knowledge-modeling.governance-read",
      requestedSpatialScopeRefs: scopes,
      requestedSourceVersionRefs: [],
      requestedAt: this.#now(),
    });
    if (decision.redacted || decision.context.actorId !== authorization.actorId)
      this.#fail(
        "AUTHORIZATION_DENIED",
        input.requestId,
        "manual-check-space-denied",
        "read-project-business-facts",
      );
    return checks.map((check) => ManualRuleCheckV2Schema.parse(check));
  }

  async readRuntimeSupplement(input: {
    projectId: string;
    requestId: string;
    authorization: AuthorizationContextV2;
    supplementRef: ContentArtifactRefV1;
  }) {
    const authorization = await this.#verify(
      input.projectId,
      input.requestId,
      input.authorization,
      "knowledge-modeling.governance-read",
    );
    const supplement = ProjectRuleRuntimeSupplementV1Schema.parse(
      await this.#readArtifact(
        input.supplementRef,
        authorization,
        input.requestId,
        PROJECT_RULE_RUNTIME_SUPPLEMENT_PURPOSE_V1,
        "read-project-business-facts",
      ),
    );
    if (supplement.projectId !== input.projectId)
      this.#fail("BUSINESS_BLOCKED", input.requestId, "runtime-supplement-project-mismatch");
    return supplement;
  }

  /** 调用方的领域窄读验证真实对象和证据；本写入口只受理人工核查事实。 */
  async recordManualCheck(input: {
    projectId: string;
    command: RuleCompilationCommandV1;
    authorization: AuthorizationContextV2;
    readAuthorization: AuthorizationContextV2;
    validateCheck(input: {
      check: Omit<ManualRuleCheckV2, "reference" | "projectId" | "audit">;
      rule: Extract<ProjectRuleMemberV1, { purpose: "manual-check" }>;
      scope: PublishedProjectRuleDocumentV1["document"]["availableScopes"][number];
      authorization: AuthorizationContextV2;
      requestId: string;
    }): Promise<boolean | "target-invalid">;
  }) {
    const command = RuleCompilationCommandV1Schema.parse(input.command);
    const action = command.action;
    if (action.kind !== "record-manual-check")
      this.#fail("BUSINESS_BLOCKED", command.commandId, "manual-check-v2-required");
    const check = action.check;
    if (!("schemaVersion" in check))
      this.#fail("BUSINESS_BLOCKED", command.commandId, "manual-check-v2-required");
    const authorization = await this.#verify(
      input.projectId,
      command.commandId,
      input.authorization,
      "knowledge-modeling.submit-revision",
    );
    if (authorization.invocation.kind !== "human")
      this.#fail("AUTHORIZATION_DENIED", command.commandId, "human-manual-check-required");
    if (
      input.readAuthorization.actorId !== authorization.actorId ||
      input.readAuthorization.projectId !== input.projectId
    )
      this.#fail("AUTHORIZATION_DENIED", command.commandId, "manual-check-reader-mismatch");
    const currentScope = await this.options.access.readCurrentSpatialScopeRef(
      input.projectId,
      check.spatialScopeRef.reference.entityId,
    );
    if (!currentScope)
      this.#fail("AUTHORIZATION_DENIED", command.commandId, "manual-check-space-unavailable");
    const decision = await this.options.access.verify({
      authorizationContextRef: authorization.authorizationContextRef,
      projectId: input.projectId,
      invocationId: command.commandId,
      branch: "knowledge-modeling.submit-revision",
      requestedSpatialScopeRefs: [currentScope],
      requestedSourceVersionRefs: [],
      requestedAt: this.#now(),
    });
    if (decision.redacted || decision.context.actorId !== authorization.actorId)
      this.#fail("AUTHORIZATION_DENIED", command.commandId, "manual-check-space-denied");
    const reference = {
      entityId: `manual-rule-check:${command.commandId}`,
      versionId: sha256CanonicalJson({ projectId: input.projectId, check }),
    };
    return this.#execute(
      {
        projectId: input.projectId,
        commandKind: "knowledge.project-rule-manual-check.v2",
        commandId: command.commandId,
        idempotencyKey: command.idempotencyKey,
        actorRef: authorization.actorId,
        authorizationContextRef: authorization.authorizationContextRef,
        issuedAt: command.issuedAt,
        payload: jsonValue({ check }) as JsonObject,
      },
      async (context) => {
        const tx = getPostgresTransaction(context);
        const publication = (
          await this.readPublishedDocuments({
            projectId: input.projectId,
            requestId: command.commandId,
            authorization: input.readAuthorization,
            releaseRef: check.ruleSetReleaseRef,
            limit: 1,
          })
        ).items[0];
        const rule = publication?.document.members.find(
          (member) =>
            member.ruleId === check.ruleRef.entityId &&
            member.versionId === check.ruleRef.versionId,
        );
        if (!publication || rule?.purpose !== "manual-check")
          this.#fail("BUSINESS_BLOCKED", command.commandId, "manual-check-rule-unavailable");
        const scopes = publication.document.availableScopes.filter(
          (scope) =>
            rule.scopeIds.includes(scope.scopeId) &&
            projectRuleScopeCoversSpace(scope, check.spatialScopeRef),
        );
        if (!scopes.length)
          this.#fail("BUSINESS_BLOCKED", command.commandId, "manual-check-scope-mismatch");
        let validated = false;
        let targetMatched = false;
        for (const scope of scopes) {
          const result = await input.validateCheck({
            check,
            rule,
            scope,
            authorization: decision.context,
            requestId: command.commandId,
          });
          if (result === "target-invalid") continue;
          targetMatched = true;
          if (result === true) {
            validated = true;
            break;
          }
        }
        if (!validated)
          this.#fail(
            "BUSINESS_BLOCKED",
            command.commandId,
            targetMatched ? "manual-check-evidence-invalid" : "manual-check-target-invalid",
          );
        const recordedAt = this.#now();
        const record = ManualRuleCheckV2Schema.parse({
          ...check,
          reference,
          projectId: input.projectId,
          audit: {
            actorId: authorization.actorId,
            action: "knowledge.project-rule.record-manual-check",
            recordedAt,
          },
        });
        const ancestors = new Map<string, ManualRuleCheckV2>();
        let pending = check.supersedesCheckRefs ?? [];
        while (pending.length) {
          const rows = (
            await sql<{ check_record: unknown }>`
          SELECT checks.check_record FROM business.project_rule_manual_checks checks
          JOIN jsonb_to_recordset(${JSON.stringify(pending)}::jsonb) AS wanted("entityId" text, "versionId" text)
          ON checks.check_id = wanted."entityId" AND checks.version_id = wanted."versionId"
          WHERE checks.project_id = ${input.projectId}
        `.execute(tx)
          ).rows;
          if (rows.length !== pending.length)
            this.#fail("BUSINESS_BLOCKED", command.commandId, "manual-check-correction-missing");
          const next = new Map<string, VersionReference>();
          for (const row of rows) {
            const prior = ManualRuleCheckV2Schema.safeParse(row.check_record);
            if (!prior.success)
              this.#fail(
                "BUSINESS_BLOCKED",
                command.commandId,
                "manual-check-correction-identity-mismatch",
              );
            ancestors.set(JSON.stringify(prior.data.reference), prior.data);
            if (ancestors.size > 10000)
              throw new RangeError("project rule manual check correction limit");
            for (const ref of prior.data.supersedesCheckRefs ?? [])
              if (!ancestors.has(JSON.stringify(ref))) {
                next.set(JSON.stringify(ref), ref);
                if (next.size > 10000)
                  throw new RangeError("project rule manual check correction limit");
              }
          }
          pending = [...next.values()].filter((ref) => !ancestors.has(JSON.stringify(ref)));
        }
        if (!resolveManualRuleCheckCorrectionsV2([...ancestors.values(), record]).valid)
          this.#fail("BUSINESS_BLOCKED", command.commandId, "manual-check-correction-invalid");
        await tx
          .insertInto("business.project_rule_manual_checks")
          .values({
            check_id: reference.entityId,
            version_id: reference.versionId,
            project_id: input.projectId,
            rule_set_release_ref: jsonValue(check.ruleSetReleaseRef),
            rule_id: check.ruleRef.entityId,
            target: sha256CanonicalJson([check.targetRef, check.spatialScopeRef]),
            observed_at: check.observedAt,
            check_record: jsonValue(record),
          })
          .execute();
        const resultRef = ManualRuleCheckRefV1Schema.parse({
          kind: "manual-rule-check",
          reference,
        });
        return {
          resultRef,
          events: [],
          audit: {
            auditEntryId: randomUUID(),
            projectId: input.projectId,
            actorRef: authorization.actorId,
            action: "knowledge.project-rule.record-manual-check",
            targetRef: resultRef,
            authorizationContextRef: authorization.authorizationContextRef,
            version: reference,
            occurredAt: command.issuedAt,
            recordedAt,
            commandId: command.commandId,
            idempotencyKey: command.idempotencyKey,
          },
        };
      },
    );
  }

  async readExecutionBasisStatus(input: {
    projectId: string;
    requestId: string;
    authorization: AuthorizationContextV2;
    basis: import("@riskflow/contracts/ports").ProjectRuleExecutionBasisV1;
  }): Promise<"current" | "superseded" | "invalidated" | "unrecorded"> {
    await this.#verify(
      input.projectId,
      input.requestId,
      input.authorization,
      "knowledge-modeling.governance-read",
    );
    if (input.basis.kind === "legacy-unrecorded") return "unrecorded";
    let status: "current" | "superseded" = "current";
    for (const binding of input.basis.bindings) {
      const sources = await this.checkRuntimeSources({ ...input, ...binding, phase: "in-flight" });
      if (!sources.ready) return "invalidated";
      const newer = await sql<{
        changed: boolean;
      }>`SELECT EXISTS (SELECT 1 FROM business.knowledge_releases original
        JOIN business.knowledge_releases next ON next.project_id = original.project_id AND next.definition_id = original.definition_id AND next.definition_version_id = original.definition_version_id
        WHERE original.project_id = ${input.projectId} AND original.release_id = ${binding.releaseRef.reference.entityId} AND original.version_id = ${binding.releaseRef.reference.versionId}
          AND next.effective_from > original.effective_from AND next.effective_from <= ${this.#now()} AND next.recorded_at <= ${this.#now()}
          AND NOT EXISTS (SELECT 1 FROM business.knowledge_release_decisions d WHERE d.project_id = next.project_id AND d.release_id = next.release_id
            AND d.release_version_id = next.version_id AND d.decision = 'deactivated' AND d.occurred_at <= ${this.#now()} AND d.recorded_at <= ${this.#now()})) AS changed`.execute(
        this.options.db,
      );
      if (newer.rows[0]?.changed) status = "superseded";
    }
    return status;
  }

  async checkRuntimeSources(input: {
    projectId: string;
    requestId: string;
    authorization: AuthorizationContextV2;
    releaseRef: KnowledgeReleaseRefV1;
    scopeId: string;
    phase: "preparation" | "in-flight";
  }) {
    const page = await this.readPublishedDocuments({ ...input, limit: 1 });
    const publication = page.items[0];
    const scope = publication?.document.availableScopes.find(
      (scope) => scope.scopeId === input.scopeId,
    );
    const blocked = (reasonCode: string) => ({ ready: false as const, reasonCode });
    if (!publication || !scope) return blocked("project-rules-unavailable");
    const decision = await this.options.access.verify({
      projectId: input.projectId,
      invocationId: input.requestId,
      authorizationContextRef: input.authorization.authorizationContextRef,
      branch: "knowledge-modeling.governance-read",
      requestedSpatialScopeRefs: await this.resolveAccessScopes(
        input.projectId,
        input.requestId,
        scope.spatialScopeRefs,
      ),
      requestedSourceVersionRefs: [],
      requestedAt: this.#now(),
    });
    if (decision.redacted)
      this.#fail(
        "AUTHORIZATION_DENIED",
        input.requestId,
        input.scopeId,
        "read-project-business-facts",
      );
    const members = await this.options.db
      .selectFrom("business.project_rule_input_members as member")
      .selectAll("member")
      .where("member.project_id", "=", input.projectId)
      .where("member.release_id", "=", input.releaseRef.reference.entityId)
      .where("member.release_version_id", "=", input.releaseRef.reference.versionId)
      .where("member.scope_id", "=", input.scopeId)
      .where(
        sql<boolean>`(member.material_role <> 'reference' OR EXISTS (
        SELECT 1 FROM business.project_rule_source_dependencies dependency
        WHERE dependency.project_id = member.project_id AND dependency.release_id = member.release_id
          AND dependency.release_version_id = member.release_version_id AND dependency.scope_id = member.scope_id
          AND dependency.source_kind = 'material-original'
          AND dependency.source_entity_id = member.original_ref->'reference'->>'entityId'
          AND dependency.source_version_id = member.original_ref->'reference'->>'versionId'))`,
      )
      .limit(10001)
      .execute();
    if (members.length > 10000) throw new RangeError("project rule runtime source limit");
    for (const member of members) {
      if (!member.original_ref || !member.parse_result_ref) return blocked("source-unavailable");
      const originalRef = MaterialOriginalRefV1Schema.parse(member.original_ref);
      const parseResultRef = MaterialParseResultRefV1Schema.parse(member.parse_result_ref);
      if (member.publication_ref) {
        const source = await this.options.materials?.publications.readPublication(
          KnowledgeReleaseRefV1Schema.parse(member.publication_ref),
        );
        if (!source || source.status !== "published") return blocked("source-withdrawn");
      }
      const corrected = await this.options.db
        .selectFrom("business.material_parse_corrections")
        .select("correction_id")
        .where("old_parse_id", "=", parseResultRef.reference.entityId)
        .where("old_parse_version_id", "=", parseResultRef.reference.versionId)
        .limit(1)
        .executeTakeFirst();
      if (corrected) return blocked("parse-corrected");
      if (!this.options.materials)
        this.#fail("BUSINESS_BLOCKED", input.requestId, "source-verification-unavailable");
      await this.options.materials.reader.read({
        principal: { actorId: decision.context.actorId },
        invocationId: `${input.requestId}:runtime-source:${member.source_id}`,
        originalRef,
        parseResultRef,
      });
    }
    if (input.phase === "preparation") {
      const scoringRefs = [
        ...new Map(
          publication.document.members
            .filter(
              (member) =>
                member.scopeIds.includes(input.scopeId) &&
                (member.purpose === "objective-scoring" || member.purpose === "judgment-scoring"),
            )
            .map((member) => {
              const ref = (
                member as Extract<
                  typeof member,
                  { purpose: "objective-scoring" | "judgment-scoring" }
                >
              ).scoringRuleReleaseRef.reference;
              return [JSON.stringify(ref), ref] as const;
            }),
        ).values(),
      ];
      if (scoringRefs.length) {
        const stale = await sql<{ stale: boolean }>`SELECT EXISTS (
          SELECT 1 FROM jsonb_to_recordset(${JSON.stringify(scoringRefs)}::jsonb) wanted("entityId" text, "versionId" text)
          LEFT JOIN business.knowledge_releases frozen ON frozen.project_id = ${input.projectId}
            AND frozen.release_id = wanted."entityId" AND frozen.version_id = wanted."versionId"
          LEFT JOIN LATERAL (SELECT r.release_id, r.version_id FROM business.knowledge_releases r
            WHERE r.project_id = frozen.project_id AND r.definition_id = frozen.definition_id AND r.definition_version_id = frozen.definition_version_id
              AND r.effective_from <= ${this.#now()} AND r.recorded_at <= ${this.#now()}
              AND NOT EXISTS (SELECT 1 FROM business.knowledge_release_decisions d WHERE d.project_id = r.project_id
                AND d.release_id = r.release_id AND d.release_version_id = r.version_id AND d.decision = 'deactivated'
                AND d.occurred_at <= ${this.#now()} AND d.recorded_at <= ${this.#now()})
            ORDER BY r.effective_from DESC, r.recorded_at DESC, r.release_id DESC LIMIT 1
          ) current ON true
          WHERE frozen.release_id IS NULL OR current.release_id IS DISTINCT FROM frozen.release_id OR current.version_id IS DISTINCT FROM frozen.version_id
        ) AS stale`.execute(this.options.db);
        if (stale.rows[0]?.stale) return blocked("scoring-rule-revision-required");
      }
      const range = await this.options.db
        .selectFrom("business.project_rule_input_ranges")
        .select("input_manifest_ref")
        .where("project_id", "=", input.projectId)
        .where("release_id", "=", input.releaseRef.reference.entityId)
        .where("release_version_id", "=", input.releaseRef.reference.versionId)
        .where("scope_id", "=", input.scopeId)
        .limit(1)
        .executeTakeFirst();
      if (!range) return blocked("project-rules-unavailable");
      const manifest = RuleCompilationManifestV1Schema.parse(
        await this.#readArtifact(
          ContentArtifactRefV1Schema.parse(range.input_manifest_ref),
          decision.context,
          input.requestId,
          "knowledge-modeling.project-rule-manifest",
          "read-project-business-facts",
        ),
      );
      if (
        !(await this.assertManifestCurrent({
          projectId: input.projectId,
          manifest,
          scopeIds: [input.scopeId],
        }))
      )
        return blocked("source-revision-required");
    }
    const impact = await this.options.db
      .selectFrom("business.project_rule_impacts")
      .select("impact_id")
      .where("project_id", "=", input.projectId)
      .where("release_id", "=", input.releaseRef.reference.entityId)
      .where("release_version_id", "=", input.releaseRef.reference.versionId)
      .where("scope_id", "=", input.scopeId)
      .where("resolution_release_ref", "is", null)
      .where(
        "severity",
        "in",
        input.phase === "preparation" ? ["new-preparation", "in-flight"] : ["in-flight"],
      )
      .limit(1)
      .executeTakeFirst();
    return impact ? blocked("source-revision-required") : { ready: true as const };
  }

  async assertManifestCurrent(
    input: { projectId: string; manifest: RuleCompilationManifestV1; scopeIds?: readonly string[] },
    context?: TransactionContextV1,
  ) {
    const db = context ? getPostgresTransaction(context) : this.options.db;
    if (context) {
      await db
        .insertInto("business.project_material_catalogs")
        .values({ project_id: input.projectId, revision: 0 })
        .onConflict((c) => c.doNothing())
        .execute();
      await db
        .selectFrom("business.project_material_catalogs")
        .select("revision")
        .where("project_id", "=", input.projectId)
        .forUpdate()
        .executeTakeFirstOrThrow();
    }
    const revision = await new PostgresMaterialStoreV1(db).readCatalogRevision(input.projectId);
    if (input.manifest.selection.catalogRevision > revision) return false;
    const scopes = input.manifest.scopes.filter(
      (s) => !input.scopeIds || input.scopeIds.includes(s.scopeId),
    );
    const scopeIds = [
      ...new Set(scopes.flatMap((s) => s.spatialScopeRefs.map((ref) => ref.reference.entityId))),
    ];
    const roles = input.manifest.selection.materialRoles.filter((role) => role !== "reference");
    const changes = await sql<{
      revision: number;
    }>`SELECT revision FROM business.project_material_catalog_changes
      WHERE project_id = ${input.projectId} AND revision > ${input.manifest.selection.catalogRevision}
      AND material_role IN (${roles.length ? sql.join(roles) : sql`NULL`})
      AND EXISTS (SELECT 1 FROM jsonb_array_elements(previous_spatial_scope_refs || spatial_scope_refs) s
          WHERE s->'reference'->>'entityId' IN (${scopeIds.length ? sql.join(scopeIds) : sql`NULL`})
          AND (change_kind <> 'scope-changed' OR NOT (
            EXISTS (SELECT 1 FROM jsonb_array_elements(previous_spatial_scope_refs) p
              WHERE p->'reference'->>'entityId' = s->'reference'->>'entityId')
            AND EXISTS (SELECT 1 FROM jsonb_array_elements(spatial_scope_refs) n
              WHERE n->'reference'->>'entityId' = s->'reference'->>'entityId')))) LIMIT 1`.execute(
      db,
    );
    if (changes.rows.length) return false;
    const candidates = input.manifest.sources.filter(
      (source) => source.kind !== "user-supplement" && source.kind !== "reference",
    );
    const sources: typeof candidates = [];
    for (const source of candidates) {
      if (input.scopeIds) {
        const materials = new PostgresMaterialStoreV1(db);
        const original = await materials.readOriginal(source.originalRef);
        if (!original) return false;
        const spatialRefs =
          source.kind === "project-fact"
            ? (await materials.readPlacement(original.materialId))?.spatialScopeRefs
            : ((
                await db
                  .selectFrom("business.material_adoptions")
                  .select("spatial_scope_refs")
                  .where("project_id", "=", input.projectId)
                  .where("adoption_id", "=", source.adoptionRef.entityId)
                  .where("revision", "=", Number(source.adoptionRef.versionId))
                  .executeTakeFirst()
              )?.spatial_scope_refs as unknown[] | undefined);
        if (!spatialRefs) return false;
        if (
          !spatialRefs.some((ref) =>
            scopeIds.includes(SpatialScopeRefV1Schema.parse(ref).reference.entityId),
          )
        )
          continue;
      }
      sources.push(source);
    }
    if (context)
      for (const source of [...sources].sort((a, b) =>
        JSON.stringify(a.parseResultRef.reference).localeCompare(
          JSON.stringify(b.parseResultRef.reference),
        ),
      )) {
        await sql`SELECT pg_advisory_xact_lock(hashtextextended(${JSON.stringify(["material-parse", source.parseResultRef.reference])}, 0))`.execute(
          db,
        );
      }
    for (const source of sources) {
      const corrected = await db
        .selectFrom("business.material_parse_corrections")
        .select("correction_id")
        .where("old_parse_id", "=", source.parseResultRef.reference.entityId)
        .where("old_parse_version_id", "=", source.parseResultRef.reference.versionId)
        .limit(1)
        .executeTakeFirst();
      if (corrected) return false;
    }
    return true;
  }

  async readImpacts(input: {
    projectId: string;
    requestId: string;
    authorization: AuthorizationContextV2;
    releaseRef?: KnowledgeReleaseRefV1;
    scopeId?: string;
    after?: string;
    limit?: number;
    pendingOnly?: boolean;
  }): Promise<ProjectRuleSourceImpactPageV1> {
    const authorization = await this.#verify(
      input.projectId,
      input.requestId,
      input.authorization,
      "knowledge-modeling.governance-read",
    );
    const limit = Math.min(50, Math.max(1, input.limit ?? 50));
    const query = this.options.db
      .selectFrom("business.project_rule_impacts")
      .selectAll()
      .where("project_id", "=", input.projectId)
      .$if(input.releaseRef !== undefined, (q) =>
        q
          .where("release_id", "=", input.releaseRef!.reference.entityId)
          .where("release_version_id", "=", input.releaseRef!.reference.versionId),
      )
      .$if(input.scopeId !== undefined, (q) => q.where("scope_id", "=", input.scopeId!))
      .$if(input.after !== undefined, (q) => q.where("impact_id", ">", input.after!))
      .orderBy(sql<boolean>`(resolution_release_ref IS NULL)`)
      .orderBy("impact_id");
    const pages = (input.pendingOnly ? [true] : [true, false]).map((pending) =>
      // 保留同一布尔表达式，避免 = false 被改写为 IS NOT NULL 后失去表达式索引。
      query
        .where(sql<boolean>`(resolution_release_ref IS NULL) = ANY(ARRAY[${pending}]::boolean[])`)
        .limit(limit + 1),
    );
    const { rows } = await sql<Selectable<PostgresDatabase["business.project_rule_impacts"]>>`
      SELECT impact.* FROM (${sql.join(
        pages.map((page) => sql`(${page})`),
        sql` UNION ALL `,
      )}) AS impact
      ORDER BY impact.impact_id LIMIT ${limit + 1}
    `.execute(this.options.db);
    const visible: typeof rows = [];
    const currentScopes = new Map<
      string,
      Awaited<ReturnType<PostgresLocalIdentityAccess["readCurrentSpatialScopeRef"]>>
    >();
    let scanned = 0;
    for (const row of rows.slice(0, limit)) {
      scanned++;
      const ranges = await this.options.db
        .selectFrom("business.project_rule_input_ranges")
        .select("spatial_scope_id")
        .distinct()
        .where("project_id", "=", row.project_id)
        .where("release_id", "=", row.release_id)
        .where("release_version_id", "=", row.release_version_id)
        .where("scope_id", "=", row.scope_id)
        .limit(128)
        .execute();
      if (!ranges.length) continue;
      const requestedSpatialScopeRefs = [];
      for (const range of ranges) {
        if (!currentScopes.has(range.spatial_scope_id))
          currentScopes.set(
            range.spatial_scope_id,
            await this.options.access.readCurrentSpatialScopeRef(
              input.projectId,
              range.spatial_scope_id,
            ),
          );
        const scope = currentScopes.get(range.spatial_scope_id);
        if (scope) requestedSpatialScopeRefs.push(scope);
      }
      if (requestedSpatialScopeRefs.length !== ranges.length) continue;
      try {
        const decision = await this.options.access.verify({
          projectId: input.projectId,
          invocationId: input.requestId,
          authorizationContextRef: authorization.authorizationContextRef,
          branch: "knowledge-modeling.governance-read",
          requestedSpatialScopeRefs,
          requestedSourceVersionRefs: [],
        });
        if (!decision.redacted) visible.push(row);
      } catch (error) {
        if (!(error instanceof AccessServiceError && error.details.code === "AUTHORIZATION_DENIED"))
          throw error;
      }
      if (visible.length === limit) break;
    }
    const items = visible.map((row) =>
      ProjectRuleSourceImpactV1Schema.parse({
        reference: { entityId: row.impact_id, versionId: "1" },
        projectId: row.project_id,
        sourceEventId: row.source_event_id,
        releaseRef: {
          kind: "knowledge-release",
          reference: { entityId: row.release_id, versionId: row.release_version_id },
        },
        scopeId: row.scope_id,
        ruleIds: row.rule_ids,
        reason: row.reason_code,
        severity: row.severity,
        previousSourceRefs: row.previous_source_refs,
        newSourceRefs: row.new_source_refs,
        ...(row.resolution_release_ref ? { resolutionReleaseRef: row.resolution_release_ref } : {}),
        recordedAt: new Date(row.recorded_at).toISOString(),
      }),
    );
    return {
      items,
      ...(scanned < rows.length ? { nextCursor: rows[scanned - 1]!.impact_id } : {}),
    };
  }

  async recordSourceImpacts(context: TransactionContextV1, event: DomainEventV1) {
    return recordProjectRuleSourceImpacts(context, event);
  }

  async #resolvePublishedImpacts(
    context: TransactionContextV1,
    input: { projectId: string; base?: KnowledgeReleaseRefV1; scopeIds: readonly string[] },
  ) {
    if (!input.base) return;
    const tx = getPostgresTransaction(context);
    let after: string | undefined;
    for (;;) {
      const rows = await tx
        .selectFrom("business.project_rule_impacts as i")
        .select([
          "i.impact_id",
          "i.project_id",
          "i.release_id",
          "i.release_version_id",
          "i.scope_id",
          "i.source_event",
        ])
        .where("i.project_id", "=", input.projectId)
        .where(
          sql<boolean>`EXISTS (
          SELECT 1 FROM business.knowledge_releases old
          JOIN business.knowledge_releases base ON base.project_id = old.project_id
            AND base.definition_id = old.definition_id AND base.definition_version_id = old.definition_version_id
          WHERE old.project_id = i.project_id AND old.release_id = i.release_id AND old.version_id = i.release_version_id
            AND base.release_id = ${input.base.reference.entityId} AND base.version_id = ${input.base.reference.versionId}
            AND old.effective_from <= base.effective_from)`,
        )
        .where("i.scope_id", "in", [...input.scopeIds])
        .where("i.resolution_release_ref", "is", null)
        .$if(after !== undefined, (q) => q.where("i.impact_id", ">", after!))
        .orderBy("i.impact_id")
        .limit(50)
        .execute();
      for (const row of rows) {
        if (!row.source_event) continue;
        const resolution = await findImpactResolution(
          context,
          row,
          DomainEventV1Schema.parse(row.source_event),
        );
        if (resolution)
          await tx
            .updateTable("business.project_rule_impacts")
            .set({ resolution_release_ref: jsonValue(resolution) })
            .where("impact_id", "=", row.impact_id)
            .execute();
      }
      if (rows.length < 50) break;
      after = rows.at(-1)!.impact_id;
    }
  }

  #now() {
    return (this.options.now?.() ?? new Date()).toISOString();
  }

  async #readPublicationBases(
    manifest: RuleCompilationManifestV1,
    sessionId: string,
    authorization: AuthorizationContextV2,
    requestId: string,
    branch: "knowledge-modeling.governance-read" | "knowledge-modeling.submit-revision",
    context?: TransactionContextV1,
  ) {
    if (!this.options.governance) {
      if (manifest.publicationBase)
        this.#fail("BUSINESS_BLOCKED", requestId, "publication-base-reader-unavailable");
      return undefined;
    }
    const base = manifest.publicationBase;
    const project = await this.options.governance.readCompilationPublicationBase({
      projectId: authorization.projectId,
      requestId,
      authorization,
      branch,
      ...(context ? { context } : {}),
      definitionType: "project-rule-set",
      subjectKey: sessionId,
      ...(base?.projectRuleReleaseRef ? { releaseRef: base.projectRuleReleaseRef } : {}),
    });
    await this.options.governance.readCompilationPublicationBase({
      projectId: authorization.projectId,
      requestId,
      authorization,
      branch,
      ...(context ? { context } : {}),
      definitionType: "structured-scoring-rule",
      subjectKey: "",
      ...(base?.scoringRuleReleaseRef ? { releaseRef: base.scoringRuleReleaseRef } : {}),
    });
    if (!project) return undefined;
    const requiredAction =
      branch === "knowledge-modeling.submit-revision"
        ? "submit-rule-and-knowledge-revision"
        : "read-project-business-facts";
    const document = ProjectRuleSetDocumentV1Schema.parse(
      await this.#readArtifact(
        project.candidateArtifactRef,
        authorization,
        requestId,
        "knowledge-modeling.project-rule-set",
        requiredAction,
      ),
    );
    const row = await this.options.db
      .selectFrom("business.rule_compilation_revisions")
      .select("revision_record")
      .where("project_id", "=", authorization.projectId)
      .where("revision_id", "=", document.reference.entityId)
      .where("version_id", "=", document.reference.versionId)
      .executeTakeFirst();
    const revision = row ? RuleCompilationRevisionV1Schema.parse(row.revision_record) : undefined;
    if (!revision || revision.sessionRef.reference.entityId !== sessionId)
      this.#fail("BUSINESS_BLOCKED", requestId, "publication-base-inventory-unavailable");
    const inventory = RuleClauseInventoryV1Schema.parse(
      await this.#readArtifact(
        revision.clauseInventoryArtifactRef,
        authorization,
        requestId,
        "knowledge-modeling.project-rule-clause-inventory",
        requiredAction,
      ),
    );
    if (
      document.projectId !== authorization.projectId ||
      !isDeepStrictEqual(document.clauseInventoryRef, inventory.reference) ||
      (manifest.clauseInventoryBaselineRef &&
        !isDeepStrictEqual(manifest.clauseInventoryBaselineRef, inventory.reference))
    )
      this.#fail("BUSINESS_BLOCKED", requestId, "publication-base-inventory-mismatch");
    return { document, inventory };
  }

  async #assertSources(
    manifest: RuleCompilationManifestV1,
    authorization: AuthorizationContextV2,
    requestId: string,
  ) {
    const materialIds = new Set<string>();
    for (const source of manifest.sources) {
      if (source.kind === "user-supplement") continue;
      const materials = this.options.materials;
      if (!materials) this.#fail("BUSINESS_BLOCKED", requestId, "source-verification-unavailable");
      const material = await materials.reader.read({
        principal: { actorId: authorization.actorId },
        invocationId: `${requestId}:${source.sourceId}:material`,
        originalRef: source.originalRef,
        parseResultRef: source.parseResultRef,
      });
      materialIds.add(material.original.materialId);
      if (
        material.parseResult?.status !== "succeeded" ||
        (material.original.ownerScope.kind === "project" &&
          material.original.ownerScope.projectId !== authorization.projectId) ||
        (source.kind === "project-fact" && material.original.ownerScope.kind !== "project")
      )
        this.#fail("BUSINESS_BLOCKED", requestId, "source-unavailable");
      if (
        source.kind === "project-fact" &&
        !(await materials.catalog.readMetadata(
          material.original.materialId,
          source.metadataRevision,
        ))
      )
        this.#fail("BUSINESS_BLOCKED", requestId, "source-metadata-unavailable");
      if (source.kind === "project-fact") {
        const placement = await new PostgresMaterialStoreV1(this.options.db).readPlacement(
          material.original.materialId,
        );
        if (!placement || placement.status !== "active")
          this.#fail("BUSINESS_BLOCKED", requestId, "source-placement-unavailable");
      }
      if (
        material.original.ownerScope.kind === "system" &&
        !("publicationRef" in source && source.publicationRef)
      )
        this.#fail("BUSINESS_BLOCKED", requestId, "source-unpublished");
      if (source.kind === "adopted-standard") {
        if (material.original.ownerScope.kind !== "system")
          this.#fail("BUSINESS_BLOCKED", requestId, "source-adoption-changed");
        const adoption = await materials.adoptions.readAdoption(
          authorization.projectId,
          source.adoptionRef.entityId,
        );
        if (
          !adoption ||
          String(adoption.revision) !== source.adoptionRef.versionId ||
          adoption.status !== "active" ||
          Date.parse(adoption.validFrom) > Date.parse(this.#now()) ||
          !isDeepStrictEqual(adoption.originalRef, source.originalRef) ||
          !isDeepStrictEqual(adoption.publicationRef, source.publicationRef)
        )
          this.#fail("BUSINESS_BLOCKED", requestId, "source-adoption-changed");
      }
      if ("publicationRef" in source && source.publicationRef) {
        const publication = await materials.publications.readPublication(source.publicationRef);
        if (
          !publication ||
          publication.status !== "published" ||
          !isDeepStrictEqual(publication.originalRef, source.originalRef)
        )
          this.#fail("BUSINESS_BLOCKED", requestId, "source-withdrawn");
      }
    }
    if (manifest.selection.selectedMaterialIds.some((id) => !materialIds.has(id)))
      this.#fail("BUSINESS_BLOCKED", requestId, "selected-source-not-frozen");
  }

  #execute(command: AtomicCommandV1, handler: TransactionHandlerV1) {
    let domainFailure: ReturnType<typeof ModuleErrorV1Schema.parse> | undefined;
    let internalFailure: unknown;
    return this.options.transactionUnit
      .execute(command, async (context) => {
        try {
          return await handler(context);
        } catch (error) {
          internalFailure = error;
          const parsed = ModuleErrorV1Schema.safeParse(error);
          if (parsed.success) domainFailure = parsed.data;
          throw error;
        }
      })
      .catch((error: unknown) => {
        throw domainFailure ?? internalFailure ?? error;
      });
  }

  #fail(
    code: "AUTHORIZATION_DENIED" | "STALE_VERSION" | "BUSINESS_BLOCKED" | "ENTITY_NOT_FOUND",
    requestId: string,
    target: string,
    requiredAction: ActionV1 = "submit-rule-and-knowledge-revision",
  ): never {
    const common = {
      code,
      retryable: false,
      stageCode: "project-rule.session",
      causalRunId: requestId,
      occurredAt: this.#now(),
    };
    throw ModuleErrorV1Schema.parse(
      code === "AUTHORIZATION_DENIED"
        ? {
            ...common,
            category: "authorization",
            requiredActions: [requiredAction],
            authorizationPolicyRef: ACCESS_POLICY_REF_V1,
          }
        : code === "BUSINESS_BLOCKED"
          ? {
              ...common,
              category: "business-blocked",
              blockerKind: target,
              blockerRef: {
                kind: "rule-compilation-session",
                reference: { entityId: target, versionId: "1" },
              },
            }
          : {
              ...common,
              category: code === "STALE_VERSION" ? "concurrency" : "not-found",
              targetRef: {
                kind: "rule-compilation-session",
                reference: { entityId: target, versionId: "1" },
              },
            },
    );
  }

  async #verify(
    projectId: string,
    requestId: string,
    authorization: AuthorizationContextV2,
    branch: ModuleBranchV1,
  ) {
    if (authorization.projectId !== projectId)
      this.#fail(
        "AUTHORIZATION_DENIED",
        requestId,
        projectId,
        requiredActionsForBranchV1(branch)[0],
      );
    const decision = await this.options.access.verify({
      authorizationContextRef: authorization.authorizationContextRef,
      invocationId: requestId,
      projectId,
      branch,
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
      requestedAt: this.#now(),
    });
    if (
      decision.redacted ||
      decision.context.projectId !== projectId ||
      decision.context.actorId !== authorization.actorId
    )
      this.#fail(
        "AUTHORIZATION_DENIED",
        requestId,
        projectId,
        requiredActionsForBranchV1(branch)[0],
      );
    return decision.context;
  }

  async #readArtifact(
    ref: ContentArtifactRefV1,
    authorization: AuthorizationContextV2,
    requestId: string,
    purposeCode: string,
    /** 本次读凭哪个动作授权：必须与调用方已复验的分支动作一致，不由本方法推断。 */
    requiredAction: ActionV1,
  ): Promise<unknown> {
    const readId = `rule-compilation-read:${sha256CanonicalJson({
      requestId,
      ref,
      purposeCode,
      authorizationContextRef: authorization.authorizationContextRef,
    })}`;
    const handle = await this.options.artifacts.open(
      ArtifactReadRequestV1Schema.parse({
        schemaVersion: "1",
        requestId: readId,
        idempotencyKey: readId,
        artifactRef: ref,
        projectId: authorization.projectId,
        actorId: authorization.actorId,
        requestedAt: authorization.decidedAt,
        purposeCode,
        requiredAction,
        authorization,
      }),
    );
    const chunks: Uint8Array[] = [];
    let size = 0;
    void handle.completed.catch(() => undefined);
    for await (const chunk of handle.content) {
      size += chunk.byteLength;
      if (size > 16 * 1024 * 1024)
        throw new RangeError("rule compilation artifact exceeds read limit");
      chunks.push(chunk);
    }
    await handle.completed;
    return JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)),
    ) as unknown;
  }

  async readSession(input: {
    projectId: string;
    sessionId: string;
    requestId: string;
    authorization: AuthorizationContextV2;
  }) {
    await this.#verify(
      input.projectId,
      input.requestId,
      input.authorization,
      "knowledge-modeling.governance-read",
    );
    const row = await this.options.db
      .selectFrom("business.rule_compilation_sessions")
      .selectAll()
      .where("project_id", "=", input.projectId)
      .where("session_id", "=", input.sessionId)
      .executeTakeFirst();
    return row ? sessionFrom(row) : undefined;
  }

  /** 对外读取在固定候选窗口内筛选，正文页始终绑定不可变修订。 */
  async readCompilation(input: {
    projectId: string;
    requestId: string;
    authorization: AuthorizationContextV2;
    query: RuleCompilationQueryV1;
    readSourceLabel(
      source: Exclude<ProjectRuleSourceV1, { kind: "user-supplement" }>,
    ): Promise<string | undefined>;
    readSource(
      source: Exclude<ProjectRuleSourceV1, { kind: "user-supplement" }>,
      options: {
        offset: number;
        limit: number;
        segmentId?: string;
        tableId?: string;
        rowOffset?: number;
      },
    ): Promise<{
      blocks: import("@riskflow/contracts/engineering-workspace").SourceDocumentBlockV1[];
      nextOffset?: number;
    }>;
    readAttempt?(sessionId: string): Promise<
      | {
          workflowRunRef: import("@riskflow/contracts/ports").WorkflowRunRefV1;
          agentTaskRef?: import("@riskflow/contracts/ports").AgentTaskRefV1;
        }
      | undefined
    >;
  }) {
    const query = RuleCompilationQueryV1Schema.parse(input.query);
    const authorization = await this.#verify(
      input.projectId,
      input.requestId,
      input.authorization,
      "knowledge-modeling.governance-read",
    );
    const { cursor: cursorValue, ...selection } =
      "cursor" in query ? query : { ...query, cursor: undefined };
    const binding = {
      projectId: input.projectId,
      actorId: authorization.actorId,
      query: selection,
    };
    let position: unknown;
    if (cursorValue) {
      try {
        const decoded = JSON.parse(Buffer.from(cursorValue, "base64url").toString("utf8"));
        if (!isDeepStrictEqual(decoded.binding, binding)) throw new Error("binding");
        position = decoded.position;
      } catch {
        this.#fail("BUSINESS_BLOCKED", input.requestId, "compilation-cursor-invalid");
      }
    }
    const encode = (next: string | number) =>
      Buffer.from(JSON.stringify({ binding, position: next })).toString("base64url");
    const result = (value: unknown) => RuleCompilationResultV1Schema.parse(value);
    const manifestFor = async (ref: ContentArtifactRefV1) => {
      const manifest = RuleCompilationManifestV1Schema.parse(
        await this.#readArtifact(
          ref,
          authorization,
          input.requestId,
          "knowledge-modeling.project-rule-manifest",
          "read-project-business-facts",
        ),
      );
      const scopes = await this.resolveAccessScopes(
        input.projectId,
        input.requestId,
        manifest.scopes.flatMap((scope) => scope.spatialScopeRefs),
      );
      const decision = await this.options.access.verify({
        projectId: input.projectId,
        authorizationContextRef: authorization.authorizationContextRef,
        invocationId: input.requestId,
        branch: "knowledge-modeling.governance-read",
        requestedSpatialScopeRefs: scopes,
        requestedSourceVersionRefs: [],
        requestedAt: this.#now(),
      });
      if (decision.redacted) this.#fail("AUTHORIZATION_DENIED", input.requestId, input.projectId);
      return manifest;
    };
    if (query.kind === "list" || query.kind === "read-impact") {
      if (position !== undefined && typeof position !== "string")
        this.#fail("BUSINESS_BLOCKED", input.requestId, "compilation-cursor-invalid");
      if (query.kind === "read-impact") {
        const page = await this.readImpacts({
          ...input,
          authorization,
          limit: 50,
          pendingOnly: query.pendingOnly,
          ...(query.releaseRef ? { releaseRef: query.releaseRef } : {}),
          ...(query.scopeId ? { scopeId: query.scopeId } : {}),
          ...(position ? { after: position as string } : {}),
        });
        const items = page.items.slice(0, query.limit);
        const next =
          page.items.length > query.limit ? items.at(-1)!.reference.entityId : page.nextCursor;
        return result({ kind: "impacts", items, ...(next ? { nextCursor: encode(next) } : {}) });
      }
      const rows = await this.options.db
        .selectFrom("business.rule_compilation_sessions")
        .selectAll()
        .where("project_id", "=", input.projectId)
        .$if(position !== undefined, (q) => q.where("session_id", ">", position as string))
        .orderBy("session_id")
        .limit(51)
        .execute();
      const items = [];
      let scanned = 0;
      for (const row of rows.slice(0, 50)) {
        scanned++;
        try {
          await manifestFor(ContentArtifactRefV1Schema.parse(row.input_manifest_ref));
        } catch (cause) {
          const code =
            cause instanceof AccessServiceError
              ? cause.details.code
              : typeof cause === "object" && cause !== null && "code" in cause
                ? cause.code
                : undefined;
          if (
            code === "AUTHORIZATION_DENIED" ||
            (typeof cause === "object" &&
              cause !== null &&
              "details" in cause &&
              (cause.details as { code?: string }).code === "ARTIFACT_ACCESS_DENIED")
          )
            continue;
          throw cause;
        }
        items.push(sessionFrom(row));
        if (items.length === query.limit) break;
      }
      return result({
        kind: "sessions",
        items,
        ...(scanned < rows.length ? { nextCursor: encode(rows[scanned - 1]!.session_id) } : {}),
      });
    }
    const session = await this.readSession({ ...input, authorization, sessionId: query.sessionId });
    if (!session) this.#fail("AUTHORIZATION_DENIED", input.requestId, query.sessionId);
    if (query.kind === "read-session") {
      await manifestFor(session.inputManifestRef);
      const row = await this.options.db
        .selectFrom("business.rule_compilation_revisions")
        .select("revision_record")
        .where("project_id", "=", input.projectId)
        .where("session_id", "=", query.sessionId)
        .orderBy("recorded_at", "desc")
        .orderBy("revision_id", "desc")
        .limit(1)
        .executeTakeFirst();
      const revision = row ? RuleCompilationRevisionV1Schema.parse(row.revision_record) : undefined;
      const attempt = await input.readAttempt?.(query.sessionId);
      return result({
        kind: "session",
        session,
        ...(revision ? { latestRevision: revision } : {}),
        ...(attempt ??
          (revision
            ? { workflowRunRef: revision.workflowRunRef, agentTaskRef: revision.agentTaskRef }
            : {})),
      });
    }
    const revision = await this.readRevision({
      ...input,
      authorization,
      reference: query.draftRef,
    });
    if (!revision || revision.sessionRef.reference.entityId !== query.sessionId)
      this.#fail("AUTHORIZATION_DENIED", input.requestId, query.sessionId);
    const manifest = await manifestFor(revision.inputManifestRef);
    const loadDraft = async (ref: RuleCompilationRevisionV1) => ({
      document: ProjectRuleDraftDocumentV1Schema.parse(
        await this.#readArtifact(
          ref.draftArtifactRef,
          authorization,
          input.requestId,
          "knowledge-modeling.project-rule-draft",
          "read-project-business-facts",
        ),
      ),
      inventory: RuleClauseInventoryV1Schema.parse(
        await this.#readArtifact(
          ref.clauseInventoryArtifactRef,
          authorization,
          input.requestId,
          "knowledge-modeling.project-rule-clause-inventory",
          "read-project-business-facts",
        ),
      ),
    });
    const { document, inventory } = await loadDraft(revision);
    if (
      document.projectId !== input.projectId ||
      !isDeepStrictEqual(document.reference, query.draftRef) ||
      !isDeepStrictEqual(document.clauseInventoryRef, inventory.reference)
    )
      this.#fail("BUSINESS_BLOCKED", input.requestId, "compilation-draft-binding");
    if (
      position !== undefined &&
      (typeof position !== "number" || !Number.isSafeInteger(position) || position < 0)
    )
      this.#fail("BUSINESS_BLOCKED", input.requestId, "compilation-cursor-invalid");
    const offset = (position as number | undefined) ?? 0;
    const page = <T>(values: readonly T[]) => ({
      items: values.slice(offset, offset + query.limit),
      ...(offset + query.limit < values.length ? { nextCursor: encode(offset + query.limit) } : {}),
    });
    if (query.kind === "read-source") {
      const source = document.sources.find((value) => value.sourceId === query.sourceId);
      if (!source || !manifest.sources.some((value) => isDeepStrictEqual(value, source)))
        this.#fail("AUTHORIZATION_DENIED", input.requestId, query.sourceId);
      if (source.kind === "user-supplement")
        return result({
          kind: "source",
          sourceId: source.sourceId,
          content: source.content,
          blocks: [],
        });
      const sourcePage = await input.readSource(source, {
        offset,
        limit: query.limit,
        ...(query.segmentId ? { segmentId: query.segmentId } : {}),
        ...(query.tableId ? { tableId: query.tableId } : {}),
        ...(query.rowOffset === undefined ? {} : { rowOffset: query.rowOffset }),
      });
      return result({
        kind: "source",
        sourceId: source.sourceId,
        blocks: sourcePage.blocks,
        ...(sourcePage.nextOffset === undefined
          ? {}
          : { nextCursor: encode(sourcePage.nextOffset) }),
      });
    }
    if (query.kind === "read-coverage")
      return result({
        kind: "coverage",
        ...page(
          document.coverage.filter(
            (value) =>
              (!query.sourceId || value.sourceId === query.sourceId) &&
              (!query.scopeId || value.scopeIds.includes(query.scopeId)),
          ),
        ),
      });
    if (query.kind === "read-diff") {
      let base:
        | {
            document: import("@riskflow/contracts/project-rules").ProjectRuleDraftDocumentV1;
            inventory: RuleClauseInventoryV1;
          }
        | undefined;
      if (revision.baseRevisionRef) {
        const prior = await this.readRevision({
          ...input,
          authorization,
          reference: revision.baseRevisionRef,
        });
        if (!prior || prior.sessionRef.reference.entityId !== query.sessionId)
          this.#fail("BUSINESS_BLOCKED", input.requestId, "compilation-diff-base");
        await manifestFor(prior.inputManifestRef);
        base = await loadDraft(prior);
      } else if (manifest.publicationBase?.projectRuleReleaseRef)
        base = await this.#readPublicationBases(
          manifest,
          query.sessionId,
          authorization,
          input.requestId,
          "knowledge-modeling.governance-read",
        );
      const changes: RuleCompilationDiffV1[] = [];
      const compare = <T>(
        kind: "member" | "clause" | "source" | "coverage" | "scope",
        before: readonly T[],
        after: readonly T[],
        key: (item: T) => string,
      ) => {
        const left = new Map(before.map((value) => [key(value), value]));
        const right = new Map(after.map((value) => [key(value), value]));
        for (const id of [...new Set([...left.keys(), ...right.keys()])].sort()) {
          const old = left.get(id),
            value = right.get(id);
          if (isDeepStrictEqual(old, value)) continue;
          const reason =
            kind === "clause"
              ? inventory.changes.find((change) => change.clauseId === id)?.reason
              : undefined;
          changes.push(
            RuleCompilationDiffV1Schema.parse({
              kind,
              key: id,
              change: old === undefined ? "added" : value === undefined ? "removed" : "changed",
              ...(old === undefined ? {} : { before: old }),
              ...(value === undefined ? {} : { after: value }),
              ...(reason ? { reason } : {}),
            }),
          );
        }
      };
      compare("member", base?.document.members ?? [], document.members, (value) => value.ruleId);
      compare(
        "clause",
        base?.inventory.clauses ?? [],
        inventory.clauses,
        (value) => value.clauseId,
      );
      compare("source", base?.document.sources ?? [], document.sources, (value) => value.sourceId);
      compare(
        "coverage",
        base?.document.coverage ?? [],
        document.coverage,
        (value) => value.coverageId,
      );
      compare(
        "scope",
        base?.document.availableScopes ?? [],
        document.availableScopes,
        (value) => value.scopeId,
      );
      return result({ kind: "diff", ...page(changes) });
    }
    const validation = ProjectRuleValidationResultV1Schema.parse(
      await this.#readArtifact(
        revision.validationRef,
        authorization,
        input.requestId,
        "knowledge-modeling.project-rule-validation",
        "read-project-business-facts",
      ),
    );
    const sections = {
      members: document.members,
      clauses: inventory.clauses,
      sources: document.sources,
      issues: document.issues,
      scopes: document.availableScopes,
      configuration: document.configurationRefs,
      findings: validation.findings,
      changes: inventory.changes,
    };
    if (query.section === "header") {
      const published = await sql<{ scope_id: string }>`
        SELECT DISTINCT r.scope_id
        FROM business.project_rule_publication_batches b
        CROSS JOIN LATERAL jsonb_array_elements(b.release_refs) AS rel
        JOIN business.project_rule_input_ranges r
          ON r.release_id = rel #>> '{reference,entityId}'
          AND r.release_version_id = rel #>> '{reference,versionId}'
        WHERE b.project_id = ${input.projectId} AND r.project_id = b.project_id
          AND b.session_id = ${query.sessionId} AND b.revision_id = ${query.draftRef.entityId}
          AND b.revision_version_id = ${query.draftRef.versionId}
        LIMIT 512`.execute(this.options.db);
      const pending = new Map<string, number>();
      const blocked = new Set<string>();
      for (const issue of document.issues) {
        if (issue.status !== "open") continue;
        for (const id of issue.scopeIds) {
          pending.set(id, (pending.get(id) ?? 0) + 1);
          if (issue.reason !== "missing-input") blocked.add(id);
        }
      }
      for (const finding of validation.findings) {
        if (finding.code === "missing-input") continue;
        if (!finding.scopeIds.length) {
          for (const id of pending.keys()) blocked.add(id);
          break;
        }
        for (const id of finding.scopeIds) blocked.add(id);
      }
      return result({
        kind: "draft",
        draftRef: query.draftRef,
        data: {
          section: "header",
          publishedScopeIds: published.rows.map((row) => row.scope_id),
          issueReview: [...pending].map(([scopeId, count]) => ({
            scopeId,
            required: blocked.has(scopeId) ? null : count,
          })),
          reference: document.reference,
          projectId: document.projectId,
          projectRevisionRef: document.projectRevisionRef,
          applicabilitySnapshotRef: document.applicabilitySnapshotRef,
          ...(manifest.processModelReleaseRef
            ? { processModelReleaseRef: manifest.processModelReleaseRef }
            : {}),
          clauseInventoryRef: document.clauseInventoryRef,
          counts: Object.fromEntries(
            Object.entries(sections).map(([key, values]) => [key, values.length]),
          ),
        },
      });
    }
    if (query.section === "sources") {
      const sources = page(document.sources);
      const sourceLabels = [];
      for (const source of sources.items) {
        if (source.kind === "user-supplement") continue;
        if (!manifest.sources.some((value) => isDeepStrictEqual(value, source)))
          this.#fail("AUTHORIZATION_DENIED", input.requestId, source.sourceId);
        const fileName = await input.readSourceLabel(source);
        sourceLabels.push({ sourceId: source.sourceId, ...(fileName ? { fileName } : {}) });
      }
      return result({
        kind: "draft",
        draftRef: query.draftRef,
        data: { section: "sources", ...sources, sourceLabels },
      });
    }
    return result({
      kind: "draft",
      draftRef: query.draftRef,
      data: { section: query.section, ...page<unknown>(sections[query.section]) },
    });
  }

  async readRevision(input: {
    projectId: string;
    reference: VersionReference;
    requestId: string;
    authorization: AuthorizationContextV2;
  }) {
    await this.#verify(
      input.projectId,
      input.requestId,
      input.authorization,
      "knowledge-modeling.governance-read",
    );
    const row = await this.options.db
      .selectFrom("business.rule_compilation_revisions")
      .select("revision_record")
      .where("project_id", "=", input.projectId)
      .where("revision_id", "=", input.reference.entityId)
      .where("version_id", "=", input.reference.versionId)
      .executeTakeFirst();
    return row ? RuleCompilationRevisionV1Schema.parse(row.revision_record) : undefined;
  }

  async assertScoringCandidate(input: {
    projectId: string;
    requestId: string;
    authorization: AuthorizationContextV2;
    provenance: ProjectRuleScoringProvenanceV1;
    artifactRef: ContentArtifactRefV1;
  }): Promise<void> {
    const row = await this.options.db
      .selectFrom("business.rule_compilation_revisions")
      .select("revision_record")
      .where("project_id", "=", input.projectId)
      .where("revision_id", "=", input.provenance.draftRef.reference.entityId)
      .where("version_id", "=", input.provenance.draftRef.reference.versionId)
      .executeTakeFirst();
    const revision = row ? RuleCompilationRevisionV1Schema.parse(row.revision_record) : undefined;
    if (
      input.authorization.projectId !== input.projectId ||
      !revision ||
      revision.status !== "ready" ||
      !isDeepStrictEqual(revision.sessionRef, input.provenance.sessionRef) ||
      !isDeepStrictEqual(revision.agentTaskRef, input.provenance.agentTaskRef) ||
      !isDeepStrictEqual(
        revision.clauseInventoryArtifactRef,
        input.provenance.clauseInventoryArtifactRef,
      ) ||
      !isDeepStrictEqual(revision.validationRef, input.provenance.validationArtifactRef) ||
      !(revision.scoringCandidateArtifacts ?? []).some((item) =>
        isDeepStrictEqual(item.artifactRef, input.artifactRef),
      )
    )
      this.#fail("BUSINESS_BLOCKED", input.requestId, "compilation-scoring-mismatch");
  }

  /** 冻结输入取当前登记事实，调用方不能用一组自报反馈替代会话内容。 */
  async readPreparation(input: {
    projectId: string;
    sessionId: string;
    expectedRevision: number;
    requestId: string;
    authorization: AuthorizationContextV2;
  }) {
    const session = await this.readSession(input);
    if (!session) this.#fail("ENTITY_NOT_FOUND", input.requestId, input.sessionId);
    if (session.revision !== input.expectedRevision)
      this.#fail("STALE_VERSION", input.requestId, input.sessionId);
    const feedback = await this.options.db
      .selectFrom("business.rule_compilation_feedback")
      .select("feedback_artifact_ref")
      .where("project_id", "=", input.projectId)
      .where("session_id", "=", input.sessionId)
      .where("session_revision", "<=", input.expectedRevision)
      .orderBy("session_revision", "asc")
      .limit(10001)
      .execute();
    if (feedback.length > 10000)
      this.#fail("BUSINESS_BLOCKED", input.requestId, "compilation-feedback-limit");
    const baseRevision = session.currentDraftRef
      ? await this.readRevision({ ...input, reference: session.currentDraftRef })
      : undefined;
    if (session.currentDraftRef && !baseRevision)
      this.#fail("BUSINESS_BLOCKED", input.requestId, "compilation-base-unavailable");
    const previous = await this.options.db
      .selectFrom("business.rule_compilation_revisions")
      .select("revision_record")
      .where("project_id", "=", input.projectId)
      .where("session_id", "=", input.sessionId)
      .orderBy(
        sql<number>`(revision_record->'sessionRef'->'reference'->>'versionId')::integer`,
        "desc",
      )
      .limit(1)
      .executeTakeFirst();
    const previousRevision = previous
      ? RuleCompilationRevisionV1Schema.parse(previous.revision_record)
      : undefined;
    const manifest = RuleCompilationManifestV1Schema.parse(
      await this.#readArtifact(
        session.inputManifestRef,
        input.authorization,
        input.requestId,
        "knowledge-modeling.project-rule-manifest",
        "read-project-business-facts",
      ),
    );
    const publishedBase = await this.#readPublicationBases(
      manifest,
      input.sessionId,
      input.authorization,
      input.requestId,
      "knowledge-modeling.governance-read",
    );
    return {
      session,
      manifest,
      ...(publishedBase ? { publishedBase } : {}),
      feedbackRefs: feedback.map((row) =>
        ContentArtifactRefV1Schema.parse(row.feedback_artifact_ref),
      ),
      ...(baseRevision ? { baseRevision } : {}),
      ...(previousRevision ? { previousRevision } : {}),
    };
  }

  /** 工件由上游按来源权限登记；此处读取正文核对后只把引用写入协作事务。 */
  async mutate(input: {
    projectId: string;
    command: RuleCompilationCommandV1;
    authorization: AuthorizationContextV2;
    artifactRef: ContentArtifactRefV1;
  }) {
    const command = RuleCompilationCommandV1Schema.parse(input.command);
    const action = command.action;
    if (
      action.kind !== "create-session" &&
      action.kind !== "submit-feedback" &&
      action.kind !== "request-source-revision"
    )
      this.#fail("BUSINESS_BLOCKED", command.commandId, "not-a-session-mutation");
    const authorization = await this.#verify(
      input.projectId,
      command.commandId,
      input.authorization,
      "knowledge-modeling.submit-revision",
    );
    const artifactRef = ContentArtifactRefV1Schema.parse(input.artifactRef);
    const body = await this.#readArtifact(
      artifactRef,
      authorization,
      command.commandId,
      action.kind === "submit-feedback"
        ? "knowledge-modeling.project-rule-feedback"
        : "knowledge-modeling.project-rule-manifest",
      requiredActionsForBranchV1("knowledge-modeling.submit-revision")[0],
    );
    if (action.kind === "submit-feedback") {
      if (
        !isDeepStrictEqual(body, {
          sessionId: action.sessionId,
          expectedRevision: action.expectedRevision,
          feedback: action.feedback,
        })
      )
        this.#fail("BUSINESS_BLOCKED", command.commandId, "feedback-artifact-mismatch");
    } else {
      if (!isDeepStrictEqual(RuleCompilationManifestV1Schema.parse(body), action.manifest))
        this.#fail("BUSINESS_BLOCKED", command.commandId, "manifest-artifact-mismatch");
      await this.#assertSources(action.manifest, authorization, command.commandId);
    }
    const sessionId = action.kind === "create-session" ? command.commandId : action.sessionId;
    const receipt = await this.#execute(
      {
        projectId: input.projectId,
        commandKind: "knowledge.project-rule-session.v1",
        commandId: command.commandId,
        idempotencyKey: command.idempotencyKey,
        actorRef: authorization.actorId,
        authorizationContextRef: authorization.authorizationContextRef,
        issuedAt: command.issuedAt,
        payload: JSON.parse(JSON.stringify({ command, artifactRef })) as JsonObject,
      },
      async (context) => {
        const tx = getPostgresTransaction(context);
        await this.options.artifactReferences.assertUsable(context, {
          schemaVersion: "1",
          artifactRef,
          projectId: input.projectId,
          authorization,
          requiredAction: "submit-rule-and-knowledge-revision",
          purposeCode:
            action.kind === "submit-feedback"
              ? "knowledge-modeling.project-rule-feedback"
              : "knowledge-modeling.project-rule-manifest",
        });
        await sql`SELECT pg_advisory_xact_lock(hashtextextended(${JSON.stringify([input.projectId, sessionId])}, 0))`.execute(
          tx,
        );
        const current = await tx
          .selectFrom("business.rule_compilation_sessions")
          .selectAll()
          .where("project_id", "=", input.projectId)
          .where("session_id", "=", sessionId)
          .executeTakeFirst();
        const recordedAt = this.#now();
        if (action.kind !== "submit-feedback") {
          if (
            action.manifest.selection.catalogRevision !==
            (await new PostgresMaterialStoreV1(tx).readCatalogRevision(input.projectId))
          )
            this.#fail("STALE_VERSION", command.commandId, "source-selection-changed");
          if (
            !(await this.assertManifestCurrent(
              { projectId: input.projectId, manifest: action.manifest },
              context,
            ))
          )
            this.#fail("STALE_VERSION", command.commandId, "source-selection-changed");
        }
        if (action.kind !== "submit-feedback")
          await this.#readPublicationBases(
            action.manifest,
            sessionId,
            authorization,
            command.commandId,
            "knowledge-modeling.submit-revision",
            context,
          );
        if (action.kind === "create-session") {
          if (current) this.#fail("STALE_VERSION", command.commandId, sessionId);
          await tx
            .insertInto("business.rule_compilation_sessions")
            .values({
              session_id: sessionId,
              project_id: input.projectId,
              revision: 1,
              input_manifest_ref: artifactRef,
              current_draft_ref: null,
              created_by: authorization.actorId,
              created_at: recordedAt,
              updated_at: recordedAt,
            })
            .execute();
        } else {
          if (!current) this.#fail("ENTITY_NOT_FOUND", command.commandId, sessionId);
          if (current.revision !== action.expectedRevision)
            this.#fail("STALE_VERSION", command.commandId, sessionId);
          if (action.kind === "submit-feedback")
            await tx
              .insertInto("business.rule_compilation_feedback")
              .values({
                feedback_id: command.commandId,
                project_id: input.projectId,
                session_id: sessionId,
                session_revision: current.revision + 1,
                feedback_artifact_ref: artifactRef,
                recorded_by: authorization.actorId,
                recorded_at: recordedAt,
              })
              .execute();
          await tx
            .updateTable("business.rule_compilation_sessions")
            .set({
              revision: current.revision + 1,
              updated_at: recordedAt,
              ...(action.kind === "request-source-revision"
                ? { input_manifest_ref: artifactRef }
                : {}),
            })
            .where("session_id", "=", sessionId)
            .where("project_id", "=", input.projectId)
            .execute();
        }
        const reference = {
          kind: "rule-compilation-session" as const,
          reference: { entityId: sessionId, versionId: String((current?.revision ?? 0) + 1) },
        };
        return {
          resultRef: reference,
          events: [],
          audit: {
            auditEntryId: randomUUID(),
            projectId: input.projectId,
            actorRef: authorization.actorId,
            action: `knowledge.project-rule.${action.kind}`,
            targetRef: reference,
            authorizationContextRef: authorization.authorizationContextRef,
            version: reference.reference,
            occurredAt: command.issuedAt,
            recordedAt,
            commandId: command.commandId,
            idempotencyKey: command.idempotencyKey,
          },
        };
      },
    );
    return receipt;
  }

  async confirmAndPublish(input: {
    projectId: string;
    command: RuleCompilationCommandV1;
    authorization: AuthorizationContextV2;
    authorize(requestId: string, branch: ModuleBranchV1): Promise<AuthorizationContextV2>;
  }) {
    const command = RuleCompilationCommandV1Schema.parse(input.command);
    const action = command.action;
    if (action.kind !== "confirm-and-publish")
      this.#fail("BUSINESS_BLOCKED", command.commandId, "not-a-confirmation");
    const authorization = await this.#verify(
      input.projectId,
      command.commandId,
      input.authorization,
      "knowledge-modeling.publish-approved-release",
    );
    if (
      authorization.invocation.kind !== "human" ||
      !this.options.governance ||
      !this.options.scoring
    )
      this.#fail("BUSINESS_BLOCKED", command.commandId, "confirmation-unavailable");
    const row = await this.options.db
      .selectFrom("business.rule_compilation_revisions")
      .select("revision_record")
      .where("project_id", "=", input.projectId)
      .where("session_id", "=", action.sessionId)
      .where("revision_id", "=", action.draftRef.entityId)
      .where("version_id", "=", action.draftRef.versionId)
      .executeTakeFirst();
    const revision = row ? RuleCompilationRevisionV1Schema.parse(row.revision_record) : undefined;
    if (
      !revision ||
      revision.status !== "ready" ||
      !isDeepStrictEqual(action.inputManifestRef, revision.inputManifestRef)
    )
      this.#fail("BUSINESS_BLOCKED", command.commandId, "draft-not-ready");
    const read = (ref: ContentArtifactRefV1, purpose: string) =>
      this.#readArtifact(
        ref,
        authorization,
        command.commandId,
        purpose,
        requiredActionsForBranchV1("knowledge-modeling.publish-approved-release")[0],
      );
    const draft = ProjectRuleDraftDocumentV1Schema.parse(
      await read(revision.draftArtifactRef, "knowledge-modeling.project-rule-draft"),
    );
    const inventory = RuleClauseInventoryV1Schema.parse(
      await read(
        revision.clauseInventoryArtifactRef,
        "knowledge-modeling.project-rule-clause-inventory",
      ),
    );
    const manifest = RuleCompilationManifestV1Schema.parse(
      await read(revision.inputManifestRef, "knowledge-modeling.project-rule-manifest"),
    );
    await this.#assertSources(manifest, authorization, command.commandId);
    let baseline: RuleClauseInventoryV1 | undefined;
    if (manifest.clauseInventoryBaselineRef && revision.baseRevisionRef) {
      const baseRevision = await this.readRevision({
        projectId: input.projectId,
        reference: revision.baseRevisionRef,
        requestId: command.commandId,
        authorization: await input.authorize(
          command.commandId,
          "knowledge-modeling.governance-read",
        ),
      });
      if (baseRevision)
        baseline = RuleClauseInventoryV1Schema.parse(
          await read(
            baseRevision.clauseInventoryArtifactRef,
            "knowledge-modeling.project-rule-clause-inventory",
          ),
        );
    }
    if (
      !isDeepStrictEqual(action.clauseInventoryRef, inventory.reference) ||
      !action.selectedArtifactRefs.some((ref) => isDeepStrictEqual(ref, revision.draftArtifactRef))
    )
      this.#fail("BUSINESS_BLOCKED", command.commandId, "confirmation-selection-mismatch");
    const candidates = revision.scoringCandidateArtifacts ?? [];
    if (
      action.selectedArtifactRefs.some(
        (ref) =>
          !isDeepStrictEqual(ref, revision.draftArtifactRef) &&
          !candidates.some((candidate) => isDeepStrictEqual(candidate.artifactRef, ref)),
      )
    )
      this.#fail("BUSINESS_BLOCKED", command.commandId, "confirmation-selection-mismatch");
    const selectedCandidates = candidates.filter((item) =>
      action.selectedArtifactRefs.some((ref) => isDeepStrictEqual(ref, item.artifactRef)),
    );
    const candidateRules = new Map();
    const candidateBodies = new Map<
      string,
      ReturnType<typeof StructuredScoringRuleDocumentV1Schema.parse>
    >();
    for (const item of selectedCandidates) {
      const artifactKey = JSON.stringify(item.artifactRef);
      let body = candidateBodies.get(artifactKey);
      if (!body) {
        body = StructuredScoringRuleDocumentV1Schema.parse(
          await read(item.artifactRef, "knowledge-modeling.structured-scoring-rule"),
        );
        candidateBodies.set(artifactKey, body);
      }
      const member = body.members.find((member) =>
        isDeepStrictEqual(member.rule.ruleVersion, item.candidateRef),
      );
      if (!member)
        this.#fail("BUSINESS_BLOCKED", command.commandId, "confirmation-candidate-mismatch");
      candidateRules.set(
        JSON.stringify([item.candidateRef.entityId, item.candidateRef.versionId]),
        member.rule,
      );
    }
    const scopeIds = new Set(action.availableScopes.map((scope) => scope.scopeId));
    if (
      scopeIds.size !== action.availableScopes.length ||
      action.availableScopes.some(
        (scope) => !manifest.scopes.some((original) => isDeepStrictEqual(original, scope)),
      )
    )
      this.#fail("BUSINESS_BLOCKED", command.commandId, "confirmation-scope-mismatch");
    const decisions = new Set(action.resolvedIssueIds);
    const reviewedScopes = new Set<string>();
    if (decisions.size !== (action.resolvedIssueIds?.length ?? 0))
      this.#fail("BUSINESS_BLOCKED", command.commandId, "confirmation-selection-mismatch");
    const selectedDraft = ProjectRuleDraftDocumentV1Schema.parse({
      ...draft,
      availableScopes: action.availableScopes,
      members: draft.members.flatMap((member) => {
        const selected = member.scopeIds.filter((id) => scopeIds.has(id));
        return selected.length ? [{ ...member, scopeIds: selected }] : [];
      }),
      coverage: draft.coverage.flatMap((item) => {
        const selected = item.scopeIds.filter((id) => scopeIds.has(id));
        return selected.length ? [{ ...item, scopeIds: selected }] : [];
      }),
      issues: draft.issues.flatMap((item) => {
        const selected = item.scopeIds.filter((id) => scopeIds.has(id));
        if (!selected.length) return [];
        if (item.status === "open") {
          if (item.reason !== "missing-input" || !decisions.delete(item.issueId))
            this.#fail("BUSINESS_BLOCKED", command.commandId, "selected-scope-not-ready");
          for (const id of selected) reviewedScopes.add(id);
          return [
            { ...item, scopeIds: selected, status: "resolved" as const, resolution: action.reason },
          ];
        }
        return [{ ...item, scopeIds: selected }];
      }),
    });
    if (decisions.size)
      this.#fail("BUSINESS_BLOCKED", command.commandId, "confirmation-selection-mismatch");
    if (
      revision.readyScopeIds &&
      [...scopeIds].some((id) => !revision.readyScopeIds!.includes(id) && !reviewedScopes.has(id))
    )
      this.#fail("BUSINESS_BLOCKED", command.commandId, "selected-scope-not-ready");
    const scoringReadId = `${command.commandId}:scoring-read`;
    const scoringAuthorization = await input.authorize(
      scoringReadId,
      "knowledge-modeling.assessment-basis",
    );
    const selectionArtifactRef = await this.#writeArtifact({
      projectId: input.projectId,
      commandId: `${command.commandId}:selection`,
      authorization,
      requiredAction: requiredActionsForBranchV1("knowledge-modeling.publish-approved-release")[0],
      purpose: "knowledge-modeling.project-rule-selection",
      value: action,
      parents: [
        revision.draftArtifactRef,
        revision.clauseInventoryArtifactRef,
        revision.inputManifestRef,
        ...action.selectedArtifactRefs,
      ],
    });
    const outerCommand: AtomicCommandV1 = {
      projectId: input.projectId,
      commandId: command.commandId,
      idempotencyKey: command.idempotencyKey,
      commandKind: "knowledge.project-rule-confirm-and-publish.v1",
      actorRef: authorization.actorId,
      authorizationContextRef: authorization.authorizationContextRef,
      issuedAt: command.issuedAt,
      payload: JSON.parse(JSON.stringify(command)) as JsonObject,
    };
    return this.#execute(outerCommand, async (context) => {
      const tx = getPostgresTransaction(context);
      if (
        !(await this.assertManifestCurrent(
          {
            projectId: input.projectId,
            manifest,
            scopeIds: action.availableScopes.map((scope) => scope.scopeId),
          },
          context,
        ))
      )
        this.#fail("STALE_VERSION", command.commandId, "source-selection-changed");
      await sql`SELECT pg_advisory_xact_lock(hashtextextended(${JSON.stringify([input.projectId, action.sessionId])}, 0))`.execute(
        tx,
      );
      const session = await tx
        .selectFrom("business.rule_compilation_sessions")
        .selectAll()
        .where("project_id", "=", input.projectId)
        .where("session_id", "=", action.sessionId)
        .executeTakeFirst();
      if (
        !session ||
        session.revision !== action.expectedRevision ||
        !isDeepStrictEqual(session.current_draft_ref, action.draftRef) ||
        !isDeepStrictEqual(session.input_manifest_ref, action.inputManifestRef)
      )
        this.#fail("STALE_VERSION", command.commandId, action.sessionId);
      const baselineReadId = `${command.commandId}:publication-base`;
      const publishedBase = await this.#readPublicationBases(
        manifest,
        action.sessionId,
        await input.authorize(baselineReadId, "knowledge-modeling.governance-read"),
        baselineReadId,
        "knowledge-modeling.governance-read",
        context,
      );
      const baselineInventory = publishedBase?.inventory ?? baseline;
      const prepared = await prepareProjectRuleDocument({
        document: selectedDraft,
        inventory,
        manifest,
        ...(baselineInventory ? { baseline: baselineInventory } : {}),
        requestId: scoringReadId,
        authorization: scoringAuthorization,
        scoring: this.options.scoring!,
        scoringCandidates: candidateRules,
      });
      if (prepared.readiness.scopes.some((scope) => scopeIds.has(scope.scopeId) && !scope.ready))
        this.#fail("BUSINESS_BLOCKED", command.commandId, "selected-scope-not-ready");
      const auditEntryId = randomUUID();
      const releases: KnowledgeReleaseRefV1[] = [];
      const events: DomainEventV1[] = [];
      const publishedCandidates = new Map<
        string,
        { releaseRef: KnowledgeReleaseRefV1; memberRef: VersionReference }
      >();
      const publish = async (
        artifactRef: ContentArtifactRefV1,
        definitionType: "structured-scoring-rule" | "project-rule-set",
        suffix: string,
      ) => {
        const requestId = `${command.commandId}:${suffix}`;
        const result = await this.options.governance!.appendConfirmedProjectRevision(context, {
          reason: action.reason,
          outerCommand,
          submitCommand: {
            kind: "submit-revision",
            projectId: input.projectId,
            actorId: authorization.actorId,
            commandId: requestId,
            idempotencyKey: requestId,
            issuedAt: command.issuedAt,
            authorization: await input.authorize(requestId, "knowledge-modeling.submit-revision"),
            payload: {
              definitionType,
              candidateArtifactRef: artifactRef,
              ...((
                definitionType === "project-rule-set"
                  ? manifest.publicationBase?.projectRuleReleaseRef
                  : manifest.publicationBase?.scoringRuleReleaseRef
              )
                ? {
                    baseReleaseRef:
                      definitionType === "project-rule-set"
                        ? manifest.publicationBase!.projectRuleReleaseRef
                        : manifest.publicationBase!.scoringRuleReleaseRef,
                  }
                : {}),
              ...(definitionType === "project-rule-set" ? { subjectKey: action.sessionId } : {}),
              evidenceReferences: inventory.clauses
                .filter((clause) => clause.scopeIds.some((id) => scopeIds.has(id)))
                .map((clause) => ({
                  kind: "project-rule-clause" as const,
                  clauseInventoryRef: inventory.reference,
                  clauseId: clause.clauseId,
                })),
            },
          },
          publicationAuthorization: await input.authorize(
            requestId,
            "knowledge-modeling.publish-approved-release",
          ),
          auditEntryId,
        });
        releases.push(result.releaseRef);
        events.push(...result.events);
        return result.releaseRef;
      };
      const scoringReleases = new Map<string, KnowledgeReleaseRefV1>();
      for (const [index, item] of selectedCandidates.entries()) {
        const artifactKey = JSON.stringify(item.artifactRef);
        const releaseRef =
          scoringReleases.get(artifactKey) ??
          (await publish(item.artifactRef, "structured-scoring-rule", `score:${index}`));
        scoringReleases.set(artifactKey, releaseRef);
        publishedCandidates.set(
          JSON.stringify([item.candidateRef.entityId, item.candidateRef.versionId]),
          { releaseRef, memberRef: item.candidateRef },
        );
      }
      const resolved = resolveProjectRuleDraft({ document: selectedDraft, publishedCandidates });
      const document = ProjectRuleSetDocumentV1Schema.parse({
        ...resolved,
        members: resolved.members.map((member) => {
          if (
            (member.purpose !== "objective-scoring" && member.purpose !== "judgment-scoring") ||
            !isDeepStrictEqual(
              member.scoringRuleReleaseRef,
              manifest.publicationBase?.scoringRuleReleaseRef,
            )
          )
            return member;
          const retained = [...candidateBodies.entries()].filter(([, body]) =>
            body.members.some((candidate) =>
              isDeepStrictEqual(candidate.rule.ruleVersion, member.scoringRuleMemberRef),
            ),
          );
          if (retained.length !== 1) return member;
          const releaseRef = scoringReleases.get(retained[0]![0]);
          return releaseRef ? { ...member, scoringRuleReleaseRef: releaseRef } : member;
        }),
      });
      const formalArtifactRef = await this.#writeArtifact({
        projectId: input.projectId,
        commandId: `${command.commandId}:formal`,
        authorization,
        requiredAction: requiredActionsForBranchV1(
          "knowledge-modeling.publish-approved-release",
        )[0],
        purpose: "knowledge-modeling.project-rule-set",
        value: document,
        parents: [selectionArtifactRef, revision.draftArtifactRef, ...action.selectedArtifactRefs],
      });
      const resultRef = await publish(formalArtifactRef, "project-rule-set", "rules");
      const sources = new Map(document.sources.map((source) => [source.sourceId, source]));
      for (const member of document.members) {
        const references = member.sourceIds.flatMap((id) => {
          const source = sources.get(id)!;
          if (source.kind === "user-supplement")
            return [
              {
                kind: "user-supplement",
                reference: { entityId: source.sourceId, versionId: source.recordedAt },
              },
            ];
          return [
            source.originalRef,
            source.parseResultRef,
            ...(source.kind === "adopted-standard"
              ? [{ kind: "material-adoption", reference: source.adoptionRef }]
              : []),
            ...(source.kind === "project-fact"
              ? [
                  {
                    kind: "material-metadata",
                    reference: {
                      entityId: source.originalRef.reference.entityId,
                      versionId: String(source.metadataRevision),
                    },
                  },
                ]
              : []),
            ...("publicationRef" in source && source.publicationRef ? [source.publicationRef] : []),
          ];
        });
        if (member.purpose === "objective-scoring" || member.purpose === "judgment-scoring")
          references.push(member.scoringRuleReleaseRef, {
            kind: "scoring-rule-member",
            reference: member.scoringRuleMemberRef,
          });
        const dependencies = member.scopeIds.flatMap((scopeId) =>
          references.map((ref) => ({
            project_id: input.projectId,
            release_id: resultRef.reference.entityId,
            release_version_id: resultRef.reference.versionId,
            rule_id: member.ruleId,
            source_kind: ref.kind,
            source_entity_id: ref.reference.entityId,
            source_version_id: ref.reference.versionId,
            scope_id: scopeId,
          })),
        );
        for (let offset = 0; offset < dependencies.length; offset += 500)
          await tx
            .insertInto("business.project_rule_source_dependencies")
            .values(dependencies.slice(offset, offset + 500))
            .onConflict((conflict) => conflict.doNothing())
            .execute();
      }
      for (const scope of action.availableScopes) {
        const ranges = scope.spatialScopeRefs.flatMap((spatial) =>
          manifest.selection.materialRoles.map((role) => ({
            project_id: input.projectId,
            release_id: resultRef.reference.entityId,
            release_version_id: resultRef.reference.versionId,
            scope_id: scope.scopeId,
            spatial_scope_id: spatial.reference.entityId,
            material_role: role,
            catalog_revision: manifest.selection.catalogRevision,
            members_indexed: true,
            input_manifest_ref: revision.inputManifestRef,
          })),
        );
        for (let offset = 0; offset < ranges.length; offset += 500)
          await tx
            .insertInto("business.project_rule_input_ranges")
            .values(ranges.slice(offset, offset + 500))
            .onConflict((conflict) => conflict.doNothing())
            .execute();
      }
      const materialStore = new PostgresMaterialStoreV1(tx);
      for (const scope of action.availableScopes) {
        const scopeIds = new Set(scope.spatialScopeRefs.map((ref) => ref.reference.entityId));
        for (const source of manifest.sources) {
          if (source.kind === "user-supplement") continue;
          const original = await materialStore.readOriginal(source.originalRef);
          if (!original) this.#fail("BUSINESS_BLOCKED", command.commandId, "source-unavailable");
          const role = source.kind;
          let belongs = source.kind === "reference";
          if (source.kind === "project-fact") {
            const placement = await materialStore.readPlacement(original.materialId);
            belongs =
              placement?.status === "active" &&
              placement.spatialScopeRefs.some((ref) => scopeIds.has(ref.reference.entityId));
          } else if (source.kind === "adopted-standard") {
            const adoption = await tx
              .selectFrom("business.material_adoptions")
              .select("spatial_scope_refs")
              .where("project_id", "=", input.projectId)
              .where("adoption_id", "=", source.adoptionRef.entityId)
              .where("revision", "=", Number(source.adoptionRef.versionId))
              .executeTakeFirst();
            belongs =
              Array.isArray(adoption?.spatial_scope_refs) &&
              adoption.spatial_scope_refs.some((ref) =>
                scopeIds.has(SpatialScopeRefV1Schema.parse(ref).reference.entityId),
              );
          }
          if (!belongs) continue;
          await tx
            .insertInto("business.project_rule_input_members")
            .values({
              project_id: input.projectId,
              release_id: resultRef.reference.entityId,
              release_version_id: resultRef.reference.versionId,
              scope_id: scope.scopeId,
              material_id: original.materialId,
              source_id: source.sourceId,
              material_role: role,
              original_ref: jsonValue(source.originalRef),
              parse_result_ref: jsonValue(source.parseResultRef),
              metadata_revision: source.kind === "project-fact" ? source.metadataRevision : null,
              adoption_ref:
                source.kind === "adopted-standard" ? jsonValue(source.adoptionRef) : null,
              publication_ref:
                "publicationRef" in source && source.publicationRef
                  ? jsonValue(source.publicationRef)
                  : null,
              explicitly_selected: manifest.selection.selectedMaterialIds.includes(
                original.materialId,
              ),
            })
            .execute();
        }
      }
      await tx
        .insertInto("business.project_rule_publication_batches")
        .values({
          batch_id: command.commandId,
          project_id: input.projectId,
          session_id: action.sessionId,
          revision_id: action.draftRef.entityId,
          revision_version_id: action.draftRef.versionId,
          selection_artifact_ref: selectionArtifactRef,
          decision_refs: sql<JsonValue>`'[]'::jsonb`,
          release_refs: sql<JsonValue>`${JSON.stringify(releases)}::jsonb`,
          audit_entry_id: auditEntryId,
        })
        .execute();
      await this.#resolvePublishedImpacts(context, {
        projectId: input.projectId,
        ...(manifest.publicationBase?.projectRuleReleaseRef
          ? { base: manifest.publicationBase.projectRuleReleaseRef }
          : {}),
        scopeIds: [...scopeIds],
      });
      events.push(
        DomainEventV1Schema.parse({
          schemaVersion: "1",
          eventId: randomUUID(),
          eventVersion: 1,
          projectId: input.projectId,
          aggregateRef: resultRef,
          occurredAt: command.issuedAt,
          recordedAt: this.#now(),
          causationId: command.commandId,
          correlationId: revision.workflowRunRef.reference.entityId,
          producerCommandId: command.commandId,
          idempotencyKey: command.idempotencyKey,
          authorizationContextRef: authorization.authorizationContextRef,
          auditTrailRef: {
            kind: "audit-trail",
            reference: { entityId: auditEntryId, versionId: resultRef.reference.versionId },
          },
          eventType: "knowledge.project-rule-set-published.v1",
          payload: { releaseRef: resultRef, draftRef: action.draftRef, scopeIds: [...scopeIds] },
        }),
      );
      return {
        resultRef,
        audit: {
          auditEntryId,
          projectId: input.projectId,
          actorRef: authorization.actorId,
          authorizationContextRef: authorization.authorizationContextRef,
          action: "knowledge.project-rule.confirm-and-publish",
          targetRef: resultRef,
          version: resultRef.reference,
          occurredAt: command.issuedAt,
          recordedAt: this.#now(),
          commandId: command.commandId,
          idempotencyKey: command.idempotencyKey,
        },
        events: events.map((event) => ({
          ...event,
          producerCommandId: command.commandId,
          idempotencyKey: command.idempotencyKey,
          authorizationContextRef: authorization.authorizationContextRef,
          auditTrailRef: {
            kind: "audit-trail" as const,
            reference: { entityId: auditEntryId, versionId: resultRef.reference.versionId },
          },
        })),
      };
    });
  }

  async #writeArtifact(input: {
    projectId: string;
    commandId: string;
    authorization: AuthorizationContextV2;
    purpose: string;
    value: unknown;
    parents: ContentArtifactRefV1[];
    /** 本次写凭哪个动作授权：必须与调用方已复验的分支动作一致，不由本方法推断。 */
    requiredAction: ActionV1;
  }) {
    const writeId = `${input.commandId}:${sha256CanonicalJson(input.value)}`;
    const result = await this.options.artifacts.put(
      {
        schemaVersion: "1",
        commandId: writeId,
        idempotencyKey: writeId,
        projectId: input.projectId,
        actorId: input.authorization.actorId,
        authorization: input.authorization,
        requiredAction: input.requiredAction,
        issuedAt: input.authorization.decidedAt,
        artifactId: writeId,
        artifactKind: "content",
        purposeCode: input.purpose,
        mediaType: "application/json",
        parentArtifactRefs: input.parents,
        evidenceReferences: [],
        additionalSpatialScopeRefs: [],
        additionalSourceAccessGrantRefs: [],
      },
      (async function* () {
        yield new TextEncoder().encode(JSON.stringify(input.value));
      })(),
    );
    return ContentArtifactRefV1Schema.parse(result.artifactRef);
  }

  async appendRevision(input: {
    projectId: string;
    commandId: string;
    expectedRevision: number;
    revision: RuleCompilationRevisionV1;
    authorization: AuthorizationContextV2;
    workflowAuthorization: AuthorizationContextV2;
  }) {
    const revision = RuleCompilationRevisionV1Schema.parse(input.revision);
    const authorization = await this.#verify(
      input.projectId,
      input.commandId,
      input.authorization,
      "knowledge-modeling.submit-revision",
    );
    const task = await this.options.tasks.getTask(revision.agentTaskRef);
    if (
      !task ||
      task.envelope.projectId !== input.projectId ||
      task.envelope.taskType !== "project-rule-compilation" ||
      task.envelope.actorId !== authorization.actorId ||
      task.state.cancelRequested ||
      !isDeepStrictEqual(task.envelope.parentRunRef, revision.workflowRunRef)
    )
      this.#fail("BUSINESS_BLOCKED", input.commandId, "compilation-run-task-unavailable");
    if (
      revision.status === "ready"
        ? task.state.status !== "completed" ||
          task.state.resultRef?.status !== "completed" ||
          !("candidateRef" in task.state.resultRef) ||
          !isDeepStrictEqual(task.state.resultRef.candidateRef, {
            kind: "project-rule-draft",
            reference: revision.reference,
          })
        : task.state.status !== "terminal-failure"
    )
      this.#fail("BUSINESS_BLOCKED", input.commandId, "compilation-task-not-terminal");
    if (
      input.workflowAuthorization.projectId !== input.projectId ||
      input.workflowAuthorization.actorId !== authorization.actorId
    )
      this.#fail("AUTHORIZATION_DENIED", input.commandId, "compilation-run-task-unavailable");
    const run = await this.options.runs.readLatestRunState({
      projectId: input.projectId,
      runId: revision.workflowRunRef.reference.entityId,
      actorId: authorization.actorId,
      requestedAt: this.#now(),
      invocationId: input.commandId,
      authorization: input.workflowAuthorization,
    });
    if (
      !run ||
      run.state.entryMode !== "project-rule-compilation" ||
      !run.state.graphVersion ||
      !isDeepStrictEqual(
        workflowRunIdentityFor({
          projectId: input.projectId,
          entryMode: run.state.entryMode,
          entryIdentity: run.state.entryIdentity,
          graphVersion: run.state.graphVersion,
        }).runRef,
        revision.workflowRunRef,
      )
    )
      this.#fail("BUSINESS_BLOCKED", input.commandId, "compilation-run-task-unavailable");
    const frozen = ProjectRuleCompilationInputSnapshotSchema.parse(
      await this.#readArtifact(
        ContentArtifactRefV1Schema.parse(task.envelope.frozenInputRef),
        authorization,
        input.commandId,
        "knowledge-modeling.project-rule-input-snapshot",
        requiredActionsForBranchV1("knowledge-modeling.submit-revision")[0],
      ),
    );
    if (
      !isDeepStrictEqual(frozen.workflowRunRef, revision.workflowRunRef) ||
      !isDeepStrictEqual(frozen.compilationSessionRef, revision.sessionRef) ||
      !isDeepStrictEqual(frozen.inputManifestRef, revision.inputManifestRef) ||
      !isDeepStrictEqual(frozen.feedbackRefs, revision.feedbackRefs)
    )
      this.#fail("BUSINESS_BLOCKED", input.commandId, "compilation-input-mismatch");
    if (revision.sessionRef.reference.versionId !== String(input.expectedRevision))
      this.#fail("STALE_VERSION", input.commandId, revision.sessionRef.reference.entityId);
    const [draftBody, inventoryBody, validationBody] = await Promise.all([
      this.#readArtifact(
        revision.draftArtifactRef,
        authorization,
        input.commandId,
        "knowledge-modeling.project-rule-draft",
        requiredActionsForBranchV1("knowledge-modeling.submit-revision")[0],
      ),
      this.#readArtifact(
        revision.clauseInventoryArtifactRef,
        authorization,
        input.commandId,
        "knowledge-modeling.project-rule-clause-inventory",
        requiredActionsForBranchV1("knowledge-modeling.submit-revision")[0],
      ),
      this.#readArtifact(
        revision.validationRef,
        authorization,
        input.commandId,
        "knowledge-modeling.project-rule-validation",
        requiredActionsForBranchV1("knowledge-modeling.submit-revision")[0],
      ),
    ]);
    const draft = ProjectRuleDraftDocumentV1Schema.parse(draftBody);
    const inventory = RuleClauseInventoryV1Schema.parse(inventoryBody);
    const validation = ProjectRuleValidationResultV1Schema.parse(validationBody);
    if (
      draft.projectId !== input.projectId ||
      inventory.projectId !== input.projectId ||
      !isDeepStrictEqual(draft.reference, revision.reference) ||
      !isDeepStrictEqual(draft.clauseInventoryRef, inventory.reference) ||
      !isDeepStrictEqual(draft.projectRevisionRef, frozen.projectRevisionRef) ||
      (revision.status === "ready" && !validation.valid)
    )
      this.#fail("BUSINESS_BLOCKED", input.commandId, "compilation-artifact-mismatch");
    const scoringArtifacts = revision.scoringCandidateArtifacts ?? [];
    const scoringKeys = new Set(scoringArtifacts.map((item) => JSON.stringify(item.candidateRef)));
    if (scoringKeys.size !== scoringArtifacts.length)
      this.#fail("BUSINESS_BLOCKED", input.commandId, "compilation-scoring-duplicate");
    const scoringBodies = new Map<
      string,
      ReturnType<typeof StructuredScoringRuleDocumentV1Schema.parse>
    >();
    for (const item of scoringArtifacts) {
      const artifactKey = JSON.stringify(item.artifactRef);
      let scoring = scoringBodies.get(artifactKey);
      if (!scoring) {
        scoring = StructuredScoringRuleDocumentV1Schema.parse(
          await this.#readArtifact(
            item.artifactRef,
            authorization,
            input.commandId,
            "knowledge-modeling.structured-scoring-rule",
            requiredActionsForBranchV1("knowledge-modeling.submit-revision")[0],
          ),
        );
        scoringBodies.set(artifactKey, scoring);
      }
      if (
        !("compilation" in scoring) ||
        !scoring.members.some((member) =>
          isDeepStrictEqual(member.rule.ruleVersion, item.candidateRef),
        ) ||
        !isDeepStrictEqual(scoring.compilation.draftRef.reference, revision.reference) ||
        !isDeepStrictEqual(scoring.compilation.agentTaskRef, revision.agentTaskRef) ||
        !isDeepStrictEqual(scoring.compilation.sessionRef, revision.sessionRef) ||
        !isDeepStrictEqual(
          scoring.compilation.clauseInventoryArtifactRef,
          revision.clauseInventoryArtifactRef,
        ) ||
        !isDeepStrictEqual(scoring.compilation.clauseInventoryRef, inventory.reference) ||
        !isDeepStrictEqual(scoring.compilation.validationArtifactRef, revision.validationRef) ||
        !isDeepStrictEqual(scoring.compilation.inputManifestRef, revision.inputManifestRef)
      )
        this.#fail("BUSINESS_BLOCKED", input.commandId, "compilation-scoring-mismatch");
    }
    if (
      draft.members.some(
        (member) =>
          "scoringCandidateRef" in member &&
          !scoringKeys.has(JSON.stringify(member.scoringCandidateRef)),
      )
    )
      this.#fail("BUSINESS_BLOCKED", input.commandId, "compilation-scoring-unavailable");
    const sessionId = revision.sessionRef.reference.entityId;
    return this.#execute(
      {
        projectId: input.projectId,
        commandKind: "knowledge.project-rule-append-revision.v1",
        commandId: input.commandId,
        idempotencyKey: input.commandId,
        actorRef: authorization.actorId,
        authorizationContextRef: authorization.authorizationContextRef,
        issuedAt: revision.requestedAt,
        payload: JSON.parse(
          JSON.stringify({ revision, expectedRevision: input.expectedRevision }),
        ) as JsonObject,
      },
      async (context) => {
        const tx = getPostgresTransaction(context);
        for (const [artifactRef, purposeCode] of [
          [revision.draftArtifactRef, "knowledge-modeling.project-rule-draft"],
          [revision.clauseInventoryArtifactRef, "knowledge-modeling.project-rule-clause-inventory"],
          [revision.inputManifestRef, "knowledge-modeling.project-rule-manifest"],
          [revision.validationRef, "knowledge-modeling.project-rule-validation"],
          ...[
            ...new Map(
              scoringArtifacts.map((item) => [JSON.stringify(item.artifactRef), item.artifactRef]),
            ).values(),
          ].map((ref) => [ref, "knowledge-modeling.structured-scoring-rule"] as const),
          ...revision.feedbackRefs.map(
            (ref) => [ref, "knowledge-modeling.project-rule-feedback"] as const,
          ),
        ] as const)
          await this.options.artifactReferences.assertUsable(context, {
            schemaVersion: "1",
            artifactRef,
            projectId: input.projectId,
            authorization,
            requiredAction: "submit-rule-and-knowledge-revision",
            purposeCode,
          });
        await sql`SELECT pg_advisory_xact_lock(hashtextextended(${JSON.stringify([input.projectId, sessionId])}, 0))`.execute(
          tx,
        );
        const session = await tx
          .selectFrom("business.rule_compilation_sessions")
          .selectAll()
          .where("project_id", "=", input.projectId)
          .where("session_id", "=", sessionId)
          .executeTakeFirst();
        if (!session) this.#fail("ENTITY_NOT_FOUND", input.commandId, sessionId);
        if (
          session.revision !== input.expectedRevision ||
          !isDeepStrictEqual(session.input_manifest_ref, revision.inputManifestRef) ||
          !isDeepStrictEqual(session.current_draft_ref ?? undefined, revision.baseRevisionRef)
        )
          this.#fail("STALE_VERSION", input.commandId, sessionId);
        const recordedAt = this.#now();
        await tx
          .insertInto("business.rule_compilation_revisions")
          .values({
            revision_id: revision.reference.entityId,
            version_id: revision.reference.versionId,
            project_id: input.projectId,
            session_id: sessionId,
            draft_artifact_ref: revision.draftArtifactRef,
            input_manifest_ref: revision.inputManifestRef,
            revision_record: JSON.parse(JSON.stringify({ ...revision, recordedAt })) as JsonValue,
            workflow_run_ref: revision.workflowRunRef,
            status: revision.status,
            recorded_at: recordedAt,
          })
          .execute();
        await tx
          .updateTable("business.rule_compilation_sessions")
          .set({
            revision: session.revision + 1,
            updated_at: recordedAt,
            ...(revision.status === "ready" ? { current_draft_ref: revision.reference } : {}),
          })
          .where("session_id", "=", sessionId)
          .where("project_id", "=", input.projectId)
          .execute();
        const targetRef = { kind: "project-rule-draft" as const, reference: revision.reference };
        return {
          resultRef: targetRef,
          events: [],
          audit: {
            auditEntryId: randomUUID(),
            projectId: input.projectId,
            actorRef: authorization.actorId,
            authorizationContextRef: authorization.authorizationContextRef,
            action: "knowledge.project-rule.revision-recorded",
            targetRef,
            version: revision.reference,
            occurredAt: revision.completedAt,
            recordedAt,
            commandId: input.commandId,
            idempotencyKey: input.commandId,
          },
        };
      },
    );
  }
}

export class PostgresProjectRuleSourceUsageReaderV1 implements ProjectRuleSourceUsageReaderV1 {
  constructor(
    private readonly options: {
      db: Kysely<PostgresDatabase>;
      access: Pick<PostgresLocalIdentityAccess, "verify" | "readCurrentSpatialScopeRef">;
    },
  ) {}

  async readRuleUsage(input: Parameters<ProjectRuleSourceUsageReaderV1["readRuleUsage"]>[0]) {
    if (
      input.authorization.projectId !== input.projectId ||
      !Number.isInteger(input.limit) ||
      input.limit < 1 ||
      input.limit > 50
    )
      throw new TypeError("RULE_USAGE_INPUT_INVALID");
    const { db, access } = this.options;
    const decision = await access.verify({
      projectId: input.projectId,
      invocationId: input.requestId,
      authorizationContextRef: input.authorization.authorizationContextRef,
      branch: "knowledge-modeling.governance-read",
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
    });
    if (decision.redacted) throw new TypeError("RULE_USAGE_AUTHORIZATION_DENIED");
    const selected = await sql<{
      release_id: string;
      release_version_id: string;
      scope_id: string;
    }>`
      WITH matched AS (
        SELECT release_id, release_version_id, scope_id FROM business.project_rule_input_members
          WHERE project_id = ${input.projectId} AND material_id = ${input.materialId}
            AND parse_result_ref = ${JSON.stringify(input.parseResultRef)}::jsonb
        UNION SELECT release_id, release_version_id, scope_id FROM business.project_rule_source_dependencies
          WHERE project_id = ${input.projectId} AND source_kind = 'material-parse-result'
            AND source_entity_id = ${input.parseResultRef.reference.entityId}
            AND source_version_id = ${input.parseResultRef.reference.versionId}
      ) SELECT * FROM matched
      ${input.after ? sql`WHERE (release_id, release_version_id, scope_id) > (${sql.join(input.after)})` : sql``}
      ORDER BY release_id, release_version_id, scope_id LIMIT ${input.limit + 1}`.execute(db);
    const items: { releaseRef: KnowledgeReleaseRefV1; scopeId: string; ruleIds: string[] }[] = [];
    for (const row of selected.rows.slice(0, input.limit)) {
      const ranges = await db
        .selectFrom("business.project_rule_input_ranges")
        .select("spatial_scope_id")
        .distinct()
        .where("project_id", "=", input.projectId)
        .where("release_id", "=", row.release_id)
        .where("release_version_id", "=", row.release_version_id)
        .where("scope_id", "=", row.scope_id)
        .limit(129)
        .execute();
      if (!ranges.length || ranges.length > 128) continue;
      const scopes = await Promise.all(
        ranges.map((range) =>
          access.readCurrentSpatialScopeRef(input.projectId, range.spatial_scope_id),
        ),
      );
      if (scopes.some((scope) => scope === undefined)) continue;
      try {
        const visible = await access.verify({
          projectId: input.projectId,
          invocationId: input.requestId,
          authorizationContextRef: decision.context.authorizationContextRef,
          branch: "knowledge-modeling.governance-read",
          requestedSpatialScopeRefs: scopes.filter(
            (scope): scope is SpatialScopeRefV1 => scope !== undefined,
          ),
          requestedSourceVersionRefs: [],
        });
        if (visible.redacted) continue;
      } catch (error) {
        if (error instanceof AccessServiceError && error.details.code === "AUTHORIZATION_DENIED")
          continue;
        throw error;
      }
      const rules = await db
        .selectFrom("business.project_rule_source_dependencies")
        .select("rule_id")
        .distinct()
        .where("project_id", "=", input.projectId)
        .where("release_id", "=", row.release_id)
        .where("release_version_id", "=", row.release_version_id)
        .where("scope_id", "=", row.scope_id)
        .where("source_kind", "=", "material-parse-result")
        .where("source_entity_id", "=", input.parseResultRef.reference.entityId)
        .where("source_version_id", "=", input.parseResultRef.reference.versionId)
        .orderBy("rule_id")
        .limit(10001)
        .execute();
      if (rules.length > 10000)
        throw ModuleErrorV1Schema.parse({
          code: "BUSINESS_BLOCKED",
          category: "business-blocked",
          retryable: false,
          stageCode: "project-rule.source-usage",
          occurredAt: new Date().toISOString(),
          causalRunId: input.requestId,
          blockerKind: "rule-usage-limit-exceeded",
          blockerRef: {
            kind: "knowledge-release",
            reference: { entityId: row.release_id, versionId: row.release_version_id },
          },
        });
      items.push({
        releaseRef: {
          kind: "knowledge-release",
          reference: { entityId: row.release_id, versionId: row.release_version_id },
        },
        scopeId: row.scope_id,
        ruleIds: rules.map((rule) => rule.rule_id),
      });
    }
    const last = selected.rows[Math.min(input.limit, selected.rows.length) - 1];
    return {
      items,
      ...(selected.rows.length > input.limit && last
        ? { nextCursor: [last.release_id, last.release_version_id, last.scope_id] as const }
        : {}),
    };
  }
}

export async function recordProjectRuleSourceImpacts(
  context: TransactionContextV1,
  event: DomainEventV1,
) {
  const tx = getPostgresTransaction(context);
  let materialId: string;
  let reason: import("@riskflow/contracts/project-rules").ProjectRuleSourceImpactV1["reason"];
  let severity: import("@riskflow/contracts/project-rules").ProjectRuleSourceImpactV1["severity"] =
    "new-preparation";
  let previous: VersionReference[];
  let next: VersionReference[];
  let rangeMatch = sql<boolean>`false`;
  let dependencyMatch = sql<boolean>`false`;
  let memberMatch = sql<boolean>`false`;
  if (event.eventType === "knowledge.structured-scoring-rule-published.v1") {
    const p = event.payload;
    if (!p.previousReleaseRef) return { resultRef: event.aggregateRef };
    materialId = p.previousReleaseRef.reference.entityId;
    reason = "source-changed";
    previous = [p.previousReleaseRef.reference];
    next = [p.releaseRef.reference];
    dependencyMatch = sql<boolean>`d.project_id = ${event.projectId} AND d.source_kind = 'knowledge-release'
      AND d.source_entity_id = ${p.previousReleaseRef.reference.entityId} AND d.source_version_id = ${p.previousReleaseRef.reference.versionId}`;
  } else if (event.eventType === "materials.material-catalog-changed.v1") {
    const p = event.payload;
    if (
      p.ownerScope.kind !== "project" ||
      p.catalogRevision === undefined ||
      p.category === "reference" ||
      p.category === "monitoring"
    )
      return { resultRef: event.aggregateRef };
    materialId = p.materialId;
    reason = p.changeKind === "added" ? "source-added" : "source-changed";
    previous = p.previousOriginalRef
      ? [p.previousOriginalRef.reference]
      : p.previousRevision
        ? [{ entityId: materialId, versionId: String(p.previousRevision) }]
        : [];
    next = p.originalRef
      ? [p.originalRef.reference]
      : [{ entityId: materialId, versionId: String(p.revision) }];
    const before = new Set((p.previousSpatialScopeRefs ?? []).map((ref) => ref.entityId));
    const afterScopes = new Set(p.spatialScopeRefs.map((ref) => ref.entityId));
    const scopeIds = [...new Set([...before, ...afterScopes])].filter(
      (id) => p.changeKind !== "scope-changed" || before.has(id) !== afterScopes.has(id),
    );
    rangeMatch = sql<boolean>`r.project_id = ${event.projectId} AND r.catalog_revision < ${p.catalogRevision}
        AND r.material_role = 'project-fact' AND r.spatial_scope_id IN (${scopeIds.length ? sql.join(scopeIds) : sql`NULL`})`;
    memberMatch = sql<boolean>`m.project_id = ${event.projectId} AND m.material_id = ${materialId}
        AND EXISTS (SELECT 1 FROM business.project_rule_input_ranges r2 WHERE r2.project_id = m.project_id
          AND r2.release_id = m.release_id AND r2.release_version_id = m.release_version_id AND r2.scope_id = m.scope_id
          AND r2.catalog_revision < ${p.catalogRevision}
          AND r2.spatial_scope_id IN (${scopeIds.length ? sql.join(scopeIds) : sql`NULL`}))`;
  } else if (event.eventType === "materials.material-adoption-changed.v1") {
    const p = event.payload;
    const original = await new PostgresMaterialStoreV1(tx).readOriginal(p.originalRef);
    if (!original) throw new TypeError("RULE_IMPACT_ADOPTION_SOURCE_MISSING");
    materialId = original.materialId;
    previous = p.previousRevision
      ? [{ entityId: p.adoptionRef.entityId, versionId: String(p.previousRevision) }]
      : [];
    next = [p.adoptionRef];
    reason = p.previousRevision ? "source-changed" : "source-added";
    const adoption = await tx
      .selectFrom("business.material_adoptions")
      .select("spatial_scope_refs")
      .where("project_id", "=", event.projectId)
      .where("adoption_id", "=", p.adoptionRef.entityId)
      .where("revision", "=", p.revision)
      .executeTakeFirstOrThrow();
    const refs = [
      ...(p.previousSpatialScopeRefs ?? []),
      ...(p.spatialScopeRefs ??
        (adoption.spatial_scope_refs as unknown[]).map(
          (ref) => SpatialScopeRefV1Schema.parse(ref).reference,
        )),
    ];
    const ids = [...new Set(refs.map((ref) => ref.entityId))];
    if (p.catalogRevision !== undefined)
      rangeMatch = sql<boolean>`r.project_id = ${event.projectId} AND r.catalog_revision < ${p.catalogRevision}
          AND r.material_role = 'adopted-standard' AND r.spatial_scope_id IN (${ids.length ? sql.join(ids) : sql`NULL`})`;
    dependencyMatch = sql<boolean>`d.project_id = ${event.projectId} AND d.source_kind = 'material-adoption'
        AND d.source_entity_id = ${p.adoptionRef.entityId} AND d.source_version_id = ${String(p.previousRevision)}`;
  } else if (event.eventType === "materials.material-publication-changed.v1") {
    const p = event.payload;
    materialId = p.materialId;
    severity = p.status === "withdrawn" ? "in-flight" : "notice";
    reason = p.status === "withdrawn" ? "source-withdrawn" : "source-changed";
    previous = p.status === "withdrawn" ? [p.publicationRef.reference] : [];
    next = p.status === "published" ? [p.publicationRef.reference] : [];
    dependencyMatch =
      p.status === "withdrawn"
        ? sql<boolean>`d.source_kind = 'knowledge-release' AND d.source_entity_id = ${p.publicationRef.reference.entityId}
            AND d.source_version_id = ${p.publicationRef.reference.versionId}`
        : sql<boolean>`false`;
    memberMatch =
      p.status === "published"
        ? sql<boolean>`m.material_id = ${materialId} AND m.publication_ref IS DISTINCT FROM ${JSON.stringify(p.publicationRef)}::jsonb`
        : sql<boolean>`m.material_id = ${materialId} AND m.publication_ref = ${JSON.stringify(p.publicationRef)}::jsonb`;
  } else if (event.eventType === "materials.material-parse-corrected.v1") {
    const p = event.payload;
    materialId = p.materialId;
    severity = "in-flight";
    reason = "parse-corrected";
    previous = [p.previousParseResultRef.reference];
    next = [p.correctedParseResultRef.reference];
    dependencyMatch = sql<boolean>`d.source_kind = 'material-parse-result' AND d.source_entity_id = ${p.previousParseResultRef.reference.entityId}
        AND d.source_version_id = ${p.previousParseResultRef.reference.versionId}`;
    memberMatch = sql<boolean>`m.material_id = ${materialId} AND m.parse_result_ref = ${JSON.stringify(p.previousParseResultRef)}::jsonb`;
  } else return { resultRef: event.aggregateRef };
  if (!("reference" in event.aggregateRef))
    throw new TypeError("RULE_IMPACT_SOURCE_REFERENCE_MISSING");
  const sourceReference = event.aggregateRef.reference;
  let after: string[] | undefined;
  for (;;) {
    const matches = await sql<{
      project_id: string;
      release_id: string;
      release_version_id: string;
      scope_id: string;
    }>`
        WITH affected AS (
          SELECT r.project_id, r.release_id, r.release_version_id, r.scope_id FROM business.project_rule_input_ranges r WHERE ${rangeMatch}
          UNION SELECT d.project_id, d.release_id, d.release_version_id, d.scope_id FROM business.project_rule_source_dependencies d WHERE ${dependencyMatch}
          UNION SELECT m.project_id, m.release_id, m.release_version_id, m.scope_id FROM business.project_rule_input_members m WHERE ${memberMatch}
        ) SELECT * FROM affected
        ${after ? sql`WHERE (project_id, release_id, release_version_id, scope_id) > (${sql.join(after)})` : sql``}
        ORDER BY project_id, release_id, release_version_id, scope_id LIMIT 50`.execute(tx);
    for (const match of matches.rows) {
      const impactId = `rule-impact:${sha256CanonicalJson([event.eventId, match])}`;
      const rules = await tx
        .selectFrom("business.project_rule_source_dependencies as d")
        .select("rule_id")
        .distinct()
        .where("project_id", "=", match.project_id)
        .where("release_id", "=", match.release_id)
        .where("release_version_id", "=", match.release_version_id)
        .where("scope_id", "=", match.scope_id)
        .where(
          severity === "in-flight"
            ? dependencyMatch
            : sql<boolean>`d.source_entity_id IN (${sql.join([materialId, ...previous.map((ref) => ref.entityId)])})`,
        )
        .limit(10000)
        .execute();
      const effectiveSeverity =
        reason === "parse-corrected" && rules.length === 0 ? "new-preparation" : severity;
      const resolution = await findImpactResolution(context, match, event);
      const inserted = await tx
        .insertInto("business.project_rule_impacts")
        .values({
          ...match,
          impact_id: impactId,
          source_event_id: event.eventId,
          reason_code: reason,
          source_event: jsonValue(event),
          source_ref: jsonValue(sourceReference),
          severity: effectiveSeverity,
          rule_ids: sql<JsonValue>`${JSON.stringify(rules.map((r) => r.rule_id))}::jsonb`,
          previous_source_refs: sql<JsonValue>`${JSON.stringify(previous)}::jsonb`,
          new_source_refs: sql<JsonValue>`${JSON.stringify(next)}::jsonb`,
          resolution_release_ref: resolution ? jsonValue(resolution) : null,
          recorded_at: event.recordedAt,
        })
        .onConflict((c) => c.doNothing())
        .returning("impact_id")
        .executeTakeFirst();
      if (!inserted) continue;
      const releaseRef: KnowledgeReleaseRefV1 = {
        kind: "knowledge-release",
        reference: {
          entityId: match.release_id,
          versionId: match.release_version_id,
        },
      };
      const invalidated = DomainEventV1Schema.parse({
        ...event,
        eventId: `${impactId}:event`,
        projectId: match.project_id,
        aggregateRef: releaseRef,
        eventType: "knowledge.project-rule-set-source-invalidated.v1",
        causationId: event.eventId,
        payload: {
          releaseRef,
          impactRef: { entityId: impactId, versionId: "1" },
          sourceRef: sourceReference,
          scopeIds: [match.scope_id],
          reason: reason === "parse-corrected" ? "source-changed" : reason,
          severity: effectiveSeverity,
        },
      });
      await tx
        .insertInto("outbox.events")
        .values({
          event_id: invalidated.eventId,
          event_type: invalidated.eventType,
          schema_version: "1",
          event_version: 1,
          project_id: match.project_id,
          aggregate_ref: jsonValue(releaseRef),
          occurred_at: invalidated.occurredAt,
          recorded_at: invalidated.recordedAt,
          persisted_at: sql`clock_timestamp()`,
          causation_id: event.eventId,
          correlation_id: invalidated.correlationId,
          producer_command_id: event.producerCommandId,
          idempotency_key: invalidated.eventId,
          authorization_context_ref: jsonValue(event.authorizationContextRef),
          audit_trail_ref: jsonValue(event.auditTrailRef),
          event_json: jsonValue(invalidated),
          payload_sha256: sha256CanonicalJson(invalidated),
          status: "pending",
          lease_owner: null,
          lease_token: null,
          lease_until: null,
          attempt_count: 0,
          next_attempt_at: sql`clock_timestamp()`,
          published_at: null,
          last_error_code: null,
          last_diagnostic_ref: null,
          updated_at: sql`clock_timestamp()`,
        })
        .execute();
    }
    if (matches.rows.length < 50) break;
    const last = matches.rows.at(-1)!;
    after = [last.project_id, last.release_id, last.release_version_id, last.scope_id];
  }
  return { resultRef: event.aggregateRef };
}

async function findImpactResolution(
  context: TransactionContextV1,
  scope: { project_id: string; release_id: string; release_version_id: string; scope_id: string },
  event: DomainEventV1,
) {
  const catalogRevision =
    "catalogRevision" in event.payload ? event.payload.catalogRevision : undefined;
  const invalidInput =
    event.eventType === "materials.material-parse-corrected.v1"
      ? sql<boolean>`m.parse_result_ref = ${JSON.stringify(event.payload.previousParseResultRef)}::jsonb`
      : event.eventType === "materials.material-publication-changed.v1" &&
          event.payload.status === "withdrawn"
        ? sql<boolean>`m.publication_ref = ${JSON.stringify(event.payload.publicationRef)}::jsonb`
        : sql<boolean>`false`;
  const invalidScoringDependency =
    event.eventType === "knowledge.structured-scoring-rule-published.v1" &&
    event.payload.previousReleaseRef
      ? sql<boolean>`EXISTS (SELECT 1 FROM business.project_rule_source_dependencies d WHERE d.project_id = n.project_id
      AND d.release_id = n.release_id AND d.release_version_id = n.version_id AND d.scope_id = ${scope.scope_id}
      AND d.source_kind = 'knowledge-release' AND d.source_entity_id = ${event.payload.previousReleaseRef.reference.entityId}
      AND d.source_version_id = ${event.payload.previousReleaseRef.reference.versionId})`
      : sql<boolean>`false`;
  const found = await sql<{
    release_id: string;
    version_id: string;
  }>`SELECT n.release_id, n.version_id
      FROM business.knowledge_releases old
      JOIN business.knowledge_releases n ON n.project_id = old.project_id AND n.definition_id = old.definition_id
        AND n.definition_version_id = old.definition_version_id AND n.effective_from > old.effective_from
      WHERE old.project_id = ${scope.project_id} AND old.release_id = ${scope.release_id} AND old.version_id = ${scope.release_version_id}
        AND n.recorded_at >= ${event.recordedAt}
        AND EXISTS (SELECT 1 FROM business.project_rule_input_ranges r WHERE r.project_id = n.project_id
          AND r.release_id = n.release_id AND r.release_version_id = n.version_id AND r.scope_id = ${scope.scope_id}
          AND r.members_indexed AND r.catalog_revision >= ${catalogRevision ?? 0})
        AND NOT EXISTS (SELECT 1 FROM business.project_rule_input_members m WHERE m.project_id = n.project_id
          AND m.release_id = n.release_id AND m.release_version_id = n.version_id AND m.scope_id = ${scope.scope_id} AND ${invalidInput})
        AND NOT (${invalidScoringDependency})
      ORDER BY n.effective_from, n.release_id LIMIT 1`.execute(getPostgresTransaction(context));
  const row = found.rows[0];
  return row
    ? {
        kind: "knowledge-release" as const,
        reference: { entityId: row.release_id, versionId: row.version_id },
      }
    : undefined;
}
