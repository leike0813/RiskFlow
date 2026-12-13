import { createHash } from "node:crypto";
import { z } from "zod";
import { isDeepStrictEqual } from "node:util";

import {
  AuthorizationContextSchema,
  KnowledgeRetrievalQueryV1Schema,
  requiredActionsForBranchV1,
  type AuthorizationContext,
  type ContractReferenceV1,
  type DiagnosticArtifactRefV1,
  type KnowledgeQueryResultRefV1,
  type KnowledgeReleaseRefV1,
  type KnowledgeRetrievalQueryV1,
  type KnowledgeRetrievalResultV1,
  type ModuleErrorV1,
  type RetrievalPriorityPoolV1,
  RetrievalPriorityPoolV1Schema,
  RetrievalPoolSummaryV1Schema,
} from "@riskflow/contracts/ports";
import type { VersionReference } from "@riskflow/contracts/common";

import { ArtifactPutCommandV1Schema, type ArtifactStoreV1 } from "../artifacts/index.js";
import type {
  IdentificationKnowledgeReleaseReaderV1,
  IdentificationKnowledgeVisibleEntryV1,
} from "../identification-knowledge/index.js";
import { EmbeddingRequestV1Schema, type ModelGatewayPortV1 } from "../model/index.js";
import { canonicalJson, sha256CanonicalJson } from "../persistence/index.js";
import type {
  HybridRetrievalInputReaderV1,
  RetrievalGenerationStoreV1,
  RetrievalProjectionPortV1,
  RetrievalSharedGenerationStoreV2,
  RetrievalSharedProjectionPortV2,
  SharedRetrievalFactReaderV2,
} from "./ports.js";
import {
  HybridRetrievalAcceptanceMeasurementsV1Schema,
  HybridRetrievalAcceptancePolicyV1Schema,
  HybridRetrievalAcceptanceReportV1Schema,
  HybridRetrievalFailureV1Schema,
  HybridRetrievalPolicyV1Schema,
  HybridRetrievalResultPayloadV1Schema,
  HYBRID_RETRIEVAL_SCHEMA_VERSION_V1,
  HYBRID_RETRIEVAL_SCORE_SEMANTICS_V1,
  RetrievalGenerationRefV1Schema,
  RetrievalHybridQueryResultV1Schema,
  RetrievalHybridQueryV1Schema,
  RetrievalIndexManifestV1Schema,
  RetrievalGenerationIdentityInputsV2Schema,
  RetrievalIndexManifestV2Schema,
  RetrievalMemberSourceV2Schema,
  RetrievalMemberRefV1Schema,
  RetrievalProjectionObservationV1Schema,
  RetrievalProjectionObservationV2Schema,
  RetrievalReconciliationV1Schema,
  RETRIEVAL_SOURCE_KINDS_V1,
  type HybridRetrievalAcceptancePolicyV1,
  type HybridRetrievalAcceptanceReportV1,
  type HybridRetrievalFailureCodeV1,
  type HybridRetrievalFailureStageV1,
  type HybridRetrievalFailureV1,
  type HybridRetrievalHitV1,
  type HybridRetrievalPolicyV1,
  type HybridRetrievalQueryInputV1,
  type RetrievalGenerationRefV1,
  type RetrievalGenerationStatusV1,
  type RetrievalGenerationV1,
  type RetrievalHybridQueryResultV1,
  type RetrievalIndexManifestV1,
  type RetrievalManifestDifferenceV1,
  type RetrievalMemberManifestEntryV1,
  type RetrievalProjectionObservationV1,
  type RetrievalReconciliationV1,
  type RetrievalSourceKindV1,
  type RetrievalGenerationIdentityInputsV2,
  type RetrievalMemberSourceV2,
  type RetrievalIndexManifestV2,
  type RetrievalMemberRefV1,
  HybridRetrievalQueryInputV2Schema,
  HybridRetrievalResultPayloadV2Schema,
  RetrievalHybridQueryV2Schema,
  RetrievalHybridQueryResultV2Schema,
  type HybridRetrievalQueryInputV2,
  type HybridRetrievalHitV2,
  type RetrievalGenerationV2,
  type RetrievalHybridQueryResultV2,
  type RetrievalHybridQueryV2,
  type RetrievalPriorityBasisV1,
  type RetrievalProjectionObservationV2,
} from "./schema.js";

/**
 * C20 确定性核心（design D3/D5/D7/D11）。这里只做身份、状态、对账、融合复验与门禁判定；
 * 不访问网络、数据库或文件系统，全部外部事实经端口注入。
 */

/**
 * 授权范围摘要：只取资源范围，不取调用者身份，也不取策略版本，
 * 保证投影与查询可用同一摘要对账（change 02 design D-11）。
 * 入参同时接受历史 V1 与当前 V2 上下文。
 */
export const authorizationScopeDigest = (authorization: AuthorizationContext): string => {
  const parsed = AuthorizationContextSchema.parse(authorization);
  return sha256CanonicalJson({
    projectId: parsed.projectId,
    spatialScopeRefs: [...parsed.spatialScopeRefs]
      .map((scope) => `${scope.reference.entityId}/${scope.reference.versionId}`)
      .sort(),
    sourceAccessGrantRefs: [...parsed.sourceAccessGrantRefs]
      .map((grant) => `${grant.reference.entityId}/${grant.reference.versionId}`)
      .sort(),
  });
};

export const retrievalGenerationRefFor = (input: {
  readonly projectId: string;
  readonly sourceEventId: string;
  readonly evidenceBaseReleaseRef: RetrievalGenerationV1["identity"]["evidenceBaseReleaseRef"];
  readonly memberReleaseRefs: RetrievalGenerationV1["identity"]["memberReleaseRefs"];
  readonly policyRef: VersionReference;
  readonly modelDeploymentRef: VersionReference;
  readonly projectionCompatibilityRef: VersionReference;
}): RetrievalGenerationRefV1 =>
  RetrievalGenerationRefV1Schema.parse({
    kind: "retrieval-generation",
    reference: {
      entityId: `retrieval-generation:${input.projectId}:${input.evidenceBaseReleaseRef.reference.entityId}`,
      versionId: `sha256:${sha256CanonicalJson({
        projectId: input.projectId,
        sourceEventId: input.sourceEventId,
        evidenceBaseReleaseRef: input.evidenceBaseReleaseRef,
        memberReleaseRefs: input.memberReleaseRefs,
        policyRef: input.policyRef,
        modelDeploymentRef: input.modelDeploymentRef,
        projectionCompatibilityRef: input.projectionCompatibilityRef,
      })}`,
    },
  });

/** 投影兼容身份：Qdrant 服务线 + 向量名 + BM25 配置；任一变化都产生新代际。 */
export const projectionCompatibilityRefFor = (input: {
  readonly serviceVersion: string;
  readonly policy: HybridRetrievalPolicyV1;
}): VersionReference => {
  const [major, minor] = input.serviceVersion.split(".");
  const serviceLine = `${major ?? input.serviceVersion}.${minor ?? "0"}`;
  const digest = sha256CanonicalJson({
    serviceLine,
    denseVectorName: input.policy.dense.vectorName,
    denseDimensions: input.policy.dense.dimensions,
    denseDistance: input.policy.dense.distance,
    bm25VectorName: input.policy.bm25.vectorName,
    bm25Model: input.policy.bm25.model,
    bm25Tokenizer: input.policy.bm25.tokenizer,
    bm25Language: input.policy.bm25.language,
    bm25Stemmer: input.policy.bm25.stemmer,
    bm25Stopwords: [...input.policy.bm25.stopwords],
  });
  return {
    entityId: "retrieval-projection-compatibility",
    versionId: `qdrant-${serviceLine}-${digest.slice(0, 32)}`,
  };
};

/** 一代一 collection；名称由代际身份确定性派生，便于精确删除与重建对账。 */
export const retrievalCollectionNameFor = (generationRef: RetrievalGenerationRefV1): string =>
  `riskflow-retrieval-${generationRef.reference.versionId.replace(/^sha256:/u, "").slice(0, 32)}`;

export const retrievalSharedCollectionNameFor = (policy: HybridRetrievalPolicyV1): string =>
  `riskflow-retrieval-v2-${sha256CanonicalJson({
    modelDeploymentRef: policy.modelDeploymentRef,
    projectionCompatibilityRef: policy.projectionCompatibilityRef,
  }).slice(0, 32)}`;

export const retrievalGenerationRefForV2 = (
  input: RetrievalGenerationIdentityInputsV2,
): RetrievalGenerationRefV1 => {
  const identity = RetrievalGenerationIdentityInputsV2Schema.parse(input);
  return {
    kind: "retrieval-generation",
    reference: {
      entityId: `retrieval-generation:${sha256CanonicalJson(identity.source)}`,
      versionId: `sha256:${sha256CanonicalJson(identity)}`,
    },
  };
};

export const normalizeRetrievalMembersV2 = (input: {
  readonly identity: RetrievalGenerationIdentityInputsV2;
  readonly policy: HybridRetrievalPolicyV1;
  readonly authorizationScopeDigest: string;
  readonly members: readonly { readonly source: RetrievalMemberSourceV2; readonly text: string }[];
}):
  | {
      kind: "succeeded";
      manifest: RetrievalIndexManifestV2;
      points: { pointId: string; text: string }[];
    }
  | { kind: "failed"; code: HybridRetrievalFailureCodeV1; detailCode: string } => {
  const identity = RetrievalGenerationIdentityInputsV2Schema.parse(input.identity);
  const policy = HybridRetrievalPolicyV1Schema.parse(input.policy);
  for (const key of ["policyRef", "modelDeploymentRef", "projectionCompatibilityRef"] as const)
    if (canonicalJson(identity[key]) !== canonicalJson(policy[key]))
      return { kind: "failed", code: "POLICY_INCOMPATIBLE", detailCode: key };
  if (!input.members.length)
    return { kind: "failed", code: "SOURCE_FACT_DRIFT", detailCode: "empty-corpus" };
  if (input.members.length > policy.memberLimit)
    return { kind: "failed", code: "RESOURCE_LIMIT_EXCEEDED", detailCode: "member-count" };
  const root = identity.source;
  const generationRef = retrievalGenerationRefForV2(identity);
  const members: RetrievalIndexManifestV2["members"] = [];
  const points: { pointId: string; text: string }[] = [];
  const seen = new Set<string>();
  for (const entry of input.members) {
    const source = RetrievalMemberSourceV2Schema.parse(entry.source);
    const sourceKey = canonicalJson(source);
    const belongs =
      canonicalJson(source.ownerScope) === canonicalJson(root.ownerScope) &&
      (root.kind === "published-material"
        ? source.kind === "material-text" &&
          source.materialId === root.materialId &&
          canonicalJson(source.publicationRef) === canonicalJson(root.publicationRef) &&
          canonicalJson(source.evidence.originalRef) === canonicalJson(root.originalRef) &&
          canonicalJson(source.evidence.parseResultRef) === canonicalJson(root.parseResultRef) &&
          (source.contextEvidence ?? []).every(
            (evidence) =>
              canonicalJson(evidence.originalRef) === canonicalJson(root.originalRef) &&
              canonicalJson(evidence.parseResultRef) === canonicalJson(root.parseResultRef),
          )
        : source.kind === "knowledge-entry" &&
          canonicalJson(source.sourceReleaseRef) ===
            canonicalJson(
              root.memberReleaseRefs[
                source.sourceKind === "risk-mechanism"
                  ? "riskMechanismRef"
                  : source.sourceKind === "standard-library"
                    ? "standardLibraryRef"
                    : "caseLibraryRef"
              ],
            ));
    if (!belongs || seen.has(sourceKey) || !entry.text.trim())
      return {
        kind: "failed",
        code: "SOURCE_FACT_DRIFT",
        detailCode: !belongs
          ? "member-source"
          : seen.has(sourceKey)
            ? "duplicate-member"
            : "empty-member",
      };
    if (Buffer.byteLength(entry.text, "utf8") > policy.memberByteLimit)
      return { kind: "failed", code: "RESOURCE_LIMIT_EXCEEDED", detailCode: "member-bytes" };
    seen.add(sourceKey);
    const contentDigest = retrievalMemberContentDigest(entry.text);
    const memberRef = {
      kind: "retrieval-member" as const,
      reference: {
        entityId: `retrieval-member:${sha256CanonicalJson({ generationRef, source })}`,
        versionId: `sha256:${contentDigest}`,
      },
    };
    const pointId = retrievalMemberPointId(sha256CanonicalJson(memberRef));
    points.push({ pointId, text: entry.text });
    members.push({
      memberRef,
      pointId,
      source,
      contentDigest,
      authorizationScopeDigest: input.authorizationScopeDigest,
      denseDimensions: policy.dense.dimensions,
      bm25Language: policy.bm25.language,
    });
  }
  members.sort((a, b) => a.pointId.localeCompare(b.pointId));
  return {
    kind: "succeeded",
    points,
    manifest: RetrievalIndexManifestV2Schema.parse({
      schemaVersion: "2",
      source: root,
      generationRef,
      policyRef: identity.policyRef,
      modelDeploymentRef: identity.modelDeploymentRef,
      projectionCompatibilityRef: identity.projectionCompatibilityRef,
      membersSha256: sha256CanonicalJson(members),
      members,
    }),
  };
};

const MEMBER_TEXT_FIELDS: Readonly<Record<RetrievalSourceKindV1, readonly string[]>> = {
  "risk-mechanism": [
    "mechanismId",
    "mechanismType",
    "nodeIds",
    "preconditions",
    "triggeringFactors",
    "evolutionPath",
    "consequences",
  ],
  "standard-library": [
    "entryId",
    "level",
    "standardIdentity",
    "standardVersion",
    "clauseRefs",
    // C17 校验通过的规范正文（可选）参与同一投影与内容摘要。
    "retrievalText",
  ],
  "case-library": [
    "entryId",
    "constructionMethod",
    "engineeringConditions",
    "process",
    "events",
    "outcomes",
    "treatments",
  ],
};

const flattenTextValue = (value: unknown): string[] => {
  if (value === undefined || value === null) return [];
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return [String(value)];
  }
  if (Array.isArray(value)) return value.flatMap((item) => flattenTextValue(item));
  return [canonicalJson(value)];
};

/**
 * 成员文本投影：按来源类型的固定字段顺序拼接，忽略未知字段。
 * 同一投影同时用于 Qdrant document inference、清单对账与查询回查，因此必须确定。
 */
export const retrievalMemberText = (
  sourceKind: RetrievalSourceKindV1,
  entry: Readonly<Record<string, unknown>>,
): string =>
  MEMBER_TEXT_FIELDS[sourceKind].flatMap((field) => flattenTextValue(entry[field])).join("\n");

export const retrievalMemberContentDigest = (text: string): string =>
  createHash("sha256").update(text, "utf8").digest("hex");

/**
 * 查询 Embedding 文本：策略声明 queryInstruction 时按固定模板渲染，否则用原查询文本。
 * 指令只作用于查询 Embedding，规范文档正文与 BM25 查询始终使用原文本。
 */
export const retrievalQueryEmbeddingText = (
  queryText: string,
  policy: HybridRetrievalPolicyV1,
): string =>
  policy.queryInstruction === undefined
    ? queryText
    : `Instruct: ${policy.queryInstruction}\nQuery:${queryText}`;

/** 由稳定身份摘要派生 Qdrant point 身份。 */
export const retrievalMemberPointId = (identityDigest: string): string =>
  `${identityDigest.slice(0, 8)}-${identityDigest.slice(8, 12)}-5${identityDigest.slice(13, 16)}-${(
    (Number.parseInt(identityDigest[16] ?? "0", 16) & 0x3) |
    0x8
  ).toString(16)}${identityDigest.slice(17, 20)}-${identityDigest.slice(20, 32)}`;

export const retrievalMemberRefFor = (input: {
  readonly generationRef: RetrievalGenerationRefV1;
  readonly sourceKind: RetrievalSourceKindV1;
  readonly sourceReleaseRef: KnowledgeReleaseRefV1;
  readonly sourceEntryId: string;
  readonly contentDigest: string;
}): RetrievalMemberManifestEntryV1["memberRef"] =>
  RetrievalMemberRefV1Schema.parse({
    kind: "retrieval-member",
    reference: {
      entityId: `retrieval-member:${input.generationRef.reference.versionId
        .replace(/^sha256:/u, "")
        .slice(0, 16)}:${input.sourceKind}:${input.sourceEntryId}`,
      versionId: `sha256:${input.contentDigest}`,
    },
  });

export type RetrievalMemberSourceV1 = {
  readonly sourceKind: RetrievalSourceKindV1;
  readonly sourceReleaseRef: KnowledgeReleaseRefV1;
  readonly entries: readonly {
    readonly entryId: string;
    readonly entry: Readonly<Record<string, unknown>>;
  }[];
};

export const normalizeRetrievalMembers = (input: {
  readonly projectId: string;
  readonly generationRef: RetrievalGenerationRefV1;
  readonly policy: HybridRetrievalPolicyV1;
  readonly authorizationScopeDigest: string;
  readonly sources: readonly RetrievalMemberSourceV1[];
}):
  | {
      readonly kind: "succeeded";
      readonly manifest: RetrievalIndexManifestV1;
      readonly points: readonly {
        readonly pointId: string;
        readonly text: string;
      }[];
    }
  | {
      readonly kind: "failed";
      readonly code: HybridRetrievalFailureCodeV1;
      readonly detailCode: string;
    } => {
  const seenKinds = new Set<string>();
  for (const source of input.sources) {
    if (seenKinds.has(source.sourceKind)) {
      return { kind: "failed", code: "SOURCE_FACT_DRIFT", detailCode: "duplicate-source-kind" };
    }
    seenKinds.add(source.sourceKind);
  }
  for (const required of RETRIEVAL_SOURCE_KINDS_V1) {
    if (!seenKinds.has(required)) {
      return {
        kind: "failed",
        code: "SOURCE_FACT_DRIFT",
        detailCode: `missing-source-${required}`,
      };
    }
  }

  const members: RetrievalMemberManifestEntryV1[] = [];
  const points: { pointId: string; text: string }[] = [];
  const entryKeys = new Set<string>();

  for (const source of [...input.sources].sort((left, right) =>
    left.sourceKind.localeCompare(right.sourceKind),
  )) {
    if (source.entries.length === 0) {
      return {
        kind: "failed",
        code: "SOURCE_FACT_DRIFT",
        detailCode: `empty-source-${source.sourceKind}`,
      };
    }
    for (const entry of [...source.entries].sort((left, right) =>
      left.entryId.localeCompare(right.entryId),
    )) {
      const key = `${source.sourceKind}/${entry.entryId}`;
      if (entryKeys.has(key)) {
        return { kind: "failed", code: "SOURCE_FACT_DRIFT", detailCode: `duplicate-entry-${key}` };
      }
      entryKeys.add(key);
      const text = retrievalMemberText(source.sourceKind, entry.entry);
      if (text.trim().length === 0) {
        return { kind: "failed", code: "SOURCE_FACT_DRIFT", detailCode: `empty-entry-${key}` };
      }
      if (Buffer.byteLength(text, "utf8") > input.policy.memberByteLimit) {
        return {
          kind: "failed",
          code: "RESOURCE_LIMIT_EXCEEDED",
          detailCode: `member-bytes-${source.sourceKind}`,
        };
      }
      const contentDigest = retrievalMemberContentDigest(text);
      const memberRef = retrievalMemberRefFor({
        generationRef: input.generationRef,
        sourceKind: source.sourceKind,
        sourceReleaseRef: source.sourceReleaseRef,
        sourceEntryId: entry.entryId,
        contentDigest,
      });
      const pointId = retrievalMemberPointId(sha256CanonicalJson(memberRef));
      points.push({ pointId, text });
      members.push({
        memberRef,
        pointId,
        sourceKind: source.sourceKind,
        sourceReleaseRef: source.sourceReleaseRef,
        sourceEntryId: entry.entryId,
        contentDigest,
        authorizationScopeDigest: input.authorizationScopeDigest,
        denseDimensions: input.policy.dense.dimensions,
        bm25Language: input.policy.bm25.language,
      });
    }
  }

  if (members.length > input.policy.memberLimit) {
    return { kind: "failed", code: "RESOURCE_LIMIT_EXCEEDED", detailCode: "member-count" };
  }

  return {
    kind: "succeeded",
    manifest: RetrievalIndexManifestV1Schema.parse({
      schemaVersion: HYBRID_RETRIEVAL_SCHEMA_VERSION_V1,
      projectId: input.projectId,
      generationRef: input.generationRef,
      policyRef: input.policy.policyRef,
      modelDeploymentRef: input.policy.modelDeploymentRef,
      projectionCompatibilityRef: input.policy.projectionCompatibilityRef,
      membersSha256: sha256CanonicalJson(members),
      members,
    }),
    points,
  };
};

const ALLOWED_GENERATION_TRANSITIONS: Readonly<
  Record<RetrievalGenerationStatusV1, readonly RetrievalGenerationStatusV1[]>
> = {
  building: ["ready", "failed"],
  ready: ["active", "failed"],
  active: ["superseded"],
  superseded: [],
  failed: [],
};

export const assertGenerationTransition = (
  from: RetrievalGenerationStatusV1,
  to: RetrievalGenerationStatusV1,
): boolean => ALLOWED_GENERATION_TRANSITIONS[from].includes(to);

/** 双索引清单逐项对账（design D5 步骤 5）；Qdrant 载荷永远不被提升为事实源。 */
export const reconcileDualIndexManifest = (input: {
  readonly projectId: string;
  readonly expected: RetrievalIndexManifestV1 | RetrievalIndexManifestV2;
  readonly observed: RetrievalProjectionObservationV1 | RetrievalProjectionObservationV2;
}): RetrievalReconciliationV1 => {
  const expected = (
    input.expected.schemaVersion === "2"
      ? RetrievalIndexManifestV2Schema
      : RetrievalIndexManifestV1Schema
  ).parse(input.expected);
  const observed = (
    expected.schemaVersion === "2"
      ? RetrievalProjectionObservationV2Schema
      : RetrievalProjectionObservationV1Schema
  ).parse(input.observed);
  const differences: RetrievalManifestDifferenceV1[] = [];
  const memberRef = (member: { memberRef: RetrievalMemberRefV1 }) =>
    member.memberRef.reference.entityId;

  if (observed.generationRef.reference.versionId !== expected.generationRef.reference.versionId) {
    differences.push({ code: "GENERATION_MISMATCH" });
  }
  if (!observed.complete) {
    differences.push({ code: "MEMBER_MISSING", detailCode: "incomplete-scan" });
  }

  const byPoint = new Map(observed.points.map((point) => [point.pointId, point]));
  for (const member of expected.members) {
    const point = byPoint.get(member.pointId);
    if (point === undefined) {
      differences.push({ code: "MEMBER_MISSING", memberRef: memberRef(member) });
      continue;
    }
    byPoint.delete(member.pointId);
    if (!point.hasDenseVector)
      differences.push({ code: "DENSE_VECTOR_MISSING", memberRef: memberRef(member) });
    if (!point.hasSparseVector)
      differences.push({ code: "SPARSE_VECTOR_MISSING", memberRef: memberRef(member) });
    if (point.denseDimensions !== member.denseDimensions) {
      differences.push({ code: "DIMENSION_MISMATCH", memberRef: memberRef(member) });
    }
    const payload = point.payload;
    if (payload === undefined) {
      differences.push({ code: "PAYLOAD_MISSING", memberRef: memberRef(member) });
      continue;
    }
    if (
      payload.generationRef.reference.versionId !== expected.generationRef.reference.versionId ||
      payload.generationKey !== expected.generationRef.reference.versionId ||
      ("source" in member
        ? !("source" in payload) || !isDeepStrictEqual(payload.source, member.source)
        : !("projectId" in payload) ||
          payload.projectId !== input.projectId ||
          payload.sourceKind !== member.sourceKind ||
          payload.sourceEntryId !== member.sourceEntryId ||
          !isDeepStrictEqual(payload.sourceReleaseRef, member.sourceReleaseRef))
    ) {
      differences.push({ code: "SOURCE_REFERENCE_MISMATCH", memberRef: memberRef(member) });
    }
    if (payload.contentDigest !== member.contentDigest) {
      differences.push({ code: "CONTENT_DIGEST_MISMATCH", memberRef: memberRef(member) });
    }
    if (payload.authorizationScopeDigest !== member.authorizationScopeDigest) {
      differences.push({ code: "SCOPE_DIGEST_MISMATCH", memberRef: memberRef(member) });
    }
  }
  for (const point of byPoint.values()) {
    differences.push({ code: "MEMBER_UNEXPECTED", detailCode: point.pointId });
  }

  return RetrievalReconciliationV1Schema.parse({
    consistent: differences.length === 0,
    checkedMemberCount: expected.members.length,
    differences,
  });
};

export const rrfContribution = (weight: number, k: number, rank: number): number =>
  weight / (k + rank);

/**
 * 融合复验（design D7）：按精确策略复算每路贡献并核对最终顺序。
 * 核对顺序与单调性，历史服务器融合结果仍按原记录复验。
 */
export const reconcileRrfResult = (input: {
  readonly policy: HybridRetrievalPolicyV1;
  readonly result: RetrievalHybridQueryResultV1 | RetrievalHybridQueryResultV2;
  readonly allowEmptyRoute?: boolean;
}): RetrievalReconciliationV1 => {
  const policy = HybridRetrievalPolicyV1Schema.parse(input.policy);
  const result = (
    "generationRefs" in input.result
      ? RetrievalHybridQueryResultV2Schema
      : RetrievalHybridQueryResultV1Schema
  ).parse(input.result);
  const differences: RetrievalManifestDifferenceV1[] = [];
  const denseRanks = new Map(result.denseRoute.map((hit) => [hit.pointId, hit.rank]));
  const bm25Ranks = new Map(result.bm25Route.map((hit) => [hit.pointId, hit.rank]));
  const ordered = result.fused.map((hit) => {
    const denseRank = denseRanks.get(hit.pointId);
    const bm25Rank = bm25Ranks.get(hit.pointId);
    return {
      pointId: hit.pointId,
      contribution:
        (denseRank === undefined
          ? 0
          : rrfContribution(policy.rrf.denseWeight, policy.rrf.k, denseRank)) +
        (bm25Rank === undefined
          ? 0
          : rrfContribution(policy.rrf.bm25Weight, policy.rrf.k, bm25Rank)),
      score: hit.score,
    };
  });

  if (ordered.length > policy.topK) {
    differences.push({ code: "MEMBER_UNEXPECTED", detailCode: "fused-exceeds-topK" });
  }
  if (!input.allowEmptyRoute && (result.denseRoute.length === 0 || result.bm25Route.length === 0)) {
    differences.push({ code: "MEMBER_MISSING", detailCode: "route-empty" });
  }
  for (const hit of ordered) {
    if (hit.contribution <= 0) {
      differences.push({ code: "MEMBER_UNEXPECTED", detailCode: `unranked-${hit.pointId}` });
    }
  }
  for (let index = 1; index < ordered.length; index += 1) {
    const previous = ordered[index - 1]!;
    const current = ordered[index]!;
    if (previous.contribution < current.contribution - 1e-9) {
      differences.push({ code: "MEMBER_UNEXPECTED", detailCode: "fusion-order-mismatch" });
      break;
    }
    if (previous.score < current.score) {
      differences.push({ code: "MEMBER_UNEXPECTED", detailCode: "fused-score-not-monotonic" });
      break;
    }
  }

  return RetrievalReconciliationV1Schema.parse({
    consistent: differences.length === 0,
    checkedMemberCount: ordered.length,
    differences,
  });
};

/** 实际工作项以冻结依据分池。固定质量数据集直接以其正式知识成员分池。 */
export function retrievalPriorityPools(
  members: Iterable<{ readonly pointId: string; readonly source: RetrievalMemberSourceV2 }>,
  context?: {
    readonly basis: RetrievalPriorityBasisV1;
    readonly workScope: NonNullable<HybridRetrievalQueryInputV2["workScope"]>;
  },
): ReadonlyMap<string, RetrievalPriorityPoolV1> {
  const scopes = new Set(context?.workScope.spatialScopeIds);
  const adopted = new Map<string, boolean>();
  const standardIds = new Set<string>();
  const mechanismIds = new Set<string>();
  if (context) {
    for (const adoption of context.basis.adoptions) {
      const key = canonicalJson(adoption.publicationRef);
      adopted.set(
        key,
        Boolean(adopted.get(key)) || adoption.spatialScopeIds.some((id) => scopes.has(id)),
      );
    }
    const applicable = context.basis.scopes.filter((scope) => scopes.has(scope.spatialScopeId));
    for (const standard of context.basis.standards) {
      if (
        applicable.some(
          ({ applicability }) =>
            standard.applicability.constructionMethod.includes(applicability.constructionMethod) &&
            standard.applicability.stratumCondition.includes(applicability.stratumCondition) &&
            standard.applicability.engineeringStage.includes(applicability.engineeringStage),
        )
      )
        standardIds.add(standard.entryId);
    }
    for (const mechanism of context.basis.mechanisms) {
      if (mechanism.nodeIds.includes(context.workScope.nodeId)) mechanismIds.add(mechanism.entryId);
    }
  }
  const pools = new Map<string, RetrievalPriorityPoolV1>();
  for (const { pointId, source } of members) {
    if (source.kind === "material-text") {
      const inScope = adopted.get(canonicalJson(source.publicationRef));
      if (inScope !== false) pools.set(pointId, inScope ? "standard" : "reference");
    } else if (source.sourceKind === "standard-library") {
      if (!context || standardIds.has(source.sourceEntryId)) pools.set(pointId, "standard");
    } else if (source.sourceKind === "risk-mechanism") {
      if (!context || mechanismIds.has(source.sourceEntryId)) pools.set(pointId, "mechanism");
    } else {
      pools.set(pointId, "reference");
    }
  }
  return pools;
}

type PoolSummary = z.infer<typeof RetrievalPoolSummaryV1Schema>;

export class RetrievalPoolQueryError extends Error {
  constructor(
    readonly code: HybridRetrievalFailureCodeV1,
    readonly detailCode: string,
  ) {
    super(detailCode);
  }
}

function interleaveCore<T>(
  standards: readonly T[],
  mechanisms: readonly T[],
  references: readonly T[],
): T[] {
  const selected: T[] = [];
  for (let index = 0; index < Math.max(standards.length, mechanisms.length); index++) {
    if (index < standards.length) selected.push(standards[index]!);
    if (index < mechanisms.length) selected.push(mechanisms[index]!);
  }
  return selected.concat(references);
}

export async function queryRetrievalPriorityPools(
  projection: Pick<RetrievalSharedProjectionPortV2, "queryHybrid">,
  input: RetrievalHybridQueryV2,
  memberPools: ReadonlyMap<string, RetrievalPriorityPoolV1>,
  requestedPool?: RetrievalPriorityPoolV1,
): Promise<{ result: RetrievalHybridQueryResultV2; pools: PoolSummary[] }> {
  const started = performance.now();
  const limits = input.policy.poolLimits;
  const enabled = (pool: RetrievalPriorityPoolV1) =>
    !limits || (requestedPool ? pool === requestedPool : pool !== "reference");
  const results = await Promise.all(
    RetrievalPriorityPoolV1Schema.options.map(async (pool) => {
      if (!enabled(pool)) return undefined;
      const ids = input.filter.visiblePointIds.filter(
        (pointId) => memberPools.get(pointId) === pool,
      );
      if (!ids.length) return undefined;
      const allowed = new Set(ids);
      const policy = limits ? { ...input.policy, topK: limits[pool] } : input.policy;
      const result = RetrievalHybridQueryResultV2Schema.parse(
        await projection.queryHybrid({
          ...input,
          policy,
          filter: {
            ...input.filter,
            visiblePointIds: ids,
            authorizationScopeDigest: sha256CanonicalJson(ids),
          },
        }),
      );
      if (
        result.collectionName !== input.collectionName ||
        !isDeepStrictEqual(result.generationRefs, input.generationRefs)
      )
        throw new RetrievalPoolQueryError("DUAL_INDEX_MISMATCH", "query-generation-mismatch");
      if (
        [...result.denseRoute, ...result.bm25Route, ...result.fused].some(
          (hit) => !allowed.has(hit.pointId),
        )
      )
        throw new RetrievalPoolQueryError(
          "AUTHORIZATION_RECONCILIATION_FAILED",
          "cross-pool-member",
        );
      const reconciliation = reconcileRrfResult({
        policy,
        result,
        allowEmptyRoute: true,
      });
      if (!reconciliation.consistent)
        throw new RetrievalPoolQueryError(
          "FUSION_RECONCILIATION_FAILED",
          reconciliation.differences[0]?.detailCode ?? "fusion-mismatch",
        );
      return result;
    }),
  );
  const [standards, mechanisms, references] = results;
  const pools = RetrievalPriorityPoolV1Schema.options.map((pool, index): PoolSummary => {
    const result = results[index];
    return {
      pool,
      status: !enabled(pool)
        ? "not-requested"
        : result === undefined
          ? "no-eligible-source"
          : result.fused.length
            ? "matched"
            : "no-hit",
      denseCount: result?.denseRoute.length ?? 0,
      bm25Count: result?.bm25Route.length ?? 0,
    };
  });
  const fused = interleaveCore(
    standards?.fused ?? [],
    mechanisms?.fused ?? [],
    references?.fused ?? [],
  );
  const result: RetrievalHybridQueryResultV2 = {
    collectionName: input.collectionName,
    generationRefs: input.generationRefs,
    serviceVersion: results.find((item) => item !== undefined)?.serviceVersion ?? "unqueried",
    denseRoute: interleaveCore(
      standards?.denseRoute ?? [],
      mechanisms?.denseRoute ?? [],
      references?.denseRoute ?? [],
    ),
    bm25Route: interleaveCore(
      standards?.bm25Route ?? [],
      mechanisms?.bm25Route ?? [],
      references?.bm25Route ?? [],
    ),
    fused: (limits ? fused : fused.slice(0, input.policy.topK)).map((hit, index) => ({
      ...hit,
      rank: index + 1,
    })),
    fusedQueryDurationMs: Math.max(0, performance.now() - started),
  };
  return { result, pools };
}

/** 每项硬门独立判定：融合总分或平均值不得掩盖任一单路、权限、版本或 p95 失败。 */
export const evaluateRetrievalAcceptance = (input: {
  readonly policy: HybridRetrievalAcceptancePolicyV1;
  readonly measurements: unknown;
  readonly poolMeasurements?: readonly {
    pool: RetrievalPriorityPoolV1;
    topK: number;
    metrics: Pick<
      z.infer<typeof HybridRetrievalAcceptanceMeasurementsV1Schema>,
      "denseRecallAt5" | "bm25RecallAt5" | "rrfRecallAt5" | "rrfNdcgAt5" | "queryCount"
    >;
    requiredCoverage: number;
    requiredQueryCount: number;
  }[];
}): HybridRetrievalAcceptanceReportV1 => {
  const policy = HybridRetrievalAcceptancePolicyV1Schema.parse(input.policy);
  const measurements = HybridRetrievalAcceptanceMeasurementsV1Schema.parse(input.measurements);
  const rankingGates = (
    metrics: NonNullable<typeof input.poolMeasurements>[number]["metrics"],
    topK: number,
  ) => [
    {
      gateId: "dense-recall-at-5" as const,
      threshold: policy.denseRecallAt5Min,
      observed: metrics.denseRecallAt5,
      passed: metrics.denseRecallAt5 >= policy.denseRecallAt5Min,
      sampleCount: metrics.queryCount,
      boundaryNote: `Recall@${topK} on the fixed dataset`,
    },
    {
      gateId: "bm25-recall-at-5" as const,
      threshold: policy.bm25RecallAt5Min,
      observed: metrics.bm25RecallAt5,
      passed: metrics.bm25RecallAt5 >= policy.bm25RecallAt5Min,
      sampleCount: metrics.queryCount,
      boundaryNote: `Recall@${topK} on the fixed dataset`,
    },
    {
      gateId: "rrf-recall-at-5" as const,
      threshold: policy.rrfRecallAt5Min,
      observed: metrics.rrfRecallAt5,
      passed: metrics.rrfRecallAt5 >= policy.rrfRecallAt5Min,
      sampleCount: metrics.queryCount,
      boundaryNote: `Recall@${topK} on the fixed dataset`,
    },
    {
      gateId: "rrf-ndcg-at-5" as const,
      threshold: policy.rrfNdcgAt5Min,
      observed: metrics.rrfNdcgAt5,
      passed: metrics.rrfNdcgAt5 >= policy.rrfNdcgAt5Min,
      sampleCount: metrics.queryCount,
      boundaryNote: `nDCG@${topK} on the fixed dataset`,
    },
  ];
  const gates = [
    ...(input.poolMeasurements
      ? input.poolMeasurements.flatMap(
          ({ pool, topK, metrics, requiredCoverage, requiredQueryCount }) => [
            ...rankingGates(metrics, topK).map((gate) => ({ ...gate, pool })),
            {
              gateId: "required-evidence-coverage" as const,
              pool,
              threshold: 1,
              observed: requiredCoverage,
              passed: requiredCoverage === 1,
              sampleCount: requiredQueryCount,
              boundaryNote: "queries with all required evidence present in the requested pool",
            },
          ],
        )
      : rankingGates(measurements, policy.topK)),
    {
      gateId: "dual-index-reconciliation" as const,
      threshold: policy.reconciliationRatioMin,
      observed: measurements.reconciliationRatio,
      passed: measurements.reconciliationRatio >= policy.reconciliationRatioMin,
      sampleCount: measurements.memberCount,
      boundaryNote: "member identity/vector/payload parity against the projected manifest",
    },
    {
      gateId: "authorization-leakage" as const,
      threshold: policy.authorizationLeakageMax,
      observed: measurements.authorizationLeakage,
      passed: measurements.authorizationLeakage <= policy.authorizationLeakageMax,
      sampleCount: measurements.queryCount,
      boundaryNote: "leaked protected candidates or body content across authorization boundaries",
    },
    {
      gateId: "qdrant-query-p95-ms" as const,
      threshold: policy.qdrantQueryP95MsMax,
      observed: measurements.qdrantQueryP95Ms,
      passed: measurements.qdrantQueryP95Ms <= policy.qdrantQueryP95MsMax,
      sampleCount: measurements.p95SampleCount,
      boundaryNote: "serial dual-route RRF requests after the query dense vector is ready",
    },
  ];
  return HybridRetrievalAcceptanceReportV1Schema.parse({
    schemaVersion: HYBRID_RETRIEVAL_SCHEMA_VERSION_V1,
    acceptancePolicyRef: policy.acceptancePolicyRef,
    datasetRef: policy.datasetRef,
    syntheticSample: policy.syntheticSample,
    ...(policy.syntheticSample ? { sampleNotice: "合成样本、待甲方复核" } : {}),
    environment: measurements.environment,
    gates,
    overall: gates.every((gate) => gate.passed) ? "passed" : "failed",
    measuredAt: measurements.measuredAt,
  });
};

export type HybridRetrievalFailureContextV1 = {
  readonly stage: HybridRetrievalFailureStageV1;
  readonly code: HybridRetrievalFailureCodeV1;
  readonly retryable?: boolean;
  readonly projectId?: string;
  readonly eventId?: string;
  readonly queryId?: string;
  readonly generationRef?: RetrievalGenerationRefV1;
  readonly detailCode: string;
  readonly contextRefs?: readonly ContractReferenceV1[];
  readonly occurredAt: string;
};

export const hybridRetrievalFailure = (
  context: HybridRetrievalFailureContextV1,
): HybridRetrievalFailureV1 =>
  HybridRetrievalFailureV1Schema.parse({
    schemaVersion: HYBRID_RETRIEVAL_SCHEMA_VERSION_V1,
    stage: context.stage,
    code: context.code,
    retryable: context.retryable ?? false,
    occurredAt: context.occurredAt,
    ...(context.projectId === undefined ? {} : { projectId: context.projectId }),
    ...(context.eventId === undefined ? {} : { eventId: context.eventId }),
    ...(context.queryId === undefined ? {} : { queryId: context.queryId }),
    ...(context.generationRef === undefined ? {} : { generationRef: context.generationRef }),
    detailCode: context.detailCode,
    contextRefs: [...(context.contextRefs ?? [])],
  });

const diagnosticRefFor = (failure: HybridRetrievalFailureV1): DiagnosticArtifactRefV1 => ({
  kind: "diagnostic-artifact",
  reference: {
    entityId: `retrieval-failure:${failure.stage}:${failure.code}`,
    versionId: failure.detailCode,
  },
});

/** 内部结构化失败到公共模块错误的稳定映射；公共错误码集合保持不变。 */
export const mapHybridFailureToModuleError = (input: {
  readonly failure: HybridRetrievalFailureV1;
  readonly causalRunId: string;
  readonly authorizationPolicyRef: VersionReference;
  readonly blockerRef: ContractReferenceV1;
  readonly idempotencyKey?: string;
  readonly priorCommandId?: string;
}): ModuleErrorV1 => {
  const failure = HybridRetrievalFailureV1Schema.parse(input.failure);
  const base = {
    stageCode: `hybrid-retrieval.${failure.stage}`,
    occurredAt: failure.occurredAt,
    causalRunId: input.causalRunId,
  };
  switch (failure.code) {
    case "AUTHORIZATION_DENIED":
    case "AUTHORIZATION_RECONCILIATION_FAILED":
      return {
        ...base,
        code: "AUTHORIZATION_DENIED",
        category: "authorization",
        retryable: false,
        requiredActions: [...HYBRID_RETRIEVAL_ACTIONS_V1],
        authorizationPolicyRef: input.authorizationPolicyRef,
      };
    case "IDEMPOTENCY_CONFLICT":
      return {
        ...base,
        code: "IDEMPOTENCY_CONFLICT",
        category: "idempotency",
        retryable: false,
        idempotencyKey: input.idempotencyKey ?? failure.detailCode,
        priorCommandId: input.priorCommandId ?? failure.detailCode,
      };
    case "GENERATION_NOT_READY":
    case "POLICY_NOT_FOUND":
    case "POLICY_INCOMPATIBLE":
    case "DUAL_INDEX_MISMATCH":
    case "QUALITY_GATE_FAILED":
    case "ACTIVATION_CONFLICT":
    case "RETRIEVAL_INPUT_DRIFT":
    case "SOURCE_FACT_DRIFT":
      return {
        ...base,
        code: "BUSINESS_BLOCKED",
        category: "business-blocked",
        retryable: false,
        blockerKind: failure.code,
        blockerRef: input.blockerRef,
      };
    case "QDRANT_UNAVAILABLE":
    case "EMBEDDING_FAILED":
    case "RESULT_PERSISTENCE_FAILED":
      return {
        ...base,
        code: "TRANSIENT_FAILURE",
        category: "technical",
        retryable: true,
        attempt: 1,
        retryPolicyRef: input.authorizationPolicyRef,
        diagnosticRef: diagnosticRefFor(failure),
      };
    default:
      return {
        ...base,
        code: "TERMINAL_FAILURE",
        category: "technical",
        retryable: false,
        diagnosticRef: diagnosticRefFor(failure),
      };
  }
};

export const retrievalRequestDigest = (input: {
  readonly refs: HybridRetrievalQueryInputV1["refs"];
  readonly evidenceBaseReleaseRef: HybridRetrievalQueryInputV1["evidenceBaseReleaseRef"];
  readonly generationRef: RetrievalGenerationRefV1;
  readonly policyRef: VersionReference;
  readonly authorizationScopeDigest: string;
  readonly topK: number;
}): string => sha256CanonicalJson(input);

export interface HybridRetrievalServiceOptionsV1 {
  readonly inputReader: HybridRetrievalInputReaderV1;
  readonly generationStore: RetrievalGenerationStoreV1;
  readonly shared?: {
    readonly generationStore: RetrievalSharedGenerationStoreV2;
    readonly projection: RetrievalSharedProjectionPortV2;
    readonly sourceFacts: SharedRetrievalFactReaderV2;
  };
  readonly projection: RetrievalProjectionPortV1;
  /** C17 发布事实窄读；正式命中必须经此回查并复验当前权限。 */
  readonly sourceFacts: IdentificationKnowledgeReleaseReaderV1;
  readonly modelGateway: Pick<ModelGatewayPortV1, "embed">;
  readonly artifactStore: ArtifactStoreV1;
  readonly budgetPolicyRef: VersionReference;
  readonly now?: () => Date;
  readonly failureSink?: {
    record(failure: HybridRetrievalFailureV1): Promise<void>;
  };
}

const entryEvidenceSourceVersions = (
  entry: Readonly<Record<string, unknown>>,
): readonly { readonly entityId: string; readonly versionId: string }[] => {
  const evidence = entry["evidence"];
  if (!Array.isArray(evidence)) return [];
  const versions: { entityId: string; versionId: string }[] = [];
  for (const item of evidence) {
    if (typeof item !== "object" || item === null) continue;
    const { entityId, versionId } =
      (item as { sourceVersion?: Record<string, unknown> }).sourceVersion ?? {};
    if (typeof entityId === "string" && typeof versionId === "string") {
      versions.push({ entityId, versionId });
    }
  }
  return versions;
};

type HybridQuery = Extract<KnowledgeRetrievalQueryV1, { kind: "hybrid-evidence" }>;

/**
 * 混合检索查询服务（design D6）：当前授权 → 精确代际 → 双路检索 → 事实回查 → 受保护结果。
 * 任一步失败都不返回结果引用，也不降级到单路或旧代际。
 */
const HybridQueryEnvelopeV1Schema = z.strictObject(
  KnowledgeRetrievalQueryV1Schema.options[0].shape,
);

/** 混合检索读面声明的动作：与 `knowledge-modeling.hybrid-evidence` 分支保持一致。 */
const HYBRID_RETRIEVAL_ACTIONS_V1 = requiredActionsForBranchV1(
  "knowledge-modeling.hybrid-evidence",
);

export class HybridRetrievalService {
  readonly #options: HybridRetrievalServiceOptionsV1;
  readonly #now: () => Date;

  constructor(options: HybridRetrievalServiceOptionsV1) {
    this.#options = options;
    this.#now = options.now ?? (() => new Date());
  }

  async retrieve(query: KnowledgeRetrievalQueryV1): Promise<KnowledgeRetrievalResultV1> {
    const envelope = HybridQueryEnvelopeV1Schema.safeParse(query);
    if (envelope.success) {
      const hybridQuery = envelope.data;
      const authorization = hybridQuery.authorization;
      if (
        authorization.projectId !== hybridQuery.projectId ||
        authorization.actorId !== hybridQuery.actorId ||
        !HYBRID_RETRIEVAL_ACTIONS_V1.every((action) =>
          authorization.grantedActions.includes(action),
        )
      ) {
        return this.#fail(hybridQuery, authorization.authorizationContextRef, {
          stage: "authorization",
          code: "AUTHORIZATION_DENIED",
          detailCode: "query-authorization-mismatch",
          projectId: hybridQuery.projectId,
          queryId: hybridQuery.queryId,
          occurredAt: this.#now().toISOString(),
        });
      }
      const parsed = KnowledgeRetrievalQueryV1Schema.safeParse(hybridQuery);
      if (parsed.success && parsed.data.kind === "hybrid-evidence") {
        return this.#retrieveHybridEvidence(parsed.data);
      }
    }
    // 其他分支由后续 change（C21 等）实现；C20 保持既有公共契约的 UNSUPPORTED_CONTRACT，
    // 并且不把契约不匹配记入检索失败观测（那不是一次检索尝试）。
    const causalRunId =
      typeof (query as { queryId?: unknown }).queryId === "string"
        ? (query as { queryId: string }).queryId
        : "hybrid-retrieval";
    return {
      kind: "failed",
      error: {
        stageCode: "hybrid-retrieval.unsupported_branch",
        occurredAt: this.#now().toISOString(),
        causalRunId,
        code: "UNSUPPORTED_CONTRACT",
        category: "technical",
        retryable: false,
        schemaVersion: HYBRID_RETRIEVAL_SCHEMA_VERSION_V1,
      },
    };
  }

  async #fail(
    query: Pick<HybridQuery, "queryId" | "authorization">,
    blockerRef: ContractReferenceV1,
    context: HybridRetrievalFailureContextV1,
    extra?: { readonly idempotencyKey?: string; readonly priorCommandId?: string },
  ): Promise<KnowledgeRetrievalResultV1> {
    const failure = hybridRetrievalFailure(context);
    await this.#options.failureSink?.record(failure);
    return {
      kind: "failed",
      error: mapHybridFailureToModuleError({
        failure,
        causalRunId: query.queryId,
        authorizationPolicyRef: query.authorization.authorizationPolicyRef,
        blockerRef,
        ...(extra?.idempotencyKey === undefined ? {} : { idempotencyKey: extra.idempotencyKey }),
        ...(extra?.priorCommandId === undefined ? {} : { priorCommandId: extra.priorCommandId }),
      }),
    };
  }

  #failure(
    context: Omit<HybridRetrievalFailureContextV1, "occurredAt">,
  ): HybridRetrievalFailureContextV1 {
    return { ...context, occurredAt: this.#now().toISOString() };
  }

  async #retrieveHybridEvidence(query: HybridQuery): Promise<KnowledgeRetrievalResultV1> {
    const { inputReader, generationStore } = this.#options;
    const refs = {
      inputSnapshotRef: query.payload.inputSnapshotRef,
      workItemRef: query.payload.workItemRef,
      retrievalPolicyRef: query.payload.retrievalPolicyRef,
    };
    const read = await inputReader.readExact({
      refs,
      projectId: query.projectId,
      queryId: query.queryId,
      actorId: query.actorId,
      requestedAt: query.requestedAt,
      authorization: query.authorization,
      invocationId: `hybrid-retrieval-input-${query.queryId}`,
    });
    if (read.kind === "failed") {
      return this.#fail(query, refs.inputSnapshotRef, {
        stage: read.code === "AUTHORIZATION_DENIED" ? "authorization" : "query",
        code: read.code,
        detailCode: `input-read-${read.detailCode}`,
        projectId: query.projectId,
        queryId: query.queryId,
        occurredAt: this.#now().toISOString(),
      });
    }

    let frozen = read.input;
    const policy = frozen.policy;
    const sameReference = (left: VersionReference, right: VersionReference): boolean =>
      left.entityId === right.entityId && left.versionId === right.versionId;
    const inputDrift =
      frozen.queryId !== query.queryId ||
      frozen.projectId !== query.projectId ||
      frozen.actorId !== query.actorId ||
      !sameReference(frozen.refs.inputSnapshotRef.reference, refs.inputSnapshotRef.reference) ||
      !sameReference(frozen.refs.workItemRef.reference, refs.workItemRef.reference) ||
      !sameReference(frozen.refs.retrievalPolicyRef, refs.retrievalPolicyRef) ||
      !sameReference(policy.policyRef, refs.retrievalPolicyRef);
    if (inputDrift) {
      return this.#fail(query, refs.inputSnapshotRef, {
        stage: "query",
        code: "RETRIEVAL_INPUT_DRIFT",
        detailCode: "frozen-input-reference-mismatch",
        projectId: query.projectId,
        queryId: query.queryId,
        occurredAt: this.#now().toISOString(),
      });
    }

    if (
      frozen.authorization.projectId !== query.projectId ||
      frozen.authorization.actorId !== query.actorId ||
      !HYBRID_RETRIEVAL_ACTIONS_V1.every((action) =>
        frozen.authorization.grantedActions.includes(action),
      )
    ) {
      return this.#fail(query, refs.inputSnapshotRef, {
        stage: "authorization",
        code: "AUTHORIZATION_RECONCILIATION_FAILED",
        detailCode: "authorization-scope-digest-mismatch",
        projectId: query.projectId,
        queryId: query.queryId,
        occurredAt: this.#now().toISOString(),
      });
    }
    if (frozen.schemaVersion === "2") return this.#retrieveSharedEvidence(query, frozen);
    if (policy.rankingMode === "priority-pools") {
      return this.#fail(query, refs.inputSnapshotRef, {
        stage: "query",
        code: "POLICY_INCOMPATIBLE",
        detailCode: "priority-pools-require-shared-input",
        projectId: query.projectId,
        queryId: query.queryId,
        occurredAt: this.#now().toISOString(),
      });
    }
    const generation = await generationStore.readActiveGeneration({
      projectId: query.projectId,
      evidenceBaseReleaseRef: frozen.evidenceBaseReleaseRef,
      policyRef: policy.policyRef,
      authorizationScopeDigest: frozen.authorizationScopeDigest,
    });
    if (generation === undefined) {
      return this.#fail(query, frozen.evidenceBaseReleaseRef, {
        stage: "query",
        code: "GENERATION_NOT_READY",
        detailCode: "no-active-ready-generation",
        projectId: query.projectId,
        queryId: query.queryId,
        occurredAt: this.#now().toISOString(),
      });
    }

    const readVisibleEntries = this.#options.sourceFacts.readVisibleEntries;
    if (readVisibleEntries === undefined) throw new Error("retrieval entry reader is required");
    const entries = await readVisibleEntries.call(this.#options.sourceFacts, {
      projectId: query.projectId,
      releaseRefs: Object.values(generation.identity.memberReleaseRefs),
      authorization: frozen.authorization,
    });
    const visiblePointIds = entries
      .map((entry) =>
        retrievalMemberPointId(
          sha256CanonicalJson(
            retrievalMemberRefFor({
              generationRef: generation.generationRef,
              sourceKind: entry.sourceKind,
              sourceReleaseRef: entry.sourceReleaseRef,
              sourceEntryId: entry.sourceEntryId,
              contentDigest: retrievalMemberContentDigest(
                retrievalMemberText(entry.sourceKind, entry.entry),
              ),
            }),
          ),
        ),
      )
      .sort();
    frozen = { ...frozen, authorizationScopeDigest: sha256CanonicalJson(visiblePointIds) };

    const requestDigest = retrievalRequestDigest({
      refs: frozen.refs,
      evidenceBaseReleaseRef: frozen.evidenceBaseReleaseRef,
      generationRef: generation.generationRef,
      policyRef: policy.policyRef,
      authorizationScopeDigest: frozen.authorizationScopeDigest,
      topK: policy.topK,
    });
    const existing = await generationStore.readQueryResult({
      projectId: query.projectId,
      queryId: query.queryId,
    });
    if (existing !== undefined) {
      if (existing.requestDigest === requestDigest) {
        return {
          kind: "succeeded",
          result: { knowledgeQueryResultRef: existing.knowledgeQueryResultRef },
        };
      }
      return this.#fail(
        query,
        refs.inputSnapshotRef,
        {
          stage: "query",
          code: "IDEMPOTENCY_CONFLICT",
          detailCode: "query-id-reused-with-different-payload",
          projectId: query.projectId,
          queryId: query.queryId,
          occurredAt: this.#now().toISOString(),
        },
        {
          idempotencyKey: `hybrid-retrieval:${query.projectId}:${query.queryId}`,
          priorCommandId: `hybrid-retrieval:${query.projectId}:${query.queryId}`,
        },
      );
    }

    if (visiblePointIds.length === 0)
      return this.#persistResult(query, frozen, generation, [], requestDigest);

    const embedding = await this.#embedQuery(query, frozen);
    if (embedding.kind === "failed") {
      return this.#fail(query, frozen.evidenceBaseReleaseRef, embedding.failure);
    }
    const hybrid = await this.#queryProjection(
      query,
      frozen,
      generation,
      embedding.vector,
      visiblePointIds,
    );
    if (hybrid.kind === "failed") {
      return this.#fail(query, frozen.evidenceBaseReleaseRef, hybrid.failure);
    }
    const facts = await this.#readHitFacts(query, frozen, generation, hybrid.result, entries);
    if (facts.kind === "failed") {
      return this.#fail(query, frozen.evidenceBaseReleaseRef, facts.failure);
    }
    return this.#persistResult(query, frozen, generation, facts.hits, requestDigest);
  }

  async #retrieveSharedEvidence(
    query: HybridQuery,
    input: HybridRetrievalQueryInputV2,
  ): Promise<KnowledgeRetrievalResultV1> {
    const shared = this.#options.shared;
    const frozen = HybridRetrievalQueryInputV2Schema.parse(input);
    const policy = frozen.policy;
    const fail = (
      code: HybridRetrievalFailureCodeV1,
      detailCode: string,
      stage: HybridRetrievalFailureStageV1 = "query",
      retryable = false,
    ) =>
      this.#fail(
        query,
        frozen.visibleMembersRef,
        this.#failure({
          code,
          detailCode,
          stage,
          retryable,
          projectId: query.projectId,
          queryId: query.queryId,
        }),
      );
    if (!shared) return fail("GENERATION_NOT_READY", "shared-retrieval-unavailable");
    if (
      frozen.generationRefs.length > policy.memberLimit ||
      new Set(frozen.generationRefs.map((ref) => canonicalJson(ref))).size !==
        frozen.generationRefs.length
    )
      return fail("RESOURCE_LIMIT_EXCEEDED", "frozen-generation-count");
    const collectionName = retrievalSharedCollectionNameFor(policy);
    const generations = new Map<string, RetrievalGenerationV2>();
    for (const ref of frozen.generationRefs) {
      const generation = await shared.generationStore.readExactGeneration(ref);
      const status = await shared.generationStore.readGenerationStatus(ref);
      if (
        !generation ||
        generation.schemaVersion !== "2" ||
        (status !== "active" && status !== "superseded")
      )
        return fail("GENERATION_NOT_READY", "frozen-generation-unavailable");
      const owner = generation.identity.source.ownerScope;
      if (owner.kind === "project" && owner.projectId !== query.projectId)
        return fail("AUTHORIZATION_DENIED", "foreign-generation", "authorization");
      if (
        generation.collectionName !== collectionName ||
        !isDeepStrictEqual(generation.identity.modelDeploymentRef, policy.modelDeploymentRef) ||
        !isDeepStrictEqual(
          generation.identity.projectionCompatibilityRef,
          policy.projectionCompatibilityRef,
        )
      )
        return fail("POLICY_INCOMPATIBLE", "shared-projection-profile");
      generations.set(canonicalJson(ref), generation);
    }
    let facts: Awaited<ReturnType<SharedRetrievalFactReaderV2["readFrozenMembers"]>>;
    try {
      facts = await shared.sourceFacts.readFrozenMembers({
        frozen,
        invocationId: `hybrid-retrieval-facts:${query.queryId}`,
      });
    } catch {
      return fail("AUTHORIZATION_DENIED", "frozen-source-unavailable", "authorization");
    }
    if (facts.members.length > policy.memberLimit || facts.manifests.length !== generations.size)
      return fail("RESOURCE_LIMIT_EXCEEDED", "frozen-member-count");
    const manifests = new Map<string, RetrievalIndexManifestV2>();
    const manifestMembers = new Map<string, RetrievalIndexManifestV2["members"][number]>();
    for (const raw of facts.manifests) {
      const manifest = RetrievalIndexManifestV2Schema.parse(raw);
      const key = canonicalJson(manifest.generationRef);
      const generation = generations.get(key);
      if (
        !generation ||
        manifests.has(key) ||
        !isDeepStrictEqual(manifest.source, generation.identity.source) ||
        !isDeepStrictEqual(manifest.policyRef, generation.identity.policyRef) ||
        !isDeepStrictEqual(manifest.modelDeploymentRef, generation.identity.modelDeploymentRef) ||
        !isDeepStrictEqual(
          manifest.projectionCompatibilityRef,
          generation.identity.projectionCompatibilityRef,
        ) ||
        manifest.membersSha256 !== generation.manifestSha256 ||
        manifest.membersSha256 !== sha256CanonicalJson(manifest.members) ||
        manifest.members.length !== generation.expectedMemberCount
      )
        return fail("SOURCE_FACT_DRIFT", "frozen-manifest-mismatch", "reconciliation");
      manifests.set(key, manifest);
      if (manifestMembers.size + manifest.members.length > policy.memberLimit)
        return fail("RESOURCE_LIMIT_EXCEEDED", "manifest-member-count");
      for (const member of manifest.members) {
        const memberKey = `${key}:${member.pointId}`;
        if (manifestMembers.has(memberKey))
          return fail("SOURCE_FACT_DRIFT", "duplicate-manifest-member", "reconciliation");
        manifestMembers.set(memberKey, member);
      }
    }
    const members = new Map<string, (typeof facts.members)[number]>();
    for (const member of facts.members) {
      const expected = manifestMembers.get(
        `${canonicalJson(member.generationRef)}:${member.pointId}`,
      );
      const { generationRef: _generationRef, text, ...identity } = member;
      void _generationRef;
      if (
        !expected ||
        members.has(member.pointId) ||
        !isDeepStrictEqual(identity, expected) ||
        Buffer.byteLength(text, "utf8") > policy.memberByteLimit ||
        retrievalMemberContentDigest(text) !== expected.contentDigest
      )
        return fail("SOURCE_FACT_DRIFT", "frozen-member-mismatch", "reconciliation");
      members.set(member.pointId, member);
    }
    const visiblePointIds = [...members.keys()].sort();
    const queryScopeDigest = sha256CanonicalJson(visiblePointIds);
    if (!frozen.intersectCurrentVisibility && queryScopeDigest !== frozen.authorizationScopeDigest)
      return fail("AUTHORIZATION_RECONCILIATION_FAILED", "frozen-member-scope", "authorization");
    const resultScope = { ...frozen, authorizationScopeDigest: queryScopeDigest };
    const prioritized = policy.rankingMode === "priority-pools";
    if (frozen.requestedPool && !policy.poolLimits)
      return fail("POLICY_INCOMPATIBLE", "pool-selection-not-enabled");
    const priorityContext =
      facts.priorityBasis && frozen.workScope
        ? { basis: facts.priorityBasis, workScope: frozen.workScope }
        : undefined;
    if (prioritized && !priorityContext)
      return fail("SOURCE_FACT_DRIFT", "missing-frozen-priority-basis", "source-read");
    const memberPools = prioritized
      ? retrievalPriorityPools(members.values(), priorityContext)
      : undefined;
    const requestDigest = sha256CanonicalJson({
      refs: frozen.refs,
      generationRefs: frozen.generationRefs,
      visibleMembersRef: frozen.visibleMembersRef,
      policyRef: policy.policyRef,
      authorizationScopeDigest: queryScopeDigest,
      queryText: frozen.queryText,
      topK: policy.topK,
      ...(prioritized ? { workScope: frozen.workScope } : {}),
      ...(frozen.requestedPool ? { requestedPool: frozen.requestedPool } : {}),
    });
    const existing = await shared.generationStore.readQueryResult({
      projectId: query.projectId,
      queryId: query.queryId,
    });
    if (existing) {
      if (existing.requestDigest !== requestDigest)
        return fail("IDEMPOTENCY_CONFLICT", "query-id-reused-with-different-payload");
      return {
        kind: "succeeded",
        result: { knowledgeQueryResultRef: existing.knowledgeQueryResultRef },
      };
    }
    const first = generations.values().next().value!;
    if (visiblePointIds.length === 0 && !prioritized)
      return this.#persistResult(query, resultScope, first, [], requestDigest, facts);
    const embedding = await this.#embedQuery(query, frozen);
    if (embedding.kind === "failed")
      return this.#fail(query, frozen.visibleMembersRef, embedding.failure);
    let result: RetrievalHybridQueryResultV2;
    let pools: PoolSummary[] | undefined;
    try {
      const projectionInput = RetrievalHybridQueryV2Schema.parse({
        collectionName,
        generationRefs: frozen.generationRefs,
        queryDenseVector: embedding.vector,
        queryText: frozen.queryText,
        policy,
        filter: {
          projectId: query.projectId,
          generationRefs: frozen.generationRefs,
          visiblePointIds,
          authorizationScopeDigest: queryScopeDigest,
        },
      });
      if (memberPools) {
        ({ result, pools } = await queryRetrievalPriorityPools(
          shared.projection,
          projectionInput,
          memberPools,
          frozen.requestedPool,
        ));
      } else {
        result = RetrievalHybridQueryResultV2Schema.parse(
          await shared.projection.queryHybrid(projectionInput),
        );
      }
    } catch (error) {
      if (error instanceof RetrievalPoolQueryError)
        return fail(error.code, error.detailCode, "reconciliation");
      return fail("QDRANT_UNAVAILABLE", "shared-hybrid-query-unavailable", "projection", true);
    }
    if (
      result.collectionName !== collectionName ||
      !isDeepStrictEqual(result.generationRefs, frozen.generationRefs)
    )
      return fail("DUAL_INDEX_MISMATCH", "query-generation-mismatch", "reconciliation");
    if (
      [...result.denseRoute, ...result.bm25Route, ...result.fused].some(
        (hit) => !members.has(hit.pointId),
      )
    )
      return fail("AUTHORIZATION_RECONCILIATION_FAILED", "unfrozen-route-member", "authorization");
    if (!prioritized) {
      const reconciliation = reconcileRrfResult({ policy, result, allowEmptyRoute: true });
      if (!reconciliation.consistent)
        return fail(
          "FUSION_RECONCILIATION_FAILED",
          reconciliation.differences[0]?.detailCode ?? "fusion-mismatch",
          "reconciliation",
        );
    }
    const denseRanks = new Map(result.denseRoute.map((hit) => [hit.pointId, hit.rank]));
    const bm25Ranks = new Map(result.bm25Route.map((hit) => [hit.pointId, hit.rank]));
    const hits: HybridRetrievalHitV2[] = [];
    const nextPoolRank = new Map<RetrievalPriorityPoolV1, number>();
    for (const [index, hit] of result.fused.entries()) {
      const member = members.get(hit.pointId)!;
      if (
        !isDeepStrictEqual(hit.payload.source, member.source) ||
        !isDeepStrictEqual(hit.payload.generationRef, member.generationRef) ||
        hit.payload.generationKey !== member.generationRef.reference.versionId ||
        hit.payload.contentDigest !== member.contentDigest ||
        hit.payload.authorizationScopeDigest !== member.authorizationScopeDigest
      )
        return fail("SOURCE_FACT_DRIFT", "candidate-member-mismatch", "reconciliation");
      const denseRank = denseRanks.get(hit.pointId),
        bm25Rank = bm25Ranks.get(hit.pointId);
      const pool = memberPools?.get(hit.pointId);
      const poolRank = pool === undefined ? undefined : (nextPoolRank.get(pool) ?? 0) + 1;
      if (pool !== undefined && poolRank !== undefined) nextPoolRank.set(pool, poolRank);
      hits.push({
        rank: index + 1,
        memberRef: member.memberRef,
        generationRef: member.generationRef,
        source: member.source,
        ...(pool === undefined ? {} : { pool }),
        ...(poolRank === undefined ? {} : { poolRank }),
        contentDigest: member.contentDigest,
        ...(denseRank === undefined ? {} : { denseRank }),
        ...(bm25Rank === undefined ? {} : { bm25Rank }),
        denseContribution:
          denseRank === undefined
            ? 0
            : rrfContribution(policy.rrf.denseWeight, policy.rrf.k, denseRank),
        bm25Contribution:
          bm25Rank === undefined
            ? 0
            : rrfContribution(policy.rrf.bm25Weight, policy.rrf.k, bm25Rank),
        fusionScore: hit.score,
      });
    }
    // 模型与投影期间可撤权，正式结果登记前再次读取同一冻结集合。
    let current;
    try {
      current = await shared.sourceFacts.readFrozenMembers({
        frozen,
        invocationId: `hybrid-retrieval-submit:${query.queryId}`,
      });
    } catch {
      return fail("AUTHORIZATION_DENIED", "source-revoked-before-result", "authorization");
    }
    if (!isDeepStrictEqual(current.members, facts.members))
      return fail("SOURCE_FACT_DRIFT", "source-changed-before-result", "source-read");
    return this.#persistResult(query, resultScope, first, hits, requestDigest, current, pools);
  }

  async #embedQuery(
    query: HybridQuery,
    frozen: HybridRetrievalQueryInputV1 | HybridRetrievalQueryInputV2,
  ): Promise<
    | { readonly kind: "succeeded"; readonly vector: readonly number[] }
    | { readonly kind: "failed"; readonly failure: HybridRetrievalFailureContextV1 }
  > {
    const policy = frozen.policy;
    const now = this.#now();
    const failure = (code: HybridRetrievalFailureCodeV1, detailCode: string, retryable = false) =>
      this.#failure({
        stage: "embedding",
        code,
        detailCode,
        retryable,
        projectId: query.projectId,
        queryId: query.queryId,
      });
    let embedding;
    try {
      embedding = await this.#options.modelGateway.embed(
        EmbeddingRequestV1Schema.parse({
          schemaVersion: "1",
          invocationId: `hybrid-retrieval-embed-${query.queryId}`,
          idempotencyKey: `hybrid-retrieval-embed:${query.projectId}:${query.queryId}`,
          issuedAt: now.toISOString(),
          projectId: query.projectId,
          actorId: query.actorId,
          authorization: frozen.authorization,
          requiredAction: HYBRID_RETRIEVAL_ACTIONS_V1[0],
          modelDeploymentRef: policy.modelDeploymentRef,
          budgetPolicyRef: this.#options.budgetPolicyRef,
          deadlineAt: new Date(now.getTime() + policy.embeddingTimeoutMs).toISOString(),
          parentArtifactRefs: [],
          evidenceReferences: [],
          texts: [retrievalQueryEmbeddingText(frozen.queryText, policy)],
          maxInputBytes: policy.memberByteLimit,
          maxBatchItems: 1,
        }),
        AbortSignal.timeout(policy.embeddingTimeoutMs),
      );
    } catch {
      return {
        kind: "failed",
        failure: failure("EMBEDDING_FAILED", "query-embedding-call-failed", true),
      };
    }
    const vector = embedding.vectors[0];
    if (
      embedding.modelDeploymentRef.entityId !== policy.modelDeploymentRef.entityId ||
      embedding.modelDeploymentRef.versionId !== policy.modelDeploymentRef.versionId
    ) {
      return {
        kind: "failed",
        failure: failure("POLICY_INCOMPATIBLE", "embedding-deployment-mismatch"),
      };
    }
    if (
      embedding.dimensions !== policy.dense.dimensions ||
      vector === undefined ||
      vector.length !== policy.dense.dimensions
    ) {
      return {
        kind: "failed",
        failure: failure("EMBEDDING_DIMENSION_MISMATCH", "query-embedding-dimensions"),
      };
    }
    return { kind: "succeeded", vector };
  }

  async #queryProjection(
    query: HybridQuery,
    frozen: HybridRetrievalQueryInputV1,
    generation: RetrievalGenerationV1,
    vector: readonly number[],
    visiblePointIds: readonly string[],
  ): Promise<
    | { readonly kind: "succeeded"; readonly result: RetrievalHybridQueryResultV1 }
    | { readonly kind: "failed"; readonly failure: HybridRetrievalFailureContextV1 }
  > {
    const policy = frozen.policy;
    const failure = (code: HybridRetrievalFailureCodeV1, detailCode: string, retryable = false) =>
      this.#failure({
        stage: code === "QDRANT_UNAVAILABLE" ? "projection" : "reconciliation",
        code,
        detailCode,
        retryable,
        projectId: query.projectId,
        queryId: query.queryId,
        generationRef: generation.generationRef,
      });
    let result: RetrievalHybridQueryResultV1;
    try {
      result = await this.#options.projection.queryHybrid(
        RetrievalHybridQueryV1Schema.parse({
          collectionName: generation.collectionName,
          generationRef: generation.generationRef,
          queryDenseVector: [...vector],
          queryText: frozen.queryText,
          policy,
          filter: {
            projectId: query.projectId,
            generationRef: generation.generationRef,
            authorizationScopeDigest: frozen.authorizationScopeDigest,
            visiblePointIds: [...visiblePointIds],
          },
        }),
      );
    } catch {
      return {
        kind: "failed",
        failure: failure("QDRANT_UNAVAILABLE", "hybrid-query-unavailable", true),
      };
    }
    if (
      result.collectionName !== generation.collectionName ||
      result.generationRef.reference.versionId !== generation.generationRef.reference.versionId
    ) {
      return {
        kind: "failed",
        failure: failure("DUAL_INDEX_MISMATCH", "query-generation-mismatch"),
      };
    }
    const reconciliation = reconcileRrfResult({ policy, result });
    if (!reconciliation.consistent) {
      return {
        kind: "failed",
        failure: failure(
          "FUSION_RECONCILIATION_FAILED",
          reconciliation.differences[0]?.detailCode ?? "fusion-mismatch",
        ),
      };
    }
    return { kind: "succeeded", result };
  }

  async #readHitFacts(
    query: HybridQuery,
    frozen: HybridRetrievalQueryInputV1,
    generation: RetrievalGenerationV1,
    hybrid: RetrievalHybridQueryResultV1,
    entries: readonly IdentificationKnowledgeVisibleEntryV1[],
  ): Promise<
    | { readonly kind: "succeeded"; readonly hits: readonly HybridRetrievalHitV1[] }
    | { readonly kind: "failed"; readonly failure: HybridRetrievalFailureContextV1 }
  > {
    const policy = frozen.policy;
    const denseRanks = new Map(hybrid.denseRoute.map((hit) => [hit.pointId, hit.rank]));
    const bm25Ranks = new Map(hybrid.bm25Route.map((hit) => [hit.pointId, hit.rank]));
    const hits: HybridRetrievalHitV1[] = [];
    const factualFailure = (
      stage: HybridRetrievalFailureStageV1,
      code: HybridRetrievalFailureCodeV1,
      detailCode: string,
    ) =>
      this.#failure({
        stage,
        code,
        detailCode,
        projectId: query.projectId,
        queryId: query.queryId,
        generationRef: hybrid.generationRef,
      });

    for (const [index, hit] of hybrid.fused.slice(0, policy.topK).entries()) {
      const payload = hit.payload;
      const expectedRelease =
        generation.identity.memberReleaseRefs[
          payload.sourceKind === "risk-mechanism"
            ? "riskMechanismRef"
            : payload.sourceKind === "standard-library"
              ? "standardLibraryRef"
              : "caseLibraryRef"
        ];
      if (
        payload.generationRef.reference.versionId !== hybrid.generationRef.reference.versionId ||
        payload.projectId !== query.projectId
      ) {
        return {
          kind: "failed",
          failure: factualFailure(
            "authorization",
            "AUTHORIZATION_RECONCILIATION_FAILED",
            "candidate-scope-mismatch",
          ),
        };
      }
      if (
        payload.sourceReleaseRef.reference.entityId !== expectedRelease.reference.entityId ||
        payload.sourceReleaseRef.reference.versionId !== expectedRelease.reference.versionId ||
        hit.pointId !==
          retrievalMemberPointId(
            sha256CanonicalJson(
              retrievalMemberRefFor({
                generationRef: generation.generationRef,
                sourceKind: payload.sourceKind,
                sourceReleaseRef: payload.sourceReleaseRef,
                sourceEntryId: payload.sourceEntryId,
                contentDigest: payload.contentDigest,
              }),
            ),
          )
      ) {
        return {
          kind: "failed",
          failure: factualFailure(
            "reconciliation",
            "SOURCE_FACT_DRIFT",
            "candidate-member-mismatch",
          ),
        };
      }
      const entry = entries.find(
        (candidate) =>
          candidate.sourceKind === payload.sourceKind &&
          candidate.sourceEntryId === payload.sourceEntryId &&
          candidate.sourceReleaseRef.reference.entityId ===
            payload.sourceReleaseRef.reference.entityId &&
          candidate.sourceReleaseRef.reference.versionId ===
            payload.sourceReleaseRef.reference.versionId,
      )?.entry;
      if (entry === undefined) {
        return {
          kind: "failed",
          failure: factualFailure("source-read", "SOURCE_FACT_DRIFT", "source-entry-missing"),
        };
      }
      if (
        retrievalMemberContentDigest(retrievalMemberText(payload.sourceKind, entry)) !==
        payload.contentDigest
      ) {
        return {
          kind: "failed",
          failure: factualFailure("reconciliation", "SOURCE_FACT_DRIFT", "content-digest-drift"),
        };
      }
      const denseRank = denseRanks.get(hit.pointId);
      const bm25Rank = bm25Ranks.get(hit.pointId);
      hits.push({
        rank: index + 1,
        memberRef: retrievalMemberRefFor({
          generationRef: hybrid.generationRef,
          sourceKind: payload.sourceKind,
          sourceReleaseRef: payload.sourceReleaseRef,
          sourceEntryId: payload.sourceEntryId,
          contentDigest: payload.contentDigest,
        }),
        sourceKind: payload.sourceKind,
        sourceReleaseRef: payload.sourceReleaseRef,
        sourceEntryId: payload.sourceEntryId,
        contentDigest: payload.contentDigest,
        evidenceSourceVersionRefs: [...entryEvidenceSourceVersions(entry)],
        ...(denseRank === undefined ? {} : { denseRank }),
        ...(bm25Rank === undefined ? {} : { bm25Rank }),
        denseContribution:
          denseRank === undefined
            ? 0
            : rrfContribution(policy.rrf.denseWeight, policy.rrf.k, denseRank),
        bm25Contribution:
          bm25Rank === undefined
            ? 0
            : rrfContribution(policy.rrf.bm25Weight, policy.rrf.k, bm25Rank),
        fusionScore: hit.score,
      });
    }
    return { kind: "succeeded", hits };
  }

  async #persistResult(
    query: HybridQuery,
    frozen: HybridRetrievalQueryInputV1 | HybridRetrievalQueryInputV2,
    generation: RetrievalGenerationV1 | RetrievalGenerationV2,
    hits: readonly HybridRetrievalHitV1[] | readonly HybridRetrievalHitV2[],
    requestDigest: string,
    lineage?: Awaited<ReturnType<SharedRetrievalFactReaderV2["readFrozenMembers"]>>,
    pools?: PoolSummary[],
  ): Promise<KnowledgeRetrievalResultV1> {
    const policy = frozen.policy;
    const knowledgeQueryResultRef: KnowledgeQueryResultRefV1 = {
      kind: "knowledge-query-result",
      reference: {
        entityId: `retrieval-query-result:${query.projectId}:${query.queryId}`,
        versionId: requestDigest,
      },
    };
    const completedAt = this.#now().toISOString();
    // 先按类型装配再运行期校验：两者不一致时在编译期就暴露，而不是等 parse 抛错。
    const commonPayload = {
      queryId: query.queryId,
      projectId: query.projectId,
      actorId: query.actorId,
      requestedAt: query.requestedAt,
      completedAt,
      refs: frozen.refs,
      collectionName: generation.collectionName,
      projectionCompatibilityRef: policy.projectionCompatibilityRef,
      policyRef: policy.policyRef,
      modelDeploymentRef: policy.modelDeploymentRef,
      embeddingDimensions: policy.dense.dimensions,
      // 结果记录 BM25 配置本身；向量名属于策略，不重复进入结果载荷。
      bm25: {
        model: policy.bm25.model,
        tokenizer: policy.bm25.tokenizer,
        language: policy.bm25.language,
        stemmer: policy.bm25.stemmer,
        stopwords: policy.bm25.stopwords,
      },
      rrf: policy.rrf,
      densePrefetchLimit: policy.densePrefetchLimit,
      bm25PrefetchLimit: policy.bm25PrefetchLimit,
      topK: policy.topK,
      authorizationScopeDigest: frozen.authorizationScopeDigest,
      authorizationContextRef: frozen.authorizationContextRef,
      hits: [...hits],
      scoreSemantics: HYBRID_RETRIEVAL_SCORE_SEMANTICS_V1,
      knowledgeQueryResultRef,
    };
    const payload =
      frozen.schemaVersion === "2"
        ? HybridRetrievalResultPayloadV2Schema.parse({
            ...commonPayload,
            schemaVersion: "2",
            generationRefs: frozen.generationRefs,
            visibleMembersRef: frozen.visibleMembersRef,
            ...(pools === undefined ? {} : { pools }),
            ...(policy.poolLimits
              ? {
                  poolLimits: policy.poolLimits,
                  topK: frozen.requestedPool
                    ? policy.poolLimits[frozen.requestedPool]
                    : policy.poolLimits.standard + policy.poolLimits.mechanism,
                }
              : {}),
            ...(frozen.requestedPool ? { requestedPool: frozen.requestedPool } : {}),
          })
        : generation.schemaVersion === "1"
          ? HybridRetrievalResultPayloadV1Schema.parse({
              ...commonPayload,
              schemaVersion: "1",
              evidenceBaseReleaseRef: frozen.evidenceBaseReleaseRef,
              memberReleaseRefs: generation.identity.memberReleaseRefs,
              generationRef: generation.generationRef,
            })
          : undefined;
    if (!payload) throw new TypeError("retrieval result schema mismatch");
    const blockerRef =
      frozen.schemaVersion === "1" ? frozen.evidenceBaseReleaseRef : frozen.visibleMembersRef;
    let artifactRef;
    try {
      const put = await this.#options.artifactStore.put(
        ArtifactPutCommandV1Schema.parse({
          schemaVersion: "1",
          commandId: `hybrid-retrieval-result-${query.projectId}-${query.queryId}`,
          idempotencyKey: `hybrid-retrieval-result:${query.projectId}:${query.queryId}`,
          projectId: query.projectId,
          actorId: query.actorId,
          issuedAt: completedAt,
          authorization: frozen.authorization,
          requiredAction: HYBRID_RETRIEVAL_ACTIONS_V1[0],
          artifactId: `hybrid-retrieval-result-${query.queryId}`,
          artifactKind: "content",
          purposeCode: "hybrid-retrieval-query-result",
          mediaType: "application/json",
          parentArtifactRefs: lineage
            ? [
                ...lineage.parentArtifactRefs,
                ...(frozen.schemaVersion === "2" ? [frozen.visibleMembersRef] : []),
              ]
            : [],
          evidenceReferences: [],
          ...(lineage?.materialAccessDecisions.length
            ? { materialAccessDecisions: lineage.materialAccessDecisions }
            : {}),
          additionalSpatialScopeRefs: [],
          additionalSourceAccessGrantRefs: [],
        }),
        (async function* () {
          yield Buffer.from(canonicalJson(payload), "utf8");
        })(),
      );
      artifactRef = put.artifactRef;
    } catch {
      return this.#fail(query, blockerRef, {
        stage: "result-persistence",
        code: "RESULT_PERSISTENCE_FAILED",
        detailCode: "result-artifact-put-failed",
        retryable: true,
        projectId: query.projectId,
        queryId: query.queryId,
        generationRef: generation.generationRef,
        occurredAt: this.#now().toISOString(),
      });
    }

    let registered;
    try {
      const registration = {
        projectId: query.projectId,
        queryId: query.queryId,
        requestDigest,
        policyRef: policy.policyRef,
        authorizationScopeDigest: frozen.authorizationScopeDigest,
        resultArtifactRef: artifactRef,
        knowledgeQueryResultRef,
        recordedAt: completedAt,
        actorRef: query.actorId,
        authorizationContextRef: frozen.authorizationContextRef,
      };
      registered =
        frozen.schemaVersion === "2"
          ? await this.#options.shared!.generationStore.registerQueryResult({
              ...registration,
              generationRefs: frozen.generationRefs,
            })
          : await this.#options.generationStore.registerQueryResult({
              ...registration,
              generationRef: generation.generationRef,
            });
    } catch {
      return this.#fail(query, blockerRef, {
        stage: "result-persistence",
        code: "RESULT_PERSISTENCE_FAILED",
        detailCode: "result-registration-failed",
        retryable: true,
        projectId: query.projectId,
        queryId: query.queryId,
        generationRef: generation.generationRef,
        occurredAt: this.#now().toISOString(),
      });
    }
    if (registered.kind === "idempotency-conflict") {
      return this.#fail(
        query,
        blockerRef,
        {
          stage: "result-persistence",
          code: "IDEMPOTENCY_CONFLICT",
          detailCode: "query-id-reused-with-different-payload",
          projectId: query.projectId,
          queryId: query.queryId,
          generationRef: generation.generationRef,
          occurredAt: this.#now().toISOString(),
        },
        {
          idempotencyKey: `hybrid-retrieval:${query.projectId}:${query.queryId}`,
          priorCommandId: `hybrid-retrieval:${query.projectId}:${query.queryId}`,
        },
      );
    }
    return { kind: "succeeded", result: { knowledgeQueryResultRef } };
  }
}
