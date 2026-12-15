/**
 * 总览的历史运行承载（design D-10）。
 *
 * 识别运行与评估/处置链运行两组各自查询、各自游标续页，保留原精确引用与 C31 投影口径；
 * 两组互不阻塞，也不以仪表盘摘要成功为前提。
 */
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { ProjectRevisionRefV1Schema, type ProjectRevisionRefV1 } from "@riskflow/contracts/ports";

import { Card } from "../components/Card";
import { DataTable, type DataTableColumn } from "../components/DataTable";
import { PageStateView } from "../components/PageStateView";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { formatLocalDateTimeV1 } from "../components/HistoryBatchList";
import { useCurrentUnit, useEngineering, usePageQuery, useProjectPath } from "../api/engineering";
import {
  listIdentificationRuns,
  readRiskOverviewRunPage,
  type IdentificationRunListItemView,
  type IdentificationRunListPageView,
  type QueryResultRefView,
  type RiskOverviewRunPageView,
  type RunSummaryItemView,
} from "../api/operations";
import { NextPageButton, tableRow } from "./assessmentResponseShared";
import { RunStatusTag, STAGE_LABEL } from "./identificationShared";

/** 识别运行表：行可跳识别运行详情；触发原因仅在服务端返回登记事实时呈现。 */
function IdentificationRunsSection() {
  const projectPath = useProjectPath();
  const { selector } = useEngineering();
  const [paged, setPaged] = useState<{ readonly key: string; readonly cursor?: string }>();
  const key = `${selector.projectId ?? ""}|${selector.revisionId ?? ""}`;
  const cursor = paged?.key === key ? paged.cursor : undefined;

  const { state, retry } = usePageQuery<IdentificationRunListPageView>(
    (projectId, signal) =>
      listIdentificationRuns(projectId, cursor === undefined ? {} : { cursor }, signal),
    [cursor],
  );

  const columns: DataTableColumn[] = [
    {
      key: "task",
      title: "识别运行",
      width: 230,
      render: (row) => {
        const item = tableRow<IdentificationRunListItemView>(row);
        return (
          <div>
            <Link
              to={projectPath(
                `/identification/runs/${encodeURIComponent(item.runRef.reference.entityId)}`,
              )}
            >
              识别运行
            </Link>
            <div className="rr-dim">{formatLocalDateTimeV1(item.startedAt)}</div>
          </div>
        );
      },
    },
    {
      key: "status",
      title: "状态",
      width: 110,
      render: (row) => (
        <RunStatusTag status={tableRow<IdentificationRunListItemView>(row).status} />
      ),
    },
    {
      key: "stage",
      title: "阶段",
      width: 190,
      render: (row) => {
        const { stage } = tableRow<IdentificationRunListItemView>(row);
        return <span>{STAGE_LABEL[stage] ?? "阶段名称未登记"}</span>;
      },
    },
    {
      key: "startedBy",
      title: "启动者",
      width: 130,
      render: (row) => (
        <div>
          <span>已登记账号</span>
          <TechnicalDetails
            items={[
              { label: "启动者", value: tableRow<IdentificationRunListItemView>(row).startedBy },
            ]}
          />
        </div>
      ),
    },
    {
      key: "triggerReason",
      title: "触发原因",
      render: (row) => {
        const { triggerReason } = tableRow<IdentificationRunListItemView>(row);
        return triggerReason === undefined ? (
          <span className="rr-dim">—</span>
        ) : (
          <span>{triggerReason}</span>
        );
      },
    },
  ];

  return (
    <PageStateView
      state={state}
      title="识别运行"
      emptyMessage="当前工程暂无识别运行"
      forbiddenHint="当前角色不具备识别运行的读取权限"
      onRetry={retry}
    >
      {(page) => (
        <Card title="识别运行">
          {page.items.length === 0 ? (
            <div className="rr-dim">当前工程暂无识别运行</div>
          ) : (
            <>
              <DataTable columns={columns} rows={page.items.map((item) => ({ ...item }))} />
              <TechnicalDetails
                items={page.items.flatMap((item, index) => [
                  {
                    label: `识别运行 ${index + 1}`,
                    value: `${item.runRef.reference.entityId} · ${item.runRef.reference.versionId}`,
                  },
                  { label: `阶段代码 ${index + 1}`, value: item.stage },
                  { label: `启动时间 ${index + 1}`, value: item.startedAt },
                ])}
              />
            </>
          )}
          <NextPageButton
            nextCursor={page.nextCursor}
            label="继续读取识别运行"
            onContinue={(next) => setPaged({ key, cursor: next })}
          />
        </Card>
      )}
    </PageStateView>
  );
}

type ChainRunsResult =
  | { readonly kind: "no-revision" }
  | { readonly kind: "page"; readonly page: RiskOverviewRunPageView };

export type RunRevisionChoiceV1 =
  | { readonly kind: "current" }
  | { readonly kind: "revision"; readonly ref: ProjectRevisionRefV1 }
  | { readonly kind: "unlocatable" };

/**
 * URL 历史修订优先：完整 `<projectId>@<versionId>` 必须与所选工程一致；裸
 * `<versionId>` 按既有 project-revision 实体等于工程标识的身份规则解释。
 * 空值、多段、矛盾或属于别的工程的值一律不可定位，不回落当前修订。
 * 完全未给修订时才由调用方消费已有工程上下文的当前修订。
 */
export const resolveRunRevisionV1 = (
  rawRevisions: readonly string[],
  projectId: string | null,
): RunRevisionChoiceV1 => {
  if (rawRevisions.length === 0) return { kind: "current" };
  if (projectId === null) return { kind: "unlocatable" };
  const unique = [...new Set(rawRevisions)];
  if (unique.length !== 1) return { kind: "unlocatable" };
  const parts = unique[0]!.split("@");
  let versionId: string;
  if (parts.length === 1) {
    versionId = parts[0]!;
  } else if (parts.length === 2) {
    if (parts[0] !== projectId) return { kind: "unlocatable" };
    versionId = parts[1]!;
  } else {
    return { kind: "unlocatable" };
  }
  if (versionId.trim() === "") return { kind: "unlocatable" };
  const parsed = ProjectRevisionRefV1Schema.safeParse({
    kind: "project-revision",
    reference: { entityId: projectId, versionId },
  });
  return parsed.success ? { kind: "revision", ref: parsed.data } : { kind: "unlocatable" };
};

type ChainBlockedV1 = "unlocatable" | "context-loading" | "context-error" | null;

/** 评估/处置链运行表：原 C31 投影 run-summary 条目；条目不含启动时间/操作者，不编造。 */
function ChainRunsSection({
  revision,
  blocked,
  onRetryContext,
}: {
  revision: ProjectRevisionRefV1 | null;
  blocked: ChainBlockedV1;
  onRetryContext: () => void;
}) {
  const projectPath = useProjectPath();
  const unit = useCurrentUnit();
  const revisionKey =
    revision === null
      ? null
      : JSON.stringify([revision.reference, unit?.businessSpatialScopeRef.reference]);
  // 投影查询身份与游标绑定精确修订：工程/修订一变即作废，不拿旧投影读新修订。
  const [paged, setPaged] = useState<{
    readonly key: string;
    readonly cursor?: string;
    readonly queryRef?: QueryResultRefView;
  }>();
  const bound =
    revisionKey !== null && paged?.key === revisionKey
      ? paged
      : revisionKey === null
        ? undefined
        : { key: revisionKey };

  const { state, retry } = usePageQuery<ChainRunsResult>(
    async (projectId, signal) => {
      if (revision === null) return { kind: "no-revision" };
      return {
        kind: "page",
        page: await readRiskOverviewRunPage(
          projectId,
          revision,
          {
            unit,
            ...(bound?.queryRef === undefined ? {} : { queryResultRef: bound.queryRef }),
            ...(bound?.cursor === undefined ? {} : { cursor: bound.cursor }),
          },
          signal,
        ),
      };
    },
    [revisionKey, bound?.queryRef, bound?.cursor],
  );

  if (
    state.kind === "ready" &&
    state.value.kind === "page" &&
    bound?.queryRef === undefined &&
    revisionKey !== null
  ) {
    // 首页登记查询身份后固定该投影，续页与原页共用同一 queryResultRef。
    setPaged({
      key: revisionKey,
      ...(bound?.cursor === undefined ? {} : { cursor: bound.cursor }),
      queryRef: state.value.page.queryResultRef,
    });
  }

  if (blocked === "unlocatable") {
    return (
      <Card title="评估与处置链运行">
        <div className="rr-dim">地址中的工程版本无法定位，请返回总览后重新进入。</div>
      </Card>
    );
  }
  if (blocked === "context-loading") {
    return (
      <Card title="评估与处置链运行">
        <div className="rr-dim">工程修订读取中…</div>
      </Card>
    );
  }
  if (blocked === "context-error") {
    return (
      <Card title="评估与处置链运行">
        <div className="rr-dim">
          工程修订当前不可用，链运行摘要暂不能定位。
          <button type="button" className="ar-chip" onClick={onRetryContext}>
            重试
          </button>
        </div>
      </Card>
    );
  }

  const columns: DataTableColumn[] = [
    {
      key: "task",
      title: "链运行",
      width: 260,
      render: (row) => {
        const { entityId, versionId } = tableRow<RunSummaryItemView>(row).workflowRunRef.reference;
        return (
          <div>
            <Link
              to={projectPath(
                `/assessment/runs/${encodeURIComponent(entityId)}?version=${encodeURIComponent(versionId)}`,
              )}
            >
              评估与处置链运行
            </Link>
            <div className="rr-dim">
              {tableRow<RunSummaryItemView>(row).parentRunRef ? "子运行" : "主运行"}
            </div>
          </div>
        );
      },
    },
    {
      key: "status",
      title: "状态",
      width: 110,
      render: (row) => <RunStatusTag status={tableRow<RunSummaryItemView>(row).status} />,
    },
  ];

  return (
    <PageStateView
      state={state}
      title="评估与处置链运行"
      emptyMessage="当前工程修订暂无链运行记录"
      forbiddenHint="暂无可证明的链运行摘要，或当前角色不具备读取权限"
      onRetry={retry}
    >
      {(result) => (
        <Card title={unit ? "评估与处置链运行（当前区段全部工序）" : "评估与处置链运行"}>
          {result.kind === "no-revision" ? (
            <div className="rr-dim">工程修订尚未就绪，链运行摘要暂不可用</div>
          ) : result.page.items.length === 0 ? (
            <div className="rr-dim">当前范围暂无链运行记录</div>
          ) : (
            <>
              <DataTable columns={columns} rows={result.page.items.map((item) => ({ ...item }))} />
              <TechnicalDetails
                items={result.page.items.flatMap((item, index) => [
                  {
                    label: `链运行 ${index + 1}`,
                    value: `${item.workflowRunRef.reference.entityId} · ${item.workflowRunRef.reference.versionId}`,
                  },
                  {
                    label: `入口身份 ${index + 1}`,
                    value: `${item.entryIdentity.entityId} · ${item.entryIdentity.versionId}`,
                  },
                  ...(item.parentRunRef === undefined
                    ? []
                    : [
                        {
                          label: `父运行 ${index + 1}`,
                          value: `${item.parentRunRef.reference.entityId} · ${item.parentRunRef.reference.versionId}`,
                        },
                      ]),
                ])}
              />
            </>
          )}
          <NextPageButton
            nextCursor={result.kind === "page" ? result.page.nextCursor : undefined}
            onContinue={(next) => {
              if (revisionKey === null) return;
              setPaged({
                key: revisionKey,
                cursor: next,
                ...(bound?.queryRef === undefined ? {} : { queryRef: bound.queryRef }),
              });
            }}
          />
          {result.kind === "page" &&
            (result.page.items.length > 0 || bound?.cursor !== undefined) && (
              <div className="ar-note">
                <Link
                  className="ar-note"
                  to={projectPath(
                    `/report/export?sourceKind=${encodeURIComponent(result.page.queryResultRef.kind)}&sourceId=${encodeURIComponent(result.page.queryResultRef.reference.entityId)}&sourceVersion=${encodeURIComponent(result.page.queryResultRef.reference.versionId)}`,
                  )}
                >
                  导出报告
                </Link>
                <TechnicalDetails
                  items={[
                    {
                      label: "查询结果",
                      value: `${result.page.queryResultRef.reference.entityId} · ${result.page.queryResultRef.reference.versionId}`,
                    },
                  ]}
                />
              </div>
            )}
        </Card>
      )}
    </PageStateView>
  );
}

/** 总览的运行承载：页签解析出的精确修订只作用于链运行；识别运行按自己的来源读权独立。 */
export function OverviewRunsSection() {
  const { selector, state: engineeringState, reload } = useEngineering();
  const [searchParams] = useSearchParams();
  const choice = resolveRunRevisionV1(searchParams.getAll("revision"), selector.projectId);
  // 上下文给出的当前修订是通用引用；按 project-revision Schema 复核后才可作为投影输入。
  const contextRevision =
    engineeringState.kind === "ready" &&
    engineeringState.value.currentProjectRevisionRef !== undefined
      ? ProjectRevisionRefV1Schema.safeParse(engineeringState.value.currentProjectRevisionRef)
      : undefined;
  const currentRevision = contextRevision?.success === true ? contextRevision.data : null;

  if (choice.kind === "revision") {
    return (
      <div className="ov-runs">
        <IdentificationRunsSection />
        <ChainRunsSection revision={choice.ref} blocked={null} onRetryContext={reload} />
      </div>
    );
  }

  const blocked: ChainBlockedV1 =
    choice.kind === "unlocatable"
      ? "unlocatable"
      : engineeringState.kind === "loading" ||
          engineeringState.kind === "idle" ||
          engineeringState.kind === "empty"
        ? "context-loading"
        : engineeringState.kind === "ready"
          ? null
          : "context-error";

  return (
    <div className="ov-runs">
      <IdentificationRunsSection />
      <ChainRunsSection revision={currentRevision} blocked={blocked} onRetryContext={reload} />
    </div>
  );
}
