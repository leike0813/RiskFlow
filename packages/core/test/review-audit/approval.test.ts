import { describe, expect, it } from "vitest";

import {
  ApprovalDecisionRefV1Schema,
  ApprovalSubmissionRefV1Schema,
  type ApprovalSubmissionRefV1,
  type ReviewDecisionV1,
  type ReviewTargetRefV1,
} from "@riskflow/contracts/ports";
import {
  ApprovalDecisionStateV1Schema,
  ApprovalSubmissionStateV1Schema,
  approvalStableTargetKey,
  approvalSubmissionRefEquals,
  createApprovalSubmission,
  decideApprovalSubmission,
  resubmitApprovalSubmission,
  supersedeApprovalSubmission,
  withdrawApprovalSubmission,
  type ApprovalResultV1,
  type ApprovalSubmissionStateV1,
} from "../../src/review-audit/index.js";

const PROJECT_ID = "project-1";
const SUBMITTED_AT = "2030-01-01T00:00:00.000Z";
const DECIDED_AT = "2030-01-01T00:05:00.000Z";
const AUTHORIZATION_CONTEXT_REF = {
  kind: "authorization-context" as const,
  reference: { entityId: "authorization-1", versionId: "1" },
};

const versionRef = (entityId: string, versionId = "1") => ({ entityId, versionId });

const targetRef = (
  kind: ReviewTargetRefV1["kind"],
  entityId: string,
  versionId = "1",
): ReviewTargetRefV1 => ({ kind, reference: versionRef(entityId, versionId) }) as ReviewTargetRefV1;

const submissionRef = (
  approvalPoint: ApprovalSubmissionRefV1["approvalPoint"],
  target: ReviewTargetRefV1,
  entityId: string,
  versionId = "1",
): ApprovalSubmissionRefV1 =>
  ApprovalSubmissionRefV1Schema.parse({
    kind: "approval-submission",
    reference: versionRef(entityId, versionId),
    approvalPoint,
    targetRef: target,
  });

const decisionRef = (entityId: string) =>
  ApprovalDecisionRefV1Schema.parse({
    kind: "approval-decision",
    reference: versionRef(entityId),
  });

const ok = <T>(result: ApprovalResultV1<T>): T => {
  if (!result.ok) throw new Error(`unexpected rejection: ${result.reasonCode}`);
  return result.value;
};

const POINTS = [
  {
    point: "identification-acceptance",
    target: targetRef("identification-group", "group-1"),
    approve: { reviewType: "identification-group", kind: "approve-unchanged" },
    returned: { reviewType: "identification-group", kind: "return-upstream" },
    blocking: true,
  },
  {
    point: "scoring-acceptance",
    target: targetRef("content-artifact", "scoring-1"),
    approve: { reviewType: "assessment-scoring", kind: "approve-candidate" },
    returned: { reviewType: "assessment-scoring", kind: "return-for-revision" },
    blocking: true,
  },
  {
    point: "response-adoption",
    target: targetRef("recommendation-candidate", "candidate-1"),
    approve: {
      reviewType: "response-candidate",
      kind: "submit-revised-candidate",
      revisedCandidateRef: targetRef("recommendation-candidate", "candidate-1-revised", "2"),
    },
    returned: { reviewType: "response-candidate", kind: "reject" },
    blocking: false,
  },
  {
    point: "calibration-approval",
    target: targetRef("calibration-suggestion", "suggestion-1"),
    approve: { reviewType: "calibration-suggestion", kind: "approve-draft-creation" },
    returned: { reviewType: "calibration-suggestion", kind: "return-for-revision" },
    blocking: false,
  },
] as const satisfies readonly {
  readonly point: ApprovalSubmissionRefV1["approvalPoint"];
  readonly target: ReviewTargetRefV1;
  readonly approve: ReviewDecisionV1;
  readonly returned: ReviewDecisionV1;
  readonly blocking: boolean;
}[];

const createFor = (
  entry: (typeof POINTS)[number],
  suffix: string,
  options: { readonly targetVersion?: string; readonly waitingRun?: boolean } = {},
): ApprovalResultV1<ApprovalSubmissionStateV1> =>
  createApprovalSubmission({
    approvalSubmissionRef: submissionRef(
      entry.point,
      {
        ...entry.target,
        reference: versionRef(entry.target.reference.entityId, options.targetVersion),
      },
      `submission-${suffix}`,
    ),
    projectId: PROJECT_ID,
    submittedByActorId: "actor-1",
    submittedAt: SUBMITTED_AT,
    ...(entry.blocking && options.waitingRun !== false
      ? { waitingRunRef: { kind: "workflow-run" as const, reference: versionRef(`run-${suffix}`) } }
      : {}),
  });

const decideFor = (
  submission: ApprovalSubmissionStateV1 | undefined,
  entry: (typeof POINTS)[number],
  decision: ReviewDecisionV1,
  options: { readonly reason?: string; readonly projectId?: string; readonly suffix?: string } = {},
) =>
  decideApprovalSubmission({
    submission,
    command: {
      projectId: options.projectId ?? PROJECT_ID,
      approvalSubmissionRef:
        submission?.approvalSubmissionRef ?? submissionRef(entry.point, entry.target, "missing"),
      targetRef: submission?.approvalSubmissionRef.targetRef ?? entry.target,
      decision,
      ...(options.reason === undefined ? {} : { reason: options.reason }),
    },
    approvalDecisionRef: decisionRef(`decision-${options.suffix ?? entry.point}`),
    decidedByActorId: "actor-2",
    authorizationContextRef: AUTHORIZATION_CONTEXT_REF,
    decidedAt: DECIDED_AT,
    recordedAt: DECIDED_AT,
  });

describe("审批提交（IP-08）", () => {
  it("四个审批点提交即冻结对象版本", () => {
    for (const entry of POINTS) {
      const submission = ok(createFor(entry, entry.point));
      expect(submission.status).toBe("submitted");
      expect(submission.projectId).toBe(PROJECT_ID);
      expect(submission.submittedByActorId).toBe("actor-1");
      expect(submission.submittedAt).toBe(SUBMITTED_AT);
      expect(submission.approvalSubmissionRef.approvalPoint).toBe(entry.point);
      expect(submission.approvalSubmissionRef.targetRef).toEqual(entry.target);
      expect(submission.approvalDecisionRef).toBeUndefined();
      expect(submission.waitingRunRef?.kind).toBe(entry.blocking ? "workflow-run" : undefined);
      expect(ApprovalSubmissionStateV1Schema.safeParse(submission).success).toBe(true);
    }
  });

  it("阻塞型审批点缺等待运行被确定性拒绝", () => {
    for (const entry of POINTS.filter((candidate) => candidate.blocking)) {
      expect(createFor(entry, "no-run", { waitingRun: false })).toEqual({
        ok: false,
        resultCode: "UNSUPPORTED_CONTRACT",
        reasonCode: "approval-blocking-point-requires-waiting-run",
      });
    }
    for (const entry of POINTS.filter((candidate) => !candidate.blocking)) {
      expect(ok(createFor(entry, "no-run", { waitingRun: false })).status).toBe("submitted");
    }
  });

  it("状态行拒绝未决定的终态字段、缺时间的终态与多余字段", () => {
    const submitted = ok(createFor(POINTS[0], "state"));
    expect(
      ApprovalSubmissionStateV1Schema.safeParse({
        ...submitted,
        approvalDecisionRef: decisionRef("decision-state"),
      }).success,
    ).toBe(false);
    for (const status of ["approved", "returned", "withdrawn", "superseded"] as const) {
      expect(ApprovalSubmissionStateV1Schema.safeParse({ ...submitted, status }).success).toBe(
        false,
      );
    }
    expect(
      ApprovalSubmissionStateV1Schema.safeParse({
        ...submitted,
        status: "superseded",
        supersededAt: DECIDED_AT,
      }).success,
    ).toBe(false);
    expect(
      ApprovalSubmissionStateV1Schema.safeParse({ ...submitted, unexpected: true }).success,
    ).toBe(false);
  });

  it("撤回只在 submitted 可用，已决定提交保持不变", () => {
    const submitted = ok(createFor(POINTS[1], "withdraw"));
    const withdrawn = ok(
      withdrawApprovalSubmission(submitted, {
        projectId: PROJECT_ID,
        approvalSubmissionRef: submitted.approvalSubmissionRef,
        at: DECIDED_AT,
      }),
    );
    expect(withdrawn.status).toBe("withdrawn");
    expect(withdrawn.withdrawnAt).toBe(DECIDED_AT);
    expect(withdrawn.approvalDecisionRef).toBeUndefined();

    const decided = ok(decideFor(submitted, POINTS[1], POINTS[1].approve)).submission;
    const withdrawInput = {
      projectId: PROJECT_ID,
      approvalSubmissionRef: submitted.approvalSubmissionRef,
      at: DECIDED_AT,
    };
    expect(withdrawApprovalSubmission(decided, withdrawInput)).toEqual({
      ok: false,
      resultCode: "STALE_VERSION",
      reasonCode: "approval-submission-not-submitted",
    });
    expect(withdrawApprovalSubmission(withdrawn, withdrawInput)).toMatchObject({
      ok: false,
      resultCode: "STALE_VERSION",
      reasonCode: "approval-submission-not-submitted",
    });
    expect(withdrawApprovalSubmission(undefined, withdrawInput)).toEqual({
      ok: false,
      resultCode: "ENTITY_NOT_FOUND",
      reasonCode: "approval-submission-not-found",
    });
    expect(
      withdrawApprovalSubmission(submitted, { ...withdrawInput, projectId: "project-2" }),
    ).toMatchObject({ ok: false, reasonCode: "approval-submission-project-mismatch" });
    expect(
      withdrawApprovalSubmission(submitted, {
        ...withdrawInput,
        approvalSubmissionRef: submissionRef(
          submitted.approvalSubmissionRef.approvalPoint,
          submitted.approvalSubmissionRef.targetRef,
          submitted.approvalSubmissionRef.reference.entityId,
          "2",
        ),
      }),
    ).toMatchObject({ ok: false, reasonCode: "approval-submission-version-mismatch" });
  });

  it("重提产生新提交行并把旧待决定提交置为 superseded", () => {
    const entry = POINTS[3];
    const previous = ok(createFor(entry, "resubmit"));
    const nextRef = submissionRef(
      entry.point,
      { ...entry.target, reference: versionRef(entry.target.reference.entityId, "2") },
      "submission-resubmit-2",
    );
    const result = ok(
      resubmitApprovalSubmission({
        previous,
        projectId: PROJECT_ID,
        approvalSubmissionRef: previous.approvalSubmissionRef,
        nextApprovalSubmissionRef: nextRef,
        submittedByActorId: "actor-1",
        submittedAt: DECIDED_AT,
        commandId: "command-resubmit",
      }),
    );
    expect(result.submission.status).toBe("submitted");
    expect(result.submission.approvalSubmissionRef).toEqual(nextRef);
    expect(result.superseded?.status).toBe("superseded");
    expect(result.superseded?.supersededAt).toBe(DECIDED_AT);
    expect(result.superseded?.supersededByCommandId).toBe("command-resubmit");
    expect(result.superseded?.supersededByActor).toBe("actor-1");
    // 旧提交冻结的对象版本保持可追溯。
    expect(result.superseded?.approvalSubmissionRef.targetRef).toEqual(entry.target);
    expect(approvalStableTargetKey(nextRef)).toBe(
      approvalStableTargetKey(previous.approvalSubmissionRef),
    );
    expect(approvalSubmissionRefEquals(nextRef, previous.approvalSubmissionRef)).toBe(false);
  });

  it("已决定或已撤回的提交不被新版本覆盖", () => {
    const entry = POINTS[0];
    const previous = ok(createFor(entry, "immutable"));
    const nextRef = submissionRef(
      entry.point,
      { ...entry.target, reference: versionRef(entry.target.reference.entityId, "2") },
      "submission-immutable-2",
    );
    const resubmitInput = {
      projectId: PROJECT_ID,
      approvalSubmissionRef: previous.approvalSubmissionRef,
      nextApprovalSubmissionRef: nextRef,
      submittedByActorId: "actor-1",
      submittedAt: DECIDED_AT,
      commandId: "command-resubmit",
    };
    const approved = ok(decideFor(previous, entry, entry.approve)).submission;
    const afterApproved = ok(resubmitApprovalSubmission({ previous: approved, ...resubmitInput }));
    expect(afterApproved.superseded).toBeUndefined();
    expect(afterApproved.submission.status).toBe("submitted");
    // 阻塞型审批点的重提沿用既有提交的等待运行。
    expect(afterApproved.submission.waitingRunRef).toEqual(previous.waitingRunRef);
    expect(
      supersedeApprovalSubmission(approved, {
        at: DECIDED_AT,
        commandId: "command-resubmit",
        actorId: "actor-1",
      }),
    ).toBe(approved);

    const withdrawn = ok(
      withdrawApprovalSubmission(previous, {
        projectId: PROJECT_ID,
        approvalSubmissionRef: previous.approvalSubmissionRef,
        at: DECIDED_AT,
      }),
    );
    expect(
      ok(resubmitApprovalSubmission({ previous: withdrawn, ...resubmitInput })).superseded,
    ).toBeUndefined();
  });

  it("重提校验审批点、稳定目标实体、提交身份与既有提交版本", () => {
    const entry = POINTS[2];
    const previous = ok(createFor(entry, "guard"));
    const base = {
      previous,
      projectId: PROJECT_ID,
      approvalSubmissionRef: previous.approvalSubmissionRef,
      submittedByActorId: "actor-1",
      submittedAt: DECIDED_AT,
      commandId: "command-resubmit",
    };
    const nextFor = (point: ApprovalSubmissionRefV1["approvalPoint"], target: ReviewTargetRefV1) =>
      submissionRef(point, target, "submission-guard-2");

    expect(
      resubmitApprovalSubmission({
        ...base,
        nextApprovalSubmissionRef: nextFor(
          "calibration-approval",
          targetRef("calibration-suggestion", "suggestion-1"),
        ),
      }),
    ).toMatchObject({ ok: false, reasonCode: "approval-resubmit-point-mismatch" });
    expect(
      resubmitApprovalSubmission({
        ...base,
        nextApprovalSubmissionRef: nextFor(
          entry.point,
          targetRef("recommendation-candidate", "candidate-2"),
        ),
      }),
    ).toMatchObject({ ok: false, reasonCode: "approval-resubmit-target-mismatch" });
    expect(
      resubmitApprovalSubmission({
        ...base,
        nextApprovalSubmissionRef: previous.approvalSubmissionRef,
      }),
    ).toMatchObject({ ok: false, reasonCode: "approval-resubmit-identity-reuse" });
    expect(
      resubmitApprovalSubmission({
        ...base,
        nextApprovalSubmissionRef: nextFor(entry.point, entry.target),
      }),
    ).toMatchObject({ ok: false, resultCode: "STALE_VERSION" });
    expect(
      resubmitApprovalSubmission({
        ...base,
        approvalSubmissionRef: submissionRef(
          entry.point,
          entry.target,
          previous.approvalSubmissionRef.reference.entityId,
          "2",
        ),
        nextApprovalSubmissionRef: nextFor(entry.point, entry.target),
      }),
    ).toMatchObject({
      ok: false,
      resultCode: "STALE_VERSION",
      reasonCode: "approval-submission-version-mismatch",
    });
    expect(
      resubmitApprovalSubmission({
        ...base,
        previous: undefined,
        nextApprovalSubmissionRef: nextFor(entry.point, entry.target),
      }),
    ).toMatchObject({ ok: false, resultCode: "ENTITY_NOT_FOUND" });
  });
});

describe("审批决定（IP-08）", () => {
  it("批准与退回按决定种类转换提交状态并保存决定要素", () => {
    for (const entry of POINTS) {
      const submitted = ok(createFor(entry, `decide-${entry.point}`));
      const approved = ok(
        decideFor(submitted, entry, entry.approve, { suffix: `approve-${entry.point}` }),
      );
      expect(approved.submission.status).toBe("approved");
      expect(approved.submission.approvalDecisionRef).toEqual(
        approved.decision.approvalDecisionRef,
      );
      expect(approved.submission.decidedAt).toBe(DECIDED_AT);
      expect(approved.decision.decidedByActorId).toBe("actor-2");
      expect(approved.decision.authorizationContextRef).toEqual(AUTHORIZATION_CONTEXT_REF);
      expect(approved.decision.decidedAt).toBe(DECIDED_AT);
      expect(approved.decision.recordedAt).toBe(DECIDED_AT);
      expect(approved.decision.decision).toEqual(entry.approve);
      expect(approved.decision.approvalSubmissionRef).toEqual(submitted.approvalSubmissionRef);
      expect(ApprovalDecisionStateV1Schema.safeParse(approved.decision).success).toBe(true);

      const returned = ok(
        decideFor(submitted, entry, entry.returned, {
          reason: "资料不足，退回补正",
          suffix: `return-${entry.point}`,
        }),
      );
      expect(returned.submission.status).toBe("returned");
      expect(returned.decision.reason).toBe("资料不足，退回补正");
    }
  });

  it("退回必须写理由，缺理由时提交保持 submitted", () => {
    const entry = POINTS[1];
    const submitted = ok(createFor(entry, "reason"));
    const expected = {
      ok: false,
      resultCode: "UNSUPPORTED_CONTRACT",
      reasonCode: "approval-reason-required",
    };
    expect(decideFor(submitted, entry, entry.returned)).toEqual(expected);
    expect(decideFor(submitted, entry, entry.returned, { reason: "   " })).toEqual(expected);
    expect(submitted.status).toBe("submitted");
    expect(submitted.approvalDecisionRef).toBeUndefined();
  });

  it("决定校验工程、提交版本、冻结对象版本、审批点与状态", () => {
    const entry = POINTS[0];
    const submitted = ok(createFor(entry, "guard"));
    expect(decideFor(submitted, entry, entry.approve, { projectId: "project-2" })).toMatchObject({
      ok: false,
      resultCode: "STALE_VERSION",
      reasonCode: "approval-submission-project-mismatch",
    });
    expect(
      decideApprovalSubmission({
        submission: submitted,
        command: {
          projectId: PROJECT_ID,
          approvalSubmissionRef: submissionRef(
            entry.point,
            entry.target,
            submitted.approvalSubmissionRef.reference.entityId,
            "2",
          ),
          targetRef: entry.target,
          decision: entry.approve,
        },
        approvalDecisionRef: decisionRef("decision-stale"),
        decidedByActorId: "actor-2",
        authorizationContextRef: AUTHORIZATION_CONTEXT_REF,
        decidedAt: DECIDED_AT,
        recordedAt: DECIDED_AT,
      }),
    ).toMatchObject({ ok: false, reasonCode: "approval-submission-version-mismatch" });
    expect(
      decideApprovalSubmission({
        submission: submitted,
        command: {
          projectId: PROJECT_ID,
          approvalSubmissionRef: submitted.approvalSubmissionRef,
          targetRef: {
            ...entry.target,
            reference: versionRef(entry.target.reference.entityId, "2"),
          },
          decision: entry.approve,
        },
        approvalDecisionRef: decisionRef("decision-target"),
        decidedByActorId: "actor-2",
        authorizationContextRef: AUTHORIZATION_CONTEXT_REF,
        decidedAt: DECIDED_AT,
        recordedAt: DECIDED_AT,
      }),
    ).toMatchObject({ ok: false, reasonCode: "approval-target-version-mismatch" });
    expect(decideFor(submitted, entry, POINTS[3].approve)).toMatchObject({
      ok: false,
      resultCode: "UNSUPPORTED_CONTRACT",
      reasonCode: "approval-decision-type-mismatch",
    });
    expect(decideFor(undefined, entry, entry.approve)).toMatchObject({
      ok: false,
      resultCode: "ENTITY_NOT_FOUND",
      reasonCode: "approval-submission-not-found",
    });

    const superseded = supersedeApprovalSubmission(submitted, {
      at: DECIDED_AT,
      commandId: "command-new-version",
      actorId: "actor-1",
    });
    const decided = ok(decideFor(submitted, entry, entry.approve)).submission;
    const withdrawn = ok(
      withdrawApprovalSubmission(submitted, {
        projectId: PROJECT_ID,
        approvalSubmissionRef: submitted.approvalSubmissionRef,
        at: DECIDED_AT,
      }),
    );
    for (const stale of [superseded, decided, withdrawn]) {
      expect(decideFor(stale, entry, entry.approve)).toMatchObject({
        ok: false,
        resultCode: "STALE_VERSION",
        reasonCode: "approval-submission-not-submitted",
      });
    }
  });

  it("同一提交只成立一个决定", () => {
    const entry = POINTS[3];
    const submitted = ok(createFor(entry, "unique"));
    const first = ok(decideFor(submitted, entry, entry.approve, { suffix: "first" }));
    const second = decideFor(first.submission, entry, entry.approve, { suffix: "second" });
    expect(second).toMatchObject({
      ok: false,
      resultCode: "STALE_VERSION",
      reasonCode: "approval-submission-not-submitted",
    });
    expect(first.submission.approvalDecisionRef).toEqual(first.decision.approvalDecisionRef);
  });

  it("改判绑定被修订的精确评分对象版本且不复制评分正文", () => {
    const entry = POINTS[1];
    const submitted = ok(createFor(entry, "revise"));
    const revisedCandidateRef = targetRef("content-artifact", "scoring-1-revised", "2");
    const result = ok(
      decideFor(
        submitted,
        entry,
        {
          reviewType: "assessment-scoring",
          kind: "approve-revised-candidate",
          revisedCandidateRef,
        },
        { reason: "逐项修订后改判", suffix: "revise" },
      ),
    );
    expect(result.submission.status).toBe("approved");
    expect(result.decision.decision).toEqual({
      reviewType: "assessment-scoring",
      kind: "approve-revised-candidate",
      revisedCandidateRef,
    });
    // 决定指向提交冻结的候选版本；修订后的精确版本只以引用保存。
    expect(result.decision.approvalSubmissionRef.targetRef).toEqual(entry.target);
    expect(Object.keys(result.decision)).not.toContain("items");
    expect(
      ApprovalDecisionStateV1Schema.safeParse({ ...result.decision, unexpected: true }).success,
    ).toBe(false);
    expect(
      ApprovalDecisionStateV1Schema.safeParse({
        ...result.decision,
        authorizationContextRef: undefined,
      }).success,
    ).toBe(false);
  });
});
