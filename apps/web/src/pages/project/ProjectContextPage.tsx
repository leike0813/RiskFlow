import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";

import { Card } from "../../components/Card";
import { ConfirmButton, useProjectConfirmationScope } from "../../components/ConfirmButton";
import { PageStateView } from "../../components/PageStateView";
import { StatusTag } from "../../components/StatusTag";
import { useEngineering, usePageQuery } from "../../api/engineering";
import { useSession } from "../../api/session";
import {
  prepareEngineeringWorkspaceRevision,
  readEngineeringWorkspaceContext,
  sendEngineeringWorkspaceRevision,
  type EngineeringWorkspaceContextView,
  type PreparedEngineeringWorkspaceRevisionV1,
  type ProjectBusinessRevisionView,
} from "../../api/engineeringWorkspace";
import { clientError } from "../../api/client";
import { notifyProjectDirectoryChanged } from "../../api/context";
import type {
  CommandConfirmationPlanV1,
  CommandConfirmationScopeV1,
} from "../../shared/confirmation";
import { singleParam } from "../scope/SpatialScopeUnits";
import { ProjectNavigationGroups } from "./ProjectNavigationGroups";
import "./ProjectWorkspace.css";

/**
 * 工程上下文维护页（design D-02、D-03、D-06）。
 *
 * 只维护工程业务上下文：读取当前或 URL 指定的精确工程业务修订，历史模式只读，
 * 绝不回退当前。评估单元与工序由单元与工序承载（`/scope`）提供，本页不再重复
 * 空间区段维护。写入只追加原领域修订：预期版本取自所属读面，读取未成功或历史
 * 模式不构造命令。
 */
const LIFECYCLE_OPTIONS = ["preparing", "active", "ended", "archived"] as const;
const LIFECYCLE_LABEL: Record<string, string> = {
  preparing: "准备中",
  active: "进行中",
  ended: "已结束",
  archived: "已归档",
};
const toLocalInput = (iso: string | undefined): string => {
  if (iso === undefined) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
};

/** 本地时间输入转 ISO；空串表示未填，非法值返回 null 以便给出字段错误。 */
const toIso = (local: string): string | undefined | null => {
  const trimmed = local.trim();
  if (trimmed === "") return undefined;
  const time = Date.parse(trimmed);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
};

type ProjectRevisionDraftV1 = {
  name: string;
  lifecycle: string;
  constructionMethod: string;
  stratumCondition: string;
  engineeringStage: string;
  validFrom: string;
  validTo: string;
};

const projectRevisionDraftKeyV1 = (
  accountId: string,
  projectId: string,
  revisionId: string | null,
) => `riskflow:project-revision-draft:v1:${JSON.stringify([accountId, projectId, revisionId])}`;

const readProjectRevisionDraftV1 = (key: string): ProjectRevisionDraftV1 | null => {
  try {
    const raw = window.sessionStorage.getItem(key);
    if (raw === null) return null;
    const value = JSON.parse(raw) as Partial<ProjectRevisionDraftV1>;
    return [
      value.name,
      value.lifecycle,
      value.constructionMethod,
      value.stratumCondition,
      value.engineeringStage,
      value.validFrom,
      value.validTo,
    ].every((field) => typeof field === "string")
      ? (value as ProjectRevisionDraftV1)
      : null;
  } catch {
    return null;
  }
};

function CurrentProjectButton() {
  const [params, setParams] = useSearchParams();
  return (
    <button
      type="button"
      className="ar-chip"
      onClick={() => {
        const next = new URLSearchParams(params);
        next.delete("revision");
        setParams(next);
      }}
    >
      查看当前工程
    </button>
  );
}

export default function ProjectContextPage() {
  const { selector } = useEngineering();
  const projectId = selector.projectId;
  const [searchParams] = useSearchParams();
  const revision = singleParam(searchParams, "revision");

  // 选择器只在完整 `<工程>@<版本>` 属于当前工程时给出修订；解析不出的 URL 绝不回落当前。
  const revisionUnresolved =
    revision.invalid || (revision.value !== null && selector.revisionId === null);

  return (
    <>
      <div className="page pjwf-page">
        <header className="page-header">
          <div>
            <h1 className="page-title">工程上下文</h1>
            <p className="page-subtitle">工程业务修订的真实追加与历史读取</p>
          </div>
        </header>

        <ProjectNavigationGroups />

        {revisionUnresolved ? (
          <Card title="工程上下文">
            <p className="pjwf-error" role="alert">
              无法定位这份历史记录。
              <CurrentProjectButton />
            </p>
          </Card>
        ) : (
          <ContextBody
            key={`${projectId ?? ""}:${selector.revisionId ?? ""}`}
            projectId={projectId ?? ""}
            revisionId={selector.revisionId}
          />
        )}
      </div>
    </>
  );
}

function ContextBody({
  projectId,
  revisionId,
}: {
  readonly projectId: string;
  readonly revisionId: string | null;
}) {
  const confirmationScope = useProjectConfirmationScope();
  const historicalProject = revisionId !== null;

  const projectRead = usePageQuery<EngineeringWorkspaceContextView>(
    (id, signal) =>
      readEngineeringWorkspaceContext(
        id,
        revisionId === null
          ? {}
          : {
              projectRevisionRef: {
                kind: "project-revision",
                reference: { entityId: id, versionId: revisionId },
              },
            },
        signal,
      ),
    [projectId, revisionId],
  );
  const projectReadFailed =
    projectRead.state.kind === "error" || projectRead.state.kind === "forbidden";

  return (
    <PageStateView
      state={projectRead.state}
      title="工程上下文"
      emptyMessage="当前工程尚无业务修订"
      onRetry={projectRead.retry}
    >
      {(contextView) => (
        <div className="pjwf-regions">
          <Card
            title="工程业务修订"
            extra={
              historicalProject ? (
                <StatusTag tone="neutral">历史版本 · 只读</StatusTag>
              ) : contextView.project === null ? (
                <StatusTag tone="warn">待登记首版</StatusTag>
              ) : (
                <StatusTag tone="success">当前生效</StatusTag>
              )
            }
          >
            {contextView.project === null ? (
              <div className="rf-guide-bar rf-guide-bar--warn" role="status">
                <span>
                  尚未建立工程业务修订。请在下方按工程名称、施工方法、地层条件与工序阶段逐项填写并确认提交。
                </span>
              </div>
            ) : (
              <ProjectRevisionFacts revision={contextView.project} />
            )}
          </Card>

          {historicalProject ? (
            <Card title="追加工程业务修订">
              <div className="rf-guide-bar rf-guide-bar--muted" role="status">
                <span>
                  这是历史版本。请打开当前工程后再修订。
                  <CurrentProjectButton />
                </span>
              </div>
            </Card>
          ) : projectReadFailed ? (
            <Card title="追加工程业务修订">
              <div className="rf-guide-bar rf-guide-bar--warn" role="status">
                <span>当前工程业务修订读取失败；读取成功前不构造命令。</span>
              </div>
            </Card>
          ) : (
            <ProjectRevisionForm
              projectId={projectId}
              current={contextView.project}
              confirmationScope={confirmationScope}
              onSucceeded={() => projectRead.retry()}
            />
          )}
        </div>
      )}
    </PageStateView>
  );
}

function ProjectRevisionFacts({ revision }: { readonly revision: ProjectBusinessRevisionView }) {
  const missingFields = [
    revision.name.trim() === "" ? "工程名称" : null,
    revision.applicabilityMetadata.constructionMethod.trim() === "" ? "施工方法" : null,
    revision.applicabilityMetadata.stratumCondition.trim() === "" ? "地层条件" : null,
    revision.applicabilityMetadata.engineeringStage.trim() === "" ? "工序阶段" : null,
  ].filter((item): item is string => item !== null);

  return (
    <div className="pjwf-regions">
      {missingFields.length > 0 ? (
        <div className="rf-guide-bar rf-guide-bar--warn" role="status">
          <span>当前修订尚缺业务字段：{missingFields.join("、")}，建议在下方追加修订补齐。</span>
        </div>
      ) : null}
      <dl className="rf-fact-grid">
        <div
          className={`rf-fact-item${revision.name.trim() === "" ? " rf-fact-item--missing" : ""}`}
        >
          <dt className="rf-fact-label">工程名称</dt>
          <dd className="rf-fact-val" data-fact="工程名称">
            {revision.name || "未登记"}
          </dd>
        </div>
        <div className="rf-fact-item">
          <dt className="rf-fact-label">生命周期</dt>
          <dd className="rf-fact-val">
            <StatusTag tone="neutral">
              {LIFECYCLE_LABEL[revision.lifecycle] ?? revision.lifecycle}
            </StatusTag>
          </dd>
        </div>
        <div
          className={`rf-fact-item${revision.applicabilityMetadata.constructionMethod.trim() === "" ? " rf-fact-item--missing" : ""}`}
        >
          <dt className="rf-fact-label">施工方法</dt>
          <dd className="rf-fact-val">
            {revision.applicabilityMetadata.constructionMethod || "未登记"}
          </dd>
        </div>
        <div
          className={`rf-fact-item${revision.applicabilityMetadata.stratumCondition.trim() === "" ? " rf-fact-item--missing" : ""}`}
        >
          <dt className="rf-fact-label">地层条件</dt>
          <dd className="rf-fact-val">
            {revision.applicabilityMetadata.stratumCondition || "未登记"}
          </dd>
        </div>
        <div
          className={`rf-fact-item${revision.applicabilityMetadata.engineeringStage.trim() === "" ? " rf-fact-item--missing" : ""}`}
        >
          <dt className="rf-fact-label">工序阶段</dt>
          <dd className="rf-fact-val">
            {revision.applicabilityMetadata.engineeringStage || "未登记"}
          </dd>
        </div>
        <div className="rf-fact-item">
          <dt className="rf-fact-label">生效时间</dt>
          <dd className="rf-fact-val mono">{revision.effectivePeriod.validFrom}</dd>
        </div>
        <div className="rf-fact-item">
          <dt className="rf-fact-label">失效时间</dt>
          <dd className="rf-fact-val mono">{revision.effectivePeriod.validTo ?? "—"}</dd>
        </div>
        <div className="rf-fact-item">
          <dt className="rf-fact-label">登记时间</dt>
          <dd className="rf-fact-val mono">{revision.recordedAt}</dd>
        </div>
        <div className="rf-fact-item">
          <dt className="rf-fact-label">业务版本</dt>
          <dd className="rf-fact-val mono" data-fact="业务版本">
            {revision.projectRevisionRef.reference.entityId}@
            {revision.projectRevisionRef.reference.versionId}
          </dd>
        </div>
      </dl>
    </div>
  );
}

function ProjectRevisionForm({
  projectId,
  current,
  confirmationScope,
  onSucceeded,
}: {
  readonly projectId: string;
  readonly current: ProjectBusinessRevisionView | null;
  readonly confirmationScope: CommandConfirmationScopeV1 | undefined;
  readonly onSucceeded: () => void;
}) {
  const { directoryName } = useEngineering();
  const { metadata } = useSession();
  const draftKey = metadata?.accountRef.entityId
    ? projectRevisionDraftKeyV1(
        metadata.accountRef.entityId,
        projectId,
        current?.projectRevisionRef.reference.versionId ?? null,
      )
    : null;
  const [editedName, setName] = useState<string>();
  const name = editedName ?? current?.name ?? directoryName ?? "";
  const [lifecycle, setLifecycle] = useState<string>("preparing");
  const [constructionMethod, setConstructionMethod] = useState("");
  const [stratumCondition, setStratumCondition] = useState("");
  const [engineeringStage, setEngineeringStage] = useState("");
  const [validFrom, setValidFrom] = useState(() => toLocalInput(new Date().toISOString()));
  const [validTo, setValidTo] = useState("");
  const [touched, setTouched] = useState(false);
  const [hasSavedDraft, setHasSavedDraft] = useState(false);
  const skipDraftWrite = useRef(false);

  // 同一账号重登后恢复本工程的输入；读取不到草稿时仍以当前事实重填。
  useEffect(() => {
    skipDraftWrite.current = true;
    const draft = draftKey === null ? null : readProjectRevisionDraftV1(draftKey);
    setHasSavedDraft(draft !== null);
    setName(draft?.name);
    setLifecycle(draft?.lifecycle ?? current?.lifecycle ?? "preparing");
    setConstructionMethod(
      draft?.constructionMethod ?? current?.applicabilityMetadata.constructionMethod ?? "",
    );
    setStratumCondition(
      draft?.stratumCondition ?? current?.applicabilityMetadata.stratumCondition ?? "",
    );
    setEngineeringStage(
      draft?.engineeringStage ?? current?.applicabilityMetadata.engineeringStage ?? "",
    );
    setValidFrom(
      draft?.validFrom ??
        (current === null
          ? toLocalInput(new Date().toISOString())
          : toLocalInput(current.effectivePeriod.validFrom)),
    );
    setValidTo(draft?.validTo ?? toLocalInput(current?.effectivePeriod.validTo));
    setTouched(false);
  }, [current, draftKey]);

  useEffect(() => {
    if (skipDraftWrite.current) {
      skipDraftWrite.current = false;
      return;
    }
    if (draftKey === null || !touched) return;
    const draft = {
      name: name,
      lifecycle,
      constructionMethod,
      stratumCondition,
      engineeringStage,
      validFrom,
      validTo,
    };
    if (!Object.values(draft).some(Boolean)) return;
    try {
      window.sessionStorage.setItem(draftKey, JSON.stringify(draft));
      setHasSavedDraft(true);
    } catch {
      // 浏览器存储不可用时，当前页面中的表单仍可继续办理。
    }
  }, [
    draftKey,
    name,
    lifecycle,
    constructionMethod,
    stratumCondition,
    engineeringStage,
    validFrom,
    validTo,
    touched,
  ]);

  const from = toIso(validFrom);
  const to = toIso(validTo);
  const issues: string[] = [];
  if (name.trim() === "") issues.push("请填写工程名称");
  if (constructionMethod.trim() === "") issues.push("请填写施工方法");
  if (stratumCondition.trim() === "") issues.push("请填写地层条件");
  if (engineeringStage.trim() === "") issues.push("请填写工序阶段");
  if (from === null) issues.push("生效时间格式不正确");
  if (from === undefined) issues.push("请填写生效时间");
  if (to === null) issues.push("失效时间格式不正确");
  if (typeof from === "string" && typeof to === "string" && Date.parse(to) <= Date.parse(from))
    issues.push("失效时间必须晚于生效时间");

  const plan = (): CommandConfirmationPlanV1<PreparedEngineeringWorkspaceRevisionV1> => {
    if (confirmationScope === undefined || confirmationScope.kind !== "project")
      throw clientError("CONTRACT_INVALID");
    if (issues.length > 0 || typeof from !== "string") throw clientError("CONTRACT_INVALID");
    const request = prepareEngineeringWorkspaceRevision(projectId, {
      kind: "project",
      expectedVersion:
        current === null
          ? "none"
          : {
              entityId: current.projectRevisionRef.reference.entityId,
              versionId: current.projectRevisionRef.reference.versionId,
            },
      name: name.trim(),
      lifecycle,
      applicabilityMetadata: {
        constructionMethod: constructionMethod.trim(),
        stratumCondition: stratumCondition.trim(),
        engineeringStage: engineeringStage.trim(),
      },
      effectivePeriod: { validFrom: from, ...(typeof to === "string" ? { validTo: to } : {}) },
    });
    return {
      confirmationId: `confirm-${request.commandId}`,
      operationId: "engineering-workspace.revise",
      scope: confirmationScope,
      targets: [],
      inputVersions:
        current === null
          ? []
          : [
              {
                entityId: current.projectRevisionRef.reference.entityId,
                versionId: current.projectRevisionRef.reference.versionId,
              },
            ],
      expectedFacts: [
        `对象：工程业务修订 ${name.trim()}`,
        `生命周期：${LIFECYCLE_LABEL[lifecycle] ?? lifecycle}`,
        "适用范围：施工方法、地层条件与工序阶段三项逐项给出",
        "预计结果：新版本用于后续业务，历史引用保留",
      ],
      summary: {
        action: "追加工程业务修订",
        target: `工程 ${name.trim()}`,
        impact: `生命周期设为${LIFECYCLE_LABEL[lifecycle] ?? lifecycle}；新修订用于后续业务，历史引用保留。`,
      },
      externalEffects: ["追加工程业务修订"],
      impact: "standard",
      commandId: request.commandId,
      idempotencyKey: request.idempotencyKey,
      request,
    };
  };

  return (
    <Card
      title="追加工程业务修订"
      extra={
        hasSavedDraft || touched ? (
          <span className="rf-draft-pill">草稿已暂存于当前浏览器会话</span>
        ) : null
      }
    >
      <div className="rf-form-grid--2" data-form="project-revision">
        <div className="pjwf-field">
          <label htmlFor="pjwf-project-name">工程名称</label>
          <input
            id="pjwf-project-name"
            value={name}
            aria-invalid={touched && name.trim() === ""}
            onChange={(event) => {
              setTouched(true);
              setName(event.target.value);
            }}
          />
        </div>
        <div className="pjwf-field">
          <label htmlFor="pjwf-lifecycle">生命周期</label>
          <select
            id="pjwf-lifecycle"
            value={lifecycle}
            onChange={(event) => {
              setTouched(true);
              setLifecycle(event.target.value);
            }}
          >
            {LIFECYCLE_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {LIFECYCLE_LABEL[option]}
              </option>
            ))}
          </select>
        </div>
        <div className="pjwf-field">
          <label htmlFor="pjwf-method">施工方法</label>
          <input
            id="pjwf-method"
            value={constructionMethod}
            aria-invalid={touched && constructionMethod.trim() === ""}
            onChange={(event) => {
              setTouched(true);
              setConstructionMethod(event.target.value);
            }}
          />
        </div>
        <div className="pjwf-field">
          <label htmlFor="pjwf-stratum">地层条件</label>
          <input
            id="pjwf-stratum"
            value={stratumCondition}
            aria-invalid={touched && stratumCondition.trim() === ""}
            onChange={(event) => {
              setTouched(true);
              setStratumCondition(event.target.value);
            }}
          />
        </div>
        <div className="pjwf-field">
          <label htmlFor="pjwf-stage">工序阶段</label>
          <input
            id="pjwf-stage"
            value={engineeringStage}
            aria-invalid={touched && engineeringStage.trim() === ""}
            onChange={(event) => {
              setTouched(true);
              setEngineeringStage(event.target.value);
            }}
          />
        </div>
        <div className="pjwf-field">
          <label htmlFor="pjwf-valid-from">生效时间</label>
          <input
            id="pjwf-valid-from"
            type="datetime-local"
            value={validFrom}
            aria-invalid={touched && from === null}
            onChange={(event) => {
              setTouched(true);
              setValidFrom(event.target.value);
            }}
          />
        </div>
        <div className="pjwf-field">
          <label htmlFor="pjwf-valid-to">失效时间（可选）</label>
          <input
            id="pjwf-valid-to"
            type="datetime-local"
            value={validTo}
            aria-invalid={touched && to === null}
            onChange={(event) => {
              setTouched(true);
              setValidTo(event.target.value);
            }}
          />
        </div>
      </div>
      {touched && issues.length > 0 ? (
        <ul className="pjwf-error-summary" role="alert">
          {issues.map((issue) => (
            <li key={issue}>{issue}</li>
          ))}
        </ul>
      ) : null}
      <div className="rf-form-actions" style={{ marginTop: 14 }}>
        <p className="pjwf-note" style={{ margin: 0 }}>
          新版本用于后续业务，历史引用保留；缺失维度不补默认值。
        </p>
        <ConfirmButton
          label="确认追加工程业务修订"
          tone="primary"
          availability={
            issues.length === 0 && confirmationScope !== undefined
              ? { kind: "allowed" }
              : { kind: "unavailable", reason: "context-incomplete" }
          }
          requiredPermission={{ kind: "business", actions: ["register-source-and-monitoring"] }}
          scope={confirmationScope}
          intentRevision={JSON.stringify([
            projectId,
            current?.projectRevisionRef.reference.versionId ?? "none",
            name,
            lifecycle,
            constructionMethod,
            stratumCondition,
            engineeringStage,
            validFrom,
            validTo,
          ])}
          createPlan={plan}
          submit={async (frozen) => {
            await sendEngineeringWorkspaceRevision(frozen.request);
            if (draftKey !== null) {
              try {
                window.sessionStorage.removeItem(draftKey);
              } catch {
                // 服务端已确认成功，浏览器存储不可用时忽略清理失败。
              }
            }
            setHasSavedDraft(false);
            setTouched(false);
            return { kind: "command-result", result: { kind: "engineering-workspace" } };
          }}
          onSucceeded={() => {
            notifyProjectDirectoryChanged({ projectId, name: name.trim() });
            onSucceeded();
          }}
        />
      </div>
    </Card>
  );
}
