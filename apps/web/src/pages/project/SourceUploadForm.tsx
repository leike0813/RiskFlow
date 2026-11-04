import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import type { SourceVersionRefV1 } from "@riskflow/contracts/ports";

import { clientError } from "../../api/client";
import { C09_CLIENT_V1 } from "../../api/http";
import { useEngineering, usePageQuery, useProjectPath } from "../../api/engineering";
import {
  listWorkspaceSpatialScopes,
  readEngineeringWorkspaceContext,
  type EngineeringWorkspaceContextView,
  type WorkspacePageView,
  type WorkspaceSpatialScopeView,
} from "../../api/engineeringWorkspace";
import {
  SOURCE_FILE_ACCEPT_V1,
  prepareSourceFileUpload,
  sendSourceFileUpload,
  sourceFileIssueV1,
  type PreparedSourceFileUploadV1,
} from "../../api/sourceUpload";
import { Card } from "../../components/Card";
import { ConfirmButton, useProjectConfirmationScope } from "../../components/ConfirmButton";
import { TechnicalDetails } from "../../components/TechnicalDetails";
import type { CommandConfirmationPlanV1 } from "../../shared/confirmation";

type UploadContextView =
  | Readonly<{ canUpload: false }>
  | Readonly<{
      canUpload: true;
      context: EngineeringWorkspaceContextView;
      scopes: WorkspacePageView<WorkspaceSpatialScopeView>;
    }>;

const toLocalInput = (iso: string): string => {
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
};

const toIso = (local: string): string | undefined | null => {
  const trimmed = local.trim();
  if (trimmed === "") return undefined;
  const time = Date.parse(trimmed);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
};

const sameRef = (
  left: { readonly entityId: string; readonly versionId: string },
  right: { readonly entityId: string; readonly versionId: string },
): boolean => left.entityId === right.entityId && left.versionId === right.versionId;

const optionalText = (value: string): { readonly text?: string } => {
  const text = value.trim();
  return text === "" ? {} : { text };
};

export function SourceUploadForm({ onRegistered }: { readonly onRegistered: () => void }) {
  const { selector } = useEngineering();
  const projectPath = useProjectPath();
  const navigate = useNavigate();
  const confirmationScope = useProjectConfirmationScope();
  const sourceDetailPath = (ref: SourceVersionRefV1): string =>
    projectPath(
      `/projects/documents/${encodeURIComponent(ref.reference.entityId)}?version=${encodeURIComponent(
        ref.reference.versionId,
      )}`,
    );
  const [sourceName, setSourceName] = useState("");
  const [category, setCategory] = useState("engineering-document");
  const [documentType, setDocumentType] = useState("");
  const [sourceOrganization, setSourceOrganization] = useState("");
  const [formedAt, setFormedAt] = useState("");
  const [externalVersion, setExternalVersion] = useState("");
  const [occurredAt, setOccurredAt] = useState(() => toLocalInput(new Date().toISOString()));
  const [file, setFile] = useState<File | null>(null);
  const [fileRevision, setFileRevision] = useState(0);
  const [fileIssue, setFileIssue] = useState<string>();
  const [selectedScopeId, setSelectedScopeId] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<SourceVersionRefV1>();

  const base = usePageQuery<UploadContextView>(async (projectId, signal) => {
    const access = await C09_CLIENT_V1.readProjectAccessPresentation(projectId, signal);
    if (!access.capabilities.includes("engineering-data.write")) return { canUpload: false };
    const [context, scopes] = await Promise.all([
      readEngineeringWorkspaceContext(projectId, {}, signal),
      listWorkspaceSpatialScopes(projectId, signal),
    ]);
    return { context, scopes, canUpload: true };
  }, []);
  const project =
    base.state.kind === "ready" && base.state.value.canUpload
      ? base.state.value.context.project
      : null;
  const scopes =
    base.state.kind === "ready" && base.state.value.canUpload
      ? base.state.value.scopes.items.filter((item) => item.status === "active")
      : [];
  const effectiveScopeId = selectedScopeId ?? "";
  const projectVersion = project?.projectRevisionRef.reference.versionId;
  const spatialRead = usePageQuery<EngineeringWorkspaceContextView | null>(
    async (projectId, signal) => {
      if (effectiveScopeId === "" || project === null) return null;
      return readEngineeringWorkspaceContext(
        projectId,
        { projectRevisionRef: project.projectRevisionRef, scopeId: effectiveScopeId },
        signal,
      );
    },
    [effectiveScopeId, projectVersion],
  );
  const spatial =
    spatialRead.state.kind === "ready" ? (spatialRead.state.value?.spatial ?? null) : null;
  const spatialMatchesProject =
    project !== null &&
    spatial !== null &&
    sameRef(spatial.projectRevisionRef.reference, project.projectRevisionRef.reference);

  const formedAtParsed = toIso(formedAt);
  const formedAtInvalid = formedAt.trim() !== "" && formedAtParsed === null;
  const formedAtValue = formedAtInvalid ? undefined : (formedAtParsed ?? undefined);
  const occurredAtParsed = toIso(occurredAt);
  const occurredAtValue =
    occurredAtParsed === undefined || occurredAtParsed === null ? undefined : occurredAtParsed;
  const validInput =
    base.state.kind === "ready" &&
    base.state.value.canUpload &&
    selector.projectId !== null &&
    confirmationScope !== undefined &&
    project !== null &&
    spatial !== null &&
    spatialMatchesProject &&
    file !== null &&
    fileIssue === undefined &&
    sourceName.trim() !== "" &&
    category.trim() !== "" &&
    documentType.trim() !== "" &&
    occurredAtValue !== undefined &&
    !formedAtInvalid;

  const describeFile = (selected: File | null): void => {
    setFile(selected);
    setFileRevision((value) => value + 1);
    setFileIssue(selected === null ? undefined : sourceFileIssueV1(selected));
    if (selected === null) return;
    setSourceName((current) =>
      current.trim() === "" || current === file?.name ? selected.name : current,
    );
  };

  const createPlan = (): CommandConfirmationPlanV1<PreparedSourceFileUploadV1> => {
    if (
      selector.projectId === null ||
      confirmationScope === undefined ||
      project === null ||
      spatial === null ||
      !spatialMatchesProject ||
      file === null ||
      occurredAtValue === undefined ||
      !validInput
    )
      throw clientError("CONTRACT_INVALID");
    const organization = optionalText(sourceOrganization);
    const version = optionalText(externalVersion);
    const prepared = prepareSourceFileUpload({
      projectId: selector.projectId,
      file,
      draft: {
        projectRevisionRef: project.projectRevisionRef,
        spatialScopeRef: spatial.spatialScopeRef,
        sourceItemName: sourceName.trim(),
        sourceCategory: category.trim(),
        documentType: documentType.trim(),
        occurredAt: occurredAtValue,
        ...(formedAtValue === undefined ? {} : { formedAt: formedAtValue }),
        ...(organization.text === undefined ? {} : { sourceOrganization: organization.text }),
        ...(version.text === undefined ? {} : { externalVersion: version.text }),
      },
    });
    return {
      confirmationId: `confirm-${prepared.request.commandId}`,
      operationId: "engineering-data.register-source-delivery",
      scope: confirmationScope,
      targets: [project.projectRevisionRef, spatial.spatialScopeRef],
      inputVersions: [project.projectRevisionRef.reference, spatial.spatialScopeRef.reference],
      expectedFacts: [
        `资料名称：${sourceName.trim()}`,
        `覆盖区段：${effectiveScopeId}`,
        "登记资料版本与原件",
        "登记后尚未解析、未清洗",
      ],
      summary: {
        action: "接入资料",
        target: sourceName.trim(),
        project: selector.projectId,
        impact: "登记后尚未解析、未清洗。",
      },
      externalEffects: ["登记资料版本与原件"],
      impact: "standard",
      commandId: prepared.request.commandId,
      idempotencyKey: prepared.request.idempotencyKey,
      request: prepared,
    };
  };

  const contextReady = base.state.kind === "ready";
  return (
    <Card title="接入资料">
      {!contextReady ? (
        <div className="pjdl-upload-status">
          {base.state.kind === "loading" || base.state.kind === "idle" ? (
            <span>正在读取工程与获准区段…</span>
          ) : (
            <>
              <span>无法读取工程业务上下文，暂不能接入资料。</span>
              <button type="button" className="pjdl-more" onClick={base.retry}>
                重试
              </button>
            </>
          )}
        </div>
      ) : base.state.kind === "ready" && !base.state.value.canUpload ? (
        <p className="pjdl-upload-note">当前账号需要工程资料写入权限才能接入资料。</p>
      ) : project === null ? (
        <p className="pjdl-upload-note">
          当前工程尚无业务修订。请先在
          <Link to={projectPath("/projects/spatial-scopes")}>工程上下文</Link>
          登记工程业务修订，再接入资料。
        </p>
      ) : scopes.length === 0 ? (
        <p className="pjdl-upload-note">
          当前工程尚无启用的获准空间区段。请先在
          <Link to={projectPath("/projects/members")}>成员与资料访问</Link>
          开通空间范围，再登记该空间的当前业务修订。
        </p>
      ) : (
        <div className="pjdl-upload-form">
          {effectiveScopeId === "" ? (
            <p className="pjdl-upload-note pjdl-upload-wide">请选择覆盖业务区段后再确认接入。</p>
          ) : spatialRead.state.kind === "loading" || spatialRead.state.kind === "idle" ? (
            <p className="pjdl-upload-status pjdl-upload-wide">正在读取所选区段的当前业务修订…</p>
          ) : spatialRead.state.kind === "error" || spatialRead.state.kind === "forbidden" ? (
            <div className="pjdl-upload-status pjdl-upload-wide">
              <span>无法读取所选区段的当前业务修订，暂不能接入资料。</span>
              <button type="button" className="pjdl-more" onClick={spatialRead.retry}>
                重试
              </button>
            </div>
          ) : spatial === null || !spatialMatchesProject ? (
            <p className="pjdl-upload-note pjdl-upload-wide">
              所选区段没有绑定当前工程业务修订。请先在
              <Link to={projectPath("/projects/spatial-scopes")}>工程上下文</Link>
              追加该空间的当前业务修订。
            </p>
          ) : null}
          <div className="pjdl-upload-field pjdl-upload-wide">
            <label htmlFor="source-upload-file">文件</label>
            <input
              id="source-upload-file"
              type="file"
              accept={SOURCE_FILE_ACCEPT_V1}
              aria-describedby="source-upload-file-hint"
              onChange={(event) => describeFile(event.currentTarget.files?.[0] ?? null)}
            />
            <small id="source-upload-file-hint">单个文件不超过 10 MiB。</small>
            {file === null ? null : (
              <small>
                {file.name} · {file.size} 字节
              </small>
            )}
          </div>
          {fileIssue === undefined ? null : (
            <p className="pjdl-upload-error pjdl-upload-wide" role="alert">
              {fileIssue}
            </p>
          )}
          <label className="pjdl-upload-field pjdl-upload-wide" htmlFor="source-upload-name">
            <span>资料名称</span>
            <input
              id="source-upload-name"
              required
              maxLength={200}
              value={sourceName}
              onChange={(event) => setSourceName(event.currentTarget.value)}
            />
          </label>
          <label className="pjdl-upload-field" htmlFor="source-upload-category">
            <span>类别</span>
            <select
              id="source-upload-category"
              value={category}
              onChange={(event) => setCategory(event.currentTarget.value)}
            >
              <option value="engineering-document">工程资料</option>
              <option value="monitoring-snapshot">监测快照</option>
            </select>
          </label>
          <label className="pjdl-upload-field" htmlFor="source-upload-type">
            <span>类型</span>
            <input
              id="source-upload-type"
              required
              maxLength={200}
              placeholder="例如：施工方案"
              value={documentType}
              onChange={(event) => setDocumentType(event.currentTarget.value)}
            />
          </label>
          <label className="pjdl-upload-field" htmlFor="source-upload-organization">
            <span>来源单位（可选）</span>
            <input
              id="source-upload-organization"
              maxLength={200}
              value={sourceOrganization}
              onChange={(event) => setSourceOrganization(event.currentTarget.value)}
            />
          </label>
          <label className="pjdl-upload-field" htmlFor="source-upload-external-version">
            <span>外部版本（可选）</span>
            <input
              id="source-upload-external-version"
              maxLength={500}
              value={externalVersion}
              onChange={(event) => setExternalVersion(event.currentTarget.value)}
            />
          </label>
          <label className="pjdl-upload-field" htmlFor="source-upload-formed-at">
            <span>形成时间（可选）</span>
            <input
              id="source-upload-formed-at"
              type="datetime-local"
              value={formedAt}
              onChange={(event) => setFormedAt(event.currentTarget.value)}
            />
          </label>
          <label className="pjdl-upload-field" htmlFor="source-upload-occurred-at">
            <span>交付时间</span>
            <input
              id="source-upload-occurred-at"
              required
              type="datetime-local"
              value={occurredAt}
              onChange={(event) => setOccurredAt(event.currentTarget.value)}
            />
          </label>
          <div className="pjdl-upload-field pjdl-upload-wide">
            <label htmlFor="source-upload-scope">覆盖业务区段</label>
            <select
              id="source-upload-scope"
              value={effectiveScopeId}
              onChange={(event) => setSelectedScopeId(event.currentTarget.value)}
            >
              <option value="" disabled>
                请选择业务区段
              </option>
              {scopes.map((scope) => (
                <option key={scope.scopeRef.entityId} value={scope.scopeRef.entityId}>
                  {scope.scopeRef.entityId}
                </option>
              ))}
            </select>
            {base.state.kind === "ready" &&
            base.state.value.canUpload &&
            base.state.value.scopes.nextCursor !== undefined ? (
              <small>获准区段超过 50 个，本表单显示首批 50 个。</small>
            ) : null}
          </div>
          <p className="pjdl-upload-note pjdl-upload-wide">
            核对文件、来源和覆盖区段后确认；更改输入需重新确认。
          </p>
          <div className="pjdl-upload-actions pjdl-upload-wide">
            <ConfirmButton
              label="确认接入资料"
              availability={
                validInput
                  ? { kind: "allowed" }
                  : { kind: "unavailable", reason: "context-incomplete" }
              }
              requiredPermission={{ kind: "business", capability: "engineering-data.write" }}
              scope={confirmationScope}
              intentRevision={JSON.stringify([
                selector.projectId,
                selector.revisionId,
                projectVersion,
                effectiveScopeId,
                sourceName,
                category,
                documentType,
                sourceOrganization,
                formedAt,
                externalVersion,
                occurredAt,
                fileRevision,
              ])}
              createPlan={createPlan}
              submit={async (frozen) => ({
                kind: "reference",
                resultRef: (await sendSourceFileUpload(frozen.request)).sourceVersionRef,
              })}
              onSucceeded={(result) => {
                if (result.kind !== "reference" || result.resultRef.kind !== "source-version")
                  return;
                setOutcome(result.resultRef);
                onRegistered();
              }}
            />
          </div>
          {outcome === undefined ? null : (
            <div className="pjdl-upload-success pjdl-upload-wide">
              <p role="status">已登记；未解析、未清洗。</p>
              <a
                href={sourceDetailPath(outcome)}
                onClick={(event) => {
                  event.preventDefault();
                  navigate(sourceDetailPath(outcome));
                }}
              >
                查看已登记资料
              </a>
              <TechnicalDetails
                items={[
                  {
                    label: "资料版本",
                    value: `${outcome.reference.entityId}@${outcome.reference.versionId}`,
                  },
                ]}
              />
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
