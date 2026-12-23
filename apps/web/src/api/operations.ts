/**
 * demo 只读 operation 层：七条 C32 只读 branch 与既有 source-segments / monitoring-snapshot /
 * evidence-access / projection.query 查询，以及 C33 识别只读（run-list/run-read/record-catalog/
 * record-read）、审批提交与决定的请求构造与解码白名单。
 * 解码只提取契约内页面所需字段，形状漂移统一收敛为 TERMINAL_FAILURE，由浏览器验收在真实接缝上兜底。
 */
import {
  C09HttpError,
  clientError,
  nextCommandId,
  prepareCommand,
  postRaw,
  sendPreparedCommand,
  selectedAssessmentSources,
  submitQuery,
  unwrapQueryResult,
  type PreparedCommandV1,
} from "./client";

import {
  ContentArtifactRefV1Schema,
  HistoricalReviewV1Schema,
  ApprovalSubmissionDetailV1Schema,
  EvaluationUnitRefV1Schema,
  type EvaluationUnitRefV1,
  RecommendationCandidateRefV1Schema,
  RecommendationSuccessV1Schema,
  ResponseRecommendationRefV1Schema,
  ApprovalSubmissionRefV1Schema,
  DecisionQueuePageV1Schema,
  type ApprovalSubmissionRefV1,
  KnowledgeGovernanceReadBodyV1Schema,
  KnowledgeGovernanceSuccessV1Schema,
  KnowledgeResolutionSuccessV1Schema,
  IdentificationPreparationSnapshotRefV1Schema,
  ProjectRevisionRefV1Schema,
  PublishApprovedReleasePayloadV1Schema,
  KnowledgeRevisionRefV1Schema,
  type KnowledgeRevisionRefV1,
  KnowledgeReleaseRefV1Schema,
  type KnowledgeReleaseRefV1,
  type KnowledgeGovernanceReadBodyV1,
  ContractReferenceV1Schema,
  AssessmentSourceFieldFactsV1Schema,
  AssessmentPreparationSnapshotRefV1Schema,
  AssessmentStartCommandV1Schema,
  AssessmentBasisReleaseSetRefV1Schema,
  AssessmentRunViewV1Schema,
  type AssessmentRunViewV1,
  AssessmentRunOutcomesV1Schema,
  type AssessmentRunOutcomesV1,
  type AssessmentPreparationSnapshotRefV1,
  ProjectRuleScoringProvenanceV1Schema,
  RetrievalMemberSourceV2Schema,
  WarningResponseRelationRefsV1Schema,
  type WarningResponseRelationRefsV1,
  type RetrievalMemberSourceV2,
  type RiskInputFactFieldV1,
  RiskDashboardReadSuccessV1Schema,
  RiskRecordReadSuccessV1Schema,
  RiskIdentificationRunReadSuccessV1Schema,
  type RiskIdentificationRunReadSuccessV1,
  type ContentArtifactRefV1,
  type ContractReferenceV1,
  type ProjectRuleScoringProvenanceV1,
  type RiskDashboardReadSuccessV1,
  type RiskRecordReadSuccessV1,
  type SpatialScopeRefV1,
  type EngineeringSpatialScopeNodeV1,
} from "@riskflow/contracts/ports";
import {
  PartialAssessmentSummaryV1Schema,
  RiskAssessmentRecordSchema,
  type RiskAssessmentRecord,
  type PartialAssessmentSummaryV1,
} from "@riskflow/contracts/records";
import { readEngineeringWorkspaceContext } from "./engineeringWorkspace.js";
import {
  EvidenceReferenceSchema,
  EvidenceReferenceV2Schema,
  PersistedEvidenceReferenceSchema,
  type PersistedEvidenceReference,
  ScoringRuleEvidenceLocatorV1Schema,
  type EvidenceReference,
  type EvidenceReferenceV2,
  type ScoringRuleEvidenceLocatorV1,
} from "@riskflow/contracts/common";
import {
  RuleFactReviewQueryV1Schema,
  RuleFactReviewResultV1Schema,
  RuleFactRevisionCommandV1Schema,
  RuleFactRevisionResultV1Schema,
  type RuleFactReviewResultV1,
  type RuleFactReviewTargetV1,
  type RuleFactRevisionCommandV1,
  type RuleFactRevisionResultV1,
  type RuleRuntimeFactOperationV1,
  type RuleRuntimeFactSourceV1,
} from "@riskflow/contracts/project-rules";

// ------------------------------------------------------------------ 解码工具

const drift = (): C09HttpError => clientError("TERMINAL_FAILURE");

const asRecord = (value: unknown): Record<string, unknown> => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw drift();
  return value as Record<string, unknown>;
};

const asArray = (value: unknown): unknown[] => {
  if (!Array.isArray(value)) throw drift();
  return value;
};

const asString = (value: unknown): string => {
  if (typeof value !== "string" || value.length === 0) throw drift();
  return value;
};

const asNumber = (value: unknown): number => {
  if (typeof value !== "number" || !Number.isFinite(value)) throw drift();
  return value;
};

const asBoolean = (value: unknown): boolean => {
  if (typeof value !== "boolean") throw drift();
  return value;
};

const asStringArray = (value: unknown): string[] => asArray(value).map(asString);

export interface VersionRef {
  readonly entityId: string;
  readonly versionId: string;
}

export interface KindRef {
  readonly kind: string;
  readonly reference: VersionRef;
}

const asVersionRef = (value: unknown): VersionRef => {
  const record = asRecord(value);
  return { entityId: asString(record.entityId), versionId: asString(record.versionId) };
};

const asKindRef = (value: unknown): KindRef => ({
  kind: asString(asRecord(value).kind),
  reference: asVersionRef(asRecord(value).reference),
});

/** 查询授权声明用的来源版本引用（C06 授权只接受 source-version 种类）。 */
const asSourceVersionRef = (ref: KindRef | VersionRef): unknown => ({
  kind: "source-version",
  reference: "reference" in ref ? ref.reference : ref,
});

// ------------------------------------------------------------------ 共享领域形状

export interface EvidenceReferenceView {
  readonly sourceSegmentId: string;
  readonly sourceVersionRef: VersionRef;
}

const asEvidenceReference = (value: unknown): EvidenceReferenceView => {
  const record = asRecord(value);
  const locator = asRecord(record.locator);
  return {
    sourceSegmentId: asString(locator.sourceSegmentId),
    sourceVersionRef: asVersionRef(record.sourceVersion),
  };
};

const asEvidenceList = (value: unknown): EvidenceReferenceView[] =>
  asArray(value).map(asEvidenceReference);

const asFrozenEvidence = (value: unknown): PersistedEvidenceReference[] =>
  asArray(value).map((item) => {
    const parsed = PersistedEvidenceReferenceSchema.safeParse(item);
    if (!parsed.success) throw drift();
    return parsed.data;
  });

export interface ApplicabilityView {
  readonly constructionMethod: string[];
  readonly stratumCondition: string[];
  readonly engineeringStage: string[];
}

/** 适用性元数据快照三维度：单值（规则集冻结口径），与条件数组（机理/规则）区分。 */
export interface ApplicabilityMetadataView {
  readonly constructionMethod: string;
  readonly stratumCondition: string;
  readonly engineeringStage: string;
}

const asApplicabilityMetadata = (value: unknown): ApplicabilityMetadataView => {
  const record = asRecord(value);
  return {
    constructionMethod: asString(record.constructionMethod),
    stratumCondition: asString(record.stratumCondition),
    engineeringStage: asString(record.engineeringStage),
  };
};

const asApplicability = (value: unknown): ApplicabilityView => {
  const record = asRecord(value);
  return {
    constructionMethod: asStringArray(record.constructionMethod),
    stratumCondition: asStringArray(record.stratumCondition),
    engineeringStage: asStringArray(record.engineeringStage),
  };
};

// ------------------------------------------------------------------ 工程上下文（context-read）

export interface SpatialScopeNodeView {
  readonly spatialScopeRef: KindRef;
  readonly parentSpatialScopeRef?: KindRef;
  readonly name: string;
  readonly worksiteLocation?: string;
  readonly processes?: EngineeringSpatialScopeNodeV1["processes"];
}

export interface EngineeringContextView {
  readonly projectId: string;
  readonly projectName?: string;
  readonly contextStatus: "preparing" | "active";
  readonly currentProjectRevisionRef?: KindRef;
  readonly applicabilityMetadata?: Record<string, unknown>;
  readonly missingApplicabilityDimensions: string[];
  readonly spatialScopes: SpatialScopeNodeView[];
}

export const readEngineeringContext = async (
  projectId: string,
  signal?: AbortSignal,
): Promise<EngineeringContextView> => {
  const result = await readEngineeringWorkspaceContext(projectId, {}, signal);
  return {
    projectId: result.projectId,
    contextStatus: result.project?.lifecycle === "active" ? "active" : "preparing",
    ...(result.project === null
      ? {}
      : {
          projectName: result.project.name,
          currentProjectRevisionRef: result.project.projectRevisionRef,
          applicabilityMetadata: result.project.applicabilityMetadata,
        }),
    missingApplicabilityDimensions: [...result.missingApplicabilityDimensions],
    spatialScopes: result.spatialScopes.map((scope) => ({
      spatialScopeRef: scope.spatialScopeRef,
      ...(scope.parentSpatialScopeRef === undefined
        ? {}
        : { parentSpatialScopeRef: scope.parentSpatialScopeRef }),
      name: scope.name,
      ...(scope.processes === undefined ? {} : { processes: scope.processes }),
      ...(scope.worksiteLocation === undefined ? {} : { worksiteLocation: scope.worksiteLocation }),
    })),
  };
};

// ------------------------------------------------------------------ 资料目录（source-catalog）

export type SourceParseStatus = "registered" | "processing" | "parsed" | "failed";
export type CleaningAvailability = "available" | "partial" | "unavailable";

export interface SourceCatalogItemView {
  readonly category?: string;
  readonly accessStatus?: string;
  readonly occurredAt?: string;
  readonly deliveryKind?: string;
  readonly spatialScopeRefs?: readonly KindRef[];
  readonly sourceVersionRef: KindRef;
  readonly sourceId: string;
  readonly sourceName?: string;
  readonly documentType?: string;
  readonly formedAt?: string;
  readonly sourceOrganization?: string;
  readonly externalVersion?: string;
  readonly parseStatus: SourceParseStatus;
  readonly cleaningAvailability?: CleaningAvailability;
  readonly cleaningExclusionCount?: number;
  readonly sourceSegmentSetRef?: KindRef;
}

export interface SourceCatalogPageView {
  readonly items: SourceCatalogItemView[];
  readonly totalCount: number;
  readonly nextCursor?: string;
}

export const listSourceCatalog = async (
  projectId: string,
  options: {
    readonly evidenceScopeRef?: KindRef;
    readonly cursor?: string;
    readonly documentType?: string;
    readonly sourceVersionRefs?: readonly KindRef[];
  } = {},
  signal?: AbortSignal,
): Promise<SourceCatalogPageView> => {
  const result = asRecord(
    await submitQuery({
      projectId,
      branch: "engineering-data.source-catalog",
      ...(options.sourceVersionRefs === undefined
        ? {}
        : { sourceVersionRefs: options.sourceVersionRefs }),
      payload: {
        ...(options.evidenceScopeRef ? { evidenceScopeRef: options.evidenceScopeRef } : {}),
        ...(options.cursor === undefined ? {} : { cursor: options.cursor }),
        pageSize: 50,
        ...(options.documentType === undefined ? {} : { documentType: options.documentType }),
      },
      ...(signal === undefined ? {} : { signal }),
    }),
  );
  if (result.kind !== "source-catalog") throw drift();
  const items = asArray(result.items).map(asRecord);
  if (items.length > 50) throw drift();
  const summaries = new Map<string, Record<string, unknown>>();
  if (items.length > 0 && !options.evidenceScopeRef) {
    const qualified = asRecord(
      await submitQuery({
        projectId,
        branch: "engineering-data.source-catalog",
        sourceVersionRefs: items.map((item) => asKindRef(item.sourceVersionRef)),
        payload: { pageSize: 50 },
        ...(signal === undefined ? {} : { signal }),
      }),
    );
    if (qualified.kind !== "source-catalog") throw drift();
    for (const item of asArray(qualified.items).map(asRecord)) {
      const ref = asKindRef(item.sourceVersionRef);
      summaries.set(JSON.stringify([ref.reference.entityId, ref.reference.versionId]), item);
    }
  }
  return {
    items: items.map((record) => {
      const ref = asKindRef(record.sourceVersionRef);
      const summary = summaries.get(
        JSON.stringify([ref.reference.entityId, ref.reference.versionId]),
      );
      return {
        sourceVersionRef: ref,
        sourceId: asString(record.sourceId),
        ...(record.category === undefined ? {} : { category: asString(record.category) }),
        ...(record.accessStatus === undefined
          ? {}
          : { accessStatus: asString(record.accessStatus) }),
        ...(record.occurredAt === undefined ? {} : { occurredAt: asString(record.occurredAt) }),
        ...(record.deliveryKind === undefined
          ? {}
          : { deliveryKind: asString(record.deliveryKind) }),
        ...(record.spatialScopeRefs === undefined
          ? {}
          : { spatialScopeRefs: asArray(record.spatialScopeRefs).map(asKindRef) }),
        ...(record.sourceName === undefined ? {} : { sourceName: asString(record.sourceName) }),
        ...(record.documentType === undefined
          ? {}
          : { documentType: asString(record.documentType) }),
        ...(record.formedAt === undefined ? {} : { formedAt: asString(record.formedAt) }),
        ...(record.sourceOrganization === undefined
          ? {}
          : { sourceOrganization: asString(record.sourceOrganization) }),
        ...(record.externalVersion === undefined
          ? {}
          : { externalVersion: asString(record.externalVersion) }),
        parseStatus: asString(record.parseStatus) as SourceParseStatus,
        ...(summary?.cleaningAvailability === undefined
          ? {}
          : {
              cleaningAvailability: asString(summary.cleaningAvailability) as CleaningAvailability,
            }),
        ...(summary?.cleaningExclusionCount === undefined
          ? {}
          : { cleaningExclusionCount: asNumber(summary.cleaningExclusionCount) }),
        ...(record.sourceSegmentSetRef === undefined
          ? {}
          : { sourceSegmentSetRef: asKindRef(record.sourceSegmentSetRef) }),
      };
    }),
    totalCount: asNumber(result.totalCount),
    ...(result.nextCursor === undefined ? {} : { nextCursor: asString(result.nextCursor) }),
  };
};

// ------------------------------------------------------------------ 监测目录（monitoring-catalog）

export interface MonitoringSeriesItemView {
  readonly monitoringSeriesRef: KindRef;
  readonly monitoringIndicator: string;
  readonly monitoringObject: string;
  readonly canonicalUnit: string;
  readonly spatialScopeRef: KindRef;
  readonly batchCount: number;
  readonly latestSnapshotRef?: KindRef;
}

export interface MonitoringSeriesPageView {
  readonly items: MonitoringSeriesItemView[];
  readonly totalCount: number;
  readonly nextCursor?: string;
}

export interface MonitoringBatchView {
  readonly monitoringBatchRef: KindRef;
  readonly relation: "original" | "correction" | "supplement";
  readonly window: { readonly from: string; readonly to: string };
  readonly sampleCount: number;
  readonly occurredAt: string;
}

export interface MonitoringSnapshotEntryView {
  readonly monitoringSnapshotRef: KindRef;
  readonly cutoff: string;
  readonly availability: CleaningAvailability;
  readonly coverageRatio: number;
  readonly evidenceSourceVersionRefs: KindRef[];
}

export interface MonitoringSeriesDetailView {
  readonly monitoringSeriesRef: KindRef;
  /** 精确版本的登记元数据：详情直接按所给序列版本读取，不依赖目录首页或窄解析。 */
  readonly monitoringObject: string;
  readonly monitoringIndicator: string;
  readonly canonicalUnit: string;
  readonly batches: MonitoringBatchView[];
  readonly snapshots: MonitoringSnapshotEntryView[];
  readonly nextCursor?: string;
}

export const listMonitoringSeries = async (
  projectId: string,
  options: { readonly unit?: EvaluationUnitRefV1 | undefined; readonly cursor?: string } = {},
  signal?: AbortSignal,
): Promise<MonitoringSeriesPageView> => {
  const result = asRecord(
    await submitQuery({
      projectId,
      branch: "engineering-data.monitoring-catalog",
      ...(options.unit ? { unit: options.unit } : {}),
      payload: {
        pageSize: 50,
        ...(options.cursor === undefined ? {} : { cursor: options.cursor }),
      },
      ...(signal === undefined ? {} : { signal }),
    }),
  );
  if (result.kind !== "monitoring-series-list") throw drift();
  return {
    items: asArray(result.items).map((item) => {
      const record = asRecord(item);
      return {
        monitoringSeriesRef: asKindRef(record.monitoringSeriesRef),
        monitoringIndicator: asString(record.monitoringIndicator),
        monitoringObject: asString(record.monitoringObject),
        canonicalUnit: asString(record.canonicalUnit),
        spatialScopeRef: asKindRef(record.spatialScopeRef),
        batchCount: asNumber(record.batchCount),
        ...(record.latestSnapshotRef === undefined
          ? {}
          : { latestSnapshotRef: asKindRef(record.latestSnapshotRef) }),
      };
    }),
    totalCount: asNumber(result.totalCount),
    ...(result.nextCursor === undefined ? {} : { nextCursor: asString(result.nextCursor) }),
  };
};

export const readMonitoringSeriesDetail = async (
  projectId: string,
  monitoringSeriesRef: KindRef,
  signal?: AbortSignal,
  options: { readonly cursor?: string } = {},
): Promise<MonitoringSeriesDetailView> => {
  const result = asRecord(
    await submitQuery({
      projectId,
      branch: "engineering-data.monitoring-catalog",
      payload: {
        monitoringSeriesRef,
        pageSize: 50,
        ...(options.cursor === undefined ? {} : { cursor: options.cursor }),
      },
      ...(signal === undefined ? {} : { signal }),
    }),
  );
  if (result.kind !== "monitoring-series-detail") throw drift();
  return {
    monitoringSeriesRef: asKindRef(result.monitoringSeriesRef),
    monitoringObject: asString(result.monitoringObject),
    monitoringIndicator: asString(result.monitoringIndicator),
    canonicalUnit: asString(result.canonicalUnit),
    batches: asArray(result.batches).map((batch) => {
      const record = asRecord(batch);
      const window = asRecord(record.window);
      return {
        monitoringBatchRef: asKindRef(record.monitoringBatchRef),
        relation: asString(record.relation) as MonitoringBatchView["relation"],
        window: { from: asString(window.from), to: asString(window.to) },
        sampleCount: asNumber(record.sampleCount),
        occurredAt: asString(record.occurredAt),
      };
    }),
    snapshots: asArray(result.snapshots).map((snapshot) => {
      const record = asRecord(snapshot);
      return {
        monitoringSnapshotRef: asKindRef(record.monitoringSnapshotRef),
        cutoff: asString(record.cutoff),
        availability: asString(record.availability) as CleaningAvailability,
        coverageRatio: asNumber(record.coverageRatio),
        evidenceSourceVersionRefs: asArray(record.evidenceSourceVersionRefs).map(asKindRef),
      };
    }),
    ...(result.nextCursor === undefined ? {} : { nextCursor: asString(result.nextCursor) }),
  };
};

// ------------------------------------------------------------------ 既有登记查询 + 结果再读取（read-result）

export interface QueryResultRefView {
  readonly kind: "query-result";
  readonly reference: VersionRef;
}

const asQueryResultRef = (value: unknown): QueryResultRefView => {
  const ref = asKindRef(value);
  if (ref.kind !== "query-result") throw drift();
  return { kind: "query-result", reference: ref.reference };
};

/** 既有登记查询：提交后只回引用，正文经 engineering-data.read-result 再读取。 */
const registerEngineeringQuery = async (
  projectId: string,
  branch:
    | "engineering-data.source-segments"
    | "engineering-data.monitoring-snapshot-query"
    | "engineering-data.evidence-access",
  payload: Record<string, unknown>,
  sourceVersionRefs: readonly (KindRef | VersionRef)[],
  signal?: AbortSignal,
): Promise<QueryResultRefView> => {
  const result = asRecord(
    await submitQuery({
      projectId,
      branch,
      payload,
      sourceVersionRefs: sourceVersionRefs.map(asSourceVersionRef),
      ...(signal === undefined ? {} : { signal }),
    }),
  );
  return asQueryResultRef(result.queryResultRef);
};

const readEngineeringResult = async (
  projectId: string,
  queryResultRef: QueryResultRefView,
  queryType: "source-segments" | "evidence-access" | "monitoring-snapshot",
  signal?: AbortSignal,
): Promise<Record<string, unknown>> => {
  const page = asRecord(
    await submitQuery({
      projectId,
      branch: "projection.result-read",
      payload: { queryResultRef, limit: 100 },
      ...(signal === undefined ? {} : { signal }),
    }),
  );
  if (page.kind !== "page" || page.queryType !== queryType) throw drift();
  const item = asArray(page.items)
    .map(asRecord)
    .find((candidate) => candidate.kind === queryType);
  if (!item) throw drift();
  return item;
};

export interface SourceSegmentView {
  readonly spatialScopeRefs?: readonly KindRef[];
  readonly sourceSegmentId: string;
  readonly chapterId: string;
  readonly segmentId: string;
  readonly kind: "chapter" | "table" | "monitoring-window";
  readonly headingPath: string[];
  readonly pageNumber?: number;
}

export interface SourceSegmentSetView {
  readonly sourceSegmentSetRef: KindRef;
  readonly sourceVersionRef: KindRef;
  readonly sourceId: string;
  readonly segments: SourceSegmentView[];
  readonly recordedAt: string;
  readonly sourceAccessGrantRef: KindRef;
}

const asLocatorHeadingPath = (value: unknown): string[] => {
  const record = asRecord(value);
  if (record.kind === "document") return asStringArray(record.headingPath);
  if (record.kind === "table") return [asString(record.sheet), asString(record.table)];
  if (record.kind === "record") return [asString(record.dataset), asString(record.stableRecordKey)];
  if (record.kind === "time-window") {
    const window = asRecord(value);
    return [`${asString(window.from)} ~ ${asString(window.to)}`];
  }
  throw drift();
};

const asSegment = (value: unknown): SourceSegmentView => {
  const record = asRecord(value);
  return {
    ...(record.spatialScopeRefs === undefined
      ? {}
      : { spatialScopeRefs: asArray(record.spatialScopeRefs).map(asKindRef) }),
    sourceSegmentId: asString(record.sourceSegmentId),
    chapterId: asString(record.chapterId),
    segmentId: asString(record.segmentId),
    kind: asString(record.kind) as SourceSegmentView["kind"],
    headingPath: asLocatorHeadingPath(record.locator),
    ...(asRecord(record.locator).kind === "document" &&
    typeof asRecord(record.locator).pageNumber === "number"
      ? { pageNumber: asRecord(record.locator).pageNumber as number }
      : {}),
  };
};

/** 资料段集读取：登记 source-segments 查询后经 read-result 取回段结构定位（无段正文）。 */
export const readSourceSegments = async (
  projectId: string,
  sourceSegmentSetRef: KindRef,
  sourceVersionRef: KindRef,
  signal?: AbortSignal,
): Promise<SourceSegmentSetView> => {
  const queryResultRef = await registerEngineeringQuery(
    projectId,
    "engineering-data.source-segments",
    { sourceSegmentSetRef },
    [sourceVersionRef],
    signal,
  );
  const result = await readEngineeringResult(projectId, queryResultRef, "source-segments", signal);
  const segmentSet = asRecord(result.segmentSet);
  return {
    sourceSegmentSetRef: asKindRef(segmentSet.sourceSegmentSetRef),
    sourceVersionRef: asKindRef(segmentSet.sourceVersionRef),
    sourceId: asString(segmentSet.sourceId),
    segments: asArray(segmentSet.segments).map(asSegment),
    recordedAt: asString(segmentSet.recordedAt),
    sourceAccessGrantRef: asKindRef(result.sourceAccessGrantRef),
  };
};

export interface EvidenceAccessItemView {
  readonly evidenceReference: EvidenceReferenceView;
  readonly sourceVersionRef: KindRef;
  readonly sourceSegmentSetRef: KindRef;
  readonly sourceAccessGrantRef: KindRef;
  readonly segment: SourceSegmentView;
}

/** 证据定位读取：登记 evidence-access 查询后经 read-result 取回定位项（不含段正文原文）。 */
export const readEvidenceAccess = async (
  projectId: string,
  evidenceReferences: readonly { sourceSegmentId: string; sourceVersionRef: VersionRef }[],
  signal?: AbortSignal,
): Promise<EvidenceAccessItemView[]> => {
  const queryResultRef = await registerEngineeringQuery(
    projectId,
    "engineering-data.evidence-access",
    {
      evidenceReferences: evidenceReferences.map((reference) => ({
        locator: { sourceSegmentId: reference.sourceSegmentId },
        sourceVersion: reference.sourceVersionRef,
      })),
      purposeCode: "demo-evidence-drawer",
    },
    evidenceReferences.map((reference) => reference.sourceVersionRef),
    signal,
  );
  const result = await readEngineeringResult(projectId, queryResultRef, "evidence-access", signal);
  return asArray(result.items).map((item) => {
    const record = asRecord(item);
    return {
      evidenceReference: asEvidenceReference(record.evidenceReference),
      sourceVersionRef: asKindRef(record.sourceVersionRef),
      sourceSegmentSetRef: asKindRef(record.sourceSegmentSetRef),
      sourceAccessGrantRef: asKindRef(record.sourceAccessGrantRef),
      segment: asSegment(record.segment),
    };
  });
};

export interface MonitoringFeatureView {
  readonly featureType: string;
  readonly value?: number;
  readonly unit?: string;
  readonly status: "available" | "unavailable";
  readonly reasonCode?: string;
}

export interface MonitoringAlignedPointView {
  readonly sampledAt: string;
  readonly value: number | null;
  readonly unit: string;
  readonly status: "available" | "interpolated" | "missing";
}

export interface MonitoringSnapshotView {
  readonly monitoringSnapshotRef: KindRef;
  readonly monitoringSeriesRef: KindRef;
  readonly cutoff: string;
  readonly recordedAt: string;
  readonly window: { readonly from: string; readonly to: string };
  readonly availability: CleaningAvailability;
  readonly coverageRatio: number;
  readonly availabilityReasons: string[];
  readonly alignedPoints: MonitoringAlignedPointView[];
  readonly features: {
    readonly shortTermSlope: MonitoringFeatureView;
    readonly acceleration: MonitoringFeatureView;
    readonly dominantFrequency: MonitoringFeatureView;
    readonly anomalyScore: MonitoringFeatureView;
  };
  readonly monitoringBatchRefs: KindRef[];
  readonly evidenceReferences: PersistedEvidenceReference[];
}

const asFeature = (value: unknown): MonitoringFeatureView => {
  const record = asRecord(value);
  return {
    featureType: asString(record.featureType),
    ...(record.value === undefined ? {} : { value: asNumber(record.value) }),
    ...(record.unit === undefined ? {} : { unit: asString(record.unit) }),
    status: asString(record.status) as MonitoringFeatureView["status"],
    ...(record.reasonCode === undefined ? {} : { reasonCode: asString(record.reasonCode) }),
  };
};

/** 监测快照读取：登记 monitoring-snapshot 查询后经 read-result 取回冻结快照载荷。 */
export const readMonitoringSnapshot = async (
  projectId: string,
  monitoringSnapshotRef: KindRef,
  sourceVersionRefs: readonly KindRef[],
  signal?: AbortSignal,
): Promise<MonitoringSnapshotView> => {
  const queryResultRef = await registerEngineeringQuery(
    projectId,
    "engineering-data.monitoring-snapshot-query",
    { monitoringSnapshotRef },
    sourceVersionRefs,
    signal,
  );
  const result = await readEngineeringResult(
    projectId,
    queryResultRef,
    "monitoring-snapshot",
    signal,
  );
  const snapshot = asRecord(result.snapshot);
  const window = asRecord(snapshot.window);
  const features = asRecord(snapshot.features);
  return {
    monitoringSnapshotRef: asKindRef(snapshot.monitoringSnapshotRef),
    monitoringSeriesRef: asKindRef(snapshot.monitoringSeriesRef),
    cutoff: asString(snapshot.cutoff),
    recordedAt: asString(snapshot.recordedAt),
    window: { from: asString(window.from), to: asString(window.to) },
    availability: asString(snapshot.availability) as CleaningAvailability,
    coverageRatio: asNumber(snapshot.coverageRatio),
    availabilityReasons: asStringArray(snapshot.availabilityReasons),
    alignedPoints: asArray(snapshot.alignedPoints).map((point) => {
      const record = asRecord(point);
      return {
        sampledAt: asString(record.sampledAt),
        value: record.value === null ? null : asNumber(record.value),
        unit: asString(record.unit),
        status: asString(record.status) as MonitoringAlignedPointView["status"],
      };
    }),
    features: {
      shortTermSlope: asFeature(features.shortTermSlope),
      acceleration: asFeature(features.acceleration),
      dominantFrequency: asFeature(features.dominantFrequency),
      anomalyScore: asFeature(features.anomalyScore),
    },
    monitoringBatchRefs: asArray(snapshot.monitoringBatchRefs).map(asKindRef),
    evidenceReferences: asFrozenEvidence(snapshot.evidenceReferences),
  };
};

// ------------------------------------------------------------------ 知识治理（governance-read）

export type KnowledgeDefinitionType =
  | "process-model"
  | "risk-mechanism"
  | "standard-library"
  | "case-library"
  | "structured-scoring-rule"
  | "applicable-rule-set"
  | "risk-matrix"
  | "measure-library"
  | string;

export type GovernanceLifecycleStatus = "draft" | "in-review" | "published" | "deactivated";

export interface GovernanceListItemView {
  readonly summary?: string;
  readonly definitionRef: KindRef;
  readonly definitionType: string;
  readonly lifecycleStatus: GovernanceLifecycleStatus;
  readonly currentRevisionRef?: KindRef;
  readonly currentReleaseRef?: KindRef;
  readonly updatedAt: string;
}

export interface GovernanceListPageView {
  readonly items: GovernanceListItemView[];
  readonly totalCount: number;
  readonly nextCursor?: string;
}

export const listKnowledgeDefinitions = async (
  projectId: string,
  options: {
    readonly definitionType: string;
    readonly lifecycleStatus?: GovernanceLifecycleStatus;
    readonly keyword?: string;
    readonly cursor?: string;
  },
  signal?: AbortSignal,
): Promise<GovernanceListPageView> => {
  const result = asRecord(
    await submitQuery({
      projectId,
      branch: "knowledge-modeling.governance-read",
      payload: {
        operation: "list-definitions",
        definitionType: options.definitionType,
        ...(options.lifecycleStatus === undefined
          ? {}
          : { lifecycleStatus: options.lifecycleStatus }),
        ...(options.keyword === undefined ? {} : { keyword: options.keyword }),
        ...(options.cursor === undefined ? {} : { cursor: options.cursor }),
        pageSize: 50,
      },
      ...(signal === undefined ? {} : { signal }),
    }),
  );
  if (result.kind !== "list-definitions") throw drift();
  return {
    items: asArray(result.items).map((item) => {
      const record = asRecord(item);
      return {
        definitionRef: asKindRef(record.definitionRef),
        definitionType: asString(record.definitionType),
        ...(record.summary === undefined ? {} : { summary: asString(record.summary) }),
        lifecycleStatus: asString(record.lifecycleStatus) as GovernanceLifecycleStatus,
        ...(record.currentRevisionRef === undefined
          ? {}
          : { currentRevisionRef: asKindRef(record.currentRevisionRef) }),
        ...(record.currentReleaseRef === undefined
          ? {}
          : { currentReleaseRef: asKindRef(record.currentReleaseRef) }),
        updatedAt: asString(record.updatedAt),
      };
    }),
    totalCount: asNumber(result.totalCount),
    ...(result.nextCursor === undefined ? {} : { nextCursor: asString(result.nextCursor) }),
  };
};

/** 治理正文按定义类型解码为类型化白名单（只取页面所需契约字段）。 */
export interface ProcessModelNodeView {
  readonly nodeId: string;
  readonly processKind: string;
  readonly inputs: string[];
  readonly outputs: string[];
  readonly equipmentRefs: string[];
  readonly structuralComponentRefs: string[];
  readonly stateParameters: string[];
  readonly monitoringIndicators: string[];
  readonly evidence: EvidenceReferenceView[];
}

export interface ProcessModelEdgeView {
  readonly edgeId: string;
  readonly fromNodeId: string;
  readonly toNodeId: string;
  readonly relationType: string;
  readonly evidence: EvidenceReferenceView[];
}

export interface MechanismView {
  readonly mechanismId: string;
  readonly mechanismType: string;
  readonly nodeIds: string[];
  readonly stateParameters: string[];
  readonly monitoringIndicators: string[];
  readonly applicability: ApplicabilityView;
  readonly preconditions: string[];
  readonly triggeringFactors: string[];
  readonly evolutionPath: string[];
  readonly consequences: string[];
  readonly evidence: EvidenceReferenceView[];
}

export interface ScoringThresholdView {
  readonly thresholdId: string;
  readonly score: number;
  readonly operator: string;
  readonly value: string | number | boolean;
  readonly upperValue?: number;
}

export interface GradeIntervalView {
  readonly grade: string;
  readonly lowerBound?: number;
  readonly upperBound?: number;
}

export interface ScoringRuleView {
  readonly ruleId: string;
  readonly indicatorItem: string;
  readonly applicability: ApplicabilityView;
  /** 规则精确版本：完整实体与版本，不压成版本号字符串。 */
  readonly ruleVersion: VersionRef;
  readonly reviewStatus: string;
  /** 评分阈值、分级区间、例外与证据定位是规则的正式字段，不省略。 */
  readonly scoringThresholds: ScoringThresholdView[];
  readonly gradeIntervals: GradeIntervalView[];
  readonly exceptionClauses: string[];
  readonly evidenceLocator: ScoringRuleEvidenceLocatorV1;
}

export type ScoringRuleBindingView =
  | ProjectRuleScoringProvenanceV1
  | {
      readonly sourceVersionRef: VersionRef;
      readonly evidenceReferences: EvidenceReferenceView[];
    };

export interface ScoringRuleMemberView {
  readonly rule: ScoringRuleView;
  readonly indicatorName?: string;
  readonly binding: ScoringRuleBindingView;
}

export interface RuleSetMemberView {
  readonly ruleId: string;
  readonly ruleVersion: VersionRef;
  readonly releaseRef?: KindRef;
  readonly revisionRef?: KindRef;
}

export interface RuleSetDecisionView {
  readonly ruleId: string;
  readonly ruleVersion: VersionRef;
  readonly decision: string;
  readonly reasonCode: string;
  readonly matchedDimensions: string[];
}

export interface MatrixBandView {
  readonly bandId: string;
  readonly lower: string;
  readonly upper: string;
}

export interface RiskMatrixView {
  readonly matrixId: string;
  readonly matrixVersion: string;
  readonly possibilityBands: MatrixBandView[];
  readonly consequenceBands: MatrixBandView[];
  readonly riskLevels: { readonly levelId: string; readonly ordinal: number }[];
  readonly cells: {
    readonly possibilityBandId: string;
    readonly consequenceBandId: string;
    readonly riskLevelId: string;
  }[];
}

export interface MeasureView {
  readonly measureId: string;
  readonly riskEventCategory: string;
  readonly applicabilityConditions: { readonly dimension: string; readonly values: string[] }[];
  readonly triggerTypes: string[];
  readonly steps: { readonly stepOrdinal: number; readonly instruction: string }[];
  readonly resourceRequirements: string[];
  readonly targetIndicatorIds: string[];
  readonly evidenceRequirements: string[];
  readonly contraindications: string[];
}

export interface StandardLibraryEntryView {
  readonly entryId: string;
  readonly level: string;
  readonly standardIdentity: string;
  readonly standardVersion: string;
  readonly clauseRefs: string[];
  readonly retrievalText?: string;
  readonly applicability: ApplicabilityView;
  readonly evidence: EvidenceReferenceView[];
}

export interface CaseLibraryEntryView {
  readonly entryId: string;
  readonly constructionMethod: string;
  readonly engineeringConditions: string[];
  readonly process: string[];
  readonly events: string[];
  readonly outcomes: string[];
  readonly treatments: string[];
  readonly applicability: ApplicabilityView;
  readonly evidence: EvidenceReferenceView[];
}

export interface IndicatorView {
  readonly indicatorId: string;
  readonly name?: string;
  readonly indicatorType: string;
  readonly group: string;
  readonly applicabilityConditions: { readonly dimension: string; readonly values: string[] }[];
  /** 量化区间引用保留领域身份：实体与版本，不换成名称或当前版本。 */
  readonly quantizationIntervalRef: VersionRef;
  readonly valueKind: string;
  readonly canonicalUnit?: string;
}

export interface FieldMappingOriginView {
  readonly kind: string;
  readonly documentType?: string;
  readonly fieldPath?: string[];
  readonly monitoringIndicator?: string;
  readonly parameterCode?: string;
  readonly metric?: string;
}

export interface FieldMappingConversionView {
  readonly kind: string;
  readonly scale?: number;
  readonly offset?: number;
}

export interface FieldMappingView {
  readonly mappingId: string;
  readonly targetIndicatorId: string;
  readonly origin: FieldMappingOriginView;
  readonly sourceUnit: string;
  readonly targetUnit: string;
  readonly conversion: FieldMappingConversionView;
}

export interface WeightEntryView {
  readonly indicatorId: string;
  readonly basisPoints: number;
}

export interface WeightSetView {
  readonly weightSetId: string;
  readonly weightSetVersion: string;
  readonly sourceRef: VersionRef;
  readonly possibilityWeights: WeightEntryView[];
  readonly consequenceWeights: WeightEntryView[];
}

export interface AxisScoringStrategyView {
  readonly kind: string;
  readonly weightSetRef?: VersionRef;
  readonly rounding?: { readonly mode: string; readonly decimalScale: number };
}

export interface ScoringStrategyView {
  readonly possibility: AxisScoringStrategyView;
  readonly consequence: AxisScoringStrategyView;
}

export interface RiskAcceptanceThresholdView {
  readonly thresholdId: string;
  readonly applicabilityConditions: { readonly dimension: string; readonly values: string[] }[];
  readonly maximumAcceptedLevelId: string;
}

export interface MonitoringComparisonView {
  readonly operator: string;
  readonly boundary?: string;
  readonly lower?: string;
  readonly upper?: string;
}

export interface MonitoringWarningThresholdView {
  readonly thresholdId: string;
  readonly monitoringIndicator: string;
  readonly parameterCode: string;
  readonly metric: string;
  readonly unit: string;
  readonly comparison: MonitoringComparisonView;
  readonly warningLevelId: string;
}

export interface JointTriggerRuleView {
  readonly ruleId: string;
  readonly applicabilityConditions: { readonly dimension: string; readonly values: string[] }[];
  readonly monitoringThresholdIds: string[];
  readonly operator: string;
  readonly count?: number;
}

/** 指标量化配置的通用头部：原包所属工程修订与配置兼容集合身份。 */
export interface ConfigurationHeaderView {
  readonly projectRevisionRef: KindRef;
  readonly configurationSetRef: VersionRef;
}

export type GovernanceBodyView =
  | {
      readonly definitionType: "process-model";
      readonly nodes: ProcessModelNodeView[];
      readonly dependencyEdges: ProcessModelEdgeView[];
    }
  | {
      readonly definitionType: "risk-mechanism";
      readonly processModelReleaseRef: KindRef;
      readonly mechanisms: MechanismView[];
    }
  | {
      readonly definitionType: "structured-scoring-rule";
      readonly members: ScoringRuleMemberView[];
    }
  | {
      readonly definitionType: "applicable-rule-set";
      readonly applicabilitySnapshotRef: KindRef;
      readonly applicability: ApplicabilityMetadataView;
      readonly requiredAt: string;
      readonly includedMembers: RuleSetMemberView[];
      readonly decisions: RuleSetDecisionView[];
    }
  | { readonly definitionType: "risk-matrix"; readonly matrix: RiskMatrixView }
  | { readonly definitionType: "measure-library"; readonly measures: MeasureView[] }
  | {
      readonly definitionType: "standard-library";
      readonly entries: StandardLibraryEntryView[];
    }
  | {
      readonly definitionType: "case-library";
      readonly entries: CaseLibraryEntryView[];
    }
  | {
      readonly definitionType: "indicator-system";
      readonly header: ConfigurationHeaderView;
      readonly indicators: IndicatorView[];
    }
  | {
      readonly definitionType: "indicator-field-mapping";
      readonly header: ConfigurationHeaderView;
      readonly mappings: FieldMappingView[];
    }
  | {
      readonly definitionType: "weight-set";
      readonly header: ConfigurationHeaderView;
      readonly weightSet: WeightSetView;
    }
  | {
      readonly definitionType: "scoring-strategy";
      readonly header: ConfigurationHeaderView;
      readonly strategy: ScoringStrategyView;
    }
  | {
      readonly definitionType: "risk-acceptance-threshold";
      readonly header: ConfigurationHeaderView;
      readonly riskMatrixRef: VersionRef;
      readonly thresholds: RiskAcceptanceThresholdView[];
    }
  | {
      readonly definitionType: "monitoring-warning-threshold";
      readonly header: ConfigurationHeaderView;
      readonly riskMatrixRef: VersionRef;
      readonly thresholds: MonitoringWarningThresholdView[];
    }
  | {
      readonly definitionType: "joint-trigger-policy";
      readonly header: ConfigurationHeaderView;
      readonly rules: JointTriggerRuleView[];
    }
  | Extract<
      KnowledgeGovernanceReadBodyV1,
      { definitionType: "forecast-policy" | "deviation-policy" }
    >;

const asNodeView = (value: unknown): ProcessModelNodeView => {
  const record = asRecord(value);
  return {
    nodeId: asString(record.nodeId),
    processKind: asString(record.processKind),
    inputs: asStringArray(record.inputs),
    outputs: asStringArray(record.outputs),
    equipmentRefs: asStringArray(record.equipmentRefs),
    structuralComponentRefs: asStringArray(record.structuralComponentRefs),
    stateParameters: asStringArray(record.stateParameters),
    monitoringIndicators: asStringArray(record.monitoringIndicators),
    evidence: asEvidenceList(record.evidence),
  };
};

const asEdgeView = (value: unknown): ProcessModelEdgeView => {
  const record = asRecord(value);
  return {
    edgeId: asString(record.edgeId),
    fromNodeId: asString(record.fromNodeId),
    toNodeId: asString(record.toNodeId),
    relationType: asString(record.relationType),
    evidence: asEvidenceList(record.evidence),
  };
};

const asMechanismView = (value: unknown): MechanismView => {
  const record = asRecord(value);
  return {
    mechanismId: asString(record.mechanismId),
    mechanismType: asString(record.mechanismType),
    nodeIds: asStringArray(record.nodeIds),
    stateParameters: asStringArray(record.stateParameters),
    monitoringIndicators: asStringArray(record.monitoringIndicators),
    applicability: asApplicability(record.applicability),
    preconditions: asStringArray(record.preconditions),
    triggeringFactors: asStringArray(record.triggeringFactors),
    evolutionPath: asStringArray(record.evolutionPath),
    consequences: asStringArray(record.consequences),
    evidence: asEvidenceList(record.evidence),
  };
};

const asScalar = (value: unknown): string | number | boolean => {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return asNumber(value);
  return asString(value);
};

export const thresholdText = (tier: ScoringThresholdView, unit = ""): string => {
  const signs: Record<string, string> = { lte: "≤", lt: "<", gte: "≥", gt: ">", eq: "=" };
  const range =
    tier.upperValue === undefined ? String(tier.value) : `${tier.value}～${tier.upperValue}`;
  return `${signs[tier.operator] ?? "介于"} ${range}${unit}`;
};

export const asScoringThreshold = (value: unknown): ScoringThresholdView => {
  const record = asRecord(value);
  return {
    thresholdId: asString(record.thresholdId),
    score: asNumber(record.score),
    operator: asString(record.operator),
    value: asScalar(record.value),
    ...(record.upperValue === undefined ? {} : { upperValue: asNumber(record.upperValue) }),
  };
};

const asGradeInterval = (value: unknown): GradeIntervalView => {
  const record = asRecord(value);
  return {
    grade: asString(record.grade),
    ...(record.lowerBound === undefined ? {} : { lowerBound: asNumber(record.lowerBound) }),
    ...(record.upperBound === undefined ? {} : { upperBound: asNumber(record.upperBound) }),
  };
};

const asScoringRuleEvidenceLocator = (value: unknown): ScoringRuleEvidenceLocatorV1 => {
  const parsed = ScoringRuleEvidenceLocatorV1Schema.safeParse(value);
  if (!parsed.success) throw drift();
  return parsed.data;
};

const asScoringRuleBinding = (value: unknown): ScoringRuleBindingView => {
  const record = asRecord(value);
  if (record.kind === "project-rule-compilation") {
    const parsed = ProjectRuleScoringProvenanceV1Schema.safeParse(record);
    if (!parsed.success) throw drift();
    return parsed.data;
  }
  return {
    sourceVersionRef: asVersionRef(asRecord(record.sourceVersionRef).reference),
    evidenceReferences: asEvidenceList(record.evidenceReferences),
  };
};

const asScoringRuleMember = (value: unknown): ScoringRuleMemberView => {
  const record = asRecord(value);
  const rule = asRecord(record.rule);
  return {
    ...(record.indicatorName === undefined
      ? {}
      : { indicatorName: asString(record.indicatorName) }),
    rule: {
      ruleId: asString(rule.ruleId),
      indicatorItem: asString(rule.indicatorItem),
      applicability: asApplicability(rule.applicabilityConditions),
      ruleVersion: asVersionRef(rule.ruleVersion),
      reviewStatus: asString(rule.reviewStatus),
      scoringThresholds: asArray(rule.scoringThresholds).map(asScoringThreshold),
      gradeIntervals: asArray(rule.gradeIntervals).map(asGradeInterval),
      exceptionClauses: asStringArray(rule.exceptionClauses),
      evidenceLocator: asScoringRuleEvidenceLocator(rule.evidenceLocator),
    },
    binding: asScoringRuleBinding(record.binding),
  };
};

const asRuleSetMember = (value: unknown): RuleSetMemberView => {
  const record = asRecord(value);
  return {
    ruleId: asString(record.ruleId),
    ruleVersion: asVersionRef(record.ruleVersion),
    ...(record.releaseRef === undefined ? {} : { releaseRef: asKindRef(record.releaseRef) }),
    ...(record.revisionRef === undefined ? {} : { revisionRef: asKindRef(record.revisionRef) }),
  };
};

const asRuleSetDecision = (value: unknown): RuleSetDecisionView => {
  const record = asRecord(value);
  return {
    ruleId: asString(record.ruleId),
    ruleVersion: asVersionRef(record.ruleVersion),
    decision: asString(record.decision),
    reasonCode: asString(record.reasonCode),
    matchedDimensions: asStringArray(record.matchedDimensions),
  };
};

const asBand = (value: unknown): MatrixBandView => {
  const record = asRecord(value);
  return {
    bandId: asString(record.bandId),
    lower: asString(record.lower),
    upper: asString(record.upper),
  };
};

const asMeasureView = (value: unknown): MeasureView => {
  const record = asRecord(value);
  return {
    measureId: asString(record.measureId),
    riskEventCategory: asString(record.riskEventCategory),
    applicabilityConditions: asArray(record.applicabilityConditions).map((condition) => {
      const entry = asRecord(condition);
      return { dimension: asString(entry.dimension), values: asStringArray(entry.values) };
    }),
    triggerTypes: asStringArray(record.triggerTypes),
    steps: asArray(record.steps).map((step) => {
      const entry = asRecord(step);
      return { stepOrdinal: asNumber(entry.stepOrdinal), instruction: asString(entry.instruction) };
    }),
    resourceRequirements: asStringArray(record.resourceRequirements),
    targetIndicatorIds: asStringArray(record.targetIndicatorIds),
    evidenceRequirements: asStringArray(record.evidenceRequirements),
    contraindications: asStringArray(record.contraindications),
  };
};

const asStandardLibraryEntry = (value: unknown): StandardLibraryEntryView => {
  const record = asRecord(value);
  return {
    entryId: asString(record.entryId),
    level: asString(record.level),
    standardIdentity: asString(record.standardIdentity),
    standardVersion: asString(record.standardVersion),
    clauseRefs: asStringArray(record.clauseRefs),
    ...(record.retrievalText === undefined
      ? {}
      : { retrievalText: asString(record.retrievalText) }),
    applicability: asApplicability(record.applicability),
    evidence: asEvidenceList(record.evidence),
  };
};

const asCaseLibraryEntry = (value: unknown): CaseLibraryEntryView => {
  const record = asRecord(value);
  return {
    entryId: asString(record.entryId),
    constructionMethod: asString(record.constructionMethod),
    engineeringConditions: asStringArray(record.engineeringConditions),
    process: asStringArray(record.process),
    events: asStringArray(record.events),
    outcomes: asStringArray(record.outcomes),
    treatments: asStringArray(record.treatments),
    applicability: asApplicability(record.applicability),
    evidence: asEvidenceList(record.evidence),
  };
};

const asConditionList = (value: unknown): { dimension: string; values: string[] }[] =>
  asArray(value).map((condition) => {
    const entry = asRecord(condition);
    return { dimension: asString(entry.dimension), values: asStringArray(entry.values) };
  });

const asIndicator = (value: unknown): IndicatorView => {
  const record = asRecord(value);
  return {
    indicatorId: asString(record.indicatorId),
    ...(record.name === undefined ? {} : { name: asString(record.name) }),
    indicatorType: asString(record.indicatorType),
    group: asString(record.group),
    applicabilityConditions: asConditionList(record.applicabilityConditions),
    quantizationIntervalRef: asVersionRef(record.quantizationIntervalRef),
    valueKind: asString(record.valueKind),
    ...(record.canonicalUnit === undefined
      ? {}
      : { canonicalUnit: asString(record.canonicalUnit) }),
  };
};

const asFieldMappingOrigin = (value: unknown): FieldMappingOriginView => {
  const record = asRecord(value);
  const kind = asString(record.kind);
  return {
    kind,
    ...(record.documentType === undefined ? {} : { documentType: asString(record.documentType) }),
    ...(record.fieldPath === undefined ? {} : { fieldPath: asStringArray(record.fieldPath) }),
    ...(record.monitoringIndicator === undefined
      ? {}
      : { monitoringIndicator: asString(record.monitoringIndicator) }),
    ...(record.parameterCode === undefined
      ? {}
      : { parameterCode: asString(record.parameterCode) }),
    ...(record.metric === undefined ? {} : { metric: asString(record.metric) }),
  };
};

const asFieldMappingConversion = (value: unknown): FieldMappingConversionView => {
  const record = asRecord(value);
  return {
    kind: asString(record.kind),
    ...(record.scale === undefined ? {} : { scale: asNumber(record.scale) }),
    ...(record.offset === undefined ? {} : { offset: asNumber(record.offset) }),
  };
};

const asFieldMapping = (value: unknown): FieldMappingView => {
  const record = asRecord(value);
  return {
    mappingId: asString(record.mappingId),
    targetIndicatorId: asString(record.targetIndicatorId),
    origin: asFieldMappingOrigin(record.origin),
    sourceUnit: asString(record.sourceUnit),
    targetUnit: asString(record.targetUnit),
    conversion: asFieldMappingConversion(record.conversion),
  };
};

const asWeightEntry = (value: unknown): WeightEntryView => {
  const record = asRecord(value);
  return {
    indicatorId: asString(record.indicatorId),
    basisPoints: asNumber(record.basisPoints),
  };
};

const asConfigurationHeader = (value: unknown): ConfigurationHeaderView => {
  const record = asRecord(value);
  return {
    projectRevisionRef: asKindRef(record.projectRevisionRef),
    configurationSetRef: asVersionRef(record.configurationSetRef),
  };
};

const asAxisScoringStrategy = (value: unknown): AxisScoringStrategyView => {
  const record = asRecord(value);
  const kind = asString(record.kind);
  return {
    kind,
    ...(record.weightSetRef === undefined
      ? {}
      : { weightSetRef: asVersionRef(record.weightSetRef) }),
    ...(record.rounding === undefined
      ? {}
      : {
          rounding: (() => {
            const rounding = asRecord(record.rounding);
            return {
              mode: asString(rounding.mode),
              decimalScale: asNumber(rounding.decimalScale),
            };
          })(),
        }),
  };
};

const asMonitoringComparison = (value: unknown): MonitoringComparisonView => {
  const record = asRecord(value);
  return {
    operator: asString(record.operator),
    ...(record.boundary === undefined ? {} : { boundary: asString(record.boundary) }),
    ...(record.lower === undefined ? {} : { lower: asString(record.lower) }),
    ...(record.upper === undefined ? {} : { upper: asString(record.upper) }),
  };
};

const asGovernanceBody = (value: unknown): GovernanceBodyView => {
  const record = asRecord(value);
  switch (record.definitionType) {
    case "process-model":
      return {
        definitionType: "process-model",
        nodes: asArray(record.nodes).map(asNodeView),
        dependencyEdges: asArray(record.dependencyEdges).map(asEdgeView),
      };
    case "risk-mechanism":
      return {
        definitionType: "risk-mechanism",
        processModelReleaseRef: asKindRef(record.processModelReleaseRef),
        mechanisms: asArray(record.mechanisms).map(asMechanismView),
      };
    case "structured-scoring-rule":
      return {
        definitionType: "structured-scoring-rule",
        members: asArray(record.members).map(asScoringRuleMember),
      };
    case "applicable-rule-set":
      return {
        definitionType: "applicable-rule-set",
        applicabilitySnapshotRef: asKindRef(record.applicabilitySnapshotRef),
        applicability: asApplicabilityMetadata(record.applicability),
        requiredAt: asString(record.requiredAt),
        includedMembers: asArray(record.includedMembers).map(asRuleSetMember),
        decisions: asArray(record.decisions).map(asRuleSetDecision),
      };
    case "risk-matrix": {
      const possibilityAxis = asRecord(record.possibilityAxis);
      const consequenceAxis = asRecord(record.consequenceAxis);
      return {
        definitionType: "risk-matrix",
        matrix: {
          matrixId: asString(record.matrixId),
          matrixVersion: asString(record.matrixVersion),
          possibilityBands: asArray(possibilityAxis.bands).map(asBand),
          consequenceBands: asArray(consequenceAxis.bands).map(asBand),
          riskLevels: asArray(record.riskLevels).map((level) => {
            const entry = asRecord(level);
            return { levelId: asString(entry.levelId), ordinal: asNumber(entry.ordinal) };
          }),
          cells: asArray(record.cells).map((cell) => {
            const entry = asRecord(cell);
            return {
              possibilityBandId: asString(entry.possibilityBandId),
              consequenceBandId: asString(entry.consequenceBandId),
              riskLevelId: asString(entry.riskLevelId),
            };
          }),
        },
      };
    }
    case "measure-library":
      return {
        definitionType: "measure-library",
        measures: asArray(record.measures).map(asMeasureView),
      };
    case "standard-library":
      return {
        definitionType: "standard-library",
        entries: asArray(record.entries).map(asStandardLibraryEntry),
      };
    case "case-library":
      return {
        definitionType: "case-library",
        entries: asArray(record.entries).map(asCaseLibraryEntry),
      };
    case "indicator-system":
      return {
        definitionType: "indicator-system",
        header: asConfigurationHeader(record),
        indicators: asArray(record.indicators).map(asIndicator),
      };
    case "indicator-field-mapping":
      return {
        definitionType: "indicator-field-mapping",
        header: asConfigurationHeader(record),
        mappings: asArray(record.mappings).map(asFieldMapping),
      };
    case "weight-set":
      return {
        definitionType: "weight-set",
        header: asConfigurationHeader(record),
        weightSet: {
          weightSetId: asString(record.weightSetId),
          weightSetVersion: asString(record.weightSetVersion),
          sourceRef: asVersionRef(record.sourceRef),
          possibilityWeights: asArray(record.possibilityWeights).map(asWeightEntry),
          consequenceWeights: asArray(record.consequenceWeights).map(asWeightEntry),
        },
      };
    case "scoring-strategy":
      return {
        definitionType: "scoring-strategy",
        header: asConfigurationHeader(record),
        strategy: {
          possibility: asAxisScoringStrategy(record.possibility),
          consequence: asAxisScoringStrategy(record.consequence),
        },
      };
    case "risk-acceptance-threshold":
      return {
        definitionType: "risk-acceptance-threshold",
        header: asConfigurationHeader(record),
        riskMatrixRef: asVersionRef(record.riskMatrixRef),
        thresholds: asArray(record.thresholds).map((threshold) => {
          const entry = asRecord(threshold);
          return {
            thresholdId: asString(entry.thresholdId),
            applicabilityConditions: asConditionList(entry.applicabilityConditions),
            maximumAcceptedLevelId: asString(entry.maximumAcceptedLevelId),
          };
        }),
      };
    case "monitoring-warning-threshold":
      return {
        definitionType: "monitoring-warning-threshold",
        header: asConfigurationHeader(record),
        riskMatrixRef: asVersionRef(record.riskMatrixRef),
        thresholds: asArray(record.thresholds).map((threshold) => {
          const entry = asRecord(threshold);
          return {
            thresholdId: asString(entry.thresholdId),
            monitoringIndicator: asString(entry.monitoringIndicator),
            parameterCode: asString(entry.parameterCode),
            metric: asString(entry.metric),
            unit: asString(entry.unit),
            comparison: asMonitoringComparison(entry.comparison),
            warningLevelId: asString(entry.warningLevelId),
          };
        }),
      };
    case "joint-trigger-policy":
      return {
        definitionType: "joint-trigger-policy",
        header: asConfigurationHeader(record),
        rules: asArray(record.rules).map((rule) => {
          const entry = asRecord(rule);
          return {
            ruleId: asString(entry.ruleId),
            applicabilityConditions: asConditionList(entry.applicabilityConditions),
            monitoringThresholdIds: asStringArray(entry.monitoringThresholdIds),
            operator: asString(entry.operator),
            ...(entry.count === undefined ? {} : { count: asNumber(entry.count) }),
          };
        }),
      };
    case "forecast-policy":
    case "deviation-policy": {
      const parsed = KnowledgeGovernanceReadBodyV1Schema.safeParse(record);
      if (
        !parsed.success ||
        (parsed.data.definitionType !== "forecast-policy" &&
          parsed.data.definitionType !== "deviation-policy")
      )
        throw drift();
      return parsed.data;
    }
    default:
      throw drift();
  }
};

export interface GovernanceRevisionView {
  readonly revisionRef: KnowledgeRevisionRefV1;
  readonly definitionRef: KindRef;
  readonly definitionType: string;
  readonly revisionStatus: string;
  readonly evidenceReferences: EvidenceReferenceView[];
  readonly body: GovernanceBodyView;
}

export interface GovernanceReleaseView {
  readonly releaseRef: KnowledgeReleaseRefV1;
  readonly definitionRef: KindRef;
  readonly definitionType: string;
  readonly revisionRef: KindRef;
  readonly effectiveFrom: string;
  readonly deactivatedAt?: string;
  readonly evidenceReferences: EvidenceReferenceView[];
  readonly body: GovernanceBodyView;
}

export interface ShareableReleaseView {
  readonly releaseRef: KindRef;
  readonly definitionType: string;
  readonly candidateArtifactRef: ContentArtifactRefV1;
  readonly candidateEvidenceReferences: EvidenceReferenceV2[];
}

export const readKnowledgeRevision = async (
  projectId: string,
  knowledgeRevisionRef: KindRef,
  signal?: AbortSignal,
): Promise<GovernanceRevisionView> => {
  const result = asRecord(
    await submitQuery({
      projectId,
      branch: "knowledge-modeling.governance-read",
      payload: { operation: "read-definition-revision", knowledgeRevisionRef },
      ...(signal === undefined ? {} : { signal }),
    }),
  );
  if (result.kind !== "read-definition-revision") throw drift();
  const revision = KnowledgeRevisionRefV1Schema.safeParse(result.revisionRef);
  if (!revision.success) throw drift();
  return {
    revisionRef: revision.data,
    definitionRef: asKindRef(result.definitionRef),
    definitionType: asString(result.definitionType),
    revisionStatus: asString(result.revisionStatus),
    evidenceReferences: asEvidenceList(result.evidenceReferences),
    body: asGovernanceBody(result.body),
  };
};

export const prepareKnowledgePublication = (
  projectId: string,
  revisionRef: KnowledgeRevisionRefV1,
  reason: string,
): PreparedCommandV1 =>
  prepareCommand({
    projectId,
    branch: "knowledge-modeling.publish-approved-release",
    payload: PublishApprovedReleasePayloadV1Schema.parse({
      revisionRef,
      effectiveFrom: new Date().toISOString(),
      reason,
    }),
  });

export const isKnowledgeDraftType = (type: string) =>
  type === "structured-scoring-rule" ||
  type === "process-model" ||
  type === "risk-mechanism" ||
  type === "standard-library" ||
  type === "case-library";

export const readKnowledgeDraft = async (projectId: string, definitionType: string, file: File) => {
  if (file.size > 1_048_576) throw clientError("CONTRACT_INVALID");
  const candidatePackage = asRecord(JSON.parse(await file.text()));
  if (definitionType === "structured-scoring-rule") {
    const target = ProjectRevisionRefV1Schema.parse(candidatePackage.projectRevisionRef);
    const members = asArray(candidatePackage.members);
    if (
      candidatePackage.projectId !== projectId ||
      target.reference.entityId !== projectId ||
      candidatePackage.baseRuleReleaseRef !== undefined ||
      !asArray(candidatePackage.sources).length ||
      !members.length ||
      members.some((member) => asRecord(asRecord(member).rule).reviewStatus !== "pending")
    )
      throw clientError("CONTRACT_INVALID");
    return { fileName: file.name, count: members.length, target, candidatePackage };
  }
  if (
    !isKnowledgeDraftType(definitionType) ||
    candidatePackage.projectId !== projectId ||
    candidatePackage.definitionType !== definitionType
  )
    throw clientError("CONTRACT_INVALID");
  const body = asGovernanceBody(candidatePackage);
  const entries =
    body.definitionType === "process-model"
      ? body.nodes
      : body.definitionType === "risk-mechanism"
        ? body.mechanisms
        : "entries" in body
          ? body.entries
          : [];
  if (!entries.length) throw clientError("CONTRACT_INVALID");
  const snapshot = IdentificationPreparationSnapshotRefV1Schema.parse(
    candidatePackage.preparationSnapshotRef,
  );
  return {
    fileName: file.name,
    count: entries.length,
    target: snapshot,
    candidatePackage,
  };
};

export const INDICATOR_CONFIGURATION_TYPES_V1 = [
  "indicator-system",
  "indicator-field-mapping",
  "weight-set",
  "scoring-strategy",
  "risk-acceptance-threshold",
  "monitoring-warning-threshold",
  "joint-trigger-policy",
  "forecast-policy",
  "deviation-policy",
] as const;

const configurationTypes: readonly string[] = [
  ...INDICATOR_CONFIGURATION_TYPES_V1,
  "risk-matrix",
  "measure-library",
];

export const readConfigurationDrafts = async (projectRevision: VersionRef, file: File) => {
  if (file.size > 1_048_576) throw clientError("CONTRACT_INVALID");
  const items = asArray(JSON.parse(await file.text()));
  const types = new Set<string>();
  let group: VersionRef | undefined;
  if (!items.length || items.length > configurationTypes.length)
    throw clientError("CONTRACT_INVALID");
  return items.map((item) => {
    const record = asRecord(item);
    const candidatePackage = asRecord(record.candidatePackage);
    const definitionType = asString(candidatePackage.definitionType);
    const project = asKindRef(candidatePackage.projectRevisionRef);
    const set = asVersionRef(candidatePackage.configurationSetRef);
    group ??= set;
    const evidenceReferences = asArray(record.evidenceReferences).map((value) =>
      EvidenceReferenceSchema.parse(value),
    );
    if (
      !configurationTypes.includes(definitionType) ||
      types.has(definitionType) ||
      project.kind !== "project-revision" ||
      project.reference.entityId !== projectRevision.entityId ||
      project.reference.versionId !== projectRevision.versionId ||
      set.entityId !== group.entityId ||
      set.versionId !== group.versionId ||
      !evidenceReferences.length
    )
      throw clientError("CONTRACT_INVALID");
    types.add(definitionType);
    const baseReleaseRef = KnowledgeReleaseRefV1Schema.optional().parse(record.baseReleaseRef);
    return { definitionType, candidatePackage, evidenceReferences, baseReleaseRef };
  });
};

export const listConfigurationDrafts = async (projectId: string) => {
  const pages = await Promise.all(
    configurationTypes.map((definitionType) =>
      listKnowledgeDefinitions(projectId, { definitionType, lifecycleStatus: "draft" }),
    ),
  );
  return pages.flatMap(({ items }, index) =>
    items.map((item) => {
      if (item.lifecycleStatus !== "draft" || item.definitionType !== configurationTypes[index])
        throw drift();
      return {
        definitionType: item.definitionType,
        revision: KnowledgeRevisionRefV1Schema.parse(item.currentRevisionRef),
      };
    }),
  );
};

export const knowledgeDraftPayload = ({
  candidatePackage,
  evidenceReferences,
  baseReleaseRef,
}: {
  candidatePackage: Record<string, unknown>;
  evidenceReferences?: EvidenceReference[];
  baseReleaseRef?: KnowledgeReleaseRefV1 | undefined;
}) => ({
  candidatePackage,
  ...(evidenceReferences && { evidenceReferences }),
  ...(baseReleaseRef && { baseReleaseRef }),
});

export const prepareKnowledgeDraft = (
  projectId: string,
  draft: Parameters<typeof knowledgeDraftPayload>[0],
) =>
  prepareCommand({
    projectId,
    branch: "knowledge-modeling.submit-revision",
    payload: knowledgeDraftPayload(draft),
  });

export const prepareRetrievalBasis = (
  projectId: string,
  release: KnowledgeReleaseRefV1,
  mechanisms: readonly MechanismView[],
) => {
  const sources = new Map<string, unknown>();
  for (const { evidence } of mechanisms)
    for (const { sourceVersionRef } of evidence)
      sources.set(JSON.stringify(sourceVersionRef), asSourceVersionRef(sourceVersionRef));
  return prepareCommand({
    projectId,
    branch: "knowledge-modeling.identification-basis",
    payload: { prepareRetrievalFor: release },
    sourceVersionRefs: [...sources.values()],
  });
};

export const sendRetrievalBasis = async (request: PreparedCommandV1) => {
  const result = KnowledgeResolutionSuccessV1Schema.safeParse(
    unwrapQueryResult(await sendPreparedCommand(request)),
  );
  if (!result.success || result.data.kind !== "retrieval-evidence-base") throw drift();
  return result.data.retrievalEvidenceBaseReleaseRef;
};

export const sendKnowledgeChange = async (prepared: PreparedCommandV1) => {
  const result = KnowledgeGovernanceSuccessV1Schema.safeParse(
    unwrapQueryResult(await sendPreparedCommand(prepared)),
  );
  if (!result.success) throw drift();
  if (prepared.branch === "knowledge-modeling.submit-revision" && result.data.kind === "revision")
    return result.data.knowledgeRevisionRef;
  if (
    prepared.branch === "knowledge-modeling.publish-approved-release" &&
    result.data.kind === "release"
  )
    return result.data.knowledgeReleaseRef;
  throw drift();
};

export const readKnowledgeRelease = async (
  projectId: string,
  knowledgeReleaseRef: KindRef,
  signal?: AbortSignal,
): Promise<GovernanceReleaseView> => {
  const result = asRecord(
    await submitQuery({
      projectId,
      branch: "knowledge-modeling.governance-read",
      payload: { operation: "read-definition-release", knowledgeReleaseRef },
      ...(signal === undefined ? {} : { signal }),
    }),
  );
  if (result.kind !== "read-definition-release") throw drift();
  const release = KnowledgeReleaseRefV1Schema.safeParse(result.releaseRef);
  if (!release.success) throw drift();
  return {
    releaseRef: release.data,
    definitionRef: asKindRef(result.definitionRef),
    definitionType: asString(result.definitionType),
    revisionRef: asKindRef(result.revisionRef),
    effectiveFrom: asString(result.effectiveFrom),
    ...(result.deactivatedAt === undefined
      ? {}
      : { deactivatedAt: asString(result.deactivatedAt) }),
    evidenceReferences: asEvidenceList(result.evidenceReferences),
    body: asGovernanceBody(result.body),
  };
};

export const readShareableKnowledgeRelease = async (
  projectId: string,
  knowledgeReleaseRef: KindRef,
  signal?: AbortSignal,
): Promise<ShareableReleaseView> => {
  const result = asRecord(
    await submitQuery({
      projectId,
      branch: "knowledge-modeling.governance-read",
      payload: { operation: "read-shareable-definition-release", knowledgeReleaseRef },
      ...(signal === undefined ? {} : { signal }),
    }),
  );
  if (result.kind !== "read-shareable-definition-release") throw drift();
  return {
    releaseRef: asKindRef(result.releaseRef),
    definitionType: asString(result.definitionType),
    candidateArtifactRef: ContentArtifactRefV1Schema.parse(result.candidateArtifactRef),
    candidateEvidenceReferences: asArray(result.candidateEvidenceReferences).map((item) =>
      EvidenceReferenceV2Schema.parse(item),
    ),
  };
};

export const readPublishedProjectRuleSet = async (
  projectId: string,
  knowledgeReleaseRef: KindRef,
  signal?: AbortSignal,
): Promise<ShareableReleaseView> => {
  const result = asRecord(
    await submitQuery({
      projectId,
      branch: "knowledge-modeling.governance-read",
      payload: { operation: "read-project-rule-set-release", knowledgeReleaseRef },
      ...(signal === undefined ? {} : { signal }),
    }),
  );
  if (
    result.kind !== "read-project-rule-set-release" ||
    result.definitionType !== "project-rule-set"
  )
    throw drift();
  return {
    releaseRef: asKindRef(result.releaseRef),
    definitionType: "project-rule-set",
    candidateArtifactRef: ContentArtifactRefV1Schema.parse(result.candidateArtifactRef),
    candidateEvidenceReferences: asArray(result.candidateEvidenceReferences).map((item) =>
      EvidenceReferenceV2Schema.parse(item),
    ),
  };
};

export interface ReleaseSetMemberView {
  readonly definitionType: string;
  readonly releaseRef: KindRef;
}

export const readCurrentReleaseSet = async (
  projectId: string,
  signal?: AbortSignal,
): Promise<ReleaseSetMemberView[]> => {
  const result = asRecord(
    await submitQuery({
      projectId,
      branch: "knowledge-modeling.governance-read",
      payload: { operation: "current-release-set" },
      ...(signal === undefined ? {} : { signal }),
    }),
  );
  if (result.kind !== "current-release-set") throw drift();
  return asArray(result.releases).map((member) => {
    const record = asRecord(member);
    return {
      definitionType: asString(record.definitionType),
      releaseRef: asKindRef(record.releaseRef),
    };
  });
};

// ------------------------------------------------------------------ 检索结果再读取（retrieval-result）

export interface RetrievalHitView {
  readonly source?: RetrievalMemberSourceV2;
  readonly rank: number;
  readonly memberRef: KindRef;
  readonly sourceKind: string;
  readonly sourceReleaseRef: KindRef;
  readonly sourceEntryId: string;
  readonly denseContribution: number;
  readonly bm25Contribution: number;
  readonly fusionScore: number;
  readonly evidenceSourceVersionRefs: VersionRef[];
}

export interface RetrievalHybridView {
  readonly kind: "hybrid-evidence";
  readonly knowledgeQueryResultRef: KindRef;
  readonly policyRef: VersionRef;
  readonly generationRef?: KindRef;
  readonly generationRefs?: readonly KindRef[];
  readonly topK: number;
  readonly hits: RetrievalHitView[];
}

export interface RetrievalRelationshipView {
  readonly kind: "relationship-context";
  readonly knowledgeQueryResultRef: KindRef;
  readonly nodeId: string;
  readonly currentNode: Record<string, unknown>;
  readonly neighborNodes: Record<string, unknown>[];
  readonly dependencyEdges: Record<string, unknown>[];
  readonly mechanisms: Record<string, unknown>[];
  readonly excludedMechanisms: { readonly mechanismId: string; readonly reasonCode: string }[];
  readonly releaseBinding: {
    readonly processModelReleaseRef: KindRef;
    readonly riskMechanismReleaseRef: KindRef;
    readonly retrievalEvidenceBaseReleaseRef: KindRef;
  };
}

export type RetrievalResultView = RetrievalHybridView | RetrievalRelationshipView;

export const readRetrievalResult = async (
  projectId: string,
  knowledgeQueryResultRef: KindRef,
  signal?: AbortSignal,
): Promise<RetrievalResultView> => {
  const result = asRecord(
    await submitQuery({
      projectId,
      branch: "knowledge-modeling.retrieval-result",
      payload: { knowledgeQueryResultRef },
      ...(signal === undefined ? {} : { signal }),
    }),
  );
  if (result.kind === "hybrid-evidence") {
    return {
      kind: "hybrid-evidence",
      knowledgeQueryResultRef: asKindRef(result.knowledgeQueryResultRef),
      policyRef: asVersionRef(result.policyRef),
      ...(result.schemaVersion === "2"
        ? { generationRefs: asArray(result.generationRefs).map(asKindRef) }
        : { generationRef: asKindRef(result.generationRef) }),
      topK: asNumber(result.topK),
      hits: asArray(result.hits).map((hit) => {
        const record = asRecord(hit);
        if (result.schemaVersion === "2") {
          const source = RetrievalMemberSourceV2Schema.parse(record.source);
          return {
            rank: asNumber(record.rank),
            memberRef: asKindRef(record.memberRef),
            source,
            sourceKind: source.kind === "knowledge-entry" ? source.sourceKind : "material-text",
            sourceReleaseRef:
              source.kind === "knowledge-entry" ? source.sourceReleaseRef : source.publicationRef,
            sourceEntryId:
              source.kind === "knowledge-entry" ? source.sourceEntryId : source.blockId,
            denseContribution: asNumber(record.denseContribution),
            bm25Contribution: asNumber(record.bm25Contribution),
            fusionScore: asNumber(record.fusionScore),
            evidenceSourceVersionRefs: [],
          };
        }
        return {
          rank: asNumber(record.rank),
          memberRef: asKindRef(record.memberRef),
          sourceKind: asString(record.sourceKind),
          sourceReleaseRef: asKindRef(record.sourceReleaseRef),
          sourceEntryId: asString(record.sourceEntryId),
          denseContribution: asNumber(record.denseContribution),
          bm25Contribution: asNumber(record.bm25Contribution),
          fusionScore: asNumber(record.fusionScore),
          evidenceSourceVersionRefs: asArray(record.evidenceSourceVersionRefs).map(asVersionRef),
        };
      }),
    };
  }
  if (result.kind === "relationship-context") {
    const binding = asRecord(result.releaseBinding);
    return {
      kind: "relationship-context",
      knowledgeQueryResultRef: asKindRef(result.knowledgeQueryResultRef),
      nodeId: asString(result.nodeId),
      currentNode: asRecord(result.currentNode),
      neighborNodes: asArray(result.neighborNodes).map(asRecord),
      dependencyEdges: asArray(result.dependencyEdges).map(asRecord),
      mechanisms: asArray(result.mechanisms).map(asRecord),
      excludedMechanisms: asArray(result.excludedMechanisms).map((excluded) => {
        const record = asRecord(excluded);
        return {
          mechanismId: asString(record.mechanismId),
          reasonCode: asString(record.reasonCode),
        };
      }),
      releaseBinding: {
        processModelReleaseRef: asKindRef(binding.processModelReleaseRef),
        riskMechanismReleaseRef: asKindRef(binding.riskMechanismReleaseRef),
        retrievalEvidenceBaseReleaseRef: asKindRef(binding.retrievalEvidenceBaseReleaseRef),
      },
    };
  }
  throw drift();
};

// ------------------------------------------------------------------ 投影结果读取（projection.query + projection.result-read）

export interface ProjectionItemView {
  readonly kind: string;
  readonly [key: string]: unknown;
}

export interface ProjectionPageView {
  readonly queryType: string;
  readonly items: ProjectionItemView[];
  readonly nextCursor?: string;
}

/** 主体投影两段读：登记 projection.query 后经 projection.result-read 分页读取。 */
const readProjectionSubjectPage = async (
  projectId: string,
  queryType: "trace-chain" | "association-graph",
  subjectRef: KindRef,
  signal?: AbortSignal,
): Promise<ProjectionPageView> => {
  const registered = asRecord(
    await submitQuery({
      projectId,
      branch: "projection.query",
      payload: { queryType, subjectRef },
      ...(signal === undefined ? {} : { signal }),
    }),
  );
  const queryResultRef = asQueryResultRef(registered.queryResultRef);
  const page = asRecord(
    await submitQuery({
      projectId,
      branch: "projection.result-read",
      payload: { queryResultRef, limit: 50 },
      ...(signal === undefined ? {} : { signal }),
    }),
  );
  if (page.kind !== "page") throw drift();
  return {
    queryType: asString(page.queryType),
    items: asArray(page.items).map((item) => asRecord(item) as ProjectionItemView),
    ...(page.nextCursor === undefined ? {} : { nextCursor: asString(page.nextCursor) }),
  };
};

/** 治理条目关联对象：登记 trace-chain 投影查询后经 result-read 分页读取。 */
export const readTraceChain = (
  projectId: string,
  subjectRef: KindRef,
  signal?: AbortSignal,
): Promise<ProjectionPageView> =>
  readProjectionSubjectPage(projectId, "trace-chain", subjectRef, signal);

/** 关联图：登记 association-graph 投影查询后经 result-read 分页读取（只消费可证明链边）。 */
export const readAssociationGraph = (
  projectId: string,
  subjectRef: KindRef,
  signal?: AbortSignal,
): Promise<ProjectionPageView> =>
  readProjectionSubjectPage(projectId, "association-graph", subjectRef, signal);

// ------------------------------------------------------------------ C33 识别运行只读（run-list / run-read）

export interface CompositeConfidenceView {
  readonly value: number;
  readonly basis: string[];
}

const asCompositeConfidence = (value: unknown): CompositeConfidenceView => {
  const record = asRecord(value);
  return { value: asNumber(record.value), basis: asStringArray(record.basis) };
};

export interface IdentificationRunListItemView {
  readonly runRef: KindRef;
  readonly stage: string;
  readonly status: string;
  /** 仅在服务端返回登记事实时存在；缺省页面呈现「—」。 */
  readonly triggerReason?: string;
  readonly startedBy: string;
  readonly startedAt: string;
  readonly acceptedCount: number;
  readonly pendingReviewCount: number;
  readonly rejectedCount: number;
}

export interface IdentificationRunListPageView {
  readonly items: IdentificationRunListItemView[];
  readonly nextCursor?: string;
}

export const listIdentificationRuns = async (
  projectId: string,
  options: {
    readonly unit?: EvaluationUnitRefV1 | undefined;
    readonly cursor?: string;
    readonly status?: string;
  } = {},
  signal?: AbortSignal,
): Promise<IdentificationRunListPageView> => {
  const result = asRecord(
    await submitQuery({
      projectId,
      branch: "risk-identification.run-list",
      ...(options.unit ? { unit: options.unit } : {}),
      payload: {
        pageSize: 50,
        ...(options.cursor === undefined ? {} : { cursor: options.cursor }),
        ...(options.status === undefined ? {} : { status: options.status }),
      },
      ...(signal === undefined ? {} : { signal }),
    }),
  );
  if (result.kind !== "run-list") throw drift();
  return {
    items: asArray(result.items).map((item) => {
      const record = asRecord(item);
      return {
        runRef: asKindRef(record.runRef),
        stage: asString(record.stage),
        status: asString(record.status),
        ...(record.triggerReason === undefined
          ? {}
          : { triggerReason: asString(record.triggerReason) }),
        startedBy: asString(record.startedBy),
        startedAt: asString(record.startedAt),
        acceptedCount: asNumber(record.acceptedCount),
        pendingReviewCount: asNumber(record.pendingReviewCount),
        rejectedCount: asNumber(record.rejectedCount),
      };
    }),
    ...(result.nextCursor === undefined ? {} : { nextCursor: asString(result.nextCursor) }),
  };
};

export interface IdentificationRunStageEntryView {
  readonly stage: string;
  readonly status: string;
  readonly failureCode?: string;
  readonly retryable?: boolean;
}

export interface IdentificationWorkItemCoverageView {
  readonly processNodeName?: string;
  readonly workItemRef: KindRef;
  readonly processNodeId: string;
  readonly status: string;
  readonly failureStage?: string;
  readonly failureCode?: string;
}

export interface IdentificationMergeGroupView {
  readonly groupRef: KindRef;
  readonly status: string;
  readonly acceptanceKind?: string;
}

/** Agent 任务引用：页面只呈现身份与任务类型；提交回写时不需要其余策略引用字段。 */
export interface AgentTaskRefView {
  readonly agentTaskRef: KindRef;
  readonly taskType: string;
  readonly triggerMode: string;
}

const asAgentTaskRef = (value: unknown): AgentTaskRefView => {
  const record = asRecord(value);
  if (asString(record.kind) !== "agent-task") throw drift();
  return {
    agentTaskRef: { kind: "agent-task", reference: asVersionRef(record.reference) },
    taskType: asString(record.taskType),
    triggerMode: asString(record.triggerMode),
  };
};

export interface WaitingRefView {
  readonly kind: string;
  readonly stage?: string;
  readonly agentTaskType?: string;
  readonly ref?: KindRef;
  readonly missingKinds?: readonly string[];
  readonly missingInputs?: readonly string[];
  readonly workItemRefs?: readonly KindRef[];
}

/** 等待引用提取精确身份；业务准备续办使用服务端返回的准备引用。 */
const asWaitingRef = (value: unknown): WaitingRefView => {
  const record = asRecord(value);
  const kind = asString(record.kind);
  if (kind === "project-rule-check")
    return {
      kind,
      ref: asKindRef(record.inputSnapshotRef),
      ...(record.workItemRefs === undefined
        ? {}
        : {
            workItemRefs: asArray(record.workItemRefs).map(asKindRef),
          }),
    };
  if (kind === "business-preparation")
    return {
      kind,
      ref: asKindRef(record.preparationRef),
      stage: asString(record.stage),
      missingKinds: asArray(record.missingKinds).map(asString),
      ...(record.missingInputs === undefined
        ? {}
        : { missingInputs: asStringArray(record.missingInputs) }),
    };
  const inner =
    kind === "approval"
      ? record.approvalSubmissionRef
      : kind === "review"
        ? record.reviewTaskRef
        : kind === "agent-task"
          ? record.agentTaskRef
          : kind === "knowledge-preparation"
            ? record.knowledgePreparationTaskRef
            : kind === "user-confirmation"
              ? record.userConfirmationRef
              : kind === "human-decision"
                ? record.routeDecisionRef
                : undefined;
  return {
    kind,
    ...(inner === undefined ? {} : { ref: asKindRef(inner) }),
    ...(kind === "agent-task" && inner !== undefined && typeof asRecord(inner).taskType === "string"
      ? { agentTaskType: asString(asRecord(inner).taskType) }
      : {}),
  };
};

export interface IdentificationRunResultCountsView {
  readonly plannedWorkItemCount: number;
  readonly completedWorkItemCount: number;
  readonly failedWorkItemCount: number;
  readonly zeroResultCount: number;
  readonly acceptedCount: number;
  readonly pendingReviewCount: number;
  readonly rejectedCount: number;
}

/** 运行读取按复核组返回的单个候选正文；模型输出直接沿用契约记录类型。 */
export type IdentificationReviewCandidateView = NonNullable<
  RiskIdentificationRunReadSuccessV1["reviewCandidates"]
>[number];

export interface IdentificationRunDetailView {
  readonly retrievalResultRefs?: NonNullable<
    RiskIdentificationRunReadSuccessV1["retrievalResultRefs"]
  >;
  readonly processWorkItem?: RiskIdentificationRunReadSuccessV1["processWorkItem"];
  readonly manualChecks?: RiskIdentificationRunReadSuccessV1["manualChecks"];
  readonly runRef: KindRef;
  readonly stage: string;
  readonly status: string;
  readonly stageEntries: IdentificationRunStageEntryView[];
  readonly workItemCoverage: IdentificationWorkItemCoverageView[];
  readonly mergeGroups: IdentificationMergeGroupView[];
  readonly agentTaskRefs: AgentTaskRefView[];
  readonly approvalSubmissionRefs: ApprovalSubmissionRefV1[];
  readonly resultCounts: IdentificationRunResultCountsView;
  readonly acceptedRiskRecordRefs: KindRef[];
  readonly pendingReviewGroupRefs: KindRef[];
  readonly rejectedGroupRefs: KindRef[];
  readonly revisedCandidateRefs?: readonly KindRef[];
  readonly reviewCandidates?: readonly IdentificationReviewCandidateView[];
  readonly waitingRef?: WaitingRefView;
  readonly knowledgePreparationReason?: string;
  /** 运行头部：取同一条最早运行状态登记的启动者与启动时间。 */
  readonly startedBy: string;
  readonly startedAt: string;
}

/**
 * 运行详情身份：精确运行引用与裸运行标识互斥二选一（契约 `risk-identification.run-read`）。
 * 页面按 URL 是否携带版本选择其中之一：带版本固定历史快照，不带版本跟踪最新获权状态。
 */
export type IdentificationRunIdentity = (
  { readonly runRef: KindRef } | { readonly runId: string }
) & {
  /** 仅识别复核组读取候选正文；普通运行详情读取不携带。 */
  readonly reviewGroupRef?: KindRef & { readonly kind: "identification-group" };
};

export const readIdentificationRun = async (
  projectId: string,
  identity: IdentificationRunIdentity,
  signal?: AbortSignal,
): Promise<IdentificationRunDetailView> => {
  const reviewGroupPayload =
    identity.reviewGroupRef === undefined ? {} : { reviewGroupRef: identity.reviewGroupRef };
  const result = asRecord(
    await submitQuery({
      projectId,
      branch: "risk-identification.run-read",
      payload:
        "runRef" in identity
          ? { runRef: identity.runRef, ...reviewGroupPayload }
          : { runId: identity.runId, ...reviewGroupPayload },
      ...(signal === undefined ? {} : { signal }),
    }),
  );
  if (result.kind !== "run-read") throw drift();
  const counts = asRecord(result.resultCounts);
  return {
    manualChecks: RiskIdentificationRunReadSuccessV1Schema.shape.manualChecks.parse(
      result.manualChecks,
    ),
    ...(result.processWorkItem === undefined
      ? {}
      : {
          processWorkItem: RiskIdentificationRunReadSuccessV1Schema.shape.processWorkItem.parse(
            result.processWorkItem,
          ),
        }),
    runRef: asKindRef(result.runRef),
    stage: asString(result.stage),
    status: asString(result.status),
    stageEntries: asArray(result.stageEntries).map((entry) => {
      const record = asRecord(entry);
      return {
        stage: asString(record.stage),
        status: asString(record.status),
        ...(record.failureCode === undefined ? {} : { failureCode: asString(record.failureCode) }),
        ...(record.retryable === undefined ? {} : { retryable: asBoolean(record.retryable) }),
      };
    }),
    workItemCoverage: asArray(result.workItemCoverage).map((item) => {
      const record = asRecord(item);
      return {
        workItemRef: asKindRef(record.workItemRef),
        processNodeId: asString(record.processNodeId),
        ...(record.processNodeName === undefined
          ? {}
          : { processNodeName: asString(record.processNodeName) }),
        status: asString(record.status),
        ...(record.failureStage === undefined
          ? {}
          : { failureStage: asString(record.failureStage) }),
        ...(record.failureCode === undefined ? {} : { failureCode: asString(record.failureCode) }),
      };
    }),
    mergeGroups: asArray(result.mergeGroups).map((group) => {
      const record = asRecord(group);
      return {
        groupRef: asKindRef(record.groupRef),
        status: asString(record.status),
        ...(record.acceptanceKind === undefined
          ? {}
          : { acceptanceKind: asString(record.acceptanceKind) }),
      };
    }),
    agentTaskRefs: asArray(result.agentTaskRefs).map(asAgentTaskRef),
    approvalSubmissionRefs: ApprovalSubmissionRefV1Schema.array().parse(
      result.approvalSubmissionRefs,
    ),
    resultCounts: {
      plannedWorkItemCount: asNumber(counts.plannedWorkItemCount),
      completedWorkItemCount: asNumber(counts.completedWorkItemCount),
      failedWorkItemCount: asNumber(counts.failedWorkItemCount),
      zeroResultCount: asNumber(counts.zeroResultCount),
      acceptedCount: asNumber(counts.acceptedCount),
      pendingReviewCount: asNumber(counts.pendingReviewCount),
      rejectedCount: asNumber(counts.rejectedCount),
    },
    acceptedRiskRecordRefs: asArray(result.acceptedRiskRecordRefs).map(asKindRef),
    pendingReviewGroupRefs: asArray(result.pendingReviewGroupRefs).map(asKindRef),
    rejectedGroupRefs: asArray(result.rejectedGroupRefs).map(asKindRef),
    ...(result.revisedCandidateRefs === undefined
      ? {}
      : {
          revisedCandidateRefs: asArray(result.revisedCandidateRefs).map(asKindRef),
        }),
    ...(result.reviewCandidates === undefined
      ? {}
      : {
          reviewCandidates: RiskIdentificationRunReadSuccessV1Schema.shape.reviewCandidates
            .unwrap()
            .parse(result.reviewCandidates),
        }),
    ...(result.retrievalResultRefs === undefined
      ? {}
      : {
          retrievalResultRefs: RiskIdentificationRunReadSuccessV1Schema.shape.retrievalResultRefs
            .unwrap()
            .parse(result.retrievalResultRefs),
        }),
    ...(result.waitingRef === undefined ? {} : { waitingRef: asWaitingRef(result.waitingRef) }),
    ...(result.knowledgePreparationReason === undefined
      ? {}
      : { knowledgePreparationReason: asString(result.knowledgePreparationReason) }),
    startedBy: asString(result.startedBy),
    startedAt: asString(result.startedAt),
  };
};

// ------------------------------------------------------------------ C33 风险记录只读（record-catalog / record-read）

type RiskPlacement = Pick<
  RiskRecordReadSuccessV1,
  "placement" | "engineeringProcessName" | "basisSuperseded"
>;
const riskPlacement = RiskRecordReadSuccessV1Schema.pick({
  placement: true,
  engineeringProcessName: true,
  basisSuperseded: true,
}).strip();
export interface RiskRecordCatalogItemView extends RiskPlacement {
  readonly processNodeName?: string;
  readonly riskRecordRef: KindRef;
  readonly processNodeId: string;
  readonly riskEventSummary: string;
  readonly compositeConfidence: CompositeConfidenceView;
  readonly acceptanceKind: string;
  readonly supersededBy?: KindRef;
}

export interface RiskRecordCatalogPageView {
  readonly items: RiskRecordCatalogItemView[];
  readonly nextCursor?: string;
}

export const listRiskRecords = async (
  projectId: string,
  options: {
    readonly unit?: EvaluationUnitRefV1 | undefined;
    readonly cursor?: string;
    readonly pageSize?: number;
    readonly processNodeId?: string;
    readonly acceptanceKind?: string;
    readonly identificationRunRef?: KindRef;
  } = {},
  signal?: AbortSignal,
): Promise<RiskRecordCatalogPageView> => {
  const pageSize =
    options.pageSize === undefined ? 50 : Math.max(1, Math.min(50, Math.floor(options.pageSize)));
  const result = asRecord(
    await submitQuery({
      projectId,
      branch: "risk-identification.record-catalog",
      ...(options.unit ? { unit: options.unit } : {}),
      payload: {
        pageSize,
        ...(options.cursor === undefined ? {} : { cursor: options.cursor }),
        ...(options.processNodeId === undefined ? {} : { processNodeId: options.processNodeId }),
        ...(options.acceptanceKind === undefined ? {} : { acceptanceKind: options.acceptanceKind }),
        ...(options.identificationRunRef === undefined
          ? {}
          : { identificationRunRef: options.identificationRunRef }),
      },
      ...(signal === undefined ? {} : { signal }),
    }),
  );
  if (result.kind !== "record-catalog") throw drift();
  return {
    items: asArray(result.items).map((item) => {
      const record = asRecord(item);
      return {
        ...riskPlacement.parse(record),
        riskRecordRef: asKindRef(record.riskRecordRef),
        processNodeId: asString(record.processNodeId),
        riskEventSummary: asString(record.riskEventSummary),
        ...(record.processNodeName === undefined
          ? {}
          : { processNodeName: asString(record.processNodeName) }),
        compositeConfidence: asCompositeConfidence(record.compositeConfidence),
        acceptanceKind: asString(record.acceptanceKind),
        ...(record.supersededBy === undefined
          ? {}
          : { supersededBy: asKindRef(record.supersededBy) }),
      };
    }),
    ...(result.nextCursor === undefined ? {} : { nextCursor: asString(result.nextCursor) }),
  };
};

export interface RiskElementRelationView {
  readonly sourceElement: string;
  readonly relation: string;
  readonly targetElement: string;
}

/** C01 七字段正文原样只读：不改写识别事实。 */
export interface RiskRecordBodyView {
  readonly processNodeId: string;
  readonly riskSource: string;
  readonly riskFactor: string;
  readonly riskEvent: string;
  readonly riskElementRelations: RiskElementRelationView[];
  readonly evidenceLocator: { readonly sourceSegmentId: string };
  readonly modelConfidence: number;
}

export interface RiskRecordDetailView extends RiskPlacement {
  readonly processNodeName?: string;
  readonly riskRecordRef: KindRef;
  readonly record: RiskRecordBodyView;
  readonly riskMechanismEntryIds: string[];
  /** 冻结机理上下文直接采用公共判别联合：ready 携精确发布引用，unavailable 只携安全错误。 */
  readonly riskMechanismContext: RiskRecordReadSuccessV1["riskMechanismContext"];
  readonly sourceSegmentIds: string[];
  readonly evidenceReferences: EvidenceReferenceView[];
  readonly compositeConfidence: CompositeConfidenceView;
  /** 验收决定引用：自动路线为 route-decision，人工路线为 review-decision。 */
  readonly acceptanceDecisionRef: KindRef;
  readonly identificationRunRef: KindRef;
  readonly supersededBy?: KindRef;
  readonly auditTrailRef: KindRef;
}

/**
 * 风险记录详情身份：精确记录引用与裸记录标识互斥二选一（契约 `risk-identification.record-read`）。
 * 裸标识由所属读面按当前权限窄解析到唯一登记版本，调用方据此把精确版本写回 URL。
 */
export type RiskRecordIdentity =
  { readonly riskRecordRef: KindRef } | { readonly riskRecordId: string };

/** 冻结机理上下文按公共结果 schema 解码，不复制 ModuleError/发布引用 DTO。 */
const asRiskMechanismContext = (
  value: unknown,
): RiskRecordReadSuccessV1["riskMechanismContext"] => {
  const parsed = RiskRecordReadSuccessV1Schema.shape.riskMechanismContext.safeParse(value);
  if (!parsed.success) throw drift();
  return parsed.data;
};

export const readRiskRecord = async (
  projectId: string,
  identity: RiskRecordIdentity,
  signal?: AbortSignal,
): Promise<RiskRecordDetailView> => {
  const result = asRecord(
    await submitQuery({
      projectId,
      branch: "risk-identification.record-read",
      payload:
        "riskRecordRef" in identity
          ? { riskRecordRef: identity.riskRecordRef }
          : { riskRecordId: identity.riskRecordId },
      ...(signal === undefined ? {} : { signal }),
    }),
  );
  if (result.kind !== "record-read") throw drift();
  const record = asRecord(result.record);
  const locator = asRecord(record.evidenceLocator);
  return {
    ...riskPlacement.parse(result),
    ...(result.processNodeName === undefined
      ? {}
      : { processNodeName: asString(result.processNodeName) }),
    riskRecordRef: asKindRef(result.riskRecordRef),
    record: {
      processNodeId: asString(record.processNodeId),
      riskSource: asString(record.riskSource),
      riskFactor: asString(record.riskFactor),
      riskEvent: asString(record.riskEvent),
      riskElementRelations: asArray(record.riskElementRelations).map((relation) => {
        const entry = asRecord(relation);
        return {
          sourceElement: asString(entry.sourceElement),
          relation: asString(entry.relation),
          targetElement: asString(entry.targetElement),
        };
      }),
      evidenceLocator: { sourceSegmentId: asString(locator.sourceSegmentId) },
      modelConfidence: asNumber(record.modelConfidence),
    },
    riskMechanismEntryIds: asStringArray(result.riskMechanismEntryIds),
    riskMechanismContext: asRiskMechanismContext(result.riskMechanismContext),
    sourceSegmentIds: asStringArray(result.sourceSegmentIds),
    evidenceReferences: asEvidenceList(result.evidenceReferences),
    compositeConfidence: asCompositeConfidence(result.compositeConfidence),
    acceptanceDecisionRef: asKindRef(result.acceptanceDecisionRef),
    identificationRunRef: asKindRef(result.identificationRunRef),
    ...(result.supersededBy === undefined ? {} : { supersededBy: asKindRef(result.supersededBy) }),
    auditTrailRef: asKindRef(result.auditTrailRef),
  };
};

export const readDecisionQueue = async (
  projectId: string,
  filter: { approvalPoint?: string; cursor?: string },
  signal: AbortSignal,
  unit?: StartAssessmentInput["unit"],
) =>
  DecisionQueuePageV1Schema.parse(
    await submitQuery({
      projectId,
      branch: "review-audit.read",
      payload: { kind: "decision-queue", ...filter },
      ...(unit ? { unit } : {}),
      signal,
    }),
  );

export const readApprovalDetail = async (
  projectId: string,
  reference: VersionRef,
  signal: AbortSignal,
) => {
  const result = await submitQuery({
    projectId,
    branch: "review-audit.read",
    payload: {
      kind: "submission-detail",
      approvalSubmissionRef: { kind: "approval-submission", reference },
    },
    signal,
  });
  const historical = HistoricalReviewV1Schema.safeParse(result);
  const detail = historical.success
    ? historical.data
    : ApprovalSubmissionDetailV1Schema.parse(result);
  const actual =
    detail.kind === "historical-review"
      ? detail.reviewTaskRef.reference
      : detail.approvalSubmissionRef.reference;
  if (
    detail.projectId !== projectId ||
    actual.entityId !== reference.entityId ||
    actual.versionId !== reference.versionId
  )
    throw drift();
  return detail;
};

export const readApprovalSubmission = async (
  projectId: string,
  reference: VersionRef,
  signal: AbortSignal,
) => {
  const detail = await readApprovalDetail(projectId, reference, signal);
  if (detail.kind !== "submission-detail") throw drift();
  return detail;
};

const responseReceipt = (ref: unknown, pending: unknown = undefined) => {
  if (pending !== undefined && pending !== true) throw drift();
  return { resultRef: asContractReference(ref), followUpPending: pending === true };
};

export const sendApproval = async (
  request: PreparedCommandV1,
  onCalibrationPending?: (ref: KindRef) => void,
) => {
  const result = asRecord(unwrapQueryResult(await sendPreparedCommand(request)));
  if (result.kind === "withdrawn" || result.kind === "resubmitted") {
    const { kind, reference } = ApprovalSubmissionRefV1Schema.parse(result.approvalSubmissionRef);
    return responseReceipt({ kind, reference });
  }
  if (
    request.branch === "warning-response.approve-calibration" ||
    request.branch === "warning-response.return-calibration"
  ) {
    const { targetRef } = ApprovalSubmissionRefV1Schema.parse(result.approvalSubmissionRef);
    const outcome = asRecord(request.envelope.payload.decision).kind;
    if (
      outcome !== "approve-draft-creation" &&
      outcome !== "reject" &&
      outcome !== "return-for-revision"
    )
      throw drift();
    try {
      return responseReceipt(
        await sendCalibrationOutcome(
          prepareCalibrationOutcome(
            request.projectId,
            targetRef,
            asKindRef(result.approvalDecisionRef),
            outcome,
          ),
        ),
      );
    } catch (error) {
      onCalibrationPending?.(targetRef);
      throw error;
    }
  }
  return responseReceipt(
    result.approvalDecisionRef ?? result.routeDecisionRef,
    result.followUpPending,
  );
};

// ------------------------------------------------------------------ 投影类型化读取（追溯链 / 关联图 / 运行记录页）

export interface TraceLinkItemView {
  readonly fromRef: KindRef;
  readonly toRef: KindRef;
  readonly relation: string;
  readonly evidenceLocator?: { readonly sourceSegmentId: string };
}

/** trace-link 条目白名单解码；非链边条目返回 null，形状漂移收敛为 TERMINAL_FAILURE。 */
const asTraceLinkItem = (item: ProjectionItemView): TraceLinkItemView | null => {
  if (item.kind !== "trace-link") return null;
  const locator =
    item.evidenceLocator === undefined
      ? undefined
      : { sourceSegmentId: asString(asRecord(item.evidenceLocator).sourceSegmentId) };
  return {
    fromRef: asKindRef(item.fromRef),
    toRef: asKindRef(item.toRef),
    relation: asString(item.relation),
    ...(locator === undefined ? {} : { evidenceLocator: locator }),
  };
};

/** 投影页面上限保护：越界不再续页，收敛为 TERMINAL_FAILURE 而非呈现截断结果。 */
const PROJECTION_MAX_ITEMS = 1000;

/** 沿游标读尽投影条目（每页 50，服务端有界；客户端总量越界显式失败，不呈现伪完整集）。 */
const readProjectionItems = async (
  projectId: string,
  queryType: "trace-chain" | "association-graph" | "risk-overview",
  firstPayload: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<ProjectionItemView[]> => {
  const registered = asRecord(
    await submitQuery({
      projectId,
      branch: "projection.query",
      payload: firstPayload,
      ...(signal === undefined ? {} : { signal }),
    }),
  );
  const queryResultRef = asQueryResultRef(registered.queryResultRef);
  const items: ProjectionItemView[] = [];
  let cursor: string | undefined;
  for (;;) {
    const page = asRecord(
      await submitQuery({
        projectId,
        branch: "projection.result-read",
        payload: {
          queryResultRef,
          limit: 50,
          ...(cursor === undefined ? {} : { cursor }),
        },
        ...(signal === undefined ? {} : { signal }),
      }),
    );
    if (page.kind !== "page" || asString(page.queryType) !== queryType) throw drift();
    items.push(...asArray(page.items).map((item) => asRecord(item) as ProjectionItemView));
    if (items.length > PROJECTION_MAX_ITEMS) throw drift();
    cursor = page.nextCursor === undefined ? undefined : asString(page.nextCursor);
    if (cursor === undefined) return items;
  }
};

/** 证据追溯链：登记 trace-chain 投影查询后读尽可证明链边（类型化解码）。 */
export const readTraceChainLinks = async (
  projectId: string,
  subjectRef: KindRef,
  signal?: AbortSignal,
): Promise<TraceLinkItemView[]> =>
  (
    await readProjectionItems(
      projectId,
      "trace-chain",
      { queryType: "trace-chain", subjectRef },
      signal,
    )
  ).flatMap((item) => {
    const link = asTraceLinkItem(item);
    return link === null ? [] : [link];
  });

/** 关联图：登记 association-graph 投影查询后读尽可证明链边（类型化解码）。 */
export const readAssociationGraphLinks = async (
  projectId: string,
  subjectRef: KindRef,
  signal?: AbortSignal,
): Promise<TraceLinkItemView[]> =>
  (
    await readProjectionItems(
      projectId,
      "association-graph",
      { queryType: "association-graph", subjectRef },
      signal,
    )
  ).flatMap((item) => {
    const link = asTraceLinkItem(item);
    return link === null ? [] : [link];
  });

export interface RunSummaryItemView {
  readonly workflowRunRef: KindRef;
  readonly parentRunRef?: KindRef;
  readonly status: string;
  readonly entryIdentity: VersionRef;
  readonly auditTrailRef: KindRef;
}

const asRunSummaryItem = (item: ProjectionItemView): RunSummaryItemView | null => {
  if (item.kind !== "run-summary") return null;
  return {
    workflowRunRef: asKindRef(item.workflowRunRef),
    ...(item.parentRunRef === undefined ? {} : { parentRunRef: asKindRef(item.parentRunRef) }),
    status: asString(item.status),
    entryIdentity: asVersionRef(item.entryIdentity),
    auditTrailRef: asKindRef(item.auditTrailRef),
  };
};

export interface RiskOverviewRunPageView {
  readonly items: readonly RunSummaryItemView[];
  readonly queryResultRef: QueryResultRefView;
  readonly nextCursor?: string;
}

/**
 * P-OV-01 原 C31 投影的单页读取：登记 risk-overview 投影查询后按 `limit` 取一页，
 * 原样保留 queryResultRef 与 nextCursor。页面按页推进，不读尽投影也不在页面上重新聚合。
 */
export const readRiskOverviewRunPage = async (
  projectId: string,
  projectRevisionRef: KindRef,
  input: {
    readonly unit?: EvaluationUnitRefV1 | undefined;
    readonly queryResultRef?: QueryResultRefView;
    readonly cursor?: string;
    readonly limit?: number;
  } = {},
  signal?: AbortSignal,
): Promise<RiskOverviewRunPageView> => {
  // 续页复用原 queryResultRef：重新登记会得到另一个查询身份，等于丢掉原投影口径。
  const queryResultRef =
    input.queryResultRef ??
    asQueryResultRef(
      asRecord(
        await submitQuery({
          projectId,
          branch: "projection.query",
          ...(input.unit ? { unit: input.unit } : {}),
          payload: { queryType: "risk-overview", projectRevisionRef },
          ...(signal === undefined ? {} : { signal }),
        }),
      ).queryResultRef,
    );
  const page = asRecord(
    await submitQuery({
      projectId,
      branch: "projection.result-read",
      payload: {
        queryResultRef,
        limit: input.limit ?? 50,
        ...(input.cursor === undefined ? {} : { cursor: input.cursor }),
      },
      ...(signal === undefined ? {} : { signal }),
    }),
  );
  if (page.kind !== "page") throw drift();
  return {
    items: asArray(page.items)
      .map((item) => asRunSummaryItem(asRecord(item) as ProjectionItemView))
      .filter((item): item is RunSummaryItemView => item !== null),
    queryResultRef,
    ...(page.nextCursor === undefined ? {} : { nextCursor: asString(page.nextCursor) }),
  };
};

// ============================================================================
// 风险态势仪表盘读面（design D-02、D-09）
//
// 一次请求返回六个来源的有限摘要与一页变化。解码直接用 contracts 的 success
// Schema：六个来源联合手写解码会退化成第二套契约；形状漂移统一收敛为 TERMINAL_FAILURE。
// ============================================================================

export interface RiskDashboardReadInputV1 {
  readonly unit?: EvaluationUnitRefV1;
  readonly spatialScopeRef?: SpatialScopeRefV1;
  readonly timelinePageSize?: number;
  readonly timelineCursor?: string;
}

export const readRiskDashboard = async (
  projectId: string,
  input: RiskDashboardReadInputV1 = {},
  signal?: AbortSignal,
): Promise<RiskDashboardReadSuccessV1> => {
  const parsed = RiskDashboardReadSuccessV1Schema.safeParse(
    await submitQuery({
      projectId,
      branch: "projection.dashboard-read",
      ...(input.unit ? { unit: input.unit } : {}),
      payload: {
        ...(input.spatialScopeRef === undefined ? {} : { spatialScopeRef: input.spatialScopeRef }),
        ...(input.timelinePageSize === undefined
          ? {}
          : { timelinePageSize: input.timelinePageSize }),
        ...(input.timelineCursor === undefined ? {} : { timelineCursor: input.timelineCursor }),
      },
      ...(signal === undefined ? {} : { signal }),
    }),
  );
  if (!parsed.success) throw drift();
  return parsed.data;
};

// ============================================================================
// C34 风险评估读面（design D-04、D-05）
//
// 每个操作一个显式返回类型：页面拿到的是已解码事实，不是需要自己再判断形状的
// unknown。形状漂移统一收敛为 TERMINAL_FAILURE，页面据此进入失败态，不用半个结果渲染。
// 事实一律带精确版本，解码后不得丢弃 version。
// ============================================================================

const C34_ASSESSMENT_READ_BRANCH = "risk-assessment.read" as const;

/** 动作可用性四态：`hidden` 不渲染，`denied` 置灰，`business-unavailable` 呈现原因。 */
export type ReadActionAvailability = "allowed" | "denied" | "business-unavailable" | "hidden";

const READ_ACTION_AVAILABILITIES: readonly ReadActionAvailability[] = [
  "allowed",
  "denied",
  "business-unavailable",
  "hidden",
];

export interface ReadActionView {
  readonly branch: string;
  readonly availability: ReadActionAvailability;
  readonly reasonCode?: string;
}

const asActions = (value: unknown): ReadActionView[] =>
  asArray(value).map((item) => {
    const record = asRecord(item);
    const availability = asString(record.availability);
    if (!READ_ACTION_AVAILABILITIES.includes(availability as ReadActionAvailability)) throw drift();
    return {
      branch: asString(record.branch),
      availability: availability as ReadActionAvailability,
      ...(record.reasonCode === undefined ? {} : { reasonCode: asString(record.reasonCode) }),
    };
  });

/** 写动作门控：`allowed` 才可渲染为可提交控件，其余给出原因而不渲染为可用按钮。 */
export const actionAvailability = (
  actions: readonly ReadActionView[],
  branch: string,
): ReadActionAvailability | null =>
  actions.find((action) => action.branch === branch)?.availability ?? null;

/**
 * 页面读到的精确引用进入确认摘要前的唯一校验口。
 *
 * 页面不自己拼 kind 字符串：契约联合才是判别来源，形状漂移在边界收敛为 TERMINAL_FAILURE。
 */
export const asContractReference = (value: unknown): ContractReferenceV1 => {
  const parsed = ContractReferenceV1Schema.safeParse(value);
  if (!parsed.success) throw drift();
  return parsed.data;
};

/** 只读游标是不透明串：页面原样回传，不解析、不改写。 */
const asCursor = (value: unknown): { readonly nextCursor?: string } =>
  value === undefined ? {} : { nextCursor: asString(value) };

const asConfigRef = (value: unknown): VersionRef => asVersionRef(value);

/** 决策工件七项原引用：页面只展示，不用当前配置替换历史引用。 */
export type AssessmentConfigurationRefKeyV1 =
  | "indicatorSystemRef"
  | "indicatorFieldMappingRef"
  | "weightSetRef"
  | "scoringStrategyRef"
  | "riskAcceptanceThresholdRef"
  | "monitoringWarningThresholdRef"
  | "jointTriggerPolicyRef";

export type AssessmentConfigurationRefsView = Readonly<
  Record<AssessmentConfigurationRefKeyV1, VersionRef>
>;

const asConfigurationRefs = (value: unknown): AssessmentConfigurationRefsView => {
  const record = asRecord(value);
  return {
    indicatorSystemRef: asConfigRef(record.indicatorSystemRef),
    indicatorFieldMappingRef: asConfigRef(record.indicatorFieldMappingRef),
    weightSetRef: asConfigRef(record.weightSetRef),
    scoringStrategyRef: asConfigRef(record.scoringStrategyRef),
    riskAcceptanceThresholdRef: asConfigRef(record.riskAcceptanceThresholdRef),
    monitoringWarningThresholdRef: asConfigRef(record.monitoringWarningThresholdRef),
    jointTriggerPolicyRef: asConfigRef(record.jointTriggerPolicyRef),
  };
};

export interface RiskMatrixPlotView {
  readonly riskMatrixRef: VersionRef;
  readonly possibilityBandId: string;
  readonly consequenceBandId: string;
  readonly riskLevelId: string;
  readonly riskLevelOrdinal: number;
}

const asMatrixPlot = (value: unknown): RiskMatrixPlotView => {
  const record = asRecord(value);
  return {
    riskMatrixRef: asConfigRef(record.riskMatrixRef),
    possibilityBandId: asString(record.possibilityBandId),
    consequenceBandId: asString(record.consequenceBandId),
    riskLevelId: asString(record.riskLevelId),
    riskLevelOrdinal: asNumber(record.riskLevelOrdinal),
  };
};

export interface PendingRiskItemView {
  readonly riskEventSummary?: string;
  readonly riskInput: KindRef;
  readonly spatialScopeRefs: readonly KindRef[];
  readonly assessmentState: string;
  readonly lastAssessmentRecordRef?: KindRef;
  readonly evidenceReferences: readonly PersistedEvidenceReference[];
}

const asPendingRiskItem = (value: unknown): PendingRiskItemView => {
  const record = asRecord(value);
  return {
    ...(record.riskEventSummary === undefined
      ? {}
      : { riskEventSummary: asString(record.riskEventSummary) }),
    riskInput: asKindRef(record.riskInput),
    spatialScopeRefs: asArray(record.spatialScopeRefs).map(asKindRef),
    assessmentState: asString(record.assessmentState),
    ...(record.lastAssessmentRecordRef === undefined
      ? {}
      : { lastAssessmentRecordRef: asKindRef(record.lastAssessmentRecordRef) }),
    evidenceReferences: asFrozenEvidence(record.evidenceReferences),
  };
};

export interface AssessmentRecordCatalogItemView {
  readonly riskEventSummary?: string;
  readonly assessmentRecordRef: KindRef;
  readonly riskInput: KindRef;
  readonly entryMode: string;
  readonly previousAssessmentRecordRef?: KindRef;
  readonly occurredAt: string;
  readonly likelihoodScore: number;
  readonly consequenceScore: number;
  readonly riskState: string;
  readonly matrixPlot: RiskMatrixPlotView;
}

const asRecordCatalogItem = (value: unknown): AssessmentRecordCatalogItemView => {
  const record = asRecord(value);
  return {
    assessmentRecordRef: asKindRef(record.assessmentRecordRef),
    ...(record.riskEventSummary === undefined
      ? {}
      : { riskEventSummary: asString(record.riskEventSummary) }),
    riskInput: asKindRef(record.riskInput),
    entryMode: asString(record.entryMode),
    ...(record.previousAssessmentRecordRef === undefined
      ? {}
      : { previousAssessmentRecordRef: asKindRef(record.previousAssessmentRecordRef) }),
    occurredAt: asString(record.occurredAt),
    likelihoodScore: asNumber(record.likelihoodScore),
    consequenceScore: asNumber(record.consequenceScore),
    riskState: asString(record.riskState),
    matrixPlot: asMatrixPlot(record.matrixPlot),
  };
};

export interface ReassessmentHistoryItemView extends AssessmentRecordCatalogItemView {
  readonly reason?: string;
  readonly changedInputRefs: readonly ContractReferenceV1[];
}

const asReassessmentHistoryItem = (value: unknown): ReassessmentHistoryItemView => ({
  ...asRecordCatalogItem(value),
  ...(asRecord(value).reason === undefined ? {} : { reason: asString(asRecord(value).reason) }),
  changedInputRefs: asArray(asRecord(value).changedInputRefs).map(asContractReference),
});

export interface AssessmentIndicatorExplanationView {
  readonly indicatorId: string;
  readonly name?: string;
  readonly actualValue: unknown;
  readonly canonicalValue?: string;
  readonly originalScoringCandidate?: {
    readonly candidateRef: KindRef;
    readonly status: "scored" | "insufficient-evidence";
    readonly levelId?: string;
    readonly baseScore?: number;
    readonly reason: string;
  };
  readonly judgment?: {
    readonly levelId: string;
    readonly reason: string;
    readonly valueOrigin: "judgment" | "estimate";
    readonly candidateRef: KindRef;
    readonly acceptedScoringRef: KindRef;
    readonly agentTaskId: string;
    readonly reviewDecisionRef?: KindRef;
    readonly approvalDecisionRef?: KindRef;
  };
  readonly canonicalUnit?: string;
  readonly sourceReferences: readonly KindRef[];
  readonly evidenceReferences: readonly PersistedEvidenceReference[];
  readonly ruleId: string;
  readonly ruleVersion: VersionRef;
  readonly grade: string;
  readonly baseScore: string;
}

const asJudgment = (
  value: unknown,
): NonNullable<AssessmentIndicatorExplanationView["judgment"]> => {
  const item = asRecord(value);
  if (item.valueOrigin !== "judgment" && item.valueOrigin !== "estimate") throw drift();
  return {
    levelId: asString(item.levelId),
    reason: asString(item.reason),
    valueOrigin: item.valueOrigin,
    candidateRef: asKindRef(item.candidateRef),
    acceptedScoringRef: asKindRef(item.acceptedScoringRef),
    agentTaskId: asString(item.agentTaskId),
    ...(item.approvalDecisionRef === undefined
      ? {}
      : { approvalDecisionRef: asKindRef(item.approvalDecisionRef) }),
    ...(item.reviewDecisionRef === undefined
      ? {}
      : { reviewDecisionRef: asKindRef(item.reviewDecisionRef) }),
  };
};
const asIndicatorExplanation = (value: unknown): AssessmentIndicatorExplanationView => {
  const record = asRecord(value);
  const original =
    record.originalScoringCandidate === undefined
      ? undefined
      : asRecord(record.originalScoringCandidate);
  if (
    original !== undefined &&
    original.status !== "scored" &&
    original.status !== "insufficient-evidence"
  )
    throw drift();
  return {
    indicatorId: asString(record.indicatorId),
    ...(original === undefined
      ? {}
      : {
          originalScoringCandidate: {
            candidateRef: asKindRef(original.candidateRef),
            status: original.status as "scored" | "insufficient-evidence",
            reason: asString(original.reason),
            ...(original.levelId === undefined ? {} : { levelId: asString(original.levelId) }),
            ...(original.baseScore === undefined
              ? {}
              : { baseScore: asNumber(original.baseScore) }),
          },
        }),
    ...(record.name === undefined ? {} : { name: asString(record.name) }),
    actualValue: record.actualValue,
    ...(record.canonicalValue === undefined
      ? {}
      : { canonicalValue: asString(record.canonicalValue) }),
    ...(record.judgment === undefined ? {} : { judgment: asJudgment(record.judgment) }),
    ...(record.canonicalUnit === undefined
      ? {}
      : { canonicalUnit: asString(record.canonicalUnit) }),
    sourceReferences: asArray(record.sourceReferences).map(asKindRef),
    evidenceReferences: asFrozenEvidence(record.evidenceReferences),
    ruleId: asString(record.ruleId),
    ruleVersion: asConfigRef(record.ruleVersion),
    grade: asString(record.grade),
    baseScore: asString(record.baseScore),
  };
};

export interface AssessmentAxisView {
  readonly strategy: string;
  readonly score: string;
  readonly publicScore: number;
  readonly weightSetRef?: VersionRef;
  readonly contributions: readonly {
    readonly indicatorId: string;
    readonly baseScore: string;
    readonly weightedScore: string;
    readonly basisPoints?: number;
  }[];
}

const asAxis = (value: unknown): AssessmentAxisView => {
  const record = asRecord(value);
  return {
    strategy: asString(record.strategy),
    score: asString(record.score),
    publicScore: asNumber(record.publicScore),
    ...(record.weightSetRef === undefined
      ? {}
      : { weightSetRef: asConfigRef(record.weightSetRef) }),
    contributions: asArray(record.contributions).map((item) => {
      const contribution = asRecord(item);
      return {
        indicatorId: asString(contribution.indicatorId),
        baseScore: asString(contribution.baseScore),
        weightedScore: asString(contribution.weightedScore),
        ...(contribution.basisPoints === undefined
          ? {}
          : { basisPoints: asNumber(contribution.basisPoints) }),
      };
    }),
  };
};

export interface AssessmentTriggerFactView {
  readonly triggerType: string;
  readonly indicatorItem: string;
  readonly actualValue?: unknown;
  readonly thresholdId?: string;
  readonly thresholdValue?: string;
  readonly jointRuleId?: string;
  readonly evidenceReferences: readonly PersistedEvidenceReference[];
}

const asTriggerFact = (value: unknown): AssessmentTriggerFactView => {
  const record = asRecord(value);
  return {
    triggerType: asString(record.triggerType),
    indicatorItem: asString(record.indicatorItem),
    ...(record.actualValue === undefined ? {} : { actualValue: record.actualValue }),
    ...(record.thresholdId === undefined ? {} : { thresholdId: asString(record.thresholdId) }),
    ...(record.thresholdValue === undefined
      ? {}
      : { thresholdValue: asString(record.thresholdValue) }),
    ...(record.jointRuleId === undefined ? {} : { jointRuleId: asString(record.jointRuleId) }),
    evidenceReferences: asFrozenEvidence(record.evidenceReferences),
  };
};

const submitAssessmentRead = async (
  projectId: string,
  payload: Record<string, unknown>,
  signal?: AbortSignal,
  unit?: EvaluationUnitRefV1,
): Promise<Record<string, unknown>> =>
  asRecord(
    await submitQuery({
      projectId,
      branch: C34_ASSESSMENT_READ_BRANCH,
      ...(unit ? { unit } : {}),
      payload,
      ...(signal === undefined ? {} : { signal }),
    }),
  );

export interface PendingCatalogView {
  readonly kind: "pending-catalog";
  readonly actorId: string;
  readonly items: readonly PendingRiskItemView[];
  readonly nextCursor?: string;
  readonly actions: readonly ReadActionView[];
}

/** P-RA-01 待评估风险目录：按风险输入分页，游标原样续页。 */
export const readPendingRiskCatalog = async (
  projectId: string,
  input: {
    readonly unit?: EvaluationUnitRefV1 | undefined;
    readonly riskInputKind: "risk-record" | "external-risk-event";
    readonly spatialScopeRef?: KindRef;
    readonly pageSize?: number;
    readonly cursor?: string;
  },
  signal?: AbortSignal,
): Promise<PendingCatalogView> => {
  const result = await submitAssessmentRead(
    projectId,
    {
      operation: "pending-catalog",
      riskInputKind: input.riskInputKind,
      ...(input.spatialScopeRef === undefined ? {} : { spatialScopeRef: input.spatialScopeRef }),
      ...(input.pageSize === undefined ? {} : { pageSize: input.pageSize }),
      ...(input.cursor === undefined ? {} : { cursor: input.cursor }),
    },
    signal,
    input.unit,
  );
  if (result.kind !== "pending-catalog") throw drift();
  return {
    kind: "pending-catalog",
    actorId: asString(result.actorId),
    items: asArray(result.items).map(asPendingRiskItem),
    ...asCursor(result.nextCursor),
    actions: asActions(result.actions),
  };
};

export interface ApplicabilityCatalogItemView {
  readonly recordedAt?: string;
  readonly snapshotRef: KindRef;
  readonly metadata: ApplicabilityMetadataView;
}

const asApplicabilityCatalogItem = (value: unknown): ApplicabilityCatalogItemView => {
  const record = asRecord(value);
  return {
    snapshotRef: asKindRef(record.snapshotRef),
    ...(record.recordedAt === undefined ? {} : { recordedAt: asString(record.recordedAt) }),
    metadata: asApplicabilityMetadata(record.metadata),
  };
};

export interface ExternalEventCatalogItemView {
  readonly riskInput: KindRef;
  readonly spatialScopeRef: KindRef;
  readonly sourceVersionRefs: readonly KindRef[];
  readonly evidenceReferences: readonly PersistedEvidenceReference[];
}

const asExternalEventCatalogItem = (value: unknown): ExternalEventCatalogItemView => {
  const record = asRecord(value);
  return {
    riskInput: asKindRef(record.riskInput),
    spatialScopeRef: asKindRef(record.spatialScopeRef),
    sourceVersionRefs: asArray(record.sourceVersionRefs).map(asKindRef),
    evidenceReferences: asFrozenEvidence(record.evidenceReferences),
  };
};

/**
 * 部署注入的运行策略：不存在合格配置时为 unavailable，页面不得替用户补默认引用，
 * 也不得在没有精确版本的情况下启动。
 */
export interface EntryContextView {
  readonly kind: "entry-context";
  readonly actorId: string;
  readonly projectId: string;
  readonly projectRevisionRef: KindRef;
  readonly spatialScopeRef: KindRef;
  readonly riskInput?: KindRef;
  readonly applicabilityItems: readonly ApplicabilityCatalogItemView[];
  readonly externalEventItems: readonly ExternalEventCatalogItemView[];
  readonly applicabilityNextCursor?: string;
  readonly externalEventNextCursor?: string;
  readonly preparationMissingKinds: readonly string[];
  readonly actions: readonly ReadActionView[];
}

/** P-RA-02 启动入口上下文：两个独立目录各自游标，不合成一个列表。 */
export const readAssessmentEntryContext = async (
  projectId: string,
  input: {
    readonly unit?: EvaluationUnitRefV1 | undefined;
    readonly projectRevisionRef: KindRef;
    readonly spatialScopeRef: KindRef;
    readonly riskInput?: KindRef;
    readonly pageSize?: number;
    readonly applicabilityCursor?: string;
    readonly externalEventCursor?: string;
  },
  signal?: AbortSignal,
): Promise<EntryContextView> => {
  const result = await submitAssessmentRead(
    projectId,
    {
      operation: "entry-context",
      projectRevisionRef: input.projectRevisionRef,
      spatialScopeRef: input.spatialScopeRef,
      ...(input.riskInput === undefined ? {} : { riskInput: input.riskInput }),
      ...(input.pageSize === undefined ? {} : { pageSize: input.pageSize }),
      ...(input.applicabilityCursor === undefined
        ? {}
        : { applicabilityCursor: input.applicabilityCursor }),
      ...(input.externalEventCursor === undefined
        ? {}
        : { externalEventCursor: input.externalEventCursor }),
    },
    signal,
    input.unit,
  );
  if (result.kind !== "entry-context") throw drift();
  return {
    kind: "entry-context",
    actorId: asString(result.actorId),
    projectId: asString(result.projectId),
    projectRevisionRef: asKindRef(result.projectRevisionRef),
    spatialScopeRef: asKindRef(result.spatialScopeRef),
    ...(result.riskInput === undefined ? {} : { riskInput: asKindRef(result.riskInput) }),
    applicabilityItems: asArray(result.applicabilityItems).map(asApplicabilityCatalogItem),
    externalEventItems: asArray(result.externalEventItems).map(asExternalEventCatalogItem),
    ...(result.applicabilityNextCursor === undefined
      ? {}
      : { applicabilityNextCursor: asString(result.applicabilityNextCursor) }),
    ...(result.externalEventNextCursor === undefined
      ? {}
      : { externalEventNextCursor: asString(result.externalEventNextCursor) }),
    preparationMissingKinds:
      result.preparationMissingKinds === undefined
        ? []
        : asArray(result.preparationMissingKinds).map(asString),
    actions: asActions(result.actions),
  };
};

export interface RecordCatalogView {
  readonly kind: "record-catalog";
  readonly actorId: string;
  readonly items: readonly AssessmentRecordCatalogItemView[];
  readonly nextCursor?: string;
  readonly actions: readonly ReadActionView[];
}

/** P-RA-04 评估记录目录：条目只含摘要与冻结落点，正文由 record-read 解释。 */
export const readAssessmentRecordCatalog = async (
  projectId: string,
  input: {
    readonly unit?: EvaluationUnitRefV1 | undefined;
    readonly riskInput?: KindRef;
    readonly entryMode?: string;
    readonly riskMatrixVersion?: VersionRef;
    readonly spatialScopeRef?: KindRef;
    readonly pageSize?: number;
    readonly cursor?: string;
  },
  signal?: AbortSignal,
): Promise<RecordCatalogView> => {
  const result = await submitAssessmentRead(
    projectId,
    {
      operation: "record-catalog",
      ...(input.riskInput === undefined ? {} : { riskInput: input.riskInput }),
      ...(input.entryMode === undefined ? {} : { entryMode: input.entryMode }),
      ...(input.riskMatrixVersion === undefined
        ? {}
        : { riskMatrixVersion: input.riskMatrixVersion }),
      ...(input.spatialScopeRef === undefined ? {} : { spatialScopeRef: input.spatialScopeRef }),
      ...(input.pageSize === undefined ? {} : { pageSize: input.pageSize }),
      ...(input.cursor === undefined ? {} : { cursor: input.cursor }),
    },
    signal,
    input.unit,
  );
  if (result.kind !== "record-catalog") throw drift();
  return {
    kind: "record-catalog",
    actorId: asString(result.actorId),
    items: asArray(result.items).map(asRecordCatalogItem),
    ...asCursor(result.nextCursor),
    actions: asActions(result.actions),
  };
};

export interface ReassessmentHistoryView {
  readonly kind: "reassessment-history";
  readonly actorId: string;
  readonly items: readonly ReassessmentHistoryItemView[];
  readonly nextCursor?: string;
  readonly actions: readonly ReadActionView[];
}

/** P-RA-07 重评历史：原因与变化引用取登记的入口事实，页面不自己推断变化。 */
export const readReassessmentHistory = async (
  projectId: string,
  input: {
    readonly unit?: EvaluationUnitRefV1 | undefined;
    readonly riskInput: KindRef;
    readonly spatialScopeRef?: KindRef;
    readonly pageSize?: number;
    readonly cursor?: string;
  },
  signal?: AbortSignal,
): Promise<ReassessmentHistoryView> => {
  const result = await submitAssessmentRead(
    projectId,
    {
      operation: "reassessment-history",
      riskInput: input.riskInput,
      ...(input.spatialScopeRef === undefined ? {} : { spatialScopeRef: input.spatialScopeRef }),
      ...(input.pageSize === undefined ? {} : { pageSize: input.pageSize }),
      ...(input.cursor === undefined ? {} : { cursor: input.cursor }),
    },
    signal,
    input.unit,
  );
  if (result.kind !== "reassessment-history") throw drift();
  return {
    kind: "reassessment-history",
    actorId: asString(result.actorId),
    items: asArray(result.items).map(asReassessmentHistoryItem),
    ...asCursor(result.nextCursor),
    actions: asActions(result.actions),
  };
};

export interface AssessmentRecordView {
  readonly kind: "record-read";
  readonly actorId: string;
  /** 评估记录正文按领域唯一 Schema 解码，页面不另写字段镜像。 */
  readonly record: RiskAssessmentRecord;
  readonly assessmentRecordRef: KindRef;
  readonly preparationSnapshotRef: KindRef;
  readonly inputSnapshotRef: KindRef;
  readonly entryMode: string;
  readonly previousAssessmentRecordRef?: KindRef;
  readonly reassessmentReason?: string;
  readonly changedInputRefs: readonly ContractReferenceV1[];
  /** 冻结适用性三维度：取该记录保存的适用性元数据快照。 */
  readonly applicability: ApplicabilityMetadataView;
  readonly configurationRefs: AssessmentConfigurationRefsView;
  readonly indicators: readonly AssessmentIndicatorExplanationView[];
  readonly axes: {
    readonly possibility: AssessmentAxisView;
    readonly consequence: AssessmentAxisView;
  };
  readonly matrixPlot: RiskMatrixPlotView;
  readonly triggerFacts: readonly AssessmentTriggerFactView[];
  readonly evidenceReferences: readonly PersistedEvidenceReference[];
  readonly auditTrailRef: KindRef;
  readonly actions: readonly ReadActionView[];
}

/** P-RA-05 评估记录精确读：指标解释、轴贡献与落点都来自该记录保存的引用。 */
export const readAssessmentRecord = async (
  projectId: string,
  assessmentRecordRef: KindRef,
  signal?: AbortSignal,
  unit?: EvaluationUnitRefV1,
): Promise<AssessmentRecordView> => {
  const result = await submitAssessmentRead(
    projectId,
    { operation: "record-read", assessmentRecordRef },
    signal,
    unit,
  );
  if (result.kind !== "record-read") throw drift();
  const axes = asRecord(result.axes);
  const record = RiskAssessmentRecordSchema.safeParse(result.record);
  if (!record.success) throw drift();
  return {
    kind: "record-read",
    actorId: asString(result.actorId),
    record: record.data,
    assessmentRecordRef: asKindRef(result.assessmentRecordRef),
    preparationSnapshotRef: asKindRef(result.preparationSnapshotRef),
    inputSnapshotRef: asKindRef(result.inputSnapshotRef),
    entryMode: asString(result.entryMode),
    ...(result.previousAssessmentRecordRef === undefined
      ? {}
      : { previousAssessmentRecordRef: asKindRef(result.previousAssessmentRecordRef) }),
    ...(result.reassessmentReason === undefined
      ? {}
      : { reassessmentReason: asString(result.reassessmentReason) }),
    changedInputRefs: asArray(result.changedInputRefs).map(asContractReference),
    applicability: asApplicabilityMetadata(result.applicability),
    configurationRefs: asConfigurationRefs(result.configurationRefs),
    indicators: asArray(result.indicators).map(asIndicatorExplanation),
    axes: { possibility: asAxis(axes.possibility), consequence: asAxis(axes.consequence) },
    matrixPlot: asMatrixPlot(result.matrixPlot),
    triggerFacts: asArray(result.triggerFacts).map(asTriggerFact),
    evidenceReferences: asFrozenEvidence(result.evidenceReferences),
    auditTrailRef: asKindRef(result.auditTrailRef),
    actions: asActions(result.actions),
  };
};

export interface AssessmentOverviewView {
  readonly kind: "overview";
  readonly actorId: string;
  readonly projectId: string;
  readonly spatialScopeRef?: KindRef;
  readonly recordedAssessmentCount: number;
  readonly riskLevelCounts: readonly { readonly riskLevel: string; readonly count: number }[];
  readonly asOf: string;
  readonly actions: readonly ReadActionView[];
}

/** P-RA-01 评估摘要：只统计已入库记录版本，不声称识别风险总数。 */
export const readAssessmentOverview = async (
  projectId: string,
  input: { readonly projectRevisionRef: KindRef; readonly spatialScopeRef?: KindRef },
  signal?: AbortSignal,
): Promise<AssessmentOverviewView> => {
  const result = await submitAssessmentRead(
    projectId,
    {
      operation: "overview",
      projectRevisionRef: input.projectRevisionRef,
      ...(input.spatialScopeRef === undefined ? {} : { spatialScopeRef: input.spatialScopeRef }),
    },
    signal,
  );
  if (result.kind !== "overview") throw drift();
  return {
    kind: "overview",
    actorId: asString(result.actorId),
    projectId: asString(result.projectId),
    ...(result.spatialScopeRef === undefined
      ? {}
      : { spatialScopeRef: asKindRef(result.spatialScopeRef) }),
    recordedAssessmentCount: asNumber(result.recordedAssessmentCount),
    riskLevelCounts: asArray(result.riskLevelCounts).map((item) => {
      const count = asRecord(item);
      return { riskLevel: asString(count.riskLevel), count: asNumber(count.count) };
    }),
    asOf: asString(result.asOf),
    actions: asActions(result.actions),
  };
};

export interface AssessmentRunView {
  readonly kind: "run-read";
  readonly actorId: string;
  readonly runRef: KindRef;
  readonly entryMode: string;
  readonly status: string;
  readonly waitingRef?: WaitingRefView;
  readonly stage: string;
  readonly graphVersion: VersionRef;
  readonly actorRef: string;
  readonly startedAt: string;
  readonly stateVersion: VersionRef;
  readonly stages: readonly {
    readonly stageCode: string;
    readonly state: string;
    readonly stageResultRef?: KindRef;
  }[];
  readonly resultRefs: readonly KindRef[];
  readonly reviewTaskRefs: readonly KindRef[];
  readonly assessmentRunRefs: readonly KindRef[];
  readonly selectedAssessmentRunRef?: KindRef;
  readonly outcomes?: AssessmentRunOutcomesV1;
  readonly partialStart?: AssessmentRunViewV1["partialStart"];
  readonly partialAssessment?: PartialAssessmentSummaryV1;
  readonly error?: KindRef;
  readonly nextCursor?: string;
  readonly actions: readonly ReadActionView[];
}

export const selectedAssessmentWaiting = (run: AssessmentRunView): WaitingRefView | undefined => {
  const waiting = run.outcomes?.selectedAssessment?.waitingRef;
  return waiting === undefined ? undefined : asWaitingRef(waiting);
};

export const prepareAssessmentPreparationResume = (
  projectId: string,
  input: {
    readonly commandId: string;
    readonly run: AssessmentRunView;
    readonly selectedAssessment?: boolean;
    readonly supplementPreparationRef?: AssessmentPreparationSnapshotRefV1;
  },
): PreparedCommandV1 => {
  const waiting = input.selectedAssessment
    ? selectedAssessmentWaiting(input.run)
    : input.run.waitingRef;
  const preparationRef = waiting?.ref;
  if (waiting?.kind !== "business-preparation" || preparationRef === undefined)
    throw clientError("CONTRACT_INVALID");
  return prepareCommand({
    projectId,
    branch: "risk-assessment.resume-preparation",
    commandId: input.commandId,
    ...(input.supplementPreparationRef
      ? { sourceVersionRefs: selectedAssessmentSources(projectId) }
      : {}),
    payload: {
      workflowRunRef: input.run.runRef,
      expectedStateVersion: input.run.stateVersion.versionId,
      resumeCause: {
        kind: "business-preparation-ready",
        preparationRef,
        ...(input.supplementPreparationRef === undefined
          ? {}
          : { supplementPreparationRef: input.supplementPreparationRef }),
      },
    },
  });
};

export const sendAssessmentPreparationResume = async (
  prepared: PreparedCommandV1,
  signal?: AbortSignal,
): Promise<void> => {
  // 恢复运行的成功终局是 waiting：没有 result，只有缺项与准备引用，两种终局都合法。
  const response = asRecord(await sendPreparedCommand(prepared, signal));
  if (response.kind === "waiting") return;
  unwrapQueryResult(response);
};

/**
 * P-RA-03 运行精确读：父运行可带精确 `assessmentRunRef` 选择空间子运行，
 * 阶段按登记的 stageCode 展示，不把父图 R 阶段改称 A 阶段。
 */
export const readAssessmentRun = async (
  projectId: string,
  input: {
    readonly workflowRunRef: KindRef;
    readonly assessmentRunRef?: KindRef;
    readonly resultCursor?: string;
    readonly reviewTaskCursor?: string;
  },
  signal?: AbortSignal,
): Promise<AssessmentRunView> => {
  const result = await submitAssessmentRead(
    projectId,
    {
      operation: "run-read",
      workflowRunRef: input.workflowRunRef,
      ...(input.assessmentRunRef === undefined ? {} : { assessmentRunRef: input.assessmentRunRef }),
      ...(input.resultCursor === undefined ? {} : { resultCursor: input.resultCursor }),
      ...(input.reviewTaskCursor === undefined ? {} : { reviewTaskCursor: input.reviewTaskCursor }),
    },
    signal,
  );
  if (result.kind !== "run-read") throw drift();
  return {
    kind: "run-read",
    actorId: asString(result.actorId),
    runRef: asKindRef(result.runRef),
    entryMode: asString(result.entryMode),
    status: asString(result.status),
    ...(result.waitingRef === undefined ? {} : { waitingRef: asWaitingRef(result.waitingRef) }),
    stage: asString(result.stage),
    graphVersion: asConfigRef(result.graphVersion),
    actorRef: asString(result.actorRef),
    startedAt: asString(result.startedAt),
    stateVersion: asConfigRef(result.stateVersion),
    stages: asArray(result.stages).map((item) => {
      const stage = asRecord(item);
      return {
        stageCode: asString(stage.stageCode),
        state: asString(stage.state),
        ...(stage.stageResultRef === undefined
          ? {}
          : { stageResultRef: asKindRef(stage.stageResultRef) }),
      };
    }),
    resultRefs: asArray(result.resultRefs).map(asKindRef),
    reviewTaskRefs: asArray(result.reviewTaskRefs).map(asKindRef),
    assessmentRunRefs: asArray(result.assessmentRunRefs).map(asKindRef),
    ...(result.selectedAssessmentRunRef === undefined
      ? {}
      : { selectedAssessmentRunRef: asKindRef(result.selectedAssessmentRunRef) }),
    ...(result.outcomes === undefined
      ? {}
      : { outcomes: AssessmentRunOutcomesV1Schema.parse(result.outcomes) }),
    partialStart: AssessmentRunViewV1Schema.shape.partialStart.parse(result.partialStart),
    ...(result.partialAssessment === undefined
      ? {}
      : { partialAssessment: PartialAssessmentSummaryV1Schema.parse(result.partialAssessment) }),
    ...(result.error === undefined ? {} : { error: asKindRef(result.error) }),
    ...asCursor(result.nextCursor),
    actions: asActions(result.actions),
  };
};

export interface AssessmentResolveView {
  readonly kind: "resolve";
  readonly actorId: string;
  readonly targetKind: "record" | "run";
  readonly assessmentRecordRef?: KindRef;
  readonly workflowRunRef?: KindRef;
  readonly actions: readonly ReadActionView[];
}

/** 只含实体 ID 的书签入口：解析出可见版本，随后由调用方替换 URL。 */
export const readAssessmentResolve = async (
  projectId: string,
  input: {
    readonly entityId: string;
    readonly targetKind: "record" | "run";
    readonly versionId?: string;
  },
  signal?: AbortSignal,
): Promise<AssessmentResolveView> => {
  const result = await submitAssessmentRead(
    projectId,
    {
      operation: "resolve",
      entityId: input.entityId,
      targetKind: input.targetKind,
      ...(input.versionId === undefined ? {} : { versionId: input.versionId }),
    },
    signal,
  );
  if (result.kind !== "resolve") throw drift();
  const targetKind = asString(result.targetKind);
  if (targetKind !== "record" && targetKind !== "run") throw drift();
  return {
    kind: "resolve",
    actorId: asString(result.actorId),
    targetKind,
    ...(result.assessmentRecordRef === undefined
      ? {}
      : { assessmentRecordRef: asKindRef(result.assessmentRecordRef) }),
    ...(result.workflowRunRef === undefined
      ? {}
      : { workflowRunRef: asKindRef(result.workflowRunRef) }),
    actions: asActions(result.actions),
  };
};

// ============================================================================
// C34 预警处置读面（design D-05、D-06）
//
// 任务正文只返回正式元数据、关闭事实与动作可用性；七类关系按单类有界续页：
// 每次请求只消费当前一类关系的一页，游标绑定工程、精确任务版本与该关系。
// 页面原样回传该关系的游标即可续该类，不解析游标内容、不合并成单一列表。
// ============================================================================

const C34_WARNING_READ_BRANCH = "warning-response.read" as const;

export const readFeedbackArtifactCatalog = async (
  projectId: string,
  unit: EvaluationUnitRefV1 | undefined,
  cursor?: string,
  signal?: AbortSignal,
): Promise<{
  items: { artifactRef: KindRef; recordedAt: string; mediaType: string }[];
  nextCursor?: string;
}> => {
  const result = asRecord(
    await submitQuery({
      projectId,
      branch: C34_WARNING_READ_BRANCH,
      ...(unit ? { unit } : {}),
      payload: {
        operation: "feedback-artifact-catalog",
        ...(cursor === undefined ? {} : { cursor }),
      },
      ...(signal === undefined ? {} : { signal }),
    }),
  );
  if (result.kind !== "feedback-artifact-catalog") throw drift();
  return {
    items: asArray(result.items).map((value) => {
      const item = asRecord(value);
      return {
        artifactRef: asKindRef(item.artifactRef),
        recordedAt: asString(item.recordedAt),
        mediaType: asString(item.mediaType),
      };
    }),
    ...(result.nextCursor === undefined ? {} : { nextCursor: asString(result.nextCursor) }),
  };
};

export interface WarningCatalogItemView {
  readonly basisSuperseded?: boolean;
  readonly unit?: EvaluationUnitRefV1;
  readonly riskEventSummary?: string;
  readonly riskLevelOrdinal?: number;
  readonly warningRecordRef: KindRef;
  readonly assessmentRecordRef: KindRef;
  readonly taskRef: KindRef;
  readonly triggerType: string;
  readonly warningLevel: string;
  readonly occurredAt: string;
  readonly acknowledged: boolean;
}

const asWarningCatalogItem = (value: unknown): WarningCatalogItemView => {
  const record = asRecord(value);
  return {
    ...(record.basisSuperseded === undefined
      ? {}
      : { basisSuperseded: asBoolean(record.basisSuperseded) }),
    ...(record.unit === undefined ? {} : { unit: EvaluationUnitRefV1Schema.parse(record.unit) }),
    ...(record.riskEventSummary === undefined
      ? {}
      : { riskEventSummary: asString(record.riskEventSummary) }),
    ...(record.riskLevelOrdinal === undefined
      ? {}
      : { riskLevelOrdinal: asNumber(record.riskLevelOrdinal) }),
    warningRecordRef: asKindRef(record.warningRecordRef),
    assessmentRecordRef: asKindRef(record.assessmentRecordRef),
    taskRef: asKindRef(record.taskRef),
    triggerType: asString(record.triggerType),
    warningLevel: asString(record.warningLevel),
    occurredAt: asString(record.occurredAt),
    acknowledged: asBoolean(record.acknowledged),
  };
};

export interface WarningTaskCatalogItemView {
  readonly basisSuperseded?: boolean;
  readonly unit?: EvaluationUnitRefV1;
  readonly riskEventSummary?: string;
  readonly spatialScopeName?: string;
  readonly taskRef: KindRef;
  readonly status: string;
  readonly riskInput: KindRef;
  readonly spatialScopeRef: KindRef;
  readonly warningCount: number;
  readonly occurredAt: string;
}

const asTaskCatalogItem = (value: unknown): WarningTaskCatalogItemView => {
  const record = asRecord(value);
  return {
    ...(record.basisSuperseded === undefined
      ? {}
      : { basisSuperseded: asBoolean(record.basisSuperseded) }),
    ...(record.unit === undefined ? {} : { unit: EvaluationUnitRefV1Schema.parse(record.unit) }),
    ...(record.riskEventSummary === undefined
      ? {}
      : { riskEventSummary: asString(record.riskEventSummary) }),
    ...(record.spatialScopeName === undefined
      ? {}
      : { spatialScopeName: asString(record.spatialScopeName) }),
    taskRef: asKindRef(record.taskRef),
    status: asString(record.status),
    riskInput: asKindRef(record.riskInput),
    spatialScopeRef: asKindRef(record.spatialScopeRef),
    warningCount: asNumber(record.warningCount),
    occurredAt: asString(record.occurredAt),
  };
};

export interface WarningCatalogView {
  readonly kind: "warning-catalog";
  readonly actorId: string;
  readonly items: readonly WarningCatalogItemView[];
  readonly nextCursor?: string;
  readonly actions: readonly ReadActionView[];
}

/** P-WR-01 预警目录：按触发类型筛选，条目带任务与评估记录精确引用。 */
export const readWarningCatalog = async (
  projectId: string,
  input: {
    readonly unit?: EvaluationUnitRefV1 | undefined;
    readonly riskInput?: KindRef;
    readonly spatialScopeRef?: KindRef;
    readonly triggerType?: string;
    readonly pageSize?: number;
    readonly cursor?: string;
  },
  signal?: AbortSignal,
): Promise<WarningCatalogView> => {
  const result = asRecord(
    await submitQuery({
      projectId,
      branch: C34_WARNING_READ_BRANCH,
      ...(input.unit ? { unit: input.unit } : {}),
      payload: {
        operation: "warning-catalog",
        ...(input.riskInput === undefined ? {} : { riskInput: input.riskInput }),
        ...(input.spatialScopeRef === undefined ? {} : { spatialScopeRef: input.spatialScopeRef }),
        ...(input.triggerType === undefined ? {} : { triggerType: input.triggerType }),
        ...(input.pageSize === undefined ? {} : { pageSize: input.pageSize }),
        ...(input.cursor === undefined ? {} : { cursor: input.cursor }),
      },
      ...(signal === undefined ? {} : { signal }),
    }),
  );
  if (result.kind !== "warning-catalog") throw drift();
  return {
    kind: "warning-catalog",
    actorId: asString(result.actorId),
    items: asArray(result.items).map(asWarningCatalogItem),
    ...asCursor(result.nextCursor),
    actions: asActions(result.actions),
  };
};

export interface WarningTaskCatalogView {
  readonly kind: "task-catalog";
  readonly actorId: string;
  readonly items: readonly WarningTaskCatalogItemView[];
  readonly nextCursor?: string;
  readonly actions: readonly ReadActionView[];
}

/** P-WR-03 处置任务目录：条目只含风险输入、空间与预警计数。 */
export const readWarningTaskCatalog = async (
  projectId: string,
  input: {
    readonly unit?: EvaluationUnitRefV1 | undefined;
    readonly riskInput?: KindRef;
    readonly spatialScopeRef?: KindRef;
    readonly status?: string;
    readonly pageSize?: number;
    readonly cursor?: string;
  },
  signal?: AbortSignal,
): Promise<WarningTaskCatalogView> => {
  const result = asRecord(
    await submitQuery({
      projectId,
      branch: C34_WARNING_READ_BRANCH,
      ...(input.unit ? { unit: input.unit } : {}),
      payload: {
        operation: "task-catalog",
        ...(input.riskInput === undefined ? {} : { riskInput: input.riskInput }),
        ...(input.spatialScopeRef === undefined ? {} : { spatialScopeRef: input.spatialScopeRef }),
        ...(input.status === undefined ? {} : { status: input.status }),
        ...(input.pageSize === undefined ? {} : { pageSize: input.pageSize }),
        ...(input.cursor === undefined ? {} : { cursor: input.cursor }),
      },
      ...(signal === undefined ? {} : { signal }),
    }),
  );
  if (result.kind !== "task-catalog") throw drift();
  return {
    kind: "task-catalog",
    actorId: asString(result.actorId),
    items: asArray(result.items).map(asTaskCatalogItem),
    ...asCursor(result.nextCursor),
    actions: asActions(result.actions),
  };
};

export interface WarningResponseOverviewView {
  readonly kind: "overview";
  readonly actorId: string;
  readonly openTaskCount: number;
  readonly warningCount: number;
  readonly levelCounts: readonly { readonly warningLevel: string; readonly count: number }[];
  readonly asOf: string;
  readonly actions: readonly ReadActionView[];
}

/** 概览计数注明统计口径：只统计已登记的开放任务与预警，不外推识别风险总数。 */
export const readWarningResponseOverview = async (
  projectId: string,
  input: { readonly unit?: EvaluationUnitRefV1 | undefined; readonly spatialScopeRef?: KindRef },
  signal?: AbortSignal,
): Promise<WarningResponseOverviewView> => {
  const result = asRecord(
    await submitQuery({
      projectId,
      branch: C34_WARNING_READ_BRANCH,
      ...(input.unit ? { unit: input.unit } : {}),
      payload: {
        operation: "overview",
        ...(input.spatialScopeRef === undefined ? {} : { spatialScopeRef: input.spatialScopeRef }),
      },
      ...(signal === undefined ? {} : { signal }),
    }),
  );
  if (result.kind !== "overview") throw drift();
  return {
    kind: "overview",
    actorId: asString(result.actorId),
    openTaskCount: asNumber(result.openTaskCount),
    warningCount: asNumber(result.warningCount),
    levelCounts: asArray(result.levelCounts).map((item) => {
      const level = asRecord(item);
      return { warningLevel: asString(level.warningLevel), count: asNumber(level.count) };
    }),
    asOf: asString(result.asOf),
    actions: asActions(result.actions),
  };
};

export interface WarningNotificationView {
  readonly intentRef: KindRef;
  readonly recipientActorId: string;
  readonly channel: string;
  readonly recordedAt: string;
  readonly deliveredAt?: string;
}

const asNotification = (value: unknown): WarningNotificationView => {
  const record = asRecord(value);
  return {
    intentRef: asKindRef(record.intentRef),
    recipientActorId: asString(record.recipientActorId),
    channel: asString(record.channel),
    recordedAt: asString(record.recordedAt),
    ...(record.deliveredAt === undefined ? {} : { deliveredAt: asString(record.deliveredAt) }),
  };
};

export interface WarningRecordView {
  readonly unit?: EvaluationUnitRefV1;
  readonly kind: "warning-read";
  readonly actorId: string;
  /** C26 自有的预警记录正文；矩阵落点与触发事实属评估记录视图，不在这里编造。 */
  readonly record: unknown;
  readonly warningRecordRef: KindRef;
  readonly assessmentRecordRef: KindRef;
  readonly taskRef: KindRef;
  readonly responseRecommendationRef?: KindRef;
  readonly notifications: readonly WarningNotificationView[];
  readonly notificationsNextCursor?: string;
  readonly acknowledgement?: {
    readonly actorId: string;
    readonly acknowledgedAt: string;
    readonly auditTrailRef: KindRef;
  };
  readonly actions: readonly ReadActionView[];
}

/**
 * P-WR-02 预警精确读：阈值解释取冻结的触发事实，通知披露区分意图与已登记投递。
 * 未登记投递时不补 deliveredAt——意图不等于送达。
 */
export const readWarningRecord = async (
  projectId: string,
  warningRecordRef: KindRef,
  input: { readonly notificationCursor?: string } = {},
  signal?: AbortSignal,
): Promise<WarningRecordView> => {
  const result = asRecord(
    await submitQuery({
      projectId,
      branch: C34_WARNING_READ_BRANCH,
      payload: {
        operation: "warning-read",
        warningRecordRef,
        ...(input.notificationCursor === undefined
          ? {}
          : { notificationCursor: input.notificationCursor }),
      },
      ...(signal === undefined ? {} : { signal }),
    }),
  );
  if (result.kind !== "warning-read") throw drift();
  return {
    kind: "warning-read",
    actorId: asString(result.actorId),
    ...(result.unit === undefined ? {} : { unit: EvaluationUnitRefV1Schema.parse(result.unit) }),
    record: result.warningRecord,
    warningRecordRef: asKindRef(result.warningRecordRef),
    assessmentRecordRef: asKindRef(result.assessmentRecordRef),
    taskRef: asKindRef(result.taskRef),
    ...(result.responseRecommendationRef !== undefined && {
      responseRecommendationRef: ResponseRecommendationRefV1Schema.parse(
        result.responseRecommendationRef,
      ),
    }),
    notifications: asArray(result.notifications).map(asNotification),
    ...(result.notificationsNextCursor === undefined
      ? {}
      : { notificationsNextCursor: asString(result.notificationsNextCursor) }),
    ...(result.acknowledgement === undefined
      ? {}
      : {
          acknowledgement: {
            actorId: asString(asRecord(result.acknowledgement).actorId),
            acknowledgedAt: asString(asRecord(result.acknowledgement).acknowledgedAt),
            auditTrailRef: asKindRef(asRecord(result.acknowledgement).auditTrailRef),
          },
        }),
    actions: asActions(result.actions),
  };
};

/** 处置任务的七类关系：每类单独有界续页，任务正文不与关系绑定。 */
export type WarningResponseRelationKindView = WarningResponseRelationRefsV1["relationKind"];
export type WarningTaskRelationsView = WarningResponseRelationRefsV1;

/** 任务关闭事实：只在真实成立时给出，旧版本缺关闭理由时明确缺席。 */
export interface WarningTaskClosureView {
  readonly previousTaskRef: KindRef;
  readonly reasonCode: string;
  readonly actorId: string;
  readonly occurredAt: string;
  readonly recordedAt: string;
  readonly auditTrailRef: KindRef;
}

export interface WarningTaskView {
  readonly unit?: EvaluationUnitRefV1;
  readonly kind: "task-read";
  readonly actorId: string;
  readonly taskRef: KindRef;
  readonly status: string;
  readonly riskInput: KindRef;
  readonly spatialScopeRef: KindRef;
  readonly occurredAt: string;
  readonly closure?: WarningTaskClosureView;
  readonly actions: readonly ReadActionView[];
}

/** 任务精确读：只返回正式元数据、关闭事实与动作可用性；关系另读。 */
export const readWarningTask = async (
  projectId: string,
  warningResponseTaskRef: KindRef,
  signal?: AbortSignal,
): Promise<WarningTaskView> => {
  const result = asRecord(
    await submitQuery({
      projectId,
      branch: C34_WARNING_READ_BRANCH,
      payload: { operation: "task-read", warningResponseTaskRef },
      ...(signal === undefined ? {} : { signal }),
    }),
  );
  if (result.kind !== "task-read") throw drift();
  const closure =
    result.closure === undefined ? undefined : asTaskClosure(asRecord(result.closure));
  return {
    kind: "task-read",
    actorId: asString(result.actorId),
    ...(result.unit === undefined ? {} : { unit: EvaluationUnitRefV1Schema.parse(result.unit) }),
    taskRef: asKindRef(result.taskRef),
    status: asString(result.status),
    riskInput: asKindRef(result.riskInput),
    spatialScopeRef: asKindRef(result.spatialScopeRef),
    occurredAt: asString(result.occurredAt),
    ...(closure === undefined ? {} : { closure }),
    actions: asActions(result.actions),
  };
};

const asTaskClosure = (record: Record<string, unknown>): WarningTaskClosureView => ({
  previousTaskRef: asKindRef(record.previousTaskRef),
  reasonCode: asString(record.reasonCode),
  actorId: asString(record.actorId),
  occurredAt: asString(record.occurredAt),
  recordedAt: asString(record.recordedAt),
  auditTrailRef: asKindRef(record.auditTrailRef),
});

export interface WarningTaskRelationsPageView {
  readonly kind: "task-relations";
  readonly actorId: string;
  readonly taskRef: KindRef;
  readonly relations: WarningTaskRelationsView;
  readonly nextCursor?: string;
  readonly actions: readonly ReadActionView[];
}

/** 单类关系页：一次请求只消费当前一类关系的一页。 */
export const readWarningTaskRelations = async (
  projectId: string,
  warningResponseTaskRef: KindRef,
  relationKind: WarningResponseRelationKindView,
  input: { readonly cursor?: string } = {},
  signal?: AbortSignal,
): Promise<WarningTaskRelationsPageView> => {
  const result = asRecord(
    await submitQuery({
      projectId,
      branch: C34_WARNING_READ_BRANCH,
      payload: {
        operation: "task-relations",
        warningResponseTaskRef,
        relationKind,
        ...(input.cursor === undefined ? {} : { cursor: input.cursor }),
      },
      ...(signal === undefined ? {} : { signal }),
    }),
  );
  const relations = WarningResponseRelationRefsV1Schema.safeParse(result.relations);
  if (result.kind !== "task-relations" || !relations.success) throw drift();
  return {
    kind: "task-relations",
    actorId: asString(result.actorId),
    taskRef: asKindRef(result.taskRef),
    relations: relations.data,
    ...(result.nextCursor === undefined ? {} : { nextCursor: asString(result.nextCursor) }),
    actions: asActions(result.actions),
  };
};

export interface WarningResponseLocationView {
  readonly kind: "task" | "independent";
  readonly taskRef?: KindRef;
  readonly executionRecordRef?: KindRef;
}

export interface WarningLocateRecordView {
  readonly kind: "locate-record";
  readonly actorId: string;
  readonly recordRef: KindRef;
  readonly location: WarningResponseLocationView;
  readonly actions: readonly ReadActionView[];
}

/** 子记录精确定位：返回经所属事实证明的任务归属或合法独立形态。 */
export const locateWarningResponseRecord = async (
  projectId: string,
  recordRef: KindRef,
  input: { readonly warningResponseTaskRef?: KindRef } = {},
  signal?: AbortSignal,
): Promise<WarningLocateRecordView> => {
  const result = asRecord(
    await submitQuery({
      projectId,
      branch: C34_WARNING_READ_BRANCH,
      payload: {
        operation: "locate-record",
        recordRef,
        ...(input.warningResponseTaskRef === undefined
          ? {}
          : { warningResponseTaskRef: input.warningResponseTaskRef }),
      },
      ...(signal === undefined ? {} : { signal }),
    }),
  );
  if (result.kind !== "locate-record") throw drift();
  const location = asRecord(result.location);
  return {
    kind: "locate-record",
    actorId: asString(result.actorId),
    recordRef: asKindRef(result.recordRef),
    location: {
      kind: asString(location.kind) as "task" | "independent",
      ...(location.taskRef === undefined ? {} : { taskRef: asKindRef(location.taskRef) }),
      ...(location.executionRecordRef === undefined
        ? {}
        : { executionRecordRef: asKindRef(location.executionRecordRef) }),
    },
    actions: asActions(result.actions),
  };
};

export interface WarningDecisionView {
  readonly kind: "decision-read";
  readonly actorId: string;
  readonly routeDecisionRef: KindRef;
  readonly state: "adopted" | "declined";
  readonly decidedByActorId: string;
  readonly decidedAt: string;
  readonly reasonCode: string;
  readonly forecastRunRef?: KindRef;
  readonly recommendationRef: KindRef;
  readonly taskRef: KindRef;
  readonly actions: readonly ReadActionView[];
}

/** 决定正文精确读：原决定、它所属的建议与任务分别给出。 */
export const readWarningDecision = async (
  projectId: string,
  routeDecisionRef: KindRef,
  signal?: AbortSignal,
): Promise<WarningDecisionView> => {
  const result = asRecord(
    await submitQuery({
      projectId,
      branch: C34_WARNING_READ_BRANCH,
      payload: { operation: "decision-read", routeDecisionRef },
      ...(signal === undefined ? {} : { signal }),
    }),
  );
  if (result.kind !== "decision-read") throw drift();
  const decision = asRecord(result.decision);
  return {
    kind: "decision-read",
    actorId: asString(result.actorId),
    routeDecisionRef: asKindRef(result.routeDecisionRef),
    state: asString(decision.state) as "adopted" | "declined",
    decidedByActorId: asString(decision.decidedByActorId),
    decidedAt: asString(decision.decidedAt),
    reasonCode: asString(decision.reasonCode),
    ...(decision.forecastRunRef === undefined
      ? {}
      : { forecastRunRef: asKindRef(decision.forecastRunRef) }),
    recommendationRef: asKindRef(result.recommendationRef),
    taskRef: asKindRef(result.taskRef),
    actions: asActions(result.actions),
  };
};

// ============================================================================
// C34 处置精确读（design D-05）
//
// 预测可用性区分 available 与 unavailable：unavailable 只给原因码，页面不得补数值、
// 不用当前阈值解释冻结偏差。执行来源与 C28 登记事实同形，两类来源不混。
// ============================================================================

export interface RiskStateView {
  readonly likelihoodScore: number;
  readonly consequenceScore: number;
  readonly riskLevel: string;
}

export interface ForecastAvailabilityView {
  readonly kind: "available" | "unavailable";
  readonly predictedValue?: unknown;
  readonly predictedRiskState?: RiskStateView;
  readonly reasonCode?: string;
}

const asForecastAvailability = (value: unknown): ForecastAvailabilityView => {
  const record = asRecord(value);
  const kind = asString(record.kind);
  if (kind === "unavailable") return { kind, reasonCode: asString(record.reasonCode) };
  if (kind !== "available") throw drift();
  return {
    kind,
    predictedValue: record.predictedValue,
    predictedRiskState: asRiskState(record.predictedRiskState),
  };
};

const asRiskState = (value: unknown): RiskStateView => {
  const record = asRecord(value);
  return {
    likelihoodScore: asNumber(record.likelihoodScore),
    consequenceScore: asNumber(record.consequenceScore),
    riskLevel: asString(record.riskLevel),
  };
};

const submitWarningRead = async (
  projectId: string,
  payload: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<Record<string, unknown>> =>
  asRecord(
    await submitQuery({
      projectId,
      branch: C34_WARNING_READ_BRANCH,
      payload,
      ...(signal === undefined ? {} : { signal }),
    }),
  );

export interface RecommendationView {
  readonly kind: "recommendation-read";
  readonly actorId: string;
  readonly recommendation: unknown;
  readonly recommendationCandidateRef: KindRef;
  readonly unit?: import("@riskflow/contracts/ports").EvaluationUnitRefV1;
  readonly responseRecommendationRef: KindRef;
  readonly taskRef: KindRef;
  readonly validationResults: readonly {
    readonly checkId: string;
    readonly pass: boolean;
    readonly evidenceReferences: readonly EvidenceReferenceView[];
    readonly reasonCode?: string;
  }[];
  readonly generationPolicyRef: VersionRef;
  readonly validationPolicyRef: VersionRef;
  readonly measureReleaseRefs: readonly KindRef[];
  /** 终局决定附加来源：C41 故障独立呈现，不转成「未决定」。 */
  readonly decision: RecommendationDecisionSourceView | RecommendationDecisionFailureView;
  readonly actions: readonly ReadActionView[];
}

/** P-RS-01 建议精确读：策略是裸版本引用，页面不套一个不相干的 kind 去展示。 */
export const readResponseRecommendation = async (
  projectId: string,
  responseRecommendationRef: KindRef,
  signal?: AbortSignal,
): Promise<RecommendationView> => {
  const result = await submitWarningRead(
    projectId,
    { operation: "recommendation-read", responseRecommendationRef },
    signal,
  );
  if (result.kind !== "recommendation-read") throw drift();
  return {
    kind: "recommendation-read",
    actorId: asString(result.actorId),
    recommendation: result.recommendation,
    recommendationCandidateRef: RecommendationCandidateRefV1Schema.parse(
      result.recommendationCandidateRef,
    ),
    ...(result.unit ? { unit: EvaluationUnitRefV1Schema.parse(result.unit) } : {}),
    responseRecommendationRef: asKindRef(result.responseRecommendationRef),
    taskRef: asKindRef(result.taskRef),
    validationResults: asArray(result.validationResults).map((item) => {
      const check = asRecord(item);
      return {
        checkId: asString(check.checkId),
        pass: asBoolean(check.pass),
        evidenceReferences: asEvidenceList(check.evidenceReferences),
        ...(check.reasonCode === undefined ? {} : { reasonCode: asString(check.reasonCode) }),
      };
    }),
    generationPolicyRef: asConfigRef(result.generationPolicyRef),
    validationPolicyRef: asConfigRef(result.validationPolicyRef),
    measureReleaseRefs: asArray(result.measureReleaseRefs).map(asKindRef),
    decision: asRecommendationDecision(result.decision),
    actions: asActions(result.actions),
  };
};

/**
 * 建议的终局决定附加来源：只有 C41 正面返回「尚未决定」才省略决定；
 * C41 故障保持安全失败状态，不转成「未决定」。
 */
export interface RecommendationDecisionSourceView {
  readonly kind: "succeeded";
  readonly decision?: {
    readonly decisionRef: KindRef;
    readonly state: "adopted" | "declined";
    readonly actorId: string;
    readonly decidedAt: string;
    readonly reasonCode: string;
    readonly forecastRunRef?: KindRef;
  };
}

export interface RecommendationDecisionFailureView {
  readonly kind: "failed";
  readonly errorCode: string;
}

const asRecommendationDecision = (
  value: unknown,
): RecommendationDecisionSourceView | RecommendationDecisionFailureView => {
  const record = asRecord(value);
  if (asString(record.kind) === "failed") {
    return { kind: "failed", errorCode: asString(asRecord(record.error).code) };
  }
  const decision = record.decision;
  if (decision === undefined) return { kind: "succeeded" };
  const detail = asRecord(decision);
  return {
    kind: "succeeded",
    decision: {
      decisionRef: asKindRef(detail.decisionRef),
      state: asDecisionState(detail.state),
      actorId: asString(detail.actorId),
      decidedAt: asString(detail.decidedAt),
      reasonCode: asString(detail.reasonCode),
      ...(detail.forecastRunRef === undefined
        ? {}
        : { forecastRunRef: asKindRef(detail.forecastRunRef) }),
    },
  };
};

const asDecisionState = (value: unknown): "adopted" | "declined" => {
  const state = asString(value);
  if (state !== "adopted" && state !== "declined") throw drift();
  return state;
};

export interface ForecastView {
  readonly kind: "forecast-read";
  readonly actorId: string;
  readonly effectForecastRef: KindRef;
  readonly recommendationRef: KindRef;
  readonly routeDecisionRef: KindRef;
  readonly runRef: KindRef;
  readonly inputSnapshotRef: KindRef;
  readonly frozenAssessmentBasisRef: KindRef;
  readonly preActionMonitoringSnapshotRef: KindRef;
  readonly baselineAssessmentRecordRef: KindRef;
  readonly forecastPolicyRef: KindRef;
  readonly method: string;
  readonly targetIndicatorId: string;
  readonly unit: string;
  readonly horizonSteps: number;
  readonly availability: ForecastAvailabilityView;
  readonly actions: readonly ReadActionView[];
}

/** P-RS-03 预测精确读：方法、步长与可用性取登记事实，页面不重算预测。 */
export const readEffectForecast = async (
  projectId: string,
  effectForecastRef: KindRef,
  signal?: AbortSignal,
): Promise<ForecastView> => {
  const result = await submitWarningRead(
    projectId,
    { operation: "forecast-read", effectForecastRef },
    signal,
  );
  if (result.kind !== "forecast-read") throw drift();
  return {
    kind: "forecast-read",
    actorId: asString(result.actorId),
    effectForecastRef: asKindRef(result.effectForecastRef),
    recommendationRef: asKindRef(result.recommendationRef),
    routeDecisionRef: asKindRef(result.routeDecisionRef),
    runRef: asKindRef(result.runRef),
    inputSnapshotRef: asKindRef(result.inputSnapshotRef),
    frozenAssessmentBasisRef: asKindRef(result.frozenAssessmentBasisRef),
    preActionMonitoringSnapshotRef: asKindRef(result.preActionMonitoringSnapshotRef),
    baselineAssessmentRecordRef: asKindRef(result.baselineAssessmentRecordRef),
    forecastPolicyRef: asKindRef(result.forecastPolicyRef),
    method: asString(result.method),
    targetIndicatorId: asString(result.targetIndicatorId),
    unit: asString(result.unit),
    horizonSteps: asNumber(result.horizonSteps),
    availability: asForecastAvailability(result.availability),
    actions: asActions(result.actions),
  };
};

export interface ExecutionView {
  readonly kind: "execution-read";
  readonly actorId: string;
  readonly executionRecordRef: KindRef;
  readonly source:
    | {
        readonly sourceKind: "adopted-recommendation";
        readonly recommendationRef: KindRef;
        readonly routeDecisionRef: KindRef;
      }
    | {
        readonly sourceKind: "independent-action";
        readonly measureReleaseRefs: readonly KindRef[];
      };
  readonly executedByActorId: string;
  readonly recordedByActorId: string;
  readonly occurredAt: string;
  readonly spatialScopeRef: KindRef;
  readonly evidenceReferences: readonly EvidenceReferenceView[];
  readonly feedbackRefs: readonly KindRef[];
  readonly nextCursor?: string;
  readonly actions: readonly ReadActionView[];
}

const asExecutionSource = (value: unknown): ExecutionView["source"] => {
  const record = asRecord(value);
  const sourceKind = asString(record.sourceKind);
  if (sourceKind === "independent-action") {
    return {
      sourceKind,
      measureReleaseRefs: asArray(record.measureReleaseRefs).map(asKindRef),
    };
  }
  if (sourceKind !== "adopted-recommendation") throw drift();
  return {
    sourceKind,
    recommendationRef: asKindRef(record.recommendationRef),
    routeDecisionRef: asKindRef(record.routeDecisionRef),
  };
};

/** P-RS-02 执行登记页读取：来源与 C28 登记事实同形，采纳与独立行动不混。 */
export const readExecutionRecord = async (
  projectId: string,
  executionRecordRef: KindRef,
  input: { readonly feedbackCursor?: string } = {},
  signal?: AbortSignal,
): Promise<ExecutionView> => {
  const result = await submitWarningRead(
    projectId,
    {
      operation: "execution-read",
      executionRecordRef,
      ...(input.feedbackCursor === undefined ? {} : { feedbackCursor: input.feedbackCursor }),
    },
    signal,
  );
  if (result.kind !== "execution-read") throw drift();
  return {
    kind: "execution-read",
    actorId: asString(result.actorId),
    executionRecordRef: asKindRef(result.executionRecordRef),
    source: asExecutionSource(result.source),
    executedByActorId: asString(result.executedByActorId),
    recordedByActorId: asString(result.recordedByActorId),
    occurredAt: asString(result.occurredAt),
    spatialScopeRef: asKindRef(result.spatialScopeRef),
    evidenceReferences: asEvidenceList(result.evidenceReferences),
    feedbackRefs: asArray(result.feedbackRefs).map(asKindRef),
    ...asCursor(result.nextCursor),
    actions: asActions(result.actions),
  };
};

export interface FeedbackView {
  readonly kind: "feedback-read";
  readonly actorId: string;
  readonly feedbackRef: KindRef;
  readonly executionRef: KindRef;
  readonly postActionMonitoringSnapshotRef: KindRef;
  readonly feedbackArtifactRef: KindRef;
  readonly actualAssessmentRecordRef: KindRef;
  readonly occurredAt: string;
  readonly forecastAvailability: ForecastAvailabilityView;
  readonly deviation?: unknown;
  /** 治理附加来源：C29 侧的公共偏差与校准独立成败，不折为空集合。 */
  readonly governance:
    | {
        readonly kind: "succeeded";
        readonly deviationRecord?: unknown;
        readonly deviationRecordRef?: KindRef;
        readonly calibrationRefs: readonly KindRef[];
        readonly nextCursor?: string;
      }
    | { readonly kind: "failed"; readonly errorCode: string };
  readonly actions: readonly ReadActionView[];
}

/**
 * P-RS-04 反馈精确读：公共偏差记录与私有计算偏差解释分别给出，页面不把解释冒充
 * 公共记录；校准引用只在真实登记时出现。
 */
export const readFeedbackRecord = async (
  projectId: string,
  feedbackRef: KindRef,
  input: { readonly calibrationCursor?: string } = {},
  signal?: AbortSignal,
): Promise<FeedbackView> => {
  const result = await submitWarningRead(
    projectId,
    {
      operation: "feedback-read",
      feedbackRef,
      ...(input.calibrationCursor === undefined
        ? {}
        : { calibrationCursor: input.calibrationCursor }),
    },
    signal,
  );
  if (result.kind !== "feedback-read") throw drift();
  return {
    kind: "feedback-read",
    actorId: asString(result.actorId),
    feedbackRef: asKindRef(result.feedbackRef),
    executionRef: asKindRef(result.executionRef),
    postActionMonitoringSnapshotRef: asKindRef(result.postActionMonitoringSnapshotRef),
    feedbackArtifactRef: asKindRef(result.feedbackArtifactRef),
    actualAssessmentRecordRef: asKindRef(result.actualAssessmentRecordRef),
    occurredAt: asString(result.occurredAt),
    forecastAvailability: asForecastAvailability(result.forecastAvailability),
    ...(result.deviation === undefined ? {} : { deviation: result.deviation }),
    governance: asFeedbackGovernance(result.governance),
    actions: asActions(result.actions),
  };
};

/** 反馈的治理附加来源：成功给公共偏差与校准，失败保留安全错误类别。 */
const asFeedbackGovernance = (value: unknown): FeedbackView["governance"] => {
  const record = asRecord(value);
  if (asString(record.kind) === "failed") {
    return { kind: "failed", errorCode: asString(asRecord(record.error).code) };
  }
  return {
    kind: "succeeded",
    ...(record.deviationRecord === undefined ? {} : { deviationRecord: record.deviationRecord }),
    ...(record.deviationRecordRef === undefined
      ? {}
      : { deviationRecordRef: asKindRef(record.deviationRecordRef) }),
    calibrationRefs: asArray(record.calibrationRefs).map(asKindRef),
    ...asCursor(record.nextCursor),
  };
};

export interface CalibrationView {
  readonly kind: "calibration-read";
  readonly actorId: string;
  readonly calibrationSuggestionRef: KindRef;
  readonly targetKind: string;
  readonly targetReleaseRef: KindRef;
  readonly inputSnapshotRef: KindRef;
  readonly validationPolicyRef: VersionRef;
  readonly operations: readonly {
    readonly operation: unknown;
    readonly valid: boolean;
    readonly reasonCode?: string;
  }[];
  readonly status: string;
  readonly approvalSubmissionRef?: ApprovalSubmissionRefV1;
  readonly approvalDecisionRef?: KindRef;
  readonly reviewTaskRef?: KindRef;
  readonly deviationRecordRef: KindRef;
  readonly deviationRecordVersionId: string;
  readonly reviewDecisionRef?: KindRef;
  readonly candidateArtifactRef?: KindRef;
  readonly knowledgeRevisionRef?: KindRef;
  /** 候选已保存的理由与证据：公开结果，不是模型思维链。 */
  readonly rationale: string;
  readonly evidenceReferences: readonly EvidenceReferenceView[];
  /** 冻结策略来源：四项策略引用，或安全的读取失败。 */
  readonly agentPolicy:
    | {
        readonly kind: "succeeded";
        readonly modelDeploymentRef: VersionRef;
        readonly promptTemplateRef: VersionRef;
        readonly toolPolicyRef: VersionRef;
        readonly budgetPolicyRef: VersionRef;
      }
    | { readonly kind: "failed"; readonly errorCode: string };
  readonly actions: readonly ReadActionView[];
}

/** P-RS-05 校准建议精确读：草案是未发布修订，页面不显示为已发布知识。 */
export const readCalibrationSuggestion = async (
  projectId: string,
  calibrationSuggestionRef: KindRef,
  signal?: AbortSignal,
): Promise<CalibrationView> => {
  const result = await submitWarningRead(
    projectId,
    { operation: "calibration-read", calibrationSuggestionRef },
    signal,
  );
  if (result.kind !== "calibration-read") throw drift();
  return {
    kind: "calibration-read",
    actorId: asString(result.actorId),
    calibrationSuggestionRef: asKindRef(result.calibrationSuggestionRef),
    targetKind: asString(result.targetKind),
    targetReleaseRef: asKindRef(result.targetReleaseRef),
    inputSnapshotRef: asKindRef(result.inputSnapshotRef),
    validationPolicyRef: asConfigRef(result.validationPolicyRef),
    operations: asArray(result.operations).map((item) => {
      const operation = asRecord(item);
      return {
        operation: operation.operation,
        valid: asBoolean(operation.valid),
        ...(operation.reasonCode === undefined
          ? {}
          : { reasonCode: asString(operation.reasonCode) }),
      };
    }),
    status: asString(result.status),
    ...(result.approvalSubmissionRef === undefined
      ? {}
      : {
          approvalSubmissionRef: ApprovalSubmissionRefV1Schema.parse(result.approvalSubmissionRef),
        }),
    ...(result.approvalDecisionRef === undefined
      ? {}
      : { approvalDecisionRef: asKindRef(result.approvalDecisionRef) }),
    ...(result.reviewTaskRef === undefined
      ? {}
      : { reviewTaskRef: asKindRef(result.reviewTaskRef) }),
    deviationRecordRef: asKindRef(result.deviationRecordRef),
    deviationRecordVersionId: asString(result.deviationRecordVersionId),
    ...(result.reviewDecisionRef === undefined
      ? {}
      : { reviewDecisionRef: asKindRef(result.reviewDecisionRef) }),
    ...(result.candidateArtifactRef === undefined
      ? {}
      : { candidateArtifactRef: asKindRef(result.candidateArtifactRef) }),
    ...(result.knowledgeRevisionRef === undefined
      ? {}
      : { knowledgeRevisionRef: asKindRef(result.knowledgeRevisionRef) }),
    rationale: asString(result.rationale),
    evidenceReferences: asEvidenceList(result.evidenceReferences),
    agentPolicy: asCalibrationAgentPolicy(result.agentPolicy),
    actions: asActions(result.actions),
  };
};

/** 校准的冻结策略来源：成功给四项策略引用，失败保留安全错误类别。 */
const asCalibrationAgentPolicy = (value: unknown): CalibrationView["agentPolicy"] => {
  const record = asRecord(value);
  if (asString(record.kind) === "failed") {
    return { kind: "failed", errorCode: asString(asRecord(record.error).code) };
  }
  return {
    kind: "succeeded",
    modelDeploymentRef: asConfigRef(record.modelDeploymentRef),
    promptTemplateRef: asConfigRef(record.promptTemplateRef),
    toolPolicyRef: asConfigRef(record.toolPolicyRef),
    budgetPolicyRef: asConfigRef(record.budgetPolicyRef),
  };
};

export type WarningResponseTargetKind =
  "warning" | "task" | "recommendation" | "forecast" | "execution" | "feedback" | "calibration";

export interface WarningResponseResolveView {
  readonly kind: "resolve";
  readonly actorId: string;
  readonly targetKind: WarningResponseTargetKind;
  readonly refs: readonly KindRef[];
  readonly actions: readonly ReadActionView[];
}

const WARNING_RESPONSE_TARGET_KINDS_V1: readonly WarningResponseTargetKind[] = [
  "warning",
  "task",
  "recommendation",
  "forecast",
  "execution",
  "feedback",
  "calibration",
];

/** 只含实体 ID 的书签入口：解析出可见版本，随后由调用方替换 URL。 */
export const readWarningResponseResolve = async (
  projectId: string,
  input: {
    readonly entityId: string;
    readonly targetKind: WarningResponseTargetKind;
    readonly versionId?: string;
  },
  signal?: AbortSignal,
): Promise<WarningResponseResolveView> => {
  const result = await submitWarningRead(
    projectId,
    {
      operation: "resolve",
      entityId: input.entityId,
      targetKind: input.targetKind,
      ...(input.versionId === undefined ? {} : { versionId: input.versionId }),
    },
    signal,
  );
  if (result.kind !== "resolve") throw drift();
  const targetKind = asString(result.targetKind);
  if (!WARNING_RESPONSE_TARGET_KINDS_V1.includes(targetKind as WarningResponseTargetKind)) {
    throw drift();
  }
  return {
    kind: "resolve",
    actorId: asString(result.actorId),
    targetKind: targetKind as WarningResponseTargetKind,
    refs: asArray(result.refs).map(asKindRef),
    actions: asActions(result.actions),
  };
};

// ============================================================================
// C34 写入封装（design D-07、D-08）
//
// 冻结完整命令信封：引用带 kind 与 version，不在页面里拼 HTTP 字段。
// commandId 由调用方给出并作幂等键，原载荷重试不改键；取消不得产生零提交。
// ============================================================================

/** Freeze the preparation input before the risk-assessment start command. */
export type StartAssessmentEntryMode = "initial" | "reassessment" | "historical-backfill";

export interface StartAssessmentInput {
  readonly commandId: string;
  readonly entryMode: StartAssessmentEntryMode;
  readonly reason:
    | "monitoring-snapshot"
    | "applicability-metadata"
    | "applicable-rule-set"
    | "weight-or-strategy"
    | "risk-matrix";
  readonly changedInputRefs: readonly ContractReferenceV1[];
  readonly effectiveAt?: string;
  readonly unit: import("@riskflow/contracts/ports").EvaluationUnitRefV1;
  readonly riskInput: KindRef;
  readonly spatialScopeRef: KindRef;
  readonly projectRevisionRef?: KindRef;
  readonly applicabilityMetadataSnapshotRef: KindRef;
  readonly monitoringSnapshotRefs?: readonly KindRef[];
  readonly sourceFieldFacts?: readonly RiskInputFactFieldV1[];
  readonly supplementaryEvidenceReferences?: readonly EvidenceReference[];
  readonly riskSourceVersionRefs?: readonly KindRef[];
  readonly previousAssessmentRecordRef?: KindRef;
}

type PreparedAssessmentStartV1 = Readonly<{
  readonly projectId: string;
  readonly commandId: string;
  readonly entryMode: StartAssessmentEntryMode;
  readonly reason: StartAssessmentInput["reason"];
  readonly changedInputRefs: readonly ContractReferenceV1[];
  readonly effectiveAt?: string;
  readonly unit: StartAssessmentInput["unit"];
  readonly previousAssessmentRecordRef?: KindRef;
  readonly preparationRequest: PreparedCommandV1;
}>;

/** Freeze the start envelope after preparation resolves so retries replay identical bytes. */
const assessmentStartRequests = new WeakMap<PreparedAssessmentStartV1, PreparedCommandV1>();

/** P-RA-02 启动初评或重评；返回登记的运行引用，页面据此跳运行深链。 */
export const prepareStartAssessment = (
  projectId: string,
  input: StartAssessmentInput,
): PreparedAssessmentStartV1 => {
  if (
    !input.unit ||
    input.unit.businessSpatialScopeRef.reference.entityId !==
      input.spatialScopeRef.reference.entityId ||
    input.unit.businessSpatialScopeRef.reference.versionId !==
      input.spatialScopeRef.reference.versionId ||
    input.changedInputRefs.length === 0 ||
    (input.entryMode === "reassessment" && !input.previousAssessmentRecordRef) ||
    (input.entryMode === "historical-backfill" && !input.effectiveAt)
  )
    throw clientError("CONTRACT_INVALID");
  const fields = input.sourceFieldFacts?.length
    ? AssessmentSourceFieldFactsV1Schema.safeParse(input.sourceFieldFacts)
    : { success: true as const, data: [] as RiskInputFactFieldV1[] };
  if (
    !fields.success ||
    input.projectRevisionRef === undefined ||
    (((input.sourceFieldFacts?.length ?? 0) > 0 ||
      !!input.supplementaryEvidenceReferences?.length) &&
      !input.riskSourceVersionRefs?.length)
  )
    throw clientError("CONTRACT_INVALID");
  const sources = [
    ...new Map(
      [
        ...(input.riskSourceVersionRefs ?? []),
        ...fields.data.flatMap((field) =>
          field.evidenceReferences.map((evidence) => ({
            kind: "source-version",
            reference: evidence.sourceVersion,
          })),
        ),
        ...(input.supplementaryEvidenceReferences ?? []).map((evidence) => ({
          kind: "source-version",
          reference: evidence.sourceVersion,
        })),
      ].map((ref) => [JSON.stringify(ref), ref]),
    ).values(),
  ];
  return {
    projectId,
    commandId: input.commandId,
    entryMode: input.entryMode,
    reason: input.reason,
    changedInputRefs: input.changedInputRefs,
    ...(input.effectiveAt === undefined ? {} : { effectiveAt: input.effectiveAt }),
    unit: input.unit,
    ...(input.previousAssessmentRecordRef === undefined
      ? {}
      : { previousAssessmentRecordRef: input.previousAssessmentRecordRef }),
    preparationRequest: prepareCommand({
      projectId,
      branch: "engineering-data.assessment-preparation",
      commandId: `${input.commandId}:preparation`,
      sourceVersionRefs: sources,
      unit: input.unit,
      payload: {
        riskInput: input.riskInput,
        projectRevisionRef: input.projectRevisionRef,
        spatialScopeRef: input.spatialScopeRef,
        applicabilityMetadataSnapshotRef: input.applicabilityMetadataSnapshotRef,
        entryMode:
          input.entryMode === "initial"
            ? "assess"
            : input.entryMode === "reassessment"
              ? "reassess"
              : "historical-backfill",
        triggerReasonCode: input.reason,
        ...(input.previousAssessmentRecordRef === undefined
          ? {}
          : { previousAssessmentRecordRef: input.previousAssessmentRecordRef }),
        ...(input.monitoringSnapshotRefs === undefined
          ? {}
          : { monitoringSnapshotRefs: [...input.monitoringSnapshotRefs] }),
        ...(fields.data.length === 0 ? {} : { sourceFieldFacts: fields.data }),
        ...(input.supplementaryEvidenceReferences?.length
          ? { supplementaryEvidenceReferences: input.supplementaryEvidenceReferences }
          : {}),
      },
    }),
  };
};

export const sendStartAssessment = async (
  prepared: PreparedAssessmentStartV1,
  signal?: AbortSignal,
): Promise<{ readonly workflowRunRef: KindRef; readonly disposition: string }> => {
  const preparation = asRecord(
    unwrapQueryResult(await sendPreparedCommand(prepared.preparationRequest, signal)),
  );
  if (preparation.kind !== "assessment-preparation") throw drift();
  const preparationRef = AssessmentPreparationSnapshotRefV1Schema.safeParse(
    preparation.assessmentPreparationSnapshotRef,
  );
  if (!preparationRef.success) throw drift();
  let assessmentBasisReleaseSetRef;
  if (prepared.entryMode === "historical-backfill") {
    const basis = asRecord(
      unwrapQueryResult(
        await sendPreparedCommand(
          prepareCommand({
            projectId: prepared.projectId,
            branch: "knowledge-modeling.assessment-basis",
            commandId: `${prepared.commandId}:basis`,
            payload: {
              preparationSnapshotRef: preparationRef.data,
              requiredAt: prepared.effectiveAt,
            },
          }),
          signal,
        ),
      ),
    );
    if (basis.kind !== "assessment-basis") throw drift();
    assessmentBasisReleaseSetRef = AssessmentBasisReleaseSetRefV1Schema.parse(
      basis.assessmentBasisReleaseSetRef,
    );
  }
  const payload = {
    preparationSnapshotRef: preparationRef.data,
    changedInputRefs: [...prepared.changedInputRefs],
    reason: prepared.reason,
    ...(prepared.entryMode === "reassessment" && prepared.previousAssessmentRecordRef
      ? { previousAssessmentRecordRef: prepared.previousAssessmentRecordRef }
      : {}),
    ...(prepared.entryMode === "historical-backfill"
      ? { effectiveAt: prepared.effectiveAt, assessmentBasisReleaseSetRef }
      : {}),
  };
  const commandSchema = AssessmentStartCommandV1Schema.options.find(
    (option) => option.shape.kind.value === prepared.entryMode,
  );
  if (commandSchema === undefined) throw drift();
  const commandPayload = commandSchema.shape.payload.parse(payload);
  let start = assessmentStartRequests.get(prepared);
  if (start === undefined) {
    start = prepareCommand({
      projectId: prepared.projectId,
      branch: `risk-assessment.${prepared.entryMode}`,
      commandId: prepared.commandId,
      unit: prepared.unit,
      payload: commandPayload as Record<string, unknown>,
    });
    assessmentStartRequests.set(prepared, start);
  }
  const result = asRecord(unwrapQueryResult(await sendPreparedCommand(start, signal)));
  return {
    workflowRunRef: asKindRef(result.workflowRunRef),
    disposition: asString(result.disposition),
  };
};

/** P-WR-02 预警确认：只形成确认事实，不关闭任务。 */
export const prepareWarningAcknowledgement = (
  projectId: string,
  input: {
    readonly commandId: string;
    readonly warningRecordRef: KindRef;
    readonly warningResponseTaskRef: KindRef;
  },
): PreparedCommandV1 =>
  prepareCommand({
    projectId,
    branch: "warning-response.acknowledge",
    commandId: input.commandId,
    payload: {
      warningRecordRef: input.warningRecordRef,
      warningResponseTaskRef: input.warningResponseTaskRef,
    },
  });

export const sendWarningAcknowledgement = async (
  prepared: PreparedCommandV1,
  signal?: AbortSignal,
): Promise<{ readonly warningRecordRef: KindRef }> => {
  const result = asRecord(unwrapQueryResult(await sendPreparedCommand(prepared, signal)));
  return { warningRecordRef: asKindRef(result.warningRecordRef) };
};

/**
 * 关闭处置任务：只提交目标任务的精确引用与非空原因码。
 * 关闭终止该实体的后续预警归集，不代表风险解除。
 */
export const prepareWarningTaskClosure = (
  projectId: string,
  input: {
    readonly unit: EvaluationUnitRefV1;
    readonly commandId: string;
    readonly warningResponseTaskRef: KindRef;
    readonly reasonCode: string;
  },
): PreparedCommandV1 =>
  prepareCommand({
    projectId,
    branch: "warning-response.close-task",
    unit: input.unit,
    commandId: input.commandId,
    payload: {
      warningResponseTaskRef: input.warningResponseTaskRef,
      reasonCode: input.reasonCode,
    },
  });

export const sendWarningTaskClosure = async (
  prepared: PreparedCommandV1,
  signal?: AbortSignal,
): Promise<{
  readonly previousTaskRef: KindRef;
  readonly warningResponseTaskRef: KindRef;
}> => {
  const result = asRecord(unwrapQueryResult(await sendPreparedCommand(prepared, signal)));
  return {
    previousTaskRef: asKindRef(result.previousTaskRef),
    warningResponseTaskRef: asKindRef(result.warningResponseTaskRef),
  };
};

export const prepareRecommendationSubmission = (
  projectId: string,
  view: RecommendationView,
  reason: string,
  snapshot: KindRef | null = null,
) => {
  const adopt =
    actionAvailability(view.actions, "warning-response.adopt-recommendation") === "allowed";
  if (
    !view.unit ||
    (!adopt && !reason.trim()) ||
    view.decision.kind !== "succeeded" ||
    view.decision.decision ||
    view.validationResults.length !== 3 ||
    view.validationResults.some((check) => !check.pass)
  )
    throw clientError("CONTRACT_INVALID");
  const targetRef = view.recommendationCandidateRef;
  if (adopt)
    return prepareCommand({
      projectId,
      branch: "warning-response.adopt-recommendation",
      unit: view.unit,
      payload: {
        targetRef,
        decision: {
          reviewType: "response-candidate",
          kind: "submit-revised-candidate",
          revisedCandidateRef: targetRef,
        },
        ...(snapshot && { preActionMonitoringSnapshotRef: snapshot }),
        ...(reason.trim() && { reason: reason.trim() }),
      },
    });
  return prepareCommand({
    projectId,
    branch: "warning-response.submit-recommendation",
    unit: view.unit,
    payload: { recommendationCandidateRef: view.recommendationCandidateRef, reason: reason.trim() },
  });
};

export const prepareRecommendationGeneration = (
  projectId: string,
  task: WarningTaskView,
  siteContextRef?: VersionRef,
) => {
  if (!task.unit) throw clientError("CONTRACT_INVALID");
  return prepareCommand({
    branch: "warning-response.generate-recommendation",
    projectId,
    unit: task.unit,
    payload: { warningResponseTaskRef: task.taskRef, siteContextRef },
  });
};

export const sendRecommendationGeneration = async (request: PreparedCommandV1) =>
  RecommendationSuccessV1Schema.parse(unwrapQueryResult(await sendPreparedCommand(request)));

export const sendRecommendationSubmission = async (request: PreparedCommandV1) => {
  const result = asRecord(unwrapQueryResult(await sendPreparedCommand(request)));
  if (result.kind === "adoption")
    return responseReceipt(result.routeDecisionRef, result.followUpPending);
  if (result.kind !== "submitted") throw drift();
  const ref = ApprovalSubmissionRefV1Schema.parse(result.approvalSubmissionRef);
  if (ref.approvalPoint !== "response-adoption") throw drift();
  return responseReceipt({ kind: ref.kind, reference: ref.reference });
};

/** 证据引用按公共 Schema 组装：`{locator, sourceVersion}`，页面传入已登记的精确来源段与来源版本。 */
export interface EvidenceReferenceInput {
  readonly locator: { readonly sourceSegmentId: string };
  readonly sourceVersion: VersionRef;
}

/**
 * P-RS-02 执行登记：两类来源都登记人工事实，采纳路径的建议不会被当作执行记录重复登记。
 * 执行身份取当前 verified actor，不提供自由编辑。
 */
export const prepareExecutionRecord = (
  projectId: string,
  input: {
    readonly unit: StartAssessmentInput["unit"];
    readonly commandId: string;
    readonly actionSource:
      | {
          readonly kind: "adopted-recommendation";
          readonly responseRecommendationRef: KindRef;
        }
      | { readonly kind: "independent-action"; readonly measureReleaseRefs: readonly KindRef[] };
    readonly executedByActorId: string;
    readonly occurredAt: string;
    readonly evidenceReferences: readonly EvidenceReferenceInput[];
  },
): PreparedCommandV1 => {
  if (input.evidenceReferences.length === 0) throw clientError("CONTRACT_INVALID");
  return prepareCommand({
    projectId,
    branch: "warning-response.record-execution",
    unit: input.unit,
    commandId: input.commandId,
    payload: {
      actionSource: input.actionSource,
      executedByActorId: input.executedByActorId,
      recordedByActorId: input.executedByActorId,
      occurredAt: input.occurredAt,
      evidenceReferences: input.evidenceReferences,
    },
  });
};

export const sendExecutionRecord = async (
  prepared: PreparedCommandV1,
  signal?: AbortSignal,
): Promise<{ readonly executionRecordRef: KindRef }> => {
  const result = asRecord(unwrapQueryResult(await sendPreparedCommand(prepared, signal)));
  return { executionRecordRef: asKindRef(result.executionRecordRef) };
};

/** P-RS-02 反馈登记：提交实际评估的精确选择器，页面不提交 P/C 数值。 */
export const prepareResponseFeedback = (
  projectId: string,
  input: {
    readonly unit: StartAssessmentInput["unit"];
    readonly commandId: string;
    readonly executionRecordRef: KindRef;
    readonly postActionMonitoringSnapshotRef: KindRef;
    readonly feedbackArtifactRef: KindRef;
    readonly occurredAt: string;
    readonly actualAssessmentRecordRef: KindRef;
  },
): PreparedCommandV1 =>
  prepareCommand({
    projectId,
    branch: "warning-response.record-feedback",
    unit: input.unit,
    commandId: input.commandId,
    payload: {
      executionRecordRef: input.executionRecordRef,
      postActionMonitoringSnapshotRef: input.postActionMonitoringSnapshotRef,
      feedbackArtifactRef: input.feedbackArtifactRef,
      occurredAt: input.occurredAt,
      actualAssessmentRecordRef: input.actualAssessmentRecordRef,
    },
  });

export const sendResponseFeedback = async (prepared: PreparedCommandV1, signal?: AbortSignal) => {
  const result = asRecord(unwrapQueryResult(await sendPreparedCommand(prepared, signal)));
  return responseReceipt(result.feedbackRef, result.followUpPending);
};

export type CalibrationReviewOutcomeV1 =
  "approve-draft-creation" | "reject" | "return-for-revision";

/** 首次确认与中断后继续都使用已保存的决定。草案不会自动发布。 */
export const prepareCalibrationOutcome = (
  projectId: string,
  calibrationSuggestionRef: KindRef,
  approvalDecisionRef: KindRef,
  outcome: CalibrationReviewOutcomeV1,
) =>
  prepareCommand({
    projectId,
    branch:
      outcome === "approve-draft-creation"
        ? "warning-response.calibration-governance-draft"
        : "warning-response.calibration-review-outcome",
    payload: { schemaVersion: "1", calibrationSuggestionRef, approvalDecisionRef, outcome },
  });

export const sendCalibrationOutcome = async (request: PreparedCommandV1) => {
  const result = asRecord(unwrapQueryResult(await sendPreparedCommand(request)));
  if (request.branch === "warning-response.calibration-governance-draft")
    return asContractReference(result.knowledgeRevisionRef);
  if (result.outcome !== "rejected" && result.outcome !== "returned") throw drift();
  return asContractReference(result.deviationRecordRef);
};

// ------------------------------------------------------------------ 运行事实复核读取与批量人工修订

/**
 * 运行事实复核的读取目标：精确复核任务或精确事实任务。
 * 目标只携带真实引用，不携带任何授权声明；当前用户、工程与授权由服务端注入。
 */
export type RuleFactReviewTargetView = RuleFactReviewTargetV1;

/** 事实复核读取查询：事实分页、来源目录与单个来源正文三种读取。 */
export type RuleFactReviewQueryInput =
  | {
      readonly kind: "facts";
      readonly includeInputLabels?: boolean;
      readonly target: RuleFactReviewTargetView;
      readonly offset?: number;
      readonly limit?: number;
      /** 精确修订引用：给定即按该修订读取，不自动取最新。 */
      readonly revisionRef?: ContentArtifactRefV1;
    }
  | {
      readonly kind: "sources";
      readonly target: RuleFactReviewTargetView;
      readonly requirementId: string;
      readonly offset?: number;
      readonly limit?: number;
    }
  | {
      readonly kind: "source";
      readonly target: RuleFactReviewTargetView;
      readonly requirementId: string;
      readonly source: RuleRuntimeFactSourceV1;
    };

/** 事实复核的候选操作：沿用契约唯一的候选操作联合，不另造结构。 */
export type RuleFactReviewReplacementView = RuleRuntimeFactOperationV1;

/** 事实修订请求在确认这一刻定型：重试只重发同一份命令身份与载荷。 */
export interface PreparedRuleFactRevisionV1 {
  readonly projectId: string;
  readonly command: RuleFactRevisionCommandV1;
}

const parseRuleFact = <T>(
  schema: { safeParse: (value: unknown) => { success: boolean; data?: T } },
  value: unknown,
): T => {
  const parsed = schema.safeParse(value);
  if (!parsed.success || parsed.data === undefined) throw drift();
  return parsed.data;
};

/**
 * 读取运行事实：事实分页、要求冻结来源目录或单个来源的真实正文与登记值。
 * 请求体只含领域载荷，响应沿既有 succeeded 信封；形状漂移收敛为 TERMINAL_FAILURE。
 */
export const readRuleFactReview = async (
  projectId: string,
  query: RuleFactReviewQueryInput,
  signal?: AbortSignal,
): Promise<RuleFactReviewResultV1> => {
  const body = {
    kind: query.kind,
    target: query.target,
    ...(query.kind === "facts"
      ? {
          offset: query.offset ?? 0,
          limit: query.limit ?? 25,
          ...(query.includeInputLabels ? { includeInputLabels: true } : {}),
          ...(query.revisionRef === undefined ? {} : { revisionRef: query.revisionRef }),
        }
      : query.kind === "sources"
        ? {
            requirementId: query.requirementId,
            offset: query.offset ?? 0,
            limit: query.limit ?? 50,
          }
        : { requirementId: query.requirementId, source: query.source }),
  };
  const response = await postRaw({
    path: `/api/v1/projects/${encodeURIComponent(projectId)}/rule-facts/queries`,
    body: parseRuleFact(RuleFactReviewQueryV1Schema, body),
    ...(signal === undefined ? {} : { signal }),
  });
  return parseRuleFact(RuleFactReviewResultV1Schema, unwrapQueryResult(response));
};

/**
 * 准备事实修订命令：命令身份、幂等键与载荷在确认这一刻定型。
 * 只替换请求列出的操作，其余操作由服务端从原候选保留。
 */
export const prepareRuleFactRevision = (input: {
  readonly projectId: string;
  readonly candidateRef: ContentArtifactRefV1;
  readonly replacements: readonly RuleFactReviewReplacementView[];
  readonly reason: string;
}): PreparedRuleFactRevisionV1 => {
  const commandId = nextCommandId(input.projectId, "rule-facts.revise");
  const command = parseRuleFact(RuleFactRevisionCommandV1Schema, {
    schemaVersion: "1",
    commandId,
    idempotencyKey: commandId,
    issuedAt: new Date().toISOString(),
    candidateRef: input.candidateRef,
    replacements: input.replacements,
    reason: input.reason,
  });
  return Object.freeze({ projectId: input.projectId, command });
};

/** 提交事实修订：返回修订记录、后继候选与校验的精确引用。 */
export const sendRuleFactRevision = async (
  prepared: PreparedRuleFactRevisionV1,
  signal?: AbortSignal,
): Promise<RuleFactRevisionResultV1> => {
  const response = await postRaw({
    path: `/api/v1/projects/${encodeURIComponent(prepared.projectId)}/rule-facts/revisions`,
    body: prepared.command,
    ...(signal === undefined ? {} : { signal }),
  });
  return parseRuleFact(RuleFactRevisionResultV1Schema, unwrapQueryResult(response));
};
