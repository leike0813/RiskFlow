import { useRef, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";

import type {
  SourceProcessingCommandV1,
  SourceProcessingViewV1,
} from "@riskflow/contracts/engineering-workspace";
import {
  SourceVersionRefV1Schema,
  type AgentTaskRefV1,
  type ContractReferenceV1,
} from "@riskflow/contracts/ports";

import { clientError } from "../../api/client";
import { useEngineering, usePageQuery } from "../../api/engineering";
import type { KindRefView } from "../../api/engineeringWorkspace";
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
  readonly sourceVersionRef: KindRefView;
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
  ready: "清洗准备已就绪",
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

const taskKey = (taskRef: AgentTaskRefV1): string =>
  `${taskRef.reference.entityId}@${taskRef.reference.versionId}`;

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
  onChanged,
}: SourceProcessingActionsPropsV1) {
  const { selector } = useEngineering();
  const confirmationScope = useProjectConfirmationScope();
  const projectId = selector.projectId;
  const [tasks, setTasks] = useState<readonly AgentTaskRefV1[]>([]);
  const [outcome, setOutcome] = useState<string>();
  const refreshAfterClose = useRef(false);
  const completedTaskRef = useRef<AgentTaskRefV1 | undefined>(undefined);

  const processing = usePageQuery(
    async (id, signal) => {
      const parsedSource = SourceVersionRefV1Schema.safeParse(sourceVersionRef);
      if (!parsedSource.success) throw clientError("CONTRACT_INVALID");
      const [view, access] = await Promise.all([
        readSourceProcessing(id, parsedSource.data, signal),
        C09_CLIENT_V1.readProjectAccessPresentation(id, signal),
      ]);
      return { view, actions: access.actions };
    },
    [sourceVersionRef.reference.entityId, sourceVersionRef.reference.versionId],
  );

  const availability =
    confirmationScope === undefined
      ? ({ kind: "unavailable", reason: "context-incomplete" } as const)
      : ({ kind: "allowed" } as const);
  const readyProcessing = processing.state.kind === "ready" ? processing.state.value : undefined;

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
      summary: { ...input.summary, target: input.view.sourceName },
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
        setTasks((current) =>
          current.some((item) => taskKey(item) === taskKey(taskRef))
            ? current
            : [...current, taskRef],
        );
        setOutcome("清洗任务已发起，尚未完成。请在任务处理完成后确认完成清洗准备。");
        return { kind: "command-result", result: { kind: "cleaning-task-started" } } as const;
      }
      throw sourceProcessingCommandFailure(result.error);
    }
    if (result.kind === "waiting") {
      if (payload.kind === "parse") throw clientError("TERMINAL_FAILURE");
      setOutcome("清洗命令已受理，仍在处理中。");
      return { kind: "command-result", result: { kind: "waiting" } } as const;
    }

    if (payload.kind === "parse") {
      if (!("conversionRef" in result.result)) throw clientError("TERMINAL_FAILURE");
      setOutcome("解析完成，资料段集合已登记。");
      return { kind: "reference", resultRef: result.result.conversionRef } as const;
    }
    if (!("identificationPreparationSnapshotRef" in result.result))
      throw clientError("TERMINAL_FAILURE");
    setOutcome("清洗准备已完成。");
    if (payload.kind === "complete-cleaning") completedTaskRef.current = payload.agentTaskRef;
    return {
      kind: "reference",
      resultRef: result.result.identificationPreparationSnapshotRef,
    } as const;
  };

  const close = (): void => {
    if (!refreshAfterClose.current) return;
    refreshAfterClose.current = false;
    const completed = completedTaskRef.current;
    completedTaskRef.current = undefined;
    if (completed !== undefined)
      setTasks((current) => current.filter((item) => taskKey(item) !== taskKey(completed)));
    processing.retry();
    onChanged?.();
  };

  return (
    <Card title="资料处理">
      <PageStateView
        state={processing.state}
        title="资料处理状态"
        emptyMessage="当前资料尚无可读取的处理状态"
        forbiddenHint="无权读取该资料的处理状态"
        onRetry={processing.retry}
      >
        {({ view, actions }) => {
          const canParse = actions.includes("register-source-and-monitoring");
          const canFreeze = actions.includes("freeze-identification-and-assessment-input");
          const conversion = view.conversion?.status === "succeeded" ? view.conversion : undefined;
          const cleaningPolicyRef = view.cleaning.policyRef;
          const canClean =
            canFreeze &&
            tasks.length === 0 &&
            view.cleaning.available &&
            conversion !== undefined &&
            cleaningPolicyRef !== undefined;
          const parseTone =
            view.parse.reason === "already-parsed"
              ? "success"
              : view.parse.available
                ? "review"
                : "neutral";
          return (
            <>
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
              <div style={actionRowStyle}>
                <span>清洗</span>
                <StatusTag
                  tone={
                    view.cleaning.available
                      ? "success"
                      : view.cleaning.reason === "parse-required"
                        ? "neutral"
                        : "review"
                  }
                >
                  {CLEANING_REASON_LABEL[view.cleaning.reason]}
                </StatusTag>
              </div>
              {view.parse.reason === "unsupported-format" ? (
                <p>该资料格式暂不支持解析，请使用支持的文件格式重新登记。</p>
              ) : null}
              {view.parse.reason === "mineru-not-configured" ? (
                <p>联系系统管理员配置 MinerU 解析服务后重试。</p>
              ) : null}
              {view.cleaning.reason === "cleaning-not-configured" ? (
                <p>联系系统管理员配置清洗策略、模型和任务运行服务。</p>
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
                          project: projectId ?? "",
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
                    label="确认启动清洗"
                    availability={availability}
                    requiredPermission={{
                      kind: "business",
                      actions: ["freeze-identification-and-assessment-input"],
                    }}
                    scope={confirmationScope}
                    intentRevision={JSON.stringify([
                      view.sourceVersionRef,
                      conversion.conversionRef,
                      cleaningPolicyRef,
                    ])}
                    createPlan={() =>
                      createPlan({
                        view,
                        payload: {
                          kind: "clean",
                          sourceVersionRef: view.sourceVersionRef,
                          conversionRef: conversion.conversionRef,
                          policyRef: cleaningPolicyRef,
                        },
                        operationId: "engineering-data.source-processing-clean",
                        targets: [view.sourceVersionRef, conversion.conversionRef],
                        inputVersions: [
                          view.sourceVersionRef.reference,
                          conversion.conversionRef.reference,
                          cleaningPolicyRef,
                        ],
                        expectedFacts: ["创建正式数据清洗任务", "任务完成后重新确认清洗准备"],
                        summary: {
                          action: "启动数据清洗",
                          target: view.sourceName,
                          project: projectId ?? "",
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
              </div>
            </>
          );
        }}
      </PageStateView>
      {tasks.length === 0 ? null : (
        <section aria-label="已发起的清洗任务">
          <h4>清洗任务已发起</h4>
          <p>任务尚未完成清洗准备；请按真实任务状态核对后再提交完成确认。</p>
          <ul>
            {tasks.map((taskRef) => (
              <li key={taskKey(taskRef)}>
                <Link to={taskPath(projectId ?? "", taskRef)}>打开清洗任务详情</Link>
                {readyProcessing === undefined ||
                !readyProcessing.actions.includes(
                  "freeze-identification-and-assessment-input",
                ) ? null : (
                  <ConfirmButton<PreparedSourceProcessingCommandV1>
                    label="确认完成清洗准备"
                    availability={availability}
                    requiredPermission={{
                      kind: "business",
                      actions: ["freeze-identification-and-assessment-input"],
                    }}
                    scope={confirmationScope}
                    intentRevision={JSON.stringify([
                      readyProcessing.view.sourceVersionRef,
                      taskRef,
                    ])}
                    createPlan={() =>
                      createPlan({
                        view: readyProcessing.view,
                        payload: {
                          kind: "complete-cleaning",
                          sourceVersionRef: readyProcessing.view.sourceVersionRef,
                          agentTaskRef: taskRef,
                        },
                        operationId: "engineering-data.source-processing-complete-cleaning",
                        targets: [readyProcessing.view.sourceVersionRef, taskRef],
                        inputVersions: [
                          readyProcessing.view.sourceVersionRef.reference,
                          taskRef.reference,
                        ],
                        expectedFacts: ["复验精确清洗任务", "任务完成后冻结识别准备"],
                        summary: {
                          action: "完成清洗准备",
                          target: readyProcessing.view.sourceName,
                          project: projectId ?? "",
                          impact: "原清洗任务未完成时仍按实际状态拒绝。",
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
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {outcome === undefined ? null : <p role="status">{outcome}</p>}
      {tasks.length === 0 ? null : (
        <TechnicalDetails
          items={tasks.map((taskRef) => ({
            label: "清洗任务",
            value: refText(taskRef.reference),
          }))}
        />
      )}
    </Card>
  );
}
