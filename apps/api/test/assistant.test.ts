import { it, expect } from "vitest";
import { AssistantRequestSchema } from "@riskflow/contracts";
import { activeHttpSystemRouteCatalog, type ApiPortsV1 } from "../src/http.js";
it("请求不允许外部指定执行者、命令或模型，缺服务时不激活", () => {
  const request = {
    kind: "send",
    id: crypto.randomUUID(),
    turnId: crypto.randomUUID(),
    version: 0,
    text: "启动识别",
  };
  expect(AssistantRequestSchema.safeParse(request).success).toBe(true);
  for (const key of ["actorId", "projectId", "branch", "modelRef", "actions"])
    expect(AssistantRequestSchema.safeParse({ ...request, [key]: "injected" }).success).toBe(false);
  const routes = (ports: ApiPortsV1) =>
    activeHttpSystemRouteCatalog(ports).filter((r) => r.kind.startsWith("assistant"));
  expect(routes({})).toHaveLength(0);
  expect(routes({ assistant: {}, projectAccessPresentation: {} } as ApiPortsV1)).toHaveLength(2);
});
