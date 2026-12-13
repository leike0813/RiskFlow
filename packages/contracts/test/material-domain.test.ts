import { describe, expect, it } from "vitest";
import {
  ProjectRuleExecutionBasisV1Schema,
  ProjectionResultItemV1Schema,
  RuleFactReviewResumeV1Schema,
} from "../src/ports/index.js";
import {
  decodeEvidenceReferenceV2,
  EvidenceReferenceV2Schema,
  MaterialOriginalRefV1Schema,
  OwnerScopeV2Schema,
} from "../src/common/index.js";
import {
  MaterialItemV1Schema,
  MaterialOriginalV1Schema,
  MaterialParseResultV1Schema,
  ProjectMaterialMaintenanceCommandV1Schema,
} from "../src/materials/index.js";
import { NormalizedMonitoringDeliveryV1Schema } from "../src/engineering-workspace/monitoring-workspace.js";
import { SourceImportCommandV1Schema } from "../src/engineering-workspace/document-workspace.js";
import {
  ProjectRuleMemberV1Schema,
  ProjectRuleRuntimeSnapshotV1Schema,
  ProjectRuleRuntimeSnapshotV2Schema,
  ManualRuleCheckV2Schema,
  RuleCompilationIncrementV1Schema,
  RuleCompilationManifestV1Schema,
  RuleCompilationCommandV1Schema,
  RuleCompilationResultV1Schema,
  RuleExpressionV1Schema,
  RuleRuntimeFactCandidateV1Schema,
  RuleRuntimeFactSourceV1Schema,
  RuleRuntimeExecutionV1Schema,
} from "../src/project-rules/index.js";

const version = { entityId: "material-D01", versionId: "1" };
const originalRef = { kind: "material-original", reference: version } as const;
const parseRef = (id: string) => ({
  kind: "material-parse-result" as const,
  reference: { entityId: id, versionId: "1" },
});
const deliveryRef = {
  kind: "monitoring-delivery",
  reference: { entityId: "delivery-1", versionId: "1" },
} as const;
const hash = "a".repeat(64);

it("来源名称只映射当前页精确文件来源，缺名不添加权限信息", () => {
  const source = {
    kind: "project-fact",
    sourceId: "file-a",
    originalRef,
    parseResultRef: parseRef("parse-a"),
    metadataRevision: 1,
    evidence: [
      {
        kind: "file",
        originalRef,
        parseResultRef: parseRef("parse-a"),
        locator: {
          sourceSegmentId: "segment-a",
          location: { kind: "text", offsetRange: { start: 0, end: 1 } },
        },
      },
    ],
  };
  const result = (sourceLabels: unknown[]) => ({
    kind: "draft",
    draftRef: version,
    data: { section: "sources", items: [source], sourceLabels },
  });
  for (const label of [{ sourceId: "file-a", fileName: "历史资料.txt" }, { sourceId: "file-a" }])
    expect(RuleCompilationResultV1Schema.safeParse(result([label])).success).toBe(true);
  for (const labels of [
    [],
    [{ sourceId: "other" }],
    [{ sourceId: "file-a" }, { sourceId: "file-a" }],
    [{ sourceId: "file-a", fileName: "../private.txt" }],
  ])
    expect(RuleCompilationResultV1Schema.safeParse(result(labels)).success).toBe(false);
});

it("事实修订续办只接受精确修订与预期任务版本", () => {
  const value = {
    expectedTaskVersion: 3,
    revisionRef: { kind: "content-artifact", reference: version },
  };
  expect(RuleFactReviewResumeV1Schema.safeParse(value).success).toBe(true);
  for (const invalid of [
    { ...value, expectedTaskVersion: 0 },
    { ...value, revisionRef: { ...value.revisionRef, kind: "review-task" } },
    { ...value, decision: { kind: "approve-candidate" } },
  ])
    expect(RuleFactReviewResumeV1Schema.safeParse(invalid).success).toBe(false);
});

it("后继依据保留精确原引用，重复范围和报告超界被拒绝", () => {
  const ref = (kind: string, id: string) => ({ kind, reference: { entityId: id, versionId: "1" } });
  const basis = {
    kind: "governed",
    runRef: ref("workflow-run", "run"),
    inputSnapshotRef: ref("assessment-input-snapshot", "input"),
    bindings: [
      {
        scopeId: "scope",
        releaseRef: ref("knowledge-release", "release"),
        documentRef: ref("content-artifact", "document"),
      },
    ],
    ruleFactSetRef: ref("content-artifact", "accepted-facts"),
  };
  expect(ProjectRuleExecutionBasisV1Schema.parse(basis)).toEqual(basis);
  expect(
    ProjectRuleExecutionBasisV1Schema.safeParse({
      ...basis,
      bindings: [...basis.bindings, ...basis.bindings],
    }).success,
  ).toBe(false);
  expect(
    ProjectRuleExecutionBasisV1Schema.safeParse({ ...basis, kind: "legacy-unrecorded" }).success,
  ).toBe(false);
  const fact = {
    kind: "report-fact",
    workflowRunRef: ref("workflow-run", "parent"),
    factRef: ref("risk-assessment-record", "record"),
    auditTrailRef: ref("audit-trail", "audit"),
  };
  expect(ProjectionResultItemV1Schema.safeParse(fact).success).toBe(true);
  expect(
    ProjectionResultItemV1Schema.safeParse({
      ...fact,
      projectRuleBases: Array.from({ length: 256 }, () => ({ basis, status: "superseded" })),
    }).success,
  ).toBe(true);
  expect(
    ProjectionResultItemV1Schema.safeParse({
      ...fact,
      projectRuleBases: Array.from({ length: 257 }, () => ({ basis, status: "superseded" })),
    }).success,
  ).toBe(false);
});

it("编制来源准备只接受用户选择，不接受服务端目录和授权字段", () => {
  const command = {
    schemaVersion: "1",
    commandId: "prepare-1",
    idempotencyKey: "prepare-1",
    issuedAt: "2030-01-01T00:00:00Z",
    action: {
      kind: "prepare-session",
      selection: {
        processModelReleaseRef: {
          kind: "process-model-release",
          reference: { entityId: "process", versionId: "1" },
        },
        scopes: [
          {
            scopeId: "scope-1",
            processNodeIds: ["node-1"],
            spatialScopeRefs: [{ kind: "spatial-scope", reference: version }],
            purposes: ["manual-check"],
          },
        ],
        selectedReferenceMaterialIds: [],
        userSupplements: [{ sourceId: "user-1", content: "经用户确认的补充" }],
      },
    },
  };
  expect(RuleCompilationCommandV1Schema.safeParse(command).success).toBe(true);
  for (const field of ["catalogRevision", "authorization", "projectId"])
    expect(
      RuleCompilationCommandV1Schema.safeParse({
        ...command,
        action: {
          ...command.action,
          selection: { ...command.action.selection, [field]: "client-value" },
        },
      }).success,
    ).toBe(false);
});
const now = "2026-11-09T00:00:00Z";
const artifactRef = { kind: "content-artifact", reference: version } as const;

describe("资料、解析和真实证据契约", () => {
  it("工作项事实投影的清单与集合引用必须成对，零输入规则无需空任务", () => {
    const empty = { requirements: [], facts: [], constraints: [] };
    expect(RuleRuntimeExecutionV1Schema.safeParse(empty).success).toBe(true);
    for (const refs of [{ manifestRef: artifactRef }, { factSetRef: artifactRef }])
      expect(RuleRuntimeExecutionV1Schema.safeParse({ ...empty, ...refs }).success).toBe(false);
    expect(
      RuleRuntimeExecutionV1Schema.safeParse({
        ...empty,
        manifestRef: artifactRef,
        factSetRef: artifactRef,
      }).success,
    ).toBe(true);
  });
  it("运行事实候选保留原文身份，不能自报人工确认或伪造已登记观测", () => {
    const source = {
      kind: "document-statement",
      evidence: {
        kind: "file",
        originalRef,
        parseResultRef: parseRef("parse-a"),
        locator: {
          sourceSegmentId: "report-value",
          location: { kind: "text", offsetRange: { start: 0, end: 12 } },
        },
      },
    };
    const operation = {
      operation: "propose-fact",
      requirementId: "settlement-input",
      source,
      value: 12,
      unit: "mm",
      rationale: "资料中的累计沉降陈述",
    };
    const candidate = {
      schemaVersion: "1",
      candidateVersion: 1,
      manifestRef: artifactRef,
      operations: [operation],
    };
    const parsed = RuleRuntimeFactCandidateV1Schema.parse(candidate);
    expect(parsed.operations[0]).toMatchObject({ source, value: 12 });
    expect(
      RuleRuntimeFactCandidateV1Schema.safeParse({
        ...candidate,
        operations: [{ ...operation, acceptance: { kind: "human", confirmed: true } }],
      }).success,
    ).toBe(false);
    expect(
      RuleRuntimeFactSourceV1Schema.safeParse({
        kind: "registered-observation",
        evidence: source.evidence,
      }).success,
    ).toBe(false);
    expect(
      RuleRuntimeFactCandidateV1Schema.safeParse({
        ...candidate,
        operations: [{ ...operation, source: { kind: "human-statement", statement: "人工确认" } }],
      }).success,
    ).toBe(false);
    expect(
      RuleRuntimeFactSourceV1Schema.safeParse({
        kind: "model-estimate",
        evidence: [],
        explanation: "推断",
      }).success,
    ).toBe(false);
  });

  it("V2运行按真实节点和空间区分上下文，拒绝重复及伪对象", () => {
    const subject = {
      kind: "process-node",
      processModelReleaseRef: { kind: "process-model-release", reference: version },
      nodeId: "node-A",
    };
    const context = {
      subject,
      spatialScopeRef: { kind: "spatial-scope", reference: version },
      applicabilitySnapshotRef: { kind: "applicability-metadata-snapshot", reference: version },
      requiredManifestRef: artifactRef,
      manualChecks: [],
    };
    const binding = {
      scopeId: "A",
      releaseRef: { kind: "knowledge-release", reference: version },
      documentRef: artifactRef,
      contexts: [
        context,
        {
          ...context,
          spatialScopeRef: {
            kind: "spatial-scope",
            reference: { ...version, entityId: "space-B" },
          },
        },
      ],
    };
    const snapshot = {
      schemaVersion: "2",
      projectId: "project-1",
      projectRevisionRef: { kind: "project-revision", reference: version },
      observedAt: now,
      bindings: [binding],
    };
    expect(ProjectRuleRuntimeSnapshotV2Schema.safeParse(snapshot).success).toBe(true);
    expect(
      ProjectRuleRuntimeSnapshotV2Schema.safeParse({
        ...snapshot,
        bindings: [{ ...binding, contexts: [context, context] }],
      }).success,
    ).toBe(false);
    expect(
      ProjectRuleRuntimeSnapshotV2Schema.safeParse({ ...snapshot, bindings: [binding, binding] })
        .success,
    ).toBe(false);
    expect(
      ProjectRuleRuntimeSnapshotV2Schema.safeParse({
        ...snapshot,
        bindings: [
          {
            ...binding,
            contexts: [{ ...context, subject: { kind: "workflow-run", reference: version } }],
          },
        ],
      }).success,
    ).toBe(false);
    const check = {
      schemaVersion: "2",
      reference: version,
      projectId: "project-1",
      ruleSetReleaseRef: binding.releaseRef,
      ruleRef: version,
      targetRef: subject,
      spatialScopeRef: context.spatialScopeRef,
      observedAt: now,
      result: "satisfied",
      evidence: [
        {
          kind: "file",
          originalRef,
          parseResultRef: parseRef("parse"),
          locator: {
            sourceSegmentId: "segment",
            location: { kind: "document", pageNumber: 1, headingPath: [] },
          },
        },
      ],
      audit: { actorId: "user", action: "record-manual-check", recordedAt: now },
    };
    expect(ManualRuleCheckV2Schema.safeParse(check).success).toBe(true);
    const correction = {
      ...check,
      supersedesCheckRefs: [{ entityId: "earlier-check", versionId: "1" }],
      correctionReason: "重新核查后修正",
    };
    expect(ManualRuleCheckV2Schema.safeParse(correction).success).toBe(true);
    for (const invalid of [
      { ...check, correctionReason: "未指定旧记录" },
      { ...check, supersedesCheckRefs: correction.supersedesCheckRefs },
      { ...correction, supersedesCheckRefs: [check.reference] },
      {
        ...correction,
        supersedesCheckRefs: [...correction.supersedesCheckRefs, ...correction.supersedesCheckRefs],
      },
    ])
      expect(ManualRuleCheckV2Schema.safeParse(invalid).success).toBe(false);
  });
  it("正式运行快照按范围固定发布，不能重复绑定或使用草稿引用", () => {
    const binding = {
      scopeId: "A",
      releaseRef: { kind: "knowledge-release", reference: version },
      documentRef: artifactRef,
      requiredManifestRef: artifactRef,
      manualCheckRefs: [],
    };
    const snapshot = {
      schemaVersion: "1",
      projectId: "project-1",
      projectRevisionRef: { kind: "project-revision", reference: version },
      applicabilitySnapshotRef: { kind: "applicability-metadata-snapshot", reference: version },
      target: "process-1",
      observedAt: now,
      bindings: [binding],
    };
    expect(ProjectRuleRuntimeSnapshotV1Schema.safeParse(snapshot).success).toBe(true);
    expect(
      ProjectRuleRuntimeSnapshotV1Schema.safeParse({ ...snapshot, bindings: [binding, binding] })
        .success,
    ).toBe(false);
    expect(
      ProjectRuleRuntimeSnapshotV1Schema.safeParse({
        ...snapshot,
        bindings: [{ ...binding, releaseRef: { kind: "project-rule-draft", reference: version } }],
      }).success,
    ).toBe(false);
  });
  it("工程与评分发布基线分别接受精确正式引用，不能用草稿或会话代替", () => {
    const schema = RuleCompilationManifestV1Schema.shape.publicationBase;
    const releaseRef = { kind: "knowledge-release", reference: version };
    for (const value of [
      undefined,
      {},
      { projectRuleReleaseRef: releaseRef },
      { scoringRuleReleaseRef: releaseRef },
      { projectRuleReleaseRef: releaseRef, scoringRuleReleaseRef: releaseRef },
    ])
      expect(schema.safeParse(value).success).toBe(true);
    for (const field of ["projectRuleReleaseRef", "scoringRuleReleaseRef"])
      expect(
        schema.safeParse({ [field]: { kind: "project-rule-draft", reference: version } }).success,
      ).toBe(false);
  });
  it("信息修订必须固定预期修订与分类，不能夹带工程归属变更", () => {
    const command = {
      schemaVersion: "1",
      commandId: "revise-info",
      idempotencyKey: "revise-info",
      issuedAt: now,
      payload: {
        kind: "revise-source",
        sourceVersionRef: { kind: "source-version", reference: version },
        expectedRevision: 1,
        metadata: { name: "资料名称", documentType: "other" },
      },
    };
    expect(SourceImportCommandV1Schema.safeParse(command).success).toBe(true);
    for (const payload of [
      { ...command.payload, expectedRevision: undefined },
      { ...command.payload, metadata: { ...command.payload.metadata, documentType: "自定分类" } },
      { ...command.payload, metadata: { ...command.payload.metadata, category: "another" } },
    ]) {
      expect(SourceImportCommandV1Schema.safeParse({ ...command, payload }).success).toBe(false);
    }
  });

  it("材料写命令按对象层级归位，工程资料导入入口不再产生材料目录对象", () => {
    const envelope = {
      schemaVersion: "1",
      commandId: "maintenance",
      idempotencyKey: "maintenance",
      issuedAt: now,
    };
    const placement = {
      kind: "revise-placement",
      materialId: "material-D01",
      expectedRevision: 1,
      spatialScopeRefs: [{ kind: "spatial-scope", reference: version }],
      status: "active",
      reason: "调整适用范围",
    };
    const parseCorrection = {
      kind: "record-parse-correction",
      materialId: "material-D01",
      expectedRevision: 1,
      previousParseResultRef: parseRef("parse-1"),
      correctedParseResultRef: parseRef("parse-2"),
      reason: "解析结果纠正",
    };
    // 同一入口 MUST NOT 产生两类对象：材料目录写只由材料维护命令受理。
    for (const payload of [placement, parseCorrection]) {
      expect(SourceImportCommandV1Schema.safeParse({ ...envelope, payload }).success).toBe(false);
      const maintenance = ProjectMaterialMaintenanceCommandV1Schema.safeParse({
        ...envelope,
        action: payload,
      });
      expect(maintenance.success, JSON.stringify(maintenance.error?.issues ?? payload)).toBe(true);
    }
  });

  it("公共归属无需工程，不能伪装工程资料", () => {
    expect(OwnerScopeV2Schema.parse({ kind: "system" })).toEqual({ kind: "system" });
    expect(OwnerScopeV2Schema.safeParse({ kind: "system", projectId: "fake" }).success).toBe(false);
    const item = {
      materialId: "standard-1",
      ownerScope: { kind: "system" },
      category: "standard",
      revision: 1,
      createdBy: "maintainer",
      createdAt: now,
    };
    expect(MaterialItemV1Schema.safeParse(item).success).toBe(true);
    expect(MaterialItemV1Schema.safeParse({ ...item, category: "engineering" }).success).toBe(
      false,
    );
  });

  it("同Hash多次解析保留同一原件，各成果有精确身份", () => {
    const original = MaterialOriginalV1Schema.parse({
      originalRef,
      materialId: "D01",
      ownerScope: { kind: "project", projectId: "project-1" },
      contentHash: hash,
      artifactRef,
      fileName: "D01.pdf",
      mediaType: "application/pdf",
      byteLength: 1234,
      recordedAt: now,
    });
    const results = ["parse-A", "parse-B"].map((id, index) =>
      MaterialParseResultV1Schema.parse({
        parseResultRef: parseRef(id),
        originalRef: original.originalRef,
        contentHash: original.contentHash,
        parserRef: version,
        policyRef: version,
        requestId: id,
        requestSequence: index + 1,
        requestedAt: now,
        status: "succeeded",
        completedAt: now,
        documentArtifactRef: artifactRef,
        jsonLdArtifactRef: artifactRef,
        segmentSetRef: { entityId: id, versionId: "1" },
      }),
    );
    expect(results[0]!.originalRef).toEqual(results[1]!.originalRef);
    expect(results[0]!.contentHash).toBe(results[1]!.contentHash);
    expect(results[0]!.parseResultRef).not.toEqual(results[1]!.parseResultRef);
    expect(
      MaterialOriginalRefV1Schema.safeParse({
        kind: "material-original",
        reference: { entityId: "D01" },
      }).success,
    ).toBe(false);
  });

  it.each([
    {
      kind: "file",
      originalRef,
      parseResultRef: parseRef("parse-A"),
      locator: {
        sourceSegmentId: "D01-c1-pA_1",
        location: { kind: "document", pageNumber: 1, headingPath: ["第一章"] },
      },
    },
    { kind: "manual", deliveryRef, recordKey: "entry-1" },
    { kind: "interface", sourceRef: version, deliveryRef, recordKey: "remote-001" },
  ])("%s evidence保留真实来源", (evidence) => {
    const decoded = decodeEvidenceReferenceV2(evidence);
    expect(decoded).toEqual({ kind: "resolved", evidence });
    if (evidence.kind !== "file")
      expect(
        EvidenceReferenceV2Schema.safeParse({ ...evidence, locator: { sourceSegmentId: "fake" } })
          .success,
      ).toBe(false);
  });

  it("旧证据保留原定位，缺实际解析映射时不伪造Ref", () => {
    const legacy = { sourceVersion: version, locator: { sourceSegmentId: "D01-c1-s1" } };
    expect(decodeEvidenceReferenceV2(legacy)).toEqual({
      kind: "needs-source-review",
      legacyEvidence: legacy,
    });
    expect(() => decodeEvidenceReferenceV2({ ...legacy, unexpected: true })).toThrow();
  });

  it("拒绝倒置定位和缺解析的文件证据", () => {
    const file = {
      kind: "file",
      originalRef,
      parseResultRef: parseRef("parse-A"),
      locator: {
        sourceSegmentId: "D01-c1-t1",
        location: {
          kind: "table",
          sheet: "Sheet1",
          table: "table1",
          rowRange: { start: 2, end: 1 },
          columnRange: { start: 0, end: 1 },
        },
      },
    };
    expect(EvidenceReferenceV2Schema.safeParse(file).success).toBe(false);
    expect(
      EvidenceReferenceV2Schema.safeParse({
        kind: "file",
        originalRef,
        locator: { sourceSegmentId: "D01-c1-s1" },
      }).success,
    ).toBe(false);
  });
});

describe("监测标准交付", () => {
  const observation = {
    recordKey: "observation-1",
    monitoringSeriesRef: { kind: "monitoring-series", reference: version },
    observedAt: now,
    value: 10,
    unit: "mm",
    quality: { availableAt: now },
    evidenceReferences: [
      {
        kind: "manual",
        deliveryRef: { kind: "monitoring-delivery", reference: version },
        recordKey: "observation-1",
      },
    ],
  };
  it.each([
    { kind: "manual", recordedBy: "operator", recordedAt: now },
    { kind: "interface", sourceRef: version, originalDeliveryKey: "batch-001" },
  ])("非文件交付无需伪造资料段", (sourceRef) => {
    const result = NormalizedMonitoringDeliveryV1Schema.parse({
      contractVersion: "1",
      deliveryId: "delivery-1",
      sourceRef,
      observations: [observation],
    });
    expect(result.observations[0]!.value).toBe(10);
    expect(result.sourceRef.kind).toBe(sourceRef.kind);
  });
  it("拒绝重复记录键、非法数值和无原件定位的文件来源", () => {
    const delivery = {
      contractVersion: "1",
      deliveryId: "delivery-1",
      sourceRef: { kind: "manual", recordedBy: "operator", recordedAt: now },
      observations: [observation],
    };
    expect(
      NormalizedMonitoringDeliveryV1Schema.safeParse({
        ...delivery,
        observations: [observation, observation],
      }).success,
    ).toBe(false);
    expect(
      NormalizedMonitoringDeliveryV1Schema.safeParse({
        ...delivery,
        observations: [{ ...observation, value: Number.NaN }],
      }).success,
    ).toBe(false);
    expect(
      NormalizedMonitoringDeliveryV1Schema.safeParse({ ...delivery, sourceRef: { kind: "file" } })
        .success,
    ).toBe(false);
  });
});

describe("规则契约", () => {
  it("评分只引用原成员，不能嵌入第二份阈值", () => {
    const member = {
      ruleId: "score-X",
      versionId: "1",
      name: "X评分",
      purpose: "objective-scoring",
      scopeIds: ["scope-A"],
      applicability: {
        constructionMethod: ["shield"],
        stratumCondition: ["clay"],
        engineeringStage: ["construction"],
      },
      inputs: [],
      sourceIds: ["source-1"],
      exceptionRuleRefs: [],
      scoringRuleReleaseRef: { kind: "knowledge-release", reference: version },
      scoringRuleMemberRef: version,
    };
    expect(ProjectRuleMemberV1Schema.safeParse(member).success).toBe(true);
    expect(ProjectRuleMemberV1Schema.safeParse({ ...member, thresholds: [10] }).success).toBe(
      false,
    );
    expect(
      RuleCompilationIncrementV1Schema.safeParse({ operation: "upsert-rule", member }).success,
    ).toBe(true);
    expect(
      RuleCompilationIncrementV1Schema.safeParse({
        op: "replace",
        path: "/members",
        value: [member],
      }).success,
    ).toBe(false);
  });
  it("表达式有明确结构并在递归前保护资源", () => {
    expect(
      RuleExpressionV1Schema.safeParse({
        kind: "gte",
        left: { kind: "input", inputId: "X" },
        right: { kind: "literal", value: 10, unit: "mm" },
      }).success,
    ).toBe(true);
    let deep: unknown = { kind: "literal", value: true };
    for (let i = 0; i < 33; i++) deep = { kind: "not", operand: deep };
    expect(RuleExpressionV1Schema.safeParse(deep).success).toBe(false);
    expect(
      RuleExpressionV1Schema.safeParse({
        kind: "all",
        operands: Array.from({ length: 1024 }, () => ({ kind: "literal", value: true })),
      }).success,
    ).toBe(false);
    expect(RuleExpressionV1Schema.safeParse({ kind: "eval", script: "return true" }).success).toBe(
      false,
    );
  });
});
