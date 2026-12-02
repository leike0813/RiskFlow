#!/usr/bin/env node
import { open, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL, URL } from "node:url";
import { parseArgs } from "node:util";
import { createRequire } from "node:module";
import {
  DeploymentConfigV1Schema,
  LogicalBackupDescriptorV1Schema,
  ReleaseManifestV1Schema,
} from "../../packages/adapters/dist/deployment/schema.js";
import { createDeploymentSecretFileLoaderV1 } from "../../packages/adapters/dist/deployment/secrets.js";
import { createPostgresRuntime } from "../../packages/adapters/dist/postgres/pool.js";
import { createPostgresMigrationProvider } from "../../packages/adapters/dist/postgres/migrations/provider.js";
import { runPostgresMigrations } from "../../packages/adapters/dist/postgres/migrations/run.js";

const { sql } = createRequire(new URL("../../packages/adapters/dist/index.js", import.meta.url))(
  "kysely",
);

const readJson = async (path) => {
  const bytes = await readFile(path);
  if (bytes.byteLength > 1_048_576) throw new RangeError("MATERIAL_UPGRADE_INPUT_TOO_LARGE");
  return JSON.parse(bytes.toString("utf8"));
};

const migrationVersion = async (db) => {
  const table = await sql`SELECT to_regclass('business._riskflow_migration') AS name`.execute(db);
  if (!table.rows[0]?.name) throw new TypeError("MATERIAL_UPGRADE_INITIALIZATION_REQUIRED");
  const result =
    await sql`SELECT name FROM business._riskflow_migration ORDER BY name DESC LIMIT 1`.execute(db);
  const version = /^(\d{6})_/.exec(result.rows[0]?.name ?? "")?.[1];
  if (!version) throw new TypeError("MATERIAL_UPGRADE_INITIALIZATION_REQUIRED");
  return version;
};

// 报告只读取登记映射；缺表表示尚未迁移，不把旧资料猜测成公共资料。
export const readMaterialMigrationReportV1 = async (db) => {
  const currentVersion = await migrationVersion(db);
  const findings = [];
  const checks = [
    [
      "material_source_aliases",
      "mapping_status <> 'resolved'",
      ["project_id", "source_entity_id", "source_version_id", "mapping_status", "reason_code"],
    ],
    [
      "material_parse_aliases",
      "mapping_status <> 'resolved'",
      ["project_id", "segment_set_id", "segment_set_version_id", "mapping_status", "reason_code"],
    ],
    [
      "material_placements",
      "status = 'needs-source-review'",
      ["project_id", "material_id", "revision", "status"],
    ],
    [
      "project_rule_input_ranges",
      "NOT members_indexed",
      [
        "project_id",
        "release_id",
        "release_version_id",
        "scope_id",
        "spatial_scope_id",
        "material_role",
      ],
    ],
  ];
  for (const [table, predicate, columns] of checks) {
    const qualified = `business.${table}`;
    const present = await sql`SELECT to_regclass(${qualified}) AS name`.execute(db);
    if (
      !present.rows[0]?.name ||
      (table === "project_rule_input_ranges" && currentVersion < "000072")
    ) {
      findings.push({ kind: table, state: "migration-required", items: [] });
      continue;
    }
    const selected = sql.join(columns.map((column) => sql.ref(column)));
    const result =
      await sql`SELECT ${selected} FROM ${sql.table(qualified)} WHERE ${sql.raw(predicate)} ORDER BY ${selected} LIMIT 51`.execute(
        db,
      );
    findings.push({
      kind: table,
      state: result.rows.length ? "needs-source-review" : "ready",
      items: result.rows.slice(0, 50),
      hasMore: result.rows.length > 50,
    });
  }
  return { migrationVersion: currentVersion, findings };
};

export const runMaterialDomainMigrationV1 = async ({
  db,
  connection,
  migrationRoot,
  target,
  finalMigrationVersion,
  apply = false,
  expectedInstanceId,
  expectedDatabase,
  backup,
  loadModule,
}) => {
  const provider = createPostgresMigrationProvider({
    migrationRoot,
    ...(loadModule ? { loadModule } : {}),
  });
  const descriptors = await provider.getDescriptors();
  if (descriptors.at(-1)?.sequenceText !== finalMigrationVersion)
    throw new TypeError("MATERIAL_UPGRADE_RELEASE_MISMATCH");
  const actual = await sql`SELECT current_database() AS name`.execute(db);
  if (actual.rows[0]?.name !== target.database)
    throw new TypeError("MATERIAL_UPGRADE_DATABASE_MISMATCH");
  const before = await readMaterialMigrationReportV1(db);
  if (before.migrationVersion > finalMigrationVersion)
    throw new TypeError("MATERIAL_UPGRADE_DOWNGRADE_REFUSED");
  const pending = descriptors
    .filter((item) => item.sequenceText > before.migrationVersion)
    .map((item) => item.migrationName);
  const report = {
    mode: apply ? "apply" : "report",
    target,
    finalMigrationVersion,
    pending,
    before,
    applied: [],
  };
  if (!apply) return report;
  if (expectedInstanceId !== target.instanceId || expectedDatabase !== target.database)
    throw new TypeError("MATERIAL_UPGRADE_EXPLICIT_TARGET_REQUIRED");
  if (backup?.kind === "formal-logical-backup" || backup?.kind === "migration-protective-copy")
    throw new TypeError("MATERIAL_UPGRADE_BACKUP_LEGACY_FORMAT");
  if (
    !backup ||
    Object.keys(LogicalBackupDescriptorV1Schema.shape).some((key) => !Object.hasOwn(backup, key))
  )
    throw new TypeError("MATERIAL_UPGRADE_BACKUP_FIELDS_MISSING");
  const parsed = LogicalBackupDescriptorV1Schema.safeParse(backup);
  if (!parsed.success) throw new TypeError("MATERIAL_UPGRADE_BACKUP_FORMAT_INVALID");
  const descriptor = parsed.data;
  if (
    descriptor.sourceInstanceId !== target.instanceId ||
    !["descriptor-published", "verified"].includes(descriptor.createdStage)
  )
    throw new TypeError("MATERIAL_UPGRADE_BACKUP_MISMATCH");
  if (descriptor.finalMigrationVersion !== before.migrationVersion)
    throw new TypeError("MATERIAL_UPGRADE_BACKUP_VERSION_MISMATCH");
  const uncovered =
    await sql`SELECT project_id FROM business.engineering_projects WHERE project_id NOT IN (${sql.join(descriptor.projectIds)}) LIMIT 1`.execute(
      db,
    );
  if (
    uncovered.rows.length ||
    descriptor.projectIds.some(
      (projectId) =>
        !descriptor.projectAuthorizations.some((entry) => entry.projectId === projectId),
    )
  )
    throw new TypeError("MATERIAL_UPGRADE_BACKUP_INCOMPLETE");
  report.applied = (
    await runPostgresMigrations({
      ...connection,
      migrationRoot,
      ...(loadModule ? { loadModule } : {}),
    })
  ).applied;
  report.after = await readMaterialMigrationReportV1(db);
  if (report.after.migrationVersion !== finalMigrationVersion)
    throw new TypeError("MATERIAL_UPGRADE_VERSION_MISMATCH");
  return report;
};

export const main = async (args = process.argv.slice(2)) => {
  const { values } = parseArgs({
    args,
    options: {
      config: { type: "string" },
      manifest: { type: "string" },
      output: { type: "string" },
      apply: { type: "boolean", default: false },
      backup: { type: "string" },
      "target-instance": { type: "string" },
      "target-database": { type: "string" },
    },
  });
  if (!values.config || !values.manifest || !values.output)
    throw new TypeError(
      "usage: migrate-material-domain.mjs --config <file> --manifest <file> --output <new-file> [--apply --target-instance <id> --target-database <name> --backup <descriptor>]",
    );
  const config = DeploymentConfigV1Schema.parse(await readJson(values.config));
  const manifest = ReleaseManifestV1Schema.parse(await readJson(values.manifest));
  if (config.releaseId !== manifest.releaseId)
    throw new TypeError("MATERIAL_UPGRADE_RELEASE_MISMATCH");
  const secretId = config.database.rolePasswordSecretIds.migratorRoleName;
  const secretRef = config.database.secretFileRefs.find((entry) => entry.secretId === secretId);
  if (!secretRef) throw new TypeError("MATERIAL_UPGRADE_SECRET_MISSING");
  const secrets = createDeploymentSecretFileLoaderV1({ expectedUid: process.getuid?.() })([
    secretRef,
  ]);
  const connection = {
    host: config.database.host,
    port: config.database.port,
    database: config.database.name,
    user: config.database.migratorRoleName,
    password: secrets[secretId],
    max: 1,
    connectionTimeoutMillis: config.database.connectionTimeoutMs,
    idleTimeoutMillis: config.database.idleTimeoutMs,
    applicationName: "riskflow-material-upgrade",
  };
  const runtime = createPostgresRuntime(connection, "riskflow_migrator");
  let output;
  try {
    output = await open(resolve(values.output), "wx", 0o600);
    const report = await runMaterialDomainMigrationV1({
      db: runtime.db,
      connection,
      migrationRoot: fileURLToPath(
        new URL("../../packages/adapters/dist/postgres/migrations", import.meta.url),
      ),
      target: {
        instanceId: config.instanceId,
        database: config.database.name,
        releaseId: config.releaseId,
      },
      finalMigrationVersion: manifest.finalMigrationVersion,
      apply: values.apply,
      expectedInstanceId: values["target-instance"],
      expectedDatabase: values["target-database"],
      ...(values.backup ? { backup: await readJson(values.backup) } : {}),
    });
    await output.writeFile(`${JSON.stringify(report, null, 2)}\n`);
    process.stdout.write(
      `${JSON.stringify({ mode: report.mode, applied: report.applied, migrationVersion: report.after?.migrationVersion ?? report.before.migrationVersion })}\n`,
    );
    return 0;
  } finally {
    await output?.close();
    await runtime.close();
  }
};

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main().then(
    (code) => {
      process.exitCode = code;
    },
    (error) => {
      process.stderr.write(
        `${/^MATERIAL_UPGRADE_[A-Z_]+$/.test(error.message) ? error.message : (error.code ?? "MATERIAL_UPGRADE_FAILED")}\n`,
      );
      process.exitCode = 1;
    },
  );
}
