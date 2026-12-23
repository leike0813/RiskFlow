import { randomUUID } from "node:crypto";

import { sql, type ColumnType, type Kysely, type Selectable, type Transaction } from "kysely";

import {
  ACCESS_POLICY_REF_V1,
  AccessServiceError,
  type LocalIdentityAccessV1,
  type MaterialAuthorizationPortV1,
} from "@riskflow/core/access";
import { MaterialError, type MaterialPublicationGovernancePortV1 } from "@riskflow/core/materials";
import type { ProjectRulePublicationReaderV1 } from "@riskflow/core/project-rules";
import type { PostgresLocalIdentityAccess } from "../auth/postgres-local-identity-access.js";
import {
  MaterialPublicationSourceV1Schema,
  MaterialPackageApprovalV1Schema,
} from "@riskflow/contracts/materials";
import {
  AtomicCommandV1Schema,
  sha256CanonicalJson,
  type AtomicCommandV1,
  type AtomicCommitV1,
  type JsonValue,
  type TransactionContextV1,
  type TransactionUnitV1,
} from "@riskflow/core/persistence";
import {
  KnowledgeLifecycleError,
  selectGovernedReleaseCandidates,
  validateCandidateArtifactIdentity,
  validatePublicationTimeline,
  validateRevisionBase,
  KnowledgeDefinitionV1Schema,
  KnowledgeReleaseDecisionV1Schema,
  KnowledgeReleaseV2Schema,
  KnowledgeRevisionV1Schema,
  ResolveGovernedReleasesRequestV1Schema,
  type KnowledgeRelease,
  type KnowledgeRevisionV1,
} from "@riskflow/core/knowledge-governance";
import {
  isScoringRulesDefinitionTypeV1,
  ScoringRuleError,
  scoringRuleFailureFrom,
  type PreparedScoringRuleV1,
  type ScoringRuleReleaseAppendV1,
  type ScoringRuleRevisionAppendV1,
  type ScoringRulesDefinitionTypeV1,
  type ScoringRulesGovernancePolicyV1,
  type SubmitScoringRuleRevisionV1,
} from "@riskflow/core/scoring-rules";
import {
  AssessmentConfigurationError,
  assessmentConfigurationFailureFrom,
  isAssessmentConfigurationDefinitionTypeV1,
  type AssessmentConfigurationGovernancePolicyV1,
  type AssessmentConfigurationReleaseAppendV1,
  type AssessmentConfigurationRevisionAppendV1,
  type PreparedAssessmentConfigurationV1,
  type SubmitAssessmentConfigurationRevisionV1,
} from "@riskflow/core/assessment-config";
import {
  isIdentificationKnowledgeDefinitionTypeV1,
  type IdentificationKnowledgeGovernancePolicyV1,
} from "@riskflow/core/identification-knowledge";
import {
  ContractReferenceV1Schema,
  ContentArtifactRefV1Schema,
  KnowledgeDefinitionTypeV1Schema,
  KnowledgeGovernanceCommandV1Schema,
  type ContentArtifactRefV1,
  type KnowledgeDefinitionTypeV1,
  KnowledgeRevisionRefV1Schema,
  KnowledgeReleaseRefV1Schema,
  KnowledgeGovernanceResultV1Schema,
  requiredActionsForBranchV1,
  AuthorizationContextV2Schema,
  type AuthorizationContextRefV1,
  type AuthorizationContextV2,
  type ContractReferenceV1,
  type KnowledgeGovernanceCommandV1,
  type KnowledgeGovernanceResultForCommandV1,
  type KnowledgeRevisionRefV1,
  type KnowledgeReleaseRefV1,
  type ModuleBranchV1,
  type ModuleErrorV1,
  SystemKnowledgeGovernanceCommandV1Schema,
  type SystemKnowledgeGovernanceCommandV1,
} from "@riskflow/contracts/ports";
import {
  IdentifierSchema,
  IsoDateTimeSchema,
  type VersionReference,
} from "@riskflow/contracts/common";
import { DomainEventV1Schema, type DomainEventV1 } from "@riskflow/contracts/events";

import { makePersistenceError, mapPostgresError } from "../postgres/pool.js";
import { getPostgresTransaction, SYSTEM_NAMESPACE } from "../postgres/transaction-unit.js";
import type { PostgresDatabase } from "../postgres/types.js";

type JsonColumn = ColumnType<JsonValue, JsonValue, JsonValue>;
type ProjectRulePublicationTransaction = {
  context: TransactionContextV1;
  auditEntryId: string;
  commits: AtomicCommitV1[];
  command: AtomicCommandV1;
};
type TimestampColumn = ColumnType<Date, Date | string | undefined, Date | string>;

interface KnowledgeDefinitionRow {
  definition_id: string;
  version_id: string;
  project_id: string;
  definition_type: string;
  owner_kind?: "system" | "project";
  subject_key?: string;
  created_by: string;
  authorization_context_ref: JsonColumn;
  command_id: string;
  audit_entry_id: string;
  created_at: TimestampColumn;
  occurred_at: TimestampColumn;
  recorded_at: TimestampColumn;
  persisted_at: TimestampColumn;
}

interface KnowledgeRevisionRow {
  revision_id: string;
  version_id: string;
  definition_id: string;
  definition_version_id: string;
  project_id: string;
  definition_type: string;
  candidate_artifact_entity_id: string;
  candidate_artifact_version_id: string;
  candidate_artifact_ref: JsonColumn;
  evidence_references: JsonColumn;
  base_release_ref: JsonColumn | null;
  base_revision_ref: JsonColumn | null;
  artifact_identity_digest: string;
  command_id: string;
  actor_ref: string;
  authorization_context_ref: JsonColumn;
  audit_entry_id: string;
  occurred_at: TimestampColumn;
  recorded_at: TimestampColumn;
  persisted_at: TimestampColumn;
}

interface KnowledgeReviewLinkRow {
  review_attempt_id: string;
  version_id: string;
  project_id: string;
  revision_id: string;
  revision_version_id: string;
  revision_ref: JsonColumn;
  review_policy_entity_id: string;
  review_policy_version_id: string;
  review_policy_ref: JsonColumn;
  validation_snapshot_ref: JsonColumn;
  evidence_snapshot_ref: JsonColumn;
  waiting_run_ref: JsonColumn | null;
  review_task_ref: JsonColumn | null;
  review_decision_ref: JsonColumn | null;
  state: "waiting" | "linked";
  requested_by: string;
  authorization_context_ref: JsonColumn;
  command_id: string;
  audit_entry_id: string;
  requested_at: TimestampColumn;
  occurred_at: TimestampColumn;
  recorded_at: TimestampColumn;
  persisted_at: TimestampColumn;
}

interface KnowledgeReleaseRow {
  release_id: string;
  version_id: string;
  definition_id: string;
  definition_version_id: string;
  project_id: string;
  definition_type: string;
  revision_id: string;
  revision_version_id: string;
  revision_ref: JsonColumn;
  review_task_ref: JsonColumn | null;
  review_decision_ref: JsonColumn | null;
  confirmed_conflict_refs: JsonColumn | null;
  confirmation_reason: string | null;
  publication_origin: JsonColumn | null;
  derivation_scope_key: string | null;
  effective_from: TimestampColumn;
  restored_from_release_ref: JsonColumn | null;
  reason_code: string | null;
  command_id: string;
  actor_ref: string;
  authorization_context_ref: JsonColumn;
  audit_entry_id: string;
  occurred_at: TimestampColumn;
  recorded_at: TimestampColumn;
  persisted_at: TimestampColumn;
  material_publication_source?: JsonColumn | null;
}

interface KnowledgeReleaseDecisionRow {
  decision_id: string;
  version_id: string;
  release_id: string;
  release_version_id: string;
  project_id: string;
  definition_id: string;
  release_ref: JsonColumn;
  decision: "deactivated";
  reason_code: string;
  command_id: string;
  actor_ref: string;
  authorization_context_ref: JsonColumn;
  audit_entry_id: string;
  occurred_at: TimestampColumn;
  recorded_at: TimestampColumn;
  persisted_at: TimestampColumn;
}

type KnowledgeGovernanceDatabase = PostgresDatabase & {
  "business.knowledge_definitions": KnowledgeDefinitionRow;
  "business.knowledge_revisions": KnowledgeRevisionRow;
  "business.knowledge_review_links": KnowledgeReviewLinkRow;
  "business.knowledge_releases": KnowledgeReleaseRow;
  "business.knowledge_release_decisions": KnowledgeReleaseDecisionRow;
};
type KnowledgeTransaction = Transaction<KnowledgeGovernanceDatabase>;

const asKnowledgeTransaction = (context: TransactionContextV1): KnowledgeTransaction =>
  getPostgresTransaction(context) as unknown as KnowledgeTransaction;

const jsonValue = (value: unknown): JsonValue => {
  const serialized = JSON.stringify(value);
  if (serialized === undefined) throw new TypeError("value is not JSON serializable");
  return JSON.parse(serialized) as JsonValue;
};

const jsonbValue = (value: unknown): JsonValue => {
  const serialized = JSON.stringify(value);
  if (serialized === undefined) throw new TypeError("value is not JSON serializable");
  return serialized as unknown as JsonValue;
};

const asIso = (value: Date | string): string =>
  value instanceof Date ? value.toISOString() : new Date(value).toISOString();

const nowIso = (clock: () => Date): string => {
  const value = clock();
  if (!Number.isFinite(value.getTime())) throw new TypeError("clock returned an invalid date");
  return value.toISOString();
};

const randomId = (prefix: string): string => `${prefix}-${randomUUID()}`;

const versionedReferenceEquals = (
  left: { readonly reference: { readonly entityId: string; readonly versionId: string } },
  right: { readonly reference: { readonly entityId: string; readonly versionId: string } },
): boolean =>
  left.reference.entityId === right.reference.entityId &&
  left.reference.versionId === right.reference.versionId;

const asContractReference = (value: unknown): ContractReferenceV1 =>
  ContractReferenceV1Schema.parse(value);

const lifecycleDomainError = (error: KnowledgeLifecycleError) => {
  const mapped = makePersistenceError("TRANSACTION_FAILED", "knowledge-governance.domain");
  Object.defineProperty(mapped, "knowledgeFailure", { value: error.failure });
  return mapped;
};

const assessmentConfigurationDomainError = (error: AssessmentConfigurationError) => {
  const mapped = makePersistenceError(
    "TRANSACTION_FAILED",
    "knowledge-governance.assessment-configuration",
  );
  Object.defineProperty(mapped, "assessmentConfigurationFailure", { value: error.failure });
  return mapped;
};

const scoringRuleDomainError = (error: ScoringRuleError) => {
  const mapped = makePersistenceError("TRANSACTION_FAILED", "knowledge-governance.scoring-rules");
  Object.defineProperty(mapped, "scoringRuleFailure", { value: error.failure });
  return mapped;
};

const atomicPayload = (value: object): Record<string, JsonValue> =>
  jsonValue(value) as Record<string, JsonValue>;

const atomicCommand = (
  command: KnowledgeGovernanceCommandV1,
  commandKind = `knowledge.${command.kind}.v1`,
  payload: object = command,
  commandId = command.commandId,
  idempotencyKey = command.idempotencyKey,
  authorization = command.authorization,
): AtomicCommandV1 =>
  AtomicCommandV1Schema.parse({
    projectId: command.projectId,
    commandKind,
    commandId,
    idempotencyKey,
    payload: atomicPayload(payload),
    actorRef: command.actorId,
    authorizationContextRef: authorization.authorizationContextRef,
    issuedAt: command.issuedAt,
  });

const auditCommit = (input: {
  command: AtomicCommandV1;
  targetRef: ContractReferenceV1;
  action: string;
  occurredAt: string;
  recordedAt: string;
  auditEntryId?: string;
}): AtomicCommitV1["audit"] => ({
  auditEntryId: input.auditEntryId ?? randomId("audit"),
  projectId: input.command.projectId,
  action: input.action,
  targetRef: input.targetRef,
  actorRef: input.command.actorRef,
  authorizationContextRef: input.command.authorizationContextRef,
  occurredAt: input.occurredAt,
  recordedAt: input.recordedAt,
  version:
    "reference" in input.targetRef
      ? input.targetRef.reference
      : { entityId: input.targetRef.eventId, versionId: String(input.targetRef.eventVersion) },
  commandId: input.command.commandId,
  idempotencyKey: input.command.idempotencyKey,
});

const knowledgeBranch = (kind: KnowledgeGovernanceCommandV1["kind"]): ModuleBranchV1 =>
  `knowledge-modeling.${kind}` as ModuleBranchV1;

/** 系统范围只承载公共识别知识与统一评估方法；工程私有定义类型不得借系统命令发布。 */
const isSystemScopedDefinitionTypeV1 = (definitionType: KnowledgeDefinitionTypeV1): boolean =>
  isIdentificationKnowledgeDefinitionTypeV1(definitionType) ||
  isAssessmentConfigurationDefinitionTypeV1(definitionType) ||
  definitionType === "structured-scoring-rule" ||
  definitionType === "engineering-process-kind";

/**
 * 系统范围的授权上下文：主体与授权引用来自系统管理接缝，工程固定为系统命名空间，
 * 授予动作只取该命令分支声明的动作。它不经过 C06 的工程判权——那条路径明确拒绝系统命名空间。
 */
const systemGovernanceAuthorization = (
  command: SystemKnowledgeGovernanceCommandV1,
  identity: {
    readonly actorId: string;
    readonly authorizationContextRef: AuthorizationContextRefV1;
  },
): AuthorizationContextV2 =>
  AuthorizationContextV2Schema.parse({
    schemaVersion: "2",
    authorizationContextRef: identity.authorizationContextRef,
    actorId: identity.actorId,
    projectId: SYSTEM_NAMESPACE,
    spatialScopeRefs: [],
    sourceAccessGrantRefs: [],
    authorizationPolicyRef: ACCESS_POLICY_REF_V1,
    decidedAt: command.issuedAt,
    grantedActions: [...requiredActionsForBranchV1(knowledgeBranch(command.action.kind))],
    invocation: { kind: "human" },
  });

const refKey = (value: {
  readonly reference: { readonly entityId: string; readonly versionId: string };
}): string => `${value.reference.entityId}:${value.reference.versionId}`;

const targetForRevision = (revisionRef: KnowledgeRevisionRefV1): ContractReferenceV1 =>
  asContractReference(revisionRef);

const targetForRelease = (releaseRef: KnowledgeReleaseRefV1): ContractReferenceV1 =>
  asContractReference(releaseRef);

const lifecycleFailureFrom = (error: unknown): KnowledgeLifecycleError["failure"] | undefined => {
  if (error instanceof KnowledgeLifecycleError) return error.failure;
  if (error instanceof Error && "knowledgeFailure" in error) {
    const failure = (error as Error & { knowledgeFailure?: unknown }).knowledgeFailure;
    return typeof failure === "object" && failure !== null
      ? (failure as KnowledgeLifecycleError["failure"])
      : undefined;
  }
  return undefined;
};

const moduleError = (
  value:
    | { code: "AUTHORIZATION_DENIED"; branch: ModuleBranchV1; causalRunId: string }
    | {
        code: "ENTITY_NOT_FOUND" | "STALE_VERSION";
        targetRef: ContractReferenceV1;
        currentRef?: ContractReferenceV1;
        causalRunId: string;
      }
    | {
        code: "BUSINESS_BLOCKED";
        blockerKind: string;
        blockerRef: ContractReferenceV1;
        causalRunId: string;
      }
    | {
        code: "IDEMPOTENCY_CONFLICT";
        idempotencyKey: string;
        priorCommandId: string;
        causalRunId: string;
      }
    | { code: "UNSUPPORTED_CONTRACT"; causalRunId: string }
    | { code: "TRANSIENT_FAILURE" | "TERMINAL_FAILURE"; causalRunId: string },
): ModuleErrorV1 => {
  const common = {
    stageCode: `knowledge-governance.${value.code.toLowerCase()}`,
    occurredAt: new Date().toISOString(),
    causalRunId: IdentifierSchema.parse(value.causalRunId),
  };
  if (value.code === "AUTHORIZATION_DENIED") {
    return {
      ...common,
      code: value.code,
      category: "authorization",
      retryable: false,
      requiredActions: [...requiredActionsForBranchV1(value.branch)],
      authorizationPolicyRef: ACCESS_POLICY_REF_V1,
    };
  }
  if (value.code === "ENTITY_NOT_FOUND" || value.code === "STALE_VERSION") {
    return {
      ...common,
      code: value.code,
      category: value.code === "ENTITY_NOT_FOUND" ? "not-found" : "concurrency",
      retryable: false,
      targetRef: value.targetRef,
      ...(value.code === "STALE_VERSION" && value.currentRef === undefined
        ? {}
        : value.code === "STALE_VERSION"
          ? { currentRef: value.currentRef }
          : {}),
    } as ModuleErrorV1;
  }
  if (value.code === "BUSINESS_BLOCKED") {
    return {
      ...common,
      code: value.code,
      category: "business-blocked",
      retryable: false,
      blockerKind: IdentifierSchema.parse(value.blockerKind),
      blockerRef: value.blockerRef,
    };
  }
  if (value.code === "IDEMPOTENCY_CONFLICT") {
    return {
      ...common,
      code: value.code,
      category: "idempotency",
      retryable: false,
      idempotencyKey: IdentifierSchema.parse(value.idempotencyKey),
      priorCommandId: IdentifierSchema.parse(value.priorCommandId),
    };
  }
  if (value.code === "UNSUPPORTED_CONTRACT") {
    return {
      ...common,
      code: value.code,
      category: "technical",
      retryable: false,
      schemaVersion: "1",
    };
  }
  if (value.code === "TRANSIENT_FAILURE") {
    return {
      ...common,
      code: value.code,
      category: "technical",
      retryable: true,
      attempt: 1,
      retryPolicyRef: { entityId: "knowledge-governance-retry-policy", versionId: "1" },
      diagnosticRef: {
        kind: "diagnostic-artifact",
        reference: { entityId: "knowledge-governance-transient-failure", versionId: "1" },
      },
    };
  }
  return {
    ...common,
    code: value.code,
    category: "technical",
    retryable: false,
    diagnosticRef: {
      kind: "diagnostic-artifact",
      reference: { entityId: "knowledge-governance-terminal-failure", versionId: "1" },
    },
  };
};

const definitionFromRow = (row: Selectable<KnowledgeDefinitionRow>) =>
  KnowledgeDefinitionV1Schema.parse({
    definitionRef: {
      kind: "knowledge-definition",
      reference: { entityId: row.definition_id, versionId: row.version_id },
    },
    projectId: row.project_id,
    definitionType: row.definition_type,
    ...(row.subject_key ? { subjectKey: row.subject_key } : {}),
    ...(row.owner_kind === "system" ? { ownerScope: { kind: "system" } } : {}),
    createdBy: row.created_by,
    authorizationContextRef: row.authorization_context_ref,
    createdAt: asIso(row.created_at),
    occurredAt: asIso(row.occurred_at),
    recordedAt: asIso(row.recorded_at),
    persistedAt: asIso(row.persisted_at),
  });

const revisionFromRow = (row: Selectable<KnowledgeRevisionRow>) =>
  KnowledgeRevisionV1Schema.parse({
    revisionRef: {
      kind: "knowledge-revision",
      reference: { entityId: row.revision_id, versionId: row.version_id },
    },
    definitionRef: {
      kind: "knowledge-definition",
      reference: { entityId: row.definition_id, versionId: row.definition_version_id },
    },
    projectId: row.project_id,
    definitionType: row.definition_type,
    candidateArtifactRef: row.candidate_artifact_ref,
    evidenceReferences: row.evidence_references,
    ...(row.base_release_ref === null ? {} : { baseReleaseRef: row.base_release_ref }),
    ...(row.base_revision_ref === null ? {} : { baseRevisionRef: row.base_revision_ref }),
    artifactIdentityDigest: row.artifact_identity_digest,
    commandId: row.command_id,
    actorId: row.actor_ref,
    authorizationContextRef: row.authorization_context_ref,
    occurredAt: asIso(row.occurred_at),
    recordedAt: asIso(row.recorded_at),
    persistedAt: asIso(row.persisted_at),
  });

const releaseFromRow = (row: Selectable<KnowledgeReleaseRow>) =>
  KnowledgeReleaseV2Schema.parse({
    schemaVersion: "2",
    releaseRef: {
      kind: "knowledge-release",
      reference: { entityId: row.release_id, versionId: row.version_id },
    },
    definitionRef: {
      kind: "knowledge-definition",
      reference: { entityId: row.definition_id, versionId: row.definition_version_id },
    },
    projectId: row.project_id,
    definitionType: row.definition_type,
    revisionRef: row.revision_ref,
    publicationOrigin:
      row.publication_origin ??
      (row.review_task_ref === null || row.review_decision_ref === null
        ? // 发布命令自带人工确认（design D-06）：确认人即发布命令执行者。
          { kind: "command-confirmed", confirmedBy: row.actor_ref }
        : {
            kind: "human-reviewed",
            reviewTaskRef: row.review_task_ref,
            reviewDecisionRef: row.review_decision_ref,
          }),
    effectiveFrom: asIso(row.effective_from),
    ...(row.restored_from_release_ref === null
      ? {}
      : { restoredFromReleaseRef: row.restored_from_release_ref }),
    ...(row.reason_code === null ? {} : { reasonCode: row.reason_code }),
    commandId: row.command_id,
    actorId: row.actor_ref,
    authorizationContextRef: row.authorization_context_ref,
    occurredAt: asIso(row.occurred_at),
    recordedAt: asIso(row.recorded_at),
    persistedAt: asIso(row.persisted_at),
  });

const decisionFromRow = (row: Selectable<KnowledgeReleaseDecisionRow>) =>
  KnowledgeReleaseDecisionV1Schema.parse({
    decisionRef: {
      kind: "knowledge-release-decision",
      reference: { entityId: row.decision_id, versionId: row.version_id },
    },
    releaseRef: row.release_ref,
    projectId: row.project_id,
    decision: row.decision,
    reasonCode: row.reason_code,
    commandId: row.command_id,
    actorId: row.actor_ref,
    authorizationContextRef: row.authorization_context_ref,
    occurredAt: asIso(row.occurred_at),
    recordedAt: asIso(row.recorded_at),
    persistedAt: asIso(row.persisted_at),
  });

/**
 * C16 组合解析的稳定调用身份：解析调用方（含 C17 发布策略）必须用同一派生为 C06 上下文
 * 授权，否则 `resolveGovernedReleases` 会按 invocationId 绑定拒绝。
 */
export const governedReleaseResolutionInvocationId = (input: {
  readonly requiredDefinitionTypes: readonly string[];
  readonly requiredAt: string;
  readonly asOfRecordedAt: string;
}): string =>
  `knowledge-resolve-${sha256CanonicalJson({
    requiredTypes: input.requiredDefinitionTypes.map((value) =>
      KnowledgeDefinitionTypeV1Schema.parse(value),
    ),
    requiredAt: input.requiredAt,
    asOfRecordedAt: input.asOfRecordedAt,
  })}`;

export interface PostgresKnowledgeGovernanceAdapterOptionsV1 {
  readonly db: Kysely<PostgresDatabase>;
  readonly transactionUnit: TransactionUnitV1;
  readonly access: LocalIdentityAccessV1;
  readonly materialAccess?: Pick<MaterialAuthorizationPortV1, "verifyMaterialAccessDecision">;
  readonly now?: () => Date;
  /** Optional C18 content policy; C18 definition types are blocked without it. */
  readonly assessmentConfigurationPolicy?: AssessmentConfigurationGovernancePolicyV1;
  /** C17 识别知识治理接缝：与 C18 的策略同构，在发布/回滚事务内写绑定并产出领域事件。 */
  readonly identificationKnowledgePolicy?: IdentificationKnowledgeGovernancePolicyV1;
  /** Optional C19 content policy; C19 definition types are blocked without it. */
  readonly scoringRulesPolicy?: ScoringRulesGovernancePolicyV1;
  /** 系统级知识治理的系统范围判权接缝；未注入时系统级命令关闭失败。 */
  readonly systemAdministration?: Pick<
    PostgresLocalIdentityAccess,
    "authorizeSystemKnowledgeGovernance"
  >;
}

export interface DerivedKnowledgeReleaseInput {
  readonly projectId: string;
  readonly actorId: string;
  readonly commandId: string;
  readonly idempotencyKey: string;
  readonly issuedAt: string;
  readonly effectiveFrom: string;
  readonly authorization: AuthorizationContextV2;
  readonly definitionType: "retrieval-evidence-base" | "applicable-rule-set";
  readonly candidateArtifactRef: ContentArtifactRefV1;
  readonly evidenceReferences: KnowledgeRevisionV1["evidenceReferences"];
  readonly parentReleaseRefs: readonly KnowledgeReleaseRefV1[];
  readonly derivationPolicyRef: VersionReference;
  readonly contextRef: ContractReferenceV1;
  readonly derivationScopeKey?: string;
  readonly append: (
    context: TransactionContextV1,
    input: {
      readonly revision: KnowledgeRevisionV1;
      readonly releaseRef: KnowledgeReleaseRefV1;
      readonly audit: AtomicCommitV1["audit"];
      readonly recordedAt: string;
    },
  ) => Promise<readonly DomainEventV1[]>;
}

export class PostgresKnowledgeGovernanceAdapter {
  readonly #materialAccess: PostgresKnowledgeGovernanceAdapterOptionsV1["materialAccess"];
  readonly #db: Kysely<KnowledgeGovernanceDatabase>;
  readonly #transactionUnit: TransactionUnitV1;
  readonly #access: LocalIdentityAccessV1;
  readonly #now: () => Date;
  readonly #assessmentConfigurationPolicy: AssessmentConfigurationGovernancePolicyV1 | undefined;
  readonly #identificationKnowledgePolicy: IdentificationKnowledgeGovernancePolicyV1 | undefined;
  readonly #scoringRulesPolicy: ScoringRulesGovernancePolicyV1 | undefined;
  readonly #systemAdministration: PostgresKnowledgeGovernanceAdapterOptionsV1["systemAdministration"];

  constructor(options: PostgresKnowledgeGovernanceAdapterOptionsV1) {
    this.#db = options.db as unknown as Kysely<KnowledgeGovernanceDatabase>;
    this.#transactionUnit = options.transactionUnit;
    this.#access = options.access;
    this.#materialAccess = options.materialAccess;
    this.#now = options.now ?? (() => new Date());
    this.#assessmentConfigurationPolicy = options.assessmentConfigurationPolicy;
    this.#identificationKnowledgePolicy = options.identificationKnowledgePolicy;
    this.#scoringRulesPolicy = options.scoringRulesPolicy;
    this.#systemAdministration = options.systemAdministration;
  }

  /** 编制输入只能冻结本定义的精确当前发布，沿用原修订基线检查。 */
  async readCurrentCompilationRelease(input: {
    projectId: string;
    requestId: string;
    definitionType: "process-model" | "project-rule-set" | "structured-scoring-rule";
    subjectKey: string;
    authorization: AuthorizationContextV2;
  }) {
    await this.#verifyAuthorization(
      input.authorization,
      input.projectId,
      input.requestId,
      "knowledge-modeling.governance-read",
    );
    const row = await this.#db
      .selectFrom("business.knowledge_definitions")
      .selectAll()
      .where("project_id", "=", input.projectId)
      .where("definition_type", "=", input.definitionType)
      .where("subject_key", "=", input.subjectKey)
      .executeTakeFirst();
    if (!row) return undefined;
    const facts = await this.#releaseFacts(
      this.#db,
      input.projectId,
      definitionFromRow(row).definitionRef.reference.entityId,
    );
    return this.#currentRelease(facts.releases, facts.decisions, this.#now().toISOString())
      ?.releaseRef;
  }

  async readCompilationPublicationBase(input: {
    projectId: string;
    requestId: string;
    definitionType: "project-rule-set" | "structured-scoring-rule";
    subjectKey: string;
    releaseRef?: KnowledgeReleaseRefV1;
    authorization: AuthorizationContextV2;
    branch: "knowledge-modeling.governance-read" | "knowledge-modeling.submit-revision";
    context?: TransactionContextV1;
  }) {
    try {
      await this.#verifyAuthorization(
        input.authorization,
        input.projectId,
        input.requestId,
        input.branch,
      );
      const db = input.context ? asKnowledgeTransaction(input.context) : this.#db;
      if (input.context)
        await this.#lock(
          asKnowledgeTransaction(input.context),
          `${input.projectId}:${input.definitionType}${input.subjectKey ? `:${input.subjectKey}` : ""}`,
        );
      const row = await db
        .selectFrom("business.knowledge_definitions")
        .selectAll()
        .where("project_id", "=", input.projectId)
        .where("definition_type", "=", input.definitionType)
        .where("subject_key", "=", input.subjectKey)
        .executeTakeFirst();
      const definition = row ? definitionFromRow(row) : undefined;
      const facts = definition
        ? await this.#releaseFacts(db, input.projectId, definition.definitionRef.reference.entityId)
        : { releases: [], decisions: [] };
      const base = input.releaseRef
        ? await this.#findRelease(db, input.projectId, input.releaseRef)
        : undefined;
      const at = this.#now().toISOString();
      validateRevisionBase({
        projectId: input.projectId,
        definitionType: input.definitionType,
        hasDefinition: definition !== undefined,
        ...(definition ? { definitionRef: definition.definitionRef } : {}),
        baseReleaseRef: input.releaseRef,
        ...(input.releaseRef
          ? {
              baseRevisionRef: base?.revisionRef ?? {
                kind: "knowledge-revision" as const,
                reference: { entityId: "missing-base-revision", versionId: "1" },
              },
            }
          : {}),
        baseRelease: base,
        latestRelease: this.#latestRelease(facts.releases, at),
      });
      if (!base) return undefined;
      const current = this.#currentRelease(facts.releases, facts.decisions, at);
      const revision = await this.#findRevision(db, input.projectId, base.revisionRef);
      if (!revision || !current || !versionedReferenceEquals(current.releaseRef, base.releaseRef))
        throw new KnowledgeLifecycleError({
          code: "STALE_VERSION",
          reasonCode: "base-release-not-current",
          targetRef: asContractReference(base.releaseRef),
        });
      return { releaseRef: base.releaseRef, candidateArtifactRef: revision.candidateArtifactRef };
    } catch (error) {
      throw await this.#mapError(error, { branch: input.branch, causalRunId: input.requestId });
    }
  }

  /** 精确冻结发布不随新版切换；新任务逐定义读取当前有效发布。 */
  async readProjectRulePublications(
    input: Parameters<ProjectRulePublicationReaderV1["readProjectRulePublications"]>[0],
  ): ReturnType<ProjectRulePublicationReaderV1["readProjectRulePublications"]> {
    IdentifierSchema.parse(input.projectId);
    if (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > 128)
      throw new RangeError("project rule publication page limit");
    if (input.releaseRef) KnowledgeReleaseRefV1Schema.parse(input.releaseRef);
    const authorization = await this.#verifyAuthorization(
      input.authorization,
      input.projectId,
      input.requestId,
      "knowledge-modeling.governance-read",
    );
    if (
      authorization.actorId !== input.authorization.actorId ||
      authorization.projectId !== input.projectId
    )
      throw moduleError({
        code: "AUTHORIZATION_DENIED",
        branch: "knowledge-modeling.governance-read",
        causalRunId: input.requestId,
      });
    const at = this.#now().toISOString();
    const rows = await sql<{
      definition_id: string;
      release_id: string;
      version_id: string;
      effective_from: Date;
      candidate_artifact_ref: unknown;
    }>`SELECT definition.definition_id, release.release_id, release.version_id, release.effective_from,
          revision.candidate_artifact_ref
      FROM business.knowledge_definitions definition
      JOIN business.knowledge_releases release
        ON release.project_id = definition.project_id
        AND release.definition_id = definition.definition_id
        AND release.definition_version_id = definition.version_id
      JOIN business.knowledge_revisions revision
        ON revision.project_id = release.project_id
        AND revision.revision_id = release.revision_id
        AND revision.version_id = release.revision_version_id
      WHERE definition.project_id = ${input.projectId}
        AND definition.definition_type = 'project-rule-set'
        AND release.effective_from <= ${at}::timestamptz
        AND NOT EXISTS (
          SELECT 1 FROM business.knowledge_release_decisions decision
          WHERE decision.project_id = release.project_id
            AND decision.release_id = release.release_id
            AND decision.release_version_id = release.version_id
            AND decision.occurred_at <= ${at}::timestamptz)
        ${
          input.releaseRef
            ? sql`AND release.release_id = ${input.releaseRef.reference.entityId}
          AND release.version_id = ${input.releaseRef.reference.versionId}`
            : sql`AND NOT EXISTS (
          SELECT 1 FROM business.knowledge_releases newer
          WHERE newer.project_id = release.project_id
            AND newer.definition_id = release.definition_id
            AND newer.effective_from <= ${at}::timestamptz
            AND newer.effective_from > release.effective_from
            AND NOT EXISTS (
              SELECT 1 FROM business.knowledge_release_decisions d
              WHERE d.project_id = newer.project_id AND d.release_id = newer.release_id
                AND d.release_version_id = newer.version_id
                AND d.occurred_at <= ${at}::timestamptz))`
        }
        ${input.afterDefinitionId ? sql`AND definition.definition_id > ${input.afterDefinitionId}` : sql``}
      ORDER BY definition.definition_id, release.release_id
      LIMIT ${input.limit + 1}`.execute(this.#db);
    return {
      items: rows.rows.slice(0, input.limit).map((row) => ({
        releaseRef: KnowledgeReleaseRefV1Schema.parse({
          kind: "knowledge-release",
          reference: { entityId: row.release_id, versionId: row.version_id },
        }),
        publishedAt: asIso(row.effective_from),
        documentRef: ContentArtifactRefV1Schema.parse(row.candidate_artifact_ref),
      })),
      ...(rows.rows.length > input.limit
        ? { nextCursor: rows.rows[input.limit - 1]!.definition_id }
        : {}),
    };
  }

  /** 工程集中确认复用原提交/发布主体，所有写入留在调用方事务中。 */
  async appendConfirmedProjectRevision(
    context: TransactionContextV1,
    input: {
      submitCommand: Extract<KnowledgeGovernanceCommandV1, { kind: "submit-revision" }>;
      publicationAuthorization: AuthorizationContextV2;
      reason: string;
      auditEntryId: string;
      outerCommand: AtomicCommandV1;
    },
  ) {
    const command = input.submitCommand;
    if (!["project-rule-set", "structured-scoring-rule"].includes(command.payload.definitionType))
      throw new TypeError("PROJECT_RULE_PUBLICATION_UNAVAILABLE");
    if (
      command.projectId !== input.outerCommand.projectId ||
      command.actorId !== input.outerCommand.actorRef ||
      [command.authorization, input.publicationAuthorization].some(
        (authorization) =>
          authorization.projectId !== command.projectId ||
          authorization.actorId !== command.actorId ||
          authorization.invocation.kind !== "human",
      )
    )
      throw new TypeError("PROJECT_RULE_PUBLICATION_IDENTITY_MISMATCH");
    const batch: ProjectRulePublicationTransaction = {
      context,
      auditEntryId: input.auditEntryId,
      commits: [],
      command: input.outerCommand,
    };
    const submitted = await this.#submit(command, batch);
    if (submitted.kind !== "succeeded")
      throw "error" in submitted ? submitted.error : new TypeError("PROJECT_RULE_SUBMIT_FAILED");
    if (submitted.result.kind !== "revision")
      throw new TypeError("PROJECT_RULE_SUBMIT_RESULT_INVALID");
    const revisionRef = submitted.result.knowledgeRevisionRef;
    const published = await this.#publish(
      {
        ...command,
        kind: "publish-approved-release",
        authorization: input.publicationAuthorization,
        payload: {
          revisionRef,
          effectiveFrom: command.issuedAt,
          reason: input.reason,
        },
      },
      batch,
    );
    if (published.kind !== "succeeded")
      throw "error" in published ? published.error : new TypeError("PROJECT_RULE_PUBLISH_FAILED");
    if (published.result.kind !== "release")
      throw new TypeError("PROJECT_RULE_PUBLISH_RESULT_INVALID");
    return {
      releaseRef: published.result.knowledgeReleaseRef,
      revisionRef,
      events: batch.commits.flatMap((commit) => commit.events),
    };
  }

  async appendMaterialPublication(
    context: TransactionContextV1,
    input: Parameters<MaterialPublicationGovernancePortV1["appendMaterialPublication"]>[1],
  ): Promise<AtomicCommitV1> {
    const { command, audit, access } = input;
    const source = MaterialPublicationSourceV1Schema.parse(input.source);
    await this.#verifyMaterialPublicationAccess(access, command, source.materialId);
    const occurredAt = IsoDateTimeSchema.parse(command.issuedAt);
    const packageApproval =
      input.packageApproval === undefined
        ? undefined
        : MaterialPackageApprovalV1Schema.parse(input.packageApproval);
    if (packageApproval !== undefined && packageApproval.registeredBy !== command.actorRef)
      throw new MaterialError("AUTHORIZATION_DENIED");
    const tx = asKnowledgeTransaction(context);
    await this.#lock(tx, `${SYSTEM_NAMESPACE}:material-publication:${source.materialId}`);
    const definitionRow = await tx
      .selectFrom("business.knowledge_definitions")
      .selectAll()
      .where("project_id", "=", SYSTEM_NAMESPACE)
      .where("definition_type", "=", "material-publication")
      .where("subject_key", "=", source.materialId)
      .executeTakeFirst();
    const definitionRef =
      definitionRow === undefined
        ? {
            kind: "knowledge-definition" as const,
            reference: { entityId: randomId("knowledge-definition"), versionId: "1" },
          }
        : definitionFromRow(definitionRow).definitionRef;
    const facts = await this.#releaseFacts(tx, SYSTEM_NAMESPACE, definitionRef.reference.entityId);
    const latest = this.#latestRelease(facts.releases, occurredAt);
    validateRevisionBase({
      projectId: SYSTEM_NAMESPACE,
      definitionType: "material-publication",
      definitionRef,
      hasDefinition: definitionRow !== undefined,
      baseReleaseRef: latest?.releaseRef,
      baseRevisionRef: latest?.revisionRef,
      baseRelease: latest,
      latestRelease: latest,
    });
    const revisionRef = KnowledgeRevisionRefV1Schema.parse({
      kind: "knowledge-revision",
      reference: { entityId: randomId("knowledge-revision"), versionId: "1" },
    });
    const revision = KnowledgeRevisionV1Schema.parse({
      revisionRef,
      definitionRef,
      projectId: SYSTEM_NAMESPACE,
      definitionType: "material-publication",
      candidateArtifactRef: input.candidateArtifactRef,
      evidenceReferences: input.evidenceReferences,
      ...(latest === undefined
        ? {}
        : { baseReleaseRef: latest.releaseRef, baseRevisionRef: latest.revisionRef }),
      artifactIdentityDigest: sha256CanonicalJson(input.candidateArtifactRef),
      commandId: command.commandId,
      actorId: command.actorRef,
      authorizationContextRef: command.authorizationContextRef,
      occurredAt: command.issuedAt,
      recordedAt: audit.recordedAt,
    });
    if (definitionRow === undefined)
      await tx
        .insertInto("business.knowledge_definitions")
        .values({
          definition_id: definitionRef.reference.entityId,
          version_id: definitionRef.reference.versionId,
          project_id: SYSTEM_NAMESPACE,
          definition_type: "material-publication",
          owner_kind: "system",
          subject_key: source.materialId,
          created_by: command.actorRef,
          authorization_context_ref: jsonbValue(command.authorizationContextRef),
          command_id: command.commandId,
          audit_entry_id: audit.auditEntryId,
          created_at: occurredAt,
          occurred_at: occurredAt,
          recorded_at: audit.recordedAt,
        })
        .execute();
    await tx
      .insertInto("business.knowledge_revisions")
      .values({
        revision_id: revisionRef.reference.entityId,
        version_id: revisionRef.reference.versionId,
        definition_id: definitionRef.reference.entityId,
        definition_version_id: definitionRef.reference.versionId,
        project_id: SYSTEM_NAMESPACE,
        definition_type: "material-publication",
        candidate_artifact_entity_id: input.candidateArtifactRef.reference.entityId,
        candidate_artifact_version_id: input.candidateArtifactRef.reference.versionId,
        candidate_artifact_ref: jsonbValue(input.candidateArtifactRef),
        evidence_references: jsonbValue(revision.evidenceReferences),
        base_release_ref: latest === undefined ? null : jsonbValue(latest.releaseRef),
        base_revision_ref: latest === undefined ? null : jsonbValue(latest.revisionRef),
        artifact_identity_digest: revision.artifactIdentityDigest,
        command_id: command.commandId,
        actor_ref: command.actorRef,
        authorization_context_ref: jsonbValue(command.authorizationContextRef),
        audit_entry_id: audit.auditEntryId,
        occurred_at: occurredAt,
        recorded_at: audit.recordedAt,
      })
      .execute();
    // 发布命令自带人工确认（design D-06）：资料发布不再要求独立复核确认；预置批准记录仍按
    // packageApproval 落库，其余发布按命令确认人自证。
    const releaseRef = KnowledgeReleaseRefV1Schema.parse({
      kind: "knowledge-release",
      reference: { entityId: randomId("knowledge-release"), versionId: "1" },
    });
    const currentRelease = this.#currentRelease(facts.releases, facts.decisions, occurredAt);
    validatePublicationTimeline({
      projectId: SYSTEM_NAMESPACE,
      definitionType: "material-publication",
      definitionRef,
      revisionRef,
      effectiveFrom: occurredAt,
      now: occurredAt,
      existingReleases: facts.releases,
      currentRelease,
      expectedBaseReleaseRef: currentRelease?.releaseRef,
    });
    await tx
      .insertInto("business.knowledge_releases")
      .values({
        release_id: releaseRef.reference.entityId,
        version_id: releaseRef.reference.versionId,
        definition_id: definitionRef.reference.entityId,
        definition_version_id: definitionRef.reference.versionId,
        project_id: SYSTEM_NAMESPACE,
        definition_type: "material-publication",
        revision_id: revisionRef.reference.entityId,
        revision_version_id: revisionRef.reference.versionId,
        revision_ref: jsonbValue(revisionRef),
        review_task_ref: null,
        review_decision_ref: null,
        confirmed_conflict_refs: null,
        confirmation_reason: input.reason,
        publication_origin: packageApproval === undefined ? null : jsonbValue(packageApproval),
        material_publication_source: jsonbValue(source),
        derivation_scope_key: null,
        effective_from: occurredAt,
        restored_from_release_ref: null,
        reason_code: null,
        command_id: command.commandId,
        actor_ref: command.actorRef,
        authorization_context_ref: jsonbValue(command.authorizationContextRef),
        audit_entry_id: audit.auditEntryId,
        occurred_at: occurredAt,
        recorded_at: audit.recordedAt,
      })
      .execute();
    // 资料发布理由已随候选工件保存；审计以 reasonRef 指向该精确工件，和既有材料审计证据一致。
    const publishedAudit = {
      ...audit,
      targetRef: releaseRef,
      version: releaseRef.reference,
      reasonRef: input.candidateArtifactRef,
    };
    return {
      resultRef: releaseRef,
      audit: publishedAudit,
      events: [
        this.#materialPublicationEvent(command, publishedAudit, source, releaseRef, "published"),
      ],
    };
  }

  async appendMaterialWithdrawal(
    context: TransactionContextV1,
    input: Parameters<MaterialPublicationGovernancePortV1["appendMaterialWithdrawal"]>[1],
  ): Promise<AtomicCommitV1> {
    const { command, audit, materialId, publicationRef } = input;
    await this.#verifyMaterialPublicationAccess(input.access, command, materialId);
    const occurredAt = IsoDateTimeSchema.parse(command.issuedAt);
    const tx = asKnowledgeTransaction(context);
    await this.#lock(tx, `${SYSTEM_NAMESPACE}:material-publication:${materialId}`);
    const row = await tx
      .selectFrom("business.knowledge_releases")
      .selectAll()
      .where("project_id", "=", SYSTEM_NAMESPACE)
      .where("release_id", "=", publicationRef.reference.entityId)
      .where("version_id", "=", publicationRef.reference.versionId)
      .executeTakeFirst();
    const source = MaterialPublicationSourceV1Schema.safeParse(row?.material_publication_source);
    if (
      row?.definition_type !== "material-publication" ||
      !source.success ||
      source.data.materialId !== materialId
    )
      throw new MaterialError("AUTHORIZATION_DENIED");
    const previous = await tx
      .selectFrom("business.knowledge_release_decisions")
      .select("decision_id")
      .where("project_id", "=", SYSTEM_NAMESPACE)
      .where("release_id", "=", publicationRef.reference.entityId)
      .where("release_version_id", "=", publicationRef.reference.versionId)
      .executeTakeFirst();
    if (previous !== undefined) throw new MaterialError("STALE_VERSION");
    const decisionRef = {
      kind: "knowledge-release-decision" as const,
      reference: { entityId: randomId("knowledge-release-decision"), versionId: "1" },
    };
    await tx
      .insertInto("business.knowledge_release_decisions")
      .values({
        decision_id: decisionRef.reference.entityId,
        version_id: "1",
        release_id: publicationRef.reference.entityId,
        release_version_id: publicationRef.reference.versionId,
        project_id: SYSTEM_NAMESPACE,
        definition_id: row.definition_id,
        release_ref: jsonbValue(publicationRef),
        decision: "deactivated",
        reason_code: input.reason,
        command_id: command.commandId,
        actor_ref: command.actorRef,
        authorization_context_ref: jsonbValue(command.authorizationContextRef),
        audit_entry_id: audit.auditEntryId,
        occurred_at: occurredAt,
        recorded_at: audit.recordedAt,
      })
      .execute();
    const withdrawnAudit = {
      ...audit,
      targetRef: publicationRef,
      version: publicationRef.reference,
    };
    return {
      resultRef: publicationRef,
      audit: withdrawnAudit,
      events: [
        this.#materialPublicationEvent(
          command,
          withdrawnAudit,
          source.data,
          publicationRef,
          "withdrawn",
        ),
      ],
    };
  }

  async #verifyMaterialPublicationAccess(
    access: Parameters<
      MaterialPublicationGovernancePortV1["appendMaterialPublication"]
    >[1]["access"],
    command: AtomicCommandV1,
    materialId: string,
  ) {
    if (
      command.projectId !== SYSTEM_NAMESPACE ||
      command.issuedAt === undefined ||
      access.ownerScope.kind !== "system" ||
      access.action !== "manage-system" ||
      !access.materialIds.includes(materialId) ||
      access.context.actorId !== command.actorRef ||
      access.context.invocation.kind !== "human" ||
      !versionedReferenceEquals(
        access.context.authorizationContextRef,
        command.authorizationContextRef,
      ) ||
      !(await this.#materialAccess?.verifyMaterialAccessDecision(access, command.commandId))
    )
      throw new MaterialError("AUTHORIZATION_DENIED");
  }

  #materialPublicationEvent(
    command: AtomicCommandV1,
    audit: AtomicCommitV1["audit"],
    source: Parameters<
      MaterialPublicationGovernancePortV1["appendMaterialPublication"]
    >[1]["source"],
    publicationRef: KnowledgeReleaseRefV1,
    status: "published" | "withdrawn",
  ): DomainEventV1 {
    return DomainEventV1Schema.parse({
      schemaVersion: "1",
      eventId: randomId("event"),
      eventVersion: 1,
      eventType: "materials.material-publication-changed.v1",
      projectId: SYSTEM_NAMESPACE,
      aggregateRef: publicationRef,
      occurredAt: command.issuedAt,
      recordedAt: audit.recordedAt,
      causationId: command.commandId,
      correlationId: command.commandId,
      producerCommandId: command.commandId,
      idempotencyKey: command.idempotencyKey,
      authorizationContextRef: command.authorizationContextRef,
      auditTrailRef: {
        kind: "audit-trail",
        reference: { entityId: audit.auditEntryId, versionId: audit.version.versionId },
      },
      payload: {
        ownerScope: { kind: "system" },
        materialId: source.materialId,
        originalRef: source.originalRef,
        publicationRef,
        status,
      },
    });
  }

  /** C17/C19 确定性组装的内部事务入口，来源是已批准父发布。 */
  async publishDerivedRelease(input: DerivedKnowledgeReleaseInput): Promise<{
    readonly releaseRef: KnowledgeReleaseRefV1;
    readonly revisionRef: KnowledgeRevisionRefV1;
  }> {
    const origin = KnowledgeReleaseV2Schema.shape.publicationOrigin.parse({
      kind: "derived-approved",
      parentReleaseRefs: input.parentReleaseRefs,
      derivationPolicyRef: input.derivationPolicyRef,
      contextRef: input.contextRef,
    });
    const identity = sha256CanonicalJson(
      input.definitionType === "retrieval-evidence-base"
        ? {
            projectId: input.projectId,
            definitionType: input.definitionType,
            parentReleaseRefs: input.parentReleaseRefs,
            derivationPolicyRef: input.derivationPolicyRef,
          }
        : {
            projectId: input.projectId,
            definitionType: input.definitionType,
            candidateArtifactRef: input.candidateArtifactRef,
            publicationOrigin: origin,
            derivationScopeKey: input.derivationScopeKey ?? null,
          },
    );
    const revisionRef = KnowledgeRevisionRefV1Schema.parse({
      kind: "knowledge-revision",
      reference: { entityId: `derived-revision:${identity}`, versionId: "1" },
    });
    const releaseRef = KnowledgeReleaseRefV1Schema.parse({
      kind: "knowledge-release",
      reference: { entityId: `derived-release:${identity}`, versionId: "1" },
    });
    const atomic = AtomicCommandV1Schema.parse({
      projectId: input.projectId,
      commandKind: "knowledge.publish-derived-release.v2",
      commandId: input.commandId,
      idempotencyKey: input.idempotencyKey,
      actorRef: input.actorId,
      authorizationContextRef: input.authorization.authorizationContextRef,
      issuedAt: input.issuedAt,
      payload: { identity, effectiveFrom: input.effectiveFrom },
    });
    await this.#transactionUnit.execute(atomic, async (context) => {
      const tx = asKnowledgeTransaction(context);
      await this.#lock(tx, `${input.projectId}:${input.definitionType}`);
      const existing = await this.#findRelease(tx, input.projectId, releaseRef);
      const recordedAt = nowIso(this.#now);
      const audit = auditCommit({
        command: atomic,
        targetRef: releaseRef,
        action: "knowledge.publish-derived-release",
        occurredAt: input.issuedAt,
        recordedAt,
      });
      if (existing !== undefined) return { resultRef: releaseRef, audit, events: [] };
      for (const parentRef of input.parentReleaseRefs) {
        const parent = await this.#findRelease(tx, input.projectId, parentRef);
        if (parent === undefined)
          throwLifecycle("BUSINESS_BLOCKED", "derived-parent-release-unavailable", parentRef);
      }
      const definitionRow = await tx
        .selectFrom("business.knowledge_definitions")
        .selectAll()
        .where("project_id", "=", input.projectId)
        .where("definition_type", "=", input.definitionType)
        .where("subject_key", "=", "")
        .executeTakeFirst();
      const definitionRef =
        definitionRow === undefined
          ? {
              kind: "knowledge-definition" as const,
              reference: { entityId: randomId("knowledge-definition"), versionId: "1" },
            }
          : definitionFromRow(definitionRow).definitionRef;
      if (definitionRow === undefined)
        await tx
          .insertInto("business.knowledge_definitions")
          .values({
            definition_id: definitionRef.reference.entityId,
            version_id: definitionRef.reference.versionId,
            project_id: input.projectId,
            definition_type: input.definitionType,
            created_by: input.actorId,
            authorization_context_ref: jsonbValue(input.authorization.authorizationContextRef),
            command_id: input.commandId,
            audit_entry_id: audit.auditEntryId,
            created_at: input.issuedAt,
            occurred_at: input.issuedAt,
            recorded_at: recordedAt,
            persisted_at: recordedAt,
          })
          .execute();
      const revision = KnowledgeRevisionV1Schema.parse({
        revisionRef,
        definitionRef,
        projectId: input.projectId,
        definitionType: input.definitionType,
        candidateArtifactRef: input.candidateArtifactRef,
        evidenceReferences: input.evidenceReferences,
        artifactIdentityDigest: sha256CanonicalJson(input.candidateArtifactRef),
        commandId: input.commandId,
        actorId: input.actorId,
        authorizationContextRef: input.authorization.authorizationContextRef,
        occurredAt: input.issuedAt,
        recordedAt,
        persistedAt: recordedAt,
      });
      await tx
        .insertInto("business.knowledge_revisions")
        .values({
          revision_id: revisionRef.reference.entityId,
          version_id: revisionRef.reference.versionId,
          definition_id: definitionRef.reference.entityId,
          definition_version_id: definitionRef.reference.versionId,
          project_id: input.projectId,
          definition_type: input.definitionType,
          candidate_artifact_entity_id: input.candidateArtifactRef.reference.entityId,
          candidate_artifact_version_id: input.candidateArtifactRef.reference.versionId,
          candidate_artifact_ref: jsonbValue(input.candidateArtifactRef),
          evidence_references: jsonbValue(input.evidenceReferences),
          base_release_ref: null,
          base_revision_ref: null,
          artifact_identity_digest: revision.artifactIdentityDigest,
          command_id: input.commandId,
          actor_ref: input.actorId,
          authorization_context_ref: jsonbValue(input.authorization.authorizationContextRef),
          audit_entry_id: audit.auditEntryId,
          occurred_at: input.issuedAt,
          recorded_at: recordedAt,
          persisted_at: recordedAt,
        })
        .execute();
      const release = KnowledgeReleaseV2Schema.parse({
        schemaVersion: "2",
        publicationOrigin: origin,
        releaseRef,
        definitionRef,
        projectId: input.projectId,
        definitionType: input.definitionType,
        revisionRef,
        effectiveFrom: input.effectiveFrom,
        commandId: input.commandId,
        actorId: input.actorId,
        authorizationContextRef: input.authorization.authorizationContextRef,
        occurredAt: input.issuedAt,
        recordedAt,
      });
      await tx
        .insertInto("business.knowledge_releases")
        .values({
          release_id: releaseRef.reference.entityId,
          version_id: releaseRef.reference.versionId,
          definition_id: definitionRef.reference.entityId,
          definition_version_id: definitionRef.reference.versionId,
          project_id: input.projectId,
          definition_type: input.definitionType,
          revision_id: revisionRef.reference.entityId,
          revision_version_id: revisionRef.reference.versionId,
          revision_ref: jsonbValue(revisionRef),
          review_task_ref: null,
          review_decision_ref: null,
          confirmed_conflict_refs: null,
          confirmation_reason: null,
          publication_origin: jsonbValue(release.publicationOrigin),
          derivation_scope_key: input.derivationScopeKey ?? null,
          effective_from: input.effectiveFrom,
          restored_from_release_ref: null,
          reason_code: null,
          command_id: input.commandId,
          actor_ref: input.actorId,
          authorization_context_ref: jsonbValue(input.authorization.authorizationContextRef),
          audit_entry_id: audit.auditEntryId,
          occurred_at: input.issuedAt,
          recorded_at: recordedAt,
          persisted_at: recordedAt,
        })
        .execute();
      const events = await input.append(context, { revision, releaseRef, audit, recordedAt });
      return { resultRef: releaseRef, audit, events: [...events] };
    });
    return { releaseRef, revisionRef };
  }

  async govern<T extends KnowledgeGovernanceCommandV1>(
    command: T,
  ): Promise<KnowledgeGovernanceResultForCommandV1<T>> {
    const parsed = KnowledgeGovernanceCommandV1Schema.safeParse(command);
    if (!parsed.success) {
      return {
        kind: "failed",
        error: moduleError({ code: "UNSUPPORTED_CONTRACT", causalRunId: "knowledge-governance" }),
      } as KnowledgeGovernanceResultForCommandV1<T>;
    }
    const valid = parsed.data;
    let result: ReturnType<typeof KnowledgeGovernanceResultV1Schema.parse>;
    switch (valid.kind) {
      case "submit-revision":
        result = await this.#submit(valid);
        break;
      case "publish-approved-release":
        result = await this.#publish(valid);
        break;
      case "deactivate-release":
        result = await this.#deactivate(valid);
        break;
      case "rollback-by-new-release":
        result = await this.#rollback(valid);
        break;
    }
    return result as KnowledgeGovernanceResultForCommandV1<T>;
  }

  /**
   * 系统级知识治理（design D-09）：主体与授权由会话确定，命令落在系统命名空间，
   * 与工程范围的定义、修订和发布集合隔离。判权走系统管理接缝——只有当前系统管理员会话
   * 能拿到系统管理授权引用；工程范围的动作判权明确拒绝系统命名空间，不能复用。
   */
  async governSystem(input: {
    readonly sessionToken: string;
    readonly command: SystemKnowledgeGovernanceCommandV1;
  }): Promise<ReturnType<typeof KnowledgeGovernanceResultV1Schema.parse>> {
    const parsed = SystemKnowledgeGovernanceCommandV1Schema.safeParse(input.command);
    if (!parsed.success) {
      return {
        kind: "failed",
        error: moduleError({
          code: "UNSUPPORTED_CONTRACT",
          causalRunId: "knowledge-governance-system",
        }),
      };
    }
    const command = parsed.data;
    const branch = knowledgeBranch(command.action.kind);
    const administration = this.#systemAdministration;
    if (administration === undefined) {
      return {
        kind: "failed",
        error: moduleError({ code: "UNSUPPORTED_CONTRACT", causalRunId: command.commandId }),
      };
    }
    const identity = await administration.authorizeSystemKnowledgeGovernance({
      sessionToken: input.sessionToken,
      invocationId: command.commandId,
    });
    if (identity === undefined) {
      return {
        kind: "failed",
        error: moduleError({
          code: "AUTHORIZATION_DENIED",
          branch,
          causalRunId: command.commandId,
        }),
      };
    }
    if (
      command.action.kind === "submit-revision" &&
      !isSystemScopedDefinitionTypeV1(command.action.definitionType)
    ) {
      return {
        kind: "failed",
        error: moduleError({
          code: "BUSINESS_BLOCKED",
          blockerKind: "system-scope-definition-type-not-allowed",
          blockerRef: asContractReference(command.action.candidateArtifactRef),
          causalRunId: command.commandId,
        }),
      };
    }
    const authorized = systemGovernanceAuthorization(command, identity);
    const { kind, ...payload } = command.action;
    const internal = KnowledgeGovernanceCommandV1Schema.parse({
      commandId: command.commandId,
      idempotencyKey: command.idempotencyKey,
      projectId: SYSTEM_NAMESPACE,
      actorId: identity.actorId,
      issuedAt: command.issuedAt,
      kind,
      authorization: authorized,
      payload,
    });
    switch (internal.kind) {
      case "submit-revision":
        return this.#submit(internal, undefined, authorized);
      case "publish-approved-release":
        return this.#publish(internal, undefined, authorized);
      case "deactivate-release":
        return this.#deactivate(internal, authorized);
      case "rollback-by-new-release":
        return this.#rollback(internal, authorized);
    }
  }

  async resolveGovernedReleases(input: {
    readonly invocationId?: string;
    readonly projectId: string;
    readonly requiredDefinitionTypes: readonly string[];
    readonly requiredAt: string;
    readonly asOfRecordedAt: string;
    readonly authorization: AuthorizationContextV2;
    readonly contextRef?: ContractReferenceV1;
  }) {
    const parsed = ResolveGovernedReleasesRequestV1Schema.safeParse(input);
    if (!parsed.success) {
      return {
        kind: "failed" as const,
        error: moduleError({ code: "UNSUPPORTED_CONTRACT", causalRunId: "knowledge-resolve" }),
      };
    }
    const valid = parsed.data;
    const requiredTypes = valid.requiredDefinitionTypes.map((value) =>
      KnowledgeDefinitionTypeV1Schema.parse(value),
    );
    const branch = this.#knowledgeResolutionBranch(requiredTypes);
    if (branch === undefined) {
      return {
        kind: "failed" as const,
        error: moduleError({ code: "UNSUPPORTED_CONTRACT", causalRunId: "knowledge-resolve" }),
      };
    }
    const requiredAt = IsoDateTimeSchema.parse(valid.requiredAt);
    const asOfRecordedAt = IsoDateTimeSchema.parse(valid.asOfRecordedAt);
    try {
      await this.#verifyAuthorization(
        valid.authorization,
        valid.projectId,
        valid.invocationId ??
          governedReleaseResolutionInvocationId({
            requiredDefinitionTypes: requiredTypes,
            requiredAt,
            asOfRecordedAt,
          }),
        branch,
      );
      const rows = await this.#db
        .selectFrom("business.knowledge_releases")
        .innerJoin("business.knowledge_definitions as definition", (join) =>
          join
            .onRef("definition.definition_id", "=", "business.knowledge_releases.definition_id")
            .onRef(
              "definition.version_id",
              "=",
              "business.knowledge_releases.definition_version_id",
            ),
        )
        .selectAll("business.knowledge_releases")
        .where("business.knowledge_releases.project_id", "=", valid.projectId)
        .where("business.knowledge_releases.definition_type", "in", requiredTypes)
        .where("definition.subject_key", "=", "")
        .where("business.knowledge_releases.effective_from", "<=", new Date(requiredAt))
        .where("business.knowledge_releases.recorded_at", "<=", new Date(asOfRecordedAt))
        .execute();
      const releaseKeys = rows.map((row) => row.release_id);
      const decisionRows =
        releaseKeys.length === 0
          ? []
          : await this.#db
              .selectFrom("business.knowledge_release_decisions")
              .selectAll()
              .where("project_id", "=", valid.projectId)
              .where("release_id", "in", releaseKeys)
              .where("recorded_at", "<=", new Date(asOfRecordedAt))
              .execute();
      const decisions = decisionRows.map(decisionFromRow);
      const candidates = rows.map((row) => {
        const release = releaseFromRow(row);
        const decision = decisions.find(
          (candidate) =>
            versionedReferenceEquals(candidate.releaseRef, release.releaseRef) &&
            candidate.decision === "deactivated",
        );
        return {
          release,
          ...(decision === undefined
            ? {}
            : {
                deactivatedAt: decision.occurredAt,
                deactivatedRecordedAt: decision.recordedAt,
              }),
        };
      });
      const selection = selectGovernedReleaseCandidates({
        projectId: valid.projectId,
        requiredDefinitionTypes: requiredTypes,
        requiredAt,
        asOfRecordedAt,
        candidates,
        ...(valid.contextRef === undefined ? {} : { contextRef: valid.contextRef }),
      });
      const members: Array<{
        readonly definitionType: KnowledgeDefinitionTypeV1;
        readonly releaseRef: KnowledgeReleaseRefV1;
        readonly revisionRef: KnowledgeRevisionRefV1;
        readonly candidateArtifactRef: ContentArtifactRefV1;
      }> = [];
      for (const releaseRef of selection.releaseRefs) {
        const selected = candidates.find((candidate) =>
          versionedReferenceEquals(candidate.release.releaseRef, releaseRef),
        );
        const revision =
          selected === undefined
            ? undefined
            : await this.#findRevision(this.#db, valid.projectId, selected.release.revisionRef);
        if (revision === undefined) {
          return {
            kind: "failed" as const,
            error: moduleError({
              code: "BUSINESS_BLOCKED",
              blockerKind: "required-release-unavailable",
              blockerRef: asContractReference(releaseRef),
              causalRunId: `knowledge-resolve-${valid.projectId}`,
            }),
          };
        }
        members.push({
          definitionType: revision.definitionType,
          releaseRef,
          revisionRef: revision.revisionRef,
          candidateArtifactRef: revision.candidateArtifactRef,
        });
      }
      return {
        kind: "succeeded" as const,
        result: { ...selection, members },
      };
    } catch (error) {
      return {
        kind: "failed" as const,
        error: await this.#mapError(error, {
          branch,
          causalRunId: `knowledge-resolve-${valid.projectId}`,
        }),
      };
    }
  }

  /**
   * 纯识别族使用 `knowledge-modeling.identification-basis`，纯评估族保持
   * `knowledge-modeling.assessment-basis`；混合族、空集或未知类型在访问数据库前关闭失败。
   */
  #knowledgeResolutionBranch(
    requiredDefinitionTypes: readonly KnowledgeDefinitionTypeV1[],
  ): ModuleBranchV1 | undefined {
    if (requiredDefinitionTypes.length === 0) return undefined;
    const identificationCount = requiredDefinitionTypes.filter((definitionType) =>
      isIdentificationKnowledgeDefinitionTypeV1(definitionType),
    ).length;
    if (identificationCount === requiredDefinitionTypes.length) {
      return "knowledge-modeling.identification-basis";
    }
    if (identificationCount === 0) return "knowledge-modeling.assessment-basis";
    return undefined;
  }

  async #submit(
    command: Extract<KnowledgeGovernanceCommandV1, { kind: "submit-revision" }>,
    batch?: ProjectRulePublicationTransaction,
    authorized?: AuthorizationContextV2,
  ): Promise<ReturnType<typeof KnowledgeGovernanceResultV1Schema.parse>> {
    try {
      if (
        command.payload.definitionType === "engineering-process-kind" &&
        authorized === undefined
      ) {
        return {
          kind: "failed",
          error: moduleError({
            code: "AUTHORIZATION_DENIED",
            branch: knowledgeBranch(command.kind),
            causalRunId: command.commandId,
          }),
        };
      }
      const verifiedAuthorization =
        authorized ??
        (await this.#verifyAuthorization(
          command.authorization,
          command.projectId,
          command.commandId,
          knowledgeBranch(command.kind),
        ));
      const prepared = await this.#prepareAssessmentConfiguration(command, verifiedAuthorization);
      const preparedScoring = await this.#prepareScoringRuleRevision(
        command,
        verifiedAuthorization,
      );
      const receipt = await this.#runPublicationTransaction(
        command,
        batch,
        async (tx, atomic, context) => {
          const subjectKey = command.payload.subjectKey ?? "";
          if (
            !["material-publication", "project-rule-set", "engineering-process-kind"].includes(
              command.payload.definitionType,
            ) &&
            subjectKey !== ""
          )
            throw new KnowledgeLifecycleError({
              code: "BUSINESS_BLOCKED",
              reasonCode: "unexpected-definition-subject",
              targetRef: targetForRevision({
                kind: "knowledge-revision",
                reference: { entityId: command.commandId, versionId: "1" },
              }),
            });
          if (
            ["material-publication", "engineering-process-kind"].includes(
              command.payload.definitionType,
            ) &&
            subjectKey === ""
          )
            throw new KnowledgeLifecycleError({
              code: "BUSINESS_BLOCKED",
              reasonCode:
                command.payload.definitionType === "material-publication"
                  ? "missing-material-subject"
                  : "missing-process-kind-subject",
              targetRef: targetForRevision({
                kind: "knowledge-revision",
                reference: { entityId: command.commandId, versionId: "1" },
              }),
            });
          const identityKey = `${command.projectId}:${command.payload.definitionType}${subjectKey === "" ? "" : `:${subjectKey}`}`;
          const artifactKey = `${command.projectId}:${refKey(command.payload.candidateArtifactRef)}`;
          for (const key of [identityKey, artifactKey].sort()) {
            await this.#lock(tx, key);
          }
          const definitionRow = await tx
            .selectFrom("business.knowledge_definitions")
            .selectAll()
            .where("project_id", "=", command.projectId)
            .where("definition_type", "=", command.payload.definitionType)
            .where("subject_key", "=", subjectKey)
            .executeTakeFirst();
          const definition =
            definitionRow === undefined ? undefined : definitionFromRow(definitionRow);
          const facts =
            definition === undefined
              ? { releases: [], decisions: [] }
              : await this.#releaseFacts(
                  tx,
                  command.projectId,
                  definition.definitionRef.reference.entityId,
                );
          const baseReleaseRef = command.payload.baseReleaseRef;
          const baseRelease =
            baseReleaseRef === undefined
              ? undefined
              : await this.#findRelease(tx, command.projectId, baseReleaseRef);
          const missingBaseRevision = KnowledgeRevisionRefV1Schema.parse({
            kind: "knowledge-revision",
            reference: { entityId: "missing-base-revision", versionId: "1" },
          });
          validateRevisionBase({
            projectId: command.projectId,
            definitionType: command.payload.definitionType,
            hasDefinition: definition !== undefined,
            ...(definition === undefined ? {} : { definitionRef: definition.definitionRef }),
            baseReleaseRef,
            ...(baseReleaseRef === undefined
              ? {}
              : { baseRevisionRef: baseRelease?.revisionRef ?? missingBaseRevision }),
            baseRelease,
            latestRelease: this.#latestRelease(facts.releases, command.issuedAt),
          });
          const existingArtifactRow = await tx
            .selectFrom("business.knowledge_revisions")
            .selectAll()
            .where("project_id", "=", command.projectId)
            .where(
              "candidate_artifact_entity_id",
              "=",
              command.payload.candidateArtifactRef.reference.entityId,
            )
            .where(
              "candidate_artifact_version_id",
              "=",
              command.payload.candidateArtifactRef.reference.versionId,
            )
            .executeTakeFirst();
          if (existingArtifactRow !== undefined) {
            validateCandidateArtifactIdentity({
              candidateArtifactRef: command.payload.candidateArtifactRef,
              existingRevision: revisionFromRow(existingArtifactRow),
            });
          }

          const recordedAt = nowIso(this.#now);
          const auditEntryId = batch?.auditEntryId ?? randomId("audit");
          const definitionRef = definition?.definitionRef ?? {
            kind: "knowledge-definition" as const,
            reference: { entityId: randomId("knowledge-definition"), versionId: "1" },
          };
          const revisionRef = KnowledgeRevisionRefV1Schema.parse({
            kind: "knowledge-revision",
            reference: { entityId: randomId("knowledge-revision"), versionId: "1" },
          });
          const revision = {
            revisionRef,
            definitionRef,
            projectId: command.projectId,
            definitionType: command.payload.definitionType,
            candidateArtifactRef: command.payload.candidateArtifactRef,
            evidenceReferences: command.payload.evidenceReferences,
            ...(baseReleaseRef === undefined ? {} : { baseReleaseRef }),
            ...(baseRelease === undefined ? {} : { baseRevisionRef: baseRelease.revisionRef }),
            artifactIdentityDigest: sha256CanonicalJson(command.payload.candidateArtifactRef),
            commandId: atomic.commandId,
            actorId: atomic.actorRef,
            authorizationContextRef: atomic.authorizationContextRef,
            occurredAt: command.issuedAt,
            recordedAt,
            persistedAt: recordedAt,
          };
          const parsedRevision = KnowledgeRevisionV1Schema.parse(revision);
          const audit = auditCommit({
            command: atomic,
            targetRef: targetForRevision(revisionRef),
            action: "knowledge.submit-revision",
            occurredAt: command.issuedAt,
            recordedAt,
            auditEntryId,
          });
          if (definition === undefined) {
            await tx
              .insertInto("business.knowledge_definitions")
              .values({
                definition_id: definitionRef.reference.entityId,
                version_id: definitionRef.reference.versionId,
                project_id: command.projectId,
                definition_type: command.payload.definitionType,
                owner_kind: command.projectId === SYSTEM_NAMESPACE ? "system" : "project",
                subject_key: subjectKey,
                created_by: atomic.actorRef,
                authorization_context_ref: jsonbValue(atomic.authorizationContextRef),
                command_id: atomic.commandId,
                audit_entry_id: audit.auditEntryId,
                created_at: command.issuedAt,
                occurred_at: command.issuedAt,
                recorded_at: recordedAt,
                persisted_at: recordedAt,
              })
              .execute();
          }
          await tx
            .insertInto("business.knowledge_revisions")
            .values({
              revision_id: parsedRevision.revisionRef.reference.entityId,
              version_id: parsedRevision.revisionRef.reference.versionId,
              definition_id: parsedRevision.definitionRef.reference.entityId,
              definition_version_id: parsedRevision.definitionRef.reference.versionId,
              project_id: parsedRevision.projectId,
              definition_type: parsedRevision.definitionType,
              candidate_artifact_entity_id: parsedRevision.candidateArtifactRef.reference.entityId,
              candidate_artifact_version_id:
                parsedRevision.candidateArtifactRef.reference.versionId,
              candidate_artifact_ref: jsonbValue(parsedRevision.candidateArtifactRef),
              evidence_references: jsonbValue(parsedRevision.evidenceReferences),
              base_release_ref:
                parsedRevision.baseReleaseRef === undefined
                  ? null
                  : jsonbValue(parsedRevision.baseReleaseRef),
              base_revision_ref:
                parsedRevision.baseRevisionRef === undefined
                  ? null
                  : jsonbValue(parsedRevision.baseRevisionRef),
              artifact_identity_digest: parsedRevision.artifactIdentityDigest,
              command_id: parsedRevision.commandId,
              actor_ref: parsedRevision.actorId,
              authorization_context_ref: jsonbValue(parsedRevision.authorizationContextRef),
              audit_entry_id: audit.auditEntryId,
              occurred_at: parsedRevision.occurredAt,
              recorded_at: parsedRevision.recordedAt,
              persisted_at: recordedAt,
            })
            .execute();
          if (prepared !== undefined) {
            await this.#appendAssessmentConfigurationRevision(context, {
              revision: parsedRevision,
              prepared,
              auditEntryId: audit.auditEntryId,
              persistedAt: recordedAt,
            });
          }
          if (preparedScoring !== undefined) {
            await this.#appendScoringRuleRevision(context, {
              revisionRef: parsedRevision.revisionRef,
              commandId: parsedRevision.commandId,
              projectId: parsedRevision.projectId,
              definitionType: parsedRevision.definitionType as ScoringRulesDefinitionTypeV1,
              candidateArtifactRef: parsedRevision.candidateArtifactRef,
              prepared: preparedScoring,
              auditEntryId: audit.auditEntryId,
              persistedAt: recordedAt,
            });
          }
          return {
            resultRef: targetForRevision(parsedRevision.revisionRef),
            audit,
            events: [],
          };
        },
      );
      const knowledgeRevisionRef = KnowledgeRevisionRefV1Schema.parse(receipt.resultRef);
      return KnowledgeGovernanceResultV1Schema.parse({
        kind: "succeeded",
        result: { kind: "revision", knowledgeRevisionRef },
      });
    } catch (error) {
      if (batch) throw error;
      return {
        kind: "failed",
        error: await this.#mapError(error, {
          branch: knowledgeBranch(command.kind),
          causalRunId: command.commandId,
          command: atomicCommand(command),
        }),
      };
    }
  }

  async #publish(
    command: Extract<KnowledgeGovernanceCommandV1, { kind: "publish-approved-release" }>,
    batch?: ProjectRulePublicationTransaction,
    authorized?: AuthorizationContextV2,
  ): Promise<ReturnType<typeof KnowledgeGovernanceResultV1Schema.parse>> {
    try {
      const verifiedAuthorization =
        authorized ??
        (await this.#verifyAuthorization(
          command.authorization,
          command.projectId,
          command.commandId,
          knowledgeBranch(command.kind),
        ));
      if (verifiedAuthorization.invocation.kind !== "human") {
        return {
          kind: "failed",
          error: moduleError({
            code: "AUTHORIZATION_DENIED",
            branch: knowledgeBranch(command.kind),
            causalRunId: command.commandId,
          }),
        };
      }
      // 发布命令自带人工确认（design D-06）：不再读取或要求独立批准证明与复核链接。
      const receipt = await this.#runPublicationTransaction(
        command,
        batch,
        async (tx, atomic, context) => {
          await this.#lock(tx, `${command.projectId}:${refKey(command.payload.revisionRef)}`);
          const revisionCandidate = await this.#findRevision(
            tx,
            command.projectId,
            command.payload.revisionRef,
          );
          if (revisionCandidate === undefined) {
            throwLifecycle(
              "ENTITY_NOT_FOUND",
              "knowledge-revision-not-found",
              targetForRevision(command.payload.revisionRef),
            );
          }
          const revision = revisionCandidate as NonNullable<typeof revisionCandidate>;
          if (revision.definitionType === "engineering-process-kind" && authorized === undefined) {
            throwLifecycle(
              "AUTHORIZATION_DENIED",
              "system-governance-required",
              targetForRevision(revision.revisionRef),
            );
          }
          await this.#lock(tx, `${command.projectId}:${revision.definitionType}`);
          const definitionRow = await tx
            .selectFrom("business.knowledge_definitions")
            .selectAll()
            .where("project_id", "=", command.projectId)
            .where("definition_id", "=", revision.definitionRef.reference.entityId)
            .where("version_id", "=", revision.definitionRef.reference.versionId)
            .executeTakeFirst();
          if (definitionRow === undefined) {
            throwLifecycle(
              "ENTITY_NOT_FOUND",
              "knowledge-definition-not-found",
              targetForRevision(revision.revisionRef),
            );
          }
          const facts = await this.#releaseFacts(
            tx,
            command.projectId,
            revision.definitionRef.reference.entityId,
          );
          const currentRelease = this.#currentRelease(
            facts.releases,
            facts.decisions,
            command.issuedAt,
          );
          const latestRelease = this.#latestRelease(facts.releases, command.issuedAt);
          const baseRelease =
            revision.baseReleaseRef === undefined
              ? undefined
              : await this.#findRelease(tx, command.projectId, revision.baseReleaseRef);
          if (latestRelease !== undefined || revision.baseReleaseRef !== undefined) {
            validateRevisionBase({
              projectId: command.projectId,
              definitionType: revision.definitionType,
              hasDefinition: true,
              baseReleaseRef: revision.baseReleaseRef,
              baseRevisionRef: revision.baseRevisionRef,
              baseRelease,
              latestRelease,
            });
          }
          validatePublicationTimeline({
            projectId: command.projectId,
            definitionType: revision.definitionType,
            revisionRef: revision.revisionRef,
            definitionRef: revision.definitionRef,
            effectiveFrom: command.payload.effectiveFrom,
            now: command.issuedAt,
            existingReleases: facts.releases,
            currentRelease,
            expectedBaseReleaseRef:
              currentRelease === undefined ? undefined : revision.baseReleaseRef,
          });
          const recordedAt = nowIso(this.#now);
          const releaseRef = KnowledgeReleaseRefV1Schema.parse({
            kind: "knowledge-release",
            reference: { entityId: randomId("knowledge-release"), versionId: "1" },
          });
          const audit = auditCommit({
            command: atomic,
            targetRef: targetForRelease(releaseRef),
            action: "knowledge.publish-approved-release",
            ...(batch ? { auditEntryId: batch.auditEntryId } : {}),
            occurredAt: command.issuedAt,
            recordedAt,
          });
          // C19 最终关系门禁必须在 release INSERT 前观察同一事务状态。
          const scoringEvents = await this.#appendScoringRuleRelease(context, {
            command,
            authorization: verifiedAuthorization,
            atomic,
            revision,
            releaseRef,
            audit,
            recordedAt,
          });
          await tx
            .insertInto("business.knowledge_releases")
            .values({
              release_id: releaseRef.reference.entityId,
              version_id: releaseRef.reference.versionId,
              definition_id: revision.definitionRef.reference.entityId,
              definition_version_id: revision.definitionRef.reference.versionId,
              project_id: revision.projectId,
              definition_type: revision.definitionType,
              revision_id: revision.revisionRef.reference.entityId,
              revision_version_id: revision.revisionRef.reference.versionId,
              revision_ref: jsonbValue(revision.revisionRef),
              review_task_ref: null,
              review_decision_ref: null,
              confirmed_conflict_refs:
                command.kind === "publish-approved-release" &&
                command.payload.confirmedConflictRefs !== undefined
                  ? jsonbValue(command.payload.confirmedConflictRefs)
                  : null,
              confirmation_reason:
                command.kind === "publish-approved-release" ? command.payload.reason : null,
              publication_origin: null,
              derivation_scope_key: null,
              effective_from: command.payload.effectiveFrom,
              restored_from_release_ref: null,
              reason_code: null,
              command_id: atomic.commandId,
              actor_ref: atomic.actorRef,
              authorization_context_ref: jsonbValue(atomic.authorizationContextRef),
              audit_entry_id: audit.auditEntryId,
              occurred_at: command.issuedAt,
              recorded_at: recordedAt,
              persisted_at: recordedAt,
            })
            .execute();
          const assessmentEvents = await this.#appendAssessmentConfigurationRelease(context, {
            command,
            atomic,
            revision,
            releaseRef,
            audit,
            recordedAt,
          });
          const identificationEvents = await this.#appendIdentificationKnowledgeRelease(context, {
            command,
            atomic,
            revision,
            releaseRef,
            audit,
            recordedAt,
          });
          return {
            resultRef: targetForRelease(releaseRef),
            audit,
            events: [...assessmentEvents, ...identificationEvents, ...scoringEvents],
          };
        },
      );
      const knowledgeReleaseRef = KnowledgeReleaseRefV1Schema.parse(receipt.resultRef);
      return KnowledgeGovernanceResultV1Schema.parse({
        kind: "succeeded",
        result: { kind: "release", knowledgeReleaseRef },
      });
    } catch (error) {
      if (batch) throw error;
      return {
        kind: "failed",
        error: await this.#mapError(error, {
          branch: knowledgeBranch(command.kind),
          causalRunId: command.commandId,
          command: atomicCommand(command),
        }),
      };
    }
  }

  async #deactivate(
    command: Extract<KnowledgeGovernanceCommandV1, { kind: "deactivate-release" }>,
    authorized?: AuthorizationContextV2,
  ): Promise<ReturnType<typeof KnowledgeGovernanceResultV1Schema.parse>> {
    try {
      const verifiedAuthorization =
        authorized ??
        (await this.#verifyAuthorization(
          command.authorization,
          command.projectId,
          command.commandId,
          knowledgeBranch(command.kind),
        ));
      if (verifiedAuthorization.invocation.kind !== "human") {
        return {
          kind: "failed",
          error: moduleError({
            code: "AUTHORIZATION_DENIED",
            branch: knowledgeBranch(command.kind),
            causalRunId: command.commandId,
          }),
        };
      }
      const receipt = await this.#runTransaction(command, async (tx, atomic) => {
        await this.#lock(tx, `${command.projectId}:${refKey(command.payload.releaseRef)}`);
        const releaseCandidate = await this.#findRelease(
          tx,
          command.projectId,
          command.payload.releaseRef,
        );
        if (releaseCandidate === undefined) {
          throwLifecycle(
            "ENTITY_NOT_FOUND",
            "knowledge-release-not-found",
            targetForRelease(command.payload.releaseRef),
          );
        }
        const release = releaseCandidate as NonNullable<typeof releaseCandidate>;
        const decisions = await tx
          .selectFrom("business.knowledge_release_decisions")
          .selectAll()
          .where("project_id", "=", command.projectId)
          .where("release_id", "=", command.payload.releaseRef.reference.entityId)
          .where("release_version_id", "=", command.payload.releaseRef.reference.versionId)
          .execute();
        if (decisions.length > 0) {
          throwLifecycle(
            "STALE_VERSION",
            "knowledge-release-already-deactivated",
            targetForRelease(release.releaseRef),
          );
        }
        const recordedAt = nowIso(this.#now);
        const decisionRef = {
          kind: "knowledge-release-decision",
          reference: { entityId: randomId("knowledge-release-decision"), versionId: "1" },
        } as const;
        const audit = auditCommit({
          command: atomic,
          targetRef: targetForRelease(release.releaseRef),
          action: "knowledge.deactivate-release",
          occurredAt: command.issuedAt,
          recordedAt,
        });
        await tx
          .insertInto("business.knowledge_release_decisions")
          .values({
            decision_id: decisionRef.reference.entityId,
            version_id: decisionRef.reference.versionId,
            release_id: release.releaseRef.reference.entityId,
            release_version_id: release.releaseRef.reference.versionId,
            project_id: release.projectId,
            definition_id: release.definitionRef.reference.entityId,
            release_ref: jsonbValue(release.releaseRef),
            decision: "deactivated",
            reason_code: command.payload.reasonCode,
            command_id: atomic.commandId,
            actor_ref: atomic.actorRef,
            authorization_context_ref: jsonbValue(atomic.authorizationContextRef),
            audit_entry_id: audit.auditEntryId,
            occurred_at: command.issuedAt,
            recorded_at: recordedAt,
            persisted_at: recordedAt,
          })
          .execute();
        return { resultRef: targetForRelease(release.releaseRef), audit, events: [] };
      });
      const knowledgeReleaseRef = KnowledgeReleaseRefV1Schema.parse(receipt.resultRef);
      return KnowledgeGovernanceResultV1Schema.parse({
        kind: "succeeded",
        result: { kind: "release", knowledgeReleaseRef },
      });
    } catch (error) {
      return {
        kind: "failed",
        error: await this.#mapError(error, {
          branch: knowledgeBranch(command.kind),
          causalRunId: command.commandId,
          command: atomicCommand(command),
        }),
      };
    }
  }

  async #rollback(
    command: Extract<KnowledgeGovernanceCommandV1, { kind: "rollback-by-new-release" }>,
    authorized?: AuthorizationContextV2,
  ): Promise<ReturnType<typeof KnowledgeGovernanceResultV1Schema.parse>> {
    try {
      const verifiedAuthorization =
        authorized ??
        (await this.#verifyAuthorization(
          command.authorization,
          command.projectId,
          command.commandId,
          knowledgeBranch(command.kind),
        ));
      if (verifiedAuthorization.invocation.kind !== "human") {
        return {
          kind: "failed",
          error: moduleError({
            code: "AUTHORIZATION_DENIED",
            branch: knowledgeBranch(command.kind),
            causalRunId: command.commandId,
          }),
        };
      }
      // 回滚命令自带人工确认（design D-06）：以历史发布的原精确修订追加新发布，不再要求独立
      // 批准证明或复核链接；确认人即命令执行者，必填理由随命令载荷登记，原因码落发布行。
      const historicalCandidate = await this.#findRelease(
        this.#db,
        command.projectId,
        command.payload.historicalReleaseRef,
      );
      if (historicalCandidate === undefined) {
        throwLifecycle(
          "ENTITY_NOT_FOUND",
          "historical-release-not-found",
          targetForRelease(command.payload.historicalReleaseRef),
        );
      }
      const historical = historicalCandidate as NonNullable<typeof historicalCandidate>;
      const initialFacts = await this.#releaseFacts(
        this.#db,
        command.projectId,
        historical.definitionRef.reference.entityId,
      );
      const initialCurrentRelease = this.#currentRelease(
        initialFacts.releases,
        initialFacts.decisions,
        command.issuedAt,
      );
      const receipt = await this.#runTransaction(command, async (tx, atomic, context) => {
        await this.#lock(tx, `${command.projectId}:${historical.definitionRef.reference.entityId}`);
        const currentHistoricalCandidate = await this.#findRelease(
          tx,
          command.projectId,
          command.payload.historicalReleaseRef,
        );
        if (currentHistoricalCandidate === undefined) {
          throwLifecycle(
            "ENTITY_NOT_FOUND",
            "historical-release-not-found",
            targetForRelease(command.payload.historicalReleaseRef),
          );
        }
        const currentHistorical = currentHistoricalCandidate as NonNullable<
          typeof currentHistoricalCandidate
        >;
        const revisionCandidate = await this.#findRevision(
          tx,
          command.projectId,
          currentHistorical.revisionRef,
        );
        if (revisionCandidate === undefined) {
          throwLifecycle(
            "ENTITY_NOT_FOUND",
            "historical-revision-not-found",
            targetForRelease(currentHistorical.releaseRef),
          );
        }
        const revision = revisionCandidate as NonNullable<typeof revisionCandidate>;
        const facts = await this.#releaseFacts(
          tx,
          command.projectId,
          currentHistorical.definitionRef.reference.entityId,
        );
        const currentRelease = this.#currentRelease(
          facts.releases,
          facts.decisions,
          command.issuedAt,
        );
        validatePublicationTimeline({
          projectId: command.projectId,
          definitionType: currentHistorical.definitionType,
          revisionRef: revision.revisionRef,
          definitionRef: revision.definitionRef,
          effectiveFrom: command.issuedAt,
          now: command.issuedAt,
          existingReleases: facts.releases,
          currentRelease,
          expectedBaseReleaseRef: initialCurrentRelease?.releaseRef,
          allowPreviouslyPublishedRevision: true,
        });
        const recordedAt = nowIso(this.#now);
        const releaseRef = KnowledgeReleaseRefV1Schema.parse({
          kind: "knowledge-release",
          reference: { entityId: randomId("knowledge-release"), versionId: "1" },
        });
        const audit = auditCommit({
          command: atomic,
          targetRef: targetForRelease(releaseRef),
          action: "knowledge.rollback-by-new-release",
          occurredAt: command.issuedAt,
          recordedAt,
        });
        await tx
          .insertInto("business.knowledge_releases")
          .values({
            release_id: releaseRef.reference.entityId,
            version_id: releaseRef.reference.versionId,
            definition_id: currentHistorical.definitionRef.reference.entityId,
            definition_version_id: currentHistorical.definitionRef.reference.versionId,
            project_id: currentHistorical.projectId,
            definition_type: currentHistorical.definitionType,
            revision_id: revision.revisionRef.reference.entityId,
            revision_version_id: revision.revisionRef.reference.versionId,
            revision_ref: jsonbValue(revision.revisionRef),
            review_task_ref: null,
            review_decision_ref: null,
            confirmed_conflict_refs: null,
            confirmation_reason: command.payload.reason,
            publication_origin: null,
            derivation_scope_key: null,
            effective_from: command.issuedAt,
            restored_from_release_ref: jsonbValue(currentHistorical.releaseRef),
            reason_code: command.payload.reasonCode,
            command_id: atomic.commandId,
            actor_ref: atomic.actorRef,
            authorization_context_ref: jsonbValue(atomic.authorizationContextRef),
            audit_entry_id: audit.auditEntryId,
            occurred_at: command.issuedAt,
            recorded_at: recordedAt,
            persisted_at: recordedAt,
          })
          .execute();
        const assessmentEvents = await this.#appendAssessmentConfigurationRelease(context, {
          command,
          atomic,
          revision,
          releaseRef,
          audit,
          recordedAt,
        });
        const identificationEvents = await this.#appendIdentificationKnowledgeRelease(context, {
          command,
          atomic,
          revision,
          releaseRef,
          audit,
          recordedAt,
        });
        const scoringEvents = await this.#appendScoringRuleRelease(context, {
          command,
          authorization: verifiedAuthorization,
          atomic,
          revision,
          releaseRef,
          audit,
          recordedAt,
        });
        return {
          resultRef: targetForRelease(releaseRef),
          audit,
          events: [...assessmentEvents, ...identificationEvents, ...scoringEvents],
        };
      });
      const knowledgeReleaseRef = KnowledgeReleaseRefV1Schema.parse(receipt.resultRef);
      return KnowledgeGovernanceResultV1Schema.parse({
        kind: "succeeded",
        result: { kind: "release", knowledgeReleaseRef },
      });
    } catch (error) {
      return {
        kind: "failed",
        error: await this.#mapError(error, {
          branch: knowledgeBranch(command.kind),
          causalRunId: command.commandId,
          command: atomicCommand(command),
        }),
      };
    }
  }

  async #runPublicationTransaction(
    command: KnowledgeGovernanceCommandV1,
    batch: ProjectRulePublicationTransaction | undefined,
    handler: (
      tx: KnowledgeTransaction,
      atomic: AtomicCommandV1,
      context: TransactionContextV1,
    ) => Promise<AtomicCommitV1>,
  ): Promise<{ resultRef: ContractReferenceV1 }> {
    if (!batch) return this.#runTransaction(command, handler);
    const commit = await handler(
      asKnowledgeTransaction(batch.context),
      batch.command,
      batch.context,
    );
    batch.commits.push(commit);
    return { resultRef: commit.resultRef };
  }

  async #runTransaction(
    command: KnowledgeGovernanceCommandV1,
    handler: (
      tx: KnowledgeTransaction,
      atomic: AtomicCommandV1,
      context: TransactionContextV1,
    ) => Promise<AtomicCommitV1>,
    atomic = atomicCommand(command),
  ) {
    return this.#transactionUnit.execute(atomic, async (context) => {
      try {
        return await handler(asKnowledgeTransaction(context), atomic, context);
      } catch (error) {
        if (error instanceof KnowledgeLifecycleError) throw lifecycleDomainError(error);
        if (error instanceof AssessmentConfigurationError)
          throw assessmentConfigurationDomainError(error);
        if (error instanceof ScoringRuleError) throw scoringRuleDomainError(error);
        throw error;
      }
    });
  }

  async #verifyAuthorization(
    authorization: AuthorizationContextV2,
    projectId: string,
    invocationId: string,
    branch: ModuleBranchV1,
  ): Promise<AuthorizationContextV2> {
    const decision = await this.#access.verify({
      authorizationContextRef: authorization.authorizationContextRef,
      invocationId,
      projectId,
      branch,
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
      requestedAt: authorization.decidedAt,
    });
    return decision.context;
  }

  /**
   * D-11：provider 缺失即关闭失败；provider 返回的上下文必须绑定请求的工程/actor 且只携带
   * 该分支声明的动作，C16 再用精确 `invocationId`、`branch`、工程与空 scope 向 C06 亲自复验，
   * 两步都通过才交给 C07，不允许用 C07 兜底或回退命令 authorization。
   */
  async #prepareAssessmentConfiguration(
    command: Extract<KnowledgeGovernanceCommandV1, { kind: "submit-revision" }>,
    authorization: AuthorizationContextV2,
  ): Promise<PreparedAssessmentConfigurationV1 | undefined> {
    if (!isAssessmentConfigurationDefinitionTypeV1(command.payload.definitionType)) {
      return undefined;
    }
    const policy = this.#assessmentConfigurationPolicy;
    if (policy === undefined) {
      throw new AssessmentConfigurationError({
        code: "BUSINESS_BLOCKED",
        reasonCode: "assessment-configuration-policy-required",
        targetRef: asContractReference(command.payload.candidateArtifactRef),
      });
    }
    const submission: SubmitAssessmentConfigurationRevisionV1 = {
      projectId: command.projectId,
      definitionType: command.payload.definitionType,
      candidateArtifactRef: command.payload.candidateArtifactRef,
      authorization,
    };
    return policy.prepareRevision(submission);
  }

  async #appendAssessmentConfigurationRevision(
    context: TransactionContextV1,
    input: AssessmentConfigurationRevisionAppendV1,
  ): Promise<void> {
    const policy = this.#assessmentConfigurationPolicy;
    if (policy === undefined) {
      throw new AssessmentConfigurationError({
        code: "BUSINESS_BLOCKED",
        reasonCode: "assessment-configuration-policy-required",
        targetRef: asContractReference(input.revision.revisionRef),
      });
    }
    await policy.appendPreparedRevision(context, input);
  }

  async #appendIdentificationKnowledgeRelease(
    context: TransactionContextV1,
    input: {
      readonly command: Extract<
        KnowledgeGovernanceCommandV1,
        { kind: "publish-approved-release" | "rollback-by-new-release" }
      >;
      readonly atomic: AtomicCommandV1;
      readonly revision: KnowledgeRevisionV1;
      readonly releaseRef: KnowledgeReleaseRefV1;
      readonly audit: AtomicCommitV1["audit"];
      readonly recordedAt: string;
    },
  ): Promise<DomainEventV1[]> {
    if (!isIdentificationKnowledgeDefinitionTypeV1(input.revision.definitionType)) return [];
    const policy = this.#identificationKnowledgePolicy;
    if (policy === undefined) {
      throw new KnowledgeLifecycleError({
        code: "BUSINESS_BLOCKED",
        reasonCode: "identification-knowledge-policy-required",
        targetRef: asContractReference(input.releaseRef),
      });
    }
    return [
      ...(await policy.appendRelease(context, {
        command: {
          kind: input.command.kind,
          commandId: input.command.commandId,
          idempotencyKey: input.command.idempotencyKey,
          projectId: input.command.projectId,
          actorId: input.command.actorId,
          issuedAt: input.command.issuedAt,
          authorizationContextRef: input.atomic.authorizationContextRef,
        },
        revision: {
          projectId: input.revision.projectId,
          definitionType: input.revision.definitionType,
          revisionRef: input.revision.revisionRef,
          candidateArtifactRef: input.revision.candidateArtifactRef,
        },
        releaseRef: input.releaseRef,
        audit: { auditEntryId: input.audit.auditEntryId },
        recordedAt: input.recordedAt,
        requiredAt:
          input.command.kind === "publish-approved-release"
            ? input.command.payload.effectiveFrom
            : input.command.issuedAt,
        authorization: input.command.authorization,
      })),
    ];
  }

  async #appendAssessmentConfigurationRelease(
    context: TransactionContextV1,
    input: {
      readonly command: Extract<
        KnowledgeGovernanceCommandV1,
        { kind: "publish-approved-release" | "rollback-by-new-release" }
      >;
      readonly atomic: AtomicCommandV1;
      readonly revision: KnowledgeRevisionV1;
      readonly releaseRef: KnowledgeReleaseRefV1;
      readonly audit: AtomicCommitV1["audit"];
      readonly recordedAt: string;
    },
  ): Promise<DomainEventV1[]> {
    if (!isAssessmentConfigurationDefinitionTypeV1(input.revision.definitionType)) return [];
    const policy = this.#assessmentConfigurationPolicy;
    if (policy === undefined) {
      throw new AssessmentConfigurationError({
        code: "BUSINESS_BLOCKED",
        reasonCode: "assessment-configuration-policy-required",
        targetRef: asContractReference(input.releaseRef),
      });
    }
    const release: AssessmentConfigurationReleaseAppendV1 = {
      command: {
        kind: input.command.kind,
        commandId: input.command.commandId,
        idempotencyKey: input.command.idempotencyKey,
        projectId: input.command.projectId,
        actorId: input.command.actorId,
        issuedAt: input.command.issuedAt,
        authorizationContextRef: input.atomic.authorizationContextRef,
      },
      revision: input.revision,
      releaseRef: input.releaseRef,
      audit: input.audit,
      recordedAt: input.recordedAt,
    };
    return policy.appendRelease(context, release);
  }

  async #prepareScoringRuleRevision(
    command: Extract<KnowledgeGovernanceCommandV1, { kind: "submit-revision" }>,
    authorization: AuthorizationContextV2,
  ): Promise<PreparedScoringRuleV1 | undefined> {
    if (!isScoringRulesDefinitionTypeV1(command.payload.definitionType)) return undefined;
    const policy = this.#scoringRulesPolicy;
    if (policy === undefined) {
      throw new ScoringRuleError({
        code: "BUSINESS_BLOCKED",
        reasonCode: "scoring-rule-policy-required",
        targetRef: asContractReference(command.payload.candidateArtifactRef),
      });
    }
    const submission: SubmitScoringRuleRevisionV1 = {
      projectId: command.projectId,
      definitionType: command.payload.definitionType,
      candidateArtifactRef: command.payload.candidateArtifactRef,
      authorization,
      ...(command.payload.baseReleaseRef === undefined
        ? {}
        : { baseReleaseRef: command.payload.baseReleaseRef }),
    };
    return policy.prepareRevision(submission);
  }

  async #appendScoringRuleRevision(
    context: TransactionContextV1,
    input: ScoringRuleRevisionAppendV1,
  ): Promise<void> {
    const policy = this.#scoringRulesPolicy;
    if (policy === undefined) {
      throw new ScoringRuleError({
        code: "BUSINESS_BLOCKED",
        reasonCode: "scoring-rule-policy-required",
        targetRef: asContractReference(input.revisionRef),
      });
    }
    await policy.appendPreparedRevision(context, input);
  }

  async #appendScoringRuleRelease(
    context: TransactionContextV1,
    input: {
      readonly command: Extract<
        KnowledgeGovernanceCommandV1,
        { kind: "publish-approved-release" | "rollback-by-new-release" }
      >;
      readonly authorization: AuthorizationContextV2;
      readonly atomic: AtomicCommandV1;
      readonly revision: KnowledgeRevisionV1;
      readonly releaseRef: KnowledgeReleaseRefV1;
      readonly audit: AtomicCommitV1["audit"];
      readonly recordedAt: string;
    },
  ): Promise<DomainEventV1[]> {
    if (!isScoringRulesDefinitionTypeV1(input.revision.definitionType)) return [];
    const policy = this.#scoringRulesPolicy;
    if (policy === undefined) {
      throw new ScoringRuleError({
        code: "BUSINESS_BLOCKED",
        reasonCode: "scoring-rule-policy-required",
        targetRef: asContractReference(input.releaseRef),
      });
    }
    const release: ScoringRuleReleaseAppendV1 = {
      command: {
        kind: input.command.kind,
        commandId: input.command.commandId,
        idempotencyKey: input.command.idempotencyKey,
        projectId: input.command.projectId,
        actorId: input.command.actorId,
        issuedAt: input.command.issuedAt,
        authorizationContextRef: input.atomic.authorizationContextRef,
        authorization: input.authorization,
        ...(input.revision.baseReleaseRef === undefined
          ? {}
          : { baseReleaseRef: input.revision.baseReleaseRef }),
        ...(input.revision.baseRevisionRef === undefined
          ? {}
          : { baseRevisionRef: input.revision.baseRevisionRef }),
        ...(input.command.kind === "publish-approved-release" &&
        input.command.payload.confirmedConflictRefs !== undefined
          ? { confirmedConflictRefs: input.command.payload.confirmedConflictRefs }
          : {}),
      },
      revisionRef: input.revision.revisionRef,
      definitionType: input.revision.definitionType as ScoringRulesDefinitionTypeV1,
      candidateArtifactRef: input.revision.candidateArtifactRef,
      releaseRef: input.releaseRef,
      audit: { auditEntryId: input.audit.auditEntryId, version: input.audit.version },
      recordedAt: input.recordedAt,
    };
    return policy.appendRelease(context, release);
  }

  async #lock(tx: KnowledgeTransaction, key: string): Promise<void> {
    await sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`.execute(tx);
  }

  async #findRevision(
    db: Kysely<KnowledgeGovernanceDatabase>,
    projectId: string,
    revisionRef: KnowledgeRevisionRefV1,
  ) {
    const row = await db
      .selectFrom("business.knowledge_revisions")
      .selectAll()
      .where("project_id", "=", projectId)
      .where("revision_id", "=", revisionRef.reference.entityId)
      .where("version_id", "=", revisionRef.reference.versionId)
      .executeTakeFirst();
    return row === undefined ? undefined : revisionFromRow(row);
  }

  async #findRelease(
    db: Kysely<KnowledgeGovernanceDatabase>,
    projectId: string,
    releaseRef: KnowledgeReleaseRefV1,
  ) {
    const row = await db
      .selectFrom("business.knowledge_releases")
      .selectAll()
      .where("project_id", "=", projectId)
      .where("release_id", "=", releaseRef.reference.entityId)
      .where("version_id", "=", releaseRef.reference.versionId)
      .executeTakeFirst();
    return row === undefined ? undefined : releaseFromRow(row);
  }

  async #releaseFacts(
    db: Kysely<KnowledgeGovernanceDatabase>,
    projectId: string,
    definitionId: string,
  ): Promise<{
    releases: ReturnType<typeof releaseFromRow>[];
    decisions: ReturnType<typeof decisionFromRow>[];
  }> {
    const releaseRows = await db
      .selectFrom("business.knowledge_releases")
      .selectAll()
      .where("project_id", "=", projectId)
      .where("definition_id", "=", definitionId)
      .execute();
    const releases = releaseRows.map(releaseFromRow);
    const releaseIds = releases.map((release) => release.releaseRef.reference.entityId);
    const decisionRows =
      releaseIds.length === 0
        ? []
        : await db
            .selectFrom("business.knowledge_release_decisions")
            .selectAll()
            .where("project_id", "=", projectId)
            .where("release_id", "in", releaseIds)
            .execute();
    return { releases, decisions: decisionRows.map(decisionFromRow) };
  }

  #currentRelease(
    releases: readonly ReturnType<typeof releaseFromRow>[],
    decisions: readonly ReturnType<typeof decisionFromRow>[],
    requiredAt: string,
  ) {
    const requiredTime = Date.parse(requiredAt);
    const eligible = releases.filter((release) => {
      if (Date.parse(release.effectiveFrom) > requiredTime) return false;
      const deactivated = decisions.find((decision) =>
        versionedReferenceEquals(decision.releaseRef, release.releaseRef),
      );
      if (deactivated === undefined) return true;
      return Date.parse(deactivated.occurredAt) > requiredTime;
    });
    return eligible.sort(
      (left, right) => Date.parse(right.effectiveFrom) - Date.parse(left.effectiveFrom),
    )[0];
  }

  // 演进基线：不看停用决定，只取命令时刻最近一次已生效的历史发布；运行解析仍走 #currentRelease。
  #latestRelease(releases: readonly KnowledgeRelease[], requiredAt: string) {
    const requiredTime = Date.parse(requiredAt);
    return releases
      .filter((release) => Date.parse(release.effectiveFrom) <= requiredTime)
      .sort((left, right) => Date.parse(right.effectiveFrom) - Date.parse(left.effectiveFrom))[0];
  }

  async #lookupPriorCommand(command: AtomicCommandV1): Promise<string> {
    try {
      const row = await this.#db
        .selectFrom("business.command_receipts")
        .select("command_id")
        .where("project_id", "=", command.projectId)
        .where("command_kind", "=", command.commandKind)
        .where("idempotency_key", "=", command.idempotencyKey)
        .executeTakeFirst();
      return row?.command_id ?? "unknown-command";
    } catch {
      return "unknown-command";
    }
  }

  async #mapError(
    error: unknown,
    context: {
      readonly branch: ModuleBranchV1;
      readonly causalRunId: string;
      readonly command?: AtomicCommandV1;
    },
  ): Promise<ModuleErrorV1> {
    const failure = lifecycleFailureFrom(error);
    if (failure !== undefined) {
      if (failure.code === "AUTHORIZATION_DENIED") {
        return moduleError({
          code: failure.code,
          branch: context.branch,
          causalRunId: context.causalRunId,
        });
      }
      if (failure.code === "BUSINESS_BLOCKED") {
        return moduleError({
          code: failure.code,
          blockerKind: failure.reasonCode,
          blockerRef: failure.targetRef,
          causalRunId: context.causalRunId,
        });
      }
      if (failure.code === "IDEMPOTENCY_CONFLICT") {
        return moduleError({
          code: failure.code,
          idempotencyKey: context.command?.idempotencyKey ?? "unknown-idempotency",
          priorCommandId: "unknown-command",
          causalRunId: context.causalRunId,
        });
      }
      return moduleError({
        code: failure.code,
        targetRef: failure.targetRef,
        ...(failure.currentRef === undefined ? {} : { currentRef: failure.currentRef }),
        causalRunId: context.causalRunId,
      });
    }
    const assessmentFailure = assessmentConfigurationFailureFrom(error);
    if (assessmentFailure !== undefined) {
      if (assessmentFailure.code === "AUTHORIZATION_DENIED") {
        return moduleError({
          code: assessmentFailure.code,
          branch: context.branch,
          causalRunId: context.causalRunId,
        });
      }
      if (assessmentFailure.code === "BUSINESS_BLOCKED") {
        return moduleError({
          code: assessmentFailure.code,
          blockerKind: assessmentFailure.reasonCode,
          blockerRef: assessmentFailure.targetRef,
          causalRunId: context.causalRunId,
        });
      }
      if (assessmentFailure.code === "IDEMPOTENCY_CONFLICT") {
        return moduleError({
          code: assessmentFailure.code,
          idempotencyKey: context.command?.idempotencyKey ?? "unknown-idempotency",
          priorCommandId: "unknown-command",
          causalRunId: context.causalRunId,
        });
      }
      if (
        assessmentFailure.code === "TRANSIENT_FAILURE" ||
        assessmentFailure.code === "TERMINAL_FAILURE"
      ) {
        return moduleError({ code: assessmentFailure.code, causalRunId: context.causalRunId });
      }
      return moduleError({
        code: assessmentFailure.code,
        targetRef: assessmentFailure.targetRef,
        causalRunId: context.causalRunId,
      });
    }
    const scoringFailure = scoringRuleFailureFrom(error);
    if (scoringFailure !== undefined) {
      if (scoringFailure.code === "AUTHORIZATION_DENIED") {
        return moduleError({
          code: scoringFailure.code,
          branch: context.branch,
          causalRunId: context.causalRunId,
        });
      }
      if (scoringFailure.code === "BUSINESS_BLOCKED") {
        return moduleError({
          code: scoringFailure.code,
          blockerKind: scoringFailure.reasonCode,
          blockerRef: scoringFailure.targetRef,
          causalRunId: context.causalRunId,
        });
      }
      if (scoringFailure.code === "IDEMPOTENCY_CONFLICT") {
        return moduleError({
          code: scoringFailure.code,
          idempotencyKey: context.command?.idempotencyKey ?? "unknown-idempotency",
          priorCommandId: "unknown-command",
          causalRunId: context.causalRunId,
        });
      }
      if (
        scoringFailure.code === "TRANSIENT_FAILURE" ||
        scoringFailure.code === "TERMINAL_FAILURE"
      ) {
        return moduleError({ code: scoringFailure.code, causalRunId: context.causalRunId });
      }
      if (scoringFailure.code === "UNSUPPORTED_CONTRACT") {
        return moduleError({ code: "UNSUPPORTED_CONTRACT", causalRunId: context.causalRunId });
      }
      return moduleError({
        code: scoringFailure.code,
        targetRef: scoringFailure.targetRef,
        causalRunId: context.causalRunId,
      });
    }
    if (error instanceof AccessServiceError) {
      if (error.details.code === "ACCESS_TRANSIENT_FAILURE") {
        return moduleError({ code: "TRANSIENT_FAILURE", causalRunId: context.causalRunId });
      }
      if (error.details.code === "ACCESS_TERMINAL_FAILURE") {
        return moduleError({ code: "TERMINAL_FAILURE", causalRunId: context.causalRunId });
      }
      return moduleError({
        code: "AUTHORIZATION_DENIED",
        branch: context.branch,
        causalRunId: context.causalRunId,
      });
    }
    const mapped = mapPostgresError(error, "knowledge-governance.adapter");
    if (mapped.code === "IDEMPOTENCY_CONFLICT" && context.command !== undefined) {
      return moduleError({
        code: "IDEMPOTENCY_CONFLICT",
        idempotencyKey: context.command.idempotencyKey,
        priorCommandId: await this.#lookupPriorCommand(context.command),
        causalRunId: context.causalRunId,
      });
    }
    return moduleError({
      code:
        mapped.retryable || mapped.code === "CONNECTION_FAILED"
          ? "TRANSIENT_FAILURE"
          : "TERMINAL_FAILURE",
      causalRunId: context.causalRunId,
    });
  }
}

const throwLifecycle = (
  code: KnowledgeLifecycleError["failure"]["code"],
  reasonCode: string,
  targetRef: ContractReferenceV1,
  currentRef?: ContractReferenceV1,
): never => {
  throw new KnowledgeLifecycleError({
    code,
    reasonCode,
    targetRef,
    ...(currentRef === undefined ? {} : { currentRef }),
  });
};

export const createPostgresKnowledgeGovernanceAdapter = (
  options: PostgresKnowledgeGovernanceAdapterOptionsV1,
): PostgresKnowledgeGovernanceAdapter => new PostgresKnowledgeGovernanceAdapter(options);
