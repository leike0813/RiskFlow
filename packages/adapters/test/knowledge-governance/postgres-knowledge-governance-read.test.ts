import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Kysely } from "kysely";

import type {
  AuthorizationContextV2,
  KnowledgeGovernanceReadQueryV1,
} from "@riskflow/contracts/ports";
import {
  ArtifactManifestV1Schema,
  makeArtifactError,
  type ArtifactStoreError,
  type ArtifactStoreV1,
} from "@riskflow/core/artifacts";
import { AccessServiceError } from "@riskflow/core/access";
import { IndicatorSystemDocumentV1Schema } from "@riskflow/core/assessment-config";
import { STRUCTURED_SCORING_RULE_ARTIFACT_PURPOSE_CODE_V1 } from "@riskflow/core/scoring-rules";
import {
  makeScoringRule,
  makeScoringRuleDocument,
  makeScoringRuleSourceBinding,
} from "../../../core/test/scoring-rules/fixture.js";

import {
  createPostgresKnowledgeGovernanceReadAdapter,
  PostgresMaterialPublicationReaderV1,
  type PostgresKnowledgeGovernanceReadAdapter,
} from "../../src/knowledge-governance/index.js";
import type { PostgresDatabase } from "../../src/postgres/types.js";
// C17 同一类正文的两种真实登记用途码：治理读必须按 manifest 原用途读取，不接受自造码。
import {
  IDENTIFICATION_KNOWLEDGE_CANDIDATE_PURPOSE_V1,
  IDENTIFICATION_KNOWLEDGE_PACKAGE_PURPOSE_V1,
} from "../../src/identification-knowledge/purposes.js";
import {
  startKnowledgeGovernanceFixture,
  type KnowledgeGovernancePostgresFixture,
} from "./fixture.js";

const now = "2030-01-01T00:00:00.000Z";
const projectId = "c32-governance-read-project";
const actorId = "manager-1";

const authorization = (
  overrides: Partial<AuthorizationContextV2> = {},
): AuthorizationContextV2 => ({
  schemaVersion: "2",
  authorizationContextRef: {
    kind: "authorization-context",
    reference: { entityId: `authorization-${projectId}-${actorId}`, versionId: "1" },
  },
  actorId,
  projectId,
  grantedActions: ["read-project-business-facts"],
  spatialScopeRefs: [],
  sourceAccessGrantRefs: [],
  authorizationPolicyRef: { entityId: "access-policy", versionId: "v1" },
  decidedAt: now,
  invocation: { kind: "human" },
  ...overrides,
});

const authContextRef = {
  kind: "authorization-context",
  reference: { entityId: "ctx-1", versionId: "1" },
};
const audit = "audit-1";
const digest = "a".repeat(64);
const evidence = [
  {
    locator: { sourceSegmentId: "DOC1-S1-SEG1" },
    sourceVersion: { entityId: "s1", versionId: "1" },
  },
];

const processModelPackage = {
  schemaVersion: "1",
  projectId,
  definitionType: "process-model",
  validationPolicyRef: { entityId: "vp", versionId: "1" },
  preparationSnapshotRef: {
    kind: "identification-preparation-snapshot",
    reference: { entityId: "prep-1", versionId: "1" },
  },
  generatedAt: now,
  nodes: [
    {
      nodeId: "PN-VDS-04",
      processKind: "变径空间扩挖",
      inputs: ["扩挖设计"],
      outputs: ["扩挖断面"],
      equipmentRefs: ["扩挖机构"],
      structuralComponentRefs: ["钢管片"],
      stateParameters: ["盾体直径"],
      monitoringIndicators: ["地表沉降"],
      applicability: {
        constructionMethod: ["变径盾构"],
        stratumCondition: ["软土"],
        engineeringStage: ["扩挖"],
      },
      evidence,
    },
  ],
  dependencyEdges: [],
};

const mechanismPackage = {
  schemaVersion: "1",
  projectId,
  definitionType: "risk-mechanism",
  validationPolicyRef: { entityId: "vp", versionId: "1" },
  preparationSnapshotRef: {
    kind: "identification-preparation-snapshot",
    reference: { entityId: "prep-1", versionId: "1" },
  },
  generatedAt: now,
  processModelReleaseRef: {
    kind: "process-model-release",
    reference: { entityId: "pm-release-1", versionId: "1" },
  },
  mechanisms: [
    {
      mechanismId: "MEC-VDS-017",
      mechanismType: "过挖与地表沉降",
      nodeIds: ["PN-VDS-04"],
      stateParameters: ["土仓/泥水压力"],
      monitoringIndicators: ["地表沉降"],
      applicability: {
        constructionMethod: ["变径盾构"],
        stratumCondition: ["软土"],
        engineeringStage: ["扩挖"],
      },
      preconditions: ["土仓压力不足"],
      triggeringFactors: ["超挖"],
      evolutionPath: ["变形发展"],
      consequences: ["地表沉降超限"],
      evidence,
    },
  ],
};

const matrixDocument = {
  schemaVersion: "1",
  definitionType: "risk-matrix",
  projectRevisionRef: {
    kind: "project-revision",
    reference: { entityId: projectId, versionId: "1" },
  },
  configurationSetRef: { entityId: "config-set", versionId: "1" },
  content: {
    matrixId: "matrix-1",
    matrixVersion: "2026.06",
    possibilityAxis: { bands: [{ bandId: "P1", lower: "0", upper: "0.2" }] },
    consequenceAxis: { bands: [{ bandId: "C1", lower: "0", upper: "0.2" }] },
    riskLevels: [{ levelId: "I", ordinal: 1 }],
    cells: [{ possibilityBandId: "P1", consequenceBandId: "C1", riskLevelId: "I" }],
  },
};

/** 同一风险矩阵的第二历史版本：正文必须按所请求的发布取，不取当前发布。 */
const matrixDocumentV2 = {
  ...matrixDocument,
  content: {
    ...matrixDocument.content,
    matrixVersion: "2026.07",
    riskLevels: [{ levelId: "II", ordinal: 2 }],
    cells: [{ possibilityBandId: "P1", consequenceBandId: "C1", riskLevelId: "II" }],
  },
};

const measureDocument = {
  schemaVersion: "1",
  definitionType: "measure-library",
  projectRevisionRef: {
    kind: "project-revision",
    reference: { entityId: projectId, versionId: "1" },
  },
  configurationSetRef: { entityId: "config-set", versionId: "1" },
  content: {
    measures: [
      {
        measureId: "MS-001",
        riskEventCategory: "地表沉降超限",
        applicabilityConditions: [{ dimension: "施工工法数据", values: ["变径盾构"] }],
        triggerTypes: ["监测指标越限"],
        steps: [{ stepOrdinal: 1, instruction: "加强注浆" }],
        resourceRequirements: ["注浆设备"],
        targetIndicatorIds: ["地表沉降"],
        evidenceRequirements: ["监测日报"],
        contraindications: [],
      },
    ],
  },
};

const standardLibraryPackage = {
  schemaVersion: "1",
  projectId,
  definitionType: "standard-library",
  validationPolicyRef: { entityId: "vp", versionId: "1" },
  preparationSnapshotRef: {
    kind: "identification-preparation-snapshot",
    reference: { entityId: "prep-1", versionId: "1" },
  },
  generatedAt: now,
  entries: [
    {
      entryId: "STD-001",
      level: "national",
      standardIdentity: "GB/T 50446",
      standardVersion: "2017",
      clauseRefs: ["4.1.2"],
      retrievalText: "已登记条文",
      applicability: {
        constructionMethod: ["变径盾构"],
        stratumCondition: ["软土"],
        engineeringStage: ["扩挖"],
      },
      evidence,
    },
  ],
};

const caseLibraryPackage = {
  schemaVersion: "1",
  projectId,
  definitionType: "case-library",
  validationPolicyRef: { entityId: "vp", versionId: "1" },
  preparationSnapshotRef: {
    kind: "identification-preparation-snapshot",
    reference: { entityId: "prep-1", versionId: "1" },
  },
  generatedAt: now,
  entries: [
    {
      entryId: "CASE-001",
      constructionMethod: "矿山法",
      engineeringConditions: ["复合地层"],
      process: ["开挖"],
      events: ["塌方"],
      outcomes: ["停工"],
      treatments: ["超前加固"],
      applicability: {
        constructionMethod: ["变径盾构"],
        stratumCondition: ["软土"],
        engineeringStage: ["扩挖"],
      },
      evidence,
    },
  ],
};

const configurationHeader = {
  schemaVersion: "1",
  projectRevisionRef: {
    kind: "project-revision",
    reference: { entityId: projectId, versionId: "1" },
  },
  configurationSetRef: { entityId: "config-set", versionId: "1" },
};

const indicatorSystemDocument = {
  ...configurationHeader,
  definitionType: "indicator-system",
  content: {
    indicators: [
      {
        indicatorId: "IND-001",
        name: "围岩压力",
        indicatorType: "发生可能性评估指标",
        group: "地质与围岩条件",
        applicabilityConditions: [],
        quantizationIntervalRef: { entityId: "qi-1", versionId: "1" },
        valueKind: "numeric",
        canonicalUnit: "MPa",
      },
    ],
  },
};

const indicatorFieldMappingDocument = {
  ...configurationHeader,
  definitionType: "indicator-field-mapping",
  content: {
    mappings: [
      {
        mappingId: "MAP-001",
        targetIndicatorId: "IND-001",
        origin: { kind: "source-field", documentType: "monitoring-report", fieldPath: ["a", "b"] },
        sourceUnit: "kPa",
        targetUnit: "MPa",
        conversion: { kind: "affine", scale: 0.001, offset: 0 },
      },
    ],
  },
};

const weightSetDocument = {
  ...configurationHeader,
  definitionType: "weight-set",
  content: {
    weightSetId: "WS-001",
    weightSetVersion: "2026.1",
    sourceRef: { entityId: "src-1", versionId: "1" },
    possibilityWeights: [{ indicatorId: "IND-001", basisPoints: 6000 }],
    consequenceWeights: [{ indicatorId: "IND-001", basisPoints: 4000 }],
  },
};

const scoringStrategyDocument = {
  ...configurationHeader,
  definitionType: "scoring-strategy",
  content: {
    possibility: {
      kind: "weighted-average",
      weightSetRef: { entityId: "WS-001", versionId: "1" },
      rounding: { mode: "half-away-from-zero", decimalScale: 2 },
    },
    consequence: { kind: "maximum" },
  },
};

const riskAcceptanceThresholdDocument = {
  ...configurationHeader,
  definitionType: "risk-acceptance-threshold",
  content: {
    riskMatrixRef: { entityId: "matrix-1", versionId: "1" },
    thresholds: [
      { thresholdId: "RAT-001", applicabilityConditions: [], maximumAcceptedLevelId: "II" },
    ],
  },
};

const monitoringWarningThresholdDocument = {
  ...configurationHeader,
  definitionType: "monitoring-warning-threshold",
  content: {
    riskMatrixRef: { entityId: "matrix-1", versionId: "1" },
    thresholds: [
      {
        thresholdId: "MWT-001",
        monitoringIndicator: "地表沉降",
        parameterCode: "settlement",
        metric: "value",
        unit: "mm",
        comparison: { operator: "gte", boundary: "10" },
        warningLevelId: "III",
      },
    ],
  },
};

const jointTriggerPolicyDocument = {
  ...configurationHeader,
  definitionType: "joint-trigger-policy",
  content: {
    rules: [
      {
        ruleId: "JTP-001",
        applicabilityConditions: [],
        monitoringThresholdIds: ["MWT-001", "MWT-002"],
        operator: "at-least",
        count: 2,
      },
    ],
  },
};

const artifactVersion = `sha256:${"c".repeat(64)}`;
const artifactRef = (id: string) => ({
  kind: "content-artifact",
  reference: { entityId: id, versionId: artifactVersion },
});

const bodies = new Map<string, string>([
  [`art-pm@${artifactVersion}`, JSON.stringify(processModelPackage)],
  [`art-mec@${artifactVersion}`, JSON.stringify(mechanismPackage)],
  [`art-matrix@${artifactVersion}`, JSON.stringify(matrixDocument)],
  [`art-matrix-2@${artifactVersion}`, JSON.stringify(matrixDocumentV2)],
  [`art-measure@${artifactVersion}`, JSON.stringify(measureDocument)],
  [`art-std@${artifactVersion}`, JSON.stringify(standardLibraryPackage)],
  [`art-case@${artifactVersion}`, JSON.stringify(caseLibraryPackage)],
  [`art-ind@${artifactVersion}`, JSON.stringify(indicatorSystemDocument)],
  [`art-map@${artifactVersion}`, JSON.stringify(indicatorFieldMappingDocument)],
  [`art-weight@${artifactVersion}`, JSON.stringify(weightSetDocument)],
  [`art-strategy@${artifactVersion}`, JSON.stringify(scoringStrategyDocument)],
  [`art-accept@${artifactVersion}`, JSON.stringify(riskAcceptanceThresholdDocument)],
  [`art-monitor@${artifactVersion}`, JSON.stringify(monitoringWarningThresholdDocument)],
  [`art-joint@${artifactVersion}`, JSON.stringify(jointTriggerPolicyDocument)],
]);

/**
 * 登记用途：治理读必须按 manifest 上的原用途一次选择，不按类型猜码。
 *
 * C17 四类同一份正文允许两种真实登记用途：旧已登记包（`art-pm`/`art-mec`/`art-std`）与
 * 正式写入发布的候选包（`art-case` 用 C17 自己的常量登记）。两者都必须能精确只读。
 */
const purposes = new Map<string, string>([
  [`art-pm@${artifactVersion}`, IDENTIFICATION_KNOWLEDGE_PACKAGE_PURPOSE_V1],
  [`art-mec@${artifactVersion}`, IDENTIFICATION_KNOWLEDGE_PACKAGE_PURPOSE_V1],
  [`art-std@${artifactVersion}`, IDENTIFICATION_KNOWLEDGE_PACKAGE_PURPOSE_V1],
  [`art-case@${artifactVersion}`, IDENTIFICATION_KNOWLEDGE_CANDIDATE_PURPOSE_V1],
  [`art-matrix@${artifactVersion}`, "assessment-configuration"],
  [`art-matrix-2@${artifactVersion}`, "assessment-configuration"],
  [`art-measure@${artifactVersion}`, "assessment-configuration"],
  [`art-ind@${artifactVersion}`, "assessment-configuration"],
  [`art-map@${artifactVersion}`, "assessment-configuration"],
  [`art-weight@${artifactVersion}`, "assessment-configuration"],
  [`art-strategy@${artifactVersion}`, "assessment-configuration"],
  [`art-accept@${artifactVersion}`, "assessment-configuration"],
  [`art-monitor@${artifactVersion}`, "assessment-configuration"],
  [`art-joint@${artifactVersion}`, "assessment-configuration"],
]);

const manifestFor = (
  projectIdValue: string,
  reference: { readonly entityId: string; readonly versionId: string },
) =>
  ArtifactManifestV1Schema.parse({
    schemaVersion: "1",
    artifactRef: { kind: "content-artifact", reference },
    artifactKind: "content",
    content: {
      hash: { value: reference.versionId.slice("sha256:".length), algorithm: "sha256" },
      byteLength: 1,
    },
    mediaType: "application/json",
    purposeCode: purposes.get(`${reference.entityId}@${reference.versionId}`) ?? "",
    access: {
      projectId: projectIdValue,
      spatialScopeRefs: [],
      sourceAccessGrantRefs: [],
      authorizationPolicyRefs: [{ entityId: "access-policy", versionId: "v1" }],
    },
    writePolicyRef: { entityId: "artifact-policy", versionId: "v1" },
    parentArtifactRefs: [],
    evidenceReferences: [],
    producerCommandId: "cmd-c32-governance-seed",
    authorizationContextRef: {
      kind: "authorization-context",
      reference: { entityId: "ctx-1", versionId: "1" },
    },
    auditTrailRef: { kind: "audit-trail", reference: { entityId: "audit-1", versionId: "1" } },
    occurredAt: now,
    recordedAt: now,
    persistedAt: now,
  });

/**
 * 正文工件登记的必需来源授权（来源身份 → 授权引用）。
 *
 * 与 C04 `assertReadable` 同一判定：授权必须覆盖全部登记来源，多一个无关来源不失效，
 * 撤掉任一必需来源则该次读取关闭。
 */
const sourceGrants = new Map<
  string,
  readonly { reference: { entityId: string; versionId: string } }[]
>();

const grantIdentity = (value: { reference: { entityId: string; versionId: string } }) =>
  `${value.reference.entityId}@${value.reference.versionId}`;

/** C04 正文读取句柄里本读面用到的两项：内容流与完成回执。 */
type StubReadResult = {
  readonly content: AsyncIterable<Uint8Array>;
  readonly completed: Promise<void>;
};

/** 故障与分类场景的 C04 存储替身：只实现正文读取，写入方法不在读面使用。 */
const readStore = (open: () => Promise<StubReadResult>): ArtifactStoreV1 =>
  ({
    open,
    put: async () => Promise.reject(new Error("put is not used by the read adapter")),
  }) as unknown as ArtifactStoreV1;

/** 返回给定正文的存储替身；完成回执可注入失败以验证「没有回执不算成功」。 */
const bodyStore = (text: string, completed: Promise<void> = Promise.resolve()): ArtifactStoreV1 =>
  readStore(async () => ({
    content: (async function* () {
      yield new TextEncoder().encode(text);
    })(),
    completed,
  }));

const stubArtifactStore = {
  open: async (request: {
    artifactRef: { reference: { entityId: string; versionId: string } };
    purposeCode: string;
    authorization?: {
      readonly sourceAccessGrantRefs?: readonly {
        readonly reference: { readonly entityId: string; readonly versionId: string };
      }[];
    };
  }) => {
    const key = `${request.artifactRef.reference.entityId}@${request.artifactRef.reference.versionId}`;
    const text = bodies.get(key);
    // C04 判定读取：用途码必须与登记 manifest 逐字相等，否则关闭失败。
    if (text === undefined || purposes.get(key) !== request.purposeCode) {
      throw makeArtifactError("ARTIFACT_ACCESS_DENIED", "read.authorization");
    }
    const required = sourceGrants.get(key) ?? [];
    const granted = new Set(
      (request.authorization?.sourceAccessGrantRefs ?? []).map((grant) => grantIdentity(grant)),
    );
    if (!required.every((grant) => granted.has(grantIdentity(grant)))) {
      throw makeArtifactError("ARTIFACT_ACCESS_DENIED", "read.authorization");
    }
    const bytes = new TextEncoder().encode(text);
    return {
      content: (async function* () {
        yield bytes;
      })(),
      completed: Promise.resolve(),
    };
  },
  put: async () => {
    throw new Error("put is not used by the read adapter");
  },
} as unknown as ArtifactStoreV1;

const readManifest = async (
  projectIdValue: string,
  artifactRefValue: {
    readonly kind: string;
    readonly reference: { readonly entityId: string; readonly versionId: string };
  },
) => {
  const reference = artifactRefValue.reference;
  const key = `${reference.entityId}@${reference.versionId}`;
  if (!bodies.has(key)) return undefined;
  return manifestFor(projectIdValue, reference);
};

const queryFor = (
  queryId: string,
  payload: KnowledgeGovernanceReadQueryV1["payload"],
  auth: AuthorizationContextV2 = authorization(),
): KnowledgeGovernanceReadQueryV1 => ({
  queryId,
  projectId,
  actorId,
  requestedAt: now,
  authorization: auth,
  kind: "governance-read",
  payload,
});

describe("C32 PostgreSQL knowledge governance read adapter", () => {
  let fixture: KnowledgeGovernancePostgresFixture;
  let adapter: PostgresKnowledgeGovernanceReadAdapter;

  beforeAll(async () => {
    fixture = await startKnowledgeGovernanceFixture();
    const db = fixture.runtime.db;
    // C03 命令回执与审计条目：治理行经外键依赖它们。
    await db
      .insertInto("business.command_receipts" as never)
      .values({
        project_id: projectId,
        command_kind: "knowledge-modeling.govern.v1",
        idempotency_key: "c32-governance-seed",
        command_id: "cmd-c32-governance-seed",
        payload_sha256: "b".repeat(64),
        result_ref: JSON.stringify({
          kind: "knowledge-definition",
          reference: { entityId: "seed", versionId: "1" },
        }),
        audit_entry_id: audit,
        actor_ref: actorId,
        authorization_context_ref: JSON.stringify(authContextRef),
        completed_at: now,
        created_at: now,
      } as never)
      .execute();
    await db
      .insertInto("audit.entries" as never)
      .values({
        audit_entry_id: audit,
        project_id: projectId,
        action: "knowledge-modeling.seed",
        target_ref: JSON.stringify({ entityId: "seed", versionId: "1" }),
        actor_ref: actorId,
        authorization_context_ref: JSON.stringify(authContextRef),
        version_ref: JSON.stringify({ entityId: "seed", versionId: "1" }),
        occurred_at: now,
        recorded_at: now,
        command_id: "cmd-c32-governance-seed",
        idempotency_key: "c32-governance-seed",
      } as never)
      .execute();
    const insertDefinition = (id: string, type: string) =>
      db
        .insertInto("business.knowledge_definitions" as never)
        .values({
          definition_id: id,
          version_id: "1",
          project_id: projectId,
          definition_type: type,
          created_by: actorId,
          authorization_context_ref: JSON.stringify(authContextRef),
          command_id: "cmd-c32-governance-seed",
          audit_entry_id: audit,
          created_at: now,
          occurred_at: now,
          recorded_at: now,
          persisted_at: now,
        } as never)
        .execute();
    const insertRevision = (
      id: string,
      definitionId: string,
      type: string,
      artifactId: string,
      recordedAt: string,
    ) =>
      db
        .insertInto("business.knowledge_revisions" as never)
        .values({
          revision_id: id,
          version_id: "1",
          definition_id: definitionId,
          definition_version_id: "1",
          project_id: projectId,
          definition_type: type,
          candidate_artifact_entity_id: artifactId,
          candidate_artifact_version_id: "1",
          candidate_artifact_ref: JSON.stringify(artifactRef(artifactId)),
          evidence_references: JSON.stringify(evidence),
          base_release_ref: null,
          base_revision_ref: null,
          artifact_identity_digest: digest,
          command_id: "cmd-c32-governance-seed",
          actor_ref: actorId,
          authorization_context_ref: JSON.stringify(authContextRef),
          audit_entry_id: audit,
          occurred_at: recordedAt,
          recorded_at: recordedAt,
          persisted_at: recordedAt,
        } as never)
        .execute();
    const insertLink = (attemptId: string, revisionId: string) =>
      db
        .insertInto("business.knowledge_review_links" as never)
        .values({
          review_attempt_id: attemptId,
          version_id: "1",
          project_id: projectId,
          revision_id: revisionId,
          revision_version_id: "1",
          revision_ref: JSON.stringify({
            kind: "knowledge-revision",
            reference: { entityId: revisionId, versionId: "1" },
          }),
          review_policy_entity_id: "rp",
          review_policy_version_id: "1",
          review_policy_ref: JSON.stringify({ entityId: "rp", versionId: "1" }),
          validation_snapshot_ref: JSON.stringify({
            kind: "content-artifact",
            reference: { entityId: "vs-1", versionId: "1" },
          }),
          evidence_snapshot_ref: JSON.stringify({
            kind: "content-artifact",
            reference: { entityId: "es-1", versionId: "1" },
          }),
          waiting_run_ref: JSON.stringify({
            kind: "workflow-run",
            reference: { entityId: "run-1", versionId: "1" },
          }),
          review_task_ref: null,
          review_decision_ref: null,
          state: "waiting",
          requested_by: actorId,
          authorization_context_ref: JSON.stringify(authContextRef),
          command_id: "cmd-c32-governance-seed",
          audit_entry_id: audit,
          requested_at: now,
          occurred_at: now,
          recorded_at: now,
          persisted_at: now,
        } as never)
        .execute();
    const insertRelease = (
      id: string,
      definitionId: string,
      revisionId: string,
      type: string,
      recordedAt: string = now,
    ) =>
      db
        .insertInto("business.knowledge_releases" as never)
        .values({
          release_id: id,
          version_id: "1",
          definition_id: definitionId,
          definition_version_id: "1",
          project_id: projectId,
          definition_type: type,
          revision_id: revisionId,
          revision_version_id: "1",
          revision_ref: JSON.stringify({
            kind: "knowledge-revision",
            reference: { entityId: revisionId, versionId: "1" },
          }),
          review_task_ref: JSON.stringify({
            kind: "review-task",
            reference: { entityId: "rt-1", versionId: "1" },
          }),
          review_decision_ref: JSON.stringify({
            kind: "review-decision",
            reference: { entityId: "rd-1", versionId: "1" },
          }),
          effective_from: recordedAt,
          restored_from_release_ref: null,
          reason_code: null,
          command_id: "cmd-c32-governance-seed",
          actor_ref: actorId,
          authorization_context_ref: JSON.stringify(authContextRef),
          audit_entry_id: audit,
          occurred_at: recordedAt,
          recorded_at: recordedAt,
          persisted_at: recordedAt,
        } as never)
        .execute();
    const insertDecision = (id: string, releaseId: string, definitionId: string) =>
      db
        .insertInto("business.knowledge_release_decisions" as never)
        .values({
          decision_id: id,
          version_id: "1",
          release_id: releaseId,
          release_version_id: "1",
          project_id: projectId,
          definition_id: definitionId,
          release_ref: JSON.stringify({
            kind: "knowledge-release",
            reference: { entityId: releaseId, versionId: "1" },
          }),
          decision: "deactivated",
          reason_code: "superseded",
          command_id: "cmd-c32-governance-seed",
          actor_ref: actorId,
          authorization_context_ref: JSON.stringify(authContextRef),
          audit_entry_id: audit,
          occurred_at: now,
          recorded_at: now,
          persisted_at: now,
        } as never)
        .execute();

    // D1 risk-mechanism：草稿修订（无发布）
    await insertDefinition("def-mec", "risk-mechanism");
    await insertRevision("rev-mec-1", "def-mec", "risk-mechanism", "art-mec", now);
    // D2 case-library：在审修订
    await insertDefinition("def-case", "case-library");
    await insertRevision("rev-case-1", "def-case", "case-library", "art-case", now);
    await insertLink("attempt-case-1", "rev-case-1");
    // D3 risk-matrix：已发布
    await insertDefinition("def-matrix", "risk-matrix");
    await insertRevision("rev-matrix-1", "def-matrix", "risk-matrix", "art-matrix", now);
    await insertRelease("rel-matrix-1", "def-matrix", "rev-matrix-1", "risk-matrix");
    // D4 measure-library：发布后停用
    await insertDefinition("def-measure", "measure-library");
    await insertRevision("rev-measure-1", "def-measure", "measure-library", "art-measure", now);
    await insertRelease("rel-measure-1", "def-measure", "rev-measure-1", "measure-library");
    await insertDecision("dec-measure-1", "rel-measure-1", "def-measure");
    // D5 process-model：已发布
    await insertDefinition("def-pm", "process-model");
    await insertRevision("rev-pm-1", "def-pm", "process-model", "art-pm", now);
    await insertRelease("rel-pm-1", "def-pm", "rev-pm-1", "process-model");
    await insertDefinition("def-rules", "structured-scoring-rule");
    await insertRevision("rev-rules-1", "def-rules", "structured-scoring-rule", "art-rules", now);
    await insertRelease("rel-rules-1", "def-rules", "rev-rules-1", "structured-scoring-rule");
    // D6 规范与七类指标配置：各自已发布，按类型单稳定身份
    // 类比案例库沿用 D2 已登记的审中修订：工程内每类定义只登记一次。
    for (const [type, artifactId] of [
      ["standard-library", "art-std"],
      ["indicator-system", "art-ind"],
      ["indicator-field-mapping", "art-map"],
      ["weight-set", "art-weight"],
      ["scoring-strategy", "art-strategy"],
      ["risk-acceptance-threshold", "art-accept"],
      ["monitoring-warning-threshold", "art-monitor"],
      ["joint-trigger-policy", "art-joint"],
    ] as const) {
      await insertDefinition(`def-${type}`, type);
      await insertRevision(`rev-${type}-1`, `def-${type}`, type, artifactId, now);
      await insertRelease(`rel-${type}-1`, `def-${type}`, `rev-${type}-1`, type);
    }
    // D3 的第二历史修订与发布：同一稳定定义的较新版本。精确读取旧版本必须返回旧正文，
    // 而不是当前发布；目录与当前发布集合指向较新的那次。
    const later = "2030-01-02T00:00:00.000Z";
    await insertRevision("rev-matrix-2", "def-matrix", "risk-matrix", "art-matrix-2", later);
    await insertRelease("rel-matrix-2", "def-matrix", "rev-matrix-2", "risk-matrix", later);

    adapter = createPostgresKnowledgeGovernanceReadAdapter({
      db: fixture.runtime.db,
      access: fixture.access,
      artifactStore: stubArtifactStore,
      // 治理读按精确登记工件取 manifest 选定合法用途（design D-06）。
      readManifest,
    }) as PostgresKnowledgeGovernanceReadAdapter;
  }, 240_000);

  afterAll(async () => {
    await fixture?.close();
  }, 60_000);

  it("list-definitions 按类型返回生命周期状态与版本摘要（无正文）", async () => {
    const result = await adapter.read(
      queryFor("q-list-mec", { operation: "list-definitions", definitionType: "risk-mechanism" }),
    );
    expect(result.kind).toBe("succeeded");
    if (result.kind !== "succeeded" || result.result.kind !== "list-definitions") return;
    expect(result.result.totalCount).toBe(1);
    expect(result.result.items[0]).toMatchObject({
      definitionRef: { reference: { entityId: "def-mec" } },
      summary: expect.stringContaining("1 条依据"),
      lifecycleStatus: "draft",
    });
    const inReview = await adapter.read(
      queryFor("q-list-case", { operation: "list-definitions", definitionType: "case-library" }),
    );
    expect(inReview.kind).toBe("succeeded");
    if (inReview.kind !== "succeeded" || inReview.result.kind !== "list-definitions") return;
    expect(inReview.result.items[0]).toMatchObject({
      definitionRef: { reference: { entityId: "def-case" } },
      lifecycleStatus: "in-review",
    });
    for (const item of [...result.result.items, ...inReview.result.items]) {
      expect(item).not.toHaveProperty("body");
    }
  });

  it("list-definitions 支持生命周期筛选与关键字", async () => {
    const published = await adapter.read(
      queryFor("q-list-published", {
        operation: "list-definitions",
        definitionType: "risk-matrix",
        lifecycleStatus: "published",
      }),
    );
    expect(published.kind).toBe("succeeded");
    if (published.kind !== "succeeded" || published.result.kind !== "list-definitions") return;
    expect(published.result.items).toHaveLength(1);
    // 该类型已有第二个历史发布：目录当前发布是较新的那次。
    expect(published.result.items[0]).toMatchObject({
      lifecycleStatus: "published",
      currentReleaseRef: { reference: { entityId: "rel-matrix-2" } },
    });
    const keyword = await adapter.read(
      queryFor("q-list-keyword", {
        operation: "list-definitions",
        definitionType: "case-library",
        keyword: "case",
      }),
    );
    expect(keyword.kind).toBe("succeeded");
    if (keyword.kind !== "succeeded" || keyword.result.kind !== "list-definitions") return;
    expect(keyword.result.items.map((item) => item.definitionRef.reference.entityId)).toEqual([
      "def-case",
    ]);
  });

  it("read-definition-release 返回矩阵正文且可重放", async () => {
    const read = await adapter.read(
      queryFor("q-read-matrix", {
        operation: "read-definition-release",
        knowledgeReleaseRef: {
          kind: "knowledge-release",
          reference: { entityId: "rel-matrix-1", versionId: "1" },
        },
      }),
    );
    expect(read.kind).toBe("succeeded");
    if (read.kind !== "succeeded" || read.result.kind !== "read-definition-release") return;
    expect(read.result.body).toMatchObject({
      definitionType: "risk-matrix",
      matrixId: "matrix-1",
      riskLevels: [{ levelId: "I", ordinal: 1 }],
      cells: [{ possibilityBandId: "P1", consequenceBandId: "C1", riskLevelId: "I" }],
    });
    expect(read.result.deactivatedAt).toBeUndefined();
    const replay = await adapter.read(
      queryFor("q-read-matrix-replay", {
        operation: "read-definition-release",
        knowledgeReleaseRef: {
          kind: "knowledge-release",
          reference: { entityId: "rel-matrix-1", versionId: "1" },
        },
      }),
    );
    expect(replay).toEqual(read);
  });

  it("精确发布与修订读取返回所请求版本的正文，不回落当前发布", async () => {
    const releaseRead = (queryId: string, releaseId: string) =>
      adapter.read(
        queryFor(queryId, {
          operation: "read-definition-release",
          knowledgeReleaseRef: {
            kind: "knowledge-release",
            reference: { entityId: releaseId, versionId: "1" },
          },
        }),
      );
    const older = await releaseRead("q-history-old", "rel-matrix-1");
    const newer = await releaseRead("q-history-new", "rel-matrix-2");
    expect(older.kind).toBe("succeeded");
    expect(newer.kind).toBe("succeeded");
    if (older.kind !== "succeeded" || newer.kind !== "succeeded") return;
    if (
      older.result.kind !== "read-definition-release" ||
      newer.result.kind !== "read-definition-release"
    )
      return;
    // 两次发布属于同一稳定定义，但正文各自属于被请求的那一版。
    expect(older.result.releaseRef.reference.entityId).toBe("rel-matrix-1");
    expect(older.result.body).toMatchObject({
      definitionType: "risk-matrix",
      matrixVersion: "2026.06",
      riskLevels: [{ levelId: "I", ordinal: 1 }],
    });
    expect(newer.result.body).toMatchObject({
      definitionType: "risk-matrix",
      matrixVersion: "2026.07",
      riskLevels: [{ levelId: "II", ordinal: 2 }],
    });
    expect(older.result.body).not.toMatchObject({ matrixVersion: "2026.07" });

    // 修订级精确读取同样只返回该修订正文。
    const olderRevision = await adapter.read(
      queryFor("q-history-revision", {
        operation: "read-definition-revision",
        knowledgeRevisionRef: {
          kind: "knowledge-revision",
          reference: { entityId: "rev-matrix-1", versionId: "1" },
        },
      }),
    );
    expect(olderRevision.kind).toBe("succeeded");
    if (
      olderRevision.kind !== "succeeded" ||
      olderRevision.result.kind !== "read-definition-revision"
    )
      return;
    expect(olderRevision.result.body).toEqual(older.result.body);

    // 目录与当前发布集合指向较新的那次，旧发布仍按其自身版本精确可读。
    const current = await adapter.read(
      queryFor("q-history-current", {
        operation: "current-release-set",
        requiredDefinitionTypes: ["risk-matrix"],
      }),
    );
    expect(current.kind).toBe("succeeded");
    if (current.kind !== "succeeded" || current.result.kind !== "current-release-set") return;
    expect(current.result.releases.map((member) => member.releaseRef.reference.entityId)).toEqual([
      "rel-matrix-2",
    ]);
  });

  it("read-definition-release 对已停用发布返回 deactivatedAt；read-definition-revision 返回草稿状态与机理正文", async () => {
    const deactivated = await adapter.read(
      queryFor("q-read-measure", {
        operation: "read-definition-release",
        knowledgeReleaseRef: {
          kind: "knowledge-release",
          reference: { entityId: "rel-measure-1", versionId: "1" },
        },
      }),
    );
    expect(deactivated.kind).toBe("succeeded");
    if (deactivated.kind !== "succeeded" || deactivated.result.kind !== "read-definition-release")
      return;
    expect(deactivated.result.deactivatedAt).toBe(now);
    expect(deactivated.result.body).toMatchObject({
      definitionType: "measure-library",
      measures: [{ measureId: "MS-001" }],
    });

    const draft = await adapter.read(
      queryFor("q-read-rev-mec", {
        operation: "read-definition-revision",
        knowledgeRevisionRef: {
          kind: "knowledge-revision",
          reference: { entityId: "rev-mec-1", versionId: "1" },
        },
      }),
    );
    expect(draft.kind).toBe("succeeded");
    if (draft.kind !== "succeeded" || draft.result.kind !== "read-definition-revision") return;
    expect(draft.result.revisionStatus).toBe("draft");
    expect(draft.result.body).toMatchObject({
      definitionType: "risk-mechanism",
      mechanisms: [{ mechanismId: "MEC-VDS-017", mechanismType: "过挖与地表沉降" }],
    });
    expect(draft.result.evidenceReferences).toHaveLength(1);
  });

  it("current-release-set 只含当前有效发布", async () => {
    const result = await adapter.read(
      queryFor("q-release-set", { operation: "current-release-set" }),
    );
    expect(result.kind).toBe("succeeded");
    if (result.kind !== "succeeded" || result.result.kind !== "current-release-set") return;
    const byType = new Map(
      result.result.releases.map((member) => [
        member.definitionType,
        member.releaseRef.reference.entityId,
      ]),
    );
    expect(byType.get("risk-matrix")).toBe("rel-matrix-2");
    expect(byType.get("process-model")).toBe("rel-pm-1");
    expect(byType.has("measure-library")).toBe(false);
  });

  it("越权、跨工程与不存在同形失败", async () => {
    const wrongProject = await adapter.read(
      queryFor(
        "q-denied-project",
        { operation: "current-release-set" },
        authorization({ projectId: "project-other" }),
      ),
    );
    expect(wrongProject.kind).toBe("failed");
    if (wrongProject.kind === "failed") {
      expect(wrongProject.error.code).toBe("AUTHORIZATION_DENIED");
    }
    const missing = await adapter.read(
      queryFor("q-denied-missing", {
        operation: "read-definition-release",
        knowledgeReleaseRef: {
          kind: "knowledge-release",
          reference: { entityId: "rel-missing", versionId: "1" },
        },
      }),
    );
    expect(missing.kind).toBe("failed");
    if (missing.kind === "failed") {
      expect(missing.error.code).toBe("AUTHORIZATION_DENIED");
    }
    const noCapability = await adapter.read(
      queryFor(
        "q-denied-capability",
        { operation: "current-release-set" },
        authorization({ grantedActions: ["read-source-content-and-originals"] }),
      ),
    );
    expect(noCapability.kind).toBe("failed");
    if (noCapability.kind === "failed") {
      expect(noCapability.error.code).toBe("AUTHORIZATION_DENIED");
    }
  });

  it("九类新增正文按正式 Schema 解析并保全原字段与版本", async () => {
    const expectations = [
      [
        "standard-library",
        {
          definitionType: "standard-library",
          entries: [
            {
              entryId: "STD-001",
              level: "national",
              standardIdentity: "GB/T 50446",
              standardVersion: "2017",
              clauseRefs: ["4.1.2"],
              retrievalText: "已登记条文",
            },
          ],
        },
      ],
      [
        "case-library",
        {
          definitionType: "case-library",
          entries: [
            {
              entryId: "CASE-001",
              constructionMethod: "矿山法",
              engineeringConditions: ["复合地层"],
              process: ["开挖"],
              events: ["塌方"],
              outcomes: ["停工"],
              treatments: ["超前加固"],
            },
          ],
        },
      ],
      [
        "indicator-system",
        {
          definitionType: "indicator-system",
          configurationSetRef: { entityId: "config-set", versionId: "1" },
          indicators: [
            {
              indicatorId: "IND-001",
              name: "围岩压力",
              valueKind: "numeric",
              canonicalUnit: "MPa",
              quantizationIntervalRef: { entityId: "qi-1", versionId: "1" },
            },
          ],
        },
      ],
      [
        "indicator-field-mapping",
        {
          definitionType: "indicator-field-mapping",
          mappings: [
            {
              mappingId: "MAP-001",
              targetIndicatorId: "IND-001",
              sourceUnit: "kPa",
              targetUnit: "MPa",
              conversion: { kind: "affine", scale: 0.001, offset: 0 },
            },
          ],
        },
      ],
      [
        "weight-set",
        {
          definitionType: "weight-set",
          weightSetId: "WS-001",
          weightSetVersion: "2026.1",
          possibilityWeights: [{ indicatorId: "IND-001", basisPoints: 6000 }],
          consequenceWeights: [{ indicatorId: "IND-001", basisPoints: 4000 }],
        },
      ],
      [
        "scoring-strategy",
        {
          definitionType: "scoring-strategy",
          possibility: { kind: "weighted-average" },
          consequence: { kind: "maximum" },
        },
      ],
      [
        "risk-acceptance-threshold",
        {
          definitionType: "risk-acceptance-threshold",
          riskMatrixRef: { entityId: "matrix-1", versionId: "1" },
          thresholds: [
            { thresholdId: "RAT-001", applicabilityConditions: [], maximumAcceptedLevelId: "II" },
          ],
        },
      ],
      [
        "monitoring-warning-threshold",
        {
          definitionType: "monitoring-warning-threshold",
          riskMatrixRef: { entityId: "matrix-1", versionId: "1" },
          thresholds: [
            {
              thresholdId: "MWT-001",
              monitoringIndicator: "地表沉降",
              parameterCode: "settlement",
              metric: "value",
              unit: "mm",
              comparison: { operator: "gte", boundary: "10" },
              warningLevelId: "III",
            },
          ],
        },
      ],
      [
        "joint-trigger-policy",
        {
          definitionType: "joint-trigger-policy",
          rules: [
            {
              ruleId: "JTP-001",
              monitoringThresholdIds: ["MWT-001", "MWT-002"],
              operator: "at-least",
              count: 2,
            },
          ],
        },
      ],
    ] as const;
    for (const [definitionType, expected] of expectations) {
      // 类比案例库在本工程只有审中修订，其余类型按精确发布读取。
      const read =
        definitionType === "case-library"
          ? await adapter.read(
              queryFor(`q-read-${definitionType}`, {
                operation: "read-definition-revision",
                knowledgeRevisionRef: {
                  kind: "knowledge-revision",
                  reference: { entityId: "rev-case-1", versionId: "1" },
                },
              }),
            )
          : await adapter.read(
              queryFor(`q-read-${definitionType}`, {
                operation: "read-definition-release",
                knowledgeReleaseRef: {
                  kind: "knowledge-release",
                  reference: { entityId: `rel-${definitionType}-1`, versionId: "1" },
                },
              }),
            );
      expect(read.kind).toBe("succeeded");
      if (
        read.kind !== "succeeded" ||
        (read.result.kind !== "read-definition-release" &&
          read.result.kind !== "read-definition-revision")
      ) {
        throw new Error(`${definitionType} read did not succeed`);
      }
      expect(read.result.definitionType).toBe(definitionType);
      expect(read.result.body).toMatchObject(expected);
    }
  });

  it("目录总量由数据库计算，跨筛选游标被拒绝，历史详情不依赖目录", async () => {
    const listed = await adapter.read(
      queryFor("q-catalog-standard", {
        operation: "list-definitions",
        definitionType: "standard-library",
      }),
    );
    expect(listed.kind).toBe("succeeded");
    if (listed.kind !== "succeeded" || listed.result.kind !== "list-definitions") return;
    expect(listed.result.totalCount).toBe(1);
    expect(listed.result.items).toHaveLength(1);
    expect(listed.result.items[0]).toMatchObject({
      definitionRef: { reference: { entityId: "def-standard-library" } },
      lifecycleStatus: "published",
      currentReleaseRef: { reference: { entityId: "rel-standard-library-1" } },
    });
    expect(listed.result.nextCursor).toBeUndefined();

    // 关键字不匹配时总量为零，而不是当前页条数。
    const noMatch = await adapter.read(
      queryFor("q-catalog-keyword", {
        operation: "list-definitions",
        definitionType: "standard-library",
        keyword: "no-such-definition",
      }),
    );
    expect(noMatch.kind).toBe("succeeded");
    if (noMatch.kind !== "succeeded" || noMatch.result.kind !== "list-definitions") return;
    expect(noMatch.result.totalCount).toBe(0);
    expect(noMatch.result.items).toHaveLength(0);

    // 游标绑定筛选：类型不同的游标不得串到别的目录。
    const foreignCursor = Buffer.from(
      JSON.stringify({
        projectId,
        definitionType: "case-library",
        offset: 0,
      }),
      "utf8",
    ).toString("base64url");
    const crossed = await adapter.read(
      queryFor("q-catalog-crossed", {
        operation: "list-definitions",
        definitionType: "standard-library",
        cursor: foreignCursor,
      }),
    );
    expect(crossed.kind).toBe("failed");
    if (crossed.kind === "failed") {
      expect(crossed.error.code).toBe("AUTHORIZATION_DENIED");
    }

    // 合法空续页：偏移越界返回空页，总量仍由数据库给出。
    const emptyCursor = Buffer.from(
      JSON.stringify({ projectId, definitionType: "standard-library", offset: 5 }),
      "utf8",
    ).toString("base64url");
    const empty = await adapter.read(
      queryFor("q-catalog-empty", {
        operation: "list-definitions",
        definitionType: "standard-library",
        cursor: emptyCursor,
      }),
    );
    expect(empty.kind).toBe("succeeded");
    if (empty.kind !== "succeeded" || empty.result.kind !== "list-definitions") return;
    expect(empty.result.items).toHaveLength(0);
    expect(empty.result.totalCount).toBe(1);

    // 精确历史详情不依赖目录首页：直接读已停用发布仍然可用。
    const deactivated = await adapter.read(
      queryFor("q-read-deactivated", {
        operation: "read-definition-release",
        knowledgeReleaseRef: {
          kind: "knowledge-release",
          reference: { entityId: "rel-measure-1", versionId: "1" },
        },
      }),
    );
    expect(deactivated.kind).toBe("succeeded");
    if (deactivated.kind !== "succeeded" || deactivated.result.kind !== "read-definition-release")
      return;
    expect(deactivated.result.deactivatedAt).toBe(now);
  });

  it.each(["named", "historical", "absent", "denied", "technical"] as const)(
    "评分规则指标名来自精确配置接缝：%s",
    async (scenario) => {
      const document = makeScoringRuleDocument({
        members: [
          {
            rule: makeScoringRule({ indicatorItem: "IND-001" }),
            binding: makeScoringRuleSourceBinding(),
          },
        ],
      });
      const key = `art-rules@${artifactVersion}`;
      bodies.set(key, JSON.stringify(document));
      purposes.set(key, STRUCTURED_SCORING_RULE_ARTIFACT_PURPOSE_CODE_V1);
      try {
        const reader = createPostgresKnowledgeGovernanceReadAdapter({
          db: fixture.runtime.db,
          access: fixture.access,
          artifactStore: stubArtifactStore,
          readManifest,
          readIndicatorSystemForConfiguration: async (input) => {
            expect(input).toMatchObject({
              projectId,
              projectRevisionRef: document.projectRevisionRef,
              configurationSetRef: document.configurationSetRef,
            });
            if (scenario === "absent") return undefined;
            if (scenario === "denied")
              throw makeArtifactError("ARTIFACT_ACCESS_DENIED", "read.authorization");
            if (scenario === "technical") throw new Error("storage unavailable");
            return IndicatorSystemDocumentV1Schema.parse({
              ...indicatorSystemDocument,
              content: {
                indicators: indicatorSystemDocument.content.indicators.map(({ name, ...item }) =>
                  scenario === "historical" ? item : { ...item, name },
                ),
              },
            });
          },
        });
        const body = await reader.read(
          queryFor(`q-rule-name-${scenario}`, {
            operation: "read-definition-release",
            knowledgeReleaseRef: {
              kind: "knowledge-release",
              reference: { entityId: "rel-rules-1", versionId: "1" },
            },
          }),
        );
        if (scenario === "technical") {
          expect(body).toMatchObject({ kind: "failed", error: { code: "TRANSIENT_FAILURE" } });
        } else {
          expect(body).toMatchObject({
            kind: "succeeded",
            result: { body: { definitionType: "structured-scoring-rule" } },
          });
          if (
            body.kind !== "succeeded" ||
            body.result.kind !== "read-definition-release" ||
            body.result.body.definitionType !== "structured-scoring-rule"
          )
            throw new Error("rule body required");
          expect(body.result.body.members[0]?.indicatorName).toBe(
            scenario === "named" ? "围岩压力" : undefined,
          );
        }
      } finally {
        bodies.delete(key);
        purposes.delete(key);
      }
    },
  );

  it("manifest 缺失与读取失败同形拒绝，用途越界按内容不匹配收口", async () => {
    const matrixRelease = (queryId: string) =>
      queryFor(queryId, {
        operation: "read-definition-release",
        knowledgeReleaseRef: {
          kind: "knowledge-release",
          reference: { entityId: "rel-matrix-1", versionId: "1" },
        },
      });
    const adapterWithManifest = (manifest: typeof readManifest) =>
      createPostgresKnowledgeGovernanceReadAdapter({
        db: fixture.runtime.db,
        access: fixture.access,
        artifactStore: stubArtifactStore,
        readManifest: manifest,
      });
    const withoutManifest = adapterWithManifest(async () => undefined);
    const denied = await withoutManifest.read(matrixRelease("q-no-manifest"));
    expect(denied.kind).toBe("failed");
    if (denied.kind === "failed") {
      expect(denied.error.code).toBe("AUTHORIZATION_DENIED");
    }

    // manifest 读取抛出的越权/缺失与登记缺失同形：不泄露「没有登记」与「无权读取」的差异。
    for (const code of ["ARTIFACT_ACCESS_DENIED", "ARTIFACT_REFERENCE_NOT_FOUND"] as const) {
      const manifestDenied = await adapterWithManifest(async () => {
        throw makeArtifactError(code, "read.manifest");
      }).read(matrixRelease(`q-manifest-${code}`));
      expect(manifestDenied.kind).toBe("failed");
      if (manifestDenied.kind !== "failed" || denied.kind !== "failed") continue;
      expect(manifestDenied.error).toMatchObject({
        code: "AUTHORIZATION_DENIED",
        retryable: false,
      });
      expect(Object.keys(manifestDenied.error).sort()).toEqual(Object.keys(denied.error).sort());
    }

    const wrongPurpose = adapterWithManifest(async (projectIdValue, artifactRefValue) => {
      const manifest = await readManifest(projectIdValue, artifactRefValue);
      if (manifest === undefined) return undefined;
      return { ...manifest, purposeCode: "unregistered-purpose" };
    });
    const unsupported = await wrongPurpose.read(matrixRelease("q-wrong-purpose"));
    expect(unsupported.kind).toBe("failed");
    if (unsupported.kind === "failed") {
      expect(unsupported.error.code).toBe("UNSUPPORTED_CONTRACT");
    }
  });

  it("C17 正式候选用途与旧已登记用途都按精确登记读取", async () => {
    // 同一条用途常量由 C17 正式写入与发布登记，不是读面自造的字符串。
    expect(purposes.get(`art-case@${artifactVersion}`)).toBe(
      IDENTIFICATION_KNOWLEDGE_CANDIDATE_PURPOSE_V1,
    );
    const candidate = await adapter.read(
      queryFor("q-c17-candidate-purpose", {
        operation: "read-definition-revision",
        knowledgeRevisionRef: {
          kind: "knowledge-revision",
          reference: { entityId: "rev-case-1", versionId: "1" },
        },
      }),
    );
    expect(candidate.kind).toBe("succeeded");
    if (candidate.kind !== "succeeded" || candidate.result.kind !== "read-definition-revision")
      return;
    expect(candidate.result.definitionType).toBe("case-library");
    expect(candidate.result.body).toMatchObject({
      definitionType: "case-library",
      entries: [{ entryId: "CASE-001" }],
    });

    // 旧已登记包用途仍精确只读：新增正式用途不让历史正文失效。
    const legacy = await adapter.read(
      queryFor("q-c17-legacy-purpose", {
        operation: "read-definition-release",
        knowledgeReleaseRef: {
          kind: "knowledge-release",
          reference: { entityId: "rel-standard-library-1", versionId: "1" },
        },
      }),
    );
    expect(legacy.kind).toBe("succeeded");
    if (legacy.kind !== "succeeded" || legacy.result.kind !== "read-definition-release") return;
    expect(legacy.result.body).toMatchObject({ definitionType: "standard-library" });
  });

  it("来源当前授权交集：无关新增来源不失效，撤一必需来源同形拒绝", async () => {
    const required = [
      { kind: "source-access-grant", reference: { entityId: "src-a", versionId: "1" } },
      { kind: "source-access-grant", reference: { entityId: "src-b", versionId: "1" } },
    ];
    sourceGrants.set(`art-std@${artifactVersion}`, required);
    const standardRelease = {
      operation: "read-definition-release" as const,
      knowledgeReleaseRef: {
        kind: "knowledge-release" as const,
        reference: { entityId: "rel-standard-library-1", versionId: "1" },
      },
    };
    try {
      // 额外获得一个无关来源，不使这条历史正文失效。
      const permitted = await adapter.read(
        queryFor(
          "q-source-superset",
          standardRelease,
          authorization({
            sourceAccessGrantRefs: [
              ...required,
              {
                kind: "source-access-grant",
                reference: { entityId: "src-unrelated", versionId: "1" },
              },
            ],
          }),
        ),
      );
      expect(permitted.kind).toBe("succeeded");
      if (permitted.kind !== "succeeded" || permitted.result.kind !== "read-definition-release")
        return;
      expect(permitted.result.body).toMatchObject({ definitionType: "standard-library" });

      // 撤掉一个必需来源：整份正文关闭，不返回部分条目。
      const refused = await adapter.read(
        queryFor(
          "q-source-revoked",
          standardRelease,
          authorization({ sourceAccessGrantRefs: [required[0]!] }),
        ),
      );
      const missing = await adapter.read(
        queryFor("q-source-missing-shape", {
          operation: "read-definition-release",
          knowledgeReleaseRef: {
            kind: "knowledge-release",
            reference: { entityId: "rel-standard-library-missing", versionId: "1" },
          },
        }),
      );
      expect(refused.kind).toBe("failed");
      expect(missing.kind).toBe("failed");
      if (refused.kind !== "failed" || missing.kind !== "failed") return;
      // 撤权与目标缺失同形：同一错误码与同一错误形状，且没有任何正文。
      expect(refused.error.code).toBe(missing.error.code);
      expect(Object.keys(refused.error).sort()).toEqual(Object.keys(missing.error).sort());
      expect(refused).not.toHaveProperty("result");
    } finally {
      sourceGrants.delete(`art-std@${artifactVersion}`);
    }
  });

  it("manifest 必须同工程同精确工件，否则同形拒绝", async () => {
    const foreignProject = createPostgresKnowledgeGovernanceReadAdapter({
      db: fixture.runtime.db,
      access: fixture.access,
      artifactStore: stubArtifactStore,
      readManifest: async (projectIdValue, artifactRefValue) => {
        const manifest = await readManifest(projectIdValue, artifactRefValue);
        return manifest === undefined
          ? undefined
          : { ...manifest, access: { ...manifest.access, projectId: "project-other" } };
      },
    });
    const otherArtifact = createPostgresKnowledgeGovernanceReadAdapter({
      db: fixture.runtime.db,
      access: fixture.access,
      artifactStore: stubArtifactStore,
      readManifest: async (projectIdValue, artifactRefValue) => {
        const manifest = await readManifest(projectIdValue, artifactRefValue);
        return manifest === undefined
          ? undefined
          : {
              ...manifest,
              artifactRef: {
                ...manifest.artifactRef,
                reference: { entityId: "art-another", versionId: artifactVersion },
              },
            };
      },
    });
    const matrixQuery = (queryId: string) =>
      queryFor(queryId, {
        operation: "read-definition-release",
        knowledgeReleaseRef: {
          kind: "knowledge-release",
          reference: { entityId: "rel-matrix-1", versionId: "1" },
        },
      });
    for (const result of [
      await foreignProject.read(matrixQuery("q-manifest-foreign-project")),
      await otherArtifact.read(matrixQuery("q-manifest-other-artifact")),
    ]) {
      expect(result.kind).toBe("failed");
      if (result.kind === "failed") {
        expect(result.error.code).toBe("AUTHORIZATION_DENIED");
      }
    }
  });

  it("正文授权拒绝与技术故障不回退历史授权快照", async () => {
    const accessDenied = new AccessServiceError({
      code: "AUTHORIZATION_DENIED",
      retryable: false,
      stage: "governance-body-access",
      occurredAt: now,
      diagnosticRef: {
        kind: "diagnostic-artifact",
        reference: { entityId: "access-denied", versionId: "1" },
      },
      contextRefs: [],
      requiredActions: ["read-project-business-facts"],
      authorizationPolicyRef: authorization().authorizationPolicyRef,
    });
    for (const [error, code, retryable] of [
      [accessDenied, "AUTHORIZATION_DENIED", false],
      [new Error("authorization database unavailable"), "TRANSIENT_FAILURE", true],
    ] as const) {
      const reader = createPostgresKnowledgeGovernanceReadAdapter({
        db: fixture.runtime.db,
        access: fixture.access,
        artifactStore: bodyStore(JSON.stringify(matrixDocument)),
        readManifest,
        authorizeDownstream: async () => {
          throw error;
        },
      });
      const result = await reader.read(
        queryFor(`q-body-authorization-${code}`, {
          operation: "read-definition-release",
          knowledgeReleaseRef: {
            kind: "knowledge-release",
            reference: { entityId: "rel-matrix-1", versionId: "1" },
          },
        }),
      );
      expect(result).toMatchObject({ kind: "failed", error: { code, retryable } });
      const verificationReader = createPostgresKnowledgeGovernanceReadAdapter({
        db: fixture.runtime.db,
        access: {
          ...fixture.access,
          verify: async () => {
            throw error;
          },
        },
        artifactStore: bodyStore(JSON.stringify(matrixDocument)),
        readManifest,
      });
      expect(
        await verificationReader.read(
          queryFor(`q-verification-${code}`, {
            operation: "list-definitions",
            definitionType: "risk-matrix",
          }),
        ),
      ).toMatchObject({ kind: "failed", error: { code, retryable } });
    }
  });

  it("正文内容问题不可重试收口，已知基础设施错误按自身可重试性分类", async () => {
    const adapterWith = (store: ArtifactStoreV1, manifest?: typeof readManifest) =>
      createPostgresKnowledgeGovernanceReadAdapter({
        db: fixture.runtime.db,
        access: fixture.access,
        artifactStore: store,
        readManifest: manifest ?? readManifest,
      });
    const matrixQuery = (queryId: string) =>
      queryFor(queryId, {
        operation: "read-definition-release",
        knowledgeReleaseRef: {
          kind: "knowledge-release",
          reference: { entityId: "rel-matrix-1", versionId: "1" },
        },
      });
    // JSON 解析失败与 Schema 不符都是内容问题：不可重试、不冒充成功。
    for (const [queryId, store] of [
      ["q-body-not-json", bodyStore("not-json")],
      [
        "q-body-wrong-shape",
        bodyStore(JSON.stringify({ schemaVersion: "1", definitionType: "risk-matrix" })),
      ],
      [
        // 超过 4 MiB 读取上界：明确失败，不截断成半份正文。
        "q-body-oversized",
        readStore(async () => ({
          content: (async function* () {
            const chunk = new Uint8Array(1024 * 1024);
            for (let index = 0; index < 5; index += 1) yield chunk;
          })(),
          completed: Promise.resolve(),
        })),
      ],
    ] as const) {
      const failedRead = await adapterWith(store).read(matrixQuery(queryId));
      expect(failedRead.kind).toBe("failed");
      if (failedRead.kind === "failed") {
        expect(failedRead.error).toMatchObject({
          code: "UNSUPPORTED_CONTRACT",
          retryable: false,
        });
      }
    }

    // 已知错误严格按自身 retryable 保留分类：可重试仍是可重试技术故障，不可重试的是
    // 终止失败，不再提示重试。诊断引用沿用 C04 错误自身，不另造诊断工件。
    const openRetryable = makeArtifactError("ARTIFACT_IO_FAILURE", "read.open", [], true);
    const openTerminal = makeArtifactError("ARTIFACT_IO_FAILURE", "read.open");
    const completionRetryable = makeArtifactError(
      "ARTIFACT_MAINTENANCE_BUSY",
      "read.complete",
      [],
      true,
    );
    const completionTerminal = makeArtifactError("ARTIFACT_IO_FAILURE", "read.complete");
    const manifestRetryable = makeArtifactError("ARTIFACT_IO_FAILURE", "read.manifest", [], true);
    const manifestTerminal = makeArtifactError("ARTIFACT_REGISTRY_FAILURE", "read.manifest");
    // 完成回执由读面 await 收口；先标记已观察，避免运行器把它另报成未处理拒绝。
    const rejecting = (error: Error): Promise<void> => {
      const completion = Promise.reject(error);
      void completion.catch(() => undefined);
      return completion;
    };
    const matrixBody = JSON.stringify(matrixDocument);
    const infrastructureCases: readonly {
      readonly queryId: string;
      readonly store: ArtifactStoreV1;
      readonly manifest?: typeof readManifest;
      readonly expected: {
        readonly code: "TRANSIENT_FAILURE" | "TERMINAL_FAILURE";
        readonly retryable: boolean;
        readonly error?: ArtifactStoreError;
      };
    }[] = [
      // open：读取没有建立。
      {
        queryId: "q-open-retryable",
        store: readStore(async () => {
          throw openRetryable;
        }),
        expected: { code: "TRANSIENT_FAILURE", retryable: true, error: openRetryable },
      },
      {
        queryId: "q-open-terminal",
        store: readStore(async () => {
          throw openTerminal;
        }),
        expected: { code: "TERMINAL_FAILURE", retryable: false, error: openTerminal },
      },
      // 未知异常没有可判定的可重试性：沿用既有可重试语义。
      {
        queryId: "q-open-unknown",
        store: readStore(async () => {
          throw new Error("unexpected store failure");
        }),
        expected: { code: "TRANSIENT_FAILURE", retryable: true },
      },
      // manifest：精确登记解析失败，未进入正文读取。
      {
        queryId: "q-manifest-retryable",
        store: bodyStore(matrixBody),
        manifest: async () => {
          throw manifestRetryable;
        },
        expected: { code: "TRANSIENT_FAILURE", retryable: true, error: manifestRetryable },
      },
      {
        queryId: "q-manifest-terminal",
        store: bodyStore(matrixBody),
        manifest: async () => {
          throw manifestTerminal;
        },
        expected: { code: "TERMINAL_FAILURE", retryable: false, error: manifestTerminal },
      },
      {
        queryId: "q-manifest-unknown",
        store: bodyStore(matrixBody),
        manifest: async () => {
          throw new Error("manifest io failure");
        },
        expected: { code: "TRANSIENT_FAILURE", retryable: true },
      },
      // 完成回执：正文读到了，但这次读取没有完成，不能当作成功。
      {
        queryId: "q-completion-retryable",
        store: bodyStore(matrixBody, rejecting(completionRetryable)),
        expected: { code: "TRANSIENT_FAILURE", retryable: true, error: completionRetryable },
      },
      {
        queryId: "q-completion-terminal",
        store: bodyStore(matrixBody, rejecting(completionTerminal)),
        expected: { code: "TERMINAL_FAILURE", retryable: false, error: completionTerminal },
      },
    ];
    for (const testCase of infrastructureCases) {
      const result = await adapterWith(testCase.store, testCase.manifest).read(
        matrixQuery(testCase.queryId),
      );
      expect(result.kind).toBe("failed");
      if (result.kind !== "failed") continue;
      expect(result.error).toMatchObject({
        code: testCase.expected.code,
        retryable: testCase.expected.retryable,
        ...(testCase.expected.error === undefined
          ? {}
          : { diagnosticRef: testCase.expected.error.diagnosticRef }),
      });
    }

    // 数据库不可用时技术故障仍是可重试失败，不是权限拒绝。
    const databaseFailure = await createPostgresKnowledgeGovernanceReadAdapter({
      db: {} as never,
      access: fixture.access,
      artifactStore: bodyStore(matrixBody),
      readManifest,
    }).read(
      queryFor("q-database-failure", {
        operation: "list-definitions",
        definitionType: "risk-matrix",
      }),
    );
    expect(databaseFailure.kind).toBe("failed");
    if (databaseFailure.kind === "failed") {
      expect(databaseFailure.error).toMatchObject({ code: "TRANSIENT_FAILURE", retryable: true });
    }
  });
});

// ── C16 资料发布读模型 ────────────────────────────────────────────────────────
// 下列种子只登记"已登记的发布事实"，用于验证读模型如何解释这些事实；它们不代表
// 正式发布流程、人工复核或甲方审批已真实执行。
const materialPublicationProject = "riskflow-system";
const materialPublicationActor = "system-registrar";
const materialPublicationRecordedAt = "2030-01-01T00:00:00.000Z";
const materialPublicationAuthorizationRef = JSON.stringify({
  kind: "authorization-context",
  reference: { entityId: "authorization-material-publication", versionId: "1" },
});
const materialPublicationDigest = "d".repeat(64);
const materialPublicationEvidence = JSON.stringify([
  {
    locator: { sourceSegmentId: "MP-S1-SEG1" },
    sourceVersion: { entityId: "mp-s1", versionId: "1" },
  },
]);

/** 一次登记发布的来源：普通人工复核与甲方预置包审批互斥，且都由发布行自身登记。 */
type MaterialPublicationSeed = {
  readonly materialId: string;
  readonly releaseId: string;
  readonly originalId: string;
  readonly originalVersionId: string;
  readonly effectiveFrom: string;
  /** 是否登记明确的停用决定。 */
  readonly deactivated?: boolean;
} & (
  | { readonly approval: { readonly kind: "human-review"; readonly decisionId: string } }
  | {
      readonly approval: {
        readonly kind: "preapproved-package";
        readonly packageId: string;
        readonly approvalRecord: string;
        readonly approvedBy: string;
        readonly approvedAt: string;
      };
    }
);

const seedMaterialDefinition = async (
  db: Kysely<PostgresDatabase>,
  materialId: string,
): Promise<void> => {
  const definitionId = `def-${materialId}`;
  const auditEntryId = `audit-${definitionId}`;
  const commandId = `cmd-${definitionId}`;
  const definitionRef = JSON.stringify({ entityId: definitionId, versionId: "1" });
  await db
    .insertInto("audit.entries")
    .values({
      audit_entry_id: auditEntryId,
      project_id: materialPublicationProject,
      action: "knowledge-modeling.material-publication.register",
      target_ref: definitionRef,
      actor_ref: materialPublicationActor,
      authorization_context_ref: materialPublicationAuthorizationRef,
      version_ref: definitionRef,
      occurred_at: materialPublicationRecordedAt,
      recorded_at: materialPublicationRecordedAt,
      persisted_at: materialPublicationRecordedAt,
      command_id: commandId,
      idempotency_key: commandId,
      run_id: null,
      thread_id: null,
      reason_ref: null,
    })
    .execute();
  await db
    .insertInto("business.command_receipts")
    .values({
      project_id: materialPublicationProject,
      command_kind: "knowledge-modeling.definition.register",
      idempotency_key: commandId,
      command_id: commandId,
      payload_sha256: materialPublicationDigest,
      result_ref: JSON.stringify({
        kind: "knowledge-definition",
        reference: { entityId: definitionId, versionId: "1" },
      }),
      audit_entry_id: auditEntryId,
      event_ids: [],
      actor_ref: materialPublicationActor,
      authorization_context_ref: materialPublicationAuthorizationRef,
      run_id: null,
      thread_id: null,
      completed_at: materialPublicationRecordedAt,
      created_at: materialPublicationRecordedAt,
    })
    .execute();
  await db
    .insertInto("business.knowledge_definitions" as never)
    .values({
      definition_id: definitionId,
      version_id: "1",
      project_id: materialPublicationProject,
      definition_type: "material-publication",
      owner_kind: "system",
      subject_key: materialId,
      created_by: materialPublicationActor,
      authorization_context_ref: materialPublicationAuthorizationRef,
      command_id: commandId,
      audit_entry_id: auditEntryId,
      created_at: materialPublicationRecordedAt,
      occurred_at: materialPublicationRecordedAt,
      recorded_at: materialPublicationRecordedAt,
      persisted_at: materialPublicationRecordedAt,
    } as never)
    .execute();
};

const seedMaterialPublication = async (
  db: Kysely<PostgresDatabase>,
  seed: MaterialPublicationSeed,
): Promise<void> => {
  const definitionId = `def-${seed.materialId}`;
  // 定义与它的全部发布行共享同一次登记命令，避免为每条发布重复整套命令事实。
  const auditEntryId = `audit-${definitionId}`;
  const commandId = `cmd-${definitionId}`;
  const revisionId = `rev-${seed.releaseId}`;
  const publicationOrigin =
    seed.approval.kind === "preapproved-package"
      ? {
          kind: "preapproved-package",
          packageRef: {
            kind: "content-artifact",
            reference: { entityId: seed.approval.packageId, versionId: "1" },
          },
          approvalRecord: seed.approval.approvalRecord,
          approvedBy: seed.approval.approvedBy,
          approvedAt: seed.approval.approvedAt,
          registeredBy: materialPublicationActor,
        }
      : null;
  await db
    .insertInto("business.knowledge_revisions" as never)
    .values({
      revision_id: revisionId,
      version_id: "1",
      definition_id: definitionId,
      definition_version_id: "1",
      project_id: materialPublicationProject,
      definition_type: "material-publication",
      candidate_artifact_entity_id: `art-${seed.releaseId}`,
      candidate_artifact_version_id: "1",
      candidate_artifact_ref: JSON.stringify({
        kind: "content-artifact",
        reference: { entityId: `art-${seed.releaseId}`, versionId: "1" },
      }),
      evidence_references: materialPublicationEvidence,
      base_release_ref: null,
      base_revision_ref: null,
      artifact_identity_digest: materialPublicationDigest,
      command_id: commandId,
      actor_ref: materialPublicationActor,
      authorization_context_ref: materialPublicationAuthorizationRef,
      audit_entry_id: auditEntryId,
      occurred_at: materialPublicationRecordedAt,
      recorded_at: materialPublicationRecordedAt,
      persisted_at: materialPublicationRecordedAt,
    } as never)
    .execute();
  await db
    .insertInto("business.knowledge_releases" as never)
    .values({
      release_id: seed.releaseId,
      version_id: "1",
      definition_id: definitionId,
      definition_version_id: "1",
      project_id: materialPublicationProject,
      definition_type: "material-publication",
      revision_id: revisionId,
      revision_version_id: "1",
      revision_ref: JSON.stringify({
        kind: "knowledge-revision",
        reference: { entityId: revisionId, versionId: "1" },
      }),
      review_task_ref:
        seed.approval.kind === "preapproved-package"
          ? null
          : JSON.stringify({
              kind: "review-task",
              reference: { entityId: `rt-${seed.releaseId}`, versionId: "1" },
            }),
      review_decision_ref:
        seed.approval.kind === "preapproved-package"
          ? null
          : JSON.stringify({
              kind: "review-decision",
              reference: { entityId: seed.approval.decisionId, versionId: "1" },
            }),
      material_publication_source: JSON.stringify({
        materialId: seed.materialId,
        originalRef: {
          kind: "material-original",
          reference: { entityId: seed.originalId, versionId: seed.originalVersionId },
        },
        parseResultRef: {
          kind: "material-parse-result",
          reference: { entityId: `pr-${seed.releaseId}`, versionId: "1" },
        },
        visibility: { kind: "library-shared" },
      }),
      publication_origin: publicationOrigin === null ? null : JSON.stringify(publicationOrigin),
      effective_from: seed.effectiveFrom,
      restored_from_release_ref: null,
      reason_code: null,
      command_id: commandId,
      actor_ref: materialPublicationActor,
      authorization_context_ref: materialPublicationAuthorizationRef,
      audit_entry_id: auditEntryId,
      occurred_at: materialPublicationRecordedAt,
      recorded_at: materialPublicationRecordedAt,
      persisted_at: materialPublicationRecordedAt,
    } as never)
    .execute();
  if (seed.deactivated !== true) return;
  await db
    .insertInto("business.knowledge_release_decisions" as never)
    .values({
      decision_id: `dec-${seed.releaseId}`,
      version_id: "1",
      release_id: seed.releaseId,
      release_version_id: "1",
      project_id: materialPublicationProject,
      definition_id: definitionId,
      release_ref: JSON.stringify({
        kind: "knowledge-release",
        reference: { entityId: seed.releaseId, versionId: "1" },
      }),
      decision: "deactivated",
      reason_code: "superseded",
      command_id: commandId,
      actor_ref: materialPublicationActor,
      authorization_context_ref: materialPublicationAuthorizationRef,
      audit_entry_id: auditEntryId,
      occurred_at: materialPublicationRecordedAt,
      recorded_at: materialPublicationRecordedAt,
      persisted_at: materialPublicationRecordedAt,
    } as never)
    .execute();
};

const materialPublicationSeeds: readonly MaterialPublicationSeed[] = [
  // mat-alpha：同一资料两代原件，v2 上架后按精确原件仍读到 v1 原记录。
  {
    materialId: "mat-alpha",
    releaseId: "rel-alpha-1",
    originalId: "orig-alpha",
    originalVersionId: "1",
    effectiveFrom: "2030-01-02T00:00:00.000Z",
    approval: { kind: "human-review", decisionId: "rd-alpha-1" },
  },
  {
    materialId: "mat-alpha",
    releaseId: "rel-alpha-2",
    originalId: "orig-alpha",
    originalVersionId: "2",
    effectiveFrom: "2030-01-05T00:00:00.000Z",
    approval: { kind: "human-review", decisionId: "rd-alpha-2" },
  },
  // mat-beta：最新一次发布被明确停用，旧版不得回退顶上；它同时是最新可见发布，
  // 用来验证读取 mat-alpha 时不会串到另一个 material subject。
  {
    materialId: "mat-beta",
    releaseId: "rel-beta-1",
    originalId: "orig-beta",
    originalVersionId: "1",
    effectiveFrom: "2030-01-02T00:00:00.000Z",
    approval: { kind: "human-review", decisionId: "rd-beta-1" },
  },
  {
    materialId: "mat-beta",
    releaseId: "rel-beta-2",
    originalId: "orig-beta",
    originalVersionId: "2",
    effectiveFrom: "2030-01-06T00:00:00.000Z",
    approval: { kind: "human-review", decisionId: "rd-beta-2" },
    deactivated: true,
  },
  // mat-gamma：已登记但尚未到生效时间。
  {
    materialId: "mat-gamma",
    releaseId: "rel-gamma-1",
    originalId: "orig-gamma",
    originalVersionId: "1",
    effectiveFrom: "2030-01-20T00:00:00.000Z",
    approval: { kind: "human-review", decisionId: "rd-gamma-1" },
  },
  // mat-epsilon：甲方预置包审批来源。
  {
    materialId: "mat-epsilon",
    releaseId: "rel-epsilon-1",
    originalId: "orig-epsilon",
    originalVersionId: "1",
    effectiveFrom: "2030-01-03T00:00:00.000Z",
    approval: {
      kind: "preapproved-package",
      packageId: "pkg-epsilon",
      approvalRecord: "甲方预置资料包审批单 MP-001",
      approvedBy: "party-a-approver",
      approvedAt: "2029-12-01T00:00:00.000Z",
    },
  },
];

describe("C16 资料发布读模型（合成登记事实）", () => {
  let fixture: KnowledgeGovernancePostgresFixture;
  let db: Kysely<PostgresDatabase>;
  let reader: PostgresMaterialPublicationReaderV1;

  beforeAll(async () => {
    fixture = await startKnowledgeGovernanceFixture();
    db = fixture.runtime.db;
    for (const materialId of new Set(materialPublicationSeeds.map((seed) => seed.materialId))) {
      await seedMaterialDefinition(db, materialId);
    }
    for (const seed of materialPublicationSeeds) {
      await seedMaterialPublication(db, seed);
    }
    reader = new PostgresMaterialPublicationReaderV1(
      db,
      () => new Date("2030-01-10T00:00:00.000Z"),
    );
  }, 240_000);

  afterAll(async () => {
    await fixture?.close();
  }, 60_000);

  it("同类型不同 material subject 各读各的发布，不串读", async () => {
    const alpha = await reader.readCurrentPublication("mat-alpha");
    expect(alpha?.publicationRef.reference.entityId).toBe("rel-alpha-2");
    const beta = await reader.readCurrentPublication("mat-beta");
    expect(beta?.publicationRef.reference.entityId).toBe("rel-beta-2");
    expect(await reader.readCurrentPublication("mat-unknown")).toBeUndefined();
  });

  it("v2 上架后按精确原件仍读到 v1 原记录", async () => {
    const current = await reader.readCurrentPublication("mat-alpha");
    expect(current?.publicationRef.reference.entityId).toBe("rel-alpha-2");
    const first = await reader.readPublicationForOriginal("mat-alpha", {
      kind: "material-original",
      reference: { entityId: "orig-alpha", versionId: "1" },
    });
    expect(first?.publicationRef.reference.entityId).toBe("rel-alpha-1");
    expect(first?.originalRef.reference.versionId).toBe("1");
    expect(
      (
        await reader.readPublication({
          kind: "knowledge-release",
          reference: { entityId: "rel-alpha-1", versionId: "1" },
        })
      )?.publicationRef,
    ).toEqual(first?.publicationRef);
  });

  it("明确停用的发布返回 withdrawn，且不回退旧版", async () => {
    const current = await reader.readCurrentPublication("mat-beta");
    expect(current?.status).toBe("withdrawn");
    expect(current?.publicationRef.reference.entityId).toBe("rel-beta-2");
    expect((await reader.readPublication(current!.publicationRef))?.status).toBe("withdrawn");
  });

  it("未到生效时间的发布不暴露", async () => {
    expect(await reader.readCurrentPublication("mat-gamma")).toBeUndefined();
    const afterEffective = new PostgresMaterialPublicationReaderV1(
      db,
      () => new Date("2030-01-25T00:00:00.000Z"),
    );
    const published = await afterEffective.readCurrentPublication("mat-gamma");
    expect(published?.publicationRef.reference.entityId).toBe("rel-gamma-1");
  });

  it("普通人工复核返回真实复核决定引用", async () => {
    const alpha = await reader.readCurrentPublication("mat-alpha");
    expect(alpha?.approval).toEqual({
      kind: "user-confirmed",
      decisionRef: { entityId: "rd-alpha-2", versionId: "1" },
    });
  });

  it("预置包审批返回真实包审批，且不伪造复核决定", async () => {
    const epsilon = await reader.readCurrentPublication("mat-epsilon");
    expect(epsilon?.approval).toEqual({
      kind: "preapproved-package",
      packageRef: {
        kind: "content-artifact",
        reference: { entityId: "pkg-epsilon", versionId: "1" },
      },
      approvalRecord: "甲方预置资料包审批单 MP-001",
      approvedBy: "party-a-approver",
      approvedAt: "2029-12-01T00:00:00.000Z",
      registeredBy: "system-registrar",
    });
    expect(epsilon?.approval).not.toHaveProperty("decisionRef");
  });
});
