import { AssessmentSourceFieldFactsV1Schema, SiteNoteV1Schema } from "./ports/index.js";
import { z } from "zod";
import {
  EvidenceReferenceSchema,
  EvaluationUnitRefV1Schema,
  IsoDateTimeSchema,
  VersionReferenceSchema,
  type VersionReference,
} from "./common/index.js";

const id = z.uuid();
const version = z.int().nonnegative();
const unit = EvaluationUnitRefV1Schema.optional();
const message = z.string().trim().min(1).max(8192);
export const standaloneTaskTypes: readonly string[] = [
  "data-cleaning",
  "source-ingestion",
  "knowledge-authoring",
  "project-rule-compilation",
];
export const AssistantWorkKeySchema = z.strictObject({
  kind: z.enum(["run", "standalone"]),
  ref: VersionReferenceSchema,
});
export type AssistantWorkKey = z.infer<typeof AssistantWorkKeySchema>;
const status = z.enum(["running", "waiting", "completed", "failed", "cancelled", "unknown"]);
const before = z.string().min(1).max(4096).optional();
const workItem = z.strictObject({
  work: AssistantWorkKeySchema,
  title: z.string().min(1),
  startedAt: IsoDateTimeSchema,
  status,
  stage: z.string().optional(),
  taskRef: VersionReferenceSchema.optional(),
  waitingKind: z.string().optional(),
  result: z.string().optional(),
  scope: z.string().optional(),
});
export type AssistantWorkItem = z.infer<typeof workItem>;

const reasons: Record<string, string> = {
  "measure-category-unbound": "请系统管理员在处置策略中绑定该风险或其原机理条目的类别。",
  "measure-candidates-empty": "请项目管理员核对措施库的风险类别、适用条件和预警触发类型。",
  "measure-candidates-unavailable": "请项目管理员核对措施库发布与处置配置。",
  "site-context-missing": "请系统管理员补充本区段可读的现场记录。",
  "agent-task-failed": "建议生成失败。请在智能助手任务中查看失败原因。",
  "task-unavailable": "请刷新并打开当前版本的未关闭任务。",
  "recommendation-validation-rejected": "请项目管理员核对工程规则及现场限制。",
};
export const recommendationBlockMessage = (code: string) =>
  Object.hasOwn(reasons, code) ? reasons[code]! : "请核对处置依据后重试。";

const selection = z.discriminatedUnion("kind", [
  SiteNoteV1Schema,
  z.strictObject({
    kind: z.literal("freezeAssessment"),
    risk: VersionReferenceSchema,
    projectRevision: VersionReferenceSchema,
    applicability: VersionReferenceSchema,
    snapshots: z.array(VersionReferenceSchema).max(64),
    sources: z.array(VersionReferenceSchema).max(256),
    sourceFieldFacts: AssessmentSourceFieldFactsV1Schema.optional(),
    supplementaryEvidenceReferences: z.array(EvidenceReferenceSchema).min(1).max(256).optional(),
  }),
  z.strictObject({ kind: z.literal("startAssessment"), preparation: VersionReferenceSchema }),
  z.strictObject({
    kind: z.literal("freezeMonitoring"),
    series: VersionReferenceSchema,
    policy: VersionReferenceSchema,
    cutoff: IsoDateTimeSchema,
  }),
  z.strictObject({
    kind: z.literal("recordExecution"),
    recommendation: VersionReferenceSchema,
    occurredAt: IsoDateTimeSchema,
    evidence: z.array(EvidenceReferenceSchema).min(1),
  }),
  z.strictObject({
    kind: z.literal("recordFeedback"),
    execution: VersionReferenceSchema,
    snapshot: VersionReferenceSchema,
    artifact: VersionReferenceSchema,
    assessment: VersionReferenceSchema,
    occurredAt: IsoDateTimeSchema,
  }),
  z.strictObject({
    kind: z.literal("generateRecommendation"),
    task: VersionReferenceSchema,
    site: VersionReferenceSchema,
  }),
  z.strictObject({
    kind: z.literal("registerSource"),
    batchId: z.string().min(1),
    expectedRevision: z.int().positive(),
    itemId: z.string().min(1),
  }),
  z.strictObject({
    kind: z.literal("registerMonitoring"),
    delivery: z.record(z.string(), z.unknown()),
  }),
  z.strictObject({
    kind: z.literal("compileRuleDraft"),
    sessionId: z.string().min(1),
    expectedRevision: z.int().positive(),
  }),
  z.strictObject({
    kind: z.literal("saveKnowledgeDraft"),
    draft: z.record(z.string(), z.unknown()),
  }),
  z.strictObject({
    kind: z.literal("exportReport"),
    source: VersionReferenceSchema,
    policy: VersionReferenceSchema,
  }),
]);
export type AssistantSelection = z.infer<typeof selection>;

/** 知识对象类型的业务名称；目录与概览共用，不把契约枚举直接展示给用户。 */
export const DEFINITION_TYPE_LABELS_V1 = {
  "process-model": "工序模型",
  "risk-mechanism": "风险源清单",
  "standard-library": "规范标准库",
  "case-library": "类比工程案例库",
  "structured-scoring-rule": "结构化评分规则",
  "applicable-rule-set": "适用规则集",
  "risk-matrix": "风险矩阵",
  "measure-library": "措施库",
  "indicator-system": "指标体系",
  "indicator-field-mapping": "字段映射",
  "weight-set": "权重",
  "scoring-strategy": "评分策略",
  "risk-acceptance-threshold": "风险可接受阈值",
  "monitoring-warning-threshold": "监测预警阈值",
  "joint-trigger-policy": "联合触发规则",
  "forecast-policy": "预测策略",
  "deviation-policy": "偏差策略",
} as const;

export const selectionActions = {
  "record-site-note": ["登记", "现场说明"],
  freezeAssessment: ["冻结", "评估输入"],
  startAssessment: ["启动", "评估"],
  freezeMonitoring: ["冻结", "监测快照"],
  recordExecution: ["登记", "执行记录"],
  recordFeedback: ["登记", "处置反馈"],
  registerSource: ["登记", "资料"],
  registerMonitoring: ["登记", "监测记录"],
  compileRuleDraft: ["编制", "规则草稿"],
  saveKnowledgeDraft: ["保存", "知识草稿"],
  generateRecommendation: ["生成", "处置建议"],
  exportReport: ["导出", "报告"],
} as const;
// 只接受能完整归属于本轮动作和目标的原话，未识别的限定条件保留为疑义。
export function directRequest(
  text: string,
  verbs: readonly string[],
  objects: readonly string[],
  qualifiers: readonly string[] = [],
) {
  let rest = text.replaceAll(/\s/gu, "");
  const verb = verbs.find((word) => rest.includes(word));
  if (!verb) return false;
  rest = rest.replace(verb, "");
  for (const word of objects) {
    if (!rest.includes(word)) return false;
    rest = rest.replace(word, "");
  }
  for (const word of qualifiers) rest = rest.replace(word, "");
  return !rest.replace(
    /麻烦|帮我|请|现在|立即|直接|把|给我|使用|用|为|对|将|的|一下|吧|[，,。！!]/gu,
    "",
  );
}

export function acceptsSelection(text: string, selected: AssistantSelection) {
  const [verb, object] = selectionActions[selected.kind];
  const qualifiers = ["当前", "选中", "这份", "本次", "这条"];
  if (selected.kind === "registerSource")
    return directRequest(text, ["登记为工程资料", verb], [object], [...qualifiers, "工程"]);
  if (selected.kind === "generateRecommendation") qualifiers.push("现场记录", "现场", "根据", "按");
  if (selected.kind === "saveKnowledgeDraft") {
    const pkg = selected.draft.candidatePackage;
    if (pkg && typeof pkg === "object") {
      const type =
        "members" in pkg
          ? "structured-scoring-rule"
          : "definitionType" in pkg
            ? pkg.definitionType
            : undefined;
      const label =
        typeof type === "string" && Object.hasOwn(DEFINITION_TYPE_LABELS_V1, type)
          ? DEFINITION_TYPE_LABELS_V1[type as keyof typeof DEFINITION_TYPE_LABELS_V1]
          : undefined;
      if (label && text.includes(label))
        return directRequest(text, [verb], [label, "草稿"], [...qualifiers, "知识"]);
    }
  }
  return directRequest(text, [verb], [object], qualifiers);
}

export const AssistantRequestSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("list"), before: id.optional() }),
  z.strictObject({ kind: z.literal("detail"), id, before: z.int().positive().optional() }),
  z.strictObject({
    kind: z.literal("works"),
    unit,
    status: status.optional(),
    query: z.string().trim().max(120).optional(),
    before,
  }),
  z
    .strictObject({
      kind: z.literal("workflow"),
      taskRef: VersionReferenceSchema.optional(),
      work: AssistantWorkKeySchema.optional(),
      before,
    })
    .refine((v) => !!v.taskRef !== !!v.work),
  z.strictObject({ kind: z.literal("awaiting"), unit }),
  z.strictObject({ kind: z.literal("create"), id }),
  z
    .strictObject({
      kind: z.literal("send"),
      id,
      version,
      turnId: id,
      text: message,
      selection: selection.optional(),
      unit,
      taskRef: VersionReferenceSchema.optional(),
      work: AssistantWorkKeySchema.optional(),
    })
    .refine(
      (v) =>
        !(v.taskRef && v.work) &&
        (!v.selection ||
          (!!v.unit && !v.taskRef && !v.work && acceptsSelection(v.text, v.selection))),
    ),
  z.strictObject({ kind: z.literal("end"), id, version }),
]);
export type AssistantRequest = z.infer<typeof AssistantRequestSchema>;
export const AssistantLinkSchema = z.strictObject({
  resultRef: VersionReferenceSchema.optional(),
  work: AssistantWorkKeySchema.optional(),
  label: z.string().min(1).max(1024),
  path: z
    .string()
    .regex(/^\/(?![/\\])[^\\\r\n]*$/)
    .optional(),
});
export type AssistantLink = z.infer<typeof AssistantLinkSchema>;
const session = z.strictObject({
  id,
  title: z.string().min(1),
  version,
  updatedAt: IsoDateTimeSchema,
  ended: z.boolean(),
  runRef: VersionReferenceSchema.optional(),
  workKind: AssistantWorkKeySchema.shape.kind.optional(),
});
export type AssistantSessionInfo = z.infer<typeof session>;
export type AssistantStoredSession = AssistantSessionInfo & {
  releaseRef: VersionReference;
  modelRef: VersionReference;
};
const activity = z.strictObject({
  id: z.string().min(1),
  label: z.string().min(1).max(128),
  state: z.enum(["started", "completed", "failed"]),
});
export type AssistantActivity = z.infer<typeof activity>;
const turn = z.strictObject({
  activities: z.array(activity).optional(),
  id,
  version,
  text: message,
  unit,
  createdAt: IsoDateTimeSchema,
  state: z.enum(["running", "waiting", "completed", "failed", "stopped"]),
  answer: z.string(),
  retryRead: z.boolean().optional(),
  totalTokens: z.int().nonnegative().optional(),
  partialTokens: z.int().nonnegative().optional(),
  unconfirmedItems: z.array(z.int().positive()).optional(),
  sources: z.array(AssistantLinkSchema),
  actions: z.array(AssistantLinkSchema),
});
export type AssistantTurn = z.infer<typeof turn>;
export type AssistantStoredTurn = Omit<AssistantTurn, "sources" | "actions"> & {
  sources: unknown[];
  actions: unknown[];
  selectionDigest?: string | undefined;
  checks: unknown[];
  modelRefs: unknown[];
};
const detail = z.strictObject({ session, turns: z.array(turn), more: z.boolean() });
const step = z.strictObject({
  link: AssistantLinkSchema.optional(),
  id: z.string().optional(),
  tokens: z.int().nonnegative().optional(),
  origin: z.enum(["system", "model", "tool", "user"]).optional(),
  summary: z.string().optional(),
  taskRef: VersionReferenceSchema.optional(),
  kind: z.enum(["start", "step", "wait", "response", "accepted", "resume", "finish", "failure"]),
  at: IsoDateTimeSchema,
  mine: z.boolean().optional(),
  waitingKind: z.string().optional(),
  stage: z.string().optional(),
});
export type AssistantStep = z.infer<typeof step>;
export const AssistantResultSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("list"),
    items: z.array(session),
    nextCursor: z.string().optional(),
  }),
  z.strictObject({
    kind: z.literal("works"),
    items: z.array(workItem).max(20),
    nextCursor: before,
  }),
  detail.extend({ kind: z.literal("detail") }),
  z.strictObject({
    kind: z.literal("workflow"),
    runRef: VersionReferenceSchema,
    terminal: z.boolean(),
    work: AssistantWorkKeySchema.optional(),
    item: workItem.optional(),
    tasks: z
      .array(
        z.strictObject({
          taskRef: VersionReferenceSchema,
          taskType: z.string(),
          factSummary: z.string().optional(),
          status: z.string(),
          at: IsoDateTimeSchema,
        }),
      )
      .max(64)
      .optional(),
    nextCursor: before,
    nextTaskCursor: before,
    steps: z.array(step).max(128).optional(),
    approval: AssistantLinkSchema.optional(),
    detail: detail.optional(),
  }),
  z.strictObject({ kind: z.literal("awaiting"), items: z.array(AssistantLinkSchema) }),
  z.strictObject({ kind: z.literal("ended") }),
]);
export type AssistantResult = z.infer<typeof AssistantResultSchema>;

export const AssistantStreamEventSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("accepted"), turnId: id }),
  z.strictObject({ kind: z.literal("activity"), turnId: id, activity }),
  z.strictObject({ kind: z.literal("delta"), turnId: id, text: z.string() }),
  z.strictObject({ kind: z.literal("final"), turnId: id, result: AssistantResultSchema }),
  z.strictObject({ kind: z.literal("error"), turnId: id, message: z.string() }),
]);
export type AssistantStreamEvent = z.infer<typeof AssistantStreamEventSchema>;

export const ASSESSMENT_PREPARATION_MISSING_LABELS_V1: Readonly<Record<string, string>> = {
  materials: "工程资料",
  knowledge: "知识库",
  "scoring-configuration": "评分配置",
  "response-configuration": "处置配置",
  "forecast-configuration": "预测配置",
  "calibration-configuration": "校准配置",
  "human-review": "人工审核",
};

/** 缺项标签：未知种类按读面给出的原值呈现，不折叠成别的种类。 */
export const assessmentPreparationMissingLabel = (kind: string): string =>
  ASSESSMENT_PREPARATION_MISSING_LABELS_V1[kind] ?? kind;
