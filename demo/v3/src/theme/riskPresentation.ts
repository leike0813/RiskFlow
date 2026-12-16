/**
 * 受控风险等级呈现（对齐生产 apps/web/src/theme/riskPresentation.ts 与 charts/types.ts）。
 * 严格按 ordinal 升序取色：ordinal 1 = 低风险(绿) → 2 = 一般风险(黄) → 3 = 较大风险(橙) → 4 = 重大风险(红)。
 * 严禁从 levelId 字面数字或中文名反推颜色。
 */

export interface RiskLevelInput {
  readonly levelId: string;
  readonly ordinal?: number;
  readonly displayName?: string;
}

export interface RiskLevelPresentation {
  readonly label: string;
  readonly shortLabel: string;
  readonly foreground: string;
  readonly background: string;
  readonly border: string;
  readonly solid: string;
  readonly mapped: boolean;
}

const LEVEL_PALETTE: readonly {
  readonly bg: string;
  readonly fg: string;
  readonly border: string;
  readonly solid: string;
  readonly defaultName: string;
  readonly shortName: string;
}[] = [
  {
    bg: "var(--risk-4-soft)",
    fg: "var(--risk-4-text)",
    border: "var(--risk-4-border)",
    solid: "var(--risk-4)",
    defaultName: "低风险 · L1",
    shortName: "L1 低",
  },
  {
    bg: "var(--risk-3-soft)",
    fg: "var(--risk-3-text)",
    border: "var(--risk-3-border)",
    solid: "var(--risk-3)",
    defaultName: "一般风险 · L2",
    shortName: "L2 一般",
  },
  {
    bg: "var(--risk-2-soft)",
    fg: "var(--risk-2-text)",
    border: "var(--risk-2-border)",
    solid: "var(--risk-2)",
    defaultName: "较大风险 · L3",
    shortName: "L3 较大",
  },
  {
    bg: "var(--risk-1-soft)",
    fg: "var(--risk-1-dark)",
    border: "var(--risk-1-border)",
    solid: "var(--risk-1)",
    defaultName: "重大风险 · L4",
    shortName: "L4 重大",
  },
];

export function presentRiskLevel(input: RiskLevelInput): RiskLevelPresentation {
  const index = input.ordinal === undefined ? -1 : input.ordinal - 1;
  const entry = index >= 0 && index < LEVEL_PALETTE.length ? LEVEL_PALETTE[index] : undefined;
  if (!entry) {
    return {
      label: input.displayName ?? input.levelId,
      shortLabel: input.levelId,
      foreground: "var(--text-2)",
      background: "var(--bluegray-soft)",
      border: "var(--border)",
      solid: "var(--bluegray)",
      mapped: false,
    };
  }
  return {
    label: input.displayName ?? entry.defaultName,
    shortLabel: entry.shortName,
    foreground: entry.fg,
    background: entry.bg,
    border: entry.border,
    solid: entry.solid,
    mapped: true,
  };
}
