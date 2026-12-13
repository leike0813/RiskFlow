import { describe, expect, it, vi } from "vitest";

import {
  REQUIRED_API_PORT_METHODS_V1,
  REQUIRED_API_PROVIDERS_V1,
  createDeploymentApiPortsV1,
} from "./composition/api-ports.mjs";
import { ReportExportPolicyV1Schema } from "../../packages/core/dist/workflow/index.js";
import { ModuleErrorV1Schema } from "../../packages/contracts/dist/ports/index.js";

/**
 * 只验证装配契约：provider 方法存在、缺项拒绝、类型分派。
 * 这里不接数据库、不造领域结果，也不复制测试 SQL——真实终态由功能验收承担。
 */
const stub = (methods) => Object.fromEntries(methods.map((method) => [method, () => undefined]));
const reportPolicyRef = { entityId: "report-export", versionId: "v1" };
const reportPolicy = ReportExportPolicyV1Schema.parse({
  schemaVersion: "1",
  policyRef: reportPolicyRef,
  format: "json",
  queryTypes: ["risk-overview"],
  sections: ["run-summary"],
  maxPages: 1,
  maxItems: 1,
  maxBytes: 1024,
});

const providers = (overrides = {}) => {
  const base = {
    db: {},
    access: {
      ...stub([
        "verify",
        "authorize",
        "authorizeBusinessAction",
        "readCurrentSpatialScopeRef",
        "workspaceVisibility",
      ]),
      systemAdministration: stub(["read", "execute"]),
      projectWorkspaceAccess: stub(["read", "execute"]),
      projectAccessPresentation: stub(["read"]),
    },
    artifactStore: stub(["put", "open"]),
    // 治理读按精确登记工件取 manifest 选定合法用途（design D-06）。
    readManifest: () => undefined,
    contextSource: stub([
      "apply",
      "freeze",
      "read",
      "resolveReadQuery",
      "reviseContext",
      "readProjectRevision",
      "readCurrentProjectRevision",
      "readSpatialRevision",
      "readCurrentSpatialRevision",
      "readSourceVersion",
      "readSegmentSetSummary",
    ]),
    documentConverter: stub(["listBySourceVersion", "readRecordByRef", "readFailureSummary"]),
    dataCleaningStore: stub([
      "listResultsForSubject",
      "listPreparationsForSubject",
      "readResultExclusions",
    ]),
    monitoringStore: stub([
      "resolveSnapshotQuery",
      "listBatchesBySeries",
      "listSnapshotsBySeries",
      "readCurrentSeriesCatalogItem",
      "readSeriesScopeRef",
    ]),
    knowledgeModeling: stub(["govern", "resolve", "retrieve"]),
    applicableRuleSetAssembly: stub(["assemble"]),
    riskIdentification: stub(["plan", "analyze", "finalize"]),
    riskIdentificationRead: stub(["read", "readDashboard", "search"]),
    identificationSupplement: stub(["supplement"]),
    riskAssessment: stub(["start", "scoring"]),
    riskAssessmentRead: stub(["read", "readDashboard", "search"]),
    humanDecisionFeedback: stub(["record"]),
    reviewAudit: stub(["trace"]),
    agentTask: stub([
      "startTask",
      "resumeTask",
      "cancelTask",
      "confirmCommand",
      "readTodoCommands",
      "readTodoAssociation",
    ]),
    agentTaskRead: stub(["read"]),
    warningLifecycle: stub([
      "open",
      "acknowledge",
      "closeTask",
      "read",
      "readDashboard",
      "search",
      "readTodoWarnings",
      "readTodoRecommendations",
    ]),
    recommendation: stub([
      "measureCandidates",
      "createCandidate",
      "validateAndRecord",
      "submitRecommendation",
      "readTodoCandidates",
    ]),
    responseLifecycle: stub(["calculateDeviation", "decideApproval"]),
    calibration: stub(["createSuggestion", "createGovernanceDraft", "recordReviewOutcome"]),
    transactionUnit: stub(["execute"]),
    workflowRegistrationStore: stub([
      "assertCurrentRunVersion",
      "registerRow",
      "readRow",
      "listRunRows",
      "readLatestRunState",
      "registerLink",
      "listRunLinks",
      "registerQuery",
      "readQuery",
    ]),
    workflowBodies: stub(["readBody"]),
    riskRecordTrace: stub(["readBatch"]),
    runEvents: stub(["subscribeWithSourceAuthorization"]),
    reportProjectIds: ["project-a"],
    projectPolicies: {
      resolveProject: () => ({
        binding: { projectId: "project-a", policyRefs: { "report-export": reportPolicyRef } },
        policies: { "report-export": reportPolicy },
      }),
    },
    systemOperations: {
      probe: async () => ({ status: "available" }),
      readModelVersions: async () => [
        {
          taskType: "response-recommendation",
          deploymentRef: { entityId: "deployment", versionId: "v1" },
          modelVersionRef: { entityId: "model", versionId: "v1" },
          promptTemplateRef: { entityId: "prompt", versionId: "v1" },
          toolPolicyRef: { entityId: "tools", versionId: "v1" },
          budgetPolicyRef: { entityId: "budget", versionId: "v1" },
          supportedTriggerModes: ["embedded"],
        },
      ],
    },
    retrievalRelationshipResults: stub(["readRelationshipResult"]),
    hybridResultReader: stub(["readOfficial"]),
  };
  return { ...base, ...overrides };
};

describe("生产 API 全端口装配契约", () => {
  it("返回的 ApiPortsV1 覆盖全部声明端口，且逐个具备必需的公开方法", () => {
    const options = providers();
    const query = { kind: "measure-candidates" };
    const measures = { kind: "succeeded", result: { knowledgeQueryResultRef: "exact-query" } };
    options.recommendation.measureCandidates = vi.fn(() => measures);
    options.knowledgeModeling.retrieve = vi.fn(() => "knowledge-result");
    const ports = createDeploymentApiPortsV1(options);
    for (const [portKey, methods] of Object.entries(REQUIRED_API_PORT_METHODS_V1)) {
      expect(ports[portKey], `缺少端口 ${portKey}`).toBeDefined();
      for (const method of methods) {
        expect(typeof ports[portKey][method], `端口 ${portKey} 缺方法 ${method}`).toBe("function");
      }
    }
    expect(ports.knowledgeModeling.retrieve(query)).toBe(measures);
    expect(options.recommendation.measureCandidates).toHaveBeenCalledWith(query);
    for (const kind of ["hybrid-evidence", "relationship-context"])
      expect(ports.knowledgeModeling.retrieve({ kind })).toBe("knowledge-result");
    expect(options.knowledgeModeling.retrieve).toHaveBeenCalledTimes(2);
  });

  it("缺任一必需 provider 即拒绝装配，不返回半装配端口", () => {
    for (const name of Object.keys(REQUIRED_API_PROVIDERS_V1)) {
      expect(
        () => createDeploymentApiPortsV1(providers({ [name]: undefined })),
        `缺少 ${name} 时应拒绝装配`,
      ).toThrow(TypeError);
    }
  });

  it("provider 存在但缺任一必需公开方法同样拒绝装配", () => {
    expect(() =>
      createDeploymentApiPortsV1(providers({ riskAssessment: { start: () => {} } })),
    ).toThrow(/riskAssessment\.scoring/);
    expect(() =>
      createDeploymentApiPortsV1(
        providers({ warningLifecycle: { open: () => {}, read: () => {} } }),
      ),
    ).toThrow(/warningLifecycle\.acknowledge/);
  });

  it("warningResponse 按原三分支分派到真实领域适配器，未登记分支失败关闭", () => {
    const calls = [];
    const ports = createDeploymentApiPortsV1(
      providers({
        warningLifecycle: {
          open: (command) => (calls.push(["warning.open", command.kind]), "opened"),
          acknowledge: (command) => (calls.push(["warning.acknowledge", command.kind]), "acked"),
          closeTask: (command) => (calls.push(["warning.closeTask", command.kind]), "closed"),
          read: () => undefined,
          readDashboard: () => undefined,
          search: () => undefined,
          readTodoWarnings: () => undefined,
          readTodoRecommendations: () => undefined,
        },
        recommendation: {
          measureCandidates: () => undefined,
          submitRecommendation: (command) => ({ submitted: command }),
          createCandidate: (command) => (
            calls.push(["recommendation.createCandidate", command.kind]),
            "candidate"
          ),
          validateAndRecord: (command) => (
            calls.push(["recommendation.validateAndRecord", command.kind]),
            "recorded"
          ),
          readTodoCandidates: () => undefined,
        },
        responseLifecycle: {
          decideApproval: (command) => ({ decision: command }),
          calculateDeviation: (command) => (
            calls.push(["responseLifecycle.calculateDeviation", command.kind]),
            "deviation"
          ),
        },
        calibration: {
          createSuggestion: (command) => (
            calls.push(["calibration.createSuggestion", command.kind]),
            "suggestion"
          ),
          createGovernanceDraft: () => undefined,
          recordReviewOutcome: () => undefined,
        },
      }),
    );

    expect(ports.warningResponse.open({ kind: "open" })).toBe("opened");
    expect(ports.warningResponse.recommend({ kind: "create-candidate" })).toBe("candidate");
    expect(ports.warningResponse.recommend({ kind: "validate-and-record" })).toBe("recorded");
    const submission = { kind: "submit-recommendation" };
    expect(ports.warningResponse.recommend(submission)).toEqual({ submitted: submission });
    for (const kind of ["withdraw-recommendation", "resubmit-recommendation"]) {
      expect(ports.warningResponse.record({ kind })).toEqual({ decision: { kind } });
    }
    expect(ports.warningResponse.record({ kind: "acknowledge" })).toBe("acked");
    expect(ports.warningResponse.record({ kind: "close-task" })).toBe("closed");
    expect(ports.warningResponse.record({ kind: "calculate-deviation" })).toBe("deviation");
    expect(ports.warningResponse.record({ kind: "create-calibration-suggestion" })).toBe(
      "suggestion",
    );
    expect(calls.map(([name]) => name)).toEqual([
      "warning.open",
      "recommendation.createCandidate",
      "recommendation.validateAndRecord",
      "warning.acknowledge",
      "warning.closeTask",
      "responseLifecycle.calculateDeviation",
      "calibration.createSuggestion",
    ]);

    // 未登记的分支不得落到任一领域适配器，必须失败关闭而不是猜测归属。
    expect(() => ports.warningResponse.record({ kind: "record-execution" })).toThrow(TypeError);
    expect(() => ports.warningResponse.recommend({ kind: "unknown" })).toThrow(TypeError);
  });

  it("入口能力读面取自同一真实 C06 适配器，缺失时拒绝装配而不是空能力", () => {
    const read = vi.fn(async () => ({
      schemaVersion: "1",
      projectId: "project-a",
      capabilities: [],
      authorizationPolicyRef: { entityId: "access-policy", versionId: "v2" },
    }));
    const access = {
      ...providers().access,
      systemAdministration: stub(["read", "execute"]),
      projectWorkspaceAccess: stub(["read", "execute"]),
      projectAccessPresentation: { read },
    };
    // 装配层不包一层空实现：路由拿到的是真实 C06 端口本身。
    expect(() =>
      createDeploymentApiPortsV1(
        providers({ access: { ...access, projectAccessPresentation: undefined } }),
      ),
    ).toThrow(/projectAccessPresentation/);
  });

  it("仪表盘公共读面组合六来源的所属窄读，缺来源实现即拒绝装配", () => {
    const options = providers();
    // 组合层只调用所属 Adapter 的窄读方法：六个窄读缺任一即无法完成装配。
    for (const [provider, method] of [
      ["riskIdentificationRead", "readDashboard"],
      ["riskAssessmentRead", "readDashboard"],
      ["warningLifecycle", "readDashboard"],
    ]) {
      expect(() =>
        createDeploymentApiPortsV1(
          providers({ [provider]: { ...options[provider], [method]: undefined } }),
        ),
      ).toThrow(new RegExp(`${provider}\\.${method}`));
    }
    // 装配后的仪表盘服务确实读六来源，而不是回落成目录遍历或空统计。
    const calls = [];
    const denied = ModuleErrorV1Schema.parse({
      code: "AUTHORIZATION_DENIED",
      category: "authorization",
      retryable: false,
      requiredActions: ["read-project-business-facts"],
      authorizationPolicyRef: { entityId: "access-policy", versionId: "v3" },
      stageCode: "risk-dashboard.source-authorization",
      occurredAt: "2026-10-19T00:00:00.000Z",
      causalRunId: "dashboard-1",
    });
    const tracking = (name) => ({
      ...stub(["read", "readDashboard"]),
      readDashboard: async () => {
        calls.push(name);
        return { kind: "failed", error: denied };
      },
    });
    const tracked = createDeploymentApiPortsV1(
      providers({
        // 来源授权由同一 C06 业务动作判定签发；组合层不自己判定。
        access: {
          ...providers().access,
          systemAdministration: stub(["read", "execute"]),
          projectWorkspaceAccess: stub(["read", "execute"]),
          projectAccessPresentation: stub(["read"]),
          authorizeBusinessAction: async (input) => ({
            context: {
              schemaVersion: "2",
              authorizationContextRef: {
                kind: "authorization-context",
                reference: { entityId: "auth-1", versionId: "1" },
              },
              actorId: "actor-1",
              projectId: "project-a",
              grantedActions: [...input.actions],
              spatialScopeRefs: [],
              sourceAccessGrantRefs: [],
              authorizationPolicyRef: { entityId: "access-policy", versionId: "v3" },
              decidedAt: "2026-10-19T00:00:00.000Z",
              invocation: { kind: "human" },
            },
            contextRef: {
              kind: "authorization-context",
              reference: { entityId: "auth-1", versionId: "1" },
            },
            redacted: false,
          }),
        },
        riskIdentificationRead: {
          ...tracking("riskRecords"),
          search: async () => ({ kind: "ready", items: [] }),
        },
        riskAssessmentRead: {
          ...tracking("assessments"),
          search: async () => ({ kind: "ready", items: [] }),
        },
        warningLifecycle: {
          ...stub([
            "open",
            "acknowledge",
            "closeTask",
            "read",
            "search",
            "readTodoWarnings",
            "readTodoRecommendations",
          ]),
          readDashboard: async () => {
            calls.push("warnings");
            return { kind: "failed", error: denied };
          },
        },
      }),
    );
    return tracked.riskDashboardRead
      .read({
        queryId: "dashboard-1",
        projectId: "project-a",
        actorId: "actor-1",
        requestedAt: "2026-10-19T00:00:00.000Z",
        kind: "read",
        payload: {},
        authorization: {
          schemaVersion: "2",
          authorizationContextRef: {
            kind: "authorization-context",
            reference: { entityId: "auth-1", versionId: "1" },
          },
          actorId: "actor-1",
          projectId: "project-a",
          grantedActions: ["read-project-business-facts"],
          spatialScopeRefs: [],
          sourceAccessGrantRefs: [],
          authorizationPolicyRef: { entityId: "access-policy", versionId: "v3" },
          decidedAt: "2026-10-19T00:00:00.000Z",
          invocation: { kind: "human" },
        },
      })
      .then((result) => {
        expect(result.kind).toBe("succeeded");
        expect(calls).toEqual(["riskRecords", "assessments", "warnings"]);
      });
  });

  it("组装真实公开投影工厂与完整质量两阶段端口，并保留 API 运维结果 Schema", async () => {
    const subscription = { kind: "succeeded", result: { eventRefs: [] } };
    const runEvents = {
      subscribeWithSourceAuthorization: vi.fn(async () => subscription),
    };
    const options = providers({ runEvents });
    const ports = createDeploymentApiPortsV1(options);

    expect(typeof ports.projection.query).toBe("function");
    expect(typeof ports.projectionResultRead.readPage).toBe("function");
    expect(typeof ports.projectionReportRead.read).toBe("function");
    expect(typeof ports.qualityProjectionQuery.candidateSourceVersionRefs).toBe("function");
    expect(typeof ports.qualityProjectionQuery.queryWithSourceGrants).toBe("function");
    expect(typeof ports.systemOperationsRead.read).toBe("function");
    const request = { kind: "subscribe" };
    const authorizeEvent = async () => undefined;
    await expect(
      ports.runEventSubscription.subscribeWithSourceAuthorization(request, authorizeEvent),
    ).resolves.toBe(subscription);
    expect(runEvents.subscribeWithSourceAuthorization).toHaveBeenCalledWith(
      request,
      authorizeEvent,
    );

    const result = await ports.systemOperationsRead.read({
      schemaVersion: "1",
      queryId: "operations-query",
      requestedAt: "2026-10-11T00:00:00.000Z",
      payload: { kind: "health" },
    });
    expect(result.kind).toBe("succeeded");
    expect(result.result.kind).toBe("health");
    expect(result.result.components).toHaveLength(4);

    const versions = await ports.systemOperationsRead.read({
      schemaVersion: "1",
      queryId: "model-versions-query",
      requestedAt: "2026-10-11T00:00:00.000Z",
      payload: { kind: "model-versions" },
    });
    expect(versions.result.kind).toBe("model-versions");
    expect(versions.result.items).toHaveLength(1);
  });
});
