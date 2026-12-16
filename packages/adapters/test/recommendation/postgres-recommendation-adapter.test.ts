import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { ResponseRecommendationSchema } from "@riskflow/contracts/records";
import type { AuthorizationContextV2 } from "@riskflow/contracts/ports";
import type { RecommendationTodoCandidatesInputV1 } from "../../src/recommendation/index.js";
import { MeasureCandidateSetV1Schema, failRecommendation } from "@riskflow/core/recommendation";
import * as recommendationMigration from "../../src/postgres/migrations/warning-response/deliver-response-recommendation/000045_response_recommendation.js";
import {
  readUnitPlacement,
  registerUnitPlacement,
} from "../../src/evaluation-units/unit-placement.js";
import { createPostgresRuntime } from "../../src/postgres/pool.js";
import {
  C27_MEASURE_CATEGORY,
  startRecommendationFixture,
  type RecommendationPostgresFixtureV1,
} from "./fixture.js";

const MEASURE_GR = "measure-grouting";
const MEASURE_SETTLEMENT = "measure-settlement-control";
const validateAuditId = (commandId: string): string =>
  `audit-${commandId}:recommendation-validation`;

let fixture: RecommendationPostgresFixtureV1 | undefined;

const PG_TIMEOUT_MS = 240_000;
/** PostgreSQL 纵向用例统一放宽超时：每次断言都走真实事务与容器。 */
const pgIt = (name: string, body: () => Promise<unknown>): void => {
  void it(name, body, PG_TIMEOUT_MS);
};

describe("C27 处置建议 PostgreSQL 链", () => {
  beforeAll(async () => {
    fixture = await startRecommendationFixture();
  }, 600_000);

  afterEach(() => {
    const state = fixture!;
    state.setCategory(C27_MEASURE_CATEGORY);
    state.setMeasureAvailability("available");
    state.setValidationOverrides(null);
    state.setSiteContextOverrides(null);
  });

  afterAll(async () => {
    await fixture?.close();
  });

  /** 冻结候选 → 运行受限 Agent → 绑定候选：多场景共用的正式前置。 */
  const freezeAndBind = async (input: {
    readonly prefix: string;
    readonly assessments: number;
    readonly selections?: readonly { readonly measureId: string; readonly order: number }[];
    readonly state?: RecommendationPostgresFixtureV1;
  }) => {
    const state = input.state ?? fixture!;
    const opened = await state.openWarnings({
      commandPrefix: `${input.prefix}-open`,
      assessments: input.assessments,
    });
    const query = await state.measureCandidates({
      queryId: `${input.prefix}-query`,
      warningResponseTaskRef: opened.taskRef,
      assessmentRecordRef: opened.assessmentRecordRefs[0]!,
      measureLibraryReleaseRef: state.measureLibraryReleaseRef,
    });
    expect(query.kind === "succeeded" ? "succeeded" : JSON.stringify(query.error)).toBe(
      "succeeded",
    );
    if (query.kind !== "succeeded") throw new Error("C27 test requires a frozen candidate set");
    const queryResultRef = query.result.knowledgeQueryResultRef;
    const agent = await state.runAgent({
      suffix: `${input.prefix}-agent`,
      queryResultRef,
      selections: input.selections ?? [{ measureId: MEASURE_GR, order: 1 }],
    });
    return { opened, queryResultRef, agent };
  };

  pgIt("多预警各自固定原评估规则依据，冲突和撤权不形成正式建议", async () => {
    let mode: "satisfied" | "conflict" | "denied" = "satisfied";
    const reads: { input: unknown; record: unknown; warning: unknown }[] = [];
    const constraints: { input: unknown; record: unknown; warning: unknown; basis: unknown }[] = [];
    // 只合成工程规则窄读；预警、候选、三项校验、C04/C03和正式建议仍走真实实现。
    const ruleBasis: NonNullable<Parameters<typeof startRecommendationFixture>[1]> = {
      readProjectRuleBasis: async (input) => {
        reads.push({
          input: input.inputSnapshotRef,
          record: input.assessmentRecordRef,
          warning: input.warningRecordRef,
        });
        return {
          kind: "governed",
          runRef: {
            kind: "workflow-run",
            reference: {
              entityId: `synthetic-run:${input.assessmentRecordRef!.reference.entityId}`,
              versionId: "7",
            },
          },
          inputSnapshotRef: input.inputSnapshotRef,
          bindings: [
            {
              scopeId: "scope",
              releaseRef: {
                kind: "knowledge-release",
                reference: {
                  entityId: `synthetic-rule:${input.assessmentRecordRef!.reference.entityId}`,
                  versionId: "1",
                },
              },
              documentRef: {
                kind: "content-artifact",
                reference: { entityId: "synthetic-rule-document", versionId: "1" },
              },
            },
          ],
        };
      },
      readProjectRuleConstraints: async (input) => {
        constraints.push({
          warning: input.warningRecordRef,
          input: input.inputSnapshotRef,
          record: input.assessmentRecordRef,
          basis: input.basis,
        });
        if (mode === "denied")
          failRecommendation(
            "recommendation-authorization-required",
            input.assessmentRecordRef!,
            "AUTHORIZATION_DENIED",
          );
        return mode === "satisfied"
          ? []
          : [
              {
                scopeId: "scope",
                releaseRef:
                  input.basis.kind === "governed"
                    ? input.basis.bindings[0]!.releaseRef
                    : {
                        kind: "knowledge-release",
                        reference: { entityId: "unreachable", versionId: "1" },
                      },
                ruleRef: { entityId: "synthetic-candidate-rule", versionId: "2" },
                context: {
                  subject: {
                    kind: "risk-event",
                    riskInput: {
                      kind: "external-risk-event",
                      reference: { entityId: "synthetic-subject", versionId: "1" },
                    },
                  },
                  spatialScopeRef: {
                    kind: "spatial-scope",
                    reference: { entityId: "scope", versionId: "1" },
                  },
                  applicabilitySnapshotRef: {
                    kind: "applicability-metadata-snapshot",
                    reference: { entityId: "synthetic-applicability", versionId: "1" },
                  },
                },
                requirementIds: [],
                status: "violated",
                reasonCodes: [],
                blocksCandidate: true,
              },
            ];
      },
    };
    const state = await startRecommendationFixture("covered", ruleBasis);
    try {
      for (const scenario of ["satisfied", "conflict", "denied"] as const) {
        mode = scenario;
        const { queryResultRef, agent } = await freezeAndBind({
          prefix: `c27-rule-${scenario}`,
          assessments: 2,
          state,
        });
        const row = await state.db
          .selectFrom("business.measure_candidate_queries")
          .select("candidate_set_payload")
          .where("query_result_id", "=", queryResultRef.reference.entityId)
          .executeTakeFirstOrThrow();
        const frozen = MeasureCandidateSetV1Schema.parse(row.candidate_set_payload);
        expect(
          new Set(frozen.warnings.map((warning) => warning.assessmentRecordRef.reference.entityId))
            .size,
        ).toBe(2);
        for (const warning of frozen.warnings) {
          expect(warning.projectRuleBasis).toMatchObject({
            inputSnapshotRef: warning.assessmentInputSnapshotRef,
            runRef: {
              reference: {
                entityId: `synthetic-run:${warning.assessmentRecordRef.reference.entityId}`,
              },
            },
          });
          expect(reads).toContainEqual({
            warning: warning.warningRecordRef,
            input: warning.assessmentInputSnapshotRef,
            record: warning.assessmentRecordRef,
          });
        }
        const before = await state.countRows("response_recommendations");
        const checksBefore = constraints.length;
        const result = await state.validateAndRecord({
          commandId: `c27-rule-${scenario}:record`,
          recommendationCandidateRef: agent.candidateRef!,
          siteContextRef: state.siteContextRef,
        });
        if (scenario === "satisfied") {
          expect(result).toMatchObject({ kind: "succeeded", result: { kind: "recorded" } });
          if (result.kind === "succeeded" && result.result.kind === "recorded") {
            const invocationId = "c27-rule-report-origins";
            const authorization = await state.c26.readAuthorization(invocationId);
            expect(
              await state.adapter.readRuleAssessmentRefs({
                projectId: state.projectId,
                actorId: state.managerId,
                requestedAt: authorization.decidedAt,
                invocationId,
                authorization,
                responseRecommendationRef: result.result.responseRecommendationRef,
              }),
            ).toEqual(frozen.warnings.map((warning) => warning.assessmentRecordRef));
          }
        } else {
          expect(result).toMatchObject(
            scenario === "conflict"
              ? { kind: "succeeded", result: { kind: "candidate" } }
              : { kind: "failed", error: { code: "AUTHORIZATION_DENIED" } },
          );
          expect(await state.countRows("response_recommendations")).toBe(before);
        }
        if (scenario !== "denied")
          for (const warning of frozen.warnings)
            expect(constraints).toContainEqual({
              warning: warning.warningRecordRef,
              input: warning.assessmentInputSnapshotRef,
              record: warning.assessmentRecordRef,
              basis: warning.projectRuleBasis,
            });
        else expect(constraints.slice(checksBefore)).toHaveLength(1);
      }
    } finally {
      await state.close();
    }
  });

  pgIt("多预警冻结同一任务的候选，后续预警归集不改写旧候选集", async () => {
    const state = fixture!;
    const opened = await state.openWarnings({ commandPrefix: "c27-multi-open", assessments: 2 });
    const first = await state.measureCandidates({
      queryId: "c27-multi-query",
      warningResponseTaskRef: opened.taskRef,
      assessmentRecordRef: opened.assessmentRecordRefs[0]!,
      measureLibraryReleaseRef: state.measureLibraryReleaseRef,
    });
    expect(first.kind).toBe("succeeded");
    if (first.kind !== "succeeded") return;
    const queryResultRef = first.result.knowledgeQueryResultRef;
    const row = await state.db
      .selectFrom("business.measure_candidate_queries")
      .selectAll()
      .where("project_id", "=", state.projectId)
      .where("query_result_id", "=", queryResultRef.reference.entityId)
      .executeTakeFirst();
    expect(row?.candidate_count).toBe(1);
    expect(row?.measure_library_release_id).toBe(
      fixture!.measureLibraryReleaseRef.reference.entityId,
    );
    expect(row?.candidate_set_artifact_version_id).toMatch(/^sha256:[0-9a-f]{64}$/u);
    const candidateSet = row?.candidate_set_payload as {
      candidates: {
        measure: { measureId: string };
        triggerTypes: string[];
        warningRecordRefs: { reference: { entityId: string } }[];
      }[];
      warnings: {
        warningRecordRef: { reference: { entityId: string } };
        resolvedTargetIndicatorIds: string[];
        unresolvedTriggerItems: string[];
      }[];
    };
    expect(candidateSet.candidates.map((entry) => entry.measure.measureId)).toEqual([MEASURE_GR]);
    const merged = candidateSet.candidates[0]!;
    expect(merged.triggerTypes).toEqual(["监测指标越限"]);
    expect(candidateSet.warnings.length).toBeGreaterThanOrEqual(2);
    expect(
      candidateSet.warnings.every(
        (warning) =>
          warning.resolvedTargetIndicatorIds.includes("indicator-consequence-1") &&
          warning.unresolvedTriggerItems.length === 0,
      ),
    ).toBe(true);
    const frozenWarningIds = candidateSet.warnings
      .map((entry) => entry.warningRecordRef.reference.entityId)
      .sort();
    const matchedIds = merged.warningRecordRefs.map((ref) => ref.reference.entityId);
    expect(matchedIds.length).toBeGreaterThanOrEqual(2);
    expect(new Set(matchedIds).size).toBe(matchedIds.length);
    expect(matchedIds).toEqual([...matchedIds].sort());
    expect(matchedIds.every((id) => frozenWarningIds.includes(id))).toBe(true);
    expect(frozenWarningIds.every((id) => opened.warningRefs.includes(id))).toBe(true);

    // 后续预警归集到同一任务的新版本，不改变已冻结的旧候选集。
    const appended = await state.openWarnings({
      commandPrefix: "c27-multi-open-2",
      assessments: 1,
      riskInputKey: "c27-multi-open",
    });
    expect(appended.taskRef.reference.entityId).toBe(opened.taskRef.reference.entityId);
    expect(Number(appended.taskRef.reference.versionId)).toBeGreaterThanOrEqual(
      Number(opened.taskRef.reference.versionId),
    );
    const replay = await state.measureCandidates({
      queryId: "c27-multi-query",
      warningResponseTaskRef: opened.taskRef,
      assessmentRecordRef: opened.assessmentRecordRefs[0]!,
      measureLibraryReleaseRef: state.measureLibraryReleaseRef,
    });
    expect(replay.kind).toBe("succeeded");
    if (replay.kind !== "succeeded") return;
    expect(replay.result.knowledgeQueryResultRef).toEqual(queryResultRef);
    expect(await state.countCommandRows("measure_candidate_queries", "c27-multi-query")).toBe(1);

    const changedInput = await state.measureCandidates({
      queryId: "c27-multi-query",
      warningResponseTaskRef: opened.taskRef,
      assessmentRecordRef: opened.assessmentRecordRefs[1]!,
      measureLibraryReleaseRef: state.measureLibraryReleaseRef,
    });
    expect(changedInput.kind === "failed" && changedInput.error.code).toBe("IDEMPOTENCY_CONFLICT");
    expect(await state.countReceiptsForCommand("c27-multi-query")).toBe(1);

    state.setMeasureAvailability("missing");
    try {
      const replay = await state.measureCandidates({
        queryId: "c27-multi-query",
        warningResponseTaskRef: opened.taskRef,
        assessmentRecordRef: opened.assessmentRecordRefs[0]!,
        measureLibraryReleaseRef: state.measureLibraryReleaseRef,
      });
      expect(replay).toEqual(first);
    } finally {
      state.setMeasureAvailability("available");
    }

    const anotherCommand = await state.measureCandidates({
      queryId: "c27-multi-query-2",
      warningResponseTaskRef: opened.taskRef,
      assessmentRecordRef: opened.assessmentRecordRefs[0]!,
    });
    expect(anotherCommand.kind).toBe("succeeded");
    expect(await state.countReceiptsForCommand("c27-multi-query-2")).toBe(1);
    expect(
      await state.countAuditForCommand(
        "knowledge-modeling.measure-candidates",
        "c27-multi-query-2",
      ),
    ).toBe(1);
  });

  pgIt("同一任务的两次评估分别解析自己的字段映射，缺少一份依据时拒绝整组", async () => {
    const state = fixture!;
    const basisRefs = [state.c26.c25.basisRef, await state.c26.c25.variantBasisRef()];
    const opened = await state.openWarnings({
      commandPrefix: "c27-multi-basis",
      assessments: 2,
      basisRefs,
    });
    const query = {
      warningResponseTaskRef: opened.taskRef,
      assessmentRecordRef: opened.assessmentRecordRefs[0]!,
      measureLibraryReleaseRef: state.measureLibraryReleaseRef,
    };
    const result = await state.measureCandidates({ ...query, queryId: "c27-multi-basis-query" });
    expect(result.kind, JSON.stringify(result)).toBe("succeeded");
    if (result.kind !== "succeeded") return;
    const row = await state.db
      .selectFrom("business.measure_candidate_queries")
      .select("candidate_set_payload")
      .where("project_id", "=", state.projectId)
      .where("query_result_id", "=", result.result.knowledgeQueryResultRef.reference.entityId)
      .executeTakeFirstOrThrow();
    const set = MeasureCandidateSetV1Schema.parse(row.candidate_set_payload);
    for (const [index, record] of opened.assessmentRecordRefs.entries()) {
      const warnings = set.warnings.filter(
        (warning) => warning.assessmentRecordRef.reference.entityId === record.reference.entityId,
      );
      expect(warnings.length).toBeGreaterThan(0);
      for (const warning of warnings) {
        expect(warning.assessmentBasis?.basisReleaseSetRef).toEqual(basisRefs[index]);
        expect(warning.resolvedTargetIndicatorIds).toEqual(
          [["indicator-consequence-1"], ["indicator-possibility-2"]][index],
        );
        expect(warning.unresolvedTriggerItems).toEqual([]);
      }
    }
    state.setMeasureAvailability("primary-only");
    const queryId = "c27-multi-basis-unavailable";
    const denied = await state.measureCandidates({ ...query, queryId });
    expect(denied).toMatchObject({
      kind: "failed",
      error: { code: "BUSINESS_BLOCKED", blockerKind: "measure-candidates-unavailable" },
    });
    expect(await state.countCommandRows("measure_candidate_queries", queryId)).toBe(0);
  });

  pgIt("检查点候选证明只接受当前权限与精确工程、版本、父运行归属且不写事实", async () => {
    const state = fixture!;
    const { agent } = await freezeAndBind({ prefix: "c27-checkpoint-proof", assessments: 1 });
    const candidateRef = agent.candidateRef!;
    const candidate = await state.candidatePayload(candidateRef);
    const invocationId = "c27-checkpoint-proof-read";
    const authorization = await state.c26.readAuthorization(invocationId);
    const input = {
      projectId: state.projectId,
      actorId: state.managerId,
      requestedAt: authorization.decidedAt,
      invocationId,
      authorization,
      recommendationCandidateRef: candidateRef,
      parentRunRef: candidate.parentRunRef,
    };
    const receiptsBefore = await state.openReceiptCount();
    const candidatesBefore = await state.countRows("recommendation_candidates");
    const auditBefore = await state.countAudit("warning-response.create-candidate");
    expect(await state.adapter.verifyRecommendationCandidateReference(input)).toBe(true);
    for (const invalid of [
      { projectId: "other-project" },
      { actorId: "other-actor" },
      { authorization: { ...authorization, grantedActions: [] } },
      {
        recommendationCandidateRef: {
          ...candidateRef,
          reference: { ...candidateRef.reference, versionId: "other-version" },
        },
      },
      {
        recommendationCandidateRef: {
          ...candidateRef,
          reference: { ...candidateRef.reference, entityId: "missing-candidate" },
        },
      },
      {
        parentRunRef: {
          ...candidate.parentRunRef,
          reference: { ...candidate.parentRunRef.reference, versionId: "other-version" },
        },
      },
    ]) {
      expect(
        await state.adapter.verifyRecommendationCandidateReference({ ...input, ...invalid }),
      ).toBe(false);
    }
    const restrictedId = "c27-checkpoint-proof-restricted";
    const restrictedAuthorization = await state.c26.restrictedReadAuthorization(restrictedId, [
      {
        kind: "spatial-scope",
        reference: { entityId: "scope-c27-restricted", versionId: "scope-c27-restricted-r1" },
      },
    ]);
    expect(
      await state.adapter.verifyRecommendationCandidateReference({
        ...input,
        invocationId: restrictedId,
        authorization: restrictedAuthorization,
      }),
    ).toBe(false);
    expect(await state.openReceiptCount()).toBe(receiptsBefore);
    expect(await state.countRows("recommendation_candidates")).toBe(candidatesBefore);
    expect(await state.countAudit("warning-response.create-candidate")).toBe(auditBefore);
  });

  pgIt("不合格来源不能进入候选，无合格措施时结构化阻塞", async () => {
    const state = fixture!;
    const baseline = await state.countRows("measure_candidate_queries");
    const opened = await state.openWarnings({ commandPrefix: "c27-source-open", assessments: 1 });
    const frozen = await state.measureCandidates({
      queryId: "c27-source-query",
      warningResponseTaskRef: opened.taskRef,
      assessmentRecordRef: opened.assessmentRecordRefs[0]!,
      measureLibraryReleaseRef: state.measureLibraryReleaseRef,
    });
    expect(frozen.kind).toBe("succeeded");
    const row = await state.db
      .selectFrom("business.measure_candidate_queries")
      .selectAll()
      .where("project_id", "=", state.projectId)
      .executeTakeFirst();
    const candidateSet = row?.candidate_set_payload as {
      candidates: { measure: { measureId: string } }[];
      applicableRuleSetRef: { entityId: string };
    };
    // 其它类别、未发布与不满足适用性的措施被排除，不从风险文案或外部事件键推断类别。
    expect(candidateSet.candidates.map((entry) => entry.measure.measureId)).toEqual([MEASURE_GR]);
    expect(candidateSet.applicableRuleSetRef.entityId).toBe("release-set-applicable-rule-set");

    state.setCategory("盾构姿态超限");
    const empty = await state.measureCandidates({
      queryId: "c27-source-empty",
      warningResponseTaskRef: opened.taskRef,
      assessmentRecordRef: opened.assessmentRecordRefs[0]!,
      measureLibraryReleaseRef: state.measureLibraryReleaseRef,
    });
    expect(empty.kind === "failed" && empty.error.code).toBe("BUSINESS_BLOCKED");
    expect(
      empty.kind === "failed" && empty.error.code === "BUSINESS_BLOCKED"
        ? empty.error.blockerKind
        : "",
    ).toBe("measure-candidates-empty");

    state.setCategory(undefined);
    const unbound = await state.measureCandidates({
      queryId: "c27-source-unbound",
      warningResponseTaskRef: opened.taskRef,
      assessmentRecordRef: opened.assessmentRecordRefs[0]!,
      measureLibraryReleaseRef: state.measureLibraryReleaseRef,
    });
    expect(unbound.kind === "failed" && unbound.error.code).toBe("BUSINESS_BLOCKED");

    state.setCategory(C27_MEASURE_CATEGORY);
    state.setMeasureAvailability("missing");
    const unavailable = await state.measureCandidates({
      queryId: "c27-source-unavailable",
      warningResponseTaskRef: opened.taskRef,
      assessmentRecordRef: opened.assessmentRecordRefs[0]!,
      measureLibraryReleaseRef: state.measureLibraryReleaseRef,
    });
    expect(unavailable.kind === "failed" && unavailable.error.code).toBe("BUSINESS_BLOCKED");
    expect(await state.countRows("measure_candidate_queries")).toBe(baseline + 1);
  });

  pgIt("合法组合成为建议候选，越界增量被逐项拒绝", async () => {
    const state = fixture!;
    const { opened, queryResultRef, agent } = await freezeAndBind({
      prefix: "c27-agent-ok",
      assessments: 1,
    });
    expect(agent.validation.disposition).toBe("accepted");
    expect(agent.validation.validationArtifactRef.reference.versionId).toMatch(
      /^sha256:[0-9a-f]{64}$/u,
    );
    expect(agent.candidateRef?.kind).toBe("recommendation-candidate");
    const candidateRow = await state.db
      .selectFrom("business.recommendation_candidates")
      .selectAll()
      .where("project_id", "=", state.projectId)
      .where("candidate_id", "=", agent.candidateRef!.reference.entityId)
      .executeTakeFirst();
    expect(candidateRow?.warning_response_task_id).toBe(opened.taskRef.reference.entityId);
    expect(candidateRow?.query_result_id).toBe(queryResultRef.reference.entityId);
    expect(candidateRow?.agent_task_type).toBe("response-recommendation");
    expect(candidateRow?.parent_run_id).toBe("c27-agent-run");
    const task = await state.taskSnapshot(agent.taskRef);
    expect(task?.state.status).toBe("completed");
    expect(await state.countCandidatesForTask(opened.taskRef.reference.entityId)).toBe(1);
    expect(await state.countCommandRows("response_recommendations", "c27-agent-ok-open-0")).toBe(0);

    const rejected = await freezeAndBind({
      prefix: "c27-agent-reject",
      assessments: 1,
      selections: [{ measureId: MEASURE_SETTLEMENT, order: 1 }],
    });
    expect(rejected.agent.validation.disposition).toBe("rejected");
    expect(rejected.agent.validation.rejectionClass).toBe("repairable");
    expect(rejected.agent.validation.items[0]?.reasonCode).toBe(
      "measure-outside-frozen-candidates",
    );
    expect(rejected.agent.candidateRef).toBeUndefined();
    const rejectedTask = await state.taskSnapshot(rejected.agent.taskRef);
    expect(rejectedTask?.state.status).not.toBe("completed");
    expect(await state.countCandidatesForTask(rejected.agent.taskRef.reference.entityId)).toBe(0);
    expect(
      await state.countCommandRows("response_recommendations", "c27-agent-reject-open-0"),
    ).toBe(0);
  });

  pgIt("create-candidate 只绑定精确冻结结果并保持幂等", async () => {
    const state = fixture!;
    const { opened, queryResultRef, agent } = await freezeAndBind({
      prefix: "c27-bind",
      assessments: 1,
    });
    const bound = await state.createCandidate({
      commandId: "c27-bind-command",
      warningResponseTaskRef: opened.taskRef,
      measureCandidateQueryResultRef: queryResultRef,
      agentTaskResultRef: agent.agentResultRef!,
      responseGenerationPolicyRef: state.generationPolicyRef,
    });
    expect(bound.kind).toBe("succeeded");
    if (bound.kind !== "succeeded") return;
    expect(bound.result.kind).toBe("candidate");
    const candidateRef =
      bound.result.kind === "candidate" ? bound.result.recommendationCandidateRef : undefined;
    expect(candidateRef).toEqual(agent.candidateRef);

    const replay = await state.createCandidate({
      commandId: "c27-bind-command",
      warningResponseTaskRef: opened.taskRef,
      measureCandidateQueryResultRef: queryResultRef,
      agentTaskResultRef: agent.agentResultRef!,
      responseGenerationPolicyRef: state.generationPolicyRef,
    });
    expect(replay).toEqual(bound);
    expect(await state.countCandidatesForTask(opened.taskRef.reference.entityId)).toBe(1);
    expect(
      await state.countAuditForCommand("warning-response.create-candidate", "c27-bind-command"),
    ).toBe(1);
    expect(await state.countReceiptsForCommand("c27-bind-command")).toBe(1);
  });

  pgIt("建议候选继承已登记任务单元并拒绝冲突单元", async () => {
    const state = fixture!;
    const { opened, queryResultRef, agent } = await freezeAndBind({
      prefix: "c27-unit-placement",
      assessments: 1,
    });
    const unit = state.evaluationUnitRef;
    await state.db.transaction().execute((transaction) =>
      registerUnitPlacement(transaction, {
        projectId: state.projectId,
        fact: {
          factKind: opened.taskRef.kind,
          entityId: opened.taskRef.reference.entityId,
          versionId: opened.taskRef.reference.versionId,
        },
        unit,
        commandId: "c27-unit-placement-source",
      }),
    );
    const conflictingUnit = {
      ...unit,
      engineeringProcessRef: {
        ...unit.engineeringProcessRef,
        reference: { ...unit.engineeringProcessRef.reference, entityId: "other-process" },
      },
    };
    const conflict = await state.createCandidate({
      commandId: "c27-unit-placement-conflict",
      unit: conflictingUnit,
      warningResponseTaskRef: opened.taskRef,
      measureCandidateQueryResultRef: queryResultRef,
      agentTaskResultRef: agent.agentResultRef!,
      responseGenerationPolicyRef: state.generationPolicyRef,
    });
    expect(conflict.kind).toBe("failed");

    const inherited = await state.createCandidate({
      commandId: "c27-unit-placement-inherit",
      warningResponseTaskRef: opened.taskRef,
      measureCandidateQueryResultRef: queryResultRef,
      agentTaskResultRef: agent.agentResultRef!,
      responseGenerationPolicyRef: state.generationPolicyRef,
    });
    expect(inherited.kind).toBe("succeeded");
    if (inherited.kind !== "succeeded" || inherited.result.kind !== "candidate") return;
    expect(
      await readUnitPlacement(state.db, state.projectId, {
        factKind: inherited.result.recommendationCandidateRef.kind,
        entityId: inherited.result.recommendationCandidateRef.reference.entityId,
        versionId: inherited.result.recommendationCandidateRef.reference.versionId,
      }),
    ).toEqual(unit);
  });

  pgIt("真实 submit-recommendation 固定候选理由与单元，重复提交返回同一待审提交", async () => {
    const state = fixture!;
    const { opened, queryResultRef, agent } = await freezeAndBind({
      prefix: "c27-submit",
      assessments: 1,
    });
    const unit = state.evaluationUnitRef;
    const bound = await state.createCandidate({
      commandId: "c27-submit-bind",
      unit,
      warningResponseTaskRef: opened.taskRef,
      measureCandidateQueryResultRef: queryResultRef,
      agentTaskResultRef: agent.agentResultRef!,
      responseGenerationPolicyRef: state.generationPolicyRef,
    });
    expect(bound.kind).toBe("succeeded");
    if (bound.kind !== "succeeded" || bound.result.kind !== "candidate") return;
    const candidateRef = bound.result.recommendationCandidateRef;
    state.setSiteContextOverrides({ availableResources: [] });
    const unavailable = await state.validateAndRecord({
      commandId: "c27-submit-no-resources",
      recommendationCandidateRef: candidateRef,
      responseValidationPolicyRef: state.validationPolicyRef,
      siteContextRef: { entityId: "c27-understaffed", versionId: "1" },
    });
    expect(unavailable).toMatchObject({ kind: "succeeded", result: { kind: "candidate" } });
    state.setSiteContextOverrides(null);
    const recorded = await state.validateAndRecord({
      commandId: "c27-submit-validation",
      recommendationCandidateRef: candidateRef,
      responseValidationPolicyRef: state.validationPolicyRef,
      siteContextRef: state.siteContextRef,
    });
    expect(recorded.kind).toBe("succeeded");
    if (recorded.kind !== "succeeded" || recorded.result.kind !== "recorded") return;

    const reason = "现场已核对措施和作业窗口，提交审批。";
    const submitted = await state.submitRecommendation({
      commandId: "c27-submit-command",
      recommendationCandidateRef: candidateRef,
      reason,
      unit,
    });
    expect(submitted.kind).toBe("succeeded");
    if (submitted.kind !== "succeeded" || submitted.result.kind !== "submitted") return;
    const approvalSubmissionRef = submitted.result.approvalSubmissionRef;
    const prematureClose = await state.c26.adapter.closeTask(
      await state.c26.closeTaskCommand({
        commandId: "c27-close-before-decision",
        warningResponseTaskRef: opened.taskRef,
      }),
    );
    expect(prematureClose).toMatchObject({ kind: "failed", error: { code: "BUSINESS_BLOCKED" } });
    const submission = await state.db
      .selectFrom("business.approval_submissions")
      .select(["submission_reason", "target_ref", "status"])
      .where("project_id", "=", state.projectId)
      .where("approval_submission_id", "=", approvalSubmissionRef.reference.entityId)
      .where("version_id", "=", approvalSubmissionRef.reference.versionId)
      .executeTakeFirst();
    expect(submission).toMatchObject({
      submission_reason: reason,
      status: "submitted",
      target_ref: candidateRef,
    });

    const placementFor = (factKind: string, entityId: string, versionId: string) =>
      state.db
        .selectFrom("business.evaluation_unit_placements")
        .selectAll()
        .where("project_id", "=", state.projectId)
        .where("fact_kind", "=", factKind)
        .where("fact_entity_id", "=", entityId)
        .where("fact_version_id", "=", versionId)
        .executeTakeFirst();
    const [candidatePlacement, approvalPlacement] = await Promise.all([
      placementFor(
        "recommendation-candidate",
        candidateRef.reference.entityId,
        candidateRef.reference.versionId,
      ),
      placementFor(
        "approval-submission",
        approvalSubmissionRef.reference.entityId,
        approvalSubmissionRef.reference.versionId,
      ),
    ]);
    expect(
      [candidatePlacement, approvalPlacement].map((row) =>
        row === undefined
          ? undefined
          : {
              factKind: row.fact_kind,
              factEntityId: row.fact_entity_id,
              factVersionId: row.fact_version_id,
              businessSpatialScopeEntityId: row.business_spatial_scope_entity_id,
              businessSpatialScopeVersionId: row.business_spatial_scope_version_id,
              engineeringProcessEntityId: row.engineering_process_entity_id,
              engineeringProcessVersionId: row.engineering_process_version_id,
            },
      ),
    ).toEqual(
      expect.arrayContaining([
        {
          factKind: "recommendation-candidate",
          factEntityId: candidateRef.reference.entityId,
          factVersionId: candidateRef.reference.versionId,
          businessSpatialScopeEntityId: unit.businessSpatialScopeRef.reference.entityId,
          businessSpatialScopeVersionId: unit.businessSpatialScopeRef.reference.versionId,
          engineeringProcessEntityId: unit.engineeringProcessRef.reference.entityId,
          engineeringProcessVersionId: unit.engineeringProcessRef.reference.versionId,
        },
        {
          factKind: "approval-submission",
          factEntityId: approvalSubmissionRef.reference.entityId,
          factVersionId: approvalSubmissionRef.reference.versionId,
          businessSpatialScopeEntityId: unit.businessSpatialScopeRef.reference.entityId,
          businessSpatialScopeVersionId: unit.businessSpatialScopeRef.reference.versionId,
          engineeringProcessEntityId: unit.engineeringProcessRef.reference.entityId,
          engineeringProcessVersionId: unit.engineeringProcessRef.reference.versionId,
        },
      ]),
    );

    const repeated = await state.submitRecommendation({
      commandId: "c27-submit-replay",
      recommendationCandidateRef: candidateRef,
      reason,
      unit,
    });
    expect(repeated).toMatchObject({
      kind: "succeeded",
      result: { kind: "submitted", approvalSubmissionRef },
    });
    const conflictingReason = await state.submitRecommendation({
      commandId: "c27-submit-conflicting-reason",
      recommendationCandidateRef: candidateRef,
      reason: "对同一待审候选替换原提交理由。",
      unit,
    });
    expect(conflictingReason).toMatchObject({ kind: "failed", error: { code: "STALE_VERSION" } });
  });

  pgIt("create-candidate 拒绝错配、过期与失败结果", async () => {
    const state = fixture!;
    const before = await state.countRows("response_recommendations");
    const { opened, queryResultRef, agent } = await freezeAndBind({
      prefix: "c27-mismatch",
      assessments: 1,
    });
    const other = await freezeAndBind({ prefix: "c27-mismatch-other", assessments: 1 });
    const stalePolicy = await state.createCandidate({
      commandId: "c27-mismatch-policy",
      warningResponseTaskRef: opened.taskRef,
      measureCandidateQueryResultRef: queryResultRef,
      agentTaskResultRef: agent.agentResultRef!,
      responseGenerationPolicyRef: { entityId: "response-generation-policy", versionId: "9" },
    });
    expect(stalePolicy.kind === "failed" && stalePolicy.error.code).toBe("STALE_VERSION");

    const otherTask = await state.createCandidate({
      commandId: "c27-mismatch-task",
      warningResponseTaskRef: other.opened.taskRef,
      measureCandidateQueryResultRef: queryResultRef,
      agentTaskResultRef: agent.agentResultRef!,
      responseGenerationPolicyRef: state.generationPolicyRef,
    });
    expect(otherTask.kind === "failed" && otherTask.error.code).toBe("STALE_VERSION");

    const fabricated = {
      ...agent.agentResultRef!,
      reference: { entityId: "agent-result-fabricated", versionId: "1" },
    };
    const forged = await state.createCandidate({
      commandId: "c27-mismatch-result",
      warningResponseTaskRef: opened.taskRef,
      measureCandidateQueryResultRef: queryResultRef,
      agentTaskResultRef: fabricated,
      responseGenerationPolicyRef: state.generationPolicyRef,
    });
    expect(forged.kind === "failed" && forged.error.code).toBe("STALE_VERSION");

    const failedQuery = await state.measureCandidates({
      queryId: "c27-mismatch-failed-query",
      warningResponseTaskRef: opened.taskRef,
      assessmentRecordRef: opened.assessmentRecordRefs[0]!,
      measureLibraryReleaseRef: state.measureLibraryReleaseRef,
    });
    expect(failedQuery.kind).toBe("succeeded");
    if (failedQuery.kind !== "succeeded") return;
    const failedTaskRef = await state.failAgent({
      suffix: "c27-mismatch-failed",
      queryResultRef: failedQuery.result.knowledgeQueryResultRef,
    });
    const failedSnapshot = await state.taskSnapshot(failedTaskRef);
    expect(failedSnapshot?.state.status).toBe("terminal-failure");
    expect(failedSnapshot?.state.error?.code).toBe("AGENT_BUDGET_EXHAUSTED");
    expect(await state.countCandidatesForTask(failedTaskRef.reference.entityId)).toBe(0);
    expect(await state.countCandidatesForTask(opened.taskRef.reference.entityId)).toBe(1);
    expect(
      await state.countCommandRows("recommendation_candidates", "c27-mismatch-failed-command"),
    ).toBe(0);
    expect(await state.countRows("response_recommendations")).toBe(before);
  });

  pgIt("三项均通过时正式建议入库并可重放", async () => {
    const state = fixture!;
    const { agent, opened } = await freezeAndBind({ prefix: "c27-record", assessments: 1 });
    const recorded = await state.validateAndRecord({
      commandId: "c27-record-command",
      recommendationCandidateRef: agent.candidateRef!,
      responseValidationPolicyRef: state.validationPolicyRef,
      siteContextRef: state.siteContextRef,
    });
    expect(recorded.kind).toBe("succeeded");
    if (recorded.kind !== "succeeded" || recorded.result.kind !== "recorded") return;
    const recommendationRef = recorded.result.responseRecommendationRef;
    const row = await state.db
      .selectFrom("business.response_recommendations")
      .selectAll()
      .where("project_id", "=", state.projectId)
      .where("recommendation_id", "=", recommendationRef.reference.entityId)
      .executeTakeFirst();
    expect(row?.review_status).toBe("pending");
    expect(row?.measure_library_release_id).toBe(
      fixture!.measureLibraryReleaseRef.reference.entityId,
    );
    expect(row?.validation_policy_entity_id).toBe("response-validation-policy");
    expect(row?.site_context_entity_id).toBe("site-context-c27");
    const record = ResponseRecommendationSchema.parse(row?.record_payload);
    expect(record.measureItems.map((item) => item.measureId)).toEqual([MEASURE_GR]);
    expect(record.implementationOrder).toEqual([MEASURE_GR]);
    expect(record.resourceRequirements).toEqual(["grouting-materials"]);
    expect(record.targetIndicators).toEqual([
      { indicatorItem: "indicator-consequence-1", targetValue: 5 },
    ]);
    expect(record.triggerConsistencyValidation).toEqual({ passed: true, issues: [] });
    expect(record.standardsComplianceValidation).toEqual({ passed: true, issues: [] });
    expect(record.siteFeasibilityValidation).toEqual({ passed: true, issues: [] });
    expect(record.reviewStatus).toBe("pending");

    const validation = await state.db
      .selectFrom("business.recommendation_validations")
      .selectAll()
      .where("project_id", "=", state.projectId)
      .where("validation_id", "=", row!.validation_id)
      .where("version_id", "=", row!.validation_version_id)
      .executeTakeFirst();
    expect(validation?.trigger_consistency_passed).toBe(true);
    expect(validation?.standards_compliance_passed).toBe(true);
    expect(validation?.site_feasibility_passed).toBe(true);
    expect(validation?.review_task_id).toBeNull();
    expect(validation?.evidence_artifact_version_id).toMatch(/^sha256:[0-9a-f]{64}$/u);

    const replay = await state.validateAndRecord({
      commandId: "c27-record-command",
      recommendationCandidateRef: agent.candidateRef!,
      responseValidationPolicyRef: state.validationPolicyRef,
      siteContextRef: state.siteContextRef,
    });
    expect(replay).toEqual(recorded);
    expect(await state.countCommandRows("recommendation_validations", "c27-record-command")).toBe(
      1,
    );
    expect(await state.countCommandRows("response_recommendations", "c27-record-command")).toBe(1);
    expect(
      await state.countAuditForCommand(
        "warning-response.validate-and-record",
        "c27-record-command",
      ),
    ).toBe(1);

    // 构造子区段中的存量记录，使用真实 C26/C27 组合和 C06 父区段授权。
    const childScopeId = "scope-c27-restricted";
    const pool = state.c26.c25.postgres.postgres.adminPool;
    const recommendationId = recommendationRef.reference.entityId;
    const taskRef = opened.taskRef;
    const adapter = state.c26.withOwningReaders({ recommendations: state.adapter });
    const setScope = async (scopeId: string) => {
      await pool.query(
        "UPDATE business.response_recommendations SET spatial_scope_entity_id = $1 WHERE project_id = $2 AND recommendation_id = $3",
        [scopeId, state.projectId, recommendationId],
      );
      await pool.query(
        "UPDATE business.warning_response_tasks SET spatial_scope_entity_id = $1 WHERE project_id = $2 AND task_id = $3",
        [scopeId, state.projectId, taskRef.reference.entityId],
      );
    };
    const read = async (payload: Record<string, unknown>, restricted = false) => {
      const queryId = `c27-workspace-${payload.operation}-${restricted}`;
      const authorization = restricted
        ? await state.c26.restrictedReadAuthorization(queryId, [state.c26.restrictedScopeRef])
        : await state.c26.readAuthorization(queryId);
      return adapter.read({
        kind: "read",
        queryId,
        projectId: state.projectId,
        actorId: state.managerId,
        requestedAt: authorization.decidedAt,
        authorization,
        payload,
      });
    };
    const readBody = {
      operation: "recommendation-read",
      responseRecommendationRef: recommendationRef,
    };
    const locate = { operation: "locate-record", recordRef: recommendationRef };
    try {
      await setScope(childScopeId);
      expect(await read(readBody)).toMatchObject({
        kind: "succeeded",
        result: { responseRecommendationRef: recommendationRef, taskRef },
      });
      expect(await read(locate)).toMatchObject({
        kind: "succeeded",
        result: { location: { kind: "task", taskRef } },
      });
      expect(await read(readBody, true)).toMatchObject({ kind: "failed" });
      expect(await read(locate, true)).toMatchObject({ kind: "failed" });
    } finally {
      await setScope(state.c26.c25.businessSpatialScopeRef.reference.entityId);
    }
  });

  pgIt("冻结映射缺失或措施未覆盖已解析指标时只保留失败候选", async () => {
    for (const variant of ["missing-mapping", "uncovered-target"] as const) {
      const state = await startRecommendationFixture(variant);
      try {
        const { opened, agent } = await freezeAndBind({
          prefix: `c27-trigger-${variant}`,
          assessments: 1,
          state,
        });
        const result = await state.validateAndRecord({
          commandId: `c27-trigger-${variant}-validate`,
          recommendationCandidateRef: agent.candidateRef!,
          responseValidationPolicyRef: state.validationPolicyRef,
          siteContextRef: state.siteContextRef,
        });
        expect(result.kind === "succeeded" && result.result.kind).toBe("candidate");
        const row = await state.db
          .selectFrom("business.recommendation_validations")
          .selectAll()
          .where("candidate_id", "=", agent.candidateRef!.reference.entityId)
          .executeTakeFirst();
        expect(row?.trigger_consistency_passed).toBe(false);
        expect(row?.standards_compliance_passed).toBe(true);
        expect(row?.site_feasibility_passed).toBe(true);
        expect(row?.review_task_id).toBeNull();
        const queryId = `c27-trigger-${variant}-relations`;
        const authorization = await state.c26.readAuthorization(queryId);
        const reader = state.c26.withOwningReaders({ recommendations: state.adapter });
        const page = await reader.read({
          kind: "read",
          queryId,
          projectId: state.projectId,
          actorId: state.managerId,
          requestedAt: authorization.decidedAt,
          authorization,
          payload: {
            operation: "task-relations",
            warningResponseTaskRef: opened.taskRef,
            relationKind: "recommendation",
          },
        });
        expect(page).toMatchObject({
          kind: "succeeded",
          result: {
            relations: {
              refs: [],
              failedValidation: {
                triggerConsistency: false,
                standardsCompliance: true,
                siteFeasibility: true,
              },
            },
          },
        });
        const evidence = row?.validation_payload as {
          diagnostics: { reasonCode: string }[];
        };
        expect(
          evidence.diagnostics.some(
            (entry) =>
              entry.reasonCode ===
              (variant === "missing-mapping"
                ? "trigger-mapping-unavailable"
                : "trigger-indicator-uncovered"),
          ),
        ).toBe(true);
        expect(await state.countRows("response_recommendations")).toBe(0);
      } finally {
        await state.close();
      }
    }
  });

  pgIt("任一项失败或依据缺失时保留失败快照且不能提交采纳", async () => {
    const state = fixture!;
    const missingTarget = await freezeAndBind({ prefix: "c27-fail-trigger", assessments: 1 });
    state.setValidationOverrides({
      targetIndicators: [{ indicatorItem: "indicator-possibility-2", targetValue: 5 }],
    });
    const triggerRejected = await state.validateAndRecord({
      commandId: "c27-fail-trigger-command",
      recommendationCandidateRef: missingTarget.agent.candidateRef!,
      responseValidationPolicyRef: state.validationPolicyRef,
      siteContextRef: state.siteContextRef,
    });
    expect(triggerRejected.kind).toBe("succeeded");
    if (triggerRejected.kind !== "succeeded") return;
    expect(triggerRejected.result).toEqual({
      kind: "candidate",
      recommendationCandidateRef: missingTarget.agent.candidateRef,
    });
    expect(
      await state.submitRecommendation({
        commandId: "c27-submit-invalid-candidate",
        recommendationCandidateRef: missingTarget.agent.candidateRef!,
        reason: "验证失败候选不能提交采纳",
        unit: state.evaluationUnitRef,
      }),
    ).toMatchObject({ kind: "failed", error: { code: "BUSINESS_BLOCKED" } });
    const triggerValidation = await state.db
      .selectFrom("business.recommendation_validations")
      .selectAll()
      .where("project_id", "=", state.projectId)
      .where("candidate_id", "=", missingTarget.agent.candidateRef!.reference.entityId)
      .executeTakeFirst();
    expect(triggerValidation?.trigger_consistency_passed).toBe(false);
    expect(triggerValidation?.standards_compliance_passed).toBe(true);
    expect(triggerValidation?.site_feasibility_passed).toBe(true);
    expect(triggerValidation?.review_task_id).toBeNull();
    expect(
      await state.countCommandRows("response_recommendations", "c27-fail-trigger-command"),
    ).toBe(0);

    // 审计冲突回滚后，同键重试只写一次校验事实。
    const auditConflict = validateAuditId("c27-fail-retry-command");
    const retried = await freezeAndBind({ prefix: "c27-fail-retry", assessments: 1 });
    state.setValidationOverrides({
      reviewedStandardEvidence: [],
    });
    await state.preinsertAuditConflict(auditConflict);
    const broken = await state.validateAndRecord({
      commandId: "c27-fail-retry-command",
      recommendationCandidateRef: retried.agent.candidateRef!,
      responseValidationPolicyRef: state.validationPolicyRef,
      siteContextRef: state.siteContextRef,
    });
    expect(broken.kind).toBe("failed");
    expect(
      await state.countCommandRows("recommendation_validations", "c27-fail-retry-command"),
    ).toBe(0);
    await state.clearAuditConflict(auditConflict);
    const retry = await state.validateAndRecord({
      commandId: "c27-fail-retry-command",
      recommendationCandidateRef: retried.agent.candidateRef!,
      responseValidationPolicyRef: state.validationPolicyRef,
      siteContextRef: state.siteContextRef,
    });
    expect(retry).toMatchObject({
      kind: "succeeded",
      result: { kind: "candidate", recommendationCandidateRef: retried.agent.candidateRef },
    });
    const retriedRow = await state.db
      .selectFrom("business.recommendation_validations")
      .selectAll()
      .where("project_id", "=", state.projectId)
      .where("candidate_id", "=", retried.agent.candidateRef!.reference.entityId)
      .executeTakeFirst();
    expect(retriedRow?.standards_compliance_passed).toBe(false);
    expect(retriedRow?.review_task_id).toBeNull();
    expect(await state.countReviewTasks(retried.agent.candidateRef!.reference.entityId)).toBe(0);
    expect(
      await state.countCommandRows("recommendation_validations", "c27-fail-retry-command"),
    ).toBe(1);
    expect(await state.countCommandRows("response_recommendations", "c27-fail-retry-command")).toBe(
      0,
    );

    // 现场资源与工序依据不足同样保留候选。
    const siteFailed = await freezeAndBind({ prefix: "c27-fail-site", assessments: 1 });
    state.setSiteContextOverrides({ availableResources: [], processStatus: "已完工" });
    const siteRejected = await state.validateAndRecord({
      commandId: "c27-fail-site-command",
      recommendationCandidateRef: siteFailed.agent.candidateRef!,
      responseValidationPolicyRef: state.validationPolicyRef,
      siteContextRef: state.siteContextRef,
    });
    expect(siteRejected.kind === "succeeded" && siteRejected.result.kind).toBe("candidate");
    const siteValidation = await state.db
      .selectFrom("business.recommendation_validations")
      .selectAll()
      .where("project_id", "=", state.projectId)
      .where("candidate_id", "=", siteFailed.agent.candidateRef!.reference.entityId)
      .executeTakeFirst();
    expect(siteValidation?.site_feasibility_passed).toBe(false);
    expect(
      await state.countCommandRows("recommendation_validations", "c27-fail-site-command"),
    ).toBe(1);
    expect(await state.countCommandRows("response_recommendations", "c27-fail-site-command")).toBe(
      0,
    );
  });

  pgIt("不完整或过期候选不冒充正式建议", async () => {
    const state = fixture!;
    const { agent } = await freezeAndBind({ prefix: "c27-immutable", assessments: 1 });
    const stalePolicy = await state.validateAndRecord({
      commandId: "c27-immutable-policy",
      recommendationCandidateRef: agent.candidateRef!,
      responseValidationPolicyRef: { entityId: "response-validation-policy", versionId: "9" },
      siteContextRef: state.siteContextRef,
    });
    expect(stalePolicy.kind === "failed" && stalePolicy.error.code).toBe("STALE_VERSION");
    const unknownCandidate = await state.validateAndRecord({
      commandId: "c27-immutable-unknown",
      recommendationCandidateRef: {
        kind: "recommendation-candidate",
        reference: { entityId: "recommendation-candidate-absent", versionId: "1" },
      },
      responseValidationPolicyRef: state.validationPolicyRef,
      siteContextRef: state.siteContextRef,
    });
    expect(unknownCandidate.kind === "failed" && unknownCandidate.error.code).toBe(
      "AUTHORIZATION_DENIED",
    );
    expect(await state.countCommandRows("recommendation_validations", "c27-immutable-policy")).toBe(
      0,
    );
    expect(
      await state.countCommandRows("recommendation_validations", "c27-immutable-unknown"),
    ).toBe(0);
    expect(await state.countCommandRows("response_recommendations", "c27-immutable-policy")).toBe(
      0,
    );
  });

  pgIt("命令省略策略引用时按冻结候选事实消费，运行配置换版不改写已登记引用", async () => {
    const state = fixture!;
    const { opened, queryResultRef, agent } = await freezeAndBind({
      prefix: "c27-frozen-policy",
      assessments: 1,
    });
    const readId = "c27-frozen-policy-read";
    const readAuthorization = await state.c26.readAuthorization(readId);
    const frozenRead = await state.adapter.readMeasureCandidateSet({
      projectId: state.projectId,
      actorId: state.managerId,
      requestedAt: readAuthorization.decidedAt,
      invocationId: readId,
      authorization: readAuthorization,
      knowledgeQueryResultRef: queryResultRef,
    });
    expect(frozenRead.kind).toBe("succeeded");
    if (frozenRead.kind !== "succeeded") return;
    const frozenValidationRef = frozenRead.candidateSet.validationPolicyRef;

    // 省略生成策略引用：按候选行登记的冻结引用绑定，结果与显式提供同一引用一致。
    const bound = await state.createCandidate({
      commandId: "c27-frozen-policy-bind",
      warningResponseTaskRef: opened.taskRef,
      measureCandidateQueryResultRef: queryResultRef,
      agentTaskResultRef: agent.agentResultRef!,
      responseGenerationPolicyRef: undefined,
    });
    expect(bound.kind).toBe("succeeded");
    if (bound.kind !== "succeeded" || bound.result.kind !== "candidate") return;
    expect(bound.result.recommendationCandidateRef).toEqual(agent.candidateRef);

    // 省略校验策略引用：校验、证据与登记都用候选集冻结的精确引用。
    const recorded = await state.validateAndRecord({
      commandId: "c27-frozen-policy-record",
      recommendationCandidateRef: agent.candidateRef!,
      responseValidationPolicyRef: undefined,
      siteContextRef: state.siteContextRef,
    });
    expect(recorded.kind === "succeeded" && recorded.result.kind).toBe("recorded");
    if (recorded.kind !== "succeeded" || recorded.result.kind !== "recorded") return;
    const validation = await state.db
      .selectFrom("business.recommendation_validations")
      .selectAll()
      .where("project_id", "=", state.projectId)
      .where("command_id", "=", "c27-frozen-policy-record")
      .executeTakeFirst();
    const record = await state.db
      .selectFrom("business.response_recommendations")
      .selectAll()
      .where("project_id", "=", state.projectId)
      .where("recommendation_id", "=", recorded.result.responseRecommendationRef.reference.entityId)
      .executeTakeFirst();
    expect(validation?.validation_policy_entity_id).toBe(frozenValidationRef.entityId);
    expect(validation?.validation_policy_version_id).toBe(frozenValidationRef.versionId);
    expect(record?.validation_policy_entity_id).toBe(frozenValidationRef.entityId);
    expect(record?.validation_policy_version_id).toBe(frozenValidationRef.versionId);
    expect(record?.generation_policy_entity_id).toBe(
      frozenRead.candidateSet.generationPolicyRef.entityId,
    );
    expect(validation?.validation_payload).toMatchObject({
      validationPolicyRef: frozenValidationRef,
    });

    // 显式提供与冻结事实不符的运行配置版本：拒绝，且不改写已登记的冻结引用。
    const drifted = await state.validateAndRecord({
      commandId: "c27-frozen-policy-drift",
      recommendationCandidateRef: agent.candidateRef!,
      responseValidationPolicyRef: { entityId: frozenValidationRef.entityId, versionId: "9" },
      siteContextRef: state.siteContextRef,
    });
    expect(drifted.kind === "failed" && drifted.error.code).toBe("STALE_VERSION");
    expect(
      await state.countCommandRows("recommendation_validations", "c27-frozen-policy-drift"),
    ).toBe(0);
    const afterDrift = await state.db
      .selectFrom("business.recommendation_validations")
      .selectAll()
      .where("project_id", "=", state.projectId)
      .where("validation_id", "=", validation!.validation_id)
      .executeTakeFirst();
    expect(afterDrift?.validation_policy_entity_id).toBe(frozenValidationRef.entityId);
    expect(afterDrift?.validation_policy_version_id).toBe(frozenValidationRef.versionId);
  });

  pgIt("无权、跨工程与越界空间在读取目标前不可枚举地失败", async () => {
    const state = fixture!;
    const opened = await state.openWarnings({ commandPrefix: "c27-auth-open", assessments: 1 });
    const baseline = await state.countRows("measure_candidate_queries");
    const foreign = await state.foreignMeasureCandidates({
      queryId: "c27-auth-foreign",
      warningResponseTaskRef: opened.taskRef,
      assessmentRecordRef: opened.assessmentRecordRefs[0]!,
      measureLibraryReleaseRef: state.measureLibraryReleaseRef,
    });
    expect(foreign.kind === "failed" && foreign.error.code).toBe("AUTHORIZATION_DENIED");
    const restrictedExisting = await state.measureCandidates({
      queryId: "c27-auth-restricted",
      warningResponseTaskRef: opened.taskRef,
      assessmentRecordRef: opened.assessmentRecordRefs[0]!,
      measureLibraryReleaseRef: state.measureLibraryReleaseRef,
      spatialScope: "restricted",
    });
    expect(restrictedExisting.kind === "failed" && restrictedExisting.error.code).toBe(
      "AUTHORIZATION_DENIED",
    );
    expect(
      restrictedExisting.kind === "failed" &&
        restrictedExisting.error.code === "AUTHORIZATION_DENIED"
        ? restrictedExisting.error.requiredActions
        : [],
    ).toEqual(["start-identification"]);
    const restrictedAbsent = await state.measureCandidates({
      queryId: "c27-auth-absent",
      warningResponseTaskRef: {
        kind: "warning-response-task",
        reference: { entityId: "task-c27-absent", versionId: "1" },
      },
      assessmentRecordRef: opened.assessmentRecordRefs[0]!,
      measureLibraryReleaseRef: state.measureLibraryReleaseRef,
      spatialScope: "restricted",
    });
    expect(restrictedAbsent.kind).toBe("failed");
    expect(restrictedExisting.kind).toBe("failed");
    if (restrictedAbsent.kind !== "failed" || restrictedExisting.kind !== "failed") return;
    expect(restrictedAbsent.error.code).toBe(restrictedExisting.error.code);
    expect(restrictedAbsent.error.code).toBe("AUTHORIZATION_DENIED");
    expect(restrictedAbsent.error).toMatchObject({
      requiredActions: ["start-identification"],
      stageCode: "warning-response.recommendation",
    });
    expect(await state.countRows("measure_candidate_queries")).toBe(baseline);

    const {
      opened: boundTask,
      queryResultRef,
      agent,
    } = await freezeAndBind({
      prefix: "c27-auth-bound",
      assessments: 1,
    });
    const restrictedCreate = await state.createCandidate({
      commandId: "c27-auth-restricted-create",
      spatialScope: "restricted",
      warningResponseTaskRef: boundTask.taskRef,
      measureCandidateQueryResultRef: queryResultRef,
      agentTaskResultRef: agent.agentResultRef!,
      responseGenerationPolicyRef: state.generationPolicyRef,
    });
    const restrictedValidate = await state.validateAndRecord({
      commandId: "c27-auth-restricted-validate",
      spatialScope: "restricted",
      recommendationCandidateRef: agent.candidateRef!,
      responseValidationPolicyRef: state.validationPolicyRef,
      siteContextRef: state.siteContextRef,
    });
    for (const result of [restrictedCreate, restrictedValidate]) {
      expect(result.kind === "failed" && result.error.code).toBe("AUTHORIZATION_DENIED");
    }
    expect(await state.countReceiptsForCommand("c27-auth-restricted-create")).toBe(0);
    expect(await state.countReceiptsForCommand("c27-auth-restricted-validate")).toBe(0);
    expect(
      await state.countCommandRows("recommendation_validations", "c27-auth-restricted-validate"),
    ).toBe(0);
    expect(
      await state.countCommandRows("response_recommendations", "c27-auth-restricted-validate"),
    ).toBe(0);
  });

  pgIt("审计写入失败时同事务回滚并按原幂等身份重试", async () => {
    const state = fixture!;
    const { agent } = await freezeAndBind({ prefix: "c27-rollback", assessments: 1 });
    const auditConflict = validateAuditId("c27-rollback-command");
    await state.preinsertAuditConflict(auditConflict);
    const failed = await state.validateAndRecord({
      commandId: "c27-rollback-command",
      recommendationCandidateRef: agent.candidateRef!,
      responseValidationPolicyRef: state.validationPolicyRef,
      siteContextRef: state.siteContextRef,
    });
    expect(failed.kind).toBe("failed");
    expect(await state.countCommandRows("recommendation_validations", "c27-rollback-command")).toBe(
      0,
    );
    expect(await state.countCommandRows("response_recommendations", "c27-rollback-command")).toBe(
      0,
    );
    expect(await state.countReceiptsForCommand("c27-rollback-command")).toBe(0);
    await state.clearAuditConflict(auditConflict);

    const retried = await state.validateAndRecord({
      commandId: "c27-rollback-command",
      recommendationCandidateRef: agent.candidateRef!,
      responseValidationPolicyRef: state.validationPolicyRef,
      siteContextRef: state.siteContextRef,
    });
    expect(retried.kind === "succeeded" && retried.result.kind).toBe("recorded");
    expect(await state.countCommandRows("recommendation_validations", "c27-rollback-command")).toBe(
      1,
    );
    expect(await state.countCommandRows("response_recommendations", "c27-rollback-command")).toBe(
      1,
    );
    expect(await state.countReceiptsForCommand("c27-rollback-command")).toBe(1);
    expect(await state.openReceiptCount()).toBe(0);
  });

  pgIt("正式建议入库不产生采纳、执行、反馈或任务关闭事实", async () => {
    const state = fixture!;
    const { opened, agent } = await freezeAndBind({ prefix: "c27-adopt", assessments: 1 });
    const recorded = await state.validateAndRecord({
      commandId: "c27-adopt-command",
      recommendationCandidateRef: agent.candidateRef!,
      responseValidationPolicyRef: state.validationPolicyRef,
      siteContextRef: state.siteContextRef,
    });
    expect(recorded.kind === "succeeded" && recorded.result.kind).toBe("recorded");
    const tasks = await state.c26.taskRows();
    const task = tasks.find((row) => row.taskId === opened.taskRef.reference.entityId);
    expect(task?.status).toBe("open");
    expect(
      await state.c26.acknowledgementRows({
        warningRecordRef: {
          kind: "warning-record",
          reference: { entityId: opened.warningRefs[0]!, versionId: "1" },
        },
      }),
    ).toHaveLength(0);
    expect(await state.countAudit("warning-response.acknowledge")).toBe(0);
    expect(await state.countReceipts("warning-response.adopt-recommendation")).toBe(0);
    expect(await state.countReceipts("warning-response.record-execution")).toBe(0);
    expect(await state.countReceipts("warning-response.record-feedback")).toBe(0);
    const links = await state.c26.taskLinkRows(opened.taskRef.reference.entityId);
    expect(links.map((link) => link.warningRecordId).sort()).toEqual(
      [...opened.warningRefs].sort(),
    );
  });

  pgIt("检查点精确证明正式建议正文与校验登记，错配全部拒绝且全库零写", async () => {
    const state = fixture!;
    const { opened, agent } = await freezeAndBind({
      prefix: "c27-checkpoint-reco",
      assessments: 2,
    });
    const recorded = await state.validateAndRecord({
      commandId: "c27-checkpoint-reco-command",
      recommendationCandidateRef: agent.candidateRef!,
      responseValidationPolicyRef: state.validationPolicyRef,
      siteContextRef: state.siteContextRef,
    });
    expect(recorded.kind === "succeeded" && recorded.result.kind).toBe("recorded");
    if (recorded.kind !== "succeeded" || recorded.result.kind !== "recorded") return;
    const reference = recorded.result.responseRecommendationRef;
    const invocationId = "c27-checkpoint-reco-read";
    const authorization = await state.c26.readAuthorization(invocationId);
    const input = {
      projectId: state.projectId,
      actorId: state.managerId,
      requestedAt: authorization.decidedAt,
      invocationId,
      authorization,
      reference,
    };
    // 业务主体对这两张表只有 INSERT 权限，漂移只经管理员连接构造，且逐项各自漂移。
    const adminPool = state.c26.c25.postgres.postgres.adminPool;
    const counts = async () =>
      (
        await adminPool.query(
          `SELECT (SELECT count(*) FROM audit.entries) AS audit,
                  (SELECT count(*) FROM business.command_receipts) AS receipts,
                  (SELECT count(*) FROM business.artifact_access_records) AS accesses,
                  (SELECT count(*) FROM business.artifact_manifests) AS artifacts,
                  (SELECT count(*) FROM outbox.events) AS events`,
        )
      ).rows;
    const before = await counts();
    expect(await state.adapter.verifyCheckpointReference(input)).toBe(true);
    for (const invalid of [
      { projectId: "other-project" },
      { actorId: "other-actor" },
      { reference: { ...reference, reference: { ...reference.reference, versionId: "missing" } } },
    ]) {
      expect(await state.adapter.verifyCheckpointReference({ ...input, ...invalid })).toBe(false);
    }
    expect(
      await state.adapter.verifyCheckpointReference({
        ...input,
        reference: { kind: "recommendation-candidate", reference: reference.reference },
      }),
    ).toBe(false);
    const validation = await state.db
      .selectFrom("business.recommendation_validations")
      .selectAll()
      .where("project_id", "=", state.projectId)
      .where("candidate_id", "=", agent.candidateRef!.reference.entityId)
      .executeTakeFirst();
    const primaryWarning = (await state.candidatePayload(agent.candidateRef!))
      .primaryWarningRecordRef;
    const otherWarning = opened.warningRefs.find((id) => id !== primaryWarning.reference.entityId)!;
    for (const drift of [
      {
        sql: `UPDATE business.response_recommendations SET content_digest = '${"0".repeat(64)}'
                WHERE project_id = $1 AND recommendation_id = $2`,
        params: [state.projectId, reference.reference.entityId],
      },
      {
        sql: `UPDATE business.response_recommendations
                SET warning_record_id = $3, warning_record_version_id = '1'
               WHERE project_id = $1 AND recommendation_id = $2`,
        params: [state.projectId, reference.reference.entityId, otherWarning],
      },
      {
        sql: `UPDATE business.recommendation_validations SET validation_policy_entity_id = 'policy-drift'
                WHERE project_id = $1 AND validation_id = $2`,
        params: [state.projectId, validation!.validation_id],
      },
      {
        sql: `UPDATE business.recommendation_validations SET trigger_consistency_passed = false
                WHERE project_id = $1 AND validation_id = $2`,
        params: [state.projectId, validation!.validation_id],
      },
    ]) {
      await adminPool.query(drift.sql, drift.params);
      expect(await state.adapter.verifyCheckpointReference(input)).toBe(false);
    }
    expect(await counts()).toEqual(before);
  });

  it("000045 迁移可重复 up 且逆序 down 后能重新建立四表", async () => {
    const state = fixture!;
    const runtime = createPostgresRuntime(
      state.c26.c25.postgres.postgres.migrator,
      "riskflow_migrator",
    );
    const tables = [
      "measure_candidate_queries",
      "recommendation_candidates",
      "recommendation_validations",
      "response_recommendations",
    ];
    try {
      const tableCount = async (): Promise<number> => {
        const result = await state.c26.c25.postgres.postgres.adminPool.query<{ count: string }>(
          `SELECT COUNT(*)::text AS count FROM information_schema.tables
             WHERE table_schema = 'business' AND table_name = ANY($1::text[])`,
          [tables],
        );
        return Number(result.rows[0]?.count ?? "0");
      };
      expect(await tableCount()).toBe(tables.length);
      await recommendationMigration.up(runtime.db);
      expect(await tableCount()).toBe(tables.length);
      await recommendationMigration.down(runtime.db);
      expect(await tableCount()).toBe(0);
      await recommendationMigration.up(runtime.db);
      expect(await tableCount()).toBe(tables.length);
      const grants = await state.c26.c25.postgres.postgres.adminPool.query<{
        table_name: string;
        privilege_type: string;
      }>(
        `SELECT table_name, privilege_type FROM information_schema.role_table_grants
           WHERE grantee = 'riskflow_app' AND table_schema = 'business' AND table_name = ANY($1::text[])
           ORDER BY table_name, privilege_type`,
        [tables],
      );
      expect(grants.rows.filter((row) => row.privilege_type === "UPDATE")).toHaveLength(0);
      expect(grants.rows.filter((row) => row.privilege_type === "INSERT")).toHaveLength(4);
    } finally {
      await runtime.close();
    }
  }, 240_000);
});

/**
 * CH-9 建议待办来源（design D-03、D-06）：独立夹具，登记本组用例自己的四条正式建议，
 * 人工决定一律写进 C41 自己的表，再由来源按「尚无决定」判定未决。
 */
describe("C27 建议待办来源", () => {
  /** 全部建议在同一冻结时钟上登记：契约时间文本因此固定，游标比较走标识字节序。 */
  const AS_OF = "2033-04-05T06:07:08.000000Z";
  const PREFIXES = ["c27-todo-a", "c27-todo-b", "c27-todo-c", "c27-todo-d"] as const;
  let state: RecommendationPostgresFixtureV1;
  let authorization: AuthorizationContextV2;
  /** 来源自身的稳定全序：登记时刻、建议标识、版本。 */
  let ordered: readonly { readonly entityId: string; readonly versionId: string }[];

  const request = (
    overrides: Partial<RecommendationTodoCandidatesInputV1> = {},
  ): RecommendationTodoCandidatesInputV1 => ({
    projectId: state.projectId,
    actorId: state.managerId,
    requestedAt: authorization.decidedAt,
    invocationId: "c27-todo-source-read",
    authorization,
    asOf: AS_OF,
    pageSize: 20,
    source: "recommendations",
    ...overrides,
  });

  beforeAll(async () => {
    state = await startRecommendationFixture();
    for (const prefix of PREFIXES) {
      const opened = await state.openWarnings({ commandPrefix: `${prefix}-open`, assessments: 1 });
      const query = await state.measureCandidates({
        queryId: `${prefix}-query`,
        warningResponseTaskRef: opened.taskRef,
        assessmentRecordRef: opened.assessmentRecordRefs[0]!,
        measureLibraryReleaseRef: state.measureLibraryReleaseRef,
      });
      if (query.kind !== "succeeded") {
        throw new Error(`C27 todo fixture candidates: ${JSON.stringify(query)}`);
      }
      const agent = await state.runAgent({
        suffix: `${prefix}-agent`,
        queryResultRef: query.result.knowledgeQueryResultRef,
        selections: [{ measureId: MEASURE_GR, order: 1 }],
      });
      const bound = await state.createCandidate({
        commandId: `${prefix}-bind`,
        warningResponseTaskRef: opened.taskRef,
        measureCandidateQueryResultRef: query.result.knowledgeQueryResultRef,
        agentTaskResultRef: agent.agentResultRef!,
      });
      if (bound.kind !== "succeeded") {
        throw new Error(`C27 todo fixture bind: ${JSON.stringify(bound)}`);
      }
      const recorded = await state.validateAndRecord({
        commandId: `${prefix}-record`,
        recommendationCandidateRef: agent.candidateRef!,
        responseValidationPolicyRef: state.validationPolicyRef,
        siteContextRef: state.siteContextRef,
      });
      if (recorded.kind !== "succeeded" || recorded.result.kind !== "recorded") {
        throw new Error(`C27 todo fixture record: ${JSON.stringify(recorded)}`);
      }
    }
    const rows = await state.db
      .selectFrom("business.response_recommendations")
      .select(["recommendation_id", "version_id"])
      .orderBy("recorded_at", "asc")
      .orderBy("recommendation_id", "asc")
      .orderBy("version_id", "asc")
      .execute();
    ordered = rows.map((row) => ({ entityId: row.recommendation_id, versionId: row.version_id }));
    if (ordered.length !== PREFIXES.length) {
      throw new Error(`C27 todo fixture requires ${PREFIXES.length} distinct recommendations`);
    }
    authorization = await state.c26.readAuthorization("c27-todo-read");
  }, 900_000);

  afterAll(async () => {
    await state?.close();
  });

  beforeEach(async () => {
    // 每个用例都从「完全没有人工决定」这一已知起点开始，不继承上一个用例的决定。
    await state.clearDecisions();
    state.setDecisionReadFailure(false);
  });

  pgIt("尚无人工决定的建议出现在待办，已采纳／已拒绝／待采纳都不算未决", async () => {
    const [undecided, adopted, declined, pending] = ordered;
    await state.recordDecision({ responseRecommendationRef: adopted!, state: "adopted" });
    await state.recordDecision({ responseRecommendationRef: declined!, state: "declined" });
    // 库内 `pending-adoption` 已有人工输入：C41 窄读按已决定返回，因此不得当作未决。
    await state.recordDecision({ responseRecommendationRef: pending!, state: "pending-adoption" });

    const result = await state.adapter.readTodoCandidates(request({ pageSize: 20 }));
    expect(result.kind).toBe("succeeded");
    if (result.kind !== "succeeded") return;
    expect(result.items.map((item) => item.subjectRef.reference.entityId)).toEqual([
      undecided!.entityId,
    ]);
    expect(result.nextAfter).toBeUndefined();
    const item = result.items[0];
    if (item?.source !== "recommendations") throw new Error("C27 todo item source mismatch");
    expect(item.subjectRef).toEqual({ kind: "response-recommendation", reference: undecided });
    expect(item.recommendationRef).toEqual(item.subjectRef);
    expect(item.decisionState).toBe("undecided");
    expect(item.summary).toBe(`处置建议 · ${undecided!.entityId}`);
    expect(item.submittedAt).toBe(AS_OF);
    expect(item.taskRef.kind).toBe("warning-response-task");
    expect(item.taskRef.reference.entityId).not.toBe("");
    expect(item.risk).toBeUndefined();
    expect(item.availableReason).toBeUndefined();
  });

  pgIt("决定读取技术失败时来源不可用，既不当未决也不当空页", async () => {
    state.setDecisionReadFailure(true);
    const result = await state.adapter.readTodoCandidates(request({ pageSize: 20 }));
    expect(result.kind).toBe("failed");
    if (result.kind !== "failed") return;
    expect(result.error.code).toBe("TRANSIENT_FAILURE");
  });

  pgIt("整页候选都已有决定时返回空事项但保留继续位置", async () => {
    const [first, second, third, fourth] = ordered;
    await state.recordDecision({ responseRecommendationRef: first!, state: "adopted" });
    await state.recordDecision({ responseRecommendationRef: second!, state: "declined" });

    const result = await state.adapter.readTodoCandidates(request({ pageSize: 2 }));
    expect(result.kind).toBe("succeeded");
    if (result.kind !== "succeeded") return;
    expect(result.items).toEqual([]);
    // 空但可续：扫描位置停在最后一条已扫描候选，而不是宣称本工程没有建议。
    expect(result.nextAfter).toEqual({
      submittedAt: AS_OF,
      subjectRef: { kind: "response-recommendation", reference: second },
    });

    const next = await state.adapter.readTodoCandidates(
      request({ pageSize: 2, after: result.nextAfter! }),
    );
    expect(next.kind).toBe("succeeded");
    if (next.kind !== "succeeded") return;
    expect(next.items.map((item) => item.subjectRef.reference.entityId)).toEqual([
      third!.entityId,
      fourth!.entityId,
    ]);
    expect(next.nextAfter).toBeUndefined();
  });

  pgIt("逐页续读沿登记时刻与精确标识推进，无重复也无缺口", async () => {
    const collected: string[] = [];
    let after: RecommendationTodoCandidatesInputV1["after"];
    for (let attempt = 0; attempt <= PREFIXES.length; attempt += 1) {
      const page = await state.adapter.readTodoCandidates(
        request({ pageSize: 1, ...(after === undefined ? {} : { after }) }),
      );
      expect(page.kind).toBe("succeeded");
      if (page.kind !== "succeeded") return;
      for (const item of page.items) collected.push(item.subjectRef.reference.entityId);
      if (page.nextAfter === undefined) break;
      expect(page.items).toHaveLength(1);
      after = page.nextAfter;
    }
    expect(collected).toEqual(ordered.map((entry) => entry.entityId));
    expect(new Set(collected).size).toBe(collected.length);
  });

  pgIt("建议读上下文只有单能力时仍独立取得经理的真实 Agent 关联", async () => {
    expect(authorization.grantedActions).toEqual(["read-project-business-facts"]);
    expect(authorization.grantedActions).not.toContain("manage-assistant-task");
    const result = await state.adapter.readTodoCandidates(request({ pageSize: 20 }));
    expect(result.kind).toBe("succeeded");
    if (result.kind !== "succeeded") return;
    expect(result.items).toHaveLength(ordered.length);
    expect(result.items.map((item) => item.agentAssociation)).toEqual(
      result.items.map(() => expect.objectContaining({ kind: "ready" })),
    );
  });

  pgIt("非本来源的请求与别的来源的续页位置一律拒权", async () => {
    const wrongSource = await state.adapter.readTodoCandidates(request({ source: "warnings" }));
    expect(wrongSource.kind === "failed" && wrongSource.error.code).toBe("AUTHORIZATION_DENIED");
    const wrongAfter = await state.adapter.readTodoCandidates(
      request({
        after: {
          submittedAt: AS_OF,
          subjectRef: {
            kind: "warning-record",
            reference: { entityId: ordered[0]!.entityId, versionId: "1" },
          },
        },
      }),
    );
    expect(wrongAfter.kind === "failed" && wrongAfter.error.code).toBe("AUTHORIZATION_DENIED");
  });
});
