import { isDeepStrictEqual } from "node:util";
import {
  Command,
  type BaseCheckpointSaver,
  type LangGraphRunnableConfig,
} from "@langchain/langgraph";
import type { FileEvidenceReferenceV2, VersionReference } from "@riskflow/contracts/common";
import {
  ContentArtifactRefV1Schema,
  ProjectRuleDraftRefV1Schema,
  ModuleErrorV1Schema,
  StartWorkflowRunCommandV1Schema,
  type WorkflowPortV1,
  type CancelAgentTaskCommandV1,
  type CancelAgentTaskResultV1,
  type AgentTaskRefV1,
  type AuthorizationContextV2,
  type ContentArtifactRefV1,
  type ModuleBranchV1,
  type StartAgentTaskCommandV1,
  type StartAgentTaskResultV1,
  type StartWorkflowRunCommandV1,
  type WorkflowRunRefV1,
} from "@riskflow/contracts/ports";
import {
  ProjectRuleCompilationInputSnapshotSchema,
  ProjectRuleCompilationInputSnapshotV2Schema,
  type ProjectRuleCompilationInputSnapshot,
} from "@riskflow/contracts/workflows";
import {
  RuleCompilationApplicabilitySnapshotV1Schema,
  ProjectRuleDraftDocumentV1Schema,
  ProjectRuleScoringCandidateV1Schema,
  RuleClauseInventoryV1Schema,
  RuleCompilationCandidateV1Schema,
  type RuleCompilationApplicabilitySnapshotV1,
  type ProjectRuleDraftDocumentV1,
  type ProjectRuleScoringCandidateV1,
  type ProjectRuleValidationFindingV1,
  type RuleClauseInventoryV1,
  type RuleCompilationManifestV1,
} from "@riskflow/contracts/project-rules";
import {
  AgentValidationResultV1Schema,
  buildCompletedAgentTaskResult,
  type AgentTaskSnapshotV1,
  type AgentTaskCompletedResultReaderV1,
} from "@riskflow/core/agent-runtime";
import {
  applyRuleCompilationCandidate,
  createProjectRuleCompilationTaskDefinition,
  prepareProjectRuleDocument,
  type ProjectRuleScoringMemberReaderV1,
} from "@riskflow/core/project-rules";
import {
  WorkflowGraphResultRowV1Schema,
  WorkflowGraphRunStateV1Schema,
  evaluateWorkflowEntryGate,
  initialRunVersionId,
  nextRunVersionId,
  workflowEntryIdentityFor,
  workflowRunIdentityFor,
  type WorkflowGraphBodyPortV1,
  type WorkflowGraphRegistrationStoreV1,
  type WorkflowGraphRunStateV1,
} from "@riskflow/core/workflow";
import {
  CHECKPOINT_RUNTIME_CONTEXT_KEY_V1,
  canonicalJson,
  sha256CanonicalJson,
  type TransactionUnitV1,
} from "@riskflow/core/persistence";
import { authorizationScopeDigest } from "@riskflow/core/retrieval";
import type { PostgresProjectRuleStoreV1 } from "@riskflow/adapters/project-rules";
import type { WorkflowBindingWriterV1 } from "../workflows/index.js";
import { createProjectRuleCompilationGraph } from "./graph.js";
import { usesEngineeringRulePrompt } from "./runtime.js";
import {
  validateProjectScoringCandidates,
  StructuredScoringRuleDocumentV1Schema,
  ScoringRuleError,
  scoringRuleRejectionClassFor,
} from "@riskflow/core/scoring-rules";

type CompilationCommand = StartWorkflowRunCommandV1 & {
  payload: Extract<StartWorkflowRunCommandV1["payload"], { entryMode: "project-rule-compilation" }>;
};
const RUN_CONTEXT = "projectRuleCompilation";
type RunContext = {
  command: CompilationCommand;
  runRef: WorkflowRunRefV1;
  entryIdentity: VersionReference;
  threadId: string;
  invocationId?: string;
  controlDigest?: string;
  controlIdempotencyKey?: string;
};

/** 同一 C30/C08 组合使用受信授权签发器和 C04；不接受客户端正文替代冻结工件。 */
export const createProjectRuleCompilationComposition = (options: {
  checkpointer: BaseCheckpointSaver;
  store: Pick<PostgresProjectRuleStoreV1, "readPreparation" | "readRevision" | "appendRevision">;
  registrationStore: WorkflowGraphRegistrationStoreV1;
  bodies: WorkflowGraphBodyPortV1;
  transactionUnit: TransactionUnitV1;
  freezeWorkflow?: WorkflowBindingWriterV1;
  scoring: ProjectRuleScoringMemberReaderV1;
  readScoringConfiguration(task: AgentTaskSnapshotV1): Promise<{
    indicatorIds: readonly string[];
    configurationSetRef: VersionReference;
    compatibilityRef: VersionReference;
    scoringPolicyRef: VersionReference;
  }>;
  definition: Omit<Parameters<typeof createProjectRuleCompilationTaskDefinition>[0], "port">;
  tasks: AgentTaskCompletedResultReaderV1 & {
    getTask(ref: AgentTaskRefV1): Promise<AgentTaskSnapshotV1 | undefined>;
    startTask(command: StartAgentTaskCommandV1): Promise<StartAgentTaskResultV1>;
    cancelTask(command: CancelAgentTaskCommandV1): Promise<CancelAgentTaskResultV1>;
  };
  authorize(input: {
    projectId: string;
    actorId: string;
    requestId: string;
    branch: ModuleBranchV1;
    parent: AuthorizationContextV2;
    runRef: WorkflowRunRefV1;
  }): Promise<AuthorizationContextV2>;
  readHistoricalApplicabilitySnapshot?(input: {
    projectId: string;
    requestId: string;
    authorization: AuthorizationContextV2;
    projectRevisionRef: RuleCompilationManifestV1["projectRevisionRef"];
    spatialScopeRef: RuleCompilationManifestV1["selection"]["spatialScopeRefs"][number];
    snapshotRef: RuleCompilationManifestV1["applicabilitySnapshotRef"];
  }): Promise<RuleCompilationApplicabilitySnapshotV1 | undefined>;
  readJson(input: {
    ref: ContentArtifactRefV1;
    task?: AgentTaskSnapshotV1;
    projectId: string;
    requestId: string;
    authorization: AuthorizationContextV2;
    purposeCode: string;
  }): Promise<unknown>;
  putJson(input: {
    value: unknown;
    projectId: string;
    requestId: string;
    authorization: AuthorizationContextV2;
    purposeCode: string;
    parentArtifactRefs: ContentArtifactRefV1[];
    issuedAt?: string;
  }): Promise<ContentArtifactRefV1>;
  readSource(input: {
    source: RuleCompilationManifestV1["sources"][number];
    offset: number;
    limit: number;
    searchText?: string;
    showEvidence: boolean;
    task: AgentTaskSnapshotV1;
  }): Promise<unknown>;
  readRevisionEvidence?(input: {
    evidence: FileEvidenceReferenceV2;
    task: AgentTaskSnapshotV1;
    index: number;
  }): Promise<unknown>;
  readMissingEvidence(input: {
    sources: RuleCompilationManifestV1["sources"];
    evidence: readonly FileEvidenceReferenceV2[];
    task: AgentTaskSnapshotV1;
  }): Promise<readonly FileEvidenceReferenceV2[]>;
  now?: () => string;
}) => {
  const now = options.now ?? (() => new Date().toISOString());
  const runOf = (config: LangGraphRunnableConfig): RunContext => {
    const run = config.configurable?.[RUN_CONTEXT] as RunContext | undefined;
    if (!run) throw new TypeError("RULE_COMPILATION_RUN_CONTEXT_MISSING");
    return run;
  };
  const authorize = (run: RunContext, requestId: string, branch: ModuleBranchV1) =>
    options.authorize({
      projectId: run.command.projectId,
      actorId: run.command.actorId,
      requestId,
      branch,
      parent: run.command.authorization,
      runRef: run.runRef,
    });
  const distinctScopes = (refs: RuleCompilationManifestV1["selection"]["spatialScopeRefs"]) => [
    ...new Map(refs.map((ref) => [canonicalJson(ref), ref])).values(),
  ];
  const applicabilityBlocked = (command: CompilationCommand) =>
    ModuleErrorV1Schema.parse({
      code: "BUSINESS_BLOCKED",
      category: "business-blocked",
      retryable: false,
      blockerKind: "applicability-unavailable",
      blockerRef: {
        kind: "rule-compilation-session",
        reference: command.payload.compilationSessionRef.reference,
      },
      causalRunId: command.commandId,
      stageCode: "project-rule.prepare",
      occurredAt: now(),
    });
  const resolveApplicabilitySnapshots = async (
    manifest: RuleCompilationManifestV1,
    command: CompilationCommand,
    requestId: string,
    run: RunContext,
  ): Promise<RuleCompilationApplicabilitySnapshotV1[]> => {
    const scopes = distinctScopes(manifest.selection.spatialScopeRefs);
    if (manifest.applicabilitySnapshots) {
      const parsed = RuleCompilationApplicabilitySnapshotV1Schema.array().safeParse(
        manifest.applicabilitySnapshots,
      );
      if (!parsed.success) throw applicabilityBlocked(command);
      const snapshots = parsed.data;
      if (
        snapshots.length !== scopes.length ||
        new Set(snapshots.map((item) => canonicalJson(item.snapshotRef))).size !==
          snapshots.length ||
        snapshots.some(
          (item, index) =>
            !isDeepStrictEqual(item.spatialScopeRef, scopes[index]) ||
            !isDeepStrictEqual(item.projectRevisionRef, manifest.projectRevisionRef),
        ) ||
        !isDeepStrictEqual(snapshots[0]?.snapshotRef, manifest.applicabilitySnapshotRef)
      )
        throw applicabilityBlocked(command);
      return snapshots;
    }
    if (scopes.length !== 1) throw applicabilityBlocked(command);
    const historicalRequest = `${requestId}:applicability`;
    const historical = await options.readHistoricalApplicabilitySnapshot?.({
      projectId: command.projectId,
      requestId: historicalRequest,
      authorization: await authorize(run, historicalRequest, "engineering-data.source-catalog"),
      projectRevisionRef: manifest.projectRevisionRef,
      spatialScopeRef: scopes[0]!,
      snapshotRef: manifest.applicabilitySnapshotRef,
    });
    const parsed = historical
      ? RuleCompilationApplicabilitySnapshotV1Schema.array().safeParse([historical])
      : undefined;
    if (
      !parsed ||
      !parsed.success ||
      !isDeepStrictEqual(parsed.data[0]?.spatialScopeRef, scopes[0]) ||
      !isDeepStrictEqual(parsed.data[0]?.projectRevisionRef, manifest.projectRevisionRef) ||
      !isDeepStrictEqual(parsed.data[0]?.snapshotRef, manifest.applicabilitySnapshotRef)
    )
      throw applicabilityBlocked(command);
    return parsed.data;
  };
  const loadTask = async (task: AgentTaskSnapshotV1) => {
    const requestId = `${task.envelope.commandId}:compilation-input`;
    const authorization = await options.authorize({
      projectId: task.envelope.projectId,
      actorId: task.envelope.actorId,
      requestId,
      branch: "knowledge-modeling.governance-read",
      parent: task.envelope.authorization,
      runRef: task.envelope.parentRunRef,
    });
    const read = (ref: ContentArtifactRefV1, purposeCode: string) =>
      options.readJson({
        ref,
        task,
        projectId: task.envelope.projectId,
        requestId,
        authorization,
        purposeCode,
      });
    const frozen = ProjectRuleCompilationInputSnapshotSchema.parse(
      await read(
        ContentArtifactRefV1Schema.parse(task.envelope.frozenInputRef),
        "knowledge-modeling.project-rule-input-snapshot",
      ),
    );
    if (
      frozen.createdBy !== task.envelope.actorId ||
      !isDeepStrictEqual(frozen.workflowRunRef, task.envelope.parentRunRef)
    )
      throw new TypeError("RULE_COMPILATION_INPUT_MISMATCH");
    const preparation = await options.store.readPreparation({
      projectId: task.envelope.projectId,
      sessionId: frozen.compilationSessionRef.reference.entityId,
      expectedRevision: Number(frozen.compilationSessionRef.reference.versionId),
      requestId,
      authorization,
    });
    if (
      !isDeepStrictEqual(preparation.session.inputManifestRef, frozen.inputManifestRef) ||
      !isDeepStrictEqual(preparation.feedbackRefs, frozen.feedbackRefs)
    )
      throw new TypeError("RULE_COMPILATION_INPUT_STALE");
    const manifest = preparation.manifest;
    const scopes = distinctScopes(manifest.selection.spatialScopeRefs);
    if (
      frozen.schemaVersion === "2" &&
      (!isDeepStrictEqual(frozen.projectRevisionRef, manifest.projectRevisionRef) ||
        frozen.applicabilitySnapshots.length !== scopes.length ||
        new Set(frozen.applicabilitySnapshots.map((item) => canonicalJson(item.snapshotRef)))
          .size !== frozen.applicabilitySnapshots.length ||
        frozen.applicabilitySnapshots.some(
          (item, index) =>
            !isDeepStrictEqual(item.spatialScopeRef, scopes[index]) ||
            !isDeepStrictEqual(item.projectRevisionRef, manifest.projectRevisionRef),
        ) ||
        !isDeepStrictEqual(
          frozen.applicabilitySnapshots[0]?.snapshotRef,
          manifest.applicabilitySnapshotRef,
        ))
    )
      throw new TypeError("RULE_COMPILATION_INPUT_MISMATCH");
    const scoringDocuments = new Map<
      string,
      Promise<ReturnType<typeof StructuredScoringRuleDocumentV1Schema.parse>>
    >();
    let base:
      | {
          document: ProjectRuleDraftDocumentV1;
          inventory: RuleClauseInventoryV1;
          scoringCandidates: ProjectRuleScoringCandidateV1[];
        }
      | undefined;
    if (preparation.baseRevision) {
      if (!isDeepStrictEqual(preparation.baseRevision.draftArtifactRef, frozen.baseDraftRef))
        throw new TypeError("RULE_COMPILATION_BASE_MISMATCH");
      base = {
        document: ProjectRuleDraftDocumentV1Schema.parse(
          await read(
            preparation.baseRevision.draftArtifactRef,
            "knowledge-modeling.project-rule-draft",
          ),
        ),
        inventory: RuleClauseInventoryV1Schema.parse(
          await read(
            preparation.baseRevision.clauseInventoryArtifactRef,
            "knowledge-modeling.project-rule-clause-inventory",
          ),
        ),
        scoringCandidates: await Promise.all(
          (preparation.baseRevision.scoringCandidateArtifacts ?? []).map(async (item) => {
            const key = JSON.stringify(item.artifactRef);
            let pending = scoringDocuments.get(key);
            if (!pending) {
              pending = read(item.artifactRef, "knowledge-modeling.structured-scoring-rule").then(
                (value) => StructuredScoringRuleDocumentV1Schema.parse(value),
              );
              scoringDocuments.set(key, pending);
            }
            const document = await pending;
            const member = document.members.find((member) =>
              isDeepStrictEqual(member.rule.ruleVersion, item.candidateRef),
            );
            if (
              !member ||
              !("kind" in member.binding) ||
              member.binding.kind !== "project-rule-compilation" ||
              !("kind" in member.rule.evidenceLocator)
            )
              throw new TypeError("RULE_COMPILATION_SCORING_BASE_INVALID");
            return ProjectRuleScoringCandidateV1Schema.parse({
              rule: member.rule,
              sourceIds: member.binding.sourceIds,
              clauseId: member.rule.evidenceLocator.clauseId,
            });
          }),
        ),
      };
    } else if (frozen.baseDraftRef) throw new TypeError("RULE_COMPILATION_BASE_UNAVAILABLE");
    const publishedBase = preparation.publishedBase;
    if (
      publishedBase &&
      (!base || isDeepStrictEqual(base.document.reference, publishedBase.document.reference))
    )
      base = { ...publishedBase, scoringCandidates: [] };
    let scoringBaseline;
    if (manifest.publicationBase?.scoringRuleReleaseRef) {
      const scoringRequestId = `${requestId}:scoring-base`;
      const scoringAuthorization = await options.authorize({
        projectId: task.envelope.projectId,
        actorId: task.envelope.actorId,
        requestId: scoringRequestId,
        branch: "knowledge-modeling.assessment-basis",
        parent: task.envelope.authorization,
        runRef: task.envelope.parentRunRef,
      });
      scoringBaseline = await options.scoring.readScoringBaseline?.({
        projectId: task.envelope.projectId,
        requestId: scoringRequestId,
        releaseRef: manifest.publicationBase.scoringRuleReleaseRef,
        authorization: scoringAuthorization,
      });
      if (!scoringBaseline) throw new TypeError("RULE_COMPILATION_SCORING_BASE_UNAVAILABLE");
    }
    return { frozen, manifest, base, publishedBase, scoringBaseline, authorization, requestId };
  };
  const prepareCandidate = async (
    candidate: Parameters<typeof applyRuleCompilationCandidate>[0]["candidate"],
    task: AgentTaskSnapshotV1,
  ) => {
    const loaded = await loadTask(task);
    const version = `${candidate.candidateVersion}`;
    const documentRef = {
      entityId: `project-rule-draft:${task.envelope.agentTaskRef.reference.entityId}`,
      versionId: version,
    };
    const inventoryRef = {
      entityId: `project-rule-clauses:${task.envelope.agentTaskRef.reference.entityId}`,
      versionId: version,
    };
    const applied = applyRuleCompilationCandidate({
      projectId: task.envelope.projectId,
      manifest: loaded.manifest,
      documentReference: documentRef,
      inventoryReference: inventoryRef,
      candidate,
      ...(loaded.base
        ? {
            baseDocument: loaded.base.document,
            baseInventory: loaded.base.inventory,
            baseScoringCandidates: loaded.base.scoringCandidates,
          }
        : {}),
      ...(loaded.publishedBase
        ? { baseline: loaded.publishedBase.inventory }
        : loaded.base && loaded.manifest.clauseInventoryBaselineRef
          ? { baseline: loaded.base.inventory }
          : {}),
    });
    const configuration =
      applied.scoringCandidates.length > 0
        ? await options.readScoringConfiguration(task)
        : undefined;
    if (configuration && !isDeepStrictEqual(configuration, loaded.manifest.scoringConfiguration))
      throw new TypeError("RULE_COMPILATION_CONFIGURATION_NOT_FROZEN");
    const scoringCandidates = validateProjectScoringCandidates({
      candidates: applied.scoringCandidates,
      inventory: applied.inventory,
      manifest: loaded.manifest,
      indicatorIds:
        configuration?.indicatorIds ?? loaded.manifest.scoringConfiguration?.indicatorIds ?? [],
      ...(loaded.scoringBaseline
        ? {
            baseRules: loaded.scoringBaseline.members.map((member) => member.rule),
          }
        : {}),
    });
    const scoringRequestId = `${task.envelope.commandId}:compilation-scoring`;
    const scoringAuthorization = await options.authorize({
      projectId: task.envelope.projectId,
      actorId: task.envelope.actorId,
      requestId: scoringRequestId,
      branch: "knowledge-modeling.assessment-basis",
      parent: task.envelope.authorization,
      runRef: task.envelope.parentRunRef,
    });
    const prepared = await prepareProjectRuleDocument({
      document: applied.document,
      inventory: applied.inventory,
      manifest: loaded.manifest,
      ...(loaded.publishedBase
        ? { baseline: loaded.publishedBase.inventory }
        : loaded.base && loaded.manifest.clauseInventoryBaselineRef
          ? { baseline: loaded.base.inventory }
          : {}),
      requestId: scoringRequestId,
      authorization: scoringAuthorization,
      scoring: options.scoring,
      scoringCandidates,
      requireExecutableConstraints: usesEngineeringRulePrompt(task),
    });
    const findings = [...prepared.validation.findings];
    const repairable: ProjectRuleValidationFindingV1[] = [...findings];
    let readyScopeIds: string[] | undefined;
    if (usesEngineeringRulePrompt(task) && prepared.validation.valid) {
      const references = [
        ...applied.inventory.clauses.flatMap((clause) => [
          {
            evidence: clause.evidence,
            path: `clauses.${clause.clauseId}`,
            scopeIds: clause.scopeIds,
          },
          ...(clause.applicability.status === "not-applicable"
            ? [
                {
                  evidence: clause.applicability.evidence,
                  path: `clauses.${clause.clauseId}.applicability`,
                  scopeIds: clause.scopeIds,
                },
              ]
            : []),
        ]),
        ...applied.document.coverage.flatMap((coverage) =>
          coverage.status === "not-applicable"
            ? [
                {
                  evidence: coverage.evidence,
                  path: `coverage.${coverage.coverageId}`,
                  scopeIds: coverage.scopeIds,
                },
              ]
            : [],
        ),
      ];
      const evidenceKey = (ref: FileEvidenceReferenceV2) => JSON.stringify(ref);
      const evidence = new Map<string, FileEvidenceReferenceV2>();
      for (const item of references)
        for (const ref of item.evidence)
          if (ref.kind === "file") evidence.set(evidenceKey(ref), ref);
      const missing = evidence.size
        ? new Set(
            (
              await options.readMissingEvidence({
                sources: loaded.manifest.sources,
                evidence: [...evidence.values()],
                task,
              })
            ).map(evidenceKey),
          )
        : new Set<string>();
      for (const item of references)
        if (item.evidence.some((ref) => ref.kind === "file" && missing.has(evidenceKey(ref))))
          repairable.push({
            code: "file-evidence-unresolved",
            path: item.path,
            scopeIds: item.scopeIds,
          });
      readyScopeIds = prepared.readiness.scopes
        .filter((scope) => scope.ready)
        .map((scope) => scope.scopeId);
      const scopeFindings = new Map(
        prepared.readiness.scopes.flatMap((scope) =>
          scope.findings.map((finding) => [JSON.stringify(finding), finding] as const),
        ),
      );
      for (const finding of scopeFindings.values()) {
        findings.push(finding);
        if (
          [
            "clause-coverage-missing",
            "clause-coverage-conflict",
            "clause-applicability-conflict",
            "scope-not-prepared",
          ].includes(finding.code) ||
          (finding.code === "clause-inventory-empty" &&
            !loaded.manifest.scopes.every((scope) =>
              applied.document.issues.some(
                (issue) =>
                  issue.status === "open" &&
                  (issue.reason === "coverage-unknown" || issue.reason === "pending-review") &&
                  issue.scopeIds.includes(scope.scopeId),
              ),
            ))
        )
          repairable.push(finding);
      }
    }
    return {
      ...loaded,
      applied,
      validation: { valid: repairable.length === 0, findings },
      repairable,
      readyScopeIds,
      configuration,
    };
  };
  const definition = createProjectRuleCompilationTaskDefinition({
    ...options.definition,
    port: {
      read: async (action, context) => {
        const loaded = await loadTask(context.task);
        let value: unknown;
        if (action.kind === "read-rule-compilation-catalog") {
          const offset = action.cursor === undefined ? 0 : Number(action.cursor);
          if (!Number.isSafeInteger(offset) || offset < 0)
            throw new TypeError("RULE_COMPILATION_CURSOR_INVALID");
          const section = action.section ?? "sources";
          const items: unknown[] =
            section === "sources"
              ? loaded.manifest.sources
              : section === "feedback"
                ? await Promise.all(
                    loaded.frozen.feedbackRefs.slice(offset, offset + action.limit).map((ref) =>
                      options.readJson({
                        ref,
                        task: context.task,
                        projectId: context.task.envelope.projectId,
                        requestId: loaded.requestId,
                        authorization: loaded.authorization,
                        purposeCode: "knowledge-modeling.project-rule-feedback",
                      }),
                    ),
                  )
                : section === "scoring"
                  ? [
                      ...(loaded.base?.scoringCandidates ?? []),
                      ...(loaded.scoringBaseline?.members ?? []),
                    ]
                  : loaded.base
                    ? [
                        ...loaded.base.document.members.map((member) => ({
                          kind: "member",
                          member,
                        })),
                        ...loaded.base.inventory.clauses.map((clause) => ({
                          kind: "clause",
                          clause,
                        })),
                        ...loaded.base.document.coverage.map((coverage) => ({
                          kind: "coverage",
                          coverage,
                        })),
                        ...loaded.base.document.issues.map((issue) => ({ kind: "issue", issue })),
                      ]
                    : [];
          const total = section === "feedback" ? loaded.frozen.feedbackRefs.length : items.length;
          value = {
            section,
            items: section === "feedback" ? items : items.slice(offset, offset + action.limit),
            scopes: section === "sources" ? loaded.manifest.scopes : undefined,
            ...(section === "scoring"
              ? { configuration: loaded.manifest.scoringConfiguration }
              : {}),
            ...(offset + action.limit < total ? { nextCursor: String(offset + action.limit) } : {}),
          };
        } else {
          const source = loaded.manifest.sources.find(
            (source) => source.sourceId === action.sourceId,
          );
          if (!source) throw new TypeError("RULE_COMPILATION_SOURCE_OUT_OF_SCOPE");
          value =
            source.kind === "user-supplement"
              ? { source }
              : await options.readSource({
                  source,
                  offset: action.offset,
                  limit: action.limit,
                  ...(action.searchText ? { searchText: action.searchText } : {}),
                  showEvidence:
                    loaded.frozen.schemaVersion === "2" || usesEngineeringRulePrompt(context.task),
                  task: context.task,
                });
        }
        const observationArtifactRef = await options.putJson({
          value,
          projectId: context.task.envelope.projectId,
          requestId: context.actionId,
          authorization: loaded.authorization,
          purposeCode: "agent-tool-observation",
          parentArtifactRefs: [loaded.frozen.inputManifestRef],
        });
        return { effect: "none", observationArtifactRef };
      },
      validate: async (candidate, task) => {
        let result: Awaited<ReturnType<typeof prepareCandidate>>;
        try {
          result = await prepareCandidate(candidate, task);
        } catch (error) {
          if (!(error instanceof ScoringRuleError)) throw error;
          const loaded = await loadTask(task);
          const rejectionClass = scoringRuleRejectionClassFor(error.failure.reasonCode);
          const validation = {
            schemaVersion: "1" as const,
            disposition: "rejected" as const,
            rejectionClass,
            items: [
              {
                checkId: "scoring-candidate",
                disposition: "rejected" as const,
                rejectionClass,
                reasonCode: error.failure.reasonCode,
                evidenceReferences: [],
              },
            ],
            validatedAt: now(),
          };
          const validationArtifactRef = await options.putJson({
            value: validation,
            projectId: task.envelope.projectId,
            requestId: `${task.envelope.commandId}:${candidate.candidateVersion}:validation`,
            authorization: loaded.authorization,
            purposeCode: "agent-validation",
            parentArtifactRefs: [loaded.frozen.inputManifestRef],
          });
          return AgentValidationResultV1Schema.parse({ ...validation, validationArtifactRef });
        }
        const rejected = result.applied.increments.filter(
          (item) => item.disposition === "rejected",
        );
        const findings = [
          ...result.repairable,
          ...rejected.map((item) => ({
            code: item.reasonCode ?? "increment-rejected",
            path: `increments.${item.index}`,
            scopeIds: [],
          })),
        ];
        const validationArtifactRef = await options.putJson({
          value: {
            valid: findings.length === 0,
            findings: findings.length === 0 ? result.validation.findings : findings,
            increments: result.applied.increments,
          },
          projectId: task.envelope.projectId,
          requestId: `${task.envelope.commandId}:${candidate.candidateVersion}:validation`,
          authorization: result.authorization,
          purposeCode: "agent-validation",
          parentArtifactRefs: [result.frozen.inputManifestRef],
        });
        return AgentValidationResultV1Schema.parse({
          schemaVersion: "1",
          disposition: findings.length === 0 ? "accepted" : "rejected",
          ...(findings.length === 0 ? {} : { rejectionClass: "repairable" }),
          items: findings.map((finding, index) => ({
            checkId: `${finding.path}#${index}`,
            disposition: "rejected",
            rejectionClass: "repairable",
            reasonCode: finding.code,
            evidenceReferences: [],
          })),
          validationArtifactRef,
          validatedAt: now(),
        });
      },
      complete: async (candidate, task) => {
        const result = await prepareCandidate(candidate, task);
        if (
          !result.validation.valid ||
          result.applied.increments.some((item) => item.disposition === "rejected")
        )
          throw new TypeError("RULE_COMPILATION_CANDIDATE_INVALID");
        for (const [purposeCode, value] of [
          ["knowledge-modeling.project-rule-draft", result.applied.document],
          ["knowledge-modeling.project-rule-clause-inventory", result.applied.inventory],
        ] as const)
          await options.putJson({
            value,
            projectId: task.envelope.projectId,
            requestId: `${task.envelope.commandId}:${candidate.candidateVersion}:${purposeCode}`,
            authorization: result.authorization,
            issuedAt: result.frozen.createdAt,
            purposeCode,
            parentArtifactRefs: [result.frozen.inputManifestRef],
          });
        return buildCompletedAgentTaskResult(task.envelope.agentTaskRef, {
          kind: "project-rule-draft",
          reference: result.applied.document.reference,
        });
      },
    },
  });

  const recordState = async (
    run: RunContext,
    stage: WorkflowGraphRunStateV1["stage"],
    status: WorkflowGraphRunStateV1["status"],
    resultRef?: WorkflowGraphRunStateV1["resultRef"],
    waitingTaskRef?: AgentTaskRefV1,
    entryArtifactRef?: ContentArtifactRefV1,
  ) => {
    const command = run.command;
    const invocationId = `${run.invocationId ?? command.commandId}:state-read`;
    const authorization = await authorize(run, invocationId, "workflow.start-run");
    const previous = await options.registrationStore.readLatestRunState({
      projectId: command.projectId,
      runId: run.runRef.reference.entityId,
      actorId: command.actorId,
      requestedAt: now(),
      invocationId,
      authorization,
    });
    if (previous?.state.stage === stage && previous.state.status === status) return;
    if (previous && ["completed", "cancelled", "terminal-failure"].includes(previous.state.status))
      throw ModuleErrorV1Schema.parse({
        code: "BUSINESS_BLOCKED",
        category: "business-blocked",
        retryable: false,
        blockerKind: "run-terminal",
        blockerRef: run.runRef,
        causalRunId: run.invocationId ?? command.commandId,
        stageCode: "project-rule.run",
        occurredAt: now(),
      });
    const recordedAt = now();
    const runVersionId = previous
      ? nextRunVersionId({
          runId: run.runRef.reference.entityId,
          previousRunVersionId: previous.state.runVersionId,
          stage,
          status,
          recordedAt,
        })
      : initialRunVersionId({
          runId: run.runRef.reference.entityId,
          entryMode: "project-rule-compilation",
          recordedAt,
        });
    const stateCommandId =
      run.invocationId && ["completed", "cancelled", "terminal-failure"].includes(status)
        ? run.invocationId
        : `${run.runRef.reference.entityId}:${runVersionId}`;
    const state = WorkflowGraphRunStateV1Schema.parse({
      schemaVersion: "1",
      projectId: command.projectId,
      runId: run.runRef.reference.entityId,
      runVersionId,
      entryMode: "project-rule-compilation",
      entryIdentity: run.entryIdentity,
      graphVersion: command.payload.graphVersion,
      stage,
      status,
      assessmentRunRefs: [],
      acceptedRiskRecordRefs: [],
      assessmentRecordRefs: [],
      warningRecordRefs: [],
      responseRecommendationRefs: [],
      deviationRecordRefs: [],
      calibrationSuggestionRefs: [],
      ...(resultRef ? { resultRef } : {}),
      ...(waitingTaskRef
        ? { lastWaitingRef: { kind: "agent-task", agentTaskRef: waitingTaskRef } }
        : {}),
      recordedAt,
    });
    const artifactRef = await options.bodies.putBody({
      projectId: command.projectId,
      actorId: command.actorId,
      commandId: `${command.commandId}:${runVersionId}`,
      issuedAt: recordedAt,
      artifactId: `compilation-state:${runVersionId}`,
      body: { bodyKind: "run-state", runState: state },
      invocationId,
      authorization,
    });
    const row = WorkflowGraphResultRowV1Schema.parse({
      schemaVersion: "1",
      projectId: command.projectId,
      resultKind: "run-state",
      resultId: run.runRef.reference.entityId,
      resultVersionId: runVersionId,
      runId: run.runRef.reference.entityId,
      runVersionId,
      threadId: run.threadId,
      entryMode: "project-rule-compilation",
      commandId: stateCommandId,
      idempotencyKey:
        run.controlIdempotencyKey && ["completed", "cancelled", "terminal-failure"].includes(status)
          ? run.controlIdempotencyKey
          : stateCommandId,
      requestDigest: run.controlDigest ?? sha256CanonicalJson(state),
      actorRef: command.actorId,
      authorizationContextRef: authorization.authorizationContextRef,
      authorizationScopeDigest: authorizationScopeDigest(authorization),
      validAt: command.issuedAt,
      recordedAt,
      persistedAt: recordedAt,
      auditEntryId: `${runVersionId}:audit`,
      artifactRef,
      stage,
      frozenRefs:
        evaluateWorkflowEntryGate(command.payload).kind === "ready"
          ? [command.payload.inputManifestRef, command.payload.compilationSessionRef]
          : [],
    });
    await options.transactionUnit.execute(
      {
        projectId: command.projectId,
        actorRef: command.actorId,
        commandId: row.commandId,
        idempotencyKey: row.idempotencyKey,
        commandKind: "workflow.project-rule-state",
        authorizationContextRef: authorization.authorizationContextRef,
        issuedAt: recordedAt,
        payload: JSON.parse(JSON.stringify(row)),
      },
      async (context) => {
        await options.registrationStore.assertCurrentRunVersion(
          {
            projectId: command.projectId,
            runId: run.runRef.reference.entityId,
            expectedRunVersionId: previous?.state.runVersionId,
          },
          context,
        );
        if (!previous)
          await options.freezeWorkflow?.(command.projectId, row.runId, undefined, context);
        const registered = await options.registrationStore.registerRow(
          { row, occurredAt: recordedAt },
          context,
        );
        if (registered.kind !== "registered") throw new TypeError("RULE_COMPILATION_RUN_CONFLICT");
        if (waitingTaskRef && status === "waiting") {
          const waiting = await options.registrationStore.registerRow(
            {
              row: WorkflowGraphResultRowV1Schema.parse({
                ...row,
                resultKind: "waiting",
                resultId: `${run.runRef.reference.entityId}:waiting`,
                waitingRef: { kind: "agent-task", agentTaskRef: waitingTaskRef },
              }),
              occurredAt: recordedAt,
            },
            context,
          );
          if (waiting.kind !== "registered")
            throw new TypeError("RULE_COMPILATION_WAITING_CONFLICT");
        }
        if (entryArtifactRef) {
          const entry = await options.registrationStore.registerRow(
            {
              row: WorkflowGraphResultRowV1Schema.parse({
                ...row,
                resultKind: "entry-snapshot",
                resultId: run.runRef.reference.entityId,
                resultVersionId: run.runRef.reference.versionId,
                entryIdentity: run.entryIdentity,
                inputSnapshotRef: entryArtifactRef,
                artifactRef: entryArtifactRef,
                idempotencyKey: `${run.runRef.reference.entityId}:entry`,
              }),
              occurredAt: recordedAt,
            },
            context,
          );
          if (entry.kind !== "registered") throw new TypeError("RULE_COMPILATION_ENTRY_CONFLICT");
        }
        return {
          resultRef: run.runRef,
          events: [],
          audit: {
            auditEntryId: row.auditEntryId,
            projectId: command.projectId,
            actorRef: command.actorId,
            action: "workflow.project-rule-state",
            targetRef: run.runRef,
            version: run.runRef.reference,
            authorizationContextRef: authorization.authorizationContextRef,
            occurredAt: command.issuedAt,
            recordedAt,
            commandId: row.commandId,
            idempotencyKey: row.idempotencyKey,
          },
        };
      },
    );
  };
  const graph = createProjectRuleCompilationGraph({
    checkpointer: options.checkpointer,
    prepare: async (config) => {
      const run = runOf(config);
      const { command } = run;
      const requestId = `${command.commandId}:prepare`;
      const authorization = await authorize(run, requestId, "knowledge-modeling.governance-read");
      const preparation = await options.store.readPreparation({
        projectId: command.projectId,
        sessionId: command.payload.compilationSessionRef.reference.entityId,
        expectedRevision: command.payload.expectedRevision,
        requestId,
        authorization,
      });
      if (
        !isDeepStrictEqual(
          preparation.session.inputManifestRef,
          command.payload.inputManifestRef,
        ) ||
        !isDeepStrictEqual(
          preparation.manifest.projectRevisionRef,
          command.payload.projectRevisionRef,
        ) ||
        !isDeepStrictEqual(preparation.feedbackRefs, command.payload.feedbackRefs) ||
        !isDeepStrictEqual(
          preparation.baseRevision?.draftArtifactRef,
          command.payload.baseDraftRef,
        ) ||
        (command.payload.previousTaskRef &&
          !isDeepStrictEqual(
            command.payload.previousTaskRef,
            preparation.previousRevision?.agentTaskRef,
          ))
      )
        throw new TypeError("RULE_COMPILATION_INPUT_MISMATCH");
      const applicabilitySnapshots = await resolveApplicabilitySnapshots(
        preparation.manifest,
        command,
        requestId,
        run,
      );
      const entryArtifactRef = await options.putJson({
        value: command,
        projectId: command.projectId,
        requestId: `${command.commandId}:entry`,
        authorization,
        issuedAt: command.issuedAt,
        purposeCode: "knowledge-modeling.project-rule-entry",
        parentArtifactRefs: [command.payload.inputManifestRef],
      });
      await recordState(run, "prepare", "running", undefined, undefined, entryArtifactRef);
      const frozen = ProjectRuleCompilationInputSnapshotV2Schema.parse({
        schemaVersion: "2",
        workflowRunRef: run.runRef,
        compilationSessionRef: command.payload.compilationSessionRef,
        projectRevisionRef: command.payload.projectRevisionRef,
        inputManifestRef: command.payload.inputManifestRef,
        applicabilitySnapshots,
        feedbackRefs: preparation.feedbackRefs,
        ...(command.payload.baseDraftRef ? { baseDraftRef: command.payload.baseDraftRef } : {}),
        ...(preparation.previousRevision
          ? { previousTaskRef: preparation.previousRevision.agentTaskRef }
          : {}),
        createdBy: command.actorId,
        createdAt: command.issuedAt,
        userRequest: command.payload.userRequest,
      });
      const previousTask = frozen.previousTaskRef
        ? await options.tasks.getTask(frozen.previousTaskRef)
        : undefined;
      if (
        frozen.previousTaskRef &&
        (!previousTask ||
          previousTask.envelope.projectId !== command.projectId ||
          !isDeepStrictEqual(previousTask.envelope.agentTaskRef, frozen.previousTaskRef))
      )
        throw new TypeError("RULE_COMPILATION_PREVIOUS_TASK_UNAVAILABLE");
      const frozenInputRef = await options.putJson({
        value: frozen,
        projectId: command.projectId,
        requestId,
        authorization,
        issuedAt: command.issuedAt,
        purposeCode: "knowledge-modeling.project-rule-input-snapshot",
        parentArtifactRefs: [
          command.payload.inputManifestRef,
          ...preparation.feedbackRefs,
          ...(command.payload.baseDraftRef ? [command.payload.baseDraftRef] : []),
          ...(previousTask
            ? [ContentArtifactRefV1Schema.parse(previousTask.envelope.frozenInputRef)]
            : []),
          ...(previousTask?.execution?.currentProjectionRef
            ? [ContentArtifactRefV1Schema.parse(previousTask.execution.currentProjectionRef)]
            : []),
        ],
      });
      const taskCommandId = `${command.commandId}:task`;
      const taskAuthorization = await authorize(run, taskCommandId, "agent-task.start-task");
      const policy = definition.budgetPolicy;
      const result = await options.tasks.startTask({
        kind: "start-task",
        commandId: taskCommandId,
        idempotencyKey: taskCommandId,
        projectId: command.projectId,
        actorId: command.actorId,
        issuedAt: command.issuedAt,
        authorization: taskAuthorization,
        payload: {
          taskType: "project-rule-compilation",
          triggerMode: "embedded",
          parentRunRef: run.runRef,
          frozenInputRef,
          modelDeploymentRef: policy.modelDeploymentRef,
          promptTemplateRef: policy.promptTemplateRef,
          budgetPolicyRef: policy.policyRef,
          toolPolicyRef: policy.toolPolicyRef,
          incrementSchemaRef: definition.metadata.incrementSchemaRef,
          validationPolicyRef: definition.metadata.validationPolicyRef,
        },
      });
      if (result.kind !== "succeeded") throw result;
      await recordState(run, "authoring", "running");
      return result.result.agentTaskRef;
    },
    authoring: async (taskRef, config) => {
      const run = runOf(config);
      const task = await options.tasks.getTask(taskRef);
      if (!task || !isDeepStrictEqual(task.envelope.parentRunRef, run.runRef))
        throw new TypeError("RULE_COMPILATION_TASK_UNAVAILABLE");
      if (task.state.status === "cancelled") {
        await recordState(run, "authoring", "cancelled");
        return { kind: "failed" };
      }
      if (task.state.status === "terminal-failure") {
        const reference = {
          entityId: `project-rule-failed:${taskRef.reference.entityId}`,
          versionId: "1",
        };
        const readId = `${run.command.commandId}:failure-read`;
        const previousFailure = await options.store.readRevision({
          projectId: task.envelope.projectId,
          reference,
          requestId: readId,
          authorization: await authorize(run, readId, "knowledge-modeling.governance-read"),
        });
        if (previousFailure) {
          if (
            previousFailure.status !== "failed" ||
            !isDeepStrictEqual(previousFailure.agentTaskRef, taskRef)
          )
            throw new TypeError("RULE_COMPILATION_FAILURE_MISMATCH");
          await recordState(run, "authoring", "terminal-failure");
          return { kind: "failed" };
        }
        const loaded = await loadTask(task);
        const failed = applyRuleCompilationCandidate({
          projectId: task.envelope.projectId,
          manifest: loaded.manifest,
          documentReference: reference,
          inventoryReference: {
            entityId: `failed-clauses:${taskRef.reference.entityId}`,
            versionId: "1",
          },
          candidate: {
            schemaVersion: "1",
            candidateVersion: 1,
            increments: [
              {
                operation: "raise-issue",
                issue: {
                  issueId: `task-failed:${taskRef.reference.entityId}`,
                  scopeIds: loaded.manifest.scopes.map((scope) => scope.scopeId),
                  reason: "pending-review",
                  description: task.state.error?.code ?? "AGENT_TASK_FAILED",
                  status: "open",
                },
              },
            ],
          },
        });
        const put = (purposeCode: string, value: unknown) =>
          options.putJson({
            value,
            projectId: task.envelope.projectId,
            requestId: `${task.envelope.commandId}:failed:${purposeCode}`,
            authorization: loaded.authorization,
            issuedAt: loaded.frozen.createdAt,
            purposeCode,
            parentArtifactRefs: [loaded.frozen.inputManifestRef],
          });
        const draftArtifactRef = await put(
          "knowledge-modeling.project-rule-draft",
          failed.document,
        );
        const clauseInventoryArtifactRef = await put(
          "knowledge-modeling.project-rule-clause-inventory",
          failed.inventory,
        );
        const validationRef = await put("knowledge-modeling.project-rule-validation", {
          valid: false,
          findings: [
            { code: task.state.error?.code ?? "AGENT_TASK_FAILED", path: "task", scopeIds: [] },
          ],
        });
        const commandId = `${run.command.commandId}:record-failure`;
        await options.store.appendRevision({
          projectId: task.envelope.projectId,
          commandId,
          expectedRevision: run.command.payload.expectedRevision,
          authorization: await authorize(run, commandId, "knowledge-modeling.submit-revision"),
          workflowAuthorization: await authorize(run, commandId, "workflow.start-run"),
          revision: {
            reference,
            sessionRef: loaded.frozen.compilationSessionRef,
            draftArtifactRef,
            clauseInventoryArtifactRef,
            inputManifestRef: loaded.frozen.inputManifestRef,
            feedbackRefs: loaded.frozen.feedbackRefs,
            agentTaskRef: taskRef,
            workflowRunRef: run.runRef,
            ...(loaded.base ? { baseRevisionRef: loaded.base.document.reference } : {}),
            validationRef,
            status: "failed",
            requestedAt: run.command.issuedAt,
            completedAt: task.state.updatedAt,
            recordedAt: now(),
          },
        });
        await recordState(run, "authoring", "terminal-failure");
        return { kind: "failed" };
      }
      if (
        task.state.resultRef?.status !== "completed" ||
        !("candidateRef" in task.state.resultRef)
      ) {
        await recordState(run, "authoring", "waiting", undefined, taskRef);
        return { kind: "waiting" };
      }
      return {
        kind: "completed",
        draftRef: ProjectRuleDraftRefV1Schema.parse(task.state.resultRef.candidateRef),
      };
    },
    finalize: async (draftRef, taskRef, config) => {
      const run = runOf(config);
      const task = await options.tasks.getTask(taskRef);
      if (!task?.state.resultRef) throw new TypeError("RULE_COMPILATION_TASK_UNAVAILABLE");
      const revisionReadId = `${run.command.commandId}:draft-read`;
      const recorded = await options.store.readRevision({
        projectId: run.command.projectId,
        reference: draftRef.reference,
        requestId: revisionReadId,
        authorization: await authorize(run, revisionReadId, "knowledge-modeling.governance-read"),
      });
      if (recorded) {
        if (
          recorded.status !== "ready" ||
          !isDeepStrictEqual(recorded.agentTaskRef, taskRef) ||
          !isDeepStrictEqual(recorded.workflowRunRef, run.runRef)
        )
          throw new TypeError("RULE_COMPILATION_RECORDED_DRAFT_MISMATCH");
        await recordState(run, "finalize", "completed", draftRef);
        return;
      }
      const requestId = `${run.command.commandId}:completed-result`;
      const resultAuthorization = await authorize(
        run,
        requestId,
        "agent-task.read-failure-evidence",
      );
      const completed = await options.tasks.readCompletedResult({
        taskRef,
        resultRef: task.state.resultRef,
        projectId: run.command.projectId,
        actorId: run.command.actorId,
        requestId,
        requestedAt: now(),
        authorization: resultAuthorization,
        expectedTaskType: "project-rule-compilation",
      });
      if (completed.kind !== "succeeded") throw completed;
      const loaded = await loadTask(task);
      const candidate = RuleCompilationCandidateV1Schema.parse(
        await options.readJson({
          ref: ContentArtifactRefV1Schema.parse(completed.result.candidateArtifactRef),
          task,
          projectId: run.command.projectId,
          requestId,
          authorization: loaded.authorization,
          purposeCode: "agent-candidate",
        }),
      );
      const result = await prepareCandidate(candidate, task);
      if (
        !result.validation.valid ||
        !isDeepStrictEqual(result.applied.document.reference, draftRef.reference)
      )
        throw new TypeError("RULE_COMPILATION_RESULT_MISMATCH");
      const put = (purposeCode: string, value: unknown) =>
        options.putJson({
          value,
          projectId: task.envelope.projectId,
          requestId: `${task.envelope.commandId}:${candidate.candidateVersion}:${purposeCode}`,
          authorization: result.authorization,
          issuedAt: result.frozen.createdAt,
          purposeCode,
          parentArtifactRefs: [result.frozen.inputManifestRef],
        });
      const draftArtifactRef = await put(
        "knowledge-modeling.project-rule-draft",
        result.applied.document,
      );
      const clauseInventoryArtifactRef = await put(
        "knowledge-modeling.project-rule-clause-inventory",
        result.applied.inventory,
      );
      const validationRef = await options.putJson({
        value: result.validation,
        projectId: task.envelope.projectId,
        requestId: `${task.envelope.commandId}:${candidate.candidateVersion}:draft-validation`,
        authorization: result.authorization,
        issuedAt: result.frozen.createdAt,
        purposeCode: "knowledge-modeling.project-rule-validation",
        parentArtifactRefs: [result.frozen.inputManifestRef],
      });
      const scoringCandidateArtifacts = [];
      if (result.configuration) {
        const provenance = {
          kind: "project-rule-compilation" as const,
          sessionRef: result.frozen.compilationSessionRef,
          draftRef,
          clauseInventoryRef: result.applied.inventory.reference,
          clauseInventoryArtifactRef,
          inputManifestRef: result.frozen.inputManifestRef,
          agentTaskRef: taskRef,
          validationArtifactRef: validationRef,
        };
        const candidateMembers = result.applied.scoringCandidates.map((item) => {
          const sources = result.manifest.sources.filter((source) =>
            item.sourceIds.includes(source.sourceId),
          );
          return {
            rule: item.rule,
            binding: {
              ...provenance,
              sourceIds: item.sourceIds,
              sources,
              evidenceReferences: [
                item.rule.evidenceLocator,
                ...sources.flatMap((source) =>
                  source.kind === "user-supplement" ? [] : source.evidence,
                ),
              ],
            },
          };
        });
        const candidateIds = new Set(candidateMembers.map((member) => member.rule.ruleId));
        const members = [
          ...(result.scoringBaseline?.members.filter(
            (member) => !candidateIds.has(member.rule.ruleId),
          ) ?? []),
          ...candidateMembers,
        ];
        const document = StructuredScoringRuleDocumentV1Schema.parse({
          schemaVersion: "2",
          projectRevisionRef: result.manifest.projectRevisionRef,
          configurationSetRef: result.configuration.configurationSetRef,
          compatibilityRef: result.configuration.compatibilityRef,
          scoringPolicyRef: result.configuration.scoringPolicyRef,
          compilation: provenance,
          members: members.sort((a, b) =>
            a.rule.ruleId < b.rule.ruleId ? -1 : a.rule.ruleId > b.rule.ruleId ? 1 : 0,
          ),
        });
        const artifactRef = await options.putJson({
          value: document,
          projectId: task.envelope.projectId,
          requestId: `${task.envelope.commandId}:${candidate.candidateVersion}:scoring`,
          authorization: result.authorization,
          purposeCode: "knowledge-modeling.structured-scoring-rule",
          parentArtifactRefs: [
            result.frozen.inputManifestRef,
            draftArtifactRef,
            clauseInventoryArtifactRef,
            validationRef,
          ],
        });
        scoringCandidateArtifacts.push(
          ...candidateMembers.map((member) => ({
            candidateRef: member.rule.ruleVersion,
            artifactRef,
          })),
        );
      }
      const appendCommandId = `${run.command.commandId}:record-draft`;
      const authorization = await authorize(
        run,
        appendCommandId,
        "knowledge-modeling.submit-revision",
      );
      const workflowAuthorization = await authorize(run, appendCommandId, "workflow.start-run");
      await options.store.appendRevision({
        projectId: run.command.projectId,
        commandId: appendCommandId,
        expectedRevision: run.command.payload.expectedRevision,
        authorization,
        workflowAuthorization,
        revision: {
          reference: draftRef.reference,
          sessionRef: result.frozen.compilationSessionRef,
          draftArtifactRef,
          clauseInventoryArtifactRef,
          scoringCandidateArtifacts,
          inputManifestRef: result.frozen.inputManifestRef,
          feedbackRefs: result.frozen.feedbackRefs,
          agentTaskRef: taskRef,
          workflowRunRef: run.runRef,
          ...(loaded.base ? { baseRevisionRef: loaded.base.document.reference } : {}),
          validationRef,
          status: "ready",
          ...(result.readyScopeIds ? { readyScopeIds: result.readyScopeIds } : {}),
          requestedAt: run.command.issuedAt,
          completedAt: task.state.updatedAt,
          recordedAt: now(),
        },
      });
      await recordState(run, "finalize", "completed", draftRef);
    },
  });
  const identityFor = (command: CompilationCommand): RunContext => {
    const gate = evaluateWorkflowEntryGate(command.payload);
    if (gate.kind !== "ready") throw new TypeError("RULE_COMPILATION_ENTRY_INVALID");
    const entryIdentity = workflowEntryIdentityFor({
      projectId: command.projectId,
      entryMode: command.payload.entryMode,
      frozenRefs: gate.frozenRefs,
      executionBatchId: command.commandId,
    });
    return {
      command,
      entryIdentity,
      ...workflowRunIdentityFor({
        projectId: command.projectId,
        entryMode: command.payload.entryMode,
        entryIdentity,
        graphVersion: command.payload.graphVersion,
      }),
    };
  };
  const graphConfig = (run: RunContext): LangGraphRunnableConfig => ({
    configurable: {
      thread_id: run.threadId,
      [RUN_CONTEXT]: run,
      [CHECKPOINT_RUNTIME_CONTEXT_KEY_V1]: {
        schemaVersion: "1",
        projectId: run.command.projectId,
        actorId: run.command.actorId,
        threadId: run.threadId,
        runRef: run.runRef,
        authorization: run.command.authorization,
        invocationId: run.invocationId ?? run.command.commandId,
      },
    },
  });
  const start = async (command: CompilationCommand) => {
    const run = identityFor(command);
    const checkpoint = await graph.getState(graphConfig(run));
    if (!checkpoint.values?.taskRef)
      await graph.invoke(
        {
          stage: "prepare",
          threadId: run.threadId,
          runRef: run.runRef,
          graphVersion: command.payload.graphVersion,
        },
        graphConfig(run),
      );
    return run.runRef;
  };
  const readState = (
    command: {
      projectId: string;
      actorId: string;
      commandId: string;
      authorization: AuthorizationContextV2;
    },
    runRef: WorkflowRunRefV1,
  ) =>
    options.registrationStore.readLatestRunState({
      projectId: command.projectId,
      actorId: command.actorId,
      runId: runRef.reference.entityId,
      invocationId: command.commandId,
      requestedAt: now(),
      authorization: command.authorization,
    });
  const restore = async (
    command:
      Parameters<WorkflowPortV1["resumeRun"]>[0] | Parameters<WorkflowPortV1["cancelRun"]>[0],
  ) => {
    const runRef = command.payload.workflowRunRef;
    const registered = await readState(command, runRef);
    if (!registered || registered.state.entryMode !== "project-rule-compilation")
      throw new TypeError("RULE_COMPILATION_RUN_UNAVAILABLE");
    const entry = await options.registrationStore.readRow({
      projectId: command.projectId,
      runId: runRef.reference.entityId,
      resultKind: "entry-snapshot",
      resultId: runRef.reference.entityId,
      resultVersionId: runRef.reference.versionId,
    });
    if (!entry?.artifactRef || entry.actorRef !== command.actorId)
      throw new TypeError("RULE_COMPILATION_ENTRY_UNAVAILABLE");
    const authorization = await options.authorize({
      projectId: command.projectId,
      actorId: command.actorId,
      requestId: `${command.commandId}:entry`,
      branch: "knowledge-modeling.governance-read",
      parent: command.authorization,
      runRef,
    });
    const original = StartWorkflowRunCommandV1Schema.parse(
      await options.readJson({
        ref: entry.artifactRef,
        projectId: command.projectId,
        requestId: `${command.commandId}:entry`,
        authorization,
        purposeCode: "knowledge-modeling.project-rule-entry",
      }),
    );
    if (
      original.payload.entryMode !== "project-rule-compilation" ||
      original.actorId !== command.actorId ||
      original.projectId !== command.projectId
    )
      throw new TypeError("RULE_COMPILATION_ENTRY_MISMATCH");
    const run = identityFor(original as CompilationCommand);
    if (!isDeepStrictEqual(run.runRef, runRef))
      throw new TypeError("RULE_COMPILATION_RUN_MISMATCH");
    const controlDigest = sha256CanonicalJson({
      kind: command.kind,
      projectId: command.projectId,
      actorId: command.actorId,
      commandId: command.commandId,
      idempotencyKey: command.idempotencyKey,
      issuedAt: command.issuedAt,
      payload: command.payload,
    });
    const terminalReplay =
      ["completed", "cancelled", "terminal-failure"].includes(registered.state.status) &&
      registered.row.commandId === command.commandId;
    if (terminalReplay && registered.row.requestDigest !== controlDigest)
      throw ModuleErrorV1Schema.parse({
        code: "IDEMPOTENCY_CONFLICT",
        category: "idempotency",
        retryable: false,
        idempotencyKey: command.idempotencyKey,
        priorCommandId: command.commandId,
        causalRunId: command.commandId,
        stageCode: "project-rule.run",
        occurredAt: now(),
      });
    if (!terminalReplay && registered.state.runVersionId !== command.payload.expectedStateVersion)
      throw ModuleErrorV1Schema.parse({
        code: "STALE_VERSION",
        category: "concurrency",
        retryable: false,
        targetRef: runRef,
        causalRunId: command.commandId,
        stageCode: "project-rule.run",
        occurredAt: now(),
      });
    return {
      run: {
        ...run,
        invocationId: command.commandId,
        controlDigest,
        controlIdempotencyKey: command.idempotencyKey,
        command: { ...run.command, authorization: command.authorization },
      },
      state: registered.state,
    };
  };
  const publicResult = async (
    command: CompilationCommand,
    runRef: WorkflowRunRefV1,
    existing: boolean,
  ) => {
    const registered = await readState(command, runRef);
    if (!registered) throw new TypeError("RULE_COMPILATION_RUN_UNAVAILABLE");
    if (registered.state.status === "waiting" && registered.state.lastWaitingRef)
      return {
        kind: "waiting" as const,
        workflowRunRef: runRef,
        waitStateVersion: registered.state.runVersionId,
        waiting: registered.state.lastWaitingRef,
      };
    if (registered.state.status === "terminal-failure" || registered.state.status === "cancelled")
      return {
        kind: "failed" as const,
        error: ModuleErrorV1Schema.parse({
          code: "BUSINESS_BLOCKED",
          category: "business-blocked",
          retryable: false,
          blockerKind: "compilation-task-failed",
          blockerRef: runRef,
          causalRunId: command.commandId,
          stageCode: "project-rule.run",
          occurredAt: now(),
        }),
      };
    if (registered.state.status !== "completed")
      throw new TypeError("RULE_COMPILATION_NOT_COMPLETED");
    return {
      kind: "succeeded" as const,
      result: {
        workflowRunRef: runRef,
        disposition: existing ? ("existing" as const) : ("created" as const),
      },
    };
  };
  const controlFailure = (error: unknown) => {
    const known = ModuleErrorV1Schema.safeParse(error);
    if (known.success) return { kind: "failed" as const, error: known.data };
    throw error;
  };
  const workflowPort: WorkflowPortV1 = {
    startRun: async (command) => {
      try {
        if (command.payload.entryMode !== "project-rule-compilation")
          throw new TypeError("RULE_COMPILATION_ENTRY_INVALID");
        const parsed = command as CompilationCommand;
        const run = identityFor(parsed);
        const existing = !!(await readState(command, run.runRef));
        return await publicResult(parsed, await start(parsed), existing);
      } catch (error) {
        return controlFailure(error);
      }
    },
    resumeRun: async (command) => {
      try {
        const { run, state } = await restore(command);
        if (["completed", "cancelled", "terminal-failure"].includes(state.status))
          return await publicResult(
            { ...run.command, commandId: command.commandId },
            run.runRef,
            true,
          );
        const cause = command.payload.resumeCause;
        const taskRef =
          cause.kind === "agent-task-completed"
            ? cause.agentTaskResultRef.agentTaskRef
            : cause.kind === "agent-task-failed"
              ? cause.agentTaskRef
              : undefined;
        if (
          state.status !== "waiting" ||
          state.lastWaitingRef?.kind !== "agent-task" ||
          !taskRef ||
          !isDeepStrictEqual(taskRef, state.lastWaitingRef.agentTaskRef)
        )
          throw new TypeError("RULE_COMPILATION_RESUME_MISMATCH");
        const settledTask = await options.tasks.getTask(state.lastWaitingRef.agentTaskRef);
        if (
          cause.kind === "agent-task-completed"
            ? settledTask?.state.status !== "completed" ||
              !isDeepStrictEqual(settledTask.state.resultRef, cause.agentTaskResultRef)
            : !settledTask || !["terminal-failure", "cancelled"].includes(settledTask.state.status)
        )
          throw new TypeError("RULE_COMPILATION_RESULT_MISMATCH");
        await graph.invoke(new Command({ resume: true }), graphConfig(run));
        return await publicResult(
          { ...run.command, commandId: command.commandId },
          run.runRef,
          true,
        );
      } catch (error) {
        return controlFailure(error);
      }
    },
    cancelRun: async (command) => {
      try {
        const { run, state } = await restore(command);
        if (state.status === "cancelled")
          return {
            kind: "succeeded",
            result: { workflowRunRef: run.runRef, disposition: "already-cancelled" },
          };
        if (state.status === "completed" || state.status === "terminal-failure")
          throw new TypeError("RULE_COMPILATION_RUN_TERMINAL");
        if (state.lastWaitingRef?.kind === "agent-task") {
          const requestId = `${command.commandId}:task-cancel`;
          const authorization = await authorize(run, requestId, "agent-task.cancel-task");
          const cancelled = await options.tasks.cancelTask({
            kind: "cancel-task",
            projectId: command.projectId,
            actorId: command.actorId,
            commandId: requestId,
            idempotencyKey: requestId,
            issuedAt: command.issuedAt,
            authorization,
            payload: {
              agentTaskRef: state.lastWaitingRef.agentTaskRef,
              reasonCode: command.payload.reasonCode,
            },
          });
          if (cancelled.kind !== "succeeded") throw cancelled;
        }
        await recordState(run, state.stage, "cancelled");
        return {
          kind: "succeeded",
          result: { workflowRunRef: run.runRef, disposition: "cancellation-recorded" },
        };
      } catch (error) {
        return controlFailure(error);
      }
    },
  };
  return {
    workflowPort,
    definition,
    graph,
    loadFrozenInput: async (
      task: AgentTaskSnapshotV1,
    ): Promise<ProjectRuleCompilationInputSnapshot> => (await loadTask(task)).frozen,
    loadModelContext: async (task: AgentTaskSnapshotV1) => {
      const loaded = await loadTask(task);
      if (!loaded.base || loaded.frozen.schemaVersion === "1") return { frozen: loaded.frozen };
      const takeWithin = <T>(items: readonly T[], maxBytes: number) => {
        let remaining = maxBytes;
        const retained: T[] = [];
        for (const item of items) {
          remaining -= Buffer.byteLength(JSON.stringify(item), "utf8") + 1;
          if (remaining < 0) break;
          retained.push(item);
        }
        return retained;
      };
      const { document, inventory } = loaded.base;
      const sources = takeWithin(
        loaded.manifest.sources.map(({ sourceId, kind }) => ({
          sourceId,
          kind,
        })),
        8192,
      );
      const feedback = await Promise.all(
        loaded.frozen.feedbackRefs.slice(0, 8).map((ref) =>
          options.readJson({
            ref,
            task,
            projectId: task.envelope.projectId,
            requestId: loaded.requestId,
            authorization: loaded.authorization,
            purposeCode: "knowledge-modeling.project-rule-feedback",
          }),
        ),
      );
      const clauses = takeWithin(inventory.clauses, 12288);
      const members = takeWithin(document.members, 20480);
      const evidenceRefs = new Map<string, FileEvidenceReferenceV2>();
      for (const clause of clauses) {
        for (const evidence of clause.evidence) {
          if (evidence.kind !== "file") continue;
          if (
            !loaded.manifest.sources.some(
              (source) =>
                source.kind !== "user-supplement" &&
                isDeepStrictEqual(source.originalRef, evidence.originalRef) &&
                isDeepStrictEqual(source.parseResultRef, evidence.parseResultRef),
            )
          )
            continue;
          evidenceRefs.set(canonicalJson(evidence), evidence);
          if (evidenceRefs.size >= 8) break;
        }
        if (evidenceRefs.size >= 8) break;
      }
      const evidence = [];
      if (options.readRevisionEvidence) {
        for (const ref of evidenceRefs.values()) {
          evidence.push(
            await options.readRevisionEvidence({ evidence: ref, task, index: evidence.length }),
          );
        }
      }
      return {
        frozen: loaded.frozen,
        revisionContext: {
          sources,
          scopes: loaded.manifest.scopes,
          members,
          clauses,
          coverage: takeWithin(document.coverage, 6144),
          issues: takeWithin(document.issues, 4096),
          feedback: takeWithin(feedback, 8192),
          evidence: takeWithin(evidence, 16384),
        },
      };
    },
    start,
    resume: async (command: CompilationCommand) => {
      const run = identityFor(command);
      await graph.invoke(new Command({ resume: true }), graphConfig(run));
      return run.runRef;
    },
  };
};
