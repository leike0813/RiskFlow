import { describe, expect, it } from "vitest";

import { MODULE_BRANCH_ACTION_V1 } from "@riskflow/contracts/ports";
import {
  ACCESS_POLICY_HISTORY_VERSIONS,
  ACCESS_POLICY_REF_V1,
  ACCESS_POLICY_VERSION,
  AccessErrorV1Schema,
  AuthorizationRequestV1Schema,
  DisplayNameV1Schema,
  LoginCommandV1Schema,
  PasswordV1Schema,
  PROJECT_ROLE_ACTIONS_V1,
  ReadSessionCommandV1Schema,
  SessionCommandV1Schema,
  SessionMetadataV1Schema,
  SessionResultV1Schema,
  SYSTEM_GRANT_ACTIONS_V1,
  actionsForBranches,
  actionsForRole,
  actionsForRoles,
  assertSpatialScopeTree,
  allSpatialScopesCovered,
  branchActions,
  branchesForActions,
  evaluateSourceAccess,
  grantsBranchActions,
  isActionAllowed,
  isAuthorizationSubset,
  isBranchAllowed,
  isRegisteredAccessPolicyVersion,
  isSpatialScopeCovered,
  memberRoleFromStoredRoles,
  projectionAccess,
  projectRolesFromStoredRoles,
  type SpatialScopeNodeV1,
} from "../src/access/index.js";
import {
  MemberRoleV1Schema,
  SpatialScopeRefSetV1Schema,
} from "@riskflow/contracts/engineering-workspace";
import {
  ACTION_V1_VALUES,
  PresetRoleV1Schema,
  ProjectRoleV1Schema,
} from "@riskflow/contracts/vocabulary";

const scope = (scopeId: string, revisionId: string, parentScopeId?: string) => ({
  kind: "spatial-scope" as const,
  reference: { entityId: scopeId, versionId: revisionId },
  ...(parentScopeId === undefined ? {} : { parentScopeId }),
});

const administratorActions = actionsForRole("project-administrator");
const operatorActions = actionsForRole("operator");

describe("access domain", () => {
  it("role action policy", () => {
    const allBranches = Object.keys(MODULE_BRANCH_ACTION_V1) as Array<
      keyof typeof MODULE_BRANCH_ACTION_V1
    >;
    expect(PresetRoleV1Schema.safeParse("unapproved-role").success).toBe(false);
    // 两个工程角色各自持有动作平表：管理员 25 项，操作员 15 项。
    expect(administratorActions).toHaveLength(25);
    expect(operatorActions).toHaveLength(15);
    expect(new Set(administratorActions).size).toBe(administratorActions.length);
    expect(new Set(operatorActions).size).toBe(operatorActions.length);
    // 分支声明的全部动作都必须在闭合动作枚举内。
    expect(
      Object.values(MODULE_BRANCH_ACTION_V1)
        .flat()
        .filter((action) => !(ACTION_V1_VALUES as readonly string[]).includes(action)),
    ).toEqual([]);
    // 判权单位是动作：持有动作即放行对应分支，缺少任一动作即拒绝。
    expect(isActionAllowed(["operator"], "read-project-business-facts")).toBe(true);
    expect(isActionAllowed(["operator"], "accept-identification-results")).toBe(false);
    expect(branchActions("review-audit.decide-review")).toEqual([
      "accept-identification-results",
      "accept-or-revise-scoring",
      "adopt-and-close-response",
      "approve-calibration",
    ]);
    expect(grantsBranchActions(administratorActions, "review-audit.decide-review")).toBe(true);
    expect(grantsBranchActions(operatorActions, "review-audit.decide-review")).toBe(false);
    expect(branchActions("agent-task.read-failure-evidence")).toEqual([
      "read-project-business-facts",
    ]);
    expect(actionsForBranches(["agent-task.read-failure-evidence"])).toEqual([
      "read-project-business-facts",
    ]);
    expect(isBranchAllowed(["project-administrator"], "agent-task.read-failure-evidence")).toBe(
      true,
    );
    expect(isBranchAllowed(["operator"], "agent-task.read-failure-evidence")).toBe(true);
    // 系统级授予只带两个系统动作，不带任何工程业务动作。
    expect(SYSTEM_GRANT_ACTIONS_V1).toEqual(["manage-system", "govern-system-knowledge"]);
    for (const action of SYSTEM_GRANT_ACTIONS_V1) {
      expect(isActionAllowed(["operator"], action)).toBe(false);
      expect(isActionAllowed(["project-administrator"], action)).toBe(false);
    }
    expect(allBranches.length).toBeGreaterThan(0);
  });

  it("存量成员修订按当前角色映射且只登记不判权", () => {
    // 历史角色名只用于解析存量修订：映射到当前平表，判权一律按动作。
    expect(memberRoleFromStoredRoles(["project-risk-manager"])).toBe("project-administrator");
    expect(memberRoleFromStoredRoles(["reviewer"])).toBe("operator");
    expect(memberRoleFromStoredRoles(["field-responder"])).toBe("operator");
    expect(memberRoleFromStoredRoles(["business-viewer"])).toBe("operator");
    expect(memberRoleFromStoredRoles(["system-administrator"])).toBe("system-administrator");
    expect(projectRolesFromStoredRoles(["project-risk-manager"])).toEqual([
      "project-administrator",
    ]);
    expect(projectRolesFromStoredRoles(["reviewer"])).toEqual(["operator"]);
    expect(projectRolesFromStoredRoles(["system-administrator"])).toEqual([]);
    expect(projectRolesFromStoredRoles(["unapproved-role"])).toEqual([]);
    // 管理员优先：同时命中两个历史角色名时按管理员映射。
    expect(memberRoleFromStoredRoles(["reviewer", "project-risk-manager"])).toBe(
      "project-administrator",
    );
    // 多角色并集去重升序。
    expect(actionsForRoles(["operator", "project-administrator"])).toEqual(
      [...new Set([...operatorActions, ...administratorActions])].sort(),
    );
    expect(PROJECT_ROLE_ACTIONS_V1["project-administrator"]).toEqual(administratorActions);
    expect(PROJECT_ROLE_ACTIONS_V1["operator"]).toEqual(operatorActions);
  });

  it("C32 只读 branch 全部声明读工程业务事实动作", () => {
    // C32 只读 branch 授予：七条分支都只声明读工程业务事实动作。
    const c32Branches = [
      "engineering-data.context-read",
      "engineering-data.source-catalog",
      "engineering-data.monitoring-catalog",
      "engineering-data.read-result",
      "knowledge-modeling.governance-read",
      "knowledge-modeling.retrieval-result",
      "projection.result-read",
    ] as const;
    for (const branch of c32Branches) {
      expect(branchActions(branch)).toEqual(["read-project-business-facts"]);
      expect(grantsBranchActions(administratorActions, branch)).toBe(true);
      expect(grantsBranchActions(operatorActions, branch)).toBe(true);
      // 系统级授予没有任何工程动作，因此读分支一律不通过。
      expect(grantsBranchActions(SYSTEM_GRANT_ACTIONS_V1, branch)).toBe(false);
    }
    // 入口资格不隐含任何来源读权：原件读取另需独立动作。
    expect(branchActions("engineering-data.source-original-read")).toEqual([
      "read-source-content-and-originals",
    ]);
    expect(grantsBranchActions(operatorActions, "engineering-data.source-original-read")).toBe(
      true,
    );
  });

  it("C33 识别与复核队列只读 branch 按动作授予", () => {
    const identificationReadBranches = [
      "risk-identification.run-list",
      "risk-identification.run-read",
      "risk-identification.record-catalog",
      "risk-identification.record-read",
    ] as const;
    const c33Branches = [...identificationReadBranches, "review-audit.queue-read"] as const;

    for (const branch of identificationReadBranches) {
      expect(branchActions(branch)).toEqual(["read-project-business-facts"]);
      expect(grantsBranchActions(administratorActions, branch)).toBe(true);
      expect(grantsBranchActions(operatorActions, branch)).toBe(true);
      expect(grantsBranchActions(SYSTEM_GRANT_ACTIONS_V1, branch)).toBe(false);
    }
    // 复核队列读另需读审计与追溯动作：操作员不持有该动作。
    expect(branchActions("review-audit.queue-read")).toEqual(["read-audit-and-trace"]);
    expect(grantsBranchActions(administratorActions, "review-audit.queue-read")).toBe(true);
    expect(grantsBranchActions(operatorActions, "review-audit.queue-read")).toBe(false);
    expect(isActionAllowed(["operator"], "read-audit-and-trace")).toBe(false);
  });

  it("C34 评估与处置只读 branch 及校准治理写权按动作固定授予", () => {
    const c34ReadBranches = ["risk-assessment.read", "warning-response.read"] as const;
    const c34GovernanceBranches = [
      "warning-response.calibration-review-outcome",
      "warning-response.calibration-governance-draft",
    ] as const;

    for (const branch of c34ReadBranches) {
      expect(branchActions(branch)).toEqual(["read-project-business-facts"]);
      expect(grantsBranchActions(administratorActions, branch)).toBe(true);
      expect(grantsBranchActions(operatorActions, branch)).toBe(true);
      expect(grantsBranchActions(SYSTEM_GRANT_ACTIONS_V1, branch)).toBe(false);
    }

    // 校准两个治理写 branch 只需批准校准动作：只有管理员持有。
    for (const branch of c34GovernanceBranches) {
      expect(branchActions(branch)).toEqual(["approve-calibration"]);
      expect(grantsBranchActions(administratorActions, branch)).toBe(true);
      expect(grantsBranchActions(operatorActions, branch)).toBe(false);
    }
    expect(isActionAllowed(["operator"], "approve-calibration")).toBe(false);

    // 操作员不持有评分改判、预警确认与处置采纳的决定动作。
    for (const branch of [
      "risk-assessment.accept-scoring",
      "warning-response.acknowledge",
      "warning-response.adopt-recommendation",
    ] as const) {
      expect(grantsBranchActions(operatorActions, branch)).toBe(false);
      expect(grantsBranchActions(administratorActions, branch)).toBe(true);
    }
  });

  it("C35 三条窄读 branch 复用既有动作", () => {
    // 三条新 branch 只映射到既有动作，不新增动作（design D-02）。
    expect(branchActions("agent-task.read")).toEqual(["read-project-business-facts"]);
    expect(branchActions("review-audit.read")).toEqual(["read-audit-and-trace"]);
    expect(branchActions("projection.report-read")).toEqual(["export-report"]);

    // 工程管理员按动作平表取得三条读面。
    for (const branch of [
      "agent-task.read",
      "review-audit.read",
      "projection.report-read",
    ] as const) {
      expect(grantsBranchActions(administratorActions, branch)).toBe(true);
    }

    // 复核窄读另需读审计与追溯动作：操作员不持有。
    expect(grantsBranchActions(operatorActions, "agent-task.read")).toBe(true);
    expect(grantsBranchActions(operatorActions, "review-audit.read")).toBe(false);
    // 报告窄读只需导出动作：操作员持有。
    expect(grantsBranchActions(operatorActions, "projection.report-read")).toBe(true);

    // 系统级授予没有任何工程读面。
    for (const branch of [
      "agent-task.read",
      "review-audit.read",
      "projection.report-read",
    ] as const) {
      expect(grantsBranchActions(SYSTEM_GRANT_ACTIONS_V1, branch)).toBe(false);
    }

    // 读面不得隐式授予验收与改判类决定动作：操作员仍无。
    for (const action of [
      "accept-identification-results",
      "accept-or-revise-scoring",
      "adopt-and-close-response",
      "approve-calibration",
    ] as const) {
      expect(isActionAllowed(["operator"], action)).toBe(false);
      expect(isActionAllowed(["project-administrator"], action)).toBe(true);
    }
  });

  it("CH-2 聚合入口分支与原件读面按动作精确授予", () => {
    // 入口分支只声明读工程业务事实动作，不隐含任何查询或写权。
    expect(branchActions("review-todo.read")).toEqual(["read-project-business-facts"]);
    expect(actionsForBranches(["review-todo.read"])).toEqual(["read-project-business-facts"]);
    expect(branchesForActions(["read-project-business-facts"])).toContain("review-todo.read");

    // 两个工程角色都持有读工程业务事实动作，系统级授予不持有。
    for (const roles of [["project-administrator"], ["operator"]] as const) {
      expect(grantsBranchActions(actionsForRoles(roles), "review-todo.read")).toBe(true);
    }
    expect(grantsBranchActions(SYSTEM_GRANT_ACTIONS_V1, "review-todo.read")).toBe(false);

    // 入口资格不得顺带授予任何写动作。
    expect(branchActions("review-todo.read")).not.toContain("manage-assistant-task");
    expect(branchActions("review-todo.read")).not.toContain("submit-rule-and-knowledge-revision");

    // 入口资格不得为操作员增授验收与治理类动作。
    for (const action of [
      "accept-identification-results",
      "accept-or-revise-scoring",
      "adopt-and-close-response",
      "approve-calibration",
      "submit-rule-and-knowledge-revision",
      "publish-deactivate-and-rollback",
      "assemble-applicable-rule-set",
      "read-audit-and-trace",
      "manage-project",
    ] as const) {
      expect(isActionAllowed(["operator"], action)).toBe(false);
    }
  });

  it("策略升版保留历史身份解析而不改写旧快照", () => {
    // 当前策略版本必定是已登记历史身份之一；升版只追加，不撤销旧身份的登记。
    expect(ACCESS_POLICY_VERSION).toBe("access-policy/v8");
    expect(ACCESS_POLICY_HISTORY_VERSIONS).toContain(ACCESS_POLICY_REF_V1.versionId);
    expect(isRegisteredAccessPolicyVersion(ACCESS_POLICY_REF_V1.versionId)).toBe(true);
    // 旧身份仍被识别为已登记历史，用于恢复主体/范围，不是放行凭据。
    expect(isRegisteredAccessPolicyVersion("v1")).toBe(true);
    expect(isRegisteredAccessPolicyVersion("v2")).toBe(true);
    expect(isRegisteredAccessPolicyVersion("v3")).toBe(true);
    expect(isRegisteredAccessPolicyVersion("v4")).toBe(true);
    expect(isRegisteredAccessPolicyVersion("v5")).toBe(true);
    expect(isRegisteredAccessPolicyVersion("v6")).toBe(true);
    expect(isRegisteredAccessPolicyVersion("v7")).toBe(true);
    expect(isRegisteredAccessPolicyVersion("latest")).toBe(false);
    expect(isRegisteredAccessPolicyVersion("v0")).toBe(false);
  });

  it("CH-9 搜索入口分支复用投影读动作", () => {
    // 入口分支不新增动作：只复用既有投影读动作。
    expect(branchActions("projection.search")).toEqual(["read-project-business-facts"]);
    expect(actionsForBranches(["projection.search"])).toEqual(["read-project-business-facts"]);

    // 两个工程角色都持有读工程业务事实动作；系统级授予不持有。
    for (const roles of [["project-administrator"], ["operator"]] as const) {
      expect(grantsBranchActions(actionsForRoles(roles), "projection.search")).toBe(true);
    }
    expect(grantsBranchActions(SYSTEM_GRANT_ACTIONS_V1, "projection.search")).toBe(false);

    // 搜索入口不授予任何来源、资料、Agent 或领域写权。
    expect(grantsBranchActions(operatorActions, "review-audit.decide-review")).toBe(false);
    expect(grantsBranchActions(operatorActions, "risk-identification.run-list")).toBe(true);
    expect(grantsBranchActions(operatorActions, "engineering-data.source-catalog")).toBe(true);
  });

  it("CH-7 关闭分支复用处置采纳动作且只授予管理员", () => {
    // 关闭复用既有处置采纳动作：不新增动作。
    expect(branchActions("warning-response.close-task")).toEqual(["adopt-and-close-response"]);
    // 只有持有全部分支声明动作的项目管理员得到关闭权。
    expect(grantsBranchActions(administratorActions, "warning-response.close-task")).toBe(true);
    // 操作员没有处置采纳动作，因此不能关闭。
    expect(grantsBranchActions(operatorActions, "warning-response.close-task")).toBe(false);
    expect(isActionAllowed(["operator"], "adopt-and-close-response")).toBe(false);
    expect(isActionAllowed(["project-administrator"], "adopt-and-close-response")).toBe(true);
    expect(grantsBranchActions(SYSTEM_GRANT_ACTIONS_V1, "warning-response.close-task")).toBe(false);
  });

  it("CH-3 仪表盘入口分支复用投影读动作", () => {
    // 入口分支不新增动作：只复用既有投影读动作。
    expect(branchActions("projection.dashboard-read")).toEqual(["read-project-business-facts"]);
    expect(actionsForBranches(["projection.dashboard-read"])).toEqual([
      "read-project-business-facts",
    ]);

    // 两个工程角色都持有读工程业务事实动作；系统级授予不持有。
    for (const roles of [["project-administrator"], ["operator"]] as const) {
      expect(grantsBranchActions(actionsForRoles(roles), "projection.dashboard-read")).toBe(true);
    }
    expect(grantsBranchActions(SYSTEM_GRANT_ACTIONS_V1, "projection.dashboard-read")).toBe(false);

    // 入口资格不隐含决定与处置写权：操作员仍无复核决定与预警确认。
    expect(grantsBranchActions(operatorActions, "review-audit.decide-review")).toBe(false);
    expect(grantsBranchActions(operatorActions, "warning-response.acknowledge")).toBe(false);
  });

  it("authorization scope closure", () => {
    const nodes: SpatialScopeNodeV1[] = [
      { projectId: "project-a", scopeId: "root", revisionId: "1", status: "active" },
      {
        projectId: "project-a",
        scopeId: "child",
        revisionId: "1",
        parentScopeId: "root",
        status: "active",
      },
      {
        projectId: "project-a",
        scopeId: "sibling",
        revisionId: "1",
        parentScopeId: "root",
        status: "active",
      },
    ];
    expect(() => assertSpatialScopeTree(nodes, "project-a")).not.toThrow();
    expect(isSpatialScopeCovered(scope("root", "1"), scope("child", "1"), nodes)).toBe(true);
    expect(isSpatialScopeCovered(scope("child", "1"), scope("root", "1"), nodes)).toBe(false);
    expect(isSpatialScopeCovered(scope("child", "1"), scope("sibling", "1"), nodes)).toBe(false);
    expect(allSpatialScopesCovered([scope("root", "1")], [scope("child", "1")], nodes)).toBe(true);
    expect(
      isSpatialScopeCovered(scope("root", "1"), scope("inactive", "1"), [
        ...nodes,
        { projectId: "project-a", scopeId: "inactive", revisionId: "1", status: "inactive" },
      ]),
    ).toBe(false);
    expect(() =>
      assertSpatialScopeTree([
        {
          projectId: "project-a",
          scopeId: "root",
          revisionId: "1",
          parentScopeId: "child",
          status: "active",
        },
        {
          projectId: "project-a",
          scopeId: "child",
          revisionId: "1",
          parentScopeId: "root",
          status: "active",
        },
      ]),
    ).toThrow();
    expect(() =>
      assertSpatialScopeTree(
        [
          { projectId: "project-a", scopeId: "root", revisionId: "1", status: "active" },
          { projectId: "project-b", scopeId: "other", revisionId: "1", status: "active" },
        ],
        "project-a",
      ),
    ).toThrow();
  });

  it("authorization source intersection and redacted projection", () => {
    const policy = (
      sourceId: string,
      visibility: "project-shared" | "restricted",
      allowedAccountIds: string[],
    ) => ({
      projectId: "project-a",
      sourceVersionRef: {
        kind: "source-version" as const,
        reference: { entityId: sourceId, versionId: "1" },
      },
      revisionRef: {
        kind: "source-access-grant" as const,
        reference: { entityId: `grant-${sourceId}`, versionId: "1" },
      },
      visibility,
      allowedAccountIds,
      spatialScopeRefs: [scope("root", "1")],
    });
    const scopeNodes: SpatialScopeNodeV1[] = [
      { projectId: "project-a", scopeId: "root", revisionId: "1", status: "active" },
    ];
    const evaluate = (sourcePolicy: ReturnType<typeof policy>) =>
      evaluateSourceAccess({
        accountId: "account-a",
        projectId: "project-a",
        requiredActions: branchActions("projection.query"),
        grantedActions: operatorActions,
        membershipActive: true,
        grantedScopeRefs: [scope("root", "1")],
        policy: sourcePolicy,
        scopeNodes,
        requireBody: false,
      });
    const projection = projectionAccess([
      evaluate(policy("source-shared", "project-shared", [])),
      evaluate(policy("source-restricted", "restricted", ["account-b"])),
    ]);
    expect(projection.allowed).toBe(true);
    expect(projection.redacted).toBe(true);
    expect(projection.sourceAccessGrantRefs).toHaveLength(0);
    // 缺少任一分支声明动作时来源读取一律拒绝。
    const denied = evaluateSourceAccess({
      accountId: "account-a",
      projectId: "project-a",
      requiredActions: branchActions("projection.query"),
      grantedActions: operatorActions.filter((action) => action !== "read-project-business-facts"),
      membershipActive: true,
      grantedScopeRefs: [scope("root", "1")],
      policy: policy("source-shared", "project-shared", []),
      scopeNodes,
      requireBody: false,
    });
    expect(denied.allowed).toBe(false);
    expect(denied.redacted).toBe(false);
  });

  it("strict DTOs and bounded input", () => {
    expect(DisplayNameV1Schema.safeParse("😀".repeat(100)).success).toBe(true);
    expect(DisplayNameV1Schema.safeParse("😀".repeat(101)).success).toBe(false);
    expect(
      LoginCommandV1Schema.safeParse({
        kind: "login",
        loginAttemptId: "attempt-1",
        loginName: "user001",
        password: "password-password",
        extra: true,
      }).success,
    ).toBe(false);
    expect(PasswordV1Schema.safeParse("short").success).toBe(false);
    expect(PasswordV1Schema.safeParse("密码".repeat(8)).success).toBe(true);
    expect(PasswordV1Schema.safeParse("p".repeat(15)).success).toBe(true);
    expect(PasswordV1Schema.safeParse("p".repeat(513)).success).toBe(false);
    // 同一工程只允许一个工程角色：历史角色名只用于解析存量修订。
    expect(ProjectRoleV1Schema.safeParse("operator").success).toBe(true);
    expect(ProjectRoleV1Schema.safeParse("reviewer").success).toBe(false);
    expect(MemberRoleV1Schema.safeParse("reviewer").success).toBe(true);
    expect(MemberRoleV1Schema.safeParse("db-admin").success).toBe(false);
    expect(
      SpatialScopeRefSetV1Schema.safeParse(
        Array.from({ length: 129 }, (_, index) => ({
          kind: "spatial-scope" as const,
          reference: { entityId: `scope-${index}`, versionId: "1" },
        })),
      ).success,
    ).toBe(false);
    expect(
      AuthorizationRequestV1Schema.safeParse({
        invocation: { kind: "human-session", sessionToken: "opaque-token" },
        invocationId: "query-1",
        projectId: "project-a",
        branch: "projection.query",
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
        grantedActions: ["perform-scoring"],
      }).success,
    ).toBe(false);
    expect(
      AccessErrorV1Schema.safeParse({
        code: "AUTHORIZATION_DENIED",
        retryable: false,
        stage: "authorize",
        occurredAt: "2030-01-01T00:00:00.000Z",
        diagnosticRef: {
          kind: "diagnostic-artifact",
          reference: { entityId: "diagnostic", versionId: "1" },
        },
        contextRefs: [],
        requiredActions: ["read-project-business-facts"],
        authorizationPolicyRef: { entityId: "access-policy", versionId: "v1" },
        leakedTarget: "secret",
      }).success,
    ).toBe(false);
  });

  it("child context cannot widen a parent", () => {
    const base = {
      schemaVersion: "2" as const,
      authorizationContextRef: {
        kind: "authorization-context" as const,
        reference: { entityId: "ctx", versionId: "1" },
      },
      actorId: "account-a",
      projectId: "project-a",
      grantedActions: ["read-project-business-facts"] as const,
      spatialScopeRefs: [scope("root", "1")],
      sourceAccessGrantRefs: [],
      authorizationPolicyRef: { entityId: "access-policy", versionId: "v1" },
      decidedAt: "2030-01-01T00:00:00.000Z",
      invocation: { kind: "human" as const },
    };
    const child = {
      ...base,
      authorizationContextRef: {
        ...base.authorizationContextRef,
        reference: { entityId: "child", versionId: "1" },
      },
      spatialScopeRefs: [scope("child", "1")],
    };
    const nodes: SpatialScopeNodeV1[] = [
      { projectId: "project-a", scopeId: "root", revisionId: "1", status: "active" },
      {
        projectId: "project-a",
        scopeId: "child",
        revisionId: "1",
        parentScopeId: "root",
        status: "active",
      },
    ];
    expect(isAuthorizationSubset(base, child, { scopeNodes: nodes })).toBe(true);
    expect(isAuthorizationSubset(child, base, { scopeNodes: nodes })).toBe(false);
    expect(
      isAuthorizationSubset(base, {
        ...base,
        spatialScopeRefs: [scope("root", "2")],
        authorizationPolicyRef: { entityId: "access-policy", versionId: "v2" },
      }),
    ).toBe(true);
    expect(
      isAuthorizationSubset(base, {
        ...base,
        spatialScopeRefs: [scope("unrelated", "2")],
      }),
    ).toBe(false);
    // 子上下文不得扩权：多授予一个父上下文没有的动作一律失败。
    expect(
      isAuthorizationSubset(base, {
        ...child,
        grantedActions: [...base.grantedActions, "export-report"],
      }),
    ).toBe(false);
  });
  it("会话自省命令与无 token 元数据契约", () => {
    const command = { kind: "introspect-session", sessionToken: "opaque-token" } as const;
    expect(SessionCommandV1Schema.safeParse(command).success).toBe(true);
    // 自省只接受服务端会话 token：没有口令、没有身份名称，也没有项目授权参数。
    expect(SessionCommandV1Schema.safeParse({ ...command, loginName: "user001" }).success).toBe(
      false,
    );
    expect(SessionCommandV1Schema.safeParse({ ...command, sessionToken: "" }).success).toBe(false);
    expect(ReadSessionCommandV1Schema.safeParse(command).success).toBe(true);

    const metadata = {
      sessionRef: { entityId: "session", versionId: "1" },
      accountRef: { entityId: "account", versionId: "1" },
      passwordChangeRequired: true,
      restricted: true,
      expiresAt: "2026-01-01T00:00:00.000Z",
    };
    expect(SessionMetadataV1Schema.safeParse(metadata).success).toBe(true);
    // 元数据形状里没有 token 位：任何多余字段都被 strict Schema 拒绝。
    expect(SessionMetadataV1Schema.safeParse({ ...metadata, sessionToken: "x" }).success).toBe(
      false,
    );
    // 登录结果在元数据之上追加 token 与管理上下文，两处共用同一组字段定义。
    const login = SessionResultV1Schema.safeParse({
      ...metadata,
      sessionToken: "opaque-token",
      systemAdministrationContextRef: {
        kind: "authorization-context",
        reference: { entityId: "context", versionId: "1" },
      },
    });
    expect(login.success).toBe(true);
    if (login.success) {
      // 登录结果在元数据之上只多出凭证与管理上下文，字段名不另立一套。
      expect(
        Object.keys(login.data)
          .filter((key) => !(key in metadata))
          .sort(),
      ).toEqual(["sessionToken", "systemAdministrationContextRef"]);
    }
  });
});
