import { Migrator } from "kysely/migration";
import { createPostgresMigrationProvider } from "../../src/postgres/migrations/provider.js";
import { createPostgresRuntime } from "../../src/postgres/pool.js";
import { startPostgresFixture } from "../postgres/fixture.js";

export async function startMaterialMigrationFixture(sequence = 72) {
  const postgres = await startPostgresFixture();
  const runtime = createPostgresRuntime(postgres.migrator, "riskflow_migrator");
  const provider = createPostgresMigrationProvider({
    migrationRoot: postgres.productionMigrationRoot,
  });
  const migrateTo = async (maximum: number) => {
    const migrator = new Migrator({
      db: runtime.db,
      provider: {
        async getMigrations() {
          const all = await provider.getMigrations();
          return Object.fromEntries(
            Object.entries(all).filter(([name]) => Number(name.slice(0, 6)) <= maximum),
          );
        },
      },
      migrationTableName: "_riskflow_migration",
      migrationLockTableName: "_riskflow_migration_lock",
      migrationTableSchema: "business",
    });
    const result = await migrator.migrateToLatest();
    if (result.error) throw result.error;
    return result.results ?? [];
  };
  try {
    await migrateTo(sequence);
  } catch (error) {
    await runtime.close();
    await postgres.close();
    throw error;
  }
  return {
    postgres,
    runtime,
    migrateTo,
    async close() {
      await runtime.close();
      await postgres.close();
    },
  };
}

// 合成旧库快照只测试迁移身份与关联，不声称执行过真实文件转换。
export async function seedLegacyMaterialSnapshot(
  fixture: Awaited<ReturnType<typeof startMaterialMigrationFixture>>,
) {
  const client = await fixture.postgres.adminPool.connect();
  const hash = "a".repeat(64);
  const ref = (kind: string, id: string) =>
    JSON.stringify({ kind, reference: { entityId: id, versionId: "1" } });
  const auth = ref("authorization-context", "legacy-auth");
  const sourceArtifact = JSON.stringify({
    kind: "content-artifact",
    reference: { entityId: "legacy-original", versionId: `sha256:${hash}` },
  });
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO business.command_receipts(project_id, command_kind, idempotency_key, command_id, payload_sha256, actor_ref, authorization_context_ref)
      VALUES ('legacy-project','legacy-source','legacy-source','legacy-command',$1,'legacy-manager',$2)`,
      [hash, auth],
    );
    await client.query(
      `INSERT INTO audit.entries(audit_entry_id,project_id,action,target_ref,actor_ref,authorization_context_ref,version_ref,occurred_at,recorded_at,command_id,idempotency_key)
      VALUES ('legacy-audit','legacy-project','source-registered',$1,'legacy-manager',$2,$1,'2030-01-01Z','2030-01-01Z','legacy-command','legacy-source')`,
      [JSON.stringify({ entityId: "legacy-material", versionId: "1" }), auth],
    );
    await client.query(
      `INSERT INTO business.engineering_projects(project_id,current_revision_id) VALUES ('legacy-project','legacy-project-r1')`,
    );
    await client.query(
      `INSERT INTO business.engineering_project_revisions(revision_id,project_id,revision_no,project_revision_ref,name,lifecycle,applicability_metadata,effective_period,system_time,actor_id,authorization_context_ref,audit_entry_id,occurred_at)
      VALUES ('legacy-project-r1','legacy-project',1,$1,'合成历史工程','preparing','{}','{}','{}','legacy-manager',$2,'legacy-audit','2030-01-01Z')`,
      [ref("project-revision", "legacy-project-r1"), auth],
    );
    await client.query(
      `INSERT INTO business.source_items(source_item_id,project_id,name,category,actor_id,authorization_context_ref,audit_entry_id)
      VALUES ('legacy-material','legacy-project','历史资料','历史自定义分类','legacy-manager',$1,'legacy-audit')`,
      [auth],
    );
    await client.query(
      `INSERT INTO business.artifact_manifests(artifact_id,version_id,artifact_kind,content_sha256,byte_length,media_type,purpose_code,project_id,spatial_scope_refs,source_access_grant_refs,authorization_policy_refs,write_policy_ref,parent_artifact_refs,evidence_references,producer_command_id,authorization_context_ref,audit_entry_id,manifest_sha256,occurred_at,recorded_at)
      VALUES ('legacy-original',$1,'content',$2,12,'text/plain','source-original','legacy-project','[]','[]','[{}]','{}','[]','[]','legacy-command',$3,'legacy-audit',$2,'2030-01-01Z','2030-01-01Z')`,
      [`sha256:${hash}`, hash, auth],
    );
    for (const number of [1, 2]) {
      const sourceId = `legacy-source-${number}`;
      const sourceVersion = ref("source-version", sourceId);
      const delivery = ref("source-delivery", `legacy-delivery-${number}`);
      const scopes = JSON.stringify([
        {
          kind: "spatial-scope",
          reference: { entityId: `legacy-scope-${number}`, versionId: "1" },
        },
      ]);
      await client.query(
        `INSERT INTO business.source_deliveries(source_delivery_id,version_id,project_id,source_item_id,delivery_key,source_delivery_ref,project_revision_ref,spatial_scope_refs,descriptor,source_metadata,source_artifact_ref,metadata_artifact_ref,applicability_snapshot_ref,registered_by,authorization_context_ref,occurred_at,audit_entry_id,source_name,source_category)
        VALUES ($1,'1','legacy-project','legacy-material',$1,$2,$3,$4,'{"kind":"file-upload","originalFileName":"legacy.txt","contentFingerprint":"registered"}','{"documentType":"历史自定义分类"}',$5,$5,'{}','legacy-manager',$6,'2030-01-01Z','legacy-audit',$7,'历史自定义分类')`,
        [
          `legacy-delivery-${number}`,
          delivery,
          ref("project-revision", "legacy-project-r1"),
          scopes,
          sourceArtifact,
          auth,
          `历史资料第${number}版`,
        ],
      );
      await client.query(
        `INSERT INTO business.source_versions(source_version_id,version_id,source_id,project_id,source_item_id,source_delivery_id,source_delivery_ref,source_version_ref,source_version_sequence,project_revision_ref,spatial_scope_refs,source_artifact_ref,metadata_artifact_ref,source_access_grant_ref,applicability_snapshot_ref,registered_by,authorization_context_ref,audit_entry_id)
        VALUES ($1,'1',$2,'legacy-project','legacy-material',$3,$4,$5,$6,$7,$8,$9,$9,$10,'{}','legacy-manager',$11,'legacy-audit')`,
        [
          sourceId,
          `D01_${number}`,
          `legacy-delivery-${number}`,
          delivery,
          sourceVersion,
          number,
          ref("project-revision", "legacy-project-r1"),
          scopes,
          sourceArtifact,
          ref("source-access-grant", `legacy-grant-${number}`),
          auth,
        ],
      );
      await client.query(
        `INSERT INTO business.source_segment_sets(source_segment_set_id,version_id,project_id,source_version_id,source_id,source_segment_set_ref,actor_id,authorization_context_ref,audit_entry_id)
        VALUES ($1,'1','legacy-project',$2,$3,$4,'legacy-manager',$5,'legacy-audit')`,
        [
          `legacy-set-${number}`,
          sourceId,
          `D01_${number}`,
          ref("source-segment-set", `legacy-set-${number}`),
          auth,
        ],
      );
      await client.query(
        `INSERT INTO business.source_segments(source_segment_id,project_id,source_version_id,source_segment_set_id,chapter_id,segment_id,kind,spatial_scope_refs,locator)
        VALUES ($1,'legacy-project',$2,$3,'c1','s1','chapter',$4,'{"kind":"document","pageNumber":1,"headingPath":["第一章"]}')`,
        [`D01_${number}-c1-s1`, sourceId, `legacy-set-${number}`, scopes],
      );
      for (let attempt = 1; attempt <= (number === 1 ? 2 : 1); attempt++) {
        const id = `conversion-${number}-${attempt}`;
        await client.query(
          `INSERT INTO business.structured_document_conversions(conversion_id,version_id,project_id,source_version_ref,source_artifact_ref,input_kind,media_type,conversion_policy_ref,quality_policy_ref,converter_deployment_ref,parser_set_version,status,jsonld_artifact_ref,source_segment_set_ref,authorization_policy_ref,command_id,idempotency_key,actor_id,run_id,thread_id,statistics,started_at,completed_at,audit_entry_id)
          VALUES ($1,'1','legacy-project',$2,$3,'text-plain','text/plain',$4,$4,$4,'parser/1','succeeded',$3,$5,$4,'legacy-command',$1,'legacy-manager','legacy-run','legacy-thread','{}','2030-01-01Z','2030-01-01Z','legacy-audit')`,
          [
            id,
            sourceVersion,
            sourceArtifact,
            JSON.stringify({ entityId: "legacy-policy", versionId: "1" }),
            ref("source-segment-set", `legacy-set-${number}`),
          ],
        );
      }
    }
    await client.query(
      `INSERT INTO business.knowledge_definitions(definition_id,version_id,project_id,definition_type,created_by,authorization_context_ref,command_id,audit_entry_id,created_at,occurred_at,recorded_at)
      VALUES ('legacy-definition','1','legacy-project','standard-library','legacy-manager',$1,'legacy-command','legacy-audit','2030-01-01Z','2030-01-01Z','2030-01-01Z')`,
      [auth],
    );
    await client.query(
      `INSERT INTO business.knowledge_revisions(revision_id,version_id,definition_id,definition_version_id,project_id,definition_type,candidate_artifact_entity_id,candidate_artifact_version_id,candidate_artifact_ref,evidence_references,artifact_identity_digest,command_id,actor_ref,authorization_context_ref,audit_entry_id,occurred_at,recorded_at)
      VALUES ('legacy-rule-revision','1','legacy-definition','1','legacy-project','standard-library','legacy-original',$1,$2,$3,$4,'legacy-command','legacy-manager',$5,'legacy-audit','2030-01-01Z','2030-01-01Z')`,
      [
        `sha256:${hash}`,
        sourceArtifact,
        JSON.stringify([
          {
            sourceVersion: { entityId: "legacy-source-2", versionId: "1" },
            locator: { sourceSegmentId: "D01_2-c1-s1" },
          },
        ]),
        hash,
        auth,
      ],
    );
    await client.query(
      `INSERT INTO business.knowledge_releases(release_id,version_id,definition_id,definition_version_id,project_id,definition_type,revision_id,revision_version_id,revision_ref,review_task_ref,review_decision_ref,effective_from,command_id,actor_ref,authorization_context_ref,audit_entry_id,occurred_at,recorded_at)
      VALUES ('legacy-rule-release','1','legacy-definition','1','legacy-project','standard-library','legacy-rule-revision','1',$1,$2,$3,'2030-01-01Z','legacy-command','legacy-reviewer',$4,'legacy-audit','2030-01-01Z','2030-01-01Z')`,
      [
        ref("knowledge-revision", "legacy-rule-revision"),
        ref("review-task", "legacy-review"),
        ref("review-decision", "legacy-approval"),
        auth,
      ],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
