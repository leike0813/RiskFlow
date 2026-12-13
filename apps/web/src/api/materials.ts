import {
  MaterialCatalogPageV1Schema,
  MaterialCatalogQueryV1Schema,
  MaterialCommandV1Schema,
  ProjectMaterialMaintenanceCommandV1Schema,
  type ProjectMaterialMaintenanceCommandV1,
  ProjectMaterialAdoptionCommandV1Schema,
  ProjectMaterialAdoptionQueryV1Schema,
  ProjectMaterialAdoptionResultV1Schema,
  type MaterialCatalogPageV1,
  type MaterialCatalogQueryV1,
  type MaterialCommandV1,
  type ProjectMaterialAdoptionCommandV1,
  type ProjectMaterialAdoptionQueryV1,
  type ProjectMaterialAdoptionResultV1,
} from "@riskflow/contracts/materials";
import { AtomicCommitReceiptV1Schema, type AtomicCommitReceiptV1 } from "@riskflow/contracts/ports";
import {
  MaterialDocumentQueryV1Schema,
  MaterialDocumentResultV1Schema,
  MaterialImportCommandV1Schema,
  MaterialImportQueryV1Schema,
  MaterialImportResultV1Schema,
  type MaterialDocumentQueryV1,
  type MaterialDocumentResultV1,
  type MaterialImportCommandV1,
  type MaterialImportQueryV1,
  type MaterialImportResultV1,
} from "@riskflow/contracts/engineering-workspace";
import { clientError, getRaw, nextCommandId, postRaw, readOriginalBytes } from "./client";

const queryString = (query: Record<string, unknown>): string => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query))
    if (value !== undefined) params.set(key, String(value));
  return params.toString();
};

export const prepareMaterialImport = (
  payload: MaterialImportCommandV1["payload"],
): MaterialImportCommandV1 => {
  const commandId = nextCommandId("material-library", "material-import");
  return MaterialImportCommandV1Schema.parse({
    schemaVersion: "1",
    commandId,
    idempotencyKey: commandId,
    issuedAt: new Date().toISOString(),
    payload,
  });
};

export const sendMaterialImport = async (
  command: MaterialImportCommandV1,
  signal?: AbortSignal,
): Promise<MaterialImportResultV1> =>
  MaterialImportResultV1Schema.parse(
    await postRaw({
      path: "/api/v1/material-library/source-imports",
      body: MaterialImportCommandV1Schema.parse(command),
      ...(signal ? { signal } : {}),
    }),
  );

export const readMaterialImports = async (
  query: MaterialImportQueryV1,
  signal?: AbortSignal,
): Promise<MaterialImportResultV1> => {
  const parsed = MaterialImportQueryV1Schema.parse(query);
  return MaterialImportResultV1Schema.parse(
    await getRaw({
      path: `/api/v1/material-library/source-imports?${queryString(parsed)}`,
      ...(signal ? { signal } : {}),
    }),
  );
};

export const readMaterialCatalog = async (
  query: MaterialCatalogQueryV1,
  signal?: AbortSignal,
): Promise<MaterialCatalogPageV1> => {
  const parsed = MaterialCatalogQueryV1Schema.parse(query);
  return MaterialCatalogPageV1Schema.parse(
    await getRaw({
      path: `/api/v1/material-library/materials?${queryString(parsed)}`,
      ...(signal ? { signal } : {}),
    }),
  );
};

export const prepareMaterialAdoptionCommand = (
  projectId: string,
  action: ProjectMaterialAdoptionCommandV1["action"],
): ProjectMaterialAdoptionCommandV1 => {
  const commandId = nextCommandId(projectId, "material-adoption");
  return ProjectMaterialAdoptionCommandV1Schema.parse({
    schemaVersion: "1",
    commandId,
    idempotencyKey: commandId,
    issuedAt: new Date().toISOString(),
    action,
  });
};

export const sendMaterialAdoptionCommand = async (
  projectId: string,
  command: ProjectMaterialAdoptionCommandV1,
  signal?: AbortSignal,
): Promise<AtomicCommitReceiptV1> => {
  const parsed = ProjectMaterialAdoptionCommandV1Schema.parse(command);
  return AtomicCommitReceiptV1Schema.parse(
    await postRaw({
      path: `/api/v1/projects/${encodeURIComponent(projectId)}/material-adoptions`,
      body: parsed,
      ...(signal ? { signal } : {}),
    }),
  );
};

export const prepareMaterialMaintenance = (
  projectId: string,
  action: ProjectMaterialMaintenanceCommandV1["action"],
): ProjectMaterialMaintenanceCommandV1 => {
  const commandId = nextCommandId(projectId, "material-maintenance");
  return ProjectMaterialMaintenanceCommandV1Schema.parse({
    schemaVersion: "1",
    commandId,
    idempotencyKey: commandId,
    issuedAt: new Date().toISOString(),
    action,
  });
};

export const sendMaterialMaintenance = async (
  projectId: string,
  command: ProjectMaterialMaintenanceCommandV1,
) =>
  AtomicCommitReceiptV1Schema.parse(
    await postRaw({
      path: `/api/v1/projects/${encodeURIComponent(projectId)}/material-maintenance`,
      body: command,
    }),
  );

export const prepareMaterialCommand = (action: MaterialCommandV1["action"]): MaterialCommandV1 => {
  const commandId = nextCommandId("material-library", "material-command");
  return MaterialCommandV1Schema.parse({
    schemaVersion: "1",
    commandId,
    idempotencyKey: commandId,
    issuedAt: new Date().toISOString(),
    action,
  });
};

export const sendMaterialCommand = async (
  command: MaterialCommandV1,
  signal?: AbortSignal,
): Promise<AtomicCommitReceiptV1> =>
  AtomicCommitReceiptV1Schema.parse(
    await postRaw({
      path: "/api/v1/material-library/commands",
      body: MaterialCommandV1Schema.parse(command),
      ...(signal ? { signal } : {}),
    }),
  );

export const readMaterialAdoptions = async (
  projectId: string,
  query: ProjectMaterialAdoptionQueryV1,
  signal?: AbortSignal,
): Promise<ProjectMaterialAdoptionResultV1> => {
  const parsed = ProjectMaterialAdoptionQueryV1Schema.parse(query);
  return ProjectMaterialAdoptionResultV1Schema.parse(
    await getRaw({
      path: `/api/v1/projects/${encodeURIComponent(projectId)}/material-adoptions?${queryString(parsed)}`,
      ...(signal ? { signal } : {}),
    }),
  );
};

export const prepareMaterialDocumentQuery = (
  query: MaterialDocumentQueryV1,
): MaterialDocumentQueryV1 => MaterialDocumentQueryV1Schema.parse(query);

const safePathSegment = (value: string): string => {
  if (value.includes("/") || value.includes("\\")) throw clientError("CONTRACT_INVALID");
  return encodeURIComponent(value);
};

export const materialOriginalPath = (materialId: string, versionId: string): string =>
  `/api/v1/material-library/materials/${safePathSegment(materialId)}/originals/${safePathSegment(versionId)}`;

export const materialDocumentPath = (
  materialId: string,
  versionId: string,
  query: MaterialDocumentQueryV1,
): string => {
  const parsed = MaterialDocumentQueryV1Schema.parse(query);
  return `${materialOriginalPath(materialId, versionId)}?${queryString(parsed)}`;
};

export const readMaterialOriginalBytes = (
  materialId: string,
  versionId: string,
  signal: AbortSignal,
): Promise<Blob> =>
  readOriginalBytes({
    path: materialDocumentPath(materialId, versionId, { kind: "original" }),
    signal,
  });

export const readMaterialDocument = async (
  materialId: string,
  versionId: string,
  query: MaterialDocumentQueryV1,
  signal?: AbortSignal,
): Promise<MaterialDocumentResultV1> => {
  const parsed = MaterialDocumentQueryV1Schema.parse(query);
  if (parsed.kind === "original") throw clientError("CONTRACT_INVALID");
  return MaterialDocumentResultV1Schema.parse(
    await getRaw({
      path: materialDocumentPath(materialId, versionId, parsed),
      ...(signal ? { signal } : {}),
    }),
  );
};
