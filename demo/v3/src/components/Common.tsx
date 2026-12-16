import React, { useState } from "react";
import { presentRiskLevel } from "../theme/riskPresentation";
import { Icon } from "./Icons";

export function RiskBadge({
  levelId,
  ordinal,
  displayName,
  compact = false,
}: {
  levelId: string;
  ordinal?: number;
  displayName?: string;
  compact?: boolean;
}) {
  const pres = presentRiskLevel({ levelId, ordinal, displayName });
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 5,
        padding: compact ? "1px 6px" : "2px 8px",
        borderRadius: "var(--radius-sm)",
        fontSize: "var(--text-xs)",
        lineHeight: "16px",
        fontWeight: 600,
        background: pres.background,
        color: pres.foreground,
        border: `1px solid ${pres.border}`,
        whiteSpace: "nowrap",
      }}
    >
      <span
        style={{
          width: 6,
          height: 6,
          borderRadius: "50%",
          background: pres.solid,
          flex: "none",
        }}
      />
      {compact ? pres.shortLabel : pres.label}
    </span>
  );
}

export function EvidenceDisclosure({
  label = "查看依据",
  rows,
  defaultOpen = false,
}: {
  label?: string;
  rows: readonly (readonly [string, string])[];
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rf-disclosure">
      <button
        type="button"
        className="rf-disclosure-trigger"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        aria-expanded={open}
      >
        <Icon name={open ? "chevronDown" : "chevronRight"} size={13} />
        <span>{label}</span>
      </button>
      {open && (
        <div className="rf-disclosure-body" onClick={(e) => e.stopPropagation()}>
          <div className="rf-kv-grid">
            {rows.map(([k, v]) => (
              <React.Fragment key={k}>
                <span className="rf-kv-key">{k}</span>
                <span className="rf-kv-val mono">{v}</span>
              </React.Fragment>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  right,
}: {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
}) {
  return (
    <header
      style={{
        display: "flex",
        alignItems: "flex-start",
        justifyContent: "space-between",
        gap: 16,
        marginBottom: 14,
      }}
    >
      <div style={{ minWidth: 0 }}>
        <h1
          style={{
            margin: 0,
            fontSize: "var(--text-2xl)",
            lineHeight: "var(--text-2xl-lh)",
            fontWeight: 650,
            letterSpacing: "-0.01em",
            color: "var(--text)",
          }}
        >
          {title}
        </h1>
        {subtitle && (
          <p
            style={{
              margin: "3px 0 0",
              fontSize: "var(--text-sm)",
              lineHeight: "var(--text-sm-lh)",
              color: "var(--text-2)",
            }}
          >
            {subtitle}
          </p>
        )}
      </div>
      {right && <div className="od-cluster od-fixed">{right}</div>}
    </header>
  );
}

export function KpiCard({
  label,
  value,
  unit,
  meta,
  badge,
}: {
  label: string;
  value: string;
  unit?: string;
  meta: string;
  badge?: React.ReactNode;
}) {
  return (
    <div
      className="rf-card"
      style={{
        padding: "12px 14px",
        display: "flex",
        flexDirection: "column",
        gap: 4,
      }}
    >
      <div className="od-row" style={{ justifyContent: "space-between" }}>
        <span style={{ fontSize: "var(--text-xs)", color: "var(--text-2)", fontWeight: 500 }}>
          {label}
        </span>
        {badge}
      </div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 4 }}>
        <span
          className="num"
          style={{
            fontSize: "var(--text-kpi)",
            lineHeight: "var(--text-kpi-lh)",
            fontWeight: 700,
            color: "var(--text)",
            letterSpacing: "-0.02em",
          }}
        >
          {value}
        </span>
        {unit && (
          <span style={{ fontSize: "var(--text-xs)", color: "var(--text-3)", fontWeight: 500 }}>
            {unit}
          </span>
        )}
      </div>
      <div style={{ fontSize: "var(--text-xs)", color: "var(--text-3)" }}>{meta}</div>
    </div>
  );
}

export function ScopeGateNotice({
  onSelectDefault,
}: {
  onSelectDefault: () => void;
}) {
  return (
    <div
      className="rf-card"
      style={{
        padding: "28px 24px",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 16,
      }}
    >
      <div>
        <div style={{ fontSize: "var(--text-lg)", fontWeight: 600, marginBottom: 4 }}>
          请先在顶部范围条选定「空间单元」与「本次工序」
        </div>
        <div style={{ fontSize: "var(--text-sm)", color: "var(--text-2)" }}>
          资料与监测、识别、评估、处置四页受范围三元组门禁保护，防止跨评估单元混用资料与风险记录。
        </div>
      </div>
      <button type="button" className="rf-btn rf-btn--primary" onClick={onSelectDefault}>
        选定「下穿铁路段 × 盾构掘进」
      </button>
    </div>
  );
}
