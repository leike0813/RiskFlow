#!/usr/bin/env node
import { randomBytes, createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { chmod, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { execFileSync, spawn } from "node:child_process";
import { createServer as createHttpServer, request as httpRequest } from "node:http";
import { createServer as createNetServer } from "node:net";
import { createRequire } from "node:module";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath, URL } from "node:url";
import { tmpdir } from "node:os";
import { setTimeout, clearTimeout } from "node:timers";
import { createInterface } from "node:readline";
import { loadDeploymentFoundationInputV1 } from "../../deployment/start.mjs";

import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { chromium } from "@playwright/test";

import { initializeDeploymentV1 } from "../../../packages/adapters/dist/deployment/index.js";
import { createPostgresMigrationProvider } from "../../../packages/adapters/dist/postgres/migrations/provider.js";
import { startLoopbackTlsTermination } from "../../../apps/web/test/browser/server.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../../..");
const POSTGRES_IMAGE =
  "postgres:18.6-bookworm@sha256:1c59e2c3c818eaa0f0628f695b36e7c9e362d6b219b36a54a32df645cbd7e1af";
const MIGRATION_ROOT = join(ROOT, "packages/adapters/dist/postgres/migrations");
const WEB_ROOT = join(ROOT, "apps/web/dist");
const { Pool } = createRequire(join(ROOT, "packages/adapters/package.json"))("pg");
const DATABASE = "riskflow";
const ROOT_PASSWORD = randomSecret();
const ROLE_PASSWORD = randomSecret();
const INITIAL_PASSWORD = randomSecret();
const INITIAL_LOGIN = "guangbai-initial-admin";
const CONTENT_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};

function randomSecret() {
  return randomBytes(32).toString("base64url");
}

function argument(name) {
  const index = process.argv.indexOf(name);
  return index < 0 ? undefined : process.argv[index + 1];
}

function assert(condition, code) {
  if (!condition) throw new Error(code);
}

async function freePort() {
  const server = createNetServer();
  await new Promise((resolveListen, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolveListen);
  });
  const address = server.address();
  assert(address && typeof address !== "string", "ACCEPTANCE_PORT_UNAVAILABLE");
  const { port } = address;
  await new Promise((resolveClose, reject) =>
    server.close((error) => (error ? reject(error) : resolveClose())),
  );
  return port;
}

async function serveWebAndApi(apiPort) {
  const indexFile = join(WEB_ROOT, "index.html");
  assert((await stat(indexFile)).isFile(), "ACCEPTANCE_WEB_BUILD_MISSING");
  const server = createHttpServer((request, response) => {
    const pathname = new URL(request.url ?? "/", "http://localhost").pathname;
    if (pathname === "/api" || pathname.startsWith("/api/")) {
      const forwarded = httpRequest(
        {
          hostname: "127.0.0.1",
          port: apiPort,
          method: request.method,
          path: request.url,
          headers: { ...request.headers, host: `127.0.0.1:${apiPort}` },
        },
        (upstream) => {
          response.writeHead(upstream.statusCode ?? 502, upstream.headers);
          upstream.pipe(response);
        },
      );
      forwarded.on("error", () => {
        if (!response.headersSent && !response.destroyed) {
          response.writeHead(502);
          response.end();
        }
      });
      request.on("aborted", () => forwarded.destroy());
      response.on("close", () => {
        if (!response.writableFinished) forwarded.destroy();
      });
      request.pipe(forwarded);
      return;
    }

    const requested = decodeURIComponent(pathname);
    const candidate = resolve(WEB_ROOT, `.${requested}`);
    const inside = candidate === WEB_ROOT || candidate.startsWith(`${WEB_ROOT}${sep}`);
    const file = inside ? candidate : indexFile;
    void stat(file)
      .then((details) => (details.isFile() ? file : indexFile))
      .catch(() => indexFile)
      .then((selected) => {
        response.writeHead(200, {
          "content-type": CONTENT_TYPES[extname(selected)] ?? "application/octet-stream",
          "cache-control":
            selected === indexFile ? "no-cache" : "public, max-age=31536000, immutable",
        });
        createReadStream(selected).pipe(response);
      })
      .catch(() => {
        if (!response.headersSent) response.writeHead(500).end();
      });
  });
  await new Promise((done, fail) => {
    server.once("error", fail);
    server.listen(0, "127.0.0.1", done);
  });
  const address = server.address();
  assert(address && typeof address !== "string", "ACCEPTANCE_WEB_LISTENER_MISSING");
  return {
    origin: `http://127.0.0.1:${address.port}`,
    close: () => new Promise((done) => server.close(() => done())),
  };
}

async function writeSecret(path, value) {
  await writeFile(path, value, { mode: 0o600, flag: "wx" });
  await chmod(path, 0o600);
}

async function makeDeploymentFiles(batch, database, baseUrl, apiPort, finalMigrationVersion) {
  const secretsDirectory = join(batch, ".environment-secrets");
  await mkdir(secretsDirectory, { recursive: false, mode: 0o700 });
  await chmod(secretsDirectory, 0o700);

  const source = JSON.parse(await readFile(join(ROOT, "deployment/config.example.json"), "utf8"));
  const secretValues = {
    migratorRoleName: ROLE_PASSWORD,
    appRoleName: ROLE_PASSWORD,
    workerRoleName: ROLE_PASSWORD,
    checkpointerRoleName: ROLE_PASSWORD,
    deploymentOperatorRoleName: ROLE_PASSWORD,
  };
  const secretRefs = [];
  for (const [key, value] of Object.entries(secretValues)) {
    const secretId = source.database.rolePasswordSecretIds[key];
    const path = join(secretsDirectory, key);
    await writeSecret(path, value);
    secretRefs.push({ secretId, filePath: path });
  }
  const hmacPath = join(secretsDirectory, "auth-hmac");
  const hmacValue = randomBytes(32).toString("base64");
  await writeSecret(hmacPath, hmacValue);
  secretRefs.push({ secretId: source.auth.hmacSecretId, filePath: hmacPath });
  const administratorPath = join(secretsDirectory, "initial-administrator");
  await writeSecret(administratorPath, INITIAL_PASSWORD);

  const config = {
    ...source,
    purpose: "synthetic-acceptance",
    configRef: `guangbai-config-${randomBytes(8).toString("hex")}`,
    releaseId: `guangbai-release-${randomBytes(8).toString("hex")}`,
    instanceId: `guangbai-${randomBytes(8).toString("hex")}`,
    publicOrigin: baseUrl,
    localRoots: {
      applicationRoot: ROOT,
      dataRoot: batch,
      artifactRoot: join(batch, "artifacts"),
      logRoot: join(batch, "logs"),
    },
    database: {
      ...source.database,
      secretFileRefs: secretRefs,
      host: database.host,
      port: database.port,
      name: DATABASE,
    },
    api: { host: "127.0.0.1", port: apiPort },
    models: [],
    sourceOriginal: { ...source.sourceOriginal, temporaryRoot: join(batch, "original-temporary") },
    sourceIngestionBindings: [],
    projectBindings: [],
    governancePreparationBindings: [],
    retrievalQuality: { ...source.retrievalQuality, datasets: [] },
    documentConversion: { ...source.documentConversion, mineru: null },
    worker: { ...source.worker, pollMs: 250 },
  };
  await mkdir(config.localRoots.artifactRoot, { recursive: true });
  await mkdir(config.localRoots.logRoot, { recursive: true });

  const codeCommit = execFileSync("git", ["rev-parse", "HEAD"], {
    cwd: ROOT,
    encoding: "utf8",
  }).trim();
  const webBytes = await readFile(join(WEB_ROOT, "index.html"));
  const manifest = {
    schemaVersion: 1,
    releaseId: config.releaseId,
    codeCommit,
    createdAt: new Date().toISOString(),
    serverCompatibility: { releaseId: config.releaseId, minDesktopReleaseId: config.releaseId },
    desktopCompatibility: {
      desktopReleaseId: config.releaseId,
      supportedServerReleaseIds: [config.releaseId],
      supportedElectronVersions: ["acceptance"],
      supportedChromiumVersions: ["acceptance"],
      supportedBundledNodeVersions: [process.versions.node],
    },
    artifacts: [
      {
        artifactId: "guangbai-web-entry",
        kind: "web-bundle",
        version: codeCommit.slice(0, 12),
        os: "linux-x64",
        arch: "x64",
        sha256: createHash("sha256").update(webBytes).digest("hex"),
        byteLength: webBytes.byteLength,
        relativePath: "apps/web/dist/index.html",
        officialSource: "local production build",
        licenseRef: "riskflow-project-license",
        sbomRef: "riskflow-local-sbom",
      },
    ],
    configTemplateRefs: ["guangbai-empty-environment"],
    finalMigrationVersion,
    operationsManualRef: "guangbai-acceptance-environment",
  };
  const configFile = join(batch, "deployment-config.json");
  const manifestFile = join(batch, "release-manifest.json");
  await writeFile(configFile, JSON.stringify(config, null, 2), { mode: 0o600, flag: "wx" });
  await writeFile(manifestFile, JSON.stringify(manifest, null, 2), { mode: 0o600, flag: "wx" });
  await Promise.all([chmod(configFile, 0o600), chmod(manifestFile, 0o600)]);
  return { config, configFile, manifestFile, manifest, administratorPath };
}

async function assertEmptyDatabase(pool) {
  const catalog = await pool.query(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'business' ORDER BY tablename`,
  );
  const emptyTables = [];
  const exemptTables = new Set([
    "_riskflow_migration",
    "_riskflow_migration_lock",
    "local_accounts",
    "local_credentials",
    "security_audit_events",
  ]);
  for (const { tablename } of catalog.rows) {
    if (exemptTables.has(tablename)) continue;
    const count = await pool.query(
      `SELECT count(*)::int AS count FROM business."${tablename.replaceAll('"', '""')}"`,
    );
    assert(count.rows[0].count === 0, `ACCEPTANCE_DATABASE_NOT_EMPTY:${tablename}`);
    emptyTables.push(tablename);
  }
  const accounts = await pool.query(
    `SELECT login_name, system_administrator, password_change_required FROM business.local_accounts`,
  );
  assert(
    accounts.rows.length === 1 &&
      accounts.rows[0].login_name === INITIAL_LOGIN &&
      accounts.rows[0].system_administrator === true &&
      accounts.rows[0].password_change_required === true,
    "ACCEPTANCE_INITIAL_ADMINISTRATOR_INVALID",
  );
  const credentials = await pool.query(
    `SELECT count(*)::int AS count FROM business.local_credentials`,
  );
  assert(credentials.rows[0].count === 1, "ACCEPTANCE_INITIAL_CREDENTIAL_INVALID");
  return {
    passed: true,
    emptyBusinessTables: emptyTables,
    initialAdministratorCount: accounts.rows.length,
    initialCredentialCount: credentials.rows[0].count,
    excludedInfrastructureTables: [...exemptTables],
  };
}

function startRole(role, configFile, manifestFile) {
  const child = spawn(
    process.execPath,
    [
      join(ROOT, "scripts/deployment/start.mjs"),
      "--role",
      role,
      "--config",
      configFile,
      "--manifest",
      manifestFile,
    ],
    { cwd: ROOT, stdio: ["ignore", "pipe", "inherit"], env: process.env },
  );
  return new Promise((resolveReady, reject) => {
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      reject(new Error(`ACCEPTANCE_${role}_START_TIMEOUT`));
    }, 60_000);
    const failed = () => {
      clearTimeout(timer);
      reject(new Error(`ACCEPTANCE_${role}_PROCESS_EXITED`));
    };
    child.once("error", failed);
    child.once("exit", failed);
    const lines = createInterface({ input: child.stdout });
    lines.on("line", (line) => {
      let record;
      try {
        record = JSON.parse(line);
      } catch {
        return;
      }
      if (record.status !== "running") return;
      clearTimeout(timer);
      child.off("exit", failed);
      resolveReady(child);
    });
  });
}

async function selfcheck(baseUrl) {
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ ignoreHTTPSErrors: true });
    const page = await context.newPage();
    await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
    const outcome = await page.evaluate(
      async ({ loginName, password, newPassword }) => {
        const login = await globalThis.fetch("/api/v1/session/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            schemaVersion: "1",
            loginAttemptId: globalThis.crypto.randomUUID(),
            loginName,
            password,
          }),
        });
        const loginResult = await login.json();
        if (!login.ok || loginResult.passwordChangeRequired !== true)
          return { loginSucceeded: false, forcedPasswordChangeCompleted: false };
        const changed = await globalThis.fetch("/api/v1/session/change-password", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ schemaVersion: "1", newPassword }),
        });
        return {
          loginSucceeded: true,
          forcedPasswordChangeCompleted: changed.ok,
        };
      },
      { loginName: INITIAL_LOGIN, password: INITIAL_PASSWORD, newPassword: randomSecret() },
    );
    assert(outcome.loginSucceeded, "ACCEPTANCE_SELF_CHECK_LOGIN_FAILED");
    assert(outcome.forcedPasswordChangeCompleted, "ACCEPTANCE_SELF_CHECK_PASSWORD_CHANGE_FAILED");
    await context.close();
  } finally {
    await browser.close();
  }
  return {
    browserVersion: browser.version(),
    loginSucceeded: true,
    forcedPasswordChangeCompleted: true,
    browserSessionClosed: true,
  };
}

async function main() {
  const batchArgument = argument("--batch");
  assert(batchArgument !== undefined, "USAGE: environment.mjs --batch <directory> [--selfcheck]");
  const batch = resolve(batchArgument);
  const selfcheckMode = process.argv.includes("--selfcheck");
  await mkdir(batch, { recursive: true });
  assert(
    !(await stat(join(batch, "environment.json")).then(
      () => true,
      () => false,
    )),
    "ACCEPTANCE_ENVIRONMENT_ALREADY_EXISTS",
  );
  assert(
    (await stat(join(WEB_ROOT, "index.html")).catch(() => null))?.isFile(),
    "ACCEPTANCE_WEB_BUILD_MISSING",
  );

  let postgres;
  let pool;
  let web;
  let tls;
  let apiProcess;
  let workerProcess;
  const runtime = await mkdtemp(join(tmpdir(), "riskflow-guangbai-"));
  const stopRoles = async () => {
    for (const child of [workerProcess, apiProcess]) {
      if (child && child.exitCode === null && child.signalCode === null) child.kill("SIGTERM");
    }
    await Promise.all(
      [workerProcess, apiProcess].filter(Boolean).map(
        (child) =>
          new Promise((done) => {
            if (child.exitCode !== null || child.signalCode !== null) return done();
            child.once("exit", done);
            setTimeout(() => {
              child.kill("SIGKILL");
              done();
            }, 5000).unref();
          }),
      ),
    );
  };
  const close = async () => {
    await stopRoles();
    await tls?.close().catch(() => undefined);
    await web?.close().catch(() => undefined);
    await pool?.end().catch(() => undefined);
    await postgres?.stop().catch(() => undefined);
    await rm(runtime, { recursive: true, force: true });
  };
  try {
    postgres = await new PostgreSqlContainer(POSTGRES_IMAGE)
      .withDatabase(DATABASE)
      .withUsername("postgres")
      .withPassword(ROOT_PASSWORD)
      .start();
    const database = {
      host: postgres.getHost(),
      port: postgres.getPort(),
      database: DATABASE,
      user: "postgres",
      password: ROOT_PASSWORD,
      max: 8,
      connectionTimeoutMillis: 10_000,
      applicationName: "riskflow-guangbai-empty-acceptance",
    };
    pool = new Pool(database);
    const descriptors = await createPostgresMigrationProvider({
      migrationRoot: MIGRATION_ROOT,
    }).getDescriptors();
    const finalMigrationVersion = descriptors.at(-1)?.sequenceText;
    assert(
      finalMigrationVersion && /^\d{6}$/.test(finalMigrationVersion),
      "ACCEPTANCE_MIGRATION_VERSION_MISSING",
    );

    const apiPort = await freePort();
    web = await serveWebAndApi(apiPort);
    tls = await startLoopbackTlsTermination(web.origin);
    const files = await makeDeploymentFiles(
      runtime,
      database,
      tls.origin,
      apiPort,
      finalMigrationVersion,
    );
    await writeFile(join(batch, "release-manifest.json"), JSON.stringify(files.manifest, null, 2), {
      flag: "wx",
      mode: 0o600,
    });
    const roleConnections = {
      migratorRoleName: "riskflow_migrator_login",
      appRoleName: "riskflow_app_login",
      workerRoleName: "riskflow_outbox_worker_login",
      checkpointerRoleName: "riskflow_checkpointer_login",
      deploymentOperatorRoleName: "riskflow_deployment_operator_login",
    };
    const passwords = Object.fromEntries(
      Object.keys(roleConnections).map((key) => [key, ROLE_PASSWORD]),
    );
    const init = await initializeDeploymentV1({
      config: files.config,
      migrationConnection: database,
      migrationRoot: MIGRATION_ROOT,
      finalMigrationVersion,
      loginPasswords: passwords,
      checkpointerConnection: {
        ...database,
        user: roleConnections.checkpointerRoleName,
        password: ROLE_PASSWORD,
      },
      initialAdministrator: {
        loginName: INITIAL_LOGIN,
        displayName: "广白验收初始管理员",
        password: await readFile(files.administratorPath, "utf8"),
      },
    });
    assert(init.initialAdministratorCreated, "ACCEPTANCE_INITIAL_ADMINISTRATOR_NOT_CREATED");
    const emptyResult = await assertEmptyDatabase(pool);

    const startRoles = async (configFile) => {
      apiProcess = await startRole("api", configFile, files.manifestFile);
      workerProcess = await startRole("worker", configFile, files.manifestFile);
    };
    await startRoles(files.configFile);
    const checked = selfcheckMode ? await selfcheck(tls.origin) : null;
    const environment = {
      schemaVersion: 1,
      baseUrl: tls.origin,
      buildIdentity: {
        codeCommit: files.manifest.codeCommit,
        releaseId: files.manifest.releaseId,
        webEntrySha256: files.manifest.artifacts[0].sha256,
      },
      migrationVersion: finalMigrationVersion,
      postgresImage: POSTGRES_IMAGE,
      initialization: {
        initialAdministratorCreated: init.initialAdministratorCreated,
        createdLoginRoles: init.createdLoginRoles.length,
        appliedMigrationCount: init.appliedMigrations.length,
      },
      emptyAssertions: emptyResult,
      selfcheck: checked,
      startedAt: new Date().toISOString(),
    };
    await writeFile(join(batch, "environment.json"), `${JSON.stringify(environment, null, 2)}\n`, {
      flag: "wx",
      mode: 0o600,
    });
    process.stdout.write(
      `${JSON.stringify({ baseUrl: environment.baseUrl, environmentFile: join(batch, "environment.json"), selfcheck: selfcheckMode })}\n`,
    );
    if (selfcheckMode) return;
    process.stdout.write(
      JSON.stringify({
        pid: process.pid,
        login: INITIAL_LOGIN,
        passwordFile: files.administratorPath,
        configFile: files.configFile,
        tlsCaPath: tls.certPath,
      }) + "\n",
    );
    let activeConfig = files.configFile;
    let pending;
    const reload = async () => {
      const candidate = JSON.parse(await readFile(join(runtime, "business.json"), "utf8"));
      // 只接入本次开通工程的业务配置，保留初始化时的库、会话和监听地址。
      const next = { ...files.config };
      for (const key of [
        "policyCatalog",
        "models",
        "sourceIngestionBindings",
        "projectBindings",
        "governancePreparationBindings",
        "retrievalQuality",
        "documentConversion",
      ]) {
        if (key in candidate) next[key] = candidate[key];
      }
      next.database = {
        ...next.database,
        secretFileRefs: [
          ...next.database.secretFileRefs,
          ...(candidate.database?.secretFileRefs ?? []),
        ],
      };
      const configFile = join(runtime, `active-${Date.now()}.json`);
      await writeFile(configFile, JSON.stringify(next), { flag: "wx", mode: 0o600 });
      for (const role of ["api", "worker"])
        await loadDeploymentFoundationInputV1({
          role,
          configFile,
          manifestFile: files.manifestFile,
        });
      await stopRoles();
      try {
        await startRoles(configFile);
        activeConfig = configFile;
        process.stdout.write(
          JSON.stringify({ activeConfig, projects: next.projectBindings.length }) + "\n",
        );
      } catch {
        await stopRoles();
        await startRoles(activeConfig);
        throw new Error("ACCEPTANCE_RELOAD_FAILED");
      }
    };
    const onReload = () => {
      if (!pending)
        pending = reload()
          .catch(() => process.stderr.write("ACCEPTANCE_RELOAD_FAILED\n"))
          .finally(() => {
            pending = undefined;
          });
    };
    process.on("SIGHUP", onReload);
    await new Promise((done) => {
      process.once("SIGINT", done);
      process.once("SIGTERM", done);
    });
    process.off("SIGHUP", onReload);
    await pending;
  } finally {
    await close();
  }
}

main().catch((error) => {
  process.stderr.write(`${error?.message ?? "ACCEPTANCE_ENVIRONMENT_FAILED"}\n`);
  process.exitCode = 1;
});
