import { describe, expect, it } from "vitest";

import {
  EngineeringDataCatalogQueryV1Schema,
  EngineeringDataCatalogSuccessV1Schema,
  KnowledgeGovernanceReadQueryV1Schema,
  KnowledgeGovernanceReadSuccessV1Schema,
  KnowledgeRetrievalReadQueryV1Schema,
  KnowledgeRetrievalReadSuccessV1Schema,
  MODULE_BRANCH_CAPABILITY_V1,
  ProjectionResultReadPageV1Schema,
  ProjectionResultReadQueryV1Schema,
} from "../src/ports/index.js";

const versionRef = (kind: string, entityId = "entity-1", versionId = "v1") => ({
  kind,
  reference: { entityId, versionId },
});

const authorization = {
  schemaVersion: "1",
  authorizationContextRef: versionRef("authorization-context", "auth-1"),
  actorId: "actor-1",
  projectId: "project-1",
  grantedCapabilities: [
    "engineering-data.read",
    "knowledge-modeling.read",
    "knowledge-modeling.retrieve",
    "projection.query",
  ],
  spatialScopeRefs: [],
  sourceAccessGrantRefs: [],
  authorizationPolicyRef: { entityId: "policy-1", versionId: "v1" },
  decidedAt: "2026-09-24T00:00:00.000Z",
  invocation: { kind: "human" },
};

const queryBase = {
  queryId: "query-1",
  projectId: "project-1",
  actorId: "actor-1",
  requestedAt: "2026-09-24T00:00:00.000Z",
  authorization,
};

describe("C32 branch-capability 映射", () => {
  it("七条新 branch 全部映射到既有能力位", () => {
    expect(MODULE_BRANCH_CAPABILITY_V1["engineering-data.context-read"]).toBe(
      "engineering-data.read",
    );
    expect(MODULE_BRANCH_CAPABILITY_V1["engineering-data.source-catalog"]).toBe(
      "engineering-data.read",
    );
    expect(MODULE_BRANCH_CAPABILITY_V1["engineering-data.monitoring-catalog"]).toBe(
      "engineering-data.read",
    );
    expect(MODULE_BRANCH_CAPABILITY_V1["engineering-data.read-result"]).toBe(
      "engineering-data.read",
    );
    expect(MODULE_BRANCH_CAPABILITY_V1["knowledge-modeling.governance-read"]).toBe(
      "knowledge-modeling.read",
    );
    expect(MODULE_BRANCH_CAPABILITY_V1["knowledge-modeling.retrieval-result"]).toBe(
      "knowledge-modeling.retrieve",
    );
    expect(MODULE_BRANCH_CAPABILITY_V1["projection.result-read"]).toBe("projection.query");
  });
});

describe("EngineeringDataCatalogQueryV1Schema", () => {
  it("接受四种查询形态", () => {
    for (const [kind, payload] of [
      ["context-read", {}],
      ["source-catalog", { pageSize: 20 }],
      ["monitoring-catalog", { monitoringSeriesRef: versionRef("monitoring-series") }],
      ["read-result", { queryResultRef: versionRef("query-result") }],
    ] as const) {
      const parsed = EngineeringDataCatalogQueryV1Schema.safeParse({ ...queryBase, kind, payload });
      expect(parsed.success).toBe(true);
    }
  });

  it("拒绝契约外字段与超限页大小", () => {
    expect(
      EngineeringDataCatalogQueryV1Schema.safeParse({
        ...queryBase,
        kind: "source-catalog",
        payload: { pageSize: 20, surprise: true },
      }).success,
    ).toBe(false);
    expect(
      EngineeringDataCatalogQueryV1Schema.safeParse({
        ...queryBase,
        kind: "source-catalog",
        payload: { pageSize: 51 },
      }).success,
    ).toBe(false);
  });

  it("缺少所需能力时失败", () => {
    const parsed = EngineeringDataCatalogQueryV1Schema.safeParse({
      ...queryBase,
      authorization: { ...authorization, grantedCapabilities: ["projection.query"] },
      kind: "context-read",
      payload: {},
    });
    expect(parsed.success).toBe(false);
  });
});

describe("KnowledgeGovernanceReadQueryV1Schema", () => {
  it("接受四种操作", () => {
    for (const payload of [
      { operation: "list-definitions", definitionType: "risk-mechanism" },
      {
        operation: "read-definition-revision",
        knowledgeRevisionRef: versionRef("knowledge-revision"),
      },
      {
        operation: "read-definition-release",
        knowledgeReleaseRef: versionRef("knowledge-release"),
      },
      { operation: "current-release-set" },
    ]) {
      const parsed = KnowledgeGovernanceReadQueryV1Schema.safeParse({
        ...queryBase,
        kind: "governance-read",
        payload,
      });
      expect(parsed.success).toBe(true);
    }
  });

  it("拒绝未知操作与未知定义类型", () => {
    expect(
      KnowledgeGovernanceReadQueryV1Schema.safeParse({
        ...queryBase,
        kind: "governance-read",
        payload: { operation: "list-definitions", definitionType: "not-a-type" },
      }).success,
    ).toBe(false);
  });
});

describe("KnowledgeRetrievalReadQueryV1Schema / ProjectionResultReadQueryV1Schema", () => {
  it("检索结果读取接受精确引用", () => {
    expect(
      KnowledgeRetrievalReadQueryV1Schema.safeParse({
        ...queryBase,
        kind: "retrieval-result",
        payload: { knowledgeQueryResultRef: versionRef("knowledge-query-result") },
      }).success,
    ).toBe(true);
  });

  it("投影结果读取 limit 上限为 100", () => {
    const payload = { queryResultRef: versionRef("query-result"), limit: 101 };
    expect(
      ProjectionResultReadQueryV1Schema.safeParse({
        ...queryBase,
        kind: "result-read",
        payload,
      }).success,
    ).toBe(false);
    expect(
      ProjectionResultReadQueryV1Schema.safeParse({
        ...queryBase,
        kind: "result-read",
        payload: { ...payload, limit: 100 },
      }).success,
    ).toBe(true);
  });

  it("接受长读取游标", () => {
    expect(
      ProjectionResultReadQueryV1Schema.safeParse({
        ...queryBase,
        kind: "result-read",
        payload: { queryResultRef: versionRef("query-result"), cursor: "c".repeat(600) },
      }).success,
    ).toBe(true);
  });
});

describe("C32 成功结果判别联合", () => {
  it("接受长目录结果游标", () => {
    expect(
      EngineeringDataCatalogSuccessV1Schema.safeParse({
        kind: "source-catalog",
        items: [],
        totalCount: 0,
        nextCursor: "c".repeat(600),
      }).success,
    ).toBe(true);
    expect(
      ProjectionResultReadPageV1Schema.safeParse({
        kind: "page",
        queryType: "trace-chain",
        items: [],
        nextCursor: "d".repeat(600),
      }).success,
    ).toBe(true);
  });

  it("工程上下文读成功形状", () => {
    const parsed = EngineeringDataCatalogSuccessV1Schema.safeParse({
      kind: "context-read",
      projectId: "project-1",
      contextStatus: "active",
      currentProjectRevisionRef: versionRef("project-revision"),
      applicabilityMetadata: {
        constructionMethod: "m",
        stratumCondition: "s",
        engineeringStage: "e",
      },
      missingApplicabilityDimensions: [],
      spatialScopes: [{ spatialScopeRef: versionRef("spatial-scope"), name: "主线区间" }],
    });
    expect(parsed.success).toBe(true);
  });

  it("治理风险矩阵正文形状且拒绝契约外字段", () => {
    const body = {
      definitionType: "risk-matrix",
      matrixId: "matrix-1",
      matrixVersion: "2026.06",
      possibilityAxis: { bands: [{ bandId: "P1", lower: "0", upper: "0.2" }] },
      consequenceAxis: { bands: [{ bandId: "C1", lower: "0", upper: "0.2" }] },
      riskLevels: [{ levelId: "I", ordinal: 1 }],
      cells: [{ possibilityBandId: "P1", consequenceBandId: "C1", riskLevelId: "I" }],
    };
    const parsed = KnowledgeGovernanceReadSuccessV1Schema.safeParse({
      kind: "read-definition-release",
      releaseRef: versionRef("knowledge-release"),
      definitionRef: versionRef("knowledge-definition"),
      definitionType: "risk-matrix",
      revisionRef: versionRef("knowledge-revision"),
      effectiveFrom: "2026-09-24T00:00:00.000Z",
      evidenceReferences: [
        {
          locator: { sourceSegmentId: "DOC1-S1-SEG1" },
          sourceVersion: { entityId: "s", versionId: "v1" },
        },
      ],
      body,
    });
    expect(parsed.success).toBe(true);
    expect(
      KnowledgeGovernanceReadSuccessV1Schema.safeParse({
        kind: "list-definitions",
        items: [],
        totalCount: 0,
        unexpected: 1,
      }).success,
    ).toBe(false);
  });

  it("混合检索结果成功形状", () => {
    const parsed = KnowledgeRetrievalReadSuccessV1Schema.safeParse({
      kind: "hybrid-evidence",
      knowledgeQueryResultRef: versionRef("knowledge-query-result"),
      policyRef: { entityId: "policy", versionId: "v1" },
      generationRef: {
        kind: "retrieval-generation",
        reference: { entityId: "g", versionId: "v1" },
      },
      topK: 10,
      hits: [
        {
          rank: 1,
          memberRef: { kind: "retrieval-member", reference: { entityId: "m", versionId: "v1" } },
          sourceKind: "risk-mechanism",
          sourceReleaseRef: versionRef("knowledge-release"),
          sourceEntryId: "MEC-1",
          denseContribution: 0.5,
          bm25Contribution: 0.5,
          fusionScore: 1,
          evidenceSourceVersionRefs: [],
        },
      ],
    });
    expect(parsed.success).toBe(true);
  });
});

const governanceEvidence = [
  {
    locator: { sourceSegmentId: "DOC1-S1-SEG1" },
    sourceVersion: { entityId: "s", versionId: "v1" },
  },
];

const governanceApplicability = {
  constructionMethod: ["m"],
  stratumCondition: ["s"],
  engineeringStage: ["e"],
};

const configurationHeader = {
  projectRevisionRef: versionRef("project-revision"),
  configurationSetRef: { entityId: "set", versionId: "v1" },
};

const governanceReleaseResult = (body: unknown) => ({
  kind: "read-definition-release",
  releaseRef: versionRef("knowledge-release"),
  definitionRef: versionRef("knowledge-definition"),
  definitionType: "risk-matrix",
  revisionRef: versionRef("knowledge-revision"),
  effectiveFrom: "2026-09-24T00:00:00.000Z",
  evidenceReferences: governanceEvidence,
  body,
});

describe("C32 新增知识正文分支", () => {
  it("规范与案例正文保留原条目字段与来源", () => {
    const standard = KnowledgeGovernanceReadSuccessV1Schema.safeParse(
      governanceReleaseResult({
        definitionType: "standard-library",
        entries: [
          {
            entryId: "STD-1",
            level: "national",
            standardIdentity: "GB/T 50446",
            standardVersion: "2017",
            clauseRefs: ["4.1.2"],
            retrievalText: "已登记条文",
            applicability: governanceApplicability,
            evidence: governanceEvidence,
          },
        ],
      }),
    );
    expect(standard.success).toBe(true);

    const standardWithoutRetrievalText = KnowledgeGovernanceReadSuccessV1Schema.safeParse(
      governanceReleaseResult({
        definitionType: "standard-library",
        entries: [
          {
            entryId: "STD-2",
            level: "industry",
            standardIdentity: "JG/T 1",
            standardVersion: "2020",
            clauseRefs: ["3.2"],
            applicability: governanceApplicability,
            evidence: governanceEvidence,
          },
        ],
      }),
    );
    expect(standardWithoutRetrievalText.success).toBe(true);

    const caseLibrary = KnowledgeGovernanceReadSuccessV1Schema.safeParse(
      governanceReleaseResult({
        definitionType: "case-library",
        entries: [
          {
            entryId: "CASE-1",
            constructionMethod: "矿山法",
            engineeringConditions: ["复合地层"],
            process: ["开挖"],
            events: ["塌方"],
            outcomes: ["停工"],
            treatments: ["超前加固"],
            applicability: governanceApplicability,
            evidence: governanceEvidence,
          },
        ],
      }),
    );
    expect(caseLibrary.success).toBe(true);
  });

  it("指标体系三种值种类与量化区间实体保真", () => {
    const parsed = KnowledgeGovernanceReadSuccessV1Schema.safeParse(
      governanceReleaseResult({
        definitionType: "indicator-system",
        ...configurationHeader,
        indicators: [
          {
            indicatorId: "IND-1",
            indicatorType: "发生可能性评估指标",
            group: "地质与围岩条件",
            applicabilityConditions: [{ dimension: "施工工法数据", values: ["m"] }],
            quantizationIntervalRef: { entityId: "qi-1", versionId: "1" },
            valueKind: "numeric",
            canonicalUnit: "MPa",
          },
          {
            indicatorId: "IND-2",
            indicatorType: "发生可能性评估指标",
            group: "地质与围岩条件",
            applicabilityConditions: [],
            quantizationIntervalRef: { entityId: "qi-2", versionId: "1" },
            valueKind: "ordinal",
          },
          {
            indicatorId: "IND-3",
            indicatorType: "发生可能性评估指标",
            group: "地质与围岩条件",
            applicabilityConditions: [],
            quantizationIntervalRef: { entityId: "qi-3", versionId: "1" },
            valueKind: "boolean",
          },
        ],
      }),
    );
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      const body = parsed.data.body as {
        indicators: readonly { quantizationIntervalRef: unknown }[];
      };
      expect(body.indicators[0]?.quantizationIntervalRef).toEqual({
        entityId: "qi-1",
        versionId: "1",
      });
    }
  });

  it("字段映射保留来源与换算判别联合", () => {
    const parsed = KnowledgeGovernanceReadSuccessV1Schema.safeParse(
      governanceReleaseResult({
        definitionType: "indicator-field-mapping",
        ...configurationHeader,
        mappings: [
          {
            mappingId: "MAP-1",
            targetIndicatorId: "IND-1",
            origin: {
              kind: "source-field",
              documentType: "doc",
              fieldPath: ["a", "b"],
            },
            sourceUnit: "kPa",
            targetUnit: "MPa",
            conversion: { kind: "affine", scale: 0.001, offset: 0 },
          },
          {
            mappingId: "MAP-2",
            targetIndicatorId: "IND-2",
            origin: {
              kind: "monitoring-feature",
              monitoringIndicator: "地表沉降",
              parameterCode: "disp",
              metric: "short-term-slope",
            },
            sourceUnit: "mm",
            targetUnit: "mm",
            conversion: { kind: "identity" },
          },
        ],
      }),
    );
    expect(parsed.success).toBe(true);
  });

  it("权重两侧与评分策略两形态保真", () => {
    const weight = KnowledgeGovernanceReadSuccessV1Schema.safeParse(
      governanceReleaseResult({
        definitionType: "weight-set",
        ...configurationHeader,
        weightSetId: "WS-1",
        weightSetVersion: "2026.1",
        sourceRef: { entityId: "src", versionId: "1" },
        possibilityWeights: [{ indicatorId: "IND-1", basisPoints: 6000 }],
        consequenceWeights: [{ indicatorId: "IND-1", basisPoints: 4000 }],
      }),
    );
    expect(weight.success).toBe(true);

    const strategy = KnowledgeGovernanceReadSuccessV1Schema.safeParse(
      governanceReleaseResult({
        definitionType: "scoring-strategy",
        ...configurationHeader,
        possibility: {
          kind: "weighted-average",
          weightSetRef: { entityId: "WS-1", versionId: "1" },
          rounding: { mode: "half-away-from-zero", decimalScale: 2 },
        },
        consequence: { kind: "maximum" },
      }),
    );
    expect(strategy.success).toBe(true);
  });

  it("两类阈值分别可读且联合规则三种 operator", () => {
    const acceptance = KnowledgeGovernanceReadSuccessV1Schema.safeParse(
      governanceReleaseResult({
        definitionType: "risk-acceptance-threshold",
        ...configurationHeader,
        riskMatrixRef: { entityId: "matrix", versionId: "1" },
        thresholds: [
          {
            thresholdId: "T-1",
            applicabilityConditions: [],
            maximumAcceptedLevelId: "II",
          },
        ],
      }),
    );
    expect(acceptance.success).toBe(true);

    const monitoring = KnowledgeGovernanceReadSuccessV1Schema.safeParse(
      governanceReleaseResult({
        definitionType: "monitoring-warning-threshold",
        ...configurationHeader,
        riskMatrixRef: { entityId: "matrix", versionId: "1" },
        thresholds: [
          {
            thresholdId: "T-2",
            monitoringIndicator: "地表沉降",
            parameterCode: "disp",
            metric: "value",
            unit: "mm",
            comparison: { operator: "gte", boundary: "10" },
            warningLevelId: "III",
          },
          {
            thresholdId: "T-3",
            monitoringIndicator: "地下水位",
            parameterCode: "settle",
            metric: "value",
            unit: "mm",
            comparison: { operator: "outside", lower: "1", upper: "5" },
            warningLevelId: "IV",
          },
        ],
      }),
    );
    expect(monitoring.success).toBe(true);

    const joint = KnowledgeGovernanceReadSuccessV1Schema.safeParse(
      governanceReleaseResult({
        definitionType: "joint-trigger-policy",
        ...configurationHeader,
        rules: [
          {
            ruleId: "R-1",
            applicabilityConditions: [],
            monitoringThresholdIds: ["T-2", "T-3"],
            operator: "all-of",
          },
          {
            ruleId: "R-2",
            applicabilityConditions: [],
            monitoringThresholdIds: ["T-2", "T-3"],
            operator: "any-of",
          },
          {
            ruleId: "R-3",
            applicabilityConditions: [],
            monitoringThresholdIds: ["T-2", "T-3"],
            operator: "at-least",
            count: 2,
          },
        ],
      }),
    );
    expect(joint.success).toBe(true);
  });

  it("拒绝类型不符、额外字段与超限", () => {
    expect(
      KnowledgeGovernanceReadSuccessV1Schema.safeParse(
        governanceReleaseResult({
          definitionType: "indicator-system",
          ...configurationHeader,
          indicators: [
            {
              indicatorId: "IND-1",
              indicatorType: "发生可能性评估指标",
              group: "地质与围岩条件",
              applicabilityConditions: [],
              quantizationIntervalRef: { entityId: "qi-1", versionId: "1" },
              valueKind: "ordinal",
              canonicalUnit: "MPa",
            },
          ],
        }),
      ).success,
    ).toBe(false);

    expect(
      KnowledgeGovernanceReadSuccessV1Schema.safeParse(
        governanceReleaseResult({
          definitionType: "weight-set",
          ...configurationHeader,
          weightSetId: "WS-1",
          weightSetVersion: "2026.1",
          sourceRef: { entityId: "src", versionId: "1" },
          possibilityWeights: [{ indicatorId: "IND-1", basisPoints: 6000 }],
          consequenceWeights: [{ indicatorId: "IND-1", basisPoints: 4000 }],
          surprise: true,
        }),
      ).success,
    ).toBe(false);

    expect(
      KnowledgeGovernanceReadSuccessV1Schema.safeParse(
        governanceReleaseResult({
          definitionType: "risk-acceptance-threshold",
          ...configurationHeader,
          riskMatrixRef: { entityId: "matrix", versionId: "1" },
          thresholds: Array.from({ length: 65 }, (_, index) => ({
            thresholdId: `T-${index}`,
            applicabilityConditions: [],
            maximumAcceptedLevelId: "II",
          })),
        }),
      ).success,
    ).toBe(false);

    expect(
      KnowledgeGovernanceReadSuccessV1Schema.safeParse(
        governanceReleaseResult({
          definitionType: "joint-trigger-policy",
          ...configurationHeader,
          rules: [
            {
              ruleId: "R-1",
              applicabilityConditions: [],
              monitoringThresholdIds: ["T-2", "T-3"],
              operator: "at-least",
            },
          ],
        }),
      ).success,
    ).toBe(false);

    // 原上界保持：规范库条目≤512、每条证据≤16。
    const standardEntry = {
      level: "national",
      standardIdentity: "GB/T 50446",
      standardVersion: "2017",
      clauseRefs: ["4.1.2"],
      applicability: governanceApplicability,
      evidence: governanceEvidence,
    };
    expect(
      KnowledgeGovernanceReadSuccessV1Schema.safeParse(
        governanceReleaseResult({
          definitionType: "standard-library",
          entries: Array.from({ length: 513 }, (_, index) => ({
            ...standardEntry,
            entryId: `STD-${index}`,
          })),
        }),
      ).success,
    ).toBe(false);
    expect(
      KnowledgeGovernanceReadSuccessV1Schema.safeParse(
        governanceReleaseResult({
          definitionType: "standard-library",
          entries: [
            {
              ...standardEntry,
              entryId: "STD-1",
              evidence: Array.from({ length: 17 }, () => governanceEvidence[0]),
            },
          ],
        }),
      ).success,
    ).toBe(false);
  });
});
