import { BRANCH_REQUIRED_ACTIONS_V1 } from "@riskflow/contracts/ports";
import { ACTION_V1_DISPLAY_NAMES, type ActionV1 } from "@riskflow/contracts/vocabulary";

import type { SafeReasonV1 } from "../app/state.js";

/**
 * CH-2 D-09：唯一权限描述。
 *
 * 业务命令用所属动作，系统管理用原六项管理动作——管理动作不是新业务动作，
 * 也不该在界面上被显示成某个业务动作。
 */
export type WebActionPermissionV1 =
  | Readonly<{ kind: "business"; actions: readonly ActionV1[] }>
  | Readonly<{ kind: "system"; action: string }>;

export type WebActionAvailabilityV1 =
  | Readonly<{ kind: "checking" }>
  | Readonly<{ kind: "allowed" }>
  /** 已确认无权：按可访问方式说明所需权限，但目标本身不因此泄露。 */
  | Readonly<{ kind: "forbidden"; requiredPermission: WebActionPermissionV1 }>
  /** 权限未知且业务目标不可用：完全不渲染，不用 disabled 透露目标存在。 */
  | Readonly<{ kind: "hidden" }>
  | Readonly<{ kind: "blocked"; reasons: readonly SafeReasonV1[] }>
  | Readonly<{
      kind: "unavailable";
      reason: "route-missing" | "context-incomplete" | "business-unavailable";
      /** 业务不可用的服务端原因码；与无权态分开呈现。 */
      reasonCode?: string;
    }>;

export type ActionPermissionStateV1 = "unknown" | "allowed" | "denied" | "hidden";
export type ActionRouteStateV1 = "unknown" | "available" | "missing";
export type ActionBusinessStateV1 =
  | Readonly<{ kind: "unknown" }>
  | Readonly<{ kind: "allowed" }>
  | Readonly<{ kind: "blocked"; reasons: readonly SafeReasonV1[] }>;

export type WebActionV1 = Readonly<{
  actionId: string;
  label: string;
  availability: WebActionAvailabilityV1;
  impact: "standard" | "high";
  invoke: () => void;
}>;

export const deriveActionAvailability = (input: {
  permission: ActionPermissionStateV1;
  business: ActionBusinessStateV1;
  route: ActionRouteStateV1;
  contextComplete: boolean | "unknown";
  requiredPermission: WebActionPermissionV1;
}): WebActionAvailabilityV1 => {
  // hidden 优先：调用方已声明目标不可披露时不留任何痕迹，也不用 disabled 透露存在。
  if (input.permission === "hidden") return { kind: "hidden" };
  if (input.permission === "denied")
    return { kind: "forbidden", requiredPermission: input.requiredPermission };
  if (
    input.permission === "unknown" ||
    input.business.kind === "unknown" ||
    input.route === "unknown" ||
    input.contextComplete === "unknown"
  )
    return { kind: "checking" };
  if (input.business.kind === "blocked")
    return { kind: "blocked", reasons: input.business.reasons };
  if (input.route === "missing") return { kind: "unavailable", reason: "route-missing" };
  if (!input.contextComplete) return { kind: "unavailable", reason: "context-incomplete" };
  return { kind: "allowed" };
};

export const isActionInvocable = (action: Pick<WebActionV1, "availability">): boolean =>
  action.availability.kind === "allowed";

export const invokeWebAction = (action: WebActionV1): boolean => {
  if (!isActionInvocable(action)) return false;
  action.invoke();
  return true;
};

export const createWebAction = (input: WebActionV1): WebActionV1 => Object.freeze(input);

/**
 * 分支声明的全部动作：判权接缝的只读索引视图，无权态据此说明所需动作。
 * 分支不在索引内（未知或已退场）时返回空数组，调用方按「未知分支」收口，不猜测动作。
 */
export const requiredActionsForBranch = (branch: string): readonly ActionV1[] =>
  (BRANCH_REQUIRED_ACTIONS_V1 as Readonly<Record<string, readonly ActionV1[]>>)[branch] ?? [];

export const permissionLabel = (permission: WebActionPermissionV1): string =>
  permission.kind === "business"
    ? permission.actions.map((action) => ACTION_V1_DISPLAY_NAMES[action]).join("、")
    : permission.action;

export const actionDisabledReason = (availability: WebActionAvailabilityV1): string | undefined => {
  if (availability.kind === "forbidden")
    return `requires:${permissionLabel(availability.requiredPermission)}`;
  if (availability.kind === "blocked") return availability.reasons[0]?.code ?? "business-blocked";
  if (availability.kind === "unavailable")
    return availability.reasonCode === undefined
      ? availability.reason
      : `${availability.reason}:${availability.reasonCode}`;
  if (availability.kind === "checking") return "checking";
  return undefined;
};

/**
 * 业务读面返回的动作可用性到统一可用性的唯一映射。
 *
 * 服务端只给出"允许／拒绝／本域未就绪"三种事实；页面不另判一套，
 * 所需权限描述由调用方声明（业务动作或系统管理动作）。
 * 业务不可用与无权分开呈现：前者给出服务端原因码，后者说明所需动作。
 */
export const availabilityFromBusiness = (
  availability: "allowed" | "denied" | "business-unavailable" | "hidden" | null | undefined,
  requiredPermission: WebActionPermissionV1,
  reasonCode?: string,
): WebActionAvailabilityV1 =>
  availability === "allowed"
    ? { kind: "allowed" }
    : availability === "denied"
      ? { kind: "forbidden", requiredPermission }
      : availability === "hidden"
        ? { kind: "hidden" }
        : availability === "business-unavailable"
          ? {
              kind: "unavailable",
              reason: "business-unavailable",
              ...(reasonCode === undefined ? {} : { reasonCode }),
            }
          : { kind: "unavailable", reason: "context-incomplete" };
