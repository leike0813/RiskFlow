import { useEffect, useState } from "react";

import { C09_CLIENT_V1 } from "../../api/http";
import { useEngineering, usePageQuery } from "../../api/engineering";
import { readEngineeringWorkspaceContext, type KindRefView } from "../../api/engineeringWorkspace";
import {
  readUnitBindings,
  readEngineeringProcessKinds,
  prepareUnitBinding,
  prepareUnitProcessMaintenance,
  sendUnitBinding,
  sendUnitProcessMaintenance,
} from "../../api/unitMaintenance";
import { ConfirmButton, useProjectConfirmationScope } from "../../components/ConfirmButton";
import { PageStateView } from "../../components/PageStateView";
import { Card } from "../../components/Card";
import { TechnicalDetails } from "../../components/TechnicalDetails";
import {
  listMonitoringSeries,
  listSourceCatalog,
  readCurrentReleaseSet,
  readKnowledgeRelease,
  readSourceSegments,
  type GovernanceReleaseView,
} from "../../api/operations";
import type {
  EngineeringProcessRefV1,
  EvaluationUnitRefV1,
  SpatialScopeRefV1,
} from "@riskflow/contracts/common";
import type {
  MonitoringSeriesRefV1,
  SourceVersionRefV1,
  UnitBindingRevisionV1,
} from "@riskflow/contracts/ports";
import { WorkspacePageMore, useWorkspaceDirectory } from "../project/ProjectMembershipForm";
import { useSession } from "../../api/session";

type ScopeProcessDraftV1 = {
  newProcessName: string;
  newProcessKind: string;
  ownership: string;
  newMissing: string;
  newReason: string;
};

const emptyScopeProcessDraftV1: ScopeProcessDraftV1 = {
  newProcessName: "",
  newProcessKind: "",
  ownership: "project",
  newMissing: "",
  newReason: "",
};

export const scopeProcessDraftKeyV1 = (
  accountId: string,
  projectId: string,
  projectRevisionId: string | null,
  scope: SpatialScopeRefV1,
) =>
  `riskflow:scope-process-draft:v1:${JSON.stringify([
    accountId,
    projectId,
    projectRevisionId,
    scope.reference.entityId,
    scope.reference.versionId,
  ])}`;

export const readScopeProcessDraftV1 = (key: string | null): ScopeProcessDraftV1 => {
  if (key === null || typeof window === "undefined") return emptyScopeProcessDraftV1;
  try {
    const raw = window.sessionStorage.getItem(key);
    if (raw === null) return emptyScopeProcessDraftV1;
    const value = JSON.parse(raw) as Partial<ScopeProcessDraftV1>;
    return Object.fromEntries(
      Object.keys(emptyScopeProcessDraftV1).map((field) => [
        field,
        typeof value[field as keyof ScopeProcessDraftV1] === "string"
          ? value[field as keyof ScopeProcessDraftV1]
          : emptyScopeProcessDraftV1[field as keyof ScopeProcessDraftV1],
      ]),
    ) as ScopeProcessDraftV1;
  } catch {
    return emptyScopeProcessDraftV1;
  }
};

const refKey = (ref: KindRefView): string => `${ref.reference.entityId}@${ref.reference.versionId}`;
const materialLines = (value: string) =>
  value
    .split("\n")
    .map((item) => item.trim())
    .filter(Boolean);

export type SpatialScopeRelationshipV1 = "root" | "child" | "unknown";

/** 空间身份用登记名称表达；未命名子空间保留稳定标识以便同类条目可区分。 */
export const spatialScopeLabelV1 = (input: {
  readonly registeredName?: string;
  readonly relationship: SpatialScopeRelationshipV1;
  readonly scopeId: string;
}): string => {
  const name = input.registeredName?.trim();
  if (input.relationship === "root")
    return name === undefined || name === "" ? "整个工程" : `${name}（整个工程）`;
  if (name !== undefined && name !== "") return name;
  return input.relationship === "child"
    ? `未命名子空间（${input.scopeId}）`
    : `空间名称待核对（${input.scopeId}）`;
};

export type UnitBindingKindV1 = "bind-process" | "bind-segment" | "bind-monitoring-series";
export type UnitBindingOperationV1 = "create" | "adjust" | "revoke";

const UNIT_BINDING_STATUS_LABEL: Record<string, string> = {
  active: "有效",
  inactive: "已停用",
  "pending-review": "待复核",
};

const UNIT_BINDING_OPERATION_LABEL: Record<UnitBindingOperationV1, string> = {
  create: "新建",
  adjust: "调整",
  revoke: "撤销",
};

const UNIT_BINDING_NOUN_LABEL: Record<UnitBindingKindV1, string> = {
  "bind-process": "工序绑定",
  "bind-segment": "资料段绑定",
  "bind-monitoring-series": "监测序列绑定",
};

export const unitBindingConfirmationContentV1 = (input: {
  readonly kind: UnitBindingKindV1;
  readonly operation: UnitBindingOperationV1;
  readonly scopeLabel: string;
  readonly processLabel: string;
  readonly contentLabel: string;
  readonly reason: string;
}) => {
  const action = `${UNIT_BINDING_OPERATION_LABEL[input.operation]}${UNIT_BINDING_NOUN_LABEL[input.kind]}`;
  return {
    summary: {
      action,
      target: `${input.scopeLabel} · ${input.processLabel}`,
      impact: `${input.contentLabel}；维护理由：${input.reason}`,
    },
    expectedFacts: [
      `当前空间：${input.scopeLabel}`,
      `工程工序：${input.processLabel}`,
      `${UNIT_BINDING_NOUN_LABEL[input.kind]}：${input.contentLabel}`,
      `操作：${action}`,
      `维护理由：${input.reason}`,
    ],
    externalEffects: [`${action}，保留原有版本与审计记录。`],
  };
};

export const unitBindingRelationLabelV1 = (input: {
  readonly scopeLabel: string;
  readonly processLabel: string;
  readonly contentLabel: string;
}): string => `${input.scopeLabel} · ${input.processLabel} → ${input.contentLabel}`;

const readPublishedProcessModel = async (
  projectId: string,
  signal: AbortSignal,
): Promise<GovernanceReleaseView | null> => {
  const member = (await readCurrentReleaseSet(projectId, signal)).find(
    (item) => item.definitionType === "process-model",
  );
  if (!member) return null;
  const release = await readKnowledgeRelease(projectId, member.releaseRef, signal);
  return release.definitionType === "process-model" ? release : null;
};
export function ScopeBindings(props: {
  readonly spatialScopeRef: SpatialScopeRefV1;
  readonly accessScope: SpatialScopeRefV1 | undefined;
  readonly readOnly?: boolean;
  readonly mode?: "all" | "materials-and-monitoring";
  readonly onAppended: () => void;
}) {
  const { selector } = useEngineering();
  const { metadata } = useSession();
  const projectId = selector.projectId ?? "";
  const draftKey =
    metadata?.accountRef.entityId && projectId
      ? scopeProcessDraftKeyV1(
          metadata.accountRef.entityId,
          projectId,
          selector.revisionId,
          props.spatialScopeRef,
        )
      : null;
  return <ScopeBindingsForm key={draftKey ?? "anonymous"} {...props} draftKey={draftKey} />;
}

function ScopeBindingsForm({
  spatialScopeRef,
  accessScope,
  readOnly = false,
  mode = "all",
  onAppended,
  draftKey,
}: {
  readonly spatialScopeRef: SpatialScopeRefV1;
  readonly accessScope: SpatialScopeRefV1 | undefined;
  readonly readOnly?: boolean;
  readonly mode?: "all" | "materials-and-monitoring";
  readonly onAppended: () => void;
  readonly draftKey: string | null;
}) {
  const { selector, context, reload } = useEngineering();
  const projectId = selector.projectId ?? "";
  const isMaterialsMode = mode === "materials-and-monitoring";
  const confirmationScope = useProjectConfirmationScope();
  const access = usePageQuery(
    (id, signal) => C09_CLIENT_V1.readProjectAccessPresentation(id, signal),
    [],
  );
  const writable =
    !readOnly &&
    accessScope !== undefined &&
    access.state.kind === "ready" &&
    access.state.value.actions.includes("manage-project");
  const base = usePageQuery(
    async (id, signal) => {
      const [context, release] = await Promise.all([
        readEngineeringWorkspaceContext(id, { spatialScopeRef }, signal),
        readPublishedProcessModel(id, signal),
      ]);
      return { context, release };
    },
    [refKey(spatialScopeRef)],
  );
  const sources = useWorkspaceDirectory(
    (id, signal, cursor) => listSourceCatalog(id, cursor === undefined ? {} : { cursor }, signal),
    [refKey(spatialScopeRef)],
  );
  const series = useWorkspaceDirectory(
    (id, signal, cursor) =>
      listMonitoringSeries(id, cursor === undefined ? {} : { cursor }, signal),
    [refKey(spatialScopeRef)],
  );
  const processKinds = useWorkspaceDirectory(
    (id, signal, cursor) =>
      writable ? readEngineeringProcessKinds(id, signal, cursor) : Promise.resolve({ items: [] }),
    [refKey(spatialScopeRef), writable],
  );
  const facts = base.state.kind === "ready" ? base.state.value : null;
  const sourceItems = sources.state.kind === "ready" ? sources.state.value : [];
  const seriesItems = series.state.kind === "ready" ? series.state.value : [];
  const processOptions = facts?.context.spatial?.processPlan ?? [];
  const placedProcessKeys = new Set(processOptions.map((item) => refKey(item.processRef)));
  const processCandidates = facts
    ? [
        ...new Map(
          facts.context.spatialScopes
            .flatMap((scope) => scope.processes ?? [])
            .filter(
              (process) =>
                process.status === "active" &&
                (process.ownership === "project" ||
                  placedProcessKeys.has(refKey(process.processRef))),
            )
            .map((process) => [refKey(process.processRef), process] as const),
        ).values(),
      ]
    : [];
  const modelNodes =
    facts?.release?.body.definitionType === "process-model" ? facts.release.body.nodes : [];
  const scopeLabelFor = (scopeId: string): string => {
    const node = facts?.context.spatialScopes.find(
      (item) => item.spatialScopeRef.reference.entityId === scopeId,
    );
    const current = facts?.context.spatial;
    const registeredName =
      scopeId === spatialScopeRef.reference.entityId ? current?.name : node?.name;
    const parent =
      node?.parentSpatialScopeRef ??
      (scopeId === spatialScopeRef.reference.entityId ? current?.parentScopeRef : undefined);
    return spatialScopeLabelV1({
      ...(registeredName === undefined ? {} : { registeredName }),
      relationship:
        node === undefined && current == null ? "unknown" : parent === undefined ? "root" : "child",
      scopeId,
    });
  };
  const processLabelFor = (processId: string): string => {
    const processes = facts?.context.spatialScopes.flatMap((scope) => scope.processes ?? []) ?? [];
    return (
      processes.find((process) => process.processRef.reference.entityId === processId)?.name ??
      "工序名称未登记"
    );
  };
  const [processChoice, setProcessChoice] = useState(() =>
    isMaterialsMode && context.engineeringProcessRef ? refKey(context.engineeringProcessRef) : "",
  );
  const [nodeChoice, setNodeChoice] = useState("");
  const [processBindingChoice, setProcessBindingChoice] = useState("");
  const [sourceChoice, setSourceChoice] = useState("");
  const [segmentChoice, setSegmentChoice] = useState("");
  const [sourceBindingChoice, setSourceBindingChoice] = useState("");
  const [seriesChoice, setSeriesChoice] = useState("");
  const [seriesBindingChoice, setSeriesBindingChoice] = useState("");
  const [reason, setReason] = useState("");
  const [processPosition, setProcessPosition] = useState("0");
  const [processDraft, setProcessDraft] = useState(() => readScopeProcessDraftV1(draftKey));
  const { newProcessName, newProcessKind, ownership, newMissing, newReason } = processDraft;
  const updateProcessDraft = (patch: Partial<ScopeProcessDraftV1>) =>
    setProcessDraft((current) => ({ ...current, ...patch }));
  const setNewProcessName = (value: string) => updateProcessDraft({ newProcessName: value });
  const setNewProcessKind = (value: string) => updateProcessDraft({ newProcessKind: value });
  const setOwnership = (value: string) => updateProcessDraft({ ownership: value });
  const setNewMissing = (value: string) => updateProcessDraft({ newMissing: value });
  const setNewReason = (value: string) => updateProcessDraft({ newReason: value });
  const [missingMaterials, setMissingMaterials] = useState("");
  useEffect(() => {
    if (draftKey === null) return;
    try {
      if (
        Object.entries(emptyScopeProcessDraftV1).every(
          ([key, value]) => processDraft[key as keyof ScopeProcessDraftV1] === value,
        )
      ) {
        window.sessionStorage.removeItem(draftKey);
      } else {
        window.sessionStorage.setItem(draftKey, JSON.stringify(processDraft));
      }
    } catch {
      // 浏览器存储不可用时，当前页面中的表单仍可继续办理。
    }
  }, [draftKey, processDraft]);
  const clearProcessDraft = () => {
    setProcessDraft(emptyScopeProcessDraftV1);
    if (draftKey !== null) {
      try {
        window.sessionStorage.removeItem(draftKey);
      } catch {
        // 服务端成功回执不受浏览器存储状态影响。
      }
    }
  };
  const chosenProcess = processCandidates.find((item) => refKey(item.processRef) === processChoice);
  const processPlanEntry = processOptions.find((item) => refKey(item.processRef) === processChoice);
  const chosenSource = sourceItems.find((item) => refKey(item.sourceVersionRef) === sourceChoice);
  const chosenSeries = seriesItems.find(
    (item) => refKey(item.monitoringSeriesRef) === seriesChoice,
  );
  const chosenNewProcessKind =
    processKinds.state.kind === "ready"
      ? processKinds.state.value.find(
          (item) => `${item.kindRef.entityId}@${item.kindRef.versionId}` === newProcessKind,
        )
      : undefined;
  const segments = usePageQuery(
    async (id, signal) =>
      chosenSource?.sourceSegmentSetRef
        ? readSourceSegments(
            id,
            chosenSource.sourceSegmentSetRef,
            chosenSource.sourceVersionRef,
            signal,
          )
        : null,
    [sourceChoice],
  );
  const segmentOptions =
    segments.state.kind === "ready"
      ? segments.state.value?.segments.map((segment, index) => ({
          id: segment.sourceSegmentId,
          label: [
            `第 ${index + 1} 段`,
            segment.pageNumber && `第 ${segment.pageNumber} 页`,
            segment.kind === "table"
              ? "表格"
              : segment.headingPath.length === 1 && segment.headingPath[0] === "document"
                ? "正文"
                : segment.headingPath.join(" / "),
          ]
            .filter(Boolean)
            .join(" · "),
        }))
      : null;
  const chosenSegment = segmentOptions?.find((option) => option.id === segmentChoice);
  const processBindings = useWorkspaceDirectory(
    (id, signal, cursor) =>
      chosenProcess
        ? readUnitBindings(id, chosenProcess.processRef, signal, cursor)
        : Promise.resolve({ items: [] }),
    [processChoice],
  );
  const sourceBindings = useWorkspaceDirectory(
    (id, signal, cursor) =>
      chosenSource
        ? readUnitBindings(id, chosenSource.sourceVersionRef as SourceVersionRefV1, signal, cursor)
        : Promise.resolve({ items: [] }),
    [sourceChoice],
  );
  const seriesBindings = useWorkspaceDirectory(
    (id, signal, cursor) =>
      chosenSeries
        ? readUnitBindings(
            id,
            chosenSeries.monitoringSeriesRef as MonitoringSeriesRefV1,
            signal,
            cursor,
          )
        : Promise.resolve({ items: [] }),
    [seriesChoice],
  );
  const exactUnit = (process: EngineeringProcessRefV1): EvaluationUnitRefV1 => ({
    businessSpatialScopeRef: spatialScopeRef,
    engineeringProcessRef: process,
  });
  const bindingPlan = (
    kind: UnitBindingKindV1,
    payload: Record<string, unknown>,
    unit?: EvaluationUnitRefV1,
  ) => {
    const request = commit(kind, payload, unit);
    const operation = payload.operation as UnitBindingOperationV1;
    const nodeId = typeof payload.nodeId === "string" ? payload.nodeId : "";
    const contentLabel =
      kind === "bind-process"
        ? `工序模型节点 ${modelNodes.find((node) => node.nodeId === nodeId)?.processKind ?? "名称未登记"}`
        : kind === "bind-segment"
          ? `资料 ${chosenSource?.sourceName ?? "名称未登记"} · ${chosenSegment?.label ?? "资料段未选定"}`
          : `监测 ${chosenSeries?.monitoringObject ?? "对象未登记"} · ${chosenSeries?.monitoringIndicator ?? "指标未登记"}`;
    const confirmation = unitBindingConfirmationContentV1({
      kind,
      operation,
      scopeLabel: scopeLabelFor(spatialScopeRef.reference.entityId),
      processLabel: chosenProcess?.name ?? "工序名称未登记",
      contentLabel,
      reason: commonReason,
    });
    return {
      confirmationId: request.envelope.commandId,
      operationId: `engineering-data.${kind}` as
        | "engineering-data.bind-process"
        | "engineering-data.bind-segment"
        | "engineering-data.bind-monitoring-series",
      scope: confirmationScope!,
      targets: [],
      inputVersions: [],
      ...confirmation,
      summary: {
        ...confirmation.summary,
        ...(facts?.context.project ? { project: facts.context.project.name } : {}),
      },
      impact: "standard" as const,
      commandId: request.envelope.commandId,
      idempotencyKey: request.envelope.idempotencyKey,
      request,
    };
  };
  const byVersion = (binding: UnitBindingRevisionV1) =>
    `${binding.bindingRef.reference.entityId}@${binding.bindingRef.reference.versionId}`;
  const processBinding =
    processBindings.state.kind === "ready"
      ? processBindings.state.value.find(
          (binding) =>
            binding.kind === "bind-process" && byVersion(binding) === processBindingChoice,
        )
      : undefined;
  const existingSourceBinding =
    sourceBindings.state.kind === "ready"
      ? sourceBindings.state.value.find(
          (binding) =>
            binding.kind === "bind-segment" &&
            binding.sourceSegmentId === segmentChoice &&
            byVersion(binding) === sourceBindingChoice,
        )
      : undefined;
  const existingSeriesBinding =
    seriesBindings.state.kind === "ready"
      ? seriesBindings.state.value.find(
          (binding) =>
            binding.kind === "bind-monitoring-series" && byVersion(binding) === seriesBindingChoice,
        )
      : undefined;
  const commonReason = reason.trim();
  const commit = (
    kind: "bind-process" | "bind-segment" | "bind-monitoring-series",
    payload: Record<string, unknown>,
    unit?: EvaluationUnitRefV1,
  ) => {
    if (!writable || projectId === "" || commonReason === "") throw new Error("unavailable");
    return prepareUnitBinding({
      projectId,
      accessScope,
      kind,
      payload: { ...payload, reason: commonReason },
      ...(unit === undefined ? {} : { unit }),
    });
  };
  const submit = async (plan: { request: ReturnType<typeof commit> }) => {
    await sendUnitBinding(plan.request);
    return { kind: "command-result" as const, result: { kind: "unit-binding" } };
  };
  const submitProcessPlan = async (plan: {
    request: ReturnType<typeof prepareUnitProcessMaintenance>;
  }) => {
    await sendUnitProcessMaintenance(plan.request);
    if (plan.request.envelope.payload.operation === "save") clearProcessDraft();
    reload();
    onAppended();
    return { kind: "command-result" as const, result: { kind: "engineering-process" } };
  };
  const processPositionValue = processPosition.trim() === "" ? NaN : Number(processPosition);
  const processPositionValid =
    Number.isSafeInteger(processPositionValue) && processPositionValue >= 0;
  const saveProcessPlan = () => {
    if (!chosenProcess || !confirmationScope || !processPositionValid || !accessScope)
      throw new Error("unavailable");
    const request = prepareUnitProcessMaintenance({
      projectId,
      accessScope,
      payload: {
        operation: "place",
        businessSpatialScopeRef: spatialScopeRef,
        processRef: chosenProcess.processRef,
        position: processPositionValue,
        missingMaterials: materialLines(missingMaterials),
        reason: commonReason,
      },
    });
    return {
      confirmationId: request.envelope.commandId,
      operationId: "engineering-data.maintain-process" as const,
      scope: confirmationScope,
      targets: [chosenProcess.processRef],
      inputVersions: [spatialScopeRef.reference, chosenProcess.processRef.reference],
      summary: {
        action: processPlanEntry ? "更新工程工序" : "登记工程工序",
        target: `${scopeLabelFor(spatialScopeRef.reference.entityId)} · ${chosenProcess.name}`,
        ...(facts?.context.project ? { project: facts.context.project.name } : {}),
        impact: `顺序 ${processPositionValue}；${materialLines(missingMaterials).length > 0 ? `尚缺 ${materialLines(missingMaterials).join("、")}` : "未登记资料缺口"}；维护理由：${commonReason}`,
      },
      expectedFacts: [
        `当前空间：${scopeLabelFor(spatialScopeRef.reference.entityId)}`,
        `工程工序：${chosenProcess.name}`,
        `工序顺序：${processPositionValue}`,
        `维护理由：${commonReason}`,
      ],
      externalEffects: ["更新当前空间工序计划，原有工序版本与审计记录保留。"],
      impact: "standard" as const,
      commandId: request.envelope.commandId,
      idempotencyKey: request.envelope.idempotencyKey,
      request,
    };
  };
  const canCreate =
    newProcessName.trim() && newReason.trim() && (!newProcessKind || chosenNewProcessKind);
  const createNewProcessPlan = () => {
    if (!canCreate || !confirmationScope || !accessScope) throw new Error("unavailable");
    const missing = materialLines(newMissing);
    const request = prepareUnitProcessMaintenance({
      projectId,
      accessScope,
      payload: {
        operation: "save",
        businessSpatialScopeRef: spatialScopeRef,
        position: processOptions.length,
        missingMaterials: missing,
        reason: newReason.trim(),
        definition: {
          ...(chosenNewProcessKind && { kindRef: chosenNewProcessKind.kindRef }),
          name: newProcessName.trim(),
          ownership,
          status: "active",
          effectivePeriod: { validFrom: new Date().toISOString() },
        },
      },
    });
    return {
      confirmationId: request.envelope.commandId,
      operationId: "engineering-data.maintain-process" as const,
      scope: confirmationScope,
      targets: [],
      inputVersions: [
        spatialScopeRef.reference,
        ...(chosenNewProcessKind ? [chosenNewProcessKind.kindRef] : []),
      ],
      summary: {
        action: "新增工序",
        target: [scopeLabelFor(spatialScopeRef.reference.entityId), newProcessName.trim()].join(
          " · ",
        ),
        ...(facts?.context.project && { project: facts.context.project.name }),
        impact: [
          ownership === "project" ? "工程通用" : "仅本区段",
          chosenNewProcessKind?.subjectKey,
          missing.length ? "尚缺资料：" + missing.join("、") : "",
        ]
          .filter(Boolean)
          .join(" · "),
      },
      expectedFacts: [
        `当前空间：${scopeLabelFor(spatialScopeRef.reference.entityId)}`,
        `工序名称：${newProcessName.trim()}`,
        `适用范围：${ownership === "project" ? "工程通用" : "仅本区段"}`,
        ...(chosenNewProcessKind === undefined
          ? []
          : [`工序种类：${chosenNewProcessKind.subjectKey}`]),
        ...(missing.length === 0 ? [] : [`尚缺资料：${missing.join("、")}`]),
        `登记理由：${newReason.trim()}`,
      ],
      externalEffects: ["将工序加入当前区段，生成新的区段版本。"],
      impact: "standard" as const,
      commandId: request.envelope.commandId,
      idempotencyKey: request.envelope.idempotencyKey,
      request,
    };
  };
  const bindingLine = (binding: UnitBindingRevisionV1) => (
    <li key={`${binding.bindingRef.reference.entityId}@${binding.versionNumber}`}>
      {unitBindingRelationLabelV1({
        scopeLabel: scopeLabelFor(
          binding.kind === "bind-process"
            ? spatialScopeRef.reference.entityId
            : binding.unit.businessSpatialScopeRef.reference.entityId,
        ),
        processLabel: processLabelFor(
          binding.kind === "bind-process"
            ? binding.processRef.reference.entityId
            : binding.unit.engineeringProcessRef.reference.entityId,
        ),
        contentLabel:
          binding.kind === "bind-process"
            ? `工序模型节点 ${modelNodes.find((node) => node.nodeId === binding.nodeId)?.processKind ?? "名称未登记"}`
            : binding.kind === "bind-segment"
              ? `资料 ${chosenSource?.sourceName ?? "名称未登记"} · ${segmentOptions?.find((segment) => segment.id === binding.sourceSegmentId)?.label ?? "资料段名称未登记"}`
              : `监测 ${chosenSeries?.monitoringObject ?? "对象名称未登记"} · ${chosenSeries?.monitoringIndicator ?? "指标名称未登记"}`,
      })}
      <span>
        {" "}
        · {UNIT_BINDING_STATUS_LABEL[binding.status] ?? binding.status} · v{binding.versionNumber}
      </span>
      <TechnicalDetails items={[{ label: "绑定版本", value: byVersion(binding) }]} />
    </li>
  );
  const targetNode = modelNodes.find((node) => node.nodeId === nodeChoice);
  const createProcessPlan = () => {
    if (!chosenProcess || !targetNode || !facts?.release || !confirmationScope)
      throw new Error("unavailable");
    return bindingPlan("bind-process", {
      operation: processBinding?.kind === "bind-process" ? "adjust" : "create",
      ...(processBinding?.kind === "bind-process" ? { previous: processBinding.bindingRef } : {}),
      processRef: chosenProcess.processRef,
      processModelReleaseRef: {
        kind: "process-model-release",
        reference: facts.release.releaseRef.reference,
      },
      nodeId: targetNode.nodeId,
    });
  };

  if (facts === null)
    return (
      <PageStateView state={base.state} title="工程绑定" onRetry={base.retry}>
        {() => null}
      </PageStateView>
    );

  return (
    <Card title={isMaterialsMode ? "资料段与监测序列绑定" : "工程绑定"}>
      <dl className="rf-fact-grid" data-binding-scope="true">
        <div className="rf-fact-item">
          <dt className="rf-fact-label">工程</dt>
          <dd className="rf-fact-val">{facts.context.project?.name ?? "工程名称未登记"}</dd>
        </div>
        <div className="rf-fact-item">
          <dt className="rf-fact-label">当前空间</dt>
          <dd className="rf-fact-val">{scopeLabelFor(spatialScopeRef.reference.entityId)}</dd>
        </div>
        <div className="rf-fact-item">
          <dt className="rf-fact-label">维护权限</dt>
          <dd className="rf-fact-val">
            {writable
              ? isMaterialsMode
                ? "当前账号可以维护本空间的资料段和监测序列绑定。"
                : "当前账号可以维护本空间的工序、资料段和监测序列绑定。"
              : readOnly
                ? "当前地址指向历史修订，本页保持只读。"
                : access.state.kind === "ready"
                  ? "当前账号仅可查看；请联系项目管理员核对本空间的维护授权。"
                  : "正在核对当前空间的维护授权。"}
          </dd>
        </div>
      </dl>
      {writable && !isMaterialsMode ? (
        <section className="sou-binding-section">
          <h3>新增工序</h3>
          <div className="pjwf-form">
            <label className="pjwf-field">
              工序名称
              <input
                value={newProcessName}
                required
                maxLength={256}
                onChange={(event) => setNewProcessName(event.target.value)}
              />
            </label>
            <label className="pjwf-field">
              适用范围
              <select value={ownership} onChange={(event) => setOwnership(event.target.value)}>
                <option value="project">工程通用</option>
                <option value="spatial">仅本区段</option>
              </select>
            </label>
            {processKinds.state.kind === "ready" ? (
              <label className="pjwf-field">
                工序种类（可选）
                <select
                  value={newProcessKind}
                  onChange={(event) => setNewProcessKind(event.target.value)}
                >
                  <option value="">不分类</option>
                  {processKinds.state.value.map((item) => (
                    <option
                      key={item.subjectKey}
                      value={`${item.kindRef.entityId}@${item.kindRef.versionId}`}
                    >
                      {item.subjectKey}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <WorkspacePageMore
              nextCursor={processKinds.nextCursor}
              loading={processKinds.loadingMore}
              error={processKinds.moreError}
              label="加载更多工序种类"
              onLoad={processKinds.loadMore}
            />
            <label className="pjwf-field">
              登记理由
              <input
                value={newReason}
                required
                maxLength={4000}
                onChange={(event) => setNewReason(event.target.value)}
              />
            </label>
            <label className="pjwf-field">
              尚缺资料（可选）
              <textarea
                rows={1}
                placeholder="每行填写一项"
                value={newMissing}
                onChange={(event) => setNewMissing(event.target.value)}
              />
            </label>
            {confirmationScope ? (
              <ConfirmButton
                label="新增工序"
                availability={
                  canCreate
                    ? { kind: "allowed" }
                    : { kind: "unavailable", reason: "context-incomplete" }
                }
                requiredPermission={{ kind: "business", actions: ["manage-project"] }}
                scope={confirmationScope}
                intentRevision={JSON.stringify([
                  newProcessKind,
                  newProcessName,
                  ownership,
                  newReason,
                  newMissing,
                ])}
                createPlan={createNewProcessPlan}
                submit={submitProcessPlan}
              />
            ) : null}
          </div>
        </section>
      ) : null}
      {!writable ? <p className="pjwf-note">当前空间只读。</p> : null}
      {processCandidates.length > 0 ? (
        <div className="pjwf-form">
          <label className="pjwf-field">
            工程工序
            <select
              value={processChoice}
              onChange={(event) => {
                const nextChoice = event.target.value;
                const index = processOptions.findIndex(
                  (item) => refKey(item.processRef) === nextChoice,
                );
                const entry = processOptions[index];
                setProcessChoice(nextChoice);
                setProcessBindingChoice("");
                setProcessPosition(String(index < 0 ? 0 : index));
                setMissingMaterials(entry?.missingMaterials.join("\n") ?? "");
              }}
            >
              <option value="">选择已登记工序</option>
              {processCandidates.map((item) => (
                <option key={refKey(item.processRef)} value={refKey(item.processRef)}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          {!isMaterialsMode ? (
            <label className="pjwf-field">
              已发布泛化工序
              <select value={nodeChoice} onChange={(event) => setNodeChoice(event.target.value)}>
                <option value="">选择发布节点</option>
                {modelNodes.map((node) => (
                  <option key={node.nodeId} value={node.nodeId}>
                    {node.processKind} · {node.nodeId}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label className="pjwf-field">
            工程资料
            <select
              value={sourceChoice}
              onChange={(event) => {
                setSourceChoice(event.target.value);
                setSourceBindingChoice("");
                setSegmentChoice("");
              }}
            >
              <option value="">选择资料版本</option>
              {sourceItems
                .filter((item) => item.sourceSegmentSetRef)
                .map((item) => (
                  <option key={refKey(item.sourceVersionRef)} value={refKey(item.sourceVersionRef)}>
                    {item.sourceName ?? "未命名资料"} · 第{" "}
                    {item.sourceVersionRef.reference.versionId} 版
                  </option>
                ))}
            </select>
          </label>
          <label className="pjwf-field">
            资料段
            <select
              value={segmentChoice}
              onChange={(event) => {
                setSegmentChoice(event.target.value);
                setSourceBindingChoice("");
              }}
              disabled={!segmentOptions?.length}
            >
              <option value="">
                {chosenSource && segments.state.kind === "loading"
                  ? "正在读取资料段…"
                  : chosenSource && !segmentOptions?.length
                    ? "暂无可选资料段"
                    : "选择资料段"}
              </option>
              {segmentOptions?.map((segment) => (
                <option key={segment.id} value={segment.id}>
                  {segment.label}
                </option>
              ))}
            </select>
          </label>
          {chosenSource &&
          (segments.state.kind === "forbidden" ||
            segments.state.kind === "error" ||
            segments.state.kind === "unavailable") ? (
            <div role="status">
              {segments.state.kind === "forbidden"
                ? "无法访问资料段，请在「成员与授权」中检查资料访问授权。"
                : "资料段读取失败。"}
              <button type="button" className="psv-retry" onClick={segments.retry}>
                重试
              </button>
            </div>
          ) : null}
          <label className="pjwf-field">
            监测序列
            <select
              value={seriesChoice}
              onChange={(event) => {
                setSeriesChoice(event.target.value);
                setSeriesBindingChoice("");
              }}
            >
              <option value="">选择监测序列</option>
              {seriesItems.map((item) => (
                <option
                  key={refKey(item.monitoringSeriesRef)}
                  value={refKey(item.monitoringSeriesRef)}
                >
                  {item.monitoringObject} · {item.monitoringIndicator} ·{" "}
                  {refKey(item.monitoringSeriesRef)}
                </option>
              ))}
            </select>
          </label>
          {writable ? (
            <label className="pjwf-field">
              维护理由
              <input
                value={reason}
                maxLength={4000}
                onChange={(event) => setReason(event.target.value)}
              />
            </label>
          ) : null}
        </div>
      ) : null}
      {writable && !isMaterialsMode && chosenProcess ? (
        <section>
          <h3>工序维护</h3>
          <label>
            工序顺序
            <input
              type="number"
              min="0"
              step="1"
              value={processPosition}
              aria-invalid={!processPositionValid}
              onChange={(event) => setProcessPosition(event.target.value)}
            />
          </label>
          <label>
            尚缺资料
            <textarea
              value={missingMaterials}
              onChange={(event) => setMissingMaterials(event.target.value)}
            />
          </label>
          {confirmationScope ? (
            <ConfirmButton
              label={processPlanEntry ? "更新工程工序" : "登记工程工序"}
              availability={
                commonReason && processPositionValid
                  ? { kind: "allowed" }
                  : { kind: "unavailable", reason: "context-incomplete" }
              }
              requiredPermission={{ kind: "business", actions: ["manage-project"] }}
              scope={confirmationScope}
              intentRevision={`${processChoice}|${processPosition}|${missingMaterials}|${commonReason}`}
              createPlan={saveProcessPlan}
              submit={submitProcessPlan}
            />
          ) : null}
        </section>
      ) : null}
      <WorkspacePageMore
        nextCursor={sources.nextCursor}
        loading={sources.loadingMore}
        error={sources.moreError}
        label="加载更多工程资料"
        onLoad={sources.loadMore}
      />
      <WorkspacePageMore
        nextCursor={series.nextCursor}
        loading={series.loadingMore}
        error={series.moreError}
        label="加载更多监测序列"
        onLoad={series.loadMore}
      />
      <PageStateView
        state={sources.state}
        title="工程资料目录"
        emptyMessage="当前工程尚无已登记资料"
        onRetry={sources.retry}
      >
        {() => null}
      </PageStateView>
      <PageStateView
        state={series.state}
        title="监测序列目录"
        emptyMessage="当前工程尚无已登记监测序列"
        onRetry={series.retry}
      >
        {() => null}
      </PageStateView>
      {!isMaterialsMode && chosenProcess ? (
        <section>
          <h3>工序绑定</h3>
          <PageStateView
            state={processBindings.state}
            title="工序绑定"
            emptyMessage="当前工序尚无绑定"
            onRetry={processBindings.retry}
          >
            {(rows) => (rows.length ? <ul>{rows.map(bindingLine)}</ul> : <p>当前工序尚无绑定。</p>)}
          </PageStateView>
          <label>
            选择绑定版本
            <select
              value={processBindingChoice}
              onChange={(event) => setProcessBindingChoice(event.target.value)}
            >
              <option value="">新建</option>
              {processBindings.state.kind === "ready"
                ? processBindings.state.value
                    .filter((b) => b.kind === "bind-process")
                    .map((b) => (
                      <option key={byVersion(b)} value={byVersion(b)}>
                        {b.kind === "bind-process" ? `${b.nodeId} · v${b.versionNumber}` : ""}
                      </option>
                    ))
                : null}
            </select>
          </label>
          <WorkspacePageMore
            nextCursor={processBindings.nextCursor}
            loading={processBindings.loadingMore}
            error={processBindings.moreError}
            label="加载更多工序绑定"
            onLoad={processBindings.loadMore}
          />
          {processBindings.nextCursor !== undefined ? (
            <p className="pjwf-note">请加载完绑定目录，再进行维护。</p>
          ) : null}
          {!processPlanEntry ? (
            <p className="pjwf-note">请先将该工程工序登记到当前空间，再进行绑定。</p>
          ) : null}
          {writable &&
          processPlanEntry &&
          targetNode &&
          confirmationScope &&
          processBindings.nextCursor === undefined &&
          (processBindings.state.kind === "ready" || processBindings.state.kind === "empty") ? (
            <ConfirmButton
              label="保存工序绑定"
              availability={
                commonReason
                  ? { kind: "allowed" }
                  : { kind: "unavailable", reason: "context-incomplete" }
              }
              requiredPermission={{ kind: "business", actions: ["manage-project"] }}
              scope={confirmationScope}
              intentRevision={`${processBindingChoice}|${processChoice}|${nodeChoice}|${commonReason}`}
              createPlan={createProcessPlan}
              submit={submit}
              onSucceeded={() => processBindings.retry()}
            />
          ) : null}
          {writable && processBinding?.kind === "bind-process" && confirmationScope ? (
            <ConfirmButton
              label="撤销所选工序绑定"
              availability={
                commonReason
                  ? { kind: "allowed" }
                  : { kind: "unavailable", reason: "context-incomplete" }
              }
              requiredPermission={{ kind: "business", actions: ["manage-project"] }}
              scope={confirmationScope}
              intentRevision={`${processBindingChoice}|revoke|${commonReason}`}
              createPlan={() =>
                bindingPlan("bind-process", {
                  operation: "revoke",
                  previous: processBinding.bindingRef,
                  processRef: processBinding.processRef,
                  processModelReleaseRef: processBinding.processModelReleaseRef,
                  nodeId: processBinding.nodeId,
                  reason: commonReason,
                })
              }
              submit={submit}
              onSucceeded={() => processBindings.retry()}
            />
          ) : null}
        </section>
      ) : null}
      {chosenSource ? (
        <section>
          <h3>资料段与单元绑定</h3>
          <PageStateView
            state={sourceBindings.state}
            title="资料段绑定"
            emptyMessage="当前资料版本尚无绑定"
            onRetry={sourceBindings.retry}
          >
            {(rows) => {
              const bindings = rows.filter((binding) => binding.kind === "bind-segment");
              return bindings.length ? (
                <ul>{bindings.map(bindingLine)}</ul>
              ) : (
                <p>当前资料版本尚无绑定。</p>
              );
            }}
          </PageStateView>
          <label>
            选择绑定版本
            <select
              value={sourceBindingChoice}
              onChange={(event) => setSourceBindingChoice(event.target.value)}
            >
              <option value="">新建</option>
              {sourceBindings.state.kind === "ready"
                ? sourceBindings.state.value
                    .filter((b) => b.kind === "bind-segment" && b.sourceSegmentId === segmentChoice)
                    .map((b) => (
                      <option key={byVersion(b)} value={byVersion(b)}>
                        {b.kind === "bind-segment"
                          ? `${b.sourceSegmentId} → ${refKey(b.unit.businessSpatialScopeRef)} × ${refKey(b.unit.engineeringProcessRef)} · v${b.versionNumber}`
                          : ""}
                      </option>
                    ))
                : null}
            </select>
          </label>
          <WorkspacePageMore
            nextCursor={sourceBindings.nextCursor}
            loading={sourceBindings.loadingMore}
            error={sourceBindings.moreError}
            label="加载更多资料段绑定"
            onLoad={sourceBindings.loadMore}
          />
          {sourceBindings.nextCursor !== undefined ? (
            <p className="pjwf-note">请加载完绑定目录，再进行维护。</p>
          ) : null}
          {writable &&
          processPlanEntry &&
          chosenProcess &&
          chosenSegment &&
          confirmationScope &&
          sourceBindings.nextCursor === undefined &&
          (sourceBindings.state.kind === "ready" || sourceBindings.state.kind === "empty") ? (
            <ConfirmButton
              label="保存资料段绑定"
              availability={
                commonReason
                  ? { kind: "allowed" }
                  : { kind: "unavailable", reason: "context-incomplete" }
              }
              requiredPermission={{ kind: "business", actions: ["manage-project"] }}
              scope={confirmationScope}
              intentRevision={`${sourceBindingChoice}|${sourceChoice}|${segmentChoice}|${processChoice}|${commonReason}`}
              createPlan={() => {
                return {
                  ...bindingPlan(
                    "bind-segment",
                    {
                      operation: existingSourceBinding ? "adjust" : "create",
                      ...(existingSourceBinding
                        ? { previous: existingSourceBinding.bindingRef }
                        : {}),
                      sourceVersionRef: chosenSource.sourceVersionRef,
                      sourceSegmentId: chosenSegment.id,
                    },
                    exactUnit(chosenProcess.processRef),
                  ),
                  summary: {
                    action: existingSourceBinding ? "调整资料段绑定" : "新建资料段绑定",
                    target: [chosenSource.sourceName, chosenSegment.label]
                      .filter(Boolean)
                      .join(" · "),
                    impact: [facts.context.spatial?.name, chosenProcess.name]
                      .filter(Boolean)
                      .join(" · "),
                  },
                  externalEffects: [commonReason],
                };
              }}
              submit={submit}
              onSucceeded={() => sourceBindings.retry()}
            />
          ) : null}
          {writable && existingSourceBinding?.kind === "bind-segment" && confirmationScope ? (
            <ConfirmButton
              label="撤销所选资料段绑定"
              availability={
                commonReason
                  ? { kind: "allowed" }
                  : { kind: "unavailable", reason: "context-incomplete" }
              }
              requiredPermission={{ kind: "business", actions: ["manage-project"] }}
              scope={confirmationScope}
              intentRevision={`${sourceBindingChoice}|revoke|${commonReason}`}
              createPlan={() =>
                bindingPlan(
                  "bind-segment",
                  {
                    operation: "revoke",
                    previous: existingSourceBinding.bindingRef,
                    sourceVersionRef: existingSourceBinding.sourceVersionRef,
                    sourceSegmentId: existingSourceBinding.sourceSegmentId,
                    reason: commonReason,
                  },
                  existingSourceBinding.unit,
                )
              }
              submit={submit}
              onSucceeded={() => sourceBindings.retry()}
            />
          ) : null}
        </section>
      ) : null}
      {chosenSeries ? (
        <section>
          <h3>监测序列与单元绑定</h3>
          <PageStateView
            state={seriesBindings.state}
            title="监测序列绑定"
            emptyMessage="当前监测序列尚无绑定"
            onRetry={seriesBindings.retry}
          >
            {(rows) => {
              const bindings = rows.filter((binding) => binding.kind === "bind-monitoring-series");
              return bindings.length ? (
                <ul>{bindings.map(bindingLine)}</ul>
              ) : (
                <p>当前监测序列尚无绑定。</p>
              );
            }}
          </PageStateView>
          <label>
            选择绑定版本
            <select
              value={seriesBindingChoice}
              onChange={(event) => setSeriesBindingChoice(event.target.value)}
            >
              <option value="">新建</option>
              {seriesBindings.state.kind === "ready"
                ? seriesBindings.state.value
                    .filter((b) => b.kind === "bind-monitoring-series")
                    .map((b) => (
                      <option key={byVersion(b)} value={byVersion(b)}>
                        {b.kind === "bind-monitoring-series"
                          ? `${refKey(b.unit.businessSpatialScopeRef)} × ${refKey(b.unit.engineeringProcessRef)} · v${b.versionNumber}`
                          : ""}
                      </option>
                    ))
                : null}
            </select>
          </label>
          <WorkspacePageMore
            nextCursor={seriesBindings.nextCursor}
            loading={seriesBindings.loadingMore}
            error={seriesBindings.moreError}
            label="加载更多监测序列绑定"
            onLoad={seriesBindings.loadMore}
          />
          {seriesBindings.nextCursor !== undefined ? (
            <p className="pjwf-note">请加载完绑定目录，再进行维护。</p>
          ) : null}
          {writable &&
          processPlanEntry &&
          chosenProcess &&
          confirmationScope &&
          seriesBindings.nextCursor === undefined &&
          (seriesBindings.state.kind === "ready" || seriesBindings.state.kind === "empty") ? (
            <ConfirmButton
              label="保存监测序列绑定"
              availability={
                commonReason
                  ? { kind: "allowed" }
                  : { kind: "unavailable", reason: "context-incomplete" }
              }
              requiredPermission={{ kind: "business", actions: ["manage-project"] }}
              scope={confirmationScope}
              intentRevision={`${seriesBindingChoice}|${seriesChoice}|${processChoice}|${commonReason}`}
              createPlan={() => {
                return bindingPlan(
                  "bind-monitoring-series",
                  {
                    operation: existingSeriesBinding ? "adjust" : "create",
                    ...(existingSeriesBinding
                      ? { previous: existingSeriesBinding.bindingRef }
                      : {}),
                    monitoringSeriesRef: chosenSeries.monitoringSeriesRef,
                  },
                  exactUnit(chosenProcess.processRef),
                );
              }}
              submit={submit}
              onSucceeded={() => seriesBindings.retry()}
            />
          ) : null}
          {writable &&
          existingSeriesBinding?.kind === "bind-monitoring-series" &&
          confirmationScope ? (
            <ConfirmButton
              label="撤销所选监测序列绑定"
              availability={
                commonReason
                  ? { kind: "allowed" }
                  : { kind: "unavailable", reason: "context-incomplete" }
              }
              requiredPermission={{ kind: "business", actions: ["manage-project"] }}
              scope={confirmationScope}
              intentRevision={`${seriesBindingChoice}|revoke|${commonReason}`}
              createPlan={() =>
                bindingPlan(
                  "bind-monitoring-series",
                  {
                    operation: "revoke",
                    previous: existingSeriesBinding.bindingRef,
                    monitoringSeriesRef: existingSeriesBinding.monitoringSeriesRef,
                    reason: commonReason,
                  },
                  existingSeriesBinding.unit,
                )
              }
              submit={submit}
              onSucceeded={() => seriesBindings.retry()}
            />
          ) : null}
        </section>
      ) : null}
    </Card>
  );
}
