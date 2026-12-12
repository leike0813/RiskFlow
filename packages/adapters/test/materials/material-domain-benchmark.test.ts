/**
 * 资料领域基准（IP-13/13.2）：真实 PostgreSQL 上的公共+工程混合规模、多解析历史与影响分页。
 *
 * 数据边界：规模数据为合成资料样本（明确标注，待甲方复核）；迁移后的历史原件与解析登记
 * 沿既有 materials fixture 的正式登记。授权门槛（预热 200 次、p95≤100ms）仍由既有 auth
 * 基准负责，本文件不复制该基准，只记录资料读路径的 p50/p95、适配器 SQL 往返次数、
 * 授权复验次数与 EXPLAIN 实际扫描行数。
 */
import { createHash } from "node:crypto";

import { Kysely, PostgresDialect, sql, type LogEvent } from "kysely";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  MaterialOriginalRefV1Schema,
  type OwnerScopeV2,
  type MaterialParseResultRefV1,
} from "@riskflow/contracts/common";
import {
  MaterialCatalogQueryV1Schema,
  type MaterialCatalogEntryV1,
  type MaterialCatalogQueryV1,
} from "@riskflow/contracts/materials";
import { MaterialDocumentQueryV1Schema } from "@riskflow/contracts/engineering-workspace";
import type { AuthorizationContextV2, SpatialScopeRefV1 } from "@riskflow/contracts/ports";

import {
  PostgresMaterialCatalogReaderV1,
  PostgresMaterialStoreV1,
} from "../../src/materials/postgres-material-store.js";
import { PostgresMaterialPublicationReaderV1 } from "../../src/knowledge-governance/postgres-knowledge-governance-read.js";
import { PostgresProjectRuleStoreV1 } from "../../src/project-rules/postgres-project-rule-store.js";
import {
  bootstrapInitialSystemAdministrator,
  createPostgresLocalIdentityAccess,
  type PostgresLocalIdentityAccess,
} from "../../src/auth/index.js";
import type { PostgresDatabase } from "../../src/postgres/types.js";
import { seedLegacyMaterialSnapshot, startMaterialMigrationFixture } from "./fixture.js";

const CLOCK = new Date("2030-01-01T00:00:00.000Z");
const now = () => new Date(CLOCK);

const ADMIN_ACCOUNT = "benchmark-admin-account";
const ADMIN_PASSWORD = "benchmark-admin-password-v1";
const MANAGER_PASSWORD = "benchmark-manager-password-v1";
const MANAGER_PASSWORD_CHANGED = "benchmark-manager-password-changed-v1";
// 工程登记沿既有 fixture 的历史工程（真实迁移行）；C06 访问面沿同一工程标识开通。
const PROJECT_ID = "legacy-project";

const PUBLIC_PREFIX = "bench-public";
const PROJECT_PREFIX = "bench-project";
const PUBLIC_PHASE_A = 180;
const PUBLIC_PHASE_B = 180;
const PROJECT_MATERIALS = 120;
const PARSES_PER_MATERIAL = 4;
const IMPACT_PHASE_A = 200;
const IMPACT_PHASE_B = 2000;
const SAME_SCOPE_BACKLOG = 500;
const RULE_RELEASE_COUNT = 5;
const RULE_SCOPE_COUNT = 8;
const MAX_PAGE = 50;
const CATEGORIES = ["standard", "reference", "engineering", "monitoring"] as const;

interface CapturedQuery {
  readonly sql: string;
  readonly parameters: readonly unknown[];
}

interface Measurement {
  readonly p50Ms: number;
  readonly p95Ms: number;
  /** 适配器连接上的 SQL 往返次数（单次采样，不含授权服务自己的连接）。 */
  readonly adapterQueryCount: number;
  /** 授权复验次数（单次采样）。 */
  readonly authorizationCount: number;
  readonly captured: readonly CapturedQuery[];
}

interface ExplainNode {
  readonly "Actual Rows"?: number;
  readonly "Actual Loops"?: number;
  readonly "Rows Removed by Filter"?: number;
  readonly "Rows Removed by Index Recheck"?: number;
  readonly "Rows Removed by Join Filter"?: number;
  readonly Plans?: readonly ExplainNode[];
}

interface ExplainSummary {
  /** 查询交付给上层的行数。 */
  readonly rootRows: number;
  /** 实际扫描节点 examined 的行数（按循环次数展开）。 */
  readonly scannedRows: number;
}

const percentile = (values: readonly number[], ratio: number): number => {
  const sorted = [...values].sort((left, right) => left - right);
  if (!sorted.length) return 0;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * ratio) - 1));
  return sorted[index]!;
};

const summarizePlan = (node: ExplainNode): ExplainSummary => {
  const rows = (node["Actual Rows"] ?? 0) * (node["Actual Loops"] ?? 1);
  const children = node.Plans ?? [];
  const removed =
    ((node["Rows Removed by Filter"] ?? 0) +
      (node["Rows Removed by Index Recheck"] ?? 0) +
      (node["Rows Removed by Join Filter"] ?? 0)) *
    (node["Actual Loops"] ?? 1);
  return {
    rootRows: rows,
    scannedRows: children.length
      ? children.reduce((sum, child) => sum + summarizePlan(child).scannedRows, 0) + removed
      : rows + removed,
  };
};

const createQueryRecorder = () => {
  const captured: CapturedQuery[] = [];
  let active = false;
  return {
    captured,
    start() {
      captured.length = 0;
      active = true;
    },
    stop() {
      active = false;
    },
    log(event: LogEvent) {
      if (!active || event.level !== "query") return;
      captured.push({ sql: event.query.sql, parameters: [...event.query.parameters] });
    },
  };
};

describe.sequential("资料领域真实规模基准", () => {
  let fixture: Awaited<ReturnType<typeof startMaterialMigrationFixture>>;
  let benchDb: Kysely<PostgresDatabase>;
  let benchPool: Pool;
  let access: PostgresLocalIdentityAccess;
  let catalog: PostgresMaterialCatalogReaderV1;
  let store: PostgresMaterialStoreV1;
  let ruleStore: PostgresProjectRuleStoreV1;
  let rootScopeRef: SpatialScopeRefV1;
  let managerAuthorization: AuthorizationContextV2;
  const recorder = createQueryRecorder();
  let authorizationCount = 0;

  const measure = async (
    operation: () => Promise<void>,
    options: { readonly samples?: number; readonly warmup?: number } = {},
  ): Promise<Measurement> => {
    const samples = options.samples ?? 10;
    const warmup = options.warmup ?? 2;
    for (let index = 0; index < warmup; index += 1) await operation();
    const durations: number[] = [];
    const adapterQueryCounts: number[] = [];
    const authorizationCounts: number[] = [];
    let captured: readonly CapturedQuery[] = [];
    for (let index = 0; index < samples; index += 1) {
      recorder.start();
      authorizationCount = 0;
      const started = performance.now();
      await operation();
      durations.push(performance.now() - started);
      recorder.stop();
      adapterQueryCounts.push(recorder.captured.length);
      authorizationCounts.push(authorizationCount);
      captured = [...recorder.captured];
    }
    return {
      p50Ms: percentile(durations, 0.5),
      p95Ms: percentile(durations, 0.95),
      adapterQueryCount: Math.max(...adapterQueryCounts),
      authorizationCount: Math.max(...authorizationCounts),
      captured,
    };
  };

  /** 对真实执行过的同一语句做 EXPLAIN ANALYZE，只读且不改优化器配置。 */
  const explainQuery = async (query: CapturedQuery): Promise<ExplainSummary> => {
    const result = await benchPool.query<{
      readonly "QUERY PLAN": readonly { readonly Plan: ExplainNode }[];
    }>("EXPLAIN (ANALYZE, FORMAT JSON) " + query.sql, [...query.parameters]);
    const plan = result.rows[0]?.["QUERY PLAN"]?.[0]?.Plan;
    return plan === undefined ? { rootRows: 0, scannedRows: 0 } : summarizePlan(plan);
  };

  /** 先真实执行一次再取其首条语句做 EXPLAIN，避免凭空构造 SQL。 */
  const firstQueryOf = async (operation: () => Promise<void>): Promise<CapturedQuery> => {
    const measurement = await measure(operation, { samples: 1, warmup: 0 });
    return measurement.captured[0]!;
  };

  const readCatalogPages = async (
    ownerScope: OwnerScopeV2,
    query: Omit<MaterialCatalogQueryV1, "cursor">,
  ): Promise<MaterialCatalogEntryV1[]> => {
    const items: MaterialCatalogEntryV1[] = [];
    let cursor: string | undefined;
    for (let pageNumber = 0; pageNumber < 100; pageNumber += 1) {
      const page = await catalog.readCatalogCandidates(ownerScope, {
        ...query,
        ...(cursor === undefined ? {} : { cursor }),
      });
      items.push(...page.items);
      if (page.nextCursor === undefined) return items;
      expect(page.items.length).toBeLessThanOrEqual(query.limit);
      expect(page.nextCursor).not.toBe(cursor);
      cursor = page.nextCursor;
    }
    throw new Error("目录分页未收敛");
  };

  const seedMaterials = async (input: {
    readonly prefix: string;
    readonly start: number;
    readonly count: number;
    readonly ownerNamespace: string;
    readonly ownerKind: "system" | "project";
    readonly projectId: string | null;
    readonly categories: readonly string[];
    readonly placementScopeRef?: SpatialScopeRefV1;
  }) => {
    const items = [];
    const originals = [];
    const metadata = [];
    const parses = [];
    const placements = [];
    for (let index = input.start; index < input.start + input.count; index += 1) {
      const materialId = input.prefix + "-" + String(index).padStart(4, "0");
      const hash = createHash("sha256").update(materialId).digest("hex");
      const originalVersionId = "sha256:" + hash;
      const category = input.categories[index % input.categories.length]!;
      items.push({
        material_id: materialId,
        owner_namespace: input.ownerNamespace,
        owner_kind: input.ownerKind,
        project_id: input.projectId,
        category,
        revision: 1,
        created_by: ADMIN_ACCOUNT,
        created_at: CLOCK,
      });
      originals.push({
        original_id: materialId,
        version_id: originalVersionId,
        material_id: materialId,
        content_sha256: hash,
        artifact_ref: JSON.stringify({
          kind: "content-artifact",
          reference: { entityId: materialId + "-original", versionId: "1" },
        }),
        file_name: materialId + ".txt",
        media_type: "text/plain",
        byte_length: 256,
        recorded_at: CLOCK,
      });
      metadata.push({
        material_id: materialId,
        revision: 1,
        metadata: JSON.stringify({
          materialId,
          revision: 1,
          name: "合成资料样本 " + index,
          documentType: "synthetic-sample",
          audit: {
            actorId: ADMIN_ACCOUNT,
            action: "materials.synthetic-benchmark-seed",
            recordedAt: CLOCK.toISOString(),
          },
        }),
        recorded_at: CLOCK,
      });
      for (let sequence = 1; sequence <= PARSES_PER_MATERIAL; sequence += 1) {
        const parseResultId = materialId + "-parse-" + sequence;
        parses.push({
          parse_result_id: parseResultId,
          version_id: "1",
          original_id: materialId,
          original_version_id: originalVersionId,
          owner_namespace: input.ownerNamespace,
          request_id: parseResultId,
          request_sequence: sequence,
          status: "succeeded" as const,
          result: JSON.stringify({
            parseResultRef: {
              kind: "material-parse-result",
              reference: { entityId: parseResultId, versionId: "1" },
            },
            originalRef: {
              kind: "material-original",
              reference: { entityId: materialId, versionId: originalVersionId },
            },
            contentHash: hash,
            parserRef: { entityId: "benchmark-parser", versionId: "1" },
            policyRef: { entityId: "benchmark-parser-policy", versionId: "1" },
            requestId: parseResultId,
            requestSequence: sequence,
            requestedAt: CLOCK.toISOString(),
            status: "succeeded",
            completedAt: CLOCK.toISOString(),
            documentArtifactRef: {
              kind: "content-artifact",
              reference: { entityId: materialId + "-document-" + sequence, versionId: "1" },
            },
            jsonLdArtifactRef: {
              kind: "content-artifact",
              reference: { entityId: materialId + "-jsonld-" + sequence, versionId: "1" },
            },
            segmentSetRef: { entityId: materialId + "-segments-" + sequence, versionId: "1" },
          }),
          requested_at: CLOCK,
          completed_at: CLOCK,
        });
      }
      if (input.placementScopeRef !== undefined) {
        placements.push({
          material_id: materialId,
          revision: 1,
          project_id: input.projectId!,
          status: "active" as const,
          spatial_scope_refs: JSON.stringify([input.placementScopeRef]),
          audit: JSON.stringify({
            actorId: ADMIN_ACCOUNT,
            action: "materials.synthetic-benchmark-placement",
            recordedAt: CLOCK.toISOString(),
          }),
        });
      }
    }
    const chunk = async <T>(values: T[], insert: (batch: T[]) => Promise<unknown>) => {
      for (let index = 0; index < values.length; index += 200) {
        await insert(values.slice(index, index + 200));
      }
    };
    await chunk(items, async (batch) => {
      await benchDb.insertInto("business.material_items").values(batch).execute();
    });
    await chunk(originals, async (batch) => {
      await benchDb.insertInto("business.material_originals").values(batch).execute();
    });
    await chunk(metadata, async (batch) => {
      await benchDb.insertInto("business.material_metadata_revisions").values(batch).execute();
    });
    await chunk(parses, async (batch) => {
      await benchDb.insertInto("business.material_parse_results").values(batch).execute();
    });
    await chunk(placements, async (batch) => {
      await benchDb.insertInto("business.material_placements").values(batch).execute();
    });
  };

  const seedImpacts = async (
    start: number,
    count: number,
    scopeFor: (index: number) => number = (index) => index % RULE_SCOPE_COUNT,
  ) => {
    const impacts = [];
    for (let index = start; index < start + count; index += 1) {
      impacts.push({
        impact_id: "bench-impact-" + String(index).padStart(6, "0"),
        project_id: PROJECT_ID,
        source_event_id: "bench-source-event-" + index,
        release_id: "bench-release-" + (index % RULE_RELEASE_COUNT),
        release_version_id: "1",
        scope_id: "bench-scope-" + scopeFor(index),
        reason_code: index % 3 === 0 ? "parse-corrected" : "source-changed",
        source_ref: JSON.stringify({
          kind: "source-version",
          reference: { entityId: "bench-source-" + index, versionId: "1" },
        }),
        resolution_release_ref: null,
        recorded_at: CLOCK,
        severity: "new-preparation" as const,
        rule_ids: JSON.stringify(["bench-rule-" + (index % 3)]),
        previous_source_refs: JSON.stringify([]),
        new_source_refs: JSON.stringify([{ entityId: "bench-source-" + index, versionId: "1" }]),
        source_event: null,
      });
    }
    for (let index = 0; index < impacts.length; index += 200) {
      await benchDb
        .insertInto("business.project_rule_impacts")
        .values(impacts.slice(index, index + 200))
        .execute();
    }
  };

  /** 只收集新种子表的统计，让 EXPLAIN 反映真实规模；不改优化器配置。 */
  const analyzeSeededTables = async () => {
    await sql`ANALYZE business.material_items, business.material_originals,
      business.material_metadata_revisions, business.material_parse_results,
      business.material_placements, business.project_rule_impacts,
      business.project_rule_input_ranges`.execute(fixture.runtime.db);
  };

  // 规则输入范围：每个（发布、范围）组合登记根空间范围，供影响页按范围复验。
  const seedRuleInputRanges = async () => {
    const ranges = [];
    for (let releaseIndex = 0; releaseIndex < RULE_RELEASE_COUNT; releaseIndex += 1) {
      for (let scopeIndex = 0; scopeIndex < RULE_SCOPE_COUNT; scopeIndex += 1) {
        ranges.push({
          project_id: PROJECT_ID,
          release_id: "bench-release-" + releaseIndex,
          release_version_id: "1",
          scope_id: "bench-scope-" + scopeIndex,
          spatial_scope_id: rootScopeRef.reference.entityId,
          material_role: "project-fact",
          catalog_revision: 0,
          input_manifest_ref: JSON.stringify({
            kind: "rule-compilation-manifest",
            reference: { entityId: "benchmark-manifest", versionId: "1" },
          }),
          members_indexed: true,
        });
      }
    }
    await benchDb.insertInto("business.project_rule_input_ranges").values(ranges).execute();
  };

  beforeAll(async () => {
    fixture = await startMaterialMigrationFixture(67);
    // 既有 fixture 的历史登记：迁移后形成真实原件与两次解析成果。
    await seedLegacyMaterialSnapshot(fixture);
    // 迁移到当前最新：成员修订角色已按单值角色模型落库，开通工程写入的是新角色名。
    await fixture.migrateTo(76);

    benchPool = new Pool(fixture.postgres.app);
    benchDb = new Kysely<PostgresDatabase>({
      dialect: new PostgresDialect({ pool: benchPool }),
      log: (event) => recorder.log(event),
    });

    await bootstrapInitialSystemAdministrator({
      connection: fixture.postgres.migrator,
      loginName: "bench-admin",
      displayName: "基准管理员",
      password: ADMIN_PASSWORD,
      accountId: ADMIN_ACCOUNT,
      now,
    });
    access = createPostgresLocalIdentityAccess({
      ...fixture.postgres.app,
      hmacKey: new Uint8Array(32).fill(11),
      keyVersion: "material-domain-benchmark",
      now,
    });
    const adminLogin = await access.login({
      kind: "login",
      loginAttemptId: "benchmark-admin-login",
      loginName: "bench-admin",
      password: ADMIN_PASSWORD,
    });
    const adminSession = await access.changePassword({
      kind: "change-password",
      sessionToken: adminLogin.sessionToken,
      newPassword: "benchmark-admin-password-changed-v1",
    });
    const managerAccount = await access.administerIdentity({
      kind: "create-account",
      commandId: "benchmark-create-manager",
      idempotencyKey: "benchmark-create-manager",
      expectedVersion: "none",
      authorizationContextRef: adminSession.systemAdministrationContextRef!,
      loginName: "bench-manager",
      displayName: "基准风险经理",
      password: MANAGER_PASSWORD,
    });
    await access.administerProject({
      kind: "open-project",
      projectId: PROJECT_ID,
      commandId: "benchmark-open-project",
      idempotencyKey: "benchmark-open-project",
      expectedVersion: "none",
      authorizationContextRef: adminSession.systemAdministrationContextRef!,
      initialRiskManagerAccountId: managerAccount.resultRef.entityId,
    });
    const root = await fixture.postgres.adminPool.query<{
      scope_id: string;
      revision_id: string;
    }>(
      "SELECT scope.scope_id, scope.current_revision_id AS revision_id FROM business.access_spatial_scopes scope WHERE scope.project_id = $1",
      [PROJECT_ID],
    );
    if (root.rows.length !== 1) throw new Error("基准工程缺少根空间范围");
    rootScopeRef = {
      kind: "spatial-scope",
      reference: {
        entityId: root.rows[0]!.scope_id,
        versionId: root.rows[0]!.revision_id,
      },
    };
    const managerLogin = await access.login({
      kind: "login",
      loginAttemptId: "benchmark-manager-login",
      loginName: "bench-manager",
      password: MANAGER_PASSWORD,
    });
    const managerSession = await access.changePassword({
      kind: "change-password",
      sessionToken: managerLogin.sessionToken,
      newPassword: MANAGER_PASSWORD_CHANGED,
    });
    const authorization = await access.authorize({
      invocation: { kind: "human-session", sessionToken: managerSession.sessionToken },
      invocationId: "benchmark-authorize-governance-read",
      projectId: PROJECT_ID,
      branch: "knowledge-modeling.governance-read",
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
    });
    managerAuthorization = authorization.context;

    catalog = new PostgresMaterialCatalogReaderV1(
      benchDb,
      new PostgresMaterialPublicationReaderV1(benchDb, now),
    );
    store = new PostgresMaterialStoreV1(benchDb);
    const unused = (name: string) => () => {
      throw new Error(name + " 不在资料基准范围");
    };
    type RuleStoreOptions = ConstructorParameters<typeof PostgresProjectRuleStoreV1>[0];
    ruleStore = new PostgresProjectRuleStoreV1({
      db: benchDb,
      transactionUnit: {
        execute: unused("transactionUnit"),
      } as unknown as RuleStoreOptions["transactionUnit"],
      artifacts: { open: unused("artifacts") } as unknown as RuleStoreOptions["artifacts"],
      artifactReferences: {
        assertUsable: unused("artifactReferences"),
      } as unknown as RuleStoreOptions["artifactReferences"],
      access: {
        verify: (request) => {
          authorizationCount += 1;
          return access.verify(request);
        },
        readCurrentSpatialScopeRef: (projectId, scopeId) => {
          authorizationCount += 1;
          return access.readCurrentSpatialScopeRef(projectId, scopeId);
        },
      },
      tasks: { getTask: unused("tasks") } as unknown as RuleStoreOptions["tasks"],
      runs: {
        readLatestRunState: unused("runs"),
      } as unknown as RuleStoreOptions["runs"],
      now,
    });

    await seedMaterials({
      prefix: PUBLIC_PREFIX,
      start: 0,
      count: PUBLIC_PHASE_A,
      ownerNamespace: "riskflow-system",
      ownerKind: "system",
      projectId: null,
      categories: ["standard", "reference"],
    });
    await seedMaterials({
      prefix: PROJECT_PREFIX,
      start: 0,
      count: PROJECT_MATERIALS,
      ownerNamespace: PROJECT_ID,
      ownerKind: "project",
      projectId: PROJECT_ID,
      categories: ["engineering", "monitoring"],
      placementScopeRef: rootScopeRef,
    });
    await seedImpacts(0, IMPACT_PHASE_A);
    await seedRuleInputRanges();
    await analyzeSeededTables();
    console.log(
      "[资料基准] 数据边界：迁移历史原件与解析为既有 fixture 正式登记；" +
        "规模资料、解析历史与影响行为合成样本（待甲方复核），未执行真实文件转换。",
    );
  }, 600_000);

  afterAll(async () => {
    await access?.close().catch(() => undefined);
    await benchDb?.destroy().catch(() => undefined);
    await fixture?.close();
  });

  it("公共与工程目录分页恒定受限，目录规模增长不改变单页工作量", async () => {
    expect(() => MaterialCatalogQueryV1Schema.parse({ limit: MAX_PAGE + 1 })).toThrow();
    expect(() =>
      MaterialDocumentQueryV1Schema.parse({
        kind: "parses",
        limit: MAX_PAGE + 1,
      }),
    ).toThrow();

    const publicBefore = await measure(
      async () => {
        await catalog.readCatalogCandidates({ kind: "system" }, { limit: MAX_PAGE });
      },
      { samples: 8, warmup: 2 },
    );
    const publicPage = await catalog.readCatalogCandidates({ kind: "system" }, { limit: MAX_PAGE });
    expect(publicPage.items).toHaveLength(MAX_PAGE);
    expect(publicPage.items.every((entry) => entry.item.ownerScope.kind === "system")).toBe(true);
    const publicScannedBefore = await explainQuery(publicBefore.captured[0]!);
    const sparseQuery = { limit: MAX_PAGE, search: "absent%_literal" };
    const sparseBefore = await measure(
      async () => {
        const page = await catalog.readCatalogCandidates({ kind: "system" }, sparseQuery);
        expect(page.items).toEqual([]);
        expect(page.nextCursor).toBeDefined();
      },
      { samples: 6, warmup: 1 },
    );
    const sparseScanBefore = await explainQuery(sparseBefore.captured[0]!);

    await seedMaterials({
      prefix: PUBLIC_PREFIX,
      start: PUBLIC_PHASE_A,
      count: PUBLIC_PHASE_B,
      ownerNamespace: "riskflow-system",
      ownerKind: "system",
      projectId: null,
      categories: ["standard", "reference"],
    });
    await analyzeSeededTables();

    const publicAfter = await measure(
      async () => {
        await catalog.readCatalogCandidates({ kind: "system" }, { limit: MAX_PAGE });
      },
      { samples: 8, warmup: 2 },
    );
    const publicPageAfter = await catalog.readCatalogCandidates(
      { kind: "system" },
      { limit: MAX_PAGE },
    );
    expect(publicPageAfter.items).toHaveLength(MAX_PAGE);
    const publicScannedAfter = await explainQuery(publicAfter.captured[0]!);
    const sparseAfter = await measure(
      async () => {
        await catalog.readCatalogCandidates({ kind: "system" }, sparseQuery);
      },
      { samples: 6, warmup: 1 },
    );
    const sparseScanAfter = await explainQuery(sparseAfter.captured[0]!);
    expect(sparseAfter.adapterQueryCount).toBe(1);
    expect(sparseScanBefore.scannedRows).toBeLessThanOrEqual(MAX_PAGE * 8);
    expect(sparseScanAfter.scannedRows).toBeLessThanOrEqual(MAX_PAGE * 8);
    console.log("[资料基准] 稀疏搜索", {
      before: { p50: sparseBefore.p50Ms, p95: sparseBefore.p95Ms, ...sparseScanBefore },
      after: { p50: sparseAfter.p50Ms, p95: sparseAfter.p95Ms, ...sparseScanAfter },
    });

    // 单页工作量只随页大小变化，不随目录规模变化。
    expect(publicAfter.adapterQueryCount).toBe(publicBefore.adapterQueryCount);
    expect(publicAfter.authorizationCount).toBe(publicBefore.authorizationCount);

    // 页大小是唯一影响单页工作量的请求参数：更小页仍走同一条目录 SQL 且从头返回。
    const publicSmallPage = await catalog.readCatalogCandidates({ kind: "system" }, { limit: 10 });
    expect(publicSmallPage.items).toHaveLength(10);
    expect(publicSmallPage.items[0]?.item.materialId).toBe(
      publicPageAfter.items[0]?.item.materialId,
    );

    const projectPage = await measure(
      async () => {
        await catalog.readCatalogCandidates(
          { kind: "project", projectId: PROJECT_ID },
          { limit: MAX_PAGE },
        );
      },
      { samples: 8, warmup: 2 },
    );
    const projectEntries = await catalog.readCatalogCandidates(
      { kind: "project", projectId: PROJECT_ID },
      { limit: MAX_PAGE },
    );
    expect(projectEntries.items.length).toBeLessThanOrEqual(MAX_PAGE);
    expect(
      projectEntries.items.every(
        (entry) =>
          entry.item.ownerScope.kind === "project" &&
          entry.item.ownerScope.projectId === PROJECT_ID,
      ),
    ).toBe(true);
    const projectScanned = await explainQuery(projectPage.captured[0]!);

    console.log(
      "[资料基准] 目录分页：公共 " +
        PUBLIC_PHASE_A +
        " → " +
        (PUBLIC_PHASE_A + PUBLIC_PHASE_B) +
        " 条资料，单页 " +
        MAX_PAGE +
        " 条；公共 p50=" +
        publicBefore.p50Ms.toFixed(1) +
        "ms/p95=" +
        publicBefore.p95Ms.toFixed(1) +
        "ms → p50=" +
        publicAfter.p50Ms.toFixed(1) +
        "ms/p95=" +
        publicAfter.p95Ms.toFixed(1) +
        "ms；单页适配器 SQL 往返 " +
        publicBefore.adapterQueryCount +
        " → " +
        publicAfter.adapterQueryCount +
        "；EXPLAIN 公共 扫描行数 " +
        publicScannedBefore.scannedRows +
        " → " +
        publicScannedAfter.scannedRows +
        "（交付 " +
        publicScannedAfter.rootRows +
        " 行），工程 扫描行数 " +
        projectScanned.scannedRows +
        "（交付 " +
        projectScanned.rootRows +
        " 行）",
    );
  }, 300_000);

  it("精确解析历史跨多解析稳定且不重复", async () => {
    // 迁移后的历史登记：同一原件两次解析成果（真实迁移行）。
    const legacyRow = await benchDb
      .selectFrom("business.material_originals")
      .select(["original_id", "version_id"])
      .where("material_id", "=", "legacy-material")
      .executeTakeFirst();
    if (legacyRow === undefined) throw new Error("历史工程缺少迁移后的原件登记");
    const legacyOriginal = MaterialOriginalRefV1Schema.parse({
      kind: "material-original",
      reference: { entityId: legacyRow.original_id, versionId: legacyRow.version_id },
    });
    const legacyHistory = await store.readParseHistory(legacyOriginal, undefined, MAX_PAGE);
    expect(legacyHistory.length).toBeGreaterThanOrEqual(2);

    const syntheticOriginal = MaterialOriginalRefV1Schema.parse({
      kind: "material-original",
      reference: {
        entityId: PUBLIC_PREFIX + "-0000",
        versionId:
          "sha256:" +
          createHash("sha256")
            .update(PUBLIC_PREFIX + "-0000")
            .digest("hex"),
      },
    });
    const collect = async () => {
      const pages: string[] = [];
      let after: MaterialParseResultRefV1 | undefined;
      for (let round = 0; round < 10; round += 1) {
        const page = await store.readParseHistory(syntheticOriginal, after, 2);
        expect(page.length).toBeLessThanOrEqual(2);
        if (!page.length) break;
        pages.push(...page.map((entry) => entry.parseResultRef.reference.entityId));
        after = page.at(-1)!.parseResultRef;
      }
      return pages;
    };
    const first = await collect();
    const second = await collect();
    expect(first).toHaveLength(PARSES_PER_MATERIAL);
    expect(new Set(first).size).toBe(first.length);
    expect(second).toEqual(first);
    // 精确读取：只返回该原件的解析成果，不混入其它原件。
    expect(first.every((id) => id.startsWith(PUBLIC_PREFIX + "-0000-parse-"))).toBe(true);
    const other = await store.readParseHistory(
      MaterialOriginalRefV1Schema.parse({
        kind: "material-original",
        reference: {
          entityId: PUBLIC_PREFIX + "-0001",
          versionId:
            "sha256:" +
            createHash("sha256")
              .update(PUBLIC_PREFIX + "-0001")
              .digest("hex"),
        },
      }),
      undefined,
      MAX_PAGE,
    );
    expect(
      other.every((entry) => entry.originalRef.reference.entityId === PUBLIC_PREFIX + "-0001"),
    ).toBe(true);

    const historyRead = await measure(
      async () => {
        await store.readParseHistory(syntheticOriginal, undefined, MAX_PAGE);
      },
      { samples: 8, warmup: 2 },
    );
    const scanned = await explainQuery(historyRead.captured[0]!);
    // 读取单个原件的解析历史只扫描该原件的解析行，不随全库解析总量增长。
    expect(scanned.scannedRows).toBeLessThanOrEqual(PARSES_PER_MATERIAL * 4);
    console.log(
      "[资料基准] 解析历史：单原件 " +
        PARSES_PER_MATERIAL +
        " 次解析，历史登记 " +
        legacyHistory.length +
        " 次；p50=" +
        historyRead.p50Ms.toFixed(1) +
        "ms/p95=" +
        historyRead.p95Ms.toFixed(1) +
        "ms，适配器 SQL 往返 " +
        historyRead.adapterQueryCount +
        "，EXPLAIN 扫描行数 " +
        scanned.scannedRows +
        "（交付 " +
        scanned.rootRows +
        " 行）",
    );
  }, 300_000);

  it("目录分页按四类合并，搜索跨页无遗漏无重复", async () => {
    const projectScope = { kind: "project", projectId: PROJECT_ID } as const;
    const allPages = await readCatalogPages(projectScope, { limit: 37 });
    expect(allPages.length).toBeGreaterThan(PROJECT_MATERIALS);
    expect(new Set(allPages.map((entry) => entry.item.materialId)).size).toBe(allPages.length);
    expect(allPages.map((entry) => entry.item.materialId)).toEqual(
      allPages.map((entry) => entry.item.materialId).toSorted(),
    );

    const categoryPages = (
      await Promise.all(
        CATEGORIES.map((category) => readCatalogPages(projectScope, { category, limit: 23 })),
      )
    ).flat();
    expect(new Set(categoryPages.map((entry) => entry.item.materialId)).size).toBe(
      categoryPages.length,
    );
    expect(categoryPages.map((entry) => entry.item.materialId).toSorted()).toEqual(
      allPages.map((entry) => entry.item.materialId),
    );

    const search = "合成资料样本 1";
    const matches = (entry: MaterialCatalogEntryV1) => entry.metadata.name.includes(search);
    const searchPages = await readCatalogPages(projectScope, {
      search,
      limit: 7,
    });
    expect(searchPages.length).toBeGreaterThan(7);
    expect(new Set(searchPages.map((entry) => entry.item.materialId)).size).toBe(
      searchPages.length,
    );
    expect(searchPages.map((entry) => entry.item.materialId)).toEqual(
      allPages.filter(matches).map((entry) => entry.item.materialId),
    );

    const monitoringSearch = await readCatalogPages(projectScope, {
      category: "monitoring",
      search,
      limit: 7,
    });
    expect(monitoringSearch.map((entry) => entry.item.materialId)).toEqual(
      allPages
        .filter((entry) => entry.item.category === "monitoring" && matches(entry))
        .map((entry) => entry.item.materialId),
    );

    const materialId = PUBLIC_PREFIX + "-" + String(PUBLIC_PHASE_A - 1).padStart(4, "0");
    const metadata = await store.readMetadata(materialId);
    await benchDb
      .insertInto("business.material_metadata_revisions")
      .values({
        material_id: materialId,
        revision: 2,
        metadata: sql`${JSON.stringify({ ...metadata, revision: 2, name: "Case%_Tail" })}::jsonb`,
        recorded_at: CLOCK,
      })
      .execute();
    const query = { search: "case%_tail", limit: MAX_PAGE };
    const empty = await catalog.readCatalogCandidates({ kind: "system" }, query);
    expect(empty.items).toEqual([]);
    expect(empty.nextCursor).toBeDefined();
    expect(
      (await readCatalogPages({ kind: "system" }, query)).map((entry) => entry.item.materialId),
    ).toEqual([materialId]);
    expect(
      await readCatalogPages({ kind: "system" }, { search: "caseXXtail", limit: MAX_PAGE }),
    ).toEqual([]);
    await benchDb
      .insertInto("business.material_metadata_revisions")
      .values({
        material_id: materialId,
        revision: 3,
        metadata: sql`${JSON.stringify({ ...metadata, revision: 3, name: "修订后资料" })}::jsonb`,
        recorded_at: CLOCK,
      })
      .execute();
    expect(await readCatalogPages({ kind: "system" }, query)).toEqual([]);
    for (const changed of [
      { ...query, search: "different" },
      { ...query, category: "reference" as const },
    ]) {
      await expect(
        catalog.readCatalogCandidates(
          { kind: "system" },
          {
            ...changed,
            cursor: empty.nextCursor,
          },
        ),
      ).rejects.toMatchObject({ code: "BUSINESS_BLOCKED" });
    }
    await expect(
      catalog.readCatalogCandidates(projectScope, {
        ...query,
        cursor: empty.nextCursor,
      }),
    ).rejects.toMatchObject({ code: "BUSINESS_BLOCKED" });
  }, 300_000);

  it("影响页按来源与范围过滤，工作量受请求页约束", async () => {
    const readPage = async (limit: number) =>
      ruleStore.readImpacts({
        projectId: PROJECT_ID,
        requestId: "benchmark-impact-read",
        authorization: managerAuthorization,
        limit,
        pendingOnly: true,
        scopeId: "bench-scope-0",
      });
    const pageBefore = await measure(
      async () => {
        await readPage(10);
      },
      { samples: 6, warmup: 2 },
    );
    const page = await readPage(10);
    expect(page.items.length).toBeGreaterThan(0);
    expect(page.items.length).toBeLessThanOrEqual(10);
    expect(page.items.every((entry) => entry.scopeId === "bench-scope-0")).toBe(true);
    const scannedBefore = await explainQuery(pageBefore.captured[0]!);

    // 其它范围的积压增长不应改变当前范围单页的数据库往返与授权复验次数。
    await seedImpacts(IMPACT_PHASE_A, IMPACT_PHASE_B, (index) => (index % 7) + 1);
    await analyzeSeededTables();

    const pageAfter = await measure(
      async () => {
        await readPage(10);
      },
      { samples: 6, warmup: 2 },
    );
    const pageAfterItems = await readPage(10);
    expect(pageAfterItems.items.length).toBe(page.items.length);
    // 全库影响增长十倍，单页数据库往返与授权复验仍由请求页决定。
    expect(pageAfter.adapterQueryCount).toBe(pageBefore.adapterQueryCount);
    expect(pageAfter.authorizationCount).toBe(pageBefore.authorizationCount);
    const scannedAfter = await explainQuery(pageAfter.captured[0]!);

    // 同一请求范围内新增积压：交付行仍受一页上限约束（实现多读一行判断下一页）。
    await seedImpacts(IMPACT_PHASE_A + IMPACT_PHASE_B, SAME_SCOPE_BACKLOG, () => 0);
    await analyzeSeededTables();
    const sameScope = await measure(
      async () => {
        await readPage(10);
      },
      { samples: 6, warmup: 2 },
    );
    expect(sameScope.adapterQueryCount).toBe(pageBefore.adapterQueryCount);
    expect(sameScope.authorizationCount).toBe(pageBefore.authorizationCount);
    const scannedSameScope = await explainQuery(sameScope.captured[0]!);
    expect(scannedSameScope.rootRows).toBeLessThanOrEqual(MAX_PAGE + 1);

    // 分页上限：请求更大页仍只返回一页上限内的影响。
    const wide = await measure(
      async () => {
        await readPage(500);
      },
      { samples: 6, warmup: 2 },
    );
    const wideItems = await readPage(500);
    expect(wideItems.items.length).toBeLessThanOrEqual(MAX_PAGE);
    // 500 条请求被截到 50 条上限：往返与授权复验随页增长并封顶，不按全库总量增长。
    expect(wide.adapterQueryCount).toBeGreaterThan(pageBefore.adapterQueryCount);
    expect(wide.adapterQueryCount).toBeLessThanOrEqual(MAX_PAGE + 1);
    expect(wide.authorizationCount).toBeGreaterThan(pageBefore.authorizationCount);
    expect(wide.authorizationCount).toBeLessThanOrEqual(MAX_PAGE + 2);

    // 来源过滤：按精确发布读取，仍只返回该来源的影响。
    const byRelease = await ruleStore.readImpacts({
      projectId: PROJECT_ID,
      requestId: "benchmark-impact-by-release",
      authorization: managerAuthorization,
      limit: 5,
      pendingOnly: true,
      releaseRef: {
        kind: "knowledge-release",
        reference: { entityId: "bench-release-0", versionId: "1" },
      },
    });
    expect(byRelease.items.length).toBeLessThanOrEqual(5);
    expect(
      byRelease.items.every((entry) => entry.releaseRef.reference.entityId === "bench-release-0"),
    ).toBe(true);
    const byReleaseScan = await explainQuery(
      await firstQueryOf(async () => {
        await ruleStore.readImpacts({
          projectId: PROJECT_ID,
          requestId: "benchmark-impact-by-release",
          authorization: managerAuthorization,
          limit: 5,
          pendingOnly: true,
          releaseRef: {
            kind: "knowledge-release",
            reference: { entityId: "bench-release-0", versionId: "1" },
          },
        });
      }),
    );

    // 游标稳定：连续两页不重复，且与从头读取同一过滤的结果一致。
    const firstPage = await readPage(5);
    const nextPage = await ruleStore.readImpacts({
      projectId: PROJECT_ID,
      requestId: "benchmark-impact-read",
      authorization: managerAuthorization,
      limit: 5,
      pendingOnly: true,
      scopeId: "bench-scope-0",
      after: firstPage.nextCursor,
    });
    expect(firstPage.nextCursor).toBeDefined();
    expect(
      nextPage.items.some((entry) =>
        firstPage.items.some((prior) => prior.reference.entityId === entry.reference.entityId),
      ),
    ).toBe(false);
    const reread = await readPage(10);
    expect(reread.items.map((entry) => entry.reference.entityId)).toEqual(
      [...firstPage.items, ...nextPage.items].map((entry) => entry.reference.entityId),
    );

    // 成员与范围查询：工程输入目录按请求页交付，页上限恒定。
    const memberIds = await store.readProjectCompilationMaterialIds({
      projectId: PROJECT_ID,
      spatialScopeRefs: [rootScopeRef],
      limit: 500,
    });
    expect(memberIds.items.length).toBeLessThanOrEqual(MAX_PAGE);
    expect(memberIds.items.length).toBeGreaterThan(0);
    expect(memberIds.items.every((id) => id.startsWith(PROJECT_PREFIX))).toBe(true);
    const memberRead = await measure(
      async () => {
        await store.readProjectCompilationMaterialIds({
          projectId: PROJECT_ID,
          spatialScopeRefs: [rootScopeRef],
          limit: MAX_PAGE,
        });
      },
      { samples: 8, warmup: 2 },
    );
    const memberScanned = await explainQuery(memberRead.captured[0]!);

    await seedMaterials({
      prefix: PROJECT_PREFIX,
      start: PROJECT_MATERIALS,
      count: 2000,
      ownerNamespace: PROJECT_ID,
      ownerKind: "project",
      projectId: PROJECT_ID,
      categories: ["engineering", "monitoring"],
      placementScopeRef: rootScopeRef,
    });
    await analyzeSeededTables();
    const memberAfter = await measure(
      async () => {
        await store.readProjectCompilationMaterialIds({
          projectId: PROJECT_ID,
          spatialScopeRefs: [rootScopeRef],
          limit: MAX_PAGE,
        });
      },
      { samples: 8, warmup: 2 },
    );
    const memberScannedAfter = await explainQuery(memberAfter.captured[0]!);
    expect(memberAfter.adapterQueryCount).toBe(memberRead.adapterQueryCount);
    expect(memberScannedAfter.rootRows).toBeLessThanOrEqual(MAX_PAGE + 1);
    expect(memberScannedAfter.scannedRows).toBeLessThanOrEqual(MAX_PAGE * 8);

    const materialId = PROJECT_PREFIX + "-0000";
    const placement = await benchDb
      .selectFrom("business.material_placements")
      .selectAll()
      .where("material_id", "=", materialId)
      .orderBy("revision", "desc")
      .executeTakeFirstOrThrow();
    const selectedIds = () =>
      store.readProjectCompilationMaterialIds({
        projectId: PROJECT_ID,
        spatialScopeRefs: [rootScopeRef],
        limit: MAX_PAGE,
      });
    expect((await selectedIds()).items).toContain(materialId);
    for (const [index, state] of [
      { status: "removed", spatial_scope_refs: placement.spatial_scope_refs },
      {
        status: "active",
        spatial_scope_refs: [
          { ...rootScopeRef, reference: { ...rootScopeRef.reference, entityId: "other-space" } },
        ],
      },
      { status: "active", spatial_scope_refs: placement.spatial_scope_refs },
    ].entries()) {
      await benchDb
        .insertInto("business.material_placements")
        .values({
          ...placement,
          ...state,
          spatial_scope_refs: sql`${JSON.stringify(state.spatial_scope_refs)}::jsonb`,
          revision: placement.revision + index + 1,
        })
        .execute();
      expect((await selectedIds()).items.includes(materialId)).toBe(index === 2);
    }

    await sql`INSERT INTO business.material_placements
      (material_id, revision, project_id, status, spatial_scope_refs, audit)
      SELECT p.material_id, p.revision + h.sequence, p.project_id, 'removed', p.spatial_scope_refs, p.audit
      FROM (SELECT DISTINCT ON (material_id) * FROM business.material_placements
        WHERE project_id = ${PROJECT_ID} AND material_id >= ${PROJECT_PREFIX + "-0000"}
          AND material_id < ${PROJECT_PREFIX + "-0050"}
        ORDER BY material_id, revision DESC) p
      CROSS JOIN generate_series(1, 100) h(sequence)`.execute(benchDb);
    await analyzeSeededTables();
    const emptyMembers = await selectedIds();
    expect(emptyMembers.items).toEqual([]);
    expect(emptyMembers.nextCursor).toBeDefined();
    const laterMembers = await store.readProjectCompilationMaterialIds({
      projectId: PROJECT_ID,
      spatialScopeRefs: [rootScopeRef],
      after: emptyMembers.nextCursor,
      limit: MAX_PAGE,
    });
    expect(laterMembers.items.length).toBeGreaterThan(0);
    const historicalMembers = await measure(
      async () => {
        await selectedIds();
      },
      { samples: 6, warmup: 1 },
    );
    const historyPlan = await explainQuery(historicalMembers.captured[0]!);
    expect(historyPlan.scannedRows).toBeLessThanOrEqual(MAX_PAGE * 8);
    console.log("[资料基准] 成员5000条placement历史后的空窗口", {
      p50: historicalMembers.p50Ms,
      p95: historicalMembers.p95Ms,
      ...historyPlan,
    });

    console.log(
      "[资料基准] 影响页：影响 " +
        IMPACT_PHASE_A +
        " → " +
        (IMPACT_PHASE_A + IMPACT_PHASE_B) +
        " 条（同范围另加 " +
        SAME_SCOPE_BACKLOG +
        " 条）；p50=" +
        pageBefore.p50Ms.toFixed(1) +
        "ms/p95=" +
        pageBefore.p95Ms.toFixed(1) +
        "ms → p50=" +
        pageAfter.p50Ms.toFixed(1) +
        "ms/p95=" +
        pageAfter.p95Ms.toFixed(1) +
        "ms；单页适配器 SQL 往返 " +
        pageBefore.adapterQueryCount +
        " → " +
        pageAfter.adapterQueryCount +
        "，授权复验 " +
        pageBefore.authorizationCount +
        " → " +
        pageAfter.authorizationCount +
        "；EXPLAIN 扫描行数 " +
        scannedBefore.scannedRows +
        " → " +
        scannedAfter.scannedRows +
        "（交付 " +
        scannedAfter.rootRows +
        " 行），同范围积压后扫描 " +
        scannedSameScope.scannedRows +
        " 行；按来源扫描 " +
        byReleaseScan.scannedRows +
        " 行（交付 " +
        byReleaseScan.rootRows +
        " 行），" +
        MAX_PAGE +
        " 条页授权复验 " +
        wide.authorizationCount +
        " 次；成员查询 p50=" +
        memberRead.p50Ms.toFixed(1) +
        "ms/p95=" +
        memberRead.p95Ms.toFixed(1) +
        "ms，适配器 SQL 往返 " +
        memberRead.adapterQueryCount +
        "，EXPLAIN 扫描行数 " +
        memberScanned.scannedRows +
        " → " +
        memberScannedAfter.scannedRows +
        "（交付 " +
        memberScannedAfter.rootRows +
        " 行）",
    );
  }, 300_000);

  it("影响的四种过滤在待办及全部历史中均按窗口读取，已解决积压不扩大扫描", async () => {
    await benchDb
      .updateTable("business.project_rule_impacts")
      .set({
        resolution_release_ref: sql`${JSON.stringify({ kind: "knowledge-release", reference: { entityId: "bench-resolution", versionId: "1" } })}::jsonb`,
      })
      .where("impact_id", "<", "bench-impact-000080")
      .where(sql<boolean>`right(impact_id, 6)::int % 2 = 0`)
      .execute();
    const combinations = [
      {},
      { scopeId: "bench-scope-0" },
      {
        releaseRef: {
          kind: "knowledge-release" as const,
          reference: { entityId: "bench-release-0", versionId: "1" },
        },
      },
      {
        scopeId: "bench-scope-0",
        releaseRef: {
          kind: "knowledge-release" as const,
          reference: { entityId: "bench-release-0", versionId: "1" },
        },
      },
    ];
    const sample = async () => {
      const results = [];
      for (const pendingOnly of [true, false])
        for (const filters of combinations) {
          const input = {
            projectId: PROJECT_ID,
            requestId: "benchmark-all-impact-filters",
            authorization: managerAuthorization,
            limit: 10,
            pendingOnly,
            ...filters,
          };
          const page = await ruleStore.readImpacts(input);
          const expected = await benchDb
            .selectFrom("business.project_rule_impacts")
            .select("impact_id")
            .where("project_id", "=", PROJECT_ID)
            .$if(pendingOnly, (q) => q.where("resolution_release_ref", "is", null))
            .$if(filters.scopeId !== undefined, (q) => q.where("scope_id", "=", filters.scopeId!))
            .$if(filters.releaseRef !== undefined, (q) =>
              q
                .where("release_id", "=", filters.releaseRef!.reference.entityId)
                .where("release_version_id", "=", filters.releaseRef!.reference.versionId),
            )
            .orderBy("impact_id")
            .limit(10)
            .execute();
          expect(page.items.map((item) => item.reference.entityId)).toEqual(
            expected.map((row) => row.impact_id),
          );
          const measurement = await measure(
            async () => {
              await ruleStore.readImpacts(input);
            },
            { samples: 3, warmup: 1 },
          );
          const plan = await explainQuery(measurement.captured[0]!);
          expect(plan.scannedRows).toBeLessThanOrEqual(11 * 8);
          expect(measurement.authorizationCount).toBeLessThanOrEqual(12);
          if (page.nextCursor) {
            const next = await ruleStore.readImpacts({ ...input, after: page.nextCursor });
            expect(next.items.every((item) => item.reference.entityId > page.nextCursor!)).toBe(
              true,
            );
          }
          results.push({
            pendingOnly,
            ...filters,
            p50: measurement.p50Ms,
            p95: measurement.p95Ms,
            ...plan,
          });
        }
      return results;
    };
    await analyzeSeededTables();
    const before = await sample();
    const backlogStart = IMPACT_PHASE_A + IMPACT_PHASE_B + SAME_SCOPE_BACKLOG;
    await seedImpacts(backlogStart, 5000);
    await benchDb
      .updateTable("business.project_rule_impacts")
      .set({
        resolution_release_ref: sql`${JSON.stringify({ kind: "knowledge-release", reference: { entityId: "bench-resolution", versionId: "1" } })}::jsonb`,
      })
      .where("impact_id", ">=", "bench-impact-" + String(backlogStart).padStart(6, "0"))
      .execute();
    await analyzeSeededTables();
    console.log("[资料基准] 影响过滤矩阵（另加5000条已解决积压）", {
      before,
      after: await sample(),
    });
    const otherVersion = await ruleStore.readImpacts({
      projectId: PROJECT_ID,
      requestId: "benchmark-exact-release-version",
      authorization: managerAuthorization,
      limit: 10,
      releaseRef: {
        kind: "knowledge-release",
        reference: { entityId: "bench-release-0", versionId: "2" },
      },
    });
    expect(otherVersion.items).toEqual([]);
  }, 300_000);
});
