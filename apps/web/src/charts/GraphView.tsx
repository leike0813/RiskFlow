import { useChart } from "./useChart";
import { useChartTheme } from "../theme/DesignSystemProvider";
import type { ChartTheme } from "./types";
import type { EChartsCoreOption } from "echarts/core";

interface NodeStyle {
  color: string;
  textColor: string;
  borderColor?: string;
  borderWidth?: number;
}

/**
 * 图谱节点分类取自入口 Provider 解析出的实际色值——Canvas 不认 var()。
 * 「风险事件」是对象类别而非风险等级，因此用中性色加粗描边区分，不按等级取红色。
 */
export const GRAPH_CATEGORY_STYLES = (theme: ChartTheme): Record<string, NodeStyle> => ({
  工序: { color: theme.primary, textColor: "#ffffff" },
  机理: { color: theme.review, textColor: "#ffffff" },
  风险事件: {
    color: theme.neutralSoft,
    borderColor: theme.textSecondary,
    borderWidth: 2,
    textColor: theme.textSecondary,
  },
  资料证据: {
    color: theme.neutralSoft,
    borderColor: theme.border,
    borderWidth: 1,
    textColor: theme.textSecondary,
  },
  装备构件: { color: theme.border, textColor: theme.text },
});

/** 按业务类别固定列布局；节点与关系多时在图内滚动，布局不随刷新漂移。 */
export function GraphView({
  nodes,
  edges,
  height,
  focusedNodeId,
}: {
  nodes: { id: string; name: string; category: string }[];
  edges: { source: string; target: string; label?: string }[];
  height: number;
  focusedNodeId?: string;
}) {
  const theme = useChartTheme();
  const styles = GRAPH_CATEGORY_STYLES(theme);
  const fallbackStyle: NodeStyle = { color: theme.border, textColor: theme.text };
  const order = [
    "资料证据",
    "工序",
    "机理",
    "风险事件",
    "评估记录",
    "预警信息",
    "处置建议",
    "偏差记录",
    "校准建议",
  ];
  const rank = (category: string) =>
    order.indexOf(category) < 0 ? order.length : order.indexOf(category);
  const categories = [...new Set(nodes.map((node) => node.category))].sort(
    (left, right) => rank(left) - rank(right),
  );
  const positions = new Map<string, { x: number; y: number }>();
  let rowCount = 0;
  for (const [column, category] of categories.entries()) {
    const entries = nodes.filter((node) => node.category === category);
    rowCount = Math.max(rowCount, entries.length);
    entries.forEach((node, row) =>
      positions.set(node.id, { x: column * 220 + 90, y: row * 72 + 36 }),
    );
  }
  const graphHeight = Math.max(height, rowCount * 72 + 40);
  const graphWidth = Math.max(640, categories.length * 220);

  const option: EChartsCoreOption = {
    tooltip: { trigger: "item" },
    series: [
      {
        type: "graph",
        layout: "none",
        roam: true,
        label: {
          show: true,
          position: "inside",
          fontSize: theme.fontSizes?.node,
          width: 140,
          overflow: "break",
          formatter: "{b}",
        },
        edgeLabel: {
          show: true,
          fontSize: theme.fontSizes?.edge,
          color: theme.textSecondary,
          formatter: (p: { data?: { edgeLabel?: string } }) => p.data?.edgeLabel ?? "",
        },
        lineStyle: { color: theme.border, width: 1.2, curveness: 0.08 },
        emphasis: { disabled: true },
        data: nodes.map((n) => {
          const st = styles[n.category] ?? fallbackStyle;
          const focused = focusedNodeId !== undefined && n.id === focusedNodeId;
          return {
            id: n.id,
            name: n.name,
            ...positions.get(n.id),
            symbol: "roundRect",
            symbolSize: [160, 42],
            itemStyle: {
              color: theme.neutralSoft,
              borderColor: focused ? theme.primary : (st.borderColor ?? theme.border),
              borderWidth: focused ? 2.5 : (st.borderWidth ?? 1),
            },
            label: { color: theme.text },
          };
        }),
        links: edges.map((e) => ({
          source: e.source,
          target: e.target,
          edgeLabel: e.label,
        })),
      },
    ],
  };

  const ref = useChart(option, [
    JSON.stringify(nodes),
    JSON.stringify(edges),
    focusedNodeId,
    graphHeight,
    graphWidth,
    theme.primary,
    theme.review,
    theme.neutralSoft,
    theme.text,
    theme.textSecondary,
    theme.border,
    theme.fontSizes?.node,
    theme.fontSizes?.edge,
  ]);
  return (
    <div style={{ overflow: "auto", maxWidth: "100%", maxHeight: height }}>
      <div
        ref={ref}
        style={{ height: graphHeight, width: graphWidth }}
        role="img"
        aria-label="按业务对象类别分列的关联关系"
      />
    </div>
  );
}
