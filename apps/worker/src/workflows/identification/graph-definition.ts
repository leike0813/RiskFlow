import { declareRoutedGraphV1 } from "../graph-definition.js";

export const NODE_FOR_STAGE_V1 = {
  I0: "I0",
  I1: "I1",
  I2: "I2",
  I3: "I3",
  I4: "I4",
  I5: "I5",
  I6: "I6",
  I7: "I7",
  I8: "I8",
  I9: "I9",
} as const;

export const graphDefinition = declareRoutedGraphV1(
  NODE_FOR_STAGE_V1.I0,
  Object.values(NODE_FOR_STAGE_V1),
);
