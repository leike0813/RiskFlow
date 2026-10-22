import { useEffect, useMemo, type ReactElement } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import AppShell from "../components/AppShell";
import { Card } from "../components/Card";
import { PageStateView } from "../components/PageStateView";
import { useEngineering, usePageQuery } from "../api/engineering";
import {
  locateWarningResponseRecord,
  readWarningResponseResolve,
  type KindRef,
  type WarningResponseResolveView,
} from "../api/operations";
import { FieldRow, VersionRefText } from "./assessmentResponseShared";
import ResponseRecommendationSection from "./ResponseRecommendationSection";
import ResponseForecastSection from "./ResponseForecastSection";
import ResponseExecutionSection from "./ResponseExecutionSection";
import ResponseFeedbackSection from "./ResponseFeedbackSection";
import ResponseCalibrationSection from "./ResponseCalibrationSection";
import {
  RESPONSE_RELATION_LABELS,
  RESPONSE_RELATION_RECORD_KINDS,
  buildResponseWorkspacePath,
  parseLegacyResponseSelection,
  type ResponseRelationKind,
} from "./responseShared";
import "./assessment-response.css";

/**
 * 处置子记录入口（design D-08、D-09）。
 *
 * 五类旧地址永久精确解析：先按所属事实解析自身完整版本，再定位其任务归属，
 * 有任务链时 replace 到规范承载地址；合法独立行动保留原地址的共享独立形态。
 * 入口只做解析与定位，不持有第二份正文——正文由共享正文组件提供。
 */
export default function ResponseRecordEntryPage() {
  const params = useParams<Record<string, string | undefined>>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { selector } = useEngineering();
  const navigate = useNavigate();

  const legacy = useMemo(
    () => parseLegacyResponseSelection(params, searchParams),
    [params, searchParams],
  );
  const taskRef = legacy.kind === "invalid" ? undefined : legacy.taskRef;

  const resolve = usePageQuery<WarningResponseResolveView>(
    (projectId, signal) => {
      // 已有子记录版本的旧地址不重新解析自身版本，直接由下方定位核验。
      if (legacy.kind === "record") {
        if (legacy.version !== "") return Promise.reject(new Error("explicit record version"));
        return readWarningResponseResolve(
          projectId,
          { entityId: legacy.entityId, targetKind: legacy.targetKind },
          signal,
        );
      }
      // 纯登记只解析任务自身版本，不制造执行记录。
      if (taskRef !== undefined) {
        return readWarningResponseResolve(
          projectId,
          {
            entityId: taskRef.reference.entityId,
            targetKind: "task",
            versionId: taskRef.reference.versionId,
          },
          signal,
        );
      }
      return Promise.reject(new Error("missing legacy target"));
    },
    [
      legacy.kind,
      legacy.kind === "record" ? legacy.entityId : "",
      legacy.kind === "record" ? legacy.version : "",
      taskRef?.reference.entityId,
      taskRef?.reference.versionId,
    ],
  );

  // 无版本旧地址：只接受所属解析给出的唯一可见版本，多义不任选。
  const resolvedRef =
    resolve.state.kind === "ready" && resolve.state.value.refs.length === 1
      ? resolve.state.value.refs[0]
      : undefined;
  const recordRef = legacy.kind === "record" ? (legacy.recordRef ?? resolvedRef) : undefined;

  // 显式旧 task 与 execution 并存时把显式任务传入定位核验，缺失或多义即失败。
  const located = usePageQuery(
    (projectId, signal) =>
      recordRef === undefined
        ? Promise.reject(new Error("missing record"))
        : locateWarningResponseRecord(
            projectId,
            recordRef,
            taskRef === undefined ? {} : { warningResponseTaskRef: taskRef },
            signal,
          ),
    [
      recordRef?.kind,
      recordRef?.reference.entityId,
      recordRef?.reference.versionId,
      taskRef?.reference.entityId,
      taskRef?.reference.versionId,
    ],
  );

  // 纯登记：唯一任务版本解析成功后 replace 到任务执行页签，不制造记录。
  useEffect(() => {
    if (legacy.kind === "registration" && taskRef !== undefined && resolvedRef !== undefined) {
      navigate(
        buildResponseWorkspacePath({
          taskId: resolvedRef.reference.entityId,
          version: resolvedRef.reference.versionId,
          tab: "execution",
          base: searchParams,
        }),
        { replace: true },
      );
      return;
    }
    if (legacy.kind !== "record" || recordRef === undefined) return;
    if (located.state.kind !== "ready") return;
    const location = located.state.value.location;
    if (location.kind === "task" && location.taskRef !== undefined) {
      navigate(
        buildResponseWorkspacePath({
          taskId: location.taskRef.reference.entityId,
          version: location.taskRef.reference.versionId,
          tab: legacy.relation,
          record: {
            recordKind: RESPONSE_RELATION_RECORD_KINDS[legacy.relation],
            recordId: recordRef.reference.entityId,
            recordVersion: recordRef.reference.versionId,
          },
          // 原地址的工程与动作上下文随规范地址一起保留。
          base: searchParams,
        }),
        { replace: true },
      );
      return;
    }
    // 合法独立来源：保留原永久地址，只把解析出的版本回填为精确选择。
    if (legacy.version === "") {
      const next = new URLSearchParams(searchParams);
      next.set("version", recordRef.reference.versionId);
      setSearchParams(next, { replace: true });
    }
  }, [
    legacy,
    taskRef,
    resolvedRef,
    recordRef,
    located.state,
    searchParams,
    navigate,
    setSearchParams,
  ]);

  if (legacy.kind === "invalid") {
    return (
      <AppShell
        activeNav="warnings"
        agentContext={selector.projectId === null ? [] : [selector.projectId]}
      >
        <div className="page">
          <header className="page-header">
            <div>
              <h1 className="page-title">处置记录</h1>
              <p className="page-subtitle">旧地址的精确解析与定位</p>
            </div>
          </header>
          <Card title="无法定位">
            <p className="ar-note">该地址的记录选择缺项、重复或互相矛盾，不能定位到具体记录。</p>
          </Card>
        </div>
      </AppShell>
    );
  }

  const relation: ResponseRelationKind = legacy.kind === "record" ? legacy.relation : "execution";

  return (
    <AppShell
      activeNav="warnings"
      agentContext={selector.projectId === null ? [] : [selector.projectId]}
    >
      <div className="page">
        <header className="page-header">
          <div>
            <h1 className="page-title">
              {legacy.kind === "record" ? RESPONSE_RELATION_LABELS[legacy.relation] : "处置记录"}
            </h1>
            <p className="page-subtitle">旧地址的精确解析与定位</p>
          </div>
        </header>

        {(legacy.kind === "record" && legacy.version === "") || taskRef !== undefined ? (
          <PageStateView
            state={resolve.state}
            title="记录定位"
            emptyMessage="该地址未登记对应记录"
            onRetry={resolve.retry}
          >
            {(value) => (
              <Card title="解析结果">
                <dl>
                  <FieldRow label="解析到的引用">
                    {value.refs.map((ref) => (
                      <VersionRefText
                        key={`${ref.kind}-${ref.reference.entityId}`}
                        reference={ref.reference}
                      />
                    ))}
                  </FieldRow>
                  {recordRef === undefined ? (
                    <FieldRow label="说明">
                      <span className="ar-note">该地址只表达任务登记入口，不制造子记录。</span>
                    </FieldRow>
                  ) : null}
                </dl>
              </Card>
            )}
          </PageStateView>
        ) : null}

        {legacy.kind === "registration" && taskRef === undefined ? (
          <Card title="执行登记" style={{ marginTop: 16 }}>
            <p className="ar-note">请从处置任务选择登记，或打开已登记执行的精确地址继续反馈。</p>
          </Card>
        ) : null}
        {recordRef === undefined ? null : (
          <Card title="记录正文" style={{ marginTop: 16 }}>
            <PageStateView
              state={located.state}
              title="记录正文"
              emptyMessage="该记录暂无登记事实"
              onRetry={located.retry}
            >
              {() => (
                <div className="ar-scroll">
                  <ResponseEntryBody relation={relation} recordRef={recordRef} />
                </div>
              )}
            </PageStateView>
          </Card>
        )}
      </div>
    </AppShell>
  );
}

/** 选定记录正文：按关系类别使用共享正文组件，不另造一份渲染。 */
const ResponseEntryBody = (input: {
  readonly relation: ResponseRelationKind;
  readonly recordRef: KindRef;
}): ReactElement => {
  switch (RESPONSE_RELATION_RECORD_KINDS[input.relation]) {
    case "response-recommendation":
      return <ResponseRecommendationSection recordRef={input.recordRef} />;
    case "effect-forecast":
      return <ResponseForecastSection recordRef={input.recordRef} />;
    case "execution-record":
      return <ResponseExecutionSection recordRef={input.recordRef} />;
    case "feedback":
      return <ResponseFeedbackSection recordRef={input.recordRef} />;
    case "calibration-suggestion":
      return <ResponseCalibrationSection recordRef={input.recordRef} />;
    default:
      return <p className="ar-note">该类别暂无独立正文。</p>;
  }
};
