import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  OpenWarningCommandV1Schema,
  RiskDashboardWarningsSourceResultV1Schema,
  type AuthorizationContextV1,
  type RiskAssessmentRecordRefV1,
  type RiskDashboardTimelineEventV1,
  type RiskDashboardWarningsSourceRequestV1,
} from "@riskflow/contracts/ports";
import { WarningRecordSchema } from "@riskflow/contracts/records";
import { WARNING_TRIGGER_TYPE_VALUES } from "@riskflow/contracts/vocabulary";

import { createPostgresRuntime } from "../../src/postgres/pool.js";
import * as warningMigration from "../../src/postgres/migrations/warning-response/deliver-warning-tasks-and-in-app-notification/000044_warning_tasks_and_in_app_notification.js";
import * as warningTaskClosureMigration from "../../src/postgres/migrations/warning-response/redesign-warning-response-workspace/000060_warning_task_closure.js";
import {
  C26_FIXTURE_TIME,
  startWarningLifecycleFixture,
  type WarningLifecyclePostgresFixtureV1,
} from "./fixture.js";

const WARNING_TABLES = [
  "warning_records",
  "warning_response_tasks",
  "warning_response_task_versions",
  "warning_response_task_warnings",
  "notification_intents",
  "in_app_notifications",
  "warning_acknowledgements",
];

describe("C26 预警与处置任务 PostgreSQL 链", () => {
  let fixture: WarningLifecyclePostgresFixtureV1 | undefined;

  beforeAll(async () => {
    fixture = await startWarningLifecycleFixture();
  }, 300_000);

  afterAll(async () => {
    await fixture?.close().catch(() => undefined);
  }, 120_000);

  it("标准风险链从 C25 评估记录生成规范预警、唯一任务版本、通知意图、审计与事件", async () => {
    const state = fixture!;
    const assessment = await state.assess({ suffix: "g25" });
    expect(assessment.triggerTypes.length).toBeGreaterThanOrEqual(2);
    const tasksBefore = await state.taskRows();
    const versionsBefore =
      tasksBefore[0] === undefined
        ? 0
        : (await state.taskVersionRows(tasksBefore[0].taskId)).length;
    const before = {
      receipts: await state.countReceipts("warning-response.open"),
      audit: await state.countAuditEntries("warning-response.open"),
      events: await state.countEvents("warning.warning-recorded.v1"),
    };

    const opened = await state.adapter.open(
      await state.openCommand({
        commandId: "c26-open-g25",
        assessmentRecordRef: assessment.assessmentRecordRef,
      }),
    );
    expect(opened.kind).toBe("succeeded");
    if (opened.kind !== "succeeded") return;
    const result = opened.result;

    // 预警数等于评估记录的不同触发类型数，且每条都只保留本类型的触发指标。
    expect(result.warningRecordRefs).toHaveLength(assessment.triggerTypes.length);
    expect(assessment.triggerTypes.length).toBeGreaterThanOrEqual(3);
    const persisted = await state.warningRows({
      assessmentRecordRef: assessment.assessmentRecordRef,
    });
    expect(persisted.map((row) => row.triggerType).sort()).toEqual(
      [...assessment.triggerTypes].sort(),
    );
    for (const row of persisted) {
      const record = WarningRecordSchema.parse(row.payload);
      expect(record.warningRecordId).toBe(row.warningRecordId);
      expect(record.assessmentRecordId).toBe(assessment.assessmentRecordRef.reference.entityId);
      expect(record.warningLevel).toBe(assessment.riskLevel);
      expect(record.notificationStatus).toBe("intent-recorded");
      expect(record.triggerIndicators.every((entry) => entry.triggerType === row.triggerType)).toBe(
        true,
      );
      expect(record.evidenceReferences.length).toBeGreaterThan(0);
      expect(row.contentDigest).toMatch(/^[0-9a-f]{64}$/u);
      expect(row.auditEntryId).toBe("audit-c26-open-g25:warning-open");
      if (row.triggerType === "趋势/加速度/异常评分越限") {
        // 同类多指标规范归入同一条预警，不按指标拆分。
        expect(record.triggerIndicators.length).toBe(2);
      }
    }

    // 唯一处置任务：同一归集键下只推进一个版本，且所有预警共享该版本。
    expect(result.warningResponseTaskRefs).toHaveLength(1);
    const taskRef = result.warningResponseTaskRefs[0]!;
    const tasks = await state.taskRows();
    expect(tasks).toHaveLength(1);
    expect(tasks[0]!.taskId).toBe(taskRef.reference.entityId);
    expect(tasks[0]!.status).toBe("open");
    expect(tasks[0]!.currentVersionId).toBe(taskRef.reference.versionId);
    expect(Number(taskRef.reference.versionId)).toBe(versionsBefore + 1);
    expect(await state.taskVersionRows(taskRef.reference.entityId)).toHaveLength(
      versionsBefore + 1,
    );
    const links = (await state.taskLinkRows(taskRef.reference.entityId)).filter(
      (link) => link.firstIncludedVersionId === taskRef.reference.versionId,
    );
    expect(links.map((link) => link.warningRecordId).sort()).toEqual(
      result.warningRecordRefs.map((ref) => ref.reference.entityId).sort(),
    );

    // 通知意图：每条预警 × 每个接收人一条，渠道固定 in-app，任务引用与事件一致。
    expect(result.notificationIntentRefs).toHaveLength(
      result.warningRecordRefs.length * state.recipients.length,
    );
    expect(new Set(result.notificationIntentRefs.map((ref) => ref.reference.entityId)).size).toBe(
      result.notificationIntentRefs.length,
    );
    for (const warningRef of result.warningRecordRefs) {
      const intents = await state.intentRows(warningRef.reference.entityId);
      expect(intents.map((intent) => intent.recipientActorId)).toEqual(
        [...state.recipients].sort(),
      );
      expect(intents.every((intent) => intent.channel === "in-app")).toBe(true);
      expect(intents.every((intent) => intent.taskId === taskRef.reference.entityId)).toBe(true);
      expect(intents.every((intent) => intent.taskVersionId === taskRef.reference.versionId)).toBe(
        true,
      );
      expect(
        intents.every(
          (intent) => intent.notificationPolicyEntityId === state.notificationPolicyRef.entityId,
        ),
      ).toBe(true);
    }

    // 审计、回执与每条新预警一个事件；事件只携带公共引用。
    expect(await state.countReceipts("warning-response.open")).toBe(before.receipts + 1);
    expect(await state.countAuditEntries("warning-response.open")).toBe(before.audit + 1);
    expect(await state.countEvents("warning.warning-recorded.v1")).toBe(
      before.events + result.warningRecordRefs.length,
    );
    const event = await state.lastEvent("warning.warning-recorded.v1");
    expect(event?.aggregateRef).toEqual(taskRef);
    expect(event?.producerCommandId).toBe("c26-open-g25");
    if (event?.eventType === "warning.warning-recorded.v1") {
      expect(event.payload.notificationIntentRefs.length).toBe(state.recipients.length);
      expect(event.payload.warningRecordRef.kind).toBe("warning-record");
    }

    // G2.5 追溯链：任务的空间身份可回溯到预警引用的 C25 准备快照。
    const taskRow = (await state.taskRows()).find(
      (task) => task.taskId === taskRef.reference.entityId,
    )!;
    expect(await state.taskSpatialScopeTrace(taskRef.reference.entityId)).toBe(
      taskRow.spatialScopeEntityId,
    );
    expect(taskRow.riskInputEntityId).toBe("risk-record-c25");
    expect(assessment.evidenceSegmentIds.length).toBeGreaterThan(0);
  }, 240_000);

  it("同键重试与不同命令的语义重复都不重复预警、任务版本、意图、审计或事件", async () => {
    const state = fixture!;
    const assessment = await state.assess({ suffix: "replay" });
    const command = await state.openCommand({
      commandId: "c26-open-replay",
      assessmentRecordRef: assessment.assessmentRecordRef,
    });
    const first = await state.adapter.open(command);
    expect(first.kind).toBe("succeeded");
    if (first.kind !== "succeeded") return;
    const counts = {
      warnings: await state.countRows("business.warning_records"),
      tasks: await state.countRows("business.warning_response_tasks"),
      versions: await state.countRows("business.warning_response_task_versions"),
      intents: await state.countRows("business.notification_intents"),
      receipts: await state.countReceipts("warning-response.open"),
      audit: await state.countAuditEntries("warning-response.open"),
      events: await state.countEvents("warning.warning-recorded.v1"),
    };

    const replay = await state.adapter.open(command);
    expect(replay.kind).toBe("succeeded");
    if (replay.kind === "succeeded") {
      expect(replay.result).toEqual(first.result);
    }

    const otherCommand = await state.adapter.open(
      await state.openCommand({
        commandId: "c26-open-replay-second",
        assessmentRecordRef: assessment.assessmentRecordRef,
      }),
    );
    expect(otherCommand.kind).toBe("succeeded");
    if (otherCommand.kind === "succeeded") {
      expect(otherCommand.result).toEqual(first.result);
    }

    expect(await state.countRows("business.warning_records")).toBe(counts.warnings);
    expect(await state.countRows("business.warning_response_tasks")).toBe(counts.tasks);
    expect(await state.countRows("business.warning_response_task_versions")).toBe(counts.versions);
    expect(await state.countRows("business.notification_intents")).toBe(counts.intents);
    expect(await state.countEvents("warning.warning-recorded.v1")).toBe(counts.events);
    // 同键重试不新增回执；不同命令新增一次回执与审计，但不新增预警事实。
    expect(await state.countReceipts("warning-response.open")).toBe(counts.receipts + 1);
    expect(await state.countAuditEntries("warning-response.open")).toBe(counts.audit + 1);
  }, 240_000);

  it("同键异载荷返回 IDEMPOTENCY_CONFLICT 且既有事实不变", async () => {
    const state = fixture!;
    const assessment = await state.assess({ suffix: "conflict" });
    const other = await state.assess({ suffix: "conflict-other" });
    const command = await state.openCommand({
      commandId: "c26-open-conflict",
      assessmentRecordRef: assessment.assessmentRecordRef,
    });
    const first = await state.adapter.open(command);
    expect(first.kind).toBe("succeeded");
    const warningsBefore = await state.countRows("business.warning_records");

    const conflicting = await state.adapter.open({
      ...command,
      payload: { ...command.payload, assessmentRecordRef: other.assessmentRecordRef },
    });
    expect(conflicting.kind).toBe("failed");
    if (conflicting.kind === "failed") {
      expect(conflicting.error.code).toBe("IDEMPOTENCY_CONFLICT");
    }
    expect(await state.countRows("business.warning_records")).toBe(warningsBefore);
    const replay = await state.adapter.open(command);
    expect(replay.kind).toBe("succeeded");
    if (replay.kind === "succeeded" && first.kind === "succeeded") {
      expect(replay.result).toEqual(first.result);
    }
  }, 240_000);

  it("事务内任一写入失败时本次命令整体回滚并可安全重试", async () => {
    const state = fixture!;
    const assessment = await state.assess({ suffix: "rollback" });
    const before = {
      warnings: await state.countRows("business.warning_records"),
      tasks: await state.countRows("business.warning_response_tasks"),
      intents: await state.countRows("business.notification_intents"),
      events: await state.countEvents("warning.warning-recorded.v1"),
      receipts: await state.countReceipts("warning-response.open"),
    };
    await state.preinsertAuditConflict("c26-open-rollback");
    const failed = await state.adapter.open(
      await state.openCommand({
        commandId: "c26-open-rollback",
        assessmentRecordRef: assessment.assessmentRecordRef,
      }),
    );
    expect(failed.kind).toBe("failed");
    expect(await state.countRows("business.warning_records")).toBe(before.warnings);
    expect(await state.countRows("business.warning_response_tasks")).toBe(before.tasks);
    expect(await state.countRows("business.notification_intents")).toBe(before.intents);
    expect(await state.countEvents("warning.warning-recorded.v1")).toBe(before.events);
    expect(await state.countReceipts("warning-response.open")).toBe(before.receipts);

    await state.clearAuditConflict("c26-open-rollback");
    const retried = await state.adapter.open(
      await state.openCommand({
        commandId: "c26-open-rollback",
        assessmentRecordRef: assessment.assessmentRecordRef,
      }),
    );
    expect(retried.kind).toBe("succeeded");
    if (retried.kind === "succeeded") {
      expect(retried.result.warningRecordRefs.length).toBe(assessment.triggerTypes.length);
    }
  }, 240_000);

  it("持续越限归集到同一任务，关闭后重放旧评估且新评估产生新任务", async () => {
    const state = fixture!;
    const first = await state.assess({ suffix: "series-1" });
    const openedFirst = await state.adapter.open(
      await state.openCommand({
        commandId: "c26-open-series-1",
        assessmentRecordRef: first.assessmentRecordRef,
      }),
    );
    expect(openedFirst.kind).toBe("succeeded");
    if (openedFirst.kind !== "succeeded") return;
    const taskRef = openedFirst.result.warningResponseTaskRefs[0]!;

    const second = await state.assess({ suffix: "series-2" });
    const openedSecond = await state.adapter.open(
      await state.openCommand({
        commandId: "c26-open-series-2",
        assessmentRecordRef: second.assessmentRecordRef,
      }),
    );
    expect(openedSecond.kind).toBe("succeeded");
    if (openedSecond.kind !== "succeeded") return;
    const secondTaskRef = openedSecond.result.warningResponseTaskRefs[0]!;
    expect(secondTaskRef.reference.entityId).toBe(taskRef.reference.entityId);
    expect(Number(secondTaskRef.reference.versionId)).toBeGreaterThan(
      Number(taskRef.reference.versionId),
    );
    expect(await state.taskVersionRows(taskRef.reference.entityId)).toHaveLength(
      Number(secondTaskRef.reference.versionId),
    );
    expect((await state.taskRows()).filter((task) => task.status === "open")).toHaveLength(1);
    const links = await state.taskLinkRows(taskRef.reference.entityId);
    expect(
      links.filter((link) => link.firstIncludedVersionId === taskRef.reference.versionId),
    ).toHaveLength(first.triggerTypes.length);
    expect(
      links.filter((link) => link.firstIncludedVersionId === secondTaskRef.reference.versionId),
    ).toHaveLength(second.triggerTypes.length);

    // 历史链不受后续版本影响：重放第一条命令仍返回创建时的任务版本。
    const replayFirst = await state.adapter.open(
      await state.openCommand({
        commandId: "c26-open-series-1",
        assessmentRecordRef: first.assessmentRecordRef,
      }),
    );
    expect(replayFirst.kind).toBe("succeeded");
    if (replayFirst.kind === "succeeded") {
      expect(replayFirst.result).toEqual(openedFirst.result);
    }

    // 已关闭任务不被重新使用：同键的新预警创建新任务实体。
    await state.closeTask(taskRef.reference.entityId);
    await expect(
      sql`UPDATE business.warning_response_tasks
          SET status = 'open', updated_at = NOW()
          WHERE project_id = ${state.projectId}
            AND task_id = ${taskRef.reference.entityId}`.execute(state.db),
    ).rejects.toBeDefined();
    expect(
      (await state.taskRows()).find((task) => task.taskId === taskRef.reference.entityId)?.status,
    ).toBe("closed");
    const countsAfterClose = {
      tasks: await state.countRows("business.warning_response_tasks"),
      versions: await state.countRows("business.warning_response_task_versions"),
      intents: await state.countRows("business.notification_intents"),
      events: await state.countEvents("warning.warning-recorded.v1"),
    };
    const replayAfterClose = await state.adapter.open(
      await state.openCommand({
        commandId: "c26-open-series-1-after-close",
        assessmentRecordRef: first.assessmentRecordRef,
      }),
    );
    expect(replayAfterClose.kind).toBe("succeeded");
    if (replayAfterClose.kind === "succeeded") {
      expect(replayAfterClose.result).toEqual(openedFirst.result);
    }
    expect(await state.countRows("business.warning_response_tasks")).toBe(countsAfterClose.tasks);
    expect(await state.countRows("business.warning_response_task_versions")).toBe(
      countsAfterClose.versions,
    );
    expect(await state.countRows("business.notification_intents")).toBe(countsAfterClose.intents);
    expect(await state.countEvents("warning.warning-recorded.v1")).toBe(countsAfterClose.events);

    const third = await state.assess({ suffix: "series-3" });
    const openedThird = await state.adapter.open(
      await state.openCommand({
        commandId: "c26-open-series-3",
        assessmentRecordRef: third.assessmentRecordRef,
      }),
    );
    expect(openedThird.kind).toBe("succeeded");
    if (openedThird.kind !== "succeeded") return;
    const thirdTaskRef = openedThird.result.warningResponseTaskRefs[0]!;
    expect(thirdTaskRef.reference.entityId).not.toBe(taskRef.reference.entityId);
    expect(thirdTaskRef.reference.versionId).toBe("1");
    const tasks = await state.taskRows();
    expect(tasks.filter((task) => task.status === "open")).toHaveLength(1);
    expect(tasks.find((task) => task.taskId === taskRef.reference.entityId)?.status).toBe("closed");
  }, 300_000);

  it("人工关闭追加 closed 版本、指针、审计与事件，重放返回原关闭结果", async () => {
    const state = fixture!;
    const assessment = await state.assess({ suffix: "close-1" });
    const opened = await state.adapter.open(
      await state.openCommand({
        commandId: "c26-open-close-1",
        assessmentRecordRef: assessment.assessmentRecordRef,
      }),
    );
    expect(opened.kind).toBe("succeeded");
    if (opened.kind !== "succeeded") return;
    const taskRef = opened.result.warningResponseTaskRefs[0]!;
    const command = await state.closeTaskCommand({
      commandId: "c26-close-1",
      warningResponseTaskRef: taskRef,
      reasonCode: "c26-close-reason",
    });
    const closed = await state.adapter.closeTask(command);
    expect(closed.kind).toBe("succeeded");
    if (closed.kind !== "succeeded") return;
    expect(closed.result.kind).toBe("task-closure");
    if (closed.result.kind !== "task-closure") return;
    expect(closed.result.status).toBe("closed");
    // 新引用是同一实体的下一不可变 closed 版本，不是另一任务。
    expect(closed.result.previousTaskRef.reference.entityId).toBe(taskRef.reference.entityId);
    expect(closed.result.warningResponseTaskRef.reference.entityId).toBe(
      taskRef.reference.entityId,
    );
    expect(Number(closed.result.warningResponseTaskRef.reference.versionId)).toBe(
      Number(taskRef.reference.versionId) + 1,
    );

    const versions = await state.taskVersionRows(taskRef.reference.entityId);
    const closedVersion = versions.at(-1);
    expect(closedVersion?.status).toBe("closed");
    const task = (await state.taskRows()).find((row) => row.taskId === taskRef.reference.entityId);
    expect(task?.status).toBe("closed");
    expect(task?.currentVersionId).toBe(closed.result.warningResponseTaskRef.reference.versionId);
    expect(await state.countEvents("warning.task-closed.v1", "c26-close-1")).toBe(1);
    expect(await state.countAuditEntries("warning-response.close-task")).toBeGreaterThan(0);

    // 重放返回原关闭结果：不从当前指针重构，也不换最新版本。
    const replay = await state.adapter.closeTask(command);
    expect(replay.kind).toBe("succeeded");
    if (replay.kind === "succeeded" && replay.result.kind === "task-closure") {
      expect(replay.result.warningResponseTaskRef.reference.versionId).toBe(
        closed.result.warningResponseTaskRef.reference.versionId,
      );
    }
    expect(await state.countEvents("warning.task-closed.v1", "c26-close-1")).toBe(1);
  }, 300_000);

  it("关闭对陈旧版本与已关闭任务返回 STALE_VERSION 与业务冲突，不追加第二个关闭版本", async () => {
    const state = fixture!;
    const first = await state.assess({ suffix: "close-stale-1" });
    const openedFirst = await state.adapter.open(
      await state.openCommand({
        commandId: "c26-open-close-stale-1",
        assessmentRecordRef: first.assessmentRecordRef,
      }),
    );
    expect(openedFirst.kind).toBe("succeeded");
    if (openedFirst.kind !== "succeeded") return;
    const firstTaskRef = openedFirst.result.warningResponseTaskRefs[0]!;

    // 归集推进当前版本后，原版本成为陈旧版本。
    const second = await state.assess({ suffix: "close-stale-2" });
    const openedSecond = await state.adapter.open(
      await state.openCommand({
        commandId: "c26-open-close-stale-2",
        assessmentRecordRef: second.assessmentRecordRef,
      }),
    );
    expect(openedSecond.kind).toBe("succeeded");
    if (openedSecond.kind !== "succeeded") return;
    const currentTaskRef = openedSecond.result.warningResponseTaskRefs[0]!;

    const stale = await state.adapter.closeTask(
      await state.closeTaskCommand({
        commandId: "c26-close-stale",
        warningResponseTaskRef: firstTaskRef,
      }),
    );
    expect(stale.kind).toBe("failed");
    if (stale.kind === "failed") expect(stale.error.code).toBe("STALE_VERSION");

    const versionsBefore = (await state.taskVersionRows(currentTaskRef.reference.entityId)).length;
    const closed = await state.adapter.closeTask(
      await state.closeTaskCommand({
        commandId: "c26-close-current",
        warningResponseTaskRef: currentTaskRef,
      }),
    );
    expect(closed.kind).toBe("succeeded");
    const versionsAfter = await state.taskVersionRows(currentTaskRef.reference.entityId);
    expect(versionsAfter).toHaveLength(versionsBefore + 1);
    expect(versionsAfter.at(-1)?.status).toBe("closed");

    // 已关闭任务上再次关闭：业务冲突，不追加第二个 closed 版本。
    const again = await state.adapter.closeTask(
      await state.closeTaskCommand({
        commandId: "c26-close-again",
        warningResponseTaskRef: currentTaskRef,
      }),
    );
    expect(again.kind).toBe("failed");
    if (again.kind === "failed") expect(again.error.code).toBe("STALE_VERSION");
    expect(await state.taskVersionRows(currentTaskRef.reference.entityId)).toHaveLength(
      versionsBefore + 1,
    );
  }, 300_000);

  it("并发关闭同一任务只成功一次，失败方不追加版本也不写事件", async () => {
    const state = fixture!;
    const assessment = await state.assess({ suffix: "close-race" });
    const opened = await state.adapter.open(
      await state.openCommand({
        commandId: "c26-open-close-race",
        assessmentRecordRef: assessment.assessmentRecordRef,
      }),
    );
    expect(opened.kind).toBe("succeeded");
    if (opened.kind !== "succeeded") return;
    const taskRef = opened.result.warningResponseTaskRefs[0]!;
    const before = (await state.taskVersionRows(taskRef.reference.entityId)).length;
    const results = await Promise.all([
      state.adapter.closeTask(
        await state.closeTaskCommand({
          commandId: "c26-close-race-a",
          warningResponseTaskRef: taskRef,
        }),
      ),
      state.adapter.closeTask(
        await state.closeTaskCommand({
          commandId: "c26-close-race-b",
          warningResponseTaskRef: taskRef,
        }),
      ),
    ]);
    expect(results.filter((result) => result.kind === "succeeded")).toHaveLength(1);
    expect(results.filter((result) => result.kind === "failed")).toHaveLength(1);
    const after = await state.taskVersionRows(taskRef.reference.entityId);
    expect(after).toHaveLength(before + 1);
    expect(after.filter((row) => row.status === "closed")).toHaveLength(1);
  }, 300_000);

  it("不同命令并发打开同一评估只产生一组规范事实", async () => {
    const state = fixture!;
    const assessment = await state.assess({ suffix: "concurrent" });
    const openTask = (await state.taskRows()).find((task) => task.status === "open");
    const versionsBefore =
      openTask === undefined ? 0 : (await state.taskVersionRows(openTask.taskId)).length;
    const [left, right] = await Promise.all([
      state
        .openCommand({
          commandId: "c26-open-concurrent-a",
          assessmentRecordRef: assessment.assessmentRecordRef,
        })
        .then((command) => state.adapter.open(command)),
      state
        .openCommand({
          commandId: "c26-open-concurrent-b",
          assessmentRecordRef: assessment.assessmentRecordRef,
        })
        .then((command) => state.adapter.open(command)),
    ]);
    const results = [left, right];
    const succeeded = results.filter((result) => result.kind === "succeeded");
    const retryable = results.filter(
      (result) => result.kind === "failed" && result.error.retryable,
    );
    expect(succeeded.length + retryable.length).toBe(2);
    for (const result of succeeded) {
      if (result.kind !== "succeeded") continue;
      expect(result.result.warningRecordRefs).toHaveLength(assessment.triggerTypes.length);
    }
    const rows = await state.warningRows({
      assessmentRecordRef: assessment.assessmentRecordRef,
    });
    expect(rows).toHaveLength(assessment.triggerTypes.length);
    const taskRefs = [
      ...new Set(
        succeeded.map((result) => JSON.stringify(result.result.warningResponseTaskRefs[0])),
      ),
    ];
    expect(taskRefs).toHaveLength(1);
    const taskId = succeeded[0]!.result.warningResponseTaskRefs[0]!.reference.entityId;
    expect(await state.taskVersionRows(taskId)).toHaveLength(versionsBefore + 1);
  }, 300_000);

  it("策略与授权失败闭合且不产生副作用", async () => {
    const state = fixture!;
    const assessment = await state.assess({ suffix: "policy" });
    const warningsBefore = await state.countRows("business.warning_records");
    const receiptsBefore = await state.countReceipts("warning-response.open");

    // 策略只由服务端按部署清单解析：客户端再注入策略字段被契约层拒绝，也不落任何事实。
    const clientPolicyField = {
      ...(await state.openCommand({
        commandId: "c26-open-client-policy-field",
        assessmentRecordRef: assessment.assessmentRecordRef,
      })),
      payload: {
        assessmentRecordRef: assessment.assessmentRecordRef,
        warningAggregationPolicyRef: {
          entityId: "warning-aggregation-policy-other",
          versionId: "7",
        },
        notificationPolicyRef: { entityId: "notification-policy-other", versionId: "7" },
      },
    };
    expect(OpenWarningCommandV1Schema.safeParse(clientPolicyField).success).toBe(false);
    const injected = await state.adapter.open(clientPolicyField as never);
    expect(injected.kind).toBe("failed");
    if (injected.kind === "failed") {
      // 契约层拒绝映射为不可重试的技术失败；稳定码取模块错误映射当前值。
      expect(["UNSUPPORTED_CONTRACT", "TERMINAL_FAILURE"]).toContain(injected.error.code);
      expect(injected.error.retryable).toBe(false);
    }

    state.setPolicyAvailability("missing");
    const unresolved = await state.adapter.open(
      await state.openCommand({
        commandId: "c26-open-policy-missing",
        assessmentRecordRef: assessment.assessmentRecordRef,
      }),
    );
    state.setPolicyAvailability("available");
    expect(unresolved.kind).toBe("failed");
    if (unresolved.kind === "failed") {
      expect(unresolved.error.code).toBe("BUSINESS_BLOCKED");
      // 最小披露：错误只含稳定代码与引用，不含评估或证据正文。
      expect(JSON.stringify(unresolved.error)).not.toContain("triggerIndicators");
      expect(JSON.stringify(unresolved.error)).not.toContain("segment-");
    }

    const missingAssessment = await state.adapter.open(
      await state.openCommand({
        commandId: "c26-open-missing-assessment",
        assessmentRecordRef: await state.assessWithMissingAssessment(),
      }),
    );
    expect(missingAssessment.kind).toBe("failed");
    if (missingAssessment.kind === "failed") {
      expect(missingAssessment.error.code).toBe("AUTHORIZATION_DENIED");
    }

    const restrictedExisting = await state.adapter.open(
      await state.spatiallyRestrictedOpenCommand({
        commandId: "c26-open-restricted-existing",
        assessmentRecordRef: assessment.assessmentRecordRef,
      }),
    );
    const restrictedMissing = await state.adapter.open(
      await state.spatiallyRestrictedOpenCommand({
        commandId: "c26-open-restricted-missing",
        assessmentRecordRef: await state.assessWithMissingAssessment(),
      }),
    );
    for (const result of [restrictedExisting, restrictedMissing]) {
      expect(result.kind).toBe("failed");
      if (result.kind === "failed") {
        expect(result.error.code).toBe("AUTHORIZATION_DENIED");
      }
    }

    // 未获准工程的调用方得到不可枚举拒绝，且不泄露目标是否存在。
    const unauthorized = await state.adapter.open(
      state.foreignOpenCommand({
        commandId: "c26-open-foreign-project",
        assessmentRecordRef: assessment.assessmentRecordRef,
      }),
    );
    expect(unauthorized.kind).toBe("failed");
    if (unauthorized.kind === "failed") {
      expect(unauthorized.error.code).toBe("AUTHORIZATION_DENIED");
    }

    expect(await state.countRows("business.warning_records")).toBe(warningsBefore);
    expect(await state.countReceipts("warning-response.open")).toBe(receiptsBefore);
  }, 240_000);

  it("通知策略未解析到接收人时在提交前失败", async () => {
    const state = fixture!;
    const assessment = await state.assess({ suffix: "recipients" });
    state.setNotificationPolicy([]);
    const opened = await state.adapter.open(
      await state.openCommand({
        commandId: "c26-open-no-recipient",
        assessmentRecordRef: assessment.assessmentRecordRef,
      }),
    );
    state.setNotificationPolicy(state.recipients);
    expect(opened.kind).toBe("failed");
    expect(
      await state.warningRows({ assessmentRecordRef: assessment.assessmentRecordRef }),
    ).toHaveLength(0);
  }, 240_000);

  it("确认只追加独立事实并保持预警、任务与通知状态不变", async () => {
    const state = fixture!;
    const assessment = await state.assess({ suffix: "ack" });
    const opened = await state.adapter.open(
      await state.openCommand({
        commandId: "c26-open-ack",
        assessmentRecordRef: assessment.assessmentRecordRef,
      }),
    );
    expect(opened.kind).toBe("succeeded");
    if (opened.kind !== "succeeded") return;
    const warningRef = opened.result.warningRecordRefs[0]!;
    const taskRef = opened.result.warningResponseTaskRefs[0]!;
    const warningsBefore = await state.warningRows({
      assessmentRecordRef: assessment.assessmentRecordRef,
    });
    const intentsBefore = await state.intentRows(warningRef.reference.entityId);
    const taskBefore = (await state.taskRows()).find(
      (task) => task.taskId === taskRef.reference.entityId,
    )!;
    const auditBefore = await state.countAuditEntries("warning-response.acknowledge");
    const eventsBefore = await state.countEvents("warning.warning-acknowledged.v1");
    const receiptsBefore = await state.countReceipts("warning-response.acknowledge");

    const acknowledged = await state.adapter.acknowledge(
      (await state.acknowledgeCommand({
        commandId: "c26-ack-1",
        warningRecordRef: warningRef,
        warningResponseTaskRef: taskRef,
      })) as never,
    );
    expect(acknowledged).toEqual({
      kind: "succeeded",
      result: {
        kind: "acknowledgement",
        status: "acknowledged",
        warningRecordRef: warningRef,
        warningResponseTaskRef: taskRef,
      },
    });
    const rows = await state.acknowledgementRows({ warningRecordRef: warningRef });
    expect(rows).toEqual([
      { acknowledgedByActorId: state.managerId, taskVersionId: taskRef.reference.versionId },
    ]);
    expect(await state.countAuditEntries("warning-response.acknowledge")).toBe(auditBefore + 1);
    expect(await state.countEvents("warning.warning-acknowledged.v1")).toBe(eventsBefore + 1);
    expect(await state.countReceipts("warning-response.acknowledge")).toBe(receiptsBefore + 1);
    const event = await state.lastEvent("warning.warning-acknowledged.v1");
    expect(event?.aggregateRef).toEqual(taskRef);

    const unauthorizedCommand = await state.acknowledgeCommand({
      commandId: "c26-ack-invalid-authorization",
      warningRecordRef: warningRef,
      warningResponseTaskRef: taskRef,
    });
    const unauthorized = await state.adapter.acknowledge({
      ...unauthorizedCommand,
      authorization: {
        ...unauthorizedCommand.authorization,
        authorizationContextRef: {
          kind: "authorization-context",
          reference: { entityId: "authorization-absent", versionId: "1" },
        },
      },
    } as never);
    expect(unauthorized.kind).toBe("failed");
    if (unauthorized.kind === "failed") {
      expect(unauthorized.error.code).toBe("AUTHORIZATION_DENIED");
    }

    // 确认不解除风险：预警、任务、意图与投递状态全部保持原值。
    expect(
      await state.warningRows({ assessmentRecordRef: assessment.assessmentRecordRef }),
    ).toEqual(warningsBefore);
    expect(await state.intentRows(warningRef.reference.entityId)).toEqual(intentsBefore);
    const taskAfter = (await state.taskRows()).find(
      (task) => task.taskId === taskRef.reference.entityId,
    )!;
    expect(taskAfter).toEqual(taskBefore);
    expect(await state.notificationRows(intentsBefore.map((intent) => intent.intentId))).toEqual(
      [],
    );

    // 同键重试返回首次结果，同键异载荷优先返回幂等冲突，不重复任何事实。
    const replay = await state.adapter.acknowledge(
      (await state.acknowledgeCommand({
        commandId: "c26-ack-1",
        warningRecordRef: warningRef,
        warningResponseTaskRef: taskRef,
      })) as never,
    );
    expect(replay).toEqual(acknowledged);
    const idempotencyConflict = await state.adapter.acknowledge(
      (await state.acknowledgeCommand({
        commandId: "c26-ack-conflict",
        idempotencyKey: "c26-ack-1",
        warningRecordRef: {
          ...warningRef,
          reference: { ...warningRef.reference, entityId: "warning-absent" },
        },
        warningResponseTaskRef: taskRef,
      })) as never,
    );
    expect(idempotencyConflict.kind).toBe("failed");
    if (idempotencyConflict.kind === "failed") {
      expect(idempotencyConflict.error.code).toBe("IDEMPOTENCY_CONFLICT");
    }

    // 不同命令再次确认同一精确配对返回业务冲突。
    const second = await state.adapter.acknowledge(
      (await state.acknowledgeCommand({
        commandId: "c26-ack-2",
        warningRecordRef: warningRef,
        warningResponseTaskRef: taskRef,
      })) as never,
    );
    expect(second.kind).toBe("failed");
    if (second.kind === "failed") {
      expect(second.error.code).toBe("BUSINESS_BLOCKED");
    }
    expect(await state.acknowledgementRows({ warningRecordRef: warningRef })).toHaveLength(1);
    expect(await state.countEvents("warning.warning-acknowledged.v1")).toBe(eventsBefore + 1);
  }, 300_000);

  it("不匹配任务版本与陈旧任务版本分别返回业务阻塞和 STALE_VERSION", async () => {
    const state = fixture!;
    const first = await state.assess({ suffix: "version-1" });
    const second = await state.assess({ suffix: "version-2" });
    const openedFirst = await state.adapter.open(
      await state.openCommand({
        commandId: "c26-open-version-1",
        assessmentRecordRef: first.assessmentRecordRef,
      }),
    );
    const openedSecond = await state.adapter.open(
      await state.openCommand({
        commandId: "c26-open-version-2",
        assessmentRecordRef: second.assessmentRecordRef,
      }),
    );
    expect(openedFirst.kind).toBe("succeeded");
    expect(openedSecond.kind).toBe("succeeded");
    if (openedFirst.kind !== "succeeded" || openedSecond.kind !== "succeeded") return;
    const advancedTaskRef = openedSecond.result.warningResponseTaskRefs[0]!;
    const staleWarningRef = openedFirst.result.warningRecordRefs[0]!;

    const stale = await state.adapter.acknowledge(
      (await state.acknowledgeCommand({
        commandId: "c26-ack-stale",
        warningRecordRef: staleWarningRef,
        warningResponseTaskRef: {
          ...advancedTaskRef,
          reference: { ...advancedTaskRef.reference, versionId: "1" },
        },
      })) as never,
    );
    expect(stale.kind).toBe("failed");
    if (stale.kind === "failed") {
      expect(stale.error.code).toBe("STALE_VERSION");
    }

    const mismatched = await state.adapter.acknowledge(
      (await state.acknowledgeCommand({
        commandId: "c26-ack-mismatch",
        warningRecordRef: staleWarningRef,
        warningResponseTaskRef: {
          kind: "warning-response-task",
          reference: { entityId: "task-absent", versionId: "1" },
        },
      })) as never,
    );
    expect(mismatched.kind).toBe("failed");
    if (mismatched.kind === "failed") {
      expect(mismatched.error.code).toBe("AUTHORIZATION_DENIED");
    }
    expect(await state.acknowledgementRows({ warningRecordRef: staleWarningRef })).toEqual([]);
  }, 300_000);

  it("并发确认同一精确配对只建立一个确认", async () => {
    const state = fixture!;
    const assessment = await state.assess({ suffix: "ack-concurrent" });
    const opened = await state.adapter.open(
      await state.openCommand({
        commandId: "c26-open-ack-concurrent",
        assessmentRecordRef: assessment.assessmentRecordRef,
      }),
    );
    expect(opened.kind).toBe("succeeded");
    if (opened.kind !== "succeeded") return;
    const warningRef = opened.result.warningRecordRefs[0]!;
    const taskRef = opened.result.warningResponseTaskRefs[0]!;
    const [left, right] = await Promise.all([
      state
        .acknowledgeCommand({
          commandId: "c26-ack-concurrent-a",
          warningRecordRef: warningRef,
          warningResponseTaskRef: taskRef,
        })
        .then((command) => state.adapter.acknowledge(command as never)),
      state
        .acknowledgeCommand({
          commandId: "c26-ack-concurrent-b",
          warningRecordRef: warningRef,
          warningResponseTaskRef: taskRef,
        })
        .then((command) => state.adapter.acknowledge(command as never)),
    ]);
    const results = [left, right];
    expect(results.filter((result) => result.kind === "succeeded")).toHaveLength(1);
    expect(
      results
        .filter((result) => result.kind === "failed")
        .map((result) => (result.kind === "failed" ? result.error.code : "")),
    ).toEqual(["BUSINESS_BLOCKED"]);
    expect(await state.acknowledgementRows({ warningRecordRef: warningRef })).toHaveLength(1);
    expect(
      (await state.countEvents("warning.warning-acknowledged.v1", "c26-ack-concurrent-a")) +
        (await state.countEvents("warning.warning-acknowledged.v1", "c26-ack-concurrent-b")),
    ).toBe(1);
    expect((await state.lastEvent("warning.warning-acknowledged.v1"))?.producerCommandId).toBe(
      "c26-ack-concurrent-a",
    );
  }, 300_000);

  it("000044 迁移可重复 up 且逆序 down 后能重新建立七表", async () => {
    const state = fixture!;
    const migrator = state.c25.postgres.postgres.migrator;
    const runtime = createPostgresRuntime(migrator, "riskflow_migrator");
    try {
      const tableCount = async (): Promise<number> => {
        const result = await state.c25.postgres.postgres.adminPool.query<{ count: string }>(
          `SELECT COUNT(*)::text AS count FROM information_schema.tables
             WHERE table_schema = 'business' AND table_name = ANY($1::text[])`,
          [WARNING_TABLES],
        );
        return Number(result.rows[0]?.count ?? "0");
      };
      expect(await tableCount()).toBe(WARNING_TABLES.length);
      // 迁移必须可重复执行（IF NOT EXISTS + 审计外键守卫）。
      await warningMigration.up(runtime.db);
      expect(await tableCount()).toBe(WARNING_TABLES.length);
      await warningMigration.down(runtime.db);
      expect(await tableCount()).toBe(0);
      await warningMigration.up(runtime.db);
      expect(await tableCount()).toBe(WARNING_TABLES.length);
      // 逆序 down 只回到 000044：必须把后续迁移重新接上，任务版本表才回到当前结构。
      await warningTaskClosureMigration.up(runtime.db);
    } finally {
      await runtime.close();
    }
  }, 240_000);

  it("检查点证明预警和历史任务精确版本且不写事实", async () => {
    const state = fixture!;
    const assessment = await state.assess({ suffix: "checkpoint-warning" });
    const opened = await state.adapter.open(
      await state.openCommand({
        commandId: "checkpoint-warning-open",
        assessmentRecordRef: assessment.assessmentRecordRef,
      }),
    );
    expect(opened.kind).toBe("succeeded");
    if (opened.kind !== "succeeded") return;
    const next = await state.assess({ suffix: "checkpoint-warning-next" });
    expect(
      (
        await state.adapter.open(
          await state.openCommand({
            commandId: "checkpoint-warning-next-open",
            assessmentRecordRef: next.assessmentRecordRef,
          }),
        )
      ).kind,
    ).toBe("succeeded");
    const invocationId = "checkpoint-warning-read";
    const historicalTask = opened.result.warningResponseTaskRefs[0]!;
    const currentTask = (await state.taskRows()).find(
      (task) => task.taskId === historicalTask.reference.entityId,
    );
    expect(currentTask?.currentVersionId).not.toBe(historicalTask.reference.versionId);
    const input = {
      projectId: state.projectId,
      actorId: state.managerId,
      invocationId,
      requestedAt: C26_FIXTURE_TIME,
      authorization: await state.readAuthorization(invocationId),
    };
    const counts = async () =>
      (
        await state.c25.postgres.postgres.adminPool.query(`SELECT
      (SELECT count(*) FROM audit.entries) AS audit,
      (SELECT count(*) FROM business.command_receipts) AS receipts,
      (SELECT count(*) FROM business.artifact_manifests) AS artifacts,
      (SELECT count(*) FROM business.artifact_access_records) AS accesses,
      (SELECT count(*) FROM outbox.events) AS events`)
      ).rows;
    const before = await counts();
    for (const reference of [
      ...opened.result.warningRecordRefs,
      ...opened.result.warningResponseTaskRefs,
    ]) {
      expect(await state.adapter.verifyCheckpointReference({ ...input, reference })).toBe(true);
      if (reference.kind === "warning-response-task") {
        expect(
          await state.adapter.verifyCheckpointReference({
            ...input,
            reference,
            assessmentRecordRef: assessment.assessmentRecordRef,
          }),
        ).toBe(true);
        expect(
          await state.adapter.verifyCheckpointReference({
            ...input,
            reference,
            assessmentRecordRef: {
              ...assessment.assessmentRecordRef,
              reference: {
                ...assessment.assessmentRecordRef.reference,
                versionId: "missing",
              },
            },
          }),
        ).toBe(false);
      }
      for (const invalid of [
        { projectId: "another-project" },
        { actorId: "another-actor" },
        // IP-01/D-01 起读端口只按已登记授权上下文与当前权限判定，不再按调用标识复验签发身份。
        { authorization: { ...input.authorization, spatialScopeRefs: [] } },
        { reference: { ...reference, reference: { ...reference.reference, versionId: "9999" } } },
      ])
        expect(
          await state.adapter.verifyCheckpointReference({ ...input, reference, ...invalid }),
        ).toBe(false);
    }
    expect(await counts()).toEqual(before);
  }, 120_000);

  // ================================================================== C34 只读

  /** 读查询的公共信封：身份即 queryId，授权由夹具按同一身份签发。 */
  const readQuery = async (
    state: WarningLifecyclePostgresFixtureV1,
    input: {
      readonly queryId: string;
      readonly payload: Record<string, unknown>;
      readonly restricted?: boolean;
    },
  ) => {
    const spatialScopeRefs =
      input.restricted === true ? [state.restrictedScopeRef] : [state.c25.accessRootScopeRef];
    return {
      kind: "read" as const,
      queryId: input.queryId,
      projectId: state.projectId,
      actorId: state.managerId,
      requestedAt: C26_FIXTURE_TIME,
      authorization:
        input.restricted === true
          ? await state.restrictedReadAuthorization(input.queryId, spatialScopeRefs)
          : await state.readAuthorization(input.queryId, spatialScopeRefs),
      payload: input.payload,
    };
  };

  /** 目标不存在、越权与未注入都必须收口为类型化失败，绝不抛错或返回半份结果。 */
  const expectClosed = (result: unknown, detailCode: string) => {
    expect(result).toMatchObject({
      kind: "failed",
      error: { code: "BUSINESS_BLOCKED", blockerKind: detailCode, retryable: false },
    });
  };

  it("预警目录按空间与触发类型独立筛选，确认状态取自独立确认事实", async () => {
    const state = fixture!;
    const assessment = await state.assess({ suffix: "read-catalog" });
    const opened = await state.adapter.open(
      await state.openCommand({
        commandId: "c26-read-catalog-open",
        assessmentRecordRef: assessment.assessmentRecordRef,
      }),
    );
    expect(opened.kind).toBe("succeeded");
    if (opened.kind !== "succeeded") return;
    const allRefs = opened.result.warningRecordRefs;
    const acked = allRefs[0]!;
    expect(
      (
        await state.adapter.acknowledge(
          await state.acknowledgeCommand({
            commandId: "c26-read-catalog-ack",
            warningRecordRef: acked,
            warningResponseTaskRef: opened.result.warningResponseTaskRefs[0]!,
          }),
        )
      ).kind,
    ).toBe("succeeded");

    const catalog = await state.adapter.read(
      await readQuery(state, {
        queryId: "c26-read-catalog",
        payload: { operation: "warning-catalog" },
      }),
    );
    expect(catalog).toMatchObject({ kind: "succeeded", result: { kind: "warning-catalog" } });
    if (catalog.kind !== "succeeded" || catalog.result.kind !== "warning-catalog") return;
    const mine = catalog.result.items.filter(
      (item) =>
        item.assessmentRecordRef.reference.entityId ===
        assessment.assessmentRecordRef.reference.entityId,
    );
    expect(mine).toHaveLength(allRefs.length);
    for (const item of mine) {
      expect(item.taskRef.reference.entityId).toBe(
        opened.result.warningResponseTaskRefs[0]!.reference.entityId,
      );
      expect(item.warningLevel).toBe(assessment.riskLevel);
      expect(item.acknowledged).toBe(
        item.warningRecordRef.reference.entityId === acked.reference.entityId,
      );
      expect(assessment.triggerTypes.includes(item.triggerType)).toBe(true);
    }
    // 触发类型是独立筛选：命中时每条都必须是该类型，未命中的类型必须排除本评估的全部预警。
    const hit = assessment.triggerTypes[0]!;
    const hitCatalog = await state.adapter.read(
      await readQuery(state, {
        queryId: "c26-read-catalog-hit",
        payload: { operation: "warning-catalog", triggerType: hit },
      }),
    );
    expect(hitCatalog).toMatchObject({ kind: "succeeded" });
    if (hitCatalog.kind !== "succeeded" || hitCatalog.result.kind !== "warning-catalog") return;
    expect(hitCatalog.result.items.length).toBeGreaterThan(0);
    expect(hitCatalog.result.items.every((item) => item.triggerType === hit)).toBe(true);
    const other = WARNING_TRIGGER_TYPE_VALUES.find(
      (triggerType) => !assessment.triggerTypes.includes(triggerType),
    );
    expect(other).toBeDefined();
    const otherCatalog = await state.adapter.read(
      await readQuery(state, {
        queryId: "c26-read-catalog-other",
        payload: { operation: "warning-catalog", triggerType: other! },
      }),
    );
    expect(otherCatalog).toMatchObject({ kind: "succeeded" });
    if (otherCatalog.kind !== "succeeded" || otherCatalog.result.kind !== "warning-catalog") return;
    expect(
      otherCatalog.result.items.every(
        (item) =>
          item.assessmentRecordRef.reference.entityId !==
          assessment.assessmentRecordRef.reference.entityId,
      ),
    ).toBe(true);
    // 动作可用性只由分支授权决定，读成功不推断写能力。
    expect(catalog.result.actions).toContainEqual({
      branch: "warning-response.acknowledge",
      availability: "allowed",
    });
  }, 240_000);

  it("任务目录给出精确风险输入版本、空间范围与去重预警数，按状态与游标推进", async () => {
    const state = fixture!;
    const first = await state.assess({ suffix: "read-task-a" });
    const second = await state.assess({ suffix: "read-task-b" });
    for (const [index, assessment] of [first, second].entries()) {
      const opened = await state.adapter.open(
        await state.openCommand({
          commandId: `c26-read-task-open-${index}`,
          assessmentRecordRef: assessment.assessmentRecordRef,
        }),
      );
      expect(opened.kind).toBe("succeeded");
    }
    const before = await state.db
      .selectFrom("business.warning_response_tasks")
      .select(["task_id"])
      .where("project_id", "=", state.projectId)
      .where("status", "=", "open")
      .execute();
    const target = before.find(
      (row) => first.assessmentRecordRef.reference.entityId !== undefined && row.task_id.length > 0,
    )!;
    const openCount = before.length;
    expect(openCount).toBeGreaterThanOrEqual(1);

    const all = await state.adapter.read(
      await readQuery(state, {
        queryId: "c26-read-task-all",
        payload: { operation: "task-catalog" },
      }),
    );
    expect(all).toMatchObject({ kind: "succeeded", result: { kind: "task-catalog" } });
    if (all.kind !== "succeeded" || all.result.kind !== "task-catalog") return;
    for (const item of all.result.items) {
      expect(item.status).toBe("open");
      // 风险输入的精确版本只登记在关联预警上，绝不用聚合键的空版本或默认版本。
      expect(item.riskInput.reference.versionId.length).toBeGreaterThan(0);
      expect(item.spatialScopeRef.reference.versionId.length).toBeGreaterThan(0);
      expect(item.warningCount).toBeGreaterThanOrEqual(1);
    }

    // 分页：首页一行并给出游标，游标续页不重复、不越界。
    const page1 = await state.adapter.read(
      await readQuery(state, {
        queryId: "c26-read-task-page-1",
        payload: { operation: "task-catalog", pageSize: 1 },
      }),
    );
    expect(page1).toMatchObject({ kind: "succeeded" });
    if (page1.kind !== "succeeded" || page1.result.kind !== "task-catalog") return;
    expect(page1.result.items).toHaveLength(1);
    const collected = [...page1.result.items.map((item) => item.taskRef.reference.entityId)];
    let cursor = page1.result.nextCursor;
    while (cursor !== undefined) {
      const next = await state.adapter.read(
        await readQuery(state, {
          queryId: `c26-read-task-page-${collected.length + 1}`,
          payload: { operation: "task-catalog", pageSize: 1, cursor },
        }),
      );
      expect(next).toMatchObject({ kind: "succeeded" });
      if (next.kind !== "succeeded" || next.result.kind !== "task-catalog") return;
      collected.push(...next.result.items.map((item) => item.taskRef.reference.entityId));
      cursor = next.result.nextCursor;
    }
    expect(collected).toHaveLength(new Set(collected).size);
    expect(new Set(collected)).toEqual(
      new Set(all.result.items.map((item) => item.taskRef.reference.entityId)),
    );
    expect(target.task_id.length).toBeGreaterThan(0);
  }, 240_000);

  it("目录游标绑定查询与授权：筛选改变、授权范围改变与格式篡改一律拒绝", async () => {
    const state = fixture!;
    const assessment = await state.assess({ suffix: "read-cursor" });
    await state.adapter.open(
      await state.openCommand({
        commandId: "c26-read-cursor-open",
        assessmentRecordRef: assessment.assessmentRecordRef,
      }),
    );
    const first = await state.adapter.read(
      await readQuery(state, {
        queryId: "c26-read-cursor-page-1",
        payload: { operation: "warning-catalog", pageSize: 1 },
      }),
    );
    expect(first).toMatchObject({ kind: "succeeded" });
    if (first.kind !== "succeeded" || first.result.kind !== "warning-catalog") return;
    if (first.result.nextCursor === undefined) return;
    const cursor = first.result.nextCursor;

    // 换筛选续页：游标不再匹配当前查询，整体拒绝而不是从头重来。
    const changed = await state.adapter.read(
      await readQuery(state, {
        queryId: "c26-read-cursor-page-2-changed",
        payload: {
          operation: "warning-catalog",
          pageSize: 1,
          cursor,
          triggerType: "监测指标越限",
        },
      }),
    );
    expect(changed).toMatchObject({ kind: "failed", error: { code: "AUTHORIZATION_DENIED" } });

    // 换空间授权续页：作用域改变一律拒绝。
    const rescoped = await state.adapter.read(
      await readQuery(state, {
        queryId: "c26-read-cursor-page-2-restricted",
        payload: { operation: "warning-catalog", pageSize: 1, cursor },
        restricted: true,
      }),
    );
    expect(rescoped).toMatchObject({ kind: "failed", error: { code: "AUTHORIZATION_DENIED" } });

    // 格式篡改：解码失败同样整体拒绝。
    const tampered = await state.adapter.read(
      await readQuery(state, {
        queryId: "c26-read-cursor-page-2-tampered",
        payload: { operation: "warning-catalog", pageSize: 1, cursor: "not-a-cursor" },
      }),
    );
    expect(tampered).toMatchObject({ kind: "failed", error: { code: "AUTHORIZATION_DENIED" } });
  }, 240_000);

  it("所属摘要只聚合获准空间的开放任务与去重预警，不泄露未授权总量", async () => {
    const state = fixture!;
    const assessment = await state.assess({ suffix: "read-overview" });
    const opened = await state.adapter.open(
      await state.openCommand({
        commandId: "c26-read-overview-open",
        assessmentRecordRef: assessment.assessmentRecordRef,
      }),
    );
    expect(opened.kind).toBe("succeeded");
    if (opened.kind !== "succeeded") return;

    const overview = await state.adapter.read(
      await readQuery(state, { queryId: "c26-read-overview", payload: { operation: "overview" } }),
    );
    expect(overview).toMatchObject({ kind: "succeeded", result: { kind: "overview" } });
    if (overview.kind !== "succeeded" || overview.result.kind !== "overview") return;
    const openTasks = await state.db
      .selectFrom("business.warning_response_tasks")
      .select(["task_id"])
      .where("project_id", "=", state.projectId)
      .where("status", "=", "open")
      .execute();
    expect(overview.result.openTaskCount).toBe(openTasks.length);
    const distinct = await state.db
      .selectFrom("business.warning_response_task_warnings")
      .select(["warning_record_id"])
      .distinct()
      .where("project_id", "=", state.projectId)
      .execute();
    expect(overview.result.warningCount).toBeLessThanOrEqual(distinct.length);
    expect(
      overview.result.levelCounts.reduce((sum, entry) => sum + entry.count, 0),
    ).toBeLessThanOrEqual(distinct.length);
    expect(overview.result.levelCounts.map((entry) => entry.warningLevel)).toEqual(
      [...overview.result.levelCounts.map((entry) => entry.warningLevel)].sort((left, right) =>
        left.localeCompare(right),
      ),
    );
    expect(overview.result.asOf).toBe(C26_FIXTURE_TIME);
  }, 240_000);

  it("精确预警读给出正文、确认与通知披露，投递时刻只由已登记投递行证明", async () => {
    const state = fixture!;
    const assessment = await state.assess({ suffix: "read-warning" });
    const opened = await state.adapter.open(
      await state.openCommand({
        commandId: "c26-read-warning-open",
        assessmentRecordRef: assessment.assessmentRecordRef,
      }),
    );
    expect(opened.kind).toBe("succeeded");
    if (opened.kind !== "succeeded") return;
    const target = opened.result.warningRecordRefs[0]!;
    const taskRef = opened.result.warningResponseTaskRefs[0]!;

    const pending = await state.adapter.read(
      await readQuery(state, {
        queryId: "c26-read-warning-pending",
        payload: { operation: "warning-read", warningRecordRef: target },
      }),
    );
    expect(pending).toMatchObject({ kind: "succeeded", result: { kind: "warning-read" } });
    if (pending.kind !== "succeeded" || pending.result.kind !== "warning-read") return;
    expect(pending.result.warningRecord.warningRecordId).toBe(target.reference.entityId);
    expect(pending.result.assessmentRecordRef.reference.entityId).toBe(
      assessment.assessmentRecordRef.reference.entityId,
    );
    expect(pending.result.taskRef.reference.entityId).toBe(taskRef.reference.entityId);
    expect(pending.result.acknowledgement).toBeUndefined();
    expect(pending.result.notifications.length).toBeGreaterThan(0);
    // 意图自身不证明已送达：未经幂等消费者投递的意图没有 deliveredAt。
    expect(pending.result.notifications.every((entry) => entry.deliveredAt === undefined)).toBe(
      true,
    );
    expect(pending.result.notifications.every((entry) => entry.recipientActorId.length > 0)).toBe(
      true,
    );

    const intents = await state.intentRows(target.reference.entityId);
    await state.deliverInApp({
      producerCommandId: "c26-read-warning-open",
      warningRecordRef: target,
      warningResponseTaskRef: taskRef,
      notificationIntentRefs: intents.map((intent) => ({
        kind: "notification-intent" as const,
        reference: { entityId: intent.intentId, versionId: intent.intentVersionId },
      })),
    });
    const delivered = await state.notificationRows(intents.map((intent) => intent.intentId));
    expect(delivered.length).toBe(intents.length);
    const afterDelivery = await state.adapter.read(
      await readQuery(state, {
        queryId: "c26-read-warning-delivered",
        payload: { operation: "warning-read", warningRecordRef: target },
      }),
    );
    expect(afterDelivery).toMatchObject({ kind: "succeeded" });
    if (afterDelivery.kind !== "succeeded" || afterDelivery.result.kind !== "warning-read") return;
    expect(
      afterDelivery.result.notifications.some((entry) => entry.deliveredAt !== undefined),
    ).toBe(true);

    // 确认是独立事实：确认后目录与精确读都能看到同一条确认。
    await state.adapter.acknowledge(
      await state.acknowledgeCommand({
        commandId: "c26-read-warning-ack",
        warningRecordRef: target,
        warningResponseTaskRef: taskRef,
      }),
    );
    const acknowledged = await state.adapter.read(
      await readQuery(state, {
        queryId: "c26-read-warning-acked",
        payload: { operation: "warning-read", warningRecordRef: target },
      }),
    );
    expect(acknowledged).toMatchObject({ kind: "succeeded" });
    if (acknowledged.kind !== "succeeded" || acknowledged.result.kind !== "warning-read") return;
    expect(acknowledged.result.acknowledgement).toMatchObject({
      actorId: state.managerId,
      acknowledgedAt: C26_FIXTURE_TIME,
    });
    const catalog = await state.adapter.read(
      await readQuery(state, {
        queryId: "c26-read-warning-catalog",
        payload: { operation: "warning-catalog" },
      }),
    );
    expect(catalog).toMatchObject({ kind: "succeeded" });
    if (catalog.kind !== "succeeded" || catalog.result.kind !== "warning-catalog") return;
    expect(
      catalog.result.items.find(
        (item) => item.warningRecordRef.reference.entityId === target.reference.entityId,
      )?.acknowledged,
    ).toBe(true);
  }, 240_000);

  it("目标不存在与跨空间同形失败；未注入的所属接缝整体失败闭合", async () => {
    const state = fixture!;
    const assessment = await state.assess({ suffix: "read-deny" });
    const opened = await state.adapter.open(
      await state.openCommand({
        commandId: "c26-read-deny-open",
        assessmentRecordRef: assessment.assessmentRecordRef,
      }),
    );
    expect(opened.kind).toBe("succeeded");
    if (opened.kind !== "succeeded") return;
    const target = opened.result.warningRecordRefs[0]!;

    const absent = await state.adapter.read(
      await readQuery(state, {
        queryId: "c26-read-deny-absent",
        payload: {
          operation: "warning-read",
          warningRecordRef: {
            kind: "warning-record",
            reference: { entityId: "warning-record-absent", versionId: "1" },
          },
        },
      }),
    );
    const outOfScope = await state.adapter.read(
      await readQuery(state, {
        queryId: "c26-read-deny-out-of-scope",
        payload: { operation: "warning-read", warningRecordRef: target },
        restricted: true,
      }),
    );
    expectClosed(absent, "warning-record-not-found");
    expectClosed(outOfScope, "warning-record-not-found");

    // 未注入的所属接缝：没有事实就说没有，而不是用空集合或空建议冒充。
    // recommendation-read 会真的去问 C27；C27 未注入即失败，不返回空建议。
    const unwiredRecommendation = await state.adapter.read(
      await readQuery(state, {
        queryId: "c26-read-deny-unwired",
        payload: {
          operation: "recommendation-read",
          responseRecommendationRef: {
            kind: "response-recommendation",
            reference: { entityId: "response-recommendation-absent", versionId: "1" },
          },
        },
      }),
    );
    expect(unwiredRecommendation).toMatchObject({
      kind: "failed",
      error: { retryable: false },
    });
    // 目标不存在与跨空间同形：任务自身事实先收口，不因为某组关系未接线就泄露存在性。
    const absentTask = await state.adapter.read(
      await readQuery(state, {
        queryId: "c26-read-deny-unwired-task",
        payload: {
          operation: "task-read",
          warningResponseTaskRef: {
            kind: "warning-response-task",
            reference: { entityId: "task-absent", versionId: "1" },
          },
        },
      }),
    );
    expectClosed(absentTask, "warning-response-task-not-found");
    // 任务正文只读 C26 自有事实：所属接缝未注入不影响任务元数据与关闭事实。
    const existingTask = (await state.taskRows())[0]!;
    const existingTaskRead = await state.adapter.read(
      await readQuery(state, {
        queryId: "c26-read-deny-unwired-task-existing",
        payload: {
          operation: "task-read",
          warningResponseTaskRef: {
            kind: "warning-response-task",
            reference: {
              entityId: existingTask.taskId,
              versionId: existingTask.currentVersionId,
            },
          },
        },
      }),
    );
    expect(existingTaskRead.kind, JSON.stringify(existingTaskRead)).toBe("succeeded");
    if (existingTaskRead.kind === "succeeded") {
      expect(existingTaskRead.result.kind).toBe("task-read");
    }
    // 关系页才经所属接缝：未注入即整体失败闭合，不用空关系冒充「还没有」。
    expectClosed(
      await state.adapter.read(
        await readQuery(state, {
          queryId: "c26-read-deny-unwired-relations",
          payload: {
            operation: "task-relations",
            warningResponseTaskRef: {
              kind: "warning-response-task",
              reference: {
                entityId: existingTask.taskId,
                versionId: existingTask.currentVersionId,
              },
            },
            relationKind: "recommendation",
          },
        }),
      ),
      "owning-read-seam-not-injected",
    );
  }, 240_000);

  // ============================================================ CH-3 仪表盘预警来源

  const dashboardScope = (state: WarningLifecyclePostgresFixtureV1): string[] => [
    state.c25.accessRootScopeRef.reference.entityId,
  ];

  /** 仪表盘请求信封：授权默认覆盖入口空间，时间上界取远晚于夹具登记时刻的值。 */
  const dashboardRequest = async (
    state: WarningLifecyclePostgresFixtureV1,
    input: {
      readonly queryId: string;
      readonly pageSize?: number;
      readonly asOf?: string;
      readonly spatialScopeRef?: NonNullable<
        RiskDashboardWarningsSourceRequestV1["spatialScopeRef"]
      >;
      readonly authorization?: AuthorizationContextV1;
      readonly projectId?: string;
      readonly actorId?: string;
    },
  ): Promise<RiskDashboardWarningsSourceRequestV1> => {
    const authorization =
      input.authorization ??
      (await state.readAuthorization(input.queryId, [state.c25.accessRootScopeRef]));
    return {
      queryId: input.queryId,
      projectId: input.projectId ?? state.projectId,
      actorId: input.actorId ?? state.managerId,
      requestedAt: C26_FIXTURE_TIME,
      authorization,
      ...(input.spatialScopeRef === undefined ? {} : { spatialScopeRef: input.spatialScopeRef }),
      timeline: {
        asOf: input.asOf ?? "2034-12-31T00:00:00.000000Z",
        pageSize: input.pageSize ?? 5,
      },
    };
  };

  interface WarningDashboardFactsV1 {
    readonly openTaskCount: number;
    readonly openTaskWarningCount: number;
    readonly warningLevelCounts: readonly { warningLevel: string; count: number }[];
    readonly unacknowledgedWarningCount: number;
    readonly unacknowledgedLevelCounts: readonly { warningLevel: string; count: number }[];
    readonly warningRows: readonly {
      readonly warningRecordId: string;
      readonly versionId: string;
      readonly riskLevelId: string;
      readonly acknowledged: boolean;
    }[];
  }

  /**
   * 从登记事实独立推导期望值：任务、任务—预警关联、预警版本与确认版本分别查询，
   * 等级分布由测试侧按行聚合，不复制被测 SQL。
   */
  const readDashboardFacts = async (
    state: WarningLifecyclePostgresFixtureV1,
    scopeEntityIds: readonly string[],
  ): Promise<WarningDashboardFactsV1> => {
    const pool = state.c25.postgres.postgres.adminPool;
    const scope = [...scopeEntityIds];
    const tasks = await pool.query<{ count: string }>(
      `SELECT count(*)::text AS count
         FROM business.warning_response_tasks
        WHERE project_id = $1 AND status = 'open' AND spatial_scope_entity_id = ANY($2::text[])`,
      [state.projectId, scope],
    );
    const openWarnings = await pool.query<{ count: string }>(
      `SELECT count(DISTINCT link.warning_record_id)::text AS count
         FROM business.warning_response_task_warnings AS link
         JOIN business.warning_response_tasks AS task
           ON task.project_id = link.project_id AND task.task_id = link.task_id
        WHERE link.project_id = $1 AND task.status = 'open'
          AND task.spatial_scope_entity_id = ANY($2::text[])`,
      [state.projectId, scope],
    );
    const warnings = await pool.query<{
      warning_record_id: string;
      version_id: string;
      risk_level_id: string;
    }>(
      `SELECT warning_record_id, version_id, risk_level_id
         FROM business.warning_records
        WHERE project_id = $1 AND spatial_scope_entity_id = ANY($2::text[])`,
      [state.projectId, scope],
    );
    const acknowledgements = await pool.query<{
      warning_record_id: string;
      warning_record_version_id: string;
    }>(
      `SELECT warning_record_id, warning_record_version_id
         FROM business.warning_acknowledgements
        WHERE project_id = $1`,
      [state.projectId],
    );
    const acknowledged = new Set(
      acknowledgements.rows.map(
        (row) => `${row.warning_record_id}\u0000${row.warning_record_version_id}`,
      ),
    );
    const levelCounts = (
      rows: readonly { readonly riskLevelId: string }[],
    ): readonly { warningLevel: string; count: number }[] => {
      const counts = new Map<string, number>();
      for (const row of rows) {
        counts.set(row.riskLevelId, (counts.get(row.riskLevelId) ?? 0) + 1);
      }
      return [...counts.entries()]
        .sort(([left], [right]) => (left < right ? -1 : 1))
        .map(([warningLevel, count]) => ({ warningLevel, count }));
    };
    const rows = warnings.rows.map((row) => ({
      warningRecordId: row.warning_record_id,
      versionId: row.version_id,
      riskLevelId: row.risk_level_id,
      acknowledged: acknowledged.has(`${row.warning_record_id}\u0000${row.version_id}`),
    }));
    const unacknowledgedRows = rows.filter((row) => !row.acknowledged);
    return {
      openTaskCount: Number(tasks.rows[0]!.count),
      openTaskWarningCount: Number(openWarnings.rows[0]!.count),
      warningLevelCounts: levelCounts(rows),
      unacknowledgedWarningCount: unacknowledgedRows.length,
      unacknowledgedLevelCounts: levelCounts(unacknowledgedRows),
      warningRows: rows,
    };
  };

  /** 仅按源行复制登记事实；版本、评估头与空间可按用例覆盖，正文同步改写身份字段。 */
  const cloneWarningRow = async (
    state: WarningLifecyclePostgresFixtureV1,
    input: {
      readonly sourceWarningId: string;
      readonly sourceVersionId: string;
      readonly warningRecordId: string;
      readonly versionId: string;
      readonly assessmentRecordRef: RiskAssessmentRecordRefV1;
      readonly spatialScope?: { readonly entityId: string; readonly versionId: string };
      readonly recordedAt?: string;
    },
  ): Promise<void> => {
    await state.c25.postgres.postgres.adminPool.query(
      `INSERT INTO business.warning_records
         (project_id, warning_record_id, version_id, schema_version,
          assessment_record_id, assessment_record_version_id,
          assessment_input_snapshot_id, assessment_input_snapshot_version_id,
          preparation_snapshot_id, preparation_snapshot_version_id,
          risk_input_kind, risk_input_entity_id, risk_input_version_id,
          spatial_scope_entity_id, spatial_scope_version_id,
          trigger_type, risk_level_id,
          warning_aggregation_policy_entity_id, warning_aggregation_policy_version_id,
          notification_policy_entity_id, notification_policy_version_id,
          content_digest, warning_payload, command_id, idempotency_key,
          actor_ref, authorization_context_ref, audit_entry_id, occurred_at, recorded_at)
       SELECT project_id, $4::text, $5::text, schema_version,
              $6::text, $7::text,
              assessment_input_snapshot_id, assessment_input_snapshot_version_id,
              preparation_snapshot_id, preparation_snapshot_version_id,
              risk_input_kind, risk_input_entity_id, risk_input_version_id,
              COALESCE($8::text, spatial_scope_entity_id),
              COALESCE($9::text, spatial_scope_version_id),
              trigger_type, risk_level_id,
              warning_aggregation_policy_entity_id, warning_aggregation_policy_version_id,
              notification_policy_entity_id, notification_policy_version_id,
              content_digest,
              jsonb_set(jsonb_set(warning_payload, '{warningRecordId}', to_jsonb($4::text)),
                        '{assessmentRecordId}', to_jsonb($6::text)),
              command_id, idempotency_key,
              actor_ref, authorization_context_ref, audit_entry_id,
              occurred_at, COALESCE($10::timestamptz, recorded_at)
         FROM business.warning_records
        WHERE project_id = $1 AND warning_record_id = $2 AND version_id = $3`,
      [
        state.projectId,
        input.sourceWarningId,
        input.sourceVersionId,
        input.warningRecordId,
        input.versionId,
        input.assessmentRecordRef.reference.entityId,
        input.assessmentRecordRef.reference.versionId,
        input.spatialScope?.entityId ?? null,
        input.spatialScope?.versionId ?? null,
        input.recordedAt ?? null,
      ],
    );
  };

  const sumLevelCounts = (counts: readonly { readonly count: number }[]): number =>
    counts.reduce((total, entry) => total + entry.count, 0);

  const compareTimelineEvents = (
    left: RiskDashboardTimelineEventV1,
    right: RiskDashboardTimelineEventV1,
  ): number => {
    if (left.recordedAt !== right.recordedAt) return left.recordedAt < right.recordedAt ? 1 : -1;
    const leftId = left.subjectRef.reference.entityId;
    const rightId = right.subjectRef.reference.entityId;
    if (leftId !== rightId) return leftId < rightId ? -1 : 1;
    const leftVersion = left.subjectRef.reference.versionId;
    const rightVersion = right.subjectRef.reference.versionId;
    return leftVersion === rightVersion ? 0 : leftVersion < rightVersion ? -1 : 1;
  };

  describe.sequential("CH-3 仪表盘预警来源", () => {
    it("开放任务、任务预警与全量/未确认等级分布各自取数且互不混用", async () => {
      const state = fixture!;
      const assessment = await state.assess({ suffix: "dashboard-facts" });
      const opened = await state.adapter.open(
        await state.openCommand({
          commandId: "c26-dashboard-facts-open",
          assessmentRecordRef: assessment.assessmentRecordRef,
        }),
      );
      expect(opened.kind).toBe("succeeded");
      if (opened.kind !== "succeeded") return;
      expect(opened.result.warningRecordRefs.length).toBeGreaterThan(1);
      const acknowledged = opened.result.warningRecordRefs[0]!;
      const acknowledgedResult = await state.adapter.acknowledge(
        await state.acknowledgeCommand({
          commandId: "c26-dashboard-facts-ack",
          warningRecordRef: acknowledged,
          warningResponseTaskRef: opened.result.warningResponseTaskRefs[0]!,
        }),
      );
      expect(acknowledgedResult.kind).toBe("succeeded");

      const facts = await readDashboardFacts(state, dashboardScope(state));
      const result = await state.adapter.readDashboard(
        await dashboardRequest(state, { queryId: "c26-dashboard-facts" }),
      );
      expect(RiskDashboardWarningsSourceResultV1Schema.parse(result)).toEqual(result);
      expect(result.kind).toBe("ready");
      if (result.kind !== "ready") return;

      expect(result.asOf).toBe(C26_FIXTURE_TIME);
      expect(result.data).toEqual({
        openTaskCount: facts.openTaskCount,
        openTaskWarningCount: facts.openTaskWarningCount,
        warningLevelCounts: facts.warningLevelCounts,
        unacknowledgedWarningCount: facts.unacknowledgedWarningCount,
        unacknowledgedLevelCounts: facts.unacknowledgedLevelCounts,
      });
      // 同一开放任务关联多条预警：任务数与去重预警数本来就不同。
      expect(facts.openTaskCount).toBeGreaterThan(0);
      expect(facts.openTaskWarningCount).toBeGreaterThan(facts.openTaskCount);
      // 全部预警等级分布与未确认等级分布是两种分母，不能互相冒充。
      expect(result.data.warningLevelCounts).not.toEqual(result.data.unacknowledgedLevelCounts);
      expect(sumLevelCounts(result.data.warningLevelCounts)).toBe(facts.warningRows.length);
      expect(sumLevelCounts(result.data.unacknowledgedLevelCounts)).toBe(
        result.data.unacknowledgedWarningCount,
      );
      // 已确认预警不再进入未确认口径；它与开放任务预警数不是同一个集合。
      expect(
        facts.warningRows.some(
          (row) => row.warningRecordId === acknowledged.reference.entityId && row.acknowledged,
        ),
      ).toBe(true);
      expect(facts.unacknowledgedWarningCount).toBe(
        facts.warningRows.filter((row) => !row.acknowledged).length,
      );
      expect(result.data.unacknowledgedWarningCount).not.toBe(result.data.openTaskWarningCount);
    }, 240_000);

    it("确认只按预警标识与精确版本生效，另一版本仍计入未确认", async () => {
      const state = fixture!;
      const assessment = await state.assess({ suffix: "dashboard-version" });
      const opened = await state.adapter.open(
        await state.openCommand({
          commandId: "c26-dashboard-version-open",
          assessmentRecordRef: assessment.assessmentRecordRef,
        }),
      );
      expect(opened.kind).toBe("succeeded");
      if (opened.kind !== "succeeded") return;
      const warningRef = opened.result.warningRecordRefs[0]!;
      const acknowledgeResult = await state.adapter.acknowledge(
        await state.acknowledgeCommand({
          commandId: "c26-dashboard-version-ack",
          warningRecordRef: warningRef,
          warningResponseTaskRef: opened.result.warningResponseTaskRefs[0]!,
        }),
      );
      expect(acknowledgeResult.kind).toBe("succeeded");

      const scope = dashboardScope(state);
      const before = await readDashboardFacts(state, scope);
      expect(
        before.warningRows.some(
          (row) =>
            row.warningRecordId === warningRef.reference.entityId &&
            row.versionId === warningRef.reference.versionId &&
            row.acknowledged,
        ),
      ).toBe(true);

      // 同一 warning_record_id 的第二版本挂在未登记过预警的评估头上，避开触发类型唯一约束。
      const spare = await state.assess({ suffix: "dashboard-version-spare" });
      await cloneWarningRow(state, {
        sourceWarningId: warningRef.reference.entityId,
        sourceVersionId: warningRef.reference.versionId,
        warningRecordId: warningRef.reference.entityId,
        versionId: "2",
        assessmentRecordRef: spare.assessmentRecordRef,
      });

      const after = await readDashboardFacts(state, scope);
      expect(after.warningRows).toHaveLength(before.warningRows.length + 1);
      expect(after.unacknowledgedWarningCount).toBe(before.unacknowledgedWarningCount + 1);
      const versions = after.warningRows
        .filter((row) => row.warningRecordId === warningRef.reference.entityId)
        .map((row) => ({ versionId: row.versionId, acknowledged: row.acknowledged }))
        .sort((left, right) => (left.versionId < right.versionId ? -1 : 1));
      expect(versions).toEqual([
        { versionId: "1", acknowledged: true },
        { versionId: "2", acknowledged: false },
      ]);

      const result = await state.adapter.readDashboard(
        await dashboardRequest(state, { queryId: "c26-dashboard-version" }),
      );
      expect(result.kind).toBe("ready");
      if (result.kind !== "ready") return;
      expect(result.data.warningLevelCounts).toEqual(after.warningLevelCounts);
      expect(result.data.unacknowledgedWarningCount).toBe(after.unacknowledgedWarningCount);
      expect(result.data.unacknowledgedLevelCounts).toEqual(after.unacknowledgedLevelCounts);
    }, 240_000);

    it("变化页有界、微秒 UTC 时间且按登记时刻与精确版本全序", async () => {
      const state = fixture!;
      for (const suffix of [
        "dashboard-timeline-a",
        "dashboard-timeline-b",
        "dashboard-timeline-c",
      ]) {
        const assessment = await state.assess({ suffix });
        const opened = await state.adapter.open(
          await state.openCommand({
            commandId: `c26-dashboard-timeline-open-${suffix}`,
            assessmentRecordRef: assessment.assessmentRecordRef,
          }),
        );
        expect(opened.kind).toBe("succeeded");
      }

      const scope = dashboardScope(state);
      const pageSize = 5;
      const asOf = "2034-12-31T00:00:00.000000Z";
      const result = await state.adapter.readDashboard(
        await dashboardRequest(state, {
          queryId: "c26-dashboard-timeline",
          pageSize,
          asOf,
        }),
      );
      expect(result.kind).toBe("ready");
      if (result.kind !== "ready") return;

      const total = await state.c25.postgres.postgres.adminPool.query<{ count: string }>(
        `SELECT count(*)::text AS count
           FROM business.warning_records
          WHERE project_id = $1 AND spatial_scope_entity_id = ANY($2::text[])
            AND recorded_at <= $3::timestamptz`,
        [state.projectId, scope, asOf],
      );
      expect(result.events.length).toBeLessThanOrEqual(pageSize + 1);
      expect(result.events).toHaveLength(Math.min(Number(total.rows[0]!.count), pageSize + 1));
      for (const event of result.events) {
        expect(event.recordedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/);
        expect(event.source).toBe("warnings");
        expect(event.changeType).toBe("warning-recorded");
        expect(event.subjectRef.kind).toBe("warning-record");
      }
      // 全序：登记时刻降序，同刻按主体标识与版本升序。
      expect(result.events).toEqual([...result.events].sort(compareTimelineEvents));
      const stored = await state.c25.postgres.postgres.adminPool.query<{
        entity_id: string;
        version_id: string;
        recorded_at: string;
      }>(
        `SELECT warning_record_id AS entity_id,
                version_id,
                to_char(recorded_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS recorded_at
           FROM business.warning_records
          WHERE project_id = $1 AND spatial_scope_entity_id = ANY($2::text[])
            AND recorded_at <= $3::timestamptz
          ORDER BY recorded_at DESC, warning_record_id ASC, version_id ASC
          LIMIT $4`,
        [state.projectId, scope, asOf, pageSize + 1],
      );
      expect(
        result.events.map((event) => ({
          entityId: event.subjectRef.reference.entityId,
          versionId: event.subjectRef.reference.versionId,
          recordedAt: event.recordedAt,
        })),
      ).toEqual(
        stored.rows.map((row) => ({
          entityId: row.entity_id,
          versionId: row.version_id,
          recordedAt: row.recorded_at,
        })),
      );
    }, 240_000);

    it("能力缺失、越界空间与跨工程授权同形拒权且不返回统计或事件", async () => {
      const state = fixture!;
      const noCapability = (
        await state.openCommand({
          commandId: "c26-dashboard-no-capability",
          assessmentRecordRef: await state.assessWithMissingAssessment(),
        })
      ).authorization;
      expect(noCapability.grantedCapabilities).not.toContain("warning-response.read");

      const foreignProject = "project-c26-warning-foreign";
      const foreignAuthorization = {
        ...(await state.readAuthorization("c26-dashboard-foreign-project")),
        projectId: foreignProject,
      };
      const results = [
        await state.adapter.readDashboard(
          await dashboardRequest(state, {
            queryId: "c26-dashboard-no-capability",
            authorization: noCapability,
          }),
        ),
        await state.adapter.readDashboard(
          await dashboardRequest(state, {
            queryId: "c26-dashboard-out-of-scope",
            spatialScopeRef: state.restrictedScopeRef,
          }),
        ),
        await state.adapter.readDashboard(
          await dashboardRequest(state, {
            queryId: "c26-dashboard-foreign-project",
            projectId: foreignProject,
            authorization: foreignAuthorization,
          }),
        ),
      ];
      for (const result of results) {
        expect(result).toMatchObject({
          kind: "failed",
          error: { code: "AUTHORIZATION_DENIED", retryable: false },
        });
        expect(result).not.toHaveProperty("data");
        expect(result).not.toHaveProperty("events");
        expect(JSON.stringify(result)).not.toContain("warningLevelCounts");
      }
    }, 120_000);

    it("只授权 A 空间时统计只含 A 空间，请求 B 空间按拒权收口", async () => {
      const state = fixture!;
      const assessment = await state.assess({ suffix: "dashboard-scope" });
      const opened = await state.adapter.open(
        await state.openCommand({
          commandId: "c26-dashboard-scope-open",
          assessmentRecordRef: assessment.assessmentRecordRef,
        }),
      );
      expect(opened.kind).toBe("succeeded");
      if (opened.kind !== "succeeded") return;
      const donor = opened.result.warningRecordRefs[0]!;
      const spare = await state.assess({ suffix: "dashboard-scope-b" });
      const bWarningId = "warning-record-dashboard-scope-b";
      await cloneWarningRow(state, {
        sourceWarningId: donor.reference.entityId,
        sourceVersionId: donor.reference.versionId,
        warningRecordId: bWarningId,
        versionId: "1",
        assessmentRecordRef: spare.assessmentRecordRef,
        spatialScope: state.restrictedScopeRef.reference,
      });

      const factsA = await readDashboardFacts(state, dashboardScope(state));
      const factsB = await readDashboardFacts(state, [state.restrictedScopeRef.reference.entityId]);
      expect(factsB.warningRows).toHaveLength(1);
      expect(factsB.warningRows[0]!.warningRecordId).toBe(bWarningId);
      expect(factsA.warningRows.some((row) => row.warningRecordId === bWarningId)).toBe(false);

      const result = await state.adapter.readDashboard(
        await dashboardRequest(state, {
          queryId: "c26-dashboard-scope-a",
          spatialScopeRef: state.c25.accessRootScopeRef,
        }),
      );
      expect(result.kind).toBe("ready");
      if (result.kind !== "ready") return;
      expect(result.data).toEqual({
        openTaskCount: factsA.openTaskCount,
        openTaskWarningCount: factsA.openTaskWarningCount,
        warningLevelCounts: factsA.warningLevelCounts,
        unacknowledgedWarningCount: factsA.unacknowledgedWarningCount,
        unacknowledgedLevelCounts: factsA.unacknowledgedLevelCounts,
      });

      const denied = await state.adapter.readDashboard(
        await dashboardRequest(state, {
          queryId: "c26-dashboard-scope-b",
          spatialScopeRef: state.restrictedScopeRef,
        }),
      );
      expect(denied).toMatchObject({
        kind: "failed",
        error: { code: "AUTHORIZATION_DENIED" },
      });
      expect(denied).not.toHaveProperty("data");
      expect(denied).not.toHaveProperty("events");
    }, 240_000);
  });
});
