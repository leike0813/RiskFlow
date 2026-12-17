import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Link } from "react-router-dom";
import { C09HttpError } from "../api/http";
import { useEngineering, useProjectPath } from "../api/engineering";
import {
  readEvidenceAccess,
  type EvidenceAccessItemView,
  type VersionRef,
} from "../api/operations";
import { Icon } from "./icons";
import "./EvidenceDrawer.css";

export interface EvidenceTarget {
  readonly segmentId: string;
  readonly name?: string;
  /** 真实来源版本引用：没有它就没有可查询的证据来源，按缺证据呈现而非回退静态样例。 */
  readonly sourceVersionRef?: VersionRef;
  /** 调用方业务对象标识：抽屉据此呈现"引用该证据的业务对象"。 */
  readonly referencedBy?: string;
}

interface EvidenceContextValue {
  openEvidence: (target: EvidenceTarget) => void;
  closeEvidence: () => void;
  current: EvidenceTarget | null;
}

const EvidenceContext = createContext<EvidenceContextValue | null>(null);

/** 在任何"证据定位信息"入口内使用：打开右侧证据抽屉 */
export function useEvidence(): EvidenceContextValue {
  const ctx = useContext(EvidenceContext);
  if (!ctx) throw new Error("useEvidence 必须在 EvidenceProvider 内使用");
  return ctx;
}

/**
 * 证据定位读取的三态：定位摘要、固定脱敏与失败。
 * 任何取值都不携带段正文原文。
 */
export type EvidenceAccessStateV1 =
  | { readonly kind: "idle" }
  | { readonly kind: "loading" }
  | { readonly kind: "ready"; readonly item: EvidenceAccessItemView }
  | { readonly kind: "redacted" }
  | { readonly kind: "error"; readonly code: string };

/**
 * 证据定位的唯一读取路径：既有证据抽屉与依据抽屉共用同一实现与同一三态。
 *
 * C37 D-17：没有真实来源版本引用时不查询、不取静态样例，按真实缺证据状态呈现。
 * 无授权时收口为固定脱敏，不发起替代取数。
 */
export function useEvidenceAccess(target: EvidenceTarget | null): EvidenceAccessStateV1 {
  const { selector } = useEngineering();
  const [state, setState] = useState<EvidenceAccessStateV1>({ kind: "idle" });

  useEffect(() => {
    if (target === null || selector.projectId === null) {
      setState({ kind: "idle" });
      return;
    }
    const sourceVersionRef = target.sourceVersionRef;
    if (sourceVersionRef === undefined) {
      setState({ kind: "idle" });
      return;
    }
    const projectId = selector.projectId;
    const controller = new AbortController();
    setState({ kind: "loading" });
    readEvidenceAccess(
      projectId,
      [
        {
          sourceSegmentId: target.segmentId,
          sourceVersionRef,
        },
      ],
      controller.signal,
    )
      .then((items) => {
        const item = items[0];
        setState(item === undefined ? { kind: "redacted" } : { kind: "ready", item });
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        if (
          error instanceof C09HttpError &&
          (error.error.code === "NOT_FOUND" || error.error.code === "AUTHENTICATION_REQUIRED")
        ) {
          setState({ kind: "redacted" });
          return;
        }
        setState({
          kind: "error",
          code: error instanceof C09HttpError ? error.error.code : "TERMINAL_FAILURE",
        });
      });
    return () => controller.abort();
  }, [target, selector.projectId]);

  return state;
}

/** 抽屉外壳：既有证据抽屉与依据抽屉共用同一 480px 三段式承载、Escape 关闭与焦点回退。 */
export function EvidenceDrawerShell({
  title,
  marker,
  closeLabel,
  onClose,
  footer,
  children,
}: {
  readonly title: string;
  /** 语义化抽屉标记：既有证据抽屉与依据抽屉据此区分承载。 */
  readonly marker: string;
  /** 关闭控件的可访问名称：既有抽屉沿用既有名称。 */
  readonly closeLabel: string;
  readonly onClose: () => void;
  /** 可选底部动作区；缺省渲染关闭按钮。 */
  readonly footer?: ReactNode | undefined;
  readonly children: ReactNode;
}) {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const triggerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    triggerRef.current =
      typeof document !== "undefined" && document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    closeBtnRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (triggerRef.current && triggerRef.current.isConnected) {
        triggerRef.current.focus();
      }
    };
  }, [onClose]);

  return (
    <div
      className="evidence-drawer-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <aside
        className="evidence-drawer"
        data-drawer={marker}
        role="dialog"
        aria-modal="false"
        aria-label={title}
      >
        <header className="evidence-drawer-header">
          <div className="evidence-drawer-head-meta">
            <span className="evidence-drawer-title">
              <Icon name="doc" size={16} />
              {title}
            </span>
            <span className="evidence-drawer-sub">经受控权限读取定位摘要，不呈现资料正文</span>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="evidence-drawer-close"
            onClick={onClose}
            aria-label={closeLabel}
          >
            <Icon name="close" size={16} />
          </button>
        </header>
        <div className="evidence-drawer-body">{children}</div>
        <footer className="evidence-drawer-footer">
          {footer ?? (
            <button type="button" className="rf-btn rf-btn--sm" onClick={onClose}>
              关闭
            </button>
          )}
        </footer>
      </aside>
    </div>
  );
}

/**
 * 证据定位正文：只呈现定位摘要、固定脱敏提示与失败原因。
 * 任何授权状态下都不呈现段正文原文。
 */
export function EvidenceAccessBody({
  target,
  state,
  onClose,
}: {
  readonly target: EvidenceTarget;
  readonly state: EvidenceAccessStateV1;
  /** 跟随资料详情链接离开时关闭承载。 */
  readonly onClose?: (() => void) | undefined;
}) {
  const projectPath = useProjectPath();
  const withoutSourceRef = target.sourceVersionRef === undefined;
  return (
    <div className="evidence-access-body" data-evidence-state={state.kind}>
      <details className="evidence-field" data-evidence-field="segment-id">
        <summary>资料段标识</summary>
        <div className="evidence-field-value mono">{target.segmentId}</div>
      </details>
      {target.name !== undefined && (
        <div className="evidence-field" data-evidence-field="name">
          <div className="evidence-field-label">名称</div>
          <div className="evidence-field-value">{target.name}</div>
        </div>
      )}

      {withoutSourceRef && (
        <div className="evidence-field" data-evidence-field="no-source-version">
          <div className="evidence-field-label">证据定位</div>
          <div className="evidence-field-value">该证据没有可查询的来源版本，未发起取数</div>
        </div>
      )}

      {target.sourceVersionRef !== undefined && state.kind === "idle" && (
        <div className="evidence-field" data-evidence-field="loading">
          <div className="evidence-field-value">证据定位加载中…</div>
        </div>
      )}
      {state.kind === "loading" && (
        <div className="evidence-field" data-evidence-field="loading">
          <div className="evidence-field-value">证据定位加载中…</div>
        </div>
      )}
      {state.kind === "redacted" && (
        <div className="evidence-field" data-evidence-field="redacted">
          <div className="evidence-field-label">定位摘要</div>
          <div className="evidence-field-value">
            当前会话无该资料来源版本的访问授权，仅呈现定位摘要，不提供段正文。
          </div>
        </div>
      )}
      {state.kind === "error" && (
        <div className="evidence-field" data-evidence-field="error">
          <div className="evidence-field-value">证据定位读取失败，请关闭后重试。</div>
        </div>
      )}
      {state.kind === "ready" && (
        <>
          <div className="evidence-field" data-evidence-field="heading-path">
            <div className="evidence-field-label">章节路径</div>
            <div className="evidence-field-value">{state.item.segment.headingPath.join(" / ")}</div>
          </div>
          <details className="evidence-field" data-evidence-field="source-version">
            <summary>资料版本</summary>
            <div className="evidence-field-value mono">
              {state.item.sourceVersionRef.reference.entityId} ·{" "}
              {state.item.sourceVersionRef.reference.versionId}
            </div>
          </details>
          <div className="evidence-field" data-evidence-field="source-link">
            <div className="evidence-field-value">
              <Link
                to={projectPath(
                  "/projects/documents/" +
                    encodeURIComponent(state.item.sourceVersionRef.reference.entityId) +
                    "?version=" +
                    encodeURIComponent(state.item.sourceVersionRef.reference.versionId) +
                    "&view=compare&segment=" +
                    encodeURIComponent(target.segmentId) +
                    (state.item.segment.pageNumber === undefined
                      ? ""
                      : "&page=" + state.item.segment.pageNumber),
                )}
                onClick={onClose ?? (() => undefined)}
              >
                打开资料详情并定位该段
              </Link>
            </div>
          </div>
        </>
      )}

      {target.referencedBy !== undefined && (
        <details className="evidence-field" data-evidence-field="referenced-by">
          <summary>引用该证据的业务对象</summary>
          <div className="evidence-refs">
            <span className="evidence-ref mono">{target.referencedBy}</span>
          </div>
        </details>
      )}
    </div>
  );
}

/**
 * 证据抽屉 Provider（AppShell 内挂载）。
 * 真实路径经 evidence-access 查询 + 结果再读取：有授权呈现段结构定位（资料段标识、章节
 * 路径、资料版本与段集引用）；无授权呈现固定脱敏提示，不发起替代取数、不呈现段正文原文。
 */
export function EvidenceProvider({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<EvidenceTarget | null>(null);

  const openEvidence = useCallback((target: EvidenceTarget) => {
    setCurrent(target);
  }, []);

  const closeEvidence = useCallback(() => {
    setCurrent(null);
  }, []);

  const dataState = useEvidenceAccess(current);

  const value = useMemo(
    () => ({ openEvidence, closeEvidence, current }),
    [openEvidence, closeEvidence, current],
  );

  return (
    <EvidenceContext.Provider value={value}>
      {children}
      {current === null ? null : (
        <EvidenceDrawerShell
          title="证据定位"
          marker="evidence"
          closeLabel="关闭证据抽屉"
          onClose={closeEvidence}
        >
          <EvidenceAccessBody target={current} state={dataState} onClose={closeEvidence} />
        </EvidenceDrawerShell>
      )}
    </EvidenceContext.Provider>
  );
}
