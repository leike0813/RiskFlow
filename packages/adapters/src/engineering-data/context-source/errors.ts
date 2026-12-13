import { ACCESS_POLICY_REF_V1 } from "@riskflow/core/access";
import type { ModuleErrorV1 as ContextSourceError } from "@riskflow/contracts/ports";
import { makePersistenceError, type PostgresPersistenceError } from "../../postgres/pool.js";

export const ref = <T extends string>(kind: T, entityId: string, versionId: string) => ({
  kind,
  reference: { entityId, versionId },
});

export const moduleError = (
  code: ContextSourceError["code"],
  causalRunId: string,
  extras: Partial<Extract<ContextSourceError, { code: typeof code }>> = {},
): ContextSourceError => {
  const common = {
    stageCode: "engineering-data.context-source",
    occurredAt: new Date().toISOString(),
    causalRunId,
  };
  if (code === "AUTHORIZATION_DENIED") {
    return {
      ...common,
      code,
      category: "authorization",
      retryable: false,
      requiredActions: ["register-source-and-monitoring"],
      authorizationPolicyRef: ACCESS_POLICY_REF_V1,
      ...extras,
    } as ContextSourceError;
  }
  if (code === "ENTITY_NOT_FOUND" || code === "STALE_VERSION") {
    return {
      ...common,
      code,
      category: code === "ENTITY_NOT_FOUND" ? "not-found" : "concurrency",
      retryable: false,
      targetRef: ref("project-revision", "unknown", "unknown"),
      ...extras,
    } as ContextSourceError;
  }
  if (code === "IDEMPOTENCY_CONFLICT") {
    return {
      ...common,
      code,
      category: "idempotency",
      retryable: false,
      idempotencyKey: "unknown",
      priorCommandId: "unknown",
      ...extras,
    } as ContextSourceError;
  }
  if (code === "BUSINESS_BLOCKED") {
    return {
      ...common,
      code,
      category: "business-blocked",
      retryable: false,
      blockerKind: "project-revision",
      blockerRef: ref("project-revision", "unknown", "unknown"),
      ...extras,
    } as ContextSourceError;
  }
  if (code === "UNSUPPORTED_CONTRACT") {
    return {
      ...common,
      code,
      category: "technical",
      retryable: false,
      schemaVersion: "1",
      ...extras,
    } as ContextSourceError;
  }
  if (code === "TRANSIENT_FAILURE") {
    return {
      ...common,
      code,
      category: "technical",
      retryable: true,
      attempt: 1,
      retryPolicyRef: { entityId: "engineering-data-retry-policy", versionId: "1" },
      diagnosticRef: {
        kind: "diagnostic-artifact",
        reference: { entityId: "engineering-data-failure", versionId: "1" },
      },
      ...extras,
    } as ContextSourceError;
  }
  return {
    ...common,
    code,
    category: "technical",
    retryable: false,
    diagnosticRef: {
      kind: "diagnostic-artifact",
      reference: { entityId: "engineering-data-failure", versionId: "1" },
    },
    ...extras,
  } as ContextSourceError;
};

export const preserveDomainError = (error: ContextSourceError): PostgresPersistenceError => {
  const wrapped = makePersistenceError("TRANSACTION_FAILED", "context-source.domain");
  Object.defineProperty(wrapped, "contextSourceError", { value: error });
  return wrapped;
};
