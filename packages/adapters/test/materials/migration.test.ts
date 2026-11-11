import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  MaterialMetadataRevisionV1Schema,
  MaterialParseResultV1Schema,
} from "@riskflow/contracts/materials";
import { seedLegacyMaterialSnapshot, startMaterialMigrationFixture } from "./fixture.js";

describe("资料领域增量升级", () => {
  let fixture: Awaited<ReturnType<typeof startMaterialMigrationFixture>>;
  let before: unknown;
  let approvedBefore: unknown;
  beforeAll(async () => {
    fixture = await startMaterialMigrationFixture(67);
    await seedLegacyMaterialSnapshot(fixture);
    before = (
      await fixture.postgres.adminPool.query(
        "SELECT source_version_id, source_version_ref, source_access_grant_ref FROM business.source_versions ORDER BY source_version_id",
      )
    ).rows;
    approvedBefore = (
      await fixture.postgres.adminPool.query(
        "SELECT release_id, version_id, revision_ref, review_task_ref, review_decision_ref, actor_ref, audit_entry_id FROM business.knowledge_releases ORDER BY release_id",
      )
    ).rows;
    await fixture.migrateTo(71);
  }, 120000);
  afterAll(async () => {
    await fixture?.close();
  });

  it("相同原件的旧版本只关联一个原件，旧资料/权限身份保持", async () => {
    const originals = await fixture.postgres.adminPool.query(
      "SELECT * FROM business.material_originals",
    );
    expect(originals.rows).toHaveLength(1);
    expect(originals.rows[0]).toMatchObject({
      material_id: "legacy-material",
      content_sha256: "a".repeat(64),
      file_name: "legacy.txt",
    });
    const aliases = await fixture.postgres.adminPool.query(
      "SELECT mapping_status, original_id FROM business.material_source_aliases",
    );
    expect(aliases.rows).toHaveLength(2);
    expect(
      aliases.rows.every(
        (row) => row.mapping_status === "resolved" && row.original_id === "legacy-material",
      ),
    ).toBe(true);
    const after = await fixture.postgres.adminPool.query(
      "SELECT source_version_id, source_version_ref, source_access_grant_ref FROM business.source_versions ORDER BY source_version_id",
    );
    expect(after.rows).toEqual(before);
    const owners = await fixture.postgres.adminPool.query(
      "SELECT owner_kind, owner_namespace FROM business.material_items",
    );
    expect(owners.rows).toEqual([{ owner_kind: "project", owner_namespace: "legacy-project" }]);
  });

  it("保留真实旧分类与信息修订，解析成果绑定同一Hash", async () => {
    const metadata = await fixture.postgres.adminPool.query(
      "SELECT metadata FROM business.material_metadata_revisions ORDER BY revision",
    );
    expect(
      metadata.rows.map((row) => MaterialMetadataRevisionV1Schema.parse(row.metadata).documentType),
    ).toEqual(["历史自定义分类", "历史自定义分类"]);
    const parses = await fixture.postgres.adminPool.query(
      "SELECT result FROM business.material_parse_results ORDER BY request_sequence",
    );
    expect(parses.rows).toHaveLength(3);
    const parsed = parses.rows.map((row) => MaterialParseResultV1Schema.parse(row.result));
    expect(new Set(parsed.map((row) => row.contentHash))).toEqual(new Set(["a".repeat(64)]));
    expect(new Set(parsed.map((row) => JSON.stringify(row.originalRef))).size).toBe(1);
  });

  it("一对多历史解析列为待核对，不选择最后完成者", async () => {
    const aliases = await fixture.postgres.adminPool.query(
      "SELECT segment_set_id, mapping_status, parse_result_id FROM business.material_parse_aliases ORDER BY segment_set_id",
    );
    expect(aliases.rows).toEqual([
      {
        segment_set_id: "legacy-set-1",
        mapping_status: "needs-source-review",
        parse_result_id: null,
      },
      {
        segment_set_id: "legacy-set-2",
        mapping_status: "resolved",
        parse_result_id: "conversion-2-1",
      },
    ]);
    const segments = await fixture.postgres.adminPool.query(
      "SELECT source_segment_id FROM business.source_segments ORDER BY source_segment_id",
    );
    expect(segments.rows.map((row) => row.source_segment_id)).toEqual([
      "D01_1-c1-s1",
      "D01_2-c1-s1",
    ]);
  });

  it("72 升级按最新来源回填工程资料范围，无归属资料标待核对", async () => {
    await fixture.postgres.adminPool.query(
      `INSERT INTO business.material_items(material_id,owner_namespace,owner_kind,project_id,category,revision,created_by,created_at)
      VALUES ('legacy-unowned','legacy-project','project','legacy-project','engineering',1,'legacy-manager','2030-01-01Z')`,
    );
    await fixture.migrateTo(72);
    const migration = await fixture.postgres.adminPool.query<{ name: string }>(
      "SELECT name FROM business._riskflow_migration ORDER BY name DESC LIMIT 1",
    );
    expect(migration.rows[0]?.name).toMatch(/^000072_/);
    const placements = await fixture.postgres.adminPool.query(
      "SELECT material_id, status, spatial_scope_refs FROM business.material_placements ORDER BY material_id",
    );
    expect(placements.rows).toEqual([
      {
        material_id: "legacy-material",
        status: "active",
        spatial_scope_refs: [
          { kind: "spatial-scope", reference: { entityId: "legacy-scope-2", versionId: "1" } },
        ],
      },
      {
        material_id: "legacy-unowned",
        status: "needs-source-review",
        spatial_scope_refs: [],
      },
    ]);
  });

  it("再次执行升级不重复历史或把系统namespace注册成工程", async () => {
    expect(await fixture.migrateTo(72)).toEqual([]);
    const projects = await fixture.postgres.adminPool.query(
      "SELECT project_id FROM business.engineering_projects ORDER BY project_id",
    );
    expect(projects.rows).toEqual([{ project_id: "legacy-project" }]);
    const approvedAfter = await fixture.postgres.adminPool.query(
      "SELECT release_id, version_id, revision_ref, review_task_ref, review_decision_ref, actor_ref, audit_entry_id FROM business.knowledge_releases ORDER BY release_id",
    );
    expect(approvedAfter.rows).toEqual(approvedBefore);
  });

  it("已完成解析结果不可改写", async () => {
    await expect(
      fixture.postgres.adminPool.query(
        "UPDATE business.material_parse_results SET result = '{}' WHERE parse_result_id = 'conversion-2-1'",
      ),
    ).rejects.toMatchObject({ code: "23514" });
    const row = await fixture.postgres.adminPool.query(
      "SELECT result FROM business.material_parse_results WHERE parse_result_id = 'conversion-2-1'",
    );
    expect(MaterialParseResultV1Schema.parse(row.rows[0]!.result).status).toBe("succeeded");
  });
});
