import { sql, type Kysely } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    CREATE TABLE business.workflow_package_releases (
      workflow_id text NOT NULL,
      revision integer NOT NULL CHECK (revision > 0),
      release jsonb NOT NULL CHECK (jsonb_typeof(release) = 'object'),
      PRIMARY KEY (workflow_id, revision)
    );
    CREATE TABLE business.workflow_package_bindings (
      project_id text NOT NULL,
      run_id text NOT NULL,
      releases jsonb NOT NULL CHECK (jsonb_typeof(releases) = 'object'),
      PRIMARY KEY (project_id, run_id)
    );
    GRANT SELECT, INSERT ON business.workflow_package_releases, business.workflow_package_bindings TO riskflow_app;
  `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DO $$ BEGIN
      IF EXISTS (SELECT FROM business.workflow_package_releases)
        OR EXISTS (SELECT FROM business.workflow_package_bindings) THEN
        RAISE EXCEPTION 'workflow package governance data exists';
      END IF;
    END $$;
    DROP TABLE business.workflow_package_bindings, business.workflow_package_releases;
  `.execute(db);
}
