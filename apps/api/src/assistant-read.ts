import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import type { SourceDocumentQueryV1 } from "@riskflow/contracts/engineering-workspace";
import { VersionReferenceSchema, type VersionReference } from "@riskflow/contracts";
import {
  ApprovalSubmissionDetailV1Schema,
  RiskDashboardReadSuccessV1Schema,
  RiskRecordCatalogItemV1Schema,
  AssessmentRecordCatalogItemV1Schema,
  RiskAssessmentReadSuccessV1Schema,
  WarningCatalogItemV1Schema,
  SourceCatalogItemV1Schema,
  RiskDashboardTodoReadSuccessV1Schema,
  RiskIdentificationRunReadSuccessV1Schema,
} from "@riskflow/contracts/ports";
import { invokeAssistant, preflight, type AssistantToolContext } from "./assistant-tools.js";

const summary = z.object({
  agentTaskRef: z.object({ reference: VersionReferenceSchema, taskType: z.string() }),
  parentRunRef: z.object({ reference: VersionReferenceSchema }),
  status: z.string(),
});
function taskLink(ref: VersionReference) {
  return {
    label: "查看任务",
    path:
      "/agent/tasks/" +
      encodeURIComponent(ref.entityId) +
      "?taskVersion=" +
      encodeURIComponent(ref.versionId),
  };
}
export async function readAssistantWorkflow(ctx: AssistantToolContext, taskRef: VersionReference) {
  const task = z.object({ summary }).parse(
    await invokeAssistant({ ...ctx, unit: undefined }, "agent-task.read", {
      kind: "detail",
      agentTaskRef: { kind: "agent-task", reference: taskRef },
    }),
  ).summary;
  const parent = task.parentRunRef.reference;
  const workKind = [
    "data-cleaning",
    "source-ingestion",
    "knowledge-authoring",
    "rule-fact-extraction",
    "project-rule-compilation",
  ].includes(task.agentTaskRef.taskType)
    ? ("standalone" as const)
    : ("run" as const);
  const root = await ctx.ports.assistantRunReader?.(ctx.projectId, taskRef, parent, ctx.actorId);
  if (
    !root?.terminal ||
    !["completed", "terminal-failure", "cancelled", "failed"].includes(task.status)
  )
    return {
      workKind,
      runRef: root?.runRef ?? parent,
      terminal: false,
      steps: root?.steps,
      approval: root?.approval,
    };
  if (
    root.runRef.entityId === parent.entityId ||
    task.agentTaskRef.taskType === "assessment-scoring" ||
    task.agentTaskRef.taskType === "response-recommendation" ||
    task.agentTaskRef.taskType === "calibration-suggestion"
  )
    return { ...root, workKind, facts: { task } };
  const run = RiskIdentificationRunReadSuccessV1Schema.safeParse(
    await invokeAssistant({ ...ctx, unit: undefined }, "risk-identification.run-read", {
      runId: parent.entityId,
    }),
  );
  if (!run.success) return { ...root, workKind, terminal: false };
  const { status, resultCounts, stage } = run.data;
  return {
    ...root,
    workKind,
    terminal: ["completed", "terminal-failure", "cancelled"].includes(status),
    facts: { task, status, resultCounts, stage },
  };
}
export async function readWorkIdentification(ctx: AssistantToolContext, ref: VersionReference) {
  const run = RiskIdentificationRunReadSuccessV1Schema.parse(
    await invokeAssistant({ ...ctx, unit: undefined }, "risk-identification.run-read", {
      runId: ref.entityId,
    }),
  );
  if (!isDeepStrictEqual(run.runRef.reference, ref)) throw new Error("RUN_UNAVAILABLE");
  const path = "/identification/runs/" + encodeURIComponent(ref.entityId);
  const checks = run.manualChecks?.filter((check) => !check.ready).slice(0, 3);
  const { acceptedCount, pendingReviewCount, rejectedCount } = run.resultCounts;
  return {
    scope: run.processWorkItem?.engineeringProcessName,
    checks: checks?.map((c) => c.name + " · " + c.requirement).join("；"),
    summary:
      "识别已验收 " +
      acceptedCount +
      " 项，待复核 " +
      pendingReviewCount +
      " 项，拒收 " +
      rejectedCount +
      " 项",
    path,
  };
}
export async function readAssistantApproval(
  ctx: AssistantToolContext,
  reference: VersionReference,
) {
  try {
    const detail = ApprovalSubmissionDetailV1Schema.parse(
      await invokeAssistant({ ...ctx, unit: undefined }, "review-audit.read", {
        kind: "submission-detail",
        approvalSubmissionRef: { kind: "approval-submission", reference },
      }),
    );
    if (
      detail.projectId !== ctx.projectId ||
      !isDeepStrictEqual(detail.approvalSubmissionRef.reference, reference)
    )
      return;
    const status = {
      submitted: "待决定",
      approved: "已批准",
      returned: "已退回",
      withdrawn: "已撤回",
      superseded: "已被取代",
    };
    return {
      label: "查看审批 · " + status[detail.status],
      path:
        "/decisions/" +
        encodeURIComponent(reference.entityId) +
        "?version=" +
        encodeURIComponent(reference.versionId),
    };
  } catch {
    ctx.signal.throwIfAborted();
    // 审批与任务有独立读权，无法核对时仅保留工作流的送审事件。
    return;
  }
}
export async function readAssistantWaiting(ctx: AssistantToolContext) {
  const todo = RiskDashboardTodoReadSuccessV1Schema.parse(
    await invokeAssistant(ctx, "projection.dashboard-read", { kind: "todo", pageSize: 10 }),
  );
  const items = new Map<string, { label: string; path?: string }>();
  const groups = {
    reviews: ["待决定", "/decisions"],
    commands: ["待确认操作", "/agent"],
    warnings: ["待确认预警", "/warnings"],
    recommendations: ["待决定建议", "/warnings/tasks"],
  } as const;
  for (const key of Object.keys(groups) as (keyof typeof groups)[]) {
    const source = todo.sources[key];
    const [label, path] = groups[key];
    if (!source || source.kind === "forbidden") continue;
    if (source.kind === "unavailable") {
      items.set(key, { label: label + "暂时无法读取", path });
      continue;
    }
    for (const item of source.items) {
      const { entityId, versionId } = item.subjectRef.reference;
      let target: string;
      let title: string;
      if (item.source === "commands") {
        target = taskLink(item.agentTaskRef.reference).path;
        title = "确认任务操作";
      } else if (item.source === "reviews") {
        target =
          "/decisions/" +
          encodeURIComponent(entityId) +
          "?version=" +
          encodeURIComponent(versionId);
        title = {
          "identification-acceptance": "核对识别结果",
          "scoring-acceptance": "核对指标评分",
          "response-adoption": "决定是否采纳措施",
          "calibration-approval": "审阅校准建议",
        }[item.item.approvalSubmissionRef.approvalPoint];
      } else {
        const warning = item.source === "warnings";
        const task = warning ? item.item.taskRef.reference : item.taskRef.reference;
        target =
          "/warnings/tasks/" +
          encodeURIComponent(task.entityId) +
          "?" +
          new URLSearchParams({
            version: task.versionId,
            tab: warning ? "warning" : "recommendation",
            recordKind: item.subjectRef.kind,
            recordId: entityId,
            recordVersion: versionId,
          });
        title = warning
          ? "确认预警 · " + (item.item.riskEventSummary ?? "查看触发原因")
          : "查看处置建议";
      }
      items.set(target, {
        label:
          title +
          " · " +
          new Date(item.submittedAt).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" }),
        path: target,
      });
    }
    if (source.nextCursor) items.set(key, { label: "查看更多" + label, path });
  }
  return [...items.values()];
}
export async function resolveAssistantTarget(
  ctx: AssistantToolContext,
  kind: string,
  text: string,
) {
  if (kind !== "materials" && kind !== "assessments") return;
  const refs = [...text.matchAll(/([-A-Za-z0-9._:]+)@([-A-Za-z0-9._:]+)/gu)];
  if (refs.length === 1)
    return VersionReferenceSchema.parse({ entityId: refs[0]![1], versionId: refs[0]![2] });
  if (refs.length || kind !== "materials") return;
  const names = [...text.matchAll(/《([^《》]{1,200})》/gu)];
  if (names.length !== 1) return;
  const search = names[0]![1]!;
  const result = await documentQuery(ctx, { kind: "library", search });
  if (result.kind !== "library" || result.nextCursor) return;
  const matches = result.items.filter((item) => item.name === search || item.fileName === search);
  if (matches.length === 1) return matches[0]!.sourceVersionRef.reference;
}

async function documentQuery(ctx: AssistantToolContext, payload: SourceDocumentQueryV1["payload"]) {
  if (!ctx.ports.sourceDocuments) throw new Error("UNAVAILABLE");
  ctx.signal.throwIfAborted();
  return (
    await ctx.ports.sourceDocuments.read({
      projectId: ctx.projectId,
      sessionToken: ctx.sessionToken,
      queryId: randomUUID(),
      requestedAt: new Date().toISOString(),
      payload,
    })
  ).result;
}

export async function readAssistantFacts(
  ctx: AssistantToolContext,
  kind: string,
  taskRef?: VersionReference,
  target?: VersionReference,
) {
  if (target && kind === "materials") {
    const sourceVersionRef = { kind: "source-version" as const, reference: target };
    const page = await documentQuery(ctx, { kind: "content", sourceVersionRef });
    if (page.kind !== "content" || !isDeepStrictEqual(page.sourceVersionRef, sourceVersionRef))
      throw new Error("SOURCE_UNAVAILABLE");
    const excerpt = page.blocks
      .map((b) => b.text || b.table?.cells.map((c) => c.text).join(" ") || "")
      .join("\n");
    return {
      facts: {
        sources: [sourceVersionRef, ...(page.parseResultRef ? [page.parseResultRef] : [])],
        state: page.state,
        excerpt: excerpt.slice(0, 6000),
        more: !!page.nextCursor || excerpt.length > 6000,
      },
      sources: [
        {
          label: "查看资料正文",
          path:
            "/projects/documents/" +
            encodeURIComponent(target.entityId) +
            "?version=" +
            encodeURIComponent(target.versionId),
        },
      ],
    };
  }
  if (target && kind === "assessments") return assessmentFacts(ctx, target);
  if (kind === "workflow") {
    if (!taskRef) throw new Error("TASK_REQUIRED");
    const run = await readAssistantWorkflow(ctx, taskRef);
    if (!run.terminal || !("facts" in run)) throw new Error("RUN_ACTIVE");
    const task = run.facts.task;
    if (ctx.ports.riskAssessmentRead && task.agentTaskRef.taskType === "assessment-scoring") {
      const read = RiskAssessmentReadSuccessV1Schema.parse(
        await invokeAssistant({ ...ctx, unit: undefined }, "risk-assessment.read", {
          operation: "run-read",
          workflowRunRef: { kind: "workflow-run", reference: run.runRef },
          assessmentRunRef: { kind: "workflow-run", reference: task.parentRunRef.reference },
        }),
      );
      if (
        read.kind !== "run-read" ||
        !isDeepStrictEqual(read.runRef.reference, run.runRef) ||
        !isDeepStrictEqual(read.selectedAssessmentRunRef?.reference, task.parentRunRef.reference)
      )
        throw new Error("RUN_UNAVAILABLE");
      const { assessmentRecordCount, warningRecordCount } = read.outcomes ?? {};
      const target =
        assessmentRecordCount === 1 ? read.outcomes?.assessmentRecordRefs[0]?.reference : undefined;
      const detail = target
        ? await assessmentFacts({ ...ctx, unit: undefined }, target)
        : undefined;
      return {
        facts: {
          task,
          status: read.status,
          steps: run.steps,
          assessmentRecordCount,
          warningRecordCount,
          partial: read.partialAssessment,
          ...detail?.facts,
        },
        sources: detail?.sources ?? [],
      };
    }
    return { facts: { ...run.facts, steps: run.steps }, sources: [] };
  }
  if (kind === "preflight" && ctx.unit)
    return {
      facts: (await preflight(ctx)).check,
      sources: [{ label: "识别预检", path: "/identification" }],
    };
  const catalog = async <T>(
    schema: z.ZodType<T>,
    request: Promise<unknown>,
    describe: (item: T) => { ref: VersionReference; data: unknown },
  ) => {
    const result = z
      .object({ items: z.array(schema).max(10), nextCursor: z.string().optional() })
      .parse(await request);
    const items = result.items.map(describe);
    return {
      facts: {
        sources: items.map((i) => i.ref),
        items: items.map((i) => i.data),
        more: !!result.nextCursor,
      },
      sources: [],
    };
  };
  const pageSize = 10;
  if (kind === "risks")
    return catalog(
      RiskRecordCatalogItemV1Schema,
      invokeAssistant(ctx, "risk-identification.record-catalog", { pageSize }),
      ({
        riskRecordRef,
        riskEventSummary,
        processNodeName,
        engineeringProcessName,
        acceptanceKind,
      }) => ({
        ref: riskRecordRef.reference,
        data: { riskEventSummary, processNodeName, engineeringProcessName, acceptanceKind },
      }),
    );
  if (kind === "assessments")
    return catalog(
      AssessmentRecordCatalogItemV1Schema,
      invokeAssistant(ctx, "risk-assessment.read", { operation: "record-catalog", pageSize }),
      ({
        assessmentRecordRef,
        riskEventSummary,
        occurredAt,
        likelihoodScore,
        consequenceScore,
        riskState,
      }) => ({
        ref: assessmentRecordRef.reference,
        data: { riskEventSummary, occurredAt, likelihoodScore, consequenceScore, riskState },
      }),
    );
  if (kind === "warnings")
    return catalog(
      WarningCatalogItemV1Schema,
      invokeAssistant(ctx, "warning-response.read", { operation: "warning-catalog", pageSize }),
      ({ taskRef, riskEventSummary, occurredAt, triggerType, warningLevel, acknowledged }) => ({
        ref: taskRef.reference,
        data: { riskEventSummary, occurredAt, triggerType, warningLevel, acknowledged },
      }),
    );
  if (kind === "materials")
    return catalog(
      SourceCatalogItemV1Schema,
      invokeAssistant({ ...ctx, unit: undefined }, "engineering-data.source-catalog", { pageSize }),
      ({ sourceVersionRef, sourceName, documentType, parseStatus }) => ({
        ref: sourceVersionRef.reference,
        data: { 范围: "全工程可见目录", sourceName, documentType, parseStatus },
      }),
    );
  const { summaries } = RiskDashboardReadSuccessV1Schema.parse(
    await invokeAssistant(ctx, "projection.dashboard-read", { timelinePageSize: 1 }),
  );
  return {
    facts: kind === "preflight" ? { missing: "请先选择评估单元和工序" } : summaries,
    sources: [],
  };
}

export async function assessmentFacts(ctx: AssistantToolContext, target: VersionReference) {
  const assessmentRecordRef = { kind: "risk-assessment-record", reference: target };
  const record = RiskAssessmentReadSuccessV1Schema.parse(
    await invokeAssistant(ctx, "risk-assessment.read", {
      operation: "record-read",
      assessmentRecordRef,
    }),
  );
  if (
    record.kind !== "record-read" ||
    !isDeepStrictEqual(record.assessmentRecordRef, assessmentRecordRef)
  )
    throw new Error("RECORD_UNAVAILABLE");
  const { indicators, axes, matrixPlot } = record;
  const coverage = record.record.evidenceCoverage;
  const axis = ({ strategy, score, weightSetRef, contributions }: typeof axes.possibility) => ({
    strategy,
    score,
    weightSetRef,
    contributions: contributions.slice(0, 12),
  });
  return {
    facts: {
      sources: [assessmentRecordRef],
      triggers: record.triggerFacts
        .slice(0, 12)
        .map(
          ({
            triggerType,
            indicatorItem,
            actualValue,
            thresholdId,
            thresholdValue,
            jointRuleId,
          }) => ({
            triggerType,
            indicatorItem,
            actualValue,
            thresholdId,
            thresholdValue,
            jointRuleId,
          }),
        ),
      excluded: coverage?.excludedIndicators.slice(0, 12),
      provisional: coverage?.provisionalIndicators
        .slice(0, 12)
        .map(({ indicatorId, method }) => ({ indicatorId, method })),
      matrixPlot,
      possibility: axis(axes.possibility),
      consequence: axis(axes.consequence),
      indicators: indicators
        .slice(0, 12)
        .map(
          ({
            indicatorId,
            name,
            actualValue,
            canonicalUnit,
            ruleVersion,
            ruleId,
            grade,
            baseScore,
            judgment,
          }) => ({
            indicatorId,
            name,
            actualValue,
            canonicalUnit,
            ruleVersion,
            ruleId,
            grade,
            baseScore,
            judgment,
          }),
        ),
      more:
        indicators.length > 12 ||
        record.triggerFacts.length > 12 ||
        (coverage?.excludedIndicators.length ?? 0) > 12 ||
        (coverage?.provisionalIndicators.length ?? 0) > 12,
    },
    sources: [
      {
        label: "查看评分依据",
        path:
          "/assessment/records/" +
          encodeURIComponent(target.entityId) +
          "?version=" +
          encodeURIComponent(target.versionId),
      },
    ],
  };
}
