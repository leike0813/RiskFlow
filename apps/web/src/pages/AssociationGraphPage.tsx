import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Card } from "../components/Card";
import { GraphLegend } from "../components/GraphLegend";
import { PageStateView } from "../components/PageStateView";
import { pages, objectPath } from "../app/pageAddressTable";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { GraphView } from "../charts/GraphView";
import { usePageQuery, useProjectPath } from "../api/engineering";
import {
  listRiskRecords,
  readAssociationGraphLinks,
  type RiskRecordDetailView,
  type KindRef,
  type RiskRecordCatalogPageView,
} from "../api/operations";
import "./AssociationGraphPage.css";

/** 链边端点种类 → 图节点分类；未识别种类兜底「其他」（GraphView 有兜底配色）。 */
const KIND_CATEGORY: Record<string, string> = {
  "standardized-risk-record": "风险事件",
  "risk-assessment-record": "评估记录",
  "warning-record": "预警信息",
  "response-recommendation": "处置建议",
  "deviation-record": "偏差记录",
  "calibration-suggestion": "校准建议",
  "workflow-run": "识别任务",
  "stage-result": "阶段结果",
  "source-version": "资料证据",
};

/** 追溯关系的中文阅读名；未登记的关系代码保留在辅助详情。 */
const RELATION_LABEL: Record<string, string> = {
  "risk-assessment": "形成评估",
  "assessment-warning": "触发预警",
  "warning-recommendation": "形成处置建议",
  "feedback-deviation": "产生偏差",
  "deviation-calibration": "形成校准建议",
};

const refNodeId = (ref: KindRef) =>
  JSON.stringify([ref.kind, ref.reference.entityId, ref.reference.versionId]);

export function GraphSection({ detail }: { detail: RiskRecordDetailView }) {
  const projectPath = useProjectPath();
  const subject = detail.riskRecordRef;
  const [focusedNodeId, setFocusedNodeId] = useState<string>();
  const { state, retry } = usePageQuery(
    (projectId, signal) => readAssociationGraphLinks(projectId, subject, signal),
    [subject.reference.entityId, subject.reference.versionId],
  );
  return (
    <PageStateView
      state={state}
      title="工序风险关联图谱"
      emptyMessage="该风险记录暂无可证明的投影关联边"
      forbiddenHint="无法查看该风险记录的关联关系，请确认访问范围或返回风险记录列表"
      onRetry={retry}
    >
      {(rows) => {
        const result = { subject, subjectName: detail.record.riskEvent, links: rows };
        const nodeById = new Map<
          string,
          { id: string; name: string; category: string; ref: KindRef }
        >();
        const edges: { source: string; target: string; label?: string }[] = [];
        const categoryOrdinals = new Map<string, number>();
        for (const link of result.links) {
          for (const ref of [link.fromRef, link.toRef]) {
            const id = refNodeId(ref);
            if (!nodeById.has(id)) {
              const category = KIND_CATEGORY[ref.kind] ?? "其他";
              const ordinal = (categoryOrdinals.get(category) ?? 0) + 1;
              categoryOrdinals.set(category, ordinal);
              nodeById.set(id, {
                id,
                name:
                  ref.kind === result.subject.kind &&
                  ref.reference.entityId === result.subject.reference.entityId &&
                  ref.reference.versionId === result.subject.reference.versionId
                    ? result.subjectName
                    : `${category} ${ordinal}`,
                category,
                ref,
              });
            }
          }
          edges.push({
            source: refNodeId(link.fromRef),
            target: refNodeId(link.toRef),
            label: RELATION_LABEL[link.relation] ?? "已登记关系",
          });
        }
        const nodes = [...nodeById.values()];
        const categories = [...new Set(nodes.map((node) => node.category))];
        const focusedNode = focusedNodeId ? nodeById.get(focusedNodeId) : undefined;
        const focusedEdges = focusedNode
          ? edges.filter((edge) => edge.source === focusedNode.id || edge.target === focusedNode.id)
          : [];
        return (
          <Card title="关联关系" extra={<GraphLegend categories={categories} />}>
            <p className="graph-hint">
              {result.subjectName}：仅呈现可证明的投影关联边，点击下方节点可聚焦其关联关系。
            </p>
            <div className="rf-topo-wrap" data-association-graph="provable">
              <GraphView
                nodes={nodes}
                edges={edges}
                height={480}
                {...(focusedNode ? { focusedNodeId: focusedNode.id } : {})}
              />
            </div>
            {focusedNode && (
              <div className="graph-focus-panel" role="status">
                <strong>
                  已聚焦：{focusedNode.name}（{focusedNode.category}）
                </strong>
                <span> · 关联边 {focusedEdges.length} 条</span>
              </div>
            )}
            <details>
              <summary>浏览关联关系（{edges.length} 条投影边）</summary>
              <ul>
                {edges.map((edge, index) => (
                  <li key={index}>
                    {nodeById.get(edge.source)?.name} · {edge.label} ·{" "}
                    {nodeById.get(edge.target)?.name}
                  </li>
                ))}
              </ul>
            </details>
            <ul className="graph-node-links" aria-label="图谱节点聚焦与穿透">
              {nodes.map((node) => {
                const { entityId, versionId } = node.ref.reference;
                const deepLink =
                  node.ref.kind === "standardized-risk-record"
                    ? `${objectPath(pages.S6.path, entityId)}?version=${encodeURIComponent(versionId)}`
                    : node.ref.kind === "risk-assessment-record"
                      ? `/assessment/records/${encodeURIComponent(entityId)}?version=${encodeURIComponent(versionId)}`
                      : undefined;
                const focused = focusedNodeId === node.id;
                return (
                  <li key={node.id}>
                    <button
                      type="button"
                      className="graph-node-focus-btn"
                      aria-pressed={focused}
                      onClick={() => setFocusedNodeId(focused ? undefined : node.id)}
                    >
                      {node.name}
                    </button>
                    {deepLink === undefined ? (
                      <span className="graph-node-kind">{node.category}</span>
                    ) : (
                      <Link to={projectPath(deepLink)}>
                        {node.ref.kind === "risk-assessment-record"
                          ? "查看评估记录"
                          : "查看风险记录"}
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
            <TechnicalDetails
              items={[
                ...nodes.map((node) => ({
                  label: node.name,
                  value: `${node.ref.reference.entityId}@${node.ref.reference.versionId}`,
                })),
                ...result.links.map((link, index) => ({
                  label: `关系 ${index + 1}`,
                  value: `${link.fromRef.reference.entityId} --${link.relation}--> ${link.toRef.reference.entityId}`,
                })),
              ]}
            />
            <div className="graph-hint">
              <Link to={projectPath(pages.S3.path)}>前往风险记录列表</Link>
            </div>
          </Card>
        );
      }}
    </PageStateView>
  );
}

/**
 * 主体选择：来自有界风险记录目录的真实选项（含续页），不是第二份按工序分组的记录列表。
 * 图谱只呈现正式关联图；失败时给出规范风险记录入口。
 */
export function SubjectSelector({ subject }: { subject?: KindRef }) {
  const navigate = useNavigate();
  const projectPath = useProjectPath();
  const [cursor, setCursor] = useState<string | undefined>(undefined);
  const { state, retry } = usePageQuery<RiskRecordCatalogPageView>(
    (projectId, signal) =>
      listRiskRecords(projectId, cursor === undefined ? {} : { cursor }, signal),
    [cursor],
  );

  return (
    <PageStateView
      state={state}
      title="风险记录"
      emptyMessage="当前工程暂无风险记录"
      forbiddenHint="无法查看风险记录，请确认访问范围"
      onRetry={retry}
    >
      {(page) => (
        <Card
          title="选择风险记录"
          extra={
            <span>
              本页 {page.items.length} 条
              <button
                type="button"
                className="graph-page-btn"
                disabled={page.nextCursor === undefined}
                onClick={() => {
                  if (page.nextCursor === undefined) return;
                  setCursor(page.nextCursor);
                }}
              >
                下一页
              </button>
              <button
                type="button"
                className="graph-page-btn"
                disabled={cursor === undefined}
                onClick={() => setCursor(undefined)}
              >
                返回首屏
              </button>
            </span>
          }
        >
          {page.items.length === 0 ? (
            <div className="graph-hint">当前工程暂无风险记录</div>
          ) : (
            <select
              className="graph-subject-select"
              value={subject ? refNodeId(subject) : ""}
              onChange={(event) => {
                const ref = page.items.find(
                  (item) => refNodeId(item.riskRecordRef) === event.target.value,
                )?.riskRecordRef.reference;
                if (ref)
                  navigate(
                    projectPath(
                      objectPath(subject ? pages.S6.path : pages.F5.path, ref.entityId) +
                        "?version=" +
                        encodeURIComponent(ref.versionId) +
                        (subject ? "&tab=graph" : ""),
                    ),
                  );
              }}
              aria-label="选择风险记录"
            >
              <option value="">未选择风险记录</option>
              {page.items.map((item) => (
                <option key={refNodeId(item.riskRecordRef)} value={refNodeId(item.riskRecordRef)}>
                  {item.riskEventSummary}
                </option>
              ))}
            </select>
          )}
          <TechnicalDetails
            items={page.items.map((item, index) => ({
              label: `风险记录 ${index + 1}`,
              value: `${item.riskRecordRef.reference.entityId}@${item.riskRecordRef.reference.versionId}`,
            }))}
          />
          <div className="graph-hint">
            <Link to={projectPath(pages.S3.path)}>前往风险记录列表</Link>
          </div>
        </Card>
      )}
    </PageStateView>
  );
}
