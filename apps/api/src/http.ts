import { Buffer } from "node:buffer";

import {
  AssistantRequestSchema,
  AssistantResultSchema,
  type VersionReference,
} from "@riskflow/contracts";
import type { AssistantRuntime } from "@riskflow/core/model";
import { z, type ZodType } from "zod";
import {
  WorkflowManagementCommandResultV1Schema,
  WorkflowManagementCommandV1Schema,
  WorkflowManagementQueryResultV1Schema,
  WorkflowManagementQueryV1Schema,
  type WorkflowManagementPortV1,
} from "@riskflow/contracts/workflows";
import { ArtifactStoreError } from "@riskflow/core/artifacts";
import { AssessmentConfigurationDocumentV1Schema } from "@riskflow/core/assessment-config";
import { ScoringRuleConfigurationPackageV1Schema } from "@riskflow/core/scoring-rules";
import {
  CaseLibraryPackageV1Schema,
  ProcessModelPackageV1Schema,
  RiskMechanismPackageV1Schema,
  StandardLibraryPackageV1Schema,
} from "@riskflow/core/identification-knowledge";
import {
  MaterialError,
  type MaterialCatalogReaderV1,
  type ProjectMaterialAdoptionServiceV1,
  type ProjectMaterialMaintenancePortV1,
  type MaterialLibraryCommandServiceV1,
  type MaterialDocumentReadPortV1,
} from "@riskflow/core/materials";
import {
  MaterialCatalogQueryV1Schema,
  MaterialCatalogPageV1Schema,
  MaterialCommandV1Schema,
  ProjectMaterialAdoptionCommandV1Schema,
  ProjectMaterialMaintenanceCommandV1Schema,
  ProjectMaterialAdoptionQueryV1Schema,
  ProjectMaterialAdoptionResultV1Schema,
} from "@riskflow/contracts/materials";
import {
  RuleFactReviewError,
  type RuleFactReviewPortV1,
  type RuleCompilationHttpPortV1,
} from "@riskflow/core/project-rules";
import {
  RuleFactReviewQueryV1Schema,
  RuleFactReviewResultV1Schema,
  RuleFactRevisionCommandV1Schema,
  RuleFactRevisionResultV1Schema,
  RuleCompilationCommandV1Schema,
  RuleCompilationCommandResultV1Schema,
  RuleCompilationQueryV1Schema,
  RuleCompilationResultV1Schema,
} from "@riskflow/contracts/project-rules";
import { AtomicCommitReceiptV1Schema, PersistenceErrorV1Schema } from "@riskflow/core/persistence";
import {
  SourceFileUploadRequestV1Schema,
  MonitoringDeliveryCommandV1Schema,
  MonitoringDeliveryReceiptV1Schema,
  SourceFileUploadResultV1Schema,
  SourceProcessingQueryV1Schema,
  SourceProcessingReadResultV1Schema,
  SourceProcessingCommandV1Schema,
  SourceProcessingCommandResultV1Schema,
  MonitoringWorkspaceQueryV1Schema,
  MonitoringWorkspaceCommandV1Schema,
  MonitoringWorkspaceResultV1Schema,
  SourceIngestionCommandV1Schema,
  SourceIngestionQueryV1Schema,
  SourceIngestionResultV1Schema,
  type SourceIngestionPortV1,
  type MonitoringWorkspacePortV1,
} from "@riskflow/contracts/engineering-workspace";
import type { MonitoringDeliveryPortV1 } from "@riskflow/core/engineering-data/monitoring";
import type {
  SourceFileUploadPortV1,
  SourceImportsPortV1,
  SourceDocumentsPortV1,
} from "@riskflow/core/engineering-data/context-source";
import {
  SourceImportCommandV1Schema,
  MaterialImportCommandV1Schema,
  MaterialImportQueryV1Schema,
  MaterialImportResultV1Schema,
  type MaterialImportsPortV1,
  SourceImportQueryV1Schema,
  SourceImportResultV1Schema,
  SourceDocumentQueryV1Schema,
  SourceDocumentResultV1Schema,
  MaterialDocumentQueryV1Schema,
  MaterialDocumentResultV1Schema,
} from "@riskflow/contracts/engineering-workspace";
import type { SourceProcessingPortV1 } from "@riskflow/core/engineering-data/context-source";

import {
  ApplicableRuleSetAssemblyCommandV1Schema,
  ApplicableRuleSetAssemblyResultV1Schema,
  AssessmentScoringCommandV1Schema,
  AssessmentScoringResultV1Schema,
  type AssessmentScoringCommandV1,
  AssessmentStartCommandV1Schema,
  StartWorkflowRunResultV1Schema,
  AuthorizationContextRefV1Schema,
  CancelAgentTaskCommandV1Schema,
  CancelAgentTaskResultV1Schema,
  ConfirmAgentCommandV1Schema,
  ConfirmAgentCommandResultV1Schema,
  ContractReferenceV1Schema,
  DomainEventRefV1Schema,
  EngineeringDataApplyResultV1Schema,
  EngineeringDataCatalogQueryV1Schema,
  EngineeringDataCatalogResultV1Schema,
  EngineeringDataCommandV1Schema,
  EngineeringDataQueryV1Schema,
  EngineeringDataReadResultV1Schema,
  type SourceOriginalReadPortV1,
  EngineeringFreezeCommandV1Schema,
  EngineeringFreezeResultV1Schema,
  ReassignRiskRecordCommandV1Schema,
  ReassignRiskRecordResultV1Schema,
  type ReassignRiskRecordCommandV1,
  type ReassignRiskRecordResultV1,
  UnitPreflightCommandV1Schema,
  UnitPreflightResultV1Schema,
  StartUnitCommandV1Schema,
  UnitMaintenanceCommandV1Schema,
  UnitMaintenanceResultV1Schema,
  type UnitPreflightCommandV1,
  type UnitPreflightResultV1,
  type StartUnitCommandV1,
  type UnitMaintenanceCommandV1,
  type UnitMaintenanceResultV1,
  IdentificationSupplementCommandV1Schema,
  IdentificationSupplementResultV1Schema,
  type IdentificationSupplementCommandV1,
  type IdentificationSupplementResultV1,
  IdentificationFinalizationCommandV1Schema,
  IdentificationFinalizationResultV1Schema,
  SystemKnowledgeGovernanceCommandV1Schema,
  type SystemKnowledgeGovernanceCommandV1,
  KnowledgeGovernanceCommandV1Schema,
  KnowledgeReleaseRefV1Schema,
  KnowledgeGovernanceReadQueryV1Schema,
  KnowledgeGovernanceReadResultV1Schema,
  KnowledgeGovernanceResultV1Schema,
  KnowledgeResolutionCommandV1Schema,
  KnowledgeResolutionResultV1Schema,
  KnowledgeRetrievalReadQueryV1Schema,
  KnowledgeRetrievalReadResultV1Schema,
  EvaluationUnitRefV1Schema,
  ModuleErrorV1Schema,
  isUnitScopedCommandBranchV1,
  requiredActionsForBranchV1,
  ProjectionExportRequestV1Schema,
  ProjectionExportResultV1Schema,
  ProjectionQueryResultV1Schema,
  ProjectionQueryV1Schema,
  ProjectionResultReadQueryResultV1Schema,
  ProjectionResultReadQueryV1Schema,
  RecommendationCommandV1Schema,
  RecommendationResultV1Schema,
  PublicResumeAgentTaskCommandV1Schema,
  ResumeAgentTaskResultV1Schema,
  RiskAssessmentReadQueryV1Schema,
  RiskAssessmentReadResultV1Schema,
  RiskDashboardReadQueryV1Schema,
  RiskDashboardReadResultV1Schema,
  SearchReadQueryV1Schema,
  SearchReadResultV1Schema,
  RiskIdentificationReadQueryV1Schema,
  RiskIdentificationReadResultV1Schema,
  CalibrationApprovalCommandResultV1Schema,
  CalibrationGovernanceCommandV1Schema,
  CalibrationGovernanceDraftResultV1Schema,
  CalibrationReviewOutcomeResultV1Schema,
  WarningResponseReadQueryV1Schema,
  WarningResponseReadResultV1Schema,
  SpatialScopeRefV1Schema,
  StartAgentTaskCommandV1Schema,
  StartAgentTaskResultV1Schema,
  TraceQueryV1Schema,
  TraceResultV1Schema,
  WarningResponseRecordCommandV1Schema,
  WarningResponseRecordResultV1Schema,
  WorkflowRunRefV1Schema,
  AssessmentPreparationSnapshotRefV1Schema,
  ResumeWorkflowRunCommandV1Schema,
  ResumeWorkflowRunResultV1Schema,
  type WorkflowPortV1,
  type AgentTaskPortV1,
  type ApplicableRuleSetAssemblyCommandV1,
  type ApplicableRuleSetAssemblyPortV1,
  type AssessmentStartCommandV1,
  type CancelAgentTaskCommandV1,
  type ConfirmAgentCommandV1,
  type EngineeringDataCatalogPortV1,
  type EngineeringDataCatalogQueryV1,
  type EngineeringDataCommandV1,
  type EngineeringDataPortV1,
  type EngineeringDataQueryV1,
  type EngineeringFreezeCommandV1,
  type HumanDecisionFeedbackCommandV1,
  type HumanDecisionFeedbackPortV1,
  type IdentificationFinalizationCommandV1,
  type KnowledgeGovernanceCommandV1,
  type KnowledgeGovernanceReadPortV1,
  type KnowledgeGovernanceReadQueryV1,
  type KnowledgeModelingPortV1,
  type KnowledgeResolutionCommandV1,
  type KnowledgeRetrievalReadPortV1,
  type KnowledgeRetrievalReadQueryV1,
  type ModuleBranchV1,
  type ProjectionExportRequestV1,
  type ProjectionPortV1,
  type ProjectionQueryResultV1,
  type ProjectionQueryV1,
  type ProjectionResultReadPortV1,
  type ProjectionResultReadQueryV1,
  type RecommendationCommandV1,
  type RiskDashboardReadPortV1,
  type RiskDashboardReadQueryV1,
  type SearchReadPortV1,
  type SearchReadQueryV1,
  type ResumeAgentTaskCommandV1,
  type ReviewAuditPortV1,
  type RiskAssessmentPortV1,
  type RiskAssessmentReadPortV1,
  type RiskAssessmentReadQueryV1,
  type RiskIdentificationPortV1,
  type RiskIdentificationReadPortV1,
  type RiskIdentificationReadQueryV1,
  type CalibrationGovernancePortV1,
  type CalibrationGovernanceCommandV1,
  type WarningResponseReadPortV1,
  type WarningResponseReadQueryV1,
  type RunSubscriptionRequestV1,
  type AuthorizationContextV2,
  type ContentArtifactRefV1,
  type ProjectionSubscriptionResultV1,
  type SpatialScopeRefV1,
  type SourceAccessGrantRefV1,
  type SourceVersionRefV1,
  type StartAgentTaskCommandV1,
  type TraceQueryV1,
  ProjectAccessPresentationV2Schema,
  MemberProjectPageV1Schema,
  type WarningResponsePortV1,
  type WarningResponseRecordCommandV1,
} from "@riskflow/contracts/ports";
import type { ActionV1 } from "@riskflow/contracts/vocabulary";
import {
  AccessErrorV1Schema,
  AccessServiceError,
  AuthorizationDecisionV1Schema,
  AuthorizationRequestV1Schema,
  ChangePasswordCommandV1Schema,
  LoginCommandV1Schema,
  LoginNameInputV1Schema,
  ReadSessionCommandV1Schema,
  LogoutCommandV1Schema,
  PasswordV1Schema,
  SessionMetadataV1Schema as CoreSessionMetadataV1Schema,
  SessionResultV1Schema,
  SourceVersionRefSetV1Schema,
  type AccessErrorV1,
  type AuthorizationDecisionV1,
  type LocalIdentityAccessV1,
  type ProjectAccessPresentationPortV1,
} from "@riskflow/core/access";
import {
  IdentifierSchema,
  IsoDateTimeSchema,
  VersionReferenceSchema,
  EvidenceReferenceSchema,
  type EvidenceReference,
} from "@riskflow/contracts/common";
import {
  SystemAdministrationCommandPayloadV1Schema,
  SystemAdministrationCommandV1Schema,
  SystemAdministrationExecuteResultV1Schema,
  SystemAdministrationReadQueryV1Schema,
  SystemAdministrationReadResultV1Schema,
  type SystemAdministrationCommandV1,
  type SystemAdministrationPortV1,
  type SystemAdministrationReadQueryV1,
} from "@riskflow/core/access";
import {
  AgentTaskReadPayloadV1Schema,
  AgentTaskReadQueryV1Schema,
  AgentTaskReadResultV1Schema,
  type AgentTaskReadPortV1,
  type AgentTaskReadQueryV1,
} from "@riskflow/core/agent-runtime";
import {
  ReviewAuditReadPayloadV1Schema,
  ReviewAuditReadQueryV1Schema,
  ReviewAuditReadResultV1Schema,
  type ReviewAuditReadPortV1,
  type ReviewAuditReadQueryV1,
} from "@riskflow/core/review-audit";
import {
  ProjectionReportReadPayloadV1Schema,
  ProjectionReportReadQueryV1Schema,
  ProjectionReportReadResultV1Schema,
  type ProjectionReportReadPortV1,
  type ProjectionReportReadQueryV1,
} from "@riskflow/core/workflow";
import {
  SystemOperationsQueryRequestV1Schema,
  SystemOperationsQueryResultEnvelopeV1Schema,
  type SystemOperationsReadPortV1,
} from "./operations.js";
import {
  ProjectWorkspaceAccessCommandRequestV1Schema,
  ProjectWorkspaceAccessExecuteResultV1Schema,
  ProjectWorkspaceAccessReadResultV1Schema,
  type ProjectWorkspaceAccessPortV1,
} from "@riskflow/core/access";
import {
  EngineeringWorkspaceCommandRequestV1Schema,
  EngineeringWorkspaceReadRequestV1Schema,
  ProjectWorkspaceAccessReadPayloadV1Schema,
} from "@riskflow/contracts/engineering-workspace";
import {
  ContextSourceResultV1Schema,
  ExternalRiskEventFactsArtifactV1Schema,
  EngineeringWorkspaceReadResultV1Schema,
  type EngineeringWorkspacePortV1,
} from "@riskflow/core/engineering-data/context-source";

export const HTTP_SCHEMA_VERSION_V1 = "1" as const;
export const HTTP_COOKIE_NAME_V1 = "__Host-riskflow_session" as const;
export const HTTP_JSON_MEDIA_TYPE_V1 = "application/json" as const;
export const HTTP_SSE_MEDIA_TYPE_V1 = "text/event-stream" as const;

export const HTTP_ACCESS_LOG_RESULT_CATEGORY_VALUES = ["succeeded", "waiting", "failed"] as const;
export type HttpAccessLogResultCategoryV1 = (typeof HTTP_ACCESS_LOG_RESULT_CATEGORY_VALUES)[number];
export type HttpAccessLogEntryV1 = Readonly<{
  route: string;
  requestId: string;
  commandId?: string;
  queryId?: string;
  runId?: string;
  projectId?: string;
  resultCategory: HttpAccessLogResultCategoryV1;
  status: number;
  durationMs: number;
  errorCode?: HttpErrorCodeV1;
}>;
export type HttpAccessLogV1 = (entry: HttpAccessLogEntryV1) => void | Promise<void>;

export const HTTP_ERROR_CODE_VALUES = [
  "CONTRACT_INVALID",
  "AUTHENTICATION_REQUIRED",
  "PASSWORD_CHANGE_REQUIRED",
  "NOT_FOUND",
  "STALE_VERSION",
  "IDEMPOTENCY_CONFLICT",
  "BUSINESS_BLOCKED",
  "UNSUPPORTED_MEDIA_TYPE",
  "UNSUPPORTED_CONTRACT",
  "REQUEST_TOO_LARGE",
  "TRANSIENT_FAILURE",
  "TERMINAL_FAILURE",
] as const;
export const HttpErrorCodeV1Schema = z.enum(HTTP_ERROR_CODE_VALUES);
export type HttpErrorCodeV1 = z.infer<typeof HttpErrorCodeV1Schema>;

export const HttpErrorV1Schema = z.strictObject({
  schemaVersion: z.literal(HTTP_SCHEMA_VERSION_V1),
  requestId: IdentifierSchema,
  code: HttpErrorCodeV1Schema,
  retryable: z.boolean(),
  occurredAt: IsoDateTimeSchema,
  references: z.array(ContractReferenceV1Schema).max(16),
  attempt: z.number().int().positive().optional(),
  retryAt: IsoDateTimeSchema.optional(),
});
export type HttpErrorV1 = z.infer<typeof HttpErrorV1Schema>;

const RequestedSpatialScopeRefSetV1Schema = z
  .array(SpatialScopeRefV1Schema)
  .max(128)
  .refine((values) => new Set(values.map((value) => JSON.stringify(value))).size === values.length);

const httpEnvelopeBase = {
  schemaVersion: z.literal(HTTP_SCHEMA_VERSION_V1),
  requestedSpatialScopeRefs: RequestedSpatialScopeRefSetV1Schema,
  requestedSourceVersionRefs: SourceVersionRefSetV1Schema,
  unit: EvaluationUnitRefV1Schema.optional(),
};

export const HttpCommandRequestV1Schema = z.strictObject({
  ...httpEnvelopeBase,
  commandId: IdentifierSchema,
  idempotencyKey: IdentifierSchema,
  issuedAt: IsoDateTimeSchema,
  payload: z.unknown(),
});
export type HttpCommandRequestV1 = z.infer<typeof HttpCommandRequestV1Schema>;

export const HttpQueryRequestV1Schema = z.strictObject({
  ...httpEnvelopeBase,
  queryId: IdentifierSchema,
  requestedAt: IsoDateTimeSchema,
  payload: z.unknown(),
});
export type HttpQueryRequestV1 = z.infer<typeof HttpQueryRequestV1Schema>;

export const SessionLoginRequestV1Schema = z.strictObject({
  schemaVersion: z.literal(HTTP_SCHEMA_VERSION_V1),
  loginAttemptId: IdentifierSchema,
  loginName: LoginNameInputV1Schema,
  password: z.string().max(512),
});
export type SessionLoginRequestV1 = z.infer<typeof SessionLoginRequestV1Schema>;

export const SessionChangePasswordRequestV1Schema = z.strictObject({
  schemaVersion: z.literal(HTTP_SCHEMA_VERSION_V1),
  newPassword: PasswordV1Schema,
});
export type SessionChangePasswordRequestV1 = z.infer<typeof SessionChangePasswordRequestV1Schema>;

export const SessionLogoutRequestV1Schema = z.strictObject({
  schemaVersion: z.literal(HTTP_SCHEMA_VERSION_V1),
});
export type SessionLogoutRequestV1 = z.infer<typeof SessionLogoutRequestV1Schema>;

const SessionReferenceV1Schema = z.strictObject({
  entityId: IdentifierSchema,
  versionId: IdentifierSchema,
});
export const SessionMetadataV1Schema = z.strictObject({
  schemaVersion: z.literal(HTTP_SCHEMA_VERSION_V1),
  sessionRef: SessionReferenceV1Schema,
  accountRef: SessionReferenceV1Schema,
  passwordChangeRequired: z.boolean(),
  restricted: z.boolean(),
  expiresAt: IsoDateTimeSchema,
  systemAdministrationContextRef: AuthorizationContextRefV1Schema.optional(),
});
export type SessionMetadataV1 = z.infer<typeof SessionMetadataV1Schema>;

export const SseQueryRequestV1Schema = z.strictObject({
  afterEventId: IdentifierSchema.optional(),
});
export type SseQueryRequestV1 = z.infer<typeof SseQueryRequestV1Schema>;

const WorkflowRunPathPayloadV1Schema = z.strictObject({
  entityId: IdentifierSchema,
  versionId: IdentifierSchema,
});
type WorkflowRunPathPayloadV1 = z.infer<typeof WorkflowRunPathPayloadV1Schema>;

const decodeWorkflowRunPathPayload = (value: string): WorkflowRunPathPayloadV1 | undefined => {
  try {
    const decoded = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    const parsed = WorkflowRunPathPayloadV1Schema.safeParse(decoded);
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
};

const encodeWorkflowRunPathPayload = (value: WorkflowRunPathPayloadV1): string =>
  Buffer.from(JSON.stringify(value), "utf8").toString("base64url");

export const HTTP_WORKFLOW_RUN_ID_MAX_LENGTH_V1 = 2_048;

export const EncodedWorkflowRunIdV1Schema = z
  .string()
  .min(1)
  .max(HTTP_WORKFLOW_RUN_ID_MAX_LENGTH_V1)
  .regex(/^[A-Za-z0-9_-]+$/)
  .superRefine((value, context) => {
    const decoded = decodeWorkflowRunPathPayload(value);
    if (decoded === undefined || encodeWorkflowRunPathPayload(decoded) !== value) {
      context.addIssue({ code: "custom", message: "workflow run id must use canonical encoding" });
    }
  });

export const encodeWorkflowRunIdV1 = (value: z.infer<typeof WorkflowRunRefV1Schema>): string => {
  const run = WorkflowRunRefV1Schema.parse(value);
  return encodeWorkflowRunPathPayload(run.reference);
};

export const decodeWorkflowRunIdV1 = (value: unknown): z.infer<typeof WorkflowRunRefV1Schema> => {
  const encoded = EncodedWorkflowRunIdV1Schema.parse(value);
  return WorkflowRunRefV1Schema.parse({
    kind: "workflow-run",
    reference: decodeWorkflowRunPathPayload(encoded),
  });
};

export const SseDomainEventDataV1Schema = z.strictObject({
  schemaVersion: z.literal(HTTP_SCHEMA_VERSION_V1),
  workflowRunRef: z.strictObject({
    kind: z.literal("workflow-run"),
    reference: VersionReferenceSchema,
  }),
  domainEventRef: DomainEventRefV1Schema,
});
export type SseDomainEventDataV1 = z.infer<typeof SseDomainEventDataV1Schema>;

type ObjectSchemaWithPayload = {
  readonly shape: Readonly<Record<string, unknown>>;
};
type DiscriminatedUnionSchema = {
  readonly options?: readonly ObjectSchemaWithPayload[];
};

const payloadSchemaFor = (schema: ZodType, kind: string): ZodType => {
  const options = (schema as unknown as DiscriminatedUnionSchema).options ?? [];
  // 单 kind 查询契约（C32 只读面）：非判别联合，payload 字段直接挂在 strictObject 上。
  if (options.length === 0) {
    const direct = (schema as unknown as ObjectSchemaWithPayload).shape?.payload;
    if (direct !== undefined && typeof direct === "object" && direct !== null) {
      return direct as ZodType;
    }
  }
  const option = options.find((candidate) => {
    const discriminator = candidate.shape.kind as { readonly value?: unknown } | undefined;
    return discriminator?.value === kind;
  });
  const payload = option?.shape.payload;
  if (payload === undefined || typeof payload !== "object" || payload === null) {
    throw new Error(`missing C02 payload schema for ${kind}`);
  }
  return payload as ZodType;
};

export const ExternalEventImportSchema = z.strictObject({
  event: ExternalRiskEventFactsArtifactV1Schema,
  occurredAt: IsoDateTimeSchema,
});

export const KnowledgeDraftPayloadSchema = z.union([
  z.strictObject({
    candidatePackage: ScoringRuleConfigurationPackageV1Schema.refine(
      (pkg) =>
        !pkg.baseRuleReleaseRef && pkg.members.every(({ rule }) => rule.reviewStatus === "pending"),
    ),
  }),
  z.strictObject({
    candidatePackage: z.discriminatedUnion("definitionType", [
      ProcessModelPackageV1Schema,
      RiskMechanismPackageV1Schema,
      StandardLibraryPackageV1Schema,
      CaseLibraryPackageV1Schema,
    ]),
  }),
  z.strictObject({
    candidatePackage: AssessmentConfigurationDocumentV1Schema,
    baseReleaseRef: KnowledgeReleaseRefV1Schema.optional(),
    evidenceReferences: z.array(EvidenceReferenceSchema).min(1),
  }),
]);

/**
 * 命令传输信封：按单元落位的分支在此强制 `unit`，缺失以契约失败拒绝；
 * 「哪些命令按单元落位」只由契约层的 `isUnitScopedCommandBranchV1` 判定。
 */
const commandTransportSchemaFor = (schema: ZodType, kind: string, requiresUnit: boolean): ZodType =>
  z.strictObject({
    ...httpEnvelopeBase,
    ...(requiresUnit ? { unit: EvaluationUnitRefV1Schema } : {}),
    commandId: IdentifierSchema,
    idempotencyKey: IdentifierSchema,
    issuedAt: IsoDateTimeSchema,
    payload:
      kind === "submit-revision"
        ? z.union([payloadSchemaFor(schema, kind), KnowledgeDraftPayloadSchema])
        : kind === "register-external-risk-event"
          ? z.union([payloadSchemaFor(schema, kind), ExternalEventImportSchema])
          : payloadSchemaFor(schema, kind),
  });

const queryTransportSchemaFor = (schema: ZodType, kind: string): ZodType =>
  z.strictObject({
    ...httpEnvelopeBase,
    queryId: IdentifierSchema,
    requestedAt: IsoDateTimeSchema,
    payload:
      kind === "monitoring-catalog"
        ? z.union([
            payloadSchemaFor(schema, kind),
            EngineeringDataCatalogQueryV1Schema.options[2].shape.payload.extend({
              kind: z.literal("series-observations"),
            }),
          ])
        : schema === RiskDashboardReadQueryV1Schema
          ? z.union([
              payloadSchemaFor(schema, kind),
              RiskDashboardReadQueryV1Schema.options[1].shape.payload.safeExtend({
                kind: z.literal("todo"),
              }),
            ])
          : payloadSchemaFor(schema, kind),
  });

/** 多 kind 领域的查询信封：payload 就是该领域自己的联合，`kind` 由请求体携带。 */
const queryTransportSchemaForPayload = (schema: ZodType, payload: ZodType): ZodType =>
  z.strictObject({
    ...httpEnvelopeBase,
    queryId: IdentifierSchema,
    requestedAt: IsoDateTimeSchema,
    payload,
  });

/**
 * D-11 C36 两阶段窄端口（仅服务端可调用，不进入 HTTP 契约）：先按当前授权预选候选来源版本，
 * 再按请求内 grant 映射过滤摘要定位引用；grant 与来源版本的身份映射只存在于本次请求。
 */
export type QualityProjectionSourceVersionRefV1 = {
  readonly versionKey: string;
  readonly sourceVersionRef: SourceVersionRefV1;
};

export type QualityProjectionCandidateSelectionV1 =
  | Readonly<{
      kind: "candidates";
      readonly rowRefs: readonly {
        readonly reportArtifactId: string;
        readonly reportArtifactVersionId: string;
      }[];
      readonly summaryDigests: readonly string[];
      readonly versions: readonly QualityProjectionSourceVersionRefV1[];
    }>
  | Readonly<{ kind: "rejected"; result: ProjectionQueryResultV1 }>;

export interface AssistantAssessmentTarget {
  risk: { kind: string; reference: VersionReference };
  child: VersionReference | null;
  record: VersionReference | null;
  at: Date | null;
}

export interface ApiPortsV1 {
  readonly assistant?: AssistantRuntime;
  readonly assistantAssessmentInput?: (
    projectId: string,
    actorId: string,
    snapshot: VersionReference,
    unit: z.infer<typeof EvaluationUnitRefV1Schema>,
  ) => Promise<VersionReference | undefined>;
  readonly assistantStartedRun?: (
    projectId: string,
    actorId: string,
    commandId: string,
  ) => Promise<VersionReference | undefined>;
  readonly assistantCalibrationResult?: (
    projectId: string,
    ref: import("@riskflow/contracts/ports").AgentTaskRefV1,
  ) => Promise<import("@riskflow/contracts/ports").AgentTaskResultRefV1 | undefined>;
  readonly assistantIdentification?: (
    projectId: string,
    commandId: string,
    ref: VersionReference,
  ) => Promise<VersionReference | undefined>;
  readonly assistantDirectory?: (
    projectId: string,
    actorId: string,
    request:
      | Extract<import("@riskflow/contracts").AssistantRequest, { kind: "works" }>
      | { work: import("@riskflow/contracts").AssistantWorkKey; before?: string | undefined },
    scopeDigest: string,
  ) => Promise<{
    items: import("@riskflow/contracts").AssistantWorkItem[];
    identificationRef?: VersionReference;
    assessmentRefs?: AssistantAssessmentTarget[];
    factTask?: import("@riskflow/contracts/ports").AgentTaskRefV1;
    nextCursor?: string;
    nextTaskCursor?: string;
    tasks?: NonNullable<
      Extract<import("@riskflow/contracts").AssistantResult, { kind: "workflow" }>["tasks"]
    >;
    steps?: import("@riskflow/contracts").AssistantStep[];
    approval?: VersionReference;
  }>;
  readonly assistantRunReader?: (
    projectId: string,
    taskRef: VersionReference,
    parentRunRef: VersionReference,
    actorId: string,
  ) => Promise<{
    runRef: VersionReference;
    terminal: boolean;
    revision?: { ref: import("@riskflow/contracts/ports").KnowledgeRevisionRefV1; at: string };
    draft?: { sessionId: string; draftRef: VersionReference; at: string };
    steps?: import("@riskflow/contracts").AssistantStep[];
    approval?: VersionReference | undefined;
  }>;
  readonly materialCatalog?: Pick<MaterialCatalogReaderV1, "read">;
  readonly projectMaterialMaintenance?: ProjectMaterialMaintenancePortV1;
  readonly materialCommands?: Pick<MaterialLibraryCommandServiceV1, "execute">;
  readonly materialAdoptions?: Pick<ProjectMaterialAdoptionServiceV1, "execute">;
  readonly materialAdoptionRead?: Pick<ProjectMaterialAdoptionServiceV1, "read">;
  readonly materialDocuments?: MaterialDocumentReadPortV1;
  readonly materialImports?: MaterialImportsPortV1;
  readonly monitoringDeliveries?: MonitoringDeliveryPortV1;
  readonly ruleFactReview?: RuleFactReviewPortV1;
  readonly ruleCompilation?: RuleCompilationHttpPortV1;
  readonly monitoringWorkspace?: MonitoringWorkspacePortV1;
  readonly sourceImports?: SourceImportsPortV1;
  readonly sourceIngestion?: SourceIngestionPortV1;
  readonly sourceDocuments?: SourceDocumentsPortV1;
  readonly sourceFileUpload?: SourceFileUploadPortV1;
  readonly sourceProcessing?: SourceProcessingPortV1;
  readonly sourceOriginal?: SourceOriginalReadPortV1;
  readonly engineeringData?: EngineeringDataPortV1;
  readonly engineeringDataRead?: Pick<EngineeringDataPortV1, "read">;
  readonly knowledgeModeling?: KnowledgeModelingPortV1;
  readonly knowledgeDraft?: {
    resolveScopes(
      projectId: string,
      sources: readonly SourceVersionRefV1[],
      expectedBusinessScope?: SpatialScopeRefV1,
    ): Promise<SpatialScopeRefV1[] | undefined>;
    store: (input: {
      candidatePackage:
        | z.infer<typeof KnowledgeDraftPayloadSchema>["candidatePackage"]
        | z.infer<typeof ExternalRiskEventFactsArtifactV1Schema>;
      commandId: string;
      idempotencyKey: string;
      issuedAt: string;
      authorization: AuthorizationContextV2;
      evidenceReferences: EvidenceReference[];
    }) => Promise<ContentArtifactRefV1>;
  };
  /** C19 组装窄端口：独立注入位，未注入时对应命令分支不激活。 */
  readonly applicableRuleSetAssembly?: ApplicableRuleSetAssemblyPortV1;
  readonly reassignRecord?: (
    command: ReassignRiskRecordCommandV1,
  ) => Promise<ReassignRiskRecordResultV1>;
  readonly unitPreflight?: (command: UnitPreflightCommandV1) => Promise<UnitPreflightResultV1>;
  readonly startUnit?: (
    command: StartUnitCommandV1,
  ) => Promise<z.infer<typeof StartWorkflowRunResultV1Schema>>;
  readonly unitMaintenance?: (
    command: UnitMaintenanceCommandV1,
  ) => Promise<UnitMaintenanceResultV1>;
  readonly identificationSupplement?: {
    supplement(
      command: IdentificationSupplementCommandV1,
    ): Promise<IdentificationSupplementResultV1>;
  };
  readonly riskIdentification?: RiskIdentificationPortV1;
  readonly resumeAssessmentPreparation?: {
    resolveScope(projectId: string, run: VersionReference): Promise<SpatialScopeRefV1 | undefined>;
    resumeRun: WorkflowPortV1["resumeRun"];
  };
  readonly riskAssessment?: RiskAssessmentPortV1;
  readonly warningResponse?: WarningResponsePortV1;
  // C41 人工决定/执行/反馈三分支的独立注入位；未注入时这三个分支不可用（C41 接线 D1）。
  readonly humanDecisionFeedback?: HumanDecisionFeedbackPortV1;
  readonly reviewAudit?: ReviewAuditPortV1;
  readonly agentTask?: AgentTaskPortV1;
  readonly projection?: ProjectionPortV1;
  /** SSE 逐事件签发后复验；HTTP 负责当前会话，reader 负责精确运行与事件范围。 */
  readonly runEventSubscription?: {
    subscribeWithSourceAuthorization(
      request: RunSubscriptionRequestV1,
      authorizeEvent: (scope: {
        readonly spatialScopeRefs: readonly SpatialScopeRefV1[];
        readonly sourceVersionRefs: readonly SourceVersionRefV1[];
      }) => Promise<{ readonly queryId: string; readonly authorization: AuthorizationContextV2 }>,
    ): Promise<ProjectionSubscriptionResultV1>;
  };
  // C32 只读面四条独立注入位；未注入时对应七条查询分支不激活（C32 接线 D 案）。
  readonly engineeringDataCatalog?: EngineeringDataCatalogPortV1;
  readonly knowledgeGovernanceRead?: KnowledgeGovernanceReadPortV1;
  readonly knowledgeRetrievalRead?: KnowledgeRetrievalReadPortV1;
  readonly projectionResultRead?: ProjectionResultReadPortV1;
  // C33 只读面独立注入位；未注入时对应查询分支不激活。
  readonly riskIdentificationRead?: RiskIdentificationReadPortV1;
  // C34 只读面两条与校准治理一条独立注入位；未注入时对应四条分支不激活（design D-03、IP-08）。
  readonly riskAssessmentRead?: RiskAssessmentReadPortV1;
  readonly warningResponseRead?: WarningResponseReadPortV1;
  readonly calibrationGovernance?: CalibrationGovernancePortV1;
  // C35 三条业务窄读独立注入位；未注入时对应三条查询分支不激活（design D-12）。
  readonly agentTaskRead?: AgentTaskReadPortV1;
  readonly reviewAuditRead?: ReviewAuditReadPortV1;
  readonly projectionReportRead?: ProjectionReportReadPortV1;
  /**
   * CH-3 风险总览仪表盘读面：独立可选注入位，未注入时对应查询分支不激活。
   * 入口能力与六个来源的读权分别判定，组合层不因缺来源而伪造空结果。
   */
  readonly riskDashboardRead?: RiskDashboardReadPortV1;
  /**
   * CH-9 搜索读面：独立可选注入位，未注入时对应查询分支不激活。
   * 入口能力与来源读权分别判定，组合层不因缺来源而伪造空结果。
   */
  readonly searchRead?: SearchReadPortV1;
  /**
   * C35 独立系统管理面注入位：HTTP 只从唯一 Cookie 取会话 token 并转交，
   * 不构造管理授权上下文，管理身份证明全部在所属适配器内完成（design D-10）。
   */
  readonly systemAdministration?: SystemAdministrationPortV1;
  readonly systemKnowledgeGovernance?: {
    governSystem(input: {
      sessionToken: string;
      command: SystemKnowledgeGovernanceCommandV1;
    }): Promise<z.infer<typeof KnowledgeGovernanceResultV1Schema>>;
  };
  readonly workflowManagement?: WorkflowManagementPortV1;
  /**
   * C35 应用输出接缝：健康与模型版本读取。整体未注入时 `/api/v1/operations/queries`
   * 不激活（design D-11），避免以内部探测冒充事实。
   */
  readonly systemOperationsRead?: SystemOperationsReadPortV1;
  /**
   * CH-2（design D-07）：当前工程入口能力呈现的独立可选注入位。
   * 未注入时 GET /api/v1/projects/:projectId/access 与其 OpenAPI 操作都不激活，
   * 客户端据此呈现接缝不可用，而不是把假空能力当成"当前没有入口权"。
   */
  readonly projectAccessPresentation?: ProjectAccessPresentationPortV1;
  /**
   * 工程工作区注入位：修订与精确读。缺任一项时对应两条专用路由都不激活，
   * 也不出现在 OpenAPI；装配层缺真实实例时直接失败，不降级为空结果。
   */
  readonly engineeringWorkspace?: EngineeringWorkspacePortV1;
  /**
   * 工程访问维护注入位：经理作用域的成员、空间与来源授权目录及四类修改动作。
   * 与系统管理并列但授权来源不同，不因开通工程取得业务读权。
   */
  readonly projectWorkspaceAccess?: ProjectWorkspaceAccessPortV1;
  /**
   * C36 窄投影 port：只在未提供完整 `projection` port 时把原 `projection.query` 路由绑定到它，
   * 只接受 `quality-evaluation` 查询类型；SSE 与导出仍只由完整 port 激活。
   */
  readonly qualityProjectionQuery?: Pick<ProjectionPortV1, "query"> &
    Partial<{
      candidateSourceVersionRefs(
        request: ProjectionQueryV1,
      ): Promise<QualityProjectionCandidateSelectionV1>;
      queryWithSourceGrants(
        request: ProjectionQueryV1,
        grantsBySourceVersion: ReadonlyMap<string, readonly SourceAccessGrantRefV1[]>,
        candidates: Extract<QualityProjectionCandidateSelectionV1, { kind: "candidates" }>,
      ): Promise<ProjectionQueryResultV1>;
    }>;
}

type ApiPortKeyV1 = keyof ApiPortsV1;
type HttpInvokerV1 = (ports: ApiPortsV1, request: unknown) => Promise<unknown>;

export type HttpRouteEntryV1 = Readonly<{
  method: "POST";
  path: string;
  mode: "command" | "query";
  branch: ModuleBranchV1;
  domainKind: string;
  /** 本路由声明的动作：调用者必须持有全部，缺一即拒绝。 */
  requiredActions: readonly ActionV1[];
  portKey: ApiPortKeyV1;
  /** 除 `portKey` 外仍可激活该路由的窄端口；不改变同路径只注册一条 entry 的约束。 */
  activationPortKeys: readonly ApiPortKeyV1[];
  requestSchema: ZodType;
  moduleRequestSchema: ZodType;
  resultSchema: ZodType;
  invoke: HttpInvokerV1;
}>;

type RouteDefinitionV1 = Readonly<{
  branch: ModuleBranchV1;
  domainKind: string;
  mode: "command" | "query";
  moduleRequestSchema: ZodType;
  /**
   * 传输层 payload 覆盖项：一个分支承载多个领域 kind 时（C35 的 Agent 任务读、
   * 统一复核/活动读与报告读），payload 就是该领域联合本身，`kind` 由请求体携带。
   * 不提供时按原规则从联合中取出单个 domainKind 的 payload。
   */
  transportPayloadSchema?: ZodType;
  resultSchema: ZodType;
  portKey: ApiPortKeyV1;
  activationPortKeys: readonly ApiPortKeyV1[];
  invoke: HttpInvokerV1;
}>;

const route = (definition: RouteDefinitionV1): HttpRouteEntryV1 =>
  Object.freeze({
    ...definition,
    method: "POST" as const,
    path: `/api/v1/projects/:projectId/${definition.mode === "command" ? "commands" : "queries"}/${definition.branch}`,
    requiredActions: requiredActionsForBranchV1(definition.branch),
    activationPortKeys: [definition.portKey, ...definition.activationPortKeys],
    requestSchema:
      definition.transportPayloadSchema === undefined
        ? definition.mode === "command"
          ? commandTransportSchemaFor(
              definition.moduleRequestSchema,
              definition.domainKind,
              isUnitScopedCommandBranchV1(definition.branch),
            )
          : queryTransportSchemaFor(definition.moduleRequestSchema, definition.domainKind)
        : queryTransportSchemaForPayload(
            definition.moduleRequestSchema,
            definition.transportPayloadSchema,
          ),
  });

const commandRoutes = (
  moduleRequestSchema: ZodType,
  resultSchema: ZodType,
  portKey: ApiPortKeyV1,
  invoke: HttpInvokerV1,
  branches: readonly (readonly [ModuleBranchV1, string])[],
  activationPortKeys: readonly ApiPortKeyV1[] = [],
): readonly HttpRouteEntryV1[] =>
  branches.map(([branch, domainKind]) =>
    route({
      branch,
      domainKind,
      mode: "command",
      moduleRequestSchema,
      resultSchema,
      portKey,
      activationPortKeys,
      invoke,
    }),
  );

/**
 * 治理路由按分支各绑自己的结果 Schema（design D-08）：同一用例族的两个分支成功形状不同，
 * 共用联合 Schema 会让任一分支接受对方的成功结果。请求信封仍取自同一份公共契约，
 * kind 与分支不匹配时由签发能力在领域层失败闭合，不在这里复制 payload 定义。
 */
const commandRoutesByResult = (
  moduleRequestSchema: ZodType,
  portKey: ApiPortKeyV1,
  invoke: HttpInvokerV1,
  branches: readonly (readonly [ModuleBranchV1, string, ZodType])[],
  activationPortKeys: readonly ApiPortKeyV1[] = [],
): readonly HttpRouteEntryV1[] =>
  branches.map(([branch, domainKind, resultSchema]) =>
    route({
      branch,
      domainKind,
      mode: "command",
      moduleRequestSchema,
      resultSchema,
      portKey,
      activationPortKeys,
      invoke,
    }),
  );

const queryRoutes = (
  moduleRequestSchema: ZodType,
  resultSchema: ZodType,
  portKey: ApiPortKeyV1,
  invoke: HttpInvokerV1,
  branches: readonly (readonly [ModuleBranchV1, string])[],
  activationPortKeys: readonly ApiPortKeyV1[] = [],
): readonly HttpRouteEntryV1[] =>
  branches.map(([branch, domainKind]) =>
    route({
      branch,
      domainKind,
      mode: "query",
      moduleRequestSchema,
      resultSchema,
      portKey,
      activationPortKeys,
      invoke,
    }),
  );

/**
 * C35 领域查询路由：一个分支承载多个领域 kind，传输 payload 直接是该领域联合，
 * 由请求体的 `kind` 决定具体读取；路径与能力仍取自同一份路由目录（design D-12）。
 */
const domainQueryRoutes = (
  moduleRequestSchema: ZodType,
  payloadSchema: ZodType,
  resultSchema: ZodType,
  portKey: ApiPortKeyV1,
  invoke: HttpInvokerV1,
  branch: ModuleBranchV1,
): readonly HttpRouteEntryV1[] => [
  route({
    branch,
    domainKind: "domain-query",
    mode: "query",
    moduleRequestSchema,
    transportPayloadSchema: payloadSchema,
    resultSchema,
    portKey,
    activationPortKeys: [],
    invoke,
  }),
];

const missingPort = (name: string): never => {
  throw new Error(`HTTP route port is unavailable: ${name}`);
};

const invokeEngineeringApply: HttpInvokerV1 = (ports, request) =>
  ports.engineeringData?.apply(request as EngineeringDataCommandV1) ??
  missingPort("engineeringData");
const invokeEngineeringFreeze: HttpInvokerV1 = (ports, request) =>
  ports.engineeringData?.freeze(request as EngineeringFreezeCommandV1) ??
  missingPort("engineeringData");
const invokeEngineeringRead: HttpInvokerV1 = (ports, request) =>
  (ports.engineeringDataRead ?? ports.engineeringData)?.read(request as EngineeringDataQueryV1) ??
  missingPort("engineeringData");
const invokeKnowledgeGovern: HttpInvokerV1 = (ports, request) =>
  ports.knowledgeModeling?.govern(request as KnowledgeGovernanceCommandV1) ??
  missingPort("knowledgeModeling");
const invokeKnowledgeResolve: HttpInvokerV1 = (ports, request) =>
  ports.knowledgeModeling?.resolve(request as KnowledgeResolutionCommandV1) ??
  missingPort("knowledgeModeling");
const invokeApplicableRuleSetAssembly: HttpInvokerV1 = (ports, request) =>
  ports.applicableRuleSetAssembly?.assemble(request as ApplicableRuleSetAssemblyCommandV1) ??
  missingPort("applicableRuleSetAssembly");
const invokeIdentificationFinalize: HttpInvokerV1 = (ports, request) =>
  ports.riskIdentification?.finalize(request as IdentificationFinalizationCommandV1) ??
  missingPort("riskIdentification");
const invokeAssessmentStart: HttpInvokerV1 = (ports, request) =>
  ports.riskAssessment?.start(request as AssessmentStartCommandV1) ?? missingPort("riskAssessment");
const invokeAssessmentScoring: HttpInvokerV1 = (ports, request) =>
  ports.riskAssessment?.scoring?.(request as AssessmentScoringCommandV1) ??
  missingPort("riskAssessment.scoring");
const invokeWarningRecommend: HttpInvokerV1 = (ports, request) =>
  ports.warningResponse?.recommend(request as RecommendationCommandV1) ??
  missingPort("warningResponse");
const invokeWarningRecord: HttpInvokerV1 = (ports, request) =>
  ports.warningResponse?.record(request as WarningResponseRecordCommandV1) ??
  missingPort("warningResponse");
// 只转发 C41 三分支；类型收窄由路由表登记的分支保证（C41 接线 D1）。
const invokeHumanDecisionFeedback: HttpInvokerV1 = (ports, request) =>
  ports.humanDecisionFeedback?.record(request as HumanDecisionFeedbackCommandV1) ??
  missingPort("humanDecisionFeedback");
const invokeReviewTrace: HttpInvokerV1 = (ports, request) =>
  ports.reviewAudit?.trace(request as TraceQueryV1) ?? missingPort("reviewAudit");
const invokeAgentStart: HttpInvokerV1 = (ports, request) =>
  ports.agentTask?.startTask(request as StartAgentTaskCommandV1) ?? missingPort("agentTask");
const invokeAgentResume: HttpInvokerV1 = (ports, request) =>
  ports.agentTask?.resumeTask(request as ResumeAgentTaskCommandV1) ?? missingPort("agentTask");
const invokeAgentCancel: HttpInvokerV1 = (ports, request) =>
  ports.agentTask?.cancelTask(request as CancelAgentTaskCommandV1) ?? missingPort("agentTask");
const invokeAgentConfirm: HttpInvokerV1 = (ports, request) =>
  ports.agentTask?.confirmCommand(request as ConfirmAgentCommandV1) ?? missingPort("agentTask");
const invokeProjectionQuery: HttpInvokerV1 = (ports, request) =>
  ports.projection?.query(request as ProjectionQueryV1) ??
  ports.qualityProjectionQuery?.query(request as ProjectionQueryV1) ??
  missingPort("projection");
const invokeProjectionExport: HttpInvokerV1 = (ports, request) =>
  ports.projection?.export(request as ProjectionExportRequestV1) ?? missingPort("projection");
// C32 只读面：三条新端口直接转发 `read`；projection.result-read 把既有 readPage
// 判别结果包成传输信封的 moduleResult（succeeded/failed）。
const invokeEngineeringDataCatalog: HttpInvokerV1 = (ports, request) =>
  ports.engineeringDataCatalog?.read(request as EngineeringDataCatalogQueryV1) ??
  missingPort("engineeringDataCatalog");
const invokeKnowledgeGovernanceRead: HttpInvokerV1 = (ports, request) =>
  ports.knowledgeGovernanceRead?.read(request as KnowledgeGovernanceReadQueryV1) ??
  missingPort("knowledgeGovernanceRead");
const invokeKnowledgeRetrievalRead: HttpInvokerV1 = (ports, request) =>
  ports.knowledgeRetrievalRead?.read(request as KnowledgeRetrievalReadQueryV1) ??
  missingPort("knowledgeRetrievalRead");
const invokeProjectionResultRead: HttpInvokerV1 = async (ports, request) => {
  const port = ports.projectionResultRead ?? missingPort("projectionResultRead");
  const query = request as ProjectionResultReadQueryV1;
  const page = await port.readPage({
    projectId: query.projectId,
    queryResultRef: query.payload.queryResultRef,
    requestedAt: query.requestedAt,
    // C06 verify 把授权上下文与签发时的 invocationId 绑定：readPage 复验必须使用这次
    // 读取调用的领域 queryId，HTTP 签发即以此值为 invocationId（见 app.ts 注释）。
    queryId: query.queryId,
    ...(query.payload.cursor === undefined ? {} : { cursor: query.payload.cursor }),
    limit: query.payload.limit ?? 50,
    authorization: query.authorization,
    ...(query.unit === undefined ? {} : { unit: query.unit }),
  });
  return page.kind === "page"
    ? { kind: "succeeded", result: page }
    : { kind: "failed", error: page.error };
};
// C33 只读面：两条新端口直接转发 `read`，与 C32 只读面同形。
const invokeRiskIdentificationRead: HttpInvokerV1 = (ports, request) =>
  ports.riskIdentificationRead?.read(request as RiskIdentificationReadQueryV1) ??
  missingPort("riskIdentificationRead");
// C34 只读面：两条新只读端口直接转发 `read`；校准治理按本次命令的 kind 分派到对应用例。
const invokeRiskAssessmentRead: HttpInvokerV1 = (ports, request) =>
  ports.riskAssessmentRead?.read(request as RiskAssessmentReadQueryV1) ??
  missingPort("riskAssessmentRead");
const invokeWarningResponseRead: HttpInvokerV1 = (ports, request) =>
  ports.warningResponseRead?.read(request as WarningResponseReadQueryV1) ??
  missingPort("warningResponseRead");
// C35 业务窄读：三条端口直接转发 `read`，与 C32–C34 只读面同形。
const invokeAgentTaskRead: HttpInvokerV1 = (ports, request) =>
  ports.agentTaskRead?.read(request as AgentTaskReadQueryV1) ?? missingPort("agentTaskRead");
const invokeReviewAuditRead: HttpInvokerV1 = (ports, request) =>
  ports.reviewAuditRead?.read(request as ReviewAuditReadQueryV1) ?? missingPort("reviewAuditRead");
const invokeProjectionReportRead: HttpInvokerV1 = (ports, request) =>
  ports.projectionReportRead?.read(request as ProjectionReportReadQueryV1) ??
  missingPort("projectionReportRead");
// CH-3 仪表盘读面：直接转发 `read`；六个来源的读权由组合层按来源分支分别判定。
const invokeRiskDashboardRead: HttpInvokerV1 = (ports, request) =>
  ports.riskDashboardRead?.read(request as RiskDashboardReadQueryV1) ??
  missingPort("riskDashboardRead");
// CH-9 搜索与待办读面：直接转发 `read`；来源读权由组合层按来源分支分别判定。
const invokeSearchRead: HttpInvokerV1 = (ports, request) =>
  ports.searchRead?.read(request as SearchReadQueryV1) ?? missingPort("searchRead");
const invokeCalibrationGovernance: HttpInvokerV1 = (ports, request) => {
  const command = request as CalibrationGovernanceCommandV1;
  const governance = ports.calibrationGovernance;
  if (governance === undefined) return missingPort("calibrationGovernance");
  return command.kind === "create-calibration-governance-draft"
    ? governance.createGovernanceDraft(command)
    : command.kind === "record-calibration-review-outcome"
      ? governance.recordReviewOutcome(command)
      : governance.decideApproval(command);
};

const resumeCommand = ResumeWorkflowRunCommandV1Schema.options[0];
const resumeAssessmentPreparation = resumeCommand.safeExtend({
  payload: resumeCommand.shape.payload.extend({
    resumeCause: z.strictObject({
      kind: z.literal("business-preparation-ready"),
      preparationRef: z.union([WorkflowRunRefV1Schema, AssessmentPreparationSnapshotRefV1Schema]),
      supplementPreparationRef: AssessmentPreparationSnapshotRefV1Schema.optional(),
    }),
  }),
});

export const HTTP_ROUTE_CATALOG_V1: readonly HttpRouteEntryV1[] = Object.freeze([
  ...commandRoutes(
    EngineeringDataCommandV1Schema,
    EngineeringDataApplyResultV1Schema,
    "engineeringData",
    invokeEngineeringApply,
    [
      ["engineering-data.register-source-delivery", "register-source-delivery"],
      ["engineering-data.register-monitoring-batch", "register-monitoring-batch"],
      ["engineering-data.register-external-risk-event", "register-external-risk-event"],
    ],
  ),
  ...commandRoutes(
    EngineeringFreezeCommandV1Schema,
    EngineeringFreezeResultV1Schema,
    "engineeringData",
    invokeEngineeringFreeze,
    [
      ["engineering-data.identification-preparation", "identification-preparation"],
      [
        "engineering-data.complete-identification-preparation",
        "complete-identification-preparation",
      ],
      ["engineering-data.assessment-preparation", "assessment-preparation"],
      ["engineering-data.monitoring-snapshot", "monitoring-snapshot"],
    ],
  ),
  ...queryRoutes(
    EngineeringDataQueryV1Schema,
    EngineeringDataReadResultV1Schema,
    "engineeringData",
    invokeEngineeringRead,
    [
      ["engineering-data.source-segments", "source-segments"],
      ["engineering-data.monitoring-snapshot-query", "monitoring-snapshot"],
      ["engineering-data.evidence-access", "evidence-access"],
    ],
  ).map((entry) => ({
    ...entry,
    activationPortKeys: [...entry.activationPortKeys, "engineeringDataRead" as const],
  })),
  ...commandRoutes(
    KnowledgeGovernanceCommandV1Schema,
    KnowledgeGovernanceResultV1Schema,
    "knowledgeModeling",
    invokeKnowledgeGovern,
    [
      ["knowledge-modeling.submit-revision", "submit-revision"],
      ["knowledge-modeling.publish-approved-release", "publish-approved-release"],
      ["knowledge-modeling.deactivate-release", "deactivate-release"],
      ["knowledge-modeling.rollback-by-new-release", "rollback-by-new-release"],
    ],
  ),
  ...commandRoutes(
    KnowledgeResolutionCommandV1Schema,
    KnowledgeResolutionResultV1Schema,
    "knowledgeModeling",
    invokeKnowledgeResolve,
    [
      ["knowledge-modeling.identification-basis", "identification-basis"],
      ["knowledge-modeling.assessment-basis", "assessment-basis"],
    ],
  ),
  // C19 正式组装入口：单分支窄命令与窄端口；未注入端口时不激活（design D-39）。
  ...commandRoutes(
    ApplicableRuleSetAssemblyCommandV1Schema,
    ApplicableRuleSetAssemblyResultV1Schema,
    "applicableRuleSetAssembly",
    invokeApplicableRuleSetAssembly,
    [["knowledge-modeling.assemble-applicable-rule-set", "assemble-applicable-rule-set"]],
  ),
  ...commandRoutes(
    UnitPreflightCommandV1Schema,
    UnitPreflightResultV1Schema,
    "unitPreflight",
    (ports, request) =>
      ports.unitPreflight?.(request as UnitPreflightCommandV1) ?? missingPort("unitPreflight"),
    [["risk-identification.preflight-unit", "preflight-unit"]],
  ),
  ...commandRoutes(
    StartUnitCommandV1Schema,
    StartWorkflowRunResultV1Schema,
    "startUnit",
    (ports, request) =>
      ports.startUnit?.(request as StartUnitCommandV1) ?? missingPort("startUnit"),
    [["risk-identification.start-unit", "start-unit"]],
  ),
  ...commandRoutes(
    ReassignRiskRecordCommandV1Schema,
    ReassignRiskRecordResultV1Schema,
    "reassignRecord",
    (ports, request) =>
      ports.reassignRecord?.(request as ReassignRiskRecordCommandV1) ??
      missingPort("reassignRecord"),
    [["risk-identification.reassign-record", "reassign-record"]],
  ),
  ...commandRoutes(
    UnitMaintenanceCommandV1Schema,
    UnitMaintenanceResultV1Schema,
    "unitMaintenance",
    (ports, request) =>
      ports.unitMaintenance?.(request as UnitMaintenanceCommandV1) ??
      missingPort("unitMaintenance"),
    [
      ["engineering-data.maintain-process", "maintain-process"],
      ["engineering-data.bind-process", "bind-process"],
      ["engineering-data.bind-segment", "bind-segment"],
      ["engineering-data.bind-monitoring-series", "bind-monitoring-series"],
    ],
  ),
  ...commandRoutes(
    IdentificationSupplementCommandV1Schema,
    IdentificationSupplementResultV1Schema,
    "identificationSupplement",
    (ports, request) =>
      ports.identificationSupplement?.supplement(request as IdentificationSupplementCommandV1) ??
      missingPort("identificationSupplement"),
    [["risk-identification.supplement", "supplement"]],
  ),
  ...commandRoutes(
    IdentificationFinalizationCommandV1Schema,
    IdentificationFinalizationResultV1Schema,
    "riskIdentification",
    invokeIdentificationFinalize,
    [
      ["risk-identification.approve-acceptance", "approve-acceptance"],
      ["risk-identification.return-acceptance", "return-acceptance"],
      ["risk-identification.withdraw-acceptance", "withdraw-acceptance"],
      ["risk-identification.resubmit-acceptance", "resubmit-acceptance"],
      ["risk-identification.accept-groups", "accept-groups"],
    ],
  ),
  {
    ...route({
      branch: "workflow.resume-run",
      mode: "command",
      domainKind: "resume-run",
      moduleRequestSchema: resumeAssessmentPreparation,
      resultSchema: ResumeWorkflowRunResultV1Schema,
      portKey: "resumeAssessmentPreparation",
      activationPortKeys: [],
      invoke: (ports, command) =>
        ports.resumeAssessmentPreparation?.resumeRun(
          command as z.infer<typeof resumeAssessmentPreparation>,
        ) ?? missingPort("resumeAssessmentPreparation"),
    }),
    path: "/api/v1/projects/:projectId/commands/risk-assessment.resume-preparation",
  },
  ...commandRoutes(
    AssessmentStartCommandV1Schema,
    StartWorkflowRunResultV1Schema,
    "riskAssessment",
    invokeAssessmentStart,
    [
      ["risk-assessment.initial", "initial"],
      ["risk-assessment.reassessment", "reassessment"],
      ["risk-assessment.historical-backfill", "historical-backfill"],
    ],
  ),
  ...commandRoutes(
    AssessmentScoringCommandV1Schema,
    AssessmentScoringResultV1Schema,
    "riskAssessment",
    invokeAssessmentScoring,
    [
      ["risk-assessment.submit-scoring", "submit-scoring"],
      ["risk-assessment.return-scoring", "return-scoring"],
      ["risk-assessment.withdraw-scoring", "withdraw-scoring"],
      ["risk-assessment.resubmit-scoring", "resubmit-scoring"],
      ["risk-assessment.accept-scoring", "accept-scoring"],
      ["risk-assessment.revise-scoring", "revise-scoring"],
    ],
  ),
  ...commandRoutes(
    RecommendationCommandV1Schema,
    RecommendationResultV1Schema,
    "warningResponse",
    invokeWarningRecommend,
    [
      ["warning-response.submit-recommendation", "submit-recommendation"],
      ["warning-response.generate-recommendation", "generate-recommendation"],
    ],
  ),
  ...commandRoutes(
    WarningResponseRecordCommandV1Schema,
    WarningResponseRecordResultV1Schema,
    "warningResponse",
    invokeWarningRecord,
    [
      ["warning-response.acknowledge", "acknowledge"],
      ["warning-response.close-task", "close-task"],
      ["warning-response.withdraw-recommendation", "withdraw-recommendation"],
      ["warning-response.resubmit-recommendation", "resubmit-recommendation"],
      ["warning-response.create-calibration-suggestion", "create-calibration-suggestion"],
    ],
  ),
  // C41 的人工决定/执行/反馈分支转入独立注入位，路径、能力值与结果 Schema 不变。
  ...commandRoutes(
    WarningResponseRecordCommandV1Schema,
    WarningResponseRecordResultV1Schema,
    "humanDecisionFeedback",
    invokeHumanDecisionFeedback,
    [
      ["warning-response.adopt-recommendation", "adopt-recommendation"],
      ["warning-response.return-recommendation", "return-recommendation"],
      ["warning-response.record-execution", "record-execution"],
      ["warning-response.record-feedback", "record-feedback"],
    ],
  ),
  ...queryRoutes(TraceQueryV1Schema, TraceResultV1Schema, "reviewAudit", invokeReviewTrace, [
    ["review-audit.trace", "trace"],
  ]),
  ...commandRoutes(
    StartAgentTaskCommandV1Schema,
    StartAgentTaskResultV1Schema,
    "agentTask",
    invokeAgentStart,
    [["agent-task.start-task", "start-task"]],
  ),
  ...commandRoutes(
    PublicResumeAgentTaskCommandV1Schema,
    ResumeAgentTaskResultV1Schema,
    "agentTask",
    invokeAgentResume,
    [["agent-task.resume-task", "resume-task"]],
  ),
  ...commandRoutes(
    CancelAgentTaskCommandV1Schema,
    CancelAgentTaskResultV1Schema,
    "agentTask",
    invokeAgentCancel,
    [["agent-task.cancel-task", "cancel-task"]],
  ),
  ...commandRoutes(
    ConfirmAgentCommandV1Schema,
    ConfirmAgentCommandResultV1Schema,
    "agentTask",
    invokeAgentConfirm,
    [["agent-task.confirm-command", "confirm-command"]],
  ),
  ...queryRoutes(
    ProjectionQueryV1Schema,
    ProjectionQueryResultV1Schema,
    "projection",
    invokeProjectionQuery,
    [["projection.query", "query"]],
    ["qualityProjectionQuery"],
  ),
  ...queryRoutes(
    ProjectionExportRequestV1Schema,
    ProjectionExportResultV1Schema,
    "projection",
    invokeProjectionExport,
    [["projection.export", "export"]],
  ),
  // C32 只读面七条查询分支：目录、能力映射与 OpenAPI 由同一条目派生；未注入不激活。
  ...queryRoutes(
    EngineeringDataCatalogQueryV1Schema,
    EngineeringDataCatalogResultV1Schema,
    "engineeringDataCatalog",
    invokeEngineeringDataCatalog,
    [
      ["engineering-data.source-catalog", "source-catalog"],
      ["engineering-data.monitoring-catalog", "monitoring-catalog"],
    ],
  ),
  ...queryRoutes(
    KnowledgeGovernanceReadQueryV1Schema,
    KnowledgeGovernanceReadResultV1Schema,
    "knowledgeGovernanceRead",
    invokeKnowledgeGovernanceRead,
    [["knowledge-modeling.governance-read", "governance-read"]],
  ),
  ...queryRoutes(
    KnowledgeRetrievalReadQueryV1Schema,
    KnowledgeRetrievalReadResultV1Schema,
    "knowledgeRetrievalRead",
    invokeKnowledgeRetrievalRead,
    [["knowledge-modeling.retrieval-result", "retrieval-result"]],
  ),
  ...queryRoutes(
    ProjectionResultReadQueryV1Schema,
    ProjectionResultReadQueryResultV1Schema,
    "projectionResultRead",
    invokeProjectionResultRead,
    [["projection.result-read", "result-read"]],
  ),
  // C33 只读面五条查询分支：目录、能力映射与 OpenAPI 由同一条目派生；未注入不激活。
  ...queryRoutes(
    RiskIdentificationReadQueryV1Schema,
    RiskIdentificationReadResultV1Schema,
    "riskIdentificationRead",
    invokeRiskIdentificationRead,
    [
      ["risk-identification.run-list", "run-list"],
      ["risk-identification.run-read", "run-read"],
      ["risk-identification.record-catalog", "record-catalog"],
      ["risk-identification.record-read", "record-read"],
    ],
  ),
  // C34 只读面与校准治理四条分支：运行路由与 OpenAPI 从同一条目派生；未注入不激活。
  ...queryRoutes(
    RiskAssessmentReadQueryV1Schema,
    RiskAssessmentReadResultV1Schema,
    "riskAssessmentRead",
    invokeRiskAssessmentRead,
    [["risk-assessment.read", "read"]],
  ),
  ...queryRoutes(
    WarningResponseReadQueryV1Schema,
    WarningResponseReadResultV1Schema,
    "warningResponseRead",
    invokeWarningResponseRead,
    [["warning-response.read", "read"]],
  ),
  // C35 三条业务窄读：Agent 任务、统一复核/活动与报告读取；目录、能力映射与 OpenAPI
  // 全部由同一条目派生，未注入对应端口时不激活（design D-12）。
  ...domainQueryRoutes(
    AgentTaskReadQueryV1Schema,
    AgentTaskReadPayloadV1Schema,
    AgentTaskReadResultV1Schema,
    "agentTaskRead",
    invokeAgentTaskRead,
    "agent-task.read",
  ),
  ...domainQueryRoutes(
    ReviewAuditReadQueryV1Schema,
    ReviewAuditReadPayloadV1Schema,
    ReviewAuditReadResultV1Schema,
    "reviewAuditRead",
    invokeReviewAuditRead,
    "review-audit.read",
  ),
  ...domainQueryRoutes(
    ProjectionReportReadQueryV1Schema,
    ProjectionReportReadPayloadV1Schema,
    ProjectionReportReadResultV1Schema,
    "projectionReportRead",
    invokeProjectionReportRead,
    "projection.report-read",
  ),
  // CH-3 仪表盘读面：独立查询分支；未注入端口时不激活（design D-08）。
  ...queryRoutes(
    RiskDashboardReadQueryV1Schema,
    RiskDashboardReadResultV1Schema,
    "riskDashboardRead",
    invokeRiskDashboardRead,
    [["projection.dashboard-read", "read"]],
  ),
  // CH-9 搜索与待办读面：两条独立查询分支；未注入端口时不激活（design D-07）。
  ...queryRoutes(
    SearchReadQueryV1Schema,
    SearchReadResultV1Schema,
    "searchRead",
    invokeSearchRead,
    [["projection.search", "search"]],
  ),
  ...commandRoutesByResult(
    CalibrationGovernanceCommandV1Schema,
    "calibrationGovernance",
    invokeCalibrationGovernance,
    [
      [
        "warning-response.approve-calibration",
        "approve-calibration",
        CalibrationApprovalCommandResultV1Schema,
      ],
      [
        "warning-response.return-calibration",
        "return-calibration",
        CalibrationApprovalCommandResultV1Schema,
      ],
      [
        "warning-response.withdraw-calibration",
        "withdraw-calibration",
        CalibrationApprovalCommandResultV1Schema,
      ],
      [
        "warning-response.resubmit-calibration",
        "resubmit-calibration",
        CalibrationApprovalCommandResultV1Schema,
      ],
      [
        "warning-response.calibration-review-outcome",
        "record-calibration-review-outcome",
        CalibrationReviewOutcomeResultV1Schema,
      ],
      [
        "warning-response.calibration-governance-draft",
        "create-calibration-governance-draft",
        CalibrationGovernanceDraftResultV1Schema,
      ],
    ],
  ),
]);

export const activeHttpRouteCatalog = (ports: ApiPortsV1): readonly HttpRouteEntryV1[] =>
  HTTP_ROUTE_CATALOG_V1.filter((entry) =>
    entry.activationPortKeys.some((portKey) => ports[portKey] !== undefined),
  );

export const HTTP_BRANCHES_V1 = Object.freeze(HTTP_ROUTE_CATALOG_V1.map((entry) => entry.branch));

export const buildAuthorizationRequest = (input: {
  readonly invocationId: string;
  readonly projectId: string;
  readonly branch: ModuleBranchV1;
  readonly sessionToken: string;
  readonly requestedSpatialScopeRefs: readonly SpatialScopeRefV1[];
  readonly requestedSourceVersionRefs: z.infer<typeof SourceVersionRefSetV1Schema>;
  readonly requestedAt: string;
}) =>
  AuthorizationRequestV1Schema.parse({
    invocationId: input.invocationId,
    projectId: input.projectId,
    branch: input.branch,
    requestedSpatialScopeRefs: input.requestedSpatialScopeRefs,
    requestedSourceVersionRefs: input.requestedSourceVersionRefs,
    requestedAt: input.requestedAt,
    invocation: { kind: "human-session", sessionToken: input.sessionToken },
  });

export const assembleCommandRequest = (
  entry: HttpRouteEntryV1,
  projectId: string,
  body: unknown,
  authorization: AuthorizationDecisionV1,
) => {
  const parsed = entry.requestSchema.parse(body) as HttpCommandRequestV1;
  return entry.moduleRequestSchema.parse({
    kind: entry.domainKind,
    commandId: parsed.commandId,
    idempotencyKey: parsed.idempotencyKey,
    projectId,
    actorId: authorization.context.actorId,
    issuedAt: parsed.issuedAt,
    authorization: authorization.context,
    payload: parsed.payload,
    ...(parsed.unit === undefined ? {} : { unit: parsed.unit }),
  });
};

export const assembleQueryRequest = (
  entry: HttpRouteEntryV1,
  projectId: string,
  body: unknown,
  authorization: AuthorizationDecisionV1,
) => {
  const parsed = entry.requestSchema.parse(body) as HttpQueryRequestV1;
  // 多 kind 领域（C35 三条窄读）的 kind 由请求体携带，进入信封；领域 payload 本身不含
  // `kind`，因此这里把载荷里的判别键提上来而不是原样透传。单 kind 分支仍取自路由条目。
  const carriesOwnKind =
    typeof parsed.payload === "object" &&
    parsed.payload !== null &&
    typeof (parsed.payload as { readonly kind?: unknown }).kind === "string";
  const payloadKind = carriesOwnKind
    ? (parsed.payload as { readonly kind: string }).kind
    : entry.domainKind;
  const payload = carriesOwnKind
    ? Object.fromEntries(
        Object.entries(parsed.payload as Record<string, unknown>).filter(
          ([field]) => field !== "kind",
        ),
      )
    : parsed.payload;
  return entry.moduleRequestSchema.parse({
    kind: payloadKind,
    queryId: parsed.queryId,
    projectId,
    actorId: authorization.context.actorId,
    requestedAt: parsed.requestedAt,
    authorization: authorization.context,
    payload,
    ...(parsed.unit === undefined ? {} : { unit: parsed.unit }),
  });
};

const safeReferences = (
  references: readonly unknown[],
): readonly z.infer<typeof ContractReferenceV1Schema>[] => {
  const result: z.infer<typeof ContractReferenceV1Schema>[] = [];
  for (const candidate of references) {
    const parsed = ContractReferenceV1Schema.safeParse(candidate);
    if (parsed.success && result.length < 16) result.push(parsed.data);
  }
  return result;
};

export const asIso = (date: Date): string => {
  const timestamp = date.getTime();
  return Number.isFinite(timestamp) ? date.toISOString() : new Date(0).toISOString();
};

export type HttpFailureV1 = Readonly<{ status: number; error: HttpErrorV1 }>;

const failure = (input: {
  readonly status: number;
  readonly requestId: string;
  readonly code: HttpErrorCodeV1;
  readonly retryable: boolean;
  readonly occurredAt: string;
  readonly references?: readonly unknown[];
  readonly attempt?: number;
  readonly retryAt?: string;
}): HttpFailureV1 => ({
  status: input.status,
  error: HttpErrorV1Schema.parse({
    schemaVersion: HTTP_SCHEMA_VERSION_V1,
    requestId: input.requestId,
    code: input.code,
    retryable: input.retryable,
    occurredAt: input.occurredAt,
    references: safeReferences(input.references ?? []),
    ...(input.attempt === undefined ? {} : { attempt: input.attempt }),
    ...(input.retryAt === undefined ? {} : { retryAt: input.retryAt }),
  }),
});

export class HttpTransportError extends Error {
  readonly failure: HttpFailureV1;

  constructor(value: HttpFailureV1) {
    super(value.error.code);
    this.name = "HttpTransportError";
    this.failure = value;
  }
}

const mapModuleError = (
  moduleError: z.infer<typeof ModuleErrorV1Schema>,
  requestId: string,
  now: Date,
): HttpFailureV1 => {
  switch (moduleError.code) {
    case "AUTHORIZATION_DENIED":
      return failure({
        status: 404,
        requestId,
        code: "NOT_FOUND",
        retryable: false,
        occurredAt: moduleError.occurredAt,
      });
    case "ENTITY_NOT_FOUND":
      return failure({
        status: 404,
        requestId,
        code: "NOT_FOUND",
        retryable: false,
        occurredAt: moduleError.occurredAt,
        references: [moduleError.targetRef],
      });
    case "STALE_VERSION":
      return failure({
        status: 409,
        requestId,
        code: "STALE_VERSION",
        retryable: false,
        occurredAt: moduleError.occurredAt,
        references: [
          moduleError.targetRef,
          ...(moduleError.currentRef === undefined ? [] : [moduleError.currentRef]),
        ],
      });
    case "IDEMPOTENCY_CONFLICT":
      return failure({
        status: 409,
        requestId,
        code: "IDEMPOTENCY_CONFLICT",
        retryable: false,
        occurredAt: moduleError.occurredAt,
      });
    case "BUSINESS_BLOCKED":
      return failure({
        status: 422,
        requestId,
        code: "BUSINESS_BLOCKED",
        retryable: false,
        occurredAt: moduleError.occurredAt,
        references: [moduleError.blockerRef],
      });
    case "TRANSIENT_FAILURE":
      return failure({
        status: 503,
        requestId,
        code: "TRANSIENT_FAILURE",
        retryable: true,
        occurredAt: moduleError.occurredAt,
        references: [moduleError.diagnosticRef],
        attempt: moduleError.attempt,
        ...(moduleError.retryAt === undefined ? {} : { retryAt: moduleError.retryAt }),
      });
    case "TERMINAL_FAILURE":
      return failure({
        status: 500,
        requestId,
        code: "TERMINAL_FAILURE",
        retryable: false,
        occurredAt: moduleError.occurredAt,
        references: [moduleError.diagnosticRef],
      });
    case "UNSUPPORTED_CONTRACT":
      return failure({
        status: 426,
        requestId,
        code: "UNSUPPORTED_CONTRACT",
        retryable: false,
        occurredAt: moduleError.occurredAt,
      });
    default:
      return failure({
        status: 500,
        requestId,
        code: "TERMINAL_FAILURE",
        retryable: false,
        occurredAt: asIso(now),
      });
  }
};

const mapAccessError = (
  accessError: AccessErrorV1,
  requestId: string,
  now: Date,
): HttpFailureV1 => {
  switch (accessError.code) {
    case "AUTHENTICATION_REJECTED":
    case "SESSION_EXPIRED":
    case "SESSION_REVOKED":
      return failure({
        status: 401,
        requestId,
        code: "AUTHENTICATION_REQUIRED",
        retryable: false,
        occurredAt: accessError.occurredAt,
      });
    case "PASSWORD_CHANGE_REQUIRED":
      return failure({
        status: 403,
        requestId,
        code: "PASSWORD_CHANGE_REQUIRED",
        retryable: false,
        occurredAt: accessError.occurredAt,
      });
    case "AUTHORIZATION_DENIED":
      return failure({
        status: 404,
        requestId,
        code: "NOT_FOUND",
        retryable: false,
        occurredAt: accessError.occurredAt,
      });
    case "STALE_ACCESS_VERSION":
      return failure({
        status: 409,
        requestId,
        code: "STALE_VERSION",
        retryable: false,
        occurredAt: accessError.occurredAt,
        references: [
          accessError.targetRef,
          ...(accessError.currentRef === undefined ? [] : [accessError.currentRef]),
        ],
      });
    case "IDEMPOTENCY_CONFLICT":
      return failure({
        status: 409,
        requestId,
        code: "IDEMPOTENCY_CONFLICT",
        retryable: false,
        occurredAt: accessError.occurredAt,
      });
    case "ACCESS_CONTRACT_INVALID":
      return failure({
        status: 400,
        requestId,
        code: "CONTRACT_INVALID",
        retryable: false,
        occurredAt: accessError.occurredAt,
      });
    case "ACCESS_TRANSIENT_FAILURE":
      return failure({
        status: 503,
        requestId,
        code: "TRANSIENT_FAILURE",
        retryable: true,
        occurredAt: accessError.occurredAt,
        references: [accessError.diagnosticRef],
        attempt: accessError.attempt,
        ...(accessError.retryAt === undefined ? {} : { retryAt: accessError.retryAt }),
      });
    case "ACCESS_TERMINAL_FAILURE":
      return failure({
        status: 500,
        requestId,
        code: "TERMINAL_FAILURE",
        retryable: false,
        occurredAt: accessError.occurredAt,
        references: [accessError.diagnosticRef],
      });
    default:
      return failure({
        status: 500,
        requestId,
        code: "TERMINAL_FAILURE",
        retryable: false,
        occurredAt: asIso(now),
      });
  }
};

export const invalidRequest = (requestId: string, now: Date): HttpFailureV1 =>
  failure({
    status: 400,
    requestId,
    code: "CONTRACT_INVALID",
    retryable: false,
    occurredAt: asIso(now),
  });
export const authenticationRequired = (requestId: string, now: Date): HttpFailureV1 =>
  failure({
    status: 401,
    requestId,
    code: "AUTHENTICATION_REQUIRED",
    retryable: false,
    occurredAt: asIso(now),
  });
export const unsupportedMediaType = (requestId: string, now: Date): HttpFailureV1 =>
  failure({
    status: 415,
    requestId,
    code: "UNSUPPORTED_MEDIA_TYPE",
    retryable: false,
    occurredAt: asIso(now),
  });
export const notFound = (requestId: string, now: Date): HttpFailureV1 =>
  failure({ status: 404, requestId, code: "NOT_FOUND", retryable: false, occurredAt: asIso(now) });
export const requestTooLarge = (requestId: string, now: Date): HttpFailureV1 =>
  failure({
    status: 413,
    requestId,
    code: "REQUEST_TOO_LARGE",
    retryable: false,
    occurredAt: asIso(now),
  });

export const mapHttpError = (input: {
  readonly error: unknown;
  readonly requestId: string;
  readonly now: Date;
}): HttpFailureV1 => {
  if (input.error instanceof HttpTransportError) return input.error.failure;
  if (input.error instanceof MaterialError || input.error instanceof RuleFactReviewError) {
    if (input.error.code === "AUTHORIZATION_DENIED") return notFound(input.requestId, input.now);
    return failure({
      status: input.error.code === "STALE_VERSION" ? 409 : 422,
      requestId: input.requestId,
      code: input.error.code,
      retryable: false,
      occurredAt: asIso(input.now),
    });
  }
  const persistence = PersistenceErrorV1Schema.strip().safeParse(input.error);
  if (persistence.success && persistence.data.code === "IDEMPOTENCY_CONFLICT")
    return failure({
      status: 409,
      requestId: input.requestId,
      code: "IDEMPOTENCY_CONFLICT",
      retryable: false,
      occurredAt: persistence.data.occurredAt,
    });
  if (input.error instanceof ArtifactStoreError) {
    if (
      [
        "ARTIFACT_ACCESS_DENIED",
        "ARTIFACT_REFERENCE_NOT_FOUND",
        "ARTIFACT_INHERITANCE_CONFLICT",
      ].includes(input.error.code)
    )
      return notFound(input.requestId, input.now);
    if (input.error.code === "ARTIFACT_TOO_LARGE")
      return requestTooLarge(input.requestId, input.now);
    if (input.error.code === "ARTIFACT_IDEMPOTENCY_CONFLICT")
      return failure({
        status: 409,
        requestId: input.requestId,
        code: "IDEMPOTENCY_CONFLICT",
        retryable: false,
        occurredAt: asIso(input.now),
      });
  }
  if (input.error instanceof AccessServiceError)
    return mapAccessError(input.error.details, input.requestId, input.now);
  const details =
    typeof input.error === "object" && input.error !== null && "details" in input.error
      ? (input.error as { readonly details?: unknown }).details
      : undefined;
  const access = AccessErrorV1Schema.safeParse(details ?? input.error);
  if (access.success) return mapAccessError(access.data, input.requestId, input.now);
  const module = ModuleErrorV1Schema.safeParse(details ?? input.error);
  if (module.success) return mapModuleError(module.data, input.requestId, input.now);
  if (input.error instanceof z.ZodError) return invalidRequest(input.requestId, input.now);
  return failure({
    status: 500,
    requestId: input.requestId,
    code: "TERMINAL_FAILURE",
    retryable: false,
    occurredAt: asIso(input.now),
  });
};

export const mapModuleResult = (input: {
  readonly result: unknown;
  readonly resultSchema: ZodType;
  readonly requestId: string;
  readonly now: Date;
}): { readonly kind: "succeeded" | "waiting"; readonly value: unknown } | HttpFailureV1 => {
  const parsed = input.resultSchema.safeParse(input.result);
  if (!parsed.success) {
    return failure({
      status: 500,
      requestId: input.requestId,
      code: "TERMINAL_FAILURE",
      retryable: false,
      occurredAt: asIso(input.now),
    });
  }
  const value = parsed.data as {
    readonly kind: "succeeded" | "waiting" | "failed";
    readonly error?: z.infer<typeof ModuleErrorV1Schema>;
  };
  if (value.kind === "failed" && value.error !== undefined)
    return mapModuleError(value.error, input.requestId, input.now);
  if (value.kind === "failed") return invalidRequest(input.requestId, input.now);
  return { kind: value.kind, value };
};

export const mapSessionResult = (result: unknown): SessionMetadataV1 => {
  const parsed = SessionResultV1Schema.parse(result);
  return SessionMetadataV1Schema.parse({
    schemaVersion: HTTP_SCHEMA_VERSION_V1,
    sessionRef: parsed.sessionRef,
    accountRef: parsed.accountRef,
    passwordChangeRequired: parsed.passwordChangeRequired,
    restricted: parsed.restricted,
    expiresAt: parsed.expiresAt,
    ...(parsed.systemAdministrationContextRef === undefined
      ? {}
      : { systemAdministrationContextRef: parsed.systemAdministrationContextRef }),
  });
};

export const buildLoginCommand = (body: unknown) => {
  const parsed = SessionLoginRequestV1Schema.parse(body);
  return LoginCommandV1Schema.parse({
    kind: "login",
    loginAttemptId: parsed.loginAttemptId,
    loginName: parsed.loginName,
    password: parsed.password,
  });
};
export const buildChangePasswordCommand = (body: unknown, sessionToken: string) => {
  const parsed = SessionChangePasswordRequestV1Schema.parse(body);
  return ChangePasswordCommandV1Schema.parse({
    kind: "change-password",
    sessionToken,
    newPassword: parsed.newPassword,
  });
};
export const buildLogoutCommand = (body: unknown, sessionToken: string) => {
  SessionLogoutRequestV1Schema.parse(body);
  return LogoutCommandV1Schema.parse({ kind: "logout", sessionToken });
};
/** 自省命令：只带 Cookie 里的会话 token，没有请求体、没有身份名称。 */
export const buildReadSessionCommand = (sessionToken: string) =>
  ReadSessionCommandV1Schema.parse({ kind: "introspect-session", sessionToken });
/**
 * 自省投影：把 C06 的会话元数据映射为 HTTP 会话 Schema。
 *
 * 字段与登录投影共用同一组取值；管理上下文不由会话读取派生，因此自省不会带出该字段。
 */
export const mapSessionMetadata = (result: unknown): SessionMetadataV1 => {
  const parsed = CoreSessionMetadataV1Schema.parse(result);
  return SessionMetadataV1Schema.parse({
    schemaVersion: HTTP_SCHEMA_VERSION_V1,
    sessionRef: parsed.sessionRef,
    accountRef: parsed.accountRef,
    passwordChangeRequired: parsed.passwordChangeRequired,
    restricted: parsed.restricted,
    expiresAt: parsed.expiresAt,
  });
};

export const buildAuthorizationDecision = (result: unknown): AuthorizationDecisionV1 =>
  AuthorizationDecisionV1Schema.parse(result);

export const isSafeHeaderValue = (value: string): boolean =>
  !value.includes("\r") && !value.includes("\n");
export const isSupportedJsonMediaType = (value: string | undefined): boolean => {
  if (value === undefined || value.includes(",")) return false;
  return value.split(";", 1)[0]?.trim().toLowerCase() === HTTP_JSON_MEDIA_TYPE_V1;
};

/**
 * C35 系统面传输信封（design D-12）：请求体只有 schemaVersion、调用标识与 strict payload；
 * 会话 token 由 HTTP 层从唯一 Cookie 取值后补齐，客户端既不提交也不得覆盖管理授权引用。
 * payload 直接由所属 core Schema 剥掉整个管理信封派生，不另抄一份字段定义。
 */
/**
 * 每个成员都是 strictObject，去掉 sessionToken 后仍是同一组按 `kind` 辨识的载荷。
 * 联合成员的 `omit` 泛型签名彼此独立，这里收敛成同一个调用形状再统一应用掩码。
 */
/** 传输层不接受的管理信封字段：版本、调用标识、签发时间与会话 token 全部由服务端补齐。 */
const withoutSystemEnvelope = (
  options: typeof SystemAdministrationReadQueryV1Schema.options,
): ZodType[] =>
  options.map((option) =>
    (
      option.omit as (mask: {
        schemaVersion: true;
        queryId: true;
        requestedAt: true;
        sessionToken: true;
      }) => ZodType
    )({
      schemaVersion: true,
      queryId: true,
      requestedAt: true,
      sessionToken: true,
    }),
  );

export const SystemAdministrationQueryRequestV1Schema = z.strictObject({
  schemaVersion: z.literal("1"),
  queryId: IdentifierSchema,
  requestedAt: IsoDateTimeSchema,
  payload: z.union(withoutSystemEnvelope(SystemAdministrationReadQueryV1Schema.options)),
});
export type SystemAdministrationQueryRequestV1 = z.infer<
  typeof SystemAdministrationQueryRequestV1Schema
>;

export const SystemAdministrationCommandRequestV1Schema = z.strictObject({
  schemaVersion: z.literal("1"),
  commandId: IdentifierSchema,
  idempotencyKey: IdentifierSchema,
  issuedAt: IsoDateTimeSchema,
  payload: SystemAdministrationCommandPayloadV1Schema,
});
export type SystemAdministrationCommandRequestV1 = z.infer<
  typeof SystemAdministrationCommandRequestV1Schema
>;

/** 把传输信封还原成所属 core 的管理请求：补上服务端取得的会话 token，不构造授权上下文。 */
export const toSystemAdministrationQuery = (
  body: SystemAdministrationQueryRequestV1,
  sessionToken: string,
): SystemAdministrationReadQueryV1 =>
  SystemAdministrationReadQueryV1Schema.parse({
    ...(body.payload as Record<string, unknown>),
    schemaVersion: body.schemaVersion,
    queryId: body.queryId,
    requestedAt: body.requestedAt,
    sessionToken,
  });

export const toSystemAdministrationCommand = (
  body: SystemAdministrationCommandRequestV1,
  sessionToken: string,
): SystemAdministrationCommandV1 =>
  SystemAdministrationCommandV1Schema.parse({
    schemaVersion: body.schemaVersion,
    commandId: body.commandId,
    idempotencyKey: body.idempotencyKey,
    issuedAt: body.issuedAt,
    sessionToken,
    payload: body.payload,
  });

export type HttpSessionRouteKindV1 =
  "login" | "change-password" | "logout" | "introspect" | "openapi";
/**
 * C35 系统面路由种类（design D-12）：四条固定路径，元数据仍由本目录派生 OpenAPI。
 * 激活条件都是"对应端口已注入"，没有隐式兜底。
 */
export type HttpSystemRouteKindV1 =
  | "knowledge-governance-command"
  | "workflow-management-query"
  | "workflow-management-command"
  | "rule-compilation-command"
  | "rule-compilation-query"
  | "material-import-command"
  | "material-import-query"
  | "material-catalog-query"
  | "material-library-command"
  | "project-material-maintenance"
  | "material-adoption-command"
  | "material-adoption-query"
  | "material-document-query"
  | "monitoring-delivery-command"
  | "monitoring-delivery-query"
  | "rule-fact-query"
  | "assistant"
  | "assistant-events"
  | "rule-fact-revision"
  | "source-ingestion-command"
  | "source-ingestion-query"
  | "monitoring-workspace-query"
  | "monitoring-workspace-command"
  | "source-import-command"
  | "source-import-query"
  | "source-document-query"
  | "source-processing-read"
  | "source-processing-command"
  | "source-file-upload"
  | "administration-identity"
  | "administration-queries"
  | "administration-commands"
  | "operations-queries"
  | "project-access"
  | "member-projects"
  | "engineering-workspace-commands"
  | "engineering-workspace-queries"
  | "project-workspace-access-queries"
  | "project-workspace-access-commands";
export type HttpSystemRouteEntryV1 = Readonly<{
  method: "POST" | "GET";
  path: string;
  kind: HttpSessionRouteKindV1 | HttpSystemRouteKindV1 | "sse" | "source-original";
  /**
   * 本路由声明的动作（对照表 §2.11／§2.12）：调用者必须持有全部，缺一即拒绝；
   * 骨架入口（认证、入口与文档）声明空数组，判权只校验会话。
   */
  requiredActions: readonly ActionV1[];
  requestSchema?: ZodType;
  resultSchema?: ZodType;
  requiresSession: boolean;
  mediaType:
    typeof HTTP_JSON_MEDIA_TYPE_V1 | typeof HTTP_SSE_MEDIA_TYPE_V1 | "application/octet-stream";
  /** C35 系统面激活所需的注入位；缺任一项该路由不注册、也不出现在 OpenAPI。 */
  activationPortKeys?: readonly ApiPortKeyV1[];
  /** 公开操作标识：缺省按 kind 派生；工程工作区四条按设计固定为领域操作名。 */
  operationId?: string;
}>;

/** 系统路由条目：按共享条目类型校验字面量，含声明的动作。 */
const systemRouteEntry = (entry: HttpSystemRouteEntryV1): HttpSystemRouteEntryV1 =>
  Object.freeze(entry);

export const HTTP_SYSTEM_ROUTE_CATALOG_V1: readonly HttpSystemRouteEntryV1[] = Object.freeze([
  systemRouteEntry({
    method: "POST",
    path: "/api/v1/projects/:projectId/assistant",
    kind: "assistant",
    requiredActions: ["read-project-business-facts"],
    operationId: "assistant.session",
    requestSchema: AssistantRequestSchema,
    resultSchema: z.strictObject({ kind: z.literal("succeeded"), result: AssistantResultSchema }),
    requiresSession: true,
    mediaType: HTTP_JSON_MEDIA_TYPE_V1,
    activationPortKeys: ["assistant", "projectAccessPresentation"],
  }),
  systemRouteEntry({
    method: "GET",
    path: "/api/v1/projects/:projectId/assistant/:id/events",
    kind: "assistant-events",
    requiredActions: ["read-project-business-facts"],
    operationId: "assistant.events",
    requiresSession: true,
    mediaType: HTTP_SSE_MEDIA_TYPE_V1,
    activationPortKeys: ["assistant", "projectAccessPresentation"],
  }),
  systemRouteEntry({
    method: "POST" as const,
    path: "/api/v1/projects/:projectId/rule-compilation",
    kind: "rule-compilation-command" as const,
    requiredActions: ["submit-rule-and-knowledge-revision"],
    operationId: "rule-compilation.execute",
    requestSchema: RuleCompilationCommandV1Schema,
    resultSchema: RuleCompilationCommandResultV1Schema,
    requiresSession: true,
    mediaType: HTTP_JSON_MEDIA_TYPE_V1,
    activationPortKeys: ["ruleCompilation"] as const,
  }),
  systemRouteEntry({
    method: "GET" as const,
    path: "/api/v1/projects/:projectId/rule-compilation",
    kind: "rule-compilation-query" as const,
    requiredActions: ["read-project-business-facts"],
    operationId: "rule-compilation.read",
    requestSchema: RuleCompilationQueryV1Schema,
    resultSchema: RuleCompilationResultV1Schema,
    requiresSession: true,
    mediaType: HTTP_JSON_MEDIA_TYPE_V1,
    activationPortKeys: ["ruleCompilation"] as const,
  }),
  systemRouteEntry({
    method: "POST" as const,
    path: "/api/v1/material-library/source-imports",
    kind: "material-import-command" as const,
    requiredActions: ["manage-system"],
    operationId: "material-imports.execute",
    requestSchema: MaterialImportCommandV1Schema,
    resultSchema: MaterialImportResultV1Schema,
    requiresSession: true,
    mediaType: HTTP_JSON_MEDIA_TYPE_V1,
    activationPortKeys: ["materialImports"] as const,
  }),
  systemRouteEntry({
    method: "GET" as const,
    path: "/api/v1/material-library/source-imports",
    kind: "material-import-query" as const,
    requiredActions: ["manage-system"],
    operationId: "material-imports.read",
    requestSchema: MaterialImportQueryV1Schema,
    resultSchema: MaterialImportResultV1Schema,
    requiresSession: true,
    mediaType: HTTP_JSON_MEDIA_TYPE_V1,
    activationPortKeys: ["materialImports"] as const,
  }),
  systemRouteEntry({
    method: "GET" as const,
    path: "/api/v1/projects/:projectId/material-adoptions",
    kind: "material-adoption-query" as const,
    requiredActions: ["read-project-business-facts"],
    operationId: "material-adoptions.read",
    requestSchema: ProjectMaterialAdoptionQueryV1Schema,
    resultSchema: ProjectMaterialAdoptionResultV1Schema,
    requiresSession: true,
    mediaType: HTTP_JSON_MEDIA_TYPE_V1,
    activationPortKeys: ["materialAdoptionRead"] as const,
  }),
  systemRouteEntry({
    method: "GET" as const,
    path: "/api/v1/material-library/materials/:id/originals/:versionId",
    kind: "material-document-query" as const,
    requiredActions: ["read-source-content-and-originals"],
    operationId: "material-library.document",
    requestSchema: MaterialDocumentQueryV1Schema,
    resultSchema: MaterialDocumentResultV1Schema,
    requiresSession: true,
    mediaType: HTTP_JSON_MEDIA_TYPE_V1,
    activationPortKeys: ["materialDocuments"] as const,
  }),
  systemRouteEntry({
    method: "POST" as const,
    path: "/api/v1/material-library/commands",
    kind: "material-library-command" as const,
    requiredActions: ["manage-system"],
    operationId: "material-library.execute",
    requestSchema: MaterialCommandV1Schema,
    resultSchema: AtomicCommitReceiptV1Schema,
    requiresSession: true,
    mediaType: HTTP_JSON_MEDIA_TYPE_V1,
    activationPortKeys: ["materialCommands"] as const,
  }),
  systemRouteEntry({
    method: "POST" as const,
    path: "/api/v1/projects/:projectId/monitoring-deliveries",
    kind: "monitoring-delivery-command" as const,
    requiredActions: ["register-source-and-monitoring"],
    operationId: "monitoring-deliveries.submit",
    requestSchema: MonitoringDeliveryCommandV1Schema,
    resultSchema: MonitoringDeliveryReceiptV1Schema,
    requiresSession: true,
    mediaType: HTTP_JSON_MEDIA_TYPE_V1,
    activationPortKeys: ["monitoringDeliveries"] as const,
  }),
  systemRouteEntry({
    method: "GET" as const,
    path: "/api/v1/projects/:projectId/monitoring-deliveries/:deliveryId",
    kind: "monitoring-delivery-query" as const,
    requiredActions: ["read-project-business-facts"],
    operationId: "monitoring-deliveries.read",
    resultSchema: MonitoringDeliveryReceiptV1Schema,
    requiresSession: true,
    mediaType: HTTP_JSON_MEDIA_TYPE_V1,
    activationPortKeys: ["monitoringDeliveries"] as const,
  }),
  systemRouteEntry({
    method: "GET" as const,
    path: "/api/v1/material-library/materials",
    kind: "material-catalog-query" as const,
    requiredActions: ["read-source-content-and-originals"],
    operationId: "material-library.read",
    requestSchema: MaterialCatalogQueryV1Schema,
    resultSchema: MaterialCatalogPageV1Schema,
    requiresSession: true,
    mediaType: HTTP_JSON_MEDIA_TYPE_V1,
    activationPortKeys: ["materialCatalog"] as const,
  }),
  systemRouteEntry({
    method: "POST" as const,
    path: "/api/v1/projects/:projectId/material-maintenance",
    kind: "project-material-maintenance" as const,
    requiredActions: ["manage-project"],
    operationId: "material-maintenance.execute",
    requestSchema: ProjectMaterialMaintenanceCommandV1Schema,
    resultSchema: AtomicCommitReceiptV1Schema,
    requiresSession: true,
    mediaType: HTTP_JSON_MEDIA_TYPE_V1,
    activationPortKeys: ["projectMaterialMaintenance"] as const,
  }),
  systemRouteEntry({
    method: "POST" as const,
    path: "/api/v1/projects/:projectId/material-adoptions",
    kind: "material-adoption-command" as const,
    requiredActions: ["assemble-applicable-rule-set"],
    operationId: "material-adoptions.execute",
    requestSchema: ProjectMaterialAdoptionCommandV1Schema,
    resultSchema: AtomicCommitReceiptV1Schema,
    requiresSession: true,
    mediaType: HTTP_JSON_MEDIA_TYPE_V1,
    activationPortKeys: ["materialAdoptions"] as const,
  }),
  systemRouteEntry({
    method: "POST" as const,
    path: "/api/v1/projects/:projectId/rule-facts/queries",
    kind: "rule-fact-query" as const,
    requiredActions: ["read-project-business-facts"],
    operationId: "rule-facts.read",
    requestSchema: RuleFactReviewQueryV1Schema,
    resultSchema: z.strictObject({
      kind: z.literal("succeeded"),
      result: RuleFactReviewResultV1Schema,
    }),
    requiresSession: true,
    mediaType: HTTP_JSON_MEDIA_TYPE_V1,
    activationPortKeys: ["ruleFactReview"] as const,
  }),
  systemRouteEntry({
    method: "POST" as const,
    path: "/api/v1/projects/:projectId/rule-facts/revisions",
    kind: "rule-fact-revision" as const,
    requiredActions: ["supplement-site-facts-and-corrections"],
    operationId: "rule-facts.revise",
    requestSchema: RuleFactRevisionCommandV1Schema,
    resultSchema: z.strictObject({
      kind: z.literal("succeeded"),
      result: RuleFactRevisionResultV1Schema,
    }),
    requiresSession: true,
    mediaType: HTTP_JSON_MEDIA_TYPE_V1,
    activationPortKeys: ["ruleFactReview"] as const,
  }),
  systemRouteEntry({
    method: "POST" as const,
    path: "/api/v1/projects/:projectId/monitoring-workspace/queries",
    kind: "monitoring-workspace-query" as const,
    requiredActions: ["read-project-business-facts"],
    operationId: "monitoring-workspace.read",
    requestSchema: MonitoringWorkspaceQueryV1Schema,
    resultSchema: MonitoringWorkspaceResultV1Schema,
    requiresSession: true,
    mediaType: HTTP_JSON_MEDIA_TYPE_V1,
    activationPortKeys: ["monitoringWorkspace"] as const,
  }),
  systemRouteEntry({
    method: "POST" as const,
    path: "/api/v1/projects/:projectId/monitoring-workspace/commands",
    kind: "monitoring-workspace-command" as const,
    requiredActions: [
      "register-source-and-monitoring",
      "freeze-identification-and-assessment-input",
    ],
    operationId: "monitoring-workspace.execute",
    requestSchema: MonitoringWorkspaceCommandV1Schema,
    resultSchema: MonitoringWorkspaceResultV1Schema,
    requiresSession: true,
    mediaType: HTTP_JSON_MEDIA_TYPE_V1,
    activationPortKeys: ["monitoringWorkspace"] as const,
  }),
  systemRouteEntry({
    method: "POST" as const,
    path: "/api/v1/projects/:projectId/source-processing/queries",
    kind: "source-processing-read" as const,
    requiredActions: ["read-project-business-facts"],
    operationId: "engineering-data.source-processing-read",
    requestSchema: SourceProcessingQueryV1Schema,
    resultSchema: SourceProcessingReadResultV1Schema,
    requiresSession: true,
    mediaType: HTTP_JSON_MEDIA_TYPE_V1,
    activationPortKeys: ["sourceProcessing"] as const,
  }),
  systemRouteEntry({
    method: "POST" as const,
    path: "/api/v1/projects/:projectId/source-processing/commands",
    kind: "source-processing-command" as const,
    requiredActions: ["register-source-and-monitoring"],
    operationId: "engineering-data.source-processing-command",
    requestSchema: SourceProcessingCommandV1Schema,
    resultSchema: SourceProcessingCommandResultV1Schema,
    requiresSession: true,
    mediaType: HTTP_JSON_MEDIA_TYPE_V1,
    activationPortKeys: ["sourceProcessing"] as const,
  }),
  systemRouteEntry({
    method: "GET" as const,
    path: "/api/v1/projects/:projectId/sources/:sourceId/versions/:versionId/original",
    kind: "source-original" as const,
    requiredActions: ["read-source-content-and-originals"],
    requiresSession: true,
    mediaType: "application/octet-stream" as const,
    activationPortKeys: ["sourceOriginal"] as const,
  }),
  systemRouteEntry({
    method: "POST" as const,
    path: "/api/v1/session/login",
    kind: "login" as const,
    requiredActions: [],
    requestSchema: SessionLoginRequestV1Schema,
    resultSchema: SessionMetadataV1Schema,
    requiresSession: false,
    mediaType: HTTP_JSON_MEDIA_TYPE_V1,
  }),
  systemRouteEntry({
    method: "POST" as const,
    path: "/api/v1/session/change-password",
    kind: "change-password" as const,
    requiredActions: [],
    requestSchema: SessionChangePasswordRequestV1Schema,
    resultSchema: SessionMetadataV1Schema,
    requiresSession: true,
    mediaType: HTTP_JSON_MEDIA_TYPE_V1,
  }),
  systemRouteEntry({
    method: "POST" as const,
    path: "/api/v1/session/logout",
    kind: "logout" as const,
    requiredActions: [],
    requestSchema: SessionLogoutRequestV1Schema,
    requiresSession: true,
    mediaType: HTTP_JSON_MEDIA_TYPE_V1,
  }),
  // 自省走安全 Cookie：没有请求体、不接受客户端会话身份，缺 Cookie 时按匿名结果处理。
  systemRouteEntry({
    method: "GET" as const,
    path: "/api/v1/session",
    kind: "introspect" as const,
    requiredActions: [],
    resultSchema: SessionMetadataV1Schema,
    requiresSession: false,
    mediaType: HTTP_JSON_MEDIA_TYPE_V1,
  }),
  systemRouteEntry({
    method: "GET" as const,
    path: "/api/v1/projects/:projectId/runs/:runId/events",
    kind: "sse" as const,
    requiredActions: ["read-project-business-facts"],
    requiresSession: true,
    mediaType: HTTP_SSE_MEDIA_TYPE_V1,
  }),
  // C35 独立系统面四条固定路径（design D-12）：请求体只有身份与调用标识，
  // 会话 token 一律从唯一 Cookie 取得，客户端不得提交授权引用或连接凭证。
  systemRouteEntry({
    method: "GET" as const,
    path: "/api/v1/administration",
    kind: "administration-identity" as const,
    requiredActions: ["manage-system"],
    resultSchema: SystemAdministrationReadResultV1Schema,
    requiresSession: true,
    mediaType: HTTP_JSON_MEDIA_TYPE_V1,
    activationPortKeys: ["systemAdministration"] as const,
  }),
  systemRouteEntry({
    method: "POST" as const,
    path: "/api/v1/administration/queries",
    kind: "administration-queries" as const,
    requiredActions: ["manage-system"],
    requestSchema: SystemAdministrationQueryRequestV1Schema,
    resultSchema: SystemAdministrationReadResultV1Schema,
    requiresSession: true,
    mediaType: HTTP_JSON_MEDIA_TYPE_V1,
    activationPortKeys: ["systemAdministration"] as const,
  }),
  systemRouteEntry({
    method: "POST" as const,
    path: "/api/v1/administration/commands",
    kind: "administration-commands" as const,
    requiredActions: ["manage-system"],
    requestSchema: SystemAdministrationCommandRequestV1Schema,
    resultSchema: SystemAdministrationExecuteResultV1Schema,
    requiresSession: true,
    mediaType: HTTP_JSON_MEDIA_TYPE_V1,
    activationPortKeys: ["systemAdministration"] as const,
  }),
  systemRouteEntry({
    method: "POST" as const,
    path: "/api/v1/operations/queries",
    kind: "operations-queries" as const,
    requiredActions: ["manage-system"],
    requestSchema: SystemOperationsQueryRequestV1Schema,
    resultSchema: SystemOperationsQueryResultEnvelopeV1Schema,
    requiresSession: true,
    mediaType: HTTP_JSON_MEDIA_TYPE_V1,
    activationPortKeys: ["systemAdministration", "systemOperationsRead"] as const,
  }),
  systemRouteEntry({
    method: "POST",
    path: "/api/v1/operations/knowledge/commands",
    kind: "knowledge-governance-command",
    requiredActions: ["govern-system-knowledge"],
    requestSchema: SystemKnowledgeGovernanceCommandV1Schema,
    resultSchema: KnowledgeGovernanceResultV1Schema,
    requiresSession: true,
    mediaType: HTTP_JSON_MEDIA_TYPE_V1,
    activationPortKeys: ["systemAdministration", "systemKnowledgeGovernance"],
  }),
  systemRouteEntry({
    method: "POST" as const,
    path: "/api/v1/operations/workflows/queries",
    kind: "workflow-management-query" as const,
    requiredActions: ["manage-system"],
    requestSchema: WorkflowManagementQueryV1Schema,
    resultSchema: WorkflowManagementQueryResultV1Schema,
    requiresSession: true,
    mediaType: HTTP_JSON_MEDIA_TYPE_V1,
    activationPortKeys: ["systemAdministration", "workflowManagement"] as const,
  }),
  systemRouteEntry({
    method: "POST" as const,
    path: "/api/v1/operations/workflows/commands",
    kind: "workflow-management-command" as const,
    requiredActions: ["manage-system"],
    requestSchema: WorkflowManagementCommandV1Schema,
    resultSchema: WorkflowManagementCommandResultV1Schema,
    requiresSession: true,
    mediaType: HTTP_JSON_MEDIA_TYPE_V1,
    activationPortKeys: ["systemAdministration", "workflowManagement"] as const,
  }),
  // 未注入真实 port 时该路由与对应 OpenAPI 操作都不注册。
  systemRouteEntry({
    method: "GET" as const,
    path: "/api/v1/projects/:projectId/access",
    kind: "project-access" as const,
    requiredActions: [],
    resultSchema: ProjectAccessPresentationV2Schema,
    requiresSession: true,
    mediaType: HTTP_JSON_MEDIA_TYPE_V1,
    activationPortKeys: ["projectAccessPresentation"] as const,
  }),
  systemRouteEntry({
    method: "GET" as const,
    path: "/api/v1/session/projects",
    kind: "member-projects" as const,
    requiredActions: [],
    resultSchema: MemberProjectPageV1Schema,
    requiresSession: true,
    mediaType: HTTP_JSON_MEDIA_TYPE_V1,
    activationPortKeys: ["projectAccessPresentation"] as const,
  }),
  systemRouteEntry({
    method: "GET" as const,
    path: "/api/v1/openapi.json",
    kind: "openapi" as const,
    requiredActions: [],
    requiresSession: false,
    mediaType: HTTP_JSON_MEDIA_TYPE_V1,
  }),
  // 工程工作区四条专用路径（design D-05）：请求体只有业务载荷与调用标识，
  // 会话 token 与工程标识一律由服务端从 Cookie 与路径注入；不占用 ModuleBranch，
  // 也不进入任何 branch 对应的强制操作注册表。
  systemRouteEntry({
    method: "POST" as const,
    path: "/api/v1/projects/:projectId/engineering-workspace/commands",
    kind: "engineering-workspace-commands" as const,
    requiredActions: ["manage-project"],
    operationId: "engineering-workspace.revise",
    requestSchema: EngineeringWorkspaceCommandRequestV1Schema,
    resultSchema: ContextSourceResultV1Schema,
    requiresSession: true,
    mediaType: HTTP_JSON_MEDIA_TYPE_V1,
    activationPortKeys: ["engineeringWorkspace"] as const,
  }),
  systemRouteEntry({
    method: "POST" as const,
    path: "/api/v1/projects/:projectId/source-files",
    kind: "source-file-upload" as const,
    requiredActions: ["register-source-and-monitoring"],
    operationId: "engineering-data.upload-source-file",
    requestSchema: SourceFileUploadRequestV1Schema,
    resultSchema: SourceFileUploadResultV1Schema,
    requiresSession: true,
    mediaType: HTTP_JSON_MEDIA_TYPE_V1,
    activationPortKeys: ["sourceFileUpload"] as const,
  }),
  systemRouteEntry({
    method: "POST" as const,
    path: "/api/v1/projects/:projectId/source-ingestion/commands",
    kind: "source-ingestion-command" as const,
    requiredActions: ["register-source-and-monitoring"],
    operationId: "engineering-data.source-ingestion",
    requestSchema: SourceIngestionCommandV1Schema,
    resultSchema: SourceIngestionResultV1Schema,
    requiresSession: true,
    mediaType: HTTP_JSON_MEDIA_TYPE_V1,
    activationPortKeys: ["sourceIngestion"] as const,
  }),
  systemRouteEntry({
    method: "POST" as const,
    path: "/api/v1/projects/:projectId/source-ingestion/queries",
    kind: "source-ingestion-query" as const,
    requiredActions: ["read-project-business-facts"],
    operationId: "engineering-data.source-ingestion-read",
    requestSchema: SourceIngestionQueryV1Schema,
    resultSchema: SourceIngestionResultV1Schema,
    requiresSession: true,
    mediaType: HTTP_JSON_MEDIA_TYPE_V1,
    activationPortKeys: ["sourceIngestion"] as const,
  }),
  systemRouteEntry({
    method: "POST" as const,
    path: "/api/v1/projects/:projectId/source-imports/commands",
    kind: "source-import-command" as const,
    requiredActions: ["register-source-and-monitoring"],
    operationId: "engineering-data.source-import",
    requestSchema: SourceImportCommandV1Schema,
    resultSchema: SourceImportResultV1Schema,
    requiresSession: true,
    mediaType: HTTP_JSON_MEDIA_TYPE_V1,
    activationPortKeys: ["sourceImports"] as const,
  }),
  systemRouteEntry({
    method: "POST" as const,
    path: "/api/v1/projects/:projectId/source-imports/queries",
    kind: "source-import-query" as const,
    requiredActions: ["read-project-business-facts"],
    operationId: "engineering-data.source-import-read",
    requestSchema: SourceImportQueryV1Schema,
    resultSchema: SourceImportResultV1Schema,
    requiresSession: true,
    mediaType: HTTP_JSON_MEDIA_TYPE_V1,
    activationPortKeys: ["sourceImports"] as const,
  }),
  systemRouteEntry({
    method: "POST" as const,
    path: "/api/v1/projects/:projectId/source-documents/queries",
    kind: "source-document-query" as const,
    requiredActions: ["read-source-content-and-originals"],
    operationId: "engineering-data.source-document-read",
    requestSchema: SourceDocumentQueryV1Schema,
    resultSchema: SourceDocumentResultV1Schema,
    requiresSession: true,
    mediaType: HTTP_JSON_MEDIA_TYPE_V1,
    activationPortKeys: ["sourceDocuments"] as const,
  }),
  systemRouteEntry({
    method: "POST" as const,
    path: "/api/v1/projects/:projectId/engineering-workspace/queries",
    kind: "engineering-workspace-queries" as const,
    requiredActions: ["read-project-business-facts"],
    operationId: "engineering-workspace.read",
    requestSchema: EngineeringWorkspaceReadRequestV1Schema,
    resultSchema: EngineeringWorkspaceReadResultV1Schema,
    requiresSession: true,
    mediaType: HTTP_JSON_MEDIA_TYPE_V1,
    activationPortKeys: ["engineeringWorkspace"] as const,
  }),
  systemRouteEntry({
    method: "POST" as const,
    path: "/api/v1/projects/:projectId/access/queries",
    kind: "project-workspace-access-queries" as const,
    requiredActions: ["manage-project"],
    operationId: "project-workspace-access.read",
    requestSchema: ProjectWorkspaceAccessReadPayloadV1Schema,
    resultSchema: ProjectWorkspaceAccessReadResultV1Schema,
    requiresSession: true,
    mediaType: HTTP_JSON_MEDIA_TYPE_V1,
    activationPortKeys: ["projectWorkspaceAccess"] as const,
  }),
  systemRouteEntry({
    method: "POST" as const,
    path: "/api/v1/projects/:projectId/access/commands",
    kind: "project-workspace-access-commands" as const,
    requiredActions: ["manage-project"],
    operationId: "project-workspace-access.execute",
    requestSchema: ProjectWorkspaceAccessCommandRequestV1Schema,
    resultSchema: ProjectWorkspaceAccessExecuteResultV1Schema,
    requiresSession: true,
    mediaType: HTTP_JSON_MEDIA_TYPE_V1,
    activationPortKeys: ["projectWorkspaceAccess"] as const,
  }),
]);

/**
 * 系统路由的激活判定（design D-12）：SSE 需要按来源授权的运行事件端口；C35 四条系统面路由
 * 需要它们声明的注入位全部就位。未激活的路由既不注册也不出现在 OpenAPI——
 * OpenAPI 与实际可调用集合必须同源。
 */
export const isSystemRouteActive = (entry: HttpSystemRouteEntryV1, ports: ApiPortsV1): boolean => {
  if (entry.kind === "sse") return ports.runEventSubscription !== undefined;
  if (entry.kind === "member-projects") return ports.projectAccessPresentation?.list !== undefined;
  if (entry.activationPortKeys === undefined) return true;
  return entry.activationPortKeys.every((portKey) => ports[portKey] !== undefined);
};

export const activeHttpSystemRouteCatalog = (
  ports: ApiPortsV1,
): readonly HttpSystemRouteEntryV1[] =>
  HTTP_SYSTEM_ROUTE_CATALOG_V1.filter((entry) => isSystemRouteActive(entry, ports));

export const httpCatalogForOpenApi = (
  ports: ApiPortsV1,
): readonly (HttpRouteEntryV1 | HttpSystemRouteEntryV1)[] => [
  ...activeHttpSystemRouteCatalog(ports),
  ...activeHttpRouteCatalog(ports),
];

type OpenApiSchema = Record<string, unknown>;
type OpenApiOperation = Record<string, unknown>;

const asJsonSchema = (schema: ZodType): OpenApiSchema => {
  const value = z.toJSONSchema(schema, {
    target: "draft-2020-12",
    unrepresentable: "any",
  }) as OpenApiSchema;
  const withoutDialect = { ...value };
  delete withoutDialect.$schema;
  return withoutDialect;
};
const openApiPath = (path: string): string => path.replaceAll(/:([A-Za-z][A-Za-z0-9_]*)/g, "{$1}");
const pathParameters = (path: string): OpenApiOperation[] =>
  Array.from(path.matchAll(/:([A-Za-z][A-Za-z0-9_]*)/g), ([, name]) => ({
    name,
    in: "path",
    required: true,
    schema: { type: "string", minLength: 1 },
  }));
const errorResponses = (): OpenApiOperation =>
  Object.fromEntries(
    [400, 401, 403, 404, 409, 413, 415, 422, 426, 500, 503].map((status) => [
      String(status),
      {
        description: "安全错误",
        content: {
          [HTTP_JSON_MEDIA_TYPE_V1]: { schema: { $ref: "#/components/schemas/HttpErrorV1" } },
        },
      },
    ]),
  );

const operationFor = (entry: HttpRouteEntryV1 | HttpSystemRouteEntryV1): OpenApiOperation => {
  const systemKind = "kind" in entry ? entry.kind : undefined;
  const isSse = systemKind === "sse";
  const parameters = pathParameters(entry.path);
  if (systemKind === "rule-compilation-query")
    parameters.push({
      name: "query",
      in: "query",
      required: true,
      content: {
        [HTTP_JSON_MEDIA_TYPE_V1]: { schema: asJsonSchema(RuleCompilationQueryV1Schema) },
      },
    });
  if (
    systemKind === "material-adoption-query" ||
    systemKind === "material-document-query" ||
    systemKind === "material-import-query"
  ) {
    const query = asJsonSchema(entry.requestSchema!) as {
      oneOf?: Array<{ properties: Record<string, unknown>; required?: string[] }>;
      anyOf?: Array<{ properties: Record<string, unknown>; required?: string[] }>;
    };
    const branches = query.oneOf ?? query.anyOf ?? [];
    const names = new Set(branches.flatMap((branch) => Object.keys(branch.properties)));
    for (const name of names)
      parameters.push({
        name,
        in: "query",
        required: branches.every((branch) => branch.required?.includes(name)),
        schema: {
          anyOf: branches.flatMap((branch) =>
            branch.properties[name] ? [branch.properties[name]] : [],
          ),
        },
      });
  }
  if (systemKind === "material-catalog-query") {
    const querySchema = asJsonSchema(MaterialCatalogQueryV1Schema) as {
      properties: Record<string, unknown>;
    };
    for (const [name, schema] of Object.entries(querySchema.properties))
      parameters.push({ name, in: "query", required: false, schema });
  }
  if (systemKind === "member-projects")
    parameters.push({
      name: "cursor",
      in: "query",
      required: false,
      schema: { type: "string", minLength: 1 },
    });
  if (systemKind === "source-original")
    parameters.push({
      name: "disposition",
      in: "query",
      required: false,
      schema: { type: "string", enum: ["inline", "attachment"] },
    });
  if (isSse)
    parameters.push(
      {
        name: "Last-Event-ID",
        in: "header",
        required: false,
        schema: { type: "string", minLength: 1 },
      },
      {
        name: "afterEventId",
        in: "query",
        required: false,
        schema: { type: "string", minLength: 1 },
      },
    );
  const operation: OpenApiOperation = {
    operationId: isSse
      ? "riskflow_subscribe"
      : "mode" in entry
        ? `riskflow_${entry.mode}_${entry.branch.replaceAll(".", "_")}`
        : (entry.operationId ?? `riskflow_${entry.kind}`),
    parameters,
    responses: {
      ...(systemKind === "logout"
        ? { "204": { description: "已注销" } }
        : isSse
          ? {
              "200": {
                description: "事件引用流",
                content: {
                  [HTTP_SSE_MEDIA_TYPE_V1]: { schema: asJsonSchema(SseDomainEventDataV1Schema) },
                },
              },
            }
          : {
              "200": {
                description: "成功",
                ...(systemKind === "source-original"
                  ? {
                      content: {
                        "application/octet-stream": {
                          schema: { type: "string", format: "binary" },
                        },
                      },
                    }
                  : entry.resultSchema === undefined
                    ? {}
                    : {
                        content: {
                          [HTTP_JSON_MEDIA_TYPE_V1]: { schema: asJsonSchema(entry.resultSchema) },
                          ...(systemKind === "material-document-query"
                            ? {
                                "application/octet-stream": {
                                  schema: { type: "string", format: "binary" },
                                },
                              }
                            : {}),
                        },
                      }),
              },
            }),
      ...(systemKind !== "sse" && "mode" in entry && entry.mode === "command"
        ? {
            "202": {
              description: "等待中",
              content: {
                [HTTP_JSON_MEDIA_TYPE_V1]: {
                  schema: entry.resultSchema === undefined ? {} : asJsonSchema(entry.resultSchema),
                },
              },
            },
          }
        : {}),
      ...errorResponses(),
    },
    // 自省缺 Cookie 时按匿名结果返回而不是硬性拒绝，因此安全方案在这里显式声明，
    // 而不是靠 requiresSession 顺带带出。
    ...(systemKind !== "openapi" &&
    ("mode" in entry ||
      systemKind === "introspect" ||
      (systemKind !== undefined && "requiresSession" in entry && entry.requiresSession))
      ? { security: [{ sessionCookie: [] }] }
      : {}),
  };
  if (!isSse && entry.method === "POST" && entry.requestSchema !== undefined) {
    operation.requestBody = {
      required: true,
      content: { [HTTP_JSON_MEDIA_TYPE_V1]: { schema: asJsonSchema(entry.requestSchema) } },
    };
  }
  return operation;
};

export const buildOpenApiDocument = (
  entries: readonly (HttpRouteEntryV1 | HttpSystemRouteEntryV1)[] = [
    ...HTTP_SYSTEM_ROUTE_CATALOG_V1,
    ...HTTP_ROUTE_CATALOG_V1,
  ],
) => {
  const paths: Record<string, Record<string, OpenApiOperation>> = {};
  for (const entry of entries) {
    const path = openApiPath(entry.path);
    paths[path] ??= {};
    paths[path][entry.method.toLowerCase()] = operationFor(entry);
  }
  return {
    openapi: "3.1.0",
    info: { title: "RiskFlow API", version: HTTP_SCHEMA_VERSION_V1 },
    servers: [{ url: "/" }],
    paths,
    components: {
      securitySchemes: {
        sessionCookie: { type: "apiKey", in: "cookie", name: HTTP_COOKIE_NAME_V1 },
      },
      schemas: {
        HttpErrorV1: asJsonSchema(HttpErrorV1Schema),
        SseDomainEventDataV1: asJsonSchema(SseDomainEventDataV1Schema),
      },
    },
  } as const;
};

export type ApiIdentityAccessV1 = LocalIdentityAccessV1;
