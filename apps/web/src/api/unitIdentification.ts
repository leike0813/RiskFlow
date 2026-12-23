import {
  StartWorkflowRunResultV1Schema,
  UnitPreflightV1Schema,
  type EvaluationUnitRefV1,
  type StartWorkflowRunResultV1,
  type UnitPreflightV1,
  type StartUnitCommandV1,
} from "@riskflow/contracts/ports";
import type { VersionReference } from "@riskflow/contracts/common";

import {
  prepareCommand,
  sendPreparedCommand,
  unwrapQueryResult,
  type PreparedCommandV1,
} from "./client";
import type { KindRef } from "./operations";

const unitCommand = (
  projectId: string,
  branch: "risk-identification.preflight-unit" | "risk-identification.start-unit",
  unit: EvaluationUnitRefV1,
  projectRevisionRef: KindRef,
  resume?:
    | VersionReference
    | Pick<
        StartUnitCommandV1["payload"],
        "resumeWaiting" | "selections" | "resumeKnowledge" | "projectRuleReleaseRef"
      >,
): PreparedCommandV1 =>
  prepareCommand({
    projectId,
    branch,
    unit,
    payload: {
      projectRevisionRef,
      ...(resume && "entityId" in resume ? { resumeKnowledge: resume } : resume),
    },
  });

export const prepareUnitPreflight = (
  projectId: string,
  unit: EvaluationUnitRefV1,
  projectRevisionRef: KindRef,
): PreparedCommandV1 =>
  unitCommand(projectId, "risk-identification.preflight-unit", unit, projectRevisionRef);

export const preflightUnit = async (request: PreparedCommandV1): Promise<UnitPreflightV1> =>
  UnitPreflightV1Schema.parse(unwrapQueryResult(await sendPreparedCommand(request)));

export const prepareUnitIdentification = (
  projectId: string,
  unit: EvaluationUnitRefV1,
  projectRevisionRef: KindRef,
  resume?:
    | VersionReference
    | Pick<
        StartUnitCommandV1["payload"],
        "resumeWaiting" | "selections" | "resumeKnowledge" | "projectRuleReleaseRef"
      >,
): PreparedCommandV1 =>
  unitCommand(projectId, "risk-identification.start-unit", unit, projectRevisionRef, resume);

export const startUnitIdentification = async (
  request: PreparedCommandV1,
): Promise<StartWorkflowRunResultV1> =>
  StartWorkflowRunResultV1Schema.parse(await sendPreparedCommand(request));
