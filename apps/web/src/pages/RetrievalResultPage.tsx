import { makeSafeHttpError } from "../api/http";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Card } from "../components/Card";
import { DataTable } from "../components/DataTable";
import { EvidenceLink } from "../components/EvidenceLink";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { C09HttpError } from "../api/http";
import { useEngineering, useProjectPath, type PageState } from "../api/engineering";
import {
  readRetrievalResult,
  type RetrievalHitView,
  type RetrievalResultView,
} from "../api/operations";
import { StatusTag } from "../components/StatusTag";
import { SectionTabs } from "../components/SectionTabs";
import { identificationTabs } from "./identificationShared";
import "./RetrievalResultPage.css";

const SOURCE_KIND_LABEL: Record<string, string> = {
  "risk-mechanism": "风险机理库",
  "standard-library": "标准规范库",
  "case-library": "案例库",
  "material-text": "公共原文",
};

const textValue = (value: unknown): string => (typeof value === "string" ? value : "");

/** 按当前命中集合的最大融合得分缩放对比条宽度（0–100%），只展示真实数值不做平滑编造。 */
export function retrievalScorePercentV1(value: number, scaleMax: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  const ceiling = scaleMax > 0 ? scaleMax : 1;
  return Math.max(0, Math.min(100, Math.round((value / ceiling) * 100)));
}

/** 融合检索三对比条（向量语义 / BM25 / 融合得分）；条目缺中文名时如实回退不编造。 */
export function HybridRetrievalRankList({ hits }: { readonly hits: readonly RetrievalHitView[] }) {
  if (hits.length === 0) return <div className="rr-empty">暂无检索命中</div>;
  const maxScore = Math.max(
    1,
    ...hits.flatMap((hit) => [hit.denseContribution, hit.bm25Contribution, hit.fusionScore]),
  );
  return (
    <div className="rf-rank-list" data-retrieval-rank-list="true">
      {hits.map((hit) => (
        <article
          key={`${hit.rank}:${hit.sourceKind}:${hit.sourceEntryId}`}
          className="rf-rank-item"
        >
          <div className="rf-rank-item__head">
            <div className="rf-rank-item__title">
              <StatusTag tone="neutral">#{hit.rank}</StatusTag>
              <span>名称未登记</span>
              <span className="rr-subline mono">{hit.sourceEntryId}</span>
            </div>
            <div className="idrun-ref-row">
              <StatusTag tone="running">
                {SOURCE_KIND_LABEL[hit.sourceKind] ?? hit.sourceKind}
              </StatusTag>
              {hit.source?.kind === "material-text" && (
                <EvidenceLink segmentId={hit.source.evidence.locator.sourceSegmentId} />
              )}
            </div>
          </div>
          <div className="rf-rank-bars">
            <div className="rf-rank-meter">
              <div className="rf-rank-meter__row">
                <span>向量语义</span>
                <span className="mono">{hit.denseContribution.toFixed(4)}</span>
              </div>
              <div className="rf-rank-track">
                <div
                  className="rf-rank-fill"
                  style={{ width: `${retrievalScorePercentV1(hit.denseContribution, maxScore)}%` }}
                />
              </div>
            </div>
            <div className="rf-rank-meter">
              <div className="rf-rank-meter__row">
                <span>BM25 关键词</span>
                <span className="mono">{hit.bm25Contribution.toFixed(4)}</span>
              </div>
              <div className="rf-rank-track">
                <div
                  className="rf-rank-fill rf-rank-fill--bm25"
                  style={{ width: `${retrievalScorePercentV1(hit.bm25Contribution, maxScore)}%` }}
                />
              </div>
            </div>
            <div className="rf-rank-meter">
              <div className="rf-rank-meter__row">
                <span>融合得分</span>
                <span className="mono">{hit.fusionScore.toFixed(4)}</span>
              </div>
              <div className="rf-rank-track">
                <div
                  className="rf-rank-fill rf-rank-fill--fused"
                  style={{ width: `${retrievalScorePercentV1(hit.fusionScore, maxScore)}%` }}
                />
              </div>
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}

/**
 * 检索结果查看页：只作为深链目标，按 URL 中的精确 knowledgeQueryResultRef 呈现已登记
 * 检索事实；不提供自由文本检索或任何发起检索的入口。
 */
export default function RetrievalResultPage() {
  const { selector } = useEngineering();
  const projectPath = useProjectPath();
  const [searchParams] = useSearchParams();
  const resultEntityId = searchParams.get("result");
  const resultVersionId = searchParams.get("version");
  const [state, setState] = useState<PageState<RetrievalResultView>>({
    kind: "loading",
    previous: null,
  });

  useEffect(() => {
    if (selector.projectId === null || resultEntityId === null || resultVersionId === null) {
      setState({ kind: "empty" });
      return;
    }
    const projectId = selector.projectId;
    const controller = new AbortController();
    setState({ kind: "loading", previous: null });
    readRetrievalResult(
      projectId,
      {
        kind: "knowledge-query-result",
        reference: { entityId: resultEntityId, versionId: resultVersionId },
      },
      controller.signal,
    )
      .then((value) => setState({ kind: "ready", value }))
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        if (
          error instanceof C09HttpError &&
          (error.error.code === "NOT_FOUND" || error.error.code === "AUTHENTICATION_REQUIRED")
        ) {
          setState({ kind: "forbidden", requiredActions: ["read-project-business-facts"] });
          return;
        }
        setState({
          kind: "error",
          error: makeSafeHttpError({
            code: error instanceof C09HttpError ? error.error.code : ("TERMINAL_FAILURE" as const),
            retryable: error instanceof C09HttpError ? error.error.retryable : false,
          }),
        });
      });
    return () => controller.abort();
  }, [selector.projectId, resultEntityId, resultVersionId]);

  return (
    <>
      <div className="page">
        <div className="page-header">
          <div>
            <div className="page-title">检索结果</div>
            <div className="page-subtitle">本次检索命中的资料、工序与风险机理</div>
          </div>
        </div>

        <SectionTabs items={identificationTabs} />

        {state.kind === "loading" && <Card title="检索结果">加载中…</Card>}
        {state.kind === "empty" && (
          <Card title="检索结果">
            <div className="rr-empty">
              请从<Link to={projectPath("/identification")}>识别任务</Link>查看本次检索结果。
            </div>
          </Card>
        )}
        {state.kind === "forbidden" && (
          <Card title="检索结果">
            <div className="rr-empty">无权访问该检索结果，或结果引用不存在</div>
          </Card>
        )}
        {state.kind === "error" && (
          <Card title="检索结果">
            <div className="rr-empty">检索结果读取失败（{state.error.code}），请稍后重试</div>
          </Card>
        )}

        {state.kind === "ready" && state.value.kind === "hybrid-evidence" && (
          <>
            <Card title="检索命中" extra={<span>命中 {state.value.hits.length} 条</span>}>
              <HybridRetrievalRankList hits={state.value.hits} />
              <DataTable
                columns={[
                  { key: "rank", title: "名次", width: 56, align: "center" },
                  {
                    key: "sourceKind",
                    title: "来源库",
                    render: (row) =>
                      SOURCE_KIND_LABEL[String(row.sourceKind)] ?? String(row.sourceKind),
                  },
                  {
                    key: "sourceEntryId",
                    title: "命中条目",
                    render: (row) => (
                      <div>
                        <div>名称未登记</div>
                        <div className="rr-subline mono">{String(row.sourceEntryId)}</div>
                      </div>
                    ),
                  },
                  {
                    key: "fusionScore",
                    title: "融合得分",
                    align: "right",
                    render: (row) => Number(row.fusionScore).toFixed(4),
                  },
                  {
                    key: "denseContribution",
                    title: "向量贡献",
                    align: "right",
                    render: (row) => Number(row.denseContribution).toFixed(4),
                  },
                  {
                    key: "bm25Contribution",
                    title: "BM25 贡献",
                    align: "right",
                    render: (row) => Number(row.bm25Contribution).toFixed(4),
                  },
                ]}
                rows={state.value.hits.map((hit) => ({ ...hit }))}
              />
              <div className="rr-note">
                排序分数只反映检索匹配度，不参与风险等级、矩阵与预警判定。
              </div>
            </Card>
            <TechnicalDetails
              items={[
                {
                  label: "检索结果",
                  value: `${state.value.knowledgeQueryResultRef.reference.entityId}@${state.value.knowledgeQueryResultRef.reference.versionId}`,
                },
                {
                  label: "检索策略",
                  value: `${state.value.policyRef.entityId}@${state.value.policyRef.versionId}`,
                },
                ...state.value.hits.flatMap((hit) => [
                  { label: "命中条目", value: hit.sourceEntryId },
                  {
                    label: "来源版本",
                    value: `${hit.sourceReleaseRef.reference.entityId}@${hit.sourceReleaseRef.reference.versionId}`,
                  },
                  ...(hit.source?.kind === "material-text"
                    ? [
                        {
                          label: "原件",
                          value: `${hit.source.evidence.originalRef.reference.entityId}@${hit.source.evidence.originalRef.reference.versionId}`,
                        },
                        {
                          label: "解析成果",
                          value: `${hit.source.evidence.parseResultRef.reference.entityId}@${hit.source.evidence.parseResultRef.reference.versionId}`,
                        },
                        { label: "资料段", value: hit.source.evidence.locator.sourceSegmentId },
                      ]
                    : []),
                ]),
              ]}
            />
          </>
        )}

        {state.kind === "ready" && state.value.kind === "relationship-context" && (
          <>
            <Card
              title={`当前工序：${textValue(state.value.currentNode.processKind) || "工序名称未登记"}`}
            >
              <RelationshipNode node={state.value.currentNode} />
            </Card>
            <Card title="邻接工序节点">
              {state.value.neighborNodes.length === 0 ? (
                <div className="rr-empty">无邻接节点</div>
              ) : (
                <DataTable
                  columns={[
                    { key: "processKind", title: "工序" },
                    { key: "relationType", title: "关系类型" },
                    {
                      key: "upstream",
                      title: "方向",
                      render: (row) => (row.upstream === true ? "上游" : "下游"),
                    },
                  ]}
                  rows={state.value.neighborNodes.map((node) => ({ ...node }))}
                />
              )}
            </Card>
            <Card title="入选机理条目">
              {state.value.mechanisms.length === 0 ? (
                <div className="rr-empty">无入选机理条目</div>
              ) : (
                <DataTable
                  columns={[
                    { key: "mechanismType", title: "机理类型" },
                    {
                      key: "mechanismId",
                      title: "机理条目",
                      render: (row) => (
                        <span className="rr-subline mono">{String(row.mechanismId)}</span>
                      ),
                    },
                  ]}
                  rows={state.value.mechanisms.map((mechanism) => ({ ...mechanism }))}
                />
              )}
            </Card>
            <Card title="筛除机理条目">
              {state.value.excludedMechanisms.length === 0 ? (
                <div className="rr-empty">无筛除条目</div>
              ) : (
                <DataTable
                  columns={[
                    { key: "reasonCode", title: "筛除原因码" },
                    {
                      key: "mechanismId",
                      title: "机理条目",
                      render: (row) => (
                        <span className="rr-subline mono">{String(row.mechanismId)}</span>
                      ),
                    },
                  ]}
                  rows={state.value.excludedMechanisms.map((excluded) => ({ ...excluded }))}
                />
              )}
            </Card>
            <TechnicalDetails
              items={[
                {
                  label: "检索结果",
                  value: `${state.value.knowledgeQueryResultRef.reference.entityId}@${state.value.knowledgeQueryResultRef.reference.versionId}`,
                },
                { label: "当前工序", value: state.value.nodeId },
                ...state.value.neighborNodes.flatMap((node) => [
                  { label: "邻接工序", value: textValue(node.nodeId) },
                  { label: "依赖边", value: textValue(node.edgeId) },
                ]),
                {
                  label: "工序模型版本",
                  value: `${state.value.releaseBinding.processModelReleaseRef.reference.entityId}@${state.value.releaseBinding.processModelReleaseRef.reference.versionId}`,
                },
              ]}
            />
          </>
        )}
      </div>
    </>
  );
}

/** 关系上下文当前节点：只呈现契约字段，证据入口走 EvidenceLink。 */
function RelationshipNode({ node }: { node: Record<string, unknown> }) {
  const evidence = Array.isArray(node.evidence) ? node.evidence : [];
  return (
    <dl className="rr-node">
      <dt>工序</dt>
      <dd>{String(node.processKind ?? "")}</dd>
      <dt>输入</dt>
      <dd>{Array.isArray(node.inputs) ? node.inputs.join("、") : ""}</dd>
      <dt>输出</dt>
      <dd>{Array.isArray(node.outputs) ? node.outputs.join("、") : ""}</dd>
      <dt>状态参数</dt>
      <dd>{Array.isArray(node.stateParameters) ? node.stateParameters.join("、") : ""}</dd>
      <dt>监测指标</dt>
      <dd>
        {Array.isArray(node.monitoringIndicators) ? node.monitoringIndicators.join("、") : ""}
      </dd>
      <dt>证据定位</dt>
      <dd>
        {evidence.map((item, index) => {
          const locator =
            typeof item === "object" && item !== null
              ? (item as { locator?: { sourceSegmentId?: unknown } }).locator
              : undefined;
          const segmentId =
            locator !== undefined && typeof locator.sourceSegmentId === "string"
              ? locator.sourceSegmentId
              : null;
          return segmentId === null ? null : <EvidenceLink key={index} segmentId={segmentId} />;
        })}
      </dd>
    </dl>
  );
}
