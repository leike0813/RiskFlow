import { declareRoutedGraphV1 } from "../graph-definition.js";

export const NODE_FOR_STAGE_V1 = {
  preparing: "prepare",
  identification: "identification",
  assessment: "assessment",
  "result-summary": "summarize",
} as const;

export const graphDefinition = declareRoutedGraphV1(
  NODE_FOR_STAGE_V1.preparing,
  Object.values(NODE_FOR_STAGE_V1),
);
