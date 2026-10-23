import { describe, expect, it } from "vitest";

import { MODULE_BRANCH_CAPABILITY_V1 } from "@riskflow/contracts/ports";
import {
  PRESET_ROLE_BRANCHES_V1,
  ACCESS_POLICY_HISTORY_VERSIONS,
  ACCESS_POLICY_REF_V1,
  AccessErrorV1Schema,
  AuthorizationRequestV1Schema,
  DisplayNameV1Schema,
  LoginCommandV1Schema,
  PasswordV1Schema,
  ReadSessionCommandV1Schema,
  SessionCommandV1Schema,
  SessionMetadataV1Schema,
  SessionResultV1Schema,
  assertSpatialScopeTree,
  allSpatialScopesCovered,
  branchCapability,
  capabilitiesForBranches,
  evaluateSourceAccess,
  isAuthorizationSubset,
  isBranchAllowed,
  isRegisteredAccessPolicyVersion,
  isSpatialScopeCovered,
  projectionAccess,
  type SpatialScopeNodeV1,
} from "../src/access/index.js";
import {
  RoleSetV1Schema,
  SpatialScopeRefSetV1Schema,
} from "@riskflow/contracts/engineering-workspace";
import { PresetRoleV1Schema } from "@riskflow/contracts/vocabulary";

const scope = (scopeId: string, revisionId: string, parentScopeId?: string) => ({
  kind: "spatial-scope" as const,
  reference: { entityId: scopeId, versionId: revisionId },
  ...(parentScopeId === undefined ? {} : { parentScopeId }),
});

describe("access domain", () => {
  it("preset role policy", () => {
    const allBranches = Object.keys(MODULE_BRANCH_CAPABILITY_V1) as Array<
      keyof typeof MODULE_BRANCH_CAPABILITY_V1
    >;
    expect(PresetRoleV1Schema.safeParse("unapproved-role").success).toBe(false);
    expect(PRESET_ROLE_BRANCHES_V1["system-administrator"]).toEqual([]);
    expect(PRESET_ROLE_BRANCHES_V1["project-risk-manager"]).toHaveLength(allBranches.length);
    expect(isBranchAllowed(["reviewer"], "review-audit.decide-review")).toBe(true);
    expect(isBranchAllowed(["reviewer"], "warning-response.record-execution")).toBe(false);
    expect(isBranchAllowed(["business-viewer"], "projection.export")).toBe(true);
    expect(isBranchAllowed(["business-viewer"], "projection.query")).toBe(true);
    expect(branchCapability("projection.query")).toBe("projection.query");
    expect(branchCapability("agent-task.read-failure-evidence")).toBe("agent-task.read");
    expect(capabilitiesForBranches(["agent-task.read-failure-evidence"])).toEqual([
      "agent-task.read",
    ]);
    expect(PRESET_ROLE_BRANCHES_V1["project-risk-manager"]).toContain(
      "agent-task.read-failure-evidence",
    );
    for (const role of ["reviewer", "field-responder", "business-viewer"] as const) {
      expect(isBranchAllowed([role], "agent-task.read-failure-evidence")).toBe(false);
    }
    // C32 只读 branch 授予：reviewer 全量七条；field-responder 仅监测相关。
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
      expect(isBranchAllowed(["reviewer"], branch)).toBe(true);
      expect(isBranchAllowed(["project-risk-manager"], branch)).toBe(true);
      expect(isBranchAllowed(["system-administrator"], branch)).toBe(false);
    }
    for (const branch of [
      "engineering-data.context-read",
      "engineering-data.monitoring-catalog",
      "engineering-data.read-result",
    ] as const) {
      expect(isBranchAllowed(["field-responder"], branch)).toBe(true);
    }
    // C34 起 field-responder 另获 `projection.result-read` 与
    // `knowledge-modeling.governance-read`（design D-06），此处只断言仍未授予的分支。
    for (const branch of [
      "engineering-data.source-catalog",
      "knowledge-modeling.retrieval-result",
    ] as const) {
      expect(isBranchAllowed(["field-responder"], branch)).toBe(false);
    }
    expect(isBranchAllowed(["business-viewer"], "knowledge-modeling.governance-read")).toBe(true);
    expect(isBranchAllowed(["business-viewer"], "projection.result-read")).toBe(true);
  });

  it("C33 识别与复核队列只读 branch 授予恰为 D5 清单", () => {
    const identificationReadBranches = [
      "risk-identification.run-list",
      "risk-identification.run-read",
      "risk-identification.record-catalog",
      "risk-identification.record-read",
    ] as const;
    const c33Branches = [...identificationReadBranches, "review-audit.queue-read"] as const;
    const c33Grantable = [...c33Branches, "knowledge-modeling.retrieval-result"] as const;
    const grantedC33 = (role: keyof typeof PRESET_ROLE_BRANCHES_V1) =>
      PRESET_ROLE_BRANCHES_V1[role]
        .filter((branch) => (c33Grantable as readonly string[]).includes(branch))
        .sort();

    expect(grantedC33("reviewer")).toEqual([...c33Grantable].sort());
    expect(grantedC33("field-responder")).toEqual([...identificationReadBranches].sort());
    expect(grantedC33("business-viewer")).toEqual(
      [...c33Branches, "knowledge-modeling.retrieval-result"].sort(),
    );
    expect(grantedC33("system-administrator")).toEqual([]);
    expect(grantedC33("project-risk-manager")).toEqual([...c33Grantable].sort());

    for (const branch of c33Branches) {
      expect(isBranchAllowed(["reviewer"], branch)).toBe(true);
      expect(isBranchAllowed(["project-risk-manager"], branch)).toBe(true);
      expect(isBranchAllowed(["system-administrator"], branch)).toBe(false);
    }
    expect(isBranchAllowed(["field-responder"], "review-audit.queue-read")).toBe(false);
    expect(isBranchAllowed(["business-viewer"], "knowledge-modeling.retrieval-result")).toBe(true);
    expect(isBranchAllowed(["field-responder"], "knowledge-modeling.retrieval-result")).toBe(false);
  });

  it("C34 评估与处置只读 branch 及校准治理写权按 D6 固定角色授予", () => {
    const c34ReadBranches = ["risk-assessment.read", "warning-response.read"] as const;
    const c34GovernanceBranches = [
      "warning-response.calibration-review-outcome",
      "warning-response.calibration-governance-draft",
    ] as const;
    const grantedRead = (role: keyof typeof PRESET_ROLE_BRANCHES_V1) =>
      PRESET_ROLE_BRANCHES_V1[role]
        .filter((branch) => (c34ReadBranches as readonly string[]).includes(branch))
        .sort();

    // 两个新 read branch 授予 reviewer、field-responder、business-viewer。
    for (const role of ["reviewer", "field-responder", "business-viewer"] as const) {
      expect(grantedRead(role)).toEqual([...c34ReadBranches].sort());
    }
    expect(grantedRead("system-administrator")).toEqual([]);
    expect(grantedRead("project-risk-manager")).toEqual([...c34ReadBranches].sort());

    // 校准两个治理写 branch 仅经理：预设角色集合里不得出现。
    for (const role of [
      "reviewer",
      "field-responder",
      "business-viewer",
      "system-administrator",
    ] as const) {
      for (const branch of c34GovernanceBranches) {
        expect(isBranchAllowed([role], branch)).toBe(false);
      }
    }
    for (const branch of c34GovernanceBranches) {
      expect(isBranchAllowed(["project-risk-manager"], branch)).toBe(true);
    }

    // field-responder 补投影结果与措施治理读取面。
    expect(isBranchAllowed(["field-responder"], "projection.result-read")).toBe(true);
    expect(isBranchAllowed(["field-responder"], "knowledge-modeling.governance-read")).toBe(true);

    // 不授予 field-responder 经理的启动/采纳/确认写权。
    for (const branch of [
      "risk-assessment.initial",
      "risk-assessment.reassessment",
      "warning-response.acknowledge",
      "warning-response.adopt-recommendation",
    ] as const) {
      expect(isBranchAllowed(["field-responder"], branch)).toBe(false);
    }
  });

  it("C35 三条窄读 branch 复用既有能力并按 D-02 固定角色授予", () => {
    // 三条新 branch 只映射到既有能力位，不新增 capability（design D-02）。
    expect(branchCapability("agent-task.read")).toBe("agent-task.read");
    expect(branchCapability("review-audit.read")).toBe("review-audit.read");
    expect(branchCapability("projection.report-read")).toBe("projection.export");

    // 工程风险管理员按 allBranches 自动取得三条读面。
    for (const branch of [
      "agent-task.read",
      "review-audit.read",
      "projection.report-read",
    ] as const) {
      expect(isBranchAllowed(["project-risk-manager"], branch)).toBe(true);
    }

    // reviewer 与 business-viewer 获统一复核/活动窄读。
    for (const role of ["reviewer", "business-viewer"] as const) {
      expect(isBranchAllowed([role], "review-audit.read")).toBe(true);
    }
    // 报告窄读只加入 business-viewer。
    expect(isBranchAllowed(["business-viewer"], "projection.report-read")).toBe(true);
    expect(isBranchAllowed(["reviewer"], "projection.report-read")).toBe(false);

    // field-responder 不新增任何 branch；系统管理员仍无业务 branch。
    expect(PRESET_ROLE_BRANCHES_V1["field-responder"]).not.toContain("review-audit.read");
    expect(PRESET_ROLE_BRANCHES_V1["field-responder"]).not.toContain("projection.report-read");
    for (const branch of [
      "agent-task.read",
      "review-audit.read",
      "projection.report-read",
    ] as const) {
      expect(isBranchAllowed(["system-administrator"], branch)).toBe(false);
    }

    // 读面不得隐式授予 Agent 写权：非经理角色仍无启动/恢复/取消/确认。
    for (const role of ["reviewer", "business-viewer", "field-responder"] as const) {
      for (const branch of [
        "agent-task.start-task",
        "agent-task.resume-task",
        "agent-task.cancel-task",
        "agent-task.confirm-command",
      ] as const) {
        expect(isBranchAllowed([role], branch)).toBe(false);
      }
    }
  });

  it("CH-2 聚合入口资格与原件读面按 D-05 精确授予", () => {
    // 入口资格是新分支映射到同名 capability，不隐含任何查询或写权。
    expect(branchCapability("review-todo.read")).toBe("review-todo.read");
    expect(capabilitiesForBranches(["review-todo.read"])).toEqual(["review-todo.read"]);

    // 四个工程角色取得入口资格；系统管理员的分支集仍为空。
    for (const role of [
      "project-risk-manager",
      "reviewer",
      "field-responder",
      "business-viewer",
    ] as const) {
      expect(isBranchAllowed([role], "review-todo.read")).toBe(true);
    }
    expect(PRESET_ROLE_BRANCHES_V1["system-administrator"]).toEqual([]);

    // 已有资料目录读能力的 reviewer 与业务查看者补齐原件读取分支；
    // 无资料目录入口的现场处置人员不因此获得资料路径。
    expect(isBranchAllowed(["reviewer"], "engineering-data.source-original-read")).toBe(true);
    expect(isBranchAllowed(["business-viewer"], "engineering-data.source-original-read")).toBe(
      true,
    );
    expect(PRESET_ROLE_BRANCHES_V1["field-responder"]).not.toContain(
      "engineering-data.source-original-read",
    );

    // 入口资格不得为复核人增授 Agent 读面或任何领域写权。
    for (const branch of ["agent-task.read", "agent-task.read-failure-evidence"] as const) {
      expect(isBranchAllowed(["reviewer"], branch)).toBe(false);
      expect(isBranchAllowed(["business-viewer"], branch)).toBe(false);
      expect(isBranchAllowed(["field-responder"], branch)).toBe(false);
    }
    expect(isBranchAllowed(["field-responder"], "warning-response.adopt-recommendation")).toBe(
      false,
    );
    for (const role of ["reviewer", "business-viewer"] as const) {
      for (const capability of [
        "engineering-data.write",
        "warning-response.record",
        "warning-response.recommend",
        "risk-assessment.prepare",
        "risk-identification.run",
        "agent-task.start",
      ] as const) {
        expect(capabilitiesForBranches(PRESET_ROLE_BRANCHES_V1[role])).not.toContain(capability);
      }
    }
  });

  it("策略升版保留历史身份解析而不改写旧快照", () => {
    // 当前策略版本必定是已登记历史身份之一；升版只追加，不撤销旧身份的登记。
    expect(ACCESS_POLICY_HISTORY_VERSIONS).toContain(ACCESS_POLICY_REF_V1.versionId);
    expect(isRegisteredAccessPolicyVersion(ACCESS_POLICY_REF_V1.versionId)).toBe(true);
    // 旧身份仍被识别为已登记历史，用于恢复主体/范围，不是放行凭据。
    expect(isRegisteredAccessPolicyVersion("v1")).toBe(true);
    expect(isRegisteredAccessPolicyVersion("v2")).toBe(true);
    expect(isRegisteredAccessPolicyVersion("v3")).toBe(true);
    expect(isRegisteredAccessPolicyVersion("v4")).toBe(true);
    expect(isRegisteredAccessPolicyVersion("latest")).toBe(false);
    expect(isRegisteredAccessPolicyVersion("v0")).toBe(false);
  });

  it("CH-9 搜索入口分支复用投影读能力且按 D-07 精确授予", () => {
    // 入口分支不新增 capability 位：只复用既有投影读能力。
    expect(branchCapability("projection.search")).toBe("projection.query");
    expect(capabilitiesForBranches(["projection.search"])).toEqual(["projection.query"]);

    // 四个工程角色取得搜索入口资格；系统管理员没有工程成员资格。
    for (const role of [
      "project-risk-manager",
      "reviewer",
      "field-responder",
      "business-viewer",
    ] as const) {
      expect(isBranchAllowed([role], "projection.search")).toBe(true);
    }
    expect(PRESET_ROLE_BRANCHES_V1["system-administrator"]).toEqual([]);
    expect(isBranchAllowed(["system-administrator"], "projection.search")).toBe(false);

    // 搜索入口不授予任何来源、资料、Agent 或领域写权。
    expect(isBranchAllowed(["field-responder"], "engineering-data.source-catalog")).toBe(false);
    expect(isBranchAllowed(["field-responder"], "review-audit.decide-review")).toBe(false);
    expect(isBranchAllowed(["reviewer"], "agent-task.read")).toBe(false);
    for (const role of ["reviewer", "business-viewer"] as const) {
      for (const capability of [
        "engineering-data.write",
        "warning-response.record",
        "risk-assessment.prepare",
        "risk-identification.run",
        "agent-task.start",
      ] as const) {
        expect(capabilitiesForBranches(PRESET_ROLE_BRANCHES_V1[role])).not.toContain(capability);
      }
    }
  });

  it("CH-7 关闭分支复用记录能力且只授予项目风险经理", () => {
    // 关闭复用既有记录能力：不新增 capability 位。
    expect(branchCapability("warning-response.close-task")).toBe("warning-response.record");
    // 只有持有全部分支的项目风险经理得到关闭权。
    expect(isBranchAllowed(["project-risk-manager"], "warning-response.close-task")).toBe(true);
    // 复核人与查看者没有任何处置记录分支；现场处置人员的执行／反馈映射同一记录能力，
    // 但不能据此放行关闭。
    for (const role of ["reviewer", "business-viewer"] as const) {
      expect(isBranchAllowed([role], "warning-response.close-task")).toBe(false);
      expect(capabilitiesForBranches(PRESET_ROLE_BRANCHES_V1[role])).not.toContain(
        "warning-response.record",
      );
    }
    expect(isBranchAllowed(["field-responder"], "warning-response.close-task")).toBe(false);
    expect(capabilitiesForBranches(PRESET_ROLE_BRANCHES_V1["field-responder"])).toContain(
      "warning-response.record",
    );
    expect(PRESET_ROLE_BRANCHES_V1["system-administrator"]).toEqual([]);
  });

  it("CH-3 仪表盘入口分支复用投影读能力且按 D-03 精确授予", () => {
    // 入口分支不新增 capability 位：只复用既有投影读能力。
    expect(branchCapability("projection.dashboard-read")).toBe("projection.query");
    expect(capabilitiesForBranches(["projection.dashboard-read"])).toEqual(["projection.query"]);

    // 四个工程角色取得入口资格；系统管理员的分支集仍为空。
    for (const role of [
      "project-risk-manager",
      "reviewer",
      "field-responder",
      "business-viewer",
    ] as const) {
      expect(isBranchAllowed([role], "projection.dashboard-read")).toBe(true);
    }
    expect(PRESET_ROLE_BRANCHES_V1["system-administrator"]).toEqual([]);
    expect(isBranchAllowed(["system-administrator"], "projection.dashboard-read")).toBe(false);

    // 入口资格不隐含来源写权：现场处置人员仍无资料目录与复核决定权。
    expect(isBranchAllowed(["field-responder"], "engineering-data.source-catalog")).toBe(false);
    expect(isBranchAllowed(["field-responder"], "review-audit.decide-review")).toBe(false);
    for (const role of ["reviewer", "business-viewer", "field-responder"] as const) {
      expect(isBranchAllowed([role], "agent-task.start-task")).toBe(false);
      expect(isBranchAllowed([role], "warning-response.acknowledge")).toBe(false);
    }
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
        roles: ["business-viewer"],
        branch: "projection.query",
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
    expect(
      RoleSetV1Schema.safeParse([
        "system-administrator",
        "project-risk-manager",
        "reviewer",
        "field-responder",
        "business-viewer",
      ]).success,
    ).toBe(false);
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
        grantedCapabilities: ["risk-assessment.evaluate"],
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
        requiredCapability: "projection.query",
        authorizationPolicyRef: { entityId: "access-policy", versionId: "v1" },
        leakedTarget: "secret",
      }).success,
    ).toBe(false);
  });

  it("child context cannot widen a parent", () => {
    const base = {
      schemaVersion: "1" as const,
      authorizationContextRef: {
        kind: "authorization-context" as const,
        reference: { entityId: "ctx", versionId: "1" },
      },
      actorId: "account-a",
      projectId: "project-a",
      grantedCapabilities: ["projection.query" as const],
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
