import { HOLDOUT_MATRIX_CELLS, RISK_MATRIX_BANDS } from "../domain/guangbaiDataset";
import { presentRiskLevel } from "../theme/riskPresentation";

export interface MatrixHighlightPoint {
  readonly id: string;
  readonly label: string;
  readonly pBandIndex: number; // 0..4
  readonly cBandIndex: number; // 0..4
  readonly active?: boolean;
  readonly muted?: boolean;
}

interface RiskMatrixSvgProps {
  mode: "live" | "holdout";
  points?: readonly MatrixHighlightPoint[];
  compact?: boolean;
}

/**
 * 5×5 P/C 确定性风险矩阵（严格对照 risk-matrix-gb-sim-v1 v2）
 * Y 轴从上至下：P5 → P1；X 轴从左至右：C1 → C5。
 * 颜色严格通过 presentRiskLevel(ordinal 1..4) 映射。
 */
export function RiskMatrixSvg({ mode, points = [], compact = false }: RiskMatrixSvgProps) {
  const cellW = compact ? 54 : 68;
  const cellH = compact ? 38 : 44;
  const padL = 74;
  const padT = 18;
  const padR = 16;
  const padB = 46;
  const gridW = cellW * 5;
  const gridH = cellH * 5;
  const svgW = padL + gridW + padR;
  const svgH = padT + gridH + padB;

  const cellMap = new Map<string, { ordinal: number; count: number }>();
  for (const c of HOLDOUT_MATRIX_CELLS) {
    cellMap.set(`${c.pBand}-${c.cBand}`, {
      ordinal: c.riskLevelOrdinal,
      count: c.holdoutCount,
    });
  }

  // 可接受上限阶梯线（level-3 与 level-4 的工程边界：P3..P5 × C3..C5 为 L4 重大风险区）
  const boundaryX = padL + 2 * cellW;
  const boundaryYTop = padT;
  const boundaryYMid = padT + 3 * cellH;
  const boundaryXRight = padL + 5 * cellW;

  return (
    <div style={{ width: "100%" }}>
      <svg
        viewBox={`0 0 ${svgW} ${svgH}`}
        style={{ width: "100%", height: "auto", display: "block" }}
        role="img"
        aria-label="5×5 发生可能性与后果严重性风险矩阵"
      >
        {/* 坐标轴标题 */}
        <text
          x={14}
          y={padT + gridH / 2}
          transform={`rotate(-90 14 ${padT + gridH / 2})`}
          textAnchor="middle"
          fontSize="11"
          fontWeight="600"
          fill="var(--text-2)"
        >
          发生可能性 P
        </text>
        <text
          x={padL + gridW / 2}
          y={svgH - 8}
          textAnchor="middle"
          fontSize="11"
          fontWeight="600"
          fill="var(--text-2)"
        >
          后果严重性 C
        </text>

        {/* 5×5 网格：row=0 是 P5 (pBand=4)，row=4 是 P1 (pBand=0) */}
        {[4, 3, 2, 1, 0].map((pBand, rowIdx) => {
          const y = padT + rowIdx * cellH;
          return (
            <g key={pBand}>
              <text
                x={padL - 8}
                y={y + cellH / 2 + 4}
                textAnchor="end"
                fontSize="10.5"
                fontFamily="var(--font-mono)"
                fill="var(--text-2)"
              >
                {RISK_MATRIX_BANDS.pBands[pBand].label.split(" ")[0]}
              </text>
              {[0, 1, 2, 3, 4].map((cBand) => {
                const x = padL + cBand * cellW;
                const meta = cellMap.get(`${pBand}-${cBand}`) ?? { ordinal: 1, count: 0 };
                const pres = presentRiskLevel({
                  levelId: `level-${meta.ordinal}`,
                  ordinal: meta.ordinal,
                });
                const matchingPts = points.filter(
                  (pt) => pt.pBandIndex === pBand && pt.cBandIndex === cBand,
                );

                return (
                  <g key={`${pBand}-${cBand}`}>
                    <rect
                      x={x}
                      y={y}
                      width={cellW}
                      height={cellH}
                      fill={pres.background}
                      stroke="#ffffff"
                      strokeWidth="1.5"
                      rx="2"
                    />
                    {/* 单元格等级角标 */}
                    <text
                      x={x + 6}
                      y={y + 13}
                      fontSize="9.5"
                      fontWeight="600"
                      fontFamily="var(--font-mono)"
                      fill={pres.foreground}
                      opacity={mode === "holdout" && meta.count > 0 ? 0.85 : 0.72}
                    >
                      L{meta.ordinal}
                    </text>

                    {/* 留出集计数模式 */}
                    {mode === "holdout" && meta.count > 0 && (
                      <g>
                        <rect
                          x={x + cellW / 2 - 14}
                          y={y + cellH / 2 - 8}
                          width={28}
                          height={20}
                          rx="10"
                          fill={pres.solid}
                        />
                        <text
                          x={x + cellW / 2}
                          y={y + cellH / 2 + 6}
                          textAnchor="middle"
                          fontSize="11"
                          fontWeight="700"
                          fontFamily="var(--font-mono)"
                          fill="#ffffff"
                        >
                          {meta.count}
                        </text>
                      </g>
                    )}

                    {/* 实时落点模式 */}
                    {mode === "live" &&
                      matchingPts.map((pt, idx) => {
                        const cx = x + cellW / 2 + (idx === 0 ? 0 : idx * 14 - 7);
                        const cy = y + cellH / 2 + 4;
                        return (
                          <g key={pt.id}>
                            {pt.active && (
                              <circle
                                cx={cx}
                                cy={cy}
                                r={13}
                                fill="rgba(33, 102, 209, 0.18)"
                                stroke="var(--blue)"
                                strokeWidth="1.5"
                              />
                            )}
                            <circle
                              cx={cx}
                              cy={cy}
                              r={pt.active ? 7 : 5.5}
                              fill={pt.muted ? "#ffffff" : "var(--blue)"}
                              stroke={pt.muted ? "var(--blue)" : "#ffffff"}
                              strokeWidth={pt.muted ? "1.8" : "1.8"}
                              strokeDasharray={pt.muted ? "2 1.5" : undefined}
                            />
                            <text
                              x={cx}
                              y={cy - 10}
                              textAnchor="middle"
                              fontSize="9.5"
                              fontWeight="700"
                              fontFamily="var(--font-mono)"
                              fill="var(--text)"
                            >
                              {pt.label}
                            </text>
                          </g>
                        );
                      })}
                  </g>
                );
              })}
            </g>
          );
        })}

        {/* X 轴分带刻度 */}
        {RISK_MATRIX_BANDS.cBands.map((band, cIdx) => {
          const x = padL + cIdx * cellW + cellW / 2;
          return (
            <text
              key={band.id}
              x={x}
              y={padT + gridH + 16}
              textAnchor="middle"
              fontSize="10.5"
              fontFamily="var(--font-mono)"
              fill="var(--text-2)"
            >
              {band.label.split(" ")[0]}
            </text>
          );
        })}

        {/* L4 重大风险分界线 */}
        <polyline
          points={`${boundaryX},${boundaryYTop} ${boundaryX},${boundaryYMid} ${boundaryXRight},${boundaryYMid}`}
          fill="none"
          stroke="var(--risk-1-dark)"
          strokeWidth="2"
          strokeDasharray="4 3"
        />
      </svg>

      {/* 图例条 */}
      <div
        className="od-cluster"
        style={{
          marginTop: 6,
          fontSize: 11,
          color: "var(--text-2)",
          justifyContent: "space-between",
        }}
      >
        <div className="od-cluster" style={{ gap: 10 }}>
          {[1, 2, 3, 4].map((ord) => {
            const p = presentRiskLevel({ levelId: `level-${ord}`, ordinal: ord });
            return (
              <span key={ord} className="od-row" style={{ gap: 4 }}>
                <span
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 2,
                    background: p.background,
                    border: `1px solid ${p.border}`,
                    display: "inline-block",
                  }}
                />
                <span>{p.label}</span>
              </span>
            );
          })}
        </div>
        <span className="od-row" style={{ gap: 5, color: "var(--risk-1-dark)", fontWeight: 500 }}>
          <span
            style={{
              width: 14,
              height: 0,
              borderTop: "2px dashed var(--risk-1-dark)",
              display: "inline-block",
            }}
          />
          <span>重大风险边界 (L4)</span>
        </span>
      </div>
    </div>
  );
}
