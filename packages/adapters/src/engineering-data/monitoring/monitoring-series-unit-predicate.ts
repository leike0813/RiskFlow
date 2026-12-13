import { sql, type Expression, type SqlBool } from "kysely";

import type { EvaluationUnitRefV1 } from "@riskflow/contracts/common";

export const monitoringSeriesUnitPredicate = (input: {
  readonly projectId: string;
  readonly monitoringSeriesRef: Expression<unknown>;
  readonly unit?: EvaluationUnitRefV1 | undefined;
}): Expression<SqlBool> => {
  if (input.unit === undefined) return sql<SqlBool>`true`;

  return sql<SqlBool>`(
    SELECT COALESCE(bool_or(binding.unit = ${JSON.stringify(input.unit)}::jsonb), true)
    FROM business.monitoring_series_unit_bindings binding
    WHERE binding.project_id = ${input.projectId}
      AND binding.monitoring_series_ref = ${input.monitoringSeriesRef}
      AND binding.status IN ('active', 'pending-review')
      AND NOT EXISTS (
        SELECT 1 FROM business.monitoring_series_unit_bindings newer
        WHERE newer.project_id = binding.project_id
          AND newer.binding_id = binding.binding_id
          AND newer.version_number > binding.version_number
      )
  )`;
};
