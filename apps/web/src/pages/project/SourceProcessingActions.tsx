import { useRef, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";

import type {
  SourceProcessingCommandV1,
  SourceProcessingViewV1,
} from "@riskflow/contracts/engineering-workspace";
import {
  type SourceVersionRefV1,
  type AgentTaskRefV1,
  type ContractReferenceV1,
} from "@riskflow/contracts/ports";

import { clientError } from "../../api/client";
import { readAgentTaskDetail } from "../../api/agentAuditOperations";
import { useEngineering, usePageQuery } from "../../api/engineering";
import { C09_CLIENT_V1 } from "../../api/http";
import {
  cleaningTaskFromCommandResult,
  prepareSourceProcessingCommand,
  readSourceProcessing,
  sendSourceProcessingCommand,
  sourceProcessingCommandFailure,
  type PreparedSourceProcessingCommandV1,
  type SourceProcessingCommandPayloadV1,
} from "../../api/sourceProcessing";
import { Card } from "../../components/Card";
import { ConfirmButton, useProjectConfirmationScope } from "../../components/ConfirmButton";
import { PageStateView } from "../../components/PageStateView";
import { StatusTag } from "../../components/StatusTag";
import { TechnicalDetails } from "../../components/TechnicalDetails";
import type { CommandConfirmationPlanV1 } from "../../shared/confirmation";

export interface SourceProcessingActionsPropsV1 {
  readonly sourceVersionRef: SourceVersionRefV1;
  readonly additionalSourceVersionRefs?: SourceVersionRefV1[];
  readonly selectionLabel?: string;
  readonly onChanged?: () => void;
}

type PlanSummaryV1 = Readonly<{
  action: string;
  target: string;
  project: string;
  impact: string;
}>;

interface PlanInputV1 {
  readonly view: SourceProcessingViewV1;
  readonly payload: SourceProcessingCommandPayloadV1;
  readonly operationId: string;
  readonly targets: readonly ContractReferenceV1[];
  readonly inputVersions: readonly { readonly entityId: string; readonly versionId: string }[];
  readonly expectedFacts: readonly string[];
  readonly summary: PlanSummaryV1;
  readonly externalEffects: readonly string[];
}

const PARSE_REASON_LABEL: Record<SourceProcessingViewV1["parse"]["reason"], string> = {
  ready: "可以解析",
  "unsupported-format": "当前格式不支持解析",
  "mineru-not-configured": "解析服务未配置",
  "already-parsed": "解析完成",
};

const CLEANING_REASON_LABEL: Record<SourceProcessingViewV1["cleaning"]["reason"], string> = {
  ready: "可以清洗",
  "parse-required": "需先完成解析",
  "cleaning-not-configured": "清洗未配置",
};

const actionRowStyle: CSSProperties = {
  display: "flex",
  alignItems: "center",
  flexWrap: "wrap",
  gap: "var(--space-2)",
};

const refText = (ref: { readonly entityId: string; readonly versionId: string }): string =>
  `${ref.entityId}@${ref.versionId}`;

export const cleaningTaskActionStateV1 = (status: string | undefined) => {
  switch (status) {
    case "completed":
      return {
        label: "清洗完成，可以确认准备",
        tone: "success" as const,
        canComplete: true,
        canRestart: false,
      };
    case "failed":
    case "cancelled":
      return {
        label: status === "failed" ? "清洗失败，可以重新发起" : "清洗已取消，可以重新发起",
        tone: "failed" as const,
        canComplete: false,
        canRestart: true,
      };
    case "pending":
    case "running":
      return {
        label: "清洗进行中",
        tone: "running" as const,
        canComplete: false,
        canRestart: false,
      };
    case "waiting":
      return {
        label: "清洗等待后续处理",
        tone: "review" as const,
        canComplete: false,
        canRestart: false,
      };
    default:
      return {
        label: "清洗状态待核对",
        tone: "neutral" as const,
        canComplete: false,
        canRestart: false,
      };
  }
};

/** 任务详情既接受公开的精确版本参数，也读取既有任务深链参数。 */
const taskPath = (projectId: string, taskRef: AgentTaskRefV1): string => {
  const params = new URLSearchParams({
    version: taskRef.reference.versionId,
    project: projectId,
    taskVersion: taskRef.reference.versionId,
  });
  return `/agent/tasks/${encodeURIComponent(taskRef.reference.entityId)}?${params.toString()}`;
};

export function SourceProcessingActions({
  sourceVersionRef,
  additionalSourceVersionRefs,
  selectionLabel,
  onChanged,
}: SourceProcessingActionsPropsV1) {
  const { selector, state } = useEngineering();
  const project = (state.kind === "ready" && state.value.projectName) || "当前工程";
  const confirmationScope = useProjectConfirmationScope();
  const projectId = selector.projectId;
  const [started, setStarted] = useState<AgentTaskRefV1>();
  const [outcome, setOutcome] = useState<string>();
  const refreshAfterClose = useRef(false);

  const processing = usePageQuery(
    async (id, signal) => {
      const [view, access] = await Promise.all([
        readSourceProcessing(id, sourceVersionRef, signal, additionalSourceVersionRefs),
        C09_CLIENT_V1.readProjectAccessPresentation(id, signal),
      ]);
      const taskRef = view.cleaning.preparationTaskRef ?? started;
      const task =
        taskRef === undefined
          ? null
          : await readAgentTaskDetail(
              id,
              { kind: "agent-task", reference: taskRef.reference },
              signal,
            );
      return { view, actions: access.actions, task };
    },
    [
      sourceVersionRef.reference.entityId,
      sourceVersionRef.reference.versionId,
      JSON.stringify(additionalSourceVersionRefs),
      started?.reference.entityId,
      started?.reference.versionId,
    ],
  );

  const availability =
    confirmationScope === undefined
      ? ({ kind: "unavailable", reason: "context-incomplete" } as const)
      : ({ kind: "allowed" } as const);

  const createPlan = (
    input: PlanInputV1,
  ): CommandConfirmationPlanV1<PreparedSourceProcessingCommandV1> => {
    if (projectId === null || confirmationScope === undefined)
      throw clientError("CONTRACT_INVALID");
    const prepared = prepareSourceProcessingCommand({ projectId, payload: input.payload });
    return {
      confirmationId: `confirm-${prepared.request.commandId}`,
      operationId: input.operationId,
      scope: confirmationScope,
      targets: input.targets,
      inputVersions: input.inputVersions,
      expectedFacts: input.expectedFacts,
      summary: { ...input.summary, target: selectionLabel ?? input.view.sourceName },
      externalEffects: input.externalEffects,
      impact: "standard",
      commandId: prepared.request.commandId,
      idempotencyKey: prepared.request.idempotencyKey,
      request: prepared,
    };
  };

  const submit = async (plan: CommandConfirmationPlanV1<PreparedSourceProcessingCommandV1>) => {
    const result = await sendSourceProcessingCommand(plan.request);
    const payload: SourceProcessingCommandV1["payload"] = plan.request.request.payload;
    if (result.kind === "failed") {
      const taskRef = payload.kind === "clean" ? cleaningTaskFromCommandResult(result) : undefined;
      if (taskRef !== undefined) {
        setStarted(taskRef);
        setOutcome(undefined);
        return { kind: "command-result", result: { kind: "cleaning-task-started" } } as const;
      }
      throw sourceProcessingCommandFailure(result.error);
    }
    if (result.kind === "waiting") {
      if (payload.kind === "parse") throw clientError("TERMINAL_FAILURE");
      setOutcome("清洗命令已受理，仍在处理中。");
      return { kind: "command-result", result: { kind: "waiting" } } as const;
    }

    setStarted(undefined);
    if (payload.kind === "parse") {
      if (!("conversionRef" in result.result)) throw clientError("TERMINAL_FAILURE");
      setOutcome("解析完成，资料段集合已登记。");
      return { kind: "reference", resultRef: result.result.conversionRef } as const;
    }
    if (!("identificationPreparationSnapshotRef" in result.result))
      throw clientError("TERMINAL_FAILURE");
    setOutcome("清洗准备已完成。");
    return {
      kind: "reference",
      resultRef: result.result.identificationPreparationSnapshotRef,
    } as const;
  };

  const close = (): void => {
    if (!refreshAfterClose.current) return;
    refreshAfterClose.current = false;
    processing.retry();
    onChanged?.();
  };

  return (
    <Card title={additionalSourceVersionRefs ? "联合清洗" : "资料处理"}>
      <PageStateView
        state={processing.state}
        title="资料处理状态"
        emptyMessage="当前资料尚无可读取的处理状态"
        forbiddenHint="无权读取该资料的处理状态"
        onRetry={processing.retry}
      >
        {({ view, actions, task }) => {
          const canParse =
            !additionalSourceVersionRefs && actions.includes("register-source-and-monitoring");
          const sources = [view.sourceVersionRef, ...(additionalSourceVersionRefs ?? [])];
          const { additionalDocuments } = view.cleaning;
          const extraTargets =
            additionalDocuments?.flatMap((d) => [d.sourceVersionRef, d.conversionRef]) ?? [];
          const canFreeze = actions.includes("freeze-identification-and-assessment-input");
          const conversion = view.conversion?.status === "succeeded" ? view.conversion : undefined;
          const cleaningPolicyRef = view.cleaning.policyRef;
          const taskRef = view.cleaning.preparationTaskRef;
          const detailTask = taskRef ?? started;
          const taskAction = cleaningTaskActionStateV1(task?.summary.status);
          const canClean =
            canFreeze &&
            (taskRef === undefined && started === undefined ? true : taskAction.canRestart) &&
            view.cleaning.available &&
            additionalDocuments?.length === additionalSourceVersionRefs?.length &&
            conversion !== undefined &&
            cleaningPolicyRef !== undefined;
          const parseTone =
            view.parse.reason === "already-parsed"
              ? "success"
              : view.parse.available
                ? "review"
                : view.parse.reason === "mineru-not-configured" ||
                    view.parse.reason === "unsupported-format"
                  ? "warn"
                  : "neutral";
          return (
            <>
              {!additionalSourceVersionRefs && (
                <div style={actionRowStyle}>
                  <span>解析</span>
                  <StatusTag tone={parseTone}>{PARSE_REASON_LABEL[view.parse.reason]}</StatusTag>
                  {view.conversion === null ? null : (
                    <span>
                      最近转换{view.conversion.status === "succeeded" ? "完成" : "失败"} · 资料段{" "}
                      {view.conversion.statistics.sourceSegmentCount}
                    </span>
                  )}
                </div>
              )}
              <div style={actionRowStyle}>
                <span>清洗</span>
                <StatusTag
                  tone={
                    task === null
                      ? view.cleaning.available
                        ? "success"
                        : view.cleaning.reason === "parse-required"
                          ? "neutral"
                          : "warn"
                      : taskAction.tone
                  }
                >
                  {detailTask ? taskAction.label : CLEANING_REASON_LABEL[view.cleaning.reason]}
                </StatusTag>
              </div>
              {!additionalSourceVersionRefs && view.parse.reason === "unsupported-format" ? (
                <p>该资料格式暂不支持解析，请使用支持的文件格式重新登记。</p>
              ) : null}
              {!additionalSourceVersionRefs && view.parse.reason === "mineru-not-configured" ? (
                <p>联系系统管理员配置 MinerU 解析服务后重试。</p>
              ) : null}
              {view.cleaning.reason === "cleaning-not-configured" ? (
                <p>联系系统管理员配置清洗策略、模型和任务运行服务。</p>
              ) : null}
              {taskAction.canRestart ? (
                <p>上次清洗任务未完成，既有结果已保留；可重新发起清洗，完成后再确认准备。</p>
              ) : null}

              <div style={actionRowStyle}>
                {canParse && view.parse.available ? (
                  <ConfirmButton<PreparedSourceProcessingCommandV1>
                    label={conversion === undefined ? "确认解析" : "重新解析"}
                    availability={availability}
                    requiredPermission={{
                      kind: "business",
                      actions: ["register-source-and-monitoring"],
                    }}
                    scope={confirmationScope}
                    intentRevision={JSON.stringify([
                      view.sourceVersionRef,
                      view.conversionPolicyRef,
                      view.qualityPolicyRef,
                      view.converterDeploymentRef,
                    ])}
                    createPlan={() =>
                      createPlan({
                        view,
                        payload: {
                          kind: "parse",
                          sourceVersionRef: view.sourceVersionRef,
                          conversionPolicyRef: view.conversionPolicyRef,
                          qualityPolicyRef: view.qualityPolicyRef,
                          converterDeploymentRef: view.converterDeploymentRef,
                        },
                        operationId: "engineering-data.source-processing-parse",
                        targets: [
                          view.projectRevisionRef,
                          ...view.spatialScopeRefs,
                          view.sourceVersionRef,
                        ],
                        inputVersions: [
                          view.sourceVersionRef.reference,
                          view.conversionPolicyRef,
                          view.qualityPolicyRef,
                          view.converterDeploymentRef,
                        ],
                        expectedFacts: ["生成原件解析转换", "登记可读取的资料段集合"],
                        summary: {
                          action: "解析资料",
                          target: view.sourceName,
                          project,
                          impact: "使用当前冻结的三项解析配置生成正式转换与资料段。",
                        },
                        externalEffects: ["登记该资料版本的转换与资料段"],
                      })
                    }
                    submit={submit}
                    onSucceeded={() => {
                      refreshAfterClose.current = true;
                    }}
                    onClosed={close}
                  />
                ) : null}

                {canClean ? (
                  <ConfirmButton<PreparedSourceProcessingCommandV1>
                    label={
                      additionalSourceVersionRefs
                        ? `联合清洗 ${sources.length} 份资料`
                        : "确认启动清洗"
                    }
                    availability={availability}
                    requiredPermission={{
                      kind: "business",
                      actions: ["freeze-identification-and-assessment-input"],
                    }}
                    scope={confirmationScope}
                    intentRevision={JSON.stringify([
                      view.sourceVersionRef,
                      conversion.conversionRef,
                      additionalDocuments,
                      cleaningPolicyRef,
                    ])}
                    createPlan={() =>
                      createPlan({
                        view,
                        payload: {
                          kind: "clean",
                          additionalDocuments,
                          sourceVersionRef: view.sourceVersionRef,
                          conversionRef: conversion.conversionRef,
                          policyRef: cleaningPolicyRef,
                        },
                        operationId: "engineering-data.source-processing-clean",
                        targets: [view.sourceVersionRef, conversion.conversionRef, ...extraTargets],
                        inputVersions: [
                          view.sourceVersionRef.reference,
                          conversion.conversionRef.reference,
                          ...extraTargets.map((target) => target.reference),
                          cleaningPolicyRef,
                        ],
                        expectedFacts: ["创建正式数据清洗任务", "任务完成后重新确认清洗准备"],
                        summary: {
                          action: "启动数据清洗",
                          target: view.sourceName,
                          project,
                          impact: "任务创建不等于清洗完成，后续仍需按真实任务状态确认。",
                        },
                        externalEffects: ["创建正式数据清洗任务"],
                      })
                    }
                    submit={submit}
                    onSucceeded={() => {
                      refreshAfterClose.current = true;
                    }}
                    onClosed={close}
                  />
                ) : null}
                {canFreeze && taskRef && taskAction.canComplete ? (
                  <ConfirmButton<PreparedSourceProcessingCommandV1>
                    label="确认完成清洗准备"
                    availability={availability}
                    requiredPermission={{
                      kind: "business",
                      actions: ["freeze-identification-and-assessment-input"],
                    }}
                    scope={confirmationScope}
                    intentRevision={JSON.stringify([sources, taskRef])}
                    createPlan={() =>
                      createPlan({
                        view,
                        payload: {
                          kind: "complete-cleaning",
                          additionalSourceVersionRefs,
                          sourceVersionRef: view.sourceVersionRef,
                          agentTaskRef: taskRef,
                        },
                        operationId: "engineering-data.source-processing-complete-cleaning",
                        targets: [...sources, taskRef],
                        inputVersions: [
                          ...sources.map((source) => source.reference),
                          taskRef.reference,
                        ],
                        expectedFacts: ["复验精确清洗任务", "任务完成后冻结识别准备"],
                        summary: {
                          action: "完成清洗准备",
                          target: view.sourceName,
                          project,
                          impact: "使用已完成的清洗结果生成识别准备快照。",
                        },
                        externalEffects: ["复验清洗任务并冻结识别准备"],
                      })
                    }
                    submit={submit}
                    onSucceeded={() => {
                      refreshAfterClose.current = true;
                    }}
                    onClosed={close}
                  />
                ) : null}
                {started && !taskRef ? (
                  <button type="button" className="pjwf-secondary" onClick={processing.retry}>
                    刷新清洗状态
                  </button>
                ) : null}
              </div>
              {detailTask ? (
                <>
                  <Link to={taskPath(projectId ?? "", detailTask)}>打开清洗任务详情</Link>
                  <TechnicalDetails
                    items={[{ label: "清洗任务", value: refText(detailTask.reference) }]}
                  />
                </>
              ) : null}
            </>
          );
        }}
      </PageStateView>
      {outcome === undefined ? null : <p role="status">{outcome}</p>}
    </Card>
  );
}
