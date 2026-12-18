import { useState } from "react";
import {
  ENGINEERING_DATA_REGISTER_EXTERNAL_RISK_EVENT_REQUIRED_ACTIONS as actions,
  EngineeringDataApplySuccessV1Schema,
} from "@riskflow/contracts/ports";
import { C09_CLIENT_V1 } from "../api/http";
import { usePageQuery } from "../api/engineering";
import { clientError, prepareCommand, sendPreparedCommand, unwrapQueryResult } from "../api/client";
import { asContractReference, type KindRef } from "../api/operations";
import { ConfirmButton, useProjectConfirmationScope } from "../components/ConfirmButton";

export function ExternalEventImport({
  spatialScope,
  onSaved,
}: {
  spatialScope: KindRef;
  onSaved: (ref: KindRef) => void;
}) {
  const scope = useProjectConfirmationScope();
  const { state } = usePageQuery(C09_CLIENT_V1.readProjectAccessPresentation, []);
  const [event, setEvent] = useState<Record<string, unknown>>();
  const [time, setTime] = useState("");
  const [error, setError] = useState("");
  if (
    scope?.kind !== "project" ||
    state.kind !== "ready" ||
    !actions.every((action) => state.value.actions.includes(action))
  )
    return null;
  return (
    <details className="ar-card" style={{ marginBottom: 12 }}>
      <summary className="ar-card-title" style={{ cursor: "pointer", marginBottom: 0 }}>
        登记外部风险事件
      </summary>
      <div className="ar-card-body" style={{ marginTop: 10 }}>
        <label className="ar-form-field">
          事件发生时间
          <input type="datetime-local" value={time} onChange={(e) => setTime(e.target.value)} />
        </label>
        <label className="ar-form-field">
          事件资料（JSON，含风险字段和来源段落）
          <input
            type="file"
            accept=".json,application/json"
            onChange={async (e) => {
              const input = e.currentTarget;
              const file = input.files?.[0];
              setEvent(undefined);
              setError("");
              if (!file) return;
              try {
                if (file.size > 1_048_576) throw clientError("CONTRACT_INVALID");
                const value = JSON.parse(await file.text());
                if (
                  value.projectId !== scope.projectId ||
                  !value.externalEventKey ||
                  !Array.isArray(value.fields) ||
                  !value.fields.length
                )
                  throw clientError("CONTRACT_INVALID");
                if (input.files?.[0] === file) setEvent(value);
              } catch {
                setError(
                  "请选择本工程的外部风险事件文件，须包含事件编号及事实字段，文件不超过 1 MB。",
                );
              }
            }}
          />
        </label>
        {error && (
          <p role="alert" className="ar-note">
            {error}
          </p>
        )}
        {event && (
          <ConfirmButton
            label="登记事件"
            requiredPermission={{ kind: "business", actions }}
            scope={scope}
            availability={
              time ? { kind: "allowed" } : { kind: "unavailable", reason: "context-incomplete" }
            }
            intentRevision={JSON.stringify([event, time, spatialScope])}
            createPlan={() => {
              const request = prepareCommand({
                projectId: scope.projectId,
                branch: "engineering-data.register-external-risk-event",
                payload: { event, occurredAt: new Date(time).toISOString() },
              });
              const { commandId, idempotencyKey } = request.envelope;
              return {
                confirmationId: "confirm-" + commandId,
                operationId: request.branch,
                scope,
                targets: [asContractReference(spatialScope)],
                inputVersions: [spatialScope.reference],
                summary: {
                  action: "登记外部风险事件",
                  target: String(event.externalEventKey) + " · " + time.replace("T", " "),
                  impact: "按事件资料的来源段落确定范围，登记后可选择该事件进行评估。",
                },
                expectedFacts: ["外部风险事件"],
                externalEffects: ["登记事件及证据"],
                impact: "standard",
                commandId,
                idempotencyKey,
                request,
              };
            }}
            submit={async ({ request }) => {
              const result = EngineeringDataApplySuccessV1Schema.parse(
                unwrapQueryResult(await sendPreparedCommand(request)),
              );
              if (result.kind !== "register-external-risk-event")
                throw clientError("CONTRACT_INVALID");
              return { kind: "reference", resultRef: result.externalRiskEventRef };
            }}
            onSucceeded={(result) => {
              if (result.kind !== "reference" || result.resultRef.kind !== "external-risk-event")
                return;
              setEvent(undefined);
              onSaved(result.resultRef);
            }}
          />
        )}
      </div>
    </details>
  );
}
