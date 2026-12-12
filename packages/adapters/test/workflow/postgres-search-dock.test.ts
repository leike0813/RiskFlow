/**
 * 合成样本、待甲方复核：本文件所有工程、参与者、命令身份与工件正文均为合成夹具，
 * 不代表生产数据，也不得作为生产回退来源。
 */
import { createHash } from "node:crypto";
import { performance } from "node:perf_hooks";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  AuthorizationContextV2Schema,
  MODULE_BRANCH_ACTION_V1,
  ModuleErrorV1Schema,
  ReviewRequestV1Schema,
  ReviewTaskRefV1Schema,
  ReviewTodoReadQueryV1Schema,
  ReviewTodoReadResultV1Schema,
  SearchReadQueryV1Schema,
  SearchReadResultV1Schema,
  SearchSourceRequestV1Schema,
  StartAgentTaskCommandV1Schema,
  type AuthorizationContextV2,
  type ModuleBranchV1,
  type ModuleErrorV1,
  type ReviewTodoReadResultV1,
  type ReviewTodoReadPortV1,
  type ReviewTodoSourceCollectionV1,
  type SearchObjectTypeV1,
  type SearchReadPortV1,
  type SearchReadResultV1,
  type SearchSourceCollectionV1,
  type SearchSourceRequestV1,
  type SearchSourceResultV1,
  type SearchSourceV1,
} from "@riskflow/contracts/ports";
import { StandardizedRiskRecordEnvelopeSchema } from "@riskflow/contracts/records";
import type { ActionV1 } from "@riskflow/contracts/vocabulary";
import type {
  AuthorizationDecisionV1,
  BusinessActionAuthorizationInputV1,
} from "@riskflow/core/access";
import {
  AgentCommandProposalV1Schema,
  prepareAgentTaskStart,
  type AgentTaskDefinitionV1,
} from "@riskflow/core/agent-runtime";
import { ArtifactPutCommandV1Schema } from "@riskflow/core/artifacts";
import { StandardizedRiskRecordWriteV1Schema } from "@riskflow/core/identification/candidate-finalization";
import type { AtomicCommandV1, AtomicCommitV1 } from "@riskflow/core/persistence";
import { createResponseRecommendationTaskDefinition } from "@riskflow/core/recommendation";
import { authorizationScopeDigest } from "@riskflow/core/retrieval";
import {
  createReviewTodoReadService,
  createSearchReadService,
  searchDockTimestampV1,
} from "@riskflow/core/search-dock";

import { PostgresEngineeringDataCatalogAdapter } from "../../src/engineering-data/catalog/index.js";
import { PostgresRiskCandidateFinalizationAdapter } from "../../src/identification/candidate-finalization/postgres-risk-candidate-adapter.js";
import { PostgresRiskIdentificationReadAdapter } from "../../src/identification/read/index.js";
import {
  PostgresReviewAuditAdapter,
  PostgresReviewQueueReadAdapter,
} from "../../src/review-audit/index.js";
import {
  startRecommendationFixture,
  type RecommendationPostgresFixtureV1,
} from "../recommendation/fixture.js";

const REQUESTED_AT = "2040-01-01T00:00:00.000Z";
const AS_OF = searchDockTimestampV1(new Date(REQUESTED_AT));
const RISK_RECORDED_AT = "2034-01-01T00:00:00.123456Z";
const SCALE_RECORDED_AT = "2035-02-03T04:05:06.000001Z";
const PAGE_SIZE = 20;
const SCALE_PER_SEARCH_KIND = 100;
const SCALE_PER_TODO_SOURCE = 60;
const ITERATIONS = 200;
const SEARCH_CANDIDATE_BOUND = 255;
const SOURCE_SCAN_BOUND = 51;
const TIMESTAMP_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/u;

/** 规模采样的关键词：五类规模行共同命中同一个字面关键词。 */
const SCALE_KEYWORD = "search-dock-scale";

const sha = (seed: string): string => createHash("sha256").update(seed).digest("hex");
const plainRef = (entityId: string, versionId = "1") => ({ entityId, versionId });
const refOf = <const T extends string>(kind: T, entityId: string, versionId = "1") =>
  ({ kind, reference: { entityId, versionId } }) as const;

/** 搜索对象类型与所属来源的固定对应：与契约的封闭键集合同形。 */
const SEARCH_SOURCE_BY_KIND: Record<
  SearchObjectTypeV1,
  { readonly actions: readonly ActionV1[]; readonly branch: ModuleBranchV1 }
> = {
  "standardized-risk-record": {
    actions: MODULE_BRANCH_ACTION_V1["risk-identification.record-catalog"],
    branch: "risk-identification.record-catalog",
  },
  "source-version": {
    actions: MODULE_BRANCH_ACTION_V1["engineering-data.source-catalog"],
    branch: "engineering-data.source-catalog",
  },
  "warning-response-task": {
    actions: MODULE_BRANCH_ACTION_V1["warning-response.read"],
    branch: "warning-response.read",
  },
  "review-task": {
    actions: MODULE_BRANCH_ACTION_V1["review-audit.queue-read"],
    branch: "review-audit.queue-read",
  },
  "risk-assessment-record": {
    actions: MODULE_BRANCH_ACTION_V1["risk-assessment.read"],
    branch: "risk-assessment.read",
  },
};

type SearchSuccessV1 = Extract<SearchReadResultV1, { kind: "succeeded" }>["result"];
type TodoSuccessV1 = Extract<ReviewTodoReadResultV1, { kind: "succeeded" }>["result"];

const expectSearchSucceeded = (result: SearchReadResultV1): SearchSuccessV1 => {
  expect(result.kind).toBe("succeeded");
  if (result.kind !== "succeeded") throw new TypeError("search read failed");
  return result.result;
};

const expectTodoSucceeded = (result: ReviewTodoReadResultV1): TodoSuccessV1 => {
  expect(result.kind).toBe("succeeded");
  if (result.kind !== "succeeded") throw new TypeError("todo read failed");
  return result.result;
};

/** 注入的失败分支：只表达本来源不可用，不伪造任何命中或计数。 */
const injectedFailure = (queryId: string): ModuleErrorV1 =>
  ModuleErrorV1Schema.parse({
    code: "BUSINESS_BLOCKED",
    category: "business-blocked",
    retryable: false,
    blockerKind: "search-source-unavailable",
    blockerRef: refOf("query-result", queryId),
    stageCode: "search-dock.test.injected-source",
    occurredAt: REQUESTED_AT,
    causalRunId: queryId,
  });

/** 最近秩百分位：样本量固定，不插值，直接取序列中的实测值。 */
const percentile = (samples: readonly number[], p: number): number => {
  const sorted = [...samples].sort((left, right) => left - right);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
  return sorted[index] ?? 0;
};

const latency = (samples: readonly number[]): { readonly p50: number; readonly p95: number } => ({
  p50: Number(percentile(samples, 0.5).toFixed(2)),
  p95: Number(percentile(samples, 0.95).toFixed(2)),
});

const subjectKeyOf = (item: {
  readonly subjectRef: {
    readonly reference: { readonly entityId: string; readonly versionId: string };
  };
}): string => `${item.subjectRef.reference.entityId}@${item.subjectRef.reference.versionId}`;

/** 解码真实游标后篡改工程：只用于证明非法游标安全失败，不用于正向续页。 */
const tamperProject = (cursor: string, projectId: string): string => {
  const decoded = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as Record<
    string,
    unknown
  >;
  return Buffer.from(JSON.stringify({ ...decoded, projectId }), "utf8").toString("base64url");
};

interface SearchHitSeedV1 {
  readonly kind: SearchObjectTypeV1;
  readonly keyword: string;
  readonly reference: { readonly entityId: string; readonly versionId: string };
}

interface TodoSeedsV1 {
  readonly pendingReview: string;
  readonly decidedReview: string;
  readonly acknowledgedWarning: string;
  readonly unacknowledgedWarning: string;
  readonly confirmedCommand: string;
  readonly waitingCommand: string;
  readonly undecidedRecommendation: string;
  readonly adoptedRecommendation: string;
}

type TodoSourceNameV1 = "reviews" | "warnings" | "commands" | "recommendations";

interface SearchDockFixtureV1 {
  readonly state: RecommendationPostgresFixtureV1;
  readonly searchSources: SearchSourceCollectionV1;
  readonly todoSources: ReviewTodoSourceCollectionV1;
  readonly search: SearchReadPortV1;
  readonly todo: ReviewTodoReadPortV1;
  readonly hits: readonly SearchHitSeedV1[];
  readonly todoSeeds: TodoSeedsV1;
  setRevokedBranch(branch: string | undefined): void;
  searchRead(
    port: SearchReadPortV1,
    keyword: string,
    options?: {
      readonly objectType?: SearchObjectTypeV1;
      readonly cursor?: string;
      readonly retryCursor?: string;
      readonly pageSize?: number;
    },
  ): Promise<SearchReadResultV1>;
  todoRead(
    port: ReviewTodoReadPortV1,
    options?: {
      readonly source?: TodoSourceNameV1;
      readonly cursor?: string;
      readonly pageSize?: number;
      readonly retryCursor?: string;
    },
  ): Promise<ReviewTodoReadResultV1>;
  seedRiskRecords(
    records: readonly { readonly suffix: string; readonly riskEvent: string }[],
    occurredAt: string,
    commandId: string,
  ): Promise<void>;
  cloneRows(input: {
    readonly table: string;
    readonly template: { readonly column: string; readonly value: string };
    readonly overrides: readonly Record<string, unknown>[];
  }): Promise<void>;
  sql<T>(statement: string, values?: readonly unknown[]): Promise<T[]>;
  seedSearchScale(): Promise<void>;
  seedTodoScale(): Promise<void>;
  close(): Promise<void>;
}

const startSearchDockFixture = async (): Promise<SearchDockFixtureV1> => {
  const state = await startRecommendationFixture();
  try {
    const c25 = state.c26.c25;
    const postgres = c25.postgres;
    const db = postgres.runtime.db;
    const access = postgres.access;
    const adminPool = postgres.postgres.adminPool;
    const projectId = state.projectId;
    const actorId = state.managerId;
    const clock = (): Date => new Date(REQUESTED_AT);

    const sqlRows = async <T>(statement: string, values: readonly unknown[] = []): Promise<T[]> =>
      (await adminPool.query<T>(statement, [...values])).rows;

    /**
     * 规模行：以真实写入行为模板复制同形行（含真实外键、可见性列与正文），
     * 只替换身份、关键字与登记时刻。
     * shortcut: 规模行仅用于性能采样的行数上界；全部行为断言走真实写路径登记的对象。
     */
    const cloneRows = async (input: {
      readonly table: string;
      readonly template: { readonly column: string; readonly value: string };
      readonly overrides: readonly Record<string, unknown>[];
    }): Promise<void> => {
      if (input.overrides.length === 0) return;
      await adminPool.query(
        `INSERT INTO ${input.table}
         SELECT (jsonb_populate_record(NULL::${input.table}, to_jsonb(template) || override_row)).*
           FROM ${input.table} AS template
           CROSS JOIN jsonb_array_elements($1::jsonb) AS override_row
          WHERE template.${input.template.column} = $2`,
        [JSON.stringify(input.overrides), input.template.value],
      );
    };

    // ---------------------------------------------------------------- 风险记录（真实 C22 写路径）
    const seedContext = AuthorizationContextV2Schema.parse({
      schemaVersion: "2",
      authorizationContextRef: refOf("authorization-context", "search-dock-seed-context"),
      actorId,
      projectId,
      grantedActions: ["read-project-business-facts"],
      spatialScopeRefs: [c25.accessRootScopeRef],
      sourceAccessGrantRefs: [],
      authorizationPolicyRef: { entityId: "access-policy", versionId: "v5" },
      decidedAt: REQUESTED_AT,
      invocation: { kind: "human" },
    });
    const seedScopeDigest = authorizationScopeDigest(seedContext);
    const finalization = new PostgresRiskCandidateFinalizationAdapter({
      db,
      transactionUnit: postgres.transactionUnit,
    });
    const seedRiskRecords: SearchDockFixtureV1["seedRiskRecords"] = async (
      records,
      occurredAt,
      commandId,
    ) => {
      const rows = records.map((seed) => {
        const riskRecordId = `risk-record:${projectId}:${seed.suffix}`;
        return StandardizedRiskRecordWriteV1Schema.parse({
          riskRecordId,
          versionId: "v1",
          riskRecordRef: refOf("standardized-risk-record", riskRecordId, "v1"),
          rowId: `row-${sha(seed.suffix).slice(0, 16)}`,
          idempotencyKey: `identification.accept-groups:${seed.suffix}`,
          requestDigest: sha(`search-dock-request-${seed.suffix}`),
          projectId,
          workPlanRef: refOf("identification-work-plan", "identification-work-plan:search-dock"),
          identificationRunRef: refOf("workflow-run", `workflow-run:${projectId}:search-dock`),
          inputSnapshotRef: refOf("identification-input-snapshot", "input-snapshot-search-dock"),
          mergePlanRef: refOf("merge-plan", "merge-plan:search-dock"),
          routeDecisionRef: refOf(
            "route-decision",
            `route-decision:${sha(seed.suffix).slice(0, 16)}`,
          ),
          groupId: "group-search-dock",
          groupVersionId: sha(`search-dock-group-version-${seed.suffix}`),
          groupRef: refOf(
            "identification-group",
            `identification-group:search-dock:${seed.suffix}`,
            sha(`search-dock-group-${seed.suffix}`),
          ),
          representativeCandidateRefs: [
            refOf(
              "content-artifact",
              `candidate-artifact-${sha(seed.suffix).slice(0, 16)}`,
              `sha256:${sha(`search-dock-candidate-${seed.suffix}`)}`,
            ),
          ],
          sourceSegmentIds: [`segment-${sha(seed.suffix).slice(0, 16)}`],
          mechanismEntryIds: [`mechanism-${sha(seed.suffix).slice(0, 16)}`],
          spatialScopeRefs: [c25.accessRootScopeRef],
          sourceVersionRefs: [c25.sourceVersionRef],
          evidenceReferences: [
            {
              locator: { sourceSegmentId: `segment-${sha(seed.suffix).slice(0, 16)}` },
              sourceVersion: {
                entityId: c25.sourceVersionRef.reference.entityId,
                versionId: c25.sourceVersionRef.reference.versionId,
              },
            },
          ],
          authorizationScopeDigest: seedScopeDigest,
          authorizationContextRef: seedContext.authorizationContextRef,
          actorRef: actorId,
          commandId,
          occurredAt,
        });
      });
      const envelopes = records.map((seed) => {
        const riskRecordId = `risk-record:${projectId}:${seed.suffix}`;
        return StandardizedRiskRecordEnvelopeSchema.parse({
          riskRecordId,
          record: {
            processNodeId: `node-${sha(seed.suffix).slice(0, 16)}`,
            riskSource: `risk-source-${sha(seed.suffix).slice(0, 16)}`,
            riskFactor: `risk-factor-${sha(seed.suffix).slice(0, 16)}`,
            riskEvent: seed.riskEvent,
            riskElementRelations: [
              { sourceElement: "element-a", relation: "induces", targetElement: "element-b" },
            ],
            evidenceLocator: { sourceSegmentId: `segment-${sha(seed.suffix).slice(0, 16)}` },
            modelConfidence: 0.6,
          },
          riskMechanismEntryIds: [`mechanism-${sha(seed.suffix).slice(0, 16)}`],
          sourceIds: [`segment-${sha(seed.suffix).slice(0, 16)}`],
          compositeConfidence: { value: 0.6, basis: ["model-confidence"] },
          version: {
            reference: plainRef(riskRecordId, "v1"),
            effectivePeriod: { validFrom: occurredAt },
            systemTime: { recordedAt: occurredAt },
          },
          audit: {
            actorId,
            action: "identification.accept-groups",
            recordedAt: occurredAt,
          },
        });
      });
      const head = rows[0];
      if (head === undefined) throw new TypeError("risk record seeding requires rows");
      const seedCommand: AtomicCommandV1 = {
        projectId,
        commandKind: "identification.accept-groups",
        commandId,
        idempotencyKey: commandId,
        payload: {
          fixture: "合成样本、待甲方复核",
          recordIds: rows.map((row) => row.riskRecordId),
        },
        actorRef: actorId,
        authorizationContextRef: seedContext.authorizationContextRef,
        issuedAt: REQUESTED_AT,
      };
      await postgres.transactionUnit.execute(seedCommand, async (context) => {
        const outcome = await finalization.insertRecords(
          { rows, records: envelopes, occurredAt },
          context,
        );
        if (outcome.kind !== "inserted") throw new TypeError("risk record seeding failed");
        return {
          resultRef: head.riskRecordRef,
          audit: {
            auditEntryId: `${commandId}:audit`,
            projectId,
            action: seedCommand.commandKind,
            targetRef: head.riskRecordRef,
            actorRef: actorId,
            authorizationContextRef: seedCommand.authorizationContextRef,
            occurredAt,
            recordedAt: occurredAt,
            version: head.riskRecordRef.reference,
            commandId: seedCommand.commandId,
            idempotencyKey: seedCommand.idempotencyKey,
          },
          events: [],
        } satisfies AtomicCommitV1;
      });
    };

    const riskRecordSuffix = "search-dock-risk-hit";
    await seedRiskRecords(
      [
        { suffix: riskRecordSuffix, riskEvent: "search-dock-risk-event-keyword" },
        // 规模续页集合：同一登记时刻（微秒级）＋ Unicode 标识，全部命中同一关键词。
        ...Array.from({ length: SCALE_PER_SEARCH_KIND }, (_, index) => ({
          suffix: `scale-${String(index).padStart(3, "0")}\u{10000}${
            index % 3 === 0 ? "\uE000" : ""
          }`,
          riskEvent: SCALE_KEYWORD,
        })),
      ],
      RISK_RECORDED_AT,
      "search-dock-risk-seed",
    );

    // ---------------------------------------------------------------- 评估记录 / 预警 / 处置任务（真实 C25+C26 写路径）
    const opened = await state.openWarnings({
      commandPrefix: "search-dock-warning",
      assessments: 1,
    });
    const assessmentRecordRef = opened.assessmentRecordRefs[0];
    if (assessmentRecordRef === undefined) throw new TypeError("assessment record missing");
    const warningRows = await state.c26.warningRows({ assessmentRecordRef });
    const unacknowledgedWarning = warningRows[0];
    if (unacknowledgedWarning === undefined) throw new TypeError("warning record missing");

    const acknowledgedOpen = await state.openWarnings({
      commandPrefix: "search-dock-warning-ack",
      assessments: 1,
    });
    const acknowledgedAssessment = acknowledgedOpen.assessmentRecordRefs[0];
    if (acknowledgedAssessment === undefined) {
      throw new TypeError("acknowledged assessment record missing");
    }
    const acknowledgedRows = await state.c26.warningRows({
      assessmentRecordRef: acknowledgedAssessment,
    });
    const acknowledgedWarning = acknowledgedRows[0];
    if (acknowledgedWarning === undefined) throw new TypeError("acknowledged warning missing");
    const acknowledged = await state.c26.adapter.acknowledge(
      await state.c26.acknowledgeCommand({
        commandId: "search-dock-warning-acknowledge",
        warningRecordRef: refOf(
          "warning-record",
          acknowledgedWarning.warningRecordId,
          acknowledgedWarning.versionId,
        ),
        warningResponseTaskRef: acknowledgedOpen.taskRef,
      }),
    );
    if (acknowledged.kind !== "succeeded") {
      throw new TypeError(`warning acknowledge failed: ${acknowledged.kind}`);
    }

    // ---------------------------------------------------------------- 复核任务（真实 C33 写路径）
    const reviewAudit = new PostgresReviewAuditAdapter({
      db,
      transactionUnit: postgres.transactionUnit,
      access,
      now: clock,
    });
    const requestReview = async (suffix: string) => {
      const decision = await access.authorizeBusinessAction({
        actorId,
        projectId,
        actions: [...MODULE_BRANCH_ACTION_V1["review-audit.request-review"]],
        branch: "review-audit.request-review",
        invocationId: `search-dock-review-request-${suffix}`,
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
      });
      const request = ReviewRequestV1Schema.parse({
        kind: "request-review",
        commandId: `search-dock-review-request-${suffix}`,
        idempotencyKey: `search-dock-review-request-${suffix}`,
        projectId,
        actorId,
        issuedAt: REQUESTED_AT,
        authorization: decision.context,
        payload: {
          reviewType: "identification-group",
          targetRef: refOf("identification-group", `search-dock-review-target-${suffix}`),
          validationSnapshotRef: refOf(
            "validation-snapshot",
            `search-dock-review-validation-${suffix}`,
          ),
          evidenceSnapshotRef: refOf("evidence-snapshot", `search-dock-review-evidence-${suffix}`),
          waitingRunRef: refOf("workflow-run", `search-dock-review-run-${suffix}`),
          reviewPolicyRef: plainRef("review-policy"),
        },
      });
      const result = await reviewAudit.requestReview(request);
      if (result.kind !== "succeeded") {
        throw new TypeError(`review request failed: ${result.kind}`);
      }
      const rows = await sqlRows<{ review_task_ref: unknown }>(
        "SELECT review_task_ref FROM business.review_tasks WHERE project_id = $1 AND review_task_id = $2",
        [projectId, result.result.reviewTaskRef.reference.entityId],
      );
      const row = rows[0];
      if (row === undefined) throw new TypeError("review task row missing");
      // 登记行由本模块写路径经 ReviewTaskRefV1Schema 构造，读回即精确任务主体。
      return {
        reviewTaskRef: ReviewTaskRefV1Schema.parse(row.review_task_ref),
        reference: result.result.reviewTaskRef.reference,
      };
    };
    const pendingReview = await requestReview("pending");
    const decidedReview = await requestReview("decided");
    const decideAuthorization = await access.authorizeBusinessAction({
      actorId,
      projectId,
      actions: [...MODULE_BRANCH_ACTION_V1["review-audit.decide-review"]],
      branch: "review-audit.decide-review",
      invocationId: "search-dock-review-decide",
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
    });
    const decided = await reviewAudit.decideReview({
      kind: "decide-review",
      commandId: "search-dock-review-decide",
      idempotencyKey: "search-dock-review-decide",
      projectId,
      actorId,
      issuedAt: REQUESTED_AT,
      authorization: decideAuthorization.context,
      payload: {
        reviewTaskRef: decidedReview.reviewTaskRef,
        targetRef: decidedReview.reviewTaskRef.targetRef,
        decision: { reviewType: "identification-group", kind: "approve-unchanged" },
        reasonCode: "reviewed",
      },
    });
    if (decided.kind !== "succeeded") {
      throw new TypeError(`review decision failed: ${decided.kind}`);
    }

    // ---------------------------------------------------------------- 命令提案（真实 C04 创建 + 提案工件）
    const artifactAuthorization = await access.authorizeBusinessAction({
      actorId,
      projectId,
      actions: [...MODULE_BRANCH_ACTION_V1["agent-task.start-task"]],
      branch: "agent-task.start-task",
      invocationId: "search-dock-command-artifact",
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
    });
    const definition = createResponseRecommendationTaskDefinition({
      policy: state.agentPolicy,
      port: {
        validateIncrement: () => {
          throw new TypeError("search dock fixture does not validate agent increments");
        },
        finalizeIncrement: () => {
          throw new TypeError("search dock fixture does not finalize agent increments");
        },
      } as never,
    });
    // 交互式等待确认只用于待办证据：把已登记定义的可触发模式扩到 interactive，
    // 其余元数据、预算与工具策略仍取真实定义。
    const interactiveDefinition = {
      ...definition,
      metadata: { ...definition.metadata, supportedTriggerModes: ["embedded", "interactive"] },
    };
    const seedWaitingCommand = async (suffix: string) => {
      const startCommand = StartAgentTaskCommandV1Schema.parse({
        kind: "start-task",
        commandId: `search-dock-command-${suffix}`,
        idempotencyKey: `search-dock-command-${suffix}`,
        projectId,
        actorId,
        issuedAt: REQUESTED_AT,
        authorization: artifactAuthorization.context,
        payload: {
          taskType: definition.metadata.taskType,
          triggerMode: "interactive",
          parentRunRef: refOf("workflow-run", "search-dock-command-run"),
          frozenInputRef: refOf("knowledge-query-result", `search-dock-command-input-${suffix}`),
          modelDeploymentRef: state.agentPolicy.budgetPolicy.modelDeploymentRef,
          promptTemplateRef: state.agentPolicy.budgetPolicy.promptTemplateRef,
          toolPolicyRef: state.agentPolicy.toolPolicyRef,
          budgetPolicyRef: state.agentPolicy.budgetPolicy.policyRef,
          incrementSchemaRef: state.agentPolicy.incrementSchemaRef,
          validationPolicyRef: state.agentPolicy.validationPolicyRef,
        },
      });
      const prepared = prepareAgentTaskStart(
        startCommand,
        interactiveDefinition as AgentTaskDefinitionV1,
        REQUESTED_AT,
      );
      await state.agentTasks.createTask(prepared);
      const targetRef = refOf(
        "content-artifact",
        `search-dock-command-target-${suffix}`,
        `sha256:${sha(`search-dock-command-target-${suffix}`)}`,
      );
      const proposal = AgentCommandProposalV1Schema.parse({
        schemaVersion: "1",
        commandProposalRef: refOf("command-proposal", `search-dock-proposal-${suffix}`),
        taskRef: prepared.taskRef,
        projectId,
        targetRef,
        expectedTargetVersion: targetRef.reference,
        commandArtifactRef: refOf(
          "content-artifact",
          `search-dock-command-artifact-${suffix}`,
          `sha256:${sha(`search-dock-command-artifact-${suffix}`)}`,
        ),
        commandIdempotencyKey: `search-dock-apply-${suffix}`,
        expectedEffect: "fixture-effect",
        externalEffects: [],
        proposedAt: REQUESTED_AT,
      });
      const artifact = await postgres.artifactStore.put(
        ArtifactPutCommandV1Schema.parse({
          schemaVersion: "1",
          commandId: `search-dock-proposal-artifact-${suffix}`,
          idempotencyKey: `search-dock-proposal-artifact-${suffix}`,
          projectId,
          actorId,
          issuedAt: REQUESTED_AT,
          authorization: artifactAuthorization.context,
          requiredAction: "manage-assistant-task",
          artifactId: `search-dock-proposal-${suffix}`,
          artifactKind: "diagnostic",
          purposeCode: "agent-command-proposal",
          mediaType: "application/json",
          parentArtifactRefs: [],
          evidenceReferences: [],
          additionalSpatialScopeRefs: [],
          additionalSourceAccessGrantRefs: [],
        }),
        (async function* () {
          yield new TextEncoder().encode(JSON.stringify(proposal));
        })(),
      );
      // 等待确认的落位沿用 agent-runtime 用例的同一夹具写法：任务本体走真实创建，
      // 提案引用、工件引用与等待状态由一次定向写入落位。
      await adminPool.query(
        `UPDATE business.agent_tasks
            SET status = 'waiting-user-confirmation',
                current_proposal_ref = $1::jsonb,
                current_proposal_artifact_ref = $2::jsonb,
                updated_at = $3
          WHERE agent_task_id = $4`,
        [
          JSON.stringify(proposal.commandProposalRef),
          JSON.stringify(artifact.artifactRef),
          REQUESTED_AT,
          prepared.taskRef.reference.entityId,
        ],
      );
      return { taskRef: prepared.taskRef, proposalRef: proposal.commandProposalRef, targetRef };
    };
    const waitingCommand = await seedWaitingCommand("waiting");
    const confirmedCommand = await seedWaitingCommand("confirmed");
    await adminPool.query(
      `INSERT INTO business.agent_command_confirmations
         (agent_task_id, proposal_entity_id, proposal_version_id, proposal_ref, decision,
          actor_id, authorization_context_ref, target_version_ref, command_idempotency_key, decided_at)
       VALUES ($1, $2, $3, $4::jsonb, 'confirmed', $5, $6::jsonb, $7::jsonb, $8, $9)`,
      [
        confirmedCommand.taskRef.reference.entityId,
        confirmedCommand.proposalRef.reference.entityId,
        confirmedCommand.proposalRef.reference.versionId,
        JSON.stringify(confirmedCommand.proposalRef),
        actorId,
        JSON.stringify(artifactAuthorization.context.authorizationContextRef),
        JSON.stringify(confirmedCommand.targetRef.reference),
        "search-dock-apply-confirmed",
        REQUESTED_AT,
      ],
    );

    // ---------------------------------------------------------------- 建议（真实 C27 写路径）
    for (const prefix of ["search-dock-recommendation-a", "search-dock-recommendation-b"]) {
      const seedOpened = await state.openWarnings({
        commandPrefix: `${prefix}-open`,
        assessments: 1,
      });
      const query = await state.measureCandidates({
        queryId: `${prefix}-query`,
        warningResponseTaskRef: seedOpened.taskRef,
        assessmentRecordRef: seedOpened.assessmentRecordRefs[0]!,
        measureLibraryReleaseRef: state.measureLibraryReleaseRef,
      });
      if (query.kind !== "succeeded") {
        throw new TypeError(`recommendation candidates failed: ${JSON.stringify(query)}`);
      }
      const agent = await state.runAgent({
        suffix: `${prefix}-agent`,
        queryResultRef: query.result.knowledgeQueryResultRef,
        selections: [{ measureId: "measure-grouting", order: 1 }],
      });
      const bound = await state.createCandidate({
        commandId: `${prefix}-bind`,
        warningResponseTaskRef: seedOpened.taskRef,
        measureCandidateQueryResultRef: query.result.knowledgeQueryResultRef,
        agentTaskResultRef: agent.agentResultRef!,
      });
      if (bound.kind !== "succeeded") {
        throw new TypeError(`recommendation bind failed: ${JSON.stringify(bound)}`);
      }
      const recorded = await state.validateAndRecord({
        commandId: `${prefix}-record`,
        recommendationCandidateRef: agent.candidateRef!,
        responseValidationPolicyRef: state.validationPolicyRef,
        siteContextRef: state.siteContextRef,
      });
      if (recorded.kind !== "succeeded" || recorded.result.kind !== "recorded") {
        throw new TypeError(`recommendation record failed: ${JSON.stringify(recorded)}`);
      }
    }
    // 决定写在 C41 自己的表内：只决定来源全序里的第一条，使第一页整页已决定。
    const orderedRecommendations = await sqlRows<{
      recommendation_id: string;
      version_id: string;
    }>(
      `SELECT recommendation_id, version_id
         FROM business.response_recommendations
        WHERE project_id = $1
        ORDER BY recorded_at ASC, recommendation_id ASC, version_id ASC`,
      [projectId],
    );
    const adoptedRecommendation = orderedRecommendations[0];
    const undecidedRecommendation = orderedRecommendations[1];
    if (adoptedRecommendation === undefined || undecidedRecommendation === undefined) {
      throw new TypeError("recommendation ordering needs two rows");
    }
    await state.recordDecision({
      responseRecommendationRef: {
        entityId: adoptedRecommendation.recommendation_id,
        versionId: adoptedRecommendation.version_id,
      },
      state: "adopted",
    });

    // ---------------------------------------------------------------- 六个真实来源
    const identification = new PostgresRiskIdentificationReadAdapter({
      db,
      artifactStore: postgres.artifactStore,
      authorization: access,
      now: clock,
    });
    const catalog = new PostgresEngineeringDataCatalogAdapter({
      db,
      access,
      artifactStore: postgres.artifactStore,
      resolvers: {
        resolveReadQuery: (query, options) => postgres.registry.resolveReadQuery(query, options),
        resolveSnapshotQuery: (query, options) =>
          postgres.monitoringStore.resolveSnapshotQuery(query, options),
      },
      now: clock,
    });
    const reviewQueue = new PostgresReviewQueueReadAdapter({
      db,
      authorization: access,
      now: clock,
    });
    // 建议待办的契约形状由 C26 门面原样转出（design D-03）：C27 的 `readTodoCandidates`
    // 是 C27→C26 的内部接缝，不能直接当聚合来源注入；C26 需要接上所属方才能读取。
    const warningAdapter = state.c26.withOwningReaders({ recommendations: state.adapter });

    const searchSources: SearchSourceCollectionV1 = {
      riskRecords: identification,
      sourceVersions: catalog,
      warningTasks: warningAdapter,
      reviewTasks: reviewQueue,
      assessmentRecords: c25.engine,
    };
    const todoSources: ReviewTodoSourceCollectionV1 = {
      reviews: reviewQueue,
      warnings: warningAdapter,
      commands: state.agentTasks,
      recommendations: warningAdapter as never,
    };

    let revokedBranch: string | undefined;
    const authorizeBusinessAction = async (
      input: BusinessActionAuthorizationInputV1,
    ): Promise<AuthorizationDecisionV1> => {
      const decision = await access.authorizeBusinessAction(input);
      // 受控撤权替身：决定仍由真实 C06 签发，撤权后该分支不再授予任何能力。
      if (revokedBranch === undefined || input.branch !== revokedBranch) return decision;
      return { ...decision, context: { ...decision.context, grantedActions: [] } };
    };
    const createServices = (
      searchOverrides: Partial<SearchSourceCollectionV1> = {},
      todoOverrides: Partial<ReviewTodoSourceCollectionV1> = {},
    ) => {
      const options = {
        searchSources: { ...searchSources, ...searchOverrides },
        todoSources: { ...todoSources, ...todoOverrides },
        reviewAssociations: { runs: identification, tasks: state.agentTasks },
        authorizeBusinessAction,
        now: clock,
      };
      return {
        search: createSearchReadService(options),
        todo: createReviewTodoReadService(options),
      };
    };
    const services = createServices();

    let queryCount = 0;
    const entryAuthorization = async (
      actions: readonly ActionV1[],
      branch: "projection.search" | "review-todo.read",
    ): Promise<AuthorizationContextV2> => {
      const decision = await access.authorizeBusinessAction({
        actorId,
        projectId,
        actions: [...actions],
        branch,
        invocationId: `search-dock-entry-${++queryCount}`,
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
      });
      return decision.context;
    };
    const searchRead: SearchDockFixtureV1["searchRead"] = async (port, keyword, options = {}) => {
      const queryId = `search-dock-query-${++queryCount}`;
      const authorization = await entryAuthorization(
        MODULE_BRANCH_ACTION_V1["projection.search"],
        "projection.search",
      );
      const query = SearchReadQueryV1Schema.parse({
        queryId,
        projectId,
        actorId,
        requestedAt: REQUESTED_AT,
        authorization,
        kind: "search",
        payload: {
          keyword,
          ...(options.objectType === undefined ? {} : { objectType: options.objectType }),
          ...(options.cursor === undefined ? {} : { cursor: options.cursor }),
          ...(options.retryCursor === undefined ? {} : { retryCursor: options.retryCursor }),
          ...(options.pageSize === undefined ? {} : { pageSize: options.pageSize }),
        },
      });
      return SearchReadResultV1Schema.parse(await port.read(query));
    };
    const todoRead: SearchDockFixtureV1["todoRead"] = async (port, options = {}) => {
      const queryId = `search-dock-todo-${++queryCount}`;
      const authorization = await entryAuthorization(
        MODULE_BRANCH_ACTION_V1["review-todo.read"],
        "review-todo.read",
      );
      const query = ReviewTodoReadQueryV1Schema.parse({
        queryId,
        projectId,
        actorId,
        requestedAt: REQUESTED_AT,
        authorization,
        kind: "todo-read",
        payload: {
          ...(options.source === undefined ? {} : { source: options.source }),
          ...(options.cursor === undefined ? {} : { cursor: options.cursor }),
          ...(options.pageSize === undefined ? {} : { pageSize: options.pageSize }),
          ...(options.retryCursor === undefined ? {} : { retryCursor: options.retryCursor }),
        },
      });
      return ReviewTodoReadResultV1Schema.parse(await port.read(query as never));
    };

    // ---------------------------------------------------------------- 规模夹具（性能采样专用）
    const seedAssessmentScale = async (count: number): Promise<void> => {
      const template = (
        await sqlRows<{ record_id: string; input_snapshot_id: string }>(
          `SELECT record_id, input_snapshot_id
             FROM business.risk_assessment_records
            WHERE project_id = $1
            ORDER BY recorded_at ASC
            LIMIT 1`,
          [projectId],
        )
      )[0];
      if (template === undefined) throw new TypeError("assessment scale template missing");
      const inputSnapshots = Array.from(
        { length: count },
        (_, index) => `${SCALE_KEYWORD}-input-${index}`,
      );
      await cloneRows({
        table: "business.assessment_input_snapshots",
        template: { column: "input_snapshot_id", value: template.input_snapshot_id },
        overrides: inputSnapshots.map((inputSnapshotId, index) => ({
          input_snapshot_id: inputSnapshotId,
          version_id: "1",
          reference_digest: sha(`scale-input-digest-${index}`),
          recorded_at: SCALE_RECORDED_AT,
        })),
      });
      await cloneRows({
        table: "business.risk_assessment_records",
        template: { column: "record_id", value: template.record_id },
        overrides: inputSnapshots.map((inputSnapshotId, index) => ({
          record_id: `${SCALE_KEYWORD}-record-${index}`,
          version_id: "1",
          identity_digest: sha(`scale-record-digest-${index}`),
          input_snapshot_id: inputSnapshotId,
          input_snapshot_version_id: "1",
          recorded_at: SCALE_RECORDED_AT,
        })),
      });
    };
    const seedWarningTaskScale = async (count: number): Promise<void> => {
      const template = (
        await sqlRows<{ task_id: string }>(
          "SELECT task_id FROM business.warning_response_tasks WHERE project_id = $1 ORDER BY created_at ASC LIMIT 1",
          [projectId],
        )
      )[0];
      if (template === undefined) throw new TypeError("warning task scale template missing");
      const taskIds = Array.from(
        { length: count },
        (_, index) => `${SCALE_KEYWORD}-warning-task-${index}`,
      );
      await cloneRows({
        table: "business.warning_response_tasks",
        template: { column: "task_id", value: template.task_id },
        overrides: taskIds.map((taskId, index) => ({
          task_id: taskId,
          current_version_id: "1",
          risk_input_entity_id: `${SCALE_KEYWORD}-warning-risk-${index}`,
          created_at: SCALE_RECORDED_AT,
          updated_at: SCALE_RECORDED_AT,
        })),
      });
      await cloneRows({
        table: "business.warning_response_task_versions",
        template: { column: "task_id", value: template.task_id },
        overrides: taskIds.map((taskId, index) => ({
          task_id: taskId,
          version_id: "1",
          occurred_at: new Date(Date.parse(SCALE_RECORDED_AT) + index).toISOString(),
          recorded_at: SCALE_RECORDED_AT,
        })),
      });
    };
    const seedReviewScale = async (count: number): Promise<void> => {
      const template = (
        await sqlRows<{ review_task_id: string }>(
          "SELECT review_task_id FROM business.review_tasks WHERE project_id = $1 AND status = 'pending' ORDER BY requested_at ASC LIMIT 1",
          [projectId],
        )
      )[0];
      if (template === undefined) throw new TypeError("review scale template missing");
      await cloneRows({
        table: "business.review_tasks",
        template: { column: "review_task_id", value: template.review_task_id },
        overrides: Array.from({ length: count }, (_, index) => {
          const reviewTaskId = `scale-review-${index}`;
          const targetRef = refOf("identification-group", `${SCALE_KEYWORD}-${index}`);
          return {
            review_task_id: reviewTaskId,
            version_id: "1",
            review_type: "identification-group",
            target_kind: "identification-group",
            target_entity_id: `${SCALE_KEYWORD}-${index}`,
            target_version_id: "1",
            target_ref: targetRef,
            waiting_run_ref: refOf("workflow-run", `scale-review-run-${index}`),
            review_task_ref: {
              kind: "review-task",
              reference: { entityId: reviewTaskId, versionId: "1" },
              waitingRunRef: refOf("workflow-run", `scale-review-run-${index}`),
              reviewType: "identification-group",
              targetRef,
            },
            status: "pending",
            decision_ref: null,
            decided_at: null,
            superseded_at: null,
            requested_at: SCALE_RECORDED_AT,
            recorded_at: SCALE_RECORDED_AT,
          };
        }),
      });
    };
    const seedSourceVersionScale = async (count: number): Promise<void> => {
      const template = (
        await sqlRows<{ source_version_id: string }>(
          "SELECT source_version_id FROM business.source_versions WHERE project_id = $1 ORDER BY recorded_at ASC LIMIT 1",
          [projectId],
        )
      )[0];
      if (template === undefined) throw new TypeError("source version scale template missing");
      await cloneRows({
        table: "business.source_versions",
        template: { column: "source_version_id", value: template.source_version_id },
        overrides: Array.from({ length: count }, (_, index) => ({
          source_version_id: `${SCALE_KEYWORD}-source-version-${index}`,
          source_id: `${SCALE_KEYWORD}-source-${index}`,
          version_id: "1",
          source_version_sequence: index + 2,
          recorded_at: SCALE_RECORDED_AT,
        })),
      });
    };
    const seedWarningRecordScale = async (count: number): Promise<void> => {
      const template = (
        await sqlRows<{ warning_record_id: string }>(
          "SELECT warning_record_id FROM business.warning_records WHERE project_id = $1 ORDER BY recorded_at ASC LIMIT 1",
          [projectId],
        )
      )[0];
      if (template === undefined) throw new TypeError("warning record scale template missing");
      const warningIds = Array.from(
        { length: count },
        (_, index) => `${SCALE_KEYWORD}-warning-${index}`,
      );
      await cloneRows({
        table: "business.warning_records",
        template: { column: "warning_record_id", value: template.warning_record_id },
        overrides: warningIds.map((warningId, index) => ({
          warning_record_id: warningId,
          version_id: "1",
          assessment_record_id: `${SCALE_KEYWORD}-record-${index}`,
          assessment_record_version_id: "1",
          recorded_at: SCALE_RECORDED_AT,
        })),
      });
      await cloneRows({
        table: "business.warning_response_task_warnings",
        template: { column: "warning_record_id", value: template.warning_record_id },
        overrides: warningIds.map((warningId, index) => ({
          task_id: `${SCALE_KEYWORD}-warning-task-${index}`,
          first_included_version_id: "1",
          warning_record_id: warningId,
          warning_record_version_id: "1",
          recorded_at: SCALE_RECORDED_AT,
        })),
      });
    };
    const seedCommandScale = async (count: number): Promise<void> => {
      const template = (
        await sqlRows<{
          agent_task_id: string;
          agent_task_ref: Record<string, unknown>;
          current_proposal_ref: Record<string, unknown>;
        }>(
          "SELECT agent_task_id, agent_task_ref, current_proposal_ref FROM business.agent_tasks WHERE project_id = $1 AND status = 'waiting-user-confirmation' ORDER BY updated_at ASC LIMIT 1",
          [projectId],
        )
      )[0];
      if (template === undefined) throw new TypeError("command scale template missing");
      const refWith = (
        ref: Record<string, unknown>,
        entityId: string,
      ): Record<string, unknown> => ({
        ...ref,
        reference: { entityId, versionId: "1" },
      });
      await cloneRows({
        table: "business.agent_tasks",
        template: { column: "agent_task_id", value: template.agent_task_id },
        overrides: Array.from({ length: count }, (_, index) => {
          const taskId = `scale-command-${index}`;
          return {
            agent_task_id: taskId,
            version_id: "1",
            // 引用的完整形状来自真实任务：只替换标识，任务类型与策略引用保持原样。
            agent_task_ref: refWith(template.agent_task_ref, taskId),
            command_id: `scale-command-start-${index}`,
            idempotency_key: `scale-command-start-${index}`,
            current_proposal_ref: refWith(
              template.current_proposal_ref,
              `scale-command-proposal-${index}`,
            ),
            updated_at: new Date(Date.parse(SCALE_RECORDED_AT) + index).toISOString(),
          };
        }),
      });
    };
    const seedRecommendationScale = async (count: number): Promise<void> => {
      const template = (
        await sqlRows<{ recommendation_id: string }>(
          "SELECT recommendation_id FROM business.response_recommendations WHERE project_id = $1 ORDER BY recorded_at ASC LIMIT 1",
          [projectId],
        )
      )[0];
      if (template === undefined) throw new TypeError("recommendation scale template missing");
      await cloneRows({
        table: "business.response_recommendations",
        template: { column: "recommendation_id", value: template.recommendation_id },
        overrides: Array.from({ length: count }, (_, index) => ({
          recommendation_id: `scale-recommendation-${index}`,
          version_id: "1",
          site_context_entity_id: `scale-site-context-${index}`,
          site_context_version_id: "1",
          recorded_at: SCALE_RECORDED_AT,
        })),
      });
    };
    const seedSearchScale: SearchDockFixtureV1["seedSearchScale"] = async () => {
      await seedAssessmentScale(SCALE_PER_SEARCH_KIND);
      await seedWarningTaskScale(SCALE_PER_SEARCH_KIND);
      await seedReviewScale(SCALE_PER_SEARCH_KIND);
      await seedSourceVersionScale(SCALE_PER_SEARCH_KIND);
    };
    const seedTodoScale: SearchDockFixtureV1["seedTodoScale"] = async () => {
      // 复核规模行已由搜索规模夹具登记（100 ≥ 60），重复登记会撞主键。
      await seedWarningRecordScale(SCALE_PER_TODO_SOURCE);
      await seedCommandScale(SCALE_PER_TODO_SOURCE);
      await seedRecommendationScale(SCALE_PER_TODO_SOURCE);
    };

    const hits: readonly SearchHitSeedV1[] = [
      {
        kind: "standardized-risk-record",
        keyword: "search-dock-risk-event-keyword",
        reference: {
          entityId: `risk-record:${projectId}:${riskRecordSuffix}`,
          versionId: "v1",
        },
      },
      {
        kind: "source-version",
        keyword: c25.sourceVersionRef.reference.entityId,
        reference: {
          entityId: c25.sourceVersionRef.reference.entityId,
          versionId: c25.sourceVersionRef.reference.versionId,
        },
      },
      {
        kind: "warning-response-task",
        keyword: opened.taskRef.reference.entityId,
        reference: {
          entityId: opened.taskRef.reference.entityId,
          versionId: opened.taskRef.reference.versionId,
        },
      },
      {
        kind: "review-task",
        keyword: pendingReview.reference.entityId,
        reference: { ...pendingReview.reference },
      },
      {
        kind: "risk-assessment-record",
        keyword: assessmentRecordRef.reference.entityId,
        reference: { ...assessmentRecordRef.reference },
      },
    ];

    return {
      state,
      searchSources,
      todoSources,
      search: services.search,
      todo: services.todo,
      hits,
      todoSeeds: {
        pendingReview: pendingReview.reference.entityId,
        decidedReview: decidedReview.reference.entityId,
        acknowledgedWarning: acknowledgedWarning.warningRecordId,
        unacknowledgedWarning: unacknowledgedWarning.warningRecordId,
        confirmedCommand: confirmedCommand.taskRef.reference.entityId,
        waitingCommand: waitingCommand.taskRef.reference.entityId,
        undecidedRecommendation: undecidedRecommendation.recommendation_id,
        adoptedRecommendation: adoptedRecommendation.recommendation_id,
      },
      setRevokedBranch(value) {
        revokedBranch = value;
      },
      searchRead,
      todoRead,
      seedRiskRecords,
      cloneRows,
      sql: sqlRows,
      seedSearchScale,
      seedTodoScale,
      async close() {
        await state.close();
      },
    };
  } catch (error) {
    await state.close().catch(() => undefined);
    throw error;
  }
};

describe.sequential("CH-9 PostgreSQL search and review todo aggregate read", () => {
  let fixture: SearchDockFixtureV1 | undefined;

  const requireFixture = (): SearchDockFixtureV1 => {
    if (fixture === undefined) throw new TypeError("fixture not started");
    return fixture;
  };

  beforeAll(async () => {
    fixture = await startSearchDockFixture();
  }, 900_000);

  afterAll(async () => {
    await fixture?.close().catch(() => undefined);
  }, 180_000);

  it("五类搜索各自命中真实登记对象，主体是精确的实体与版本", async () => {
    const f = requireFixture();
    for (const hit of f.hits) {
      const result = expectSearchSucceeded(
        await f.searchRead(f.search, hit.keyword, { objectType: hit.kind }),
      );
      expect(result.complete).toBe(true);
      expect(Object.keys(result.sources)).toEqual([hit.kind]);
      expect(result.sources[hit.kind]).toEqual({ kind: "ready", pageCount: 1 });
      expect(result.items).toHaveLength(1);
      const item = result.items[0]!;
      expect(item.subjectRef.kind).toBe(hit.kind);
      expect(item.subjectRef.reference).toEqual({
        entityId: hit.reference.entityId,
        versionId: hit.reference.versionId,
      });
      expect(item.summary.length).toBeGreaterThan(0);
      expect(item.recordedAt).toMatch(TIMESTAMP_PATTERN);
    }
  });

  it("未授权空间对象不参与结果，扩大未授权集合不改变可见命中与计数", async () => {
    const f = requireFixture();
    const visible = expectSearchSucceeded(
      await f.searchRead(f.search, SCALE_KEYWORD, {
        objectType: "standardized-risk-record",
        pageSize: 1,
      }),
    );
    const visibleKeys = visible.items.map(subjectKeyOf);
    const visibleSource = visible.sources["standardized-risk-record"];
    expect(visibleSource?.kind).toBe("ready");

    // 未授权空间：该空间范围真实存在，但不在本次授权的范围集合内。
    const hiddenScope = f.state.c26.restrictedScopeRef;
    const template = (
      await f.sql<{ risk_record_id: string }>(
        `SELECT risk_record_id FROM business.standardized_risk_records
          WHERE project_id = $1 AND payload -> 'record' ->> 'riskEvent' = $2
          ORDER BY created_at DESC, risk_record_id COLLATE "C" ASC
          LIMIT 1`,
        [f.state.projectId, SCALE_KEYWORD],
      )
    )[0];
    if (template === undefined) throw new TypeError("hidden template missing");

    for (const count of [1, 3]) {
      await f.cloneRows({
        table: "business.standardized_risk_records",
        template: { column: "risk_record_id", value: template.risk_record_id },
        overrides: Array.from({ length: count }, (_, index) => ({
          risk_record_id: `hidden-risk-${count}-${index}`,
          version_id: "v1",
          risk_record_ref: refOf("standardized-risk-record", `hidden-risk-${count}-${index}`, "v1"),
          spatial_scope_refs: [hiddenScope],
        })),
      });
      const afterHidden = expectSearchSucceeded(
        await f.searchRead(f.search, SCALE_KEYWORD, {
          objectType: "standardized-risk-record",
          pageSize: 1,
        }),
      );
      expect(afterHidden.items.map(subjectKeyOf)).toEqual(visibleKeys);
      expect(afterHidden.sources["standardized-risk-record"]).toEqual(visibleSource);
    }

    // 未授权对象单独按自身标识搜索也不出现，且不给出存在性提示。
    const hiddenOnly = expectSearchSucceeded(
      await f.searchRead(f.search, "hidden-risk", { objectType: "standardized-risk-record" }),
    );
    expect(hiddenOnly.items).toEqual([]);
    expect(hiddenOnly.sources["standardized-risk-record"]).toEqual({
      kind: "ready",
      pageCount: 0,
    });
  });

  it("百条同刻 Unicode 命中按数据库 keyset 全序续页，不重不漏且非法游标安全失败", async () => {
    const f = requireFixture();
    const expected = await f.sql<{ risk_record_id: string; version_id: string }>(
      `SELECT risk_record_id, version_id
         FROM business.standardized_risk_records
        WHERE project_id = $1
          AND payload -> 'record' ->> 'riskEvent' = $2
          -- 可见口径与授权一致：记录的全部空间范围都落在本次授权的根范围内。
          AND spatial_scope_refs @> jsonb_build_array($3::jsonb)
        ORDER BY created_at DESC, risk_record_id COLLATE "C" ASC, version_id COLLATE "C" ASC`,
      [f.state.projectId, SCALE_KEYWORD, JSON.stringify(f.state.c26.c25.accessRootScopeRef)],
    );
    expect(expected.length).toBeGreaterThanOrEqual(SCALE_PER_SEARCH_KIND);

    const collected: string[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 20; page += 1) {
      const result = expectSearchSucceeded(
        await f.searchRead(f.search, SCALE_KEYWORD, {
          objectType: "standardized-risk-record",
          pageSize: PAGE_SIZE,
          ...(cursor === undefined ? {} : { cursor }),
        }),
      );
      collected.push(...result.items.map(subjectKeyOf));
      expect(result.complete).toBe(true);
      expect(result.items.length).toBeLessThanOrEqual(PAGE_SIZE);
      cursor = result.nextCursor;
      if (cursor === undefined) break;
    }
    expect(collected.length).toBe(expected.length);
    expect(new Set(collected).size).toBe(collected.length);
    // 不重不漏：续页序列与数据库自身的全序逐项相等。
    expect(collected).toEqual(expected.map((row) => `${row.risk_record_id}@${row.version_id}`));

    const firstPage = expectSearchSucceeded(
      await f.searchRead(f.search, SCALE_KEYWORD, {
        objectType: "standardized-risk-record",
        pageSize: PAGE_SIZE,
      }),
    );
    const realCursor = firstPage.nextCursor;
    if (realCursor === undefined) throw new TypeError("continuation cursor missing");

    // 错关键词游标：安全失败，不静默退化为第一页。
    const wrongKeyword = await f.searchRead(f.search, "search-dock-risk-event-keyword", {
      cursor: realCursor,
    });
    expect(wrongKeyword).toMatchObject({ kind: "failed", error: { code: "UNSUPPORTED_CONTRACT" } });

    // 错工程游标：只篡改真实游标里的工程标识。
    const wrongProject = await f.searchRead(f.search, SCALE_KEYWORD, {
      objectType: "standardized-risk-record",
      cursor: tamperProject(realCursor, "project-search-dock-foreign"),
    });
    expect(wrongProject).toMatchObject({ kind: "failed", error: { code: "UNSUPPORTED_CONTRACT" } });
  });

  it("来源技术失败保留原位 retryCursor，重试不跳过失败来源也不推进成功来源", async () => {
    const f = requireFixture();
    const failing = createSearchReadService({
      searchSources: {
        ...f.searchSources,
        warningTasks: {
          search: async (request) => ({ kind: "failed", error: injectedFailure(request.queryId) }),
        },
      },
      todoSources: f.todoSources,
      authorizeBusinessAction: async (input) =>
        f.state.c26.c25.postgres.access.authorizeBusinessAction(input),
      now: () => new Date(REQUESTED_AT),
    });

    const failed = expectSearchSucceeded(
      await f.searchRead(failing, SCALE_KEYWORD, { pageSize: PAGE_SIZE }),
    );
    expect(failed.complete).toBe(false);
    expect(failed.nextCursor).toBeUndefined();
    expect(failed.retryCursor).toBeDefined();
    expect(failed.asOf).toBe(AS_OF);
    expect(failed.sources["warning-response-task"]).toEqual({
      kind: "unavailable",
      error: expect.objectContaining({ code: "BUSINESS_BLOCKED" }),
    });
    for (const kind of [
      "standardized-risk-record",
      "source-version",
      "review-task",
      "risk-assessment-record",
    ] as const) {
      expect(failed.sources[kind]?.kind).toBe("ready");
    }
    if (failed.retryCursor === undefined) throw new TypeError("retry cursor missing");

    const retried = expectSearchSucceeded(
      await f.searchRead(failing, SCALE_KEYWORD, {
        pageSize: PAGE_SIZE,
        retryCursor: failed.retryCursor,
      }),
    );
    // 原位置重放：同一批命中，且仍不推进。
    expect(retried.items.map(subjectKeyOf)).toEqual(failed.items.map(subjectKeyOf));
    expect(retried.asOf).toBe(failed.asOf);
    expect(retried.complete).toBe(false);
    expect(retried.nextCursor).toBeUndefined();
    expect(retried.retryCursor).toBe(failed.retryCursor);

    // 同一 retry 位置在健康服务上读取：成功来源不因失败来源停滞而推进，
    // 结果与「从未失败的第一页」逐项相同。
    const baseline = expectSearchSucceeded(
      await f.searchRead(f.search, SCALE_KEYWORD, { pageSize: PAGE_SIZE }),
    );
    const recovered = expectSearchSucceeded(
      await f.searchRead(f.search, SCALE_KEYWORD, {
        pageSize: PAGE_SIZE,
        retryCursor: failed.retryCursor,
      }),
    );
    expect(recovered.asOf).toBe(failed.asOf);
    expect(recovered.complete).toBe(true);
    expect(recovered.items).toEqual(baseline.items);
    expect(recovered.nextCursor).toBe(baseline.nextCursor);
  });

  it("四个待办来源只列真实未决事项，已决定/已确认/已采纳一律不出现", async () => {
    const f = requireFixture();
    const result = expectTodoSucceeded(await f.todoRead(f.todo, { pageSize: 50 }));
    expect(Object.keys(result.sources).sort()).toEqual([
      "commands",
      "recommendations",
      "reviews",
      "warnings",
    ]);

    const reviews = result.sources.reviews;
    const warnings = result.sources.warnings;
    const commands = result.sources.commands;
    const recommendations = result.sources.recommendations;
    if (
      reviews?.kind !== "ready" ||
      warnings?.kind !== "ready" ||
      commands?.kind !== "ready" ||
      recommendations?.kind !== "ready"
    ) {
      throw new TypeError(`todo sources must all be ready: ${JSON.stringify(result.sources)}`);
    }

    const reviewIds = reviews.items.map((item) => item.subjectRef.reference.entityId);
    expect(reviewIds).toContain(f.todoSeeds.pendingReview);
    expect(reviewIds).not.toContain(f.todoSeeds.decidedReview);
    expect(reviews.pageCount).toBe(reviews.items.length);

    const warningIds = warnings.items.map((item) => item.subjectRef.reference.entityId);
    expect(warningIds).toContain(f.todoSeeds.unacknowledgedWarning);
    expect(warningIds).not.toContain(f.todoSeeds.acknowledgedWarning);
    for (const item of warnings.items) expect(item.status).toBe("unacknowledged");

    // 等待确认的命令只以提案为主体出现；已确认的命令整条不出现。
    expect(
      commands.items.some(
        (item) => item.agentTaskRef.reference.entityId === f.todoSeeds.waitingCommand,
      ),
    ).toBe(true);
    expect(
      commands.items.some(
        (item) => item.agentTaskRef.reference.entityId === f.todoSeeds.confirmedCommand,
      ),
    ).toBe(false);
    for (const item of commands.items) {
      // 契约的公开任务状态把内部等待确认收敛为 waiting。
      expect(item.status).toBe("waiting");
      expect(item.subjectRef.kind).toBe("command-proposal");
    }

    const recommendationIds = recommendations.items.map(
      (item) => item.subjectRef.reference.entityId,
    );
    expect(recommendationIds).toContain(f.todoSeeds.undecidedRecommendation);
    expect(recommendationIds).not.toContain(f.todoSeeds.adoptedRecommendation);
    for (const item of recommendations.items) expect(item.decisionState).toBe("undecided");
  });

  it("建议页整页已决定时返回空列表但仍给出继续位置", async () => {
    const f = requireFixture();
    const first = expectTodoSucceeded(
      await f.todoRead(f.todo, { source: "recommendations", pageSize: 1 }),
    );
    const source = first.sources.recommendations;
    if (source === undefined || source.kind !== "ready") {
      throw new TypeError("recommendations source must be ready");
    }
    // 全序第一条已有人工采纳决定：本页可见事项为空，但候选位置仍前进。
    expect(source.items).toEqual([]);
    expect(source.pageCount).toBe(0);
    expect(source.nextCursor).toBeDefined();
    if (source.nextCursor === undefined) throw new TypeError("recommendations cursor missing");

    const second = expectTodoSucceeded(
      await f.todoRead(f.todo, {
        source: "recommendations",
        pageSize: 1,
        cursor: source.nextCursor,
      }),
    );
    const nextSource = second.sources.recommendations;
    if (nextSource === undefined || nextSource.kind !== "ready") {
      throw new TypeError("recommendations continuation must be ready");
    }
    expect(nextSource.items.map((item) => item.subjectRef.reference.entityId)).toContain(
      f.todoSeeds.undecidedRecommendation,
    );
  });

  it("来源撤权后该来源立即 forbidden，其余来源仍按各自证据读取", async () => {
    const f = requireFixture();
    f.setRevokedBranch("review-audit.queue-read");
    try {
      const revoked = expectTodoSucceeded(await f.todoRead(f.todo, { pageSize: 10 }));
      expect(revoked.sources.reviews).toEqual({ kind: "forbidden" });
      expect(revoked.sources.warnings?.kind).toBe("ready");
      expect(revoked.sources.commands?.kind).toBe("ready");
      expect(revoked.sources.recommendations?.kind).toBe("ready");
      expect(JSON.stringify(revoked.sources.reviews)).not.toContain(f.todoSeeds.pendingReview);

      const reviewHit = f.hits.find((hit) => hit.kind === "review-task");
      if (reviewHit === undefined) throw new TypeError("review hit seed missing");
      const searchRevoked = expectSearchSucceeded(
        await f.searchRead(f.search, reviewHit.keyword, {
          objectType: "review-task",
          pageSize: 10,
        }),
      );
      expect(searchRevoked.sources["review-task"]).toEqual({ kind: "forbidden" });
      expect(searchRevoked.items).toEqual([]);
      expect(searchRevoked.complete).toBe(true);
    } finally {
      f.setRevokedBranch(undefined);
    }

    const restored = expectTodoSucceeded(await f.todoRead(f.todo, { pageSize: 10 }));
    expect(restored.sources.reviews?.kind).toBe("ready");
  });

  it("固定规模 200 次首屏/续页/重试采样：只断言设计上界，不设生产时延目标", async () => {
    const f = requireFixture();

    // 五类搜索各 ≥100 条、四来源各 ≥60 条候选（同刻 Unicode 与未授权行同时在场）。
    await f.seedSearchScale();
    await f.seedTodoScale();

    // 每来源自身至多 pageSize+1 条候选（这里是 51）。
    let sourceScanMax = 0;
    const scanCounts: Partial<Record<SearchObjectTypeV1 | string, number>> = {};
    for (const kind of Object.keys(SEARCH_SOURCE_BY_KIND) as SearchObjectTypeV1[]) {
      const source = SEARCH_SOURCE_BY_KIND[kind];
      const decision = await f.state.c26.c25.postgres.access.authorizeBusinessAction({
        actorId: f.state.managerId,
        projectId: f.state.projectId,
        actions: [...source.actions],
        branch: source.branch,
        invocationId: `search-dock-scan-${kind}`,
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
      });
      const request: SearchSourceRequestV1 = SearchSourceRequestV1Schema.parse({
        queryId: `search-dock-scan-${kind}`,
        projectId: f.state.projectId,
        actorId: f.state.managerId,
        requestedAt: REQUESTED_AT,
        authorization: decision.context,
        keyword: SCALE_KEYWORD,
        objectType: kind,
        asOf: AS_OF,
        pageSize: 50,
      });
      const result: SearchSourceResultV1 = await readSearchSource(f, kind, request);
      expect(result.kind).toBe("ready");
      if (result.kind !== "ready") continue;
      scanCounts[kind] = result.items.length;
      expect(result.items.length).toBeLessThanOrEqual(SOURCE_SCAN_BOUND);
      sourceScanMax = Math.max(sourceScanMax, result.items.length);
    }
    // 五类各自都有 ≥100 条规模行，来源仍只取 pageSize+1=51 条候选。
    expect(scanCounts).toEqual({
      "standardized-risk-record": 51,
      "source-version": 51,
      "warning-response-task": 51,
      "review-task": 51,
      "risk-assessment-record": 51,
    });

    const failing = createSearchReadService({
      searchSources: {
        ...f.searchSources,
        warningTasks: {
          search: async (request) => ({ kind: "failed", error: injectedFailure(request.queryId) }),
        },
      },
      todoSources: f.todoSources,
      authorizeBusinessAction: async (input) =>
        f.state.c26.c25.postgres.access.authorizeBusinessAction(input),
      now: () => new Date(REQUESTED_AT),
    });
    const retrySeed = expectSearchSucceeded(
      await f.searchRead(failing, SCALE_KEYWORD, { pageSize: PAGE_SIZE }),
    );
    const retryCursor = retrySeed.retryCursor;
    if (retryCursor === undefined) throw new TypeError("scale retry cursor missing");

    const searchFirst = expectSearchSucceeded(
      await f.searchRead(f.search, SCALE_KEYWORD, { pageSize: 50 }),
    );
    const searchNextCursor = searchFirst.nextCursor;
    if (searchNextCursor === undefined) throw new TypeError("scale continuation missing");

    const searchFirstSamples: number[] = [];
    const searchNextSamples: number[] = [];
    const searchRetrySamples: number[] = [];
    for (let index = 0; index < ITERATIONS; index += 1) {
      const started = performance.now();
      const first = expectSearchSucceeded(
        await f.searchRead(f.search, SCALE_KEYWORD, { pageSize: 50 }),
      );
      searchFirstSamples.push(performance.now() - started);
      // 合并后一页不超过 pageSize，且远低于五来源候选上界 255。
      expect(first.items.length).toBeLessThanOrEqual(50);
      expect(first.items.length).toBeLessThanOrEqual(SEARCH_CANDIDATE_BOUND);

      const nextStarted = performance.now();
      expectSearchSucceeded(
        await f.searchRead(f.search, SCALE_KEYWORD, {
          pageSize: PAGE_SIZE,
          cursor: searchNextCursor,
        }),
      );
      searchNextSamples.push(performance.now() - nextStarted);

      const retryStarted = performance.now();
      const retry = expectSearchSucceeded(
        await f.searchRead(failing, SCALE_KEYWORD, {
          pageSize: PAGE_SIZE,
          retryCursor,
        }),
      );
      searchRetrySamples.push(performance.now() - retryStarted);
      expect(retry.complete).toBe(false);
      expect(retry.retryCursor).toBe(retryCursor);
    }

    // 四来源各 ≥60 条候选，且每来源一页至多 pageSize 条。
    let todoScanMax = 0;
    const todoScanCounts: Partial<Record<TodoSourceNameV1, number>> = {};
    for (const source of ["reviews", "warnings", "commands", "recommendations"] as const) {
      const result = expectTodoSucceeded(await f.todoRead(f.todo, { source, pageSize: 50 }));
      const status = result.sources[source];
      if (status?.kind !== "ready") throw new TypeError(`${source} must be ready`);
      todoScanCounts[source] = status.items.length;
      expect(status.items.length).toBeLessThanOrEqual(50);
      todoScanMax = Math.max(todoScanMax, status.items.length);
    }
    // 四来源各 ≥60 条候选，因此每来源一页都取满 50 条（建议页可能因候选已决定少一条）。
    expect(todoScanCounts).toEqual({
      reviews: 50,
      warnings: 50,
      commands: 50,
      recommendations: 49,
    });

    const todoFirst = expectTodoSucceeded(
      await f.todoRead(f.todo, { source: "reviews", pageSize: 50 }),
    );
    const reviewsPage = todoFirst.sources.reviews;
    if (reviewsPage === undefined || reviewsPage.kind !== "ready") {
      throw new TypeError("reviews page must be ready");
    }
    const todoNextCursor = reviewsPage.nextCursor;
    if (todoNextCursor === undefined) throw new TypeError("todo continuation missing");

    const failingTodo = createReviewTodoReadService({
      searchSources: f.searchSources,
      todoSources: {
        ...f.todoSources,
        warnings: {
          ...f.todoSources.warnings,
          readTodoWarnings: async (request) => ({
            kind: "failed",
            error: injectedFailure(request.queryId),
          }),
        },
      },
      authorizeBusinessAction: async (input) =>
        f.state.c26.c25.postgres.access.authorizeBusinessAction(input),
      now: () => new Date(REQUESTED_AT),
    });
    const todoRetrySeed = expectTodoSucceeded(
      await f.todoRead(failingTodo, { source: "warnings", pageSize: 20 }),
    );
    expect(todoRetrySeed.sources.warnings?.kind).toBe("unavailable");
    const warningFailure = todoRetrySeed.sources.warnings;
    if (warningFailure?.kind !== "unavailable" || warningFailure.retryCursor === undefined)
      throw new TypeError("todo failure retry cursor missing");

    const todoFirstSamples: number[] = [];
    const todoNextSamples: number[] = [];
    const todoRetrySamples: number[] = [];
    for (let index = 0; index < ITERATIONS; index += 1) {
      const started = performance.now();
      expectTodoSucceeded(await f.todoRead(f.todo, { pageSize: 20 }));
      todoFirstSamples.push(performance.now() - started);

      const nextStarted = performance.now();
      expectTodoSucceeded(
        await f.todoRead(f.todo, {
          source: "reviews",
          pageSize: 50,
          cursor: todoNextCursor,
        }),
      );
      todoNextSamples.push(performance.now() - nextStarted);

      const retryStarted = performance.now();
      const retried = expectTodoSucceeded(
        await f.todoRead(failingTodo, {
          source: "warnings",
          pageSize: 20,
          retryCursor: warningFailure.retryCursor,
        }),
      );
      todoRetrySamples.push(performance.now() - retryStarted);
      // 重试仍停在原位：失败来源保持不可用，不伪装成空页。
      expect(retried.sources.warnings?.kind).toBe("unavailable");
    }

    expect(sourceScanMax).toBeLessThanOrEqual(SOURCE_SCAN_BOUND);
    expect(todoScanMax).toBeLessThanOrEqual(SOURCE_SCAN_BOUND);

    const summary = {
      command: "pnpm exec vitest run packages/adapters/test/workflow/postgres-search-dock.test.ts",
      scale: {
        searchPerKind: SCALE_PER_SEARCH_KIND,
        todoPerSource: SCALE_PER_TODO_SOURCE,
        iterations: ITERATIONS,
      },
      bounds: {
        searchCandidatesMax: SEARCH_CANDIDATE_BOUND,
        sourceScanMax: SOURCE_SCAN_BOUND,
        observedSearchSourceScan: sourceScanMax,
        observedTodoSourceScan: todoScanMax,
      },
      latencyMs: {
        search: {
          first: latency(searchFirstSamples),
          next: latency(searchNextSamples),
          retry: latency(searchRetrySamples),
        },
        todo: {
          first: latency(todoFirstSamples),
          next: latency(todoNextSamples),
          retry: latency(todoRetrySamples),
        },
      },
      bytes: {
        searchFirstPage: Buffer.byteLength(JSON.stringify(searchFirst), "utf8"),
        todoFirstPage: Buffer.byteLength(JSON.stringify(todoFirst), "utf8"),
      },
    };
    // 规模证据只记录事实：应用行上界与 p50/p95，不声明任何未经批准的生产 SLA。
    console.log(`[search-dock-scale] ${JSON.stringify(summary)}`);
    expect(summary.latencyMs.search.first.p50).toBeGreaterThan(0);
    expect(summary.latencyMs.todo.first.p50).toBeGreaterThan(0);
  }, 600_000);
});

const readSearchSource = async (
  fixture: SearchDockFixtureV1,
  kind: SearchObjectTypeV1,
  request: SearchSourceRequestV1,
): Promise<SearchSourceResultV1> => {
  const sources: Record<SearchObjectTypeV1, SearchSourceV1> = {
    "standardized-risk-record": fixture.searchSources.riskRecords,
    "source-version": fixture.searchSources.sourceVersions,
    "warning-response-task": fixture.searchSources.warningTasks,
    "review-task": fixture.searchSources.reviewTasks,
    "risk-assessment-record": fixture.searchSources.assessmentRecords,
  };
  return sources[kind].search(request);
};
