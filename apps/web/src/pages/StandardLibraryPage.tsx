import { EvidenceLink } from "../components/EvidenceLink";
import { TechnicalDetails } from "../components/TechnicalDetails";
import type { GovernanceBodyView } from "../api/operations";
import {
  GovernanceCatalogSection,
  GovernanceStats,
  KNOWLEDGE_ROUTE_TITLES_V1,
} from "./knowledgeShared";
import { GovernanceGroupNav } from "./GovernanceGroupNav";
import "./governance.css";

const LEVEL_LABEL: Record<string, string> = {
  national: "国家",
  industry: "行业",
  enterprise: "企业",
};

/**
 * 规范标准库展示标准身份与精确版本、条款定位、检索文本、适用性与证据。
 *
 * 缺席的条文如实缺席：不从资料原文或模型常识补足。
 */
export default function StandardLibraryPage() {
  return (
    <>
      <div className="page">
        <header className="page-header">
          <div>
            <h1 className="page-title">{KNOWLEDGE_ROUTE_TITLES_V1["/knowledge/standards"]}</h1>
          </div>
        </header>

        <GovernanceGroupNav groupId="governance-mechanism" />

        <GovernanceCatalogSection
          definitionType="standard-library"
          title={KNOWLEDGE_ROUTE_TITLES_V1["/knowledge/standards"]}
          emptyMessage="当前工程尚无规范标准库记录"
          renderBody={(body: GovernanceBodyView) => {
            if (body.definitionType !== "standard-library") return null;
            return (
              <>
                <GovernanceStats
                  items={[
                    { label: "标准条目", value: body.entries.length },
                    {
                      label: "含检索文本",
                      value: body.entries.filter((entry) => entry.retrievalText !== undefined)
                        .length,
                    },
                    {
                      label: "证据定位",
                      value: body.entries.reduce((sum, entry) => sum + entry.evidence.length, 0),
                    },
                  ]}
                />
                <ul className="gov-entry-list">
                  {body.entries.map((entry) => (
                    <li key={entry.entryId} className="rf-k-card">
                      <div className="gov-entry-head">
                        <span className="gov-entry-title">{entry.standardIdentity}</span>
                        <span className="gov-group-chip">{LEVEL_LABEL[entry.level] ?? "标准"}</span>
                        <span className="mono">{entry.standardVersion}</span>
                      </div>
                      <dl className="rf-fact-grid">
                        <div className="rf-fact-item">
                          <dt className="rf-fact-label">条款定位</dt>
                          <dd className="rf-fact-val">{entry.clauseRefs.join("、") || "未登记"}</dd>
                        </div>
                        <div className="rf-fact-item" style={{ gridColumn: "span 2" }}>
                          <dt className="rf-fact-label">适用性</dt>
                          <dd className="rf-fact-val">
                            工法 {entry.applicability.constructionMethod.join("、")}；地层{" "}
                            {entry.applicability.stratumCondition.join("、")}；阶段{" "}
                            {entry.applicability.engineeringStage.join("、")}
                          </dd>
                        </div>
                      </dl>
                      {entry.retrievalText === undefined ? (
                        <div className="rf-guide-bar rf-guide-bar--muted">该条目未登记检索文本</div>
                      ) : (
                        <div className="rf-fact-item">
                          <div className="rf-fact-label">检索文本（摘要，非原条文）</div>
                          <div className="rf-fact-val">{entry.retrievalText}</div>
                        </div>
                      )}
                      <div className="pm-node-evidence">
                        {entry.evidence.map((reference) => (
                          <EvidenceLink
                            key={reference.sourceSegmentId}
                            segmentId={reference.sourceSegmentId}
                            sourceVersionRef={reference.sourceVersionRef}
                            referencedBy={entry.entryId}
                          />
                        ))}
                      </div>
                      <TechnicalDetails
                        items={[{ label: entry.standardIdentity, value: entry.entryId }]}
                      />
                    </li>
                  ))}
                </ul>
              </>
            );
          }}
        />
      </div>
    </>
  );
}
