import { useState } from "react";
import { Link } from "react-router-dom";
import { readReviewActivities } from "../api/agentAuditOperations";
import { usePageQuery, useProjectPath } from "../api/engineering";
import type { KindRef } from "../api/operations";
import { Card } from "../components/Card";
import { formatLocalDateTimeV1 } from "../components/HistoryBatchList";
import { PageStateView } from "../components/PageStateView";
import { StatusTag } from "../components/StatusTag";
import { TechnicalDetails } from "../components/TechnicalDetails";

export function RiskRecordActivities({ riskRef }: { riskRef: KindRef }) {
  const projectPath = useProjectPath();
  const [page, setPage] = useState<{ cursor?: string; asOfRecordedAt?: string }>({});
  const { state, retry } = usePageQuery(
    (projectId, signal) =>
      readReviewActivities(projectId, { subjectRef: riskRef, ...page }, signal),
    [riskRef.reference.entityId, riskRef.reference.versionId, page.cursor, page.asOfRecordedAt],
  );
  const auditPath = projectPath(
    `/review-audit/audit?subjectKind=${encodeURIComponent(riskRef.kind)}&subjectId=${encodeURIComponent(riskRef.reference.entityId)}&subjectVersion=${encodeURIComponent(riskRef.reference.versionId)}`,
  );
  return (
    <Card
      title="记录操作"
      extra={
        <Link className="et-jump" to={auditPath}>
          在审计页核对完整记录 →
        </Link>
      }
    >
      <PageStateView state={state} title="记录操作" onRetry={retry}>
        {(value) => (
          <>
            {value.items.length === 0 ? (
              <p>该风险版本暂无可读取的已登记操作。</p>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>时间</th>
                    <th>活动</th>
                    <th>结果</th>
                  </tr>
                </thead>
                <tbody>
                  {value.items.map((item) => (
                    <tr key={item.activityId}>
                      <td>{formatLocalDateTimeV1(item.occurredAt)}</td>
                      <td>
                        {item.sourceType === "business-audit"
                          ? "业务登记"
                          : item.sourceType === "review-task"
                            ? "复核任务"
                            : item.sourceType === "review-rejection"
                              ? "复核拒绝"
                              : "安全审计"}
                        <TechnicalDetails
                          items={[
                            { label: "活动", value: item.activityCode },
                            ...(item.actionCode === undefined
                              ? []
                              : [{ label: "动作", value: item.actionCode }]),
                            ...(item.resultCode === undefined
                              ? []
                              : [{ label: "结果码", value: item.resultCode }]),
                            ...(item.actorRef === undefined
                              ? []
                              : [{ label: "操作者", value: item.actorRef }]),
                          ]}
                        />
                      </td>
                      <td>
                        <StatusTag
                          tone={
                            ["success", "succeeded"].includes(item.resultCode ?? "")
                              ? "success"
                              : item.resultCode === "rejected" || item.resultCode === "denied"
                                ? "failed"
                                : "neutral"
                          }
                        >
                          {["success", "succeeded"].includes(item.resultCode ?? "")
                            ? "成功"
                            : item.resultCode === "rejected" || item.resultCode === "denied"
                              ? "已拒绝"
                              : "已登记"}
                        </StatusTag>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {value.nextCursor === undefined ? null : (
              <button
                type="button"
                className="ar-chip"
                onClick={() =>
                  setPage({ cursor: value.nextCursor!, asOfRecordedAt: value.asOfRecordedAt })
                }
              >
                下一页
              </button>
            )}
            {page.cursor === undefined ? null : (
              <button type="button" className="ar-chip" onClick={() => setPage({})}>
                返回首页
              </button>
            )}
          </>
        )}
      </PageStateView>
    </Card>
  );
}
