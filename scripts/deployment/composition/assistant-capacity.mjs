import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
const waiting = new AsyncLocalStorage();
export const withDialogWait = (callback, run) => waiting.run(callback, run);

export function withAssistantCapacity(gateway, { pool, key, limit }) {
  async function admitted(request, signal, run) {
    const dialog = request.promptTemplateRef.entityId === "assistant-dialog";
    const id = randomUUID();
    const deadline = new Date(request.deadlineAt);
    signal?.throwIfAborted();
    await pool.query(
      "insert into business.assistant_permits(instance,id,dialog,expires_at) values($1,$2,$3,$4)",
      [key, id, dialog, deadline],
    );
    try {
      let announced = false;
      while (Date.now() < deadline.getTime()) {
        signal?.throwIfAborted();
        const client = await pool.connect();
        let acquired;
        try {
          await client.query("begin");
          await client.query("select pg_advisory_xact_lock(hashtext($1))", ["assistant:" + key]);
          await client.query(
            "delete from business.assistant_permits where instance=$1 and expires_at<=now()",
            [key],
          );
          acquired = await client.query(
            `update business.assistant_permits set active=true where id=$2 and id in (
 select id from business.assistant_permits where instance=$1 and not active order by dialog,queued_at,id
 limit greatest(0,$3::int-(select count(*) from business.assistant_permits where instance=$1 and active)))`,
            [key, id, limit],
          );
          await client.query("commit");
        } catch (error) {
          await client.query("rollback");
          throw error;
        } finally {
          client.release();
        }
        if (acquired.rowCount) {
          signal?.throwIfAborted();
          return await run();
        }
        if (dialog && !announced) {
          await waiting.getStore()?.();
          announced = true;
        }
        await delay(250, undefined, { signal });
      }
      throw new Error("MODEL_DEADLINE_EXCEEDED");
    } finally {
      await pool.query("delete from business.assistant_permits where id=$1", [id]);
    }
  }
  return {
    ...gateway,
    completeStructured(request, schema, signal) {
      return admitted(request, signal, () => gateway.completeStructured(request, schema, signal));
    },
    streamConversation(request, signal) {
      const ready = Promise.withResolvers();
      const completed = admitted(request, signal, () => {
        const stream = gateway.streamConversation(request, signal);
        ready.resolve(stream.deltas);
        return stream.completed;
      });
      void completed.catch(ready.reject);
      void ready.promise.catch(() => {});
      return {
        completed,
        deltas: (async function* () {
          yield* await ready.promise;
        })(),
      };
    },
  };
}
