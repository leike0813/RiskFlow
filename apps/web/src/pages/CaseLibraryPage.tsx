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

/**
 * 类比工程案例库：工程条件、过程与事件、结果、处置与证据。
 *
 * 缺少、未发布或被拒绝的来源如实呈现，不凭显示名称或另一版本补齐。
 */
export default function CaseLibraryPage() {
  return (
    <>
      <div className="page">
        <header className="page-header">
          <div>
            <h1 className="page-title">{KNOWLEDGE_ROUTE_TITLES_V1["/knowledge/cases"]}</h1>
          </div>
        </header>

        <GovernanceGroupNav groupId="governance-mechanism" />

        <GovernanceCatalogSection
          definitionType="case-library"
          title={KNOWLEDGE_ROUTE_TITLES_V1["/knowledge/cases"]}
          emptyMessage="当前工程尚无类比案例库记录"
          renderBody={(body: GovernanceBodyView) => {
            if (body.definitionType !== "case-library") return null;
            return (
              <>
                <GovernanceStats
                  items={[
                    { label: "类比案例", value: body.entries.length },
                    {
                      label: "覆盖工法",
                      value: new Set(body.entries.map((entry) => entry.constructionMethod)).size,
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
                        <span className="gov-entry-title">{entry.events.join("、")}</span>
                        <span className="gov-group-chip">{entry.constructionMethod}</span>
                      </div>
                      <dl className="rf-fact-grid">
                        <div className="rf-fact-item">
                          <dt className="rf-fact-label">工程条件</dt>
                          <dd className="rf-fact-val">{entry.engineeringConditions.join("、")}</dd>
                        </div>
                        <div className="rf-fact-item">
                          <dt className="rf-fact-label">过程</dt>
                          <dd className="rf-fact-val">{entry.process.join("、")}</dd>
                        </div>
                        <div className="rf-fact-item">
                          <dt className="rf-fact-label">工法</dt>
                          <dd className="rf-fact-val">{entry.constructionMethod}</dd>
                        </div>
                        <div className="rf-fact-item">
                          <dt className="rf-fact-label">结果</dt>
                          <dd className="rf-fact-val">{entry.outcomes.join("、")}</dd>
                        </div>
                        <div className="rf-fact-item">
                          <dt className="rf-fact-label">处置</dt>
                          <dd className="rf-fact-val">{entry.treatments.join("、")}</dd>
                        </div>
                        <div className="rf-fact-item">
                          <dt className="rf-fact-label">适用性</dt>
                          <dd className="rf-fact-val">
                            工法 {entry.applicability.constructionMethod.join("、")}；地层{" "}
                            {entry.applicability.stratumCondition.join("、")}；阶段{" "}
                            {entry.applicability.engineeringStage.join("、")}
                          </dd>
                        </div>
                      </dl>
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
                      <TechnicalDetails items={[{ label: "类比案例", value: entry.entryId }]} />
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
