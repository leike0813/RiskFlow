import { Dialog } from "../../agent/AssistantDialog";
import { useContext, useEffect, useMemo, useState } from "react";
import { Button, Checkbox, Space } from "antd";
import { Link } from "react-router-dom";

import { clientError, C09HttpError } from "../../api/client";
import { safeErrorFields } from "../../shared/page-shells/PageFrame";
import { Card } from "../../components/Card";
import { StatusTag } from "../../components/StatusTag";
import { useCurrentUnit, useEngineering, useProjectPath } from "../../api/engineering";
import {
  prepareUnitIdentification,
  prepareUnitPreflight,
  preflightUnit,
  startUnitIdentification,
} from "../../api/unitIdentification";
import { asContractReference } from "../../api/operations";
import { ConfirmButton, useProjectConfirmationScope } from "../../components/ConfirmButton";
import type { VersionReference } from "@riskflow/contracts/common";
import type { EvaluationUnitRefV1 } from "@riskflow/contracts/ports";

interface UnitOption {
  readonly unit: EvaluationUnitRefV1;
  readonly label: string;
  readonly key: string;
}

export const identificationUnitOptions = (
  spatialScopes: import("../../api/operations").EngineeringContextView["spatialScopes"],
): readonly UnitOption[] =>
  spatialScopes.flatMap((scope) =>
    (scope.processes ?? []).flatMap((process) => {
      const scopeRef = scope.spatialScopeRef;
      const processRef = process.processRef;
      if (
        scopeRef.kind !== "spatial-scope" ||
        processRef.kind !== "engineering-process" ||
        process.status !== "active"
      )
        return [];
      const unit: EvaluationUnitRefV1 = {
        businessSpatialScopeRef: scopeRef as EvaluationUnitRefV1["businessSpatialScopeRef"],
        engineeringProcessRef: processRef as EvaluationUnitRefV1["engineeringProcessRef"],
      };
      return [{ unit, label: `${scope.name} · ${process.name}`, key: unitKey(unit) }];
    }),
  );

const unitKey = (unit: EvaluationUnitRefV1): string =>
  `${unit.businessSpatialScopeRef.reference.entityId}@${unit.businessSpatialScopeRef.reference.versionId}|${unit.engineeringProcessRef.reference.entityId}@${unit.engineeringProcessRef.reference.versionId}`;

export interface UnitPreflightEntryV1 {
  readonly result?: Awaited<ReturnType<typeof preflightUnit>>;
  readonly error?: string;
}

export interface UnitPreflightSummaryV1 {
  readonly checkedCount: number;
  readonly startableCount: number;
  readonly blockedCount: number;
  readonly submittedCount: number;
}

/** 汇总多单元只读预检结果：缺项单元独立记为不可启动，不阻塞其余可启动单元逐一确认。 */
export function summarizeUnitPreflightsV1(
  options: readonly Pick<UnitOption, "key">[],
  preflights: ReadonlyMap<string, UnitPreflightEntryV1>,
  submittedKeys: Readonly<Record<string, unknown>>,
): UnitPreflightSummaryV1 {
  let checkedCount = 0;
  let startableCount = 0;
  let blockedCount = 0;
  let submittedCount = 0;
  for (const option of options) {
    const check = preflights.get(option.key);
    if (check === undefined) continue;
    checkedCount += 1;
    if (submittedKeys[option.key] !== undefined) {
      submittedCount += 1;
      continue;
    }
    const resume = check.result?.resumeKnowledge ?? check.result?.resumeWaiting;
    const manualRun = check.result?.identificationRunRef;
    const canProceed =
      check.error === undefined &&
      check.result !== undefined &&
      (check.result.canStart || (resume !== undefined && manualRun === undefined));
    if (canProceed) startableCount += 1;
    else blockedCount += 1;
  }
  return { checkedCount, startableCount, blockedCount, submittedCount };
}

const targetOf = (unit: EvaluationUnitRefV1) =>
  [unit.businessSpatialScopeRef, unit.engineeringProcessRef].map(asContractReference);

export function UnitIdentificationControls({
  allScopes,
  onSubmitted,
}: {
  readonly allScopes: boolean;
  readonly onSubmitted: () => void;
}) {
  const { context, selector, state } = useEngineering();
  const currentUnit = useCurrentUnit();
  const projectPath = useProjectPath();
  const confirmationScope = useProjectConfirmationScope();
  const options = useMemo(
    () => identificationUnitOptions(state.kind === "ready" ? state.value.spatialScopes : []),
    [state],
  );
  const [selected, setSelected] = useState<readonly string[]>(() =>
    currentUnit === undefined ? [] : [unitKey(currentUnit)],
  );
  const [preflights, setPreflights] = useState<
    ReadonlyMap<
      string,
      { readonly result?: Awaited<ReturnType<typeof preflightUnit>>; readonly error?: string }
    >
  >(() => new Map());
  const [checking, setChecking] = useState(false);
  const assistant = useContext(Dialog);
  const [workRefs, setWorkRefs] = useState<Record<string, VersionReference>>({});
  const [runs, setRuns] = useState<Record<string, string>>({});
  useEffect(
    () => setPreflights(new Map()),
    [allScopes, context.revision, selector.projectId, selector.revisionId],
  );
  const revisionRef =
    state.kind === "ready" ? (state.value.currentProjectRevisionRef ?? null) : null;
  const selectedOptions = options.filter((option) => selected.includes(option.key));

  const checkSelected = async () => {
    if (allScopes || revisionRef === null || selectedOptions.length === 0) return;
    setChecking(true);
    const next = new Map<
      string,
      { readonly result?: Awaited<ReturnType<typeof preflightUnit>>; readonly error?: string }
    >();
    for (const option of selectedOptions) {
      try {
        next.set(option.key, {
          result: await preflightUnit(
            prepareUnitPreflight(context.projectId!, option.unit, revisionRef),
          ),
        });
      } catch (error) {
        next.set(option.key, {
          error:
            error instanceof C09HttpError
              ? safeErrorFields(error.error)
              : "无法完成预检，请联系系统管理员检查识别服务。",
        });
      }
    }
    setRuns({});
    setWorkRefs({});
    setPreflights(next);
    setChecking(false);
  };

  const createPlan = (option: UnitOption, resume?: VersionReference, knowledge = false) => {
    if (confirmationScope?.kind !== "project" || revisionRef === null)
      throw new Error("识别范围不可用");
    const request = prepareUnitIdentification(
      confirmationScope.projectId,
      option.unit,
      revisionRef,
      knowledge || !resume ? resume : { resumeWaiting: resume },
    );
    const resuming = resume !== undefined;
    return {
      confirmationId: `confirm-${request.envelope.commandId}`,
      operationId: "risk-identification.start-unit" as const,
      scope: confirmationScope,
      targets: targetOf(option.unit),
      inputVersions: [
        revisionRef.reference,
        option.unit.businessSpatialScopeRef.reference,
        option.unit.engineeringProcessRef.reference,
        ...(resume === undefined ? [] : [resume]),
      ],
      expectedFacts: ["workflow-run"],
      summary: {
        action: resuming ? "继续原风险识别" : "启动风险识别",
        target: option.label,
      },
      externalEffects: [resuming ? "沿原任务和剩余额度继续识别" : "按所选单元启动独立识别运行"],
      impact: "standard" as const,
      commandId: request.envelope.commandId,
      idempotencyKey: request.envelope.idempotencyKey,
      request,
    };
  };

  const preflightSummary = summarizeUnitPreflightsV1(selectedOptions, preflights, runs);

  return (
    <Card
      title="按单元预检与启动识别"
      extra={
        preflightSummary.checkedCount > 0 ? (
          <span className="runs-dim">
            已预检 {preflightSummary.checkedCount} 个 · 可启动 {preflightSummary.startableCount} 个
            {preflightSummary.blockedCount > 0
              ? ` · 未就绪 ${preflightSummary.blockedCount} 个`
              : ""}
          </span>
        ) : undefined
      }
    >
      {allScopes ? (
        <div className="rf-guide-bar rf-guide-bar--muted" style={{ marginBottom: 12 }}>
          <span>关闭“查看全部范围”后可按评估单元逐一预检并独立确认启动。</span>
        </div>
      ) : null}
      <Space wrap>
        <Checkbox.Group
          aria-label="评估单元与工序"
          value={[...selected]}
          options={options.map(({ key, label }) => ({ value: key, label }))}
          disabled={allScopes || checking || options.length === 0}
          onChange={(keys) => {
            setSelected(keys);
            setPreflights(new Map());
          }}
        />
        <Button
          type="primary"
          loading={checking}
          disabled={allScopes || revisionRef === null || selectedOptions.length === 0}
          onClick={() => void checkSelected()}
        >
          预检所选单元
        </Button>
      </Space>
      {preflightSummary.startableCount > 1 ? (
        <div className="rf-guide-bar" style={{ marginTop: 12 }} role="status">
          <span>
            当前有 {preflightSummary.startableCount} 个单元可启动
            {preflightSummary.blockedCount > 0
              ? `（另 ${preflightSummary.blockedCount} 个单元缺项不影响其余单元）`
              : ""}
            ；请按单元卡片逐一确认启动，每个单元独立冻结载荷并单独返回运行任务。
          </span>
        </div>
      ) : null}
      {preflightSummary.checkedCount > 0 ? (
        <div className="rf-precheck-grid" data-preflight-grid="true">
          {selectedOptions.map((option) => {
            const check = preflights.get(option.key);
            if (check === undefined) return null;
            const resume = check.result?.resumeKnowledge ?? check.result?.resumeWaiting;
            const manualRun = check.result?.identificationRunRef;
            const submitted = runs[option.key];
            const canProceed =
              check.error === undefined &&
              check.result !== undefined &&
              (check.result.canStart || (resume !== undefined && manualRun === undefined));
            const cardToneClass = check.error
              ? " is-error"
              : submitted || canProceed
                ? " is-ready"
                : " is-blocked";
            const statusTone = check.error
              ? "failed"
              : submitted
                ? submitted !== "workflow"
                  ? "warn"
                  : "success"
                : manualRun
                  ? "review"
                  : resume !== undefined
                    ? "running"
                    : check.result?.canStart
                      ? "success"
                      : "warn";
            const statusText = check.error
              ? "预检失败"
              : submitted
                ? submitted !== "workflow"
                  ? "等待中"
                  : "已提交"
                : manualRun
                  ? "待现场核查"
                  : resume !== undefined
                    ? "可续办"
                    : check.result?.canStart
                      ? "可启动"
                      : "暂不可启动";
            return (
              <section
                key={option.key}
                className={`rf-precheck-card${cardToneClass}`}
                data-unit-preflight={option.key}
              >
                <div className="rf-precheck-card__head">
                  <h3 className="rf-precheck-card__title">{option.label}</h3>
                  <StatusTag tone={statusTone}>{statusText}</StatusTag>
                </div>
                {check.error ? (
                  <p role="alert">{check.error}</p>
                ) : check.result ? (
                  <>
                    {submitted ? (
                      <p role="status">
                        {submitted === "knowledge-preparation"
                          ? "等待知识准备。请在下方任务详情查看缺项，补齐后重新预检并继续原识别。"
                          : submitted === "workflow"
                            ? "已提交，请查看下方任务进度。"
                            : "请在下方任务详情查看等待原因。"}
                        {assistant && workRefs[option.key] && (
                          <Button
                            disabled={!!assistant.pending}
                            onClick={() =>
                              assistant.openWork({ kind: "run", ref: workRefs[option.key]! })
                            }
                          >
                            查看本次工作
                          </Button>
                        )}
                      </p>
                    ) : (
                      <>
                        <div className="rf-precheck-detail">
                          <span>
                            清洗后可读段落 {check.result.readableSegmentCount} · 未绑定段落{" "}
                            {check.result.unboundSegmentCount}
                          </span>
                          {check.result.sources?.length ? (
                            <ul>
                              {check.result.sources.map((source, index) => (
                                <li key={index}>
                                  {source.name} · 第 {source.version} 版 ·{" "}
                                  {source.segmentCount
                                    ? `${source.segmentCount} 段`
                                    : "已绑定，本次未纳入"}
                                </li>
                              ))}
                            </ul>
                          ) : null}
                          {check.result.missing.length ? (
                            <ul>
                              {check.result.missing.map((item) => (
                                <li key={item}>缺项：{item}</li>
                              ))}
                            </ul>
                          ) : null}
                        </div>
                        {!check.result.resumeKnowledge ? null : (
                          <div role="status" className="runs-dim">
                            请在任务详情查看等待原因。确认就绪后，可在此单元单独继续原识别。
                          </div>
                        )}
                        <div className="rf-precheck-actions">
                          {canProceed ? (
                            <ConfirmButton
                              label={resume === undefined ? "确认启动此单元" : "确认继续原识别"}
                              availability={
                                allScopes || !confirmationScope
                                  ? { kind: "unavailable", reason: "context-incomplete" }
                                  : { kind: "allowed" }
                              }
                              requiredPermission={{
                                kind: "business",
                                actions: ["start-identification"],
                              }}
                              scope={confirmationScope}
                              intentRevision={JSON.stringify([
                                context.revision,
                                allScopes,
                                option.key,
                                resume,
                              ])}
                              createPlan={() =>
                                createPlan(option, resume, !!check.result?.resumeKnowledge)
                              }
                              onSucceeded={(response) => {
                                if (
                                  response.kind === "command-result" &&
                                  response.result.resultRef?.kind === "workflow-run"
                                ) {
                                  const { kind } = response.result;
                                  const ref = response.result.resultRef.reference;
                                  setWorkRefs((previous) => ({ ...previous, [option.key]: ref }));
                                  setRuns((previous) => ({
                                    ...previous,
                                    [option.key]: kind,
                                  }));
                                  onSubmitted();
                                }
                              }}
                              submit={async (plan) => {
                                try {
                                  const result = await startUnitIdentification(plan.request);
                                  if (result.kind === "failed")
                                    throw clientError(result.error.code, result.error.retryable);
                                  if (result.kind === "succeeded")
                                    return {
                                      kind: "command-result",
                                      result: {
                                        kind: "workflow",
                                        resultRef: asContractReference(
                                          result.result.workflowRunRef,
                                        ),
                                      },
                                    };
                                  if (result.workflowRunRef === undefined)
                                    throw clientError("CONTRACT_INVALID");
                                  return {
                                    kind: "command-result",
                                    result: {
                                      kind: result.waiting.kind,
                                      resultRef: asContractReference(result.workflowRunRef),
                                    },
                                  };
                                } catch (error) {
                                  onSubmitted();
                                  throw error;
                                }
                              }}
                            />
                          ) : null}
                          {(check.result.readableSegmentCount === 0 ||
                            check.result.sources?.some((source) => !source.segmentCount)) && (
                            <Link to={projectPath("/projects/documents")}>
                              检查资料范围和清洗结果
                            </Link>
                          )}
                          {manualRun && (
                            <Link
                              to={projectPath(
                                `identification/runs/${encodeURIComponent(manualRun.reference.entityId)}`,
                              )}
                            >
                              查看核查要求和依据
                            </Link>
                          )}
                        </div>
                      </>
                    )}
                  </>
                ) : null}
              </section>
            );
          })}
        </div>
      ) : null}
    </Card>
  );
}
