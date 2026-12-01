import { END, START } from "@langchain/langgraph";

const start = { id: START, label: "开始" };
const end = { id: END, label: "结束" };

export function declareRoutedGraphV1<const Node extends string>(
  entry: Node,
  nodes: readonly Node[],
) {
  const wait = "wait";
  const names: Array<Node | typeof wait> = [...nodes, wait];
  const routes: Record<string, Node | typeof wait | typeof END> = { [END]: END };
  for (const name of names) routes[name] = name;
  return {
    entry,
    wait,
    routes,
    stages: [start, ...nodes.map((id) => ({ id, label: id })), { id: wait, label: "等待" }, end],
    edges: [
      { from: START, to: entry },
      ...names.flatMap((from) =>
        [...names, END].map((to) => ({
          from,
          to,
          condition: to === wait ? "等候外部结果" : to === END ? "运行终态" : "当前业务阶段",
        })),
      ),
    ],
  };
}

export function declareLinearGraphV1<const Stage extends { id: string; label: string }>(
  nodes: readonly Stage[],
) {
  const stages = [start, ...nodes, end];
  type Node = Stage["id"] | typeof START | typeof END;
  const transitions = stages
    .slice(1)
    .map((to, index) => [stages[index]!.id, to.id] as [Node, Node]);
  return {
    stages,
    transitions,
    edges: transitions.map(([from, to]) => ({ from, to })),
  };
}
