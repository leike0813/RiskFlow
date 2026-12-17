import { pages } from "../../app/pageAddressTable.js";
/**
 * 系统管理域共享件（IP-10，design D-10/D-11）。
 *
 * 只承载跨页复用的三样东西：系统读状态原语、五个系统页的二级页签与页面外框、
 * 系统管理动作与目录状态的显示映射。页面之间不共享任何业务状态。
 *
 * 系统读不依赖工程上下文：这些路由在 EngineeringGate 之外，没有 ?project=
 * 也照常读取；只有明确带工程的已登记来源读才由页面自己决定是否停在 idle。
 */
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Card } from "../../components/Card";
import { PageStateView } from "../../components/PageStateView";
import { SectionTabs } from "../../components/SectionTabs";
import { C09HttpError } from "../../api/client";
import { makeSafeHttpError } from "../../api/http";
import { clientErrorCode } from "../../api/client";
import { C09RouteUnavailableError } from "../../api/openapi";
import type { ActionV1 } from "@riskflow/contracts/vocabulary";

// ------------------------------------------------------------------ 系统读状态

/** 系统读无权时只提示所需动作语义，不披露对象存在性。 */
const FORBIDDEN_ACTIONS: readonly ActionV1[] = ["manage-system"];

export type SystemReadState<T> =
  | { readonly kind: "loading" }
  | { readonly kind: "ready"; readonly value: T }
  | { readonly kind: "forbidden" }
  | { readonly kind: "unavailable" }
  | { readonly kind: "error"; readonly code: string };

/**
 * 有界系统读取：单在途请求、卸载即中止、迟到响应不覆盖新一次读取。
 *
 * 与 `usePageQuery` 的差别只在工程选择器：系统管理读没有工程维度，
 * 因此不读 URL 选择器，依赖由调用方按自己的筛选条件显式给出。
 * 鉴权类失败收敛为 forbidden，不披露系统对象；其余失败只保留结构化错误码。
 */
export function useSystemRead<T>(
  read: (signal: AbortSignal) => Promise<T>,
  deps: readonly unknown[],
): { readonly state: SystemReadState<T>; readonly reload: () => void } {
  const [state, setState] = useState<SystemReadState<T>>({ kind: "loading" });
  const [tick, setTick] = useState(0);
  const sequence = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    sequence.current += 1;
    const current = sequence.current;
    const settle = (next: SystemReadState<T>) => {
      if (current === sequence.current) setState(next);
    };
    settle({ kind: "loading" });
    read(controller.signal)
      .then((value) => settle({ kind: "ready", value }))
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        if (error instanceof C09RouteUnavailableError) {
          settle({ kind: "unavailable" });
          return;
        }
        if (
          error instanceof C09HttpError &&
          (error.error.code === "NOT_FOUND" || error.error.code === "AUTHENTICATION_REQUIRED")
        ) {
          settle({ kind: "forbidden" });
          return;
        }
        settle({
          kind: "error",
          code: error instanceof C09HttpError ? error.error.code : "TERMINAL_FAILURE",
        });
      });
    return () => {
      sequence.current += 1;
      controller.abort();
    };
    // 依赖由调用方显式给出：read 每次渲染都是新闭包，放进依赖会退回每次挂载都重取。
  }, [tick, ...deps]);

  return { state, reload: () => setTick((value) => value + 1) };
}

// ------------------------------------------------------------------ 页面外框

export const OPS_TABS = pages.F8.children.map((child) => ({
  to: pages.F8.path + child.suffix,
  label: child.title,
}));

/**
 * 系统页只保留页面内容；导航与上下文由唯一的生产壳层提供。
 */
export function OpsPage({
  title,
  subtitle,
  children,
}: {
  readonly title: string;
  readonly subtitle: string;
  readonly children: ReactNode;
}) {
  return (
    <Fragment>
      <div className="page ops-page">
        <header className="page-header">
          <div>
            <h1 className="page-title">{title}</h1>
            <p className="page-subtitle">{subtitle}</p>
          </div>
        </header>
        <SectionTabs items={OPS_TABS} />
        {children}
      </div>
    </Fragment>
  );
}

/** 非系统管理员结构化安全拦截面板：不泄露任何系统对象，不提供角色切换演示控件。 */
export function OpsUnauthorizedCard({ message }: { readonly message: string }) {
  return (
    <Card title="当前会话不具备系统管理身份">
      <div className="op-guard-panel" data-ops-guard="non-administrator">
        <div className="rf-guide-bar rf-guide-bar--warn" role="status">
          <span>{message}</span>
        </div>
        <div className="op-guard-actions">
          <Link to="/overview" className="rf-btn">
            返回风险总览
          </Link>
        </div>
      </div>
    </Card>
  );
}

/** 系统读取的七态呈现：沿用既有 PageStateView，页面不各自分叉骨架。 */
export function SystemReadView<T>({
  state,
  title,
  emptyMessage,
  forbiddenHint,
  onRetry,
  children,
}: {
  readonly state: SystemReadState<T>;
  readonly title: string;
  readonly emptyMessage?: string;
  readonly forbiddenHint?: string;
  readonly onRetry?: () => void;
  readonly children: (value: T) => ReactNode;
}) {
  if (state.kind === "ready") return <>{children(state.value)}</>;
  // 系统读状态收敛到页面既有七态：loading/forbidden 给出 Web 侧必需字段，
  // error 只保留结构化错误码，不把系统内部细节带给页面。
  const pageState =
    state.kind === "loading"
      ? ({ kind: "loading", previous: null } as const)
      : state.kind === "forbidden"
        ? ({ kind: "forbidden", requiredActions: FORBIDDEN_ACTIONS } as const)
        : state.kind === "unavailable"
          ? ({ kind: "unavailable", reasons: [{ code: "ROUTE_UNAVAILABLE" }] } as const)
          : ({
              kind: "error",
              error: makeSafeHttpError({ code: clientErrorCode(state.code), retryable: false }),
            } as const);
  return (
    <PageStateView
      state={pageState}
      title={title}
      {...(emptyMessage === undefined ? {} : { emptyMessage })}
      forbiddenHint={forbiddenHint ?? "当前会话不具备查看该系统对象的权限"}
      {...(onRetry === undefined ? {} : { onRetry })}
    >
      {() => null}
    </PageStateView>
  );
}

// ------------------------------------------------------------------ 显示映射

/** 系统管理动作（SYSTEM_ACCESS_ACTIONS_V1 原值，界面不另造动作码）。 */
export const SYSTEM_ACCESS_ACTIONS = [
  "create-account",
  "disable-account",
  "reset-password",
  "open-project",
  "suspend-project",
  "revise-membership",
  "revise-material-library-grant",
] as const;

/** 高影响动作：停用/重置/工程暂停，命令确认必须附勾选。 */
export const HIGH_IMPACT_ACTIONS: readonly string[] = [
  "disable-account",
  "reset-password",
  "suspend-project",
];

export const ACCOUNT_STATUS_LABEL: Record<string, string> = {
  active: "正常",
  disabled: "已停用",
};

export const PROJECT_STATUS_LABEL: Record<string, string> = {
  active: "开通中",
  suspended: "已暂停",
};

export const MEMBERSHIP_STATUS_LABEL: Record<string, string> = {
  active: "生效",
  removed: "已移除",
};

export const SCOPE_STATUS_LABEL: Record<string, string> = {
  active: "生效",
  inactive: "停用",
};

export const PRESET_ROLE_LABEL: Record<string, string> = {
  "project-administrator": "项目管理员",
  operator: "操作员",
  "system-administrator": "系统管理员",
  "project-risk-manager": "工程风险管理员",
  reviewer: "复核人",
  "field-responder": "现场处置人",
  "business-viewer": "业务查看人",
};

/** 状态 → StatusTag 色调；未知取值走中性，不臆断成功。 */
export const STATUS_TONE: Record<string, "success" | "failed" | "review" | "neutral"> = {
  active: "success",
  available: "success",
  disabled: "neutral",
  suspended: "review",
  removed: "neutral",
  inactive: "neutral",
  unavailable: "failed",
  degraded: "review",
  unknown: "neutral",
};

export const HEALTH_STATUS_LABEL: Record<string, string> = {
  available: "可用",
  unavailable: "不可用",
  degraded: "降级",
  unknown: "未知",
};

export const HEALTH_REASON_LABEL: Record<string, string> = {
  PROBE_NOT_CONFIGURED: "未配置运行检查",
  PROBE_FAILED: "运行检查失败",
  PROBE_TIMED_OUT: "运行检查超时",
  MODEL_DEPLOYMENT_NOT_CONFIGURED: "模型部署尚未配置",
};

export const SOURCE_PARSE_STATUS_LABEL: Record<string, string> = {
  registered: "已登记",
  processing: "处理中",
  parsed: "已解析",
  failed: "解析失败",
};

export const CLEANING_AVAILABILITY_LABEL: Record<string, string> = {
  available: "全部可用",
  partial: "部分可用",
  unavailable: "不可用",
};

/** 字段分组中的一格：标签在上、取值在下（v2 FieldGroup 的最小呈现）。 */
export function Field({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}) {
  return (
    <div className="op-field">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** ISO 时间戳按分钟呈现：只显示到分钟，不做时区换算推断。 */
export const formatDateTime = (iso: string): string => iso.slice(0, 16).replace("T", " ");
