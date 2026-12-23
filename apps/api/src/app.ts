import { createHash, randomUUID } from "node:crypto";
import { Readable } from "node:stream";

import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import { z } from "zod";
import {
  WorkflowManagementCommandResultV1Schema,
  WorkflowManagementCommandV1Schema,
  WorkflowManagementQueryResultV1Schema,
  WorkflowManagementQueryV1Schema,
} from "@riskflow/contracts/workflows";
import {
  MaterialCatalogQueryV1Schema,
  MaterialCatalogPageV1Schema,
  MaterialCommandV1Schema,
  ProjectMaterialAdoptionCommandV1Schema,
  ProjectMaterialMaintenanceCommandV1Schema,
  ProjectMaterialAdoptionQueryV1Schema,
  ProjectMaterialAdoptionResultV1Schema,
} from "@riskflow/contracts/materials";
import { AtomicCommitReceiptV1Schema } from "@riskflow/core/persistence";
import { normalizeEvidenceReferences } from "@riskflow/core/artifacts";
import {
  RuleFactReviewQueryV1Schema,
  RuleFactReviewResultV1Schema,
  RuleFactRevisionCommandV1Schema,
  RuleFactRevisionResultV1Schema,
  RuleCompilationCommandV1Schema,
  RuleCompilationCommandResultV1Schema,
  RuleCompilationQueryV1Schema,
  RuleCompilationResultV1Schema,
} from "@riskflow/contracts/project-rules";

import {
  ProjectAccessPresentationRequestV1Schema,
  SourceVersionRefSetV1Schema,
  branchActions,
  grantsBranchActions,
  type LocalIdentityAccessV1,
  type SystemAdministrationPortV1,
} from "@riskflow/core/access";
import {
  AccessCommandResultV1Schema,
  SourceFileUploadRequestV1Schema,
  SourceFileUploadResultV1Schema,
  SourceProcessingQueryV1Schema,
  SourceProcessingReadResultV1Schema,
  SourceProcessingCommandV1Schema,
  SourceProcessingCommandResultV1Schema,
  SOURCE_FILE_HTTP_MAX_BYTES_V1,
  SOURCE_FILE_MAX_BYTES_V1,
  EngineeringWorkspaceCommandRequestV1Schema,
  EngineeringWorkspaceReadRequestV1Schema,
  ProjectWorkspaceAccessCommandRequestV1Schema,
  ProjectWorkspaceAccessReadPayloadV1Schema,
  SourceImportCommandV1Schema,
  MaterialImportCommandV1Schema,
  MaterialImportQueryV1Schema,
  MaterialImportResultV1Schema,
  SourceImportQueryV1Schema,
  SourceImportResultV1Schema,
  SourceIngestionCommandV1Schema,
  SourceIngestionQueryV1Schema,
  SourceIngestionResultV1Schema,
  SourceDocumentQueryV1Schema,
  SourceDocumentResultV1Schema,
  MaterialDocumentQueryV1Schema,
  MaterialDocumentResultV1Schema,
  MonitoringWorkspaceQueryV1Schema,
  MonitoringWorkspaceCommandV1Schema,
  MonitoringWorkspaceResultV1Schema,
  MonitoringDeliveryCommandV1Schema,
  MonitoringDeliveryReceiptV1Schema,
  NormalizedMonitoringDeliveryV1Schema,
} from "@riskflow/contracts/engineering-workspace";
import {
  SystemKnowledgeGovernanceCommandV1Schema,
  SystemKnowledgeGovernanceCommandResultV1Schema,
  ProjectionQueryV1Schema,
  ProjectAccessPresentationV2Schema,
  MemberProjectPageV1Schema,
  SourceOriginalQueryV1Schema,
  RunSubscriptionRequestV1Schema,
  WorkflowRunRefV1Schema,
  type AuthorizationContextV2,
  type ModuleBranchV1,
  type SourceAccessGrantRefV1,
} from "@riskflow/contracts/ports";
import type { ActionV1 } from "@riskflow/contracts/vocabulary";
import { IdentifierSchema, type SpatialScopeRefV1 } from "@riskflow/contracts/common";

import {
  HTTP_COOKIE_NAME_V1,
  HTTP_JSON_MEDIA_TYPE_V1,
  HTTP_SSE_MEDIA_TYPE_V1,
  HTTP_WORKFLOW_RUN_ID_MAX_LENGTH_V1,
  HttpTransportError,
  ExternalEventImportSchema,
  KnowledgeDraftPayloadSchema,
  SessionChangePasswordRequestV1Schema,
  SessionLoginRequestV1Schema,
  SessionLogoutRequestV1Schema,
  SseQueryRequestV1Schema,
  activeHttpRouteCatalog,
  asIso,
  assembleCommandRequest,
  assembleQueryRequest,
  authenticationRequired,
  buildAuthorizationDecision,
  buildAuthorizationRequest,
  buildChangePasswordCommand,
  decodeWorkflowRunIdV1,
  buildLoginCommand,
  buildLogoutCommand,
  buildOpenApiDocument,
  buildReadSessionCommand,
  httpCatalogForOpenApi,
  invalidRequest,
  isSafeHeaderValue,
  isSupportedJsonMediaType,
  mapHttpError,
  mapModuleResult,
  mapSessionMetadata,
  mapSessionResult,
  notFound,
  requestTooLarge,
  unsupportedMediaType,
  type ApiPortsV1,
  type HttpSystemRouteEntryV1,
  SystemAdministrationQueryRequestV1Schema,
  SystemAdministrationCommandRequestV1Schema,
  toSystemAdministrationQuery,
  toSystemAdministrationCommand,
  activeHttpSystemRouteCatalog,
  type HttpAccessLogEntryV1,
  type HttpAccessLogResultCategoryV1,
  type HttpAccessLogV1,
  type HttpCommandRequestV1,
  type HttpErrorCodeV1,
  type HttpFailureV1,
  type HttpQueryRequestV1,
  type HttpRouteEntryV1,
} from "./http.js";
import { SsePolicyV1Schema, normalizeSsePolicy, serveSse, type SsePolicyV1 } from "./sse.js";
import { SystemOperationsQueryRequestV1Schema } from "./operations.js";
import { serveAssistant } from "./assistant.js";

/** 边缘复查：调用者必须持有路由条目声明的全部动作，缺一即拒绝。 */
const holdsAllActions = (
  grantedActions: readonly ActionV1[],
  requiredActions: readonly ActionV1[],
): boolean => requiredActions.every((action) => grantedActions.includes(action));

/** 复查上下文只授予该分支声明的动作：缺一或更宽都按未授权收口。 */
const grantsExactlyBranchActions = (
  grantedActions: readonly ActionV1[],
  branch: ModuleBranchV1,
): boolean =>
  grantsBranchActions(grantedActions, branch) &&
  grantedActions.length === branchActions(branch).length;

const MAX_HTTP_BODY_BYTES = 1_048_576;
const REQUEST_ID_HEADER = "x-request-id";

export interface BuildApiOptionsV1 {
  readonly access: LocalIdentityAccessV1 & {
    readCurrentSpatialScopeRef?(
      projectId: string,
      scopeId: string,
    ): Promise<SpatialScopeRefV1 | undefined>;
  };
  readonly ports?: ApiPortsV1;
  readonly publicOrigin: string;
  readonly now?: () => Date;
  readonly idGenerator?: () => string;
  readonly ssePolicy?: Partial<SsePolicyV1>;
  readonly accessLog?: HttpAccessLogV1;
  /** 宿主可选注入的请求作用域：整条 handler 在其中运行，并发请求相互隔离；未注入时行为不变。 */
  readonly runRequest?: <T>(operation: () => T) => T;
  readonly sourceOriginalTimeoutMs?: number;
}

const singleHeader = (request: FastifyRequest, name: string): string | undefined => {
  const value = request.headers[name];
  return Array.isArray(value) || typeof value !== "string" ? undefined : value;
};

const headerPresent = (request: FastifyRequest, name: string): boolean =>
  request.headers[name] !== undefined;

const queryIsEmpty = (request: FastifyRequest): boolean => {
  const query = request.query;
  return typeof query === "object" && query !== null && Object.keys(query).length === 0;
};

const parsePublicOrigin = (value: string): string => {
  let origin: URL;
  try {
    origin = new URL(value);
  } catch {
    throw new Error("publicOrigin must be an origin");
  }
  if (
    !/^https?:$/.test(origin.protocol) ||
    origin.pathname !== "/" ||
    origin.search ||
    origin.hash ||
    origin.username ||
    origin.password
  ) {
    throw new Error("publicOrigin must be an origin");
  }
  return origin.origin;
};

const requestIdFor = (request: FastifyRequest, generate: () => string): string => {
  const incoming = singleHeader(request, REQUEST_ID_HEADER);
  const normalizedIncoming = incoming?.trim();
  if (
    incoming !== undefined &&
    isSafeHeaderValue(incoming) &&
    normalizedIncoming !== undefined &&
    normalizedIncoming.length > 0 &&
    normalizedIncoming.length <= 128
  ) {
    return normalizedIncoming;
  }
  const generated = generate();
  const normalizedGenerated = generated.trim();
  return isSafeHeaderValue(generated) &&
    normalizedGenerated.length > 0 &&
    normalizedGenerated.length <= 128
    ? normalizedGenerated
    : randomUUID();
};

type AccessLogReplyState = Readonly<{
  resultCategory: HttpAccessLogResultCategoryV1;
  errorCode: HttpErrorCodeV1;
}>;

const accessLogReplyStates = new WeakMap<object, AccessLogReplyState>();

const markAccessLogFailure = (reply: FastifyReply, errorCode: HttpErrorCodeV1): void => {
  accessLogReplyStates.set(reply, { resultCategory: "failed", errorCode });
};

const responseFailure = (reply: FastifyReply, value: HttpFailureV1): FastifyReply => {
  markAccessLogFailure(reply, value.error.code);
  return reply.code(value.status).type(HTTP_JSON_MEDIA_TYPE_V1).send(value.error);
};

const requestNow = (clock: () => Date): Date => {
  const value = clock();
  return Number.isNaN(value.getTime()) ? new Date(0) : value;
};

type CookieToken = string | null | undefined;

const cookieToken = (request: FastifyRequest): CookieToken => {
  const header = request.headers.cookie;
  if (header === undefined) return undefined;
  if (Array.isArray(header) || !isSafeHeaderValue(header)) return null;
  let value: string | undefined;
  let count = 0;
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator <= 0) continue;
    if (part.slice(0, separator).trim() !== HTTP_COOKIE_NAME_V1) continue;
    count += 1;
    value = part.slice(separator + 1).trim();
  }
  if (count > 1 || value === undefined || value.length === 0 || !isSafeHeaderValue(value))
    return null;
  try {
    const decoded = decodeURIComponent(value);
    return decoded.length > 0 && isSafeHeaderValue(decoded) ? decoded : null;
  } catch {
    return null;
  }
};

const sessionFailure = (
  reply: FastifyReply,
  token: CookieToken,
  requestId: string,
  now: Date,
): FastifyReply | undefined => {
  if (token === null) return responseFailure(reply, invalidRequest(requestId, now));
  if (token === undefined) return responseFailure(reply, authenticationRequired(requestId, now));
  return undefined;
};

const originalContentDisposition = (fileName: string, disposition: "inline" | "attachment") =>
  `${disposition}; filename="document"; filename*=UTF-8''${encodeURIComponent(fileName).replace(/[!'()*]/gu, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)}`;

const setSessionCookie = (reply: FastifyReply, token: string, clear = false): void => {
  const value = clear ? "" : encodeURIComponent(token);
  const maxAge = clear ? "; Max-Age=0" : "";
  reply.header(
    "set-cookie",
    `${HTTP_COOKIE_NAME_V1}=${value}; Path=/; Secure; HttpOnly; SameSite=Strict${maxAge}`,
  );
};

const sameOrigin = (request: FastifyRequest, origin: string): boolean => {
  const value = singleHeader(request, "origin");
  return (
    value !== undefined && !value.includes(",") && isSafeHeaderValue(value) && value === origin
  );
};

const pathProjectId = (request: FastifyRequest): string => {
  const params = request.params as { readonly projectId?: unknown };
  return z.string().min(1).parse(params.projectId);
};

const pathRunRef = (request: FastifyRequest): z.infer<typeof WorkflowRunRefV1Schema> => {
  const params = request.params as { readonly runId?: unknown };
  return decodeWorkflowRunIdV1(params.runId);
};

const lastEventId = (request: FastifyRequest): string | undefined => {
  const value = request.headers["last-event-id"];
  if (Array.isArray(value)) return "";
  if (value === undefined) return undefined;
  if (typeof value !== "string" || value.includes(",") || !isSafeHeaderValue(value)) return "";
  const parsed = IdentifierSchema.safeParse(value);
  return parsed.success ? parsed.data : "";
};

const MAX_ACCESS_LOG_IDENTIFIER_LENGTH = 256;

const accessLogIdentifier = (value: unknown): string | undefined => {
  if (
    typeof value !== "string" ||
    value.length > MAX_ACCESS_LOG_IDENTIFIER_LENGTH ||
    !isSafeHeaderValue(value)
  )
    return undefined;
  const parsed = IdentifierSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
};

const requestParam = (request: FastifyRequest, name: string): string | undefined => {
  const params = request.params;
  if (typeof params !== "object" || params === null || Array.isArray(params)) return undefined;
  return accessLogIdentifier((params as Record<string, unknown>)[name]);
};

const accessLogRoute = (request: FastifyRequest): string => {
  const route = request.routeOptions?.url;
  return typeof route === "string" &&
    route.length > 0 &&
    route.length <= 256 &&
    isSafeHeaderValue(route)
    ? route
    : "unmatched";
};

const accessLogEntryFor = (
  request: FastifyRequest,
  reply: FastifyReply,
  startedAt: number,
): HttpAccessLogEntryV1 => {
  const body =
    typeof request.body === "object" && request.body !== null && !Array.isArray(request.body)
      ? (request.body as Record<string, unknown>)
      : undefined;
  const requestId =
    accessLogIdentifier(singleHeader(request, REQUEST_ID_HEADER)) ?? "unknown-request";
  const commandId = accessLogIdentifier(body?.commandId);
  const queryId = accessLogIdentifier(body?.queryId);
  const runId = requestParam(request, "runId");
  const projectId = requestParam(request, "projectId");
  const state = accessLogReplyStates.get(reply);
  const status = reply.statusCode;
  const resultCategory =
    state?.resultCategory ??
    (state?.errorCode !== undefined || status >= 400
      ? "failed"
      : status === 202
        ? "waiting"
        : "succeeded");
  return Object.freeze({
    route: accessLogRoute(request),
    requestId,
    ...(commandId === undefined ? {} : { commandId }),
    ...(queryId === undefined ? {} : { queryId }),
    ...(runId === undefined ? {} : { runId }),
    ...(projectId === undefined ? {} : { projectId }),
    resultCategory,
    status,
    durationMs: Math.max(0, Date.now() - startedAt),
    ...(state?.errorCode === undefined ? {} : { errorCode: state.errorCode }),
  });
};

const authorize = async (input: {
  readonly access: LocalIdentityAccessV1;
  readonly invocationId: string;
  readonly projectId: string;
  readonly branch: HttpRouteEntryV1["branch"];
  readonly sessionToken: string;
  readonly requestedSpatialScopeRefs: Parameters<
    typeof buildAuthorizationRequest
  >[0]["requestedSpatialScopeRefs"];
  readonly requestedSourceVersionRefs: Parameters<
    typeof buildAuthorizationRequest
  >[0]["requestedSourceVersionRefs"];
  readonly requestedAt: string;
}) => {
  const request = buildAuthorizationRequest({
    invocationId: input.invocationId,
    projectId: input.projectId,
    branch: input.branch,
    sessionToken: input.sessionToken,
    requestedSpatialScopeRefs: input.requestedSpatialScopeRefs,
    requestedSourceVersionRefs: input.requestedSourceVersionRefs,
    requestedAt: input.requestedAt,
  });
  return buildAuthorizationDecision(await input.access.authorize(request));
};

function sourceRefs(evidence: readonly { sourceVersion: unknown }[]) {
  const sources = new Map(
    evidence.map(({ sourceVersion }) => [
      JSON.stringify(sourceVersion),
      { kind: "source-version" as const, reference: sourceVersion },
    ]),
  );
  return SourceVersionRefSetV1Schema.parse([...sources.values()]);
}

function knowledgeDraft(body: HttpCommandRequestV1, projectId: string) {
  const parsed = KnowledgeDraftPayloadSchema.safeParse(body.payload);
  if (!parsed.success) return;
  z.undefined().parse(body.unit);
  const draft = parsed.data;
  const { candidatePackage } = draft;
  if ("projectId" in candidatePackage) z.literal(projectId).parse(candidatePackage.projectId);
  if ("projectRevisionRef" in candidatePackage)
    z.literal(projectId).parse(candidatePackage.projectRevisionRef.reference.entityId);

  const evidence = () => {
    if ("evidenceReferences" in draft) return draft.evidenceReferences;
    const pkg = draft.candidatePackage;
    if ("members" in pkg) return pkg.members.flatMap(({ binding }) => binding.evidenceReferences);
    const entries =
      pkg.definitionType === "process-model"
        ? [...pkg.nodes, ...pkg.dependencyEdges]
        : pkg.definitionType === "risk-mechanism"
          ? pkg.mechanisms
          : pkg.entries;
    return entries.flatMap((entry) => entry.evidence);
  };
  const evidenceReferences = normalizeEvidenceReferences(evidence());
  const sources = sourceRefs(evidenceReferences);
  if ("members" in candidatePackage) {
    z.literal(sources.length).parse(candidatePackage.sources.length);
    const keys = new Set(sources.map(({ reference }) => JSON.stringify(reference)));
    for (const { sourceVersionRef } of candidatePackage.sources)
      z.literal(true).parse(keys.has(JSON.stringify(sourceVersionRef.reference)));
  }
  return {
    candidatePackage,
    baseReleaseRef: "baseReleaseRef" in draft ? draft.baseReleaseRef : undefined,
    definitionType:
      "members" in candidatePackage ? "structured-scoring-rule" : candidatePackage.definitionType,
    evidenceReferences,
    sources,
  };
}

async function prepareBusiness(
  input: {
    entry: HttpRouteEntryV1;
    options: BuildApiOptionsV1;
    ports: ApiPortsV1;
    requestId: string;
    now: Date;
  },
  projectId: string,
  token: string,
  raw: unknown,
  assistant?: { actorId: string; scope: SpatialScopeRefV1; signal: AbortSignal },
) {
  const body = input.entry.requestSchema.parse(raw) as HttpCommandRequestV1 | HttpQueryRequestV1;
  const draft =
    input.entry.branch === "knowledge-modeling.submit-revision"
      ? knowledgeDraft(body as HttpCommandRequestV1, projectId)
      : undefined;
  if (assistant && !draft) throw new Error("NOT_READY");
  const imported =
    input.entry.branch === "engineering-data.register-external-risk-event"
      ? ExternalEventImportSchema.safeParse(body.payload).data
      : undefined;
  if (imported) z.literal(projectId).parse(imported.event.projectId);
  const evidence =
    imported &&
    normalizeEvidenceReferences(imported.event.fields.flatMap((field) => field.evidenceReferences));
  const sources = evidence
    ? sourceRefs(evidence)
    : (draft?.sources ?? body.requestedSourceVersionRefs);
  const preparing =
    input.entry.branch === "knowledge-modeling.identification-basis" &&
    typeof body.payload === "object" &&
    body.payload !== null &&
    "prepareRetrievalFor" in body.payload;
  let scopes =
    draft || preparing || imported
      ? await input.ports.knowledgeDraft?.resolveScopes(projectId, sources, assistant?.scope)
      : body.requestedSpatialScopeRefs;
  // 业务单元只定位区段实体，成员覆盖仍由 authorize 判定。
  const branch = input.entry.branch;
  if (branch === "workflow.resume-run") {
    const { workflowRunRef } = z
      .object({ workflowRunRef: WorkflowRunRefV1Schema })
      .parse(body.payload);
    const current = await input.ports.resumeAssessmentPreparation?.resolveScope(
      projectId,
      workflowRunRef.reference,
    );
    scopes = current && [current];
  }
  if (
    body.unit &&
    scopes?.length === 0 &&
    input.options.access.readCurrentSpatialScopeRef &&
    (branch === "engineering-data.assessment-preparation" ||
      branch === "risk-assessment.initial" ||
      branch === "risk-assessment.reassessment" ||
      branch === "risk-assessment.historical-backfill" ||
      branch === "warning-response.record-feedback" ||
      (branch === "warning-response.read" &&
        typeof body.payload === "object" &&
        body.payload !== null &&
        "operation" in body.payload &&
        body.payload.operation === "feedback-artifact-catalog") ||
      branch === "warning-response.submit-recommendation" ||
      branch === "warning-response.generate-recommendation" ||
      (branch === "projection.query" &&
        typeof body.payload === "object" &&
        body.payload !== null &&
        "queryType" in body.payload &&
        body.payload.queryType === "risk-overview" &&
        !("spatialScopeRef" in body.payload)) ||
      (branch === "risk-assessment.read" &&
        typeof body.payload === "object" &&
        body.payload !== null &&
        "operation" in body.payload &&
        (body.payload.operation === "entry-context" ||
          body.payload.operation === "pending-catalog")))
  ) {
    const current = await input.options.access.readCurrentSpatialScopeRef(
      projectId,
      body.unit.businessSpatialScopeRef.reference.entityId,
    );
    scopes = current && [current];
  }
  if (assistant && !scopes?.length) throw new Error("UNIT_STALE");
  if (!scopes) throw new HttpTransportError(notFound(input.requestId, input.now));
  const decision = await authorize({
    access: input.options.access,
    // C06 verify 把授权上下文与签发时的 invocationId 绑定：下游 port 以领域
    // commandId/queryId 复验，HTTP 签发必须沿用同一调用身份。
    invocationId:
      input.entry.mode === "command"
        ? (body as HttpCommandRequestV1).commandId
        : (body as HttpQueryRequestV1).queryId,
    projectId,
    branch: input.entry.branch,
    sessionToken: token as string,
    requestedSpatialScopeRefs: scopes,
    requestedSourceVersionRefs: sources,
    requestedAt: input.now.toISOString(),
  });
  if (
    decision.context.projectId !== projectId ||
    !holdsAllActions(decision.context.grantedActions, input.entry.requiredActions)
  ) {
    throw new HttpTransportError(notFound(input.requestId, input.now));
  }
  if (assistant && decision.context.actorId !== assistant.actorId) throw new Error("DENIED");
  assistant?.signal.throwIfAborted();
  if (draft || (imported && evidence)) {
    const store = input.ports.knowledgeDraft?.store;
    if (!store || decision.redacted)
      throw new HttpTransportError(notFound(input.requestId, input.now));
    const { commandId, idempotencyKey, issuedAt } = body as HttpCommandRequestV1;
    const { candidatePackage, evidenceReferences } = draft ?? {
      candidatePackage: imported!.event,
      evidenceReferences: evidence!,
    };
    const candidateArtifactRef = await store({
      commandId,
      idempotencyKey,
      issuedAt,
      authorization: decision.context,
      candidatePackage,
      evidenceReferences,
    });
    body.payload = draft
      ? {
          definitionType: draft.definitionType,
          ...(draft.baseReleaseRef && { baseReleaseRef: draft.baseReleaseRef }),
          candidateArtifactRef,
          evidenceReferences,
        }
      : {
          externalSourceRef: imported!.event.externalSourceRef,
          externalEventKey: imported!.event.externalEventKey,
          occurredAt: imported!.occurredAt,
          eventArtifactRef: candidateArtifactRef,
          evidenceReferences,
        };
  }
  const domainRequest =
    input.entry.mode === "command"
      ? assembleCommandRequest(input.entry, projectId, body, decision)
      : assembleQueryRequest(input.entry, projectId, body, decision);

  return { decision, domainRequest };
}
async function monitoringDelivery(
  input: { options: BuildApiOptionsV1; ports: ApiPortsV1; requestId: string; now: Date },
  params: { projectId: string; deliveryId?: string | undefined },
  token: string,
  command?: z.infer<typeof MonitoringDeliveryCommandV1Schema>,
  assistant?: { actorId: string; signal: AbortSignal },
) {
  const decision = await authorize({
    access: input.options.access,
    invocationId: command?.commandId ?? input.requestId,
    projectId: params.projectId,
    branch: command
      ? "engineering-data.register-monitoring-batch"
      : "engineering-data.monitoring-snapshot-query",
    sessionToken: token as string,
    requestedSpatialScopeRefs: [],
    requestedSourceVersionRefs: [],
    requestedAt: asIso(input.now),
  });
  const context = {
    commandId: command?.commandId ?? input.requestId,
    projectId: params.projectId,
    actorId: decision.context.actorId,
    issuedAt: command?.issuedAt ?? asIso(input.now),
    authorization: decision.context,
  };
  if (assistant && context.actorId !== assistant.actorId) throw new Error("DENIED");
  assistant?.signal.throwIfAborted();
  const result = command
    ? await input.ports.monitoringDeliveries!.registerDelivery({
        ...context,
        idempotencyKey: command.idempotencyKey,
        delivery: NormalizedMonitoringDeliveryV1Schema.parse({
          ...command.delivery,
          sourceRef:
            command.delivery.sourceRef.kind === "manual"
              ? { kind: "manual", recordedBy: context.actorId, recordedAt: asIso(input.now) }
              : command.delivery.sourceRef,
        }),
      })
    : await input.ports.monitoringDeliveries!.readDelivery({
        ...context,
        deliveryId: IdentifierSchema.parse(params.deliveryId),
      });

  return MonitoringDeliveryReceiptV1Schema.parse(result);
}

const runBusiness = async (input: {
  readonly entry: HttpRouteEntryV1;
  readonly request: FastifyRequest;
  readonly reply: FastifyReply;
  readonly options: BuildApiOptionsV1;
  readonly ports: ApiPortsV1;
  readonly requestId: string;
  readonly now: Date;
}): Promise<FastifyReply> => {
  const token = cookieToken(input.request);
  const sessionError = sessionFailure(input.reply, token, input.requestId, input.now);
  if (sessionError !== undefined) return sessionError;
  try {
    const { decision, domainRequest } = await prepareBusiness(
      input,
      pathProjectId(input.request),
      token as string,
      input.request.body,
    );
    const grantedProjection = await qualityProjectionWithGrants({
      entry: input.entry,
      request: input.request,
      options: input.options,
      ports: input.ports,
      requestId: input.requestId,
      now: input.now,
      decision,
      domainRequest,
    });
    const result = grantedProjection ?? (await input.entry.invoke(input.ports, domainRequest));
    const mapped = mapModuleResult({
      result,
      resultSchema: input.entry.resultSchema,
      requestId: input.requestId,
      now: input.now,
    });
    if ("status" in mapped) return responseFailure(input.reply, mapped);
    return input.reply
      .code(mapped.kind === "waiting" ? 202 : 200)
      .type(HTTP_JSON_MEDIA_TYPE_V1)
      .send(mapped.value);
  } catch (error) {
    return responseFailure(
      input.reply,
      mapHttpError({ error, requestId: input.requestId, now: input.now }),
    );
  }
};

/**
 * D-21：C36 质量查询的请求侧两阶段签发。
 *
 * D-11 原文「完整 projection port 缺席才接管」在 D-21 修正为**只按 queryType 选择**：
 * 质量查询无论是否同时存在完整 projection 都由 C36 窄口接管，否则 D-21 要求的两阶段
 * 来源授权会被静默跳过；其它 queryType 一律委派原 projection。返回 `undefined` 表示不接管。
 */
const qualityProjectionWithGrants = async (input: {
  readonly entry: HttpRouteEntryV1;
  readonly request: FastifyRequest;
  readonly options: BuildApiOptionsV1;
  readonly ports: ApiPortsV1;
  readonly requestId: string;
  readonly now: Date;
  readonly decision: { readonly context: AuthorizationContextV2 };
  readonly domainRequest: unknown;
}): Promise<unknown | undefined> => {
  if (input.entry.branch !== "projection.query") return undefined;
  const narrow = input.ports.qualityProjectionQuery;
  if (
    narrow?.candidateSourceVersionRefs === undefined ||
    narrow.queryWithSourceGrants === undefined
  ) {
    return undefined;
  }
  const parsed = ProjectionQueryV1Schema.safeParse(input.domainRequest);
  if (!parsed.success || parsed.data.payload.queryType !== "quality-evaluation") return undefined;
  const candidates = await narrow.candidateSourceVersionRefs(parsed.data);
  if (candidates.kind === "rejected") return candidates.result;
  const sessionToken = cookieToken(input.request);
  if (sessionToken === undefined || sessionToken === null) return undefined;
  const requestedSpatialScopeRefs = input.decision.context.spatialScopeRefs;
  const signVersions = async (phase: "initial" | "final") => {
    const grants = new Map<string, readonly SourceAccessGrantRefV1[]>();
    for (const candidate of candidates.versions) {
      try {
        // 两轮使用不同 invocation，最终轮不能命中先前的签发回执。
        const versionDigest = createHash("sha256").update(candidate.versionKey).digest("hex");
        const perVersion = await authorize({
          access: input.options.access,
          invocationId: `${input.requestId}:quality-source-version:${phase}:${versionDigest}`,
          projectId: parsed.data.projectId,
          branch: "projection.query",
          sessionToken,
          requestedSpatialScopeRefs,
          requestedSourceVersionRefs: [candidate.sourceVersionRef],
          requestedAt: input.now.toISOString(),
        });
        const context = perVersion.context;
        if (
          context.projectId !== parsed.data.projectId ||
          context.actorId !== input.decision.context.actorId ||
          !grantsExactlyBranchActions(context.grantedActions, "projection.query") ||
          JSON.stringify(context.spatialScopeRefs) !== JSON.stringify(requestedSpatialScopeRefs) ||
          context.sourceAccessGrantRefs.length === 0
        )
          continue;
        grants.set(candidate.versionKey, context.sourceAccessGrantRefs);
      } catch (error: unknown) {
        if (accessDeniedCode(error)) continue;
        throw error;
      }
    }
    return grants;
  };
  await signVersions("initial");
  // 当前工程/空间与来源版本均在返回前重新签发；旧上下文不得披露撤权后的定位。
  let current;
  try {
    current = (
      await authorize({
        access: input.options.access,
        invocationId: `${input.requestId}:quality-final-scope`,
        projectId: parsed.data.projectId,
        branch: "projection.query",
        sessionToken,
        requestedSpatialScopeRefs,
        requestedSourceVersionRefs: [],
        requestedAt: input.now.toISOString(),
      })
    ).context;
  } catch (error: unknown) {
    if (!accessDeniedCode(error)) throw error;
    throw new HttpTransportError(notFound(input.requestId, input.now));
  }
  if (
    current.projectId !== parsed.data.projectId ||
    current.actorId !== input.decision.context.actorId ||
    !grantsExactlyBranchActions(current.grantedActions, "projection.query") ||
    JSON.stringify(current.spatialScopeRefs) !== JSON.stringify(requestedSpatialScopeRefs)
  )
    throw new HttpTransportError(notFound(input.requestId, input.now));
  return narrow.queryWithSourceGrants(parsed.data, await signVersions("final"), candidates);
};

const accessDeniedCode = (error: unknown): boolean => {
  if (typeof error !== "object" || error === null || !("details" in error)) return false;
  const details = error.details;
  return (
    typeof details === "object" &&
    details !== null &&
    "code" in details &&
    details.code === "AUTHORIZATION_DENIED"
  );
};

/**
 * C35 系统面处理（design D-12）：会话 token 一律来自唯一 Cookie；请求体只提供身份与调用
 * 标识，管理授权上下文由服务端在所属适配器内注入。目录/写入/运维查询都要先拿到 D-10 的
 * 当前管理证明，拿不到就按拒绝收口，绝不先查目标再判身份。
 */
/** D-10 的当前管理证明；普通有效会话只能拿到 `isSystemAdministrator: false`。 */
const currentSystemAdministrator = async (input: {
  readonly administration: SystemAdministrationPortV1;
  readonly sessionToken: string;
  readonly queryId: string;
  readonly now: Date;
}): Promise<boolean> => {
  const identity = await input.administration.read({
    kind: "identity",
    schemaVersion: "1",
    queryId: input.queryId,
    requestedAt: asIso(input.now),
    sessionToken: input.sessionToken,
  });
  if (identity.kind === "failed") throw identity.error;
  // identity 是唯一可能对普通会话成功的目录读，结果族按 kind 收窄。
  return identity.result.kind === "identity" && identity.result.isSystemAdministrator;
};

const runSystem = async (input: {
  readonly entry: HttpSystemRouteEntryV1;
  readonly request: FastifyRequest;
  readonly reply: FastifyReply;
  readonly options: BuildApiOptionsV1;
  readonly ports: ApiPortsV1;
  readonly requestId: string;
  readonly now: Date;
}): Promise<FastifyReply> => {
  const token = cookieToken(input.request);
  const sessionError = sessionFailure(input.reply, token, input.requestId, input.now);
  if (sessionError !== undefined) return sessionError;
  input.reply.header("cache-control", "no-store");
  try {
    if (input.entry.kind === "assistant" || input.entry.kind === "assistant-events") {
      const projectId = pathProjectId(input.request);
      return await serveAssistant({
        submitMonitoring: (command, actorId, signal) =>
          monitoringDelivery(
            { ...input, now: new Date() },
            { projectId },
            token as string,
            command,
            { actorId, signal },
          ),
        async saveDraft(body, actorId, scope, signal) {
          const entry = activeHttpRouteCatalog(input.ports).find(
            (r) => r.branch === "knowledge-modeling.submit-revision",
          );
          if (!entry) throw new Error("UNAVAILABLE");
          const { domainRequest } = await prepareBusiness(
            { ...input, entry, now: new Date() },
            projectId,
            token as string,
            body,
            { actorId, scope, signal },
          );
          signal.throwIfAborted();
          return entry.resultSchema.parse(await entry.invoke(input.ports, domainRequest));
        },
        runRequest: input.options.runRequest,
        request: input.request,
        reply: input.reply,
        ports: input.ports,
        access: input.options.access,
        projectId: pathProjectId(input.request),
        sessionToken: token as string,
        requestId: input.requestId,
        events: input.entry.kind === "assistant-events",
        ssePolicy: normalizeSsePolicy(input.options.ssePolicy),
      });
    }
    if (
      input.entry.kind === "material-import-command" ||
      input.entry.kind === "material-import-query"
    ) {
      const result =
        input.entry.kind === "material-import-command"
          ? await input.ports.materialImports!.execute({
              sessionToken: token as string,
              command: MaterialImportCommandV1Schema.parse(input.request.body),
            })
          : await input.ports.materialImports!.read({
              sessionToken: token as string,
              invocationId: input.requestId,
              query: MaterialImportQueryV1Schema.parse(
                z
                  .object({ limit: z.coerce.number().optional() })
                  .passthrough()
                  .parse(input.request.query),
              ),
            });
      return input.reply
        .code(200)
        .type(HTTP_JSON_MEDIA_TYPE_V1)
        .send(MaterialImportResultV1Schema.parse(result));
    }
    if (input.entry.kind === "rule-compilation-command") {
      const result = await input.ports.ruleCompilation!.execute({
        projectId: pathProjectId(input.request),
        sessionToken: token as string,
        command: RuleCompilationCommandV1Schema.parse(input.request.body),
      });
      return input.reply
        .code(200)
        .type(HTTP_JSON_MEDIA_TYPE_V1)
        .send(RuleCompilationCommandResultV1Schema.parse(result));
    }
    if (input.entry.kind === "rule-compilation-query") {
      const params = z.strictObject({ query: z.string().min(1) }).parse(input.request.query);
      let decoded: unknown;
      try {
        decoded = JSON.parse(params.query);
      } catch {
        throw new HttpTransportError(invalidRequest(input.requestId, input.now));
      }
      const result = await input.ports.ruleCompilation!.read({
        projectId: pathProjectId(input.request),
        sessionToken: token as string,
        invocationId: input.requestId,
        requestedAt: asIso(input.now),
        query: RuleCompilationQueryV1Schema.parse(decoded),
      });
      return input.reply
        .code(200)
        .type(HTTP_JSON_MEDIA_TYPE_V1)
        .send(RuleCompilationResultV1Schema.parse(result));
    }
    if (input.entry.kind === "material-adoption-query") {
      const raw = z
        .object({
          kind: z.enum(["list", "adoption"]),
          limit: z.coerce.number().optional(),
          revision: z.coerce.number().optional(),
        })
        .passthrough()
        .parse(input.request.query);
      const result = await input.ports.materialAdoptionRead!.read({
        projectId: pathProjectId(input.request),
        sessionToken: token as string,
        invocationId: input.requestId,
        requestedAt: asIso(input.now),
        query: ProjectMaterialAdoptionQueryV1Schema.parse(raw),
      });
      return input.reply
        .code(200)
        .type(HTTP_JSON_MEDIA_TYPE_V1)
        .send(ProjectMaterialAdoptionResultV1Schema.parse(result));
    }
    if (input.entry.kind === "material-document-query") {
      const params = z
        .strictObject({ id: IdentifierSchema, versionId: IdentifierSchema })
        .parse(input.request.params);
      const raw = z
        .object({
          kind: z.enum(["metadata", "original", "parses", "content"]),
          limit: z.coerce.number().optional(),
          rowOffset: z.coerce.number().optional(),
        })
        .passthrough()
        .parse(input.request.query);
      const query = MaterialDocumentQueryV1Schema.parse(raw);
      const request = {
        sessionToken: token as string,
        invocationId: input.requestId,
        originalRef: {
          kind: "material-original" as const,
          reference: { entityId: params.id, versionId: params.versionId },
        },
      };
      if (query.kind !== "original")
        return input.reply
          .code(200)
          .type(HTTP_JSON_MEDIA_TYPE_V1)
          .send(
            MaterialDocumentResultV1Schema.parse(
              await input.ports.materialDocuments!.read({ ...request, query }),
            ),
          );
      if (
        singleHeader(input.request, "sec-fetch-site") === "cross-site" ||
        (headerPresent(input.request, "origin") &&
          !sameOrigin(input.request, input.options.publicOrigin)) ||
        headerPresent(input.request, "range")
      )
        throw new HttpTransportError(invalidRequest(input.requestId, input.now));
      const opened = await input.ports.materialDocuments!.openOriginal(request);
      const stream = Readable.from(
        (async function* () {
          yield* opened.artifact.content;
          await opened.artifact.completed;
        })(),
      );
      void opened.artifact.completed.catch(() => stream.destroy());
      const timeout = setTimeout(
        () => stream.destroy(),
        input.options.sourceOriginalTimeoutMs ?? 120_000,
      );
      const cleanup = () => {
        clearTimeout(timeout);
        stream.destroy();
      };
      input.request.raw.once("aborted", cleanup);
      input.reply.raw.once("close", cleanup);
      input.reply.raw.once("finish", () => {
        clearTimeout(timeout);
        input.request.raw.off("aborted", cleanup);
        input.reply.raw.off("close", cleanup);
      });
      return input.reply
        .header("x-content-type-options", "nosniff")
        .header("content-length", opened.original.byteLength)
        .header(
          "content-disposition",
          originalContentDisposition(opened.original.fileName ?? "document", "attachment"),
        )
        .type(opened.original.mediaType)
        .send(stream);
    }
    if (input.entry.kind === "material-library-command") {
      const result = await input.ports.materialCommands!.execute({
        sessionToken: token as string,
        command: MaterialCommandV1Schema.parse(input.request.body),
      });
      return input.reply
        .code(200)
        .type(HTTP_JSON_MEDIA_TYPE_V1)
        .send(AtomicCommitReceiptV1Schema.parse(result));
    }
    if (input.entry.kind === "material-catalog-query") {
      const query = z
        .strictObject({
          ...MaterialCatalogQueryV1Schema.shape,
          limit: z.coerce
            .number()
            .pipe(MaterialCatalogQueryV1Schema.shape.limit.unwrap())
            .optional(),
        })
        .parse(input.request.query);
      const result = await input.ports.materialCatalog!.read({
        principal: { sessionToken: token as string },
        ownerScope: { kind: "system" },
        invocationId: input.requestId,
        query: MaterialCatalogQueryV1Schema.parse(query),
      });
      return input.reply
        .code(200)
        .type(HTTP_JSON_MEDIA_TYPE_V1)
        .send(MaterialCatalogPageV1Schema.parse(result));
    }
    if (input.entry.kind === "project-material-maintenance") {
      const result = await input.ports.projectMaterialMaintenance!.execute({
        projectId: pathProjectId(input.request),
        sessionToken: token as string,
        command: ProjectMaterialMaintenanceCommandV1Schema.parse(input.request.body),
      });
      return input.reply
        .code(200)
        .type(HTTP_JSON_MEDIA_TYPE_V1)
        .send(AtomicCommitReceiptV1Schema.parse(result));
    }
    if (input.entry.kind === "material-adoption-command") {
      const result = await input.ports.materialAdoptions!.execute({
        projectId: pathProjectId(input.request),
        sessionToken: token as string,
        command: ProjectMaterialAdoptionCommandV1Schema.parse(input.request.body),
      });
      return input.reply
        .code(200)
        .type(HTTP_JSON_MEDIA_TYPE_V1)
        .send(AtomicCommitReceiptV1Schema.parse(result));
    }
    if (
      input.entry.kind === "monitoring-delivery-command" ||
      input.entry.kind === "monitoring-delivery-query"
    ) {
      const command =
        input.entry.kind === "monitoring-delivery-command"
          ? MonitoringDeliveryCommandV1Schema.parse(input.request.body)
          : undefined;
      const params = z
        .object({ projectId: IdentifierSchema, deliveryId: IdentifierSchema.optional() })
        .parse(input.request.params);
      if (!command) z.strictObject({}).parse(input.request.query);
      const result = await monitoringDelivery(input, params, token as string, command);
      return input.reply.code(200).type(HTTP_JSON_MEDIA_TYPE_V1).send(result);
    }
    if (input.entry.kind === "rule-fact-query" || input.entry.kind === "rule-fact-revision") {
      const port = input.ports.ruleFactReview;
      if (!port) throw new HttpTransportError(notFound(input.requestId, input.now));
      const projectId = pathProjectId(input.request);
      const command =
        input.entry.kind === "rule-fact-revision"
          ? RuleFactRevisionCommandV1Schema.parse(input.request.body)
          : undefined;
      const query = command ? undefined : RuleFactReviewQueryV1Schema.parse(input.request.body);
      const decision = await authorize({
        access: input.options.access,
        invocationId: input.requestId,
        projectId,
        branch: command ? "risk-identification.supplement" : "agent-task.read",
        sessionToken: token as string,
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
        requestedAt: asIso(input.now),
      });
      const context = {
        projectId,
        actorId: decision.context.actorId,
        requestId: input.requestId,
        requestedAt: asIso(input.now),
        authorization: decision.context,
      };
      const result = command
        ? RuleFactRevisionResultV1Schema.parse(await port.revise(context, command))
        : RuleFactReviewResultV1Schema.parse(await port.query(context, query!));
      return input.reply
        .code(200)
        .type(HTTP_JSON_MEDIA_TYPE_V1)
        .send({ kind: "succeeded", result });
    }
    if (
      input.entry.kind === "source-ingestion-command" ||
      input.entry.kind === "source-ingestion-query"
    ) {
      const port = input.ports.sourceIngestion;
      if (!port) throw new HttpTransportError(notFound(input.requestId, input.now));
      const scope = { sessionToken: token as string, projectId: pathProjectId(input.request) };
      const result =
        input.entry.kind === "source-ingestion-command"
          ? await port.execute({
              ...SourceIngestionCommandV1Schema.parse(input.request.body),
              ...scope,
            })
          : await port.read({
              ...SourceIngestionQueryV1Schema.parse(input.request.body),
              ...scope,
            });
      return input.reply
        .code(200)
        .type(HTTP_JSON_MEDIA_TYPE_V1)
        .send(SourceIngestionResultV1Schema.parse(result));
    }
    if (
      input.entry.kind === "monitoring-workspace-query" ||
      input.entry.kind === "monitoring-workspace-command"
    ) {
      const workspace = input.ports.monitoringWorkspace;
      if (workspace === undefined)
        throw new HttpTransportError(notFound(input.requestId, input.now));
      const scope = { sessionToken: token as string, projectId: pathProjectId(input.request) };
      const result =
        input.entry.kind === "monitoring-workspace-command"
          ? await workspace.execute({
              ...MonitoringWorkspaceCommandV1Schema.parse(input.request.body),
              ...scope,
            })
          : await workspace.read({
              ...MonitoringWorkspaceQueryV1Schema.parse(input.request.body),
              ...scope,
            });
      return input.reply
        .code(200)
        .type(HTTP_JSON_MEDIA_TYPE_V1)
        .send(MonitoringWorkspaceResultV1Schema.parse(result));
    }
    if (
      input.entry.kind === "source-import-command" ||
      input.entry.kind === "source-import-query" ||
      input.entry.kind === "source-document-query"
    ) {
      const scope = { sessionToken: token as string, projectId: pathProjectId(input.request) };
      if (input.entry.kind === "source-document-query") {
        if (!input.ports.sourceDocuments)
          throw new HttpTransportError(notFound(input.requestId, input.now));
        return input.reply
          .code(200)
          .type(HTTP_JSON_MEDIA_TYPE_V1)
          .send(
            SourceDocumentResultV1Schema.parse(
              await input.ports.sourceDocuments.read({
                ...SourceDocumentQueryV1Schema.parse(input.request.body),
                ...scope,
              }),
            ),
          );
      }
      if (!input.ports.sourceImports)
        throw new HttpTransportError(notFound(input.requestId, input.now));
      const result =
        input.entry.kind === "source-import-command"
          ? await input.ports.sourceImports.execute({
              ...SourceImportCommandV1Schema.parse(input.request.body),
              ...scope,
            })
          : await input.ports.sourceImports.read({
              ...SourceImportQueryV1Schema.parse(input.request.body),
              ...scope,
            });
      return input.reply
        .code(200)
        .type(HTTP_JSON_MEDIA_TYPE_V1)
        .send(SourceImportResultV1Schema.parse(result));
    }
    if (
      input.entry.kind === "source-processing-read" ||
      input.entry.kind === "source-processing-command"
    ) {
      const processing = input.ports.sourceProcessing;
      if (processing === undefined)
        throw new HttpTransportError(notFound(input.requestId, input.now));
      const scope = { sessionToken: token as string, projectId: pathProjectId(input.request) };
      if (input.entry.kind === "source-processing-read") {
        const result = SourceProcessingReadResultV1Schema.parse(
          await processing.read({
            ...SourceProcessingQueryV1Schema.parse(input.request.body),
            ...scope,
          }),
        );
        return input.reply.code(200).type(HTTP_JSON_MEDIA_TYPE_V1).send(result);
      }
      const result = SourceProcessingCommandResultV1Schema.parse(
        await processing.execute({
          ...SourceProcessingCommandV1Schema.parse(input.request.body),
          ...scope,
        }),
      );
      return input.reply.code(200).type(HTTP_JSON_MEDIA_TYPE_V1).send(result);
    }
    if (input.entry.kind === "source-file-upload") {
      const upload = input.ports.sourceFileUpload;
      if (upload === undefined) throw new HttpTransportError(notFound(input.requestId, input.now));
      const raw = input.request.body as { payload?: { contentBase64?: unknown } } | undefined;
      if (
        typeof raw?.payload?.contentBase64 === "string" &&
        raw.payload.contentBase64.length > 4 * Math.ceil(SOURCE_FILE_MAX_BYTES_V1 / 3)
      )
        throw new HttpTransportError(requestTooLarge(input.requestId, input.now));
      const body = SourceFileUploadRequestV1Schema.parse(input.request.body);
      const result = SourceFileUploadResultV1Schema.parse(
        await upload.upload({
          ...body,
          sessionToken: token as string,
          projectId: pathProjectId(input.request),
        }),
      );
      if (result.kind === "failed")
        return responseFailure(
          input.reply,
          mapHttpError({ error: result.error, requestId: input.requestId, now: input.now }),
        );
      return input.reply.code(200).type(HTTP_JSON_MEDIA_TYPE_V1).send(result);
    }
    if (input.entry.kind === "engineering-workspace-commands") {
      const workspace = input.ports.engineeringWorkspace;
      if (workspace === undefined)
        throw new HttpTransportError(notFound(input.requestId, input.now));
      const body = EngineeringWorkspaceCommandRequestV1Schema.parse(input.request.body);
      const result = await workspace.revise({
        commandId: body.commandId,
        idempotencyKey: body.idempotencyKey,
        issuedAt: body.issuedAt,
        sessionToken: token as string,
        projectId: pathProjectId(input.request),
        payload: body.payload,
      });
      if (result.kind === "failed")
        return responseFailure(
          input.reply,
          mapHttpError({ error: result.error, requestId: input.requestId, now: input.now }),
        );
      return input.reply.code(200).type(HTTP_JSON_MEDIA_TYPE_V1).send(result);
    }
    if (input.entry.kind === "engineering-workspace-queries") {
      const workspace = input.ports.engineeringWorkspace;
      if (workspace === undefined)
        throw new HttpTransportError(notFound(input.requestId, input.now));
      const body = EngineeringWorkspaceReadRequestV1Schema.parse(input.request.body);
      const result = await workspace.read({
        queryId: body.queryId,
        requestedAt: body.requestedAt,
        sessionToken: token as string,
        projectId: pathProjectId(input.request),
        payload: body.payload,
      });
      if (result.kind === "failed")
        return responseFailure(
          input.reply,
          mapHttpError({ error: result.error, requestId: input.requestId, now: input.now }),
        );
      return input.reply.code(200).type(HTTP_JSON_MEDIA_TYPE_V1).send(result);
    }
    if (input.entry.kind === "project-workspace-access-queries") {
      const access = input.ports.projectWorkspaceAccess;
      if (access === undefined) throw new HttpTransportError(notFound(input.requestId, input.now));
      const body = ProjectWorkspaceAccessReadPayloadV1Schema.parse(input.request.body);
      // 路径上的工程标识是唯一权威：载荷里的工程必须与路径一致。
      if (body.projectId !== pathProjectId(input.request))
        throw new HttpTransportError(invalidRequest(input.requestId, input.now));
      const result = await access.read({ sessionToken: token as string, payload: body });
      if (result.kind === "failed")
        return responseFailure(
          input.reply,
          mapHttpError({ error: result.error, requestId: input.requestId, now: input.now }),
        );
      return input.reply.code(200).type(HTTP_JSON_MEDIA_TYPE_V1).send(result);
    }
    if (input.entry.kind === "project-workspace-access-commands") {
      const access = input.ports.projectWorkspaceAccess;
      if (access === undefined) throw new HttpTransportError(notFound(input.requestId, input.now));
      const body = ProjectWorkspaceAccessCommandRequestV1Schema.parse(input.request.body);
      const result = await access.execute({
        sessionToken: token as string,
        projectId: pathProjectId(input.request),
        commandId: body.commandId,
        idempotencyKey: body.idempotencyKey,
        issuedAt: body.issuedAt,
        payload: body.payload,
      });
      if (result.kind === "failed")
        return responseFailure(
          input.reply,
          mapHttpError({ error: result.error, requestId: input.requestId, now: input.now }),
        );
      return input.reply.code(200).type(HTTP_JSON_MEDIA_TYPE_V1).send(result);
    }
    const administration = input.ports.systemAdministration;
    if (administration === undefined)
      throw new HttpTransportError(notFound(input.requestId, input.now));
    if (input.entry.kind === "administration-identity") {
      // 无请求体：身份查询只需要 Cookie 会话与这次调用的标识。
      const identity = await administration.read({
        kind: "identity",
        schemaVersion: "1",
        queryId: input.requestId,
        requestedAt: asIso(input.now),
        sessionToken: token as string,
      });
      return input.reply.code(200).type(HTTP_JSON_MEDIA_TYPE_V1).send(identity);
    }
    if (input.entry.kind === "administration-queries") {
      const body = SystemAdministrationQueryRequestV1Schema.parse(input.request.body);
      const result = await administration.read(toSystemAdministrationQuery(body, token as string));
      // 端口以 failed 信封表达拒绝/失败：沿既有安全错误映射，无权与不存在同形，
      // 不把授权失败包装成 HTTP 200（design D-10/D-12）。
      if (result.kind === "failed")
        return responseFailure(
          input.reply,
          mapHttpError({ error: result.error, requestId: input.requestId, now: input.now }),
        );
      return input.reply.code(200).type(HTTP_JSON_MEDIA_TYPE_V1).send(result);
    }
    if (input.entry.kind === "administration-commands") {
      const body = SystemAdministrationCommandRequestV1Schema.parse(input.request.body);
      const result = await administration.execute(
        toSystemAdministrationCommand(body, token as string),
      );
      if (result.kind === "failed")
        return responseFailure(
          input.reply,
          mapHttpError({ error: result.error, requestId: input.requestId, now: input.now }),
        );
      return input.reply.code(200).type(HTTP_JSON_MEDIA_TYPE_V1).send(result);
    }
    if (input.entry.kind === "knowledge-governance-command") {
      const governance = input.ports.systemKnowledgeGovernance;
      if (!governance) throw new HttpTransportError(notFound(input.requestId, input.now));
      const command = SystemKnowledgeGovernanceCommandV1Schema.parse(input.request.body);
      const result = await governance.governSystem({ sessionToken: token as string, command });
      if (result.kind === "failed")
        return responseFailure(
          input.reply,
          mapHttpError({ error: result.error, requestId: input.requestId, now: input.now }),
        );
      return input.reply
        .code(200)
        .type(HTTP_JSON_MEDIA_TYPE_V1)
        .send(SystemKnowledgeGovernanceCommandResultV1Schema.parse({ command, result }).result);
    }
    if (
      input.entry.kind === "workflow-management-query" ||
      input.entry.kind === "workflow-management-command"
    ) {
      const management = input.ports.workflowManagement;
      const session = await input.options.access.readSession(
        buildReadSessionCommand(token as string),
      );
      if (
        !management ||
        session.passwordChangeRequired ||
        !(await currentSystemAdministrator({
          administration,
          sessionToken: token as string,
          queryId: input.requestId,
          now: input.now,
        }))
      )
        throw new HttpTransportError(notFound(input.requestId, input.now));
      const result =
        input.entry.kind === "workflow-management-query"
          ? await management.read(WorkflowManagementQueryV1Schema.parse(input.request.body))
          : await management.execute(WorkflowManagementCommandV1Schema.parse(input.request.body), {
              sessionToken: token as string,
              invocationId: input.requestId,
              issuedAt: asIso(input.now),
            });
      if (!result) throw new HttpTransportError(notFound(input.requestId, input.now));
      const schema =
        input.entry.kind === "workflow-management-query"
          ? WorkflowManagementQueryResultV1Schema
          : WorkflowManagementCommandResultV1Schema;
      return input.reply.code(200).type(HTTP_JSON_MEDIA_TYPE_V1).send(schema.parse(result));
    }
    const operations = input.ports.systemOperationsRead;
    if (operations === undefined)
      throw new HttpTransportError(notFound(input.requestId, input.now));
    // 系统管理没有对应的业务能力位：与业务路由同样按 NOT_FOUND 收口，
    // 既拒绝未授权者，也不披露系统对象是否存在（design D-10）。
    if (
      !(await currentSystemAdministrator({
        administration,
        sessionToken: token as string,
        queryId: input.requestId,
        now: input.now,
      }))
    )
      throw new HttpTransportError(notFound(input.requestId, input.now));
    const body = SystemOperationsQueryRequestV1Schema.parse(input.request.body);
    return input.reply
      .code(200)
      .type(HTTP_JSON_MEDIA_TYPE_V1)
      .send(await operations.read(body));
  } catch (error) {
    return responseFailure(
      input.reply,
      mapHttpError({ error, requestId: input.requestId, now: input.now }),
    );
  }
};

export const buildApi = (options: BuildApiOptionsV1): FastifyInstance => {
  const publicOrigin = parsePublicOrigin(options.publicOrigin);
  const ports = options.ports ?? {};
  const clock = options.now ?? (() => new Date());
  const generateId = options.idGenerator ?? randomUUID;
  const ssePolicy = normalizeSsePolicy(options.ssePolicy);
  SsePolicyV1Schema.parse(ssePolicy);
  const app = Fastify({
    bodyLimit: MAX_HTTP_BODY_BYTES,
    logger: false,
    routerOptions: { maxParamLength: HTTP_WORKFLOW_RUN_ID_MAX_LENGTH_V1 },
  });
  const activeSseControllers = new Set<AbortController>();
  const accessLogStartedAt = new WeakMap<object, number>();
  const accessLog = options.accessLog;
  const runRequest = options.runRequest;

  // 宿主作用域包裹每条路由 handler（含自动 HEAD 路由），授权捕获的真实来源与下游签发因此留在同一请求内。
  if (runRequest !== undefined) {
    app.addHook("onRoute", (routeOptions) => {
      const handler = routeOptions.handler;
      routeOptions.handler = function (this: FastifyInstance, request, reply) {
        return runRequest(() => handler.call(this, request, reply));
      };
    });
  }

  app.addHook("onRequest", async (request, reply) => {
    const requestId = requestIdFor(request, generateId);
    request.headers[REQUEST_ID_HEADER] = requestId;
    if (accessLog !== undefined) accessLogStartedAt.set(request, Date.now());
    if (headerPresent(request, "authorization"))
      return responseFailure(reply, invalidRequest(requestId, requestNow(clock)));
    if (request.method === "POST") {
      if (!sameOrigin(request, publicOrigin))
        return responseFailure(reply, invalidRequest(requestId, requestNow(clock)));
      if (!queryIsEmpty(request))
        return responseFailure(reply, invalidRequest(requestId, requestNow(clock)));
      if (!isSupportedJsonMediaType(singleHeader(request, "content-type")))
        return responseFailure(reply, unsupportedMediaType(requestId, requestNow(clock)));
    }
  });

  if (accessLog !== undefined) {
    app.addHook("onResponse", (request, reply, done) => {
      const startedAt = accessLogStartedAt.get(request) ?? Date.now();
      accessLogStartedAt.delete(request);
      try {
        const result = accessLog(accessLogEntryFor(request, reply, startedAt));
        void Promise.resolve(result).catch(() => undefined);
      } catch {
        // Access logging is diagnostic only and must not affect the response.
      }
      done();
    });
  }

  app.setErrorHandler((error, request, reply) => {
    const requestId = requestIdFor(request, generateId);
    const now = requestNow(clock);
    const statusCode = (error as { readonly statusCode?: number }).statusCode;
    const code = (error as { readonly code?: string }).code;
    if (statusCode === 413 || code === "FST_ERR_CTP_BODY_TOO_LARGE")
      return responseFailure(reply, requestTooLarge(requestId, now));
    if (code === "FST_ERR_CTP_INVALID_MEDIA_TYPE")
      return responseFailure(reply, unsupportedMediaType(requestId, now));
    if (code === "FST_ERR_CTP_INVALID_JSON_BODY" || code === "FST_ERR_CTP_EMPTY_JSON_BODY")
      return responseFailure(reply, invalidRequest(requestId, now));
    return responseFailure(reply, mapHttpError({ error, requestId, now }));
  });
  app.setNotFoundHandler((request, reply) =>
    responseFailure(reply, notFound(requestIdFor(request, generateId), requestNow(clock))),
  );

  if (ports.sourceOriginal !== undefined)
    app.get(
      "/api/v1/projects/:projectId/sources/:sourceId/versions/:versionId/original",
      { exposeHeadRoute: false },
      async (request, reply) => {
        const requestId = requestIdFor(request, generateId);
        const now = requestNow(clock);
        const token = cookieToken(request);
        const error = sessionFailure(reply, token, requestId, now);
        if (error !== undefined) return error;
        let opened:
          Awaited<ReturnType<NonNullable<ApiPortsV1["sourceOriginal"]>["open"]>> | undefined;
        const controller = new AbortController();
        const timeout = setTimeout(
          () => controller.abort(),
          options.sourceOriginalTimeoutMs ?? 120_000,
        );
        const cleanup = (): void => {
          clearTimeout(timeout);
          request.raw.off("aborted", abort);
          reply.raw.off("close", abort);
          void opened?.close().catch(() => undefined);
        };
        const abort = (): void => controller.abort();
        request.raw.on("aborted", abort);
        reply.raw.on("close", abort);
        try {
          if (
            singleHeader(request, "sec-fetch-site") === "cross-site" ||
            (headerPresent(request, "origin") && !sameOrigin(request, publicOrigin)) ||
            headerPresent(request, "range")
          )
            throw new HttpTransportError(invalidRequest(requestId, now));
          const params = z
            .strictObject({
              projectId: IdentifierSchema,
              sourceId: IdentifierSchema,
              versionId: IdentifierSchema,
            })
            .parse(request.params);
          const query = z
            .strictObject({ disposition: z.enum(["inline", "attachment"]).optional() })
            .parse(request.query);
          const sourceVersionRef = {
            kind: "source-version" as const,
            reference: { entityId: params.sourceId, versionId: params.versionId },
          };
          const decision = await authorize({
            access: options.access,
            invocationId: requestId,
            projectId: params.projectId,
            branch: "engineering-data.source-segments",
            sessionToken: token as string,
            requestedSpatialScopeRefs: [],
            requestedSourceVersionRefs: [sourceVersionRef],
            requestedAt: now.toISOString(),
          });
          opened = await ports.sourceOriginal!.open(
            SourceOriginalQueryV1Schema.parse({
              kind: "source-original",
              queryId: requestId,
              projectId: params.projectId,
              actorId: decision.context.actorId,
              requestedAt: now.toISOString(),
              authorization: decision.context,
              payload: { sourceVersionRef },
            }),
            controller.signal,
          );
          const disposition =
            query.disposition === "attachment" || opened.info.previewKind === "download"
              ? "attachment"
              : "inline";
          reply
            .header("cache-control", "no-store")
            .header("x-content-type-options", "nosniff")
            .header("content-length", opened.info.byteLength)
            .header(
              "content-disposition",
              originalContentDisposition(opened.info.fileName, disposition),
            )
            .type(opened.info.mediaType);
          const handle = opened;
          const stream = Readable.from(handle.content);
          stream.on("error", cleanup);
          reply.raw.on("finish", cleanup);
          reply.raw.on("close", cleanup);
          controller.signal.addEventListener("abort", () => stream.destroy(), { once: true });
          return reply.send(stream);
        } catch (cause) {
          cleanup();
          return responseFailure(reply, mapHttpError({ error: cause, requestId, now }));
        }
      },
    );

  app.post("/api/v1/session/login", async (request, reply) => {
    const requestId = requestIdFor(request, generateId);
    const now = requestNow(clock);
    try {
      const session = await options.access.login(
        buildLoginCommand(SessionLoginRequestV1Schema.parse(request.body)),
      );
      const result = mapSessionResult(session);
      setSessionCookie(reply, session.sessionToken);
      return reply.code(200).type(HTTP_JSON_MEDIA_TYPE_V1).send(result);
    } catch (error) {
      return responseFailure(reply, mapHttpError({ error, requestId, now }));
    }
  });

  app.post("/api/v1/session/change-password", async (request, reply) => {
    const requestId = requestIdFor(request, generateId);
    const now = requestNow(clock);
    const token = cookieToken(request);
    const sessionError = sessionFailure(reply, token, requestId, now);
    if (sessionError !== undefined) return sessionError;
    try {
      const session = await options.access.changePassword(
        buildChangePasswordCommand(
          SessionChangePasswordRequestV1Schema.parse(request.body),
          token as string,
        ),
      );
      const result = mapSessionResult(session);
      setSessionCookie(reply, session.sessionToken);
      return reply.code(200).type(HTTP_JSON_MEDIA_TYPE_V1).send(result);
    } catch (error) {
      return responseFailure(reply, mapHttpError({ error, requestId, now }));
    }
  });

  /**
   * 当前会话自省：只从安全 Cookie 取会话，返回无 token 元数据。
   *
   * 无请求体、不接受客户端会话身份或 Authorization header；所有响应禁止缓存，
   * 也不返回 token 或下发新 Cookie。缺 Cookie 与失效会话都是 401 认证失败，
   * 畸形或重复 Cookie 是 400 契约失败，暂态与终态故障保留原技术错误信封。
   */
  app.get("/api/v1/session", async (request, reply) => {
    const requestId = requestIdFor(request, generateId);
    const now = requestNow(clock);
    reply.header("cache-control", "no-store");
    const token = cookieToken(request);
    const sessionError = sessionFailure(reply, token, requestId, now);
    if (sessionError !== undefined) return sessionError;
    try {
      const metadata = await options.access.readSession(buildReadSessionCommand(token as string));
      return reply.code(200).type(HTTP_JSON_MEDIA_TYPE_V1).send(mapSessionMetadata(metadata));
    } catch (error) {
      return responseFailure(reply, mapHttpError({ error, requestId, now }));
    }
  });

  app.post("/api/v1/session/logout", async (request, reply) => {
    const requestId = requestIdFor(request, generateId);
    const now = requestNow(clock);
    const token = cookieToken(request);
    const sessionError = sessionFailure(reply, token, requestId, now);
    if (sessionError !== undefined) return sessionError;
    try {
      const result = await options.access.logout(
        buildLogoutCommand(SessionLogoutRequestV1Schema.parse(request.body), token as string),
      );
      AccessCommandResultV1Schema.parse(result);
      setSessionCookie(reply, "", true);
      return reply.code(204).send();
    } catch (error) {
      return responseFailure(reply, mapHttpError({ error, requestId, now }));
    }
  });

  // 会话、自省与 openapi 已有各自的专用处理；这里只注册 C35 新增的四条系统面路由。
  for (const entry of activeHttpSystemRouteCatalog(ports).filter(
    (candidate) =>
      candidate.activationPortKeys !== undefined &&
      candidate.kind !== "source-original" &&
      candidate.kind !== "project-access" &&
      candidate.kind !== "member-projects",
  )) {
    const handler = (request: FastifyRequest, reply: FastifyReply) =>
      runSystem({
        entry,
        request,
        reply,
        options,
        ports,
        requestId: requestIdFor(request, generateId),
        now: requestNow(clock),
      });
    if (entry.method === "GET") app.get(entry.path, handler);
    else
      app.post(
        entry.path,
        entry.kind === "source-file-upload" ||
          entry.kind === "source-import-command" ||
          entry.kind === "material-import-command"
          ? { bodyLimit: SOURCE_FILE_HTTP_MAX_BYTES_V1 }
          : {},
        handler,
      );
  }

  // CH-2 入口能力读面（design D-07）：Cookie 保护、无 body/query、响应只读入口资格。
  // 端口未注入时本路由不注册，调用方按统一未找到收口，不会得到假空能力。
  const accessPresentation = ports.projectAccessPresentation;
  if (accessPresentation !== undefined) {
    if (accessPresentation.list !== undefined)
      app.get("/api/v1/session/projects", async (request, reply) => {
        const requestId = requestIdFor(request, generateId);
        const now = requestNow(clock);
        reply.header("cache-control", "no-store");
        const token = cookieToken(request);
        const sessionError = sessionFailure(reply, token, requestId, now);
        if (sessionError !== undefined) return sessionError;
        try {
          const query = z
            .strictObject({ cursor: IdentifierSchema.optional() })
            .parse(request.query);
          const result = await accessPresentation.list!({
            requestId,
            requestedAt: asIso(now),
            sessionToken: token as string,
            ...(query.cursor === undefined ? {} : { cursor: query.cursor }),
          });
          return reply
            .code(200)
            .type(HTTP_JSON_MEDIA_TYPE_V1)
            .send(MemberProjectPageV1Schema.parse(result));
        } catch (error) {
          return responseFailure(reply, mapHttpError({ error, requestId, now }));
        }
      });
    app.get("/api/v1/projects/:projectId/access", async (request, reply) => {
      const requestId = requestIdFor(request, generateId);
      const now = requestNow(clock);
      reply.header("cache-control", "no-store");
      const token = cookieToken(request);
      const sessionError = sessionFailure(reply, token, requestId, now);
      if (sessionError !== undefined) return sessionError;
      try {
        // 未登记查询参数一律契约失败：客户端不得借查询串声明 actor、角色或能力。
        if (Object.keys(request.query ?? {}).length > 0) {
          throw new HttpTransportError(invalidRequest(requestId, now));
        }
        const presentation = ProjectAccessPresentationRequestV1Schema.parse({
          requestId,
          requestedAt: asIso(now),
          sessionToken: token as string,
          projectId: pathProjectId(request),
        });
        return reply
          .code(200)
          .type(HTTP_JSON_MEDIA_TYPE_V1)
          .send(
            ProjectAccessPresentationV2Schema.parse(await accessPresentation.read(presentation)),
          );
      } catch (error) {
        return responseFailure(reply, mapHttpError({ error, requestId, now }));
      }
    });
  }

  for (const entry of activeHttpRouteCatalog(ports)) {
    app.post(entry.path, (request, reply) =>
      runBusiness({
        entry,
        request,
        reply,
        options,
        ports,
        requestId: requestIdFor(request, generateId),
        now: requestNow(clock),
      }),
    );
  }

  const subscription = ports.runEventSubscription;
  if (subscription !== undefined) {
    app.get("/api/v1/projects/:projectId/runs/:runId/events", async (request, reply) => {
      const requestId = requestIdFor(request, generateId);
      const now = requestNow(clock);
      try {
        const projectId = pathProjectId(request);
        const query = SseQueryRequestV1Schema.parse(request.query);
        const headerCursor = lastEventId(request);
        if (headerCursor === "") throw new HttpTransportError(invalidRequest(requestId, now));
        if (
          headerCursor !== undefined &&
          query.afterEventId !== undefined &&
          headerCursor !== query.afterEventId
        )
          throw new HttpTransportError(invalidRequest(requestId, now));
        const initialAfterEventId = headerCursor ?? query.afterEventId;
        const runRef = pathRunRef(request);
        const token = cookieToken(request);
        const sessionError = sessionFailure(reply, token, requestId, now);
        if (sessionError !== undefined) return sessionError;
        const controller = new AbortController();
        activeSseControllers.add(controller);
        const onAborted = (): void => controller.abort();
        request.raw.on("aborted", onAborted);
        try {
          await serveSse({
            raw: reply.raw,
            signal: controller.signal,
            workflowRunRef: runRef,
            ...(initialAfterEventId === undefined ? {} : { initialAfterEventId }),
            policy: ssePolicy,
            now: clock,
            authorize: async (): Promise<AuthorizationContextV2> => {
              const currentToken = cookieToken(request);
              if (currentToken === null)
                throw new HttpTransportError(invalidRequest(requestId, requestNow(clock)));
              if (currentToken === undefined)
                throw new HttpTransportError(authenticationRequired(requestId, requestNow(clock)));
              const decision = await authorize({
                access: options.access,
                invocationId: requestId,
                projectId,
                branch: "projection.subscribe",
                sessionToken: currentToken,
                requestedSpatialScopeRefs: [],
                requestedSourceVersionRefs: [],
                requestedAt: requestNow(clock).toISOString(),
              });
              if (
                decision.context.projectId !== projectId ||
                !grantsBranchActions(decision.context.grantedActions, "projection.subscribe")
              ) {
                throw new HttpTransportError(notFound(requestId, requestNow(clock)));
              }
              return decision.context;
            },
            subscribe: async (context) => {
              const queryRequest = RunSubscriptionRequestV1Schema.parse({
                queryId: requestId,
                projectId,
                actorId: context.authorization.actorId,
                requestedAt: requestNow(clock).toISOString(),
                authorization: context.authorization,
                kind: "subscribe",
                payload: {
                  workflowRunRef: context.workflowRunRef,
                  ...(context.afterEventId === undefined
                    ? {}
                    : { afterEventId: context.afterEventId }),
                },
              });
              return subscription.subscribeWithSourceAuthorization(queryRequest, async (scope) => {
                const currentToken = cookieToken(request);
                if (currentToken === null)
                  throw new HttpTransportError(invalidRequest(requestId, requestNow(clock)));
                if (currentToken === undefined)
                  throw new HttpTransportError(
                    authenticationRequired(requestId, requestNow(clock)),
                  );
                const queryId = randomUUID();
                const decision = await authorize({
                  access: options.access,
                  invocationId: queryId,
                  projectId,
                  branch: "projection.subscribe",
                  sessionToken: currentToken,
                  requestedSpatialScopeRefs: [...scope.spatialScopeRefs],
                  requestedSourceVersionRefs: [...scope.sourceVersionRefs],
                  requestedAt: requestNow(clock).toISOString(),
                });
                return { queryId, authorization: decision.context };
              });
            },
            toError: (error) => {
              const failure = mapHttpError({ error, requestId, now: requestNow(clock) });
              markAccessLogFailure(reply, failure.error.code);
              return failure;
            },
            open: () => {
              reply.raw.statusCode = 200;
              reply.raw.setHeader("content-type", `${HTTP_SSE_MEDIA_TYPE_V1}; charset=utf-8`);
              reply.raw.setHeader("cache-control", "no-cache, no-transform");
              reply.raw.setHeader("connection", "keep-alive");
              reply.raw.setHeader("x-accel-buffering", "no");
              reply.hijack();
            },
          });
          return reply;
        } finally {
          request.raw.off("aborted", onAborted);
          activeSseControllers.delete(controller);
        }
      } catch (error) {
        return responseFailure(reply, mapHttpError({ error, requestId, now }));
      }
    });
  }

  app.get("/api/v1/openapi.json", async (_request, reply) =>
    reply
      .code(200)
      .type(HTTP_JSON_MEDIA_TYPE_V1)
      .send(buildOpenApiDocument(httpCatalogForOpenApi(ports))),
  );
  app.addHook("onClose", async () => {
    for (const controller of activeSseControllers) controller.abort();
    activeSseControllers.clear();
  });
  return app;
};
