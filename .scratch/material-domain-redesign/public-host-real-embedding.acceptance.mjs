import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createDeploymentProjectRulesV1 } from "/home/joshua/Workspace/Code/JavaScript/RiskFlow/scripts/deployment/composition/project-rules.mjs";
import { createDeploymentMaterialsV1 } from "/home/joshua/Workspace/Code/JavaScript/RiskFlow/scripts/deployment/composition/materials.mjs";
import {
  createDeploymentCheckpointValidatorV1,
  createDeploymentAuthorizedArtifactStoreV1,
  createDeploymentAuthorizedModelGatewayV1,
  createDeploymentAuthorizationScopeV1,
  createDeploymentRetrievalQualityGateV1,
} from "/home/joshua/Workspace/Code/JavaScript/RiskFlow/scripts/deployment/start.mjs";
import { VersionedHybridRetrievalProjectionHandler } from "/home/joshua/Workspace/Code/JavaScript/RiskFlow/apps/worker/dist/index.js";
import {
  PostgresRetrievalAdapter,
  QdrantRetrievalProjection,
} from "/home/joshua/Workspace/Code/JavaScript/RiskFlow/packages/adapters/dist/retrieval/index.js";
import { createPostgresIdempotentConsumer } from "/home/joshua/Workspace/Code/JavaScript/RiskFlow/packages/adapters/dist/postgres/index.js";
import { startQdrantRetrievalFixture } from "/home/joshua/Workspace/Code/JavaScript/RiskFlow/packages/adapters/test/retrieval/qdrant-container.ts";
import {
  retrievalAcceptancePolicy,
  loadRetrievalAcceptancePolicy,
} from "/home/joshua/Workspace/Code/JavaScript/RiskFlow/packages/adapters/test/retrieval/fixture.ts";
import { retrievalGenerationRefForV2 } from "/home/joshua/Workspace/Code/JavaScript/RiskFlow/packages/core/dist/retrieval/index.js";
import { startProjectRuleFixture } from "/home/joshua/Workspace/Code/JavaScript/RiskFlow/packages/adapters/test/project-rules/fixture.ts";
import {
  createPostgresCheckpointer,
  createPostgresTransactionUnit,
} from "/home/joshua/Workspace/Code/JavaScript/RiskFlow/packages/adapters/dist/postgres/index.js";
import { createPostgresArtifactReferenceGuard } from "/home/joshua/Workspace/Code/JavaScript/RiskFlow/packages/adapters/dist/artifacts/index.js";
import { createPostgresWorkflowAdapter } from "/home/joshua/Workspace/Code/JavaScript/RiskFlow/packages/adapters/dist/workflow/index.js";
import { AgentTaskDefinitionRegistry } from "/home/joshua/Workspace/Code/JavaScript/RiskFlow/packages/core/dist/agent-runtime/index.js";
import { RuleCompilationCommandV1Schema } from "/home/joshua/Workspace/Code/JavaScript/RiskFlow/packages/contracts/dist/project-rules/index.js";
import { StartWorkflowRunCommandV1Schema } from "/home/joshua/Workspace/Code/JavaScript/RiskFlow/packages/contracts/dist/ports/index.js";
import { DEFAULT_DOCUMENT_CONVERSION_RESOURCE_POLICY_V1 } from "/home/joshua/Workspace/Code/JavaScript/RiskFlow/packages/adapters/dist/engineering-data/document-conversion/index.js";

const ref = (entityId, versionId = "1") => ({ entityId, versionId });

describe("工程规则正式部署组合", () => {
  let f;
  let checkpointer;
  beforeAll(async () => {
    f = await startProjectRuleFixture();
  }, 120_000);
  afterAll(async () => {
    await checkpointer?.end();
    await f?.close();
  });

  it("无工程绑定及模型策略仍可维护公共目录、读取原件和完成人工发布", async () => {
    const db = f.fixture.runtime.db;
    const projectsBefore = await db
      .selectFrom("business.engineering_projects")
      .selectAll()
      .execute();
    const runsBefore = await db.selectFrom("business.workflow_graph_results").selectAll().execute();
    const transactionUnit = createPostgresTransactionUnit(f.fixture.runtime);
    const authenticatedArtifacts = createDeploymentAuthorizedArtifactStoreV1({
      access: f.materialAccess,
      store: {
        put: f.fixture.artifactStore.put.bind(f.fixture.artifactStore),
        open: f.fixture.artifactStore.open.bind(f.fixture.artifactStore),
        readManifest: f.fixture.artifactRegistry.readManifest.bind(f.fixture.artifactRegistry),
      },
    });
    const materials = createDeploymentMaterialsV1({
      foundation: {
        config: {
          projectBindings: [],
          documentConversion: {
            resourcePolicy: DEFAULT_DOCUMENT_CONVERSION_RESOURCE_POLICY_V1,
            converterDeploymentRef: ref("synthetic-native-parser"),
            mineru: null,
          },
        },
        runtime: f.fixture.runtime,
        access: f.materialAccess,
        transactionUnit,
        artifactStore: authenticatedArtifacts,
        referenceGuard: createPostgresArtifactReferenceGuard({
          db,
          pool: f.fixture.runtime.pool,
          transactionUnit,
        }),
        readArtifactManifest: f.fixture.artifactRegistry.readManifest.bind(
          f.fixture.artifactRegistry,
        ),
      },
      now: () => new Date("2030-01-01T00:01:00.000Z"),
    });
    const principal = { actorId: f.world.uploaderId };
    const id = "synthetic-basic-material";
    const command = {
      schemaVersion: "1",
      commandId: id,
      idempotencyKey: id,
      issuedAt: "2030-01-01T00:00:00.000Z",
      action: {
        kind: "create-material",
        materialId: id,
        category: "reference",
        fileName: "参考.txt",
      },
    };
    const request = { principal, ownerScope: { kind: "system" }, command };
    const created = await materials.catalog.execute(request);
    expect(await materials.catalog.execute(request)).toEqual({ ...created, replayed: true });
    const page = await materials.catalogReader.read({
      principal,
      ownerScope: { kind: "system" },
      invocationId: `${id}:list`,
      query: { category: "reference", limit: 50 },
    });
    expect(page.items.find((entry) => entry.item.materialId === id)?.metadata.name).toBe(
      "参考.txt",
    );
    const source = f.materialSources.standard;
    const opened = await materials.artifacts.openOriginal({
      principal,
      invocationId: `${id}:read`,
      originalRef: source.originalRef,
    });
    const bytes = [];
    for await (const chunk of opened.artifact.content) bytes.push(chunk);
    await opened.artifact.completed;
    expect(Buffer.concat(bytes).byteLength).toBeGreaterThan(0);
    const item = await materials.store.readItem(source.materialId);
    const parsed = await materials.conversion.convert({
      principal,
      requestId: `${id}:parse`,
      originalRef: source.originalRef,
    });
    expect(parsed).toMatchObject({ status: "succeeded", originalRef: source.originalRef });
    const parsedRead = await materials.artifacts.readParsedDocument({
      principal,
      invocationId: `${id}:parsed-read`,
      originalRef: source.originalRef,
      parseResultRef: parsed.parseResultRef,
    });
    expect(parsedRead.document.schemaVersion).toBe("2");
    const publication = await materials.publication.execute({
      principal,
      command: {
        ...command,
        commandId: `${id}:publish`,
        idempotencyKey: `${id}:publish`,
        issuedAt: "2030-01-01T00:01:00.000Z",
        action: {
          kind: "publish",
          materialId: source.materialId,
          expectedRevision: item.revision,
          originalRef: source.originalRef,
          parseResultRef: parsed.parseResultRef,
          visibility: { kind: "library-shared" },
        },
      },
    });
    expect(await materials.publications.readPublication(publication.resultRef)).toMatchObject({
      status: "published",
      originalRef: source.originalRef,
      approval: { kind: "user-confirmed" },
    });
    const indexedSource = await materials.retrievalSource.readExact({
      publicationRef: publication.resultRef,
      principal,
      invocationId: `${id}:retrieval-source`,
      policy: { memberLimit: 256, memberByteLimit: 8192 },
    });
    expect(indexedSource.members.length).toBeGreaterThan(0);
    expect(indexedSource.members.every((member) => member.source.kind === "material-text")).toBe(
      true,
    );
    // 真实 PG/C04/C06/Qdrant 宿主链；Embedding 固定向量仅验证接线，不代表真实模型质量。
    const qdrant = await startQdrantRetrievalFixture();
    const logRoot = await mkdtemp(join(tmpdir(), "riskflow-public-quality-"));
    const consumer = createPostgresIdempotentConsumer(f.fixture.postgres.worker);
    try {
      const acceptance = { ...loadRetrievalAcceptancePolicy(),
        acceptancePolicyRef: ref("synthetic-public-host-acceptance"),
        datasetRef: ref("synthetic-public-host-dataset"), warmupRuns: 5, measuredRuns: 20 };
      const policy = { ...retrievalAcceptancePolicy(), acceptancePolicyRef: acceptance.acceptancePolicyRef,
 modelDeploymentRef: ref('qwen3-embedding-4b-host', 'df5bd2e3c74cd8d069d21dc038f1b359fcdc9458fce1c99bd43c9eb1518ff907'),
 dense:{vectorName:'dense',dimensions:2560,distance:'cosine'},embeddingTimeoutMs:60000,
 queryInstruction:'synthetic-public-query' };
      const benchmarkQuery = "合成公共标准条款";
      const relevantMembers = indexedSource.members.filter((member) => member.text.includes(benchmarkQuery));
      expect(relevantMembers.length).toBeGreaterThan(0);
      const budgetPolicyRef = ref("synthetic-public-embedding-budget");
      const modelRequests = [];
      const deployment = {
 schemaVersion:'1',protocol:'ollama-embed',deploymentRef:policy.modelDeploymentRef,
 serviceContractRef:ref('ollama-contract','0.34.1'),modelVersionRef:policy.modelDeploymentRef,
 baseUrl:'http://127.0.0.1:11434',modelId:'qwen3-embedding:4b',capabilities:['embed'],
 contextWindowTokens:40960,embeddingDimensions:2560,expectedServerVersion:'0.34.1',
 expectedModelDigest:'df5bd2e3c74cd8d069d21dc038f1b359fcdc9458fce1c99bd43c9eb1518ff907',
 requestTimeoutMs:60000,streamIdleTimeoutMs:10000,maxResponseBytes:1048576,maxInputBytes:65536,maxBatchItems:16,
 inputTokenUpperBoundPolicy:{maxTokensPerInputByte:1,requestOverheadTokens:128} };
 const actualGateway=createNetworkApiModelGateway({ deployments:[deployment],artifactStore:authenticatedArtifacts,
 parentArtifactPreflight:async(request)=>{for(const artifactRef of request.parentArtifactRefs){
 const manifest=await f.fixture.artifactRegistry.readManifest(request.projectId,artifactRef);
 assertArtifactAccess(manifest,request.projectId,manifest.purposeCode,request.requiredCapability,
 request.authorization,request.materialAccessDecisions??[]);}} });
 const modelReceipts=[];
 const modelGateway=createDeploymentAuthorizedModelGatewayV1({access:f.materialAccess,
 gateway:{async embed(request,signal){modelRequests.push(request);const result=await actualGateway.embed(request,signal);
 modelReceipts.push(result);return result;}}});
      const generationStore = new PostgresRetrievalAdapter({ db, transactionUnit });
      const projection = new QdrantRetrievalProjection({ baseUrl: qdrant.baseUrl });
      const gate = createDeploymentRetrievalQualityGateV1({
        foundation: {
          config: {
            instanceId: "synthetic-public-host",
            releaseId: "synthetic",
            configRef: ref("synthetic-public-host"),
            projectBindings: [],
            localRoots: { logRoot },
            qdrant: { baseUrl: qdrant.baseUrl },
            retrievalQuality: { timeoutMs: 180_000, containerRuntime: "testcontainers" },
          },
          runtime: f.fixture.runtime,
          transactionUnit,
          access: f.materialAccess,
        },
        policies: { publicRetrieval: { policy, acceptance, budgetPolicyRef } },
        datasets: [
          {
            schemaVersion: "2",
            ownerScope: { kind: "system" },
            datasetRef: acceptance.datasetRef,
            sources: [indexedSource.source],
            syntheticSample: true,
            sampleNotice: "合成样本、待甲方复核",
            queries: [
              {
                queryId: "public-source",
                queryText: benchmarkQuery,
                relevance: relevantMembers.map((member) => ({ source: member.source, grade: 3 })),
              },
            ],
          },
        ],
        modelGateway,
        materials,
      });
      const unused = () => {
        throw new Error("public index must not use project sources");
      };
      const handler = new VersionedHybridRetrievalProjectionHandler({
        idempotentConsumer: consumer,
        sourceFacts: { readExact: unused },
        modelGateway,
        generationStore,
        projection,
        policyProvider: { resolveExact: unused },
        qualityGate: gate,
        artifactStore: authenticatedArtifacts,
        authorize: unused,
        budgetPolicyRef,
        shared: {
          generationStore,
          projection,
          materials: materials.retrievalSource,
          artifactStore: authenticatedArtifacts,
          budgetPolicyRef,
          resolveMaterialPolicy: async () => policy,
          authorize: async ({ authorizationContextRef }) => {
            const registered =
              await f.materialAccess.readMaterialAccessDecision(authorizationContextRef);
            expect(
              await f.materialAccess.verifyMaterialAccessDecision(registered, "synthetic-index"),
            ).toBe(true);
            return registered.context;
          },
        },
      });
      const { rows } = await f.fixture.postgres.adminPool.query(
        "SELECT event_json FROM outbox.events WHERE project_id = $1", ["riskflow-system"],
      );
      const event = rows
        .map((row) => row.event_json)
        .find(
          (event) =>
            event.eventType === "materials.material-index-requested.v1" &&
            event.payload.publicationRef.reference.entityId ===
              publication.resultRef.reference.entityId &&
            event.payload.publicationRef.reference.versionId ===
              publication.resultRef.reference.versionId,
        );
      expect(event).toBeDefined();
      const scope = createDeploymentAuthorizationScopeV1({ access: f.materialAccess });
      const outcome = await scope.runEvent(event, () => handler.handle(event));
      expect(outcome, JSON.stringify(outcome)).toMatchObject({ kind: "projected" });
      const generationRef = retrievalGenerationRefForV2({
        source: indexedSource.source,
        policyRef: policy.policyRef,
        modelDeploymentRef: policy.modelDeploymentRef,
        projectionCompatibilityRef: policy.projectionCompatibilityRef,
      });
      expect(await generationStore.readGenerationStatus(generationRef)).toBe("active");
      const files = await readdir(join(logRoot, "retrieval-quality"));
      expect(files).toHaveLength(1);
      const saved = JSON.parse(
        await readFile(join(logRoot, "retrieval-quality", files[0]), "utf8"),
      );
      expect(saved).toMatchObject({
        report: { overall: "passed" },
        qualityContext: {
          schemaVersion: "2",
          policyRef: policy.policyRef,
          datasetRef: acceptance.datasetRef,
          generationRefs: [generationRef],
          serviceVersion: qdrant.serviceVersion,
        },
      });
      await writeFile("/home/joshua/Workspace/Code/JavaScript/RiskFlow/.scratch/material-domain-redesign/public-host-real-embedding-evidence.json",JSON.stringify({recordedAt:new Date().toISOString(),syntheticSample:true,sampleNotice:'合成样本、待甲方复核',deployment,report:saved,modelReceipts},null,2));
      expect(modelRequests.length).toBeGreaterThan(1);
      expect(modelRequests.filter((request) => request.texts.includes(indexedSource.members[0].text))).toHaveLength(1);
      expect(
        modelRequests.every(
          (request) =>
            request.projectId === "riskflow-system" &&
            request.budgetPolicyRef.entityId === budgetPolicyRef.entityId &&
            request.materialAccessDecisions.length > 0,
        ),
      ).toBe(true);
      const calls = modelRequests.length;
      expect(await scope.runEvent(event, () => handler.handle(event))).toMatchObject({
        consumer: { replayed: true },
      });
      expect(modelRequests).toHaveLength(calls);
    } finally {
      await consumer.close();
      await qdrant.stop();
      await rm(logRoot, { recursive: true, force: true });
    }
    expect(await db.selectFrom("business.engineering_projects").selectAll().execute()).toEqual(
      projectsBefore,
    );
    expect(await db.selectFrom("business.workflow_graph_results").selectAll().execute()).toEqual(
      runsBefore,
    );
  });

  it("未配置编制策略时不登记空任务", () => {
    const registry = new AgentTaskDefinitionRegistry();
    expect(
      createDeploymentProjectRulesV1({
        foundation: { config: { projectBindings: [] }, runtime: {} },
        registry,
        policies: { resolveProject: vi.fn() },
      }),
    ).toEqual({ ready: false });
    expect(registry.has("project-rule-compilation")).toBe(false);
  });

  it("真实PostgreSQL编制等待可收口失败，重投沿用同一任务和预算", async () => {
    const policy = {
      policyRef: ref("synthetic-compilation-policy"),
      graphVersion: ref("synthetic-compilation-graph"),
      definitionRef: ref("synthetic-compilation-definition"),
      incrementSchemaRef: ref("synthetic-compilation-increments"),
      validationPolicyRef: ref("synthetic-compilation-validation"),
      catalogToolRef: ref("synthetic-compilation-catalog-tool"),
      sourceToolRef: ref("synthetic-compilation-source-tool"),
      budgetPolicy: {
        schemaVersion: "2",
        policyRef: ref("synthetic-compilation-budget"),
        modelDeploymentRef: ref("synthetic-compilation-model"),
        promptTemplateRef: ref("synthetic-compilation-prompt"),
        toolPolicyRef: ref("synthetic-compilation-tools"),
        harnessPolicyRef: ref("synthetic-compilation-harness"),
        maxTurns: 2,
        maxWeightedTokens: 524288,
        outputTokenWeight: 4,
        maxCandidates: 2,
        maxObjects: 16,
        maxTransientRetries: 0,
        maxConcurrentActions: 1,
        maxWallClockMs: 600000,
      },
    };
    const policies = {
      resolveProject: () => ({
        binding: { graphVersions: {} },
        policies: { "project-rule-compilation": policy },
      }),
    };
    checkpointer = createPostgresCheckpointer({
      ...f.fixture.postgres.checkpointer,
      validateState: createDeploymentCheckpointValidatorV1({ policies }),
    });
    await checkpointer.setup();
    const registry = new AgentTaskDefinitionRegistry();
    const { PostgresAgentTaskAdapter } =
      await import("/home/joshua/Workspace/Code/JavaScript/RiskFlow/packages/adapters/dist/agent-runtime/index.js");
    const transactionUnit = createPostgresTransactionUnit(f.fixture.runtime);
    const referenceGuard = createPostgresArtifactReferenceGuard({
      db: f.fixture.runtime.db,
      pool: f.fixture.runtime.pool,
      transactionUnit,
    });
    const workflow = createPostgresWorkflowAdapter({
      db: f.fixture.runtime.db,
      transactionUnit,
      artifactStore: f.fixture.artifactStore,
      authorization: f.fixture.access,
    });
    const tasks = new PostgresAgentTaskAdapter({
      db: f.fixture.runtime.db,
      registry,
      transactionUnit,
      artifactStore: f.fixture.artifactStore,
      referenceGuard,
      authorization: f.fixture.access,
    });
    const authorize = ({ invocationId, branch }) =>
      f.world.authorizeBranch(invocationId, branch, []);
    const composition = createDeploymentProjectRulesV1({
      foundation: {
        config: { projectBindings: [{ projectId: f.world.projectId }] },
        runtime: f.fixture.runtime,
        access: f.fixture.access,
        transactionUnit,
        artifactStore: f.fixture.artifactStore,
        referenceGuard,
        checkpointer,
        readArtifactManifest: f.fixture.artifactRegistry.readManifest.bind(
          f.fixture.artifactRegistry,
        ),
        authorizationScope: {
          authorizeDownstream: authorize,
          authorizeCurrent: authorize,
          run: async (_source, operation) => operation(),
        },
      },
      policies,
      registry,
      tasks,
      workflowAdapter: workflow,
      review: {},
      scoring: { bindCompilation: vi.fn() },
    });
    const now = "2030-01-01T00:00:00.000Z";
    const id = "synthetic-deployment-compilation-session";
    const manifestRef = await f.put(id, "knowledge-modeling.project-rule-manifest", f.manifest);
    await composition.store.mutate({
      projectId: f.world.projectId,
      command: RuleCompilationCommandV1Schema.parse({
        schemaVersion: "1",
        commandId: id,
        idempotencyKey: id,
        issuedAt: now,
        action: { kind: "create-session", manifest: f.manifest },
      }),
      authorization: await authorize({
        invocationId: id,
        branch: "knowledge-modeling.submit-revision",
      }),
      artifactRef: manifestRef,
    });
    const commandId = `${id}:compile`;
    const command = StartWorkflowRunCommandV1Schema.parse({
      kind: "start-run",
      projectId: f.world.projectId,
      actorId: f.world.uploaderId,
      commandId,
      idempotencyKey: commandId,
      issuedAt: now,
      authorization: await authorize({ invocationId: commandId, branch: "workflow.start-run" }),
      payload: {
        entryMode: "project-rule-compilation",
        graphVersion: policy.graphVersion,
        retryPolicyRef: ref("synthetic-retry"),
        compilationSessionRef: { kind: "rule-compilation-session", reference: ref(id) },
        expectedRevision: 1,
        projectRevisionRef: f.manifest.projectRevisionRef,
        inputManifestRef: manifestRef,
        feedbackRefs: [],
        userRequest: "请编制合成工程规则",
      },
    });
    const started = await composition.workflowPort.startRun(command);
    expect(started.kind).toBe("waiting");
    const runRef = started.workflowRunRef;
    const readId = `${id}:run-read`;
    const state = await workflow.registrationStore.readLatestRunState({
      projectId: f.world.projectId,
      runId: runRef.reference.entityId,
      actorId: f.world.uploaderId,
      requestedAt: now,
      invocationId: readId,
      authorization: await authorize({ invocationId: readId, branch: "workflow.start-run" }),
    });
    expect(state.state).toMatchObject({
      status: "waiting",
      stage: "authoring",
      entryMode: "project-rule-compilation",
      lastWaitingRef: { kind: "agent-task" },
    });
    const waits = await workflow.listProjectRuleCompilationWaits({});
    expect(waits).toEqual([
      {
        projectId: f.world.projectId,
        runId: runRef.reference.entityId,
        agentTaskRef: state.state.lastWaitingRef.agentTaskRef,
      },
    ]);
    const before = await tasks.getTask(waits[0].agentTaskRef);
    expect(await composition.workflowPort.startRun(command)).toMatchObject({ kind: "waiting" });
    expect(await tasks.getTask(waits[0].agentTaskRef)).toEqual(before);
    expect(await workflow.listProjectRuleCompilationWaits({ afterRunId: waits[0].runId })).toEqual(
      [],
    );
    expect(() =>
      composition.workflowPort.startRun({
        ...command,
        payload: { ...command.payload, graphVersion: ref("other-graph") },
      }),
    ).toThrow(TypeError);
    const claim = await tasks.claim({
      workerId: "synthetic-compilation-worker",
      leaseDurationMs: 600000,
      now: new Date().toISOString(),
    });
    expect(claim.task.envelope.agentTaskRef).toEqual(waits[0].agentTaskRef);
    const history = {
      sequence: 1,
      turnNumber: 1,
      loopNumber: 1,
      required: false,
      message: { role: "assistant", content: "合成历史：已核实支护条款，等待用户补充" },
    };
    const transcriptRef = await f.put(`${id}:history`, "agent-transcript", { entry: history });
    await tasks.saveExecution({
      taskRef: waits[0].agentTaskRef,
      workerId: claim.workerId,
      leaseToken: claim.leaseToken,
      execution: {
        turnNumber: 1,
        loopNumber: 1,
        phase: "awaiting-model",
        lastTranscriptSequence: 1,
        guardState: { interactions: [] },
      },
      entries: [
        {
          sequence: 1,
          turnNumber: 1,
          loopNumber: 1,
          kind: "assistant",
          contentArtifactRef: transcriptRef,
        },
      ],
      expectedSequence: 0,
      now: new Date().toISOString(),
    });
    await tasks.failTask({
      taskRef: waits[0].agentTaskRef,
      workerId: claim.workerId,
      leaseToken: claim.leaseToken,
      error: {
        schemaVersion: "1",
        code: "AGENT_BUDGET_EXHAUSTED",
        category: "budget",
        retryable: false,
        stage: "synthetic-compilation",
        occurredAt: new Date().toISOString(),
      },
      now: new Date().toISOString(),
    });
    const failedTask = await tasks.getTask(waits[0].agentTaskRef);
    await composition.settle();
    await composition.settle();
    expect(await tasks.getTask(waits[0].agentTaskRef)).toEqual(failedTask);
    expect(await workflow.listProjectRuleCompilationWaits({})).toEqual([]);
    const failedState = await workflow.registrationStore.readLatestRunState({
      projectId: f.world.projectId,
      runId: runRef.reference.entityId,
      actorId: f.world.uploaderId,
      requestedAt: now,
      invocationId: readId,
      authorization: await authorize({ invocationId: readId, branch: "workflow.start-run" }),
    });
    expect(failedState.state.status).toBe("terminal-failure");
    const nextCommandId = `${commandId}:user-revision`;
    const nextCommand = {
      ...command,
      commandId: nextCommandId,
      idempotencyKey: nextCommandId,
      authorization: await authorize({ invocationId: nextCommandId, branch: "workflow.start-run" }),
      payload: {
        ...command.payload,
        expectedRevision: 2,
        compilationSessionRef: { kind: "rule-compilation-session", reference: ref(id, "2") },
        userRequest: "请按新的用户意见继续修订",
      },
    };
    const nextStart = await composition.workflowPort.startRun(nextCommand);
    expect(nextStart.kind).toBe("waiting");
    const nextTask = await tasks.getTask(nextStart.waiting.agentTaskRef);
    const frozen = await composition.composition.loadFrozenInput(nextTask);
    expect(frozen.previousTaskRef).toEqual(waits[0].agentTaskRef);
    const rendered = await composition.modelStep.renderModelStep(
      nextTask,
      registry.get("project-rule-compilation"),
    );
    expect(rendered.initialContext).toEqual([history]);
    expect(await tasks.getTask(waits[0].agentTaskRef)).toEqual(failedTask);
  }, 60_000);
});

import { createNetworkApiModelGateway } from "/home/joshua/Workspace/Code/JavaScript/RiskFlow/packages/adapters/dist/model/index.js";
import { assertArtifactAccess } from "/home/joshua/Workspace/Code/JavaScript/RiskFlow/packages/adapters/dist/artifacts/index.js";
