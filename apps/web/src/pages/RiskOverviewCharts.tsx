import { useState } from "react";
import { usePageQuery } from "../api/engineering";
import {
  listMonitoringSeries,
  readKnowledgeRelease,
  readMonitoringSnapshot,
  type KindRef,
  type MonitoringSeriesPageView,
  type MonitoringSnapshotView,
  type VersionRef,
} from "../api/operations";
import { TrendLine } from "../charts/TrendLine";
import { Card } from "../components/Card";
import { PageStateView } from "../components/PageStateView";
import { RiskBadge } from "../components/RiskBadge";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { useChartTheme } from "../theme/DesignSystemProvider";
import { presentRiskLevel, RISK_COLOR_UNDEFINED_MESSAGE } from "../theme/riskPresentation";

const refKey = (ref: VersionRef): string => `${ref.entityId}@${ref.versionId}`;

const seriesKey = (series: { readonly monitoringSeriesRef: KindRef }): string =>
  refKey(series.monitoringSeriesRef.reference);

const useFrozenRiskMatrix = (matrixRef: VersionRef | undefined) => {
  const matrix = usePageQuery(
    async (projectId, signal) => {
      if (matrixRef === undefined) return null;
      const release = await readKnowledgeRelease(
        projectId,
        { kind: "knowledge-release", reference: matrixRef },
        signal,
      );
      return release.body.definitionType === "risk-matrix" ? release.body.matrix : null;
    },
    [matrixRef?.entityId, matrixRef?.versionId],
  );
  const ordinalOf = (levelId: string): number | undefined =>
    matrix.state.kind === "ready"
      ? matrix.state.value?.riskLevels.find((entry) => entry.levelId === levelId)?.ordinal
      : undefined;
  const labelOf = (levelId: string): string => {
    const ordinal = ordinalOf(levelId);
    return ordinal === undefined ? "等级名称未登记" : `第 ${ordinal} 级`;
  };
  const matrixUnreadable =
    matrix.state.kind === "error" ||
    matrix.state.kind === "forbidden" ||
    matrix.state.kind === "unavailable";
  return { matrix, ordinalOf, labelOf, matrixUnreadable };
};

const DONUT_RADIUS = 46;
const DONUT_CIRCUMFERENCE = 2 * Math.PI * DONUT_RADIUS;

/**
 * 按单个冻结矩阵版本渲染受控 SVG 环形图（IP-07 / D-08，对齐原型 app.js:295-360）。
 * 颜色唯一取自 `presentRiskLevel`；不可映射等级单独列出并显式说明，不混入已定义风险色。
 */
export function AssessmentDonutChart({
  levels,
  matrixRef,
}: {
  levels: readonly { readonly levelId: string; readonly count: number }[];
  matrixRef: VersionRef | undefined;
}) {
  const theme = useChartTheme();
  const { matrix, ordinalOf, labelOf, matrixUnreadable } = useFrozenRiskMatrix(matrixRef);
  const presented = levels
    .map((level) => {
      const ordinal = ordinalOf(level.levelId);
      const label = labelOf(level.levelId);
      const presentation = presentRiskLevel(
        { levelId: level.levelId, ordinal, displayName: label },
        theme,
      );
      return { ...level, ordinal, label, presentation };
    })
    .sort(
      (left, right) =>
        (left.ordinal ?? Number.MAX_SAFE_INTEGER) - (right.ordinal ?? Number.MAX_SAFE_INTEGER) ||
        left.levelId.localeCompare(right.levelId),
    );
  const total = presented.reduce((sum, item) => sum + item.count, 0);
  const mappedItems = presented.filter((item) => item.presentation.mapped);
  const unmappedItems = presented.filter((item) => !item.presentation.mapped);

  let offset = 0;
  const arcs = presented
    .filter((item) => item.count > 0)
    .map((item) => {
      const length = total === 0 ? 0 : (item.count / total) * DONUT_CIRCUMFERENCE;
      const dashOffset = -offset;
      offset += length;
      const stroke = item.presentation.mapped
        ? (item.presentation.solid ?? item.presentation.foreground)
        : "var(--border-strong)";
      return (
        <circle
          key={item.levelId}
          cx="64"
          cy="64"
          r={DONUT_RADIUS}
          fill="none"
          stroke={stroke}
          strokeWidth="14"
          strokeDasharray={`${Math.max(0, length - 2)} ${DONUT_CIRCUMFERENCE}`}
          strokeDashoffset={dashOffset}
          transform="rotate(-90 64 64)"
        />
      );
    });

  return (
    <div className="ov-donut-group" data-matrix-donut={matrixRef ? refKey(matrixRef) : "none"}>
      {matrixRef !== undefined ? (
        <div className="ov-donut-group-head">
          <span className="rf-chip rf-chip--neutral">冻结矩阵版本 {matrixRef.versionId}</span>
          <span className="ov-note">共 {total} 条评估记录</span>
        </div>
      ) : null}
      {total === 0 ? (
        <div className="rf-donut-wrap">
          <svg
            width="128"
            height="128"
            viewBox="0 0 128 128"
            role="img"
            aria-label="当前冻结矩阵暂无评估记录"
          >
            <circle
              cx="64"
              cy="64"
              r={DONUT_RADIUS}
              fill="none"
              stroke="var(--border)"
              strokeWidth="14"
            />
            <text
              x="64"
              y="62"
              textAnchor="middle"
              fontSize="22"
              fontWeight="600"
              fill="var(--text-3)"
              fontFamily="var(--font-mono)"
            >
              0
            </text>
            <text x="64" y="80" textAnchor="middle" fontSize="11" fill="var(--text-3)">
              暂无评估
            </text>
          </svg>
          <p className="ov-note">当前冻结矩阵暂无评估记录。</p>
        </div>
      ) : (
        <div className="rf-donut-wrap">
          <svg
            width="128"
            height="128"
            viewBox="0 0 128 128"
            className="rf-donut-svg"
            role="img"
            aria-label={`冻结矩阵风险等级分布环形图，共 ${total} 条评估记录`}
          >
            <circle
              cx="64"
              cy="64"
              r={DONUT_RADIUS}
              fill="none"
              stroke="var(--surface-muted)"
              strokeWidth="14"
            />
            {arcs}
            <text
              x="64"
              y="61"
              textAnchor="middle"
              fontSize="22"
              fontWeight="600"
              fill="var(--text)"
              fontFamily="var(--font-mono)"
            >
              {total}
            </text>
            <text x="64" y="79" textAnchor="middle" fontSize="11" fill="var(--text-3)">
              已登记评估
            </text>
          </svg>
          <div className="rf-donut-legend">
            {mappedItems.map((item) => {
              const pct = Math.round((item.count / total) * 100);
              return (
                <div className="rf-legend-row" key={item.levelId}>
                  <span className="rf-legend-label">
                    <span
                      className="rf-legend-swatch"
                      aria-hidden="true"
                      style={{
                        background: item.presentation.solid ?? item.presentation.foreground,
                      }}
                    />
                    <span>{item.label}</span>
                  </span>
                  <span className="mono ov-legend-count">
                    <strong>{item.count}</strong> 条（{pct}%）
                  </span>
                </div>
              );
            })}
            {unmappedItems.length > 0 ? (
              <div className="ov-donut-unmapped" data-unmapped-levels="true">
                <p className="ov-note">未映射等级（{RISK_COLOR_UNDEFINED_MESSAGE}）</p>
                {unmappedItems.map((item) => {
                  const pct = Math.round((item.count / total) * 100);
                  return (
                    <div className="rf-legend-row" key={item.levelId}>
                      <RiskBadge
                        levelId={item.levelId}
                        ordinal={item.ordinal}
                        displayName={item.label}
                      />
                      <span className="mono ov-legend-count">
                        <strong>{item.count}</strong> 条（{pct}%）
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : null}
          </div>
        </div>
      )}
      {matrixUnreadable ? (
        <p className="ov-note">
          矩阵等级说明暂不可读，记录数保持原统计。
          <button type="button" className="ar-chip" onClick={matrix.retry}>
            重试
          </button>
        </p>
      ) : null}
      <TechnicalDetails
        items={[
          ...(matrixRef === undefined ? [] : [{ label: "矩阵版本", value: refKey(matrixRef) }]),
          ...levels.map((level) => ({ label: "风险等级", value: level.levelId })),
        ]}
      />
    </div>
  );
}

/** 等级分布与 P/C 汇总共用所选冻结矩阵版本；等级只按该版本发布的 ordinal 呈现。 */
export function AssessmentMatrixSummary({
  levels,
  scoreCounts,
  matrixRef,
}: {
  levels: readonly { readonly levelId: string; readonly count: number }[];
  scoreCounts:
    | readonly {
        readonly likelihoodScore: number;
        readonly consequenceScore: number;
        readonly riskLevelId: string;
        readonly count: number;
      }[]
    | undefined;
  matrixRef: VersionRef | undefined;
}) {
  const theme = useChartTheme();
  const { matrix, ordinalOf, labelOf, matrixUnreadable } = useFrozenRiskMatrix(matrixRef);
  const presented = levels.map((level) => {
    const ordinal = ordinalOf(level.levelId);
    return { ...level, ordinal, label: labelOf(level.levelId) };
  });
  const total = levels.reduce((sum, level) => sum + level.count, 0);
  const scores = scoreCounts ?? [];
  const scoreRows = [...scores].sort(
    (left, right) =>
      left.likelihoodScore - right.likelihoodScore ||
      left.consequenceScore - right.consequenceScore ||
      (ordinalOf(left.riskLevelId) ?? Number.MAX_SAFE_INTEGER) -
        (ordinalOf(right.riskLevelId) ?? Number.MAX_SAFE_INTEGER) ||
      left.riskLevelId.localeCompare(right.riskLevelId),
  );
  const scoreTotal = scores.reduce((sum, row) => sum + row.count, 0);

  return (
    <>
      {levels.length === 0 ? (
        <p className="ov-note">当前冻结矩阵暂无评估记录</p>
      ) : (
        <>
          <div className="ov-distribution-strip" aria-hidden="true">
            {presented.map((level) => (
              <span
                key={level.levelId}
                style={{
                  flexGrow: level.count,
                  background: presentRiskLevel(
                    { levelId: level.levelId, ordinal: level.ordinal },
                    theme,
                  ).background,
                }}
              />
            ))}
          </div>
          <table className="data-table">
            <thead>
              <tr>
                <th>风险等级</th>
                <th>记录数</th>
                <th>占比</th>
              </tr>
            </thead>
            <tbody>
              {presented.map((level) => (
                <tr key={level.levelId}>
                  <td>
                    {level.ordinal === undefined ? (
                      level.label
                    ) : (
                      <RiskBadge
                        levelId={level.levelId}
                        ordinal={level.ordinal}
                        displayName={level.label}
                      />
                    )}
                  </td>
                  <td className="mono">{level.count}</td>
                  <td className="mono">
                    {total === 0 ? 0 : Math.round((level.count / total) * 100)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <h4 className="ov-subtitle">P/C 汇总</h4>
      {scoreRows.length === 0 ? (
        <p className="ov-note">当前矩阵版本暂无 P/C 汇总。</p>
      ) : (
        <div className="ov-table-scroll">
          <table className="data-table">
            <caption>共 {scoreTotal} 条记录，按发生可能性 P 升序。</caption>
            <thead>
              <tr>
                <th>发生可能性 P</th>
                <th>后果严重性 C</th>
                <th>风险等级</th>
                <th>记录数</th>
              </tr>
            </thead>
            <tbody>
              {scoreRows.map((row) => {
                const ordinal = ordinalOf(row.riskLevelId);
                return (
                  <tr key={`${row.likelihoodScore}:${row.consequenceScore}:${row.riskLevelId}`}>
                    <td className="mono">{row.likelihoodScore}</td>
                    <td className="mono">{row.consequenceScore}</td>
                    <td>
                      {ordinal === undefined ? (
                        labelOf(row.riskLevelId)
                      ) : (
                        <RiskBadge
                          levelId={row.riskLevelId}
                          ordinal={ordinal}
                          displayName={labelOf(row.riskLevelId)}
                        />
                      )}
                    </td>
                    <td className="mono">{row.count}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {matrixUnreadable ? (
        <p className="ov-note">
          矩阵等级说明暂不可读，记录数保持原统计。
          <button type="button" className="ar-chip" onClick={matrix.retry}>
            重试
          </button>
        </p>
      ) : null}
      <TechnicalDetails
        items={[
          ...(matrixRef === undefined ? [] : [{ label: "矩阵版本", value: refKey(matrixRef) }]),
          ...[
            ...new Set([
              ...levels.map((level) => level.levelId),
              ...scores.map((row) => row.riskLevelId),
            ]),
          ].map((levelId) => ({ label: "风险等级", value: levelId })),
        ]}
      />
    </>
  );
}

const MONITORING_POINTS_PAGE_SIZE = 50;

const POINT_STATUS_LABEL: Record<
  MonitoringSnapshotView["alignedPoints"][number]["status"],
  string
> = {
  available: "可用",
  interpolated: "插值",
  missing: "缺测",
};

const AVAILABILITY_LABEL: Record<string, string> = {
  available: "可用",
  partial: "部分可用",
  unavailable: "不可用",
};

function MonitoringPointsTable({
  points,
  unit,
}: {
  points: MonitoringSnapshotView["alignedPoints"];
  unit: string;
}) {
  const [page, setPage] = useState(0);
  const pageCount = Math.max(1, Math.ceil(points.length / MONITORING_POINTS_PAGE_SIZE));
  const current = Math.min(page, pageCount - 1);
  const rows = points.slice(
    current * MONITORING_POINTS_PAGE_SIZE,
    (current + 1) * MONITORING_POINTS_PAGE_SIZE,
  );
  return (
    <details className="ov-points">
      <summary>查看同值数据（{points.length} 点）</summary>
      <table className="data-table">
        <caption>每页最多 {MONITORING_POINTS_PAGE_SIZE} 点；缺测保留为缺测，不补值。</caption>
        <thead>
          <tr>
            <th>采样时间</th>
            <th>测值{unit === "" ? "" : `（${unit}）`}</th>
            <th>状态</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((point, index) => (
            <tr key={`${point.sampledAt}:${index}`}>
              <td className="mono">{point.sampledAt.slice(0, 19).replace("T", " ")}</td>
              <td className="mono">
                {point.value === null || point.status === "missing" ? "—" : point.value}
              </td>
              <td>{POINT_STATUS_LABEL[point.status]}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {pageCount > 1 ? (
        <div className="ov-points-pager">
          <button
            type="button"
            className="ar-chip"
            disabled={current === 0}
            onClick={() => setPage(current - 1)}
          >
            上一页
          </button>
          <span className="mono">
            第 {current + 1} / {pageCount} 页
          </span>
          <button
            type="button"
            className="ar-chip"
            disabled={current >= pageCount - 1}
            onClick={() => setPage(current + 1)}
          >
            下一页
          </button>
        </div>
      ) : null}
    </details>
  );
}

type MonitoringSnapshotSelection =
  | { readonly read: false }
  | {
      readonly read: true;
      readonly value: MonitoringSnapshotView;
      readonly matched: boolean;
    };

/** 目录与快照各自读取；默认本页首个有冻结快照的序列，缺测点断开曲线。 */
export function OverviewMonitoringChart({ scopeKey }: { scopeKey: string }) {
  const [paging, setPaging] = useState<{ readonly key: string; readonly cursor: string }>();
  const [choice, setChoice] = useState<{ readonly key: string; readonly seriesKey: string }>();
  const cursor = paging?.key === scopeKey ? paging.cursor : undefined;

  const catalog = usePageQuery<MonitoringSeriesPageView>(
    (projectId, signal) =>
      listMonitoringSeries(projectId, cursor === undefined ? {} : { cursor }, signal),
    [scopeKey, cursor],
  );
  const items = catalog.state.kind === "ready" ? catalog.state.value.items : [];
  const selectedKey = choice?.key === scopeKey ? choice.seriesKey : undefined;
  const selected =
    items.find((item) => seriesKey(item) === selectedKey) ??
    items.find((item) => item.latestSnapshotRef !== undefined);
  const selectedSeriesKey = selected === undefined ? "" : seriesKey(selected);
  const selectedSnapshotRef = selected?.latestSnapshotRef;
  const selectedSnapshotKey =
    selectedSnapshotRef === undefined ? "" : refKey(selectedSnapshotRef.reference);

  const snapshot = usePageQuery<MonitoringSnapshotSelection>(
    async (projectId, signal) => {
      if (selected === undefined || selected.latestSnapshotRef === undefined) {
        return { read: false };
      }
      const requestedSnapshot = selected.latestSnapshotRef.reference;
      const requestedSeries = selected.monitoringSeriesRef.reference;
      const value = await readMonitoringSnapshot(projectId, selected.latestSnapshotRef, [], signal);
      const snapshotRef = value.monitoringSnapshotRef.reference;
      const seriesRef = value.monitoringSeriesRef.reference;
      return {
        read: true,
        value,
        matched:
          refKey(snapshotRef) === refKey(requestedSnapshot) &&
          refKey(seriesRef) === refKey(requestedSeries),
      };
    },
    [scopeKey, selectedSeriesKey, selectedSnapshotKey],
  );

  return (
    <PageStateView
      state={catalog.state}
      title="监测曲线"
      emptyMessage="当前页没有获准监测序列"
      onRetry={catalog.retry}
    >
      {(page) => (
        <Card title="监测曲线" extra={<span className="ov-source-scope">工程内授权监测</span>}>
          <p className="ov-note">监测目录与曲线按工程授权范围读取，不随所选空间收窄。</p>
          {page.items.length === 0 ? (
            <p className="ov-note">当前页没有获准监测序列。</p>
          ) : (
            <>
              <div className="ov-monitor-toolbar">
                <label>
                  监测序列
                  <select
                    value={selected === undefined ? "" : selectedSeriesKey}
                    onChange={(event) => {
                      const next = page.items.find(
                        (item) => seriesKey(item) === event.currentTarget.value,
                      );
                      if (next !== undefined) {
                        setChoice({ key: scopeKey, seriesKey: seriesKey(next) });
                      }
                    }}
                  >
                    {page.items.map((item) => (
                      <option key={seriesKey(item)} value={seriesKey(item)}>
                        {item.monitoringObject} · {item.monitoringIndicator}
                        {item.latestSnapshotRef === undefined ? "（无可用快照）" : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <span className="ov-note">
                  本页 {page.items.length} 条，目录共 {page.totalCount} 条
                </span>
              </div>
              <PageStateView
                state={snapshot.state}
                title="监测曲线"
                emptyMessage="该监测序列尚无可用冻结快照，不生成曲线"
                onRetry={snapshot.retry}
              >
                {(selectedSnapshot) =>
                  !selectedSnapshot.read ? (
                    <p className="ov-note">该监测序列尚无可用冻结快照，不生成曲线。</p>
                  ) : !selectedSnapshot.matched ? (
                    <p className="ov-note">所选监测快照与监测序列不一致，已停止呈现。</p>
                  ) : (
                    (() => {
                      const value = selectedSnapshot.value;
                      if (selected === undefined) {
                        return <p className="ov-note">当前页没有可用监测序列。</p>;
                      }
                      const points = value.alignedPoints.map((point) => ({
                        date: point.sampledAt.slice(5, 19).replace("T", " "),
                        value:
                          point.value === null || point.status === "missing"
                            ? Number.NaN
                            : point.value,
                      }));
                      return (
                        <>
                          <p className="ov-note">
                            冻结窗口 {value.window.from.slice(0, 19).replace("T", " ")} 至{" "}
                            {value.window.to.slice(0, 19).replace("T", " ")}，监测截止{" "}
                            {value.cutoff.slice(0, 19).replace("T", " ")}；覆盖{" "}
                            {(value.coverageRatio * 100).toFixed(1)}%，状态{" "}
                            {AVAILABILITY_LABEL[value.availability] ?? value.availability}
                            。缺测点以断点保留。
                          </p>
                          {points.length === 0 ? (
                            <p className="ov-note">快照窗口内无对齐测点，不生成曲线。</p>
                          ) : (
                            <>
                              <div
                                className="ov-trend"
                                role="img"
                                aria-label={`${selected.monitoringObject} ${selected.monitoringIndicator} 冻结监测曲线`}
                              >
                                <TrendLine points={points} height={220} />
                              </div>
                              <MonitoringPointsTable
                                key={selectedSnapshotKey}
                                points={value.alignedPoints}
                                unit={selected.canonicalUnit}
                              />
                            </>
                          )}
                          <TechnicalDetails
                            items={[
                              { label: "监测序列", value: selectedSeriesKey },
                              { label: "监测快照", value: selectedSnapshotKey },
                            ]}
                          />
                        </>
                      );
                    })()
                  )
                }
              </PageStateView>
            </>
          )}
          {page.nextCursor === undefined ? null : (
            <button
              type="button"
              className="ar-chip"
              onClick={() => {
                setChoice(undefined);
                setPaging({ key: scopeKey, cursor: page.nextCursor! });
              }}
            >
              继续读取后续监测序列
            </button>
          )}
        </Card>
      )}
    </PageStateView>
  );
}

export function ProcessDistributionBars({
  processes,
}: {
  processes: readonly {
    readonly processNodeId: string;
    readonly processNodeName?: string;
    readonly count: number;
  }[];
}) {
  const sorted = [...processes].sort(
    (left, right) =>
      right.count - left.count || left.processNodeId.localeCompare(right.processNodeId),
  );
  const maximum = Math.max(1, ...sorted.map((item) => item.count));
  if (sorted.length === 0) return <p className="ov-note">当前统计范围内没有工序风险记录</p>;
  return (
    <table className="data-table">
      <thead>
        <tr>
          <th>工序</th>
          <th>风险记录版本数</th>
        </tr>
      </thead>
      <tbody>
        {sorted.map((item) => (
          <tr key={item.processNodeId}>
            <td>
              {item.processNodeName ?? "工序名称未登记"}
              <TechnicalDetails items={[{ label: "工序", value: item.processNodeId }]} />
            </td>
            <td>
              <span className="ov-process-count">
                <span aria-hidden="true" style={{ width: `${(item.count / maximum) * 100}%` }} />
                {item.count}
              </span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
