/**
 * C37 D-20 / IP-04 / IP-05：把原 C20 `HybridRetrievalBuildQualityGateV1.evaluate` 输入
 * 接到真实测量上——正式代际、真实 Embedding、真实 Qdrant 三路查询。
 *
 * 硬边界：身份漂移、缺证据、拒权、超时与任一硬门失败都不能 ready；分数只由原
 * `evaluateRetrievalAcceptance` 判定，实际报告必须由宿主 `onReport` 耐久保存。
 * 门禁不含模拟分数、SQL 或自由联网路径。
 */
import { cpus } from "node:os";
import { randomUUID } from "node:crypto";
import { clearTimeout, setTimeout } from "node:timers";

import { PersistedDeploymentRetrievalDatasetSchema } from "../../../packages/adapters/dist/deployment/index.js";
import { VersionReferenceSchema } from "../../../packages/contracts/dist/index.js";
import {
  AuthorizationContextV1Schema,
  RetrievalPriorityPoolV1Schema,
} from "../../../packages/contracts/dist/ports/index.js";
import { MaterialAccessDecisionV1Schema } from "../../../packages/core/dist/access/index.js";
import { EmbeddingRequestV1Schema } from "../../../packages/core/dist/model/index.js";
import {
  canonicalJson,
  sha256CanonicalJson,
} from "../../../packages/core/dist/persistence/index.js";
import {
  authorizationScopeDigest,
  evaluateRetrievalAcceptance,
  HybridRetrievalAcceptancePolicyV1Schema,
  HybridRetrievalPolicyV1Schema,
  RetrievalGenerationV1Schema,
  RetrievalGenerationV2Schema,
  RetrievalGenerationRefV1Schema,
  RetrievalHybridQueryV1Schema,
  RetrievalHybridQueryV2Schema,
  RetrievalHybridQueryResultV2Schema,
  RetrievalIndexManifestV1Schema,
  RetrievalIndexManifestV2Schema,
  RetrievalReconciliationV1Schema,
  queryRetrievalPriorityPools,
  retrievalPriorityPools,
  retrievalQueryEmbeddingText,
} from "../../../packages/core/dist/retrieval/index.js";

const REQUIRED_CAPABILITY_V1 = "knowledge-modeling.retrieve";
const SYSTEM_NAMESPACE_V1 = "riskflow-system";
const PUBLIC_MATERIAL_CAPABILITIES_V1 = ["material-library.read", "material-library.maintain"];
const MAX_MATERIAL_ACCESS_DECISIONS_V1 = 256;
const PASSED_DETAIL_CODE_V1 = "acceptance-gates-passed";

/** 代际成员发布槽位与成员 sourceKind 的精确对应（与 C16 组合发布槽位同源）。 */
const MEMBER_RELEASE_SLOTS_V1 = Object.freeze({
  "risk-mechanism": "riskMechanismRef",
  "standard-library": "standardLibraryRef",
  "case-library": "caseLibraryRef",
});

// 门禁自身的资源上限：策略要求的预热+测量轮次超过上限即拒绝装配，绝不静默少测后放行。
const MAX_MEASURED_RUNS_V1 = 100;

class GateFailure extends Error {
  constructor(detailCode) {
    super(detailCode);
    this.name = "GateFailure";
    this.detailCode = detailCode;
  }
}

const fail = (detailCode) => {
  throw new GateFailure(detailCode);
};

const required = (value, name) => {
  if (value === undefined || value === null) {
    throw new TypeError(`DEPLOYMENT_QUALITY_GATE_DEPENDENCY_MISSING:${name}`);
  }
  return value;
};

const requiredMethod = (value, name, method) => {
  required(value, name);
  if (typeof value[method] !== "function") {
    throw new TypeError(`DEPLOYMENT_QUALITY_GATE_PORT_INVALID:${name}.${method}`);
  }
  return value;
};

const requiredFunction = (value, name) => {
  required(value, name);
  if (typeof value !== "function") {
    throw new TypeError(`DEPLOYMENT_QUALITY_GATE_PORT_INVALID:${name}`);
  }
  return value;
};

const requiredText = (value, name) => {
  if (typeof value !== "string" || value.length === 0) {
    throw new TypeError(`DEPLOYMENT_QUALITY_GATE_INPUT_INVALID:${name}`);
  }
  return value;
};

const sameVersionedRef = (left, right) =>
  left?.reference?.entityId === right?.reference?.entityId &&
  left?.reference?.versionId === right?.reference?.versionId;

const sameReference = (left, right) =>
  left?.entityId === right?.entityId && left?.versionId === right?.versionId;

const sameJson = (left, right) => canonicalJson(left) === canonicalJson(right);

const projectIdOfDataset = (dataset) =>
  dataset.schemaVersion === "1"
    ? dataset.projectId
    : dataset.ownerScope.kind === "system"
      ? SYSTEM_NAMESPACE_V1
      : dataset.ownerScope.projectId;

const memberBelongsToSourceV2 = (memberSource, rootSource) => {
  if (rootSource.kind === "knowledge") {
    return (
      memberSource.kind === "knowledge-entry" &&
      sameJson(memberSource.ownerScope, rootSource.ownerScope) &&
      sameVersionedRef(
        memberSource.sourceReleaseRef,
        rootSource.memberReleaseRefs[MEMBER_RELEASE_SLOTS_V1[memberSource.sourceKind]],
      )
    );
  }
  if (memberSource.kind !== "material-text") return false;
  const evidence = [memberSource.evidence, ...(memberSource.contextEvidence ?? [])];
  return (
    sameJson(memberSource.ownerScope, rootSource.ownerScope) &&
    memberSource.materialId === rootSource.materialId &&
    sameVersionedRef(memberSource.publicationRef, rootSource.publicationRef) &&
    evidence.every(
      (entry) =>
        sameVersionedRef(entry.originalRef, rootSource.originalRef) &&
        sameVersionedRef(entry.parseResultRef, rootSource.parseResultRef),
    )
  );
};

const memberKey = (sourceKind, sourceReleaseRef, sourceEntryId) =>
  [
    sourceKind,
    sourceReleaseRef.reference.entityId,
    sourceReleaseRef.reference.versionId,
    sourceEntryId,
  ].join("\u0000");

const mean = (values) => values.reduce((total, value) => total + value, 0) / values.length;

/** 最近秩 p95：样本数与实际采样一致，不做插值美化。 */
const nearestRankP95 = (values) => {
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.min(sorted.length - 1, Math.ceil(0.95 * sorted.length) - 1)];
};

const recallAtK = (retrieved, relevant, k) => {
  const top = new Set(retrieved.slice(0, k));
  return relevant.filter((pointId) => top.has(pointId)).length / relevant.length;
};

/**
 * 分级 NDCG：增益 `2^grade - 1`，理想序为本查询 grade 降序前 k 项。
 * 同一 pointId 在结果里重复出现只计一次，重复命中不得把增益累加到 1 以上。
 */
const ndcgAtK = (retrieved, gradeByPointId, k) => {
  const dcg = [...new Set(retrieved)].slice(0, k).reduce((total, pointId, index) => {
    const grade = gradeByPointId.get(pointId);
    return total + (grade === undefined ? 0 : (2 ** grade - 1) / Math.log2(index + 2));
  }, 0);
  const ideal = [...gradeByPointId.values()]
    .sort((left, right) => right - left)
    .slice(0, k)
    .reduce((total, grade, index) => total + (2 ** grade - 1) / Math.log2(index + 2), 0);
  return ideal === 0 ? 0 : dcg / ideal;
};

/** V1/V2 共用同一测量与阈值判定；这里只收窄端口调用差异，不改原质量算法。 */
const measureQueries = async ({
  queries,
  gradeByQuery,
  acceptancePolicy,
  embedQueryText,
  runQuery,
  leakageOf,
  reconciliation,
  recordQuery,
}) => {
  let authorizationLeakage = 0;
  const denseRecalls = [];
  const bm25Recalls = [];
  const rrfRecalls = [];
  const rrfNdcgs = [];
  const latencies = [];
  const measuredPaths = new Set();

  for (const [index, query] of queries.entries()) {
    const gradeByPointId = gradeByQuery[index];
    const relevantPointIds = [...gradeByPointId.keys()];
    const vector = await embedQueryText(query);
    const result = await runQuery(query.queryText, vector, query);
    authorizationLeakage += leakageOf(result);
    recordQuery?.(index, result);
    const densePointIds = result.denseRoute.map((hit) => hit.pointId);
    const bm25PointIds = result.bm25Route.map((hit) => hit.pointId);
    const fusedPointIds = result.fused.map((hit) => hit.pointId);
    denseRecalls.push(recallAtK(densePointIds, relevantPointIds, acceptancePolicy.topK));
    bm25Recalls.push(recallAtK(bm25PointIds, relevantPointIds, acceptancePolicy.topK));
    rrfRecalls.push(recallAtK(fusedPointIds, relevantPointIds, acceptancePolicy.topK));
    rrfNdcgs.push(ndcgAtK(fusedPointIds, gradeByPointId, acceptancePolicy.topK));
    const path = recordQuery ? query.referenceRequired : "legacy";
    if (measuredPaths.has(path)) continue;
    measuredPaths.add(path);
    // 每条实际消费路径各取首个探针，预热不计入样本。
    for (let run = 0; run < acceptancePolicy.warmupRuns + acceptancePolicy.measuredRuns; run += 1) {
      const probe = await runQuery(query.queryText, vector, query);
      authorizationLeakage += leakageOf(probe);
      if (run >= acceptancePolicy.warmupRuns) latencies.push(probe.fusedQueryDurationMs);
    }
  }

  return {
    denseRecallAt5: mean(denseRecalls),
    bm25RecallAt5: mean(bm25Recalls),
    rrfRecallAt5: mean(rrfRecalls),
    rrfNdcgAt5: mean(rrfNdcgs),
    reconciliationRatio: reconciliation.consistent ? 1 : 0,
    authorizationLeakage,
    qdrantQueryP95Ms: nearestRankP95(latencies),
    queryCount: queries.length,
    memberCount: reconciliation.checkedMemberCount,
    p95SampleCount: latencies.length,
  };
};

const environmentOf = (serviceVersion, containerRuntime) => {
  const cpuModel = cpus()[0]?.model;
  if (typeof serviceVersion !== "string" || serviceVersion.length === 0 || cpuModel === undefined) {
    fail("environment-unavailable");
  }
  return {
    nodeVersion: process.version,
    containerRuntime,
    qdrantServiceRef: serviceVersion,
    cpuModel,
    platform: `${process.platform}/${process.arch}`,
  };
};

/** 报告只暴露安全 detailCode：首个失败硬门标识，绝不回传异常文案或分数明细。 */
const detailCodeOf = (report) =>
  report.gates.find((gate) => !gate.passed)?.gateId ?? PASSED_DETAIL_CODE_V1;

/** 门禁失败一律是不通过：已知失败用其安全 detailCode，未知异常统一收口，不外泄内部信息。 */
const errorVerdict = (error) =>
  error instanceof GateFailure
    ? { passed: false, detailCode: error.detailCode }
    : { passed: false, detailCode: "quality-gate-measurement-failed" };

/**
 * C37 D-20：C20 构建门禁的部署组合。宿主注入精确数据集/验收策略目录与全部真实端口；
 * 测量超时即失败、报告必须经 `onReport` 耐久保存后才返回判定。
 */
export const createDeploymentBuildQualityGateV1 = (options) => {
  const datasets = required(options?.datasets, "datasets");
  if (!Array.isArray(datasets) || datasets.length === 0) {
    throw new TypeError("DEPLOYMENT_QUALITY_GATE_INPUT_INVALID:datasets");
  }
  const acceptancePolicies = required(options?.acceptancePolicies, "acceptancePolicies");
  if (!Array.isArray(acceptancePolicies) || acceptancePolicies.length === 0) {
    throw new TypeError("DEPLOYMENT_QUALITY_GATE_INPUT_INVALID:acceptancePolicies");
  }
  const generationStore = requiredMethod(
    options?.generationStore,
    "generationStore",
    "readGeneration",
  );
  const projection = requiredMethod(options?.projection, "projection", "queryHybrid");
  requiredMethod(options?.projection, "projection", "serviceVersion");
  const modelGateway = requiredMethod(options?.modelGateway, "modelGateway", "embed");
  const access = requiredMethod(options?.access, "access", "verifyDeploymentContext");
  const budgetPolicyRef = VersionReferenceSchema.parse(
    required(options?.budgetPolicyRef, "budgetPolicyRef"),
  );
  const timeoutMs = required(options?.timeoutMs, "timeoutMs");
  if (!Number.isInteger(timeoutMs) || timeoutMs <= 0) {
    throw new TypeError("DEPLOYMENT_QUALITY_GATE_INPUT_INVALID:timeoutMs");
  }
  const containerRuntime = requiredText(options?.containerRuntime, "containerRuntime");
  const onReport = requiredFunction(options?.onReport, "onReport");

  const parsedDatasets = datasets.map((dataset) =>
    PersistedDeploymentRetrievalDatasetSchema.parse(dataset),
  );
  const parsedAcceptancePolicies = acceptancePolicies.map((entry) => ({
    projectId: requiredText(entry?.projectId, "acceptancePolicies[].projectId"),
    policy: HybridRetrievalAcceptancePolicyV1Schema.parse(entry?.policy),
  }));
  const hasV2Dataset = parsedDatasets.some((dataset) => dataset.schemaVersion === "2");
  if (hasV2Dataset) requiredMethod(generationStore, "generationStore", "readExactGeneration");
  const shared =
    options?.shared === undefined
      ? undefined
      : {
          readBenchmark: requiredFunction(options.shared.readBenchmark, "shared.readBenchmark"),
          budgetPolicyRef:
            options.shared.budgetPolicyRef === undefined
              ? budgetPolicyRef
              : VersionReferenceSchema.parse(options.shared.budgetPolicyRef),
        };
  if (hasV2Dataset && shared === undefined) {
    throw new TypeError("DEPLOYMENT_QUALITY_GATE_DEPENDENCY_MISSING:shared.readBenchmark");
  }

  // 目录按精确键唯一：重复键说明宿主装配歧义，必须拒装而不是取首个命中。
  const uniqueByKey = (entries, keyOf, name) => {
    const seen = new Set();
    for (const entry of entries) {
      const key = keyOf(entry);
      if (seen.has(key)) throw new TypeError(`DEPLOYMENT_QUALITY_GATE_DUPLICATE_KEY:${name}`);
      seen.add(key);
    }
  };
  uniqueByKey(
    parsedDatasets,
    (dataset) =>
      `${projectIdOfDataset(dataset)}|${dataset.datasetRef.entityId}@${dataset.datasetRef.versionId}`,
    "datasets",
  );
  uniqueByKey(parsedAcceptancePolicies, (entry) => entry.projectId, "acceptancePolicies");
  for (const entry of parsedAcceptancePolicies) {
    if (entry.policy.warmupRuns + entry.policy.measuredRuns > MAX_MEASURED_RUNS_V1) {
      throw new TypeError("DEPLOYMENT_QUALITY_GATE_MEASURED_RUNS_EXCEEDED");
    }
  }

  const acceptanceFor = (projectId) =>
    parsedAcceptancePolicies.find((entry) => entry.projectId === projectId);

  const datasetFor = (projectId, acceptance) =>
    parsedDatasets.find(
      (dataset) =>
        projectIdOfDataset(dataset) === projectId &&
        sameReference(dataset.datasetRef, acceptance.policy.datasetRef),
    );

  /** 按代际读正式事实并逐项精确核对身份；任一漂移都不是本代证据。 */
  const verifyFormalIdentity = async (input, transactionContext) => {
    const projectId = requiredText(input?.projectId, "projectId");
    const generationRef = required(input?.generationRef, "generationRef");
    let policy;
    let manifest;
    let reconciliation;
    try {
      policy = HybridRetrievalPolicyV1Schema.parse(required(input?.policy, "policy"));
      manifest = RetrievalIndexManifestV1Schema.parse(required(input?.manifest, "manifest"));
      reconciliation = RetrievalReconciliationV1Schema.parse(
        required(input?.reconciliation, "reconciliation"),
      );
    } catch {
      fail("gate-input-schema-invalid");
    }

    const acceptance = acceptanceFor(projectId);
    if (acceptance === undefined) fail("acceptance-policy-not-found");
    if (!sameReference(policy.acceptancePolicyRef, acceptance.policy.acceptancePolicyRef)) {
      fail("acceptance-policy-ref-mismatch");
    }
    const dataset = datasetFor(projectId, acceptance);
    if (dataset === undefined) fail("retrieval-dataset-not-found");
    if (dataset.schemaVersion !== "1") fail("retrieval-dataset-version-mismatch");

    let read;
    try {
      read = await generationStore.readGeneration(generationRef, transactionContext);
    } catch {
      fail("generation-read-failed");
    }
    if (read === undefined || read === null) fail("generation-not-found");
    let generation;
    try {
      generation = RetrievalGenerationV1Schema.parse(read);
    } catch {
      fail("generation-schema-invalid");
    }

    if (!sameVersionedRef(generation.generationRef, generationRef)) fail("generation-ref-mismatch");
    if (generation.identity.projectId !== projectId) fail("generation-project-mismatch");
    if (!sameReference(generation.identity.policyRef, policy.policyRef)) {
      fail("generation-policy-mismatch");
    }
    if (!sameReference(generation.identity.modelDeploymentRef, policy.modelDeploymentRef)) {
      fail("generation-model-mismatch");
    }
    if (
      !sameVersionedRef(dataset.evidenceBaseReleaseRef, generation.identity.evidenceBaseReleaseRef)
    ) {
      fail("evidence-base-mismatch");
    }
    if (manifest.projectId !== projectId) fail("manifest-project-mismatch");
    if (!sameVersionedRef(manifest.generationRef, generationRef))
      fail("manifest-generation-mismatch");
    if (!sameReference(manifest.policyRef, policy.policyRef)) fail("manifest-policy-mismatch");
    if (!sameReference(manifest.modelDeploymentRef, policy.modelDeploymentRef)) {
      fail("manifest-model-mismatch");
    }
    if (
      !sameReference(
        manifest.projectionCompatibilityRef,
        generation.identity.projectionCompatibilityRef,
      )
    ) {
      fail("manifest-projection-compatibility-mismatch");
    }
    if (manifest.membersSha256 !== generation.manifestSha256) fail("manifest-digest-mismatch");
    if (generation.expectedMemberCount !== manifest.members.length) {
      fail("manifest-member-count-mismatch");
    }
    if (
      manifest.members.some(
        (member) => member.authorizationScopeDigest !== generation.authorizationScopeDigest,
      )
    ) {
      fail("member-scope-digest-mismatch");
    }

    const pointIdByMemberKey = new Map();
    const memberByPointId = new Map();
    for (const member of manifest.members) {
      const key = memberKey(member.sourceKind, member.sourceReleaseRef, member.sourceEntryId);
      if (pointIdByMemberKey.has(key)) fail("duplicate-member-identity");
      // 成员发布引用必须与代际按 sourceKind 登记的槽位精确一致，否则不是本代成员事实。
      const slotRef =
        generation.identity.memberReleaseRefs[MEMBER_RELEASE_SLOTS_V1[member.sourceKind]];
      if (!sameVersionedRef(slotRef, member.sourceReleaseRef)) fail("member-release-mismatch");
      if (memberByPointId.has(member.pointId)) fail("duplicate-member-point-id");
      pointIdByMemberKey.set(key, member.pointId);
      memberByPointId.set(member.pointId, member);
    }

    return {
      projectId,
      generationRef,
      policy,
      acceptancePolicy: acceptance.policy,
      dataset,
      manifest,
      reconciliation,
      generation,
      pointIdByMemberKey,
      memberByPointId,
      /** 双路召回前按同一份已批准本代清单收窄可见范围（D-05）；探针与指标查询共用该范围。 */
      visiblePointIds: [...memberByPointId.keys()],
    };
  };

  /** V2 本代事实与固定基准分开验证；缓存命中前也必须完整重做本函数。 */
  const verifyV2Generation = async (input, transactionContext) => {
    const projectId = requiredText(input?.projectId, "projectId");
    const generationRef = required(input?.generationRef, "generationRef");
    let policy;
    let manifest;
    let reconciliation;
    try {
      policy = HybridRetrievalPolicyV1Schema.parse(required(input?.policy, "policy"));
      manifest = RetrievalIndexManifestV2Schema.parse(required(input?.manifest, "manifest"));
      reconciliation = RetrievalReconciliationV1Schema.parse(
        required(input?.reconciliation, "reconciliation"),
      );
      RetrievalGenerationRefV1Schema.parse(generationRef);
    } catch {
      fail("gate-input-schema-invalid");
    }

    const acceptance = acceptanceFor(projectId);
    if (acceptance === undefined) fail("acceptance-policy-not-found");
    if (!sameReference(policy.acceptancePolicyRef, acceptance.policy.acceptancePolicyRef)) {
      fail("acceptance-policy-ref-mismatch");
    }
    const dataset = datasetFor(projectId, acceptance);
    if (dataset === undefined) fail("retrieval-dataset-not-found");
    if (dataset.schemaVersion !== "2") fail("retrieval-dataset-version-mismatch");

    let read;
    try {
      read = await generationStore.readExactGeneration(generationRef, transactionContext);
    } catch {
      fail("generation-read-failed");
    }
    if (read === undefined || read === null) fail("generation-not-found");
    let generation;
    try {
      generation = RetrievalGenerationV2Schema.parse(read);
    } catch {
      fail("generation-schema-invalid");
    }

    if (!sameVersionedRef(generation.generationRef, generationRef)) fail("generation-ref-mismatch");
    const sourceProjectId =
      generation.identity.source.ownerScope.kind === "system"
        ? SYSTEM_NAMESPACE_V1
        : generation.identity.source.ownerScope.projectId;
    if (sourceProjectId !== projectId) fail("generation-project-mismatch");
    if (!sameReference(generation.identity.policyRef, policy.policyRef)) {
      fail("generation-policy-mismatch");
    }
    if (!sameReference(generation.identity.modelDeploymentRef, policy.modelDeploymentRef)) {
      fail("generation-model-mismatch");
    }
    if (
      !sameReference(
        generation.identity.projectionCompatibilityRef,
        policy.projectionCompatibilityRef,
      )
    ) {
      fail("generation-projection-compatibility-mismatch");
    }
    if (!sameVersionedRef(manifest.generationRef, generationRef)) {
      fail("manifest-generation-mismatch");
    }
    if (!sameReference(manifest.policyRef, policy.policyRef)) fail("manifest-policy-mismatch");
    if (!sameReference(manifest.modelDeploymentRef, policy.modelDeploymentRef)) {
      fail("manifest-model-mismatch");
    }
    if (
      !sameReference(
        manifest.projectionCompatibilityRef,
        generation.identity.projectionCompatibilityRef,
      )
    ) {
      fail("manifest-projection-compatibility-mismatch");
    }
    if (!sameJson(manifest.source, generation.identity.source)) fail("manifest-source-mismatch");
    if (manifest.membersSha256 !== sha256CanonicalJson(manifest.members)) {
      fail("manifest-digest-mismatch");
    }
    if (manifest.membersSha256 !== generation.manifestSha256) fail("manifest-digest-mismatch");
    if (generation.expectedMemberCount !== manifest.members.length) {
      fail("manifest-member-count-mismatch");
    }
    if (
      manifest.members.some(
        (member) => member.authorizationScopeDigest !== generation.authorizationScopeDigest,
      )
    ) {
      fail("member-scope-digest-mismatch");
    }
    const pointIds = new Set();
    for (const member of manifest.members) {
      if (pointIds.has(member.pointId)) fail("duplicate-member-point-id");
      if (!memberBelongsToSourceV2(member.source, manifest.source)) {
        fail("member-source-mismatch");
      }
      pointIds.add(member.pointId);
    }
    if (
      !reconciliation.consistent ||
      reconciliation.differences.length > 0 ||
      reconciliation.checkedMemberCount !== manifest.members.length
    ) {
      fail("reconciliation-mismatch");
    }

    return {
      projectId,
      generationRef,
      policy,
      acceptancePolicy: acceptance.policy,
      dataset,
      manifest,
      reconciliation,
      generation,
      collectionName: generation.collectionName,
    };
  };

  /** 真实三路测量：查询文本真实 Embedding，逐查询真实查询Hybrid，另有预热后 p95 采样。 */
  const measure = async (context, signal) => {
    const {
      projectId,
      generationRef,
      policy,
      acceptancePolicy,
      dataset,
      reconciliation,
      generation,
      pointIdByMemberKey,
      memberByPointId,
      visiblePointIds,
    } = context;
    const queries = dataset.queries;
    // 全部查询的相关性先按本清单核对：映射不到的成员必须在任何 Embedding 之前失败。
    const gradeByQuery = queries.map((query) => {
      const gradeByPointId = new Map();
      for (const entry of query.relevance) {
        const pointId = pointIdByMemberKey.get(
          memberKey(entry.sourceKind, entry.sourceReleaseRef, entry.sourceEntryId),
        );
        if (pointId === undefined) fail("relevance-member-unmapped");
        // 同一 pointId 只保留最高 grade，重复标注不得把增益累加。
        gradeByPointId.set(pointId, Math.max(gradeByPointId.get(pointId) ?? 0, entry.grade));
      }
      return gradeByPointId;
    });

    /** 任一命中必须与本清单成员完全对应：融合载荷逐项核对，两条单路的未知 pointId 同样算泄漏。 */
    const leakageOf = (result) => {
      let leaked = 0;
      for (const hit of result.fused) {
        const member = memberByPointId.get(hit.pointId);
        const payload = hit.payload;
        if (
          member === undefined ||
          payload === undefined ||
          payload.projectId !== projectId ||
          !sameVersionedRef(payload.generationRef, generationRef) ||
          payload.authorizationScopeDigest !== generation.authorizationScopeDigest ||
          payload.sourceKind !== member.sourceKind ||
          !sameVersionedRef(payload.sourceReleaseRef, member.sourceReleaseRef) ||
          payload.sourceEntryId !== member.sourceEntryId ||
          payload.contentDigest !== member.contentDigest
        ) {
          leaked += 1;
        }
      }
      for (const route of [result.denseRoute, result.bm25Route]) {
        leaked += route.filter((hit) => !memberByPointId.has(hit.pointId)).length;
      }
      return leaked;
    };
    const deadlineEpoch = Date.now() + timeoutMs;
    const stopIfAborted = () => {
      if (signal.aborted) fail("quality-gate-deadline-exceeded");
    };

    /** 每次 Embedding 都按代际登记的授权引用、创建者与 retrieve 能力复验当前权限。 */
    const verifiedAuthorization = async () => {
      let decision;
      try {
        decision = await access.verifyDeploymentContext({
          authorizationContextRef: generation.authorizationContextRef,
          projectId,
          actorId: generation.createdBy,
          requiredCapability: REQUIRED_CAPABILITY_V1,
          requestedSpatialScopeRefs: [],
          requestedSourceVersionRefs: [],
          requestedAt: new Date().toISOString(),
        });
      } catch {
        fail("authorization-rejected");
      }
      const authorization = decision?.context;
      if (authorization === undefined) fail("authorization-context-missing");
      if (!authorization.grantedCapabilities.includes(REQUIRED_CAPABILITY_V1)) {
        fail("authorization-capability-missing");
      }
      if (authorizationScopeDigest(authorization) !== generation.authorizationScopeDigest) {
        fail("authorization-scope-digest-mismatch");
      }
      return authorization;
    };

    const embedQueryText = async (query) => {
      stopIfAborted();
      const authorization = await verifiedAuthorization();
      stopIfAborted();
      const issuedAt = new Date().toISOString();
      const invocationId = `deployment-quality-gate-embed:${projectId}:${query.queryId}:${randomUUID()}`;
      const request = EmbeddingRequestV1Schema.parse({
        schemaVersion: "1",
        invocationId,
        idempotencyKey: invocationId,
        issuedAt,
        projectId,
        actorId: generation.createdBy,
        authorization,
        requiredCapability: REQUIRED_CAPABILITY_V1,
        modelDeploymentRef: policy.modelDeploymentRef,
        budgetPolicyRef,
        deadlineAt: new Date(
          Math.min(deadlineEpoch, Date.parse(issuedAt) + policy.embeddingTimeoutMs),
        ).toISOString(),
        parentArtifactRefs: [],
        evidenceReferences: [],
        // 与正式检索共用同一渲染：指令只作用于查询 Embedding，BM25 查询仍用原文本。
        texts: [retrievalQueryEmbeddingText(query.queryText, policy)],
        maxInputBytes: policy.memberByteLimit,
        maxBatchItems: 1,
      });
      let embedding;
      try {
        embedding = await modelGateway.embed(request, signal);
      } catch {
        fail(signal.aborted ? "quality-gate-deadline-exceeded" : "query-embedding-failed");
      }
      stopIfAborted();
      const vector = embedding.vectors[0];
      if (
        !sameReference(embedding.modelDeploymentRef, policy.modelDeploymentRef) ||
        embedding.dimensions !== policy.dense.dimensions ||
        vector === undefined ||
        vector.length !== policy.dense.dimensions
      ) {
        fail("embedding-identity-mismatch");
      }
      return [...vector];
    };

    // Qdrant 端口当前无 signal 参数：已开始的请求在原请求超时内自行 settle，
    // 总截止后的结果一律丢弃，不进计数器也不得当成成功。
    const runQuery = async (queryText, vector) => {
      stopIfAborted();
      let result;
      try {
        result = await projection.queryHybrid(
          RetrievalHybridQueryV1Schema.parse({
            collectionName: generation.collectionName,
            generationRef,
            queryDenseVector: vector,
            queryText,
            policy,
            filter: {
              projectId,
              generationRef,
              authorizationScopeDigest: generation.authorizationScopeDigest,
              visiblePointIds: [...visiblePointIds],
            },
          }),
        );
      } catch {
        fail(signal.aborted ? "quality-gate-deadline-exceeded" : "projection-query-failed");
      }
      stopIfAborted();
      if (
        !sameVersionedRef(result.generationRef, generationRef) ||
        result.collectionName !== generation.collectionName
      ) {
        fail("query-result-identity-mismatch");
      }
      if (
        result.denseRoute.length === 0 ||
        result.bm25Route.length === 0 ||
        result.fused.length === 0
      ) {
        fail("query-route-empty");
      }
      return result;
    };

    const metrics = await measureQueries({
      queries,
      gradeByQuery,
      acceptancePolicy,
      embedQueryText,
      runQuery,
      leakageOf,
      reconciliation,
    });

    const service = await projection.serviceVersion();
    const environment = environmentOf(service?.version, containerRuntime);

    return {
      policy: acceptancePolicy,
      measurements: {
        ...metrics,
        environment,
        measuredAt: new Date().toISOString(),
      },
    };
  };

  /** 固定基准只消费宿主从真实来源重建并 inspect 的清单；未就绪或证据不成立直接失败。 */
  const verifyBenchmark = async (context, input, transactionContext, signal) => {
    let raw;
    try {
      raw = await shared.readBenchmark({
        dataset: context.dataset,
        policy: context.policy,
        input,
        transactionContext,
        signal,
      });
    } catch (error) {
      if (error?.message === "DEPLOYMENT_BENCHMARK_NOT_READY") fail("benchmark-not-ready");
      if (error?.message === "DEPLOYMENT_BENCHMARK_SOURCE_DRIFT") {
        fail("benchmark-source-mismatch");
      }
      fail("benchmark-read-failed");
    }

    if (
      !Array.isArray(raw?.generationRefs) ||
      !Array.isArray(raw?.manifests) ||
      !Array.isArray(raw?.materialAccessDecisions) ||
      !Array.isArray(raw?.parentArtifactRefs) ||
      raw.generationRefs.length === 0 ||
      raw.generationRefs.length !== raw.manifests.length
    ) {
      fail("benchmark-result-invalid");
    }

    let authorization;
    let materialAccessDecisions;
    let generationRefs;
    let manifests;
    try {
      authorization = AuthorizationContextV1Schema.parse(raw.authorization);
      materialAccessDecisions = raw.materialAccessDecisions.map((decision) =>
        MaterialAccessDecisionV1Schema.parse(decision),
      );
      generationRefs = raw.generationRefs.map((ref) => RetrievalGenerationRefV1Schema.parse(ref));
      manifests = raw.manifests.map((manifest) => RetrievalIndexManifestV2Schema.parse(manifest));
    } catch {
      fail("benchmark-result-invalid");
    }
    if (authorization.projectId !== context.projectId) fail("benchmark-authorization-mismatch");
    if (generationRefs.length > context.policy.memberLimit) {
      fail("benchmark-generation-limit-exceeded");
    }
    if (materialAccessDecisions.length > MAX_MATERIAL_ACCESS_DECISIONS_V1) {
      fail("benchmark-material-decision-limit-exceeded");
    }

    const datasetSources = new Map(
      context.dataset.sources.map((source) => [canonicalJson(source), source]),
    );
    const manifestByGeneration = new Map();
    for (const manifest of manifests) {
      const generationKey = canonicalJson(manifest.generationRef);
      if (manifestByGeneration.has(generationKey)) fail("benchmark-duplicate-generation");
      manifestByGeneration.set(generationKey, manifest);
    }
    if (manifestByGeneration.size !== generationRefs.length) fail("benchmark-result-invalid");

    const seenGenerations = new Set();
    const seenSources = new Set();
    const memberByPointId = new Map();
    let manifestMemberCount = 0;
    if (manifests.length !== context.dataset.sources.length) fail("benchmark-source-mismatch");
    for (const generationRef of generationRefs) {
      const generationKey = canonicalJson(generationRef);
      if (seenGenerations.has(generationKey)) fail("benchmark-duplicate-generation");
      seenGenerations.add(generationKey);
      const manifest = manifestByGeneration.get(generationKey);
      if (manifest === undefined) fail("benchmark-manifest-missing");
      const sourceKey = canonicalJson(manifest.source);
      if (!datasetSources.has(sourceKey)) fail("benchmark-source-mismatch");
      if (seenSources.has(sourceKey)) fail("benchmark-source-duplicate");
      seenSources.add(sourceKey);
      if (!sameReference(manifest.policyRef, context.policy.policyRef)) {
        fail("benchmark-policy-mismatch");
      }
      if (!sameReference(manifest.modelDeploymentRef, context.policy.modelDeploymentRef)) {
        fail("benchmark-model-mismatch");
      }
      if (
        !sameReference(
          manifest.projectionCompatibilityRef,
          context.policy.projectionCompatibilityRef,
        )
      ) {
        fail("benchmark-projection-compatibility-mismatch");
      }
      if (manifest.membersSha256 !== sha256CanonicalJson(manifest.members)) {
        fail("benchmark-manifest-digest-mismatch");
      }
      manifestMemberCount += manifest.members.length;
      if (manifestMemberCount > context.policy.memberLimit) {
        fail("benchmark-member-limit-exceeded");
      }
      for (const member of manifest.members) {
        if (!memberBelongsToSourceV2(member.source, manifest.source)) {
          fail("benchmark-member-source-mismatch");
        }
        if (memberByPointId.has(member.pointId)) fail("benchmark-duplicate-member-point-id");
        memberByPointId.set(member.pointId, {
          member,
          generationRef,
          authorizationScopeDigest: member.authorizationScopeDigest,
        });
      }
    }
    if (seenSources.size !== datasetSources.size) fail("benchmark-source-mismatch");

    const publicMaterialIds = context.dataset.sources
      .filter((source) => source.kind === "published-material")
      .map((source) => source.materialId);
    let requiredCapability = REQUIRED_CAPABILITY_V1;
    if (context.dataset.ownerScope.kind === "system" && publicMaterialIds.length > 0) {
      const rootDecision = materialAccessDecisions.find(
        (decision) =>
          PUBLIC_MATERIAL_CAPABILITIES_V1.includes(decision.capability) &&
          authorization.grantedCapabilities.includes(decision.capability) &&
          decision.context.actorId === authorization.actorId &&
          decision.context.projectId === authorization.projectId &&
          sameJson(
            decision.context.authorizationContextRef,
            authorization.authorizationContextRef,
          ) &&
          decision.ownerScope.kind === "system" &&
          publicMaterialIds.every((materialId) => decision.materialIds.includes(materialId)),
      );
      if (rootDecision === undefined) fail("benchmark-material-decision-mismatch");
      requiredCapability = rootDecision.capability;
    } else if (!authorization.grantedCapabilities.includes(requiredCapability)) {
      fail("benchmark-authorization-mismatch");
    }

    const visiblePointIds = [...memberByPointId.keys()].sort();
    return {
      ...context,
      generationRefs,
      manifests,
      authorization,
      materialAccessDecisions,
      parentArtifactRefs: raw.parentArtifactRefs,
      requiredCapability,
      collectionName: context.collectionName,
      memberByPointId,
      visiblePointIds,
      visibleMembersDigest: sha256CanonicalJson(visiblePointIds),
    };
  };

  /** V2 测量只在固定基准成员上执行；本代完整性已由调用前验证单独闭环。 */
  const measureV2 = async (context, signal) => {
    const {
      policy,
      acceptancePolicy,
      dataset,
      reconciliation,
      generationRefs,
      collectionName,
      authorization,
      materialAccessDecisions,
      parentArtifactRefs,
      requiredCapability,
      memberByPointId,
      visiblePointIds,
      visibleMembersDigest,
    } = context;
    const memberPools =
      policy.rankingMode === "priority-pools"
        ? retrievalPriorityPools([...memberByPointId.values()].map(({ member }) => member))
        : undefined;
    const queries = dataset.queries;
    const limits = policy.poolLimits;
    if (
      limits &&
      (queries.some((query) => query.referenceRequired === undefined) ||
        !queries.some((query) => query.referenceRequired === true) ||
        !queries.some((query) => query.referenceRequired === false))
    )
      fail("priority-pool-benchmark-needs-both-query-paths");
    const pointIdBySource = new Map(
      [...memberByPointId.values()].map(({ member }) => [
        canonicalJson(member.source),
        member.pointId,
      ]),
    );
    const gradeByQuery = queries.map((query) => {
      const gradeByPointId = new Map();
      for (const entry of query.relevance) {
        const pointId = pointIdBySource.get(canonicalJson(entry.source));
        if (pointId === undefined) fail("relevance-member-unmapped");
        gradeByPointId.set(pointId, Math.max(gradeByPointId.get(pointId) ?? 0, entry.grade));
      }
      return gradeByPointId;
    });
    const requiredByQuery = queries.map((query) =>
      query.relevance
        .filter((entry) => entry.required)
        .map((entry) => pointIdBySource.get(canonicalJson(entry.source))),
    );
    const metricsByPool = new Map(
      RetrievalPriorityPoolV1Schema.options.map((pool) => [
        pool,
        {
          dense: [],
          bm25: [],
          fused: [],
          ndcg: [],
          covered: [],
        },
      ]),
    );
    if (limits)
      for (const [index, query] of queries.entries()) {
        const required = requiredByQuery[index].map((pointId) => memberPools.get(pointId));
        if (
          !required.some((pool) => pool === "standard" || pool === "mechanism") ||
          required.includes("reference") !== query.referenceRequired
        )
          fail("priority-pool-benchmark-required-evidence-invalid");
      }
    const recordQuery = (index, result) => {
      for (const [pool, samples] of metricsByPool) {
        if (pool === "reference" && !queries[index].referenceRequired) continue;
        const grades = new Map(
          [...gradeByQuery[index]].filter(([id]) => memberPools.get(id) === pool),
        );
        if (!grades.size) continue;
        const ids = (hits) =>
          hits.filter((hit) => memberPools.get(hit.pointId) === pool).map((hit) => hit.pointId);
        const relevant = [...grades.keys()];
        const topK = limits[pool];
        const fused = ids(result.fused);
        samples.dense.push(recallAtK(ids(result.denseRoute), relevant, topK));
        samples.bm25.push(recallAtK(ids(result.bm25Route), relevant, topK));
        samples.fused.push(recallAtK(fused, relevant, topK));
        samples.ndcg.push(ndcgAtK(fused, grades, topK));
        const required = requiredByQuery[index].filter((id) => memberPools.get(id) === pool);
        if (required.length)
          samples.covered.push(Number(required.every((id) => fused.includes(id))));
      }
    };

    const leakageOf = (result) => {
      let leaked = 0;
      for (const hit of result.fused) {
        const expected = memberByPointId.get(hit.pointId);
        const payload = hit.payload;
        if (
          expected === undefined ||
          payload.schemaVersion !== "2" ||
          !sameVersionedRef(payload.generationRef, expected.generationRef) ||
          payload.authorizationScopeDigest !== expected.authorizationScopeDigest ||
          !sameJson(payload.source, expected.member.source) ||
          payload.contentDigest !== expected.member.contentDigest
        ) {
          leaked += 1;
        }
      }
      for (const route of [result.denseRoute, result.bm25Route]) {
        leaked += route.filter((hit) => !memberByPointId.has(hit.pointId)).length;
      }
      return leaked;
    };
    const deadlineEpoch = Date.now() + timeoutMs;
    const stopIfAborted = () => {
      if (signal.aborted) fail("quality-gate-deadline-exceeded");
    };

    const embedQueryText = async (query) => {
      stopIfAborted();
      const issuedAt = new Date().toISOString();
      const invocationId = `deployment-quality-gate-v2-embed:${context.projectId}:${query.queryId}:${randomUUID()}`;
      const request = EmbeddingRequestV1Schema.parse({
        schemaVersion: "1",
        invocationId,
        idempotencyKey: invocationId,
        issuedAt,
        projectId: authorization.projectId,
        actorId: authorization.actorId,
        authorization,
        requiredCapability,
        modelDeploymentRef: policy.modelDeploymentRef,
        budgetPolicyRef:
          dataset.ownerScope.kind === "system" ? shared.budgetPolicyRef : budgetPolicyRef,
        deadlineAt: new Date(
          Math.min(deadlineEpoch, Date.parse(issuedAt) + policy.embeddingTimeoutMs),
        ).toISOString(),
        parentArtifactRefs,
        evidenceReferences: [],
        ...(materialAccessDecisions.length === 0 ? {} : { materialAccessDecisions }),
        texts: [retrievalQueryEmbeddingText(query.queryText, policy)],
        maxInputBytes: policy.memberByteLimit,
        maxBatchItems: 1,
      });
      let embedding;
      try {
        embedding = await modelGateway.embed(request, signal);
      } catch {
        fail(signal.aborted ? "quality-gate-deadline-exceeded" : "query-embedding-failed");
      }
      stopIfAborted();
      const vector = embedding.vectors[0];
      if (
        !sameReference(embedding.modelDeploymentRef, policy.modelDeploymentRef) ||
        embedding.dimensions !== policy.dense.dimensions ||
        vector === undefined ||
        vector.length !== policy.dense.dimensions
      ) {
        fail("embedding-identity-mismatch");
      }
      return [...vector];
    };

    const runQuery = async (queryText, vector, query) => {
      stopIfAborted();
      let result;
      try {
        const input = RetrievalHybridQueryV2Schema.parse({
          collectionName,
          generationRefs,
          queryDenseVector: vector,
          queryText,
          policy,
          filter: {
            projectId: context.projectId,
            generationRefs,
            authorizationScopeDigest: visibleMembersDigest,
            visiblePointIds: [...visiblePointIds],
          },
        });
        result = memberPools
          ? (await queryRetrievalPriorityPools(projection, input, memberPools)).result
          : RetrievalHybridQueryResultV2Schema.parse(await projection.queryHybrid(input));
        if (limits && query.referenceRequired) {
          stopIfAborted();
          const { result: reference } = await queryRetrievalPriorityPools(
            projection,
            input,
            memberPools,
            "reference",
          );
          result = {
            ...result,
            denseRoute: [...result.denseRoute, ...reference.denseRoute],
            bm25Route: [...result.bm25Route, ...reference.bm25Route],
            fused: [...result.fused, ...reference.fused],
            fusedQueryDurationMs: result.fusedQueryDurationMs + reference.fusedQueryDurationMs,
          };
        }
      } catch {
        fail(signal.aborted ? "quality-gate-deadline-exceeded" : "projection-query-failed");
      }
      stopIfAborted();
      if (
        result.collectionName !== collectionName ||
        !sameJson(result.generationRefs, generationRefs)
      ) {
        fail("query-result-identity-mismatch");
      }
      if (
        !memberPools &&
        (result.denseRoute.length === 0 ||
          result.bm25Route.length === 0 ||
          result.fused.length === 0)
      ) {
        fail("query-route-empty");
      }
      return result;
    };

    const metrics = await measureQueries({
      queries,
      gradeByQuery,
      acceptancePolicy,
      embedQueryText,
      runQuery,
      leakageOf,
      reconciliation,
      ...(limits ? { recordQuery } : {}),
    });
    const poolMeasurements = limits
      ? [...metricsByPool].map(([pool, samples]) => {
          if (!samples.covered.length) fail("priority-pool-benchmark-unlabeled-pool");
          return {
            pool,
            topK: limits[pool],
            metrics: {
              queryCount: samples.fused.length,
              denseRecallAt5: mean(samples.dense),
              bm25RecallAt5: mean(samples.bm25),
              rrfRecallAt5: mean(samples.fused),
              rrfNdcgAt5: mean(samples.ndcg),
            },
            requiredCoverage: mean(samples.covered),
            requiredQueryCount: samples.covered.length,
          };
        })
      : undefined;
    const environment = environmentOf(context.serviceVersion, containerRuntime);
    return {
      policy: acceptancePolicy,
      ...(poolMeasurements ? { poolMeasurements } : {}),
      measurements: {
        ...metrics,
        environment,
        measuredAt: new Date().toISOString(),
      },
    };
  };

  const passedReportKeys = new Set();

  return {
    async evaluate(input, transactionContext) {
      const controller = new AbortController();
      // 总界覆盖整个 evaluate：读取代际、身份核对、真实测量与报告保存都在同一个截止内，
      // 迟到的成功不成立——已开始的动作自行 settle，但绝不能把超时判成通过。
      const run = (async () => {
        const selectedAcceptance =
          typeof input?.projectId === "string" ? acceptanceFor(input.projectId) : undefined;
        const selectedDataset =
          selectedAcceptance === undefined
            ? undefined
            : datasetFor(input.projectId, selectedAcceptance);
        const isV2 = selectedDataset?.schemaVersion === "2";
        const context = isV2
          ? await verifyV2Generation(input, transactionContext)
          : await verifyFormalIdentity(input, transactionContext);
        let benchmark;
        let cacheKey;
        if (isV2) {
          benchmark = await verifyBenchmark(context, input, transactionContext, controller.signal);
          let serviceVersion;
          try {
            serviceVersion = (await projection.serviceVersion()).version;
          } catch {
            fail("environment-unavailable");
          }
          if (typeof serviceVersion !== "string" || serviceVersion.length === 0) {
            fail("environment-unavailable");
          }
          benchmark = { ...benchmark, serviceVersion };
          cacheKey = sha256CanonicalJson({
            datasetRef: benchmark.dataset.datasetRef,
            policyRef: benchmark.policy.policyRef,
            modelDeploymentRef: benchmark.policy.modelDeploymentRef,
            projectionCompatibilityRef: benchmark.policy.projectionCompatibilityRef,
            collectionName: benchmark.collectionName,
            generationRefs: benchmark.generationRefs,
            serviceVersion,
          });
          if (passedReportKeys.has(cacheKey)) {
            return { passed: true, detailCode: PASSED_DETAIL_CODE_V1 };
          }
        }
        const measured = isV2
          ? await measureV2(benchmark, controller.signal)
          : await measure(context, controller.signal);
        const report = evaluateRetrievalAcceptance({
          policy: measured.policy,
          measurements: measured.measurements,
          ...(measured.poolMeasurements ? { poolMeasurements: measured.poolMeasurements } : {}),
        });
        const qualityContext = isV2
          ? {
              schemaVersion: "2",
              datasetRef: benchmark.dataset.datasetRef,
              policyRef: benchmark.policy.policyRef,
              modelDeploymentRef: benchmark.policy.modelDeploymentRef,
              projectionCompatibilityRef: benchmark.policy.projectionCompatibilityRef,
              collectionName: benchmark.collectionName,
              generationRefs: benchmark.generationRefs,
              serviceVersion: benchmark.serviceVersion,
            }
          : undefined;
        try {
          if (qualityContext === undefined) await onReport(report);
          else await onReport(report, qualityContext);
        } catch {
          fail("quality-gate-report-not-saved");
        }
        if (isV2 && !controller.signal.aborted && report.overall === "passed") {
          passedReportKeys.add(cacheKey);
        }
        return { passed: report.overall === "passed", detailCode: detailCodeOf(report) };
      })().then(
        (value) => ({ kind: "done", value }),
        (error) => ({ kind: "failed", error }),
      );
      let timer;
      const deadline = new Promise((resolve) => {
        timer = setTimeout(() => resolve({ kind: "deadline" }), timeoutMs);
      });
      const outcome = await Promise.race([run, deadline]);
      clearTimeout(timer);
      if (outcome.kind === "deadline") {
        controller.abort();
        return { passed: false, detailCode: "quality-gate-deadline-exceeded" };
      }
      if (outcome.kind === "failed") {
        return errorVerdict(outcome.error);
      }
      return outcome.value;
    },
  };
};
