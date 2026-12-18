/**
 * S06 助手会话视图的稳定契约测试。
 *
 * 断言只落在可观察事实上：语义化 `data-*` 钩子、折叠区的展开状态、
 * 确认计划的结构化字段与写命令调用计数；不锁定文案、字段顺序或 HTML 结构。
 */
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ViewModeProvider } from "../src/app/viewMode.js";
import { AgentTaskProvider } from "../src/agent/AgentTaskProvider.js";
import AgentWorkbenchPage from "../src/pages/AgentWorkbenchPage.js";
import {
  AssistantSession,
  assistantBudgetStateV1,
  assistantProposalPlanV1,
  assistantProposalSubmitV1,
  assistantSessionPropsV1,
} from "../src/agent/AssistantSession.js";
import {
  sessionOriginNextV1,
  sessionOriginProjectV1,
  sessionOriginReturnVisibleV1,
  sessionOriginTargetV1,
  type SessionOriginV1,
} from "../src/agent/sessionOrigin.js";
import { agentTaskCancelPlanV1, agentTaskCancelSubmitV1 } from "../src/agent/agentShared.js";
import { prepareFactResponse, submitFactResponse } from "../src/agent/AgentTaskContent.js";
import { createConfirmationController } from "../src/shared/confirmation.js";
import type { CommandConfirmationPlanV1 } from "../src/shared/confirmation.js";
import type { PreparedCommandV1 } from "../src/api/client.js";
import { EngineeringProvider } from "../src/api/engineering.js";
import { SessionProvider, type SessionContextValue } from "../src/api/session.js";
import type {
  AgentProposalSummaryView,
  AgentTaskDetailView,
  AgentTaskRefView,
} from "../src/api/agentAuditOperations.js";

const metadata = {
  schemaVersion: "1" as const,
  sessionRef: { entityId: "session-1", versionId: "v1" },
  accountRef: { entityId: "account-1", versionId: "v1" },
  passwordChangeRequired: false,
  restricted: false,
  expiresAt: "2026-01-01T00:00:00.000Z",
};

const sessionValue: SessionContextValue = {
  state: { kind: "authenticated", metadata },
  login: async () => false,
  changePassword: async () => false,
  logout: async () => false,
  retryRestore: () => undefined,
  metadata,
};

const context = {
  revision: 1,
  projectId: "project-1",
  spatialScopeRef: null,
  processNodeId: null,
} as const;

const agentTaskRef: AgentTaskRefView = {
  kind: "agent-task",
  reference: { entityId: "agent-task-1", versionId: "v1" },
  taskType: "data-cleaning",
  triggerMode: "interactive",
  modelDeploymentRef: { entityId: "model-1", versionId: "v1" },
  promptTemplateRef: { entityId: "prompt-1", versionId: "v1" },
  toolPolicyRef: { entityId: "tool-1", versionId: "v1" },
  budgetPolicyRef: { entityId: "budget-1", versionId: "v1" },
  incrementSchemaRef: { entityId: "schema-1", versionId: "v1" },
  validationPolicyRef: { entityId: "validation-1", versionId: "v1" },
};

const usage = {
  modelInvocations: 1,
  toolInvocations: 2,
  inputTokens: 10,
  outputTokens: 20,
  contextTokens: 30,
  inputBytes: 40,
  outputBytes: 50,
  candidates: 1,
  objects: 2,
  supplementarySearches: 0,
  corrections: 0,
  transientRetries: 0,
};

const budget = {
  policy: {
    schemaVersion: "2" as const,
    policyRef: { entityId: "budget-1", versionId: "v1" },
    maxTurns: 4,
    maxWeightedTokens: 1000,
    outputTokenWeight: 2,
    maxModelInvocations: 10,
    maxToolInvocations: 20,
    maxContextTokens: 1000,
    maxInputBytes: 1000,
    maxOutputBytes: 1000,
    maxCandidates: 5,
    maxObjects: 50,
    maxSupplementarySearches: 2,
    maxCorrections: 2,
    maxTransientRetries: 2,
    maxConcurrentActions: 1,
    maxWallClockMs: 60_000,
  },
  ledger: {
    used: usage,
    reserved: usage,
    activeWallClockMs: 1000,
    currentConcurrency: 1,
    ledgerVersion: 2,
    changedAt: "2026-10-15T00:00:00.000Z",
    startedTurns: 2,
    usedWeightedTokens: 120,
    reservedWeightedTokens: 10,
    usageQuality: "reported",
  },
};

const proposal: AgentProposalSummaryView = {
  commandProposalRef: {
    kind: "content-artifact",
    reference: { entityId: "proposal-1", versionId: "v3" },
  },
  taskRef: agentTaskRef,
  targetRef: {
    kind: "content-artifact",
    reference: { entityId: "result-1", versionId: "v2" },
  },
  expectedTargetVersion: { entityId: "result-1", versionId: "v1" },
  expectedEffect: "登记正式清洗结果",
  externalEffects: ["写入工程资料索引"],
  proposedAt: "2026-10-15T00:00:00.000Z",
};

const detail: AgentTaskDetailView = {
  summary: {
    agentTaskRef,
    status: "waiting",
    taskVersion: 3,
    initiatorActorId: "account-1",
    parentRunRef: {
      kind: "workflow-run",
      reference: { entityId: "run-1", versionId: "v1" },
    },
    frozenInputRef: {
      kind: "cleaning-input",
      reference: { entityId: "input-1", versionId: "v1" },
    },
    createdAt: "2026-10-14T00:00:00.000Z",
    updatedAt: "2026-10-15T00:00:00.000Z",
  },
  budget,
  actions: [{ branch: "agent-task.confirm-command", availability: "allowed" }],
  currentProposal: proposal,
};

const hookValues = (html: string, hook: string): string[] =>
  (html.match(new RegExp(hook + '="([^"]*)"', "g")) ?? []).map((match) =>
    match.slice(hook.length + 2, -1),
  );

const renderSession = (
  node: Parameters<typeof AssistantSession>[0],
  options: { initialEntries?: string[]; full?: boolean } = {},
): string =>
  renderToStaticMarkup(
    <MemoryRouter initialEntries={options.initialEntries ?? ["/agent"]}>
      <ViewModeProvider accountId="member" systemAdministrator={options.full === true}>
        <SessionProvider value={sessionValue}>
          <EngineeringProvider
            value={{
              selector: { projectId: "project-1", revisionId: null },
              context,
              state: { kind: "idle" },
              reload: () => undefined,
            }}
          >
            <AgentTaskProvider projectId="project-1">
              {<AssistantSession {...node} />}
            </AgentTaskProvider>
          </EngineeringProvider>
        </SessionProvider>
      </ViewModeProvider>
    </MemoryRouter>,
  );

afterEach(() => vi.restoreAllMocks());

describe("助手会话默认呈现", () => {
  it("首屏给出任务状态与结果，处理明细默认折叠", () => {
    const html = renderSession(
      assistantSessionPropsV1({
        detail,
        failure: undefined,
        origin: undefined,
        onConfirmProposal: () => undefined,
      }),
    );
    // 会话视图只有一个会话正文。
    expect(html.match(/data-assistant-session="true"/g) ?? []).toHaveLength(1);
    expect(hookValues(html, "data-assistant-message")).toEqual([]);
    expect(html).toContain("input-1");
    // 工作结果留在首屏。
    expect(html).toContain('data-agent-segment="result"');
    expect(hookValues(html, "data-assistant-region")).toEqual([
      "candidates",
      "validation",
      "budget",
    ]);
    // 不呈现原模型响应或思维链。
    expect(html).not.toContain("raw-model-output");
    expect(html).not.toContain("chain-of-thought");
  });

  it.each(["pending", "running", "waiting", "completed", "cancelled", "failed"])(
    "任务状态 %s 只读展示，按真实动作提供取消",
    (status) => {
      const fetch = vi.spyOn(globalThis, "fetch");
      const html = renderSession(
        assistantSessionPropsV1({
          detail: {
            summary: { ...detail.summary, status },
            budget,
            actions: [{ branch: "agent-task.cancel-task", availability: "allowed" }],
          },
          failure: undefined,
          origin: undefined,
          onConfirmProposal: () => undefined,
        }),
      );
      if (status === "pending") expect(html).toContain("排队");
      expect(html.includes("取消任务")).toBe(["pending", "waiting", "running"].includes(status));
      expect(fetch).not.toHaveBeenCalled();
    },
  );

  it("取消沿确认计划发送同一任务，保留状态版本和幂等键", async () => {
    const plan = agentTaskCancelPlanV1(
      {
        kind: "project",
        projectId: "project-1",
        contextRevision: 1,
        sessionRef: metadata.sessionRef,
      },
      agentTaskRef,
      3,
    );
    const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(
      async () =>
        new Response(JSON.stringify({ kind: "succeeded", result: { agentTaskRef } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    );
    expect(plan.inputVersions).toContainEqual({
      entityId: agentTaskRef.reference.entityId,
      versionId: "3",
    });
    expect(plan.request.branch).toBe("agent-task.cancel-task");
    expect(fetch).not.toHaveBeenCalled();
    await agentTaskCancelSubmitV1(plan);
    expect(JSON.parse(String(fetch.mock.calls[0]?.[1]?.body))).toMatchObject({
      idempotencyKey: plan.idempotencyKey,
      payload: { agentTaskRef, reasonCode: "user-request" },
    });
  });

  it("识别待答与普通缺项区分，修订只取原任务的精确凭据", async () => {
    const ref = {
      kind: "content-artifact" as const,
      reference: { entityId: "source", versionId: "v1" },
    };
    const task = {
      ...agentTaskRef,
      taskType: "rule-fact-extraction",
      triggerMode: "embedded",
    } as const;
    const domain = {
      candidateArtifactRef: ref,
      validationArtifactRef: ref,
      candidateVersion: 1,
      frozenInputRef: ref,
    };
    const current: AgentTaskDetailView = {
      summary: { ...detail.summary, agentTaskRef: task },
      budget,
      domainReview: { ...domain, kind: "input-required", partialResultRef: ref },
      actions: [{ branch: "agent-task.resume-task", availability: "allowed" }],
    };
    expect(
      prepareFactResponse("project-1", current, undefined, "补充", false).envelope.payload,
    ).toMatchObject({ ruleFactInput: { expectedTaskVersion: 3, partialResultRef: ref } });
    expect(
      prepareFactResponse(
        "project-1",
        { ...current, domainReview: { ...domain, kind: "revision-required", revisionRef: ref } },
        undefined,
        "",
        false,
      ).envelope.payload,
    ).toMatchObject({ ruleFactReview: { expectedTaskVersion: 3, revisionRef: ref } });
    const question: AgentTaskDetailView = {
      ...current,
      actions: [{ branch: "risk-identification.supplement", availability: "allowed" }],
    };
    const unit = {
      businessSpatialScopeRef: { kind: "spatial-scope" as const, reference: ref.reference },
      engineeringProcessRef: { kind: "engineering-process" as const, reference: ref.reference },
    };
    expect(() => prepareFactResponse("project-1", question, undefined, "答复", false)).toThrow();
    for (const notClear of [true, false]) {
      const prepared = prepareFactResponse("project-1", question, unit, "答复", notClear);
      expect(prepared.branch).toBe("risk-identification.supplement");
      expect(prepared.envelope).toMatchObject({
        unit,
        payload: {
          agentTaskRef: task,
          expectedTaskVersion: 3,
          partialResultRef: ref,
          ...(notClear ? { kind: "not-clear" } : { kind: "answer-question", answer: "答复" }),
        },
      });
      if (notClear) expect(prepared.envelope.payload).not.toHaveProperty("answer");
      const reply = (target: typeof task, unknown = notClear) =>
        new Response(
          JSON.stringify({
            kind: "succeeded",
            result: {
              kind: unknown ? "declared-not-clear" : "question-answered",
              agentTaskRef: target,
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      vi.spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(
          reply({ ...task, reference: { ...task.reference, versionId: "other" } }),
        )
        .mockResolvedValueOnce(reply(task, !notClear))
        .mockResolvedValueOnce(reply(task));
      await expect(submitFactResponse(prepared)).rejects.toThrow();
      await expect(submitFactResponse(prepared)).rejects.toThrow();
      await expect(submitFactResponse(prepared)).resolves.toMatchObject({
        kind: "reference",
        resultRef: { reference: task.reference },
      });
    }
  });

  it("折叠不掩盖失败与预算耗尽：失败原因与耗尽事实在折叠状态下仍可见", () => {
    const failed: AgentTaskDetailView = {
      ...detail,
      summary: { ...detail.summary, status: "failed" },
      safeError: {
        code: "AGENT_LOOP_GENERATION_LIMIT",
        category: "terminal",
        retryable: false,
        stage: "generation",
        occurredAt: "2026-10-15T00:00:00.000Z",
      },
    };
    const html = renderSession(
      assistantSessionPropsV1({
        detail: failed,
        failure: undefined,
        origin: undefined,
        onConfirmProposal: () => undefined,
      }),
    );
    // 失败原因在首屏结果段常显。
    expect(html).toContain('data-agent-failure="AGENT_LOOP_GENERATION_LIMIT"');
    expect(html).toContain('data-agent-result="failed"');
  });

  it("预算耗尽按原策略与原台账比较得出，示例数值不冒充当前实例已启用", () => {
    expect(assistantBudgetStateV1(budget)).toMatchObject({
      kind: "v2",
      exhausted: false,
      turns: { used: 2, limit: 4 },
      weightedTokens: { used: 120, limit: 1000 },
      usageQuality: "reported",
    });
    const exhausted = assistantBudgetStateV1({
      ...budget,
      ledger: { ...budget.ledger, startedTurns: 4 },
    });
    expect(exhausted.exhausted).toBe(true);
    const html = renderSession(
      assistantSessionPropsV1({
        detail: {
          ...detail,
          budget: { ...budget, ledger: { ...budget.ledger, startedTurns: 4 } },
        },
        failure: undefined,
        origin: undefined,
        onConfirmProposal: () => undefined,
      }),
    );
    expect(html).toContain('data-assistant-budget-state="exhausted"');
    // 旧任务没有 V2 事实时如实说明按旧策略执行，不补默认值。
    expect(assistantBudgetStateV1(undefined)).toEqual({ kind: "legacy", exhausted: false });
  });
});

describe("完整视图下的会话折叠区", () => {
  const props = (): Parameters<typeof AssistantSession>[0] =>
    assistantSessionPropsV1({
      detail,
      failure: undefined,
      origin: undefined,
      onConfirmProposal: () => undefined,
    });

  it("完整视图能查处理步骤，结果与待确认提案始终可见", () => {
    const html = renderSession(props(), { full: true });
    expect(hookValues(html, "data-assistant-region")).toContain("actions");
    expect(html).toContain('data-agent-segment="result"');
    expect(html).toContain('data-assistant-proposal-card="true"');
  });
});

describe("助手确认卡", () => {
  const props = (): Parameters<typeof AssistantSession>[0] =>
    assistantSessionPropsV1({
      detail,
      failure: undefined,
      origin: undefined,
      onConfirmProposal: () => undefined,
    });

  it("确认卡绑定当前已登记提案，只提供该提案自身的确认与拒绝", () => {
    const html = renderSession(props());
    expect(html).toContain('data-assistant-proposal-card="true"');
    expect(html).toContain('data-assistant-proposal-version="v3"');
    // 卡内只有两个动作：确认与拒绝同一个提案，没有第三个代审批动作。
    expect(hookValues(html, "data-assistant-decision")).toEqual(["confirmed", "rejected"]);
  });

  it("确认前零领域写命令：渲染确认卡不发出任何写请求", () => {
    const fetchMock = vi.spyOn(globalThis, "fetch");
    renderSession(props());
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("确认计划只经既有 agent-task.confirm-command 分支并绑定当前提案版本", () => {
    const plan = assistantProposalPlanV1({
      scope: {
        kind: "project",
        projectId: "project-1",
        contextRevision: 1,
        sessionRef: { entityId: "session-1", versionId: "v1" },
      },
      taskRef: agentTaskRef,
      taskVersion: 3,
      proposal,
      confirmation: "confirmed",
    });
    expect(plan.operationId).toBe("agent-task.confirm-command");
    expect(plan.request.branch).toBe("agent-task.confirm-command");
    expect(plan.request.envelope.payload).toMatchObject({
      agentTaskRef: { reference: { entityId: "agent-task-1", versionId: "v1" } },
      commandProposalRef: { reference: { entityId: "proposal-1", versionId: "v3" } },
      confirmation: "confirmed",
    });
    // 精确版本与外部副作用都在计划里。
    expect(plan.inputVersions).toContainEqual({ entityId: "proposal-1", versionId: "v3" });
    expect(plan.inputVersions).toContainEqual({ entityId: "result-1", versionId: "v1" });
    expect(plan.externalEffects).toEqual(["写入工程资料索引"]);
  });

  it("取消零写入，确认只产生一次该提案自身的写命令", async () => {
    const scope = {
      kind: "project" as const,
      projectId: "project-1",
      contextRevision: 1,
      sessionRef: { entityId: "session-1", versionId: "v1" },
    };
    const plan = assistantProposalPlanV1({
      scope,
      taskRef: agentTaskRef,
      taskVersion: 3,
      proposal,
      confirmation: "confirmed",
    });
    let submitCalls = 0;
    const cancelled = createConfirmationController<CommandConfirmationPlanV1<PreparedCommandV1>>();
    expect(cancelled.open(plan, { kind: "allowed" })).toBe(true);
    cancelled.cancel();
    await cancelled.confirm(async () => {
      submitCalls += 1;
      return { kind: "command-result", result: { kind: "agent-task-confirmed" } };
    });
    expect(submitCalls).toBe(0);

    const confirmed = createConfirmationController<CommandConfirmationPlanV1<PreparedCommandV1>>();
    expect(confirmed.open(plan, { kind: "allowed" })).toBe(true);
    // 高影响提案必须先由用户确认影响，再由确认原语提交。
    expect(confirmed.acknowledge()).toBe(true);
    await confirmed.confirm(async () => {
      submitCalls += 1;
      return { kind: "command-result", result: { kind: "agent-task-confirmed" } };
    });
    expect(submitCalls).toBe(1);
  });

  it("确认提交只经既有确认原语冻结的请求发出", async () => {
    const requests: { readonly url: string; readonly body: unknown }[] = [];
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      requests.push({
        url: String(input),
        body: JSON.parse(String(init?.body)) as unknown,
      });
      return new Response(
        JSON.stringify({
          kind: "succeeded",
          result: {
            commandProposalRef: {
              kind: "content-artifact",
              reference: { entityId: "proposal-1", versionId: "v3" },
            },
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });
    const plan = assistantProposalPlanV1({
      scope: {
        kind: "project",
        projectId: "project-1",
        contextRevision: 1,
        sessionRef: { entityId: "session-1", versionId: "v1" },
      },
      taskRef: agentTaskRef,
      taskVersion: 3,
      proposal,
      confirmation: "confirmed",
    });
    const result = await assistantProposalSubmitV1(plan);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(requests[0]?.url).toContain("/commands/agent-task.confirm-command");
    expect(requests[0]?.body).toMatchObject({
      payload: { confirmation: "confirmed" },
    });
    expect(result).toMatchObject({ kind: "reference" });
  });
});

describe("未选中任务时的会话状态", () => {
  it("未选中任务是真实空态，不冒充读取中", () => {
    const html = renderSession(
      assistantSessionPropsV1({
        detail: undefined,
        failure: undefined,
        selected: false,
        origin: undefined,
        onConfirmProposal: () => undefined,
      }),
    );
    expect(hookValues(html, "data-assistant-session-state")).toEqual(["empty"]);
    expect(html).not.toContain("data-assistant-messages");
    expect(html).not.toContain("data-agent-task-content");
  });

  it("已选中但尚未读到详情时才是读取中", () => {
    const props = assistantSessionPropsV1({
      detail: undefined,
      failure: undefined,
      origin: undefined,
      onConfirmProposal: () => undefined,
    });
    expect(props.state.kind).toBe("loading");
  });
});

describe("会话级返回原位置", () => {
  const origin: SessionOriginV1 = {
    pathname: "/projects/documents",
    search: "?project=project-1&view=parsed",
    hash: "",
    projectId: "project-1",
  };

  it("记录进入会话前的路由与精确引用", () => {
    const recorded = sessionOriginNextV1(
      undefined,
      { pathname: "/projects/documents", search: "?project=project-1", hash: "" },
      "project-1",
    );
    expect(recorded).toEqual({
      pathname: "/projects/documents",
      search: "?project=project-1",
      hash: "",
      projectId: "project-1",
    });
    // 返回目标复用原位置的完整引用。
    expect(sessionOriginTargetV1(origin)).toBe("/projects/documents?project=project-1&view=parsed");
  });

  it("会话内不改写原位置，切工程或注销即清空", () => {
    const kept = sessionOriginNextV1(
      origin,
      { pathname: "/agent", search: "?project=project-1", hash: "" },
      "project-1",
    );
    expect(kept).toEqual(origin);
    const switched = sessionOriginNextV1(
      origin,
      { pathname: "/agent", search: "?project=project-2", hash: "" },
      "project-2",
    );
    expect(switched).toBeUndefined();
    const signedOut = sessionOriginNextV1(
      origin,
      { pathname: "/login", search: "", hash: "" },
      "project-1",
    );
    expect(signedOut).toBeUndefined();
  });

  it("原位置按当前工程上下文判定，URL 不带工程参数时也能识别切工程", () => {
    expect(sessionOriginProjectV1("project-2", "project-1")).toBe("project-2");
    expect(sessionOriginProjectV1(undefined, "project-1")).toBe("project-1");
    expect(sessionOriginProjectV1(undefined, null)).toBeNull();
    // 按标识进入工程时 URL 不带工程参数：记录的是上下文工程，切工程后原位置失效。
    const recorded = sessionOriginNextV1(
      undefined,
      { pathname: "/warnings", search: "", hash: "" },
      sessionOriginProjectV1("project-1", null),
    );
    expect(recorded?.projectId).toBe("project-1");
    expect(
      sessionOriginNextV1(
        recorded,
        { pathname: "/agent", search: "", hash: "" },
        sessionOriginProjectV1("project-2", null),
      ),
    ).toBeUndefined();
  });

  it("没有原位置时不渲染返回入口，有原位置时渲染", () => {
    const without = renderSession(
      assistantSessionPropsV1({
        detail,
        failure: undefined,
        origin: undefined,
        onConfirmProposal: () => undefined,
      }),
    );
    expect(without).not.toContain("data-assistant-return");

    const withOrigin = renderSession(
      assistantSessionPropsV1({
        detail,
        failure: undefined,
        origin,
        onConfirmProposal: () => undefined,
      }),
    );
    expect(withOrigin).toContain('data-assistant-return="true"');
  });

  it("原位置就是当前所在位置时不渲染返回入口", () => {
    expect(
      sessionOriginReturnVisibleV1(undefined, {
        pathname: "/agent",
        search: "",
        hash: "",
      }),
    ).toBe(false);
    expect(
      sessionOriginReturnVisibleV1(origin, {
        pathname: "/projects/documents",
        search: "?project=project-1&view=parsed",
        hash: "",
      }),
    ).toBe(false);
    expect(sessionOriginReturnVisibleV1(origin, { pathname: "/agent", search: "", hash: "" })).toBe(
      true,
    );
  });
});

describe("S9 助手工作台主从状态筛选与 V2 原台账预算卡片", () => {
  it("工作台暴露真实状态筛选芯片且预算摘要按原台账三格卡片渲染，不含假范围筛选或假模型", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={["/agent?project=project-1"]}>
        <ViewModeProvider accountId="member" systemAdministrator={true}>
          <SessionProvider value={sessionValue}>
            <EngineeringProvider
              value={{
                selector: { projectId: "project-1", revisionId: null },
                context,
                state: { kind: "idle" },
                reload: () => undefined,
              }}
            >
              <AgentTaskProvider projectId="project-1" allowed={false}>
                <AgentWorkbenchPage />
              </AgentTaskProvider>
            </EngineeringProvider>
          </SessionProvider>
        </ViewModeProvider>
      </MemoryRouter>,
    );
    expect(html).toContain('data-agent-status-filters="true"');
    expect(hookValues(html, "data-agent-status-value")).toEqual([
      "",
      "waiting",
      "pending",
      "running",
      "completed",
      "failed",
      "cancelled",
    ]);
    expect(html).not.toContain("RF-Workflow-Engine");
    expect(html).not.toContain("s9ScopeMode");

    const sessionHtml = renderSession(
      assistantSessionPropsV1({
        detail,
        failure: undefined,
        origin: undefined,
        onConfirmProposal: () => undefined,
      }),
    );
    expect(sessionHtml).toContain('data-agent-budget-grid="true"');
  });
});
