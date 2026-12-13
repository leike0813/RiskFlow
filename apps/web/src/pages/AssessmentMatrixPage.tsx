import { useEffect, useMemo } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { PageStateView } from "../components/PageStateView";
import { SectionTabs } from "../components/SectionTabs";
import { useCurrentUnit, usePageQuery, useProjectPath } from "../api/engineering";
import { readAssessmentRecord, type AssessmentRecordView } from "../api/operations";
import { FieldCard } from "./assessmentResponseShared";
import {
  ASSESSMENT_ROUTE_TITLES,
  assessmentTabsFor,
  parseAssessmentMatrixSelection,
} from "./assessmentShared";
import AssessmentMatrixSection from "./AssessmentMatrixSection";
import "./assessment-response.css";

/**
 * P-RA-06 无导航 P/C 风险矩阵读面（design D-03、D-06）。
 *
 * 精确记录定位到该记录详情的矩阵区；只有精确矩阵发布或精确风险输入时按所给引用读取；
 * 没有引用时保留原当前页矩阵分组与合法空网格。记录与风险输入同时给出即不可定位。
 */
export default function AssessmentMatrixPage({
  embedded = false,
}: {
  readonly embedded?: boolean;
}) {
  const navigate = useNavigate();
  const projectPath = useProjectPath();
  const [searchParams] = useSearchParams();
  const currentUnit = useCurrentUnit();
  const allScopes = searchParams.get("allScopes") === "1";
  const selection = useMemo(() => parseAssessmentMatrixSelection(searchParams), [searchParams]);
  const record = selection.record.kind === "selected" ? selection.record.value : null;
  const matrix = selection.matrix.kind === "selected" ? selection.matrix.value : null;
  const riskInput = selection.riskInput.kind === "selected" ? selection.riskInput.value : null;
  // 任何一项精确选择不成套（unavailable）或记录与风险输入互斥时整体拒绝：
  // 不发 record-read、不跳详情、不把非法项当缺省回落目录。
  const selectionReasons = [
    ...(selection.conflicting ? [{ code: "record-risk-input-conflict" }] : []),
    ...(selection.record.kind === "unavailable" ? [{ code: "record" }] : []),
    ...(selection.matrix.kind === "unavailable" ? [{ code: "matrix" }] : []),
    ...(selection.riskInput.kind === "unavailable" ? [{ code: "risk-input" }] : []),
  ];
  const selectionUnavailable = selectionReasons.length > 0;

  // 精确记录先按原 record-read 核对矩阵发布：与附加矩阵选择矛盾时拒绝定位。
  const recordRead = usePageQuery<AssessmentRecordView | null>(
    (projectId, signal) =>
      selectionUnavailable || record === null
        ? Promise.resolve(null)
        : readAssessmentRecord(projectId, record, signal),
    [record?.reference.entityId, record?.reference.versionId, selectionUnavailable],
  );

  // 记录与附加矩阵发布矛盾同样整体拒绝：核对后才跳转，不丢弃冲突项。
  const recordValue = recordRead.state.kind === "ready" ? recordRead.state.value : null;
  const recordMatrixMismatch =
    recordValue !== null &&
    matrix !== null &&
    (recordValue.matrixPlot.riskMatrixRef.entityId !== matrix.reference.entityId ||
      recordValue.matrixPlot.riskMatrixRef.versionId !== matrix.reference.versionId);
  const rejectionReasons = recordMatrixMismatch
    ? [...selectionReasons, { code: "record-matrix" }]
    : selectionReasons;
  const rejected = rejectionReasons.length > 0;

  useEffect(() => {
    if (rejected || record === null || recordRead.state.kind !== "ready") return;
    const value = recordRead.state.value;
    if (value === null) return;
    navigate(
      projectPath(
        `assessment/records/${record.reference.entityId}?version=${record.reference.versionId}&tab=matrix`,
      ),
      { replace: true },
    );
  }, [rejected, record, recordRead.state, navigate, projectPath]);

  const target = useMemo(() => {
    if (matrix !== null) {
      return {
        kind: "release" as const,
        releaseRef: {
          entityId: matrix.reference.entityId,
          versionId: matrix.reference.versionId,
        },
        riskInput,
      };
    }
    if (riskInput !== null) return { kind: "risk-input" as const, riskInput };
    return { kind: "catalog" as const };
  }, [matrix, riskInput]);

  return (
    <>
      <div className={embedded ? "" : "page"}>
        {!embedded && (
          <>
            <header className="page-header">
              <div>
                <h1 className="page-title">{ASSESSMENT_ROUTE_TITLES["/assessment?tab=matrix"]}</h1>
                <p className="page-subtitle">按各记录冻结的矩阵版本分组解释已登记落点</p>
              </div>
            </header>
            <SectionTabs items={assessmentTabsFor(allScopes)} />
          </>
        )}

        {rejected ? (
          <PageStateView
            state={{ kind: "unavailable", reasons: rejectionReasons }}
            title="风险矩阵"
          >
            {() => null}
          </PageStateView>
        ) : record !== null ? (
          <PageStateView
            state={recordRead.state}
            title="风险矩阵"
            emptyMessage="该记录暂无登记事实"
            onRetry={recordRead.retry}
          >
            {() => (
              <FieldCard title="风险矩阵">
                <p className="ar-note">
                  正在定位该记录冻结的矩阵区域
                  {matrix !== null ? "（所给矩阵发布与该记录不一致时不定位）" : ""}。
                </p>
              </FieldCard>
            )}
          </PageStateView>
        ) : (
          <AssessmentMatrixSection
            target={target}
            {...(allScopes || target.kind !== "catalog" || currentUnit === undefined
              ? {}
              : { unit: currentUnit })}
          />
        )}
      </div>
    </>
  );
}
