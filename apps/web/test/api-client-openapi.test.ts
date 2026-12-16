import { describe, expect, it, vi } from "vitest";
import { postQuery, postRaw } from "../src/api/client.js";
import { SESSION_REQUIRED_EVENT } from "../src/api/sessionEvents.js";
import {
  prepareStartAssessment,
  prepareKnowledgePublication,
  sendKnowledgeChange,
  readKnowledgeDraft,
  readConfigurationDrafts,
  prepareKnowledgeDraft,
  readIdentificationRun,
  readKnowledgeRelease,
  readShareableKnowledgeRelease,
  readPublishedProjectRuleSet,
  readRetrievalResult,
  readRuleFactReview,
  prepareRuleFactRevision,
  sendRuleFactRevision,
  sendStartAssessment,
} from "../src/api/operations.js";
import {
  RuleFactReviewTargetV1Schema,
  RuleRuntimeFactSourceV1Schema,
} from "@riskflow/contracts/project-rules";
import { readReportPreview } from "../src/api/agentAuditOperations.js";

import {
  materialDocumentPath,
  materialOriginalPath,
  prepareMaterialAdoptionCommand,
  prepareMaterialCommand,
  prepareMaterialImport,
  readMaterialAdoptions,
  readMaterialCatalog,
  readMaterialDocument,
  readMaterialImports,
  readMaterialOriginalBytes,
  sendMaterialAdoptionCommand,
  sendMaterialCommand,
  sendMaterialImport,
} from "../src/api/materials.js";
import {
  prepareRuleCompilation,
  readRuleCompilation,
  sendRuleCompilation,
} from "../src/api/projectRules.js";
import {
  prepareSystemKnowledgeGovernanceCommand,
  sendSystemKnowledgeGovernanceCommand,
} from "../src/api/systemKnowledgeGovernance.js";

import type { ContractReferenceV1 } from "@riskflow/contracts/ports";
import { isRouteUnavailableResponse } from "../src/api/openapi.js";

it.each(["STALE_VERSION", "IDEMPOTENCY_CONFLICT"])(
  "迁入请求保留正式HTTP409信封中的%s及追溯引用",
  async (code) => {
    const reference = { kind: "query-result", reference: { entityId: "conflict", versionId: "1" } };
    await expect(
      postRaw({
        path: "/api/v1/projects/project/source-imports/commands",
        body: {},
        fetcher: async () =>
          new Response(
            JSON.stringify({
              schemaVersion: "1",
              requestId: "actual-conflict-request",
              code,
              retryable: false,
              occurredAt: "2026-11-16T07:00:00Z",
              references: [reference],
            }),
            { status: 409 },
          ),
      }),
    ).rejects.toMatchObject({
      error: { code, requestId: "actual-conflict-request", references: [reference] },
    });
  },
);

it("工程知识发布冻结所选草稿和理由，只接受正式发布回执", async () => {
  const revisionRef = {
    kind: "knowledge-revision",
    reference: { entityId: "draft-1", versionId: "3" },
  } as const;
  const releaseRef = {
    kind: "knowledge-release",
    reference: { entityId: "release-1", versionId: "4" },
  };
  expect(() => prepareKnowledgePublication("project", revisionRef, "  ")).toThrow();
  const reason = "合成样本，待甲方复核";
  const command = prepareKnowledgePublication("project", revisionRef, ` ${reason} `);
  const fetcher = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(
      Response.json({
        kind: "succeeded",
        result: { kind: "release", knowledgeReleaseRef: releaseRef },
      }),
    )
    .mockResolvedValueOnce(
      Response.json({
        kind: "succeeded",
        result: { kind: "revision", knowledgeRevisionRef: revisionRef },
      }),
    );
  try {
    await expect(sendKnowledgeChange(command)).resolves.toEqual(releaseRef);
    const [url, init] = fetcher.mock.calls[0]!;
    expect(String(url)).toContain(
      "/api/v1/projects/project/commands/knowledge-modeling.publish-approved-release",
    );
    expect(JSON.parse(String(init?.body))).toMatchObject({
      payload: { revisionRef, reason, effectiveFrom: expect.any(String) },
    });
    await expect(sendKnowledgeChange(command)).rejects.toMatchObject({
      error: { code: "TERMINAL_FAILURE" },
    });
    expect(fetcher.mock.calls[1]![1]?.body).toBe(init?.body);
  } finally {
    fetcher.mockRestore();
  }
});

it("首版候选只能导入所属工程和对应目录，保留原始包交服务端校验", async () => {
  const candidatePackage = {
    definitionType: "process-model",
    projectId: "project",
    preparationSnapshotRef: {
      kind: "identification-preparation-snapshot",
      reference: { entityId: "snapshot", versionId: "1" },
    },
    nodes: [
      {
        nodeId: "node",
        processKind: "扩径准备",
        inputs: ["合成样本"],
        outputs: ["待甲方复核"],
        equipmentRefs: [],
        structuralComponentRefs: [],
        stateParameters: [],
        monitoringIndicators: [],
        evidence: [],
      },
    ],
    dependencyEdges: [],
  };
  const standard = {
    definitionType: "standard-library",
    projectId: "project",
    preparationSnapshotRef: candidatePackage.preparationSnapshotRef,
    entries: [
      {
        entryId: "entry",
        level: "national",
        standardIdentity: "合成样本",
        standardVersion: "1",
        clauseRefs: ["第1条"],
        applicability: {
          constructionMethod: ["盾构"],
          stratumCondition: ["软土"],
          engineeringStage: ["掘进"],
        },
        evidence: [],
      },
    ],
  };
  const library = new File([JSON.stringify(standard)], "规范.json");
  await expect(readKnowledgeDraft("project", "case-library", library)).rejects.toThrow();
  await expect(readKnowledgeDraft("project", "standard-library", library)).resolves.toMatchObject({
    count: 1,
    candidatePackage: standard,
  });
  const file = new File([JSON.stringify(candidatePackage)], "首版.json");
  await expect(readKnowledgeDraft("other", "process-model", file)).rejects.toThrow();
  await expect(readKnowledgeDraft("project", "risk-mechanism", file)).rejects.toThrow();
  const draft = await readKnowledgeDraft("project", "process-model", file);
  expect(draft.count).toBe(1);
  expect(prepareKnowledgeDraft("project", draft)).toMatchObject({
    branch: "knowledge-modeling.submit-revision",
    envelope: { payload: { candidatePackage } },
  });
});

it("首版评分包仅可在本工程结构化评分规则目录登记待复核成员", async () => {
  const projectRevisionRef = {
    kind: "project-revision",
    reference: { entityId: "project", versionId: "1" },
  };
  const pkg = {
    projectId: "project",
    projectRevisionRef,
    sources: [{}],
    members: [{ rule: { reviewStatus: "pending" } }],
  };
  const file = (data: unknown) => new File([JSON.stringify(data)], "规则.json");
  const type = "structured-scoring-rule";
  const draft = await readKnowledgeDraft("project", type, file(pkg));
  expect(draft.target).toEqual(projectRevisionRef);
  expect(prepareKnowledgeDraft("project", draft).envelope.payload).toEqual({
    candidatePackage: pkg,
  });
  await expect(readKnowledgeDraft("other", type, file(pkg))).rejects.toThrow();
  await expect(readKnowledgeDraft("project", "applicable-rule-set", file(pkg))).rejects.toThrow();
  await expect(
    readKnowledgeDraft(
      "project",
      type,
      file({ ...pkg, members: [{ rule: { reviewStatus: "approved" } }] }),
    ),
  ).rejects.toThrow();
});

it("只准备本工程当前修订、同组且类型唯一的配置，保留逐项证据", async () => {
  const project = { entityId: "project", versionId: "1" };
  const candidatePackage = {
    definitionType: "weight-set",
    projectRevisionRef: { kind: "project-revision", reference: project },
    configurationSetRef: { entityId: "group", versionId: "1" },
  };
  const item = {
    candidatePackage,
    evidenceReferences: [
      {
        sourceVersion: { entityId: "source", versionId: "1" },
        locator: { sourceSegmentId: "segment" },
      },
    ],
  };
  const file = (...items: unknown[]) => new File([JSON.stringify(items)], "配置.json");
  const [draft] = await readConfigurationDrafts(project, file(item));
  expect(prepareKnowledgeDraft("project", draft!).envelope.payload).toEqual(item);
  const revision = {
    ...item,
    baseReleaseRef: { kind: "knowledge-release", reference: { entityId: "old", versionId: "2" } },
  };
  const [updated] = await readConfigurationDrafts(project, file(revision));
  expect(prepareKnowledgeDraft("project", updated!).envelope.payload).toEqual(revision);
  for (const invalid of [
    file(),
    file(item, item),
    file({ ...item, evidenceReferences: [] }),
    file(item, {
      ...item,
      candidatePackage: {
        ...candidatePackage,
        definitionType: "risk-matrix",
        configurationSetRef: { entityId: "other", versionId: "1" },
      },
    }),
  ])
    await expect(readConfigurationDrafts(project, invalid)).rejects.toThrow();
  for (const other of [
    { ...project, entityId: "other" },
    { ...project, versionId: "2" },
  ])
    await expect(readConfigurationDrafts(other, file(item))).rejects.toThrow();
});

it("系统知识治理命令经系统级入口提交并校验对应结果", async () => {
  const releaseRef = {
    kind: "knowledge-release",
    reference: { entityId: "release-1", versionId: "v1" },
  };
  const command = prepareSystemKnowledgeGovernanceCommand({
    kind: "deactivate-release",
    releaseRef,
    reasonCode: "superseded",
  });
  const fetcher = vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(
      JSON.stringify({
        kind: "succeeded",
        result: { kind: "release", knowledgeReleaseRef: releaseRef },
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    ),
  );
  try {
    const result = await sendSystemKnowledgeGovernanceCommand(command);
    expect(result).toMatchObject({ kind: "succeeded", result: { kind: "release" } });
    const [url, init] = fetcher.mock.calls[0]!;
    expect(String(url)).toContain("/api/v1/operations/knowledge/commands");
    expect(JSON.parse(String(init?.body))).toMatchObject({
      scope: "system",
      action: { kind: "deactivate-release", releaseRef },
    });
  } finally {
    fetcher.mockRestore();
  }
});

it("独立页面在同一时刻生成不同命令身份，冻结请求仍保留原身份", async () => {
  const clock = vi.spyOn(Date, "now").mockReturnValue(1794800000000);
  try {
    vi.resetModules();
    const first = await import("../src/api/client.js");
    const command = first.prepareCommand({
      projectId: "project",
      branch: "source-import",
      payload: {},
    });
    vi.resetModules();
    const second = await import("../src/api/client.js");
    const other = second.prepareCommand({
      projectId: "project",
      branch: "source-import",
      payload: {},
    });
    expect(other.envelope.commandId).not.toBe(command.envelope.commandId);
    expect(command.envelope.idempotencyKey).toBe(command.envelope.commandId);
    expect(command.envelope.commandId.length).toBeLessThanOrEqual(200);
  } finally {
    clock.mockRestore();
  }
});

it("已装配的查询路由不会因查询参数被当作模块缺失", async () => {
  const fetcher = vi.fn(
    async () =>
      new Response(
        JSON.stringify({
          paths: {
            "/api/v1/projects/{projectId}/rule-compilation": { get: {} },
          },
        }),
        { status: 200 },
      ),
  );
  expect(
    await isRouteUnavailableResponse({
      status: 404,
      method: "GET",
      path: "/api/v1/projects/project/rule-compilation?query=%7B%7D",
      fetcher,
    }),
  ).toBe(false);
});

it("报告预览按唯一契约保留原规则依据和读取时状态", async () => {
  const ref = (kind: string, id: string) => ({ kind, reference: { entityId: id, versionId: "1" } });
  const sourceRef = ref("query-result", "report-source"),
    policyRef = { entityId: "report-policy", versionId: "1" };
  const fact = {
    kind: "report-fact",
    workflowRunRef: ref("workflow-run", "parent"),
    factRef: ref("risk-assessment-record", "record"),
    auditTrailRef: ref("audit-trail", "audit"),
    projectRuleBases: [
      {
        status: "superseded",
        basis: {
          kind: "governed",
          runRef: ref("workflow-run", "actual-child"),
          inputSnapshotRef: ref("assessment-input-snapshot", "original-input"),
          bindings: [
            {
              scopeId: "scope",
              releaseRef: ref("knowledge-release", "original-release"),
              documentRef: ref("content-artifact", "original-document"),
            },
          ],
          ruleFactSetRef: ref("content-artifact", "accepted-facts"),
        },
      },
    ],
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            kind: "succeeded",
            result: {
              kind: "preview",
              sourceRef,
              queryType: "risk-overview",
              items: [fact],
              scope: {
                projectRevisionRef: ref("project-revision", "revision"),
                spatialScopeRefs: [ref("spatial-scope", "space")],
                asOfRecordedAt: "2030-01-01T00:00:00Z",
              },
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
    ),
  );
  try {
    expect(
      (
        await readReportPreview("project", {
          queryResultRef: sourceRef,
          exportPolicyRef: policyRef,
        })
      ).ruleFacts,
    ).toEqual([fact]);
  } finally {
    vi.unstubAllGlobals();
  }
});

it("公共检索结果保留原件、解析及块身份，不投影为工程来源版本", async () => {
  const ref = (kind: string, entityId: string) => ({
    kind,
    reference: { entityId, versionId: "v1" },
  });
  const queryRef = ref("knowledge-query-result", "public-query");
  const generation = ref("retrieval-generation", "public-generation");
  const source = {
    kind: "material-text",
    ownerScope: { kind: "system" },
    materialId: "public-material",
    publicationRef: ref("knowledge-release", "public-release"),
    blockId: "public-block",
    evidence: {
      kind: "file",
      originalRef: ref("material-original", "public-original"),
      parseResultRef: ref("material-parse-result", "public-parse"),
      locator: {
        sourceSegmentId: "public-segment",
        location: { kind: "document", pageNumber: 1, headingPath: ["合成资料"] },
      },
    },
  };
  const fetcher = vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(
      JSON.stringify({
        kind: "succeeded",
        result: {
          kind: "hybrid-evidence",
          schemaVersion: "2",
          knowledgeQueryResultRef: queryRef,
          generationRefs: [generation],
          policyRef: { entityId: "policy", versionId: "v1" },
          topK: 1,
          hits: [
            {
              rank: 1,
              memberRef: ref("retrieval-member", "public-member"),
              source,
              denseContribution: 0.2,
              bm25Contribution: 0.3,
              fusionScore: 0.5,
            },
          ],
        },
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    ),
  );
  try {
    const view = await readRetrievalResult("project-1", queryRef);
    expect(view).toMatchObject({
      kind: "hybrid-evidence",
      generationRefs: [generation],
      hits: [
        {
          source,
          sourceKind: "material-text",
          sourceReleaseRef: source.publicationRef,
          sourceEntryId: source.blockId,
          evidenceSourceVersionRefs: [],
        },
      ],
    });
    expect(view).not.toHaveProperty("generationRef");
  } finally {
    fetcher.mockRestore();
  }
});

it("both HTTP clients notify the session owner on expiry and retain ordinary access denials", async () => {
  const target = Object.assign(new EventTarget(), {
    location: { pathname: "/projects/documents" },
  });
  const expired = vi.fn();
  target.addEventListener(SESSION_REQUIRED_EVENT, expired);
  vi.stubGlobal("window", target);
  try {
    const signal = new AbortController().signal;
    const client = createC09Client({ fetcher: async () => new Response("", { status: 401 }) });
    await expect(client.introspectSession(signal)).rejects.toBeInstanceOf(C09HttpError);
    vi.stubGlobal("fetch", async () => new Response("", { status: 401 }));
    await expect(
      postRaw({ path: "/api/v1/projects/p/source-documents/queries", body: {} }),
    ).rejects.toBeDefined();
    expect(expired).toHaveBeenCalledTimes(2);
    vi.stubGlobal("fetch", async () => new Response("", { status: 403 }));
    await expect(
      postRaw({ path: "/api/v1/projects/p/source-documents/queries", body: {} }),
    ).rejects.toBeDefined();
    expect(expired).toHaveBeenCalledTimes(2);
  } finally {
    vi.unstubAllGlobals();
  }
});

import {
  C37_SYSTEM_OPERATION_IDS_V1,
  createC09SystemOperation,
  isC37SystemOperationIdV1,
  C09HttpError,
  createC09Client,
  createCommandOperation,
  decodeSessionMetadata,
  makeSafeHttpError,
  type C09Fetch,
} from "../src/api/http.js";
import {
  C09RouteUnavailableError,
  deriveOpenApiAvailability,
  intersectOperationAvailability,
  normalizeOpenApiPath,
} from "../src/api/openapi.js";
import {
  listSystemAccounts,
  prepareCreateSystemAccount,
  prepareReviseMaterialLibraryGrant,
  sendAdministrationCommand,
} from "../src/api/agentAuditOperations.js";
import {
  prepareEngineeringWorkspaceRevision,
  readEngineeringWorkspaceContext,
  sendEngineeringWorkspaceRevision,
} from "../src/api/engineeringWorkspace.js";
import {
  buildScoringRevision,
  prepareScoringRevision,
  readAssessmentScoringReview,
  sendScoringRevision,
  type ScoringCandidateView,
  type ScoringContextView,
  type ScoringItemDraft,
} from "../src/api/assessmentScoring.js";

const NOW = "2026-01-01T00:00:00.000Z";

describe("rule fact review client", () => {
  const target = RuleFactReviewTargetV1Schema.parse({
    kind: "task",
    agentTaskRef: {
      kind: "agent-task",
      reference: { entityId: "task-1", versionId: "v1" },
      taskType: "rule-fact-extraction",
      triggerMode: "embedded",
      modelDeploymentRef: { entityId: "model", versionId: "v1" },
      promptTemplateRef: { entityId: "prompt", versionId: "v1" },
      toolPolicyRef: { entityId: "tools", versionId: "v1" },
      budgetPolicyRef: { entityId: "budget", versionId: "v1" },
      incrementSchemaRef: { entityId: "increment", versionId: "v1" },
      validationPolicyRef: { entityId: "validation", versionId: "v1" },
    },
  });
  const artifact = (entityId: string) => ({
    kind: "content-artifact" as const,
    reference: { entityId, versionId: "v1" },
  });
  const source = RuleRuntimeFactSourceV1Schema.parse({
    kind: "document-statement",
    evidence: {
      kind: "file",
      originalRef: {
        kind: "material-original",
        reference: { entityId: "original", versionId: "v1" },
      },
      parseResultRef: {
        kind: "material-parse-result",
        reference: { entityId: "parse", versionId: "v1" },
      },
      locator: {
        sourceSegmentId: "segment",
        location: { kind: "document", pageNumber: 1, headingPath: ["合成资料"] },
      },
    },
  });

  it("sends exact task target, page bounds and revision reference", async () => {
    const response = {
      kind: "facts",
      target,
      manifestRef: artifact("manifest"),
      revisionRef: artifact("revision"),
      totalCount: 0,
      rows: [],
    };
    const fetcher = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response(JSON.stringify({ kind: "succeeded", result: response }), { status: 200 }),
      );
    try {
      await readRuleFactReview("project-1", {
        kind: "facts",
        target,
        offset: 25,
        limit: 10,
        revisionRef: artifact("revision"),
      });
      expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toEqual({
        kind: "facts",
        target,
        offset: 25,
        limit: 10,
        revisionRef: artifact("revision"),
      });
    } finally {
      fetcher.mockRestore();
    }
  });

  it("reads a required source and returns its registered body", async () => {
    const body = {
      kind: "source",
      source: {
        kind: "semantic",
        source,
        evidence: source.kind === "document-statement" ? [source.evidence] : [],
        text: "真实登记正文",
      },
    };
    const fetcher = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response(JSON.stringify({ kind: "succeeded", result: body }), { status: 200 }),
      );
    try {
      await readRuleFactReview("project-1", {
        kind: "source",
        target,
        requirementId: "req-1",
        source,
      });
      expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toEqual({
        kind: "source",
        target,
        requirementId: "req-1",
        source,
      });
    } finally {
      fetcher.mockRestore();
    }
  });

  it("prepares offline and retries the same revision command", async () => {
    const fetcher = vi.spyOn(globalThis, "fetch");
    const prepared = prepareRuleFactRevision({
      projectId: "project-1",
      candidateRef: artifact("candidate"),
      replacements: [
        {
          operation: "propose-fact",
          requirementId: "req-1",
          source,
          value: "修订值",
          rationale: "核对原文",
        },
      ],
      reason: "核实来源",
    });
    expect(fetcher).not.toHaveBeenCalled();
    const result = {
      revisionRef: artifact("revision"),
      revisedCandidateRef: artifact("revised"),
      validationRef: artifact("validation"),
    };
    fetcher.mockImplementation(
      async () => new Response(JSON.stringify({ kind: "succeeded", result }), { status: 200 }),
    );
    try {
      await sendRuleFactRevision(prepared);
      await sendRuleFactRevision(prepared);
      expect(String(fetcher.mock.calls[0]?.[0])).toContain("/rule-facts/revisions");
      expect(fetcher.mock.calls[0]?.[1]?.body).toBe(fetcher.mock.calls[1]?.[1]?.body);
      expect(await sendRuleFactRevision(prepared)).toEqual(result);
    } finally {
      fetcher.mockRestore();
    }
  });

  it("closes invalid request and response shapes", async () => {
    await expect(
      readRuleFactReview("project-1", {
        kind: "source",
        target,
        requirementId: "req-1",
        source: {} as never,
      }),
    ).rejects.toBeInstanceOf(C09HttpError);
    const fetcher = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ kind: "succeeded", result: { kind: "facts" } }), {
        status: 200,
      }),
    );
    try {
      await expect(
        readRuleFactReview("project-1", { kind: "facts", target }),
      ).rejects.toBeInstanceOf(C09HttpError);
    } finally {
      fetcher.mockRestore();
    }
  });
});

describe("assessment preparation submission", () => {
  it.each(["initial", "reassessment"] as const)(
    "freezes declared fields before %s and retries original envelopes",
    async (mode) => {
      const ref = (kind: string) => ({ kind, reference: { entityId: kind, versionId: "1" } });
      const input = {
        commandId: `declared-${mode}`,
        unit: {
          businessSpatialScopeRef: {
            kind: "spatial-scope",
            reference: ref("spatial-scope").reference,
          },
          engineeringProcessRef: {
            kind: "engineering-process",
            reference: ref("process").reference,
          },
        } as const,
        entryMode: mode,
        reason: "applicability-metadata" as const,
        changedInputRefs: [ref("applicability-metadata-snapshot") as ContractReferenceV1],
        riskInput: ref("standardized-risk-record"),
        spatialScopeRef: ref("spatial-scope"),
        projectRevisionRef: ref("project-revision"),
        applicabilityMetadataSnapshotRef: ref("applicability-metadata-snapshot"),
        riskSourceVersionRefs: [ref("source-version")],
        sourceFieldFacts: [
          {
            documentType: "construction-log",
            fieldPath: ["support", "facePressureKpa"],
            value: 126,
            evidenceReferences: [
              {
                sourceVersion: ref("source-version").reference,
                locator: { sourceSegmentId: "segment" },
              },
            ],
          },
        ],
        ...(mode === "reassessment"
          ? {
              previousAssessmentRecordRef: ref("risk-assessment-record"),
              reason: "applicability-metadata" as const,
              changedInputRefs: [ref("monitoring-snapshot") as ContractReferenceV1],
            }
          : {}),
      };
      const prepared = prepareStartAssessment("project-1", input);
      const calls: { url: string; body: string }[] = [];
      let failed = false;
      const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
        calls.push({ url: String(url), body: String(init?.body) });
        if (failed)
          return new Response(JSON.stringify({ error: { code: "BUSINESS_BLOCKED" } }), {
            status: 409,
            headers: { "content-type": "application/json" },
          });
        return new Response(
          JSON.stringify({
            kind: "succeeded",
            result: String(url).includes("assessment-preparation")
              ? {
                  kind: "assessment-preparation",
                  assessmentPreparationSnapshotRef: ref("assessment-preparation-snapshot"),
                }
              : { workflowRunRef: ref("workflow-run"), disposition: "created" },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      });
      try {
        expect(calls).toHaveLength(0);
        await sendStartAssessment(prepared);
        await sendStartAssessment(prepared);
        expect(calls[0]?.url).toContain("engineering-data.assessment-preparation");
        expect(calls[1]?.url).toContain(`risk-assessment.${mode}`);
        for (const call of calls)
          expect(JSON.parse(call.body)).toMatchObject({
            unit: input.unit,
            requestedSpatialScopeRefs: [],
          });
        expect(JSON.parse(calls[0]!.body).payload).toMatchObject({
          sourceFieldFacts: input.sourceFieldFacts,
          entryMode: mode === "initial" ? "assess" : "reassess",
        });
        expect(JSON.parse(calls[1]!.body).payload.preparationSnapshotRef).toEqual(
          ref("assessment-preparation-snapshot"),
        );
        expect(calls[0]?.body).toBe(calls[2]?.body);
        expect(calls[1]?.body).toBe(calls[3]?.body);
        failed = true;
        await expect(sendStartAssessment(prepared)).rejects.toBeInstanceOf(C09HttpError);
        expect(calls).toHaveLength(5);
      } finally {
        fetcher.mockRestore();
      }
    },
  );
});
const resultRef: ContractReferenceV1 = {
  kind: "source-delivery",
  reference: { entityId: "delivery-1", versionId: "v1" },
};

const command = createCommandOperation<
  {
    projectId: string;
    requestedSpatialScopeRefs: readonly [];
    requestedSourceVersionRefs: readonly [];
    commandId: string;
    idempotencyKey: string;
    issuedAt: string;
    payload: { value: number };
  },
  ContractReferenceV1
>({
  operationId: "test.register-source",
  branch: "engineering-data.register-source-delivery",
  encode: (request) => ({ schemaVersion: "1", ...request }),
  decode: (response) => response as ContractReferenceV1,
});

const sessionMetadata = {
  schemaVersion: "1",
  sessionRef: { entityId: "session-1", versionId: "v1" },
  accountRef: { entityId: "account-1", versionId: "v1" },
  passwordChangeRequired: false,
  restricted: false,
  expiresAt: NOW,
};

describe("C10 C09 HTTP 与 OpenAPI 边界", () => {
  it("反馈资料目录只继承当前工程声明的来源，其他预警目录不扩大范围", async () => {
    const reference = { entityId: "source-1", versionId: "v1" };
    const search = new URLSearchParams({
      project: "p1",
      assessmentSources: JSON.stringify({ projectId: "p1", revisionId: null, refs: [reference] }),
    }).toString();
    vi.stubGlobal("window", { location: { search: `?${search}` } });
    const envelopes: { requestedSourceVersionRefs: unknown[] }[] = [];
    const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async (_input, init) => {
      envelopes.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ kind: "succeeded", result: {} }), {
        headers: { "content-type": "application/json" },
      });
    });
    try {
      await postQuery({
        projectId: "p1",
        branch: "warning-response.read",
        payload: { operation: "feedback-artifact-catalog" },
      });
      await postQuery({
        projectId: "p1",
        branch: "warning-response.read",
        payload: { operation: "task-catalog" },
      });
      await postQuery({
        projectId: "p2",
        branch: "warning-response.read",
        payload: { operation: "feedback-artifact-catalog" },
      });
      expect(envelopes.map((item) => item.requestedSourceVersionRefs)).toEqual([
        [{ kind: "source-version", reference }],
        [],
        [],
      ]);
    } finally {
      fetcher.mockRestore();
      vi.unstubAllGlobals();
    }
  });
  it("管理命令重试发送完全相同的冻结信封，包括 issuedAt", async () => {
    const bodies: unknown[] = [];
    const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async (_input, init) => {
      bodies.push(init?.body);
      return new Response(
        JSON.stringify({
          kind: "succeeded",
          result: { resultRef: { entityId: "account-new", versionId: "1" } },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });
    try {
      const request = prepareCreateSystemAccount({
        loginName: "new-account",
        displayName: "新账号",
        password: "Riskflow-Test-2030!",
      });
      await sendAdministrationCommand(request);
      await sendAdministrationCommand(request);
      expect(bodies).toHaveLength(2);
      expect(bodies[1]).toBe(bodies[0]);
      expect(JSON.parse(String(bodies[0])).issuedAt).toBe(request.issuedAt);
    } finally {
      fetcher.mockRestore();
    }
  });

  it("derives only safe method/path availability and intersects registered operations", () => {
    const availability = deriveOpenApiAvailability({
      openapi: "3.1.0",
      paths: {
        "/api/v1/projects/{projectId}/commands/engineering-data.register-source-delivery": {
          post: {},
        },
        "/api/v1/projects/{projectId}/commands/other": { post: {} },
        "/api/v1/projects/{projectId}/commands/{branch}": { post: {} },
        "/api/v1/projects/{projectId}/commands/unsafe?url=1": { post: {} },
        "https://outside.example/anything": { post: {} },
      },
    });
    expect(normalizeOpenApiPath("/api/v1/projects/{projectId}/commands/x")).toBe(
      "/api/v1/projects/:projectId/commands/x",
    );
    expect(normalizeOpenApiPath("https://outside.example/x")).toBeUndefined();
    expect(availability.routes).toEqual([
      {
        method: "POST",
        normalizedPath:
          "/api/v1/projects/:projectId/commands/engineering-data.register-source-delivery",
      },
      { method: "POST", normalizedPath: "/api/v1/projects/:projectId/commands/other" },
      { method: "POST", normalizedPath: "/api/v1/projects/:projectId/commands/:branch" },
    ]);
    expect(intersectOperationAvailability([command], availability)).toEqual([command]);
    expect(
      intersectOperationAvailability(
        [
          {
            ...command,
            path: "/api/v1/projects/:projectId/commands/missing",
          },
        ],
        availability,
      ),
    ).toEqual([]);
  });

  it("distinguishes an OpenAPI-absent route from an object 404", async () => {
    const document = {
      openapi: "3.1.0",
      paths: {
        "/api/v1/projects/{projectId}/queries/projection.query": { post: {} },
        "/api/v1/openapi.json": { get: {} },
      },
    };
    const fetcher: C09Fetch = async (input) =>
      String(input) === "/api/v1/openapi.json"
        ? new Response(JSON.stringify(document), { status: 200 })
        : new Response("", { status: 404 });

    await expect(
      postRaw({
        path: "/api/v1/projects/project-1/queries/projection.search",
        body: {},
        fetcher,
      }),
    ).rejects.toBeInstanceOf(C09RouteUnavailableError);
    await expect(
      postRaw({
        path: "/api/v1/projects/project-1/queries/projection.query",
        body: {},
        fetcher,
      }),
    ).rejects.toMatchObject({ error: { code: "NOT_FOUND" } });
  });

  it("uses same-origin JSON requests and never exposes a token or arbitrary URL", async () => {
    const calls: Array<{ input: RequestInfo | URL; init: RequestInit | undefined }> = [];
    const fetcher: C09Fetch = async (input, init) => {
      calls.push({ input, init });
      const path = String(input);
      if (path === "/api/v1/session/login")
        return new Response(JSON.stringify(sessionMetadata), { status: 200 });
      return new Response(JSON.stringify(resultRef), { status: 202 });
    };
    const client = createC09Client({ fetcher, operations: [command] });
    const signal = new AbortController().signal;
    await client.login(
      { loginAttemptId: "attempt-1", loginName: "operator", password: "secret" },
      signal,
    );
    const response = await client.submit(
      command,
      {
        projectId: "project-1",
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
        commandId: "command-1",
        idempotencyKey: "idempotency-1",
        issuedAt: NOW,
        payload: { value: 1 },
      },
      signal,
    );
    expect(response.kind).toBe("waiting");
    expect(calls.map((call) => String(call.input))).toEqual([
      "/api/v1/session/login",
      "/api/v1/projects/project-1/commands/engineering-data.register-source-delivery",
    ]);
    const loginBody = JSON.parse(String(calls[0]?.init?.body));
    expect(loginBody).toMatchObject({ loginAttemptId: "attempt-1", loginName: "operator" });
    expect(loginBody).not.toHaveProperty("authorization");
    expect(loginBody).not.toHaveProperty("token");
    expect(calls[0]?.init?.credentials).toBe("same-origin");
    expect(calls[0]?.init?.cache).toBe("no-store");
    expect(calls[0]?.init?.signal).toBe(signal);
    const requestHeaders = new Headers(calls[1]?.init?.headers);
    expect(requestHeaders.get("content-type")).toBe("application/json");
    expect(requestHeaders.get("authorization")).toBeNull();
    const projectBody = JSON.parse(String(calls[1]?.init?.body));
    expect(projectBody).not.toHaveProperty("projectId");
    expect(projectBody).toMatchObject({
      schemaVersion: "1",
      commandId: "command-1",
      idempotencyKey: "idempotency-1",
    });

    const beforeUnknown = calls.length;
    const unknown = createCommandOperation<{ projectId: string }, ContractReferenceV1>({
      operationId: "test.unknown",
      branch: "engineering-data.register-monitoring-batch",
      encode: (request) => request,
      decode: (response) => response as ContractReferenceV1,
    });
    await expect(client.submit(unknown, { projectId: "project-1" }, signal)).rejects.toBeInstanceOf(
      C09HttpError,
    );
    expect(calls).toHaveLength(beforeUnknown);
    await expect(
      client.submit(
        command,
        {
          projectId: "project/unsafe",
          requestedSpatialScopeRefs: [],
          requestedSourceVersionRefs: [],
          commandId: "command-1",
          idempotencyKey: "idempotency-1",
          issuedAt: NOW,
          payload: { value: 1 },
        },
        signal,
      ),
    ).rejects.toBeInstanceOf(C09HttpError);
    expect(calls).toHaveLength(beforeUnknown);
  });

  it("introspects the current session over GET without a body or client-held identity", async () => {
    const calls: Array<{ input: RequestInfo | URL; init: RequestInit | undefined }> = [];
    const client = createC09Client({
      fetcher: async (input, init) => {
        calls.push({ input, init });
        if (String(input) === "/api/v1/session")
          return new Response(JSON.stringify(sessionMetadata), { status: 200 });
        return new Response(JSON.stringify({}), { status: 401 });
      },
    });
    const signal = new AbortController().signal;
    const metadata = await client.introspectSession(signal);

    expect(metadata).toEqual(sessionMetadata);
    expect(calls).toHaveLength(1);
    const call = calls[0]!;
    expect(String(call.input)).toBe("/api/v1/session");
    expect(call.init?.method).toBe("GET");
    // 自省没有请求体：身份只来自同源安全 Cookie，客户端不持也不发任何会话凭证。
    expect(call.init?.body).toBeUndefined();
    expect(call.init?.credentials).toBe("same-origin");
    expect(call.init?.cache).toBe("no-store");
    const headers = new Headers(call.init?.headers);
    expect(headers.get("authorization")).toBeNull();
    expect(headers.get("content-type")).toBeNull();

    const anonymous = createC09Client({ fetcher: async () => new Response("", { status: 401 }) });
    await expect(anonymous.introspectSession(signal)).rejects.toBeInstanceOf(C09HttpError);
  });

  it.each([
    ["Date.parse shorthand", { expiresAt: "1" }],
    ["out-of-range calendar date", { expiresAt: "2030-02-30T00:00:00.000Z" }],
    ["unexpected token field", { sessionToken: "must-not-be-accepted" }],
  ])("rejects malformed session metadata: %s", (_case, patch) => {
    expect(() => decodeSessionMetadata({ ...sessionMetadata, ...patch })).toThrow();
  });

  it("reads the current project access presentation over GET without client-declared identity", async () => {
    const calls: Array<{ input: RequestInfo | URL; init: RequestInit | undefined }> = [];
    const client = createC09Client({
      fetcher: async (input, init) => {
        calls.push({ input, init });
        return new Response(
          JSON.stringify({
            schemaVersion: "2",
            projectId: "project-1",
            actions: ["read-project-business-facts", "read-audit-and-trace"],
            authorizationPolicyRef: { entityId: "access-policy", versionId: "v2" },
          }),
          { status: 200 },
        );
      },
    });
    const signal = new AbortController().signal;
    const presentation = await client.readProjectAccessPresentation("project-1", signal);

    expect(presentation.projectId).toBe("project-1");
    expect(presentation.actions).toEqual(["read-project-business-facts", "read-audit-and-trace"]);
    const call = calls[0]!;
    expect(String(call.input)).toBe("/api/v1/projects/project-1/access");
    expect(call.init?.method).toBe("GET");
    // 无请求体、无 Authorization：客户端不能借这条读面声明 actor、角色或能力。
    expect(call.init?.body).toBeUndefined();
    const headers = new Headers(call.init?.headers);
    expect(headers.get("authorization")).toBeNull();
    expect(call.init?.credentials).toBe("same-origin");
  });

  it("入口能力读面：路径不可注入、响应形状漂移与不可用都不伪造成空能力", async () => {
    const signal = new AbortController().signal;
    const client = createC09Client({
      fetcher: async () => new Response("", { status: 404 }),
    });
    // 服务端未注入该接缝时按统一未找到失败，而不是返回空集合。
    await expect(client.readProjectAccessPresentation("project-1", signal)).rejects.toBeInstanceOf(
      C09HttpError,
    );

    // 工程标识不能带路径分隔符：专用方法不是通用 URL 查询器。
    await expect(
      client.readProjectAccessPresentation("project-1/../../admin", signal),
    ).rejects.toBeInstanceOf(C09HttpError);

    const drifted = createC09Client({
      fetcher: async () =>
        new Response(
          JSON.stringify({
            schemaVersion: "2",
            projectId: "project-1",
            actions: ["read-audit-and-trace"],
            authorizationPolicyRef: { entityId: "access-policy", versionId: "v2" },
            roles: ["reviewer"],
          }),
          { status: 200 },
        ),
    });
    await expect(drifted.readProjectAccessPresentation("project-1", signal)).rejects.toBeInstanceOf(
      C09HttpError,
    );
  });

  it("reduces malformed and public C09 errors to safe stable fields", async () => {
    const safe = makeSafeHttpError({
      requestId: "request-1",
      code: "TRANSIENT_FAILURE",
      retryable: true,
      occurredAt: NOW,
      references: [resultRef],
    });
    const client = createC09Client({
      fetcher: async () =>
        new Response(JSON.stringify({ ...safe, message: "database password", stack: "secret" }), {
          status: 503,
          headers: { "x-request-id": "header-request" },
        }),
      operations: [command],
    });
    let error: C09HttpError | undefined;
    try {
      await client.submit(
        command,
        {
          projectId: "project-1",
          requestedSpatialScopeRefs: [],
          requestedSourceVersionRefs: [],
          commandId: "command-1",
          idempotencyKey: "idempotency-1",
          issuedAt: NOW,
          payload: { value: 1 },
        },
        new AbortController().signal,
      );
    } catch (caught) {
      if (caught instanceof C09HttpError) error = caught;
    }
    expect(error?.error).toMatchObject({
      code: "TRANSIENT_FAILURE",
      retryable: true,
      requestId: "request-1",
    });
    expect(error?.error).not.toHaveProperty("message");
    expect(error?.error).not.toHaveProperty("stack");
    expect(error?.message).toBe("TRANSIENT_FAILURE");
  });
});

describe("C37 闭合 system operation", () => {
  it("四条系统操作固定路径，不经过工程模板", () => {
    expect([...C37_SYSTEM_OPERATION_IDS_V1]).toEqual([
      "administration.read",
      "administration.query",
      "administration.command",
      "operations.query",
    ]);
    expect(
      createC09SystemOperation({
        operationId: "administration.read",
        mode: "query",
        method: "GET",
        encode: (input) => input,
        decode: (response) => response,
      }).path,
    ).toBe("/api/v1/administration");
    expect(
      createC09SystemOperation({
        operationId: "operations.query",
        mode: "query",
        method: "POST",
        encode: (input) => input,
        decode: (response) => response,
      }).path,
    ).toBe("/api/v1/operations/queries");
  });

  it("目录外的 id 一律拒绝，不提供任意 URL 方法", () => {
    expect(isC37SystemOperationIdV1("administration.read")).toBe(true);
    expect(isC37SystemOperationIdV1("administration.delete")).toBe(false);
    expect(isC37SystemOperationIdV1("https://evil.example/steal")).toBe(false);
  });

  it("工程工作区请求只走四条固定路径，重试发送同一份冻结信封", async () => {
    const calls: { url: string; body: unknown }[] = [];
    const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      calls.push({ url: String(input), body: init?.body });
      return new Response(
        JSON.stringify({
          kind: "succeeded",
          result: {
            kind: "context",
            projectId: "project-1",
            project: null,
            spatial: null,
            spatialScopes: [],
            missingApplicabilityDimensions: ["施工工法数据", "地层条件数据", "工程阶段数据"],
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });
    try {
      const context = await readEngineeringWorkspaceContext("project-1", {});
      expect(context.project).toBeNull();
      expect(calls[0]?.url).toContain("/api/v1/projects/project-1/engineering-workspace/queries");
      const body = JSON.parse(String(calls[0]?.body)) as Record<string, unknown>;
      expect(body).not.toHaveProperty("sessionToken");
      expect(body).not.toHaveProperty("authorization");
      expect(body.payload).toMatchObject({ kind: "context" });

      const prepared = prepareEngineeringWorkspaceRevision("project-1", {
        kind: "project",
        expectedVersion: "none",
        name: "一号工程",
        lifecycle: "preparing",
        applicabilityMetadata: {
          constructionMethod: "method-1",
          stratumCondition: "stratum-1",
          engineeringStage: "stage-1",
        },
        effectivePeriod: { validFrom: NOW },
      });
      await sendEngineeringWorkspaceRevision(prepared);
      await sendEngineeringWorkspaceRevision(prepared);
      expect(calls[1]?.url).toContain("/api/v1/projects/project-1/engineering-workspace/commands");
      expect(calls[1]?.body).toBe(calls[2]?.body);
    } finally {
      fetcher.mockRestore();
    }
  });

  it("系统操作一律要求会话", () => {
    expect(
      createC09SystemOperation({
        operationId: "administration.command",
        mode: "command",
        method: "POST",
        encode: (input) => input,
        decode: (response) => response,
      }).requiresSession,
    ).toBe(true);
  });
});

describe("identification run review-group read", () => {
  it("sends the exact group and decodes candidate body", async () => {
    const reviewGroupRef = {
      kind: "identification-group" as const,
      reference: { entityId: "group-1", versionId: "v3" },
    };
    const output = {
      riskSource: "source-1",
      riskFactor: "factor-1",
      riskEvent: "event-1",
      riskElementRelations: [
        { sourceElement: "source-1", relation: "triggers", targetElement: "event-1" },
      ],
      evidenceLocator: { sourceSegmentId: "segment-1" },
      modelConfidence: 0.87,
    };
    const calls: { url: string; body: string }[] = [];
    const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      calls.push({ url: String(url), body: String(init?.body) });
      return new Response(
        JSON.stringify({
          kind: "succeeded",
          result: {
            kind: "run-read",
            runRef: { kind: "workflow-run", reference: { entityId: "run-1", versionId: "v1" } },
            stage: "review",
            status: "waiting",
            stageEntries: [],
            workItemCoverage: [],
            mergeGroups: [],
            agentTaskRefs: [],
            approvalSubmissionRefs: [],
            resultCounts: {
              plannedWorkItemCount: 1,
              completedWorkItemCount: 1,
              failedWorkItemCount: 0,
              zeroResultCount: 0,
              acceptedCount: 0,
              pendingReviewCount: 1,
              rejectedCount: 0,
            },
            acceptedRiskRecordRefs: [],
            pendingReviewGroupRefs: [reviewGroupRef],
            rejectedGroupRefs: [],
            revisedCandidateRefs: [
              {
                kind: "identification-candidate-set",
                reference: { entityId: "candidate-set-1", versionId: "v2" },
              },
            ],
            reviewCandidates: [
              {
                candidateRef: {
                  kind: "content-artifact",
                  reference: { entityId: "candidate-artifact-1", versionId: "v1" },
                },
                candidateId: "candidate-1",
                candidateVersion: 2,
                nodeId: "node-1",
                output,
              },
            ],
            startedBy: "account-1",
            startedAt: NOW,
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });
    try {
      const run = await readIdentificationRun("project-1", {
        runId: "run-1",
        reviewGroupRef,
      });
      expect(calls[0]?.url).toContain("risk-identification.run-read");
      expect(JSON.parse(calls[0]!.body).payload).toEqual({
        runId: "run-1",
        reviewGroupRef,
      });
      expect(run.reviewCandidates?.[0]).toMatchObject({
        candidateId: "candidate-1",
        candidateVersion: 2,
        nodeId: "node-1",
        output,
      });
    } finally {
      fetcher.mockRestore();
    }
  });
});

describe("治理评分来源解码", () => {
  it("读取工程编制来源与精确条款，同时保留旧资料绑定", async () => {
    const reference = (entityId: string, versionId: string) => ({ entityId, versionId });
    const kindReference = (kind: string, entityId: string, versionId: string) => ({
      kind,
      reference: reference(entityId, versionId),
    });
    const inventoryRef = reference("inventory-1", "v2");
    const rule = (ruleId: string, evidenceLocator: Record<string, unknown>) => ({
      ruleId,
      indicatorItem: `${ruleId}-indicator`,
      applicabilityConditions: {
        constructionMethod: ["shield"],
        stratumCondition: ["soil"],
        engineeringStage: ["construction"],
      },
      scoringThresholds: [{ thresholdId: "threshold-1", score: 5, operator: "gte", value: 10 }],
      gradeIntervals: [{ grade: "level-1", lowerBound: 0, upperBound: 10 }],
      exceptionClauses: [],
      evidenceLocator,
      ruleVersion: reference(ruleId, "v3"),
      reviewStatus: "approved",
    });
    const fetcher = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          kind: "succeeded",
          result: {
            kind: "read-definition-release",
            releaseRef: kindReference("knowledge-release", "release-1", "v1"),
            definitionRef: kindReference("knowledge-definition", "definition-1", "v1"),
            definitionType: "structured-scoring-rule",
            revisionRef: kindReference("knowledge-revision", "revision-1", "v1"),
            effectiveFrom: NOW,
            evidenceReferences: [],
            body: {
              definitionType: "structured-scoring-rule",
              members: [
                {
                  indicatorName: "围岩变形",
                  rule: rule("compiled-rule", {
                    kind: "project-rule-clause",
                    clauseInventoryRef: inventoryRef,
                    clauseId: "clause-1",
                  }),
                  binding: {
                    kind: "project-rule-compilation",
                    sessionRef: kindReference("rule-compilation-session", "session-1", "v1"),
                    draftRef: kindReference("project-rule-draft", "draft-1", "v1"),
                    clauseInventoryRef: inventoryRef,
                    clauseInventoryArtifactRef: kindReference(
                      "content-artifact",
                      "inventory-artifact-1",
                      "v1",
                    ),
                    inputManifestRef: kindReference("content-artifact", "input-1", "v1"),
                    sourceIds: ["material-1", "confirmed-text-1"],
                    evidenceReferences: [
                      {
                        kind: "project-rule-clause",
                        clauseInventoryRef: inventoryRef,
                        clauseId: "clause-1",
                      },
                      {
                        kind: "file",
                        originalRef: kindReference("material-original", "material-1", "v1"),
                        parseResultRef: kindReference("material-parse-result", "parse-1", "v1"),
                        locator: {
                          sourceSegmentId: "segment-7",
                          location: { kind: "document", headingPath: ["第 3 章"] },
                        },
                      },
                    ],
                    agentTaskRef: {
                      ...kindReference("agent-task", "agent-task-1", "v1"),
                      taskType: "project-rule-compilation",
                      triggerMode: "embedded",
                      modelDeploymentRef: reference("model-1", "v1"),
                      promptTemplateRef: reference("prompt-1", "v1"),
                      toolPolicyRef: reference("tools-1", "v1"),
                      budgetPolicyRef: reference("budget-1", "v1"),
                      incrementSchemaRef: reference("increment-1", "v1"),
                      validationPolicyRef: reference("validation-1", "v1"),
                    },
                    validationArtifactRef: kindReference(
                      "content-artifact",
                      "validation-artifact-1",
                      "v1",
                    ),
                  },
                },
                {
                  rule: rule("legacy-rule", { sourceSegmentId: "legacy-segment" }),
                  binding: {
                    sourceVersionRef: kindReference("source-version", "legacy-source", "v1"),
                    evidenceReferences: [
                      {
                        locator: { sourceSegmentId: "legacy-segment" },
                        sourceVersion: reference("legacy-source", "v1"),
                      },
                    ],
                  },
                },
              ],
            },
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    try {
      const release = await readKnowledgeRelease("project-1", {
        kind: "knowledge-release",
        reference: reference("release-1", "v1"),
      });
      expect(release.body.definitionType).toBe("structured-scoring-rule");
      if (release.body.definitionType !== "structured-scoring-rule") return;
      const [compiled, legacy] = release.body.members;
      expect(compiled?.rule.evidenceLocator).toEqual({
        kind: "project-rule-clause",
        clauseInventoryRef: inventoryRef,
        clauseId: "clause-1",
      });
      expect(compiled?.binding).toMatchObject({
        kind: "project-rule-compilation",
        sourceIds: ["material-1", "confirmed-text-1"],
        evidenceReferences: [
          { kind: "project-rule-clause", clauseId: "clause-1" },
          { kind: "file", locator: { sourceSegmentId: "segment-7" } },
        ],
      });
      expect(compiled?.binding).not.toHaveProperty("sourceVersionRef");
      expect(legacy?.rule.evidenceLocator).toEqual({ sourceSegmentId: "legacy-segment" });
      expect(legacy?.binding).toEqual({
        sourceVersionRef: { entityId: "legacy-source", versionId: "v1" },
        evidenceReferences: [
          {
            sourceSegmentId: "legacy-segment",
            sourceVersionRef: { entityId: "legacy-source", versionId: "v1" },
          },
        ],
      });
    } finally {
      fetcher.mockRestore();
    }
  });

  it("按精确发布读取共享候选及 V2 evidence，项目规则集走专用读取", async () => {
    const reference = (entityId: string, versionId: string) => ({ entityId, versionId });
    const kindReference = (kind: string, entityId: string, versionId: string) => ({
      kind,
      reference: reference(entityId, versionId),
    });
    const evidence = {
      kind: "file",
      originalRef: kindReference("material-original", "original-1", "v1"),
      parseResultRef: kindReference("material-parse-result", "parse-1", "v1"),
      locator: {
        sourceSegmentId: "segment-1",
        location: { kind: "document", headingPath: ["依据"] },
      },
    };
    const candidateArtifactRef = kindReference("content-artifact", "candidate-1", "v1");
    const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const body = JSON.parse(String(init?.body)) as { payload: { operation: string } };
      const projectRuleSet = body.payload.operation === "read-project-rule-set-release";
      return new Response(
        JSON.stringify({
          kind: "succeeded",
          result: {
            kind: projectRuleSet
              ? "read-project-rule-set-release"
              : "read-shareable-definition-release",
            releaseRef: kindReference("knowledge-release", "release-1", "v1"),
            definitionRef: kindReference("knowledge-definition", "definition-1", "v1"),
            definitionType: projectRuleSet ? "project-rule-set" : "structured-scoring-rule",
            candidateArtifactRef,
            candidateEvidenceReferences: [evidence],
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });
    try {
      const ref = kindReference("knowledge-release", "release-1", "v1");
      const general = await readShareableKnowledgeRelease("project-1", ref);
      const rules = await readPublishedProjectRuleSet("project-1", ref);
      expect(general.candidateArtifactRef).toEqual(candidateArtifactRef);
      expect(general.candidateEvidenceReferences).toEqual([evidence]);
      expect(rules.definitionType).toBe("project-rule-set");
      expect(rules.candidateEvidenceReferences).toEqual([evidence]);
      const requests = fetcher.mock.calls.map(
        ([, init]) => JSON.parse(String(init?.body)) as { payload: { operation: string } },
      );
      expect(requests.map((request) => request.payload.operation)).toEqual([
        "read-shareable-definition-release",
        "read-project-rule-set-release",
      ]);
    } finally {
      fetcher.mockRestore();
    }
  });
});

const scoringEvidenceReference = {
  locator: { sourceSegmentId: "S1" },
  sourceVersion: { entityId: "source-1", versionId: "v1" },
} as const;

const scoringContextFixture: ScoringContextView = {
  indicators: [
    {
      indicatorId: "IND-1",
      name: "围岩变形",
      valueKind: "numeric",
      canonicalUnit: "mm",
      rubric: {
        instruction: "按监测变形量判断",
        allowNumericEstimation: true,
        requireReview: true,
        evidenceRequirements: ["监测数值", "量测单位"],
        levels: [
          { levelId: "L1", description: "轻微", minScore: 20, maxScore: 40 },
          { levelId: "L2", description: "明显", minScore: 40, maxScore: 60 },
        ],
      },
    },
    {
      indicatorId: "IND-2",
      name: "支护完好性",
      valueKind: "ordinal",
      rubric: {
        instruction: "按现场检查记录判断",
        allowNumericEstimation: false,
        requireReview: false,
        evidenceRequirements: ["现场检查记录"],
        levels: [{ levelId: "L1", description: "完好", minScore: 80, maxScore: 100 }],
      },
    },
    {
      indicatorId: "IND-3",
      name: "超前支护",
      valueKind: "ordinal",
      rubric: {
        instruction: "按超前支护记录判断",
        allowNumericEstimation: false,
        requireReview: false,
        evidenceRequirements: ["超前支护记录"],
        levels: [{ levelId: "L1", description: "到位", minScore: 80, maxScore: 100 }],
      },
    },
  ],
  evidence: [
    {
      evidenceId: "E1",
      evidenceReference: scoringEvidenceReference,
      text: "监测变形量 12mm",
    },
    {
      evidenceId: "E2",
      evidenceReference: {
        locator: { sourceSegmentId: "S2" },
        sourceVersion: { entityId: "source-1", versionId: "v1" },
      },
      text: "现场检查记录缺失",
    },
  ],
};

const scoringCandidateFixture: ScoringCandidateView = {
  items: [
    {
      indicatorId: "IND-1",
      status: "scored",
      levelId: "L2",
      baseScore: 50,
      judgedValue: 12,
      unit: "mm",
      evidenceReferences: [scoringEvidenceReference],
      reason: "监测值落在明显变形区间",
      issues: [],
      evidenceRequirementsCovered: [0],
    },
    {
      indicatorId: "IND-2",
      status: "scored",
      levelId: "L1",
      baseScore: 90,
      evidenceReferences: [
        {
          locator: { sourceSegmentId: "S2" },
          sourceVersion: { entityId: "source-1", versionId: "v1" },
        },
      ],
      reason: "现场检查记录显示支护完好",
      issues: [],
      evidenceRequirementsCovered: [0],
    },
    {
      indicatorId: "IND-3",
      status: "insufficient-evidence",
      evidenceReferences: [],
      reason: "缺少超前支护记录",
      issues: ["insufficient-evidence"],
      evidenceRequirementsCovered: [],
    },
  ],
};

const scoringDraftOf = (patch: Partial<ScoringItemDraft>): ScoringItemDraft => ({
  levelId: "L2",
  baseScore: "50",
  judgedValue: "12",
  reason: "监测值落在明显变形区间",
  evidenceIds: ["E1"],
  coveredRequirements: [],
  ...patch,
});

describe("评分复核窄读与修订命令", () => {
  it("评分读只发 scoring-read 操作并按评分工件解码", async () => {
    const calls: { url: string; body: string }[] = [];
    const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      calls.push({ url: String(url), body: String(init?.body) });
      return new Response(
        JSON.stringify({
          kind: "succeeded",
          result: {
            kind: "scoring-read",
            contextRef: {
              kind: "content-artifact",
              reference: { entityId: "context-1", versionId: "v1" },
            },
            candidateRef: {
              kind: "content-artifact",
              reference: { entityId: "candidate-1", versionId: "v1" },
            },
            context: {
              indicators: scoringContextFixture.indicators.map((indicator) => ({
                indicatorId: indicator.indicatorId,
                name: indicator.name,
                valueKind: indicator.valueKind,
                ...(indicator.canonicalUnit === undefined
                  ? {}
                  : { canonicalUnit: indicator.canonicalUnit }),
                rule: { judgmentRubric: indicator.rubric },
              })),
              evidence: scoringContextFixture.evidence,
            },
            candidate: { items: scoringCandidateFixture.items },
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });
    try {
      const review = await readAssessmentScoringReview("project-1", {
        contextRef: { entityId: "context-1", versionId: "v1" },
        candidateRef: { entityId: "candidate-1", versionId: "v1" },
      });
      expect(calls[0]?.url).toContain("/queries/risk-assessment.read");
      expect(JSON.parse(calls[0]!.body).payload).toEqual({
        operation: "scoring-read",
        contextRef: {
          kind: "content-artifact",
          reference: { entityId: "context-1", versionId: "v1" },
        },
        candidateRef: {
          kind: "content-artifact",
          reference: { entityId: "candidate-1", versionId: "v1" },
        },
      });
      expect(review.context.indicators[0]?.rubric.levels[1]?.levelId).toBe("L2");
      expect(review.candidate.items[0]?.evidenceReferences[0]?.locator.sourceSegmentId).toBe("S1");
    } finally {
      fetcher.mockRestore();
    }
  });

  const scoringSubmission = {
    unit: {
      businessSpatialScopeRef: {
        kind: "spatial-scope",
        reference: { entityId: "business-section", versionId: "v1" },
      },
      engineeringProcessRef: {
        kind: "engineering-process",
        reference: { entityId: "process", versionId: "v1" },
      },
    },
    projectId: "project-1",
    approvalSubmissionRef: {
      kind: "approval-submission",
      reference: { entityId: "submit-1", versionId: "v1" },
      approvalPoint: "scoring-acceptance",
      targetRef: {
        kind: "content-artifact",
        reference: { entityId: "candidate-1", versionId: "v1" },
      },
    },
  } as const;

  it("修订命令走评分所有者分支，载荷不带 kind 包装且每次编辑取新身份", () => {
    const input = {
      detail: scoringSubmission,
      items: [
        {
          indicatorId: "IND-1",
          levelId: "L2",
          baseScore: 50,
          reason: "改判依据",
          evidenceReferences: [scoringEvidenceReference],
          evidenceRequirementsCovered: [0],
        },
      ],
    };
    const first = prepareScoringRevision(input);
    const second = prepareScoringRevision(input);
    expect(first.branch).toBe("risk-assessment.revise-scoring");
    expect(first.envelope.payload).not.toHaveProperty("kind");
    expect(first.envelope.payload).toMatchObject({
      approvalSubmissionRef: scoringSubmission.approvalSubmissionRef,
      targetRef: scoringSubmission.approvalSubmissionRef.targetRef,
      reason: "改判依据",
    });
    expect(first.envelope.idempotencyKey).toBe(first.envelope.commandId);
    expect(first.envelope.commandId).not.toBe(second.envelope.commandId);
  });

  it("改判成功取回决定引用，服务端失败按其错误码收口", async () => {
    const prepared = prepareScoringRevision({
      detail: scoringSubmission,
      items: [
        {
          indicatorId: "IND-1",
          levelId: "L2",
          baseScore: 50,
          reason: "改判依据",
          evidenceReferences: [scoringEvidenceReference],
          evidenceRequirementsCovered: [0],
        },
      ],
    });
    const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      expect(String(url)).toContain("/commands/risk-assessment.revise-scoring");
      expect(JSON.parse(String(init?.body)).payload).not.toHaveProperty("kind");
      return new Response(
        JSON.stringify({
          kind: "succeeded",
          result: {
            kind: "decided",
            approvalDecisionRef: {
              kind: "approval-decision",
              reference: { entityId: "candidate-2", versionId: "v2" },
            },
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });
    try {
      await expect(sendScoringRevision(prepared)).resolves.toEqual({
        kind: "approval-decision",
        reference: { entityId: "candidate-2", versionId: "v2" },
      });
    } finally {
      fetcher.mockRestore();
    }

    const failing = vi.spyOn(globalThis, "fetch").mockImplementation(
      async () =>
        new Response(JSON.stringify({ kind: "failed", error: { code: "BUSINESS_BLOCKED" } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    );
    try {
      await expect(sendScoringRevision(prepared)).rejects.toBeInstanceOf(C09HttpError);
    } finally {
      failing.mockRestore();
    }
  });

  it("改判载荷只提交实际改判项，缺证据与未确认覆盖都不放行", () => {
    const unchanged = buildScoringRevision({
      context: scoringContextFixture,
      candidate: scoringCandidateFixture,
      drafts: { "IND-1": scoringDraftOf({}) },
    });
    expect(unchanged.ok).toBe(false);
    expect(unchanged.items).toHaveLength(0);

    const revised = buildScoringRevision({
      context: scoringContextFixture,
      candidate: scoringCandidateFixture,
      drafts: {
        "IND-1": scoringDraftOf({ baseScore: "45", coveredRequirements: [0] }),
        "IND-2": scoringDraftOf({
          levelId: "L1",
          baseScore: "90",
          judgedValue: "",
          evidenceIds: ["E2"],
          reason: "现场检查记录显示支护完好",
          coveredRequirements: [0],
        }),
        "IND-3": scoringDraftOf({
          levelId: "",
          baseScore: "",
          judgedValue: "",
          reason: "",
          evidenceIds: [],
        }),
      },
    });
    expect(revised.ok).toBe(true);
    expect(revised.items).toHaveLength(1);
    expect(revised.items[0]).toMatchObject({
      indicatorId: "IND-1",
      levelId: "L2",
      baseScore: 45,
      reason: "监测值落在明显变形区间",
      evidenceRequirementsCovered: [0],
    });
    expect(revised.items[0]?.evidenceReferences).toEqual([scoringEvidenceReference]);

    const recoverable = buildScoringRevision({
      context: scoringContextFixture,
      candidate: scoringCandidateFixture,
      drafts: {
        "IND-3": scoringDraftOf({
          levelId: "L1",
          baseScore: "85",
          judgedValue: "",
          reason: "复核原资料并补充本项工程依据",
          evidenceIds: ["E2"],
          coveredRequirements: [0],
        }),
      },
    });
    expect(recoverable.ok).toBe(true);
    expect(recoverable.items[0]).toMatchObject({
      indicatorId: "IND-3",
      levelId: "L1",
      baseScore: 85,
    });

    const withoutEvidence = buildScoringRevision({
      context: scoringContextFixture,
      candidate: scoringCandidateFixture,
      drafts: {
        "IND-1": scoringDraftOf({
          baseScore: "45",
          evidenceIds: [],
          coveredRequirements: [0],
        }),
      },
    });
    expect(withoutEvidence.ok).toBe(false);
    expect(withoutEvidence.issues[0]?.message).toContain("不能凭经验给分");

    const withoutCoverage = buildScoringRevision({
      context: scoringContextFixture,
      candidate: scoringCandidateFixture,
      drafts: { "IND-1": scoringDraftOf({ baseScore: "45" }) },
    });
    expect(withoutCoverage.ok).toBe(false);
    expect(withoutCoverage.issues[0]?.message).toContain("证据要求");

    const outOfRange = buildScoringRevision({
      context: scoringContextFixture,
      candidate: scoringCandidateFixture,
      drafts: {
        "IND-1": scoringDraftOf({
          baseScore: "90",
          coveredRequirements: [0],
        }),
      },
    });
    expect(outOfRange.ok).toBe(false);
    expect(outOfRange.issues[0]?.message).toContain("之间");

    const withEstimate = buildScoringRevision({
      context: scoringContextFixture,
      candidate: scoringCandidateFixture,
      drafts: {
        "IND-1": scoringDraftOf({
          baseScore: "45",
          judgedValue: "13",
          coveredRequirements: [0],
        }),
      },
    });
    expect(withEstimate.ok).toBe(true);
    expect(withEstimate.items[0]?.judgedValue).toBe(13);
    expect(withEstimate.items[0]?.unit).toBe("mm");

    const forbiddenEstimate = buildScoringRevision({
      context: scoringContextFixture,
      candidate: scoringCandidateFixture,
      drafts: {
        "IND-2": scoringDraftOf({
          levelId: "L1",
          baseScore: "85",
          judgedValue: "88",
          evidenceIds: ["E2"],
          coveredRequirements: [0],
        }),
      },
    });
    expect(forbiddenEstimate.ok).toBe(false);
    expect(forbiddenEstimate.issues[0]?.message).toContain("不允许数值估计");
  });
});

const materialReceipt = {
  resultRef: {
    kind: "content-artifact",
    reference: { entityId: "artifact-1", versionId: "v1" },
  },
  auditEntryId: "audit-1",
  eventRefs: [],
  replayed: false,
};

const materialBatch = {
  batchId: "batch-1",
  revision: 1,
  createdAt: NOW,
  updatedAt: NOW,
  items: [],
};

const materialAdoption = {
  adoptionId: "adoption-1",
  revision: 2,
  projectId: "project-1",
  spatialScopeRefs: [
    { kind: "spatial-scope", reference: { entityId: "scope-1", versionId: "v1" } },
  ],
  originalRef: {
    kind: "material-original",
    reference: { entityId: "material-1", versionId: "v1" },
  },
  publicationRef: {
    kind: "knowledge-release",
    reference: { entityId: "release-1", versionId: "v1" },
  },
  status: "active",
  validFrom: NOW,
  audit: { actorId: "account-1", action: "material-adoption", recordedAt: NOW },
};

describe("materials 公共读取与命令", () => {
  it("公共原件字节沿同一会话传输读取，不作JSON解码", async () => {
    const fetcher = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response("original bytes", { headers: { "content-type": "text/plain" } }),
      );
    try {
      const signal = new AbortController().signal;
      const blob = await readMaterialOriginalBytes("original-1", "1", signal);
      expect(await blob.text()).toBe("original bytes");
      const url = new URL(String(fetcher.mock.calls[0]?.[0]), "http://localhost");
      expect(url.pathname).toBe(materialOriginalPath("original-1", "1"));
      expect(url.searchParams.get("kind")).toBe("original");
      expect(fetcher.mock.calls[0]?.[1]).toMatchObject({
        credentials: "same-origin",
        cache: "no-store",
        signal,
      });
    } finally {
      fetcher.mockRestore();
    }
  });
  it("reads public imports and catalog with bounded flat query fields", async () => {
    const fetcher = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(
        async () => new Response(JSON.stringify({ kind: "batches", items: [] }), { status: 200 }),
      );
    try {
      const signal = new AbortController().signal;
      await readMaterialImports({ kind: "list" }, signal);
      const url = new URL(String(fetcher.mock.calls[0]?.[0]), "http://localhost");
      expect(url.pathname).toBe("/api/v1/material-library/source-imports");
      expect(url.searchParams.get("kind")).toBe("list");
      expect(url.searchParams.get("limit")).toBe("50");
      expect(url.searchParams.has("query")).toBe(false);
      expect(fetcher.mock.calls[0]?.[1]?.signal).toBe(signal);
      expect(fetcher.mock.calls[0]?.[1]?.body).toBeUndefined();
    } finally {
      fetcher.mockRestore();
    }

    const catalogFetcher = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () => new Response(JSON.stringify({ items: [] }), { status: 200 }));
    try {
      await readMaterialCatalog({ search: "支护 规范", category: "standard" });
      const url = new URL(String(catalogFetcher.mock.calls[0]?.[0]), "http://localhost");
      expect(url.pathname).toBe("/api/v1/material-library/materials");
      expect(url.searchParams.get("search")).toBe("支护 规范");
      expect(url.searchParams.get("category")).toBe("standard");
      expect(url.searchParams.get("limit")).toBe("50");
      expect(url.searchParams.has("query")).toBe(false);
    } finally {
      catalogFetcher.mockRestore();
    }
  });

  it("freezes public import identity and rejects invalid commands before sending", async () => {
    const prepared = prepareMaterialImport({
      kind: "create-batch",
      batchId: "batch-1",
      files: [{ itemId: "file-1", fileName: "规范.csv", mediaType: "text/csv", byteLength: 8 }],
    });
    expect(prepared.commandId).toBe(prepared.idempotencyKey);
    expect(prepared.payload.files[0]?.category).toBe("reference");
    expect(prepared).not.toHaveProperty("projectId");
    expect(prepared).not.toHaveProperty("ownerScope");

    const fetcher = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(
        async () =>
          new Response(JSON.stringify({ kind: "batch", batch: materialBatch }), { status: 200 }),
      );
    try {
      await sendMaterialImport(prepared);
      await sendMaterialImport(prepared);
      expect(fetcher.mock.calls[0]?.[0]).toBe("/api/v1/material-library/source-imports");
      expect(fetcher.mock.calls[0]?.[1]?.body).toBe(fetcher.mock.calls[1]?.[1]?.body);
      expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toEqual(prepared);
    } finally {
      fetcher.mockRestore();
    }

    const rejected = vi.spyOn(globalThis, "fetch");
    try {
      await expect(
        sendMaterialImport({ ...prepared, commandId: "" } as never),
      ).rejects.toBeDefined();
      expect(rejected).not.toHaveBeenCalled();
    } finally {
      rejected.mockRestore();
    }
  });

  it("sends exact adoption refs and decodes the server receipt", async () => {
    const command = prepareMaterialAdoptionCommand("project-1", {
      kind: "adopt",
      adoptionId: "adoption-1",
      expectedRevision: 0,
      publicationRef: materialAdoption.publicationRef,
      spatialScopeRefs: materialAdoption.spatialScopeRefs,
      validFrom: NOW,
    });
    expect(command.commandId).toBe(command.idempotencyKey);
    expect(command.action.publicationRef).toEqual(materialAdoption.publicationRef);
    expect(command).not.toHaveProperty("projectId");
    expect(command).not.toHaveProperty("actorId");
    expect(command).not.toHaveProperty("authorization");

    const fetcher = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify(materialReceipt), { status: 200 }));
    try {
      await expect(sendMaterialAdoptionCommand("project-1", command)).resolves.toEqual(
        materialReceipt,
      );
      expect(fetcher.mock.calls[0]?.[0]).toBe("/api/v1/projects/project-1/material-adoptions");
      expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toEqual(command);
    } finally {
      fetcher.mockRestore();
    }
  });

  it("keeps adoption revision in GET query and decodes the exact record", async () => {
    const fetcher = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ kind: "adoption", adoption: materialAdoption }), {
        status: 200,
      }),
    );
    try {
      await expect(
        readMaterialAdoptions("project-1", {
          kind: "adoption",
          adoptionId: "adoption-1",
          revision: 2,
        }),
      ).resolves.toEqual({ kind: "adoption", adoption: materialAdoption });
      expect(fetcher.mock.calls[0]?.[0]).toBe(
        "/api/v1/projects/project-1/material-adoptions?kind=adoption&adoptionId=adoption-1&revision=2",
      );
    } finally {
      fetcher.mockRestore();
    }
  });

  it("sends material commands once and decodes the receipt", async () => {
    const command = prepareMaterialCommand({
      kind: "create-material",
      materialId: "material-1",
      category: "standard",
      fileName: "规范.pdf",
    });
    expect(command.commandId).toBe(command.idempotencyKey);
    const fetcher = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify(materialReceipt), { status: 200 }));
    try {
      await expect(sendMaterialCommand(command)).resolves.toEqual(materialReceipt);
      expect(fetcher.mock.calls[0]?.[0]).toBe("/api/v1/material-library/commands");
      expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toEqual(command);
    } finally {
      fetcher.mockRestore();
    }
  });

  it("reads public document JSON but never fetches the original stream", async () => {
    const content = {
      kind: "content",
      originalRef: materialAdoption.originalRef,
      parseResultRef: {
        kind: "material-parse-result",
        reference: { entityId: "parse-1", versionId: "v1" },
      },
      blocks: [],
      totalBlocks: 0,
    };
    const fetcher = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify(content), { status: 200 }));
    try {
      await expect(
        readMaterialDocument("material-1", "v1", {
          kind: "content",
          parseResultId: "parse-1",
          parseResultVersionId: "v1",
        }),
      ).resolves.toEqual(content);
      const url = String(fetcher.mock.calls[0]?.[0]);
      expect(url).toContain("/api/v1/material-library/materials/material-1/originals/v1?");
      const params = new URL(url, "http://localhost").searchParams;
      expect(params.get("kind")).toBe("content");
      expect(params.get("parseResultId")).toBe("parse-1");
      expect(params.get("parseResultVersionId")).toBe("v1");
      expect(params.get("limit")).toBe("50");
    } finally {
      fetcher.mockRestore();
    }

    const originalFetcher = vi.spyOn(globalThis, "fetch");
    try {
      await expect(
        readMaterialDocument("material-1", "v1", { kind: "original" }),
      ).rejects.toBeInstanceOf(C09HttpError);
      expect(originalFetcher).not.toHaveBeenCalled();
    } finally {
      originalFetcher.mockRestore();
    }
    expect(() => materialOriginalPath("material/1", "v/1")).toThrow();
    expect(() => materialOriginalPath("material-1", "v/1")).toThrow();
    expect(materialOriginalPath("material-1", "v 1")).toBe(
      "/api/v1/material-library/materials/material-1/originals/v%201",
    );
    expect(materialDocumentPath("material-1", "v1", { kind: "metadata" })).toBe(
      "/api/v1/material-library/materials/material-1/originals/v1?kind=metadata",
    );
  });

  it("rejects a malformed material response", async () => {
    const fetcher = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ kind: "batches", items: [{ batchId: "batch-1" }] }), {
        status: 200,
      }),
    );
    try {
      await expect(readMaterialImports({ kind: "list" })).rejects.toBeDefined();
    } finally {
      fetcher.mockRestore();
    }
  });
});

describe("projectRules 编制命令与 JSON query", () => {
  it("freezes command identity and sends the exact action without client project identity", async () => {
    const command = prepareRuleCompilation("project-1", {
      kind: "submit-feedback",
      sessionId: "session-1",
      expectedRevision: 3,
      feedback: "按真实规范核对",
    });
    expect(command.commandId).toBe(command.idempotencyKey);
    expect(command.action).toEqual({
      kind: "submit-feedback",
      sessionId: "session-1",
      expectedRevision: 3,
      feedback: "按真实规范核对",
    });
    expect(command).not.toHaveProperty("projectId");
    expect(command).not.toHaveProperty("actorId");

    const response = { kind: "commit", receipt: materialReceipt };
    const fetcher = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () => new Response(JSON.stringify(response), { status: 200 }));
    try {
      await sendRuleCompilation("project-1", command);
      await sendRuleCompilation("project-1", command);
      expect(fetcher.mock.calls[0]?.[0]).toBe("/api/v1/projects/project-1/rule-compilation");
      expect(fetcher.mock.calls[0]?.[1]?.body).toBe(fetcher.mock.calls[1]?.[1]?.body);
      expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toEqual(command);
    } finally {
      fetcher.mockRestore();
    }
  });

  it("encodes one complete query parameter and decodes sessions", async () => {
    const fetcher = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response(JSON.stringify({ kind: "sessions", items: [] }), { status: 200 }),
      );
    try {
      const signal = new AbortController().signal;
      await expect(readRuleCompilation("project-1", { kind: "list" }, signal)).resolves.toEqual({
        kind: "sessions",
        items: [],
      });
      const url = new URL(String(fetcher.mock.calls[0]?.[0]), "http://localhost");
      expect(url.pathname).toBe("/api/v1/projects/project-1/rule-compilation");
      expect(url.searchParams.get("query")).toBe(JSON.stringify({ kind: "list", limit: 50 }));
      expect(fetcher.mock.calls[0]?.[1]?.signal).toBe(signal);
      expect(fetcher.mock.calls[0]?.[1]?.body).toBeUndefined();
    } finally {
      fetcher.mockRestore();
    }
  });

  it("rejects invalid commands and malformed read responses", async () => {
    expect(() =>
      prepareRuleCompilation("project-1", {
        kind: "submit-feedback",
        sessionId: "session-1",
        expectedRevision: 0,
        feedback: "无效修订",
      }),
    ).toThrow();
    const fetcher = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response(JSON.stringify({ kind: "sessions", items: [{}] }), { status: 200 }),
      );
    try {
      await expect(readRuleCompilation("project-1", { kind: "list" })).rejects.toBeDefined();
    } finally {
      fetcher.mockRestore();
    }
  });
});

describe("系统管理公共资料维护资格", () => {
  it("账号目录读出维护资格与精确修订，授予命令按真实 expectedVersion 提交并可同键重投", async () => {
    const calls: { url: string; body: unknown }[] = [];
    const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      calls.push({ url: String(input), body: init?.body });
      if (String(input).endsWith("/api/v1/administration/queries")) {
        return new Response(
          JSON.stringify({
            kind: "succeeded",
            result: {
              kind: "accounts",
              items: [
                {
                  accountRef: { entityId: "account-admin", versionId: "3" },
                  loginName: "admin",
                  displayName: "系统管理员",
                  status: "active",
                  passwordChangeRequired: false,
                  materialLibraryAccess: {
                    canMaintain: true,
                    inherited: true,
                    revisionRef: {
                      entityId: "material-library-grant:account-admin",
                      versionId: "1",
                    },
                  },
                },
                {
                  accountRef: { entityId: "account-plain", versionId: "1" },
                  loginName: "plain",
                  displayName: "普通账号",
                  status: "active",
                  passwordChangeRequired: false,
                  materialLibraryAccess: { canMaintain: false, inherited: false },
                },
              ],
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({
          kind: "succeeded",
          result: {
            resultRef: { entityId: "material-library-grant:account-plain", versionId: "1" },
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });
    try {
      const accounts = await listSystemAccounts();
      expect(accounts[0]?.materialLibraryAccess).toEqual({
        canMaintain: true,
        inherited: true,
        revisionRef: { entityId: "material-library-grant:account-admin", versionId: "1" },
      });
      expect(accounts[1]?.materialLibraryAccess).toEqual({
        canMaintain: false,
        inherited: false,
      });

      const grant = prepareReviseMaterialLibraryGrant({
        accountId: "account-plain",
        canMaintain: true,
        expectedVersion: "none",
      });
      expect(grant.payload).toEqual({
        kind: "revise-material-library-grant",
        expectedVersion: "none",
        accountId: "account-plain",
        canMaintain: true,
      });

      await sendAdministrationCommand(grant);
      await sendAdministrationCommand(grant);
      expect(calls[1]?.url).toContain("/api/v1/administration/commands");
      expect(calls[1]?.body).toBe(calls[2]?.body);

      const revoke = prepareReviseMaterialLibraryGrant({
        accountId: "account-admin",
        canMaintain: false,
        expectedVersion: {
          entityId: "material-library-grant:account-admin",
          versionId: "1",
        },
      });
      expect(revoke.payload.expectedVersion).toEqual({
        entityId: "material-library-grant:account-admin",
        versionId: "1",
      });
    } finally {
      fetcher.mockRestore();
    }
  });
});
