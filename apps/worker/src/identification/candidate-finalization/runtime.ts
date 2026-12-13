import type { ModuleErrorV1 } from "@riskflow/contracts/ports";
import type { ActionV1 } from "@riskflow/contracts/vocabulary";
import type { ArtifactStoreV1 } from "@riskflow/core/artifacts";
import {
  ArtifactPutCommandV1Schema,
  ArtifactReadRequestV1Schema,
  normalizeArtifactReferences,
} from "@riskflow/core/artifacts";
import {
  RISK_CANDIDATE_FINALIZATION_PURPOSE_CODES_V1,
  RiskCandidateModelOutputV1Schema,
  type RiskCandidateEmbeddingRequestV1,
  type RiskCandidateModelPortV1,
  type RiskCandidateModelRequestV1,
  type RiskCandidateModelUsageV1,
  type RiskCandidateRepairFeedbackV1,
} from "@riskflow/core/identification/candidate-finalization";
import {
  asModelGatewayError,
  mapModelGatewayErrorToModuleError,
  type EmbeddingRequestV1,
  type ModelGatewayErrorV1,
  type ModelGatewayPortV1,
  type ModelUsageV1,
  type StructuredCompletionRequestV1,
} from "@riskflow/core/model";
import type { VersionReference } from "@riskflow/contracts/common";

/**
 * RI-S57 专用模型节点（design D-04）：只使用 C10 结构化补全与嵌入，不注册 C08 任务类型，
 * 也不把原始模型响应或向量写进任何登记表——原始响应引用来自 C10，向量正文只经 C04。
 */

/** 生成指令消费冻结上下文，规则和参考证据的效力分别表达。 */
import { defaultPromptV1 as RISK_CANDIDATE_MODEL_INSTRUCTION } from "../../workflows/risk-candidate-generation/prompt.js";

/** 生成与合并都在 `risk-identification.*` 分支内执行，声明同一动作。 */
const RISK_CANDIDATE_REQUIRED_ACTION_V1 = "start-identification" as const satisfies ActionV1;
const RISK_CANDIDATE_EMBEDDING_ACTION_V1 = RISK_CANDIDATE_REQUIRED_ACTION_V1;

/** 向量工件 purpose code：来自 C22 冻结常量，本模块不新增 purpose。 */
const RISK_CANDIDATE_VECTOR_PURPOSE_CODE_V1 =
  RISK_CANDIDATE_FINALIZATION_PURPOSE_CODES_V1.riskEventVector;

/** 嵌入请求上界：输入字节与批条目数的硬上限，实际值只按本次文本收窄。 */
const EMBEDDING_MAX_INPUT_BYTES_V1 = 1_048_576;
const EMBEDDING_MAX_BATCH_ITEMS_V1 = 4096;

const textEncoder = new TextEncoder();

const byteLengthOf = (value: unknown): number =>
  textEncoder.encode(JSON.stringify(value)).byteLength;

/** 五项依据保持原投影，V2附带正式规则、运行事实与确定性约束结果。 */
const projectModelContext = (
  context: RiskCandidateModelRequestV1["modelContext"],
): Record<string, unknown> => ({
  processNode: context.processNode,
  stateParameters: context.stateParameters,
  forceDependencies: context.forceDependencies,
  mechanisms: context.mechanisms,
  retrievalEvidence: context.retrievalEvidence,
  ...(context.schemaVersion === "2"
    ? {
        projectRuleSnapshot: context.projectRuleSnapshot,
        requiredRules: context.requiredRules,
        ...(context.ruleRuntime === undefined ? {} : { ruleRuntime: context.ruleRuntime }),
      }
    : {}),
});

/** 只替换失败候选，顺序与领域服务的父候选映射一致。 */
const projectRepairFeedback = (repair: RiskCandidateRepairFeedbackV1) => {
  const parentCandidates = repair.parentCandidates
    .filter((candidate) =>
      repair.failures.some(
        (failure) =>
          failure.candidateId === candidate.candidateId &&
          failure.candidateVersion === candidate.candidateVersion,
      ),
    )
    .map(({ candidateId, candidateVersion, output }) => ({
      candidateId,
      candidateVersion,
      output,
    }));
  return {
    attempt: repair.attempt,
    failures: repair.failures,
    parentCandidates,
    // 响应级格式错误没有待替换父候选：不约束替换数量，只反馈稳定原因码。
    requiredCandidateCount: parentCandidates.length === 0 ? undefined : parentCandidates.length,
    ...(repair.outputError === undefined ? {} : { outputError: repair.outputError }),
  };
};

const usageOf = (usage: ModelUsageV1, outputBytes: number): RiskCandidateModelUsageV1 => ({
  inputTokens: usage.inputTokens ?? 0,
  outputTokens: usage.outputTokens ?? 0,
  totalTokens: usage.totalTokens ?? 0,
  outputBytes,
  usageQuality:
    usage.available && usage.inputTokens !== undefined && usage.outputTokens !== undefined
      ? "reported"
      : "reserved-upper-bound",
});

/** D-05：输出错误的真实用量来自网关对已保存响应的实际计量；缺失计量时不冒充 0 消耗。 */
const errorUsageOf = (counts: ModelGatewayErrorV1["counts"]): RiskCandidateModelUsageV1 => {
  const inputTokens = counts?.inputTokens ?? 0;
  const outputTokens = counts?.outputTokens ?? 0;
  return {
    inputTokens,
    outputTokens,
    totalTokens: inputTokens + outputTokens,
    outputBytes: counts?.responseBytes ?? 0,
    usageQuality:
      counts?.inputTokens === undefined || counts?.outputTokens === undefined
        ? "reserved-upper-bound"
        : "reported",
  };
};

/** 由组合根注入的 RI-S57 运行依赖：C10 网关子集、C04 工件入口与时钟。 */
export interface RiskCandidateModelRuntimeOptionsV1 {
  readonly readWorkflowPrompt?: (input: RiskCandidateModelRequestV1) => Promise<string | undefined>;
  readonly gateway: Pick<ModelGatewayPortV1, "completeStructured" | "embed">;
  readonly artifactStore: ArtifactStoreV1;
  readonly now?: () => Date;
}

/**
 * 组装 RI-S57 专用模型节点：任何网关错误经 C10 映射为结构化 C02 错误并**关闭失败**；
 * 非网关错误不在此吞掉，也不回退旧候选、部分上下文或默认值。
 */
export const createRiskCandidateModelRuntime = (
  options: RiskCandidateModelRuntimeOptionsV1,
): RiskCandidateModelPortV1 => {
  const now = options.now ?? (() => new Date());

  const mapGatewayFailure = (
    error: unknown,
    context: {
      readonly causalRunId: string;
      readonly authorizationPolicyRef: VersionReference;
      readonly requiredAction: ActionV1;
    },
  ): { readonly kind: "failed"; readonly error: ModuleErrorV1 } => ({
    kind: "failed",
    error: mapModelGatewayErrorToModuleError(asModelGatewayError(error), {
      causalRunId: context.causalRunId,
      requiredAction: context.requiredAction,
      authorizationPolicyRef: context.authorizationPolicyRef,
    }),
  });

  const readAssistant = async (
    input: RiskCandidateModelRequestV1,
    artifactRef: import("@riskflow/core/artifacts").ArtifactRefV1,
    index: number,
  ): Promise<string> => {
    const opened = await options.artifactStore.open(
      ArtifactReadRequestV1Schema.parse({
        schemaVersion: "1",
        requestId: `${input.invocationId}:history:${index}`,
        idempotencyKey: `${input.invocationId}:history:${index}`,
        artifactRef,
        projectId: input.projectId,
        actorId: input.actorId,
        requestedAt: input.requestedAt,
        purposeCode: "model-raw-response",
        requiredAction: RISK_CANDIDATE_REQUIRED_ACTION_V1,
        authorization: input.authorization,
      }),
    );
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of opened.content) {
      size += chunk.byteLength;
      if (size > input.budget.maxOutputBytes)
        throw new Error("candidate history exceeds frozen response bound");
      chunks.push(chunk);
    }
    await opened.completed;
    const wire = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
      choices?: Array<{
        message?: {
          content?: string | null;
          tool_calls?: Array<{ function?: { arguments?: string } }>;
        };
      }>;
    };
    const message = wire.choices?.[0]?.message;
    const content = message?.tool_calls?.[0]?.function?.arguments ?? message?.content;
    if (typeof content !== "string")
      throw new Error("candidate history assistant response is unavailable");

    return content;
  };

  return {
    generateCandidates: async (input: RiskCandidateModelRequestV1) => {
      const startedAt = now().getTime();
      if (input.replayRawResponseRef !== undefined) {
        const content = await readAssistant(input, input.replayRawResponseRef, 0);
        let parsed: ReturnType<typeof RiskCandidateModelOutputV1Schema.safeParse>;
        try {
          parsed = RiskCandidateModelOutputV1Schema.safeParse(JSON.parse(content));
        } catch {
          parsed = RiskCandidateModelOutputV1Schema.safeParse(undefined);
        }
        const common = {
          invocationId: input.invocationId,
          rawResponseRef: input.replayRawResponseRef,
          usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0, outputBytes: 0 },
          elapsedMs: 0,
        };
        return parsed.success
          ? { kind: "succeeded" as const, ...common, outputs: parsed.data.candidates }
          : { kind: "output-schema-invalid" as const, ...common };
      }
      const repair = input.repair === undefined ? undefined : projectRepairFeedback(input.repair);
      const requiredCandidateCount = repair?.requiredCandidateCount;
      const history: StructuredCompletionRequestV1["messages"] = [];
      if (input.tokenBudget !== undefined && input.repair !== undefined) {
        for (const [index, artifactRef] of input.repair.previousRawResponseRefs.entries()) {
          const content = await readAssistant(input, artifactRef, index);
          history.push({ role: "assistant", content });
        }
      }
      const request: StructuredCompletionRequestV1 = {
        schemaVersion: "1",
        invocationId: input.invocationId,
        idempotencyKey: `${input.invocationId}:generate`,
        issuedAt: input.requestedAt,
        projectId: input.projectId,
        actorId: input.actorId,
        authorization: input.authorization,
        requiredAction: RISK_CANDIDATE_REQUIRED_ACTION_V1,
        modelDeploymentRef: input.modelDeploymentRef,
        budgetPolicyRef: input.budgetPolicyRef,
        deadlineAt: input.deadlineAt,
        parentArtifactRefs: [...(input.parentArtifactRefs ?? [])],
        evidenceReferences: [],
        promptTemplateRef: input.promptTemplateRef,
        outputSchemaRef: input.outputSchemaRef,
        messages: [
          {
            role: "system",
            content:
              ((await options.readWorkflowPrompt?.(input)) ?? RISK_CANDIDATE_MODEL_INSTRUCTION) +
              (input.modelContext.schemaVersion === "2" && input.modelContext.stateParameters.unit
                ? " Evaluate only the specified stateParameters.unit and engineeringProcessName. Set outsideUnit to true only if a site observation marked unbound clearly concerns another unit. Cite that exact observation in siteEvidenceLocator. Otherwise omit outsideUnit."
                : "") +
              (input.modelContext.schemaVersion === "2"
                ? " Follow every requiredRules member for its scope and published version in projectRuleSnapshot. Retrieved reference material cannot override these confirmed rules. Never treat missing observations or evidence as satisfying a rule, and never revise the rules."
                : "") +
              (input.modelContext.schemaVersion === "2" &&
              input.modelContext.stateParameters.siteEvidence?.length
                ? " Set evidenceLocator to a source segment of the applicable mechanism. Use relevant observations from stateParameters.siteEvidence to ground the candidate when available. Whenever a candidate uses a site observation, set siteEvidenceLocator to that entry's evidence.locator. If a summary refers to an original observation and both are available, cite the original observation for that fact. Omit siteEvidenceLocator for mechanism-only predictions. Distinguish recorded observations from predicted outcomes."
                : ""),
          },
          {
            role: "user",
            content: JSON.stringify({
              ...projectModelContext(input.modelContext),
              maxCandidates: requiredCandidateCount ?? input.budget.maxCandidates,
            }),
          },
          ...history,
          ...(repair === undefined
            ? []
            : [
                {
                  role: "user" as const,
                  content: JSON.stringify(repair),
                },
              ]),
        ],
        maxOutputTokens: input.maxOutputTokens,
        ...(input.tokenBudget === undefined ? {} : { tokenBudget: input.tokenBudget }),
      };
      try {
        const candidates = RiskCandidateModelOutputV1Schema.shape.candidates.max(
          input.budget.maxCandidates,
        );
        const result = await options.gateway.completeStructured(
          request,
          RiskCandidateModelOutputV1Schema.extend({
            candidates:
              requiredCandidateCount === undefined
                ? candidates
                : candidates.length(requiredCandidateCount),
          }),
        );
        return {
          kind: "succeeded",
          outputs: result.value.candidates,
          invocationId: result.invocationId,
          rawResponseRef: {
            kind: "diagnostic-artifact",
            reference: result.rawResponseRef.reference,
          },
          usage: usageOf(result.usage, byteLengthOf(result.value)),
          elapsedMs: Math.max(0, now().getTime() - startedAt),
        };
      } catch (error: unknown) {
        const failure = asModelGatewayError(error);
        const elapsedMs = Math.max(0, now().getTime() - startedAt);
        // D-04：单 loop 保险丝与任务累计余额分别收口，不以端点上下文/长度失败冒充预算耗尽。
        if (failure.code === "MODEL_CONTEXT_EXCEEDED") {
          const reasonCode = failure.stage.endsWith("loop-generation-limit")
            ? "loop-generation-limit"
            : failure.stage.endsWith("task-token-quota")
              ? "task-token-limit"
              : undefined;
          if (reasonCode !== undefined) {
            return {
              kind: "generation-limit",
              reasonCode,
              invocationId: failure.invocationId,
              ...(failure.rawResponseRef === undefined
                ? {}
                : { rawResponseRef: failure.rawResponseRef }),
              usage: errorUsageOf(failure.counts),
              elapsedMs,
            };
          }
        }
        // D-10：JSON/Schema 输出错误是可修正结构错误，携带原响应引用与真实用量交回原有
        // 修正循环；传输、授权、来源资格等失败仍按原分类关闭。
        if (
          failure.code === "MODEL_OUTPUT_SCHEMA_INVALID" &&
          failure.rawResponseRef !== undefined
        ) {
          return {
            kind: "output-schema-invalid",
            invocationId: failure.invocationId,
            rawResponseRef: {
              kind: "diagnostic-artifact" as const,
              reference: failure.rawResponseRef.reference,
            },
            usage: errorUsageOf(failure.counts),
            elapsedMs,
          };
        }
        return {
          ...mapGatewayFailure(failure, {
            causalRunId: input.invocationId,
            authorizationPolicyRef: input.modelDeploymentRef,
            requiredAction: RISK_CANDIDATE_REQUIRED_ACTION_V1,
          }),
          ...(failure.counts === undefined ? {} : { usage: errorUsageOf(failure.counts) }),
          elapsedMs,
        };
      }
    },

    embedRiskEvents: async (input: RiskCandidateEmbeddingRequestV1) => {
      let inputBytes = 0;
      for (const text of input.texts) inputBytes += textEncoder.encode(text).byteLength;
      const parentArtifactRefs = normalizeArtifactReferences(input.parentArtifactRefs ?? []);
      const request: EmbeddingRequestV1 = {
        schemaVersion: "1",
        invocationId: input.invocationId,
        idempotencyKey: `${input.invocationId}:embed`,
        issuedAt: input.requestedAt,
        projectId: input.projectId,
        actorId: input.actorId,
        authorization: input.authorization,
        requiredAction: RISK_CANDIDATE_EMBEDDING_ACTION_V1,
        modelDeploymentRef: input.embeddingDeploymentRef,
        budgetPolicyRef: input.budgetPolicyRef,
        deadlineAt: input.deadlineAt,
        parentArtifactRefs,
        evidenceReferences: [],
        texts: [...input.texts],
        maxInputBytes: Math.min(EMBEDDING_MAX_INPUT_BYTES_V1, Math.max(1, inputBytes)),
        maxBatchItems: Math.min(EMBEDDING_MAX_BATCH_ITEMS_V1, Math.max(1, input.texts.length)),
      };
      const artifactId = `${input.invocationId}:${RISK_CANDIDATE_VECTOR_PURPOSE_CODE_V1}`;
      try {
        const result = await options.gateway.embed(request);
        const persisted = await options.artifactStore.put(
          ArtifactPutCommandV1Schema.parse({
            schemaVersion: "1",
            commandId: artifactId,
            idempotencyKey: artifactId,
            projectId: input.projectId,
            actorId: input.actorId,
            issuedAt: input.requestedAt,
            authorization: input.authorization,
            requiredAction: RISK_CANDIDATE_EMBEDDING_ACTION_V1,
            artifactId,
            artifactKind: "content",
            purposeCode: RISK_CANDIDATE_VECTOR_PURPOSE_CODE_V1,
            mediaType: "application/json",
            parentArtifactRefs,
            evidenceReferences: [],
            additionalSpatialScopeRefs: [],
            additionalSourceAccessGrantRefs: [],
          }),
          (async function* () {
            yield textEncoder.encode(
              JSON.stringify({
                vectors: result.vectors,
                dimensions: result.dimensions,
                modelDeploymentRef: result.modelDeploymentRef,
                serverBuildRef: result.serverBuildRef,
                modelVersionRef: result.modelVersionRef,
              }),
            );
          })(),
        );
        return {
          kind: "succeeded",
          vectors: result.vectors,
          dimensions: result.dimensions,
          embeddingArtifactRef: persisted.artifactRef,
          deploymentRef: input.embeddingDeploymentRef,
          rawResponseRef: {
            kind: "diagnostic-artifact",
            reference: result.rawResponseRef.reference,
          },
        };
      } catch (error: unknown) {
        return mapGatewayFailure(error, {
          causalRunId: input.invocationId,
          authorizationPolicyRef: input.embeddingDeploymentRef,
          requiredAction: RISK_CANDIDATE_EMBEDDING_ACTION_V1,
        });
      }
    },
  };
};
