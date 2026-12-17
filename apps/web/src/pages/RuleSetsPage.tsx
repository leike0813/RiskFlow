import { pages } from "../app/pageAddressTable.js";
import { AssociatedObjects } from "../components/AssociatedObjects";
import { DataTable, type DataTableColumn } from "../components/DataTable";
import { EvidenceLink } from "../components/EvidenceLink";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { useProjectPath } from "../api/engineering";
import { useSearchParams } from "react-router-dom";
import type {
  GovernanceBodyView,
  GradeIntervalView,
  ScoringRuleBindingView,
  ScoringRuleMemberView,
  ScoringRuleView,
  ScoringThresholdView,
} from "../api/operations";
import {
  GovernanceCatalogSection,
  GovernanceStats,
  RULE_DEFINITION_TYPES_V1,
} from "./knowledgeShared";
import { GovernanceGroupNav } from "./GovernanceGroupNav";
import "./RuleSetsPage.css";

const ruleTypeLabel = (type: string): string =>
  type === "applicable-rule-set" ? "适用规则集" : "结构化评分规则";

const thresholdText = (thresholds: readonly ScoringThresholdView[]): string =>
  thresholds
    .map((threshold) => {
      const operator =
        threshold.operator === "lte"
          ? "≤"
          : threshold.operator === "lt"
            ? "<"
            : threshold.operator === "gte"
              ? "≥"
              : threshold.operator === "gt"
                ? ">"
                : threshold.operator === "eq"
                  ? "="
                  : "介于";
      const range =
        threshold.upperValue === undefined
          ? String(threshold.value)
          : `${String(threshold.value)}～${String(threshold.upperValue)}`;
      return `${operator} ${range}：${threshold.score} 分`;
    })
    .join("；");

const intervalText = (intervals: readonly GradeIntervalView[]): string =>
  intervals
    .map((interval) => {
      if (interval.lowerBound === undefined && interval.upperBound === undefined) {
        return "评分不限";
      }
      if (interval.lowerBound === undefined) {
        return `评分 ≤ ${interval.upperBound}`;
      }
      if (interval.upperBound === undefined) {
        return `评分 > ${interval.lowerBound}`;
      }
      return `${interval.lowerBound} < 评分 ≤ ${interval.upperBound}`;
    })
    .join("；");

const REVIEW_STATUS_LABEL: Record<string, string> = {
  published: "已发布",
  pending: "待复核",
  approved: "已复核",
  rejected: "复核未通过",
};

type CompiledScoringRuleBinding = Extract<
  ScoringRuleBindingView,
  { readonly kind: "project-rule-compilation" }
>;
type ScoringEvidenceReference = CompiledScoringRuleBinding["evidenceReferences"][number];

const referenceText = (reference: { readonly entityId: string; readonly versionId: string }) =>
  `${reference.entityId}@${reference.versionId}`;

const scoringLocatorText = (locator: ScoringRuleView["evidenceLocator"]): string =>
  "kind" in locator
    ? `条款 ${locator.clauseId}（清单 ${referenceText(locator.clauseInventoryRef)}）`
    : `资料段 ${locator.sourceSegmentId}`;

const scoringEvidenceText = (evidence: ScoringEvidenceReference): string => {
  if (!("kind" in evidence)) {
    return `资料 ${referenceText(evidence.sourceVersion)} · 段 ${evidence.locator.sourceSegmentId}`;
  }
  switch (evidence.kind) {
    case "project-rule-clause":
      return `条款 ${evidence.clauseId}（清单 ${referenceText(evidence.clauseInventoryRef)}）`;
    case "file":
      return `资料 ${referenceText(evidence.originalRef.reference)} · 解析 ${referenceText(evidence.parseResultRef.reference)} · 段 ${evidence.locator.sourceSegmentId}`;
    case "manual":
      return `人工记录 ${evidence.recordKey}（交付 ${referenceText(evidence.deliveryRef.reference)}）`;
    case "interface":
      return `接口 ${referenceText(evidence.sourceRef)} · 记录 ${evidence.recordKey}（交付 ${referenceText(evidence.deliveryRef.reference)}）`;
  }
};

function ScoringRuleEvidence({ member }: { readonly member: ScoringRuleMemberView }) {
  const { binding } = member;
  if (!("kind" in binding)) {
    return (
      <>
        {binding.evidenceReferences.slice(0, 2).map((reference) => (
          <EvidenceLink
            key={reference.sourceSegmentId}
            segmentId={reference.sourceSegmentId}
            sourceVersionRef={reference.sourceVersionRef}
            referencedBy={member.rule.ruleId}
          />
        ))}
      </>
    );
  }
  return (
    <div className="krs-thresholds" data-scoring-binding="project-rule-compilation">
      <div>规则定位：{scoringLocatorText(member.rule.evidenceLocator)}</div>
      <div>编制来源：{binding.sourceIds.join("、")}</div>
      <div>条款清单：{referenceText(binding.clauseInventoryRef)}</div>
      {binding.evidenceReferences.map((evidence, index) => (
        <div key={`${scoringEvidenceText(evidence)}:${index}`}>{scoringEvidenceText(evidence)}</div>
      ))}
    </div>
  );
}

const scoringRuleColumns: DataTableColumn[] = [
  {
    key: "indicatorName",
    title: "指标项",
    width: 160,
    render: (row) => String(row.indicatorName ?? row.indicatorItem),
  },
  {
    key: "applicability",
    title: "适用条件",
    render: (row) => {
      const applicability = row.applicability as {
        constructionMethod: string[];
        stratumCondition: string[];
        engineeringStage: string[];
      };
      return [
        ...applicability.constructionMethod,
        ...applicability.stratumCondition,
        ...applicability.engineeringStage,
      ].join("、");
    },
  },
  {
    key: "reviewStatus",
    title: "审核状态",
    width: 110,
    render: (row) => <span>{REVIEW_STATUS_LABEL[row.reviewStatus as string] ?? "待复核"}</span>,
  },
  {
    key: "ruleVersion",
    title: "规则版本",
    width: 130,
    render: (row) => {
      const version = row.ruleVersion as { entityId: string; versionId: string };
      return (
        <TechnicalDetails
          items={[{ label: "规则版本", value: `${version.entityId}@${version.versionId}` }]}
        />
      );
    },
  },
  {
    key: "ruleDetail",

    title: "阈值·区间·例外",
    render: (row) => {
      const detail = row.ruleDetail as {
        readonly scoringThresholds: readonly ScoringThresholdView[];
        readonly gradeIntervals: readonly GradeIntervalView[];
        readonly exceptionClauses: readonly string[];
      };
      const parts = [
        thresholdText(detail.scoringThresholds),
        intervalText(detail.gradeIntervals),
        detail.exceptionClauses.length > 0
          ? `例外：${detail.exceptionClauses.join("、")}`
          : "无例外",
      ].filter((part) => part.length > 0);
      return (
        <>
          <span className="krs-thresholds">{parts.join("；")}</span>
          <TechnicalDetails
            items={detail.gradeIntervals.map((interval, index) => ({
              label: `评分区间 ${index + 1} 的等级`,
              value: interval.grade,
            }))}
          />
        </>
      );
    },
  },
  {
    key: "evidenceReferences",

    title: "来源与证据",
    width: 220,
    render: (row) => {
      const member = row.member as ScoringRuleMemberView;
      return <ScoringRuleEvidence member={member} />;
    },
  },
];

export default function RuleSetsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const projectPath = useProjectPath();
  // 规则页的正文类型只有两类；精确选择与类型成套，不同时拼两套正文身份。
  const selectedType = searchParams.get("definitionType") ?? "structured-scoring-rule";

  return (
    <>
      <div className="page">
        <header className="page-header">
          <div>
            <h1 className="page-title">评分规则</h1>
            <p className="page-subtitle">结构化评分规则与适用规则集精确版本</p>
          </div>
          <a className="rf-btn rf-btn--sm" href={projectPath(pages.F6.path + "/rules")}>
            工程规则编制
          </a>
        </header>

        <GovernanceGroupNav groupId="governance-mechanism" />

        <div className="rf-subtabs" role="tablist" aria-label="评分规则类型">
          {RULE_DEFINITION_TYPES_V1.map((type) => (
            <button
              key={type}
              type="button"
              role="tab"
              aria-selected={selectedType === type}
              className="rf-subtab"
              onClick={() => {
                if (type === selectedType) return;
                const next = new URLSearchParams(searchParams);
                next.set("definitionType", type);
                // 换正文类型即换选择上下文：旧成套引用与条目不再匹配，清空而非回落。
                for (const key of [
                  "release",
                  "releaseVersion",
                  "knowledgeRevision",
                  "knowledgeRevisionVersion",
                  "entry",
                ]) {
                  next.delete(key);
                }
                setSearchParams(next);
              }}
            >
              {ruleTypeLabel(type)}
            </button>
          ))}
        </div>

        <GovernanceCatalogSection
          definitionType={selectedType}
          title={ruleTypeLabel(selectedType)}
          emptyMessage={`当前筛选下没有${ruleTypeLabel(selectedType)}定义`}
          allowedDefinitionTypes={RULE_DEFINITION_TYPES_V1}
          basePath="/knowledge/rules"
          renderBody={(body: GovernanceBodyView, ref) => (
            <>
              <RuleBody body={body} published={ref.kind === "knowledge-release"} />
              {ref.kind === "knowledge-release" && <AssociatedObjects subjectRef={ref} />}
            </>
          )}
        />
      </div>
    </>
  );
}

/** 当前发布与历史精确版本共用同一正文呈现：字段、成员、筛选决定与快照都不省略。 */
export function RuleBody({
  body,
  published = false,
}: {
  readonly body: GovernanceBodyView;
  readonly published?: boolean;
}) {
  switch (body.definitionType) {
    case "structured-scoring-rule":
      return (
        <>
          <GovernanceStats
            items={[
              { label: "成员规则", value: body.members.length },
              ...(published
                ? []
                : [
                    {
                      label: "已复核",
                      value: body.members.filter((item) => item.rule.reviewStatus === "approved")
                        .length,
                    },
                    {
                      label: "待复核",
                      value: body.members.filter((item) => item.rule.reviewStatus === "pending")
                        .length,
                    },
                  ]),
              {
                label: "例外条款",
                value: body.members.reduce(
                  (sum, item) => sum + item.rule.exceptionClauses.length,
                  0,
                ),
              },
            ]}
          />
          <DataTable
            columns={scoringRuleColumns}
            rows={body.members.map((member, index) => ({
              ruleId: member.rule.ruleId,
              indicatorItem: member.rule.indicatorItem,
              indicatorName: member.indicatorName ?? `指标 ${index + 1}（名称未登记）`,
              applicability: member.rule.applicability,
              reviewStatus: published ? "published" : member.rule.reviewStatus,
              ruleVersion: member.rule.ruleVersion,
              ruleDetail: {
                scoringThresholds: member.rule.scoringThresholds,
                gradeIntervals: member.rule.gradeIntervals,
                exceptionClauses: member.rule.exceptionClauses,
              },
              member,
            }))}
          />
          <TechnicalDetails
            items={body.members.map((member) => ({
              label: member.rule.indicatorItem,
              value: `${member.rule.ruleId}@${member.rule.ruleVersion.entityId}@${member.rule.ruleVersion.versionId}`,
            }))}
          />
        </>
      );
    case "applicable-rule-set":
      return <RuleSetBody body={body} />;
    default:
      return null;
  }
}

function RuleSetBody({
  body,
}: {
  readonly body: Extract<GovernanceBodyView, { readonly definitionType: "applicable-rule-set" }>;
}) {
  return (
    <>
      <GovernanceStats
        items={[
          { label: "入选规则", value: body.includedMembers.length },
          { label: "逐条筛选决定", value: body.decisions.length },
          {
            label: "排除规则",
            value: body.decisions.filter((item) => item.decision !== "included").length,
          },
        ]}
      />
      <div className="krs-ruleset-grid">
        <div className="krs-field">
          <div className="krs-field-label">评估时点</div>
          <div className="krs-field-value">{body.requiredAt.replace("T", " ")}</div>
        </div>
        <div className="krs-field">
          <div className="krs-field-label">适用性元数据快照</div>
          <div className="krs-tags">
            <span className="krs-tag">工法：{body.applicability.constructionMethod}</span>
            <span className="krs-tag">地层：{body.applicability.stratumCondition}</span>
            <span className="krs-tag">阶段：{body.applicability.engineeringStage}</span>
          </div>
        </div>
        <div className="krs-field">
          <div className="krs-field-label">入选规则</div>
          <div className="krs-member-list">
            {body.includedMembers.map((member, index) => (
              <span
                key={`${member.ruleId}@${member.ruleVersion.entityId}@${member.ruleVersion.versionId}`}
                className="krs-member"
              >
                <span>规则 {index + 1}</span>
                <TechnicalDetails
                  items={[
                    {
                      label: "规则版本",
                      value: `${member.ruleVersion.entityId}@${member.ruleVersion.versionId}`,
                    },
                  ]}
                />
              </span>
            ))}
            {body.includedMembers.length === 0 && (
              <span className="krs-conflict-note">无入选成员</span>
            )}
          </div>
        </div>
        <div className="krs-field">
          <div className="krs-field-label">未入选规则与原因</div>
          <div className="krs-member-list">
            {body.decisions.map((decision, index) => (
              <span
                key={`${decision.ruleId}@${decision.ruleVersion.entityId}@${decision.ruleVersion.versionId}`}
                className="krs-member"
              >
                <span>筛选项 {index + 1}</span>
                <TechnicalDetails
                  items={[
                    {
                      label: "规则版本",
                      value: `${decision.ruleVersion.entityId}@${decision.ruleVersion.versionId}`,
                    },
                  ]}
                />
                <span className="krs-conflict-note">
                  {decision.decision === "included" ? "入选" : "排除"}
                  {decision.matchedDimensions.length > 0
                    ? ` · 命中 ${decision.matchedDimensions.join("、")}`
                    : ""}
                </span>
              </span>
            ))}
            {body.decisions.length === 0 && <span className="krs-conflict-note">无筛选决定</span>}
          </div>
        </div>
        <TechnicalDetails
          items={[
            {
              label: "适用性口径",
              value: `${body.applicabilitySnapshotRef.reference.entityId}@${body.applicabilitySnapshotRef.reference.versionId}`,
            },
            ...body.includedMembers.map((member) => ({
              label: "入选规则",
              value: `${member.ruleId}@${member.ruleVersion.entityId}@${member.ruleVersion.versionId}`,
            })),
            ...body.decisions.map((decision) => ({
              label: "筛选决定",
              value: `${decision.ruleId}@${decision.ruleVersion.entityId}@${decision.ruleVersion.versionId} · ${decision.reasonCode}`,
            })),
          ]}
        />
      </div>
    </>
  );
}
