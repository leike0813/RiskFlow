import { TextDecoder } from "node:util";

import { sql, type Kysely } from "kysely";
import {
  MaterialOriginalRefV1Schema,
  EvidenceReferenceV2Schema,
  type MaterialOriginalRefV1,
} from "@riskflow/contracts/common";
import {
  MaterialPublicationSourceV1Schema,
  MaterialPublicationV1Schema,
} from "@riskflow/contracts/materials";
import { ProjectRuleSetDocumentV1Schema } from "@riskflow/contracts/project-rules";
import { MaterialError, type MaterialPublicationLookupV1 } from "@riskflow/core/materials";
import type { TransactionContextV1 } from "@riskflow/core/persistence";

import {
  KnowledgeGovernanceReadQueryV1Schema,
  ContentArtifactRefV1Schema,
  DiagnosticArtifactRefV1Schema,
  ReviewDecisionRefV1Schema,
  KnowledgeReleaseRefV1Schema,
  type KnowledgeReleaseRefV1,
  type KnowledgeDefinitionTypeV1,
  type KnowledgeGovernanceLifecycleFilterV1,
  type KnowledgeGovernanceListItemV1,
  KnowledgeGovernanceReadBodyV1Schema,
  type KnowledgeGovernanceReadBodyV1,
  type KnowledgeGovernanceReadPortV1,
  type KnowledgeGovernanceReadQueryV1,
  type KnowledgeGovernanceReadResultV1,
  type AuthorizationContextV2,
  type DiagnosticArtifactRefV1,
  type KnowledgeRevisionLifecycleStatusV1,
  type ModuleBranchV1,
  type ModuleErrorV1,
  type SourceVersionRefV1,
  type SpatialScopeRefV1,
} from "@riskflow/contracts/ports";
import {
  ACCESS_POLICY_REF_V1,
  AccessServiceError,
  grantsBranchActions,
  type AuthorizationDecisionV1,
  type LocalIdentityAccessV1,
} from "@riskflow/core/access";
import {
  ArtifactReadRequestV1Schema,
  ArtifactRefV1Schema,
  ArtifactStoreError,
  type ArtifactManifestReaderV1,
  type ArtifactManifestV1,
  type ArtifactReadHandleV1,
  type ArtifactStoreV1,
} from "@riskflow/core/artifacts";
import {
  ASSESSMENT_CONFIGURATION_ARTIFACT_PURPOSE_CODE_V1,
  DeviationPolicyDocumentV1Schema,
  ForecastPolicyDocumentV1Schema,
  IndicatorFieldMappingDocumentV1Schema,
  IndicatorSystemDocumentV1Schema,
  JointTriggerPolicyDocumentV1Schema,
  MeasureLibraryDocumentV1Schema,
  MonitoringWarningThresholdDocumentV1Schema,
  RiskAcceptanceThresholdDocumentV1Schema,
  RiskMatrixDocumentV1Schema,
  ScoringStrategyDocumentV1Schema,
  WeightSetDocumentV1Schema,
} from "@riskflow/core/assessment-config";
import {
  CaseLibraryPackageV1Schema,
  ProcessModelPackageV1Schema,
  RiskMechanismPackageV1Schema,
  StandardLibraryPackageV1Schema,
} from "@riskflow/core/identification-knowledge";
import {
  deriveKnowledgeRevisionStatus,
  KnowledgeReviewLinkV1Schema,
  parseKnowledgeRevision,
  KnowledgePublicationOriginSchema,
} from "@riskflow/core/knowledge-governance";
import {
  APPLICABLE_RULE_SET_ARTIFACT_PURPOSE_CODE_V1,
  ApplicableRuleSetDocumentV1Schema,
  STRUCTURED_SCORING_RULE_ARTIFACT_PURPOSE_CODE_V1,
  StructuredScoringRuleDocumentV1Schema,
} from "@riskflow/core/scoring-rules";
import { StructuredScoringRuleSchema } from "@riskflow/contracts/records";
import {
  IDENTIFICATION_KNOWLEDGE_CANDIDATE_PURPOSE_V1,
  IDENTIFICATION_KNOWLEDGE_PACKAGE_PURPOSE_V1,
} from "../identification-knowledge/purposes.js";
import type { PostgresDatabase } from "../postgres/types.js";
import type { PostgresAssessmentConfigurationAdapter } from "../assessment-config/index.js";
import { SYSTEM_NAMESPACE, getPostgresTransaction } from "../postgres/transaction-unit.js";

/** 服务端登记事实端口；正文入口仍须经过 C06 和 C04。 */
export class PostgresMaterialPublicationReaderV1 implements MaterialPublicationLookupV1 {
  constructor(
    private readonly db: Kysely<PostgresDatabase>,
    private readonly now: () => Date = () => new Date(),
  ) {}

  readCurrentPublication(materialId: string) {
    return this.#read(materialId);
  }

  /** 材料共享只核验精确已登记来源，正文权限由材料共享协调者另行裁决。 */
  async readPublishedArtifactReleases(input: {
    readonly projectId: string;
    readonly artifactRef: import("@riskflow/contracts/ports").ContentArtifactRefV1;
    readonly transaction?: TransactionContextV1;
  }): Promise<readonly KnowledgeReleaseRefV1[]> {
    const at = this.now();
    const rows = await sql<{ release_id: string; version_id: string }>`
      SELECT r.release_id, r.version_id
      FROM business.knowledge_revisions v
      JOIN business.knowledge_releases r ON r.project_id = v.project_id
        AND r.revision_id = v.revision_id AND r.revision_version_id = v.version_id
      WHERE v.project_id = ${input.projectId}
        AND v.candidate_artifact_entity_id = ${input.artifactRef.reference.entityId}
        AND v.candidate_artifact_version_id = ${input.artifactRef.reference.versionId}
        AND v.definition_type <> 'material-publication'
        AND r.effective_from <= ${at} AND r.recorded_at <= ${at}
        AND NOT EXISTS (SELECT 1 FROM business.knowledge_release_decisions d
          WHERE d.project_id = r.project_id AND d.release_id = r.release_id
            AND d.release_version_id = r.version_id AND d.decision = 'deactivated'
            AND d.occurred_at <= ${at} AND d.recorded_at <= ${at})
      ORDER BY r.release_id, r.version_id LIMIT 51
    `.execute(input.transaction ? getPostgresTransaction(input.transaction) : this.db);
    if (rows.rows.length > 50) throw new MaterialError("BUSINESS_BLOCKED");
    return rows.rows.map((row) =>
      KnowledgeReleaseRefV1Schema.parse({
        kind: "knowledge-release",
        reference: { entityId: row.release_id, versionId: row.version_id },
      }),
    );
  }

  async areReleasesActive(input: {
    readonly projectId: string;
    readonly releaseRefs: readonly KnowledgeReleaseRefV1[];
    readonly transaction?: TransactionContextV1;
  }) {
    if (input.releaseRefs.length === 0 || input.releaseRefs.length > 50) return false;
    const refs = input.releaseRefs.map((reference) => KnowledgeReleaseRefV1Schema.parse(reference));
    const at = this.now();
    const rows = await sql<{ release_id: string; version_id: string }>`
      SELECT r.release_id, r.version_id FROM business.knowledge_releases r
      WHERE r.project_id = ${input.projectId}
        AND (r.release_id, r.version_id) IN (${sql.join(refs.map((ref) => sql`(${ref.reference.entityId}, ${ref.reference.versionId})`))})
        AND r.effective_from <= ${at} AND r.recorded_at <= ${at}
        AND NOT EXISTS (SELECT 1 FROM business.knowledge_release_decisions d
          WHERE d.project_id = r.project_id AND d.release_id = r.release_id
            AND d.release_version_id = r.version_id AND d.decision = 'deactivated'
            AND d.occurred_at <= ${at} AND d.recorded_at <= ${at})
      LIMIT 51
    `.execute(input.transaction ? getPostgresTransaction(input.transaction) : this.db);
    return rows.rows.length === refs.length;
  }

  readPublicationForOriginal(materialId: string, originalRef: MaterialOriginalRefV1) {
    return this.#read(materialId, MaterialOriginalRefV1Schema.parse(originalRef));
  }

  readPublication(reference: KnowledgeReleaseRefV1, context?: TransactionContextV1) {
    return this.#read(undefined, undefined, KnowledgeReleaseRefV1Schema.parse(reference), context);
  }

  async #read(
    materialId: string | undefined,
    originalRef?: MaterialOriginalRefV1,
    publicationRef?: KnowledgeReleaseRefV1,
    context?: TransactionContextV1,
  ) {
    const at = this.now();
    const result = await sql<{
      release_id: string;
      version_id: string;
      material_publication_source: unknown;
      publication_origin: unknown;
      review_decision_ref: unknown;
      actor_ref: string;
      action: string;
      recorded_at: Date | string;
      withdrawn: boolean;
    }>`SELECT r.release_id, r.version_id, r.material_publication_source,
      r.publication_origin, r.review_decision_ref, r.actor_ref,
      a.action, a.recorded_at,
      EXISTS (SELECT 1 FROM business.knowledge_release_decisions x
        WHERE x.project_id = r.project_id AND x.release_id = r.release_id
          AND x.release_version_id = r.version_id AND x.decision = 'deactivated'
          AND x.occurred_at <= ${at} AND x.recorded_at <= ${at}) AS withdrawn
      FROM business.knowledge_definitions d
      JOIN business.knowledge_releases r ON r.project_id = d.project_id
        AND r.definition_id = d.definition_id AND r.definition_version_id = d.version_id
      JOIN audit.entries a ON a.project_id = r.project_id AND a.audit_entry_id = r.audit_entry_id
      WHERE d.owner_kind = 'system' AND d.project_id = ${SYSTEM_NAMESPACE}
        AND d.definition_type = 'material-publication'
        AND r.definition_type = 'material-publication'
        AND r.material_publication_source->>'materialId' = d.subject_key
        ${materialId === undefined ? sql`` : sql`AND d.subject_key = ${materialId}`}
        ${publicationRef === undefined ? sql`` : sql`AND r.release_id = ${publicationRef.reference.entityId} AND r.version_id = ${publicationRef.reference.versionId}`}
        AND r.effective_from <= ${at} AND r.recorded_at <= ${at}
        ${originalRef === undefined ? sql`` : sql`AND r.material_publication_source->'originalRef' = ${JSON.stringify(originalRef)}::jsonb`}
      ORDER BY r.effective_from DESC, r.recorded_at DESC, r.release_id DESC
      LIMIT 1`.execute(context === undefined ? this.db : getPostgresTransaction(context));
    const row = result.rows[0];
    if (row === undefined) return undefined;
    const source = MaterialPublicationSourceV1Schema.parse(row.material_publication_source);
    const origin =
      row.publication_origin === null
        ? undefined
        : KnowledgePublicationOriginSchema.parse(row.publication_origin);
    if (
      origin?.kind === "derived-approved" ||
      (origin?.kind === "preapproved-package" && origin.registeredBy !== row.actor_ref)
    )
      throw new MaterialError("BUSINESS_BLOCKED");
    return MaterialPublicationV1Schema.parse({
      ...source,
      publicationRef: {
        kind: "knowledge-release",
        reference: { entityId: row.release_id, versionId: row.version_id },
      },
      approval:
        origin?.kind === "preapproved-package"
          ? origin
          : origin?.kind === "human-reviewed"
            ? {
                kind: "user-confirmed",
                decisionRef: origin.reviewDecisionRef.reference,
              }
            : origin?.kind === "command-confirmed"
              ? origin
              : row.review_decision_ref !== null
                ? {
                    kind: "user-confirmed",
                    decisionRef: ReviewDecisionRefV1Schema.parse(row.review_decision_ref).reference,
                  }
                : // 发布命令自带人工确认（design D-06）：确认人即发布命令执行者。
                  { kind: "command-confirmed", confirmedBy: row.actor_ref },
      status: row.withdrawn ? "withdrawn" : "published",
      audit: { actorId: row.actor_ref, action: row.action, recordedAt: asIso(row.recorded_at) },
    });
  }
}

/**
 * 定义类型 → 该类正文工件允许的用途码集合。
 *
 * C04 判定读取时 `purposeCode` 必须与工件 manifest 逐字相等，因此治理读不能自造用途码：
 * 正文按登记 manifest 上的原用途一次选择（design D-06）。允许集合由各拥有方常量与
 * 已存在的历史用途决定——C17 正式候选包与旧已登记包都属同一类正文；C18 配置沿
 * `assessment-configuration`；C19 规则沿各自常量。不接受客户端用途，也不在失败后逐码试读。
 */
const governanceArtifactPurposeCodesV1 = (definitionType: string): readonly string[] => {
  switch (definitionType) {
    case "process-model":
    case "risk-mechanism":
    case "standard-library":
    case "case-library":
      return [
        IDENTIFICATION_KNOWLEDGE_PACKAGE_PURPOSE_V1,
        IDENTIFICATION_KNOWLEDGE_CANDIDATE_PURPOSE_V1,
      ];
    case "structured-scoring-rule":
      return [STRUCTURED_SCORING_RULE_ARTIFACT_PURPOSE_CODE_V1];
    case "applicable-rule-set":
      return [APPLICABLE_RULE_SET_ARTIFACT_PURPOSE_CODE_V1];
    case "project-rule-set":
      return ["knowledge-modeling.project-rule-set"];
    case "risk-matrix":
    case "measure-library":
    case "indicator-system":
    case "indicator-field-mapping":
    case "weight-set":
    case "scoring-strategy":
    case "risk-acceptance-threshold":
    case "monitoring-warning-threshold":
    case "joint-trigger-policy":
    case "forecast-policy":
    case "deviation-policy":
      return [ASSESSMENT_CONFIGURATION_ARTIFACT_PURPOSE_CODE_V1];
    default:
      return [];
  }
};

type TimestampColumn = Date | string;

interface KnowledgeDefinitionRow {
  definition_id: string;
  version_id: string;
  project_id: string;
  definition_type: string;
}

interface KnowledgeRevisionRow {
  revision_id: string;
  version_id: string;
  definition_id: string;
  definition_version_id: string;
  project_id: string;
  definition_type: string;
  candidate_artifact_ref: unknown;
  evidence_references: unknown;
  base_release_ref: unknown;
  base_revision_ref: unknown;
  artifact_identity_digest: string;
  command_id: string;
  actor_ref: string;
  authorization_context_ref: unknown;
  occurred_at: TimestampColumn;
  recorded_at: TimestampColumn;
  persisted_at: TimestampColumn | null;
}

interface KnowledgeReviewLinkRow {
  review_attempt_id: string;
  project_id: string;
  revision_id: string;
  revision_version_id: string;
  revision_ref: unknown;
  review_policy_ref: unknown;
  validation_snapshot_ref: unknown;
  evidence_snapshot_ref: unknown;
  waiting_run_ref: unknown;
  review_task_ref: unknown;
  review_decision_ref: unknown;
  state: "waiting" | "linked";
  requested_by: string;
  authorization_context_ref: unknown;
  requested_at: TimestampColumn;
  occurred_at: TimestampColumn;
  recorded_at: TimestampColumn;
  persisted_at: TimestampColumn | null;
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
  revision_ref: unknown;
  effective_from: TimestampColumn;
  recorded_at: TimestampColumn;
}

interface KnowledgeReleaseDecisionRow {
  release_id: string;
  project_id: string;
  decision: "deactivated";
  occurred_at: TimestampColumn;
  recorded_at: TimestampColumn;
}

type GovernanceReadDatabase = PostgresDatabase & {
  "business.knowledge_definitions": KnowledgeDefinitionRow;
  "business.knowledge_revisions": KnowledgeRevisionRow;
  "business.knowledge_review_links": KnowledgeReviewLinkRow;
  "business.knowledge_releases": KnowledgeReleaseRow;
  "business.knowledge_release_decisions": KnowledgeReleaseDecisionRow;
};

const asIso = (value: Date | string): string =>
  value instanceof Date ? value.toISOString() : new Date(value).toISOString();

const governanceError = (
  code: "AUTHORIZATION_DENIED" | "UNSUPPORTED_CONTRACT" | "TRANSIENT_FAILURE" | "TERMINAL_FAILURE",
  causalRunId: string,
  diagnosticRef: DiagnosticArtifactRefV1 = {
    kind: "diagnostic-artifact",
    reference: { entityId: "knowledge-governance-read-failure", versionId: "1" },
  },
): ModuleErrorV1 => {
  if (code === "AUTHORIZATION_DENIED") {
    return {
      code,
      category: "authorization",
      retryable: false,
      requiredActions: ["read-project-business-facts"],
      authorizationPolicyRef: ACCESS_POLICY_REF_V1,
      stageCode: "knowledge-modeling.governance-read",
      occurredAt: new Date().toISOString(),
      causalRunId,
    } as ModuleErrorV1;
  }
  if (code === "UNSUPPORTED_CONTRACT") {
    return {
      code,
      category: "technical",
      retryable: false,
      schemaVersion: "1",
      stageCode: "knowledge-modeling.governance-read",
      occurredAt: new Date().toISOString(),
      causalRunId,
    } as ModuleErrorV1;
  }
  if (code === "TERMINAL_FAILURE") {
    // 终止失败不再提示重试；诊断引用沿用造成失败的 C04 错误，不另造诊断工件。
    return {
      code,
      category: "technical",
      retryable: false,
      diagnosticRef,
      stageCode: "knowledge-modeling.governance-read",
      occurredAt: new Date().toISOString(),
      causalRunId,
    } as ModuleErrorV1;
  }
  return {
    code,
    category: "technical",
    retryable: true,
    attempt: 1,
    retryPolicyRef: { entityId: "knowledge-governance-retry-policy", versionId: "1" },
    diagnosticRef,
    stageCode: "knowledge-modeling.governance-read",
    occurredAt: new Date().toISOString(),
    causalRunId,
  } as ModuleErrorV1;
};

const failed = (error: ModuleErrorV1): KnowledgeGovernanceReadResultV1 => ({
  kind: "failed",
  error,
});

const denied = (queryId: string): KnowledgeGovernanceReadResultV1 =>
  failed(governanceError("AUTHORIZATION_DENIED", queryId));

const unsupported = (queryId: string): KnowledgeGovernanceReadResultV1 =>
  failed(governanceError("UNSUPPORTED_CONTRACT", queryId));

const transient = (
  queryId: string,
  diagnosticRef?: DiagnosticArtifactRefV1,
): KnowledgeGovernanceReadResultV1 =>
  failed(governanceError("TRANSIENT_FAILURE", queryId, diagnosticRef));

const terminal = (
  queryId: string,
  diagnosticRef: DiagnosticArtifactRefV1,
): KnowledgeGovernanceReadResultV1 =>
  failed(governanceError("TERMINAL_FAILURE", queryId, diagnosticRef));

/** 治理正文读取的读取上界：与原 C32 读取上界一致，超限明确失败，不截断。 */
const GOVERNANCE_BODY_MAX_BYTES_V1 = 4 * 1024 * 1024;

/**
 * 正文读取失败的收口形态：拒绝、内容不匹配、可重试与终止互不混淆。
 * `diagnosticRef` 取自造成失败的 C04 错误，不另造诊断工件。
 */
type GovernanceBodyFailureV1 =
  | { readonly kind: "denied" }
  | { readonly kind: "unsupported" }
  | { readonly kind: "transient"; readonly diagnosticRef?: DiagnosticArtifactRefV1 }
  | { readonly kind: "terminal"; readonly diagnosticRef: DiagnosticArtifactRefV1 };

type GovernanceArtifactTextOutcomeV1 =
  { readonly kind: "succeeded"; readonly text: string } | GovernanceBodyFailureV1;

type GovernanceBodyOutcomeV1 =
  | { readonly kind: "succeeded"; readonly body: KnowledgeGovernanceReadBodyV1 }
  | GovernanceBodyFailureV1;

/** 正文映射的统一出口：正文按公共联合定型，分支不再各自推断。 */
const succeeded = (body: KnowledgeGovernanceReadBodyV1): GovernanceBodyOutcomeV1 => ({
  kind: "succeeded",
  body,
});

/** 正文失败的统一出口：失败形态只由分类器决定，调用方逐字传播，不各自降级。 */
const failedBody = (
  queryId: string,
  failure: GovernanceBodyFailureV1,
): KnowledgeGovernanceReadResultV1 => {
  switch (failure.kind) {
    case "denied":
      return denied(queryId);
    case "unsupported":
      return unsupported(queryId);
    case "transient":
      return transient(queryId, failure.diagnosticRef);
    case "terminal":
      return terminal(queryId, failure.diagnosticRef);
  }
};

/**
 * C04 读取失败的分类：权限与目标缺失同形拒绝；不可重试的内容问题按内容不匹配收口；
 * 其余已知错误按自身 `retryable` 保留可重试/终止，未知技术故障沿用可重试语义——
 * 绝不改写成权限拒绝，也不把终止失败提示成可重试（design D-06）。
 */
const classifyArtifactReadError = (error: unknown): GovernanceBodyFailureV1 => {
  if (error instanceof AccessServiceError) {
    const details = error.details;
    if (
      details.code === "AUTHORIZATION_DENIED" ||
      details.code === "AUTHENTICATION_REJECTED" ||
      details.code === "PASSWORD_CHANGE_REQUIRED" ||
      details.code === "SESSION_EXPIRED" ||
      details.code === "SESSION_REVOKED"
    ) {
      return { kind: "denied" };
    }
    const diagnostic = DiagnosticArtifactRefV1Schema.safeParse(details.diagnosticRef);
    if (!diagnostic.success) return { kind: "unsupported" };
    return details.retryable
      ? { kind: "transient", diagnosticRef: diagnostic.data }
      : { kind: "terminal", diagnosticRef: diagnostic.data };
  }
  if (error instanceof ArtifactStoreError) {
    if (error.code === "ARTIFACT_ACCESS_DENIED" || error.code === "ARTIFACT_REFERENCE_NOT_FOUND") {
      return { kind: "denied" };
    }
    if (
      error.code === "ARTIFACT_TOO_LARGE" ||
      error.code === "ARTIFACT_HASH_MISMATCH" ||
      error.code === "ARTIFACT_INTEGRITY_FAILURE" ||
      error.code === "ARTIFACT_UNSUPPORTED_VERSION" ||
      error.code === "ARTIFACT_INPUT_INVALID"
    ) {
      return { kind: "unsupported" };
    }
    return error.retryable
      ? { kind: "transient", diagnosticRef: error.diagnosticRef }
      : { kind: "terminal", diagnosticRef: error.diagnosticRef };
  }
  return { kind: "transient" };
};

/**
 * 目录游标：原 base64url JSON 惯例，固定携带工程、类型、筛选与偏移（design D-05）。
 *
 * 游标只表示"这次筛选下的第几页"，因此必须与当前请求的筛选完全一致：换工程、换类型、
 * 换状态筛选或换关键字后，旧游标一律拒绝，不串到别的目录。偏移是非负安全整数。
 */
interface GovernanceCatalogCursorV1 {
  readonly projectId: string;
  readonly definitionType: string;
  readonly lifecycleStatus?: string;
  readonly keyword?: string;
  readonly offset: number;
}

const GOVERNANCE_CURSOR_FIELDS_V1 = [
  "projectId",
  "definitionType",
  "lifecycleStatus",
  "keyword",
  "offset",
] as const;

const encodeCatalogCursor = (cursor: GovernanceCatalogCursorV1): string =>
  Buffer.from(
    JSON.stringify({
      projectId: cursor.projectId,
      definitionType: cursor.definitionType,
      ...(cursor.lifecycleStatus === undefined ? {} : { lifecycleStatus: cursor.lifecycleStatus }),
      ...(cursor.keyword === undefined ? {} : { keyword: cursor.keyword }),
      offset: cursor.offset,
    }),
    "utf8",
  ).toString("base64url");

const decodeCatalogCursor = (cursor: string): GovernanceCatalogCursorV1 | "invalid" => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  } catch {
    return "invalid";
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return "invalid";
  const record = parsed as Record<string, unknown>;
  if (
    !Object.keys(record).every((field) =>
      (GOVERNANCE_CURSOR_FIELDS_V1 as readonly string[]).includes(field),
    )
  )
    return "invalid";
  if (typeof record.projectId !== "string" || typeof record.definitionType !== "string") {
    return "invalid";
  }
  if (record.lifecycleStatus !== undefined && typeof record.lifecycleStatus !== "string") {
    return "invalid";
  }
  if (record.keyword !== undefined && typeof record.keyword !== "string") return "invalid";
  if (
    typeof record.offset !== "number" ||
    !Number.isSafeInteger(record.offset) ||
    record.offset < 0
  ) {
    return "invalid";
  }
  return {
    projectId: record.projectId,
    definitionType: record.definitionType,
    ...(record.lifecycleStatus === undefined ? {} : { lifecycleStatus: record.lifecycleStatus }),
    ...(record.keyword === undefined ? {} : { keyword: record.keyword }),
    offset: record.offset,
  };
};

const revisionRefOf = (row: KnowledgeRevisionRow) => ({
  kind: "knowledge-revision" as const,
  reference: { entityId: row.revision_id, versionId: row.version_id },
});

/** 目录派生行：稳定定义 + 当前修订/发布 + 生命周期状态 + 更新时间。 */
interface GovernanceCatalogRowV1 {
  readonly summary: string | null;
  readonly definition_id: string;
  readonly definition_version_id: string;
  readonly definition_type: string;
  readonly subject_key: string;
  readonly revision_id: string | null;
  readonly revision_version_id: string | null;
  readonly release_id: string | null;
  readonly release_version_id: string | null;
  readonly lifecycle_status: string;
  readonly updated_at: TimestampColumn;
}

/**
 * 目录派生状态：稳定定义按工程与类型限定，当前修订、当前有效发布、最近发布与停用事实
 * 各自在 SQL 内以有界查询取得，不在应用侧取全历史再筛选。
 */
const governanceCatalogStateSql = (projectId: string, definitionType: string) => sql`
  SELECT
    d.definition_id,
    d.version_id AS definition_version_id,
    d.definition_type,
    d.subject_key,
    lr.revision_id,
    lr.revision_version_id,
    ar.release_id,
    ar.release_version_id,
    COALESCE(GREATEST(lr.recorded_at, lr_all.recorded_at), TIMESTAMPTZ 'epoch') AS updated_at,
    CASE
      WHEN ar.release_id IS NOT NULL THEN 'published'
      WHEN EXISTS (
        SELECT 1 FROM business.knowledge_release_decisions dc
        WHERE dc.project_id = d.project_id
          AND dc.definition_id = d.definition_id
          AND dc.decision = 'deactivated'
      ) THEN 'deactivated'
      WHEN EXISTS (
        SELECT 1 FROM business.knowledge_review_links l
        WHERE l.project_id = d.project_id
          AND l.revision_id = lr.revision_id
          AND l.review_decision_ref IS NULL
      ) THEN 'in-review'
      ELSE 'draft'
    END AS lifecycle_status
  FROM business.knowledge_definitions d
  LEFT JOIN LATERAL (
    SELECT r.revision_id, r.version_id AS revision_version_id, r.recorded_at
    FROM business.knowledge_revisions r
    WHERE r.project_id = d.project_id AND r.definition_id = d.definition_id
    ORDER BY r.recorded_at DESC, r.revision_id ASC
    LIMIT 1
  ) lr ON TRUE
  LEFT JOIN LATERAL (
    SELECT rl.release_id, rl.version_id AS release_version_id
    FROM business.knowledge_releases rl
    WHERE rl.project_id = d.project_id AND rl.definition_id = d.definition_id
      AND NOT EXISTS (
        SELECT 1 FROM business.knowledge_release_decisions dc
        WHERE dc.project_id = rl.project_id
          AND dc.release_id = rl.release_id
          AND dc.decision = 'deactivated'
      )
    ORDER BY rl.recorded_at DESC, rl.release_id ASC
    LIMIT 1
  ) ar ON TRUE
  LEFT JOIN LATERAL (
    SELECT rl.recorded_at
    FROM business.knowledge_releases rl
    WHERE rl.project_id = d.project_id AND rl.definition_id = d.definition_id
    ORDER BY rl.recorded_at DESC, rl.release_id ASC
    LIMIT 1
  ) lr_all ON TRUE
  WHERE d.project_id = ${projectId} AND d.definition_type = ${definitionType}
`;

/** 目录筛选：关键字只匹配既有定义身份，状态筛选作用于派生生命周期状态。 */
const governanceCatalogFilteredSql = (
  projectId: string,
  definitionType: string,
  keyword: string | undefined,
  lifecycleStatus: string | undefined,
) => {
  const state = governanceCatalogStateSql(projectId, definitionType);
  return sql`
    SELECT * FROM (${state}) AS catalog_state
    WHERE (
      ${
        keyword === undefined
          ? sql.lit(true)
          : sql`position(lower(${keyword}) in lower(catalog_state.definition_id)) > 0`
      }
    )
    AND (
      ${
        lifecycleStatus === undefined
          ? sql.lit(true)
          : sql`catalog_state.lifecycle_status = ${lifecycleStatus}`
      }
    )
  `;
};

const definitionRefOf = (row: {
  definition_id: string;
  version_id?: string;
  definition_version_id?: string;
}) => ({
  kind: "knowledge-definition" as const,
  reference: {
    entityId: row.definition_id,
    versionId: row.definition_version_id ?? row.version_id ?? "1",
  },
});

const releaseRefOf = (row: KnowledgeReleaseRow) => ({
  kind: "knowledge-release" as const,
  reference: { entityId: row.release_id, versionId: row.version_id },
});

export interface PostgresKnowledgeGovernanceReadAdapterOptionsV1 {
  readonly db: Kysely<PostgresDatabase>;
  readonly access: LocalIdentityAccessV1 &
    Partial<
      Pick<
        import("../auth/postgres-local-identity-access.js").PostgresLocalIdentityAccess,
        "workspaceVisibility"
      >
    >;
  readonly artifactStore: ArtifactStoreV1;
  /**
   * 精确登记工件 manifest 的读取接缝（design D-06）：复用 C04 组合根已有的
   * `foundation.readArtifactManifest`，类型沿用 C04 的 `ArtifactManifestReaderV1`。
   *
   * C04 判定读取时 `purposeCode` 必须与 manifest 逐字相等，而正式 C17 候选包与旧已登记包
   * 的用途不同：治理读必须先按精确登记工件取到 manifest，才能一次选定合法用途；自造用途码
   * 只会让正式发布在读面关闭失败。该接缝是必需的：没有 manifest 就没有合法用途。
   */
  readonly readManifest: ArtifactManifestReaderV1;
  /**
   * 正文读取的用途签发接缝（design D-06）：与 C17/C25 组合根同形的内部接缝。
   *
   * 页面为「列出定义/读一页目录」申请的上下文不带任何来源授权，而定义正文来自 C19 编制、
   * 其访问快照带来源授权——沿用列表上下文会让每一页正文都在 C04 关闭失败。正文因此按
   * 自身用途另签：同一主体与工程、同一个读分支、独立请求身份；签发失败直接收口，
   * 不复用历史上下文绕过当前来源授权。
   */
  readonly authorizeDownstream?: KnowledgeGovernanceDownstreamAuthorizerV1;
  readonly readIndicatorSystemForConfiguration?: PostgresAssessmentConfigurationAdapter["readIndicatorSystemForConfiguration"];
}

export type KnowledgeGovernanceDownstreamAuthorizerV1 = (request: {
  readonly branch: ModuleBranchV1;
  readonly invocationId: string;
  readonly projectId: string;
  readonly actorId: string;
  readonly requestedAt: string;
  readonly requestedSpatialScopeRefs?: readonly SpatialScopeRefV1[];
  readonly requestedSourceVersionRefs?: readonly SourceVersionRefV1[];
}) => Promise<AuthorizationContextV2>;

/**
 * C32 知识治理只读适配器（IP-04）。只读组合治理模块既有定义/修订/发布/决定行与 C04 候选
 * 工件，不写治理事实；列表不返回正文；精确读取按写路径 Schema 解析正文并映射为 C32 读取
 * DTO；无权、跨工程与不存在同形失败。
 */
/** 指向其它工程、其它操作者或未持本读面动作的请求先按授权失败收口（与 registry 同形）。 */
const governanceRequestDenied = (value: unknown): boolean => {
  if (typeof value !== "object" || value === null) return false;
  const request = value as Record<string, unknown>;
  const authorization = request.authorization;
  if (typeof authorization !== "object" || authorization === null) return false;
  const context = authorization as Record<string, unknown>;
  if (
    typeof request.projectId === "string" &&
    typeof context.projectId === "string" &&
    request.projectId !== context.projectId
  ) {
    return true;
  }
  if (
    typeof request.actorId === "string" &&
    typeof context.actorId === "string" &&
    request.actorId !== context.actorId
  ) {
    return true;
  }
  const grantedActions = context.grantedActions;
  return Array.isArray(grantedActions) && !grantedActions.includes("read-project-business-facts");
};

export class PostgresKnowledgeGovernanceReadAdapter implements KnowledgeGovernanceReadPortV1 {
  readonly #db: Kysely<GovernanceReadDatabase>;
  readonly #access: PostgresKnowledgeGovernanceReadAdapterOptionsV1["access"];
  readonly #artifactStore: ArtifactStoreV1;
  readonly #readManifest: ArtifactManifestReaderV1;
  readonly #authorizeDownstream: KnowledgeGovernanceDownstreamAuthorizerV1 | undefined;
  readonly #readIndicatorSystemForConfiguration: PostgresKnowledgeGovernanceReadAdapterOptionsV1["readIndicatorSystemForConfiguration"];

  constructor(options: PostgresKnowledgeGovernanceReadAdapterOptionsV1) {
    this.#db = options.db as unknown as Kysely<GovernanceReadDatabase>;
    this.#access = options.access;
    this.#artifactStore = options.artifactStore;
    this.#readManifest = options.readManifest;
    this.#authorizeDownstream = options.authorizeDownstream;
    this.#readIndicatorSystemForConfiguration = options.readIndicatorSystemForConfiguration;
  }

  async read(query: KnowledgeGovernanceReadQueryV1): Promise<KnowledgeGovernanceReadResultV1> {
    const parsed = KnowledgeGovernanceReadQueryV1Schema.safeParse(query);
    if (!parsed.success) {
      if (governanceRequestDenied(query)) {
        return failed(governanceError("AUTHORIZATION_DENIED", "knowledge-governance-read"));
      }
      return failed(governanceError("UNSUPPORTED_CONTRACT", "knowledge-governance-read"));
    }
    const valid = parsed.data;
    // 权限拒绝同形收口；授权服务与正文基础设施故障保留真实可重试性（design D-06）。
    try {
      if ((await this.#verify(valid)) === undefined) return denied(valid.queryId);
    } catch (error) {
      return failedBody(valid.queryId, classifyArtifactReadError(error));
    }
    try {
      switch (valid.payload.operation) {
        case "list-definitions":
          return await this.#listDefinitions(valid);
        case "read-definition-revision":
          return await this.#readRevision(valid);
        case "read-definition-release":
        case "read-shareable-definition-release":
        case "read-project-rule-set-release":
          return await this.#readRelease(valid);
        case "current-release-set":
          return await this.#currentReleaseSet(valid);
      }
    } catch {
      return transient(valid.queryId);
    }
  }

  async #verify(
    query: KnowledgeGovernanceReadQueryV1,
  ): Promise<AuthorizationDecisionV1 | undefined> {
    if (
      query.projectId !== query.authorization.projectId ||
      query.actorId !== query.authorization.actorId ||
      !grantsBranchActions(query.authorization.grantedActions, "knowledge-modeling.governance-read")
    ) {
      return undefined;
    }
    const decision = await this.#access.verify({
      authorizationContextRef: query.authorization.authorizationContextRef,
      invocationId: query.queryId,
      projectId: query.projectId,
      branch: "knowledge-modeling.governance-read",
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
      requestedAt: query.authorization.decidedAt,
    });
    if (decision.redacted || decision.context.actorId !== query.actorId) {
      return undefined;
    }
    return decision;
  }

  /**
   * 治理目录：稳定定义在工程内单身份，当前修订/发布/停用与复核摘要由拥有方 SQL 内的
   * 有界查询取得（design D-05）。不再取全历史在 JS 切片；筛选后的总量由数据库计算。
   */
  async #listDefinitions(
    query: Extract<KnowledgeGovernanceReadQueryV1, { kind: "governance-read" }>,
  ): Promise<KnowledgeGovernanceReadResultV1> {
    const payload = query.payload;
    if (payload.operation !== "list-definitions") return denied(query.queryId);
    const pageSize = payload.pageSize ?? 50;
    let offset = 0;
    if (payload.cursor !== undefined) {
      const cursor = decodeCatalogCursor(payload.cursor);
      if (cursor === "invalid") return denied(query.queryId);
      // 游标只表示"这次筛选下的第几页"：换工程、类型、状态筛选或关键字后旧游标一律拒绝。
      if (
        cursor.projectId !== query.projectId ||
        cursor.definitionType !== payload.definitionType ||
        cursor.lifecycleStatus !== payload.lifecycleStatus ||
        cursor.keyword !== payload.keyword
      ) {
        return denied(query.queryId);
      }
      offset = cursor.offset;
    }
    const filtered = governanceCatalogFilteredSql(
      query.projectId,
      payload.definitionType,
      payload.keyword,
      payload.lifecycleStatus,
    );
    const visible = await this.#access.workspaceVisibility?.(
      query.authorization,
      "knowledge-modeling.governance-read",
    );
    const allowed =
      visible?.(sql`jsonb_build_array(v.source_version_ref)`, sql`v.spatial_scope_refs`) ??
      sql`false`;
    const rows = await sql<GovernanceCatalogRowV1>`
      SELECT page.*, nullif(left(concat_ws(' · ',d.source_name,
        CASE WHEN scores.item_count IS NOT NULL THEN scores.item_count || ' 条评分规则' END,
        CASE WHEN jsonb_array_length(r.evidence_references)>0 THEN jsonb_array_length(r.evidence_references) || ' 条依据' END
      ),240),'') AS summary
      FROM (
        SELECT * FROM (${filtered}) AS catalog_state
        ORDER BY updated_at DESC, definition_id ASC LIMIT ${pageSize} OFFSET ${offset}
      ) page
      LEFT JOIN business.knowledge_releases rel ON rel.project_id=${query.projectId}
        AND rel.release_id=page.release_id AND rel.version_id=page.release_version_id
      LEFT JOIN business.knowledge_revisions r ON r.project_id=${query.projectId}
        AND r.revision_id=coalesce(rel.revision_id,page.revision_id)
        AND r.version_id=coalesce(rel.revision_version_id,page.revision_version_id)
      LEFT JOIN business.scoring_rule_revision_metadata scores ON scores.project_id=r.project_id
        AND scores.revision_id=r.revision_id AND scores.version_id=r.version_id
      LEFT JOIN business.source_versions v ON v.project_id=r.project_id
        AND v.source_version_id=r.evidence_references->0->'sourceVersion'->>'entityId'
        AND v.version_id=r.evidence_references->0->'sourceVersion'->>'versionId'
        AND v.access_status='ready' AND (${allowed})
      LEFT JOIN business.source_deliveries d ON d.project_id=v.project_id AND d.source_delivery_id=v.source_delivery_id
      ORDER BY page.updated_at DESC, page.definition_id ASC
    `.execute(this.#db);
    const counted = await sql<{ total_count: string | number }>`
      SELECT count(*)::bigint AS total_count FROM (${filtered}) AS counted_state
    `.execute(this.#db);
    const totalCount = Number(counted.rows[0]?.total_count ?? 0);
    const items: KnowledgeGovernanceListItemV1[] = rows.rows.map((row) => ({
      definitionRef: {
        kind: "knowledge-definition" as const,
        reference: { entityId: row.definition_id, versionId: row.definition_version_id },
      },
      definitionType: row.definition_type as KnowledgeDefinitionTypeV1,
      ...(row.subject_key ? { subjectKey: row.subject_key } : {}),
      ...(row.summary ? { summary: row.summary } : {}),
      lifecycleStatus: row.lifecycle_status as KnowledgeGovernanceLifecycleFilterV1,
      ...(row.revision_id === null || row.revision_version_id === null
        ? {}
        : {
            currentRevisionRef: {
              kind: "knowledge-revision" as const,
              reference: { entityId: row.revision_id, versionId: row.revision_version_id },
            },
          }),
      ...(row.release_id === null || row.release_version_id === null
        ? {}
        : {
            currentReleaseRef: {
              kind: "knowledge-release" as const,
              reference: { entityId: row.release_id, versionId: row.release_version_id },
            },
          }),
      updatedAt: asIso(row.updated_at),
    }));
    const nextOffset = offset + pageSize;
    return {
      kind: "succeeded",
      result: {
        kind: "list-definitions",
        items,
        totalCount,
        ...(nextOffset < totalCount
          ? {
              nextCursor: encodeCatalogCursor({
                projectId: query.projectId,
                definitionType: payload.definitionType,
                ...(payload.lifecycleStatus === undefined
                  ? {}
                  : { lifecycleStatus: payload.lifecycleStatus }),
                ...(payload.keyword === undefined ? {} : { keyword: payload.keyword }),
                offset: nextOffset,
              }),
            }
          : {}),
      },
    };
  }

  async #readRevision(
    query: Extract<KnowledgeGovernanceReadQueryV1, { kind: "governance-read" }>,
  ): Promise<KnowledgeGovernanceReadResultV1> {
    const payload = query.payload;
    if (payload.operation !== "read-definition-revision") return denied(query.queryId);
    const target = payload.knowledgeRevisionRef.reference;
    const revision = await this.#db
      .selectFrom("business.knowledge_revisions")
      .selectAll()
      .where("project_id", "=", query.projectId)
      .where("revision_id", "=", target.entityId)
      .where("version_id", "=", target.versionId)
      .executeTakeFirst();
    if (revision === undefined) return denied(query.queryId);
    const linkRow = await this.#db
      .selectFrom("business.knowledge_review_links")
      .selectAll()
      .where("project_id", "=", query.projectId)
      .where("revision_id", "=", revision.revision_id)
      .where("revision_version_id", "=", revision.version_id)
      .executeTakeFirst();
    const releaseRows = await this.#db
      .selectFrom("business.knowledge_releases")
      .selectAll()
      .where("project_id", "=", query.projectId)
      .where("revision_id", "=", revision.revision_id)
      .where("revision_version_id", "=", revision.version_id)
      .execute();
    const revisionValue = parseKnowledgeRevision(revisionFromRow(revision));
    const linkValue =
      linkRow === undefined ? undefined : KnowledgeReviewLinkV1Schema.parse(linkFromRow(linkRow));
    const projection = deriveKnowledgeRevisionStatus({
      revision: revisionValue,
      ...(linkValue === undefined ? {} : { reviewLink: linkValue }),
      releaseRefs: releaseRows.map(releaseRefOf),
    });
    const body = await this.#readBody(
      query,
      revision.definition_type,
      revision.candidate_artifact_ref,
    );
    if (body.kind !== "succeeded") return failedBody(query.queryId, body);
    return {
      kind: "succeeded",
      result: {
        kind: "read-definition-revision",
        revisionRef: revisionRefOf(revision),
        definitionRef: definitionRefOf(revision),
        definitionType: revision.definition_type as KnowledgeDefinitionTypeV1,
        revisionStatus: projection.status as KnowledgeRevisionLifecycleStatusV1,
        evidenceReferences: revisionValue.evidenceReferences,
        body: body.body,
      },
    };
  }

  async #readRelease(
    query: Extract<KnowledgeGovernanceReadQueryV1, { kind: "governance-read" }>,
  ): Promise<KnowledgeGovernanceReadResultV1> {
    const payload = query.payload;
    if (
      payload.operation !== "read-definition-release" &&
      payload.operation !== "read-shareable-definition-release" &&
      payload.operation !== "read-project-rule-set-release"
    )
      return denied(query.queryId);
    const target = payload.knowledgeReleaseRef.reference;
    const release = await this.#db
      .selectFrom("business.knowledge_releases")
      .selectAll()
      .where("project_id", "=", query.projectId)
      .where("release_id", "=", target.entityId)
      .where("version_id", "=", target.versionId)
      .executeTakeFirst();
    if (release === undefined) return denied(query.queryId);
    const revision = await this.#db
      .selectFrom("business.knowledge_revisions")
      .selectAll()
      .where("project_id", "=", query.projectId)
      .where("revision_id", "=", release.revision_id)
      .where("version_id", "=", release.revision_version_id)
      .executeTakeFirst();
    if (revision === undefined) return denied(query.queryId);
    const decision = await this.#db
      .selectFrom("business.knowledge_release_decisions")
      .selectAll()
      .where("project_id", "=", query.projectId)
      .where("release_id", "=", release.release_id)
      .executeTakeFirst();
    const revisionValue = parseKnowledgeRevision(revisionFromRow(revision));
    if (revision.definition_type === "project-rule-set") {
      if (payload.operation !== "read-project-rule-set-release") return denied(query.queryId);
      const candidate = await this.#readArtifactText(
        query,
        revision.candidate_artifact_ref,
        revision.definition_type,
      );
      if (candidate.kind !== "succeeded") return failedBody(query.queryId, candidate);
      try {
        const document = ProjectRuleSetDocumentV1Schema.parse(JSON.parse(candidate.text));
        if (document.projectId !== query.projectId) return denied(query.queryId);
        const evidence = document.sources.flatMap((source) =>
          "evidence" in source ? source.evidence : [],
        );
        if (evidence.length > 128) return denied(query.queryId);
        return {
          kind: "succeeded",
          result: {
            kind: "read-project-rule-set-release",
            releaseRef: releaseRefOf(release),
            definitionRef: definitionRefOf(release),
            definitionType: "project-rule-set",
            candidateArtifactRef: ContentArtifactRefV1Schema.parse(revision.candidate_artifact_ref),
            candidateEvidenceReferences: evidence,
          },
        };
      } catch {
        return failed(governanceError("UNSUPPORTED_CONTRACT", query.queryId));
      }
    }
    if (payload.operation === "read-project-rule-set-release") return denied(query.queryId);
    const shareable = payload.operation === "read-shareable-definition-release";
    const candidate = shareable
      ? await this.#readArtifactText(
          query,
          revision.candidate_artifact_ref,
          revision.definition_type,
        )
      : undefined;
    if (candidate && candidate.kind !== "succeeded") return failedBody(query.queryId, candidate);
    const body = await this.#readBody(
      query,
      revision.definition_type,
      revision.candidate_artifact_ref,
      candidate?.kind === "succeeded" ? candidate.text : undefined,
    );
    if (body.kind !== "succeeded") return failedBody(query.queryId, body);
    if (candidate?.kind === "succeeded") {
      let candidateDocument: {
        sources?: readonly { evidence?: readonly unknown[] }[];
        document?: { sources?: readonly { evidence?: readonly unknown[] }[] };
      };
      try {
        candidateDocument = JSON.parse(candidate.text) as typeof candidateDocument;
      } catch {
        candidateDocument = {};
      }
      const candidateEvidence =
        (candidateDocument.document?.sources ?? candidateDocument.sources)?.flatMap(
          (source) => source.evidence ?? [],
        ) ?? [];
      const evidence =
        candidateEvidence.length > 0
          ? candidateEvidence.map((item) => EvidenceReferenceV2Schema.parse(item))
          : revisionValue.evidenceReferences.flatMap((item) => {
              const parsed = EvidenceReferenceV2Schema.safeParse(item);
              return parsed.success ? [parsed.data] : [];
            });
      if (evidence.length > 128) return denied(query.queryId);
      return {
        kind: "succeeded",
        result: {
          kind: "read-shareable-definition-release",
          releaseRef: releaseRefOf(release),
          definitionRef: definitionRefOf(release),
          definitionType: body.body.definitionType,
          candidateArtifactRef: ContentArtifactRefV1Schema.parse(revision.candidate_artifact_ref),
          candidateEvidenceReferences: evidence,
        },
      };
    }
    return {
      kind: "succeeded",
      result: {
        kind: "read-definition-release",
        releaseRef: releaseRefOf(release),
        definitionRef: definitionRefOf(release),
        definitionType: release.definition_type as KnowledgeDefinitionTypeV1,
        revisionRef: revisionRefOf(revision),
        effectiveFrom: asIso(release.effective_from),
        ...(decision === undefined ? {} : { deactivatedAt: asIso(decision.occurred_at) }),
        evidenceReferences: revisionValue.evidenceReferences,
        body: body.body,
      },
    };
  }

  async #currentReleaseSet(
    query: Extract<KnowledgeGovernanceReadQueryV1, { kind: "governance-read" }>,
  ): Promise<KnowledgeGovernanceReadResultV1> {
    const payload = query.payload;
    if (payload.operation !== "current-release-set") return denied(query.queryId);
    const releases = await this.#db
      .selectFrom("business.knowledge_releases")
      .selectAll()
      .where("project_id", "=", query.projectId)
      .execute();
    const decisions = await this.#db
      .selectFrom("business.knowledge_release_decisions")
      .selectAll()
      .where("project_id", "=", query.projectId)
      .execute();
    const required = payload.requiredDefinitionTypes;
    const latestByType = new Map<string, KnowledgeReleaseRow>();
    for (const release of [...releases].sort((left, right) =>
      asIso(left.recorded_at).localeCompare(asIso(right.recorded_at)),
    )) {
      if (required !== undefined && !required.includes(release.definition_type as never)) {
        continue;
      }
      latestByType.set(release.definition_type, release);
    }
    const members = [...latestByType.values()]
      .filter(
        (release) =>
          !decisions.some(
            (decision) =>
              decision.release_id === release.release_id && decision.decision === "deactivated",
          ),
      )
      .map((release) => ({
        definitionType: release.definition_type as KnowledgeDefinitionTypeV1,
        releaseRef: releaseRefOf(release),
      }));
    return {
      kind: "succeeded",
      result: { kind: "current-release-set", releases: members },
    };
  }

  /**
   * 定义正文：按拥有方正式 Schema 解析后映射为只读 DTO。
   *
   * 失败分类不吞成同一形态（design D-06）：权限或目标缺失映射同形拒绝；JSON/Schema 与
   * 工程/类型不匹配及超限按不可重试的内容问题收口；已知的存储错误按自身可重试性保留
   * 可重试/终止，不把终止失败提示成重试。
   */
  async #readBody(
    query: Extract<KnowledgeGovernanceReadQueryV1, { kind: "governance-read" }>,
    definitionType: string,
    candidateArtifactRef: unknown,
    artifactTextOverride?: string,
  ): Promise<GovernanceBodyOutcomeV1> {
    if (governanceArtifactPurposeCodesV1(definitionType).length === 0) {
      return { kind: "unsupported" };
    }
    const artifactText =
      artifactTextOverride === undefined
        ? await this.#readArtifactText(query, candidateArtifactRef, definitionType)
        : { kind: "succeeded" as const, text: artifactTextOverride };
    if (artifactText.kind !== "succeeded") return artifactText;
    let value: unknown;
    try {
      value = JSON.parse(artifactText.text);
    } catch {
      return { kind: "unsupported" };
    }
    try {
      switch (definitionType) {
        case "process-model": {
          const parsed = ProcessModelPackageV1Schema.parse(value);
          return succeeded({
            definitionType: "process-model",
            nodes: parsed.nodes,
            dependencyEdges: parsed.dependencyEdges,
          });
        }
        case "risk-mechanism": {
          const parsed = RiskMechanismPackageV1Schema.parse(value);
          return succeeded({
            definitionType: "risk-mechanism",
            processModelReleaseRef: parsed.processModelReleaseRef,
            mechanisms: parsed.mechanisms,
          });
        }
        case "standard-library": {
          const parsed = StandardLibraryPackageV1Schema.parse(value);
          return succeeded({
            definitionType: "standard-library",
            entries: parsed.entries.map((entry) => ({
              entryId: entry.entryId,
              level: entry.level,
              standardIdentity: entry.standardIdentity,
              standardVersion: entry.standardVersion,
              clauseRefs: entry.clauseRefs,
              ...(entry.retrievalText === undefined ? {} : { retrievalText: entry.retrievalText }),
              applicability: entry.applicability,
              evidence: entry.evidence,
            })),
          });
        }
        case "case-library": {
          const parsed = CaseLibraryPackageV1Schema.parse(value);
          return succeeded({
            definitionType: "case-library",
            entries: parsed.entries.map((entry) => ({
              entryId: entry.entryId,
              constructionMethod: entry.constructionMethod,
              engineeringConditions: entry.engineeringConditions,
              process: entry.process,
              events: entry.events,
              outcomes: entry.outcomes,
              treatments: entry.treatments,
              applicability: entry.applicability,
              evidence: entry.evidence,
            })),
          });
        }
        case "structured-scoring-rule": {
          const parsed = StructuredScoringRuleDocumentV1Schema.parse(value);
          let indicators;
          try {
            indicators = await this.#readIndicatorSystemForConfiguration?.({
              projectId: query.projectId,
              requestId: `${query.queryId}:indicator-system`,
              projectRevisionRef: parsed.projectRevisionRef,
              configurationSetRef: parsed.configurationSetRef,
              authorization: await this.#bodyReadAuthorization(query, candidateArtifactRef),
            });
          } catch (error) {
            const failure = classifyArtifactReadError(error);
            if (failure.kind !== "denied") return failure;
          }
          const names = new Map(
            indicators?.content.indicators.map((item) => [item.indicatorId, item.name]),
          );
          return succeeded({
            definitionType: "structured-scoring-rule",
            members: parsed.members.map((member) => ({
              rule: StructuredScoringRuleSchema.parse(member.rule),
              ...(names.get(member.rule.indicatorItem) === undefined
                ? {}
                : { indicatorName: names.get(member.rule.indicatorItem) }),
              binding:
                "kind" in member.binding
                  ? (() => {
                      const { sources: _sources, ...binding } = member.binding;
                      void _sources;
                      return binding;
                    })()
                  : {
                      sourceVersionRef: member.binding.sourceVersionRef,
                      evidenceReferences: member.binding.evidenceReferences,
                    },
            })),
          });
        }
        case "applicable-rule-set": {
          const parsed = ApplicableRuleSetDocumentV1Schema.parse(value);
          return succeeded({
            definitionType: "applicable-rule-set",
            applicabilitySnapshotRef: parsed.applicabilitySnapshotRef,
            applicability: parsed.applicability,
            requiredAt: parsed.requiredAt,
            includedMembers: parsed.includedMembers.map((member) => ({
              ruleId: member.ruleId,
              ruleVersion: member.ruleVersion,
              releaseRef: member.releaseRef,
              revisionRef: member.revisionRef,
            })),
            decisions: parsed.decisions.map((decision) => ({
              ruleId: decision.ruleId,
              ruleVersion: decision.ruleVersion,
              decision: decision.decision,
              reasonCode: decision.reasonCode,
              matchedDimensions: decision.matchedDimensions,
              ...(decision.ruleReleaseRef === undefined
                ? {}
                : { ruleReleaseRef: decision.ruleReleaseRef }),
              ...(decision.ruleRevisionRef === undefined
                ? {}
                : { ruleRevisionRef: decision.ruleRevisionRef }),
            })),
          });
        }
        case "risk-matrix": {
          const parsed = RiskMatrixDocumentV1Schema.parse(value);
          return succeeded({
            definitionType: "risk-matrix",
            matrixId: parsed.content.matrixId,
            matrixVersion: parsed.content.matrixVersion,
            possibilityAxis: parsed.content.possibilityAxis,
            consequenceAxis: parsed.content.consequenceAxis,
            riskLevels: parsed.content.riskLevels,
            cells: parsed.content.cells,
          });
        }
        case "measure-library": {
          const parsed = MeasureLibraryDocumentV1Schema.parse(value);
          return succeeded({
            definitionType: "measure-library",
            measures: parsed.content.measures,
          });
        }
        case "indicator-system": {
          const parsed = IndicatorSystemDocumentV1Schema.parse(value);
          return succeeded({
            definitionType: "indicator-system",
            projectRevisionRef: parsed.projectRevisionRef,
            configurationSetRef: parsed.configurationSetRef,
            indicators: parsed.content.indicators.map((indicator) => {
              const base = {
                indicatorId: indicator.indicatorId,
                ...(indicator.name === undefined ? {} : { name: indicator.name }),
                indicatorType: indicator.indicatorType,
                group: indicator.group,
                applicabilityConditions: indicator.applicabilityConditions,
                quantizationIntervalRef: indicator.quantizationIntervalRef,
              };
              switch (indicator.valueKind) {
                case "numeric":
                  return { ...base, valueKind: "numeric", canonicalUnit: indicator.canonicalUnit };
                case "ordinal":
                  return { ...base, valueKind: "ordinal" };
                case "boolean":
                  return { ...base, valueKind: "boolean" };
              }
            }),
          });
        }
        case "indicator-field-mapping": {
          const parsed = IndicatorFieldMappingDocumentV1Schema.parse(value);
          return succeeded({
            definitionType: "indicator-field-mapping",
            projectRevisionRef: parsed.projectRevisionRef,
            configurationSetRef: parsed.configurationSetRef,
            mappings: parsed.content.mappings.map((mapping) => ({
              mappingId: mapping.mappingId,
              targetIndicatorId: mapping.targetIndicatorId,
              origin: mapping.origin,
              sourceUnit: mapping.sourceUnit,
              targetUnit: mapping.targetUnit,
              conversion: mapping.conversion,
            })),
          });
        }
        case "weight-set": {
          const parsed = WeightSetDocumentV1Schema.parse(value);
          return succeeded({
            definitionType: "weight-set",
            projectRevisionRef: parsed.projectRevisionRef,
            configurationSetRef: parsed.configurationSetRef,
            weightSetId: parsed.content.weightSetId,
            weightSetVersion: parsed.content.weightSetVersion,
            sourceRef: parsed.content.sourceRef,
            possibilityWeights: parsed.content.possibilityWeights.map((weight) => ({
              indicatorId: weight.indicatorId,
              basisPoints: weight.basisPoints,
            })),
            consequenceWeights: parsed.content.consequenceWeights.map((weight) => ({
              indicatorId: weight.indicatorId,
              basisPoints: weight.basisPoints,
            })),
          });
        }
        case "scoring-strategy": {
          const parsed = ScoringStrategyDocumentV1Schema.parse(value);
          return succeeded({
            definitionType: "scoring-strategy",
            projectRevisionRef: parsed.projectRevisionRef,
            configurationSetRef: parsed.configurationSetRef,
            possibility: parsed.content.possibility,
            consequence: parsed.content.consequence,
          });
        }
        case "risk-acceptance-threshold": {
          const parsed = RiskAcceptanceThresholdDocumentV1Schema.parse(value);
          return succeeded({
            definitionType: "risk-acceptance-threshold",
            projectRevisionRef: parsed.projectRevisionRef,
            configurationSetRef: parsed.configurationSetRef,
            riskMatrixRef: parsed.content.riskMatrixRef,
            thresholds: parsed.content.thresholds.map((threshold) => ({
              thresholdId: threshold.thresholdId,
              applicabilityConditions: threshold.applicabilityConditions,
              maximumAcceptedLevelId: threshold.maximumAcceptedLevelId,
            })),
          });
        }
        case "monitoring-warning-threshold": {
          const parsed = MonitoringWarningThresholdDocumentV1Schema.parse(value);
          return succeeded({
            definitionType: "monitoring-warning-threshold",
            projectRevisionRef: parsed.projectRevisionRef,
            configurationSetRef: parsed.configurationSetRef,
            riskMatrixRef: parsed.content.riskMatrixRef,
            thresholds: parsed.content.thresholds.map((threshold) => ({
              thresholdId: threshold.thresholdId,
              monitoringIndicator: threshold.monitoringIndicator,
              parameterCode: threshold.parameterCode,
              metric: threshold.metric,
              unit: threshold.unit,
              comparison: threshold.comparison,
              warningLevelId: threshold.warningLevelId,
            })),
          });
        }
        case "joint-trigger-policy": {
          const parsed = JointTriggerPolicyDocumentV1Schema.parse(value);
          return succeeded({
            definitionType: "joint-trigger-policy",
            projectRevisionRef: parsed.projectRevisionRef,
            configurationSetRef: parsed.configurationSetRef,
            rules: parsed.content.rules.map((rule) => {
              const base = {
                ruleId: rule.ruleId,
                applicabilityConditions: rule.applicabilityConditions,
                monitoringThresholdIds: rule.monitoringThresholdIds,
              };
              switch (rule.operator) {
                case "all-of":
                  return { ...base, operator: "all-of" };
                case "any-of":
                  return { ...base, operator: "any-of" };
                case "at-least":
                  return { ...base, operator: "at-least", count: rule.count };
              }
            }),
          });
        }
        case "forecast-policy":
        case "deviation-policy": {
          const schema =
            definitionType === "forecast-policy"
              ? ForecastPolicyDocumentV1Schema
              : DeviationPolicyDocumentV1Schema;
          const parsed = schema.parse(value);
          return succeeded(
            KnowledgeGovernanceReadBodyV1Schema.parse({
              definitionType: parsed.definitionType,
              projectRevisionRef: parsed.projectRevisionRef,
              configurationSetRef: parsed.configurationSetRef,
              policies: parsed.content.policies,
            }),
          );
        }
        default:
          return { kind: "unsupported" };
      }
    } catch {
      return { kind: "unsupported" };
    }
  }

  /** 正文消费当前授权；授权失败不得回退到调用方的历史快照。 */
  async #bodyReadAuthorization(
    query: Extract<KnowledgeGovernanceReadQueryV1, { kind: "governance-read" }>,
    artifactRefValue: unknown,
  ): Promise<AuthorizationContextV2> {
    const authorize = this.#authorizeDownstream;
    if (authorize === undefined) return query.authorization;
    const reference =
      typeof artifactRefValue === "object" && artifactRefValue !== null
        ? (artifactRefValue as { readonly reference?: { readonly entityId?: unknown } }).reference
        : undefined;
    const entityId = typeof reference?.entityId === "string" ? reference.entityId : "unknown";
    return await authorize({
      branch: "knowledge-modeling.governance-read",
      invocationId: `${query.queryId}:body:${entityId}`,
      projectId: query.projectId,
      actorId: query.actorId,
      requestedAt: query.requestedAt,
    });
  }

  /**
   * 工件正文：先按精确登记工件取 manifest，一次选定合法用途后再读（design D-06）。
   *
   * 用途码不在这里自造：C04 判定读取时 `purposeCode` 必须与 manifest 逐字相等，正式 C17
   * 候选包与旧已登记包的用途不同，自造用途会让正式发布在读面关闭失败。manifest 缺失或
   * 越权同形拒绝；用途越界按内容不匹配收口；已知错误按自身可重试性保留可重试/终止。
   */
  async #readArtifactText(
    query: Extract<KnowledgeGovernanceReadQueryV1, { kind: "governance-read" }>,
    artifactRefValue: unknown,
    definitionType: string,
  ): Promise<GovernanceArtifactTextOutcomeV1> {
    const parsedRef = ArtifactRefV1Schema.safeParse(artifactRefValue);
    if (!parsedRef.success) return { kind: "unsupported" };
    let manifest: ArtifactManifestV1 | undefined;
    try {
      manifest = await this.#readManifest(query.projectId, parsedRef.data);
    } catch (error) {
      // manifest 读取与正文读取同一分类：登记缺失/越权同形拒绝，已知错误按自身
      // 可重试性保留，技术异常不冒充缺失。
      return classifyArtifactReadError(error);
    }
    if (manifest === undefined) return { kind: "denied" };
    if (manifest.access.projectId !== query.projectId) return { kind: "denied" };
    if (
      manifest.artifactRef.kind !== parsedRef.data.kind ||
      manifest.artifactRef.reference.entityId !== parsedRef.data.reference.entityId ||
      manifest.artifactRef.reference.versionId !== parsedRef.data.reference.versionId
    ) {
      return { kind: "denied" };
    }
    if (!governanceArtifactPurposeCodesV1(definitionType).includes(manifest.purposeCode)) {
      return { kind: "unsupported" };
    }
    let handle: ArtifactReadHandleV1;
    try {
      handle = await this.#artifactStore.open(
        ArtifactReadRequestV1Schema.parse({
          schemaVersion: "1",
          requestId: `${query.queryId}:governance-body`,
          idempotencyKey: `${query.queryId}:governance-body`,
          artifactRef: parsedRef.data,
          projectId: query.projectId,
          actorId: query.actorId,
          requestedAt: query.requestedAt,
          // 用途取自登记 manifest：一次选定，不再按类型猜码重试。
          purposeCode: manifest.purposeCode,
          requiredAction: "read-project-business-facts",
          authorization: await this.#bodyReadAuthorization(query, parsedRef.data),
        }),
      );
    } catch (error) {
      return classifyArtifactReadError(error);
    }
    let outcome: GovernanceArtifactTextOutcomeV1;
    try {
      const chunks: Uint8Array[] = [];
      let size = 0;
      let overflow = false;
      for await (const chunk of handle.content) {
        size += chunk.byteLength;
        // 超出读取上界后继续读完流：句柄必须按原完成契约释放，不能半途丢下。
        if (size > GOVERNANCE_BODY_MAX_BYTES_V1) {
          overflow = true;
          continue;
        }
        chunks.push(chunk);
      }
      if (overflow) {
        outcome = { kind: "unsupported" };
      } else {
        const buffer = new Uint8Array(size);
        let offset = 0;
        for (const chunk of chunks) {
          buffer.set(chunk, offset);
          offset += chunk.byteLength;
        }
        outcome = { kind: "succeeded", text: new TextDecoder().decode(buffer) };
      }
    } catch (error) {
      outcome = classifyArtifactReadError(error);
    }
    try {
      await handle.completed;
    } catch (error) {
      // 读取回执缺失：本次读取没有完成，不能当作成功。
      return classifyArtifactReadError(error);
    }
    return outcome;
  }
}

const revisionFromRow = (row: KnowledgeRevisionRow): unknown => ({
  revisionRef: revisionRefOf(row),
  definitionRef: definitionRefOf(row),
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
  ...(row.persisted_at === null ? {} : { persistedAt: asIso(row.persisted_at) }),
});

const linkFromRow = (row: KnowledgeReviewLinkRow): unknown => ({
  reviewAttemptId: row.review_attempt_id,
  projectId: row.project_id,
  revisionRef: row.revision_ref,
  reviewPolicyRef: row.review_policy_ref,
  validationSnapshotRef: row.validation_snapshot_ref,
  evidenceSnapshotRef: row.evidence_snapshot_ref,
  waitingRunRef: row.waiting_run_ref ?? undefined,
  ...(row.review_task_ref === null ? {} : { reviewTaskRef: row.review_task_ref }),
  ...(row.review_decision_ref === null ? {} : { reviewDecisionRef: row.review_decision_ref }),
  state: row.state,
  requestedBy: row.requested_by,
  authorizationContextRef: row.authorization_context_ref,
  requestedAt: asIso(row.requested_at),
  occurredAt: asIso(row.occurred_at),
  recordedAt: asIso(row.recorded_at),
  ...(row.persisted_at === null ? {} : { persistedAt: asIso(row.persisted_at) }),
});

export const createPostgresKnowledgeGovernanceReadAdapter = (
  options: PostgresKnowledgeGovernanceReadAdapterOptionsV1,
): KnowledgeGovernanceReadPortV1 => new PostgresKnowledgeGovernanceReadAdapter(options);
