import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { AccessServiceError, type LocalIdentityAccessV1 } from "@riskflow/core/access";
import {
  APPROVAL_POINT_COMMAND_BRANCHES_V1,
  ReviewAuditReadQueryV1Schema,
  ReviewAuditReadResultV1Schema,
  type ApprovalSubmissionDetailV1,
  type DecisionQueuePageV1,
  type ReviewActivityPageV1,
  type ReviewAuditReadQueryV1,
} from "@riskflow/core/review-audit";
import {
  CalibrationSuggestionApprovalProofQueryV1Schema,
  TraceQueryV1Schema,
  requiredActionsForBranchV1,
  type ActionV1,
  type AuthorizationContextV2,
  type CalibrationSuggestionApprovalProofQueryV1,
  type ReviewDecisionV1,
  type ReviewTaskRefV1,
  type ReviewTargetRefV1,
  type WorkflowRunRefV1,
} from "@riskflow/contracts/ports";
import type { ApprovalPointV1 } from "@riskflow/contracts/vocabulary";

import { createPostgresRuntime } from "../../src/postgres/pool.js";
import * as reviewAuditMigration from "../../src/postgres/migrations/platform/deliver-review-and-audit-runtime/000004_review_and_audit_runtime.js";
import {
  PostgresApprovalAdapter,
  PostgresReviewAuditAdapter,
  PostgresReviewAuditRead,
} from "../../src/review-audit/index.js";
import {
  REVIEW_TEST_TIMESTAMP,
  seedReviewTask,
  startReviewAuditFixture,
  type ReviewAuditPostgresFixture,
} from "./fixture.js";

const nextId = (() => {
  let count = 0;
  return (prefix: string): string => `${prefix}-${++count}`;
})();

const READ_ACTIONS = [...requiredActionsForBranchV1("review-audit.read")];

/** 某审批点全部命令分支的动作：读授权不等于写授权，写资格按各自分支独立判定。 */
const decisionActionsFor = (approvalPoint: ApprovalPointV1): ActionV1[] => {
  const branches = APPROVAL_POINT_COMMAND_BRANCHES_V1[approvalPoint];
  return [
    ...requiredActionsForBranchV1(branches.approve),
    ...requiredActionsForBranchV1(branches.return),
    ...("revise" in branches ? requiredActionsForBranchV1(branches.revise) : []),
    ...requiredActionsForBranchV1(branches.withdraw),
    ...requiredActionsForBranchV1(branches.resubmit),
  ];
};

const authorizationFor = (
  projectId: string,
  actorId = "actor-1",
  extraActions: readonly ActionV1[] = [],
): AuthorizationContextV2 => ({
  schemaVersion: "2",
  authorizationContextRef: {
    kind: "authorization-context",
    reference: { entityId: `authorization-${projectId}`, versionId: "1" },
  },
  actorId,
  projectId,
  grantedActions: [...new Set([...READ_ACTIONS, ...extraActions])],
  spatialScopeRefs: [],
  sourceAccessGrantRefs: [],
  authorizationPolicyRef: { entityId: "access-policy", versionId: "v1" },
  decidedAt: REVIEW_TEST_TIMESTAMP,
  invocation: { kind: "human" },
});

const targetRef = (
  kind: "identification-group" | "rule-conflict" | "content-artifact" | "calibration-suggestion",
  entityId: string,
  versionId = "1",
): ReviewTargetRefV1 => ({ kind, reference: { entityId, versionId } }) as ReviewTargetRefV1;

const runRef = (entityId: string): WorkflowRunRefV1 => ({
  kind: "workflow-run",
  reference: { entityId, versionId: "1" },
});

const makeAccess = (authorization: AuthorizationContextV2) => {
  const verify = vi.fn(async () => ({
    context: authorization,
    contextRef: authorization.authorizationContextRef,
    redacted: false,
  }));
  return { verify, access: { verify } as unknown as LocalIdentityAccessV1 };
};

const adapterFor = (
  fixture: ReviewAuditPostgresFixture,
  authorization: AuthorizationContextV2,
  verify?: ReturnType<typeof vi.fn>,
) => {
  const fake = makeAccess(authorization);
  const verifier = verify ?? fake.verify;
  return {
    adapter: new PostgresReviewAuditAdapter({
      db: fixture.runtime.db,
      transactionUnit: fixture.transactionUnit,
      access: { verify: verifier } as unknown as LocalIdentityAccessV1,
      now: () => new Date("2030-01-01T00:00:01.000Z"),
    }),
    verify: verifier,
  };
};

const readAdapterFor = (
  fixture: ReviewAuditPostgresFixture,
  authorization: AuthorizationContextV2,
  verify?: ReturnType<typeof vi.fn>,
): PostgresReviewAuditRead =>
  new PostgresReviewAuditRead({
    db: fixture.runtime.db,
    authorization: {
      verify: verify ?? makeAccess(authorization).verify,
      authorizeBusinessAction: async () => makeAccess(authorization).verify(),
    },
    now: () => new Date(REVIEW_TEST_TIMESTAMP),
  });

const approvalAdapterFor = (fixture: ReviewAuditPostgresFixture, at = "2030-01-01T00:00:01.000Z") =>
  new PostgresApprovalAdapter({
    db: fixture.runtime.db,
    transactionUnit: fixture.transactionUnit,
    now: () => new Date(at),
  });

const approvalIdentity = (projectId: string, suffix: string, actorId = "actor-1") => ({
  projectId,
  commandId: nextId(`command-${suffix}`),
  idempotencyKey: nextId(`idempotency-${suffix}`),
  actorId,
  issuedAt: REVIEW_TEST_TIMESTAMP,
  authorizationContextRef: {
    kind: "authorization-context" as const,
    reference: { entityId: `authorization-${projectId}`, versionId: "1" },
  },
});

const approvalValue = <T>(result: { kind: string; value?: T; error?: { code: string } }): T => {
  if (result.kind !== "succeeded" || result.value === undefined) {
    throw new TypeError(`expected a succeeded approval command, got ${result.error?.code}`);
  }
  return result.value;
};

const readQuery = (
  projectId: string,
  authorization: AuthorizationContextV2,
  kind: "submission-detail" | "decision-queue" | "activities",
  payload: Record<string, unknown>,
): ReviewAuditReadQueryV1 =>
  ReviewAuditReadQueryV1Schema.parse({
    queryId: nextId(`ui-${kind}`),
    projectId,
    actorId: authorization.actorId,
    requestedAt: REVIEW_TEST_TIMESTAMP,
    authorization,
    kind,
    payload,
  });

const succeededResult = async (reader: PostgresReviewAuditRead, query: ReviewAuditReadQueryV1) => {
  const result = ReviewAuditReadResultV1Schema.parse(await reader.read(query));
  if (result.kind !== "succeeded") {
    throw new TypeError(`read failed: ${query.kind}`);
  }
  return result.result;
};

describe.sequential("PostgreSQL review-audit adapter", () => {
  let fixture: ReviewAuditPostgresFixture | undefined;

  beforeAll(async () => {
    fixture = await startReviewAuditFixture();
  }, 180_000);

  afterAll(async () => {
    await fixture?.close().catch(() => undefined);
  });

  const requireFixture = (): ReviewAuditPostgresFixture => {
    if (fixture === undefined) throw new TypeError("fixture is not started");
    return fixture;
  };

  it("migration and database role privileges", async () => {
    const tables = await requireFixture().postgres.adminPool.query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'business' AND table_name IN ('review_tasks', 'review_decisions') ORDER BY table_name",
    );
    expect(tables.rows.map((row) => row.table_name)).toEqual(["review_decisions", "review_tasks"]);
    const view = await requireFixture().postgres.adminPool.query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.views WHERE table_schema = 'audit' AND table_name = 'review_activity_v1'",
    );
    expect(view.rows).toHaveLength(1);
    const triggerFunction = await requireFixture().postgres.adminPool.query<{
      app_execute: boolean;
      public_execute: boolean;
    }>(
      "SELECT has_function_privilege('riskflow_app', 'business.reject_review_task_terminal_rewrite()', 'EXECUTE') AS app_execute, has_function_privilege('public', 'business.reject_review_task_terminal_rewrite()', 'EXECUTE') AS public_execute",
    );
    expect(triggerFunction.rows[0]).toEqual({ app_execute: false, public_execute: false });

    const appPool = new Pool(requireFixture().postgres.app);
    try {
      await expect(
        appPool.query("UPDATE audit.review_rejections SET reason_code = reason_code"),
      ).rejects.toBeDefined();
      await expect(appPool.query("DELETE FROM audit.review_rejections")).rejects.toBeDefined();
      await expect(
        appPool.query("UPDATE business.review_decisions SET reason_code = reason_code"),
      ).rejects.toBeDefined();
      await expect(appPool.query("DELETE FROM business.review_decisions")).rejects.toBeDefined();
      await expect(appPool.query("UPDATE audit.entries SET action = action")).rejects.toBeDefined();
      await expect(
        appPool.query("DELETE FROM business.security_audit_events"),
      ).rejects.toBeDefined();
      await expect(
        appPool.query("UPDATE business.security_audit_events SET reason_code = reason_code"),
      ).rejects.toBeDefined();
      await expect(
        appPool.query("ALTER TABLE business.review_tasks ADD COLUMN forbidden text"),
      ).rejects.toBeDefined();
    } finally {
      await appPool.end();
    }
  });

  it("migration supports down and up", async () => {
    const migrator = createPostgresRuntime(requireFixture().postgres.migrator, "riskflow_migrator");
    try {
      await reviewAuditMigration.down(migrator.db);
      await reviewAuditMigration.up(migrator.db);
    } finally {
      await migrator.close();
    }
  });

  it("按当前事实复核规则冲突决定：pending、已决定与错配同形收口", async () => {
    const projectId = "project-rule-conflict";
    const authorization = authorizationFor(projectId);
    const relation = targetRef("rule-conflict", "relation-1");
    const { adapter } = adapterFor(requireFixture(), authorization);

    const pending = await seedReviewTask(requireFixture(), {
      projectId,
      suffix: "rule-conflict-pending",
      reviewType: "rule-conflict",
      target: relation,
      waitingRunRef: runRef("run-rule-conflict-pending"),
    });
    expect(
      await adapter.readRuleConflictDecision({
        projectId,
        relationRef: relation,
        reviewTaskRef: pending.reviewTaskRef,
        authorization,
        invocationId: "rule-conflict-pending",
        requestedAt: REVIEW_TEST_TIMESTAMP,
      }),
    ).toEqual({ kind: "pending" });

    const decided = await seedReviewTask(requireFixture(), {
      projectId,
      suffix: "rule-conflict-decided",
      reviewType: "rule-conflict",
      target: relation,
      waitingRunRef: runRef("run-rule-conflict-decided"),
      decision: { reviewType: "rule-conflict", kind: "approve-publication" },
    });
    const historical = await succeededResult(
      readAdapterFor(requireFixture(), authorization),
      readQuery(projectId, authorization, "submission-detail", {
        approvalSubmissionRef: {
          kind: "approval-submission",
          reference: decided.reviewTaskRef.reference,
        },
      }),
    );
    expect(historical).toMatchObject({
      kind: "historical-review",
      reviewTaskRef: decided.reviewTaskRef,
      decision: { decision: { kind: "approve-publication" } },
    });
    expect(historical).not.toHaveProperty("actions");
    const result = await adapter.readRuleConflictDecision({
      projectId,
      relationRef: relation,
      reviewTaskRef: decided.reviewTaskRef,
      authorization,
      invocationId: "rule-conflict-decided",
      requestedAt: REVIEW_TEST_TIMESTAMP,
    });
    expect(result).toMatchObject({
      kind: "decided",
      decision: "approve-publication",
      reviewDecisionRef: decided.reviewDecisionRef,
    });

    // 目标错配与跨工程引用都折叠为同形业务阻断，不披露目标是否存在。
    for (const input of [
      {
        projectId,
        relationRef: targetRef("rule-conflict", "relation-other"),
        reviewTaskRef: decided.reviewTaskRef,
      },
      {
        projectId: "project-rule-conflict-other",
        relationRef: relation,
        reviewTaskRef: decided.reviewTaskRef,
      },
    ]) {
      expect(
        await adapter.readRuleConflictDecision({
          ...input,
          authorization,
          invocationId: "rule-conflict-blocked",
          requestedAt: REVIEW_TEST_TIMESTAMP,
        }),
      ).toMatchObject({ kind: "failed", error: { code: "BUSINESS_BLOCKED" } });
    }
  });

  it("按当前事实复核识别合并组决定：修订候选、等待、陈旧与无权分别收口", async () => {
    const projectId = "project-identification-group";
    const authorization = authorizationFor(projectId);
    const group = targetRef("identification-group", "group-1");
    const { adapter } = adapterFor(requireFixture(), authorization);

    const approvals = approvalAdapterFor(requireFixture());
    const { approvalSubmissionRef } = approvalValue(
      await approvals.submit({
        ...approvalIdentity(projectId, "group-pending"),
        approvalPoint: "identification-acceptance",
        targetRef: group,
        waitingRunRef: runRef("run-group-pending"),
      }),
    ).submission;
    expect(
      await adapter.readIdentificationGroupDecision({
        projectId,
        groupRef: group,
        approvalSubmissionRef,
        authorization,
        invocationId: "group-pending",
        requestedAt: REVIEW_TEST_TIMESTAMP,
      }),
    ).toEqual({ kind: "pending" });

    approvalValue(
      await approvals.withdraw({
        ...approvalIdentity(projectId, "withdraw-group"),
        approvalSubmissionRef,
      }),
    );
    const amended = approvalValue(
      await approvals.resubmit({
        ...approvalIdentity(projectId, "amend-group"),
        approvalSubmissionRef,
        targetRef: group,
        reason: "补充识别说明",
      }),
    ).submission;
    const revisedCandidateRef = {
      kind: "identification-candidate-set",
      reference: { entityId: "candidate-revised", versionId: "1" },
    } as const;
    approvalValue(
      await approvals.decide({
        ...approvalIdentity(projectId, "group-decided"),
        approvalSubmissionRef: amended.approvalSubmissionRef,
        targetRef: group,
        reason: "核对候选记录",
        decision: {
          reviewType: "identification-group",
          kind: "approve-revised-candidate",
          revisedCandidateRef,
        } as ReviewDecisionV1,
      }),
    );
    expect(
      await adapter.readIdentificationGroupDecision({
        projectId,
        groupRef: group,
        approvalSubmissionRef,
        authorization,
        invocationId: "group-decided",
        requestedAt: REVIEW_TEST_TIMESTAMP,
      }),
    ).toMatchObject({
      kind: "decided",
      decisionKind: "approve-revised-candidate",
      revisedCandidateSetRef: revisedCandidateRef,
    });

    expect(
      await adapter.readIdentificationGroupDecision({
        projectId,
        groupRef: group,
        approvalSubmissionRef: {
          ...approvalSubmissionRef,
          reference: { ...approvalSubmissionRef.reference, versionId: "other" },
        },
        authorization,
        invocationId: "group-superseded",
        requestedAt: REVIEW_TEST_TIMESTAMP,
      }),
    ).toEqual({ kind: "blocked", detailCode: "review-task-stale" });

    const denied = adapterFor(
      requireFixture(),
      authorization,
      vi.fn(async () => {
        throw new Error("denied");
      }),
    );
    expect(
      await denied.adapter.readIdentificationGroupDecision({
        projectId,
        groupRef: group,
        approvalSubmissionRef,
        authorization,
        invocationId: "group-denied",
        requestedAt: REVIEW_TEST_TIMESTAMP,
      }),
    ).toEqual({ kind: "blocked", detailCode: "review-decision-unavailable" });
  });

  it("待处理识别复核窄读只返回冻结事实，已决定和无权访问的提交不泄漏存在性", async () => {
    const projectId = "project-pending-review";
    const authorization = authorizationFor(projectId);
    const group = targetRef("identification-group", "group-pending");
    const waitingRunRef = runRef("run-pending-review");
    const { adapter } = adapterFor(requireFixture(), authorization);

    const approvals = approvalAdapterFor(requireFixture());
    const { approvalSubmissionRef } = approvalValue(
      await approvals.submit({
        ...approvalIdentity(projectId, "pending-review"),
        approvalPoint: "identification-acceptance",
        targetRef: group,
        waitingRunRef,
      }),
    ).submission;
    expect(
      await adapter.readPendingIdentificationReview({
        projectId,
        approvalSubmissionRef,
        authorization,
        idempotencyKey: "pending-review-read",
        invocationId: "pending-review-read",
        requestedAt: REVIEW_TEST_TIMESTAMP,
      }),
    ).toMatchObject({
      kind: "pending",
      task: { approvalSubmissionRef, groupRef: group, waitingRunRef },
    });

    approvalValue(
      await approvals.decide({
        ...approvalIdentity(projectId, "pending-review-decided"),
        approvalSubmissionRef,
        targetRef: group,
        reason: "核对候选记录",
        decision: { reviewType: "identification-group", kind: "approve-unchanged" },
      }),
    );
    // 没有同命令的完成回执时，已决定任务不可对账。
    expect(
      await adapter.readPendingIdentificationReview({
        projectId,
        approvalSubmissionRef,
        authorization,
        idempotencyKey: "pending-review-decided",
        invocationId: "pending-review-decided",
        requestedAt: REVIEW_TEST_TIMESTAMP,
      }),
    ).toEqual({ kind: "blocked", detailCode: "review-task-stale" });

    const denied = adapterFor(
      requireFixture(),
      authorization,
      vi.fn(async () => {
        throw new Error("denied");
      }),
    );
    expect(
      await denied.adapter.readPendingIdentificationReview({
        projectId,
        approvalSubmissionRef,
        authorization,
        idempotencyKey: "pending-review-denied",
        invocationId: "pending-review-denied",
        requestedAt: REVIEW_TEST_TIMESTAMP,
      }),
    ).toEqual({ kind: "blocked", detailCode: "review-task-unavailable" });
  });

  it("评分接受决定窄读按精确候选取值，缺失与错配统一为不可用", async () => {
    const projectId = "project-assessment-scoring";
    const authorization = authorizationFor(projectId);
    const candidate = targetRef("content-artifact", "candidate-1");
    const { adapter } = adapterFor(requireFixture(), authorization);
    const input = {
      projectId,
      actorId: authorization.actorId,
      requestId: "assessment-scoring-read",
      requestedAt: REVIEW_TEST_TIMESTAMP,
      authorization,
      candidateRef: candidate,
    };

    const pending = await seedReviewTask(requireFixture(), {
      projectId,
      suffix: "scoring-pending",
      reviewType: "assessment-scoring",
      target: candidate,
      waitingRunRef: runRef("run-scoring-pending"),
    });
    expect(
      await adapter.readAssessmentScoringDecision({
        ...input,
        reviewTaskRef: pending.reviewTaskRef,
      }),
    ).toEqual({ status: "pending" });

    const decided = await seedReviewTask(requireFixture(), {
      projectId,
      suffix: "scoring-decided",
      reviewType: "assessment-scoring",
      target: candidate,
      waitingRunRef: runRef("run-scoring-decided"),
      decision: { reviewType: "assessment-scoring", kind: "approve-candidate" },
    });
    expect(
      await adapter.readAssessmentScoringDecision({
        ...input,
        reviewTaskRef: decided.reviewTaskRef,
      }),
    ).toMatchObject({ status: "decided", decision: { kind: "approve-candidate" } });

    expect(
      await adapter.readAssessmentScoringDecision({
        ...input,
        reviewTaskRef: decided.reviewTaskRef,
        candidateRef: targetRef("content-artifact", "candidate-other"),
      }),
    ).toEqual({ status: "unavailable" });
    expect(
      await adapter.readAssessmentScoringDecision({
        ...input,
        reviewTaskRef: {
          kind: "review-task",
          reference: { entityId: "review-task-missing", versionId: "1" },
          reviewType: "assessment-scoring",
          targetRef: candidate,
          waitingRunRef: runRef("run-scoring-decided"),
        },
      }),
    ).toEqual({ status: "unavailable" });
  });

  it("校准批准证明按审批决定闭合三种结果，缺失与目标错配只给稳定原因", async () => {
    const projectId = "project-calibration-proof";
    const authorization = authorizationFor(projectId);
    const approvals = approvalAdapterFor(requireFixture());
    const { adapter } = adapterFor(requireFixture(), authorization);
    const suggestion = targetRef("calibration-suggestion", "suggestion-1");

    const proofQuery = (
      approvalDecisionRef: {
        kind: "approval-decision";
        reference: { entityId: string; versionId: string };
      },
      calibrationSuggestionRef: ReviewTargetRefV1 = suggestion,
    ): CalibrationSuggestionApprovalProofQueryV1 =>
      CalibrationSuggestionApprovalProofQueryV1Schema.parse({
        queryId: nextId("calibration-proof"),
        projectId,
        actorId: authorization.actorId,
        requestedAt: REVIEW_TEST_TIMESTAMP,
        authorization,
        kind: "verify-calibration-suggestion-approval",
        payload: { calibrationSuggestionRef, approvalDecisionRef },
      });

    const decided = async (suffix: string, decision: ReviewDecisionV1, reason?: string) => {
      const submitted = approvalValue(
        await approvals.submit({
          ...approvalIdentity(projectId, suffix),
          approvalPoint: "calibration-approval",
          targetRef: suggestion,
        }),
      );
      const submissionRef = submitted.submission.approvalSubmissionRef;
      const result = approvalValue(
        await approvals.decide({
          ...approvalIdentity(projectId, `${suffix}-decide`),
          approvalSubmissionRef: submissionRef,
          targetRef: suggestion,
          decision,
          ...(reason === undefined ? {} : { reason }),
        }),
      );
      return { submissionRef, approvalDecisionRef: result.decision.approvalDecisionRef };
    };

    const approved = await decided("approve", {
      reviewType: "calibration-suggestion",
      kind: "approve-draft-creation",
    });
    expect(
      await adapter.verifyCalibrationSuggestionApproval(proofQuery(approved.approvalDecisionRef)),
    ).toMatchObject({
      kind: "succeeded",
      result: {
        kind: "approved-for-draft",
        calibrationSuggestionRef: suggestion,
        approvalSubmissionRef: approved.submissionRef,
        approvalDecisionRef: approved.approvalDecisionRef,
      },
    });

    const rejected = await decided(
      "reject",
      { reviewType: "calibration-suggestion", kind: "reject" },
      "证据不足",
    );
    expect(
      await adapter.verifyCalibrationSuggestionApproval(proofQuery(rejected.approvalDecisionRef)),
    ).toMatchObject({ kind: "succeeded", result: { kind: "rejected" } });

    const returned = await decided(
      "return",
      { reviewType: "calibration-suggestion", kind: "return-for-revision" },
      "请补充偏差依据",
    );
    expect(
      await adapter.verifyCalibrationSuggestionApproval(proofQuery(returned.approvalDecisionRef)),
    ).toMatchObject({ kind: "succeeded", result: { kind: "returned-for-revision" } });

    expect(
      await adapter.verifyCalibrationSuggestionApproval(
        proofQuery({
          kind: "approval-decision",
          reference: { entityId: "approval-decision-missing", versionId: "1" },
        }),
      ),
    ).toEqual({
      kind: "succeeded",
      result: { kind: "not-approved", reason: "decision-not-found" },
    });

    // 目标错配：同一决定对另一条建议，或决定属于其它审批点。
    expect(
      await adapter.verifyCalibrationSuggestionApproval(
        proofQuery(
          approved.approvalDecisionRef,
          targetRef("calibration-suggestion", "suggestion-2"),
        ),
      ),
    ).toEqual({ kind: "succeeded", result: { kind: "not-approved", reason: "target-mismatch" } });

    const otherPoint = approvalValue(
      await approvals.submit({
        ...approvalIdentity(projectId, "other-point"),
        approvalPoint: "identification-acceptance",
        targetRef: targetRef("identification-group", "group-other-point"),
        waitingRunRef: runRef("run-other-point"),
      }),
    );
    const otherDecided = approvalValue(
      await approvals.decide({
        ...approvalIdentity(projectId, "other-point-decide"),
        approvalSubmissionRef: otherPoint.submission.approvalSubmissionRef,
        submissionReason: "核对沉降变化",
        targetRef: targetRef("identification-group", "group-other-point"),
        decision: { reviewType: "identification-group", kind: "approve-unchanged" },
      }),
    );
    expect(
      await adapter.verifyCalibrationSuggestionApproval(
        proofQuery(otherDecided.decision.approvalDecisionRef),
      ),
    ).toEqual({ kind: "succeeded", result: { kind: "not-approved", reason: "target-mismatch" } });
  });

  it("校准批准证明在读取前拒绝非法输入与未获权调用", async () => {
    const projectId = "project-calibration-proof-denied";
    const authorization = authorizationFor(projectId);
    const denied = adapterFor(
      requireFixture(),
      authorization,
      vi.fn(async () => {
        throw new AccessServiceError({
          code: "AUTHORIZATION_DENIED",
          retryable: false,
          stage: "verify.calibration-proof-denied",
          occurredAt: REVIEW_TEST_TIMESTAMP,
          diagnosticRef: {
            kind: "audit-trail",
            reference: { entityId: "review-audit-calibration-proof-denied", versionId: "1" },
          },
          contextRefs: [],
          requiredActions: [
            ...requiredActionsForBranchV1("review-audit.verify-calibration-suggestion-approval"),
          ],
          authorizationPolicyRef: { entityId: "access-policy", versionId: "v1" },
        });
      }),
    );
    const query = CalibrationSuggestionApprovalProofQueryV1Schema.parse({
      queryId: "calibration-proof-denied",
      projectId,
      actorId: authorization.actorId,
      requestedAt: REVIEW_TEST_TIMESTAMP,
      authorization,
      kind: "verify-calibration-suggestion-approval",
      payload: {
        calibrationSuggestionRef: targetRef("calibration-suggestion", "suggestion-denied"),
        approvalDecisionRef: {
          kind: "approval-decision",
          reference: { entityId: "approval-decision-denied", versionId: "1" },
        },
      },
    });
    expect(await denied.adapter.verifyCalibrationSuggestionApproval(query)).toMatchObject({
      kind: "failed",
      error: { code: "AUTHORIZATION_DENIED" },
    });
    expect(denied.verify).toHaveBeenCalledWith(
      expect.objectContaining({ branch: "review-audit.verify-calibration-suggestion-approval" }),
    );

    const { adapter } = adapterFor(requireFixture(), authorization);
    expect(
      await adapter.verifyCalibrationSuggestionApproval({
        ...query,
        payload: { ...query.payload, leaked: true },
      } as unknown as CalibrationSuggestionApprovalProofQueryV1),
    ).toMatchObject({ kind: "failed", error: { code: "UNSUPPORTED_CONTRACT" } });
  });

  it("追溯按工程隔离，命中登记活动时返回审计轨迹引用", async () => {
    const projectId = "project-trace";
    const authorization = authorizationFor(projectId);
    const { adapter } = adapterFor(requireFixture(), authorization);
    const group = targetRef("identification-group", "group-trace");
    const seeded = await seedReviewTask(requireFixture(), {
      projectId,
      suffix: "trace",
      reviewType: "identification-group",
      target: group,
      waitingRunRef: runRef("run-trace"),
      supersededAt: "2029-12-31T00:00:00.000Z",
    });
    const traceQuery = (project: string, subject: ReviewTaskRefV1) =>
      TraceQueryV1Schema.parse({
        queryId: nextId("trace"),
        projectId: project,
        actorId: authorization.actorId,
        requestedAt: REVIEW_TEST_TIMESTAMP,
        authorization: authorizationFor(project),
        kind: "trace",
        payload: {
          subjectRef: subject,
          asOfRecordedAt: REVIEW_TEST_TIMESTAMP,
          includeEvidenceSummary: false,
        },
      });

    expect(await adapter.trace(traceQuery(projectId, seeded.reviewTaskRef))).toMatchObject({
      kind: "succeeded",
      result: { auditTrailRef: { kind: "audit-trail" } },
    });
    expect(
      await adapter.trace(traceQuery("project-trace-other", seeded.reviewTaskRef)),
    ).toMatchObject({
      kind: "succeeded",
      result: { queryResultRef: { kind: "query-result" } },
    });
  });
});

describe.sequential("PostgreSQL review audit read adapter", () => {
  let fixture: ReviewAuditPostgresFixture | undefined;

  beforeAll(async () => {
    fixture = await startReviewAuditFixture();
  }, 180_000);

  afterAll(async () => {
    await fixture?.close().catch(() => undefined);
  });

  const requireFixture = (): ReviewAuditPostgresFixture => {
    if (fixture === undefined) throw new TypeError("fixture is not started");
    return fixture;
  };

  it("审批队列先按单元筛选再分页，重提沿原单元且拒绝跨单元和游标复用", async () => {
    const projectId = "queue-by-unit";
    const auth = authorizationFor(projectId, "actor-1", decisionActionsFor("calibration-approval"));
    const reader = readAdapterFor(requireFixture(), auth);
    const approvals = approvalAdapterFor(requireFixture());
    const unit = (id: string) => ({
      businessSpatialScopeRef: {
        kind: "spatial-scope" as const,
        reference: { entityId: id, versionId: "v1" },
      },
      engineeringProcessRef: {
        kind: "engineering-process" as const,
        reference: { entityId: "process", versionId: "v1" },
      },
    });
    const submit = async (id: string, scope: string) =>
      approvalValue(
        await approvals.submit({
          ...approvalIdentity(projectId, id),
          unit: unit(scope),
          approvalPoint: "calibration-approval",
          targetRef: targetRef("calibration-suggestion", id),
        }),
      ).submission.approvalSubmissionRef;
    const original = await submit("first", "a");
    expect(
      await succeededResult(
        reader,
        readQuery(projectId, auth, "submission-detail", { approvalSubmissionRef: original }),
      ),
    ).toMatchObject({ unit: unit("a") });
    await submit("second", "a");
    const foreign = await submit("third", "b");
    // 旧提交仅在业务目标上登记了单元。
    await requireFixture().postgres.adminPool.query(
      `delete from business.evaluation_unit_placements where project_id=$1 and fact_kind='approval-submission' and fact_entity_id=$2`,
      [projectId, foreign.reference.entityId],
    );
    const query = (scope: string, cursor?: string) => ({
      ...readQuery(projectId, auth, "decision-queue", {
        pageSize: 1,
        ...(cursor ? { cursor } : {}),
      }),
      unit: unit(scope),
    });
    const page = (await succeededResult(reader, query("a"))) as DecisionQueuePageV1;
    expect(page.nextCursor).toBeDefined();
    expect(await reader.read(query("b", page.nextCursor))).toMatchObject({ kind: "failed" });
    const next = (await succeededResult(
      reader,
      query("a", page.nextCursor),
    )) as DecisionQueuePageV1;
    expect(next.nextCursor).toBeUndefined();
    expect([...page.items, ...next.items].map((x) => x.approvalSubmissionRef)).not.toContainEqual(
      foreign,
    );
    const resubmit = {
      approvalSubmissionRef: original,
      targetRef: {
        ...original.targetRef,
        reference: { ...original.targetRef.reference, versionId: "2" },
      },
    };
    expect(
      await approvals.resubmit({
        ...approvalIdentity(projectId, "cross"),
        ...resubmit,
        unit: unit("b"),
      }),
    ).toMatchObject({ kind: "failed", error: { code: "STALE_VERSION" } });
    approvalValue(
      await approvals.resubmit({ ...approvalIdentity(projectId, "retry"), ...resubmit }),
    );
    const other = (await succeededResult(reader, query("b"))) as DecisionQueuePageV1;
    expect(other.items[0]?.approvalSubmissionRef).toEqual(foreign);
    expect(other.nextCursor).toBeUndefined();

    const detail = async () =>
      (await succeededResult(
        reader,
        readQuery(projectId, auth, "submission-detail", { approvalSubmissionRef: foreign }),
      )) as ApprovalSubmissionDetailV1;
    approvalValue(
      await approvals.withdraw({
        ...approvalIdentity(projectId, "withdraw"),
        approvalSubmissionRef: foreign,
      }),
    );
    expect((await detail()).unit).toEqual(unit("b"));
    const resubmitAction = async () =>
      (await detail()).actions.find(
        (action) =>
          action.branch === APPROVAL_POINT_COMMAND_BRANCHES_V1["calibration-approval"].resubmit,
      );
    expect((await resubmitAction())?.availability).toBe("allowed");
    approvalValue(
      await approvals.resubmit({
        ...approvalIdentity(projectId, "amend"),
        approvalSubmissionRef: foreign,
        targetRef: foreign.targetRef,
        reason: "补充提交理由",
      }),
    );
    expect((await resubmitAction())?.availability).toBe("business-unavailable");
  });

  it("提交详情按精确引用返回冻结事实与逐分支动作资格，读授权不等于写授权", async () => {
    const projectId = "project-submission-detail";
    const reader = readAdapterFor(requireFixture(), authorizationFor(projectId));
    const approvals = approvalAdapterFor(requireFixture());
    const suggestion = targetRef("calibration-suggestion", "suggestion-detail");

    const submitted = approvalValue(
      await approvals.submit({
        ...approvalIdentity(projectId, "detail"),
        approvalPoint: "calibration-approval",
        targetRef: suggestion,
      }),
    );
    const submissionRef = submitted.submission.approvalSubmissionRef;
    const detail = (await succeededResult(
      reader,
      readQuery(projectId, authorizationFor(projectId), "submission-detail", {
        approvalSubmissionRef: submissionRef,
      }),
    )) as ApprovalSubmissionDetailV1;
    expect(detail).toMatchObject({
      kind: "submission-detail",
      approvalSubmissionRef: submissionRef,
      status: "submitted",
      projectId,
    });
    expect(detail.actions.map((action) => action.branch)).toEqual(
      expect.arrayContaining([
        APPROVAL_POINT_COMMAND_BRANCHES_V1["calibration-approval"].approve,
        APPROVAL_POINT_COMMAND_BRANCHES_V1["calibration-approval"].return,
        APPROVAL_POINT_COMMAND_BRANCHES_V1["calibration-approval"].withdraw,
        APPROVAL_POINT_COMMAND_BRANCHES_V1["calibration-approval"].resubmit,
      ]),
    );
    const resubmitBranch = APPROVAL_POINT_COMMAND_BRANCHES_V1["calibration-approval"].resubmit;
    expect(
      detail.actions.every(
        (action) =>
          action.availability ===
          (action.branch === resubmitBranch ? "business-unavailable" : "denied"),
      ),
    ).toBe(true);

    const decider = readAdapterFor(
      requireFixture(),
      authorizationFor(projectId, "actor-1", decisionActionsFor("calibration-approval")),
    );
    const decidedDetail = (await succeededResult(
      decider,
      readQuery(
        projectId,
        authorizationFor(projectId, "actor-1", decisionActionsFor("calibration-approval")),
        "submission-detail",
        {
          approvalSubmissionRef: submissionRef,
        },
      ),
    )) as ApprovalSubmissionDetailV1;
    expect(
      decidedDetail.actions.every(
        (action) =>
          action.availability ===
          (action.branch === resubmitBranch ? "business-unavailable" : "allowed"),
      ),
    ).toBe(true);

    approvalValue(
      await approvals.decide({
        ...approvalIdentity(projectId, "detail-decide"),
        approvalSubmissionRef: submissionRef,
        targetRef: suggestion,
        decision: { reviewType: "calibration-suggestion", kind: "return-for-revision" },
        reason: "请补充偏差依据",
      }),
    );
    const terminal = (await succeededResult(
      reader,
      readQuery(projectId, authorizationFor(projectId), "submission-detail", {
        approvalSubmissionRef: submissionRef,
      }),
    )) as ApprovalSubmissionDetailV1;
    expect(terminal).toMatchObject({
      status: "returned",
      decision: { decision: { kind: "return-for-revision" }, reason: "请补充偏差依据" },
    });
    expect(
      terminal.actions.every(
        (action) =>
          action.availability === "business-unavailable" &&
          action.reasonCode === "SUBMISSION_ALREADY_DECIDED",
      ),
    ).toBe(true);

    const unknown = await reader.read(
      readQuery(projectId, authorizationFor(projectId), "submission-detail", {
        approvalSubmissionRef: {
          kind: "approval-submission",
          reference: { entityId: "approval-submission-missing", versionId: "1" },
        },
      }),
    );
    expect(unknown).toMatchObject({ kind: "failed", error: { code: "AUTHORIZATION_DENIED" } });
  });

  it("决定队列只返回待决提交，按审批点筛选并用绑定游标稳定续页", async () => {
    const projectId = "project-decision-queue";
    const authorization = authorizationFor(projectId);
    const reader = readAdapterFor(requireFixture(), authorization);
    const approvals = approvalAdapterFor(requireFixture());

    // 队列按提交时间倒序稳定续页，三条提交必须各有不同提交时间。
    const first = approvalValue(
      await approvals.submit({
        ...approvalIdentity(projectId, "queue-first"),
        issuedAt: "2030-01-01T00:00:01.000Z",
        approvalPoint: "calibration-approval",
        targetRef: targetRef("calibration-suggestion", "suggestion-queue-1"),
      }),
    );
    const second = approvalValue(
      await approvals.submit({
        ...approvalIdentity(projectId, "queue-second"),
        issuedAt: "2030-01-01T00:00:02.000Z",
        approvalPoint: "calibration-approval",
        targetRef: targetRef("calibration-suggestion", "suggestion-queue-2"),
      }),
    );
    const otherPoint = approvalValue(
      await approvals.submit({
        ...approvalIdentity(projectId, "queue-other-point"),
        issuedAt: "2030-01-01T00:00:03.000Z",
        approvalPoint: "identification-acceptance",
        targetRef: targetRef("identification-group", "group-queue"),
        waitingRunRef: runRef("run-queue"),
        reason: "核对沉降变化",
      }),
    );

    const page = (await succeededResult(
      reader,
      readQuery(projectId, authorization, "decision-queue", { pageSize: 1 }),
    )) as DecisionQueuePageV1;
    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toMatchObject({
      approvalSubmissionRef: otherPoint.submission.approvalSubmissionRef,
      approvalPoint: "identification-acceptance",
      status: "submitted",
      stale: false,
    });
    expect(page.nextCursor).toBeDefined();

    const next = (await succeededResult(
      reader,
      readQuery(projectId, authorization, "decision-queue", {
        pageSize: 1,
        cursor: page.nextCursor,
      }),
    )) as DecisionQueuePageV1;
    expect(next.items.map((item) => item.approvalSubmissionRef.reference.entityId)).toEqual([
      second.submission.approvalSubmissionRef.reference.entityId,
    ]);

    const filtered = (await succeededResult(
      reader,
      readQuery(projectId, authorization, "decision-queue", {
        approvalPoint: "calibration-approval",
      }),
    )) as DecisionQueuePageV1;
    expect(filtered.items.map((item) => item.approvalSubmissionRef.reference.entityId)).toEqual([
      second.submission.approvalSubmissionRef.reference.entityId,
      first.submission.approvalSubmissionRef.reference.entityId,
    ]);

    // 游标绑定筛选与授权判定：换筛选复用同一游标必须失败关闭。
    expect(
      await reader.read(
        readQuery(projectId, authorization, "decision-queue", {
          pageSize: 1,
          approvalPoint: "calibration-approval",
          cursor: page.nextCursor,
        }),
      ),
    ).toMatchObject({ kind: "failed", error: { code: "AUTHORIZATION_DENIED" } });

    // 已决定的提交不再进入决定队列。
    approvalValue(
      await approvals.decide({
        ...approvalIdentity(projectId, "queue-decide"),
        approvalSubmissionRef: second.submission.approvalSubmissionRef,
        targetRef: targetRef("calibration-suggestion", "suggestion-queue-2"),
        decision: { reviewType: "calibration-suggestion", kind: "approve-draft-creation" },
      }),
    );
    const afterDecision = (await succeededResult(
      reader,
      readQuery(projectId, authorization, "decision-queue", {
        approvalPoint: "calibration-approval",
      }),
    )) as DecisionQueuePageV1;
    expect(
      afterDecision.items.map((item) => item.approvalSubmissionRef.reference.entityId),
    ).toEqual([first.submission.approvalSubmissionRef.reference.entityId]);
  });

  it("助手发起的运行保留发起人和轮次，近似命令不关联", async () => {
    const projectId = "assistant-audit";
    const auth = authorizationFor(projectId);
    const reader = readAdapterFor(requireFixture(), auth);
    const pool = requireFixture().postgres.adminPool;
    const sessionId = crypto.randomUUID(),
      turnId = crypto.randomUUID(),
      command = crypto.randomUUID();
    await pool.query(
      "insert into business.assistant_sessions(project_id,actor_id,id,info) values($1,$2,$3,'{}')",
      [projectId, auth.actorId, sessionId],
    );
    await pool.query("insert into business.assistant_turns values ($1,$2,$3,$4,1,'{}')", [
      projectId,
      auth.actorId,
      sessionId,
      turnId,
    ]);
    await pool.query(
      "insert into business.assistant_actions(project_id,actor_id,session_id,turn_id,command_id,branch,target) values ($1,$2,$3,$4,$5,'startAssessment','{}')",
      [projectId, auth.actorId, sessionId, turnId, command],
    );
    for (const suffix of [":start-run", ":other", ":read"]) {
      await pool.query(
        `insert into audit.entries(audit_entry_id,project_id,action,target_ref,actor_ref,authorization_context_ref,version_ref,occurred_at,recorded_at,command_id,idempotency_key)
        values ($1,$2,$6,'{}',$3,'{}','{}',$4,$4,$5,$5)`,
        [
          crypto.randomUUID(),
          projectId,
          auth.actorId,
          REVIEW_TEST_TIMESTAMP,
          command + suffix,
          suffix === ":read" ? "artifact.read-succeeded" : "workflow.start-run-bound",
        ],
      );
    }
    const result = (await succeededResult(
      reader,
      readQuery(projectId, auth, "activities", {}),
    )) as ReviewActivityPageV1;
    expect(result.items.map((i) => i.actionCode)).toContain("artifact.read-succeeded");
    const operations = (await succeededResult(
      reader,
      readQuery(projectId, auth, "activities", { sourceType: "operations" }),
    )) as ReviewActivityPageV1;
    expect(operations.items.map((i) => i.actionCode)).toEqual([
      "workflow.start-run-bound",
      "workflow.start-run-bound",
    ]);
    expect(result.items.filter((i) => i.assistant)).toMatchObject([
      {
        actorRef: auth.actorId,
        commandId: command + ":start-run",
        assistant: { sessionId, turnId },
      },
    ]);
  });
  it("活动读按固定排序归并历史事实，续页游标绑定筛选且越权同形失败", async () => {
    const projectId = "project-activities";
    const authorization = authorizationFor(projectId);
    const reader = readAdapterFor(requireFixture(), authorization);
    const group = targetRef("identification-group", "group-activities");
    const older = await seedReviewTask(requireFixture(), {
      projectId,
      suffix: "activities-older",
      reviewType: "identification-group",
      target: group,
      waitingRunRef: runRef("run-activities-older"),
      supersededAt: "2029-12-30T00:00:00.000Z",
    });
    const newer = await seedReviewTask(requireFixture(), {
      projectId,
      suffix: `activities-newer-${"long-reference-".repeat(7)}`,
      reviewType: "identification-group",
      target: group,
      waitingRunRef: runRef("run-activities-newer"),
      supersededAt: "2029-12-31T00:00:00.000Z",
    });

    const first = (await succeededResult(
      reader,
      readQuery(projectId, authorization, "activities", { pageSize: 1 }),
    )) as ReviewActivityPageV1;
    expect(first.items).toHaveLength(1);
    expect(first.items[0]).toMatchObject({
      sourceType: "review-task",
      activityCode: "review.superseded",
      reviewTaskRef: newer.reviewTaskRef,
    });
    expect(first.asOfRecordedAt).toBe(REVIEW_TEST_TIMESTAMP);
    expect(first.nextCursor).toBeDefined();

    const second = (await succeededResult(
      reader,
      readQuery(projectId, authorization, "activities", {
        pageSize: 1,
        cursor: first.nextCursor,
      }),
    )) as ReviewActivityPageV1;
    expect(second.items.map((item) => item.reviewTaskRef?.reference.entityId)).toEqual([
      older.reviewTaskRef.reference.entityId,
    ]);

    // 游标绑定精确主题：换主题复用同一游标必须失败关闭。
    expect(
      await reader.read(
        readQuery(projectId, authorization, "activities", {
          pageSize: 1,
          subjectRef: group,
          cursor: first.nextCursor,
        }),
      ),
    ).toMatchObject({ kind: "failed", error: { code: "AUTHORIZATION_DENIED" } });

    const denied = readAdapterFor(
      requireFixture(),
      authorization,
      vi.fn(async () => {
        throw new Error("denied");
      }),
    );
    expect(await denied.read(readQuery(projectId, authorization, "activities", {}))).toMatchObject({
      kind: "failed",
      error: { code: "AUTHORIZATION_DENIED" },
    });
  });

  it("检查点引用证明只认精确任务、等待运行与请求方", async () => {
    const projectId = "project-checkpoint";
    const authorization = authorizationFor(projectId);
    const reader = readAdapterFor(requireFixture(), authorization);
    const parentRunRef = runRef("run-checkpoint");
    const seeded = await seedReviewTask(requireFixture(), {
      projectId,
      suffix: "checkpoint",
      reviewType: "identification-group",
      target: targetRef("identification-group", "group-checkpoint"),
      waitingRunRef: parentRunRef,
      requestedBy: "actor-1",
    });
    const input = {
      projectId,
      actorId: authorization.actorId,
      invocationId: "checkpoint-proof",
      requestedAt: REVIEW_TEST_TIMESTAMP,
      authorization,
      taskRef: seeded.reviewTaskRef,
      parentRunRef,
    };
    expect(await reader.verifyCheckpointReference(input)).toBe(true);
    expect(
      await reader.verifyCheckpointReference({
        ...input,
        actorId: "actor-2",
        authorization: authorizationFor(projectId, "actor-2"),
      }),
    ).toBe(false);
    expect(
      await reader.verifyCheckpointReference({ ...input, parentRunRef: runRef("run-other") }),
    ).toBe(false);
  });
});
