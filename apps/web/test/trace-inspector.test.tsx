import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";

import { ViewModeProvider } from "../src/app/viewMode.js";
import type { WebContextV1 } from "../src/app/state.js";
import { EngineeringProvider, engineeringContextValueFrom } from "../src/api/engineering.js";
import { makeSafeHttpError } from "../src/api/errors.js";
import { EvidenceProvider } from "../src/components/EvidenceDrawer.js";
import type {
  KindRef,
  RiskRecordDetailView,
  TraceLinkItemView,
  VersionRef,
} from "../src/api/operations.js";
import {
  buildTraceChainNodes,
  TraceChainView,
  traceChainRefs,
  type TraceChainNodeV1,
  type TraceChainRefsV1,
} from "../src/pages/traceChain.js";
import { RiskIdentificationBody } from "../src/components/RiskDetailDrawer.js";
import { InspectorPanel, ViewModeInspector } from "../src/pages/InspectorPanel.js";

const context: WebContextV1 = {
  revision: 1,
  projectId: "project-1",
  spatialScopeRef: null,
  processNodeId: null,
};

const kindRef = (kind: string, entityId: string, versionId: string): KindRef => ({
  kind,
  reference: { entityId, versionId },
});

/** 已读到的风险记录正文：检查器的上游事实来自它，不另找一份记录。 */
const detail: RiskRecordDetailView = {
  processNodeName: "始发段",
  riskRecordRef: kindRef("standardized-risk-record", "record-1", "v2"),
  record: {
    processNodeId: "node-1",
    riskSource: "地层与设备",
    riskFactor: "刀具磨损",
    riskEvent: "开挖面失稳",
    riskElementRelations: [],
    evidenceLocator: { sourceSegmentId: "seg-1" },
    modelConfidence: 0.82,
  },
  riskMechanismEntryIds: ["mech-1"],
  riskMechanismContext: {
    kind: "ready",
    releaseRef: { kind: "knowledge-release", reference: { entityId: "rel-1", versionId: "3" } },
  },
  sourceSegmentIds: ["seg-1"],
  evidenceReferences: [
    { sourceSegmentId: "seg-1", sourceVersionRef: { entityId: "doc-1", versionId: "2" } },
  ],
  compositeConfidence: { value: 0.82, basis: ["model-confidence"] },
  acceptanceDecisionRef: kindRef("review-decision", "decision-1", "1"),
  identificationRunRef: kindRef("identification-run", "run-3", "1"),
  auditTrailRef: kindRef("audit-trail", "audit-1", "1"),
};

const evidenceSources = new Map<string, VersionRef>([
  ["seg-1", { entityId: "doc-1", versionId: "2" }],
]);

const emptyRefs: TraceChainRefsV1 = {
  assessment: undefined,
  warning: undefined,
  recommendation: undefined,
  deviation: undefined,
  calibration: undefined,
};

/** 宿主承载的统一渲染：路由、工程上下文与证据上下文都按生产接线给出。 */
const renderHost = (node: ReactNode): string =>
  renderToStaticMarkup(
    <MemoryRouter>
      <EngineeringProvider value={engineeringContextValueFrom(context, () => undefined)}>
        <EvidenceProvider>{node}</EvidenceProvider>
      </EngineeringProvider>
    </MemoryRouter>,
  );

const renderMode = (node: ReactNode, mode: "simple" | "full"): string =>
  renderToStaticMarkup(
    <MemoryRouter>
      <EngineeringProvider value={engineeringContextValueFrom(context, () => undefined)}>
        <EvidenceProvider>
          <ViewModeProvider accountId="member" systemAdministrator={mode === "full"}>
            {node}
          </ViewModeProvider>
        </EvidenceProvider>
      </EngineeringProvider>
    </MemoryRouter>,
  );

/** 语义钩子的取值：只按钩子取值，不依赖文案与标签结构。 */
const hookValues = (html: string, hook: string): string[] =>
  (html.match(new RegExp(hook + '="([^"]*)"', "g")) ?? []).map((match) =>
    match.slice(hook.length + 2, -1),
  );

describe("追溯链的单一构造点", () => {
  it("链按固定八个环节顺序拼装，未成立的下游环节如实缺席", () => {
    const nodes = buildTraceChainNodes(
      detail,
      evidenceSources,
      emptyRefs,
      (path) => path,
      undefined,
    );
    expect(nodes).toHaveLength(8);
    expect(nodes.map((node) => node.order)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(nodes.map((node) => node.kind)).toEqual([
      "资料段标识",
      "工序节点",
      "风险机理条目",
      "标准化风险记录",
      "风险评估记录",
      "预警信息",
      "处置建议",
      "偏差/校准",
    ]);
    // 上游四个环节取自记录正文，下游四个环节在没有登记链边时如实缺席。
    expect(nodes.slice(0, 4).every((node) => node.absent === undefined)).toBe(true);
    expect(nodes.slice(4).every((node) => node.absent !== undefined)).toBe(true);
  });

  it("链边按关系与种类取下游引用，未登记的环节保持缺席", () => {
    const links: readonly TraceLinkItemView[] = [
      {
        fromRef: kindRef("standardized-risk-record", "record-1", "v2"),
        toRef: kindRef("risk-assessment-record", "assessment-1", "1"),
        relation: "risk-assessment",
      },
      {
        fromRef: kindRef("risk-assessment-record", "assessment-1", "1"),
        toRef: kindRef("warning-record", "warning-1", "1"),
        relation: "assessment-warning",
      },
    ];
    const refs = traceChainRefs(links);
    expect(refs.assessment?.reference.entityId).toBe("assessment-1");
    expect(refs.warning?.reference.entityId).toBe("warning-1");
    const second = kindRef("warning-record", "warning-1", "2");
    const target = { assessmentRecordRef: links[0]!.toRef, warningRecordRef: second };
    expect(traceChainRefs(links, target).warning).toBeUndefined();
    const recommendation = kindRef("response-recommendation", "rec-1", "1");
    expect(
      traceChainRefs(links, { ...target, responseRecommendationRef: recommendation })
        .recommendation,
    ).toEqual(recommendation);
    expect(
      traceChainRefs(
        [
          ...links,
          { fromRef: links[1]!.toRef, toRef: recommendation, relation: "warning-recommendation" },
        ],
        target,
      ).recommendation,
    ).toBeUndefined();
    expect(traceChainRefs([...links, { ...links[1]!, toRef: second }], target).warning).toEqual(
      second,
    );
    expect(refs.recommendation).toBeUndefined();
    expect(refs.deviation).toBeUndefined();
    expect(refs.calibration).toBeUndefined();

    // 已登记的环节不再缺席，未登记的环节仍如实缺席。
    const nodes = buildTraceChainNodes(detail, evidenceSources, refs, (path) => path, undefined);
    expect(nodes[4]?.absent).toBeUndefined();
    expect(nodes[5]?.absent).toBeUndefined();
    expect(nodes[6]?.absent).not.toBeUndefined();
    expect(nodes[7]?.absent).not.toBeUndefined();
  });
});

describe("同屏全链路追溯检查器", () => {
  const chain: readonly TraceChainNodeV1[] = [
    { order: 1, kind: "资料段标识", content: <span data-node="segment" /> },
    { order: 2, kind: "工序节点", content: <span data-node="process" /> },
    { order: 3, kind: "风险机理条目", content: <span data-node="mechanism" /> },
    { order: 4, kind: "标准化风险记录", content: <span data-node="record" /> },
    { order: 5, kind: "风险评估记录", absent: "暂无该环节事实" },
    { order: 6, kind: "预警信息", absent: "暂无该环节事实" },
    { order: 7, kind: "处置建议", absent: "暂无该环节事实" },
    { order: 8, kind: "偏差/校准", absent: "暂无该环节事实" },
  ];

  it("检查器按固定顺序呈现八个环节并唯一承载区域标识", () => {
    const html = renderHost(
      <InspectorPanel
        subject={detail.riskRecordRef}
        chain={chain}
        state={{ kind: "ready", value: [] }}
      />,
    );
    expect(html).toContain('data-region-kind="inspector"');
    expect(hookValues(html, "data-trace-node")).toEqual(["1", "2", "3", "4", "5", "6", "7", "8"]);
    // 未成立环节按既有结果说明缺席。
    expect(hookValues(html, "data-trace-absent")).toEqual(["true", "true", "true", "true"]);
  });

  it("检查器只在完整模式同屏呈现，简洁模式不呈现", () => {
    const full = renderMode(<ViewModeInspector detail={detail} />, "full");
    expect(full).toContain('data-region-kind="inspector"');
    const simple = renderMode(<ViewModeInspector detail={detail} />, "simple");
    expect(simple).not.toContain('data-region-kind="inspector"');
  });

  it("检查器读取失败时呈现真实故障，宿主正文保持已成立状态", () => {
    const html = renderHost(
      <>
        <div data-host-body="record">风险记录正文</div>
        <InspectorPanel
          subject={detail.riskRecordRef}
          chain={[]}
          state={{
            kind: "error",
            error: makeSafeHttpError({ code: "TRANSIENT_FAILURE", retryable: true }),
          }}
          onRetry={() => undefined}
        />
      </>,
    );
    expect(html).toContain('data-host-body="record"');
    expect(html).toContain('data-region-kind="inspector"');
    expect(html).toContain('data-page-state="error"');
  });

  it("检查器无权时呈现真实拒权，宿主正文保持已成立状态", () => {
    const html = renderHost(
      <>
        <div data-host-body="record">风险记录正文</div>
        <InspectorPanel
          subject={detail.riskRecordRef}
          chain={[]}
          state={{ kind: "forbidden", requiredActions: ["read-project-business-facts"] }}
        />
      </>,
    );
    expect(html).toContain('data-host-body="record"');
    expect(html).toContain('data-region-kind="inspector"');
    expect(html).toContain('data-page-state="forbidden"');
  });

  it("S6 识别正文呈现三段因果链且绝不混入评估等级徽标或 P/C", () => {
    const html = renderHost(
      <RiskIdentificationBody detail={detail} evidenceSources={evidenceSources} />,
    );
    expect(html).toContain('data-risk-causal-chain="true"');
    expect(html).toContain("地层与设备");
    expect(html).toContain("刀具磨损");
    expect(html).toContain("开挖面失稳");
    expect(html).not.toContain("risk-badge");
    expect(html).not.toContain("可能性 P");
  });

  it("固定八段追溯链以卡片网格按 1..8 顺序渲染并区分已连边与缺席段", () => {
    const html = renderHost(<TraceChainView chain={chain} />);
    expect(html).toContain('data-trace-chain="true"');
    expect(hookValues(html, "data-trace-node")).toEqual(["1", "2", "3", "4", "5", "6", "7", "8"]);
    expect(hookValues(html, "data-trace-absent")).toEqual(["true", "true", "true", "true"]);
  });

  it("第 5 至 8 段已登记下游具备精确详情链接，检查器提供只读冻结配置引导且无假重放按钮", () => {
    const links: readonly TraceLinkItemView[] = [
      {
        fromRef: kindRef("standardized-risk-record", "record-1", "v2"),
        toRef: kindRef("risk-assessment-record", "assessment-1", "v1"),
        relation: "risk-assessment",
      },
      {
        fromRef: kindRef("risk-assessment-record", "assessment-1", "v1"),
        toRef: kindRef("warning-record", "warning-1", "v3"),
        relation: "assessment-warning",
      },
      {
        fromRef: kindRef("warning-record", "warning-1", "v3"),
        toRef: kindRef("response-recommendation", "rec-1", "v2"),
        relation: "warning-recommendation",
      },
      {
        fromRef: kindRef("feedback", "fb-1", "v1"),
        toRef: kindRef("deviation-record", "dev-1", "v1"),
        relation: "feedback-deviation",
      },
      {
        fromRef: kindRef("deviation-record", "dev-1", "v1"),
        toRef: kindRef("calibration-suggestion", "cal-1", "v4"),
        relation: "deviation-calibration",
      },
    ];
    const refs = traceChainRefs(links);
    const nodes = buildTraceChainNodes(detail, evidenceSources, refs, (path) => path, undefined);
    const html = renderHost(
      <InspectorPanel
        subject={detail.riskRecordRef}
        chain={nodes}
        state={{ kind: "ready", value: links }}
        assessmentRef={refs.assessment}
      />,
    );
    expect(hookValues(html, "data-trace-absent")).toEqual([]);
    expect(html).toContain('data-trace-link-kind="risk-assessment-record"');
    expect(html).toContain('data-trace-link-kind="warning-record"');
    expect(html).toContain("/warnings/warning-1?version=v3");
    expect(html).toContain('data-trace-link-kind="response-recommendation"');
    expect(refs.recommendation?.reference.entityId).toBe("rec-1");
    expect(html).toContain('data-trace-link-kind="deviation-record"');
    expect(html).toContain("recordId=dev-1");
    expect(html).toContain('data-trace-link-kind="calibration-suggestion"');
    expect(html).toContain("recordId=cal-1");
    expect(html).toContain('data-trace-frozen-basis="true"');
    expect(html).not.toContain("重新执行冻结重放核对");
  });
});
