/**
 * 数据源与适配器连接（v2 P-OP-02 的 A+B 两分区）。
 *
 * 两个分区彼此独立，不互相顶替：
 *
 * (a) 已登记资料与监测系列走工程侧 context-read / source-catalog /
 *     monitoring-catalog，另需工程成员的原业务权限；纯系统管理员在这里得到
 *     "未获该工程业务权限"，不会因为系统管理身份而获得工程资料访问。
 * (b) 当前部署实际提供的连接定义事实。现有登记读取没有返回 deliveryKind 与
 *     connectionDefinitionRef，本部署也没有连接生命周期端口，因此这里只呈现
 *     缺席事实，不造连接状态、不提供检查或停用动作、不读连接秘密。
 */
import { useSearchParams } from "react-router-dom";
import { Card } from "../../components/Card";
import { TechnicalDetails } from "../../components/TechnicalDetails";
import {
  listMonitoringSeries,
  listSourceCatalog,
  type MonitoringSeriesItemView,
  type SourceCatalogItemView,
} from "../../api/operations";
import {
  CLEANING_AVAILABILITY_LABEL,
  SOURCE_PARSE_STATUS_LABEL,
  SystemReadView,
  OpsPage,
  formatDateTime,
  useSystemRead,
} from "./opsShared";
import "./ops.css";

export default function DataSourcesPage() {
  // 已登记来源是工程侧事实，工程标识直接取自 URL 选择器：
  // 系统管理路由本身不经过工程门，工程参数只在这一分区生效。
  const [searchParams] = useSearchParams();
  const projectId = searchParams.get("project");

  const sources = useSystemRead<readonly SourceCatalogItemView[]>(
    async (signal) =>
      projectId === null ? [] : (await listSourceCatalog(projectId, {}, signal)).items,
    [projectId],
  );
  const series = useSystemRead<readonly MonitoringSeriesItemView[]>(
    async (signal) =>
      projectId === null ? [] : (await listMonitoringSeries(projectId, {}, signal)).items,
    [projectId],
  );

  return (
    <OpsPage title="数据源与适配器连接" subtitle="工程内已登记资料、监测系列与连接状态">
      <p className="op-context">{projectId === null ? "未选择工程" : "已选择工程"}</p>
      {projectId === null ? null : (
        <TechnicalDetails items={[{ label: "当前工程", value: projectId }]} />
      )}

      {projectId === null ? (
        <Card title="已登记资料与监测系列" style={{ marginBottom: 16 }}>
          <p className="op-muted">
            已登记资料与监测系列属于工程业务事实，需要另行选择工程。系统管理本身不需要工程上下文。
          </p>
        </Card>
      ) : (
        <>
          <SystemReadView
            state={sources.state}
            title="已登记资料"
            emptyMessage="该工程当前没有已登记资料。"
            forbiddenHint="未获该工程业务权限；系统管理身份不等于工程资料访问权限"
            onRetry={sources.reload}
          >
            {(items) => (
              <Card title="已登记资料" style={{ marginBottom: 16 }}>
                <div className="op-table-wrap">
                  <table className="op-table">
                    <thead>
                      <tr>
                        <th scope="col">资料</th>
                        <th scope="col">文档类型</th>
                        <th scope="col">形成时间</th>
                        <th scope="col">来源单位</th>
                        <th scope="col">解析状态</th>
                        <th scope="col">清洗可用性</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((item) => (
                        <tr key={item.sourceVersionRef.reference.entityId}>
                          <td>{item.sourceName ?? item.documentType ?? "资料"}</td>
                          <td>{item.documentType ?? "—"}</td>
                          <td>
                            {item.formedAt === undefined ? "—" : formatDateTime(item.formedAt)}
                          </td>
                          <td>{item.sourceOrganization ?? "—"}</td>
                          <td>{SOURCE_PARSE_STATUS_LABEL[item.parseStatus] ?? item.parseStatus}</td>
                          <td>
                            {item.cleaningAvailability === undefined
                              ? "—"
                              : (CLEANING_AVAILABILITY_LABEL[item.cleaningAvailability] ??
                                item.cleaningAvailability)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <TechnicalDetails
                  items={items.flatMap((item, index) => [
                    {
                      label: `资料 ${index + 1}`,
                      value: `${item.sourceId} · ${item.sourceVersionRef.reference.versionId}`,
                    },
                    ...(item.sourceSegmentSetRef === undefined
                      ? []
                      : [
                          {
                            label: `资料段集 ${index + 1}`,
                            value: `${item.sourceSegmentSetRef.reference.entityId} · ${item.sourceSegmentSetRef.reference.versionId}`,
                          },
                        ]),
                  ])}
                />
              </Card>
            )}
          </SystemReadView>

          <SystemReadView
            state={series.state}
            title="监测系列"
            emptyMessage="该工程当前没有已登记监测系列。"
            forbiddenHint="未获该工程业务权限；系统管理身份不等于工程资料访问权限"
            onRetry={series.reload}
          >
            {(items) => (
              <Card title="监测系列" style={{ marginBottom: 16 }}>
                <div className="op-table-wrap">
                  <table className="op-table">
                    <thead>
                      <tr>
                        <th scope="col">监测指标</th>
                        <th scope="col">监测对象</th>
                        <th scope="col">标准单位</th>
                        <th scope="col">批次数</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((item) => (
                        <tr key={item.monitoringSeriesRef.reference.entityId}>
                          <td>{item.monitoringIndicator}</td>
                          <td>{item.monitoringObject}</td>
                          <td>{item.canonicalUnit}</td>
                          <td>{item.batchCount}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <TechnicalDetails
                  items={items.flatMap((item, index) => [
                    {
                      label: `监测系列 ${index + 1}`,
                      value: `${item.monitoringSeriesRef.reference.entityId} · ${item.monitoringSeriesRef.reference.versionId}`,
                    },
                    {
                      label: `空间范围 ${index + 1}`,
                      value: `${item.spatialScopeRef.reference.entityId} · ${item.spatialScopeRef.reference.versionId}`,
                    },
                    ...(item.latestSnapshotRef === undefined
                      ? []
                      : [
                          {
                            label: `最新快照 ${index + 1}`,
                            value: `${item.latestSnapshotRef.reference.entityId} · ${item.latestSnapshotRef.reference.versionId}`,
                          },
                        ]),
                  ])}
                />
              </Card>
            )}
          </SystemReadView>
        </>
      )}

      <Card title="连接定义">
        <p className="op-muted">当前没有可查看的连接定义，也没有可执行的连接操作。</p>
      </Card>
    </OpsPage>
  );
}
