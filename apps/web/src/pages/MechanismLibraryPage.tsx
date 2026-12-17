import { useSearchParams } from "react-router-dom";
import { AssociatedObjects } from "../components/AssociatedObjects";
import { EvidenceLink } from "../components/EvidenceLink";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { usePageQuery } from "../api/engineering";
import { readKnowledgeRelease, type KindRef, type MechanismView } from "../api/operations";
import {
  KNOWLEDGE_ROUTE_TITLES_V1,
  GovernanceCatalogSection,
  GovernanceStats,
} from "./knowledgeShared";
import { GovernanceGroupNav } from "./GovernanceGroupNav";
import "./MechanismLibraryPage.css";

export default function MechanismLibraryPage() {
  const [searchParams] = useSearchParams();
  const entry = searchParams.get("entry") ?? undefined;

  return (
    <>
      <div className="page">
        <header className="page-header">
          <div>
            <h1 className="page-title">{KNOWLEDGE_ROUTE_TITLES_V1["/knowledge/mechanisms"]}</h1>
          </div>
        </header>

        <GovernanceGroupNav groupId="governance-mechanism" />

        <GovernanceCatalogSection
          definitionType="risk-mechanism"
          title="机理条目"
          emptyMessage="当前筛选下无机理条目"
          basePath="/knowledge/mechanisms"
          renderBody={(body, ref) => {
            if (body.definitionType !== "risk-mechanism") return null;
            const mechanisms = body.mechanisms.filter(
              (item) => entry === undefined || item.mechanismId === entry,
            );
            return (
              <>
                <GovernanceStats
                  items={[
                    { label: "风险事件", value: mechanisms.length },
                    {
                      label: "已登记监测征兆",
                      value: mechanisms.reduce(
                        (sum, item) => sum + item.monitoringIndicators.length,
                        0,
                      ),
                    },
                    {
                      label: "证据定位",
                      value: mechanisms.reduce((sum, item) => sum + item.evidence.length, 0),
                    },
                  ]}
                />
                <MechanismItems
                  mechanisms={mechanisms}
                  processModelRef={body.processModelReleaseRef}
                />
                <AssociatedObjects subjectRef={ref} />
              </>
            );
          }}
        />
      </div>
    </>
  );
}

export function MechanismItems({
  mechanisms,
  processModelRef,
}: {
  mechanisms: readonly MechanismView[];
  processModelRef: KindRef;
}) {
  const model = usePageQuery(
    async (projectId, signal) => {
      const release = await readKnowledgeRelease(
        projectId,
        { kind: "knowledge-release", reference: processModelRef.reference },
        signal,
      );
      return release.body.definitionType === "process-model" ? release.body.nodes : [];
    },
    [processModelRef.reference.entityId, processModelRef.reference.versionId],
  );
  const nodes = model.state.kind === "ready" ? model.state.value : [];
  return (
    <>
      {model.state.kind === "error" ? (
        <p className="ar-note">
          工序名称暂不可读。
          <button type="button" onClick={model.retry}>
            重试
          </button>
        </p>
      ) : null}
      {mechanisms.map((item, index) => (
        <MechanismCard
          key={item.mechanismId}
          index={index}
          mechanism={item}
          processNames={item.nodeIds.map(
            (id) => nodes.find((node) => node.nodeId === id)?.processKind ?? "工序名称暂不可读",
          )}
        />
      ))}
    </>
  );
}

function MechanismCard({
  mechanism,
  index,
  processNames,
}: {
  mechanism: MechanismView;
  index: number;
  processNames: readonly string[];
}) {
  return (
    <section className="rf-k-card kme-item">
      <div className="kme-item-head">
        <h2 className="kme-item-title">
          {index + 1}. {mechanism.mechanismType} ·{" "}
          {processNames.join("、") || mechanism.triggeringFactors[0]}
        </h2>
        <span className="gov-group-chip">{mechanism.mechanismType}</span>
      </div>
      <dl className="rf-fact-grid">
        <div className="rf-fact-item">
          <dt className="rf-fact-label">可能后果</dt>
          <dd className="rf-fact-val">{mechanism.consequences.join("、") || "未登记"}</dd>
        </div>
        <div className="rf-fact-item">
          <dt className="rf-fact-label">适用工序</dt>
          <dd className="rf-fact-val">
            {processNames.length === 0 ? "未登记适用工序" : processNames.join("、")}
          </dd>
        </div>
        <div className="rf-fact-item">
          <dt className="rf-fact-label">地质水文适用</dt>
          <dd className="rf-fact-val">
            {mechanism.applicability.stratumCondition.join("、") || "未登记"}
          </dd>
        </div>
        <div className="rf-fact-item kme-fact-span">
          <dt className="rf-fact-label">触发条件</dt>
          <dd className="rf-fact-val">
            {mechanism.triggeringFactors.join("；") || "未登记"}
            {mechanism.preconditions.length > 0 &&
              `（前提：${mechanism.preconditions.join("；")}）`}
          </dd>
        </div>
        <div className="rf-fact-item">
          <dt className="rf-fact-label">演化路径</dt>
          <dd className="rf-fact-val">{mechanism.evolutionPath.join(" → ") || "未登记"}</dd>
        </div>
        <div className="rf-fact-item">
          <dt className="rf-fact-label">状态参数</dt>
          <dd className="rf-fact-val">{mechanism.stateParameters.join("、") || "未登记"}</dd>
        </div>
        <div className="rf-fact-item">
          <dt className="rf-fact-label">监测征兆</dt>
          <dd className="rf-fact-val">
            <div className="kme-tags">
              {mechanism.monitoringIndicators.length === 0 ? (
                <span>未登记</span>
              ) : (
                mechanism.monitoringIndicators.map((indicator) => (
                  <span key={indicator} className="kme-tag">
                    {indicator}
                  </span>
                ))
              )}
            </div>
          </dd>
        </div>
        <div className="rf-fact-item kme-fact-span">
          <dt className="rf-fact-label">证据定位</dt>
          <dd className="rf-fact-val">
            <div className="kme-evidence-list">
              {mechanism.evidence.length === 0 ? (
                <span>未登记证据定位</span>
              ) : (
                mechanism.evidence.map((reference) => (
                  <EvidenceLink
                    key={reference.sourceSegmentId}
                    segmentId={reference.sourceSegmentId}
                    sourceVersionRef={reference.sourceVersionRef}
                    referencedBy={mechanism.mechanismId}
                  />
                ))
              )}
            </div>
          </dd>
        </div>
      </dl>
      <TechnicalDetails
        items={[
          { label: "机理条目", value: mechanism.mechanismId },
          ...mechanism.nodeIds.map((node) => ({ label: "适用工序", value: node })),
        ]}
      />
    </section>
  );
}
