import { z } from "zod";
import {
  EvaluationUnitRefV1Schema,
  IsoDateTimeSchema,
  VersionReferenceSchema,
  type VersionReference,
} from "./common/index.js";

const id = z.uuid();
const version = z.int().nonnegative();
const unit = EvaluationUnitRefV1Schema.optional();
const message = z.string().trim().min(1).max(8192);
export const AssistantWorkKeySchema = z.strictObject({
  kind: z.enum(["run", "standalone"]),
  ref: VersionReferenceSchema,
});
export type AssistantWorkKey = z.infer<typeof AssistantWorkKeySchema>;
const status = z.enum(["running", "waiting", "completed", "failed", "cancelled", "unknown"]);
const before = z.string().min(1).max(4096).optional();
const workItem = z.strictObject({
  work: AssistantWorkKeySchema,
  title: z.string().min(1),
  startedAt: IsoDateTimeSchema,
  status,
  stage: z.string().optional(),
  taskRef: VersionReferenceSchema.optional(),
  waitingKind: z.string().optional(),
  result: z.string().optional(),
  scope: z.string().optional(),
});
export type AssistantWorkItem = z.infer<typeof workItem>;

export const AssistantRequestSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("list"), before: id.optional() }),
  z.strictObject({ kind: z.literal("detail"), id, before: z.int().positive().optional() }),
  z.strictObject({
    kind: z.literal("works"),
    unit,
    status: status.optional(),
    query: z.string().trim().max(120).optional(),
    before,
  }),
  z
    .strictObject({
      kind: z.literal("workflow"),
      taskRef: VersionReferenceSchema.optional(),
      work: AssistantWorkKeySchema.optional(),
      before,
    })
    .refine((v) => !!v.taskRef !== !!v.work),
  z.strictObject({ kind: z.literal("awaiting"), unit }),
  z.strictObject({ kind: z.literal("create"), id }),
  z
    .strictObject({
      kind: z.literal("send"),
      id,
      version,
      turnId: id,
      text: message,
      unit,
      taskRef: VersionReferenceSchema.optional(),
      work: AssistantWorkKeySchema.optional(),
    })
    .refine((v) => !(v.taskRef && v.work)),
  z.strictObject({ kind: z.literal("end"), id, version }),
]);
export type AssistantRequest = z.infer<typeof AssistantRequestSchema>;
export const AssistantLinkSchema = z.strictObject({
  work: AssistantWorkKeySchema.optional(),
  label: z.string().min(1).max(1024),
  path: z
    .string()
    .regex(/^\/(?![/\\])[^\\\r\n]*$/)
    .optional(),
});
export type AssistantLink = z.infer<typeof AssistantLinkSchema>;
const session = z.strictObject({
  id,
  title: z.string().min(1),
  version,
  updatedAt: IsoDateTimeSchema,
  ended: z.boolean(),
  runRef: VersionReferenceSchema.optional(),
  workKind: AssistantWorkKeySchema.shape.kind.optional(),
});
export type AssistantSessionInfo = z.infer<typeof session>;
export type AssistantStoredSession = AssistantSessionInfo & {
  releaseRef: VersionReference;
  modelRef: VersionReference;
};
const activity = z.strictObject({
  id: z.string().min(1),
  label: z.string().min(1).max(128),
  state: z.enum(["started", "completed", "failed"]),
});
export type AssistantActivity = z.infer<typeof activity>;
const turn = z.strictObject({
  activities: z.array(activity).optional(),
  id,
  version,
  text: message,
  unit,
  createdAt: IsoDateTimeSchema,
  state: z.enum(["running", "waiting", "completed", "failed", "stopped"]),
  answer: z.string(),
  retryRead: z.boolean().optional(),
  totalTokens: z.int().nonnegative().optional(),
  sources: z.array(AssistantLinkSchema),
  actions: z.array(AssistantLinkSchema),
});
export type AssistantTurn = z.infer<typeof turn>;
export type AssistantStoredTurn = Omit<AssistantTurn, "sources" | "actions"> & {
  sources: unknown[];
  actions: unknown[];
  checks: unknown[];
  modelRefs: unknown[];
};
const detail = z.strictObject({ session, turns: z.array(turn), more: z.boolean() });
const step = z.strictObject({
  link: AssistantLinkSchema.optional(),
  id: z.string().optional(),
  tokens: z.int().nonnegative().optional(),
  origin: z.enum(["system", "model", "tool", "user"]).optional(),
  summary: z.string().optional(),
  taskRef: VersionReferenceSchema.optional(),
  kind: z.enum(["start", "step", "wait", "response", "accepted", "resume", "finish", "failure"]),
  at: IsoDateTimeSchema,
  mine: z.boolean().optional(),
  waitingKind: z.string().optional(),
  stage: z.string().optional(),
});
export type AssistantStep = z.infer<typeof step>;
export const AssistantResultSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("list"),
    items: z.array(session),
    nextCursor: z.string().optional(),
  }),
  z.strictObject({
    kind: z.literal("works"),
    items: z.array(workItem).max(20),
    nextCursor: before,
  }),
  detail.extend({ kind: z.literal("detail") }),
  z.strictObject({
    kind: z.literal("workflow"),
    runRef: VersionReferenceSchema,
    terminal: z.boolean(),
    work: AssistantWorkKeySchema.optional(),
    item: workItem.optional(),
    tasks: z
      .array(
        z.strictObject({
          taskRef: VersionReferenceSchema,
          taskType: z.string(),
          status: z.string(),
          at: IsoDateTimeSchema,
        }),
      )
      .max(64)
      .optional(),
    nextCursor: before,
    steps: z.array(step).max(128).optional(),
    approval: AssistantLinkSchema.optional(),
    detail: detail.optional(),
  }),
  z.strictObject({ kind: z.literal("awaiting"), items: z.array(AssistantLinkSchema) }),
  z.strictObject({ kind: z.literal("ended") }),
]);
export type AssistantResult = z.infer<typeof AssistantResultSchema>;

export const AssistantStreamEventSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("activity"), turnId: id, activity }),
  z.strictObject({ kind: z.literal("delta"), turnId: id, text: z.string() }),
  z.strictObject({ kind: z.literal("final"), turnId: id, result: AssistantResultSchema }),
  z.strictObject({ kind: z.literal("error"), turnId: id, message: z.string() }),
]);
export type AssistantStreamEvent = z.infer<typeof AssistantStreamEventSchema>;
