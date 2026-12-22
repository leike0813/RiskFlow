import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import {
  VersionReferenceSchema,
  type EvaluationUnitRefV1,
  type VersionReference,
} from "@riskflow/contracts";
import {
  RecommendationSuccessV1Schema,
  EngineeringFreezeSuccessV1Schema,
  WarningResponseRecordSuccessV1Schema,
  AssessmentScoringSuccessV1Schema,
  AgentTaskRefV1Schema,
  WarningResponseTaskRefV1Schema,
  UnitPreflightV1Schema,
  StartWorkflowRunResultV1Schema,
} from "@riskflow/contracts/ports";
import type { LocalIdentityAccessV1 } from "@riskflow/core/access";
import {
  activeHttpRouteCatalog,
  assembleCommandRequest,
  assembleQueryRequest,
  buildAuthorizationDecision,
  buildAuthorizationRequest,
  type ApiPortsV1,
  type HttpRouteEntryV1,
} from "./http.js";

export type AssistantToolContext = {
  runRequest?: (<T>(operation: () => T) => T) | undefined;
  ports: ApiPortsV1;
  access: LocalIdentityAccessV1;
  sessionToken: string;
  projectId: string;
  actorId: string;
  requestId: string;
  unit?: EvaluationUnitRefV1 | undefined;
  signal: AbortSignal;
};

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
  const scope = {
    // 查询按 unit 过滤业务记录，授权沿用原读面的可见范围，允许核对跨区段的来源。
    requestedSpatialScopeRefs:
      entry.mode === "command" && unit ? [unit.businessSpatialScopeRef] : [],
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
const instant = z.iso.datetime({offset:true});

// 模型标注参数角色，服务端逐项核对本人原话。未识别的限定条件不能当作授权。
function command(name:string,description:string,verbs:string[],subjects:string[],fields:Record<string,z.ZodType>,extra:string[]=[]){
 const parameters=z.strictObject(fields);
 const accepts=(text:string)=>verbs.some(v=>text.includes(v)) && subjects.every(s=>text.includes(s));
 return {name,description,parameters,accepts,
 targets(text:string,raw:unknown):unknown[]{
  const parsed=parameters.safeParse(raw);
  if(!parsed.success || !accepts(text))return [];
  let rest=text.replaceAll(/\s/gu,"");
  const values:string[]=[];
  for(const field of Object.keys(fields)){
    const value=parsed.data[field];
    if(value===undefined)continue;
    const tokens=Array.isArray(value)?value:[value];
    if(new Set(tokens).size!==tokens.length)return [];
    const literal=tokens.join("、");
    const phrase=field+literal;
    if(!rest.includes(phrase)||rest.indexOf(phrase)!==rest.lastIndexOf(phrase))return [];
    rest=rest.replace(phrase,"");
    values.push(literal);
  }
  if(!verbs.some(v=>rest.includes(v)))return [];
  for(const word of [...verbs,...subjects,...extra,"麻烦","帮我","请","现在","立即","直接","把","给我","使用","用","为","对","将","的","一下","吧","，",",","。","！","!"])rest=rest.replaceAll(word,"");
  if(rest)return [];
  if(name==="generateRecommendation"){
    const tasks=versions.parse(parsed.data["处置任务"]);
    const site=parsed.data["现场"];
    return tasks.map(id=>({warningResponseTaskRef:tagged("warning-response-task",id),siteContextRef:typeof site==="string"?reference(site):undefined}));
  }
  return [values.length?values:{}];
 }};
}
const launch=["启动","开始","发起"];
const start=command("startIdentification","启动当前范围的风险识别",launch,["识别"],{},["当前","本次","这个","本","单元","工序","范围","风险","一次","做"]);
const recommendation=command("generateRecommendation","为指定处置任务生成处置建议",["生成"],["处置建议"],{现场:version.optional(),处置任务:versions});
const assess=command("startAssessment","用评估准备快照启动评估",launch,["评估"],{评估准备快照:version});
const freeze=command("freezeAssessment","冻结当前风险的评估输入",["冻结"],["评估输入"],{风险记录:version,适用性快照:version,监测快照:versions});
const monitoring=command("freezeMonitoring","冻结监测快照",["冻结"],["监测序列"],{监测序列:version,截止:instant,可用性策略:version});
const scoring=command("submitScoring","将已有评分候选送审",["送审"],["评分候选"],{评分候选:version},["提交"]);
const execution=command("recordExecution","登记本人执行已采纳建议的事实",["登记"],["本人执行"],{已采纳建议:version,时间:instant,依据资料:version,资料段:z.string().regex(/^[-A-Za-z0-9._:]+$/u)});
const feedback=command("recordFeedback","登记执行反馈",["登记"],["反馈"],{执行记录:version,监测快照:version,反馈工件:version,实际评估:version,时间:instant});
const calibration=command("createCalibration","根据已完成的任务生成校准建议并送审",["生成"],["校准建议"],{偏差记录:version,任务:version,校验策略:version});

function reference(value: string) {
  const [entityId, versionId] = value.split("@");
  return VersionReferenceSchema.parse({ entityId, versionId });
}
function tagged(kind: string, value: string) {
  return { kind, reference: reference(value) };
}
function receiptLink(label: string, ref: VersionReference, path: string) {
  return { label: label + " · " + ref.entityId + "@" + ref.versionId, path };
}
export function assistantOperations(ctx: AssistantToolContext) {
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
export async function executeAssistantOperation(
  ctx: AssistantToolContext,
  name: string,
  args: unknown,
  commandId: string,
  preparation?: Awaited<ReturnType<typeof preflight>>,
) {
  if (!ctx.unit) throw new Error("UNIT_REQUIRED");
  const projectRevisionRef = name === start.name ? undefined : await currentRevision(ctx);
  const values = () => z.array(z.string()).parse(args);
  if (name === freeze.name || name === monitoring.name) {
    const [target, timeOrApplicability, policyOrSnapshot] = z
      .tuple([z.string(), z.string(), z.string()])
      .parse(args);
    if (name === monitoring.name) {
      const monitoringSeriesRef = tagged("monitoring-series", target);
      const receipt = EngineeringFreezeSuccessV1Schema.parse(
        await invokeAssistant(
          ctx,
          "engineering-data.monitoring-snapshot",
          {
            monitoringSeriesRef,
            cutoff: timeOrApplicability,
            availabilityPolicyRef: reference(policyOrSnapshot),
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
            encodeURIComponent(versionId),
        ),
      };
    }
    const snapshots = policyOrSnapshot.split("、");
    if (new Set(snapshots).size !== snapshots.length) throw new Error("NOT_READY");
    const riskInput = tagged("standardized-risk-record", target);
    const receipt = EngineeringFreezeSuccessV1Schema.parse(
      await invokeAssistant(
        ctx,
        "engineering-data.assessment-preparation",
        {
          projectRevisionRef,
          riskInput,
          spatialScopeRef: ctx.unit.businessSpatialScopeRef,
          applicabilityMetadataSnapshotRef: tagged(
            "applicability-metadata-snapshot",
            timeOrApplicability,
          ),
          monitoringSnapshotRefs: snapshots.map((s) => tagged("monitoring-snapshot", s)),
          entryMode: "assess",
          triggerReasonCode: "manual",
        },
        commandId,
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
    const preparationSnapshotRef = tagged("assessment-preparation-snapshot", values()[0]!);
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
      link: receiptLink("评分已送审", receipt.approvalSubmissionRef.reference, "/assessment"),
    };
  }
  if (name === execution.name) {
    const [suggestion, occurredAt, source, sourceSegmentId] = values();
    const sourceVersion = reference(source!);
    const receipt = WarningResponseRecordSuccessV1Schema.parse(
      await invokeAssistant(
        ctx,
        "warning-response.record-execution",
        {
          actionSource: {
            kind: "adopted-recommendation",
            responseRecommendationRef: tagged("response-recommendation", suggestion!),
          },
          executedByActorId: ctx.actorId,
          recordedByActorId: ctx.actorId,
          occurredAt,
          evidenceReferences: [{ locator: { sourceSegmentId }, sourceVersion }],
        },
        commandId,
        [sourceVersion],
      ),
    );
    if (receipt.kind !== "execution") throw new Error("NOT_READY");
    return {
      receipt,
      link: receiptLink("执行记录", receipt.executionRecordRef.reference, "/warnings/tasks"),
    };
  }
  if (name === feedback.name) {
    const [record, snapshot, artifact, actual, occurredAt] = values();
    const receipt = WarningResponseRecordSuccessV1Schema.parse(
      await invokeAssistant(
        ctx,
        "warning-response.record-feedback",
        {
          executionRecordRef: tagged("execution-record", record!),
          postActionMonitoringSnapshotRef: tagged("monitoring-snapshot", snapshot!),
          feedbackArtifactRef: tagged("content-artifact", artifact!),
          actualAssessmentRecordRef: tagged("risk-assessment-record", actual!),
          occurredAt,
        },
        commandId,
      ),
    );
    if (receipt.kind !== "feedback") throw new Error("NOT_READY");
    return {
      receipt,
      link: receiptLink("反馈记录", receipt.feedbackRef.reference, "/warnings/tasks"),
    };
  }
  if (name === calibration.name) {
    const [deviation, task, policy] = values();
    const taskRef = reference(task!);
    const { summary } = z
      .object({ summary: z.object({ agentTaskRef: AgentTaskRefV1Schema }) })
      .parse(
        await invokeAssistant(ctx, "agent-task.read", {
          kind: "detail",
          agentTaskRef: { kind: "agent-task", reference: taskRef },
        }),
      );
    if (
      summary.agentTaskRef.taskType !== "calibration-suggestion" ||
      !isDeepStrictEqual(summary.agentTaskRef.reference, taskRef)
    )
      throw new Error("NOT_READY");
    const agentTaskResultRef = await ctx.ports.assistantCalibrationResult?.(
      ctx.projectId,
      summary.agentTaskRef,
    );
    if (!agentTaskResultRef) throw new Error("NOT_READY");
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
      link: receiptLink(
        "校准建议已送审",
        receipt.calibrationSuggestionRef.reference,
        "/assessment/quality",
      ),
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
    if (receipt.kind === "blocked" && receipt.reasonCode === "task-unavailable")
      throw new Error("UNIT_STALE");
    if (receipt.kind === "blocked" && receipt.reasonCode === "site-context-missing")
      throw new Error("SITE_REQUIRED");
    if (
      receipt.kind !== "processing" &&
      receipt.kind !== "recorded" &&
      receipt.kind !== "candidate"
    )
      throw new Error("NOT_READY");
    const { entityId, versionId } = warningResponseTaskRef.reference;
    return {
      receipt,
      link: {
        label: receipt.kind === "processing" ? "处置建议生成中" : "查看处置建议",
        path:
          "/warnings/tasks/" +
          encodeURIComponent(entityId) +
          "?version=" +
          encodeURIComponent(versionId) +
          "&tab=recommendation",
      },
    };
  }
  if (name !== start.name) throw new Error("UNAVAILABLE");
  z.strictObject({}).parse(args);
  if (!preparation?.check.canStart) throw new Error("NOT_READY");
  const {payload}=preparation;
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
