/**
 * 工程数据已登记查询的结果再读取（IP-05／IP-13，design D-11 R2）。
 *
 * 登记仍由工程数据侧拥有方写入（不改变既有查询登记语义），取结果统一由
 * `projection.result-read` 承载：本模块按登记引用的既有固定前缀分派到拥有方解析器，
 * 复验当前调用方对 `projection.result-read` 的授权，并复用拥有方既有校验实现。
 * 引用不存在、查询类型不符、授权漂移与越权一律返回同形安全失败，不披露目标存在性。
 */
import {
  EngineeringReadEvidenceSuccessV1Schema,
  EngineeringReadMonitoringSnapshotSuccessV1Schema,
  EngineeringReadSegmentSetSuccessV1Schema,
  ModuleErrorV1Schema,
  ProjectionResultReadRequestV1Schema,
  ProjectionResultReadResultV1Schema,
  type EngineeringReadSourceSegmentV1,
  type ModuleBranchV1,
  type ModuleErrorV1,
  type ProjectionResultReadRequestV1,
  type ProjectionResultReadResultV1,
  type SpatialScopeRefV1,
} from "@riskflow/contracts/ports";
import { grantsBranchActions, type LocalIdentityAccessV1 } from "@riskflow/core/access";
import type {
  EngineeringDataReadResolutionResultV1,
  ResolveEngineeringDataReadQueryV1,
} from "@riskflow/core/engineering-data/context-source";
import type {
  MonitoringResultV1,
  ResolveMonitoringSnapshotQueryV1,
} from "@riskflow/core/engineering-data/monitoring";

/** 结果读取的授权分支：工程数据结果与投影结果共用同一条取结果读面。 */
const RESULT_READ_BRANCH: ModuleBranchV1 = "projection.result-read";

/** 登记引用按既有固定前缀分发；其它前缀与伪造引用同形拒绝。 */
const READ_RESULT_OWNER = {
  "source-segments-": "registry",
  "evidence-access-": "registry",
  "monitoring-": "monitoring",
} as const;

const readResultOwnerOf = (entityId: string): "registry" | "monitoring" | undefined => {
  for (const [prefix, owner] of Object.entries(READ_RESULT_OWNER)) {
    if (entityId.startsWith(prefix)) return owner as "registry" | "monitoring";
  }
  return undefined;
};

export interface EngineeringDataReadResolversV1 {
  readonly resolveReadQuery: (
    query: ResolveEngineeringDataReadQueryV1,
    options?: { readonly verifyBranch?: ModuleBranchV1 },
  ) => Promise<EngineeringDataReadResolutionResultV1>;
  readonly resolveSnapshotQuery: (
    query: ResolveMonitoringSnapshotQueryV1,
    options?: { readonly verifyBranch?: ModuleBranchV1 },
  ) => Promise<MonitoringResultV1>;
}

export interface EngineeringResultReaderOptionsV1 {
  readonly access: Pick<LocalIdentityAccessV1, "verify">;
  readonly resolvers: EngineeringDataReadResolversV1;
  readonly now?: () => Date;
}

/** 工程数据结果读取端口：与 `ProjectionResultReadPortV1.readPage` 同形。 */
export interface EngineeringResultReaderV1 {
  readPage(request: ProjectionResultReadRequestV1): Promise<ProjectionResultReadResultV1>;
}

const mapFeature = (feature: {
  readonly featureType: string;
  readonly value?: number | undefined;
  readonly unit?: string | undefined;
  readonly status: string;
  readonly reasonCode?: string | undefined;
}) => ({
  featureType: feature.featureType,
  ...(feature.value === undefined ? {} : { value: feature.value }),
  ...(feature.unit === undefined ? {} : { unit: feature.unit }),
  status: feature.status,
  ...(feature.reasonCode === undefined ? {} : { reasonCode: feature.reasonCode }),
});

const mapSegment = (segment: {
  readonly spatialScopeRefs: readonly SpatialScopeRefV1[];
  readonly sourceSegmentId: string;
  readonly chapterId: string;
  readonly segmentId: string;
  readonly kind: string;
  readonly locator: unknown;
}): EngineeringReadSourceSegmentV1 => ({
  spatialScopeRefs: [...segment.spatialScopeRefs],
  sourceSegmentId: segment.sourceSegmentId,
  chapterId: segment.chapterId,
  segmentId: segment.segmentId,
  kind: segment.kind as EngineeringReadSourceSegmentV1["kind"],
  locator: segment.locator as EngineeringReadSourceSegmentV1["locator"],
});

const mapRegistryReadResult = (
  result: Extract<EngineeringDataReadResolutionResultV1, { kind: "succeeded" }>["result"],
) => {
  if (result.kind === "source-segments") {
    const parsed = EngineeringReadSegmentSetSuccessV1Schema.safeParse({
      kind: "source-segments",
      queryResultRef: result.queryResultRef,
      segmentSet: {
        sourceSegmentSetRef: result.segmentSet.sourceSegmentSetRef,
        sourceVersionRef: result.segmentSet.sourceVersionRef,
        sourceId: result.segmentSet.sourceId,
        segments: result.segmentSet.segments.map(mapSegment),
        recordedAt: result.segmentSet.recordedAt,
      },
      sourceAccessGrantRef: result.sourceAccessGrantRef,
    });
    return parsed.success ? parsed.data : undefined;
  }
  const parsed = EngineeringReadEvidenceSuccessV1Schema.safeParse({
    kind: "evidence-access",
    queryResultRef: result.queryResultRef,
    purposeCode: result.purposeCode,
    items: result.items.map((item) => ({
      evidenceReference: item.evidenceReference,
      sourceVersionRef: item.sourceVersionRef,
      sourceSegmentSetRef: item.sourceSegmentSetRef,
      sourceAccessGrantRef: item.sourceAccessGrantRef,
      segment: mapSegment(item.segment),
    })),
  });
  return parsed.success ? parsed.data : undefined;
};

export const createEngineeringResultReader = (
  options: EngineeringResultReaderOptionsV1,
): EngineeringResultReaderV1 => {
  const now = options.now ?? (() => new Date());

  /** 无权、不存在与类型不符同形：只带稳定 code 与阶段，不泄露受限目标存在性。 */
  const notFound = (stageCode: string): ModuleErrorV1 =>
    ModuleErrorV1Schema.parse({
      code: "ENTITY_NOT_FOUND",
      category: "not-found",
      retryable: false,
      stageCode,
      occurredAt: now().toISOString(),
      causalRunId: "c30-projection",
      targetRef: {
        kind: "query-result",
        reference: { entityId: "c30-projection-unavailable", versionId: "1" },
      },
    });

  const failed = (stageCode: string): ProjectionResultReadResultV1 => ({
    kind: "failed",
    error: notFound(stageCode),
  });

  const page = (
    queryType: "source-segments" | "evidence-access" | "monitoring-snapshot",
    items: readonly unknown[],
  ): ProjectionResultReadResultV1 =>
    ProjectionResultReadResultV1Schema.parse({ kind: "page", queryType, items });

  return {
    readPage: async (request) => {
      const parsed = ProjectionResultReadRequestV1Schema.safeParse(request);
      if (!parsed.success) return failed("read-page");
      const valid = parsed.data;
      // 工程数据登记结果是一页完整结果，不接受续页游标；带游标的请求按同形安全失败收口。
      if (valid.cursor !== undefined) return failed("read-page");
      const owner = readResultOwnerOf(valid.queryResultRef.reference.entityId);
      if (owner === undefined) return failed("read-page");
      if (
        valid.projectId !== valid.authorization.projectId ||
        !grantsBranchActions(valid.authorization.grantedActions, RESULT_READ_BRANCH)
      ) {
        return failed("read-page");
      }
      try {
        const decision = await options.access.verify({
          authorizationContextRef: valid.authorization.authorizationContextRef,
          invocationId: valid.queryId,
          projectId: valid.projectId,
          branch: RESULT_READ_BRANCH,
          requestedSpatialScopeRefs: [],
          requestedSourceVersionRefs: [],
          requestedAt: valid.authorization.decidedAt,
        });
        if (decision.context.actorId !== valid.authorization.actorId) return failed("read-page");
      } catch {
        return failed("read-page");
      }
      // 下游拥有方会自行复验（含空间与来源目标），必须传调用方原始的 authorize 签发上下文。
      const resolveInput = {
        queryResultRef: valid.queryResultRef,
        invocationId: valid.queryId,
        projectId: valid.projectId,
        actorId: valid.authorization.actorId,
        requestedAt: valid.requestedAt,
        authorization: valid.authorization,
      };
      if (owner === "registry") {
        const resolved = await options.resolvers.resolveReadQuery(resolveInput, {
          verifyBranch: RESULT_READ_BRANCH,
        });
        if (resolved.kind !== "succeeded") return failed("read-page");
        const item = mapRegistryReadResult(resolved.result);
        if (item === undefined) return failed("read-page");
        return page(item.kind, [item]);
      }
      const resolved = await options.resolvers.resolveSnapshotQuery(resolveInput, {
        verifyBranch: RESULT_READ_BRANCH,
      });
      if (resolved.kind !== "succeeded" || resolved.result.kind !== "snapshot-query") {
        return failed("read-page");
      }
      const snapshot = resolved.result.query.snapshot;
      const item = EngineeringReadMonitoringSnapshotSuccessV1Schema.safeParse({
        kind: "monitoring-snapshot",
        queryResultRef: valid.queryResultRef,
        snapshot: {
          monitoringSnapshotRef: snapshot.monitoringSnapshotRef,
          monitoringSeriesRef: snapshot.monitoringSeriesRef,
          cutoff: snapshot.cutoff,
          recordedAt: snapshot.recordedAt,
          window: snapshot.window,
          availabilityPolicyRef: snapshot.availabilityPolicyRef,
          availability: snapshot.availability,
          coverageRatio: snapshot.coverageRatio,
          availabilityReasons: snapshot.availabilityReasons,
          alignedPoints: snapshot.alignedPoints.map((point) => ({
            sampledAt: point.sampledAt,
            value: point.value,
            unit: point.unit,
            status: point.status,
            ...(point.reasonCode === undefined ? {} : { reasonCode: point.reasonCode }),
          })),
          features: {
            shortTermSlope: mapFeature(snapshot.features.shortTermSlope),
            acceleration: mapFeature(snapshot.features.acceleration),
            dominantFrequency: mapFeature(snapshot.features.dominantFrequency),
            anomalyScore: mapFeature(snapshot.features.anomalyScore),
          },
          monitoringBatchRefs: snapshot.monitoringBatchRefs.slice(0, 100),
          evidenceReferences: snapshot.evidenceReferences.slice(0, 256),
        },
      });
      if (!item.success) return failed("read-page");
      return page("monitoring-snapshot", [item.data]);
    },
  };
};
