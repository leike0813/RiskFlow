import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Card } from "../components/Card";
import { GraphLegend } from "../components/GraphLegend";
import { PageStateView } from "../components/PageStateView";
import { SectionTabs } from "../components/SectionTabs";
import { TechnicalDetails } from "../components/TechnicalDetails";
import { GraphView } from "../charts/GraphView";
import { usePageQuery, useProjectPath } from "../api/engineering";
import {
  listRiskRecords,
  readAssociationGraphLinks,
  readRiskRecord,
  type KindRef,
  type RiskRecordCatalogPageView,
  type TraceLinkItemView,
} from "../api/operations";
import { IDENTIFICATION_ROUTE_TITLES, identificationTabs } from "./identificationShared";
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

type GraphResult =
  | { readonly kind: "no-subject" }
  | {
      readonly kind: "graph";
      readonly subject: KindRef;
      readonly subjectName: string;
      readonly links: TraceLinkItemView[];
    };

const refNodeId = (ref: KindRef) =>
  JSON.stringify([ref.kind, ref.reference.entityId, ref.reference.versionId]);

/**
 * 关联图区：以 ?subject=<记录标识>（可选 version）为主体读取可证明链边。
 *
 * 主体按裸身份定向解析到精确记录引用，不经目录首页定位；链边读尽全部有界页后才呈现完整图，
 * 后续页失败按原结构化失败收口，不把前页称作完整图。
 */
function GraphSection({ subject, version }: { subject: string | null; version: string | null }) {
  const projectPath = useProjectPath();
  const { state, retry } = usePageQuery<GraphResult>(
    async (projectId, signal) => {
      if (subject === null || subject.trim().length === 0) return { kind: "no-subject" };
      const detail =
        version === null
          ? await readRiskRecord(projectId, { riskRecordId: subject }, signal)
          : await readRiskRecord(
              projectId,
              {
                riskRecordRef: {
                  kind: "standardized-risk-record",
                  reference: { entityId: subject, versionId: version },
                },
              },
              signal,
            );
      const links = await readAssociationGraphLinks(projectId, detail.riskRecordRef, signal);
      return {
        kind: "graph",
        subject: detail.riskRecordRef,
        subjectName: detail.record.riskEvent,
        links,
      };
    },
    [subject, version],
  );

  return (
    <PageStateView
      state={state}
      title={IDENTIFICATION_ROUTE_TITLES["/identification/graph"]}
      emptyMessage="该风险记录暂无关联关系"
      forbiddenHint="无法查看该风险记录的关联关系，请确认访问范围或返回风险记录列表"
      onRetry={retry}
    >
      {(result) => {
        if (result.kind === "no-subject") {
          return (
            <Card title={IDENTIFICATION_ROUTE_TITLES["/identification/graph"]}>
              <p className="graph-hint">请在上方选择一条风险记录，查看它与其他业务对象的关系。</p>
            </Card>
          );
        }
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
        return (
          <Card title="关联关系" extra={<GraphLegend categories={categories} />}>
            <p className="graph-hint">
              {result.subjectName}：查看资料证据、工序、评估与处置之间的关系。可拖动节点、滚轮缩放。
            </p>
            <GraphView nodes={nodes} edges={edges} height={480} />
            <ul className="graph-node-links">
              {nodes.map((node) => {
                const { entityId, versionId } = node.ref.reference;
                const deepLink =
                  node.ref.kind === "standardized-risk-record"
                    ? `/identification/records/${encodeURIComponent(entityId)}?version=${encodeURIComponent(versionId)}`
                    : undefined;
                return (
                  <li key={node.id}>
                    <span className="graph-node-kind">{node.name}</span>
                    {deepLink === undefined ? (
                      <span className="graph-hint">{node.category}</span>
                    ) : (
                      <Link to={projectPath(deepLink)}>查看风险记录</Link>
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
              <Link to={projectPath("/identification/records")}>前往风险记录列表</Link>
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
function SubjectSelector({ subject }: { subject: string | null }) {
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
              value={subject ?? ""}
              onChange={(event) => {
                const entityId = event.target.value;
                navigate(
                  projectPath(
                    entityId === ""
                      ? "/identification/graph"
                      : `/identification/graph?subject=${encodeURIComponent(entityId)}`,
                  ),
                );
              }}
              aria-label="选择风险记录"
            >
              <option value="">未选择风险记录</option>
              {page.items.map((item) => (
                <option
                  key={item.riskRecordRef.reference.entityId}
                  value={item.riskRecordRef.reference.entityId}
                >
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
            <Link to={projectPath("/identification/records")}>前往风险记录列表</Link>
          </div>
        </Card>
      )}
    </PageStateView>
  );
}

export default function AssociationGraphPage() {
  const [searchParams] = useSearchParams();
  const subject = searchParams.get("subject");
  const version = searchParams.get("version");

  return (
    <>
      <div className="page">
        <header className="page-header">
          <div>
            <h1 className="page-title">{IDENTIFICATION_ROUTE_TITLES["/identification/graph"]}</h1>
            <p className="page-subtitle">从资料证据、工序与风险记录追踪评估和处置结果</p>
          </div>
        </header>
        <SectionTabs items={identificationTabs} />

        <SubjectSelector subject={subject} />
        <div style={{ marginTop: 16 }}>
          <GraphSection subject={subject} version={version} />
        </div>
      </div>
    </>
  );
}
