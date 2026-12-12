import { Fragment, useEffect, useId, useRef, useState } from "react";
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
import "./RuleFactsReview.css";

/** 复核决定分支声明的四个审批动作（review-audit.decide-review）。 */
const RULE_FACT_REVISION_ACTIONS = [
  "accept-identification-results",
  "accept-or-revise-scoring",
  "adopt-and-close-response",
  "approve-calibration",
] as const;

const SOURCE_LABEL: Readonly<Record<RuleRuntimeFactSourceV1["kind"] | "human-statement", string>> =
  {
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
type SourcePage = Extract<RuleFactReviewResultV1, { kind: "sources" }>;
type SourceBody = Extract<RuleFactReviewResultV1, { kind: "source" }>["source"];
const sourcePageSize = 25;

const sourceKey = (source: RuleRuntimeFactSourceV1) => JSON.stringify(source);

function sourceLocation(source: RuleRuntimeFactSourceV1): string | undefined {
  if (source.kind === "model-estimate") return `${source.evidence.length} 条依据`;
  if (source.kind !== "document-statement") return undefined;
  const { location } = source.evidence.locator;
  switch (location.kind) {
    case "document":
      return (
        [location.pageNumber && `第 ${location.pageNumber} 页`, location.headingPath.at(-1)]
          .filter(Boolean)
          .join(" · ") || undefined
      );
    case "table":
      return `${location.sheet} · 第 ${location.rowRange.start}–${location.rowRange.end} 行`;
    case "record": {
      const lines = /^lines:(\d+)-(\d+)$/u.exec(location.stableRecordKey);
      if (!lines) return location.stableRecordKey;
      const [, first, last] = lines;
      return `第 ${first === last ? first : `${first}–${last}`} 行`;
    }
    case "text":
      return `字符 ${location.offsetRange.start}–${location.offsetRange.end}`;
  }
}

function EvidenceExcerpt({ text, fact }: { text: string; fact: string }) {
  const [expanded, setExpanded] = useState(false);
  const limit = 420;
  const match = fact.length >= 4 && fact.length <= 200 ? text.indexOf(fact) : -1;
  const start = expanded || text.length <= limit ? 0 : Math.max(0, match - 100);
  const end = expanded ? text.length : Math.min(text.length, start + limit);
  return (
    <>
      <blockquote>
        {start > 0 && "…"}
        {match >= start && match + fact.length <= end ? (
          <>
            {text.slice(start, match)}
            <mark>{fact}</mark>
            {text.slice(match + fact.length, end)}
          </>
        ) : (
          text.slice(start, end)
        )}
        {end < text.length && "…"}
      </blockquote>
      {text.length > limit && (
        <button
          type="button"
          className="ag-btn"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "收起全文" : "展开全文"}
        </button>
      )}
    </>
  );
}

function FactEvidence({
  id,
  projectId,
  target,
  requirementId,
  fact,
  usedSource,
}: {
  id: string;
  projectId: string;
  target: RuleFactReviewTargetV1;
  requirementId: string;
  fact: string;
  usedSource: RuleRuntimeFactSourceV1 | undefined;
}) {
  const targetKey = JSON.stringify(target);
  const [offset, setOffset] = useState(0);
  const [catalog, setCatalog] = useState<{ offset: number; page: SourcePage }>();
  const [catalogFailed, setCatalogFailed] = useState(false);
  const [active, setActive] = useState(usedSource);
  const [body, setBody] = useState<SourceBody>();
  const [bodyFailed, setBodyFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setCatalogFailed(false);
    void readRuleFactReview(
      projectId,
      {
        kind: "sources",
        target,
        requirementId,
        offset,
        limit: sourcePageSize,
      },
      controller.signal,
    )
      .then((result) => {
        if (controller.signal.aborted) return;
        if (result.kind !== "sources") throw clientError("CONTRACT_INVALID");
        setCatalog({ offset, page: result });
        setActive((current) => current ?? result.sources[0]);
      })
      .catch(() => {
        if (!controller.signal.aborted) setCatalogFailed(true);
      });
    return () => controller.abort();
  }, [projectId, targetKey, requirementId, offset]);
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    void readRuleFactReview(
      projectId,
      {
        kind: "source",
        target,
        requirementId,
        source: active,
      },
      controller.signal,
    )
      .then((result) => {
        if (controller.signal.aborted) return;
        if (result.kind !== "source") throw clientError("CONTRACT_INVALID");
        setBody(result.source);
      })
      .catch(() => {
        if (!controller.signal.aborted) setBodyFailed(true);
      });
    return () => controller.abort();
  }, [projectId, targetKey, requirementId, active]);

  const usedKey = usedSource && sourceKey(usedSource);
  const activeKey = active && sourceKey(active);
  const catalogLoading = catalog?.offset !== offset && !catalogFailed;
  const nextOffset = catalog?.page.nextOffset;
  const listedOffset = catalog?.offset ?? 0;
  const fileName = (source: RuleRuntimeFactSourceV1) =>
    source.kind === "document-statement"
      ? catalog?.page.documents?.find(
          ({ originalRef }) =>
            JSON.stringify(originalRef) === JSON.stringify(source.evidence.originalRef),
        )?.fileName
      : undefined;
  const choices = [
    ...(usedSource ? [{ source: usedSource, used: true, ordinal: 0 }] : []),
    ...(catalog?.page.sources.flatMap((source, index) =>
      sourceKey(source) === usedKey
        ? []
        : [{ source, used: false, ordinal: listedOffset + index + 1 }],
    ) ?? []),
  ];
  const groups = new Map<string, { title: string; choices: typeof choices }>();
  for (const choice of choices) {
    const { source } = choice;
    const key =
      source.kind === "document-statement"
        ? JSON.stringify(source.evidence.originalRef)
        : source.kind;
    let group = groups.get(key);
    if (!group) {
      group = { title: fileName(source) ?? SOURCE_LABEL[source.kind], choices: [] };
      groups.set(key, group);
    }
    group.choices.push(choice);
  }
  return (
    <section id={id} aria-label="选中事实的依据" className="rf-evidence">
      <div className="rf-evidence__directory">
        <h4>依据来源</h4>
        {catalogFailed && <p role="alert">来源列表暂不可用。</p>}
        {catalogLoading && <p role="status">正在读取来源…</p>}
        {choices.length > 0 ? (
          <ul aria-label="来源列表" className="rf-source-groups">
            {[...groups].map(([groupKey, group]) => (
              <li key={groupKey}>
                <h5>{group.title}</h5>
                <ul>
                  {group.choices.map(({ source, used, ordinal }) => {
                    const key = sourceKey(source);
                    const label =
                      sourceLocation(source) ?? (used ? "采用的来源" : `来源 ${ordinal}`);
                    return (
                      <li key={key}>
                        <button
                          type="button"
                          aria-label={`${group.title}，${label}${used ? "，候选采用" : ""}`}
                          aria-pressed={key === activeKey}
                          onClick={() => {
                            if (key === activeKey && body?.kind !== "unavailable" && !bodyFailed)
                              return;
                            setBody(undefined);
                            setBodyFailed(false);
                            setActive({ ...source });
                          }}
                        >
                          <span>{label}</span>
                          {used && <small>候选采用</small>}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
          </ul>
        ) : (
          catalog && <p>该事实暂无可查看的来源。</p>
        )}
        {(offset > 0 || nextOffset !== undefined) && (
          <div className="ag-btn-row">
            <button
              type="button"
              disabled={catalogLoading || offset === 0}
              onClick={() => setOffset(Math.max(0, offset - sourcePageSize))}
            >
              上一页来源
            </button>
            <button
              type="button"
              disabled={catalogLoading || nextOffset === undefined}
              onClick={() => {
                if (nextOffset !== undefined) setOffset(nextOffset);
              }}
            >
              下一页来源
            </button>
          </div>
        )}
      </div>
      {active && (
        <div className="rf-evidence__body">
          <h4>{fileName(active) ?? SOURCE_LABEL[active.kind]}</h4>
          {sourceLocation(active) && (
            <p className="rf-evidence__location">{sourceLocation(active)}</p>
          )}
          {bodyFailed || body?.kind === "unavailable" ? (
            <p role="alert">这条依据暂不可读，可切换其他来源。</p>
          ) : !body ? (
            <p role="status">正在读取这条依据…</p>
          ) : body.kind === "semantic" ? (
            <EvidenceExcerpt key={activeKey} text={body.text} fact={fact} />
          ) : (
            <p>
              {String(body.value.value)} {body.value.unit}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

export function RuleFactsReview({
  target,
  availability = "business-unavailable",
  reasonCode,
  onRevised,
}: {
  readonly target: RuleFactReviewTargetV1;
  readonly availability?: "allowed" | "denied" | "hidden" | "business-unavailable";
  /** 服务端给出的业务不可用原因码；与无权态分开呈现。 */
  readonly reasonCode?: string | undefined;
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
  const [selectedRequirement, setSelectedRequirement] = useState<string>();
  const evidenceId = useId();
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
    setOffset(0);
    setPage(undefined);
    setEdits({});
    setSelectedRequirement(undefined);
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
            <table className="ag-table rf-facts-table">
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
                  const value =
                    operation?.operation === "propose-fact" ? operation.value : fact?.value;
                  const opened = selectedRequirement === id;
                  return (
                    <Fragment key={id}>
                      <tr>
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
                                ) : typeof operation.value === "number" ? (
                                  <input
                                    aria-label={`${row.requirement.inputId}的值`}
                                    type="number"
                                    value={String(operation.value)}
                                    onChange={(event) => {
                                      const value = event.target.valueAsNumber;
                                      if (Number.isFinite(value)) change({ ...operation, value });
                                    }}
                                  />
                                ) : (
                                  <textarea
                                    aria-label={`${row.requirement.inputId}的值`}
                                    rows={2}
                                    value={String(operation.value)}
                                    onChange={(event) =>
                                      change({ ...operation, value: event.target.value })
                                    }
                                  />
                                )}
                                {operation.unit ?? ""}
                                <details className="rf-rationale">
                                  <summary>修订依据</summary>
                                  <textarea
                                    aria-label={`${row.requirement.inputId}的修订依据`}
                                    rows={2}
                                    value={operation.rationale}
                                    maxLength={4000}
                                    onChange={(event) =>
                                      change({ ...operation, rationale: event.target.value })
                                    }
                                  />
                                </details>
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
                            aria-expanded={opened}
                            aria-controls={opened ? evidenceId : undefined}
                            onClick={() => setSelectedRequirement(opened ? undefined : id)}
                          >
                            {opened ? "收起依据" : "查看依据"}
                          </button>
                        </td>
                      </tr>
                      {opened && selector.projectId && (
                        <tr className="rf-evidence-row">
                          <td colSpan={5}>
                            <FactEvidence
                              key={`${selector.projectId}:${key}:${revisionKey}:${id}`}
                              id={evidenceId}
                              projectId={selector.projectId}
                              target={target}
                              requirementId={id}
                              fact={value === undefined ? "" : String(value)}
                              usedSource={source?.kind === "human-statement" ? undefined : source}
                            />
                          </td>
                        </tr>
                      )}
                    </Fragment>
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
                requiredPermission={{ kind: "business", actions: RULE_FACT_REVISION_ACTIONS }}
                availability={availabilityFromBusiness(
                  canSave ? availability : "business-unavailable",
                  { kind: "business", actions: RULE_FACT_REVISION_ACTIONS },
                  canSave ? reasonCode : undefined,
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
