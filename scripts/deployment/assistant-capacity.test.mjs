import { it, expect, vi } from "vitest";
import { createPostgresRuntime } from "../../packages/adapters/dist/postgres/index.js";
import { startAuthPostgresFixture } from "../../packages/adapters/test/auth/fixture.js";
import { withAssistantCapacity, withDialogWait } from "./composition/assistant-capacity.mjs";
it("并发一时，先释放模型给后台，停止排队释放名额", async () => {
  const fixture = await startAuthPostgresFixture();
  const db = createPostgresRuntime(fixture.app, "riskflow_app");
  const order = [];
  const first = Promise.withResolvers();
  const gateway = withAssistantCapacity(
    {
      streamConversation: ({ fail }) => ({
        deltas: (async function* () {
          yield "正文";
        })(),
        completed: fail ? Promise.reject(new Error("unavailable")) : first.promise,
      }),
      completeStructured: async ({ id }) => {
        order.push(id);
        if (id === 1) await first.promise;
      },
    },
    { pool: db.pool, key: "test", limit: 1 },
  );
  const call = (id, signal) =>
    gateway.completeStructured(
      {
        id,
        promptTemplateRef: { entityId: id % 2 ? "assistant-dialog" : "background" },
        deadlineAt: new Date(Date.now() + 30000).toISOString(),
      },
      null,
      signal,
    );
  try {
    const stream = gateway.streamConversation({
      promptTemplateRef: { entityId: "assistant-dialog" },
      deadlineAt: new Date(Date.now() + 30000).toISOString(),
    });
    const active = stream.completed;
    expect(await Array.fromAsync(stream.deltas)).toEqual(["正文"]);
    const wait = vi.fn();
    const queued = withDialogWait(wait, () => call(3));
    await vi.waitFor(() => expect(wait).toHaveBeenCalled());
    const background = call(2);
    const controller = new AbortController();
    const stop = call(5, controller.signal);
    await vi.waitFor(async () =>
      expect((await db.pool.query("select id from business.assistant_permits")).rowCount).toBe(4),
    );
    controller.abort();
    await expect(stop).rejects.toThrow();
    first.resolve();
    await Promise.all([active, queued, background]);
    expect(order).toEqual([2, 3]);
    await expect(
      gateway.streamConversation({
        fail: true,
        promptTemplateRef: { entityId: "assistant-dialog" },
        deadlineAt: new Date(Date.now() + 30000).toISOString(),
      }).completed,
    ).rejects.toThrow();
    expect((await db.pool.query("select id from business.assistant_permits")).rowCount).toBe(0);
  } finally {
    first.resolve();
    await db.close();
    await fixture.close();
  }
}, 90000);
