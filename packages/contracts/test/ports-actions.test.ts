import { describe, expect, it } from "vitest";

import {
  BRANCH_REQUIRED_ACTIONS_V1,
  ENGINEERING_DATA_REGISTER_SOURCE_DELIVERY_REQUIRED_ACTIONS,
  INTERNAL_STEP_ACTION_V1,
  MODULE_BRANCH_V1_VALUES,
  ModuleBranchV1Schema,
  PROJECTION_SEARCH_REQUIRED_ACTIONS,
  PROJECTION_SUBSCRIBE_REQUIRED_ACTIONS,
  RISK_ASSESSMENT_ACCEPT_SCORING_REQUIRED_ACTIONS,
  requiredActionsForBranchV1,
  type ModuleBranchV1,
} from "../src/ports/index.js";

/** 已退场分支标识：解析必须稳定失败，MUST NOT 按空动作放行。 */
const RETIRED_BRANCHES = [
  "knowledge-modeling.request-review",
  "review-audit.request-review",
  "review-audit.decide-review",
  "review-audit.queue-read",
  "review-todo.read",
  "engineering-data.source-original-read",
  "engineering-data.read-result",
  "engineering-data.context-read",
  "review-audit.verify-knowledge-revision-approval",
] as const satisfies readonly ModuleBranchV1[];

describe("契约层动作声明", () => {
  it("分支清单是唯一事实源且三段闭合", () => {
    expect(new Set(MODULE_BRANCH_V1_VALUES).size).toBe(MODULE_BRANCH_V1_VALUES.length);
    for (const branch of MODULE_BRANCH_V1_VALUES) {
      expect(ModuleBranchV1Schema.parse(branch)).toBe(branch);
    }
    for (const branch of Object.keys(BRANCH_REQUIRED_ACTIONS_V1)) {
      expect(MODULE_BRANCH_V1_VALUES).toContain(branch);
    }
    for (const branch of Object.keys(INTERNAL_STEP_ACTION_V1)) {
      expect(MODULE_BRANCH_V1_VALUES).toContain(branch);
      expect(Object.hasOwn(BRANCH_REQUIRED_ACTIONS_V1, branch)).toBe(true);
    }
  });

  it("可解析分支返回声明动作且与解析索引一致", () => {
    for (const [branch, declared] of Object.entries(BRANCH_REQUIRED_ACTIONS_V1)) {
      expect(requiredActionsForBranchV1(branch as ModuleBranchV1)).toEqual(declared);
    }
  });

  it("对外命令常量与解析入口一致", () => {
    expect(requiredActionsForBranchV1("engineering-data.register-source-delivery")).toEqual(
      ENGINEERING_DATA_REGISTER_SOURCE_DELIVERY_REQUIRED_ACTIONS,
    );
    expect(requiredActionsForBranchV1("risk-assessment.accept-scoring")).toEqual(
      RISK_ASSESSMENT_ACCEPT_SCORING_REQUIRED_ACTIONS,
    );
    expect(requiredActionsForBranchV1("projection.search")).toEqual(
      PROJECTION_SEARCH_REQUIRED_ACTIONS,
    );
    // SSE 系统路由 riskflow_subscribe 仍按该分支签发与复验授权；同名 HTTP 查询端点已退场。
    expect(requiredActionsForBranchV1("projection.subscribe")).toEqual(
      PROJECTION_SUBSCRIBE_REQUIRED_ACTIONS,
    );
  });

  it("已退场分支标识只读解析、不再签发", () => {
    for (const branch of RETIRED_BRANCHES) {
      expect(MODULE_BRANCH_V1_VALUES).toContain(branch);
      expect(Object.hasOwn(BRANCH_REQUIRED_ACTIONS_V1, branch)).toBe(false);
      expect(() => requiredActionsForBranchV1(branch)).toThrow();
    }
  });

  it("清单外分支被拒绝", () => {
    expect(ModuleBranchV1Schema.safeParse("engineering-data.unknown-branch").success).toBe(false);
    expect(() =>
      requiredActionsForBranchV1("engineering-data.unknown-branch" as ModuleBranchV1),
    ).toThrow();
  });
});
