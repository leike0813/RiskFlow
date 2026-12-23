import { Navigate, useSearchParams } from "react-router-dom";
import { usePageQuery, useProjectPath } from "../api/engineering";
import { locateWarningResponseRecord } from "../api/operations";
import { PageStateView } from "../components/PageStateView";
import ResponseExecutionSection from "./ResponseExecutionSection";
import ResponseFeedbackSection from "./ResponseFeedbackSection";
import ResponseCalibrationSection from "./ResponseCalibrationSection";
import { parseResponseWorkspaceSelection, responseLocatedRecordPath } from "./responseShared";
import "./assessment-response.css";

/** 独立处置沿精确子记录读取，任务所属记录只能在任务详情打开。 */
export default function ResponseRecordEntryPage() {
  const path = useProjectPath();
  const [params] = useSearchParams();
  const { recordKind, recordId, recordVersion } = parseResponseWorkspaceSelection(params);
  const recordRef =
    recordKind.kind === "selected" &&
    recordId.kind === "selected" &&
    recordVersion.kind === "selected" &&
    ["execution-record", "feedback", "calibration-suggestion"].includes(recordKind.value)
      ? {
          kind: recordKind.value,
          reference: { entityId: recordId.value, versionId: recordVersion.value },
        }
      : undefined;
  const located = usePageQuery(
    async (projectId, signal) =>
      recordRef ? locateWarningResponseRecord(projectId, recordRef, {}, signal) : null,
    [recordRef?.kind, recordRef?.reference.entityId, recordRef?.reference.versionId],
  );
  if (!recordRef) {
    return (
      <div className="page">
        <p role="alert" className="ar-note">
          无法确定处置记录及版本
        </p>
      </div>
    );
  }
  return (
    <div className="page">
      <PageStateView
        state={located.state}
        title="处置记录"
        emptyMessage="暂无记录"
        onRetry={located.retry}
      >
        {(result) =>
          result?.location.kind === "task" ? (
            <Navigate
              replace
              to={path(responseLocatedRecordPath(recordRef, result.location, params))}
            />
          ) : recordRef.kind === "execution-record" ? (
            <ResponseExecutionSection recordRef={recordRef} />
          ) : recordRef.kind === "feedback" ? (
            <ResponseFeedbackSection recordRef={recordRef} />
          ) : (
            <ResponseCalibrationSection recordRef={recordRef} />
          )
        }
      </PageStateView>
    </div>
  );
}
