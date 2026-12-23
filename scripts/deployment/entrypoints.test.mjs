/**
 * C37 D-22：交付取证的 CLI 入口必须指向真实存在的脚本。
 *
 * 入口脚本名曾指向不存在的文件（`smoke.mjs`/`benchmark.mjs`）或把子命令当作清单路径
 * （`release.mjs verify`），结果是取证命令在任何机器上都以 ENOENT 失败，无法区分
 * 「命令坏了」与「交付输入缺件」。这里锁住「package.json 里每个交付 CLI 都解析到真实文件」。
 */
import { existsSync, readFileSync } from "node:fs";
import { chmod, mkdtemp, mkdir, rm, writeFile, symlink, readdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "node:http";

import { describe, expect, it, vi } from "vitest";
import deploymentConfig from "../../deployment/config.example.json" with { type: "json" };
import networkModels from "../../deployment/model-gateway-config.example.json" with { type: "json" };
import { authorizationScopeDigest } from "../../packages/core/dist/retrieval/index.js";
import {
  createDeploymentAgentArtifactWriterV1,
  createDeploymentAuthorizedArtifactStoreV1,
  createDeploymentAuthorizedModelGatewayV1,
  createDeploymentModelGatewayV1,
  createDeploymentAuthorizationScopeV1,
  createDeploymentRuntimeAuthorizationV1,
  createDeploymentCheckpointValidatorV1,
  createDeploymentScoringGovernanceV1,
  createDeploymentScoringConflictReviewV1,
  createDeploymentIdentificationAuthorizationV1,
  resolveDeploymentPoliciesV1,
  loadDeploymentRetrievalDatasetsV1,
  createDeploymentRetrievalReportWriterV1,
  loadDeploymentFoundationInputV1,
  createDeploymentFoundationV1,
  createDeploymentGraphsV1,
  createDeploymentApiV1,
  createDeploymentSystemOperationsV1,
  createDeploymentAgentRunnerV1,
  createDeploymentOutboxDispatchV1,
  createDeploymentWorkerRuntimeV1,
  createDeploymentWorkerV1,
  mainDeploymentV1,
  deploymentConnectionV1,
} from "./start.mjs";
import { OutboxDispatchRegistryV1, OUTBOX_CONSUMER_NAMES_V1 } from "./events.mjs";
import { createReviewInputAuthorizer } from "./composition/identification.mjs";
import { HybridRetrievalAcceptanceReportV1Schema } from "../../packages/core/dist/retrieval/index.js";
import { AccessServiceError } from "../../packages/core/dist/access/index.js";

it("authorizes the work item and its registered retrieval inputs together", async () => {
  const projectId = "retrieval-project";
  const scope = (entityId) => ({
    kind: "spatial-scope",
    reference: { entityId, versionId: "1" },
  });
  const child = scope("child");
  const root = scope("root");
  const caller = {
    projectId,
    actorId: "owner",
    spatialScopeRefs: [child],
    sourceAccessGrantRefs: [],
  };
  const source = { kind: "source-version", reference: { entityId: "evidence", versionId: "1" } };
  const ref = { kind: "content-artifact", reference: { entityId: "baseline", versionId: "1" } };
  const authorize = vi.fn(async () => caller);
  const issue = createReviewInputAuthorizer(
    async () => ({
      access: { projectId, spatialScopeRefs: [root], sourceAccessGrantRefs: [] },
    }),
    authorize,
  );

  await issue(caller, [ref], "start-review", [source]);

  expect(authorize).toHaveBeenCalledWith(
    expect.objectContaining({
      requestedSpatialScopeRefs: [child, root],
      requestedSourceVersionRefs: [source],
    }),
  );
});

const currentMigrationVersionFor = async (migrationRoot) => {
  const version = (await readdir(migrationRoot, { recursive: true }))
    .map((name) => /(?:^|[/\\])(\d{6})_[^/\\]+\.(?:ts|js|mjs|cjs)$/.exec(name)?.[1])
    .filter(Boolean)
    .sort()
    .at(-1);
  if (!version) throw new Error("MIGRATION_VERSION_MISSING");
  return version;
};

describe("knowledge failure settlement source", () => {
  it.each(["valid", "missing", "wrong-project", "wrong-actor", "wrong-task"])(
    "uses a separate control scope with an exact task envelope: %s",
    async (scenario) => {
      const taskRef = {
        kind: "agent-task",
        reference: { entityId: "failure-task", versionId: "1" },
        taskType: "knowledge-authoring",
      };
      const input = { projectId: "project", actorId: "actor", taskRef };
      const envelope = {
        agentTaskRef: structuredClone(taskRef),
        projectId: "project",
        actorId: "actor",
        authorization: { projectId: "project", actorId: "actor" },
        parentRunRef: { kind: "workflow-run", reference: { entityId: "parent", versionId: "1" } },
      };
      if (scenario === "wrong-project") envelope.projectId = "other";
      if (scenario === "wrong-actor") envelope.actorId = "other";
      if (scenario === "wrong-task") envelope.agentTaskRef.reference.versionId = "other";
      const operation = vi.fn(async () => undefined);
      const run = vi.fn(async (_input, op) => op());
      const tasks = {
        claim: async () => undefined,
        getTask: vi.fn(async () => (scenario === "missing" ? undefined : { envelope })),
      };
      const settleAuthoringFailures = vi.fn(async (runAttempt) => {
        await runAttempt(input, operation);
        return { settled: 1, failures: [] };
      });
      const runner = createDeploymentAgentRunnerV1({
        foundation: {
          config: { instanceId: "worker", worker: { leaseTimeoutMs: 30000, maxConcurrency: 1 } },
          authorizationScope: { run, runTask: vi.fn(), setTaskAction: vi.fn() },
        },
        tasks,
        registry: {},
        assessment: { modelStep: {} },
        identification: { compositions: { knowledge: { adapter: { settleAuthoringFailures } } } },
      });
      if (scenario === "valid") {
        expect(await runner.runOnce()).toMatchObject({ settledFailures: 1 });
        expect(run).toHaveBeenCalledWith(
          { authorization: envelope.authorization, causalRunRef: envelope.parentRunRef },
          expect.any(Function),
        );
        expect(operation).toHaveBeenCalledOnce();
      } else {
        await expect(runner.runOnce()).rejects.toBeInstanceOf(TypeError);
        expect(run).not.toHaveBeenCalled();
        expect(operation).not.toHaveBeenCalled();
      }
      expect(tasks.getTask).toHaveBeenCalledWith(taskRef);
    },
  );
});

describe("内嵌任务等待恢复", () => {
  const types = ["assessment-scoring", "calibration-suggestion", "rule-fact-extraction"];
  it.each(types)("%s 只按终态任务恢复精确父等待", async (taskType) => {
    const fact = taskType === "rule-fact-extraction";
    const projectId = "project-scoring-resume";
    const actorId = "scoring-worker";
    const taskRefFor = (name) => ({
      kind: "agent-task",
      reference: { entityId: `task-${name}`, versionId: "v1" },
      taskType,
      triggerMode: "embedded",
      modelDeploymentRef: { entityId: "model", versionId: "v1" },
      promptTemplateRef: { entityId: "prompt", versionId: "v1" },
      toolPolicyRef: { entityId: "tools", versionId: "v1" },
      budgetPolicyRef: { entityId: "budget", versionId: "v1" },
      incrementSchemaRef: { entityId: "increment", versionId: "v1" },
      validationPolicyRef: { entityId: "validation", versionId: "v1" },
    });
    const runRefFor = (name) => ({
      kind: "workflow-run",
      reference: { entityId: `run-${name}`, versionId: "v1" },
    });
    const taskRefs = {
      running: taskRefFor("running"),
      wrongParent: taskRefFor("wrong-parent"),
      wrongWait: taskRefFor("wrong-wait"),
      exact: taskRefFor("exact"),
    };
    const childRefs = {
      wrongWait: runRefFor("child-wrong-wait"),
      exact: runRefFor("child-exact"),
    };
    const parentRefs = {
      wrongWait: runRefFor("parent-wrong-wait"),
      exact: runRefFor("parent-exact"),
    };
    const authorizationContextRef = {
      kind: "authorization-context",
      reference: { entityId: "original-authorization", versionId: "v1" },
    };
    const taskFor = (name, parentRunRef, status) => ({
      envelope: {
        projectId,
        actorId,
        taskType,
        agentTaskRef: taskRefs[name],
        parentRunRef,
        authorization: { projectId, actorId, authorizationContextRef },
      },
      state:
        status === "completed"
          ? {
              status,
              resultRef: {
                kind: "agent-task-result",
                reference: { entityId: `result-${name}`, versionId: "v1" },
                agentTaskRef: taskRefs[name],
                status: "completed",
              },
            }
          : { status },
    });
    const tasksByRef = new Map([
      ["running", taskFor("running", runRefFor("child-running"), "running")],
      ["wrong-parent", taskFor("wrongParent", runRefFor("other-child"), "completed")],
      [
        "wrong-wait",
        taskFor("wrongWait", childRefs.wrongWait, fact ? "terminal-failure" : "completed"),
      ],
      ["exact", taskFor("exact", childRefs.exact, fact ? "terminal-failure" : "completed")],
    ]);
    const waits = [
      { projectId, runId: "run-running", agentTaskRef: taskRefs.running },
      { projectId, runId: "run-other-parent", agentTaskRef: taskRefs.wrongParent },
      {
        projectId,
        runId: (fact ? parentRefs : childRefs).wrongWait.reference.entityId,
        agentTaskRef: taskRefs.wrongWait,
      },
      {
        projectId,
        runId: (fact ? parentRefs : childRefs).exact.reference.entityId,
        agentTaskRef: taskRefs.exact,
      },
    ];
    const tasks = {
      claim: vi.fn(async () => undefined),
      getTask: vi.fn(async (taskRef) =>
        tasksByRef.get(taskRef.reference.entityId.replace(/^task-/, "")),
      ),
    };
    const issuedSource = {
      context: { projectId, actorId, authorizationContextRef },
      invocationId: "original-invocation",
      branch: "workflow.resume-run",
    };
    const readDeploymentAuthorizationSource = vi.fn(async () => issuedSource);
    const authorizationScope = {
      run: vi.fn(async (_input, operation) => operation()),
      runTask: vi.fn(),
      setTaskAction: vi.fn(),
      authorizeCurrent: vi.fn(async (request) => ({
        ...issuedSource.context,
        branch: request.branch,
        invocationId: request.invocationId,
      })),
    };
    const readLatestRunState = vi.fn(async ({ runId }) => {
      if (runId === childRefs.wrongWait.reference.entityId)
        return {
          state: { parentRunRef: parentRefs.wrongWait, status: "running" },
        };
      if (runId === childRefs.exact.reference.entityId)
        return { state: { parentRunRef: parentRefs.exact, status: "running" } };
      if (runId === parentRefs.wrongWait.reference.entityId)
        return {
          state: {
            status: "waiting",
            runVersionId: "parent-wrong-wait-state",
            lastWaitingRef: { kind: "agent-task", agentTaskRef: taskRefs.running },
          },
        };
      if (runId === parentRefs.exact.reference.entityId)
        return {
          state: {
            status: "waiting",
            runVersionId: "parent-exact-state",
            lastWaitingRef: { kind: "agent-task", agentTaskRef: taskRefs.exact },
          },
        };
      return undefined;
    });
    const resumeRun = vi.fn(async () => undefined);
    const onTaskSettled = vi.fn();
    const listAssessmentAgentWaits = vi.fn(async () => waits);
    const runner = createDeploymentAgentRunnerV1({
      foundation: {
        config: { instanceId: "worker", worker: { leaseTimeoutMs: 30000, maxConcurrency: 1 } },
        access: { readDeploymentAuthorizationSource },
        authorizationScope,
      },
      tasks,
      registry: {},
      modelGateway: {},
      assessment: {
        modelStep: {},
        compositions: {
          graph: { registrationStore: { readLatestRunState } },
        },
      },
      identification: {
        compositions: {
          knowledge: {
            adapter: { settleAuthoringFailures: async () => ({ settled: 0, failures: [] }) },
          },
        },
      },
      riskFlow: { api: { workflow: { resumeRun } } },
      workflowAdapter: fact
        ? {
            listIdentificationFactWaits: listAssessmentAgentWaits,
            readEventParentRun: async ({ identificationRunRef }) =>
              (
                await readLatestRunState({
                  runId: identificationRunRef.reference.entityId,
                  actorId,
                })
              ).state.parentRunRef,
          }
        : { listAssessmentAgentWaits },
      onTaskSettled,
    });

    expect(await runner.runOnce()).toMatchObject({ processedTasks: 0, settledFailures: 0 });
    expect(tasks.claim).toHaveBeenCalledOnce();
    expect(listAssessmentAgentWaits).toHaveBeenCalledOnce();
    expect(tasks.getTask.mock.calls.map(([taskRef]) => taskRef)).toEqual(
      waits.map(({ agentTaskRef }) => agentTaskRef),
    );
    expect(readDeploymentAuthorizationSource).toHaveBeenCalledTimes(2);
    expect(readDeploymentAuthorizationSource).toHaveBeenCalledWith({
      projectId,
      actorId,
      authorizationContextRef,
    });
    expect(authorizationScope.run).toHaveBeenCalledWith(
      { authorization: issuedSource.context, causalRunRef: childRefs.wrongWait },
      expect.any(Function),
    );
    expect(authorizationScope.run).toHaveBeenCalledWith(
      { authorization: issuedSource.context, causalRunRef: childRefs.exact },
      expect.any(Function),
    );
    expect(authorizationScope.run).toHaveBeenCalledWith(
      expect.objectContaining({ causalRunRef: parentRefs.exact }),
      expect.any(Function),
    );
    expect(readLatestRunState).toHaveBeenCalledWith(
      expect.objectContaining({ runId: childRefs.exact.reference.entityId, actorId }),
    );
    expect(readLatestRunState).toHaveBeenCalledWith(
      expect.objectContaining({ runId: parentRefs.exact.reference.entityId, actorId }),
    );
    expect(resumeRun).toHaveBeenCalledOnce();
    expect(resumeRun).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId,
        actorId,
        authorization: expect.objectContaining({ branch: "workflow.resume-run" }),
        payload: expect.objectContaining({
          workflowRunRef: parentRefs.exact,
          expectedStateVersion: "parent-exact-state",
          resumeCause: fact
            ? { kind: "agent-task-failed", agentTaskRef: taskRefs.exact }
            : { kind: "agent-task-completed", agentTaskResultRef: expect.any(Object) },
        }),
      }),
    );
    expect(onTaskSettled).not.toHaveBeenCalled();
  });

  it.each([false, true])("评分决定按原等待恢复，改理由重提 %s", async (amended) => {
    const projectId = "project-scoring-route";
    const childRef = {
      kind: "workflow-run",
      reference: { entityId: "run-scoring-child", versionId: "v1" },
    };
    const parentRef = {
      kind: "workflow-run",
      reference: { entityId: "run-scoring-parent", versionId: "v1" },
    };
    const approvalSubmissionRef = {
      kind: "approval-submission",
      reference: { entityId: "review-scoring", versionId: "v1" },
      approvalPoint: "scoring-acceptance",
      targetRef: {
        kind: "content-artifact",
        reference: { entityId: "candidate", versionId: "v1" },
      },
    };
    const approvalDecisionRef = {
      kind: "approval-decision",
      reference: { entityId: "decision-scoring", versionId: "v1" },
    };
    const eventSource = {
      context: {
        projectId,
        actorId: "reviewer",
        authorizationContextRef: { reference: { entityId: "event-source", versionId: "v1" } },
      },
      invocationId: "event-source",
      branch: "risk-assessment.accept-scoring",
    };
    const requesterSource = {
      context: {
        projectId,
        actorId: "requester",
        causalRunRef: parentRef,
        authorizationContextRef: { reference: { entityId: "requester-source", versionId: "v1" } },
      },
      invocationId: "requester-source",
      branch: "workflow.start-run",
    };
    const runEvent = vi.fn(async (_event, operation) =>
      operation({ source: eventSource, independent: false }),
    );
    const authorizeCurrent = vi.fn(async (request) => ({
      ...requesterSource.context,
      branch: request.branch,
      invocationId: request.invocationId,
    }));
    const run = vi.fn(async (_input, operation) => operation());
    const identification = {
      worker: {
        handlers: {
          "approval.decided.v1": vi.fn(async (event) => ({
            resultRef: event.payload.approvalDecisionRef,
            replayed: false,
          })),
        },
      },
    };
    const approval = {
      readDecisionForSubmission: vi.fn(async () => ({
        status: "decided",
        approvalDecisionRef,
        decidedByActorId: "reviewer",
        authorizationContextRef: eventSource.context.authorizationContextRef,
      })),
    };
    const consume = vi.fn(async (_name, _event, handler) => ({
      ...(await handler()),
      replayed: false,
    }));
    const readLatestRunState = vi.fn(async ({ runId }) => {
      if (runId === childRef.reference.entityId)
        return { state: { parentRunRef: parentRef, status: "running" } };
      if (runId === parentRef.reference.entityId)
        return {
          state: {
            status: "waiting",
            runVersionId: "parent-scoring-state",
            lastWaitingRef: { kind: "approval", approvalSubmissionRef },
          },
        };
      return undefined;
    });
    const resumeRun = vi.fn(async () => undefined);
    const host = {
      foundation: {
        authorizationScope: { runEvent, authorizeCurrent, run },
        access: {
          readDeploymentAuthorizationSource: vi.fn(async ({ actorId }) =>
            actorId === "requester" ? requesterSource : eventSource,
          ),
        },
      },
      identification,
      materials: { sourceImpacts: { recordSourceImpacts: vi.fn() } },
      assessment: {
        compositions: {
          graph: { registrationStore: { readLatestRunState } },
        },
      },
      riskFlow: {
        eventRuntime: {},
        api: { workflow: { resumeRun } },
      },
      workflowAdapter: {
        readEventParentRun: vi.fn(),
        verifyEventConsumption: vi.fn(),
      },
      approval,
      consumer: { consume },
    };
    const registry = createDeploymentOutboxDispatchV1(host);
    expect(() => registry.assertReady()).not.toThrow();
    expect(registry.boundConsumers().filter((type) => type === "approval.decided.v1")).toEqual([
      "approval.decided.v1",
    ]);

    const decidedSubmission = amended
      ? {
          ...approvalSubmissionRef,
          reference: { entityId: "amended", versionId: "2" },
          originalSubmission: approvalSubmissionRef.reference,
        }
      : approvalSubmissionRef;
    const scoringEvent = {
      eventId: "event-scoring",
      eventType: "approval.decided.v1",
      projectId,
      payload: {
        approvalSubmissionRef: decidedSubmission,
        approvalDecisionRef,
        resumeRunRef: childRef,
      },
    };
    expect(await registry.dispatch(scoringEvent)).toMatchObject({
      eventType: "approval.decided.v1",
      consumerName: "identification-recovery",
      status: "acknowledged",
    });
    expect(approval.readDecisionForSubmission).toHaveBeenCalledWith(
      projectId,
      decidedSubmission,
      childRef,
    );
    expect(resumeRun).toHaveBeenCalledOnce();
    expect(run).toHaveBeenCalledWith(
      expect.objectContaining({ causalRunRef: parentRef }),
      expect.any(Function),
    );
    expect(resumeRun).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId,
        actorId: "reviewer",
        payload: expect.objectContaining({
          workflowRunRef: parentRef,
          expectedStateVersion: "parent-scoring-state",
          resumeCause: { kind: "review-resolved", approvalSubmissionRef, approvalDecisionRef },
        }),
      }),
    );
    expect(authorizeCurrent.mock.calls.map(([request]) => request.branch)).toContain(
      "workflow.resume-run",
    );

    const ordinaryReviewEvent = {
      ...scoringEvent,
      eventId: "event-ordinary-review",
      payload: {
        approvalDecisionRef,
        approvalSubmissionRef: {
          ...approvalSubmissionRef,
          approvalPoint: "identification-acceptance",
          targetRef: {
            kind: "identification-group",
            reference: { entityId: "group", versionId: "v1" },
          },
        },
      },
    };
    expect(await registry.dispatch(ordinaryReviewEvent)).toMatchObject({
      consumerName: "identification-recovery",
      status: "acknowledged",
    });
    expect(identification.worker.handlers["approval.decided.v1"]).toHaveBeenCalledWith(
      ordinaryReviewEvent,
    );
    expect(approval.readDecisionForSubmission).toHaveBeenCalledOnce();
    expect(resumeRun).toHaveBeenCalledOnce();
  });
});
import { identificationRunIdentityFor } from "../../apps/worker/dist/index.js";
import { structuredRequest, testRequestBase } from "../../packages/adapters/test/model/fixture.ts";
import { HTTP_COOKIE_NAME_V1 } from "../../apps/api/dist/index.js";
import { z } from "../../packages/core/dist/model/index.js";

const REPO_ROOT = resolve(fileURLToPath(import.meta.url), "..", "..", "..");

describe("评分冲突复核的当前授权接线", () => {
  it("历史冲突决定只按当前追溯权限读取", async () => {
    const authorization = { actorId: "actor", projectId: "project" };
    const authorizeDownstream = vi.fn(async () => authorization);
    const review = {
      readRuleConflictDecision: vi.fn(async () => ({
        kind: "decided",
        decision: "approve-publication",
      })),
    };
    const seam = createDeploymentScoringConflictReviewV1({ authorizeDownstream, review });
    const input = {
      projectId: "project",
      authorization,
      invocationId: "read",
      requestedAt: "2030-01-01T00:00:00Z",
      relationRef: { kind: "rule-conflict" },
      reviewTaskRef: { kind: "review-task", reference: { entityId: "review", versionId: "1" } },
    };
    await seam.readRuleConflictDecision(input);
    expect(authorizeDownstream).toHaveBeenCalledWith(
      expect.objectContaining({ branch: "review-audit.trace", invocationId: "read" }),
    );
    authorizeDownstream.mockResolvedValueOnce({ ...authorization, actorId: "other" });
    await expect(seam.readRuleConflictDecision(input)).rejects.toThrow(TypeError);
    expect(review.readRuleConflictDecision).toHaveBeenCalledOnce();
  });
});

describe("真实 Worker 生命周期接线", () => {
  it("启动 CLI 在连库前拒绝维护角色与未知参数", async () => {
    await expect(mainDeploymentV1(["--role", "provision", "--config", "unused"])).rejects.toThrow();
    await expect(mainDeploymentV1(["--unknown"])).rejects.toThrow();
  });
  const setup = (events = []) => {
    const registry = new OutboxDispatchRegistryV1();
    const receipt = {
      resultRef: { kind: "workflow-run", reference: { entityId: "run", versionId: "v1" } },
      replayed: false,
    };
    for (const [type, name] of Object.entries(OUTBOX_CONSUMER_NAMES_V1))
      if (name !== "no-background-consumer") registry.register(type, name, async () => receipt);
    const outbox = {
      claimBatch: vi.fn(async () => ({ events })),
      acknowledge: vi.fn(async () => ({ status: "published" })),
      recordFailure: vi.fn(async () => ({ status: "pending" })),
      close: vi.fn(async () => {}),
    };
    const host = {
      foundation: {
        config: {
          ...deploymentConfig,
          worker: { ...deploymentConfig.worker, pollMs: 1, drainTimeoutMs: 10, maxConcurrency: 2 },
        },
      },
      close: vi.fn(async () => {}),
    };
    const runner = { runOnce: vi.fn(async () => ({ processedTasks: 0 })) };
    const worker = createDeploymentWorkerRuntimeV1({ host, outbox, runner, registry });
    return { worker, outbox, runner, host, registry };
  };
  const claim = (type, id = "event") => ({
    eventId: id,
    event: { eventType: type, eventId: id },
    leaseOwner: "worker",
    leaseToken: `lease-${id}`,
    leaseUntil: new Date(Date.now() + 30_000).toISOString(),
  });
  it("沿冻结投递策略 claim，后台及显式无消费者事件均在回执后 ack", async () => {
    const test = setup([
      claim("engineering.inputs-ready.v1"),
      claim("assessment.recorded.v1", "read-only"),
      // 关闭事件进入同一闭合表后，正式 Worker 必须像其它无消费者事件一样确认而不重投。
      claim("warning.task-closed.v1", "task-closed"),
    ]);
    expect((await test.worker.runOnce())[1]).toBe(3);
    expect(test.outbox.claimBatch).toHaveBeenCalledWith({
      policy: deploymentConfig.outbox,
      leaseOwner: deploymentConfig.instanceId,
    });
    expect(test.outbox.acknowledge).toHaveBeenCalledTimes(3);
    expect(test.outbox.recordFailure).not.toHaveBeenCalled();
    expect(await test.worker.close()).toMatchObject({ settled: true });
    await test.worker.close();
    expect(test.outbox.close).toHaveBeenCalledTimes(1);
  });
  it("未知事件记录失败且拒绝本轮，过期或失效租约不确认", async () => {
    const unknown = setup([claim("unknown.v1")]);
    await expect(unknown.worker.runOnce()).rejects.toThrow();
    expect(unknown.outbox.recordFailure).toHaveBeenCalledWith(
      expect.objectContaining({ errorCode: "UNKNOWN_OUTBOX_EVENT" }),
    );
    expect(unknown.outbox.acknowledge).not.toHaveBeenCalled();
    await unknown.worker.close();
    const expired = claim("assessment.recorded.v1");
    expired.leaseUntil = new Date(0).toISOString();
    const test = setup([expired, claim("assessment.recorded.v1", "lost")]);
    test.outbox.acknowledge.mockRejectedValueOnce({ code: "OUTBOX_LEASE_LOST" });
    expect((await test.worker.runOnce())[1]).toBe(0);
    expect(test.outbox.acknowledge).toHaveBeenCalledTimes(1);
    expect(test.outbox.recordFailure).not.toHaveBeenCalled();
    await test.worker.close();
  });
  it("消费者技术失败保留原失败/重投身份", async () => {
    const test = setup([claim("engineering.inputs-ready.v1")]);
    test.registry.dispatch = async () => {
      throw new Error("technical failure");
    };
    expect((await test.worker.runOnce())[1]).toBe(0);
    expect(test.outbox.recordFailure).toHaveBeenCalledWith(
      expect.objectContaining({
        eventId: "event",
        leaseToken: "lease-event",
        policy: deploymentConfig.outbox,
      }),
    );
    expect(test.outbox.acknowledge).not.toHaveBeenCalled();
    await test.worker.close();
  });
  it("模型未结束仍处理事件，限时 drain 不释放仍在用的基础资源", async () => {
    const test = setup([claim("assessment.recorded.v1")]);
    let release;
    const pending = new Promise((resolve) => {
      release = resolve;
    });
    test.runner.runOnce.mockImplementation(() => pending);
    const run = test.worker.runOnce();
    await vi.waitFor(() => expect(test.outbox.acknowledge).toHaveBeenCalledTimes(1));
    expect(await test.worker.close()).toMatchObject({ settled: false });
    expect(test.outbox.close).not.toHaveBeenCalled();
    expect(test.host.close).not.toHaveBeenCalled();
    release({ processedTasks: 0 });
    await run;
    expect(await test.worker.close()).toMatchObject({ settled: true });
    await expect(test.worker.runOnce()).rejects.toThrow();
  });
});

describe("生产 checkpointer 基础连接", () => {
  it("三图装配拒绝维护角色并在连接前核对独立凭据", async () => {
    await expect(createDeploymentGraphsV1({ role: "provision" })).rejects.toThrow(
      "DEPLOYMENT_GRAPH_ROLE_INVALID",
    );
    await expect(
      createDeploymentGraphsV1({
        role: "api",
        config: deploymentConfig,
        secrets: {},
        policies: { downstreamAuthorization: {} },
        finalMigrationVersion: "000065",
      }),
    ).rejects.toThrow("DEPLOYMENT_DATABASE_SECRET_MISSING");
  });
  it.each(["api", "worker"])("%s 缺引用校验或独立密码时在连接前拒绝", async (role) => {
    const input = {
      config: deploymentConfig,
      secrets: {},
      role,
      finalMigrationVersion: "000065",
    };
    await expect(createDeploymentFoundationV1(input)).rejects.toThrow(
      "DEPLOYMENT_CHECKPOINT_VALIDATOR_REQUIRED",
    );
    await expect(
      createDeploymentFoundationV1({ ...input, validateCheckpointState: async () => false }),
    ).rejects.toThrow("DEPLOYMENT_DATABASE_SECRET_MISSING");
  });

  it("业务与检查点角色各自读取自己的密码", () => {
    const config = deploymentConfig;
    const secrets = Object.fromEntries(
      ["appRoleName", "workerRoleName", "checkpointerRoleName"].map((key) => [
        config.database.rolePasswordSecretIds[key],
        `synthetic-${key}`,
      ]),
    );
    for (const [role, key] of [
      ["api", "appRoleName"],
      ["worker", "workerRoleName"],
      ["checkpointer", "checkpointerRoleName"],
    ]) {
      expect(deploymentConnectionV1(config, secrets, role)).toMatchObject({
        user: config.database[key],
        password: secrets[config.database.rolePasswordSecretIds[key]],
        database: config.database.name,
      });
    }
    delete secrets[config.database.rolePasswordSecretIds.checkpointerRoleName];
    expect(() => deploymentConnectionV1(config, secrets, "checkpointer")).toThrow(
      "DEPLOYMENT_DATABASE_SECRET_MISSING",
    );
  });
});

describe("生产检查点运行归属", () => {
  const setup = (kind = "identification") => {
    const authorization = structuredClone(testRequestBase.authorization);
    authorization.grantedActions = [
      kind === "identification" ? "start-identification" : "start-assessment",
    ];
    const version = (kind, entityId) => ({ kind, reference: { entityId, versionId: "v1" } });
    const graphVersion = { entityId: "graph", versionId: "v1" };
    const parentRiskFlowRunRef = version("workflow-run", "parent");
    const preparationSnapshotRef = version("identification-preparation-snapshot", "preparation");
    const identity =
      kind === "identification"
        ? identificationRunIdentityFor({
            projectId: authorization.projectId,
            parentRiskFlowRunRef,
            preparationSnapshotRef,
            graphVersion,
          })
        : { runRef: version("workflow-run", "assessment"), threadId: "assessment-thread" };
    const state = {
      schemaVersion: "1",
      graphVersion,
      ...identity,
      ...(kind === "riskFlow" ? {} : { parentRiskFlowRunRef }),
      authorizationContextRef: authorization.authorizationContextRef,
      status: "running",
      stage: kind === "riskFlow" ? "assessment" : kind === "identification" ? "I0" : "A0",
      ...(kind === "riskFlow" ? {} : { agentTaskRefs: [], approvalSubmissionRefs: [] }),
      ...(kind === "identification"
        ? {
            triggerType: "manual",
            triggerReasonCode: "manual",
            preparationSnapshotRef,
            acceptedRiskRecordRefs: [],
            rejectedGroupRefs: [],
            failedWorkItemRefs: [],
          }
        : kind === "riskFlow"
          ? { entryMode: "assess", assessmentRunRefs: [], waitingRefs: [] }
          : { entryMode: "assess", warningRecordRefs: [], warningResponseTaskRefs: [] }),
    };
    const runtimeContext = {
      schemaVersion: "1",
      projectId: authorization.projectId,
      actorId: authorization.actorId,
      ...identity,
      authorization,
      invocationId: "issued-invocation",
    };
    return {
      state,
      runtimeContext,
      validate: createDeploymentCheckpointValidatorV1({
        policies: {
          resolveProject: () => ({
            binding: {
              graphVersions: {
                identification: graphVersion,
                assessment: graphVersion,
                riskFlow: graphVersion,
              },
            },
          }),
        },
      }),
    };
  };
  it.each(["identification", "assessment", "riskFlow"])(
    "%s 进度保存只核对所属运行和图版本",
    async (kind) => {
      const world = setup(kind);
      for (const operation of ["put", "put-writes", "get", "list"])
        expect(
          await world.validate({
            operation,
            state: world.state,
            runtimeContext: world.runtimeContext,
          }),
        ).toBe(true);
      for (const state of [
        { ...world.state, threadId: "other-thread" },
        {
          ...world.state,
          runRef: { kind: "workflow-run", reference: { entityId: "other-run", versionId: "v1" } },
        },
        { ...world.state, graphVersion: { entityId: "graph", versionId: "v2" } },
      ])
        expect(
          await world.validate({ operation: "put", state, runtimeContext: world.runtimeContext }),
        ).toBe(false);
    },
  );
});

describe("检索数据集加载与耐久报告", () => {
  const setup = async () => {
    const root = await mkdtemp(join(tmpdir(), "riskflow-retrieval-input-"));
    const config = structuredClone(deploymentConfig);
    config.purpose = "synthetic-acceptance";
    config.localRoots.dataRoot = join(root, "data");
    config.localRoots.logRoot = join(root, "logs");
    await mkdir(config.localRoots.dataRoot);
    await mkdir(config.localRoots.logRoot);
    const dataset = JSON.parse(
      readFileSync(
        join(REPO_ROOT, "references/acceptance/synthetic-v1/retrieval-dataset.json"),
        "utf8",
      ),
    );
    dataset.projectId = config.projectBindings[0].projectId;
    const filePath = join(config.localRoots.dataRoot, "dataset.json");
    await writeFile(filePath, JSON.stringify(dataset));
    config.retrievalQuality = {
      datasets: [{ projectId: dataset.projectId, datasetRef: dataset.datasetRef, filePath }],
      containerRuntime: "docker-27.1.1",
      timeoutMs: 30_000,
    };
    const policies = {
      resolveProject: () => ({
        policies: {
          "retrieval-acceptance": { datasetRef: dataset.datasetRef },
        },
      }),
    };
    return { config, dataset, filePath, policies };
  };

  it("精确加载原 Schema 数据集，不使用其它版本", async () => {
    const { config, dataset, policies } = await setup();
    expect(await loadDeploymentRetrievalDatasetsV1(config, policies)).toEqual([dataset]);
    policies.resolveProject = () => ({
      policies: {
        "retrieval-acceptance": { datasetRef: { ...dataset.datasetRef, versionId: "other" } },
      },
    });
    await expect(loadDeploymentRetrievalDatasetsV1(config, policies)).rejects.toThrow(TypeError);
  });

  it.each(["project", "version", "production", "missing", "symlink"])(
    "数据集 %s 不合格时拒绝装配",
    async (cause) => {
      const { config, dataset, filePath, policies } = await setup();
      if (cause === "project") dataset.projectId = "other-project";
      if (cause === "version") dataset.datasetRef = { ...dataset.datasetRef, versionId: "other" };
      if (cause === "production") config.purpose = "production";
      if (cause === "project" || cause === "version")
        await writeFile(filePath, JSON.stringify(dataset));
      if (cause === "missing") config.retrievalQuality.datasets[0].filePath += ".missing";
      if (cause === "symlink") {
        const linked = join(config.localRoots.dataRoot, "linked.json");
        await symlink(filePath, linked);
        config.retrievalQuality.datasets[0].filePath = linked;
      }
      await expect(loadDeploymentRetrievalDatasetsV1(config, policies)).rejects.toThrow();
    },
  );

  const report = {
    schemaVersion: "1",
    acceptancePolicyRef: { entityId: "acceptance-policy", versionId: "1" },
    datasetRef: { entityId: "dataset", versionId: "1" },
    syntheticSample: false,
    environment: {
      nodeVersion: "v24.12.0",
      containerRuntime: "docker-27.1.1",
      qdrantServiceRef: "qdrant-v1",
      cpuModel: "test-cpu",
      platform: "linux-x64",
    },
    gates: [
      {
        gateId: "authorization-leakage",
        threshold: 0,
        observed: 0,
        passed: true,
        sampleCount: 1,
        boundaryNote: "synthetic-test",
      },
    ],
    overall: "passed",
    measuredAt: "2030-01-01T00:00:00.000Z",
  };

  it("报告保留原 Schema 和部署身份，多次保存不覆盖", async () => {
    const { config } = await setup();
    const save = createDeploymentRetrievalReportWriterV1(config);
    await save(report);
    await save(report);
    const directory = join(config.localRoots.logRoot, "retrieval-quality");
    const files = await readdir(directory);
    expect(files).toHaveLength(2);
    for (const filename of files) {
      const stored = JSON.parse(await readFile(join(directory, filename), "utf8"));
      expect(stored).toMatchObject({
        instanceId: config.instanceId,
        releaseId: config.releaseId,
        configRef: config.configRef,
      });
      expect(HybridRetrievalAcceptanceReportV1Schema.parse(stored.report)).toEqual(report);
    }
  });

  it.each(["file", "symlink"])("报告目录为 %s 时拒绝写入", async (kind) => {
    const { config } = await setup();
    const directory = join(config.localRoots.logRoot, "retrieval-quality");
    if (kind === "file") await writeFile(directory, "occupied");
    else await symlink(config.localRoots.dataRoot, directory);
    await expect(createDeploymentRetrievalReportWriterV1(config)(report)).rejects.toThrow();
    expect(await readdir(config.localRoots.dataRoot)).toEqual(["dataset.json"]);
  });
});

describe("评分治理生产装配", () => {
  it("检索投影与知识正文读取分别请求所属能力", async () => {
    const authorizeCurrent = vi.fn(async (request) => request);
    const authorization = createDeploymentIdentificationAuthorizationV1({
      access: {},
      authorizationScope: { authorizeCurrent },
    });
    await authorization.authorizeHybridRetrievalProjection({
      projectId: "p-1",
      eventId: "event-1",
    });
    await authorization.authorizeIdentificationReleaseRead({
      projectId: "p-1",
      actorId: "actor-1",
      invocationId: "read-1",
    });
    expect(authorizeCurrent.mock.calls.map(([request]) => request.branch)).toEqual([
      "knowledge-modeling.hybrid-evidence",
      "knowledge-modeling.identification-basis",
    ]);
  });
  it("共享治理尚未绑定和重复绑定均拒绝启动", () => {
    const scoring = createDeploymentScoringGovernanceV1({
      foundation: {
        runtime: { db: {} },
        transactionUnit: {},
        artifactStore: {},
        access: {},
        referenceGuard: {},
        contextSource: {},
        config: { projectBindings: [{ projectId: "p-1" }] },
      },
      resolveDeploymentPolicies: {
        resolveProject: () => ({ policies: { "scoring-rules": {} } }),
      },
      authorizeDownstream: async () => {
        throw new Error("must not authorize on construction");
      },
      review: {},
    });
    expect(() => scoring.assertReady()).toThrow(TypeError);
    const composition = {
      compositions: {
        knowledge: {
          governedReleases: {
            resolveGovernedReleases: async () => undefined,
            publishDerivedRelease: async () => undefined,
          },
          adapter: { govern: async () => undefined },
        },
        cleaning: {
          agentTaskAdapter: { getTask: async () => undefined },
          store: { readBoundResult: async () => undefined, loadFrozenInput: async () => undefined },
        },
      },
    };
    scoring.bind(composition);
    expect(() => scoring.assertReady()).not.toThrow();
    expect(() => scoring.bind(composition)).toThrow(TypeError);
    expect(() => scoring.basis.resolve({ projectId: "other-project" })).toThrow(TypeError);
    expect(() => scoring.assembly.assemble({ projectId: "other-project" })).toThrow(TypeError);
  });

  it("评分修订元数据按直接projectId路由到所属异步适配器", async () => {
    const { PostgresScoringRulesAdapter } =
      await import("../../packages/adapters/dist/scoring-rules/index.js");
    const append = vi
      .spyOn(PostgresScoringRulesAdapter.prototype, "appendPreparedRevision")
      .mockResolvedValueOnce(undefined);
    const scoring = createDeploymentScoringGovernanceV1({
      foundation: {
        runtime: { db: {} },
        transactionUnit: {},
        artifactStore: {},
        access: {},
        referenceGuard: {},
        contextSource: {},
        config: { projectBindings: [{ projectId: "p-1" }] },
      },
      resolveDeploymentPolicies: { resolveProject: () => ({ policies: { "scoring-rules": {} } }) },
      authorizeDownstream: async () => undefined,
      review: {},
    });
    const context = {},
      input = { projectId: "p-1" };
    try {
      await scoring.policy.appendPreparedRevision(context, input);
      expect(append).toHaveBeenCalledWith(context, input);
    } finally {
      append.mockRestore();
    }
  });
});

describe("处置任务工件", () => {
  const authorization = {
    ...testRequestBase.authorization,
    grantedActions: ["manage-assistant-task"],
  };
  const queryRef = { kind: "knowledge-query-result", reference: ref("candidate-query") };
  const artifactRef = {
    kind: "content-artifact",
    reference: { entityId: "candidate-body", versionId: `sha256:${"a".repeat(64)}` },
  };
  const readAuthorization = { ...authorization, grantedActions: ["read-project-business-facts"] };

  it.each([true, false])("只以可读候选正文为父工件（可读=%s）", async (readable) => {
    const put = vi.fn(async () => ({ artifactRef }));
    const readCandidateSet = vi.fn(async () =>
      readable ? { kind: "succeeded", candidateSetArtifactRef: artifactRef } : { kind: "failed" },
    );
    const write = createDeploymentAgentArtifactWriterV1({
      artifactStore: { put },
      authorizationScope: {
        runTask: async (_task, operation) => operation(),
        authorizeDownstream: async () => readAuthorization,
      },
      readCandidateSet,
    });
    const result = write({
      task: {
        envelope: {
          projectId: authorization.projectId,
          actorId: authorization.actorId,
          createdAt: authorization.decidedAt,
          authorization,
          frozenInputRef: queryRef,
          taskType: "response-recommendation",
        },
      },
      actionId: "response-action",
      purposeCode: "agent-action-intent",
      value: {},
    });
    if (readable) {
      await expect(result).resolves.toEqual(artifactRef);
      expect(put).toHaveBeenCalledWith(
        expect.objectContaining({ parentArtifactRefs: [artifactRef] }),
        expect.anything(),
      );
    } else {
      await expect(result).rejects.toMatchObject({ code: "ARTIFACT_ACCESS_DENIED" });
      expect(put).not.toHaveBeenCalled();
    }
    expect(readCandidateSet).toHaveBeenCalledWith(
      expect.objectContaining({
        authorization: readAuthorization,
        knowledgeQueryResultRef: queryRef,
      }),
    );
  });
});

describe("本地工件的当前权限复验", () => {
  const authorization = testRequestBase.authorization;
  const common = {
    schemaVersion: "1",
    projectId: authorization.projectId,
    actorId: authorization.actorId,
    requiredAction: authorization.grantedActions[0],
    authorization,
    idempotencyKey: "artifact-boundary",
    purposeCode: "model-raw-response",
  };
  const put = {
    ...common,
    commandId: "artifact-put-boundary",
    issuedAt: authorization.decidedAt,
    artifactId: "artifact-boundary",
    artifactKind: "content",
    mediaType: "application/json",
    parentArtifactRefs: [],
    evidenceReferences: [],
    additionalSpatialScopeRefs: [],
    additionalSourceAccessGrantRefs: [],
  };
  const open = {
    ...common,
    requestId: "artifact-open-boundary",
    requestedAt: authorization.decidedAt,
    artifactRef: {
      kind: "content-artifact",
      reference: {
        entityId: "artifact-boundary",
        versionId: `sha256:${"a".repeat(64)}`,
      },
    },
  };
  const manifest = {
    artifactRef: open.artifactRef,
    purposeCode: common.purposeCode,
    access: {
      projectId: authorization.projectId,
      spatialScopeRefs: authorization.spatialScopeRefs,
      sourceAccessGrantRefs: authorization.sourceAccessGrantRefs,
    },
    evidenceReferences: [
      { sourceVersion: ref("source-original"), locator: { sourceSegmentId: "segment-1" } },
    ],
  };
  it.each([
    ["open", "read-source-content-and-originals", "read-project-business-facts", true],
    ["open", "read-source-content-and-originals", "read-project-business-facts", false],
    ["put", "manage-system", "register-source-and-monitoring", true],
    ["put", "manage-system", "register-source-and-monitoring", false],
  ])(
    "工程资料 %s 沿同一当前资料资格使用派生动作（授权=%s/%s/%s）",
    async (method, materialAction, action, allowed) => {
      let calls = 0;
      const context = { ...authorization, grantedActions: [materialAction, action] };
      const material = {
        schemaVersion: "1",
        ownerScope: { kind: "project", projectId: authorization.projectId },
        action: materialAction,
        materialIds: ["project-material"],
        artifactRefs: [open.artifactRef],
        context,
      };
      const store = createDeploymentAuthorizedArtifactStoreV1({
        access: {
          verifyMaterialAccessDecision: async () => allowed,
          verifyDeploymentContext: async () => {
            throw { details: { code: "AUTHORIZATION_DENIED" } };
          },
        },
        store: {
          readManifest: async () => manifest,
          open: async () => {
            calls++;
            return { content: [], completed: Promise.resolve({}) };
          },
          put: async () => {
            calls++;
            return { stored: true };
          },
        },
      });
      const result = store[method](
        {
          ...(method === "put" ? put : open),
          authorization: context,
          requiredAction: action,
          materialAccessDecisions: [material],
        },
        [],
      );
      if (allowed) await expect(result).resolves.toBeDefined();
      else await expect(result).rejects.toMatchObject({ code: "ARTIFACT_ACCESS_DENIED" });
      expect(calls).toBe(allowed ? 1 : 0);
    },
  );
  it.each(["put", "open"])("%s 复验失败时不产生工件副作用", async (method) => {
    let called = false;
    const store = createDeploymentAuthorizedArtifactStoreV1({
      store: {
        readManifest: async () => manifest,
        [method]: async () => {
          called = true;
        },
      },
      access: {
        verifyDeploymentContext: async () => {
          throw { details: { code: "AUTHORIZATION_DENIED" } };
        },
      },
    });
    await expect(store[method](method === "put" ? put : open, [])).rejects.toMatchObject({
      code: "ARTIFACT_ACCESS_DENIED",
    });
    expect(called).toBe(false);
  });
  it("公共资料质量工件可用一份维护决定关联同资料的全部解析响应", async () => {
    const context = { ...authorization, grantedActions: ["manage-system"] };
    const ownerScope = { kind: "system" };
    const materialIds = ["standard-original"];
    const parentArtifactRefs = Array.from({ length: 257 }, (_, index) => ({
      kind: "diagnostic-artifact",
      reference: { ...open.artifactRef.reference, entityId: `mineru-response-${index}` },
    }));
    const store = createDeploymentAuthorizedArtifactStoreV1({
      access: {
        verifyMaterialAccessDecision: async () => true,
      },
      store: {
        readManifest: async (_, artifactRef) => ({
          ...manifest,
          artifactRef,
          access: {
            ...manifest.access,
            materialAccessRequirements: [{ ownerScope, materialIds, artifactRefs: [artifactRef] }],
          },
        }),
        put: async (command) => command.parentArtifactRefs,
      },
    });
    await expect(
      store.put(
        {
          ...put,
          authorization: context,
          requiredAction: "manage-system",
          parentArtifactRefs,
          materialAccessDecisions: [
            {
              schemaVersion: "1",
              context,
              ownerScope,
              materialIds,
              action: "manage-system",
            },
          ],
        },
        [],
      ),
    ).resolves.toEqual(expect.arrayContaining(parentArtifactRefs));
  });
  it("put/open 使用复验的持久上下文，保留命令身份与流句柄", async () => {
    const verified = structuredClone(authorization);
    const seen = [];
    const handle = { content: [], completed: Promise.resolve({}) };
    const store = createDeploymentAuthorizedArtifactStoreV1({
      access: {
        verifyDeploymentContext: async (input) => {
          expect(input.authorizationContextRef).toEqual(authorization.authorizationContextRef);
          if (input.requestedSourceVersionRefs.length > 0)
            expect(input.requestedSourceVersionRefs).toEqual([
              { kind: "source-version", reference: ref("source-original") },
            ]);
          return { context: verified };
        },
      },
      store: {
        readManifest: async () => manifest,
        put: async (command, content) => {
          seen.push(command);
          return content;
        },
        open: async (request) => {
          seen.push(request);
          return handle;
        },
      },
    });
    const content = [];
    expect(await store.put(put, content)).toBe(content);
    expect(await store.open(open)).toBe(handle);
    expect(seen[0].authorization).toBe(verified);
    expect(seen[0].commandId).toBe(put.commandId);
    expect(seen[1].authorization).toBe(verified);
    expect(seen[1].requestId).toBe(open.requestId);
  });
  it("同空间多父工件以唯一空间并集完成当前权限复验", async () => {
    const scope = { kind: "spatial-scope", reference: ref("shared-scope") };
    const current = { ...authorization, spatialScopeRefs: [scope] };
    const store = createDeploymentAuthorizedArtifactStoreV1({
      access: {
        verifyDeploymentContext: async (request) => {
          expect(request.requestedSpatialScopeRefs).toEqual([scope]);
          return { context: current };
        },
      },
      store: {
        readManifest: async () => ({
          ...manifest,
          access: { ...manifest.access, spatialScopeRefs: [scope] },
        }),
        put: async () => ({ stored: true }),
      },
    });
    await expect(
      store.put(
        {
          ...put,
          authorization: current,
          parentArtifactRefs: [
            {
              ...open.artifactRef,
              reference: { ...open.artifactRef.reference, entityId: "parent-a" },
            },
            {
              ...open.artifactRef,
              reference: { ...open.artifactRef.reference, entityId: "parent-b" },
            },
          ],
        },
        [],
      ),
    ).resolves.toEqual({ stored: true });
  });
  it.each(["put", "open"])("%s 无逐段证据时仍按登记资料限制复验", async (method) => {
    const grant = { kind: "source-access-grant", reference: ref("frozen-source-grant") };
    const current = { ...authorization, sourceAccessGrantRefs: [grant] };
    const handle = { content: [], completed: Promise.resolve({}) };
    const store = createDeploymentAuthorizedArtifactStoreV1({
      access: {
        verifyDeploymentContext: async (input) => ({
          context: {
            ...current,
            sourceAccessGrantRefs: input.requestedSourceAccessGrantRefs ?? [],
          },
        }),
      },
      store: {
        readManifest: async () => ({
          ...manifest,
          evidenceReferences: [],
          access: { ...manifest.access, sourceAccessGrantRefs: [grant] },
        }),
        open: async (input) => {
          expect(input.authorization.sourceAccessGrantRefs).toContainEqual(grant);
          return handle;
        },
        put: async (input) => {
          expect(input.authorization.sourceAccessGrantRefs).toContainEqual(grant);
          return handle;
        },
      },
    });
    expect(
      await store[method]({ ...(method === "put" ? put : open), authorization: current }, []),
    ).toBe(handle);
  });
});

describe("模型宿主的当前权限复验", () => {
  it.each(["allowed", "withdrawn", "project-denied"])(
    "工程请求按已登记父工件解析公共范围：%s",
    async (state) => {
      const parent = {
        kind: "content-artifact",
        reference: { entityId: "governed-context", versionId: `sha256:${"a".repeat(64)}` },
      };
      const requirement = {
        ownerScope: { kind: "system" },
        materialIds: ["public-standard"],
        artifactRefs: [parent],
      };
      const material = {
        schemaVersion: "1",
        context: {
          ...testRequestBase.authorization,
          projectId: "riskflow-system",
          grantedActions: ["read-source-content-and-originals"],
        },
        ownerScope: requirement.ownerScope,
        action: "read-source-content-and-originals",
        materialIds: requirement.materialIds,
        artifactRefs: [parent],
      };
      const authorizeMaterialBusinessAction = vi.fn(async (input) => {
        expect(input.principal).toEqual({ actorId: testRequestBase.actorId });
        expect(input.materialIds).toEqual(requirement.materialIds);
        expect(input.requestedArtifactRefs).toEqual([parent]);
        if (state === "withdrawn") throw { details: { code: "AUTHORIZATION_DENIED" } };
        return material;
      });
      const embed = vi.fn(async (input) => input);
      const gateway = createDeploymentAuthorizedModelGatewayV1({
        gateway: { embed },
        readArtifactManifest: async () => ({
          access: { materialAccessRequirements: [requirement] },
        }),
        access: {
          authorizeMaterialBusinessAction,
          verifyDeploymentContext: async () => {
            if (state === "project-denied") throw { details: { code: "AUTHORIZATION_DENIED" } };
            return { context: testRequestBase.authorization, redacted: false };
          },
        },
      });
      const request = {
        ...testRequestBase,
        parentArtifactRefs: [parent],
        texts: ["冻结上下文"],
        maxInputBytes: 1024,
        maxBatchItems: 1,
      };
      if (state === "allowed")
        expect(await gateway.embed(request)).toMatchObject({
          authorization: testRequestBase.authorization,
          materialAccessDecisions: [material],
        });
      else
        await expect(gateway.embed(request)).rejects.toMatchObject({
          code: "MODEL_AUTHORIZATION_DENIED",
        });
      expect(embed).toHaveBeenCalledTimes(state === "allowed" ? 1 : 0);
      expect(authorizeMaterialBusinessAction).toHaveBeenCalledTimes(
        state === "project-denied" ? 0 : 1,
      );
    },
  );
  it.each([true, false])("公共材料决定当前可用=%s时模型入口按实际资格裁决", async (allowed) => {
    const authorization = {
      ...testRequestBase.authorization,
      projectId: "riskflow-system",
      grantedActions: ["read-source-content-and-originals"],
    };
    const decision = {
      schemaVersion: "1",
      context: authorization,
      ownerScope: { kind: "system" },
      action: "read-source-content-and-originals",
      materialIds: ["public-standard"],
      artifactRefs: [],
    };
    const request = {
      ...testRequestBase,
      projectId: authorization.projectId,
      authorization,
      requiredAction: decision.action,
      texts: ["公共资料"],
      maxInputBytes: 1024,
      maxBatchItems: 1,
      materialAccessDecisions: [decision],
    };
    const embed = vi.fn(async (input) => input);
    const gateway = createDeploymentAuthorizedModelGatewayV1({
      gateway: { embed },
      access: {
        verifyMaterialAccessDecision: vi.fn(async () => allowed),
        verifyDeploymentContext: vi.fn(async () => {
          throw new Error("unexpected engineering authorization");
        }),
      },
    });
    if (allowed)
      expect(await gateway.embed(request)).toMatchObject({ materialAccessDecisions: [decision] });
    else
      await expect(gateway.embed(request)).rejects.toMatchObject({
        code: "MODEL_AUTHORIZATION_DENIED",
      });
    expect(embed).toHaveBeenCalledTimes(allowed ? 1 : 0);
  });
  const requests = {
    completeStructured: structuredRequest(),
    embed: {
      ...testRequestBase,
      texts: ["工程文本"],
      maxInputBytes: 1024,
      maxBatchItems: 1,
    },
    streamConversation: {
      ...testRequestBase,
      conversationRef: { entityId: "conversation", versionId: "v1" },
      promptTemplateRef: { entityId: "prompt", versionId: "v1" },
      messages: [{ role: "user", content: "工程文本" }],
      maxOutputTokens: 128,
    },
  };
  it.each(Object.keys(requests))("%s 无父工件也必须复验，拒权不调用模型", async (method) => {
    let called = false;
    const gateway = createDeploymentAuthorizedModelGatewayV1({
      access: {
        verifyDeploymentContext: async () => {
          throw { details: { code: "AUTHORIZATION_DENIED" } };
        },
      },
      gateway: {
        [method]: () => {
          called = true;
        },
      },
    });
    if (method === "streamConversation") {
      const handle = gateway[method](requests[method]);
      await expect(handle.deltas.next()).rejects.toMatchObject({
        code: "MODEL_AUTHORIZATION_DENIED",
      });
      await expect(handle.completed).rejects.toMatchObject({
        code: "MODEL_AUTHORIZATION_DENIED",
      });
    } else {
      await expect(gateway[method](requests[method])).rejects.toMatchObject({
        code: "MODEL_AUTHORIZATION_DENIED",
      });
    }
    expect(called).toBe(false);
  });
  it("权限服务故障保持可重试技术错误", async () => {
    const gateway = createDeploymentAuthorizedModelGatewayV1({
      access: {
        verifyDeploymentContext: async () => {
          throw { details: { code: "ACCESS_TRANSIENT_FAILURE" } };
        },
      },
      gateway: {},
    });
    await expect(gateway.completeStructured(requests.completeStructured)).rejects.toMatchObject({
      code: "MODEL_SERVICE_UNAVAILABLE",
      retryable: true,
    });
  });
  it.each([
    ["completeStructured", true],
    ["completeStructured", false],
    ["embed", true],
    ["embed", false],
  ])("风险候选 %s 按父工件和原输入复验来源（允许=%s）", async (method, allowed) => {
    const sourceAccessGrantRefs = [{ kind: "source-access-grant", reference: ref("model-source") }];
    const contextGrant = { kind: "source-access-grant", reference: ref("review-source") };
    const unitScope = { kind: "spatial-scope", reference: ref("unit-scope") };
    const parentScope = { kind: "spatial-scope", reference: ref("parent-scope") };
    const request = structuredClone(requests[method]);
    request.authorization = {
      ...request.authorization,
      grantedActions: [request.requiredAction],
      spatialScopeRefs: [unitScope],
      sourceAccessGrantRefs,
    };
    const parent = {
      kind: "content-artifact",
      reference: { entityId: "model-context", versionId: `sha256:${"c".repeat(64)}` },
    };
    const secondParent = {
      ...parent,
      reference: { ...parent.reference, entityId: "second-context" },
    };
    const secondGrant = { kind: "source-access-grant", reference: ref("second-source") };
    request.parentArtifactRefs = [parent, secondParent];
    const invoke = vi.fn(async (input) => input.authorization.sourceAccessGrantRefs);
    const gateway = createDeploymentAuthorizedModelGatewayV1({
      readArtifactManifest: async (projectId, artifactRef) => {
        expect(projectId).toBe(request.projectId);
        return {
          access: {
            projectId,
            spatialScopeRefs: [parentScope],
            sourceAccessGrantRefs:
              artifactRef.reference.entityId === parent.reference.entityId
                ? [contextGrant]
                : [contextGrant, secondGrant],
          },
        };
      },
      access: {
        verifyDeploymentContext: async (input) => {
          expect(input.requestedSourceAccessGrantRefs).toEqual([
            ...sourceAccessGrantRefs,
            contextGrant,
            secondGrant,
          ]);
          expect(input.requestedSpatialScopeRefs).toHaveLength(2);
          expect(input.requestedSpatialScopeRefs).toEqual(
            expect.arrayContaining([unitScope, parentScope]),
          );
          return {
            redacted: !allowed,
            context: {
              ...request.authorization,
              spatialScopeRefs: input.requestedSpatialScopeRefs,
              sourceAccessGrantRefs: input.requestedSourceAccessGrantRefs,
            },
          };
        },
      },
      gateway: { [method]: invoke },
    });
    const result = gateway[method](request);
    if (allowed)
      await expect(result).resolves.toEqual([...sourceAccessGrantRefs, contextGrant, secondGrant]);
    else await expect(result).rejects.toMatchObject({ code: "MODEL_AUTHORIZATION_DENIED" });
    expect(invoke).toHaveBeenCalledTimes(allowed ? 1 : 0);
  });
  it("流在复验后创建并保留增量与终态", async () => {
    const verified = structuredClone(testRequestBase.authorization);
    const receipt = { invocationId: testRequestBase.invocationId };
    const delta = { text: "工程文本" };
    let seen;
    const gateway = createDeploymentAuthorizedModelGatewayV1({
      access: { verifyDeploymentContext: async () => ({ context: verified }) },
      gateway: {
        streamConversation: (request) => {
          seen = request;
          return {
            deltas: (async function* () {
              yield delta;
            })(),
            completed: Promise.resolve(receipt),
          };
        },
      },
    });
    const handle = gateway.streamConversation(requests.streamConversation);
    expect(seen).toBeUndefined();
    expect((await handle.deltas.next()).value).toBe(delta);
    expect(await handle.completed).toBe(receipt);
    expect(seen.authorization).toBe(verified);
  });
});

describe("模型父工件来源预检", () => {
  const parentRef = {
    kind: "content-artifact",
    reference: { entityId: "model-input", versionId: `sha256:${"a".repeat(64)}` },
  };
  it.each(["allowed", "missing", "denied", "revoked"])(
    "%s 按来源权限检查，无需预读全文",
    async (outcome) => {
      const request = {
        ...structuredRequest(),
        modelDeploymentRef: networkModels[0].config.deploymentRef,
        parentArtifactRefs: [parentRef],
      };
      const open = vi.fn();
      const readArtifactManifest = vi.fn(async () =>
        outcome === "missing"
          ? undefined
          : {
              artifactRef: parentRef,
              purposeCode: "agent-model-input",
              access: {
                projectId: request.projectId,
                spatialScopeRefs: request.authorization.spatialScopeRefs,
                sourceAccessGrantRefs:
                  outcome === "denied"
                    ? [{ kind: "source-access-grant", reference: ref("unavailable-grant") }]
                    : request.authorization.sourceAccessGrantRefs,
                authorizationPolicyRefs: [request.authorization.authorizationPolicyRef],
              },
            },
      );
      const fetcher = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("test-stop"));
      try {
        const gateway = createDeploymentModelGatewayV1({
          config: { ...deploymentConfig, models: networkModels },
          secrets: { [networkModels[0].config.credentialRef]: "test-credential" },
          access: {
            verifyDeploymentContext: async () => {
              if (outcome === "revoked") throw { details: { code: "AUTHORIZATION_DENIED" } };
              return { context: request.authorization };
            },
          },
          artifactStore: { open },
          readArtifactManifest,
        });
        await expect(
          gateway.completeStructured(request, z.object({ ok: z.boolean() })),
        ).rejects.toMatchObject({
          code: outcome === "allowed" ? "MODEL_SERVICE_UNAVAILABLE" : "MODEL_AUTHORIZATION_DENIED",
        });
        expect(open).not.toHaveBeenCalled();
        expect(fetcher).toHaveBeenCalledTimes(outcome === "allowed" ? 1 : 0);
      } finally {
        fetcher.mockRestore();
      }
    },
  );
});

const DELIVERY_CLI_PREFIXES = ["deployment:", "desktop:", "acceptance:"];

const scripts = JSON.parse(readFileSync(join(REPO_ROOT, "package.json"), "utf8")).scripts ?? {};

const deliveryCliEntries = Object.entries(scripts).filter(([name]) =>
  DELIVERY_CLI_PREFIXES.some((prefix) => name.startsWith(prefix)),
);

const ref = (entityId) => ({ entityId, versionId: "v1" });
const policyTypes = [
  "cleaning",
  "knowledge-validation",
  "hybrid-retrieval",
  "retrieval-acceptance",
  "retrieval-review",
  "risk-candidate",
  "identification-graph",
  "retry",
  "assessment-runtime",
  "warning-runtime",
  "response-generation",
  "response-validation",
  "response-agent",
  "calibration",
  "scoring-rules",
  "report-export",
];
const policyRefs = Object.fromEntries(
  policyTypes.map((type) => [
    type,
    type === "identification-graph" ? ref("identification-policy-set") : ref(`${type}-policy`),
  ]),
);
const chatModelRef = deploymentConfig.models[0].config.deploymentRef;
const embeddingModelRef = ref("embedding-model");
const policySetRef = policyRefs["identification-graph"];
const approval = {
  approvedBy: "operator-01",
  approvedAt: "2030-01-01T00:00:00.000Z",
  releaseId: deploymentConfig.releaseId,
};

const agentBudget = (name, modelDeploymentRef = chatModelRef) => ({
  schemaVersion: "1",
  policyRef: ref(`${name}-budget`),
  modelDeploymentRef,
  promptTemplateRef: ref(`${name}-prompt`),
  toolPolicyRef: ref(`${name}-tools`),
  maxModelInvocations: 2,
  maxToolInvocations: 4,
  maxContextTokens: 4096,
  maxInputBytes: 4096,
  maxOutputBytes: 4096,
  maxCandidates: 2,
  maxObjects: 16,
  maxSupplementarySearches: 0,
  maxCorrections: 1,
  maxTransientRetries: 1,
  maxConcurrentActions: 1,
  maxWallClockMs: 60_000,
});

const agentFields = (name, budget = agentBudget(name)) => ({
  definitionRef: ref(`${name}-definition`),
  modelDeploymentRef: budget.modelDeploymentRef,
  promptTemplateRef: budget.promptTemplateRef,
  toolPolicyRef: budget.toolPolicyRef,
  budgetPolicyRef: budget.policyRef,
  incrementSchemaRef: ref(`${name}-increment`),
  validationPolicyRef: ref(`${name}-validation`),
  budgetPolicy: budget,
});

const sharedAgentFields = (name) => {
  const budgetPolicy = agentBudget(name);
  return {
    definitionRef: ref(`${name}-definition`),
    toolPolicyRef: budgetPolicy.toolPolicyRef,
    incrementSchemaRef: ref(`${name}-increment`),
    validationPolicyRef: ref(`${name}-validation`),
    budgetPolicy,
  };
};

const retry = {
  schemaVersion: "1",
  policyRef: policyRefs.retry,
  maxAttempts: 3,
  backoffMs: 250,
};
const riskCandidate = {
  generation: {
    schemaVersion: "1",
    policyRef: ref("candidate-generation"),
    policySetRef: {
      kind: "identification-policy-set",
      reference: policySetRef,
    },
    outputSchemaRef: ref("candidate-output-schema"),
    budgetPolicyRef: ref("candidate-generation-budget"),
    budget: {
      maxCandidates: 4,
      maxOutputBytes: 4096,
      maxTotalTokens: 1000,
      maxWallClockMs: 5000,
      maxRepairRounds: 1,
    },
  },
  validation: {
    schemaVersion: "1",
    policyRef: ref("candidate-validation"),
    policySetRef: {
      kind: "identification-policy-set",
      reference: policySetRef,
    },
    ruleValidationPolicyRef: ref("candidate-rule-validation"),
    allowedMechanismTypes: [],
    requiredMechanismTypes: [],
    requiredRelationTypes: [],
    repairableReasonCodes: [
      "candidate-schema-invalid",
      "candidate-node-mismatch",
      "candidate-relation-endpoint-missing",
      "candidate-evidence-not-frozen",
      "candidate-mechanism-not-applicable",
    ],
  },
  merge: {
    schemaVersion: "1",
    policyRef: ref("candidate-merge"),
    policySetRef: {
      kind: "identification-policy-set",
      reference: policySetRef,
    },
    embeddingDeploymentRef: embeddingModelRef,
    embeddingBudgetPolicyRef: ref("candidate-embedding-budget"),
    relatedNodeIds: [],
    riskEventCosineThreshold: 0.9,
    evidenceSetSimilarityThreshold: 0.8,
    weights: { processNode: 0.4, riskEvent: 0.35, evidence: 0.25 },
    groupThreshold: 0.8,
    maxGroupMembers: 4,
    memberOrder: "candidate-ref-ascending",
    tieBreak: "lexicographically-smallest-candidate-ref",
  },
  confidence: {
    schemaVersion: "1",
    policyRef: ref("candidate-confidence"),
    policySetRef: {
      kind: "identification-policy-set",
      reference: policySetRef,
    },
    weights: {
      modelConfidence: 0.4,
      ruleConsistency: 0.3,
      simulationConstraint: 0.1,
      multiSourceMerge: 0.2,
    },
    requiredBasis: ["model-confidence"],
    missingBasisBehavior: "block",
    roundingDecimals: 2,
  },
  forcedReview: {
    schemaVersion: "1",
    policyRef: ref("candidate-forced-review"),
    policySetRef: {
      kind: "identification-policy-set",
      reference: policySetRef,
    },
    autoAcceptanceThreshold: 0.9,
    forcedReviewReasonCodes: [],
    reviewPolicyRef: ref("candidate-review"),
  },
};

const bodiesForProject = (projectId) => {
  const cleaningAgent = agentFields("cleaning");
  const knowledgeAgent = agentFields("knowledge-validation");
  const retryPolicyRef = policyRefs.retry;
  const warningAggregationPolicy = {
    schemaVersion: "1",
    policyRef: ref("warning-aggregation"),
    projectId,
    responseDirectionByTriggerType: {
      风险等级超过风险可接受阈值: "direction-risk",
      监测指标越限: "direction-monitoring",
      "趋势/加速度/异常评分越限": "direction-trend",
      多指标联合规则命中: "direction-joint",
    },
  };
  const notificationPolicy = {
    schemaVersion: "1",
    policyRef: ref("notification"),
    projectId,
    channel: "in-app",
    recipientActorIds: ["operator-01"],
  };
  const hybridRetrieval = {
    schemaVersion: "1",
    policyRef: policyRefs["hybrid-retrieval"],
    evidenceBaseDefinitionType: "retrieval-evidence-base",
    modelDeploymentRef: embeddingModelRef,
    dense: { vectorName: "dense", dimensions: 8, distance: "cosine" },
    bm25: {
      vectorName: "bm25",
      model: "qdrant/bm25",
      tokenizer: "multilingual",
      language: "zh-CN",
      stemmer: "none",
      stopwords: [],
    },
    densePrefetchLimit: 5,
    bm25PrefetchLimit: 5,
    topK: 5,
    rrf: { k: 60, denseWeight: 1, bm25Weight: 1 },
    memberBatchLimit: 10,
    memberByteLimit: 1024,
    memberLimit: 10,
    embeddingTimeoutMs: 1000,
    projectionTimeoutMs: 1000,
    acceptancePolicyRef: policyRefs["retrieval-acceptance"],
    projectionCompatibilityRef: ref("projection-compatibility"),
  };
  const assessmentRuntime = {
    schemaVersion: "1",
    projectId,
    warningAggregationPolicyRef: warningAggregationPolicy.policyRef,
    notificationPolicyRef: notificationPolicy.policyRef,
    responseGenerationPolicyRef: policyRefs["response-generation"],
    responseValidationPolicyRef: policyRefs["response-validation"],
    responseAgentPolicyRef: policyRefs["response-agent"],
    calibrationAgentPolicyRef: policyRefs.calibration,
    retryPolicyRef,
    reviewPolicyRef: ref("assessment-review"),
    modelDeploymentRef: chatModelRef,
    promptTemplateRef: ref("assessment-prompt"),
  };
  return {
    cleaning: {
      schemaVersion: "2",
      policyRef: policyRefs.cleaning,
      allowedExclusionReasonCodes: ["duplicate-content"],
      protectedSegmentKinds: ["monitoring-window"],
      documentRules: [
        { inputKind: "csv", requiredSegmentKinds: ["table"] },
        { inputKind: "xlsx", requiredSegmentKinds: ["table"] },
        { inputKind: "docx", requiredSegmentKinds: ["chapter", "table"] },
        { inputKind: "text-pdf", requiredSegmentKinds: ["chapter", "table"] },
        { inputKind: "ocr-layout", requiredSegmentKinds: ["chapter", "table"] },
      ],
      protectedMonitoringSelectionReasons: ["latest-valid"],
      minimumRetainedSampleRatio: 0.5,
      minimumDocumentCoverageRatio: 0.5,
      tools: {
        documentSegmentToolRef: ref("document-segment-tool"),
        monitoringSnapshotToolRef: ref("monitoring-snapshot-tool"),
        maxSegmentsPerRead: 10,
        maxMonitoringItemsPerRead: 10,
      },
      agent: cleaningAgent,
    },
    "knowledge-validation": {
      schemaVersion: "1",
      policyRef: policyRefs["knowledge-validation"],
      criticalProcessKinds: ["扩径准备"],
      coverage: [{ processKind: "扩径准备", minimumMechanisms: 1, minimumEvidence: 1 }],
      allowedStandardLevels: ["national"],
      allowedCaseConstructionMethods: ["盾构"],
      maxEntriesPerPackage: 128,
      tools: {
        segmentSliceToolRef: ref("knowledge-segment-slice"),
        baselineKnowledgeToolRef: ref("knowledge-baseline-read"),
      },
      agent: {
        ...agentFields("knowledge-validation", knowledgeAgent.budgetPolicy),
        budgetPolicyRef: knowledgeAgent.budgetPolicyRef,
      },
    },
    "hybrid-retrieval": hybridRetrieval,
    "retrieval-acceptance": {
      schemaVersion: "1",
      acceptancePolicyRef: policyRefs["retrieval-acceptance"],
      datasetRef: ref("retrieval-dataset"),
      syntheticSample: true,
      topK: 5,
      denseRecallAt5Min: 0.8,
      bm25RecallAt5Min: 0.8,
      rrfRecallAt5Min: 0.85,
      rrfNdcgAt5Min: 0.75,
      reconciliationRatioMin: 1,
      authorizationLeakageMax: 0,
      qdrantQueryP95MsMax: 120,
      warmupRuns: 1,
      measuredRuns: 3,
    },
    "retrieval-review": {
      schemaVersion: "1",
      policyRef: policyRefs["retrieval-review"],
      definitionRef: ref("retrieval-review-definition"),
      toolPolicyRef: ref("retrieval-review-tools"),
      incrementSchemaRef: ref("retrieval-review-increment"),
      validationPolicyRef: ref("retrieval-review-validation"),
      readFrozenResultToolRef: ref("read-frozen-result"),
      resupplementToolRef: ref("resupplement"),
      budgetPolicyRef: ref("retrieval-review-budget"),
      budgetPolicy: { ...agentBudget("retrieval-review"), maxSupplementarySearches: 2 },
      modelDeploymentRef: chatModelRef,
      promptTemplateRef: ref("retrieval-review-prompt"),
      maxCandidateMembers: 8,
      maxResupplements: 2,
      allowedSupplementIntentCodes: ["settlement"],
      modelMaxOutputTokens: 1024,
    },
    "risk-candidate": riskCandidate,
    "identification-graph": {
      schemaVersion: "1",
      policySetRef: {
        kind: "identification-policy-set",
        reference: policySetRef,
      },
      retrievalPolicyRef: hybridRetrieval.policyRef,
      retrievalReviewAgentPolicyRef: policyRefs["retrieval-review"],
      repairPolicyRef: riskCandidate.validation.policyRef,
      confidencePolicyRef: riskCandidate.confidence.policyRef,
      forcedReviewPolicyRef: riskCandidate.forcedReview.policyRef,
      mergePolicyRef: riskCandidate.merge.policyRef,
      ruleValidationPolicyRef: riskCandidate.validation.ruleValidationPolicyRef,
      retryPolicyRef,
      modelDeploymentRef: chatModelRef,
      promptTemplateRef: ref("identification-graph-prompt"),
      retryPolicy: retry,
    },
    retry,
    "assessment-runtime": assessmentRuntime,
    "warning-runtime": {
      schemaVersion: "1",
      projectId,
      warningAggregationPolicy,
      notificationPolicy,
    },
    "response-generation": {
      schemaVersion: "1",
      policyRef: policyRefs["response-generation"],
      projectId,
      bindings: [],
    },
    "response-validation": {
      schemaVersion: "1",
      policyRef: policyRefs["response-validation"],
      projectId,
      targetIndicators: [{ indicatorItem: "indicator-1", targetValue: 5 }],
      reviewedStandardEvidence: [],
      contraindicationRules: [],
      executableProcessStatuses: ["掘进"],
    },
    "response-agent": {
      schemaVersion: "1",
      policyRef: policyRefs["response-agent"],
      projectId,
      ...sharedAgentFields("response-agent"),
    },
    calibration: {
      schemaVersion: "1",
      policyRef: policyRefs.calibration,
      projectId,
      ...sharedAgentFields("calibration"),
      evidenceRequirementCount: 1,
      maxOperations: 1,
    },
    "scoring-rules": {
      schemaVersion: "1",
      policyRef: policyRefs["scoring-rules"],
      compatibilityRef: ref("scoring-compatibility"),
      assemblyPolicyRef: ref("scoring-assembly"),
      conflictPriorityPolicyRef: ref("scoring-conflict-priority"),
      allowedSourceStandardKinds: ["national"],
      tools: {
        standardSegmentToolRef: ref("scoring-standard-segment"),
        indicatorCatalogToolRef: ref("scoring-indicator-catalog"),
        maxSegmentsPerRead: 16,
        maxIndicatorsPerRead: 16,
      },
      agent: agentFields("scoring"),
    },
    "report-export": {
      schemaVersion: "1",
      policyRef: policyRefs["report-export"],
      format: "json",
      queryTypes: ["risk-overview"],
      sections: ["run-summary", "report-fact", "report-absence"],
      maxPages: 2,
      maxItems: 20,
      maxBytes: 65_536,
    },
  };
};

const bindingFor = (projectId) => ({
  ...structuredClone(deploymentConfig.projectBindings[0]),
  projectId,
  policyCatalogRef: structuredClone(deploymentConfig.policyCatalog.catalogRef),
  policyRefs: structuredClone(policyRefs),
});

const deploymentPolicies = (projectIds = ["project-rail-01", "project-rail-02"]) => {
  const config = structuredClone(deploymentConfig);
  config.projectBindings = projectIds.map(bindingFor);
  config.models.push({
    backend: "network-api",
    config: {
      schemaVersion: "1",
      protocol: "ollama-embed",
      deploymentRef: embeddingModelRef,
      serviceContractRef: ref("embedding-service"),
      modelVersionRef: ref("embedding-model-version"),
      baseUrl: "http://192.168.13.11:11434",
      modelId: "embedding-model",
      capabilities: ["embed"],
      embeddingDimensions: 8,
      contextWindowTokens: 4096,
      requestTimeoutMs: 30_000,
      streamIdleTimeoutMs: 10_000,
      maxResponseBytes: 1_048_576,
      maxInputBytes: 65_536,
      maxBatchItems: 1,
      inputTokenUpperBoundPolicy: {
        maxTokensPerInputByte: 1,
        requestOverheadTokens: 64,
      },
      expectedServerVersion: "0.5.0",
      expectedModelDigest: "a".repeat(64),
    },
  });
  const entries = projectIds.flatMap((projectId) =>
    Object.entries(bodiesForProject(projectId)).map(([policyType, body]) => ({
      schemaVersion: 1,
      projectId,
      policyType,
      policyRef: policyRefs[policyType],
      approval: structuredClone(approval),
      body: structuredClone(body),
    })),
  );
  return {
    config,
    catalog: {
      schemaVersion: 1,
      catalogRef: structuredClone(config.policyCatalog.catalogRef),
      downstreamAuthorization: {
        policyRef: ref("downstream-authorization"),
        bindings: [
          { rootBranch: "workflow.start-run", downstreamBranches: ["agent-task.start-task"] },
        ],
      },
      purpose: config.purpose,
      entries,
    },
  };
};

const expectPolicyCode = (run, code) => {
  let error;
  try {
    run();
  } catch (caught) {
    error = caught;
  }
  expect(error?.code ?? error?.message).toBe(code);
};

describe("部署策略绑定解析", () => {
  it("公共检索独立解析系统策略，缺精确版本不选择工程策略", () => {
    const { config, catalog } = deploymentPolicies(["project-rail-01"]);
    const original = catalog.entries.find((entry) => entry.policyType === "hybrid-retrieval");
    const acceptance = catalog.entries.find((entry) => entry.policyType === "retrieval-acceptance");
    catalog.entries.push(
      ...[original, acceptance].map((entry) => ({
        ...structuredClone(entry),
        projectId: "riskflow-system",
      })),
    );
    config.publicRetrieval = {
      policyRef: original.policyRef,
      budgetPolicyRef: ref("public-retrieval-budget"),
    };
    expect(resolveDeploymentPoliciesV1({ config, catalog }).publicRetrieval).toMatchObject({
      policy: original.body,
      acceptance: acceptance.body,
      budgetPolicyRef: config.publicRetrieval.budgetPolicyRef,
    });
    config.publicRetrieval.policyRef = ref("missing-public-policy");
    expectPolicyCode(
      () => resolveDeploymentPoliciesV1({ config, catalog }),
      "DEPLOYMENT_POLICY_NOT_FOUND",
    );
  });
  it("候选和评分编制只引用目录预算，成员归属由清单确定", () => {
    const { config, catalog } = deploymentPolicies(["project-rail-01"]);
    const candidate = catalog.entries.find((entry) => entry.policyType === "risk-candidate");
    const scoring = catalog.entries.find((entry) => entry.policyType === "scoring-rules");
    const candidateBudget = candidate.body.generation.budget;
    const scoringAgent = scoring.body.agent;
    const expectedScoring = structuredClone(scoring.body);
    for (const policy of Object.values(candidate.body)) delete policy.policySetRef;
    delete candidate.body.generation.budget;
    candidate.body.generation.schemaVersion = "2";
    scoring.body.schemaVersion = "2";
    scoring.body.agent = {
      definitionRef: scoringAgent.definitionRef,
      incrementSchemaRef: scoringAgent.incrementSchemaRef,
      validationPolicyRef: scoringAgent.validationPolicyRef,
      budgetPolicyRef: scoringAgent.budgetPolicyRef,
    };
    catalog.budgetPolicies = [
      {
        schemaVersion: 1,
        projectId: candidate.projectId,
        policyType: "risk-candidate-budget",
        policyRef: candidate.body.generation.budgetPolicyRef,
        approval,
        body: candidateBudget,
      },
      {
        schemaVersion: 1,
        projectId: scoring.projectId,
        policyType: "agent-task-budget",
        policyRef: scoringAgent.budgetPolicyRef,
        approval,
        body: scoringAgent.budgetPolicy,
      },
    ];
    const project = resolveDeploymentPoliciesV1({ config, catalog }).resolveProject(
      candidate.projectId,
    );
    expect(project.policies["risk-candidate"].generation.budget).toEqual(candidateBudget);
    expect(project.policies["scoring-rules"]).toEqual(expectedScoring);
    catalog.budgetPolicies = [];
    expectPolicyCode(
      () => resolveDeploymentPoliciesV1({ config, catalog }),
      "DEPLOYMENT_POLICY_NOT_FOUND",
    );
  });
  it("缺少处置及校准配置时仍解析已经具备的识别和评分配置", () => {
    const { config, catalog } = deploymentPolicies();
    for (const binding of config.projectBindings) {
      for (const kind of [
        "response-generation",
        "response-validation",
        "response-agent",
        "calibration",
      ])
        delete binding.policyRefs[kind];
    }
    catalog.entries = catalog.entries.filter(
      (entry) =>
        !["response-generation", "response-validation", "response-agent", "calibration"].includes(
          entry.policyType,
        ),
    );
    const project = resolveDeploymentPoliciesV1({ config, catalog }).resolveProject(
      "project-rail-01",
    );
    expect(project.policies["assessment-runtime"]).toBeDefined();
    expect(project.policies["identification-graph"]).toBeDefined();
    expect(project.policies.calibration).toBeUndefined();
  });
  it("解析完整的 16 类目录，并允许不同工程仅在 Agent 正文 projectId 上不同", () => {
    const { config, catalog } = deploymentPolicies();
    const resolved = resolveDeploymentPoliciesV1({ config, catalog });

    for (const projectId of ["project-rail-01", "project-rail-02"]) {
      const project = resolved.resolveProject(projectId);
      expect(Object.keys(project.policies)).toHaveLength(16);
      expect(project.policies["response-agent"].projectId).toBe(projectId);
      expect(project.policies.calibration.projectId).toBe(projectId);
    }
  });

  it("catalog 完整版本引用不一致时拒绝解析", () => {
    const { config, catalog } = deploymentPolicies();
    config.policyCatalog.catalogRef.versionId = "2";

    expectPolicyCode(
      () => resolveDeploymentPoliciesV1({ config, catalog }),
      "DEPLOYMENT_POLICY_CATALOG_IDENTITY_MISMATCH",
    );
  });

  it("软件release变化后复用原批准的策略版本", () => {
    const { config, catalog } = deploymentPolicies();
    catalog.entries[0].approval.releaseId = "release-other";

    expect(
      resolveDeploymentPoliciesV1({ config, catalog }).resolveProject("project-rail-01"),
    ).toBeDefined();
  });

  it("工程绑定引用缺失策略版本时不回退到目录中的其他版本", () => {
    const { config, catalog } = deploymentPolicies();
    config.projectBindings[0].policyRefs.calibration = ref("calibration-other");

    expectPolicyCode(
      () => resolveDeploymentPoliciesV1({ config, catalog }),
      "DEPLOYMENT_POLICY_NOT_FOUND",
    );
  });

  it("graph 与候选策略的 retry 成员引用漂移时拒绝解析", () => {
    const { config, catalog } = deploymentPolicies();
    const retryEntry = catalog.entries.find(
      (entry) => entry.projectId === "project-rail-01" && entry.policyType === "retry",
    );
    const changedRetryRef = ref("retry-v2");
    config.projectBindings[0].policyRefs.retry = changedRetryRef;
    retryEntry.policyRef = changedRetryRef;
    retryEntry.body.policyRef = changedRetryRef;

    expectPolicyCode(
      () => resolveDeploymentPoliciesV1({ config, catalog }),
      "DEPLOYMENT_POLICY_MEMBER_MISMATCH",
    );
  });

  it("多工程共享 Agent 策略的预算不同则拒绝解析", () => {
    const { config, catalog } = deploymentPolicies();
    const policy = catalog.entries.find(
      (entry) => entry.projectId === "project-rail-02" && entry.policyType === "response-agent",
    );
    policy.body.budgetPolicy.maxModelInvocations = 3;

    expectPolicyCode(
      () => resolveDeploymentPoliciesV1({ config, catalog }),
      "DEPLOYMENT_SHARED_AGENT_POLICY_MISMATCH",
    );
  });

  it("embedding 模型维度与 hybrid 策略不符时拒绝解析", () => {
    const { config, catalog } = deploymentPolicies();
    config.models.find(
      ({ config: model }) => model.deploymentRef.entityId === embeddingModelRef.entityId,
    ).config.embeddingDimensions = 16;

    expectPolicyCode(
      () => resolveDeploymentPoliciesV1({ config, catalog }),
      "DEPLOYMENT_POLICY_MODEL_MISMATCH",
    );
  });
});

describe("运行授权精确复验", () => {
  const authorization = testRequestBase.authorization;
  const setup = () => {
    const calls = [];
    const source = {
      context: authorization,
      branch: "workflow.start-run",
      invocationId: "original-command",
      sourceVersionRefs: [],
    };
    const access = {
      readDeploymentAuthorizationSource: async () => source,
      verify: async (input) => {
        calls.push(input);
        return { context: authorization };
      },
    };
    const downstream = [];
    const derivedContext = { ...authorization, grantedActions: ["read-project-business-facts"] };
    const port = createDeploymentRuntimeAuthorizationV1({
      access,
      authorizationScope: {
        authorizeDownstream: async (input) => {
          downstream.push(input);
          return derivedContext;
        },
      },
    });
    return { port, source, calls, downstream, derivedContext, access };
  };
  it("原身份复验使用登记调用；派生身份签发批准的精确分支", async () => {
    const { port, calls, downstream, derivedContext } = setup();
    const request = {
      authorization,
      invocationId: "original-command",
      branch: "workflow.start-run",
    };
    await expect(port.verifyCurrent(request)).resolves.toEqual(authorization);
    expect(downstream).toHaveLength(0);
    await expect(
      port.verifyCurrent({
        ...request,
        invocationId: "derived-action",
        branch: "risk-identification.run-read",
        requestedSourceVersionRefs: [],
      }),
    ).resolves.toEqual(derivedContext);
    expect(calls[1]).toMatchObject({
      invocationId: "original-command",
      branch: "workflow.start-run",
      requestedSpatialScopeRefs: authorization.spatialScopeRefs,
    });
    expect(downstream[0]).toMatchObject({
      projectId: authorization.projectId,
      actorId: authorization.actorId,
      invocationId: "derived-action",
      branch: "risk-identification.run-read",
      requestedSpatialScopeRefs: authorization.spatialScopeRefs,
      requestedSourceVersionRefs: [],
    });
  });
  it("D-52 当前父恢复身份直接复验，不派生另一启动分支", async () => {
    const { port, source, calls, downstream } = setup();
    source.branch = "workflow.resume-run";
    source.invocationId = "actual-parent-resume";
    expect(
      await port.verifyCurrent({
        authorization,
        projectId: authorization.projectId,
        actorId: authorization.actorId,
        invocationId: source.invocationId,
        branch: source.branch,
      }),
    ).toEqual(authorization);
    expect(downstream).toHaveLength(0);
    expect(calls).toEqual([
      expect.objectContaining({
        invocationId: source.invocationId,
        branch: "workflow.resume-run",
      }),
    ]);
  });

  it("历史快照变化不阻断当前权限，错主体与真实撤权仍拒绝，数据库故障继续抛出", async () => {
    const { port, source, calls, downstream, access } = setup();
    const request = {
      authorization,
      invocationId: "derived-action",
      branch: "risk-identification.run-read",
    };
    await expect(port.verifyCurrent({ ...request, actorId: "other" })).resolves.toBeUndefined();
    source.context = { ...authorization, decidedAt: "2030-01-02T00:00:00.000Z" };
    await expect(port.verifyCurrent(request)).resolves.toBeDefined();
    expect(calls).toHaveLength(1);
    downstream.length = 0;
    source.context = authorization;
    access.verify = async () => {
      throw new AccessServiceError({
        code: "SESSION_EXPIRED",
        retryable: false,
        stage: "runtime-verify",
        occurredAt: authorization.decidedAt,
        diagnosticRef: { kind: "diagnostic-artifact", reference: ref("authorization-diagnostic") },
        contextRefs: [],
      });
    };
    await expect(port.verifyCurrent(request)).resolves.toBeUndefined();
    expect(downstream).toHaveLength(0);
    const databaseError = new Error("database-unavailable");
    access.verify = async () => {
      throw databaseError;
    };
    await expect(port.verifyCurrent(request)).rejects.toBe(databaseError);
  });
});

describe("生产调用的授权作用域", () => {
  const authorization = testRequestBase.authorization;
  const runRef = (entityId) => ({ kind: "workflow-run", reference: { entityId, versionId: "1" } });
  const setup = (sourceOverrides = {}) => {
    const calls = [];
    const access = {
      readDeploymentAuthorizationSource: async () => ({
        context: authorization,
        branch: "workflow.start-run",
        sourceVersionRefs: [],
        ...sourceOverrides,
      }),
      authorize: async () => ({ context: authorization }),
      readSession: vi.fn(async () => ({
        accountRef: { entityId: authorization.actorId, versionId: "1" },
      })),
      authorizeBusinessAction: async (input) => {
        calls.push(input);
        return { context: authorization, redacted: false };
      },
      verify: vi.fn(async () => ({ context: authorization, redacted: false })),
    };
    const boundary = createDeploymentAuthorizationScopeV1({
      access,
      deploymentAuthorization: {
        issueDownstreamContexts: async (input) => calls.push(input),
        resolveDownstreamContext: async (input) => {
          calls.push(input);
          return input.root;
        },
      },
      policy: {
        bindings: [
          { rootBranch: "workflow.start-run", downstreamBranches: ["agent-task.start-task"] },
        ],
      },
    });
    return { boundary, calls, access };
  };
  it.each([false, true])(
    "显式资料 grant 决定工件范围，缺省时沿用登记范围：%s",
    async (explicit) => {
      const source = { kind: "source-version", reference: ref("original-source") };
      const grant = { kind: "source-access-grant", reference: ref("input-source-grant") };
      const { boundary, calls } = setup({ sourceVersionRefs: [source] });
      await boundary.run(
        {
          authorization,
          causalRunRef: runRef("parent-run"),
        },
        () =>
          boundary.access.verifyDeploymentContext({
            authorizationContextRef: authorization.authorizationContextRef,
            projectId: authorization.projectId,
            actorId: authorization.actorId,
            requiredActions: ["start-assessment"],
            requestedSpatialScopeRefs: [],
            requestedSourceVersionRefs: [],
            ...(explicit ? { requestedSourceAccessGrantRefs: [grant] } : {}),
            requestedAt: authorization.decidedAt,
          }),
      );
      expect(calls.at(-1).requestedSourceVersionRefs).toEqual(explicit ? [] : [source]);
      expect(calls.at(-1).requestedSourceAccessGrantRefs).toEqual(explicit ? [grant] : undefined);
    },
  );
  it.each(["verify", "verifyDeploymentContext"])(
    "%s 按原上下文范围复验，保留明确请求并拒绝撤权及未知引用",
    async (method) => {
      const ownScope = { kind: "spatial-scope", reference: ref("scope:own") };
      const otherScope = { kind: "spatial-scope", reference: ref("scope:other") };
      const ownSource = { kind: "source-version", reference: ref("source:own") };
      const otherSource = { kind: "source-version", reference: ref("source:other") };
      const ambient = {
        ...authorization,
        authorizationContextRef: {
          kind: "authorization-context",
          reference: ref("ambient-context"),
        },
        grantedActions: ["start-assessment"],
        spatialScopeRefs: [ownScope, otherScope],
      };
      const original = {
        ...ambient,
        authorizationContextRef: {
          kind: "authorization-context",
          reference: ref("original-context"),
        },
        spatialScopeRefs: [ownScope],
      };
      const sources = new Map([
        ["ambient-context", { context: ambient, sourceVersionRefs: [ownSource, otherSource] }],
        ["original-context", { context: original, sourceVersionRefs: [ownSource] }],
      ]);
      let allowed = true;
      const reauthorize = vi.fn(async (input) => {
        if (!allowed) throw Error("CURRENT_AUTHORIZATION_DENIED");
        return {
          context: {
            ...original,
            sourceAccessGrantRefs: input.requestedSourceVersionRefs.map((source) => ({
              kind: "source-access-grant",
              reference: ref(source.reference.entityId, "current"),
            })),
          },
          redacted: false,
        };
      });
      const boundary = createDeploymentAuthorizationScopeV1({
        access: {
          readDeploymentAuthorizationSource: async (input) =>
            sources.get(input.authorizationContextRef.reference.entityId),
          authorizeBusinessAction: reauthorize,
        },
      });
      const request = {
        authorizationContextRef: original.authorizationContextRef,
        projectId: original.projectId,
        actorId: original.actorId,
        invocationId: "verify-own",
        ...(method === "verify"
          ? { branch: "workflow.start-run" }
          : { requiredActions: ["start-assessment"] }),
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
      };
      const run = (operation) =>
        boundary.run({ authorization: ambient, causalRunRef: runRef("scope-parent") }, operation);
      await run(async () => {
        const current = await boundary.access[method](request);
        expect(reauthorize.mock.calls.at(-1)[0]).toMatchObject({
          requestedSpatialScopeRefs: [ownScope],
          requestedSourceVersionRefs: [ownSource],
          authorizationContextRef: original.authorizationContextRef,
        });
        expect(current.context.sourceAccessGrantRefs).toEqual([
          { kind: "source-access-grant", reference: ref(ownSource.reference.entityId, "current") },
        ]);
        await boundary.access[method]({
          ...request,
          invocationId: "verify-explicit",
          requestedSpatialScopeRefs: [otherScope],
          requestedSourceVersionRefs: [otherSource],
        });
        expect(reauthorize.mock.calls.at(-1)[0]).toMatchObject({
          requestedSpatialScopeRefs: [otherScope],
          requestedSourceVersionRefs: [otherSource],
        });
        await boundary.authorizeDownstream({
          projectId: ambient.projectId,
          actorId: ambient.actorId,
          branch: "workflow.start-run",
          invocationId: "new-empty",
          requestedSpatialScopeRefs: [],
          requestedSourceVersionRefs: [],
        });
        expect(reauthorize.mock.calls.at(-1)[0]).toMatchObject({
          requestedSpatialScopeRefs: [],
          requestedSourceVersionRefs: [],
        });
        const calls = reauthorize.mock.calls.length;
        await expect(
          boundary.access[method]({
            ...request,
            authorizationContextRef: { kind: "authorization-context", reference: ref("unknown") },
          }),
        ).rejects.toThrow();
        expect(reauthorize).toHaveBeenCalledTimes(calls);
      });
      allowed = false;
      await expect(run(() => boundary.access[method](request))).rejects.toThrow();
    },
  );
  it("任务租约作用域统一复验模型、工件与领域访问，并保留原幂等身份", async () => {
    const branch = "agent-task.start-task";
    const admission = { ...authorization, grantedActions: ["manage-assistant-task"] };
    const source = {
      context: admission,
      invocationId: "control:c24-action:task-admission",
      branch,
      sourceVersionRefs: [],
    };
    let allowed = true;
    let taskFailure;
    const reauthorize = vi.fn(async () => {
      if (taskFailure !== undefined) throw taskFailure;
      if (!allowed) throw { details: { code: "AUTHORIZATION_DENIED" } };
      return {
        context: admission,
        admissionContext: admission,
        contextRef: admission.authorizationContextRef,
        redacted: false,
      };
    });
    const access = {
      readDeploymentAuthorizationSource: async () => source,
      authorizeBusinessAction: reauthorize,
      verify: async () => {
        throw Error("ordinary context expired");
      },
    };
    const boundary = createDeploymentAuthorizationScopeV1({
      access,
      deploymentAuthorization: {},
      policy: { bindings: [] },
    });
    const task = {
      envelope: {
        commandId: "task-admission",
        authorization: admission,
        parentRunRef: runRef("task-parent"),
        agentTaskRef: { reference: ref("task") },
      },
    };
    const execution = { workerId: "worker", leaseToken: "private-lease" };
    const model = vi.fn(async () => ({ kind: "model-result" }));
    const gateway = createDeploymentAuthorizedModelGatewayV1({
      access: boundary.access,
      gateway: { completeStructured: model },
    });
    const put = vi.fn(async () => ({ kind: "artifact-result" }));
    const store = createDeploymentAuthorizedArtifactStoreV1({
      access: boundary.access,
      store: { put },
    });
    const artifact = {
      schemaVersion: "1",
      commandId: "task-artifact",
      idempotencyKey: "task-artifact",
      projectId: admission.projectId,
      actorId: admission.actorId,
      issuedAt: admission.decidedAt,
      authorization: admission,
      requiredAction: "manage-assistant-task",
      artifactId: "task-artifact",
      artifactKind: "content",
      purposeCode: "agent-model-input",
      mediaType: "application/json",
      parentArtifactRefs: [],
      evidenceReferences: [],
      additionalSpatialScopeRefs: [],
      additionalSourceAccessGrantRefs: [],
    };
    await boundary.runTask(
      task,
      async () => {
        boundary.setTaskAction("task-action-1");
        await boundary.access.verify({
          authorizationContextRef: admission.authorizationContextRef,
          projectId: admission.projectId,
          branch,
          invocationId: task.envelope.commandId,
          requestedSpatialScopeRefs: [],
          requestedSourceVersionRefs: [],
        });
        await gateway.completeStructured(
          {
            ...structuredRequest(),
            authorization: admission,
            requiredAction: "manage-assistant-task",
          },
          {},
        );
        await store.put(artifact, []);
        expect(put.mock.calls[0][0]).toEqual(artifact);
        expect(model.mock.calls[0][0].authorization).toEqual(admission);
        await boundary.authorizeDownstream({
          projectId: admission.projectId,
          actorId: admission.actorId,
          branch,
          invocationId: "tool-action",
          requestedSpatialScopeRefs: [],
          requestedSourceVersionRefs: [],
        });
        await boundary.access.verify({
          authorizationContextRef: admission.authorizationContextRef,
          projectId: admission.projectId,
          branch,
          invocationId: "tool-action",
          requestedSpatialScopeRefs: [],
          requestedSourceVersionRefs: [],
        });
        const contextAuthority = createDeploymentIdentificationAuthorizationV1({
          access: boundary.access,
          authorizationScope: boundary,
        }).identificationContext;
        const contextVerify = {
          authorization: admission,
          invocationId: "tool-action",
          branch,
          requestedSpatialScopeRefs: [],
          requestedSourceVersionRefs: [],
        };
        expect(await contextAuthority.verifyCurrent(contextVerify)).toEqual(admission);
        expect(
          await contextAuthority.verifyCurrent({ ...contextVerify, invocationId: "another-read" }),
        ).toEqual(admission);
        expect(
          reauthorize.mock.calls.every(
            ([request]) =>
              request.taskRef.reference.entityId ===
                task.envelope.agentTaskRef.reference.entityId &&
              request.actorId === admission.actorId,
          ),
        ).toBe(true);
        boundary.setTaskAction("task-action-2");
        allowed = false;
        await expect(store.put(artifact, [])).rejects.toMatchObject({
          code: "ARTIFACT_ACCESS_DENIED",
        });
        await expect(
          gateway.completeStructured(
            {
              ...structuredRequest(),
              authorization: admission,
              requiredAction: "manage-assistant-task",
            },
            {},
          ),
        ).rejects.toMatchObject({ code: "MODEL_AUTHORIZATION_DENIED" });
        const { AgentRuntimeError, makeAgentError } =
          await import("../../packages/core/dist/agent-runtime/index.js");
        taskFailure = new AgentRuntimeError(
          makeAgentError({
            code: "AGENT_BUDGET_EXHAUSTED",
            category: "budget",
            stage: "authority.budget",
          }),
        );
        boundary.setTaskAction("task-action-3");
        await expect(store.put(artifact, [])).rejects.toBe(taskFailure);
        await expect(
          gateway.completeStructured(
            {
              ...structuredRequest(),
              authorization: admission,
              requiredAction: "manage-assistant-task",
            },
            {},
          ),
        ).rejects.toBe(taskFailure);
        expect(put).toHaveBeenCalledTimes(1);
        expect(model).toHaveBeenCalledTimes(1);
        await expect(
          boundary.runTask(
            { ...task, envelope: { ...task.envelope, agentTaskRef: { reference: ref("wrong") } } },
            async () => {},
          ),
        ).rejects.toThrow();
      },
      execution,
    );
    await expect(boundary.runTask(task, async () => {})).rejects.toThrow();
  });
  it("已提交知识发布事件按自身命令保留因果", async () => {
    const { identificationBasisPublishedEvent } =
      await import("../../packages/core/dist/identification-knowledge/index.js");
    const source = {
      branch: "knowledge-modeling.publish-approved-release",
      invocationId: "publish-command",
    };
    const { boundary, calls } = setup(source);
    const knowledgeRef = (id) => ({ kind: "knowledge-release", reference: ref(id) });
    const event = identificationBasisPublishedEvent({
      releaseRef: knowledgeRef("evidence-base"),
      compositeMemberReleaseRefs: ["process", "mechanism", "standard", "case"].map(knowledgeRef),
      command: {
        projectId: authorization.projectId,
        commandId: source.invocationId,
        idempotencyKey: "publish-idem",
        issuedAt: "2030-01-01T00:00:00.000Z",
        authorizationContextRef: authorization.authorizationContextRef,
      },
      recordedAt: "2030-01-01T00:00:00.000Z",
      auditEntryId: "publish-audit",
    });
    await boundary.runEvent(event, () =>
      boundary.authorizeDownstream({
        ...request,
        branch: "knowledge-modeling.identification-basis",
      }),
    );
    expect(calls[0].causalRunRef).toBeUndefined();
    expect(calls[0]).toMatchObject({
      actorId: authorization.actorId,
      projectId: authorization.projectId,
      branch: "knowledge-modeling.identification-basis",
    });
    await expect(
      boundary.runEvent({ ...event, producerCommandId: "other" }, () =>
        boundary.authorizeDownstream(request),
      ),
    ).resolves.toBeDefined();
  });
  it("完成准备事件按原准备区分独立与父图，并复验当前权限", async () => {
    const context = (id, action, invocation = { kind: "human" }) => ({
      ...authorization,
      authorizationContextRef: { kind: "authorization-context", reference: ref(id) },
      grantedActions: [action],
      invocation,
    });
    const current = context("completion-current", "freeze-identification-and-assessment-input");
    const original = context("completion-original", "freeze-identification-and-assessment-input");
    const task = context("completion-task", "manage-assistant-task");
    const prep = {
      kind: "identification-preparation-snapshot",
      reference: ref("completion-preparation"),
    };
    const event = {
      schemaVersion: "1",
      eventId: "completion-event",
      eventVersion: 1,
      eventType: "engineering.inputs-ready.v1",
      projectId: current.projectId,
      aggregateRef: prep,
      occurredAt: current.decidedAt,
      recordedAt: current.decidedAt,
      causationId: "complete",
      producerCommandId: "complete",
      correlationId: "completion",
      idempotencyKey: "complete",
      authorizationContextRef: current.authorizationContextRef,
      auditTrailRef: { kind: "audit-trail", reference: ref("complete-audit") },
      payload: {
        preparation: { kind: "identification", identificationPreparationSnapshotRef: prep },
      },
    };
    const sources = new Map([
      [
        "completion-current",
        {
          context: current,
          invocationId: "complete",
          branch: "engineering-data.complete-identification-preparation",
          sourceVersionRefs: [],
        },
      ],
      [
        "completion-original",
        {
          context: original,
          invocationId: "original",
          branch: "engineering-data.identification-preparation",
          sourceVersionRefs: [],
        },
      ],
      [
        "completion-task",
        {
          context: task,
          invocationId: "task-start",
          branch: "agent-task.start-task",
          sourceVersionRefs: [],
        },
      ],
    ]);
    const verify = vi.fn(async () => ({ context: current, redacted: false }));
    const boundary = createDeploymentAuthorizationScopeV1({
      access: {
        readDeploymentAuthorizationSource: async (r) =>
          sources.get(r.authorizationContextRef.reference.entityId),
        verify,
      },
      deploymentAuthorization: {},
      policy: { bindings: [] },
      readPreparationCompletionOrigin: async () => ({
        originalCommandId: "original",
        taskAuthorization: task,
        preparationAuthorization: original,
      }),
    });
    expect(await boundary.runEvent(event, async (r) => r)).toMatchObject({ independent: true });
    sources.set("completion-original", {
      ...sources.get("completion-original"),
      context: {
        ...original,
        causalRunRef: runRef("original-parent"),
        invocation: {
          kind: "system",
          systemActorId: original.actorId,
          reasonCode: "original-prepare",
        },
      },
      causalRunRef: runRef("original-parent"),
    });
    // 来源窄读返回的上下文必须与持久来源完全一致。
    const changed = sources.get("completion-original").context;
    Object.assign(original, changed);
    sources.set("completion-task-parent", {
      context: {
        ...task,
        authorizationContextRef: {
          kind: "authorization-context",
          reference: ref("completion-task-parent"),
        },
      },
      branch: "agent-task.start-task",
    });
    sources.set("completion-task", {
      ...sources.get("completion-task"),
      causalRunRef: runRef("original-parent"),
      parentContextRef: { kind: "authorization-context", reference: ref("completion-task-parent") },
    });
    expect(await boundary.runEvent(event, async (r) => r)).toMatchObject({
      independent: false,
      source: { causalRunRef: runRef("original-parent") },
    });
    expect(
      verify.mock.calls.every(
        ([r]) => r.authorizationContextRef.reference.entityId === "completion-current",
      ),
    ).toBe(true);
    sources.set("completion-task", {
      ...sources.get("completion-task"),
      causalRunRef: runRef("other-parent"),
    });
    await expect(boundary.runEvent(event, async (r) => r)).resolves.toMatchObject({
      independent: false,
      source: { causalRunRef: runRef("original-parent") },
    });
    sources.set("completion-task", {
      ...sources.get("completion-task"),
      causalRunRef: runRef("original-parent"),
    });
    await expect(
      boundary.runEvent({ ...event, producerCommandId: "other" }, async (r) => r),
    ).resolves.toMatchObject({ source: { causalRunRef: runRef("original-parent") } });
    verify.mockResolvedValueOnce({ context: current, redacted: true });
    await expect(boundary.runEvent(event, async (r) => r)).rejects.toThrow(TypeError);
  });

  it("风险入库事件按原识别输入恢复区段，不能串用另一运行", async () => {
    const { boundary, access } = setup();
    const unit = { kind: "spatial-scope", reference: ref("unit") };
    const original = {
      ...authorization,
      authorizationContextRef: { kind: "authorization-context", reference: ref("original") },
      spatialScopeRefs: [unit],
    };
    const source = access.readDeploymentAuthorizationSource;
    access.readDeploymentAuthorizationSource = async (input) =>
      input.authorizationContextRef.reference.entityId === "original"
        ? { context: original, sourceVersionRefs: [] }
        : source(input);
    access.authorizeBusinessAction = async (input) => ({
      context: input.requestedSpatialScopeRefs.length ? original : authorization,
      redacted: false,
    });
    const record = { kind: "standardized-risk-record", reference: ref("record") };
    const event = {
      schemaVersion: "1",
      eventId: "accepted",
      eventVersion: 1,
      eventType: "identification.risk-record-accepted.v1",
      projectId: authorization.projectId,
      aggregateRef: record,
      occurredAt: "2030-01-01T00:00:00.000Z",
      recordedAt: "2030-01-01T00:00:00.000Z",
      causationId: "accept",
      producerCommandId: "accept",
      correlationId: "accept",
      idempotencyKey: "accept",
      authorizationContextRef: authorization.authorizationContextRef,
      auditTrailRef: { kind: "audit-trail", reference: ref("audit") },
      payload: {
        standardizedRiskRecordRef: record,
        identificationRunRef: runRef("child"),
        identificationInputSnapshotRef: {
          kind: "identification-input-snapshot",
          reference: ref("input"),
        },
      },
    };
    const row = { runId: "child", authorizationContextRef: original.authorizationContextRef };
    const store = { readRow: async () => row };
    const resume = () =>
      boundary.authorizeCurrent({
        projectId: event.projectId,
        branch: "workflow.resume-run",
        invocationId: event.eventId,
      });
    await expect(boundary.runEvent(event, resume, store)).resolves.toMatchObject({
      spatialScopeRefs: [unit],
    });
    row.runId = "other";
    await expect(boundary.runEvent(event, resume, store)).rejects.toThrow();
    row.runId = "child";
    access.authorizeBusinessAction = async (input) => ({
      context: authorization,
      redacted: input.requestedSpatialScopeRefs.length > 0,
    });
    await expect(boundary.runEvent(event, resume, store)).rejects.toThrow();
  });

  it("准备事件区分正式运行来源、独立命令和暂缺因果，并复验当前权限", async () => {
    const eventFor = (kind) => {
      const preparationRef = {
        kind: `${kind}-preparation-snapshot`,
        reference: ref(`prepared-${kind}`),
      };
      return {
        schemaVersion: "1",
        eventId: `prepared-${kind}`,
        eventVersion: 1,
        eventType: "engineering.inputs-ready.v1",
        projectId: authorization.projectId,
        aggregateRef: preparationRef,
        occurredAt: "2030-01-01T00:00:00.000Z",
        recordedAt: "2030-01-01T00:00:00.000Z",
        causationId: "prepare-command",
        producerCommandId: "prepare-command",
        correlationId: "prepare",
        idempotencyKey: "prepare-command",
        authorizationContextRef: authorization.authorizationContextRef,
        auditTrailRef: { kind: "audit-trail", reference: ref("prepared-audit") },
        payload: {
          preparation: {
            kind,
            [kind === "assessment"
              ? "assessmentPreparationSnapshotRef"
              : "identificationPreparationSnapshotRef"]: preparationRef,
          },
        },
      };
    };
    const source = {
      branch: "engineering-data.identification-preparation",
      invocationId: "prepare-command",
      sourceVersionRefs: [],
    };
    const identified = setup(source);
    const operation = vi.fn(async (value) => value);
    expect(await identified.boundary.runEvent(eventFor("identification"), operation)).toMatchObject(
      { independent: true },
    );
    const related = setup({ ...source, causalRunRef: runRef("parent") });
    expect(await related.boundary.runEvent(eventFor("identification"), operation)).toMatchObject({
      independent: false,
      source: { causalRunRef: runRef("parent") },
    });
    const missing = setup({ ...source, parentContextRef: authorization.authorizationContextRef });
    await expect(
      missing.boundary.runEvent(eventFor("identification"), operation),
    ).resolves.toMatchObject({ independent: true });
    const assessment = setup({ ...source, branch: "engineering-data.assessment-preparation" });
    expect(await assessment.boundary.runEvent(eventFor("assessment"), operation)).toMatchObject({
      independent: true,
    });
    assessment.access.verify.mockResolvedValueOnce({ context: authorization, redacted: true });
    const before = operation.mock.calls.length;
    await expect(assessment.boundary.runEvent(eventFor("assessment"), operation)).rejects.toThrow();
    expect(operation).toHaveBeenCalledTimes(before);
  });
  const request = {
    projectId: authorization.projectId,
    actorId: authorization.actorId,
    branch: "agent-task.start-task",
    invocationId: "downstream-action",
  };
  it("并发调用分别保留原运行身份，作用域结束后拒绝下游签发", async () => {
    const { boundary, calls } = setup();
    await Promise.all(
      ["run-a", "run-b"].map((id) =>
        boundary.run({ authorization, causalRunRef: runRef(id) }, async () => {
          await Promise.resolve();
          await boundary.authorizeDownstream(request);
        }),
      ),
    );
    expect(calls.map((call) => call.causalRunRef.reference.entityId).sort()).toEqual([
      "run-a",
      "run-b",
    ]);
    await expect(boundary.authorizeDownstream(request)).rejects.toThrow(TypeError);
    await expect(
      boundary.run({ authorization, causalRunRef: runRef("run-a") }, () =>
        boundary.authorizeDownstream({ ...request, actorId: "other-actor" }),
      ),
    ).rejects.toThrow(TypeError);
  });
  it("同一请求不预签发下游集合，内部动作保留请求主体", async () => {
    const { boundary, calls, access } = setup();
    access.authorize = async () => {
      throw new Error("historical authorization expired");
    };
    await boundary.runRequest(async () => {
      await boundary.access.authorize({
        ...request,
        branch: "workflow.start-run",
        invocation: { kind: "human-session", sessionToken: "request-token" },
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
      });
      expect(calls).toHaveLength(1);
      expect(calls[0]).toMatchObject({
        actorId: authorization.actorId,
        branch: "workflow.start-run",
        actions: ["start-assessment"],
      });
      await boundary.authorizeDownstream(request);
      expect(calls).toHaveLength(2);
      expect(calls[1]).toMatchObject({
        actorId: authorization.actorId,
        projectId: authorization.projectId,
        branch: request.branch,
      });
      await expect(
        boundary.authorizeDownstream({ ...request, actorId: "other" }),
      ).rejects.toThrow();
    });
    await expect(boundary.authorizeDownstream(request)).rejects.toThrow();
  });
  it("同一人员调用重放检查当前会话和权限，真实拒权不进入下游", async () => {
    const { boundary, calls, access } = setup();
    access.authorize = async () => {
      throw new Error("historical authorization expired");
    };
    const input = {
      ...request,
      branch: "workflow.start-run",
      invocation: { kind: "human-session", sessionToken: "current-session" },
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
    };
    for (let i = 0; i < 2; i += 1) {
      await expect(
        boundary.runRequest(() => boundary.access.authorize(input)),
      ).resolves.toMatchObject({ context: { actorId: authorization.actorId } });
    }
    expect(access.readSession).toHaveBeenCalledWith({
      kind: "introspect-session",
      sessionToken: "current-session",
    });
    expect(calls).toHaveLength(2);
    access.readSession.mockRejectedValueOnce(new Error("session revoked"));
    await expect(boundary.runRequest(() => boundary.access.authorize(input))).rejects.toThrow(
      "session revoked",
    );
    expect(calls).toHaveLength(2);
    access.authorizeBusinessAction = async () => {
      throw new Error("access denied");
    };
    await boundary.runRequest(async () => {
      await expect(boundary.access.authorize(input)).rejects.toThrow("access denied");
      await expect(boundary.authorizeDownstream(request)).rejects.toThrow();
    });
  });
});

describe("交付取证 CLI 入口", () => {
  it("package.json 至少登记了验证、smoke 与基准三类交付命令", () => {
    expect(deliveryCliEntries.length).toBeGreaterThanOrEqual(3);
  });

  it.each(deliveryCliEntries)("%s 指向真实存在的脚本", (_name, command) => {
    const scriptPath = /node\s+(\S+)/.exec(command)?.[1];
    expect(scriptPath, `${_name} 未按 node <脚本> 形式登记`).toBeDefined();
    expect(existsSync(join(REPO_ROOT, scriptPath)), `${_name} 指向不存在的 ${scriptPath}`).toBe(
      true,
    );
  });

  it.each(deliveryCliEntries)("%s 不把子命令塞进脚本路径参数", (_name, command) => {
    // `release.mjs verify` 会让 verify 变成清单文件路径；子命令必须走脚本自己的契约。
    const afterScript = command.split(/\.mjs/)[1]?.trim() ?? "";
    expect(afterScript).toBe("");
  });
});

describe("部署基础输入装配", () => {
  it.each([false, true])("无工程安装按MinerU配置加载最小秘密：%s", async (mineruConfigured) => {
    const root = await mkdtemp(join(tmpdir(), "riskflow-empty-input-"));
    try {
      const config = structuredClone(deploymentConfig);
      config.projectBindings = [];
      config.retrievalQuality.datasets = [];
      config.policyCatalog.filePath = join(root, "not-prepared-policies.json");
      if (mineruConfigured) {
        config.documentConversion.mineru = {
          ...JSON.parse(
            readFileSync(join(REPO_ROOT, "deployment/mineru-config.example.json"), "utf8"),
          ),
          deploymentRef: config.documentConversion.converterDeploymentRef,
          qualityPolicyRef: config.documentConversion.qualityPolicyRef,
        };
        config.database.secretFileRefs.push({
          secretId: "mineru-token",
          filePath: join(root, "mineru-token"),
        });
      }
      const required = {
        [config.database.rolePasswordSecretIds.appRoleName]: "synthetic-database-password",
        [config.auth.hmacSecretId]: Buffer.alloc(32, 1).toString("base64"),
        ...(mineruConfigured ? { "mineru-token": "synthetic-mineru-token" } : {}),
      };
      for (const secret of config.database.secretFileRefs) {
        secret.filePath = join(root, secret.secretId);
        if (required[secret.secretId] !== undefined) {
          await writeFile(secret.filePath, required[secret.secretId], { mode: 0o600 });
        }
      }
      await writeFile(join(root, "config.json"), JSON.stringify(config));
      const manifest = JSON.parse(
        readFileSync(join(REPO_ROOT, "deployment/release-manifest.example.json"), "utf8"),
      );
      await writeFile(join(root, "manifest.json"), JSON.stringify(manifest));
      const loaded = await loadDeploymentFoundationInputV1({
        role: "api",
        configFile: join(root, "config.json"),
        manifestFile: join(root, "manifest.json"),
      });
      expect(loaded.secrets).toEqual(required);
      expect(loaded.policies).toBeUndefined();
      expect(loaded.retrievalDatasets).toBeUndefined();
      if (mineruConfigured) {
        await chmod(join(root, "mineru-token"), 0o644);
        await expect(
          loadDeploymentFoundationInputV1({
            role: "api",
            configFile: join(root, "config.json"),
            manifestFile: join(root, "manifest.json"),
          }),
        ).rejects.toThrow();
      }
      if (mineruConfigured) await chmod(join(root, "mineru-token"), 0o600);
      await writeFile(
        join(root, config.database.rolePasswordSecretIds.workerRoleName),
        "synthetic-worker-password",
        { mode: 0o600 },
      );
      const workerInput = await loadDeploymentFoundationInputV1({
        role: "worker",
        configFile: join(root, "config.json"),
        manifestFile: join(root, "manifest.json"),
      });
      expect(workerInput.secrets).toEqual({
        ...required,
        [config.database.rolePasswordSecretIds.workerRoleName]: "synthetic-worker-password",
      });
      expect(workerInput.policies).toBeUndefined();
      expect(workerInput.retrievalDatasets).toBeUndefined();
      await expect(
        createDeploymentApiV1({
          ...loaded,
          config: { ...loaded.config, projectBindings: deploymentConfig.projectBindings },
        }),
      ).rejects.toThrow();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("空白安装经真实管理 HTTP 完成首次改密、创建账号和开通首个工程", async () => {
    const { startPostgresFixture } =
      await import("../../packages/adapters/test/postgres/fixture.ts");
    const { initializeDeploymentV1 } =
      await import("../../packages/adapters/dist/deployment/index.js");
    const postgres = await startPostgresFixture();
    const root = await mkdtemp(join(tmpdir(), "riskflow-empty-administration-"));
    const finalMigrationVersion = await currentMigrationVersionFor(
      postgres.productionMigrationRoot,
    );
    let host;
    let mineruFetch;
    try {
      const config = structuredClone(deploymentConfig);
      config.models = [];
      config.projectBindings = [];
      config.retrievalQuality.datasets = [];
      config.documentConversion.mineru = null;
      config.localRoots.artifactRoot = join(root, "artifacts");
      config.sourceOriginal = {
        temporaryRoot: join(root, "original-preview"),
        maxBytes: 104857600,
        maxConcurrentReads: 2,
        maxTemporaryBytes: 209715200,
        timeoutMs: 120000,
      };
      Object.assign(config.database, {
        host: postgres.app.host,
        port: postgres.app.port,
        name: postgres.app.database,
        migratorRoleName: postgres.migrator.user,
        appRoleName: postgres.app.user,
        workerRoleName: postgres.worker.user,
        checkpointerRoleName: postgres.checkpointer.user,
      });
      await initializeDeploymentV1({
        config,
        migrationConnection: postgres.admin,
        migrationRoot: postgres.productionMigrationRoot,
        finalMigrationVersion,
        loginPasswords: {
          migratorRoleName: postgres.migrator.password,
          appRoleName: postgres.app.password,
          workerRoleName: postgres.worker.password,
          checkpointerRoleName: postgres.checkpointer.password,
          deploymentOperatorRoleName: "synthetic-operator-password",
        },
        checkpointerConnection: postgres.checkpointer,
        initialAdministrator: {
          loginName: "fresh-admin",
          displayName: "首次安装管理员",
          password: "synthetic-initial-password",
        },
      });
      const secrets = {
        [config.database.rolePasswordSecretIds.appRoleName]: postgres.app.password,
        [config.auth.hmacSecretId]: Buffer.alloc(32, 1).toString("base64"),
      };
      host = await createDeploymentApiV1({ config, secrets, finalMigrationVersion });
      expect(host.capability).toBe("administration");
      await host.listen({ host: "127.0.0.1", port: 0 });
      const initialProjects = await postgres.adminPool.query(
        "SELECT count(*)::int AS count FROM business.access_projects",
      );
      expect(initialProjects.rows[0].count).toBe(0);
      const headers = { origin: config.publicOrigin, "content-type": "application/json" };
      const login = await host.app.inject({
        method: "POST",
        url: "/api/v1/session/login",
        headers,
        payload: {
          schemaVersion: "1",
          loginAttemptId: "fresh-login",
          loginName: "fresh-admin",
          password: "synthetic-initial-password",
        },
      });
      expect(login.statusCode).toBe(200);
      expect(login.json()).toMatchObject({ passwordChangeRequired: true });
      headers.cookie = login.headers["set-cookie"].split(";")[0];
      const restricted = await host.app.inject({
        method: "POST",
        url: "/api/v1/administration/queries",
        headers,
        payload: {
          schemaVersion: "1",
          queryId: "restricted-accounts",
          requestedAt: new Date().toISOString(),
          payload: { kind: "accounts", pageSize: 25 },
        },
      });
      expect(restricted.statusCode).not.toBe(200);
      const changed = await host.app.inject({
        method: "POST",
        url: "/api/v1/session/change-password",
        headers,
        payload: { schemaVersion: "1", newPassword: "synthetic-password-changed" },
      });
      expect(changed.statusCode).toBe(200);
      headers.cookie = changed.headers["set-cookie"].split(";")[0];
      const identity = await host.app.inject({
        method: "GET",
        url: "/api/v1/administration",
        headers,
      });
      expect(identity.json()).toMatchObject({
        kind: "succeeded",
        result: { isSystemAdministrator: true },
      });
      const command = async (id, payload) =>
        host.app.inject({
          method: "POST",
          url: "/api/v1/administration/commands",
          headers,
          payload: {
            schemaVersion: "1",
            commandId: id,
            idempotencyKey: id,
            issuedAt: new Date().toISOString(),
            payload,
          },
        });
      const libraryGrant = await command("grant-first-library-maintainer", {
        kind: "revise-material-library-grant",
        expectedVersion: "none",
        accountId: identity.json().result.accountRef.entityId,
        canMaintain: true,
      });
      expect(libraryGrant.statusCode, libraryGrant.body).toBe(200);
      const publicCatalog = await host.app.inject({
        method: "GET",
        url: "/api/v1/material-library/materials?limit=25",
        headers,
      });
      expect(publicCatalog.statusCode, publicCatalog.body).toBe(200);
      expect(publicCatalog.json().items).toEqual([]);
      const publicImportUrl = "/api/v1/material-library/source-imports";
      const publicIssuedAt = new Date().toISOString();
      const publicImport = async (id, payload) => {
        const response = await host.app.inject({
          method: "POST",
          url: publicImportUrl,
          headers,
          payload: {
            schemaVersion: "1",
            commandId: id,
            idempotencyKey: id,
            issuedAt: publicIssuedAt,
            payload,
          },
        });
        expect(response.statusCode, response.body).toBe(200);
        return response.json();
      };
      const publicText = "clause,requirement\nA,空工程公共规范合成样例\n";
      await publicImport("empty-public-create", {
        kind: "create-batch",
        batchId: "empty-public-batch",
        files: [
          {
            itemId: "standard",
            fileName: "公共规范.csv",
            mediaType: "text/csv",
            byteLength: Buffer.byteLength(publicText),
            category: "standard",
          },
        ],
      });
      const publicStage = {
        kind: "stage-file",
        batchId: "empty-public-batch",
        itemId: "standard",
        contentBase64: Buffer.from(publicText).toString("base64"),
      };
      const queuedPublic = await publicImport("empty-public-stage", publicStage);
      expect(queuedPublic.batch.items[0]).toMatchObject({ status: "queued", uploaded: true });
      expect(
        (await publicImport("empty-public-stage", publicStage)).batch.items[0].originalRef,
      ).toEqual(queuedPublic.batch.items[0].originalRef);
      const publicWorker = await createDeploymentWorkerV1({
        config,
        secrets: {
          ...secrets,
          [config.database.rolePasswordSecretIds.workerRoleName]: postgres.worker.password,
        },
        finalMigrationVersion,
      });
      try {
        await publicWorker.runOnce();
        await publicWorker.runOnce();
      } finally {
        await publicWorker.close();
      }
      const publicBatch = await host.app.inject({
        method: "GET",
        url: `${publicImportUrl}?kind=batch&batchId=empty-public-batch`,
        headers,
      });
      expect(publicBatch.statusCode, publicBatch.body).toBe(200);
      expect(publicBatch.json().batch.items[0]).toMatchObject({
        status: "succeeded",
        originalRef: queuedPublic.batch.items[0].originalRef,
      });
      expect(
        (
          await postgres.adminPool.query(
            "SELECT count(*)::int AS count FROM business.engineering_projects",
          )
        ).rows[0].count,
      ).toBe(0);
      expect(
        (
          await postgres.adminPool.query(
            "SELECT count(*)::int AS count FROM business.access_projects",
          )
        ).rows[0].count,
      ).toBe(0);
      const created = await command("create-first-manager", {
        kind: "create-account",
        expectedVersion: "none",
        loginName: "first-manager",
        displayName: "首个工程负责人",
        password: "synthetic-manager-password",
      });
      expect(created.statusCode).toBe(200);
      const accounts = await postgres.adminPool.query(
        "SELECT account_id FROM business.local_accounts WHERE login_name = $1",
        ["first-manager"],
      );
      const opened = await command("open-first-project", {
        kind: "open-project",
        expectedVersion: "none",
        projectId: "first-project",
        initialRiskManagerAccountId: accounts.rows[0].account_id,
      });
      expect(opened.statusCode).toBe(200);
      expect(opened.json()).toMatchObject({ kind: "succeeded" });
      const noBusiness = await host.app.inject({
        method: "POST",
        url: "/api/v1/projects/first-project/commands/risk-identification.plan",
        headers,
        payload: {},
      });
      expect(host.ports.riskIdentification).toBeUndefined();
      expect(noBusiness.statusCode).toBe(404);
      const risks = await postgres.adminPool.query(
        "SELECT count(*)::int AS count FROM business.standardized_risk_records",
      );
      expect(risks.rows[0].count).toBe(0);
      const managerLogin = await host.app.inject({
        method: "POST",
        url: "/api/v1/session/login",
        headers,
        payload: {
          schemaVersion: "1",
          loginAttemptId: "first-manager-login",
          loginName: "first-manager",
          password: "synthetic-manager-password",
        },
      });
      expect(managerLogin.statusCode).toBe(200);
      headers.cookie = managerLogin.headers["set-cookie"].split(";")[0];
      const managerPassword = await host.app.inject({
        method: "POST",
        url: "/api/v1/session/change-password",
        headers,
        payload: { schemaVersion: "1", newPassword: "synthetic-manager-password-changed" },
      });
      expect(managerPassword.statusCode).toBe(200);
      headers.cookie = managerPassword.headers["set-cookie"].split(";")[0];
      const denied = await command("non-administrator-create-account", {
        kind: "create-account",
        expectedVersion: "none",
        loginName: "unauthorized-account",
        displayName: "不应建立",
        password: "synthetic-denied-password",
      });
      expect(denied.statusCode).not.toBe(200);
      const accountCount = await postgres.adminPool.query(
        "SELECT count(*)::int AS count FROM business.local_accounts",
      );
      expect(accountCount.rows[0].count).toBe(2);
      const workspace = async (id, payload, mode = "queries", cookie = headers.cookie) =>
        host.app.inject({
          method: "POST",
          url: `/api/v1/projects/first-project/engineering-workspace/${mode}`,
          headers: { ...headers, cookie },
          payload:
            mode === "commands"
              ? { commandId: id, idempotencyKey: id, issuedAt: now, payload }
              : { queryId: id, requestedAt: now, payload },
        });
      const now = new Date().toISOString();
      const shellContext = async (id) =>
        host.app.inject({
          method: "POST",
          url: "/api/v1/projects/first-project/engineering-workspace/queries",
          headers,
          payload: { queryId: id, requestedAt: now, payload: { kind: "context" } },
        });
      const initialContext = await shellContext("initial-project-shell-context");
      expect(initialContext.statusCode).toBe(200);
      expect(initialContext.json()).toMatchObject({
        result: { kind: "context", project: null, spatialScopes: [] },
      });
      expect(initialContext.json().result.missingApplicabilityDimensions).toHaveLength(3);
      const projectPayload = {
        kind: "project",
        expectedVersion: "none",
        name: "合成首次工程",
        lifecycle: "preparing",
        applicabilityMetadata: {
          constructionMethod: "synthetic-method",
          stratumCondition: "synthetic-stratum",
          engineeringStage: "synthetic-preparation",
        },
        effectivePeriod: { validFrom: now },
      };
      const first = await workspace("first-project-revision", projectPayload, "commands");
      expect(first.statusCode).toBe(200);
      expect(first.json()).toMatchObject({
        kind: "succeeded",
        result: { kind: "project-revision" },
      });
      const firstRef = first.json().result.revision.projectRevisionRef;
      const repeated = await workspace("first-project-revision", projectPayload, "commands");
      expect(repeated.json()).toEqual(first.json());
      const updated = await workspace(
        "second-project-revision",
        { ...projectPayload, expectedVersion: firstRef.reference, name: "合成首次工程（修订）" },
        "commands",
      );
      expect(updated.statusCode).toBe(200);
      const stale = await workspace("stale-project-revision", projectPayload, "commands");
      expect(stale.statusCode).not.toBe(200);
      const historical = await workspace("first-project-history", {
        kind: "context",
        projectRevisionRef: firstRef,
      });
      expect(historical.json()).toMatchObject({
        kind: "succeeded",
        result: { project: { name: "合成首次工程", projectRevisionRef: firstRef } },
      });
      const current = await workspace("current-project-context", { kind: "context" });
      expect(current.json()).toMatchObject({
        result: { project: { name: "合成首次工程（修订）" } },
      });
      const shellReadback = await shellContext("project-shell-after-revision");
      expect(shellReadback.json()).toMatchObject({
        result: {
          project: { projectRevisionRef: updated.json().result.revision.projectRevisionRef },
        },
      });
      const scopes = await host.app.inject({
        method: "POST",
        url: "/api/v1/projects/first-project/access/queries",
        headers,
        payload: {
          kind: "spatial-scopes",
          queryId: "initial-project-scopes",
          requestedAt: now,
          projectId: "first-project",
          pageSize: 25,
        },
      });
      expect(scopes.statusCode).toBe(200);
      const scope = scopes.json().result.items[0].scopeRef;
      let spatial = await workspace(
        "initial-spatial-revision",
        {
          kind: "spatial",
          spatialScopeRef: { kind: "spatial-scope", reference: scope },
          projectRevisionRef: updated.json().result.revision.projectRevisionRef,
          expectedVersion: "none",
          name: "合成入站区段",
          worksiteLocation: "合成工点",
          applicabilityOverrides: {},
          status: "active",
          effectivePeriod: { validFrom: now },
        },
        "commands",
      );
      expect(spatial.statusCode).toBe(200);
      const spatialRead = await workspace("read-initial-spatial", {
        kind: "context",
        scopeId: scope.entityId,
      });
      expect(spatialRead.json()).toMatchObject({ result: { spatial: { name: "合成入站区段" } } });
      spatial = await workspace(
        "second-spatial-business-revision",
        {
          kind: "spatial",
          spatialScopeRef: spatial.json().result.revision.spatialScopeRef,
          projectRevisionRef: updated.json().result.revision.projectRevisionRef,
          expectedVersion: spatial.json().result.revision.spatialScopeRef.reference,
          name: "合成入站区段（修订）",
          worksiteLocation: "合成工点",
          applicabilityOverrides: {},
          status: "active",
          effectivePeriod: { validFrom: now },
        },
        "commands",
      );
      expect(spatial.statusCode).toBe(200);
      expect(spatial.json().result.revision.spatialScopeRef.reference.versionId).not.toBe(
        scope.versionId,
      );
      const administrator = await host.app.inject({
        method: "POST",
        url: "/api/v1/session/login",
        headers,
        payload: {
          schemaVersion: "1",
          loginAttemptId: "verify-no-admin-business-access",
          loginName: "fresh-admin",
          password: "synthetic-password-changed",
        },
      });
      const adminCookie = administrator.headers["set-cookie"].split(";")[0];
      const noAdminBusiness = await workspace(
        "admin-cannot-read-project",
        { kind: "context" },
        "queries",
        adminCookie,
      );
      expect(noAdminBusiness.statusCode).toBe(404);
      const noProcessing = await workspace("unconfigured-processing", {
        kind: "cleaning-exclusions",
        resultRef: { kind: "route-decision", reference: { entityId: "absent", versionId: "1" } },
        subject: { kind: "source-version", reference: { entityId: "absent", versionId: "1" } },
      });
      expect(noProcessing.statusCode).toBe(500);
      expect(noProcessing.json()).toMatchObject({ code: "TERMINAL_FAILURE" });
      const sourceText = "合成工程原件：仅证明上传与读取，不包含已解析资料段。";
      const uploadRequest = {
        schemaVersion: "1",
        commandId: "first-source-file",
        idempotencyKey: "first-source-file",
        issuedAt: now,
        payload: {
          projectRevisionRef: updated.json().result.revision.projectRevisionRef,
          spatialScopeRef: spatial.json().result.revision.spatialScopeRef,
          sourceItemName: "合成首次文件",
          sourceCategory: "engineering-document",
          documentType: "工程概况",
          sourceOrganization: "合成资料提供方",
          formedAt: now,
          occurredAt: now,
          fileName: "工程概况.md",
          mediaType: "text/plain",
          contentBase64: Buffer.from(sourceText).toString("base64"),
        },
      };
      const upload = (request = uploadRequest, cookie = headers.cookie, extra = {}) =>
        host.app.inject({
          method: "POST",
          url: "/api/v1/projects/first-project/source-files",
          headers: { ...headers, cookie },
          payload: request,
          ...extra,
        });
      const uploaded = await upload();
      expect(uploaded.statusCode).toBe(200);
      expect(uploaded.json()).toMatchObject({
        kind: "succeeded",
        result: { kind: "register-source-delivery" },
      });
      const sourceRef = uploaded.json().result.sourceVersionRef;
      expect((await upload()).json()).toEqual(uploaded.json());
      const sourceCount = await postgres.adminPool.query(
        "SELECT count(*)::int AS count FROM business.source_versions",
      );
      expect(sourceCount.rows[0].count).toBe(1);
      const changedUpload = await upload({
        ...uploadRequest,
        payload: { ...uploadRequest.payload, sourceItemName: "changed" },
      });
      expect(changedUpload.statusCode).toBe(409);
      const changedBytes = await upload({
        ...uploadRequest,
        payload: {
          ...uploadRequest.payload,
          contentBase64: Buffer.from("different source bytes").toString("base64"),
        },
      });
      expect(changedBytes.statusCode).toBe(409);
      const staleUpload = await upload({
        ...uploadRequest,
        commandId: "stale-upload",
        idempotencyKey: "stale-upload",
        payload: { ...uploadRequest.payload, projectRevisionRef: firstRef },
      });
      expect(staleUpload.statusCode).toBe(409);
      expect((await upload(uploadRequest, adminCookie)).statusCode).toBe(404);
      expect(
        (
          await upload(uploadRequest, headers.cookie, {
            url: "/api/v1/projects/other-project/source-files",
          })
        ).statusCode,
      ).toBe(404);
      const anonymousHeaders = { ...headers };
      delete anonymousHeaders.cookie;
      expect(
        (await upload(uploadRequest, headers.cookie, { headers: anonymousHeaders })).statusCode,
      ).toBe(401);
      expect((await upload({ ...uploadRequest, actorId: "forged" })).statusCode).toBe(400);
      expect(
        (
          await upload({
            ...uploadRequest,
            payload: { ...uploadRequest.payload, contentBase64: "bad=" },
          })
        ).statusCode,
      ).toBe(400);
      expect(
        (
          await upload({
            ...uploadRequest,
            payload: { ...uploadRequest.payload, fileName: "file.exe" },
          })
        ).statusCode,
      ).toBe(400);
      expect(
        (
          await upload({
            ...uploadRequest,
            payload: {
              ...uploadRequest.payload,
              contentBase64: Buffer.alloc(10 * 1024 * 1024 + 1).toString("base64"),
            },
          })
        ).statusCode,
      ).toBe(413);
      expect(
        (
          await upload({
            ...uploadRequest,
            payload: {
              ...uploadRequest.payload,
              spatialScopeRef: {
                kind: "spatial-scope",
                reference: { entityId: "unavailable-scope", versionId: "1" },
              },
            },
          })
        ).statusCode,
      ).toBe(404);
      expect(
        (
          await upload(uploadRequest, headers.cookie, {
            headers: { ...headers, origin: "https://other.invalid" },
          })
        ).statusCode,
      ).toBe(400);
      const catalog = await host.app.inject({
        method: "POST",
        url: "/api/v1/projects/first-project/queries/engineering-data.source-catalog",
        headers,
        payload: {
          schemaVersion: "1",
          queryId: "first-upload-catalog",
          requestedAt: now,
          requestedSpatialScopeRefs: [],
          requestedSourceVersionRefs: [],
          payload: { pageSize: 25 },
        },
      });
      expect(catalog.statusCode).toBe(200);
      expect(JSON.stringify(catalog.json())).toContain("合成首次文件");
      const originalUrl = `/api/v1/projects/first-project/sources/${encodeURIComponent(sourceRef.reference.entityId)}/versions/${encodeURIComponent(sourceRef.reference.versionId)}/original`;
      const original = await host.app.inject({ method: "GET", url: originalUrl, headers });
      expect(original.statusCode, original.body).toBe(200);
      expect(original.body).toBe(sourceText);
      const processingRead = () =>
        host.app.inject({
          method: "POST",
          url: "/api/v1/projects/first-project/source-processing/queries",
          headers,
          payload: {
            queryId: "first-processing-read",
            requestedAt: now,
            payload: { sourceVersionRef: sourceRef },
          },
        });
      const processingBefore = await processingRead();
      expect(processingBefore.statusCode, JSON.stringify(processingBefore.json())).toBe(200);
      expect(processingBefore.json().result.parse).toMatchObject({
        available: true,
        reason: "ready",
      });
      const parseView = processingBefore.json().result;
      const parseCommand = {
        schemaVersion: "1",
        commandId: "first-source-parse",
        idempotencyKey: "first-source-parse",
        issuedAt: now,
        payload: {
          kind: "parse",
          sourceVersionRef: sourceRef,
          conversionPolicyRef: parseView.conversionPolicyRef,
          qualityPolicyRef: parseView.qualityPolicyRef,
          converterDeploymentRef: parseView.converterDeploymentRef,
        },
      };
      const process = (
        payload = parseCommand,
        cookie = headers.cookie,
        projectId = "first-project",
      ) =>
        host.app.inject({
          method: "POST",
          url: `/api/v1/projects/${projectId}/source-processing/commands`,
          headers: { ...headers, cookie },
          payload,
        });
      const parsed = await process();
      expect(parsed.statusCode).toBe(200);
      expect(parsed.json().kind).toBe("succeeded");
      const parseReplay = await process();
      expect(parseReplay.json().result).toEqual(parsed.json().result);
      const changedParse = await process({
        ...parseCommand,
        issuedAt: new Date(Date.parse(now) + 1).toISOString(),
      });
      expect(changedParse.json()).toMatchObject({
        kind: "failed",
        error: { code: "IDEMPOTENCY_CONFLICT" },
      });
      const processingAfter = await processingRead();
      expect(processingAfter.json().result.parse).toMatchObject({
        available: true,
        reason: "already-parsed",
      });
      expect(processingAfter.json().result.cleaning).toMatchObject({
        available: false,
        reason: "cleaning-not-configured",
      });
      expect((await process(parseCommand, adminCookie)).statusCode).toBe(404);
      expect((await process(parseCommand, headers.cookie, "other-project")).statusCode).toBe(404);
      expect((await process({ ...parseCommand, actorId: "forged" })).statusCode).toBe(400);
      expect(
        (
          await process({
            ...parseCommand,
            payload: {
              ...parseCommand.payload,
              conversionPolicyRef: { entityId: "stale", versionId: "1" },
            },
          })
        ).statusCode,
      ).toBe(409);
      const cleanMissing = await process({
        ...parseCommand,
        commandId: "first-clean",
        idempotencyKey: "first-clean",
        payload: {
          kind: "clean",
          sourceVersionRef: sourceRef,
          conversionRef: parsed.json().result.conversionRef,
          policyRef: { entityId: "missing", versionId: "1" },
        },
      });
      expect(cleanMissing.statusCode).toBe(422);
      const ingestion = await host.app.inject({
        method: "POST",
        url: "/api/v1/projects/first-project/engineering-workspace/queries",
        headers,
        payload: {
          queryId: "first-processing-ingestion",
          requestedAt: now,
          payload: { kind: "ingestion", subject: sourceRef, pageSize: 50 },
        },
      });
      expect(ingestion.statusCode).toBe(200);
      expect(ingestion.json().result.items.map((item) => item.stage)).toEqual(
        expect.arrayContaining(["conversion", "segments"]),
      );
      const checkSegments = async (id, version, sourceSegmentSetRef) => {
        const segments = await host.app.inject({
          method: "POST",
          url: "/api/v1/projects/first-project/queries/engineering-data.source-segments",
          headers,
          payload: {
            schemaVersion: "1",
            queryId: `${id}-segments`,
            requestedAt: now,
            requestedSpatialScopeRefs: [],
            requestedSourceVersionRefs: [version],
            payload: { sourceSegmentSetRef },
          },
        });
        expect(segments.statusCode, segments.body).toBe(200);
        expect(segments.json().kind).toBe("succeeded");
        const segmentBody = await host.app.inject({
          method: "POST",
          url: "/api/v1/projects/first-project/queries/projection.result-read",
          headers,
          payload: {
            schemaVersion: "1",
            queryId: `${id}-segment-body`,
            requestedAt: now,
            requestedSpatialScopeRefs: [],
            requestedSourceVersionRefs: [],
            payload: { queryResultRef: segments.json().result.queryResultRef },
          },
        });
        expect(segmentBody.statusCode, segmentBody.body).toBe(200);
        expect(segmentBody.json().kind).toBe("succeeded");
        expect(segmentBody.json().result.items[0].segmentSet.sourceVersionRef).toEqual(version);
      };
      await checkSegments("first-parsed", sourceRef, parsed.json().result.sourceSegmentSetRef);
      const importCommand = async (id, payload, cookie = headers.cookie) => {
        const response = await host.app.inject({
          method: "POST",
          url: "/api/v1/projects/first-project/source-imports/commands",
          headers: { ...headers, cookie },
          payload: {
            schemaVersion: "1",
            commandId: id,
            idempotencyKey: id,
            issuedAt: now,
            payload,
          },
        });
        expect(response.statusCode, response.body).toBe(200);
        return response.json().result;
      };
      const documentQuery = async (id, payload, cookie = headers.cookie) =>
        host.app.inject({
          method: "POST",
          url: "/api/v1/projects/first-project/source-documents/queries",
          headers: { ...headers, cookie },
          payload: { queryId: id, requestedAt: new Date().toISOString(), payload },
        });
      const batchFiles = [
        {
          itemId: "draft-md",
          fileName: "批量资料.md",
          mediaType: "text/plain",
          content: "# 合成章节\n\n独立正文内容。\n\n|项目|数值|\n|---|---|\n|收敛|2.4|",
        },
        {
          itemId: "draft-csv",
          fileName: "批量监测.csv",
          mediaType: "text/csv",
          content:
            "sample_key,point_id,sampled_at,value,unit,available_at,quality,baseline\nsup-1,SUP-01,2026-01-01T00:00:06Z,6199.2,mm,2026-01-01T00:00:06Z,待复核,6200\nsup-2,SUP-01,2026-01-01T00:00:07Z,6199.1,mm,2026-01-01T00:00:07Z,正常,6200\nsup-3,SUP-01,2026-01-01T00:00:08Z,6199,mm,2026-01-01T00:00:11Z,待复核,6200",
        },
      ];
      let draft = (
        await importCommand("draft-create", {
          kind: "create-batch",
          batchId: "http-import-batch",
          files: batchFiles.map(({ content, ...file }) => ({
            ...file,
            byteLength: Buffer.byteLength(content),
          })),
        })
      ).batch;
      expect(draft.items.every((item) => item.status === "draft" && !item.uploaded)).toBe(true);
      for (const file of batchFiles)
        draft = (
          await importCommand(`stage-${file.itemId}`, {
            kind: "stage-file",
            batchId: draft.batchId,
            itemId: file.itemId,
            contentBase64: Buffer.from(file.content).toString("base64"),
          })
        ).batch;
      const draftWorker = await createDeploymentWorkerV1({
        config,
        secrets: {
          ...secrets,
          [config.database.rolePasswordSecretIds.workerRoleName]: postgres.worker.password,
        },
        finalMigrationVersion,
      });
      try {
        for (let round = 0; round < 5; round++) await draftWorker.runOnce();
      } finally {
        await draftWorker.close();
      }
      const parsedDraftResponse = await host.app.inject({
        method: "POST",
        url: "/api/v1/projects/first-project/source-imports/queries",
        headers,
        payload: {
          queryId: "parsed-draft",
          requestedAt: new Date().toISOString(),
          payload: { kind: "batch", batchId: draft.batchId },
        },
      });
      expect(parsedDraftResponse.statusCode, parsedDraftResponse.body).toBe(200);
      draft = parsedDraftResponse.json().result.batch;
      expect(
        draft.items.map((item) => item.parseStatus),
        JSON.stringify(draft.items),
      ).toEqual(["succeeded", "succeeded"]);
      // 整工程草稿登记到子区段，监测样本继承原件和序列两层范围。
      const childId = "draft-child-scope";
      const childCreated = await host.app.inject({
        method: "POST",
        url: "/api/v1/projects/first-project/access/commands",
        headers,
        payload: {
          commandId: "create-import-scope",
          idempotencyKey: "create-import-scope",
          issuedAt: now,
          payload: {
            kind: "create-spatial-scope",
            expectedVersion: "none",
            scopeId: childId,
            parentScopeRef: { kind: "spatial-scope", reference: scope },
          },
        },
      });
      expect(childCreated.statusCode, childCreated.body).toBe(200);
      const childSpatial = await workspace(
        "child-spatial-revision",
        {
          kind: "spatial",
          spatialScopeRef: {
            kind: "spatial-scope",
            reference: childCreated.json().result.resultRef,
          },
          projectRevisionRef: updated.json().result.revision.projectRevisionRef,
          expectedVersion: "none",
          name: "合成子区段",
          worksiteLocation: "合成工点",
          applicabilityOverrides: {},
          status: "active",
          effectivePeriod: { validFrom: now },
        },
        "commands",
      );
      expect(childSpatial.statusCode, childSpatial.body).toBe(200);
      const childRef = childSpatial.json().result.revision.spatialScopeRef;
      const metadata = {
        projectRevisionRef: uploadRequest.payload.projectRevisionRef,
        spatialScopeRef: childRef,
        occurredAt: now,
        documentType: "合成导入",
      };
      draft = (
        await importCommand("draft-edit", {
          kind: "update-items",
          batchId: draft.batchId,
          expectedRevision: draft.revision,
          items: batchFiles.map((file) => ({
            itemId: file.itemId,
            metadata: { ...metadata, name: file.fileName },
          })),
        })
      ).batch;
      const commitPayload = {
        kind: "commit-batch",
        batchId: draft.batchId,
        expectedRevision: draft.revision,
        itemIds: batchFiles.map((file) => file.itemId),
        parse: true,
      };
      const committed = await importCommand("draft-commit", commitPayload);
      expect((await importCommand("draft-commit", commitPayload)).batch).toEqual(committed.batch);
      const parentRow = await postgres.adminPool.query(
        "SELECT payload FROM business.source_import_jobs WHERE batch_id=$1 AND attempt > 0 LIMIT 1",
        [draft.batchId],
      );
      expect(JSON.stringify(parentRow.rows[0].payload)).not.toContain(headers.cookie);
      const parent = parentRow.rows[0].payload.parentContext;
      await postgres.adminPool.query(
        "UPDATE business.authorization_contexts SET decided_at=clock_timestamp()-interval '10 minutes', expires_at=clock_timestamp()-interval '1 second' WHERE context_id=$1",
        [parent.authorizationContextRef.reference.entityId],
      );
      const loggedOut = await host.app.inject({
        method: "POST",
        url: "/api/v1/session/logout",
        headers,
        payload: { schemaVersion: "1" },
      });
      expect(loggedOut.statusCode, loggedOut.body).toBe(204);
      const sourceWorker = await createDeploymentWorkerV1({
        config,
        secrets: {
          ...secrets,
          [config.database.rolePasswordSecretIds.workerRoleName]: postgres.worker.password,
        },
        finalMigrationVersion,
      });
      const jobs = (attempt) =>
        postgres.adminPool.query(
          "SELECT status,payload FROM business.source_import_jobs WHERE batch_id=$1 AND attempt=$2 ORDER BY item_id",
          [draft.batchId, attempt],
        );
      let jobStates;
      try {
        expect(sourceWorker.capability).toBe("source-processing");
        // 仅在本测试空库阻断首次绑定，模拟登记已落库但授权未完成。
        await postgres.adminPool.query(
          "ALTER TABLE business.source_access_policies ADD CONSTRAINT interrupt_grant CHECK (false) NOT VALID",
        );
        for (let i = 0; i < 3; i++) await sourceWorker.runOnce();
        await postgres.adminPool.query(
          "ALTER TABLE business.source_access_policies DROP CONSTRAINT interrupt_grant",
        );
        const interrupted = await jobs(1);
        expect(interrupted.rows.map((row) => row.status)).toEqual(["failed", "failed"]);
        const pending = await postgres.adminPool.query(
          "SELECT source_version_ref,authorization_context_ref FROM business.source_versions WHERE access_status='pending-access'",
        );
        expect(pending.rows).toHaveLength(2);
        const work = interrupted.rows.map((row) => row.payload.registerWork.authorization);
        const auth = work[0];
        const ownVersion = pending.rows.find(
          (row) =>
            row.authorization_context_ref.reference.entityId ===
            auth.authorizationContextRef.reference.entityId,
        ).source_version_ref;
        await expect(
          host.foundation.access.administerProject({
            kind: "revise-source-access",
            projectId: "first-project",
            commandId: "must-not-share",
            idempotencyKey: "must-not-share",
            expectedVersion: "none",
            authorizationContextRef: auth.authorizationContextRef,
            sourceVersionRef: ownVersion,
            registeredByAccountId: auth.actorId,
            visibility: "project-shared",
            allowedAccountIds: [],
            spatialScopeRefs: auth.spatialScopeRefs,
          }),
        ).rejects.toMatchObject({ details: { code: "AUTHORIZATION_DENIED" } });
        await postgres.adminPool.query(
          "UPDATE business.authorization_contexts SET decided_at=clock_timestamp()-interval '10 minutes', expires_at=clock_timestamp()-interval '1 second' WHERE context_id=ANY($1)",
          [work.map((auth) => auth.authorizationContextRef.reference.entityId)],
        );
        const managerAgain = await host.app.inject({
          method: "POST",
          url: "/api/v1/session/login",
          headers,
          payload: {
            schemaVersion: "1",
            loginAttemptId: "manager-after-batch",
            loginName: "first-manager",
            password: "synthetic-manager-password-changed",
          },
        });
        expect(managerAgain.statusCode).toBe(200);
        headers.cookie = managerAgain.headers["set-cookie"].split(";")[0];
        const {
          rows: [failed],
        } = await postgres.adminPool.query(
          "SELECT state FROM business.source_import_batches WHERE batch_id=$1",
          [draft.batchId],
        );
        await importCommand("draft-retry", {
          kind: "retry-items",
          batchId: draft.batchId,
          expectedRevision: failed.state.batch.revision,
          itemIds: batchFiles.map((file) => file.itemId),
        });
        for (let i = 0; i < 3; i++) await sourceWorker.runOnce();
        jobStates = await jobs(2);
        expect(jobStates.rows.map((row) => row.status)).toEqual(["succeeded", "succeeded"]);
        expect(jobStates.rows.map((row) => row.payload.sourceVersionRef)).toEqual(
          expect.arrayContaining(pending.rows.map((row) => row.source_version_ref)),
        );
      } finally {
        expect(await sourceWorker.close()).toMatchObject({ settled: true });
      }
      const monitorSource = jobStates.rows.find((row) => row.payload.fileName.endsWith(".csv"))
        .payload.sourceVersionRef;
      const monitorSegments = await postgres.adminPool.query(
        "SELECT source_segment_set_ref FROM business.source_segment_sets WHERE project_id=$1 AND source_id=$2",
        ["first-project", monitorSource.reference.entityId],
      );
      await checkSegments("child", monitorSource, monitorSegments.rows[0].source_segment_set_ref);
      const monitorTable = await documentQuery("monitor-table", {
        kind: "content",
        sourceVersionRef: monitorSource,
      });
      expect(monitorTable.statusCode, monitorTable.body).toBe(200);
      const tableId = monitorTable.json().result.blocks.find((b) => b.kind === "table")
        .table.tableId;
      const monitoringInput = {
        table: { sourceVersionRef: monitorSource, tableId },
        headerRow: 1,
        columns: {
          sourceSampleKey: 1,
          pointId: 2,
          sampledAt: 3,
          value: 4,
          unit: 5,
          availableAt: 6,
          reportedQuality: 7,
        },
        excludedPointIds: [],
        groups: [
          {
            pointId: "SUP-01",
            monitoringSeriesRef: {
              kind: "monitoring-series",
              reference: { entityId: "http-sup-01", versionId: "1" },
            },
            expectedVersion: "none",
            projectRevisionRef: metadata.projectRevisionRef,
            spatialScopeRef: metadata.spatialScopeRef,
            monitoringObject: "SUP-01",
            monitoringIndicator: "支护结构变形",
            parameterCode: "cumulative-convergence",
            canonicalUnit: "mm",
            unitConversions: [],
            validFrom: "2026-01-01T00:00:00Z",
            baseline: {
              table: { sourceVersionRef: monitorSource, tableId },
              row: 2,
              column: 8,
              unit: "mm",
              direction: "baseline-minus-reading",
            },
          },
        ],
      };
      const monitorRequest = async (id, payload, kind = "commands", cookie = headers.cookie) => {
        const response = await host.app.inject({
          method: "POST",
          url: `/api/v1/projects/first-project/monitoring-workspace/${kind}`,
          headers: { ...headers, cookie },
          payload:
            kind === "commands"
              ? { schemaVersion: "1", commandId: id, idempotencyKey: id, issuedAt: now, payload }
              : { queryId: id, requestedAt: now, payload },
        });
        return response;
      };
      const preview = await monitorRequest(
        "monitor-preview",
        { kind: "preview", input: monitoringInput },
        "queries",
      );
      expect(preview.statusCode, preview.body).toBe(200);
      expect(preview.json().result).toMatchObject({ kind: "preview", valid: true, sampleCount: 3 });
      expect(
        (
          await postgres.adminPool.query(
            "SELECT count(*)::int AS count FROM business.monitoring_batches",
          )
        ).rows[0].count,
      ).toBe(0);
      const monitorPayload = {
        kind: "commit-import",
        jobId: "http-monitor-job",
        input: monitoringInput,
      };
      const monitorCommit = await monitorRequest("monitor-commit", monitorPayload);
      expect(monitorCommit.statusCode, monitorCommit.body).toBe(200);
      expect((await monitorRequest("monitor-commit", monitorPayload)).json()).toEqual(
        monitorCommit.json(),
      );
      const monitorAnonymous = await monitorRequest(
        "monitor-forbidden",
        { kind: "job", jobId: monitorPayload.jobId },
        "queries",
        adminCookie,
      );
      expect(monitorAnonymous.statusCode).toBe(404);
      const monitorWorker = await createDeploymentWorkerV1({
        config,
        secrets: {
          ...secrets,
          [config.database.rolePasswordSecretIds.workerRoleName]: postgres.worker.password,
        },
        finalMigrationVersion,
      });
      const failBatchOnce = vi
        .spyOn(monitorWorker.foundation.monitoringStore, "registerBatch")
        .mockRejectedValueOnce(new Error("synthetic-worker-stop-after-series"));
      try {
        // Outbox 可重复投递，重启后的任务仍从同一固定来源继续。
        await monitorWorker.runOnce();
        await monitorWorker.runOnce();
      } finally {
        await monitorWorker.close();
      }
      failBatchOnce.mockRestore();
      const failedJob = await monitorRequest(
        "monitor-failed",
        { kind: "job", jobId: monitorPayload.jobId },
        "queries",
      );
      expect(failedJob.json().result.job.items).toMatchObject([{ status: "failed" }]);
      expect(
        (
          await postgres.adminPool.query(
            "SELECT count(*)::int AS count FROM business.monitoring_batches WHERE series_id='http-sup-01'",
          )
        ).rows[0].count,
      ).toBe(0);
      const retry = await monitorRequest("monitor-retry", {
        kind: "retry-import",
        jobId: monitorPayload.jobId,
      });
      expect(retry.statusCode, retry.body).toBe(200);
      const resumedWorker = await createDeploymentWorkerV1({
        config,
        secrets: {
          ...secrets,
          [config.database.rolePasswordSecretIds.workerRoleName]: postgres.worker.password,
        },
        finalMigrationVersion,
      });
      try {
        await resumedWorker.runOnce();
        await resumedWorker.runOnce();
      } finally {
        await resumedWorker.close();
      }
      const monitorJob = await monitorRequest(
        "monitor-result",
        { kind: "job", jobId: monitorPayload.jobId },
        "queries",
      );
      expect(monitorJob.statusCode, monitorJob.body).toBe(200);
      expect(monitorJob.json().result.job.items, monitorJob.body).toMatchObject([
        { status: "succeeded" },
      ]);
      const storedSamples = await postgres.adminPool.query(
        "SELECT value,canonical_value,source_metadata FROM business.monitoring_sample_versions WHERE series_id='http-sup-01' ORDER BY sampled_at",
      );
      expect(storedSamples.rows).toHaveLength(3);
      expect(Number(storedSamples.rows[0].value)).toBe(6199.2);
      expect(Number(storedSamples.rows[0].canonical_value)).toBeCloseTo(0.8);
      expect(storedSamples.rows[0].source_metadata.reportedQuality).toBe("待复核");
      const samples = await monitorRequest(
        "monitor-samples",
        {
          kind: "samples",
          monitoringBatchRef: monitorJob.json().result.job.items[0].monitoringBatchRef,
        },
        "queries",
      );
      expect(samples.statusCode, samples.body).toBe(200);
      expect(samples.json().result.items).toHaveLength(3);
      expect(samples.json().result.items[0]).toMatchObject({
        value: 6199.2,
        canonicalUnit: "mm",
        sourceMetadata: { reportedQuality: "待复核" },
      });
      expect(samples.json().result.items[0].canonicalValue).toBeCloseTo(0.8);
      const monitorSeries = monitoringInput.groups[0].monitoringSeriesRef;
      const readMonitoring = async (queryId, payload) => {
        const response = await host.app.inject({
          method: "POST",
          url: "/api/v1/projects/first-project/queries/engineering-data.monitoring-catalog",
          headers,
          payload: {
            schemaVersion: "1",
            queryId,
            requestedAt: now,
            requestedSpatialScopeRefs: [],
            requestedSourceVersionRefs: [],
            payload,
          },
        });
        expect(response.statusCode, response.body).toBe(200);
        return response.json().result;
      };
      expect(await readMonitoring("monitor-catalog", { pageSize: 1 })).toMatchObject({
        totalCount: 1,
        items: [{ monitoringSeriesRef: monitorSeries, batchCount: 1, spatialScopeRef: childRef }],
      });
      expect(
        await readMonitoring("monitor-detail", { monitoringSeriesRef: monitorSeries }),
      ).toMatchObject({ batches: [{ sampleCount: 3 }] });
      const observations = await readMonitoring("monitor-observations", {
        kind: "series-observations",
        monitoringSeriesRef: monitorSeries,
      });
      expect(observations.items).toHaveLength(3);
      const policyRef = { entityId: "http-monitor-policy", versionId: "1" };
      const policy = await monitorRequest("monitor-policy", {
        kind: "register-policy",
        monitoringSeriesRef: monitorSeries,
        policyRef,
        settings: {
          windowDurationMs: 10000,
          intervalMs: 1000,
          maxInterpolationGapMs: 2000,
          slopeWindowSize: 2,
          accelerationWindowSize: 3,
          frequencyWindowSize: 2,
          anomalyBaselineSize: 2,
          anomalyScaleFloor: 0.1,
          frequencyPowerFloor: 0,
          minimumCoverageRatio: 0.1,
          maxFrequencySamples: 32,
        },
      });
      expect(policy.statusCode, policy.body).toBe(200);
      const policies = await monitorRequest(
        "monitor-policies",
        { kind: "policies", monitoringSeriesRef: monitorSeries },
        "queries",
      );
      expect(policies.json().result.policies[0].policyRef).toEqual(policyRef);
      const frozen = await monitorRequest("monitor-freeze", {
        kind: "freeze-snapshot",
        monitoringSeriesRef: monitorSeries,
        availabilityPolicyRef: policyRef,
        cutoff: "2026-01-01T00:00:10Z",
      });
      expect(frozen.statusCode, frozen.body).toBe(200);
      expect(frozen.json().result.kind).toBe("snapshot");
      expect(
        (
          await postgres.adminPool.query(
            "SELECT count(*)::int AS count FROM business.monitoring_batches WHERE series_id='http-sup-01'",
          )
        ).rows[0].count,
      ).toBe(1);
      const deliveriesUrl = "/api/v1/projects/first-project/monitoring-deliveries";
      const manualDelivery = {
        schemaVersion: "1",
        commandId: "http-manual-delivery",
        idempotencyKey: "http-manual-delivery",
        issuedAt: now,
        delivery: {
          contractVersion: "1",
          deliveryId: "http-manual-delivery",
          sourceRef: { kind: "manual" },
          observations: [
            {
              recordKey: "manual-row",
              monitoringSeriesRef: monitorSeries,
              observedAt: "2026-01-01T00:01:00.000Z",
              value: 6199.2,
              unit: "mm",
              quality: { availableAt: now },
              evidenceReferences: [
                {
                  kind: "manual",
                  deliveryRef: {
                    kind: "monitoring-delivery",
                    reference: { entityId: "http-manual-delivery", versionId: "1" },
                  },
                  recordKey: "manual-row",
                },
              ],
            },
          ],
        },
      };
      const submitDelivery = (payload, cookie = headers.cookie) =>
        host.app.inject({
          method: "POST",
          url: deliveriesUrl,
          headers: { ...headers, cookie },
          payload,
        });
      const manualReceipt = await submitDelivery(manualDelivery);
      expect(manualReceipt.statusCode, manualReceipt.body).toBe(200);
      expect(manualReceipt.json(), manualReceipt.body).toMatchObject({
        sourceRef: { kind: "manual", recordedBy: accounts.rows[0].account_id },
        sequences: [{ status: "succeeded" }],
      });
      expect((await submitDelivery(manualDelivery)).json()).toEqual(manualReceipt.json());
      const conflict = await submitDelivery({
        ...manualDelivery,
        delivery: {
          ...manualDelivery.delivery,
          observations: [{ ...manualDelivery.delivery.observations[0], value: 6200 }],
        },
      });
      expect(conflict.statusCode, conflict.body).toBe(409);
      const deliveryRead = await host.app.inject({
        method: "GET",
        url: `${deliveriesUrl}/${manualDelivery.delivery.deliveryId}`,
        headers,
      });
      expect(deliveryRead.statusCode, deliveryRead.body).toBe(200);
      expect(deliveryRead.json()).toEqual(manualReceipt.json());
      const manualSamples = await monitorRequest(
        "http-manual-samples",
        {
          kind: "samples",
          monitoringBatchRef: manualReceipt.json().sequences[0].monitoringBatchRefs[0],
        },
        "queries",
      );
      expect(manualSamples.statusCode, manualSamples.body).toBe(200);
      expect(manualSamples.json().result.items[0]).toMatchObject({
        evidenceReferences: [
          {
            kind: "manual",
            deliveryRef: manualReceipt.json().deliveryRef,
            recordKey: "manual-row",
          },
        ],
      });
      expect(manualSamples.json().result.items[0].canonicalValue).toBeCloseTo(0.8);
      const interfaceSource = {
        kind: "interface",
        sourceRef: { entityId: "declared-synthetic-interface", versionId: "1" },
        originalDeliveryKey: "upstream-http-key",
      };
      const interfaceDelivery = {
        ...manualDelivery,
        commandId: "http-interface-delivery",
        idempotencyKey: "http-interface-delivery",
        delivery: {
          ...manualDelivery.delivery,
          deliveryId: "http-interface-delivery",
          sourceRef: interfaceSource,
        },
      };
      const interfaceReceipt = await submitDelivery(interfaceDelivery);
      expect(interfaceReceipt.statusCode, interfaceReceipt.body).toBe(200);
      expect(interfaceReceipt.json()).toMatchObject({
        sourceRef: interfaceSource,
        sequences: [{ status: "succeeded" }],
      });
      const upstreamRetry = await submitDelivery({
        ...interfaceDelivery,
        commandId: "http-interface-retry",
        idempotencyKey: "http-interface-retry",
        delivery: { ...interfaceDelivery.delivery, deliveryId: "http-interface-new-local-id" },
      });
      expect(upstreamRetry.statusCode, upstreamRetry.body).toBe(200);
      expect(upstreamRetry.json()).toEqual(interfaceReceipt.json());
      expect((await submitDelivery(manualDelivery, adminCookie)).statusCode).toBe(404);
      expect(
        (
          await host.app.inject({
            method: "GET",
            url: `${deliveriesUrl}/${manualDelivery.delivery.deliveryId}`,
            headers: { ...headers, cookie: adminCookie },
          })
        ).statusCode,
      ).toBe(404);
      const batchRef = jobStates.rows.find((row) => row.payload.fileName.endsWith(".md")).payload
        .sourceVersionRef;
      const bodyResult = await documentQuery("batch-body", {
        kind: "content",
        sourceVersionRef: batchRef,
      });
      expect(bodyResult.statusCode, bodyResult.body).toBe(200);
      expect(
        bodyResult
          .json()
          .result.blocks.some(
            (block) =>
              block.kind === "table" && block.table.cells.some((cell) => cell.text === "2.4"),
          ),
      ).toBe(true);
      expect(
        bodyResult.json().result.blocks.some((block) => block.text.includes("独立正文内容")),
      ).toBe(true);
      expect(
        (
          await documentQuery(
            "admin-batch-body",
            { kind: "content", sourceVersionRef: batchRef },
            adminCookie,
          )
        ).statusCode,
      ).toBe(404);
      const priorMetadata = await documentQuery("before-batch-metadata", {
        kind: "metadata",
        sourceVersionRef: batchRef,
      });
      const priorItem = priorMetadata.json().result.item;
      expect(priorMetadata.json().result.material.placement.spatialScopeRefs).toEqual([childRef]);
      const materialCounts = async () =>
        (
          await postgres.adminPool.query(
            `SELECT
              (SELECT count(*)::int FROM business.source_deliveries) AS deliveries,
              (SELECT count(*)::int FROM business.source_versions) AS sources,
              (SELECT count(*)::int FROM business.material_originals) AS originals,
              (SELECT count(*)::int FROM business.material_parse_results) AS parses,
              (SELECT count(*)::int FROM business.material_metadata_revisions) AS metadata`,
          )
        ).rows[0];
      const beforeRevision = await materialCounts();
      const revisionPayload = {
        kind: "revise-source",
        sourceVersionRef: batchRef,
        expectedRevision: priorItem.revision,
        metadata: { name: "修订后的合成资料", documentType: "other" },
      };
      const revision = await importCommand("revise-batch-source", revisionPayload);
      expect(revision.sourceVersionRef).toEqual(batchRef);
      expect(
        (await importCommand("revise-batch-source", revisionPayload)).sourceVersionRef,
      ).toEqual(revision.sourceVersionRef);
      expect(await materialCounts()).toEqual({
        ...beforeRevision,
        metadata: beforeRevision.metadata + 1,
      });
      const staleRevision = await host.app.inject({
        method: "POST",
        url: "/api/v1/projects/first-project/source-imports/commands",
        headers,
        payload: {
          schemaVersion: "1",
          commandId: "stale-source-revision",
          idempotencyKey: "stale-source-revision",
          issuedAt: now,
          payload: { ...revisionPayload, metadata: { name: "陈旧修改", documentType: "other" } },
        },
      });
      expect(staleRevision.statusCode).toBe(409);
      const oldMetadata = await documentQuery("old-batch-metadata", {
        kind: "metadata",
        sourceVersionRef: batchRef,
        metadataRevision: priorItem.metadataRevision,
      });
      const newMetadata = await documentQuery("new-batch-metadata", {
        kind: "metadata",
        sourceVersionRef: revision.sourceVersionRef,
      });
      expect(oldMetadata.json().result.item.name).toBe("批量资料.md");
      expect(newMetadata.json().result.item).toMatchObject({
        name: "修订后的合成资料",
        revision: priorItem.revision + 1,
        metadataRevision: priorItem.metadataRevision + 1,
        versionSequence: priorItem.versionSequence,
        category: priorItem.category,
        parseStatus: "parsed",
      });
      const revisedBody = await documentQuery("revised-batch-body", {
        kind: "content",
        sourceVersionRef: revision.sourceVersionRef,
      });
      expect(revisedBody.json().result).toEqual(bodyResult.json().result);
      const revisedLibrary = await documentQuery("search-revised-name", {
        kind: "library",
        search: "修订后的合成资料",
      });
      expect(revisedLibrary.json().result.items).toHaveLength(1);
      expect(revisedLibrary.json().result.items[0].sourceVersionRef).toEqual(batchRef);
      const revisedOriginal = await host.app.inject({
        method: "GET",
        url: `/api/v1/projects/first-project/sources/${revision.sourceVersionRef.reference.entityId}/versions/${revision.sourceVersionRef.reference.versionId}/original`,
        headers,
      });
      expect(revisedOriginal.body).toBe(batchFiles[0].content);
      const batchMaterial = await host.materials.store.readSourceOriginal(
        "first-project",
        batchRef,
      );
      const firstParse = await host.materials.store.readCurrentParse(batchMaterial.originalRef);
      const reparse = await process({
        ...parseCommand,
        commandId: "http-corrected-parse",
        idempotencyKey: "http-corrected-parse",
        payload: { ...parseCommand.payload, sourceVersionRef: batchRef },
      });
      expect(reparse.statusCode, reparse.body).toBe(200);
      expect(reparse.json().kind).toBe("succeeded");
      const secondParse = await host.materials.store.readCurrentParse(batchMaterial.originalRef);
      expect(secondParse.status).toBe("succeeded");
      const materialDetail = await documentQuery("http-maintenance-detail", {
        kind: "metadata",
        sourceVersionRef: batchRef,
      });
      expect(materialDetail.statusCode, materialDetail.body).toBe(200);
      expect(materialDetail.json().result.material).toMatchObject({
        item: { materialId: batchMaterial.materialId, revision: priorItem.revision + 1 },
        original: { originalRef: batchMaterial.originalRef },
        placement: { status: "active" },
      });
      const parseHistory = await documentQuery("http-maintenance-parses", {
        kind: "parses",
        sourceVersionRef: batchRef,
        limit: 1,
      });
      expect(parseHistory.statusCode, parseHistory.body).toBe(200);
      expect(parseHistory.json().result).toMatchObject({
        kind: "parses",
        originalRef: batchMaterial.originalRef,
        items: [expect.any(Object)],
        nextCursor: expect.any(String),
      });
      const usages = await documentQuery("http-maintenance-usage", {
        kind: "rule-usage",
        sourceVersionRef: batchRef,
        parseResultRef: firstParse.parseResultRef,
        limit: 1,
      });
      expect(usages.statusCode, usages.body).toBe(200);
      expect(usages.json().result).toMatchObject({
        kind: "rule-usage",
        originalRef: batchMaterial.originalRef,
        parseResultRef: firstParse.parseResultRef,
        items: [],
      });
      const oldBody = await documentQuery("http-maintenance-old-content", {
        kind: "content",
        sourceVersionRef: batchRef,
        parseResultRef: firstParse.parseResultRef,
      });
      expect(oldBody.statusCode, oldBody.body).toBe(200);
      expect(oldBody.json().result.parseResultRef).toEqual(firstParse.parseResultRef);
      const maintain = async (id, action, cookie = headers.cookie) =>
        host.app.inject({
          method: "POST",
          url: "/api/v1/projects/first-project/material-maintenance",
          headers: { ...headers, cookie },
          payload: { schemaVersion: "1", commandId: id, idempotencyKey: id, issuedAt: now, action },
        });
      const placementCommand = {
        kind: "revise-placement",
        materialId: batchMaterial.materialId,
        expectedRevision: priorItem.revision + 1,
        spatialScopeRefs: [uploadRequest.payload.spatialScopeRef],
        status: "removed",
        reason: "合成HTTP范围修订",
      };
      const moved = await maintain("http-placement-remove", placementCommand);
      expect(moved.statusCode, moved.body).toBe(200);
      expect(moved.json().resultRef).toEqual({
        kind: "material-item",
        reference: {
          entityId: batchMaterial.materialId,
          versionId: String(placementCommand.expectedRevision + 1),
        },
      });
      expect((await maintain("http-placement-remove", placementCommand)).json().resultRef).toEqual(
        moved.json().resultRef,
      );
      expect(
        (await maintain("http-placement-denied", placementCommand, adminCookie)).statusCode,
      ).toBe(404);
      const correctionCommand = {
        kind: "record-parse-correction",
        materialId: batchMaterial.materialId,
        expectedRevision: priorItem.revision + 2,
        previousParseResultRef: firstParse.parseResultRef,
        correctedParseResultRef: secondParse.parseResultRef,
        reason: "合成HTTP解析纠错",
      };
      const corrected = await maintain("http-parse-correction", correctionCommand);
      expect(corrected.statusCode, corrected.body).toBe(200);
      expect(corrected.json()).toMatchObject({
        resultRef: {
          kind: "material-item",
          reference: {
            entityId: batchMaterial.materialId,
            versionId: String(correctionCommand.expectedRevision + 1),
          },
        },
      });
      expect((await maintain("http-parse-correction", correctionCommand)).json().resultRef).toEqual(
        corrected.json().resultRef,
      );
      const { down: revertPlainText } =
        await import("../../packages/adapters/src/postgres/migrations/engineering-data/enable-source-processing-actions/000062_plain_text_conversion.ts");
      const { createPostgresRuntime } =
        await import("../../packages/adapters/src/postgres/index.ts");
      const migrationProbe = createPostgresRuntime(postgres.admin);
      try {
        await expect(revertPlainText(migrationProbe.db)).rejects.toThrow();
      } finally {
        await migrationProbe.close();
      }
      expect(
        (
          await host.app.inject({
            method: "GET",
            url: originalUrl,
            headers: { ...headers, cookie: adminCookie },
          })
        ).statusCode,
      ).toBe(404);
      const openapi = await host.app.inject({ method: "GET", url: "/api/v1/openapi.json" });
      expect(
        openapi.json().paths["/api/v1/projects/{projectId}/source-files"].post.requestBody,
      ).toBeDefined();
      expect(
        openapi.json().paths["/api/v1/projects/{projectId}/source-processing/commands"].post,
      ).toBeDefined();
      const endpoint = "http://127.0.0.1:9876";
      config.documentConversion.mineru = {
        ...JSON.parse(
          readFileSync(join(REPO_ROOT, "deployment/mineru-config.example.json"), "utf8"),
        ),
        deploymentRef: config.documentConversion.converterDeploymentRef,
        qualityPolicyRef: config.documentConversion.qualityPolicyRef,
        protocol: "self-hosted-v1",
        endpoint,
        credentialRef: null,
        allowedTransferOrigins: [endpoint],
      };
      mineruFetch = vi
        .spyOn(globalThis, "fetch")
        .mockResolvedValue(new globalThis.Response(null, { status: 503 }));
      await host.close();
      host = await createDeploymentApiV1({ config, secrets, finalMigrationVersion });
      const pdfUpload = await upload({
        ...uploadRequest,
        commandId: "mineru-pdf-upload",
        idempotencyKey: "mineru-pdf-upload",
        payload: {
          ...uploadRequest.payload,
          fileName: "扫描资料.pdf",
          mediaType: "application/pdf",
          contentBase64: readFileSync(
            join(
              REPO_ROOT,
              "packages/adapters/test/fixtures/structured-document-conversion/sample.pdf",
            ),
          ).toString("base64"),
        },
      });
      expect(pdfUpload.statusCode).toBe(200);
      const pdfRef = pdfUpload.json().result.sourceVersionRef;
      const pdfView = await host.app.inject({
        method: "POST",
        url: "/api/v1/projects/first-project/source-processing/queries",
        headers,
        payload: {
          queryId: "mineru-pdf-view",
          requestedAt: now,
          payload: { sourceVersionRef: pdfRef },
        },
      });
      expect(pdfView.json().result.parse).toMatchObject({ available: true, reason: "ready" });
      expect(pdfView.json().result.cleaning).toMatchObject({
        available: false,
        reason: "parse-required",
      });
      const pdfParsed = await process({
        ...parseCommand,
        commandId: "mineru-pdf-parse",
        idempotencyKey: "mineru-pdf-parse",
        payload: { ...parseCommand.payload, sourceVersionRef: pdfRef },
      });
      expect(mineruFetch).toHaveBeenCalledOnce();
      expect(new globalThis.URL(mineruFetch.mock.calls[0][0]).origin).toBe(endpoint);
      expect(pdfParsed.json()).toMatchObject({ kind: "failed" });
      mineruFetch.mockRestore();
      mineruFetch = undefined;

      // 同一空库工程先完成正式治理；此阶段没有模型或检索数据集。
      const { catalog: preparationCatalog } = deploymentPolicies(["first-project"]);
      preparationCatalog.downstreamAuthorization.bindings.push(
        {
          rootBranch: "knowledge-modeling.submit-revision",
          downstreamBranches: ["engineering-data.evidence-access"],
        },
        {
          rootBranch: "knowledge-modeling.publish-approved-release",
          downstreamBranches: ["review-audit.trace"],
        },
      );
      config.governancePreparationBindings = [
        {
          projectId: "first-project",
          policyCatalogRef: config.policyCatalog.catalogRef,
          policyRefs: Object.fromEntries(
            ["cleaning", "knowledge-validation", "scoring-rules"].map((type) => [
              type,
              policyRefs[type],
            ]),
          ),
        },
      ];
      const preparationPolicies = resolveDeploymentPoliciesV1({
        config,
        catalog: preparationCatalog,
      });
      await host.close();
      host = await createDeploymentApiV1({
        config,
        policies: preparationPolicies,
        secrets,
        finalMigrationVersion,
      });
      expect(host.ports.ruleCompilation).toBeUndefined();
      expect(host.ports.riskIdentification).toBeUndefined();
      const resolveDraft = (scope) =>
        host.ports.knowledgeDraft.resolveScopes("first-project", [monitorSource], scope);
      const authorizedScopes = await resolveDraft();
      expect(authorizedScopes?.length).toBeGreaterThan(0);
      expect(await resolveDraft(childRef)).toEqual(authorizedScopes);
      expect(await resolveDraft(uploadRequest.payload.spatialScopeRef)).toBeUndefined();
      expect(
        await resolveDraft({ ...childRef, reference: { ...childRef.reference, versionId: "old" } }),
      ).toBeUndefined();
      const { makeAssessmentConfigurationFixtureSet } =
        await import("../../packages/core/test/assessment-config/fixture.ts");
      const document = makeAssessmentConfigurationFixtureSet({
        projectId: "first-project",
        projectRevisionRef: updated.json().result.revision.projectRevisionRef,
      }).documents["indicator-system"];
      const session = await host.foundation.access.login({
        kind: "login",
        loginAttemptId: "preparation-artifact-login",
        loginName: "first-manager",
        password: "synthetic-manager-password-changed",
      });
      const authorization = (
        await host.foundation.access.authorize({
          invocationId: "preparation-artifact",
          projectId: "first-project",
          branch: "knowledge-modeling.submit-revision",
          requestedAt: new Date().toISOString(),
          invocation: { kind: "human-session", sessionToken: session.sessionToken },
          requestedSpatialScopeRefs: [],
          requestedSourceVersionRefs: [],
        })
      ).context;
      const {
        ASSESSMENT_CONFIGURATION_ARTIFACT_PURPOSE_CODE_V1,
        ASSESSMENT_CONFIGURATION_MEDIA_TYPE_V1,
      } = await import("../../packages/core/dist/assessment-config/index.js");
      const artifact = await host.foundation.artifactStore.put(
        {
          schemaVersion: "1",
          commandId: "preparation-artifact",
          idempotencyKey: "preparation-artifact",
          projectId: "first-project",
          actorId: authorization.actorId,
          authorization,
          issuedAt: new Date().toISOString(),
          requiredAction: "submit-rule-and-knowledge-revision",
          artifactId: "preparation-indicators",
          artifactKind: "content",
          purposeCode: ASSESSMENT_CONFIGURATION_ARTIFACT_PURPOSE_CODE_V1,
          mediaType: ASSESSMENT_CONFIGURATION_MEDIA_TYPE_V1,
          parentArtifactRefs: [],
          evidenceReferences: [],
          additionalSpatialScopeRefs: [],
          additionalSourceAccessGrantRefs: [],
        },
        (async function* () {
          yield Buffer.from(JSON.stringify(document));
        })(),
      );
      const projectCommand = (
        id,
        branch,
        payload,
        { cookie = headers.cookie, unit, scopes = [] } = {},
      ) =>
        host.app.inject({
          method: "POST",
          url: `/api/v1/projects/first-project/commands/${branch}`,
          headers: { ...headers, cookie },
          payload: {
            schemaVersion: "1",
            commandId: id,
            idempotencyKey: id,
            issuedAt: new Date().toISOString(),
            requestedSpatialScopeRefs: scopes,
            requestedSourceVersionRefs: [],
            unit,
            payload,
          },
        });
      const saved = await projectCommand(
        "first-process",
        "engineering-data.maintain-process",
        {
          operation: "save",
          businessSpatialScopeRef: childRef,
          position: 0,
          missingMaterials: ["合成专项方案"],
          reason: "合成样本，待甲方复核",
          definition: {
            name: "同步注浆",
            ownership: "spatial",
            status: "active",
            effectivePeriod: { validFrom: now },
          },
        },
        { scopes: [{ kind: "spatial-scope", reference: childCreated.json().result.resultRef }] },
      );
      expect(saved.json(), saved.body).toMatchObject({
        kind: "succeeded",
        result: { kind: "process" },
      });
      const unit = {
        businessSpatialScopeRef: saved.json().result.businessSpatialScopeRef,
        engineeringProcessRef: saved.json().result.processRef,
      };
      const preflight = (id, cookie) =>
        projectCommand(
          id,
          "risk-identification.preflight-unit",
          { projectRevisionRef: updated.json().result.revision.projectRevisionRef },
          { unit, cookie },
        );
      const checked = await preflight("basic-unit-check");
      expect(checked.json(), checked.body).toMatchObject({
        kind: "succeeded",
        result: {
          unit,
          canStart: false,
          missing: expect.arrayContaining([
            "合成专项方案",
            expect.stringMatching(/运行绑定|运行策略/),
          ]),
          readableSegmentCount: 0,
          unboundSegmentCount: 0,
        },
      });
      expect((await preflight("basic-unit-denied", adminCookie)).statusCode).toBe(404);
      expect(host.ports.startUnit).toBeUndefined();
      const submission = {
        definitionType: "indicator-system",
        candidateArtifactRef: artifact.artifactRef,
        evidenceReferences: [
          {
            sourceVersion: sourceRef.reference,
            locator: { sourceSegmentId: "synthetic-governance-preparation" },
          },
        ],
      };
      const forbidden = await projectCommand(
        "preparation-denied",
        "knowledge-modeling.submit-revision",
        submission,
        { cookie: adminCookie },
      );
      expect(forbidden.statusCode, forbidden.body).toBe(404);
      const submitted = await projectCommand(
        "preparation-submit",
        "knowledge-modeling.submit-revision",
        submission,
      );
      expect(submitted.statusCode, submitted.body).toBe(200);
      expect(submitted.json(), submitted.body).toMatchObject({
        kind: "succeeded",
        result: { kind: "revision" },
      });
      const revisionRef = submitted.json().result.knowledgeRevisionRef;
      const blockedPreparation = await host.ports.knowledgeModeling.govern({
        kind: "deactivate-release",
        projectId: "first-project",
        commandId: "preparation-disabled-operation",
        issuedAt: new Date().toISOString(),
      });
      expect(blockedPreparation).toMatchObject({
        kind: "failed",
        error: { code: "BUSINESS_BLOCKED" },
      });
      const wrongProjectPreparation = await host.ports.knowledgeModeling.govern({
        kind: "submit-revision",
        projectId: "another-project",
        commandId: "preparation-wrong-project",
        issuedAt: new Date().toISOString(),
      });
      expect(wrongProjectPreparation).toMatchObject({
        kind: "failed",
        error: { code: "BUSINESS_BLOCKED" },
      });
      const published = await projectCommand(
        "preparation-publish",
        "knowledge-modeling.publish-approved-release",
        {
          revisionRef,
          reason: "合成样本，待甲方复核",
          effectiveFrom: new Date().toISOString(),
        },
      );
      expect(published.statusCode, published.body).toBe(200);
      expect(published.json(), published.body).toMatchObject({
        kind: "succeeded",
        result: { kind: "release" },
      });
      expect(
        (await postgres.adminPool.query("SELECT count(*)::int AS count FROM business.agent_tasks"))
          .rows[0].count,
      ).toBe(0);
      config.governancePreparationBindings[0].enableSourcePreparation = true;
      expect(() => resolveDeploymentPoliciesV1({ config, catalog: preparationCatalog })).toThrow(
        "DEPLOYMENT_POLICY_MODEL_MISMATCH",
      );
      config.models = [structuredClone(deploymentConfig.models[0])];
      Object.assign(
        preparationCatalog.entries.find((entry) => entry.policyType === "cleaning").body.agent
          .budgetPolicy,
        {
          maxContextTokens: 65536,
          maxInputBytes: 262144,
        },
      );
      const cleaningPolicies = resolveDeploymentPoliciesV1({ config, catalog: preparationCatalog });
      await host.close();
      host = await createDeploymentApiV1({
        config,
        policies: cleaningPolicies,
        secrets,
        finalMigrationVersion,
      });
      expect(host.preparation.cleaningEnabled).toBe(true);
      expect(host.ports.agentTask).toBeUndefined();
      const cleaningFreeze = vi.spyOn(
        host.preparation.compositions.cleaning.store,
        "freezeIdentificationPreparation",
      );
      const preparationBody = {
        projectRevisionRef: updated.json().result.revision.projectRevisionRef,
        spatialScopeRefs: [unit.businessSpatialScopeRef],
        sourceVersionRefs: [monitorSource],
        dataProcessingPolicyRef: policyRefs.cleaning,
      };
      const frozenPreparation = await host.app.inject({
        method: "POST",
        url: "/api/v1/projects/first-project/commands/engineering-data.identification-preparation",
        headers,
        payload: {
          schemaVersion: "1",
          commandId: "preparation-cleaning-freeze",
          idempotencyKey: "preparation-cleaning-freeze",
          issuedAt: new Date().toISOString(),
          unit,
          requestedSpatialScopeRefs: [
            { kind: "spatial-scope", reference: childCreated.json().result.resultRef },
          ],
          requestedSourceVersionRefs: [monitorSource],
          payload: preparationBody,
        },
      });
      expect(frozenPreparation.json(), frozenPreparation.body).toMatchObject({
        code: "BUSINESS_BLOCKED",
      });
      const preparationTasks = await postgres.adminPool.query(
        "SELECT task_type, project_id, status FROM business.agent_tasks",
      );
      expect(
        preparationTasks.rows,
        JSON.stringify(cleaningFreeze.mock.settledResults.at(-1)?.value),
      ).toEqual([{ task_type: "data-cleaning", project_id: "first-project", status: "pending" }]);
      const modelUnavailable = vi
        .spyOn(globalThis, "fetch")
        .mockImplementation(async () => new globalThis.Response(null, { status: 503 }));
      let sourcePreparationWorker;
      try {
        sourcePreparationWorker = await createDeploymentWorkerV1({
          config,
          policies: cleaningPolicies,
          finalMigrationVersion,
          secrets: {
            ...secrets,
            [config.models[0].config.credentialRef]: "synthetic-cleaning-model-key",
            [config.database.rolePasswordSecretIds.workerRoleName]: postgres.worker.password,
          },
        });
        expect(sourcePreparationWorker.preparation.cleaningEnabled).toBe(true);
        expect(sourcePreparationWorker.agents).toBeDefined();
        await sourcePreparationWorker.agents.runOnce();
        const failedCleaning = await postgres.adminPool.query(
          "SELECT task_type,status,error FROM business.agent_tasks",
        );
        expect(failedCleaning.rows[0].status).toMatch(/failure/);
        expect(modelUnavailable, JSON.stringify(failedCleaning.rows)).toHaveBeenCalled();
        expect(
          (
            await postgres.adminPool.query(
              "SELECT count(*)::int AS count FROM business.identification_preparation_snapshots",
            )
          ).rows[0].count,
        ).toBe(0);
      } finally {
        await sourcePreparationWorker?.close();
        modelUnavailable.mockRestore();
      }
    } finally {
      await host?.close();
      mineruFetch?.mockRestore();
      await postgres.close();
      await rm(root, { recursive: true, force: true });
    }
  }, 120_000);

  it("真实初始化库装配完整 API、三图、五类任务和所属检查点证明后可关闭", async () => {
    const { startPostgresFixture } =
      await import("../../packages/adapters/test/postgres/fixture.ts");
    const { initializeDeploymentV1 } =
      await import("../../packages/adapters/dist/deployment/index.js");
    const postgres = await startPostgresFixture();
    const finalMigrationVersion = await currentMigrationVersionFor(
      postgres.productionMigrationRoot,
    );
    const root = await mkdtemp(join(tmpdir(), "riskflow-host-graphs-"));
    let host;
    let workerHost;
    try {
      const { config, catalog } = deploymentPolicies(["project-rail-01"]);
      catalog.downstreamAuthorization.bindings.push({
        rootBranch: "workflow.resume-run",
        downstreamBranches: [
          "risk-identification.plan",
          "engineering-data.evidence-access",
          "knowledge-modeling.identification-basis",
          "knowledge-modeling.relationship-context",
          "knowledge-modeling.hybrid-evidence",
          "agent-task.read",
          "review-audit.read",
        ],
      });
      Object.assign(config.database, {
        host: postgres.app.host,
        port: postgres.app.port,
        name: postgres.app.database,
        migratorRoleName: postgres.migrator.user,
        appRoleName: postgres.app.user,
        workerRoleName: postgres.worker.user,
        checkpointerRoleName: postgres.checkpointer.user,
      });
      config.localRoots.dataRoot = root;
      config.localRoots.artifactRoot = join(root, "artifacts");
      config.retrievalQuality.datasets = config.retrievalQuality.datasets.filter(
        ({ projectId }) => projectId === "project-rail-01",
      );
      for (const dataset of config.retrievalQuality.datasets) {
        dataset.filePath = join(root, "retrieval-dataset.json");
        dataset.datasetRef = ref("retrieval-dataset");
      }
      await initializeDeploymentV1({
        config,
        migrationConnection: postgres.admin,
        migrationRoot: postgres.productionMigrationRoot,
        finalMigrationVersion,
        loginPasswords: {
          migratorRoleName: postgres.migrator.password,
          appRoleName: postgres.app.password,
          workerRoleName: postgres.worker.password,
          checkpointerRoleName: postgres.checkpointer.password,
          deploymentOperatorRoleName: "synthetic-operator-password",
        },
        checkpointerConnection: postgres.checkpointer,
        initialAdministrator: {
          loginName: "synthetic-host-admin",
          displayName: "合成宿主验收管理员",
          password: "synthetic-host-password-initial",
        },
      });
      const dataset = JSON.parse(
        readFileSync(
          join(REPO_ROOT, "references/acceptance/synthetic-v1/retrieval-dataset.json"),
          "utf8",
        ),
      );
      dataset.projectId = "project-rail-01";
      dataset.datasetRef = config.retrievalQuality.datasets[0].datasetRef;
      await writeFile(config.retrievalQuality.datasets[0].filePath, JSON.stringify(dataset));
      const secrets = {
        [config.database.rolePasswordSecretIds.appRoleName]: postgres.app.password,
        [config.database.rolePasswordSecretIds.workerRoleName]: postgres.worker.password,
        [config.database.rolePasswordSecretIds.checkpointerRoleName]:
          postgres.checkpointer.password,
        [config.auth.hmacSecretId]: Buffer.alloc(32, 1).toString("base64"),
      };
      for (const { backend, config: model } of config.models)
        if (backend === "network-api" && model.protocol === "openai-chat")
          secrets[model.credentialRef] = "synthetic-unused-credential";
      const policies = resolveDeploymentPoliciesV1({ config, catalog });
      host = await createDeploymentApiV1({
        config,
        secrets,
        policies,
        role: "api",
        finalMigrationVersion,
      });
      expect(
        host.registry
          .values()
          .map(({ metadata }) => metadata.taskType)
          .sort(),
      ).toEqual([
        "calibration-suggestion",
        "data-cleaning",
        "knowledge-authoring",
        "response-recommendation",
        "retrieval-review",
      ]);
      expect(host.riskFlow.compositions.size).toBe(1);
      expect(host.assessment.readers.responseContext.readRecommendationContext).toBeTypeOf(
        "function",
      );
      expect(host.ports.riskAssessmentRead).toBe(host.assessment.readers.riskAssessment);
      expect(await createDeploymentAgentRunnerV1(host).runOnce()).toMatchObject({
        processedTasks: 0,
        settledFailures: 0,
        unsettledFailures: [],
      });
      const schema = await host.app.inject({ method: "GET", url: "/api/v1/openapi.json" });
      expect(schema.statusCode).toBe(200);
      expect(host.app.server.listening).toBe(false);
      const login = await host.foundation.access.login({
        kind: "login",
        loginAttemptId: "host-admin-login",
        loginName: "synthetic-host-admin",
        password: "synthetic-host-password-initial",
      });
      const session = await host.foundation.access.changePassword({
        kind: "change-password",
        sessionToken: login.sessionToken,
        newPassword: "synthetic-host-password-changed",
      });
      await host.foundation.access.executeDeploymentProjectAccess({
        sessionToken: session.sessionToken,
        command: {
          kind: "open-project",
          projectId: "project-rail-01",
          commandId: "host-open-project",
          idempotencyKey: "host-open-project",
          expectedVersion: "none",
          initialRiskManagerAccountId: session.accountRef.entityId,
          includeAdministrator: true,
        },
      });
      const request = {
        method: "POST",
        url: "/api/v1/projects/project-rail-01/commands/risk-identification.plan",
        headers: {
          origin: config.publicOrigin,
          "content-type": "application/json",
          cookie: `${HTTP_COOKIE_NAME_V1}=${session.sessionToken}`,
        },
        payload: {
          schemaVersion: "1",
          commandId: "host-api-plan",
          idempotencyKey: "host-api-plan",
          issuedAt: new Date().toISOString(),
          requestedSpatialScopeRefs: [],
          requestedSourceVersionRefs: [],
          payload: {
            inputSnapshotRef: {
              kind: "identification-input-snapshot",
              reference: { entityId: "missing-input", versionId: "v1" },
            },
          },
        },
      };
      const blockedPlan = await host.app.inject(request);
      expect(blockedPlan.statusCode).toBe(404);
      const graph = host.identification.compositions.graph;
      const graphAuthority = createDeploymentIdentificationAuthorizationV1({
        access: host.foundation.access,
        authorizationScope: host.foundation.authorizationScope,
      }).identificationGraph;
      const contextAuthority = createDeploymentIdentificationAuthorizationV1({
        access: host.foundation.access,
        authorizationScope: host.foundation.authorizationScope,
      }).identificationContext;
      const parent = { kind: "workflow-run", reference: ref("real-authorization-parent") };
      const projectId = "project-rail-01";
      let execution;
      let write;
      await host.foundation.authorizationScope.runRequest(async () => {
        const invocationId = "real-c24-control";
        const { context: control } = await host.foundation.access.authorize({
          projectId,
          invocationId,
          branch: "workflow.resume-run",
          requestedSpatialScopeRefs: [],
          requestedSourceVersionRefs: [],
          invocation: { kind: "human-session", sessionToken: session.sessionToken },
        });
        const command = {
          projectId,
          actorId: control.actorId,
          commandId: "real-c24-start",
          idempotencyKey: "real-c24-start",
          issuedAt: new Date().toISOString(),
          validAt: new Date().toISOString(),
          requestedAt: new Date().toISOString(),
          authorization: control,
          issuedInvocationId: invocationId,
          authorizationBranch: "workflow.resume-run",
          graphVersion: config.projectBindings[0].graphVersions.identification,
          parentRiskFlowRunRef: parent,
          preparationSnapshotRef: {
            kind: "identification-preparation-snapshot",
            reference: ref("unavailable-preparation"),
          },
          triggerReasonCode: "synthetic-authorization-test",
        };
        const execute = host.foundation.transactionUnit.execute.bind(
          host.foundation.transactionUnit,
        );
        const stop = vi
          .spyOn(host.foundation.transactionUnit, "execute")
          .mockImplementation(async (input, ...args) => {
            if (input.commandKind !== "identification-graph.start") return execute(input, ...args);
            execution = await host.foundation.access.readDeploymentAuthorizationSource({
              authorizationContextRef: input.authorizationContextRef,
              projectId: input.projectId,
              actorId: input.actorRef,
            });
            throw Object.assign(new Error("stop-before-business-commit"), {
              code: "PREFLIGHT_STOP",
            });
          });
        try {
          await expect(graph.runtime.start(command)).rejects.toMatchObject({
            error: { code: "CONTRACT_INVALID" },
          });
        } finally {
          stop.mockRestore();
        }
        expect(execution.branch).toBe("risk-identification.plan");
        expect(execution.invocationId).toBeTruthy();
        expect(execution.context.grantedActions).toEqual(["start-identification"]);
        expect(execution.causalRunRef).toEqual(parent);
        expect(authorizationScopeDigest(execution.context)).toBe(authorizationScopeDigest(control));
        expect(
          await host.identification.compositions.context.modelContextReader.readExact({
            projectId,
            actorId: control.actorId,
            requestedAt: command.issuedAt,
            authorization: control,
            workItemRef: {
              kind: "identification-work-item",
              reference: ref("missing-model-context-work"),
            },
            retrievalArtifactSetRef: {
              kind: "retrieval-artifact-set",
              reference: ref("missing-model-context-retrieval"),
            },
          }),
        ).toMatchObject({ kind: "failed", code: "ENTITY_NOT_FOUND" });
        for (const branch of [
          "knowledge-modeling.identification-basis",
          "knowledge-modeling.relationship-context",
          "knowledge-modeling.hybrid-evidence",
        ]) {
          const read = {
            projectId,
            actorId: control.actorId,
            authorization: control,
            branch,
            invocationId: `${invocationId}:c21:${branch}`,
            requestedAt: command.issuedAt,
          };
          const authorization = await contextAuthority.issueReadContext(read);
          expect(authorizationScopeDigest(authorization)).toBe(authorizationScopeDigest(control));
          const verify = {
            ...read,
            authorization,
            requestedSpatialScopeRefs: [],
            requestedSourceVersionRefs: [],
          };
          expect(await contextAuthority.verifyCurrent(verify)).toEqual(authorization);
          expect(
            await contextAuthority.verifyCurrent({ ...verify, invocationId: "wrong-c21-call" }),
          ).toEqual(authorization);
          expect(
            await contextAuthority.verifyCurrent({
              ...verify,
              authorization: { ...authorization, actorId: "another-actor" },
            }),
          ).toBeUndefined();
        }
        expect(
          await host.foundation.deploymentAuthorization.readDownstreamContext({
            root: execution.context,
            branch: "engineering-data.evidence-access",
            requestedSpatialScopeRefs: [],
            requestedSourceVersionRefs: [],
          }),
        ).toMatchObject({ branch: "engineering-data.evidence-access" });
        for (const branch of ["agent-task.read", "review-audit.read"]) {
          expect(
            await host.foundation.deploymentAuthorization.readDownstreamContext({
              root: execution.context,
              branch,
              requestedSpatialScopeRefs: [],
              requestedSourceVersionRefs: [],
            }),
          ).toMatchObject({ branch });
        }
        const { createPostgresIdentificationGraphAdapter } =
          await import("../../packages/adapters/dist/identification/graph/index.js");
        const strict = createPostgresIdentificationGraphAdapter({
          db: host.foundation.runtime.db,
          transactionUnit: host.foundation.transactionUnit,
          artifactStore: host.foundation.artifactStore,
          authorization: host.foundation.access,
        });
        write = {
          projectId,
          actorId: control.actorId,
          commandId: "real-c24-body",
          artifactId: "real-c24-body",
          issuedAt: command.issuedAt,
          authorization: execution.context,
          body: {
            bodyKind: "cancellation",
            cancellation: {
              schemaVersion: "1",
              runRef: parent,
              reasonCode: "synthetic-authorization-test",
              cancelledAt: command.issuedAt,
            },
          },
        };
        expect((await strict.putBody(write)).kind).toBe("content-artifact");
        const bodyAuthorization = await graphAuthority.issueReadContext({
          authorization: execution.context,
          projectId,
          actorId: control.actorId,
          invocationId: "real-c24-body-preflight",
          branch: "risk-identification.plan",
          requestedAt: command.issuedAt,
        });
        expect(authorizationScopeDigest(bodyAuthorization.authorization)).toBe(
          authorizationScopeDigest(execution.context),
        );
        const artifact = await graph.adapter.putBody(write);
        expect(artifact.kind).toBe("content-artifact");
        for (const authorization of [
          { ...execution.context, actorId: "another-actor" },
          { ...execution.context, projectId: "another-project" },
          { ...execution.context, grantedActions: ["manage-assistant-task"] },
        ])
          await expect(graph.adapter.putBody({ ...write, authorization })).rejects.toMatchObject({
            detailCode: "body-write-denied",
          });
        // 内部传入的空间快照不扩大已登记入口的实际权限。
        await expect(
          graph.adapter.putBody({
            ...write,
            authorization: {
              ...execution.context,
              spatialScopeRefs: [{ kind: "spatial-scope", reference: ref("another-scope") }],
            },
          }),
        ).resolves.toEqual(artifact);
        await expect(
          host.foundation.access.verify({
            projectId,
            authorizationContextRef: execution.context.authorizationContextRef,
            invocationId: "wrong-invocation",
            branch: execution.branch,
            requestedSpatialScopeRefs: [],
            requestedSourceVersionRefs: [],
          }),
        ).resolves.toMatchObject({ redacted: false });
        await expect(
          graphAuthority.runtime.verifyCurrent({
            authorization: execution.context,
            projectId,
            actorId: control.actorId,
            invocationId: execution.invocationId,
            branch: execution.branch,
          }),
        ).resolves.toEqual(execution.context);
      });
      const branch = "knowledge-modeling.relationship-context";
      const logicalReadId = "same-task-context-read";
      await host.foundation.authorizationScope.runRequest(async () => {
        const { context: control } = await host.foundation.access.authorize({
          projectId,
          invocationId: "same-branch-read-control",
          branch,
          requestedSpatialScopeRefs: [],
          requestedSourceVersionRefs: [],
          invocation: { kind: "human-session", sessionToken: session.sessionToken },
        });
        const read = await contextAuthority.issueReadContext({
          projectId,
          actorId: control.actorId,
          authorization: control,
          branch,
          invocationId: logicalReadId,
          requestedAt: new Date().toISOString(),
        });
        expect(
          await contextAuthority.verifyCurrent({
            authorization: read,
            branch,
            invocationId: logicalReadId,
            requestedSpatialScopeRefs: [],
            requestedSourceVersionRefs: [],
          }),
        ).toEqual(read);
      });
      await host.foundation.access.logout({ kind: "logout", sessionToken: session.sessionToken });
      expect(
        (
          await graph.adapter.putBody({
            ...write,
            commandId: "after-logout-body",
            artifactId: "after-logout-body",
          })
        ).kind,
      ).toBe("content-artifact");
      expect((await host.app.inject(request)).statusCode).toBe(404);
      const versions = await host.ports.systemOperationsRead.read({
        schemaVersion: "1",
        queryId: "models",
        requestedAt: new Date().toISOString(),
        payload: { kind: "model-versions" },
      });
      expect(versions.result.items).toHaveLength(5);
      for (const item of versions.result.items) {
        expect(
          config.models.some(
            ({ config: model }) =>
              JSON.stringify(model.deploymentRef) === JSON.stringify(item.deploymentRef),
          ),
        ).toBe(true);
        expect(item).not.toHaveProperty("baseUrl");
      }
      const system = createDeploymentSystemOperationsV1({
        foundation: host.foundation,
        registry: host.registry,
        app: host.app,
        secrets,
      });
      const signal = new AbortController().signal;
      expect(await system.probe("api", signal)).toMatchObject({ status: "unavailable" });
      expect(await system.probe("postgresql", signal)).toMatchObject({ status: "available" });
      expect(await system.probe("artifact-store", signal)).toMatchObject({ status: "available" });
      await host.listen({ host: "127.0.0.1", port: 0 });
      expect(await system.probe("api", signal)).toMatchObject({ status: "available" });
      expect(await host.close()).toMatchObject({ settled: true });
      expect(host.app.server.listening).toBe(false);
      expect(await host.close()).toMatchObject({ settled: true });
      workerHost = await createDeploymentWorkerV1({
        config,
        secrets,
        policies,
        finalMigrationVersion,
      });
      expect(workerHost.registry.missingConsumers()).toEqual([]);
      expect(await workerHost.runOnce()).toMatchObject([
        { processedTasks: 0, settledFailures: 0 },
        0,
        { processed: 0, succeeded: 0, failed: 0 },
      ]);
      expect(await workerHost.close()).toMatchObject({ settled: true });
      expect(await workerHost.close()).toMatchObject({ settled: true });
    } finally {
      await workerHost?.close();
      await host?.close();
      await postgres.close();
      await rm(root, { recursive: true, force: true });
    }
  }, 120_000);

  it("模型健康探针使用真实有限端点、拒绝重定向并响应取消", async () => {
    let status = 200;
    let hold = false;
    const paths = [];
    const server = createServer((request, response) => {
      paths.push(request.url);
      if (hold) return;
      response.writeHead(status, status === 302 ? { location: "http://127.0.0.1:1/secret" } : {});
      response.end("synthetic-health");
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const system = createDeploymentSystemOperationsV1({
      foundation: {
        config: {
          models: [
            {
              backend: "llamacpp",
              config: { baseUrl: `http://127.0.0.1:${server.address().port}` },
            },
          ],
        },
      },
      registry: { values: () => [] },
      secrets: {},
    });
    try {
      expect(await system.probe("model-gateway", new AbortController().signal)).toMatchObject({
        status: "available",
      });
      status = 503;
      expect(await system.probe("model-gateway", new AbortController().signal)).toMatchObject({
        status: "unavailable",
      });
      status = 302;
      await expect(system.probe("model-gateway", new AbortController().signal)).rejects.toThrow();
      hold = true;
      await expect(system.probe("model-gateway", AbortSignal.timeout(50))).rejects.toThrow();
      expect(paths.every((path) => path === "/health")).toBe(true);
    } finally {
      server.closeAllConnections();
      await new Promise((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    }
  });

  const SECRET_MARKER = "secret-material-";

  /** 全量真实文件：严格配置、发布清单、策略目录、数据集与逐角色秘密文件。 */
  const foundationFixture = async () => {
    const root = await mkdtemp(join(tmpdir(), "riskflow-foundation-input-"));
    await chmod(root, 0o700);
    const { config, catalog } = deploymentPolicies();
    config.localRoots.dataRoot = join(root, "data");
    config.policyCatalog.filePath = join(config.localRoots.dataRoot, "catalog.json");
    await mkdir(config.localRoots.dataRoot, { mode: 0o700 });
    const template = JSON.parse(
      readFileSync(
        join(REPO_ROOT, "references/acceptance/synthetic-v1/retrieval-dataset.json"),
        "utf8",
      ),
    );
    config.retrievalQuality.datasets = [];
    for (const binding of config.projectBindings) {
      const dataset = structuredClone(template);
      dataset.projectId = binding.projectId;
      dataset.datasetRef = ref("retrieval-dataset");
      const filePath = join(config.localRoots.dataRoot, `${binding.projectId}.json`);
      await writeFile(filePath, JSON.stringify(dataset));
      config.retrievalQuality.datasets.push({
        projectId: dataset.projectId,
        datasetRef: dataset.datasetRef,
        filePath,
      });
    }
    const secretFiles = {};
    for (const ref of config.database.secretFileRefs) {
      const filePath = join(root, `${ref.secretId}.secret`);
      await writeFile(filePath, `${SECRET_MARKER}${ref.secretId}\n`, { mode: 0o600 });
      ref.filePath = filePath;
      secretFiles[ref.secretId] = filePath;
    }
    const configFile = join(root, "config.json");
    const manifestFile = join(root, "manifest.json");
    const manifest = JSON.parse(
      readFileSync(join(REPO_ROOT, "deployment/release-manifest.example.json"), "utf8"),
    );
    await writeFile(config.policyCatalog.filePath, JSON.stringify(catalog));
    await writeFile(configFile, JSON.stringify(config));
    await writeFile(manifestFile, JSON.stringify(manifest));
    return {
      root,
      config,
      manifest,
      configFile,
      manifestFile,
      secretFiles,
      rewriteConfig: async () => writeFile(configFile, JSON.stringify(config)),
      rewriteManifest: async () => writeFile(manifestFile, JSON.stringify(manifest)),
    };
  };

  const failureCodes = (error) =>
    Array.isArray(error?.issues) && error.issues.length > 0
      ? error.issues.flatMap((issue) => [issue.message, issue.path.join(".")])
      : [error?.code ?? error?.message];

  it("api 角色在严格配置与发布一致后只加载职责秘密", async () => {
    const { configFile, manifestFile, config } = await foundationFixture();
    const input = await loadDeploymentFoundationInputV1({ configFile, manifestFile, role: "api" });
    expect(input.role).toBe("api");
    expect(input.finalMigrationVersion).toBe("000082");
    // api 职责 = 应用库 + checkpointer + 模型凭据 + 鉴权；worker/迁移/运维密码不进入本机。
    expect(Object.keys(input.secrets).sort()).toEqual([
      "auth-hmac-key",
      "db-app-password",
      "db-checkpointer-password",
      "minimax-api-key",
    ]);
    expect(input.secrets["auth-hmac-key"]).toContain(SECRET_MARKER);
    expect(
      input.policies.resolveProject("project-rail-01").policies["hybrid-retrieval"].policyRef,
    ).toEqual(policyRefs["hybrid-retrieval"]);
    expect(input.retrievalDatasets.map((dataset) => dataset.projectId).sort()).toEqual(
      config.projectBindings.map((binding) => binding.projectId).sort(),
    );
  });

  it("provision 角色不加载策略与数据集，只加载管理员库与鉴权秘密", async () => {
    const { configFile, manifestFile, config } = await foundationFixture();
    await rm(config.policyCatalog.filePath);
    const input = await loadDeploymentFoundationInputV1({
      configFile,
      manifestFile,
      role: "provision",
    });
    expect(input.policies).toBeUndefined();
    expect(input.retrievalDatasets).toBeUndefined();
    expect(Object.keys(input.secrets).sort()).toEqual(["auth-hmac-key", "db-app-password"]);
  });

  it.each([
    ["运行角色不在职责集合内", () => ({ role: "migrator" }), "DEPLOYMENT_ROLE_INVALID"],
    [
      "配置违反严格契约",
      async (fixture) => {
        delete fixture.config.auth.hmacSecretId;
        await fixture.rewriteConfig();
      },
      "auth.hmacSecretId",
    ],
    [
      "发布清单与配置不属于同一 release",
      async (fixture) => {
        fixture.manifest.releaseId = "release-other";
        await fixture.rewriteManifest();
      },
      "DEPLOYMENT_RELEASE_MISMATCH",
    ],
    [
      "策略目录超出受控根",
      async (fixture) => {
        fixture.config.policyCatalog.filePath = join(fixture.root, "catalog.json");
        await fixture.rewriteConfig();
      },
      "DEPLOYMENT_CONTROLLED_PATH_INVALID",
    ],
    [
      "策略目录是符号链接",
      async (fixture) => {
        const linked = join(fixture.config.localRoots.dataRoot, "catalog-link.json");
        await symlink(fixture.config.policyCatalog.filePath, linked);
        fixture.config.policyCatalog.filePath = linked;
        await fixture.rewriteConfig();
      },
      "DEPLOYMENT_CONTROLLED_PATH_SYMLINK",
    ],
    [
      "策略目录超过读取上限",
      async (fixture) => writeFile(fixture.config.policyCatalog.filePath, Buffer.alloc(1_048_577)),
      "DEPLOYMENT_POLICY_CATALOG_FILE_INVALID",
    ],
    [
      "配置未绑定本角色必需秘密",
      async (fixture) => {
        fixture.config.database.secretFileRefs = fixture.config.database.secretFileRefs.filter(
          (ref) => ref.secretId !== "auth-hmac-key",
        );
        await fixture.rewriteConfig();
      },
      "database.secretFileRefs",
    ],
    [
      "秘密文件缺失",
      async (fixture) => rm(fixture.secretFiles["auth-hmac-key"]),
      "SECRET_FILE_MISSING",
    ],
    [
      "秘密文件权限过宽",
      async (fixture) => chmod(fixture.secretFiles["auth-hmac-key"], 0o644),
      "SECRET_FILE_TOO_PERMISSIVE",
    ],
  ])("%s 时失败闭合，且错误不含秘密", async (_name, mutate, code) => {
    const fixture = await foundationFixture();
    const overrides = (await mutate(fixture)) ?? {};
    let error;
    await loadDeploymentFoundationInputV1({
      configFile: fixture.configFile,
      manifestFile: fixture.manifestFile,
      role: "api",
      ...overrides,
    }).catch((caught) => {
      error = caught;
    });
    expect(failureCodes(error)).toContain(code);
    const rendered = `${error.message} ${JSON.stringify(error.issues ?? [])}`;
    expect(rendered).not.toContain(SECRET_MARKER);
    for (const filePath of Object.values(fixture.secretFiles))
      expect(rendered).not.toContain(filePath);
  });
});
