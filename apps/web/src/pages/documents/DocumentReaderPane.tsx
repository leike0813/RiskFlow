import type { ReactNode } from "react";
import { Tabs } from "antd";

import "../DocumentWorkspace.css";

export type DocumentReaderViewV1 = "original" | "parsed" | "compare";

const asView = (value: string): DocumentReaderViewV1 =>
  value === "parsed" || value === "compare" ? value : "original";

/** 阅读器布局：原件/解析内容由调用方按当前选择传入。 */
export function DocumentReaderPane({
  selected,
  title,
  metadata,
  actions,
  view,
  onViewChange,
  original,
  parsed,
  welcome,
}: {
  selected: boolean;
  title: ReactNode;
  metadata?: ReactNode;
  actions?: ReactNode;
  view: DocumentReaderViewV1;
  onViewChange: (view: DocumentReaderViewV1) => void;
  original: ReactNode;
  parsed: ReactNode;
  welcome?: ReactNode;
}) {
  return (
    <section className="dw-reader" aria-label="资料阅读">
      {!selected ? (
        (welcome ?? (
          <div className="dw-welcome">
            <h2>选择资料开始阅读</h2>
            <p>可拖入文件导入，或从左侧选择已有资料。</p>
          </div>
        ))
      ) : (
        <>
          <div className="dw-reader-header">
            <div className="dw-reader-title">
              <h2>{title}</h2>
              {metadata && <div className="dw-reader-meta">{metadata}</div>}
            </div>
            {actions && <div className="dw-reader-actions">{actions}</div>}
          </div>
          <Tabs
            activeKey={view}
            onChange={(value) => onViewChange(asView(value))}
            items={[
              { key: "original", label: "原件" },
              { key: "parsed", label: "解析结果" },
              { key: "compare", label: "并排对照" },
            ]}
          />
          <div className={view === "compare" ? "dw-reading dw-compare" : "dw-reading"}>
            {view !== "parsed" && (
              <section aria-label="原件阅读区">
                {view === "compare" && <div className="dw-compare-pane-head">原件</div>}
                {original}
              </section>
            )}
            {view !== "original" && (
              <section aria-label="解析结果阅读区">
                {view === "compare" && <div className="dw-compare-pane-head">解析结果</div>}
                {parsed}
              </section>
            )}
          </div>
        </>
      )}
    </section>
  );
}
