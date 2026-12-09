import { AssociatedObjects } from "../components/AssociatedObjects";
import { Card } from "../components/Card";
import { VersionTag } from "../components/VersionTag";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { RiskBadge } from "../components/RiskBadge";
import { useChartTheme } from "../theme/DesignSystemProvider";
import { presentRiskLevel } from "../theme/riskPresentation";
import type { GovernanceBodyView, KindRef, RiskMatrixView } from "../api/operations";
import { GovernanceCatalogSection } from "./knowledgeShared";
import { GovernanceGroupNav } from "./GovernanceGroupNav";
import "./RiskMatrixPage.css";

export default function RiskMatrixPage() {
  return (
    <>
      <div className="page">
        <header className="page-header">
          <div>
            <h1 className="page-title">风险矩阵</h1>
            <p className="page-subtitle">风险矩阵版本与分级区间（只读）</p>
          </div>
        </header>

        <GovernanceGroupNav groupId="governance-mechanism" />

        <GovernanceCatalogSection
          definitionType="risk-matrix"
          title="风险矩阵"
          emptyMessage="当前筛选下没有风险矩阵定义"
          basePath="/knowledge/matrix"
          renderBody={(body: GovernanceBodyView, ref: KindRef) => {
            if (body.definitionType !== "risk-matrix") return null;
            return (
              <>
                <VersionTag>矩阵版本 {body.matrix.matrixVersion}</VersionTag>
                <MatrixGrid matrix={body.matrix} />
                <Card title="分级图例">
                  <div className="kmx-legend">
                    {body.matrix.riskLevels.map((level) => (
                      <RiskBadge
                        key={level.levelId}
                        levelId={level.levelId}
                        ordinal={level.ordinal}
                        displayName={`第 ${level.ordinal} 级`}
                      />
                    ))}
                  </div>
                </Card>
                <TechnicalDetails
                  items={[
                    {
                      label: "矩阵",
                      value: `${body.matrix.matrixId}@${body.matrix.matrixVersion}`,
                    },
                    ...body.matrix.riskLevels.map((level) => ({
                      label: `第 ${level.ordinal} 级`,
                      value: level.levelId,
                    })),
                  ]}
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

/** 通用矩阵网格：按所选矩阵版本的轴带与单元格渲染，不假定 5×5 形状。 */
export function MatrixGrid({ matrix }: { matrix: RiskMatrixView }) {
  const theme = useChartTheme();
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
            <th>发生可能性 P ／ 后果严重性 C</th>
            {matrix.consequenceBands.map((band, index) => (
              <th key={band.bandId}>
                后果第 {index + 1} 档
                <span className="kmx-band-range mono">
                  [{band.lower}, {band.upper}
                  {index === matrix.consequenceBands.length - 1 ? "]" : ")"}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {matrix.possibilityBands.map((possibility, index) => (
            <tr key={possibility.bandId}>
              <th>
                可能性第 {index + 1} 档
                <span className="kmx-band-range mono">
                  [{possibility.lower}, {possibility.upper}
                  {index === matrix.possibilityBands.length - 1 ? "]" : ")"}
                </span>
              </th>
              {matrix.consequenceBands.map((consequence) => {
                const level = cellLevel.get(`${possibility.bandId}|${consequence.bandId}`);
                const definition = matrix.riskLevels.find((item) => item.levelId === level);
                const presentation =
                  level === undefined
                    ? null
                    : presentRiskLevel(
                        {
                          levelId: level,
                          ...(definition === undefined
                            ? {}
                            : {
                                ordinal: definition.ordinal,
                                displayName: `第 ${definition.ordinal} 级`,
                              }),
                        },
                        theme,
                      );
                return (
                  <td
                    key={consequence.bandId}
                    className="kmx-cell"
                    style={
                      presentation === null
                        ? undefined
                        : { color: presentation.foreground, background: presentation.background }
                    }
                  >
                    {presentation?.label ?? "未登记等级"}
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
