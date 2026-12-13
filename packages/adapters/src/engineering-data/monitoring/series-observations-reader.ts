/**
 * 测点查看窄读（IP-05／IP-13，design D-11 R6）。
 *
 * 监测序列的跨批次实际观测只有这一条读面：经 `engineering-data.monitoring-catalog`
 * 分支复验当前调用方授权后，按序列所属空间与来源版本收窄，再由监测存储层按可见性
 * 取数。目录适配器只分派到本模块，不再自持第二套监测序列读取实现。
 */
import {
  MonitoringSeriesObservationsPageV1Schema,
  type AuthorizationContextV2,
  type ModuleBranchV1,
  type MonitoringSeriesObservationsPageV1,
  type MonitoringSeriesRefV1,
  type SourceVersionRefV1,
} from "@riskflow/contracts/ports";
import { grantsBranchActions, type LocalIdentityAccessV1 } from "@riskflow/core/access";
import type { PostgresLocalIdentityAccess } from "../../auth/postgres-local-identity-access.js";
import type { PostgresMonitoringStoreV1 } from "./postgres-monitoring-store.js";

/** 测点查看的授权分支：与目录查询同一条存活分支。 */
const SERIES_OBSERVATIONS_BRANCH: ModuleBranchV1 = "engineering-data.monitoring-catalog";

/** 单页观测上限；存储层按 51 行取数以判定是否还有更早的观测。 */
const OBSERVATIONS_PAGE_SIZE_V1 = 50;

export interface MonitoringSeriesObservationsRequestV1 {
  readonly queryId: string;
  readonly projectId: string;
  readonly actorId: string;
  readonly requestedAt: string;
  readonly authorization: AuthorizationContextV2;
  readonly monitoringSeriesRef: MonitoringSeriesRefV1;
  readonly before?: string;
}

export interface MonitoringSeriesObservationsReaderV1 {
  readSeriesObservations(
    request: MonitoringSeriesObservationsRequestV1,
  ): Promise<MonitoringSeriesObservationsPageV1>;
}

export interface SeriesObservationsReaderOptionsV1 {
  readonly access: Pick<LocalIdentityAccessV1, "verify"> &
    Pick<PostgresLocalIdentityAccess, "workspaceVisibility">;
  readonly monitoring: PostgresMonitoringStoreV1;
}

type StoredObservationV1 = Awaited<
  ReturnType<PostgresMonitoringStoreV1["listSeriesObservations"]>
>[number]["sample"];

/** 观测条目只含公开字段；导入来源元数据与溯源只在监测工作区的样本读面按可选块扩展。 */
const observationItem = (sample: StoredObservationV1) => ({
  sampleVersionRef: sample.sampleVersionRef,
  sourceSampleKey: sample.sourceSampleKey,
  sampledAt: sample.sampledAt,
  value: sample.value,
  unit: sample.unit,
  canonicalValue: sample.canonicalValue,
  canonicalUnit: sample.canonicalUnit,
  evidenceReferences: sample.evidenceReferences,
  monitoringBatchRef: sample.monitoringBatchRef,
  ...(sample.previousSampleVersionRef
    ? { previousSampleVersionRef: sample.previousSampleVersionRef }
    : {}),
});

export const createSeriesObservationsReader = (
  options: SeriesObservationsReaderOptionsV1,
): MonitoringSeriesObservationsReaderV1 => ({
  readSeriesObservations: async (request) => {
    const denied = (): never => {
      throw new Error("series observations authorization denied");
    };
    const series = await options.monitoring.readSeriesDefinition(
      request.projectId,
      request.monitoringSeriesRef,
    );
    if (!series) {
      throw new Error("series observations authorization denied");
    }
    if (
      request.projectId !== request.authorization.projectId ||
      request.actorId !== request.authorization.actorId ||
      !grantsBranchActions(request.authorization.grantedActions, SERIES_OBSERVATIONS_BRANCH)
    ) {
      denied();
    }
    // 业务空间修订与 C06 授权只共享空间身份：按身份把已解析目标投影回调用方自己的引用。
    const requestedSpatialScopeRefs = request.authorization.spatialScopeRefs.filter(
      (scope) => scope.reference.entityId === series.spatialScopeRef.reference.entityId,
    );
    if (requestedSpatialScopeRefs.length === 0) denied();
    const requestedSourceVersionRefs: SourceVersionRefV1[] = (
      series.measurementTransform?.evidenceReferences ?? []
    ).map((evidence) => ({ kind: "source-version", reference: evidence.sourceVersion }));
    const decision = await options.access.verify({
      authorizationContextRef: request.authorization.authorizationContextRef,
      invocationId: request.queryId,
      projectId: request.projectId,
      branch: SERIES_OBSERVATIONS_BRANCH,
      requestedSpatialScopeRefs,
      requestedSourceVersionRefs,
      requestedAt: request.authorization.decidedAt,
    });
    if (decision.context.actorId !== request.actorId) denied();
    const rows = await options.monitoring.listSeriesObservations({
      projectId: request.projectId,
      monitoringSeriesRef: request.monitoringSeriesRef,
      ...(request.before === undefined ? {} : { before: request.before }),
      visibility: await options.access.workspaceVisibility(
        decision.context,
        SERIES_OBSERVATIONS_BRANCH,
      ),
    });
    const page = rows.slice(0, OBSERVATIONS_PAGE_SIZE_V1);
    const nextBefore =
      rows.length > OBSERVATIONS_PAGE_SIZE_V1 ? page.at(-1)?.sample.sampledAt : undefined;
    const conflictingTimes = page
      .filter(({ conflicting }) => conflicting)
      .map(({ sample }) => sample.sampledAt)
      .reverse();
    return MonitoringSeriesObservationsPageV1Schema.parse({
      kind: "series-observations",
      monitoringSeriesRef: request.monitoringSeriesRef,
      items: page
        .filter(({ conflicting }) => !conflicting)
        .map(({ sample }) => observationItem(sample))
        .reverse(),
      ...(conflictingTimes.length > 0 ? { conflictingTimes } : {}),
      ...(nextBefore === undefined ? {} : { nextBefore }),
    });
  },
});
