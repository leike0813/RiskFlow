import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

export type ViewMode = "simple" | "full";

const preferenceKey = (accountId: string): string => `riskflow:view-mode:v1:${accountId}`;

export const readViewModePreference = (accountId: string | null): ViewMode | null => {
  if (accountId === null || typeof window === "undefined") return null;
  try {
    const saved = window.localStorage.getItem(preferenceKey(accountId));
    return saved === "simple" || saved === "full" ? saved : null;
  } catch {
    return null;
  }
};

export const saveViewModePreference = (accountId: string | null, mode: ViewMode): void => {
  if (accountId === null || typeof window === "undefined") return;
  try {
    window.localStorage.setItem(preferenceKey(accountId), mode);
  } catch {
    // 本地存储不可用仍允许本次会话切换。
  }
};

const ViewModeContext = createContext<{
  mode: ViewMode;
  setMode: (mode: ViewMode) => void;
}>({ mode: "full", setMode: () => undefined });

export function ViewModeProvider({
  accountId,
  systemAdministrator,
  children,
}: {
  accountId: string | null;
  systemAdministrator?: boolean | undefined;
  children: ReactNode;
}) {
  const [preference, setPreference] = useState(() => ({
    accountId,
    mode: readViewModePreference(accountId),
  }));
  // 账号变化在渲染子树前重读，避免短暂套用上一账号的选择。
  if (preference.accountId !== accountId) {
    setPreference({ accountId, mode: readViewModePreference(accountId) });
  }
  const mode =
    preference.mode ?? (accountId === null || systemAdministrator === true ? "full" : "simple");
  const setMode = useCallback(
    (next: ViewMode) => {
      setPreference({ accountId, mode: next });
      saveViewModePreference(accountId, next);
    },
    [accountId],
  );
  const value = useMemo(() => ({ mode, setMode }), [mode, setMode]);
  return <ViewModeContext.Provider value={value}>{children}</ViewModeContext.Provider>;
}

export const useViewMode = () => useContext(ViewModeContext);
