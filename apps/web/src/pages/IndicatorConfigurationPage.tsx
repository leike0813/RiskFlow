import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useEngineering } from "../api/engineering";
import { AssessmentConfigurationImport } from "./AssessmentConfigurationImport";
import { Card } from "../components/Card";
import { TechnicalDetails } from "../components/TechnicalDetails";
import type { AxisScoringStrategyView, GovernanceBodyView } from "../api/operations";
import {
  GovernanceCatalogSection,
  GovernanceStats,
  INDICATOR_CONFIGURATION_LABELS_V1,
  INDICATOR_CONFIGURATION_TYPES_V1,
  KNOWLEDGE_ROUTE_TITLES_V1,
} from "./knowledgeShared";
import { GovernanceGroupNav } from "./GovernanceGroupNav";
import "./governance.css";

const ORIGIN_LABEL: Record<string, string> = {
  "source-field": "资料字段",
  "monitoring-value": "监测读数",
  "monitoring-feature": "监测特征",
};

const METRIC_LABEL: Record<string, string> = {
  value: "原始读数",
  "short-term-slope": "短期斜率",
  acceleration: "加速度",
  "dominant-frequency": "主频",
  "anomaly-score": "异常评分",
};

const COMPARISON_LABEL: Record<string, string> = {
  gt: ">",
  gte: "≥",
  lt: "<",
  lte: "≤",
};

const JOINT_TRIGGER_LABEL: Record<string, string> = {
  "all-of": "全部监测阈值同时满足",
  "any-of": "任一监测阈值满足",
  "at-least": "至少达到指定数量的监测阈值",
};

const strategyText = (axis: AxisScoringStrategyView): string =>
  axis.kind === "weighted-average"
    ? `加权平均${axis.rounding === undefined ? "" : ` · 保留 ${axis.rounding.decimalScale} 位小数`}`
    : "取各指标最大分值";

export default function IndicatorConfigurationPage() {
  const [params] = useSearchParams();
  const { selector } = useEngineering();
  const [refresh, setRefresh] = useState(0);
  const catalog =
    params.get("allScopes") !== "1" &&
    ![
      "definitionType",
      "entry",
      "release",
      "releaseVersion",
      "knowledgeRevision",
      "knowledgeRevisionVersion",
      "lifecycleStatus",
    ].some((key) => params.has(key));
  return (
    <>
      <div className="page">
        <header className="page-header">
          <div>
            <h1 className="page-title">{KNOWLEDGE_ROUTE_TITLES_V1["/knowledge/indicators"]}</h1>
            <p className="page-subtitle">指标、字段映射、权重、评分策略与两类阈值</p>
          </div>
        </header>

        <GovernanceGroupNav groupId="governance-mechanism" />
        <nav className="rf-subtabs" aria-label="指标与量化配置分节">
          {INDICATOR_CONFIGURATION_TYPES_V1.map((definitionType) => (
            <a key={definitionType} className="rf-subtab" href={`#config-${definitionType}`}>
              {INDICATOR_CONFIGURATION_LABELS_V1[definitionType]}
            </a>
          ))}
        </nav>
        {catalog && (
          <AssessmentConfigurationImport
            key={selector.projectId}
            onSaved={() => setRefresh((n) => n + 1)}
          />
        )}

        {INDICATOR_CONFIGURATION_TYPES_V1.map((definitionType) => (
          <section
            key={definitionType + refresh}
            id={`config-${definitionType}`}
            className="gov-section"
            data-config-section={definitionType}
          >
            <GovernanceCatalogSection
              definitionType={definitionType}
              title={INDICATOR_CONFIGURATION_LABELS_V1[definitionType]}
              emptyMessage={`当前工程尚无已发布${INDICATOR_CONFIGURATION_LABELS_V1[definitionType]}`}
              allowedDefinitionTypes={INDICATOR_CONFIGURATION_TYPES_V1}
              renderBody={(body: GovernanceBodyView) => <ConfigurationBody body={body} />}
            />
          </section>
        ))}
      </div>
    </>
  );
}

export function ConfigurationBody({ body }: { readonly body: GovernanceBodyView }) {
  switch (body.definitionType) {
    case "indicator-system": {
      const probability = body.indicators.filter(
        (item) => item.indicatorType === "发生可能性评估指标",
      ).length;
      const consequence = body.indicators.filter(
        (item) => item.indicatorType === "后果严重性评估指标",
      ).length;
      return (
        <div className="gov-section-body">
          <GovernanceStats
            items={[
              { label: "指标项", value: body.indicators.length },
              { label: "指标分组", value: new Set(body.indicators.map((item) => item.group)).size },
              { label: "可能性指标", value: probability },
              { label: "严重性指标", value: consequence },
            ]}
          />
          <ul className="gov-entry-list">
            {body.indicators.map((indicator) => (
              <li key={indicator.indicatorId} className="gov-entry-item">
                <div className="gov-entry-head">
                  <span className="gov-entry-title">{indicator.name ?? indicator.indicatorId}</span>
                  <span>
                    {indicator.group} · {indicator.indicatorType}
                  </span>
                </div>
                <div className="gov-field-grid">
                  <div className="gov-field">
                    <div className="gov-field-label">规范单位</div>
                    <div>{indicator.canonicalUnit ?? "不适用"}</div>
                  </div>
                  <div className="gov-field">
                    <div className="gov-field-label">量化区间</div>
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
          <TechnicalDetails
            items={body.indicators.flatMap((indicator) => [
              { label: indicator.group, value: indicator.indicatorId },
              {
                label: "量化区间",
                value: `${indicator.quantizationIntervalRef.entityId}@${indicator.quantizationIntervalRef.versionId}`,
              },
            ])}
          />
        </div>
      );
    }
    case "indicator-field-mapping":
      return (
        <div className="gov-section-body">
          <GovernanceStats
            items={[
              { label: "字段映射", value: body.mappings.length },
              {
                label: "需换算单位",
                value: body.mappings.filter((item) => item.conversion.kind === "affine").length,
              },
            ]}
          />
          <ul className="gov-entry-list">
            {body.mappings.map((mapping) => (
              <li key={mapping.mappingId} className="gov-entry-item">
                <div className="gov-entry-head">
                  <span className="gov-entry-title">字段映射</span>
                  <span className="kme-field-value">{mapping.targetIndicatorId}</span>
                </div>
                <div className="gov-field-grid">
                  <div className="gov-field">
                    <div className="gov-field-label">来源</div>
                    <div>{ORIGIN_LABEL[mapping.origin.kind] ?? "其他来源"}</div>
                    {mapping.origin.kind === "source-field" ? (
                      <div>
                        {mapping.origin.documentType ?? "—"} ·{" "}
                        {mapping.origin.fieldPath?.join(" / ") ?? "—"}
                      </div>
                    ) : (
                      <div>
                        {mapping.origin.monitoringIndicator ?? "—"}
                        {mapping.origin.metric === undefined
                          ? ""
                          : ` · ${METRIC_LABEL[mapping.origin.metric] ?? "监测特征"}`}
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
                    <div>
                      {mapping.conversion.kind === "affine"
                        ? `× ${mapping.conversion.scale} + ${mapping.conversion.offset}`
                        : "单位一致，无需换算"}
                    </div>
                  </div>
                </div>
                <TechnicalDetails
                  items={[
                    { label: "字段映射", value: mapping.mappingId },
                    { label: "目标指标", value: mapping.targetIndicatorId },
                    ...(mapping.origin.kind === "source-field"
                      ? []
                      : mapping.origin.parameterCode === undefined
                        ? []
                        : [{ label: "参数编码", value: mapping.origin.parameterCode }]),
                  ]}
                />
              </li>
            ))}
          </ul>
        </div>
      );
    case "weight-set":
      return (
        <div className="gov-section-body">
          <GovernanceStats
            items={[
              { label: "可能性指标", value: body.weightSet.possibilityWeights.length },
              { label: "后果指标", value: body.weightSet.consequenceWeights.length },
            ]}
          />
          <div className="gov-wide-table">
            <Card title="可能性权重">
              <WeightTable weights={body.weightSet.possibilityWeights} />
            </Card>
            <Card title="后果权重">
              <WeightTable weights={body.weightSet.consequenceWeights} />
            </Card>
          </div>
          <TechnicalDetails
            items={[
              {
                label: "权重集",
                value: `${body.weightSet.weightSetId}@${body.weightSet.weightSetVersion}`,
              },
              {
                label: "权重来源",
                value: `${body.weightSet.sourceRef.entityId}@${body.weightSet.sourceRef.versionId}`,
              },
              ...body.weightSet.possibilityWeights.map((weight) => ({
                label: "可能性权重",
                value: `${weight.indicatorId} · ${weight.basisPoints}`,
              })),
              ...body.weightSet.consequenceWeights.map((weight) => ({
                label: "后果权重",
                value: `${weight.indicatorId} · ${weight.basisPoints}`,
              })),
            ]}
          />
        </div>
      );
    case "scoring-strategy":
      return (
        <div className="gov-section-body">
          <div className="gov-field-grid">
            <StrategyAxis title="可能性轴" axis={body.strategy.possibility} />
            <StrategyAxis title="后果轴" axis={body.strategy.consequence} />
          </div>
          <TechnicalDetails
            items={[
              ...(body.strategy.possibility.weightSetRef === undefined
                ? []
                : [
                    {
                      label: "可能性权重集",
                      value: `${body.strategy.possibility.weightSetRef.entityId}@${body.strategy.possibility.weightSetRef.versionId}`,
                    },
                  ]),
              ...(body.strategy.consequence.weightSetRef === undefined
                ? []
                : [
                    {
                      label: "后果权重集",
                      value: `${body.strategy.consequence.weightSetRef.entityId}@${body.strategy.consequence.weightSetRef.versionId}`,
                    },
                  ]),
            ]}
          />
        </div>
      );
    case "risk-acceptance-threshold":
      return (
        <div className="gov-section-body">
          <GovernanceStats items={[{ label: "可接受阈值", value: body.thresholds.length }]} />
          <ul className="gov-entry-list">
            {body.thresholds.map((threshold, index) => (
              <li key={threshold.thresholdId} className="gov-entry-item">
                <div className="gov-entry-head">
                  <span className="gov-entry-title">可接受阈值 {index + 1}</span>
                  <span>最高可接受等级 {threshold.maximumAcceptedLevelId}</span>
                </div>
                <div className="gov-field-grid">
                  <div className="gov-field">
                    <div className="gov-field-label">适用条件</div>
                    <div>{conditionText(threshold.applicabilityConditions)}</div>
                  </div>
                </div>
                <TechnicalDetails
                  items={[{ label: "最高可接受等级", value: threshold.maximumAcceptedLevelId }]}
                />
              </li>
            ))}
          </ul>
          <TechnicalDetails
            items={[
              {
                label: "风险矩阵",
                value: `${body.riskMatrixRef.entityId}@${body.riskMatrixRef.versionId}`,
              },
              ...body.thresholds.map((threshold) => ({
                label: "阈值",
                value: threshold.thresholdId,
              })),
            ]}
          />
        </div>
      );
    case "monitoring-warning-threshold":
      return (
        <div className="gov-section-body">
          <GovernanceStats items={[{ label: "监测预警阈值", value: body.thresholds.length }]} />
          <ul className="gov-entry-list">
            {body.thresholds.map((threshold) => (
              <li key={threshold.thresholdId} className="gov-entry-item">
                <div className="gov-entry-head">
                  <span className="gov-entry-title">{threshold.monitoringIndicator}</span>
                  <span>{METRIC_LABEL[threshold.metric] ?? "监测特征"}</span>
                  {threshold.unit !== undefined && <span>单位 {threshold.unit}</span>}
                </div>
                <div className="gov-field">
                  <div className="gov-field-label">越限判据</div>
                  <div>
                    {COMPARISON_LABEL[threshold.comparison.operator] ??
                      threshold.comparison.operator}{" "}
                    {threshold.comparison.boundary === undefined
                      ? ` [${threshold.comparison.lower ?? "—"}, ${threshold.comparison.upper ?? "—"}]`
                      : ` ${threshold.comparison.boundary}`}
                  </div>
                </div>
                <div>预警等级 {threshold.warningLevelId}</div>
              </li>
            ))}
          </ul>
          <TechnicalDetails
            items={[
              {
                label: "风险矩阵",
                value: `${body.riskMatrixRef.entityId}@${body.riskMatrixRef.versionId}`,
              },
              ...body.thresholds.flatMap((threshold) => [
                { label: "阈值", value: threshold.thresholdId },
                { label: "参数编码", value: threshold.parameterCode },
              ]),
            ]}
          />
        </div>
      );
    case "joint-trigger-policy":
      return (
        <div className="gov-section-body">
          <GovernanceStats items={[{ label: "联合触发规则", value: body.rules.length }]} />
          <ul className="gov-entry-list">
            {body.rules.map((rule, index) => (
              <li key={rule.ruleId} className="gov-entry-item">
                <div className="gov-entry-head">
                  <span className="gov-entry-title">联合触发规则 {index + 1}</span>
                  <span>{JOINT_TRIGGER_LABEL[rule.operator] ?? "联合触发"}</span>
                  {rule.count !== undefined && <span>至少 {rule.count} 项</span>}
                </div>
                <div className="gov-field-grid">
                  <div className="gov-field">
                    <div className="gov-field-label">适用条件</div>
                    <div>{conditionText(rule.applicabilityConditions)}</div>
                  </div>
                </div>
                <TechnicalDetails
                  items={[
                    { label: "联合触发规则", value: rule.ruleId },
                    ...rule.monitoringThresholdIds.map((thresholdId) => ({
                      label: "关联监测阈值",
                      value: thresholdId,
                    })),
                  ]}
                />
              </li>
            ))}
          </ul>
        </div>
      );
    case "forecast-policy":
      return (
        <ul className="gov-entry-list">
          {body.policies.map((policy) => (
            <li key={policy.policyId} className="gov-entry-item">
              <strong>{policy.targetIndicatorId}</strong>
              <div>
                {
                  {
                    "historical-statistics": "历史统计",
                    "monitoring-trend": "监测趋势",
                    "mechanism-model": "机理模型",
                  }[policy.method]
                }{" "}
                · 预测 {policy.horizonSteps} 步 · {policy.unit}
              </div>
              <div>输入指标 {policy.inputIndicatorIds.join("、")}</div>
              <TechnicalDetails
                items={[
                  { label: "策略", value: policy.policyId },
                  {
                    label: "方法配置",
                    value: `${policy.requiredRef.entityId}@${policy.requiredRef.versionId}`,
                  },
                ]}
              />
            </li>
          ))}
        </ul>
      );
    case "deviation-policy":
      return (
        <ul className="gov-entry-list">
          {body.policies.map((policy) => (
            <li key={policy.policyId} className="gov-entry-item">
              <strong>
                {
                  {
                    absolute: "绝对偏差",
                    relative: "相对偏差",
                    "risk-level-step": "风险等级变化",
                  }[policy.basis]
                }
              </strong>
              <div>
                {policy.basis === "risk-level-step"
                  ? `相差 ${policy.levelStep} 级`
                  : `阈值 ${policy.threshold}`}
              </div>
              {policy.basis === "relative" && <div>最小基准 {policy.minimumBaseline}</div>}
              <div>所需证据 {policy.evidenceRequirements.join("、")}</div>
              <TechnicalDetails
                items={[
                  { label: "策略", value: policy.policyId },
                  ...(policy.basis === "risk-level-step"
                    ? [
                        {
                          label: "风险矩阵",
                          value: `${policy.riskMatrixRef.entityId}@${policy.riskMatrixRef.versionId}`,
                        },
                      ]
                    : []),
                ]}
              />
            </li>
          ))}
        </ul>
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
      <div>{strategyText(axis)}</div>
    </div>
  );
}

/** 权重表：展示可视化权重占比条与精确百分比，指标名称未登记时保留指标引用。 */
function WeightTable({
  weights,
}: {
  readonly weights: readonly { readonly indicatorId: string; readonly basisPoints: number }[];
}) {
  return (
    <div className="rf-table-wrap">
      <table className="data-table">
        <thead>
          <tr>
            <th>指标</th>
            <th>占比分布</th>
            <th className="gov-num">权重</th>
          </tr>
        </thead>
        <tbody>
          {weights.map((weight) => {
            const percent = Math.max(0, Math.min(100, weight.basisPoints / 100));
            return (
              <tr key={weight.indicatorId}>
                <td>{weight.indicatorId}</td>
                <td style={{ minWidth: 140 }}>
                  <div
                    className="rf-weight-bar"
                    role="progressbar"
                    aria-valuenow={percent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`${weight.indicatorId} 权重占比 ${percent}%`}
                  >
                    <div className="rf-weight-fill" style={{ width: `${percent}%` }} />
                  </div>
                </td>
                <td className="gov-num mono">{weight.basisPoints / 100}%</td>
              </tr>
            );
          })}
        </tbody>
      </table>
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
