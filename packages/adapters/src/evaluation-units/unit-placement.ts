import { isDeepStrictEqual } from "node:util";

import {
  sql,
  type Expression,
  type Kysely,
  type QueryExecutorProvider,
  type Transaction,
} from "kysely";

import {
  EvaluationUnitRefV1Schema,
  type EvaluationUnitRefV1,
  type VersionReference,
} from "@riskflow/contracts/common";
import type { AtomicCommandV1, AtomicCommitV1 } from "@riskflow/core/persistence";

import type { PostgresDatabase } from "../postgres/types.js";

/**
 * 评估单元落位（任务 5.2）。
 *
 * 写命令在提交业务事实的同一事务内登记「事实 → 单元」；读面按登记存在性过滤，
 * 未登记的事实保持可见。单元的实体与版本语义由 `04` 承接，本模块只做登记与过滤。
 */

export type UnitPlacementDatabase = Kysely<PostgresDatabase> | Transaction<PostgresDatabase>;

/** 查询指定单元最近一次识别运行；仅读取该单元登记的最新一条，不扫描运行历史。 */
export const readLatestUnitRun = async (
  db: QueryExecutorProvider,
  input: { readonly projectId: string; readonly unit: EvaluationUnitRefV1 },
): Promise<{ readonly runId: string; readonly runVersionId: string } | undefined> => {
  const unit = EvaluationUnitRefV1Schema.parse(input.unit);
  const result = await sql<{ fact_entity_id: string; fact_version_id: string }>`
    SELECT fact_entity_id, fact_version_id
    FROM business.evaluation_unit_placements
    WHERE project_id = ${input.projectId}
      AND fact_kind = 'unit-identification-run'
      AND business_spatial_scope_entity_id = ${unit.businessSpatialScopeRef.reference.entityId}
      AND business_spatial_scope_version_id = ${unit.businessSpatialScopeRef.reference.versionId}
      AND engineering_process_entity_id = ${unit.engineeringProcessRef.reference.entityId}
      AND engineering_process_version_id = ${unit.engineeringProcessRef.reference.versionId}
    ORDER BY recorded_at DESC, fact_entity_id DESC
    LIMIT 1
  `.execute(db);
  const row = result.rows[0];
  return row && { runId: row.fact_entity_id, runVersionId: row.fact_version_id };
};

export const riskVersionKey = (ref: VersionReference): string =>
  JSON.stringify([ref.entityId, ref.versionId]);

/** 从原输入快照定位父批次。归位只换记录版本，仍沿原批次判断作废。 */
export const supersededRiskVersions = async (
  db: QueryExecutorProvider,
  projectId: string,
  refs: readonly VersionReference[],
): Promise<ReadonlySet<string>> => {
  if (!refs.length) return new Set();
  const result = await sql<VersionReference>`
    SELECT r.risk_record_id AS "entityId", r.version_id AS "versionId"
    FROM business.standardized_risk_records r
    JOIN business.identification_graph_results g
      ON g.project_id=r.project_id AND g.result_kind='input-snapshot'
      AND g.result_id=r.input_snapshot_ref->'reference'->>'entityId'
      AND g.result_version_id=r.input_snapshot_ref->'reference'->>'versionId'
    JOIN business.evaluation_unit_placements p
      ON p.project_id=r.project_id AND p.fact_kind='unit-identification-run'
      AND p.fact_entity_id=g.parent_run_ref->'reference'->>'entityId'
      AND p.fact_version_id=g.parent_run_ref->'reference'->>'versionId'
    WHERE r.project_id=${projectId}
      AND (r.risk_record_id,r.version_id) IN (${sql.join(refs.map((ref) => sql`(${ref.entityId},${ref.versionId})`))})
      AND EXISTS (
        SELECT 1 FROM business.evaluation_unit_placements n
        WHERE n.project_id=p.project_id AND n.fact_kind=p.fact_kind
          AND n.business_spatial_scope_entity_id=p.business_spatial_scope_entity_id
          AND n.business_spatial_scope_version_id=p.business_spatial_scope_version_id
          AND n.engineering_process_entity_id=p.engineering_process_entity_id
          AND n.engineering_process_version_id=p.engineering_process_version_id
          AND (n.recorded_at,n.fact_entity_id) > (p.recorded_at,p.fact_entity_id)
      )
  `.execute(db);
  return new Set(result.rows.map(riskVersionKey));
};

/** 同一事务内串行化同一单元的首次启动；不同单元使用不同锁键。 */
export const lockEvaluationUnitRun = async (
  db: QueryExecutorProvider,
  input: { readonly projectId: string; readonly unit: EvaluationUnitRefV1 },
): Promise<void> => {
  const unit = EvaluationUnitRefV1Schema.parse(input.unit);
  await sql`SELECT pg_advisory_xact_lock(hashtextextended(${JSON.stringify([
    input.projectId,
    unit.businessSpatialScopeRef.reference.entityId,
    unit.businessSpatialScopeRef.reference.versionId,
    unit.engineeringProcessRef.reference.entityId,
    unit.engineeringProcessRef.reference.versionId,
  ])}, 0))`.execute(db);
};

/** 落位事实的身份：提交结果引用的种类与实体、版本——与命令命名无关，读面按引用种类过滤。 */
export interface UnitPlacementFactV1 {
  readonly factKind: string;
  readonly entityId: string;
  readonly versionId: string;
}

/** 同一事实再次落位时单元必须一致；不一致按冲突拒绝，已登记事实不改写。 */
export class EvaluationUnitPlacementConflictError extends Error {
  readonly projectId: string;
  readonly fact: UnitPlacementFactV1;
  readonly registeredUnit: EvaluationUnitRefV1;
  readonly requestedUnit: EvaluationUnitRefV1;

  constructor(input: {
    readonly projectId: string;
    readonly fact: UnitPlacementFactV1;
    readonly registeredUnit: EvaluationUnitRefV1;
    readonly requestedUnit: EvaluationUnitRefV1;
  }) {
    super("EVALUATION_UNIT_PLACEMENT_CONFLICT");
    this.name = "EvaluationUnitPlacementConflictError";
    this.projectId = input.projectId;
    this.fact = input.fact;
    this.registeredUnit = input.registeredUnit;
    this.requestedUnit = input.requestedUnit;
  }
}

export const unitFromRow = (row: {
  business_spatial_scope_entity_id: string;
  business_spatial_scope_version_id: string;
  engineering_process_entity_id: string;
  engineering_process_version_id: string;
}): EvaluationUnitRefV1 =>
  EvaluationUnitRefV1Schema.parse({
    businessSpatialScopeRef: {
      kind: "spatial-scope",
      reference: {
        entityId: row.business_spatial_scope_entity_id,
        versionId: row.business_spatial_scope_version_id,
      },
    },
    engineeringProcessRef: {
      kind: "engineering-process",
      reference: {
        entityId: row.engineering_process_entity_id,
        versionId: row.engineering_process_version_id,
      },
    },
  });

export const readUnitPlacement = async (
  db: UnitPlacementDatabase,
  projectId: string,
  fact: UnitPlacementFactV1,
): Promise<EvaluationUnitRefV1 | undefined> => {
  const row = await db
    .selectFrom("business.evaluation_unit_placements")
    .selectAll()
    .where("project_id", "=", projectId)
    .where("fact_kind", "=", fact.factKind)
    .where("fact_entity_id", "=", fact.entityId)
    .where("fact_version_id", "=", fact.versionId)
    .executeTakeFirst();
  return row && unitFromRow(row);
};

/** 依据未登记时沿用已有单元。多个依据必须归属同一单元。 */
export const inheritUnit = async <
  T extends { readonly projectId: string; readonly unit?: AtomicCommandV1["unit"] },
>(
  db: QueryExecutorProvider,
  command: T,
  ...sources: readonly { readonly kind: string; readonly reference: VersionReference }[]
): Promise<T> => {
  let unit = command.unit;
  for (const { kind, reference } of sources) {
    const fact = { factKind: kind, entityId: reference.entityId, versionId: reference.versionId };
    const registeredUnit = await readUnitPlacement(
      db as UnitPlacementDatabase,
      command.projectId,
      fact,
    );
    if (!registeredUnit) continue;
    if (unit && !isDeepStrictEqual(unit, registeredUnit)) {
      throw new EvaluationUnitPlacementConflictError({
        projectId: command.projectId,
        fact,
        registeredUnit,
        requestedUnit: unit,
      });
    }
    unit = registeredUnit;
  }
  return unit === command.unit ? command : { ...command, unit };
};

/** 首次落位即登记；已登记且一致时幂等返回，不一致抛冲突错误。 */
export const registerUnitPlacement = async (
  db: UnitPlacementDatabase,
  input: {
    readonly projectId: string;
    readonly fact: UnitPlacementFactV1;
    readonly unit: EvaluationUnitRefV1;
    readonly commandId: string;
  },
): Promise<void> => {
  const unit = EvaluationUnitRefV1Schema.parse(input.unit);
  const inserted = await db
    .insertInto("business.evaluation_unit_placements")
    .values({
      project_id: input.projectId,
      fact_kind: input.fact.factKind,
      fact_entity_id: input.fact.entityId,
      fact_version_id: input.fact.versionId,
      business_spatial_scope_entity_id: unit.businessSpatialScopeRef.reference.entityId,
      business_spatial_scope_version_id: unit.businessSpatialScopeRef.reference.versionId,
      engineering_process_entity_id: unit.engineeringProcessRef.reference.entityId,
      engineering_process_version_id: unit.engineeringProcessRef.reference.versionId,
      command_id: input.commandId,
      recorded_at: sql`clock_timestamp()`,
    })
    .onConflict((conflict) => conflict.doNothing())
    .returning("fact_entity_id")
    .executeTakeFirst();
  if (inserted !== undefined) return;

  const registeredUnit = await readUnitPlacement(db, input.projectId, input.fact);
  if (!registeredUnit) throw new Error("EVALUATION_UNIT_PLACEMENT_MISSING");
  if (isDeepStrictEqual(registeredUnit, unit)) return;
  throw new EvaluationUnitPlacementConflictError({
    projectId: input.projectId,
    fact: input.fact,
    registeredUnit,
    requestedUnit: unit,
  });
};

/**
 * 写命令提交时登记落位：单元取命令信封上的 `unit`，事实取提交结果引用。
 * 命令不带单元或结果引用不是版本化引用时不做登记——传输层已对按单元落位的分支强制单元必填。
 */
export const registerCommandUnitPlacement = async (
  db: Transaction<PostgresDatabase>,
  command: AtomicCommandV1,
  resultRef: AtomicCommitV1["resultRef"],
): Promise<void> => {
  const unit = EvaluationUnitRefV1Schema.safeParse(command.unit);
  if (!unit.success || !("reference" in resultRef)) return;
  await registerUnitPlacement(db, {
    projectId: command.projectId,
    fact: {
      factKind: resultRef.kind,
      entityId: resultRef.reference.entityId,
      versionId: resultRef.reference.versionId,
    },
    unit: unit.data,
    commandId: command.commandId,
  });
};

/**
 * 读面按登记过滤：排除已登记在其它单元上的事实；未登记的事实与登记在本单元的事实保留。
 * 单元按精确实体与版本匹配。单元缺省时恒真——「缺省视为全部」只在这里声明一次，
 * 各业务读面无条件挂这一条谓词。
 */
export const placedOutsideUnitPredicate = (input: {
  readonly projectId: string;
  readonly factKind: string;
  readonly factEntityId: Expression<string>;
  readonly factVersionId: Expression<string>;
  readonly unit: EvaluationUnitRefV1 | undefined;
}) => {
  if (input.unit === undefined) return sql<boolean>`true`;
  const unit = EvaluationUnitRefV1Schema.parse(input.unit);
  return sql<boolean>`NOT EXISTS (
    SELECT 1 FROM business.evaluation_unit_placements AS placement
    WHERE placement.project_id = ${input.projectId}
      AND placement.fact_kind = ${input.factKind}
      AND placement.fact_entity_id = ${input.factEntityId}
      AND placement.fact_version_id = ${input.factVersionId}
      AND NOT (
        placement.business_spatial_scope_entity_id = ${unit.businessSpatialScopeRef.reference.entityId}
        AND placement.business_spatial_scope_version_id = ${unit.businessSpatialScopeRef.reference.versionId}
        AND placement.engineering_process_entity_id = ${unit.engineeringProcessRef.reference.entityId}
        AND placement.engineering_process_version_id = ${unit.engineeringProcessRef.reference.versionId}
      )
  )`;
};

/** 落位事实的稳定身份键；写侧登记与读侧判定共用同一键。 */
export const unitPlacementFactKey = (fact: UnitPlacementFactV1): string =>
  `${fact.factKind}|${fact.entityId}/${fact.versionId}`;

/**
 * 批量判定：返回给定事实中已登记在其它单元上的身份键。
 * 单元缺省或事实为空时返回空集——「缺省视为全部」仍只声明一次，与谓词同源。
 */
export const placementsOutsideUnit = async (
  db: UnitPlacementDatabase,
  input: {
    readonly projectId: string;
    readonly unit: EvaluationUnitRefV1 | undefined;
    readonly facts: readonly UnitPlacementFactV1[];
  },
): Promise<ReadonlySet<string>> => {
  if (input.unit === undefined || input.facts.length === 0) return new Set();
  const unit = EvaluationUnitRefV1Schema.parse(input.unit);
  const unique = new Map<string, UnitPlacementFactV1>();
  for (const fact of input.facts) unique.set(unitPlacementFactKey(fact), fact);
  const rows = await db
    .selectFrom("business.evaluation_unit_placements")
    .selectAll()
    .where("project_id", "=", input.projectId)
    .where(
      sql<boolean>`NOT (
      business_spatial_scope_entity_id = ${unit.businessSpatialScopeRef.reference.entityId}
      AND business_spatial_scope_version_id = ${unit.businessSpatialScopeRef.reference.versionId}
      AND engineering_process_entity_id = ${unit.engineeringProcessRef.reference.entityId}
      AND engineering_process_version_id = ${unit.engineeringProcessRef.reference.versionId}
    )`,
    )
    .where(
      sql<boolean>`(fact_kind, fact_entity_id, fact_version_id) IN (${sql.join(
        [...unique.values()].map(
          (fact) => sql`(${fact.factKind}, ${fact.entityId}, ${fact.versionId})`,
        ),
        sql`, `,
      )})`,
    )
    .execute();
  return new Set(
    rows.map((row) =>
      unitPlacementFactKey({
        factKind: row.fact_kind,
        entityId: row.fact_entity_id,
        versionId: row.fact_version_id,
      }),
    ),
  );
};
