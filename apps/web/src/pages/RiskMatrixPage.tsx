import AppShell from "../components/AppShell";
import { AssociatedObjects } from "../components/AssociatedObjects";
import { Card } from "../components/Card";
import { SectionTabs } from "../components/SectionTabs";
import { VersionTag } from "../components/VersionTag";
import { useEngineering } from "../api/engineering";
import type { GovernanceBodyView, KindRef, RiskMatrixView } from "../api/operations";
import { GovernanceCatalogSection, knowledgeTabs } from "./knowledgeShared";
import "./RiskMatrixPage.css";

export default function RiskMatrixPage() {
  const { selector } = useEngineering();

  return (
    <AppShell
      activeNav="knowledge"
      agentContext={selector.projectId === null ? [] : [selector.projectId]}
    >
      <div className="page">
        <header className="page-header">
          <div>
            <h1 className="page-title">风险矩阵</h1>
            <p className="page-subtitle">风险矩阵版本与分级区间（只读）</p>
          </div>
        </header>

        <SectionTabs items={knowledgeTabs} />

        <GovernanceCatalogSection
          definitionType="risk-matrix"
          title="风险矩阵"
          emptyMessage="当前筛选下没有风险矩阵定义"
          basePath="/knowledge/matrix"
          renderBody={(body: GovernanceBodyView, ref: KindRef) => {
            if (body.definitionType !== "risk-matrix") return null;
            return (
              <>
                <VersionTag>
                  矩阵 {body.matrix.matrixId}@{body.matrix.matrixVersion}
                </VersionTag>
                <MatrixGrid matrix={body.matrix} />
                <Card title="分级图例">
                  <div className="kmx-legend">
                    {body.matrix.riskLevels.map((level) => (
                      <span key={level.levelId} className="kmx-level">
                        {level.levelId}（序 {level.ordinal}）
                      </span>
                    ))}
                  </div>
                </Card>
                <AssociatedObjects subjectRef={ref} />
              </>
            );
          }}
        />
      </div>
    </AppShell>
  );
}

/** 通用矩阵网格：按所选矩阵版本的轴带与单元格渲染，不假定 5×5 形状。 */
function MatrixGrid({ matrix }: { matrix: RiskMatrixView }) {
  const cellLevel = new Map(
    matrix.cells.map((cell) => [
      `${cell.possibilityBandId}|${cell.consequenceBandId}`,
      cell.riskLevelId,
    ]),
  );
  return (
    <div className="kmx-grid-wrap">
      <table className="kmx-grid">
        <thead>
          <tr>
            <th>P \ C</th>
            {matrix.consequenceBands.map((band) => (
              <th key={band.bandId}>
                {band.bandId}
                <span className="kmx-band-range mono">
                  [{band.lower}, {band.upper})
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {matrix.possibilityBands.map((possibility) => (
            <tr key={possibility.bandId}>
              <th>
                {possibility.bandId}
                <span className="kmx-band-range mono">
                  [{possibility.lower}, {possibility.upper})
                </span>
              </th>
              {matrix.consequenceBands.map((consequence) => {
                const level = cellLevel.get(`${possibility.bandId}|${consequence.bandId}`);
                return (
                  <td key={consequence.bandId} className="kmx-cell">
                    {level ?? "—"}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
