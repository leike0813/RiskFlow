import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { AtomicCommitReceiptV1 } from "@riskflow/core/persistence";
import {
  ReviewAuditReadQueryV1Schema,
  type ApprovalCommandResultV1,
  type ApprovalDecideCommandV1,
  type ApprovalResubmitCommandV1,
  type ApprovalResultV1,
  type ApprovalSubmissionRefV1,
  type ApprovalSubmissionWriteResultV1,
  type ApprovalSubmitCommandV1,
  type ApprovalWithdrawCommandV1,
} from "@riskflow/core/review-audit";
import type {
  AuthorizationContextV2,
  ModuleErrorV1,
  ReviewDecisionV1,
  ReviewTargetRefV1,
  WorkflowRunRefV1,
} from "@riskflow/contracts/ports";
import type { ApprovalPointV1 } from "@riskflow/contracts/vocabulary";

import { createPostgresRuntime } from "../../src/postgres/pool.js";
import {
  bindPostgresTransaction,
  createPostgresTransactionContext,
  unbindPostgresTransaction,
} from "../../src/postgres/transaction-unit.js";
import * as approvalMigration from "../../src/postgres/migrations/review-audit/reshape-command-and-read-surfaces/000077_approval_submissions_and_decisions.js";
import { PostgresApprovalAdapter, PostgresReviewAuditRead } from "../../src/review-audit/index.js";
import {
  REVIEW_TEST_TIMESTAMP,
  startReviewAuditFixture,
  type ReviewAuditPostgresFixture,
} from "./fixture.js";

const nextId = (() => {
  let count = 0;
  return (prefix: string): string => `${prefix}-${++count}`;
})();

const authorizationContextRefFor = (projectId: string) => ({
  kind: "authorization-context" as const,
  reference: { entityId: `authorization-${projectId}`, versionId: "1" },
});

const authorizationFor = (projectId: string, actorId = "actor-1"): AuthorizationContextV2 => ({
  schemaVersion: "2",
  authorizationContextRef: authorizationContextRefFor(projectId),
  actorId,
  projectId,
  grantedActions: ["read-audit-and-trace"],
  spatialScopeRefs: [],
  sourceAccessGrantRefs: [],
  authorizationPolicyRef: { entityId: "access-policy", versionId: "v1" },
  decidedAt: REVIEW_TEST_TIMESTAMP,
  invocation: { kind: "human" },
});

const identity = (projectId: string, suffix: string, actorId = "actor-1") => ({
  projectId,
  commandId: nextId(`command-${suffix}`),
  idempotencyKey: nextId(`idempotency-${suffix}`),
  actorId,
  issuedAt: REVIEW_TEST_TIMESTAMP,
  authorizationContextRef: authorizationContextRefFor(projectId),
});

const groupTarget = (entityId: string, versionId = "1"): ReviewTargetRefV1 =>
  ({ kind: "identification-group", reference: { entityId, versionId } }) as ReviewTargetRefV1;
const suggestionTarget = (entityId: string, versionId = "1"): ReviewTargetRefV1 =>
  ({ kind: "calibration-suggestion", reference: { entityId, versionId } }) as ReviewTargetRefV1;
const waitingRun = (entityId: string): WorkflowRunRefV1 =>
  ({ kind: "workflow-run", reference: { entityId, versionId: "1" } }) as WorkflowRunRefV1;

const submitCommand = (input: {
  readonly projectId: string;
  readonly suffix: string;
  readonly approvalPoint: ApprovalPointV1;
  readonly targetRef: ReviewTargetRefV1;
  readonly waitingRunRef?: WorkflowRunRefV1;
  readonly actorId?: string;
}): ApprovalSubmitCommandV1 => ({
  ...identity(input.projectId, input.suffix, input.actorId),
  approvalPoint: input.approvalPoint,
  targetRef: input.targetRef,
  ...(input.waitingRunRef === undefined ? {} : { waitingRunRef: input.waitingRunRef }),
});

const decideCommand = (input: {
  readonly projectId: string;
  readonly suffix: string;
  readonly approvalSubmissionRef: ApprovalSubmissionRefV1;
  readonly targetRef: ReviewTargetRefV1;
  readonly decision: ReviewDecisionV1;
  readonly reason?: string;
  readonly actorId?: string;
}): ApprovalDecideCommandV1 => ({
  ...identity(input.projectId, input.suffix, input.actorId),
  approvalSubmissionRef: input.approvalSubmissionRef,
  targetRef: input.targetRef,
  decision: input.decision,
  ...(input.reason === undefined ? {} : { reason: input.reason }),
});

const withdrawCommand = (input: {
  readonly projectId: string;
  readonly suffix: string;
  readonly approvalSubmissionRef: ApprovalSubmissionRefV1;
}): ApprovalWithdrawCommandV1 => ({
  ...identity(input.projectId, input.suffix),
  approvalSubmissionRef: input.approvalSubmissionRef,
});

const resubmitCommand = (input: {
  readonly projectId: string;
  readonly suffix: string;
  readonly approvalSubmissionRef: ApprovalSubmissionRefV1;
  readonly targetRef: ReviewTargetRefV1;
}): ApprovalResubmitCommandV1 => ({
  ...identity(input.projectId, input.suffix),
  approvalSubmissionRef: input.approvalSubmissionRef,
  targetRef: input.targetRef,
});

const succeeded = <T>(
  result: ApprovalCommandResultV1<T>,
): { readonly value: T; readonly receipt: AtomicCommitReceiptV1 } => {
  if (result.kind !== "succeeded") {
    throw new TypeError(`expected a succeeded command, got ${result.error.code}`);
  }
  return { value: result.value, receipt: result.receipt };
};

const failed = <T>(result: ApprovalCommandResultV1<T>): ModuleErrorV1 => {
  if (result.kind !== "failed") throw new TypeError("expected a failed command");
  return result.error;
};

const createdOk = (result: ApprovalResultV1<ApprovalSubmissionWriteResultV1>) => {
  if (!result.ok)
    throw new TypeError(`expected an in-transaction creation, got ${result.reasonCode}`);
  return result.value;
};

const approveCalibration: ReviewDecisionV1 = {
  reviewType: "calibration-suggestion",
  kind: "approve-draft-creation",
};

describe.sequential("PostgreSQL approval adapter", () => {
  let fixture: ReviewAuditPostgresFixture | undefined;

  const requireFixture = (): ReviewAuditPostgresFixture => {
    if (fixture === undefined) throw new TypeError("fixture is not started");
    return fixture;
  };

  const adapterFor = (): PostgresApprovalAdapter =>
    new PostgresApprovalAdapter({
      db: requireFixture().runtime.db,
      transactionUnit: requireFixture().transactionUnit,
      now: () => new Date("2030-01-01T00:00:01.000Z"),
    });

  const countsFor = async (projectId: string) => {
    const result = await requireFixture().postgres.adminPool.query<{
      submissions: string;
      decisions: string;
      rejections: string;
      audit: string;
      receipts: string;
      outbox: string;
    }>(
      `SELECT
         (SELECT count(*)::text FROM business.approval_submissions WHERE project_id = $1) AS submissions,
         (SELECT count(*)::text FROM business.approval_decisions WHERE project_id = $1) AS decisions,
         (SELECT count(*)::text FROM audit.approval_rejections WHERE project_id = $1) AS rejections,
         (SELECT count(*)::text FROM audit.entries WHERE project_id = $1) AS audit,
         (SELECT count(*)::text FROM business.command_receipts WHERE project_id = $1) AS receipts,
         (SELECT count(*)::text FROM outbox.events WHERE project_id = $1) AS outbox`,
      [projectId],
    );
    return result.rows[0]!;
  };

  const submissionStatus = async (approvalSubmissionId: string): Promise<string> => {
    const result = await requireFixture().postgres.adminPool.query<{ status: string }>(
      "SELECT status FROM business.approval_submissions WHERE approval_submission_id = $1",
      [approvalSubmissionId],
    );
    return result.rows[0]!.status;
  };

  beforeAll(async () => {
    fixture = await startReviewAuditFixture();
  }, 180_000);

  afterAll(async () => {
    await fixture?.close().catch(() => undefined);
  });

  it("migration creates the approval tables and keeps them append-only for the app role", async () => {
    const adminPool = requireFixture().postgres.adminPool;
    const tables = await adminPool.query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'business' AND table_name IN ('approval_submissions', 'approval_decisions') ORDER BY table_name",
    );
    expect(tables.rows.map((row) => row.table_name)).toEqual([
      "approval_decisions",
      "approval_submissions",
    ]);
    const rejections = await adminPool.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'audit' AND table_name = 'approval_rejections'",
    );
    expect(rejections.rows).toHaveLength(1);
    const viewColumns = await adminPool.query<{ column_name: string }>(
      "SELECT column_name FROM information_schema.columns WHERE table_schema = 'audit' AND table_name = 'review_activity_v1' AND column_name IN ('approval_submission_ref', 'approval_decision_ref') ORDER BY column_name",
    );
    expect(viewColumns.rows.map((row) => row.column_name)).toEqual([
      "approval_decision_ref",
      "approval_submission_ref",
    ]);
    const triggerFunction = await adminPool.query<{
      app_execute: boolean;
      public_execute: boolean;
    }>(
      "SELECT has_function_privilege('riskflow_app', 'business.reject_approval_submission_terminal_rewrite()', 'EXECUTE') AS app_execute, has_function_privilege('public', 'business.reject_approval_submission_terminal_rewrite()', 'EXECUTE') AS public_execute",
    );
    expect(triggerFunction.rows[0]).toEqual({ app_execute: false, public_execute: false });

    const appPool = new Pool(requireFixture().postgres.app);
    try {
      await expect(
        appPool.query("UPDATE business.approval_decisions SET reason = reason"),
      ).rejects.toBeDefined();
      await expect(appPool.query("DELETE FROM business.approval_decisions")).rejects.toBeDefined();
      await expect(
        appPool.query("UPDATE audit.approval_rejections SET reason_code = reason_code"),
      ).rejects.toBeDefined();
      await expect(appPool.query("DELETE FROM audit.approval_rejections")).rejects.toBeDefined();
      await expect(
        appPool.query("UPDATE business.approval_submissions SET submitted_by = submitted_by"),
      ).rejects.toBeDefined();
      await expect(
        appPool.query("DELETE FROM business.approval_submissions"),
      ).rejects.toBeDefined();
    } finally {
      await appPool.end();
    }
  });

  it("migration supports down and up", async () => {
    const migrator = createPostgresRuntime(requireFixture().postgres.migrator, "riskflow_migrator");
    try {
      await approvalMigration.down(migrator.db);
      await approvalMigration.up(migrator.db);
    } finally {
      await migrator.close();
    }
  });

  it("submit freezes the approval point and object version and replays by idempotency key", async () => {
    const projectId = "project-approval-submit";
    const adapter = adapterFor();
    const command = submitCommand({
      projectId,
      suffix: "submit",
      approvalPoint: "identification-acceptance",
      targetRef: groupTarget("group-1"),
      waitingRunRef: waitingRun("run-1"),
    });
    const first = succeeded(await adapter.submit(command));
    expect(first.value.submission.status).toBe("submitted");
    expect(first.value.submission.projectId).toBe(projectId);
    expect(first.value.submission.submittedByActorId).toBe("actor-1");
    expect(first.value.submission.approvalSubmissionRef.approvalPoint).toBe(
      "identification-acceptance",
    );
    expect(first.value.submission.approvalSubmissionRef.targetRef).toEqual(groupTarget("group-1"));
    expect(first.value.submission.waitingRunRef).toEqual(waitingRun("run-1"));
    expect(first.value.superseded).toBeUndefined();
    expect(first.receipt.replayed).toBe(false);
    const submissionId = first.value.submission.approvalSubmissionRef.reference.entityId;

    const replay = succeeded(await adapter.submit(command));
    expect(replay.receipt.replayed).toBe(true);
    expect(replay.value.submission.approvalSubmissionRef.reference.entityId).toBe(submissionId);

    const again = succeeded(
      await adapter.submit(
        submitCommand({
          projectId,
          suffix: "submit-again",
          approvalPoint: "identification-acceptance",
          targetRef: groupTarget("group-1"),
          waitingRunRef: waitingRun("run-1"),
        }),
      ),
    );
    expect(again.value.submission.approvalSubmissionRef.reference.entityId).toBe(submissionId);
    expect(
      failed(
        await adapter.submit({
          ...command,
          commandId: "other-run",
          idempotencyKey: "other-run",
          waitingRunRef: waitingRun("run-2"),
        }),
      ).code,
    ).toBe("STALE_VERSION");

    expect(await countsFor(projectId)).toEqual({
      submissions: "1",
      decisions: "0",
      rejections: "0",
      audit: "2",
      receipts: "2",
      outbox: "2",
    });
    const auditActions = await requireFixture().postgres.adminPool.query<{ action: string }>(
      "SELECT action FROM audit.entries WHERE project_id = $1 ORDER BY action",
      [projectId],
    );
    expect(auditActions.rows.map((row) => row.action)).toEqual([
      "approval.submit",
      "approval.submit",
    ]);
    const events = await requireFixture().postgres.adminPool.query<{ event_type: string }>(
      "SELECT event_type FROM outbox.events WHERE project_id = $1 ORDER BY event_type",
      [projectId],
    );
    expect(events.rows.map((row) => row.event_type)).toEqual([
      "approval.submitted.v1",
      "approval.submitted.v1",
    ]);
  });

  it("submit rejects a blocking point without a waiting run and a target of another point", async () => {
    const projectId = "project-approval-submit-rejected";
    const adapter = adapterFor();
    const withoutRun = await adapter.submit(
      submitCommand({
        projectId,
        suffix: "no-run",
        approvalPoint: "identification-acceptance",
        targetRef: groupTarget("group-2"),
      }),
    );
    expect(failed(withoutRun).code).toBe("UNSUPPORTED_CONTRACT");
    const mismatched = await adapter.submit(
      submitCommand({
        projectId,
        suffix: "mismatch",
        approvalPoint: "scoring-acceptance",
        targetRef: groupTarget("group-3"),
      }),
    );
    expect(failed(mismatched).code).toBe("UNSUPPORTED_CONTRACT");
    expect(await countsFor(projectId)).toEqual({
      submissions: "0",
      decisions: "0",
      rejections: "0",
      audit: "0",
      receipts: "0",
      outbox: "0",
    });
  });

  it("a new object version supersedes the pending submission", async () => {
    const projectId = "project-approval-supersede";
    const adapter = adapterFor();
    const first = succeeded(
      await adapter.submit(
        submitCommand({
          projectId,
          suffix: "v1",
          approvalPoint: "identification-acceptance",
          targetRef: groupTarget("group-4", "1"),
          waitingRunRef: waitingRun("run-4"),
        }),
      ),
    );
    const second = succeeded(
      await adapter.submit(
        submitCommand({
          projectId,
          suffix: "v2",
          approvalPoint: "identification-acceptance",
          targetRef: groupTarget("group-4", "2"),
          waitingRunRef: waitingRun("run-4"),
        }),
      ),
    );
    expect(second.value.submission.approvalSubmissionRef.targetRef.reference.versionId).toBe("2");
    expect(second.value.superseded?.approvalSubmissionRef.reference.entityId).toBe(
      first.value.submission.approvalSubmissionRef.reference.entityId,
    );
    expect(second.value.superseded?.status).toBe("superseded");
    expect(second.value.superseded?.supersededByActor).toBe("actor-1");
    expect(
      await submissionStatus(first.value.submission.approvalSubmissionRef.reference.entityId),
    ).toBe("superseded");
    const activities = await requireFixture().postgres.adminPool.query<{ activity_code: string }>(
      "SELECT activity_code FROM audit.review_activity_v1 WHERE project_id = $1 ORDER BY activity_code",
      [projectId],
    );
    expect(activities.rows.map((row) => row.activity_code)).toEqual([
      "approval.submitted",
      "approval.submitted",
      "approval.superseded",
    ]);
  });

  it("补充理由重提沿原等待读取新决定，旧提交仍然只读且不能再次重提", async () => {
    const projectId = "approval-amendment";
    const adapter = adapterFor();
    const run = waitingRun("assessment");
    const targetRef = {
      kind: "content-artifact",
      reference: { entityId: "score", versionId: "v1" },
    } as const;
    const original = succeeded(
      await adapter.submit(
        submitCommand({
          projectId,
          suffix: "score",
          approvalPoint: "scoring-acceptance",
          targetRef,
          waitingRunRef: run,
        }),
      ),
    ).value.submission.approvalSubmissionRef;
    succeeded(
      await adapter.withdraw(
        withdrawCommand({ projectId, suffix: "withdraw", approvalSubmissionRef: original }),
      ),
    );
    const amended = (suffix: string) =>
      adapter.resubmit({
        ...resubmitCommand({ projectId, suffix, approvalSubmissionRef: original, targetRef }),
        reason: "补充测点依据",
      });
    const replacement = succeeded(await amended("amend")).value.submission;
    expect(replacement).toMatchObject({
      submissionReason: "补充测点依据",
      approvalSubmissionRef: {
        originalSubmission: original.reference,
        reference: { versionId: "2" },
      },
    });
    expect(failed(await amended("duplicate")).code).toBe("STALE_VERSION");
    const accepted = succeeded(
      await adapter.decide(
        decideCommand({
          projectId,
          suffix: "accept",
          approvalSubmissionRef: replacement.approvalSubmissionRef,
          targetRef,
          decision: { reviewType: "assessment-scoring", kind: "approve-candidate" },
        }),
      ),
    );
    expect(await adapter.readDecisionForWaiting(projectId, original, run)).toEqual(
      accepted.value.decision,
    );
    expect(
      await adapter.readDecisionForWaiting(projectId, original, waitingRun("other")),
    ).toBeUndefined();
    expect(await adapter.readDecisionForSubmission(projectId, original, run)).toBeUndefined();
    expect(await submissionStatus(original.reference.entityId)).toBe("withdrawn");
  });

  it("withdraw is only possible while the submission is pending", async () => {
    const projectId = "project-approval-withdraw";
    const adapter = adapterFor();
    const submitted = succeeded(
      await adapter.submit(
        submitCommand({
          projectId,
          suffix: "withdraw",
          approvalPoint: "calibration-approval",
          targetRef: suggestionTarget("suggestion-1"),
        }),
      ),
    );
    const submissionRef = submitted.value.submission.approvalSubmissionRef;
    const withdrawn = succeeded(
      await adapter.withdraw(
        withdrawCommand({ projectId, suffix: "withdraw", approvalSubmissionRef: submissionRef }),
      ),
    );
    expect(withdrawn.value.status).toBe("withdrawn");
    expect(withdrawn.value.withdrawnAt).toBeDefined();
    const again = await adapter.withdraw(
      withdrawCommand({
        projectId,
        suffix: "withdraw-again",
        approvalSubmissionRef: submissionRef,
      }),
    );
    expect(failed(again).code).toBe("STALE_VERSION");
    expect(await submissionStatus(submissionRef.reference.entityId)).toBe("withdrawn");
    const counts = await countsFor(projectId);
    expect(counts.rejections).toBe("0");
    expect(counts.audit).toBe("2");
  });

  it.each([false, true])("直接采纳只决定一次，已有操作员提交=%s", async (pending) => {
    const projectId = nextId("project-adoption");
    const adapter = adapterFor();
    const targetRef = {
      kind: "recommendation-candidate",
      reference: { entityId: "candidate", versionId: "1" },
    } as const;
    if (pending)
      succeeded(
        await adapter.submit({
          ...identity(projectId, "propose", "operator"),
          approvalPoint: "response-adoption",
          targetRef,
          reason: "现场沉降超限",
        }),
      );
    const command = {
      ...identity(projectId, "adopt", "admin"),
      targetRef,
      decision: {
        reviewType: "response-candidate",
        kind: "submit-revised-candidate",
        revisedCandidateRef: targetRef,
      },
    } as const;
    const { submission, decision } = succeeded(await adapter.decide(command)).value;
    expect(submission.status).toBe("approved");
    expect(submission.submittedByActorId).toBe(pending ? "operator" : "admin");
    if (pending) expect(submission.submissionReason).toBe("现场沉降超限");
    expect(decision.decidedByActorId).toBe("admin");
    expect(succeeded(await adapter.decide(command)).value.decision).toEqual(decision);
    expect(await countsFor(projectId)).toMatchObject({ submissions: "1", decisions: "1" });
  });

  it("decide approves exactly once and keeps the decided submission immutable", async () => {
    const projectId = "project-approval-decide";
    const adapter = adapterFor();
    const submitted = succeeded(
      await adapter.submit(
        submitCommand({
          projectId,
          suffix: "decide",
          approvalPoint: "calibration-approval",
          targetRef: suggestionTarget("suggestion-2"),
        }),
      ),
    );
    const submissionRef = submitted.value.submission.approvalSubmissionRef;
    const decided = succeeded(
      await adapter.decide(
        decideCommand({
          projectId,
          suffix: "decide",
          approvalSubmissionRef: submissionRef,
          targetRef: suggestionTarget("suggestion-2"),
          decision: approveCalibration,
        }),
      ),
    );
    expect(decided.value.submission.status).toBe("approved");
    expect(decided.value.submission.approvalDecisionRef).toEqual(
      decided.value.decision.approvalDecisionRef,
    );
    expect(decided.value.decision.decision).toEqual(approveCalibration);
    expect(decided.value.decision.decidedByActorId).toBe("actor-1");

    const second = await adapter.decide(
      decideCommand({
        projectId,
        suffix: "decide-again",
        approvalSubmissionRef: submissionRef,
        targetRef: suggestionTarget("suggestion-2"),
        decision: { reviewType: "calibration-suggestion", kind: "reject" },
        reason: "重复决定",
      }),
    );
    expect(failed(second).code).toBe("STALE_VERSION");
    const counts = await countsFor(projectId);
    expect(counts.decisions).toBe("1");
    expect(counts.rejections).toBe("1");
    expect(counts.audit).toBe("2");

    const appPool = new Pool(requireFixture().postgres.app);
    try {
      await expect(
        appPool.query(
          "UPDATE business.approval_submissions SET status = 'withdrawn' WHERE approval_submission_id = $1",
          [submissionRef.reference.entityId],
        ),
      ).rejects.toBeDefined();
    } finally {
      await appPool.end();
    }
    expect(await submissionStatus(submissionRef.reference.entityId)).toBe("approved");
  });

  it("a return decision requires a reason and leaves the submission pending until then", async () => {
    const projectId = "project-approval-return";
    const adapter = adapterFor();
    const submitted = succeeded(
      await adapter.submit(
        submitCommand({
          projectId,
          suffix: "return",
          approvalPoint: "calibration-approval",
          targetRef: suggestionTarget("suggestion-3"),
        }),
      ),
    );
    const submissionRef = submitted.value.submission.approvalSubmissionRef;
    const withoutReason = await adapter.decide(
      decideCommand({
        projectId,
        suffix: "return-without-reason",
        approvalSubmissionRef: submissionRef,
        targetRef: suggestionTarget("suggestion-3"),
        decision: { reviewType: "calibration-suggestion", kind: "return-for-revision" },
      }),
    );
    expect(failed(withoutReason).code).toBe("UNSUPPORTED_CONTRACT");
    expect(await submissionStatus(submissionRef.reference.entityId)).toBe("submitted");
    const counts = await countsFor(projectId);
    expect(counts.decisions).toBe("0");
    expect(counts.rejections).toBe("0");

    const returned = succeeded(
      await adapter.decide(
        decideCommand({
          projectId,
          suffix: "return",
          approvalSubmissionRef: submissionRef,
          targetRef: suggestionTarget("suggestion-3"),
          decision: { reviewType: "calibration-suggestion", kind: "return-for-revision" },
          reason: "证据不足",
        }),
      ),
    );
    expect(returned.value.submission.status).toBe("returned");
    expect(returned.value.decision.reason).toBe("证据不足");
  });

  it("decide rejects a stale target version and an unknown submission", async () => {
    const projectId = "project-approval-stale";
    const adapter = adapterFor();
    const submitted = succeeded(
      await adapter.submit(
        submitCommand({
          projectId,
          suffix: "stale",
          approvalPoint: "calibration-approval",
          targetRef: suggestionTarget("suggestion-4", "1"),
        }),
      ),
    );
    const submissionRef = submitted.value.submission.approvalSubmissionRef;
    const stale = await adapter.decide(
      decideCommand({
        projectId,
        suffix: "stale-target",
        approvalSubmissionRef: submissionRef,
        targetRef: suggestionTarget("suggestion-4", "2"),
        decision: approveCalibration,
      }),
    );
    expect(failed(stale).code).toBe("STALE_VERSION");
    const unknownRef: ApprovalSubmissionRefV1 = {
      kind: "approval-submission",
      reference: { entityId: "approval-submission-unknown", versionId: "1" },
      approvalPoint: "calibration-approval",
      targetRef: suggestionTarget("suggestion-missing", "1"),
    };
    const missing = await adapter.decide(
      decideCommand({
        projectId,
        suffix: "missing",
        approvalSubmissionRef: unknownRef,
        targetRef: suggestionTarget("suggestion-missing", "1"),
        decision: approveCalibration,
      }),
    );
    expect(failed(missing).code).toBe("ENTITY_NOT_FOUND");
    const counts = await countsFor(projectId);
    expect(counts.decisions).toBe("0");
    expect(counts.rejections).toBe("2");
    expect(await submissionStatus(submissionRef.reference.entityId)).toBe("submitted");
  });

  it("resubmit creates a new submission and never rewrites a decided one", async () => {
    const projectId = "project-approval-resubmit";
    const adapter = adapterFor();
    const first = succeeded(
      await adapter.submit(
        submitCommand({
          projectId,
          suffix: "resubmit",
          approvalPoint: "calibration-approval",
          targetRef: suggestionTarget("suggestion-5", "1"),
        }),
      ),
    );
    const firstRef = first.value.submission.approvalSubmissionRef;
    const resubmitted = succeeded(
      await adapter.resubmit(
        resubmitCommand({
          projectId,
          suffix: "resubmit",
          approvalSubmissionRef: firstRef,
          targetRef: suggestionTarget("suggestion-5", "2"),
        }),
      ),
    );
    const secondRef = resubmitted.value.submission.approvalSubmissionRef;
    expect(secondRef.targetRef.reference.versionId).toBe("2");
    expect(secondRef.approvalPoint).toBe("calibration-approval");
    expect(resubmitted.value.superseded?.approvalSubmissionRef.reference.entityId).toBe(
      firstRef.reference.entityId,
    );
    expect(await submissionStatus(firstRef.reference.entityId)).toBe("superseded");

    succeeded(
      await adapter.decide(
        decideCommand({
          projectId,
          suffix: "resubmit-decide",
          approvalSubmissionRef: secondRef,
          targetRef: suggestionTarget("suggestion-5", "2"),
          decision: approveCalibration,
        }),
      ),
    );
    const afterDecision = succeeded(
      await adapter.resubmit(
        resubmitCommand({
          projectId,
          suffix: "resubmit-after-decision",
          approvalSubmissionRef: secondRef,
          targetRef: suggestionTarget("suggestion-5", "3"),
        }),
      ),
    );
    expect(afterDecision.value.superseded).toBeUndefined();
    expect(await submissionStatus(secondRef.reference.entityId)).toBe("approved");
  });

  it("in-transaction creation writes the submission without a command receipt or audit", async () => {
    const projectId = "project-approval-in-transaction";
    const adapter = adapterFor();
    const create = async (targetRef: ReviewTargetRefV1, suffix: string) => {
      const context = createPostgresTransactionContext();
      let result: ApprovalResultV1<ApprovalSubmissionWriteResultV1> | undefined;
      await requireFixture()
        .runtime.db.transaction()
        .execute(async (transaction) => {
          bindPostgresTransaction(context, transaction);
          try {
            result = await adapter.createSubmissionInTransaction(context, {
              projectId,
              commandId: nextId(`command-${suffix}`),
              approvalPoint: "calibration-approval",
              targetRef,
              submittedByActorId: "actor-1",
              submittedAt: REVIEW_TEST_TIMESTAMP,
            });
          } finally {
            unbindPostgresTransaction(context);
          }
        });
      if (result === undefined) throw new TypeError("in-transaction creation did not return");
      return createdOk(result);
    };

    const created = await create(suggestionTarget("suggestion-6", "1"), "in-transaction");
    expect(created.submission.status).toBe("submitted");
    expect(created.superseded).toBeUndefined();
    expect(await countsFor(projectId)).toEqual({
      submissions: "1",
      decisions: "0",
      rejections: "0",
      audit: "0",
      receipts: "0",
      outbox: "0",
    });
    const view = await requireFixture().postgres.adminPool.query<{
      activity_code: string;
      source_type: string;
    }>("SELECT activity_code, source_type FROM audit.review_activity_v1 WHERE project_id = $1", [
      projectId,
    ]);
    expect(view.rows).toEqual([
      { activity_code: "approval.submitted", source_type: "approval-submission" },
    ]);

    const existing = await create(suggestionTarget("suggestion-6", "1"), "in-transaction-again");
    expect(existing.submission.approvalSubmissionRef.reference.entityId).toBe(
      created.submission.approvalSubmissionRef.reference.entityId,
    );
    const next = await create(suggestionTarget("suggestion-6", "2"), "in-transaction-next");
    expect(next.superseded?.approvalSubmissionRef.reference.entityId).toBe(
      created.submission.approvalSubmissionRef.reference.entityId,
    );
    expect((await countsFor(projectId)).submissions).toBe("2");
  });

  it("activity projection covers approval facts once and locates them by submission reference", async () => {
    const projectId = "project-approval-activities";
    const adapter = adapterFor();
    const authorization = authorizationFor(projectId);
    const submitted = succeeded(
      await adapter.submit(
        submitCommand({
          projectId,
          suffix: "activities",
          approvalPoint: "calibration-approval",
          targetRef: suggestionTarget("suggestion-7"),
        }),
      ),
    );
    const submissionRef = submitted.value.submission.approvalSubmissionRef;
    succeeded(
      await adapter.decide(
        decideCommand({
          projectId,
          suffix: "activities",
          approvalSubmissionRef: submissionRef,
          targetRef: suggestionTarget("suggestion-7"),
          decision: approveCalibration,
        }),
      ),
    );
    // 适配器记录时点为 00:00:01Z，读取时点必须不早于它，否则按 recorded_at 上界被排除。
    const asOfRecordedAt = "2030-01-01T00:00:02.000Z";
    const verified = async () => ({
      context: authorization,
      contextRef: authorization.authorizationContextRef,
      redacted: false,
    });
    const reader = new PostgresReviewAuditRead({
      db: requireFixture().runtime.db,
      authorization: { verify: verified, authorizeBusinessAction: verified },
      now: () => new Date("2030-01-01T00:00:05.000Z"),
    });
    const page = await reader.read(
      ReviewAuditReadQueryV1Schema.parse({
        queryId: nextId("query-activities"),
        projectId,
        actorId: authorization.actorId,
        requestedAt: REVIEW_TEST_TIMESTAMP,
        authorization,
        kind: "activities",
        payload: { asOfRecordedAt },
      }),
    );
    if (page.kind !== "succeeded" || page.result.kind !== "activities") {
      throw new TypeError("expected an activities page");
    }
    expect(page.result.items.map((item) => item.activityCode).sort()).toEqual([
      "approval.decided",
      "approval.submitted",
    ]);
    expect(
      page.result.items.some((item) => item.actionCode?.startsWith("approval.") === true),
    ).toBe(false);

    const bySubject = await reader.read(
      ReviewAuditReadQueryV1Schema.parse({
        queryId: nextId("query-activities-subject"),
        projectId,
        actorId: authorization.actorId,
        requestedAt: REVIEW_TEST_TIMESTAMP,
        authorization,
        kind: "activities",
        payload: {
          asOfRecordedAt,
          subjectRef: {
            kind: "approval-submission",
            reference: {
              entityId: submissionRef.reference.entityId,
              versionId: submissionRef.reference.versionId,
            },
          },
        },
      }),
    );
    if (bySubject.kind !== "succeeded" || bySubject.result.kind !== "activities") {
      throw new TypeError("expected an activities page");
    }
    expect(bySubject.result.items).toHaveLength(2);
  });

  it("todo narrow read lists only undecided submissions in stable order and pages by cursor", async () => {
    const projectId = "project-approval-todo";
    const adapter = adapterFor();
    const authorization = authorizationFor(projectId);
    const submissions = [];
    for (const suffix of ["todo-a", "todo-b", "todo-c"]) {
      const created = succeeded(
        await adapter.submit(
          submitCommand({
            projectId,
            suffix,
            approvalPoint: "calibration-approval",
            targetRef: suggestionTarget(`suggestion-${suffix}`),
          }),
        ),
      );
      submissions.push(created.value.submission);
    }
    // 已决定的提交不再属于待办。
    succeeded(
      await adapter.decide(
        decideCommand({
          projectId,
          suffix: "todo-decide",
          approvalSubmissionRef: submissions[0]!.approvalSubmissionRef,
          targetRef: suggestionTarget("suggestion-todo-a"),
          decision: approveCalibration,
        }),
      ),
    );
    const verified = async () => ({
      context: authorization,
      contextRef: authorization.authorizationContextRef,
      redacted: false,
    });
    const reader = new PostgresReviewAuditRead({
      db: requireFixture().runtime.db,
      authorization: { verify: verified, authorizeBusinessAction: verified },
      now: () => new Date("2030-01-01T00:00:05.000Z"),
    });
    const todoRequest = (input: {
      readonly queryId: string;
      readonly pageSize: number;
      readonly source?: string;
      readonly after?: unknown;
      readonly authorization?: unknown;
    }) =>
      ({
        queryId: input.queryId,
        projectId,
        actorId: authorization.actorId,
        requestedAt: REVIEW_TEST_TIMESTAMP,
        authorization: input.authorization ?? authorization,
        source: input.source ?? "reviews",
        asOf: "2030-01-01T00:00:02.000000Z",
        pageSize: input.pageSize,
        ...(input.after === undefined ? {} : { after: input.after }),
      }) as never;

    const all = await reader.readTodo(todoRequest({ queryId: nextId("query-todo"), pageSize: 50 }));
    if (all.kind !== "ready") throw new TypeError("expected a todo page");
    expect(all.items).toHaveLength(2);
    expect(all.items.map((item) => item.subjectRef.reference.entityId)).toEqual(
      [submissions[1]!, submissions[2]!]
        .map((submission) => submission.approvalSubmissionRef.reference.entityId)
        .sort(),
    );
    for (const item of all.items) {
      expect(item.source).toBe("reviews");
      expect(item.subjectRef.kind).toBe("approval-submission");
      expect(item.item.status).toBe("submitted");
      expect(item.submittedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/u);
      expect(item.summary.length).toBeGreaterThan(0);
    }
    expect(all.nextAfter).toBeUndefined();

    const first = await reader.readTodo(
      todoRequest({ queryId: nextId("query-todo-first"), pageSize: 1 }),
    );
    if (first.kind !== "ready") throw new TypeError("expected a todo page");
    expect(first.items).toHaveLength(1);
    expect(first.nextAfter).toBeDefined();
    const second = await reader.readTodo(
      todoRequest({
        queryId: nextId("query-todo-second"),
        pageSize: 1,
        after: first.nextAfter,
      }),
    );
    if (second.kind !== "ready") throw new TypeError("expected a todo page");
    expect(second.items).toHaveLength(1);
    expect(second.items[0]!.subjectRef.reference.entityId).not.toBe(
      first.items[0]!.subjectRef.reference.entityId,
    );
    expect(second.nextAfter).toBeUndefined();

    // 别的来源键与未持本读分支动作的授权一律同形拒绝，不披露目标存在性。
    const wrongSource = await reader.readTodo(
      todoRequest({ queryId: nextId("query-todo-source"), pageSize: 50, source: "warnings" }),
    );
    expect(wrongSource).toMatchObject({ kind: "failed", error: { code: "AUTHORIZATION_DENIED" } });
    const denied = await reader.readTodo(
      todoRequest({
        queryId: nextId("query-todo-denied"),
        pageSize: 50,
        authorization: { ...authorization, grantedActions: ["read-project-business-facts"] },
      }),
    );
    expect(denied).toMatchObject({ kind: "failed", error: { code: "AUTHORIZATION_DENIED" } });
  });
});
