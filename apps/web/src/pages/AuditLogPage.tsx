import { useSession } from "../api/session";
import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Card } from "../components/Card";
import { formatLocalDateTimeV1 } from "../components/HistoryBatchList";
import { PageStateView } from "../components/PageStateView";
import { StatusTag, type StatusTone } from "../components/StatusTag";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { useEngineering, usePageQuery, useProjectPath, type PageState } from "../api/engineering";
import { clientError } from "../api/client";
import { readApprovalDetail } from "../api/operations";
import { IsoDateTimeSchema } from "@riskflow/contracts/common";
import {
  readReviewActivities,
  type KindRef,
  type ReviewActivityView,
  type ReviewActivityPageView,
} from "../api/agentAuditOperations";
import { objectPath, pages } from "../app/pageAddressTable";
import { readReferenceTriple } from "./knowledgeShared";
import { GovernanceGroupNav } from "./GovernanceGroupNav";
import "./ReviewDetailPage.css";

const SOURCE_TYPE_LABEL: Record<string, string> = {
  operations: "业务操作",
  "business-audit": "完整业务审计",
  "review-task": "复核任务",
  "review-rejection": "复核拒绝",
  "security-audit": "安全审计",
};

/** 后端原生支持的结果码筛选集合。 */
const RESULT_FILTER_OPTIONS = [
  { value: "", label: "全部结果" },
  { value: "succeeded", label: "成功" },
  { value: "rejected", label: "已拒绝" },
  { value: "denied", label: "未获授权" },
  { value: "superseded", label: "已被替代" },
] as const;

/** 闭合活动码中文呈现：未知码按原标识符呈现，不解释自由文本。 */
const ACTIVITY_CODE_LABEL: Record<string, string> = {
  "review.requested": "复核已请求",
  "review.superseded": "复核被取代",
  "review.decided": "复核已决定",
  "review.decision-rejected": "复核决定被拒绝",
  "security.authorization-allowed": "授权通过",
  "security.authorization-rejected": "授权被拒",
  "business.recorded": "业务已登记",
};

const actions: Record<string, string> = {
  "risk-flow-graph.identification": "更新识别进度",
  "risk-flow-graph.assessment": "更新评估进度",
  "risk-flow-graph.summarize": "汇总风险结果",
  "risk-flow-graph.prepare": "准备运行资料",
  "identification-graph.wait": "识别等待办理",
  "identification-graph.start": "进入风险识别",
  "identification-graph.i0": "冻结识别输入",
  "identification-graph.i1": "核对识别知识",
  "identification-graph.i2": "安排识别工序",
  "identification-graph.i3": "检索识别依据",
  "identification-graph.i6": "合并重复风险",
  "identification-graph.i9": "汇总识别结果",
  "agent-task.task-complete": "完成助手任务",
  "agent-task.action-complete": "完成助手操作",
  "access.revise-source-access": "调整资料访问权限",
  "engineering-data.create-applicability-snapshot": "记录适用条件",
  "workflow.start-run-bound": "启动工作流",
  "approval.submit": "提交审批",
  "approval.decide": "作出审批决定",
  "knowledge.project-rule.confirm-and-publish": "确认并发布工程规则",
  "knowledge.project-rule.record-manual-check": "登记现场核查",
  "knowledge.publish-approved-release": "发布已批准的知识",
  "knowledge.publish-derived-release": "发布派生知识",
  "artifact.read-denied": "工件访问被拒绝",
  "engineering-data.source-segments-query": "查看资料段",
  "engineering-data.monitoring-series-read": "查看监测序列",
  "engineering-data.monitoring-snapshot-query": "查看监测快照",
  "knowledge.read-assessment-basis-release-set.succeeded": "查看评估依据",
  "risk-identification.start-unit": "启动单元识别",
  "materials.revise-placement": "调整资料归属",
  "materials.request-parse": "请求解析资料",
  "projection.export.generated": "生成报告",
  "projection.export.requested": "申请导出报告",
  "warning-response.record-execution": "登记执行",
  "warning-response.record-feedback": "登记反馈",
  "warning-response.acknowledge": "确认预警",
  "warning-response.close-task": "关闭处置任务",
  "artifact.read-started": "开始读取工件",
  "artifact.read-succeeded": "已读取工件",
  "artifact.put": "保存工件",
  "agent-task.execution": "执行助手任务",
  "agent-task.heartbeat": "更新任务运行状态",
  "workflow.projection-query": "查询运行结果",
};
const activityLabel = (item: ReviewActivityView) =>
  (item.actionCode && actions[item.actionCode]) ||
  ACTIVITY_CODE_LABEL[item.activityCode] ||
  "查看活动";

const RESULT_TONE: Record<string, StatusTone> = {
  rejected: "failed",
  denied: "failed",
  superseded: "neutral",
  succeeded: "success",
  success: "success",
};

const RESULT_LABEL: Record<string, string> = {
  success: "成功",
  succeeded: "成功",
  rejected: "已拒绝",
  denied: "未获授权",
  superseded: "已被替代",
  failed: "失败",
};

const timeLabel = (value: string): string => formatLocalDateTimeV1(value);

const refValue = (ref: KindRef): string =>
  `${ref.kind} · ${ref.reference.entityId}@${ref.reference.versionId}`;

interface ActivityFeed {
  readonly subjectRef?: KindRef;
  /** 已取得的页按游标顺序保留：新活动到来不改动既有行的位置。 */
  readonly pages: readonly ReviewActivityPageView[];
  readonly nextCursor?: string | undefined;
}

/** 首屏活动页：每来源有界一页，游标续页由用户显式加载。 */
const useActivityFeed = (
  sourceType: string,
  subjectRef: KindRef | undefined | "invalid",
  asOfRecordedAt: string | undefined | "invalid",
  resultCode: string | undefined,
  invalidFilter: boolean,
): {
  readonly state: PageState<ActivityFeed> | { readonly kind: "idle" };
  readonly retry: () => void;
} =>
  usePageQuery<ActivityFeed>(
    async (projectId, signal) => {
      // 显式主题不合法：不发起任何读取，也不把范围悄悄放大成整个工程。
      if (invalidFilter || subjectRef === "invalid" || asOfRecordedAt === "invalid")
        throw clientError("NOT_FOUND");
      if (sourceType !== "全部" && SOURCE_TYPE_LABEL[sourceType] === undefined)
        throw clientError("NOT_FOUND");
      let subject = subjectRef;
      if (subject?.kind === "review-task") {
        const detail = await readApprovalDetail(projectId, subject.reference, signal);
        if (detail.kind !== "historical-review") throw clientError("NOT_FOUND");
        subject = detail.reviewTaskRef;
      }
      const page = await readReviewActivities(
        projectId,
        {
          ...(sourceType === "全部" ? {} : { sourceType }),
          ...(subject === undefined ? {} : { subjectRef: subject }),
          ...(asOfRecordedAt === undefined ? {} : { asOfRecordedAt }),
          ...(resultCode === undefined ? {} : { resultCode }),
        },
        signal,
      );
      return {
        pages: [page],
        ...(subject && { subjectRef: subject }),
        ...(page.nextCursor === undefined ? {} : { nextCursor: page.nextCursor }),
      };
    },
    [
      sourceType,
      asOfRecordedAt,
      resultCode,
      invalidFilter,
      subjectRef === undefined || subjectRef === "invalid"
        ? subjectRef
        : `${subjectRef.kind}@${subjectRef.reference.entityId}@${subjectRef.reference.versionId}`,
    ],
  );

const activityRows = (feed: ActivityFeed): readonly ReviewActivityView[] =>
  feed.pages.flatMap((page) => page.items);

function AuditInspectorPanel({ item }: { readonly item: ReviewActivityView | undefined }) {
  const projectPath = useProjectPath();

  if (item === undefined) {
    return (
      <Card title="条目核对面板">
        <p className="rv-muted">请选择左侧任意一条审计活动，查看三类时间、精确引用与安全原因码。</p>
      </Card>
    );
  }

  const riskSubject =
    item.subjectRef?.kind === "standardized-risk-record" ? item.subjectRef : undefined;
  const tracePath =
    riskSubject === undefined
      ? undefined
      : projectPath(
          `${objectPath(pages.F5.path, riskSubject.reference.entityId)}?version=${encodeURIComponent(riskSubject.reference.versionId)}`,
        );

  const refEntries: readonly { readonly label: string; readonly ref: KindRef }[] = [
    ...(item.subjectRef === undefined ? [] : [{ label: "关联主体", ref: item.subjectRef }]),
    ...(item.targetRef === undefined ? [] : [{ label: "目标对象", ref: item.targetRef }]),
    ...(item.reviewTaskRef === undefined ? [] : [{ label: "复核任务", ref: item.reviewTaskRef }]),
    ...(item.reviewDecisionRef === undefined
      ? []
      : [{ label: "复核决定", ref: item.reviewDecisionRef }]),
    ...(item.waitingRunRef === undefined ? [] : [{ label: "等待运行", ref: item.waitingRunRef }]),
  ];

  return (
    <Card title="条目核对面板">
      <div className="rf-audit-inspector" data-audit-inspector="true">
        <div className="rf-audit-inspector-tags">
          <StatusTag tone="neutral">
            {SOURCE_TYPE_LABEL[item.sourceType] ?? item.sourceType}
          </StatusTag>
          {item.resultCode !== undefined && (
            <StatusTag tone={RESULT_TONE[item.resultCode] ?? "neutral"}>
              {RESULT_LABEL[item.resultCode] ?? item.resultCode}
            </StatusTag>
          )}
        </div>

        <h3 className="rf-audit-inspector-title">{activityLabel(item)}</h3>

        <div>
          <h4 className="rf-audit-section-title">三类审计时间</h4>
          <dl className="rf-audit-kv-grid">
            <div className="rf-audit-kv-row">
              <dt>发生时间</dt>
              <dd className="mono">{timeLabel(item.occurredAt)}</dd>
            </div>
            <div className="rf-audit-kv-row">
              <dt>记录时间</dt>
              <dd className="mono">{timeLabel(item.recordedAt)}</dd>
            </div>
            <div className="rf-audit-kv-row">
              <dt>写入时间</dt>
              <dd className="mono">{timeLabel(item.persistedAt)}</dd>
            </div>
          </dl>
        </div>

        <div>
          <h4 className="rf-audit-section-title">安全核对字段</h4>
          <dl className="rf-audit-kv-grid">
            <div className="rf-audit-kv-row">
              <dt>操作账号标识</dt>
              <dd className="mono">{item.actorRef ?? "未登记"}</dd>
            </div>
            <div className="rf-audit-kv-row">
              <dt>活动码</dt>
              <dd className="mono">{item.activityCode}</dd>
            </div>
            {item.actionCode !== undefined && (
              <div className="rf-audit-kv-row">
                <dt>动作码</dt>
                <dd className="mono">{item.actionCode}</dd>
              </div>
            )}
            {item.assistant && (
              <>
                <div className="rf-audit-kv-row">
                  <dt>执行方式</dt>
                  <dd>工程助手</dd>
                </div>
                <div className="rf-audit-kv-row">
                  <dt>会话</dt>
                  <dd className="mono">{item.assistant.sessionId}</dd>
                </div>
                <div className="rf-audit-kv-row">
                  <dt>轮次</dt>
                  <dd className="mono">{item.assistant.turnId}</dd>
                </div>
              </>
            )}
            {item.commandId !== undefined && (
              <div className="rf-audit-kv-row">
                <dt>命令编号</dt>
                <dd className="mono">{item.commandId}</dd>
              </div>
            )}
            {item.reasonCode !== undefined && (
              <div className="rf-audit-kv-row">
                <dt>安全原因码</dt>
                <dd className="mono">{item.reasonCode}</dd>
              </div>
            )}
          </dl>
        </div>

        <div>
          <h4 className="rf-audit-section-title">已登记精确引用</h4>
          {refEntries.length === 0 ? (
            <p className="rv-muted">该条活动未附带精确对象引用。</p>
          ) : (
            <dl className="rf-audit-kv-grid">
              {refEntries.map((entry) => (
                <div key={entry.label} className="rf-audit-kv-row">
                  <dt>{entry.label}</dt>
                  <dd className="mono">{refValue(entry.ref)}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>

        {tracePath !== undefined && (
          <div>
            <Link className="rf-audit-jump" to={tracePath} data-audit-jump-trace="true">
              前往 F5 打开该风险主体全链路追溯 →
            </Link>
          </div>
        )}

        <TechnicalDetails
          items={[
            { label: "活动编号", value: item.activityId },
            { label: "原始发生时间", value: item.occurredAt },
            { label: "原始记录时间", value: item.recordedAt },
            { label: "原始写入时间", value: item.persistedAt },
            ...(item.resultCode === undefined
              ? []
              : [{ label: "原始结果码", value: item.resultCode }]),
          ]}
        />
      </div>
    </Card>
  );
}

/**
 * 版本与操作审计：活动流是一组独立的有界查询（每页一个游标、每页有界），
 * 与追溯链、关联图各自的既有查询互不合并；证据只呈现定位码，不导出审计载荷正文。
 */
export default function AuditLogPage() {
  const { selector } = useEngineering();
  const [searchParams] = useSearchParams();
  return <AuditLogContent key={JSON.stringify([selector, searchParams.toString()])} />;
}

function AuditLogContent() {
  const { metadata } = useSession();
  const { selector } = useEngineering();
  const [searchParams, setSearchParams] = useSearchParams();
  // 精确主题三键成套才定位：缺项、重复或空值由页面拒绝，不回落整个工程的活动。
  const subjectRef = readReferenceTriple(searchParams, [
    "subjectKind",
    "subjectId",
    "subjectVersion",
  ]);
  const sourceType =
    searchParams.get("sourceType") ?? (subjectRef === undefined ? "operations" : "全部");
  const sourceTypes = searchParams.getAll("sourceType");
  const resultCodes = searchParams.getAll("resultCode");
  const resultCode = resultCodes[0];
  const invalidFilter = sourceTypes.length > 1 || resultCodes.length > 1 || resultCode === "";
  const times = searchParams.getAll("asOfRecordedAt");
  const asOfRecordedAt =
    times.length === 0
      ? undefined
      : times.length === 1 && IsoDateTimeSchema.safeParse(times[0]).success
        ? times[0]
        : "invalid";
  const [appended, setAppended] = useState<ActivityFeed | null>(null);
  const [selectedId, setSelectedId] = useState<string | undefined>(undefined);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreFailure, setMoreFailure] = useState<string | null>(null);
  /** 续页请求序号：工程切换后的迟到响应不再落到新上下文（design D-08）。 */
  const loadSequence = useRef(0);
  const loadController = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      loadSequence.current += 1;
      loadController.current?.abort();
    },
    [],
  );

  const { state, retry } = useActivityFeed(
    sourceType,
    subjectRef,
    asOfRecordedAt,
    resultCode,
    invalidFilter,
  );
  const firstCursor = state.kind === "ready" ? state.value.nextCursor : undefined;
  const cursor = appended === null ? firstCursor : appended.nextCursor;

  /** 刷新只重取首屏：已追加的续页随首屏一起作废，避免新旧页混排。 */
  const refresh = () => {
    loadSequence.current += 1;
    loadController.current?.abort();
    setLoadingMore(false);
    setAppended(null);
    setMoreFailure(null);
    setSelectedId(undefined);
    retry();
  };

  /** 续页只追加，不重取首页：新活动到达时既有行位置不变。 */
  const loadMore = async () => {
    const projectId = selector.projectId;
    if (projectId === null || cursor === undefined || state.kind !== "ready") return;
    const asOf = state.value.pages[0]?.asOfRecordedAt;
    const sequence = loadSequence.current + 1;
    loadSequence.current = sequence;
    loadController.current?.abort();
    const controller = new AbortController();
    loadController.current = controller;
    setLoadingMore(true);
    setMoreFailure(null);
    try {
      const page = await readReviewActivities(
        projectId,
        {
          ...(sourceType === "全部" ? {} : { sourceType }),
          ...(state.value.subjectRef && { subjectRef: state.value.subjectRef }),
          // 续页沿用首屏记录截至 本次翻页的历史不因后续新增活动而改变。
          ...(asOf === undefined ? {} : { asOfRecordedAt: asOf }),
          ...(resultCode === undefined ? {} : { resultCode }),
          cursor,
        },
        controller.signal,
      );
      // 迟到的续页不追加到已切换的工程或筛选上。
      if (loadSequence.current !== sequence) return;
      setAppended((prev) => ({
        pages: [...(prev === null ? [] : prev.pages), page],
        ...(page.nextCursor === undefined ? {} : { nextCursor: page.nextCursor }),
      }));
    } catch (error) {
      if (loadSequence.current !== sequence) return;
      setMoreFailure(error instanceof Error ? error.message : "TERMINAL_FAILURE");
    } finally {
      if (loadSequence.current === sequence) setLoadingMore(false);
    }
  };

  const firstPageAsOf = state.kind === "ready" ? state.value.pages[0]?.asOfRecordedAt : undefined;
  const mergedRows =
    state.kind === "ready"
      ? activityRows({
          pages: appended === null ? state.value.pages : [...state.value.pages, ...appended.pages],
          ...(cursor === undefined ? {} : { nextCursor: cursor }),
        })
      : [];

  return (
    <div className="page rf-audit-page">
      <header className="page-header">
        <div>
          <h1 className="page-title">版本与操作审计</h1>
          <p className="page-subtitle">按时间查看业务操作、复核和安全授权记录。</p>
        </div>
        <button type="button" className="rv-btn" onClick={refresh}>
          刷新首屏并更新读时点
        </button>
      </header>

      <GovernanceGroupNav groupId="governance-audit" />

      <div className="rf-audit-clock-bar" data-audit-clock-bar="true">
        <div className="rf-audit-clock-main">
          <span>
            <strong>固定读时点：</strong>
            <span className="mono">
              {firstPageAsOf === undefined ? "待首屏确定" : timeLabel(firstPageAsOf)}
            </span>
          </span>
          {subjectRef !== undefined && subjectRef !== "invalid" && (
            <span className="rf-audit-subject-chip">
              已限定到所选对象
              <button
                type="button"
                className="rf-audit-subject-clear"
                aria-label="清除主体筛选"
                onClick={() => {
                  const next = new URLSearchParams(searchParams);
                  next.delete("subjectKind");
                  next.delete("subjectId");
                  next.delete("subjectVersion");
                  setSearchParams(next);
                }}
              >
                ×
              </button>
            </span>
          )}
        </div>
        <StatusTag tone="neutral">已加载 {mergedRows.length} 条</StatusTag>
      </div>

      <Card title="筛选条件">
        <div className="rf-audit-filter-stack">
          <div className="rf-audit-filter-row">
            <div className="rf-audit-filter-group" role="group" aria-label="按活动来源筛选">
              <span className="rf-audit-filter-label">活动来源</span>
              {["全部", ...Object.keys(SOURCE_TYPE_LABEL)].map((value) => (
                <button
                  key={value}
                  type="button"
                  className={`rv-chip${sourceType === value ? " rv-chip-active" : ""}`}
                  aria-pressed={sourceType === value}
                  onClick={() => {
                    const next = new URLSearchParams(searchParams);
                    next.set("sourceType", value);
                    setSearchParams(next);
                  }}
                >
                  {value === "全部" ? value : SOURCE_TYPE_LABEL[value]}
                </button>
              ))}
            </div>

            <form
              className="rf-audit-cutoff-form"
              onSubmit={(event) => {
                event.preventDefault();
                const value = String(new FormData(event.currentTarget).get("asOfRecordedAt") ?? "");
                const next = new URLSearchParams(searchParams);
                if (value === "") next.delete("asOfRecordedAt");
                else next.set("asOfRecordedAt", value);
                setSearchParams(next);
              }}
            >
              <label>
                <span>记录时间不晚于</span>
                <input
                  name="asOfRecordedAt"
                  defaultValue={times[0] ?? ""}
                  placeholder="2026-10-22T00:00:00.000Z"
                />
              </label>
              <button type="submit" className="rv-btn">
                应用截止时间
              </button>
            </form>
          </div>

          <div className="rf-audit-filter-row">
            <div
              className="rf-audit-filter-group"
              role="group"
              aria-label="按执行结果筛选"
              data-audit-result-filters="true"
            >
              <span className="rf-audit-filter-label">执行结果</span>
              {RESULT_FILTER_OPTIONS.map((option) => {
                const active = (resultCode ?? "") === option.value;
                return (
                  <button
                    key={option.value || "all"}
                    type="button"
                    className={`rv-chip${active ? " rv-chip-active" : ""}`}
                    data-audit-result-value={option.value}
                    aria-pressed={active}
                    onClick={() => {
                      const next = new URLSearchParams(searchParams);
                      if (!option.value) next.delete("resultCode");
                      else next.set("resultCode", option.value);
                      setSearchParams(next);
                    }}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
            <div className="rv-chip-note">
              {subjectRef === undefined
                ? "当前筛选适用于本工程。"
                : subjectRef === "invalid"
                  ? "所选查看对象信息不完整，请返回重新选择。"
                  : "当前只显示所选对象的活动。"}
            </div>
          </div>
        </div>
      </Card>

      <PageStateView
        state={state}
        title="活动记录"
        emptyMessage="当前筛选下没有活动记录"
        forbiddenHint="当前账号无权查看审计活动"
        onRetry={refresh}
      >
        {(feed) => {
          const merged: ActivityFeed = {
            pages: appended === null ? feed.pages : [...feed.pages, ...appended.pages],
            ...(cursor === undefined ? {} : { nextCursor: cursor }),
          };
          const rows = activityRows(merged);
          const selected = rows.find((item) => item.activityId === selectedId) ?? rows[0];
          return (
            <div className="rf-audit-layout">
              <Card title="活动记录" extra={<span>已显示 {rows.length} 条</span>}>
                {rows.length === 0 ? (
                  <div className="rv-muted">当前筛选下没有活动记录。</div>
                ) : (
                  <div className="rf-audit-table-wrap">
                    <table className="rf-audit-table">
                      <thead>
                        <tr>
                          <th style={{ width: 152 }}>发生时间</th>
                          <th>活动与主体</th>
                          <th style={{ width: 92 }}>来源</th>
                          <th style={{ width: 120 }}>操作账号</th>
                          <th style={{ width: 92 }}>结果</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((row) => {
                          const isSelected = selected?.activityId === row.activityId;
                          return (
                            <tr
                              key={row.activityId}
                              className={`rf-audit-row${isSelected ? " is-selected" : ""}`}
                              data-audit-row={row.activityId}
                            >
                              <td className="mono">{timeLabel(row.occurredAt)}</td>
                              <td>
                                <button
                                  type="button"
                                  className="rf-audit-row-btn"
                                  onClick={() => setSelectedId(row.activityId)}
                                >
                                  {activityLabel(row)}
                                </button>
                                {row.assistant && (
                                  <span className="rf-audit-row-sub">工程助手执行</span>
                                )}
                              </td>
                              <td>
                                <StatusTag tone="neutral">
                                  {SOURCE_TYPE_LABEL[row.sourceType] ?? row.sourceType}
                                </StatusTag>
                              </td>
                              <td className="mono">
                                {row.actorRef === undefined ? (
                                  <span className="rv-muted">未登记</span>
                                ) : row.actorRef === metadata?.accountRef.entityId ? (
                                  "本人"
                                ) : (
                                  row.actorRef
                                )}
                              </td>
                              <td>
                                {row.resultCode === undefined ? (
                                  <span className="rv-muted">—</span>
                                ) : (
                                  <StatusTag tone={RESULT_TONE[row.resultCode] ?? "neutral"}>
                                    {RESULT_LABEL[row.resultCode] ?? "已登记结果"}
                                  </StatusTag>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                {moreFailure !== null && (
                  <p className="rv-fail">更早的活动读取失败，可重试加载。</p>
                )}

                <div className="rf-audit-footer">
                  <span className="rv-muted">
                    审计条目按发生时间倒序且不可修改；证据仅保留定位码与安全原因码。
                  </span>
                  {merged.nextCursor === undefined ? (
                    <span className="rv-muted">已显示全部活动。</span>
                  ) : (
                    <button
                      type="button"
                      className="rv-btn rv-btn--primary"
                      onClick={() => void loadMore()}
                      disabled={loadingMore}
                    >
                      {loadingMore ? "加载中…" : "加载更早一页"}
                    </button>
                  )}
                </div>
              </Card>

              <AuditInspectorPanel item={selected} />
            </div>
          );
        }}
      </PageStateView>
    </div>
  );
}
