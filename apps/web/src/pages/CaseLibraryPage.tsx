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
            <p className="page-subtitle">类比工程条件、事件、结果与处置（只读）</p>
          </div>
        </header>

        <GovernanceGroupNav groupId="governance-mechanism" />

        <GovernanceCatalogSection
          definitionType="case-library"
          title={KNOWLEDGE_ROUTE_TITLES_V1["/knowledge/cases"]}
          emptyMessage="当前工程尚无已发布类比案例库"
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
                    <li key={entry.entryId} className="gov-entry-item">
                      <div className="gov-entry-head">
                        <span className="gov-entry-title">{entry.constructionMethod}</span>
                      </div>
                      <div className="gov-field-grid">
                        <div className="gov-field">
                          <div className="gov-field-label">工程条件</div>
                          <div>{entry.engineeringConditions.join("、")}</div>
                        </div>
                        <div className="gov-field">
                          <div className="gov-field-label">过程</div>
                          <div>{entry.process.join("、")}</div>
                        </div>
                        <div className="gov-field">
                          <div className="gov-field-label">事件</div>
                          <div>{entry.events.join("、")}</div>
                        </div>
                        <div className="gov-field">
                          <div className="gov-field-label">结果</div>
                          <div>{entry.outcomes.join("、")}</div>
                        </div>
                        <div className="gov-field">
                          <div className="gov-field-label">处置</div>
                          <div>{entry.treatments.join("、")}</div>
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
