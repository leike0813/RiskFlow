import { setTimeout as delay } from "node:timers/promises";

import { describe, expect, it } from "vitest";

import { authorizationScopeDigest } from "../../packages/core/dist/retrieval/index.js";
import { sha256CanonicalJson } from "../../packages/core/dist/persistence/index.js";

import { createDeploymentBuildQualityGateV1 } from "./composition/quality-gate.mjs";
import { startRetrievalFixture } from "../../packages/adapters/test/retrieval/postgres-retrieval-fixture.ts";

/**
 * C37 D-20 / IP-04：C20 构建门禁的部署组合行为。
 * 替身只承担计算与装配契约；真实 Qdrant 三路质量由 adapters 既有验收测试承担。
 */

const PROJECT_ID = "project-c37-gate";
const ACTOR_ID = "actor-c37";
const CONTENT_DIGEST = "a".repeat(64);
const OTHER_DIGEST = "b".repeat(64);
const TIMESTAMP = "2026-10-11T02:00:00.000Z";

const generationRef = Object.freeze({
  kind: "retrieval-generation",
  reference: Object.freeze({ entityId: "retrieval-generation-c37", versionId: "g1" }),
});
const authorizationContextRef = Object.freeze({
  kind: "authorization-context",
  reference: Object.freeze({ entityId: "authorization-context-c37", versionId: "1" }),
});
const evidenceBaseReleaseRef = Object.freeze({
  kind: "retrieval-evidence-base-release",
  reference: Object.freeze({ entityId: "evidence-base-c37", versionId: "v1" }),
});
const knowledgeReleaseRef = (entityId) =>
  Object.freeze({
    kind: "knowledge-release",
    reference: Object.freeze({ entityId, versionId: "r1" }),
  });

// 授权上下文按当前契约签发动作：构建门禁的正式代际读取「启动识别」。
const authorization = {
  schemaVersion: "2",
  authorizationContextRef,
  actorId: ACTOR_ID,
  projectId: PROJECT_ID,
  grantedActions: ["start-identification"],
  spatialScopeRefs: [
    { kind: "spatial-scope", reference: { entityId: "spatial-scope-1", versionId: "1" } },
  ],
  sourceAccessGrantRefs: [
    {
      kind: "source-access-grant",
      reference: { entityId: "source-access-grant-1", versionId: "1" },
    },
  ],
  authorizationPolicyRef: { entityId: "authorization-policy", versionId: "1" },
  decidedAt: TIMESTAMP,
  invocation: { kind: "human" },
};
const SCOPE_DIGEST = authorizationScopeDigest(authorization);

const policy = Object.freeze({
  schemaVersion: "1",
  policyRef: Object.freeze({ entityId: "retrieval-policy", versionId: "c37-gate-v1" }),
  evidenceBaseDefinitionType: "retrieval-evidence-base",
  modelDeploymentRef: Object.freeze({
    entityId: "embedding-deployment",
    versionId: "c37-gate-v1",
  }),
  dense: { vectorName: "dense", dimensions: 4, distance: "cosine" },
  bm25: {
    vectorName: "bm25",
    model: "qdrant/bm25",
    tokenizer: "multilingual",
    language: "chinese",
    stemmer: "none",
    stopwords: [],
  },
  densePrefetchLimit: 10,
  bm25PrefetchLimit: 10,
  topK: 3,
  rrf: { k: 60, denseWeight: 0.6, bm25Weight: 0.4 },
  memberBatchLimit: 16,
  memberByteLimit: 8192,
  memberLimit: 64,
  embeddingTimeoutMs: 5000,
  projectionTimeoutMs: 10_000,
  acceptancePolicyRef: Object.freeze({
    entityId: "retrieval-acceptance-policy",
    versionId: "c37-gate-v1",
  }),
  projectionCompatibilityRef: Object.freeze({
    entityId: "projection-compatibility",
    versionId: "c37-gate-v1",
  }),
});

const MEMBERS = [
  {
    pointId: "point-1",
    sourceKind: "risk-mechanism",
    sourceEntryId: "entry-1",
    releaseRef: knowledgeReleaseRef("risk-mechanism-release"),
  },
  {
    pointId: "point-2",
    sourceKind: "standard-library",
    sourceEntryId: "entry-2",
    releaseRef: knowledgeReleaseRef("standard-library-release"),
  },
  {
    pointId: "point-3",
    sourceKind: "case-library",
    sourceEntryId: "entry-3",
    releaseRef: knowledgeReleaseRef("case-library-release"),
  },
];

const manifest = Object.freeze({
  schemaVersion: "1",
  projectId: PROJECT_ID,
  generationRef,
  policyRef: policy.policyRef,
  modelDeploymentRef: policy.modelDeploymentRef,
  projectionCompatibilityRef: policy.projectionCompatibilityRef,
  membersSha256: CONTENT_DIGEST,
  members: MEMBERS.map((member, index) => ({
    memberRef: {
      kind: "retrieval-member",
      reference: { entityId: `member-${index}`, versionId: "m1" },
    },
    pointId: member.pointId,
    sourceKind: member.sourceKind,
    sourceReleaseRef: member.releaseRef,
    sourceEntryId: member.sourceEntryId,
    contentDigest: CONTENT_DIGEST,
    authorizationScopeDigest: SCOPE_DIGEST,
    denseDimensions: 4,
    bm25Language: "chinese",
  })),
});

const generation = Object.freeze({
  schemaVersion: "1",
  generationRef,
  identity: Object.freeze({
    projectId: PROJECT_ID,
    sourceEventId: "event-1",
    evidenceBaseReleaseRef,
    memberReleaseRefs: Object.freeze({
      riskMechanismRef: MEMBERS[0].releaseRef,
      standardLibraryRef: MEMBERS[1].releaseRef,
      caseLibraryRef: MEMBERS[2].releaseRef,
    }),
    policyRef: policy.policyRef,
    modelDeploymentRef: policy.modelDeploymentRef,
    projectionCompatibilityRef: policy.projectionCompatibilityRef,
  }),
  collectionName: "collection-c37-gate",
  authorizationScopeDigest: SCOPE_DIGEST,
  expectedMemberCount: 3,
  manifestSha256: CONTENT_DIGEST,
  createdAt: TIMESTAMP,
  createdBy: ACTOR_ID,
  authorizationContextRef,
});

const dataset = Object.freeze({
  schemaVersion: "1",
  projectId: PROJECT_ID,
  datasetRef: Object.freeze({ entityId: "retrieval-dataset", versionId: "c37-gate-v1" }),
  evidenceBaseReleaseRef,
  syntheticSample: true,
  sampleNotice: "合成样本、待甲方复核",
  queries: [
    {
      queryId: "query-1",
      queryText: "盾构开仓渗漏风险机理",
      relevance: [
        {
          sourceKind: "risk-mechanism",
          sourceReleaseRef: MEMBERS[0].releaseRef,
          sourceEntryId: "entry-1",
          grade: 3,
        },
        {
          sourceKind: "standard-library",
          sourceReleaseRef: MEMBERS[1].releaseRef,
          sourceEntryId: "entry-2",
          grade: 1,
        },
      ],
    },
    {
      queryId: "query-2",
      queryText: "类似工程开仓事故案例",
      relevance: [
        {
          sourceKind: "case-library",
          sourceReleaseRef: MEMBERS[2].releaseRef,
          sourceEntryId: "entry-3",
          grade: 2,
        },
      ],
    },
  ],
});

const acceptancePolicy = Object.freeze({
  schemaVersion: "1",
  acceptancePolicyRef: policy.acceptancePolicyRef,
  datasetRef: dataset.datasetRef,
  syntheticSample: true,
  topK: 2,
  denseRecallAt5Min: 0.5,
  bm25RecallAt5Min: 0.5,
  rrfRecallAt5Min: 0.5,
  rrfNdcgAt5Min: 0.5,
  reconciliationRatioMin: 1,
  authorizationLeakageMax: 0,
  qdrantQueryP95MsMax: 100,
  warmupRuns: 1,
  measuredRuns: 3,
});

const reconciliation = Object.freeze({
  consistent: true,
  checkedMemberCount: 3,
  differences: [],
});

const payloadOf = (member, scopeDigest = SCOPE_DIGEST) => ({
  schemaVersion: "1",
  projectId: PROJECT_ID,
  generationRef,
  generationKey: generationRef.reference.versionId,
  sourceKind: member.sourceKind,
  sourceReleaseRef: member.releaseRef,
  sourceEntryId: member.sourceEntryId,
  contentDigest: CONTENT_DIGEST,
  authorizationScopeDigest: scopeDigest,
});

const route = (pointIds) =>
  pointIds.map((pointId, index) => ({ pointId, rank: index + 1, score: 1 - index / 10 }));

/** 默认三路命中：dense/bm25/融合都把 query-1 的相关成员放在前两位。 */
const queryResult = (overrides = {}) => ({
  collectionName: generation.collectionName,
  generationRef,
  serviceVersion: "1.19.0",
  fused: [MEMBERS[0], MEMBERS[1]].map((member, index) => ({
    pointId: member.pointId,
    rank: index + 1,
    score: 1 - index / 10,
    denseRank: index + 1,
    bm25Rank: index + 2,
    denseContribution: 0.01 * (index + 1),
    bm25Contribution: 0.005 * (index + 1),
    payload: payloadOf(member),
  })),
  denseRoute: route([MEMBERS[0].pointId, MEMBERS[1].pointId, MEMBERS[2].pointId]),
  bm25Route: route([MEMBERS[1].pointId, MEMBERS[0].pointId, MEMBERS[2].pointId]),
  fusedQueryDurationMs: 5,
  ...overrides,
});

const createHarness = (options = {}) => {
  const state = {
    embedCalls: [],
    queryCalls: 0,
    queryTexts: [],
    queryFilters: [],
    verifyCalls: [],
    reports: [],
  };
  const gate = createDeploymentBuildQualityGateV1({
    datasets: [dataset],
    acceptancePolicies: [{ projectId: PROJECT_ID, policy: acceptancePolicy }],
    generationStore: { readGeneration: async () => structuredClone(generation) },
    projection: {
      queryHybrid: async (query) => {
        state.queryCalls += 1;
        state.queryTexts.push(query.queryText);
        state.queryFilters.push(query.filter);
        const result = options.queryResult
          ? options.queryResult(state.queryCalls)
          : queryResult({ fusedQueryDurationMs: 4 + state.queryCalls });
        return result;
      },
      serviceVersion: async () => ({ version: "1.19.0" }),
    },
    modelGateway: {
      embed: async (request, signal) => {
        state.embedCalls.push({ request, signal });
        return {
          vectors: [[1, 0, 0, 0]],
          dimensions: 4,
          modelDeploymentRef: policy.modelDeploymentRef,
        };
      },
    },
    access: {
      verifyDeploymentContext: async (request) => {
        state.verifyCalls.push(request);
        if (options.verify !== undefined) return options.verify(request);
        return { context: authorization };
      },
    },
    budgetPolicyRef: { entityId: "budget-policy", versionId: "1" },
    timeoutMs: 2000,
    containerRuntime: "docker-27.1.1",
    onReport: async (report) => {
      state.reports.push(report);
    },
    ...options.overrides,
  });
  return {
    gate,
    state,
    input: (overrides = {}) => ({
      projectId: PROJECT_ID,
      generationRef,
      manifest,
      reconciliation,
      policy,
      ...overrides,
    }),
  };
};

describe("C20 构建门禁的部署组合", () => {
  it("reads an uncommitted building generation through the caller transaction only", async () => {
    const fixture = await startRetrievalFixture();
    try {
      const { gate, state, input } = createHarness({
        overrides: { generationStore: fixture.adapter },
      });
      const command = {
        projectId: PROJECT_ID,
        commandKind: "retrieval-quality-fixture",
        commandId: "retrieval-quality-command",
        idempotencyKey: "retrieval-quality-command",
        payload: { generationRef },
        actorRef: ACTOR_ID,
        authorizationContextRef,
        issuedAt: TIMESTAMP,
      };
      await fixture.transactionUnit.execute(command, async (context) => {
        await fixture.adapter.ensureBuildingGeneration({
          generation,
          transitionRef: {
            kind: "retrieval-generation-transition",
            reference: { entityId: "retrieval-quality-building", versionId: "1" },
          },
          actorRef: ACTOR_ID,
          authorizationContextRef,
          occurredAt: TIMESTAMP,
          context,
        });
        expect(await fixture.adapter.readGeneration(generationRef)).toBeUndefined();
        await expect(gate.evaluate(input())).resolves.toMatchObject({
          passed: false,
          detailCode: "generation-not-found",
        });
        await expect(gate.evaluate(input(), context)).resolves.toMatchObject({ passed: true });
        expect(state.reports).toHaveLength(1);
        expect(await fixture.adapter.readGenerationStatus(generationRef, context)).toBe("building");
        return {
          resultRef: authorizationContextRef,
          audit: {
            auditEntryId: "retrieval-quality-audit",
            projectId: PROJECT_ID,
            action: command.commandKind,
            targetRef: authorizationContextRef,
            actorRef: ACTOR_ID,
            authorizationContextRef,
            occurredAt: TIMESTAMP,
            recordedAt: TIMESTAMP,
            version: authorizationContextRef.reference,
            commandId: command.commandId,
            idempotencyKey: command.idempotencyKey,
          },
          events: [],
        };
      });
      expect(await fixture.adapter.readGeneration(generationRef)).toEqual(generation);
      expect(await fixture.adapter.readActivation(generationRef)).toBeUndefined();
    } finally {
      await fixture.close();
    }
  });

  it("按数据集真实计算三路指标并经 onReport 耐久保存报告后才通过", async () => {
    const { gate, state, input } = createHarness();
    expect(gate.datasetVersion(PROJECT_ID)).toBe("1");
    expect(gate.datasetVersion("unbound-project")).toBeUndefined();

    await expect(gate.evaluate(input())).resolves.toEqual({
      passed: true,
      detailCode: "acceptance-gates-passed",
    });

    // 每次 Embedding 都先按代际登记的授权引用与创建者复验，并复用同一 Embedding 向量做 p95 探针。
    expect(state.verifyCalls).toHaveLength(2);
    expect(state.verifyCalls[0]).toMatchObject({
      authorizationContextRef,
      actorId: ACTOR_ID,
      requiredActions: ["start-identification"],
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
    });
    expect(state.embedCalls[0].request.texts).toEqual([dataset.queries[0].queryText]);
    expect(state.embedCalls[0].signal).toBeDefined();
    // 两次查询各一轮指标，加探针查询的 1 次预热与 3 次测量。
    expect(state.queryCalls).toBe(6);
    // 每次查询（含探针）都以本代清单实际成员收窄可见范围（D-05），不得省略该过滤。
    expect(state.queryFilters).toHaveLength(6);
    for (const filter of state.queryFilters) {
      expect(filter.visiblePointIds).toEqual(MEMBERS.map((member) => member.pointId));
    }

    const report = state.reports[0];
    expect(report.overall).toBe("passed");
    expect(report.sampleNotice).toBe("合成样本、待甲方复核");
    expect(report.environment).toMatchObject({
      nodeVersion: process.version,
      containerRuntime: "docker-27.1.1",
      qdrantServiceRef: "1.19.0",
      platform: `${process.platform}/${process.arch}`,
    });
    const observed = Object.fromEntries(report.gates.map((gate) => [gate.gateId, gate.observed]));
    expect(observed["dense-recall-at-5"]).toBe(0.5);
    expect(observed["bm25-recall-at-5"]).toBe(0.5);
    expect(observed["rrf-recall-at-5"]).toBe(0.5);
    expect(observed["rrf-ndcg-at-5"]).toBe(0.5);
    expect(observed["dual-index-reconciliation"]).toBe(1);
    expect(observed["authorization-leakage"]).toBe(0);
    expect(observed["qdrant-query-p95-ms"]).toBe(9);
    expect(report.gates.find((gate) => gate.gateId === "qdrant-query-p95-ms").sampleCount).toBe(3);
  });

  it("命中越权或非本代清单成员时授权泄漏硬门独立失败", async () => {
    const harness = createHarness({
      // 只污染融合载荷的授权范围摘要：召回不受影响，泄漏硬门必须独立失败。
      queryResult: () => {
        const base = queryResult();
        return {
          ...base,
          fused: base.fused.map((hit, index) =>
            index === 0
              ? hit
              : {
                  ...hit,
                  payload: { ...hit.payload, authorizationScopeDigest: OTHER_DIGEST },
                },
          ),
        };
      },
    });

    await expect(harness.gate.evaluate(harness.input())).resolves.toEqual({
      passed: false,
      detailCode: "authorization-leakage",
    });
  });

  it("清单摘要与正式代际不一致时直接不通过且不发查询", async () => {
    const harness = createHarness();
    const drifted = { ...manifest, membersSha256: OTHER_DIGEST };

    await expect(gateWithDrift(harness, drifted)).resolves.toEqual({
      passed: false,
      detailCode: "manifest-digest-mismatch",
    });
    expect(harness.state.queryCalls).toBe(0);
    expect(harness.state.reports).toHaveLength(0);
  });

  it("相关性成员无法映射到本代清单时不通过", async () => {
    const harness = createHarness();
    const unknownMember = {
      ...dataset,
      queries: [
        dataset.queries[0],
        {
          ...dataset.queries[1],
          relevance: [
            {
              sourceKind: "risk-mechanism",
              sourceReleaseRef: MEMBERS[0].releaseRef,
              sourceEntryId: "entry-absent",
              grade: 3,
            },
          ],
        },
      ],
    };

    const unmapped = createHarness({ overrides: { datasets: [unknownMember] } });
    await expect(unmapped.gate.evaluate(unmapped.input())).resolves.toEqual({
      passed: false,
      detailCode: "relevance-member-unmapped",
    });
    // 全部查询先核对：后面的查询缺成员时也不得先产生 Embedding 副作用。
    expect(unmapped.state.embedCalls).toHaveLength(0);
    expect(harness.state.queryCalls).toBe(0);
  });

  it("授权被拒或摘要不是本代际时在 Embedding 前失败", async () => {
    const readOnly = createHarness({
      verify: () => ({
        context: { ...authorization, grantedActions: ["read-project-business-facts"] },
      }),
    });
    await expect(readOnly.gate.evaluate(readOnly.input())).resolves.toMatchObject({
      passed: false,
      detailCode: "authorization-action-missing",
    });
    expect(readOnly.state.embedCalls).toHaveLength(0);

    const denied = createHarness({
      verify: () => {
        throw new Error("AUTHORIZATION_DENIED");
      },
    });
    await expect(denied.gate.evaluate(denied.input())).resolves.toEqual({
      passed: false,
      detailCode: "authorization-rejected",
    });
    expect(denied.state.embedCalls).toHaveLength(0);

    const drifted = createHarness({
      verify: () => ({
        context: {
          ...authorization,
          spatialScopeRefs: [
            {
              kind: "spatial-scope",
              reference: { entityId: "spatial-scope-other", versionId: "1" },
            },
          ],
        },
      }),
    });
    await expect(drifted.gate.evaluate(drifted.input())).resolves.toEqual({
      passed: false,
      detailCode: "authorization-scope-digest-mismatch",
    });
    expect(drifted.state.embedCalls).toHaveLength(0);
  });

  it("总截止到达即失败，迟到结果不计成功也不再发新查询", async () => {
    let release;
    const hung = createHarness({
      queryResult: () =>
        new Promise((resolve) => {
          release = () => resolve(queryResult());
        }),
      overrides: { timeoutMs: 30 },
    });

    await expect(hung.gate.evaluate(hung.input())).resolves.toEqual({
      passed: false,
      detailCode: "quality-gate-deadline-exceeded",
    });
    expect(hung.state.queryCalls).toBe(1);
    expect(hung.state.reports).toHaveLength(0);

    release();
    await delay(10);
    expect(hung.state.queryCalls).toBe(1);
    expect(hung.state.reports).toHaveLength(0);
  });

  it("报告未被宿主耐久保存时不通过", async () => {
    const harness = createHarness({
      overrides: {
        onReport: async () => {
          throw new Error("ARTIFACT_PUT_FAILED");
        },
      },
    });

    await expect(harness.gate.evaluate(harness.input())).resolves.toEqual({
      passed: false,
      detailCode: "quality-gate-report-not-saved",
    });
  });

  it("缺少验收策略或精确数据集时按缺失失败，不回落默认值", async () => {
    const otherProject = createHarness({
      overrides: {
        acceptancePolicies: [{ projectId: "project-other", policy: acceptancePolicy }],
      },
    });
    await expect(otherProject.gate.evaluate(otherProject.input())).resolves.toEqual({
      passed: false,
      detailCode: "acceptance-policy-not-found",
    });

    const otherDataset = {
      ...dataset,
      datasetRef: { entityId: "retrieval-dataset", versionId: "other" },
    };
    const missingDataset = createHarness({ overrides: { datasets: [otherDataset] } });
    await expect(missingDataset.gate.evaluate(missingDataset.input())).resolves.toEqual({
      passed: false,
      detailCode: "retrieval-dataset-not-found",
    });
  });

  it("成员发布引用与代际槽位不一致时按证据不成立失败", async () => {
    const drifted = {
      ...manifest,
      members: manifest.members.map((member, index) =>
        index === 1 ? { ...member, sourceReleaseRef: MEMBERS[0].releaseRef } : member,
      ),
    };
    const harness = createHarness();

    await expect(harness.gate.evaluate(harness.input({ manifest: drifted }))).resolves.toEqual({
      passed: false,
      detailCode: "member-release-mismatch",
    });
    expect(harness.state.embedCalls).toHaveLength(0);
  });

  it("单路命中非本代清单 pointId 与探针命中的泄漏都计入授权泄漏门", async () => {
    const strayRoute = createHarness({
      queryResult: () =>
        queryResult({
          denseRoute: route([MEMBERS[0].pointId, MEMBERS[1].pointId, "point-absent"]),
        }),
    });
    await expect(strayRoute.gate.evaluate(strayRoute.input())).resolves.toEqual({
      passed: false,
      detailCode: "authorization-leakage",
    });

    // 首轮指标结果干净，后续探针结果泄漏：探针同样必须被检查。
    const leakyProbe = createHarness({
      queryResult: (calls) =>
        calls === 1
          ? queryResult()
          : queryResult({
              fused: [
                {
                  pointId: MEMBERS[0].pointId,
                  rank: 1,
                  score: 1,
                  denseContribution: 0.01,
                  bm25Contribution: 0.01,
                  payload: payloadOf(MEMBERS[0]),
                },
              ].map((hit) => ({
                ...hit,
                payload: { ...hit.payload, contentDigest: OTHER_DIGEST },
              })),
            }),
    });
    await expect(leakyProbe.gate.evaluate(leakyProbe.input())).resolves.toEqual({
      passed: false,
      detailCode: "authorization-leakage",
    });
  });

  it("同一 pointId 在结果里重复命中不会把分级 NDCG 放大到 1 以上", async () => {
    const duplicated = createHarness({
      queryResult: () => {
        const base = queryResult();
        return { ...base, fused: [base.fused[0], base.fused[1], base.fused[0]] };
      },
    });

    await expect(duplicated.gate.evaluate(duplicated.input())).resolves.toEqual({
      passed: true,
      detailCode: "acceptance-gates-passed",
    });
    const ndcg = duplicated.state.reports[0].gates.find((gate) => gate.gateId === "rrf-ndcg-at-5");
    expect(ndcg.observed).toBe(0.5);
    expect(ndcg.observed).toBeLessThanOrEqual(1);
  });

  it("总截止覆盖代际读取与报告保存，迟到结果一律不通过", async () => {
    const slowStore = createHarness({
      overrides: {
        timeoutMs: 30,
        generationStore: {
          readGeneration: async () => {
            await delay(80);
            return generation;
          },
        },
      },
    });
    await expect(slowStore.gate.evaluate(slowStore.input())).resolves.toEqual({
      passed: false,
      detailCode: "quality-gate-deadline-exceeded",
    });
    expect(slowStore.state.reports).toHaveLength(0);

    const slowReport = createHarness({
      overrides: {
        timeoutMs: 30,
        onReport: async () => {
          await delay(80);
        },
      },
    });
    await expect(slowReport.gate.evaluate(slowReport.input())).resolves.toEqual({
      passed: false,
      detailCode: "quality-gate-deadline-exceeded",
    });
    // 已经开始的保存动作自行 settle，但超时结果不得当成通过。
    await delay(80);
    expect(slowReport.state.reports).toHaveLength(0);
  });

  it("目录重复精确键与超限轮次在装配期拒绝", () => {
    expect(() => createHarness({ overrides: { datasets: [dataset, dataset] } })).toThrow(
      /DEPLOYMENT_QUALITY_GATE_DUPLICATE_KEY:datasets/,
    );
    expect(() =>
      createHarness({
        overrides: {
          acceptancePolicies: [
            { projectId: PROJECT_ID, policy: acceptancePolicy },
            { projectId: PROJECT_ID, policy: acceptancePolicy },
          ],
        },
      }),
    ).toThrow(/DEPLOYMENT_QUALITY_GATE_DUPLICATE_KEY:acceptancePolicies/);
    expect(() =>
      createHarness({
        overrides: {
          acceptancePolicies: [
            {
              projectId: PROJECT_ID,
              policy: { ...acceptancePolicy, warmupRuns: 90, measuredRuns: 90 },
            },
          ],
        },
      }),
    ).toThrow(/DEPLOYMENT_QUALITY_GATE_MEASURED_RUNS_EXCEEDED/);
  });

  it("策略声明查询指令时只渲染查询 Embedding 文本，BM25 查询仍用原文本", async () => {
    const instruction =
      "Given a Chinese engineering risk query, retrieve the applicable standard clauses";
    const { gate, state, input } = createHarness();

    await expect(
      gate.evaluate(input({ policy: { ...policy, queryInstruction: instruction } })),
    ).resolves.toEqual({ passed: true, detailCode: "acceptance-gates-passed" });

    expect(state.embedCalls.map((call) => call.request.texts)).toEqual(
      dataset.queries.map((query) => [`Instruct: ${instruction}\nQuery:${query.queryText}`]),
    );
    expect(new Set(state.queryTexts)).toEqual(
      new Set(dataset.queries.map((query) => query.queryText)),
    );
  });

  it("独立质量测量不得复用前一次查询的模型工件身份", async () => {
    const { gate, state, input } = createHarness();
    await expect(gate.evaluate(input())).resolves.toMatchObject({ passed: true });
    await expect(
      gate.evaluate(
        input({ policy: { ...policy, queryInstruction: "Retrieve engineering standards" } }),
      ),
    ).resolves.toMatchObject({ passed: true });
    const keys = state.embedCalls.map((call) => call.request.idempotencyKey);
    expect(keys).toHaveLength(dataset.queries.length * 2);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("缺必需依赖与耐久回调时拒绝装配", () => {
    expect(() => createHarness({ overrides: { onReport: undefined } })).toThrow(
      /DEPLOYMENT_QUALITY_GATE_DEPENDENCY_MISSING:onReport/,
    );
    expect(() => createHarness({ overrides: { modelGateway: {} } })).toThrow(
      /DEPLOYMENT_QUALITY_GATE_PORT_INVALID:modelGateway.embed/,
    );
    expect(() => createHarness({ overrides: { timeoutMs: 0 } })).toThrow(
      /DEPLOYMENT_QUALITY_GATE_INPUT_INVALID:timeoutMs/,
    );
  });
});

const gateWithDrift = (harness, driftedManifest) =>
  harness.gate.evaluate(harness.input({ manifest: driftedManifest }));

const PUBLIC_PROJECT_ID = "riskflow-system";
const publicAuthorizationContextRef = Object.freeze({
  kind: "authorization-context",
  reference: Object.freeze({ entityId: "authorization-context-public", versionId: "1" }),
});
// 公开基准的授权上下文按当前契约签发动作：系统级资料只读正文与原件。
const publicAuthorization = Object.freeze({
  schemaVersion: "2",
  authorizationContextRef: publicAuthorizationContextRef,
  actorId: "actor-public",
  projectId: PUBLIC_PROJECT_ID,
  grantedActions: ["read-source-content-and-originals"],
  spatialScopeRefs: [],
  sourceAccessGrantRefs: [],
  authorizationPolicyRef: { entityId: "authorization-policy-public", versionId: "1" },
  decidedAt: TIMESTAMP,
  invocation: { kind: "human" },
});
const publicBudgetPolicyRef = { entityId: "budget-policy-public", versionId: "1" };
const parentArtifactRef = {
  kind: "content-artifact",
  reference: { entityId: "public-benchmark-parent", versionId: `sha256:${"c".repeat(64)}` },
};

const publicSource = (suffix) => {
  const evidence = {
    originalRef: {
      kind: "material-original",
      reference: { entityId: `public-original-${suffix}`, versionId: "1" },
    },
    parseResultRef: {
      kind: "material-parse-result",
      reference: { entityId: `public-parse-${suffix}`, versionId: "1" },
    },
  };
  return {
    ...evidence,
    kind: "published-material",
    ownerScope: { kind: "system" },
    materialId: `public-material-${suffix}`,
    publicationRef: knowledgeReleaseRef(`public-publication-${suffix}`),
  };
};
const PUBLIC_SOURCES = [publicSource("a"), publicSource("b")];
const CURRENT_SOURCE = publicSource("current");
const publicMaterialDecision = {
  schemaVersion: "1",
  context: publicAuthorization,
  ownerScope: { kind: "system" },
  action: "read-source-content-and-originals",
  materialIds: PUBLIC_SOURCES.map((source) => source.materialId),
  artifactRefs: [],
};

const publicMember = (source, suffix) => {
  const contentDigest = sha256CanonicalJson([source.publicationRef, suffix]);
  return {
    memberRef: {
      kind: "retrieval-member",
      reference: { entityId: `public-member-${suffix}`, versionId: `sha256:${contentDigest}` },
    },
    pointId: `public-point-${suffix}`,
    source: {
      kind: "material-text",
      blockId: `public-block-${suffix}`,
      ownerScope: { kind: "system" },
      materialId: source.materialId,
      publicationRef: source.publicationRef,
      evidence: {
        kind: "file",
        originalRef: source.originalRef,
        parseResultRef: source.parseResultRef,
        locator: {
          sourceSegmentId: `public-segment-${suffix}`,
          location: { kind: "text", offsetRange: { start: 0, end: 1 } },
        },
      },
    },
    contentDigest,
    authorizationScopeDigest: authorizationScopeDigest(publicAuthorization),
    denseDimensions: 4,
    bm25Language: "chinese",
  };
};
const PUBLIC_MEMBERS = PUBLIC_SOURCES.map((source, index) =>
  publicMember(source, index === 0 ? "a" : "b"),
);
const CURRENT_MEMBER = publicMember(CURRENT_SOURCE, "current");
const v2GenerationRef = (suffix) => ({
  kind: "retrieval-generation",
  reference: { entityId: `retrieval-generation-${suffix}`, versionId: `g2-${suffix}` },
});
const BENCHMARK_GENERATION_REFS = PUBLIC_SOURCES.map((_, index) =>
  v2GenerationRef(index === 0 ? "a" : "b"),
);
const CURRENT_GENERATION_REF = v2GenerationRef("current");
const PUBLIC_COLLECTION = "riskflow-retrieval-v2-quality-test";
const publicManifest = (source, generation, members) => ({
  schemaVersion: "2",
  generationRef: generation,
  policyRef: policy.policyRef,
  modelDeploymentRef: policy.modelDeploymentRef,
  projectionCompatibilityRef: policy.projectionCompatibilityRef,
  source,
  membersSha256: sha256CanonicalJson(members),
  members,
});
const publicGeneration = (source, generation, members) => ({
  schemaVersion: "2",
  generationRef: generation,
  identity: {
    source,
    policyRef: policy.policyRef,
    modelDeploymentRef: policy.modelDeploymentRef,
    projectionCompatibilityRef: policy.projectionCompatibilityRef,
  },
  collectionName: PUBLIC_COLLECTION,
  authorizationScopeDigest: authorizationScopeDigest(publicAuthorization),
  expectedMemberCount: members.length,
  manifestSha256: sha256CanonicalJson(members),
  createdAt: TIMESTAMP,
  createdBy: publicAuthorization.actorId,
  authorizationContextRef: publicAuthorizationContextRef,
  sourceEventId: `public-benchmark-${generation.reference.versionId}`,
  manifestArtifactRef: {
    kind: "content-artifact",
    reference: {
      entityId: `public-manifest-${generation.reference.versionId}`,
      versionId: `sha256:${sha256CanonicalJson(generation)}`,
    },
  },
});
const BASELINE_MANIFESTS = PUBLIC_SOURCES.map((source, index) =>
  publicManifest(source, BENCHMARK_GENERATION_REFS[index], [PUBLIC_MEMBERS[index]]),
);
const CURRENT_MANIFEST = publicManifest(CURRENT_SOURCE, CURRENT_GENERATION_REF, [CURRENT_MEMBER]);
const CURRENT_GENERATION = publicGeneration(CURRENT_SOURCE, CURRENT_GENERATION_REF, [
  CURRENT_MEMBER,
]);
const v2Dataset = {
  schemaVersion: "2",
  ownerScope: { kind: "system" },
  datasetRef: { entityId: "retrieval-dataset-public", versionId: "v2" },
  sources: PUBLIC_SOURCES,
  syntheticSample: true,
  sampleNotice: "合成样本、待甲方复核",
  queries: PUBLIC_MEMBERS.map((member, index) => ({
    queryId: `public-query-${index + 1}`,
    queryText: index === 0 ? "公共标准条文" : "公共材料案例",
    relevance: [{ source: member.source, grade: index + 2 }],
  })),
};
const v2AcceptancePolicy = {
  ...acceptancePolicy,
  datasetRef: v2Dataset.datasetRef,
};

const publicPayload = (member, generation) => ({
  schemaVersion: "2",
  generationRef: generation,
  generationKey: generation.reference.versionId,
  source: member.source,
  contentDigest: member.contentDigest,
  authorizationScopeDigest: member.authorizationScopeDigest,
});
const publicQueryResult = (findMember, generation) => ({
  collectionName: PUBLIC_COLLECTION,
  generationRefs: BENCHMARK_GENERATION_REFS,
  serviceVersion: "2.4.0",
  fused: [
    {
      pointId: findMember.pointId,
      rank: 1,
      score: 1,
      payload: publicPayload(findMember, generation),
    },
  ],
  denseRoute: [{ pointId: findMember.pointId, rank: 1, score: 1 }],
  bm25Route: [{ pointId: findMember.pointId, rank: 1, score: 1 }],
  fusedQueryDurationMs: 7,
});

const createV2Harness = (options = {}) => {
  const state = {
    benchmarkCalls: 0,
    exactCalls: [],
    embeds: [],
    queries: [],
    reports: [],
    contexts: [],
  };
  let benchmark = options.benchmark;
  let reportFails = options.reportFails ?? false;
  const gate = createDeploymentBuildQualityGateV1({
    datasets: [v2Dataset],
    acceptancePolicies: [{ projectId: PUBLIC_PROJECT_ID, policy: v2AcceptancePolicy }],
    generationStore: {
      readGeneration: async () => {
        throw new Error("V2 must not use readGeneration");
      },
      readExactGeneration: async (ref, context) => {
        state.exactCalls.push({ ref, context });
        return ref.reference.versionId === CURRENT_GENERATION_REF.reference.versionId
          ? structuredClone(CURRENT_GENERATION)
          : undefined;
      },
    },
    shared: {
      budgetPolicyRef: publicBudgetPolicyRef,
      readBenchmark: async (request) => {
        state.benchmarkCalls += 1;
        if (benchmark) return benchmark(request);
        return {
          generationRefs: BENCHMARK_GENERATION_REFS,
          manifests: BASELINE_MANIFESTS,
          authorization: publicAuthorization,
          materialAccessDecisions: [publicMaterialDecision],
          parentArtifactRefs: [parentArtifactRef],
        };
      },
    },
    projection: {
      queryHybrid: async (query) => {
        state.queries.push(query);
        const index = query.queryText === v2Dataset.queries[0].queryText ? 0 : 1;
        return publicQueryResult(PUBLIC_MEMBERS[index], BENCHMARK_GENERATION_REFS[index]);
      },
      serviceVersion: async () => ({ version: options.serviceVersion ?? "2.4.0" }),
    },
    modelGateway: {
      embed: async (request, signal) => {
        state.embeds.push({ request, signal });
        return {
          vectors: [[1, 0, 0, 0]],
          dimensions: 4,
          modelDeploymentRef: policy.modelDeploymentRef,
        };
      },
    },
    access: {
      verifyDeploymentContext: async () => {
        throw new Error("V2 must use benchmark authorization");
      },
    },
    budgetPolicyRef: { entityId: "budget-policy-project", versionId: "1" },
    timeoutMs: 2000,
    containerRuntime: "docker-27.1.1",
    onReport: async (report, context) => {
      if (reportFails) {
        reportFails = false;
        throw new Error("REPORT_FAILED");
      }
      state.reports.push(report);
      state.contexts.push(context);
    },
  });
  return {
    gate,
    state,
    setBenchmark: (next) => {
      benchmark = next;
    },
    input: (overrides = {}) => ({
      projectId: PUBLIC_PROJECT_ID,
      generationRef: CURRENT_GENERATION_REF,
      manifest: CURRENT_MANIFEST,
      reconciliation: { consistent: true, checkedMemberCount: 1, differences: [] },
      policy,
      ...overrides,
    }),
  };
};

describe("C20 V2 固定公共基准质量门", () => {
  it("复用唯一质量算法，测量实际 baseline 可见成员并持久化配置信封", async () => {
    const harness = createV2Harness();
    expect(harness.gate.datasetVersion(PUBLIC_PROJECT_ID)).toBe("2");
    await expect(harness.gate.evaluate(harness.input())).resolves.toEqual({
      passed: true,
      detailCode: "acceptance-gates-passed",
    });

    expect(harness.state.exactCalls).toHaveLength(1);
    expect(harness.state.exactCalls[0].ref).toEqual(CURRENT_GENERATION_REF);
    expect(harness.state.queries).toHaveLength(6);
    const visiblePointIds = PUBLIC_MEMBERS.map((member) => member.pointId).sort();
    for (const query of harness.state.queries) {
      expect(query).toMatchObject({
        collectionName: PUBLIC_COLLECTION,
        generationRefs: BENCHMARK_GENERATION_REFS,
        filter: {
          projectId: PUBLIC_PROJECT_ID,
          generationRefs: BENCHMARK_GENERATION_REFS,
          visiblePointIds,
          authorizationScopeDigest: sha256CanonicalJson(visiblePointIds),
        },
      });
    }
    expect(harness.state.embeds).toHaveLength(2);
    expect(harness.state.embeds[0].request).toMatchObject({
      projectId: PUBLIC_PROJECT_ID,
      actorId: publicAuthorization.actorId,
      authorization: publicAuthorization,
      requiredAction: "read-source-content-and-originals",
      budgetPolicyRef: publicBudgetPolicyRef,
      materialAccessDecisions: [publicMaterialDecision],
      parentArtifactRefs: [parentArtifactRef],
    });
    expect(harness.state.reports).toHaveLength(1);
    expect(harness.state.contexts[0]).toEqual({
      schemaVersion: "2",
      datasetRef: v2Dataset.datasetRef,
      policyRef: policy.policyRef,
      modelDeploymentRef: policy.modelDeploymentRef,
      projectionCompatibilityRef: policy.projectionCompatibilityRef,
      collectionName: PUBLIC_COLLECTION,
      generationRefs: BENCHMARK_GENERATION_REFS,
      serviceVersion: "2.4.0",
    });
  });

  it("同源同配置只复用通过报告；缓存命中和撤回都重新验代际与来源", async () => {
    const harness = createV2Harness();
    await expect(harness.gate.evaluate(harness.input())).resolves.toMatchObject({ passed: true });
    const firstCalls = harness.state.queries.length;

    await expect(harness.gate.evaluate(harness.input())).resolves.toMatchObject({ passed: true });
    expect(harness.state.queries).toHaveLength(firstCalls);
    expect(harness.state.embeds).toHaveLength(2);
    expect(harness.state.reports).toHaveLength(1);
    expect(harness.state.exactCalls).toHaveLength(2);
    expect(harness.state.benchmarkCalls).toBe(2);

    await expect(
      harness.gate.evaluate(
        harness.input({
          reconciliation: {
            consistent: true,
            checkedMemberCount: 1,
            differences: [{ code: "MEMBER_MISSING" }],
          },
        }),
      ),
    ).resolves.toEqual({ passed: false, detailCode: "reconciliation-mismatch" });
    expect(harness.state.queries).toHaveLength(firstCalls);

    harness.setBenchmark(() => {
      throw new Error("DEPLOYMENT_BENCHMARK_NOT_READY");
    });
    await expect(harness.gate.evaluate(harness.input())).resolves.toEqual({
      passed: false,
      detailCode: "benchmark-not-ready",
    });
    expect(harness.state.queries).toHaveLength(firstCalls);
    expect(harness.state.exactCalls).toHaveLength(4);
  });

  it("报告耐久保存失败不缓存，下一次重新真实测量", async () => {
    const harness = createV2Harness({ reportFails: true });
    await expect(harness.gate.evaluate(harness.input())).resolves.toEqual({
      passed: false,
      detailCode: "quality-gate-report-not-saved",
    });
    expect(harness.state.embeds).toHaveLength(2);
    await expect(harness.gate.evaluate(harness.input())).resolves.toMatchObject({ passed: true });
    expect(harness.state.embeds).toHaveLength(4);
    expect(harness.state.reports).toHaveLength(1);
  });

  it("基准代际、成员总数和公开资料决定在查询前按合同上限拒绝", async () => {
    const boundedPolicy = (memberLimit) => ({
      ...policy,
      memberLimit,
      topK: memberLimit,
      densePrefetchLimit: memberLimit,
      bm25PrefetchLimit: memberLimit,
    });
    const generationLimit = createV2Harness();
    await expect(
      generationLimit.gate.evaluate(generationLimit.input({ policy: boundedPolicy(1) })),
    ).resolves.toEqual({ passed: false, detailCode: "benchmark-generation-limit-exceeded" });

    const extraMember = publicMember(PUBLIC_SOURCES[0], "a2");
    const memberLimit = createV2Harness({
      benchmark: () => ({
        generationRefs: BENCHMARK_GENERATION_REFS,
        manifests: [
          publicManifest(PUBLIC_SOURCES[0], BENCHMARK_GENERATION_REFS[0], [
            PUBLIC_MEMBERS[0],
            extraMember,
          ]),
          BASELINE_MANIFESTS[1],
        ],
        authorization: publicAuthorization,
        materialAccessDecisions: [publicMaterialDecision],
        parentArtifactRefs: [parentArtifactRef],
      }),
    });
    await expect(
      memberLimit.gate.evaluate(memberLimit.input({ policy: boundedPolicy(2) })),
    ).resolves.toEqual({ passed: false, detailCode: "benchmark-member-limit-exceeded" });

    const decisionLimit = createV2Harness({
      benchmark: () => ({
        generationRefs: BENCHMARK_GENERATION_REFS,
        manifests: BASELINE_MANIFESTS,
        authorization: publicAuthorization,
        materialAccessDecisions: Array.from({ length: 257 }, () => publicMaterialDecision),
        parentArtifactRefs: [parentArtifactRef],
      }),
    });
    await expect(decisionLimit.gate.evaluate(decisionLimit.input())).resolves.toEqual({
      passed: false,
      detailCode: "benchmark-material-decision-limit-exceeded",
    });
    expect(generationLimit.state.embeds).toHaveLength(0);
    expect(memberLimit.state.queries).toHaveLength(0);
    expect(decisionLimit.state.reports).toHaveLength(0);
  });
});
