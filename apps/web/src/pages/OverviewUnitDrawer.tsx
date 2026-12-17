import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Link } from "react-router-dom";

import type { EvaluationUnitRefV1 } from "@riskflow/contracts/ports";

import { C09HttpError } from "../api/http.js";
import {
  listRiskRecords,
  type RiskRecordCatalogItemView,
  type SpatialScopeNodeView,
} from "../api/operations.js";
import { Icon } from "../components/icons.js";
import { TechnicalDetails } from "../components/TechnicalDetails.js";
import { focusElement } from "../shared/focus.js";
import "./OverviewUnitDrawer.css";

export type OverviewUnitProcessEntry = NonNullable<SpatialScopeNodeView["processes"]>[number];

export interface OverviewUnitSelection {
  readonly spatialScope: SpatialScopeNodeView;
  readonly process: OverviewUnitProcessEntry;
}

export interface OverviewUnitQuickLink {
  readonly label: string;
  readonly to: string;
}

export interface OverviewUnitDrawerProps {
  readonly selection: OverviewUnitSelection | null;
  readonly projectId: string | null;
  readonly projectPath: (path: string) => string;
  readonly quickLinks: readonly OverviewUnitQuickLink[];
  readonly returnFocusRef: RefObject<HTMLElement | null>;
  readonly onClose: () => void;
}

type DrawerRisksState =
  | Readonly<{ kind: "idle" }>
  | Readonly<{ kind: "loading" }>
  | Readonly<{ kind: "ready"; items: readonly RiskRecordCatalogItemView[]; hasMore: boolean }>
  | Readonly<{ kind: "forbidden" }>
  | Readonly<{ kind: "error"; retryable: boolean }>;

const MAX_DRAWER_RISKS = 5;

const refText = (ref: { readonly entityId: string; readonly versionId: string }): string =>
  `${ref.entityId}@${ref.versionId}`;

/**
 * 480px 轻量单单元只读侧抽屉（IP-08 / D-09）。
 *
 * 仅呈现所选单元在 `EngineeringContextView` 中的真实登记元数据与 `missingMaterials`，
 * 并按需对当前单个评估单元发起最多一次有界风险记录窄读（pageSize=5）；
 * 不包含任何写表单、责任人假字段或中断保留虚构状态，关闭时归还焦点并中止在途请求。
 */
export function OverviewUnitDrawer({
  selection,
  projectId,
  projectPath,
  quickLinks,
  returnFocusRef,
  onClose,
}: OverviewUnitDrawerProps): ReactNode {
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const wasOpenRef = useRef(false);
  const [risks, setRisks] = useState<DrawerRisksState>({ kind: "idle" });
  const [tick, setTick] = useState(0);

  const selectionKey =
    selection === null
      ? ""
      : `${refText(selection.spatialScope.spatialScopeRef.reference)}::${refText(selection.process.processRef.reference)}`;

  useEffect(() => {
    if (selection !== null) {
      wasOpenRef.current = true;
      closeButtonRef.current?.focus({ preventScroll: true });
      const onKeyDown = (event: KeyboardEvent): void => {
        if (event.key === "Escape") {
          event.preventDefault();
          onClose();
        }
      };
      window.addEventListener("keydown", onKeyDown);
      return () => window.removeEventListener("keydown", onKeyDown);
    }
    if (wasOpenRef.current) {
      wasOpenRef.current = false;
      focusElement(returnFocusRef.current);
    }
    return undefined;
  }, [selection, onClose, returnFocusRef]);

  useEffect(() => {
    if (selection === null || projectId === null) {
      setRisks({ kind: "idle" });
      return undefined;
    }
    const controller = new AbortController();
    let active = true;
    setRisks({ kind: "loading" });
    const unit: EvaluationUnitRefV1 = {
      businessSpatialScopeRef: {
        kind: "spatial-scope",
        reference: selection.spatialScope.spatialScopeRef.reference,
      },
      engineeringProcessRef: selection.process.processRef,
    };
    void listRiskRecords(projectId, { unit, pageSize: MAX_DRAWER_RISKS }, controller.signal).then(
      (page) => {
        if (!active || controller.signal.aborted) return;
        setRisks({
          kind: "ready",
          items: page.items.slice(0, MAX_DRAWER_RISKS),
          hasMore: page.nextCursor !== undefined || page.items.length > MAX_DRAWER_RISKS,
        });
      },
      (error: unknown) => {
        if (!active || controller.signal.aborted) return;
        const code = error instanceof C09HttpError ? error.error.code : undefined;
        if (code === "NOT_FOUND") {
          setRisks({ kind: "forbidden" });
        } else {
          setRisks({
            kind: "error",
            retryable: error instanceof C09HttpError ? error.error.retryable : false,
          });
        }
      },
    );
    return () => {
      active = false;
      controller.abort();
    };
  }, [projectId, selectionKey, tick]);

  if (selection === null) return null;

  const { spatialScope, process } = selection;
  const missingMaterials = process.missingMaterials;
  const hasMissing = missingMaterials.length > 0;
  const isBound = process.kindRef !== undefined;
  const isInactive = process.status === "inactive";

  return (
    <div
      className="rf-drawer-backdrop"
      data-unit-drawer-backdrop="true"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <aside
        className="rf-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ov-unit-drawer-title"
        data-unit-drawer="true"
      >
        <header className="rf-drawer-head">
          <div>
            <div className="rf-drawer-chips">
              {isInactive ? (
                <span className="rf-chip rf-chip--neutral">已停用</span>
              ) : hasMissing ? (
                <span className="rf-chip rf-chip--warn">缺项资料 {missingMaterials.length} 项</span>
              ) : !isBound ? (
                <span className="rf-chip rf-chip--neutral">未绑定泛化工序</span>
              ) : (
                <span className="rf-chip rf-chip--success">已登记有效</span>
              )}
              <span className="rf-chip rf-chip--blue">
                {process.ownership === "project" ? "工程级工序" : "空间区段工序"}
              </span>
            </div>
            <h2 id="ov-unit-drawer-title" className="rf-drawer-title">
              {spatialScope.name} × {process.name}
            </h2>
            <p className="rf-drawer-sub">
              {spatialScope.worksiteLocation ?? "工点位置未登记"} ·{" "}
              {isBound ? "已绑定泛化工序" : "尚未绑定泛化工序"}
            </p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            className="rf-btn rf-btn--ghost rf-btn--sm"
            aria-label="关闭单元抽屉"
            data-unit-drawer-close="true"
            onClick={onClose}
          >
            <Icon name="close" size={16} />
          </button>
        </header>

        <div className="rf-drawer-body">
          <section className="rf-drawer-section" aria-label="单元登记信息">
            <h3 className="rf-drawer-section-title">单元登记事实</h3>
            <dl className="rf-drawer-dl">
              <div>
                <dt>评估单元</dt>
                <dd>{spatialScope.name}</dd>
              </div>
              <div>
                <dt>工点位置</dt>
                <dd>{spatialScope.worksiteLocation ?? "未登记"}</dd>
              </div>
              <div>
                <dt>工程工序</dt>
                <dd>{process.name}</dd>
              </div>
              <div>
                <dt>工序状态</dt>
                <dd>{isInactive ? "已停用" : "启用中"}</dd>
              </div>
              <div>
                <dt>泛化工序绑定</dt>
                <dd>{isBound ? "已绑定" : "未绑定"}</dd>
              </div>
            </dl>
            <TechnicalDetails
              items={[
                { label: "空间区段引用", value: refText(spatialScope.spatialScopeRef.reference) },
                { label: "工程工序引用", value: refText(process.processRef.reference) },
                ...(process.kindRef === undefined
                  ? []
                  : [{ label: "泛化工序引用", value: refText(process.kindRef) }]),
              ]}
            />
          </section>

          {hasMissing ? (
            <section
              className="rf-drawer-section"
              aria-label="缺项资料"
              data-unit-drawer-missing="true"
            >
              <h3 className="rf-drawer-section-title">
                已登记缺项资料（{missingMaterials.length} 项）
              </h3>
              <ul className="rf-drawer-missing-list">
                {missingMaterials.map((item, index) => (
                  <li key={`${item}:${index}`}>{item}</li>
                ))}
              </ul>
            </section>
          ) : null}

          <section
            className="rf-drawer-section"
            aria-label="当前单元已登记风险摘要"
            data-unit-drawer-risks="true"
          >
            <h3 className="rf-drawer-section-title">
              本单元已登记风险（最多 {MAX_DRAWER_RISKS} 条）
            </h3>
            {risks.kind === "loading" ? (
              <p className="rf-drawer-note" role="status">
                正在读取当前单元风险记录…
              </p>
            ) : risks.kind === "forbidden" ? (
              <p className="rf-drawer-note">当前账号无权读取该单元风险记录。</p>
            ) : risks.kind === "error" ? (
              <p className="rf-drawer-note" role="alert">
                风险记录摘要暂时无法加载。
                {risks.retryable ? (
                  <button
                    type="button"
                    className="rf-btn rf-btn--sm"
                    onClick={() => setTick((value) => value + 1)}
                  >
                    重试
                  </button>
                ) : null}
              </p>
            ) : risks.kind === "ready" && risks.items.length === 0 ? (
              <p className="rf-drawer-note">当前评估单元与工序下暂无已登记风险记录。</p>
            ) : risks.kind === "ready" ? (
              <>
                <ul className="rf-risk-mini-list">
                  {risks.items.map((item) => (
                    <li
                      key={refText(item.riskRecordRef.reference)}
                      className="rf-risk-mini"
                      data-unit-drawer-risk-item="true"
                    >
                      <div className="rf-risk-mini-head">
                        <span className="rf-chip rf-chip--neutral">
                          {item.engineeringProcessName ?? item.processNodeName ?? process.name}
                        </span>
                        <span className="mono rf-drawer-note">
                          置信度 {(item.compositeConfidence.value * 100).toFixed(0)}%
                        </span>
                      </div>
                      <p className="rf-risk-mini-title">{item.riskEventSummary}</p>
                      <div className="rf-risk-mini-meta">
                        <span>验收方式：{item.acceptanceKind}</span>
                        <Link
                          to={projectPath(
                            `/identification/records/${encodeURIComponent(item.riskRecordRef.reference.entityId)}?version=${encodeURIComponent(item.riskRecordRef.reference.versionId)}`,
                          )}
                          onClick={onClose}
                        >
                          查看风险详情
                        </Link>
                      </div>
                    </li>
                  ))}
                </ul>
                {risks.hasMore ? (
                  <p className="rf-drawer-note">
                    当前仅展示前 {MAX_DRAWER_RISKS} 条，完整列表请前往风险识别页查看。
                  </p>
                ) : null}
              </>
            ) : null}
          </section>
        </div>

        <footer className="rf-drawer-foot">
          {quickLinks.map((link) => (
            <Link key={link.to} className="rf-btn rf-btn--sm" to={link.to} onClick={onClose}>
              {link.label}
            </Link>
          ))}
          <button type="button" className="rf-btn rf-btn--primary rf-btn--sm" onClick={onClose}>
            关闭
          </button>
        </footer>
      </aside>
    </div>
  );
}
