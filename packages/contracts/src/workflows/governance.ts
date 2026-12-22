import { z } from "zod";

import { IdentifierSchema, IsoDateTimeSchema, VersionReferenceSchema } from "../common/index.js";
import { AgentTaskTypeV1Schema } from "../ports/index.js";

export const WorkflowPackageIdV1Schema = z.enum([
  "risk-flow",
  "identification",
  "assessment",
  "rule-compilation",
  "risk-candidate-generation",
  "assistant-dialog",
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
  action: z.enum(["default", "publish", "restore-default", "deactivate", "rollback"]),
  actorId: IdentifierSchema.optional(),
  publishedAt: IsoDateTimeSchema.optional(),
  // 停用与回滚追加的决定事实：原因码与回滚来源发布引用；发布与恢复默认不带这两个字段。
  reasonCode: IdentifierSchema.optional(),
  basedOnReleaseRef: VersionReferenceSchema.optional(),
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
  // 停用工作流包：只追加停用决定与原因，不删除也不改写既有发布与历史运行引用。
  z.strictObject({
    kind: z.literal("deactivate"),
    ...publication,
    reasonCode: IdentifierSchema,
  }),
  // 回滚到既有发布：以历史发布的精确配置追加一个新发布，历史发布与停用决定保持不变。
  z.strictObject({
    kind: z.literal("rollback"),
    ...publication,
    historicalReleaseRef: VersionReferenceSchema,
    reasonCode: IdentifierSchema,
  }),
]);

export const WorkflowManagementCommandResultV1Schema = z
  .discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("published"), release: WorkflowReleaseV1Schema }),
    // 停用与回滚各自返回真实登记的发布引用，MUST NOT 以 published 结果或追加默认配置冒充。
    z.strictObject({ kind: z.literal("deactivated"), release: WorkflowReleaseV1Schema }),
    z.strictObject({ kind: z.literal("rolled-back"), release: WorkflowReleaseV1Schema }),
    z.strictObject({
      kind: z.literal("conflict"),
      code: z.enum(["stale-release", "idempotency-conflict"]),
    }),
    z.strictObject({
      kind: z.literal("invalid"),
      code: z.enum(["parameter-out-of-range", "unknown-prompt", "package-unavailable"]),
      field: z.string().optional(),
    }),
  ])
  .superRefine((result, context) => {
    // 结果种类与追加的发布决定必须一致：停用与回滚不得以发布结果或默认配置冒充。
    const mismatch = {
      code: "custom" as const,
      path: ["release", "action"],
      message: "release action does not match the command result",
    };
    if (result.kind === "deactivated" && result.release.action !== "deactivate") {
      context.addIssue(mismatch);
    }
    if (result.kind === "rolled-back" && result.release.action !== "rollback") {
      context.addIssue(mismatch);
    }
    if (
      result.kind === "published" &&
      (result.release.action === "deactivate" || result.release.action === "rollback")
    ) {
      context.addIssue(mismatch);
    }
  });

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
