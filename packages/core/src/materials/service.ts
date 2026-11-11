import type {
  MaterialOriginalV1,
  MaterialPackageApprovalV1,
  MaterialParseResultV1,
} from "@riskflow/contracts/materials";
import type { MaterialOriginalRefV1, MaterialParseResultRefV1 } from "@riskflow/contracts/common";
import type {
  MaterialAccessDecisionV1,
  MaterialBusinessActionAuthorizationInputV1,
} from "../access/index.js";
import type { MaterialReadStoreV1, MaterialCatalogReadStoreV1 } from "./ports.js";
import {
  MaterialCatalogMutationCommandV1Schema,
  MaterialCommandV1Schema,
  MaterialPackageApprovalV1Schema,
  MaterialCatalogQueryV1Schema,
  MaterialCatalogPageV1Schema,
  ProjectMaterialAdoptionCommandV1Schema,
  type ProjectMaterialAdoptionCommandV1,
  type MaterialCatalogMutationCommandV1,
  type MaterialCatalogQueryV1,
} from "@riskflow/contracts/materials";
import type { OwnerScopeV2 } from "@riskflow/contracts/common";
import type { MaterialCatalogWriteStoreV1 } from "./ports.js";
import type { MaterialAuthorizationPortV1 } from "../access/index.js";
import { AccessServiceError } from "../access/index.js";
import type { LocalIdentityAccessV1 } from "../access/index.js";
import type { ProjectMaterialAdoptionStoreV1, MaterialPublicationLookupV1 } from "./ports.js";
import type { MaterialPublicationWriteStoreV1, MaterialPublicationCommandV1 } from "./ports.js";

type MaterialPublicationRequestV1 = {
  readonly principal: MaterialBusinessActionAuthorizationInputV1["principal"];
  readonly command: MaterialPublicationCommandV1;
};

export class MaterialPublicationServiceV1 {
  constructor(
    private readonly store: MaterialPublicationWriteStoreV1,
    private readonly materials: MaterialReadStoreV1,
    private readonly publications: MaterialPublicationLookupV1,
    private readonly access: Pick<MaterialAuthorizationPortV1, "authorizeMaterialBusinessAction">,
  ) {}

  async execute(request: MaterialPublicationRequestV1) {
    return this.#execute(request);
  }

  async executePreapproved(
    request: MaterialPublicationRequestV1,
    approval: MaterialPackageApprovalV1,
  ) {
    return this.#execute(request, MaterialPackageApprovalV1Schema.parse(approval));
  }

  async #execute(
    request: MaterialPublicationRequestV1,
    packageApproval?: MaterialPackageApprovalV1,
  ) {
    const parsed = MaterialCommandV1Schema.parse(request.command);
    if (parsed.action.kind !== "publish" && parsed.action.kind !== "withdraw")
      throw new MaterialError("BUSINESS_BLOCKED");
    const action = parsed.action;
    if (packageApproval !== undefined && action.kind !== "publish")
      throw new MaterialError("BUSINESS_BLOCKED");
    const item = await this.materials.readItem(action.materialId);
    if (item?.ownerScope.kind !== "system") throw new MaterialError("AUTHORIZATION_DENIED");
    const decision = await this.access.authorizeMaterialBusinessAction({
      principal: request.principal,
      ownerScope: item.ownerScope,
      capability: "material-library.maintain",
      materialIds: [item.materialId],
      invocationId: parsed.commandId,
    });
    if (packageApproval !== undefined && packageApproval.registeredBy !== decision.context.actorId)
      throw new MaterialError("AUTHORIZATION_DENIED");
    if (action.kind === "publish") {
      await readMaterialPublicationSource(this.materials, action);
    } else {
      const publication = await this.publications.readPublication(action.publicationRef);
      if (publication?.materialId !== item.materialId)
        throw new MaterialError("AUTHORIZATION_DENIED");
    }
    return packageApproval === undefined
      ? this.store.executePublication({ ...parsed, action }, decision)
      : this.store.executePreapprovedPublication({ ...parsed, action }, decision, packageApproval);
  }
}

export interface MaterialReadRequestV1 {
  readonly principal: MaterialBusinessActionAuthorizationInputV1["principal"];
  readonly invocationId: string;
  readonly originalRef: MaterialOriginalRefV1;
  readonly parseResultRef?: MaterialParseResultRefV1;
  readonly frozenDecision?: MaterialAccessDecisionV1;
}

export interface MaterialReadResultV1 {
  readonly original: MaterialOriginalV1;
  readonly parseResult?: MaterialParseResultV1;
  readonly access: MaterialAccessDecisionV1;
}

export class MaterialError extends Error {
  constructor(readonly code: "AUTHORIZATION_DENIED" | "BUSINESS_BLOCKED" | "STALE_VERSION") {
    super(code);
    this.name = "MaterialError";
  }
}

export async function readMaterialPublicationSource(
  store: MaterialReadStoreV1,
  action: Extract<MaterialPublicationCommandV1["action"], { kind: "publish" }>,
) {
  const [original, parse] = await Promise.all([
    store.readOriginal(action.originalRef),
    store.readParseResult(action.parseResultRef),
  ]);
  if (
    original?.materialId !== action.materialId ||
    parse?.status !== "succeeded" ||
    parse.originalRef.reference.entityId !== original.originalRef.reference.entityId ||
    parse.originalRef.reference.versionId !== original.originalRef.reference.versionId ||
    parse.contentHash !== original.contentHash
  )
    throw new MaterialError("BUSINESS_BLOCKED");
  return { original, parse };
}

export class MaterialReaderV1 {
  constructor(
    private readonly store: MaterialReadStoreV1,
    private readonly access: Pick<MaterialAuthorizationPortV1, "authorizeMaterialBusinessAction">,
  ) {}

  async read(request: MaterialReadRequestV1): Promise<MaterialReadResultV1> {
    const original = await this.store.readOriginal(request.originalRef);
    if (original === undefined) throw new MaterialError("AUTHORIZATION_DENIED");
    const parseResult =
      request.parseResultRef === undefined
        ? await this.store.readCurrentParse(original.originalRef)
        : await this.store.readParseResult(request.parseResultRef);
    if (request.parseResultRef !== undefined && parseResult === undefined)
      throw new MaterialError("BUSINESS_BLOCKED");
    if (
      parseResult !== undefined &&
      (parseResult.originalRef.reference.entityId !== original.originalRef.reference.entityId ||
        parseResult.originalRef.reference.versionId !== original.originalRef.reference.versionId ||
        parseResult.contentHash !== original.contentHash)
    )
      throw new MaterialError("BUSINESS_BLOCKED");
    const access = await this.access.authorizeMaterialBusinessAction({
      principal: request.principal,
      ownerScope: original.ownerScope,
      capability: "material-library.read",
      materialIds: [original.materialId],
      requestedArtifactRefs: [
        original.artifactRef,
        ...(parseResult?.status === "succeeded"
          ? [parseResult.documentArtifactRef, parseResult.jsonLdArtifactRef]
          : []),
      ],
      invocationId: request.invocationId,
      ...(request.frozenDecision === undefined ? {} : { frozenDecision: request.frozenDecision }),
    });
    return { original, access, ...(parseResult === undefined ? {} : { parseResult }) };
  }
}

export class MaterialCatalogServiceV1 {
  constructor(
    private readonly store: MaterialCatalogWriteStoreV1,
    private readonly access: Pick<MaterialAuthorizationPortV1, "authorizeMaterialBusinessAction">,
  ) {}

  async execute(request: {
    readonly principal: MaterialBusinessActionAuthorizationInputV1["principal"];
    readonly ownerScope: OwnerScopeV2;
    readonly command: MaterialCatalogMutationCommandV1;
  }) {
    const command = MaterialCatalogMutationCommandV1Schema.parse(request.command);
    const decision = await this.access.authorizeMaterialBusinessAction({
      principal: request.principal,
      ownerScope: request.ownerScope,
      capability: "material-library.maintain",
      materialIds: command.action.kind === "create-material" ? [] : [command.action.materialId],
      ...((command.action.kind === "create-material" ||
        command.action.kind === "revise-placement") &&
      command.action.spatialScopeRefs
        ? { requestedSpatialScopeRefs: command.action.spatialScopeRefs }
        : {}),
      invocationId: command.commandId,
    });
    return this.store.executeCatalogMutation(command, decision);
  }
}

export class MaterialCatalogReaderV1 {
  constructor(
    private readonly store: MaterialCatalogReadStoreV1,
    private readonly access: Pick<MaterialAuthorizationPortV1, "authorizeMaterialBusinessAction">,
  ) {}

  async read(request: {
    readonly principal: MaterialBusinessActionAuthorizationInputV1["principal"];
    readonly ownerScope: OwnerScopeV2;
    readonly invocationId: string;
    readonly query: MaterialCatalogQueryV1;
  }) {
    const query = MaterialCatalogQueryV1Schema.parse(request.query);
    await this.access.authorizeMaterialBusinessAction({
      principal: request.principal,
      ownerScope: request.ownerScope,
      capability: "material-library.read",
      materialIds: [],
      invocationId: `${request.invocationId}:catalog`,
    });
    const candidates = await this.store.readCatalogCandidates(request.ownerScope, query);
    const items = [];
    for (const entry of candidates.items) {
      try {
        await this.access.authorizeMaterialBusinessAction({
          principal: request.principal,
          ownerScope: request.ownerScope,
          capability: "material-library.read",
          materialIds: [entry.item.materialId],
          requestedArtifactRefs: entry.original === undefined ? [] : [entry.original.artifactRef],
          invocationId: `${request.invocationId}:${entry.item.materialId}`,
        });
        items.push(entry);
      } catch (error) {
        if (
          !(error instanceof MaterialError && error.code === "AUTHORIZATION_DENIED") &&
          !(error instanceof AccessServiceError && error.details.code === "AUTHORIZATION_DENIED")
        )
          throw error;
      }
    }
    return MaterialCatalogPageV1Schema.parse({ ...candidates, items });
  }
}

export class ProjectMaterialAdoptionServiceV1 {
  constructor(
    private readonly store: ProjectMaterialAdoptionStoreV1,
    private readonly materials: MaterialReadStoreV1,
    private readonly publications: MaterialPublicationLookupV1,
    private readonly access: Pick<LocalIdentityAccessV1, "authorize"> &
      Pick<MaterialAuthorizationPortV1, "authorizeMaterialBusinessAction">,
  ) {}

  async execute(input: {
    readonly projectId: string;
    readonly sessionToken: string;
    readonly command: ProjectMaterialAdoptionCommandV1;
  }) {
    const command = ProjectMaterialAdoptionCommandV1Schema.parse(input.command);
    const action = command.action;
    const previous =
      action.kind === "withdraw"
        ? await this.store.readAdoption(input.projectId, action.adoptionId)
        : undefined;
    if (action.kind === "withdraw" && previous === undefined)
      throw new MaterialError("AUTHORIZATION_DENIED");
    const project = await this.access.authorize({
      invocation: { kind: "human-session", sessionToken: input.sessionToken },
      projectId: input.projectId,
      branch: "knowledge-modeling.submit-revision",
      invocationId: command.commandId,
      requestedAt: command.issuedAt,
      requestedSpatialScopeRefs:
        action.kind === "adopt" ? action.spatialScopeRefs : previous!.spatialScopeRefs,
      requestedSourceVersionRefs: [],
    });
    if (project.redacted) throw new MaterialError("AUTHORIZATION_DENIED");
    let materialAccess: MaterialAccessDecisionV1 | undefined;
    if (action.kind === "adopt") {
      const publication = await this.publications.readPublication(action.publicationRef);
      if (publication === undefined) throw new MaterialError("AUTHORIZATION_DENIED");
      const [item, original, parsed] = await Promise.all([
        this.materials.readItem(publication.materialId),
        this.materials.readOriginal(publication.originalRef),
        this.materials.readParseResult(publication.parseResultRef),
      ]);
      materialAccess = await this.access.authorizeMaterialBusinessAction({
        principal: { sessionToken: input.sessionToken },
        ownerScope: { kind: "system" },
        capability: "material-library.read",
        materialIds: [publication.materialId],
        requestedArtifactRefs: [
          ...(original === undefined ? [] : [original.artifactRef]),
          ...(parsed?.status === "succeeded"
            ? [parsed.documentArtifactRef, parsed.jsonLdArtifactRef]
            : []),
        ],
        invocationId: `${command.commandId}:standard`,
      });
      if (
        publication.status !== "published" ||
        item?.ownerScope.kind !== "system" ||
        item.category !== "standard" ||
        original === undefined ||
        original.materialId !== item.materialId ||
        parsed?.status !== "succeeded" ||
        parsed.originalRef.reference.entityId !== original.originalRef.reference.entityId ||
        parsed.originalRef.reference.versionId !== original.originalRef.reference.versionId ||
        parsed.contentHash !== original.contentHash
      )
        throw new MaterialError("BUSINESS_BLOCKED");
    }
    return this.store.executeAdoption({
      projectId: input.projectId,
      command,
      authorization: project.context,
      ...(materialAccess === undefined ? {} : { materialAccess }),
    });
  }
}
