import { useKnowledgeAction } from "./knowledgeShared";
import { pages } from "../app/pageAddressTable.js";
import { randomId } from "../shared/randomId.js";
import { Dialog, useAssistantSelection, workTaskPath } from "../agent/AssistantDialog";
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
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
  type RuleClauseV1,
} from "@riskflow/contracts/project-rules";
import type { EvidenceReferenceV2, VersionReference } from "@riskflow/contracts/common";
import type { ProcessModelReleaseRefV1 } from "@riskflow/contracts/ports";
import { useEngineering, useProjectPath } from "../api/engineering";
import { readUnitBindings } from "../api/unitMaintenance";
import {
  currentSpatialRevisionByScope,
  readEngineeringWorkspaceContext,
  listEngineeringWorkspaceSpatialRevisions,
  spatialRevisionSelectionLabel,
  type SpatialBusinessRevisionView,
} from "../api/engineeringWorkspace";
import { useWorkspaceDirectory, WorkspacePageMore } from "./project/ProjectMembershipForm";
import { readCurrentReleaseSet, readKnowledgeRelease } from "../api/operations";
import type { GovernanceReleaseView } from "../api/operations";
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
import { ProjectNavigationGroups } from "./project/ProjectNavigationGroups";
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
const frozenScopeLabel = (scope: ProjectRuleScopeV1, labels: CompilationLabels) =>
  labels.scopes?.[scope.scopeId] ??
  `${scope.spatialScopeRefs.map((ref) => text(ref.reference)).join("、")} · ${scope.processNodeIds.join("、")}`;
export const frozenProcessNodeLabel = (
  nodeId: string,
  processModelReleaseRef: ProcessModelReleaseRefV1 | undefined,
  release: Pick<GovernanceReleaseView, "releaseRef" | "definitionType" | "body"> | undefined,
) => {
  if (
    processModelReleaseRef &&
    release?.definitionType === "process-model" &&
    release.body.definitionType === "process-model" &&
    text(release.releaseRef.reference) === text(processModelReleaseRef.reference)
  ) {
    const name = release.body.nodes.find((node) => node.nodeId === nodeId)?.processKind;
    if (name) return name;
  }
  return processModelReleaseRef
    ? `${nodeId}（工序模型 ${text(processModelReleaseRef.reference)}）`
    : nodeId;
};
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
const COVERAGE_STATUS_LABELS = {
  rule: "已转为规则",
  "manual-check": "人工核查",
  "not-applicable": "不适用",
  "needs-input": "待补充",
  unsupported: "暂不支持",
} as const;
const ISSUE_REASON_LABELS = {
  "missing-input": "缺少输入",
  "source-changed": "来源已变化",
  "source-withdrawn": "来源已撤回",
  "pending-review": "待人工复核",
  "unsupported-method": "计算方法暂不支持",
  conflict: "规则冲突",
  "coverage-unknown": "覆盖未知",
} as const;
const ISSUE_STATUS_LABELS = { open: "未解决", resolved: "已解决" } as const;
const SOURCE_KIND_LABELS = {
  "project-fact": "工程资料",
  "adopted-standard": "已采用规范",
  reference: "参考资料",
  "user-supplement": "补充说明",
} as const;
type OpenSource = (
  sourceId: string,
  segmentIds?: readonly string[],
  evidence?: EvidenceReferenceV2,
) => void;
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

const compilationFindingLabels: Readonly<Record<string, string>> = {
  "clause-applicability-pending": "条款适用性待核对",
  "clause-inventory-empty": "条款清单缺失",
  "coverage-unknown": "条款覆盖待核对",
  "missing-input": "编制依据待补充",
  "needs-input": "条款处理依据待补充",
  "pending-review": "待人工核对",
  unsupported: "条款暂无法落实",
  "unsupported-method": "判定方法暂不支持",
  "source-changed": "依据已变更",
  "source-withdrawn": "依据已撤回",
  conflict: "依据或要求存在冲突",
};

type ReviewedIssue = { issueId: string; scopeIds: string[] };

function reviewSelection(
  requirements: readonly { scopeId: string; required: number | null }[] = [],
  ready: readonly string[] | undefined,
  reviewed: readonly ReviewedIssue[],
  selected: readonly string[],
  published: readonly string[] = [],
) {
  const remaining = new Map(requirements.map((item) => [item.scopeId, item.required]));
  for (const id of published) remaining.set(id, null);
  const resolvedIssueIds = [];
  for (const issue of reviewed) {
    for (const id of issue.scopeIds) {
      const count = remaining.get(id);
      if (count != null) remaining.set(id, count - 1);
    }
    if (issue.scopeIds.some((id) => selected.includes(id))) resolvedIssueIds.push(issue.issueId);
  }
  const eligible = (id: string) =>
    remaining.has(id) ? remaining.get(id) === 0 : ready?.includes(id) !== false;
  return { resolvedIssueIds, eligible, remaining };
}

export function compilationConfirmAction(
  session: SessionResult,
  header: Extract<RuleCompilationResultV1, { kind: "draft" }>,
  scopeIds: readonly string[],
  scopes: readonly ProjectRuleScopeV1[],
  selectedArtifacts: readonly string[],
  reason: string,
  reviewed: readonly ReviewedIssue[] = [],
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
  if (header.data.counts.clauses === 0) throw new Error("CLAUSE_INVENTORY_EMPTY");
  const candidates = [
    revision.draftArtifactRef,
    ...(revision.scoringCandidateArtifacts ?? []).map((item) => item.artifactRef),
  ];
  const artifacts = candidates.filter((ref) => selectedArtifacts.includes(text(ref.reference)));
  const { eligible, resolvedIssueIds } = reviewSelection(
    header.data.issueReview,
    revision.readyScopeIds,
    reviewed,
    scopeIds,
    header.data.publishedScopeIds,
  );
  const availableScopes = scopes.filter((scope) => scopeIds.includes(scope.scopeId));
  if (
    !artifacts.some((ref) => text(ref.reference) === text(revision.draftArtifactRef.reference)) ||
    !availableScopes.length ||
    availableScopes.length !== scopeIds.length ||
    !scopeIds.every(eligible) ||
    artifacts.length !== selectedArtifacts.length
  )
    throw new Error("PUBLICATION_SELECTION_REQUIRED");
  return {
    kind: "confirm-and-publish",
    ...(resolvedIssueIds.length ? { resolvedIssueIds } : {}),
    reason: reason.trim(),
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
      requiredPermission={{ kind: "business", actions: ["submit-rule-and-knowledge-revision"] }}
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
  const node = `${target.nodeId}（工序模型 ${text(target.processModelReleaseRef.reference)}）`;
  return target.kind === "equipment"
    ? `${node} · ${target.equipment}`
    : target.kind === "structural-component"
      ? `${node} · ${target.component}`
      : node;
}

function RuleFacts({ items }: { items: readonly { label: string; content: ReactNode }[] }) {
  return (
    <dl className="rule-compilation-facts">
      {items.map((item) => (
        <div key={item.label}>
          <dt>{item.label}</dt>
          <dd>{item.content}</dd>
        </div>
      ))}
    </dl>
  );
}

const evidenceSegments = (evidence: readonly EvidenceReferenceV2[]): string[] =>
  evidence.flatMap((item) => (item.kind === "file" ? [item.locator.sourceSegmentId] : []));

export function firstVisibleEvidenceSegment(
  segmentIds: readonly string[],
  blocks: readonly { readonly sourceSegmentId?: string | undefined }[],
): string | undefined {
  return segmentIds.find((segmentId) =>
    blocks.some((block) => block.sourceSegmentId === segmentId),
  );
}

function SourceLinks({
  sourceIds,
  labels,
  sourceSegments = {},
  onOpenSource,
  emptyLabel = "未关联来源",
}: {
  sourceIds: readonly string[];
  labels: CompilationLabels;
  sourceSegments?: Record<string, readonly string[]>;
  onOpenSource?: OpenSource;
  emptyLabel?: string;
}) {
  if (!sourceIds.length) return <span>{emptyLabel}</span>;
  return (
    <span className="rule-compilation-source-links">
      {sourceIds.map((sourceId, index) => {
        const name = labels.sources?.[sourceId] ?? "资料名称暂不可读";
        return (
          <span key={sourceId}>
            {index > 0 ? "、" : null}
            {onOpenSource ? (
              <Button
                type="link"
                size="small"
                aria-label={`查看来源：${name}`}
                onClick={() => onOpenSource(sourceId, sourceSegments[sourceId])}
              >
                {name}
              </Button>
            ) : (
              name
            )}
          </span>
        );
      })}
    </span>
  );
}

function RuleInputList({ inputs }: { inputs: ProjectRuleDraftMemberV1["inputs"] }) {
  if (!inputs.length) return <p>无需业务输入。</p>;
  return (
    <ul className="rule-compilation-inputs">
      {inputs.map((input) => {
        const valueDomain = [
          input.valueDomain?.min === undefined ? undefined : `下限 ${input.valueDomain.min}`,
          input.valueDomain?.max === undefined ? undefined : `上限 ${input.valueDomain.max}`,
          input.valueDomain?.values?.join("、"),
        ]
          .filter((value): value is string => value !== undefined)
          .join(" · ");
        return (
          <li className="rule-compilation-input" key={input.inputId}>
            <div className="rule-compilation-input__heading">
              <strong>{input.meaning}</strong>
              <Tag>{INPUT_TYPE_LABELS[input.dataType] ?? input.dataType}</Tag>
              {"unit" in input && input.unit ? <span>{input.unit}</span> : null}
            </div>
            <RuleFacts
              items={[
                { label: "对象", content: input.target },
                ...(input.time ? [{ label: "时间", content: input.time }] : []),
                ...(input.space ? [{ label: "空间", content: input.space }] : []),
                ...(input.aggregation ? [{ label: "聚合", content: input.aggregation }] : []),
                ...(valueDomain ? [{ label: "取值", content: valueDomain }] : []),
                {
                  label: "允许来源",
                  content: `${input.allowedSourceKinds
                    .map(
                      (kind) => ({ file: "文件", manual: "人工记录", interface: "接口记录" })[kind],
                    )
                    .join("、")}${input.allowModelEstimate ? " · 允许模型估计" : ""}`,
                },
                ...(input.runtimeBinding
                  ? [
                      {
                        label: "运行取值",
                        content: [
                          input.runtimeBinding.target.kind === "context-subject"
                            ? "当前运行对象"
                            : targetText(input.runtimeBinding.target.targetRef),
                          input.runtimeBinding.time.kind === "observed-at"
                            ? "运行观测时点"
                            : input.runtimeBinding.time.kind === "instant"
                              ? input.runtimeBinding.time.at
                              : `${input.runtimeBinding.time.from} 至 ${input.runtimeBinding.time.to}`,
                          input.runtimeBinding.valueSource.kind === "evidence"
                            ? "证据取值"
                            : input.runtimeBinding.valueSource.kind === "monitoring-sample"
                              ? "单次监测"
                              : `监测特征 ${input.runtimeBinding.valueSource.featureType}`,
                        ].join(" · "),
                      },
                    ]
                  : []),
              ]}
            />
            <TechnicalDetails
              items={[
                { label: "输入", value: input.inputId },
                ...(input.runtimeBinding
                  ? [{ label: "运行绑定", value: JSON.stringify(input.runtimeBinding) }]
                  : []),
              ]}
            />
          </li>
        );
      })}
    </ul>
  );
}

export function RuleMemberBody({
  member,
  labels = {},
  sourceSegments = {},
  onOpenSource,
  headingLevel = 3,
}: {
  member: ProjectRuleDraftMemberV1;
  labels?: CompilationLabels;
  sourceSegments?: Record<string, readonly string[]>;
  onOpenSource?: OpenSource;
  headingLevel?: 3 | 4 | 5;
}) {
  const projectPath = useProjectPath();
  const Heading = `h${headingLevel}` as "h3" | "h4" | "h5";
  const inputNames = Object.fromEntries(
    member.inputs.map((input) => [input.inputId, input.meaning]),
  );
  const requirement =
    "requirement" in member ? (
      <p>{member.requirement}</p>
    ) : "scoringRuleReleaseRef" in member ? (
      <a
        href={projectPath(
          `/knowledge/rules?${new URLSearchParams({ definitionType: "structured-scoring-rule", release: member.scoringRuleReleaseRef.reference.entityId, releaseVersion: member.scoringRuleReleaseRef.reference.versionId })}`,
        )}
      >
        查看评分正文
      </a>
    ) : (
      <p>本批次评分候选</p>
    );
  return (
    <section className="rule-compilation-rule-card">
      <header className="rule-compilation-card__header">
        <Heading>{member.name}</Heading>
        <Tag>{PURPOSES.find((purpose) => purpose.value === member.purpose)?.label}</Tag>
      </header>
      <RuleFacts
        items={[
          { label: "规则要求", content: requirement },
          {
            label: "适用范围",
            content: (
              <div>
                <p>{scopeNames(member.scopeIds, labels)}</p>
                <p>
                  工法 {member.applicability.constructionMethod.join("、")} · 地层{" "}
                  {member.applicability.stratumCondition.join("、")} · 阶段{" "}
                  {member.applicability.engineeringStage.join("、")}
                </p>
              </div>
            ),
          },
          ...("target" in member ? [{ label: "核查对象", content: member.target }] : []),
          ...(member.condition
            ? [
                {
                  label: "适用条件",
                  content: expressionText(member.condition, inputNames),
                },
              ]
            : []),
          ...("assertion" in member && member.assertion
            ? [
                {
                  label:
                    member.assertionSemantics === "candidate-validity"
                      ? "候选合法性"
                      : "工程安全条件",
                  content: expressionText(member.assertion, inputNames),
                },
              ]
            : []),
          {
            label: "来源",
            content: (
              <SourceLinks
                sourceIds={member.sourceIds}
                labels={labels}
                sourceSegments={sourceSegments}
                {...(onOpenSource ? { onOpenSource } : {})}
              />
            ),
          },
          ...("requiredEvidence" in member && member.requiredEvidence.length
            ? [{ label: "所需证据", content: member.requiredEvidence.join("、") }]
            : []),
          { label: "输入", content: <RuleInputList inputs={member.inputs} /> },
          ...(member.exceptionRuleRefs.length
            ? [{ label: "例外规则", content: `${member.exceptionRuleRefs.length}项` }]
            : []),
        ]}
      />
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
  headingLevel = 3,
}: {
  coverage: RuleCoverageV1;
  labels?: CompilationLabels;
  headingLevel?: 3 | 4 | 5;
}) {
  const Heading = `h${headingLevel}` as "h3" | "h4" | "h5";
  return (
    <section className="rule-compilation-coverage-card">
      <header className="rule-compilation-card__header">
        <Heading>{coverage.clause}</Heading>
        <Tag>{COVERAGE_STATUS_LABELS[coverage.status]}</Tag>
      </header>
      <RuleFacts
        items={[
          { label: "覆盖状态", content: COVERAGE_STATUS_LABELS[coverage.status] },
          { label: "适用范围", content: scopeNames(coverage.scopeIds, labels) },
          {
            label: "来源",
            content: sourceNames([coverage.sourceId], labels),
          },
          ...("ruleRefs" in coverage
            ? [{ label: "关联规则", content: `${coverage.ruleRefs.length}项` }]
            : []),
          ...("issueIds" in coverage
            ? [
                {
                  label: "待解决项",
                  content: coverage.issueIds.length
                    ? coverage.issueIds.join("、")
                    : "未登记待解决项",
                },
              ]
            : []),
          ...("reason" in coverage ? [{ label: "实际原因", content: coverage.reason }] : []),
        ]}
      />
      <TechnicalDetails
        items={[
          { label: "覆盖", value: coverage.coverageId },
          { label: "条款", value: coverage.clauseId },
          { label: "范围", value: coverage.scopeIds.join("、") },
          { label: "来源", value: coverage.sourceId },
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

function RuleClauseBody({
  clause,
  labels = {},
  onOpenSource,
  headingLevel = 3,
}: {
  clause: RuleClauseV1;
  labels?: CompilationLabels;
  onOpenSource?: OpenSource;
  headingLevel?: 3 | 4 | 5;
}) {
  const Heading = `h${headingLevel}` as "h3" | "h4" | "h5";
  const segments = evidenceSegments(clause.evidence);
  const locations = clause.evidence.flatMap((item) => {
    if (item.kind !== "file") return [];
    const location = item.locator.location;
    if (location.kind === "document" && location.pageNumber)
      return [`第 ${location.pageNumber} 页`];
    if (location.kind === "table") {
      const { start, end } = location.rowRange;
      return [`${location.sheet} · 第 ${start === end ? start : `${start}–${end}`} 行`];
    }
    if (location.kind === "record") return [`记录 ${location.stableRecordKey}`];
    return [];
  });
  const applicability =
    clause.applicability.status === "applicable" ? (
      <Tag>适用</Tag>
    ) : clause.applicability.status === "pending-review" ? (
      <div>
        <Tag>待人工复核</Tag>
        <p>{clause.applicability.reason}</p>
      </div>
    ) : (
      <div>
        <Tag>不适用</Tag>
        <p>{clause.applicability.reason}</p>
      </div>
    );
  return (
    <section className="rule-compilation-clause-card">
      <header className="rule-compilation-card__header">
        <Heading>{clause.chapter}</Heading>
        <Tag>{clause.mandatory ? "强制" : "一般"}</Tag>
      </header>
      <RuleFacts
        items={[
          { label: "条款要求", content: <p>{clause.requirement}</p> },
          { label: "适用范围", content: scopeNames(clause.scopeIds, labels) },
          { label: "适用判定", content: applicability },
          {
            label: "来源",
            content: (
              <SourceLinks
                sourceIds={[clause.sourceId]}
                labels={labels}
                sourceSegments={{ [clause.sourceId]: segments }}
                {...(onOpenSource
                  ? {
                      onOpenSource: (sourceId, segmentIds) =>
                        onOpenSource(
                          sourceId,
                          segmentIds,
                          clause.evidence.find((ref) => ref.kind === "file"),
                        ),
                    }
                  : {})}
              />
            ),
          },
          ...(locations.length
            ? [{ label: "原文位置", content: [...new Set(locations)].join("；") }]
            : []),
        ]}
      />
      <TechnicalDetails
        items={[
          { label: "条款", value: clause.clauseId },
          { label: "来源", value: clause.sourceId },
          { label: "范围", value: clause.scopeIds.join("、") },
          ...(segments.length ? [{ label: "证据段", value: segments.join("、") }] : []),
        ]}
      />
    </section>
  );
}

type DiffSide = "before" | "after";
type DiffField = { label: string; before?: string; after?: string };

function changedField<T>(
  label: string,
  before: T | undefined,
  after: T | undefined,
  format: (value: T, side: DiffSide) => string,
): DiffField[] {
  if (JSON.stringify(before) === JSON.stringify(after)) return [];
  return [
    {
      label,
      ...(before === undefined ? {} : { before: format(before, "before") }),
      ...(after === undefined ? {} : { after: format(after, "after") }),
    },
  ];
}

const formatScopeIds = (scopeIds: readonly string[], side: DiffSide, labels: CompilationLabels) =>
  scopeIds
    .map((scopeId) => (side === "after" ? (labels.scopes?.[scopeId] ?? scopeId) : scopeId))
    .join("、");

const formatSourceIds = (sourceIds: readonly string[], side: DiffSide, labels: CompilationLabels) =>
  sourceIds
    .map((sourceId) =>
      side === "after" ? (labels.sources?.[sourceId] ?? "资料名称暂不可读") : sourceId,
    )
    .join("、");

const formatInputs = (inputs: ProjectRuleDraftMemberV1["inputs"]) => {
  if (!inputs.length) return "无输入";
  return inputs
    .map((input) => {
      const sourceKinds = input.allowedSourceKinds
        .map((kind) => ({ file: "文件", manual: "人工记录", interface: "接口记录" })[kind])
        .join("、");
      const valueDomain = [
        input.valueDomain?.min === undefined ? undefined : `下限 ${input.valueDomain.min}`,
        input.valueDomain?.max === undefined ? undefined : `上限 ${input.valueDomain.max}`,
        input.valueDomain?.values?.join("、"),
      ]
        .filter((value): value is string => value !== undefined)
        .join(" · ");
      return [
        `${input.meaning}（${INPUT_TYPE_LABELS[input.dataType] ?? input.dataType}${"unit" in input && input.unit ? `，${input.unit}` : ""}）`,
        `对象 ${input.target}`,
        ...(input.time ? [`时间 ${input.time}`] : []),
        ...(input.space ? [`空间 ${input.space}`] : []),
        ...(input.aggregation ? [`聚合 ${input.aggregation}`] : []),
        ...(valueDomain ? [`取值 ${valueDomain}`] : []),
        `允许来源 ${sourceKinds}${input.allowModelEstimate ? "、允许模型估计" : ""}`,
      ].join(" · ");
    })
    .join("\n");
};

function memberDiffFields(
  before: ProjectRuleDraftMemberV1 | undefined,
  after: ProjectRuleDraftMemberV1 | undefined,
  labels: CompilationLabels,
): DiffField[] {
  const requirement = (member: ProjectRuleDraftMemberV1 | undefined) =>
    member && "requirement" in member ? member.requirement : undefined;
  const target = (member: ProjectRuleDraftMemberV1 | undefined) =>
    member && "target" in member ? member.target : undefined;
  const requiredEvidence = (member: ProjectRuleDraftMemberV1 | undefined) =>
    member && "requiredEvidence" in member ? member.requiredEvidence : undefined;
  const assertion = (member: ProjectRuleDraftMemberV1 | undefined) =>
    member && "assertion" in member ? member.assertion : undefined;
  const beforeInputNames = Object.fromEntries(
    (before?.inputs ?? []).map((input) => [input.inputId, input.meaning]),
  );
  const afterInputNames = Object.fromEntries(
    (after?.inputs ?? []).map((input) => [input.inputId, input.meaning]),
  );
  return [
    ...changedField("规则名称", before?.name, after?.name, (value) => value),
    ...changedField("用途", before?.purpose, after?.purpose, (value) =>
      value ? (PURPOSES.find((purpose) => purpose.value === value)?.label ?? value) : "未设置",
    ),
    ...changedField("规则要求", requirement(before), requirement(after), (value) => value),
    ...changedField("适用范围", before?.scopeIds, after?.scopeIds, (value, side) =>
      formatScopeIds(value, side, labels),
    ),
    ...changedField("适用条件", before?.condition, after?.condition, (value, side) =>
      expressionText(value, side === "after" ? afterInputNames : beforeInputNames),
    ),
    ...changedField("工程判定", assertion(before), assertion(after), (value, side) =>
      expressionText(value, side === "after" ? afterInputNames : beforeInputNames),
    ),
    ...changedField("核查对象", target(before), target(after), (value) => value),
    ...changedField("输入", before?.inputs, after?.inputs, (value) => formatInputs(value)),
    ...changedField("所需证据", requiredEvidence(before), requiredEvidence(after), (value) =>
      value.length ? value.join("、") : "无额外证据要求",
    ),
    ...changedField("来源", before?.sourceIds, after?.sourceIds, (value, side) =>
      formatSourceIds(value, side, labels),
    ),
  ];
}

function diffFields(entry: RuleCompilationDiffV1, labels: CompilationLabels): DiffField[] {
  return entry.kind === "member" ? memberDiffFields(entry.before, entry.after, labels) : [];
}

export function CompilationDiffBody({
  entry,
  labels = {},
  sourceSegments = {},
  onOpenSource,
}: {
  entry: RuleCompilationDiffV1;
  labels?: CompilationLabels;
  sourceSegments?: Record<string, readonly string[]>;
  onOpenSource?: OpenSource;
}) {
  const fields = diffFields(entry, labels);
  const title = (side: DiffSide) =>
    entry.change === "changed"
      ? side === "before"
        ? "修改前"
        : "修改后"
      : side === "after"
        ? "新增内容"
        : "移除前内容";
  const version = (side: DiffSide) => {
    const sideLabels = side === "after" ? labels : {};
    const sideSourceSegments = side === "after" ? sourceSegments : {};
    const sourceLink = side === "after" && onOpenSource ? { onOpenSource } : {};
    if (entry.kind === "member")
      return (
        entry[side] && (
          <RuleMemberBody
            member={entry[side]}
            labels={sideLabels}
            sourceSegments={sideSourceSegments}
            headingLevel={5}
            {...sourceLink}
          />
        )
      );
    if (entry.kind === "clause")
      return (
        entry[side] && (
          <RuleClauseBody
            clause={entry[side]}
            labels={sideLabels}
            headingLevel={5}
            {...sourceLink}
          />
        )
      );
    if (entry.kind === "coverage")
      return (
        entry[side] && (
          <CompilationCoverageBody coverage={entry[side]} labels={sideLabels} headingLevel={5} />
        )
      );
    if (entry.kind === "scope")
      return (
        entry[side] && (
          <div>
            {frozenScopeLabel(entry[side], sideLabels)} ·{" "}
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
          <SourceLinks
            sourceIds={[source.sourceId]}
            labels={sideLabels}
            sourceSegments={sideSourceSegments}
            {...sourceLink}
          />
          {source.kind === "user-supplement" ? (
            <p>{source.content}</p>
          ) : (
            <p>{SOURCE_KIND_LABELS[source.kind]}</p>
          )}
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
  const side = (sideName: DiffSide) => (
    <section className="rule-compilation-diff__side" aria-label={title(sideName)}>
      <h4>{title(sideName)}</h4>
      {entry.kind === "member" ? (
        <>
          <dl className="rule-compilation-diff__fields">
            {fields.length ? (
              fields.map((field) => (
                <div key={field.label}>
                  <dt>{field.label}</dt>
                  <dd>{field[sideName] ?? "未设置"}</dd>
                </div>
              ))
            ) : (
              <div>
                <dt>变化</dt>
                <dd>无字段级变化</dd>
              </div>
            )}
          </dl>
          <details className="rule-compilation-diff__full">
            <summary>
              {entry.change === "changed" ? `展开${title(sideName)}完整内容` : "展开完整内容"}
            </summary>
            {version(sideName)}
          </details>
        </>
      ) : (
        version(sideName)
      )}
    </section>
  );
  return (
    <section className="rule-compilation-diff">
      <header className="rule-compilation-card__header">
        <h3>
          {
            { member: "规则", clause: "条款", source: "来源", scope: "范围", coverage: "覆盖" }[
              entry.kind
            ]
          }{" "}
          · {{ added: "新增", removed: "移除", changed: "修改" }[entry.change]}
        </h3>
        <TechnicalDetails items={[{ label: "差异对象", value: entry.key }]} />
      </header>
      <div
        className={`rule-compilation-diff__sides${entry.before && entry.after ? "" : " rule-compilation-diff__sides--single"}`}
      >
        {entry.before && side("before")}
        {entry.after && side("after")}
      </div>
      {entry.reason && (
        <div className="rule-compilation-diff__reason">
          <strong>变更理由</strong>
          <p>{entry.reason}</p>
        </div>
      )}
    </section>
  );
}

type CompilationEmptySection =
  | "header"
  | "members"
  | "clauses"
  | "sources"
  | "issues"
  | "scopes"
  | "configuration"
  | "findings"
  | "changes"
  | "coverage"
  | "diff"
  | "impacts";

const COMPILATION_EMPTY_MESSAGES: Record<CompilationEmptySection, string> = {
  header: "本稿未返回抬头信息。",
  members: "本稿未生成工程规则。",
  clauses: "本稿未提取到条款。",
  sources: "本稿未冻结来源。",
  issues: "本稿未登记缺项或待解决问题。",
  scopes: "本稿未返回发布范围。",
  configuration: "本稿未引用配置版本。",
  findings: "本稿未返回校验发现。",
  changes: "本稿未记录条款变更。",
  coverage: "本稿未登记条款覆盖结果。",
  diff: "本稿没有可显示的服务端差异。",
  impacts: "当前没有待处理的来源影响。",
};

export function CompilationDraftEmptyState({ section }: { section: CompilationEmptySection }) {
  return (
    <p className="rule-compilation-empty" role="status" data-empty-section={section}>
      {COMPILATION_EMPTY_MESSAGES[section]}
    </p>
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
  const { selector } = useEngineering();
  const afterConfirmation = useRef<(() => void) | undefined>(undefined);
  const closeConfirmation = () => {
    const complete = afterConfirmation.current;
    afterConfirmation.current = undefined;
    complete?.();
  };
  const [params, setParams] = useSearchParams();
  const projectPath = useProjectPath();
  const tasks = useAgentTask();
  const assistant = useContext(Dialog);
  const confirmationScope = useProjectConfirmationScope();
  const canPublish = useKnowledgeAction()?.actions.includes("publish-deactivate-and-rollback");
  const [tick, setTick] = useState(0);
  const [prepareMode, setPrepareMode] = useState<"new" | "revision">();
  const [selectedSpaces, setScopeIds] = useState<string[]>();
  const [selectedNodes, setNodeIds] = useState<string[]>();
  const [purposes, setPurposes] = useState<ProjectRuleScopeV1["purposes"]>([
    "identification-constraint",
    "manual-check",
  ]);
  const [referenceIds, setReferenceIds] = useState<string[]>([]);
  const [supplement, setSupplement] = useState("");
  const [reason, setReason] = useState("");
  const [publishReason, setPublishReason] = useState("");
  const [showConfirm, setShowConfirm] = useState(false);
  const [selectedScoring, setSelectedScoring] = useState<string[]>([]);
  const [sourceEvidence, setSourceEvidence] = useState<{
    draftKey: string;
    sourceId: string;
    segmentIds: readonly string[];
    exactSegmentId?: string;
  }>();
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
  useAssistantSelection(
    projectId,
    session
      ? {
          kind: "compileRuleDraft",
          sessionId: session.session.sessionId,
          expectedRevision: session.session.revision,
        }
      : undefined,
    refresh,
  );
  const revision = session?.latestRevision;
  const draftRef = useMemo(
    () =>
      draft && draftVersion ? { entityId: draft, versionId: draftVersion } : revision?.reference,
    [draft, draftVersion, revision?.reference.entityId, revision?.reference.versionId],
  );
  const target = draftRef && sessionId ? { sessionId, draftRef } : undefined;
  const draftKey = `${sessionId ?? ""}/${draftRef?.entityId ?? ""}/${draftRef?.versionId ?? ""}`;
  const activeSourceEvidence =
    sourceEvidence && sourceEvidence.draftKey === draftKey && sourceEvidence.sourceId === sourceId
      ? sourceEvidence
      : undefined;
  const activeSourceSegments = activeSourceEvidence?.segmentIds ?? [];
  const openSource: OpenSource = (sourceId, segmentIds = [], evidence) => {
    setSourceEvidence({
      draftKey,
      sourceId,
      segmentIds,
      ...(evidence?.kind === "file" ? { exactSegmentId: evidence.locator.sourceSegmentId } : {}),
    });
    const location = evidence?.kind === "file" ? evidence.locator.location : undefined;
    update({
      source: sourceId,
      sourceCursor: undefined,
      table: location?.kind === "table" ? location.table : undefined,
      row:
        location?.kind === "table" ? String(Math.max(0, location.rowRange.start - 1)) : undefined,
    });
  };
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
      const [scopes, spaces, process] = await Promise.all([
        readRuleCompilation(
          projectId,
          { kind: "read-draft", ...target, section: "scopes", limit: 50 },
          signal,
        ),
        listEngineeringWorkspaceSpatialRevisions(projectId, headerData.projectRevisionRef, signal),
        headerData.processModelReleaseRef
          ? readKnowledgeRelease(
              projectId,
              {
                kind: "knowledge-release",
                reference: headerData.processModelReleaseRef.reference,
              },
              signal,
            ).catch(() => undefined)
          : Promise.resolve(undefined),
      ]);
      const names = Object.fromEntries(
        spaces.items.map((space) => [text(space.spatialScopeRef.reference), space.name]),
      );
      return {
        draftRef: target.draftRef,
        scopes:
          scopes.kind === "draft" && scopes.data.section === "scopes"
            ? Object.fromEntries(
                scopes.data.items.map((scope) => [
                  scope.scopeId,
                  `${scope.spatialScopeRefs
                    .map((ref) => names[text(ref.reference)] ?? text(ref.reference))
                    .join("、")} · ${scope.processNodeIds
                    .map((id) =>
                      frozenProcessNodeLabel(id, headerData.processModelReleaseRef, process),
                    )
                    .join("、")}`,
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
      headerData?.processModelReleaseRef?.reference.entityId,
      headerData?.processModelReleaseRef?.reference.versionId,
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
  const sourceSegments: Record<string, readonly string[]> = Object.fromEntries(
    (sourceData?.items ?? []).flatMap((source) =>
      source.kind === "user-supplement"
        ? []
        : [[source.sourceId, evidenceSegments(source.evidence)] as const],
    ),
  );
  const source = useSystemRead(
    (signal) =>
      target && sourceId
        ? readRuleCompilation(
            projectId,
            {
              kind: "read-source",
              ...target,
              sourceId,
              ...(activeSourceEvidence?.exactSegmentId
                ? { segmentId: activeSourceEvidence.exactSegmentId }
                : {}),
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
      activeSourceEvidence?.exactSegmentId,
      params.get("table"),
      params.get("row"),
      tick,
    ],
  );
  const sourceContent = useRef<HTMLDivElement>(null);
  const sourceResult = source.state.kind === "ready" ? source.state.value : undefined;
  const highlightedSegment =
    sourceResult?.kind === "source"
      ? firstVisibleEvidenceSegment(activeSourceSegments, sourceResult.blocks)
      : undefined;
  useEffect(() => {
    if (highlightedSegment) {
      sourceContent.current
        ?.querySelector('[data-highlighted="true"]')
        ?.scrollIntoView({ block: "nearest" });
    }
  }, [sourceId, highlightedSegment]);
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
      const process = processRef
        ? await readKnowledgeRelease(projectId, processRef, signal)
        : undefined;
      return {
        context,
        process,
        processModelReleaseRef: processRef
          ? { kind: "process-model-release" as const, reference: processRef.reference }
          : undefined,
        references,
      };
    },
    [projectId, prepareMode, params.get("referenceCursor")],
  );
  const preparingRevision =
    preparation.state.kind === "ready"
      ? preparation.state.value?.context.project?.projectRevisionRef
      : undefined;
  const spatialDirectory = useWorkspaceDirectory<SpatialBusinessRevisionView>(
    (id, signal, cursor) =>
      preparingRevision && prepareMode
        ? listEngineeringWorkspaceSpatialRevisions(
            id,
            preparingRevision,
            signal,
            cursor ? { cursor } : {},
          )
        : Promise.resolve({ items: [] }),
    [projectId, prepareMode, preparingRevision?.reference.versionId],
  );
  const currentSpaces = [
    ...currentSpatialRevisionByScope(
      spatialDirectory.state.kind === "ready" ? spatialDirectory.state.value : [],
    ).values(),
  ].filter((space) => space.status === "active");
  const binding = useSystemRead(
    async (signal) => {
      if (prepareMode !== "new" || !selector.engineeringProcessRef) return undefined;
      const page = await readUnitBindings(projectId, selector.engineeringProcessRef, signal);
      if (page.nextCursor) return undefined;
      const active = page.items.filter(
        (item) => item.kind === "bind-process" && item.status === "active",
      );
      const match = active.length === 1 ? active[0] : undefined;
      return match?.kind === "bind-process" ? match : undefined;
    },
    [
      projectId,
      prepareMode,
      selector.engineeringProcessRef?.reference.entityId,
      selector.engineeringProcessRef?.reference.versionId,
    ],
  );
  const suggestion = binding.state.kind === "ready" ? binding.state.value : undefined;
  const release =
    preparation.state.kind === "ready"
      ? preparation.state.value?.processModelReleaseRef
      : undefined;
  const suggestedSpace = selector.spatialScopeRef && text(selector.spatialScopeRef.reference);
  const scopeIds =
    selectedSpaces ??
    (prepareMode === "new" &&
    suggestedSpace &&
    currentSpaces.some((space) => text(space.spatialScopeRef.reference) === suggestedSpace)
      ? [suggestedSpace]
      : []);
  const nodeIds =
    selectedNodes ??
    (suggestion &&
    release &&
    text(suggestion.processModelReleaseRef.reference) === text(release.reference)
      ? [suggestion.nodeId]
      : []);
  const selectedSpatialScopes = currentSpaces
    .filter((space) => scopeIds.includes(text(space.spatialScopeRef.reference)))
    .map((space) => space.spatialScopeRef);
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
  const publishArtifacts = revision
    ? [text(revision.draftArtifactRef.reference), ...selectedScoring]
    : [];
  const publishScopes = selectedScopeValues.map((scope) => scope.scopeId);
  const [reviewed, setReviewed] = useState<ReviewedIssue[]>([]);
  useEffect(() => setReviewed([]), [projectId, draftKey, session?.session.revision]);
  const { eligible, resolvedIssueIds, remaining } = reviewSelection(
    headerData?.issueReview,
    revision?.readyScopeIds,
    reviewed,
    publishScopes,
    headerData?.publishedScopeIds,
  );
  const published = new Set(headerData?.publishedScopeIds);
  const fullyPublished = published.size > 0 && published.size === headerData?.counts.scopes;
  const needsReview = [...remaining.values()].some((count) => count !== null && count > 0);
  const hasReadyScope =
    revision?.readyScopeIds?.some(eligible) ?? (headerData?.counts.scopes ?? 0) > remaining.size;
  const blocked = !hasReadyScope && ![...remaining.values()].includes(0);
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
  useEffect(() => {
    setSourceEvidence(undefined);
  }, [sessionId, draftRef?.entityId, draftRef?.versionId]);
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
                `${frozenScopeLabel(scope, labels)} · ${scope.purposes.map((purpose) => PURPOSES.find((item) => item.value === purpose)?.label).join("、")}`,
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
  const sessions =
    list.state.kind === "ready" && list.state.value?.kind === "sessions"
      ? list.state.value
      : undefined;
  const singleSession = sessions?.items.length === 1 && !sessions.nextCursor && !listCursor;
  const isHistoricalDraft =
    fullyPublished ||
    Boolean(draftRef && revision && text(draftRef) !== text(revision.reference)) ||
    Boolean(
      revision &&
      session?.session.currentDraftRef &&
      text(session.session.currentDraftRef) !== text(revision.reference),
    );
  const canConfirmPublish = Boolean(
    session &&
    revision &&
    revision.status === "ready" &&
    !isHistoricalDraft &&
    headerData &&
    headerData.counts.clauses > 0 &&
    canPublish &&
    !blocked &&
    draftRef &&
    text(draftRef) === text(revision.reference),
  );
  const activeStep: 1 | 2 | 3 =
    !session || prepareMode !== undefined
      ? 1
      : showConfirm || section === "scopes" || section === "findings"
        ? 3
        : 2;

  return (
    <div className="rule-compilation page">
      <header className="page-header">
        <div>
          <h1 className="page-title">工程规则</h1>
          <p className="page-subtitle">
            按准备来源、草稿核对与原文对照、发布校验与确认生效三步完成工程规则编制
          </p>
        </div>
        <Space wrap>
          <a className="rf-btn rf-btn--sm" href={projectPath("/knowledge/rules")}>
            评分规则
          </a>
          <a className="rf-btn rf-btn--sm" href={projectPath(pages.F6.path + "/adoption")}>
            公共资料采用
          </a>
          <Button onClick={refresh}>刷新</Button>
          <Button
            type="primary"
            disabled={list.state.kind !== "ready"}
            onClick={() => {
              setScopeIds(undefined);
              setNodeIds(undefined);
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

      <ProjectNavigationGroups />
      {chat}

      <div className="rf-stepper" role="navigation" aria-label="工程规则编制步骤">
        <button
          type="button"
          className={`rf-step-btn${session ? " is-done" : ""}`}
          aria-current={activeStep === 1 ? "step" : undefined}
          onClick={() => {
            if (list.state.kind === "ready") {
              setPrepareMode(session ? "revision" : "new");
            }
          }}
        >
          <span className="rf-step-index">1</span>
          <span className="rf-step-meta">
            <span className="rf-step-label">准备编制来源</span>
            <span className="rf-step-hint">选定空间、工序与参考资料并冻结清单</span>
          </span>
        </button>
        <button
          type="button"
          className={`rf-step-btn${canConfirmPublish ? " is-done" : ""}`}
          aria-current={activeStep === 2 ? "step" : undefined}
          onClick={() => update({ section: "clauses", cursor: undefined })}
        >
          <span className="rf-step-index">2</span>
          <span className="rf-step-meta">
            <span className="rf-step-label">草稿核对与原文对照</span>
            <span className="rf-step-hint">并排核对条款与原文，经编制意见反馈重编</span>
          </span>
        </button>
        <button
          type="button"
          className="rf-step-btn"
          aria-current={activeStep === 3 ? "step" : undefined}
          onClick={() => update({ section: "scopes", cursor: undefined })}
        >
          <span className="rf-step-index">3</span>
          <span className="rf-step-meta">
            <span className="rf-step-label">发布校验与确认生效</span>
            <span className="rf-step-hint">核查就绪范围并经统一确认发布</span>
          </span>
        </button>
      </div>

      {list.state.kind === "unavailable" && (
        <section className="rf-guide-bar rf-guide-bar--warn" role="status">
          <div>
            <h2>工程规则编制尚未启用</h2>
            <p>请由运维核对本工程运行绑定、模型和独立编制策略，再准备已发布工序与评估配置。</p>
          </div>
          <a className="rf-btn rf-btn--sm" href={projectPath("/projects/documents")}>
            返回工程资料
          </a>
        </section>
      )}
      <div
        className={`rule-compilation-layout${singleSession ? " rule-compilation-layout--single" : ""}`}
      >
        {!singleSession && (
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
                                sourceCursor: undefined,
                                table: undefined,
                                row: undefined,
                              })
                            }
                          >
                            {sessionLabel(item)}
                          </Button>
                        </li>
                      ))}
                    </ul>
                    {!value.items.length && <Empty description="暂无编制会话" />}
                    <Button
                      disabled={!listCursor}
                      onClick={() => update({ listCursor: undefined })}
                    >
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
        )}
        <main className="rule-compilation-main">
          <SystemReadView title="编制会话" state={sessionRead.state} onRetry={sessionRead.reload}>
            {() =>
              !session ? (
                <p>选择会话或新建编制。</p>
              ) : (
                <div className="rule-compilation-summary">
                  <div className="rule-compilation-card__header">
                    <strong>{sessionLabel(session.session)}</strong>
                    {revision && (
                      <Tag
                        color={
                          revision.status !== "ready"
                            ? "red"
                            : isHistoricalDraft
                              ? "default"
                              : blocked
                                ? "orange"
                                : "blue"
                        }
                      >
                        {revision.status !== "ready"
                          ? "编制失败"
                          : isHistoricalDraft
                            ? fullyPublished
                              ? "已发布 · 原稿只读"
                              : "历史版本 · 只读"
                            : blocked
                              ? "草稿已生成 · 发布受阻"
                              : "草稿已生成"}
                      </Tag>
                    )}
                  </div>
                  {headerData && (
                    <p className="rule-compilation-counts">
                      规则 {headerData.counts.members} · 条款 {headerData.counts.clauses} · 来源{" "}
                      {headerData.counts.sources} · 缺项 {headerData.counts.issues}
                    </p>
                  )}
                  {headerData?.counts.clauses === 0 && (
                    <div className="rf-guide-bar rf-guide-bar--warn" role="status">
                      <span>当前修订没有可核对条款，先补充条款清单并重新编制，再发布。</span>
                    </div>
                  )}
                  {draftRef && isHistoricalDraft && (
                    <div
                      className="rf-guide-bar rf-guide-bar--muted"
                      role="status"
                      data-draft-readonly="true"
                    >
                      <span>
                        {fullyPublished ? "本稿全部范围已发布。" : "当前查看的是历史草稿。"}
                      </span>
                    </div>
                  )}
                  {draftRef && !isHistoricalDraft && (
                    <p className="rule-compilation-counts">
                      正在查看当前草稿 · 修订 {draftRef.versionId}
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
                    <Space wrap>
                      <Button
                        onClick={() =>
                          update({
                            draft: revision.reference.entityId,
                            draftVersion: revision.reference.versionId,
                            cursor: undefined,
                            source: undefined,
                            sourceCursor: undefined,
                            table: undefined,
                            row: undefined,
                          })
                        }
                      >
                        查看最近草稿
                      </Button>
                      {canPublish && !isHistoricalDraft && (
                        <Button
                          type="primary"
                          disabled={!canConfirmPublish}
                          onClick={() => {
                            setSelectedScopeValues([]);
                            setSelectedScoring([]);
                            update({ publishCursor: undefined });
                            setPublishReason("");
                            setShowConfirm(true);
                          }}
                        >
                          确认发布
                        </Button>
                      )}
                      {!isHistoricalDraft && (blocked || needsReview) && (
                        <Button
                          type="link"
                          onClick={() =>
                            update({
                              section: needsReview ? "issues" : "findings",
                              cursor: undefined,
                            })
                          }
                        >
                          {needsReview ? "核对缺项" : "查看阻断原因"}
                        </Button>
                      )}
                      {session.agentTaskRef && (
                        <a
                          className="rf-btn rf-btn--sm"
                          href={projectPath(workTaskPath(session.agentTaskRef.reference))}
                        >
                          查看编制任务
                        </a>
                      )}
                      {session.workflowRunRef && assistant && (
                        <Button
                          disabled={!!assistant.pending}
                          onClick={() =>
                            assistant.openWork({
                              kind: "standalone",
                              ref: session.workflowRunRef!.reference,
                            })
                          }
                        >
                          查看本次工作
                        </Button>
                      )}
                    </Space>
                  )}
                </div>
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
          <div
            className={sourceId ? "rf-compare-grid" : undefined}
            data-compare-layout={sourceId ? "split" : "single"}
          >
            <div style={{ minWidth: 0 }}>
              <SystemReadView title="工程规则正文" state={body.state} onRetry={body.reload}>
                {(value) =>
                  !value ? (
                    <p>尚无草稿。</p>
                  ) : value.kind === "draft" &&
                    value.data.section !== "header" &&
                    value.data.items.length === 0 ? (
                    <CompilationDraftEmptyState section={value.data.section} />
                  ) : value.kind === "draft" ? (
                    value.data.section === "members" ? (
                      value.data.items.map((member) => (
                        <RuleMemberBody
                          key={member.ruleId}
                          member={member}
                          labels={labels}
                          sourceSegments={sourceSegments}
                          onOpenSource={openSource}
                        />
                      ))
                    ) : value.data.section === "clauses" ? (
                      value.data.items.map((clause) => (
                        <RuleClauseBody
                          key={clause.clauseId}
                          clause={clause}
                          labels={labels}
                          onOpenSource={openSource}
                        />
                      ))
                    ) : value.data.section === "sources" ? (
                      value.data.items.map((item) => (
                        <section key={item.sourceId}>
                          <Button
                            onClick={() => openSource(item.sourceId, sourceSegments[item.sourceId])}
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
                        <section className="rule-compilation-issue" key={issue.issueId}>
                          <div className="rule-compilation-card__header">
                            <strong>{ISSUE_REASON_LABELS[issue.reason]}</strong>
                            <Tag>
                              {issue.status === "open" &&
                              issue.scopeIds.every((id) => published.has(id))
                                ? "发布时已解决"
                                : ISSUE_STATUS_LABELS[issue.status]}
                            </Tag>
                          </div>
                          <p>{issue.description}</p>
                          {canPublish &&
                            !isHistoricalDraft &&
                            revision?.status === "ready" &&
                            issue.status === "open" &&
                            issue.reason === "missing-input" &&
                            issue.scopeIds.some((id) => remaining.get(id) != null) && (
                              <Checkbox
                                checked={reviewed.some((item) => item.issueId === issue.issueId)}
                                onChange={({ target }) =>
                                  setReviewed((items) =>
                                    target.checked
                                      ? [
                                          ...items,
                                          { issueId: issue.issueId, scopeIds: issue.scopeIds },
                                        ]
                                      : items.filter((item) => item.issueId !== issue.issueId),
                                  )
                                }
                              >
                                已核对补充依据，随发布解决
                              </Checkbox>
                            )}
                          {issue.resolution && <p>处理结果 {issue.resolution}</p>}
                          <TechnicalDetails
                            items={[
                              { label: "缺项", value: issue.issueId },
                              { label: "范围", value: issue.scopeIds.join("、") },
                            ]}
                          />
                        </section>
                      ))
                    ) : value.data.section === "scopes" ? (
                      value.data.items.map((scope) => (
                        <section key={scope.scopeId}>
                          {frozenScopeLabel(scope, labels)} ·{" "}
                          {scope.purposes
                            .map(
                              (purpose) => PURPOSES.find((item) => item.value === purpose)?.label,
                            )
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
                        <section key={index}>
                          <p>
                            {compilationFindingLabels[finding.code] ?? finding.code} ·{" "}
                            {scopeNames(finding.scopeIds, labels)}
                          </p>
                          <TechnicalDetails items={[{ label: "校验位置", value: finding.path }]} />
                        </section>
                      ))
                    ) : value.data.section === "configuration" ? (
                      value.data.items.map((ref) => (
                        <section key={text(ref.reference)}>
                          配置版本
                          <TechnicalDetails
                            items={[{ label: "发布", value: text(ref.reference) }]}
                          />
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
                  ) : value.kind === "coverage" && value.items.length === 0 ? (
                    <CompilationDraftEmptyState section="coverage" />
                  ) : value.kind === "coverage" ? (
                    value.items.map((item) => (
                      <div key={item.coverageId}>
                        <CompilationCoverageBody coverage={item} labels={labels} />
                        <Button
                          onClick={() => openSource(item.sourceId, sourceSegments[item.sourceId])}
                        >
                          来源
                        </Button>
                      </div>
                    ))
                  ) : value.kind === "diff" && value.items.length === 0 ? (
                    <CompilationDraftEmptyState section="diff" />
                  ) : value.kind === "diff" ? (
                    value.items.map((item) => (
                      <CompilationDiffBody
                        key={`${item.kind}/${item.key}`}
                        entry={item}
                        labels={labels}
                        sourceSegments={sourceSegments}
                        onOpenSource={openSource}
                      />
                    ))
                  ) : value.kind === "impacts" && value.items.length === 0 ? (
                    <CompilationDraftEmptyState section="impacts" />
                  ) : value.kind === "impacts" ? (
                    value.items.map((item) => (
                      <section key={item.reference.entityId}>
                        <Tag>
                          {
                            {
                              notice: "提示",
                              "new-preparation": "待准备",
                              "in-flight": "在途阻断",
                            }[item.severity]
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
              <Space style={{ marginTop: 12 }}>
                <Button disabled={!cursor} onClick={() => update({ cursor: undefined })}>
                  回到开头
                </Button>
                <Button disabled={!nextCursor} onClick={() => update({ cursor: nextCursor })}>
                  下一页
                </Button>
              </Space>
            </div>
            {sourceId ? (
              <aside className="rf-source-pane" aria-label="来源原文对照">
                <div className="rule-compilation-source-header">
                  <h3>来源原文对照 · {labels.sources?.[sourceId] ?? "资料名称暂不可读"}</h3>
                  <Button
                    size="small"
                    onClick={() => {
                      setSourceEvidence(undefined);
                      update({
                        source: undefined,
                        sourceCursor: undefined,
                        table: undefined,
                        row: undefined,
                      });
                    }}
                  >
                    关闭对照
                  </Button>
                </div>
                <div className="rule-compilation-source-body">
                  <SystemReadView title="来源正文" state={source.state} onRetry={source.reload}>
                    {(value) => {
                      if (value?.kind !== "source") return null;
                      return (
                        <>
                          {value.content && <p className="rf-source-quote">{value.content}</p>}
                          <div ref={sourceContent}>
                            <SourceDocumentContent
                              blocks={value.blocks}
                              {...(highlightedSegment
                                ? { highlightSegmentId: highlightedSegment }
                                : {})}
                              onMoreTable={(table, row) =>
                                update({ table, row: String(row), sourceCursor: undefined })
                              }
                            />
                          </div>
                          <Space style={{ marginTop: 10 }}>
                            <Button
                              size="small"
                              disabled={
                                !params.get("sourceCursor") && !activeSourceEvidence?.exactSegmentId
                              }
                              onClick={() => {
                                setSourceEvidence(undefined);
                                update({
                                  sourceCursor: undefined,
                                  table: undefined,
                                  row: undefined,
                                });
                              }}
                            >
                              回到开头
                            </Button>
                            <Button
                              size="small"
                              disabled={!value.nextCursor}
                              onClick={() => update({ sourceCursor: value.nextCursor })}
                            >
                              下一页来源
                            </Button>
                          </Space>
                        </>
                      );
                    }}
                  </SystemReadView>
                </div>
              </aside>
            ) : null}
          </div>
        </main>
      </div>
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
                  适用区段（可多选）
                  <Select
                    mode="multiple"
                    value={scopeIds}
                    onChange={setScopeIds}
                    aria-label="空间范围"
                    options={currentSpaces.map((scope) => ({
                      value: text(scope.spatialScopeRef.reference),
                      label: spatialRevisionSelectionLabel(scope),
                    }))}
                  />
                </label>
                <WorkspacePageMore
                  nextCursor={spatialDirectory.nextCursor}
                  loading={spatialDirectory.loadingMore}
                  error={spatialDirectory.moreError}
                  onLoad={spatialDirectory.loadMore}
                  label="加载更多区段"
                />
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
                {value.processModelReleaseRef && (
                  <>
                    <p>
                      当前工序模型
                      {value.process?.body.definitionType === "process-model" &&
                        ` · ${value.process.body.nodes.length} 道工序`}
                    </p>
                    <TechnicalDetails
                      items={[
                        {
                          label: "工序模型发布",
                          value: text(value.processModelReleaseRef.reference),
                        },
                      ]}
                    />
                  </>
                )}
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
                <p>
                  自动纳入所选范围内的<a href={projectPath("/projects/documents")}>工程资料</a>
                  和已采用规范。缺少原文权限时，请联系项目管理员授权。
                </p>
                <label>
                  补充参考资料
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
                  requiredPermission={{
                    kind: "business",
                    actions: ["submit-rule-and-knowledge-revision"],
                  }}
                  availability={
                    confirmationScope &&
                    value.processModelReleaseRef &&
                    value.process &&
                    scopeIds.length &&
                    selectedSpatialScopes.length === scopeIds.length &&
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
                      processModelReleaseRef: value.processModelReleaseRef,
                      scopes,
                      selectedReferenceMaterialIds: referenceIds,
                      ...(supplement.trim()
                        ? {
                            userSupplements: [
                              { sourceId: `user-${randomId()}`, content: supplement },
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
                            `${currentSpaces.find((item) => text(item.spatialScopeRef.reference) === text(ref.reference))?.name ?? text(ref.reference)} · ${nodeIds.map((id) => (value.process?.body.definitionType === "process-model" ? (value.process.body.nodes.find((node) => node.nodeId === id)?.processKind ?? id) : id)).join("、")} · ${purposes.map((purpose) => PURPOSES.find((item) => item.value === purpose)?.label).join("、")}`,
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
        <div style={{ display: "grid", gap: 16 }}>
          {" "}
          <strong>发布范围</strong>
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
                      label:
                        frozenScopeLabel(scope, labels) +
                        (published.has(scope.scopeId) ? " · 已发布" : ""),
                      disabled: !eligible(scope.scopeId),
                    }))}
                  />
                  {value.data.nextCursor && (
                    <Button
                      onClick={() =>
                        update({
                          publishCursor:
                            value.data.section === "scopes" ? value.data.nextCursor : undefined,
                        })
                      }
                    >
                      下一批范围
                    </Button>
                  )}
                </>
              )
            }
          </SystemReadView>
          {!!revision?.scoringCandidateArtifacts?.length && (
            <Checkbox.Group
              value={selectedScoring}
              onChange={(ids) => setSelectedScoring(ids.map(String))}
              options={revision.scoringCandidateArtifacts.map((candidate, index) => ({
                value: text(candidate.artifactRef.reference),
                label: `同时发布评分候选 ${index + 1}`,
              }))}
            />
          )}
          <label>
            {resolvedIssueIds.length
              ? `发布及处理理由（本次解决 ${resolvedIssueIds.length} 项）`
              : "发布理由"}
            <Input.TextArea
              value={publishReason}
              maxLength={4000}
              onChange={(event) => setPublishReason(event.target.value)}
            />
          </label>
          <ConfirmButton
            label="确认发布"
            scope={confirmationScope}
            requiredPermission={{ kind: "business", actions: ["publish-deactivate-and-rollback"] }}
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
              header.state.value.data.section === "header" &&
              header.state.value.data.counts.clauses > 0 &&
              publishReason.trim() &&
              publishScopes.length &&
              publishScopes.every(eligible)
                ? { kind: "allowed" }
                : { kind: "blocked", reasons: [{ code: "publication-selection-required" }] }
            }
            intentRevision={JSON.stringify([
              session?.session.revision,
              draftRef,
              publishScopes,
              publishArtifacts,
              resolvedIssueIds,
              publishReason,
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
                    publishReason,
                    reviewed,
                  ),
                ),
                resolvedIssueIds.length
                  ? `发布选中范围与规则，解决 ${resolvedIssueIds.length} 项缺项`
                  : "发布选中范围与规则",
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
        </div>
      </Modal>
    </div>
  );
}
