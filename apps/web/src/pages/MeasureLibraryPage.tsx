import { AssociatedObjects } from "../components/AssociatedObjects";
import { Card } from "../components/Card";
import { DataTable, type DataTableColumn } from "../components/DataTable";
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
            <p className="page-subtitle">处置措施项及其适用条件（只读）</p>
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
          <DataTable columns={measureColumns} rows={measures.map((m) => ({ ...m }))} />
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

const measureColumns: DataTableColumn[] = [
  { key: "riskEventCategory", title: "适用风险事件", width: 160 },
  {
    key: "applicabilityConditions",
    title: "适用条件（工法/地层/阶段）",
    render: (row) => {
      const conditions = row.applicabilityConditions as MeasureView["applicabilityConditions"];
      return conditions
        .map(
          (condition) =>
            `${DIMENSION_LABEL[condition.dimension] ?? condition.dimension}：${condition.values.join("、")}`,
        )
        .join("；");
    },
  },
  {
    key: "triggerTypes",
    title: "触发类型",
    width: 140,
    render: (row) => (row.triggerTypes as string[]).join("、"),
  },
  {
    key: "steps",
    title: "处置步骤",
    render: (row) =>
      (row.steps as MeasureView["steps"])
        .map((step) => `${step.stepOrdinal}. ${step.instruction}`)
        .join("；"),
  },
  {
    key: "resourceRequirements",
    title: "资源约束",
    width: 160,
    render: (row) => (row.resourceRequirements as string[]).join("、"),
  },
  {
    key: "evidenceRequirements",
    title: "证据要求",
    width: 160,
    render: (row) => (row.evidenceRequirements as string[]).join("、"),
  },
  {
    key: "contraindications",
    title: "禁忌",
    width: 140,
    render: (row) => (row.contraindications as string[]).join("、"),
  },
];
