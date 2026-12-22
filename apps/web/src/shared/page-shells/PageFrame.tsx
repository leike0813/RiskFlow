import { useId, type ReactNode } from "react";

import type { SafeHttpErrorV1 } from "../../api/errors.js";
import type { PageLoadStateV1, SafeReasonV1 } from "../../app/state.js";
import { actionDisabledReason, invokeWebAction, type WebActionV1 } from "../actions.js";

export type PageRegionKindV1 =
  | "list"
  | "detail"
  | "form"
  | "chart"
  | "timeline"
  | "matrix-grid"
  | "tabs"
  | "run"
  | "governance"
  | "review"
  | "agent"
  | "action"
  /** 新旧并列对照区域（S04）。 */
  | "comparison"
  /** 同屏追溯检查器（S07）。 */
  | "inspector";

export type PageChartVariantV1 = "donut" | "hbars" | "trend" | "graph" | "matrix";

/**
 * CH-2 D-03：页面区域描述符。
 *
 * 只有稳定 `key` 与呈现 kind，没有任何 URL、端口、数据选择器、领域 DTO 或动作配置——
 * 区域组合是 JSX 结构，不是页面引擎。chart 必带 variant，其它 kind 不带该字段。
 */
export type PageRegionDescriptorV1 =
  | Readonly<{ key: string; kind: Exclude<PageRegionKindV1, "chart"> }>
  | Readonly<{ key: string; kind: "chart"; variant: PageChartVariantV1 }>;

export type PageRegionV1<T> = Readonly<{
  descriptor: PageRegionDescriptorV1;
  content: ReactNode | ((value: T) => ReactNode);
}>;

export type PageFramePropsV1<T> = Readonly<{
  title: string;
  state: PageLoadStateV1<T>;
  /** 有序区域块；页面级失败不显示任何旧区域。 */
  regions: readonly PageRegionV1<T>[];
  actions?: readonly WebActionV1[];
  emptyMessage?: string;
  className?: string;
}>;

export const safeErrorFields = (error: SafeHttpErrorV1): string => {
  switch (error.code) {
    case "AUTHENTICATION_REQUIRED":
      return "登录已失效，请重新登录。";
    case "PASSWORD_CHANGE_REQUIRED":
      return "请先修改密码，再继续操作。";
    case "NOT_FOUND":
      return "无法访问该内容，请确认访问范围或联系管理员。";
    case "STALE_VERSION":
    case "IDEMPOTENCY_CONFLICT":
      return "当前操作已失效，请刷新页面，核对最新内容后再操作。";
    case "CONTRACT_INVALID":
      return "提交内容有误，请检查填写的内容。";
    case "REQUEST_TOO_LARGE":
      return "提交内容过大，请减小文件或分批提交。";
    case "UNSUPPORTED_MEDIA_TYPE":
      return "格式不受支持，请检查文件类型。";
    case "BUSINESS_BLOCKED":
      return "当前条件不允许此操作，请核对业务状态或联系项目管理员。";
    case "UNSUPPORTED_CONTRACT":
      return "此功能暂不可用，请联系系统管理员。";
    default:
      return error.retryable
        ? "服务暂时无法响应，请稍后重试。"
        : "无法确认操作结果，请刷新页面核对。如仍有问题，请联系管理员。";
  }
};

const unavailableMessages = new Map([
  ["not-found", "页面不存在，请从导航重新进入。"],
  ["route-missing", "该页面暂未开放。"],
  ["permission-required", "请使用有权限的账号访问。"],
  ["redirect-pending", "正在跳转…"],
  ["MATRIX_DEFINITION_MISSING", "尚未配置风险矩阵，请联系管理员。"],
  ["record-version-unresolved", "未找到该版本，请从记录列表重新选择。"],
  ["run-version-unresolved", "未找到该版本，请从运行列表重新选择。"],
  ["scope-required", "请先选择评估单元和工序。"],
]);

export function unavailableMessage(reasons: readonly SafeReasonV1[]) {
  const messages = new Set(
    reasons.map(({ code }) => unavailableMessages.get(code)).filter(Boolean),
  );
  return [...messages].join(" ") || "当前暂不可用，请稍后重试或联系管理员。";
}

const renderAction = (action: WebActionV1, index: number): ReactNode => {
  // CH-2 D-09：hidden 完全不渲染，不用 disabled 透露目标存在。
  if (action.availability.kind === "hidden") return null;
  const reason = actionDisabledReason(action.availability);
  const reasonId = `${action.actionId}-reason-${index}`;
  return (
    <span className="page-action" key={action.actionId}>
      <button
        type="button"
        disabled={!action.availability || action.availability.kind !== "allowed"}
        aria-disabled={action.availability.kind === "allowed" ? undefined : true}
        aria-describedby={reason === undefined ? undefined : reasonId}
        onClick={() => {
          invokeWebAction(action);
        }}
      >
        {action.label}
      </button>
      {reason === undefined ? null : (
        <span id={reasonId} className="visually-hidden">
          {reason}
        </span>
      )}
    </span>
  );
};

const renderRegion = <T,>(region: PageRegionV1<T>, value: T): ReactNode => (
  <div
    key={region.descriptor.key}
    className={`page-region page-region-${region.descriptor.kind}`}
    data-region-kind={region.descriptor.kind}
    {...("variant" in region.descriptor
      ? { "data-region-variant": region.descriptor.variant }
      : {})}
  >
    {typeof region.content === "function" ? region.content(value) : region.content}
  </div>
);

const renderRegions = <T,>(regions: readonly PageRegionV1<T>[], value: T): ReactNode => (
  <>{regions.map((region) => renderRegion(region, value))}</>
);

/**
 * 自行布局页面的区域渲染出口。
 *
 * PageFrame 自己承担 h1 与七态；已经拥有自己的标题与取数状态的业务页只借用区域
 * 结构与顺序，不套第二层 Frame——那会产生两个 level-1 标题。
 */
export const PageRegions = <T,>({
  regions,
  value,
}: {
  readonly regions: readonly PageRegionV1<T>[];
  readonly value: T;
}): ReactNode => renderRegions(regions, value);

export const PageFrame = <T,>({
  title,
  state,
  regions,
  actions = [],
  emptyMessage = "暂无可显示内容",
  className,
}: PageFramePropsV1<T>): ReactNode => {
  const headingId = useId();
  const stateId = useId();
  const busy = state.kind === "loading";
  const visible = (action: WebActionV1): boolean => action.availability.kind !== "hidden";
  const visibleActions =
    state.kind === "empty"
      ? actions.filter((action) => visible(action) && action.availability.kind === "allowed")
      : actions;
  const headerActions = state.kind === "empty" ? [] : visibleActions.filter(visible);
  let body: ReactNode;
  if (state.kind === "ready") body = renderRegions(regions, state.value);
  else if (state.kind === "loading") {
    body =
      state.previous === null ? (
        <div className="page-skeleton" aria-hidden="true" />
      ) : (
        renderRegions(regions, state.previous)
      );
  } else if (state.kind === "empty") {
    body = (
      <div className="page-empty">
        <p>{emptyMessage}</p>
        <div className="page-actions">{headerActions.map(renderAction)}</div>
      </div>
    );
  } else if (state.kind === "error") {
    body = <p data-page-state="error">{safeErrorFields(state.error)}</p>;
  } else if (state.kind === "forbidden") {
    body = (
      <p data-page-state="forbidden">
        <span>无法查看该内容，请确认访问范围或返回列表。</span>
      </p>
    );
  } else if (state.kind === "unavailable") {
    body = (
      <div data-page-state="unavailable">
        <p>{unavailableMessage(state.reasons)}</p>
      </div>
    );
  } else {
    body = <p data-page-state="idle">等待加载</p>;
  }
  return (
    <section
      className={["page-frame", className ?? ""].filter(Boolean).join(" ")}
      aria-labelledby={headingId}
      aria-busy={busy}
      data-page-state={state.kind}
    >
      <header className="page-frame-header">
        {/*
          C37 D-17：页面标题是本页唯一的一级标题。应用外壳只保留跳转目标文本，
          由这里承担 h1，避免同页出现两个 level-1 标题。
        */}
        <h1 id={headingId}>{title}</h1>
        <div className="page-actions">{visibleActions.map(renderAction)}</div>
      </header>
      <div id={stateId} className="page-frame-body">
        {body}
      </div>
      <p className="visually-hidden" role="status" aria-live="polite">
        {
          {
            idle: "等待加载",
            loading: "正在加载",
            ready: "已加载",
            empty: "暂无结果",
            forbidden: "无权查看",
            unavailable: "暂不可用",
            error: "加载失败",
          }[state.kind]
        }
      </p>
    </section>
  );
};
