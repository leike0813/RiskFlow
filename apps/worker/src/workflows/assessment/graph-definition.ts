import { declareRoutedGraphV1 } from "../graph-definition.js";

export const NODE_FOR_STAGE_V1 = {
  A0: "A0",
  A1: "A1",
  A2: "A2",
  A3: "A3",
  A4: "A4",
  A5: "A5",
  A6: "A6",
  A7: "A7",
  A8: "A8",
  A9: "A9",
} as const;

export const graphDefinition = declareRoutedGraphV1(
  NODE_FOR_STAGE_V1.A0,
  Object.values(NODE_FOR_STAGE_V1),
);
