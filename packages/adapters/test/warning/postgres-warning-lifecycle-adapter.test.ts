import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  OpenWarningCommandV1Schema,
  RiskDashboardWarningsSourceResultV1Schema,
  type AuthorizationContextV2,
  type ExecutionRecordRefV1,
  type FeedbackRefV1,
  type ResponseRecommendationRefV1,
  type RiskAssessmentRecordRefV1,
  type RiskDashboardTimelineEventV1,
  type RiskDashboardWarningsSourceRequestV1,
  type ReviewTodoAfterV1,
  type ReviewTodoItemV1,
  type ReviewTodoSourceRequestV1,
  type SearchAfterV1,
  type SearchSourceRequestV1,
  type WarningRecordRefV1,
  type WarningResponseTaskRefV1,
} from "@riskflow/contracts/ports";
import { WarningRecordSchema } from "@riskflow/contracts/records";
import { WARNING_TRIGGER_TYPE_VALUES } from "@riskflow/contracts/vocabulary";

import type {
  C28ExecutionViewV1,
  C28FeedbackViewV1,
  WarningResponseCalibrationReaderV1,
  WarningResponseLifecycleReaderV1,
  WarningResponseRecommendationReaderV1,
  WarningResponseRouteDecisionReaderV1,
} from "../../src/warning/index.js";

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

  it("目标空间未获准时关闭失败闭合，且不改变任务状态", async () => {
    const state = fixture!;
    const assessment = await state.assess({ suffix: "close-scope" });
    const opened = await state.adapter.open(
      await state.openCommand({
        commandId: "c26-open-close-scope",
        assessmentRecordRef: assessment.assessmentRecordRef,
      }),
    );
    expect(opened.kind).toBe("succeeded");
    if (opened.kind !== "succeeded") return;
    const taskRef = opened.result.warningResponseTaskRefs[0]!;
    const before = (await state.taskVersionRows(taskRef.reference.entityId)).length;

    // 关闭命令只获准另一空间：目标空间未获准时按同形拒权收口。
    const denied = await state.adapter.closeTask(
      await state.spatiallyRestrictedCloseCommand({
        commandId: "c26-close-scope",
        warningResponseTaskRef: taskRef,
      }),
    );
    expect(denied.kind).toBe("failed");
    if (denied.kind === "failed") expect(denied.error.code).toBe("AUTHORIZATION_DENIED");
    expect((await state.taskVersionRows(taskRef.reference.entityId)).length).toBe(before);
    expect(
      (await state.taskRows()).find((row) => row.taskId === taskRef.reference.entityId)?.status,
    ).toBe("open");
    expect(await state.countEvents("warning.task-closed.v1", "c26-close-scope")).toBe(0);
  }, 240_000);

  it("关闭事务内审计写入失败时整体回滚，不留下 closed 指针、孤立版本或事件", async () => {
    const state = fixture!;
    const assessment = await state.assess({ suffix: "close-rollback" });
    const opened = await state.adapter.open(
      await state.openCommand({
        commandId: "c26-open-close-rollback",
        assessmentRecordRef: assessment.assessmentRecordRef,
      }),
    );
    expect(opened.kind).toBe("succeeded");
    if (opened.kind !== "succeeded") return;
    const taskRef = opened.result.warningResponseTaskRefs[0]!;
    const before = {
      versions: (await state.taskVersionRows(taskRef.reference.entityId)).length,
      events: await state.countEvents("warning.task-closed.v1"),
      receipts: await state.countReceipts("warning-response.close-task"),
      audits: await state.countAuditEntries("warning-response.close-task"),
    };
    const taskBefore = (await state.taskRows()).find(
      (row) => row.taskId === taskRef.reference.entityId,
    );

    // 审计主键冲突：关闭事务内的审计写入真实失败。
    await state.preinsertAuditConflict(
      "c26-close-rollback",
      "audit-c26-close-rollback:warning-task-close",
    );
    const failed = await state.adapter.closeTask(
      await state.closeTaskCommand({
        commandId: "c26-close-rollback",
        warningResponseTaskRef: taskRef,
      }),
    );
    expect(failed.kind).toBe("failed");

    // 整体回滚：版本、指针、状态、事件、回执与审计都不留下部分成功。
    const versionsAfter = await state.taskVersionRows(taskRef.reference.entityId);
    expect(versionsAfter).toHaveLength(before.versions);
    expect(versionsAfter.some((row) => row.status === "closed")).toBe(false);
    const taskAfter = (await state.taskRows()).find(
      (row) => row.taskId === taskRef.reference.entityId,
    );
    expect(taskAfter?.status).toBe("open");
    expect(taskAfter?.currentVersionId).toBe(taskBefore?.currentVersionId);
    expect(await state.countEvents("warning.task-closed.v1")).toBe(before.events);
    expect(await state.countReceipts("warning-response.close-task")).toBe(before.receipts);
    expect(await state.countAuditEntries("warning-response.close-task")).toBe(before.audits);

    // 解除冲突后按原身份重试：关闭成立，且不产生第二份事实。
    await state.clearAuditConflict(
      "c26-close-rollback",
      "audit-c26-close-rollback:warning-task-close",
    );
    const retried = await state.adapter.closeTask(
      await state.closeTaskCommand({
        commandId: "c26-close-rollback",
        warningResponseTaskRef: taskRef,
      }),
    );
    expect(retried.kind).toBe("succeeded");
    const versionsRetried = await state.taskVersionRows(taskRef.reference.entityId);
    expect(versionsRetried).toHaveLength(before.versions + 1);
    expect(versionsRetried.at(-1)?.status).toBe("closed");
    expect(await state.countEvents("warning.task-closed.v1")).toBe(before.events + 1);
  }, 240_000);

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
      left.kind === "succeeded" ? "c26-ack-concurrent-a" : "c26-ack-concurrent-b",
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
    const row = (
      await sql<{
        risk_input_kind: "standardized-risk-record";
        risk_input_entity_id: string;
        risk_input_version_id: string;
      }>`
      SELECT risk_input_kind, risk_input_entity_id, risk_input_version_id FROM business.warning_records
      WHERE project_id = ${state.c25.projectId} AND warning_record_id = ${allRefs[0]!.reference.entityId}
    `.execute(state.db)
    ).rows[0]!;
    const riskInput = {
      kind: row.risk_input_kind,
      reference: { entityId: row.risk_input_entity_id, versionId: row.risk_input_version_id },
    };
    for (const operation of ["warning-catalog", "task-catalog"] as const) {
      const matched = await state.adapter.read(
        await readQuery(state, {
          queryId: `c26-read-risk-${operation}`,
          payload: { operation, riskInput, pageSize: 1 },
        }),
      );
      expect(matched.kind).toBe("succeeded");
      if (matched.kind !== "succeeded" || !("items" in matched.result))
        throw new Error("expected catalog");
      expect(matched.result.items.length).toBe(1);
      const wrongVersion = await state.adapter.read(
        await readQuery(state, {
          queryId: `c26-read-risk-version-${operation}`,
          payload: {
            operation,
            riskInput: {
              ...riskInput,
              reference: { ...riskInput.reference, versionId: "absent-version" },
            },
          },
        }),
      );
      expect(wrongVersion).toMatchObject({ kind: "succeeded", result: { items: [] } });
      if (matched.result.nextCursor !== undefined) {
        const changed = await state.adapter.read(
          await readQuery(state, {
            queryId: `c26-read-risk-cursor-${operation}`,
            payload: {
              operation,
              pageSize: 1,
              cursor: matched.result.nextCursor,
              riskInput: {
                ...riskInput,
                reference: { ...riskInput.reference, versionId: "absent-version" },
              },
            },
          }),
        );
        expect(changed).toMatchObject({ kind: "failed", error: { code: "AUTHORIZATION_DENIED" } });
      }
    }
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

  it("上级区段权限覆盖子区段任务的目录、定位、详情、预警确认与关闭", async () => {
    const state = fixture!;
    const assessment = await state.assess({ suffix: "task-child-scope" });
    const opened = await state.adapter.open(
      await state.openCommand({
        commandId: "c26-task-child-scope-open",
        assessmentRecordRef: assessment.assessmentRecordRef,
      }),
    );
    if (opened.kind !== "succeeded") throw new Error(JSON.stringify(opened));
    const taskRef = opened.result.warningResponseTaskRefs[0]!;
    const warningRef = opened.result.warningRecordRefs[0]!;
    const taskId = taskRef.reference.entityId;
    const childScope = {
      ...state.restrictedScopeRef,
      reference: { ...state.restrictedScopeRef.reference, versionId: "1" },
    };
    const adminPool = state.c25.postgres.postgres.adminPool;
    const setTaskScope = async (scope: typeof childScope) => {
      await adminPool.query(
        `WITH task AS (
           UPDATE business.warning_response_tasks SET spatial_scope_entity_id = $1
           WHERE project_id = $2 AND task_id = $3 RETURNING task_id
         ), task_versions AS (
           UPDATE business.warning_response_task_versions SET spatial_scope_ref = $4::jsonb
           WHERE project_id = $2 AND task_id IN (SELECT task_id FROM task)
         )
         UPDATE business.warning_records SET spatial_scope_entity_id = $1, spatial_scope_version_id = $5
         WHERE project_id = $2 AND warning_record_id = $6 AND version_id = $7`,
        [
          scope.reference.entityId,
          state.projectId,
          taskId,
          JSON.stringify(scope),
          scope.reference.versionId,
          warningRef.reference.entityId,
          warningRef.reference.versionId,
        ],
      );
    };
    // 构造子区段里的已有任务版本，保留其业务版本与当前 C06 修订的区别。
    await setTaskScope(childScope);
    try {
      const read = async (payload: Record<string, unknown>) =>
        state.adapter.read(
          await readQuery(state, {
            queryId: `c26-task-child-scope-${payload.operation}`,
            payload,
          }),
        );
      expect(await read({ operation: "task-catalog" })).toMatchObject({
        kind: "succeeded",
        result: { items: expect.arrayContaining([expect.objectContaining({ taskRef })]) },
      });
      expect(
        await read({ operation: "resolve", targetKind: "task", entityId: taskId }),
      ).toMatchObject({ kind: "succeeded", result: { refs: [taskRef] } });
      expect(await read({ operation: "task-read", warningResponseTaskRef: taskRef })).toMatchObject(
        {
          kind: "succeeded",
          result: { taskRef, spatialScopeRef: childScope },
        },
      );
      expect(
        await read({
          operation: "task-relations",
          warningResponseTaskRef: taskRef,
          relationKind: "warning",
        }),
      ).toMatchObject({
        kind: "succeeded",
        result: { relations: { refs: expect.arrayContaining(opened.result.warningRecordRefs) } },
      });
      expect(
        await read({
          operation: "locate-record",
          recordRef: warningRef,
          warningResponseTaskRef: taskRef,
        }),
      ).toMatchObject({ kind: "succeeded", result: { location: { taskRef } } });
      expect(await read({ operation: "warning-read", warningRecordRef: warningRef })).toMatchObject(
        { kind: "succeeded", result: { warningRecordRef: warningRef, taskRef } },
      );
      const pending = await readAllTodoWarnings(state, "c26-child-todo", 50);
      expect(pending.items.map((item) => item.subjectRef)).toContainEqual(warningRef);
      const command = await state.acknowledgeCommand({
        commandId: "c26-task-child-scope-ack",
        warningRecordRef: warningRef,
        warningResponseTaskRef: taskRef,
      });
      if (command.kind !== "acknowledge") throw new Error("expected acknowledgement");
      const confirmed = await state.adapter.acknowledge(command);
      expect(confirmed).toMatchObject({ kind: "succeeded" });
      expect(await state.adapter.acknowledge(command)).toEqual(confirmed);
      expect(await state.acknowledgementRows({ warningRecordRef: warningRef })).toHaveLength(1);
      expect(
        await state.adapter.closeTask(
          await state.closeTaskCommand({
            commandId: "c26-task-child-scope-close",
            warningResponseTaskRef: taskRef,
          }),
        ),
      ).toMatchObject({ kind: "succeeded" });
    } finally {
      await setTaskScope(state.c25.businessSpatialScopeRef);
    }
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
    expect(pending.result.actions).toContainEqual({
      branch: "warning-response.acknowledge",
      availability: "allowed",
    });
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
    expect(acknowledged.result.actions).toContainEqual({
      branch: "warning-response.acknowledge",
      availability: "business-unavailable",
      reasonCode: "already-acknowledged",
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
      readonly authorization?: AuthorizationContextV2;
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
      expect(noCapability.grantedActions).not.toContain("read-project-business-facts");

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

  // ===================================================== 审计回归：授权、定位与续页边界

  /** 独立开一条本夹具的真实任务：定位与关系读都要求任务精确版本存在。 */
  const openTask = async (
    state: WarningLifecyclePostgresFixtureV1,
    suffix: string,
  ): Promise<{
    readonly taskRef: WarningResponseTaskRefV1;
    readonly warningRefs: readonly WarningRecordRefV1[];
  }> => {
    const assessment = await state.assess({ suffix });
    const opened = await state.adapter.open(
      await state.openCommand({
        commandId: `c26-${suffix}-open`,
        assessmentRecordRef: assessment.assessmentRecordRef,
      }),
    );
    expect(opened.kind).toBe("succeeded");
    if (opened.kind !== "succeeded") throw new Error(`open failed: ${suffix}`);
    return {
      taskRef: opened.result.warningResponseTaskRefs[0]!,
      warningRefs: opened.result.warningRecordRefs,
    };
  };

  interface RelationRowV1 {
    readonly kind: string;
    readonly entityId: string;
    readonly versionId: string;
    readonly recordedAt: string;
  }

  /** 真实 keyset 语义的关系页：登记时点倒序、标识升序，按 `after` 续页。 */
  const relationPage = (
    input: {
      readonly after?: {
        readonly recordedAt: string;
        readonly entityId: string;
        readonly versionId: string;
      };
      readonly pageSize: number;
    },
    rows: readonly RelationRowV1[],
  ) => {
    const ordered = [...rows].sort((left, right) =>
      left.recordedAt === right.recordedAt
        ? left.entityId === right.entityId
          ? left.versionId.localeCompare(right.versionId)
          : left.entityId.localeCompare(right.entityId)
        : right.recordedAt.localeCompare(left.recordedAt),
    );
    const after = input.after;
    const remaining =
      after === undefined
        ? ordered
        : ordered.filter(
            (row) =>
              row.recordedAt < after.recordedAt ||
              (row.recordedAt === after.recordedAt &&
                (row.entityId > after.entityId ||
                  (row.entityId === after.entityId && row.versionId > after.versionId))),
          );
    const page = remaining.slice(0, input.pageSize);
    const last = page.at(-1);
    return {
      kind: "succeeded" as const,
      refs: page.map((row) => ({
        kind: row.kind,
        reference: { entityId: row.entityId, versionId: row.versionId },
      })),
      hasMore: remaining.length > input.pageSize,
      lastRef:
        last === undefined
          ? undefined
          : {
              kind: last.kind,
              reference: { entityId: last.entityId, versionId: last.versionId },
            },
      lastRecordedAt: last?.recordedAt,
    };
  };

  const unwiredOwning = (): never => {
    throw new Error("C26 回归用例误用了未接线的所属读");
  };
  const unwiredPage = async () => ({
    kind: "failed" as const,
    error: { code: "OWNING_READ_SEAM_NOT_INJECTED" },
  });

  const recommendationReader = (
    overrides: Partial<WarningResponseRecommendationReaderV1> = {},
  ): WarningResponseRecommendationReaderV1 => ({
    readRecommendationView: unwiredOwning,
    readRecommendationRefsForTask: unwiredPage,
    resolveRecommendationRefs: async () => ({ kind: "succeeded", refs: [] }),
    readTodoCandidates: unwiredPage,
    ...overrides,
  });
  const routeDecisionReader = (
    overrides: Partial<WarningResponseRouteDecisionReaderV1> = {},
  ): WarningResponseRouteDecisionReaderV1 => ({
    readRouteDecision: unwiredOwning,
    readRouteDecisionByRef: unwiredOwning,
    readRouteDecisionRefsForRecommendations: unwiredPage,
    ...overrides,
  });
  const lifecycleReader = (
    overrides: Partial<WarningResponseLifecycleReaderV1> = {},
  ): WarningResponseLifecycleReaderV1 => ({
    readForecastView: unwiredOwning,
    readExecutionView: unwiredOwning,
    readFeedbackView: unwiredOwning,
    readForecastRefsForRecommendations: unwiredPage,
    readExecutionRefsForRecommendations: unwiredPage,
    readFeedbackRefsForRecommendations: unwiredPage,
    readDeviationFactRefsForRecommendations: unwiredPage,
    readDeviationFactSource: unwiredOwning,
    resolveLifecycleRefs: async () => ({ kind: "succeeded", refs: [] }),
    ...overrides,
  });
  const calibrationReader = (
    overrides: Partial<WarningResponseCalibrationReaderV1> = {},
  ): WarningResponseCalibrationReaderV1 => ({
    readCalibrationView: unwiredOwning,
    readCalibrationRefsForDeviationFacts: unwiredPage,
    readDeviationRecordForDeviationFact: unwiredPage,
    resolveCalibrationRefs: async () => ({ kind: "succeeded", refs: [] }),
    ...overrides,
  });

  const rootScopeEntityId = (state: WarningLifecyclePostgresFixtureV1): string =>
    state.c25.accessRootScopeRef.reference.entityId;

  it("关闭回执重放前复验目标空间：撤权后同载荷重放被拒，首次关闭事实不变", async () => {
    const state = fixture!;
    const opened = await openTask(state, "close-replay-scope");
    const taskRef = opened.taskRef;
    const first = await state.adapter.closeTask(
      await state.closeTaskCommand({
        commandId: "c26-close-replay-scope",
        warningResponseTaskRef: taskRef,
      }),
    );
    expect(first.kind).toBe("succeeded");
    if (first.kind !== "succeeded" || first.result.kind !== "task-closure") return;
    const versionsBefore = await state.taskVersionRows(taskRef.reference.entityId);
    const closedVersion = first.result.warningResponseTaskRef.reference.versionId;
    expect(closedVersion).not.toBe(taskRef.reference.versionId);

    // 同一 commandId／幂等键／payload，仅把新签发上下文收窄到另一空间。
    // 新签发的范围必须用新的调用身份，C05 才不会把不同范围当成同一次授权重放。
    const replayed = await state.adapter.closeTask(
      await state.closeTaskCommand({
        commandId: "c26-close-replay-scope",
        invocationId: "c26-close-replay-scope-restricted",
        warningResponseTaskRef: taskRef,
        restricted: true,
      }),
    );
    expect(replayed).toMatchObject({ kind: "failed", error: { code: "AUTHORIZATION_DENIED" } });
    expect(await state.taskVersionRows(taskRef.reference.entityId)).toEqual(versionsBefore);
    expect(
      (await state.taskRows()).find((row) => row.taskId === taskRef.reference.entityId)
        ?.currentVersionId,
    ).toBe(closedVersion);
  }, 240_000);

  it("locate-record 精确加载显式目标版本：不存在与越权同形，合法后版返回目标而非冻结旧版", async () => {
    const state = fixture!;
    const opened = await openTask(state, "locate-exact");
    const taskRef = opened.taskRef;
    const warningRef = opened.warningRefs[0]!;
    const locate = async (queryId: string, target?: WarningResponseTaskRefV1, restricted = false) =>
      state.adapter.read(
        await readQuery(state, {
          queryId,
          restricted,
          payload: {
            operation: "locate-record",
            recordRef: warningRef,
            ...(target === undefined ? {} : { warningResponseTaskRef: target }),
          },
        }),
      );

    expect(await locate("c26-locate-implicit")).toMatchObject({
      kind: "succeeded",
      result: { kind: "locate-record", location: { kind: "task", taskRef } },
    });
    expect(await locate("c26-locate-explicit", taskRef)).toMatchObject({
      kind: "succeeded",
      result: { kind: "locate-record", location: { kind: "task", taskRef } },
    });
    expectClosed(
      await locate("c26-locate-absent-version", {
        kind: "warning-response-task",
        reference: { entityId: taskRef.reference.entityId, versionId: "9999" },
      }),
      "warning-response-record-not-found",
    );
    expectClosed(
      await locate("c26-locate-other-task", {
        kind: "warning-response-task",
        reference: { entityId: "c26-task-other", versionId: "1" },
      }),
      "warning-response-record-not-found",
    );
    // 越权空间与不存在同一收口，不泄露任务归属。
    expectClosed(
      await locate("c26-locate-out-of-scope", taskRef, true),
      "warning-response-record-not-found",
    );

    await state.closeTask(taskRef.reference.entityId, { commandId: "c26-locate-exact-close" });
    const closedVersionId = (await state.taskRows()).find(
      (row) => row.taskId === taskRef.reference.entityId,
    )!.currentVersionId;
    const closedTarget = {
      kind: "warning-response-task" as const,
      reference: { entityId: taskRef.reference.entityId, versionId: closedVersionId },
    };
    expect(await locate("c26-locate-after-close", closedTarget)).toMatchObject({
      kind: "succeeded",
      result: { kind: "locate-record", location: { kind: "task", taskRef: closedTarget } },
    });
    // 冻结旧版仍可精确定位，但返回的是请求的显式版本。
    expect(await locate("c26-locate-old-version", taskRef)).toMatchObject({
      kind: "succeeded",
      result: { kind: "locate-record", location: { kind: "task", taskRef } },
    });
  }, 240_000);

  it("独立反馈的 locate 信任已证明的执行来源，不要求跨种类实体 ID 相等", async () => {
    const state = fixture!;
    const feedbackRef: FeedbackRefV1 = {
      kind: "feedback",
      reference: { entityId: "c26-feedback-independent", versionId: "1" },
    };
    const executionRef: ExecutionRecordRefV1 = {
      kind: "execution-record",
      reference: { entityId: "c26-execution-independent", versionId: "1" },
    };
    const feedbackView: C28FeedbackViewV1 = {
      feedbackRef,
      executionRef,
      postActionMonitoringSnapshotRef: {
        kind: "monitoring-snapshot",
        reference: { entityId: "c26-monitoring-independent", versionId: "1" },
      },
      feedbackArtifactRef: {
        kind: "content-artifact",
        reference: { entityId: "c26-feedback-artifact", versionId: "1" },
      },
      actualAssessmentRecordRef: {
        kind: "risk-assessment-record",
        reference: { entityId: "c26-actual-assessment", versionId: "1" },
      },
      occurredAt: C26_FIXTURE_TIME,
      forecastAvailability: { kind: "unavailable", reasonCode: "no-effect-forecast" },
      deviation: undefined,
      spatialScopeEntityId: rootScopeEntityId(state),
    };
    const executionView: C28ExecutionViewV1 = {
      executionRecordRef: executionRef,
      source: { sourceKind: "independent-action" },
      executedByActorId: state.managerId,
      recordedByActorId: state.managerId,
      occurredAt: C26_FIXTURE_TIME,
      spatialScopeRef: state.c25.accessRootScopeRef,
      evidenceReferences: [],
      feedbackRefs: [],
      spatialScopeEntityId: rootScopeEntityId(state),
    };
    const adapter = state.withOwningReaders({
      lifecycle: lifecycleReader({
        readFeedbackView: async () => ({ kind: "succeeded", view: feedbackView }),
        readExecutionView: async () => ({ kind: "succeeded", view: executionView }),
      }),
    });
    expect(
      await adapter.read(
        await readQuery(state, {
          queryId: "c26-locate-independent-feedback",
          payload: { operation: "locate-record", recordRef: feedbackRef },
        }),
      ),
    ).toMatchObject({
      kind: "succeeded",
      result: {
        kind: "locate-record",
        recordRef: feedbackRef,
        location: { kind: "independent", executionRecordRef: executionRef },
      },
    });
    // 独立形态不附带显式任务目标。
    expectClosed(
      await adapter.read(
        await readQuery(state, {
          queryId: "c26-locate-independent-with-task",
          payload: {
            operation: "locate-record",
            recordRef: feedbackRef,
            warningResponseTaskRef: {
              kind: "warning-response-task",
              reference: { entityId: "c26-task-any", versionId: "1" },
            },
          },
        }),
      ),
      "warning-response-record-not-found",
    );
  }, 240_000);

  it("同一锚点下 51 条子关系经游标完整续读，不遗漏第 51 条", async () => {
    const state = fixture!;
    const opened = await openTask(state, "relations-same-anchor");
    const taskRef = opened.taskRef;
    const recommendations: RelationRowV1[] = [
      {
        kind: "response-recommendation",
        entityId: "c26-relation-recommendation",
        versionId: "1",
        recordedAt: C26_FIXTURE_TIME,
      },
    ];
    const executions: RelationRowV1[] = Array.from({ length: 51 }, (_, index) => ({
      kind: "execution-record",
      entityId: `c26-execution-${String(index).padStart(2, "0")}`,
      versionId: "1",
      recordedAt: C26_FIXTURE_TIME,
    }));
    const adapter = state.withOwningReaders({
      recommendations: recommendationReader({
        readRecommendationRefsForTask: async (input) => relationPage(input, recommendations),
      }),
      lifecycle: lifecycleReader({
        readExecutionRefsForRecommendations: async (input) => relationPage(input, executions),
      }),
    });
    const page = async (queryId: string, cursor?: string) =>
      adapter.read(
        await readQuery(state, {
          queryId,
          payload: {
            operation: "task-relations",
            warningResponseTaskRef: taskRef,
            relationKind: "execution",
            ...(cursor === undefined ? {} : { cursor }),
          },
        }),
      );
    const first = await page("c26-relations-same-anchor-1");
    expect(first.kind).toBe("succeeded");
    if (first.kind !== "succeeded" || first.result.kind !== "task-relations") return;
    expect(first.result.relations.relationKind).toBe("execution");
    expect(first.result.relations.refs).toHaveLength(50);
    // 页内精确引用唯一：同一实体版本不重复出现。
    expect(
      new Set(
        first.result.relations.refs.map(
          (ref) => `${ref.reference.entityId}@${ref.reference.versionId}`,
        ),
      ).size,
    ).toBe(50);
    expect(first.result.nextCursor).toBeDefined();
    const second = await page("c26-relations-same-anchor-2", first.result.nextCursor!);
    expect(second.kind).toBe("succeeded");
    if (second.kind !== "succeeded" || second.result.kind !== "task-relations") return;
    expect(second.result.relations.refs.map((ref) => ref.reference.entityId)).toEqual([
      "c26-execution-50",
    ]);
    // 两页合起来恰好覆盖全部 51 条，不遗漏也不重复。
    expect(
      [...first.result.relations.refs, ...second.result.relations.refs].map(
        (ref) => ref.reference.entityId,
      ),
    ).toEqual(executions.map((row) => row.entityId));
    expect(second.result.nextCursor).toBeUndefined();
  }, 240_000);

  it("多层锚点续页保留上层当前页起点，推进深层时不丢后续关系", async () => {
    const state = fixture!;
    const opened = await openTask(state, "relations-cross-anchor");
    const taskRef = opened.taskRef;
    const recommendations: RelationRowV1[] = [
      {
        kind: "response-recommendation",
        entityId: "c26-cross-recommendation",
        versionId: "1",
        recordedAt: C26_FIXTURE_TIME,
      },
    ];
    const deviations: RelationRowV1[] = Array.from({ length: 51 }, (_, index) => ({
      kind: "deviation-fact",
      entityId: `c26-deviation-${String(index).padStart(2, "0")}`,
      versionId: "1",
      recordedAt: C26_FIXTURE_TIME,
    }));
    const recommendationAfter: (string | null)[] = [];
    const adapter = state.withOwningReaders({
      recommendations: recommendationReader({
        readRecommendationRefsForTask: async (input) => {
          recommendationAfter.push(input.after?.entityId ?? null);
          return relationPage(input, recommendations);
        },
      }),
      lifecycle: lifecycleReader({
        readDeviationFactRefsForRecommendations: async (input) => relationPage(input, deviations),
      }),
      calibration: calibrationReader({
        readCalibrationRefsForDeviationFacts: async (input) => {
          const anchor = input.anchorRefs[0];
          return relationPage(
            input,
            anchor === undefined
              ? []
              : [
                  {
                    kind: "calibration-suggestion",
                    entityId: `c26-calibration-${anchor.reference.entityId}`,
                    versionId: "1",
                    recordedAt: C26_FIXTURE_TIME,
                  },
                ],
          );
        },
      }),
    });
    const page = async (queryId: string, cursor?: string) =>
      adapter.read(
        await readQuery(state, {
          queryId,
          payload: {
            operation: "task-relations",
            warningResponseTaskRef: taskRef,
            relationKind: "calibration",
            ...(cursor === undefined ? {} : { cursor }),
          },
        }),
      );
    const first = await page("c26-relations-cross-anchor-1");
    expect(first.kind).toBe("succeeded");
    if (first.kind !== "succeeded" || first.result.kind !== "task-relations") return;
    expect(first.result.relations.relationKind).toBe("calibration");
    expect(first.result.relations.refs.map((ref) => ref.reference.entityId)).toEqual([
      "c26-calibration-c26-deviation-00",
    ]);
    expect(first.result.nextCursor).toBeDefined();
    const second = await page("c26-relations-cross-anchor-2", first.result.nextCursor!);
    expect(second.kind).toBe("succeeded");
    if (second.kind !== "succeeded" || second.result.kind !== "task-relations") return;
    // 深层的下一页锚点仍被读到，没有因为上移到页末而丢失。
    expect(second.result.relations.refs.map((ref) => ref.reference.entityId)).toEqual([
      "c26-calibration-c26-deviation-50",
    ]);
    expect(second.result.nextCursor).toBeUndefined();
    // 上层锚点始终沿用输入起点，不因所属页续读而前移。
    expect(recommendationAfter).toEqual([null, null]);
  }, 240_000);

  it("关系游标不能跨关系种类复用", async () => {
    const state = fixture!;
    const opened = await openTask(state, "relations-cross-kind");
    const taskRef = opened.taskRef;
    const recommendations: RelationRowV1[] = [
      {
        kind: "response-recommendation",
        entityId: "c26-cross-kind-recommendation",
        versionId: "1",
        recordedAt: C26_FIXTURE_TIME,
      },
    ];
    const decisions: RelationRowV1[] = Array.from({ length: 51 }, (_, index) => ({
      kind: "route-decision",
      entityId: `c26-decision-${String(index).padStart(2, "0")}`,
      versionId: "1",
      recordedAt: C26_FIXTURE_TIME,
    }));
    const adapter = state.withOwningReaders({
      recommendations: recommendationReader({
        readRecommendationRefsForTask: async (input) => relationPage(input, recommendations),
      }),
      routeDecisions: routeDecisionReader({
        readRouteDecisionRefsForRecommendations: async (input) => relationPage(input, decisions),
      }),
      lifecycle: lifecycleReader({
        readExecutionRefsForRecommendations: async (input) =>
          relationPage(input, [
            {
              kind: "execution-record",
              entityId: "c26-cross-kind-execution",
              versionId: "1",
              recordedAt: C26_FIXTURE_TIME,
            },
          ]),
      }),
    });
    const decisionPage = await adapter.read(
      await readQuery(state, {
        queryId: "c26-relations-cross-kind-decision",
        payload: {
          operation: "task-relations",
          warningResponseTaskRef: taskRef,
          relationKind: "decision",
        },
      }),
    );
    expect(decisionPage.kind).toBe("succeeded");
    if (decisionPage.kind !== "succeeded" || decisionPage.result.kind !== "task-relations") return;
    expect(decisionPage.result.nextCursor).toBeDefined();
    const reused = await adapter.read(
      await readQuery(state, {
        queryId: "c26-relations-cross-kind-execution",
        payload: {
          operation: "task-relations",
          warningResponseTaskRef: taskRef,
          relationKind: "execution",
          cursor: decisionPage.result.nextCursor!,
        },
      }),
    );
    expect(reused).toMatchObject({ kind: "failed", error: { code: "AUTHORIZATION_DENIED" } });
  }, 240_000);

  it("反馈治理附加来源失败或抛异常只收口治理区域，反馈正文保持成功", async () => {
    const state = fixture!;
    const feedbackRef: FeedbackRefV1 = {
      kind: "feedback",
      reference: { entityId: "c26-feedback-governance", versionId: "1" },
    };
    const feedbackView: C28FeedbackViewV1 = {
      feedbackRef,
      executionRef: {
        kind: "execution-record",
        reference: { entityId: "c26-execution-governance", versionId: "1" },
      },
      postActionMonitoringSnapshotRef: {
        kind: "monitoring-snapshot",
        reference: { entityId: "c26-monitoring-governance", versionId: "1" },
      },
      feedbackArtifactRef: {
        kind: "content-artifact",
        reference: { entityId: "c26-feedback-governance-artifact", versionId: "1" },
      },
      actualAssessmentRecordRef: {
        kind: "risk-assessment-record",
        reference: { entityId: "c26-actual-governance", versionId: "1" },
      },
      occurredAt: C26_FIXTURE_TIME,
      forecastAvailability: { kind: "unavailable", reasonCode: "no-effect-forecast" },
      deviation: undefined,
      deviationFactRef: { entityId: "c26-deviation-fact-governance", versionId: "1" },
      spatialScopeEntityId: rootScopeEntityId(state),
    };
    const readGovernance = async (calibration: WarningResponseCalibrationReaderV1) => {
      const adapter = state.withOwningReaders({
        lifecycle: lifecycleReader({
          readFeedbackView: async () => ({ kind: "succeeded", view: feedbackView }),
        }),
        calibration,
      });
      const result = await adapter.read(
        await readQuery(state, {
          queryId: "c26-feedback-governance",
          payload: { operation: "feedback-read", feedbackRef },
        }),
      );
      expect(result.kind).toBe("succeeded");
      if (result.kind !== "succeeded" || result.result.kind !== "feedback-read") {
        throw new Error("feedback body must survive attachment failure");
      }
      expect(result.result.feedbackRef).toEqual(feedbackRef);
      return result.result.governance;
    };

    // C29 返回失败：只让治理区域失败，正文仍成功。
    expect(
      await readGovernance(
        calibrationReader({
          readDeviationRecordForDeviationFact: async () => ({
            kind: "failed",
            error: { code: "AUTHORIZATION_DENIED" },
          }),
        }),
      ),
    ).toMatchObject({ kind: "failed", error: { code: "AUTHORIZATION_DENIED" } });

    // C29 抛异常：同样只收口治理区域，并保持技术类别。
    expect(
      await readGovernance(
        calibrationReader({
          readDeviationRecordForDeviationFact: async () => ({ kind: "absent" }),
          readCalibrationRefsForDeviationFacts: async () => {
            throw new Error("c29 unavailable");
          },
        }),
      ),
    ).toMatchObject({
      kind: "failed",
      error: { code: "TERMINAL_FAILURE", category: "technical", retryable: false },
    });
  }, 240_000);

  it("建议正文已取得时 C41 附加来源异常只收口决定区域", async () => {
    const state = fixture!;
    const opened = await openTask(state, "recommendation-attach");
    const taskRef = opened.taskRef;
    const responseRecommendationRef: ResponseRecommendationRefV1 = {
      kind: "response-recommendation",
      reference: { entityId: "c26-recommendation-attach", versionId: "1" },
    };
    const recommendation = {
      responseRecommendationId: "c26-recommendation-attach",
      warningRecordId: "c26-warning-attach",
      measureItems: [{ measureId: "measure-c26-attach", content: "c26-attach" }],
      implementationOrder: ["measure-c26-attach"],
      resourceRequirements: ["resource-c26-attach"],
      targetIndicators: [{ indicatorItem: "indicator-c26-attach", targetValue: 1 }],
      triggerConsistencyValidation: { passed: true, issues: [] },
      standardsComplianceValidation: { passed: true, issues: [] },
      siteFeasibilityValidation: { passed: true, issues: [] },
      reviewStatus: "pending" as const,
      version: {
        reference: { entityId: "c26-recommendation-attach", versionId: "1" },
        effectivePeriod: { validFrom: C26_FIXTURE_TIME },
        systemTime: { recordedAt: C26_FIXTURE_TIME },
      },
      audit: {
        actorId: state.managerId,
        action: "recommendation.generated",
        recordedAt: C26_FIXTURE_TIME,
      },
    };
    const adapter = state.withOwningReaders({
      recommendations: recommendationReader({
        readRecommendationView: async () => ({
          kind: "succeeded",
          view: {
            responseRecommendationRef,
            recommendationCandidateRef: {
              kind: "recommendation-candidate",
              reference: { entityId: "c26-candidate", versionId: "1" },
            },
            recommendation,
            taskRef,
            validationResults: [],
            generationPolicyRef: { entityId: "c26-generation-policy", versionId: "1" },
            validationPolicyRef: { entityId: "c26-validation-policy", versionId: "1" },
            measureReleaseRefs: [],
            spatialScopeEntityId: rootScopeEntityId(state),
          },
        }),
      }),
      routeDecisions: routeDecisionReader({
        readRouteDecision: async () => {
          throw new Error("c41 unavailable");
        },
      }),
    });
    const result = await adapter.read(
      await readQuery(state, {
        queryId: "c26-recommendation-attach",
        payload: { operation: "recommendation-read", responseRecommendationRef },
      }),
    );
    expect(result.kind).toBe("succeeded");
    if (result.kind !== "succeeded" || result.result.kind !== "recommendation-read") return;
    expect(result.result.recommendation.responseRecommendationId).toBe("c26-recommendation-attach");
    expect(result.result.decision).toMatchObject({
      kind: "failed",
      error: { code: "TERMINAL_FAILURE", category: "technical", retryable: false },
    });
  }, 240_000);

  // ============================================================ CH-9 搜索与待办窄读

  /** 窄读请求的公共时间上界：远晚于夹具登记时刻，微秒精度符合仪表盘时间契约。 */
  const narrowReadAsOf = "2034-12-31T00:00:00.000000Z";

  /** 搜索窄读信封：授权默认只覆盖入口空间，关键词与对象类型按用例填写。 */
  const searchRequest = async (
    state: WarningLifecyclePostgresFixtureV1,
    input: {
      readonly queryId: string;
      readonly keyword: string;
      readonly pageSize?: number;
      readonly after?: SearchAfterV1;
      readonly authorization?: AuthorizationContextV2;
    },
  ): Promise<SearchSourceRequestV1> => ({
    queryId: input.queryId,
    projectId: state.projectId,
    actorId: state.managerId,
    requestedAt: C26_FIXTURE_TIME,
    authorization:
      input.authorization ??
      (await state.readAuthorization(input.queryId, [state.c25.accessRootScopeRef])),
    keyword: input.keyword,
    objectType: "warning-response-task",
    asOf: narrowReadAsOf,
    pageSize: input.pageSize ?? 50,
    ...(input.after === undefined ? {} : { after: input.after }),
  });

  /** 预警待办窄读信封：与搜索同一授权形状，来源固定为本来源。 */
  const todoWarningsRequest = async (
    state: WarningLifecyclePostgresFixtureV1,
    input: {
      readonly queryId: string;
      readonly pageSize?: number;
      readonly after?: ReviewTodoAfterV1;
    },
  ): Promise<ReviewTodoSourceRequestV1> => ({
    queryId: input.queryId,
    projectId: state.projectId,
    actorId: state.managerId,
    requestedAt: C26_FIXTURE_TIME,
    authorization: await state.readAuthorization(input.queryId, [state.c25.accessRootScopeRef]),
    source: "warnings",
    asOf: narrowReadAsOf,
    pageSize: input.pageSize ?? 50,
    ...(input.after === undefined ? {} : { after: input.after }),
  });

  /** 建议待办窄读信封：来源固定为建议，其余身份与授权形状与搜索一致。 */
  const todoRecommendationsRequest = async (
    state: WarningLifecyclePostgresFixtureV1,
    input: {
      readonly queryId: string;
      readonly pageSize?: number;
      readonly after?: ReviewTodoAfterV1;
      readonly source?: ReviewTodoSourceRequestV1["source"];
    },
  ): Promise<ReviewTodoSourceRequestV1> => ({
    queryId: input.queryId,
    projectId: state.projectId,
    actorId: state.managerId,
    requestedAt: C26_FIXTURE_TIME,
    authorization: await state.readAuthorization(input.queryId, [state.c25.accessRootScopeRef]),
    source: input.source ?? "recommendations",
    asOf: narrowReadAsOf,
    pageSize: input.pageSize ?? 20,
    ...(input.after === undefined ? {} : { after: input.after }),
  });

  /** 独立推导待办期望页：按登记时刻与精确版本升序，且该精确版本没有确认事实。 */
  const unacknowledgedWarningRows = async (
    state: WarningLifecyclePostgresFixtureV1,
  ): Promise<readonly { warningRecordId: string; versionId: string; recordedAt: string }[]> => {
    const rows = await state.c25.postgres.postgres.adminPool.query<{
      warning_record_id: string;
      version_id: string;
      recorded_at: string;
    }>(
      `SELECT w.warning_record_id,
              w.version_id,
              to_char(w.recorded_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS recorded_at
         FROM business.warning_records w
        WHERE w.project_id = $1
          AND w.spatial_scope_entity_id = ANY($2::text[])
          AND w.trigger_type = ANY($3::text[])
          AND w.recorded_at <= $4::timestamptz
          AND NOT EXISTS (
            SELECT 1
              FROM business.warning_acknowledgements a
             WHERE a.project_id = w.project_id
               AND a.warning_record_id = w.warning_record_id
               AND a.warning_record_version_id = w.version_id
          )
        ORDER BY w.recorded_at ASC,
                 w.warning_record_id COLLATE "C" ASC,
                 w.version_id COLLATE "C" ASC`,
      [
        state.projectId,
        [rootScopeEntityId(state)],
        [...WARNING_TRIGGER_TYPE_VALUES],
        narrowReadAsOf,
      ],
    );
    return rows.rows.map((row) => ({
      warningRecordId: row.warning_record_id,
      versionId: row.version_id,
      recordedAt: row.recorded_at,
    }));
  };

  /** 逐页推进直到没有下一位置：每页换独立 queryId，按同身份取得当前授权。 */
  const readAllTodoWarnings = async (
    state: WarningLifecyclePostgresFixtureV1,
    prefix: string,
    pageSize: number,
  ): Promise<{
    readonly items: readonly ReviewTodoItemV1[];
    readonly pages: readonly (readonly ReviewTodoItemV1[])[];
  }> => {
    const items: ReviewTodoItemV1[] = [];
    const pages: ReviewTodoItemV1[][] = [];
    let after: ReviewTodoAfterV1 | undefined;
    for (let index = 0; index < 200; index += 1) {
      const result = await state.adapter.readTodoWarnings(
        await todoWarningsRequest(state, { queryId: `${prefix}-${index}`, pageSize, after }),
      );
      expect(result.kind).toBe("ready");
      if (result.kind !== "ready") return { items, pages };
      pages.push([...result.items]);
      items.push(...result.items);
      after = result.nextAfter;
      if (after === undefined) break;
      // 未到末页时每页都满，续页位置才成立。
      expect(result.items).toHaveLength(pageSize);
    }
    return { items, pages };
  };

  it("搜索按任务标识与风险输入标识命中处置任务的精确版本", async () => {
    const state = fixture!;
    const opened = await openTask(state, "search-hit");
    const task = (await state.taskRows()).find(
      (row) => row.taskId === opened.taskRef.reference.entityId,
    );
    expect(task).toBeDefined();
    if (task === undefined) return;

    const byTask = await state.adapter.search(
      await searchRequest(state, {
        queryId: "c26-search-by-task",
        keyword: opened.taskRef.reference.entityId,
      }),
    );
    expect(byTask.kind).toBe("ready");
    if (byTask.kind !== "ready") return;
    expect(byTask.items.map((item) => item.subjectRef)).toContainEqual(opened.taskRef);
    for (const item of byTask.items) {
      expect(item.subjectRef.kind).toBe("warning-response-task");
      expect(item.summary).not.toContain(opened.taskRef.reference.entityId);
      expect(item.recordedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/u);
    }

    const byRiskInput = await state.adapter.search(
      await searchRequest(state, {
        queryId: "c26-search-by-risk-input",
        keyword: task.riskInputEntityId,
      }),
    );
    expect(byRiskInput.kind).toBe("ready");
    if (byRiskInput.kind !== "ready") return;
    expect(byRiskInput.items.map((item) => item.subjectRef)).toContainEqual(opened.taskRef);
  }, 240_000);

  it("搜索不返回调用方未获准空间的处置任务，获准该空间后仍可命中", async () => {
    const state = fixture!;
    const opened = await openTask(state, "search-scope");
    const taskId = opened.taskRef.reference.entityId;
    const setTaskScope = async (scopeEntityId: string): Promise<void> => {
      const updated = await state.c25.postgres.postgres.adminPool.query(
        `UPDATE business.warning_response_tasks
            SET spatial_scope_entity_id = $2
          WHERE project_id = $1 AND task_id = $3`,
        [state.projectId, scopeEntityId, taskId],
      );
      expect(updated.rowCount).toBe(1);
    };
    const searchByTask = async (queryId: string, authorization?: AuthorizationContextV2) =>
      state.adapter.search(
        await searchRequest(state, {
          queryId,
          keyword: taskId,
          ...(authorization === undefined ? {} : { authorization }),
        }),
      );

    const childOnly = (queryId: string) =>
      state.restrictedReadAuthorization(queryId, [state.restrictedScopeRef]);
    const hiddenId = "c26-search-scope-parent-hidden";
    expect(await searchByTask(hiddenId, await childOnly(hiddenId))).toEqual({
      kind: "ready",
      items: [],
    });
    await setTaskScope(state.restrictedScopeRef.reference.entityId);
    try {
      const childId = "c26-search-scope-child";
      for (const result of [
        await searchByTask("c26-search-scope-parent"),
        await searchByTask(childId, await childOnly(childId)),
      ]) {
        expect(result).toMatchObject({
          kind: "ready",
          items: expect.arrayContaining([expect.objectContaining({ subjectRef: opened.taskRef })]),
        });
      }
    } finally {
      await setTaskScope(rootScopeEntityId(state));
    }
  }, 240_000);

  it("搜索无命中时返回空页而不是错误", async () => {
    const state = fixture!;
    const result = await state.adapter.search(
      await searchRequest(state, {
        queryId: "c26-search-empty",
        keyword: "c26-search-no-such-keyword-4b1d",
      }),
    );
    expect(result).toEqual({ kind: "ready", items: [] });
  }, 120_000);

  it("待办只列尚未确认的预警，状态与风险可比较性固定", async () => {
    const state = fixture!;
    const opened = await openTask(state, "todo-unacknowledged");
    expect(opened.warningRefs.length).toBeGreaterThan(1);
    const [acknowledgedRef, ...unacknowledgedRefs] = opened.warningRefs;
    const acknowledged = await state.adapter.acknowledge(
      await state.acknowledgeCommand({
        commandId: "c26-todo-unacknowledged-ack",
        warningRecordRef: acknowledgedRef!,
        warningResponseTaskRef: opened.taskRef,
      }),
    );
    expect(acknowledged.kind).toBe("succeeded");

    const expected = await unacknowledgedWarningRows(state);
    const { items } = await readAllTodoWarnings(state, "c26-todo-unacknowledged", 50);
    expect(
      items.map((item) => ({
        entityId: item.subjectRef.reference.entityId,
        versionId: item.subjectRef.reference.versionId,
        submittedAt: item.submittedAt,
      })),
    ).toEqual(
      expected.map((row) => ({
        entityId: row.warningRecordId,
        versionId: row.versionId,
        submittedAt: row.recordedAt,
      })),
    );

    const entities = items.map((item) => item.subjectRef.reference.entityId);
    expect(entities).not.toContain(acknowledgedRef!.reference.entityId);
    for (const ref of unacknowledgedRefs) {
      expect(entities).toContain(ref.reference.entityId);
    }
    for (const item of items) {
      expect(item.source).toBe("warnings");
      if (item.source !== "warnings") continue;
      expect(item).toMatchObject({
        status: "unacknowledged",
        risk: { comparability: "unavailable" },
        item: { acknowledged: false },
      });
      expect(item.summary).toContain(item.item.triggerType);
      expect(item.item.warningRecordRef).toEqual(item.subjectRef);
      expect(WARNING_TRIGGER_TYPE_VALUES).toContain(item.item.triggerType);
      expect(item.submittedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/u);
      expect(item.agentAssociation).toBeUndefined();
      expect(item.availableReason).toBeUndefined();
    }
  }, 240_000);

  it("待办续页沿登记时刻与精确版本推进，不重不漏", async () => {
    const state = fixture!;
    const expected = await unacknowledgedWarningRows(state);
    expect(expected.length).toBeGreaterThan(2);

    const { items, pages } = await readAllTodoWarnings(state, "c26-todo-keyset", 2);
    expect(pages.length).toBeGreaterThan(1);
    expect(items).toHaveLength(expected.length);
    expect(
      new Set(
        items.map(
          (item) =>
            `${item.subjectRef.reference.entityId}\u0000${item.subjectRef.reference.versionId}`,
        ),
      ).size,
    ).toBe(items.length);
    expect(
      items.map((item) => ({
        entityId: item.subjectRef.reference.entityId,
        versionId: item.subjectRef.reference.versionId,
        submittedAt: item.submittedAt,
      })),
    ).toEqual(
      expected.map((row) => ({
        entityId: row.warningRecordId,
        versionId: row.versionId,
        submittedAt: row.recordedAt,
      })),
    );
  }, 240_000);

  it("建议待办只把同一请求转给所属方，拒权与故障按本读面收口", async () => {
    const state = fixture!;
    type CandidateInput = Parameters<
      WarningResponseRecommendationReaderV1["readTodoCandidates"]
    >[0];
    const seen: CandidateInput[] = [];
    const recommendationRef = {
      kind: "response-recommendation" as const,
      reference: { entityId: "c26-todo-recommendation", versionId: "1" },
    };
    const item: ReviewTodoItemV1 = {
      source: "recommendations",
      subjectRef: recommendationRef,
      submittedAt: "2034-01-01T00:00:00.000000Z",
      summary: "处置建议 · c26-todo-recommendation",
      recommendationRef,
      taskRef: {
        kind: "warning-response-task",
        reference: { entityId: "c26-todo-task", versionId: "1" },
      },
      decisionState: "undecided",
      actions: [],
    };
    const nextAfter = { submittedAt: item.submittedAt, subjectRef: recommendationRef };

    const adapter = state.withOwningReaders({
      recommendations: recommendationReader({
        readTodoCandidates: async (input) => {
          seen.push(input);
          return { kind: "succeeded", items: [item], nextAfter };
        },
      }),
    });
    const result = await adapter.readTodoRecommendations(
      await todoRecommendationsRequest(state, {
        queryId: "c26-todo-recommendations",
        pageSize: 7,
      }),
    );
    expect(result).toEqual({ kind: "ready", items: [item], nextAfter });
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({
      projectId: state.projectId,
      actorId: state.managerId,
      invocationId: "c26-todo-recommendations",
      asOf: narrowReadAsOf,
      pageSize: 7,
    });
    expect(seen[0]!.after).toBeUndefined();

    // 续页位置原样转给所属方，C26 不解析也不改写扫描位置。
    await adapter.readTodoRecommendations(
      await todoRecommendationsRequest(state, {
        queryId: "c26-todo-recommendations-next",
        after: nextAfter,
      }),
    );
    expect(seen[1]!.after).toEqual(nextAfter);

    // 别的来源的请求与别的来源的续页位置都不转发。
    const before = seen.length;
    expect(
      await adapter.readTodoRecommendations(
        await todoRecommendationsRequest(state, {
          queryId: "c26-todo-recommendations-wrong-source",
          source: "warnings",
        }),
      ),
    ).toMatchObject({ kind: "failed", error: { code: "AUTHORIZATION_DENIED" } });
    expect(
      await adapter.readTodoRecommendations(
        await todoRecommendationsRequest(state, {
          queryId: "c26-todo-recommendations-wrong-after",
          after: {
            submittedAt: item.submittedAt,
            subjectRef: {
              kind: "warning-record",
              reference: { entityId: "c26-todo-warning", versionId: "1" },
            },
          },
        }),
      ),
    ).toMatchObject({ kind: "failed", error: { code: "AUTHORIZATION_DENIED" } });
    expect(seen).toHaveLength(before);

    // 所属方的技术故障是来源不可用，不是「没有未决」的空页。
    const failedAdapter = state.withOwningReaders({
      recommendations: recommendationReader({
        readTodoCandidates: async () => ({
          kind: "failed",
          error: { code: "TRANSIENT_FAILURE" },
        }),
      }),
    });
    expect(
      await failedAdapter.readTodoRecommendations(
        await todoRecommendationsRequest(state, { queryId: "c26-todo-recommendations-failed" }),
      ),
    ).toMatchObject({
      kind: "failed",
      error: { code: "TRANSIENT_FAILURE", retryable: true },
    });

    const deniedAdapter = state.withOwningReaders({
      recommendations: recommendationReader({
        readTodoCandidates: async () => ({
          kind: "failed",
          error: { code: "AUTHORIZATION_DENIED" },
        }),
      }),
    });
    expect(
      await deniedAdapter.readTodoRecommendations(
        await todoRecommendationsRequest(state, { queryId: "c26-todo-recommendations-denied" }),
      ),
    ).toMatchObject({
      kind: "failed",
      error: { code: "AUTHORIZATION_DENIED", category: "authorization" },
    });
  }, 240_000);

  it("预警与处置任务在同一写链按评估准备冻结单元落位", async () => {
    const state = fixture!;
    const unit = {
      businessSpatialScopeRef: state.c25.businessSpatialScopeRef,
      engineeringProcessRef: {
        kind: "engineering-process" as const,
        reference: { entityId: "process-warning-unit", versionId: "1" },
      },
    };
    const riskInput = await state.c25.registerExternalRiskEvent("warning-unit-placement");
    const assessment = await state.assess({
      suffix: "unit-placement",
      unit,
      riskInput,
    });
    const opened = await state.adapter.open(
      await state.openCommand({
        commandId: "c26-open-unit-placement",
        assessmentRecordRef: assessment.assessmentRecordRef,
      }),
    );
    expect(opened, JSON.stringify(opened)).toMatchObject({ kind: "succeeded" });
    if (opened.kind !== "succeeded") return;

    const taskRef = opened.result.warningResponseTaskRefs[0]!;
    const placements = await state.db
      .selectFrom("business.evaluation_unit_placements")
      .select([
        "fact_kind",
        "fact_entity_id",
        "fact_version_id",
        "engineering_process_entity_id",
        "business_spatial_scope_entity_id",
      ])
      .where("project_id", "=", state.projectId)
      .where("command_id", "=", "c26-open-unit-placement")
      .execute();
    expect(placements.filter((row) => row.fact_kind === "warning-record")).toHaveLength(
      assessment.triggerTypes.length,
    );
    expect(placements.filter((row) => row.fact_kind === "warning-response-task")).toMatchObject([
      {
        fact_entity_id: taskRef.reference.entityId,
        fact_version_id: taskRef.reference.versionId,
        engineering_process_entity_id: "process-warning-unit",
        business_spatial_scope_entity_id: state.c25.businessSpatialScopeRef.reference.entityId,
      },
    ]);

    const warningCatalog = await state.adapter.read(
      await readQuery(state, {
        queryId: "c26-read-unit-warning-catalog",
        payload: { operation: "warning-catalog", riskInput },
      }),
    );
    if (warningCatalog.kind !== "succeeded") {
      throw new Error(JSON.stringify(warningCatalog));
    }
    if (warningCatalog.kind !== "succeeded" || warningCatalog.result.kind !== "warning-catalog")
      return;
    expect(warningCatalog.result.items.filter((item) => item.unit !== undefined)).toHaveLength(
      assessment.triggerTypes.length,
    );
    expect(warningCatalog.result.items.find((item) => item.unit)?.unit).toEqual(unit);

    const overviewFor = async (versionId: string) => {
      const result = await state.adapter.read({
        ...(await readQuery(state, {
          queryId: `c26-overview-unit-${versionId}`,
          payload: { operation: "overview" },
        })),
        unit: {
          ...unit,
          engineeringProcessRef: {
            ...unit.engineeringProcessRef,
            reference: { ...unit.engineeringProcessRef.reference, versionId },
          },
        },
      });
      if (result.kind !== "succeeded" || result.result.kind !== "overview")
        throw new Error(JSON.stringify(result));
      return result.result;
    };
    const current = await overviewFor("1");
    const other = await overviewFor("2");
    expect(current.openTaskCount - other.openTaskCount).toBe(1);
    expect(current.warningCount - other.warningCount).toBe(assessment.triggerTypes.length);
    const total = (levels: typeof current.levelCounts) =>
      levels.reduce((sum, level) => sum + level.count, 0);
    expect(total(current.levelCounts) - total(other.levelCounts)).toBe(
      assessment.triggerTypes.length,
    );

    for (const payload of [
      { operation: "warning-read", warningRecordRef: opened.result.warningRecordRefs[0]! },
      { operation: "task-read", warningResponseTaskRef: taskRef },
    ]) {
      const query = await readQuery(state, { queryId: `c26-unit-${payload.operation}`, payload });
      expect(await state.adapter.read(query)).toMatchObject({
        kind: "succeeded",
        result: { unit },
      });
    }

    const taskCatalog = await state.adapter.read(
      await readQuery(state, {
        queryId: "c26-read-unit-task-catalog",
        payload: { operation: "task-catalog", riskInput },
      }),
    );
    expect(taskCatalog.kind).toBe("succeeded");
    if (taskCatalog.kind !== "succeeded" || taskCatalog.result.kind !== "task-catalog") return;
    expect(
      taskCatalog.result.items.find(
        (item) => item.taskRef.reference.entityId === taskRef.reference.entityId,
      )?.unit,
    ).toEqual(unit);

    const closed = await state.adapter.closeTask(
      await state.closeTaskCommand({
        commandId: "c26-close-unit-placement",
        warningResponseTaskRef: taskRef,
      }),
    );
    expect(closed.kind).toBe("succeeded");
    if (closed.kind !== "succeeded" || closed.result.kind !== "task-closure") return;
    const closedCatalog = await state.adapter.read(
      await readQuery(state, {
        queryId: "c26-read-closed-unit-task-catalog",
        payload: { operation: "task-catalog", riskInput },
      }),
    );
    expect(closedCatalog.kind).toBe("succeeded");
    if (closedCatalog.kind !== "succeeded" || closedCatalog.result.kind !== "task-catalog") return;
    expect(
      closedCatalog.result.items.find(
        (item) => item.taskRef.reference.entityId === taskRef.reference.entityId,
      ),
    ).toMatchObject({ status: "closed", unit });
  }, 300_000);
});
