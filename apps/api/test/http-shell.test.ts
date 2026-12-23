import { AsyncLocalStorage } from "node:async_hooks";
import { invokeAssistant } from "../src/assistant-tools.js";
import { makeArtifactError } from "@riskflow/core/artifacts";
import { MaterialError } from "@riskflow/core/materials";
import { PersistenceErrorV1Schema } from "@riskflow/core/persistence";

import { describe, expect, it } from "vitest";

import {
  HTTP_COOKIE_NAME_V1,
  HTTP_ROUTE_CATALOG_V1,
  activeHttpSystemRouteCatalog,
  buildApi,
  decodeWorkflowRunIdV1,
  encodeWorkflowRunIdV1,
  mapModuleResult,
  type ApiPortsV1,
  type HttpAccessLogEntryV1,
} from "../src/index.js";
import {
  UNIT_SCOPED_COMMAND_BRANCHES_V1,
  isUnitScopedCommandBranchV1,
  requiredActionsForBranchV1,
} from "@riskflow/contracts/ports";
import type {
  ApplicableRuleSetAssemblyPortV1,
  EngineeringDataPortV1,
  HumanDecisionFeedbackCommandV1,
  HumanDecisionFeedbackPortV1,
  WarningResponsePortV1,
  WarningResponseRecordSuccessV1,
} from "@riskflow/contracts/ports";
import { AccessErrorV1Schema, AccessServiceError } from "@riskflow/core/access";
import type { LocalIdentityAccessV1 } from "@riskflow/core/access";
import { HttpErrorV1Schema } from "../src/http.js";
import {
  SYSTEM_OPERATIONS_COMPONENT_IDS_V1,
  SYSTEM_OPERATIONS_ITEM_MAX_V1,
  collectSystemOperationsHealth,
} from "../src/operations.js";

const NOW = "2026-01-01T00:00:00.000Z";

describe("正式资料与监测交付HTTP", () => {
  const headers = { origin: "https://ui.example", cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token` };
  const identity = {
    schemaVersion: "1" as const,
    commandId: "material-command",
    idempotencyKey: "material-key",
    issuedAt: NOW,
  };

  it("公共上传和编制端点以Cookie/路径固定身份并严格解码查询", async () => {
    const received: unknown[] = [];
    const app = buildApi({
      access: accessStub(),
      publicOrigin: ORIGIN,
      ports: {
        materialImports: {
          async execute(input) {
            received.push(input);
            return { kind: "batches" as const, items: [] };
          },
          async read(input) {
            received.push(input);
            return { kind: "batches" as const, items: [] };
          },
        },
        ruleCompilation: {
          async execute(input) {
            received.push(input);
            return {
              kind: "commit" as const,
              receipt: {
                resultRef: {
                  kind: "rule-compilation-session" as const,
                  reference: { entityId: "s", versionId: "1" },
                },
                auditEntryId: "a",
                eventRefs: [],
                replayed: false,
              },
            };
          },
          async read(input) {
            received.push(input);
            return { kind: "sessions" as const, items: [] };
          },
        },
      },
    });
    try {
      const url = "/api/v1/material-library/source-imports";
      const payload = {
        ...identity,
        payload: {
          kind: "create-batch",
          batchId: "b",
          files: [{ itemId: "f", fileName: "f.csv", mediaType: "text/csv", byteLength: 3 }],
        },
      };
      expect((await app.inject({ method: "POST", url, headers, payload })).statusCode).toBe(200);
      expect(received[0]).toMatchObject({
        sessionToken: "opaque-token",
        command: { payload: { files: [{ category: "reference" }] } },
      });
      expect(
        (
          await app.inject({
            method: "POST",
            url,
            headers,
            payload: { ...payload, projectId: "forged" },
          })
        ).statusCode,
      ).toBe(400);
      const rules = "/api/v1/projects/project-A/rule-compilation";
      expect(
        (
          await app.inject({
            method: "GET",
            url: `${rules}?query=${encodeURIComponent(JSON.stringify({ kind: "list", limit: 2 }))}`,
            headers,
          })
        ).statusCode,
      ).toBe(200);
      expect(received.at(-1)).toMatchObject({
        projectId: "project-A",
        sessionToken: "opaque-token",
        query: { kind: "list", limit: 2 },
      });
      for (const query of [
        "not-json",
        JSON.stringify({ kind: "list", limit: 51 }),
        JSON.stringify({ kind: "read-draft", sessionId: "s" }),
      ])
        expect(
          (
            await app.inject({
              method: "GET",
              url: `${rules}?query=${encodeURIComponent(query)}`,
              headers,
            })
          ).statusCode,
        ).toBe(400);
      expect(
        (await app.inject({ method: "GET", url: `${url}?kind=list&limit=1`, headers })).statusCode,
      ).toBe(200);
      expect((await app.inject({ method: "GET", url: `${url}?kind=list` })).statusCode).toBe(401);
      const paths = (await app.inject({ method: "GET", url: "/api/v1/openapi.json" })).json().paths;
      expect(paths["/api/v1/material-library/source-imports"].post.requestBody).toBeDefined();
      expect(
        paths["/api/v1/projects/{projectId}/rule-compilation"].get.parameters.find(
          (p: { name: string }) => p.name === "query",
        ).content["application/json"].schema,
      ).toBeDefined();
    } finally {
      await app.close();
    }
  });

  it("采用GET按当前会话与路径读取，分页和历史载荷严格解码", async () => {
    const received: unknown[] = [];
    const app = buildApi({
      access: accessStub(),
      publicOrigin: ORIGIN,
      ports: {
        materialAdoptionRead: {
          async read(input) {
            received.push(input);
            return { kind: "adoptions" as const, items: [] };
          },
        },
      },
    });
    try {
      const url = "/api/v1/projects/project-A/material-adoptions";
      expect(
        (await app.inject({ method: "GET", url: `${url}?kind=list&limit=2`, headers })).statusCode,
      ).toBe(200);
      expect(received).toMatchObject([
        { projectId: "project-A", sessionToken: "opaque-token", query: { kind: "list", limit: 2 } },
      ]);
      for (const query of [
        "kind=list&limit=51",
        "kind=adoption&adoptionId=a&revision=0",
        "kind=list&actorId=forged",
      ])
        expect(
          (await app.inject({ method: "GET", url: `${url}?${query}`, headers })).statusCode,
        ).toBe(400);
      expect((await app.inject({ method: "GET", url: `${url}?kind=list` })).statusCode).toBe(401);
      const paths = (await app.inject({ method: "GET", url: "/api/v1/openapi.json" })).json().paths;
      expect(
        paths["/api/v1/projects/{projectId}/material-adoptions"].get.parameters.some(
          (p: { name: string }) => p.name === "kind",
        ),
      ).toBe(true);
    } finally {
      await app.close();
    }
  });

  it("公共精确解析GET保留原件/解析身份并拒绝扩张参数", async () => {
    const received: unknown[] = [];
    const app = buildApi({
      access: accessStub(),
      publicOrigin: ORIGIN,
      ports: {
        materialDocuments: {
          async read(input) {
            received.push(input);
            return { kind: "parses" as const, items: [] };
          },
          async openOriginal() {
            throw new MaterialError("AUTHORIZATION_DENIED");
          },
        },
      },
    });
    try {
      const url = "/api/v1/material-library/materials/public-item/originals/v1";
      expect(
        (await app.inject({ method: "GET", url: `${url}?kind=parses&limit=1`, headers }))
          .statusCode,
      ).toBe(200);
      expect(received).toMatchObject([
        {
          originalRef: {
            kind: "material-original",
            reference: { entityId: "public-item", versionId: "v1" },
          },
          sessionToken: "opaque-token",
          query: { kind: "parses", limit: 1 },
        },
      ]);
      for (const query of [
        "kind=content",
        "kind=parses&limit=51",
        "kind=metadata&projectId=foreign",
        "kind=original&path=/etc/passwd",
      ])
        expect(
          (await app.inject({ method: "GET", url: `${url}?${query}`, headers })).statusCode,
        ).toBe(400);
      expect(
        (await app.inject({ method: "GET", url: `${url}?kind=original`, headers })).statusCode,
      ).toBe(404);
      const paths = (await app.inject({ method: "GET", url: "/api/v1/openapi.json" })).json().paths;
      const route = paths["/api/v1/material-library/materials/{id}/originals/{versionId}"].get;
      expect(route.responses[200].content["application/octet-stream"]).toBeDefined();
    } finally {
      await app.close();
    }
  });

  it("工程资料维护由路径和会话确定工程与操作者，拒绝越权及自报身份", async () => {
    const receipt = {
      resultRef: { kind: "material-item", reference: { entityId: "source", versionId: "2" } },
      auditEntryId: "audit",
      eventRefs: [],
      replayed: false,
    };
    const app = buildApi({
      access: accessStub(),
      publicOrigin: ORIGIN,
      ports: {
        projectMaterialMaintenance: {
          async execute({ sessionToken, projectId }) {
            if (sessionToken !== "opaque-token" || projectId !== "managed")
              throw new MaterialError("AUTHORIZATION_DENIED");
            return receipt;
          },
        },
      },
    });
    const payload = {
      ...identity,
      action: {
        kind: "revise-placement",
        materialId: "source",
        expectedRevision: 1,
        spatialScopeRefs: [scope],
        status: "removed",
        reason: "重复登记",
      },
    };
    const request = (projectId: string, body = payload) =>
      app.inject({
        method: "POST",
        url: `/api/v1/projects/${projectId}/material-maintenance`,
        headers,
        payload: body,
      });
    try {
      expect((await request("managed")).json()).toEqual(receipt);
      expect((await request("other")).statusCode).toBe(404);
      const forged = { ...payload, projectId: "managed" };
      expect((await request("other", forged)).statusCode).toBe(400);
    } finally {
      await app.close();
    }
  });

  it("公共资料命令使用当前会话，公开共享载荷保留精确来源与正文", async () => {
    const received: unknown[] = [];
    const receipt = {
      resultRef: {
        kind: "material-item" as const,
        reference: { entityId: "summary", versionId: "1" },
      },
      auditEntryId: "audit",
      eventRefs: [],
      replayed: false,
    };
    const app = buildApi({
      access: accessStub(),
      publicOrigin: ORIGIN,
      ports: {
        materialCommands: {
          async execute(input) {
            received.push(input);
            return receipt;
          },
        },
      },
    });
    const command = {
      ...identity,
      action: {
        kind: "share-derived",
        sourceProjectId: "origin-project",
        sharedText: "已脱敏的案例摘要",
        artifactRef: {
          kind: "content-artifact",
          reference: { entityId: "source", versionId: "1" },
        },
        evidence: [
          {
            kind: "manual",
            deliveryRef: {
              kind: "monitoring-delivery",
              reference: { entityId: "delivery", versionId: "1" },
            },
            recordKey: "row",
          },
        ],
        name: "案例摘要",
        visibility: { kind: "library-shared" },
      },
    };
    const url = "/api/v1/material-library/commands";
    try {
      const response = await app.inject({ method: "POST", url, headers, payload: command });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual(receipt);
      expect(received).toEqual([{ sessionToken: "opaque-token", command }]);
      expect(
        (
          await app.inject({
            method: "POST",
            url,
            headers,
            payload: { ...command, actorId: "forged" },
          })
        ).statusCode,
      ).toBe(400);
      const paths = (await app.inject({ method: "GET", url: "/api/v1/openapi.json" })).json().paths;
      expect(paths[url].post.operationId).toBe("material-library.execute");
    } finally {
      await app.close();
    }
  });

  it("公共目录不需要工程，由路由固定系统归属并保留有界查询和技术失败", async () => {
    const received: unknown[] = [];
    const app = buildApi({
      access: accessStub(),
      publicOrigin: ORIGIN,
      ports: {
        materialCatalog: {
          async read(request) {
            received.push(request);
            if (request.query.search === "denied") throw new MaterialError("AUTHORIZATION_DENIED");
            if (request.query.search === "broken") throw new Error("storage offline");
            return { items: [], nextCursor: "next-page" };
          },
        },
      },
    });
    const url = "/api/v1/material-library/materials";
    try {
      expect((await app.inject({ method: "GET", url })).statusCode).toBe(401);
      const page = await app.inject({
        method: "GET",
        url: `${url}?category=standard&limit=25&cursor=current`,
        headers,
      });
      expect(page.statusCode).toBe(200);
      expect(page.json()).toEqual({ items: [], nextCursor: "next-page" });
      expect(received).toMatchObject([
        {
          principal: { sessionToken: "opaque-token" },
          ownerScope: { kind: "system" },
          query: { category: "standard", limit: 25, cursor: "current" },
        },
      ]);
      for (const query of [
        "limit=51",
        "limit=1.5",
        "projectId=client-project",
        "actorId=client-actor",
      ])
        expect(
          (await app.inject({ method: "GET", url: `${url}?${query}`, headers })).statusCode,
        ).toBe(400);
      expect(received).toHaveLength(1);
      expect(
        (await app.inject({ method: "GET", url: `${url}?search=denied`, headers })).statusCode,
      ).toBe(404);
      expect(
        (await app.inject({ method: "GET", url: `${url}?search=broken`, headers })).statusCode,
      ).toBe(500);
      const schema = (await app.inject({ method: "GET", url: "/api/v1/openapi.json" })).json();
      expect(schema.paths[url].get.parameters).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            name: "limit",
            in: "query",
            schema: expect.objectContaining({ maximum: 50 }),
          }),
        ]),
      );
    } finally {
      await app.close();
    }
  });

  it("采用命令使用当前会话及路由工程，保留精确回执与陈旧冲突", async () => {
    const received: unknown[] = [];
    const receipt = {
      resultRef: { kind: "material-adoption", reference: { entityId: "adoption", versionId: "2" } },
      auditEntryId: "audit",
      eventRefs: [],
      replayed: false,
    };
    const app = buildApi({
      access: accessStub(),
      publicOrigin: ORIGIN,
      ports: {
        materialAdoptions: {
          async execute(request) {
            received.push(request);
            if (request.command.action.expectedRevision === 9)
              throw new MaterialError("STALE_VERSION");
            return receipt;
          },
        },
      },
    });
    const url = "/api/v1/projects/project/material-adoptions";
    const payload = {
      ...identity,
      action: {
        kind: "adopt",
        adoptionId: "adoption",
        expectedRevision: 1,
        publicationRef: {
          kind: "knowledge-release",
          reference: { entityId: "publication", versionId: "1" },
        },
        spatialScopeRefs: [scope],
        validFrom: NOW,
      },
    };
    try {
      expect((await app.inject({ method: "POST", url, headers, payload })).json()).toEqual(receipt);
      expect(received).toMatchObject([
        { projectId: "project", sessionToken: "opaque-token", command: payload },
      ]);
      expect(
        (
          await app.inject({
            method: "POST",
            url,
            headers,
            payload: { ...payload, actorId: "forged" },
          })
        ).statusCode,
      ).toBe(400);
      expect(received).toHaveLength(1);
      expect(
        (
          await app.inject({
            method: "POST",
            url,
            headers,
            payload: { ...payload, action: { ...payload.action, expectedRevision: 9 } },
          })
        ).statusCode,
      ).toBe(409);
    } finally {
      await app.close();
    }
  });

  it("手工和接口交付由当前主体受理，精确读取并保留逐序列结果", async () => {
    const branches: string[] = [];
    const received: unknown[] = [];
    const series = {
      kind: "monitoring-series" as const,
      reference: { entityId: "series", versionId: "1" },
    };
    const receipt = {
      deliveryRef: {
        kind: "monitoring-delivery" as const,
        reference: { entityId: "delivery", versionId: "1" },
      },
      sourceRef: { kind: "manual" as const, recordedBy: "actor", recordedAt: NOW },
      recordedBy: "actor",
      recordedAt: NOW,
      sequences: [
        {
          monitoringSeriesRef: series,
          status: "failed" as const,
          monitoringBatchRefs: [],
          errorCode: "BUSINESS_BLOCKED",
        },
      ],
    };
    const payload = {
      ...identity,
      delivery: {
        contractVersion: "1",
        deliveryId: "delivery",
        sourceRef: { kind: "manual" },
        observations: [
          {
            recordKey: "row",
            monitoringSeriesRef: series,
            observedAt: NOW,
            value: 2,
            unit: "mm",
            quality: { availableAt: NOW },
            evidenceReferences: [
              { kind: "manual", deliveryRef: receipt.deliveryRef, recordKey: "row" },
            ],
          },
        ],
      },
    };
    const app = buildApi({
      access: accessStub((branch) => branches.push(branch)),
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
      ports: {
        monitoringDeliveries: {
          async registerDelivery(request) {
            received.push(request);
            if (request.delivery.observations[0]!.value === 3)
              throw PersistenceErrorV1Schema.parse({
                code: "IDEMPOTENCY_CONFLICT",
                retryable: false,
                stage: request.commandId,
                occurredAt: NOW,
                contextRefs: [],
                diagnosticRef: {
                  kind: "diagnostic-artifact",
                  reference: { entityId: "conflict", versionId: "1" },
                },
              });
            return { ...receipt, sourceRef: request.delivery.sourceRef };
          },
          async readDelivery(request) {
            received.push(request);
            return receipt;
          },
        },
      },
    });
    const url = "/api/v1/projects/project/monitoring-deliveries";
    try {
      const manual = await app.inject({ method: "POST", url, headers, payload });
      expect(manual.statusCode).toBe(200);
      expect(manual.json()).toEqual(receipt);
      expect(received[0]).toMatchObject({
        projectId: "project",
        actorId: "actor",
        authorization: { grantedActions: ["register-source-and-monitoring"] },
        delivery: { sourceRef: receipt.sourceRef },
      });
      const sourceRef = {
        kind: "interface",
        sourceRef: { entityId: "source", versionId: "2" },
        originalDeliveryKey: "upstream-key",
      };
      expect(
        (
          await app.inject({
            method: "POST",
            url,
            headers,
            payload: { ...payload, delivery: { ...payload.delivery, sourceRef } },
          })
        ).json().sourceRef,
      ).toEqual(sourceRef);
      for (const delivery of [
        {
          ...payload.delivery,
          sourceRef: { ...payload.delivery.sourceRef, recordedBy: "forged", recordedAt: NOW },
        },
        {
          ...payload.delivery,
          observations: [payload.delivery.observations[0], payload.delivery.observations[0]],
        },
        {
          ...payload.delivery,
          sourceRef: {
            kind: "file",
            preparedWorkspaceRef: {
              kind: "source-ingestion-workspace",
              reference: { entityId: "workspace", versionId: "1" },
            },
            reviewRef: { entityId: "review", versionId: "1" },
          },
        },
      ])
        expect(
          (await app.inject({ method: "POST", url, headers, payload: { ...payload, delivery } }))
            .statusCode,
        ).toBe(400);
      expect(received).toHaveLength(2);
      expect(
        (
          await app.inject({
            method: "POST",
            url,
            headers,
            payload: {
              ...payload,
              delivery: {
                ...payload.delivery,
                observations: [{ ...payload.delivery.observations[0], value: 3 }],
              },
            },
          })
        ).statusCode,
      ).toBe(409);
      expect((await app.inject({ method: "GET", url: `${url}/delivery`, headers })).json()).toEqual(
        receipt,
      );
      expect(received.at(-1)).toMatchObject({
        deliveryId: "delivery",
        projectId: "project",
        actorId: "actor",
        authorization: { grantedActions: ["read-project-business-facts"] },
      });
      expect(branches).toContain("engineering-data.monitoring-snapshot-query");
      expect(
        (await app.inject({ method: "GET", url: `${url}/delivery?actorId=forged`, headers }))
          .statusCode,
      ).toBe(400);
      const paths = (await app.inject({ method: "GET", url: "/api/v1/openapi.json" })).json().paths;
      expect(paths["/api/v1/projects/{projectId}/monitoring-deliveries"].post.operationId).toBe(
        "monitoring-deliveries.submit",
      );
      expect(
        paths["/api/v1/projects/{projectId}/monitoring-deliveries/{deliveryId}"].get,
      ).toBeDefined();
    } finally {
      await app.close();
    }
  });
});

describe("运行事实HTTP接线", () => {
  it.each([
    { kind: "answer-question", answer: "有现场记录", resultKind: "question-answered" },
    { kind: "record-site-note", text: "位于端头井北侧", resultKind: "site-note-recorded" },
    { kind: "not-clear", resultKind: "declared-not-clear" },
  ] as const)("识别待答 $kind 沿原任务、版本与单元提交", async ({ resultKind, ...reply }) => {
    const { taskFixture } =
      await import("../../../packages/core/test/project-rules-runtime-facts.fixture.js");
    const { agentTaskRef, frozenInputRef } = taskFixture("http-supplement").envelope;
    const payload = {
      ...reply,
      agentTaskRef,
      partialResultRef: frozenInputRef,
      expectedTaskVersion: 3,
    };
    const app = buildApi({
      access: accessStub(() => {}),
      publicOrigin: ORIGIN,
      ports: {
        identificationSupplement: {
          async supplement(command) {
            expect(command).toMatchObject({
              actorId: "actor",
              projectId: "project",
              unit,
              payload,
            });
            return { kind: "succeeded", result: { kind: resultKind, agentTaskRef } };
          },
        },
      },
    });
    try {
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/projects/project/commands/risk-identification.supplement",
        headers: { ...jsonHeaders, cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token` },
        payload: humanDecisionBody("supplement", payload),
      });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({
        kind: "succeeded",
        result: { kind: resultKind, agentTaskRef },
      });
    } finally {
      await app.close();
    }
  });

  it("复核续办沿原命令只传精确引用和任务版本，主体来自会话", async () => {
    const { taskFixture } =
      await import("../../../packages/core/test/project-rules-runtime-facts.fixture.js");
    const task = taskFixture("http-review-resume");
    const payload = {
      agentTaskRef: task.envelope.agentTaskRef,
      resumeReason: "user-confirmed",
      ruleFactReview: { expectedTaskVersion: 3, revisionRef: task.envelope.frozenInputRef },
    };
    const branches: string[] = [];
    let writes = 0;
    const unused = async (): Promise<never> => {
      throw new Error("unused test port");
    };
    const app = buildApi({
      access: accessStub((branch) => branches.push(branch)),
      publicOrigin: ORIGIN,
      ports: {
        agentTask: {
          startTask: unused,
          cancelTask: unused,
          confirmCommand: unused,
          resumeTask: async (command) => {
            writes++;
            expect(command.actorId).toBe("actor");
            expect(command.projectId).toBe("project");
            expect(command.payload).toEqual(payload);
            return { kind: "succeeded", result: { agentTaskRef: task.envelope.agentTaskRef } };
          },
        },
      },
    });
    try {
      const request = {
        schemaVersion: "1",
        commandId: "resume-review",
        idempotencyKey: "resume-review",
        issuedAt: NOW,
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
        payload,
      };
      const input = {
        method: "POST" as const,
        url: "/api/v1/projects/project/commands/agent-task.resume-task",
        headers: { origin: ORIGIN, cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token` },
      };
      expect((await app.inject({ ...input, payload: request })).statusCode).toBe(200);
      expect(branches).toEqual(["agent-task.resume-task"]);
      expect(writes).toBe(1);
      expect(
        (await app.inject({ ...input, payload: { ...request, actorId: "other" } })).statusCode,
      ).toBe(400);
      expect(
        (
          await app.inject({
            ...input,
            payload: {
              ...request,
              payload: {
                ...payload,
                ruleFactReview: {
                  ...payload.ruleFactReview,
                  decision: { kind: "approve-candidate" },
                },
              },
            },
          })
        ).statusCode,
      ).toBe(400);
      expect(writes).toBe(1);
    } finally {
      await app.close();
    }
  });
  it("按目标签发读权、修订另签决定能力，严格拒绝客户端主体", async () => {
    const branches: string[] = [];
    const { taskFixture, fixture } =
      await import("../../../packages/core/test/project-rules-runtime-facts.fixture.js");
    const task = taskFixture("http-task");
    const data = fixture();
    const target = { kind: "task" as const, agentTaskRef: task.envelope.agentTaskRef };
    const app = buildApi({
      access: accessStub((branch) => branches.push(branch)),
      publicOrigin: ORIGIN,
      ports: {
        ruleFactReview: {
          async query(context, query) {
            expect(context.actorId).toBe("actor");
            expect(context.projectId).toBe("project");
            return {
              kind: "facts",
              target: query.target,
              manifestRef: data.candidate.manifestRef,
              totalCount: 0,
              rows: [],
            };
          },
          async revise(context, command) {
            expect(context.authorization.grantedActions).toEqual(
              expect.arrayContaining(requiredActionsForBranchV1("risk-identification.supplement")),
            );
            expect(command.replacements).toHaveLength(1);
            return {
              revisionRef: data.candidate.manifestRef,
              revisedCandidateRef: data.candidate.manifestRef,
              validationRef: data.candidate.manifestRef,
            };
          },
        },
      },
    });
    try {
      const headers = { origin: ORIGIN, cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token` };
      {
        const result = await app.inject({
          method: "POST",
          url: "/api/v1/projects/project/rule-facts/queries",
          headers,
          payload: { kind: "facts", target },
        });
        expect(result.statusCode).toBe(200);
        expect(result.json()).toMatchObject({ kind: "succeeded", result: { kind: "facts" } });
      }
      const saved = await app.inject({
        method: "POST",
        url: "/api/v1/projects/project/rule-facts/revisions",
        headers,
        payload: {
          schemaVersion: "1",
          commandId: "revise",
          idempotencyKey: "revise",
          issuedAt: NOW,
          candidateRef: data.candidate.manifestRef,
          replacements: data.candidate.operations,
          reason: "原文核对",
        },
      });
      expect(saved.statusCode).toBe(200);
      expect(branches).toEqual(["agent-task.read", "risk-identification.supplement"]);
      const rejected = await app.inject({
        method: "POST",
        url: "/api/v1/projects/project/rule-facts/queries",
        headers,
        payload: { kind: "facts", target, actorId: "other" },
      });
      expect(rejected.statusCode).toBe(400);
      const openapi = (await app.inject({ method: "GET", url: "/api/v1/openapi.json" })).json();
      expect(
        openapi.paths["/api/v1/projects/{projectId}/rule-facts/queries"].post.operationId,
      ).toBe("rule-facts.read");
    } finally {
      await app.close();
    }
  });
});

describe("登记资料原件HTTP", () => {
  it("transmits the exact authorized version and closes the handle, with a matching OpenAPI route", async () => {
    const closed: string[] = [];
    const branches: string[] = [];
    const sourceVersionRef = {
      kind: "source-version" as const,
      reference: { entityId: "source", versionId: "old" },
    };
    const app = buildApi({
      access: accessStub((branch) => branches.push(branch)),
      publicOrigin: ORIGIN,
      ports: {
        sourceOriginal: {
          open: async (query) => {
            expect(query.payload.sourceVersionRef).toEqual(sourceVersionRef);
            return {
              info: {
                kind: "source-original",
                sourceVersionRef,
                sourceName: "方案",
                registeredBy: "actor",
                registeredAt: NOW,
                deliveryKind: "file-upload",
                fileName: "方案.pdf",
                mediaType: "application/pdf",
                byteLength: 4,
                previewKind: "pdf",
              },
              content: (async function* () {
                yield Buffer.from("%PDF");
              })(),
              close: async () => {
                closed.push("closed");
              },
            };
          },
        },
      },
    });
    try {
      const result = await app.inject({
        method: "GET",
        url: "/api/v1/projects/project/sources/source/versions/old/original?disposition=attachment",
        headers: { cookie: `${HTTP_COOKIE_NAME_V1}=token` },
      });
      expect(result.statusCode).toBe(200);
      expect(result.rawPayload).toEqual(Buffer.from("%PDF"));
      expect(result.headers["cache-control"]).toBe("no-store");
      expect(result.headers["content-disposition"]).toContain("attachment");
      expect(branches).toEqual(["engineering-data.source-segments"]);
      expect(closed.length).toBeGreaterThan(0);
      const openapi = await app.inject({ method: "GET", url: "/api/v1/openapi.json" });
      expect(
        openapi.json().paths[
          "/api/v1/projects/{projectId}/sources/{sourceId}/versions/{versionId}/original"
        ].get,
      ).toBeDefined();
    } finally {
      await app.close();
    }
  });

  it.each([
    ["ARTIFACT_ACCESS_DENIED", 404],
    ["ARTIFACT_TOO_LARGE", 413],
    ["ARTIFACT_INTEGRITY_FAILURE", 500],
  ] as const)("fails closed for %s", async (code, status) => {
    let opened = 0;
    const app = buildApi({
      access: accessStub(),
      publicOrigin: ORIGIN,
      ports: {
        sourceOriginal: {
          open: async () => {
            opened++;
            throw makeArtifactError(code, "original-test");
          },
        },
      },
    });
    const url = "/api/v1/projects/project/sources/source/versions/1/original";
    try {
      expect((await app.inject({ method: "GET", url })).statusCode).toBe(401);
      expect(
        (
          await app.inject({
            method: "GET",
            url,
            headers: { cookie: `${HTTP_COOKIE_NAME_V1}=token`, "sec-fetch-site": "cross-site" },
          })
        ).statusCode,
      ).toBe(400);
      expect(
        (
          await app.inject({
            method: "GET",
            url,
            headers: { cookie: `${HTTP_COOKIE_NAME_V1}=token`, range: "bytes=0-1" },
          })
        ).statusCode,
      ).toBe(400);
      expect(opened).toBe(0);
      const response = await app.inject({
        method: "GET",
        url,
        headers: { cookie: `${HTTP_COOKIE_NAME_V1}=token` },
      });
      expect(response.statusCode).toBe(status);
      expect(response.json().code).toBeDefined();
      expect(response.body).not.toContain("%PDF");
    } finally {
      await app.close();
    }
  });
});
const ORIGIN = "https://ui.example";
const scope = {
  kind: "spatial-scope" as const,
  reference: { entityId: "scope", versionId: "1" },
};
/** 评估单元参数：业务侧空间区段 + 工程侧工序，与授权范围 `requestedSpatialScopeRefs` 语义独立。 */
const unit = {
  businessSpatialScopeRef: scope,
  engineeringProcessRef: {
    kind: "engineering-process" as const,
    reference: { entityId: "process", versionId: "1" },
  },
};

const session = (token: string) => ({
  sessionRef: { entityId: "session", versionId: "1" },
  accountRef: { entityId: "account", versionId: "1" },
  sessionToken: token,
  passwordChangeRequired: false,
  restricted: false,
  expiresAt: NOW,
});

/** 自省只回报无 token 元数据：与登录结果共用同一组字段，只是没有凭证。 */
const sessionMetadata = () => ({
  sessionRef: { entityId: "session", versionId: "1" },
  accountRef: { entityId: "account", versionId: "1" },
  passwordChangeRequired: false,
  restricted: false,
  expiresAt: NOW,
});

const accessStub = (onAuthorize?: (branch: string) => void): LocalIdentityAccessV1 => ({
  administerIdentity: async () => {
    throw new Error("unused");
  },
  administerProject: async () => {
    throw new Error("unused");
  },
  login: async () => session("opaque-token"),
  changePassword: async () => session("rotated-token"),
  logout: async () => ({
    kind: "session",
    resultRef: { entityId: "session", versionId: "1" },
    references: [],
  }),
  readSession: async () => sessionMetadata(),
  authorize: async (request) => {
    onAuthorize?.(request.branch);
    return {
      context: {
        schemaVersion: "2",
        authorizationContextRef: {
          kind: "authorization-context",
          reference: { entityId: "context", versionId: "1" },
        },
        actorId: "actor",
        projectId: request.projectId,
        grantedActions: [...requiredActionsForBranchV1(request.branch)],
        spatialScopeRefs: [scope],
        sourceAccessGrantRefs: [],
        authorizationPolicyRef: { entityId: "policy", versionId: "1" },
        decidedAt: NOW,
        invocation: { kind: "human" },
      },
      contextRef: {
        kind: "authorization-context",
        reference: { entityId: "context", versionId: "1" },
      },
      redacted: false,
    };
  },
  verify: async () => {
    throw new Error("unused");
  },
});

const sourceBody = () => ({
  schemaVersion: "1",
  commandId: "command-1",
  idempotencyKey: "idempotency-1",
  issuedAt: NOW,
  requestedSpatialScopeRefs: [scope],
  requestedSourceVersionRefs: [],
  payload: {
    sourceConnectionRef: { entityId: "connection", versionId: "1" },
    deliveryKey: "delivery-1",
    sourceArtifactRef: {
      kind: "content-artifact" as const,
      reference: { entityId: "artifact", versionId: "1" },
    },
    metadataArtifactRef: {
      kind: "content-artifact" as const,
      reference: { entityId: "metadata", versionId: "1" },
    },
    occurredAt: NOW,
  },
});

const engineeringPort = (onApply: (command: unknown) => void): EngineeringDataPortV1 => ({
  apply: async (command) => {
    onApply(command);
    return {
      kind: "succeeded",
      result: {
        kind: "register-source-delivery",
        sourceDeliveryRef: {
          kind: "source-delivery",
          reference: { entityId: "delivery", versionId: "1" },
        },
        sourceVersionRef: {
          kind: "source-version",
          reference: { entityId: "source", versionId: "1" },
        },
      },
    };
  },
  freeze: async () => {
    throw new Error("unused");
  },
  read: async () => {
    throw new Error("unused");
  },
});

const warningResponsePort = (onRecord: (command: unknown) => void): WarningResponsePortV1 => ({
  open: async () => {
    throw new Error("unused");
  },
  recommend: async () => {
    throw new Error("unused");
  },
  record: async (command) => {
    onRecord(command);
    if (command.kind === "close-task") {
      return {
        kind: "succeeded",
        result: {
          kind: "task-closure",
          status: "closed",
          previousTaskRef: command.payload.warningResponseTaskRef,
          warningResponseTaskRef: command.payload.warningResponseTaskRef,
        },
      };
    }
    return {
      kind: "succeeded",
      result: {
        kind: "acknowledgement",
        status: "acknowledged",
        warningRecordRef: {
          kind: "warning-record",
          reference: { entityId: "warning", versionId: "1" },
        },
        warningResponseTaskRef: {
          kind: "warning-response-task",
          reference: { entityId: "task", versionId: "1" },
        },
      },
    };
  },
});

const humanDecisionFeedbackPort = (
  onRecord: (command: HumanDecisionFeedbackCommandV1) => void,
): HumanDecisionFeedbackPortV1 => ({
  record: async (command) => {
    onRecord(command);
    return { kind: "succeeded", result: humanDecisionFeedbackResult(command) };
  },
});

const humanDecisionFeedbackResult = (
  command: HumanDecisionFeedbackCommandV1,
): WarningResponseRecordSuccessV1 => {
  switch (command.kind) {
    case "adopt-recommendation":
      return { kind: "adoption", routeDecisionRef, forecastRunRef };
    case "return-recommendation":
      return { kind: "decline", routeDecisionRef };
    case "record-execution":
      return { kind: "execution", executionRecordRef };
    case "record-feedback":
      return { kind: "feedback", feedbackRef };
  }
};

const recommendationRef = {
  kind: "response-recommendation" as const,
  reference: { entityId: "recommendation", versionId: "1" },
};
const routeDecisionRef = {
  kind: "route-decision" as const,
  reference: { entityId: "decision", versionId: "1" },
};
const forecastRunRef = {
  kind: "workflow-run" as const,
  reference: { entityId: "run", versionId: "1" },
};
const executionRecordRef = {
  kind: "execution-record" as const,
  reference: { entityId: "execution", versionId: "1" },
};
const feedbackRef = {
  kind: "feedback" as const,
  reference: { entityId: "feedback", versionId: "1" },
};
const monitoringSnapshotRef = {
  kind: "monitoring-snapshot" as const,
  reference: { entityId: "monitoring", versionId: "1" },
};
const contentArtifactRef = {
  kind: "content-artifact" as const,
  reference: { entityId: "artifact", versionId: "1" },
};
const assessmentRecordRef = {
  kind: "risk-assessment-record" as const,
  reference: { entityId: "assessment", versionId: "1" },
};

const targetRef = {
  kind: "recommendation-candidate" as const,
  reference: { entityId: "candidate", versionId: "1" },
};
const approvalSubmissionRef = {
  kind: "approval-submission" as const,
  reference: { entityId: "submission", versionId: "1" },
  approvalPoint: "response-adoption" as const,
  targetRef,
};
const adoptPayload = {
  approvalSubmissionRef,
  targetRef,
  decision: {
    reviewType: "response-candidate" as const,
    kind: "submit-revised-candidate" as const,
    revisedCandidateRef: targetRef,
  },
  preActionMonitoringSnapshotRef: monitoringSnapshotRef,
};
const declinePayload = {
  approvalSubmissionRef,
  targetRef,
  decision: { reviewType: "response-candidate" as const, kind: "reject" as const },
  reason: "现场约束不满足",
};
const executionPayload = {
  actionSource: {
    kind: "adopted-recommendation" as const,
    responseRecommendationRef: recommendationRef,
  },
  executedByActorId: "actor",
  recordedByActorId: "actor",
  occurredAt: NOW,
  evidenceReferences: [
    {
      locator: { sourceSegmentId: "segment" },
      sourceVersion: { entityId: "source", versionId: "1" },
    },
  ],
};
const feedbackPayload = {
  executionRecordRef,
  postActionMonitoringSnapshotRef: monitoringSnapshotRef,
  feedbackArtifactRef: contentArtifactRef,
  occurredAt: NOW,
  actualAssessmentRecordRef: assessmentRecordRef,
};

const humanDecisionBody = (commandId: string, payload: Record<string, unknown>) => ({
  schemaVersion: "1",
  commandId,
  idempotencyKey: `idempotency-${commandId}`,
  issuedAt: NOW,
  requestedSpatialScopeRefs: [scope],
  requestedSourceVersionRefs: [],
  unit,
  payload,
});

const eventPort = (
  onSubscribe: (request: unknown) => void,
): NonNullable<ApiPortsV1["runEventSubscription"]> => ({
  subscribeWithSourceAuthorization: async (request) => {
    onSubscribe(request);
    return { kind: "succeeded", result: { eventRefs: [] } };
  },
});

const appFor = (ports: ApiPortsV1 = {}) =>
  buildApi({
    access: accessStub(),
    ports,
    publicOrigin: ORIGIN,
    now: () => new Date(NOW),
    idGenerator: () => "request-id",
  });

const jsonHeaders = { origin: ORIGIN, "content-type": "application/json" };

describe("C09 HTTP shell", () => {
  it("外部事件从事实解析授权来源，拒绝跨工程后再登记工件", async () => {
    const externalSourceRef = { entityId: "source", versionId: "1" };
    const evidenceReferences = [
      { sourceVersion: externalSourceRef, locator: { sourceSegmentId: "s1" } },
    ];
    const event = {
      schemaVersion: "1",
      projectId: "project",
      externalSourceRef,
      externalEventKey: "event-1",
      fields: [
        {
          documentType: "site",
          fieldPath: ["risk"],
          value: "合成样本，待甲方复核",
          evidenceReferences,
        },
      ],
    };
    const commands: unknown[] = [];
    const stored: unknown[] = [];
    const app = appFor({
      knowledgeDraft: {
        resolveScopes: async (_, sources) => {
          expect(sources).toEqual([{ kind: "source-version", reference: externalSourceRef }]);
          return [scope];
        },
        store: async (input) => {
          stored.push(input.candidatePackage);
          return sourceBody().payload.sourceArtifactRef;
        },
      },
      engineeringData: {
        ...engineeringPort(() => undefined),
        async apply(command) {
          commands.push(command);
          return {
            kind: "succeeded",
            result: {
              kind: "register-external-risk-event",
              externalRiskEventRef: { kind: "external-risk-event", reference: externalSourceRef },
            },
          };
        },
      },
    });
    const submit = (projectId: string) =>
      app.inject({
        method: "POST",
        url: "/api/v1/projects/project/commands/engineering-data.register-external-risk-event",
        headers: { ...jsonHeaders, cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token` },
        payload: { ...sourceBody(), payload: { event: { ...event, projectId }, occurredAt: NOW } },
      });
    try {
      expect((await submit("other")).statusCode).toBe(400);
      const saved = await submit("project");
      expect(saved.statusCode, saved.body).toBe(200);
      expect(stored).toEqual([event]);
      expect(commands).toMatchObject([
        {
          payload: {
            externalSourceRef,
            externalEventKey: event.externalEventKey,
            evidenceReferences,
            eventArtifactRef: sourceBody().payload.sourceArtifactRef,
            occurredAt: NOW,
          },
        },
      ]);
    } finally {
      await app.close();
    }
  });

  it("受权首版知识包按来源严格转为工件修订且不发布", async () => {
    const sourceVersion = { entityId: "source", versionId: "1" };
    const evidence = [{ sourceVersion, locator: { sourceSegmentId: "segment" } }];
    const header = {
      schemaVersion: "1",
      projectId: "project",
      validationPolicyRef: { entityId: "policy", versionId: "1" },
      preparationSnapshotRef: {
        kind: "identification-preparation-snapshot",
        reference: { entityId: "snapshot", versionId: "1" },
      },
      generatedAt: NOW,
    };
    const candidatePackage = {
      ...header,
      definitionType: "process-model",
      nodes: [
        {
          nodeId: "node",
          processKind: "扩径准备",
          inputs: ["合成样本"],
          outputs: ["待甲方复核"],
          equipmentRefs: [],
          structuralComponentRefs: [],
          stateParameters: [],
          monitoringIndicators: [],
          applicability: {
            constructionMethod: ["盾构"],
            stratumCondition: ["软土"],
            engineeringStage: ["掘进"],
          },
          evidence,
        },
      ],
      dependencyEdges: [],
    };
    const stores: unknown[] = [];
    const commands: unknown[] = [];
    const child = { ...scope, reference: { entityId: "child", versionId: "current" } };
    const access = accessStub();
    const app = buildApi({
      access: {
        ...access,
        authorize: async (request) => {
          expect(request.requestedSpatialScopeRefs).toEqual([scope, child]);
          expect(request.requestedSourceVersionRefs).toEqual([
            { kind: "source-version", reference: sourceVersion },
          ]);
          const decision = await access.authorize(request);
          return { ...decision, redacted: request.invocationId === "redacted" };
        },
      },
      publicOrigin: ORIGIN,
      ports: {
        knowledgeDraft: {
          resolveScopes: async () => [scope, child],
          store: async (input) => {
            stores.push(input);
            return sourceBody().payload.sourceArtifactRef;
          },
        },
        knowledgeModeling: {
          govern: async (command) => {
            commands.push(command);
            return {
              kind: "succeeded",
              result: {
                kind: "revision",
                knowledgeRevisionRef: {
                  kind: "knowledge-revision",
                  reference: { entityId: "revision", versionId: "1" },
                },
              },
            } as never;
          },
          resolve: async () => {
            throw new Error("unused");
          },
          retrieve: async () => {
            throw new Error("unused");
          },
        },
      },
    });
    const submit = (payload: object, commandId = "import") =>
      app.inject({
        method: "POST",
        url: "/api/v1/projects/project/commands/knowledge-modeling.submit-revision",
        headers: { ...jsonHeaders, cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token` },
        payload: { ...sourceBody(), commandId, payload },
      });
    try {
      expect((await submit({ candidatePackage, actorId: "other" })).statusCode).toBe(400);
      expect(
        (await submit({ candidatePackage: { ...candidatePackage, projectId: "other" } }))
          .statusCode,
      ).toBe(400);
      expect((await submit({ candidatePackage }, "redacted")).statusCode).toBe(404);
      const release = { kind: "knowledge-release", reference: sourceVersion };
      const derived = {
        ...header,
        definitionType: "retrieval-evidence-base",
        riskMechanismReleaseRef: { ...release, kind: "risk-mechanism-release" },
        standardLibraryReleaseRef: release,
        caseLibraryReleaseRef: release,
      };
      expect((await submit({ candidatePackage: derived })).statusCode).toBe(400);
      const configuration = {
        schemaVersion: "1",
        projectRevisionRef: {
          kind: "project-revision",
          reference: { entityId: "project", versionId: "1" },
        },
        configurationSetRef: { entityId: "assessment", versionId: "1" },
        definitionType: "scoring-strategy",
        content: { possibility: { kind: "maximum" }, consequence: { kind: "maximum" } },
      };
      for (const invalid of [
        { candidatePackage: configuration, evidenceReferences: [] },
        {
          candidatePackage: {
            ...configuration,
            projectRevisionRef: { kind: "project-revision", reference: sourceVersion },
          },
          evidenceReferences: evidence,
        },
        { candidatePackage: { ...configuration, content: {} }, evidenceReferences: evidence },
      ])
        expect((await submit(invalid)).statusCode).toBe(400);
      expect(stores).toHaveLength(0);
      const saved = await submit({ candidatePackage });
      expect(saved.statusCode, saved.body).toBe(200);
      expect(stores).toMatchObject([{ candidatePackage, evidenceReferences: evidence }]);
      expect(commands).toMatchObject([
        {
          kind: "submit-revision",
          commandId: "import",
          payload: {
            definitionType: "process-model",
            candidateArtifactRef: sourceBody().payload.sourceArtifactRef,
            evidenceReferences: evidence,
          },
        },
      ]);
      const entry = {
        entryId: "entry",
        evidence,
        applicability: candidatePackage.nodes[0]!.applicability,
      };
      const configDraft = { candidatePackage: configuration, evidenceReferences: evidence };
      const stored = await submit(configDraft, "configuration");
      expect(stored.statusCode, stored.body).toBe(200);
      expect(stores.at(-1)).toMatchObject(configDraft);
      expect(commands.at(-1)).toMatchObject({
        kind: "submit-revision",
        payload: { definitionType: configuration.definitionType, evidenceReferences: evidence },
      });
      const revised = await submit({ ...configDraft, baseReleaseRef: release }, "revision");
      expect(revised.statusCode, revised.body).toBe(200);
      expect(commands.at(-1)).toMatchObject({ payload: { baseReleaseRef: release } });
      const sourceVersionRef = { kind: "source-version", reference: sourceVersion };
      const member = {
        rule: {
          ruleId: "rule",
          ruleVersion: { entityId: "rule", versionId: "1" },
          applicabilityConditions: entry.applicability,
          indicatorItem: "indicator",
          scoringThresholds: [{ thresholdId: "threshold", operator: "gte", value: 0, score: 1 }],
          gradeIntervals: [{ grade: "grade", lowerBound: 0 }],
          exceptionClauses: [],
          evidenceLocator: evidence[0]!.locator,
          reviewStatus: "pending",
        },
        binding: { sourceVersionRef, evidenceReferences: evidence },
      };
      const scoring = {
        schemaVersion: "1",
        projectId: "project",
        projectRevisionRef: configuration.projectRevisionRef,
        configurationSetRef: configuration.configurationSetRef,
        scoringPolicyRef: header.validationPolicyRef,
        compatibilityRef: { entityId: "compatibility", versionId: "1" },
        sources: [
          {
            sourceVersionRef,
            standardKind: "synthetic",
            segments: [{ sourceSegmentId: "segment", text: "合成样本，待甲方复核" }],
          },
        ],
        members: [member],
      };
      const count = stores.length;
      for (const invalid of [
        { ...scoring, projectId: "other" },
        { ...scoring, projectRevisionRef: { kind: "project-revision", reference: sourceVersion } },
        { ...scoring, baseRuleReleaseRef: release },
        {
          ...scoring,
          members: [{ ...member, rule: { ...member.rule, reviewStatus: "approved" } }],
        },
        {
          ...scoring,
          sources: [
            {
              ...scoring.sources[0],
              sourceVersionRef: { kind: "source-version", reference: scoring.configurationSetRef },
            },
          ],
        },
      ])
        expect((await submit({ candidatePackage: invalid })).statusCode).toBe(400);
      expect(stores).toHaveLength(count);
      const registered = await submit({ candidatePackage: scoring }, "scoring");
      expect(registered.statusCode, registered.body).toBe(200);
      expect(stores.at(-1)).toMatchObject({
        candidatePackage: scoring,
        evidenceReferences: evidence,
      });
      expect(commands.at(-1)).toMatchObject({
        kind: "submit-revision",
        payload: { definitionType: "structured-scoring-rule", evidenceReferences: evidence },
      });
      for (const library of [
        {
          ...header,
          definitionType: "standard-library",
          entries: [
            {
              ...entry,
              level: "national",
              standardIdentity: "合成样本",
              standardVersion: "1",
              clauseRefs: ["第1条"],
            },
          ],
        },
        {
          ...header,
          definitionType: "case-library",
          entries: [
            {
              ...entry,
              constructionMethod: "盾构",
              engineeringConditions: ["软土"],
              process: ["掘进"],
              events: ["沉降"],
              outcomes: ["待甲方复核"],
              treatments: ["复测"],
            },
          ],
        },
      ]) {
        const result = await submit({ candidatePackage: library }, library.definitionType);
        expect(result.statusCode, result.body).toBe(200);
        expect(stores.at(-1)).toMatchObject({
          candidatePackage: library,
          evidenceReferences: evidence,
        });
        expect(commands.at(-1)).toMatchObject({
          kind: "submit-revision",
          payload: { definitionType: library.definitionType, evidenceReferences: evidence },
        });
      }
    } finally {
      await app.close();
    }
  });

  it.each([
    { error: new MaterialError("AUTHORIZATION_DENIED"), status: 404, code: "NOT_FOUND" },
    { error: new MaterialError("STALE_VERSION"), status: 409, code: "STALE_VERSION" },
    { error: new MaterialError("BUSINESS_BLOCKED"), status: 422, code: "BUSINESS_BLOCKED" },
    {
      error: Object.assign(new Error("IDEMPOTENCY_CONFLICT"), {
        code: "IDEMPOTENCY_CONFLICT",
        retryable: false,
        stage: "transaction.idempotency",
        occurredAt: NOW,
        diagnosticRef: {
          kind: "diagnostic-artifact",
          reference: { entityId: "conflict", versionId: "1" },
        },
        contextRefs: [],
      }),
      status: 409,
      code: "IDEMPOTENCY_CONFLICT",
    },
  ])("资料修订失败返回可恢复的HTTP状态 $code", async ({ error, status, code }) => {
    const app = buildApi({
      access: accessStub(),
      publicOrigin: ORIGIN,
      ports: {
        sourceImports: {
          execute: async () => {
            throw error;
          },
          read: async () => {
            throw new Error("unused");
          },
        },
      },
    });
    try {
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/projects/project/source-imports/commands",
        headers: { ...jsonHeaders, cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token` },
        payload: {
          schemaVersion: "1",
          commandId: "revision",
          idempotencyKey: "revision",
          issuedAt: NOW,
          payload: {
            kind: "revise-source",
            sourceVersionRef: {
              kind: "source-version",
              reference: { entityId: "source", versionId: "1" },
            },
            expectedRevision: 1,
            metadata: { name: "资料", documentType: "other" },
          },
        },
      });
      expect(response.statusCode).toBe(status);
      expect(response.json().code).toBe(code);
    } finally {
      await app.close();
    }
  });

  it("creates a secure opaque-cookie session without returning its token", async () => {
    const app = appFor();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/session/login",
      headers: jsonHeaders,
      payload: {
        schemaVersion: "1",
        loginAttemptId: "attempt-1",
        loginName: "operator",
        password: "secret",
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.body).not.toContain("opaque-token");
    const cookie = response.headers["set-cookie"] as string;
    expect(cookie).toContain(`${HTTP_COOKIE_NAME_V1}=opaque-token`);
    expect(cookie).toContain("Secure");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Strict");
    expect(cookie).toContain("Path=/");
    expect(cookie).not.toContain("Domain=");
    await app.close();
  });

  it("reports the current session from the cookie without a token, request body, or set-cookie", async () => {
    const app = appFor();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/session",
      headers: { origin: ORIGIN, cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token` },
    });

    expect(response.statusCode).toBe(200);
    expect(response.body).not.toContain("opaque-token");
    expect(response.headers["set-cookie"]).toBeUndefined();
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(HttpErrorV1Schema.safeParse(JSON.parse(response.body)).success).toBe(false);
    const metadata = JSON.parse(response.body) as Record<string, unknown>;
    expect(metadata.sessionRef).toEqual({ entityId: "session", versionId: "1" });
    expect(metadata.passwordChangeRequired).toBe(false);
    expect(metadata.restricted).toBe(false);
    await app.close();
  });

  it("separates a missing or invalid session cookie from a malformed one", async () => {
    const app = appFor();
    const missing = await app.inject({
      method: "GET",
      url: "/api/v1/session",
      headers: jsonHeaders,
    });
    expect(missing.statusCode).toBe(401);
    expect(missing.headers["cache-control"]).toBe("no-store");

    // 重复 Cookie 是形状非法：400，而不是被当成某个会话。
    const duplicated = await app.inject({
      method: "GET",
      url: "/api/v1/session",
      headers: {
        origin: ORIGIN,
        cookie: `${HTTP_COOKIE_NAME_V1}=a; ${HTTP_COOKIE_NAME_V1}=b`,
      },
    });
    expect(duplicated.statusCode).toBe(400);
    expect(duplicated.headers["cache-control"]).toBe("no-store");

    const failed = buildApi({
      access: {
        ...accessStub(),
        readSession: async () => {
          throw new AccessServiceError(
            AccessErrorV1Schema.parse({
              code: "SESSION_REVOKED",
              retryable: false,
              stage: "session.read",
              occurredAt: NOW,
              diagnosticRef: {
                kind: "diagnostic-artifact",
                reference: { entityId: "diagnostic", versionId: "1" },
              },
              contextRefs: [],
            }),
          );
        },
      },
      ports: {},
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
      idGenerator: () => "request-id",
    });
    const revoked = await failed.inject({
      method: "GET",
      url: "/api/v1/session",
      headers: { origin: ORIGIN, cookie: `${HTTP_COOKIE_NAME_V1}=stale` },
    });
    expect(revoked.statusCode).toBe(401);
    await app.close();
    await failed.close();
  });

  it("keeps introspection in the OpenAPI catalog with the cookie security scheme", async () => {
    const app = appFor();
    const document = (await app.inject({ method: "GET", url: "/api/v1/openapi.json" })).json() as {
      paths: Record<string, Record<string, Record<string, unknown>>>;
    };
    const operation = document.paths["/api/v1/session"]?.get;
    expect(operation).toBeDefined();
    if (operation === undefined) {
      await app.close();
      return;
    }
    expect(operation.operationId).toBe("riskflow_introspect");
    expect(operation.security).toEqual([{ sessionCookie: [] }]);
    // GET 无请求体：目录里没有 requestSchema，生成的文档也不声明请求体。
    expect(operation.requestBody).toBeUndefined();
    const ok = operation.responses?.["200"] as
      { content?: Record<string, { schema?: { required?: readonly string[] } }> } | undefined;
    expect(ok?.content?.["application/json"]?.schema?.required).toContain("expiresAt");
    await app.close();
  });

  it("emits only safe access fields and ignores logger failures", async () => {
    const entries: HttpAccessLogEntryV1[] = [];
    const app = buildApi({
      access: accessStub(),
      ports: { engineeringData: engineeringPort(() => undefined) },
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
      idGenerator: () => "request-id",
      accessLog: (entry) => {
        entries.push(entry);
        throw new Error("logger-secret");
      },
    });
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/projects/project/commands/engineering-data.register-source-delivery",
      headers: {
        ...jsonHeaders,
        "x-request-id": "access-request",
        cookie: `${HTTP_COOKIE_NAME_V1}=session-secret`,
      },
      payload: {
        ...sourceBody(),
        payload: { ...sourceBody().payload, deliveryKey: "payload-secret" },
      },
    });

    expect(response.statusCode).toBe(200);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      route: "/api/v1/projects/:projectId/commands/engineering-data.register-source-delivery",
      requestId: "access-request",
      commandId: "command-1",
      projectId: "project",
      resultCategory: "succeeded",
      status: 200,
    });
    expect(entries[0]?.durationMs).toEqual(expect.any(Number));
    expect(entries[0]).not.toHaveProperty("payload");
    expect(entries[0]).not.toHaveProperty("stack");
    expect(JSON.stringify(entries[0])).not.toContain("session-secret");
    expect(JSON.stringify(entries[0])).not.toContain("payload-secret");
    await app.close();
  });

  it("rejects duplicate session cookies before authorization or port calls", async () => {
    let authorizeCalls = 0;
    let applyCalls = 0;
    const app = buildApi({
      access: accessStub(() => authorizeCalls++),
      ports: { engineeringData: engineeringPort(() => applyCalls++) },
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
      idGenerator: () => "request-id",
    });
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/projects/project/commands/engineering-data.register-source-delivery",
      headers: {
        ...jsonHeaders,
        cookie: `${HTTP_COOKIE_NAME_V1}=token-a; ${HTTP_COOKIE_NAME_V1}=token-b`,
      },
      payload: sourceBody(),
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe("CONTRACT_INVALID");
    expect(authorizeCalls).toBe(0);
    expect(applyCalls).toBe(0);
    await app.close();
  });

  it("rejects cross-origin and spoofed strict command input before authorize or port calls", async () => {
    let authorizeCalls = 0;
    let applyCalls = 0;
    const ports = { engineeringData: engineeringPort(() => applyCalls++) } satisfies ApiPortsV1;
    const app = buildApi({
      access: accessStub(() => authorizeCalls++),
      ports,
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
      idGenerator: () => "request-id",
    });
    const spoofed = { ...sourceBody(), actorId: "attacker" };

    const originRejected = await app.inject({
      method: "POST",
      url: "/api/v1/projects/project/commands/engineering-data.register-source-delivery",
      headers: {
        ...jsonHeaders,
        origin: "https://attacker.example",
        cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token`,
      },
      payload: sourceBody(),
    });
    const fieldRejected = await app.inject({
      method: "POST",
      url: "/api/v1/projects/project/commands/engineering-data.register-source-delivery",
      headers: { ...jsonHeaders, cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token` },
      payload: spoofed,
    });
    const queryRejected = await app.inject({
      method: "POST",
      url: "/api/v1/projects/project/commands/engineering-data.register-source-delivery?sessionToken=attacker",
      headers: { ...jsonHeaders, cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token` },
      payload: sourceBody(),
    });

    expect(originRejected.statusCode).toBe(400);
    expect(fieldRejected.statusCode).toBe(400);
    expect(queryRejected.statusCode).toBe(400);
    expect(authorizeCalls).toBe(0);
    expect(applyCalls).toBe(0);
    await app.close();
  });

  it("assembles server-owned command identity and calls the single public port", async () => {
    let seen: Record<string, unknown> | undefined;
    const app = appFor({
      engineeringData: engineeringPort((command) => {
        seen = command as Record<string, unknown>;
      }),
    });
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/projects/project/commands/engineering-data.register-source-delivery",
      headers: { ...jsonHeaders, cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token` },
      payload: { ...sourceBody(), requestedSpatialScopeRefs: [] },
    });

    expect(response.statusCode).toBe(200);
    expect(seen?.projectId).toBe("project");
    expect(seen?.actorId).toBe("actor");
    expect((seen?.authorization as { grantedActions: string[] }).grantedActions).toEqual([
      "register-source-and-monitoring",
    ]);
    expect(response.json().kind).toBe("succeeded");
    await app.close();
  });

  it("评估准备只接受原运行准备完成，通用工作流控制只在服务端运行", async () => {
    const run = { kind: "workflow-run" as const, reference: { entityId: "run", versionId: "v1" } };
    const app = appFor({
      resumeAssessmentPreparation: {
        resolveScope: async (projectId, ref) =>
          projectId === "project" && ref.entityId === "run" && ref.versionId === "v1"
            ? scope
            : undefined,
        resumeRun: async () => ({
          kind: "waiting",
          waiting: {
            kind: "business-preparation",
            stage: "A1",
            preparationRef: run,
            missingKinds: ["scoring-configuration"],
          },
        }),
      },
    });
    const submit = (resumeCause: unknown) =>
      app.inject({
        method: "POST",
        url: "/api/v1/projects/project/commands/risk-assessment.resume-preparation",
        headers: { ...jsonHeaders, cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token` },
        payload: {
          ...humanDecisionBody("resume", {
            workflowRunRef: run,
            expectedStateVersion: "state",
            resumeCause,
          }),
          unit: undefined,
        },
      });
    expect((await submit({ kind: "knowledge-ready" })).statusCode).toBe(400);
    expect(
      (await submit({ kind: "business-preparation-ready", preparationRef: run })).statusCode,
    ).toBe(202);
    for (const kind of ["start-run", "resume-run", "cancel-run"]) {
      const result = await app.inject({
        method: "POST",
        url: `/api/v1/projects/project/commands/workflow.${kind}`,
        headers: { ...jsonHeaders, cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token` },
        payload: {},
      });
      expect(result.statusCode).toBe(404);
    }
    await app.close();
  });

  it("routes the identification-preparation completion through the same freeze port and keeps the payload closed", async () => {
    const agentTaskRef = {
      kind: "agent-task" as const,
      reference: { entityId: "task", versionId: "1" },
      taskType: "data-cleaning" as const,
      triggerMode: "embedded" as const,
      modelDeploymentRef: { entityId: "model", versionId: "1" },
      promptTemplateRef: { entityId: "prompt", versionId: "1" },
      toolPolicyRef: { entityId: "tools", versionId: "1" },
      budgetPolicyRef: { entityId: "budget", versionId: "1" },
      incrementSchemaRef: { entityId: "increment", versionId: "1" },
      validationPolicyRef: { entityId: "validation", versionId: "1" },
    };
    const freezeCalls: Record<string, unknown>[] = [];
    const authorizedBranches: string[] = [];
    const app = buildApi({
      access: accessStub((branch) => authorizedBranches.push(branch)),
      ports: {
        engineeringData: {
          apply: async () => {
            throw new Error("unused");
          },
          freeze: async (command) => {
            freezeCalls.push(command as Record<string, unknown>);
            return {
              kind: "succeeded",
              result: {
                kind: "identification-preparation",
                identificationPreparationSnapshotRef: {
                  kind: "identification-preparation-snapshot",
                  reference: { entityId: "snapshot", versionId: "1" },
                },
              },
            };
          },
          read: async () => {
            throw new Error("unused");
          },
        },
      },
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
      idGenerator: () => "request-id",
    });
    const post = (payload: Record<string, unknown>) =>
      app.inject({
        method: "POST",
        url: "/api/v1/projects/project/commands/engineering-data.complete-identification-preparation",
        headers: { ...jsonHeaders, cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token` },
        payload: {
          schemaVersion: "1",
          commandId: "command-complete",
          idempotencyKey: "idempotency-complete",
          issuedAt: NOW,
          requestedSpatialScopeRefs: [scope],
          requestedSourceVersionRefs: [],
          unit,
          payload,
        },
      });

    const succeeded = await post({ agentTaskRef });
    expect(succeeded.statusCode).toBe(200);
    // 完成命令以自身身份调用既有 freeze 端口，成功结果仍取原 identification-preparation 形状。
    expect(succeeded.json()).toMatchObject({
      kind: "succeeded",
      result: { kind: "identification-preparation" },
    });
    expect(freezeCalls[0]).toMatchObject({
      kind: "complete-identification-preparation",
      commandId: "command-complete",
      projectId: "project",
      actorId: "actor",
      issuedAt: NOW,
      unit,
      payload: { agentTaskRef },
    });
    expect(authorizedBranches).toEqual(["engineering-data.complete-identification-preparation"]);

    for (const payload of [
      {},
      agentTaskRef,
      {
        agentTaskRef,
        identificationPreparationSnapshotRef: {
          kind: "identification-preparation-snapshot",
          reference: { entityId: "snapshot", versionId: "1" },
        },
      },
    ]) {
      const rejected = await post(payload);
      expect(rejected.statusCode).toBe(400);
      expect(rejected.json().code).toBe("CONTRACT_INVALID");
    }
    expect(authorizedBranches).toHaveLength(1);
    expect(freezeCalls).toHaveLength(1);
    await app.close();
  });

  it("keeps runtime and generated OpenAPI route sets aligned", async () => {
    const app = appFor({ engineeringData: engineeringPort(() => undefined) });
    const response = await app.inject({ method: "GET", url: "/api/v1/openapi.json" });
    const document = response.json() as { paths: Record<string, unknown> };
    // 系统面与 SSE 路由按注入位激活：期望集合取自同一份激活目录，
    // 这样断言仍然是"运行时可调用集合与 OpenAPI 同源"，而不是写死路径清单。
    const ports: ApiPortsV1 = { engineeringData: engineeringPort(() => undefined) };
    const expected = new Set(
      [
        ...activeHttpSystemRouteCatalog(ports).filter((entry) => entry.kind !== "sse"),
        ...HTTP_ROUTE_CATALOG_V1.filter((entry) => entry.portKey === "engineeringData"),
      ].map((entry) => entry.path.replaceAll(/:([A-Za-z][A-Za-z0-9_]*)/g, "{$1}")),
    );
    expect(new Set(Object.keys(document.paths))).toEqual(expected);
    const logout = document.paths["/api/v1/session/logout"] as {
      post: { responses: Record<string, unknown> };
    };
    expect(Object.keys(logout.post.responses)).toContain("204");
    expect(Object.keys(logout.post.responses)).not.toContain("200");
    await app.close();
  });

  it("documents the standard SSE resume header", async () => {
    const app = appFor({ runEventSubscription: eventPort(() => undefined) });
    const response = await app.inject({ method: "GET", url: "/api/v1/openapi.json" });
    const document = response.json() as {
      paths: Record<string, { get: { parameters: Array<{ name: string; in: string }> } }>;
    };
    const parameters =
      document.paths["/api/v1/projects/{projectId}/runs/{runId}/events"]?.get.parameters ?? [];
    expect(parameters).toContainEqual(
      expect.objectContaining({ name: "Last-Event-ID", in: "header" }),
    );
    await app.close();
  });

  it("round-trips only canonical URL-safe workflow run references", () => {
    const reference = {
      kind: "workflow-run" as const,
      reference: { entityId: "run:变径@一", versionId: "version:2" },
    };
    const encoded = encodeWorkflowRunIdV1(reference);

    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeWorkflowRunIdV1(encoded)).toEqual(reference);
    expect(() => decodeWorkflowRunIdV1(`${encoded}=`)).toThrow();
    expect(() =>
      decodeWorkflowRunIdV1(
        Buffer.from(JSON.stringify({ versionId: "version:2", entityId: "run:变径@一" })).toString(
          "base64url",
        ),
      ),
    ).toThrow();
  });

  it("passes the exact workflow run reference and durable cursor to the run event reader", async () => {
    const workflowRunRef = {
      kind: "workflow-run" as const,
      reference: { entityId: "run:变径@一", versionId: "version:2" },
    };
    let seen: Record<string, unknown> | undefined;
    const app = buildApi({
      access: accessStub(),
      ports: {
        runEventSubscription: eventPort((request) => {
          seen = request as Record<string, unknown>;
        }),
      },
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
      idGenerator: () => "request-id",
      ssePolicy: { maxConnectionMs: 250 },
    });
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/projects/project/runs/${encodeWorkflowRunIdV1(workflowRunRef)}/events`,
      headers: {
        cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token`,
        "last-event-id": "event:0",
      },
    });

    expect(response.statusCode).toBe(200);
    expect(seen).toMatchObject({
      projectId: "project",
      kind: "subscribe",
      payload: { workflowRunRef, afterEventId: "event:0" },
    });
    await app.close();
  });

  it("SSE 逐事件授权保留当前会话、精确来源和独立调用身份", async () => {
    const workflowRunRef = {
      kind: "workflow-run" as const,
      reference: {
        entityId: "risk-flow-run:synthetic-station-tunnel-project:assess:" + "a".repeat(32),
        versionId: "b".repeat(64),
      },
    };
    const access = accessStub();
    const requests: Parameters<LocalIdentityAccessV1["authorize"]>[0][] = [];
    const scopeInput = {
      spatialScopeRefs: [scope],
      sourceVersionRefs: [
        { kind: "source-version" as const, reference: { entityId: "source", versionId: "2" } },
      ],
    };
    const eventQueryIds: string[] = [];
    const app = buildApi({
      access: {
        ...access,
        authorize: async (request) => {
          requests.push(request);
          return access.authorize(request);
        },
      },
      ports: {
        runEventSubscription: {
          async subscribeWithSourceAuthorization(request, authorizeEvent) {
            for (let index = 0; index < 2; index += 1) {
              const signed = await authorizeEvent(scopeInput);
              eventQueryIds.push(signed.queryId);
              expect(signed.authorization.actorId).toBe(request.actorId);
            }
            return { kind: "succeeded", result: { eventRefs: [] } };
          },
        },
      },
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
      idGenerator: () => "request-id",
      ssePolicy: { maxConnectionMs: 250 },
    });
    try {
      const response = await app.inject({
        method: "GET",
        url: `/api/v1/projects/project/runs/${encodeWorkflowRunIdV1(workflowRunRef)}/events`,
        headers: { cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token` },
      });
      expect(response.statusCode).toBe(200);
      expect(eventQueryIds.length).toBeGreaterThanOrEqual(2);
      expect(new Set(eventQueryIds).size).toBe(eventQueryIds.length);
      for (const queryId of eventQueryIds) {
        expect(queryId).not.toBe("request-id");
        expect(requests.find((request) => request.invocationId === queryId)).toMatchObject({
          branch: "projection.subscribe",
          projectId: "project",
          invocation: { kind: "human-session", sessionToken: "opaque-token" },
          requestedSpatialScopeRefs: scopeInput.spatialScopeRefs,
          requestedSourceVersionRefs: scopeInput.sourceVersionRefs,
        });
      }
    } finally {
      await app.close();
    }
  });

  it("rejects an invalid SSE resume header before authorization or subscription", async () => {
    let authorizeCalls = 0;
    let subscribeCalls = 0;
    const app = buildApi({
      access: accessStub(() => authorizeCalls++),
      ports: { runEventSubscription: eventPort(() => subscribeCalls++) },
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
      idGenerator: () => "request-id",
    });
    const invalidRun = await app.inject({
      method: "GET",
      url: "/api/v1/projects/project/runs/run@1/events",
      headers: { cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token` },
    });
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/projects/project/runs/${encodeWorkflowRunIdV1({
        kind: "workflow-run",
        reference: { entityId: "run", versionId: "1" },
      })}/events`,
      headers: {
        cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token`,
        "last-event-id": "   ",
      },
    });

    expect(invalidRun.statusCode).toBe(400);
    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe("CONTRACT_INVALID");
    expect(authorizeCalls).toBe(0);
    expect(subscribeCalls).toBe(0);
    await app.close();
  });

  it("normalizes an unusable request id before building the safe error envelope", async () => {
    const app = appFor();
    const response = await app.inject({
      method: "GET",
      url: "/missing",
      headers: { "x-request-id": "   " },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({ code: "NOT_FOUND", requestId: "request-id" });
    expect(response.json()).not.toHaveProperty("message");
    await app.close();
  });

  it("maps an invalid downstream result to a safe terminal error", () => {
    const result = mapModuleResult({
      result: { kind: "succeeded", result: { leaked: "secret" } },
      resultSchema: HTTP_ROUTE_CATALOG_V1[0]!.resultSchema,
      requestId: "request-id",
      now: new Date(NOW),
    });
    expect("status" in result && result.status).toBe(500);
    expect("status" in result && result.error.code).toBe("TERMINAL_FAILURE");
    expect(JSON.stringify(result)).not.toContain("secret");
  });

  it("rejects malformed JSON before invoking access", async () => {
    let authorizeCalls = 0;
    const app = buildApi({
      access: accessStub(() => authorizeCalls++),
      ports: { engineeringData: engineeringPort(() => undefined) },
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
      idGenerator: () => "request-id",
    });
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/projects/project/commands/engineering-data.register-source-delivery",
      headers: jsonHeaders,
      payload: '{"schemaVersion":',
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().code).toBe("CONTRACT_INVALID");
    expect(authorizeCalls).toBe(0);
    await app.close();
  });

  it("routes warning acknowledgement through the single public port and closed catalog", async () => {
    const authorizedBranches: string[] = [];
    const recorded: Record<string, unknown>[] = [];
    const app = buildApi({
      access: accessStub((branch) => authorizedBranches.push(branch)),
      ports: {
        warningResponse: warningResponsePort((command) => {
          recorded.push(command as Record<string, unknown>);
        }),
      },
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
      idGenerator: () => "request-id",
    });
    const body = {
      schemaVersion: "1",
      commandId: "command-ack",
      idempotencyKey: "idempotency-ack",
      issuedAt: NOW,
      requestedSpatialScopeRefs: [scope],
      requestedSourceVersionRefs: [],
      payload: {
        warningRecordRef: {
          kind: "warning-record",
          reference: { entityId: "warning", versionId: "1" },
        },
        warningResponseTaskRef: {
          kind: "warning-response-task",
          reference: { entityId: "task", versionId: "1" },
        },
      },
    };
    const url = "/api/v1/projects/project/commands/warning-response.acknowledge";

    const response = await app.inject({
      method: "POST",
      url,
      headers: { ...jsonHeaders, cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token` },
      payload: body,
    });

    expect(response.statusCode).toBe(200);
    expect(authorizedBranches).toEqual(["warning-response.acknowledge"]);
    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toMatchObject({
      kind: "acknowledge",
      commandId: "command-ack",
      idempotencyKey: "idempotency-ack",
      projectId: "project",
      actorId: "actor",
      payload: body.payload,
    });
    expect(recorded[0]?.authorization).toMatchObject({
      projectId: "project",
      actorId: "actor",
      grantedActions: ["acknowledge-warning"],
    });
    expect(response.json()).toEqual({
      kind: "succeeded",
      result: {
        kind: "acknowledgement",
        status: "acknowledged",
        warningRecordRef: body.payload.warningRecordRef,
        warningResponseTaskRef: body.payload.warningResponseTaskRef,
      },
    });

    const retried = await app.inject({
      method: "POST",
      url,
      headers: { ...jsonHeaders, cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token` },
      payload: body,
    });
    expect(retried.statusCode).toBe(200);
    expect(retried.json()).toEqual(response.json());
    expect(recorded).toHaveLength(2);

    for (const invalid of [
      { ...body, actorId: "attacker" },
      { ...body, authorization: {} },
      { ...body, payload: { ...body.payload, riskResolved: true } },
      { ...body, payload: { ...body.payload, taskClosed: true } },
      { ...body, payload: { warningRecordRef: body.payload.warningRecordRef } },
    ]) {
      const rejected = await app.inject({
        method: "POST",
        url,
        headers: { ...jsonHeaders, cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token` },
        payload: invalid,
      });
      expect(rejected.statusCode).toBe(400);
      expect(rejected.json().code).toBe("CONTRACT_INVALID");
    }
    expect(authorizedBranches).toEqual([
      "warning-response.acknowledge",
      "warning-response.acknowledge",
    ]);
    expect(recorded).toHaveLength(2);

    const catalogEntries = HTTP_ROUTE_CATALOG_V1.filter(
      (entry) => entry.branch === "warning-response.acknowledge",
    );
    expect(catalogEntries).toHaveLength(1);
    expect(catalogEntries[0]).toMatchObject({
      method: "POST",
      path: "/api/v1/projects/:projectId/commands/warning-response.acknowledge",
      domainKind: "acknowledge",
      portKey: "warningResponse",
      requiredActions: ["acknowledge-warning"],
    });
    const openapi = await app.inject({ method: "GET", url: "/api/v1/openapi.json" });
    const document = openapi.json() as { paths: Record<string, unknown> };
    expect(Object.keys(document.paths)).toContain(
      "/api/v1/projects/{projectId}/commands/warning-response.acknowledge",
    );
    await app.close();
  });

  it("routes the task closure command through the single catalog and rejects forged inputs", async () => {
    const authorizedBranches: string[] = [];
    const recorded: unknown[] = [];
    const app = buildApi({
      access: accessStub((branch) => authorizedBranches.push(branch)),
      ports: {
        warningResponse: warningResponsePort((command) => {
          recorded.push(command);
          return {
            kind: "succeeded",
            result: {
              kind: "task-closure",
              status: "closed",
              previousTaskRef: (command as { payload: { warningResponseTaskRef: unknown } }).payload
                .warningResponseTaskRef,
              warningResponseTaskRef: (command as { payload: { warningResponseTaskRef: unknown } })
                .payload.warningResponseTaskRef,
            },
          };
        }),
      },
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
    });

    const body = {
      schemaVersion: "1",
      commandId: "command-close",
      idempotencyKey: "idempotency-close",
      issuedAt: NOW,
      requestedSpatialScopeRefs: [scope],
      requestedSourceVersionRefs: [],
      payload: {
        warningResponseTaskRef: {
          kind: "warning-response-task",
          reference: { entityId: "task-1", versionId: "2" },
        },
        reasonCode: "close-after-review",
      },
    };
    const url = "/api/v1/projects/project/commands/warning-response.close-task";
    const response = await app.inject({
      method: "POST",
      url,
      headers: { ...jsonHeaders, cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token` },
      payload: body,
    });

    expect(response.statusCode).toBe(200);
    // 关闭沿既有记录能力签发，不新增 capability 位。
    expect(authorizedBranches).toEqual(["warning-response.close-task"]);
    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toMatchObject({
      kind: "close-task",
      commandId: "command-close",
      idempotencyKey: "idempotency-close",
      payload: body.payload,
    });
    expect(response.json()).toEqual({
      kind: "succeeded",
      result: {
        kind: "task-closure",
        status: "closed",
        previousTaskRef: body.payload.warningResponseTaskRef,
        warningResponseTaskRef: body.payload.warningResponseTaskRef,
      },
    });

    // 客户端不得自述 actor、授权、closed 状态或任何风险解除结论。
    for (const invalid of [
      { ...body, actorId: "attacker" },
      { ...body, authorization: {} },
      { ...body, payload: { ...body.payload, status: "closed" } },
      { ...body, payload: { ...body.payload, riskResolved: true } },
      { ...body, payload: { ...body.payload, reasonCode: "" } },
      { ...body, payload: { warningResponseTaskRef: body.payload.warningResponseTaskRef } },
    ]) {
      const rejected = await app.inject({
        method: "POST",
        url,
        headers: { ...jsonHeaders, cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token` },
        payload: invalid,
      });
      expect(rejected.statusCode).toBe(400);
      expect(rejected.json().code).toBe("CONTRACT_INVALID");
    }
    expect(recorded).toHaveLength(1);

    const catalogEntries = HTTP_ROUTE_CATALOG_V1.filter(
      (entry) => entry.branch === "warning-response.close-task",
    );
    expect(catalogEntries).toHaveLength(1);
    expect(catalogEntries[0]).toMatchObject({
      method: "POST",
      path: "/api/v1/projects/:projectId/commands/warning-response.close-task",
      domainKind: "close-task",
      portKey: "warningResponse",
      requiredActions: ["adopt-and-close-response"],
    });
    const openapi = await app.inject({ method: "GET", url: "/api/v1/openapi.json" });
    const document = openapi.json() as { paths: Record<string, unknown> };
    expect(Object.keys(document.paths)).toContain(
      "/api/v1/projects/{projectId}/commands/warning-response.close-task",
    );
    await app.close();
  });

  it("forwards the human decision and feedback branches to the injected C41 port", async () => {
    const authorizedBranches: string[] = [];
    const humanCommands: HumanDecisionFeedbackCommandV1[] = [];
    const legacyCommands: unknown[] = [];
    const app = buildApi({
      access: accessStub((branch) => authorizedBranches.push(branch)),
      ports: {
        humanDecisionFeedback: humanDecisionFeedbackPort((command) => humanCommands.push(command)),
        warningResponse: warningResponsePort((command) => legacyCommands.push(command)),
      },
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
      idGenerator: () => "request-id",
    });
    const send = (branch: string, commandId: string, payload: Record<string, unknown>) =>
      app.inject({
        method: "POST",
        url: `/api/v1/projects/project/commands/${branch}`,
        headers: { ...jsonHeaders, cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token` },
        payload: humanDecisionBody(commandId, payload),
      });

    const adopted = await send(
      "warning-response.adopt-recommendation",
      "command-adopt",
      adoptPayload,
    );
    expect(adopted.statusCode).toBe(200);
    expect(adopted.json()).toEqual({
      kind: "succeeded",
      result: { kind: "adoption", routeDecisionRef, forecastRunRef },
    });

    const declined = await send(
      "warning-response.return-recommendation",
      "command-decline",
      declinePayload,
    );
    expect(declined.statusCode).toBe(200);
    expect(declined.json()).toEqual({
      kind: "succeeded",
      result: { kind: "decline", routeDecisionRef },
    });

    const executed = await send(
      "warning-response.record-execution",
      "command-execution",
      executionPayload,
    );
    expect(executed.statusCode).toBe(200);
    expect(executed.json()).toEqual({
      kind: "succeeded",
      result: { kind: "execution", executionRecordRef },
    });

    const fedBack = await send(
      "warning-response.record-feedback",
      "command-feedback",
      feedbackPayload,
    );
    expect(fedBack.statusCode).toBe(200);
    expect(fedBack.json()).toEqual({
      kind: "succeeded",
      result: { kind: "feedback", feedbackRef },
    });

    // HTTP 层不缓存也不改写命令身份：同键同载荷重试转发完全相同的命令。
    const retried = await send(
      "warning-response.record-execution",
      "command-execution",
      executionPayload,
    );
    expect(retried.statusCode).toBe(200);
    expect(retried.json()).toEqual(executed.json());

    expect(humanCommands.map((command) => [command.kind, command.commandId])).toEqual([
      ["adopt-recommendation", "command-adopt"],
      ["return-recommendation", "command-decline"],
      ["record-execution", "command-execution"],
      ["record-feedback", "command-feedback"],
      ["record-execution", "command-execution"],
    ]);
    expect(humanCommands[4]).toEqual(humanCommands[2]);
    // 可选精确选择器原样经 strict 传输层到达 C41 端口，既未被丢弃也未被服务端补齐。
    expect(humanCommands[0]?.payload).toEqual(adoptPayload);
    expect(humanCommands[3]?.payload).toEqual(feedbackPayload);
    expect(humanCommands[0]).toMatchObject({ projectId: "project", actorId: "actor" });
    expect(humanCommands[0]?.authorization).toMatchObject({
      grantedActions: ["adopt-and-close-response"],
    });
    expect(legacyCommands).toHaveLength(0);
    expect(authorizedBranches).toEqual([
      "warning-response.adopt-recommendation",
      "warning-response.return-recommendation",
      "warning-response.record-execution",
      "warning-response.record-feedback",
      "warning-response.record-execution",
    ]);
    await app.close();
  });

  it("按单元落位的写命令缺单元参数在传输层以契约失败拒绝", async () => {
    const authorizedBranches: string[] = [];
    const humanCommands: HumanDecisionFeedbackCommandV1[] = [];
    const app = buildApi({
      access: accessStub((branch) => authorizedBranches.push(branch)),
      ports: {
        humanDecisionFeedback: humanDecisionFeedbackPort((command) => humanCommands.push(command)),
      },
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
      idGenerator: () => "request-id",
    });
    const url = "/api/v1/projects/project/commands/warning-response.adopt-recommendation";
    const headers = { ...jsonHeaders, cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token` };
    const body = humanDecisionBody("command-adopt", adoptPayload);
    const withoutUnit: Record<string, unknown> = { ...body };
    delete withoutUnit.unit;

    const missing = await app.inject({ method: "POST", url, headers, payload: withoutUnit });
    expect(missing.statusCode).toBe(400);
    expect(missing.json().code).toBe("CONTRACT_INVALID");
    expect(humanCommands).toHaveLength(0);

    const accepted = await app.inject({ method: "POST", url, headers, payload: body });
    expect(accepted.statusCode).toBe(200);
    // 单元参数逐字段搬进领域请求；授权范围由会话决定，不被单元参数改写。
    expect(humanCommands[0]).toMatchObject({ unit });
    await app.close();
  });

  it("单元端口独立激活，未注入的启动和维护入口不注册也不进入 OpenAPI", async () => {
    const branches = [
      "risk-identification.preflight-unit",
      "risk-identification.start-unit",
      "risk-identification.reassign-record",
      "engineering-data.maintain-process",
      "engineering-data.bind-process",
      "engineering-data.bind-segment",
      "engineering-data.bind-monitoring-series",
    ] as const;
    const calls: unknown[] = [];
    const app = buildApi({
      access: accessStub(),
      ports: {
        unitPreflight: async (command) => {
          calls.push(command);
          return {
            kind: "succeeded",
            result: {
              unit: command.unit!,
              canStart: false,
              missing: ["资料缺项"],
              readableSegmentCount: 0,
              unboundSegmentCount: 0,
            },
          };
        },
      },
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
    });
    try {
      const paths = (await app.inject({ method: "GET", url: "/api/v1/openapi.json" })).json().paths;
      const unit = {
        businessSpatialScopeRef: scope,
        engineeringProcessRef: {
          kind: "engineering-process",
          reference: { entityId: "ep", versionId: "1" },
        },
      };
      const headers = { ...jsonHeaders, cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token` };
      const payload = {
        ...sourceBody(),
        unit,
        payload: {
          projectRevisionRef: {
            kind: "project-revision",
            reference: { entityId: "project", versionId: "1" },
          },
        },
      };
      for (const branch of branches) {
        const path = `/api/v1/projects/{projectId}/commands/${branch}`;
        const response = await app.inject({
          method: "POST",
          url: path.replace("{projectId}", "project"),
          headers,
          payload,
        });
        if (branch === "risk-identification.preflight-unit") {
          expect(paths[path]).toBeDefined();
          expect(response.statusCode).toBe(200);
          expect(response.json()).toMatchObject({
            kind: "succeeded",
            result: { unit, canStart: false },
          });
        } else {
          expect(paths[path]).toBeUndefined();
          expect(response.statusCode).toBe(404);
        }
        expect(requiredActionsForBranchV1(branch)).toEqual([
          branch.startsWith("engineering-data.") || branch === "risk-identification.reassign-record"
            ? "manage-project"
            : "start-identification",
        ]);
      }
      expect(calls).toHaveLength(1);
      expect(calls[0]).toMatchObject({ kind: "preflight-unit", unit, projectId: "project" });
    } finally {
      await app.close();
    }
  });

  it("每条按单元落位的写命令路由条目在传输信封强制单元参数", () => {
    const entries = HTTP_ROUTE_CATALOG_V1.filter(
      (entry) => entry.mode === "command" && isUnitScopedCommandBranchV1(entry.branch),
    );
    expect(entries.map((entry) => entry.branch).sort()).toEqual(
      [...UNIT_SCOPED_COMMAND_BRANCHES_V1].sort(),
    );
    for (const entry of entries) {
      const result = entry.requestSchema.safeParse({
        schemaVersion: "1",
        commandId: "command-unit",
        idempotencyKey: "idempotency-unit",
        issuedAt: NOW,
        requestedSpatialScopeRefs: [scope],
        requestedSourceVersionRefs: [],
        payload: {},
      });
      expect(result.success, entry.branch).toBe(false);
      if (!result.success) {
        expect(
          result.error.issues.some((issue) => issue.path.join(".") === "unit"),
          entry.branch,
        ).toBe(true);
      }
    }
  });

  it("keeps the other record branches on the original port and each set unavailable without its port", async () => {
    const legacyAuthorized: string[] = [];
    const legacyRecorded: unknown[] = [];
    const legacyOnly = buildApi({
      access: accessStub((branch) => legacyAuthorized.push(branch)),
      ports: { warningResponse: warningResponsePort((command) => legacyRecorded.push(command)) },
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
      idGenerator: () => "request-id",
    });
    const acknowledgement = await legacyOnly.inject({
      method: "POST",
      url: "/api/v1/projects/project/commands/warning-response.acknowledge",
      headers: { ...jsonHeaders, cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token` },
      payload: humanDecisionBody("command-ack", {
        warningRecordRef: {
          kind: "warning-record",
          reference: { entityId: "warning", versionId: "1" },
        },
        warningResponseTaskRef: {
          kind: "warning-response-task",
          reference: { entityId: "task", versionId: "1" },
        },
      }),
    });
    expect(acknowledgement.statusCode).toBe(200);
    expect(legacyRecorded).toHaveLength(1);

    for (const [branch, commandId, payload] of [
      ["warning-response.adopt-recommendation", "command-adopt", adoptPayload],
      ["warning-response.record-execution", "command-execution", executionPayload],
      ["warning-response.record-feedback", "command-feedback", feedbackPayload],
    ] as const) {
      const unavailable = await legacyOnly.inject({
        method: "POST",
        url: `/api/v1/projects/project/commands/${branch}`,
        headers: { ...jsonHeaders, cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token` },
        payload: humanDecisionBody(commandId, payload),
      });
      expect(unavailable.statusCode).toBe(404);
      expect(unavailable.json().code).toBe("NOT_FOUND");
    }
    expect(legacyAuthorized).toEqual(["warning-response.acknowledge"]);
    expect(legacyRecorded).toHaveLength(1);
    await legacyOnly.close();

    const humanAuthorized: string[] = [];
    const humanRecorded: HumanDecisionFeedbackCommandV1[] = [];
    const humanOnly = buildApi({
      access: accessStub((branch) => humanAuthorized.push(branch)),
      ports: {
        humanDecisionFeedback: humanDecisionFeedbackPort((command) => humanRecorded.push(command)),
      },
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
      idGenerator: () => "request-id",
    });
    // 未注入端口时这些路由根本未注册：请求不进入 strict 解析、也不发生授权，故载荷内容与结果无关。
    for (const [branch, commandId, payload] of [
      ["warning-response.acknowledge", "command-ack", { warningRecordRef: {} }],
      ["warning-response.calculate-deviation", "command-deviation", {}],
      ["warning-response.create-calibration-suggestion", "command-calibration", {}],
    ] as const) {
      const unavailable = await humanOnly.inject({
        method: "POST",
        url: `/api/v1/projects/project/commands/${branch}`,
        headers: { ...jsonHeaders, cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token` },
        payload: humanDecisionBody(commandId, payload),
      });
      expect(unavailable.statusCode).toBe(404);
      expect(unavailable.json().code).toBe("NOT_FOUND");
    }
    expect(humanAuthorized).toEqual([]);
    expect(humanRecorded).toHaveLength(0);
    // 路由拆分不改变路径、分支、能力值，只改变承载端口。
    const recordBranches = [
      "warning-response.acknowledge",
      "warning-response.create-calibration-suggestion",
      "warning-response.adopt-recommendation",
      "warning-response.record-execution",
      "warning-response.record-feedback",
    ];
    const catalog = HTTP_ROUTE_CATALOG_V1.filter((entry) => recordBranches.includes(entry.branch));
    expect(catalog).toHaveLength(5);
    expect(
      catalog.map((entry) => [
        entry.branch,
        entry.domainKind,
        entry.portKey,
        entry.requiredActions,
      ]),
    ).toEqual([
      ["warning-response.acknowledge", "acknowledge", "warningResponse", ["acknowledge-warning"]],
      [
        "warning-response.create-calibration-suggestion",
        "create-calibration-suggestion",
        "warningResponse",
        ["submit-calibration-suggestion"],
      ],
      [
        "warning-response.adopt-recommendation",
        "adopt-recommendation",
        "humanDecisionFeedback",
        ["adopt-and-close-response"],
      ],
      [
        "warning-response.record-execution",
        "record-execution",
        "humanDecisionFeedback",
        ["record-execution-and-feedback"],
      ],
      [
        "warning-response.record-feedback",
        "record-feedback",
        "humanDecisionFeedback",
        ["record-execution-and-feedback"],
      ],
    ]);
    await humanOnly.close();
  });

  it("keeps server-side capability and strict payload checks on the human decision routes", async () => {
    const baseAccess = accessStub();
    const restrictedAccess: LocalIdentityAccessV1 = {
      ...baseAccess,
      authorize: async (request) => {
        const decision = await baseAccess.authorize(request);
        return {
          ...decision,
          context: { ...decision.context, grantedActions: ["read-project-business-facts"] },
        };
      },
    };
    const humanCommands: HumanDecisionFeedbackCommandV1[] = [];
    const app = buildApi({
      access: restrictedAccess,
      ports: {
        humanDecisionFeedback: humanDecisionFeedbackPort((command) => humanCommands.push(command)),
      },
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
      idGenerator: () => "request-id",
    });
    const invoke = (branch: string, commandId: string, payload: Record<string, unknown>) =>
      app.inject({
        method: "POST",
        url: `/api/v1/projects/project/commands/${branch}`,
        headers: { ...jsonHeaders, cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token` },
        payload: humanDecisionBody(commandId, payload),
      });

    const unauthorized = await invoke(
      "warning-response.adopt-recommendation",
      "command-adopt",
      adoptPayload,
    );
    expect(unauthorized.statusCode).toBe(404);
    expect(unauthorized.json().code).toBe("NOT_FOUND");

    const binding = await invoke("warning-response.record-feedback", "command-feedback", {
      ...feedbackPayload,
      binding: { forecastRunRef },
    });
    expect(binding.statusCode).toBe(400);
    expect(binding.json().code).toBe("CONTRACT_INVALID");

    const forgedRun = await invoke("warning-response.adopt-recommendation", "command-adopt", {
      ...adoptPayload,
      forecastRunRef,
    });
    expect(forgedRun.statusCode).toBe(400);
    expect(forgedRun.json().code).toBe("CONTRACT_INVALID");

    expect(humanCommands).toHaveLength(0);
    await app.close();
  });
});

describe("CH-3 仪表盘读面路由", () => {
  const queryBody = (payload: Record<string, unknown>) => ({
    schemaVersion: "1",
    queryId: "dashboard-query-1",
    requestedAt: NOW,
    requestedSpatialScopeRefs: [scope],
    requestedSourceVersionRefs: [],
    payload,
  });
  const postDashboard = (app: ReturnType<typeof buildApi>, payload: Record<string, unknown> = {}) =>
    app.inject({
      method: "POST",
      url: "/api/v1/projects/project/queries/projection.dashboard-read",
      headers: { ...jsonHeaders, cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token` },
      payload: queryBody(payload),
    });

  const dashboardResult = () => ({
    kind: "succeeded" as const,
    result: {
      kind: "risk-dashboard" as const,
      schemaVersion: "1" as const,
      projectId: "project",
      summaries: {
        riskRecords: {
          kind: "ready" as const,
          asOf: "2026-01-01T00:00:00.000Z",
          scope: { kind: "authorized-spaces" as const },
          data: { recordedVersionCount: 0, processCounts: [] },
        },
        assessments: {
          kind: "ready" as const,
          asOf: "2026-01-01T00:00:00.000Z",
          scope: { kind: "authorized-spaces" as const },
          data: { recordedAssessmentCount: 0, matrixLevelCounts: [] },
        },
        warnings: {
          kind: "ready" as const,
          asOf: "2026-01-01T00:00:00.000Z",
          scope: { kind: "authorized-spaces" as const },
          data: {
            openTaskCount: 0,
            openTaskWarningCount: 0,
            warningLevelCounts: [],
            unacknowledgedWarningCount: 0,
            unacknowledgedLevelCounts: [],
          },
        },
        reviews: {
          kind: "ready" as const,
          asOf: "2026-01-01T00:00:00.000Z",
          scope: { kind: "project" as const },
          data: { pendingCount: 0, reviewTypeCounts: [] },
        },
        documents: {
          kind: "ready" as const,
          asOf: "2026-01-01T00:00:00.000Z",
          scope: { kind: "authorized-spaces" as const },
          data: { sourceVersionCount: 0, parseStatusCounts: [], cleaningStatusCounts: [] },
        },
        monitoring: {
          kind: "ready" as const,
          asOf: "2026-01-01T00:00:00.000Z",
          scope: { kind: "authorized-spaces" as const },
          data: { seriesCount: 0, seriesWithBatchCount: 0, seriesWithSnapshotCount: 0 },
        },
      },
      timeline: {
        asOf: "2026-01-01T00:00:00.000000Z",
        items: [],
        sources: {
          riskRecords: { kind: "ready" as const },
          assessments: { kind: "ready" as const },
          warnings: { kind: "ready" as const },
        },
      },
    },
  });

  it("仪表盘读面走独立分支并把精确请求交给注入端口", async () => {
    const authorizedBranches: string[] = [];
    const seen: Record<string, unknown>[] = [];
    const app = buildApi({
      access: accessStub((branch) => authorizedBranches.push(branch)),
      ports: {
        riskDashboardRead: {
          read: async (query) => {
            seen.push(query);
            return dashboardResult();
          },
        },
      },
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
      idGenerator: () => "request-id",
    });

    const response = await postDashboard(app, { timelinePageSize: 10 });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      kind: "succeeded",
      result: { kind: "risk-dashboard" },
    });
    expect(authorizedBranches).toEqual(["projection.dashboard-read"]);
    expect(seen[0]).toMatchObject({
      projectId: "project",
      actorId: "actor",
      queryId: "dashboard-query-1",
      payload: { timelinePageSize: 10 },
    });
    await app.close();
  });

  it("未注入仪表盘端口时不注册该路由，不用假空统计代替真实读面", async () => {
    const app = buildApi({
      access: accessStub(),
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
      idGenerator: () => "request-id",
    });
    const response = await postDashboard(app);
    expect(response.statusCode).toBe(404);
    await app.close();
  });

  it("仪表盘下游返回非法结果时收口为安全终态错误，不透传半成品", async () => {
    const app = buildApi({
      access: accessStub(),
      ports: {
        riskDashboardRead: {
          read: async () =>
            ({
              kind: "succeeded",
              result: { kind: "risk-dashboard", schemaVersion: "1", projectId: "project" },
            }) as never,
        },
      },
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
      idGenerator: () => "request-id",
    });
    const response = await postDashboard(app);
    expect(response.statusCode).toBe(500);
    expect(response.json()).toMatchObject({ code: "TERMINAL_FAILURE", retryable: false });
    await app.close();
  });
});

describe("C32 read surface routes", () => {
  const queryBody = (payload: Record<string, unknown>) => ({
    schemaVersion: "1",
    queryId: "query-1",
    requestedAt: NOW,
    requestedSpatialScopeRefs: [scope],
    requestedSourceVersionRefs: [],
    payload,
  });
  const postQuery = (
    app: ReturnType<typeof buildApi>,
    branch: string,
    payload: Record<string, unknown>,
  ) =>
    app.inject({
      method: "POST",
      url: `/api/v1/projects/project/queries/${branch}`,
      headers: { ...jsonHeaders, cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token` },
      payload: queryBody(payload),
    });

  it("监测序列明细和目录共享授权分支", async () => {
    const authorizedBranches: string[] = [];
    const monitoringSeriesRef = {
      kind: "monitoring-series",
      reference: { entityId: "series", versionId: "1" },
    };
    const app = buildApi({
      access: accessStub((branch) => authorizedBranches.push(branch)),
      ports: {
        engineeringDataCatalog: {
          read: async (query) => {
            expect(query).toMatchObject({
              kind: "series-observations",
              projectId: "project",
              actorId: "actor",
              payload: { monitoringSeriesRef },
            });
            return {
              kind: "succeeded",
              result: { kind: "series-observations", monitoringSeriesRef, items: [] },
            };
          },
        },
      },
      publicOrigin: ORIGIN,
    });
    const response = await postQuery(app, "engineering-data.monitoring-catalog", {
      kind: "series-observations",
      monitoringSeriesRef,
    });
    expect(response.statusCode).toBe(200);
    expect(authorizedBranches).toEqual(["engineering-data.monitoring-catalog"]);
    await app.close();
  });

  it("routes governance-read, retrieval-result and result-read to their ports", async () => {
    const seen: Record<string, unknown>[] = [];
    const app = buildApi({
      access: accessStub(),
      ports: {
        knowledgeGovernanceRead: {
          read: async (query) => {
            seen.push({ port: "governance", kind: query.kind, payload: query.payload });
            return {
              kind: "succeeded",
              result: { kind: "list-definitions", items: [], totalCount: 0 },
            };
          },
        },
        knowledgeRetrievalRead: {
          read: async (query) => {
            seen.push({ port: "retrieval", kind: query.kind });
            return {
              kind: "succeeded",
              result: {
                kind: "hybrid-evidence",
                knowledgeQueryResultRef: query.payload.knowledgeQueryResultRef,
                policyRef: { entityId: "policy", versionId: "1" },
                generationRef: {
                  kind: "retrieval-generation",
                  reference: { entityId: "generation", versionId: "1" },
                },
                topK: 4,
                hits: [],
              },
            };
          },
        },
        projectionResultRead: {
          readPage: async (request) => {
            seen.push({ port: "projection", limit: request.limit, queryId: request.queryId });
            return { kind: "page", queryType: "run-view", items: [] };
          },
        },
      },
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
      idGenerator: () => "request-id",
    });
    const knowledgeQueryResultRef = {
      kind: "knowledge-query-result",
      reference: {
        entityId: "retrieval-query-result:project:q-1",
        versionId: "a".repeat(64),
      },
    };

    const governance = await postQuery(app, "knowledge-modeling.governance-read", {
      operation: "list-definitions",
      definitionType: "risk-mechanism",
    });
    expect(governance.statusCode).toBe(200);
    expect(governance.json()).toMatchObject({
      kind: "succeeded",
      result: { kind: "list-definitions", totalCount: 0 },
    });

    const retrieval = await postQuery(app, "knowledge-modeling.retrieval-result", {
      knowledgeQueryResultRef,
    });
    expect(retrieval.statusCode).toBe(200);
    expect(retrieval.json()).toMatchObject({
      kind: "succeeded",
      result: { kind: "hybrid-evidence", topK: 4 },
    });

    const projection = await postQuery(app, "projection.result-read", {
      queryResultRef: {
        kind: "query-result",
        reference: { entityId: "query-result-1", versionId: "1" },
      },
    });
    expect(projection.statusCode).toBe(200);
    expect(projection.json()).toMatchObject({
      kind: "succeeded",
      result: { kind: "page", queryType: "run-view" },
    });
    // readPage 的 limit 缺省由传输层补齐，游标未提供时不落到端口请求；
    // 复验身份字段必须透传信封 queryId，端口侧复验才能与本次签发的 invocationId 配对。
    expect(seen[2]).toMatchObject({ port: "projection", limit: 50, queryId: "query-1" });
    expect(seen.map((entry) => entry.port)).toEqual(["governance", "retrieval", "projection"]);
    await app.close();
  });

  it("carries the new knowledge body branches through the same result schema", async () => {
    const app = buildApi({
      access: accessStub(),
      ports: {
        knowledgeGovernanceRead: {
          read: async () => ({
            kind: "succeeded",
            result: {
              kind: "read-definition-release",
              releaseRef: {
                kind: "knowledge-release",
                reference: { entityId: "r", versionId: "1" },
              },
              definitionRef: {
                kind: "knowledge-definition",
                reference: { entityId: "d", versionId: "1" },
              },
              definitionType: "standard-library",
              revisionRef: {
                kind: "knowledge-revision",
                reference: { entityId: "rev", versionId: "1" },
              },
              effectiveFrom: NOW,
              evidenceReferences: [
                {
                  locator: { sourceSegmentId: "DOC1-S1-SEG1" },
                  sourceVersion: { entityId: "s", versionId: "v1" },
                },
              ],
              body: {
                definitionType: "standard-library",
                entries: [
                  {
                    entryId: "STD-1",
                    level: "national",
                    standardIdentity: "GB/T 50446",
                    standardVersion: "2017",
                    clauseRefs: ["4.1.2"],
                    applicability: {
                      constructionMethod: ["m"],
                      stratumCondition: ["s"],
                      engineeringStage: ["e"],
                    },
                    evidence: [
                      {
                        locator: { sourceSegmentId: "DOC1-S1-SEG1" },
                        sourceVersion: { entityId: "s", versionId: "v1" },
                      },
                    ],
                  },
                ],
              },
            },
          }),
        },
      },
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
      idGenerator: () => "request-id",
    });
    const response = await postQuery(app, "knowledge-modeling.governance-read", {
      operation: "read-definition-release",
      knowledgeReleaseRef: {
        kind: "knowledge-release",
        reference: { entityId: "r", versionId: "1" },
      },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      kind: "succeeded",
      result: {
        kind: "read-definition-release",
        definitionType: "standard-library",
        body: { definitionType: "standard-library", entries: [{ entryId: "STD-1" }] },
      },
    });
    await app.close();
  });

  it("rejects a governance body that leaves the result schema", async () => {
    const app = buildApi({
      access: accessStub(),
      ports: {
        knowledgeGovernanceRead: {
          read: async () => ({
            kind: "succeeded",
            result: {
              kind: "read-definition-release",
              releaseRef: {
                kind: "knowledge-release",
                reference: { entityId: "r", versionId: "1" },
              },
              definitionRef: {
                kind: "knowledge-definition",
                reference: { entityId: "d", versionId: "1" },
              },
              definitionType: "standard-library",
              revisionRef: {
                kind: "knowledge-revision",
                reference: { entityId: "rev", versionId: "1" },
              },
              effectiveFrom: NOW,
              evidenceReferences: [
                {
                  locator: { sourceSegmentId: "DOC1-S1-SEG1" },
                  sourceVersion: { entityId: "s", versionId: "v1" },
                },
              ],
              body: {
                definitionType: "standard-library",
                entries: [],
                surprise: true,
              },
            },
          }),
        },
      },
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
      idGenerator: () => "request-id",
    });
    const response = await postQuery(app, "knowledge-modeling.governance-read", {
      operation: "read-definition-release",
      knowledgeReleaseRef: {
        kind: "knowledge-release",
        reference: { entityId: "r", versionId: "1" },
      },
    });
    expect(response.statusCode).toBe(500);
    expect(response.json().code).toBe("TERMINAL_FAILURE");
    await app.close();
  });

  it("maps a failed projection readPage outcome to the failure envelope", async () => {
    const app = buildApi({
      access: accessStub(),
      ports: {
        projectionResultRead: {
          readPage: async () => ({
            kind: "failed",
            error: {
              code: "AUTHORIZATION_DENIED",
              category: "authorization",
              retryable: false,
              requiredActions: ["read-project-business-facts"],
              authorizationPolicyRef: { entityId: "policy", versionId: "1" },
              stageCode: "projection.result-read",
              occurredAt: NOW,
              causalRunId: "query-1",
            },
          }),
        },
      },
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
      idGenerator: () => "request-id",
    });
    const response = await postQuery(app, "projection.result-read", {
      queryResultRef: {
        kind: "query-result",
        reference: { entityId: "query-result-1", versionId: "1" },
      },
    });
    expect(response.statusCode).toBe(404);
    expect(response.json().code).toBe("NOT_FOUND");
    await app.close();
  });

  it("keeps the read-surface branches inactive and strict when the ports are absent", async () => {
    const app = appFor();
    for (const branch of [
      "engineering-data.context-read",
      "engineering-data.source-catalog",
      "engineering-data.monitoring-catalog",
      "engineering-data.read-result",
      "knowledge-modeling.governance-read",
      "knowledge-modeling.retrieval-result",
      "projection.result-read",
    ]) {
      const response = await postQuery(app, branch, {});
      expect(response.statusCode).toBe(404);
    }

    const active = buildApi({
      access: accessStub(),
      ports: {
        engineeringDataCatalog: {
          read: async () => {
            throw new Error("should not be reached");
          },
        },
      },
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
      idGenerator: () => "request-id",
    });
    // 契约外字段在 transport 严格信封处即被拒绝，不进入端口。
    const invalid = await postQuery(active, "engineering-data.monitoring-catalog", {
      leaked: true,
    });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json().code).toBe("CONTRACT_INVALID");
    await app.close();
    await active.close();
  });
});

describe("C33 read surface routes", () => {
  const queryBody = (payload: Record<string, unknown>) => ({
    schemaVersion: "1",
    queryId: "query-1",
    requestedAt: NOW,
    requestedSpatialScopeRefs: [scope],
    requestedSourceVersionRefs: [],
    payload,
  });
  const postQuery = (
    app: ReturnType<typeof buildApi>,
    branch: string,
    payload: Record<string, unknown>,
  ) =>
    app.inject({
      method: "POST",
      url: `/api/v1/projects/project/queries/${branch}`,
      headers: { ...jsonHeaders, cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token` },
      payload: queryBody(payload),
    });

  const runRef = {
    kind: "workflow-run" as const,
    reference: { entityId: "run-1", versionId: "1" },
  };

  it("routes the four risk-identification read branches to the read port", async () => {
    const seen: Record<string, unknown>[] = [];
    const authorizedBranches: string[] = [];
    const app = buildApi({
      access: accessStub((branch) => authorizedBranches.push(branch)),
      ports: {
        riskIdentificationRead: {
          read: async (query) => {
            seen.push({
              kind: query.kind,
              payload: query.payload,
              projectId: query.projectId,
              actorId: query.actorId,
            });
            if (query.kind === "run-list") {
              return { kind: "succeeded", result: { kind: "run-list", items: [] } };
            }
            if (query.kind === "record-catalog") {
              return { kind: "succeeded", result: { kind: "record-catalog", items: [] } };
            }
            return {
              kind: "succeeded",
              result: {
                kind: "run-read",
                runRef,
                stage: "I3",
                status: "waiting",
                stageEntries: [{ stage: "I0", status: "completed" }],
                workItemCoverage: [],
                mergeGroups: [],
                agentTaskRefs: [],
                approvalSubmissionRefs: [],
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
                startedBy: "actor",
                startedAt: NOW,
              },
            };
          },
        },
      },
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
      idGenerator: () => "request-id",
    });

    const runList = await postQuery(app, "risk-identification.run-list", { status: "waiting" });
    expect(runList.statusCode).toBe(200);
    expect(runList.json()).toMatchObject({
      kind: "succeeded",
      result: { kind: "run-list", items: [] },
    });

    const runRead = await postQuery(app, "risk-identification.run-read", { runRef });
    expect(runRead.statusCode).toBe(200);
    expect(runRead.json()).toMatchObject({
      kind: "succeeded",
      result: { kind: "run-read", stage: "I3", status: "waiting" },
    });

    const catalog = await postQuery(app, "risk-identification.record-catalog", {
      acceptanceKind: "review",
    });
    expect(catalog.statusCode).toBe(200);
    expect(catalog.json()).toMatchObject({
      kind: "succeeded",
      result: { kind: "record-catalog", items: [] },
    });

    const recordRead = await postQuery(app, "risk-identification.record-read", {
      riskRecordRef: {
        kind: "standardized-risk-record",
        reference: { entityId: "record-1", versionId: "1" },
      },
    });
    expect(recordRead.statusCode).toBe(200);

    expect(authorizedBranches).toEqual([
      "risk-identification.run-list",
      "risk-identification.run-read",
      "risk-identification.record-catalog",
      "risk-identification.record-read",
    ]);
    expect(seen.map((entry) => entry.kind)).toEqual([
      "run-list",
      "run-read",
      "record-catalog",
      "record-read",
    ]);
    expect(seen[0]).toMatchObject({
      projectId: "project",
      actorId: "actor",
      payload: { status: "waiting" },
    });
    expect(seen[1]).toMatchObject({ payload: { runRef } });
    await app.close();
  });

  it("详情接受精确引用与裸实体身份两种互斥选择，冲突选择在传输层被拒", async () => {
    const seen: Record<string, unknown>[] = [];
    const app = buildApi({
      access: accessStub(),
      ports: {
        riskIdentificationRead: {
          read: async (query) => {
            seen.push({ kind: query.kind, payload: query.payload });
            return {
              kind: "succeeded",
              result: {
                kind: "run-read",
                runRef,
                stage: "I3",
                status: "waiting",
                stageEntries: [{ stage: "I0", status: "completed" }],
                workItemCoverage: [],
                mergeGroups: [],
                agentTaskRefs: [],
                approvalSubmissionRefs: [],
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
                startedBy: "actor",
                startedAt: NOW,
              },
            };
          },
        },
      },
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
      idGenerator: () => "request-id",
    });

    const recordRef = {
      kind: "standardized-risk-record" as const,
      reference: { entityId: "record-1", versionId: "1" },
    };
    expect((await postQuery(app, "risk-identification.run-read", { runRef })).statusCode).toBe(200);
    expect(
      (await postQuery(app, "risk-identification.run-read", { runId: "run-1" })).statusCode,
    ).toBe(200);
    expect(
      (await postQuery(app, "risk-identification.record-read", { riskRecordRef: recordRef }))
        .statusCode,
    ).toBe(200);
    expect(
      (await postQuery(app, "risk-identification.record-read", { riskRecordId: "record-1" }))
        .statusCode,
    ).toBe(200);
    expect(seen.map((entry) => entry.payload)).toEqual([
      { runRef },
      { runId: "run-1" },
      { riskRecordRef: recordRef },
      { riskRecordId: "record-1" },
    ]);

    // 双选择与越权字段在传输层即被拒绝，不触达端口。
    const conflicting = await postQuery(app, "risk-identification.run-read", {
      runRef,
      runId: "run-1",
    });
    expect(conflicting.statusCode).toBe(400);
    expect(conflicting.json().code).toBe("CONTRACT_INVALID");
    const leaked = await postQuery(app, "risk-identification.record-read", {
      riskRecordId: "record-1",
      actorId: "actor",
    });
    expect(leaked.statusCode).toBe(400);
    expect(seen.length).toBe(4);
    await app.close();
  });

  it("routes review-audit.read to the queue read port", async () => {
    const seen: Record<string, unknown>[] = [];
    const authorizedBranches: string[] = [];
    const app = buildApi({
      access: accessStub((branch) => authorizedBranches.push(branch)),
      ports: {
        reviewAuditRead: {
          read: async (query) => {
            seen.push({ kind: query.kind, payload: query.payload });
            return { kind: "succeeded", result: { kind: "decision-queue", items: [] } };
          },
        },
      },
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
      idGenerator: () => "request-id",
    });

    const response = await postQuery(app, "review-audit.read", {
      kind: "decision-queue",
      status: "submitted",
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      kind: "succeeded",
      result: { kind: "decision-queue", items: [] },
    });
    expect(authorizedBranches).toEqual(["review-audit.read"]);
    expect(seen[0]).toMatchObject({ kind: "decision-queue", payload: { status: "submitted" } });
    await app.close();
  });

  it("maps a failed read outcome to the failure envelope", async () => {
    const app = buildApi({
      access: accessStub(),
      ports: {
        riskIdentificationRead: {
          read: async () => ({
            kind: "failed",
            error: {
              code: "AUTHORIZATION_DENIED",
              category: "authorization",
              retryable: false,
              requiredActions: ["read-project-business-facts"],
              authorizationPolicyRef: { entityId: "policy", versionId: "1" },
              stageCode: "risk-identification.record-read",
              occurredAt: NOW,
              causalRunId: "query-1",
            },
          }),
        },
      },
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
      idGenerator: () => "request-id",
    });
    const response = await postQuery(app, "risk-identification.record-read", {
      riskRecordRef: {
        kind: "standardized-risk-record",
        reference: { entityId: "record-1", versionId: "1" },
      },
    });
    expect(response.statusCode).toBe(404);
    expect(response.json().code).toBe("NOT_FOUND");
    await app.close();
  });

  it("keeps the C33 branches inactive and strict when the ports are absent", async () => {
    const app = appFor();
    for (const branch of [
      "risk-identification.run-list",
      "risk-identification.run-read",
      "risk-identification.record-catalog",
      "risk-identification.record-read",
      "review-audit.read",
    ]) {
      const response = await postQuery(app, branch, {});
      expect(response.statusCode).toBe(404);
    }

    const active = buildApi({
      access: accessStub(),
      ports: {
        reviewAuditRead: {
          read: async () => {
            throw new Error("should not be reached");
          },
        },
      },
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
      idGenerator: () => "request-id",
    });
    // 契约外字段在 transport 严格信封处即被拒绝，不进入端口。
    const invalid = await postQuery(active, "review-audit.read", { leaked: true });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json().code).toBe("CONTRACT_INVALID");
    await app.close();
    await active.close();
  });
});

describe("C34 assessment and warning-response read surface", () => {
  it("评估、总览报告和处置送审按单元定位当前访问修订，保留业务版本和显式授权范围", async () => {
    const access = accessStub();
    const requested: unknown[] = [];
    const business = { kind: "spatial-scope", reference: { entityId: "child", versionId: "2" } };
    const current = {
      kind: "spatial-scope" as const,
      reference: { entityId: "child", versionId: "access-child" },
    };
    const app = buildApi({
      access: {
        ...access,
        readCurrentSpatialScopeRef: async (_, id) => (id === "child" ? current : undefined),
        authorize: async (request) => {
          requested.push(request.requestedSpatialScopeRefs);
          return access.authorize(request);
        },
      },
      ports: {
        warningResponse: {
          ...warningResponsePort(() => {}),
          recommend: async (command) => {
            expect(command.unit?.businessSpatialScopeRef).toEqual(business);
            if (command.kind === "generate-recommendation")
              return {
                kind: "succeeded",
                result: { kind: "blocked", reasonCode: "site-context-missing" },
              };
            expect(command.payload).toMatchObject({ recommendationCandidateRef: targetRef });
            return { kind: "succeeded", result: { kind: "submitted", approvalSubmissionRef } };
          },
        },
        projection: {
          query: async (request) => {
            expect(request.unit?.businessSpatialScopeRef).toEqual(business);
            return {
              kind: "succeeded",
              result: {
                queryResultRef: {
                  kind: "query-result",
                  reference: { entityId: "overview", versionId: "1" },
                },
              },
            };
          },
          export: async () => {
            throw new Error("unused");
          },
          subscribe: async () => {
            throw new Error("unused");
          },
        },
        riskAssessmentRead: {
          read: async (query) => {
            expect(query.unit?.businessSpatialScopeRef).toEqual(business);
            return {
              kind: "succeeded",
              result: { kind: "pending-catalog", actorId: "actor", items: [], actions: [] },
            };
          },
        },
      },
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
    });
    const read = (requestedSpatialScopeRefs: unknown[], target = business, overview = false) =>
      app.inject({
        method: "POST",
        url: `/api/v1/projects/project/queries/${overview ? "projection.query" : "risk-assessment.read"}`,
        headers: { ...jsonHeaders, cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token` },
        payload: {
          ...c34QueryBody(
            overview
              ? {
                  queryType: "risk-overview",
                  projectRevisionRef: {
                    kind: "project-revision",
                    reference: { entityId: "project", versionId: "1" },
                  },
                }
              : {
                  operation: "pending-catalog",
                  riskInputKind: "external-risk-event",
                  spatialScopeRef: target,
                },
          ),
          requestedSpatialScopeRefs,
          unit: {
            businessSpatialScopeRef: target,
            engineeringProcessRef: {
              kind: "engineering-process",
              reference: { entityId: "ep", versionId: "1" },
            },
          },
        },
      });
    try {
      expect((await read([])).statusCode).toBe(200);
      expect((await read([scope])).statusCode).toBe(200);
      expect(
        (await read([], { ...business, reference: { entityId: "missing", versionId: "1" } }))
          .statusCode,
      ).toBe(404);
      expect((await read([], business, true)).statusCode).toBe(200);
      expect((await read([scope], business, true)).statusCode).toBe(200);
      for (const requestedSpatialScopeRefs of [[], [scope]]) {
        const submission = await app.inject({
          method: "POST",
          url: "/api/v1/projects/project/commands/warning-response.submit-recommendation",
          headers: { ...jsonHeaders, cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token` },
          payload: {
            ...humanDecisionBody("submit", {
              recommendationCandidateRef: targetRef,
              reason: "核对",
            }),
            requestedSpatialScopeRefs,
            unit: { ...unit, businessSpatialScopeRef: business },
          },
        });
        expect(submission.statusCode).toBe(200);
      }
      expect(requested).toEqual([[current], [scope], [current], [scope], [current], [scope]]);
      const generated = await app.inject({
        method: "POST",
        url: "/api/v1/projects/project/commands/warning-response.generate-recommendation",
        headers: { ...jsonHeaders, cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token` },
        payload: {
          ...humanDecisionBody("generate", {
            warningResponseTaskRef: {
              kind: "warning-response-task",
              reference: { entityId: "task", versionId: "1" },
            },
          }),
          requestedSpatialScopeRefs: [],
          unit: { ...unit, businessSpatialScopeRef: business },
        },
      });
      expect(generated.statusCode).toBe(200);
      expect(generated.json().result.reasonCode).toBe("site-context-missing");
      expect(requested.at(-1)).toEqual([current]);
    } finally {
      await app.close();
    }
  });

  const c34QueryBody = (payload: Record<string, unknown>) => ({
    schemaVersion: "1",
    queryId: "query-c34",
    requestedAt: NOW,
    requestedSpatialScopeRefs: [scope],
    requestedSourceVersionRefs: [],
    payload,
  });
  const c34CommandBody = (commandId: string, payload: Record<string, unknown>) =>
    humanDecisionBody(commandId, payload);

  const postQuery = (
    app: ReturnType<typeof buildApi>,
    branch: string,
    payload: Record<string, unknown>,
  ) =>
    app.inject({
      method: "POST",
      url: `/api/v1/projects/project/queries/${branch}`,
      headers: { ...jsonHeaders, cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token` },
      payload: c34QueryBody(payload),
    });

  const postCommand = (
    app: ReturnType<typeof buildApi>,
    branch: string,
    commandId: string,
    payload: Record<string, unknown>,
  ) =>
    app.inject({
      method: "POST",
      url: `/api/v1/projects/project/commands/${branch}`,
      headers: { ...jsonHeaders, cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token` },
      payload: c34CommandBody(commandId, payload),
    });

  const readBranches = ["risk-assessment.read", "warning-response.read"] as const;
  const governanceBranches = [
    "warning-response.calibration-review-outcome",
    "warning-response.calibration-governance-draft",
  ] as const;

  it("keeps every C34 branch inactive when the three ports are absent", async () => {
    const app = appFor();
    for (const branch of readBranches) {
      expect((await postQuery(app, branch, {})).statusCode).toBe(404);
    }
    for (const branch of governanceBranches) {
      expect((await postCommand(app, branch, "command-absent", {})).statusCode).toBe(404);
    }
    await app.close();
  });

  it("activates the read routes and their OpenAPI entries from the same catalog", async () => {
    const seen: Record<string, unknown>[] = [];
    const app = buildApi({
      access: accessStub(),
      ports: {
        riskAssessmentRead: {
          read: async (query) => {
            seen.push({ kind: query.kind, operation: query.payload.operation });
            return {
              kind: "succeeded",
              result: {
                kind: "resolve",
                actorId: "actor-1",
                targetKind: "record",
                // 读 stub 按 Schema 构造：解析结果带获准动作，缺字段必须被结果边界拒绝。
                actions: [],
              },
            } as never;
          },
        },
        warningResponseRead: {
          read: async (query) => {
            seen.push({ kind: query.kind, operation: query.payload.operation });
            return {
              kind: "succeeded",
              result: {
                kind: "overview",
                actorId: "actor-1",
                openTaskCount: 0,
                warningCount: 0,
                levelCounts: [],
                asOf: NOW,
                actions: [],
              },
            } as never;
          },
        },
      },
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
      idGenerator: () => "request-id",
    });

    const openapi = await app.inject({ method: "GET", url: "/api/v1/openapi.json" });
    const spec = openapi.json() as { paths: Record<string, unknown> };
    expect(spec.paths["/api/v1/projects/{projectId}/queries/risk-assessment.read"]).toBeDefined();
    expect(spec.paths["/api/v1/projects/{projectId}/queries/warning-response.read"]).toBeDefined();
    // 未注入校准治理端口时，治理路径不得出现在 OpenAPI 中。
    expect(
      spec.paths[
        "/api/v1/projects/{projectId}/commands/warning-response.calibration-review-outcome"
      ],
    ).toBeUndefined();

    // 顶层查询信封 kind 固定为 read，业务判别落在 payload.operation。
    expect(
      (
        await postQuery(app, "risk-assessment.read", {
          operation: "resolve",
          entityId: "ASSESS-1",
          targetKind: "record",
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (await postQuery(app, "warning-response.read", { operation: "overview" })).statusCode,
    ).toBe(200);
    expect(seen.map((entry) => entry.kind)).toEqual(["read", "read"]);
    expect(seen.map((entry) => entry.operation)).toEqual(["resolve", "overview"]);

    // 越界分页、未知 operation 与客户端自带主体字段在契约边界被拒绝，不进入端口。
    const before = seen.length;
    expect(
      (await postQuery(app, "risk-assessment.read", { operation: "not-an-operation" })).statusCode,
    ).toBe(400);
    expect(
      (await postQuery(app, "risk-assessment.read", { operation: "record-catalog", pageSize: 51 }))
        .statusCode,
    ).toBe(400);
    expect(
      (await postQuery(app, "warning-response.read", { operation: "overview", actorId: "x" }))
        .statusCode,
    ).toBe(400);
    expect(seen.length).toBe(before);
    await app.close();
  });

  it("binds the governance routes to the calibration port by each command's own branch", async () => {
    const calls: string[] = [];
    const authorizedBranches: string[] = [];
    const app = buildApi({
      access: accessStub((branch) => authorizedBranches.push(branch)),
      ports: {
        calibrationGovernance: {
          recordReviewOutcome: async (command) => {
            calls.push(command.kind);
            return {
              kind: "succeeded",
              result: {
                calibrationSuggestionRef: command.payload.calibrationSuggestionRef,
                outcome: "rejected",
                deviationRecordRef: {
                  kind: "deviation-record",
                  reference: { entityId: "d", versionId: "1" },
                },
                deviationRecordVersionId: "1",
              },
            } as never;
          },
          createGovernanceDraft: async () => {
            calls.push("create-calibration-governance-draft");
            return {
              kind: "succeeded",
              result: {
                governanceDraftRef: { entityId: "g", versionId: "1" },
                knowledgeRevisionRef: {
                  kind: "knowledge-revision",
                  reference: { entityId: "k", versionId: "1" },
                },
                candidateArtifactRef: {
                  kind: "content-artifact",
                  reference: { entityId: "c", versionId: "1" },
                },
                deviationRecordRef: {
                  kind: "deviation-record",
                  reference: { entityId: "d", versionId: "1" },
                },
                deviationRecordVersionId: "1",
              },
            } as never;
          },
        },
      },
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
      idGenerator: () => "request-id",
    });

    const suggestionRef = {
      kind: "calibration-suggestion" as const,
      reference: { entityId: "sug-1", versionId: "1" },
    };
    const decisionRef = {
      kind: "approval-decision" as const,
      reference: { entityId: "dec-1", versionId: "1" },
    };

    expect(
      (
        await postCommand(app, "warning-response.calibration-review-outcome", "command-reject", {
          schemaVersion: "1",
          calibrationSuggestionRef: suggestionRef,
          approvalDecisionRef: decisionRef,
          outcome: "reject",
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await postCommand(app, "warning-response.calibration-governance-draft", "command-draft", {
          schemaVersion: "1",
          calibrationSuggestionRef: suggestionRef,
          approvalDecisionRef: decisionRef,
          outcome: "approve-draft-creation",
        })
      ).statusCode,
    ).toBe(200);

    expect(calls).toEqual([
      "record-calibration-review-outcome",
      "create-calibration-governance-draft",
    ]);
    // 入口授权精确绑定本次命令与分支，不用建议创建分支代签。
    expect(authorizedBranches).toContain("warning-response.calibration-review-outcome");
    expect(authorizedBranches).toContain("warning-response.calibration-governance-draft");
    expect(authorizedBranches).not.toContain("warning-response.create-calibration-suggestion");

    // 错误 outcome 在契约边界被拒绝，不进入端口，也不转移决定。
    expect(
      (
        await postCommand(app, "warning-response.calibration-review-outcome", "command-mismatch", {
          schemaVersion: "1",
          calibrationSuggestionRef: suggestionRef,
          approvalDecisionRef: decisionRef,
          outcome: "approve-draft-creation",
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await postCommand(
          app,
          "warning-response.calibration-governance-draft",
          "command-mismatch-2",
          {
            schemaVersion: "1",
            calibrationSuggestionRef: suggestionRef,
            approvalDecisionRef: decisionRef,
            outcome: "reject",
          },
        )
      ).statusCode,
    ).toBe(400);
    expect(calls).toHaveLength(2);
    await app.close();
  });

  it("rejects the peer governance branch's success shape on each route", async () => {
    // 两条治理分支的成功形状不同：任一分支返回对方的成功结果都必须被结果 Schema 拒绝，
    // 公共包装不得为了通过而放宽内部结果。
    const suggestionRef = {
      kind: "calibration-suggestion" as const,
      reference: { entityId: "sug-1", versionId: "1" },
    };
    const decisionRef = {
      kind: "approval-decision" as const,
      reference: { entityId: "dec-1", versionId: "1" },
    };
    const draftShape = {
      governanceDraftRef: { entityId: "g", versionId: "1" },
      knowledgeRevisionRef: {
        kind: "knowledge-revision" as const,
        reference: { entityId: "k", versionId: "1" },
      },
      candidateArtifactRef: {
        kind: "content-artifact" as const,
        reference: { entityId: "c", versionId: "1" },
      },
      deviationRecordRef: {
        kind: "deviation-record" as const,
        reference: { entityId: "d", versionId: "1" },
      },
      deviationRecordVersionId: "1",
    };
    const reviewShape = {
      calibrationSuggestionRef: suggestionRef,
      outcome: "rejected" as const,
      deviationRecordRef: {
        kind: "deviation-record" as const,
        reference: { entityId: "d", versionId: "1" },
      },
      deviationRecordVersionId: "1",
    };
    const app = buildApi({
      access: accessStub(),
      ports: {
        calibrationGovernance: {
          // 复核分支返回草案形状，草案分支返回复核形状：两条都必须失败闭合。
          recordReviewOutcome: async () => ({ kind: "succeeded", result: draftShape }) as never,
          createGovernanceDraft: async () => ({ kind: "succeeded", result: reviewShape }) as never,
        },
      },
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
      idGenerator: () => "request-id",
    });

    const reviewResponse = await postCommand(
      app,
      "warning-response.calibration-review-outcome",
      "command-shape-reject",
      {
        schemaVersion: "1",
        calibrationSuggestionRef: suggestionRef,
        approvalDecisionRef: decisionRef,
        outcome: "reject",
      },
    );
    const draftResponse = await postCommand(
      app,
      "warning-response.calibration-governance-draft",
      "command-shape-draft",
      {
        schemaVersion: "1",
        calibrationSuggestionRef: suggestionRef,
        approvalDecisionRef: decisionRef,
        outcome: "approve-draft-creation",
      },
    );
    expect(reviewResponse.statusCode).toBe(500);
    expect(draftResponse.statusCode).toBe(500);
    expect(reviewResponse.json()).toMatchObject({ code: "TERMINAL_FAILURE", retryable: false });
    expect(draftResponse.json()).toMatchObject({ code: "TERMINAL_FAILURE", retryable: false });
    await app.close();
  });
});

describe("C35 有界窄读与系统面路由", () => {
  const jsonHeaders = { "content-type": "application/json", origin: ORIGIN };
  const cookieHeaders = {
    ...jsonHeaders,
    cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token`,
  };
  const queryBody = (payload: Record<string, unknown>) => ({
    schemaVersion: "1",
    queryId: "query-1",
    requestedAt: NOW,
    requestedSpatialScopeRefs: [scope],
    requestedSourceVersionRefs: [],
    payload,
  });
  const postQuery = (
    app: ReturnType<typeof buildApi>,
    branch: string,
    payload: Record<string, unknown>,
  ) =>
    app.inject({
      method: "POST",
      url: `/api/v1/projects/project/queries/${branch}`,
      headers: cookieHeaders,
      payload: queryBody(payload),
    });
  const buildWithPorts = (ports: ApiPortsV1, onAuthorize?: (branch: string) => void) =>
    buildApi({
      access: accessStub(onAuthorize),
      ports,
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
      idGenerator: () => "request-id",
    });

  it("routes the three business reads to their own ports and authorizes each branch", async () => {
    const authorizedBranches: string[] = [];
    const seen: Record<string, unknown>[] = [];
    const app = buildWithPorts(
      {
        agentTaskRead: {
          read: async (query) => {
            seen.push(query);
            return {
              kind: "succeeded",
              result: { kind: "list", items: [], asOfRecordedAt: NOW },
            };
          },
        },
        reviewAuditRead: {
          read: async (query) => {
            seen.push(query);
            return {
              kind: "succeeded",
              result: { kind: "activities", items: [], asOfRecordedAt: NOW },
            };
          },
        },
        projectionReportRead: {
          read: async (query) => {
            seen.push(query);
            return { kind: "succeeded", result: { kind: "policies", items: [] } };
          },
        },
      },
      (branch) => authorizedBranches.push(branch),
    );

    const detail = await postQuery(app, "agent-task.read", { kind: "list", pageSize: 25 });
    expect(detail.statusCode).toBe(200);
    expect(detail.json()).toMatchObject({ kind: "succeeded", result: { kind: "list" } });

    const activities = await postQuery(app, "review-audit.read", {
      kind: "activities",
      pageSize: 25,
    });
    expect(activities.statusCode).toBe(200);

    const policies = await postQuery(app, "projection.report-read", { kind: "policies" });
    expect(policies.statusCode).toBe(200);

    expect(authorizedBranches).toEqual([
      "agent-task.read",
      "review-audit.read",
      "projection.report-read",
    ]);
    expect(seen.map((value) => value.kind)).toEqual(["list", "activities", "policies"]);
  });

  it("keeps the three business reads inactive and strict without their ports", async () => {
    const app = buildWithPorts({});
    for (const branch of ["agent-task.read", "review-audit.read", "projection.report-read"]) {
      const response = await postQuery(app, branch, { kind: "policies" });
      expect(response.statusCode).toBe(404);
    }
    // 目录与 OpenAPI 同源：未注入时这些路径不出现在 OpenAPI 文档里。
    const document = await app
      .inject({ method: "GET", url: "/api/v1/openapi.json" })
      .then((response) => response.json() as { paths: Record<string, unknown> });
    for (const branch of ["agent-task.read", "review-audit.read", "projection.report-read"]) {
      expect(document.paths[`/api/v1/projects/project/queries/${branch}`]).toBeUndefined();
    }
  });

  const administrationStub = (
    seen: { reads: unknown[]; commands: unknown[] },
    isAdministrator: boolean,
  ) => ({
    read: async (query: unknown) => {
      seen.reads.push(query);
      const kind = (query as { kind: string }).kind;
      if (kind !== "identity" && !isAdministrator)
        return {
          kind: "failed",
          error: {
            stage: "system-administration",
            occurredAt: NOW,
            diagnosticRef: {
              kind: "diagnostic-artifact",
              reference: { entityId: "diag", versionId: "1" },
            },
            contextRefs: [],
            code: "AUTHORIZATION_DENIED",
            retryable: false,
            requiredActions: ["read-project-business-facts"],
            authorizationPolicyRef: { entityId: "policy", versionId: "1" },
          },
        };
      return {
        kind: "succeeded",
        result:
          kind === "identity"
            ? { kind: "identity", isSystemAdministrator: isAdministrator, allowedActions: [] }
            : { kind, items: [], projectId: "project-1" },
      };
    },
    execute: async (command: unknown) => {
      seen.commands.push(command);
      return {
        kind: "succeeded",
        result: {
          kind: "account",
          resultRef: { entityId: "account-1", versionId: "1" },
          references: [],
        },
      };
    },
  });

  it("takes the administration session from the cookie and never from the body", async () => {
    const seen = { reads: [] as unknown[], commands: [] as unknown[] };
    const app = buildWithPorts({ systemAdministration: administrationStub(seen, true) });

    const identity = await app.inject({
      method: "GET",
      url: "/api/v1/administration",
      headers: { cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token` },
    });
    expect(identity.statusCode).toBe(200);
    expect(identity.json()).toMatchObject({
      kind: "succeeded",
      result: { kind: "identity", isSystemAdministrator: true },
    });
    expect(seen.reads[0]).toMatchObject({ kind: "identity", sessionToken: "opaque-token" });

    const accounts = await app.inject({
      method: "POST",
      url: "/api/v1/administration/queries",
      headers: cookieHeaders,
      payload: {
        schemaVersion: "1",
        queryId: "query-1",
        requestedAt: NOW,
        payload: { kind: "accounts" },
      },
    });
    expect(accounts.statusCode).toBe(200);

    const command = await app.inject({
      method: "POST",
      url: "/api/v1/administration/commands",
      headers: cookieHeaders,
      payload: {
        schemaVersion: "1",
        commandId: "command-1",
        idempotencyKey: "idem-1",
        issuedAt: NOW,
        payload: {
          kind: "create-account",
          expectedVersion: "none",
          loginName: "manager002",
          displayName: "Risk manager",
          password: "Str0ng-Passphrase-1",
        },
      },
    });
    expect(command.statusCode).toBe(200);
    expect(seen.commands[0]).toMatchObject({
      commandId: "command-1",
      idempotencyKey: "idem-1",
      sessionToken: "opaque-token",
      payload: { kind: "create-account", loginName: "manager002" },
    });
    // 客户端不得自带授权引用：服务端从 Cookie 会话注入。
    expect(seen.commands[0]).not.toHaveProperty("authorizationContextRef");
  });

  it("rejects a client-supplied session token in administration payloads", async () => {
    const seen = { reads: [] as unknown[], commands: [] as unknown[] };
    const app = buildWithPorts({ systemAdministration: administrationStub(seen, true) });
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/administration/queries",
      headers: cookieHeaders,
      payload: {
        schemaVersion: "1",
        queryId: "query-1",
        requestedAt: NOW,
        payload: { kind: "identity", sessionToken: "forged" },
      },
    });
    expect(response.statusCode).toBe(400);
    expect(seen.reads).toHaveLength(0);
  });

  it("系统知识命令仅接收系统范围，交由会话授权的治理端口执行", async () => {
    const releaseRef = {
      kind: "knowledge-release" as const,
      reference: { entityId: "public", versionId: "1" },
    };
    const seen: unknown[] = [];
    const app = buildWithPorts({
      systemAdministration: administrationStub({ reads: [], commands: [] }, true),
      systemKnowledgeGovernance: {
        async governSystem(input) {
          seen.push(input);
          return {
            kind: "succeeded",
            result: { kind: "release", knowledgeReleaseRef: releaseRef },
          };
        },
      },
    });
    const url = "/api/v1/operations/knowledge/commands";
    const command = {
      schemaVersion: "1",
      commandId: "public-stop",
      idempotencyKey: "public-stop",
      issuedAt: NOW,
      scope: "system",
      action: { kind: "deactivate-release", releaseRef, reasonCode: "superseded" },
    };
    try {
      for (const payload of [
        { ...command, scope: "project" },
        { ...command, projectId: "private" },
      ])
        expect(
          (await app.inject({ method: "POST", url, headers: cookieHeaders, payload })).statusCode,
        ).toBe(400);
      expect(
        (await app.inject({ method: "POST", url, headers: cookieHeaders, payload: command }))
          .statusCode,
      ).toBe(200);
      expect(seen).toEqual([{ sessionToken: "opaque-token", command }]);
      const paths = (await app.inject({ method: "GET", url: "/api/v1/openapi.json" })).json().paths;
      expect(paths[url].post.operationId).toBe("riskflow_knowledge-governance-command");
    } finally {
      await app.close();
    }
  });

  it("requires the current administrator proof before serving operations queries", async () => {
    const operations: unknown[] = [];
    const provider = {
      read: async (request: unknown) => {
        operations.push(request);
        return {
          kind: "succeeded",
          result: { kind: "health", capturedAt: NOW, components: [] },
        };
      },
    };

    const denied = buildWithPorts({
      systemAdministration: administrationStub({ reads: [], commands: [] }, false),
      systemOperationsRead: provider,
    });
    const deniedResponse = await denied.inject({
      method: "POST",
      url: "/api/v1/operations/queries",
      headers: cookieHeaders,
      payload: {
        schemaVersion: "1",
        queryId: "query-1",
        requestedAt: NOW,
        payload: { kind: "health" },
      },
    });
    expect(deniedResponse.statusCode).toBe(404);
    expect(operations).toHaveLength(0);

    const allowed = buildWithPorts({
      systemAdministration: administrationStub({ reads: [], commands: [] }, true),
      systemOperationsRead: provider,
    });
    const allowedResponse = await allowed.inject({
      method: "POST",
      url: "/api/v1/operations/queries",
      headers: cookieHeaders,
      payload: {
        schemaVersion: "1",
        queryId: "query-1",
        requestedAt: NOW,
        payload: { kind: "health" },
      },
    });
    expect(allowedResponse.statusCode).toBe(200);
    expect(operations).toHaveLength(1);
  });

  it("activates the four system routes only when every required port is injected", async () => {
    const paths = [
      "/api/v1/administration",
      "/api/v1/administration/queries",
      "/api/v1/administration/commands",
      "/api/v1/operations/queries",
    ];
    const withoutOperations = buildWithPorts({
      systemAdministration: administrationStub({ reads: [], commands: [] }, true),
    });
    const withoutOperationsDocument = await withoutOperations
      .inject({ method: "GET", url: "/api/v1/openapi.json" })
      .then((response) => response.json() as { paths: Record<string, unknown> });
    for (const path of paths.slice(0, 3)) {
      expect(withoutOperationsDocument.paths[path]).toBeDefined();
    }
    expect(withoutOperationsDocument.paths[paths[3]]).toBeUndefined();

    const withoutAdministration = buildWithPorts({
      systemOperationsRead: {
        read: async () => ({
          kind: "succeeded",
          result: { kind: "health", capturedAt: NOW, components: [] },
        }),
      },
    });
    const withoutAdministrationResponse = await withoutAdministration.inject({
      method: "POST",
      url: "/api/v1/operations/queries",
      headers: cookieHeaders,
      payload: {
        schemaVersion: "1",
        queryId: "query-1",
        requestedAt: NOW,
        payload: { kind: "health" },
      },
    });
    expect(withoutAdministrationResponse.statusCode).toBe(404);
  });

  it("denies the administration identity read without a session cookie", async () => {
    const seen = { reads: [] as unknown[], commands: [] as unknown[] };
    const app = buildWithPorts({ systemAdministration: administrationStub(seen, true) });
    const response = await app.inject({ method: "GET", url: "/api/v1/administration" });
    expect(response.statusCode).toBe(401);
    expect(seen.reads).toHaveLength(0);
  });

  it("reports unconfigured health components as unknown and enforces the item bound", async () => {
    const withoutProbe = await collectSystemOperationsHealth({
      capturedAt: NOW,
      now: () => new Date(NOW),
    });
    expect(withoutProbe.components).toHaveLength(SYSTEM_OPERATIONS_COMPONENT_IDS_V1.length);
    for (const component of withoutProbe.components) {
      expect(component.status).toBe("unknown");
      expect(component.reasonCode).toBe("PROBE_NOT_CONFIGURED");
    }

    const withFailingProbe = await collectSystemOperationsHealth({
      capturedAt: NOW,
      now: () => new Date(NOW),
      probe: async () => {
        throw new Error("probe blew up with secret detail");
      },
    });
    for (const component of withFailingProbe.components) {
      expect(component.status).toBe("unknown");
      // 失败原因只保留稳定码，不把异常文本当成 reasonCode 泄露。
      expect(component.reasonCode).toBe("PROBE_FAILED");
    }

    const partiallyAvailable = await collectSystemOperationsHealth({
      capturedAt: NOW,
      now: () => new Date(NOW),
      probe: async (componentId) =>
        componentId === "api" ? { status: "available" as const } : { status: "unknown" as const },
    });
    expect(
      partiallyAvailable.components.find((component) => component.componentId === "api")?.status,
    ).toBe("available");
    expect(partiallyAvailable.components.length).toBeLessThanOrEqual(SYSTEM_OPERATIONS_ITEM_MAX_V1);
  });

  it("runs each concurrent request inside its own host request scope", async () => {
    // 宿主注入的 runRequest 承载授权捕获的来源；两个请求都完成授权后才放行领域调用，
    // 因此领域调用读到的来源只能来自各自请求的作用域。
    const scopeStore = new AsyncLocalStorage<{ source?: string }>();
    const base = accessStub();
    let waiting = 2;
    let release: (() => void) | undefined;
    const bothAuthorized = new Promise<void>((resolve) => {
      release = resolve;
    });
    const seen: Array<{ readonly actorId: string; readonly source: string | undefined }> = [];
    const app = buildApi({
      access: {
        ...base,
        authorize: async (request) => {
          const sessionToken =
            request.invocation.kind === "human-session" ? request.invocation.sessionToken : "none";
          const current = scopeStore.getStore();
          if (current !== undefined) current.source = sessionToken;
          if (--waiting === 0) release?.();
          await bothAuthorized;
          const decision = await base.authorize(request);
          return { ...decision, context: { ...decision.context, actorId: sessionToken } };
        },
      },
      ports: {
        engineeringData: engineeringPort((command) => {
          const applied = command as { readonly authorization: { readonly actorId: string } };
          seen.push({
            actorId: applied.authorization.actorId,
            source: scopeStore.getStore()?.source,
          });
        }),
      },
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
      idGenerator: () => "request-id",
      runRequest: <T>(operation: () => T): T => scopeStore.run({}, operation),
    });

    const responses = await Promise.all(
      ["session-a", "session-b"].map((sessionToken, index) =>
        app.inject({
          method: "POST",
          url: "/api/v1/projects/project/commands/engineering-data.register-source-delivery",
          headers: { ...jsonHeaders, cookie: `${HTTP_COOKIE_NAME_V1}=${sessionToken}` },
          payload: {
            ...sourceBody(),
            commandId: `command-${index}`,
            idempotencyKey: `idempotency-${index}`,
          },
        }),
      ),
    );

    for (const response of responses) expect(response.statusCode).toBe(200);
    expect(seen).toHaveLength(2);
    expect(seen.map((entry) => entry.actorId).sort()).toEqual(["session-a", "session-b"]);
    for (const entry of seen) expect(entry.source).toBe(entry.actorId);
    await app.close();
  });
});

describe("C19 applicable-rule-set assembly route", () => {
  const assemblyPayload = () => ({
    preparationSnapshotRef: {
      kind: "assessment-preparation-snapshot" as const,
      reference: { entityId: "preparation", versionId: "1" },
    },
    requiredAt: NOW,
    scoringPolicyRef: { entityId: "scoring-policy", versionId: "1" },
    assemblyPolicyRef: { entityId: "scoring-policy", versionId: "1" },
    compatibilityRef: { entityId: "scoring-policy", versionId: "1" },
    configurationSetRef: { entityId: "configuration-set", versionId: "1" },
  });

  const assemblyBody = (commandId: string, payload: Record<string, unknown>) => ({
    schemaVersion: "1",
    commandId,
    idempotencyKey: `idempotency-${commandId}`,
    issuedAt: NOW,
    requestedSpatialScopeRefs: [scope],
    requestedSourceVersionRefs: [],
    payload,
  });

  const postAssembly = (
    app: ReturnType<typeof buildApi>,
    commandId: string,
    payload: Record<string, unknown>,
  ) =>
    app.inject({
      method: "POST",
      url: "/api/v1/projects/project/commands/knowledge-modeling.assemble-applicable-rule-set",
      headers: { ...jsonHeaders, cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token` },
      payload: assemblyBody(commandId, payload),
    });

  it("keeps the branch inactive and out of OpenAPI until the narrow port is injected", async () => {
    const app = appFor();
    expect((await postAssembly(app, "command-absent", assemblyPayload())).statusCode).toBe(404);
    const spec = (await app.inject({ method: "GET", url: "/api/v1/openapi.json" })).json() as {
      paths: Record<string, unknown>;
    };
    expect(
      spec.paths[
        "/api/v1/projects/{projectId}/commands/knowledge-modeling.assemble-applicable-rule-set"
      ],
    ).toBeUndefined();
    await app.close();
  });

  it("dispatches succeeded, waiting and failed outcomes with the envelope identity", async () => {
    const calls: Parameters<ApplicableRuleSetAssemblyPortV1["assemble"]>[0][] = [];
    const authorizedBranches: string[] = [];
    const assemblyPort: ApplicableRuleSetAssemblyPortV1 = {
      assemble: async (command) => {
        calls.push(command);
        if (command.commandId === "command-wait") {
          return {
            kind: "waiting",
            waiting: {
              kind: "user-confirmation",
              userConfirmationRef: {
                kind: "user-confirmation",
                reference: { entityId: "confirmation", versionId: "1" },
              },
            },
          };
        }
        if (command.commandId === "command-fail") {
          return {
            kind: "failed",
            error: {
              code: "STALE_VERSION",
              category: "concurrency",
              retryable: false,
              targetRef: {
                kind: "assessment-preparation-snapshot",
                reference: { entityId: "preparation", versionId: "1" },
              },
              stageCode: "assemble-applicable-rule-set",
              occurredAt: NOW,
              causalRunId: command.commandId,
            },
          };
        }
        return {
          kind: "succeeded",
          result: {
            applicableRuleSetRevisionRef: {
              kind: "knowledge-revision",
              reference: { entityId: "revision", versionId: "1" },
            },
            applicableRuleSetArtifactRef: {
              kind: "content-artifact",
              reference: { entityId: "artifact", versionId: "1" },
            },
            applicableRuleSetReleaseRef: {
              kind: "knowledge-release",
              reference: { entityId: "release", versionId: "1" },
            },
            assessmentBasisReleaseSetRef: {
              kind: "assessment-basis-release-set",
              reference: { entityId: "basis", versionId: "1" },
            },
          },
        };
      },
    };
    const app = buildApi({
      access: accessStub((branch) => authorizedBranches.push(branch)),
      ports: { applicableRuleSetAssembly: assemblyPort },
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
      idGenerator: () => "request-id",
    });

    const succeeded = await postAssembly(app, "command-ok", assemblyPayload());
    expect(succeeded.statusCode).toBe(200);
    expect(succeeded.json()).toMatchObject({
      kind: "succeeded",
      result: {
        applicableRuleSetRevisionRef: { kind: "knowledge-revision" },
        applicableRuleSetArtifactRef: { kind: "content-artifact" },
      },
    });
    // 工程、主体与记录时间边界只取服务端信封，payload 原样透传。
    expect(calls[0]).toMatchObject({
      kind: "assemble-applicable-rule-set",
      projectId: "project",
      actorId: "actor",
      issuedAt: NOW,
      payload: assemblyPayload(),
    });

    const waiting = await postAssembly(app, "command-wait", assemblyPayload());
    expect(waiting.statusCode).toBe(202);
    expect(waiting.json()).toMatchObject({
      kind: "waiting",
      waiting: { kind: "user-confirmation" },
    });

    const failed = await postAssembly(app, "command-fail", assemblyPayload());
    expect(failed.statusCode).toBe(409);
    expect(failed.json().code).toBe("STALE_VERSION");

    expect(authorizedBranches).toEqual([
      "knowledge-modeling.assemble-applicable-rule-set",
      "knowledge-modeling.assemble-applicable-rule-set",
      "knowledge-modeling.assemble-applicable-rule-set",
    ]);
    await app.close();
  });

  it("denies a caller without the govern capability and rejects caller-supplied applicability", async () => {
    const baseAccess = accessStub();
    const restrictedAccess: LocalIdentityAccessV1 = {
      ...baseAccess,
      authorize: async (request) => {
        const decision = await baseAccess.authorize(request);
        return {
          ...decision,
          context: { ...decision.context, grantedActions: ["read-project-business-facts"] },
        };
      },
    };
    const calls: unknown[] = [];
    const app = buildApi({
      access: restrictedAccess,
      ports: {
        applicableRuleSetAssembly: {
          assemble: async (command) => {
            calls.push(command);
            throw new Error("should not be reached");
          },
        },
      },
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
      idGenerator: () => "request-id",
    });
    const unauthorized = await postAssembly(app, "command-denied", assemblyPayload());
    expect(unauthorized.statusCode).toBe(404);
    expect(unauthorized.json().code).toBe("NOT_FOUND");
    expect(calls).toHaveLength(0);

    const granted = buildApi({
      access: accessStub(),
      ports: {
        applicableRuleSetAssembly: {
          assemble: async (command) => {
            calls.push(command);
            throw new Error("should not be reached");
          },
        },
      },
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
      idGenerator: () => "request-id",
    });
    // 调用方自报适用性在严格信封处即被拒绝，不进入端口。
    const forged = await postAssembly(granted, "command-forged", {
      ...assemblyPayload(),
      applicability: { riskState: "normal" },
    });
    expect(forged.statusCode).toBe(400);
    expect(forged.json().code).toBe("CONTRACT_INVALID");
    expect(calls).toHaveLength(0);
    await app.close();
    await granted.close();
  });
});

describe("CH-2 当前工程入口能力呈现路由", () => {
  it("当前成员工程目录沿安全会话且仅接受有界游标", async () => {
    const calls: unknown[] = [];
    const app = buildApi({
      access: accessStub(),
      ports: {
        projectAccessPresentation: {
          read: async () => ({
            schemaVersion: "2",
            projectId: "project-a",
            actions: [],
            authorizationPolicyRef: { entityId: "policy", versionId: "1" },
          }),
          list: async (request) => {
            calls.push(request);
            return {
              schemaVersion: "1",
              items: [{ projectId: "project-a", name: "合成工程" }],
              nextCursor: "project-a",
            };
          },
        },
      },
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
      idGenerator: () => "request-id",
    });
    const noSession = await app.inject({ method: "GET", url: "/api/v1/session/projects" });
    expect(noSession.statusCode).toBe(401);
    expect(calls).toHaveLength(0);
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/session/projects?cursor=prior",
      headers: { cookie: `${HTTP_COOKIE_NAME_V1}=session-token` },
    });
    expect(response.statusCode).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.json().items).toEqual([{ projectId: "project-a", name: "合成工程" }]);
    expect(calls).toEqual([
      expect.objectContaining({ cursor: "prior", sessionToken: "session-token" }),
    ]);
    const forged = await app.inject({
      method: "GET",
      url: "/api/v1/session/projects?actorId=other",
      headers: { cookie: `${HTTP_COOKIE_NAME_V1}=session-token` },
    });
    expect(forged.statusCode).toBe(400);
    expect(calls).toHaveLength(1);
    await app.close();
  });
  const presentation = (actions: string[] = ["read-project-business-facts"]) => ({
    schemaVersion: "2" as const,
    projectId: "project-a",
    actions,
    authorizationPolicyRef: { entityId: "access-policy", versionId: "v2" },
  });
  it("助手读取评估按单元过滤，业务区段不覆盖登录授权范围", async () => {
    const access = accessStub();
    const result = await invokeAssistant(
      {
        actorId: "actor",
        projectId: "project-a",
        requestId: "q",
        sessionToken: "opaque-token",
        unit,
        signal: new AbortController().signal,
        access: {
          ...access,
          authorize: async (request) => {
            expect(request.requestedSpatialScopeRefs).toEqual([]);
            return access.authorize(request);
          },
        },
        ports: {
          riskAssessmentRead: {
            read: async (query) => {
              expect(query.unit).toEqual(unit);
              return {
                kind: "succeeded",
                result: { kind: "record-catalog", actorId: "actor", items: [], actions: [] },
              };
            },
          },
        },
      },
      "risk-assessment.read",
      { operation: "record-catalog", pageSize: 10 },
    );
    expect(result).toMatchObject({ kind: "record-catalog", items: [] });
  });
  it("会话管理权独立校验，撤权后历史回答和派生内容不回显", async () => {
    const id = crypto.randomUUID();
    const base = {
      createdAt: NOW,
      unit,
      state: "completed",
      actions: [],
      sources: [],
      modelRefs: [{ usage: { totalTokens: 794 } }, {}],
    };
    const hidden = { kind: "materials", sources: [{ entityId: "source", versionId: "v1" }] };
    const turns = [[], [hidden], [hidden, { kind: "overview" }]].map((checks, i) => ({
      ...base,
      checks,
      id: crypto.randomUUID(),
      version: i + 1,
      text: "问题" + i,
      answer: "回答" + i,
    }));
    const app = buildApi({
      access: accessStub(),
      publicOrigin: ORIGIN,
      ports: {
        projectAccessPresentation: { read: async () => presentation() as never },
        assistant: {
          store: {
            get: async () => ({
              session: { id, title: "测试", version: 3, ended: false, updatedAt: NOW },
              turns,
              more: false,
            }),
          },
        } as never,
      },
    });
    const post = (payload: Record<string, unknown>) =>
      app.inject({
        method: "POST",
        headers: { origin: ORIGIN, cookie: HTTP_COOKIE_NAME_V1 + "=opaque-token" },
        url: "/api/v1/projects/project-a/assistant",
        payload,
      });
    try {
      const read = await post({ kind: "detail", id });
      expect(read.statusCode).toBe(200);
      expect(read.json().result.turns).toEqual([
        expect.objectContaining({ version: 1, partialTokens: 794 }),
      ]);
      expect(read.json().result.turns[0]).not.toHaveProperty("totalTokens");
      expect((await post({ kind: "end", id, version: 3 })).statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });
  const presentationApp = (
    read: (request: Record<string, unknown>) => Promise<unknown>,
    origin: string = ORIGIN,
  ) =>
    buildApi({
      access: accessStub(),
      ports: { projectAccessPresentation: { read: read as never } },
      publicOrigin: origin,
      now: () => new Date(NOW),
      idGenerator: () => "request-id",
    });

  it("只按路径工程与安全 Cookie 读取入口能力，响应禁止缓存且不含凭据", async () => {
    const calls: Record<string, unknown>[] = [];
    const app = presentationApp(async (request) => {
      calls.push(request);
      return presentation();
    });
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/projects/project-a/access",
      headers: { origin: ORIGIN, cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token` },
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    const body = response.json() as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual([
      "actions",
      "authorizationPolicyRef",
      "projectId",
      "schemaVersion",
    ]);
    expect(body).not.toHaveProperty("sessionToken");
    expect(body).not.toHaveProperty("authorizationContext");
    expect(body).not.toHaveProperty("roles");
    // 会话 token 只在服务端从 Cookie 注入；请求不接受任何身份声明字段。
    expect(calls[0]).toMatchObject({
      projectId: "project-a",
      sessionToken: "opaque-token",
    });
    expect(Object.keys(calls[0]!).sort()).toEqual([
      "projectId",
      "requestId",
      "requestedAt",
      "sessionToken",
    ]);
    await app.close();
  });

  it("缺 Cookie 拒绝，伪造查询参数与非法结果按原边界失败", async () => {
    let calls = 0;
    const app = presentationApp(async () => {
      calls += 1;
      return presentation();
    });
    const anonymous = await app.inject({
      method: "GET",
      url: "/api/v1/projects/project-a/access",
      headers: { origin: ORIGIN },
    });
    expect(anonymous.statusCode).toBe(401);

    // 未登记查询参数按契约失败：客户端不得借查询串声明 actor、角色或能力。
    const forged = await app.inject({
      method: "GET",
      url: "/api/v1/projects/project-a/access?actorId=someone&actions=read-project-business-facts",
      headers: { origin: ORIGIN, cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token` },
    });
    expect(forged.statusCode).toBe(400);
    expect(forged.json().code).toBe("CONTRACT_INVALID");
    expect(calls).toBe(0);
    await app.close();

    const drifted = presentationApp(async () => ({
      ...presentation(),
      sessionToken: "leaked",
    }));
    const bad = await drifted.inject({
      method: "GET",
      url: "/api/v1/projects/project-a/access",
      headers: { origin: ORIGIN, cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token` },
    });
    expect(bad.statusCode).toBeGreaterThanOrEqual(400);
    expect(bad.body).not.toContain("leaked");
    expect(bad.body).not.toContain("opaque-token");
    await drifted.close();
  });

  it("端口未注入时路由与 OpenAPI 操作都不激活", async () => {
    const app = appFor();
    const missing = await app.inject({
      method: "GET",
      url: "/api/v1/projects/project-a/access",
      headers: { origin: ORIGIN, cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token` },
    });
    expect(missing.statusCode).toBe(404);
    const document = (await app.inject({ method: "GET", url: "/api/v1/openapi.json" })).json() as {
      paths: Record<string, unknown>;
    };
    expect(document.paths["/api/v1/projects/{projectId}/access"]).toBeUndefined();
    await app.close();

    const active = presentationApp(async () => presentation());
    const activeDocument = (
      await active.inject({ method: "GET", url: "/api/v1/openapi.json" })
    ).json() as {
      paths: Record<string, Record<string, Record<string, unknown>>>;
    };
    const operation = activeDocument.paths["/api/v1/projects/{projectId}/access"]?.get;
    expect(operation).toBeDefined();
    expect(operation?.operationId).toBe("riskflow_project-access");
    expect(operation?.security).toEqual([{ sessionCookie: [] }]);
    expect(operation?.requestBody).toBeUndefined();
    await active.close();
  });

  it("无权与不可读按既有同形边界收口，不泄露工程或身份存在性", async () => {
    const app = presentationApp(async () => {
      throw new AccessServiceError(
        AccessErrorV1Schema.parse({
          code: "AUTHORIZATION_DENIED",
          retryable: false,
          stage: "project-access.read",
          occurredAt: NOW,
          requiredActions: ["read-project-business-facts"],
          authorizationPolicyRef: { entityId: "access-policy", versionId: "v2" },
          diagnosticRef: {
            kind: "diagnostic-artifact",
            reference: { entityId: "diagnostic", versionId: "1" },
          },
          contextRefs: [],
        }),
      );
    });
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/projects/project-b/access",
      headers: { origin: ORIGIN, cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token` },
    });
    // 无权与工程不存在同形：同一条安全边界，不因新增读面而放宽。
    expect(response.statusCode, response.body).toBe(404);
    expect(response.json().code).toBe("NOT_FOUND");
    expect(response.body).not.toContain("opaque-token");
    expect(response.body).not.toContain("project-b");
    await app.close();
  });
});

describe("CH-4 工程工作区专用接缝", () => {
  const jsonHeaders = { "content-type": "application/json", origin: ORIGIN };
  const cookieHeaders = {
    ...jsonHeaders,
    cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token`,
  };
  const buildWithPorts = (ports: ApiPortsV1) =>
    buildApi({
      access: accessStub(),
      ports,
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
      idGenerator: () => "request-id",
    });

  const workspacePorts = (seen: Record<string, unknown>[]): ApiPortsV1 => ({
    engineeringWorkspace: {
      revise: async (request) => {
        seen.push({ kind: "revise", request });
        return {
          kind: "succeeded",
          result: {
            kind: "project-revision",
            revision: {
              projectRevisionRef: {
                kind: "project-revision",
                reference: { entityId: "project", versionId: "1" },
              },
              name: "一号工程",
              lifecycle: "preparing",
              applicabilityMetadata: {
                constructionMethod: "method-1",
                stratumCondition: "stratum-1",
                engineeringStage: "stage-1",
              },
              effectivePeriod: { validFrom: NOW },
              systemTime: { recordedAt: NOW },
              audit: { actorId: "actor", action: "test", recordedAt: NOW },
            },
          },
        };
      },
      read: async (request) => {
        seen.push({ kind: "read", request });
        return {
          kind: "succeeded",
          result: { kind: "context", projectId: "project", project: null, spatial: null },
        };
      },
    },
    projectWorkspaceAccess: {
      read: async (request) => {
        seen.push({ kind: "access-read", request });
        return {
          kind: "succeeded",
          result: { kind: "memberships", items: [] },
        };
      },
      execute: async (request) => {
        seen.push({ kind: "access-execute", request });
        return {
          kind: "succeeded",
          result: {
            kind: "membership",
            resultRef: { entityId: "membership", versionId: "1" },
            references: [],
          },
        };
      },
    },
  });

  it("四条固定路径把 Cookie 会话与路径工程注入端口，请求体不含授权", async () => {
    const seen: Record<string, unknown>[] = [];
    const app = buildWithPorts(workspacePorts(seen));

    const read = await app.inject({
      method: "POST",
      url: "/api/v1/projects/project/engineering-workspace/queries",
      headers: cookieHeaders,
      payload: {
        queryId: "query-1",
        requestedAt: NOW,
        payload: { kind: "context" },
      },
    });
    expect(read.statusCode).toBe(200);
    const readRequest = seen[0]?.request as Record<string, unknown>;
    expect(readRequest.sessionToken).toBe("opaque-token");
    expect(readRequest.projectId).toBe("project");
    expect(readRequest).not.toHaveProperty("authorization");
    expect(readRequest).not.toHaveProperty("actorId");

    const revise = await app.inject({
      method: "POST",
      url: "/api/v1/projects/project/engineering-workspace/commands",
      headers: cookieHeaders,
      payload: {
        commandId: "command-1",
        idempotencyKey: "idempotency-1",
        issuedAt: NOW,
        payload: {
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
        },
      },
    });
    expect(revise.statusCode).toBe(200);

    const accessRead = await app.inject({
      method: "POST",
      url: "/api/v1/projects/project/access/queries",
      headers: cookieHeaders,
      payload: {
        kind: "memberships",
        queryId: "query-2",
        requestedAt: NOW,
        projectId: "project",
        pageSize: 25,
      },
    });
    expect(accessRead.statusCode).toBe(200);
    expect((seen[2]?.request as Record<string, unknown>).sessionToken).toBe("opaque-token");

    const accessCommand = await app.inject({
      method: "POST",
      url: "/api/v1/projects/project/access/commands",
      headers: cookieHeaders,
      payload: {
        commandId: "command-2",
        idempotencyKey: "idempotency-2",
        issuedAt: NOW,
        payload: {
          kind: "revise-membership",
          expectedVersion: { entityId: "membership", versionId: "1" },
          membershipId: "membership",
          accountId: "account",
          role: "operator",
          spatialScopeRefs: [scope],
          status: "active",
        },
      },
    });
    expect(accessCommand.statusCode).toBe(200);
  });

  it("非法载荷与跨工程引用被拒绝且不触达端口", async () => {
    const seen: Record<string, unknown>[] = [];
    const app = buildWithPorts(workspacePorts(seen));

    const extra = await app.inject({
      method: "POST",
      url: "/api/v1/projects/project/engineering-workspace/queries",
      headers: cookieHeaders,
      payload: {
        queryId: "query-1",
        requestedAt: NOW,
        payload: { kind: "context", actorId: "actor" },
      },
    });
    expect(extra.statusCode).toBe(400);

    const unknownKind = await app.inject({
      method: "POST",
      url: "/api/v1/projects/project/engineering-workspace/queries",
      headers: cookieHeaders,
      payload: {
        queryId: "query-1",
        requestedAt: NOW,
        payload: { kind: "unknown" },
      },
    });
    expect(unknownKind.statusCode).toBe(400);

    const crossProject = await app.inject({
      method: "POST",
      url: "/api/v1/projects/project/access/queries",
      headers: cookieHeaders,
      payload: {
        kind: "memberships",
        queryId: "query-1",
        requestedAt: NOW,
        projectId: "other-project",
      },
    });
    expect(crossProject.statusCode).toBe(400);
    expect(seen).toHaveLength(0);
  });

  it("系统路由不走分支信封，不接受单元参数", async () => {
    const seen: Record<string, unknown>[] = [];
    const app = buildWithPorts(workspacePorts(seen));
    const withUnit = await app.inject({
      method: "POST",
      url: "/api/v1/projects/project/engineering-workspace/queries",
      headers: cookieHeaders,
      payload: {
        queryId: "query-1",
        requestedAt: NOW,
        unit,
        payload: { kind: "context" },
      },
    });
    expect(withUnit.statusCode).toBe(400);
    expect(seen).toHaveLength(0);
  });

  it("缺端口时路由不激活，OpenAPI 也不出现该操作", async () => {
    const app = buildWithPorts({});
    const missing = await app.inject({
      method: "POST",
      url: "/api/v1/projects/project/engineering-workspace/queries",
      headers: cookieHeaders,
      payload: {
        queryId: "query-1",
        requestedAt: NOW,
        payload: { kind: "context" },
      },
    });
    expect(missing.statusCode).toBe(404);
    const document = await app.inject({
      method: "GET",
      url: "/api/v1/openapi.json",
      headers: jsonHeaders,
    });
    const paths = document.json().paths as Record<string, unknown>;
    expect(paths["/api/v1/projects/{projectId}/engineering-workspace/queries"]).toBeUndefined();
    expect(paths["/api/v1/projects/{projectId}/source-files"]).toBeUndefined();
    const missingUpload = await app.inject({
      method: "POST",
      url: "/api/v1/projects/project/source-files",
      headers: cookieHeaders,
      payload: {},
    });
    expect(missingUpload.statusCode).toBe(404);
    for (const suffix of ["queries", "commands"]) {
      expect(paths[`/api/v1/projects/{projectId}/source-processing/${suffix}`]).toBeUndefined();
      expect(
        (
          await app.inject({
            method: "POST",
            url: `/api/v1/projects/project/source-processing/${suffix}`,
            headers: cookieHeaders,
            payload: {},
          })
        ).statusCode,
      ).toBe(404);
    }

    const active = buildWithPorts(workspacePorts([]));
    const activeDocument = await active.inject({
      method: "GET",
      url: "/api/v1/openapi.json",
      headers: jsonHeaders,
    });
    const activePaths = activeDocument.json().paths as Record<
      string,
      Record<string, { operationId: string }>
    >;
    expect(
      activePaths["/api/v1/projects/{projectId}/engineering-workspace/queries"]?.post?.operationId,
    ).toBe("engineering-workspace.read");
    expect(
      activePaths["/api/v1/projects/{projectId}/engineering-workspace/commands"]?.post?.operationId,
    ).toBe("engineering-workspace.revise");
    expect(activePaths["/api/v1/projects/{projectId}/access/queries"]?.post?.operationId).toBe(
      "project-workspace-access.read",
    );
    expect(activePaths["/api/v1/projects/{projectId}/access/commands"]?.post?.operationId).toBe(
      "project-workspace-access.execute",
    );
  });
});

describe("监测工作区 HTTP 接缝", () => {
  const jsonHeaders = { "content-type": "application/json", origin: ORIGIN };
  const cookieHeaders = {
    ...jsonHeaders,
    cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token`,
  };
  const buildWithPorts = (ports: ApiPortsV1) =>
    buildApi({
      access: accessStub(),
      ports,
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
      idGenerator: () => "request-id",
    });

  it("仅从 Cookie 与路径注入会话工程，并发布同源 OpenAPI 操作", async () => {
    const seen: Record<string, unknown>[] = [];
    const app = buildWithPorts({
      monitoringWorkspace: {
        read: async (request) => {
          seen.push({ kind: "read", request });
          return { kind: "succeeded", result: { kind: "jobs", jobs: [] } };
        },
        execute: async (request) => {
          seen.push({ kind: "execute", request });
          return {
            kind: "succeeded",
            result: {
              kind: "job",
              job: { jobId: "job-1", createdAt: NOW, updatedAt: NOW, items: [] },
            },
          };
        },
      },
    });

    const query = await app.inject({
      method: "POST",
      url: "/api/v1/projects/project/monitoring-workspace/queries",
      headers: cookieHeaders,
      payload: { queryId: "query-1", requestedAt: NOW, payload: { kind: "jobs" } },
    });
    expect(query.statusCode, query.body).toBe(200);
    expect(seen[0]).toMatchObject({
      kind: "read",
      request: { projectId: "project", sessionToken: "opaque-token" },
    });
    expect(seen[0]?.request).not.toHaveProperty("authorization");
    expect(seen[0]?.request).not.toHaveProperty("actorId");

    const command = await app.inject({
      method: "POST",
      url: "/api/v1/projects/project/monitoring-workspace/commands",
      headers: cookieHeaders,
      payload: {
        schemaVersion: "1",
        commandId: "command-1",
        idempotencyKey: "command-1",
        issuedAt: NOW,
        payload: { kind: "retry-import", jobId: "job-1" },
      },
    });
    expect(command.statusCode, command.body).toBe(200);
    expect(seen[1]).toMatchObject({
      kind: "execute",
      request: { projectId: "project", sessionToken: "opaque-token" },
    });
    expect(seen[1]?.request).toMatchObject({ schemaVersion: "1" });

    const document = await app.inject({ method: "GET", url: "/api/v1/openapi.json" });
    const paths = document.json().paths as Record<string, Record<string, { operationId: string }>>;
    expect(
      paths["/api/v1/projects/{projectId}/monitoring-workspace/queries"]?.post?.operationId,
    ).toBe("monitoring-workspace.read");
    expect(
      paths["/api/v1/projects/{projectId}/monitoring-workspace/commands"]?.post?.operationId,
    ).toBe("monitoring-workspace.execute");
    await app.close();
  });

  it("缺端口不激活路由，严格 body 在触达端口前拒绝伪造身份", async () => {
    const missing = buildWithPorts({});
    const absent = await missing.inject({
      method: "POST",
      url: "/api/v1/projects/project/monitoring-workspace/queries",
      headers: cookieHeaders,
      payload: { queryId: "query-1", requestedAt: NOW, payload: { kind: "jobs" } },
    });
    expect(absent.statusCode).toBe(404);
    const missingDocument = await missing.inject({ method: "GET", url: "/api/v1/openapi.json" });
    expect(
      missingDocument.json().paths["/api/v1/projects/{projectId}/monitoring-workspace/queries"],
    ).toBeUndefined();
    await missing.close();

    let calls = 0;
    const app = buildWithPorts({
      monitoringWorkspace: {
        read: async () => {
          calls += 1;
          return { kind: "succeeded", result: { kind: "jobs", jobs: [] } };
        },
        execute: async () => {
          calls += 1;
          throw new Error("unused");
        },
      },
    });
    const forged = await app.inject({
      method: "POST",
      url: "/api/v1/projects/project/monitoring-workspace/queries",
      headers: cookieHeaders,
      payload: {
        queryId: "query-1",
        requestedAt: NOW,
        payload: { kind: "jobs", actorId: "other" },
      },
    });
    expect(forged.statusCode).toBe(400);
    expect(calls).toBe(0);
    await app.close();
  });
});

describe("资料理解 HTTP 接缝", () => {
  it("按 Cookie 与路径限定来源工作区并拒绝正文伪造身份", async () => {
    const seen: unknown[] = [];
    const app = buildApi({
      access: accessStub(),
      publicOrigin: ORIGIN,
      now: () => new Date(NOW),
      ports: {
        sourceIngestion: {
          read: async (request) => {
            seen.push(request);
            return { kind: "succeeded", result: { kind: "list", items: [] } };
          },
          execute: async () => {
            throw new Error("unused");
          },
        },
      },
    });
    const headers = {
      origin: ORIGIN,
      "content-type": "application/json",
      cookie: `${HTTP_COOKIE_NAME_V1}=opaque-token`,
    };
    const payload = { queryId: "ingestion-http", requestedAt: NOW, payload: { kind: "list" } };
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/projects/project/source-ingestion/queries",
      headers,
      payload,
    });
    expect(response.statusCode).toBe(200);
    expect(seen[0]).toMatchObject({ projectId: "project", sessionToken: "opaque-token" });
    const forged = await app.inject({
      method: "POST",
      url: "/api/v1/projects/project/source-ingestion/queries",
      headers,
      payload: { ...payload, projectId: "other", sessionToken: "forged" },
    });
    expect(forged.statusCode).toBe(400);
    expect(seen).toHaveLength(1);
    await app.close();
  });
});
