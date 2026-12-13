import { useEffect, useMemo, useState } from "react";

import { clientError, C09HttpError } from "../../api/client";
import { useCurrentUnit, useEngineering } from "../../api/engineering";
import {
  prepareUnitIdentification,
  prepareUnitPreflight,
  preflightUnit,
  startUnitIdentification,
} from "../../api/unitIdentification";
import { asContractReference, type KindRef } from "../../api/operations";
import { ConfirmButton, useProjectConfirmationScope } from "../../components/ConfirmButton";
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

export function UnitIdentificationControls({ allScopes }: { readonly allScopes: boolean }) {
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
          error: error instanceof C09HttpError ? error.error.code : "TERMINAL_FAILURE",
        });
      }
    }
    setPreflights(next);
    setChecking(false);
  };

  const createPlan = (option: UnitOption) => {
    if (confirmationScope?.kind !== "project" || revisionRef === null)
      throw new Error("识别范围不可用");
    const request = prepareUnitIdentification(
      confirmationScope.projectId,
      option.unit,
      revisionRef,
    );
    return {
      confirmationId: `confirm-${request.envelope.commandId}`,
      operationId: "risk-identification.start-unit" as const,
      scope: confirmationScope,
      targets: targetOf(option.unit),
      inputVersions: [
        revisionRef.reference,
        option.unit.businessSpatialScopeRef.reference,
        option.unit.engineeringProcessRef.reference,
      ],
      expectedFacts: ["workflow-run"],
      summary: { action: "启动风险识别", target: option.label },
      externalEffects: ["按所选单元启动独立识别运行"],
      impact: "standard" as const,
      commandId: request.envelope.commandId,
      idempotencyKey: request.envelope.idempotencyKey,
      request,
    };
  };

  return (
    <section className="identification-start" aria-label="按单元启动识别">
      <h2>按单元启动识别</h2>
      {allScopes ? <p>全部范围只读；关闭全部范围后可预检并启动。</p> : null}
      <label>
        评估单元与工序
        <select
          multiple
          value={selected.filter((key) => options.some((option) => option.key === key))}
          disabled={allScopes || checking || options.length === 0}
          onChange={(event) => {
            setSelected([...event.currentTarget.selectedOptions].map((option) => option.value));
            setPreflights(new Map());
          }}
        >
          {options.map((option) => (
            <option key={option.key} value={option.key}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        disabled={allScopes || checking || revisionRef === null || selectedOptions.length === 0}
        onClick={() => void checkSelected()}
      >
        {checking ? "正在预检" : "预检所选单元"}
      </button>
      {selectedOptions.map((option) => {
        const check = preflights.get(option.key);
        if (check === undefined) return null;
        return (
          <div key={option.key} data-unit-preflight={option.key}>
            <h3>{option.label}</h3>
            {check.error ? (
              <p role="alert">{check.error}</p>
            ) : check.result ? (
              <>
                <p>
                  {check.result.canStart ? "可启动" : "暂不可启动"} · 可读段落{" "}
                  {check.result.readableSegmentCount} · 未绑定段落{" "}
                  {check.result.unboundSegmentCount}
                </p>
                {check.result.missing.length ? (
                  <ul>
                    {check.result.missing.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                ) : null}
                {runs[option.key] ? (
                  <p role="status">已启动，任务已登记</p>
                ) : check.result.canStart ? (
                  <ConfirmButton
                    label="确认启动此单元"
                    availability={
                      allScopes || !confirmationScope
                        ? { kind: "unavailable", reason: "context-incomplete" }
                        : { kind: "allowed" }
                    }
                    requiredPermission={{ kind: "business", actions: ["start-identification"] }}
                    scope={confirmationScope}
                    intentRevision={`${context.revision}|${allScopes}|${option.key}|${check.result.canStart}`}
                    createPlan={() => createPlan(option)}
                    onSucceeded={(response) => {
                      if (
                        response.kind === "command-result" &&
                        response.result.resultRef?.kind === "workflow-run"
                      ) {
                        const ref = response.result.resultRef;
                        setRuns((previous) => ({ ...previous, [option.key]: ref }));
                      }
                    }}
                    submit={async (plan) => {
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
                      return {
                        kind: "command-result",
                        result: {
                          kind: "waiting",
                          ...(result.workflowRunRef
                            ? { resultRef: asContractReference(result.workflowRunRef) }
                            : {}),
                        },
                      };
                    }}
                  />
                ) : null}
              </>
            ) : null}
          </div>
        );
      })}
    </section>
  );
}
