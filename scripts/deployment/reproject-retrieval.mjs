#!/usr/bin/env node
import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import { IdentifierSchema, VersionReferenceSchema } from "../../packages/contracts/dist/index.js";
import { z } from "../../packages/core/dist/model/index.js";
import { DomainEventV1Schema } from "../../packages/contracts/dist/events/index.js";
import {
  SpatialScopeRefV1Schema,
  SourceVersionRefV1Schema,
} from "../../packages/contracts/dist/ports/index.js";
import { sha256CanonicalJson } from "../../packages/core/dist/persistence/index.js";
import { createPostgresRuntime } from "../../packages/adapters/dist/postgres/index.js";
import { SYSTEM_NAMESPACE } from "../../packages/adapters/dist/postgres/transaction-unit.js";
import { createDeploymentSecretFileLoaderV1 } from "../../packages/adapters/dist/deployment/index.js";
import {
  loadDeploymentFoundationInputV1,
  createDeploymentGraphsV1,
  deploymentConnectionV1,
} from "./start.mjs";

export const RetrievalReprojectionJobV1Schema = z.strictObject({
  operationId: IdentifierSchema,
  configFile: z.string().min(1),
  manifestFile: z.string().min(1),
  projectId: IdentifierSchema,
  sourceEventId: IdentifierSchema,
  policyRef: VersionReferenceSchema,
  loginName: z.string().min(1),
  passwordSecretFile: z.string().min(1),
  requestedSpatialScopeRefs: z.array(SpatialScopeRefV1Schema),
  requestedSourceVersionRefs: z.array(SourceVersionRefV1Schema),
});

export class RetrievalReprojectionError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

/** 原事件由持久层精确读取，操作者不能通过任务文件伪造发布。 */
export const readReprojectionEventV1 = async (db, job) => {
  const row = await db
    .selectFrom("outbox.events")
    .select(["event_json", "payload_sha256", "project_id"])
    .where("event_id", "=", job.sourceEventId)
    .executeTakeFirst();
  if (!row || row.project_id !== job.projectId)
    throw new RetrievalReprojectionError("REPROJECTION_EVENT_NOT_FOUND");
  const event = DomainEventV1Schema.parse(row.event_json);
  if (
    event.eventType !==
      (job.projectId === SYSTEM_NAMESPACE
        ? "materials.material-index-requested.v1"
        : "knowledge.identification-basis-published.v1") ||
    event.eventId !== job.sourceEventId ||
    event.projectId !== job.projectId ||
    sha256CanonicalJson(event) !== row.payload_sha256
  )
    throw new RetrievalReprojectionError("REPROJECTION_EVENT_MISMATCH");
  return event;
};

export const reprojectRetrievalV1 = async (rawJob) => {
  const job = RetrievalReprojectionJobV1Schema.parse(rawJob);
  const input = await loadDeploymentFoundationInputV1({
    role: "worker",
    configFile: job.configFile,
    manifestFile: job.manifestFile,
  });
  const system = job.projectId === SYSTEM_NAMESPACE;
  const expected = system
    ? input.policies.publicRetrieval?.policy.policyRef
    : input.policies.resolveProject(job.projectId).policies["hybrid-retrieval"].policyRef;
  if (
    expected?.entityId !== job.policyRef.entityId ||
    expected.versionId !== job.policyRef.versionId
  )
    throw new RetrievalReprojectionError("REPROJECTION_POLICY_MISMATCH");
  if (system && (job.requestedSpatialScopeRefs.length || job.requestedSourceVersionRefs.length))
    throw new RetrievalReprojectionError("REPROJECTION_SYSTEM_SCOPE_MISMATCH");
  const events = createPostgresRuntime(
    deploymentConnectionV1(input.config, input.secrets, "worker"),
  );
  let host;
  let session;
  let rejection;
  try {
    const event = await readReprojectionEventV1(events.db, job);
    host = await createDeploymentGraphsV1(input);
    const access = host.foundation.access;
    const password = createDeploymentSecretFileLoaderV1({ expectedUid: process.getuid() })([
      { secretId: "reprojection-login", filePath: job.passwordSecretFile },
    ])["reprojection-login"];
    session = await access.login({
      kind: "login",
      loginAttemptId: `reprojection-${randomUUID()}`,
      loginName: job.loginName,
      password,
    });
    const publicationRef =
      event.eventType === "materials.material-index-requested.v1"
        ? event.payload.publicationRef
        : undefined;
    const targetRef = publicationRef ?? event.payload.retrievalEvidenceBaseReleaseRef;
    let authorization;
    if (publicationRef) {
      const publication = await host.materials.publications.readPublication(publicationRef);
      if (publication?.status !== "published")
        throw new RetrievalReprojectionError("REPROJECTION_PUBLICATION_UNAVAILABLE");
      const decision = await access.authorizeMaterialBusinessAction({
        principal: { sessionToken: session.sessionToken },
        ownerScope: { kind: "system" },
        capability: "material-library.maintain",
        materialIds: [publication.materialId],
        invocationId: job.operationId,
      });
      authorization = decision.context;
    } else {
      const decision = await access.authorize({
        invocationId: job.operationId,
        projectId: job.projectId,
        branch: "knowledge-modeling.hybrid-evidence",
        requestedSpatialScopeRefs: job.requestedSpatialScopeRefs,
        requestedSourceVersionRefs: job.requestedSourceVersionRefs,
        invocation: { kind: "human-session", sessionToken: session.sessionToken },
      });
      if (decision.redacted)
        throw new RetrievalReprojectionError("REPROJECTION_AUTHORIZATION_DENIED");
      authorization = decision.context;
    }
    const issuedAt = new Date().toISOString();
    const execute = () =>
      host.foundation.transactionUnit.execute(
        {
          projectId: job.projectId,
          commandKind: "retrieval.reproject",
          commandId: job.operationId,
          idempotencyKey: job.operationId,
          actorRef: authorization.actorId,
          authorizationContextRef: authorization.authorizationContextRef,
          issuedAt,
          payload: {
            sourceEventId: event.eventId,
            eventDigest: sha256CanonicalJson(event),
            policyRef: job.policyRef,
          },
        },
        async (context) => {
          const outcome =
            await host.identification.compositions.retrieval.projectionHandler.reprojectGeneration({
              event,
              authorization,
              policyRef: job.policyRef,
              // C04 响应在事务回滚后仍保留；重试使用新调用身份，成功命令由 C03 重放。
              operationId: `${job.operationId}:${randomUUID()}`,
              context,
            });
          if (outcome.kind !== "projected") {
            rejection = new RetrievalReprojectionError(
              outcome.kind === "rejected"
                ? outcome.failure.detailCode
                : "REPROJECTION_EVENT_INVALID",
            );
            throw rejection;
          }
          return {
            resultRef: outcome.consumer.resultRef,
            audit: {
              auditEntryId: `retrieval-reprojection:${job.operationId}`,
              projectId: job.projectId,
              action: "retrieval.reproject",
              targetRef,
              actorRef: authorization.actorId,
              authorizationContextRef: authorization.authorizationContextRef,
              occurredAt: issuedAt,
              recordedAt: new Date().toISOString(),
              version: job.policyRef,
              reasonRef: {
                kind: "domain-event",
                eventId: event.eventId,
                eventVersion: event.eventVersion,
              },
            },
            events: [],
          };
        },
      );
    const scope = host.foundation.authorizationScope;
    const receipt = publicationRef
      ? await scope.runEvent(event, execute)
      : await scope.run(
          {
            authorization,
            causalCommandRef: {
              kind: "command",
              commandId: job.operationId,
              authorizationContextRef: authorization.authorizationContextRef,
            },
          },
          execute,
        );
    return {
      status: "REPROJECTED",
      operationId: job.operationId,
      policyRef: job.policyRef,
      sourceEventId: event.eventId,
      receipt,
    };
  } catch (error) {
    throw rejection ?? error;
  } finally {
    if (session && host)
      await host.foundation.access
        .logout({ kind: "logout", sessionToken: session.sessionToken })
        .catch(() => undefined);
    await host?.close();
    await events.close();
  }
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({
    options: { job: { type: "string" }, output: { type: "string" } },
  });
  if (!values.job || !values.output) throw new Error("--job and --output are required");
  let result;
  try {
    result = await reprojectRetrievalV1(JSON.parse(await readFile(values.job, "utf8")));
  } catch (error) {
    process.exitCode = 1;
    result = {
      status: "FAILED",
      code:
        error instanceof RetrievalReprojectionError
          ? error.code
          : (error.code ?? "REPROJECTION_FAILED"),
      ...(error.stage ? { stage: error.stage } : {}),
    };
  }
  await writeFile(values.output, JSON.stringify(result, null, 2) + "\n", {
    flag: "wx",
    mode: 0o600,
  });
  process.stdout.write(JSON.stringify(result) + "\n");
}
