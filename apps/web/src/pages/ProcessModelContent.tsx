import { useEffect, useId, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { PROCESS_NODE_VALUES } from "@riskflow/contracts/vocabulary";

import { Card } from "../components/Card";
import { StatusTag } from "../components/StatusTag";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { VersionTag } from "../components/VersionTag";
import { EvidenceLink } from "../components/EvidenceLink";
import { useProjectPath } from "../api/engineering";
import type { KindRef, ProcessModelEdgeView, ProcessModelNodeView } from "../api/operations";

export interface ProcessModelDagNodePosition {
  readonly node: ProcessModelNodeView;
  readonly index: number;
  readonly column: number;
  readonly row: number;
  readonly x: number;
  readonly y: number;
}

export interface ProcessModelDagLayout {
  readonly nodes: readonly ProcessModelDagNodePosition[];
  readonly width: number;
  readonly height: number;
}

const DAG_NODE_WIDTH = 152;
const DAG_NODE_HEIGHT = 56;
const DAG_COL_GAP = 56;
const DAG_ROW_GAP = 32;
const DAG_PAD_X = 28;
const DAG_PAD_Y = 28;

/**
 * 按真实节点与依赖边计算确定性分层坐标；遇到循环依赖时按登记顺序安全收口，不死循环。
 */
export function layoutProcessModelDag(
  nodes: readonly ProcessModelNodeView[],
  dependencyEdges: readonly ProcessModelEdgeView[],
): ProcessModelDagLayout {
  if (nodes.length === 0) {
    return { nodes: [], width: 640, height: 160 };
  }
  const nodeIndex = new Map(nodes.map((node, idx) => [node.nodeId, idx]));
  const inDegree = new Map<string, number>(nodes.map((node) => [node.nodeId, 0]));
  const outgoing = new Map<string, string[]>(nodes.map((node) => [node.nodeId, []]));

  for (const edge of dependencyEdges) {
    if (
      edge.fromNodeId === edge.toNodeId ||
      !nodeIndex.has(edge.fromNodeId) ||
      !nodeIndex.has(edge.toNodeId)
    ) {
      continue;
    }
    outgoing.get(edge.fromNodeId)!.push(edge.toNodeId);
    inDegree.set(edge.toNodeId, (inDegree.get(edge.toNodeId) ?? 0) + 1);
  }

  const columnById = new Map<string, number>();
  const queue: string[] = [];
  for (const node of nodes) {
    if ((inDegree.get(node.nodeId) ?? 0) === 0) {
      queue.push(node.nodeId);
      columnById.set(node.nodeId, 0);
    }
  }

  let head = 0;
  while (head < queue.length) {
    const current = queue[head++]!;
    const col = columnById.get(current) ?? 0;
    for (const next of outgoing.get(current) ?? []) {
      const candidate = col + 1;
      if ((columnById.get(next) ?? 0) < candidate) {
        columnById.set(next, candidate);
      }
      const nextDegree = (inDegree.get(next) ?? 1) - 1;
      inDegree.set(next, nextDegree);
      if (nextDegree === 0) {
        queue.push(next);
      }
    }
  }

  // 环边回退：将未入队的节点按原登记顺序安排到后续列。
  let fallbackCol = Math.max(0, ...columnById.values());
  for (const node of nodes) {
    if (!columnById.has(node.nodeId)) {
      columnById.set(node.nodeId, fallbackCol);
      fallbackCol += 1;
    }
  }

  const columns = new Map<number, ProcessModelNodeView[]>();
  for (const node of nodes) {
    const col = columnById.get(node.nodeId) ?? 0;
    const list = columns.get(col) ?? [];
    list.push(node);
    columns.set(col, list);
  }

  const colCount = Math.max(...columns.keys()) + 1;
  const maxRows = Math.max(...[...columns.values()].map((list) => list.length));
  const width = Math.max(
    640,
    DAG_PAD_X * 2 + colCount * DAG_NODE_WIDTH + Math.max(0, colCount - 1) * DAG_COL_GAP,
  );
  const contentHeight = maxRows * DAG_NODE_HEIGHT + Math.max(0, maxRows - 1) * DAG_ROW_GAP;
  const height = Math.max(180, DAG_PAD_Y * 2 + contentHeight);

  const positioned: ProcessModelDagNodePosition[] = [];
  for (const [col, colNodes] of [...columns.entries()].sort((a, b) => a[0] - b[0])) {
    const colTotalH = colNodes.length * DAG_NODE_HEIGHT + (colNodes.length - 1) * DAG_ROW_GAP;
    const startY = (height - colTotalH) / 2 + DAG_NODE_HEIGHT / 2;
    colNodes.forEach((node, row) => {
      const x = DAG_PAD_X + col * (DAG_NODE_WIDTH + DAG_COL_GAP) + DAG_NODE_WIDTH / 2;
      const y = startY + row * (DAG_NODE_HEIGHT + DAG_ROW_GAP);
      positioned.push({
        node,
        index: nodeIndex.get(node.nodeId) ?? 0,
        column: col,
        row,
        x,
        y,
      });
    });
  }

  positioned.sort((a, b) => a.index - b.index);
  return { nodes: positioned, width, height };
}

const truncateLabel = (value: string, maxChars: number): string =>
  value.length > maxChars ? `${value.slice(0, maxChars - 1)}…` : value;

/**
 * 工序模型正文：治理承载与识别业务只读视图共用的真实内容。
 *
 * 只抽取内容本身：选择、状态与地址仍由各自承载拥有，两处不共享入口语义。
 * 版本头按完整引用种类区分发布与修订，不把修订称作发布。
 */
export function ProcessModelContent({
  nodes,
  dependencyEdges,
  subjectRef,
  deactivatedAt,
  explicit,
  nodeId,
  linkPath,
}: {
  readonly nodes: readonly ProcessModelNodeView[];
  readonly dependencyEdges: readonly ProcessModelEdgeView[];
  readonly subjectRef: KindRef;
  readonly deactivatedAt?: string;
  readonly explicit: boolean;
  readonly nodeId: string | null;
  readonly linkPath?: (nodeId: string) => string;
}) {
  const projectPath = useProjectPath();
  const markerPrefix = useId().replace(/:/g, "");
  const versionLabel = subjectRef.kind === "knowledge-revision" ? "修订" : "发布";
  const { entityId, versionId } = subjectRef.reference;
  const coveredKinds = new Set(nodes.map((node) => node.processKind));
  const missingKinds = PROCESS_NODE_VALUES.filter((kind) => !coveredKinds.has(kind));
  const requiredSet = useMemo(() => new Set<string>(PROCESS_NODE_VALUES), []);
  const equipment = [...new Set(nodes.flatMap((node) => node.equipmentRefs))];
  const structural = [...new Set(nodes.flatMap((node) => node.structuralComponentRefs))];
  const nodeName = (id: string): string =>
    nodes.find((node) => node.nodeId === id)?.processKind ?? "工序名称未登记";
  const requiredCovered = PROCESS_NODE_VALUES.filter((kind) => coveredKinds.has(kind)).length;
  // 节点定位：指定节点不存在即如实说明无法定位，不自动改选首个节点。
  const located = nodeId === null ? undefined : nodes.find((node) => node.nodeId === nodeId);
  const nodeMissing = nodeId !== null && located === undefined;

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(
    () => located?.nodeId ?? nodes[0]?.nodeId ?? null,
  );
  useEffect(() => {
    if (located) {
      setSelectedNodeId(located.nodeId);
    } else if (selectedNodeId === null || !nodes.some((n) => n.nodeId === selectedNodeId)) {
      setSelectedNodeId(nodes[0]?.nodeId ?? null);
    }
  }, [located, nodes, selectedNodeId]);

  const dag = useMemo(
    () => layoutProcessModelDag(nodes, dependencyEdges),
    [nodes, dependencyEdges],
  );
  const posById = useMemo(
    () => new Map(dag.nodes.map((item) => [item.node.nodeId, item])),
    [dag.nodes],
  );

  const activeNode =
    nodes.find((item) => item.nodeId === selectedNodeId) ?? located ?? nodes[0] ?? null;
  const activeUpstreamIds = useMemo(
    () =>
      new Set(
        activeNode
          ? dependencyEdges
              .filter((edge) => edge.toNodeId === activeNode.nodeId)
              .map((edge) => edge.fromNodeId)
          : [],
      ),
    [activeNode, dependencyEdges],
  );
  const activeDownstreamIds = useMemo(
    () =>
      new Set(
        activeNode
          ? dependencyEdges
              .filter((edge) => edge.fromNodeId === activeNode.nodeId)
              .map((edge) => edge.toNodeId)
          : [],
      ),
    [activeNode, dependencyEdges],
  );

  return (
    <>
      <div className="pm-header-tags">
        <span>工序模型{versionLabel}</span>
        <VersionTag>{versionId}</VersionTag>
        {explicit && <StatusTag tone="neutral">所选历史{versionLabel}</StatusTag>}
        {deactivatedAt !== undefined && <StatusTag tone="failed">已停用</StatusTag>}
      </div>

      <dl className="pm-stats">
        <div className="pm-stat">
          <dt>工序节点</dt>
          <dd>{nodes.length}</dd>
        </div>
        <div className="pm-stat">
          <dt>必含工序覆盖</dt>
          <dd>{`${requiredCovered}/${PROCESS_NODE_VALUES.length}`}</dd>
        </div>
        <div className="pm-stat">
          <dt>节点间依赖</dt>
          <dd>{dependencyEdges.length}</dd>
        </div>
        <div className="pm-stat">
          <dt>装备与构件</dt>
          <dd>{`${equipment.length} / ${structural.length}`}</dd>
        </div>
      </dl>

      {nodeMissing && (
        <Card title="节点定位">
          <div className="pm-empty">所选{versionLabel}版本中没有该工序节点，无法定位。</div>
        </Card>
      )}

      {nodes.length > 0 && (
        <Card
          title="工序有向节点流程图"
          extra={
            <StatusTag tone={missingKinds.length === 0 ? "success" : "review"}>
              必含工序{missingKinds.length === 0 ? "全部覆盖" : `缺 ${missingKinds.join("、")}`}
            </StatusTag>
          }
        >
          <div className="pm-dag-section">
            <div className="rf-dag-wrap">
              <svg
                className="rf-dag-svg"
                viewBox={`0 0 ${dag.width} ${dag.height}`}
                role="img"
                aria-label="工序模型有向节点流程图"
                data-process-dag="true"
              >
                <defs>
                  <marker
                    id={`${markerPrefix}-arrow-muted`}
                    viewBox="0 0 10 10"
                    refX="8"
                    refY="5"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--border-strong)" />
                  </marker>
                  <marker
                    id={`${markerPrefix}-arrow-active`}
                    viewBox="0 0 10 10"
                    refX="8"
                    refY="5"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--blue)" />
                  </marker>
                </defs>

                {dependencyEdges.map((edge) => {
                  const src = posById.get(edge.fromNodeId);
                  const dst = posById.get(edge.toNodeId);
                  if (!src || !dst) return null;
                  const isHot =
                    activeNode !== null &&
                    (edge.fromNodeId === activeNode.nodeId || edge.toNodeId === activeNode.nodeId);
                  const halfW = DAG_NODE_WIDTH / 2;
                  const halfH = DAG_NODE_HEIGHT / 2;
                  let d: string;
                  if (dst.column > src.column) {
                    const x1 = src.x + halfW;
                    const y1 = src.y;
                    const x2 = dst.x - halfW - 2;
                    const y2 = dst.y;
                    const mx = (x1 + x2) / 2;
                    d = `M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`;
                  } else {
                    const x1 = src.x;
                    const y1 = src.y - halfH;
                    const x2 = dst.x;
                    const y2 = dst.y - halfH - 2;
                    const arcY = Math.min(y1, y2) - 24;
                    d = `M ${x1} ${y1} C ${x1} ${arcY}, ${x2} ${arcY}, ${x2} ${y2}`;
                  }
                  return (
                    <path
                      key={edge.edgeId}
                      d={d}
                      fill="none"
                      stroke={isHot ? "var(--blue)" : "var(--border-strong)"}
                      strokeWidth={isHot ? 2.2 : 1.4}
                      markerEnd={`url(#${markerPrefix}-arrow-${isHot ? "active" : "muted"})`}
                      data-dag-edge={edge.edgeId}
                    />
                  );
                })}

                {dag.nodes.map((item) => {
                  const isSelected = activeNode?.nodeId === item.node.nodeId;
                  const isRelated =
                    activeUpstreamIds.has(item.node.nodeId) ||
                    activeDownstreamIds.has(item.node.nodeId);
                  const isRequired = requiredSet.has(item.node.processKind);
                  const fill = isSelected
                    ? "var(--blue-soft)"
                    : isRelated
                      ? "var(--surface-subtle)"
                      : "var(--card)";
                  const stroke = isSelected
                    ? "var(--blue)"
                    : isRelated
                      ? "var(--blue-border)"
                      : "var(--border-strong)";
                  const subText = `${item.index + 1} · ${isRequired ? "必含工序" : "扩展工序"} · ${item.node.monitoringIndicators.length}监测`;

                  return (
                    <g
                      key={item.node.nodeId}
                      className={`rf-dag-node${isSelected ? " is-selected" : ""}`}
                      role="button"
                      tabIndex={0}
                      aria-pressed={isSelected}
                      aria-label={`工序节点 ${item.node.processKind}`}
                      data-dag-node={item.node.nodeId}
                      onClick={() => setSelectedNodeId(item.node.nodeId)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          setSelectedNodeId(item.node.nodeId);
                        }
                      }}
                    >
                      <rect
                        x={item.x - DAG_NODE_WIDTH / 2}
                        y={item.y - DAG_NODE_HEIGHT / 2}
                        width={DAG_NODE_WIDTH}
                        height={DAG_NODE_HEIGHT}
                        rx={6}
                        fill={fill}
                        stroke={stroke}
                        strokeWidth={isSelected ? 2 : 1.2}
                      />
                      <text
                        x={item.x}
                        y={item.y - 4}
                        textAnchor="middle"
                        fontSize={12.5}
                        fontWeight={600}
                        fill={isSelected ? "var(--blue)" : "var(--text)"}
                      >
                        {truncateLabel(item.node.processKind, 10)}
                      </text>
                      <text
                        x={item.x}
                        y={item.y + 14}
                        textAnchor="middle"
                        fontSize={10.5}
                        fill="var(--text-3)"
                      >
                        {subText}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            {activeNode && (
              <div className="rf-k-card pm-dag-detail" data-dag-selected-node={activeNode.nodeId}>
                <div className="pm-dag-detail__head">
                  <div className="pm-dag-detail__title-group">
                    <StatusTag tone="neutral">选中工序节点</StatusTag>
                    <strong className="pm-dag-detail__title">{activeNode.processKind}</strong>
                    {requiredSet.has(activeNode.processKind) && (
                      <StatusTag tone="success">必含工序</StatusTag>
                    )}
                  </div>
                  <div className="pm-dag-detail__actions">
                    {linkPath && (
                      <Link className="pm-node-jump" to={projectPath(linkPath(activeNode.nodeId))}>
                        定位该节点
                      </Link>
                    )}
                    {activeNode.evidence.map((reference) => (
                      <EvidenceLink
                        key={reference.sourceSegmentId}
                        segmentId={reference.sourceSegmentId}
                        sourceVersionRef={reference.sourceVersionRef}
                        referencedBy={activeNode.processKind}
                      />
                    ))}
                  </div>
                </div>
                <dl className="rf-fact-grid">
                  <div className="rf-fact-item">
                    <dt className="rf-fact-label">前置依赖工序</dt>
                    <dd className="rf-fact-val">
                      {activeUpstreamIds.size > 0
                        ? [...activeUpstreamIds].map(nodeName).join("、")
                        : "起始工序节点"}
                    </dd>
                  </div>
                  <div className="rf-fact-item">
                    <dt className="rf-fact-label">后置依赖工序</dt>
                    <dd className="rf-fact-val">
                      {activeDownstreamIds.size > 0
                        ? [...activeDownstreamIds].map(nodeName).join("、")
                        : "阶段收口工序"}
                    </dd>
                  </div>
                  <div className="rf-fact-item">
                    <dt className="rf-fact-label">输入 / 输出</dt>
                    <dd className="rf-fact-val">
                      {`输入：${activeNode.inputs.join("、") || "无登记"}；输出：${activeNode.outputs.join("、") || "无登记"}`}
                    </dd>
                  </div>
                  <div className="rf-fact-item">
                    <dt className="rf-fact-label">装备与构件</dt>
                    <dd className="rf-fact-val">
                      {[...activeNode.equipmentRefs, ...activeNode.structuralComponentRefs].join(
                        "、",
                      ) || "无登记"}
                    </dd>
                  </div>
                  <div className="rf-fact-item">
                    <dt className="rf-fact-label">状态参数</dt>
                    <dd className="rf-fact-val">
                      {activeNode.stateParameters.join("、") || "无登记"}
                    </dd>
                  </div>
                  <div className="rf-fact-item">
                    <dt className="rf-fact-label">监测量测指标</dt>
                    <dd className="rf-fact-val">
                      {activeNode.monitoringIndicators.join("、") || "无登记"}
                    </dd>
                  </div>
                </dl>
              </div>
            )}
          </div>
        </Card>
      )}

      <Card
        title="工序节点"
        extra={
          <span>
            必含工序{missingKinds.length === 0 ? "全部覆盖" : `缺 ${missingKinds.join("、")}`}
          </span>
        }
      >
        <div className="pm-table-host">
          <table className="data-table pm-table">
            <thead>
              <tr>
                <th>工序节点</th>
                <th>输入</th>
                <th>输出</th>
                <th>装备与构件</th>
                <th>状态参数</th>
                <th>监测量测</th>
                <th>证据</th>
              </tr>
            </thead>
            <tbody>
              {nodes.map((node, index) => (
                <tr
                  key={node.nodeId}
                  data-process-model-node={node.nodeId}
                  className={
                    located?.nodeId === node.nodeId || activeNode?.nodeId === node.nodeId
                      ? "pm-row--current"
                      : undefined
                  }
                  onClick={() => setSelectedNodeId(node.nodeId)}
                >
                  <td>
                    <div className="pm-node-name">
                      <span className="pm-node-order">{index + 1}</span>
                      {node.processKind}
                    </div>
                    {linkPath && (
                      <Link className="pm-node-jump" to={projectPath(linkPath(node.nodeId))}>
                        定位该节点
                      </Link>
                    )}
                  </td>
                  <td>{node.inputs.join("、") || "无登记"}</td>
                  <td>{node.outputs.join("、") || "无登记"}</td>
                  <td>
                    {node.equipmentRefs.join("、") || "无装备登记"}
                    {node.structuralComponentRefs.length > 0
                      ? ` · ${node.structuralComponentRefs.join("、")}`
                      : ""}
                  </td>
                  <td>{node.stateParameters.join("、") || "无登记"}</td>
                  <td>{node.monitoringIndicators.join("、") || "无登记"}</td>
                  <td>
                    <div className="pm-node-evidence">
                      {node.evidence.map((reference) => (
                        <EvidenceLink
                          key={reference.sourceSegmentId}
                          segmentId={reference.sourceSegmentId}
                          sourceVersionRef={reference.sourceVersionRef}
                          referencedBy={node.processKind}
                        />
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="pm-bottom">
        <Card title="装备部件与构件">
          <div className="pm-group-label">装备部件</div>
          <div className="pm-chips">
            {equipment.map((item) => (
              <span key={item} className="pm-chip pm-chip--equip">
                {item}
              </span>
            ))}
            {equipment.length === 0 && <span className="pm-chip">无登记</span>}
          </div>
          <div className="pm-group-label">构件</div>
          <div className="pm-chips">
            {structural.map((item) => (
              <span key={item} className="pm-chip pm-chip--part">
                {item}
              </span>
            ))}
            {structural.length === 0 && <span className="pm-chip">无登记</span>}
          </div>
        </Card>

        <Card title="依赖关系">
          {dependencyEdges.length === 0 ? (
            <div className="pm-empty">该模型未登记依赖边</div>
          ) : (
            <div className="rf-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>上游工序</th>
                    <th>依赖类型</th>
                    <th>下游工序</th>
                  </tr>
                </thead>
                <tbody>
                  {dependencyEdges.map((edge) => (
                    <tr key={edge.edgeId}>
                      <td>{nodeName(edge.fromNodeId)}</td>
                      <td>{edge.relationType}</td>
                      <td>{nodeName(edge.toNodeId)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      <TechnicalDetails
        items={[
          { label: "工序模型", value: `${entityId}@${versionId}` },
          ...nodes.map((node) => ({ label: node.processKind, value: node.nodeId })),
          ...(nodeId === null ? [] : [{ label: "定位参数", value: nodeId }]),
        ]}
      />
    </>
  );
}
