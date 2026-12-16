export type ViewMode = "simple" | "full";
export type UserRole = "project-admin" | "operator";

export type RouteId =
  | "overview"
  | "materials"
  | "identification"
  | "assessment"
  | "response"
  | "decisions"
  | "trace"
  | "quality";

export interface ScopeTriple {
  readonly projectId: string;
  readonly spatialUnitId: string | null;
  readonly engineeringProcessId: string | null;
  readonly allScopeReadOnly: boolean;
}

export interface SpatialUnit {
  readonly spatialUnitId: string;
  readonly name: string;
  readonly mileageRange: string;
  readonly stratumNote: string;
  readonly definition: string;
}

export interface EngineeringProcess {
  readonly engineeringProcessId: string;
  readonly name: string;
  readonly definition: string;
  readonly generalizedProcessNodeIds: readonly string[];
  readonly bindingStatus: "已绑定" | "未绑定泛化工序";
  readonly bindingVersion?: string;
}

export type UnitCellState = "active" | "missing" | "empty" | "none";

export interface EvaluationUnit {
  readonly unitId: string;
  readonly spatialUnitId: string;
  readonly engineeringProcessId: string;
  readonly state: UnitCellState;
  readonly readiness: "已具备条件" | "缺资料" | "缺资料与机理" | "尚未建立";
  readonly riskLevelOrdinal?: number;
  readonly riskLevelId?: string;
  readonly riskCount: number;
  readonly ratedCount: number;
  readonly pendingEvidenceCount: number;
  readonly warningActive: boolean;
  readonly summaryLine: string;
  readonly missingItems: readonly { kind: string; name: string; owner: string }[];
  readonly mechanismRefs: readonly string[];
  readonly boundSegmentsCount: number;
  readonly unboundSegmentsCount: number;
  readonly evidence: readonly (readonly [string, string])[];
}

export interface TodoItem {
  readonly id: string;
  readonly title: string;
  readonly unitId: string;
  readonly spatialUnitId: string;
  readonly engineeringProcessId: string;
  readonly why: string;
  readonly who: string;
  readonly operatorActionable: boolean;
  readonly actionLabel: string;
  readonly targetRoute: RouteId;
  readonly evidence: readonly (readonly [string, string])[];
}

export interface RecentConclusion {
  readonly id: string;
  readonly kind: "识别" | "评估" | "预警" | "处置";
  readonly spatialUnitId: string;
  readonly engineeringProcessId: string;
  readonly value: string;
  readonly timestamp: string;
  readonly actor: string;
  readonly evidence: readonly (readonly [string, string])[];
}

export interface SourceDocument {
  readonly docId: string;
  readonly title: string;
  readonly category: "专项施工方案" | "地质勘察说明" | "施工工序日志" | "监测台账与断面图";
  readonly segmentCount: number;
  readonly boundSegmentCount: number;
  readonly status: "已解析并绑定" | "含未绑定段落" | "缺失待补传";
  readonly spatialUnitRefs: readonly string[];
  readonly updatedAt: string;
  readonly excerptSegments: readonly {
    readonly segmentId: string;
    readonly pageRef: string;
    readonly boundUnitIds: readonly string[];
    readonly bindingState: "已绑定本单元" | "未绑定单元";
    readonly text: string;
  }[];
}

export interface MonitoringSample {
  readonly sampleKey: string;
  readonly stage: string;
  readonly stratum: string;
  readonly pressureKpa: number;
  readonly settlementMm: number;
  readonly sampledAt: string;
  readonly availableAt: string;
  readonly revision: number;
  readonly note?: string;
  readonly pressureScore: number;
  readonly stratumScore: number;
  readonly settlementScore: number;
  readonly pScore: number;
  readonly cScore: number;
  readonly riskLevelId: string;
  readonly riskLevelOrdinal: number;
  readonly acceptedMaximumId: string;
  readonly settlementHit: boolean;
  readonly pressureHit: boolean;
  readonly jointHit: boolean;
}

export interface IdentificationStageItem {
  readonly stepNo: number;
  readonly name: string;
  readonly status: "已完成";
  readonly outputSummary: string;
}

export interface RetrievalHit {
  readonly rank: number;
  readonly mechanismId: string;
  readonly mechanismType: string;
  readonly processNodes: readonly string[];
  readonly vectorScore: number;
  readonly bm25Score: number;
  readonly fusedScore: number;
  readonly sourceSegmentId: string;
}

export interface StandardizedRiskRecord {
  readonly recordId: string;
  readonly title: string;
  readonly spatialUnitId: string;
  readonly engineeringProcessId: string;
  readonly generalizedProcessNodeId: string;
  readonly mechanismId: string;
  readonly mechanismType: string;
  readonly riskLevelId: string;
  readonly riskLevelOrdinal: number;
  readonly confidence: number;
  readonly acceptStatus: "已验收生效" | "待管理员验收" | "待补证定级";
  readonly sourceSegmentIds: readonly string[];
  readonly summary: string;
  readonly runId: string;
  readonly monitoringIndicators: readonly string[];
}

export interface IndicatorAssessmentItem {
  readonly indicatorId: string;
  readonly name: string;
  readonly dimension: "发生可能性 (P)" | "后果严重性 (C)";
  readonly weightLabel: string;
  readonly rawValue: string;
  readonly thresholdOrRule: string;
  readonly score: number | null;
  readonly state: "实测取值" | "资料事实" | "缺实测 · 暂评";
  readonly sourceRef: string;
  readonly excerpt: string;
}

export interface AssessmentCaseProfile {
  readonly profileId: string;
  readonly label: string;
  readonly recordId: string;
  readonly assessmentRecordId: string;
  readonly riskTitle: string;
  readonly sampleKey: string;
  readonly pScore: number;
  readonly cScore: number;
  readonly pBandIndex: number;
  readonly cBandIndex: number;
  readonly riskLevelId: string;
  readonly riskLevelOrdinal: number;
  readonly acceptedMaximumLabel: string;
  readonly ratedRatio: string;
  readonly formulaText: string;
  readonly boundaryNote?: string;
  readonly warningTriggers: readonly {
    readonly label: string;
    readonly detail: string;
    readonly hit: boolean;
  }[];
  readonly frozenVersions: readonly (readonly [string, string])[];
  readonly indicators: readonly IndicatorAssessmentItem[];
}

export interface ResponseMeasureItem {
  readonly measureId: string;
  readonly title: string;
  readonly category: string;
  readonly steps: readonly string[];
  readonly checks: {
    readonly applicability: { pass: boolean; note: string };
    readonly resources: { pass: boolean; note: string };
    readonly contraindications: { pass: boolean; note: string };
  };
  readonly progressDone: number;
  readonly progressTotal: number;
  readonly unit: string;
  readonly completionCriteria: string;
}

export interface DecisionItem {
  readonly id: string;
  readonly approvalPoint: "识别验收" | "评分接受" | "处置采纳与关闭" | "校准批准" | "预警确认";
  readonly blocksDownstream: boolean;
  readonly title: string;
  readonly objectRef: string;
  readonly scopeLabel: string;
  readonly spatialUnitId: string;
  readonly engineeringProcessId: string;
  readonly submitter: string;
  readonly submittedAt: string;
  readonly summary: string;
  readonly detailKv: readonly (readonly [string, string])[];
  readonly state: "pending" | "approved" | "returned" | "acked";
  readonly returnReason?: string;
  readonly allowOverrideScore?: boolean;
}

export interface AuditEntry {
  readonly auditId: string;
  readonly time: string;
  readonly activity: string;
  readonly source: string;
  readonly submitter: string;
  readonly decider: string;
  readonly objectVersion: string;
  readonly result: string;
  readonly reason: string;
}

export interface TraceSegment {
  readonly index: number;
  readonly name: string;
  readonly entityRef: string;
  readonly title: string;
  readonly subtitle: string;
  readonly proved: boolean;
  readonly frozenVersion?: string;
  readonly details: readonly (readonly [string, string])[];
}

export interface QualityMetric {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly status: "computed" | "pending";
  readonly valueText: string;
  readonly ratioText: string;
  readonly note: string;
}

export interface WorkbenchTaskItem {
  readonly taskId: string;
  readonly title: string;
  readonly scopeLabel: string;
  readonly spatialUnitId: string;
  readonly engineeringProcessId: string;
  readonly status: "已完成" | "待回应" | "排队中" | "已取消";
  readonly updatedAt: string;
  readonly progressText: string;
  readonly budgetText?: string;
  readonly targetRoute: RouteId;
  readonly responseActionLabel?: string;
}

export interface HoldoutMatrixCell {
  readonly pBand: number;
  readonly cBand: number;
  readonly riskLevelOrdinal: number;
  readonly holdoutCount: number;
}
