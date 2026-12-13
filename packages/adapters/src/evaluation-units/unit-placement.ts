import { sql, type Expression, type Kysely, type Transaction } from "kysely";

import { EvaluationUnitRefV1Schema, type EvaluationUnitRefV1 } from "@riskflow/contracts/common";
import type { AtomicCommandV1, AtomicCommitV1 } from "@riskflow/core/persistence";

import type { PostgresDatabase } from "../postgres/types.js";

/**
 * 评估单元落位（任务 5.2）。
 *
 * 写命令在提交业务事实的同一事务内登记「事实 → 单元」；读面按登记存在性过滤，
 * 未登记的事实保持可见。单元的实体与版本语义由 `04` 承接，本模块只做登记与过滤。
 */

export type UnitPlacementDatabase = Kysely<PostgresDatabase> | Transaction<PostgresDatabase>;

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

const unitFromRow = (row: {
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
  if (
    registeredUnit.businessSpatialScopeRef.reference.entityId ===
      unit.businessSpatialScopeRef.reference.entityId &&
    registeredUnit.businessSpatialScopeRef.reference.versionId ===
      unit.businessSpatialScopeRef.reference.versionId &&
    registeredUnit.engineeringProcessRef.reference.entityId ===
      unit.engineeringProcessRef.reference.entityId &&
    registeredUnit.engineeringProcessRef.reference.versionId ===
      unit.engineeringProcessRef.reference.versionId
  )
    return;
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
