import {
  IdentificationCandidateRevisionFieldsV1Schema,
  IdentificationSupplementPayloadV1Schema,
  IdentificationSupplementSuccessV1Schema,
  type IdentificationCandidateRevisionV1,
  type IdentificationCandidateSetRefV1,
  type IdentificationGroupRefV1,
  type EvaluationUnitRefV1,
} from "@riskflow/contracts/ports";

import {
  clientError,
  prepareCommand,
  sendPreparedCommand,
  unwrapQueryResult,
  type PreparedCommandV1,
} from "./client";
import type { IdentificationReviewCandidateView } from "./operations";

export type IdentificationCandidateChangesV1 = IdentificationCandidateRevisionV1["changes"];

/** Prepare only a correction backed by the exact source sets returned with this candidate. */
export const prepareIdentificationCandidateCorrection = (
  projectId: string,
  unit: EvaluationUnitRefV1,
  groupRef: IdentificationGroupRefV1,
  candidate: IdentificationReviewCandidateView,
  changes: IdentificationCandidateChangesV1,
): PreparedCommandV1 => {
  if (!candidate.correctionSource) throw clientError("CONTRACT_INVALID");
  const parsedChanges = IdentificationCandidateRevisionFieldsV1Schema.safeParse(changes);
  if (!parsedChanges.success) throw clientError("CONTRACT_INVALID");
  const parsedPayload = IdentificationSupplementPayloadV1Schema.safeParse({
    kind: "result-correction",
    groupRef,
    ...candidate.correctionSource,
    candidateRef: candidate.candidateRef,
    changes: parsedChanges.data,
  });
  if (!parsedPayload.success) throw clientError("CONTRACT_INVALID");
  return prepareCommand({
    projectId,
    branch: "risk-identification.supplement",
    unit,
    payload: parsedPayload.data,
  });
};

export const sendIdentificationCandidateCorrection = async (
  request: PreparedCommandV1,
): Promise<IdentificationCandidateSetRefV1> => {
  const parsed = IdentificationSupplementSuccessV1Schema.safeParse(
    unwrapQueryResult(await sendPreparedCommand(request)),
  );
  if (!parsed.success) throw clientError("CONTRACT_INVALID");
  const result = parsed.data;
  if (result.kind !== "candidate-revised") throw clientError("CONTRACT_INVALID");
  return result.revisedCandidateSetRef;
};
