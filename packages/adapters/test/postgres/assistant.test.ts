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
    const msg = { id: crypto.randomUUID(), text: "问题" };
    const pair = await Promise.all([
      store.begin(scope, id, 0, msg),
      store.begin(scope, id, 0, msg),
    ]);
    expect(pair.filter((t) => !t.replay)).toHaveLength(1);
    await expect(store.begin(scope, id, 0, { ...msg, text: "其他" })).rejects.toThrow();
    for (const other of [
      { ...scope, actorId: "other" },
      { ...scope, projectId: "other" },
    ])
      expect(await store.get(other, id)).toBeUndefined();
    await store.update(scope, id, msg.id, { state: "completed", answer: "答复" });
    await store.end(scope, id, 1);
    await expect(store.begin(scope, id, 1, { ...msg, id: crypto.randomUUID() })).rejects.toThrow();
    expect((await store.get(scope, id))?.session.ended).toBe(true);
  } finally {
    await db.close();
    await fixture.close();
  }
}, 90000);
