import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { EvaluationUnitRefV1 } from "@riskflow/contracts/ports";
import { PageStateView } from "../components/PageStateView";
import { RiskBadge } from "../components/RiskBadge";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { useEngineering, usePageQuery, useProjectPath } from "../api/engineering";
import {
  readAssessmentRecordCatalog,
  readCurrentReleaseSet,
  readKnowledgeRelease,
  type AssessmentRecordCatalogItemView,
  type GovernanceReleaseView,
  type KindRef,
  type VersionRef,
} from "../api/operations";
import {
  RiskMatrixVersionChart,
  type RiskMatrixDefinition,
  type RiskMatrixMigration,
} from "../charts/RiskMatrixChart";
import { FieldCard, FieldRow, NextPageButton, VersionRefText } from "./assessmentResponseShared";
import "./assessment-response.css";

/**
 * 矩阵定义直接由版本化风险矩阵发布正文投影：刻度取真实分带标识（落点按同一标识匹配），
 * 等级顺序取登记的 ordinal。页面不假设 5×5，也不假设等级是四档。可接受区需要另行取得
 * 风险可接受阈值正文才可绘制，本区不据等级顺序推测阈值，因此不渲染该边界。
 */
const definitionOf = (
  release: GovernanceReleaseView,
): {
  readonly definition: RiskMatrixDefinition;
  readonly matrixId: string;
} | null => {
  if (release.body.definitionType !== "risk-matrix") return null;
  const matrix = release.body.matrix;
  const levels = [...matrix.riskLevels].sort((a, b) => a.ordinal - b.ordinal);
  const cellLevels = matrix.possibilityBands.map((possibilityBand) =>
    matrix.consequenceBands.map((consequenceBand) => {
      const cell = matrix.cells.find(
        (candidate) =>
          candidate.possibilityBandId === possibilityBand.bandId &&
          candidate.consequenceBandId === consequenceBand.bandId,
      );
      return cell?.riskLevelId ?? "";
    }),
  );
  return {
    matrixId: matrix.matrixId,
    definition: {
      probability: {
        label: "发生可能性 P",
        ticks: matrix.possibilityBands.map((band) => band.bandId),
        tickLabels: matrix.possibilityBands.map((_, index) => `第${index + 1}档`),
      },
      consequence: {
        label: "后果严重度 C",
        ticks: matrix.consequenceBands.map((band) => band.bandId),
        tickLabels: matrix.consequenceBands.map((_, index) => `第${index + 1}档`),
      },
      levels: levels.map((level) => ({
        key: level.levelId,
        label: `第 ${level.ordinal} 级`,
        // 配色只由发布登记的顺序决定；不在界面重算分带或等级。
        ordinal: level.ordinal,
      })),
      cellLevels,
    },
  };
};

const releaseKeyOf = (ref: VersionRef): string => ref.entityId + "@" + ref.versionId;

/** 冻结矩阵发布按引用去重后各自精确读取；并发上限 4，目录页内引用最多 50 条。 */
const MATRIX_READ_CONCURRENCY = 4;

const mapBounded = async <T, R>(
  items: readonly T[],
  limit: number,
  run: (item: T) => Promise<R>,
): Promise<R[]> => {
  const results: R[] = new Array(items.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    for (;;) {
      const index = next;
      next += 1;
      if (index >= items.length) return;
      results[index] = await run(items[index]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
};

/** 矩阵落点：来自记录保存的决策工件，界面不重算。 */
export interface AssessmentMatrixPlotV1 {
  readonly possibilityBandId: string;
  readonly consequenceBandId: string;
}

/** 精确选择：记录、矩阵发布、风险输入或无选择（当前页目录）。 */
export type AssessmentMatrixTargetV1 =
  | {
      readonly kind: "record";
      readonly releaseRef: VersionRef;
      readonly plots: readonly AssessmentMatrixPlotV1[];
    }
  | {
      readonly kind: "release";
      readonly releaseRef: VersionRef;
      readonly riskInput: KindRef | null;
    }
  | { readonly kind: "risk-input"; readonly riskInput: KindRef }
  | { readonly kind: "catalog" };

interface MatrixGroupV1 {
  readonly key: string;
  readonly releaseRef: VersionRef;
  readonly plots: readonly AssessmentMatrixPlotV1[];
  readonly records: readonly AssessmentRecordCatalogItemView[];
}

interface MatrixReadResultV1 {
  readonly groups: readonly (MatrixGroupV1 & { readonly release: GovernanceReleaseView | null })[];
  /** 当前目标这一页目录的续页游标；只有读目录的分支会给出。 */
  readonly nextCursor?: string;
}

const plotsOf = (items: readonly AssessmentRecordCatalogItemView[]): AssessmentMatrixPlotV1[] =>
  items.map((item) => ({
    possibilityBandId: item.matrixPlot.possibilityBandId,
    consequenceBandId: item.matrixPlot.consequenceBandId,
  }));

/**
 * 投影同一冻结矩阵发布分组内、当前已读页同时包含前驱与后继且落点格位变化的纯视觉迁移连线。
 * 绝不跨矩阵版本连线，也不跨页补前驱。
 */
export const projectSameVersionMigrationsV1 = (
  records: readonly AssessmentRecordCatalogItemView[],
  releaseRef: VersionRef,
): RiskMatrixMigration[] => {
  const expectedKey = releaseKeyOf(releaseRef);
  const byRecordKey = new Map<string, AssessmentRecordCatalogItemView>();
  for (const record of records) {
    if (releaseKeyOf(record.matrixPlot.riskMatrixRef) !== expectedKey) continue;
    byRecordKey.set(releaseKeyOf(record.assessmentRecordRef.reference), record);
  }
  const migrations: RiskMatrixMigration[] = [];
  for (const record of byRecordKey.values()) {
    const previousRef = record.previousAssessmentRecordRef;
    if (previousRef === undefined) continue;
    const predecessor = byRecordKey.get(releaseKeyOf(previousRef.reference));
    if (predecessor === undefined) continue;
    if (
      predecessor.matrixPlot.possibilityBandId === record.matrixPlot.possibilityBandId &&
      predecessor.matrixPlot.consequenceBandId === record.matrixPlot.consequenceBandId
    ) {
      continue;
    }
    migrations.push({
      fromPossibilityBandId: predecessor.matrixPlot.possibilityBandId,
      fromConsequenceBandId: predecessor.matrixPlot.consequenceBandId,
      toPossibilityBandId: record.matrixPlot.possibilityBandId,
      toConsequenceBandId: record.matrixPlot.consequenceBandId,
      label: `${record.riskEventSummary ?? "重评记录"}：${predecessor.matrixPlot.possibilityBandId}×${predecessor.matrixPlot.consequenceBandId} → ${record.matrixPlot.possibilityBandId}×${record.matrixPlot.consequenceBandId}`,
    });
  }
  return migrations;
};

/** 目标完整身份：kind、引用 kind/id/version 与记录落点，任一变化都不得复用上一页游标。 */
const targetKeyOf = (target: AssessmentMatrixTargetV1): string => {
  if (target.kind === "record") {
    return JSON.stringify([
      "record",
      target.releaseRef.entityId,
      target.releaseRef.versionId,
      target.plots.map((plot) => [plot.possibilityBandId, plot.consequenceBandId]),
    ]);
  }
  if (target.kind === "release") {
    return JSON.stringify([
      "release",
      target.releaseRef.entityId,
      target.releaseRef.versionId,
      target.riskInput === null
        ? null
        : [
            target.riskInput.kind,
            target.riskInput.reference.entityId,
            target.riskInput.reference.versionId,
          ],
    ]);
  }
  if (target.kind === "risk-input") {
    return JSON.stringify([
      "risk-input",
      target.riskInput.kind,
      target.riskInput.reference.entityId,
      target.riskInput.reference.versionId,
    ]);
  }
  return JSON.stringify(["catalog"]);
};

/** 按冻结发布分组：同标识不同 kind／版本不合并。 */
const groupByRelease = (items: readonly AssessmentRecordCatalogItemView[]): MatrixGroupV1[] => {
  const byRelease = new Map<string, AssessmentRecordCatalogItemView[]>();
  for (const item of items) {
    const key = releaseKeyOf(item.matrixPlot.riskMatrixRef);
    const bucket = byRelease.get(key);
    if (bucket === undefined) byRelease.set(key, [item]);
    else bucket.push(item);
  }
  return [...byRelease.entries()].map(([key, grouped]) => ({
    key,
    releaseRef: grouped[0]!.matrixPlot.riskMatrixRef,
    plots: plotsOf(grouped),
    records: grouped,
  }));
};

/**
 * P-RA-06 共享冻结矩阵区（design D-02、D-06）。
 *
 * 同一份内容供评估详情与保留的无导航矩阵路径使用：定义与配色取精确发布正文，
 * 落点取记录保存的决策工件。各发布组独立失败，有效组不被另组故障抹去；
 * 读取失败只让本区失败，不让已获准的评估正文消失，也不退回当前矩阵版本。
 */
export default function AssessmentMatrixSection({
  target,
  unit,
}: {
  readonly target: AssessmentMatrixTargetV1;
  readonly unit?: EvaluationUnitRefV1;
}) {
  const { selector } = useEngineering();
  const projectPath = useProjectPath();
  // 续页游标绑定工程与完整目标（含记录落点）：目标一换即丢弃上一页，不自动续读全库。
  const targetKey = JSON.stringify([
    selector.projectId,
    selector.revisionId,
    selector.assessmentSources ?? null,
    targetKeyOf(target),
    unit ?? null,
  ]);
  const [pageCursor, setPageCursor] = useState<{ readonly key: string; readonly cursor: string }>();
  const [showMigrations, setShowMigrations] = useState(true);
  const cursor =
    pageCursor !== undefined && pageCursor.key === targetKey ? pageCursor.cursor : undefined;
  useEffect(() => {
    setPageCursor(undefined);
  }, [targetKey]);

  const matrix = usePageQuery<MatrixReadResultV1>(
    async (projectId, signal) => {
      const groups: MatrixGroupV1[] = [];
      let nextCursor: string | undefined;
      if (target.kind === "record") {
        groups.push({
          key: releaseKeyOf(target.releaseRef),
          releaseRef: target.releaseRef,
          plots: target.plots,
          records: [],
        });
      } else if (target.kind === "release") {
        const page =
          target.riskInput === null
            ? null
            : await readAssessmentRecordCatalog(
                projectId,
                {
                  riskInput: target.riskInput,
                  riskMatrixVersion: target.releaseRef,
                  ...(cursor === undefined ? {} : { cursor }),
                },
                signal,
              );
        nextCursor = page?.nextCursor;
        groups.push({
          key: releaseKeyOf(target.releaseRef),
          releaseRef: target.releaseRef,
          plots: page === null ? [] : plotsOf(page.items),
          records: page?.items ?? [],
        });
      } else {
        const page = await readAssessmentRecordCatalog(
          projectId,
          {
            ...(target.kind === "risk-input" ? { riskInput: target.riskInput } : {}),
            ...(target.kind === "catalog" && unit !== undefined ? { unit } : {}),
            ...(cursor === undefined ? {} : { cursor }),
          },
          signal,
        );
        nextCursor = page.nextCursor;
        groups.push(...groupByRelease(page.items));
        if (groups.length === 0 && target.kind === "catalog") {
          // 页内没有记录时才读当前获准的矩阵发布，只用于呈现合法空网格。
          const set = await readCurrentReleaseSet(projectId, signal);
          const ref = set.find((entry) => entry.definitionType === "risk-matrix")?.releaseRef;
          if (ref !== undefined) {
            groups.push({
              key: releaseKeyOf(ref.reference),
              releaseRef: ref.reference,
              plots: [],
              records: [],
            });
          }
        }
      }
      const unique = new Map<string, VersionRef>();
      for (const group of groups) unique.set(group.key, group.releaseRef);
      const refs = [...unique.values()].slice(0, 50);
      const releases = await mapBounded(refs, MATRIX_READ_CONCURRENCY, async (reference) => {
        try {
          return await readKnowledgeRelease(
            projectId,
            { kind: "knowledge-release", reference },
            signal,
          );
        } catch {
          // 单个发布读取失败只让该组失败，不影响其它组。
          return null;
        }
      });
      const releaseByKey = new Map(
        refs.map((reference, index) => [releaseKeyOf(reference), releases[index] ?? null]),
      );
      return {
        groups: groups.map((group) => ({
          ...group,
          release: releaseByKey.get(group.key) ?? null,
        })),
        ...(nextCursor === undefined ? {} : { nextCursor }),
      };
    },
    [targetKey, cursor],
  );

  return (
    <>
      <PageStateView
        state={matrix.state}
        title="风险矩阵"
        emptyMessage="该选择暂无已登记的落点"
        onRetry={matrix.retry}
      >
        {({ groups }) =>
          groups.length === 0 ? (
            <FieldCard title="风险矩阵">
              <p className="ar-note">当前工程尚无已生效的风险矩阵发布，无法绘制矩阵。</p>
            </FieldCard>
          ) : (
            groups.map((group, index) => {
              const built = group.release === null ? null : definitionOf(group.release);
              return (
                <div key={group.key} style={index === 0 ? undefined : { marginTop: 16 }}>
                  <FieldCard title="风险矩阵">
                    {group.release === null ? (
                      <>
                        <p className="ar-note">
                          该矩阵发布读取失败，本组不可用；不影响其它组与已获准的评估正文。
                        </p>
                        <button type="button" className="ar-chip" onClick={matrix.retry}>
                          重试
                        </button>
                      </>
                    ) : built === null ? (
                      <p className="ar-note">该发布不是风险矩阵定义，本组不可用。</p>
                    ) : (
                      <>
                        {(() => {
                          const groupMigrations = projectSameVersionMigrationsV1(
                            group.records,
                            group.releaseRef,
                          );
                          return (
                            <>
                              {groupMigrations.length > 0 && (
                                <div className="rf-matrix-toolbar">
                                  <label className="rf-matrix-toggle">
                                    <input
                                      type="checkbox"
                                      checked={showMigrations}
                                      onChange={(event) => setShowMigrations(event.target.checked)}
                                    />
                                    显示同版本本页迁移路径（{groupMigrations.length} 条）
                                  </label>
                                </div>
                              )}
                              <div className="rf-matrix-viz-box">
                                <RiskMatrixVersionChart
                                  definition={built.definition}
                                  title="P/C 风险矩阵"
                                  emptyMessage="该矩阵版本下本页暂无落点"
                                  plots={group.plots}
                                  migrations={showMigrations ? groupMigrations : []}
                                />
                              </div>
                            </>
                          );
                        })()}
                        {group.release.body.definitionType === "risk-matrix" ? (
                          <div className="ov-source-row">
                            {(
                              [
                                ["发生可能性 P", group.release.body.matrix.possibilityBands],
                                ["后果严重性 C", group.release.body.matrix.consequenceBands],
                              ] as const
                            ).map(([axis, bands]) => (
                              <div key={axis}>
                                <h3>{axis}</h3>
                                <ul className="ar-ref-list">
                                  {bands.map((band, index) => (
                                    <li key={band.bandId}>
                                      第{index + 1}档 [{band.lower}, {band.upper}
                                      {index === bands.length - 1 ? "]" : ")"}
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            ))}
                          </div>
                        ) : null}
                        <dl style={{ marginTop: 12 }}>
                          <FieldRow label="矩阵发布">
                            <VersionRefText reference={group.release.releaseRef.reference} />
                          </FieldRow>
                          <FieldRow label="矩阵定义">
                            <VersionRefText reference={group.release.definitionRef.reference} />
                          </FieldRow>
                          <FieldRow label="生效时点">
                            <span className="mono">{group.release.effectiveFrom}</span>
                          </FieldRow>
                          <FieldRow label="本页落点数">
                            <span className="mono">{group.plots.length}</span>
                          </FieldRow>
                        </dl>
                      </>
                    )}
                    {group.records.length > 0 && (
                      <div
                        className="ar-table-scroll"
                        role="region"
                        aria-label="矩阵评估记录表"
                        tabIndex={0}
                      >
                        <table className="data-table" style={{ marginTop: 12 }}>
                          <thead>
                            <tr>
                              <th>评估记录</th>
                              <th>矩阵版本</th>
                              <th>落点</th>
                              <th>风险等级</th>
                            </tr>
                          </thead>
                          <tbody>
                            {group.records.map((record) => (
                              <tr key={record.assessmentRecordRef.reference.entityId}>
                                <td>
                                  <Link
                                    className="mono"
                                    to={projectPath(
                                      "assessment/records/" +
                                        record.assessmentRecordRef.reference.entityId +
                                        "?version=" +
                                        record.assessmentRecordRef.reference.versionId,
                                    )}
                                  >
                                    {record.riskEventSummary ??
                                      `评估 · ${record.occurredAt.slice(0, 19).replace("T", " ")}`}
                                  </Link>
                                </td>
                                <td className="mono">
                                  {record.matrixPlot.riskMatrixRef.versionId}
                                </td>
                                <td className="mono">
                                  P {record.likelihoodScore} · C {record.consequenceScore}
                                </td>
                                <td className="mono">
                                  <RiskBadge
                                    levelId={record.matrixPlot.riskLevelId}
                                    ordinal={record.matrixPlot.riskLevelOrdinal}
                                    displayName={`第 ${record.matrixPlot.riskLevelOrdinal} 级`}
                                  />
                                  <TechnicalDetails
                                    items={[
                                      {
                                        label: "矩阵分带",
                                        value: `${record.matrixPlot.possibilityBandId} × ${record.matrixPlot.consequenceBandId}`,
                                      },
                                    ]}
                                  />
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </FieldCard>
                </div>
              );
            })
          )
        }
      </PageStateView>
      <NextPageButton
        nextCursor={matrix.state.kind === "ready" ? matrix.state.value.nextCursor : undefined}
        onContinue={(next) => setPageCursor({ key: targetKey, cursor: next })}
      />
    </>
  );
}
