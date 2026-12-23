import { it, expect } from "vitest";
import { createAssistantStore, createPostgresRuntime } from "../../src/postgres/index.js";
import { startAuthPostgresFixture } from "../auth/fixture.js";
it("并发重放只登记一次，隔离工程及用户，拒绝更换指令与结束后发送", async () => {
  const fixture = await startAuthPostgresFixture();
  const db = createPostgresRuntime(fixture.app, "riskflow_app");
  try {
    const store = createAssistantStore(db.pool),
      scope = { projectId: "project", actorId: "user" },
      id = crypto.randomUUID(),
      ref = { entityId: "a", versionId: "v1" };
    await store.create(scope, { id, title: "测试", releaseRef: ref, modelRef: ref });
    const original = { title: "根运行", releaseRef: ref, modelRef: ref, runRef: ref };
    const rootId = crypto.randomUUID(),
      standaloneId = crypto.randomUUID();
    await store.create(scope, { ...original, id: rootId });
    await store.create(scope, { ...original, id: standaloneId, workKind: "standalone" });
    expect((await store.workflow(scope, ref, "run"))?.id).toBe(rootId);
    expect((await store.workflow(scope, ref, "standalone"))?.id).toBe(standaloneId);
    expect(await store.workflow({ ...scope, actorId: "other" }, ref, "run")).toBeUndefined();
    await expect(
      store.create(scope, { ...original, id: crypto.randomUUID(), workKind: "run" }),
    ).rejects.toThrow();
    const msg = { id: crypto.randomUUID(), text: "问题" };
    const pair = await Promise.all([
      store.begin(scope, id, 0, msg),
      store.begin(scope, id, 0, msg),
    ]);
    expect(pair.filter((t) => !t.replay)).toHaveLength(1);
    await expect(store.begin(scope, id, 0, { ...msg, text: "其他" })).rejects.toThrow();
    await expect(
      store.begin(scope, id, 0, { ...msg, selectionDigest: "changed" }),
    ).rejects.toThrow();
    for (const other of [
      { ...scope, actorId: "other" },
      { ...scope, projectId: "other" },
    ])
      expect(await store.get(other, id)).toBeUndefined();
    const action = {
      commandId: crypto.randomUUID(),
      branch: "startAssessment",
      target: { index: 0 },
    };
    const link = { label: "查看本次工作", work: { kind: "run" as const, ref } };
    await store.action(scope, id, msg.id, action);
    const received = { ...action, receipt: { runRef: ref }, link };
    await expect(
      store.action(scope, id, msg.id, { ...received, target: { index: 1 } }),
    ).rejects.toThrow();
    await store.action(scope, id, msg.id, received);
    await expect(store.action(scope, id, msg.id, received)).rejects.toThrow();
    const second = crypto.randomUUID();
    await store.action(scope, id, msg.id, {
      ...action,
      commandId: second,
      target: { index: 1 },
    });
    await store.update(scope, id, msg.id, { state: "stopped" });
    expect((await store.begin(scope, id, 0, msg)).replay).toBe(true);
    expect((await store.get(scope, id))?.turns[0]).toMatchObject({
      actions: [link],
      unconfirmedItems: [2],
    });
    const recovered = { ...ref, entityId: "second" };
    await db.pool.query(
      `insert into business.command_receipts
        (project_id, actor_ref, command_kind, idempotency_key, command_id, payload_sha256,
         authorization_context_ref, audit_entry_id, result_ref, completed_at)
       values ($1,$2,'workflow.start-run',$3,$3,repeat('0',64),'{}',$4,$5,now())`,
      [scope.projectId, scope.actorId, second + ":start-run", second, { reference: recovered }],
    );
    expect((await store.begin(scope, id, 0, msg)).replay).toBe(true);
    const after = (await store.get(scope, id))?.turns[0];
    expect(after?.actions).toMatchObject([link, { work: { kind: "run", ref: recovered } }]);
    expect(after?.unconfirmedItems).toBeUndefined();
    await store.end(scope, id, 1);
    await expect(store.begin(scope, id, 1, { ...msg, id: crypto.randomUUID() })).rejects.toThrow();
    expect((await store.get(scope, id))?.session.ended).toBe(true);
  } finally {
    await db.close();
    await fixture.close();
  }
}, 90000);
