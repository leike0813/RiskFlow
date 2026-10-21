import { useEffect, useMemo } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import AppShell from "../components/AppShell";
import { Card } from "../components/Card";
import { PageStateView } from "../components/PageStateView";
import { SectionTabs } from "../components/SectionTabs";
import { useEngineering, usePageQuery, useProjectPath } from "../api/engineering";
import { readAssessmentRecord, type AssessmentRecordView } from "../api/operations";
import { FieldCard } from "./assessmentResponseShared";
import {
  ASSESSMENT_ROUTE_TITLES,
  assessmentTabs,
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
export default function AssessmentMatrixPage() {
  const { selector } = useEngineering();
  const navigate = useNavigate();
  const projectPath = useProjectPath();
  const [searchParams] = useSearchParams();
  const selection = useMemo(() => parseAssessmentMatrixSelection(searchParams), [searchParams]);
  const record = selection.record.kind === "selected" ? selection.record.value : null;
  const matrix = selection.matrix.kind === "selected" ? selection.matrix.value : null;
  const riskInput = selection.riskInput.kind === "selected" ? selection.riskInput.value : null;

  // 精确记录先按原 record-read 核对矩阵发布：与附加矩阵选择矛盾时拒绝定位。
  const recordRead = usePageQuery<AssessmentRecordView | null>(
    (projectId, signal) =>
      record === null ? Promise.resolve(null) : readAssessmentRecord(projectId, record, signal),
    [record?.reference.entityId, record?.reference.versionId],
  );

  useEffect(() => {
    if (record === null || recordRead.state.kind !== "ready") return;
    const value = recordRead.state.value;
    if (value === null) return;
    if (matrix !== null) {
      const plot = value.matrixPlot.riskMatrixRef;
      if (
        plot.entityId !== matrix.reference.entityId ||
        plot.versionId !== matrix.reference.versionId
      ) {
        // 矛盾：明确不可定位，不丢弃冲突后重定向。
        return;
      }
    }
    navigate(
      projectPath(
        `assessment/records/${record.reference.entityId}?version=${record.reference.versionId}&tab=matrix`,
      ),
      { replace: true },
    );
  }, [record, matrix, recordRead.state, navigate, projectPath]);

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
    <AppShell
      activeNav="assessment"
      agentContext={selector.projectId === null ? [] : [selector.projectId]}
    >
      <div className="page">
        <header className="page-header">
          <div>
            <h1 className="page-title">{ASSESSMENT_ROUTE_TITLES["/assessment/matrix"]}</h1>
            <p className="page-subtitle">按各记录冻结的矩阵版本分组解释已登记落点</p>
          </div>
        </header>
        <SectionTabs items={assessmentTabs} />

        {selection.conflicting ? (
          <Card title="风险矩阵">
            <p className="ar-note">记录与风险输入是两种互斥主体，不能同时给出；该地址不可定位。</p>
          </Card>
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
          <AssessmentMatrixSection target={target} />
        )}
      </div>
    </AppShell>
  );
}
