import type { Pool } from "pg";
import { isDeepStrictEqual } from "node:util";
import type { AssistantScope, AssistantStore } from "@riskflow/core/model";
import type {
  AssistantStoredSession,
  AssistantStoredTurn,
  VersionReference,
} from "@riskflow/contracts";

const owner = ({ projectId, actorId }: AssistantScope) => [projectId, actorId];
const whereOwner = "project_id=$1 and actor_id=$2";
const whereSession = whereOwner + " and id=$3";
const whereTurn = whereOwner + " and session_id=$3 and id=$4";
const selectSession =
  "select info || jsonb_build_object('version',version,'updatedAt',updated_at,'ended',ended) as session from business.assistant_sessions where " +
  whereOwner;
const pageSize = 20;
export function createAssistantStore(pool: Pool): AssistantStore {
  return {
    async list(scope, before) {
      const { rows } = await pool.query<{ session: AssistantStoredSession }>(
        selectSession +
          " and not (info ? 'runRef') and ($3::uuid is null or (updated_at,id)<(select updated_at,id from business.assistant_sessions where " +
          whereSession +
          ")) order by updated_at desc,id desc limit 21",
        [...owner(scope), before],
      );
      const items = rows.slice(0, pageSize).map((r) => r.session);
      return { items, ...(rows.length > pageSize ? { nextCursor: items[pageSize - 1]!.id } : {}) };
    },
    async workflow(scope, ref, workKind = "run") {
      return (
        await pool.query(
          selectSession + " and info->'runRef'=$3::jsonb and coalesce(info->>'workKind','run')=$4",
          [...owner(scope), ref, workKind],
        )
      ).rows[0]?.session;
    },
    async get(scope, id, before) {
      const args = [...owner(scope), id];
      const session: AssistantStoredSession | undefined = (
        await pool.query(selectSession + " and id=$3", args)
      ).rows[0]?.session;
      if (!session) return;
      const { rows } = await pool.query<{ body: AssistantStoredTurn }>(
        `select body from business.assistant_turns where ` +
          whereOwner +
          " and session_id=$3 and version<=$4 order by version desc limit 21",
        [...args, Math.min(session.version, (before ?? Infinity) - 1)],
      );
      const interrupted = rows.filter(
        ({ body }) => body.state === "failed" || body.state === "stopped",
      );
      if (interrupted.length) {
        const pending = await pool.query<{
          turn_id: string;
          position: number;
          ref: VersionReference | null;
        }>(
          `select a.turn_id, coalesce((a.target->>'index')::integer,0)+1 as position, c.result_ref->'reference' as ref
          from business.assistant_actions a left join business.command_receipts c
          on a.branch in ('startIdentification','startAssessment') and c.project_id=a.project_id
          and c.actor_ref=a.actor_id and c.command_id=a.command_id||':start-run'
          and c.command_kind='workflow.start-run' and c.completed_at is not null
          where a.project_id=$1 and a.actor_id=$2 and a.session_id=$3 and a.turn_id=any($4::uuid[])
          and a.receipt is null order by a.turn_id,position`,
          [...args, interrupted.map(({ body }) => body.id)],
        );
        const turns = new Map(interrupted.map(({ body }) => [body.id, body]));
        for (const { turn_id, position, ref } of pending.rows) {
          const body = turns.get(turn_id)!;
          if (!ref) (body.unconfirmedItems ??= []).push(position);
          else
            body.actions.push({
              label: "查看第 " + position + " 项工作",
              work: { kind: "run", ref },
            });
        }
      }
      return {
        session,
        turns: rows
          .slice(0, pageSize)
          .reverse()
          .map((r) => r.body),
        more: rows.length > pageSize,
      };
    },
    async create(scope, info) {
      await pool.query(
        "insert into business.assistant_sessions(project_id,actor_id,id,info) values($1,$2,$3,$4) on conflict do nothing",
        [...owner(scope), info.id, info],
      );
      const session = (await this.get(scope, info.id))?.session;
      if (
        !session ||
        !isDeepStrictEqual(session.runRef, info.runRef) ||
        session.workKind !== info.workKind
      )
        throw new Error("SESSION_CONFLICT");
      return session;
    },
    async end(scope, id, version) {
      const r = await pool.query(
        "update business.assistant_sessions set ended=true,updated_at=now() where " +
          whereSession +
          " and version=$4 and not exists(select 1 from business.assistant_turns where " +
          whereOwner +
          " and session_id=$3 and version=$4 and body->>'state' in ('running','waiting'))",
        [...owner(scope), id, version],
      );
      if (!r.rowCount) throw new Error("SESSION_CONFLICT");
    },
    async begin(scope, id, version, message) {
      const client = await pool.connect();
      const args = [...owner(scope), id];
      try {
        await client.query("begin");
        const session = (
          await client.query(
            "select version,ended from business.assistant_sessions where " +
              whereSession +
              " for update",
            args,
          )
        ).rows[0];
        const prior: AssistantStoredTurn | undefined = (
          await client.query("select body from business.assistant_turns where " + whereTurn, [
            ...args,
            message.id,
          ])
        ).rows[0]?.body;
        if (prior) {
          if (
            prior.text !== message.text ||
            prior.selectionDigest !== message.selectionDigest ||
            prior.version !== version + 1 ||
            !isDeepStrictEqual(prior.unit, message.unit)
          )
            throw new Error("SESSION_CONFLICT");
          await client.query("commit");
          return { turn: prior, replay: true };
        }
        if (!session || session.ended || session.version !== version)
          throw new Error("SESSION_CONFLICT");
        const turn: AssistantStoredTurn = {
          ...message,
          version: version + 1,
          createdAt: new Date().toISOString(),
          state: "running",
          answer: "",
          checks: [],
          modelRefs: [],
          actions: [],
          sources: [],
        };
        await client
          .query(
            "insert into business.assistant_turns select $1,$2,$3,$4,$5,$6 where not exists(select 1 from business.assistant_turns where " +
              whereOwner +
              " and session_id=$3 and version=$5::integer-1 and body->>'state' in ('waiting','running')) returning id",
            [...args, message.id, turn.version, turn],
          )
          .then((r) => {
            if (!r.rowCount) throw new Error("SESSION_CONFLICT");
          });
        await client.query(
          "update business.assistant_sessions set updated_at=now(),version=version+1 where " +
            whereSession,
          args,
        );
        await client.query("commit");
        return { turn, replay: false };
      } catch (error) {
        await client.query("rollback");
        throw error;
      } finally {
        client.release();
      }
    },
    async update(scope, id, turnId, patch) {
      const r = await pool.query(
        "update business.assistant_turns set body=body||$5::jsonb where " +
          whereTurn +
          " and body->>'state' in ('waiting','running')",
        [...owner(scope), id, turnId, patch],
      );
      if (!r.rowCount) throw new Error("SESSION_CONFLICT");
    },
    async action(scope, id, turnId, item) {
      const args = [...owner(scope), id, turnId, item.commandId];
      if (item.receipt === undefined) {
        await pool.query(
          "insert into business.assistant_actions(project_id,actor_id,session_id,turn_id,command_id,branch,target) values ($1,$2,$3,$4,$5,$6,$7)",
          [...args, item.branch, item.target],
        );
      } else {
        const r = await pool.query(
          `with recorded as (
            update business.assistant_actions set receipt=$6
            where ${whereOwner} and session_id=$3 and turn_id=$4 and command_id=$5
              and branch=$7 and target=$8::jsonb and receipt is null
            returning turn_id
          )
          update business.assistant_turns set body=jsonb_set(body,'{actions}',body->'actions'||jsonb_build_array($9::jsonb))
          where ${whereTurn} and id in (select turn_id from recorded)`,
          [...args, item.receipt, item.branch, item.target, item.link],
        );
        if (!r.rowCount) throw new Error("SESSION_CONFLICT");
      }
    },
  };
}
