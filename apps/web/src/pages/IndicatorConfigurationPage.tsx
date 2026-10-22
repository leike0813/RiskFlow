import AppShell from "../components/AppShell";
import { Card } from "../components/Card";
import { SectionTabs } from "../components/SectionTabs";
import { VersionTag } from "../components/VersionTag";
import { useEngineering } from "../api/engineering";
import type { AxisScoringStrategyView, GovernanceBodyView } from "../api/operations";
import {
  GovernanceCatalogSection,
  INDICATOR_CONFIGURATION_LABELS_V1,
  INDICATOR_CONFIGURATION_TYPES_V1,
  KNOWLEDGE_ROUTE_TITLES_V1,
  knowledgeTabs,
} from "./knowledgeShared";
import "./governance.css";

/**
 * 指标体系与量化标准：七类配置各自独立读取与呈现。
 *
 * 两类阈值分别成区：风险可接受阈值不会变成监测阈值默认值；量化区间引用保留领域身份，
 * 不改名称也不换当前版本。页面只读，不新建发布流程。
 */
export default function IndicatorConfigurationPage() {
  const { selector } = useEngineering();

  return (
    <AppShell
      activeNav="knowledge"
      agentContext={selector.projectId === null ? [] : [selector.projectId]}
    >
      <div className="page">
        <header className="page-header">
          <div>
            <h1 className="page-title">{KNOWLEDGE_ROUTE_TITLES_V1["/knowledge/indicators"]}</h1>
            <p className="page-subtitle">指标、映射、权重、评分策略与两类阈值的精确版本（只读）</p>
          </div>
        </header>

        <SectionTabs items={knowledgeTabs} />

        {INDICATOR_CONFIGURATION_TYPES_V1.map((definitionType) => (
          <div key={definitionType} className="gov-section">
            <GovernanceCatalogSection
              definitionType={definitionType}
              title={INDICATOR_CONFIGURATION_LABELS_V1[definitionType]}
              emptyMessage={`当前工程尚无已发布${INDICATOR_CONFIGURATION_LABELS_V1[definitionType]}`}
              allowedDefinitionTypes={INDICATOR_CONFIGURATION_TYPES_V1}
              renderBody={(body: GovernanceBodyView) => <ConfigurationBody body={body} />}
            />
          </div>
        ))}
      </div>
    </AppShell>
  );
}

/** 七类配置的正文呈现：配置头与各自身份字段都来自所选精确版本。 */
function ConfigurationBody({ body }: { readonly body: GovernanceBodyView }) {
  switch (body.definitionType) {
    case "indicator-system":
      return (
        <div className="gov-section-body">
          <ConfigurationHeader body={body} />
          <ul className="gov-entry-list">
            {body.indicators.map((indicator) => (
              <li key={indicator.indicatorId} className="gov-entry-item">
                <div className="gov-entry-head">
                  <span className="gov-entry-title">{indicator.indicatorId}</span>
                  <span>{indicator.indicatorType}</span>
                  <span>{indicator.group}</span>
                  <span>{indicator.valueKind}</span>
                </div>
                <div className="gov-field-grid">
                  <div className="gov-field">
                    <div className="gov-field-label">规范单位</div>
                    <div>{indicator.canonicalUnit ?? "不适用"}</div>
                  </div>
                  <div className="gov-field">
                    <div className="gov-field-label">量化区间引用</div>
                    <div className="mono">
                      {indicator.quantizationIntervalRef.entityId}@
                      {indicator.quantizationIntervalRef.versionId}
                    </div>
                    {/* 量化区间没有独立登记正文：保留原引用并如实说明无已登记关联，不提供假跳转。 */}
                    <div className="kme-empty">无已登记关联的量化区间正文</div>
                  </div>
                  <div className="gov-field">
                    <div className="gov-field-label">适用条件</div>
                    <div>{conditionText(indicator.applicabilityConditions)}</div>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      );
    case "indicator-field-mapping":
      return (
        <div className="gov-section-body">
          <ConfigurationHeader body={body} />
          <ul className="gov-entry-list">
            {body.mappings.map((mapping) => (
              <li key={mapping.mappingId} className="gov-entry-item">
                <div className="gov-entry-head">
                  <span className="gov-entry-title">{mapping.mappingId}</span>
                  <span className="mono">→ {mapping.targetIndicatorId}</span>
                </div>
                <div className="gov-field-grid">
                  <div className="gov-field">
                    <div className="gov-field-label">来源</div>
                    <div className="mono">{mapping.origin.kind}</div>
                    {mapping.origin.kind === "source-field" ? (
                      <div className="mono">
                        {mapping.origin.documentType ?? "—"} ·{" "}
                        {mapping.origin.fieldPath?.join(" / ") ?? "—"}
                      </div>
                    ) : (
                      <div>
                        {mapping.origin.monitoringIndicator ?? "—"} ·{" "}
                        {mapping.origin.parameterCode ?? "—"} · {mapping.origin.metric ?? "—"}
                      </div>
                    )}
                  </div>
                  <div className="gov-field">
                    <div className="gov-field-label">单位</div>
                    <div>
                      {mapping.sourceUnit} → {mapping.targetUnit}
                    </div>
                  </div>
                  <div className="gov-field">
                    <div className="gov-field-label">换算</div>
                    <div className="mono">
                      {mapping.conversion.kind}
                      {mapping.conversion.kind === "affine"
                        ? ` × ${mapping.conversion.scale ?? "—"} + ${mapping.conversion.offset ?? "—"}`
                        : ""}
                    </div>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      );
    case "weight-set":
      return (
        <div className="gov-section-body">
          <ConfigurationHeader body={body} />
          <div className="gov-field-grid">
            <div className="gov-field">
              <div className="gov-field-label">权重集</div>
              <div>
                {body.weightSet.weightSetId}@{body.weightSet.weightSetVersion}
              </div>
            </div>
            <div className="gov-field">
              <div className="gov-field-label">来源</div>
              <div className="mono">
                {body.weightSet.sourceRef.entityId}@{body.weightSet.sourceRef.versionId}
              </div>
            </div>
          </div>
          <div className="gov-wide-table">
            <Card title="可能性权重">
              <ul className="gov-entry-list">
                {body.weightSet.possibilityWeights.map((weight) => (
                  <li key={weight.indicatorId} className="gov-entry-item">
                    <span className="mono">{weight.indicatorId}</span>{" "}
                    <span>{weight.basisPoints}</span>
                  </li>
                ))}
              </ul>
            </Card>
            <Card title="后果权重">
              <ul className="gov-entry-list">
                {body.weightSet.consequenceWeights.map((weight) => (
                  <li key={weight.indicatorId} className="gov-entry-item">
                    <span className="mono">{weight.indicatorId}</span>{" "}
                    <span>{weight.basisPoints}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </div>
      );
    case "scoring-strategy":
      return (
        <div className="gov-section-body">
          <ConfigurationHeader body={body} />
          <div className="gov-field-grid">
            <StrategyAxis title="可能性轴" axis={body.strategy.possibility} />
            <StrategyAxis title="后果轴" axis={body.strategy.consequence} />
          </div>
        </div>
      );
    case "risk-acceptance-threshold":
      return (
        <div className="gov-section-body">
          <ConfigurationHeader body={body} />
          <div className="gov-field">
            <div className="gov-field-label">风险矩阵</div>
            <div className="mono">
              {body.riskMatrixRef.entityId}@{body.riskMatrixRef.versionId}
            </div>
          </div>
          <ul className="gov-entry-list">
            {body.thresholds.map((threshold) => (
              <li key={threshold.thresholdId} className="gov-entry-item">
                <div className="gov-entry-head">
                  <span className="gov-entry-title">{threshold.thresholdId}</span>
                  <span>最高可接受等级 {threshold.maximumAcceptedLevelId}</span>
                </div>
                <div className="gov-field-grid">
                  <div className="gov-field">
                    <div className="gov-field-label">适用条件</div>
                    <div>{conditionText(threshold.applicabilityConditions)}</div>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      );
    case "monitoring-warning-threshold":
      return (
        <div className="gov-section-body">
          <ConfigurationHeader body={body} />
          <div className="gov-field">
            <div className="gov-field-label">风险矩阵</div>
            <div className="mono">
              {body.riskMatrixRef.entityId}@{body.riskMatrixRef.versionId}
            </div>
          </div>
          <ul className="gov-entry-list">
            {body.thresholds.map((threshold) => (
              <li key={threshold.thresholdId} className="gov-entry-item">
                <div className="gov-entry-head">
                  <span className="gov-entry-title">{threshold.thresholdId}</span>
                  <span>{threshold.monitoringIndicator}</span>
                  <span className="mono">{threshold.parameterCode}</span>
                  <span>{threshold.metric}</span>
                  <span>{threshold.unit}</span>
                </div>
                <div className="gov-field">
                  <div className="gov-field-label">越限判据</div>
                  <div className="mono">
                    {threshold.comparison.operator}
                    {threshold.comparison.boundary === undefined
                      ? ` [${threshold.comparison.lower ?? "—"}, ${threshold.comparison.upper ?? "—"}]`
                      : ` ${threshold.comparison.boundary}`}
                  </div>
                </div>
                <div>预警等级 {threshold.warningLevelId}</div>
              </li>
            ))}
          </ul>
        </div>
      );
    case "joint-trigger-policy":
      return (
        <div className="gov-section-body">
          <ConfigurationHeader body={body} />
          <ul className="gov-entry-list">
            {body.rules.map((rule) => (
              <li key={rule.ruleId} className="gov-entry-item">
                <div className="gov-entry-head">
                  <span className="gov-entry-title">{rule.ruleId}</span>
                  <span className="mono">{rule.operator}</span>
                  {rule.count !== undefined && <span>命中 {rule.count}</span>}
                </div>
                <div className="gov-field-grid">
                  <div className="gov-field">
                    <div className="gov-field-label">监测阈值</div>
                    <div className="mono">{rule.monitoringThresholdIds.join("、")}</div>
                  </div>
                  <div className="gov-field">
                    <div className="gov-field-label">适用条件</div>
                    <div>{conditionText(rule.applicabilityConditions)}</div>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      );
    default:
      return null;
  }
}

/** 评分策略单轴：加权平均必须带权重集引用与取整口径，最大值为单一维度。 */
function StrategyAxis({
  title,
  axis,
}: {
  readonly title: string;
  readonly axis: AxisScoringStrategyView;
}) {
  return (
    <div className="gov-field">
      <div className="gov-field-label">{title}</div>
      <div className="mono">{axis.kind}</div>
      {axis.weightSetRef !== undefined && (
        <div className="mono">
          {axis.weightSetRef.entityId}@{axis.weightSetRef.versionId}
        </div>
      )}
      {axis.rounding !== undefined && (
        <div>
          取整：{axis.rounding.mode} · {axis.rounding.decimalScale} 位小数
        </div>
      )}
    </div>
  );
}

/** 适用条件按原维度/取值逐条呈现，未登记不补默认值。 */
function conditionText(
  conditions: readonly { readonly dimension: string; readonly values: readonly string[] }[],
): string {
  return conditions.length === 0
    ? "无登记"
    : conditions
        .map((condition) => `${condition.dimension}：${condition.values.join("、")}`)
        .join("；");
}

/** 配置头：原包所属工程修订与配置兼容集合身份。 */
function ConfigurationHeader({
  body,
}: {
  readonly body: Extract<GovernanceBodyView, { readonly header: unknown }>;
}) {
  return (
    <div className="gov-field-grid">
      <div className="gov-field">
        <div className="gov-field-label">工程修订</div>
        <VersionTag>
          {body.header.projectRevisionRef.reference.entityId}@
          {body.header.projectRevisionRef.reference.versionId}
        </VersionTag>
      </div>
      <div className="gov-field">
        <div className="gov-field-label">配置集合</div>
        <VersionTag>
          {body.header.configurationSetRef.entityId}@{body.header.configurationSetRef.versionId}
        </VersionTag>
      </div>
    </div>
  );
}
