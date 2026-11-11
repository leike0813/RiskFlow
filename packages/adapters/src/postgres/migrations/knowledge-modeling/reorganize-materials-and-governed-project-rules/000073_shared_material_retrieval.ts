import { sql, type Kysely } from "kysely";

const legacyReleaseColumns = [
  "evidence_base_release_entity_id",
  "evidence_base_release_version_id",
  "risk_mechanism_release_entity_id",
  "risk_mechanism_release_version_id",
  "standard_library_release_entity_id",
  "standard_library_release_version_id",
  "case_library_release_entity_id",
  "case_library_release_version_id",
] as const;
const legacyReleaseCheck = sql.join(
  legacyReleaseColumns.map((name) => sql`${sql.ref(name)} IS NOT NULL AND ${sql.ref(name)} <> ''`),
  sql` AND `,
);
const generationCommonCheck = sql`generation_id <> '' AND generation_version_id <> ''
  AND source_event_id <> '' AND project_id <> '' AND collection_name <> ''
  AND created_by <> '' AND expected_member_count >= 0
  AND policy_entity_id <> '' AND policy_version_id <> ''
  AND model_deployment_entity_id <> '' AND model_deployment_version_id <> ''
  AND projection_compatibility_entity_id <> '' AND projection_compatibility_version_id <> ''`;

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`ALTER TABLE business.retrieval_generations ADD COLUMN identity_v2 jsonb,
    ADD COLUMN manifest_artifact_ref jsonb,
    DROP CONSTRAINT retrieval_generations_identity_ck`.execute(db);
  for (const name of legacyReleaseColumns)
    await sql`ALTER TABLE business.retrieval_generations ALTER COLUMN ${sql.ref(name)} DROP NOT NULL`.execute(
      db,
    );
  await sql`ALTER TABLE business.retrieval_generations ADD CONSTRAINT retrieval_generations_identity_ck CHECK ((
    ${generationCommonCheck} AND (
      (schema_version = '1' AND identity_v2 IS NULL AND manifest_artifact_ref IS NULL AND ${legacyReleaseCheck}) OR
      (schema_version = '2' AND jsonb_typeof(identity_v2) = 'object'
        AND jsonb_typeof(manifest_artifact_ref) = 'object'
        AND identity_v2->'source'->>'kind' IN ('knowledge','published-material')
        AND identity_v2->'source'->'ownerScope'->>'kind' IN ('system','project')
        AND (CASE WHEN identity_v2->'source'->'ownerScope'->>'kind' = 'system'
          THEN project_id = 'riskflow-system'
          ELSE project_id = identity_v2->'source'->'ownerScope'->>'projectId' END)
        AND (identity_v2->'source'->>'kind' <> 'published-material'
          OR identity_v2->'source'->'ownerScope'->>'kind' = 'system')
        AND identity_v2->'policyRef'->>'entityId' = policy_entity_id
        AND identity_v2->'policyRef'->>'versionId' = policy_version_id
        AND identity_v2->'modelDeploymentRef'->>'entityId' = model_deployment_entity_id
        AND identity_v2->'modelDeploymentRef'->>'versionId' = model_deployment_version_id
        AND identity_v2->'projectionCompatibilityRef'->>'entityId' = projection_compatibility_entity_id
        AND identity_v2->'projectionCompatibilityRef'->>'versionId' = projection_compatibility_version_id
        AND ${sql.join(
          legacyReleaseColumns.map((name) => sql`${sql.ref(name)} IS NULL`),
          sql` AND `,
        )})
    )) IS TRUE)`.execute(db);
  await sql`CREATE INDEX retrieval_generations_v2_source_idx ON business.retrieval_generations
    (project_id, (identity_v2->'source'->>'kind'),
     (identity_v2->'source'->'publicationRef'->'reference'->>'entityId'),
     (identity_v2->'source'->'publicationRef'->'reference'->>'versionId'), policy_entity_id, policy_version_id)
    WHERE schema_version = '2'`.execute(db);

  await sql`ALTER TABLE business.retrieval_activations DROP CONSTRAINT retrieval_activations_pk,
    DROP CONSTRAINT retrieval_activations_identity_ck`.execute(db);
  await sql`ALTER TABLE business.retrieval_activations
    ADD COLUMN schema_version text NOT NULL DEFAULT '1',
    ADD COLUMN source_ref jsonb,
    ADD COLUMN profile_key text NOT NULL DEFAULT '',
    ALTER COLUMN evidence_base_release_entity_id DROP NOT NULL,
    ALTER COLUMN evidence_base_release_version_id DROP NOT NULL,
    ADD COLUMN source_kind text GENERATED ALWAYS AS (CASE WHEN schema_version = '1' THEN 'knowledge' ELSE source_ref->>'kind' END) STORED,
    ADD COLUMN source_entity_id text GENERATED ALWAYS AS (COALESCE(evidence_base_release_entity_id,
      source_ref->'publicationRef'->'reference'->>'entityId', source_ref->'evidenceBaseReleaseRef'->'reference'->>'entityId')) STORED,
    ADD COLUMN source_version_id text GENERATED ALWAYS AS (COALESCE(evidence_base_release_version_id,
      source_ref->'publicationRef'->'reference'->>'versionId', source_ref->'evidenceBaseReleaseRef'->'reference'->>'versionId')) STORED`.execute(
    db,
  );
  await sql`ALTER TABLE business.retrieval_activations
    ADD CONSTRAINT retrieval_activations_pk PRIMARY KEY (project_id, source_kind, source_entity_id, source_version_id, profile_key, activation_ordinal),
    ADD CONSTRAINT retrieval_activations_identity_ck CHECK ((
      project_id <> '' AND activation_ordinal > 0 AND generation_id <> '' AND generation_version_id <> ''
      AND actor_ref <> '' AND policy_entity_id <> '' AND policy_version_id <> ''
      AND source_entity_id <> '' AND source_version_id <> ''
      AND ((previous_generation_id IS NULL) = (previous_generation_version_id IS NULL))
      AND ((schema_version = '1' AND source_ref IS NULL AND profile_key = ''
          AND evidence_base_release_entity_id IS NOT NULL AND evidence_base_release_version_id IS NOT NULL)
        OR (schema_version = '2' AND evidence_base_release_entity_id IS NULL AND evidence_base_release_version_id IS NULL
          AND jsonb_typeof(source_ref) = 'object' AND source_kind IN ('knowledge','published-material') AND profile_key <> ''))
    ) IS TRUE)`.execute(db);
  await sql`ALTER TABLE business.retrieval_query_results
    ADD COLUMN schema_version text NOT NULL DEFAULT '1',
    ADD COLUMN generation_refs jsonb,
    ALTER COLUMN generation_id DROP NOT NULL,
    ALTER COLUMN generation_version_id DROP NOT NULL,
    DROP CONSTRAINT retrieval_query_results_identity_ck,
    ADD CONSTRAINT retrieval_query_results_identity_ck CHECK ((
      project_id <> '' AND query_id <> '' AND actor_ref <> '' AND policy_entity_id <> '' AND policy_version_id <> ''
      AND ((schema_version = '1' AND generation_id IS NOT NULL AND generation_id <> ''
          AND generation_version_id IS NOT NULL AND generation_version_id <> '' AND generation_refs IS NULL)
        OR (schema_version = '2' AND generation_id IS NULL AND generation_version_id IS NULL
          AND jsonb_typeof(generation_refs) = 'array' AND jsonb_array_length(generation_refs) > 0))
    ) IS TRUE)`.execute(db);
  await sql`CREATE INDEX retrieval_activations_legacy_series_idx ON business.retrieval_activations
    (project_id, evidence_base_release_entity_id, evidence_base_release_version_id, activation_ordinal DESC)
    WHERE schema_version = '1'`.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  const v2 = await sql<{ present: boolean }>`SELECT EXISTS (
    SELECT 1 FROM business.retrieval_generations WHERE schema_version = '2'
    UNION ALL SELECT 1 FROM business.retrieval_activations WHERE schema_version = '2'
    UNION ALL SELECT 1 FROM business.retrieval_query_results WHERE schema_version = '2'
  ) AS present`.execute(db);
  if (v2.rows[0]?.present) throw new Error("SHARED_RETRIEVAL_DOWNGRADE_REQUIRES_V2_PRESERVATION");
  await sql`DROP INDEX business.retrieval_activations_legacy_series_idx`.execute(db);
  await sql`ALTER TABLE business.retrieval_query_results
    DROP CONSTRAINT retrieval_query_results_identity_ck,
    ALTER COLUMN generation_id SET NOT NULL, ALTER COLUMN generation_version_id SET NOT NULL,
    DROP COLUMN schema_version, DROP COLUMN generation_refs,
    ADD CONSTRAINT retrieval_query_results_identity_ck CHECK (project_id <> '' AND query_id <> ''
      AND generation_id <> '' AND generation_version_id <> '' AND actor_ref <> ''
      AND policy_entity_id <> '' AND policy_version_id <> '')`.execute(db);
  await sql`ALTER TABLE business.retrieval_activations
    DROP CONSTRAINT retrieval_activations_pk, DROP CONSTRAINT retrieval_activations_identity_ck,
    DROP COLUMN source_kind, DROP COLUMN source_entity_id, DROP COLUMN source_version_id,
    DROP COLUMN source_ref, DROP COLUMN profile_key, DROP COLUMN schema_version,
    ALTER COLUMN evidence_base_release_entity_id SET NOT NULL, ALTER COLUMN evidence_base_release_version_id SET NOT NULL,
    ADD CONSTRAINT retrieval_activations_pk PRIMARY KEY (project_id, evidence_base_release_entity_id, evidence_base_release_version_id, activation_ordinal),
    ADD CONSTRAINT retrieval_activations_identity_ck CHECK (project_id <> '' AND evidence_base_release_entity_id <> ''
      AND evidence_base_release_version_id <> '' AND activation_ordinal > 0 AND generation_id <> ''
      AND generation_version_id <> '' AND actor_ref <> '' AND policy_entity_id <> '' AND policy_version_id <> ''
      AND ((previous_generation_id IS NULL) = (previous_generation_version_id IS NULL)))`.execute(
    db,
  );
  await sql`DROP INDEX business.retrieval_generations_v2_source_idx`.execute(db);
  await sql`ALTER TABLE business.retrieval_generations DROP CONSTRAINT retrieval_generations_identity_ck,
    DROP COLUMN identity_v2, DROP COLUMN manifest_artifact_ref`.execute(db);
  for (const name of legacyReleaseColumns)
    await sql`ALTER TABLE business.retrieval_generations ALTER COLUMN ${sql.ref(name)} SET NOT NULL`.execute(
      db,
    );
  await sql`ALTER TABLE business.retrieval_generations ADD CONSTRAINT retrieval_generations_identity_ck CHECK (
    ${generationCommonCheck} AND schema_version <> '' AND ${legacyReleaseCheck})`.execute(db);
}
