import { describe, expect, it } from "vitest";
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
} from "../src/materials/index.js";
import { NormalizedMonitoringDeliveryV1Schema } from "../src/engineering-workspace/monitoring-workspace.js";
import { SourceImportCommandV1Schema } from "../src/engineering-workspace/document-workspace.js";
import {
  ProjectRuleMemberV1Schema,
  ProjectRuleRuntimeSnapshotV1Schema,
  RuleCompilationIncrementV1Schema,
  RuleCompilationManifestV1Schema,
  RuleExpressionV1Schema,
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
const now = "2026-11-09T00:00:00Z";
const artifactRef = { kind: "content-artifact", reference: version } as const;

describe("资料、解析和真实证据契约", () => {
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
