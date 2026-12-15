import type { DomainEventV1 } from "@riskflow/contracts/events";
import { DomainEventV1Schema } from "@riskflow/contracts/events";
import { isDeepStrictEqual } from "node:util";
import type { VersionReference } from "@riskflow/contracts/common";
import type {
  AuthorizationContextV2,
  ContentArtifactRefV1,
  ContractReferenceV1,
  KnowledgeReleaseRefV1,
  RetrievalEvidenceBaseReleaseRefV1,
} from "@riskflow/contracts/ports";
import type { ActionV1 } from "@riskflow/contracts/vocabulary";
import { ContentArtifactRefV1Schema } from "@riskflow/contracts/ports";
import type { ArtifactStoreV1, ArtifactRefV1 } from "@riskflow/core/artifacts";
import { MATERIAL_ACTION_V1_VALUES, type MaterialAccessDecisionV1 } from "@riskflow/core/access";
import type {
  IdentificationKnowledgeExactReadV1,
  IdentificationKnowledgeReleaseReaderV1,
} from "@riskflow/core/identification-knowledge";
import {
  EmbeddingRequestV1Schema,
  type EmbeddingResultV1,
  type ModelGatewayPortV1,
} from "@riskflow/core/model";
import type {
  ConsumerResultV1,
  IdempotentConsumerV1,
  TransactionContextV1,
} from "@riskflow/core/persistence";
import {
  HybridRetrievalPolicyV1Schema,
  authorizationScopeDigest,
  hybridRetrievalFailure,
  normalizeRetrievalMembers,
  normalizeRetrievalMembersV2,
  projectionCompatibilityRefFor,
  reconcileDualIndexManifest,
  retrievalCollectionNameFor,
  retrievalGenerationRefFor,
  retrievalGenerationRefForV2,
  retrievalMemberText,
  retrievalSharedCollectionNameFor,
  type HybridRetrievalFailureV1,
  type HybridRetrievalPolicyV1,
  type PublishedMaterialRetrievalSourceReaderV2,
  type RetrievalActivationV2,
  type RetrievalCorpusSourceV2,
  type RetrievalGenerationRefV1,
  type RetrievalGenerationIdentityInputsV2,
  type RetrievalGenerationV2,
  type RetrievalGenerationStoreV1,
  type RetrievalGenerationTransitionV1,
  type RetrievalGenerationV1,
  type RetrievalIndexManifestV1,
  type RetrievalIndexManifestV2,
  type RetrievalMemberSourceV1,
  type RetrievalProjectionPortV1,
  type RetrievalSharedGenerationStoreV2,
  type RetrievalSharedProjectionPortV2,
  type RetrievalReconciliationV1,
  type RetrievalSourceKindV1,
} from "@riskflow/core/retrieval";
import { canonicalJson } from "@riskflow/core/persistence";

/** 资料库动作：读资料正文与原件、系统级资料维护。 */
const isMaterialAction = (action: ActionV1): boolean =>
  (MATERIAL_ACTION_V1_VALUES as readonly ActionV1[]).includes(action);

/**
 * C20 版本化 Outbox 投影 handler（design D1/D5）：只消费
 * `knowledge.identification-basis-published.v1`，在旁路 collection 中幂等构建双索引代际，
 * ready/对账/质量门禁全部通过后才在 C03 消费事务内做原子激活。
 */

export const HYBRID_RETRIEVAL_PROJECTION_EVENT_TYPE_V1 =
  "knowledge.identification-basis-published.v1" as const;

export const HYBRID_RETRIEVAL_CONSUMER_NAME_V1 = "versioned-hybrid-retrieval-projection.v1";

export const MATERIAL_RETRIEVAL_PROJECTION_EVENT_TYPE_V1 =
  "materials.material-index-requested.v1" as const;

export const MATERIAL_RETRIEVAL_CONSUMER_NAME_V1 = "materials-publication-retrieval-projection.v1";

/** 代际状态转换序号：building/ready 为正常序列，failed 用独立高位避免与正常序列冲突。 */
const PROJECTION_TRANSITION_ORDINAL_V1 = { building: 1, ready: 2, failed: 9_000 } as const;

const MEMBER_RELEASE_SLOTS_V1 = [
  { index: 1, sourceKind: "risk-mechanism" },
  { index: 2, sourceKind: "standard-library" },
  { index: 3, sourceKind: "case-library" },
] as const satisfies readonly {
  readonly index: number;
  readonly sourceKind: RetrievalSourceKindV1;
}[];

/** 检索策略的版本化来源；生产由组合根注入甲方发布配置，handler 不写默认值。 */
export interface HybridRetrievalPolicyProviderV1 {
  resolveExact(input: {
    readonly projectId: string;
    readonly evidenceBaseReleaseRef: RetrievalEvidenceBaseReleaseRefV1;
    readonly requiredAt: string;
    readonly authorization: AuthorizationContextV2;
  }): Promise<HybridRetrievalPolicyV1 | undefined>;
}

/** 固定数据集质量门禁；构建只有在门禁通过后才能 ready。 */
export interface HybridRetrievalBuildQualityGateV1 {
  datasetVersion?(projectId: string): "1" | "2" | undefined;
  evaluate(
    input: {
      readonly projectId: string;
      readonly generationRef: RetrievalGenerationRefV1;
      readonly manifest: RetrievalIndexManifestV1 | RetrievalIndexManifestV2;
      readonly reconciliation: RetrievalReconciliationV1;
      readonly policy: HybridRetrievalPolicyV1;
    },
    context?: TransactionContextV1,
  ): Promise<{ readonly passed: boolean; readonly detailCode: string }>;
}

type PublishedMaterialIndexEventV1 = Extract<
  DomainEventV1,
  { eventType: typeof MATERIAL_RETRIEVAL_PROJECTION_EVENT_TYPE_V1 }
>;

/** 完整宿主为公共资料索引提供真实 material read context，不伪造工程身份。 */
export type PublishedMaterialRetrievalAuthorizationSourceV2 = (input: {
  readonly eventId: string;
  readonly publicationRef: KnowledgeReleaseRefV1;
  readonly requiredAt: string;
  readonly authorizationContextRef: AuthorizationContextV2["authorizationContextRef"];
}) => Promise<AuthorizationContextV2>;

export interface PublishedMaterialRetrievalPolicySourceV2 {
  resolveMaterialPolicy(input: {
    readonly publicationRef: KnowledgeReleaseRefV1;
    readonly requiredAt: string;
    readonly authorization: AuthorizationContextV2;
  }): Promise<HybridRetrievalPolicyV1 | undefined>;
}

export interface HybridRetrievalProjectionSharedOptionsV2 {
  readonly budgetPolicyRef?: VersionReference;
  readonly generationStore: RetrievalSharedGenerationStoreV2;
  readonly projection: RetrievalSharedProjectionPortV2;
  readonly materials: PublishedMaterialRetrievalSourceReaderV2;
  readonly artifactStore: ArtifactStoreV1;
  readonly authorize: PublishedMaterialRetrievalAuthorizationSourceV2;
  readonly resolveMaterialPolicy: PublishedMaterialRetrievalPolicySourceV2["resolveMaterialPolicy"];
}

/** 组合根的 C06 受信来源：为投影构建签发工程级调用上下文。 */
export type HybridRetrievalProjectionAuthorizationSourceV1 = (input: {
  readonly projectId: string;
  readonly eventId: string;
  readonly requiredAt: string;
}) => Promise<AuthorizationContextV2>;

export interface VersionedHybridRetrievalProjectionHandlerOptionsV1 {
  readonly idempotentConsumer: IdempotentConsumerV1;
  readonly sourceFacts: IdentificationKnowledgeReleaseReaderV1;
  readonly modelGateway: Pick<ModelGatewayPortV1, "embed">;
  readonly generationStore: RetrievalGenerationStoreV1;
  readonly projection: RetrievalProjectionPortV1;
  readonly policyProvider: HybridRetrievalPolicyProviderV1;
  readonly qualityGate: HybridRetrievalBuildQualityGateV1;
  readonly authorize: HybridRetrievalProjectionAuthorizationSourceV1;
  /** 完整宿主启用后，新知识事件走共享 V2；V1 重建/重放仍使用原端口。 */
  readonly shared?: HybridRetrievalProjectionSharedOptionsV2;
  readonly budgetPolicyRef: VersionReference;
  readonly now?: () => Date;
  readonly failureSink?: {
    record(failure: HybridRetrievalFailureV1): Promise<void>;
  };
}

export type HybridRetrievalProjectionOutcomeV1 =
  | { readonly kind: "ignored"; readonly reason: string }
  | { readonly kind: "projected"; readonly consumer: ConsumerResultV1 }
  | { readonly kind: "rejected"; readonly failure: HybridRetrievalFailureV1 };

type ProjectionEvent = Extract<
  DomainEventV1,
  { eventType: typeof HYBRID_RETRIEVAL_PROJECTION_EVENT_TYPE_V1 }
>;

const sameReference = (left: VersionReference, right: VersionReference): boolean =>
  left.entityId === right.entityId && left.versionId === right.versionId;

const errorCode = (error: unknown): string | undefined =>
  typeof error === "object" && error !== null && "code" in error && typeof error.code === "string"
    ? error.code
    : undefined;

const memberSourcesFromReads = (
  reads: readonly {
    readonly sourceKind: RetrievalSourceKindV1;
    readonly read: IdentificationKnowledgeExactReadV1;
  }[],
): readonly RetrievalMemberSourceV1[] =>
  reads.map(({ sourceKind, read }) => {
    const sourceReleaseRef = read.releaseBinding.releaseRef;
    if (read.package.definitionType === "risk-mechanism") {
      return {
        sourceKind,
        sourceReleaseRef,
        entries: read.package.mechanisms.map((mechanism) => ({
          entryId: mechanism.mechanismId,
          entry: mechanism as unknown as Readonly<Record<string, unknown>>,
        })),
      };
    }
    if (
      read.package.definitionType === "standard-library" ||
      read.package.definitionType === "case-library"
    ) {
      return {
        sourceKind,
        sourceReleaseRef,
        entries: read.package.entries.map((entry) => ({
          entryId: entry.entryId,
          entry: entry as unknown as Readonly<Record<string, unknown>>,
        })),
      };
    }
    return { sourceKind, sourceReleaseRef, entries: [] };
  });

/** 可重试失败的内部信号：C03 消费失败记账后按至少一次投递重投。 */
export class ProjectionRetryError extends Error {
  readonly code: string;
  readonly detailCode: string;

  constructor(code: string, detailCode: string) {
    super(`hybrid retrieval projection retryable failure: ${code}/${detailCode}`);
    this.name = "ProjectionRetryError";
    this.code = code;
    this.detailCode = detailCode;
  }
}

export class VersionedHybridRetrievalProjectionHandler {
  readonly #options: VersionedHybridRetrievalProjectionHandlerOptionsV1;
  readonly #now: () => Date;

  constructor(options: VersionedHybridRetrievalProjectionHandlerOptionsV1) {
    this.#options = options;
    this.#now = options.now ?? (() => new Date());
  }

  #usesSharedKnowledge(projectId: string) {
    return (
      this.#options.shared !== undefined &&
      this.#options.qualityGate.datasetVersion?.(projectId) !== "1"
    );
  }

  async handle(event: DomainEventV1): Promise<HybridRetrievalProjectionOutcomeV1> {
    const parsed = DomainEventV1Schema.safeParse(event);
    if (!parsed.success) {
      return {
        kind: "rejected",
        failure: this.#failure(undefined, {
          stage: "event",
          code: "UNSUPPORTED_EVENT_VERSION",
          detailCode: "event-contract-invalid",
        }),
      };
    }
    if (parsed.data.eventType === MATERIAL_RETRIEVAL_PROJECTION_EVENT_TYPE_V1) {
      const target = parsed.data as PublishedMaterialIndexEventV1;
      if (target.eventVersion !== 1) {
        return {
          kind: "rejected",
          failure: this.#failure(
            { projectId: target.projectId, eventId: target.eventId },
            {
              stage: "event",
              code: "UNSUPPORTED_EVENT_VERSION",
              detailCode: `event-version-${String(target.eventVersion)}`,
            },
          ),
        };
      }
      if (this.#options.shared === undefined) {
        return {
          kind: "rejected",
          failure: this.#failure(
            { projectId: target.projectId, eventId: target.eventId },
            {
              stage: "event",
              code: "POLICY_NOT_FOUND",
              detailCode: "shared-retrieval-not-configured",
            },
          ),
        };
      }
      return this.#consume({
        consumerName: MATERIAL_RETRIEVAL_CONSUMER_NAME_V1,
        event: target,
        resultRef: target.payload.publicationRef,
        project: (context) => this.#projectPublishedMaterial(target, context),
        recordPermanent: (failure, context) => this.#recordSharedFailure(target, failure, context),
      });
    }
    if (parsed.data.eventType !== HYBRID_RETRIEVAL_PROJECTION_EVENT_TYPE_V1) {
      return { kind: "ignored", reason: `event-type-${parsed.data.eventType}` };
    }
    const target = parsed.data as ProjectionEvent;
    if (target.eventVersion !== 1) {
      return {
        kind: "rejected",
        failure: this.#failure(
          { projectId: target.projectId, eventId: target.eventId },
          {
            stage: "event",
            code: "UNSUPPORTED_EVENT_VERSION",
            detailCode: `event-version-${String(target.eventVersion)}`,
          },
        ),
      };
    }

    const shared = this.#usesSharedKnowledge(target.projectId);
    return this.#consume({
      consumerName: HYBRID_RETRIEVAL_CONSUMER_NAME_V1,
      event: target,
      resultRef: target.payload.retrievalEvidenceBaseReleaseRef,
      project: (context) =>
        !shared ? this.#project(target, context) : this.#projectKnowledgeV2(target, context),
      recordPermanent: (failure, context) =>
        !shared
          ? this.#recordPermanentFailure(target, failure, context)
          : this.#recordSharedFailure(target, failure, context),
    });
  }

  async #consume(input: {
    readonly consumerName: string;
    readonly event: DomainEventV1;
    readonly resultRef: ContractReferenceV1;
    readonly project: (
      context: TransactionContextV1,
    ) => Promise<HybridRetrievalProjectionOutcomeV1>;
    readonly recordPermanent: (
      failure: HybridRetrievalFailureV1,
      context: TransactionContextV1,
    ) => Promise<void>;
  }): Promise<HybridRetrievalProjectionOutcomeV1> {
    let outcome: HybridRetrievalProjectionOutcomeV1 | undefined;
    let consumer: ConsumerResultV1 | undefined;
    try {
      consumer = await this.#options.idempotentConsumer.consume(
        input.consumerName,
        input.event,
        async (context) => {
          const result = await input.project(context);
          outcome = result;
          if (result.kind === "rejected" && result.failure.retryable) {
            // 可重试失败必须在消费事务内抛出：C03 保持 pending 回执并安排至少一次重投。
            throw new ProjectionRetryError(result.failure.code, result.failure.detailCode);
          }
          if (result.kind === "rejected") {
            await input.recordPermanent(result.failure, context);
          }
          return { resultRef: input.resultRef };
        },
      );
    } catch (error) {
      // 永久失败的 transition/回执若未提交，不能伪装成已记录的拒绝。
      if (outcome?.kind !== "rejected" || !outcome.failure.retryable) throw error;
    }
    const settled = outcome;
    if (settled === undefined) {
      // 已完成的消费者回执不会再次执行 handler：直接复用既有结果，不重复投影。
      if (consumer !== undefined) return { kind: "projected", consumer };
      throw new ProjectionRetryError("GENERATION_NOT_READY", "projection-outcome-missing");
    }
    if (settled.kind === "rejected") {
      await this.#options.failureSink?.record(settled.failure);
      return settled;
    }
    if (consumer === undefined)
      throw new ProjectionRetryError("GENERATION_NOT_READY", "missing-consumer-result");
    return { kind: "projected", consumer };
  }

  async rebuildGeneration(input: {
    readonly event: DomainEventV1;
    readonly generationRef: RetrievalGenerationRefV1;
    readonly authorization: AuthorizationContextV2;
    readonly operationId: string;
  }): Promise<
    | {
        readonly kind: "rebuilt";
        readonly generationRef: RetrievalGenerationRefV1;
        readonly memberCount: number;
      }
    | { readonly kind: "rejected"; readonly failure: HybridRetrievalFailureV1 }
  > {
    const event = DomainEventV1Schema.parse(input.event);
    const generation = await this.#options.generationStore.readGeneration(input.generationRef);
    const status = await this.#options.generationStore.readGenerationStatus(input.generationRef);
    if (
      event.eventType !== HYBRID_RETRIEVAL_PROJECTION_EVENT_TYPE_V1 ||
      generation === undefined ||
      status !== "active" ||
      generation.identity.projectId !== event.projectId ||
      generation.identity.sourceEventId !== event.eventId ||
      input.authorization.projectId !== event.projectId ||
      !input.authorization.grantedActions.includes("start-identification")
    ) {
      return {
        kind: "rejected",
        failure: this.#failure(
          { projectId: event.projectId, eventId: event.eventId },
          {
            stage: "reconciliation",
            code: "SOURCE_FACT_DRIFT",
            detailCode: "restore-generation-binding",
          },
        ),
      };
    }
    const outcome = await this.#project(event, undefined, { ...input, generation });
    if (outcome.kind === "rejected") return outcome;
    if (outcome.kind !== "projected") throw new TypeError("restore projection outcome missing");
    return {
      kind: "rebuilt",
      generationRef: generation.generationRef,
      memberCount: generation.expectedMemberCount,
    };
  }

  /** 调用方在显式运维命令事务中核验原事件与当前授权，不重置事件投递台账。 */
  async reprojectGeneration(input: {
    readonly event: DomainEventV1;
    readonly policyRef: VersionReference;
    readonly authorization: AuthorizationContextV2;
    readonly operationId: string;
    readonly context: TransactionContextV1;
  }): Promise<HybridRetrievalProjectionOutcomeV1> {
    const event = DomainEventV1Schema.parse(input.event);
    if (
      event.eventType === MATERIAL_RETRIEVAL_PROJECTION_EVENT_TYPE_V1 &&
      this.#options.shared !== undefined &&
      event.projectId === input.authorization.projectId &&
      input.authorization.grantedActions.includes("manage-system")
    )
      return this.#projectPublishedMaterial(event, input.context, input);
    if (
      event.eventType !== HYBRID_RETRIEVAL_PROJECTION_EVENT_TYPE_V1 ||
      event.projectId !== input.authorization.projectId ||
      !input.authorization.grantedActions.includes("start-identification")
    ) {
      return {
        kind: "rejected",
        failure: this.#failure(undefined, {
          stage: "authorization",
          code: "AUTHORIZATION_DENIED",
          detailCode: "reprojection-authorization-mismatch",
        }),
      };
    }
    return !this.#usesSharedKnowledge(event.projectId)
      ? this.#project(event, input.context, undefined, input)
      : this.#projectKnowledgeV2(event, input.context, input);
  }

  #failure(
    context: { readonly projectId?: string; readonly eventId?: string } | undefined,
    input: {
      readonly stage: HybridRetrievalFailureV1["stage"];
      readonly code: HybridRetrievalFailureV1["code"];
      readonly detailCode: string;
      readonly retryable?: boolean;
      readonly generationRef?: RetrievalGenerationRefV1;
    },
  ): HybridRetrievalFailureV1 {
    return hybridRetrievalFailure({
      stage: input.stage,
      code: input.code,
      detailCode: input.detailCode,
      retryable: input.retryable ?? false,
      ...(context?.projectId === undefined ? {} : { projectId: context.projectId }),
      ...(context?.eventId === undefined ? {} : { eventId: context.eventId }),
      ...(input.generationRef === undefined ? {} : { generationRef: input.generationRef }),
      occurredAt: this.#now().toISOString(),
    });
  }

  /** 永久失败与消费者回执在同一事务内收口。 */
  async #recordPermanentFailure(
    event: ProjectionEvent,
    failure: HybridRetrievalFailureV1,
    context: TransactionContextV1,
  ): Promise<void> {
    const generationRef = failure.generationRef;
    if (
      generationRef === undefined ||
      (await this.#options.generationStore.readGeneration(generationRef, context)) === undefined
    ) {
      await this.#options.generationStore.recordProjectionFailure({
        projectId: event.projectId,
        eventId: event.eventId,
        targetRef: event.payload.retrievalEvidenceBaseReleaseRef,
        failure,
        actorRef: "hybrid-retrieval-projection",
        authorizationContextRef: event.authorizationContextRef,
        context,
      });
      return;
    }
    await this.#options.generationStore.appendTransition({
      transition: {
        schemaVersion: "1",
        transitionRef: {
          kind: "retrieval-generation-transition",
          reference: {
            entityId: `${generationRef.reference.entityId}:${PROJECTION_TRANSITION_ORDINAL_V1.failed}`,
            versionId: `${failure.code}:${failure.detailCode}`,
          },
        },
        generationRef,
        ordinal: PROJECTION_TRANSITION_ORDINAL_V1.failed,
        status: "failed",
        occurredAt: failure.occurredAt,
        failureCode: failure.code,
        noteCode: failure.detailCode,
      } satisfies RetrievalGenerationTransitionV1,
      actorRef: "hybrid-retrieval-projection",
      authorizationContextRef: {
        kind: "authorization-context",
        reference: { entityId: "hybrid-retrieval-projection", versionId: failure.detailCode },
      },
      contextRefs: [],
      context,
    });
  }

  async #resolveKnowledgeSources(
    event: ProjectionEvent,
    input?: {
      readonly authorization?: AuthorizationContextV2;
      readonly policyRef?: VersionReference;
    },
  ): Promise<
    | {
        readonly kind: "succeeded";
        readonly authorization: AuthorizationContextV2;
        readonly policy: HybridRetrievalPolicyV1;
        readonly memberSlots: readonly {
          readonly sourceKind: RetrievalSourceKindV1;
          readonly releaseRef: KnowledgeReleaseRefV1;
        }[];
        readonly compositeRef: KnowledgeReleaseRefV1;
        readonly reads: readonly {
          readonly sourceKind: RetrievalSourceKindV1;
          readonly read: IdentificationKnowledgeExactReadV1;
        }[];
      }
    | { readonly kind: "rejected"; readonly failure: HybridRetrievalFailureV1 }
  > {
    const { projectId, eventId, occurredAt: requiredAt } = event;
    const memberSlots = MEMBER_RELEASE_SLOTS_V1.map((slot) => ({
      sourceKind: slot.sourceKind,
      releaseRef: event.payload.publishedReleases[slot.index]!.releaseRef,
    }));
    const compositeRef = event.payload.publishedReleases[4]!.releaseRef;
    if (
      !sameReference(
        compositeRef.reference,
        event.payload.retrievalEvidenceBaseReleaseRef.reference,
      )
    ) {
      return {
        kind: "rejected",
        failure: this.#failure(
          { projectId, eventId },
          {
            stage: "event",
            code: "SOURCE_FACT_DRIFT",
            detailCode: "composite-release-mismatch",
          },
        ),
      };
    }

    const authorization =
      input?.authorization ?? (await this.#options.authorize({ projectId, eventId, requiredAt }));
    if (!authorization.grantedActions.includes("start-identification")) {
      return {
        kind: "rejected",
        failure: this.#failure(
          { projectId, eventId },
          {
            stage: "authorization",
            code: "AUTHORIZATION_DENIED",
            detailCode: "projection-authorization-missing-capability",
          },
        ),
      };
    }

    const resolvedPolicy = await this.#options.policyProvider.resolveExact({
      projectId,
      evidenceBaseReleaseRef: event.payload.retrievalEvidenceBaseReleaseRef,
      requiredAt,
      authorization,
    });
    if (resolvedPolicy === undefined) {
      return {
        kind: "rejected",
        failure: this.#failure(
          { projectId, eventId },
          {
            stage: "source-read",
            code: "POLICY_NOT_FOUND",
            detailCode: "retrieval-policy-not-published",
          },
        ),
      };
    }
    const policy = HybridRetrievalPolicyV1Schema.parse(resolvedPolicy);
    if (input?.policyRef !== undefined && !sameReference(policy.policyRef, input.policyRef)) {
      return {
        kind: "rejected",
        failure: this.#failure(
          { projectId, eventId },
          {
            stage: "source-read",
            code: "POLICY_INCOMPATIBLE",
            detailCode: "reprojection-policy-mismatch",
          },
        ),
      };
    }

    const reads: {
      sourceKind: RetrievalSourceKindV1;
      read: IdentificationKnowledgeExactReadV1;
    }[] = [];
    for (const slot of memberSlots) {
      const outcome = await this.#options.sourceFacts.readExact({
        projectId,
        releaseRef: slot.releaseRef,
        actorId: authorization.actorId,
        requestedAt: requiredAt,
        invocationId: `hybrid-retrieval-projection-${eventId}`,
        authorization,
      });
      if (outcome.kind === "failed") {
        return {
          kind: "rejected",
          failure: this.#failure(
            { projectId, eventId },
            {
              stage: "source-read",
              code:
                outcome.error.code === "AUTHORIZATION_DENIED"
                  ? "AUTHORIZATION_DENIED"
                  : "SOURCE_FACT_DRIFT",
              detailCode: `member-read-${outcome.error.code}`,
            },
          ),
        };
      }
      if (outcome.read.releaseBinding.definitionType !== slot.sourceKind) {
        return {
          kind: "rejected",
          failure: this.#failure(
            { projectId, eventId },
            {
              stage: "source-read",
              code: "SOURCE_FACT_DRIFT",
              detailCode: `member-definition-type-${slot.sourceKind}`,
            },
          ),
        };
      }
      reads.push({ sourceKind: slot.sourceKind, read: outcome.read });
    }

    const compositeRead = await this.#options.sourceFacts.readExact({
      projectId,
      releaseRef: compositeRef,
      actorId: authorization.actorId,
      requestedAt: requiredAt,
      invocationId: `hybrid-retrieval-projection-composite-${eventId}`,
      authorization,
    });
    if (compositeRead.kind === "failed") {
      return {
        kind: "rejected",
        failure: this.#failure(
          { projectId, eventId },
          {
            stage: "source-read",
            code: "SOURCE_FACT_DRIFT",
            detailCode: `composite-read-${compositeRead.error.code}`,
          },
        ),
      };
    }
    const compositeMembers = compositeRead.read.releaseBinding.compositeMemberReleaseRefs ?? [];
    if (
      compositeRead.read.package.definitionType !== "retrieval-evidence-base" ||
      compositeMembers.length !== memberSlots.length ||
      memberSlots.some(
        (slot, index) =>
          !sameReference(compositeMembers[index]!.reference, slot.releaseRef.reference),
      )
    ) {
      return {
        kind: "rejected",
        failure: this.#failure(
          { projectId, eventId },
          {
            stage: "reconciliation",
            code: "SOURCE_FACT_DRIFT",
            detailCode: "composite-member-reference-mismatch",
          },
        ),
      };
    }
    return { kind: "succeeded", authorization, policy, memberSlots, compositeRef, reads };
  }

  async #embedProjectionMembers(input: {
    readonly projectId: string;
    readonly eventId: string;
    readonly runKey: string;
    readonly generationRef: RetrievalGenerationRefV1;
    readonly authorization: AuthorizationContextV2;
    readonly requiredAction: ActionV1;
    readonly policy: HybridRetrievalPolicyV1;
    readonly materialAccessDecisions?: readonly MaterialAccessDecisionV1[];
    readonly points: readonly { readonly pointId: string; readonly text: string }[];
  }): Promise<
    | {
        readonly kind: "succeeded";
        readonly denseVectors: readonly {
          readonly pointId: string;
          readonly vector: readonly number[];
        }[];
      }
    | { readonly kind: "rejected"; readonly failure: HybridRetrievalFailureV1 }
  > {
    const reject = (
      detailCode: string,
      code: HybridRetrievalFailureV1["code"],
      retryable = false,
    ) => ({
      kind: "rejected" as const,
      failure: this.#failure(
        { projectId: input.projectId, eventId: input.eventId },
        {
          stage: "embedding",
          code,
          detailCode,
          retryable,
          generationRef: input.generationRef,
        },
      ),
    });
    const denseVectors: { pointId: string; vector: readonly number[] }[] = [];
    for (let offset = 0; offset < input.points.length; offset += input.policy.memberBatchLimit) {
      const batch = input.points.slice(offset, offset + input.policy.memberBatchLimit);
      const issuedAt = this.#now();
      let embedding: EmbeddingResultV1;
      try {
        embedding = await this.#options.modelGateway.embed(
          EmbeddingRequestV1Schema.parse({
            schemaVersion: "1",
            invocationId: `hybrid-retrieval-projection-embed-${input.runKey}-${offset}`,
            idempotencyKey: `hybrid-retrieval-projection-embed:${input.runKey}:${offset}`,
            issuedAt: issuedAt.toISOString(),
            projectId: input.projectId,
            actorId: input.authorization.actorId,
            authorization: input.authorization,
            requiredAction: input.requiredAction,
            modelDeploymentRef: input.policy.modelDeploymentRef,
            budgetPolicyRef: isMaterialAction(input.requiredAction)
              ? (this.#options.shared?.budgetPolicyRef ?? this.#options.budgetPolicyRef)
              : this.#options.budgetPolicyRef,
            deadlineAt: new Date(
              issuedAt.getTime() + input.policy.embeddingTimeoutMs,
            ).toISOString(),
            parentArtifactRefs: [],
            evidenceReferences: [],
            ...(input.materialAccessDecisions?.length
              ? { materialAccessDecisions: [...input.materialAccessDecisions] }
              : {}),
            texts: batch.map((point) => point.text),
            maxInputBytes: input.policy.memberByteLimit,
            maxBatchItems: input.policy.memberBatchLimit,
          }),
          AbortSignal.timeout(input.policy.embeddingTimeoutMs),
        );
      } catch {
        return reject("member-embedding-call-failed", "EMBEDDING_FAILED", true);
      }
      if (
        embedding.modelDeploymentRef.entityId !== input.policy.modelDeploymentRef.entityId ||
        embedding.modelDeploymentRef.versionId !== input.policy.modelDeploymentRef.versionId
      )
        return reject("embedding-deployment-mismatch", "POLICY_INCOMPATIBLE");
      if (
        embedding.dimensions !== input.policy.dense.dimensions ||
        embedding.vectors.length !== batch.length
      )
        return reject("member-embedding-dimensions", "EMBEDDING_DIMENSION_MISMATCH");
      batch.forEach((point, index) => {
        denseVectors.push({ pointId: point.pointId, vector: embedding.vectors[index]! });
      });
    }
    return { kind: "succeeded", denseVectors };
  }

  async #projectManifest(input: {
    readonly projectId: string;
    readonly eventId: string;
    readonly generationRef: RetrievalGenerationRefV1;
    readonly collectionName: string;
    readonly policy: HybridRetrievalPolicyV1;
    readonly manifest: RetrievalIndexManifestV1 | RetrievalIndexManifestV2;
    readonly points: readonly { readonly pointId: string; readonly text: string }[];
    readonly denseVectors: readonly {
      readonly pointId: string;
      readonly vector: readonly number[];
    }[];
    readonly context?: TransactionContextV1;
  }): Promise<
    | { readonly kind: "succeeded" }
    | { readonly kind: "rejected"; readonly failure: HybridRetrievalFailureV1 }
  > {
    const reject = (
      stage: HybridRetrievalFailureV1["stage"],
      detailCode: string,
      retryable = false,
    ) => ({
      kind: "rejected" as const,
      failure: this.#failure(
        { projectId: input.projectId, eventId: input.eventId },
        {
          stage,
          code: "QDRANT_UNAVAILABLE",
          detailCode,
          retryable,
          generationRef: input.generationRef,
        },
      ),
    });
    let observed;
    if (input.manifest.schemaVersion === "2") {
      if (this.#options.shared === undefined) {
        return {
          kind: "rejected",
          failure: this.#failure(
            { projectId: input.projectId, eventId: input.eventId },
            {
              stage: "projection",
              code: "POLICY_NOT_FOUND",
              detailCode: "shared-retrieval-not-configured",
              generationRef: input.generationRef,
            },
          ),
        };
      }
      try {
        await this.#options.shared.projection.ensureCollection({
          collectionName: input.collectionName,
          policy: input.policy,
        });
      } catch {
        return reject("projection", "projection-write-failed", true);
      }
      try {
        await this.#options.shared.projection.upsertMembers({
          collectionName: input.collectionName,
          policy: input.policy,
          manifest: input.manifest,
          texts: input.points.map((point) => ({ pointId: point.pointId, text: point.text })),
          denseVectors: input.denseVectors,
        });
      } catch {
        return reject("projection", "projection-write-failed", true);
      }
      try {
        observed = await this.#options.shared.projection.inspectSharedGeneration({
          collectionName: input.collectionName,
          generationRef: input.generationRef,
          pageSize: Math.min(input.policy.memberLimit, 256),
          maxPoints: input.policy.memberLimit,
        });
      } catch {
        return reject("reconciliation", "projection-inspect-failed", true);
      }
    } else {
      try {
        await this.#options.projection.ensureCollection({
          collectionName: input.collectionName,
          policy: input.policy,
        });
      } catch {
        return reject("projection", "projection-write-failed", true);
      }
      try {
        await this.#options.projection.upsertMembers({
          collectionName: input.collectionName,
          policy: input.policy,
          manifest: input.manifest,
          texts: input.points.map((point) => ({ pointId: point.pointId, text: point.text })),
          denseVectors: input.denseVectors,
        });
      } catch {
        return reject("projection", "projection-write-failed", true);
      }
      try {
        observed = await this.#options.projection.inspectGeneration({
          collectionName: input.collectionName,
          generationRef: input.generationRef,
          pageSize: Math.min(input.policy.memberLimit, 256),
          maxPoints: input.policy.memberLimit,
        });
      } catch {
        return reject("reconciliation", "projection-inspect-failed", true);
      }
    }
    const reconciliation = reconcileDualIndexManifest({
      projectId: input.projectId,
      expected: input.manifest,
      observed,
    });
    if (!reconciliation.consistent) {
      return {
        kind: "rejected",
        failure: this.#failure(
          { projectId: input.projectId, eventId: input.eventId },
          {
            stage: "reconciliation",
            code: "DUAL_INDEX_MISMATCH",
            detailCode: reconciliation.differences[0]?.code ?? "manifest-mismatch",
            generationRef: input.generationRef,
          },
        ),
      };
    }
    const gate = await this.#options.qualityGate.evaluate(
      {
        projectId: input.projectId,
        generationRef: input.generationRef,
        manifest: input.manifest,
        reconciliation,
        policy: input.policy,
      },
      input.context,
    );
    if (!gate.passed) {
      return {
        kind: "rejected",
        failure: this.#failure(
          { projectId: input.projectId, eventId: input.eventId },
          {
            stage: "quality",
            code: "QUALITY_GATE_FAILED",
            detailCode: gate.detailCode,
            generationRef: input.generationRef,
          },
        ),
      };
    }
    return { kind: "succeeded" };
  }

  async #project(
    event: ProjectionEvent,
    context?: TransactionContextV1,
    restore?: {
      readonly generation: RetrievalGenerationV1;
      readonly authorization: AuthorizationContextV2;
      readonly operationId: string;
    },
    reproject?: {
      readonly policyRef: VersionReference;
      readonly authorization: AuthorizationContextV2;
      readonly operationId: string;
    },
  ): Promise<HybridRetrievalProjectionOutcomeV1> {
    const { generationStore, projection } = this.#options;
    const projectId = event.projectId;
    const eventId = event.eventId;
    const reject = (input: {
      readonly stage: HybridRetrievalFailureV1["stage"];
      readonly code: HybridRetrievalFailureV1["code"];
      readonly detailCode: string;
      readonly retryable?: boolean;
      readonly generationRef?: RetrievalGenerationRefV1;
    }): HybridRetrievalProjectionOutcomeV1 => ({
      kind: "rejected",
      failure: this.#failure({ projectId, eventId }, input),
    });

    let serviceVersion: string;
    try {
      serviceVersion = (await projection.serviceVersion()).version;
    } catch {
      return reject({
        stage: "projection",
        code: "QDRANT_UNAVAILABLE",
        detailCode: "service-version-unavailable",
        retryable: true,
      });
    }

    const suppliedAuthorization = reproject?.authorization ?? restore?.authorization;
    const resolved = await this.#resolveKnowledgeSources(event, {
      ...(suppliedAuthorization === undefined ? {} : { authorization: suppliedAuthorization }),
      ...(reproject?.policyRef === undefined ? {} : { policyRef: reproject.policyRef }),
    });
    if (resolved.kind === "rejected") return { kind: "rejected", failure: resolved.failure };
    const { authorization, policy, memberSlots, reads } = resolved;
    const scopeDigest = authorizationScopeDigest(authorization);

    const compatibilityRef = projectionCompatibilityRefFor({ serviceVersion, policy });
    const generationRef = retrievalGenerationRefFor({
      projectId,
      sourceEventId: eventId,
      evidenceBaseReleaseRef: event.payload.retrievalEvidenceBaseReleaseRef,
      memberReleaseRefs: {
        riskMechanismRef: memberSlots[0]!.releaseRef,
        standardLibraryRef: memberSlots[1]!.releaseRef,
        caseLibraryRef: memberSlots[2]!.releaseRef,
      },
      policyRef: policy.policyRef,
      modelDeploymentRef: policy.modelDeploymentRef,
      projectionCompatibilityRef: compatibilityRef,
    });
    const collectionName = retrievalCollectionNameFor(generationRef);
    const baselineActivation = await generationStore.readCurrentActivation({
      projectId,
      evidenceBaseReleaseRef: event.payload.retrievalEvidenceBaseReleaseRef,
      lock: false,
      ...(context === undefined ? {} : { context }),
    });

    const normalized = normalizeRetrievalMembers({
      projectId,
      generationRef,
      policy,
      authorizationScopeDigest: scopeDigest,
      sources: memberSourcesFromReads(reads),
    });
    if (normalized.kind === "failed") {
      return reject({
        stage: "reconciliation",
        code: normalized.code,
        detailCode: normalized.detailCode,
        generationRef,
      });
    }
    const { manifest, points } = normalized;

    if (
      reproject !== undefined &&
      baselineActivation !== undefined &&
      sameReference(baselineActivation.generationRef.reference, generationRef.reference) &&
      (await generationStore.readGenerationStatus(generationRef, context)) === "active"
    ) {
      const existing = await generationStore.readGeneration(generationRef, context);
      if (existing?.manifestSha256 === manifest.membersSha256) {
        return {
          kind: "projected",
          consumer: { resultRef: event.payload.retrievalEvidenceBaseReleaseRef, replayed: true },
        };
      }
      return reject({
        stage: "reconciliation",
        code: "SOURCE_FACT_DRIFT",
        detailCode: "reprojection-manifest-drift",
        generationRef,
      });
    }

    if (
      restore !== undefined &&
      (!isDeepStrictEqual(generationRef, restore.generation.generationRef) ||
        manifest.membersSha256 !== restore.generation.manifestSha256 ||
        manifest.members.length !== restore.generation.expectedMemberCount ||
        collectionName !== restore.generation.collectionName ||
        scopeDigest !== restore.generation.authorizationScopeDigest)
    ) {
      return reject({
        stage: "reconciliation",
        code: "SOURCE_FACT_DRIFT",
        detailCode: "restore-manifest-drift",
        generationRef,
      });
    }

    const embedded = await this.#embedProjectionMembers({
      projectId,
      eventId,
      runKey: reproject?.operationId ?? restore?.operationId ?? eventId,
      generationRef,
      authorization,
      requiredAction: "start-identification",
      policy,
      points,
    });
    if (embedded.kind === "rejected") return embedded;
    const { denseVectors } = embedded;

    const generation: RetrievalGenerationV1 = {
      schemaVersion: "1",
      generationRef,
      identity: {
        projectId,
        sourceEventId: eventId,
        evidenceBaseReleaseRef: event.payload.retrievalEvidenceBaseReleaseRef,
        memberReleaseRefs: {
          riskMechanismRef: memberSlots[0]!.releaseRef,
          standardLibraryRef: memberSlots[1]!.releaseRef,
          caseLibraryRef: memberSlots[2]!.releaseRef,
        },
        policyRef: policy.policyRef,
        modelDeploymentRef: policy.modelDeploymentRef,
        projectionCompatibilityRef: compatibilityRef,
      },
      collectionName,
      authorizationScopeDigest: scopeDigest,
      expectedMemberCount: manifest.members.length,
      manifestSha256: manifest.membersSha256,
      createdAt: this.#now().toISOString(),
      createdBy: authorization.actorId,
      authorizationContextRef: authorization.authorizationContextRef,
    };
    const ensured =
      restore === undefined
        ? await generationStore.ensureBuildingGeneration({
            generation,
            transitionRef: {
              kind: "retrieval-generation-transition",
              reference: {
                entityId: `${generationRef.reference.entityId}:${PROJECTION_TRANSITION_ORDINAL_V1.building}`,
                versionId: manifest.membersSha256,
              },
            },
            actorRef: authorization.actorId,
            authorizationContextRef: authorization.authorizationContextRef,
            occurredAt: generation.createdAt,
            ...(context === undefined ? {} : { context }),
          })
        : { generation: restore.generation, status: "active" };
    if (
      ensured.generation.manifestSha256 !== generation.manifestSha256 ||
      ensured.generation.collectionName !== generation.collectionName ||
      ensured.generation.identity.sourceEventId !== generation.identity.sourceEventId
    ) {
      return reject({
        stage: "reconciliation",
        code: "SOURCE_FACT_DRIFT",
        detailCode: "generation-identity-drift",
        generationRef,
      });
    }
    if (ensured.status === "failed") {
      return reject({
        stage: "reconciliation",
        code: "GENERATION_NOT_READY",
        detailCode: "generation-previously-failed",
        generationRef,
      });
    }

    const projected = await this.#projectManifest({
      projectId,
      eventId,
      generationRef,
      collectionName,
      policy,
      manifest,
      points,
      denseVectors,
      ...(context === undefined ? {} : { context }),
    });
    if (projected.kind === "rejected") return projected;

    if (restore !== undefined) {
      return {
        kind: "projected",
        consumer: { resultRef: event.payload.retrievalEvidenceBaseReleaseRef, replayed: false },
      };
    }

    await generationStore.appendTransition({
      transition: {
        schemaVersion: "1",
        transitionRef: {
          kind: "retrieval-generation-transition",
          reference: {
            entityId: `${generationRef.reference.entityId}:${PROJECTION_TRANSITION_ORDINAL_V1.ready}`,
            versionId: manifest.membersSha256,
          },
        },
        generationRef,
        ordinal: PROJECTION_TRANSITION_ORDINAL_V1.ready,
        status: "ready",
        occurredAt: this.#now().toISOString(),
        manifestSha256: manifest.membersSha256,
        noteCode: "projection-reconciled",
      } satisfies RetrievalGenerationTransitionV1,
      actorRef: authorization.actorId,
      authorizationContextRef: authorization.authorizationContextRef,
      contextRefs: [event.payload.retrievalEvidenceBaseReleaseRef],
      ...(context === undefined ? {} : { context }),
    });

    const currentActivation = await generationStore.readCurrentActivation({
      projectId,
      evidenceBaseReleaseRef: event.payload.retrievalEvidenceBaseReleaseRef,
      ...(context === undefined ? {} : { context }),
    });
    if (
      currentActivation?.activationOrdinal !== baselineActivation?.activationOrdinal ||
      currentActivation?.generationRef.reference.versionId !==
        baselineActivation?.generationRef.reference.versionId
    ) {
      return reject({
        stage: "activation",
        code: "ACTIVATION_CONFLICT",
        detailCode: "concurrent-activation",
        retryable: true,
        generationRef,
      });
    }
    const activation = await generationStore.activateGeneration({
      activation: {
        schemaVersion: "1",
        generationRef,
        projectId,
        evidenceBaseReleaseRef: event.payload.retrievalEvidenceBaseReleaseRef,
        policyRef: policy.policyRef,
        authorizationScopeDigest: scopeDigest,
        activationOrdinal: (currentActivation?.activationOrdinal ?? 0) + 1,
        ...(currentActivation === undefined
          ? {}
          : { previousGenerationRef: currentActivation.generationRef }),
        activatedAt: this.#now().toISOString(),
        actorRef: authorization.actorId,
        authorizationContextRef: authorization.authorizationContextRef,
      },
      contextRefs: [event.payload.retrievalEvidenceBaseReleaseRef],
      ...(context === undefined ? {} : { context }),
    });
    if (activation.kind === "activation-conflict") {
      return reject({
        stage: "activation",
        code: "ACTIVATION_CONFLICT",
        detailCode: "concurrent-activation",
        retryable: true,
        generationRef,
      });
    }
    return {
      kind: "projected",
      consumer: { resultRef: event.payload.retrievalEvidenceBaseReleaseRef, replayed: false },
    };
  }

  async #writeManifestArtifact(input: {
    readonly projectId: string;
    readonly eventId: string;
    readonly generationRef: RetrievalGenerationRefV1;
    readonly manifest: RetrievalIndexManifestV2;
    readonly authorization: AuthorizationContextV2;
    readonly requiredAction: ActionV1;
    readonly materialAccessDecisions: readonly MaterialAccessDecisionV1[];
    readonly parentArtifactRefs: readonly ArtifactRefV1[];
  }): Promise<
    | { readonly kind: "succeeded"; readonly artifactRef: ContentArtifactRefV1 }
    | { readonly kind: "rejected"; readonly failure: HybridRetrievalFailureV1 }
  > {
    const shared = this.#options.shared;
    if (shared === undefined) throw new TypeError("shared retrieval is not configured");
    const key = `retrieval-index-manifest:${input.generationRef.reference.versionId}`;
    const bytes = new TextEncoder().encode(canonicalJson(input.manifest));
    try {
      const result = await shared.artifactStore.put(
        {
          schemaVersion: "1",
          commandId: key,
          idempotencyKey: key,
          projectId: input.authorization.projectId,
          actorId: input.authorization.actorId,
          issuedAt: this.#now().toISOString(),
          authorization: input.authorization,
          requiredAction: input.requiredAction,
          artifactId: key,
          artifactKind: "content",
          purposeCode: "retrieval-index-manifest",
          mediaType: "application/json",
          parentArtifactRefs: [...input.parentArtifactRefs],
          evidenceReferences: [],
          additionalSpatialScopeRefs: [],
          additionalSourceAccessGrantRefs: [],
          ...(input.materialAccessDecisions.length === 0
            ? {}
            : { materialAccessDecisions: [...input.materialAccessDecisions] }),
        },
        (async function* () {
          yield bytes;
        })(),
      );
      if (result.artifactRef.kind !== "content-artifact")
        throw new TypeError("manifest artifact kind mismatch");
      return {
        kind: "succeeded",
        artifactRef: ContentArtifactRefV1Schema.parse(result.artifactRef),
      };
    } catch {
      return {
        kind: "rejected",
        failure: this.#failure(
          { projectId: input.projectId, eventId: input.eventId },
          {
            stage: "result-persistence",
            code: "RESULT_PERSISTENCE_FAILED",
            detailCode: "manifest-artifact-write-failed",
            retryable: true,
            generationRef: input.generationRef,
          },
        ),
      };
    }
  }

  async #activateShared(input: {
    readonly projectId: string;
    readonly eventId: string;
    readonly generationRef: RetrievalGenerationRefV1;
    readonly source: RetrievalCorpusSourceV2;
    readonly collectionName: string;
    readonly policy: HybridRetrievalPolicyV1;
    readonly authorizationScopeDigest: string;
    readonly authorization: AuthorizationContextV2;
    readonly baselineActivation: RetrievalActivationV2 | undefined;
    readonly contextRefs: readonly ContractReferenceV1[];
    readonly context?: TransactionContextV1;
  }): Promise<
    | { readonly kind: "succeeded" }
    | { readonly kind: "rejected"; readonly failure: HybridRetrievalFailureV1 }
  > {
    const shared = this.#options.shared;
    if (shared === undefined) throw new TypeError("shared retrieval is not configured");
    const currentActivation = await shared.generationStore.readCurrentSharedActivation({
      source: input.source,
      profileKey: input.collectionName,
      ...(input.context === undefined ? {} : { context: input.context }),
    });
    if (
      currentActivation?.activationOrdinal !== input.baselineActivation?.activationOrdinal ||
      currentActivation?.generationRef.reference.versionId !==
        input.baselineActivation?.generationRef.reference.versionId
    ) {
      return {
        kind: "rejected",
        failure: this.#failure(
          { projectId: input.projectId, eventId: input.eventId },
          {
            stage: "activation",
            code: "ACTIVATION_CONFLICT",
            detailCode: "concurrent-activation",
            retryable: true,
            generationRef: input.generationRef,
          },
        ),
      };
    }
    const activation = await shared.generationStore.activateGeneration({
      activation: {
        schemaVersion: "2",
        generationRef: input.generationRef,
        source: input.source,
        profileKey: input.collectionName,
        policyRef: input.policy.policyRef,
        authorizationScopeDigest: input.authorizationScopeDigest,
        activationOrdinal: (currentActivation?.activationOrdinal ?? 0) + 1,
        ...(currentActivation === undefined
          ? {}
          : { previousGenerationRef: currentActivation.generationRef }),
        activatedAt: this.#now().toISOString(),
        actorRef: input.authorization.actorId,
        authorizationContextRef: input.authorization.authorizationContextRef,
      },
      contextRefs: [...input.contextRefs],
      ...(input.context === undefined ? {} : { context: input.context }),
    });
    if (activation.kind === "activation-conflict") {
      return {
        kind: "rejected",
        failure: this.#failure(
          { projectId: input.projectId, eventId: input.eventId },
          {
            stage: "activation",
            code: "ACTIVATION_CONFLICT",
            detailCode: "concurrent-activation",
            retryable: true,
            generationRef: input.generationRef,
          },
        ),
      };
    }
    return { kind: "succeeded" };
  }

  async #projectSharedV2(input: {
    readonly projectId: string;
    readonly eventId: string;
    readonly operationId?: string;
    readonly targetRef: ContractReferenceV1;
    readonly authorization: AuthorizationContextV2;
    readonly policy: HybridRetrievalPolicyV1;
    readonly identity: RetrievalGenerationIdentityInputsV2;
    readonly generationRef: RetrievalGenerationRefV1;
    readonly collectionName: string;
    readonly manifest: RetrievalIndexManifestV2;
    readonly points: readonly { readonly pointId: string; readonly text: string }[];
    readonly requiredAction: ActionV1;
    readonly parentArtifactRefs: readonly ArtifactRefV1[];
    readonly materialAccessDecisions: readonly MaterialAccessDecisionV1[];
    readonly context?: TransactionContextV1;
  }): Promise<HybridRetrievalProjectionOutcomeV1> {
    const shared = this.#options.shared;
    if (shared === undefined) throw new TypeError("shared retrieval is not configured");
    const reject = (inputValue: {
      readonly stage: HybridRetrievalFailureV1["stage"];
      readonly code: HybridRetrievalFailureV1["code"];
      readonly detailCode: string;
      readonly retryable?: boolean;
    }): HybridRetrievalProjectionOutcomeV1 => ({
      kind: "rejected",
      failure: this.#failure(
        { projectId: input.projectId, eventId: input.eventId },
        { ...inputValue, generationRef: input.generationRef },
      ),
    });
    try {
      await this.#options.projection.serviceVersion();
    } catch {
      return reject({
        stage: "projection",
        code: "QDRANT_UNAVAILABLE",
        detailCode: "service-version-unavailable",
        retryable: true,
      });
    }
    const baselineActivation = await shared.generationStore.readCurrentSharedActivation({
      source: input.identity.source,
      profileKey: input.collectionName,
      ...(input.context === undefined ? {} : { context: input.context }),
    });
    const existing = await shared.generationStore.readExactGeneration(
      input.generationRef,
      input.context,
    );
    if (existing !== undefined && existing.schemaVersion !== "2")
      return reject({
        stage: "reconciliation",
        code: "SOURCE_FACT_DRIFT",
        detailCode: "generation-version-drift",
      });
    const status =
      existing === undefined
        ? undefined
        : await shared.generationStore.readGenerationStatus(input.generationRef, input.context);
    if (
      existing !== undefined &&
      (!isDeepStrictEqual(existing.identity, input.identity) ||
        existing.collectionName !== input.collectionName ||
        existing.manifestSha256 !== input.manifest.membersSha256 ||
        existing.expectedMemberCount !== input.manifest.members.length)
    )
      return reject({
        stage: "reconciliation",
        code: "SOURCE_FACT_DRIFT",
        detailCode: "generation-identity-drift",
      });
    if (status === "active" || status === "superseded")
      return {
        kind: "projected",
        consumer: { resultRef: input.targetRef, replayed: true },
      };
    if (status === "failed")
      return reject({
        stage: "reconciliation",
        code: "GENERATION_NOT_READY",
        detailCode: "generation-previously-failed",
      });

    let manifestArtifactRef = existing?.manifestArtifactRef;
    if (manifestArtifactRef === undefined) {
      const written = await this.#writeManifestArtifact({
        projectId: input.projectId,
        eventId: input.eventId,
        generationRef: input.generationRef,
        manifest: input.manifest,
        authorization: input.authorization,
        requiredAction: input.requiredAction,
        materialAccessDecisions: input.materialAccessDecisions,
        parentArtifactRefs: input.parentArtifactRefs,
      });
      if (written.kind === "rejected") return written;
      manifestArtifactRef = written.artifactRef;
    }

    if (status !== "ready") {
      const embedded = await this.#embedProjectionMembers({
        projectId: input.authorization.projectId,
        eventId: input.eventId,
        runKey: input.operationId ?? input.eventId,
        generationRef: input.generationRef,
        authorization: input.authorization,
        requiredAction: input.requiredAction,
        policy: input.policy,
        ...(input.materialAccessDecisions.length
          ? { materialAccessDecisions: input.materialAccessDecisions }
          : {}),
        points: input.points,
      });
      if (embedded.kind === "rejected") return embedded;
      const generation: RetrievalGenerationV2 = {
        schemaVersion: "2",
        generationRef: input.generationRef,
        identity: input.identity,
        sourceEventId: input.eventId,
        manifestArtifactRef,
        collectionName: input.collectionName,
        authorizationScopeDigest: authorizationScopeDigest(input.authorization),
        expectedMemberCount: input.manifest.members.length,
        manifestSha256: input.manifest.membersSha256,
        createdAt: existing?.createdAt ?? this.#now().toISOString(),
        createdBy: existing?.createdBy ?? input.authorization.actorId,
        authorizationContextRef:
          existing?.authorizationContextRef ?? input.authorization.authorizationContextRef,
      };
      const ensured = await shared.generationStore.ensureBuildingGeneration({
        generation,
        transitionRef: {
          kind: "retrieval-generation-transition",
          reference: {
            entityId: `${input.generationRef.reference.entityId}:${PROJECTION_TRANSITION_ORDINAL_V1.building}`,
            versionId: input.manifest.membersSha256,
          },
        },
        actorRef: input.authorization.actorId,
        authorizationContextRef: input.authorization.authorizationContextRef,
        occurredAt: generation.createdAt,
        ...(input.context === undefined ? {} : { context: input.context }),
      });
      if (
        ensured.generation.manifestSha256 !== generation.manifestSha256 ||
        ensured.generation.collectionName !== generation.collectionName ||
        !isDeepStrictEqual(ensured.generation.identity, generation.identity)
      )
        return reject({
          stage: "reconciliation",
          code: "SOURCE_FACT_DRIFT",
          detailCode: "generation-identity-drift",
        });
      if (ensured.status === "failed")
        return reject({
          stage: "reconciliation",
          code: "GENERATION_NOT_READY",
          detailCode: "generation-previously-failed",
        });
      const projected = await this.#projectManifest({
        projectId: input.projectId,
        eventId: input.eventId,
        generationRef: input.generationRef,
        collectionName: input.collectionName,
        policy: input.policy,
        manifest: input.manifest,
        points: input.points,
        denseVectors: embedded.denseVectors,
        ...(input.context === undefined ? {} : { context: input.context }),
      });
      if (projected.kind === "rejected") return projected;
      await shared.generationStore.appendTransition({
        transition: {
          schemaVersion: "1",
          transitionRef: {
            kind: "retrieval-generation-transition",
            reference: {
              entityId: `${input.generationRef.reference.entityId}:${PROJECTION_TRANSITION_ORDINAL_V1.ready}`,
              versionId: input.manifest.membersSha256,
            },
          },
          generationRef: input.generationRef,
          ordinal: PROJECTION_TRANSITION_ORDINAL_V1.ready,
          status: "ready",
          occurredAt: this.#now().toISOString(),
          manifestSha256: input.manifest.membersSha256,
          noteCode: "projection-reconciled",
        } satisfies RetrievalGenerationTransitionV1,
        actorRef: input.authorization.actorId,
        authorizationContextRef: input.authorization.authorizationContextRef,
        contextRefs: [input.targetRef],
        ...(input.context === undefined ? {} : { context: input.context }),
      });
    }

    const activated = await this.#activateShared({
      projectId: input.projectId,
      eventId: input.eventId,
      generationRef: input.generationRef,
      source: input.identity.source,
      collectionName: input.collectionName,
      policy: input.policy,
      authorizationScopeDigest: authorizationScopeDigest(input.authorization),
      authorization: input.authorization,
      baselineActivation,
      contextRefs: [input.targetRef],
      ...(input.context === undefined ? {} : { context: input.context }),
    });
    if (activated.kind === "rejected") return activated;
    return {
      kind: "projected",
      consumer: { resultRef: input.targetRef, replayed: false },
    };
  }

  async #projectKnowledgeV2(
    event: ProjectionEvent,
    context?: TransactionContextV1,
    reprojection?: {
      readonly authorization: AuthorizationContextV2;
      readonly policyRef: VersionReference;
      readonly operationId: string;
    },
  ): Promise<HybridRetrievalProjectionOutcomeV1> {
    const shared = this.#options.shared;
    if (shared === undefined) throw new TypeError("shared retrieval is not configured");
    const reject = (input: {
      readonly stage: HybridRetrievalFailureV1["stage"];
      readonly code: HybridRetrievalFailureV1["code"];
      readonly detailCode: string;
      readonly retryable?: boolean;
    }): HybridRetrievalProjectionOutcomeV1 => ({
      kind: "rejected",
      failure: this.#failure({ projectId: event.projectId, eventId: event.eventId }, input),
    });
    const resolved = await this.#resolveKnowledgeSources(event, reprojection);
    if (resolved.kind === "rejected") return { kind: "rejected", failure: resolved.failure };
    const { authorization, policy, memberSlots, reads } = resolved;
    const members = memberSourcesFromReads(reads).flatMap((source) =>
      source.entries.map((entry) => ({
        source: {
          kind: "knowledge-entry" as const,
          ownerScope: { kind: "project" as const, projectId: event.projectId },
          sourceKind: source.sourceKind,
          sourceReleaseRef: source.sourceReleaseRef,
          sourceEntryId: entry.entryId,
        },
        text: retrievalMemberText(source.sourceKind, entry.entry),
      })),
    );
    const identity: RetrievalGenerationIdentityInputsV2 = {
      source: {
        kind: "knowledge",
        ownerScope: { kind: "project", projectId: event.projectId },
        evidenceBaseReleaseRef: event.payload.retrievalEvidenceBaseReleaseRef,
        memberReleaseRefs: {
          riskMechanismRef: memberSlots[0]!.releaseRef,
          standardLibraryRef: memberSlots[1]!.releaseRef,
          caseLibraryRef: memberSlots[2]!.releaseRef,
        },
      },
      policyRef: policy.policyRef,
      modelDeploymentRef: policy.modelDeploymentRef,
      projectionCompatibilityRef: policy.projectionCompatibilityRef,
    };
    const generationRef = retrievalGenerationRefForV2(identity);
    const collectionName = retrievalSharedCollectionNameFor(policy);
    const normalized = normalizeRetrievalMembersV2({
      identity,
      policy,
      authorizationScopeDigest: authorizationScopeDigest(authorization),
      members,
    });
    if (normalized.kind === "failed")
      return reject({
        stage: "reconciliation",
        code: normalized.code,
        detailCode: normalized.detailCode,
      });
    return this.#projectSharedV2({
      projectId: event.projectId,
      eventId: event.eventId,
      ...(reprojection === undefined ? {} : { operationId: reprojection.operationId }),
      targetRef: event.payload.retrievalEvidenceBaseReleaseRef,
      authorization,
      policy,
      identity,
      generationRef,
      collectionName,
      manifest: normalized.manifest,
      points: normalized.points,
      requiredAction: "start-identification",
      parentArtifactRefs: [],
      materialAccessDecisions: [],
      ...(context === undefined ? {} : { context }),
    });
  }

  async #projectPublishedMaterial(
    event: PublishedMaterialIndexEventV1,
    context: TransactionContextV1,
    reprojection?: {
      readonly authorization: AuthorizationContextV2;
      readonly policyRef: VersionReference;
      readonly operationId: string;
    },
  ): Promise<HybridRetrievalProjectionOutcomeV1> {
    const shared = this.#options.shared;
    if (shared === undefined) throw new TypeError("shared retrieval is not configured");
    const { projectId, eventId, occurredAt: requiredAt } = event;
    const publicationRef = event.payload.publicationRef;
    const reject = (input: {
      readonly stage: HybridRetrievalFailureV1["stage"];
      readonly code: HybridRetrievalFailureV1["code"];
      readonly detailCode: string;
      readonly retryable?: boolean;
    }): HybridRetrievalProjectionOutcomeV1 => ({
      kind: "rejected",
      failure: this.#failure({ projectId, eventId }, input),
    });
    if (
      event.aggregateRef.kind !== "knowledge-release" ||
      !sameReference(event.aggregateRef.reference, publicationRef.reference)
    )
      return reject({
        stage: "event",
        code: "SOURCE_FACT_DRIFT",
        detailCode: "publication-aggregate-mismatch",
      });

    let authorization: AuthorizationContextV2;
    try {
      authorization = await shared.authorize({
        eventId,
        publicationRef,
        requiredAt,
        authorizationContextRef: event.authorizationContextRef,
      });
    } catch (error) {
      return reject({
        stage: "authorization",
        code: "AUTHORIZATION_DENIED",
        detailCode: `material-authorization-${errorCode(error) ?? "unavailable"}`,
        retryable: errorCode(error) !== "AUTHORIZATION_DENIED",
      });
    }
    if (
      authorization.projectId !== projectId ||
      !authorization.grantedActions.some((action) => isMaterialAction(action))
    )
      return reject({
        stage: "authorization",
        code: "AUTHORIZATION_DENIED",
        detailCode: "material-authorization-mismatch",
      });

    let resolvedPolicy;
    try {
      resolvedPolicy = await shared.resolveMaterialPolicy({
        publicationRef,
        authorization,
        requiredAt,
      });
    } catch {
      return reject({
        stage: "source-read",
        code: "POLICY_NOT_FOUND",
        detailCode: "material-policy-read-failed",
        retryable: true,
      });
    }
    if (resolvedPolicy === undefined)
      return reject({
        stage: "source-read",
        code: "POLICY_NOT_FOUND",
        detailCode: "material-retrieval-policy-not-published",
      });
    const policy = HybridRetrievalPolicyV1Schema.parse(resolvedPolicy);
    if (reprojection && !sameReference(policy.policyRef, reprojection.policyRef))
      return reject({
        stage: "source-read",
        code: "POLICY_INCOMPATIBLE",
        detailCode: "reprojection-policy-mismatch",
      });

    let read;
    try {
      read = await shared.materials.readExact({
        publicationRef,
        principal: { actorId: reprojection?.authorization.actorId ?? authorization.actorId },
        invocationId: `materials-publication-retrieval-projection-${reprojection?.operationId ?? eventId}`,
        policy: {
          memberLimit: policy.memberLimit,
          memberByteLimit: policy.memberByteLimit,
        },
      });
    } catch (error) {
      const code = errorCode(error);
      return reject({
        stage: "source-read",
        code: code === "AUTHORIZATION_DENIED" ? "AUTHORIZATION_DENIED" : "SOURCE_FACT_DRIFT",
        detailCode:
          code === "AUTHORIZATION_DENIED"
            ? "material-source-authorization-denied"
            : error instanceof RangeError
              ? "material-source-limit"
              : "material-source-read-failed",
        retryable:
          code !== "AUTHORIZATION_DENIED" &&
          code !== "BUSINESS_BLOCKED" &&
          !(error instanceof RangeError) &&
          !(error instanceof TypeError),
      });
    }
    if (read.source.ownerScope.kind !== "system" || read.authorization.projectId !== projectId)
      return reject({
        stage: "source-read",
        code: "SOURCE_FACT_DRIFT",
        detailCode: "material-source-owner-mismatch",
      });
    const materialDecision = read.materialAccessDecisions.find(
      (decision) =>
        decision.context.actorId === read.authorization.actorId &&
        sameReference(
          decision.context.authorizationContextRef.reference,
          read.authorization.authorizationContextRef.reference,
        ) &&
        isMaterialAction(decision.action),
    );
    if (materialDecision === undefined)
      return reject({
        stage: "authorization",
        code: "AUTHORIZATION_DENIED",
        detailCode: "material-decision-missing",
      });

    const identity: RetrievalGenerationIdentityInputsV2 = {
      source: read.source,
      policyRef: policy.policyRef,
      modelDeploymentRef: policy.modelDeploymentRef,
      projectionCompatibilityRef: policy.projectionCompatibilityRef,
    };
    const generationRef = retrievalGenerationRefForV2(identity);
    const collectionName = retrievalSharedCollectionNameFor(policy);
    const normalized = normalizeRetrievalMembersV2({
      identity,
      policy,
      authorizationScopeDigest: authorizationScopeDigest(read.authorization),
      members: read.members,
    });
    if (normalized.kind === "failed")
      return reject({
        stage: "reconciliation",
        code: normalized.code,
        detailCode: normalized.detailCode,
      });
    return this.#projectSharedV2({
      projectId,
      eventId,
      ...(reprojection === undefined ? {} : { operationId: reprojection.operationId }),
      targetRef: publicationRef,
      authorization: read.authorization,
      policy,
      identity,
      generationRef,
      collectionName,
      manifest: normalized.manifest,
      points: normalized.points,
      requiredAction: materialDecision.action,
      parentArtifactRefs: read.parentArtifactRefs,
      materialAccessDecisions: read.materialAccessDecisions,
      context,
    });
  }

  async #recordSharedFailure(
    event: ProjectionEvent | PublishedMaterialIndexEventV1,
    failure: HybridRetrievalFailureV1,
    context: TransactionContextV1,
  ): Promise<void> {
    const shared = this.#options.shared;
    if (shared === undefined) throw new TypeError("shared retrieval is not configured");
    const generationRef = failure.generationRef;
    if (
      generationRef !== undefined &&
      (await shared.generationStore.readExactGeneration(generationRef, context))?.schemaVersion ===
        "2"
    ) {
      await shared.generationStore.appendTransition({
        transition: {
          schemaVersion: "1",
          transitionRef: {
            kind: "retrieval-generation-transition",
            reference: {
              entityId: `${generationRef.reference.entityId}:${PROJECTION_TRANSITION_ORDINAL_V1.failed}`,
              versionId: `${failure.code}:${failure.detailCode}`,
            },
          },
          generationRef,
          ordinal: PROJECTION_TRANSITION_ORDINAL_V1.failed,
          status: "failed",
          occurredAt: failure.occurredAt,
          failureCode: failure.code,
          noteCode: failure.detailCode,
        } satisfies RetrievalGenerationTransitionV1,
        actorRef: "hybrid-retrieval-projection",
        authorizationContextRef: {
          kind: "authorization-context",
          reference: { entityId: "hybrid-retrieval-projection", versionId: failure.detailCode },
        },
        contextRefs: [],
        context,
      });
      return;
    }
    await this.#options.generationStore.recordProjectionFailure({
      projectId: event.projectId,
      eventId: event.eventId,
      targetRef:
        event.eventType === MATERIAL_RETRIEVAL_PROJECTION_EVENT_TYPE_V1
          ? event.payload.publicationRef
          : event.payload.retrievalEvidenceBaseReleaseRef,
      failure,
      actorRef: "hybrid-retrieval-projection",
      authorizationContextRef: event.authorizationContextRef,
      context,
    });
  }
}
