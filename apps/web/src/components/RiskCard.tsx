import type { ReactNode } from "react";
import { StatusTag } from "./StatusTag";
import { TechnicalDetails } from "./TechnicalDetails";
import { ACCEPTANCE_KIND_LABEL, processNodeLabel } from "../pages/identificationShared.js";

export interface RiskCardSubjectV1 {
  readonly kind: string;
  readonly entityId: string;
  readonly versionId: string;
}

export interface RiskCardPropsV1 {
  readonly subject: RiskCardSubjectV1;
  /** 业务标题：真实风险描述，不用内部编号冒充。 */
  readonly title: string;
  /** 业务摘要：支撑标题的业务事实，不是技术引用。 */
  readonly summary: string;
  /**
   * 风险等级：识别侧没有等级事实时传 undefined。
   * 组件不推算等级，也不从置信度推导等级。
   */
  readonly level?: string | undefined;
  /** 当前效力：批次与记录的状态事实。 */
  readonly state: string;
  readonly actions?: readonly ReactNode[];
  /** 打开识别侧详情；参数是打开它的卡片标题控件，关闭抽屉后焦点归还到它。 */
  readonly onOpenDetail: (trigger: HTMLElement | null) => void;
  readonly processNodeName?: string | undefined;
  readonly acceptanceKind?: string | undefined;
  readonly confidence?: number | undefined;
  readonly superseded?: boolean | undefined;
}

/**
 * 风险卡片：按业务摘要、工序、验收方式、置信度与当前效力呈现。
 *
 * 首列与主标题只放业务事实；内部编号与精确版本进入可展开、可复制的辅助详情。
 */
export function RiskCard({
  subject,
  title,
  summary,
  level,
  state,
  actions,
  onOpenDetail,
  processNodeName,
  acceptanceKind,
  confidence,
  superseded,
}: RiskCardPropsV1) {
  return (
    <article
      className="risk-card"
      data-risk-card="true"
      data-risk-card-kind={subject.kind}
      data-risk-card-superseded={superseded === true ? "true" : "false"}
      data-risk-card-level={level === undefined ? "absent" : "present"}
    >
      <h4 className="risk-card-heading">
        <button
          type="button"
          className="risk-card-title"
          data-risk-card-field="title"
          onClick={(event) => onOpenDetail(event.currentTarget)}
        >
          {title}
        </button>
      </h4>
      {summary === "" ? null : (
        <p className="risk-card-summary" data-risk-card-field="summary">
          {summary}
        </p>
      )}
      <dl className="risk-card-facts">
        <div className="risk-card-fact" data-risk-card-field="process-node">
          <dt>工序</dt>
          <dd>{processNodeLabel(processNodeName)}</dd>
        </div>
        {acceptanceKind === undefined ? null : (
          <div className="risk-card-fact" data-risk-card-field="acceptance">
            <dt>验收方式</dt>
            <dd>
              <StatusTag tone={acceptanceKind === "review" ? "review" : "success"}>
                {ACCEPTANCE_KIND_LABEL[acceptanceKind] ?? acceptanceKind}
              </StatusTag>
            </dd>
          </div>
        )}
        {confidence === undefined ? null : (
          <div className="risk-card-fact" data-risk-card-field="confidence">
            <dt>置信度</dt>
            <dd className="mono">{confidence.toFixed(2)}</dd>
          </div>
        )}
        <div className="risk-card-fact" data-risk-card-field="state">
          <dt>当前效力</dt>
          <dd>
            <StatusTag tone={superseded === true ? "failed" : "success"}>{state}</StatusTag>
          </dd>
        </div>
        {level === undefined ? null : (
          <div className="risk-card-fact" data-risk-card-field="level">
            <dt>等级</dt>
            <dd>{level}</dd>
          </div>
        )}
      </dl>
      {actions === undefined || actions.length === 0 ? null : (
        <div className="risk-card-actions">{actions}</div>
      )}
      <div className="risk-card-technical" data-risk-card-technical="true">
        <TechnicalDetails
          items={[
            { label: "记录号", value: subject.entityId },
            { label: "版本", value: subject.versionId },
          ]}
        />
      </div>
    </article>
  );
}
