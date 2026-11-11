import { describe, expect, it, vi } from "vitest";
import { postQuery, postRaw } from "../src/api/client.js";
import { SESSION_REQUIRED_EVENT } from "../src/api/sessionEvents.js";
import {
  prepareStartAssessment,
  readIdentificationRun,
  readKnowledgeRelease,
  readRetrievalResult,
  sendStartAssessment,
} from "../src/api/operations.js";

import type { ContractReferenceV1 } from "@riskflow/contracts/ports";

it("公共检索结果保留原件、解析及块身份，不投影为工程来源版本", async () => {
  const ref = (kind: string, entityId: string) => ({
    kind,
    reference: { entityId, versionId: "v1" },
  });
  const queryRef = ref("knowledge-query-result", "public-query");
  const generation = ref("retrieval-generation", "public-generation");
  const source = {
    kind: "material-text",
    ownerScope: { kind: "system" },
    materialId: "public-material",
    publicationRef: ref("knowledge-release", "public-release"),
    blockId: "public-block",
    evidence: {
      kind: "file",
      originalRef: ref("material-original", "public-original"),
      parseResultRef: ref("material-parse-result", "public-parse"),
      locator: {
        sourceSegmentId: "public-segment",
        location: { kind: "document", pageNumber: 1, headingPath: ["合成资料"] },
      },
    },
  };
  const fetcher = vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(
      JSON.stringify({
        kind: "succeeded",
        result: {
          kind: "hybrid-evidence",
          schemaVersion: "2",
          knowledgeQueryResultRef: queryRef,
          generationRefs: [generation],
          policyRef: { entityId: "policy", versionId: "v1" },
          topK: 1,
          hits: [
            {
              rank: 1,
              memberRef: ref("retrieval-member", "public-member"),
              source,
              denseContribution: 0.2,
              bm25Contribution: 0.3,
              fusionScore: 0.5,
            },
          ],
        },
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    ),
  );
  try {
    const view = await readRetrievalResult("project-1", queryRef);
    expect(view).toMatchObject({
      kind: "hybrid-evidence",
      generationRefs: [generation],
      hits: [
        {
          source,
          sourceKind: "material-text",
          sourceReleaseRef: source.publicationRef,
          sourceEntryId: source.blockId,
          evidenceSourceVersionRefs: [],
        },
      ],
    });
    expect(view).not.toHaveProperty("generationRef");
  } finally {
    fetcher.mockRestore();
  }
});

it("both HTTP clients notify the session owner on expiry and retain ordinary access denials", async () => {
  const target = Object.assign(new EventTarget(), {
    location: { pathname: "/projects/documents" },
  });
  const expired = vi.fn();
  target.addEventListener(SESSION_REQUIRED_EVENT, expired);
  vi.stubGlobal("window", target);
  try {
    const signal = new AbortController().signal;
    const client = createC09Client({ fetcher: async () => new Response("", { status: 401 }) });
    await expect(client.introspectSession(signal)).rejects.toBeInstanceOf(C09HttpError);
    vi.stubGlobal("fetch", async () => new Response("", { status: 401 }));
    await expect(
      postRaw({ path: "/api/v1/projects/p/source-documents/queries", body: {} }),
    ).rejects.toBeDefined();
    expect(expired).toHaveBeenCalledTimes(2);
    vi.stubGlobal("fetch", async () => new Response("", { status: 403 }));
    await expect(
      postRaw({ path: "/api/v1/projects/p/source-documents/queries", body: {} }),
    ).rejects.toBeDefined();
    expect(expired).toHaveBeenCalledTimes(2);
  } finally {
    vi.unstubAllGlobals();
  }
});

import {
  C37_SYSTEM_OPERATION_IDS_V1,
  createC09SystemOperation,
  isC37SystemOperationIdV1,
  C09HttpError,
  createC09Client,
  createCommandOperation,
  decodeSessionMetadata,
  makeSafeHttpError,
  type C09Fetch,
} from "../src/api/http.js";
import {
  C09RouteUnavailableError,
  deriveOpenApiAvailability,
  intersectOperationAvailability,
  normalizeOpenApiPath,
} from "../src/api/openapi.js";
import {
  prepareCreateSystemAccount,
  sendAdministrationCommand,
} from "../src/api/agentAuditOperations.js";
import {
  prepareEngineeringWorkspaceRevision,
  readEngineeringWorkspaceContext,
  sendEngineeringWorkspaceRevision,
} from "../src/api/engineeringWorkspace.js";
import {
  buildScoringRevision,
  prepareScoringRevision,
  readAssessmentScoringReview,
  sendScoringRevision,
  type ScoringCandidateView,
  type ScoringContextView,
  type ScoringItemDraft,
} from "../src/api/assessmentScoring.js";

const NOW = "2026-01-01T00:00:00.000Z";

describe("assessment preparation submission", () => {
  it.each(["assess", "reassess"] as const)(
    "freezes declared fields before %s and retries original envelopes",
    async (mode) => {
      const ref = (kind: string) => ({ kind, reference: { entityId: kind, versionId: "1" } });
      const input = {
        commandId: `declared-${mode}`,
        graphVersion: ref("graph").reference,
        retryPolicyRef: ref("retry").reference,
        riskInput: ref("standardized-risk-record"),
        spatialScopeRef: ref("spatial-scope"),
        projectRevisionRef: ref("project-revision"),
        applicabilityMetadataSnapshotRef: ref("applicability-metadata-snapshot"),
        riskSourceVersionRefs: [ref("source-version")],
        sourceFieldFacts: [
          {
            documentType: "construction-log",
            fieldPath: ["support", "facePressureKpa"],
            value: 126,
            evidenceReferences: [
              {
                sourceVersion: ref("source-version").reference,
                locator: { sourceSegmentId: "segment" },
              },
            ],
          },
        ],
        ...(mode === "reassess"
          ? {
              previousAssessmentRecordRef: ref("risk-assessment-record"),
              reason: "monitoring-snapshot" as const,
              changedInputRefs: [ref("monitoring-snapshot") as ContractReferenceV1],
            }
          : {}),
      };
      const prepared = prepareStartAssessment("project-1", input);
      const calls: { url: string; body: string }[] = [];
      let failed = false;
      const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
        calls.push({ url: String(url), body: String(init?.body) });
        if (failed)
          return new Response(JSON.stringify({ error: { code: "BUSINESS_BLOCKED" } }), {
            status: 409,
            headers: { "content-type": "application/json" },
          });
        return new Response(
          JSON.stringify({
            kind: "succeeded",
            result: String(url).includes("assessment-preparation")
              ? {
                  kind: "assessment-preparation",
                  assessmentPreparationSnapshotRef: ref("assessment-preparation-snapshot"),
                }
              : { workflowRunRef: ref("workflow-run"), disposition: "created" },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      });
      try {
        expect(calls).toHaveLength(0);
        await sendStartAssessment(prepared);
        await sendStartAssessment(prepared);
        expect(calls[0]?.url).toContain("engineering-data.assessment-preparation");
        expect(calls[1]?.url).toContain("workflow.start-run");
        expect(JSON.parse(calls[0]!.body).payload).toMatchObject({
          sourceFieldFacts: input.sourceFieldFacts,
          entryMode: mode,
        });
        expect(JSON.parse(calls[1]!.body).payload.assessmentPreparationSnapshotRef).toEqual(
          ref("assessment-preparation-snapshot"),
        );
        expect(calls[0]?.body).toBe(calls[2]?.body);
        expect(calls[1]?.body).toBe(calls[3]?.body);
        failed = true;
        await expect(sendStartAssessment(prepared)).rejects.toBeInstanceOf(C09HttpError);
        expect(calls).toHaveLength(5);
      } finally {
        fetcher.mockRestore();
      }
    },
  );
});
const resultRef: ContractReferenceV1 = {
  kind: "source-delivery",
  reference: { entityId: "delivery-1", versionId: "v1" },
};

const command = createCommandOperation<
  {
    projectId: string;
    requestedSpatialScopeRefs: readonly [];
    requestedSourceVersionRefs: readonly [];
    commandId: string;
    idempotencyKey: string;
    issuedAt: string;
    payload: { value: number };
  },
  ContractReferenceV1
>({
  operationId: "test.register-source",
  branch: "engineering-data.register-source-delivery",
  encode: (request) => ({ schemaVersion: "1", ...request }),
  decode: (response) => response as ContractReferenceV1,
});

const sessionMetadata = {
  schemaVersion: "1",
  sessionRef: { entityId: "session-1", versionId: "v1" },
  accountRef: { entityId: "account-1", versionId: "v1" },
  passwordChangeRequired: false,
  restricted: false,
  expiresAt: NOW,
};

describe("C10 C09 HTTP 与 OpenAPI 边界", () => {
  it("反馈资料目录只继承当前工程声明的来源，其他预警目录不扩大范围", async () => {
    const reference = { entityId: "source-1", versionId: "v1" };
    const search = new URLSearchParams({
      project: "p1",
      assessmentSources: JSON.stringify({ projectId: "p1", revisionId: null, refs: [reference] }),
    }).toString();
    vi.stubGlobal("window", { location: { search: `?${search}` } });
    const envelopes: { requestedSourceVersionRefs: unknown[] }[] = [];
    const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async (_input, init) => {
      envelopes.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ kind: "succeeded", result: {} }), {
        headers: { "content-type": "application/json" },
      });
    });
    try {
      await postQuery({
        projectId: "p1",
        branch: "warning-response.read",
        payload: { operation: "feedback-artifact-catalog" },
      });
      await postQuery({
        projectId: "p1",
        branch: "warning-response.read",
        payload: { operation: "task-catalog" },
      });
      await postQuery({
        projectId: "p2",
        branch: "warning-response.read",
        payload: { operation: "feedback-artifact-catalog" },
      });
      expect(envelopes.map((item) => item.requestedSourceVersionRefs)).toEqual([
        [{ kind: "source-version", reference }],
        [],
        [],
      ]);
    } finally {
      fetcher.mockRestore();
      vi.unstubAllGlobals();
    }
  });
  it("管理命令重试发送完全相同的冻结信封，包括 issuedAt", async () => {
    const bodies: unknown[] = [];
    const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async (_input, init) => {
      bodies.push(init?.body);
      return new Response(
        JSON.stringify({
          kind: "succeeded",
          result: { resultRef: { entityId: "account-new", versionId: "1" } },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });
    try {
      const request = prepareCreateSystemAccount({
        loginName: "new-account",
        displayName: "新账号",
        password: "Riskflow-Test-2030!",
      });
      await sendAdministrationCommand(request);
      await sendAdministrationCommand(request);
      expect(bodies).toHaveLength(2);
      expect(bodies[1]).toBe(bodies[0]);
      expect(JSON.parse(String(bodies[0])).issuedAt).toBe(request.issuedAt);
    } finally {
      fetcher.mockRestore();
    }
  });

  it("derives only safe method/path availability and intersects registered operations", () => {
    const availability = deriveOpenApiAvailability({
      openapi: "3.1.0",
      paths: {
        "/api/v1/projects/{projectId}/commands/engineering-data.register-source-delivery": {
          post: {},
        },
        "/api/v1/projects/{projectId}/commands/other": { post: {} },
        "/api/v1/projects/{projectId}/commands/{branch}": { post: {} },
        "/api/v1/projects/{projectId}/commands/unsafe?url=1": { post: {} },
        "https://outside.example/anything": { post: {} },
      },
    });
    expect(normalizeOpenApiPath("/api/v1/projects/{projectId}/commands/x")).toBe(
      "/api/v1/projects/:projectId/commands/x",
    );
    expect(normalizeOpenApiPath("https://outside.example/x")).toBeUndefined();
    expect(availability.routes).toEqual([
      {
        method: "POST",
        normalizedPath:
          "/api/v1/projects/:projectId/commands/engineering-data.register-source-delivery",
      },
      { method: "POST", normalizedPath: "/api/v1/projects/:projectId/commands/other" },
      { method: "POST", normalizedPath: "/api/v1/projects/:projectId/commands/:branch" },
    ]);
    expect(intersectOperationAvailability([command], availability)).toEqual([command]);
    expect(
      intersectOperationAvailability(
        [
          {
            ...command,
            path: "/api/v1/projects/:projectId/commands/missing",
          },
        ],
        availability,
      ),
    ).toEqual([]);
  });

  it("distinguishes an OpenAPI-absent route from an object 404", async () => {
    const document = {
      openapi: "3.1.0",
      paths: {
        "/api/v1/projects/{projectId}/queries/projection.query": { post: {} },
        "/api/v1/openapi.json": { get: {} },
      },
    };
    const fetcher: C09Fetch = async (input) =>
      String(input) === "/api/v1/openapi.json"
        ? new Response(JSON.stringify(document), { status: 200 })
        : new Response("", { status: 404 });

    await expect(
      postRaw({
        path: "/api/v1/projects/project-1/queries/projection.search",
        body: {},
        fetcher,
      }),
    ).rejects.toBeInstanceOf(C09RouteUnavailableError);
    await expect(
      postRaw({
        path: "/api/v1/projects/project-1/queries/projection.query",
        body: {},
        fetcher,
      }),
    ).rejects.toMatchObject({ error: { code: "NOT_FOUND" } });
  });

  it("uses same-origin JSON requests and never exposes a token or arbitrary URL", async () => {
    const calls: Array<{ input: RequestInfo | URL; init: RequestInit | undefined }> = [];
    const fetcher: C09Fetch = async (input, init) => {
      calls.push({ input, init });
      const path = String(input);
      if (path === "/api/v1/session/login")
        return new Response(JSON.stringify(sessionMetadata), { status: 200 });
      return new Response(JSON.stringify(resultRef), { status: 202 });
    };
    const client = createC09Client({ fetcher, operations: [command] });
    const signal = new AbortController().signal;
    await client.login(
      { loginAttemptId: "attempt-1", loginName: "operator", password: "secret" },
      signal,
    );
    const response = await client.submit(
      command,
      {
        projectId: "project-1",
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
        commandId: "command-1",
        idempotencyKey: "idempotency-1",
        issuedAt: NOW,
        payload: { value: 1 },
      },
      signal,
    );
    expect(response.kind).toBe("waiting");
    expect(calls.map((call) => String(call.input))).toEqual([
      "/api/v1/session/login",
      "/api/v1/projects/project-1/commands/engineering-data.register-source-delivery",
    ]);
    const loginBody = JSON.parse(String(calls[0]?.init?.body));
    expect(loginBody).toMatchObject({ loginAttemptId: "attempt-1", loginName: "operator" });
    expect(loginBody).not.toHaveProperty("authorization");
    expect(loginBody).not.toHaveProperty("token");
    expect(calls[0]?.init?.credentials).toBe("same-origin");
    expect(calls[0]?.init?.cache).toBe("no-store");
    expect(calls[0]?.init?.signal).toBe(signal);
    const requestHeaders = new Headers(calls[1]?.init?.headers);
    expect(requestHeaders.get("content-type")).toBe("application/json");
    expect(requestHeaders.get("authorization")).toBeNull();
    const projectBody = JSON.parse(String(calls[1]?.init?.body));
    expect(projectBody).not.toHaveProperty("projectId");
    expect(projectBody).toMatchObject({
      schemaVersion: "1",
      commandId: "command-1",
      idempotencyKey: "idempotency-1",
    });

    const beforeUnknown = calls.length;
    const unknown = createCommandOperation<{ projectId: string }, ContractReferenceV1>({
      operationId: "test.unknown",
      branch: "engineering-data.register-monitoring-batch",
      encode: (request) => request,
      decode: (response) => response as ContractReferenceV1,
    });
    await expect(client.submit(unknown, { projectId: "project-1" }, signal)).rejects.toBeInstanceOf(
      C09HttpError,
    );
    expect(calls).toHaveLength(beforeUnknown);
    await expect(
      client.submit(
        command,
        {
          projectId: "project/unsafe",
          requestedSpatialScopeRefs: [],
          requestedSourceVersionRefs: [],
          commandId: "command-1",
          idempotencyKey: "idempotency-1",
          issuedAt: NOW,
          payload: { value: 1 },
        },
        signal,
      ),
    ).rejects.toBeInstanceOf(C09HttpError);
    expect(calls).toHaveLength(beforeUnknown);
  });

  it("introspects the current session over GET without a body or client-held identity", async () => {
    const calls: Array<{ input: RequestInfo | URL; init: RequestInit | undefined }> = [];
    const client = createC09Client({
      fetcher: async (input, init) => {
        calls.push({ input, init });
        if (String(input) === "/api/v1/session")
          return new Response(JSON.stringify(sessionMetadata), { status: 200 });
        return new Response(JSON.stringify({}), { status: 401 });
      },
    });
    const signal = new AbortController().signal;
    const metadata = await client.introspectSession(signal);

    expect(metadata).toEqual(sessionMetadata);
    expect(calls).toHaveLength(1);
    const call = calls[0]!;
    expect(String(call.input)).toBe("/api/v1/session");
    expect(call.init?.method).toBe("GET");
    // 自省没有请求体：身份只来自同源安全 Cookie，客户端不持也不发任何会话凭证。
    expect(call.init?.body).toBeUndefined();
    expect(call.init?.credentials).toBe("same-origin");
    expect(call.init?.cache).toBe("no-store");
    const headers = new Headers(call.init?.headers);
    expect(headers.get("authorization")).toBeNull();
    expect(headers.get("content-type")).toBeNull();

    const anonymous = createC09Client({ fetcher: async () => new Response("", { status: 401 }) });
    await expect(anonymous.introspectSession(signal)).rejects.toBeInstanceOf(C09HttpError);
  });

  it.each([
    ["Date.parse shorthand", { expiresAt: "1" }],
    ["out-of-range calendar date", { expiresAt: "2030-02-30T00:00:00.000Z" }],
    ["unexpected token field", { sessionToken: "must-not-be-accepted" }],
  ])("rejects malformed session metadata: %s", (_case, patch) => {
    expect(() => decodeSessionMetadata({ ...sessionMetadata, ...patch })).toThrow();
  });

  it("reads the current project access presentation over GET without client-declared identity", async () => {
    const calls: Array<{ input: RequestInfo | URL; init: RequestInit | undefined }> = [];
    const client = createC09Client({
      fetcher: async (input, init) => {
        calls.push({ input, init });
        return new Response(
          JSON.stringify({
            schemaVersion: "1",
            projectId: "project-1",
            capabilities: ["projection.query", "review-todo.read"],
            authorizationPolicyRef: { entityId: "access-policy", versionId: "v2" },
          }),
          { status: 200 },
        );
      },
    });
    const signal = new AbortController().signal;
    const presentation = await client.readProjectAccessPresentation("project-1", signal);

    expect(presentation.projectId).toBe("project-1");
    expect(presentation.capabilities).toEqual(["projection.query", "review-todo.read"]);
    const call = calls[0]!;
    expect(String(call.input)).toBe("/api/v1/projects/project-1/access");
    expect(call.init?.method).toBe("GET");
    // 无请求体、无 Authorization：客户端不能借这条读面声明 actor、角色或能力。
    expect(call.init?.body).toBeUndefined();
    const headers = new Headers(call.init?.headers);
    expect(headers.get("authorization")).toBeNull();
    expect(call.init?.credentials).toBe("same-origin");
  });

  it("入口能力读面：路径不可注入、响应形状漂移与不可用都不伪造成空能力", async () => {
    const signal = new AbortController().signal;
    const client = createC09Client({
      fetcher: async () => new Response("", { status: 404 }),
    });
    // 服务端未注入该接缝时按统一未找到失败，而不是返回空集合。
    await expect(client.readProjectAccessPresentation("project-1", signal)).rejects.toBeInstanceOf(
      C09HttpError,
    );

    // 工程标识不能带路径分隔符：专用方法不是通用 URL 查询器。
    await expect(
      client.readProjectAccessPresentation("project-1/../../admin", signal),
    ).rejects.toBeInstanceOf(C09HttpError);

    const drifted = createC09Client({
      fetcher: async () =>
        new Response(
          JSON.stringify({
            schemaVersion: "1",
            projectId: "project-1",
            capabilities: ["review-todo.read"],
            authorizationPolicyRef: { entityId: "access-policy", versionId: "v2" },
            roles: ["reviewer"],
          }),
          { status: 200 },
        ),
    });
    await expect(drifted.readProjectAccessPresentation("project-1", signal)).rejects.toBeInstanceOf(
      C09HttpError,
    );
  });

  it("reduces malformed and public C09 errors to safe stable fields", async () => {
    const safe = makeSafeHttpError({
      requestId: "request-1",
      code: "TRANSIENT_FAILURE",
      retryable: true,
      occurredAt: NOW,
      references: [resultRef],
    });
    const client = createC09Client({
      fetcher: async () =>
        new Response(JSON.stringify({ ...safe, message: "database password", stack: "secret" }), {
          status: 503,
          headers: { "x-request-id": "header-request" },
        }),
      operations: [command],
    });
    let error: C09HttpError | undefined;
    try {
      await client.submit(
        command,
        {
          projectId: "project-1",
          requestedSpatialScopeRefs: [],
          requestedSourceVersionRefs: [],
          commandId: "command-1",
          idempotencyKey: "idempotency-1",
          issuedAt: NOW,
          payload: { value: 1 },
        },
        new AbortController().signal,
      );
    } catch (caught) {
      if (caught instanceof C09HttpError) error = caught;
    }
    expect(error?.error).toMatchObject({
      code: "TRANSIENT_FAILURE",
      retryable: true,
      requestId: "request-1",
    });
    expect(error?.error).not.toHaveProperty("message");
    expect(error?.error).not.toHaveProperty("stack");
    expect(error?.message).toBe("TRANSIENT_FAILURE");
  });
});

describe("C37 闭合 system operation", () => {
  it("四条系统操作固定路径，不经过工程模板", () => {
    expect([...C37_SYSTEM_OPERATION_IDS_V1]).toEqual([
      "administration.read",
      "administration.query",
      "administration.command",
      "operations.query",
    ]);
    expect(
      createC09SystemOperation({
        operationId: "administration.read",
        mode: "query",
        method: "GET",
        encode: (input) => input,
        decode: (response) => response,
      }).path,
    ).toBe("/api/v1/administration");
    expect(
      createC09SystemOperation({
        operationId: "operations.query",
        mode: "query",
        method: "POST",
        encode: (input) => input,
        decode: (response) => response,
      }).path,
    ).toBe("/api/v1/operations/queries");
  });

  it("目录外的 id 一律拒绝，不提供任意 URL 方法", () => {
    expect(isC37SystemOperationIdV1("administration.read")).toBe(true);
    expect(isC37SystemOperationIdV1("administration.delete")).toBe(false);
    expect(isC37SystemOperationIdV1("https://evil.example/steal")).toBe(false);
  });

  it("工程工作区请求只走四条固定路径，重试发送同一份冻结信封", async () => {
    const calls: { url: string; body: unknown }[] = [];
    const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      calls.push({ url: String(input), body: init?.body });
      return new Response(
        JSON.stringify({
          kind: "succeeded",
          result: {
            kind: "context",
            projectId: "project-1",
            project: null,
            spatial: null,
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });
    try {
      const context = await readEngineeringWorkspaceContext("project-1", {});
      expect(context.project).toBeNull();
      expect(calls[0]?.url).toContain("/api/v1/projects/project-1/engineering-workspace/queries");
      const body = JSON.parse(String(calls[0]?.body)) as Record<string, unknown>;
      expect(body).not.toHaveProperty("sessionToken");
      expect(body).not.toHaveProperty("authorization");
      expect(body.payload).toMatchObject({ kind: "context" });

      const prepared = prepareEngineeringWorkspaceRevision("project-1", {
        kind: "project",
        expectedVersion: "none",
        name: "一号工程",
        lifecycle: "preparing",
        applicabilityMetadata: {
          constructionMethod: "method-1",
          stratumCondition: "stratum-1",
          engineeringStage: "stage-1",
        },
        effectivePeriod: { validFrom: NOW },
      });
      await sendEngineeringWorkspaceRevision(prepared);
      await sendEngineeringWorkspaceRevision(prepared);
      expect(calls[1]?.url).toContain("/api/v1/projects/project-1/engineering-workspace/commands");
      expect(calls[1]?.body).toBe(calls[2]?.body);
    } finally {
      fetcher.mockRestore();
    }
  });

  it("系统操作一律要求会话", () => {
    expect(
      createC09SystemOperation({
        operationId: "administration.command",
        mode: "command",
        method: "POST",
        encode: (input) => input,
        decode: (response) => response,
      }).requiresSession,
    ).toBe(true);
  });
});

describe("identification run review-group read", () => {
  it("sends the exact group and decodes candidate body", async () => {
    const reviewGroupRef = {
      kind: "identification-group" as const,
      reference: { entityId: "group-1", versionId: "v3" },
    };
    const output = {
      riskSource: "source-1",
      riskFactor: "factor-1",
      riskEvent: "event-1",
      riskElementRelations: [
        { sourceElement: "source-1", relation: "triggers", targetElement: "event-1" },
      ],
      evidenceLocator: { sourceSegmentId: "segment-1" },
      modelConfidence: 0.87,
    };
    const calls: { url: string; body: string }[] = [];
    const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      calls.push({ url: String(url), body: String(init?.body) });
      return new Response(
        JSON.stringify({
          kind: "succeeded",
          result: {
            kind: "run-read",
            runRef: { kind: "workflow-run", reference: { entityId: "run-1", versionId: "v1" } },
            stage: "review",
            status: "waiting",
            stageEntries: [],
            workItemCoverage: [],
            mergeGroups: [],
            agentTaskRefs: [],
            reviewTaskRefs: [],
            resultCounts: {
              plannedWorkItemCount: 1,
              completedWorkItemCount: 1,
              failedWorkItemCount: 0,
              zeroResultCount: 0,
              acceptedCount: 0,
              pendingReviewCount: 1,
              rejectedCount: 0,
            },
            acceptedRiskRecordRefs: [],
            pendingReviewGroupRefs: [reviewGroupRef],
            rejectedGroupRefs: [],
            revisedCandidateRefs: [
              {
                kind: "identification-candidate-set",
                reference: { entityId: "candidate-set-1", versionId: "v2" },
              },
            ],
            reviewCandidates: [
              {
                candidateRef: {
                  kind: "content-artifact",
                  reference: { entityId: "candidate-artifact-1", versionId: "v1" },
                },
                candidateId: "candidate-1",
                candidateVersion: 2,
                nodeId: "node-1",
                output,
              },
            ],
            startedBy: "account-1",
            startedAt: NOW,
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });
    try {
      const run = await readIdentificationRun("project-1", {
        runId: "run-1",
        reviewGroupRef,
      });
      expect(calls[0]?.url).toContain("risk-identification.run-read");
      expect(JSON.parse(calls[0]!.body).payload).toEqual({
        runId: "run-1",
        reviewGroupRef,
      });
      expect(run.reviewCandidates?.[0]).toMatchObject({
        candidateId: "candidate-1",
        candidateVersion: 2,
        nodeId: "node-1",
        output,
      });
    } finally {
      fetcher.mockRestore();
    }
  });
});

describe("治理评分来源解码", () => {
  it("读取工程编制来源与精确条款，同时保留旧资料绑定", async () => {
    const reference = (entityId: string, versionId: string) => ({ entityId, versionId });
    const kindReference = (kind: string, entityId: string, versionId: string) => ({
      kind,
      reference: reference(entityId, versionId),
    });
    const inventoryRef = reference("inventory-1", "v2");
    const rule = (ruleId: string, evidenceLocator: Record<string, unknown>) => ({
      ruleId,
      indicatorItem: `${ruleId}-indicator`,
      applicabilityConditions: {
        constructionMethod: ["shield"],
        stratumCondition: ["soil"],
        engineeringStage: ["construction"],
      },
      scoringThresholds: [{ thresholdId: "threshold-1", score: 5, operator: "gte", value: 10 }],
      gradeIntervals: [{ grade: "level-1", lowerBound: 0, upperBound: 10 }],
      exceptionClauses: [],
      evidenceLocator,
      ruleVersion: reference(ruleId, "v3"),
      reviewStatus: "approved",
    });
    const fetcher = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          kind: "succeeded",
          result: {
            kind: "read-definition-release",
            releaseRef: kindReference("knowledge-release", "release-1", "v1"),
            definitionRef: kindReference("knowledge-definition", "definition-1", "v1"),
            definitionType: "structured-scoring-rule",
            revisionRef: kindReference("knowledge-revision", "revision-1", "v1"),
            effectiveFrom: NOW,
            evidenceReferences: [],
            body: {
              definitionType: "structured-scoring-rule",
              members: [
                {
                  indicatorName: "围岩变形",
                  rule: rule("compiled-rule", {
                    kind: "project-rule-clause",
                    clauseInventoryRef: inventoryRef,
                    clauseId: "clause-1",
                  }),
                  binding: {
                    kind: "project-rule-compilation",
                    sessionRef: kindReference("rule-compilation-session", "session-1", "v1"),
                    draftRef: kindReference("project-rule-draft", "draft-1", "v1"),
                    clauseInventoryRef: inventoryRef,
                    clauseInventoryArtifactRef: kindReference(
                      "content-artifact",
                      "inventory-artifact-1",
                      "v1",
                    ),
                    inputManifestRef: kindReference("content-artifact", "input-1", "v1"),
                    sourceIds: ["material-1", "confirmed-text-1"],
                    evidenceReferences: [
                      {
                        kind: "project-rule-clause",
                        clauseInventoryRef: inventoryRef,
                        clauseId: "clause-1",
                      },
                      {
                        kind: "file",
                        originalRef: kindReference("material-original", "material-1", "v1"),
                        parseResultRef: kindReference("material-parse-result", "parse-1", "v1"),
                        locator: {
                          sourceSegmentId: "segment-7",
                          location: { kind: "document", headingPath: ["第 3 章"] },
                        },
                      },
                    ],
                    agentTaskRef: {
                      ...kindReference("agent-task", "agent-task-1", "v1"),
                      taskType: "project-rule-compilation",
                      triggerMode: "embedded",
                      modelDeploymentRef: reference("model-1", "v1"),
                      promptTemplateRef: reference("prompt-1", "v1"),
                      toolPolicyRef: reference("tools-1", "v1"),
                      budgetPolicyRef: reference("budget-1", "v1"),
                      incrementSchemaRef: reference("increment-1", "v1"),
                      validationPolicyRef: reference("validation-1", "v1"),
                    },
                    validationArtifactRef: kindReference(
                      "content-artifact",
                      "validation-artifact-1",
                      "v1",
                    ),
                  },
                },
                {
                  rule: rule("legacy-rule", { sourceSegmentId: "legacy-segment" }),
                  binding: {
                    sourceVersionRef: kindReference("source-version", "legacy-source", "v1"),
                    evidenceReferences: [
                      {
                        locator: { sourceSegmentId: "legacy-segment" },
                        sourceVersion: reference("legacy-source", "v1"),
                      },
                    ],
                  },
                },
              ],
            },
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    try {
      const release = await readKnowledgeRelease("project-1", {
        kind: "knowledge-release",
        reference: reference("release-1", "v1"),
      });
      expect(release.body.definitionType).toBe("structured-scoring-rule");
      if (release.body.definitionType !== "structured-scoring-rule") return;
      const [compiled, legacy] = release.body.members;
      expect(compiled?.rule.evidenceLocator).toEqual({
        kind: "project-rule-clause",
        clauseInventoryRef: inventoryRef,
        clauseId: "clause-1",
      });
      expect(compiled?.binding).toMatchObject({
        kind: "project-rule-compilation",
        sourceIds: ["material-1", "confirmed-text-1"],
        evidenceReferences: [
          { kind: "project-rule-clause", clauseId: "clause-1" },
          { kind: "file", locator: { sourceSegmentId: "segment-7" } },
        ],
      });
      expect(compiled?.binding).not.toHaveProperty("sourceVersionRef");
      expect(legacy?.rule.evidenceLocator).toEqual({ sourceSegmentId: "legacy-segment" });
      expect(legacy?.binding).toEqual({
        sourceVersionRef: { entityId: "legacy-source", versionId: "v1" },
        evidenceReferences: [
          {
            sourceSegmentId: "legacy-segment",
            sourceVersionRef: { entityId: "legacy-source", versionId: "v1" },
          },
        ],
      });
    } finally {
      fetcher.mockRestore();
    }
  });
});

const scoringEvidenceReference = {
  locator: { sourceSegmentId: "S1" },
  sourceVersion: { entityId: "source-1", versionId: "v1" },
} as const;

const scoringContextFixture: ScoringContextView = {
  indicators: [
    {
      indicatorId: "IND-1",
      name: "围岩变形",
      valueKind: "numeric",
      canonicalUnit: "mm",
      rubric: {
        instruction: "按监测变形量判断",
        allowNumericEstimation: true,
        requireReview: true,
        evidenceRequirements: ["监测数值", "量测单位"],
        levels: [
          { levelId: "L1", description: "轻微", minScore: 20, maxScore: 40 },
          { levelId: "L2", description: "明显", minScore: 40, maxScore: 60 },
        ],
      },
    },
    {
      indicatorId: "IND-2",
      name: "支护完好性",
      valueKind: "ordinal",
      rubric: {
        instruction: "按现场检查记录判断",
        allowNumericEstimation: false,
        requireReview: false,
        evidenceRequirements: ["现场检查记录"],
        levels: [{ levelId: "L1", description: "完好", minScore: 80, maxScore: 100 }],
      },
    },
    {
      indicatorId: "IND-3",
      name: "超前支护",
      valueKind: "ordinal",
      rubric: {
        instruction: "按超前支护记录判断",
        allowNumericEstimation: false,
        requireReview: false,
        evidenceRequirements: ["超前支护记录"],
        levels: [{ levelId: "L1", description: "到位", minScore: 80, maxScore: 100 }],
      },
    },
  ],
  evidence: [
    {
      evidenceId: "E1",
      evidenceReference: scoringEvidenceReference,
      text: "监测变形量 12mm",
    },
    {
      evidenceId: "E2",
      evidenceReference: {
        locator: { sourceSegmentId: "S2" },
        sourceVersion: { entityId: "source-1", versionId: "v1" },
      },
      text: "现场检查记录缺失",
    },
  ],
};

const scoringCandidateFixture: ScoringCandidateView = {
  items: [
    {
      indicatorId: "IND-1",
      status: "scored",
      levelId: "L2",
      baseScore: 50,
      judgedValue: 12,
      unit: "mm",
      evidenceReferences: [scoringEvidenceReference],
      reason: "监测值落在明显变形区间",
      issues: [],
      evidenceRequirementsCovered: [0],
    },
    {
      indicatorId: "IND-2",
      status: "scored",
      levelId: "L1",
      baseScore: 90,
      evidenceReferences: [
        {
          locator: { sourceSegmentId: "S2" },
          sourceVersion: { entityId: "source-1", versionId: "v1" },
        },
      ],
      reason: "现场检查记录显示支护完好",
      issues: [],
      evidenceRequirementsCovered: [0],
    },
    {
      indicatorId: "IND-3",
      status: "insufficient-evidence",
      evidenceReferences: [],
      reason: "缺少超前支护记录",
      issues: ["insufficient-evidence"],
      evidenceRequirementsCovered: [],
    },
  ],
};

const scoringDraftOf = (patch: Partial<ScoringItemDraft>): ScoringItemDraft => ({
  levelId: "L2",
  baseScore: "50",
  judgedValue: "12",
  reason: "监测值落在明显变形区间",
  evidenceIds: ["E1"],
  coveredRequirements: [],
  ...patch,
});

describe("评分复核窄读与修订命令", () => {
  it("评分读只发 scoring-read 操作并按评分工件解码", async () => {
    const calls: { url: string; body: string }[] = [];
    const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      calls.push({ url: String(url), body: String(init?.body) });
      return new Response(
        JSON.stringify({
          kind: "succeeded",
          result: {
            kind: "scoring-read",
            contextRef: {
              kind: "content-artifact",
              reference: { entityId: "context-1", versionId: "v1" },
            },
            candidateRef: {
              kind: "content-artifact",
              reference: { entityId: "candidate-1", versionId: "v1" },
            },
            context: {
              indicators: scoringContextFixture.indicators.map((indicator) => ({
                indicatorId: indicator.indicatorId,
                name: indicator.name,
                valueKind: indicator.valueKind,
                ...(indicator.canonicalUnit === undefined
                  ? {}
                  : { canonicalUnit: indicator.canonicalUnit }),
                rule: { judgmentRubric: indicator.rubric },
              })),
              evidence: scoringContextFixture.evidence,
            },
            candidate: { items: scoringCandidateFixture.items },
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });
    try {
      const review = await readAssessmentScoringReview("project-1", {
        contextRef: { entityId: "context-1", versionId: "v1" },
        candidateRef: { entityId: "candidate-1", versionId: "v1" },
      });
      expect(calls[0]?.url).toContain("/queries/risk-assessment.read");
      expect(JSON.parse(calls[0]!.body).payload).toEqual({
        operation: "scoring-read",
        contextRef: {
          kind: "content-artifact",
          reference: { entityId: "context-1", versionId: "v1" },
        },
        candidateRef: {
          kind: "content-artifact",
          reference: { entityId: "candidate-1", versionId: "v1" },
        },
      });
      expect(review.context.indicators[0]?.rubric.levels[1]?.levelId).toBe("L2");
      expect(review.candidate.items[0]?.evidenceReferences[0]?.locator.sourceSegmentId).toBe("S1");
    } finally {
      fetcher.mockRestore();
    }
  });

  it("修订命令走评分所有者分支，载荷不带 kind 包装且每次编辑取新身份", () => {
    const input = {
      projectId: "project-1",
      contextRef: { entityId: "context-1", versionId: "v1" },
      candidateRef: { entityId: "candidate-1", versionId: "v1" },
      items: [
        {
          indicatorId: "IND-1",
          levelId: "L2",
          baseScore: 50,
          reason: "改判依据",
          evidenceReferences: [scoringEvidenceReference],
          evidenceRequirementsCovered: [0],
        },
      ],
    };
    const first = prepareScoringRevision(input);
    const second = prepareScoringRevision(input);
    expect(first.branch).toBe("risk-assessment.revise-scoring");
    expect(first.envelope.payload).not.toHaveProperty("kind");
    expect(first.envelope.payload.contextRef).toEqual({
      kind: "content-artifact",
      reference: { entityId: "context-1", versionId: "v1" },
    });
    expect(first.envelope.idempotencyKey).toBe(first.envelope.commandId);
    expect(first.envelope.commandId).not.toBe(second.envelope.commandId);
  });

  it("修订成功取回新候选引用，服务端失败按其错误码收口", async () => {
    const prepared = prepareScoringRevision({
      projectId: "project-1",
      contextRef: { entityId: "context-1", versionId: "v1" },
      candidateRef: { entityId: "candidate-1", versionId: "v1" },
      items: [
        {
          indicatorId: "IND-1",
          levelId: "L2",
          baseScore: 50,
          reason: "改判依据",
          evidenceReferences: [scoringEvidenceReference],
          evidenceRequirementsCovered: [0],
        },
      ],
    });
    const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      expect(String(url)).toContain("/commands/risk-assessment.revise-scoring");
      expect(JSON.parse(String(init?.body)).payload).not.toHaveProperty("kind");
      return new Response(
        JSON.stringify({
          kind: "succeeded",
          result: {
            kind: "revised",
            candidateRef: {
              kind: "content-artifact",
              reference: { entityId: "candidate-2", versionId: "v2" },
            },
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });
    try {
      await expect(sendScoringRevision(prepared)).resolves.toEqual({
        candidateRef: { entityId: "candidate-2", versionId: "v2" },
      });
    } finally {
      fetcher.mockRestore();
    }

    const failing = vi.spyOn(globalThis, "fetch").mockImplementation(
      async () =>
        new Response(JSON.stringify({ kind: "failed", error: { code: "BUSINESS_BLOCKED" } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    );
    try {
      await expect(sendScoringRevision(prepared)).rejects.toBeInstanceOf(C09HttpError);
    } finally {
      failing.mockRestore();
    }
  });

  it("改判载荷只提交实际改判项，缺证据与未确认覆盖都不放行", () => {
    const unchanged = buildScoringRevision({
      context: scoringContextFixture,
      candidate: scoringCandidateFixture,
      drafts: { "IND-1": scoringDraftOf({}) },
    });
    expect(unchanged.ok).toBe(false);
    expect(unchanged.items).toHaveLength(0);

    const revised = buildScoringRevision({
      context: scoringContextFixture,
      candidate: scoringCandidateFixture,
      drafts: {
        "IND-1": scoringDraftOf({ baseScore: "45", coveredRequirements: [0] }),
        "IND-2": scoringDraftOf({
          levelId: "L1",
          baseScore: "90",
          judgedValue: "",
          evidenceIds: ["E2"],
          reason: "现场检查记录显示支护完好",
          coveredRequirements: [0],
        }),
        "IND-3": scoringDraftOf({
          levelId: "",
          baseScore: "",
          judgedValue: "",
          reason: "",
          evidenceIds: [],
        }),
      },
    });
    expect(revised.ok).toBe(true);
    expect(revised.items).toHaveLength(1);
    expect(revised.items[0]).toMatchObject({
      indicatorId: "IND-1",
      levelId: "L2",
      baseScore: 45,
      reason: "监测值落在明显变形区间",
      evidenceRequirementsCovered: [0],
    });
    expect(revised.items[0]?.evidenceReferences).toEqual([scoringEvidenceReference]);

    const recoverable = buildScoringRevision({
      context: scoringContextFixture,
      candidate: scoringCandidateFixture,
      drafts: {
        "IND-3": scoringDraftOf({
          levelId: "L1",
          baseScore: "85",
          judgedValue: "",
          reason: "复核原资料并补充本项工程依据",
          evidenceIds: ["E2"],
          coveredRequirements: [0],
        }),
      },
    });
    expect(recoverable.ok).toBe(true);
    expect(recoverable.items[0]).toMatchObject({
      indicatorId: "IND-3",
      levelId: "L1",
      baseScore: 85,
    });

    const withoutEvidence = buildScoringRevision({
      context: scoringContextFixture,
      candidate: scoringCandidateFixture,
      drafts: {
        "IND-1": scoringDraftOf({
          baseScore: "45",
          evidenceIds: [],
          coveredRequirements: [0],
        }),
      },
    });
    expect(withoutEvidence.ok).toBe(false);
    expect(withoutEvidence.issues[0]?.message).toContain("不能凭经验给分");

    const withoutCoverage = buildScoringRevision({
      context: scoringContextFixture,
      candidate: scoringCandidateFixture,
      drafts: { "IND-1": scoringDraftOf({ baseScore: "45" }) },
    });
    expect(withoutCoverage.ok).toBe(false);
    expect(withoutCoverage.issues[0]?.message).toContain("证据要求");

    const outOfRange = buildScoringRevision({
      context: scoringContextFixture,
      candidate: scoringCandidateFixture,
      drafts: {
        "IND-1": scoringDraftOf({
          baseScore: "90",
          coveredRequirements: [0],
        }),
      },
    });
    expect(outOfRange.ok).toBe(false);
    expect(outOfRange.issues[0]?.message).toContain("之间");

    const withEstimate = buildScoringRevision({
      context: scoringContextFixture,
      candidate: scoringCandidateFixture,
      drafts: {
        "IND-1": scoringDraftOf({
          baseScore: "45",
          judgedValue: "13",
          coveredRequirements: [0],
        }),
      },
    });
    expect(withEstimate.ok).toBe(true);
    expect(withEstimate.items[0]?.judgedValue).toBe(13);
    expect(withEstimate.items[0]?.unit).toBe("mm");

    const forbiddenEstimate = buildScoringRevision({
      context: scoringContextFixture,
      candidate: scoringCandidateFixture,
      drafts: {
        "IND-2": scoringDraftOf({
          levelId: "L1",
          baseScore: "85",
          judgedValue: "88",
          evidenceIds: ["E2"],
          coveredRequirements: [0],
        }),
      },
    });
    expect(forbiddenEstimate.ok).toBe(false);
    expect(forbiddenEstimate.issues[0]?.message).toContain("不允许数值估计");
  });
});
