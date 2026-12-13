import { randomUUID } from "node:crypto";

import { sql, type Kysely } from "kysely";

import type { VersionReference } from "@riskflow/contracts/common";
import {
  WorkflowPackageConfigurationV1Schema,
  WorkflowPackageDescriptorV1Schema,
  WorkflowReleaseV1Schema,
  type WorkflowManagementCommandV1,
  type WorkflowManagementCommandResultV1,
  type WorkflowManagementPortV1,
  type WorkflowPackageDescriptorV1,
  type WorkflowPackageIdV1,
  type WorkflowReleaseV1,
} from "@riskflow/contracts/workflows";
import type {
  JsonObject,
  TransactionContextV1,
  TransactionUnitV1,
} from "@riskflow/core/persistence";

import type { PostgresLocalIdentityAccess } from "../auth/postgres-local-identity-access.js";
import { makePersistenceError, PostgresPersistenceError } from "../postgres/pool.js";
import { getPostgresTransaction, SYSTEM_NAMESPACE } from "../postgres/transaction-unit.js";
import type { PostgresDatabase } from "../postgres/types.js";

const PAGE_SIZE = 25;
const MAX_RELEASE_REVISION = 2147483647;
const action = "workflow-package.publish";
const referenceFor = (descriptor: WorkflowPackageDescriptorV1, revision: number) => ({
  entityId: descriptor.id,
  versionId: revision === 0 ? `default-${descriptor.codeVersion}` : String(revision),
});
const defaultRelease = (descriptor: WorkflowPackageDescriptorV1): WorkflowReleaseV1 => ({
  releaseRef: referenceFor(descriptor, 0),
  workflowId: descriptor.id,
  codeVersion: descriptor.codeVersion,
  configuration: descriptor.defaultConfiguration,
  action: "default",
});
const sameRef = (left: VersionReference, right: VersionReference) =>
  left.entityId === right.entityId && left.versionId === right.versionId;
const resultKindFor = (
  kind: WorkflowManagementCommandV1["kind"],
): "published" | "deactivated" | "rolled-back" =>
  kind === "deactivate" ? "deactivated" : kind === "rollback" ? "rolled-back" : "published";

type StoredRelease = { revision: number; release: unknown };
type ReleaseBindings = Partial<Record<WorkflowPackageIdV1, VersionReference>>;

export const createPostgresWorkflowGovernance = (options: {
  db: Kysely<PostgresDatabase>;
  transactionUnit: TransactionUnitV1;
  access: Pick<PostgresLocalIdentityAccess, "authorizeWorkflowAdministration">;
  descriptors: readonly WorkflowPackageDescriptorV1[];
  previousDefaults?: Partial<
    Record<WorkflowPackageIdV1, readonly WorkflowReleaseV1["configuration"][]>
  >;
}) => {
  const { db, transactionUnit } = options;
  const descriptors = new Map(
    options.descriptors.map((value) => {
      const descriptor = WorkflowPackageDescriptorV1Schema.parse(value);
      return [descriptor.id, descriptor] as const;
    }),
  );
  if (descriptors.size !== options.descriptors.length)
    throw new TypeError("DUPLICATE_WORKFLOW_PACKAGE");
  const latest = async (database: typeof db, workflowId: WorkflowPackageIdV1) =>
    (
      await sql<StoredRelease>`SELECT revision, release FROM business.workflow_package_releases
      WHERE workflow_id = ${workflowId} ORDER BY revision DESC LIMIT 1`.execute(database)
    ).rows[0];
  const exact = async (ref: VersionReference): Promise<WorkflowReleaseV1 | undefined> => {
    const descriptor = descriptors.get(ref.entityId as WorkflowPackageIdV1);
    if (!descriptor) return undefined;
    if (sameRef(defaultRelease(descriptor).releaseRef, ref)) return defaultRelease(descriptor);
    const previous = options.previousDefaults?.[descriptor.id] ?? [];
    for (const [index, configuration] of previous.entries()) {
      const codeVersion = String(index + 1);
      if (ref.versionId === `default-${codeVersion}`)
        return defaultRelease({ ...descriptor, codeVersion, defaultConfiguration: configuration });
    }
    const revision = Number(ref.versionId);
    if (
      !Number.isInteger(revision) ||
      revision < 1 ||
      revision > MAX_RELEASE_REVISION ||
      String(revision) !== ref.versionId
    )
      return undefined;
    const row = (
      await sql<StoredRelease>`SELECT revision, release FROM business.workflow_package_releases
      WHERE workflow_id = ${descriptor.id} AND revision = ${revision}`.execute(db)
    ).rows[0];
    return row && WorkflowReleaseV1Schema.parse(row.release);
  };

  const management: WorkflowManagementPortV1 = {
    async read(query) {
      if (query.kind === "list")
        return {
          kind: "list",
          items: await Promise.all(
            [...descriptors.values()].map(async (descriptor) => {
              const row = await latest(db, descriptor.id);
              return {
                id: descriptor.id,
                title: descriptor.title,
                kind: descriptor.kind,
                effectiveRef: referenceFor(descriptor, row?.revision ?? 0),
              };
            }),
          ),
        };
      const descriptor = descriptors.get(query.workflowId);
      if (!descriptor) return undefined;
      const current = await latest(db, descriptor.id);
      const maxRevision =
        query.beforeVersion === undefined
          ? MAX_RELEASE_REVISION
          : Math.min(query.beforeVersion - 1, MAX_RELEASE_REVISION);
      const rows = (
        await sql<StoredRelease>`SELECT revision, release FROM business.workflow_package_releases
        WHERE workflow_id = ${descriptor.id} AND revision <= ${maxRevision}
        ORDER BY revision DESC LIMIT ${PAGE_SIZE + 1}`.execute(db)
      ).rows;
      const history = rows.slice(0, PAGE_SIZE);
      return {
        kind: "read",
        descriptor,
        effective: current
          ? WorkflowReleaseV1Schema.parse(current.release)
          : defaultRelease(descriptor),
        history: history.map((row) => WorkflowReleaseV1Schema.parse(row.release)),
        ...(rows.length > PAGE_SIZE
          ? { beforeVersion: history[history.length - 1]!.revision }
          : {}),
      };
    },
    async execute(command, caller) {
      const identity = await options.access.authorizeWorkflowAdministration(caller);
      if (!identity) return undefined;
      const descriptor = descriptors.get(command.workflowId);
      if (!descriptor) return { kind: "invalid", code: "package-unavailable" };
      const configuration = await configurationFor(command, descriptor);
      if (!configuration) return { kind: "invalid", code: "package-unavailable" };
      // 停用与回滚不提交新配置：只追加决定，配置沿用被停用发布或历史发布的精确值。
      if (command.kind === "publish" || command.kind === "restore-default") {
        for (const slot of Object.keys(configuration.prompts))
          if (!Object.hasOwn(descriptor.defaultConfiguration.prompts, slot))
            return { kind: "invalid", code: "unknown-prompt", field: slot };
        for (const [key, value] of Object.entries(configuration.parameters)) {
          const max = descriptor.parameterLimits[key as keyof typeof descriptor.parameterLimits];
          if (value === undefined || max === undefined || value > max)
            return { kind: "invalid", code: "parameter-out-of-range", field: key };
        }
      }
      return appendRelease(command, descriptor, configuration, identity, caller);
    },
  };

  const configurationFor = async (
    command: WorkflowManagementCommandV1,
    descriptor: WorkflowPackageDescriptorV1,
  ): Promise<WorkflowReleaseV1["configuration"] | undefined> => {
    if (command.kind === "restore-default") return descriptor.defaultConfiguration;
    if (command.kind === "publish")
      return WorkflowPackageConfigurationV1Schema.parse(command.configuration);
    const source = await exact(
      command.kind === "rollback" ? command.historicalReleaseRef : command.expectedReleaseRef,
    );
    return source?.configuration;
  };

  async function appendRelease(
    command: WorkflowManagementCommandV1,
    descriptor: WorkflowPackageDescriptorV1,
    configuration: WorkflowReleaseV1["configuration"],
    identity: NonNullable<
      Awaited<ReturnType<typeof options.access.authorizeWorkflowAdministration>>
    >,
    caller: Parameters<WorkflowManagementPortV1["execute"]>[1],
  ): Promise<WorkflowManagementCommandResultV1 | undefined> {
    let rejected: "stale-release" | "authorization" | undefined;
    try {
      const receipt = await transactionUnit.execute(
        {
          projectId: SYSTEM_NAMESPACE,
          commandKind: action,
          commandId: caller.invocationId,
          idempotencyKey: command.idempotencyKey,
          actorRef: identity.actorId,
          authorizationContextRef: identity.authorizationContextRef,
          issuedAt: caller.issuedAt,
          payload: { command, actorId: identity.actorId } as JsonObject,
        },
        async (context) => {
          const tx = getPostgresTransaction(context);
          await sql`SELECT pg_advisory_xact_lock(hashtext(${`workflow-package:${descriptor.id}`}))`.execute(
            tx,
          );
          if (!(await options.access.authorizeWorkflowAdministration(caller, context))) {
            rejected = "authorization";
            throw makePersistenceError("TRANSACTION_FAILED", "workflow-package.authorization");
          }
          const current = await latest(tx, descriptor.id);
          if (
            !sameRef(referenceFor(descriptor, current?.revision ?? 0), command.expectedReleaseRef)
          ) {
            rejected = "stale-release";
            throw makePersistenceError("TRANSACTION_FAILED", "workflow-package.stale-release");
          }
          const revision = (current?.revision ?? 0) + 1;
          const release = WorkflowReleaseV1Schema.parse({
            releaseRef: referenceFor(descriptor, revision),
            workflowId: descriptor.id,
            codeVersion: descriptor.codeVersion,
            configuration,
            action: command.kind,
            actorId: identity.actorId,
            publishedAt: caller.issuedAt,
            ...(command.kind === "deactivate" || command.kind === "rollback"
              ? { reasonCode: command.reasonCode }
              : {}),
            ...(command.kind === "rollback"
              ? { basedOnReleaseRef: command.historicalReleaseRef }
              : {}),
          });
          await sql`INSERT INTO business.workflow_package_releases (workflow_id, revision, release)
          VALUES (${descriptor.id}, ${revision}, ${JSON.stringify(release)}::jsonb)`.execute(tx);
          const resultRef = {
            kind: "workflow-package-release" as const,
            reference: release.releaseRef,
          };
          return {
            resultRef,
            events: [],
            audit: {
              auditEntryId: randomUUID(),
              projectId: SYSTEM_NAMESPACE,
              action: `workflow-package.${command.kind}`,
              targetRef: resultRef,
              actorRef: identity.actorId,
              authorizationContextRef: identity.authorizationContextRef,
              occurredAt: caller.issuedAt,
              recordedAt: caller.issuedAt,
              version: release.releaseRef,
            },
          };
        },
      );
      const release =
        receipt.resultRef.kind === "workflow-package-release"
          ? await exact(receipt.resultRef.reference)
          : undefined;
      if (!release) throw makePersistenceError("TRANSACTION_FAILED", "workflow-package.readback");
      return { kind: resultKindFor(command.kind), release };
    } catch (error) {
      if (rejected === "authorization") return undefined;
      if (rejected === "stale-release") return { kind: "conflict", code: rejected };
      if (error instanceof PostgresPersistenceError && error.code === "IDEMPOTENCY_CONFLICT")
        return { kind: "conflict", code: "idempotency-conflict" };
      throw error;
    }
  }

  async function readBinding(projectId: string, runId: string, database = db) {
    return (
      await sql<{
        releases: ReleaseBindings;
      }>`SELECT releases FROM business.workflow_package_bindings
      WHERE project_id = ${projectId} AND run_id = ${runId}`.execute(database)
    ).rows[0]?.releases;
  }

  async function freeze(
    projectId: string,
    runId: string,
    parentRunId?: string,
    context?: TransactionContextV1,
  ) {
    const database = context ? getPostgresTransaction(context) : db;
    const existing = await readBinding(projectId, runId, database);
    if (existing) return existing;
    if (parentRunId) {
      const inherited = await readBinding(projectId, parentRunId, database);
      if (!inherited) return undefined;
      await sql`INSERT INTO business.workflow_package_bindings (project_id, run_id, releases)
        VALUES (${projectId}, ${runId}, ${JSON.stringify(inherited)}::jsonb) ON CONFLICT DO NOTHING`.execute(
        database,
      );
    } else {
      const rows = (
        await sql<StoredRelease & { workflow_id: string }>`SELECT DISTINCT ON (workflow_id)
          workflow_id, revision, release FROM business.workflow_package_releases
          ORDER BY workflow_id, revision DESC`.execute(database)
      ).rows;
      const current = new Map(
        rows.map((row) => [row.workflow_id, WorkflowReleaseV1Schema.parse(row.release)] as const),
      );
      // 停用只追加决定：最新决定为停用的包不进入新运行绑定，已冻结运行仍按原引用解析。
      const bindings = Object.fromEntries(
        [...descriptors.values()]
          .map((d) => current.get(d.id) ?? defaultRelease(d))
          .filter((release) => release.action !== "deactivate")
          .map((release) => [release.workflowId, release.releaseRef]),
      ) as ReleaseBindings;
      await sql`INSERT INTO business.workflow_package_bindings (project_id, run_id, releases)
        VALUES (${projectId}, ${runId}, ${JSON.stringify(bindings)}::jsonb) ON CONFLICT DO NOTHING`.execute(
        database,
      );
    }
    return await readBinding(projectId, runId, database);
  }

  async function isRegisteredGraphRun(projectId: string, runId: string) {
    const row = await db
      .selectFrom("business.command_receipts")
      .select("run_id")
      .where("project_id", "=", projectId)
      .where("run_id", "=", runId)
      .where("command_kind", "in", [
        "workflow.start-run",
        "identification-graph.start",
        "assessment-graph.start",
      ])
      .where("completed_at", "is not", null)
      .limit(1)
      .executeTakeFirst();
    if (row) return true;
    const compilation = await sql<{ exists: boolean }>`SELECT EXISTS (
      SELECT 1 FROM business.workflow_graph_results WHERE project_id = ${projectId}
        AND run_id = ${runId} AND entry_mode = 'project-rule-compilation' AND result_kind = 'entry-snapshot'
    )`.execute(db);
    return compilation.rows[0]!.exists;
  }

  return { management, exact, readBinding, freeze, isRegisteredGraphRun };
};
