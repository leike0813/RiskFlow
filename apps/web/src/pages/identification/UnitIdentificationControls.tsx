import { useEffect, useMemo, useState } from "react";
import { Button, Checkbox, Space } from "antd";

import { clientError, C09HttpError } from "../../api/client";
import { safeErrorFields } from "../../shared/page-shells/PageFrame";
import { Card } from "../../components/Card";
import { useCurrentUnit, useEngineering } from "../../api/engineering";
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

  const createPlan = (option: UnitOption, resumeKnowledge?: VersionReference) => {
    if (confirmationScope?.kind !== "project" || revisionRef === null)
      throw new Error("识别范围不可用");
    const request = prepareUnitIdentification(
      confirmationScope.projectId,
      option.unit,
      revisionRef,
      resumeKnowledge,
    );
    const resuming = resumeKnowledge !== undefined;
    return {
      confirmationId: `confirm-${request.envelope.commandId}`,
      operationId: "risk-identification.start-unit" as const,
      scope: confirmationScope,
      targets: targetOf(option.unit),
      inputVersions: [
        revisionRef.reference,
        option.unit.businessSpatialScopeRef.reference,
        option.unit.engineeringProcessRef.reference,
        ...(resumeKnowledge === undefined ? [] : [resumeKnowledge]),
      ],
      expectedFacts: ["workflow-run"],
      summary: {
        action: resuming ? "继续原风险识别" : "启动风险识别",
        target: option.label,
      },
      externalEffects: [
        resuming ? "确认知识准备完成后继续原识别运行" : "按所选单元启动独立识别运行",
      ],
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
        const resumeKnowledge = check.result?.resumeKnowledge;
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
                      {resumeKnowledge === undefined
                        ? check.result.canStart
                          ? "可启动"
                          : "暂不可启动"
                        : "可续办"}{" "}
                      · 清洗后可读段落 {check.result.readableSegmentCount} · 未绑定段落{" "}
                      {check.result.unboundSegmentCount}
                    </p>
                    {resumeKnowledge === undefined ? null : (
                      <div role="status">
                        <p>
                          请联系系统管理员核查知识索引和准备任务状态。确认就绪后，可在此单元单独继续原识别。
                        </p>
                      </div>
                    )}
                    {check.result.missing.length ? (
                      <ul>
                        {check.result.missing.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    ) : null}
                    {check.result.canStart || resumeKnowledge !== undefined ? (
                      <ConfirmButton
                        label={resumeKnowledge === undefined ? "确认启动此单元" : "确认继续原识别"}
                        availability={
                          allScopes || !confirmationScope
                            ? { kind: "unavailable", reason: "context-incomplete" }
                            : { kind: "allowed" }
                        }
                        requiredPermission={{ kind: "business", actions: ["start-identification"] }}
                        scope={confirmationScope}
                        intentRevision={`${context.revision}|${allScopes}|${option.key}|${check.result.canStart}|${resumeKnowledge?.entityId ?? ""}@${resumeKnowledge?.versionId ?? ""}`}
                        createPlan={() => createPlan(option, resumeKnowledge)}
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
