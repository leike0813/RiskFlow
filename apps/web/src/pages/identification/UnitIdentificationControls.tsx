import { useEffect, useMemo, useState } from "react";
import { Button, Checkbox, Space } from "antd";
import { Link } from "react-router-dom";

import { clientError, C09HttpError } from "../../api/client";
import { safeErrorFields } from "../../shared/page-shells/PageFrame";
import { Card } from "../../components/Card";
import { useCurrentUnit, useEngineering, useProjectPath } from "../../api/engineering";
import {
  prepareUnitIdentification,
  prepareUnitPreflight,
  preflightUnit,
  startUnitIdentification,
} from "../../api/unitIdentification";
import { asContractReference, type KindRef } from "../../api/operations";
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
  const [runs, setRuns] = useState<Record<string, KindRef>>({});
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

  return (
    <Card title="按单元启动识别">
      {allScopes ? <p>关闭“查看全部范围”后可预检并启动。</p> : null}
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
      {selectedOptions.map((option) => {
        const check = preflights.get(option.key);
        if (check === undefined) return null;
        const resume = check.result?.resumeKnowledge ?? check.result?.resumeWaiting;
        const manualRun = check.result?.identificationRunRef;
        return (
          <div key={option.key} data-unit-preflight={option.key} style={{ marginTop: 16 }}>
            <h3>{option.label}</h3>
            {check.error ? (
              <p role="alert">{check.error}</p>
            ) : check.result ? (
              <>
                {runs[option.key] ? (
                  <p role="status">已提交，请查看下方任务进度。</p>
                ) : (
                  <>
                    <p>
                      {manualRun
                        ? "待现场核查"
                        : resume === undefined
                          ? check.result.canStart
                            ? "可启动"
                            : "暂不可启动"
                          : "可续办"}{" "}
                      · 清洗后可读段落 {check.result.readableSegmentCount} · 未绑定段落{" "}
                      {check.result.unboundSegmentCount}
                    </p>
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
                    {(check.result.readableSegmentCount === 0 ||
                      check.result.sources?.some((source) => !source.segmentCount)) && (
                      <Link to={projectPath("/projects/documents")}>检查资料范围和清洗结果</Link>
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
                    {!check.result.resumeKnowledge ? null : (
                      <div role="status">
                        <p>请在任务详情查看等待原因。确认就绪后，可在此单元单独继续原识别。</p>
                      </div>
                    )}
                    {check.result.missing.length ? (
                      <ul>
                        {check.result.missing.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    ) : null}
                    {check.result.canStart || (resume && !manualRun) ? (
                      <ConfirmButton
                        label={resume === undefined ? "确认启动此单元" : "确认继续原识别"}
                        availability={
                          allScopes || !confirmationScope
                            ? { kind: "unavailable", reason: "context-incomplete" }
                            : { kind: "allowed" }
                        }
                        requiredPermission={{ kind: "business", actions: ["start-identification"] }}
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
                            const ref = response.result.resultRef;
                            setRuns((previous) => ({ ...previous, [option.key]: ref }));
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
                                  resultRef: asContractReference(result.result.workflowRunRef),
                                },
                              };
                            if (result.workflowRunRef === undefined)
                              throw clientError("CONTRACT_INVALID");
                            return {
                              kind: "command-result",
                              result: {
                                kind: "waiting",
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
                  </>
                )}
              </>
            ) : null}
          </div>
        );
      })}
    </Card>
  );
}
