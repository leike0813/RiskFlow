import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import { describe, expect, it } from "vitest";

import { MaterialAccessDecisionV1Schema } from "@riskflow/core/access";
import { ConversationRequestV1Schema, EmbeddingRequestV1Schema, z } from "@riskflow/core/model";
import { makeArtifactError } from "@riskflow/core/artifacts";

import {
  createNetworkApiModelGateway,
  ModelGatewayDeploymentConfigV1Schema,
} from "../../src/model/index.js";
import {
  ArtifactStoreLatch,
  jsonResponse,
  ScriptedFetch,
  streamResponse,
  structuredRequest,
  testRequestBase,
} from "./fixture.js";

const chatDeployment = (
  mode: "schema-prompt" | "server-json-schema" | "function-call" = "schema-prompt",
) => ({
  schemaVersion: "1" as const,
  protocol: "openai-chat" as const,
  deploymentRef: { entityId: "network-chat", versionId: "v1" },
  serviceContractRef: { entityId: "chat-contract", versionId: "v1" },
  modelVersionRef: { entityId: "minimax-m31", versionId: "v1" },
  baseUrl: "https://api.minimax.cn/v1",
  modelId: "MiniMax-M3.1-Flash",
  capabilities: ["completeStructured", "streamConversation"] as const,
  contextWindowTokens: 1_000_000,
  maxOutputTokens: 4096,
  structuredOutputMode: mode,
  reasoningEffort: "low" as const,
  credentialRef: "minimax-key",
  requestTimeoutMs: 2_000,
  streamIdleTimeoutMs: 1_000,
  maxResponseBytes: 64 * 1024,
  maxInputBytes: 16 * 1024,
  maxBatchItems: 8,
  inputTokenUpperBoundPolicy: { maxTokensPerInputByte: 1, requestOverheadTokens: 128 },
});

const ollamaDeployment = () => ({
  schemaVersion: "1" as const,
  protocol: "ollama-embed" as const,
  deploymentRef: { entityId: "network-embed", versionId: "v1" },
  serviceContractRef: { entityId: "ollama-contract", versionId: "0.40.0" },
  modelVersionRef: {
    entityId: "qwen3-embedding-4b",
    versionId: "df5bd2e3c74cd8d069d21dc038f1b359fcdc9458fce1c99bd43c9eb1518ff907",
  },
  baseUrl: "http://192.168.13.11:11434" as const,
  modelId: "qwen3-embedding:4b",
  capabilities: ["embed"] as const,
  contextWindowTokens: 40960,
  embeddingDimensions: 2560,
  expectedServerVersion: "0.40.0",
  expectedModelDigest: "df5bd2e3c74cd8d069d21dc038f1b359fcdc9458fce1c99bd43c9eb1518ff907",
  requestTimeoutMs: 2_000,
  streamIdleTimeoutMs: 1_000,
  maxResponseBytes: 64 * 1024,
  maxInputBytes: 16 * 1024,
  maxBatchItems: 8,
  inputTokenUpperBoundPolicy: { maxTokensPerInputByte: 1, requestOverheadTokens: 128 },
});

class UniqueCommandArtifactStore extends ArtifactStoreLatch {
  readonly #commandIds = new Set<string>();

  override async put(
    command: Parameters<ArtifactStoreLatch["put"]>[0],
    content: Parameters<ArtifactStoreLatch["put"]>[1],
  ) {
    if (this.#commandIds.has(command.commandId))
      throw makeArtifactError("ARTIFACT_REGISTRY_FAILURE", "registry.register");
    this.#commandIds.add(command.commandId);
    return super.put(command, content);
  }
}

const gateway = (
  fetcher: ScriptedFetch,
  deployments = [chatDeployment()],
  store = new ArtifactStoreLatch(),
  observe?: (value: { readonly stage: string; readonly serverVersion?: string }) => void,
) =>
  createNetworkApiModelGateway({
    deployments,
    artifactStore: store,
    credentials: { "minimax-key": "test-secret" },
    fetchImpl: fetcher.fetch,
    now: () => new Date("2030-01-01T00:00:01.000Z"),
    observe,
  });

const materialDecision = MaterialAccessDecisionV1Schema.parse({
  schemaVersion: "1",
  context: {
    ...testRequestBase.authorization,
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
    modelDeploymentRef: ollamaDeployment().deploymentRef,
    texts: ["公共资料"],
    maxInputBytes: 1024,
    maxBatchItems: 1,
  });

const startOllamaProtocol = async () => {
  const server = createServer((request, response) => {
    request.resume();
    response.setHeader("content-type", "application/json");
    const path = new URL(request.url ?? "/", "http://localhost").pathname;
    const body =
      path === "/api/version"
        ? { version: "0.40.0" }
        : path === "/api/tags"
          ? {
              models: [
                {
                  name: "qwen3-embedding:4b",
                  digest: ollamaDeployment().expectedModelDigest,
                },
              ],
            }
          : path === "/api/show"
            ? {
                model_info: { "qwen3.embedding_length": 2560, "qwen3.context_length": 40960 },
              }
            : path === "/api/embed"
              ? {
                  model: "qwen3-embedding:4b",
                  embeddings: [Array.from({ length: 2560 }, () => 0.1)],
                  prompt_eval_count: 1,
                }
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

describe("network API model gateway", () => {
  it.each([true, false])(
    "counts reasoning according to the frozen endpoint specification: included=%s",
    async (included) => {
      const config = {
        ...chatDeployment(),
        tokenAccounting: {
          reasoningTokensIncludedInOutput: included,
          generationLimitIncludesReasoning: true,
          cancellation: "connection-only" as const,
        },
      };
      const fetcher = new ScriptedFetch();
      fetcher.enqueue(
        jsonResponse({
          model: config.modelId,
          choices: [{ index: 0, message: { content: '{"risk":"stable"}' }, finish_reason: "stop" }],
          usage: {
            prompt_tokens: 100,
            completion_tokens: included ? 12 : 2,
            total_tokens: 112,
            completion_tokens_details: { reasoning_tokens: 10 },
          },
        }),
      );
      const result = await gateway(fetcher, [config]).completeStructured(
        {
          ...structuredRequest(),
          modelDeploymentRef: config.deploymentRef,
          maxOutputTokens: 131072,
          tokenBudget: { maxWeightedTokens: 524288, outputTokenWeight: 4 },
        },
        z.strictObject({ risk: z.string() }),
      );
      expect(result.usage).toMatchObject({
        inputTokens: 100,
        outputTokens: 12,
        reasoningTokens: 10,
      });
      expect(JSON.parse(fetcher.calls[0]!.body!).max_tokens).toBe(config.maxOutputTokens);
    },
  );
  it("keeps missing usage explicit and distinguishes the loop fuse from the endpoint limit", async () => {
    const config = chatDeployment();
    const fetcher = new ScriptedFetch();
    const wire = {
      model: config.modelId,
      choices: [{ index: 0, message: { content: '{"risk":"stable"}' }, finish_reason: "stop" }],
    };
    fetcher.enqueue(jsonResponse(wire));
    const request = {
      ...structuredRequest(),
      modelDeploymentRef: config.deploymentRef,
      maxOutputTokens: 100,
      tokenBudget: { maxWeightedTokens: 524288, outputTokenWeight: 4 },
    };
    const result = await gateway(fetcher).completeStructured(
      request,
      z.strictObject({ risk: z.string() }),
    );
    expect(result.usage.available).toBe(false);
    fetcher.enqueue(
      jsonResponse({ ...wire, choices: [{ ...wire.choices[0], finish_reason: "length" }] }),
    );
    await expect(
      gateway(fetcher).completeStructured(request, z.strictObject({ risk: z.string() })),
    ).rejects.toMatchObject({
      code: "MODEL_CONTEXT_EXCEEDED",
      stage: "chat.loop-generation-limit",
    });
    fetcher.enqueue(
      jsonResponse({ ...wire, choices: [{ ...wire.choices[0], finish_reason: "length" }] }),
    );
    await expect(
      gateway(fetcher).completeStructured(
        { ...request, maxOutputTokens: 131072 },
        z.strictObject({ risk: z.string() }),
      ),
    ).rejects.toMatchObject({
      code: "MODEL_CONTEXT_EXCEEDED",
      stage: "chat.endpoint-generation-limit",
    });
  });
  const resultCall = (args = '{"risk":"stable"}', name = "emit_result") => ({
    id: "result-call-1",
    type: "function",
    function: { name, arguments: args },
  });
  const resultMessage = { content: null, tool_calls: [resultCall()] };

  it.each(
    ["tool_calls", "stop"].flatMap((finishReason) =>
      [null, "", undefined].map((content) => ({ finishReason, content })),
    ),
  )(
    "reads one function result with $finishReason and content=$content",
    async ({ finishReason, content }) => {
      const fetcher = new ScriptedFetch();
      fetcher.enqueue(
        jsonResponse({
          model: "MiniMax-M3.1-Flash",
          choices: [
            { index: 0, message: { ...resultMessage, content }, finish_reason: finishReason },
          ],
          usage: { prompt_tokens: 120, completion_tokens: 3, total_tokens: 123 },
        }),
      );
      const result = await gateway(fetcher, [chatDeployment("function-call")]).completeStructured(
        { ...structuredRequest(), modelDeploymentRef: chatDeployment().deploymentRef },
        z.strictObject({ risk: z.string() }),
      );
      expect(result.value).toEqual({ risk: "stable" });
      expect(result.finishReason).toBe("stop");
      const sent = JSON.parse(fetcher.calls[0]!.body!);
      expect(sent.tools).toHaveLength(1);
      expect(sent.tools[0]).toMatchObject({
        type: "function",
        function: { name: "emit_result", parameters: { required: ["risk"] } },
      });
      expect(sent.tool_choice).toBeUndefined();
      expect(sent.tools[0].function.strict).toBeUndefined();
      expect(sent.response_format).toBeUndefined();
      expect(result.usage).toMatchObject({ inputTokens: 120, outputTokens: 3 });
      expect(fetcher.calls).toHaveLength(1);
    },
  );

  it.each([
    { label: "wrong index", patch: { index: 1 }, code: "MODEL_STRUCTURE_INVALID" },
    {
      label: "wrong call type",
      patch: { message: { content: null, tool_calls: [{ ...resultCall(), type: "command" }] } },
      code: "MODEL_PROTOCOL_ERROR",
    },
    {
      label: "missing call identity",
      patch: {
        message: {
          content: null,
          tool_calls: [{ type: "function", function: resultCall().function }],
        },
      },
      code: "MODEL_PROTOCOL_ERROR",
    },
    {
      label: "missing call",
      patch: { message: { content: null } },
      code: "MODEL_STRUCTURE_INVALID",
    },
    {
      label: "empty calls",
      patch: { message: { content: null, tool_calls: [] } },
      code: "MODEL_STRUCTURE_INVALID",
    },
    {
      label: "multiple calls",
      patch: { message: { content: null, tool_calls: [resultCall(), resultCall()] } },
      code: "MODEL_STRUCTURE_INVALID",
    },
    {
      label: "wrong name",
      patch: { message: { content: null, tool_calls: [resultCall(undefined, "other_result")] } },
      code: "MODEL_STRUCTURE_INVALID",
    },
    {
      label: "text result",
      patch: { message: { ...resultMessage, content: '{"risk":"stable"}' } },
      code: "MODEL_STRUCTURE_INVALID",
    },
    {
      label: "stop without function",
      patch: { finish_reason: "stop", message: { content: '{"risk":"stable"}' } },
      code: "MODEL_STRUCTURE_INVALID",
    },
    { label: "truncated", patch: { finish_reason: "length" }, code: "MODEL_STRUCTURE_INVALID" },
    {
      label: "invalid arguments",
      patch: { message: { content: null, tool_calls: [resultCall('{"risk":')] } },
      code: "MODEL_OUTPUT_SCHEMA_INVALID",
    },
    {
      label: "wrong field type",
      patch: { message: { content: null, tool_calls: [resultCall('{"risk":1}')] } },
      code: "MODEL_OUTPUT_SCHEMA_INVALID",
    },
    {
      label: "additional field",
      patch: {
        message: { content: null, tool_calls: [resultCall('{"risk":"stable","extra":1}')] },
      },
      code: "MODEL_OUTPUT_SCHEMA_INVALID",
    },
  ])("rejects function result: $label without retry", async ({ patch, code }) => {
    const fetcher = new ScriptedFetch();
    fetcher.enqueue(
      jsonResponse({
        model: "MiniMax-M3.1-Flash",
        choices: [{ index: 0, message: resultMessage, finish_reason: "tool_calls", ...patch }],
        usage: { prompt_tokens: 120, completion_tokens: 3, total_tokens: 123 },
      }),
    );
    const error = await gateway(fetcher, [chatDeployment("function-call")])
      .completeStructured(
        { ...structuredRequest(), modelDeploymentRef: chatDeployment().deploymentRef },
        z.strictObject({ risk: z.string() }),
      )
      .catch((value: unknown) => value);
    expect(error).toMatchObject({
      code,
      retryable: false,
      rawResponseRef: { kind: "diagnostic-artifact" },
      counts: { inputTokens: 120, outputTokens: 3 },
    });
    expect(fetcher.calls).toHaveLength(1);
  });

  it("strictly validates the backend wrapper and schema-prompt output without repair", async () => {
    expect(
      ModelGatewayDeploymentConfigV1Schema.safeParse({
        backend: "network-api",
        config: { ...chatDeployment(), unexpected: true },
      }).success,
    ).toBe(false);
    const fetcher = new ScriptedFetch();
    fetcher.enqueue(
      jsonResponse({
        model: "MiniMax-M3.1-Flash",
        choices: [{ index: 0, message: { content: '{"risk":"stable"}' }, finish_reason: "stop" }],
        usage: { prompt_tokens: 120, completion_tokens: 3, total_tokens: 123 },
      }),
    );
    const result = await gateway(fetcher).completeStructured(
      { ...structuredRequest(), modelDeploymentRef: chatDeployment().deploymentRef },
      z.strictObject({ risk: z.string() }),
    );
    expect(result.value).toEqual({ risk: "stable" });
    const sent = JSON.parse(fetcher.calls[0]!.body!);
    expect(sent.messages[0].content).toContain('"risk"');
    expect(sent.response_format).toBeUndefined();
    expect(fetcher.calls[0]!.url).toBe("https://api.minimax.cn/v1/chat/completions");
    expect(fetcher.calls[0]!.signal).toBeInstanceOf(AbortSignal);
  });

  it("uses distinct raw artifact command identities across invocations on one store", async () => {
    const fetcher = new ScriptedFetch();
    const store = new UniqueCommandArtifactStore();
    for (const risk of ["stable", "changing"])
      fetcher.enqueue(
        jsonResponse({
          model: "MiniMax-M3.1-Flash",
          choices: [
            { index: 0, message: { content: JSON.stringify({ risk }) }, finish_reason: "stop" },
          ],
          usage: { prompt_tokens: 100, completion_tokens: 2, total_tokens: 102 },
        }),
      );
    const gatewayInstance = gateway(fetcher, [chatDeployment()], store);
    const schema = z.strictObject({ risk: z.string() });
    const first = structuredRequest();
    await gatewayInstance.completeStructured(
      { ...first, modelDeploymentRef: chatDeployment().deploymentRef },
      schema,
    );
    await gatewayInstance.completeStructured(
      {
        ...first,
        invocationId: "invocation-model-second",
        idempotencyKey: "idempotency-model-second",
        modelDeploymentRef: chatDeployment().deploymentRef,
      },
      schema,
    );
    expect(store.commands).toHaveLength(2);
    expect(new Set(store.commands.map(({ commandId }) => commandId)).size).toBe(2);
    expect(
      new Set([...store.artifacts.values()].map(({ bytes }) => new TextDecoder().decode(bytes)))
        .size,
    ).toBe(2);
  });

  it.each([
    {
      version: "0.40.0",
      expectedVersion: "0.40.0",
      baseUrl: "http://192.168.13.11:11434",
      maxInputBytes: 1024,
    },
    {
      version: "0.40.3",
      expectedVersion: "0.40.0",
      baseUrl: "http://192.168.13.11:11434",
      maxInputBytes: new TextEncoder().encode("风险文本").byteLength,
    },
    {
      version: "0.34.1",
      expectedVersion: "0.34.1",
      baseUrl: "http://127.0.0.1:11434",
      maxInputBytes: 1024,
    },
  ])(
    "probes Ollama $version and preserves embedding order and dimensions",
    async ({ version, expectedVersion, baseUrl, maxInputBytes }) => {
      const fetcher = new ScriptedFetch();
      const observations: Record<string, unknown>[] = [];
      fetcher.enqueue(jsonResponse({ version }));
      fetcher.enqueue(
        jsonResponse({
          models: [
            {
              name: "qwen3-embedding:4b",
              model: "qwen3-embedding:4b",
              modified_at: "2026-10-11T00:00:00Z",
              size: 4_000_000_000,
              digest: ollamaDeployment().expectedModelDigest,
              details: { format: "gguf", family: "qwen3" },
            },
          ],
        }),
      );
      fetcher.enqueue(
        jsonResponse({
          model_info: { "qwen3.embedding_length": 2560, "qwen3.context_length": 40960 },
        }),
      );
      fetcher.enqueue(
        jsonResponse({
          model: "qwen3-embedding:4b",
          embeddings: [Array.from({ length: 2560 }, () => 0.1)],
          prompt_eval_count: 3,
          total_duration: 12_000,
          load_duration: 3_000,
          prompt_eval_duration: 4_000,
        }),
      );
      const request = EmbeddingRequestV1Schema.parse({
        ...testRequestBase,
        modelDeploymentRef: ollamaDeployment().deploymentRef,
        texts: ["风险文本"],
        maxInputBytes,
        maxBatchItems: 2,
      });
      const result = await gateway(
        fetcher,
        [{ ...ollamaDeployment(), baseUrl, expectedServerVersion: expectedVersion }],
        undefined,
        (observation) => observations.push(observation),
      ).embed(request);
      expect(result.vectors[0]).toHaveLength(2560);
      expect(fetcher.calls.every((call) => new URL(call.url).origin === baseUrl)).toBe(true);
      expect(observations).toContainEqual(
        expect.objectContaining({ stage: "probe.version", serverVersion: version }),
      );
      expect(fetcher.calls.map((call) => new URL(call.url).pathname)).toEqual([
        "/api/version",
        "/api/tags",
        "/api/show",
        "/api/embed",
      ]);
      expect(JSON.parse(fetcher.calls.at(-1)!.body!)).toMatchObject({ truncate: false });
      expect(
        fetcher.calls.every(
          (call) =>
            call.method !== "POST" ||
            call.url.endsWith("/api/embed") ||
            call.url.endsWith("/api/show"),
        ),
      ).toBe(true);
    },
  );

  it("passes material decisions to raw responses and failure diagnostics", async () => {
    const protocol = await startOllamaProtocol();
    try {
      const store = new ArtifactStoreLatch();
      const gatewayInstance = createNetworkApiModelGateway({
        deployments: [{ ...ollamaDeployment(), baseUrl: protocol.baseUrl }],
        artifactStore: store,
        now: () => new Date("2030-01-01T00:00:01.000Z"),
      });

      await gatewayInstance.embed(materialEmbeddingRequest());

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
    diagnosticFetcher.enqueueError(new TypeError("connection refused"));
    await expect(
      gateway(diagnosticFetcher, [ollamaDeployment()], diagnosticStore).embed(
        materialEmbeddingRequest(),
      ),
    ).rejects.toMatchObject({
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
    const store = new ArtifactStoreLatch();
    const gatewayInstance = gateway(fetcher, [ollamaDeployment()], store);
    const request = materialEmbeddingRequest();
    const decision = request.materialAccessDecisions![0]!;
    const wrongActor = {
      ...decision,
      context: { ...decision.context, actorId: "another-actor" },
    };

    await expect(
      gatewayInstance.embed({ ...request, materialAccessDecisions: [wrongActor] }),
    ).rejects.toMatchObject({ code: "MODEL_INPUT_INVALID" });
    expect(fetcher.calls).toHaveLength(0);
    expect(store.commands).toHaveLength(0);
  });

  it("leaves the material decision owner binding to the artifact registry", async () => {
    // 资料访问决定与工程的归属由资料清单侧的 materialAccessRequirements 强制；
    // 请求级只约束决定主体与请求主体一致，不再按动作无条件要求资料访问决定。
    const protocol = await startOllamaProtocol();
    try {
      const store = new ArtifactStoreLatch();
      const gatewayInstance = createNetworkApiModelGateway({
        deployments: [{ ...ollamaDeployment(), baseUrl: protocol.baseUrl }],
        artifactStore: store,
        now: () => new Date("2030-01-01T00:00:01.000Z"),
      });
      const request = materialEmbeddingRequest();
      const decision = request.materialAccessDecisions![0]!;
      const wrongOwner = {
        ...decision,
        context: { ...decision.context, projectId: "another-project" },
        ownerScope: { kind: "project" as const, projectId: "another-project" },
      };

      const result = await gatewayInstance.embed({
        ...request,
        materialAccessDecisions: [wrongOwner],
      });

      expect(result.vectors[0]).toHaveLength(2560);
      expect(store.commands).toHaveLength(1);
      expect(store.commands[0]).toMatchObject({ materialAccessDecisions: [wrongOwner] });
    } finally {
      await protocol.close();
    }
  });

  it.each([
    "file:///tmp/ollama",
    "http://user:password@127.0.0.1:11434",
    "http://127.0.0.1:11434/api",
    "http://127.0.0.1:11434?key=value",
    "http://127.0.0.1:11434#fragment",
  ])("rejects an invalid embedding service origin %s", (baseUrl) => {
    expect(
      ModelGatewayDeploymentConfigV1Schema.safeParse({
        backend: "network-api",
        config: { ...ollamaDeployment(), baseUrl },
      }).success,
    ).toBe(false);
  });

  it.each(["0.41.0", "1.0.0", "0.40.3-dev"])(
    "rejects incompatible Ollama version %s and records the observed value",
    async (version) => {
      const fetcher = new ScriptedFetch();
      const observations: Record<string, unknown>[] = [];
      fetcher.enqueue(jsonResponse({ version }));
      const request = EmbeddingRequestV1Schema.parse({
        ...testRequestBase,
        modelDeploymentRef: ollamaDeployment().deploymentRef,
        texts: ["风险文本"],
        maxInputBytes: 1024,
        maxBatchItems: 2,
      });
      await expect(
        gateway(fetcher, [ollamaDeployment()], undefined, (observation) =>
          observations.push(observation),
        ).embed(request),
      ).rejects.toMatchObject({ code: "MODEL_DEPLOYMENT_MISMATCH", stage: "probe.version" });
      expect(observations).toContainEqual(
        expect.objectContaining({
          stage: "probe.version",
          resultCode: "MODEL_DEPLOYMENT_MISMATCH",
          serverVersion: version,
        }),
      );
      expect(fetcher.calls.map((call) => new URL(call.url).pathname)).toEqual(["/api/version"]);
    },
  );

  it.each(["body", "wire", "batch"] as const)(
    "rejects embedding %s budget overflow before HTTP",
    async (boundary) => {
      const fetcher = new ScriptedFetch(),
        store = new ArtifactStoreLatch();
      const text = "风险文本",
        contentBytes = new TextEncoder().encode(text).byteLength;
      const config = {
        ...ollamaDeployment(),
        ...(boundary === "wire" ? { maxInputBytes: contentBytes } : {}),
        ...(boundary === "batch" ? { maxBatchItems: 1 } : {}),
      };
      const request = EmbeddingRequestV1Schema.parse({
        ...testRequestBase,
        modelDeploymentRef: config.deploymentRef,
        texts: boundary === "batch" ? [text, text] : [text],
        maxInputBytes:
          boundary === "body" ? contentBytes - 1 : boundary === "wire" ? contentBytes : 1024,
        maxBatchItems: boundary === "batch" ? 2 : 1,
      });
      const failure = await gateway(fetcher, [config], store)
        .embed(request)
        .catch((error) => error);
      expect(failure).toMatchObject({
        code: boundary === "batch" ? "MODEL_INPUT_INVALID" : "MODEL_CONTEXT_EXCEEDED",
        stage: boundary === "wire" ? "request.input-bytes" : "request.input-budget",
      });
      expect(fetcher.calls).toHaveLength(0);
      expect(store.commands).toHaveLength(0);
    },
  );

  it("rejects Ollama actual usage above the conservative input token bound", async () => {
    const fetcher = new ScriptedFetch();
    fetcher.enqueue(jsonResponse({ version: "0.40.0" }));
    fetcher.enqueue(
      jsonResponse({
        models: [{ name: "qwen3-embedding:4b", digest: ollamaDeployment().expectedModelDigest }],
      }),
    );
    fetcher.enqueue(
      jsonResponse({
        model_info: { "qwen3.embedding_length": 2560, "qwen3.context_length": 40960 },
      }),
    );
    fetcher.enqueue(
      jsonResponse({
        model: "qwen3-embedding:4b",
        embeddings: [Array.from({ length: 2560 }, () => 0.1)],
        prompt_eval_count: 40961,
      }),
    );
    const request = EmbeddingRequestV1Schema.parse({
      ...testRequestBase,
      modelDeploymentRef: ollamaDeployment().deploymentRef,
      texts: ["短文本"],
      maxInputBytes: 1024,
      maxBatchItems: 2,
    });
    await expect(gateway(fetcher, [ollamaDeployment()]).embed(request)).rejects.toMatchObject({
      code: "MODEL_CONTEXT_EXCEEDED",
    });
  });

  it("按工具序号合并流式参数，不把参数输出为正文", async () => {
    const fetcher = new ScriptedFetch();
    const chunks = [
      {
        tool_calls: [
          {
            index: 0,
            id: "c1",
            type: "function",
            function: { name: "read", arguments: '{"value":' },
          },
        ],
      },
      { tool_calls: [{ index: 0, function: { arguments: "2}" } }] },
    ];
    fetcher.enqueue(
      streamResponse([
        ...chunks.map(
          (delta) =>
            "data: " +
            JSON.stringify({ choices: [{ index: 0, delta, finish_reason: null }] }) +
            "\n\n",
        ),
        'data: {"choices":[{"index":0,"delta":{},"finish_reason":"tool_calls"}],"usage":{"prompt_tokens":10,"completion_tokens":2,"total_tokens":12}}\n\n',
        "data: [DONE]\n\n",
      ]),
    );
    const handle = createNetworkApiModelGateway({
      deployments: [chatDeployment()],
      artifactStore: new ArtifactStoreLatch(),
      credentials: { "minimax-key": "test-secret" },
      fetchImpl: fetcher.fetch,
      now: () => new Date("2030-01-01T00:00:01.000Z"),
    }).streamConversation(
      ConversationRequestV1Schema.parse({
        ...testRequestBase,
        modelDeploymentRef: chatDeployment().deploymentRef,
        conversationRef: { entityId: "conversation", versionId: "v1" },
        promptTemplateRef: { entityId: "prompt", versionId: "v1" },
        messages: [{ role: "user", content: "查询" }],
        tools: [{ name: "read", description: "读取", parameters: { type: "object" } }],
        maxOutputTokens: 128,
      }),
    );
    const text = [];
    for await (const part of handle.deltas) text.push(part.text);
    expect(text).toEqual([]);
    const receipt = await handle.completed;
    expect(JSON.parse(receipt.toolCalls![0]!.arguments)).toEqual({ value: 2 });
  });

  it("streams only user-facing content and never persists internal thinking fields or blocks", async () => {
    const fetcher = new ScriptedFetch();
    const store = new ArtifactStoreLatch();
    fetcher.enqueue(
      streamResponse([
        'data: {"choices":[{"index":0,"delta":{"content":"开<th"},"finish_reason":null}]}\n\n',
        'data: {"choices":[{"index":0,"delta":{"content":"ink>hidden</think>放" ,"reasoning_content":"private"},"finish_reason":null}]}\n\n',
        'data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":10,"completion_tokens":2,"total_tokens":12}}\n\n',
        "data: [DONE]\n\n",
      ]),
    );
    const request = ConversationRequestV1Schema.parse({
      ...testRequestBase,
      modelDeploymentRef: chatDeployment().deploymentRef,
      conversationRef: { entityId: "conversation", versionId: "v1" },
      promptTemplateRef: { entityId: "prompt", versionId: "v1" },
      messages: [{ role: "user", content: "说一句话" }],
      maxOutputTokens: 128,
    });
    const handle = createNetworkApiModelGateway({
      deployments: [chatDeployment()],
      artifactStore: store,
      credentials: { "minimax-key": "test-secret" },
      fetchImpl: fetcher.fetch,
      now: () => new Date("2030-01-01T00:00:01.000Z"),
    }).streamConversation(request);
    const text: string[] = [];
    for await (const delta of handle.deltas) text.push(delta.text);
    await handle.completed;
    expect(text.join("")).toBe("开放");
    const persisted = [...store.artifacts.values()]
      .map((artifact) => new TextDecoder().decode(artifact.bytes))
      .join("\n");
    expect(persisted).not.toContain("private");
    expect(persisted).not.toContain("hidden");
  });

  it("rejects a structured action quota below the deployment window before any inference", async () => {
    const fetcher = new ScriptedFetch();
    const schema = z.strictObject({ risk: z.string() });
    const request = { ...structuredRequest(), modelDeploymentRef: chatDeployment().deploymentRef };

    const inputRejected = await gateway(fetcher)
      .completeStructured({ ...request, maxInputTokens: 8 }, schema)
      .catch((value: unknown) => value);
    expect(inputRejected).toMatchObject({
      code: "MODEL_CONTEXT_EXCEEDED",
      counts: { inputTokens: expect.any(Number) },
    });

    const contextRejected = await gateway(fetcher)
      .completeStructured({ ...request, maxContextTokens: 16 }, schema)
      .catch((value: unknown) => value);
    expect(contextRejected).toMatchObject({ code: "MODEL_CONTEXT_EXCEEDED" });
    const deploymentRejected = await gateway(fetcher, [
      { ...chatDeployment(), contextWindowTokens: 1_024, maxOutputTokens: 512 },
    ])
      .completeStructured(
        {
          ...request,
          messages: [{ role: "user", content: "x".repeat(2_048) }],
          maxContextTokens: 1_048_576,
          maxOutputTokens: 128,
        },
        schema,
      )
      .catch((value: unknown) => value);
    expect(deploymentRejected).toMatchObject({ code: "MODEL_CONTEXT_EXCEEDED" });
    expect(fetcher.calls).toHaveLength(0);
  });

  it("keeps the durable raw response and actual counts when usage exceeds the action allowance", async () => {
    const fetcher = new ScriptedFetch();
    fetcher.enqueue(
      jsonResponse({
        model: "MiniMax-M3.1-Flash",
        choices: [{ index: 0, message: { content: '{"risk":"stable"}' }, finish_reason: "stop" }],
        usage: { prompt_tokens: 1_200, completion_tokens: 6, total_tokens: 1_206 },
      }),
    );

    const error = await gateway(fetcher)
      .completeStructured(
        {
          ...structuredRequest(),
          modelDeploymentRef: chatDeployment().deploymentRef,
          maxInputTokens: 1_000,
        },
        z.strictObject({ risk: z.string() }),
      )
      .catch((value: unknown) => value);

    expect(error).toMatchObject({
      code: "MODEL_CONTEXT_EXCEEDED",
      rawResponseRef: { kind: "diagnostic-artifact" },
      counts: { inputTokens: 1_200, outputTokens: 6 },
    });
    expect(fetcher.calls).toHaveLength(1);
  });

  it("retains actual counts when a persisted response fails post-parse validation", async () => {
    const schema = z.strictObject({ risk: z.string() });
    const request = { ...structuredRequest(), modelDeploymentRef: chatDeployment().deploymentRef };

    const shapeFetcher = new ScriptedFetch();
    shapeFetcher.enqueue(
      jsonResponse({
        model: "MiniMax-M3.1-Flash",
        choices: [{ index: 0, message: { content: '{"risk":1}' }, finish_reason: "stop" }],
        usage: { prompt_tokens: 90, completion_tokens: 4, total_tokens: 94 },
      }),
    );
    const shapeError = await gateway(shapeFetcher)
      .completeStructured(request, schema)
      .catch((value: unknown) => value);
    expect(shapeError).toMatchObject({
      code: "MODEL_OUTPUT_SCHEMA_INVALID",
      rawResponseRef: { kind: "diagnostic-artifact" },
      counts: { inputTokens: 90, outputTokens: 4 },
    });

    const protocolFetcher = new ScriptedFetch();
    protocolFetcher.enqueue(
      jsonResponse({
        choices: [{ index: 0, message: { content: "x" }, finish_reason: "tool_calls" }],
        usage: { prompt_tokens: 70, completion_tokens: 2, total_tokens: 72 },
      }),
    );
    const protocolError = await gateway(protocolFetcher)
      .completeStructured(request, schema)
      .catch((value: unknown) => value);
    expect(protocolError).toMatchObject({
      code: "MODEL_PROTOCOL_ERROR",
      rawResponseRef: { kind: "diagnostic-artifact" },
      counts: { inputTokens: 70, outputTokens: 2 },
    });
  });
});
