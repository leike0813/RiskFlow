import { GB_LINE_SAMPLES } from "../domain/guangbaiDataset";

interface MonitoringTrendSvgProps {
  /** 是否以 rev2 (174 kPa) 作为 S05 生效点（同时保留 rev1 虚线标记对照） */
  useS05Rev2?: boolean;
  compact?: boolean;
}

/**
 * GB-LINE-SEC01 双指标同步时序图（累计地表沉降 mm + 土仓/泥水压力 kPa）
 * 严格绘制自 02-工程资料与监测/GB-LINE/时段数据.csv
 */
export function MonitoringTrendSvg({
  useS05Rev2 = true,
  compact = false,
}: MonitoringTrendSvgProps) {
  // 构造 S01..S07 主序列（S05 根据开关选择 rev1 或 rev2）
  const series = GB_LINE_SAMPLES.filter((s) => {
    if (s.sampleKey !== "GB-LINE-S05") return true;
    return useS05Rev2 ? s.revision === 2 : s.revision === 1;
  });
  const s05Rev1 = GB_LINE_SAMPLES.find(
    (s) => s.sampleKey === "GB-LINE-S05" && s.revision === 1,
  )!;
  const s05Rev2 = GB_LINE_SAMPLES.find(
    (s) => s.sampleKey === "GB-LINE-S05" && s.revision === 2,
  )!;

  const svgW = 640;
  const panelH = compact ? 104 : 122;
  const gap = compact ? 22 : 26;
  const padL = 52;
  const padR = 24;
  const padT = 22;
  const padB = 26;
  const plotW = svgW - padL - padR;
  const totalH = padT + panelH + gap + panelH + padB;

  const xAt = (idx: number) => padL + (idx / (series.length - 1)) * plotW;

  // 上面板：沉降 0..10 mm（阈值 5.0 mm）
  const setMin = 0;
  const setMax = 10;
  const ySet = (v: number) => padT + panelH - ((v - setMin) / (setMax - setMin)) * panelH;
  const setLine = series.map((s, i) => `${xAt(i)},${ySet(s.settlementMm)}`).join(" ");
  const setArea = `${padL},${padT + panelH} ${setLine} ${xAt(series.length - 1)},${padT + panelH}`;

  // 下面板：舱压 140..205 kPa（阈值 180 kPa）
  const pTop = padT + panelH + gap;
  const presMin = 140;
  const presMax = 205;
  const yPres = (v: number) => pTop + panelH - ((v - presMin) / (presMax - presMin)) * panelH;
  const presLine = series.map((s, i) => `${xAt(i)},${yPres(s.pressureKpa)}`).join(" ");

  return (
    <div style={{ width: "100%" }}>
      <svg
        viewBox={`0 0 ${svgW} ${totalH}`}
        style={{ width: "100%", height: "auto", display: "block" }}
        role="img"
        aria-label="GB-LINE-SEC01 地表沉降与泥水压力双指标监测时序图"
      >
        {/* 上面板标题 */}
        <text x={padL} y={13} fontSize="11" fontWeight="600" fill="var(--text)">
          累计地表沉降（mm）· 报警阈值 ≥ 5.0 mm
        </text>
        <text x={svgW - padR} y={13} textAnchor="end" fontSize="10.5" fill="var(--text-3)">
          向下为正 · 断面 GB-LINE-SEC01
        </text>

        {/* 上面板水平参考网格 */}
        {[0, 2.5, 5, 7.5, 10].map((tick) => {
          const y = ySet(tick);
          return (
            <g key={tick}>
              <line
                x1={padL}
                y1={y}
                x2={svgW - padR}
                y2={y}
                stroke={tick === 5 ? "var(--risk-1)" : "var(--border)"}
                strokeWidth={tick === 5 ? "1.3" : "0.8"}
                strokeDasharray={tick === 5 ? "4 3" : undefined}
              />
              <text
                x={padL - 8}
                y={y + 3.5}
                textAnchor="end"
                fontSize="10"
                fontFamily="var(--font-mono)"
                fill={tick === 5 ? "var(--risk-1-dark)" : "var(--text-3)"}
                fontWeight={tick === 5 ? "600" : "400"}
              >
                {tick.toFixed(1)}
              </text>
            </g>
          );
        })}

        {/* 沉降越限浅红背景带 */}
        <rect
          x={padL}
          y={ySet(10)}
          width={plotW}
          height={ySet(5) - ySet(10)}
          fill="rgba(217, 54, 62, 0.045)"
        />

        {/* 沉降折线与面积 */}
        <polygon points={setArea} fill="rgba(33, 102, 209, 0.07)" />
        <polyline points={setLine} fill="none" stroke="var(--blue)" strokeWidth="2.2" />

        {series.map((s, i) => {
          const cx = xAt(i);
          const cy = ySet(s.settlementMm);
          const hit = s.settlementMm >= 5.0;
          return (
            <g key={`set-${s.sampleKey}`}>
              <circle
                cx={cx}
                cy={cy}
                r={hit ? 4.5 : 3.5}
                fill={hit ? "var(--risk-1)" : "var(--blue)"}
                stroke="#ffffff"
                strokeWidth="1.5"
              />
              <text
                x={cx}
                y={cy - 8}
                textAnchor="middle"
                fontSize="10"
                fontWeight="600"
                fontFamily="var(--font-mono)"
                fill={hit ? "var(--risk-1-dark)" : "var(--text-2)"}
              >
                {s.settlementMm.toFixed(1)}
              </text>
              {s.sampleKey === "GB-LINE-S04" && (
                <text
                  x={cx}
                  y={cy + 14}
                  textAnchor="middle"
                  fontSize="9"
                  fill="var(--blue)"
                  fontWeight="600"
                >
                  14:06补录
                </text>
              )}
            </g>
          );
        })}

        {/* 下面板标题 */}
        <text x={padL} y={pTop - 8} fontSize="11" fontWeight="600" fill="var(--text)">
          土仓 / 泥水压力（kPa）· 报警阈值 &gt; 180.0 kPa
        </text>
        <text x={svgW - padR} y={pTop - 8} textAnchor="end" fontSize="10.5" fill="var(--risk-2-text)">
          S03–S04 联合触发 · S05 16:20 更正（182→174 kPa）
        </text>

        {/* 下面板网格 */}
        {[140, 160, 180, 200].map((tick) => {
          const y = yPres(tick);
          return (
            <g key={tick}>
              <line
                x1={padL}
                y1={y}
                x2={svgW - padR}
                y2={y}
                stroke={tick === 180 ? "var(--risk-2)" : "var(--border)"}
                strokeWidth={tick === 180 ? "1.3" : "0.8"}
                strokeDasharray={tick === 180 ? "4 3" : undefined}
              />
              <text
                x={padL - 8}
                y={y + 3.5}
                textAnchor="end"
                fontSize="10"
                fontFamily="var(--font-mono)"
                fill={tick === 180 ? "var(--risk-2-text)" : "var(--text-3)"}
                fontWeight={tick === 180 ? "600" : "400"}
              >
                {tick}
              </text>
            </g>
          );
        })}

        {/* 舱压越限浅橙背景带 */}
        <rect
          x={padL}
          y={yPres(205)}
          width={plotW}
          height={yPres(180) - yPres(205)}
          fill="rgba(249, 115, 22, 0.05)"
        />

        {/* 舱压折线 */}
        <polyline points={presLine} fill="none" stroke="#1b56b3" strokeWidth="2.2" />

        {/* S05 更正对照虚线（rev1=182 vs rev2=174） */}
        {(() => {
          const s05Idx = 4;
          const cx = xAt(s05Idx);
          const y1 = yPres(s05Rev1.pressureKpa);
          const y2 = yPres(s05Rev2.pressureKpa);
          return (
            <g>
              <line
                x1={cx}
                y1={y1}
                x2={cx}
                y2={y2}
                stroke="var(--review)"
                strokeWidth="1.4"
                strokeDasharray="2 2"
              />
              {useS05Rev2 && (
                <>
                  <circle
                    cx={cx}
                    cy={y1}
                    r={4}
                    fill="#ffffff"
                    stroke="var(--risk-2)"
                    strokeWidth="1.6"
                  />
                  <text
                    x={cx + 8}
                    y={y1 + 3}
                    fontSize="9"
                    fontFamily="var(--font-mono)"
                    fill="var(--text-3)"
                  >
                    rev1:182
                  </text>
                </>
              )}
            </g>
          );
        })()}

        {series.map((s, i) => {
          const cx = xAt(i);
          const cy = yPres(s.pressureKpa);
          const hit = s.pressureKpa > 180;
          return (
            <g key={`pres-${s.sampleKey}`}>
              <circle
                cx={cx}
                cy={cy}
                r={hit ? 4.5 : 3.5}
                fill={hit ? "var(--risk-2)" : "#1b56b3"}
                stroke="#ffffff"
                strokeWidth="1.5"
              />
              <text
                x={cx}
                y={s.sampleKey === "GB-LINE-S05" && useS05Rev2 ? cy + 14 : cy - 8}
                textAnchor="middle"
                fontSize="10"
                fontWeight="600"
                fontFamily="var(--font-mono)"
                fill={hit ? "var(--risk-2-text)" : "var(--text-2)"}
              >
                {s.pressureKpa.toFixed(0)}
              </text>
              {/* X 轴采样编号与时刻 */}
              <text
                x={cx}
                y={pTop + panelH + 13}
                textAnchor="middle"
                fontSize="10"
                fontWeight="600"
                fontFamily="var(--font-mono)"
                fill="var(--text)"
              >
                {s.sampleKey.replace("GB-LINE-", "")}
              </text>
              <text
                x={cx}
                y={pTop + panelH + 24}
                textAnchor="middle"
                fontSize="9"
                fill="var(--text-3)"
              >
                {s.stage.slice(0, 4)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
