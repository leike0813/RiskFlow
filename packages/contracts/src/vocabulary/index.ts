import { z } from "zod";

export const MonitoringFeatureTypeV1Schema = z.enum([
  "short-term-slope",
  "acceleration",
  "dominant-frequency",
  "anomaly-score",
]);
export type MonitoringFeatureTypeV1 = z.infer<typeof MonitoringFeatureTypeV1Schema>;

export const PROCESS_NODE_VALUES = [
  "扩径准备",
  "变径空间扩挖",
  "刀盘扩径",
  "盾体扩径",
  "缩径转换",
] as const;

export const EQUIPMENT_COMPONENT_VALUES = [
  "小盾构",
  "扩径模块",
  "扩挖机构",
  "拼装机械臂",
  "伸缩帽檐",
  "反力系统",
  "推进系统",
  "焊接装配单元",
] as const;

export const STRUCTURAL_COMPONENT_VALUES = ["钢管片", "锚杆", "尾盾"] as const;

export const STATE_PARAMETER_DESCRIPTION_VALUES = [
  "盾体直径",
  "刀盘直径",
  "主驱动伸出量",
  "土仓/泥水压力",
  "注浆参数",
  "支护状态",
  "反力体系状态",
  "焊接/拼装状态",
] as const;

export const MONITORING_INDICATOR_VALUES = [
  "地表沉降",
  "支护结构变形",
  "地下水位",
  "泥水压力",
  "注浆压力",
  "盾构姿态参数",
  "管线沉降",
  "建构筑物沉降",
] as const;

export const RISK_MECHANISM_TYPE_VALUES = [
  "掌子面稳定性失效",
  "支护结构失效",
  "渗流突涌",
  "过挖与地表沉降",
  "施工装备故障",
  "装配连接失效",
] as const;

export const PROCESS_DEPENDENCY_RELATION_TYPE_VALUES = [
  "时间先后关系",
  "资源依赖关系",
  "受力依赖关系",
  "作用关系",
] as const;

export const APPLICABILITY_METADATA_DIMENSION_VALUES = [
  "施工工法数据",
  "地层条件数据",
  "工程阶段数据",
] as const;

export const RISK_ASSESSMENT_INDICATOR_TYPE_VALUES = [
  "发生可能性评估指标",
  "后果严重性评估指标",
] as const;

export const QUANTITATIVE_INDICATOR_GROUP_VALUES = [
  "地质与围岩条件",
  "地下水与渗透条件",
  "开挖与支护参数",
  "施工工艺与设备参数",
  "监测量测与周边环境",
] as const;

export const WARNING_TRIGGER_TYPE_VALUES = [
  "风险等级超过风险可接受阈值",
  "监测指标越限",
  "趋势/加速度/异常评分越限",
  "多指标联合规则命中",
] as const;

export const ProcessNodeSchema = z.enum(PROCESS_NODE_VALUES);
export type ProcessNode = z.infer<typeof ProcessNodeSchema>;

export const EquipmentComponentSchema = z.enum(EQUIPMENT_COMPONENT_VALUES);
export type EquipmentComponent = z.infer<typeof EquipmentComponentSchema>;

export const StructuralComponentSchema = z.enum(STRUCTURAL_COMPONENT_VALUES);
export type StructuralComponent = z.infer<typeof StructuralComponentSchema>;

export const StateParameterDescriptionSchema = z.enum(STATE_PARAMETER_DESCRIPTION_VALUES);
export type StateParameterDescription = z.infer<typeof StateParameterDescriptionSchema>;

export const MonitoringIndicatorSchema = z.enum(MONITORING_INDICATOR_VALUES);
export type MonitoringIndicator = z.infer<typeof MonitoringIndicatorSchema>;

export const RiskMechanismTypeSchema = z.enum(RISK_MECHANISM_TYPE_VALUES);
export type RiskMechanismType = z.infer<typeof RiskMechanismTypeSchema>;

export const ProcessDependencyRelationTypeSchema = z.enum(PROCESS_DEPENDENCY_RELATION_TYPE_VALUES);
export type ProcessDependencyRelationType = z.infer<typeof ProcessDependencyRelationTypeSchema>;

export const ApplicabilityMetadataDimensionSchema = z.enum(APPLICABILITY_METADATA_DIMENSION_VALUES);
export type ApplicabilityMetadataDimension = z.infer<typeof ApplicabilityMetadataDimensionSchema>;

export const RiskAssessmentIndicatorTypeSchema = z.enum(RISK_ASSESSMENT_INDICATOR_TYPE_VALUES);
export type RiskAssessmentIndicatorType = z.infer<typeof RiskAssessmentIndicatorTypeSchema>;

export const QuantitativeIndicatorGroupSchema = z.enum(QUANTITATIVE_INDICATOR_GROUP_VALUES);
export type QuantitativeIndicatorGroup = z.infer<typeof QuantitativeIndicatorGroupSchema>;

export const WarningTriggerTypeSchema = z.enum(WARNING_TRIGGER_TYPE_VALUES);
export type WarningTriggerType = z.infer<typeof WarningTriggerTypeSchema>;

/* -------------------------------------------------------------------------- */
/* C34 处置域枚举（design D-03）                                               */
/*                                                                            */
/* 只读界面暴露的任务状态、校准状态、类型化操作 kind 及其校验枚举在此定义一次； */
/* core 消费并 re-export，同一领域枚举不得在 core 与 contracts 重复定义。       */
/* -------------------------------------------------------------------------- */

export const WARNING_RESPONSE_TASK_STATUS_VALUES = ["open", "closed"] as const;
export const WarningResponseTaskStatusV1Schema = z.enum(WARNING_RESPONSE_TASK_STATUS_VALUES);
export type WarningResponseTaskStatusV1 = z.infer<typeof WarningResponseTaskStatusV1Schema>;

export const CALIBRATION_SUGGESTION_STATUS_VALUES = [
  "pending-review",
  "returned",
  "rejected",
  "approved-for-draft",
] as const;
export const CalibrationSuggestionStatusV1Schema = z.enum(CALIBRATION_SUGGESTION_STATUS_VALUES);
export type CalibrationSuggestionStatusV1 = z.infer<typeof CalibrationSuggestionStatusV1Schema>;

/** 六个分支与目标定义类型一一对应；只暴露 kind，不上移完整配置 Schema。 */
export const CALIBRATION_OPERATION_KIND_VALUES = [
  "replace-weight-entry",
  "replace-risk-matrix-band",
  "replace-risk-acceptance-threshold",
  "replace-monitoring-warning-threshold",
  "replace-deviation-policy",
  "replace-scoring-rule-interval",
] as const;
export const CalibrationOperationKindV1Schema = z.enum(CALIBRATION_OPERATION_KIND_VALUES);
export type CalibrationOperationKindV1 = z.infer<typeof CalibrationOperationKindV1Schema>;

/** 已存比较形状：单边 gt/gte/lt/lte 携带 boundary，outside 携带 lower/upper；无新比较逻辑。 */
export const COMPARISON_OPERATOR_VALUES = ["gt", "gte", "lt", "lte", "outside"] as const;
export const ComparisonOperatorV1Schema = z.enum(COMPARISON_OPERATOR_VALUES);
export type ComparisonOperatorV1 = z.infer<typeof ComparisonOperatorV1Schema>;

/** 校准公开治理入口的闭合决定取值（design D-03/D-08）。 */
export const CALIBRATION_REVIEW_OUTCOMES_V1 = ["reject", "return-for-revision"] as const;
export const CalibrationReviewOutcomeV1Schema = z.enum(CALIBRATION_REVIEW_OUTCOMES_V1);
export type CalibrationReviewOutcomeV1 = z.infer<typeof CalibrationReviewOutcomeV1Schema>;

export const CALIBRATION_GOVERNANCE_DRAFT_OUTCOME_V1 = "approve-draft-creation" as const;
export const CalibrationGovernanceDraftOutcomeV1Schema = z.literal(
  CALIBRATION_GOVERNANCE_DRAFT_OUTCOME_V1,
);
export type CalibrationGovernanceDraftOutcomeV1 = z.infer<
  typeof CalibrationGovernanceDraftOutcomeV1Schema
>;

/**
 * 重评原因唯一常量（design D-03、D-12）。
 *
 * 它同时是工作流 `reassess` 入口的原因 Schema 与 C34 只读解释的原因 Schema，
 * 不再在 ports 或 core 分别内联枚举。C25 侧的重评原因码沿其既有公开契约
 * （`weight-or-strategy`），由 core 的 `assessmentReasonForWorkflowReassessmentV1`
 * 单向映射连接，不在此处混合两套取值。
 */
export const WORKFLOW_REASSESSMENT_REASONS_V1 = [
  "monitoring-snapshot",
  "applicability-metadata",
  "applicable-rule-set",
  "weight-strategy",
  "risk-matrix",
] as const;
export const WorkflowReassessmentReasonV1Schema = z.enum(WORKFLOW_REASSESSMENT_REASONS_V1);
export type WorkflowReassessmentReasonV1 = z.infer<typeof WorkflowReassessmentReasonV1Schema>;

/* -------------------------------------------------------------------------- */
/* C06 访问域枚举（design D-04）                                               */
/*                                                                            */
/* 预设角色与资料可见范围只在此定义一次；core 访问域与工程工作区载荷直接消费， */
/* 不在两处维护同一组取值。                                                    */
/* -------------------------------------------------------------------------- */

export const LOCAL_ACCOUNT_STATUS_V1_VALUES = ["active", "disabled"] as const;
export const LocalAccountStatusV1Schema = z.enum(LOCAL_ACCOUNT_STATUS_V1_VALUES);
export type LocalAccountStatusV1 = z.infer<typeof LocalAccountStatusV1Schema>;

export const PROJECT_ACCESS_STATUS_V1_VALUES = ["active", "suspended"] as const;
export const ProjectAccessStatusV1Schema = z.enum(PROJECT_ACCESS_STATUS_V1_VALUES);
export type ProjectAccessStatusV1 = z.infer<typeof ProjectAccessStatusV1Schema>;

export const SPATIAL_ACCESS_STATUS_V1_VALUES = ["active", "inactive"] as const;
export const SpatialAccessStatusV1Schema = z.enum(SPATIAL_ACCESS_STATUS_V1_VALUES);
export type SpatialAccessStatusV1 = z.infer<typeof SpatialAccessStatusV1Schema>;

/**
 * 历史角色名：只用于解析历史成员修订与历史授权快照，新写入不再接受。
 * 当前判权只读下面的「角色 → 动作」平表（core/access/policy.ts）。
 */
export const PRESET_ROLE_V1_VALUES = [
  "system-administrator",
  "project-risk-manager",
  "reviewer",
  "field-responder",
  "business-viewer",
] as const;
export const PresetRoleV1Schema = z.enum(PRESET_ROLE_V1_VALUES);
export type PresetRoleV1 = z.infer<typeof PresetRoleV1Schema>;

/** 工程级角色：一个工程成员只担任其中一个。 */
export const PROJECT_ROLE_V1_VALUES = ["project-administrator", "operator"] as const;
export const ProjectRoleV1Schema = z.enum(PROJECT_ROLE_V1_VALUES);
export type ProjectRoleV1 = z.infer<typeof ProjectRoleV1Schema>;

/**
 * 系统级授予：账号行上的 `business.local_accounts.system_administrator`，
 * 不是工程角色，也不因该授予获得任何工程业务动作。
 */
export const SYSTEM_ACCESS_GRANT_V1 = "system-administrator" as const;
export type SystemAccessGrantV1 = typeof SYSTEM_ACCESS_GRANT_V1;

/** 动作是业务命令与读面的唯一命名与判权单位；一个面可属多个动作。 */
export const ACTION_V1_VALUES = [
  "register-source-and-monitoring",
  "freeze-identification-and-assessment-input",
  "start-identification",
  "start-assessment",
  "perform-scoring",
  "propose-response-recommendation",
  "record-execution-and-feedback",
  "submit-calibration-suggestion",
  "supplement-site-facts-and-corrections",
  "read-project-business-facts",
  "read-source-content-and-originals",
  "export-report",
  "manage-assistant-task",
  "confirm-assistant-command",
  "accept-identification-results",
  "accept-or-revise-scoring",
  "acknowledge-warning",
  "adopt-and-close-response",
  "approve-calibration",
  "submit-rule-and-knowledge-revision",
  "publish-deactivate-and-rollback",
  "assemble-applicable-rule-set",
  "read-audit-and-trace",
  "manage-project",
  "manage-system",
  "govern-system-knowledge",
  "manage-assistant-session",
] as const;
export const ActionV1Schema = z.enum(ACTION_V1_VALUES);
export type ActionV1 = z.infer<typeof ActionV1Schema>;

/** 动作展示名：无权态据此说明所需动作。 */
export const ACTION_V1_DISPLAY_NAMES: Readonly<Record<ActionV1, string>> = Object.freeze({
  "register-source-and-monitoring": "登记资料与监测",
  "freeze-identification-and-assessment-input": "冻结识别与评估输入",
  "start-identification": "启动识别",
  "start-assessment": "发起评估",
  "perform-scoring": "执行评分",
  "propose-response-recommendation": "提出处置建议",
  "record-execution-and-feedback": "登记执行与反馈",
  "submit-calibration-suggestion": "提交校准建议",
  "supplement-site-facts-and-corrections": "补充现场事实与修正",
  "read-project-business-facts": "读工程业务事实",
  "read-source-content-and-originals": "读资料正文与原件",
  "export-report": "导出报告",
  "manage-assistant-task": "发起、继续与取消助手任务",
  "confirm-assistant-command": "确认助手写命令",
  "accept-identification-results": "验收识别结果",
  "accept-or-revise-scoring": "接受或改判评分",
  "acknowledge-warning": "确认预警",
  "adopt-and-close-response": "采纳与关闭处置",
  "approve-calibration": "批准校准",
  "submit-rule-and-knowledge-revision": "提交规则与知识修订",
  "publish-deactivate-and-rollback": "发布、停用与回滚",
  "assemble-applicable-rule-set": "组装适用规则集",
  "read-audit-and-trace": "读审计与追溯",
  "manage-project": "工程管理",
  "manage-system": "系统管理",
  "govern-system-knowledge": "系统级知识治理",
  "manage-assistant-session": "发起、继续与结束助手会话",
});

export const SOURCE_VISIBILITY_V1_VALUES = ["project-shared", "restricted"] as const;
export const SourceVisibilityV1Schema = z.enum(SOURCE_VISIBILITY_V1_VALUES);
export type SourceVisibilityV1 = z.infer<typeof SourceVisibilityV1Schema>;

/* -------------------------------------------------------------------------- */
/* C08 清洗域枚举（design D-06）                                               */
/*                                                                            */
/* 处置结论与拒绝分类是正式清洗结果的领域取值，公开投影与 core 清洗 Schema    */
/* 共用同一组定义。                                                            */
/* -------------------------------------------------------------------------- */

export const DATA_CLEANING_DISPOSITION_V1_VALUES = ["accepted", "rejected"] as const;
export const DataCleaningDispositionV1Schema = z.enum(DATA_CLEANING_DISPOSITION_V1_VALUES);
export type DataCleaningDispositionV1 = z.infer<typeof DataCleaningDispositionV1Schema>;

export const DATA_CLEANING_REJECTION_CLASS_V1_VALUES = ["repairable", "terminal"] as const;
export const DataCleaningRejectionClassV1Schema = z.enum(DATA_CLEANING_REJECTION_CLASS_V1_VALUES);
export type DataCleaningRejectionClassV1 = z.infer<typeof DataCleaningRejectionClassV1Schema>;

export const SOURCE_DOCUMENT_TYPES_V1 = [
  { value: "engineering-context", label: "工程与空间条件" },
  { value: "geotechnical-environment", label: "地质与环境调查" },
  { value: "equipment-components", label: "设备与构件" },
  { value: "construction-handover", label: "施工组织与交接" },
  { value: "monitoring-layout", label: "监测布置与测点" },
  { value: "monitoring-baseline", label: "初始观测" },
  { value: "monitoring-observations", label: "监测原始记录" },
  { value: "inspection", label: "检查与巡检" },
  { value: "personnel-operations", label: "人员与作业" },
  { value: "resources-logistics", label: "资源与物流" },
  { value: "technical-reference", label: "技术标准与管理文件" },
  { value: "other", label: "其他" },
] as const;
export const SourceDocumentTypeV1Schema = z.enum(
  SOURCE_DOCUMENT_TYPES_V1.map((entry) => entry.value),
);
export type SourceDocumentTypeV1 = z.infer<typeof SourceDocumentTypeV1Schema>;

export const SOURCE_COLUMN_SEMANTICS_V1 = [
  { value: "sample-key", label: "样本编号" },
  { value: "point-id", label: "测点编号" },
  { value: "observed-at", label: "观测时间" },
  { value: "date", label: "观测日期" },
  { value: "time", label: "观测时刻" },
  { value: "value", label: "原始观测值" },
  { value: "unit", label: "原始计量单位" },
  { value: "available-at", label: "来源可用时间" },
  { value: "recorded-at", label: "来源记录时间" },
  { value: "quality", label: "报告质量" },
  { value: "instrument", label: "仪器" },
  { value: "operator", label: "观测人" },
  { value: "note", label: "备注" },
  { value: "ignore", label: "不导入" },
] as const;
export const SourceColumnSemanticV1Schema = z.enum(
  SOURCE_COLUMN_SEMANTICS_V1.map((entry) => entry.value),
);
export type SourceColumnSemanticV1 = z.infer<typeof SourceColumnSemanticV1Schema>;

export const MATERIAL_CATEGORY_VALUES_V1 = [
  "standard",
  "reference",
  "engineering",
  "monitoring",
] as const;
export const MaterialCategoryV1Schema = z.enum(MATERIAL_CATEGORY_VALUES_V1);
export type MaterialCategoryV1 = z.infer<typeof MaterialCategoryV1Schema>;

export const PROJECT_RULE_PURPOSE_VALUES_V1 = [
  "identification-constraint",
  "objective-scoring",
  "judgment-scoring",
  "manual-check",
] as const;
export const ProjectRulePurposeV1Schema = z.enum(PROJECT_RULE_PURPOSE_VALUES_V1);
export type ProjectRulePurposeV1 = z.infer<typeof ProjectRulePurposeV1Schema>;

export const RULE_COVERAGE_STATUS_VALUES_V1 = [
  "rule",
  "manual-check",
  "not-applicable",
  "needs-input",
  "unsupported",
] as const;
export const RuleCoverageStatusV1Schema = z.enum(RULE_COVERAGE_STATUS_VALUES_V1);
export type RuleCoverageStatusV1 = z.infer<typeof RuleCoverageStatusV1Schema>;

/** 四个审批点（design D-04／D-24）：人工决定的唯一入口；知识发布与规则事实生效由各自命令自带确认。 */
export const APPROVAL_POINT_V1_VALUES = [
  "identification-acceptance",
  "scoring-acceptance",
  "response-adoption",
  "calibration-approval",
] as const;
export const ApprovalPointV1Schema = z.enum(APPROVAL_POINT_V1_VALUES);
export type ApprovalPointV1 = z.infer<typeof ApprovalPointV1Schema>;

/** 审批提交五态（design D-05）：approved／returned／withdrawn／superseded 为终态，不可改写。 */
export const APPROVAL_SUBMISSION_STATUS_V1_VALUES = [
  "submitted",
  "approved",
  "returned",
  "withdrawn",
  "superseded",
] as const;
export const ApprovalSubmissionStatusV1Schema = z.enum(APPROVAL_SUBMISSION_STATUS_V1_VALUES);
export type ApprovalSubmissionStatusV1 = z.infer<typeof ApprovalSubmissionStatusV1Schema>;
