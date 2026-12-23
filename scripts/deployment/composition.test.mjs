import { TextEncoder } from "node:util";

import { describe, expect, it, vi } from "vitest";
import {
  AgentTaskTypeV1Schema,
  requiredActionsForBranchV1,
} from "../../packages/contracts/dist/ports/index.js";

import {
  createDeploymentAcceptanceRoutesV1,
  createDeploymentGovernedIdentificationInputV2,
  readUnitRuleOptions,
  createDeploymentRuleTargetReaderV2,
  createDeploymentGovernedRuleRuntimeV2,
  createReviewInputAuthorizer,
  createRiskCandidatePolicyProviderV1,
} from "./composition/identification.mjs";
import { prepareProjectRuleRuntimeSnapshotV2 } from "../../packages/core/dist/project-rules/index.js";
import { RetrievalCorpusSourceV2Schema } from "../../packages/core/dist/retrieval/index.js";
import { DeploymentAuthorizationError } from "../../packages/adapters/dist/auth/index.js";
import {
  createDeploymentManualRuleCheckValidatorV2,
  createDeploymentRuleFactSourceReaderV1,
  createDeploymentIdentificationRuleFactSourcesV1,
  createDeploymentRuleFactExtractionV1,
  createDeploymentIdentificationRuleFactsV1,
} from "./composition/project-rules.mjs";
import {
  fixture as runtimeFactFixture,
  taskFixture as runtimeFactTaskFixture,
} from "../../packages/core/test/project-rules-runtime-facts.fixture.ts";
import { AgentTaskDefinitionRegistry } from "../../packages/core/dist/agent-runtime/index.js";
import {
  CompositionResourcesV1,
  DeploymentCompositionIncompleteError,
  DeploymentCompositionNotReadyError,
  ProductionCompositionRootV1,
  REQUIRED_PRODUCTION_DEPENDENCIES_V1,
  SHARED_AGENT_TASK_KINDS_V1,
  SingleBindingV1,
  missingProductionDependenciesV1,
} from "./runtime.mjs";

const reference = (entityId, versionId) => ({ entityId, versionId });
it("检索审阅冻结原输入与精确父工件的来源，传播缺清单与 C06 拒绝", async () => {
  const grant = (id) => ({ kind: "source-access-grant", reference: reference(id, "1") });
  const scope = { kind: "spatial-scope", reference: reference("section", "2") };
  const current = {
    actorId: "reviewer",
    projectId: "project",
    spatialScopeRefs: [scope],
    sourceAccessGrantRefs: [grant("original")],
  };
  const result = { ...current, sourceAccessGrantRefs: [grant("original"), grant("rule")] };
  const authorize = vi.fn().mockResolvedValue(result);
  const read = vi.fn().mockResolvedValue({
    access: {
      projectId: current.projectId,
      spatialScopeRefs: [scope],
      sourceAccessGrantRefs: result.sourceAccessGrantRefs,
    },
  });
  const freeze = createReviewInputAuthorizer(read, authorize);
  const parent = { kind: "content-artifact", reference: reference("facts", "1") };
  expect(await freeze(current, [parent], "freeze")).toBe(result);
  expect(read).toHaveBeenCalledWith("project", parent);
  expect(authorize).toHaveBeenCalledWith(
    expect.objectContaining({
      branch: "agent-task.start-task",
      actorId: current.actorId,
      projectId: current.projectId,
      requestedSpatialScopeRefs: [scope],
      requestedSourceAccessGrantRefs: result.sourceAccessGrantRefs,
    }),
  );
  authorize.mockRejectedValueOnce(new Error("grant-revoked"));
  await expect(freeze(current, [parent], "denied")).rejects.toThrow("grant-revoked");
  authorize.mockClear();
  read.mockResolvedValueOnce(undefined);
  await expect(freeze(current, [parent], "missing")).rejects.toThrow();
  expect(authorize).not.toHaveBeenCalled();
});
describe("冻结运行事实来源（合成领域读取）", () => {
  it("C24宿主按原输入准备一个任务，部分事实仅放行依赖已满足的工作项", async () => {
    const data = runtimeFactFixture();
    const task = runtimeFactTaskFixture("identification-facts-host");
    const grant = { kind: "source-access-grant", reference: reference("rule-origin", "1") };
    const requirement = data.manifest.requirements[0];
    const content = (id) => ({
      kind: "content-artifact",
      reference: reference(id, `sha256:${"a".repeat(64)}`),
    });
    const factSetRef = content("partial-facts");
    const manifestRef = content("fact-manifest");
    const member = {
      scopeId: "scope-a",
      releaseRef: requirement.ruleSetReleaseRef,
      context: requirement.context,
      rule: {
        ruleId: requirement.ruleRef.entityId,
        versionId: requirement.ruleRef.versionId,
        name: "合成安全条件",
        scopeIds: ["scope-a"],
        applicability: {
          constructionMethod: ["shield"],
          stratumCondition: ["soil"],
          engineeringStage: ["construction"],
        },
        sourceIds: ["report"],
        exceptionRuleRefs: [],
        purpose: "identification-constraint",
        requirement: "核对冻结值",
        requiredEvidence: [],
        assertion: { kind: "literal", value: true },
        assertionSemantics: "engineering-condition",
        inputs: [
          {
            ...data.declaration,
            runtimeBinding: {
              target: { kind: "exact", targetRef: data.targetRef },
              time: { kind: "observed-at" },
              valueSource: { kind: "monitoring-sample" },
            },
          },
        ],
      },
    };
    let manifest;
    const facts = () => ({
      manifest,
      manifestRef,
      factSet: {
        projectId: data.manifest.projectId,
        manifestRef,
        agentTaskRef: task.envelope.agentTaskRef,
        facts: [
          {
            requirementId: manifest.requirements[0].requirementId,
            value: 12,
            unit: "mm",
            source: data.source,
            acceptance: { kind: "deterministic", validationRef: content("validation") },
          },
        ],
        issues: [],
      },
    });
    const extraction = {
      ready: true,
      sources: async () => ({ readSource: async () => ({ kind: "registered" }) }),
      facts: {
        loadFactSet: vi.fn(async () => facts()),
        readAcceptedFactSet: vi.fn(async () => facts()),
      },
    };
    const put = vi.fn(async (_command, stream) => {
      const bytes = [];
      for await (const chunk of stream) bytes.push(chunk);
      manifest = JSON.parse(Buffer.concat(bytes).toString("utf8"));
      return { artifactRef: manifestRef };
    });
    const startTask = vi.fn(async () => ({
      kind: "succeeded",
      result: { agentTaskRef: task.envelope.agentTaskRef },
    }));
    const options = {
      foundation: {
        readArtifactManifest: async (projectId) => ({
          access: { projectId, sourceAccessGrantRefs: [grant] },
        }),
        artifactStore: {
          put,
          open: async () => ({
            completed: Promise.resolve(),
            content: (async function* () {
              yield Buffer.from(JSON.stringify({ agentTaskRef: task.envelope.agentTaskRef }));
            })(),
          }),
        },
      },
      policies: {
        resolveProject: () => ({
          policies: {
            "rule-fact-extraction": {
              incrementSchemaRef: task.envelope.incrementSchemaRef,
              validationPolicyRef: task.envelope.validationPolicyRef,
              budgetPolicy: task.budgetPolicy,
            },
          },
        }),
      },
      ruleStore: { readRuntimeRules: vi.fn(async () => [member]) },
      tasks: { startTask, getTask: async () => task },
      extraction: () => extraction,
      graphAdapter: () => ({
        registrationStore: {
          readRow: async () => ({
            resultKind: "input-snapshot",
            runId: task.envelope.parentRunRef.reference.entityId,
            artifactRef: content("registered-input"),
          }),
        },
      }),
      // 授权按分支声明动作签发：与生产适配器「actions 必须与分支声明完全一致」的口径一致。
      authorize: async (request) => ({
        ...task.envelope.authorization,
        sourceAccessGrantRefs: request.requestedSourceAccessGrantRefs ?? [],
        grantedActions: [...requiredActionsForBranchV1(request.branch)],
      }),
    };
    const runtime = createDeploymentIdentificationRuleFactsV1(options);
    const input = {
      projectId: data.manifest.projectId,
      actorId: task.envelope.actorId,
      requestId: "synthetic-I2-facts",
      requestedAt: data.manifest.createdAt,
      authorization: task.envelope.authorization,
      inputSnapshotRef: data.manifest.inputSnapshotRef,
      inputSnapshot: {
        schemaVersion: "2",
        identificationRunRef: task.envelope.parentRunRef,
        processModelReleaseRef: requirement.context.subject.processModelReleaseRef,
        projectRuleSnapshot: data.manifest.projectRuleSnapshot,
        createdBy: task.envelope.actorId,
        createdAt: data.manifest.createdAt,
        sourceVersionRefs: [],
      },
    };
    expect(await runtime.prepare(input)).toEqual(task.envelope.agentTaskRef);
    expect(startTask).toHaveBeenCalledTimes(1);
    expect(startTask.mock.calls[0][0].authorization.sourceAccessGrantRefs).toEqual([grant]);
    const denied = createDeploymentIdentificationRuleFactsV1({
      ...options,
      authorize: async () => task.envelope.authorization,
    });
    await expect(denied.prepare(input)).rejects.toThrow();
    expect(startTask).toHaveBeenCalledTimes(1);
    expect(put.mock.calls[0][0].parentArtifactRefs).toEqual([content("registered-input")]);
    const scoped = {
      ...input,
      workItem: {
        nodeId: requirement.context.subject.nodeId,
        spatialScopeRefs: [requirement.context.spatialScopeRef],
      },
    };
    expect(await runtime.inspect(scoped)).toEqual({ ready: false });
    expect(
      await runtime.inspect({
        ...scoped,
        workItem: { ...scoped.workItem, nodeId: "unrelated-node" },
      }),
    ).toEqual({ ready: true });
    task.state.status = "waiting-user-confirmation";
    task.execution = { partialResultRef: factSetRef };
    const acceptance = { ...input, agentTaskRef: task.envelope.agentTaskRef, factSetRef };
    await expect(
      runtime.accept({ ...acceptance, factSetRef: content("unselected") }),
    ).rejects.toThrow("RULE_FACT_RESULT_UNAVAILABLE");
    await runtime.accept(acceptance);
    expect(extraction.facts.readAcceptedFactSet).toHaveBeenCalledTimes(1);
    expect(await runtime.inspect({ ...scoped, ruleFactSetRef: factSetRef })).toEqual({
      ready: true,
    });
    const execution = await runtime.readExecution({ ...scoped, ruleFactSetRef: factSetRef });
    expect(execution).toMatchObject({
      factSetRef,
      manifestRef,
      requirements: [{ context: requirement.context }],
      facts: [{ value: 12, source: data.source }],
      constraints: [{ status: "satisfied", blocksCandidate: false }],
    });
    expect(
      await runtime.readExecution({
        ...scoped,
        ruleFactSetRef: factSetRef,
        workItem: { ...scoped.workItem, nodeId: "unrelated-node" },
      }),
    ).toMatchObject({ requirements: [], facts: [], constraints: [] });
    extraction.sources = async () => ({
      readSource: async () => ({ kind: "unavailable", code: "withdrawn" }),
    });
    await expect(runtime.readExecution({ ...scoped, ruleFactSetRef: factSetRef })).rejects.toThrow(
      "RULE_FACT_SOURCE_UNAVAILABLE",
    );
    extraction.ready = false;
    await expect(runtime.prepare(input)).rejects.toMatchObject({
      code: "BUSINESS_BLOCKED",
      blockerKind: "rule-fact-extraction-not-ready",
    });
    member.rule.inputs = [];
    expect(await runtime.prepare(input)).toBeUndefined();
    expect(startTask).toHaveBeenCalledTimes(1);
  });
  it("人工核查无自动绑定不要求机器事实，带绑定或识别约束仍按实际输入阻断", async () => {
    const data = runtimeFactFixture();
    const task = runtimeFactTaskFixture("rule-facts-inspect");
    const requirement = data.manifest.requirements[0];
    const binding = {
      target: { kind: "exact", targetRef: data.targetRef },
      time: { kind: "observed-at" },
      valueSource: { kind: "monitoring-sample" },
    };
    const member = (purpose, input = data.declaration) => ({
      scopeId: "scope-a",
      releaseRef: requirement.ruleSetReleaseRef,
      context: requirement.context,
      rule: {
        ruleId: requirement.ruleRef.entityId,
        versionId: requirement.ruleRef.versionId,
        name: "合成运行规则",
        scopeIds: ["scope-a"],
        applicability: {
          constructionMethod: ["shield"],
          stratumCondition: ["soil"],
          engineeringStage: ["construction"],
        },
        sourceIds: ["report"],
        exceptionRuleRefs: [],
        purpose,
        requirement: "核对运行输入",
        requiredEvidence: purpose === "manual-check" ? ["现场记录"] : [],
        inputs: [input],
        ...(purpose === "manual-check"
          ? { target: "settlement-series" }
          : {
              assertion: { kind: "literal", value: true },
              assertionSemantics: "engineering-condition",
            }),
      },
    });
    let current = member("manual-check");
    let manualCheckReady = false;
    const ruleStore = {
      readRuntimeRules: vi.fn(async () => [current]),
      checkRuntimeSources: vi.fn(async () => ({ ready: true })),
      readRuntimeReadiness: vi.fn(async () => ({ contexts: [{ ready: manualCheckReady }] })),
    };
    const authorize = async (request) => ({
      ...task.envelope.authorization,
      sourceAccessGrantRefs: request.requestedSourceAccessGrantRefs ?? [],
    });
    const input = {
      projectId: data.manifest.projectId,
      actorId: task.envelope.actorId,
      requestId: "synthetic-rule-facts-inspect",
      requestedAt: data.manifest.createdAt,
      authorization: task.envelope.authorization,
      inputSnapshotRef: data.manifest.inputSnapshotRef,
      inputSnapshot: {
        schemaVersion: "2",
        identificationRunRef: task.envelope.parentRunRef,
        processModelReleaseRef: requirement.context.subject.processModelReleaseRef,
        projectRuleSnapshot: data.manifest.projectRuleSnapshot,
        createdBy: task.envelope.actorId,
        createdAt: data.manifest.createdAt,
        sourceVersionRefs: [],
      },
      workItem: {
        nodeId: requirement.context.subject.nodeId,
        spatialScopeRefs: [requirement.context.spatialScopeRef],
      },
    };
    const facts = createDeploymentIdentificationRuleFactsV1({
      foundation: {},
      policies: {},
      ruleStore,
      tasks: {},
      extraction: () => ({}),
      graphAdapter: () => ({}),
      authorize,
    });
    expect(await facts.inspect(input)).toEqual({ ready: true });
    current = member("manual-check", { ...data.declaration, runtimeBinding: binding });
    expect(await facts.inspect(input)).toEqual({ ready: false });
    current = member("identification-constraint");
    expect(await facts.inspect(input)).toEqual({ ready: false });

    current = member("manual-check");
    const governedRules = createDeploymentGovernedRuleRuntimeV2({ ruleStore, authorize });
    expect(await governedRules.inspect(input)).toEqual({ ready: false });
    manualCheckReady = true;
    expect(await governedRules.inspect(input)).toEqual({ ready: true });
  });
  it("从原输入与清洗保留集合生产来源；错父运行或错解析不回退当前成果", async () => {
    const data = runtimeFactFixture();
    const task = runtimeFactTaskFixture("fact-source-producer");
    const grant = { kind: "source-access-grant", reference: reference("rule-origin", "1") };
    const authorize = vi.fn(async () => task.envelope.authorization);
    const requirement = data.manifest.requirements[0];
    const sourceVersionRef = { kind: "source-version", reference: reference("old-document", "1") };
    const segmentSetRef = { kind: "source-segment-set", reference: reference("frozen-set", "1") };
    const snapshot = {
      schemaVersion: "2",
      identificationRunRef: task.envelope.parentRunRef,
      projectRuleSnapshot: data.manifest.projectRuleSnapshot,
      preparationSnapshotRef: {
        kind: "identification-preparation-snapshot",
        reference: reference("preparation", "1"),
      },
    };
    const parse = {
      status: "succeeded",
      originalRef: data.evidence.originalRef,
      parseResultRef: data.evidence.parseResultRef,
      segmentSetRef: segmentSetRef.reference,
    };
    const readRuntimeRules = vi.fn(async () => [
      {
        releaseRef: requirement.ruleSetReleaseRef,
        context: requirement.context,
        rule: {
          ruleId: requirement.ruleRef.entityId,
          versionId: requirement.ruleRef.versionId,
          inputs: [data.declaration],
        },
      },
    ]);
    const readFileEvidence = vi.fn(async () => ({ blocks: [{ text: "保留的真实来源正文" }] }));
    const sources = createDeploymentIdentificationRuleFactSourcesV1({
      readArtifactManifest: async (projectId) => ({
        access: { projectId, sourceAccessGrantRefs: [grant] },
      }),
      inputSnapshots: { readInputSnapshotBody: async () => snapshot },
      cleaningStore: {
        readUnitFactPreparation: async () => ({
          kind: "ok",
          snapshot: {
            unitSelection: { unit: snapshot.unit },
            sourceVersionRefs: [sourceVersionRef],
            includedSourceSegmentSetRefs: [segmentSetRef],
            spatialScopeRefs: [requirement.context.spatialScopeRef],
          },
          result: {
            inputs: [
              { sourceVersionRef, retainedSegmentIds: [data.evidence.locator.sourceSegmentId] },
            ],
          },
        }),
      },
      preparationReader: {
        readExactPreparation: async () => ({
          kind: "ok",
          snapshot: {
            sourceVersionRefs: [sourceVersionRef],
            includedSourceSegmentSetRefs: [segmentSetRef],
            spatialScopeRefs: [requirement.context.spatialScopeRef],
          },
          result: {
            inputs: [
              {
                sourceVersionRef,
                retainedSegmentIds: [data.evidence.locator.sourceSegmentId],
                excludedSegmentIds: ["excluded-segment"],
              },
            ],
          },
        }),
      },
      ruleStore: { readRuntimeRules },
      materials: {
        store: {
          readSourceOriginal: async () => ({ originalRef: data.evidence.originalRef }),
          readSegmentParse: async () => parse,
        },
        artifacts: {
          readParsedDocument: async () => ({
            document: {
              schemaVersion: "2",
              sourceSegments: [
                {
                  sourceSegmentId: data.evidence.locator.sourceSegmentId,
                  locator: data.evidence.locator.location,
                },
                { sourceSegmentId: "excluded-segment", locator: data.evidence.locator.location },
              ],
            },
          }),
          readFileEvidence,
        },
      },
      authorize,
    });
    const ports = await sources(task, data.manifest);
    expect(
      await Promise.all(Array.from({ length: 50 }, () => ports.readInput(requirement))),
    ).toEqual(Array.from({ length: 50 }, () => data.declaration));
    expect(readRuntimeRules).toHaveBeenCalledTimes(1);
    expect(authorize).toHaveBeenCalledWith(
      expect.objectContaining({
        branch: "knowledge-modeling.governance-read",
        requestedSourceAccessGrantRefs: [grant],
      }),
    );
    const page = await ports.listSources({
      manifest: data.manifest,
      requirement,
      offset: 0,
      limit: 50,
    });
    expect(page.sources).toEqual([{ kind: "document-statement", evidence: data.evidence }]);
    expect(
      await ports.readSource({ manifest: data.manifest, requirement, source: page.sources[0] }),
    ).toMatchObject({ kind: "semantic", text: "保留的真实来源正文" });
    expect(
      await ports.readSource({
        manifest: data.manifest,
        requirement,
        source: {
          kind: "document-statement",
          evidence: {
            ...data.evidence,
            locator: { ...data.evidence.locator, sourceSegmentId: "excluded-segment" },
          },
        },
      }),
    ).toMatchObject({ kind: "unavailable", code: "source-outside-frozen-input" });
    const reader = await sources(
      {
        projectId: task.envelope.projectId,
        actorId: "current-reviewer",
        commandId: "review-source-read",
        frozenAuthorization: task.envelope.frozenAuthorization,
      },
      data.manifest,
    );
    expect(
      await reader.readSource({ manifest: data.manifest, requirement, source: page.sources[0] }),
    ).toMatchObject({ kind: "semantic", text: "保留的真实来源正文" });
    expect(readFileEvidence.mock.calls.at(-1)?.[0].principal.actorId).toBe("current-reviewer");
    snapshot.unit = { businessSpatialScopeRef: requirement.context.spatialScopeRef };
    const scoped = await sources(task, data.manifest);
    expect(
      await scoped.listSources({ manifest: data.manifest, requirement, offset: 0, limit: 50 }),
    ).toEqual(page);
    snapshot.identificationRunRef = {
      kind: "workflow-run",
      reference: reference("another-parent", "1"),
    };
    await expect(sources(task, data.manifest)).rejects.toThrow("RULE_FACT_PARENT_INPUT_MISMATCH");
    snapshot.identificationRunRef = task.envelope.parentRunRef;
    parse.segmentSetRef = reference("new-set", "1");
    await expect(sources(task, data.manifest)).rejects.toThrow(
      "RULE_FACT_PREPARATION_PARSE_MISMATCH",
    );
  });

  it("独立策略缺失不注册事实任务；配置齐备才使用原C08注册", () => {
    const task = runtimeFactTaskFixture("fact-registration");
    const registry = new AgentTaskDefinitionRegistry();
    const policy = {
      schemaVersion: "1",
      policyRef: reference("facts", "1"),
      definitionRef: reference("facts-definition", "1"),
      incrementSchemaRef: task.envelope.incrementSchemaRef,
      validationPolicyRef: task.envelope.validationPolicyRef,
      catalogToolRef: reference("catalog", "1"),
      sourceToolRef: reference("source", "1"),
      budgetPolicyRef: task.budgetPolicy.policyRef,
      budgetPolicy: task.budgetPolicy,
    };
    let selected;
    const options = {
      foundation: { config: { projectBindings: [{ projectId: task.envelope.projectId }] } },
      policies: { resolveProject: () => ({ policies: { "rule-fact-extraction": selected } }) },
      registry,
    };
    expect(createDeploymentRuleFactExtractionV1(options)).toEqual({ ready: false });
    selected = policy;
    expect(() => createDeploymentRuleFactExtractionV1(options)).toThrow(
      "DEPLOYMENT_FACT_EXTRACTION_SOURCES_MISSING",
    );
    const composition = createDeploymentRuleFactExtractionV1({
      ...options,
      sources: async () => {
        throw new Error("registration does not read business data");
      },
    });
    expect(composition.ready).toBe(true);
    expect(registry.get("rule-fact-extraction").budgetPolicy).toEqual(task.budgetPolicy);
  });

  it("读取正文、登记观测与精确快照值；不把插值或异时点读数当作实测", async () => {
    const data = runtimeFactFixture();
    const task = runtimeFactTaskFixture("deployment-fact-source");
    const requirement = data.manifest.requirements[0];
    const manual = {
      kind: "manual",
      deliveryRef: { kind: "monitoring-delivery", reference: reference("manual-delivery", "1") },
      recordKey: "row-a",
    };
    const snapshot = {
      projectId: data.manifest.projectId,
      monitoringSnapshotRef: data.source.monitoringSnapshotRef,
      monitoringSeriesRef: data.source.monitoringSeriesRef,
      authorizationSnapshot: { spatialScopeRefs: [requirement.context.spatialScopeRef] },
      window: { from: "2029-12-31T23:00:00Z", to: "2030-01-01T00:00:00Z" },
      evidenceReferences: [data.evidence],
      sampleVersionRefs: [data.source.sampleVersionRef],
      alignedPoints: [
        {
          sampledAt: requirement.timeScope.at,
          status: "available",
          value: 12,
          unit: "mm",
          sourceSampleRefs: [data.source.sampleVersionRef],
        },
      ],
      features: {
        slope: { featureType: "short-term-slope", status: "available", value: 3, unit: "mm/h" },
      },
    };
    const materialArtifacts = {
      readFileEvidence: vi.fn(async () => ({ blocks: [{ text: "原文累计沉降12mm" }] })),
    };
    const record = {
      monitoringBatchRef: { kind: "monitoring-batch", reference: reference("batch", "1") },
      monitoringSeriesRef: data.source.monitoringSeriesRef,
      evidenceReferences: [manual],
      sampledAt: requirement.timeScope.at,
      canonicalValue: 11,
      canonicalUnit: "mm",
    };
    const monitoringStore = {
      readSnapshot: vi.fn(async () => ({
        kind: "succeeded",
        result: { queryResultRef: { kind: "query-result", reference: reference("query", "1") } },
      })),
      resolveSnapshotQuery: vi.fn(async () => ({
        kind: "succeeded",
        result: { kind: "snapshot-query", query: { snapshot } },
      })),
      readDeliveryRecordEvidence: async () => [record],
      readBatchDefinition: async () => ({ spatialScopeRef: requirement.context.spatialScopeRef }),
    };
    const frozen = {
      projectId: data.manifest.projectId,
      inputSnapshotRef: data.manifest.inputSnapshotRef,
      evidenceReferences: [data.evidence, manual],
      monitoringSnapshotRefs: [snapshot.monitoringSnapshotRef],
    };
    const reader = createDeploymentRuleFactSourceReaderV1({
      task,
      frozen,
      readInput: async () => ({ ...data.declaration, allowedSourceKinds: ["file", "manual"] }),
      materialArtifacts,
      monitoringStore,
      authorize: async () => task.envelope.authorization,
    });
    const read = (source, selected = requirement) =>
      reader.readSource({ manifest: data.manifest, requirement: selected, source });
    expect(await read({ kind: "document-statement", evidence: data.evidence })).toMatchObject({
      kind: "semantic",
      text: "原文累计沉降12mm",
    });
    expect(await read({ kind: "registered-observation", evidence: manual })).toMatchObject({
      kind: "registered",
      value: { value: 11, unit: "mm" },
      timeScope: requirement.timeScope,
    });
    expect(await read(data.source)).toMatchObject({
      kind: "registered",
      value: { value: 12, unit: "mm" },
      timeScope: requirement.timeScope,
    });
    expect(
      (await reader.listSources({ manifest: data.manifest, requirement, offset: 0, limit: 2 }))
        .nextOffset,
    ).toBe(2);
    const windowRequirement = { ...requirement, timeScope: { kind: "window", ...snapshot.window } };
    const feature = {
      kind: "monitoring-feature",
      monitoringSnapshotRef: snapshot.monitoringSnapshotRef,
      monitoringSeriesRef: snapshot.monitoringSeriesRef,
      featureType: "short-term-slope",
    };
    for (const [selected, expected] of [
      [{ ...requirement, valueSource: { kind: "monitoring-sample" } }, [data.source]],
      [
        { ...requirement, valueSource: { kind: "evidence" } },
        [
          { kind: "document-statement", evidence: data.evidence },
          { kind: "registered-observation", evidence: manual },
        ],
      ],
      [
        {
          ...windowRequirement,
          valueSource: { kind: "monitoring-feature", featureType: "short-term-slope" },
        },
        [feature],
      ],
    ]) {
      expect(
        (
          await reader.listSources({
            manifest: data.manifest,
            requirement: selected,
            offset: 0,
            limit: 50,
          })
        ).sources,
      ).toEqual(expected);
    }
    expect(await read(feature, windowRequirement)).toMatchObject({
      kind: "registered",
      value: { value: 3, unit: "mm/h" },
      timeScope: windowRequirement.timeScope,
    });
    expect(
      (
        await reader.listSources({
          manifest: data.manifest,
          requirement: windowRequirement,
          offset: 0,
          limit: 50,
        })
      ).sources,
    ).toContainEqual(feature);
    expect(
      await read({
        kind: "model-estimate",
        evidence: [data.evidence, manual],
        explanation: "合成估计依据",
      }),
    ).toMatchObject({ kind: "semantic", text: expect.stringContaining("原文累计沉降12mm") });
    frozen.monitoringSelections = [
      { monitoringSnapshotRef: snapshot.monitoringSnapshotRef, sampleVersionRefs: [] },
    ];
    expect(await read(data.source)).toMatchObject({
      kind: "unavailable",
      code: "source-excluded-by-cleaning",
    });
    expect(await read(feature, windowRequirement)).toMatchObject({
      kind: "unavailable",
      code: "source-excluded-by-cleaning",
    });
    expect(
      (
        await reader.listSources({
          manifest: data.manifest,
          requirement: windowRequirement,
          offset: 0,
          limit: 50,
        })
      ).sources,
    ).not.toContainEqual(feature);
    delete frozen.monitoringSelections;
    snapshot.alignedPoints[0].status = "interpolated";
    expect(await read(data.source)).toMatchObject({ kind: "unavailable" });
    expect(
      (
        await reader.listSources({ manifest: data.manifest, requirement, offset: 0, limit: 50 })
      ).sources.some((source) => source.kind === "monitoring-sample"),
    ).toBe(false);
    const reads = monitoringStore.readSnapshot.mock.calls.length;
    expect(
      await read({
        ...data.source,
        monitoringSnapshotRef: {
          kind: "monitoring-snapshot",
          reference: reference("not-frozen", "1"),
        },
      }),
    ).toMatchObject({ kind: "unavailable", code: "source-outside-frozen-input" });
    expect(monitoringStore.readSnapshot.mock.calls.length).toBe(reads);
    await expect(
      reader.listSources({
        manifest: {
          ...data.manifest,
          inputSnapshotRef: {
            ...data.manifest.inputSnapshotRef,
            reference: reference("other-input", "1"),
          },
        },
        requirement,
        offset: 0,
        limit: 50,
      }),
    ).rejects.toThrow("RULE_FACT_FROZEN_INPUT_MISMATCH");
  });
});
const governedInputFixture = () => {
  const ref = (kind, id) => ({
    kind,
    reference: reference(id, kind === "content-artifact" ? `sha256:${"a".repeat(64)}` : "1"),
  });
  const projectId = "synthetic-governed-project";
  const scopes = [ref("spatial-scope", "space-A"), ref("spatial-scope", "space-B")];
  const projectRevisionRef = ref("project-revision", projectId);
  const applicability = {
    constructionMethod: "盾构",
    stratumCondition: "soil-A",
    engineeringStage: "施工",
  };
  const input = {
    projectId,
    actorId: "synthetic-reader",
    requestId: "synthetic-governed-input",
    requestedAt: "2030-01-01T00:00:00.000Z",
    preparationSnapshotRef: ref("identification-preparation-snapshot", "preparation"),
    processModelReleaseRef: ref("process-model-release", "model"),
    retrievalEvidenceBaseReleaseRef: ref("retrieval-evidence-base-release", "evidence-base"),
    policySet: { retrievalPolicyRef: reference("retrieval-policy", "1") },
  };
  const source = {
    kind: "user-supplement",
    sourceId: "source",
    proposedBy: input.actorId,
    content: "合成规则，待甲方复核",
    confirmed: true,
    recordedAt: input.requestedAt,
  };
  const manual = (ruleId, target, stratumCondition) => ({
    ruleId,
    versionId: "1",
    name: ruleId,
    scopeIds: ["construction"],
    applicability: {
      constructionMethod: ["盾构"],
      stratumCondition: [stratumCondition],
      engineeringStage: ["施工"],
    },
    inputs: [],
    sourceIds: [source.sourceId],
    exceptionRuleRefs: [],
    purpose: "manual-check",
    target,
    requirement: "现场核查",
    requiredEvidence: ["现场记录"],
  });
  const document = {
    schemaVersion: "1",
    reference: reference("rules", "1"),
    projectId,
    projectRevisionRef,
    applicabilitySnapshotRef: ref("applicability-metadata-snapshot", "original-applicability"),
    sources: [source],
    clauseInventoryRef: reference("clauses", "1"),
    members: [manual("workface", "node", "soil-A"), manual("support", "锚杆", "soil-B")],
    coverage: [],
    issues: [],
    configurationRefs: [],
    availableScopes: [
      {
        scopeId: "construction",
        processNodeIds: ["node"],
        spatialScopeRefs: scopes,
        purposes: ["manual-check"],
      },
    ],
  };
  const publications = [
    {
      releaseRef: ref("knowledge-release", "rule-release"),
      documentRef: ref("content-artifact", "rules"),
      document,
    },
  ];
  const manifests = [];
  const options = {
    preparationReader: {
      readExactPreparation: async () => ({
        kind: "ok",
        snapshot: { projectRevisionRef, spatialScopeRefs: scopes, sourceVersionRefs: [] },
      }),
    },
    knowledgeReader: {
      readExact: async ({ releaseRef }) => ({
        kind: "succeeded",
        read: {
          package:
            releaseRef.reference.entityId === "model"
              ? {
                  definitionType: "process-model",
                  nodes: [
                    { nodeId: "node", equipmentRefs: ["刀盘"], structuralComponentRefs: ["锚杆"] },
                  ],
                }
              : releaseRef.reference.entityId === "mechanisms"
                ? { definitionType: "risk-mechanism", mechanisms: [{ nodeIds: ["node"] }] }
                : {
                    definitionType: "retrieval-evidence-base",
                    riskMechanismReleaseRef: ref("risk-mechanism-release", "mechanisms"),
                    standardLibraryReleaseRef: ref("knowledge-release", "standards"),
                    caseLibraryReleaseRef: ref("knowledge-release", "cases"),
                  },
        },
      }),
    },
    contextSource: {
      freezeApplicabilitySnapshot: vi.fn(async ({ spatialScopeRef }) => ({
        kind: "succeeded",
        result: {
          kind: "applicability-snapshot",
          snapshot: {
            snapshotRef: ref("applicability-metadata-snapshot", spatialScopeRef.reference.entityId),
            applicabilityMetadata: {
              ...applicability,
              stratumCondition:
                spatialScopeRef.reference.entityId === "space-A" ? "soil-A" : "soil-B",
            },
          },
        },
      })),
    },
    ruleStore: {
      readPublishedDocuments: async () => ({ items: publications }),
      prepareRuntimeSnapshot: (request) =>
        prepareProjectRuleRuntimeSnapshotV2({
          ...request,
          readPublications: async () => publications,
          readManualChecks: async () => [],
          checkSources: async () => ({ ready: true }),
        }),
    },
    materials: { catalogReader: { read: vi.fn(async () => ({ items: [] })) } },
    frozenFacts: {
      freezeVisibleMembers: vi.fn(async ({ sources }) => {
        sources.forEach((source) => RetrievalCorpusSourceV2Schema.parse(source));
        return { visibleMembersRef: ref("content-artifact", "visible-members") };
      }),
    },
    artifactStore: {
      put: async (command, content) => {
        const chunks = [];
        for await (const chunk of content) chunks.push(chunk);
        manifests.push({ command, body: JSON.parse(Buffer.concat(chunks).toString("utf8")) });
        return { artifactRef: ref("content-artifact", command.artifactId) };
      },
    },
    authorize: async ({ branch, invocationId }) => ({
      schemaVersion: "2",
      authorizationContextRef: ref("authorization-context", invocationId),
      actorId: input.actorId,
      projectId,
      grantedActions: [...requiredActionsForBranchV1(branch)],
      spatialScopeRefs: scopes,
      sourceAccessGrantRefs: [],
      authorizationPolicyRef: reference("policy", "1"),
      decidedAt: input.requestedAt,
      invocation: { kind: "human" },
    }),
    readRetrievalPolicy: async () => ({
      policyRef: input.policySet.retrievalPolicyRef,
      memberLimit: 256,
    }),
  };
  return { input, options, manifests, publications, scopes, ref };
};

describe("I1 领域组合（合成端口与真实规则核心）", () => {
  it.each([
    ["RETRIEVAL_GENERATION_NOT_READY", "retrieval-index-not-ready"],
    ["RETRIEVAL_VISIBLE_MEMBERS_EMPTY", "retrieval-no-visible-members"],
  ])("冻结检索范围时区分等待原因 %s", async (failure, reasonCode) => {
    const f = governedInputFixture();
    f.options.frozenFacts.freezeVisibleMembers.mockRejectedValueOnce(new TypeError(failure));
    const provider = createDeploymentGovernedIdentificationInputV2(f.options);
    expect(await provider.prepare(f.input)).toEqual({ kind: "waiting", reasonCode });
  });

  it.each([
    ["ruleStore", "project-rules-not-ready"],
    ["materials", "retrieval-index-not-ready"],
    ["frozenFacts", "retrieval-index-not-ready"],
  ])("缺少%s时新业务明确等待", async (dependency, reasonCode) => {
    const f = governedInputFixture();
    const provider = createDeploymentGovernedIdentificationInputV2({
      ...f.options,
      [dependency]: undefined,
    });
    expect(await provider.prepare(f.input)).toEqual({ kind: "waiting", reasonCode });
  });

  it("I1与I2共用适用工序；缺实际空间规则时等待，非适用节点不额外阻断", async () => {
    const f = governedInputFixture();
    f.publications[0].document.availableScopes[0].spatialScopeRefs = [f.scopes[0]];
    expect(await createDeploymentGovernedIdentificationInputV2(f.options).prepare(f.input)).toEqual(
      { kind: "waiting", reasonCode: "project-rules-not-ready" },
    );
    expect(f.options.contextSource.freezeApplicabilitySnapshot).not.toHaveBeenCalled();
    f.publications[0].document.availableScopes[0].spatialScopeRefs = f.scopes.map((scope) => ({
      ...scope,
      reference: { ...scope.reference, versionId: "previous" },
    }));
    const originalRead = f.options.knowledgeReader.readExact;
    f.options.knowledgeReader.readExact = async (input) => {
      const read = await originalRead(input);
      if (read.read.package.definitionType === "process-model")
        read.read.package.nodes.push({
          nodeId: "not-applicable",
          equipmentRefs: [],
          structuralComponentRefs: [],
        });
      return read;
    };
    expect(
      await createDeploymentGovernedIdentificationInputV2(f.options).prepare(f.input),
    ).toMatchObject({ kind: "prepared" });
  });

  it("缺少实际工作项的规则context属于范围缺失，不能以空核查集合放行", async () => {
    const f = governedInputFixture();
    const prepared = await createDeploymentGovernedIdentificationInputV2(f.options).prepare(
      f.input,
    );
    const projectRuleSnapshot = {
      ...prepared.context.projectRuleSnapshot,
      bindings: prepared.context.projectRuleSnapshot.bindings.map((binding) => ({
        ...binding,
        contexts: binding.contexts.filter(
          (context) =>
            context.spatialScopeRef.reference.entityId === f.scopes[0].reference.entityId,
        ),
      })),
    };
    const readiness = vi.fn(async () => ({ contexts: [] }));
    const runtime = createDeploymentGovernedRuleRuntimeV2({
      ruleStore: { readRuntimeReadiness: readiness },
      authorize: async () => ({}),
    });
    await expect(
      runtime.inspect({
        ...f.input,
        authorization: { spatialScopeRefs: f.scopes },
        inputSnapshotRef: f.ref("identification-input-snapshot", "input"),
        inputSnapshot: {
          projectRuleSnapshot,
          processModelReleaseRef: f.input.processModelReleaseRef,
        },
        workItem: { nodeId: "node", spatialScopeRefs: [f.scopes[1]] },
      }),
    ).rejects.toMatchObject({
      code: "BUSINESS_BLOCKED",
      blockerKind: "project-rule-context-missing",
    });
    expect(readiness).not.toHaveBeenCalled();
  });

  it("人工核查组合逐项核对三类证据的真实来源和空间，错误引用不放行", async () => {
    const f = governedInputFixture();
    const series = f.ref("monitoring-series", "point");
    const batchRef = f.ref("monitoring-batch", "batch");
    const deliveryRef = f.ref("monitoring-delivery", "delivery");
    const interfaceRef = reference("interface", "1");
    const authorization = {
      projectId: f.input.projectId,
      actorId: f.input.actorId,
      decidedAt: f.input.requestedAt,
    };
    let records = [];
    let batchScope = f.scopes[0];
    let fileProject = f.input.projectId;
    let fileScope = f.scopes[0];
    const validate = createDeploymentManualRuleCheckValidatorV2({
      authorize: async () => authorization,
      monitoringStore: {
        readSeriesRevision: async () => ({
          kind: "succeeded",
          result: { spatialScopeRef: f.scopes[0] },
        }),
        readDeliveryRecordEvidence: async () => records,
        readBatchDefinition: async () => ({ spatialScopeRef: batchScope }),
      },
      materialArtifacts: {
        readFileEvidence: async () => ({
          material: {
            original: {
              ownerScope: { kind: "project", projectId: fileProject },
              materialId: "file",
            },
          },
        }),
      },
      materialStore: {
        coversEvidenceScope: async (id, project, scope) =>
          id === "file" && project === fileProject && scope === fileScope,
      },
    });
    const input = {
      authorization,
      requestId: f.input.requestId,
      scope: { processNodeIds: ["node"] },
      rule: { target: "point" },
      check: {
        targetRef: { kind: "monitoring-point", monitoringSeriesRef: series },
        spatialScopeRef: f.scopes[0],
        evidence: [],
      },
    };
    for (const kind of ["manual", "interface"]) {
      const evidence = {
        kind,
        deliveryRef,
        recordKey: "row",
        ...(kind === "interface" ? { sourceRef: interfaceRef } : {}),
      };
      const record = {
        monitoringBatchRef: batchRef,
        monitoringSeriesRef: series,
        deliverySource: {
          deliveryRef,
          sourceRef: { kind, ...(kind === "interface" ? { sourceRef: interfaceRef } : {}) },
        },
      };
      const request = { ...input, check: { ...input.check, evidence: [evidence] } };
      records = [record];
      expect(await validate(request)).toBe(true);
      records = [];
      expect(await validate(request)).toBe(false);
      records = [record];
      batchScope = f.scopes[1];
      expect(await validate(request)).toBe(false);
      batchScope = f.scopes[0];
      records = [{ ...record, monitoringSeriesRef: f.ref("monitoring-series", "other") }];
      expect(await validate(request)).toBe(false);
      records = [{ ...record, deliverySource: { deliveryRef, sourceRef: { kind: "file" } } }];
      expect(await validate(request)).toBe(false);
      if (kind === "interface") {
        records = [
          {
            ...record,
            deliverySource: {
              deliveryRef,
              sourceRef: { kind, sourceRef: reference("other", "1") },
            },
          },
        ];
        expect(await validate(request)).toBe(false);
      }
    }
    const fileRequest = { ...input, check: { ...input.check, evidence: [{ kind: "file" }] } };
    expect(await validate(fileRequest)).toBe(true);
    fileProject = "other-project";
    expect(await validate(fileRequest)).toBe(false);
    fileProject = f.input.projectId;
    fileScope = f.scopes[1];
    expect(await validate(fileRequest)).toBe(false);
  });

  it("核查目标须匹配精确模型、测点或事件及登记空间", async () => {
    const f = governedInputFixture();
    const model = await f.options.knowledgeReader.readExact({
      releaseRef: f.input.processModelReleaseRef,
    });
    const subject = {
      kind: "process-node",
      processModelReleaseRef: f.input.processModelReleaseRef,
      nodeId: "node",
    };
    const series = f.ref("monitoring-series", "series");
    const riskInput = f.ref("external-risk-event", "event");
    const readExact = vi.fn(async () => model);
    const hasPublishedProcessNode = vi.fn(
      async ({ spatialScopeRef }) => spatialScopeRef === f.scopes[0],
    );
    const reader = createDeploymentRuleTargetReaderV2({
      knowledgeReader: { readExact, hasPublishedProcessNode },
      authorize: async () => ({}),
      monitoringStore: {
        readSeriesRevision: async () => ({
          kind: "succeeded",
          result: { spatialScopeRef: f.scopes[0] },
        }),
      },
      riskInputFacts: {
        readRiskInputFacts: async () => ({
          kind: "succeeded",
          facts: { projectId: f.input.projectId, riskInput },
        }),
      },
      contextSource: {
        readExternalRiskEventScopes: async () => ({ spatialScopeRefs: [f.scopes[0]] }),
      },
    });
    for (const [targetRef, target] of [
      [subject, "node"],
      [
        {
          kind: "equipment",
          processModelReleaseRef: subject.processModelReleaseRef,
          nodeId: "node",
          equipment: "刀盘",
        },
        "刀盘",
      ],
      [
        {
          kind: "structural-component",
          processModelReleaseRef: subject.processModelReleaseRef,
          nodeId: "node",
          component: "锚杆",
        },
        "锚杆",
      ],
      [{ kind: "monitoring-point", monitoringSeriesRef: series }, "series"],
      [{ kind: "risk-event", riskInput }, "event"],
    ]) {
      const input = {
        ...f.input,
        inputSnapshot: { processModelReleaseRef: subject.processModelReleaseRef },
        rule: { target },
        member: { targetRef, context: { subject, spatialScopeRef: f.scopes[0] } },
      };
      expect(await reader(input)).toBe(true);
      expect(await reader({ ...input, rule: { target: "unregistered-target" } })).toBe(false);
      if (targetRef.kind === "process-node") {
        expect(readExact).not.toHaveBeenCalled();
        expect(hasPublishedProcessNode).toHaveBeenCalledTimes(1);
        expect(
          await reader({
            ...input,
            inputSnapshot: { processModelReleaseRef: f.ref("process-model-release", "other") },
          }),
        ).toBe(false);
        expect(
          await reader({
            ...input,
            member: { ...input.member, targetRef: { ...targetRef, nodeId: "other" } },
          }),
        ).toBe(false);
        expect(hasPublishedProcessNode).toHaveBeenCalledTimes(1);
        expect(
          await reader({
            ...input,
            member: { ...input.member, context: { subject, spatialScopeRef: f.scopes[1] } },
          }),
        ).toBe(false);
        expect(await reader({ ...input, inputSnapshot: undefined })).toBe(true);
        expect(readExact).toHaveBeenCalledTimes(1);
      }
      if (targetRef.kind === "monitoring-point" || targetRef.kind === "risk-event")
        expect(
          await reader({
            ...input,
            member: { ...input.member, context: { subject, spatialScopeRef: f.scopes[1] } },
          }),
        ).toBe(false);
    }
  });

  it("按精确空间冻结适用性和不同目标，核查缺项保持逐context状态", async () => {
    const f = governedInputFixture();
    const accessScopes = f.scopes.map(({ kind, reference: scope }) => ({
      kind,
      reference: { ...scope, versionId: `access-${scope.versionId}` },
    }));
    const authorize = f.options.authorize;
    f.options.authorize = async (request) => ({
      ...(await authorize(request)),
      spatialScopeRefs: accessScopes,
    });
    const result = await createDeploymentGovernedIdentificationInputV2(f.options).prepare(f.input);
    expect(result.kind).toBe("prepared");
    expect(result.context.projectRuleSnapshot).toMatchObject({
      schemaVersion: "2",
      projectId: f.input.projectId,
      bindings: [
        {
          contexts: [
            {
              spatialScopeRef: f.scopes[0],
              manualChecks: [
                {
                  ruleRef: reference("workface", "1"),
                  targetRef: { kind: "process-node", nodeId: "node" },
                  checkRefs: [],
                },
              ],
            },
            {
              spatialScopeRef: f.scopes[1],
              manualChecks: [
                {
                  ruleRef: reference("support", "1"),
                  targetRef: { kind: "structural-component", component: "锚杆" },
                  checkRefs: [],
                },
              ],
            },
          ],
        },
      ],
    });
    expect(result.readiness.contexts.map((entry) => entry.ready)).toEqual([false, false]);
    expect(f.manifests.map(({ body }) => body.requiredMemberRefs)).toEqual([
      [reference("workface", "1")],
      [reference("support", "1")],
    ]);
    expect(f.manifests.map(({ command }) => command.additionalSpatialScopeRefs)).toEqual(
      accessScopes.map((scope) => [scope]),
    );
    expect(
      f.manifests.every(
        ({ command }) => command.parentArtifactRefs[0].reference.entityId === "rules",
      ),
    ).toBe(true);
    const before = f.manifests.map(({ command }) => command.artifactId);
    await createDeploymentGovernedIdentificationInputV2(f.options).prepare(f.input);
    expect(f.manifests.slice(2).map(({ command }) => command.artifactId)).toEqual(before);
  });

  it("多个定义覆盖同范围时等待选择，不用首个或latest替代", async () => {
    const f = governedInputFixture();
    f.publications.push({
      ...f.publications[0],
      releaseRef: f.ref("knowledge-release", "other-rule-release"),
    });
    expect(
      await createDeploymentGovernedIdentificationInputV2(f.options).prepare(f.input),
    ).toMatchObject({ kind: "waiting", reasonCode: "project-rule-selection-required" });
    expect(f.manifests).toHaveLength(0);
    expect(f.options.frozenFacts.freezeVisibleMembers).not.toHaveBeenCalled();
    const options = await readUnitRuleOptions(
      f.options.ruleStore,
      f.options.authorize,
      { ...f.input, unit: { businessSpatialScopeRef: f.scopes[0] } },
      ["node"],
    );
    expect(options.map((o) => o.releaseRef)).toEqual(f.publications.map((p) => p.releaseRef));
    const provider = createDeploymentGovernedIdentificationInputV2(f.options);
    expect(
      await provider.prepare({
        ...f.input,
        projectRuleReleaseRef: f.ref("knowledge-release", "stale"),
      }),
    ).toMatchObject({ kind: "waiting" });
    const selected = options[1].releaseRef;
    expect(await provider.prepare({ ...f.input, projectRuleReleaseRef: selected })).toMatchObject({
      kind: "prepared",
      context: { projectRuleSnapshot: { bindings: [{ releaseRef: selected }] } },
    });
  });

  it("公共资料跨页参与冻结；索引未就绪等待，权限失败不能冒充未就绪", async () => {
    const f = governedInputFixture();
    const publication = {
      status: "published",
      materialId: "public",
      publicationRef: f.ref("knowledge-release", "public-release"),
      originalRef: f.ref("material-original", "public-original"),
      parseResultRef: f.ref("material-parse-result", "public-parse"),
    };
    f.options.materials.catalogReader.read = vi.fn(async ({ query }) =>
      query.cursor ? { items: [{ publication }] } : { items: [], nextCursor: "second-page" },
    );
    const seen = [];
    f.options.frozenFacts.freezeVisibleMembers = async ({ sources }) => {
      seen.push(...sources);
      throw new TypeError("RETRIEVAL_GENERATION_NOT_READY");
    };
    expect(
      await createDeploymentGovernedIdentificationInputV2(f.options).prepare(f.input),
    ).toMatchObject({ kind: "waiting", reasonCode: "retrieval-index-not-ready" });
    expect(seen).toContainEqual({
      kind: "published-material",
      ownerScope: { kind: "system" },
      ...Object.fromEntries(Object.entries(publication).filter(([key]) => key !== "status")),
    });
    const denied = new TypeError("RETRIEVAL_AUTHORIZATION_DENIED");
    f.options.frozenFacts.freezeVisibleMembers = async () => {
      throw denied;
    };
    await expect(
      createDeploymentGovernedIdentificationInputV2(f.options).prepare(f.input),
    ).rejects.toBe(denied);
  });
});
const policySetRef = (projectId) => ({
  kind: "identification-policy-set",
  reference: reference(`policy-set:${projectId}`, "v1"),
});
const frozenProjectPolicies = (projectId) => {
  const setRef = Object.freeze({
    kind: "identification-policy-set",
    reference: Object.freeze(reference(`policy-set:${projectId}`, "v1")),
  });
  const member = (name) =>
    Object.freeze({
      policyRef: Object.freeze(reference(`${name}:${projectId}`, "v1")),
      policySetRef: setRef,
    });
  const graph = Object.freeze({
    policySetRef: setRef,
    modelDeploymentRef: Object.freeze(reference(`model:${projectId}`, "v1")),
    promptTemplateRef: Object.freeze(reference(`prompt:${projectId}`, "v1")),
    repairPolicyRef: member("validation").policyRef,
    mergePolicyRef: member("merge").policyRef,
    confidencePolicyRef: member("confidence").policyRef,
    forcedReviewPolicyRef: member("forced-review").policyRef,
  });
  const generation = Object.freeze({
    policyRef: Object.freeze(reference(`generation:${projectId}`, "v1")),
    policySetRef: setRef,
  });
  const riskCandidate = Object.freeze({
    generation,
    validation: member("validation"),
    merge: member("merge"),
    confidence: member("confidence"),
    forcedReview: member("forced-review"),
  });
  return {
    generation,
    policies: Object.freeze({
      "identification-graph": graph,
      "risk-candidate": riskCandidate,
    }),
  };
};

const acceptanceRouteSet = (projectId) => ({
  schemaVersion: "1",
  projectId,
  workPlanRef: { kind: "identification-work-plan", reference: reference("plan", "v1") },
  identificationRunRef: { kind: "workflow-run", reference: reference("run", "v1") },
  inputSnapshotRef: { kind: "identification-input-snapshot", reference: reference("input", "v1") },
  policySetRef: policySetRef(projectId),
  mergePlanRef: { kind: "merge-plan", reference: reference("merge", "v1") },
  confidencePolicyRef: reference("confidence", "v1"),
  forcedReviewPolicyRef: reference("forced-review", "v1"),
  routes: [
    {
      groupId: "group",
      groupVersionId: "group-v1",
      groupRef: { kind: "identification-group", reference: reference("group", "v1") },
      compositeConfidence: {
        value: 0.9,
        basis: [
          "model-confidence",
          "rule-consistency",
          "simulation-constraint",
          "multi-source-merge",
        ].map((source) => ({
          source,
          available: true,
          value: 0.9,
          weight: 0.25,
          contribution: 0.225,
        })),
        policyRef: reference("confidence", "v1"),
        missingBasisBehavior: "block",
        roundingDecimals: 2,
      },
      routeKind: "automatic",
      routeDecisionRef: { kind: "route-decision", reference: reference("decision", "v1") },
    },
  ],
  authorizationScopeDigest: "a".repeat(64),
  authorizationContextRef: { kind: "authorization-context", reference: reference("auth", "v1") },
  routedAt: "2026-01-01T00:00:00.000Z",
});

const acceptanceReadInput = (overrides = {}) => ({
  projectId: "project-a",
  actorId: "actor-a",
  requestedAt: "2026-01-01T00:00:00.000Z",
  acceptanceRouteSetRef: {
    kind: "acceptance-route-set",
    reference: reference("acceptance-route-set:project-a:plan", "route-version-1"),
  },
  authorization: {
    schemaVersion: "2",
    projectId: "project-a",
    actorId: "actor-a",
    grantedActions: ["read-project-business-facts"],
    spatialScopeRefs: [],
  },
  ...overrides,
});

/** 真实 provider 的占位：这里只验证装配契约，不接数据库。 */
const providers = (overrides = {}) => ({
  database: { name: "runtime" },
  transactionUnit: { execute: () => undefined },
  checkpointer: { getTuple: () => undefined },
  access: { authorize: () => undefined, verify: () => undefined },
  artifactStore: { put: () => undefined, open: () => undefined },
  referenceGuard: { assertUsable: () => undefined },
  modelGateway: { completeStructured: () => undefined },
  ocr: { parse: () => undefined },
  review: { decideReview: () => undefined },
  idempotentConsumer: { claim: () => undefined },
  agentTaskRegistry: { register: () => undefined },
  policyCatalog: { resolve: () => undefined },
  qualityGate: { evaluate: () => undefined },
  ...overrides,
});

describe("生产组合根装配契约", () => {
  it("downstream 授权拒绝时不查询结果登记", async () => {
    const readResult = vi.fn();
    const provider = createDeploymentAcceptanceRoutesV1({
      resultStore: { readResult },
      artifactStore: { open: vi.fn() },
      authorizeDownstream: async () => {
        throw new DeploymentAuthorizationError(
          "DEPLOYMENT_AUTHORIZATION_NOT_ASSOCIATED",
          "risk-identification.run-read",
        );
      },
    });

    await expect(provider.readRoutes(acceptanceReadInput())).resolves.toBeUndefined();
    expect(readResult).not.toHaveBeenCalled();
  });

  it("缺少精确 acceptance-route-set 登记时不打开任何工件", async () => {
    const calls = [];
    const provider = createDeploymentAcceptanceRoutesV1({
      resultStore: { readResult: async (input) => (calls.push(input), undefined) },
      artifactStore: {
        open: async () => {
          throw new Error("must not open");
        },
      },
      authorizeDownstream: async () => acceptanceReadInput().authorization,
    });

    await expect(provider.readRoutes(acceptanceReadInput())).resolves.toBeUndefined();
    expect(calls).toEqual([
      {
        projectId: "project-a",
        resultKind: "acceptance-route-set",
        resultId: "acceptance-route-set:project-a:plan",
        resultVersionId: "route-version-1",
      },
    ]);
  });

  it("精确版本未登记时不回退到其它 acceptance-route-set 版本", async () => {
    const requested = acceptanceReadInput();
    const readVersions = [];
    const provider = createDeploymentAcceptanceRoutesV1({
      resultStore: {
        readResult: async (input) => {
          readVersions.push(input.resultVersionId);
          return undefined;
        },
      },
      artifactStore: {
        open: async () => {
          throw new Error("must not open");
        },
      },
      authorizeDownstream: async () => requested.authorization,
    });

    await expect(provider.readRoutes(requested)).resolves.toBeUndefined();
    expect(readVersions).toEqual(["route-version-1"]);
  });

  it("以登记行中的 C04 artifactRef 打开并返回通过原 Schema 的 routes", async () => {
    const requested = acceptanceReadInput();
    const routeSet = acceptanceRouteSet("project-a");
    const artifactRef = reference("c04-route-artifact", "artifact-v7");
    const opened = [];
    const calls = [];
    const provider = createDeploymentAcceptanceRoutesV1({
      resultStore: {
        readResult: async (input) => {
          calls.push(["result", input]);
          return {
            projectId: "project-a",
            resultKind: "acceptance-route-set",
            resultId: requested.acceptanceRouteSetRef.reference.entityId,
            resultVersionId: requested.acceptanceRouteSetRef.reference.versionId,
            requestDigest: "route-version-1",
            workPlanRef: routeSet.workPlanRef,
            mergePlanRef: routeSet.mergePlanRef,
            acceptanceRouteSetRef: requested.acceptanceRouteSetRef,
            artifactRef: { kind: "content-artifact", reference: artifactRef },
          };
        },
      },
      artifactStore: {
        open: async (input) => {
          opened.push(input);
          return {
            content: (async function* () {
              yield new TextEncoder().encode(JSON.stringify(routeSet));
            })(),
            completed: Promise.resolve(),
          };
        },
      },
      authorizeDownstream: async (input) => {
        calls.push(["authorize", input]);
        return requested.authorization;
      },
    });

    await expect(provider.readRoutes(requested)).resolves.toEqual(routeSet.routes);
    expect(calls.map(([kind]) => kind)).toEqual(["authorize", "result"]);
    expect(opened[0].artifactRef).toEqual({ kind: "content-artifact", reference: artifactRef });
    expect(opened[0].purposeCode).toBe("identification-acceptance-route-set");
    expect(opened[0].requiredAction).toBe("read-project-business-facts");
  });

  it("按工程冻结的策略集、模型和提示引用解析 C22 生成策略", async () => {
    const projects = new Map([
      ["project-a", frozenProjectPolicies("project-a")],
      ["project-b", frozenProjectPolicies("project-b")],
    ]);
    const provider = createRiskCandidatePolicyProviderV1(projects);

    for (const projectId of projects.keys()) {
      const policies = projects.get(projectId).policies;
      await expect(
        provider.resolveGeneration({
          projectId,
          inputSnapshotRef: {},
          policySetRef: policies["identification-graph"].policySetRef,
          modelDeploymentRef: policies["identification-graph"].modelDeploymentRef,
          promptTemplateRef: policies["identification-graph"].promptTemplateRef,
        }),
      ).resolves.toBe(policies["risk-candidate"].generation);
    }
  });

  it("拒绝跨工程或与冻结图策略不符的 C22 引用", async () => {
    const projects = new Map([["project-a", frozenProjectPolicies("project-a")]]);
    const provider = createRiskCandidatePolicyProviderV1(projects);
    const graph = projects.get("project-a").policies["identification-graph"];
    const input = {
      projectId: "project-a",
      inputSnapshotRef: {},
      policySetRef: graph.policySetRef,
      modelDeploymentRef: graph.modelDeploymentRef,
      promptTemplateRef: graph.promptTemplateRef,
    };

    await expect(
      provider.resolveGeneration({ ...input, projectId: "project-b" }),
    ).resolves.toBeUndefined();
    await expect(
      provider.resolveGeneration({
        ...input,
        modelDeploymentRef: reference("model:project-a", "v2"),
      }),
    ).resolves.toBeUndefined();
    await expect(
      provider.resolveGeneration({
        ...input,
        promptTemplateRef: reference("prompt:project-a", "v2"),
      }),
    ).resolves.toBeUndefined();
    await expect(
      provider.resolveGeneration({ ...input, policySetRef: policySetRef("project-b") }),
    ).resolves.toBeUndefined();
  });

  it("四类 C22 成员策略只按图策略集中的精确引用返回", async () => {
    const project = frozenProjectPolicies("project-a");
    const provider = createRiskCandidatePolicyProviderV1(new Map([["project-a", project]]));
    const graph = project.policies["identification-graph"];
    const cases = [
      ["resolveValidation", "repairPolicyRef", "validation"],
      ["resolveMerge", "mergePolicyRef", "merge"],
      ["resolveConfidence", "confidencePolicyRef", "confidence"],
      ["resolveForcedReview", "forcedReviewPolicyRef", "forcedReview"],
    ];

    for (const [method, refName, policyName] of cases) {
      const input = {
        projectId: "project-a",
        inputSnapshotRef: {},
        policySetRef: graph.policySetRef,
        [refName]: graph[refName],
      };
      await expect(provider[method](input)).resolves.toBe(
        project.policies["risk-candidate"][policyName],
      );
      await expect(
        provider[method]({ ...input, [refName]: reference("wrong-policy", "v2") }),
      ).resolves.toBeUndefined();
    }
  });

  it("缺任一必需依赖即构造失败，不允许以占位实现补位", () => {
    expect(missingProductionDependenciesV1(providers())).toEqual([]);
    for (const name of REQUIRED_PRODUCTION_DEPENDENCIES_V1) {
      const incomplete = providers({ [name]: undefined });
      expect(missingProductionDependenciesV1(incomplete), `缺少 ${name} 时应报缺`).toContain(name);
      expect(() => new ProductionCompositionRootV1(incomplete)).toThrow(
        DeploymentCompositionIncompleteError,
      );
    }
  });

  it("缺依赖时错误只列缺失名称，不泄露其它 provider 内容", () => {
    const incomplete = providers({ modelGateway: undefined, policyCatalog: undefined });
    let captured;
    try {
      new ProductionCompositionRootV1(incomplete);
    } catch (error) {
      captured = error;
    }
    expect(captured).toBeInstanceOf(DeploymentCompositionIncompleteError);
    expect([...captured.missing].sort()).toEqual(["modelGateway", "policyCatalog"]);
    expect(captured.message).not.toContain("qdrant");
  });

  it("委派绑定前调用一律抛未就绪，不返回静默成功", () => {
    const slot = new SingleBindingV1("knowledge.retrieval");
    expect(() => slot.use()).toThrow(DeploymentCompositionNotReadyError);
    expect(() => slot.useMethod("retrieve")).toThrow(DeploymentCompositionNotReadyError);

    slot.bind((request) => `resolved:${request}`);
    expect(slot.use("x")).toBe("resolved:x");
    expect(slot.isBound).toBe(true);
  });

  it("委派只能绑定一次，重复绑定失败关闭", () => {
    const slot = new SingleBindingV1("identification.queryInput");
    slot.bind(() => undefined);
    expect(() => slot.bind(() => undefined)).toThrow(TypeError);
  });

  it("绑定后的委派缺失方法时同样失败关闭，不返回 undefined", () => {
    const slot = new SingleBindingV1("knowledge.retrieval");
    slot.bind({});
    expect(() => slot.useMethod("retrieve")).toThrow(DeploymentCompositionNotReadyError);
  });

  it("存在构造引用环时必须先建组合根、最后绑定委派，未绑定不得监听", () => {
    const composition = new ProductionCompositionRootV1(providers());
    expect(() => composition.assertReady()).toThrow(DeploymentCompositionNotReadyError);

    composition.bindDelegates({
      knowledgeRetrieval: { retrieve: async () => ({ kind: "succeeded" }) },
      identificationQueryInput: { readQueryInput: async () => ({ kind: "succeeded" }) },
    });
    expect(composition.assertReady()).toBe(composition);
    expect(composition.knowledgeRetrievalDelegate.isBound).toBe(true);
    expect(composition.identificationQueryInputDelegate.isBound).toBe(true);
  });

  it("已登记 Agent 任务在同一 registry 上完整注册", () => {
    const registered = [];
    const registry = { register: (kind) => registered.push(kind) };
    const composition = new ProductionCompositionRootV1(providers({ agentTaskRegistry: registry }));
    for (const kind of SHARED_AGENT_TASK_KINDS_V1) registry.register(kind);
    expect(registered).toEqual(AgentTaskTypeV1Schema.options);
    // 组合根持有同一 registry，任务种类来自唯一契约。
    expect(composition.providers.agentTaskRegistry).toBe(registry);
  });

  it("装配失败释放已创建资源，逆序关闭", async () => {
    const closed = [];
    const resources = new CompositionResourcesV1();
    resources.register(() => closed.push("first"));
    resources.register(() => closed.push("second"));
    expect(resources.size).toBe(2);
    await resources.releaseAll();
    expect(closed).toEqual(["second", "first"]);
    expect(resources.size).toBe(0);
  });

  it("组合根关闭时释放已登记资源", async () => {
    const closed = [];
    const composition = new ProductionCompositionRootV1(providers());
    composition.resources.register(() => closed.push("artifact"));
    await composition.close();
    expect(closed).toEqual(["artifact"]);
  });

  it("一个资源关闭失败仍释放其余资源，并报告失败", async () => {
    const closed = [];
    const resources = new CompositionResourcesV1();
    resources.register(() => closed.push("database"));
    resources.register(() => {
      throw new Error("close failed");
    });
    await expect(resources.releaseAll()).rejects.toBeInstanceOf(AggregateError);
    expect(closed).toEqual(["database"]);
    expect(resources.size).toBe(0);
  });
});

// -------------------------------- C37 候选检查点引用证明（合成样本、待甲方复核）
