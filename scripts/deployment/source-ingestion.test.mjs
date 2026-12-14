/**
 * IP-08 生产组合回归：source-ingestion 在真实 PostgreSQL 上的部署接线。
 *
 * 覆盖四件事：版本化 policy 按精确引用解析且不回退最近版本；无模型配置时原生
 * CSV/Markdown 草稿仍可解析并产出带 wrapper 与 parents 的草稿正文；批次解析收口后
 * 自动分析冻结输入并注册第 7 类任务且 start DTO 不多字段；真实统一 Runner 在隔离
 * 网络网关与隔离 HTTP 响应下完成有界读取与方案收口。
 *
 * 默认使用隔离 HTTP fixture。显式启用真实调用时，以独立测试部署记录模型版本。
 */
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, URL } from "node:url";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import deploymentExample from "../../deployment/config.example.json" with { type: "json" };
import sourceIngestionPolicyExample from "../../deployment/source-ingestion-policy.example.json" with { type: "json" };
import agentHarnessPolicyExample from "../../deployment/agent-harness-policy.example.json" with { type: "json" };
import { createAgentRuntimeRunner } from "../../apps/worker/dist/agent-runtime/index.js";
import { HTTP_COOKIE_NAME_V1 } from "../../apps/api/dist/index.js";
import {
  DEPLOYMENT_POLICY_TYPE_V1_VALUES,
  createDeploymentPolicyCatalogReaderV1,
  initializeDeploymentV1,
} from "../../packages/adapters/dist/deployment/index.js";
import { createPostgresOutbox } from "../../packages/adapters/dist/postgres/index.js";
import { PostgresAgentTaskAdapter } from "../../packages/adapters/dist/agent-runtime/index.js";
import { createNetworkApiModelGateway } from "../../packages/adapters/dist/model/index.js";
import { assertArtifactAccess } from "../../packages/adapters/dist/artifacts/index.js";
import { AgentTaskDefinitionRegistry } from "../../packages/core/dist/agent-runtime/index.js";
import {
  ArtifactPutCommandV1Schema,
  ArtifactReadRequestV1Schema,
} from "../../packages/core/dist/artifacts/index.js";
import {
  SourceIngestionDraftBodyV1Schema,
  SourceIngestionPolicyV1Schema,
} from "../../packages/core/dist/engineering-data/source-ingestion/index.js";
import { AgentTaskTypeV1Schema } from "../../packages/contracts/dist/ports/index.js";
import { startPostgresFixture } from "../../packages/adapters/test/postgres/fixture.ts";
import {
  createDeploymentDocumentWorkspaceV1,
  createDeploymentApiV1,
  createDeploymentFoundationV1,
  createDeploymentModelContextLimitsV1,
  createDeploymentToolObservationReaderV1,
  deploymentConnectionV1,
  resolveDeploymentPoliciesV1,
} from "./start.mjs";

const projectId = "project-source-ingestion";
const ref = (entityId, versionId = "v1") => ({ entityId, versionId });
const now = () => new Date().toISOString();
/** 真实 V2 业务证据需显式开启；默认只跑隔离网关，不调用外部模型。 */
const live = process.env.RISKFLOW_SOURCE_INGESTION_LIVE === "1";
const deploymentConfig = structuredClone(deploymentExample);
if (live) {
  const modelId = "DeepSeek-Flash";
  Object.assign(deploymentConfig.models[0].config, {
    modelId,
    modelVersionRef: ref(modelId, "observed-2026-12-14"),
    deploymentRef: ref("deepseek-flash-acceptance", "20261214-v1"),
  });
}
const liveReportPath =
  process.env.RISKFLOW_SOURCE_INGESTION_LIVE_REPORT ??
  fileURLToPath(
    new URL(
      "../../openspec/changes/unify-agent-turn-budgets-and-loop-guards/evidence/ip-07-source-ingestion-live.json",
      import.meta.url,
    ),
  );

/** 当前迁移版本从发布文件名自动发现，测试不再钉死历史编号。 */
const discoverFinalMigrationVersion = async (migrationRoot) => {
  const names = await readdir(migrationRoot, { recursive: true });
  const version = names
    .map((name) => /(?:^|[/\\])(\d{6})_[^/\\]+\.(?:ts|js|mjs|cjs)$/.exec(String(name))?.[1])
    .filter((value) => value !== undefined)
    .sort()
    .at(-1);
  if (version === undefined) throw new Error("MIGRATION_VERSION_MISSING");
  return version;
};

let finalMigrationVersion;

const sourcePolicy = () => {
  const body = structuredClone(sourceIngestionPolicyExample);
  body.budgetPolicy.modelDeploymentRef = deploymentConfig.models[0].config.deploymentRef;
  return SourceIngestionPolicyV1Schema.parse(body);
};

const catalogFor = () => {
  const policy = sourcePolicy();
  return {
    schemaVersion: 1,
    catalogRef: structuredClone(deploymentConfig.policyCatalog.catalogRef),
    purpose: deploymentConfig.purpose,
    downstreamAuthorization: {
      policyRef: ref("downstream-authorization"),
      bindings: [
        { rootBranch: "workflow.start-run", downstreamBranches: ["agent-task.start-task"] },
      ],
    },
    entries: [
      {
        schemaVersion: 1,
        projectId,
        policyType: "source-ingestion",
        policyRef: policy.policyRef,
        approval: { approvedBy: "synthetic-approver", approvedAt: "2030-01-01T00:00:00.000Z" },
        body: policy,
      },
      {
        schemaVersion: 1,
        projectId,
        policyType: "agent-harness",
        policyRef: agentHarnessPolicyExample.policyRef,
        approval: { approvedBy: "synthetic-approver", approvedAt: "2030-01-01T00:00:00.000Z" },
        body: agentHarnessPolicyExample,
      },
    ],
  };
};

const monitoringCsv = [
  "测点,日期,时刻,沉降(mm)",
  "P1,2026-02-28,08:30:00,1.5",
  "P2,2026-02-28,08:30:00,2.5",
].join("\n");
const noteMarkdown = ["# 监测说明", "", "P1 初始观测 1.5 mm"].join("\n");

let postgres;
let root;
let secrets;
let foundation;
let sessionToken;
let actorId;

const configFor = (bindings, base = root) => {
  const config = structuredClone(deploymentConfig);
  config.projectBindings = [];
  config.sourceIngestionBindings = bindings;
  config.retrievalQuality.datasets = [];
  config.localRoots.dataRoot = join(base, "data");
  config.localRoots.artifactRoot = join(base, "artifacts");
  config.policyCatalog.filePath = join(base, "catalog.json");
  Object.assign(config.database, {
    host: postgres.app.host,
    port: postgres.app.port,
    name: postgres.app.database,
    migratorRoleName: postgres.migrator.user,
    appRoleName: postgres.app.user,
    workerRoleName: postgres.worker.user,
    checkpointerRoleName: postgres.checkpointer.user,
  });
  return config;
};

const authorize = async (host, branch, invocationId) => {
  const decision = await host.access.authorize({
    invocationId,
    projectId,
    branch,
    requestedSpatialScopeRefs: [],
    requestedSourceVersionRefs: [],
    requestedAt: now(),
    invocation: { kind: "human-session", sessionToken },
  });
  if (decision.redacted) throw new Error("AUTHORIZATION_REDACTED");
  return decision.context;
};

const putOriginal = async (host, { artifactId, mediaType, bytes, authorization }) => {
  const stored = await host.artifactStore.put(
    ArtifactPutCommandV1Schema.parse({
      schemaVersion: "1",
      commandId: `put:${artifactId}`,
      idempotencyKey: `put:${artifactId}`,
      issuedAt: now(),
      projectId,
      actorId: authorization.actorId,
      authorization,
      requiredAction: "register-source-and-monitoring",
      artifactId,
      artifactKind: "content",
      purposeCode: "engineering-data.register-source-delivery",
      mediaType,
      parentArtifactRefs: [],
      evidenceReferences: [],
      additionalSpatialScopeRefs: [],
      additionalSourceAccessGrantRefs: [],
    }),
    (async function* () {
      yield bytes;
    })(),
  );
  return stored.artifactRef;
};

const readArtifact = async (host, { artifactRef, authorization }) => {
  const manifest = await host.readArtifactManifest(projectId, artifactRef);
  if (manifest === undefined) throw new Error("ARTIFACT_MANIFEST_MISSING");
  const requestId = `read:${artifactRef.reference.entityId}`;
  const handle = await host.artifactStore.open(
    ArtifactReadRequestV1Schema.parse({
      schemaVersion: "1",
      requestId,
      idempotencyKey: requestId,
      projectId,
      actorId: authorization.actorId,
      requestedAt: now(),
      artifactRef,
      authorization,
      purposeCode: manifest.purposeCode,
      requiredAction: "register-source-and-monitoring",
    }),
  );
  const chunks = [];
  for await (const chunk of handle.content) chunks.push(Buffer.from(chunk));
  await handle.completed;
  return { manifest, bytes: Buffer.concat(chunks) };
};

/** 模型父工件按原来源权限预检；隔离与真实网关共用。 */
const preflightParentArtifacts = async (request) => {
  for (const artifactRef of request.parentArtifactRefs) {
    const manifest = await foundation.readArtifactManifest(request.projectId, artifactRef);
    if (!manifest) throw new Error("PARENT_ARTIFACT_NOT_FOUND");
    assertArtifactAccess(
      manifest,
      request.projectId,
      manifest.purposeCode,
      request.requiredAction,
      request.authorization,
    );
  }
};

/** 使用真实网关；只有 HTTP 对端的模型响应由隔离 fixture 提供。 */
const createIsolatedGateway = (calls, config, artifactStore) => {
  const deployment = config.models[0].config;
  const gateway = createNetworkApiModelGateway({
    deployments: [deployment],
    artifactStore,
    credentials: { [deployment.credentialRef]: "isolated-placeholder" },
    parentArtifactPreflight: preflightParentArtifacts,
    fetchImpl: async (_url, init) => {
      const wire = JSON.parse(init.body);
      const parsed = wire.messages.map((message) => {
        try {
          return JSON.parse(message.content);
        } catch {
          return undefined;
        }
      });
      const payload = parsed.find((value) => Array.isArray(value?.sources));
      // V2 复用首次模板；工具观察只出现在后续对话里，按对话尾部的真实观察驱动脚本。
      const observations = parsed
        .filter((value) => value?.toolRef !== undefined && value?.input !== undefined)
        .reverse();
      const sourceKey = payload.sources[0].sourceKey;
      const slice = observations.find(
        (entry) => entry.input.kind === "read-source-ingestion-slice",
      );
      const catalog = observations.find(
        (entry) => entry.input.kind === "read-source-ingestion-catalog",
      );
      const cell = slice?.observation?.cells[0];
      const action = !catalog
        ? { kind: "read-source-ingestion-catalog", sourceKey }
        : !slice
          ? {
              kind: "read-source-ingestion-slice",
              sourceKey,
              tableId: catalog.observation.tables[0].tableId,
            }
          : {
              kind: "submit-ingestion-plan",
              plan: {
                schemaVersion: "1",
                documents: [
                  {
                    sourceKey,
                    documentType: "monitoring-observations",
                    evidence: [
                      {
                        kind: "cell",
                        sourceKey,
                        tableId: slice.input.tableId ?? catalog.observation.tables[0].tableId,
                        row: Array.isArray(cell) ? cell[0] : cell.row,
                        column: Array.isArray(cell) ? cell[1] : cell.column,
                      },
                    ],
                  },
                ],
                tables: [],
                issues: [],
                corrections: [],
              },
            };
      return new globalThis.Response(
        JSON.stringify({
          model: deployment.modelId,
          choices: [
            { index: 0, message: { content: JSON.stringify(action) }, finish_reason: "stop" },
          ],
          // 合成多轮用量超过旧32k/4k累计额度，不作为真实模型性能证据。
          usage: { prompt_tokens: 40_000, completion_tokens: 5_000, total_tokens: 45_000 },
        }),
        { headers: { "content-type": "application/json" } },
      );
    },
  });
  return {
    completeStructured: async (request, schema, signal) => {
      const result = await gateway.completeStructured(request, schema, signal);
      calls.push({
        action: result.value,
        observations: JSON.parse(request.messages[1].content).completedObservations,
        invocationId: request.invocationId,
      });
      return result;
    },
  };
};

/** 真实模型分支：凭据只从环境读取，不写日志、工件或报告。 */
const createLiveGateway = (config, artifactStore) => {
  const deployment = config.models[0].config;
  const apiKey = process.env.MINIMAX_CN_API_KEY;
  if (typeof apiKey !== "string" || apiKey.length === 0)
    throw new Error("MINIMAX_CN_API_KEY is required when RISKFLOW_SOURCE_INGESTION_LIVE=1");
  return createNetworkApiModelGateway({
    deployments: [deployment],
    artifactStore,
    credentials: { [deployment.credentialRef]: apiKey },
    parentArtifactPreflight: preflightParentArtifacts,
  });
};

beforeAll(async () => {
  postgres = await startPostgresFixture();
  finalMigrationVersion = await discoverFinalMigrationVersion(postgres.productionMigrationRoot);
  root = await mkdtemp(join(tmpdir(), "riskflow-source-ingestion-"));
  const config = configFor([{ projectId, policyRef: sourcePolicy().policyRef }]);
  secrets = {
    [config.database.rolePasswordSecretIds.appRoleName]: postgres.app.password,
    [config.database.rolePasswordSecretIds.workerRoleName]: postgres.worker.password,
    [config.database.rolePasswordSecretIds.checkpointerRoleName]: postgres.checkpointer.password,
    [config.auth.hmacSecretId]: Buffer.alloc(32, 1).toString("base64"),
  };
  await initializeDeploymentV1({
    config,
    migrationConnection: postgres.admin,
    migrationRoot: postgres.productionMigrationRoot,
    finalMigrationVersion,
    loginPasswords: {
      migratorRoleName: postgres.migrator.password,
      appRoleName: postgres.app.password,
      workerRoleName: postgres.worker.password,
      checkpointerRoleName: postgres.checkpointer.password,
      deploymentOperatorRoleName: "synthetic-operator-password",
    },
    checkpointerConnection: postgres.checkpointer,
    initialAdministrator: {
      loginName: "synthetic-source-admin",
      displayName: "合成资料整理验收管理员",
      password: "synthetic-source-password-initial",
    },
  });
  foundation = await createDeploymentFoundationV1({
    config,
    secrets,
    role: "api",
    finalMigrationVersion,
  });
  const login = await foundation.access.login({
    kind: "login",
    loginAttemptId: "source-ingestion-login",
    loginName: "synthetic-source-admin",
    password: "synthetic-source-password-initial",
  });
  const session = await foundation.access.changePassword({
    kind: "change-password",
    sessionToken: login.sessionToken,
    newPassword: "synthetic-source-password-changed",
  });
  sessionToken = session.sessionToken;
  actorId = session.accountRef.entityId;
  await foundation.access.executeDeploymentProjectAccess({
    sessionToken,
    command: {
      kind: "open-project",
      projectId,
      commandId: "source-ingestion-open-project",
      idempotencyKey: "source-ingestion-open-project",
      expectedVersion: "none",
      initialRiskManagerAccountId: actorId,
      includeAdministrator: true,
    },
  });
}, 180_000);

afterAll(async () => {
  await foundation?.close().catch(() => undefined);
  await postgres?.close().catch(() => undefined);
  if (root !== undefined) await rm(root, { recursive: true, force: true });
});

describe("source-ingestion 生产组合", () => {
  it("版本化 policy 按精确引用解析，缺失版本不回退最近版本", () => {
    const policy = sourcePolicy();
    expect(DEPLOYMENT_POLICY_TYPE_V1_VALUES).toContain("source-ingestion");
    const reader = createDeploymentPolicyCatalogReaderV1(catalogFor());
    const resolved = reader.resolve({
      projectId,
      policyType: "source-ingestion",
      policyRef: policy.policyRef,
    });
    expect(resolved.policyRef).toEqual(policy.policyRef);
    expect(resolved.budgetPolicy.policyRef).toEqual(policy.budgetPolicy.policyRef);
    expect(resolved.catalogToolRef).toEqual(policy.catalogToolRef);
    expect(resolved.sliceToolRef).toEqual(policy.sliceToolRef);
    expect(() =>
      reader.resolve({
        projectId,
        policyType: "source-ingestion",
        policyRef: { ...policy.policyRef, versionId: "missing-version" },
      }),
    ).toThrow();
  });

  it("无模型配置时原生 CSV 与 Markdown 仍解析出带 parents 的草稿正文", async () => {
    const base = await mkdtemp(join(tmpdir(), "riskflow-source-ingestion-nomodel-"));
    const host = await createDeploymentFoundationV1({
      config: configFor([], base),
      secrets,
      role: "api",
      finalMigrationVersion,
    });
    try {
      const workspace = createDeploymentDocumentWorkspaceV1(host, { secrets });
      const authorization = await authorize(
        host,
        "engineering-data.register-source-delivery",
        "nomodel-parse",
      );
      for (const sample of [
        { fileName: "monitoring.csv", mediaType: "text/csv", text: monitoringCsv },
        { fileName: "note.md", mediaType: "text/plain", text: noteMarkdown },
      ]) {
        const bytes = Buffer.from(sample.text, "utf8");
        const sourceArtifactRef = await putOriginal(host, {
          artifactId: `original-${sample.fileName}`,
          mediaType: sample.mediaType,
          bytes,
          authorization,
        });
        const draftBodyRef = await workspace.sourceIngestionRuntime.parseDraft({
          projectId,
          ownerId: actorId,
          batchId: `batch-${sample.fileName}`,
          itemId: "item-1",
          fileName: sample.fileName,
          mediaType: sample.mediaType,
          sourceArtifactRef,
          authorization,
          commandId: `parse-${sample.fileName}`,
        });
        const { manifest, bytes: body } = await readArtifact(host, {
          artifactRef: draftBodyRef,
          authorization,
        });
        const wrapper = SourceIngestionDraftBodyV1Schema.parse(JSON.parse(body.toString("utf8")));
        expect(wrapper.sourceArtifactRef).toEqual(sourceArtifactRef);
        expect(wrapper.parsedBody.inputBytes).toBe(bytes.byteLength);
        expect(wrapper.parsedBody.blocks.length).toBeGreaterThan(0);
        expect(wrapper.additionalParentArtifactRefs).toEqual([]);
        expect(manifest.parentArtifactRefs.map((parent) => parent.reference.entityId)).toContain(
          sourceArtifactRef.reference.entityId,
        );
      }
    } finally {
      await host.close();
      await rm(base, { recursive: true, force: true });
    }
  }, 120_000);

  it("批次解析收口后自动分析：冻结输入引用、第 7 类任务注册与 start DTO 字段", async () => {
    const config = configFor([{ projectId, policyRef: sourcePolicy().policyRef }]);
    const policies = resolveDeploymentPoliciesV1({ config, catalog: catalogFor() });
    const registry = new AgentTaskDefinitionRegistry();
    const realTasks = new PostgresAgentTaskAdapter({
      db: foundation.runtime.db,
      registry,
      transactionUnit: foundation.transactionUnit,
      authorization: foundation.access,
      artifactStore: foundation.artifactStore,
      referenceGuard: foundation.referenceGuard,
    });
    const starts = [];
    let interruptAfterCreate = false;
    const tasks = new Proxy(realTasks, {
      get(target, property) {
        const value = Reflect.get(target, property, target);
        if (typeof value !== "function") return value;
        if (property === "startTask")
          return async (command) => {
            starts.push(command);
            const result = await value.call(target, command);
            if (interruptAfterCreate && result.kind === "succeeded") {
              interruptAfterCreate = false;
              throw new Error("INTERRUPTED_AFTER_TASK_CREATE");
            }
            return result;
          };
        return value.bind(target);
      },
    });
    const workspace = createDeploymentDocumentWorkspaceV1(foundation, {
      secrets,
      policies,
      registry,
      tasks,
    });
    const batchId = "batch-auto-analysis";
    const bytes = Buffer.from(monitoringCsv, "utf8");
    await workspace.sourceImports.execute({
      projectId,
      sessionToken,
      schemaVersion: "1",
      commandId: "create-batch",
      idempotencyKey: "create-batch",
      issuedAt: now(),
      payload: {
        kind: "create-batch",
        batchId,
        files: [
          {
            itemId: "item-1",
            fileName: "monitoring.csv",
            mediaType: "text/csv",
            byteLength: bytes.byteLength,
          },
        ],
      },
    });
    await workspace.sourceImports.execute({
      projectId,
      sessionToken,
      schemaVersion: "1",
      commandId: "stage-file",
      idempotencyKey: "stage-file",
      issuedAt: now(),
      payload: {
        kind: "stage-file",
        batchId,
        itemId: "item-1",
        contentBase64: bytes.toString("base64"),
      },
    });
    const outbox = createPostgresOutbox(deploymentConnectionV1(config, secrets, "worker"));
    try {
      const claimed = await outbox.claimBatch({
        policy: config.outbox,
        leaseOwner: "source-ingestion-test",
        eventTypes: ["engineering.source-import-processing-requested.v1"],
      });
      expect(claimed.events.length).toBe(1);
      for (const event of claimed.events) {
        await workspace.sourceImports.consume(event.event);
        await outbox.acknowledge({
          eventId: event.eventId,
          leaseOwner: event.leaseOwner,
          leaseToken: event.leaseToken,
        });
      }
    } finally {
      await outbox.close();
    }
    expect(await workspace.sourceImports.runOnce()).toMatchObject({
      processed: 1,
      succeeded: 1,
      failed: 0,
    });
    const batch = await workspace.sourceImports.read({
      projectId,
      sessionToken,
      queryId: "read-batch",
      requestedAt: now(),
      payload: { kind: "batch", batchId },
    });
    const item = batch.result.batch.items[0];
    expect(item.parseStatus).toBe("succeeded");
    expect(item.parsedBodyRef).toBeDefined();
    expect(item.ingestionRef).toBeDefined();
    const workspaceId = item.ingestionRef.reference.entityId;
    const row = await foundation.runtime.db
      .selectFrom("business.source_ingestion_workspaces")
      .selectAll()
      .where("workspace_id", "=", workspaceId)
      .executeTakeFirst();
    expect(row.input_artifact_ref).toBeDefined();
    expect(row.agent_task_ref).toBeDefined();
    expect(row.status).toBe("running");
    const authorization = await authorize(
      foundation,
      "engineering-data.register-source-delivery",
      "auto-analysis-read",
    );
    const frozen = JSON.parse(
      (
        await readArtifact(foundation, {
          artifactRef: row.input_artifact_ref,
          authorization,
        })
      ).bytes.toString("utf8"),
    );
    expect(frozen.workspaceId).toBe(workspaceId);
    expect(frozen.ownerId).toBe(actorId);
    expect(frozen.policyRef).toEqual(sourcePolicy().policyRef);
    expect(frozen.sources).toHaveLength(1);
    expect(frozen.sources[0].reference.kind).toBe("draft-item");
    expect(frozen.sources[0].reference.parsedBodyRef).toEqual(item.parsedBodyRef);
    expect(registry.values().map((definition) => definition.metadata.taskType)).toContain(
      "source-ingestion",
    );
    expect(AgentTaskTypeV1Schema.options).toContain("source-ingestion");
    const definition = registry.get("source-ingestion");
    expect(definition.metadata.allowedToolRefs).toEqual([
      sourcePolicy().catalogToolRef,
      sourcePolicy().sliceToolRef,
    ]);
    expect(definition.metadata.resultFamilies).toEqual(["content-artifact"]);
    expect(starts).toHaveLength(1);
    const start = starts[0];
    expect(Object.keys(start.payload).sort()).toEqual(
      [
        "budgetPolicyRef",
        "frozenInputRef",
        "incrementSchemaRef",
        "modelDeploymentRef",
        "parentRunRef",
        "promptTemplateRef",
        "taskType",
        "toolPolicyRef",
        "triggerMode",
        "validationPolicyRef",
      ].sort(),
    );
    expect(start.payload.taskType).toBe("source-ingestion");
    expect(start.payload.triggerMode).toBe("embedded");
    expect(start.payload.frozenInputRef).toEqual(row.input_artifact_ref);
    expect(start.payload.budgetPolicyRef).toEqual(sourcePolicy().budgetPolicy.policyRef);
    expect(start.payload.toolPolicyRef).toEqual(sourcePolicy().toolPolicyRef);

    const request = {
      projectId,
      sessionToken,
      schemaVersion: "1",
      commandId: "analyze-interrupted",
      idempotencyKey: "analyze-interrupted",
      issuedAt: now(),
      payload: {
        kind: "analyze",
        workspaceId: "workspace-interrupted",
        sources: [
          { kind: "draft-item", batchId, itemId: item.itemId, parsedBodyRef: item.parsedBodyRef },
        ],
        relatedSources: [],
      },
    };
    interruptAfterCreate = true;
    await expect(workspace.sourceIngestion.execute(request)).rejects.toThrow(
      "INTERRUPTED_AFTER_TASK_CREATE",
    );
    await Promise.all([
      workspace.sourceIngestion.execute(request),
      workspace.sourceIngestion.runOnce(),
    ]);
    const recovered = await workspace.sourceIngestion.read({
      projectId,
      sessionToken,
      queryId: "read-recovered",
      requestedAt: now(),
      payload: { kind: "workspace", workspaceId: request.payload.workspaceId },
    });
    expect(recovered.result.workspace.status).toBe("running");
    expect(starts).toHaveLength(2);
  }, 120_000);

  it("统一 Runner 经真实网关序列化预算检查完成资料整理", async () => {
    const config = configFor([{ projectId, policyRef: sourcePolicy().policyRef }]);
    const policies = resolveDeploymentPoliciesV1({ config, catalog: catalogFor() });
    const registry = new AgentTaskDefinitionRegistry();
    const realTasks = new PostgresAgentTaskAdapter({
      db: foundation.runtime.db,
      registry,
      transactionUnit: foundation.transactionUnit,
      authorization: foundation.access,
      artifactStore: foundation.artifactStore,
      referenceGuard: foundation.referenceGuard,
    });
    const workspace = createDeploymentDocumentWorkspaceV1(foundation, {
      secrets,
      policies,
      registry,
      tasks: realTasks,
    });
    const batchId = "batch-runner-plan";
    const lines = monitoringCsv.split("\n");
    const bytes = Buffer.from(
      [
        lines[0] + ",说明",
        ...lines.slice(1).map((line) => line + "," + "现场记录".repeat(3_000)),
      ].join("\n"),
      "utf8",
    );
    await workspace.sourceImports.execute({
      projectId,
      sessionToken,
      schemaVersion: "1",
      commandId: "create-batch-runner",
      idempotencyKey: "create-batch-runner",
      issuedAt: now(),
      payload: {
        kind: "create-batch",
        batchId,
        files: [
          {
            itemId: "item-1",
            fileName: "monitoring.csv",
            mediaType: "text/csv",
            byteLength: bytes.byteLength,
          },
        ],
      },
    });
    await workspace.sourceImports.execute({
      projectId,
      sessionToken,
      schemaVersion: "1",
      commandId: "stage-file-runner",
      idempotencyKey: "stage-file-runner",
      issuedAt: now(),
      payload: {
        kind: "stage-file",
        batchId,
        itemId: "item-1",
        contentBase64: bytes.toString("base64"),
      },
    });
    const outbox = createPostgresOutbox(deploymentConnectionV1(config, secrets, "worker"));
    try {
      const claimed = await outbox.claimBatch({
        policy: config.outbox,
        leaseOwner: "source-ingestion-runner",
        eventTypes: ["engineering.source-import-processing-requested.v1"],
      });
      for (const event of claimed.events) {
        await workspace.sourceImports.consume(event.event);
        await outbox.acknowledge({
          eventId: event.eventId,
          leaseOwner: event.leaseOwner,
          leaseToken: event.leaseToken,
        });
      }
    } finally {
      await outbox.close();
    }
    expect(await workspace.sourceImports.runOnce()).toMatchObject({ succeeded: 1 });
    const batch = await workspace.sourceImports.read({
      projectId,
      sessionToken,
      queryId: "read-batch-runner",
      requestedAt: now(),
      payload: { kind: "batch", batchId },
    });
    const workspaceId = batch.result.batch.items[0].ingestionRef.reference.entityId;
    const row = await foundation.runtime.db
      .selectFrom("business.source_ingestion_workspaces")
      .selectAll()
      .where("workspace_id", "=", workspaceId)
      .executeTakeFirst();
    const taskRef = row.agent_task_ref;
    const calls = [];
    const runner = createAgentRuntimeRunner({
      store: realTasks,
      registry,
      workerId: config.instanceId,
      leaseDurationMs: config.worker.leaseTimeoutMs,
      maxConcurrentTasks: 1,
      modelGateway: live
        ? createLiveGateway(config, foundation.artifactStore)
        : createIsolatedGateway(calls, config, foundation.artifactStore),
      artifactStore: foundation.artifactStore,
      readToolObservation: createDeploymentToolObservationReaderV1(foundation),
      resolveHarnessPolicy: (reference) => policies.reader.resolveHarnessPolicy(reference),
      modelContextLimits: createDeploymentModelContextLimitsV1(config),
      ...workspace.sourceIngestionRuntime.modelStep,
      persistArtifact: (input) => workspace.sourceIngestion.persistAgentArtifact(input),
    });
    // 共享任务队列可能先消费同文件其它 case 留下的 pending 任务；按本任务 actionId 前缀分组。
    const taskPrefix = `${taskRef.reference.entityId}:action:`;
    for (let round = 0; round < (live ? 8 : 5); round += 1) {
      await runner.runOnce();
      const current = await realTasks.getTask(taskRef);
      if (current?.state.status === "completed") break;
    }
    const taskCalls = calls.filter((call) => call.invocationId.startsWith(taskPrefix));
    const task = await realTasks.getTask(taskRef);
    if (live) {
      // 证据只留引用、turn/loop 与计数；不含提示词、模型响应正文或思维链。
      const actions = await foundation.runtime.db
        .selectFrom("business.agent_task_actions")
        .select([
          "action_id",
          "sequence",
          "turn_number",
          "loop_number",
          "action_type",
          "status",
          "result_ref",
          "result_artifact_ref",
          "usage",
          "error_code",
        ])
        .where("agent_task_id", "=", taskRef.reference.entityId)
        .orderBy("sequence", "asc")
        .execute();
      const candidates = await foundation.runtime.db
        .selectFrom("business.agent_task_candidates")
        .select([
          "candidate_version",
          "parent_candidate_version",
          "candidate_artifact_ref",
          "increment_artifact_ref",
          "validation",
          "result_ref",
          "disposition",
          "rejection_class",
        ])
        .where("agent_task_id", "=", taskRef.reference.entityId)
        .orderBy("candidate_version", "asc")
        .execute();
      await mkdir(dirname(liveReportPath), { recursive: true });
      await writeFile(
        liveReportPath,
        `${JSON.stringify(
          {
            schemaVersion: "1",
            scenario: "source-ingestion-v2-live",
            modelVersionRef: config.models[0].config.modelVersionRef,
            recordedAt: now(),
            status: task.state.status,
            taskRef: task.envelope.agentTaskRef,
            policy: task.budgetPolicy,
            ledger: task.budgetLedger,
            execution: task.execution ?? null,
            actions,
            candidates,
            resultRef: task.state.resultRef,
            error: task.state.error,
          },
          null,
          2,
        )}\n`,
        "utf8",
      );
    }
    expect(task.state.status, JSON.stringify(task.state.error)).toBe("completed");
    expect(task.budgetPolicy.schemaVersion).toBe("2");
    expect(task.budgetLedger.schemaVersion).toBe("2");
    expect(task.budgetLedger.startedTurns).toBeGreaterThanOrEqual(1);
    expect(task.budgetLedger.usedWeightedTokens).toBeGreaterThan(0);
    expect(task.state.resultRef.incrementRef.kind).toBe("content-artifact");
    if (!live) {
      // 隔离网关每次固定 40k 输入 / 5k 输出，按真实调用次数核对 V2 累计量。
      expect(task.budgetLedger.used.modelInvocations).toBe(taskCalls.length);
      expect(task.budgetLedger.used.inputTokens).toBe(taskCalls.length * 40_000);
      expect(task.budgetLedger.used.outputTokens).toBe(taskCalls.length * 5_000);
      expect(task.budgetLedger.used.contextTokens).toBe(taskCalls.length * 45_000);
      expect(task.budgetLedger.usedWeightedTokens).toBe(taskCalls.length * 60_000);
      expect(taskCalls.at(-1).action.kind).toBe("submit-ingestion-plan");
      const catalog = taskCalls
        .at(-1)
        .observations.find((observation) => observation.kind === "read-source-ingestion-catalog");
      expect(catalog.observation.tables[0].rowCount).toBeGreaterThan(1);
      const slice = taskCalls
        .at(-1)
        .observations.find((observation) => observation.kind === "read-source-ingestion-slice");
      expect(
        slice.observation.cells.map((cell) => (Array.isArray(cell) ? cell[2] : cell.text)),
      ).toContain("P1");
    }
    const view = await workspace.sourceIngestion.read({
      projectId,
      sessionToken,
      queryId: "read-workspace-runner",
      requestedAt: now(),
      payload: { kind: "workspace", workspaceId },
    });
    if (!live) {
      expect(view.result.workspace.status).toBe("review");
      expect(view.result.workspace.plan.documents[0].documentType).toBe("monitoring-observations");
      expect(view.result.workspace.plan.documents[0].evidence[0].kind).toBe("cell");
    }
    const api = await createDeploymentApiV1({
      config,
      secrets,
      policies,
      finalMigrationVersion,
    });
    try {
      const response = await api.app.inject({
        method: "POST",
        url: `/api/v1/projects/${projectId}/queries/agent-task.read`,
        headers: { origin: config.publicOrigin, cookie: `${HTTP_COOKIE_NAME_V1}=${sessionToken}` },
        payload: {
          schemaVersion: "1",
          queryId: "read-basic-agent-list",
          requestedAt: now(),
          requestedSpatialScopeRefs: [],
          requestedSourceVersionRefs: [],
          payload: { kind: "list", pageSize: 25 },
        },
      });
      expect(response.statusCode, response.body).toBe(200);
      expect(
        response.json().result.items.map((item) => item.agentTaskRef.reference.entityId),
      ).toContain(taskRef.reference.entityId);
    } finally {
      await api.close();
    }
  }, 180_000);
});
