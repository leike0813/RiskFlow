import { z } from "zod";
import { VersionReferenceSchema } from "@riskflow/contracts/common";
import {
  SourceIngestionPlanV1Schema,
  SourceIngestionSourceV1Schema,
} from "@riskflow/contracts/engineering-workspace";
import { AgentTaskBudgetPolicyV1Schema } from "../../agent-runtime/schema.js";
import { ContentArtifactRefV1Schema } from "@riskflow/contracts/ports";
import { DraftParsedDocumentBodyV1Schema } from "../document-conversion/schema.js";
import { ArtifactRefV1Schema } from "../../artifacts/schema.js";

export const SourceIngestionDraftBodyV1Schema = z.strictObject({
  schemaVersion: z.literal("1"),
  projectId: z.string().min(1),
  batchId: z.string().min(1),
  itemId: z.string().min(1),
  sourceArtifactRef: ContentArtifactRefV1Schema,
  conversionPolicyRef: VersionReferenceSchema,
  qualityPolicyRef: VersionReferenceSchema,
  converterDeploymentRef: VersionReferenceSchema,
  parsedBody: DraftParsedDocumentBodyV1Schema,
  additionalParentArtifactRefs: z.array(ArtifactRefV1Schema),
  diagnostic: z.unknown(),
});

export const SourceIngestionPolicyV1Schema = z.strictObject({
  schemaVersion: z.literal("1"),
  policyRef: VersionReferenceSchema,
  definitionRef: VersionReferenceSchema,
  toolPolicyRef: VersionReferenceSchema,
  incrementSchemaRef: VersionReferenceSchema,
  validationPolicyRef: VersionReferenceSchema,
  catalogToolRef: VersionReferenceSchema,
  sliceToolRef: VersionReferenceSchema,
  maxOutputTokensPerInvocation: z.number().int().positive().optional(),
  budgetPolicy: AgentTaskBudgetPolicyV1Schema,
});
export type SourceIngestionPolicyV1 = z.infer<typeof SourceIngestionPolicyV1Schema>;

export const SourceIngestionFrozenInputV1Schema = z.strictObject({
  schemaVersion: z.literal("1"),
  workspaceId: z.string().min(1),
  projectId: z.string().min(1),
  ownerId: z.string().min(1),
  sources: z.array(SourceIngestionSourceV1Schema).min(1).max(50),
  policyRef: VersionReferenceSchema,
});
export type SourceIngestionFrozenInputV1 = z.infer<typeof SourceIngestionFrozenInputV1Schema>;
export const SourceIngestionReadActionV1Schema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("read-source-ingestion-catalog"),
    sourceKey: z.string().min(1),
    offset: z.number().int().nonnegative(),
  }),
  z.strictObject({
    kind: z.literal("read-source-ingestion-slice"),
    sourceKey: z.string().min(1),
    tableId: z.string().min(1).optional(),
    offset: z.number().int().nonnegative(),
  }),
]);
export type SourceIngestionReadActionV1 = z.infer<typeof SourceIngestionReadActionV1Schema>;
export const SourceIngestionCandidateV1Schema = z.strictObject({
  kind: z.literal("source-ingestion-plan"),
  plan: SourceIngestionPlanV1Schema,
});
export type SourceIngestionCandidateV1 = z.infer<typeof SourceIngestionCandidateV1Schema>;
export const SourceIngestionActionV1Schema = z.union([
  SourceIngestionReadActionV1Schema,
  SourceIngestionCandidateV1Schema,
]);
