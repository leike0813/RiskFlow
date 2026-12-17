import { AssociatedObjects } from "../components/AssociatedObjects";
import { Card } from "../components/Card";
import { StatusTag } from "../components/StatusTag";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { VersionTag } from "../components/VersionTag";
import type { GovernanceBodyView, KindRef, MeasureView } from "../api/operations";
import {
  GovernanceCatalogSection,
  GovernanceStats,
  KNOWLEDGE_ROUTE_TITLES_V1,
} from "./knowledgeShared";
import { GovernanceGroupNav } from "./GovernanceGroupNav";
import "./MeasureLibraryPage.css";
import "./governance.css";

const DIMENSION_LABEL: Record<string, string> = {
  施工工法数据: "工法",
  地层条件数据: "地层",
  工程阶段数据: "阶段",
};

export default function MeasureLibraryPage() {
  return (
    <>
      <div className="page">
        <header className="page-header">
          <div>
            <h1 className="page-title">{KNOWLEDGE_ROUTE_TITLES_V1["/knowledge/measures"]}</h1>
            <p className="page-subtitle">处置措施项、三维适用条件与编号化步骤（只读）</p>
          </div>
        </header>

        <GovernanceGroupNav groupId="governance-mechanism" />

        <GovernanceCatalogSection
          definitionType="measure-library"
          title={KNOWLEDGE_ROUTE_TITLES_V1["/knowledge/measures"]}
          emptyMessage="当前工程尚无已发布措施库"
          renderBody={(body: GovernanceBodyView, ref: KindRef) => {
            if (body.definitionType !== "measure-library") return null;
            return <MeasureDetail measures={body.measures} subjectRef={ref} />;
          }}
        />
      </div>
    </>
  );
}

export function MeasureDetail({
  measures,
  subjectRef,
}: {
  readonly measures: readonly MeasureView[];
  readonly subjectRef?: KindRef;
}) {
  return (
    <>
      <GovernanceStats
        items={[
          { label: "措施项", value: measures.length },
          {
            label: "覆盖风险事件",
            value: new Set(measures.map((item) => item.riskEventCategory)).size,
          },
          {
            label: "处置步骤",
            value: measures.reduce((sum, item) => sum + item.steps.length, 0),
          },
        ]}
      />
      <Card
        title="措施项"
        extra={subjectRef && <VersionTag>{subjectRef.reference.versionId}</VersionTag>}
      >
        {measures.length === 0 ? (
          <div className="kms-empty">该版本不含措施项</div>
        ) : (
          <div className="kms-list">
            {measures.map((measure, index) => {
              const orderedSteps = [...measure.steps].sort((a, b) => a.stepOrdinal - b.stepOrdinal);
              return (
                <article key={measure.measureId} className="rf-k-card kms-card">
                  <div className="kms-card-head">
                    <div className="kms-measure">
                      <span className="kms-measure-name">
                        {index + 1}. {measure.riskEventCategory}
                      </span>
                    </div>
                    <div className="kms-triggers">
                      {measure.triggerTypes.map((trigger) => (
                        <StatusTag key={trigger} tone="neutral">
                          {trigger}
                        </StatusTag>
                      ))}
                    </div>
                  </div>
                  <dl className="rf-fact-grid">
                    <div className="rf-fact-item kms-span-all">
                      <dt className="rf-fact-label">适用条件（工法 / 地层 / 阶段）</dt>
                      <dd className="rf-fact-val">
                        {measure.applicabilityConditions.length === 0
                          ? "未登记"
                          : measure.applicabilityConditions
                              .map(
                                (condition) =>
                                  `${DIMENSION_LABEL[condition.dimension] ?? condition.dimension}：${condition.values.join("、")}`,
                              )
                              .join("；")}
                      </dd>
                    </div>
                    <div className="rf-fact-item kms-span-all">
                      <dt className="rf-fact-label">处置步骤</dt>
                      <dd className="rf-fact-val">
                        {orderedSteps.length === 0 ? (
                          "未登记步骤"
                        ) : (
                          <ol className="rf-step-ol">
                            {orderedSteps.map((step) => (
                              <li key={`${measure.measureId}-${step.stepOrdinal}`}>
                                {step.instruction}
                              </li>
                            ))}
                          </ol>
                        )}
                      </dd>
                    </div>
                    <div className="rf-fact-item">
                      <dt className="rf-fact-label">资源约束</dt>
                      <dd className="rf-fact-val">
                        {measure.resourceRequirements.join("、") || "无登记"}
                      </dd>
                    </div>
                    <div className="rf-fact-item">
                      <dt className="rf-fact-label">证据要求</dt>
                      <dd className="rf-fact-val">
                        {measure.evidenceRequirements.join("、") || "无登记"}
                      </dd>
                    </div>
                    <div className="rf-fact-item">
                      <dt className="rf-fact-label">施工禁忌</dt>
                      <dd className="rf-fact-val">
                        {measure.contraindications.join("、") || "无登记"}
                      </dd>
                    </div>
                  </dl>
                </article>
              );
            })}
          </div>
        )}
        <TechnicalDetails
          items={measures.map((item) => ({
            label: item.riskEventCategory,
            value: item.measureId,
          }))}
        />
      </Card>
      {subjectRef && <AssociatedObjects subjectRef={subjectRef} />}
    </>
  );
}
