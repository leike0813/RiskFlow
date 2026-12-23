import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import {
  type AssistantSelection,
  acceptsSelection,
  directRequest,
  selectionActions,
  recommendationBlockMessage,
  RuleCompilationCommandV1Schema,
  RuleCompilationCommandResultV1Schema,
  VersionReferenceSchema,
  type EvaluationUnitRefV1,
  type VersionReference,
} from "@riskflow/contracts";
import {
  IdentificationSupplementSuccessV1Schema,
  MonitoringCatalogSeriesDetailV1Schema,
  ProjectionExportSuccessV1Schema,
  KnowledgeGovernanceSuccessV1Schema,
  RecommendationSuccessV1Schema,
  EngineeringFreezeSuccessV1Schema,
  WarningResponseRecordSuccessV1Schema,
  AssessmentScoringSuccessV1Schema,
  AgentTaskRefV1Schema,
  WarningResponseTaskRefV1Schema,
  UnitPreflightV1Schema,
  StartWorkflowRunResultV1Schema,
} from "@riskflow/contracts/ports";
import {
  MonitoringDeliveryCommandV1Schema,
  type MonitoringDeliveryCommandV1,
  type MonitoringDeliveryReceiptV1,
  SourceImportCommandV1Schema,
} from "@riskflow/contracts/engineering-workspace";
import type { BuildApiOptionsV1 } from "./app.js";
import {
  KnowledgeDraftPayloadSchema,
  activeHttpRouteCatalog,
  assembleCommandRequest,
  assembleQueryRequest,
  buildAuthorizationDecision,
  buildAuthorizationRequest,
  type ApiPortsV1,
  type HttpRouteEntryV1,
} from "./http.js";

export type AssistantToolContext = {
  selection?: AssistantSelection | undefined;
  submitMonitoring?:
    | ((
        command: MonitoringDeliveryCommandV1,
        actorId: string,
        signal: AbortSignal,
      ) => Promise<MonitoringDeliveryReceiptV1>)
    | undefined;
  saveDraft?:
    | ((
        body: unknown,
        actorId: string,
        scope: EvaluationUnitRefV1["businessSpatialScopeRef"],
        signal: AbortSignal,
      ) => Promise<unknown>)
    | undefined;
  runRequest?: (<T>(operation: () => T) => T) | undefined;
  ports: ApiPortsV1;
  access: BuildApiOptionsV1["access"];
  sessionToken: string;
  projectId: string;
  actorId: string;
  requestId: string;
  unit?: EvaluationUnitRefV1 | undefined;
  signal: AbortSignal;
};

export const documentPath = (ref: VersionReference) =>
  "/projects/documents/" +
  encodeURIComponent(ref.entityId) +
  "?version=" +
  encodeURIComponent(ref.versionId);

export const knowledgePages = new Map([
  ["risk-matrix", "matrix"],
  ["measure-library", "measures"],
  ["structured-scoring-rule", "rules"],
  ["risk-mechanism", "mechanisms"],
  ["process-model", "process-model"],
  ["standard-library", "standards"],
  ["case-library", "cases"],
]);
export const knowledgeRevisionPath = (
  page: string,
  definitionType: string,
  ref: VersionReference,
) =>
  "/knowledge/" +
  page +
  "?" +
  new URLSearchParams({
    definitionType,
    knowledgeRevision: ref.entityId,
    knowledgeRevisionVersion: ref.versionId,
  });

export class AssistantRejection extends Error {}

export async function invokeAssistant(
  ctx: AssistantToolContext,
  branch: HttpRouteEntryV1["branch"],
  payload: unknown,
  id: string = randomUUID(),
  sources: VersionReference[] = [],
): Promise<unknown> {
  // 每个工具用当前 Cookie 独立授权，下游继承该工具的单元范围。
  if (ctx.runRequest) {
    const { runRequest, ...input } = ctx;
    return runRequest(() => invokeAssistant(input, branch, payload, id, sources));
  }
  const { projectId, sessionToken, ports, unit } = ctx;
  const entry = activeHttpRouteCatalog(ports).find((r) => r.branch === branch);
  if (!entry) throw new Error("UNAVAILABLE");
  const requestedAt = new Date().toISOString();
  let current = entry.mode === "command" ? unit?.businessSpatialScopeRef : undefined;
  if (current && ctx.access.readCurrentSpatialScopeRef) {
    current = await ctx.access.readCurrentSpatialScopeRef(projectId, current.reference.entityId);
    if (!current) throw new Error("UNIT_STALE");
  }
  const scope = {
    // 查询按 unit 过滤业务记录，授权沿用原读面的可见范围，允许核对跨区段的来源。
    requestedSpatialScopeRefs: current ? [current] : [],
    requestedSourceVersionRefs: sources.map((reference) => ({
      kind: "source-version" as const,
      reference,
    })),
  };
  const auth = buildAuthorizationDecision(
    await ctx.access.authorize(
      buildAuthorizationRequest({
        projectId,
        sessionToken,
        branch,
        invocationId: id,
        requestedAt,
        ...scope,
      }),
    ),
  );
  if (
    auth.context.actorId !== ctx.actorId ||
    auth.context.projectId !== projectId ||
    !entry.requiredActions.every((a) => auth.context.grantedActions.includes(a))
  )
    throw new Error("DENIED");
  const body = { schemaVersion: "1", payload, ...scope, ...(unit ? { unit } : {}) };
  const request =
    entry.mode === "command"
      ? assembleCommandRequest(
          entry,
          projectId,
          { ...body, issuedAt: requestedAt, commandId: id, idempotencyKey: id },
          auth,
        )
      : assembleQueryRequest(entry, projectId, { ...body, queryId: id, requestedAt }, auth);
  ctx.signal.throwIfAborted();
  const raw = entry.resultSchema.parse(await entry.invoke(ports, request));
  if (branch === "risk-identification.start-unit" || branch === "risk-assessment.initial")
    return raw;
  if (
    entry.mode === "command" &&
    (branch === "risk-assessment.submit-scoring" ||
      branch === "warning-response.create-calibration-suggestion")
  ) {
    const refused = z
      .object({
        kind: z.literal("failed"),
        error: z.object({
          code: z.enum([
            "STALE_VERSION",
            "AUTHORIZATION_DENIED",
            "ENTITY_NOT_FOUND",
            "BUSINESS_BLOCKED",
          ]),
        }),
      })
      .safeParse(raw);
    if (refused.success)
      throw new AssistantRejection(
        branch === "risk-assessment.submit-scoring"
          ? "评分未送审，请核对候选版本和送审权限。"
          : "校准建议未生成，请核对偏差记录、校验策略和权限。",
      );
  }
  const response = z.object({ kind: z.literal("succeeded"), result: z.unknown() }).parse(raw);
  return response.result;
}

async function currentRevision(ctx: AssistantToolContext) {
  const { unit, sessionToken, projectId } = ctx;
  if (!unit) throw new Error("UNIT_REQUIRED");
  const workspace = await ctx.ports.engineeringWorkspace?.read({
    queryId: randomUUID(),
    requestedAt: new Date().toISOString(),
    sessionToken,
    projectId,
    payload: { kind: "context" },
  });
  if (
    workspace?.kind !== "succeeded" ||
    workspace.result.kind !== "context" ||
    !workspace.result.project ||
    !workspace.result.spatialScopes.some(
      (s) =>
        isDeepStrictEqual(s.spatialScopeRef, unit.businessSpatialScopeRef) &&
        s.processes?.some(
          (p) =>
            p.status === "active" && isDeepStrictEqual(p.processRef, unit.engineeringProcessRef),
        ),
    )
  )
    throw new Error("UNIT_STALE");
  return workspace.result.project.projectRevisionRef;
}

export async function preflight(ctx: AssistantToolContext) {
  const payload = { projectRevisionRef: await currentRevision(ctx) };
  const check = UnitPreflightV1Schema.parse(
    await invokeAssistant(ctx, "risk-identification.preflight-unit", payload),
  );
  if (!isDeepStrictEqual(check.unit, ctx.unit)) throw new Error("UNIT_STALE");
  return { payload, check };
}
const version = z.string().regex(/^[-A-Za-z0-9._:]+@[-A-Za-z0-9._:]+$/u);
const versions = z.array(version).min(1).max(20);
const instant = z.iso.datetime({ offset: true });

// 模型标注参数角色，服务端逐项核对本人原话。未识别的限定条件不能当作授权。
function command(
  name: string,
  description: string,
  verbs: string[],
  subjects: string[],
  fields: Record<string, z.ZodType>,
  extra: string[] = [],
) {
  const parameters = z.strictObject(fields);
  const accepts = (text: string) =>
    verbs.some((v) => text.includes(v)) && subjects.every((s) => text.includes(s));
  return {
    name,
    description,
    parameters,
    accepts,
    targets(text: string, raw: unknown): unknown[] {
      const parsed = parameters.safeParse(raw);
      if (!parsed.success || !accepts(text)) return [];
      let rest = text.replaceAll(/\s/gu, "");
      const values: string[] = [];
      for (const field of Object.keys(fields)) {
        const value = parsed.data[field];
        if (value === undefined) continue;
        const tokens = Array.isArray(value) ? value : [value];
        if (new Set(tokens).size !== tokens.length) return [];
        const literal = tokens.join("、");
        const phrase = field + literal;
        if (!rest.includes(phrase) || rest.indexOf(phrase) !== rest.lastIndexOf(phrase)) return [];
        rest = rest.replace(phrase, "");
        values.push(literal);
      }
      if (
        !directRequest(
          rest,
          verbs,
          subjects.filter((s) => !Object.hasOwn(fields, s)),
          extra,
        )
      )
        return [];
      if (name === "generateRecommendation") {
        const tasks = versions.parse(parsed.data["处置任务"]);
        const site = parsed.data["现场"];
        return tasks.map((id) => ({
          warningResponseTaskRef: tagged("warning-response-task", id),
          siteContextRef: typeof site === "string" ? reference(site) : undefined,
        }));
      }
      return [values.length ? values : {}];
    },
  };
}
const launch = ["启动", "开始", "发起"];
const start = command("startIdentification", "启动当前范围的风险识别", launch, ["识别"], {}, [
  "当前",
  "本次",
  "这个",
  "本",
  "单元",
  "工序",
  "范围",
  "风险",
  "一次",
  "做",
]);
const recommendation = command(
  "generateRecommendation",
  "为指定处置任务生成处置建议",
  ["生成"],
  ["处置建议"],
  { 现场: version.optional(), 处置任务: versions },
);
const assess = command("startAssessment", "用评估准备快照启动评估", launch, ["评估"], {
  评估准备快照: version,
});
const freeze = command("freezeAssessment", "冻结当前风险的评估输入", ["冻结"], ["评估输入"], {
  风险记录: version,
  适用性快照: version,
  监测快照: versions,
});
const monitoring = command("freezeMonitoring", "冻结监测快照", ["冻结"], ["监测序列"], {
  监测序列: version,
  截止: instant,
  可用性策略: version,
});
const scoring = command(
  "submitScoring",
  "将已有评分候选送审",
  ["送审"],
  ["评分候选"],
  { 评分候选: version },
  ["提交"],
);
const execution = command(
  "recordExecution",
  "登记本人执行已采纳建议的事实",
  ["登记"],
  ["本人执行"],
  {
    已采纳建议: version,
    时间: instant,
    依据资料: version,
    资料段: z.string().regex(/^[-A-Za-z0-9._:]+$/u),
  },
);
const feedback = command("recordFeedback", "登记执行反馈", ["登记"], ["反馈"], {
  执行记录: version,
  监测快照: version,
  反馈工件: version,
  实际评估: version,
  时间: instant,
});
const calibration = command(
  "createCalibration",
  "根据已完成的任务生成校准建议并送审",
  ["生成"],
  ["校准建议"],
  { 偏差记录: version, 任务: version, 校验策略: version },
);

function reference(value: string) {
  const [entityId, versionId] = value.split("@");
  return VersionReferenceSchema.parse({ entityId, versionId });
}
function tagged(kind: string, value: string) {
  return { kind, reference: reference(value) };
}
export function decisionPath({ entityId, versionId }: VersionReference) {
  return "/decisions/" + encodeURIComponent(entityId) + "?version=" + encodeURIComponent(versionId);
}
function receiptLink(label: string, ref: VersionReference, path: string) {
  return { label, resultRef: ref, path };
}
function responseLink(label: string, ref: { kind: string; reference: VersionReference }) {
  const { entityId, versionId } = ref.reference;
  return receiptLink(
    label,
    ref.reference,
    "/warnings?" +
      new URLSearchParams({ recordKind: ref.kind, recordId: entityId, recordVersion: versionId }),
  );
}
export function assistantOperations(ctx: AssistantToolContext) {
  const selected = ctx.selection;
  if (selected) {
    const ports = ctx.ports;
    const enabled = {
      "record-site-note": ports.identificationSupplement && ports.agentTaskRead,
      freezeAssessment: ports.engineeringData && ports.engineeringWorkspace,
      startAssessment: ports.riskAssessment && ports.assistantAssessmentInput,
      freezeMonitoring: ports.engineeringData && ports.engineeringDataCatalog,
      recordExecution: ports.humanDecisionFeedback,
      recordFeedback: ports.humanDecisionFeedback,
      registerSource: ports.sourceImports,
      registerMonitoring:
        ports.monitoringDeliveries && ports.engineeringDataCatalog && ctx.submitMonitoring,
      compileRuleDraft: ports.ruleCompilation,
      saveKnowledgeDraft: ports.knowledgeModeling && ports.knowledgeDraft && ctx.saveDraft,
      generateRecommendation: ports.warningResponse && ports.warningResponseRead,
      exportReport: ports.projection,
    };
    if (!enabled[selected.kind]) return [];
    const name = selected.kind;
    const [verb, object] = selectionActions[name];
    const parameters = z.strictObject({});
    const accepts = (text: string) => acceptsSelection(text, selected);
    return [
      {
        name,
        description: verb + "当前页面已选的" + object + "，使用已准备好的内容，不需要另填参数",
        parameters,
        accepts,
        targets: (text: string, raw: unknown) =>
          accepts(text) && parameters.safeParse(raw).success ? [{}] : [],
      },
    ];
  }
  return [
    ...(ctx.ports.startUnit && ctx.ports.unitPreflight ? [start] : []),
    ...(ctx.ports.warningResponse && ctx.ports.warningResponseRead ? [recommendation] : []),
    ...(ctx.ports.riskAssessment ? [scoring] : []),
    ...(ctx.ports.riskAssessment && ctx.ports.assistantAssessmentInput ? [assess] : []),
    ...(ctx.ports.engineeringData ? [monitoring] : []),
    ...(ctx.ports.engineeringData && ctx.ports.engineeringWorkspace ? [freeze] : []),
    ...(ctx.ports.humanDecisionFeedback ? [execution, feedback] : []),
    ...(ctx.ports.warningResponse && ctx.ports.agentTaskRead && ctx.ports.assistantCalibrationResult
      ? [calibration]
      : []),
  ];
}
async function selectedSeries(ctx: AssistantToolContext, ref: VersionReference) {
  const series = MonitoringCatalogSeriesDetailV1Schema.parse(
    await invokeAssistant(ctx, "engineering-data.monitoring-catalog", {
      monitoringSeriesRef: { kind: "monitoring-series", reference: ref },
      pageSize: 1,
    }),
  );
  if (
    !isDeepStrictEqual(series.monitoringSeriesRef.reference, ref) ||
    series.spatialScopeRef.reference.entityId !==
      ctx.unit?.businessSpatialScopeRef.reference.entityId
  )
    throw new Error("UNIT_STALE");
  return series;
}

export async function executeAssistantOperation(
  ctx: AssistantToolContext,
  name: string,
  args: unknown,
  commandId: string,
  preparation?: Awaited<ReturnType<typeof preflight>>,
) {
  if (!ctx.unit) throw new Error("UNIT_REQUIRED");
  const projectRevisionRef = name === start.name ? undefined : await currentRevision(ctx);
  if (ctx.selection) {
    if (ctx.selection.kind !== name || !projectRevisionRef) throw new Error("NOT_READY");
    z.strictObject({}).parse(args);
    const selected = ctx.selection;
    if (selected.kind === "generateRecommendation") {
      args = {
        warningResponseTaskRef: { kind: "warning-response-task", reference: selected.task },
        siteContextRef: selected.site,
      };
    }
  }
  const values = () => z.array(z.string()).parse(args);
  if (name === monitoring.name) {
    const input =
      ctx.selection?.kind === "freezeMonitoring"
        ? ctx.selection
        : (() => {
            const [series, cutoff, policy] = z.tuple([version, instant, version]).parse(args);
            return { series: reference(series), cutoff, policy: reference(policy) };
          })();
    const { monitoringSeriesRef } = await selectedSeries(ctx, input.series);
    const receipt = EngineeringFreezeSuccessV1Schema.parse(
      await invokeAssistant(
        ctx,
        "engineering-data.monitoring-snapshot",
        {
          monitoringSeriesRef,
          cutoff: input.cutoff,
          availabilityPolicyRef: input.policy,
        },
        commandId,
      ),
    );
    if (receipt.kind !== "monitoring-snapshot") throw new Error("NOT_READY");
    const { entityId, versionId } = monitoringSeriesRef.reference;
    return {
      receipt,
      link: receiptLink(
        "监测快照",
        receipt.monitoringSnapshotRef.reference,
        "/projects/documents/monitoring/" +
          encodeURIComponent(entityId) +
          "?version=" +
          encodeURIComponent(versionId) +
          "&" +
          new URLSearchParams({
            snapshot: receipt.monitoringSnapshotRef.reference.entityId,
            snapshotVersion: receipt.monitoringSnapshotRef.reference.versionId,
          }),
      ),
    };
  }
  if (name === freeze.name) {
    const selected = ctx.selection?.kind === "freezeAssessment" ? ctx.selection : undefined;
    if (selected && !isDeepStrictEqual(projectRevisionRef?.reference, selected.projectRevision))
      throw new Error("UNIT_STALE");
    const [target, applicability, monitoringRefs] = selected
      ? ([selected.risk, selected.applicability, selected.snapshots] as const)
      : (() => {
          const [risk, metadata, snapshots] = z.tuple([version, version, z.string()]).parse(args);
          const refs = snapshots.split("、");
          if (new Set(refs).size !== refs.length) throw new Error("NOT_READY");
          return [reference(risk), reference(metadata), refs.map(reference)] as const;
        })();
    const sources = [
      ...new Map(
        [
          ...(selected?.sources ?? []),
          ...(selected?.sourceFieldFacts ?? []).flatMap((f) =>
            f.evidenceReferences.map((e) => e.sourceVersion),
          ),
          ...(selected?.supplementaryEvidenceReferences ?? []).map((e) => e.sourceVersion),
        ].map((ref) => [JSON.stringify(ref), ref]),
      ).values(),
    ];
    const receipt = EngineeringFreezeSuccessV1Schema.parse(
      await invokeAssistant(
        ctx,
        "engineering-data.assessment-preparation",
        {
          projectRevisionRef,
          riskInput: { kind: "standardized-risk-record", reference: target },
          spatialScopeRef: ctx.unit.businessSpatialScopeRef,
          applicabilityMetadataSnapshotRef: {
            kind: "applicability-metadata-snapshot",
            reference: applicability,
          },
          ...(monitoringRefs.length
            ? {
                monitoringSnapshotRefs: monitoringRefs.map((reference) => ({
                  kind: "monitoring-snapshot",
                  reference,
                })),
              }
            : {}),
          sourceFieldFacts: selected?.sourceFieldFacts,
          supplementaryEvidenceReferences: selected?.supplementaryEvidenceReferences,
          entryMode: "assess",
          triggerReasonCode: "applicability-metadata",
        },
        commandId,
        sources,
      ),
    );
    if (receipt.kind !== "assessment-preparation") throw new Error("NOT_READY");
    return {
      receipt,
      link: receiptLink(
        "评估准备快照",
        receipt.assessmentPreparationSnapshotRef.reference,
        "/assessment",
      ),
    };
  }
  if (name === assess.name) {
    const preparationSnapshotRef = {
      kind: "assessment-preparation-snapshot",
      reference:
        ctx.selection?.kind === "startAssessment"
          ? ctx.selection.preparation
          : reference(values()[0]!),
    };
    const applicability = await ctx.ports.assistantAssessmentInput?.(
      ctx.projectId,
      ctx.actorId,
      preparationSnapshotRef.reference,
      ctx.unit,
    );
    if (!applicability) throw new Error("PREPARATION_REQUIRED");
    const { receipt, run } = await startRun(
      ctx,
      "risk-assessment.initial",
      {
        preparationSnapshotRef,
        changedInputRefs: [{ kind: "applicability-metadata-snapshot", reference: applicability }],
        reason: "applicability-metadata",
      },
      commandId,
    );
    return {
      receipt,
      link: {
        work: { kind: "run" as const, ref: run },
        label: receipt.kind === "failed" ? "评估已启动，后续处理异常，查看运行" : "查看评估运行",
        path:
          "/assessment/runs/" +
          encodeURIComponent(run.entityId) +
          "?version=" +
          encodeURIComponent(run.versionId),
      },
    };
  }
  if (name === scoring.name) {
    const receipt = AssessmentScoringSuccessV1Schema.parse(
      await invokeAssistant(
        ctx,
        "risk-assessment.submit-scoring",
        { scoringCandidateRef: tagged("content-artifact", values()[0]!) },
        commandId,
      ),
    );
    if (receipt.kind !== "submitted") throw new Error("NOT_READY");
    return {
      receipt,
      link: receiptLink(
        "评分已送审",
        receipt.approvalSubmissionRef.reference,
        decisionPath(receipt.approvalSubmissionRef.reference),
      ),
    };
  }
  if (name === execution.name) {
    const { recommendation, occurredAt, evidence } =
      ctx.selection?.kind === "recordExecution"
        ? ctx.selection
        : (() => {
            const [suggestion, time, source, sourceSegmentId] = values();
            return {
              recommendation: reference(suggestion!),
              occurredAt: time,
              evidence: [{ locator: { sourceSegmentId }, sourceVersion: reference(source!) }],
            };
          })();
    const receipt = WarningResponseRecordSuccessV1Schema.parse(
      await invokeAssistant(
        ctx,
        "warning-response.record-execution",
        {
          actionSource: {
            kind: "adopted-recommendation",
            responseRecommendationRef: {
              kind: "response-recommendation",
              reference: recommendation,
            },
          },
          executedByActorId: ctx.actorId,
          recordedByActorId: ctx.actorId,
          occurredAt,
          evidenceReferences: evidence,
        },
        commandId,
        evidence.map((item) => item.sourceVersion),
      ),
    );
    if (receipt.kind !== "execution") throw new Error("NOT_READY");
    return {
      receipt,
      link: responseLink("执行记录", receipt.executionRecordRef),
    };
  }
  if (name === feedback.name) {
    const {
      execution: record,
      snapshot,
      artifact,
      assessment,
      occurredAt,
    } = ctx.selection?.kind === "recordFeedback"
      ? ctx.selection
      : (() => {
          const [record, snapshot, artifact, actual, occurredAt] = values();
          return {
            execution: reference(record!),
            snapshot: reference(snapshot!),
            artifact: reference(artifact!),
            assessment: reference(actual!),
            occurredAt,
          };
        })();
    const receipt = WarningResponseRecordSuccessV1Schema.parse(
      await invokeAssistant(
        ctx,
        "warning-response.record-feedback",
        {
          executionRecordRef: { kind: "execution-record", reference: record },
          postActionMonitoringSnapshotRef: { kind: "monitoring-snapshot", reference: snapshot },
          feedbackArtifactRef: { kind: "content-artifact", reference: artifact },
          actualAssessmentRecordRef: { kind: "risk-assessment-record", reference: assessment },
          occurredAt,
        },
        commandId,
      ),
    );
    if (receipt.kind !== "feedback") throw new Error("NOT_READY");
    return {
      receipt,
      link: responseLink("反馈记录", receipt.feedbackRef),
    };
  }
  if (name === calibration.name) {
    const [deviation, task, policy] = values();
    const taskRef = reference(task!);
    const detail = await invokeAssistant(ctx, "agent-task.read", {
      kind: "detail",
      agentTaskRef: { kind: "agent-task", reference: taskRef },
    }).catch(() => undefined);
    ctx.signal.throwIfAborted();
    const parsed = z
      .object({ summary: z.object({ agentTaskRef: AgentTaskRefV1Schema }) })
      .safeParse(detail);
    const matchedTask = parsed.data?.summary.agentTaskRef;
    const agentTaskResultRef =
      matchedTask?.taskType === "calibration-suggestion" &&
      isDeepStrictEqual(matchedTask.reference, taskRef)
        ? await ctx.ports.assistantCalibrationResult?.(ctx.projectId, matchedTask)
        : undefined;
    if (!agentTaskResultRef)
      throw new AssistantRejection("未取得该版本已完成的校准任务，请在工作台核对任务和访问权限。");
    const receipt = WarningResponseRecordSuccessV1Schema.parse(
      await invokeAssistant(
        ctx,
        "warning-response.create-calibration-suggestion",
        {
          deviationRecordRef: tagged("deviation-record", deviation!),
          agentTaskResultRef,
          calibrationValidationPolicyRef: reference(policy!),
        },
        commandId,
      ),
    );
    if (receipt.kind !== "calibration") throw new Error("NOT_READY");
    return {
      receipt,
      link: responseLink("校准建议已送审", receipt.calibrationSuggestionRef),
    };
  }
  if (name === recommendation.name) {
    const { warningResponseTaskRef, siteContextRef } = z
      .strictObject({
        warningResponseTaskRef: WarningResponseTaskRefV1Schema,
        siteContextRef: VersionReferenceSchema.optional(),
      })
      .parse(args);
    const task = z.object({ taskRef: WarningResponseTaskRefV1Schema, unit: z.unknown() }).parse(
      await invokeAssistant(ctx, "warning-response.read", {
        operation: "task-read",
        warningResponseTaskRef,
      }),
    );
    if (
      !ctx.unit ||
      !isDeepStrictEqual(task.unit, ctx.unit) ||
      !isDeepStrictEqual(task.taskRef, warningResponseTaskRef)
    )
      throw new Error("UNIT_STALE");
    const branch = "warning-response.generate-recommendation";
    let site = siteContextRef;
    if (!site) {
      const choices = RecommendationSuccessV1Schema.parse(
        await invokeAssistant(ctx, branch, { warningResponseTaskRef }, commandId + ":sites"),
      );
      if (choices.kind !== "sites") throw new Error("NOT_READY");
      if (choices.sites.length !== 1) throw new Error("SITE_REQUIRED");
      site = choices.sites[0]!.siteContextRef;
    }
    const receipt = RecommendationSuccessV1Schema.parse(
      await invokeAssistant(
        ctx,
        branch,
        { warningResponseTaskRef, siteContextRef: site },
        commandId,
      ),
    );
    if (!["processing", "candidate", "recorded", "blocked"].includes(receipt.kind))
      throw new Error("NOT_READY");
    const { entityId, versionId } = warningResponseTaskRef.reference;
    return {
      receipt,
      ...(receipt.kind === "blocked"
        ? {
            rejected: true,
            outcome: "未生成处置建议。" + recommendationBlockMessage(receipt.reasonCode),
          }
        : {}),
      link: {
        label:
          receipt.kind === "blocked"
            ? "核对处置任务"
            : receipt.kind === "processing"
              ? "处置建议生成中"
              : receipt.kind === "candidate"
                ? "查看处置候选"
                : "查看处置建议",
        path:
          "/warnings/tasks/" +
          encodeURIComponent(entityId) +
          "?version=" +
          encodeURIComponent(versionId) +
          "&tab=recommendation",
      },
    };
  }
  const selected = ctx.selection;
  if (selected && projectRevisionRef) {
    const execute = () => executeSelected(ctx, selected, commandId, projectRevisionRef);
    return ctx.runRequest ? ctx.runRequest(execute) : execute();
  }
  if (name !== start.name) throw new Error("UNAVAILABLE");
  z.strictObject({}).parse(args);
  if (!preparation?.check.canStart) throw new Error("NOT_READY");
  const { payload } = preparation;
  const { receipt, run } = await startRun(
    ctx,
    "risk-identification.start-unit",
    payload,
    commandId,
  );
  const child = await ctx.ports
    .assistantIdentification?.(ctx.projectId, commandId, run)
    .catch(() => undefined);
  return {
    receipt,
    link: {
      label:
        receipt.kind === "failed"
          ? "识别已启动，后续处理异常，查看任务"
          : receipt.kind === "waiting"
            ? "识别已受理，等待办理"
            : "查看识别任务",
      work: { kind: "run" as const, ref: run },
      path: child
        ? "/identification/runs/" + encodeURIComponent(child.entityId)
        : "/identification",
    },
  };
}

export function taskLink(ref: VersionReference) {
  return {
    label: "查看任务",
    path:
      "/agent/tasks/" +
      encodeURIComponent(ref.entityId) +
      "?taskVersion=" +
      encodeURIComponent(ref.versionId),
  };
}

async function executeSelected(
  ctx: AssistantToolContext,
  selected: AssistantSelection,
  commandId: string,
  projectRevisionRef: unknown,
) {
  const { ports, projectId, sessionToken, signal, actorId, unit } = ctx;
  if (!unit) throw new Error("UNIT_REQUIRED");
  signal.throwIfAborted();
  const scope = { projectId, sessionToken };
  const envelope = {
    schemaVersion: "1",
    commandId,
    idempotencyKey: commandId,
    issuedAt: new Date().toISOString(),
  };
  switch (selected.kind) {
    case "record-site-note": {
      const ref = selected.agentTaskRef.reference;
      const task = z
        .object({ actions: z.array(z.object({ branch: z.string(), availability: z.string() })) })
        .parse(
          await invokeAssistant(ctx, "agent-task.read", {
            kind: "detail",
            agentTaskRef: { kind: "agent-task", reference: ref },
          }),
        );
      if (
        !task.actions.some(
          (a) => a.branch === "risk-identification.supplement" && a.availability === "allowed",
        )
      )
        throw new Error("NOT_READY");
      const receipt = IdentificationSupplementSuccessV1Schema.parse(
        await invokeAssistant(ctx, "risk-identification.supplement", selected, commandId),
      );
      if (
        receipt.kind !== "site-note-recorded" ||
        !isDeepStrictEqual(receipt.agentTaskRef, selected.agentTaskRef)
      )
        throw new Error("NOT_READY");
      return {
        receipt,
        outcome: "现场说明已登记，任务仍待本人回应。",
        link: { ...taskLink(ref), label: "查看现场说明（仍待本人回应）", resultRef: ref },
      };
    }
    case "registerSource": {
      const { batchId, itemId, expectedRevision } = selected;
      const port = ports.sourceImports!;
      const { result } = await port.read({
        ...scope,
        queryId: randomUUID(),
        requestedAt: envelope.issuedAt,
        payload: { kind: "batch", batchId },
      });
      if (
        result.kind !== "batch" ||
        result.batch.batchId !== batchId ||
        result.batch.revision !== expectedRevision
      )
        throw new Error("UNIT_STALE");
      const item = result.batch.items.find((i) => i.itemId === itemId);
      if (
        !item?.uploaded ||
        item.status !== "draft" ||
        !isDeepStrictEqual(item.metadata.projectRevisionRef, projectRevisionRef) ||
        !isDeepStrictEqual(item.metadata.spatialScopeRef, unit.businessSpatialScopeRef)
      )
        throw new Error("UNIT_STALE");
      signal.throwIfAborted();
      const response = await port.execute({
        ...scope,
        ...SourceImportCommandV1Schema.parse({
          ...envelope,
          payload: {
            kind: "commit-batch",
            batchId,
            expectedRevision,
            itemIds: [itemId],
            parse: true,
          },
        }),
      });
      if (response.result.kind !== "batch" || response.result.batch.batchId !== batchId)
        throw new Error("NOT_READY");
      const saved = response.result.batch.items.find((i) => i.itemId === itemId);
      if (!saved || !["queued", "registering", "parsing", "succeeded"].includes(saved.status))
        throw new Error("NOT_READY");
      return {
        receipt: {
          batchId,
          itemId,
          status: saved.status,
          sourceVersionRef: saved.sourceVersionRef,
        },
        outcome: saved.sourceVersionRef
          ? "资料已登记。"
          : "资料登记已受理，请在待整理列表查看处理进度。",
        link: {
          label: saved.sourceVersionRef ? "查看已登记资料" : "资料登记已受理",
          path: saved.sourceVersionRef
            ? documentPath(saved.sourceVersionRef.reference)
            : "/projects/documents?section=drafts",
        },
      };
    }
    case "registerMonitoring": {
      const command = MonitoringDeliveryCommandV1Schema.parse({
        ...envelope,
        delivery: selected.delivery,
      });
      const [observation] = command.delivery.observations;
      if (!observation || command.delivery.observations.length !== 1 || observation.correctionOf)
        throw new Error("NOT_READY");
      const series = await selectedSeries(ctx, observation.monitoringSeriesRef.reference);
      if (series.canonicalUnit !== observation.unit) throw new Error("UNIT_STALE");
      const receipt = await ctx.submitMonitoring!(command, actorId, signal);
      const sequence = receipt.sequences[0];
      if (
        receipt.recordedBy !== actorId ||
        receipt.deliveryRef.reference.entityId !== command.delivery.deliveryId ||
        !sequence ||
        !isDeepStrictEqual(sequence.monitoringSeriesRef, series.monitoringSeriesRef)
      )
        throw new Error("NOT_READY");
      return {
        receipt,
        outcome:
          sequence.status === "succeeded"
            ? `${series.monitoringObject}已登记观测值 ${observation.value} ${observation.unit}。`
            : "监测交付已登记，序列处理失败，请核对交付详情。",
        link: {
          resultRef: receipt.deliveryRef.reference,
          label: "查看监测记录",
          path:
            "/projects/documents/monitoring/" +
            encodeURIComponent(series.monitoringSeriesRef.reference.entityId) +
            "?version=" +
            encodeURIComponent(series.monitoringSeriesRef.reference.versionId),
        },
      };
    }
    case "compileRuleDraft": {
      const { sessionId, expectedRevision } = selected;
      const port = ports.ruleCompilation!;
      const current = await port.read({
        ...scope,
        invocationId: randomUUID(),
        requestedAt: envelope.issuedAt,
        query: { kind: "read-session", sessionId },
      });
      if (
        current.kind !== "session" ||
        current.session.sessionId !== sessionId ||
        current.session.projectId !== projectId ||
        current.session.revision !== expectedRevision
      )
        throw new Error("UNIT_STALE");
      signal.throwIfAborted();
      const command = RuleCompilationCommandV1Schema.parse({
        ...envelope,
        action: {
          kind: "compile-revision",
          sessionId,
          expectedRevision,
          userRequest: "按本次会话已选依据和已提交意见编制规则草稿",
        },
      });
      const response = RuleCompilationCommandResultV1Schema.parse(
        await port.execute({ ...scope, command, expectedScope: unit.businessSpatialScopeRef }),
      );
      if (response.kind !== "workflow" || response.result.kind === "failed")
        throw new Error("NOT_READY");
      const run =
        response.result.kind === "waiting"
          ? response.result.workflowRunRef
          : response.result.result.workflowRunRef;
      if (!run) throw new Error("NOT_READY");
      return {
        receipt: response,
        outcome: "规则编制已受理，请查看编制进度。",
        link: {
          label: "查看规则编制进度",
          work: { kind: "standalone" as const, ref: run.reference },
          path: "/scope/rules?session=" + encodeURIComponent(sessionId),
        },
      };
    }
    case "saveKnowledgeDraft": {
      const draft = KnowledgeDraftPayloadSchema.parse(selected.draft);
      const selectedPackage = draft.candidatePackage;
      if (
        "projectRevisionRef" in selectedPackage &&
        !isDeepStrictEqual(selectedPackage.projectRevisionRef, projectRevisionRef)
      )
        throw new Error("UNIT_STALE");
      const definitionType =
        "members" in selectedPackage ? "structured-scoring-rule" : selectedPackage.definitionType;
      const page =
        knowledgePages.get(definitionType) ??
        ("evidenceReferences" in draft ? "indicators" : undefined);
      if (!page || !definitionType) throw new Error("NOT_READY");
      const result = await ctx.saveDraft!(
        {
          ...envelope,
          payload: draft,
          requestedSpatialScopeRefs: [],
          requestedSourceVersionRefs: [],
        },
        actorId,
        unit.businessSpatialScopeRef,
        signal,
      );
      const { result: receipt } = z
        .object({ kind: z.literal("succeeded"), result: KnowledgeGovernanceSuccessV1Schema })
        .parse(result);
      if (receipt.kind !== "revision") throw new Error("NOT_READY");
      return {
        receipt,
        link: {
          label: "知识草稿已保存",
          resultRef: receipt.knowledgeRevisionRef.reference,
          path: knowledgeRevisionPath(page, definitionType, receipt.knowledgeRevisionRef.reference),
        },
      };
    }
    case "exportReport": {
      const { source, policy } = selected;
      const receipt = ProjectionExportSuccessV1Schema.parse(
        await invokeAssistant(
          ctx,
          "projection.export",
          { sourceRef: { kind: "query-result", reference: source }, exportPolicyRef: policy },
          commandId,
        ),
      );
      return {
        receipt,
        outcome: "报告已生成，可以下载。",
        link: {
          label: "查看已生成报告",
          resultRef: receipt.exportArtifactRef.reference,
          path:
            "/report/export?" +
            new URLSearchParams({
              sourceKind: "query-result",
              sourceId: source.entityId,
              sourceVersion: source.versionId,
            }),
        },
      };
    }
  }
  throw new Error("UNAVAILABLE");
}

async function startRun(
  ctx: AssistantToolContext,
  branch: "risk-identification.start-unit" | "risk-assessment.initial",
  payload: unknown,
  id: string,
) {
  const receipt = StartWorkflowRunResultV1Schema.parse(
    await invokeAssistant(ctx, branch, payload, id),
  );
  const run =
    receipt.kind === "failed"
      ? undefined
      : receipt.kind === "waiting"
        ? receipt.workflowRunRef
        : receipt.result.workflowRunRef;
  if (run) return { receipt, run: run.reference };
  const registered = await ctx.ports.assistantStartedRun?.(ctx.projectId, ctx.actorId, id);
  if (!registered) throw new Error("NOT_STARTED");
  return { receipt: { ...receipt, registered }, run: registered };
}
