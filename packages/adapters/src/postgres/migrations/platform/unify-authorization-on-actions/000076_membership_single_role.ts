import { sql, type Kysely } from "kysely";

/**
 * change 02（design D-07）：存量成员修订迁移到单工程角色。
 *
 * - 迁移对象是「当前成员修订」：即 `business.project_memberships.current_revision_id` 指向的修订。
 * - 含 `project-risk-manager` 映射为 `project-administrator`；否则含 `reviewer`／`field-responder`／
 *   `business-viewer` 任一映射为 `operator`；混合 `system-administrator` 时丢弃该历史角色名
 *   （系统级授予独立存于账号行）。
 * - 仅含 `system-administrator` 的当前修订不改写：历史角色名在新平表下仍返回空动作集。
 * - 历史修订原样保留：只追加 `revision_no + 1` 的新修订并复制空间范围关联。
 * - 幂等：当前修订已含新角色名时不再追加；新修订与审计事件的标识由原修订标识派生，重复执行不产生新行。
 */

const legacyRoles = [
  "system-administrator",
  "project-risk-manager",
  "reviewer",
  "field-responder",
  "business-viewer",
] as const;
const currentRoles = ["project-administrator", "operator"] as const;
const allRoles = [...legacyRoles, ...currentRoles] as const;

/** 待迁移的当前成员修订及其目标角色；当前修订已含新角色名或不含工程角色时为空。 */
const pendingRevisions = sql`
  WITH current_revisions AS (
    SELECT membership.membership_id,
           membership.project_id,
           membership.account_id,
           membership.current_revision_id AS revision_id,
           revision.revision_no,
           revision.status
    FROM business.project_memberships AS membership
    JOIN business.project_membership_revisions AS revision
      ON revision.revision_id = membership.current_revision_id
     AND revision.membership_id = membership.membership_id
  ),
  role_sets AS (
    SELECT current.membership_id,
           current.project_id,
           current.account_id,
           current.revision_id,
           current.revision_no,
           current.status,
           bool_or(role.role = 'project-risk-manager') AS has_manager,
           bool_or(role.role IN ('reviewer', 'field-responder', 'business-viewer')) AS has_operator,
           bool_or(role.role IN ('project-administrator', 'operator')) AS already_migrated
    FROM current_revisions AS current
    JOIN business.project_membership_revision_roles AS role
      ON role.revision_id = current.revision_id
    GROUP BY current.membership_id,
             current.project_id,
             current.account_id,
             current.revision_id,
             current.revision_no,
             current.status
  )
  SELECT membership_id,
         project_id,
         account_id,
         revision_id,
         revision_no,
         status,
         CASE WHEN has_manager THEN 'project-administrator' ELSE 'operator' END AS role
  FROM role_sets
  WHERE NOT already_migrated AND (has_manager OR has_operator)
`;

export async function up(db: Kysely<unknown>): Promise<void> {
  // 角色 CHECK 先扩展到「旧五名 + 新两名」，后续写入新角色名才不会失败。
  await sql`ALTER TABLE business.project_membership_revision_roles
    DROP CONSTRAINT IF EXISTS project_membership_revision_roles_role_ck`.execute(db);
  await sql`ALTER TABLE business.project_membership_revision_roles
    ADD CONSTRAINT project_membership_revision_roles_role_ck
    CHECK (role IN (${sql.join(allRoles.map((role) => sql.lit(role)))}))`.execute(db);

  // 一个修订至多一个工程角色；历史行只有旧角色名，不受本索引约束。
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS project_membership_revision_single_role_idx
    ON business.project_membership_revision_roles (revision_id)
    WHERE role IN ('project-administrator', 'operator')`.execute(db);

  await sql`
    INSERT INTO business.project_membership_revisions
      (revision_id, membership_id, project_id, account_id, revision_no, status,
       previous_revision_id, created_at, recorded_by)
    SELECT revision_id || ':access-policy-v8', membership_id, project_id, account_id,
           revision_no + 1, status, revision_id, clock_timestamp(), 'access-policy-migration'
    FROM (${pendingRevisions}) AS pending
    ON CONFLICT (revision_id) DO NOTHING
  `.execute(db);

  await sql`
    INSERT INTO business.project_membership_revision_roles (revision_id, role)
    SELECT revision_id || ':access-policy-v8', role
    FROM (${pendingRevisions}) AS pending
    ON CONFLICT (revision_id, role) DO NOTHING
  `.execute(db);

  await sql`
    INSERT INTO business.project_membership_revision_scopes (revision_id, project_id, scope_id)
    SELECT pending.revision_id || ':access-policy-v8', scope.project_id, scope.scope_id
    FROM (${pendingRevisions}) AS pending
    JOIN business.project_membership_revision_scopes AS scope
      ON scope.revision_id = pending.revision_id
    ON CONFLICT (revision_id, scope_id) DO NOTHING
  `.execute(db);

  await sql`
    INSERT INTO business.security_audit_events
      (event_id, event_kind, outcome, reason_code, subject_ref, project_ref, policy_ref, occurred_at)
    SELECT 'membership-role-migration:' || revision_id,
           'access-policy-migration',
           'success',
           'MEMBERSHIP_ROLE_MIGRATED',
           account_id,
           project_id,
           jsonb_build_object('entityId', 'access-policy', 'versionId', 'v8'),
           clock_timestamp()
    FROM (${pendingRevisions}) AS pending
    ON CONFLICT (event_id) DO NOTHING
  `.execute(db);

  // 新修订成为当前修订；本语句必须最后执行，前面的派生都以迁移前的当前修订为准。
  await sql`
    UPDATE business.project_memberships AS membership
    SET current_revision_id = membership.current_revision_id || ':access-policy-v8'
    FROM (${pendingRevisions}) AS pending
    WHERE membership.membership_id = pending.membership_id
      AND membership.current_revision_id = pending.revision_id
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    UPDATE business.project_memberships AS membership
    SET current_revision_id = revision.previous_revision_id
    FROM business.project_membership_revisions AS revision
    WHERE revision.revision_id = membership.current_revision_id
      AND revision.revision_id = revision.previous_revision_id || ':access-policy-v8'
  `.execute(db);
  await sql`DELETE FROM business.project_membership_revision_scopes
    WHERE revision_id LIKE '%:access-policy-v8'`.execute(db);
  await sql`DELETE FROM business.project_membership_revision_roles
    WHERE revision_id LIKE '%:access-policy-v8'`.execute(db);
  await sql`DELETE FROM business.project_membership_revisions
    WHERE revision_id LIKE '%:access-policy-v8'`.execute(db);
  await sql`DELETE FROM business.security_audit_events
    WHERE event_id LIKE 'membership-role-migration:%'`.execute(db);

  await sql`DROP INDEX IF EXISTS project_membership_revision_single_role_idx`.execute(db);
  await sql`ALTER TABLE business.project_membership_revision_roles
    DROP CONSTRAINT IF EXISTS project_membership_revision_roles_role_ck`.execute(db);
  await sql`ALTER TABLE business.project_membership_revision_roles
    ADD CONSTRAINT project_membership_revision_roles_role_ck
    CHECK (role IN (${sql.join(legacyRoles.map((role) => sql.lit(role)))}))`.execute(db);
}
