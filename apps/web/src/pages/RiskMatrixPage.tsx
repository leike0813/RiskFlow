import { useEffect, useMemo, useState } from "react";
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
            <p className="page-subtitle">风险矩阵动态维度版本与分级区间口径（只读）</p>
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
                <div className="kmx-version-row">
                  <div className="kmx-version-main">
                    <VersionTag>矩阵版本 {body.matrix.matrixVersion}</VersionTag>
                    <span className="kmx-version-name">
                      维度 {body.matrix.possibilityBands.length} ×{" "}
                      {body.matrix.consequenceBands.length}（{body.matrix.riskLevels.length}{" "}
                      个风险等级）
                    </span>
                  </div>
                </div>
                <MatrixGrid matrix={body.matrix} />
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

const bandIntervalText = (
  band: { readonly lower: string | number; readonly upper: string | number },
  isLast: boolean,
): string => `[${band.lower}, ${band.upper}${isLast ? "]" : ")"}`;

/** 通用交互矩阵网格：按所选矩阵版本的轴带与单元格动态渲染，不假定 5×5 形状，不伪造实时落点。 */
export function MatrixGrid({ matrix }: { matrix: RiskMatrixView }) {
  const theme = useChartTheme();
  const cellLevel = useMemo(
    () =>
      new Map(
        matrix.cells.map((cell) => [
          `${cell.possibilityBandId}|${cell.consequenceBandId}`,
          cell.riskLevelId,
        ]),
      ),
    [matrix.cells],
  );
  const defaultCellKey =
    matrix.possibilityBands[0] && matrix.consequenceBands[0]
      ? `${matrix.possibilityBands[0].bandId}|${matrix.consequenceBands[0].bandId}`
      : null;
  const [selectedKey, setSelectedKey] = useState<string | null>(defaultCellKey);

  useEffect(() => {
    setSelectedKey(defaultCellKey);
  }, [defaultCellKey, matrix.matrixId, matrix.matrixVersion]);

  const selectedDetail = useMemo(() => {
    if (!selectedKey) return null;
    const [pId, cId] = selectedKey.split("|");
    const pIndex = matrix.possibilityBands.findIndex((b) => b.bandId === pId);
    const cIndex = matrix.consequenceBands.findIndex((b) => b.bandId === cId);
    if (pIndex < 0 || cIndex < 0) return null;
    const pBand = matrix.possibilityBands[pIndex]!;
    const cBand = matrix.consequenceBands[cIndex]!;
    const levelId = cellLevel.get(selectedKey);
    const definition = matrix.riskLevels.find((item) => item.levelId === levelId);
    return { pIndex, cIndex, pBand, cBand, levelId, definition };
  }, [selectedKey, matrix, cellLevel]);

  return (
    <div
      className="kmx-layout"
      data-matrix-dimensions={`${matrix.possibilityBands.length}x${matrix.consequenceBands.length}`}
    >
      <div className="rf-rm5-wrap">
        <table className="rf-rm5-table kmx-grid">
          <thead>
            <tr>
              <th>发生可能性 P ／ 后果严重性 C</th>
              {matrix.consequenceBands.map((band, index) => (
                <th key={band.bandId}>
                  后果第 {index + 1} 档
                  <span className="rf-rm5-axis-sub mono">
                    {bandIntervalText(band, index === matrix.consequenceBands.length - 1)}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {matrix.possibilityBands.map((possibility, pIndex) => (
              <tr key={possibility.bandId}>
                <th>
                  可能性第 {pIndex + 1} 档
                  <span className="rf-rm5-axis-sub mono">
                    {bandIntervalText(possibility, pIndex === matrix.possibilityBands.length - 1)}
                  </span>
                </th>
                {matrix.consequenceBands.map((consequence, cIndex) => {
                  const key = `${possibility.bandId}|${consequence.bandId}`;
                  const level = cellLevel.get(key);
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
                  const isSelected = selectedKey === key;
                  const levelToneClass =
                    definition !== undefined && definition.ordinal >= 1 && definition.ordinal <= 4
                      ? ` rf-rm5-cell--${definition.ordinal}`
                      : "";

                  return (
                    <td key={consequence.bandId} className="kmx-cell-td">
                      <button
                        type="button"
                        className={`rf-rm5-cell${levelToneClass}${isSelected ? " is-selected" : ""}`}
                        aria-pressed={isSelected}
                        aria-label={`可能性第 ${pIndex + 1} 档 × 后果第 ${cIndex + 1} 档：${presentation?.label ?? "未登记等级"}`}
                        data-matrix-cell={key}
                        style={
                          presentation === null
                            ? undefined
                            : {
                                color: presentation.foreground,
                                background: presentation.background,
                              }
                        }
                        onClick={() => setSelectedKey(key)}
                      >
                        <span className="rf-rm5-code">{presentation?.label ?? "未登记等级"}</span>
                        <span className="rf-rm5-pill">
                          P{pIndex + 1}·C{cIndex + 1}
                        </span>
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <aside className="kmx-side">
        <Card title="所选单元格口径">
          {selectedDetail ? (
            <div className="kmx-detail-body" data-matrix-selected-cell={selectedKey ?? undefined}>
              <div className="kmx-detail-level">
                {selectedDetail.levelId !== undefined ? (
                  <RiskBadge
                    levelId={selectedDetail.levelId}
                    ordinal={selectedDetail.definition?.ordinal}
                    displayName={
                      selectedDetail.definition
                        ? `第 ${selectedDetail.definition.ordinal} 级`
                        : selectedDetail.levelId
                    }
                  />
                ) : (
                  <span className="kmx-version-name">该单元格未登记风险等级</span>
                )}
              </div>
              <dl className="rf-fact-grid kmx-detail-facts">
                <div className="rf-fact-item">
                  <dt className="rf-fact-label">可能性档位（P）</dt>
                  <dd className="rf-fact-val mono">
                    第 {selectedDetail.pIndex + 1} 档 ·{" "}
                    {bandIntervalText(
                      selectedDetail.pBand,
                      selectedDetail.pIndex === matrix.possibilityBands.length - 1,
                    )}
                  </dd>
                </div>
                <div className="rf-fact-item">
                  <dt className="rf-fact-label">后果严重性档位（C）</dt>
                  <dd className="rf-fact-val mono">
                    第 {selectedDetail.cIndex + 1} 档 ·{" "}
                    {bandIntervalText(
                      selectedDetail.cBand,
                      selectedDetail.cIndex === matrix.consequenceBands.length - 1,
                    )}
                  </dd>
                </div>
                <div className="rf-fact-item">
                  <dt className="rf-fact-label">映射等级标识</dt>
                  <dd className="rf-fact-val mono">
                    {selectedDetail.levelId ?? "未登记"}
                    {selectedDetail.definition
                      ? `（序位 ${selectedDetail.definition.ordinal}）`
                      : ""}
                  </dd>
                </div>
              </dl>
              <p className="kmx-note">
                末档包含闭合上界，其余档位采用左闭右开区间；矩阵口径仅反映当前所选版本定义。
              </p>
            </div>
          ) : (
            <div className="kmx-empty">点击或使用键盘选择矩阵单元格查看精确区间口径</div>
          )}
        </Card>

        <Card title="分级图例">
          <div className="kmx-legend">
            {matrix.riskLevels.map((level) => (
              <RiskBadge
                key={level.levelId}
                levelId={level.levelId}
                ordinal={level.ordinal}
                displayName={`第 ${level.ordinal} 级`}
              />
            ))}
          </div>
        </Card>
      </aside>
    </div>
  );
}
