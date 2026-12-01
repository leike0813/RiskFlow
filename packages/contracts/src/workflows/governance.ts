import { z } from "zod";

import { IdentifierSchema, IsoDateTimeSchema, VersionReferenceSchema } from "../common/index.js";
import { AgentTaskTypeV1Schema } from "../ports/index.js";

export const WorkflowPackageIdV1Schema = z.enum([
  "risk-flow",
  "identification",
  "assessment",
  "rule-compilation",
  "risk-candidate-generation",
  ...AgentTaskTypeV1Schema.options,
]);

export const WorkflowPackageParameterV1Schema = z.enum(["maxTurns", "maxWeightedTokens", "topK"]);

export const WorkflowStageV1Schema = z.strictObject({
  id: IdentifierSchema,
  label: z.string().trim().min(1),
});

export const WorkflowEdgeV1Schema = z.strictObject({
  from: IdentifierSchema,
  to: IdentifierSchema,
  condition: z.string().trim().min(1).optional(),
});

const WorkflowPromptTextV1Schema = z.string().trim().min(1).max(32000);
const positive = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);

export const WorkflowPackageConfigurationV1Schema = z.strictObject({
  prompts: z.record(IdentifierSchema, WorkflowPromptTextV1Schema),
  parameters: z.strictObject({
    maxTurns: positive.optional(),
    maxWeightedTokens: positive.optional(),
    topK: positive.optional(),
  }),
});

export const WorkflowPackageDescriptorV1Schema = z.strictObject({
  id: WorkflowPackageIdV1Schema,
  codeVersion: IdentifierSchema,
  title: z.string().trim().min(1),
  kind: z.enum(["graph", "agent", "model"]),
  stages: z.array(WorkflowStageV1Schema).min(1),
  edges: z.array(WorkflowEdgeV1Schema),
  defaultConfiguration: WorkflowPackageConfigurationV1Schema,
  parameterLimits: z.partialRecord(WorkflowPackageParameterV1Schema, positive),
});

export const WorkflowReleaseV1Schema = z.strictObject({
  releaseRef: VersionReferenceSchema,
  workflowId: WorkflowPackageIdV1Schema,
  codeVersion: IdentifierSchema,
  configuration: WorkflowPackageConfigurationV1Schema,
  action: z.enum(["default", "publish", "restore-default"]),
  actorId: IdentifierSchema.optional(),
  publishedAt: IsoDateTimeSchema.optional(),
});

export const WorkflowManagementQueryV1Schema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("list") }),
  z.strictObject({
    kind: z.literal("read"),
    workflowId: WorkflowPackageIdV1Schema,
    beforeVersion: positive.optional(),
  }),
]);

export const WorkflowManagementQueryResultV1Schema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("list"),
    items: z.array(
      z.strictObject({
        id: WorkflowPackageIdV1Schema,
        title: z.string(),
        kind: WorkflowPackageDescriptorV1Schema.shape.kind,
        effectiveRef: VersionReferenceSchema,
      }),
    ),
  }),
  z.strictObject({
    kind: z.literal("read"),
    descriptor: WorkflowPackageDescriptorV1Schema,
    effective: WorkflowReleaseV1Schema,
    history: z.array(WorkflowReleaseV1Schema).max(25),
    beforeVersion: positive.optional(),
  }),
]);

const publication = {
  workflowId: WorkflowPackageIdV1Schema,
  expectedReleaseRef: VersionReferenceSchema,
  idempotencyKey: IdentifierSchema,
};

export const WorkflowManagementCommandV1Schema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("publish"),
    ...publication,
    configuration: WorkflowPackageConfigurationV1Schema,
  }),
  z.strictObject({ kind: z.literal("restore-default"), ...publication }),
]);

export const WorkflowManagementCommandResultV1Schema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("published"), release: WorkflowReleaseV1Schema }),
  z.strictObject({
    kind: z.literal("conflict"),
    code: z.enum(["stale-release", "idempotency-conflict"]),
  }),
  z.strictObject({
    kind: z.literal("invalid"),
    code: z.enum(["parameter-out-of-range", "unknown-prompt", "package-unavailable"]),
    field: z.string().optional(),
  }),
]);

export type WorkflowPackageIdV1 = z.infer<typeof WorkflowPackageIdV1Schema>;
export type WorkflowPackageConfigurationV1 = z.infer<typeof WorkflowPackageConfigurationV1Schema>;
export type WorkflowPackageDescriptorV1 = z.infer<typeof WorkflowPackageDescriptorV1Schema>;
export type WorkflowReleaseV1 = z.infer<typeof WorkflowReleaseV1Schema>;
export type WorkflowManagementQueryV1 = z.infer<typeof WorkflowManagementQueryV1Schema>;
export type WorkflowManagementQueryResultV1 = z.infer<typeof WorkflowManagementQueryResultV1Schema>;
export type WorkflowManagementCommandV1 = z.infer<typeof WorkflowManagementCommandV1Schema>;
export type WorkflowManagementCommandResultV1 = z.infer<
  typeof WorkflowManagementCommandResultV1Schema
>;

export interface WorkflowManagementPortV1 {
  read(query: WorkflowManagementQueryV1): Promise<WorkflowManagementQueryResultV1 | undefined>;
  execute(
    command: WorkflowManagementCommandV1,
    caller: {
      readonly sessionToken: string;
      readonly invocationId: string;
      readonly issuedAt: string;
    },
  ): Promise<WorkflowManagementCommandResultV1 | undefined>;
}
