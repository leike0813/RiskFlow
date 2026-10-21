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
  RESPONSE_RECORD_KINDS,
  RESPONSE_RELATION_KINDS,
  RESPONSE_RELATION_LABELS,
  RESPONSE_RELATION_RECORD_KINDS,
  buildResponseWorkspacePath,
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

  const legacy = useMemo(() => resolveLegacyEntry(params, searchParams), [params, searchParams]);
  const resolve = usePageQuery<WarningResponseResolveView>(
    (projectId, signal) =>
      legacy.kind !== "record" || legacy.entityId === ""
        ? Promise.reject(new Error("missing legacy target"))
        : readWarningResponseResolve(
            projectId,
            {
              entityId: legacy.entityId,
              targetKind: legacy.targetKind,
              ...(legacy.version === "" ? {} : { versionId: legacy.version }),
            },
            signal,
          ),
    [
      legacy.kind,
      legacy.kind === "record" ? legacy.entityId : "",
      legacy.kind === "record" ? legacy.version : "",
    ],
  );

  // 旧地址无版本时：先经所属解析取得自身可见完整版本，再据其形成精确子记录引用；
  // 已有版本时原样使用，不换成 latest。
  const resolvedRef: KindRef | null =
    resolve.state.kind === "ready" ? (resolve.state.value.refs[0] ?? null) : null;
  const recordRef: KindRef | null =
    legacy.kind !== "record" ? null : (legacy.recordRef ?? resolvedRef);

  // 纯登记入口：只带 task/taskVersion 时定位任务执行页签，不制造执行记录。
  const legacyTaskRef: KindRef | null =
    legacy.kind === "record" && legacy.relation === "execution" && legacy.taskRef !== undefined
      ? legacy.taskRef
      : null;

  const located = usePageQuery(
    (projectId, signal) =>
      recordRef === null
        ? Promise.reject(new Error("missing record"))
        : locateWarningResponseRecord(projectId, recordRef, undefined, signal),
    [
      recordRef?.kind ?? "",
      recordRef?.reference.entityId ?? "",
      recordRef?.reference.versionId ?? "",
    ],
  );

  // 旧地址无版本：按所属对象解析自身可见版本后回填地址，刷新与前进后退重建同一选择。
  useEffect(() => {
    if (legacy.kind !== "record" || legacy.version !== "") return;
    if (resolvedRef === null) return;
    const next = new URLSearchParams(searchParams);
    next.set("version", resolvedRef.reference.versionId);
    setSearchParams(next, { replace: true });
  }, [resolvedRef, legacy, searchParams, setSearchParams]);

  // 旧地址有任务链：replace 到规范承载地址，避免后退循环。
  // 真正导航而不是只改地址：落地页面与地址必须一致。
  useEffect(() => {
    if (recordRef === null || located.state.kind !== "ready") return;
    const location = located.state.value.location;
    if (location.kind !== "task" || location.taskRef === undefined) return;
    const canonical = buildResponseWorkspacePath({
      taskId: location.taskRef.reference.entityId,
      version: location.taskRef.reference.versionId,
      tab: legacy.kind === "record" ? legacy.relation : RESPONSE_RELATION_KINDS[0],
      record: {
        recordKind:
          RESPONSE_RECORD_KINDS.find((kind) => kind === recordRef.kind) ?? "warning-record",
        recordId: recordRef.reference.entityId,
        recordVersion: recordRef.reference.versionId,
      },
      // 原地址的工程与动作上下文随规范地址一起保留。
      base: searchParams,
    });
    navigate(canonical, { replace: true });
  }, [located.state, recordRef, legacy, navigate, searchParams]);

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

  const relation: ResponseRelationKind =
    legacy.kind === "record" ? legacy.relation : RESPONSE_RELATION_KINDS[0];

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
                {recordRef === null ? (
                  <FieldRow label="说明">
                    <span className="ar-note">该地址只表达任务登记入口，不制造子记录。</span>
                  </FieldRow>
                ) : null}
              </dl>
            </Card>
          )}
        </PageStateView>

        {recordRef === null && legacy.kind === "record" && legacy.relation === "execution" ? (
          <Card title="执行登记" style={{ marginTop: 16 }}>
            <ResponseExecutionSection
              context={legacyTaskRef === null ? {} : { taskRef: legacyTaskRef }}
            />
          </Card>
        ) : null}
        {recordRef === null ? null : (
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

/**
 * 旧地址解析（design D-08）：五类模板各自的参数形状严格对应。
 * 纯执行登记只表达任务与任务版本，不制造执行记录。
 */
const resolveLegacyEntry = (
  params: Record<string, string | undefined>,
  searchParams: URLSearchParams,
):
  | {
      readonly kind: "record";
      readonly relation: ResponseRelationKind;
      readonly targetKind: "recommendation" | "forecast" | "execution" | "feedback" | "calibration";
      readonly entityId: string;
      readonly version: string;
      readonly recordRef: KindRef | undefined;
      /** 纯登记入口带的任务引用：只恢复登记，不制造执行记录。 */
      readonly taskRef?: KindRef;
    }
  | { readonly kind: "invalid" } => {
  const version = searchParams.get("version") ?? "";
  const task = searchParams.get("task") ?? "";
  const taskVersion = searchParams.get("taskVersion") ?? "";
  const execution = searchParams.get("execution") ?? "";
  const build = (
    relation: ResponseRelationKind,
    targetKind: "recommendation" | "forecast" | "execution" | "feedback" | "calibration",
    entityId: string,
    recordVersion: string,
  ) => ({
    kind: "record" as const,
    relation,
    targetKind,
    entityId,
    version: recordVersion,
    recordRef:
      entityId === "" || recordVersion === ""
        ? undefined
        : ({
            kind: RESPONSE_RELATION_RECORD_KINDS[relation],
            reference: { entityId, versionId: recordVersion },
          } satisfies KindRef),
  });
  if (params.recommendationId !== undefined) {
    return build("recommendation", "recommendation", params.recommendationId, version);
  }
  if (params.predictionId !== undefined) {
    return build("forecast", "forecast", params.predictionId, version);
  }
  if (params.feedbackId !== undefined) {
    return build("feedback", "feedback", params.feedbackId, version);
  }
  if (params.suggestionId !== undefined) {
    return build("calibration", "calibration", params.suggestionId, version);
  }
  // 纯登记入口：只带 task/taskVersion 时定位任务执行页签，不制造执行记录。
  if (task !== "" && taskVersion !== "") {
    return {
      kind: "record",
      relation: "execution",
      targetKind: "execution",
      entityId: execution,
      version: version !== "" ? version : taskVersion,
      recordRef:
        execution === "" || version === ""
          ? undefined
          : ({
              kind: "execution-record",
              reference: { entityId: execution, versionId: version },
            } satisfies KindRef),
      taskRef: {
        kind: "warning-response-task",
        reference: { entityId: task, versionId: taskVersion },
      },
    };
  }
  return { kind: "invalid" };
};
