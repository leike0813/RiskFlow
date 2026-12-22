import { useState } from "react";
import { SourceEvidencePicker, type SelectedEvidenceView } from "../ResponseExecutionSection";
import { KNOWLEDGE_MODELING_SUBMIT_REVISION_REQUIRED_ACTIONS as checkActions } from "@riskflow/contracts/ports";
import { clientError } from "../../api/client";
import { C09_CLIENT_V1, C09HttpError } from "../../api/http";
import { useSession } from "../../api/session";
import { useEngineering, usePageQuery } from "../../api/engineering";
import type { IdentificationRunDetailView } from "../../api/operations";
import { prepareRuleCompilation, sendRuleCompilation } from "../../api/projectRules";
import {
  preflightUnit,
  prepareUnitIdentification,
  prepareUnitPreflight,
  startUnitIdentification,
} from "../../api/unitIdentification";
import { ConfirmButton, useProjectConfirmationScope } from "../../components/ConfirmButton";
import { formatLocalDateTimeV1 } from "../../components/HistoryBatchList";
import { StatusTag } from "../../components/StatusTag";

type Check = NonNullable<IdentificationRunDetailView["manualChecks"]>[number];
const outcomes = { satisfied: "满足", unsatisfied: "不满足", unknown: "暂无法判断" };

function CheckForm({ item, onSaved }: { item: Check; onSaved: () => void }) {
  const scope = useProjectConfirmationScope();
  const [result, setResult] = useState<keyof typeof outcomes>();
  const [reason, setReason] = useState("");
  const [selected, setSelected] = useState<readonly SelectedEvidenceView[]>([]);
  const [issue, setIssue] = useState("");
  const [reload, setReload] = useState(0);
  if (scope?.kind !== "project") return null;
  const segments = selected.map(({ reference }) => reference);
  const correcting = item.checkRefs.length > 0;
  return (
    <>
      {issue && <p role="alert">{issue}</p>}
      <SourceEvidencePicker
        key={reload}
        evidenceScopeRef={item.spatialScopeRef}
        value={selected}
        onChange={setSelected}
        purpose="check"
      />
      {!segments.length && (
        <button type="button" className="runs-page-btn" onClick={() => setReload((n) => n + 1)}>
          刷新记录
        </button>
      )}
      {segments.length > 0 && (
        <>
          {segments.length > 128 && <p role="alert">一次核查最多选择 128 段依据。</p>}
          <label>
            核查结果{" "}
            <select
              value={result ?? ""}
              onChange={(e) => setResult(e.target.value as keyof typeof outcomes)}
            >
              <option value="">请选择</option>
              {Object.entries(outcomes).map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {correcting && (
            <label>
              {" "}
              更正理由{" "}
              <input value={reason} maxLength={4000} onChange={(e) => setReason(e.target.value)} />
            </label>
          )}
          <ConfirmButton
            label={correcting ? "更正现场核查" : "登记现场核查"}
            scope={scope}
            requiredPermission={{ kind: "business", actions: checkActions }}
            availability={
              result && segments.length && segments.length <= 128 && (!correcting || reason.trim())
                ? { kind: "allowed" }
                : { kind: "unavailable", reason: "context-incomplete" }
            }
            intentRevision={JSON.stringify([item, segments, result, reason])}
            createPlan={() => {
              if (!result) throw clientError("CONTRACT_INVALID");
              const { ruleSetReleaseRef, ruleRef, targetRef, spatialScopeRef, observedAt } = item;
              const request = prepareRuleCompilation(scope.projectId, {
                kind: "record-segment-check",
                check: {
                  schemaVersion: "2",
                  ruleSetReleaseRef,
                  ruleRef,
                  targetRef,
                  spatialScopeRef,
                  observedAt,
                  result,
                  segments,
                  ...(correcting
                    ? { supersedesCheckRefs: item.checkRefs, correctionReason: reason.trim() }
                    : {}),
                },
              });
              return {
                confirmationId: "confirm-" + request.commandId,
                operationId: "project-rule-compilation",
                scope,
                targets: [ruleSetReleaseRef, spatialScopeRef],
                inputVersions: [ruleRef, ...segments.map((s) => s.sourceVersion)],
                expectedFacts: [item.name],
                summary: {
                  action: "登记现场核查",
                  target: item.name + " · " + outcomes[result],
                  impact: "保存 " + segments.length + " 段核查依据。核查齐备后由原发起人继续识别。",
                },
                externalEffects: ["保存核查结果"],
                impact: "standard",
                commandId: request.commandId,
                idempotencyKey: request.idempotencyKey,
                request,
              };
            }}
            submit={async ({ request }) => {
              const saved = await sendRuleCompilation(scope.projectId, request).catch(
                (error: unknown) => {
                  if (error instanceof C09HttpError) {
                    const blocker = error.error.references[0];
                    const reason =
                      blocker?.kind === "rule-compilation-session"
                        ? blocker.reference.entityId
                        : undefined;
                    if (
                      reason === "manual-check-evidence-invalid" ||
                      error.error.code === "NOT_FOUND"
                    ) {
                      setSelected([]);
                      setReload((n) => n + 1);
                      setIssue(
                        "核查未登记。所选依据已不可用，请核对资料归属和访问权限，重新选择本次记录。",
                      );
                    } else if (
                      reason === "manual-check-target-invalid" ||
                      reason === "manual-check-scope-mismatch"
                    ) {
                      setIssue(
                        "核查未登记。当前对象与规则适用范围不符，请项目管理员核对工序与已发布规则后重新打开任务。",
                      );
                    }
                  }
                  throw error;
                },
              );
              if (saved.kind !== "commit") throw clientError("CONTRACT_INVALID");
              return { kind: "reference", resultRef: saved.receipt.resultRef };
            }}
            onSucceeded={onSaved}
          />
        </>
      )}
    </>
  );
}

export function ManualChecks({
  detail,
  refresh,
}: {
  detail: IdentificationRunDetailView;
  refresh: () => void;
}) {
  const scope = useProjectConfirmationScope();
  const { state } = useEngineering();
  const { metadata } = useSession();
  const initiatedHere = metadata?.accountRef.entityId === detail.startedBy;
  const access = usePageQuery(C09_CLIENT_V1.readProjectAccessPresentation, []);
  const checks = detail.manualChecks ?? [];
  const [editing, setEditing] = useState<string>();
  const [saved, setSaved] = useState<string>();
  const unit = detail.processWorkItem?.unit;
  const revision = state.kind === "ready" ? state.value.currentProjectRevisionRef : undefined;
  const ready = checks.length > 0 && checks.every((check) => check.ready);
  const preflight = usePageQuery(
    async (id) =>
      !ready || !initiatedHere || !unit || !revision
        ? null
        : preflightUnit(prepareUnitPreflight(id, unit, revision)),
    [
      ready,
      initiatedHere,
      detail.runRef.reference.entityId,
      detail.runRef.reference.versionId,
      revision?.reference.versionId,
    ],
  );
  if (!unit || !revision || scope?.kind !== "project") return null;
  const allowed =
    access.state.kind === "ready" &&
    checkActions.every(
      (action) => access.state.kind === "ready" && access.state.value.actions.includes(action),
    );
  const status = preflight.state.kind === "ready" ? preflight.state.value : null;
  const resumeWaiting =
    status?.identificationRunRef?.reference.entityId === detail.runRef.reference.entityId
      ? status.resumeWaiting
      : undefined;
  return (
    <>
      {saved && (
        <p role="status">
          已登记「{saved}」。
          {ready ? "核查齐备，识别尚未继续。" : "仍有核查未满足，请核对下方待办。"}
        </p>
      )}
      {!checks.length && <p>当前未读到核查清单，请项目管理员检查规则发布范围和资料权限。</p>}
      <div className="rf-check-list">
        {checks.map((check) => {
          const key = JSON.stringify([
            check.requiredManifestRef,
            check.ruleRef,
            check.targetRef,
            check.spatialScopeRef,
            check.checkRefs,
          ]);
          return (
            <section key={key} className={`rf-check-card${check.ready ? "" : " is-pending"}`}>
              <div className="rf-check-card__head">
                <h4>{check.name}</h4>
                <StatusTag tone={check.ready ? "success" : "warn"}>
                  {check.ready ? "已核查" : "待核查"}
                </StatusTag>
              </div>
              <p>
                {formatLocalDateTimeV1(check.observedAt)} · {check.requirement}
              </p>
              <details>
                <summary>所需依据</summary>
                {check.requiredEvidence.join("、")}
              </details>
              {check.ready ? (
                <p>已核查，满足要求。</p>
              ) : allowed ? (
                editing === key || checks.length === 1 ? (
                  <CheckForm
                    item={check}
                    onSaved={() => {
                      setSaved(check.name);
                      setEditing(undefined);
                      refresh();
                    }}
                  />
                ) : (
                  <button type="button" className="runs-page-btn" onClick={() => setEditing(key)}>
                    填写核查结果
                  </button>
                )
              ) : (
                <p>请项目管理员核查后刷新本页。</p>
              )}
            </section>
          );
        })}
      </div>
      {ready && !initiatedHere && <p>核查已齐备，请原发起人在本任务继续识别。</p>}
      {ready && initiatedHere && !resumeWaiting && (
        <p>
          {preflight.refreshing ? "正在核对续办条件…" : "核查已齐备，尚不能继续识别。"}
          {status?.missing[0]}
          <button type="button" onClick={preflight.retry}>
            重新检查续办条件
          </button>
        </p>
      )}
      {ready && resumeWaiting && (
        <ConfirmButton
          label="继续原识别"
          scope={scope}
          requiredPermission={{ kind: "business", actions: ["start-identification"] }}
          availability={{ kind: "allowed" }}
          intentRevision={JSON.stringify([checks, resumeWaiting])}
          createPlan={() => {
            const request = prepareUnitIdentification(scope.projectId, unit, revision, {
              resumeWaiting,
              selections: checks.map(({ ruleRef, requiredManifestRef, checkRefs }) => ({
                ruleRef,
                requiredManifestRef,
                checkRefs,
              })),
            });
            const { commandId, idempotencyKey } = request.envelope;
            return {
              confirmationId: "confirm-" + commandId,
              operationId: request.branch,
              scope,
              targets: [unit.businessSpatialScopeRef, unit.engineeringProcessRef],
              inputVersions: [resumeWaiting],
              expectedFacts: ["核查依据齐备"],
              summary: {
                action: "继续原识别",
                target: detail.processWorkItem?.engineeringProcessName ?? "原识别任务",
                impact: "采用本次核查依据，沿原任务和剩余额度继续。",
              },
              externalEffects: ["继续识别"],
              impact: "standard",
              commandId,
              idempotencyKey,
              request,
            };
          }}
          submit={async ({ request }) => {
            const result = await startUnitIdentification(request);
            if (result.kind === "failed")
              throw clientError(result.error.code, result.error.retryable);
            return { kind: "command-result", result: { kind: "workflow" } };
          }}
          onSucceeded={refresh}
        />
      )}
    </>
  );
}
