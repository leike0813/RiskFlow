import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ContentArtifactRefV1Schema, type ContentArtifactRefV1 } from "@riskflow/contracts/ports";
import type {
  RuleFactReviewTargetV1,
  RuleFactReviewResultV1,
  RuleRuntimeFactOperationV1,
  RuleRuntimeFactSourceV1,
} from "@riskflow/contracts/project-rules";
import { Card } from "../components/Card";
import { ConfirmButton, useProjectConfirmationScope } from "../components/ConfirmButton";
import { useEngineering } from "../api/engineering";
import { clientError } from "../api/client";
import {
  readRuleFactReview,
  prepareRuleFactRevision,
  sendRuleFactRevision,
  asContractReference,
  type PreparedRuleFactRevisionV1,
} from "../api/operations";
import { availabilityFromBusiness } from "../shared/actions";

const SOURCE_LABEL: Readonly<Record<string, string>> = {
  "monitoring-sample": "监测实测",
  "monitoring-feature": "监测特征",
  "registered-observation": "登记观测",
  "document-statement": "原文陈述",
  "model-estimate": "模型估计",
  "human-statement": "人工陈述",
};
const STATUS_LABEL: Readonly<Record<string, string>> = {
  ready: "已校验",
  "needs-review": "待人工复核",
  missing: "待补充",
  rejected: "校验未通过",
};
type FactPage = Extract<RuleFactReviewResultV1, { kind: "facts" }>;
type FactRow = FactPage["rows"][number];
type SourcePage = Extract<RuleFactReviewResultV1, { kind: "sources" }>;

export function RuleFactsReview({
  target,
  availability = "business-unavailable",
  onRevised,
}: {
  readonly target: RuleFactReviewTargetV1;
  readonly availability?: "allowed" | "denied" | "hidden" | "business-unavailable";
  readonly onRevised?: (
    candidateRef: ContentArtifactRefV1 | undefined,
    revisionRef?: ContentArtifactRefV1,
  ) => void;
}) {
  const { selector } = useEngineering();
  const scope = useProjectConfirmationScope();
  const [params, setParams] = useSearchParams();
  const [offset, setOffset] = useState(0);
  const [page, setPage] = useState<FactPage>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();
  const [edits, setEdits] = useState<Record<string, RuleRuntimeFactOperationV1>>({});
  const [reason, setReason] = useState("");
  const afterConfirmation = useRef<(() => void) | undefined>(undefined);
  const [selected, setSelected] = useState<FactRow>();
  const [sources, setSources] = useState<SourcePage>();
  const [sourceBody, setSourceBody] =
    useState<Extract<RuleFactReviewResultV1, { kind: "source" }>>();
  const sourceRequest = useRef(0);
  const revisedCallback = useRef(onRevised);
  revisedCallback.current = onRevised;
  const revisionId = target.kind === "review" ? params.get("factRevision") : null;
  const revisionVersion = target.kind === "review" ? params.get("factRevisionVersion") : null;
  const revisionRef =
    revisionId && revisionVersion
      ? ContentArtifactRefV1Schema.parse({
          kind: "content-artifact",
          reference: { entityId: revisionId, versionId: revisionVersion },
        })
      : undefined;
  const key = JSON.stringify(target);
  const revisionKey = revisionRef ? JSON.stringify(revisionRef) : "";
  useEffect(() => {
    sourceRequest.current++;
    setOffset(0);
    setPage(undefined);
    setEdits({});
    setSelected(undefined);
    setSources(undefined);
    setSourceBody(undefined);
    return () => {
      sourceRequest.current++;
    };
  }, [key]);
  useEffect(() => {
    if (!selector.projectId) return;
    const controller = new AbortController();
    setLoading(true);
    setError(undefined);
    revisedCallback.current?.(undefined);
    void readRuleFactReview(
      selector.projectId,
      { kind: "facts", target, offset, limit: 25, ...(revisionRef ? { revisionRef } : {}) },
      controller.signal,
    )
      .then((result) => {
        if (controller.signal.aborted) return;
        if (result.kind !== "facts") throw clientError("CONTRACT_INVALID");
        setPage(result);
        if (revisionRef && result.candidateRef)
          revisedCallback.current?.(result.candidateRef, revisionRef);
      })
      .catch((failure) => {
        if (!controller.signal.aborted) {
          setPage(undefined);
          setError(
            failure instanceof Error && "code" in failure
              ? String(failure.code)
              : "TERMINAL_FAILURE",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [selector.projectId, key, offset, revisionKey]);
  const inspect = async (row: FactRow, source?: RuleRuntimeFactSourceV1, sourceOffset = 0) => {
    if (!selector.projectId) return;
    setSelected(row);
    setSources(undefined);
    setSourceBody(undefined);
    setError(undefined);
    const request = ++sourceRequest.current;
    try {
      const result = await readRuleFactReview(
        selector.projectId,
        source
          ? { kind: "source", target, requirementId: row.requirement.requirementId, source }
          : {
              kind: "sources",
              target,
              requirementId: row.requirement.requirementId,
              offset: sourceOffset,
              limit: 25,
            },
      );
      if (request !== sourceRequest.current) return;
      if (result.kind === "source") setSourceBody(result);
      else if (result.kind === "sources") setSources(result);
    } catch {
      if (request === sourceRequest.current) setError("SOURCE_UNAVAILABLE");
    }
  };
  const change = (operation: RuleRuntimeFactOperationV1) => {
    if (!edits[operation.requirementId] && Object.keys(edits).length >= 50) {
      setError("REVISION_LIMIT_REACHED");
      return;
    }
    setEdits((current) => ({ ...current, [operation.requirementId]: operation }));
  };
  const canSave =
    !revisionRef &&
    target.kind === "review" &&
    page?.candidateRef &&
    Object.keys(edits).length > 0 &&
    Object.keys(edits).length <= 50 &&
    reason.trim();
  return (
    <Card title="运行事实与依据">
      {loading ? <p role="status">读取事实…</p> : null}
      {error ? <p role="alert">事实或依据暂不可用（{error}）</p> : null}
      {page ? (
        <>
          <div className="ag-table-wrap">
            <table className="ag-table">
              <thead>
                <tr>
                  <th>输入与对象</th>
                  <th>值</th>
                  <th>来源</th>
                  <th>校验</th>
                  <th>核对</th>
                </tr>
              </thead>
              <tbody>
                {page.rows.map((row) => {
                  const id = row.requirement.requirementId;
                  const operation = edits[id] ?? row.operation;
                  const fact = row.fact;
                  const editable =
                    !revisionRef &&
                    target.kind === "review" &&
                    availability === "allowed" &&
                    operation?.operation === "propose-fact" &&
                    ["document-statement", "model-estimate"].includes(operation.source.kind);
                  const source =
                    operation?.operation === "propose-fact" ? operation.source : fact?.source;
                  return (
                    <tr key={id}>
                      <td>
                        {row.requirement.inputId}
                        <br />
                        <small>
                          {row.requirement.targetRef.kind} ·{" "}
                          {row.requirement.context.spatialScopeRef.reference.entityId}
                        </small>
                        <br />
                        <small>
                          {row.requirement.timeScope.kind === "instant"
                            ? row.requirement.timeScope.at
                            : `${row.requirement.timeScope.from} ～ ${row.requirement.timeScope.to}`}
                        </small>
                      </td>
                      <td>
                        {operation?.operation === "propose-fact" ? (
                          editable ? (
                            <>
                              {typeof operation.value === "boolean" ? (
                                <select
                                  aria-label={`${row.requirement.inputId}的值`}
                                  value={String(operation.value)}
                                  onChange={(event) =>
                                    change({ ...operation, value: event.target.value === "true" })
                                  }
                                >
                                  <option value="true">是</option>
                                  <option value="false">否</option>
                                </select>
                              ) : (
                                <input
                                  aria-label={`${row.requirement.inputId}的值`}
                                  type={typeof operation.value === "number" ? "number" : "text"}
                                  value={String(operation.value)}
                                  onChange={(event) => {
                                    const value =
                                      typeof operation.value === "number"
                                        ? event.target.valueAsNumber
                                        : event.target.value;
                                    if (typeof value !== "number" || Number.isFinite(value))
                                      change({ ...operation, value });
                                  }}
                                />
                              )}
                              <input
                                aria-label={`${row.requirement.inputId}的修订依据`}
                                value={operation.rationale}
                                maxLength={4000}
                                onChange={(event) =>
                                  change({ ...operation, rationale: event.target.value })
                                }
                              />
                              {operation.unit ?? ""}
                            </>
                          ) : (
                            `${String(operation.value)} ${operation.unit ?? ""}`
                          )
                        ) : fact ? (
                          `${String(fact.value)} ${fact.unit ?? ""}`
                        ) : (
                          (row.issue?.explanation ??
                          (operation?.operation === "report-input-issue"
                            ? operation.explanation
                            : "缺少事实"))
                        )}
                      </td>
                      <td>{source ? (SOURCE_LABEL[source.kind] ?? source.kind) : "未取得"}</td>
                      <td>
                        {STATUS_LABEL[row.validation.status]}
                        {row.validation.code ? <small> · {row.validation.code}</small> : null}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="ag-btn"
                          onClick={() =>
                            void inspect(
                              row,
                              source && source.kind !== "human-statement" ? source : undefined,
                            )
                          }
                        >
                          查看依据
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="ag-btn-row">
            <button
              type="button"
              disabled={loading || offset === 0}
              onClick={() => setOffset(Math.max(0, offset - 25))}
            >
              上一页
            </button>
            <span>
              {offset + 1}–{offset + page.rows.length} / {page.totalCount}
            </span>
            <button
              type="button"
              disabled={loading || page.nextOffset === undefined}
              onClick={() => setOffset(page.nextOffset!)}
            >
              下一页
            </button>
          </div>
          {selected ? (
            <section aria-label="选中事实的依据">
              <h4>{selected.requirement.inputId}的依据</h4>
              {sources?.sources.map((source, index) => (
                <button key={index} type="button" onClick={() => void inspect(selected, source)}>
                  {SOURCE_LABEL[source.kind]} {index + 1}
                </button>
              ))}
              {sources?.nextOffset !== undefined ? (
                <button
                  type="button"
                  onClick={() => void inspect(selected, undefined, sources.nextOffset)}
                >
                  下一页依据
                </button>
              ) : null}
              {sourceBody?.source.kind === "semantic" ? (
                <blockquote>{sourceBody.source.text}</blockquote>
              ) : sourceBody?.source.kind === "registered" ? (
                <p>
                  {String(sourceBody.source.value.value)} {sourceBody.source.value.unit} ·{" "}
                  {SOURCE_LABEL[sourceBody.source.source.kind]}
                </p>
              ) : sourceBody?.source.kind === "unavailable" ? (
                <p role="alert">依据不可用（{sourceBody.source.code}）</p>
              ) : null}
            </section>
          ) : null}
          {target.kind === "review" && onRevised ? (
            <>
              {revisionRef ? (
                <button
                  type="button"
                  className="ag-btn"
                  onClick={() => {
                    const next = new URLSearchParams(params);
                    next.delete("factRevision");
                    next.delete("factRevisionVersion");
                    setParams(next, { replace: true });
                    setEdits({});
                    onRevised(undefined);
                  }}
                >
                  从原候选重新修订
                </button>
              ) : (
                <button
                  type="button"
                  className="ag-btn"
                  disabled={Object.keys(edits).length === 0}
                  onClick={() => {
                    setEdits({});
                    setReason("");
                  }}
                >
                  取消本次修订
                </button>
              )}
              <label>
                修订原因
                <input
                  value={reason}
                  maxLength={4000}
                  onChange={(event) => setReason(event.target.value)}
                />
              </label>
              <ConfirmButton<PreparedRuleFactRevisionV1>
                label={`保存修订（${Object.keys(edits).length}项）`}
                scope={scope}
                requiredPermission={{ kind: "business", capability: "review-audit.decide" }}
                availability={availabilityFromBusiness(
                  canSave ? availability : "business-unavailable",
                  { kind: "business", capability: "review-audit.decide" },
                )}
                intentRevision={JSON.stringify([key, edits, reason])}
                createPlan={() => {
                  if (!scope || scope.kind !== "project" || !page.candidateRef)
                    throw clientError("CONTRACT_INVALID");
                  const request = prepareRuleFactRevision({
                    projectId: scope.projectId,
                    reviewTaskRef: target.reviewTaskRef,
                    candidateRef: ContentArtifactRefV1Schema.parse(target.reviewTaskRef.targetRef),
                    replacements: Object.values(edits),
                    reason,
                  });
                  return {
                    confirmationId: `confirm-${request.command.commandId}`,
                    operationId: "rule-facts.revise",
                    scope,
                    targets: [asContractReference(target.reviewTaskRef)],
                    inputVersions: [page.candidateRef.reference],
                    expectedFacts: ["rule-fact-revision-saved"],
                    externalEffects: [],
                    impact: "standard",
                    summary: {
                      action: "保存事实修订",
                      target: `${Object.keys(edits).length}项事实`,
                    },
                    commandId: request.command.commandId,
                    idempotencyKey: request.command.idempotencyKey,
                    request,
                  };
                }}
                submit={async (plan) => {
                  const result = await sendRuleFactRevision(plan.request);
                  return { kind: "reference", resultRef: result.revisionRef };
                }}
                onSucceeded={(result) => {
                  if (result.kind !== "reference") return;
                  const reference = ContentArtifactRefV1Schema.parse(result.resultRef);
                  afterConfirmation.current = () => {
                    const next = new URLSearchParams(params);
                    next.set("factRevision", reference.reference.entityId);
                    next.set("factRevisionVersion", reference.reference.versionId);
                    setParams(next, { replace: true });
                    setEdits({});
                  };
                }}
                onClosed={() => {
                  const complete = afterConfirmation.current;
                  afterConfirmation.current = undefined;
                  complete?.();
                }}
              />
            </>
          ) : null}
        </>
      ) : null}
    </Card>
  );
}
