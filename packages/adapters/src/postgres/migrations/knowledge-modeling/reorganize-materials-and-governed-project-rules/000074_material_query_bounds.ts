import { sql, type Kysely } from "kysely";

const impactIndexes = [
  ["project_rule_impacts_page_idx", ["project_id"]],
  ["project_rule_impacts_scope_page_idx", ["project_id", "scope_id"]],
  ["project_rule_impacts_release_page_idx", ["project_id", "release_id", "release_version_id"]],
  [
    "project_rule_impacts_scope_release_page_idx",
    ["project_id", "scope_id", "release_id", "release_version_id"],
  ],
] as const;

export async function up(db: Kysely<unknown>): Promise<void> {
  for (const [name, columns] of impactIndexes) {
    await sql`CREATE INDEX ${sql.id(name)} ON business.project_rule_impacts
      (${sql.join(columns.map((column) => sql.ref(column)))}, (resolution_release_ref IS NULL), impact_id)`.execute(
      db,
    );
  }
}

export async function down(db: Kysely<unknown>): Promise<void> {
  for (const [name] of [...impactIndexes].reverse())
    await sql`DROP INDEX ${sql.id("business", name)}`.execute(db);
}
