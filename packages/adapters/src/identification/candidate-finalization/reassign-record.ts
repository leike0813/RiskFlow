import { sql, type Kysely } from "kysely";
import {
  ReassignRiskRecordCommandV1Schema,
  StandardizedRiskRecordRefV1Schema,
  type ReassignRiskRecordCommandV1,
  type ReassignRiskRecordResultV1,
} from "@riskflow/contracts/ports";
import { StandardizedRiskRecordEnvelopeSchema } from "@riskflow/contracts/records";
import { sha256CanonicalJson, type TransactionUnitV1 } from "@riskflow/core/persistence";
import { AccessServiceError } from "@riskflow/core/access";
import type { PostgresLocalIdentityAccess } from "../../auth/postgres-local-identity-access.js";
import type { PostgresDatabase } from "../../postgres/types.js";
import { getPostgresTransaction } from "../../postgres/transaction-unit.js";
import { assertCurrentUnit } from "../../engineering-data/context-source/unit-maintenance.js";
import {
  moduleError,
  preserveDomainError,
  ref,
} from "../../engineering-data/context-source/errors.js";

export function createRecordReassignment(options: {
  db: Kysely<PostgresDatabase>;
  access: Pick<PostgresLocalIdentityAccess, "workspaceVisibility" | "verify">;
  transactionUnit: TransactionUnitV1;
}) {
  return async (input: ReassignRiskRecordCommandV1): Promise<ReassignRiskRecordResultV1> => {
    const parsed = ReassignRiskRecordCommandV1Schema.safeParse(input);
    if (!parsed.success || !parsed.data.unit)
      return { kind: "failed", error: moduleError("UNSUPPORTED_CONTRACT", "reassign-record") };
    const {
      commandId,
      projectId,
      unit,
      actorId,
      issuedAt,
      idempotencyKey,
      authorization,
      payload,
    } = parsed.data;
    const branch = "risk-identification.reassign-record";
    const prior = payload.riskRecordRef.reference;
    const denied = () =>
      moduleError("AUTHORIZATION_DENIED", commandId, { requiredActions: ["manage-project"] });
    try {
      const decision = await options.access.verify({
        authorizationContextRef: authorization.authorizationContextRef,
        invocationId: commandId,
        projectId,
        branch,
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
        requestedAt: issuedAt,
      });
      if (
        decision.redacted ||
        decision.context.actorId !== actorId ||
        decision.context.projectId !== projectId
      )
        return { kind: "failed", error: denied() };
      const visible = await options.access.workspaceVisibility(decision.context, branch);
      const old = (
        await sql<{ payload: unknown }>`SELECT payload FROM business.standardized_risk_records
        WHERE project_id=${projectId} AND risk_record_id=${prior.entityId} AND version_id=${prior.versionId}
        AND payload->'placement'->>'classification'='pending' AND source_version_refs IS NOT NULL AND spatial_scope_refs IS NOT NULL
        AND ${visible(sql`source_version_refs`, sql`spatial_scope_refs || ${JSON.stringify([unit.businessSpatialScopeRef])}::jsonb`)}`.execute(
          options.db,
        )
      ).rows[0];
      if (!old) return { kind: "failed", error: denied() };
      const record = StandardizedRiskRecordEnvelopeSchema.parse(old.payload);
      const authorizationContextRef = authorization.authorizationContextRef;
      const receipt = await options.transactionUnit.execute(
        {
          commandId,
          commandKind: branch,
          projectId,
          idempotencyKey,
          actorRef: actorId,
          issuedAt,
          unit,
          authorizationContextRef,
          payload: { ...payload, unit },
        },
        async (context) => {
          const db = getPostgresTransaction(context);
          const { engineeringProcessName } = await assertCurrentUnit(
            db,
            projectId,
            unit,
            commandId,
          );
          const digest = sha256CanonicalJson({ prior, unit, commandId });
          const target = ref("standardized-risk-record", prior.entityId, digest);
          const auditEntryId = `audit-${commandId}`;
          const envelope = StandardizedRiskRecordEnvelopeSchema.parse({
            ...record,
            placement: {
              ...record.placement,
              unit,
              engineeringProcessName,
              classification: "assigned",
              reassignedFrom: prior,
            },
            version: {
              reference: target.reference,
              effectivePeriod: { validFrom: issuedAt },
              systemTime: { recordedAt: issuedAt },
            },
            audit: { actorId, action: branch, reason: payload.reason, recordedAt: issuedAt },
          });
          const inserted = await sql`INSERT INTO business.standardized_risk_records
            (project_id,risk_record_id,version_id,risk_record_ref,row_id,idempotency_key,request_digest,payload,input_snapshot_ref,identification_run_ref,
            merge_plan_ref,route_decision_ref,review_decision_ref,approval_decision_ref,group_id,group_version_id,group_ref,representative_candidate_refs,
            source_segment_ids,mechanism_entry_ids,spatial_scope_refs,source_version_refs,evidence_references,authorization_scope_digest,authorization_context_ref,
            actor_ref,command_id,created_at,audit_entry_id)
            SELECT project_id,risk_record_id,${digest},${JSON.stringify(target)}::jsonb,${prior.entityId + ":" + digest},${idempotencyKey},${digest},
            ${JSON.stringify(envelope)}::jsonb,input_snapshot_ref,identification_run_ref,merge_plan_ref,route_decision_ref,review_decision_ref,approval_decision_ref,
            group_id,group_version_id,group_ref,representative_candidate_refs,source_segment_ids,mechanism_entry_ids,${JSON.stringify([unit.businessSpatialScopeRef])}::jsonb,
            source_version_refs,evidence_references,authorization_scope_digest,${JSON.stringify(authorizationContextRef)}::jsonb,${actorId},${commandId},${issuedAt},${auditEntryId}
            FROM business.standardized_risk_records WHERE project_id=${projectId} AND risk_record_id=${prior.entityId} AND version_id=${prior.versionId}
            ON CONFLICT DO NOTHING RETURNING version_id`.execute(db);
          if (!inserted.rows.length)
            throw preserveDomainError(
              moduleError("STALE_VERSION", commandId, { targetRef: payload.riskRecordRef }),
            );
          return {
            resultRef: target,
            audit: {
              auditEntryId,
              projectId,
              action: branch,
              targetRef: target,
              actorRef: actorId,
              authorizationContextRef,
              occurredAt: issuedAt,
              recordedAt: issuedAt,
              version: target.reference,
              commandId,
              idempotencyKey,
            },
            events: [],
          };
        },
      );
      return {
        kind: "succeeded",
        result: { riskRecordRef: StandardizedRiskRecordRefV1Schema.parse(receipt.resultRef) },
      };
    } catch (error) {
      if (error instanceof AccessServiceError) return { kind: "failed", error: denied() };
      if (error instanceof Error && "contextSourceError" in error)
        return {
          kind: "failed",
          error: error.contextSourceError as ReturnType<typeof moduleError>,
        };
      return { kind: "failed", error: moduleError("TERMINAL_FAILURE", commandId) };
    }
  };
}
