export * from "./artifact-stream-service.js";
export * from "./artifact-stream-service-handler.js";
export * from "./remote-artifact-store.js";
export { assertArtifactAccess } from "./postgres-artifact-registry.js";

import type {
  ArtifactMaintenanceV1,
  ArtifactManifestReaderV1,
  ArtifactReferenceGuardV1,
  ArtifactStoreV1,
  ArtifactStorePolicyV1,
} from "@riskflow/core/artifacts";
import { ArtifactStorePolicyV1Schema } from "@riskflow/core/artifacts";

import { createPostgresRuntime, type PostgresConnectionConfig } from "../postgres/pool.js";
import { PostgresTransactionUnit } from "../postgres/transaction-unit.js";
import { ArtifactMaintenance } from "./maintenance.js";
import { createFilesystemArtifactStore } from "./filesystem-artifact-store.js";
import { PostgresArtifactRegistry } from "./postgres-artifact-registry.js";
import type { ArtifactRegistryOptionsV1 } from "./postgres-artifact-registry.js";

export const createPostgresArtifactReferenceGuard = (
  options: ArtifactRegistryOptionsV1,
): ArtifactReferenceGuardV1 => new PostgresArtifactRegistry(options);

export interface ContentAddressedArtifactStoreConfigV1 extends PostgresConnectionConfig {
  readonly rootDirectory: string;
  readonly policy: ArtifactStorePolicyV1;
}

export interface ContentAddressedArtifactStoreHandleV1 extends ArtifactStoreV1 {
  readonly listFeedbackArtifacts: PostgresArtifactRegistry["listFeedbackArtifacts"];
  readonly referenceGuard: ArtifactReferenceGuardV1;
  readonly maintenance: ArtifactMaintenanceV1;
  readonly readManifest: ArtifactManifestReaderV1;
  close(): Promise<void>;
}

export const createContentAddressedArtifactStore = async (
  config: ContentAddressedArtifactStoreConfigV1,
): Promise<ContentAddressedArtifactStoreHandleV1> => {
  const { rootDirectory, policy: configuredPolicy, ...connection } = config;
  const parsedPolicy = ArtifactStorePolicyV1Schema.parse(configuredPolicy);
  const policy = Object.freeze({
    ...parsedPolicy,
    policyRef: Object.freeze({ ...parsedPolicy.policyRef }),
  });
  const runtime = createPostgresRuntime(connection, "riskflow_app");
  const transactionUnit = new PostgresTransactionUnit(runtime.db);
  const registry = new PostgresArtifactRegistry({
    db: runtime.db,
    transactionUnit,
    pool: runtime.pool,
  });
  try {
    const store = await createFilesystemArtifactStore({
      rootDirectory,
      policy,
      registry,
      transactionUnit,
    });
    const maintenance = new ArtifactMaintenance({
      rootDirectory,
      policy,
      store,
      registry,
    });
    return {
      put: store.put.bind(store),
      open: store.open.bind(store),
      verifyContent: store.verifyContent.bind(store),
      readManifest: registry.readManifest.bind(registry),
      listFeedbackArtifacts: registry.listFeedbackArtifacts.bind(registry),
      referenceGuard: registry,
      maintenance,
      async close() {
        await store.close();
        await registry.close();
        await runtime.close();
      },
    };
  } catch (error) {
    await runtime.close().catch(() => undefined);
    throw error;
  }
};

export const createArtifactStore = createContentAddressedArtifactStore;
