import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import { describe, expect, it } from "vitest";

import { MaterialAccessDecisionV1Schema } from "@riskflow/core/access";
import { ArtifactReadRequestV1Schema, makeArtifactError } from "@riskflow/core/artifacts";
import {
  ConversationRequestV1Schema,
  EmbeddingRequestV1Schema,
  ModelGatewayError,
  z,
} from "@riskflow/core/model";

import { createModelGateway } from "../../src/model/index.js";
import { startArtifactFixture } from "../artifacts/fixture.js";

import {
  ArtifactStoreLatch,
  ScriptedFetch,
  jsonResponse,
  modelProbeResponses,
  structuredRequest,
  streamResponse,
  testAuthorization,
  testDeployment,
  testRequestBase,
} from "./fixture.js";

const deployment = (): typeof testDeployment => ({ ...testDeployment });

const gatewayWith = (fetcher: ScriptedFetch, store = new ArtifactStoreLatch()) => ({
  gateway: createModelGateway({
    deployments: [deployment()],
    artifactStore: store,
    fetchImpl: fetcher.fetch,
    now: () => new Date("2030-01-01T00:00:01.000Z"),
  }),
  store,
});

const queueProbe = (fetcher: ScriptedFetch): void => {
  for (const response of modelProbeResponses()) fetcher.enqueue(response);
};

const materialDecision = MaterialAccessDecisionV1Schema.parse({
  schemaVersion: "1",
  context: {
    ...testAuthorization,
    projectId: "riskflow-system",
    grantedActions: ["read-source-content-and-originals"],
  },
  ownerScope: { kind: "system" },
  action: "read-source-content-and-originals",
  materialIds: ["public-standard"],
});

const materialEmbeddingRequest = () =>
  EmbeddingRequestV1Schema.parse({
    ...testRequestBase,
    invocationId: "material-embedding",
    idempotencyKey: "material-embedding",
    projectId: materialDecision.context.projectId,
    authorization: materialDecision.context,
    requiredAction: "read-source-content-and-originals",
    materialAccessDecisions: [materialDecision],
    texts: ["公共资料"],
    maxInputBytes: 1024,
    maxBatchItems: 1,
  });

const startLlamaProtocol = async () => {
  const server = createServer((request, response) => {
    request.resume();
    response.setHeader("content-type", "application/json");
    const path = new URL(request.url ?? "/", "http://localhost").pathname;
    const body =
      path === "/health"
        ? { status: "ok" }
        : path === "/props"
          ? { build_info: "build-1", n_ctx: 4096, n_embd: 3 }
          : path === "/v1/models"
            ? { data: [{ id: "riskflow-test", meta: { n_embd: 3 } }] }
            : path === "/tokenize"
              ? { tokens: [1] }
              : path === "/v1/embeddings"
                ? { data: [{ index: 0, embedding: [0.1, 0.2, 0.3] }], usage: { prompt_tokens: 1 } }
                : undefined;
    if (body === undefined) response.statusCode = 404;
    response.end(JSON.stringify(body ?? {}));
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return {
    baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
};

describe("llama.cpp model gateway", () => {
  it("probes once and persists structured responses before returning", async () => {
    const fetcher = new ScriptedFetch();
    const { gateway, store } = gatewayWith(fetcher);
    queueProbe(fetcher);
    fetcher.enqueue(jsonResponse({ tokens: 5 }));
    fetcher.enqueue(
      jsonResponse({
        choices: [
          {
            index: 0,
            message: { role: "assistant", content: '{"risk":"stable"}' },
            finish_reason: "stop",
          },
        ],
        usage: { prompt_tokens: 5, completion_tokens: 2, total_tokens: 7 },
      }),
    );

    const result = await gateway.completeStructured(
      structuredRequest(),
      z.strictObject({ risk: z.string() }),
    );

    expect(result.value).toEqual({ risk: "stable" });
    expect(fetcher.calls.map((call) => new URL(call.url).pathname)).toEqual([
      "/health",
      "/props",
      "/v1/models",
      "/v1/chat/completions/input_tokens",
      "/v1/chat/completions",
    ]);
    expect(JSON.parse(fetcher.calls.at(-1)!.body!).model).toBe(testDeployment.modelAlias);
    expect(
      JSON.parse(fetcher.calls.find((call) => call.url.endsWith("/input_tokens"))!.body!)
        .response_format,
    ).toMatchObject({
      type: "json_schema",
      schema: { type: "object", properties: { risk: { type: "string" } } },
    });
    expect(store.events).toEqual(["put:start", "put:done"]);
    expect(store.commands[0]!.idempotencyKey).toContain("idempotency-model");
  });

  it("narrows a wide V2 task allowance to the frozen endpoint generation limit", async () => {
    const fetcher = new ScriptedFetch();
    const { gateway } = gatewayWith(fetcher);
    queueProbe(fetcher);
    fetcher.enqueue(jsonResponse({ tokens: 5 }));
    fetcher.enqueue(
      jsonResponse({
        choices: [
          {
            index: 0,
            message: { role: "assistant", content: '{"risk":"stable"}' },
            finish_reason: "stop",
          },
        ],
        usage: {
          prompt_tokens: 5,
          completion_tokens: 2,
          total_tokens: 7,
          completion_tokens_details: { reasoning_tokens: 1 },
        },
      }),
    );
    const result = await gateway.completeStructured(
      {
        ...structuredRequest(),
        maxOutputTokens: 131072,
        tokenBudget: { maxWeightedTokens: 524288, outputTokenWeight: 4 },
      },
      z.strictObject({ risk: z.string() }),
    );
    expect(JSON.parse(fetcher.calls.at(-1)!.body!).max_tokens).toBe(testDeployment.maxOutputTokens);
    expect(result.usage).toMatchObject({ outputTokens: 2, reasoningTokens: 1 });
  });

  it("parses the received response without reopening its saved artifact", async () => {
    const fetcher = new ScriptedFetch();
    const store = new ArtifactStoreLatch();
    store.appendBytesToNextOpen(testDeployment.maxResponseBytes + 1);
    const { gateway } = gatewayWith(fetcher, store);
    queueProbe(fetcher);
    fetcher.enqueue(jsonResponse({ tokens: 5 }));
    fetcher.enqueue(
      jsonResponse({
        choices: [
          {
            index: 0,
            message: { role: "assistant", content: '{"risk":"stable"}' },
            finish_reason: "stop",
          },
        ],
      }),
    );

    await expect(
      gateway.completeStructured(structuredRequest(), z.strictObject({ risk: z.string() })),
    ).resolves.toMatchObject({
      value: { risk: "stable" },
      rawResponseRef: { kind: "diagnostic-artifact" },
    });
    expect(store.opened).toHaveLength(0);
  });

  it("keeps embedding order and rejects an out-of-order batch without repair", async () => {
    const fetcher = new ScriptedFetch();
    const { gateway } = gatewayWith(fetcher);
    queueProbe(fetcher);
    fetcher.enqueue(jsonResponse({ tokens: [1, 2] }));
    fetcher.enqueue(jsonResponse({ tokens: [3, 4] }));
    fetcher.enqueue(
      jsonResponse({
        data: [
          { index: 1, embedding: [0.2, 0.3, 0.4] },
          { index: 0, embedding: [0.1, 0.2, 0.3] },
        ],
      }),
    );
    const request = EmbeddingRequestV1Schema.parse({
      ...testRequestBase,
      texts: ["第一项", "第二项"],
      maxInputBytes: 1024,
      maxBatchItems: 2,
    });

    await expect(gateway.embed(request)).rejects.toMatchObject({
      code: "MODEL_EMBEDDING_INVALID",
      rawResponseRef: { kind: "diagnostic-artifact" },
    });
  });

  it("returns a complete embedding batch at the frozen dimension", async () => {
    const fetcher = new ScriptedFetch();
    const { gateway, store } = gatewayWith(fetcher);
    queueProbe(fetcher);
    fetcher.enqueue(jsonResponse({ tokens: [1, 2] }));
    fetcher.enqueue(jsonResponse({ tokens: [3] }));
    fetcher.enqueue(
      jsonResponse({
        data: [
          { index: 0, embedding: [0.1, 0.2, 0.3] },
          { index: 1, embedding: [0.4, 0.5, 0.6] },
        ],
        usage: { prompt_tokens: 3 },
      }),
    );
    const request = EmbeddingRequestV1Schema.parse({
      ...testRequestBase,
      texts: ["第一项", "第二项"],
      maxInputBytes: 1024,
      maxBatchItems: 2,
    });

    const result = await gateway.embed(request);

    expect(result.vectors).toEqual([
      [0.1, 0.2, 0.3],
      [0.4, 0.5, 0.6],
    ]);
    expect(result.dimensions).toBe(3);
    expect(store.events).toEqual(["put:start", "put:done"]);
  });

  it("passes material decisions to raw responses and failure diagnostics", async () => {
    const protocol = await startLlamaProtocol();
    try {
      const store = new ArtifactStoreLatch();
      const gateway = createModelGateway({
        deployments: [{ ...deployment(), baseUrl: protocol.baseUrl }],
        artifactStore: store,
        parentArtifactPreflight: async (request) => {
          expect(request.materialAccessDecisions).toEqual([materialDecision]);
        },
        now: () => new Date("2030-01-01T00:00:01.000Z"),
      });

      await gateway.embed({
        ...materialEmbeddingRequest(),
        parentArtifactRefs: [
          {
            kind: "content-artifact",
            reference: { entityId: "public-input", versionId: `sha256:${"9".repeat(64)}` },
          },
        ],
      });

      expect(store.commands).toHaveLength(1);
      expect(store.commands[0]).toMatchObject({
        purposeCode: "model-raw-response",
        materialAccessDecisions: [materialDecision],
      });
    } finally {
      await protocol.close();
    }

    const diagnosticFetcher = new ScriptedFetch();
    const diagnosticStore = new ArtifactStoreLatch();
    const { gateway: diagnosticGateway } = gatewayWith(diagnosticFetcher, diagnosticStore);
    diagnosticFetcher.enqueueError(new TypeError("connection refused"));
    await expect(diagnosticGateway.embed(materialEmbeddingRequest())).rejects.toMatchObject({
      code: "MODEL_SERVICE_UNAVAILABLE",
      diagnosticRef: { kind: "diagnostic-artifact" },
    });
    expect(diagnosticStore.commands).toHaveLength(1);
    expect(diagnosticStore.commands[0]).toMatchObject({
      purposeCode: "model-diagnostic",
      materialAccessDecisions: [materialDecision],
    });
  });

  it("rejects material decisions from another actor before fetch", async () => {
    const fetcher = new ScriptedFetch();
    const { gateway, store } = gatewayWith(fetcher);
    const request = materialEmbeddingRequest();
    const decision = request.materialAccessDecisions![0]!;
    const wrongActor = {
      ...decision,
      context: { ...decision.context, actorId: "another-actor" },
    };

    await expect(
      gateway.embed({ ...request, materialAccessDecisions: [wrongActor] }),
    ).rejects.toMatchObject({ code: "MODEL_INPUT_INVALID" });
    expect(fetcher.calls).toHaveLength(0);
    expect(store.commands).toHaveLength(0);
  });

  it("leaves the material decision owner binding to the artifact registry", async () => {
    // 资料访问决定与工程的归属由资料清单侧的 materialAccessRequirements 强制；
    // 请求级只约束决定主体与请求主体一致，不再按动作无条件要求资料访问决定。
    const fetcher = new ScriptedFetch();
    const { gateway, store } = gatewayWith(fetcher);
    queueProbe(fetcher);
    fetcher.enqueue(jsonResponse({ tokens: [3] }));
    fetcher.enqueue(
      jsonResponse({
        data: [{ index: 0, embedding: [0.1, 0.2, 0.3] }],
        usage: { prompt_tokens: 3 },
      }),
    );
    const request = materialEmbeddingRequest();
    const decision = request.materialAccessDecisions![0]!;
    const wrongOwner = {
      ...decision,
      context: { ...decision.context, projectId: "another-project" },
      ownerScope: { kind: "project" as const, projectId: "another-project" },
    };

    const result = await gateway.embed({ ...request, materialAccessDecisions: [wrongOwner] });

    expect(result.vectors).toEqual([[0.1, 0.2, 0.3]]);
    expect(store.commands).toHaveLength(1);
    expect(store.commands[0]).toMatchObject({ materialAccessDecisions: [wrongOwner] });
  });

  it("reads the persisted raw response with a decision for that exact artifact", async () => {
    const fixture = await startArtifactFixture();
    try {
      const protocol = await startLlamaProtocol();
      try {
        const gateway = createModelGateway({
          deployments: [{ ...deployment(), baseUrl: protocol.baseUrl }],
          artifactStore: fixture.store,
          now: () => new Date("2030-01-01T00:00:01.000Z"),
        });
        const request = materialEmbeddingRequest();
        const result = await gateway.embed(request);
        const readDecision = MaterialAccessDecisionV1Schema.parse({
          ...request.materialAccessDecisions![0],
          artifactRefs: [result.rawResponseRef],
        });
        const readRequest = ArtifactReadRequestV1Schema.parse({
          schemaVersion: "1",
          requestId: "read-material-raw-response",
          idempotencyKey: "read-material-raw-response",
          artifactRef: result.rawResponseRef,
          projectId: request.projectId,
          actorId: request.actorId,
          requestedAt: "2030-01-01T00:00:02.000Z",
          purposeCode: "model-raw-response",
          requiredAction: request.requiredAction,
          authorization: request.authorization,
          materialAccessDecisions: [readDecision],
        });

        const opened = await fixture.store.open(readRequest);
        const chunks: Uint8Array[] = [];
        for await (const chunk of opened.content) chunks.push(chunk);
        await opened.completed;
        expect(new TextDecoder().decode(Buffer.concat(chunks))).toContain("0.1");

        await expect(
          fixture.store.open({
            ...readRequest,
            requestId: "read-wrong-owner",
            idempotencyKey: "read-wrong-owner",
            materialAccessDecisions: [
              MaterialAccessDecisionV1Schema.parse({
                ...readDecision,
                ownerScope: { kind: "project", projectId: "another-project" },
                context: { ...readDecision.context, projectId: "another-project" },
              }),
            ],
          }),
        ).rejects.toMatchObject({ code: "ARTIFACT_ACCESS_DENIED" });
      } finally {
        await protocol.close();
      }
    } finally {
      await fixture.close();
    }
  }, 180_000);

  it("emits only content deltas and waits for finish, DONE, EOF, and put", async () => {
    const fetcher = new ScriptedFetch();
    const { gateway, store } = gatewayWith(fetcher);
    queueProbe(fetcher);
    fetcher.enqueue(jsonResponse({ tokens: 5 }));
    const body = new TextEncoder().encode(
      [
        'data: {"choices":[{"index":0,"delta":{"role":"assistant","content":"安"},"finish_reason":null}]}',
        'data: {"choices":[{"index":0,"delta":{"role":"assistant","content":"全","reasoning_content":"hidden","tool_calls":[]},"finish_reason":null}]}',
        'data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":5,"completion_tokens":2,"total_tokens":7}}',
        "data: [DONE]",
        "",
      ].join("\n\n"),
    );
    const splitAt = body.findIndex((byte, index) => index > 0 && byte >= 0x80);
    fetcher.enqueue(streamResponse([body.slice(0, splitAt + 1), body.slice(splitAt + 1)]));
    const request = ConversationRequestV1Schema.parse({
      ...testRequestBase,
      conversationRef: { entityId: "conversation", versionId: "v1" },
      promptTemplateRef: { entityId: "prompt", versionId: "v1" },
      messages: [{ role: "user", content: "继续" }],
      maxOutputTokens: 128,
    });

    const handle = gateway.streamConversation(request);
    const deltas: string[] = [];
    for await (const delta of handle.deltas) deltas.push(delta.text);
    const receipt = await handle.completed;

    expect(deltas).toEqual(["安", "全"]);
    expect(receipt.finishReason).toBe("stop");
    expect(receipt.deltaCount).toBe(2);
    expect(receipt.rawResponseRef.kind).toBe("diagnostic-artifact");
    expect(store.events.at(-1)).toBe("put:done");
  });

  it("rejects before fetch when the authorization context does not match", async () => {
    const fetcher = new ScriptedFetch();
    const { gateway } = gatewayWith(fetcher);
    const request = { ...structuredRequest(), projectId: "other-project" };

    await expect(
      gateway.completeStructured(request, z.strictObject({ risk: z.string() })),
    ).rejects.toMatchObject({ code: "MODEL_AUTHORIZATION_DENIED" });
    expect(fetcher.calls).toHaveLength(0);
  });

  it("rejects inaccessible parent artifacts before fetch or put", async () => {
    const fetcher = new ScriptedFetch();
    const store = new ArtifactStoreLatch();
    const gateway = createModelGateway({
      deployments: [deployment()],
      artifactStore: store,
      fetchImpl: fetcher.fetch,
      now: () => new Date("2030-01-01T00:00:01.000Z"),
      parentArtifactPreflight: async (request) => {
        expect(request.parentArtifactRefs).toHaveLength(1);
        throw makeArtifactError("ARTIFACT_ACCESS_DENIED", "artifact.parent");
      },
    });
    const request = {
      ...structuredRequest(),
      parentArtifactRefs: [
        {
          kind: "diagnostic-artifact" as const,
          reference: { entityId: "parent", versionId: `sha256:${"0".repeat(64)}` },
        },
      ],
    };

    await expect(
      gateway.completeStructured(request, z.strictObject({ risk: z.string() })),
    ).rejects.toMatchObject({ code: "MODEL_AUTHORIZATION_DENIED" });
    expect(fetcher.calls).toHaveLength(0);
    expect(store.events).toHaveLength(0);
  });

  it("returns a closed service error when the deployment cannot connect", async () => {
    const fetcher = new ScriptedFetch();
    const { gateway, store } = gatewayWith(fetcher);
    fetcher.enqueueError(new TypeError("connection refused"));

    const error = await gateway
      .embed(
        EmbeddingRequestV1Schema.parse({
          ...testRequestBase,
          texts: ["地层"],
          maxInputBytes: 1024,
          maxBatchItems: 1,
        }),
      )
      .catch((value: unknown) => value);

    expect(error).toBeInstanceOf(ModelGatewayError);
    expect((error as ModelGatewayError).code).toBe("MODEL_SERVICE_UNAVAILABLE");
    expect(store.events).toEqual(["put:start", "put:done"]);
  });

  it("honors a caller abort before contacting the model service", async () => {
    const fetcher = new ScriptedFetch();
    const { gateway } = gatewayWith(fetcher);
    const controller = new AbortController();
    controller.abort("private abort reason");

    await expect(
      gateway.completeStructured(
        structuredRequest(),
        z.strictObject({ risk: z.string() }),
        controller.signal,
      ),
    ).rejects.toMatchObject({ code: "MODEL_ABORTED" });
    expect(fetcher.calls).toHaveLength(0);
  });

  it("keeps stream idle timeout distinct from caller cancellation", async () => {
    const fetcher = new ScriptedFetch();
    const store = new ArtifactStoreLatch();
    const gateway = createModelGateway({
      deployments: [
        {
          ...deployment(),
          requestTimeoutMs: 100,
          streamIdleTimeoutMs: 5,
        },
      ],
      artifactStore: store,
      fetchImpl: fetcher.fetch,
      now: () => new Date("2030-01-01T00:00:01.000Z"),
    });
    queueProbe(fetcher);
    fetcher.enqueue(jsonResponse({ tokens: 5 }));
    fetcher.enqueue(
      new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            setTimeout(() => {
              controller.enqueue(new TextEncoder().encode("data: [DONE]\n\n"));
              controller.close();
            }, 20);
          },
        }),
        { headers: { "content-type": "text/event-stream" } },
      ),
    );

    const handle = gateway.streamConversation({
      ...testRequestBase,
      conversationRef: { entityId: "conversation", versionId: "v1" },
      promptTemplateRef: { entityId: "prompt", versionId: "v1" },
      messages: [{ role: "user", content: "继续" }],
      maxOutputTokens: 128,
    });

    await expect(handle.completed).rejects.toMatchObject({
      code: "MODEL_STREAM_IDLE_TIMEOUT",
      rawResponseRef: { kind: "diagnostic-artifact" },
    });
  });

  it.each([
    [429, true],
    [503, true],
    [400, false],
  ])("maps HTTP %s without retrying the model request", async (status, retryable) => {
    const fetcher = new ScriptedFetch();
    const { gateway } = gatewayWith(fetcher);
    queueProbe(fetcher);
    fetcher.enqueue(jsonResponse({ tokens: 5 }));
    fetcher.enqueue(jsonResponse({ error: { code: "upstream_failure" } }, status));

    const error = await gateway
      .completeStructured(structuredRequest(), z.strictObject({ risk: z.string() }))
      .catch((value: unknown) => value);

    expect(error).toMatchObject({
      code: "MODEL_HTTP_ERROR",
      retryable,
      rawResponseRef: { kind: "diagnostic-artifact" },
    });
    expect(fetcher.calls.map((call) => new URL(call.url).pathname)).toEqual([
      "/health",
      "/props",
      "/v1/models",
      "/v1/chat/completions/input_tokens",
      "/v1/chat/completions",
    ]);
  });

  it("将无效JSON与Schema不符都作为输出错误，保留各自阶段", async () => {
    const invalidJsonFetcher = new ScriptedFetch();
    const { gateway: invalidJsonGateway } = gatewayWith(invalidJsonFetcher);
    queueProbe(invalidJsonFetcher);
    invalidJsonFetcher.enqueue(jsonResponse({ tokens: 5 }));
    invalidJsonFetcher.enqueue(
      jsonResponse({
        choices: [{ index: 0, message: { content: '{"risk":' }, finish_reason: "stop" }],
        usage: { prompt_tokens: 5, completion_tokens: 1, total_tokens: 6 },
      }),
    );

    const invalidJson = await invalidJsonGateway
      .completeStructured(structuredRequest(), z.strictObject({ risk: z.string() }))
      .catch((value: unknown) => value);
    expect(invalidJson).toMatchObject({
      code: "MODEL_OUTPUT_SCHEMA_INVALID",
      rawResponseRef: { kind: "diagnostic-artifact" },
      counts: { inputTokens: 5, outputTokens: 1 },
    });

    const invalidShapeFetcher = new ScriptedFetch();
    const { gateway: invalidShapeGateway } = gatewayWith(invalidShapeFetcher);
    queueProbe(invalidShapeFetcher);
    invalidShapeFetcher.enqueue(jsonResponse({ tokens: 5 }));
    invalidShapeFetcher.enqueue(
      jsonResponse({
        choices: [{ index: 0, message: { content: '{"risk":1}' }, finish_reason: "stop" }],
        usage: { prompt_tokens: 5, completion_tokens: 2, total_tokens: 7 },
      }),
    );

    const invalidShape = await invalidShapeGateway
      .completeStructured(structuredRequest(), z.strictObject({ risk: z.string() }))
      .catch((value: unknown) => value);
    expect(invalidShape).toMatchObject({
      code: "MODEL_OUTPUT_SCHEMA_INVALID",
      rawResponseRef: { kind: "diagnostic-artifact" },
      counts: { inputTokens: 5, outputTokens: 2 },
    });
  });

  it("rejects context overflow and expired calls before network side effects", async () => {
    const contextFetcher = new ScriptedFetch();
    const { gateway: contextGateway } = gatewayWith(contextFetcher);
    queueProbe(contextFetcher);
    contextFetcher.enqueue(jsonResponse({ tokens: 4_000 }));
    const contextError = await contextGateway
      .completeStructured(structuredRequest(), z.strictObject({ risk: z.string() }))
      .catch((value: unknown) => value);
    expect(contextError).toMatchObject({ code: "MODEL_CONTEXT_EXCEEDED" });
    expect(contextFetcher.calls).toHaveLength(4);

    const expiredFetcher = new ScriptedFetch();
    const { gateway: expiredGateway } = gatewayWith(expiredFetcher);
    const expired = await expiredGateway
      .completeStructured(
        { ...structuredRequest(), deadlineAt: "2030-01-01T00:00:00.500Z" },
        z.strictObject({ risk: z.string() }),
      )
      .catch((value: unknown) => value);
    expect(expired).toMatchObject({ code: "MODEL_REQUEST_TIMEOUT" });
    expect(expiredFetcher.calls).toHaveLength(0);
  });

  it("rejects an action quota below the deployment window before the inference call", async () => {
    const fetcher = new ScriptedFetch();
    const { gateway } = gatewayWith(fetcher);
    queueProbe(fetcher);
    fetcher.enqueue(jsonResponse({ tokens: 5 }));

    const error = await gateway
      .completeStructured(
        { ...structuredRequest(), maxInputTokens: 3 },
        z.strictObject({ risk: z.string() }),
      )
      .catch((value: unknown) => value);

    expect(error).toMatchObject({ code: "MODEL_CONTEXT_EXCEEDED", counts: { inputTokens: 5 } });
    expect(fetcher.calls.map((call) => new URL(call.url).pathname)).toEqual([
      "/health",
      "/props",
      "/v1/models",
      "/v1/chat/completions/input_tokens",
    ]);
  });

  it("rejects reported usage above the action allowance with the durable raw response", async () => {
    const fetcher = new ScriptedFetch();
    const { gateway } = gatewayWith(fetcher);
    queueProbe(fetcher);
    fetcher.enqueue(jsonResponse({ tokens: 5 }));
    fetcher.enqueue(
      jsonResponse({
        choices: [
          {
            index: 0,
            message: { role: "assistant", content: '{"risk":"stable"}' },
            finish_reason: "stop",
          },
        ],
        usage: { prompt_tokens: 5, completion_tokens: 300, total_tokens: 305 },
      }),
    );

    const error = await gateway
      .completeStructured(
        { ...structuredRequest(), maxContextTokens: 200 },
        z.strictObject({ risk: z.string() }),
      )
      .catch((value: unknown) => value);

    expect(error).toMatchObject({
      code: "MODEL_CONTEXT_EXCEEDED",
      rawResponseRef: { kind: "diagnostic-artifact" },
      counts: { inputTokens: 5, outputTokens: 300 },
    });
  });

  it("rejects a partial stream with its durable raw response", async () => {
    const fetcher = new ScriptedFetch();
    const { gateway } = gatewayWith(fetcher);
    queueProbe(fetcher);
    fetcher.enqueue(jsonResponse({ tokens: 5 }));
    fetcher.enqueue(
      streamResponse([
        'data: {"choices":[{"index":0,"delta":{"content":"部分"},"finish_reason":null}]}\n\n',
      ]),
    );

    const handle = gateway.streamConversation({
      ...testRequestBase,
      conversationRef: { entityId: "conversation", versionId: "v1" },
      promptTemplateRef: { entityId: "prompt", versionId: "v1" },
      messages: [{ role: "user", content: "继续" }],
      maxOutputTokens: 128,
    });
    const error = await handle.completed.catch((value: unknown) => value);
    expect(error).toMatchObject({
      code: "MODEL_STREAM_INTERRUPTED",
      rawResponseRef: { kind: "diagnostic-artifact" },
    });
  });

  it("rejects the terminal receipt when the consumer stops reading deltas", async () => {
    const fetcher = new ScriptedFetch();
    const { gateway } = gatewayWith(fetcher);
    queueProbe(fetcher);
    fetcher.enqueue(jsonResponse({ tokens: 5 }));
    fetcher.enqueue(
      streamResponse([
        'data: {"choices":[{"index":0,"delta":{"content":"first"},"finish_reason":null}]}\n\n',
        'data: {"choices":[{"index":0,"delta":{"content":"second"},"finish_reason":null}]}\n\n',
        'data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\n',
        "data: [DONE]\n\n",
      ]),
    );

    const handle = gateway.streamConversation({
      ...testRequestBase,
      conversationRef: { entityId: "conversation", versionId: "v1" },
      promptTemplateRef: { entityId: "prompt", versionId: "v1" },
      messages: [{ role: "user", content: "继续" }],
      maxOutputTokens: 128,
    });
    for await (const delta of handle.deltas) {
      expect(delta.sequence).toBe(0);
      break;
    }

    await expect(handle.completed).rejects.toMatchObject({ code: "MODEL_ABORTED" });
  });

  it("fails closed when the streaming artifact cannot be persisted", async () => {
    const fetcher = new ScriptedFetch();
    const store = new ArtifactStoreLatch();
    store.failNextPut();
    const { gateway } = gatewayWith(fetcher, store);
    queueProbe(fetcher);
    fetcher.enqueue(jsonResponse({ tokens: 5 }));
    fetcher.enqueue(
      streamResponse([
        'data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\n',
        "data: [DONE]\n\n",
      ]),
    );

    const handle = gateway.streamConversation({
      ...testRequestBase,
      conversationRef: { entityId: "conversation", versionId: "v1" },
      promptTemplateRef: { entityId: "prompt", versionId: "v1" },
      messages: [{ role: "user", content: "继续" }],
      maxOutputTokens: 128,
    });
    await expect(handle.completed).rejects.toMatchObject({
      code: "MODEL_ARTIFACT_PERSISTENCE_FAILED",
      diagnosticRef: { kind: "diagnostic-artifact" },
    });
  });

  it("surfaces C04 idempotency conflicts without retrying", async () => {
    const fetcher = new ScriptedFetch();
    const store = new ArtifactStoreLatch();
    store.failNextPut(makeArtifactError("ARTIFACT_IDEMPOTENCY_CONFLICT", "artifact.put"));
    const { gateway } = gatewayWith(fetcher, store);
    queueProbe(fetcher);
    fetcher.enqueue(jsonResponse({ tokens: 5 }));
    fetcher.enqueue(
      jsonResponse({
        choices: [{ index: 0, message: { content: '{"risk":"stable"}' }, finish_reason: "stop" }],
      }),
    );

    const error = await gateway
      .completeStructured(structuredRequest(), z.strictObject({ risk: z.string() }))
      .catch((value: unknown) => value);
    expect(error).toMatchObject({
      code: "MODEL_IDEMPOTENCY_CONFLICT",
      idempotencyKey: "idempotency-model",
      diagnosticRef: { kind: "diagnostic-artifact" },
    });
    expect(fetcher.calls).toHaveLength(5);
  });
});
