import type {
  ReviewDecisionV1,
  ReviewTargetRefV1,
  ReviewTaskRefV1,
  WorkflowRunRefV1,
} from "@riskflow/contracts/ports";

import { createPostgresRuntime, type PostgresRuntime } from "../../src/postgres/pool.js";
import { runPostgresMigrations } from "../../src/postgres/migrations/run.js";
import { PostgresTransactionUnit } from "../../src/postgres/transaction-unit.js";
import { startPostgresFixture, type PostgresTestFixture } from "../postgres/fixture.js";

export const REVIEW_TEST_TIMESTAMP = "2030-01-01T00:00:00.000Z";

export interface ReviewAuditPostgresFixture {
  readonly postgres: PostgresTestFixture;
  readonly runtime: PostgresRuntime;
  readonly transactionUnit: PostgresTransactionUnit;
  close(): Promise<void>;
}

export const startReviewAuditFixture = async (): Promise<ReviewAuditPostgresFixture> => {
  const postgres = await startPostgresFixture();
  try {
    await runPostgresMigrations({
      connection: postgres.migrator,
      migrationRoot: postgres.productionMigrationRoot,
    });
    const runtime = createPostgresRuntime(postgres.app, "riskflow_app");
    const transactionUnit = new PostgresTransactionUnit(runtime.db);
    return {
      postgres,
      runtime,
      transactionUnit,
      async close() {
        await runtime.close();
        await postgres.close();
      },
    };
  } catch (error) {
    await postgres.close().catch(() => undefined);
    throw error;
  }
};

export interface SeedReviewTaskInputV1 {
  readonly projectId: string;
  readonly suffix: string;
  readonly reviewType: ReviewTaskRefV1["reviewType"];
  readonly target: ReviewTargetRefV1;
  readonly waitingRunRef: WorkflowRunRefV1;
  readonly requestedBy?: string;
  readonly requestedAt?: string;
  readonly decision?: ReviewDecisionV1;
  readonly reasonCode?: string;
  readonly decidedBy?: string;
  readonly decidedAt?: string;
  readonly supersededAt?: string;
}

/**
 * 历史复核任务与决定只保留只读：测试直接按登记行形状播种，不经已退场的复核请求与决定入口。
 */
export const seedReviewTask = async (
  fixture: ReviewAuditPostgresFixture,
  input: SeedReviewTaskInputV1,
): Promise<{
  readonly reviewTaskRef: ReviewTaskRefV1;
  readonly reviewDecisionRef?: {
    kind: "review-decision";
    reference: { entityId: string; versionId: string };
  };
}> => {
  const status =
    input.supersededAt === undefined
      ? input.decision === undefined
        ? "pending"
        : "decided"
      : "superseded";
  const requestedAt = input.requestedAt ?? REVIEW_TEST_TIMESTAMP;
  const decidedAt = input.decidedAt ?? "2030-01-01T00:00:02.000Z";
  const reviewTaskRef = {
    kind: "review-task",
    reference: { entityId: `review-task-${input.suffix}`, versionId: "1" },
    reviewType: input.reviewType,
    targetRef: input.target,
    waitingRunRef: input.waitingRunRef,
  } as ReviewTaskRefV1;
  const reviewDecisionRef =
    input.decision === undefined || status !== "decided"
      ? undefined
      : {
          kind: "review-decision" as const,
          reference: { entityId: `review-decision-${input.suffix}`, versionId: "1" },
        };
  const validationSnapshotRef = {
    kind: "validation-snapshot",
    reference: { entityId: `validation-${input.suffix}`, versionId: "1" },
  };
  const evidenceSnapshotRef = {
    kind: "evidence-snapshot",
    reference: { entityId: `evidence-${input.suffix}`, versionId: "1" },
  };
  const reviewPolicyRef = { entityId: "review-policy", versionId: "1" };
  const requestedAuthorizationContextRef = {
    kind: "authorization-context",
    reference: { entityId: `authorization-${input.projectId}`, versionId: "1" },
  };
  await fixture.postgres.adminPool.query(
    `INSERT INTO business.review_tasks (
       review_task_id, version_id, project_id, review_type, target_kind, target_entity_id,
       target_version_id, target_ref, waiting_run_entity_id, waiting_run_version_id, waiting_run_ref,
       review_task_ref, validation_snapshot_ref, evidence_snapshot_ref, review_policy_ref, status,
       decision_ref, requested_by, requested_authorization_context_ref, requested_at, recorded_at,
       persisted_at, decided_at, superseded_at, superseded_by_command_id, superseded_by_actor
     ) VALUES (
       $1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11::jsonb, $12::jsonb, $13::jsonb,
       $14::jsonb, $15::jsonb, $16, $17::jsonb, $18, $19::jsonb, $20, $20, $20, $21, $22, $23, $24
     )`,
    [
      reviewTaskRef.reference.entityId,
      reviewTaskRef.reference.versionId,
      input.projectId,
      input.reviewType,
      input.target.kind,
      input.target.reference.entityId,
      input.target.reference.versionId,
      JSON.stringify(input.target),
      input.waitingRunRef.reference.entityId,
      input.waitingRunRef.reference.versionId,
      JSON.stringify(input.waitingRunRef),
      JSON.stringify(reviewTaskRef),
      JSON.stringify(validationSnapshotRef),
      JSON.stringify(evidenceSnapshotRef),
      JSON.stringify(reviewPolicyRef),
      status,
      reviewDecisionRef === undefined ? null : JSON.stringify(reviewDecisionRef),
      input.requestedBy ?? "actor-1",
      JSON.stringify(requestedAuthorizationContextRef),
      requestedAt,
      reviewDecisionRef === undefined ? null : decidedAt,
      input.supersededAt ?? null,
      input.supersededAt === undefined ? null : `command-${input.suffix}`,
      input.supersededAt === undefined ? null : (input.requestedBy ?? "actor-1"),
    ],
  );
  if (reviewDecisionRef === undefined || input.decision === undefined) {
    return { reviewTaskRef };
  }
  await fixture.postgres.adminPool.query(
    `INSERT INTO business.review_decisions (
       review_decision_id, version_id, review_task_id, review_decision_ref, project_id, review_type,
       review_task_ref, target_ref, decision, reason_code, validation_snapshot_ref,
       evidence_snapshot_ref, waiting_run_ref, review_policy_ref, actor_ref,
       authorization_context_ref, decided_at, recorded_at, persisted_at
     ) VALUES (
       $1, $2, $3, $4::jsonb, $5, $6, $7::jsonb, $8::jsonb, $9::jsonb, $10, $11::jsonb,
       $12::jsonb, $13::jsonb, $14::jsonb, $15, $16::jsonb, $17, $17, $17
     )`,
    [
      reviewDecisionRef.reference.entityId,
      reviewDecisionRef.reference.versionId,
      reviewTaskRef.reference.entityId,
      JSON.stringify(reviewDecisionRef),
      input.projectId,
      input.reviewType,
      JSON.stringify(reviewTaskRef),
      JSON.stringify(input.target),
      JSON.stringify(input.decision),
      input.reasonCode ?? "reviewed",
      JSON.stringify(validationSnapshotRef),
      JSON.stringify(evidenceSnapshotRef),
      JSON.stringify(input.waitingRunRef),
      JSON.stringify(reviewPolicyRef),
      input.decidedBy ?? "actor-1",
      JSON.stringify(requestedAuthorizationContextRef),
      decidedAt,
    ],
  );
  return { reviewTaskRef, reviewDecisionRef };
};
