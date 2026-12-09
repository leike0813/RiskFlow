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
 * 规范标准库：标准身份与精确版本、条款定位、已登记条文、适用性与证据。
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
            <p className="page-subtitle">规范标准身份、条款定位与已登记条文（只读）</p>
          </div>
        </header>

        <GovernanceGroupNav groupId="governance-mechanism" />

        <GovernanceCatalogSection
          definitionType="standard-library"
          title={KNOWLEDGE_ROUTE_TITLES_V1["/knowledge/standards"]}
          emptyMessage="当前工程尚无已发布规范标准库"
          renderBody={(body: GovernanceBodyView) => {
            if (body.definitionType !== "standard-library") return null;
            return (
              <>
                <GovernanceStats
                  items={[
                    { label: "标准条目", value: body.entries.length },
                    {
                      label: "已登记条文",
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
                    <li key={entry.entryId} className="gov-entry-item">
                      <div className="gov-entry-head">
                        <span className="gov-entry-title">{entry.standardIdentity}</span>
                        <span>{entry.standardVersion}</span>
                        <span>{LEVEL_LABEL[entry.level] ?? "标准"}</span>
                      </div>
                      <div className="gov-field-grid">
                        <div className="gov-field">
                          <div className="gov-field-label">条款定位</div>
                          <div>{entry.clauseRefs.join("、")}</div>
                        </div>
                        <div className="gov-field">
                          <div className="gov-field-label">适用性</div>
                          <div>
                            工法 {entry.applicability.constructionMethod.join("、")}；地层{" "}
                            {entry.applicability.stratumCondition.join("、")}；阶段{" "}
                            {entry.applicability.engineeringStage.join("、")}
                          </div>
                        </div>
                      </div>
                      {entry.retrievalText === undefined ? (
                        <div className="kme-empty">该条目未登记条文正文</div>
                      ) : (
                        <div className="gov-field">
                          <div className="gov-field-label">已登记条文</div>
                          <div>{entry.retrievalText}</div>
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
