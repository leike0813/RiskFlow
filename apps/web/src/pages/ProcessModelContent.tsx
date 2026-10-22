import { Link } from "react-router-dom";
import { PROCESS_NODE_VALUES } from "@riskflow/contracts/vocabulary";

import { Card } from "../components/Card";
import { StatusTag } from "../components/StatusTag";
import { VersionTag } from "../components/VersionTag";
import { EvidenceLink } from "../components/EvidenceLink";
import { Icon } from "../components/icons";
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
  readonly linkPath: (nodeId: string) => string;
}) {
  const projectPath = useProjectPath();
  const versionLabel = subjectRef.kind === "knowledge-revision" ? "修订" : "发布";
  const { entityId, versionId } = subjectRef.reference;
  const versionText = `工序模型${versionLabel} ${entityId}@${versionId}`;
  const coveredKinds = new Set(nodes.map((node) => node.processKind));
  const missingKinds = PROCESS_NODE_VALUES.filter((kind) => !coveredKinds.has(kind));
  const equipment = [...new Set(nodes.flatMap((node) => node.equipmentRefs))];
  const structural = [...new Set(nodes.flatMap((node) => node.structuralComponentRefs))];
  const edgeGroups = new Map<string, ProcessModelEdgeView[]>();
  for (const edge of dependencyEdges) {
    const list = edgeGroups.get(edge.relationType) ?? [];
    list.push(edge);
    edgeGroups.set(edge.relationType, list);
  }
  // 节点定位：指定节点不存在即如实说明无法定位，不自动改选首个节点。
  const located = nodeId === null ? undefined : nodes.find((node) => node.nodeId === nodeId);
  const nodeMissing = nodeId !== null && located === undefined;

  return (
    <>
      <div className="pm-header-tags">
        <VersionTag>{versionText}</VersionTag>
        {explicit && <StatusTag tone="neutral">所选历史{versionLabel}</StatusTag>}
        {deactivatedAt !== undefined && <StatusTag tone="failed">已停用</StatusTag>}
      </div>

      {nodeMissing && (
        <Card title="节点定位">
          <div className="pm-empty">
            所选{versionLabel}版本中没有节点 <span className="mono">{nodeId}</span>，无法定位。
          </div>
        </Card>
      )}

      <Card
        title="工序节点流程"
        extra={
          <span>
            必含工序覆盖：
            {missingKinds.length === 0 ? "全部覆盖" : `缺 ${missingKinds.join("、")}`}
          </span>
        }
      >
        <div className="pm-flow">
          {nodes.map((node, index) => (
            <div
              key={node.nodeId}
              className={`pm-flow-item${located?.nodeId === node.nodeId ? " pm-flow-item--current" : ""}`}
            >
              {index > 0 && (
                <span className="pm-arrow">
                  <Icon name="arrowRight" size={18} />
                </span>
              )}
              <div className="pm-node">
                <div className="pm-node-head">
                  <span className="pm-node-order">{index + 1}</span>
                  <span className="pm-node-name">{node.processKind}</span>
                </div>
                <div className="pm-node-io mono">{node.nodeId}</div>
                <div className="pm-node-io">输入：{node.inputs.join("、")}</div>
                <div className="pm-node-io">输出：{node.outputs.join("、")}</div>
                <div className="pm-node-io">装备：{node.equipmentRefs.join("、") || "无登记"}</div>
                <div className="pm-node-io">
                  构件：{node.structuralComponentRefs.join("、") || "无登记"}
                </div>
                <div className="pm-node-params">
                  {node.stateParameters.map((parameter) => (
                    <span key={parameter} className="pm-chip">
                      {parameter}
                    </span>
                  ))}
                </div>
                <div className="pm-node-params">
                  {node.monitoringIndicators.map((indicator) => (
                    <span key={indicator} className="pm-chip pm-chip--monitor">
                      {indicator}
                    </span>
                  ))}
                </div>
                <div className="pm-node-evidence">
                  {node.evidence.map((reference) => (
                    <EvidenceLink
                      key={reference.sourceSegmentId}
                      segmentId={reference.sourceSegmentId}
                      sourceVersionRef={reference.sourceVersionRef}
                      referencedBy={node.nodeId}
                    />
                  ))}
                </div>
                <Link className="pm-node-jump" to={projectPath(linkPath(node.nodeId))}>
                  定位该节点
                </Link>
              </div>
            </div>
          ))}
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
          {edgeGroups.size === 0 ? (
            <div className="pm-empty">该模型未登记依赖边</div>
          ) : (
            <ul className="pm-deps">
              {[...edgeGroups.entries()].map(([relationType, edges]) => (
                <li key={relationType} className="pm-dep">
                  <span className="pm-dep-name">{relationType}</span>
                  <span className="pm-dep-desc">
                    {edges.map((edge) => `${edge.fromNodeId} → ${edge.toNodeId}`).join("；")}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
