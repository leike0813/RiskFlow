import { vi } from "vitest";

import {
  PostgresKnowledgeGovernanceAdapter,
  type PostgresKnowledgeGovernanceAdapterOptionsV1,
} from "../../src/knowledge-governance/index.js";
import {
  PostgresReviewAuditAdapter,
  type PostgresReviewAuditAdapterOptions,
} from "../../src/review-audit/index.js";
import {
  startReviewAuditFixture,
  type ReviewAuditPostgresFixture,
} from "../review-audit/fixture.js";
import {
  requiredActionsForBranchV1,
  type AuthorizationContextV2,
  type ModuleBranchV1,
} from "@riskflow/contracts/ports";
import {
  AccessErrorV1Schema,
  AccessServiceError,
  type LocalIdentityAccessV1,
} from "@riskflow/core/access";
import type { AssessmentConfigurationGovernancePolicyV1 } from "@riskflow/core/assessment-config";
import type { ScoringRulesGovernancePolicyV1 } from "@riskflow/core/scoring-rules";
import type { IdentificationKnowledgeGovernancePolicyV1 } from "@riskflow/core/identification-knowledge";

export const GOVERNANCE_TEST_TIMESTAMP = "2030-01-01T00:00:00.000Z";

const contextFor = (
  projectId: string,
  actorId: string,
  grantedActions: AuthorizationContextV2["grantedActions"],
  invocation: AuthorizationContextV2["invocation"] = { kind: "human" },
): AuthorizationContextV2 => ({
  schemaVersion: "2",
  authorizationContextRef: {
    kind: "authorization-context",
    reference: { entityId: `authorization-${projectId}-${actorId}`, versionId: "1" },
  },
  actorId,
  projectId,
  grantedActions,
  spatialScopeRefs: [],
  sourceAccessGrantRefs: [],
  authorizationPolicyRef: { entityId: "access-policy", versionId: "v1" },
  decidedAt: GOVERNANCE_TEST_TIMESTAMP,
  invocation,
});

export const governanceAuthorizationFor = (projectId: string, actorId = "manager-1") =>
  contextFor(projectId, actorId, [
    "submit-rule-and-knowledge-revision",
    "publish-deactivate-and-rollback",
    ...requiredActionsForBranchV1("knowledge-modeling.identification-basis"),
    ...requiredActionsForBranchV1("knowledge-modeling.assessment-basis"),
    "assemble-applicable-rule-set",
  ]);

export const reviewAuthorizationFor = (projectId: string, actorId = "manager-1") =>
  contextFor(projectId, actorId, [
    "submit-rule-and-knowledge-revision",
    "read-audit-and-trace",
    "accept-identification-results",
    "accept-or-revise-scoring",
    "adopt-and-close-response",
    "approve-calibration",
  ]);

export interface KnowledgeGovernancePostgresFixture {
  readonly postgres: ReviewAuditPostgresFixture["postgres"];
  readonly runtime: ReviewAuditPostgresFixture["runtime"];
  readonly transactionUnit: ReviewAuditPostgresFixture["transactionUnit"];
  readonly access: LocalIdentityAccessV1;
  readonly reviewAudit: PostgresReviewAuditAdapter;
  readonly adapter: PostgresKnowledgeGovernanceAdapter;
  setVerifiedContext(context: AuthorizationContextV2): void;
  close(): Promise<void>;
}

export const startKnowledgeGovernanceFixture = async (options?: {
  readonly assessmentConfigurationPolicy?: AssessmentConfigurationGovernancePolicyV1;
  readonly scoringRulesPolicy?: ScoringRulesGovernancePolicyV1;
  readonly identificationKnowledgePolicy?: IdentificationKnowledgeGovernancePolicyV1;
}): Promise<KnowledgeGovernancePostgresFixture> => {
  const base = await startReviewAuditFixture();
  const verifiedContexts = new Map<string, AuthorizationContextV2>();
  /** 一份上下文引用只绑定一个 invocation：与 C06 的精确复验语义一致。 */
  const boundInvocations = new Map<string, string>();
  const contextKey = (context: AuthorizationContextV2["authorizationContextRef"]) =>
    `${context.reference.entityId}:${context.reference.versionId}`;
  const verify = vi.fn(
    async (request: {
      authorizationContextRef: AuthorizationContextV2["authorizationContextRef"];
      projectId: string;
      invocationId?: string;
      branch?: ModuleBranchV1;
    }) => {
      const key = contextKey(request.authorizationContextRef);
      const bound = boundInvocations.get(key);
      if (bound !== undefined && bound !== request.invocationId) {
        throw new AccessServiceError(
          AccessErrorV1Schema.parse({
            code: "AUTHORIZATION_DENIED",
            retryable: false,
            stage: "access.verify",
            occurredAt: GOVERNANCE_TEST_TIMESTAMP,
            diagnosticRef: {
              kind: "diagnostic-artifact",
              reference: { entityId: "c16-invocation-binding", versionId: "1" },
            },
            contextRefs: [],
            requiredActions:
              request.branch === undefined
                ? ["submit-rule-and-knowledge-revision"]
                : [...requiredActionsForBranchV1(request.branch)],
            authorizationPolicyRef: { entityId: "access-policy", versionId: "v1" },
          }),
        );
      }
      const configured = verifiedContexts.get(key);
      const context =
        configured ??
        Object.freeze({
          ...governanceAuthorizationFor(request.projectId),
          authorizationContextRef: request.authorizationContextRef,
        });
      return { context, contextRef: request.authorizationContextRef, redacted: false };
    },
  );
  const access = { verify } as unknown as LocalIdentityAccessV1;
  const reviewAuditOptions: PostgresReviewAuditAdapterOptions = {
    db: base.runtime.db,
    transactionUnit: base.transactionUnit,
    access,
    now: () => new Date("2030-01-01T00:00:01.000Z"),
  };
  const reviewAudit = new PostgresReviewAuditAdapter(reviewAuditOptions);
  const adapterOptions: PostgresKnowledgeGovernanceAdapterOptionsV1 = {
    db: base.runtime.db,
    transactionUnit: base.transactionUnit,
    access,
    now: () => new Date("2030-01-01T00:00:01.000Z"),
    ...(options?.assessmentConfigurationPolicy === undefined
      ? {}
      : { assessmentConfigurationPolicy: options.assessmentConfigurationPolicy }),
    ...(options?.scoringRulesPolicy === undefined
      ? {}
      : { scoringRulesPolicy: options.scoringRulesPolicy }),
    ...(options?.identificationKnowledgePolicy === undefined
      ? {}
      : { identificationKnowledgePolicy: options.identificationKnowledgePolicy }),
  };
  const adapter = new PostgresKnowledgeGovernanceAdapter(adapterOptions);
  return {
    postgres: base.postgres,
    runtime: base.runtime,
    transactionUnit: base.transactionUnit,
    access,
    reviewAudit,
    adapter,
    setVerifiedContext(context) {
      verifiedContexts.set(contextKey(context.authorizationContextRef), context);
    },
    async close() {
      await base.close();
    },
  };
};
