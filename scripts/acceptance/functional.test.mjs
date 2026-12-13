import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it } from "vitest";

import {
  FunctionalAcceptanceConfigV1Schema,
  readFunctionalAcceptanceReportV1,
  requiredReferencesOfV1,
  runFunctionalAcceptance,
  terminalStatusOfV1,
  typedWaitingOfV1,
} from "./functional.mjs";
import { operationIdFor } from "./synthetic.mjs";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const PACK_DIR = join(REPO_ROOT, "references", "acceptance", "synthetic-v1");
const tempRoots = [];
const tempDir = () => {
  const path = mkdtempSync(join(tmpdir(), "riskflow-functional-"));
  tempRoots.push(path);
  return path;
};
afterEach(() => {
  while (tempRoots.length > 0) rmSync(tempRoots.pop(), { recursive: true, force: true });
});

const detailQuery = operationIdFor("query", "agent-task.read");
const resultReadQuery = operationIdFor("query", "projection.result-read");
const runReadQuery = operationIdFor("query", "risk-identification.run-read");
const assessmentRunReadQuery = operationIdFor("query", "risk-assessment.read");
const workflowRunRef = {
  kind: "workflow-run",
  reference: { entityId: "workflow-1", versionId: "1" },
};
const validConfig = () => ({
  schemaVersion: "1",
  runConfigFile: "run-config.json",
  observations: [
    {
      stepId: "start-task",
      operationId: detailQuery,
      payload: {
        kind: "detail",
        agentTaskRef: { kind: "agent-task", reference: { entityId: "task-1", versionId: "1" } },
      },
      expectedTerminalStatus: "completed",
      requiredReferences: [["resultRef", "formalResultRef"]],
    },
  ],
  pollIntervalMs: 1000,
  timeoutMs: 30_000,
  maxQueries: 10,
});

describe("功能验收配置契约", () => {
  it("接受有界的正式 Agent 任务详情观察配置", () => {
    expect(FunctionalAcceptanceConfigV1Schema.safeParse(validConfig()).success).toBe(true);
  });

  it.each(["submitted", "running", "waiting", "failed", "cancelled", "rejected", "succeeded"])(
    "拒绝非成功终态 %s",
    (expectedTerminalStatus) => {
      const config = validConfig();
      config.observations[0].expectedTerminalStatus = expectedTerminalStatus;
      expect(FunctionalAcceptanceConfigV1Schema.safeParse(config).success).toBe(false);
    },
  );

  it("拒绝缺少观察的配置、重复步骤和无界参数", () => {
    expect(
      FunctionalAcceptanceConfigV1Schema.safeParse({ ...validConfig(), observations: [] }).success,
    ).toBe(false);
    const duplicate = validConfig();
    duplicate.observations.push({ ...duplicate.observations[0] });
    expect(FunctionalAcceptanceConfigV1Schema.safeParse(duplicate).success).toBe(false);
    expect(
      FunctionalAcceptanceConfigV1Schema.safeParse({ ...validConfig(), maxQueries: Infinity })
        .success,
    ).toBe(false);
  });
});

describe("正式查询目标终态定位", () => {
  it("评估详情分开运行身份与状态版本，只有同次正式结果可证明完成", () => {
    const operation = operationIdFor("query", "risk-assessment.read");
    const payload = { operation: "run-read", workflowRunRef };
    const result = {
      kind: "run-read",
      runRef: workflowRunRef,
      stateVersion: { entityId: workflowRunRef.reference.entityId, versionId: "later-state" },
      status: "completed",
      resultRefs: [ref("stage-result", "stage-1"), ref("risk-flow-run-result", "result-1")],
    };
    expect(terminalStatusOfV1(operation, payload, result, { workflowRunRef })).toBe("completed");
    expect(
      requiredReferencesOfV1(result, [["resultRefs", 1]], operation, { workflowRunRef }),
    ).toEqual({ "resultRefs.1": result.resultRefs[1] });
    expect(
      requiredReferencesOfV1(result, [["resultRefs", 0]], operation, { workflowRunRef }),
    ).toBeNull();
    const path = [["resultRefs", { kind: "risk-flow-run-result" }]];
    for (const resultRefs of [result.resultRefs, [...result.resultRefs].reverse()]) {
      expect(
        requiredReferencesOfV1({ ...result, resultRefs }, path, operation, { workflowRunRef }),
      ).toEqual({ "resultRefs.[kind=risk-flow-run-result]": result.resultRefs[1] });
    }
    for (const resultRefs of [[], [...result.resultRefs, ref("risk-flow-run-result", "other")]]) {
      expect(
        requiredReferencesOfV1({ ...result, resultRefs }, path, operation, { workflowRunRef }),
      ).toBeNull();
    }
    expect(
      requiredReferencesOfV1(
        result,
        [
          ["resultRefs", 0],
          ["resultRefs", 1],
        ],
        operation,
        {
          workflowRunRef,
        },
      ),
    ).toBeNull();
    for (const reference of [
      { ...workflowRunRef.reference, entityId: "other-run" },
      { ...workflowRunRef.reference, versionId: "wrong-version" },
    ]) {
      const changed = { ...result, runRef: { ...workflowRunRef, reference } };
      expect(terminalStatusOfV1(operation, payload, changed, { workflowRunRef })).toBeUndefined();
      expect(
        requiredReferencesOfV1(changed, [["resultRefs", 1]], operation, { workflowRunRef }),
      ).toBeNull();
    }
  });
  it("只读取 Agent 任务 detail Schema 的 summary.status", () => {
    expect(
      terminalStatusOfV1(
        detailQuery,
        { kind: "detail" },
        {
          kind: "detail",
          summary: { status: "completed", agentTaskRef: agentTaskRef("data-cleaning") },
          history: { status: "running" },
        },
        { agentTaskRef: agentTaskRef("data-cleaning") },
      ),
    ).toBe("completed");
    expect(
      terminalStatusOfV1(
        detailQuery,
        { kind: "detail" },
        {
          kind: "list",
          items: [{ status: "completed" }],
        },
      ),
    ).toBeUndefined();
  });

  it("不会把列表子项、历史或其他 query 的嵌套 status 当作目标终态", () => {
    expect(
      terminalStatusOfV1(
        detailQuery,
        { kind: "list" },
        {
          kind: "list",
          items: [{ status: "completed" }],
        },
      ),
    ).toBeUndefined();
    expect(
      terminalStatusOfV1(
        operationIdFor("query", "risk-identification.run-read"),
        {},
        {
          status: "completed",
          history: { status: "completed" },
        },
      ),
    ).toBeUndefined();
  });

  it("projection run-view 只取同次 start 回执对应的唯一 run-summary", () => {
    const payload = {
      queryResultRef: { kind: "query-result", reference: { entityId: "query-1", versionId: "1" } },
    };
    const page = {
      kind: "page",
      queryType: "run-view",
      items: [
        {
          kind: "run-summary",
          workflowRunRef,
          status: "completed",
          latestResultRef: ref("risk-assessment-record", "assessment-1"),
        },
        {
          kind: "run-summary",
          workflowRunRef: {
            kind: "workflow-run",
            reference: { entityId: "child-1", versionId: "1" },
          },
          status: "running",
        },
      ],
    };
    expect(terminalStatusOfV1(resultReadQuery, payload, page, { workflowRunRef })).toBe(
      "completed",
    );
    expect(
      requiredReferencesOfV1(page, [["items", 0, "latestResultRef"]], resultReadQuery, {
        workflowRunRef,
      }),
    ).toEqual({ "items.0.latestResultRef": ref("risk-assessment-record", "assessment-1") });
    expect(
      requiredReferencesOfV1(page, [["items", 1, "latestResultRef"]], resultReadQuery, {
        workflowRunRef,
      }),
    ).toBeNull();
    expect(
      terminalStatusOfV1(resultReadQuery, payload, page, {
        workflowRunRef: {
          kind: "workflow-run",
          reference: { entityId: "missing", versionId: "1" },
        },
      }),
    ).toBeUndefined();
    expect(
      terminalStatusOfV1(
        resultReadQuery,
        payload,
        {
          ...page,
          items: [page.items[0], page.items[0]],
        },
        { workflowRunRef },
      ),
    ).toBeUndefined();
  });

  it("risk-identification.run-read 只接受与 start 回执相同的 runRef", () => {
    const payload = { runRef: workflowRunRef };
    expect(
      terminalStatusOfV1(
        runReadQuery,
        payload,
        {
          kind: "run-read",
          runRef: workflowRunRef,
          status: "completed",
          history: { status: "running" },
        },
        { workflowRunRef },
      ),
    ).toBe("completed");
    expect(
      terminalStatusOfV1(
        runReadQuery,
        payload,
        {
          kind: "run-read",
          runRef: {
            ...workflowRunRef,
            reference: { ...workflowRunRef.reference, entityId: "other" },
          },
          status: "completed",
        },
        { workflowRunRef },
      ),
    ).toBeUndefined();
  });

  it("要求目标终态之外还必须有正式业务结果引用", () => {
    const frozenInputRef = {
      kind: "content-artifact",
      reference: { entityId: "artifact-1", versionId: "1" },
    };
    const formalResultRef = ref("response-recommendation", "recommendation-1");
    const result = {
      kind: "detail",
      resultRef: agentTaskCompletedResult("response-recommendation", { formalResultRef }),
    };
    expect(
      requiredReferencesOfV1(result, [["resultRef", "formalResultRef"]], detailQuery, {
        agentTaskRef: result.resultRef.agentTaskRef,
      }),
    ).toEqual({ "resultRef.formalResultRef": formalResultRef });
    expect(
      requiredReferencesOfV1(
        { kind: "detail", summary: { frozenInputRef } },
        [["summary", "frozenInputRef"]],
        detailQuery,
      ),
    ).toBeNull();
  });

  it.each([
    ["data-cleaning", "incrementRef", "content-artifact", "cleaning-1"],
    ["knowledge-authoring", "incrementRef", "content-artifact", "authoring-1"],
    ["knowledge-authoring", "candidateRef", "knowledge-revision", "revision-1"],
    ["retrieval-review", "incrementRef", "retrieval-artifact-set", "retrieval-1"],
    ["response-recommendation", "candidateRef", "recommendation-candidate", "candidate-1"],
    ["response-recommendation", "formalResultRef", "response-recommendation", "recommendation-1"],
    ["calibration-suggestion", "candidateRef", "calibration-suggestion", "suggestion-candidate-1"],
    ["calibration-suggestion", "formalResultRef", "calibration-suggestion", "suggestion-1"],
  ])("接受 %s 任务已完成的 %s 正式产出引用", (taskType, field, refKind, entityId) => {
    const outputRef = ref(refKind, entityId);
    const result = {
      kind: "detail",
      resultRef: agentTaskCompletedResult(taskType, { [field]: outputRef }),
    };
    expect(
      requiredReferencesOfV1(result, [["resultRef", field]], detailQuery, {
        agentTaskRef: result.resultRef.agentTaskRef,
      }),
    ).toEqual({ [`resultRef.${field}`]: outputRef });
  });

  it("Agent 任务引用类型错配、主产出并存或只有辅助引用都不算完成证明", () => {
    const cases = [
      // retrieval-review 的 incrementRef 必须是检索工件集，内容工件 kind 与任务类型错配。
      agentTaskCompletedResult("retrieval-review", {
        incrementRef: ref("content-artifact", "artifact-1"),
      }),
      // 主产出互斥：同时候选与正式结果不符合契约。
      agentTaskCompletedResult("response-recommendation", {
        candidateRef: ref("recommendation-candidate", "candidate-1"),
        formalResultRef: ref("response-recommendation", "recommendation-1"),
      }),
      // 只有校验引用，不构成完成证明。
      agentTaskCompletedResult("data-cleaning", {
        validationRef: ref("validation-snapshot", "validation-1"),
      }),
    ];
    for (const resultRef of cases) {
      const result = { kind: "detail", resultRef };
      for (const field of ["incrementRef", "candidateRef", "formalResultRef", "validationRef"]) {
        expect(
          requiredReferencesOfV1(result, [["resultRef", field]], detailQuery, {
            agentTaskRef: resultRef.agentTaskRef,
          }),
        ).toBeNull();
      }
    }
  });

  it("Agent 任务未完成时不接受任何主产出引用", () => {
    const result = {
      kind: "detail",
      resultRef: {
        kind: "agent-task-result",
        reference: ref("agent-task-result", "result-1").reference,
        status: "failed",
        agentTaskRef: agentTaskRef("data-cleaning"),
        errorRef: ref("workflow-error", "error-1"),
      },
    };
    expect(
      requiredReferencesOfV1(result, [["resultRef", "formalResultRef"]], detailQuery),
    ).toBeNull();
  });

  it("Agent和识别主产出混入辅助路径时整组拒绝", () => {
    const task = agentTaskRef("data-cleaning");
    const result = {
      kind: "detail",
      resultRef: agentTaskCompletedResult("data-cleaning", {
        incrementRef: ref("content-artifact", "cleaning-1"),
      }),
    };
    expect(
      requiredReferencesOfV1(
        result,
        [
          ["resultRef", "incrementRef"],
          ["resultRef", "agentTaskRef"],
        ],
        detailQuery,
        { agentTaskRef: task },
      ),
    ).toBeNull();
    const run = {
      kind: "run-read",
      runRef: workflowRunRef,
      acceptedRiskRecordRefs: [ref("standardized-risk-record", "risk-1")],
    };
    expect(
      requiredReferencesOfV1(run, [["acceptedRiskRecordRefs", 0], ["runRef"]], runReadQuery, {
        workflowRunRef,
      }),
    ).toBeNull();
  });

  it("缺少目标身份或混入其它 Agent 任务的结果时不能证明本次完成", () => {
    const expected = agentTaskRef("data-cleaning");
    const other = { ...expected, reference: { entityId: "other-task", versionId: "1" } };
    const result = {
      kind: "detail",
      summary: { status: "completed", agentTaskRef: expected },
      resultRef: {
        ...agentTaskCompletedResult("data-cleaning", {
          incrementRef: ref("content-artifact", "cleaning-1"),
        }),
        agentTaskRef: other,
      },
    };
    expect(terminalStatusOfV1(detailQuery, { kind: "detail" }, result)).toBeUndefined();
    expect(
      terminalStatusOfV1(
        detailQuery,
        { kind: "detail" },
        {
          kind: "detail",
          summary: {
            status: "completed",
          },
        },
      ),
    ).toBeUndefined();
    expect(
      requiredReferencesOfV1(result, [["resultRef", "incrementRef"]], detailQuery, {
        agentTaskRef: expected,
      }),
    ).toBeNull();
  });

  it("projection run-view 只接受归属本次 run 的 report-fact 引用", () => {
    const otherRunRef = {
      kind: "workflow-run",
      reference: { entityId: "child-1", versionId: "1" },
    };
    const factRef = ref("risk-assessment-record", "assessment-1");
    const page = {
      kind: "page",
      queryType: "run-view",
      items: [
        {
          kind: "run-summary",
          workflowRunRef,
          status: "completed",
          latestResultRef: ref("risk-assessment-record", "assessment-1"),
        },
        { kind: "report-fact", workflowRunRef, factRef },
        {
          kind: "report-absence",
          workflowRunRef,
          tailKind: "response",
          reasonCode: "no-response-candidate",
          lastEstablishedRef: ref("risk-assessment-record", "assessment-1"),
        },
        {
          kind: "report-fact",
          workflowRunRef: otherRunRef,
          factRef: ref("warning-record", "warning-1"),
        },
      ],
    };
    expect(
      requiredReferencesOfV1(page, [["items", 1, "factRef"]], resultReadQuery, { workflowRunRef }),
    ).toEqual({ "items.1.factRef": factRef });
    // report-absence 的 lastEstablishedRef 不冒充正式业务事实。
    expect(
      requiredReferencesOfV1(page, [["items", 2, "lastEstablishedRef"]], resultReadQuery, {
        workflowRunRef,
      }),
    ).toBeNull();
    // 其它 run 的 report-fact 不能作为本次 run 的证据。
    expect(
      requiredReferencesOfV1(page, [["items", 3, "factRef"]], resultReadQuery, { workflowRunRef }),
    ).toBeNull();
    // 混入其它 run 的行时整组拒绝。
    expect(
      requiredReferencesOfV1(
        page,
        [
          ["items", 0, "latestResultRef"],
          ["items", 3, "factRef"],
        ],
        resultReadQuery,
        { workflowRunRef },
      ),
    ).toBeNull();
  });

  it("projection report-fact 必须落在已成立的业务事实引用上", () => {
    const page = {
      kind: "page",
      queryType: "run-view",
      items: [
        { kind: "run-summary", workflowRunRef, status: "completed" },
        {
          kind: "report-fact",
          workflowRunRef,
          factRef: ref("audit-trail", "audit-1"),
        },
      ],
    };
    expect(
      requiredReferencesOfV1(page, [["items", 1, "factRef"]], resultReadQuery, { workflowRunRef }),
    ).toBeNull();
  });
});

describe("typed waiting 责任归类", () => {
  const identificationPayload = { runRef: workflowRunRef };
  const runWaiting = (waitingRef) => ({
    kind: "run-read",
    runRef: workflowRunRef,
    status: "waiting",
    waitingRef,
  });

  it("业务准备只在明确缺人工审核时归为人工，并始终保留准备引用", () => {
    const base = {
      kind: "business-preparation",
      stage: "I1",
      preparationRef: workflowRunRef,
    };
    expect(
      typedWaitingOfV1(
        runReadQuery,
        identificationPayload,
        runWaiting({ ...base, missingKinds: ["materials", "human-review"] }),
        { workflowRunRef },
      ),
    ).toEqual({
      kind: "business-preparation",
      reference: workflowRunRef,
      requiresHuman: true,
    });
    expect(
      typedWaitingOfV1(
        runReadQuery,
        identificationPayload,
        runWaiting({ ...base, missingKinds: ["materials", "knowledge"] }),
        { workflowRunRef },
      ),
    ).toEqual({
      kind: "business-preparation",
      reference: workflowRunRef,
      requiresHuman: false,
    });
  });

  it("识别与评估运行只接受同一正式运行的 typed waiting", () => {
    const waitingRef = {
      kind: "knowledge-preparation",
      knowledgePreparationTaskRef: ref("knowledge-preparation-task", "preparation-1"),
    };
    const envelope = { kind: "waiting", workflowRunRef, waiting: waitingRef };
    expect(
      typedWaitingOfV1(runReadQuery, identificationPayload, envelope, { workflowRunRef }),
    ).toMatchObject({ kind: "knowledge-preparation", requiresHuman: false });
    expect(typedWaitingOfV1(runReadQuery, identificationPayload, envelope, {})).toBeNull();
    expect(
      typedWaitingOfV1(runReadQuery, identificationPayload, runWaiting(waitingRef), {
        workflowRunRef,
      }),
    ).toEqual({
      kind: "knowledge-preparation",
      reference: waitingRef.knowledgePreparationTaskRef,
      requiresHuman: false,
    });
    expect(
      typedWaitingOfV1(
        assessmentRunReadQuery,
        { operation: "run-read", workflowRunRef },
        runWaiting({
          kind: "human-decision",
          routeDecisionRef: ref("route-decision", "route-1"),
          responseRecommendationRef: ref("response-recommendation", "recommendation-1"),
          spatialScopeRef: ref("spatial-scope", "scope-1"),
        }),
        { workflowRunRef },
      ),
    ).toMatchObject({ kind: "human-decision", requiresHuman: true });
    for (const operationId of [runReadQuery, assessmentRunReadQuery]) {
      expect(
        typedWaitingOfV1(
          operationId,
          operationId === assessmentRunReadQuery
            ? { operation: "run-read", workflowRunRef }
            : identificationPayload,
          {
            ...runWaiting(waitingRef),
            runRef: {
              ...workflowRunRef,
              reference: { ...workflowRunRef.reference, entityId: "other-run" },
            },
          },
          { workflowRunRef },
        ),
      ).toBeNull();
    }
    expect(
      typedWaitingOfV1(
        runReadQuery,
        identificationPayload,
        { kind: "run-read" },
        { workflowRunRef },
      ),
    ).toBeNull();
  });

  it("Agent detail waiting 是人工确认，只透传同一任务的正式提案引用", () => {
    const task = agentTaskRef("data-cleaning");
    const detail = agentTaskWaitingDetail(task);
    expect(
      typedWaitingOfV1(detailQuery, { kind: "detail", agentTaskRef: task }, detail, {
        agentTaskRef: task,
      }),
    ).toEqual({
      kind: "user-confirmation",
      reference: detail.currentProposal.commandProposalRef,
      requiresHuman: true,
    });
    expect(
      typedWaitingOfV1(
        detailQuery,
        { kind: "detail", agentTaskRef: task },
        agentTaskWaitingDetail(task, {
          ...task,
          reference: { ...task.reference, entityId: "proposal-task" },
        }),
        { agentTaskRef: task },
      ),
    ).toEqual({ kind: "user-confirmation", reference: undefined, requiresHuman: true });
    expect(
      typedWaitingOfV1(detailQuery, { kind: "detail", agentTaskRef: task }, detail, {
        agentTaskRef: {
          ...task,
          reference: { ...task.reference, entityId: "other-task" },
        },
      }),
    ).toBeNull();
  });
});

const ref = (kind, entityId) => ({ kind, reference: { entityId, versionId: "1" } });
const agentTaskRef = (taskType) => ({
  kind: "agent-task",
  reference: { entityId: "task-1", versionId: "1" },
  taskType,
  triggerMode: "embedded",
  modelDeploymentRef: ref("model-deployment", "deployment-1").reference,
  promptTemplateRef: ref("prompt-template", "template-1").reference,
  toolPolicyRef: ref("tool-policy", "tools-1").reference,
  budgetPolicyRef: ref("budget-policy", "budget-1").reference,
  incrementSchemaRef: ref("increment-schema", "schema-1").reference,
  validationPolicyRef: ref("validation-policy", "validation-1").reference,
});
const agentTaskCompletedResult = (taskType, outputs) => ({
  kind: "agent-task-result",
  reference: { entityId: "result-1", versionId: "1" },
  status: "completed",
  agentTaskRef: agentTaskRef(taskType),
  ...outputs,
});
const emptyBudgetUsage = {
  modelInvocations: 0,
  toolInvocations: 0,
  inputTokens: 0,
  outputTokens: 0,
  contextTokens: 0,
  inputBytes: 0,
  outputBytes: 0,
  candidates: 0,
  objects: 0,
  supplementarySearches: 0,
  corrections: 0,
  transientRetries: 0,
};
const agentTaskWaitingDetail = (task = agentTaskRef("data-cleaning"), proposalTask = task) => {
  const proposedAt = "2026-12-02T00:00:00.000Z";
  return {
    kind: "detail",
    summary: {
      agentTaskRef: task,
      status: "waiting",
      taskVersion: 2,
      initiatorActorId: "account-1",
      parentRunRef: workflowRunRef,
      frozenInputRef: ref("content-artifact", "input-1"),
      createdAt: "2026-12-02T00:00:00.000Z",
      updatedAt: "2026-12-02T00:00:00.000Z",
    },
    budget: {
      policy: {
        schemaVersion: "1",
        policyRef: task.budgetPolicyRef,
        modelDeploymentRef: task.modelDeploymentRef,
        promptTemplateRef: task.promptTemplateRef,
        toolPolicyRef: task.toolPolicyRef,
        maxModelInvocations: 4,
        maxToolInvocations: 8,
        maxContextTokens: 1000,
        maxInputTokens: 1000,
        maxOutputTokens: 1000,
        maxInputBytes: 4096,
        maxOutputBytes: 4096,
        maxCandidates: 1,
        maxObjects: 100,
        maxSupplementarySearches: 0,
        maxCorrections: 1,
        maxTransientRetries: 1,
        maxConcurrentActions: 1,
        maxWallClockMs: 5000,
      },
      ledger: {
        schemaVersion: "1",
        reserved: emptyBudgetUsage,
        used: emptyBudgetUsage,
        activeWallClockMs: 0,
        currentConcurrency: 0,
        ledgerVersion: 1,
        changedAt: proposedAt,
      },
    },
    actions: [],
    currentProposal: {
      commandProposalRef: {
        kind: "command-proposal",
        reference: { entityId: "proposal-1", versionId: "1" },
      },
      taskRef: proposalTask,
      targetRef: ref("content-artifact", "node-1"),
      expectedTargetVersion: { entityId: "node-1", versionId: "1" },
      expectedEffect: "update-target",
      externalEffects: [],
      proposedAt,
    },
  };
};
const workflowRef = workflowRunRef;
const runReadResult = ({ status = "completed", waitingRef, approvalSubmissionRefs = [] } = {}) => ({
  kind: "run-read",
  runRef: workflowRunRef,
  stage: "I1",
  status,
  stageEntries: [],
  workItemCoverage: [],
  mergeGroups: [],
  agentTaskRefs: [],
  approvalSubmissionRefs,
  resultCounts: {
    plannedWorkItemCount: 0,
    completedWorkItemCount: 0,
    failedWorkItemCount: 0,
    zeroResultCount: 0,
    acceptedCount: 0,
    pendingReviewCount: 0,
    rejectedCount: 0,
  },
  acceptedRiskRecordRefs: [],
  pendingReviewGroupRefs: [],
  rejectedGroupRefs: [],
  ...(waitingRef === undefined ? {} : { waitingRef }),
  startedBy: "acceptance-user",
  startedAt: "2026-12-02T00:00:00.000Z",
});
const session = () => ({
  schemaVersion: "1",
  sessionRef: { entityId: "session-1", versionId: "1" },
  accountRef: { entityId: "account-1", versionId: "1" },
  passwordChangeRequired: false,
  restricted: false,
  expiresAt: new Date(Date.now() + 60_000).toISOString(),
});

const httpFixture = ({
  runStatuses = ["completed"],
  runReadResponses = [],
  agentDetailResponses = [],
  missingFormalRef = false,
  forbidRead = false,
  hangStart = false,
} = {}) => {
  const requests = [];
  let readCount = 0;
  let runReadCount = 0;
  let agentDetailCount = 0;
  const fetchImpl = async (url, init) => {
    const target = new globalThis.URL(String(url));
    const body = init.body === undefined ? null : JSON.parse(init.body);
    requests.push({ path: target.pathname, body });
    const reply = (status, data, headers = {}) =>
      new globalThis.Response(JSON.stringify(data), {
        status,
        headers: { "content-type": "application/json", ...headers },
      });
    if (target.pathname === "/api/v1/session/login") {
      return reply(200, session(), {
        "set-cookie": "__Host-riskflow_session=fixture-secret; Path=/",
      });
    }
    if (target.pathname.endsWith("/commands/risk-assessment.initial")) {
      if (hangStart) {
        return await new Promise((_, reject) => {
          init.signal.addEventListener(
            "abort",
            () => reject(new globalThis.DOMException("aborted", "AbortError")),
            {
              once: true,
            },
          );
        });
      }
      return reply(200, { kind: "succeeded", result: { workflowRunRef, disposition: "created" } });
    }
    if (target.pathname.endsWith("/queries/projection.query")) {
      return reply(200, {
        kind: "succeeded",
        result: { queryResultRef: ref("query-result", "query-1") },
      });
    }
    if (target.pathname.endsWith("/queries/projection.result-read")) {
      if (forbidRead) return reply(403, { code: "QUERY_FORBIDDEN" });
      const status = runStatuses[Math.min(readCount, runStatuses.length - 1)];
      readCount += 1;
      const runSummary = {
        kind: "run-summary",
        workflowRunRef: workflowRef,
        status,
        entryIdentity: { entityId: "entry-1", versionId: "1" },
        auditTrailRef: ref("audit-trail", "audit-1"),
        ...(missingFormalRef
          ? {}
          : { latestResultRef: ref("risk-assessment-record", "assessment-1") }),
      };
      return reply(200, {
        kind: "succeeded",
        result: { kind: "page", queryType: "run-view", items: [runSummary] },
      });
    }
    if (target.pathname.endsWith("/queries/risk-identification.run-read")) {
      if (forbidRead) return reply(403, { code: "QUERY_FORBIDDEN" });
      const response = runReadResponses[Math.min(runReadCount, runReadResponses.length - 1)];
      runReadCount += 1;
      if (response === undefined) return reply(404, { code: "NOT_FOUND" });
      return reply(200, { kind: "succeeded", result: runReadResult(response) });
    }
    if (target.pathname.endsWith("/queries/agent-task.read")) {
      if (forbidRead) return reply(403, { code: "QUERY_FORBIDDEN" });
      const detail =
        agentDetailResponses[Math.min(agentDetailCount, agentDetailResponses.length - 1)];
      agentDetailCount += 1;
      if (detail === undefined) return reply(404, { code: "NOT_FOUND" });
      return reply(200, { kind: "succeeded", result: detail });
    }
    return reply(404, { code: "NOT_FOUND" });
  };
  return { fetchImpl, requests };
};

const integrationInputs = (
  root,
  { manual = false, observationStepId = "start-run", timeoutMs = 5_000, maxQueries = 4 } = {},
) => {
  const runConfigPath = join(root, "run-config.json");
  const baseBindings = {
    projectRevisionRef: ref("project-revision", "revision-1"),
    spatialScopeRef: ref("spatial-scope", "scope-1"),
    sourceVersionRef: ref("source-version", "source-1"),
  };
  const commands = [
    ...(manual
      ? [
          {
            stepId: "human-prerequisite",
            type: "manual",
            instruction: "Wait for the external operator",
            requiredBindings: ["externalDecisionRef"],
          },
        ]
      : []),
    {
      stepId: "start-run",
      type: "http",
      operationId: operationIdFor("command", "risk-assessment.initial"),
      unit: {
        businessSpatialScopeRef: ref("spatial-scope", "scope-1"),
        engineeringProcessRef: ref("engineering-process", "process-1"),
      },
      payload: {
        preparationSnapshotRef: ref("assessment-preparation-snapshot", "preparation-1"),
        changedInputRefs: [ref("source-version", "source-1")],
        reason: "applicability-metadata",
      },
      requestedSpatialScopeRefs: [{ $binding: "spatialScopeRef" }],
      requestedSourceVersionRefs: [{ $binding: "sourceVersionRef" }],
      captures: { workflowRunRef: ["result", "workflowRunRef"] },
    },
    {
      stepId: "projection-query",
      type: "http",
      operationId: operationIdFor("query", "projection.query"),
      payload: {
        queryType: "run-view",
        workflowRunRef: { $result: "start-run", path: ["workflowRunRef"] },
      },
      captures: { queryResultRef: ["result", "queryResultRef"] },
    },
  ];
  writeFileSync(
    runConfigPath,
    JSON.stringify({
      schemaVersion: "1",
      baseUrl: "https://functional.invalid",
      projectId: "project-1",
      loginName: "acceptance-user",
      password: "fixture-password-secret",
      timeoutMs: 10_000,
      bindings: baseBindings,
      commands,
    }),
  );
  const configPath = join(root, "functional-config.json");
  writeFileSync(
    configPath,
    JSON.stringify({
      schemaVersion: "1",
      runConfigFile: "run-config.json",
      observations: [
        {
          stepId: observationStepId,
          operationId: operationIdFor("query", "projection.result-read"),
          payload: {
            queryResultRef: { $result: "projection-query", path: ["queryResultRef"] },
          },
          expectedTerminalStatus: "completed",
          requiredReferences: [["items", 0, "latestResultRef"]],
        },
      ],
      pollIntervalMs: 5,
      timeoutMs,
      maxQueries,
    }),
  );
  return { configPath, runConfigPath };
};

const runReadAcceptanceInputs = (root, { timeoutMs = 5_000, maxQueries = 4 } = {}) => {
  const paths = integrationInputs(root, { timeoutMs, maxQueries });
  const config = JSON.parse(readFileSync(paths.configPath, "utf8"));
  config.mode = "existing-formal-references";
  config.targets = [
    {
      stepId: "start-run",
      resultRef: { workflowRunRef },
      requestedSpatialScopeRefs: [ref("spatial-scope", "scope-1")],
      requestedSourceVersionRefs: [ref("source-version", "source-1")],
    },
  ];
  config.observations = [
    {
      stepId: "start-run",
      operationId: runReadQuery,
      payload: { runRef: workflowRunRef },
      expectedTerminalStatus: "completed",
      requiredReferences: [["acceptedRiskRecordRefs", 0]],
    },
  ];
  writeFileSync(paths.configPath, JSON.stringify(config));
  return paths;
};

describe("功能验收真实 runner 行为", () => {
  it.each([
    ["completed", false, false, "PASS", undefined],
    ["waiting", false, false, "BLOCKED", "QUERY_BUDGET_EXHAUSTED"],
    ["completed", true, false, "BLOCKED", "QUERY_BUDGET_EXHAUSTED"],
    ["completed", false, true, "BLOCKED", "QUERY_FORBIDDEN"],
  ])(
    "只读既有引用观察 %s，缺引用=%s，拒权=%s",
    async (status, missing, forbidden, expected, reason) => {
      const root = tempDir();
      const { configPath } = integrationInputs(root, { maxQueries: 1 });
      const config = JSON.parse(readFileSync(configPath, "utf8"));
      config.mode = "existing-formal-references";
      config.targets = [
        {
          stepId: "start-run",
          resultRef: { workflowRunRef },
          requestedSpatialScopeRefs: [ref("spatial-scope", "scope-1")],
          requestedSourceVersionRefs: [ref("source-version", "source-1")],
        },
      ];
      config.observations[0].payload = { queryResultRef: ref("query-result", "query-1") };
      writeFileSync(configPath, JSON.stringify(config));
      const fixture = httpFixture({
        runStatuses: [status],
        missingFormalRef: missing,
        forbidRead: forbidden,
      });
      const outputDir = join(root, "read-only");
      const result = await runFunctionalAcceptance({
        packDir: PACK_DIR,
        configPath,
        outputDir,
        fetchImpl: fixture.fetchImpl,
      });
      expect(result.status).toBe(expected);
      expect(result.state.observations[0].reason).toBe(reason);
      expect(result.state.evidenceSource).toBe("existing-formal-references");
      expect(fixture.requests.map((request) => request.path)).toEqual([
        "/api/v1/session/login",
        "/api/v1/projects/project-1/queries/projection.result-read",
      ]);
      expect(existsSync(join(outputDir, "synthetic", "run.json"))).toBe(false);
    },
  );

  it("既有引用模式要求目标与观察一一对应，提交模式不接受外加目标", () => {
    const config = validConfig();
    expect(
      FunctionalAcceptanceConfigV1Schema.safeParse({
        ...config,
        mode: "existing-formal-references",
      }).success,
    ).toBe(false);
    const targets = [
      {
        stepId: "other",
        resultRef: { workflowRunRef },
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
      },
    ];
    expect(FunctionalAcceptanceConfigV1Schema.safeParse({ ...config, targets }).success).toBe(
      false,
    );
    expect(
      FunctionalAcceptanceConfigV1Schema.safeParse({
        ...config,
        mode: "existing-formal-references",
        targets,
      }).success,
    ).toBe(false);
  });

  it("异步提交后只在同一 run 终态完成且有正式结果引用时通过，并继承原授权范围", async () => {
    const root = tempDir();
    const outputDir = join(root, "output");
    integrationInputs(root);
    const fixture = httpFixture({ runStatuses: ["running", "completed"] });
    const result = await runFunctionalAcceptance({
      packDir: PACK_DIR,
      configPath: join(root, "functional-config.json"),
      outputDir,
      fetchImpl: fixture.fetchImpl,
    });
    expect(result.status).toBe("PASS");
    expect(
      fixture.requests.filter((request) => request.path.endsWith("projection.result-read")),
    ).toHaveLength(2);
    const observedRequest = fixture.requests.find((request) =>
      request.path.endsWith("projection.result-read"),
    );
    expect(observedRequest.body.requestedSpatialScopeRefs).toEqual([
      ref("spatial-scope", "scope-1"),
    ]);
    expect(observedRequest.body.requestedSourceVersionRefs).toEqual([
      ref("source-version", "source-1"),
    ]);
    const persisted = [
      "functional.json",
      "functional.md",
      "synthetic/run.json",
      "synthetic/report.md",
    ].map((path) => readFileSync(join(outputDir, path), "utf8"));
    expect(persisted.join("\n")).not.toContain("fixture-password-secret");
    expect(persisted.join("\n")).not.toContain("fixture-secret");
    expect(result.state.observations[0].references["items.0.latestResultRef"]).toEqual(
      ref("risk-assessment-record", "assessment-1"),
    );
  });

  it("遗漏已提交步骤观察时阻塞", async () => {
    const root = tempDir();
    integrationInputs(root, { observationStepId: "missing-step" });
    const result = await runFunctionalAcceptance({
      packDir: PACK_DIR,
      configPath: join(root, "functional-config.json"),
      outputDir: join(root, "output"),
      fetchImpl: httpFixture().fetchImpl,
    });
    expect(result.status).toBe("BLOCKED");
    expect(result.state.reason).toBe("SUBMITTED_STEP_WITHOUT_OBSERVATION");
  });

  it("人审前置等待与缺少正式结果引用都不能通过", async () => {
    const waitingRoot = tempDir();
    integrationInputs(waitingRoot, { manual: true });
    const waiting = await runFunctionalAcceptance({
      packDir: PACK_DIR,
      configPath: join(waitingRoot, "functional-config.json"),
      outputDir: join(waitingRoot, "output"),
      fetchImpl: httpFixture().fetchImpl,
    });
    expect(waiting.status).toBe("awaiting-human");

    const refRoot = tempDir();
    integrationInputs(refRoot, { maxQueries: 1 });
    const missing = await runFunctionalAcceptance({
      packDir: PACK_DIR,
      configPath: join(refRoot, "functional-config.json"),
      outputDir: join(refRoot, "output"),
      fetchImpl: httpFixture({ missingFormalRef: true }).fetchImpl,
    });
    expect(missing.status).toBe("BLOCKED");
    expect(missing.state.observations[0].status).not.toBe("passed");
  });

  it("知识准备 typed 等待一次读取即阻塞并保留准备任务引用", async () => {
    const root = tempDir();
    const { configPath } = runReadAcceptanceInputs(root);
    const preparationTaskRef = ref("knowledge-preparation-task", "knowledge-preparation-1");
    const fixture = httpFixture({
      runReadResponses: [
        {
          status: "waiting",
          waitingRef: {
            kind: "knowledge-preparation",
            knowledgePreparationTaskRef: preparationTaskRef,
          },
        },
      ],
    });
    const result = await runFunctionalAcceptance({
      packDir: PACK_DIR,
      configPath,
      outputDir: join(root, "output"),
      fetchImpl: fixture.fetchImpl,
    });
    expect(result.status).toBe("BLOCKED");
    expect(result.state.reason).toBe("KNOWLEDGE_PREPARATION_REQUIRED");
    expect(result.state.queryCount).toBe(1);
    expect(result.state.observations[0]).toMatchObject({
      status: "blocked",
      reason: "KNOWLEDGE_PREPARATION_REQUIRED",
      waitingKind: "knowledge-preparation",
      waitingReference: preparationTaskRef,
    });
    const persisted = readFileSync(join(root, "output", "functional.json"), "utf8");
    expect(persisted).toContain('"waitingKind": "knowledge-preparation"');
    expect(persisted).toContain(preparationTaskRef.reference.entityId);
    expect(persisted).not.toContain("fixture-secret");
  });

  it("审批等待归为人工，并保留提交引用", async () => {
    const root = tempDir();
    const { configPath } = runReadAcceptanceInputs(root);
    const approvalSubmissionRef = {
      kind: "approval-submission",
      reference: { entityId: "review-1", versionId: "1" },
      approvalPoint: "identification-acceptance",
      targetRef: ref("identification-group", "group-1"),
    };
    const fixture = httpFixture({
      runReadResponses: [
        {
          status: "waiting",
          waitingRef: { kind: "approval", approvalSubmissionRef },
          approvalSubmissionRefs: [approvalSubmissionRef],
        },
      ],
    });
    const result = await runFunctionalAcceptance({
      packDir: PACK_DIR,
      configPath,
      outputDir: join(root, "output"),
      fetchImpl: fixture.fetchImpl,
    });
    expect(result.status).toBe("awaiting-human");
    expect(result.state.queryCount).toBe(1);
    expect(result.state.observations[0]).toMatchObject({
      status: "awaiting-human",
      reason: "FORMAL_RESULT_WAITING_FOR_HUMAN",
      waitingKind: "approval",
      waitingReference: approvalSubmissionRef,
    });
  });

  it.each([
    [["materials", "human-review"], "awaiting-human", "FORMAL_RESULT_WAITING_FOR_HUMAN", 1],
    [["materials", "knowledge"], "BLOCKED", "QUERY_BUDGET_EXHAUSTED", 2],
  ])(
    "业务准备缺项 %j 按明确人工分支归类并保留准备任务",
    async (missingKinds, expectedStatus, expectedReason, expectedQueries) => {
      const root = tempDir();
      const { configPath } = runReadAcceptanceInputs(root, { maxQueries: 2 });
      const fixture = httpFixture({
        runReadResponses: [
          {
            status: "waiting",
            waitingRef: {
              kind: "business-preparation",
              stage: "I1",
              preparationRef: workflowRunRef,
              missingKinds,
            },
          },
        ],
      });
      const result = await runFunctionalAcceptance({
        packDir: PACK_DIR,
        configPath,
        outputDir: join(root, "output"),
        fetchImpl: fixture.fetchImpl,
      });
      expect(result.status).toBe(expectedStatus);
      expect(result.state.queryCount).toBe(expectedQueries);
      expect(result.state.observations[0]).toMatchObject({
        status: expectedStatus === "awaiting-human" ? "awaiting-human" : "blocked",
        reason: expectedReason,
        waitingKind: "business-preparation",
        waitingReference: workflowRunRef,
      });
    },
  );

  it("Agent detail 的真实人工确认不按查询预算耗尽", async () => {
    const root = tempDir();
    const { configPath } = runReadAcceptanceInputs(root, { maxQueries: 4 });
    const task = agentTaskRef("data-cleaning");
    const detail = agentTaskWaitingDetail(task);
    const config = JSON.parse(readFileSync(configPath, "utf8"));
    config.targets = [
      {
        stepId: "start-run",
        resultRef: { agentTaskRef: task },
        requestedSpatialScopeRefs: [ref("spatial-scope", "scope-1")],
        requestedSourceVersionRefs: [ref("source-version", "source-1")],
      },
    ];
    config.observations = [
      {
        stepId: "start-run",
        operationId: detailQuery,
        payload: { kind: "detail", agentTaskRef: task },
        expectedTerminalStatus: "completed",
        requiredReferences: [["resultRef", "incrementRef"]],
      },
    ];
    writeFileSync(configPath, JSON.stringify(config));
    const fixture = httpFixture({ agentDetailResponses: [detail] });
    const result = await runFunctionalAcceptance({
      packDir: PACK_DIR,
      configPath,
      outputDir: join(root, "output"),
      fetchImpl: fixture.fetchImpl,
    });
    expect(result.status).toBe("awaiting-human");
    expect(result.state.queryCount).toBe(1);
    expect(result.state.observations[0]).toMatchObject({
      status: "awaiting-human",
      reason: "FORMAL_RESULT_WAITING_FOR_HUMAN",
      waitingKind: "user-confirmation",
      waitingReference: detail.currentProposal.commandProposalRef,
    });
  });

  it("只有通用 waiting 状态时按查询预算继续观察，不使用人工等待归类", async () => {
    const root = tempDir();
    const { configPath } = runReadAcceptanceInputs(root, { maxQueries: 2 });
    const fixture = httpFixture({ runReadResponses: [{ status: "waiting" }] });
    const result = await runFunctionalAcceptance({
      packDir: PACK_DIR,
      configPath,
      outputDir: join(root, "output"),
      fetchImpl: fixture.fetchImpl,
    });
    expect(result.status).toBe("BLOCKED");
    expect(result.state.queryCount).toBe(2);
    expect(result.state.observations[0]).toMatchObject({
      status: "blocked",
      observedStatus: "waiting",
      reason: "QUERY_BUDGET_EXHAUSTED",
    });
    expect(result.state.observations[0].waitingKind).toBeUndefined();
    expect(result.state.observations[0].waitingReference).toBeUndefined();
  });

  it("查询权限拒绝与超 deadline 的挂起请求都阻塞并按时结束", async () => {
    const forbiddenRoot = tempDir();
    integrationInputs(forbiddenRoot);
    const forbidden = await runFunctionalAcceptance({
      packDir: PACK_DIR,
      configPath: join(forbiddenRoot, "functional-config.json"),
      outputDir: join(forbiddenRoot, "output"),
      fetchImpl: httpFixture({ forbidRead: true }).fetchImpl,
    });
    expect(forbidden.status).toBe("BLOCKED");
    expect(forbidden.state.observations[0].reason).toBe("QUERY_FORBIDDEN");

    const timeoutRoot = tempDir();
    integrationInputs(timeoutRoot, { timeoutMs: 40 });
    const startedAt = Date.now();
    const timeout = await runFunctionalAcceptance({
      packDir: PACK_DIR,
      configPath: join(timeoutRoot, "functional-config.json"),
      outputDir: join(timeoutRoot, "output"),
      fetchImpl: httpFixture({ hangStart: true }).fetchImpl,
    });
    expect(Date.now() - startedAt).toBeLessThan(1_000);
    expect(timeout.status).toBe("BLOCKED");
    expect(timeout.state.reason).toBe("FUNCTIONAL_TIMEOUT");
  });

  it("只读报告接受 BLOCKED，并继续兼容既有三态", () => {
    const root = tempDir();
    const runConfig = { schemaVersion: "1", password: "fixture-password" };
    const config = validConfig();
    const runConfigPath = join(root, "run-config.json");
    const configPath = join(root, "functional-config.json");
    const reportPath = join(root, "functional.json");
    writeFileSync(runConfigPath, JSON.stringify(runConfig));
    writeFileSync(configPath, JSON.stringify(config));
    mkdirSync(join(root, "synthetic"));
    writeFileSync(
      join(root, "synthetic", "run.json"),
      JSON.stringify({ schemaVersion: "1", runId: "run-1", status: "SUBMITTED", steps: [{}] }),
    );
    const digest = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
    const runConfigDigest = digest({
      ...runConfig,
      password: createHash("sha256").update(runConfig.password).digest("hex"),
    });
    const configDigest = digest(FunctionalAcceptanceConfigV1Schema.parse(config));
    for (const status of ["RUNNING", "PASS", "awaiting-human", "BLOCKED"]) {
      writeFileSync(
        reportPath,
        JSON.stringify({
          schemaVersion: "1",
          runId: "run-1",
          status,
          configDigest,
          runConfigDigest,
        }),
      );
      expect(readFunctionalAcceptanceReportV1(configPath, reportPath).report.status).toBe(status);
    }
  });
});
