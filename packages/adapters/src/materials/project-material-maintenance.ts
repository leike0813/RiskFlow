import { ProjectMaterialMaintenanceCommandV1Schema } from "@riskflow/contracts/materials";
import type {
  MaterialCatalogServiceV1,
  ProjectMaterialMaintenancePortV1,
} from "@riskflow/core/materials";

/** 工程归属由路由确定，只接受放置修订与解析纠错。 */
export const createProjectMaterialMaintenancePort = (
  catalog: MaterialCatalogServiceV1,
): ProjectMaterialMaintenancePortV1 => ({
  execute: ({ command, projectId, sessionToken }) =>
    catalog.execute({
      principal: { sessionToken },
      ownerScope: { kind: "project", projectId },
      command: ProjectMaterialMaintenanceCommandV1Schema.parse(command),
    }),
});
