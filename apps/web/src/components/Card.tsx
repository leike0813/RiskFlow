import type { CSSProperties, ReactNode } from "react";
import "./Card.css";
import { ViewDisclosure } from "./ViewDisclosure.js";

/** 白底业务卡片 */
export function Card({
  title,
  extra,
  children,
  style,
  simpleDisclosure = false,
  disclosureRequired = false,
}: {
  title?: string;
  extra?: ReactNode;
  children: ReactNode;
  style?: CSSProperties;
  simpleDisclosure?: boolean;
  disclosureRequired?: boolean;
}) {
  const content = (
    <section className="card" style={style}>
      {(title || extra) && (
        <header className="card-header">
          {title && <h3 className="card-title">{title}</h3>}
          {extra && <div className="card-extra">{extra}</div>}
        </header>
      )}
      <div className="card-body">{children}</div>
    </section>
  );
  return simpleDisclosure ? (
    <ViewDisclosure title={title ?? "详细信息"} required={disclosureRequired}>
      {content}
    </ViewDisclosure>
  ) : (
    content
  );
}
