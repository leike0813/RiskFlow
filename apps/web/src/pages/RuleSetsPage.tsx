import AppShell from "../components/AppShell";
import { AssociatedObjects } from "../components/AssociatedObjects";
import { DataTable, type DataTableColumn } from "../components/DataTable";
import { EvidenceLink } from "../components/EvidenceLink";
import { SectionTabs } from "../components/SectionTabs";
import { VersionTag } from "../components/VersionTag";
import { useSearchParams } from "react-router-dom";
import { useEngineering } from "../api/engineering";
import type {
  GovernanceBodyView,
  GradeIntervalView,
  ScoringThresholdView,
} from "../api/operations";
import {
  GovernanceCatalogSection,
  RULE_DEFINITION_TYPES_V1,
  knowledgeTabs,
} from "./knowledgeShared";
import "./RuleSetsPage.css";

const ruleTypeLabel = (type: string): string =>
  type === "applicable-rule-set" ? "适用规则集" : "结构化评分规则";

const thresholdText = (thresholds: readonly ScoringThresholdView[]): string =>
  thresholds
    .map(
      (threshold) =>
        `${threshold.thresholdId} ${threshold.operator} ${String(threshold.value)}${
          threshold.upperValue === undefined ? "" : `～${threshold.upperValue}`
        }（得分 ${threshold.score}）`,
    )
    .join("；");

const intervalText = (intervals: readonly GradeIntervalView[]): string =>
  intervals
    .map(
      (interval) =>
        `${interval.grade} [${interval.lowerBound ?? "—"}, ${interval.upperBound ?? "—"}]`,
    )
    .join("；");

const scoringRuleColumns: DataTableColumn[] = [
  {
    key: "ruleId",
    title: "规则标识",
    width: 180,
    render: (row) => <span className="mono">{row.ruleId as string}</span>,
  },
  { key: "indicatorItem", title: "指标项", width: 160 },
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
    render: (row) => <span>{row.reviewStatus as string}</span>,
  },
  {
    key: "ruleVersion",
    title: "规则版本",
    width: 220,
    render: (row) => {
      const version = row.ruleVersion as { entityId: string; versionId: string };
      return (
        <VersionTag>
          {version.entityId}@{version.versionId}
        </VersionTag>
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
      return <span className="krs-thresholds">{parts.join("；")}</span>;
    },
  },
  {
    key: "evidenceReferences",
    title: "证据",
    width: 220,
    render: (row) => {
      const references = row.evidenceReferences as {
        sourceSegmentId: string;
        sourceVersionRef: { entityId: string; versionId: string };
      }[];
      return (
        <>
          {references.slice(0, 2).map((reference) => (
            <EvidenceLink
              key={reference.sourceSegmentId}
              segmentId={reference.sourceSegmentId}
              sourceVersionRef={reference.sourceVersionRef}
              referencedBy={row.ruleId as string}
            />
          ))}
        </>
      );
    },
  },
];

export default function RuleSetsPage() {
  const { selector } = useEngineering();
  const [searchParams, setSearchParams] = useSearchParams();
  // 规则页的正文类型只有两类；精确选择与类型成套，不同时拼两套正文身份。
  const selectedType = searchParams.get("definitionType") ?? "structured-scoring-rule";

  return (
    <AppShell
      activeNav="knowledge"
      agentContext={selector.projectId === null ? [] : [selector.projectId]}
    >
      <div className="page">
        <header className="page-header">
          <div>
            <h1 className="page-title">评分规则</h1>
            <p className="page-subtitle">结构化评分规则与适用规则集版本（只读）</p>
          </div>
        </header>

        <SectionTabs items={knowledgeTabs} />

        <div className="kme-filter-row">
          {RULE_DEFINITION_TYPES_V1.map((type) => (
            <button
              key={type}
              type="button"
              className={`kme-filter${selectedType === type ? " kme-filter--active" : ""}`}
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
              <RuleBody body={body} />
              <AssociatedObjects subjectRef={ref} />
            </>
          )}
        />
      </div>
    </AppShell>
  );
}

/** 当前发布与历史精确版本共用同一正文呈现：字段、成员、筛选决定与快照都不省略。 */
function RuleBody({ body }: { readonly body: GovernanceBodyView }) {
  switch (body.definitionType) {
    case "structured-scoring-rule":
      return (
        <DataTable
          columns={scoringRuleColumns}
          rows={body.members.map((member) => ({
            ruleId: member.rule.ruleId,
            indicatorItem: member.rule.indicatorItem,
            applicability: member.rule.applicability,
            reviewStatus: member.rule.reviewStatus,
            ruleVersion: member.rule.ruleVersion,
            ruleDetail: {
              scoringThresholds: member.rule.scoringThresholds,
              gradeIntervals: member.rule.gradeIntervals,
              exceptionClauses: member.rule.exceptionClauses,
            },
            evidenceReferences: member.evidenceReferences,
          }))}
        />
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
    <div className="krs-ruleset-grid">
      <div className="krs-field">
        <div className="krs-field-label">业务时刻（requiredAt）</div>
        <div className="krs-field-value mono">{body.requiredAt}</div>
      </div>
      <div className="krs-field">
        <div className="krs-field-label">适用性元数据快照引用</div>
        <div className="krs-field-value mono">
          {body.applicabilitySnapshotRef.reference.entityId}@
          {body.applicabilitySnapshotRef.reference.versionId}
        </div>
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
        <div className="krs-field-label">成员规则版本清单（发布时冻结）</div>
        <div className="krs-member-list">
          {body.includedMembers.map((member) => (
            <span
              key={`${member.ruleId}@${member.ruleVersion.entityId}@${member.ruleVersion.versionId}`}
              className="krs-member"
            >
              <span className="mono">{member.ruleId}</span>
              <VersionTag>
                {member.ruleVersion.entityId}@{member.ruleVersion.versionId}
              </VersionTag>
            </span>
          ))}
          {body.includedMembers.length === 0 && (
            <span className="krs-conflict-note">无入选成员</span>
          )}
        </div>
      </div>
      <div className="krs-field">
        <div className="krs-field-label">逐条筛选决定（发布时冻结）</div>
        <div className="krs-member-list">
          {body.decisions.map((decision) => (
            <span
              key={`${decision.ruleId}@${decision.ruleVersion.entityId}@${decision.ruleVersion.versionId}`}
              className="krs-member"
            >
              <span className="mono">{decision.ruleId}</span>
              <VersionTag>
                {decision.ruleVersion.entityId}@{decision.ruleVersion.versionId}
              </VersionTag>
              <span className="krs-conflict-note">
                {decision.decision === "included" ? "入选" : "排除"} · {decision.reasonCode}
                {decision.matchedDimensions.length > 0
                  ? ` · 命中 ${decision.matchedDimensions.join("、")}`
                  : ""}
              </span>
            </span>
          ))}
          {body.decisions.length === 0 && <span className="krs-conflict-note">无筛选决定</span>}
        </div>
      </div>
    </div>
  );
}
