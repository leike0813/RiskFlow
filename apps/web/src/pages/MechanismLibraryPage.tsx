import { useSearchParams } from "react-router-dom";
import AppShell from "../components/AppShell";
import { AssociatedObjects } from "../components/AssociatedObjects";
import { EvidenceLink } from "../components/EvidenceLink";
import { SectionTabs } from "../components/SectionTabs";
import { useEngineering } from "../api/engineering";
import type { MechanismView } from "../api/operations";
import {
  KNOWLEDGE_ROUTE_TITLES_V1,
  GovernanceCatalogSection,
  knowledgeTabs,
} from "./knowledgeShared";
import "./MechanismLibraryPage.css";

export default function MechanismLibraryPage() {
  const { selector } = useEngineering();
  const [searchParams] = useSearchParams();
  const entry = searchParams.get("entry") ?? undefined;

  return (
    <AppShell
      activeNav="knowledge"
      agentContext={selector.projectId === null ? [] : [selector.projectId]}
    >
      <div className="page">
        <header className="page-header">
          <div>
            <h1 className="page-title">{KNOWLEDGE_ROUTE_TITLES_V1["/knowledge/mechanisms"]}</h1>
            <p className="page-subtitle">风险机理条目及其与工序、监测指标的关联（只读）</p>
          </div>
        </header>

        <SectionTabs items={knowledgeTabs} />

        <GovernanceCatalogSection
          definitionType="risk-mechanism"
          title="机理条目"
          emptyMessage="当前筛选下无机理条目"
          basePath="/knowledge/mechanisms"
          renderBody={(body, ref) =>
            body.definitionType !== "risk-mechanism" ? null : (
              <>
                {body.mechanisms
                  .filter((item) => entry === undefined || item.mechanismId === entry)
                  .map((item) => (
                    <MechanismCard key={item.mechanismId} mechanism={item} />
                  ))}
                <AssociatedObjects subjectRef={ref} />
              </>
            )
          }
        />
      </div>
    </AppShell>
  );
}

function MechanismCard({ mechanism }: { mechanism: MechanismView }) {
  return (
    <div className="kme-detail-grid">
      <div className="kme-field">
        <div className="kme-field-label">机理条目</div>
        <div className="kme-field-value mono">{mechanism.mechanismId}</div>
      </div>
      <div className="kme-field">
        <div className="kme-field-label">机理类型</div>
        <div className="kme-field-value">{mechanism.mechanismType}</div>
      </div>
      <div className="kme-field">
        <div className="kme-field-label">适用工序</div>
        <div className="kme-tags">
          {mechanism.nodeIds.map((node) => (
            <span key={node} className="kme-tag">
              {node}
            </span>
          ))}
        </div>
      </div>
      <div className="kme-field">
        <div className="kme-field-label">地质水文适用</div>
        <div className="kme-field-value">{mechanism.applicability.stratumCondition.join("、")}</div>
      </div>
      <div className="kme-field kme-field--full">
        <div className="kme-field-label">触发条件</div>
        <div className="kme-field-value">
          {mechanism.triggeringFactors.join("；")}
          {mechanism.preconditions.length > 0 && `（前提：${mechanism.preconditions.join("；")}）`}
        </div>
      </div>
      <div className="kme-field">
        <div className="kme-field-label">监测征兆</div>
        <div className="kme-tags">
          {mechanism.monitoringIndicators.map((indicator) => (
            <span key={indicator} className="kme-tag">
              {indicator}
            </span>
          ))}
        </div>
      </div>
      <div className="kme-field">
        <div className="kme-field-label">风险事件表达</div>
        <div className="kme-field-value">{mechanism.consequences.join("；")}</div>
      </div>
      <div className="kme-field kme-field--full">
        <div className="kme-field-label">证据定位</div>
        <div className="kme-evidence-list">
          {mechanism.evidence.map((reference) => (
            <EvidenceLink
              key={reference.sourceSegmentId}
              segmentId={reference.sourceSegmentId}
              sourceVersionRef={reference.sourceVersionRef}
              referencedBy={mechanism.mechanismId}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
