import { declareLinearGraphV1 } from "../graph-definition.js";

export const nodes = {
  prepare: "prepare-input",
  compile: "compile",
  record: "record-draft",
} as const;

export const graphDefinition = declareLinearGraphV1([
  { id: nodes.prepare, label: "准备冻结输入" },
  { id: nodes.compile, label: "编制规则" },
  { id: nodes.record, label: "保存草稿" },
]);
