import { sql, type Kysely } from "kysely";
export async function up(db: Kysely<unknown>) {
  await sql`
 create table business.assistant_sessions(
 project_id text not null,actor_id text not null,id uuid not null,
 info jsonb not null,updated_at timestamptz not null default now(),version integer not null default 0,
 ended boolean not null default false,primary key(project_id,actor_id,id));
 create unique index assistant_run on business.assistant_sessions(project_id,actor_id,(info->'runRef'));
 create index assistant_recent on business.assistant_sessions(project_id,actor_id,updated_at desc,id desc);
 create table business.assistant_turns(
 project_id text not null,actor_id text not null,session_id uuid not null,id uuid not null,
 version integer not null,body jsonb not null,primary key(project_id,actor_id,session_id,id),
 unique(project_id,actor_id,session_id,version),foreign key(project_id,actor_id,session_id) references business.assistant_sessions);
 create table business.assistant_actions(
 project_id text not null,actor_id text not null,session_id uuid not null,turn_id uuid not null,
 command_id text primary key,branch text not null,target jsonb not null,receipt jsonb,created_at timestamptz not null default now(),
 foreign key(project_id,actor_id,session_id,turn_id) references business.assistant_turns);
 create table business.assistant_permits(
 instance text not null,id uuid primary key,dialog boolean not null,queued_at timestamptz not null default clock_timestamp(),active boolean not null default false,expires_at timestamptz not null);
 grant select,insert,update on business.assistant_sessions,business.assistant_turns to riskflow_app;
 grant select,insert,update(receipt) on business.assistant_actions to riskflow_app;
 grant select,insert,update,delete on business.assistant_permits to riskflow_app;
 `.execute(db);
}
export async function down(db: Kysely<unknown>) {
  await sql`drop table business.assistant_permits,business.assistant_actions,business.assistant_turns,business.assistant_sessions`.execute(
    db,
  );
}
