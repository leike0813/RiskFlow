import { sql } from "kysely";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  AuthorizationContextV2Schema,
  KnowledgeGovernanceCommandV1Schema,
  ReviewRequestV1Schema,
  ReviewDecisionCommandV1Schema,
  type AuthorizationContextV2,
  type KnowledgeGovernanceCommandV1,
  type KnowledgeReleaseRefV1,
  type ReviewDecisionRefV1,
  type ReviewTaskRefV1,
  type WorkflowRunRefV1,
} from "@riskflow/contracts/ports";
import {
  bootstrapInitialSystemAdministrator,
  createPostgresLocalIdentityAccess,
} from "../../src/auth/index.js";
import {
  PostgresKnowledgeGovernanceAdapter,
  type DerivedKnowledgeReleaseInput,
  type KnowledgeGovernanceReviewAuthorizationProviderV1,
  type KnowledgeGovernanceReviewAuthorizationRequestV1,
} from "../../src/knowledge-governance/index.js";
import { getPostgresTransaction } from "../../src/postgres/transaction-unit.js";
import { createPostgresRuntime } from "../../src/postgres/pool.js";
import { createPostgresWorkflowAdapter } from "../../src/workflow/index.js";
import * as governanceMigration from "../../src/postgres/migrations/knowledge-modeling/deliver-governed-definition-lifecycle/000007_governed_definition_lifecycle.js";
import * as assessmentConfigurationMigration from "../../src/postgres/migrations/knowledge-modeling/deliver-assessment-configuration-and-measure-governance/000012_assessment_configuration.js";
import * as structuredScoringRulesMigration from "../../src/postgres/migrations/knowledge-modeling/deliver-structured-scoring-rules-and-applicable-rule-sets/000028_structured_scoring_rules.js";
import * as derivedKnowledgeReleaseOriginMigration from "../../src/postgres/migrations/knowledge-modeling/reduce-defensive-design-overhead/000059_derived_knowledge_release_origin.js";
import { DomainEventV1Schema, type DomainEventV1 } from "@riskflow/contracts/events";
import type { ArtifactStoreV1 } from "@riskflow/core/artifacts";
import { sha256CanonicalJson, type TransactionContextV1 } from "@riskflow/core/persistence";
import { authorizationScopeDigest } from "@riskflow/core/retrieval";
import {
  initialRunVersionId,
  workflowEntryIdentityFor,
  workflowRequestDigest,
  workflowRunIdentityFor,
  WorkflowGraphResultRowV1Schema,
  WorkflowGraphRunStateV1Schema,
} from "@riskflow/core/workflow";
import {
  AssessmentConfigurationDefinitionTypeV1Schema,
  type AssessmentConfigurationGovernancePolicyV1,
  type AssessmentConfigurationReleaseAppendV1,
  type AssessmentConfigurationSetResultV1,
  type PreparedAssessmentConfigurationV1,
} from "@riskflow/core/assessment-config";
import {
  ScoringRuleError,
  type PreparedScoringRuleV1,
  type ScoringRulesGovernancePolicyV1,
  type SubmitScoringRuleRevisionV1,
} from "@riskflow/core/scoring-rules";
import { vi } from "vitest";
import type { LocalIdentityAccessV1 } from "@riskflow/core/access";
import {
  agentAuthorizationBoundaryFromContext,
  type AgentTaskSnapshotV1,
} from "@riskflow/core/agent-runtime";
import { KnowledgeLifecycleError } from "@riskflow/core/knowledge-governance";
import type {
  IdentificationKnowledgeGovernancePolicyV1,
  IdentificationKnowledgeReleaseAppendV1,
} from "@riskflow/core/identification-knowledge";
import {
  GOVERNANCE_TEST_TIMESTAMP,
  governanceAuthorizationFor,
  reviewAuthorizationFor,
  startKnowledgeGovernanceFixture,
  type KnowledgeGovernancePostgresFixture,
} from "./fixture.js";

let sequence = 0;
const nextId = (prefix: string): string => `${prefix}-${++sequence}`;

const artifactFor = (suffix: string) => ({
  kind: "content-artifact" as const,
  reference: { entityId: `artifact-${suffix}`, versionId: `sha256:${suffix}` },
});

/**
 * 通用治理流程的定义类型：C17 族的提交路径不设内容门，只有发布/回滚接缝需要识别知识策略，
 * 因此基础用例统一使用 `process-model` 并注入 C17 策略替身。
 */
const GENERIC_DEFINITION_TYPE = "process-model" as const;

const submitFor = (
  projectId: string,
  authorization: AuthorizationContextV2,
  suffix: string,
  baseReleaseRef?: {
    kind: "knowledge-release";
    reference: { entityId: string; versionId: string };
  },
  options: { definitionType?: string; issuedAt?: string } = {},
): KnowledgeGovernanceCommandV1 =>
  KnowledgeGovernanceCommandV1Schema.parse({
    kind: "submit-revision",
    commandId: nextId("submit"),
    idempotencyKey: nextId("submit-key"),
    projectId,
    actorId: authorization.actorId,
    issuedAt: options.issuedAt ?? GOVERNANCE_TEST_TIMESTAMP,
    authorization,
    payload: {
      definitionType: options.definitionType ?? GENERIC_DEFINITION_TYPE,
      ...(baseReleaseRef === undefined ? {} : { baseReleaseRef }),
      candidateArtifactRef: artifactFor(suffix),
      evidenceReferences: [
        {
          locator: { sourceSegmentId: `segment-${suffix}` },
          sourceVersion: { entityId: `source-${suffix}`, versionId: "1" },
        },
      ],
    },
  });

const requestReviewFor = (
  projectId: string,
  authorization: AuthorizationContextV2,
  revisionRef: Extract<
    KnowledgeGovernanceCommandV1,
    { kind: "request-review" }
  >["payload"]["revisionRef"],
  issuedAt = GOVERNANCE_TEST_TIMESTAMP,
) =>
  KnowledgeGovernanceCommandV1Schema.parse({
    kind: "request-review",
    commandId: nextId("request-review"),
    idempotencyKey: nextId("request-review-key"),
    projectId,
    actorId: authorization.actorId,
    issuedAt,
    authorization,
    payload: {
      revisionRef,
      reviewPolicyRef: { entityId: "review-policy", versionId: "1" },
    },
  });

const publishFor = (
  projectId: string,
  authorization: AuthorizationContextV2,
  revisionRef: Extract<
    KnowledgeGovernanceCommandV1,
    { kind: "publish-approved-release" }
  >["payload"]["revisionRef"],
  reviewDecisionRef: Extract<
    KnowledgeGovernanceCommandV1,
    { kind: "publish-approved-release" }
  >["payload"]["reviewDecisionRef"],
  effectiveFrom = GOVERNANCE_TEST_TIMESTAMP,
  issuedAt = "2030-01-01T00:00:02.000Z",
) =>
  KnowledgeGovernanceCommandV1Schema.parse({
    kind: "publish-approved-release",
    commandId: nextId("publish"),
    idempotencyKey: nextId("publish-key"),
    projectId,
    actorId: authorization.actorId,
    issuedAt,
    authorization,
    payload: { revisionRef, reviewDecisionRef, effectiveFrom },
  });

const decideApproval = (
  projectId: string,
  authorization: AuthorizationContextV2,
  taskRef: ReviewTaskRefV1,
  decisionKind: "approve-publication" | "reject" = "approve-publication",
  issuedAt = "2030-01-01T00:00:01.000Z",
) =>
  ReviewDecisionCommandV1Schema.parse({
    kind: "decide-review",
    commandId: nextId("review-decision"),
    idempotencyKey: nextId("review-decision-key"),
    projectId,
    actorId: authorization.actorId,
    issuedAt,
    authorization,
    payload: {
      reviewTaskRef: taskRef,
      targetRef: taskRef.targetRef,
      decision: { reviewType: "knowledge-revision", kind: decisionKind },
      reasonCode: "reviewed",
    },
  });

describe.sequential("PostgreSQL knowledge-governance adapter", () => {
  let fixture: KnowledgeGovernancePostgresFixture | undefined;
  /**
   * C16 发布/回滚接缝的 C17 策略替身：证明回调拿到的是同一发布事务上下文
   * （事务内可见刚写入的 C16 release 行），四类成员发布返回空事件。
   */
  const identificationAppendCalls: {
    readonly context: TransactionContextV1;
    readonly input: IdentificationKnowledgeReleaseAppendV1;
  }[] = [];
  const identificationKnowledgePolicy: IdentificationKnowledgeGovernancePolicyV1 = {
    appendRelease: async (context, input) => {
      // 同一事务的观察证明：只有 C16 当前发布事务内才可见刚写入的 release 行。
      const visible = await sql<{ release_id: string }>`
        SELECT release_id FROM business.knowledge_releases
         WHERE release_id = ${input.releaseRef.reference.entityId}
           AND version_id = ${input.releaseRef.reference.versionId}
           AND project_id = ${input.command.projectId}
      `.execute(getPostgresTransaction(context));
      if (visible.rows[0] === undefined) {
        throw new KnowledgeLifecycleError({
          code: "BUSINESS_BLOCKED",
          reasonCode: "c16-release-not-visible-in-policy-transaction",
          targetRef: input.releaseRef,
        });
      }
      identificationAppendCalls.push({ context, input });
      return [];
    },
  };

  beforeAll(async () => {
    fixture = await startKnowledgeGovernanceFixture({ identificationKnowledgePolicy });
  }, 180_000);

  afterAll(async () => {
    await fixture?.close().catch(() => undefined);
  });

  it("creates the governed tables and enforces application immutability", async () => {
    const tables = await fixture!.postgres.adminPool.query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'business' AND table_name LIKE 'knowledge_%' ORDER BY table_name",
    );
    expect(tables.rows.map((row) => row.table_name)).toEqual([
      "knowledge_definitions",
      "knowledge_release_decisions",
      "knowledge_releases",
      "knowledge_review_links",
      "knowledge_revisions",
    ]);
    const appPool = new Pool(fixture!.postgres.app);
    try {
      await expect(
        appPool.query("UPDATE business.knowledge_revisions SET definition_type = definition_type"),
      ).rejects.toBeDefined();
      await expect(appPool.query("DELETE FROM business.knowledge_releases")).rejects.toBeDefined();
      await expect(
        appPool.query("UPDATE business.knowledge_review_links SET command_id = command_id"),
      ).rejects.toBeDefined();
    } finally {
      await appPool.end();
    }
  });

  it("supports migration down and up in reverse dependency order", async () => {
    const isolated = await startKnowledgeGovernanceFixture({ identificationKnowledgePolicy });
    const migrator = createPostgresRuntime(isolated.postgres.migrator, "riskflow_migrator");
    try {
      // 逆依赖顺序：C19 关系事实外键绑定 C16 revision，必须先于 C16 迁移回退。
      await derivedKnowledgeReleaseOriginMigration.down(migrator.db);
      await structuredScoringRulesMigration.down(migrator.db);
      await assessmentConfigurationMigration.down(migrator.db);
      await governanceMigration.down(migrator.db);
      await governanceMigration.up(migrator.db);
      await assessmentConfigurationMigration.up(migrator.db);
      await structuredScoringRulesMigration.up(migrator.db);
      await derivedKnowledgeReleaseOriginMigration.up(migrator.db);
      const restored = await isolated.postgres.adminPool.query<{ name: string | null }>(
        "SELECT to_regclass('business.assessment_config_revision_metadata') AS name",
      );
      expect(restored.rows[0]?.name).not.toBeNull();
    } finally {
      await migrator.close();
      await isolated.close();
    }
  }, 120_000);

  it("submits idempotently and creates a real C07 review task", async () => {
    const projectId = "governance-submit-project";
    const authorization = governanceAuthorizationFor(projectId);
    const reviewAuthorization = reviewAuthorizationFor(projectId);
    const command = submitFor(projectId, authorization, "first");
    const first = await fixture!.adapter.govern(command);
    expect(first).toMatchObject({ kind: "succeeded", result: { kind: "revision" } });
    if (first.kind !== "succeeded" || first.result.kind !== "revision") return;
    expect(await fixture!.adapter.govern(command)).toEqual(first);

    const changed = KnowledgeGovernanceCommandV1Schema.parse({
      ...command,
      payload: { ...command.payload, candidateArtifactRef: artifactFor("changed") },
    });
    expect(await fixture!.adapter.govern(changed)).toMatchObject({
      kind: "failed",
      error: { code: "IDEMPOTENCY_CONFLICT" },
    });

    const request = requestReviewFor(projectId, authorization, first.result.knowledgeRevisionRef);
    const requested = await fixture!.adapter.govern(request);
    expect(requested).toMatchObject({ kind: "succeeded", result: { kind: "review-task" } });
    if (requested.kind !== "succeeded" || requested.result.kind !== "review-task") return;
    expect(requested.result.reviewTaskRef.targetRef).toEqual(first.result.knowledgeRevisionRef);
    const link = await fixture!.postgres.adminPool.query<{ review_attempt_id: string }>(
      "SELECT review_attempt_id FROM business.knowledge_review_links WHERE project_id = $1 AND revision_id = $2",
      [projectId, first.result.knowledgeRevisionRef.reference.entityId],
    );
    const appPool = new Pool(fixture!.postgres.app);
    try {
      await expect(
        appPool.query(
          'UPDATE business.knowledge_review_links SET review_task_ref = \'{"kind":"review-task"}\'::jsonb WHERE review_attempt_id = $1',
          [link.rows[0]!.review_attempt_id],
        ),
      ).rejects.toBeDefined();
    } finally {
      await appPool.end();
    }
    const decisions = await fixture!.reviewAudit.decideReview(
      decideApproval(projectId, reviewAuthorization, requested.result.reviewTaskRef),
    );
    expect(decisions.kind).toBe("succeeded");
  });

  it("requires approval proof before publishing and resolves exact releases", async () => {
    const projectId = "governance-publish-project";
    const authorization = governanceAuthorizationFor(projectId);
    const reviewAuthorization = reviewAuthorizationFor(projectId);
    const submitted = await fixture!.adapter.govern(submitFor(projectId, authorization, "publish"));
    expect(submitted.kind).toBe("succeeded");
    if (submitted.kind !== "succeeded" || submitted.result.kind !== "revision") return;
    const requested = await fixture!.adapter.govern(
      requestReviewFor(projectId, authorization, submitted.result.knowledgeRevisionRef),
    );
    expect(requested.kind).toBe("succeeded");
    if (requested.kind !== "succeeded" || requested.result.kind !== "review-task") return;
    const reviewTaskRef = requested.result.reviewTaskRef;
    const rejected = await fixture!.reviewAudit.decideReview(
      decideApproval(projectId, reviewAuthorization, reviewTaskRef, "reject"),
    );
    expect(rejected.kind).toBe("succeeded");
    if (rejected.kind !== "succeeded") return;
    const rejectedPublish = await fixture!.adapter.govern(
      publishFor(
        projectId,
        authorization,
        submitted.result.knowledgeRevisionRef,
        rejected.result.reviewDecisionRef,
      ),
    );
    expect(rejectedPublish).toMatchObject({ kind: "failed", error: { code: "BUSINESS_BLOCKED" } });
  });

  it("confirms a project-rule-set through a real C07 proof in the caller transaction", async () => {
    const projectId = nextId("project-rule-publication");
    const actorId = "project-rule-manager";
    const issuedAt = GOVERNANCE_TEST_TIMESTAMP;
    const recordedAt = "2030-01-01T00:00:02.000Z";
    // 合成候选/校验引用只驱动 C16/C07；本用例不声称验证了 C04 工件正文。
    const candidateArtifactRef = artifactFor("synthetic-project-rule-set");
    const validationRef = artifactFor("synthetic-project-rule-validation");
    const submissionAuthorization = governanceAuthorizationFor(projectId, actorId);
    const publicationAuthorization = AuthorizationContextV2Schema.parse({
      ...submissionAuthorization,
      authorizationContextRef: {
        kind: "authorization-context",
        reference: { entityId: `${projectId}-publish`, versionId: "1" },
      },
    });
    const reviewAuthorization = reviewAuthorizationFor(projectId, actorId);
    const requestAuthorization = AuthorizationContextV2Schema.parse({
      ...reviewAuthorization,
      authorizationContextRef: {
        kind: "authorization-context",
        reference: { entityId: `${projectId}-request`, versionId: "1" },
      },
      grantedActions: ["submit-rule-and-knowledge-revision"],
    });
    const decisionAuthorization = AuthorizationContextV2Schema.parse({
      ...reviewAuthorization,
      authorizationContextRef: {
        kind: "authorization-context",
        reference: { entityId: `${projectId}-decision`, versionId: "1" },
      },
      grantedActions: [
        "accept-identification-results",
        "accept-or-revise-scoring",
        "adopt-and-close-response",
        "approve-calibration",
      ],
    });
    const submitCommand = KnowledgeGovernanceCommandV1Schema.parse({
      kind: "submit-revision",
      commandId: nextId("project-rule-submit"),
      idempotencyKey: nextId("project-rule-submit-key"),
      projectId,
      actorId,
      issuedAt,
      authorization: submissionAuthorization,
      payload: {
        definitionType: "project-rule-set",
        subjectKey: `${projectId}-session`,
        candidateArtifactRef,
        evidenceReferences: [
          {
            locator: { sourceSegmentId: "synthetic-project-rule-segment" },
            sourceVersion: { entityId: "synthetic-project-rule-source", versionId: "1" },
          },
        ],
      },
    });
    if (submitCommand.kind !== "submit-revision") throw new Error("submit expected");

    const graphVersion = { entityId: "synthetic-project-rule-graph", versionId: "1" };
    const entryIdentity = workflowEntryIdentityFor({
      projectId,
      entryMode: "project-rule-compilation",
      frozenRefs: [candidateArtifactRef],
      executionBatchId: projectId,
    });
    const identity = workflowRunIdentityFor({
      projectId,
      entryMode: "project-rule-compilation",
      entryIdentity,
      graphVersion,
    });
    const runVersionId = initialRunVersionId({
      runId: identity.runRef.reference.entityId,
      entryMode: "project-rule-compilation",
      recordedAt: issuedAt,
    });
    const runState = WorkflowGraphRunStateV1Schema.parse({
      schemaVersion: "1",
      projectId,
      runId: identity.runRef.reference.entityId,
      runVersionId,
      entryMode: "project-rule-compilation",
      entryIdentity,
      graphVersion,
      stage: "finalize",
      status: "completed",
      assessmentRunRefs: [],
      acceptedRiskRecordRefs: [],
      assessmentRecordRefs: [],
      warningRecordRefs: [],
      responseRecommendationRefs: [],
      deviationRecordRefs: [],
      calibrationSuggestionRefs: [],
      recordedAt: issuedAt,
    });
    const runAuthorization = AuthorizationContextV2Schema.parse({
      ...submissionAuthorization,
      authorizationContextRef: {
        kind: "authorization-context",
        reference: { entityId: `${projectId}-run`, versionId: "1" },
      },
      grantedActions: ["start-assessment"],
    });
    const runRow = WorkflowGraphResultRowV1Schema.parse({
      schemaVersion: "1",
      projectId,
      resultKind: "run-state",
      resultId: identity.runRef.reference.entityId,
      resultVersionId: runVersionId,
      runId: identity.runRef.reference.entityId,
      runVersionId,
      threadId: identity.threadId,
      entryMode: "project-rule-compilation",
      commandId: `${projectId}:run-state`,
      idempotencyKey: `${projectId}:run-state`,
      requestDigest: workflowRequestDigest(runState),
      actorRef: runAuthorization.actorId,
      authorizationContextRef: runAuthorization.authorizationContextRef,
      authorizationScopeDigest: authorizationScopeDigest(runAuthorization),
      validAt: issuedAt,
      recordedAt: issuedAt,
      persistedAt: issuedAt,
      auditEntryId: `${projectId}:run-audit`,
      stage: "finalize",
      frozenRefs: [candidateArtifactRef],
    });
    const workflow = createPostgresWorkflowAdapter({
      db: fixture!.runtime.db,
      transactionUnit: fixture!.transactionUnit,
      // 本用例只登记 C30 run-state；候选正文与 C04 读取由父级 store 用例覆盖。
      artifactStore: {} as ArtifactStoreV1,
      authorization: fixture!.access,
      now: () => new Date(recordedAt),
    });
    await fixture!.transactionUnit.execute(
      {
        projectId,
        commandKind: "workflow.project-rule-fixture.v1",
        commandId: `${projectId}:register-run`,
        idempotencyKey: `${projectId}:register-run`,
        payload: { runId: identity.runRef.reference.entityId },
        actorRef: runAuthorization.actorId,
        authorizationContextRef: runAuthorization.authorizationContextRef,
        issuedAt,
        runId: identity.runRef.reference.entityId,
        threadId: identity.threadId,
      },
      async (context) => {
        await workflow.registrationStore.assertCurrentRunVersion(
          { projectId, runId: identity.runRef.reference.entityId, expectedRunVersionId: undefined },
          context,
        );
        expect(
          await workflow.registrationStore.registerRow(
            { row: runRow, occurredAt: runRow.recordedAt },
            context,
          ),
        ).toMatchObject({ kind: "registered", replayed: false });
        return {
          resultRef: identity.runRef,
          audit: {
            auditEntryId: runRow.auditEntryId,
            projectId,
            action: "workflow.project-rule-fixture",
            targetRef: identity.runRef,
            actorRef: runAuthorization.actorId,
            authorizationContextRef: runAuthorization.authorizationContextRef,
            occurredAt: issuedAt,
            recordedAt: issuedAt,
            version: identity.runRef.reference,
            commandId: `${projectId}:register-run`,
            idempotencyKey: `${projectId}:register-run`,
            runId: identity.runRef.reference.entityId,
            threadId: identity.threadId,
          },
          events: [],
        };
      },
    );

    const auditEntryId = `${projectId}:outer-audit`;
    const outerCommand = {
      projectId,
      commandKind: "knowledge.project-rule-confirm-and-publish.v1",
      commandId: nextId("project-rule-confirm"),
      idempotencyKey: nextId("project-rule-confirm-key"),
      payload: { candidateArtifactRef },
      actorRef: actorId,
      authorizationContextRef: publicationAuthorization.authorizationContextRef,
      issuedAt,
      runId: identity.runRef.reference.entityId,
    };
    const execute = () =>
      fixture!.transactionUnit.execute(outerCommand, async (context) => {
        const appended = await fixture!.adapter.appendConfirmedProjectRevision(context, {
          submitCommand,
          publicationAuthorization,
          requestAuthorization,
          decisionAuthorization,
          workflowRunRef: identity.runRef as WorkflowRunRefV1,
          validationRef,
          auditEntryId,
          outerCommand,
        });
        const proof = await fixture!.reviewAudit.readProjectRuleApprovalInTransaction(context, {
          projectId,
          revisionRef: appended.revisionRef,
          reviewDecisionRef: appended.reviewDecisionRef,
        });
        expect(proof).toMatchObject({
          kind: "approved",
          revisionRef: appended.revisionRef,
          reviewDecisionRef: appended.reviewDecisionRef,
        });
        expect(proof.reviewTaskRef.waitingRunRef).toEqual(identity.runRef);
        return {
          resultRef: appended.releaseRef,
          audit: {
            auditEntryId,
            projectId,
            action: "knowledge.project-rule.confirm-and-publish",
            targetRef: appended.releaseRef,
            actorRef: actorId,
            authorizationContextRef: outerCommand.authorizationContextRef,
            occurredAt: issuedAt,
            recordedAt,
            version: appended.releaseRef.reference,
            commandId: outerCommand.commandId,
            idempotencyKey: outerCommand.idempotencyKey,
            runId: identity.runRef.reference.entityId,
          },
          events: appended.events.map((event) => ({
            ...event,
            producerCommandId: outerCommand.commandId,
            idempotencyKey: outerCommand.idempotencyKey,
            authorizationContextRef: outerCommand.authorizationContextRef,
            auditTrailRef: {
              kind: "audit-trail" as const,
              reference: {
                entityId: auditEntryId,
                versionId: appended.releaseRef.reference.versionId,
              },
            },
          })),
        };
      });
    const counts = async () => {
      const result = await fixture!.postgres.adminPool.query<{
        definitions: number;
        revisions: number;
        tasks: number;
        decisions: number;
        links: number;
        releases: number;
        receipts: number;
        audits: number;
        events: number;
      }>(
        `SELECT
          (SELECT count(*)::int FROM business.knowledge_definitions WHERE project_id = $1) AS definitions,
          (SELECT count(*)::int FROM business.knowledge_revisions WHERE project_id = $1) AS revisions,
          (SELECT count(*)::int FROM business.review_tasks WHERE project_id = $1) AS tasks,
          (SELECT count(*)::int FROM business.review_decisions WHERE project_id = $1) AS decisions,
          (SELECT count(*)::int FROM business.knowledge_review_links WHERE project_id = $1) AS links,
          (SELECT count(*)::int FROM business.knowledge_releases WHERE project_id = $1) AS releases,
          (SELECT count(*)::int FROM business.command_receipts WHERE command_id = $2) AS receipts,
          (SELECT count(*)::int FROM audit.entries WHERE command_id = $2) AS audits,
          (SELECT count(*)::int FROM outbox.events WHERE producer_command_id = $2) AS events`,
        [projectId, outerCommand.commandId],
      );
      return result.rows[0]!;
    };
    const empty = {
      definitions: 0,
      revisions: 0,
      tasks: 0,
      decisions: 0,
      links: 0,
      releases: 0,
      receipts: 0,
      audits: 0,
      events: 0,
    };
    expect(await counts()).toEqual(empty);
    for (const table of ["business.knowledge_releases", "audit.entries"]) {
      await fixture!.postgres.adminPool.query(`REVOKE INSERT ON ${table} FROM riskflow_app`);
      try {
        await expect(execute()).rejects.toBeDefined();
      } finally {
        await fixture!.postgres.adminPool.query(`GRANT INSERT ON ${table} TO riskflow_app`);
      }
      expect(await counts()).toEqual(empty);
    }

    const result = await execute();
    expect(result.replayed).toBe(false);
    const committed = await counts();
    expect(committed).toMatchObject({
      definitions: 1,
      revisions: 1,
      tasks: 1,
      decisions: 1,
      links: 1,
      releases: 1,
      receipts: 1,
      audits: 1,
    });
    expect(committed.events).toBeGreaterThan(0);
    const replayed = await execute();
    expect(replayed).toEqual({ ...result, replayed: true });
    expect(await counts()).toEqual(committed);
    const tasks = await fixture!.postgres.adminPool.query<{
      review_task_ref: { waitingRunRef?: WorkflowRunRefV1 };
      waiting_run_ref: WorkflowRunRefV1;
      requested_by: string;
      status: string;
    }>(
      "SELECT review_task_ref, waiting_run_ref, requested_by, status FROM business.review_tasks WHERE project_id = $1",
      [projectId],
    );
    expect(tasks.rows).toHaveLength(1);
    expect(tasks.rows[0]).toMatchObject({
      waiting_run_ref: identity.runRef,
      requested_by: actorId,
      status: "decided",
    });
    expect(tasks.rows[0]!.review_task_ref.waitingRunRef).toEqual(identity.runRef);
    const decisions = await fixture!.postgres.adminPool.query<{
      decision: { kind: string; reviewType: string };
      actor_ref: string;
    }>("SELECT decision, actor_ref FROM business.review_decisions WHERE project_id = $1", [
      projectId,
    ]);
    expect(decisions.rows).toEqual([
      {
        decision: { reviewType: "knowledge-revision", kind: "approve-publication" },
        actor_ref: actorId,
      },
    ]);
    const release = await fixture!.postgres.adminPool.query<{
      review_task_ref: unknown;
      review_decision_ref: unknown;
    }>(
      "SELECT review_task_ref, review_decision_ref FROM business.knowledge_releases WHERE project_id = $1",
      [projectId],
    );
    expect(release.rows).toHaveLength(1);
    expect(release.rows[0]!.review_task_ref).toEqual(tasks.rows[0]!.review_task_ref);
    expect(release.rows[0]!.review_decision_ref).toEqual(
      (
        await fixture!.postgres.adminPool.query<{ review_decision_ref: unknown }>(
          "SELECT review_decision_ref FROM business.review_decisions WHERE project_id = $1",
          [projectId],
        )
      ).rows[0]!.review_decision_ref,
    );
    const links = await fixture!.postgres.adminPool.query<{
      command_id: string;
      audit_entry_id: string;
      waiting_run_ref: WorkflowRunRefV1;
    }>(
      "SELECT command_id, audit_entry_id, waiting_run_ref FROM business.knowledge_review_links WHERE project_id = $1",
      [projectId],
    );
    expect(links.rows).toEqual([
      {
        command_id: outerCommand.commandId,
        audit_entry_id: auditEntryId,
        waiting_run_ref: identity.runRef,
      },
    ]);
    const events = await fixture!.postgres.adminPool.query<{ event_json: DomainEventV1 }>(
      "SELECT event_json FROM outbox.events WHERE producer_command_id = $1",
      [outerCommand.commandId],
    );
    expect(events.rows.length).toBeGreaterThan(0);
    for (const { event_json: event } of events.rows) {
      expect(event).toMatchObject({
        projectId,
        producerCommandId: outerCommand.commandId,
        idempotencyKey: outerCommand.idempotencyKey,
        authorizationContextRef: outerCommand.authorizationContextRef,
        auditTrailRef: {
          reference: {
            entityId: auditEntryId,
            versionId: (result.resultRef as KnowledgeReleaseRefV1).reference.versionId,
          },
        },
      });
    }
  }, 30_000);

  it("rejects approval proofs with a wrong project, target, or superseded task", async () => {
    const projectId = "governance-proof-boundaries";
    const authorization = governanceAuthorizationFor(projectId);
    const reviewAuthorization = reviewAuthorizationFor(projectId);
    const submitted = await fixture!.adapter.govern(
      submitFor(projectId, authorization, "proof-boundary"),
    );
    expect(submitted.kind).toBe("succeeded");
    if (submitted.kind !== "succeeded" || submitted.result.kind !== "revision") return;
    const requested = await fixture!.adapter.govern(
      requestReviewFor(projectId, authorization, submitted.result.knowledgeRevisionRef),
    );
    expect(requested.kind).toBe("succeeded");
    if (requested.kind !== "succeeded" || requested.result.kind !== "review-task") return;
    const decision = await fixture!.reviewAudit.decideReview(
      decideApproval(projectId, reviewAuthorization, requested.result.reviewTaskRef),
    );
    expect(decision.kind).toBe("succeeded");
    if (decision.kind !== "succeeded") return;

    const wrongProject = await fixture!.adapter.govern(
      publishFor(
        "governance-proof-other-project",
        governanceAuthorizationFor("governance-proof-other-project"),
        submitted.result.knowledgeRevisionRef,
        decision.result.reviewDecisionRef,
      ),
    );
    expect(wrongProject).toMatchObject({ kind: "failed", error: { code: "BUSINESS_BLOCKED" } });

    const wrongTarget = await fixture!.adapter.govern(
      publishFor(
        projectId,
        authorization,
        {
          kind: "knowledge-revision",
          reference: { entityId: "revision-not-approved", versionId: "1" },
        },
        decision.result.reviewDecisionRef,
      ),
    );
    expect(wrongTarget).toMatchObject({ kind: "failed", error: { code: "BUSINESS_BLOCKED" } });

    const replacement = await fixture!.reviewAudit.requestReview(
      ReviewRequestV1Schema.parse({
        kind: "request-review",
        commandId: nextId("supersede-review"),
        idempotencyKey: nextId("supersede-review-key"),
        projectId,
        actorId: reviewAuthorization.actorId,
        issuedAt: "2030-01-01T00:00:02.000Z",
        authorization: reviewAuthorization,
        payload: {
          reviewType: "knowledge-revision",
          targetRef: {
            kind: "knowledge-revision",
            reference: {
              entityId: submitted.result.knowledgeRevisionRef.reference.entityId,
              versionId: "2",
            },
          },
          validationSnapshotRef: {
            kind: "validation-snapshot",
            reference: { entityId: "supersede-validation", versionId: "1" },
          },
          evidenceSnapshotRef: {
            kind: "evidence-snapshot",
            reference: { entityId: "supersede-evidence", versionId: "1" },
          },
          waitingRunRef: requested.result.reviewTaskRef.waitingRunRef,
          reviewPolicyRef: { entityId: "review-policy", versionId: "1" },
        },
      }),
    );
    expect(replacement).toMatchObject({ kind: "succeeded" });
    const superseded = await fixture!.adapter.govern(
      publishFor(projectId, authorization, submitted.result.knowledgeRevisionRef, {
        kind: "review-decision",
        reference: { entityId: "superseded-decision", versionId: "1" },
      }),
    );
    expect(superseded).toMatchObject({ kind: "failed", error: { code: "BUSINESS_BLOCKED" } });
  });

  it("uses the C06 verified invocation kind for human-only governance commands", async () => {
    const projectId = "governance-authoritative-access";
    const authorization = governanceAuthorizationFor(projectId);
    const reviewAuthorization = reviewAuthorizationFor(projectId);
    const submitted = await fixture!.adapter.govern(
      submitFor(projectId, authorization, "authoritative-access"),
    );
    expect(submitted.kind).toBe("succeeded");
    if (submitted.kind !== "succeeded" || submitted.result.kind !== "revision") return;
    const requested = await fixture!.adapter.govern(
      requestReviewFor(projectId, authorization, submitted.result.knowledgeRevisionRef),
    );
    expect(requested.kind).toBe("succeeded");
    if (requested.kind !== "succeeded" || requested.result.kind !== "review-task") return;
    const decision = await fixture!.reviewAudit.decideReview(
      decideApproval(projectId, reviewAuthorization, requested.result.reviewTaskRef),
    );
    expect(decision.kind).toBe("succeeded");
    if (decision.kind !== "succeeded") return;
    const published = await fixture!.adapter.govern(
      publishFor(
        projectId,
        authorization,
        submitted.result.knowledgeRevisionRef,
        decision.result.reviewDecisionRef,
      ),
    );
    expect(published).toMatchObject({ kind: "succeeded", result: { kind: "release" } });
    if (published.kind !== "succeeded" || published.result.kind !== "release") return;

    const verifiedAsAgent = AuthorizationContextV2Schema.parse({
      ...authorization,
      causalRunRef: {
        kind: "workflow-run",
        reference: { entityId: `agent-run-${projectId}`, versionId: "1" },
      },
      invocation: {
        kind: "agent-task",
        agentTaskRef: {
          kind: "agent-task",
          reference: { entityId: `agent-task-${projectId}`, versionId: "1" },
          taskType: "knowledge-authoring",
          triggerMode: "embedded",
          modelDeploymentRef: { entityId: "model-deployment", versionId: "1" },
          promptTemplateRef: { entityId: "prompt-template", versionId: "1" },
          toolPolicyRef: { entityId: "tool-policy", versionId: "1" },
          budgetPolicyRef: { entityId: "budget-policy", versionId: "1" },
          incrementSchemaRef: { entityId: "increment-schema", versionId: "1" },
          validationPolicyRef: { entityId: "validation-policy", versionId: "1" },
        },
      },
    });
    fixture!.setVerifiedContext(verifiedAsAgent);

    expect(
      await fixture!.adapter.govern(
        publishFor(
          projectId,
          authorization,
          submitted.result.knowledgeRevisionRef,
          decision.result.reviewDecisionRef,
          "2030-01-01T00:00:10.000Z",
        ),
      ),
    ).toMatchObject({ kind: "failed", error: { code: "AUTHORIZATION_DENIED" } });

    const deactivated = KnowledgeGovernanceCommandV1Schema.parse({
      kind: "deactivate-release",
      commandId: nextId("agent-deactivate"),
      idempotencyKey: nextId("agent-deactivate-key"),
      projectId,
      actorId: authorization.actorId,
      issuedAt: "2030-01-01T00:00:11.000Z",
      authorization,
      payload: { releaseRef: published.result.knowledgeReleaseRef, reasonCode: "agent-attempt" },
    });
    expect(await fixture!.adapter.govern(deactivated)).toMatchObject({
      kind: "failed",
      error: { code: "AUTHORIZATION_DENIED" },
    });

    const rollback = KnowledgeGovernanceCommandV1Schema.parse({
      kind: "rollback-by-new-release",
      commandId: nextId("agent-rollback"),
      idempotencyKey: nextId("agent-rollback-key"),
      projectId,
      actorId: authorization.actorId,
      issuedAt: "2030-01-01T00:00:12.000Z",
      authorization,
      payload: {
        historicalReleaseRef: published.result.knowledgeReleaseRef,
        reviewDecisionRef: decision.result.reviewDecisionRef,
        reasonCode: "agent-attempt",
      },
    });
    expect(await fixture!.adapter.govern(rollback)).toMatchObject({
      kind: "failed",
      error: { code: "AUTHORIZATION_DENIED" },
    });
  });

  it("uses real C06 human and agent verification contexts", async () => {
    const projectId = "governance-real-c06-authority";
    const tasks = new Map<string, AgentTaskSnapshotV1>();
    const actualAccess = createPostgresLocalIdentityAccess({
      ...fixture!.postgres.app,
      hmacKey: new Uint8Array(32).fill(9),
      keyVersion: "c16-real-c06-key",
      registeredTaskReader: async (ref) => tasks.get(ref.reference.entityId),
      now: () => new Date("2030-01-01T00:00:01.000Z"),
    });
    try {
      await bootstrapInitialSystemAdministrator({
        connection: fixture!.postgres.migrator,
        loginName: "c16realadmin",
        displayName: "C16 real C06 administrator",
        password: "c16-real-c06-password-v1",
        accountId: "c16-real-c06-admin",
        now: () => new Date("2030-01-01T00:00:01.000Z"),
      });
      const login = await actualAccess.login({
        kind: "login",
        loginAttemptId: "c16-real-c06-login",
        loginName: "c16realadmin",
        password: "c16-real-c06-password-v1",
      });
      const session = await actualAccess.changePassword({
        kind: "change-password",
        sessionToken: login.sessionToken,
        newPassword: "c16-real-c06-password-changed-v1",
      });
      await actualAccess.administerProject({
        kind: "open-project",
        projectId,
        commandId: "c16-real-c06-open-project",
        idempotencyKey: "c16-real-c06-open-project",
        expectedVersion: "none",
        authorizationContextRef: session.systemAdministrationContextRef!,
        initialRiskManagerAccountId: "c16-real-c06-admin",
      });

      const adapter = new PostgresKnowledgeGovernanceAdapter({
        db: fixture!.runtime.db,
        transactionUnit: fixture!.transactionUnit,
        access: actualAccess,
        reviewAudit: fixture!.reviewAudit,
        // 真实 C06：provider 按 C16 派生的 invocationId/branch 现场签发复核上下文。
        reviewAuthorizationProvider: {
          authorize: async (input) => {
            const decision = await actualAccess.authorize({
              invocation: { kind: "human-session", sessionToken: session.sessionToken },
              invocationId: input.invocationId,
              projectId: input.projectId,
              branch: input.branch,
              requestedSpatialScopeRefs: [],
              requestedSourceVersionRefs: [],
            });
            return decision.context;
          },
        },
        now: () => new Date("2030-01-01T00:00:01.000Z"),
      });
      const agentTaskRefFor = (suffix: string) => ({
        kind: "agent-task" as const,
        reference: { entityId: `c16-agent-task-${suffix}`, versionId: "1" },
        taskType: "knowledge-authoring" as const,
        triggerMode: "embedded" as const,
        modelDeploymentRef: { entityId: "c16-model-deployment", versionId: "1" },
        promptTemplateRef: { entityId: "c16-prompt-template", versionId: "1" },
        toolPolicyRef: { entityId: "c16-tool-policy", versionId: "1" },
        budgetPolicyRef: { entityId: "c16-budget-policy", versionId: "1" },
        incrementSchemaRef: { entityId: "c16-increment-schema", versionId: "1" },
        validationPolicyRef: { entityId: "c16-validation-policy", versionId: "1" },
      });
      const branches = [
        ["publish", "knowledge-modeling.publish-approved-release"],
        ["deactivate", "knowledge-modeling.deactivate-release"],
        ["rollback", "knowledge-modeling.rollback-by-new-release"],
      ] as const;
      for (const [suffix, branch] of branches) {
        const humanInvocationId = `c16-real-c06-human-${suffix}`;
        const human = await actualAccess.authorize({
          invocation: { kind: "human-session", sessionToken: session.sessionToken },
          invocationId: humanInvocationId,
          projectId,
          branch,
          requestedSpatialScopeRefs: [],
          requestedSourceVersionRefs: [],
        });
        const agentInvocationId = `c16-real-c06-agent-${suffix}`;
        const agent = await actualAccess.authorize({
          invocation: { kind: "agent-task", agentTaskRef: agentTaskRefFor(suffix) },
          invocationId: agentInvocationId,
          projectId,
          branch,
          requestedSpatialScopeRefs: [],
          requestedSourceVersionRefs: [],
          parentContext: human.context,
          causalRunRef: {
            kind: "workflow-run",
            reference: { entityId: `c16-real-c06-run-${suffix}`, versionId: "1" },
          },
        });
        const verifiedHuman = await actualAccess.verify({
          authorizationContextRef: human.context.authorizationContextRef,
          invocationId: humanInvocationId,
          projectId,
          branch,
          requestedSpatialScopeRefs: [],
          requestedSourceVersionRefs: [],
        });
        tasks.set(agentTaskRefFor(suffix).reference.entityId, {
          envelope: {
            agentTaskRef: agentTaskRefFor(suffix),
            projectId,
            actorId: agent.context.actorId,
            authorization: agent.context,
            frozenAuthorization: agentAuthorizationBoundaryFromContext(
              agent.context,
              agent.context.decidedAt,
            ),
          },
        } as AgentTaskSnapshotV1);
        const verifiedAgent = await actualAccess.verify({
          authorizationContextRef: agent.context.authorizationContextRef,
          invocationId: agentInvocationId,
          projectId,
          branch,
          requestedSpatialScopeRefs: [],
          requestedSourceVersionRefs: [],
        });
        expect(verifiedHuman.context.invocation.kind).toBe("human");
        expect(verifiedAgent.context.invocation.kind).toBe("agent-task");

        const forgedHuman = AuthorizationContextV2Schema.parse({
          ...agent.context,
          invocation: { kind: "human" },
        });
        const result =
          suffix === "publish"
            ? await adapter.govern(
                publishFor(
                  projectId,
                  forgedHuman,
                  {
                    kind: "knowledge-revision",
                    reference: { entityId: "unknown", versionId: "1" },
                  },
                  { kind: "review-decision", reference: { entityId: "unknown", versionId: "1" } },
                ),
              )
            : suffix === "deactivate"
              ? await adapter.govern(
                  KnowledgeGovernanceCommandV1Schema.parse({
                    kind: "deactivate-release",
                    commandId: `c16-real-c06-${suffix}`,
                    idempotencyKey: `c16-real-c06-${suffix}`,
                    projectId,
                    actorId: forgedHuman.actorId,
                    issuedAt: "2030-01-01T00:00:02.000Z",
                    authorization: forgedHuman,
                    payload: {
                      releaseRef: {
                        kind: "knowledge-release",
                        reference: { entityId: "unknown", versionId: "1" },
                      },
                      reasonCode: "agent-attempt",
                    },
                  }),
                )
              : await adapter.govern(
                  KnowledgeGovernanceCommandV1Schema.parse({
                    kind: "rollback-by-new-release",
                    commandId: `c16-real-c06-${suffix}`,
                    idempotencyKey: `c16-real-c06-${suffix}`,
                    projectId,
                    actorId: forgedHuman.actorId,
                    issuedAt: "2030-01-01T00:00:02.000Z",
                    authorization: forgedHuman,
                    payload: {
                      historicalReleaseRef: {
                        kind: "knowledge-release",
                        reference: { entityId: "unknown", versionId: "1" },
                      },
                      reviewDecisionRef: {
                        kind: "review-decision",
                        reference: { entityId: "unknown", versionId: "1" },
                      },
                      reasonCode: "agent-attempt",
                    },
                  }),
                );
        expect(result).toMatchObject({ kind: "failed", error: { code: "AUTHORIZATION_DENIED" } });
      }

      // C06 的 verify 要求调用方按同一 invocationId 授权；resolve 使用由请求派生的稳定身份。
      const resolveInvocationId = (
        requiredTypes: readonly string[],
        requiredAt: string,
        asOfRecordedAt: string,
      ) =>
        `knowledge-resolve-${sha256CanonicalJson({ requiredTypes, requiredAt, asOfRecordedAt })}`;
      const resolveWith = (requiredTypes: readonly string[], context: AuthorizationContextV2) =>
        adapter.resolveGovernedReleases({
          projectId,
          requiredDefinitionTypes: requiredTypes,
          requiredAt: GOVERNANCE_TEST_TIMESTAMP,
          asOfRecordedAt: GOVERNANCE_TEST_TIMESTAMP,
          authorization: context,
        });

      const identificationTypes = ["process-model"];
      const identificationInvocationId = resolveInvocationId(
        identificationTypes,
        GOVERNANCE_TEST_TIMESTAMP,
        GOVERNANCE_TEST_TIMESTAMP,
      );
      const identification = await actualAccess.authorize({
        invocation: { kind: "human-session", sessionToken: session.sessionToken },
        invocationId: identificationInvocationId,
        projectId,
        branch: "knowledge-modeling.identification-basis",
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
      });
      expect(await resolveWith(identificationTypes, identification.context)).toMatchObject({
        kind: "failed",
        error: { code: "BUSINESS_BLOCKED" },
      });

      const crossTypes = ["indicator-system"];
      const crossInvocationId = resolveInvocationId(
        crossTypes,
        GOVERNANCE_TEST_TIMESTAMP,
        GOVERNANCE_TEST_TIMESTAMP,
      );
      const crossAuthorized = await actualAccess.authorize({
        invocation: { kind: "human-session", sessionToken: session.sessionToken },
        invocationId: crossInvocationId,
        projectId,
        branch: "knowledge-modeling.assessment-basis",
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
      });
      expect(await resolveWith(crossTypes, crossAuthorized.context)).toMatchObject({
        kind: "failed",
        error: { code: "BUSINESS_BLOCKED" },
      });
      expect(await resolveWith(identificationTypes, crossAuthorized.context)).toMatchObject({
        kind: "failed",
        error: { code: "BUSINESS_BLOCKED" },
      });
    } finally {
      await actualAccess.close();
    }
  });

  it("publishes, deactivates, and keeps historical references resolvable by time", async () => {
    const projectId = "governance-resolve-project";
    const authorization = governanceAuthorizationFor(projectId);
    const reviewAuthorization = reviewAuthorizationFor(projectId);
    const submitted = await fixture!.adapter.govern(submitFor(projectId, authorization, "resolve"));
    expect(submitted.kind).toBe("succeeded");
    if (submitted.kind !== "succeeded" || submitted.result.kind !== "revision") return;
    const requested = await fixture!.adapter.govern(
      requestReviewFor(projectId, authorization, submitted.result.knowledgeRevisionRef),
    );
    if (requested.kind !== "succeeded" || requested.result.kind !== "review-task") return;
    const taskRef = requested.result.reviewTaskRef;
    const decision = await fixture!.reviewAudit.decideReview(
      decideApproval(projectId, reviewAuthorization, taskRef),
    );
    expect(decision.kind).toBe("succeeded");
    if (decision.kind !== "succeeded") return;
    const published = await fixture!.adapter.govern(
      publishFor(
        projectId,
        authorization,
        submitted.result.knowledgeRevisionRef,
        decision.result.reviewDecisionRef,
      ),
    );
    expect(published).toMatchObject({ kind: "succeeded", result: { kind: "release" } });
    if (published.kind !== "succeeded" || published.result.kind !== "release") return;
    const resolved = await fixture!.adapter.resolveGovernedReleases({
      projectId,
      requiredDefinitionTypes: [GENERIC_DEFINITION_TYPE],
      requiredAt: "2030-01-01T00:00:03.000Z",
      asOfRecordedAt: "2030-01-01T00:00:03.000Z",
      authorization,
    });
    expect(resolved).toMatchObject({
      kind: "succeeded",
      result: { releaseRefs: [published.result.knowledgeReleaseRef] },
    });
    const deactivated = KnowledgeGovernanceCommandV1Schema.parse({
      kind: "deactivate-release",
      commandId: nextId("deactivate"),
      idempotencyKey: nextId("deactivate-key"),
      projectId,
      actorId: authorization.actorId,
      issuedAt: "2030-01-01T00:00:04.000Z",
      authorization,
      payload: { releaseRef: published.result.knowledgeReleaseRef, reasonCode: "superseded" },
    });
    expect(await fixture!.adapter.govern(deactivated)).toMatchObject({ kind: "succeeded" });
    const unavailable = await fixture!.adapter.resolveGovernedReleases({
      projectId,
      requiredDefinitionTypes: [GENERIC_DEFINITION_TYPE],
      requiredAt: "2030-01-01T00:00:05.000Z",
      asOfRecordedAt: "2030-01-01T00:00:05.000Z",
      authorization,
    });
    expect(unavailable).toMatchObject({ kind: "failed", error: { code: "BUSINESS_BLOCKED" } });
    const rollback = KnowledgeGovernanceCommandV1Schema.parse({
      kind: "rollback-by-new-release",
      commandId: nextId("rollback"),
      idempotencyKey: nextId("rollback-key"),
      projectId,
      actorId: authorization.actorId,
      issuedAt: "2030-01-01T00:00:06.000Z",
      authorization,
      payload: {
        historicalReleaseRef: published.result.knowledgeReleaseRef,
        reviewDecisionRef: decision.result.reviewDecisionRef,
        reasonCode: "restore-stable-version",
      },
    });
    const restored = await fixture!.adapter.govern(rollback);
    expect(restored).toMatchObject({ kind: "succeeded", result: { kind: "release" } });
    if (restored.kind !== "succeeded" || restored.result.kind !== "release") return;
    const restoredResolution = await fixture!.adapter.resolveGovernedReleases({
      projectId,
      requiredDefinitionTypes: [GENERIC_DEFINITION_TYPE],
      requiredAt: "2030-01-01T00:00:07.000Z",
      asOfRecordedAt: "2030-01-01T00:00:07.000Z",
      authorization,
    });
    expect(restoredResolution).toMatchObject({
      kind: "succeeded",
      result: { releaseRefs: [restored.result.knowledgeReleaseRef] },
    });
  });
  it("runs the C17 release policy inside the publish and rollback transactions", async () => {
    const projectId = "governance-c17-transaction-policy";
    const authorization = governanceAuthorizationFor(projectId);
    const reviewAuthorization = reviewAuthorizationFor(projectId);
    const adapter = new PostgresKnowledgeGovernanceAdapter({
      db: fixture!.runtime.db,
      transactionUnit: fixture!.transactionUnit,
      access: fixture!.access,
      reviewAudit: fixture!.reviewAudit,
      now: () => new Date(GOVERNANCE_TEST_TIMESTAMP),
      reviewAuthorizationProvider: fixture!.reviewAuthorizationProvider(),
      identificationKnowledgePolicy,
    });
    const submitted = await adapter.govern(
      submitFor(projectId, authorization, "policy", undefined, {
        definitionType: "process-model",
      }),
    );
    if (submitted.kind !== "succeeded" || submitted.result.kind !== "revision") {
      throw new Error(`policy submit failed: ${JSON.stringify(submitted)}`);
    }
    const requested = await adapter.govern(
      requestReviewFor(projectId, authorization, submitted.result.knowledgeRevisionRef),
    );
    if (requested.kind !== "succeeded" || requested.result.kind !== "review-task") {
      throw new Error(`policy review request failed: ${JSON.stringify(requested)}`);
    }
    const decision = await fixture!.reviewAudit.decideReview(
      decideApproval(projectId, reviewAuthorization, requested.result.reviewTaskRef),
    );
    if (decision.kind !== "succeeded") throw new Error("review decision failed");
    const callsBefore = identificationAppendCalls.length;
    const published = await adapter.govern(
      publishFor(
        projectId,
        authorization,
        submitted.result.knowledgeRevisionRef,
        decision.result.reviewDecisionRef,
      ),
    );
    if (published.kind !== "succeeded" || published.result.kind !== "release") {
      throw new Error(`policy publish failed: ${JSON.stringify(published)}`);
    }
    // 发布路径：同一事务上下文内被调用一次，成员发布返回空事件。
    expect(identificationAppendCalls).toHaveLength(callsBefore + 1);
    expect(identificationAppendCalls.at(-1)?.input.command.kind).toBe("publish-approved-release");
    expect(identificationAppendCalls.at(-1)?.input.requiredAt).toBe(GOVERNANCE_TEST_TIMESTAMP);
    expect(identificationAppendCalls.at(-1)?.input.revision.definitionType).toBe("process-model");
    const releaseEvents = await fixture!.postgres.adminPool.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM outbox.events WHERE producer_command_id = $1`,
      [
        (
          await fixture!.postgres.adminPool.query<{ command_id: string }>(
            `SELECT command_id FROM business.knowledge_releases WHERE release_id = $1`,
            [published.result.knowledgeReleaseRef.reference.entityId],
          )
        ).rows[0]?.command_id ?? "missing",
      ],
    );
    expect(releaseEvents.rows[0]?.count).toBe("0");

    // 回滚路径同样在同一事务上下文内调用策略。
    const rollback = KnowledgeGovernanceCommandV1Schema.parse({
      kind: "rollback-by-new-release",
      commandId: nextId("rollback-policy"),
      idempotencyKey: nextId("rollback-policy-key"),
      projectId,
      actorId: authorization.actorId,
      issuedAt: "2030-01-01T00:00:06.000Z",
      authorization,
      payload: {
        historicalReleaseRef: published.result.knowledgeReleaseRef,
        reviewDecisionRef: decision.result.reviewDecisionRef,
        reasonCode: "restore",
      },
    });
    const restored = await adapter.govern(rollback);
    if (restored.kind !== "succeeded" || restored.result.kind !== "release") {
      throw new Error(`policy rollback failed: ${JSON.stringify(restored)}`);
    }
    expect(identificationAppendCalls).toHaveLength(callsBefore + 2);
    expect(identificationAppendCalls.at(-1)?.input.command.kind).toBe("rollback-by-new-release");
    expect(identificationAppendCalls.at(-1)?.input.requiredAt).toBe("2030-01-01T00:00:06.000Z");
  });

  it("closes a C17 publish without the identification policy and rolls it back", async () => {
    const projectId = "governance-c17-policy-missing";
    const authorization = governanceAuthorizationFor(projectId);
    const reviewAuthorization = reviewAuthorizationFor(projectId);
    // 未注入识别知识策略的 C16 实例：发布路径必须对 C17 类型关闭失败。
    const withoutPolicy = new PostgresKnowledgeGovernanceAdapter({
      db: fixture!.runtime.db,
      transactionUnit: fixture!.transactionUnit,
      access: fixture!.access,
      reviewAudit: fixture!.reviewAudit,
      now: () => new Date(GOVERNANCE_TEST_TIMESTAMP),
      reviewAuthorizationProvider: fixture!.reviewAuthorizationProvider(),
    });
    const submitted = await withoutPolicy.govern(
      submitFor(projectId, authorization, "missing-policy", undefined, {
        definitionType: "process-model",
      }),
    );
    if (submitted.kind !== "succeeded" || submitted.result.kind !== "revision") {
      throw new Error(`submit failed: ${JSON.stringify(submitted)}`);
    }
    const requested = await withoutPolicy.govern(
      requestReviewFor(projectId, authorization, submitted.result.knowledgeRevisionRef),
    );
    if (requested.kind !== "succeeded" || requested.result.kind !== "review-task") {
      throw new Error(`review request failed: ${JSON.stringify(requested)}`);
    }
    const decision = await fixture!.reviewAudit.decideReview(
      decideApproval(projectId, reviewAuthorization, requested.result.reviewTaskRef),
    );
    if (decision.kind !== "succeeded") throw new Error("review decision failed");
    const published = await withoutPolicy.govern(
      publishFor(
        projectId,
        authorization,
        submitted.result.knowledgeRevisionRef,
        decision.result.reviewDecisionRef,
      ),
    );
    expect(published).toMatchObject({
      kind: "failed",
      error: {
        code: "BUSINESS_BLOCKED",
        blockerKind: "identification-knowledge-policy-required",
      },
    });
    // 缺失策略时发布事务整体回滚：没有 release、没有完成回执、没有识别基础事件。
    const state = await fixture!.postgres.adminPool.query<{
      releases: string;
      receipts: string;
      events: string;
    }>(
      `SELECT
         (SELECT count(*)::text FROM business.knowledge_releases
           WHERE project_id = $1 AND revision_id = $2) AS releases,
         (SELECT count(*)::text FROM business.command_receipts
           WHERE project_id = $1 AND command_kind = 'knowledge.publish-approved-release.v1'
             AND completed_at IS NOT NULL) AS receipts,
         (SELECT count(*)::text FROM outbox.events
           WHERE project_id = $1
             AND event_type = 'knowledge.identification-basis-published.v1') AS events`,
      [projectId, submitted.result.knowledgeRevisionRef.reference.entityId],
    );
    expect(state.rows[0]).toEqual({ releases: "0", receipts: "0", events: "0" });
  });

  it("rolls the whole publish back when the C17 policy rejects inside the transaction", async () => {
    const projectId = "governance-c17-policy-failure";
    const authorization = governanceAuthorizationFor(projectId);
    const reviewAuthorization = reviewAuthorizationFor(projectId);
    const failing = new PostgresKnowledgeGovernanceAdapter({
      db: fixture!.runtime.db,
      transactionUnit: fixture!.transactionUnit,
      access: fixture!.access,
      reviewAudit: fixture!.reviewAudit,
      now: () => new Date(GOVERNANCE_TEST_TIMESTAMP),
      reviewAuthorizationProvider: fixture!.reviewAuthorizationProvider(),
      identificationKnowledgePolicy: {
        appendRelease: async () => {
          throw new KnowledgeLifecycleError({
            code: "BUSINESS_BLOCKED",
            reasonCode: "c17-policy-rejected",
            targetRef: artifactFor("policy-fault"),
          });
        },
      },
    });
    const submitted = await failing.govern(
      submitFor(projectId, authorization, "fault", undefined, {
        definitionType: "process-model",
      }),
    );
    if (submitted.kind !== "succeeded" || submitted.result.kind !== "revision") {
      throw new Error(`submit failed: ${JSON.stringify(submitted)}`);
    }
    const requested = await failing.govern(
      requestReviewFor(projectId, authorization, submitted.result.knowledgeRevisionRef),
    );
    if (requested.kind !== "succeeded" || requested.result.kind !== "review-task") {
      throw new Error(`review request failed: ${JSON.stringify(requested)}`);
    }
    const decision = await fixture!.reviewAudit.decideReview(
      decideApproval(projectId, reviewAuthorization, requested.result.reviewTaskRef),
    );
    if (decision.kind !== "succeeded") throw new Error("review decision failed");
    const published = await failing.govern(
      publishFor(
        projectId,
        authorization,
        submitted.result.knowledgeRevisionRef,
        decision.result.reviewDecisionRef,
      ),
    );
    expect(published).toMatchObject({
      kind: "failed",
      error: { code: "BUSINESS_BLOCKED", blockerKind: "c17-policy-rejected" },
    });
    // 发布事务整体回滚：没有 release、没有完成回执、没有识别基础事件。
    const state = await fixture!.postgres.adminPool.query<{
      releases: string;
      receipts: string;
      events: string;
    }>(
      `SELECT
         (SELECT count(*)::text FROM business.knowledge_releases
           WHERE project_id = $1 AND revision_id = $2) AS releases,
         (SELECT count(*)::text FROM business.command_receipts
           WHERE project_id = $1 AND command_kind = 'knowledge.publish-approved-release.v1'
             AND completed_at IS NOT NULL) AS receipts,
         (SELECT count(*)::text FROM outbox.events
           WHERE project_id = $1
             AND event_type = 'knowledge.identification-basis-published.v1') AS events`,
      [projectId, submitted.result.knowledgeRevisionRef.reference.entityId],
    );
    expect(state.rows[0]).toEqual({ releases: "0", receipts: "0", events: "0" });
  });

  it("selects the resolver branch by knowledge family before any database access", async () => {
    const projectId = "governance-family-branch";
    const authorization = governanceAuthorizationFor(projectId);
    const verifiedBranches: string[] = [];
    const access = {
      verify: async (request: { branch: string }) => {
        verifiedBranches.push(request.branch);
        return {
          context: authorization,
          contextRef: authorization.authorizationContextRef,
          redacted: false,
        };
      },
    } as unknown as LocalIdentityAccessV1;
    const adapter = new PostgresKnowledgeGovernanceAdapter({
      db: fixture!.runtime.db,
      transactionUnit: fixture!.transactionUnit,
      access,
      reviewAudit: fixture!.reviewAudit,
      now: () => new Date(GOVERNANCE_TEST_TIMESTAMP),
      reviewAuthorizationProvider: fixture!.reviewAuthorizationProvider(),
    });

    const resolveFor = (requiredDefinitionTypes: readonly string[]) =>
      adapter.resolveGovernedReleases({
        projectId,
        requiredDefinitionTypes,
        requiredAt: GOVERNANCE_TEST_TIMESTAMP,
        asOfRecordedAt: GOVERNANCE_TEST_TIMESTAMP,
        authorization,
      });

    const identification = await resolveFor([
      "process-model",
      "risk-mechanism",
      "retrieval-evidence-base",
      "standard-library",
      "case-library",
    ]);
    expect(identification).toMatchObject({ kind: "failed", error: { code: "BUSINESS_BLOCKED" } });
    expect(verifiedBranches).toEqual(["knowledge-modeling.identification-basis"]);

    const assessment = await resolveFor(["indicator-system", "risk-matrix"]);
    expect(assessment).toMatchObject({ kind: "failed", error: { code: "BUSINESS_BLOCKED" } });
    expect(verifiedBranches).toEqual([
      "knowledge-modeling.identification-basis",
      "knowledge-modeling.assessment-basis",
    ]);

    const mixed = await resolveFor(["process-model", "indicator-system"]);
    expect(mixed).toMatchObject({ kind: "failed", error: { code: "UNSUPPORTED_CONTRACT" } });
    expect(verifiedBranches).toEqual([
      "knowledge-modeling.identification-basis",
      "knowledge-modeling.assessment-basis",
    ]);
  });

  it("derives the exact structured authorization DTOs for review requests and approval proofs", async () => {
    const projectId = "governance-structured-authorization";
    const authorization = governanceAuthorizationFor(projectId);
    const reviewAuthorization = reviewAuthorizationFor(projectId);
    const requests: KnowledgeGovernanceReviewAuthorizationRequestV1[] = [];
    const baseProvider = fixture!.reviewAuthorizationProvider();
    const adapter = new PostgresKnowledgeGovernanceAdapter({
      db: fixture!.runtime.db,
      transactionUnit: fixture!.transactionUnit,
      access: fixture!.access,
      reviewAudit: fixture!.reviewAudit,
      now: () => new Date(GOVERNANCE_TEST_TIMESTAMP),
      identificationKnowledgePolicy,
      reviewAuthorizationProvider: {
        authorize: async (input) => {
          requests.push(input);
          return await baseProvider.authorize(input);
        },
      },
    });
    const submitted = await adapter.govern(submitFor(projectId, authorization, "structured"));
    if (submitted.kind !== "succeeded" || submitted.result.kind !== "revision") {
      throw new Error(`submit failed: ${JSON.stringify(submitted)}`);
    }
    const requested = await adapter.govern(
      requestReviewFor(projectId, authorization, submitted.result.knowledgeRevisionRef),
    );
    if (requested.kind !== "succeeded" || requested.result.kind !== "review-task") {
      throw new Error(`review request failed: ${JSON.stringify(requested)}`);
    }
    const reviewRequest = requests[0];
    expect(reviewRequest).toMatchObject({
      task: "request-review",
      projectId,
      actorId: authorization.actorId,
      branch: "review-audit.request-review",
      requestedAt: GOVERNANCE_TEST_TIMESTAMP,
      revisionRef: submitted.result.knowledgeRevisionRef,
    });
    // C16 派生精确调用身份：invocationId 必须与评审尝试 id 唯一对应。
    if (reviewRequest?.task !== "request-review") throw new Error("review DTO is missing");
    expect(reviewRequest.invocationId).toBe(`${reviewRequest.reviewAttemptId}:review`);
    const decision = await fixture!.reviewAudit.decideReview(
      decideApproval(projectId, reviewAuthorization, requested.result.reviewTaskRef),
    );
    if (decision.kind !== "succeeded") throw new Error("review decision failed");
    const publishCommand = publishFor(
      projectId,
      authorization,
      submitted.result.knowledgeRevisionRef,
      decision.result.reviewDecisionRef,
    );
    expect(await adapter.govern(publishCommand)).toMatchObject({
      kind: "succeeded",
      result: { kind: "release" },
    });
    expect(requests[1]).toMatchObject({
      task: "verify-knowledge-revision-approval",
      projectId,
      actorId: authorization.actorId,
      invocationId: `${publishCommand.commandId}:approval`,
      branch: "review-audit.verify-knowledge-revision-approval",
      revisionRef: submitted.result.knowledgeRevisionRef,
      reviewDecisionRef: decision.result.reviewDecisionRef,
    });
  }, 240_000);

  it("closes the failure before C07 when the structured authorization binding differs", async () => {
    const baseProvider = fixture!.reviewAuthorizationProvider();
    const mutatedProvider = (
      change: (context: AuthorizationContextV2) => AuthorizationContextV2,
    ): KnowledgeGovernanceReviewAuthorizationProviderV1 => ({
      authorize: async (input) => change(await baseProvider.authorize(input)),
    });
    const runDenied = async (
      name: string,
      provider: KnowledgeGovernanceReviewAuthorizationProviderV1 | undefined,
    ) => {
      const projectId = `governance-structured-denied-${name}`;
      const authorization = governanceAuthorizationFor(projectId);
      const adapter = new PostgresKnowledgeGovernanceAdapter({
        db: fixture!.runtime.db,
        transactionUnit: fixture!.transactionUnit,
        access: fixture!.access,
        reviewAudit: fixture!.reviewAudit,
        now: () => new Date(GOVERNANCE_TEST_TIMESTAMP),
        ...(provider === undefined ? {} : { reviewAuthorizationProvider: provider }),
      });
      const submitted = await adapter.govern(submitFor(projectId, authorization, name));
      if (submitted.kind !== "succeeded" || submitted.result.kind !== "revision") {
        throw new Error(`${name}: submit failed: ${JSON.stringify(submitted)}`);
      }
      const requestReview = vi.spyOn(fixture!.reviewAudit, "requestReview");
      const requested = await adapter.govern(
        requestReviewFor(projectId, authorization, submitted.result.knowledgeRevisionRef),
      );
      expect(requested, name).toMatchObject({
        kind: "failed",
        error: { code: "AUTHORIZATION_DENIED" },
      });
      // C07 读取前关闭失败：评审端口零调用、评审绑定零行。
      expect(requestReview, name).not.toHaveBeenCalled();
      requestReview.mockRestore();
      const links = await fixture!.postgres.adminPool.query<{ reviews: string }>(
        `SELECT count(*)::text AS reviews FROM business.knowledge_review_links
          WHERE project_id = $1 AND review_task_ref IS NOT NULL`,
        [projectId],
      );
      expect(links.rows[0]?.reviews, name).toBe("0");
    };
    await runDenied("missing-provider", undefined);
    await runDenied(
      "wrong-project",
      mutatedProvider((context) => ({
        ...context,
        projectId: "governance-structured-denied-elsewhere",
      })),
    );
    await runDenied(
      "wrong-actor",
      mutatedProvider((context) => ({
        ...context,
        actorId: "governance-structured-denied-other-actor",
      })),
    );
    await runDenied(
      "wrong-capability",
      mutatedProvider((context) => ({
        ...context,
        grantedActions: ["read-audit-and-trace"],
      })),
    );
    await runDenied(
      "extra-action",
      mutatedProvider((context) => ({
        ...context,
        grantedActions: [...context.grantedActions, "read-audit-and-trace"],
      })),
    );
    // C16 亲自复验 invocation：provider 返回绑定到另一调用身份的上下文必须关闭失败。
    await runDenied("wrong-invocation", {
      authorize: async (input) =>
        await baseProvider.authorize({ ...input, invocationId: `${input.invocationId}:other` }),
    });
  }, 240_000);

  it("keeps post-deactivation evolution on the latest historical release", async () => {
    const projectId = "governance-post-deactivation";
    const authorization = governanceAuthorizationFor(projectId);
    const reviewAuthorization = reviewAuthorizationFor(projectId);
    const submitted = await fixture!.adapter.govern(
      submitFor(projectId, authorization, "post-deactivation"),
    );
    expect(submitted.kind).toBe("succeeded");
    if (submitted.kind !== "succeeded" || submitted.result.kind !== "revision") return;
    const requested = await fixture!.adapter.govern(
      requestReviewFor(projectId, authorization, submitted.result.knowledgeRevisionRef),
    );
    expect(requested.kind).toBe("succeeded");
    if (requested.kind !== "succeeded" || requested.result.kind !== "review-task") return;
    const decision = await fixture!.reviewAudit.decideReview(
      decideApproval(projectId, reviewAuthorization, requested.result.reviewTaskRef),
    );
    expect(decision.kind).toBe("succeeded");
    if (decision.kind !== "succeeded") return;
    const published = await fixture!.adapter.govern(
      publishFor(
        projectId,
        authorization,
        submitted.result.knowledgeRevisionRef,
        decision.result.reviewDecisionRef,
      ),
    );
    expect(published).toMatchObject({ kind: "succeeded", result: { kind: "release" } });
    if (published.kind !== "succeeded" || published.result.kind !== "release") return;

    // 唯一发布停用：active current 为空，但该发布仍是唯一历史演进基线。
    const deactivated = await fixture!.adapter.govern(
      KnowledgeGovernanceCommandV1Schema.parse({
        kind: "deactivate-release",
        commandId: nextId("post-deactivation-deactivate"),
        idempotencyKey: nextId("post-deactivation-deactivate-key"),
        projectId,
        actorId: authorization.actorId,
        issuedAt: "2030-01-01T00:00:04.000Z",
        authorization,
        payload: { releaseRef: published.result.knowledgeReleaseRef, reasonCode: "superseded" },
      }),
    );
    expect(deactivated).toMatchObject({ kind: "succeeded" });
    expect(
      await fixture!.adapter.resolveGovernedReleases({
        projectId,
        requiredDefinitionTypes: ["process-model"],
        requiredAt: "2030-01-01T00:00:05.000Z",
        asOfRecordedAt: "2030-01-01T00:00:05.000Z",
        authorization,
      }),
    ).toMatchObject({ kind: "failed", error: { code: "BUSINESS_BLOCKED" } });

    // 并发提交都引用该历史基线：每条有效命令各自创建不可变修订。
    const concurrentSubmits = await Promise.all([
      fixture!.adapter.govern(
        submitFor(
          projectId,
          authorization,
          "post-deactivation-a",
          published.result.knowledgeReleaseRef,
          { issuedAt: "2030-01-01T00:00:05.000Z" },
        ),
      ),
      fixture!.adapter.govern(
        submitFor(
          projectId,
          authorization,
          "post-deactivation-b",
          published.result.knowledgeReleaseRef,
          { issuedAt: "2030-01-01T00:00:05.000Z" },
        ),
      ),
    ]);
    expect(concurrentSubmits.map((result) => result.kind)).toEqual(["succeeded", "succeeded"]);
    const revisions = concurrentSubmits.flatMap((result) =>
      result.kind === "succeeded" && result.result.kind === "revision"
        ? [result.result.knowledgeRevisionRef]
        : [],
    );
    expect(revisions).toHaveLength(2);

    const reviewDecisions: ReviewDecisionRefV1[] = [];
    for (const revisionRef of revisions) {
      const review = await fixture!.adapter.govern(
        requestReviewFor(projectId, authorization, revisionRef, "2030-01-01T00:00:06.000Z"),
      );
      expect(review).toMatchObject({ kind: "succeeded", result: { kind: "review-task" } });
      if (review.kind !== "succeeded" || review.result.kind !== "review-task") return;
      const approved = await fixture!.reviewAudit.decideReview(
        decideApproval(
          projectId,
          reviewAuthorization,
          review.result.reviewTaskRef,
          "approve-publication",
          "2030-01-01T00:00:07.000Z",
        ),
      );
      expect(approved).toMatchObject({ kind: "succeeded" });
      if (approved.kind !== "succeeded") return;
      reviewDecisions.push(approved.result.reviewDecisionRef);
    }

    // 停用期间的并发发布：只有一条命令创建新发布，另一条按陈旧基线拒绝。
    const publishCommands = revisions.map((revisionRef, index) =>
      publishFor(
        projectId,
        authorization,
        revisionRef,
        reviewDecisions[index]!,
        "2030-01-01T00:00:08.000Z",
        "2030-01-01T00:00:08.000Z",
      ),
    );
    const attempts = await Promise.all(
      publishCommands.map(async (command, index) => ({
        index,
        revisionRef: revisions[index]!,
        command,
        result: await fixture!.adapter.govern(command),
      })),
    );
    expect(attempts.map((attempt) => attempt.result.kind).sort()).toEqual(["failed", "succeeded"]);
    const staleAttempt = attempts.find((attempt) => attempt.result.kind === "failed")!;
    expect(staleAttempt.result).toMatchObject({
      kind: "failed",
      error: { code: "STALE_VERSION" },
    });
    const winner = attempts.find((attempt) => attempt.result.kind === "succeeded")!;
    const winnerResult = winner.result;
    if (winnerResult.kind !== "succeeded" || winnerResult.result.kind !== "release") return;

    // 同命令幂等重放返回原发布；不同命令不得重复发布同一修订。
    expect(await fixture!.adapter.govern(winner.command)).toEqual(winnerResult);
    const repeatPublish = publishFor(
      projectId,
      authorization,
      winner.revisionRef,
      reviewDecisions[winner.index]!,
      "2030-01-01T00:00:09.000Z",
      "2030-01-01T00:00:09.000Z",
    );
    expect(await fixture!.adapter.govern(repeatPublish)).toMatchObject({
      kind: "failed",
      error: { code: "STALE_VERSION" },
    });
    // 已有更新发布成立后，旧历史基线不再接受新提交。
    expect(
      await fixture!.adapter.govern(
        submitFor(
          projectId,
          authorization,
          "post-deactivation-old-base",
          published.result.knowledgeReleaseRef,
          { issuedAt: "2030-01-01T00:00:09.000Z" },
        ),
      ),
    ).toMatchObject({ kind: "failed", error: { code: "STALE_VERSION" } });

    const counts = await Promise.all([
      fixture!.postgres.adminPool.query<{ count: string }>(
        `SELECT count(*)::text AS count FROM business.knowledge_releases WHERE project_id = $1`,
        [projectId],
      ),
      fixture!.postgres.adminPool.query<{ count: string }>(
        `SELECT count(*)::text AS count FROM business.command_receipts WHERE command_id = $1`,
        [repeatPublish.commandId],
      ),
    ]);
    expect(counts.map((outcome) => outcome.rows[0]?.count)).toEqual(["2", "0"]);

    // 新发布接替运行解析；停用的历史发布仍不可解析。
    expect(
      await fixture!.adapter.resolveGovernedReleases({
        projectId,
        requiredDefinitionTypes: ["process-model"],
        requiredAt: "2030-01-01T00:00:10.000Z",
        asOfRecordedAt: "2030-01-01T00:00:10.000Z",
        authorization,
      }),
    ).toMatchObject({
      kind: "succeeded",
      result: { releaseRefs: [winnerResult.result.knowledgeReleaseRef] },
    });
  });

  it("blocks C19 scoring-rule submissions while the scoring-rule policy is missing", async () => {
    const projectId = "governance-c19-policy-missing";
    const authorization = governanceAuthorizationFor(projectId);
    const submitted = await fixture!.adapter.govern(
      KnowledgeGovernanceCommandV1Schema.parse({
        kind: "submit-revision",
        commandId: nextId("c19-submit-missing-policy"),
        idempotencyKey: nextId("c19-submit-missing-policy-key"),
        projectId,
        actorId: authorization.actorId,
        issuedAt: GOVERNANCE_TEST_TIMESTAMP,
        authorization,
        payload: {
          definitionType: "structured-scoring-rule",
          candidateArtifactRef: artifactFor("c19-missing-policy"),
          evidenceReferences: [
            {
              locator: { sourceSegmentId: "segment-c19-missing-policy" },
              sourceVersion: { entityId: "source-c19-missing-policy", versionId: "1" },
            },
          ],
        },
      }),
    );
    expect(submitted).toMatchObject({
      kind: "failed",
      error: { code: "BUSINESS_BLOCKED", blockerKind: "scoring-rule-policy-required" },
    });
  });
});

describe.sequential("PostgreSQL knowledge-governance adapter with a C18 content policy", () => {
  const preparedFor = (definitionType: string): PreparedAssessmentConfigurationV1 =>
    ({
      definitionType: AssessmentConfigurationDefinitionTypeV1Schema.parse(definitionType),
      projectRevisionRef: {
        kind: "project-revision",
        reference: { entityId: "project-revision-stub", versionId: "1" },
      },
      configurationSetRef: { entityId: "configuration-set-stub", versionId: "1" },
      contentDigest: "a".repeat(64),
      summary: { itemCount: 1, identityIds: ["stub-identity"] },
      document: {} as PreparedAssessmentConfigurationV1["document"],
    }) satisfies PreparedAssessmentConfigurationV1;

  const policyStub = () => {
    const prepareRevision = vi.fn(async () => preparedFor("risk-matrix"));
    const appendPreparedRevision = vi.fn(async () => undefined);
    const assertRevisionMetadata = vi.fn(async () => undefined);
    const appendRelease = vi.fn(
      async (
        context: TransactionContextV1,
        input: AssessmentConfigurationReleaseAppendV1,
      ): Promise<DomainEventV1[]> => {
        // The C18 seam must receive the C16 transaction context and the release facts.
        expect(context).toBeDefined();
        return [
          DomainEventV1Schema.parse({
            schemaVersion: "1",
            eventId: `stub-assessment-basis-${input.releaseRef.reference.entityId}`,
            eventVersion: 1,
            projectId: input.command.projectId,
            aggregateRef: input.releaseRef,
            occurredAt: input.command.issuedAt,
            recordedAt: input.recordedAt,
            causationId: input.command.commandId,
            correlationId: input.command.idempotencyKey,
            producerCommandId: input.command.commandId,
            idempotencyKey: input.command.idempotencyKey,
            authorizationContextRef: input.command.authorizationContextRef,
            auditTrailRef: {
              kind: "audit-trail",
              reference: {
                entityId: input.audit.auditEntryId,
                versionId: input.audit.version.versionId,
              },
            },
            eventType: "knowledge.assessment-basis-published.v1",
            payload: {
              basisKind: "assessment-basis",
              newKnowledgeReleaseRef: input.releaseRef,
              affectedProjectRevisionRef: {
                kind: "project-revision",
                reference: { entityId: "project-revision-stub", versionId: "1" },
              },
            },
          }),
        ];
      },
    );
    const resolveConfigurationSet = vi.fn(async (): Promise<AssessmentConfigurationSetResultV1> => {
      throw new Error("resolution is not exercised here");
    });
    const policy: AssessmentConfigurationGovernancePolicyV1 = {
      prepareRevision,
      appendPreparedRevision,
      assertRevisionMetadata,
      appendRelease,
      resolveConfigurationSet,
    };
    return {
      policy,
      prepareRevision,
      appendPreparedRevision,
      assertRevisionMetadata,
      appendRelease,
    };
  };

  let fixture: KnowledgeGovernancePostgresFixture | undefined;
  let stub: ReturnType<typeof policyStub> | undefined;

  beforeAll(async () => {
    stub = policyStub();
    fixture = await startKnowledgeGovernanceFixture({
      assessmentConfigurationPolicy: stub.policy,
    });
  }, 180_000);

  afterAll(async () => {
    await fixture?.close().catch(() => undefined);
  });

  it("keeps non C18 governance behavior unchanged and never calls the policy", async () => {
    const projectId = "governance-c18-seam-non-c18";
    const authorization = governanceAuthorizationFor(projectId);
    const submitted = await fixture!.adapter.govern(
      submitFor(projectId, authorization, "seam-non-c18"),
    );
    expect(submitted).toMatchObject({ kind: "succeeded", result: { kind: "revision" } });
    expect(stub!.prepareRevision).not.toHaveBeenCalled();
    expect(stub!.appendPreparedRevision).not.toHaveBeenCalled();
    expect(stub!.appendRelease).not.toHaveBeenCalled();
  });

  it("runs C18 content verification inside the C16 revision transaction", async () => {
    const projectId = "governance-c18-seam-submit";
    const authorization = governanceAuthorizationFor(projectId);
    const reviewAuthorization = reviewAuthorizationFor(projectId);
    const definitionType = "risk-matrix";
    const artifactRef = artifactFor("c18-seam");
    const submitted = await fixture!.adapter.govern(
      KnowledgeGovernanceCommandV1Schema.parse({
        kind: "submit-revision",
        commandId: nextId("c18-submit"),
        idempotencyKey: nextId("c18-submit-key"),
        projectId,
        actorId: authorization.actorId,
        issuedAt: GOVERNANCE_TEST_TIMESTAMP,
        authorization,
        payload: {
          definitionType,
          candidateArtifactRef: artifactRef,
          evidenceReferences: [
            {
              locator: { sourceSegmentId: "segment-c18-seam" },
              sourceVersion: { entityId: "source-c18-seam", versionId: "1" },
            },
          ],
        },
      }),
    );
    expect(submitted).toMatchObject({ kind: "succeeded", result: { kind: "revision" } });
    if (submitted.kind !== "succeeded" || submitted.result.kind !== "revision") return;
    expect(stub!.prepareRevision).toHaveBeenCalledTimes(1);
    expect(stub!.appendPreparedRevision).toHaveBeenCalledTimes(1);
    const appendInput = stub!.appendPreparedRevision.mock.calls[0]![1];
    expect(appendInput.prepared.contentDigest).toBe("a".repeat(64));

    const revisionRow = await fixture!.postgres.adminPool.query<{
      audit_entry_id: string;
      definition_type: string;
    }>(
      `SELECT audit_entry_id, definition_type FROM business.knowledge_revisions
        WHERE revision_id = $1`,
      [submitted.result.knowledgeRevisionRef.reference.entityId],
    );
    expect(revisionRow.rows[0]?.audit_entry_id).toBe(appendInput.auditEntryId);
    expect(revisionRow.rows[0]?.definition_type).toBe(definitionType);

    const requested = await fixture!.adapter.govern(
      requestReviewFor(projectId, authorization, submitted.result.knowledgeRevisionRef),
    );
    expect(requested).toMatchObject({ kind: "succeeded", result: { kind: "review-task" } });
    expect(stub!.assertRevisionMetadata).toHaveBeenCalledTimes(1);
    if (requested.kind !== "succeeded" || requested.result.kind !== "review-task") return;

    const decision = await fixture!.reviewAudit.decideReview(
      decideApproval(projectId, reviewAuthorization, requested.result.reviewTaskRef),
    );
    expect(decision.kind).toBe("succeeded");
    if (decision.kind !== "succeeded") return;
    const published = await fixture!.adapter.govern(
      publishFor(
        projectId,
        authorization,
        submitted.result.knowledgeRevisionRef,
        decision.result.reviewDecisionRef,
      ),
    );
    expect(published).toMatchObject({ kind: "succeeded", result: { kind: "release" } });
    expect(stub!.appendRelease).toHaveBeenCalledTimes(1);
    if (published.kind !== "succeeded" || published.result.kind !== "release") return;

    const events = await fixture!.postgres.adminPool.query<{ event_type: string }>(
      `SELECT event_type FROM outbox.events WHERE producer_command_id = $1`,
      [
        (
          await fixture!.postgres.adminPool.query<{ command_id: string }>(
            `SELECT command_id FROM business.knowledge_releases WHERE release_id = $1`,
            [published.result.knowledgeReleaseRef.reference.entityId],
          )
        ).rows[0]?.command_id ?? "missing",
      ],
    );
    expect(events.rows.map((row) => row.event_type)).toEqual([
      "knowledge.assessment-basis-published.v1",
    ]);
  });
});

describe.sequential(
  "PostgreSQL knowledge-governance adapter with a C19 scoring-rules policy",
  () => {
    const staleVersionProjectId = "governance-c19-seam-stale-version";

    const preparedFor = (
      definitionType: SubmitScoringRuleRevisionV1["definitionType"],
    ): PreparedScoringRuleV1 =>
      ({
        definitionType,
        projectRevisionRef: {
          kind: "project-revision",
          reference: { entityId: "project-revision-stub", versionId: "1" },
        },
        compatibilityRef: { entityId: "compatibility-stub", versionId: "1" },
        contentDigest: "b".repeat(64),
        itemCount: 3,
      }) satisfies PreparedScoringRuleV1;

    const policyStub = () => {
      const prepareRevision = vi.fn(
        async (command: SubmitScoringRuleRevisionV1): Promise<PreparedScoringRuleV1> => {
          if (command.projectId === staleVersionProjectId) {
            throw new ScoringRuleError({
              code: "STALE_VERSION",
              reasonCode: "scoring-rule-base-version-conflict",
              targetRef: {
                kind: "knowledge-revision",
                reference: { entityId: "c19-seam-stale-version", versionId: "1" },
              },
            });
          }
          return preparedFor(command.definitionType);
        },
      );
      const appendPreparedRevision = vi.fn(async (): Promise<void> => undefined);
      const assertRevisionMetadata = vi.fn(async (): Promise<void> => undefined);
      const appendRelease = vi.fn(async () => [] as DomainEventV1[]);
      const policy: ScoringRulesGovernancePolicyV1 = {
        prepareRevision,
        appendPreparedRevision,
        assertRevisionMetadata,
        appendRelease,
      };
      return {
        policy,
        prepareRevision,
        appendPreparedRevision,
        assertRevisionMetadata,
        appendRelease,
      };
    };

    const stub = policyStub();
    let fixture: KnowledgeGovernancePostgresFixture | undefined;

    beforeAll(async () => {
      fixture = await startKnowledgeGovernanceFixture({ scoringRulesPolicy: stub.policy });
    }, 180_000);

    afterAll(async () => {
      await fixture?.close().catch(() => undefined);
    });

    it("keeps non C19 governance behavior unchanged and never calls the policy", async () => {
      const projectId = "governance-c19-seam-non-c19";
      const authorization = governanceAuthorizationFor(projectId);
      const submitted = await fixture!.adapter.govern(
        submitFor(projectId, authorization, "seam-non-c19"),
      );
      expect(submitted).toMatchObject({ kind: "succeeded", result: { kind: "revision" } });
      expect(stub!.prepareRevision).not.toHaveBeenCalled();
      expect(stub!.appendPreparedRevision).not.toHaveBeenCalled();
      expect(stub!.appendRelease).not.toHaveBeenCalled();
    });

    it("C19 发布门禁先于 release insert：发布真实顺序跨 submit、review、publish 接缝", async () => {
      const projectId = "governance-c19-seam-submit";
      const authorization = governanceAuthorizationFor(projectId);
      const reviewAuthorization = reviewAuthorizationFor(projectId);
      const definitionType = "structured-scoring-rule";
      const artifactRef = artifactFor("c19-seam");
      const submitted = await fixture!.adapter.govern(
        KnowledgeGovernanceCommandV1Schema.parse({
          kind: "submit-revision",
          commandId: nextId("c19-submit"),
          idempotencyKey: nextId("c19-submit-key"),
          projectId,
          actorId: authorization.actorId,
          issuedAt: GOVERNANCE_TEST_TIMESTAMP,
          authorization,
          payload: {
            definitionType,
            candidateArtifactRef: artifactRef,
            evidenceReferences: [
              {
                locator: { sourceSegmentId: "segment-c19-seam" },
                sourceVersion: { entityId: "source-c19-seam", versionId: "1" },
              },
            ],
          },
        }),
      );
      expect(submitted).toMatchObject({ kind: "succeeded", result: { kind: "revision" } });
      if (submitted.kind !== "succeeded" || submitted.result.kind !== "revision") return;
      expect(stub!.prepareRevision).toHaveBeenCalledTimes(1);
      expect(stub!.prepareRevision.mock.calls[0]![0]).toMatchObject({
        projectId,
        definitionType,
        candidateArtifactRef: artifactRef,
      });
      expect(stub!.appendPreparedRevision).toHaveBeenCalledTimes(1);
      const appendInput = stub!.appendPreparedRevision.mock.calls[0]![1];
      expect(appendInput.revisionRef).toMatchObject(submitted.result.knowledgeRevisionRef);
      expect(appendInput.definitionType).toBe(definitionType);
      expect(appendInput.prepared.contentDigest).toBe("b".repeat(64));

      const revisionRow = await fixture!.postgres.adminPool.query<{ definition_type: string }>(
        `SELECT definition_type FROM business.knowledge_revisions WHERE revision_id = $1`,
        [submitted.result.knowledgeRevisionRef.reference.entityId],
      );
      expect(revisionRow.rows[0]?.definition_type).toBe(definitionType);

      const requested = await fixture!.adapter.govern(
        requestReviewFor(projectId, authorization, submitted.result.knowledgeRevisionRef),
      );
      expect(requested).toMatchObject({ kind: "succeeded", result: { kind: "review-task" } });
      expect(stub!.assertRevisionMetadata).toHaveBeenCalledTimes(1);
      expect(stub!.assertRevisionMetadata.mock.calls[0]![0]).toMatchObject({
        projectId,
        revisionRef: submitted.result.knowledgeRevisionRef,
      });
      if (requested.kind !== "succeeded" || requested.result.kind !== "review-task") return;

      const decision = await fixture!.reviewAudit.decideReview(
        decideApproval(projectId, reviewAuthorization, requested.result.reviewTaskRef),
      );
      expect(decision.kind).toBe("succeeded");
      if (decision.kind !== "succeeded") return;
      stub!.appendRelease.mockImplementationOnce(async (context, input) => {
        const releaseInTransaction = await getPostgresTransaction(context)
          .selectFrom("business.knowledge_releases")
          .select(({ fn }) => fn.countAll<string>().as("count"))
          .where("project_id", "=", projectId)
          .where("revision_id", "=", submitted.result.knowledgeRevisionRef.reference.entityId)
          .executeTakeFirstOrThrow();
        expect(releaseInTransaction.count).toBe("0");
        const [audit, receipt, outbox] = await Promise.all([
          fixture!.postgres.adminPool.query<{ count: string }>(
            `SELECT count(*)::text AS count FROM audit.entries
              WHERE project_id = $1 AND action = 'knowledge.publish-approved-release'`,
            [projectId],
          ),
          fixture!.postgres.adminPool.query<{ count: string }>(
            `SELECT count(*)::text AS count FROM business.command_receipts WHERE command_id = $1`,
            [input.command.commandId],
          ),
          fixture!.postgres.adminPool.query<{ count: string }>(
            `SELECT count(*)::text AS count FROM outbox.events WHERE producer_command_id = $1`,
            [input.command.commandId],
          ),
        ]);
        expect([audit, receipt, outbox].map((result) => result.rows[0]?.count)).toEqual([
          "0",
          "0",
          "0",
        ]);
        return [];
      });
      const published = await fixture!.adapter.govern(
        publishFor(
          projectId,
          authorization,
          submitted.result.knowledgeRevisionRef,
          decision.result.reviewDecisionRef,
        ),
      );
      expect(published).toMatchObject({ kind: "succeeded", result: { kind: "release" } });
      expect(stub!.appendRelease).toHaveBeenCalledTimes(1);
      expect(stub!.appendRelease.mock.calls[0]![1]).toMatchObject({
        definitionType,
        revisionRef: submitted.result.knowledgeRevisionRef,
      });
      const committed = await Promise.all([
        fixture!.postgres.adminPool.query<{ count: string }>(
          `SELECT count(*)::text AS count FROM business.knowledge_releases
            WHERE project_id = $1 AND revision_id = $2`,
          [projectId, submitted.result.knowledgeRevisionRef.reference.entityId],
        ),
        fixture!.postgres.adminPool.query<{ count: string }>(
          `SELECT count(*)::text AS count FROM audit.entries
            WHERE project_id = $1 AND action = 'knowledge.publish-approved-release'`,
          [projectId],
        ),
        fixture!.postgres.adminPool.query<{ count: string }>(
          `SELECT count(*)::text AS count FROM business.command_receipts WHERE command_id = $1`,
          [stub!.appendRelease.mock.calls[0]![1].command.commandId],
        ),
        fixture!.postgres.adminPool.query<{ count: string }>(
          `SELECT count(*)::text AS count FROM outbox.events WHERE producer_command_id = $1`,
          [stub!.appendRelease.mock.calls[0]![1].command.commandId],
        ),
      ]);
      expect(committed.map((result) => result.rows[0]?.count)).toEqual(["1", "1", "1", "0"]);
    });

    it("maps a non BUSINESS_BLOCKED scoring-rule failure instead of degrading it", async () => {
      const projectId = staleVersionProjectId;
      const authorization = governanceAuthorizationFor(projectId);
      const submitted = await fixture!.adapter.govern(
        KnowledgeGovernanceCommandV1Schema.parse({
          kind: "submit-revision",
          commandId: nextId("c19-stale-version"),
          idempotencyKey: nextId("c19-stale-version-key"),
          projectId,
          actorId: authorization.actorId,
          issuedAt: GOVERNANCE_TEST_TIMESTAMP,
          authorization,
          payload: {
            definitionType: "structured-scoring-rule",
            candidateArtifactRef: artifactFor("c19-stale-version"),
            evidenceReferences: [
              {
                locator: { sourceSegmentId: "segment-c19-stale-version" },
                sourceVersion: { entityId: "source-c19-stale-version", versionId: "1" },
              },
            ],
          },
        }),
      );
      expect(submitted).toMatchObject({
        kind: "failed",
        error: {
          code: "STALE_VERSION",
          targetRef: {
            kind: "knowledge-revision",
            reference: { entityId: "c19-seam-stale-version", versionId: "1" },
          },
        },
      });
      const revisions = await fixture!.postgres.adminPool.query<{ count: string }>(
        `SELECT count(*)::text AS count FROM business.knowledge_revisions WHERE project_id = $1`,
        [projectId],
      );
      expect(revisions.rows[0]?.count).toBe("0");
    });
  },
);

describe.sequential("C16 派生知识发布来源与 000059 迁移约束", () => {
  const projectId = "governance-derived-origin";
  const authorization = governanceAuthorizationFor(projectId);
  const reviewAuthorization = reviewAuthorizationFor(projectId);
  const retrievalContextRef = {
    kind: "identification-preparation-snapshot" as const,
    reference: { entityId: "preparation-identification-1", versionId: "1" },
  };
  const ruleSetContextRef = {
    kind: "assessment-preparation-snapshot" as const,
    reference: { entityId: "preparation-assessment-1", versionId: "1" },
  };

  let fixture: KnowledgeGovernancePostgresFixture | undefined;
  let humanReleaseRef: KnowledgeReleaseRefV1;
  const appendAuditEntryIds: string[] = [];

  /**
   * D-13/D-14：唯一派生发布入口。append 在发布事务内被调用，用刚写入的 release 行证明
   * 发布、审计与回执同事务；两类派生定义共用同一入口。
   */
  const derivedInput = (
    definitionType: "retrieval-evidence-base" | "applicable-rule-set",
    suffix: string,
    options: {
      readonly parentReleaseRefs?: readonly KnowledgeReleaseRefV1[];
      readonly derivationScopeKey?: string;
      readonly contextRef?: typeof retrievalContextRef | typeof ruleSetContextRef;
    } = {},
  ): DerivedKnowledgeReleaseInput => ({
    projectId,
    actorId: authorization.actorId,
    commandId: nextId("derived-" + suffix),
    idempotencyKey: nextId("derived-" + suffix + "-key"),
    issuedAt: GOVERNANCE_TEST_TIMESTAMP,
    effectiveFrom: GOVERNANCE_TEST_TIMESTAMP,
    authorization,
    definitionType,
    candidateArtifactRef: artifactFor("derived-" + suffix),
    evidenceReferences: [
      {
        locator: { sourceSegmentId: "segment-" + suffix },
        sourceVersion: { entityId: "source-" + suffix, versionId: "1" },
      },
    ],
    parentReleaseRefs: options.parentReleaseRefs ?? [humanReleaseRef],
    derivationPolicyRef: { entityId: "derivation-policy", versionId: "1" },
    contextRef:
      options.contextRef ??
      (definitionType === "applicable-rule-set" ? ruleSetContextRef : retrievalContextRef),
    ...(options.derivationScopeKey === undefined
      ? {}
      : { derivationScopeKey: options.derivationScopeKey }),
    append: async (context, input) => {
      const visible = await getPostgresTransaction(context)
        .selectFrom("business.knowledge_releases")
        .select("release_id")
        .where("release_id", "=", input.releaseRef.reference.entityId)
        .where("version_id", "=", input.releaseRef.reference.versionId)
        .executeTakeFirst();
      if (visible === undefined) {
        throw new KnowledgeLifecycleError({
          code: "BUSINESS_BLOCKED",
          reasonCode: "c16-derived-release-not-visible-in-append-transaction",
          targetRef: input.releaseRef,
        });
      }
      appendAuditEntryIds.push(input.audit.auditEntryId);
      return [];
    },
  });

  const releaseRowFor = async (releaseId: string) =>
    (
      await fixture!.postgres.adminPool.query<{
        release_id: string;
        definition_id: string;
        definition_type: string;
        publication_origin: Record<string, unknown> | null;
        derivation_scope_key: string | null;
        review_task_ref: unknown;
        review_decision_ref: unknown;
      }>(
        "SELECT release_id, definition_id, definition_type, publication_origin, derivation_scope_key, review_task_ref, review_decision_ref FROM business.knowledge_releases WHERE release_id = $1",
        [releaseId],
      )
    ).rows[0]!;

  /** 迁移约束用例：复用同工程既有发布行的合法外键字段，只重写来源列并补对应回执与审计。 */
  const insertSyntheticRelease = async (input: {
    readonly templateDefinitionType: string;
    readonly releaseId: string;
    readonly suffix: string;
    readonly definitionType?: string;
    readonly publicationOrigin?: unknown;
    readonly reviewTaskRef?: unknown;
    readonly reviewDecisionRef?: unknown;
    readonly derivationScopeKey?: string | null;
    readonly effectiveFrom?: string;
  }) => {
    const template = (
      await fixture!.postgres.adminPool.query<{
        definition_id: string;
        definition_version_id: string;
        definition_type: string;
        revision_id: string;
        revision_version_id: string;
      }>(
        "SELECT definition_id, definition_version_id, definition_type, revision_id, revision_version_id FROM business.knowledge_releases WHERE project_id = $1 AND definition_type = $2 ORDER BY persisted_at LIMIT 1",
        [projectId, input.templateDefinitionType],
      )
    ).rows[0]!;
    const effectiveFrom = input.effectiveFrom ?? GOVERNANCE_TEST_TIMESTAMP;
    const commandId = "cmd-" + input.suffix;
    const auditEntryId = "audit-" + input.suffix;
    const idempotencyKey = "key-" + input.suffix;
    const authorizationContextRef = JSON.stringify(authorization.authorizationContextRef);
    const releaseRef = JSON.stringify({
      kind: "knowledge-release",
      reference: { entityId: input.releaseId, versionId: "1" },
    });
    await fixture!.postgres.adminPool.query(
      "INSERT INTO audit.entries (audit_entry_id, project_id, action, target_ref, actor_ref, authorization_context_ref, version_ref, occurred_at, recorded_at, command_id, idempotency_key) VALUES ($1, $2, 'knowledge.publish-derived-release', $3::jsonb, $4, $5::jsonb, $3::jsonb, $6, $6, $7, $8)",
      [
        auditEntryId,
        projectId,
        releaseRef,
        authorization.actorId,
        authorizationContextRef,
        effectiveFrom,
        commandId,
        idempotencyKey,
      ],
    );
    await fixture!.postgres.adminPool.query(
      "INSERT INTO business.command_receipts (project_id, command_kind, idempotency_key, command_id, payload_sha256, result_ref, audit_entry_id, actor_ref, authorization_context_ref, completed_at, created_at) VALUES ($1, 'knowledge.publish-derived-release.v2', $2, $3, $4, $5::jsonb, $6, $7, $8::jsonb, $9, $9)",
      [
        projectId,
        idempotencyKey,
        commandId,
        "b".repeat(64),
        releaseRef,
        auditEntryId,
        authorization.actorId,
        authorizationContextRef,
        effectiveFrom,
      ],
    );
    return fixture!.postgres.adminPool.query(
      "INSERT INTO business.knowledge_releases (release_id, version_id, definition_id, definition_version_id, project_id, definition_type, revision_id, revision_version_id, revision_ref, review_task_ref, review_decision_ref, publication_origin, derivation_scope_key, effective_from, restored_from_release_ref, reason_code, command_id, actor_ref, authorization_context_ref, audit_entry_id, occurred_at, recorded_at) VALUES ($1, '1', $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb, $11::jsonb, $12, $13, NULL, NULL, $14, $15, $16::jsonb, $17, $13, $13)",
      [
        input.releaseId,
        template.definition_id,
        template.definition_version_id,
        projectId,
        input.definitionType ?? template.definition_type,
        template.revision_id,
        template.revision_version_id,
        JSON.stringify({
          kind: "knowledge-revision",
          reference: { entityId: template.revision_id, versionId: "1" },
        }),
        input.reviewTaskRef === undefined ? null : JSON.stringify(input.reviewTaskRef),
        input.reviewDecisionRef === undefined ? null : JSON.stringify(input.reviewDecisionRef),
        input.publicationOrigin === undefined ? null : JSON.stringify(input.publicationOrigin),
        input.derivationScopeKey ?? null,
        effectiveFrom,
        commandId,
        authorization.actorId,
        authorizationContextRef,
        auditEntryId,
      ],
    );
  };

  beforeAll(async () => {
    fixture = await startKnowledgeGovernanceFixture({
      identificationKnowledgePolicy: { appendRelease: async () => [] },
    });
    const submitted = await fixture.adapter.govern(
      submitFor(projectId, authorization, "derived-parent"),
    );
    if (submitted.kind !== "succeeded" || submitted.result.kind !== "revision")
      throw new Error("derived parent submit failed");
    const requested = await fixture.adapter.govern(
      requestReviewFor(projectId, authorization, submitted.result.knowledgeRevisionRef),
    );
    if (requested.kind !== "succeeded" || requested.result.kind !== "review-task")
      throw new Error("derived parent review request failed");
    const decision = await fixture.reviewAudit.decideReview(
      decideApproval(projectId, reviewAuthorization, requested.result.reviewTaskRef),
    );
    if (decision.kind !== "succeeded") throw new Error("derived parent approval failed");
    const published = await fixture.adapter.govern(
      publishFor(
        projectId,
        authorization,
        submitted.result.knowledgeRevisionRef,
        decision.result.reviewDecisionRef,
      ),
    );
    if (published.kind !== "succeeded" || published.result.kind !== "release")
      throw new Error("derived parent publish failed");
    humanReleaseRef = published.result.knowledgeReleaseRef;
  }, 180_000);

  afterAll(async () => {
    await fixture?.close().catch(() => undefined);
  }, 60_000);

  it("旧形态人工发布保持可读，并可作父发布生成 V2 派生来源", async () => {
    const columns = await fixture!.postgres.adminPool.query<{ column_name: string }>(
      "SELECT column_name FROM information_schema.columns WHERE table_schema = 'business' AND table_name = 'knowledge_releases' AND column_name IN ('publication_origin', 'derivation_scope_key') ORDER BY column_name",
    );
    expect(columns.rows.map((row) => row.column_name)).toEqual([
      "derivation_scope_key",
      "publication_origin",
    ]);

    const humanRow = await releaseRowFor(humanReleaseRef.reference.entityId);
    expect(humanRow.publication_origin).toBeNull();
    expect(humanRow.derivation_scope_key).toBeNull();
    expect(humanRow.review_task_ref).not.toBeNull();
    expect(humanRow.review_decision_ref).not.toBeNull();

    const derived = await fixture!.adapter.publishDerivedRelease(
      derivedInput("retrieval-evidence-base", "retrieval"),
    );
    const auditEntryId = appendAuditEntryIds.at(-1);
    expect(auditEntryId).toBeDefined();
    const audit = await fixture!.postgres.adminPool.query<{ action: string }>(
      "SELECT action FROM audit.entries WHERE audit_entry_id = $1",
      [auditEntryId],
    );
    expect(audit.rows[0]?.action).toBe("knowledge.publish-derived-release");

    const row = await releaseRowFor(derived.releaseRef.reference.entityId);
    expect(row.definition_type).toBe("retrieval-evidence-base");
    expect(row.review_task_ref).toBeNull();
    expect(row.review_decision_ref).toBeNull();
    expect(row.derivation_scope_key).toBeNull();
    expect(row.publication_origin).toMatchObject({
      kind: "derived-approved",
      parentReleaseRefs: [humanReleaseRef],
      derivationPolicyRef: { entityId: "derivation-policy", versionId: "1" },
      contextRef: retrievalContextRef,
    });

    // 复放同 identity：生产 reader 必须能重新解析已存在的派生行，且不重复落库、不重复 append。
    const appended = appendAuditEntryIds.length;
    const replay = await fixture!.adapter.publishDerivedRelease(
      derivedInput("retrieval-evidence-base", "retrieval"),
    );
    expect(replay.releaseRef).toEqual(derived.releaseRef);
    expect(appendAuditEntryIds.length).toBe(appended);
    const count = await fixture!.postgres.adminPool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM business.knowledge_releases WHERE release_id = $1",
      [derived.releaseRef.reference.entityId],
    );
    expect(count.rows[0]?.count).toBe("1");
  });

  it("两类派生定义按准备上下文读取，且不同 derivation_scope_key 同 effectiveFrom 并存", async () => {
    const ruleSet = await fixture!.adapter.publishDerivedRelease(
      derivedInput("applicable-rule-set", "ruleset-a", { derivationScopeKey: "scope-a" }),
    );
    const row = await releaseRowFor(ruleSet.releaseRef.reference.entityId);
    expect(row.definition_type).toBe("applicable-rule-set");
    expect(row.derivation_scope_key).toBe("scope-a");
    expect(row.review_task_ref).toBeNull();
    expect(row.publication_origin).toMatchObject({
      kind: "derived-approved",
      contextRef: ruleSetContextRef,
    });

    const replay = await fixture!.adapter.publishDerivedRelease(
      derivedInput("applicable-rule-set", "ruleset-a", { derivationScopeKey: "scope-a" }),
    );
    expect(replay.releaseRef).toEqual(ruleSet.releaseRef);

    const otherScope = await fixture!.adapter.publishDerivedRelease(
      derivedInput("applicable-rule-set", "ruleset-b", { derivationScopeKey: "scope-b" }),
    );
    expect(otherScope.releaseRef).not.toEqual(ruleSet.releaseRef);
    const coexist = await fixture!.postgres.adminPool.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM business.knowledge_releases WHERE definition_id = $1 AND effective_from = $2",
      [row.definition_id, GOVERNANCE_TEST_TIMESTAMP],
    );
    expect(coexist.rows[0]?.count).toBe("2");

    // 派生定义必须匹配对应准备引用：applicable-rule-set 不接受识别准备上下文。
    await expect(
      fixture!.adapter.publishDerivedRelease(
        derivedInput("applicable-rule-set", "ruleset-mismatch", {
          derivationScopeKey: "scope-c",
          contextRef: retrievalContextRef,
        }),
      ),
    ).rejects.toThrow();
  });

  it("000059 CHECK 只接受人工来源或两类合法派生来源", async () => {
    const derivedRetrievalOrigin = {
      kind: "derived-approved",
      parentReleaseRefs: [humanReleaseRef],
      derivationPolicyRef: { entityId: "derivation-policy", versionId: "1" },
      contextRef: retrievalContextRef,
    };
    const derivedRuleSetOrigin = { ...derivedRetrievalOrigin, contextRef: ruleSetContextRef };
    const humanReviewTaskRef = {
      kind: "review-task",
      reference: { entityId: "review-task-synthetic", versionId: "1" },
    };
    const humanReviewDecisionRef = {
      kind: "review-decision",
      reference: { entityId: "review-decision-synthetic", versionId: "1" },
    };
    const later = "2030-01-02T00:00:00.000Z";

    // 派生来源必须无人工审核引用。
    await expect(
      insertSyntheticRelease({
        templateDefinitionType: "retrieval-evidence-base",
        releaseId: "synthetic-derived-with-review",
        suffix: "derived-with-review",
        definitionType: "retrieval-evidence-base",
        publicationOrigin: derivedRetrievalOrigin,
        reviewTaskRef: humanReviewTaskRef,
        reviewDecisionRef: humanReviewDecisionRef,
        effectiveFrom: later,
      }),
    ).rejects.toThrow(/knowledge_releases_json_ck/);

    // 其它定义类型不可派生。
    await expect(
      insertSyntheticRelease({
        templateDefinitionType: "process-model",
        releaseId: "synthetic-derived-process-model",
        suffix: "derived-process-model",
        definitionType: "process-model",
        publicationOrigin: derivedRetrievalOrigin,
        effectiveFrom: later,
      }),
    ).rejects.toThrow(/knowledge_releases_json_ck/);

    // 来源 JSON 只表达两类来源，行内 human-reviewed 标注非法。
    await expect(
      insertSyntheticRelease({
        templateDefinitionType: "process-model",
        releaseId: "synthetic-human-origin",
        suffix: "human-origin",
        publicationOrigin: {
          kind: "human-reviewed",
          reviewTaskRef: humanReviewTaskRef,
          reviewDecisionRef: humanReviewDecisionRef,
        },
        reviewTaskRef: humanReviewTaskRef,
        reviewDecisionRef: humanReviewDecisionRef,
        effectiveFrom: later,
      }),
    ).rejects.toThrow(/knowledge_releases_json_ck/);

    // applicable-rule-set 派生必须带非空 derivation_scope_key。
    await expect(
      insertSyntheticRelease({
        templateDefinitionType: "applicable-rule-set",
        releaseId: "synthetic-ruleset-no-scope",
        suffix: "ruleset-no-scope",
        definitionType: "applicable-rule-set",
        publicationOrigin: derivedRuleSetOrigin,
        effectiveFrom: later,
      }),
    ).rejects.toThrow(/knowledge_releases_json_ck/);

    // 同 definition + derivation_scope_key 的同一生效时间仍唯一。
    await fixture!.adapter.publishDerivedRelease(
      derivedInput("applicable-rule-set", "ruleset-constraint", {
        derivationScopeKey: "constraint-scope",
      }),
    );
    await expect(
      insertSyntheticRelease({
        templateDefinitionType: "applicable-rule-set",
        releaseId: "synthetic-ruleset-scope-conflict",
        suffix: "ruleset-scope-conflict",
        definitionType: "applicable-rule-set",
        publicationOrigin: derivedRuleSetOrigin,
        derivationScopeKey: "constraint-scope",
      }),
    ).rejects.toThrow(/knowledge_releases_derived_effective_uidx/);
  });
});
