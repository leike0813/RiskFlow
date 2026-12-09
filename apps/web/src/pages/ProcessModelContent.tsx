import { Link } from "react-router-dom";
import { PROCESS_NODE_VALUES } from "@riskflow/contracts/vocabulary";

import { Card } from "../components/Card";
import { StatusTag } from "../components/StatusTag";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { VersionTag } from "../components/VersionTag";
import { EvidenceLink } from "../components/EvidenceLink";
import { useProjectPath } from "../api/engineering";
import type { KindRef, ProcessModelEdgeView, ProcessModelNodeView } from "../api/operations";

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
  const versionLabel = subjectRef.kind === "knowledge-revision" ? "修订" : "发布";
  const { entityId, versionId } = subjectRef.reference;
  const coveredKinds = new Set(nodes.map((node) => node.processKind));
  const missingKinds = PROCESS_NODE_VALUES.filter((kind) => !coveredKinds.has(kind));
  const equipment = [...new Set(nodes.flatMap((node) => node.equipmentRefs))];
  const structural = [...new Set(nodes.flatMap((node) => node.structuralComponentRefs))];
  const nodeName = (id: string): string =>
    nodes.find((node) => node.nodeId === id)?.processKind ?? "工序名称未登记";
  const requiredCovered = PROCESS_NODE_VALUES.filter((kind) => coveredKinds.has(kind)).length;
  // 节点定位：指定节点不存在即如实说明无法定位，不自动改选首个节点。
  const located = nodeId === null ? undefined : nodes.find((node) => node.nodeId === nodeId);
  const nodeMissing = nodeId !== null && located === undefined;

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
                  className={located?.nodeId === node.nodeId ? "pm-row--current" : undefined}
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
