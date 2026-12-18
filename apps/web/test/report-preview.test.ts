import { describe, expect, it } from "vitest";

import { decodeReportPreviewItems } from "../src/api/agentAuditOperations.js";

const workflowRunRef = {
  kind: "workflow-run",
  reference: { entityId: "run-1", versionId: "1" },
} as const;

const auditTrailRef = {
  kind: "audit-trail",
  reference: { entityId: "audit-1", versionId: "1" },
} as const;

describe("S8 报告预览三类条目解码", () => {
  it("完整解码 run-summary、report-fact 与 report-absence 三类条目", () => {
    const items = decodeReportPreviewItems([
      {
        kind: "run-summary",
        workflowRunRef,
        status: "completed",
        entryIdentity: { entityId: "entry-1", versionId: "v1" },
        auditTrailRef,
      },
      {
        kind: "report-fact",
        workflowRunRef,
        factRef: {
          kind: "standardized-risk-record",
          reference: { entityId: "risk-1", versionId: "v1" },
        },
        evidenceLocator: { sourceSegmentId: "seg-1" },
        auditTrailRef,
      },
      {
        kind: "report-absence",
        workflowRunRef,
        tailKind: "warning",
        reasonCode: "assessment-review-pending",
        auditTrailRef,
      },
    ]);

    expect(items).toHaveLength(3);
    expect(items.map((item) => item.kind)).toEqual([
      "run-summary",
      "report-fact",
      "report-absence",
    ]);
    expect(items[2]?.kind === "report-absence" ? items[2].reasonCode : "").toBe(
      "assessment-review-pending",
    );
  });

  it("非报告条目或非法结构按契约漂移拒绝", () => {
    expect(() =>
      decodeReportPreviewItems([
        {
          kind: "trace-link",
          fromRef: workflowRunRef,
          toRef: auditTrailRef,
          relation: "risk-assessment",
          auditTrailRef,
        },
      ]),
    ).toThrow();

    expect(() => decodeReportPreviewItems([{ kind: "unknown-item" }])).toThrow();
  });
});
