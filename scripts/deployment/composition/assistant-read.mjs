import { standaloneTaskTypes } from "../../../packages/contracts/dist/assistant.js";
import { mapAgentInternalStatus } from "../../../packages/core/dist/agent-runtime/index.js";
import { identificationRunIdentityFor } from "../../../apps/worker/dist/identification/graph/index.js";
export function assistantStarts(pool) {
  return {
    async assistantAssessmentInput(project, actor, ref, unit) {
      const {
        businessSpatialScopeRef: { reference: scope },
        engineeringProcessRef: { reference: process },
      } = unit;
      const {
        rows: [row],
      } = await pool.query(
        `select p.applicability_snapshot_ref from business.assessment_preparation_snapshots p
         join business.evaluation_unit_placements u on u.project_id=p.project_id
           and u.fact_kind='assessment-preparation-snapshot' and u.fact_entity_id=p.snapshot_id and u.fact_version_id=p.version_id
         where p.project_id=$1 and p.actor_ref=$2 and p.snapshot_id=$3 and p.version_id=$4
           and p.entry_mode='assess' and p.causal_run_ref is null and p.previous_assessment_record_ref is null
           and u.business_spatial_scope_entity_id=$5 and u.business_spatial_scope_version_id=$6
           and u.engineering_process_entity_id=$7 and u.engineering_process_version_id=$8`,
        [
          project,
          actor,
          ref.entityId,
          ref.versionId,
          scope.entityId,
          scope.versionId,
          process.entityId,
          process.versionId,
        ],
      );
      return row?.applicability_snapshot_ref.reference;
    },
    async assistantStartedRun(project, actor, id) {
      const {
        rows: [row],
      } = await pool.query(
        "select result_ref from business.command_receipts where project_id=$1 and actor_ref=$2 and command_id=$3 and command_kind='workflow.start-run'",
        [project, actor, id + ":start-run"],
      );
      return row?.result_ref.reference;
    },
  };
}
export function identificationFor({ runtime, config }) {
  return async (projectId, commandId, reference) => {
    const graphVersion = config.projectBindings.find((b) => b.projectId === projectId)
      ?.graphVersions.identification;
    if (!graphVersion) return;
    const {
      rows: [row],
    } = await runtime.pool.query(
      "select result_ref from business.command_receipts where project_id=$1 and command_id=$2 and command_kind='risk-identification.start-unit'",
      [projectId, commandId],
    );
    if (!row) return;
    const { runRef } = identificationRunIdentityFor({
      projectId,
      parentRiskFlowRunRef: { kind: "workflow-run", reference },
      preparationSnapshotRef: row.result_ref,
      graphVersion,
    });
    const {
      rows: [child],
    } = await runtime.pool.query(
      "select result_ref from business.command_receipts where project_id=$1 and run_id=$2 and command_kind='identification-graph.start' limit 1",
      [projectId, runRef.reference.entityId],
    );
    return child?.result_ref.reference;
  };
}
// 反馈分段没有初评准备快照。根运行的等待事实直接登记了精确校准任务。
const calibrationRoot = `select c.result_ref->'reference' from business.workflow_graph_results w
 join business.command_receipts c on c.project_id=w.project_id and c.run_id=w.run_id and c.command_kind='workflow.start-run'
 where a.task_type='calibration-suggestion' and w.project_id=a.project_id
 and w.entry_mode='record-response-feedback' and w.result_kind='waiting'
 and w.waiting_ref->'agentTaskRef'=a.agent_task_ref`;

export function createAssistantRunReader(pool) {
  return async (projectId, taskRef, parent, actorId) => {
    const {
      rows: [row],
    } = await pool.query(
      `
 select a.task_type,
 coalesce(
 (${calibrationRoot} limit 1),
 (select p.causal_run_ref->'reference' from business.workflow_graph_results g
 join business.assessment_preparation_snapshots p on p.project_id=g.project_id
 and p.snapshot_id=g.entry_identity->>'entityId' and p.version_id=g.entry_identity->>'versionId'
 join business.command_receipts c on c.project_id=g.project_id and c.run_id=g.run_id
 where g.project_id=a.project_id and g.run_id=$4 and g.result_kind='entry-snapshot'
 and c.command_kind='assessment-graph.start' and c.result_ref->'reference'=$5::jsonb),
 (select i.parent_run_ref->'reference' from business.identification_graph_results i
 where i.project_id=a.project_id and i.run_id=$4 and i.parent_run_ref is not null limit 1)) as root,
 case a.task_type
 when 'source-ingestion' then exists(select 1 from business.source_ingestion_workspaces s where s.project_id=a.project_id and s.agent_task_ref=a.agent_task_ref and s.status='confirmed')
 when 'data-cleaning' then exists(select 1 from business.data_cleaning_results d where d.project_id=a.project_id and d.agent_task_ref=a.agent_task_ref)
 else false end as finished,
 (select jsonb_build_object('ref',k.result_revision_ref,'at',r.recorded_at)
   from business.identification_knowledge_authoring_attempts k
   join business.knowledge_revisions r on r.project_id=k.project_id
    and r.revision_id=k.result_revision_ref->'reference'->>'entityId'
    and r.version_id=k.result_revision_ref->'reference'->>'versionId'
   where a.task_type='knowledge-authoring' and k.project_id=a.project_id
    and k.agent_task_ref=a.agent_task_ref and k.stage='completed') as revision,
 (select jsonb_build_object('sessionId',r.session_id,'draftRef',r.revision_record->'reference','at',r.recorded_at)
   from business.rule_compilation_revisions r
   where a.task_type='project-rule-compilation' and r.project_id=a.project_id
    and r.revision_record->'agentTaskRef'=a.agent_task_ref
    and r.workflow_run_ref=a.parent_run_ref and r.status='ready') as draft
 from business.agent_tasks a where a.project_id=$1 and a.agent_task_id=$2 and a.version_id=$3 and a.parent_run_ref->'reference'=$5::jsonb`,
      [projectId, taskRef.entityId, taskRef.versionId, parent.entityId, parent],
    );
    if (!row) throw new Error("TASK_UNAVAILABLE");
    const runRef = row.root ?? parent;
    if (!row.root)
      return {
        runRef,
        terminal: row.finished || !!row.draft || !!row.revision,
        ...(row.revision ? { revision: row.revision } : {}),
        draft: row.draft ?? undefined,
      };
    const run = await pool.query(
      `select 1 from business.workflow_graph_results g
 join business.command_receipts c on c.project_id=g.project_id and c.run_id=g.run_id
 where g.project_id=$1 and g.run_id=$2 and g.result_kind='run-result' and c.command_kind='workflow.start-run'
 and c.result_ref->'reference'=$3::jsonb
 and ($4::text is null or exists(select 1 from business.workflow_graph_results r
 where r.project_id=g.project_id and r.run_id=$4 and r.result_kind='run-result')) limit 1`,
      [
        projectId,
        runRef.entityId,
        runRef,
        ["assessment-scoring", "response-recommendation", "calibration-suggestion"].includes(
          row.task_type,
        )
          ? parent.entityId
          : null,
      ],
    );
    // 仅投影已核实根运行的活动，不把其它任务的输入或产物带入会话。
    return {
      runRef,
      terminal: run.rowCount === 1,
      ...(await readRunSteps(pool, projectId, runRef, actorId)),
    };
  };
}

// 评估子运行终止时，父图只写汇总阶段状态。正常进入汇总时同版本还有阶段结果。
const assessmentFailure = `(g.result_kind='run-state' and g.stage='result-summary'
  and not exists(select 1 from business.workflow_graph_results sibling
    where sibling.project_id=g.project_id and sibling.run_id=g.run_id
    and sibling.run_version_id=g.run_version_id and sibling.result_kind<>'run-state'))`;

async function readRunSteps(pool, projectId, runRef, actorId, cursor, owner) {
  const events = await pool.query(
    `select result_id,result_version_id,recorded_at::text as boundary,case when route_kind='human-decision-committed' then 'response'
        when route_kind='risk-record-accepted' then 'accepted'
        when route_kind='assessment-sub-run' then 'resume'
        when result_kind='entry-snapshot' then 'start'
        when result_kind='waiting' then 'wait'
        when result_kind='run-result' then 'finish'
        when result_kind in ('workflow-error','run-state') then 'failure'
        else 'step' end as kind, stage, recorded_at, actor_ref, waiting_ref->>'kind' as waiting_kind,
        waiting_ref->'approvalSubmissionRef'->'reference' as approval
       from business.workflow_graph_results g where project_id=$1 and run_id=$2
       and (${assessmentFailure} or result_kind in ('entry-snapshot','stage-result','waiting','run-result','workflow-error') or route_kind in ('human-decision-committed','risk-record-accepted','assessment-sub-run'))
       and ($3::timestamptz is null or (recorded_at,result_id,result_version_id)<($3,$4,$5))
       order by recorded_at desc,result_id desc,result_version_id desc limit 65`,
    [projectId, runRef.entityId, cursor?.at, cursor?.key, cursor?.version],
  );
  const last = events.rows[63];
  return {
    ...(events.rows.length > 64 && owner
      ? {
          nextCursor: Buffer.from(
            JSON.stringify({
              owner,
              at: last.boundary,
              key: last.result_id,
              version: last.result_version_id,
            }),
          ).toString("base64url"),
        }
      : {}),
    approval: events.rows[0]?.approval ?? undefined,
    steps: events.rows
      .slice(0, 64)
      .reverse()
      .filter(
        (e, i, rows) =>
          e.kind !== "wait" ||
          rows[i - 1]?.kind !== "wait" ||
          e.stage !== rows[i - 1]?.stage ||
          e.waiting_kind !== rows[i - 1]?.waiting_kind,
      )
      .map(
        ({ result_id, result_version_id, kind, stage, recorded_at, actor_ref, waiting_kind }) => ({
          id: JSON.stringify([result_id, result_version_id]),
          origin: kind === "response" ? "user" : "system",
          kind,
          ...(kind === "failure" && stage === "result-summary"
            ? { summary: "评估已终止，未能完成本次运行" }
            : {}),
          ...(waiting_kind ? { waitingKind: waiting_kind } : {}),
          ...(kind === "start" || kind === "response" ? { mine: actor_ref === actorId } : {}),
          ...(stage ? { stage } : {}),
          at: new Date(recorded_at).toISOString(),
        }),
      ),
  };
}

// 同一工作可能有多条命令收据。按首次受理分页，状态变化不移动边界。
const workTitles = {
  "identify-and-assess": "风险识别与评估",
  assess: "风险评估",
  reassess: "风险重评",
  "forecast-response": "处置效果预测",
  "record-response-feedback": "处置反馈",
  "data-cleaning": "数据清洗",
  "source-ingestion": "资料解析",
  "project-rule-compilation": "工程规则编制",
  "knowledge-authoring": "知识编制",
};
const directorySql = `
with candidates as (
 (select 'run' as kind,c.created_at,c.command_id as key,c.result_ref->'reference' as ref,
  null::jsonb as task_ref,null::text as task_type,null::text as status
  from business.command_receipts c
  where c.project_id=$1 and c.command_kind='workflow.start-run' and c.completed_at is not null
    and (c.actor_ref=$8 or exists(select 1 from business.workflow_graph_results auth where auth.project_id=c.project_id and auth.run_id=c.run_id and auth.authorization_scope_digest=$9))
    and ($2::jsonb is null or c.result_ref->'reference'=$2)
    and (c.created_at,'run'::text,c.command_id)<($3::timestamptz,$4,$5)
    and not exists(select 1 from business.command_receipts prior
      where prior.project_id=c.project_id and prior.command_kind='workflow.start-run'
        and prior.completed_at is not null and prior.result_ref->'reference'=c.result_ref->'reference'
        and (prior.created_at,prior.command_id)<(c.created_at,c.command_id))
  order by c.created_at desc,c.command_id desc limit 64)
 union all
 (select 'standalone',a.created_at,a.agent_task_id,a.parent_run_ref->'reference',
     a.agent_task_ref->'reference',a.task_type,
     case when a.task_type='source-ingestion' and a.status='completed' and not exists(
       select 1 from business.source_ingestion_workspaces s where s.project_id=a.project_id
        and s.agent_task_ref=a.agent_task_ref and s.status='confirmed') then 'waiting-user-confirmation' else a.status end
  from business.agent_tasks a where a.project_id=$1 and a.task_type=any($6::text[])
    and a.envelope->>'actorId'=$8
    and ($2::jsonb is null or a.parent_run_ref->'reference'=$2)
    and (a.created_at,'standalone'::text,a.agent_task_id)<($3::timestamptz,$4,$5)
    and not exists(select 1 from business.agent_tasks prior where prior.project_id=a.project_id
      and prior.parent_run_ref->'reference'=a.parent_run_ref->'reference'
      and (prior.created_at,prior.agent_task_id)<(a.created_at,a.agent_task_id))
  order by a.created_at desc,a.agent_task_id desc limit 64)
), page as (select * from candidates order by created_at desc,kind desc,key desc limit 64)
select p.*,placement.scope,p.created_at::text as boundary,g.entry_mode,g.stage,g.result_kind,g.waiting_ref->>'kind' as waiting_kind,
  case when $7::jsonb is null then true else exists(
   select 1 from business.evaluation_unit_placements u where u.project_id=$1
    and u.fact_kind='workflow-run' and u.fact_entity_id=p.ref->>'entityId' and u.fact_version_id=p.ref->>'versionId'
    and u.business_spatial_scope_entity_id=$7->'businessSpatialScopeRef'->'reference'->>'entityId'
    and u.business_spatial_scope_version_id=$7->'businessSpatialScopeRef'->'reference'->>'versionId'
    and u.engineering_process_entity_id=$7->'engineeringProcessRef'->'reference'->>'entityId'
    and u.engineering_process_version_id=$7->'engineeringProcessRef'->'reference'->>'versionId') end as in_unit
from page p left join lateral (
 select entry_mode,stage,result_kind,waiting_ref from business.workflow_graph_results g
 where project_id=$1 and run_id=p.ref->>'entityId' and (${assessmentFailure} or result_kind in ('run-result','waiting','stage-result','entry-snapshot','workflow-error','route-decision'))
 order by recorded_at desc,case result_kind when 'run-result' then 4 when 'waiting' then 3 when 'stage-result' then 2 else 1 end desc,result_id desc limit 1
) g on p.kind='run'
left join lateral (
 select s.name || ' · ' || e.name as scope
 from business.evaluation_unit_placements u
 join business.engineering_spatial_segment_revisions s on s.project_id=u.project_id
  and s.scope_id=u.business_spatial_scope_entity_id and s.revision_no::text=u.business_spatial_scope_version_id
 join business.engineering_process_revisions e on e.project_id=u.project_id
  and e.process_id=u.engineering_process_entity_id and e.revision_id=u.engineering_process_version_id
 where u.project_id=$1 and u.fact_kind='workflow-run'
  and u.fact_entity_id=p.ref->>'entityId' and u.fact_version_id=p.ref->>'versionId'
  and exists (select 1 from business.workflow_graph_results auth where auth.project_id=$1
    and auth.run_id=u.fact_entity_id and auth.authorization_scope_digest=$9)
 limit 1
) placement on p.kind='run' order by p.created_at desc,p.kind desc,p.key desc`;

function workItem(row) {
  const status =
    row.kind === "run"
      ? ({
          "run-state": "failed",
          "run-result": "completed",
          waiting: "waiting",
          "workflow-error": "unknown",
        }[row.result_kind] ?? (row.result_kind ? "running" : "unknown"))
      : row.status === "retryable-failure" || row.status === "pending"
        ? "running"
        : mapAgentInternalStatus(row.status);
  return {
    work: { kind: row.kind, ref: row.ref },
    title: workTitles[row.task_type ?? row.entry_mode] ?? "工程工作",
    status,
    startedAt: row.created_at.toISOString(),
    ...(row.scope ? { scope: row.scope } : {}),
    ...(row.task_ref ? { taskRef: row.task_ref } : {}),
    ...(row.stage ? { stage: row.stage } : {}),
    ...(row.waiting_kind ? { waitingKind: row.waiting_kind } : {}),
  };
}

export function createAssistantDirectory(pool) {
  return async (projectId, actorId, request, scopeDigest) => {
    const { work, unit, status, query, before } = request;
    const owner = JSON.stringify([projectId, actorId, unit, status, query, work]);
    const cursor = before ? JSON.parse(Buffer.from(before, "base64url").toString()) : undefined;
    if (cursor && cursor.owner !== owner) throw new Error("INVALID_CURSOR");
    const { rows } = await pool.query(directorySql, [
      projectId,
      work?.ref,
      work ? "infinity" : (cursor?.at ?? "infinity"),
      work ? "" : (cursor?.kind ?? ""),
      work ? "" : (cursor?.key ?? ""),
      standaloneTaskTypes,
      unit,
      actorId,
      scopeDigest,
    ]);
    if (work) {
      const row = rows.find((row) => row.kind === work.kind);
      if (!row) return { items: [] };
      const taskPage = cursor?.kind === "tasks";
      const { rows: tasks } =
        cursor && !taskPage
          ? { rows: [] }
          : await pool.query(
              `select a.created_at::text as boundary,a.agent_task_id as key,
 case when a.task_type='rule-fact-extraction' and a.status in ('waiting-user-confirmation','completed') then a.agent_task_ref end as "factTask",
 a.agent_task_ref->'reference' as "taskRef",a.task_type as "taskType",a.status,a.created_at as at
from business.agent_tasks a where a.project_id=$1 and (
 a.parent_run_ref->'reference'=$2::jsonb or ($3='run' and (
 exists (${calibrationRoot} and c.result_ref->'reference'=$2) or
 exists (select 1 from business.identification_graph_results i
 join business.command_receipts c on c.project_id=i.project_id and c.run_id=i.run_id and c.command_kind='identification-graph.start'
 where i.project_id=a.project_id and i.run_id=a.parent_run_ref->'reference'->>'entityId'
 and c.result_ref=a.parent_run_ref and i.parent_run_ref->'reference'=$2)
 or exists (select 1 from business.workflow_graph_results g
 join business.assessment_preparation_snapshots p on p.project_id=g.project_id and p.snapshot_id=g.entry_identity->>'entityId' and p.version_id=g.entry_identity->>'versionId'
 join business.command_receipts c on c.project_id=g.project_id and c.run_id=g.run_id and c.command_kind='assessment-graph.start'
 where g.project_id=a.project_id and g.run_id=a.parent_run_ref->'reference'->>'entityId'
 and g.result_kind='entry-snapshot' and c.result_ref=a.parent_run_ref and p.causal_run_ref->'reference'=$2))))
and ($4::timestamptz is null or (a.created_at,a.agent_task_id)>($4,$5))
order by a.created_at,a.agent_task_id limit 65`,
              [projectId, work.ref, work.kind, cursor?.at, cursor?.key],
            );
      const last = tasks[63];
      const nextTaskCursor =
        tasks.length > 64
          ? Buffer.from(
              JSON.stringify({
                owner,
                kind: "tasks",
                at: last.boundary,
                key: last.key,
              }),
            ).toString("base64url")
          : undefined;
      const taskItems = tasks.slice(0, 64).map(({ taskRef, taskType, status, at }) => ({
        taskRef,
        taskType,
        status: mapAgentInternalStatus(status),
        at: at.toISOString(),
      }));
      const factTask = tasks.slice(0, 64).findLast((t) => t.factTask)?.factTask;
      const page = { items: [workItem(row)], tasks: taskItems, nextTaskCursor, factTask };
      if (taskPage) return page;
      const timeline =
        work.kind === "run"
          ? await readRunSteps(pool, projectId, work.ref, actorId, cursor, owner)
          : { steps: [] };
      if (
        !cursor &&
        work.kind === "run" &&
        ["assess", "reassess", "identify-and-assess"].includes(row.entry_mode)
      ) {
        const records = await pool.query(
          `select p.risk_input_ref as risk, c.result_ref->'reference' as child,
            coalesce(r.recorded_at,(select max(done.recorded_at) from business.workflow_graph_results done
              where done.project_id=g.project_id and done.run_id=g.run_id and done.result_kind='run-result')) as at,
            case when r.record_id is not null then jsonb_build_object('entityId',r.record_id,'versionId',r.version_id) end as record
          from business.assessment_preparation_snapshots p
          left join business.workflow_graph_results g on g.project_id=p.project_id
           and g.result_kind='entry-snapshot' and g.entry_identity->>'entityId'=p.snapshot_id
           and g.entry_identity->>'versionId'=p.version_id
          left join business.command_receipts c on c.project_id=p.project_id
           and c.run_id=g.run_id and c.command_kind='assessment-graph.start'
          left join business.assessment_input_snapshots i on i.project_id=p.project_id
           and i.preparation_snapshot_id=p.snapshot_id and i.preparation_snapshot_version_id=p.version_id
          left join business.risk_assessment_records r on r.project_id=i.project_id
           and r.input_snapshot_id=i.input_snapshot_id and r.input_snapshot_version_id=i.version_id
          where p.project_id=$1 and p.causal_run_ref->'reference'=$2
          order by p.recorded_at,p.snapshot_id,p.version_id limit 5`,
          [projectId, work.ref],
        );
        timeline.assessmentRefs = records.rows;
      }
      if (!cursor && work.kind === "run" && row.entry_mode === "identify-and-assess") {
        const children = await pool.query(
          `select jsonb_build_object('entityId',child.run_id,'versionId',state.run_version_id) as ref
          from (select distinct run_id from business.identification_graph_results
           where project_id=$1 and parent_run_ref->'reference'=$2 limit 2) child
          cross join lateral (select run_version_id from business.identification_graph_results
           where project_id=$1 and run_id=child.run_id and result_kind='run-state'
           order by persisted_at desc,run_version_id desc limit 1) state`,
          [projectId, work.ref],
        );
        if (children.rows.length === 1) timeline.identificationRef = children.rows[0].ref;
      }
      if (!cursor) {
        const activity = await taskActivity(pool, taskItems, projectId);
        timeline.steps = [...timeline.steps, ...activity].sort((a, b) => a.at.localeCompare(b.at));
      }
      return { ...page, ...timeline };
    }
    const items = [];
    for (const [index, row] of rows.entries()) {
      const item = workItem(row);
      if (
        row.in_unit &&
        (!work || row.kind === work.kind) &&
        (!status || item.status === status) &&
        (!query || item.title.includes(query) || item.scope?.includes(query))
      )
        items.push(item);
      if (items.length === 20 || index === 63) {
        const nextCursor = Buffer.from(
          JSON.stringify({ owner, at: row.boundary, kind: row.kind, key: row.key }),
        ).toString("base64url");
        return { items, nextCursor };
      }
    }
    return { items };
  };
}
async function taskActivity(pool, tasks, projectId) {
  if (!tasks.length) return [];
  const { rows } = await pool.query(
    `
    with selected as (
      select agent_task_id,agent_task_ref,version_id,result_ref,project_id
      from business.agent_tasks where project_id=$2 and agent_task_id=any($1::text[])
    ), outcomes as (
      select a.agent_task_id,d.created_at as at,
        concat('清洗输入 ',jsonb_array_length(d.result_payload->'inputs'),' 项，排除 ',
          jsonb_array_length(d.result_payload->'exclusions'),' 项',
          case when d.overall_availability='available' then '，结果可用' end) as summary
      from selected a join business.data_cleaning_results d
        on d.project_id=a.project_id and d.agent_task_ref=a.agent_task_ref
      union all
      select a.agent_task_id,s.updated_at,
        case when s.status='confirmed' then '资料接入已确认' else '等待核对资料接入方案' end
      from selected a join business.source_ingestion_workspaces s
        on s.project_id=a.project_id and s.agent_task_ref=a.agent_task_ref
      where s.status in ('confirmed','review')
      union all
      select a.agent_task_id,r.recorded_at,
        concat('关联 ',jsonb_array_length(r.candidate_payload->'matchedWarningRefs'),
          ' 条预警，已排序 ',jsonb_array_length(r.candidate_payload->'selections'),' 项候选措施')
      from selected a join business.recommendation_candidates r
        on r.project_id=a.project_id and r.agent_task_id=a.agent_task_id
        and r.agent_result_id=a.result_ref->'reference'->>'entityId'
        and r.agent_result_version_id=a.result_ref->'reference'->>'versionId'
      union all
      select a.agent_task_id,c.recorded_at,'校准建议已送审'
      from selected a join business.calibration_suggestions c
        on c.project_id=a.project_id and c.agent_task_id=a.agent_task_id and c.agent_task_version_id=a.version_id
      where c.approval_submission_id is not null or c.review_task_id is not null
    )
    select agent_task_id,action_id as id,action_type as type,status,recorded_at as at,
      usage->>'inputTokens' as input,usage->>'outputTokens' as output,null as version,null as summary
    from business.agent_task_actions
    where agent_task_id=any($1::text[]) and action_type in ('model-invocation','domain-tool')
    union all
    select agent_task_id, candidate_version::text,'candidate',disposition,created_at,
      null,null,candidate_version,
      case when disposition='rejected' then case validation->'items'->0->>'reasonCode'
        when 'coverage-clause-mismatch' then '条款与覆盖范围不一致'
        when 'invalid-supplement-clause' then '补充条款无效'
        when 'classification-coverage' then '资料分类覆盖不完整'
        when 'source-position-invalid' then '原文定位无效' end
      when jsonb_array_length(validation->'items')>0 then
        concat('核对 ',jsonb_array_length(validation->'items'),' 项') end
    from business.agent_task_candidates where agent_task_id=any($1::text[])
    union all
    select agent_task_id,'result','result',null,at,null,null,null,summary from outcomes
    order by at desc,id desc limit 64`,
    [tasks.map((t) => t.taskRef.entityId), projectId],
  );
  return rows.map(
    ({ agent_task_id, id, type, status, at, input, output, version, summary: detail }) => {
      const task = tasks.find((t) => t.taskRef.entityId === agent_task_id);
      const candidate = type === "candidate";
      const model = type === "model-invocation";
      const action = model ? "模型请求" : "业务工具";
      const state =
        { completed: "完成", failed: "失败", running: "执行中", cancelled: "取消" }[status] ??
        "尚无最终结果";
      const summary =
        type === "result"
          ? detail
          : candidate
            ? "第 " +
              version +
              " 版候选" +
              (status === "rejected"
                ? "未通过校验"
                : status === "completed"
                  ? "已完成校验"
                  : "待核对") +
              (detail ? " · " + detail : "")
            : action + " · " + state;
      return {
        id: JSON.stringify([agent_task_id, type, id]),
        kind: "step",
        at: at.toISOString(),
        origin: candidate || type === "result" ? "system" : model ? "model" : "tool",
        taskRef: task.taskRef,
        summary,
        ...(model && input && output && Number(input) + Number(output) > 0
          ? { tokens: Number(input) + Number(output) }
          : {}),
      };
    },
  );
}
