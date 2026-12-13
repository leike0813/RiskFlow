import type { SpatialScopeRefV1 } from "@riskflow/contracts/ports";

/** 业务空间与授权空间共享身份，修订号各自独立。 */
export function authorizedScopes(
  grants: readonly SpatialScopeRefV1[],
  targets: readonly SpatialScopeRefV1[],
) {
  const byId = new Map(grants.map((grant) => [grant.reference.entityId, grant]));
  const resolved = new Set<SpatialScopeRefV1>();
  for (const target of targets) {
    const grant = byId.get(target.reference.entityId);
    if (!grant) return undefined;
    resolved.add(grant);
  }
  return [...resolved];
}
