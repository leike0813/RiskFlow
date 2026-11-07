import {
  AgentTaskDefinitionMetadataV1Schema,
  AgentValidationResultV1Schema,
  type AgentTaskDefinitionV1,
  type AgentTaskSnapshotV1,
  type AgentDomainToolExecutionContextV1,
  type AgentDomainToolResultV1,
  type AgentValidationResultV1,
} from "../../agent-runtime/index.js";
import type { AgentTaskResultRefV1 } from "@riskflow/contracts/ports";
import {
  SourceIngestionActionV1Schema,
  SourceIngestionCandidateV1Schema,
  SourceIngestionPolicyV1Schema,
  SourceIngestionReadActionV1Schema,
  type SourceIngestionCandidateV1,
  type SourceIngestionPolicyV1,
  type SourceIngestionReadActionV1,
} from "./schema.js";

export interface SourceIngestionTaskPortV1 {
  read(
    input: SourceIngestionReadActionV1,
    context: AgentDomainToolExecutionContextV1,
  ): Promise<AgentDomainToolResultV1>;
  validate(
    candidate: SourceIngestionCandidateV1,
    task: AgentTaskSnapshotV1,
  ): Promise<AgentValidationResultV1>;
  complete(
    candidate: SourceIngestionCandidateV1,
    task: AgentTaskSnapshotV1,
  ): Promise<AgentTaskResultRefV1>;
}

export const createSourceIngestionTaskDefinition = (
  policyInput: SourceIngestionPolicyV1,
  port: SourceIngestionTaskPortV1,
): AgentTaskDefinitionV1 => {
  const policy = SourceIngestionPolicyV1Schema.parse(policyInput);
  const read = (index: number, input: unknown, context: AgentDomainToolExecutionContextV1) => {
    const action = SourceIngestionReadActionV1Schema.parse(input);
    if (
      action.kind !==
      (index === 0 ? "read-source-ingestion-catalog" : "read-source-ingestion-slice")
    )
      throw new TypeError("SOURCE_INGESTION_TOOL_MISMATCH");
    return port.read(action, context);
  };
  return {
    metadata: AgentTaskDefinitionMetadataV1Schema.parse({
      schemaVersion: "1",
      definitionRef: policy.definitionRef,
      taskType: "source-ingestion",
      toolPolicyRef: policy.toolPolicyRef,
      incrementSchemaRef: policy.incrementSchemaRef,
      validationPolicyRef: policy.validationPolicyRef,
      supportedTriggerModes: ["embedded"],
      allowedToolRefs: [policy.catalogToolRef, policy.sliceToolRef],
      resultFamilies: ["content-artifact"],
    }),
    budgetPolicy: policy.budgetPolicy,
    actionSchema: SourceIngestionActionV1Schema,
    incrementSchema: SourceIngestionCandidateV1Schema,
    candidateSchema: SourceIngestionCandidateV1Schema,
    tools: [policy.catalogToolRef, policy.sliceToolRef].map((toolRef, index) => ({
      toolRef,
      budgetUsage: {},
      execute: (input, context) => read(index, input, context),
      recover: (input, context) => read(index, input, context),
    })),
    measureCandidateUsage: (value) => {
      const { plan } = SourceIngestionCandidateV1Schema.parse(value);
      return {
        candidates: 1,
        objects:
          plan.tables.reduce((n, t) => n + t.columns.length, 0) +
          plan.issues.length +
          plan.corrections.length,
      };
    },
    validateCandidate: async (value, task) =>
      AgentValidationResultV1Schema.parse(
        await port.validate(SourceIngestionCandidateV1Schema.parse(value), task),
      ),
    finalizeCandidate: (value, task) =>
      port.complete(SourceIngestionCandidateV1Schema.parse(value), task),
  };
};
