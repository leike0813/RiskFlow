import { sql, type Kysely } from "kysely";
export async function up(db: Kysely<unknown>) {
  await sql`
 drop index if exists business.assistant_run;
 create index if not exists command_receipts_start_run_directory_idx
 on business.command_receipts(project_id,created_at desc,command_id desc)
 where command_kind='workflow.start-run' and completed_at is not null;
 create index if not exists command_receipts_start_run_root_idx
 on business.command_receipts(project_id,(result_ref->'reference'))
 where command_kind='workflow.start-run' and completed_at is not null;
 create index if not exists agent_tasks_directory_idx
 on business.agent_tasks(project_id,created_at,agent_task_id);
 create index if not exists agent_tasks_parent_run_ref_idx
 on business.agent_tasks(project_id,(parent_run_ref->'reference'));
 update business.assistant_sessions s
 set info=info||'{"workKind":"standalone"}'
 where not (info ? 'workKind') and info ? 'runRef'
 and exists(select 1 from business.agent_tasks t
  where t.project_id=s.project_id and t.envelope->>'actorId'=s.actor_id
  and t.parent_run_ref->'reference'=s.info->'runRef'
  and t.task_type in ('data-cleaning','source-ingestion','knowledge-authoring','rule-fact-extraction','project-rule-compilation'));
 create unique index if not exists assistant_work
 on business.assistant_sessions(project_id,actor_id,coalesce(info->>'workKind','run'),(info->'runRef'));
 `.execute(db);
}
export async function down(db: Kysely<unknown>) {
  // 先恢复旧唯一键：同引用跨类别已并存时创建失败，事务保留 000082 索引和全部会话。
  await sql`
 create unique index if not exists assistant_run on business.assistant_sessions(project_id,actor_id,(info->'runRef'));
 drop index if exists business.assistant_work;
 drop index if exists business.command_receipts_start_run_directory_idx;
 drop index if exists business.command_receipts_start_run_root_idx;
 drop index if exists business.agent_tasks_directory_idx;
 drop index if exists business.agent_tasks_parent_run_ref_idx;
 `.execute(db);
}
