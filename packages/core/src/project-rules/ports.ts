import type {
  AuthorizationContextV2,
  ContentArtifactRefV1,
  KnowledgeReleaseRefV1,
} from "@riskflow/contracts/ports";
import type { VersionReference } from "@riskflow/contracts/common";
import type { MaterialParseResultRefV1 } from "@riskflow/contracts/common";
import type { SourceDocumentResultV1 } from "@riskflow/contracts/engineering-workspace";
import type { StructuredScoringRule } from "@riskflow/contracts/records";
import type { StructuredScoringRuleDocumentV1 } from "../scoring-rules/schema.js";
import type { DomainEventV1 } from "@riskflow/contracts/events";
import type { TransactionContextV1 } from "../persistence/index.js";
import type {
  RuleCompilationCandidateV1,
  RuleCompilationReadActionV1,
  ProjectRuleSetDocumentV1,
  RuleCompilationCommandV1,
  RuleCompilationCommandResultV1,
  RuleCompilationQueryV1,
  RuleCompilationResultV1,
} from "@riskflow/contracts/project-rules";
import type { AgentTaskResultRefV1 } from "@riskflow/contracts/ports";

export interface RuleCompilationHttpPortV1 {
  execute(input: {
    projectId: string;
    sessionToken: string;
    command: RuleCompilationCommandV1;
    expectedScope?: import("@riskflow/contracts/common").SpatialScopeRefV1;
  }): Promise<RuleCompilationCommandResultV1>;
  read(input: {
    projectId: string;
    sessionToken: string;
    invocationId: string;
    requestedAt: string;
    query: RuleCompilationQueryV1;
  }): Promise<RuleCompilationResultV1>;
}
import type {
  AgentDomainToolExecutionContextV1,
  AgentDomainToolResultV1,
  AgentTaskSnapshotV1,
  AgentValidationResultV1,
} from "../agent-runtime/index.js";

export interface ProjectRuleCompilationTaskPortV1 {
  read(
    input: RuleCompilationReadActionV1,
    context: AgentDomainToolExecutionContextV1,
  ): Promise<AgentDomainToolResultV1>;
  validate(
    candidate: RuleCompilationCandidateV1,
    task: AgentTaskSnapshotV1,
  ): Promise<AgentValidationResultV1>;
  complete(
    candidate: RuleCompilationCandidateV1,
    task: AgentTaskSnapshotV1,
  ): Promise<AgentTaskResultRefV1>;
}

export interface ProjectRuleSourceImpactPortV1 {
  recordSourceImpacts(
    context: TransactionContextV1,
    event: DomainEventV1,
  ): Promise<{ resultRef: DomainEventV1["aggregateRef"] }>;
}

export interface ProjectRuleSourceUsageReaderV1 {
  readRuleUsage(input: {
    readonly projectId: string;
    readonly materialId: string;
    readonly parseResultRef: MaterialParseResultRefV1;
    readonly requestId: string;
    readonly authorization: AuthorizationContextV2;
    readonly after?: readonly [string, string, string];
    readonly limit: number;
  }): Promise<{
    readonly items: Extract<SourceDocumentResultV1["result"], { kind: "rule-usage" }>["items"];
    readonly nextCursor?: readonly [string, string, string];
  }>;
}

/** 读取器负责当前权限及精确发布资格，目录层只消费指定成员正文。 */
export interface ProjectRulePublicationReaderV1 {
  readProjectRulePublications(input: {
    readonly projectId: string;
    readonly requestId: string;
    readonly authorization: AuthorizationContextV2;
    readonly releaseRef?: KnowledgeReleaseRefV1;
    readonly afterDefinitionId?: string;
    readonly limit: number;
  }): Promise<{
    readonly items: readonly {
      readonly releaseRef: KnowledgeReleaseRefV1;
      readonly publishedAt: string;
      readonly documentRef: ContentArtifactRefV1;
    }[];
    readonly nextCursor?: string;
  }>;
}

export interface PublishedProjectRuleDocumentV1 {
  readonly releaseRef: KnowledgeReleaseRefV1;
  readonly documentRef: ContentArtifactRefV1;
  readonly document: ProjectRuleSetDocumentV1;
}

export interface ProjectRuleScoringMemberReaderV1 {
  readScoringBaseline?(input: {
    readonly projectId: string;
    readonly requestId: string;
    readonly releaseRef: KnowledgeReleaseRefV1;
    readonly authorization: AuthorizationContextV2;
  }): Promise<StructuredScoringRuleDocumentV1 | undefined>;
  readScoringMember(input: {
    readonly projectId: string;
    readonly requestId: string;
    readonly releaseRef: KnowledgeReleaseRefV1;
    readonly memberRef: VersionReference;
    readonly authorization: AuthorizationContextV2;
  }): Promise<StructuredScoringRule | undefined>;
}
