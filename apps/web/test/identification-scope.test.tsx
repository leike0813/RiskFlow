import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";

import { ViewModeProvider } from "../src/app/viewMode.js";
import type { WebContextV1 } from "../src/app/state.js";
import { EngineeringProvider, engineeringContextValueFrom } from "../src/api/engineering.js";
import { EvidenceAccessBody, EvidenceProvider } from "../src/components/EvidenceDrawer.js";
import { HistoryBatchList, batchGroupsV1 } from "../src/components/HistoryBatchList.js";
import { RiskCard } from "../src/components/RiskCard.js";
import { RiskDetailDrawer, RiskIdentificationBody } from "../src/components/RiskDetailDrawer.js";
import { ExcerptDrawer } from "../src/components/ExcerptDrawer.js";
import ScopedIdentificationPage, {
  historyBatchItemsV1,
  scopedBatchKeyV1,
  scopedCursorForV1,
  scopedFilterKeyV1,
  scopedRecordQueryV1,
} from "../src/pages/identification/ScopedIdentificationPage.js";
import {
  identificationUnitOptions,
  summarizeUnitPreflightsV1,
} from "../src/pages/identification/UnitIdentificationControls.js";
import { StageBar } from "../src/components/StageBar.js";
import { inspectStageEntryV1 } from "../src/pages/IdentificationRunPage.js";
import { HybridRetrievalRankList } from "../src/pages/RetrievalResultPage.js";
import { prepareIdentificationCandidateCorrection } from "../src/api/identificationSupplement.js";
import type {
  IdentificationReviewCandidateView,
  IdentificationRunListItemView,
  RiskRecordDetailView,
} from "../src/api/operations.js";

const scopedContext: WebContextV1 = {
  revision: 3,
  projectId: "project-1",
  spatialScopeRef: {
    kind: "spatial-scope",
    reference: { entityId: "scope-1", versionId: "2" },
  },
  engineeringProcessRef: {
    kind: "engineering-process",
    reference: { entityId: "process-1", versionId: "4" },
  },
};

const unit = {
  businessSpatialScopeRef: scopedContext.spatialScopeRef!,
  engineeringProcessRef: scopedContext.engineeringProcessRef!,
};

const runRef = (entityId: string, versionId: string) => ({
  kind: "identification-run",
  reference: { entityId, versionId },
});

const runItems: IdentificationRunListItemView[] = [
  {
    runRef: runRef("run-3", "1"),
    stage: "I8",
    status: "completed",
    triggerReason: "资料补充后重跑",
    startedBy: "user-1",
    startedAt: "2026-03-03T08:00:00.000Z",
    acceptedCount: 3,
    pendingReviewCount: 0,
    rejectedCount: 0,
  },
  {
    runRef: runRef("run-2", "1"),
    stage: "I7",
    status: "completed",
    startedBy: "user-1",
    startedAt: "2026-03-02T08:00:00.000Z",
    acceptedCount: 1,
    pendingReviewCount: 1,
    rejectedCount: 0,
  },
  {
    runRef: runRef("run-1", "1"),
    stage: "I6",
    status: "retryable-failure",
    startedBy: "user-2",
    startedAt: "2026-03-01T08:00:00.000Z",
    acceptedCount: 0,
    pendingReviewCount: 0,
    rejectedCount: 2,
  },
];

const riskRecordDetail: RiskRecordDetailView = {
  processNodeName: "始发段",
  riskRecordRef: {
    kind: "standardized-risk-record",
    reference: { entityId: "record-1", versionId: "v2" },
  },
  record: {
    processNodeId: "node-1",
    riskSource: "地层与设备",
    riskFactor: "刀具磨损",
    riskEvent: "开挖面失稳",
    riskElementRelations: [{ sourceElement: "刀具", relation: "影响", targetElement: "开挖面" }],
    evidenceLocator: { sourceSegmentId: "seg-1" },
    modelConfidence: 0.82,
  },
  riskMechanismEntryIds: ["mech-1"],
  riskMechanismContext: {
    kind: "ready",
    releaseRef: {
      kind: "knowledge-release",
      reference: { entityId: "rel-1", versionId: "3" },
    },
  },
  sourceSegmentIds: ["seg-1"],
  evidenceReferences: [
    { sourceSegmentId: "seg-1", sourceVersionRef: { entityId: "doc-1", versionId: "2" } },
  ],
  compositeConfidence: { value: 0.82, basis: ["model-confidence", "evidence-consistency"] },
  acceptanceDecisionRef: {
    kind: "review-decision",
    reference: { entityId: "decision-1", versionId: "1" },
  },
  identificationRunRef: runRef("run-3", "1"),
  auditTrailRef: { kind: "audit-trail", reference: { entityId: "audit-1", versionId: "1" } },
};

/** 页面与组件的统一承载：路由、工程上下文与证据上下文都按生产接线给出。 */
const renderScoped = (
  node: ReactNode,
  context: WebContextV1 = scopedContext,
  mode?: "simple" | "full",
): string =>
  renderToStaticMarkup(
    <MemoryRouter>
      <EngineeringProvider value={engineeringContextValueFrom(context, () => undefined)}>
        <EvidenceProvider>
          {mode === undefined ? (
            node
          ) : (
            <ViewModeProvider accountId="member" systemAdministrator={mode === "full"}>
              {node}
            </ViewModeProvider>
          )}
        </EvidenceProvider>
      </EngineeringProvider>
    </MemoryRouter>,
  );

const hrefs = (html: string): string[] =>
  (html.match(/href="[^"]*"/g) ?? []).map((match) => match.slice(6, -1).replace(/&amp;/g, "&"));

/** 语义钩子的取值：只按钩子取值，不依赖文案与标签结构。 */
const hookValues = (html: string, hook: string): string[] =>
  (html.match(new RegExp(hook + '="([^"]*)"', "g")) ?? []).map((match) =>
    match.slice(hook.length + 2, -1),
  );

const contentOf = (html: string, marker: string): string => {
  const index = html.indexOf(marker);
  return index === -1 ? "" : html.slice(index);
};

const fieldContent = (html: string, attribute: string): string => {
  const match = new RegExp(attribute + "[^>]*>([^<]*)<").exec(html);
  return match?.[1] ?? "";
};

describe("识别读面的范围来源", () => {
  it("单元选择只来自已登记的有效空间工序", () => {
    const options = identificationUnitOptions([
      {
        spatialScopeRef: {
          kind: "spatial-scope",
          reference: { entityId: "scope-1", versionId: "2" },
        },
        name: "始发段",
        processes: [
          {
            processRef: {
              kind: "engineering-process",
              reference: { entityId: "process-1", versionId: "4" },
            },
            name: "盾构始发",
            status: "active",
          },
          {
            processRef: {
              kind: "engineering-process",
              reference: { entityId: "process-2", versionId: "1" },
            },
            name: "未启用工序",
            status: "inactive",
          },
        ],
      },
    ]);
    expect(options).toEqual([
      {
        unit: {
          businessSpatialScopeRef: {
            kind: "spatial-scope",
            reference: { entityId: "scope-1", versionId: "2" },
          },
          engineeringProcessRef: {
            kind: "engineering-process",
            reference: { entityId: "process-1", versionId: "4" },
          },
        },
        label: "始发段 · 盾构始发",
        key: "scope-1@2|process-1@4",
      },
    ]);
  });

  it("范围只读自上下文，页面内没有工程、评估单元或工序的选择器", () => {
    const html = renderScoped(<ScopedIdentificationPage />);
    // 三项范围都按上下文呈现
    expect(html).toContain('data-fact="当前工程"');
    expect(html).toContain('data-fact="当前评估单元"');
    expect(html).toContain('data-fact="本次工序"');
    expect(html).not.toContain("scope-1");
    expect(html).not.toContain("process-1");
    // 页面内唯一的筛选是验收方式：范围没有页面内写入口
    expect(hookValues(html, "data-filter")).toEqual(["acceptance-kind"]);
    expect(html).not.toContain("data-scope-write");
  });

  it("默认按当前单元读取风险记录", () => {
    const html = renderScoped(<ScopedIdentificationPage />);
    expect(html).toContain('data-scope-narrowed="true"');
    expect(html).toContain('data-fact="当前评估单元"');
    // 请求条件里没有空间范围：评估单元没有对应的过滤条件
    const query = scopedRecordQueryV1({
      unit,
      identificationRunRef: runItems[0]!.runRef,
      acceptanceKind: "",
      cursor: undefined,
    });
    expect(Object.keys(query).sort()).toEqual(["identificationRunRef", "unit"]);
  });

  it("清单请求只用读面支持的收窄条件", () => {
    const query = scopedRecordQueryV1({
      unit,
      identificationRunRef: runItems[0]!.runRef,
      acceptanceKind: "review",
      cursor: "cursor-1",
    });
    expect(query).toEqual({
      cursor: "cursor-1",
      unit,
      acceptanceKind: "review",
      identificationRunRef: runItems[0]!.runRef,
    });
    // 没有工序与批次时不过滤
    expect(
      scopedRecordQueryV1({
        unit: undefined,
        identificationRunRef: null,
        acceptanceKind: "",
        cursor: undefined,
      }),
    ).toEqual({});
  });

  it("条件变化回到首屏并清空旧游标", () => {
    const key = scopedFilterKeyV1({
      unitKey: JSON.stringify(unit),
      batchKey: "",
      acceptanceKind: "",
      revision: 3,
    });
    expect(scopedCursorForV1({ key, cursor: "cursor-1" }, key)).toBe("cursor-1");
    expect(scopedCursorForV1({ key, cursor: "cursor-1" }, key + "|other")).toBeUndefined();
    // 单元、批次与范围修订各自变化都得到新的条件键
    expect(
      scopedFilterKeyV1({
        unitKey: "another-unit",
        batchKey: "",
        acceptanceKind: "",
        revision: 3,
      }),
    ).not.toBe(key);
    expect(
      scopedFilterKeyV1({
        unitKey: JSON.stringify(unit),
        batchKey: "identification-run:run-3@1",
        acceptanceKind: "",
        revision: 3,
      }),
    ).not.toBe(key);
  });
});

describe("识别候选修正命令", () => {
  const candidate: IdentificationReviewCandidateView = {
    candidateRef: {
      kind: "content-artifact",
      reference: { entityId: "candidate-1", versionId: "1" },
    },
    candidateId: "candidate-1",
    candidateVersion: 1,
    nodeId: "node-1",
    output: {
      riskSource: "地层",
      riskFactor: "沉降",
      riskEvent: "地表沉降超限",
      riskElementRelations: [{ sourceElement: "地层", relation: "导致", targetElement: "沉降" }],
      evidenceLocator: { sourceSegmentId: "segment-1" },
      modelConfidence: 0.8,
    },
    correctionSource: {
      sourceCandidateSetRef: {
        kind: "identification-candidate-set",
        reference: { entityId: "candidate-set-1", versionId: "1" },
      },
      sourceValidatedCandidateSetRef: {
        kind: "validated-candidate-set",
        reference: { entityId: "validated-set-1", versionId: "1" },
      },
    },
  };
  const groupRef = {
    kind: "identification-group" as const,
    reference: { entityId: "group-1", versionId: "1" },
  };
  const unit = {
    businessSpatialScopeRef: {
      kind: "spatial-scope" as const,
      reference: { entityId: "scope-1", versionId: "1" },
    },
    engineeringProcessRef: {
      kind: "engineering-process" as const,
      reference: { entityId: "process-1", versionId: "1" },
    },
  };

  it("uses the exact group, source sets, and candidate in the supplement command", () => {
    const request = prepareIdentificationCandidateCorrection(
      "project-1",
      unit,
      groupRef,
      candidate,
      {
        riskEvent: "地表沉降达到控制阈值",
      },
    );
    expect(request.branch).toBe("risk-identification.supplement");
    expect(request.envelope.unit).toEqual(unit);
    expect(request.envelope.payload).toMatchObject({
      kind: "result-correction",
      groupRef,
      ...candidate.correctionSource,
      candidateRef: candidate.candidateRef,
      changes: { riskEvent: "地表沉降达到控制阈值" },
    });
  });

  it("rejects candidates without their registered correction sources", () => {
    const { correctionSource, ...withoutSources } = candidate;
    expect(correctionSource).toBeDefined();
    expect(() =>
      prepareIdentificationCandidateCorrection("project-1", unit, groupRef, withoutSources, {
        riskEvent: "修正事件",
      }),
    ).toThrow();
  });
});

describe("识别批次的本次与历史回看", () => {
  it("批次按读面顺序区分本次批次与历史批次", () => {
    const items = historyBatchItemsV1(runItems);
    const groups = batchGroupsV1(items, items[0]!.batchRef);
    expect(groups.current?.batchRef.entityId).toBe("run-3");
    expect(groups.history.map((item) => item.batchRef.entityId)).toEqual(["run-2", "run-1"]);
    // 缺省本次引用时以读面给出的第一条为准
    const fallback = batchGroupsV1(items, null);
    expect(fallback.current?.batchRef.entityId).toBe("run-3");
    expect(fallback.history.length).toBe(2);
  });

  it("批次列表只呈现运行目录读面给出的条目", () => {
    const items = historyBatchItemsV1(runItems);
    const html = renderScoped(
      <HistoryBatchList
        items={items}
        activeRef={items[1]!.batchRef}
        currentRef={items[0]!.batchRef}
        onSelect={() => undefined}
        state={{ kind: "ready", value: items }}
      />,
    );
    expect(html).toContain('data-batch-list="true"');
    expect(html).toContain('data-batch-group="current"');
    expect(html).toContain('data-batch-group="history"');
    expect(hookValues(html, "data-batch-ref")).toEqual([
      "identification-run:run-3@1",
      "identification-run:run-2@1",
      "identification-run:run-1@1",
    ]);
    // 选中的批次被标记，历史与失败状态不折叠消失
    expect(hookValues(html, "data-batch-active")).toEqual(["false", "true", "false"]);
  });

  it("翻到更早一页后本次批次仍以首屏为准", () => {
    const items = historyBatchItemsV1(runItems);
    // 更早一页里没有首屏的本次批次：该页条目全部是历史批次，不把该页第一条当作本次批次。
    const groups = batchGroupsV1(items.slice(1), items[0]!.batchRef);
    expect(groups.current).toBeUndefined();
    expect(groups.history.map((item) => item.batchRef.entityId)).toEqual(["run-2", "run-1"]);
  });

  it("批次选择只改变清单的批次引用，不改变范围条件", () => {
    const withoutBatch = scopedRecordQueryV1({
      unit,
      identificationRunRef: null,
      acceptanceKind: "",
      cursor: undefined,
    });
    const withBatch = scopedRecordQueryV1({
      unit,
      identificationRunRef: runItems[0]!.runRef,
      acceptanceKind: "",
      cursor: undefined,
    });
    expect(withBatch.unit).toBe(withoutBatch.unit);
    expect(withBatch.identificationRunRef).toEqual(runItems[0]!.runRef);
    expect(scopedBatchKeyV1(runItems[0]!.runRef)).toBe("identification-run:run-3@1");
  });
});

describe("风险卡片与识别侧正文", () => {
  it("卡片首列是业务事实，内部编号只在可复制的辅助详情里", () => {
    const html = renderScoped(
      <RiskCard
        subject={{ kind: "standardized-risk-record", entityId: "record-1", versionId: "v2" }}
        title="开挖面失稳"
        summary="置信度依据：模型置信度 · 证据一致性"
        level={undefined}
        state="现行"
        superseded={false}
        processNodeName="始发段"
        acceptanceKind="review"
        confidence={0.82}
        onOpenDetail={() => undefined}
      />,
      scopedContext,
      "full",
    );
    expect(html).toContain('data-risk-card="true"');
    expect(fieldContent(html, 'data-risk-card-field="title"')).toBe("开挖面失稳");
    // 首列不出现内部标识
    expect(fieldContent(html, 'data-risk-card-field="title"')).not.toContain("record-1");
    // 完整视图才展示内部编号与精确版本，并提供复制入口
    const technical = contentOf(html, 'data-risk-card-technical="true"');
    expect(technical).toContain("record-1");
    expect(technical).toContain("v2");
    expect(technical).toContain('data-copy-control="true"');
    // 识别侧没有等级事实：前端不推算等级
    expect(html).toContain('data-risk-card-level="absent"');
  });

  it("识别侧正文只有识别事实，不混入评估域入口", () => {
    const html = renderScoped(
      <RiskIdentificationBody
        detail={riskRecordDetail}
        evidenceSources={new Map([["seg-1", { entityId: "doc-1", versionId: "2" }]])}
        traceHref="/identification/records/record-1?version=v2&tab=trace"
      />,
    );
    expect(html).toContain('data-risk-body="identification"');
    expect(html).toContain('data-risk-body-envelope="identification"');
    // 识别事实来自同一精确版本
    expect(html).toContain("开挖面失稳");
    expect(html).toContain("地层与设备");
    // 评估、预警与处置入口不在识别侧正文里
    expect(html).not.toContain("/assessment");
    expect(html).not.toContain("/warnings");
    // 内部编号与版本进入辅助详情
    const technical = contentOf(html, 'data-risk-body-technical="true"');
    expect(technical).toContain("record-1");
    expect(technical).toContain("v2");
  });

  it("机理条目读取失败时只有宿主提供重试才渲染重试控件", () => {
    const unavailable: RiskRecordDetailView = {
      ...riskRecordDetail,
      riskMechanismContext: {
        kind: "unavailable",
        error: {
          stageCode: "knowledge-read",
          occurredAt: "2026-03-03T08:00:00.000Z",
          causalRunId: "run-3",
          code: "UNSUPPORTED_CONTRACT",
          category: "technical",
          retryable: true,
          schemaVersion: "1",
        },
      },
    };
    const sources = new Map([["seg-1", { entityId: "doc-1", versionId: "2" }]]);
    const withRetry = renderScoped(
      <RiskIdentificationBody
        detail={unavailable}
        evidenceSources={sources}
        onRetry={() => undefined}
      />,
    );
    expect(withRetry).toContain('data-mechanism-retry="true"');
    // 宿主没有重试入口时不渲染控件：不允许出现点击无效的按钮。
    const withoutRetry = renderScoped(
      <RiskIdentificationBody detail={unavailable} evidenceSources={sources} />,
    );
    expect(withoutRetry).not.toContain('data-mechanism-retry="true"');
  });

  it("抽屉按精确引用打开并给出精确地址链接", () => {
    const html = renderScoped(
      <RiskDetailDrawer
        open={true}
        subject={{ kind: "standardized-risk-record", entityId: "record-1", versionId: "v2" }}
        returnFocus={{ focus: () => undefined } as unknown as HTMLElement}
        onClose={() => undefined}
      />,
    );
    expect(html).toContain('data-risk-detail-drawer="open"');
    expect(html).toContain('data-risk-detail-drawer-return-focus="true"');
    const links = hrefs(html);
    expect(links.some((href) => href.includes("/identification/records/record-1"))).toBe(true);
    expect(links.some((href) => href.includes("version=v2"))).toBe(true);
    expect(links.some((href) => href.includes("tab=trace"))).toBe(true);
  });

  it("抽屉关闭时不承载任何内容", () => {
    const html = renderScoped(
      <RiskDetailDrawer open={false} subject={null} onClose={() => undefined} />,
    );
    expect(html).toBe("");
  });
});

describe("依据抽屉的脱敏两态", () => {
  it("无授权只呈现定位摘要与固定脱敏", () => {
    const html = renderScoped(
      <EvidenceAccessBody
        target={{
          segmentId: "seg-1",
          sourceVersionRef: { entityId: "doc-1", versionId: "2" },
          referencedBy: "record-1",
        }}
        state={{ kind: "redacted" }}
      />,
    );
    expect(html).toContain('data-evidence-state="redacted"');
    expect(hookValues(html, "data-evidence-field")).toEqual([
      "segment-id",
      "redacted",
      "referenced-by",
    ]);
  });

  it("有授权也只呈现定位摘要，不呈现段正文原文", () => {
    const html = renderScoped(
      <EvidenceAccessBody
        target={{
          segmentId: "seg-1",
          sourceVersionRef: { entityId: "doc-1", versionId: "2" },
          referencedBy: "record-1",
        }}
        state={{
          kind: "ready",
          item: {
            evidenceReference: {
              sourceSegmentId: "seg-1",
              sourceVersionRef: { entityId: "doc-1", versionId: "2" },
            },
            sourceVersionRef: {
              kind: "source-version",
              reference: { entityId: "doc-1", versionId: "2" },
            },
            sourceSegmentSetRef: {
              kind: "source-segment-set",
              reference: { entityId: "set-1", versionId: "1" },
            },
            sourceAccessGrantRef: {
              kind: "source-access-grant",
              reference: { entityId: "grant-1", versionId: "1" },
            },
            segment: {
              sourceSegmentId: "seg-1",
              chapterId: "chapter-1",
              segmentId: "seg-1",
              kind: "chapter",
              headingPath: ["第 3 章", "3.2 刀具磨损"],
            },
          },
        }}
      />,
    );
    expect(html).toContain('data-evidence-state="ready"');
    expect(hookValues(html, "data-evidence-field")).toEqual([
      "segment-id",
      "heading-path",
      "source-version",
      "source-link",
      "referenced-by",
    ]);
  });

  it("没有来源版本引用时不发起取数", () => {
    const html = renderScoped(
      <ExcerptDrawer open={true} target={{ segmentId: "seg-1" }} onClose={() => undefined} />,
    );
    expect(html).toContain('data-drawer="excerpt"');
    expect(hookValues(html, "data-evidence-field")).toEqual(["segment-id", "no-source-version"]);
  });

  it("依据抽屉关闭时不承载内容", () => {
    const html = renderScoped(
      <ExcerptDrawer open={false} target={null} onClose={() => undefined} />,
    );
    expect(html).toBe("");
  });
});

describe("简洁视图下的范围化读面", () => {
  it("简洁视图隐藏技术编号，完整视图提供复制入口", () => {
    const items = historyBatchItemsV1(runItems);
    const card = (
      <RiskCard
        subject={{ kind: "standardized-risk-record", entityId: "record-1", versionId: "v2" }}
        title="开挖面失稳"
        summary="置信度依据：模型置信度"
        level={undefined}
        state="现行"
        superseded={false}
        processNodeName="始发段"
        acceptanceKind="review"
        confidence={0.82}
        onOpenDetail={() => undefined}
      />
    );
    const html = renderScoped(
      <>
        <ScopedIdentificationPage />
        {card}
        <HistoryBatchList
          items={items}
          activeRef={null}
          currentRef={items[0]!.batchRef}
          onSelect={() => undefined}
          state={{ kind: "ready", value: items }}
        />
      </>,
      scopedContext,
      "simple",
    );
    expect(html).toContain('data-scope-reading="true"');
    expect(html).toContain('data-fact="本次工序"');
    expect(html).toContain('data-batch-list="true"');
    expect(html).toContain('data-batch-group="history"');
    // 简洁视图隐藏内部编号与复制控件。
    expect(html).not.toContain('data-copy-control="true"');
    expect(html).not.toContain("record-1");

    const complete = renderScoped(
      <>
        <ScopedIdentificationPage />
        {card}
        <HistoryBatchList
          items={items}
          activeRef={null}
          currentRef={items[0]!.batchRef}
          onSelect={() => undefined}
          state={{ kind: "ready", value: items }}
        />
      </>,
      scopedContext,
      "full",
    );
    expect(complete).toContain('data-copy-control="true"');
    expect(complete).toContain("record-1");
  });
});

describe("S3 按单元预检、阶段检查器与融合检索对比条", () => {
  it("多单元预检汇总时，单单元缺项不阻塞其余可启动单元", () => {
    const preflights = new Map([
      [
        "unit-1",
        {
          result: {
            canStart: false,
            missing: ["缺少地质勘察报告"],
            readableSegmentCount: 0,
            unboundSegmentCount: 0,
          },
        },
      ],
      [
        "unit-2",
        {
          result: {
            canStart: true,
            missing: [],
            readableSegmentCount: 12,
            unboundSegmentCount: 3,
          },
        },
      ],
    ]);
    expect(
      summarizeUnitPreflightsV1([{ key: "unit-1" }, { key: "unit-2" }], preflights, {}),
    ).toEqual({
      checkedCount: 2,
      startableCount: 1,
      blockedCount: 1,
      submittedCount: 0,
    });
  });

  it("等待规则选择的单元在选定前不可续办", () => {
    const option = { key: "unit" };
    const rule = {
      releaseRef: {
        kind: "knowledge-release" as const,
        reference: { entityId: "a", versionId: "1" },
      },
      name: "缩径转换核查",
      publishedAt: "2026-12-23T00:00:00Z",
    };
    const result = {
      unit,
      canStart: false,
      resumeKnowledge: { entityId: "run", versionId: "1" },
      ruleOptions: [rule, { ...rule, name: "综合核查" }],
      missing: [],
      readableSegmentCount: 1,
      unboundSegmentCount: 0,
    };
    expect(
      summarizeUnitPreflightsV1([option], new Map([[option.key, { result }]]), {}).startableCount,
    ).toBe(0);
    expect(
      summarizeUnitPreflightsV1([option], new Map([[option.key, { result, rule }]]), {})
        .startableCount,
    ).toBe(1);
  });

  it("阶段检查器仅呈现真实字段且 StageBar 支持交互网格与旧只读列表向后兼容", () => {
    const inspected = inspectStageEntryV1("I3", [
      { stage: "I3", status: "retryable-failure", failureCode: "AGENT_TIMEOUT", retryable: true },
    ]);
    expect(inspected).toEqual({
      stage: "I3",
      label: "检索与 Agent 审阅",
      status: "retryable-failure",
      statusLabel: "可重试失败",
      failureCode: "AGENT_TIMEOUT",
      retryable: true,
    });
    expect("at" in inspected).toBe(false);
    expect("note" in inspected).toBe(false);

    const interactiveHtml = renderToStaticMarkup(
      <StageBar
        stages={[
          { id: "I0", code: "I0", label: "资料准备", status: "done" },
          { id: "I3", code: "I3", label: "检索审阅", status: "waiting" },
        ]}
        selectedId="I3"
        onSelect={() => undefined}
      />,
    );
    expect(interactiveHtml).toContain('aria-pressed="true"');
    expect(interactiveHtml).toContain("rf-stage-grid");

    const readonlyHtml = renderToStaticMarkup(
      <StageBar stages={[{ id: "I0", label: "资料准备", status: "done" }]} />,
    );
    expect(readonlyHtml).toContain("<ol");
  });

  it("融合检索对比条呈现真实三项得分且缺失中文条目名时如实回退", () => {
    const html = renderScoped(
      <HybridRetrievalRankList
        hits={[
          {
            rank: 1,
            sourceKind: "risk-mechanism",
            sourceEntryId: "mech-entry-01",
            sourceReleaseRef: {
              kind: "knowledge-release",
              reference: { entityId: "rel-1", versionId: "1" },
            },
            denseContribution: 0.62,
            bm25Contribution: 0.24,
            fusionScore: 0.86,
          },
        ]}
      />,
    );
    expect(html).toContain('data-retrieval-rank-list="true"');
    expect(html).toContain("名称未登记");
    expect(html).toContain("mech-entry-01");
    expect(html).toContain("0.6200");
    expect(html).toContain("0.2400");
    expect(html).toContain("0.8600");
  });
});
