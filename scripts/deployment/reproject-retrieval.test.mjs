import { expect, it } from "vitest";
import { sha256CanonicalJson } from "../../packages/core/dist/persistence/index.js";
import { readReprojectionEventV1 } from "./reproject-retrieval.mjs";

const release = (id) => ({
  kind: "knowledge-release",
  reference: { entityId: id, versionId: "1" },
});
const event = {
  schemaVersion: "1",
  eventVersion: 1,
  eventId: "published-event",
  projectId: "project-1",
  eventType: "knowledge.identification-basis-published.v1",
  aggregateRef: release("retrieval"),
  occurredAt: "2030-01-01T00:00:00Z",
  recordedAt: "2030-01-01T00:00:00Z",
  causationId: "publish",
  correlationId: "publish",
  producerCommandId: "publish",
  idempotencyKey: "publish",
  authorizationContextRef: {
    kind: "authorization-context",
    reference: { entityId: "auth", versionId: "1" },
  },
  auditTrailRef: { kind: "audit-trail", reference: { entityId: "audit", versionId: "1" } },
  payload: {
    basisKind: "identification-basis",
    publishedReleases: [
      "process-model",
      "risk-mechanism",
      "standard-library",
      "case-library",
      "retrieval-evidence-base",
    ].map((definitionType, i) => ({
      definitionType,
      releaseRef: release(i === 4 ? "retrieval" : `member-${i}`),
    })),
    retrievalEvidenceBaseReleaseRef: {
      kind: "retrieval-evidence-base-release",
      reference: { entityId: "retrieval", versionId: "1" },
    },
  },
};
const row = {
  event_json: event,
  project_id: event.projectId,
  payload_sha256: sha256CanonicalJson(event),
};
const db = (value) => {
  const q = {
    select() {
      return q;
    },
    where() {
      return q;
    },
    async executeTakeFirst() {
      return value;
    },
  };
  return {
    selectFrom() {
      return q;
    },
  };
};
const job = { projectId: "project-1", sourceEventId: event.eventId };

it("reads the exact registered publication rather than accepting supplied event content", async () => {
  expect(await readReprojectionEventV1(db(row), job)).toEqual(event);
});

it("reads a retained public index event under its system owner", async () => {
  const publicationRef = release("published-material");
  const publicEvent = {
    ...event,
    projectId: "riskflow-system",
    eventType: "materials.material-index-requested.v1",
    aggregateRef: publicationRef,
    payload: { publicationRef },
  };
  const stored = {
    ...row,
    project_id: publicEvent.projectId,
    event_json: publicEvent,
    payload_sha256: sha256CanonicalJson(publicEvent),
  };
  await expect(
    readReprojectionEventV1(db(stored), { ...job, projectId: publicEvent.projectId }),
  ).resolves.toEqual(publicEvent);
  await expect(
    readReprojectionEventV1(db({ ...stored, project_id: job.projectId }), job),
  ).rejects.toMatchObject({ code: "REPROJECTION_EVENT_MISMATCH" });
});

it.each([
  [undefined, "REPROJECTION_EVENT_NOT_FOUND"],
  [{ ...row, project_id: "other-project" }, "REPROJECTION_EVENT_NOT_FOUND"],
  [{ ...row, payload_sha256: "0".repeat(64) }, "REPROJECTION_EVENT_MISMATCH"],
  [{ ...row, event_json: { ...event, eventId: "another-event" } }, "REPROJECTION_EVENT_MISMATCH"],
])("rejects an absent, cross-project or changed source event", async (value, code) => {
  await expect(readReprojectionEventV1(db(value), job)).rejects.toMatchObject({ code });
});
