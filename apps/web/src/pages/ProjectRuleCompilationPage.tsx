import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Button, Checkbox, Empty, Input, Modal, Select, Space, Tabs, Tag } from "antd";
import {
  RuleCompilationSelectionV1Schema,
  type RuleCompilationCommandV1,
  type RuleCompilationResultV1,
  type RuleCompilationQueryV1,
  type ProjectRuleScopeV1,
  type ProjectRuleDraftMemberV1,
  type RuleCompilationDiffV1,
  type RuleCoverageV1,
  type RuleExpressionV1,
  type RuleRuntimeTargetV1,
} from "@riskflow/contracts/project-rules";
import { type VersionReference } from "@riskflow/contracts/common";
import type { SpatialScopeRefV1 } from "@riskflow/contracts/ports";
import { useEngineering, useProjectPath } from "../api/engineering";
import {
  readEngineeringWorkspaceContext,
  listEngineeringWorkspaceSpatialRevisions,
} from "../api/engineeringWorkspace";
import { readCurrentReleaseSet, readKnowledgeRelease } from "../api/operations";
import {
  prepareRuleCompilation,
  readRuleCompilation,
  sendRuleCompilation,
} from "../api/projectRules";
import { readMaterialCatalog } from "../api/materials";
import { ConfirmButton, useProjectConfirmationScope } from "../components/ConfirmButton";
import { TechnicalDetails } from "../components/TechnicalDetails";
import type { CommandConfirmationPlanV1, CommandConfirmationScopeV1 } from "../shared/confirmation";
import { useAgentTask } from "../agent/AgentTaskProvider";
import { SystemReadView, useSystemRead } from "./ops/opsShared";
import { SourceDocumentContent } from "./SourceDocumentContent";
import "./ProjectRuleCompilationPage.css";

type SessionResult = Extract<RuleCompilationResultV1, { kind: "session" }>;
const text = (ref: VersionReference) => `${ref.entityId} / ${ref.versionId}`;
const sessionLabel = (session: SessionResult["session"]) =>
  `${new Date(session.createdAt).toLocaleString("zh-CN", { hour12: false })} · 修订 ${session.revision}`;
type CompilationLabels = {
  scopes?: Record<string, string>;
  sources?: Record<string, string>;
  files?: Record<string, string>;
};
const scopeNames = (ids: readonly string[], labels: CompilationLabels) =>
  ids.map((id) => labels.scopes?.[id] ?? "范围名称暂不可读").join("、");
const sourceNames = (ids: readonly string[], labels: CompilationLabels) =>
  ids.map((id) => labels.sources?.[id] ?? "资料名称暂不可读").join("、");
const INPUT_TYPE_LABELS: Record<string, string> = {
  string: "文本",
  number: "数值",
  boolean: "是/否",
};
const PURPOSES = [
  { value: "identification-constraint", label: "识别约束" },
  { value: "objective-scoring", label: "客观评分" },
  { value: "judgment-scoring", label: "判断评分" },
  { value: "manual-check", label: "人工核查" },
] as const;
type Section =
  | "members"
  | "clauses"
  | "sources"
  | "issues"
  | "scopes"
  | "findings"
  | "changes"
  | "configuration"
  | "coverage"
  | "diff"
  | "impacts";

export function compilationConfirmAction(
  session: SessionResult,
  header: Extract<RuleCompilationResultV1, { kind: "draft" }>,
  scopeIds: readonly string[],
  scopes: readonly ProjectRuleScopeV1[],
  selectedArtifacts: readonly string[],
): Extract<RuleCompilationCommandV1["action"], { kind: "confirm-and-publish" }> {
  const revision = session.latestRevision;
  if (
    !revision ||
    revision.status !== "ready" ||
    header.data.section !== "header" ||
    text(header.draftRef) !== text(revision.reference) ||
    !session.session.currentDraftRef ||
    text(session.session.currentDraftRef) !== text(revision.reference)
  )
    throw new Error("STALE_DRAFT");
  const candidates = [
    revision.draftArtifactRef,
    ...(revision.scoringCandidateArtifacts ?? []).map((item) => item.artifactRef),
  ];
  const artifacts = candidates.filter((ref) => selectedArtifacts.includes(text(ref.reference)));
  const availableScopes = scopes.filter((scope) => scopeIds.includes(scope.scopeId));
  if (
    !artifacts.some((ref) => text(ref.reference) === text(revision.draftArtifactRef.reference)) ||
    !availableScopes.length ||
    availableScopes.length !== scopeIds.length ||
    artifacts.length !== selectedArtifacts.length
  )
    throw new Error("PUBLICATION_SELECTION_REQUIRED");
  return {
    kind: "confirm-and-publish",
    sessionId: session.session.sessionId,
    expectedRevision: session.session.revision,
    draftRef: revision.reference,
    clauseInventoryRef: header.data.clauseInventoryRef,
    selectedArtifactRefs: artifacts,
    availableScopes,
    inputManifestRef: revision.inputManifestRef,
  };
}

export function compilationScopeSelection(
  selected: readonly ProjectRuleScopeV1[],
  page: readonly ProjectRuleScopeV1[],
  selectedIds: readonly string[],
): ProjectRuleScopeV1[] {
  return [
    ...selected.filter((scope) => !page.some((item) => item.scopeId === scope.scopeId)),
    ...page.filter((scope) => selectedIds.includes(scope.scopeId)),
  ];
}

export function compilationPlan(
  scope: CommandConfirmationScopeV1,
  command: RuleCompilationCommandV1,
  label: string,
  display: { target?: string; scopes?: readonly string[] } = {},
): CommandConfirmationPlanV1<RuleCompilationCommandV1> {
  const action = command.action;
  const sessionId = "sessionId" in action ? action.sessionId : command.commandId;
  const inputVersions =
    "expectedRevision" in action
      ? [{ entityId: sessionId, versionId: String(action.expectedRevision) }]
      : [];
  const scopes =
    action.kind === "confirm-and-publish"
      ? action.availableScopes
      : "selection" in action
        ? action.selection.scopes
        : [];
  return {
    confirmationId: `confirm-${command.commandId}`,
    operationId: "project-rule-compilation",
    scope,
    targets:
      action.kind === "confirm-and-publish"
        ? [{ kind: "project-rule-draft", reference: action.draftRef }]
        : inputVersions.map((reference) => ({
            kind: "rule-compilation-session" as const,
            reference,
          })),
    inputVersions,
    expectedFacts: [label],
    summary: {
      action: label,
      target:
        display.target ??
        ("expectedRevision" in action
          ? `编制会话 · 修订 ${action.expectedRevision}`
          : "新建编制会话"),
      impact:
        display.scopes?.join("；") ??
        scopes
          .map(
            (item) =>
              `已选择范围 · ${item.processNodeIds.length}个工序 · ${item.purposes.map((purpose) => PURPOSES.find((entry) => entry.value === purpose)?.label).join("、")}`,
          )
          .join("；"),
    },
    externalEffects: [label],
    impact: "standard",
    commandId: command.commandId,
    idempotencyKey: command.idempotencyKey,
    request: command,
  };
}

function CompilationChat({
  projectId,
  session,
  onChanged,
}: {
  projectId: string;
  session: SessionResult;
  onChanged(): void;
}) {
  const [feedback, setFeedback] = useState("");
  const afterConfirmation = useRef<(() => void) | undefined>(undefined);
  const scope = useProjectConfirmationScope();
  const button = (label: string, kind: "submit-feedback" | "compile-revision") => (
    <ConfirmButton
      label={label}
      scope={scope}
      requiredPermission={{ kind: "business", capability: "knowledge-modeling.govern" }}
      availability={
        scope && feedback.trim()
          ? { kind: "allowed" }
          : { kind: "blocked", reasons: [{ code: "feedback-required" }] }
      }
      intentRevision={JSON.stringify([
        session.session.sessionId,
        session.session.revision,
        feedback,
      ])}
      createPlan={() => {
        if (!scope) throw new Error("CONTEXT_REQUIRED");
        const command = prepareRuleCompilation(
          projectId,
          kind === "submit-feedback"
            ? {
                kind,
                sessionId: session.session.sessionId,
                expectedRevision: session.session.revision,
                feedback,
              }
            : {
                kind,
                sessionId: session.session.sessionId,
                expectedRevision: session.session.revision,
                userRequest: feedback,
              },
        );
        return compilationPlan(scope, command, label, { target: sessionLabel(session.session) });
      }}
      submit={async ({ request }) => {
        const result = await sendRuleCompilation(projectId, request);
        if (result.kind === "workflow" && result.result.kind === "failed")
          throw result.result.error;
        return result.kind === "commit"
          ? { kind: "reference", resultRef: result.receipt.resultRef }
          : { kind: "command-result", result: { kind: "workflow" } };
      }}
      onSucceeded={() => {
        afterConfirmation.current = () => {
          setFeedback("");
          onChanged();
        };
      }}
      onClosed={() => {
        const complete = afterConfirmation.current;
        afterConfirmation.current = undefined;
        complete?.();
      }}
    />
  );
  return (
    <section className="rule-compilation-chat" aria-label="工程规则编制对话">
      <h3>编制意见</h3>
      <p>{sessionLabel(session.session)}</p>
      <TechnicalDetails items={[{ label: "会话", value: session.session.sessionId }]} />
      <Input.TextArea
        aria-label="编制意见"
        value={feedback}
        onChange={(event) => setFeedback(event.target.value)}
        maxLength={32000}
        autoSize={{ minRows: 4, maxRows: 10 }}
      />
      <Space wrap>
        {button("保存意见", "submit-feedback")}
        {button("按意见编制", "compile-revision")}
      </Space>
    </section>
  );
}

function expressionText(expression: RuleExpressionV1, inputs: Record<string, string> = {}): string {
  if (expression.kind === "input") return inputs[expression.inputId] ?? "输入名称暂不可读";
  if (expression.kind === "literal")
    return `${String(expression.value)}${expression.unit ? ` ${expression.unit}` : ""}`;
  if ("operands" in expression)
    return `(${expression.operands.map((item) => expressionText(item, inputs)).join(expression.kind === "all" ? " 且 " : " 或 ")})`;
  if ("operand" in expression)
    return `${expression.kind === "not" ? "非" : "绝对值"}(${expressionText(expression.operand, inputs)})`;
  if ("left" in expression) {
    const operators = {
      lt: "<",
      lte: "≤",
      eq: "=",
      gte: "≥",
      gt: ">",
      add: "+",
      subtract: "−",
      multiply: "×",
      divide: "÷",
    };
    return `(${expressionText(expression.left, inputs)} ${operators[expression.kind]} ${expressionText(expression.right, inputs)})`;
  }
  if (expression.kind === "in")
    return `${expressionText(expression.value, inputs)} 属于 {${expression.values.join("、")}}`;
  if (expression.kind === "interval")
    return `${expressionText(expression.value, inputs)} ∈ ${expression.includeLower ? "[" : "("}${expression.lower}, ${expression.upper}${expression.includeUpper ? "]" : ")"}${expression.unit ? ` ${expression.unit}` : ""}`;
  return `配置计算方法(${Object.values(expression.arguments)
    .map((value) => expressionText(value, inputs))
    .join("，")})`;
}

function targetText(target: RuleRuntimeTargetV1): string {
  if (target.kind === "monitoring-point") return "测点名称暂不可读";
  if (target.kind === "risk-event") return "风险事件名称暂不可读";
  const node = "工序名称暂不可读";
  return target.kind === "equipment"
    ? `${node} · ${target.equipment}`
    : target.kind === "structural-component"
      ? `${node} · ${target.component}`
      : node;
}

export function RuleMemberBody({
  member,
  labels = {},
}: {
  member: ProjectRuleDraftMemberV1;
  labels?: CompilationLabels;
}) {
  const projectPath = useProjectPath();
  const inputNames = Object.fromEntries(
    member.inputs.map((input) => [input.inputId, input.meaning]),
  );
  return (
    <section>
      <h3>{member.name}</h3>
      <p>
        {PURPOSES.find((purpose) => purpose.value === member.purpose)?.label} ·{" "}
        {scopeNames(member.scopeIds, labels)}
      </p>
      <p>
        工法 {member.applicability.constructionMethod.join("、")} · 地层{" "}
        {member.applicability.stratumCondition.join("、")} · 阶段{" "}
        {member.applicability.engineeringStage.join("、")}
      </p>
      {"scoringRuleReleaseRef" in member ? (
        <p>
          <a
            href={projectPath(
              `/knowledge/rules?${new URLSearchParams({ definitionType: "structured-scoring-rule", release: member.scoringRuleReleaseRef.reference.entityId, releaseVersion: member.scoringRuleReleaseRef.reference.versionId })}`,
            )}
          >
            查看评分正文
          </a>
        </p>
      ) : "scoringCandidateRef" in member ? (
        <p>本批次评分候选</p>
      ) : null}
      <ul>
        {member.inputs.map((input) => (
          <li key={input.inputId}>
            {input.meaning} · {INPUT_TYPE_LABELS[input.dataType] ?? input.dataType}
            {"unit" in input && input.unit ? ` · ${input.unit}` : ""}
            <p>
              对象 {input.target}
              {input.time && ` · 时间 ${input.time}`}
              {input.space && ` · 空间 ${input.space}`}
              {input.aggregation && ` · 聚合 ${input.aggregation}`}
            </p>
            {input.valueDomain && (
              <p>
                取值 {input.valueDomain.min !== undefined && `下限 ${input.valueDomain.min} `}
                {input.valueDomain.max !== undefined && `上限 ${input.valueDomain.max} `}
                {input.valueDomain.values?.join("、")}
              </p>
            )}
            <p>
              允许来源{" "}
              {input.allowedSourceKinds
                .map((kind) => ({ file: "文件", manual: "人工记录", interface: "接口记录" })[kind])
                .join("、")}
              {input.allowModelEstimate && " · 允许模型估计"}
            </p>
            {input.runtimeBinding && (
              <p>
                运行对象{" "}
                {input.runtimeBinding.target.kind === "context-subject"
                  ? "当前运行对象"
                  : targetText(input.runtimeBinding.target.targetRef)}{" "}
                ·{" "}
                {input.runtimeBinding.time.kind === "observed-at"
                  ? "运行观测时点"
                  : input.runtimeBinding.time.kind === "instant"
                    ? input.runtimeBinding.time.at
                    : `${input.runtimeBinding.time.from} 至 ${input.runtimeBinding.time.to}`}{" "}
                ·{" "}
                {input.runtimeBinding.valueSource.kind === "evidence"
                  ? "证据取值"
                  : input.runtimeBinding.valueSource.kind === "monitoring-sample"
                    ? "单次监测"
                    : `监测特征 ${input.runtimeBinding.valueSource.featureType}`}
              </p>
            )}
            <TechnicalDetails
              items={[
                { label: "输入", value: input.inputId },
                ...(input.runtimeBinding
                  ? [{ label: "运行绑定", value: JSON.stringify(input.runtimeBinding) }]
                  : []),
              ]}
            />
          </li>
        ))}
      </ul>
      {"requirement" in member && <p>{member.requirement}</p>}
      {"target" in member && <p>核查对象 {member.target}</p>}
      {member.condition && <p>适用条件 {expressionText(member.condition, inputNames)}</p>}
      {"assertion" in member && member.assertion && (
        <p>
          {member.assertionSemantics === "candidate-validity" ? "候选合法性" : "工程安全条件"}{" "}
          {expressionText(member.assertion, inputNames)}
        </p>
      )}
      {"requiredEvidence" in member && <p>所需证据 {member.requiredEvidence.join("、")}</p>}
      {!!member.exceptionRuleRefs.length && <p>例外规则 {member.exceptionRuleRefs.length}项</p>}
      <p>来源 {sourceNames(member.sourceIds, labels)}</p>
      <TechnicalDetails
        items={[
          { label: "规则", value: `${member.ruleId} / ${member.versionId}` },
          { label: "范围", value: member.scopeIds.join("、") },
          { label: "来源", value: member.sourceIds.join("、") },
          ...(member.condition
            ? [{ label: "适用条件", value: JSON.stringify(member.condition) }]
            : []),
          ...("assertion" in member && member.assertion
            ? [{ label: "断言", value: JSON.stringify(member.assertion) }]
            : []),
          ...("scoringRuleReleaseRef" in member
            ? [
                { label: "评分发布", value: text(member.scoringRuleReleaseRef.reference) },
                { label: "评分成员", value: text(member.scoringRuleMemberRef) },
              ]
            : "scoringCandidateRef" in member
              ? [{ label: "评分候选", value: text(member.scoringCandidateRef) }]
              : []),
          ...(member.exceptionRuleRefs.length
            ? [{ label: "例外规则", value: member.exceptionRuleRefs.map(text).join("；") }]
            : []),
        ]}
      />
    </section>
  );
}

export function CompilationCoverageBody({
  coverage,
  labels = {},
}: {
  coverage: RuleCoverageV1;
  labels?: CompilationLabels;
}) {
  const statusLabels = {
    rule: "已转为规则",
    "manual-check": "人工核查",
    "not-applicable": "不适用",
    "needs-input": "待补充",
    unsupported: "暂不支持",
  };
  return (
    <section>
      <h3>{coverage.clause}</h3>
      <Tag>{statusLabels[coverage.status]}</Tag>
      <p>范围 {scopeNames(coverage.scopeIds, labels)}</p>
      {"ruleRefs" in coverage && <p>关联规则 {coverage.ruleRefs.length}项</p>}
      {"issueIds" in coverage && <p>待解决 {coverage.issueIds.length}项</p>}
      {"reason" in coverage && <p>{coverage.reason}</p>}
      <TechnicalDetails
        items={[
          { label: "范围", value: coverage.scopeIds.join("、") },
          ...("ruleRefs" in coverage
            ? [{ label: "规则", value: coverage.ruleRefs.map(text).join("；") }]
            : []),
          ...("issueIds" in coverage
            ? [{ label: "待解决", value: coverage.issueIds.join("、") }]
            : []),
        ]}
      />
    </section>
  );
}

export function CompilationDiffBody({
  entry,
  labels = {},
}: {
  entry: RuleCompilationDiffV1;
  labels?: CompilationLabels;
}) {
  const version = (side: "before" | "after") => {
    if (entry.kind === "member")
      return entry[side] && <RuleMemberBody member={entry[side]} labels={labels} />;
    if (entry.kind === "clause")
      return (
        entry[side] && (
          <>
            <h4>{entry[side].chapter}</h4>
            <p>{entry[side].requirement}</p>
            <p>
              {entry[side].mandatory ? "强制" : "一般"} · {scopeNames(entry[side].scopeIds, labels)}
            </p>
          </>
        )
      );
    if (entry.kind === "coverage")
      return entry[side] && <CompilationCoverageBody coverage={entry[side]} labels={labels} />;
    if (entry.kind === "scope")
      return (
        entry[side] && (
          <div>
            {scopeNames([entry[side].scopeId], labels)} · 工序名称暂不可读 ·{" "}
            {entry[side].purposes
              .map((purpose) => PURPOSES.find((item) => item.value === purpose)?.label)
              .join("、")}
            <TechnicalDetails
              items={[
                { label: "范围", value: entry[side].scopeId },
                { label: "工序", value: entry[side].processNodeIds.join("、") },
                {
                  label: "空间",
                  value: entry[side].spatialScopeRefs.map((ref) => text(ref.reference)).join("；"),
                },
              ]}
            />
          </div>
        )
      );
    const source = entry[side];
    return (
      source && (
        <div>
          {source.kind === "user-supplement"
            ? "补充说明"
            : (labels.files?.[text(source.originalRef.reference)] ?? "资料名称暂不可读")}{" "}
          · {source.kind === "user-supplement" ? source.content : "文件来源"}
          <TechnicalDetails
            items={[
              { label: "来源", value: source.sourceId },
              ...(source.kind === "user-supplement"
                ? []
                : [
                    { label: "原件", value: text(source.originalRef.reference) },
                    { label: "解析", value: text(source.parseResultRef.reference) },
                  ]),
            ]}
          />
        </div>
      )
    );
  };
  return (
    <section>
      <h3>
        {
          { member: "规则", clause: "条款", source: "来源", scope: "范围", coverage: "覆盖" }[
            entry.kind
          ]
        }{" "}
        · {{ added: "新增", removed: "移除", changed: "修改" }[entry.change]}
      </h3>
      <TechnicalDetails items={[{ label: "差异对象", value: entry.key }]} />
      {entry.before && (
        <div aria-label="修改前">
          <h4>修改前</h4>
          {version("before")}
        </div>
      )}
      {entry.after && (
        <div aria-label="修改后">
          <h4>修改后</h4>
          {version("after")}
        </div>
      )}
      {entry.reason && <p>{entry.reason}</p>}
    </section>
  );
}

export default function ProjectRuleCompilationPage() {
  const { selector } = useEngineering();
  const projectId = selector.projectId;
  return projectId ? (
    <CompilationWorkspace key={projectId} projectId={projectId} />
  ) : (
    <p>请先选择工程。</p>
  );
}

function CompilationWorkspace({ projectId }: { projectId: string }) {
  const afterConfirmation = useRef<(() => void) | undefined>(undefined);
  const closeConfirmation = () => {
    const complete = afterConfirmation.current;
    afterConfirmation.current = undefined;
    complete?.();
  };
  const [params, setParams] = useSearchParams();
  const projectPath = useProjectPath();
  const tasks = useAgentTask();
  const confirmationScope = useProjectConfirmationScope();
  const [tick, setTick] = useState(0);
  const [prepareMode, setPrepareMode] = useState<"new" | "revision">();
  const [scopeIds, setScopeIds] = useState<string[]>([]);
  const [selectedSpatialScopes, setSelectedSpatialScopes] = useState<SpatialScopeRefV1[]>([]);
  const [nodeIds, setNodeIds] = useState<string[]>([]);
  const [purposes, setPurposes] = useState<ProjectRuleScopeV1["purposes"]>([
    "identification-constraint",
    "manual-check",
  ]);
  const [referenceIds, setReferenceIds] = useState<string[]>([]);
  const [supplement, setSupplement] = useState("");
  const [reason, setReason] = useState("");
  const [showConfirm, setShowConfirm] = useState(false);
  const [publishArtifacts, setPublishArtifacts] = useState<string[]>([]);
  const sessionId = params.get("session") ?? undefined;
  const draft = params.get("draft"),
    draftVersion = params.get("draftVersion");
  const section = (params.get("section") ?? "members") as Section;
  const cursor = params.get("cursor") ?? undefined;
  const listCursor = params.get("listCursor") ?? undefined;
  const sourceId = params.get("source") ?? undefined;
  const update = (values: Record<string, string | undefined>) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      for (const [key, value] of Object.entries(values)) {
        if (value === undefined) next.delete(key);
        else next.set(key, value);
      }
      return next;
    });
  const refresh = useCallback(() => setTick((value) => value + 1), []);
  const list = useSystemRead(
    (signal) =>
      readRuleCompilation(
        projectId,
        { kind: "list", limit: 50, ...(listCursor ? { cursor: listCursor } : {}) },
        signal,
      ),
    [projectId, listCursor, tick],
  );
  const sessionRead = useSystemRead(
    (signal) =>
      sessionId
        ? readRuleCompilation(projectId, { kind: "read-session", sessionId }, signal)
        : Promise.resolve(undefined),
    [projectId, sessionId, tick],
  );
  const session =
    sessionRead.state.kind === "ready" &&
    sessionRead.state.value?.kind === "session" &&
    sessionRead.state.value.session.sessionId === sessionId
      ? sessionRead.state.value
      : undefined;
  const revision = session?.latestRevision;
  const draftRef = useMemo(
    () =>
      draft && draftVersion ? { entityId: draft, versionId: draftVersion } : revision?.reference,
    [draft, draftVersion, revision?.reference.entityId, revision?.reference.versionId],
  );
  const target = draftRef && sessionId ? { sessionId, draftRef } : undefined;
  const header = useSystemRead(
    (signal) =>
      target
        ? readRuleCompilation(
            projectId,
            { kind: "read-draft", ...target, section: "header", limit: 50 },
            signal,
          )
        : Promise.resolve(undefined),
    [projectId, sessionId, draftRef?.entityId, draftRef?.versionId, tick],
  );
  const query = (): RuleCompilationQueryV1 | undefined => {
    const page = { limit: 50, ...(cursor ? { cursor } : {}) };
    if (section === "impacts")
      return { kind: "read-impact", pendingOnly: params.get("resolved") !== "true", ...page };
    if (!target) return undefined;
    if (section === "coverage") return { kind: "read-coverage", ...target, ...page };
    if (section === "diff") return { kind: "read-diff", ...target, ...page };
    return {
      kind: "read-draft",
      ...target,
      section: [
        "members",
        "clauses",
        "sources",
        "issues",
        "scopes",
        "configuration",
        "findings",
        "changes",
      ].includes(section)
        ? (section as Exclude<Section, "diff" | "coverage" | "impacts">)
        : "members",
      ...page,
    };
  };
  const body = useSystemRead(
    (signal) => {
      const value = query();
      return value ? readRuleCompilation(projectId, value, signal) : Promise.resolve(undefined);
    },
    [
      projectId,
      sessionId,
      draftRef?.entityId,
      draftRef?.versionId,
      section,
      cursor,
      params.get("resolved"),
      tick,
    ],
  );
  const sourceLabelsRead = useSystemRead(
    (signal) =>
      target && section !== "sources"
        ? readRuleCompilation(
            projectId,
            { kind: "read-draft", ...target, section: "sources", limit: 50 },
            signal,
          )
        : Promise.resolve(undefined),
    [projectId, sessionId, draftRef?.entityId, draftRef?.versionId, section === "sources", tick],
  );
  const headerData =
    header.state.kind === "ready" &&
    header.state.value?.kind === "draft" &&
    header.state.value.data.section === "header" &&
    draftRef &&
    text(header.state.value.draftRef) === text(draftRef)
      ? header.state.value.data
      : undefined;
  const scopeLabelsRead = useSystemRead(
    async (signal) => {
      if (!target || !headerData) return undefined;
      const [scopes, spaces] = await Promise.all([
        readRuleCompilation(
          projectId,
          { kind: "read-draft", ...target, section: "scopes", limit: 50 },
          signal,
        ),
        listEngineeringWorkspaceSpatialRevisions(projectId, headerData.projectRevisionRef, signal),
      ]);
      const names = Object.fromEntries(
        spaces.items.map((space) => [space.spatialScopeRef.reference.entityId, space.name]),
      );
      return {
        draftRef: target.draftRef,
        scopes:
          scopes.kind === "draft" && scopes.data.section === "scopes"
            ? Object.fromEntries(
                scopes.data.items.map((scope) => [
                  scope.scopeId,
                  scope.spatialScopeRefs
                    .map((ref) => names[ref.reference.entityId] ?? "范围名称暂不可读")
                    .join("、"),
                ]),
              )
            : {},
      };
    },
    [
      projectId,
      sessionId,
      draftRef?.entityId,
      draftRef?.versionId,
      headerData?.projectRevisionRef.reference.entityId,
      headerData?.projectRevisionRef.reference.versionId,
      tick,
    ],
  );
  const sourcePage = section === "sources" ? body.state : sourceLabelsRead.state;
  const sourceData =
    sourcePage.kind === "ready" &&
    sourcePage.value?.kind === "draft" &&
    sourcePage.value.data.section === "sources" &&
    draftRef &&
    text(sourcePage.value.draftRef) === text(draftRef)
      ? sourcePage.value.data
      : undefined;
  const labels: CompilationLabels = {
    scopes:
      scopeLabelsRead.state.kind === "ready" &&
      scopeLabelsRead.state.value &&
      draftRef &&
      text(scopeLabelsRead.state.value.draftRef) === text(draftRef)
        ? scopeLabelsRead.state.value.scopes
        : {},
    sources: Object.fromEntries(
      sourceData?.items.map((source) => [
        source.sourceId,
        source.kind === "user-supplement"
          ? "补充说明"
          : (sourceData.sourceLabels.find((label) => label.sourceId === source.sourceId)
              ?.fileName ?? "资料名称暂不可读"),
      ]) ?? [],
    ),
    files: Object.fromEntries(
      sourceData?.items.flatMap((source) =>
        source.kind === "user-supplement"
          ? []
          : [
              [
                text(source.originalRef.reference),
                sourceData.sourceLabels.find((label) => label.sourceId === source.sourceId)
                  ?.fileName ?? "资料名称暂不可读",
              ],
            ],
      ) ?? [],
    ),
  };
  const source = useSystemRead(
    (signal) =>
      target && sourceId
        ? readRuleCompilation(
            projectId,
            {
              kind: "read-source",
              ...target,
              sourceId,
              limit: 50,
              ...(params.get("sourceCursor") ? { cursor: params.get("sourceCursor")! } : {}),
              ...(params.get("table")
                ? {
                    tableId: params.get("table")!,
                    rowOffset: Math.max(0, Number(params.get("row") ?? 0)),
                  }
                : {}),
            },
            signal,
          )
        : Promise.resolve(undefined),
    [
      projectId,
      sessionId,
      draftRef?.entityId,
      draftRef?.versionId,
      sourceId,
      params.get("sourceCursor"),
      params.get("table"),
      params.get("row"),
      tick,
    ],
  );
  const preparation = useSystemRead(
    async (signal) => {
      if (!prepareMode) return undefined;
      const [context, releaseSet, references] = await Promise.all([
        readEngineeringWorkspaceContext(projectId, {}, signal),
        readCurrentReleaseSet(projectId, signal),
        readMaterialCatalog(
          {
            category: "reference",
            limit: 50,
            ...(params.get("referenceCursor") ? { cursor: params.get("referenceCursor")! } : {}),
          },
          signal,
        ),
      ]);
      const processRef = releaseSet.find(
        (member) => member.definitionType === "process-model",
      )?.releaseRef;
      const [scopes, process] = await Promise.all([
        context.project
          ? listEngineeringWorkspaceSpatialRevisions(
              projectId,
              context.project.projectRevisionRef,
              signal,
              { ...(params.get("scopeCursor") ? { cursor: params.get("scopeCursor")! } : {}) },
            )
          : Promise.resolve(undefined),
        processRef
          ? readKnowledgeRelease(projectId, processRef, signal)
          : Promise.resolve(undefined),
      ]);
      return { context, scopes, process, references };
    },
    [projectId, prepareMode, params.get("referenceCursor"), params.get("scopeCursor")],
  );
  const scopePage = useSystemRead(
    (signal) =>
      showConfirm && target
        ? readRuleCompilation(
            projectId,
            {
              kind: "read-draft",
              ...target,
              section: "scopes",
              limit: 50,
              ...(params.get("publishCursor") ? { cursor: params.get("publishCursor")! } : {}),
            },
            signal,
          )
        : Promise.resolve(undefined),
    [
      projectId,
      showConfirm,
      sessionId,
      draftRef?.entityId,
      draftRef?.versionId,
      params.get("publishCursor"),
    ],
  );
  const [selectedScopeValues, setSelectedScopeValues] = useState<readonly ProjectRuleScopeV1[]>([]);
  const publishScopes = selectedScopeValues.map((scope) => scope.scopeId);
  const chat = useMemo(
    () =>
      session ? (
        <CompilationChat
          key={session.session.sessionId}
          projectId={projectId}
          session={session}
          onChanged={refresh}
        />
      ) : undefined,
    [projectId, session, refresh],
  );
  const setPanel = tasks.setCompilationPanel;
  useEffect(() => {
    setPanel(chat && sessionId ? { key: `${projectId}/${sessionId}`, content: chat } : undefined);
    return () => setPanel(undefined);
  }, [setPanel, projectId, sessionId, chat]);
  const openTask = tasks.openTask;
  useEffect(() => {
    if (session?.agentTaskRef) openTask(session.agentTaskRef);
  }, [
    openTask,
    session?.agentTaskRef?.reference.entityId,
    session?.agentTaskRef?.reference.versionId,
  ]);
  const taskStatus =
    session?.agentTaskRef &&
    tasks.detail &&
    text(session.agentTaskRef.reference) === text(tasks.detail.summary.agentTaskRef.reference)
      ? tasks.detail.summary.status
      : undefined;
  const lastCompletedTask = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (taskStatus !== "completed" && taskStatus !== "failed" && taskStatus !== "cancelled") return;
    const key = `${sessionId}/${tasks.detail?.summary.agentTaskRef.reference.entityId}/${tasks.detail?.summary.agentTaskRef.reference.versionId}/${taskStatus}`;
    if (key === lastCompletedTask.current) return;
    lastCompletedTask.current = key;
    refresh();
  }, [
    taskStatus,
    sessionId,
    tasks.detail?.summary.agentTaskRef.reference.entityId,
    tasks.detail?.summary.agentTaskRef.reference.versionId,
    refresh,
  ]);
  const plan = (
    command: RuleCompilationCommandV1,
    label: string,
    display: { target?: string; scopes?: readonly string[] } = {},
  ): CommandConfirmationPlanV1<RuleCompilationCommandV1> => {
    if (!confirmationScope) throw new Error("CONTEXT_REQUIRED");
    return compilationPlan(confirmationScope, command, label, {
      ...(session ? { target: sessionLabel(session.session) } : {}),
      ...(command.action.kind === "confirm-and-publish"
        ? {
            scopes: command.action.availableScopes.map(
              (scope) =>
                `${scopeNames([scope.scopeId], labels)} · ${scope.purposes.map((purpose) => PURPOSES.find((item) => item.value === purpose)?.label).join("、")}`,
            ),
          }
        : {}),
      ...display,
    });
  };
  const send = async ({ request }: CommandConfirmationPlanV1<RuleCompilationCommandV1>) => {
    const result = await sendRuleCompilation(projectId, request);
    if (result.kind === "workflow" && result.result.kind === "failed") throw result.result.error;
    if (result.kind === "commit") {
      if (request.action.kind === "prepare-session" && "reference" in result.receipt.resultRef)
        update({
          session: result.receipt.resultRef.reference.entityId,
          draft: undefined,
          draftVersion: undefined,
          cursor: undefined,
        });
      return { kind: "reference" as const, resultRef: result.receipt.resultRef };
    }
    return { kind: "command-result" as const, result: { kind: "workflow" } };
  };
  const nextCursor =
    body.state.kind === "ready" && body.state.value
      ? body.state.value.kind === "draft"
        ? "nextCursor" in body.state.value.data
          ? body.state.value.data.nextCursor
          : undefined
        : "nextCursor" in body.state.value
          ? body.state.value.nextCursor
          : undefined
      : undefined;
  return (
    <div className="rule-compilation page">
      <header className="page-header">
        <h1>工程规则</h1>
        <Space wrap>
          <a href={projectPath("/knowledge/rules")}>评分规则</a>
          <a href="/materials">公共资料</a>
          <Button onClick={refresh}>刷新</Button>
          <Button
            disabled={list.state.kind !== "ready"}
            onClick={() => {
              setScopeIds([]);
              setSelectedSpatialScopes([]);
              setNodeIds([]);
              setReferenceIds([]);
              setSupplement("");
              setReason("");
              setPrepareMode("new");
            }}
          >
            新建编制
          </Button>
          {session && <Button onClick={() => setPrepareMode("revision")}>修订来源</Button>}
        </Space>
      </header>
      {list.state.kind === "unavailable" && (
        <section role="status">
          <h2>工程规则编制尚未启用</h2>
          <p>请由运维核对本工程运行绑定、模型和独立编制策略，再准备已发布工序与评估配置。</p>
          <a href={projectPath("/projects/documents")}>返回工程资料</a>
        </section>
      )}
      <div className="rule-compilation-layout">
        <aside>
          <SystemReadView title="编制会话" state={list.state} onRetry={list.reload}>
            {(value) =>
              value.kind === "sessions" && (
                <>
                  <ul>
                    {value.items.map((item) => (
                      <li key={item.sessionId}>
                        <Button
                          type={item.sessionId === sessionId ? "primary" : "text"}
                          onClick={() =>
                            update({
                              session: item.sessionId,
                              draft: undefined,
                              draftVersion: undefined,
                              cursor: undefined,
                              source: undefined,
                            })
                          }
                        >
                          {sessionLabel(item)}
                        </Button>
                      </li>
                    ))}
                  </ul>
                  {!value.items.length && <Empty description="暂无编制会话" />}
                  <Button disabled={!listCursor} onClick={() => update({ listCursor: undefined })}>
                    回到开头
                  </Button>
                  <Button
                    disabled={!value.nextCursor}
                    onClick={() => update({ listCursor: value.nextCursor })}
                  >
                    下一批会话
                  </Button>
                </>
              )
            }
          </SystemReadView>
        </aside>
        <main>
          <SystemReadView title="编制会话" state={sessionRead.state} onRetry={sessionRead.reload}>
            {() =>
              !session ? (
                <p>选择会话或新建编制。</p>
              ) : (
                <>
                  <p>
                    {sessionLabel(session.session)}
                    {revision && (
                      <Tag>{revision.status === "ready" ? "草稿可审阅" : "编制失败"}</Tag>
                    )}
                  </p>
                  {draftRef && (
                    <p>
                      正在查看草稿
                      {revision && text(draftRef) !== text(revision.reference) && " · 历史修订"}
                    </p>
                  )}
                  <TechnicalDetails
                    items={[
                      { label: "会话", value: session.session.sessionId },
                      {
                        label: "冻结清单",
                        value: text(session.session.inputManifestRef.reference),
                      },
                      ...(draftRef ? [{ label: "草稿", value: text(draftRef) }] : []),
                    ]}
                  />
                  {revision && (
                    <Space>
                      <Button
                        onClick={() =>
                          update({
                            draft: revision.reference.entityId,
                            draftVersion: revision.reference.versionId,
                            cursor: undefined,
                          })
                        }
                      >
                        查看最近草稿
                      </Button>
                      <Button
                        disabled={
                          revision.status !== "ready" ||
                          !draftRef ||
                          text(draftRef) !== text(revision.reference)
                        }
                        onClick={() => {
                          setSelectedScopeValues([]);
                          setPublishArtifacts([text(revision.draftArtifactRef.reference)]);
                          update({ publishCursor: undefined });
                          setShowConfirm(true);
                        }}
                      >
                        确认发布
                      </Button>
                    </Space>
                  )}
                  {session.workflowRunRef && (
                    <a
                      href={projectPath(
                        `/agent?run=${encodeURIComponent(session.workflowRunRef.reference.entityId)}`,
                      )}
                    >
                      查看编制任务
                    </a>
                  )}
                </>
              )
            }
          </SystemReadView>
          <Tabs
            activeKey={section}
            onChange={(value) => update({ section: value, cursor: undefined })}
            items={[
              ["members", "规则正文"],
              ["clauses", "条款"],
              ["sources", "来源"],
              ["coverage", "覆盖"],
              ["diff", "差异"],
              ["issues", "待解决"],
              ["findings", "校验"],
              ["scopes", "发布范围"],
              ["configuration", "配置"],
              ["impacts", "来源影响"],
            ].map(([key, label]) => ({ key: key!, label }))}
          />
          {section === "impacts" && (
            <Checkbox
              checked={params.get("resolved") === "true"}
              onChange={(event) =>
                update({ resolved: event.target.checked ? "true" : undefined, cursor: undefined })
              }
            >
              包含已解决
            </Checkbox>
          )}
          <SystemReadView title="工程规则正文" state={body.state} onRetry={body.reload}>
            {(value) =>
              !value ? (
                <p>尚无草稿。</p>
              ) : value.kind === "draft" ? (
                value.data.section === "members" ? (
                  value.data.items.map((member) => (
                    <RuleMemberBody key={member.ruleId} member={member} labels={labels} />
                  ))
                ) : value.data.section === "clauses" ? (
                  value.data.items.map((clause) => (
                    <section key={clause.clauseId}>
                      <h3>{clause.chapter}</h3>
                      <p>{clause.requirement}</p>
                      <Tag>{clause.mandatory ? "强制" : "一般"}</Tag>
                      <Button
                        onClick={() => update({ source: clause.sourceId, sourceCursor: undefined })}
                      >
                        查看来源
                      </Button>
                    </section>
                  ))
                ) : value.data.section === "sources" ? (
                  value.data.items.map((item) => (
                    <section key={item.sourceId}>
                      <Button
                        onClick={() =>
                          update({
                            source: item.sourceId,
                            sourceCursor: undefined,
                            table: undefined,
                            row: undefined,
                          })
                        }
                      >
                        {sourceNames([item.sourceId], labels)}
                      </Button>
                      {item.kind === "user-supplement"
                        ? "补充说明"
                        : {
                            "project-fact": "工程资料",
                            "adopted-standard": "已采用规范",
                            reference: "参考资料",
                          }[item.kind]}
                      <TechnicalDetails
                        items={[
                          { label: "来源", value: item.sourceId },
                          ...(item.kind === "user-supplement"
                            ? []
                            : [
                                { label: "原件", value: text(item.originalRef.reference) },
                                { label: "解析", value: text(item.parseResultRef.reference) },
                              ]),
                        ]}
                      />
                    </section>
                  ))
                ) : value.data.section === "issues" ? (
                  value.data.items.map((issue) => (
                    <p key={issue.issueId}>
                      {issue.description} · {issue.status}
                    </p>
                  ))
                ) : value.data.section === "scopes" ? (
                  value.data.items.map((scope) => (
                    <section key={scope.scopeId}>
                      {scopeNames([scope.scopeId], labels)} · 工序名称暂不可读 ·{" "}
                      {scope.purposes
                        .map((purpose) => PURPOSES.find((item) => item.value === purpose)?.label)
                        .join("、")}
                      <TechnicalDetails
                        items={[
                          { label: "范围", value: scope.scopeId },
                          { label: "工序", value: scope.processNodeIds.join("、") },
                          {
                            label: "空间",
                            value: scope.spatialScopeRefs
                              .map((ref) => text(ref.reference))
                              .join("；"),
                          },
                        ]}
                      />
                    </section>
                  ))
                ) : value.data.section === "findings" ? (
                  value.data.items.map((finding, index) => (
                    <p key={index}>
                      {finding.code} · {scopeNames(finding.scopeIds, labels)}
                    </p>
                  ))
                ) : value.data.section === "configuration" ? (
                  value.data.items.map((ref) => (
                    <section key={text(ref.reference)}>
                      配置版本
                      <TechnicalDetails items={[{ label: "发布", value: text(ref.reference) }]} />
                    </section>
                  ))
                ) : value.data.section === "changes" ? (
                  value.data.items.map((change) => (
                    <section key={change.clauseId}>
                      {change.reason}
                      <TechnicalDetails items={[{ label: "条款", value: change.clauseId }]} />
                    </section>
                  ))
                ) : null
              ) : value.kind === "coverage" ? (
                value.items.map((item) => (
                  <div key={item.coverageId}>
                    <CompilationCoverageBody coverage={item} labels={labels} />
                    <Button
                      onClick={() => update({ source: item.sourceId, sourceCursor: undefined })}
                    >
                      来源
                    </Button>
                  </div>
                ))
              ) : value.kind === "diff" ? (
                value.items.map((item) => (
                  <CompilationDiffBody
                    key={`${item.kind}/${item.key}`}
                    entry={item}
                    labels={labels}
                  />
                ))
              ) : value.kind === "impacts" ? (
                value.items.map((item) => (
                  <section key={item.reference.entityId}>
                    <Tag>
                      {
                        { notice: "提示", "new-preparation": "待准备", "in-flight": "在途阻断" }[
                          item.severity
                        ]
                      }
                    </Tag>
                    {scopeNames([item.scopeId], labels)} · {item.reason} · 关联规则
                    {item.ruleIds.length}项{item.resolutionReleaseRef && <span>已解决</span>}
                    <TechnicalDetails
                      items={[
                        { label: "影响", value: text(item.reference) },
                        { label: "范围", value: item.scopeId },
                        { label: "规则", value: item.ruleIds.join("、") },
                        ...(item.resolutionReleaseRef
                          ? [
                              {
                                label: "解决发布",
                                value: text(item.resolutionReleaseRef.reference),
                              },
                            ]
                          : []),
                      ]}
                    />
                  </section>
                ))
              ) : null
            }
          </SystemReadView>
          <Space>
            <Button disabled={!cursor} onClick={() => update({ cursor: undefined })}>
              回到开头
            </Button>
            <Button disabled={!nextCursor} onClick={() => update({ cursor: nextCursor })}>
              下一页
            </Button>
          </Space>
        </main>
      </div>
      <Modal
        title="来源正文"
        open={!!sourceId}
        footer={null}
        width={960}
        onCancel={() =>
          update({ source: undefined, sourceCursor: undefined, table: undefined, row: undefined })
        }
      >
        <SystemReadView title="来源正文" state={source.state} onRetry={source.reload}>
          {(value) =>
            value?.kind === "source" && (
              <>
                {value.content && <p>{value.content}</p>}
                <SourceDocumentContent
                  blocks={value.blocks}
                  onMoreTable={(table, row) =>
                    update({ table, row: String(row), sourceCursor: undefined })
                  }
                />
                <Button
                  disabled={!params.get("sourceCursor")}
                  onClick={() => update({ sourceCursor: undefined })}
                >
                  回到开头
                </Button>
                <Button
                  disabled={!value.nextCursor}
                  onClick={() => update({ sourceCursor: value.nextCursor })}
                >
                  下一页来源
                </Button>
              </>
            )
          }
        </SystemReadView>
      </Modal>
      <Modal
        title={prepareMode === "revision" ? "修订编制来源" : "新建编制会话"}
        className="rule-compilation-form"
        width={720}
        open={!!prepareMode}
        footer={null}
        onCancel={() => setPrepareMode(undefined)}
      >
        <SystemReadView title="编制范围" state={preparation.state} onRetry={preparation.reload}>
          {(value) =>
            value && (
              <>
                {!value.context.project && <p role="status">请先登记工程业务信息。</p>}
                {!value.process && (
                  <p role="status">
                    尚无已发布工序模型，请先完成工序模型治理。
                    <a href={projectPath("/knowledge/process-model")}>查看工序模型</a>
                  </p>
                )}
                <label>
                  空间范围
                  <Select
                    mode="multiple"
                    value={scopeIds}
                    onChange={(ids: string[]) => {
                      setScopeIds(ids);
                      setSelectedSpatialScopes((current) => [
                        ...current.filter((ref) => ids.includes(ref.reference.entityId)),
                        ...(value.scopes?.items ?? [])
                          .filter(
                            (scope) =>
                              ids.includes(scope.spatialScopeRef.reference.entityId) &&
                              !current.some(
                                (ref) =>
                                  ref.reference.entityId ===
                                  scope.spatialScopeRef.reference.entityId,
                              ),
                          )
                          .map((scope) => scope.spatialScopeRef),
                      ]);
                    }}
                    aria-label="空间范围"
                    options={
                      value.scopes?.items
                        .filter((scope) => scope.status === "active")
                        .map((scope) => ({
                          value: scope.spatialScopeRef.reference.entityId,
                          label: scope.name,
                        })) ?? []
                    }
                  />
                </label>
                <Space>
                  <Button
                    disabled={!params.get("scopeCursor")}
                    onClick={() => update({ scopeCursor: undefined })}
                  >
                    范围开头
                  </Button>
                  <Button
                    disabled={!value.scopes?.nextCursor}
                    onClick={() => update({ scopeCursor: value.scopes?.nextCursor })}
                  >
                    下一批范围
                  </Button>
                </Space>
                <label>
                  工序
                  <Select
                    mode="multiple"
                    value={nodeIds}
                    aria-label="工序"
                    onChange={setNodeIds}
                    options={
                      value.process?.body.definitionType === "process-model"
                        ? value.process.body.nodes.map((node) => ({
                            value: node.nodeId,
                            label: node.processKind,
                          }))
                        : []
                    }
                  />
                </label>
                <label>
                  规则用途
                  <Select
                    mode="multiple"
                    value={purposes}
                    aria-label="规则用途"
                    onChange={setPurposes}
                    options={[...PURPOSES]}
                  />
                </label>
                <label>
                  参考资料
                  <Select
                    mode="multiple"
                    value={referenceIds}
                    aria-label="参考资料"
                    onChange={setReferenceIds}
                    options={value.references.items.map((item) => ({
                      value: item.item.materialId,
                      label: item.metadata.name,
                    }))}
                  />
                </label>
                {value.references.items.length === 0 && value.references.nextCursor && (
                  <p role="status">本页无匹配资料</p>
                )}
                <Button
                  disabled={!value.references.nextCursor}
                  onClick={() => update({ referenceCursor: value.references.nextCursor })}
                >
                  下一批参考
                </Button>
                <label>
                  补充说明
                  <Input.TextArea
                    aria-label="补充说明"
                    value={supplement}
                    onChange={(event) => setSupplement(event.target.value)}
                    maxLength={16000}
                  />
                </label>
                {prepareMode === "revision" && (
                  <label>
                    来源修订理由
                    <Input.TextArea
                      aria-label="来源修订理由"
                      value={reason}
                      onChange={(event) => setReason(event.target.value)}
                    />
                  </label>
                )}
                <ConfirmButton
                  label="确认来源选择"
                  scope={confirmationScope}
                  requiredPermission={{ kind: "business", capability: "knowledge-modeling.govern" }}
                  availability={
                    confirmationScope &&
                    scopeIds.length &&
                    nodeIds.length &&
                    purposes.length &&
                    (prepareMode === "new" || (session && reason.trim()))
                      ? { kind: "allowed" }
                      : { kind: "blocked", reasons: [{ code: "selection-required" }] }
                  }
                  intentRevision={JSON.stringify([
                    prepareMode,
                    sessionId,
                    session?.session.revision,
                    selectedSpatialScopes,
                    nodeIds,
                    purposes,
                    referenceIds,
                    supplement,
                    reason,
                  ])}
                  createPlan={() => {
                    const scopes = selectedSpatialScopes.map((spatialScopeRef) => ({
                      scopeId: spatialScopeRef.reference.entityId,
                      processNodeIds: nodeIds,
                      spatialScopeRefs: [spatialScopeRef],
                      purposes,
                    }));
                    if (
                      scopes.length !== scopeIds.length ||
                      (prepareMode === "revision" && !session)
                    )
                      throw new Error("SELECTION_REQUIRED");
                    const selection = RuleCompilationSelectionV1Schema.parse({
                      scopes,
                      selectedReferenceMaterialIds: referenceIds,
                      ...(supplement.trim()
                        ? {
                            userSupplements: [
                              { sourceId: `user-${crypto.randomUUID()}`, content: supplement },
                            ],
                          }
                        : {}),
                    });
                    return plan(
                      prepareRuleCompilation(
                        projectId,
                        prepareMode === "revision" && session
                          ? {
                              kind: "prepare-source-revision",
                              sessionId: session.session.sessionId,
                              expectedRevision: session.session.revision,
                              reason,
                              selection,
                            }
                          : { kind: "prepare-session", selection },
                      ),
                      "准备编制来源",
                      {
                        target:
                          prepareMode === "new"
                            ? "新建编制会话"
                            : session
                              ? sessionLabel(session.session)
                              : "编制会话",
                        scopes: selectedSpatialScopes.map(
                          (ref) =>
                            `${value.scopes?.items.find((item) => item.spatialScopeRef.reference.entityId === ref.reference.entityId)?.name ?? "范围名称暂不可读"} · ${nodeIds.map((id) => (value.process?.body.definitionType === "process-model" ? (value.process.body.nodes.find((node) => node.nodeId === id)?.processKind ?? "工序名称暂不可读") : "工序名称暂不可读")).join("、")} · ${purposes.map((purpose) => PURPOSES.find((item) => item.value === purpose)?.label).join("、")}`,
                        ),
                      },
                    );
                  }}
                  submit={send}
                  onSucceeded={() => {
                    afterConfirmation.current = () => {
                      setPrepareMode(undefined);
                      refresh();
                    };
                  }}
                  onClosed={closeConfirmation}
                />
              </>
            )
          }
        </SystemReadView>
      </Modal>
      <Modal
        title="确认发布工程规则"
        open={showConfirm}
        footer={null}
        onCancel={() => setShowConfirm(false)}
      >
        <SystemReadView title="发布范围" state={scopePage.state} onRetry={scopePage.reload}>
          {(value) =>
            value?.kind === "draft" &&
            value.data.section === "scopes" && (
              <>
                <Checkbox.Group
                  value={publishScopes}
                  onChange={(ids) => {
                    const page = value.data.section === "scopes" ? value.data.items : [];
                    setSelectedScopeValues((current) =>
                      compilationScopeSelection(current, page, ids.map(String)),
                    );
                  }}
                  options={value.data.items.map((scope) => ({
                    value: scope.scopeId,
                    label: `${scopeNames([scope.scopeId], labels)} · 工序名称暂不可读`,
                  }))}
                />
                <Button
                  disabled={!value.data.nextCursor}
                  onClick={() =>
                    update({
                      publishCursor:
                        value.data.section === "scopes" ? value.data.nextCursor : undefined,
                    })
                  }
                >
                  下一批范围
                </Button>
              </>
            )
          }
        </SystemReadView>
        {revision && (
          <Checkbox.Group
            value={publishArtifacts}
            onChange={(ids) => setPublishArtifacts(ids.map(String))}
            options={[
              { value: text(revision.draftArtifactRef.reference), label: "工程规则正文" },
              ...(revision.scoringCandidateArtifacts ?? []).map((candidate, index) => ({
                value: text(candidate.artifactRef.reference),
                label: `本批次评分候选 ${index + 1}`,
              })),
            ]}
          />
        )}
        <ConfirmButton
          label="确认发布"
          scope={confirmationScope}
          requiredPermission={{ kind: "business", capability: "knowledge-modeling.govern" }}
          availability={
            confirmationScope &&
            session &&
            revision?.status === "ready" &&
            draftRef &&
            text(draftRef) === text(revision.reference) &&
            session.session.currentDraftRef &&
            text(session.session.currentDraftRef) === text(revision.reference) &&
            header.state.kind === "ready" &&
            header.state.value?.kind === "draft" &&
            publishScopes.length &&
            publishArtifacts.includes(text(revision.draftArtifactRef.reference))
              ? { kind: "allowed" }
              : { kind: "blocked", reasons: [{ code: "publication-selection-required" }] }
          }
          intentRevision={JSON.stringify([
            session?.session.revision,
            draftRef,
            publishScopes,
            publishArtifacts,
          ])}
          createPlan={() => {
            if (!session || header.state.kind !== "ready" || header.state.value?.kind !== "draft")
              throw new Error("DRAFT_REQUIRED");
            return plan(
              prepareRuleCompilation(
                projectId,
                compilationConfirmAction(
                  session,
                  header.state.value,
                  publishScopes,
                  selectedScopeValues,
                  publishArtifacts,
                ),
              ),
              "发布选中范围与规则",
            );
          }}
          submit={send}
          onSucceeded={() => {
            afterConfirmation.current = () => {
              setShowConfirm(false);
              refresh();
            };
          }}
          onClosed={closeConfirmation}
        />
      </Modal>
    </div>
  );
}
