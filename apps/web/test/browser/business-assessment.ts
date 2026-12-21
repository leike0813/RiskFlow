import { expect, type Page } from "@playwright/test";
import type { startBusinessBrowserServer } from "./business-server.mjs";

type Server = Awaited<ReturnType<typeof startBusinessBrowserServer>>;

export async function selectExecutionEvidence(page: Page, server: Server) {
  const picker = page.getByRole("group", { name: "执行证据", exact: true });
  await picker.locator("select").selectOption(JSON.stringify(server.sourceAVersionRef));
  await picker.getByRole("checkbox").first().check();
}

export async function postBusinessBranch(
  page: Page,
  server: Server,
  branch: string,
  data: object,
  kind: string,
) {
  const response = await page.request.post(
    `${server.origin}/api/v1/projects/${encodeURIComponent(server.projectId)}/${kind}/${branch}`,
    { headers: { origin: server.origin }, data },
  );
  return { status: response.status(), body: await response.json() };
}

export async function startBusinessAssessment(
  page: Page,
  server: Server,
  suffix: string,
  startInput = {},
) {
  const commandId = `spec-real-assess-${suffix}`;
  const input = { ...server.assessStartInput, ...startInput };
  const spatialScopeRef = server.unit.businessSpatialScopeRef;
  const snapshot = await server.registerApplicabilitySnapshot(
    `${commandId}-applicability`,
    spatialScopeRef,
  );
  const changedInputRefs = [
    spatialScopeRef,
    input.projectRevisionRef,
    input.riskInput,
    snapshot,
    ...(input.monitoringSnapshotRefs ?? []),
  ].map(({ kind, reference }) => ({ kind, reference }));
  const preparation = await postBusinessBranch(
    page,
    server,
    "engineering-data.assessment-preparation",
    {
      schemaVersion: "1",
      commandId: `${commandId}:preparation`,
      idempotencyKey: `${commandId}:preparation`,
      issuedAt: new Date().toISOString(),
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: server.assessmentPreparationSourceVersionRefs.map(
        (reference) => ({
          kind: "source-version",
          reference,
        }),
      ),
      unit: server.unit,
      payload: {
        riskInput: input.riskInput,
        projectRevisionRef: input.projectRevisionRef,
        spatialScopeRef,
        applicabilityMetadataSnapshotRef: snapshot,
        ...(input.monitoringSnapshotRefs === undefined
          ? {}
          : { monitoringSnapshotRefs: input.monitoringSnapshotRefs }),
        entryMode: "assess",
        triggerReasonCode: "applicability-metadata",
      },
    },
    "commands",
  );
  expect(preparation.status, `评估准备应被受理，实际 ${JSON.stringify(preparation.body)}`).toBe(
    200,
  );
  expect(preparation.body.kind, JSON.stringify(preparation.body)).toBe("succeeded");
  const started = await postBusinessBranch(
    page,
    server,
    "risk-assessment.initial",
    {
      schemaVersion: "1",
      commandId,
      idempotencyKey: commandId,
      issuedAt: new Date().toISOString(),
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
      unit: server.unit,
      payload: {
        preparationSnapshotRef: preparation.body.result.assessmentPreparationSnapshotRef,
        changedInputRefs,
        reason: "applicability-metadata",
      },
    },
    "commands",
  );
  expect(started.status, `真实初评应被受理，实际 ${JSON.stringify(started.body)}`).toBe(200);
  expect(started.body.kind, JSON.stringify(started.body)).toBe("succeeded");
  return started.body.result;
}

export async function adoptRecommendation(page: Page, server: Server, recommendationRef: object) {
  const commandId = crypto.randomUUID();
  const common = {
    schemaVersion: "1",
    requestedSpatialScopeRefs: [],
    requestedSourceVersionRefs: [],
    unit: server.unit,
  };
  const read = await postBusinessBranch(
    page,
    server,
    "warning-response.read",
    {
      ...common,
      queryId: commandId,
      requestedAt: new Date().toISOString(),
      payload: { operation: "recommendation-read", responseRecommendationRef: recommendationRef },
    },
    "queries",
  );
  expect(read.body.kind, JSON.stringify(read.body)).toBe("succeeded");
  const targetRef = read.body.result.recommendationCandidateRef;
  return postBusinessBranch(
    page,
    server,
    "warning-response.adopt-recommendation",
    {
      ...common,
      commandId,
      idempotencyKey: commandId,
      issuedAt: new Date().toISOString(),
      payload: {
        targetRef,
        decision: {
          reviewType: "response-candidate",
          kind: "submit-revised-candidate",
          revisedCandidateRef: targetRef,
        },
        preActionMonitoringSnapshotRef: server.settlementMonitoringSnapshotRef,
      },
    },
    "commands",
  );
}
