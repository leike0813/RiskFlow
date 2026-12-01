import { describe, expect, it } from "vitest";

import {
  previousWorkflowDefaults,
  workflowPackageDescriptorsV1,
} from "../../../../apps/worker/dist/index.js";
import { createDeploymentWorkflowGovernanceV1 } from "../../../../scripts/deployment/composition/workflows.mjs";
import {
  bootstrapInitialSystemAdministrator,
  createPostgresLocalIdentityAccess,
} from "../../dist/auth/index.js";
import {
  createPostgresRuntime,
  createPostgresTransactionUnit,
  createPostgresWorkflowGovernance,
} from "../../dist/postgres/index.js";
import { startAuthPostgresFixture } from "../auth/fixture.js";

describe("workflow package governance", () => {
  it("publishes, rejects stale commands and freezes exact releases within the system boundary", async () => {
    const fixture = await startAuthPostgresFixture();
    const runtime = createPostgresRuntime(fixture.app, "riskflow_app");
    const access = createPostgresLocalIdentityAccess({
      ...fixture.app,
      hmacKey: new Uint8Array(32).fill(19),
      keyVersion: "test-1",
    });
    try {
      await bootstrapInitialSystemAdministrator({
        connection: fixture.migrator,
        loginName: "workflow-admin",
        displayName: "Workflow administrator",
        password: "test-workflow-initial-password-1",
        accountId: "workflow-admin",
      });
      const store = createPostgresWorkflowGovernance({
        db: runtime.db,
        transactionUnit: createPostgresTransactionUnit(runtime),
        access,
        descriptors: [
          {
            id: "data-cleaning",
            codeVersion: "1",
            kind: "agent",
            title: "资料清洗",
            stages: [{ id: "prepare", label: "冻结输入" }],
            edges: [],
            defaultConfiguration: { prompts: { system: "默认任务指令" }, parameters: {} },
            parameterLimits: { maxTurns: 4, maxWeightedTokens: 32768 },
          },
        ],
      });
      const initial = await store.readBinding("project-one", "run-before");
      expect(initial).toBeUndefined();
      const frozenBefore = await store.freeze("project-one", "run-before");
      const login = await access.login({
        kind: "login",
        loginAttemptId: "workflow-login",
        loginName: "workflow-admin",
        password: "test-workflow-initial-password-1",
      });
      const identity = {
        sessionToken: login.sessionToken,
        invocationId: "workflow-before-password-change",
        issuedAt: new Date().toISOString(),
      };
      const effective = frozenBefore!["data-cleaning"]!;
      const restore = {
        kind: "restore-default" as const,
        workflowId: "data-cleaning" as const,
        idempotencyKey: "restore-before-change",
        expectedReleaseRef: effective,
      };
      await expect(store.management.execute(restore, identity)).resolves.toBeUndefined();
      const changed = await access.changePassword({
        kind: "change-password",
        sessionToken: login.sessionToken,
        newPassword: "test-workflow-changed-password-2",
      });
      const publish = {
        kind: "publish" as const,
        workflowId: "data-cleaning" as const,
        expectedReleaseRef: effective,
        idempotencyKey: "workflow-publish",
        configuration: { prompts: { system: "新版工作指令" }, parameters: { maxTurns: 2 } },
      };
      const caller = (invocationId: string) => ({
        sessionToken: changed.sessionToken,
        invocationId,
        issuedAt: new Date().toISOString(),
      });
      const invalid = await store.management.execute(
        {
          ...publish,
          idempotencyKey: "workflow-invalid",
          configuration: { ...publish.configuration, parameters: { maxTurns: 5 } },
        },
        caller("workflow-invalid"),
      );
      expect(invalid).toMatchObject({ kind: "invalid", field: "maxTurns" });
      const competing = { ...publish, idempotencyKey: "workflow-competing" };
      const outcomes = await Promise.all([
        store.management.execute(publish, caller("workflow-publish")),
        store.management.execute(competing, caller("workflow-competing")),
      ]);
      const winner = outcomes[0]?.kind === "published" ? 0 : 1;
      const committed = outcomes[winner];
      expect(committed).toMatchObject({
        kind: "published",
        release: { configuration: publish.configuration },
      });
      expect(outcomes[1 - winner]).toMatchObject({ kind: "conflict", code: "stale-release" });
      const committedCommand = winner === 0 ? publish : competing;
      expect(await store.management.execute(committedCommand, caller("workflow-replay"))).toEqual(
        committed,
      );
      expect(
        await store.management.execute(
          {
            ...committedCommand,
            configuration: { ...publish.configuration, parameters: { maxTurns: 3 } },
          },
          caller("workflow-different-payload"),
        ),
      ).toMatchObject({ kind: "conflict", code: "idempotency-conflict" });
      const after = await store.freeze("project-one", "run-after");
      expect(after!["data-cleaning"]).not.toEqual(effective);
      expect(await store.freeze("project-one", "child-of-before", "run-before")).toEqual(
        frozenBefore,
      );
      expect(await store.freeze("project-one", "run-before")).toEqual(frozenBefore);
      expect(await store.exact(after!["data-cleaning"]!)).toMatchObject({
        configuration: publish.configuration,
      });
      expect(await store.exact(effective)).toMatchObject({ action: "default" });
      const restored = await store.management.execute(
        {
          ...restore,
          idempotencyKey: "workflow-restore",
          expectedReleaseRef: after!["data-cleaning"]!,
        },
        caller("workflow-restore"),
      );
      expect(restored).toMatchObject({
        kind: "published",
        release: {
          action: "restore-default",
          configuration: { prompts: { system: "默认任务指令" }, parameters: {} },
        },
      });
      expect(
        await store.management.read({ kind: "read", workflowId: "data-cleaning" }),
      ).toMatchObject({
        kind: "read",
        history: [{ action: "restore-default" }, { action: "publish" }],
      });
      const audit = await fixture.adminPool.query<{ count: string }>(
        "SELECT count(*) FROM audit.entries WHERE project_id = 'riskflow-system' AND action LIKE 'workflow-package.%'",
      );
      expect(audit.rows[0]?.count).toBe("2");

      const basePolicy = {
        policyRef: { entityId: "base-hybrid-policy", versionId: "1" },
        modelDeploymentRef: { entityId: "test-embedding", versionId: "1" },
        projectionCompatibilityRef: { entityId: "test-index", versionId: "1" },
        topK: 3,
        densePrefetchLimit: 4,
        bm25PrefetchLimit: 5,
        memberLimit: 6,
      };
      const projectId = "project-retrieval";
      const oldPackages = workflowPackageDescriptorsV1().flatMap((descriptor) => {
        const original = previousWorkflowDefaults[descriptor.id]?.[0];
        return original
          ? [{ ...descriptor, codeVersion: "1", defaultConfiguration: original }]
          : [];
      });
      const oldStore = createPostgresWorkflowGovernance({
        db: runtime.db,
        transactionUnit: createPostgresTransactionUnit(runtime),
        access,
        descriptors: oldPackages,
      });
      const oldRun = await oldStore.freeze(projectId, "before-deployment");
      const deployment = createDeploymentWorkflowGovernanceV1(
        {
          runtime,
          transactionUnit: createPostgresTransactionUnit(runtime),
          access,
          config: {
            projectBindings: [{ projectId }],
            governancePreparationBindings: [],
            sourceIngestionBindings: [],
          },
        },
        { resolveProject: () => ({ policies: { "hybrid-retrieval": basePolicy } }) },
        "000075",
      );
      if (restored?.kind !== "published") throw new Error("Expected a restored workflow release");
      for (const [releaseRef, text] of [
        [after!["data-cleaning"]!, "新版工作指令"],
        [restored.release.releaseRef, "默认任务指令"],
      ] as const) {
        expect(
          await deployment.readTaskPrompt({
            envelope: { taskType: "data-cleaning", workflowReleaseRef: releaseRef },
          }),
        ).toBe(text);
      }
      const beforeRetrieval = await deployment.freeze(projectId, "before-top-k");
      expect(await deployment.freeze(projectId, "resumed-child", "before-deployment")).toEqual(
        oldRun,
      );
      for (const id of ["retrieval-review", "risk-candidate-generation"] as const) {
        const oldRef = oldRun![id]!;
        const newRef = beforeRetrieval[id];
        expect(newRef).not.toEqual(oldRef);
        const original = await oldStore.exact(oldRef);
        expect(await deployment.exact(oldRef)).toEqual(original);
        const latest = await deployment.exact(newRef);
        expect(latest.configuration.prompts.system).not.toEqual(
          original!.configuration.prompts.system,
        );
        if (id === "retrieval-review") {
          expect(
            await deployment.readTaskPrompt({
              envelope: { taskType: id, workflowReleaseRef: newRef },
            }),
          ).toBe(latest.configuration.prompts.system);
          expect(
            await deployment.readTaskPrompt({
              envelope: { taskType: id, workflowReleaseRef: oldRef },
            }),
          ).toBeUndefined();
        } else {
          expect(await deployment.readCandidatePrompt(projectId, "resumed-child")).toBe(
            original!.configuration.prompts.system,
          );
          expect(await deployment.readCandidatePrompt(projectId, "before-top-k")).toBe(
            latest.configuration.prompts.system,
          );
        }
      }
      const retrievalCommand = {
        kind: "publish" as const,
        workflowId: "identification" as const,
        expectedReleaseRef: beforeRetrieval.identification,
        idempotencyKey: "publish-top-k",
        configuration: { prompts: {}, parameters: { topK: 2 } },
      };
      expect(
        await deployment.management.execute(
          {
            ...retrievalCommand,
            idempotencyKey: "over-limit-top-k",
            configuration: { prompts: {}, parameters: { topK: 5 } },
          },
          caller("over-limit-top-k"),
        ),
      ).toMatchObject({ kind: "invalid", field: "topK" });
      expect(
        await deployment.management.execute(retrievalCommand, caller("publish-top-k")),
      ).toMatchObject({ kind: "published" });
      await deployment.freeze(projectId, "after-top-k");
      await deployment.freeze(projectId, "child-of-old-retrieval", "before-top-k");
      expect(
        await deployment.activeRetrievalPolicy(projectId, "child-of-old-retrieval", basePolicy),
      ).toEqual(basePolicy);
      const derived = await deployment.activeRetrievalPolicy(projectId, "after-top-k", basePolicy);
      expect(derived.policyRef).not.toEqual(basePolicy.policyRef);
      expect(derived).toEqual({ ...basePolicy, topK: 2, policyRef: derived.policyRef });
      expect(await deployment.exactRetrievalPolicy(derived.policyRef, basePolicy)).toEqual(derived);
    } finally {
      await access.close();
      await runtime.close();
      await fixture.close();
    }
  }, 120_000);
});
