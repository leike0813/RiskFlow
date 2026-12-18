import { TechnicalDetails } from "../components/TechnicalDetails";
import type { EvaluationUnitRefV1 } from "@riskflow/contracts/ports";
/**
 * 风险主线面板（design D-02、D-03、D-04）。
 *
 * 面板按处置任务自带的精确风险输入引用分别读取三段事实：同风险的处置任务、
 * 同风险已登记预警、该风险输入最新一条已登记评估记录。三段各自呈现、各自失败，
 * 任一段失败只收口自身，其余正文照常可用。
 *
 * 最新风险等级只取评估记录已冻结的矩阵落点，页面不重算 P/C、不按当前矩阵解释
 * 历史记录；措施状态只取任务自身的登记状态。两段计数各自沿用服务端口径，
 * 标为页内口径，不跨来源相加。
 */
import { useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { PageStateView } from "../components/PageStateView";
import { RiskBadge } from "../components/RiskBadge";
import { StatusTag } from "../components/StatusTag";
import { usePageQuery, useProjectPath } from "../api/engineering";
import {
  readAssessmentRecordCatalog,
  readWarningCatalog,
  readWarningTaskCatalog,
  type KindRef,
  type RecordCatalogView,
  type WarningCatalogView,
  type WarningTaskCatalogView,
} from "../api/operations";
import {
  RESPONSE_LATEST_RISK_LEVEL_LABEL,
  RESPONSE_MEASURE_STATUS_FIELD_LABEL,
  RESPONSE_RELATION_KINDS,
  RESPONSE_RELATION_RECORD_KINDS,
  buildResponseWorkspacePath,
  responseLatestRiskLevel,
  responseMeasureStatusLabel,
} from "./responseShared";
import "./assessment-response.css";

/** 任务承载页签：处置任务工作区的预警页签是规范承载入口。 */
const TASK_TAB = RESPONSE_RELATION_KINDS[0];

/**
 * 面板内的有界续页：只按服务端给出的游标换页，只替换当前页、不跨页拼接，
 * 也不自动读尽目录。
 */
export function MainlinePaging({
  block,
  cursor,
  nextCursor,
  onFirst,
  onNext,
}: {
  readonly block: "tasks" | "warnings";
  readonly cursor: string | undefined;
  readonly nextCursor: string | undefined;
  readonly onFirst: () => void;
  readonly onNext: (cursor: string) => void;
}): ReactNode {
  return (
    <div className="ar-next-page" data-response-mainline-paging={block}>
      <button type="button" className="ar-chip" disabled={cursor === undefined} onClick={onFirst}>
        返回首屏
      </button>
      <button
        type="button"
        className="ar-chip"
        disabled={nextCursor === undefined}
        onClick={() => {
          if (nextCursor === undefined) return;
          onNext(nextCursor);
        }}
      >
        下一页
      </button>
    </div>
  );
}

/**
 * 风险主线面板。
 *
 * props 固定为风险输入精确引用、当前任务精确引用与可选的空间范围名称；
 * 数据来源固定为既有处置与评估读面，不发起任何写命令。
 */
export default function ResponseRiskMainlineSection({
  riskInput,
  unit,
  taskRef,
  spaceName,
}: {
  readonly unit?: EvaluationUnitRefV1 | undefined;
  readonly riskInput: KindRef;
  readonly taskRef: KindRef;
  readonly spaceName?: string;
}): ReactNode {
  const projectPath = useProjectPath();
  const [params] = useSearchParams();
  const base = params.get("allScopes") === "1" ? new URLSearchParams("allScopes=1") : undefined;
  const riskScope = [
    unit,
    riskInput.kind,
    riskInput.reference.entityId,
    riskInput.reference.versionId,
  ] as const;
  const mainlineKey = JSON.stringify(riskScope);

  // 换风险主线即回到首屏：游标只对当前风险输入有效。
  const [taskPaging, setTaskPaging] = useState<{ key: string; cursor?: string }>();
  const [warningPaging, setWarningPaging] = useState<{ key: string; cursor?: string }>();
  const taskCursor = taskPaging?.key === mainlineKey ? taskPaging.cursor : undefined;
  const warningCursor = warningPaging?.key === mainlineKey ? warningPaging.cursor : undefined;

  const tasks = usePageQuery<WarningTaskCatalogView>(
    (projectId, signal) =>
      readWarningTaskCatalog(
        projectId,
        { unit, riskInput, ...(taskCursor === undefined ? {} : { cursor: taskCursor }) },
        signal,
      ),
    [...riskScope, taskCursor],
  );
  const warnings = usePageQuery<WarningCatalogView>(
    (projectId, signal) =>
      readWarningCatalog(
        projectId,
        { unit, riskInput, ...(warningCursor === undefined ? {} : { cursor: warningCursor }) },
        signal,
      ),
    [...riskScope, warningCursor],
  );
  const records = usePageQuery<RecordCatalogView>(
    (projectId, signal) => readAssessmentRecordCatalog(projectId, { unit, riskInput }, signal),
    riskScope,
  );

  const taskPath = (ref: KindRef): string =>
    projectPath(
      buildResponseWorkspacePath({
        ...(base ? { base } : {}),
        taskId: ref.reference.entityId,
        version: ref.reference.versionId,
        tab: TASK_TAB,
      }),
    );

  return (
    <section
      className="ar-card"
      data-response-mainline-section="true"
      data-response-mainline-kind={riskInput.kind}
      data-response-mainline-risk={riskInput.reference.entityId}
      data-response-mainline-version={riskInput.reference.versionId}
    >
      <h3 className="ar-card-title">该风险主线的登记事实</h3>
      <div className="ar-card-body">
        <div className="rf-diff-pair">
          <div className="rf-diff-box" data-response-mainline-block="tasks">
            <h4 className="ar-card-title">
              同风险处置任务（{RESPONSE_MEASURE_STATUS_FIELD_LABEL}）
            </h4>
            <PageStateView
              state={tasks.state}
              title="同风险处置任务"
              emptyMessage="该风险输入下暂无已登记处置任务"
              onRetry={tasks.retry}
            >
              {(page) => (
                <>
                  <p className="ar-note" data-response-mainline-page-count="true">
                    本页 {page.items.length} 条
                  </p>
                  {page.items.length === 0 ? (
                    <p className="ar-note">该风险输入下暂无已登记处置任务。</p>
                  ) : (
                    <ul className="ar-ref-list">
                      {page.items.map((item) => (
                        <li
                          key={`${item.taskRef.kind}-${item.taskRef.reference.entityId}-${item.taskRef.reference.versionId}`}
                          data-response-mainline-task="true"
                          data-response-mainline-task-ref={item.taskRef.reference.entityId}
                          data-response-mainline-task-version={item.taskRef.reference.versionId}
                          data-response-mainline-task-status={item.status}
                        >
                          <Link className="mono" to={taskPath(item.taskRef)}>
                            {item.riskEventSummary ?? "处置任务"}
                          </Link>{" "}
                          <span data-response-mainline-task-measure="true">
                            <StatusTag tone={item.status === "open" ? "review" : "success"}>
                              {responseMeasureStatusLabel(item.status)}
                            </StatusTag>
                          </span>{" "}
                          <span className="mono" data-response-mainline-task-warning-count="true">
                            {item.warningCount} 条预警
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <MainlinePaging
                    block="tasks"
                    cursor={taskCursor}
                    nextCursor={page.nextCursor}
                    onFirst={() => setTaskPaging({ key: mainlineKey })}
                    onNext={(next) => setTaskPaging({ key: mainlineKey, cursor: next })}
                  />
                </>
              )}
            </PageStateView>
          </div>

          <div className="rf-diff-box" data-response-mainline-block="level">
            <h4 className="ar-card-title">{RESPONSE_LATEST_RISK_LEVEL_LABEL}</h4>
            <PageStateView
              state={records.state}
              title="最新风险等级"
              emptyMessage="该风险输入暂无已登记评估结论"
              onRetry={records.retry}
            >
              {(page) => {
                const level = responseLatestRiskLevel(page.items);
                if (level === undefined)
                  return (
                    <p className="ar-note" data-response-mainline-level-state="absent">
                      该风险输入暂无已登记评估结论。
                    </p>
                  );
                return (
                  <span
                    data-response-mainline-level-state="present"
                    data-response-mainline-level-id={level.levelId}
                    data-response-mainline-level-ordinal={level.ordinal}
                  >
                    <RiskBadge
                      levelId={level.levelId}
                      ordinal={level.ordinal}
                      displayName={`第 ${level.ordinal} 级`}
                    />
                  </span>
                );
              }}
            </PageStateView>
            <p className="ar-note">
              取该风险输入最新已登记评估记录的冻结矩阵落点，与上方措施状态相互独立。
            </p>
          </div>
        </div>

        <div className="rf-diff-box" data-response-mainline-block="warnings">
          <h4 className="ar-card-title">同风险已登记预警</h4>
          <PageStateView
            state={warnings.state}
            title="同风险已登记预警"
            emptyMessage="该风险输入下暂无已登记预警"
            onRetry={warnings.retry}
          >
            {(page) => (
              <>
                <p className="ar-note" data-response-mainline-page-count="true">
                  本页 {page.items.length} 条
                </p>
                {page.items.length === 0 ? (
                  <p className="ar-note">该风险输入下暂无已登记预警。</p>
                ) : (
                  <ul className="ar-ref-list">
                    {page.items.map((item) => (
                      <li
                        key={`${item.warningRecordRef.kind}-${item.warningRecordRef.reference.entityId}-${item.warningRecordRef.reference.versionId}`}
                        data-response-mainline-warning="true"
                        data-response-mainline-warning-ref={
                          item.warningRecordRef.reference.entityId
                        }
                        data-response-mainline-warning-version={
                          item.warningRecordRef.reference.versionId
                        }
                      >
                        <Link
                          className="mono"
                          to={projectPath(
                            buildResponseWorkspacePath({
                              ...(base ? { base } : {}),
                              taskId: item.taskRef.reference.entityId,
                              version: item.taskRef.reference.versionId,
                              tab: TASK_TAB,
                              record: {
                                recordKind: RESPONSE_RELATION_RECORD_KINDS.warning,
                                recordId: item.warningRecordRef.reference.entityId,
                                recordVersion: item.warningRecordRef.reference.versionId,
                              },
                            }),
                          )}
                        >
                          {item.riskLevelOrdinal === undefined
                            ? "查看预警"
                            : `第 ${item.riskLevelOrdinal} 级`}
                        </Link>{" "}
                        <span data-response-mainline-warning-trigger="true">
                          {item.triggerType}
                        </span>{" "}
                        <span data-response-mainline-warning-acknowledged="true">
                          <StatusTag tone={item.acknowledged ? "success" : "review"}>
                            {item.acknowledged ? "已确认" : "未确认"}
                          </StatusTag>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <MainlinePaging
                  block="warnings"
                  cursor={warningCursor}
                  nextCursor={page.nextCursor}
                  onFirst={() => setWarningPaging({ key: mainlineKey })}
                  onNext={(next) => setWarningPaging({ key: mainlineKey, cursor: next })}
                />
              </>
            )}
          </PageStateView>
        </div>

        {spaceName && <p className="ar-note">{spaceName}</p>}
        <TechnicalDetails
          items={[
            {
              label: "当前处置任务",
              value: `${taskRef.reference.entityId} · ${taskRef.reference.versionId}`,
            },
          ]}
        />
      </div>
    </section>
  );
}
