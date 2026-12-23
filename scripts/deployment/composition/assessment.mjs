import { createHash } from "node:crypto";
import { generateRecommendationFor } from "./recommendation.mjs";
import { isDeepStrictEqual } from "node:util";
import {
  IdentificationInputSnapshotRefV1Schema,
  KNOWLEDGE_MODELING_ASSESSMENT_BASIS_REQUIRED_ACTIONS,
  WorkflowRunRefV1Schema,
  ProjectRuleExecutionBasisV1Schema,
} from "../../../packages/contracts/dist/ports/index.js";
import { identificationGraphReadInvocationIdV1 } from "../../../packages/adapters/dist/identification/graph/index.js";
import {
  canonicalJson,
  sha256CanonicalJson,
} from "../../../packages/core/dist/persistence/index.js";
import { ArtifactPutCommandV1Schema } from "../../../packages/core/dist/artifacts/index.js";
import {
  evaluateRuleRuntimeConstraints,
  prepareRuleRuntimeFactManifest,
  projectRuleScopeCoversSpace,
} from "../../../packages/core/dist/project-rules/index.js";
import { createDeploymentResponseModelStepV1 } from "./response-model-step.mjs";
import { checkDeploymentRuleFactSourcesV1 } from "./project-rules.mjs";
import {
  createDeploymentGovernedRuleRuntimeV2,
  artifactScopeFor,
  createDeploymentRuleTargetReaderV2,
} from "./identification.mjs";

import { createAssessmentGraphComposition } from "../../../apps/worker/dist/index.js";
import { createPostgresRiskAssessmentEngine } from "../../../packages/adapters/dist/risk-assessment/engine/index.js";
import { createAssessmentEntryContextReadPort } from "../../../packages/adapters/dist/engineering-data/context-source/index.js";
import { createDeploymentSiteContextReaderV1 } from "../../../packages/adapters/dist/deployment/index.js";
import {
  PostgresWarningAssessmentContextReader,
  createPostgresWarningLifecycleAdapter,
} from "../../../packages/adapters/dist/warning/index.js";
import {
  createPostgresRecommendationAdapter,
  createPostgresRecommendationContextReader,
} from "../../../packages/adapters/dist/recommendation/index.js";
import {
  createEffectForecastModelReaderV1,
  createPostgresResponseLifecycleAdapter,
  createPostgresResponseLifecycleContextReader,
  createProductionEffectForecastExecutorResolverV1,
} from "../../../packages/adapters/dist/response-lifecycle/index.js";
import { createPostgresCalibrationAdapter } from "../../../packages/adapters/dist/calibration/index.js";
import { PostgresAgentTaskAdapter } from "../../../packages/adapters/dist/agent-runtime/index.js";
import { agentTaskRefFor } from "../../../packages/core/dist/agent-runtime/index.js";
import { createAssessmentScoringTaskDefinition } from "../../../packages/core/dist/risk-assessment/engine/index.js";
import {
  createResponseRecommendationTaskDefinition,
  RECOMMENDATION_TASK_TYPE_V1,
  ResponseAgentPolicyV1Schema,
} from "../../../packages/core/dist/recommendation/index.js";
import {
  CALIBRATION_AGENT_TASK_TYPE_V1,
  CalibrationValidationPolicyV1Schema,
  createCalibrationSuggestionTaskDefinition,
} from "../../../packages/core/dist/calibration/index.js";
import { CALIBRATION_TARGET_DEFINITION_TYPES_V1 } from "../../../packages/core/dist/calibration/index.js";
import { failWarningLifecycle } from "../../../packages/core/dist/warning/index.js";
import { AssessmentBasisReleaseSetReadResultV1Schema } from "../../../packages/core/dist/scoring-rules/index.js";
import {
  AgentTaskRefV1Schema,
  AgentTaskResultRefV1Schema,
  AssessmentBasisReleaseSetRefV1Schema,
  CalibrationInputSnapshotRefV1Schema,
  CalibrationSuggestionRefV1Schema,
  ContentArtifactRefV1Schema,
  ModuleErrorV1Schema,
  DeviationRecordRefV1Schema,
  KnowledgeQueryResultRefV1Schema,
  KnowledgeReleaseRefV1Schema,
  RecommendationCandidateRefV1Schema,
  StartAgentTaskCommandV1Schema,
  WarningResponseTaskRefV1Schema,
} from "../../../packages/contracts/dist/ports/index.js";

const required = (value, name) => {
  if (value === undefined || value === null) {
    throw new TypeError(`DEPLOYMENT_ASSESSMENT_DEPENDENCY_MISSING:${name}`);
  }
  return value;
};

const requiredMethod = (value, name, method) => {
  required(value, name);
  if (typeof value[method] !== "function") {
    throw new TypeError(`DEPLOYMENT_ASSESSMENT_PORT_INVALID:${name}.${method}`);
  }
  return value;
};

const sameRef = (left, right) =>
  left?.entityId === right?.entityId && left?.versionId === right?.versionId;

/** C25冻结规则与原评分成员；C04预写在C25登记事务之前完成。 */
export const createProjectRuleReportBasisReaderV1 = ({
  assessment,
  identification,
  ruleStore,
  authorize,
}) => ({
  async read(input) {
    const bases = new Map();
    const visited = new Set();
    const blocked = (reason) => {
      throw ModuleErrorV1Schema.parse({
        code: "BUSINESS_BLOCKED",
        category: "business-blocked",
        retryable: false,
        stageCode: "projection.report-rule-basis",
        causalRunId: input.requestId,
        occurredAt: input.requestedAt,
        blockerKind: reason,
        blockerRef: input.factRef,
      });
    };
    const issue = (branch, invocationId) =>
      authorize({
        projectId: input.projectId,
        actorId: input.actorId,
        requestedAt: input.requestedAt,
        branch,
        invocationId,
        requestedSpatialScopeRefs: input.authorization.spatialScopeRefs,
        requestedSourceVersionRefs: [],
      });
    const add = (basis) => {
      const parsed = ProjectRuleExecutionBasisV1Schema.parse(basis);
      bases.set(canonicalJson(parsed), parsed);
      if (bases.size > 256) blocked("report-rule-basis-overflow");
    };
    const visit = async (ref) => {
      const key = canonicalJson(ref);
      if (visited.has(key)) return;
      visited.add(key);
      const requestId = `${input.requestId}:origin:${visited.size}`;
      if (ref.kind === "standardized-risk-record") {
        const authorization = await issue("risk-identification.record-read", requestId);
        const read = await identification.readers.riskIdentification.read({
          kind: "record-read",
          queryId: requestId,
          projectId: input.projectId,
          actorId: input.actorId,
          requestedAt: input.requestedAt,
          authorization,
          payload: { riskRecordRef: ref },
        });
        if (read.kind !== "succeeded") throw read.error;
        const origin = await identification.compositions.candidate.adapter.readRecordOrigin({
          projectId: input.projectId,
          riskRecordRef: ref,
        });
        if (!origin) blocked("report-identification-origin-missing");
        const inputSnapshotRef = IdentificationInputSnapshotRefV1Schema.parse(
          origin.inputSnapshotRef,
        );
        const identificationRunRef = WorkflowRunRefV1Schema.parse(origin.identificationRunRef);
        const contextId = identificationGraphReadInvocationIdV1({
          operation: "context-input",
          projectId: input.projectId,
          targetId: `${inputSnapshotRef.reference.entityId}@${inputSnapshotRef.reference.versionId}`,
        });
        const runId = identificationGraphReadInvocationIdV1({
          operation: "run-state",
          projectId: input.projectId,
          targetId: identificationRunRef.reference.entityId,
        });
        const basis = await identification.compositions.graph.adapter.readProjectRuleBasis({
          projectId: input.projectId,
          actorId: input.actorId,
          requestedAt: input.requestedAt,
          inputSnapshotRef,
          identificationRunRef,
          riskRecordRef: ref,
          authorization: await issue("risk-identification.run-read", contextId),
          runAuthorization: await issue("risk-identification.run-read", runId),
        });
        if (!basis) blocked("report-identification-basis-not-committed");
        add(basis);
      } else if (
        ref.kind === "risk-assessment-record" ||
        ref.kind === "assessment-input-snapshot"
      ) {
        const authorization = await issue("risk-assessment.read-input-snapshot", requestId);
        const origin = await assessment.riskAssessment.readProjectRuleReportBasis({
          ...input,
          requestId,
          authorization,
          factRef: ref,
        });
        add(origin.basis);
        if (origin.riskInput?.kind === "standardized-risk-record") await visit(origin.riskInput);
      } else if (ref.kind === "warning-record") {
        const authorization = await issue("warning-response.read", requestId);
        const read = await assessment.warning.read({
          kind: "read",
          queryId: requestId,
          projectId: input.projectId,
          actorId: input.actorId,
          requestedAt: input.requestedAt,
          authorization,
          payload: { operation: "warning-read", warningRecordRef: ref },
        });
        if (read.kind !== "succeeded") throw read.error;
        if (read.result.kind !== "warning-read") blocked("report-warning-origin-missing");
        await visit(read.result.assessmentRecordRef);
      } else if (ref.kind === "response-recommendation") {
        const refs = await assessment.recommendation.readRuleAssessmentRefs({
          ...input,
          invocationId: requestId,
          authorization: await issue("warning-response.read", requestId),
          responseRecommendationRef: ref,
        });
        if (!refs) blocked("report-recommendation-origin-missing");
        for (const upstream of refs) await visit(upstream);
      } else if (ref.kind === "deviation-record" || ref.kind === "calibration-suggestion") {
        const origin = await assessment.calibration.readProjectRuleBasis({
          ...input,
          invocationId: requestId,
          authorization: await issue("warning-response.read", requestId),
          factRef: ref,
        });
        if (!origin) blocked("report-calibration-origin-missing");
        if (origin.basis) add(origin.basis);
        await visit(origin.inputSnapshotRef);
      } else blocked("report-rule-origin-unsupported");
    };
    await visit(input.factRef);
    const result = [];
    for (const basis of bases.values()) {
      const requestId = `${input.requestId}:status:${result.length}`;
      result.push({
        basis,
        status: await ruleStore.readExecutionBasisStatus({
          ...input,
          requestId,
          basis,
          authorization: await issue("knowledge-modeling.governance-read", requestId),
        }),
      });
    }
    return result;
  },
});

export const createAssessmentGovernedInputProviderV1 = ({
  readRiskRecord,
  ruleStore,
  artifactStore,
  authorize,
  validateTarget,
  tasks,
  factRuntime,
  policies,
}) => {
  const runtime = () =>
    createDeploymentGovernedRuleRuntimeV2({ ruleStore, artifactStore, authorize, validateTarget });
  const requireRuleStore = (input) => {
    if (!ruleStore)
      throw ModuleErrorV1Schema.parse({
        code: "BUSINESS_BLOCKED",
        category: "business-blocked",
        retryable: false,
        stageCode: "risk-assessment.rules",
        causalRunId: input.requestId,
        occurredAt: input.requestedAt,
        blockerKind: "assessment-rule-runtime-not-ready",
        blockerRef: input.preparation.spatialScopeRef,
      });
  };
  const runtimeInput = (input) => ({
    ...input,
    snapshot: input.inputSnapshot,
    riskInput: input.preparation.riskInput,
    spatialScopeRefs: [input.preparation.spatialScopeRef],
    ...(input.execution.projectRuleSupplementRef
      ? { projectRuleSupplementRef: input.execution.projectRuleSupplementRef }
      : {}),
  });
  const factTask = async (input, reference = input.execution.ruleFactTaskRef) => {
    const task = reference && (await tasks?.getTask(reference));
    if (
      !task ||
      !isDeepStrictEqual(task.envelope.agentTaskRef, reference) ||
      !isDeepStrictEqual(task.state.agentTaskRef, reference) ||
      task.envelope.projectId !== input.projectId ||
      task.envelope.actorId !== input.inputSnapshot.createdBy ||
      task.envelope.taskType !== "rule-fact-extraction" ||
      !isDeepStrictEqual(task.envelope.parentRunRef, input.execution.runRef)
    )
      throw new TypeError("RULE_FACT_TASK_BINDING_MISMATCH");
    return task;
  };
  const selectedFacts = (task) =>
    task.state.status === "completed" && task.state.resultRef?.status === "completed"
      ? task.state.resultRef.incrementRef
      : task.state.status === "waiting-user-confirmation"
        ? task.execution?.partialResultRef
        : undefined;
  const readFacts = async (input, reference, accept = false) => {
    const task = await factTask(input);
    const runtime = factRuntime?.();
    if (!runtime?.ready) throw new TypeError("RULE_FACT_RUNTIME_UNAVAILABLE");
    const readerAuthorization = await authorize({
      projectId: input.projectId,
      actorId: input.actorId,
      invocationId: `${input.requestId}:fact-reader`,
      branch: "knowledge-modeling.governance-read",
      requestedAt: input.requestedAt,
      requestedSpatialScopeRefs: [input.preparation.spatialScopeRef],
      requestedSourceVersionRefs: [],
    });
    const reader = { actorId: input.actorId, authorization: readerAuthorization };
    const read = await runtime.facts[accept ? "readAcceptedFactSet" : "loadFactSet"](
      task,
      reference,
      reader,
    );
    if (
      !isDeepStrictEqual(read.manifest.inputSnapshotRef, input.inputSnapshotRef) ||
      !isDeepStrictEqual(read.manifest.projectRuleSnapshot, input.inputSnapshot.projectRuleSnapshot)
    )
      throw new TypeError("RULE_FACT_MANIFEST_BINDING_MISMATCH");
    if (!accept)
      await checkDeploymentRuleFactSourcesV1({
        runtime,
        task,
        reader,
        manifest: read.manifest,
        requirements: read.manifest.requirements,
        facts: read.factSet.facts,
      });
    return read;
  };
  return {
    async prepareFacts(input) {
      let agentTaskRef = input.execution.ruleFactTaskRef;
      if (!agentTaskRef) {
        const readId = `${input.requestId}:fact-rules`;
        const authorization = await authorize({
          projectId: input.projectId,
          actorId: input.actorId,
          invocationId: readId,
          branch: "knowledge-modeling.governance-read",
          requestedAt: input.requestedAt,
          requestedSpatialScopeRefs: [input.preparation.spatialScopeRef],
          requestedSourceVersionRefs: [],
        });
        const snapshot = input.inputSnapshot.projectRuleSnapshot;
        const members = await ruleStore.readRuntimeRules({
          projectId: input.projectId,
          requestId: readId,
          authorization,
          snapshot,
          subject: { kind: "risk-event", riskInput: input.preparation.riskInput },
          spatialScopeRefs: [input.preparation.spatialScopeRef],
        });
        const prepared = prepareRuleRuntimeFactManifest({
          projectId: input.projectId,
          inputSnapshotRef: input.inputSnapshotRef,
          projectRuleSnapshot: snapshot,
          members,
          createdBy: input.inputSnapshot.createdBy,
          createdAt: input.inputSnapshot.createdAt,
        });
        if (!prepared.manifest) return { kind: "not-required" };
        const policy = policies?.resolveProject(input.projectId).policies["rule-fact-extraction"];
        if (!policy || !factRuntime?.()?.ready || !tasks)
          throw ModuleErrorV1Schema.parse({
            code: "BUSINESS_BLOCKED",
            category: "business-blocked",
            retryable: false,
            stageCode: "risk-assessment.rules",
            causalRunId: input.requestId,
            occurredAt: input.requestedAt,
            blockerKind: "rule-fact-extraction-not-ready",
            blockerRef: input.inputSnapshotRef,
          });
        const identity = `assessment-rule-facts:${sha256CanonicalJson([input.inputSnapshotRef, input.execution.runRef])}`;
        const taskAuthorization = await authorize({
          projectId: input.projectId,
          actorId: input.actorId,
          invocationId: identity,
          branch: "agent-task.start-task",
          requestedAt: input.requestedAt,
          requestedSpatialScopeRefs: [input.preparation.spatialScopeRef],
          requestedSourceVersionRefs: [],
        });
        const bytes = Buffer.from(JSON.stringify(prepared.manifest));
        if (bytes.byteLength > 16 * 1024 * 1024)
          throw new RangeError("RULE_FACT_MANIFEST_TOO_LARGE");
        const manifest = await artifactStore.put(
          ArtifactPutCommandV1Schema.parse({
            schemaVersion: "1",
            commandId: `${identity}:manifest:${sha256CanonicalJson(taskAuthorization)}`,
            idempotencyKey: `${identity}:manifest:${sha256CanonicalJson(taskAuthorization)}`,
            artifactId: `${identity}:manifest`,
            projectId: input.projectId,
            actorId: input.actorId,
            issuedAt: input.inputSnapshot.createdAt,
            authorization: taskAuthorization,
            requiredAction: "manage-assistant-task",
            artifactKind: "content",
            purposeCode: "knowledge-modeling.rule-fact-manifest",
            mediaType: "application/json",
            parentArtifactRefs: snapshot.bindings.flatMap((binding) =>
              binding.contexts.map((context) => context.requiredManifestRef),
            ),
            evidenceReferences: [],
            additionalSpatialScopeRefs: [],
            additionalSourceAccessGrantRefs: [],
          }),
          (async function* () {
            yield bytes;
          })(),
        );
        const started = await tasks.startTask(
          StartAgentTaskCommandV1Schema.parse({
            kind: "start-task",
            commandId: identity,
            idempotencyKey: identity,
            projectId: input.projectId,
            actorId: input.actorId,
            issuedAt: input.inputSnapshot.createdAt,
            authorization: taskAuthorization,
            payload: {
              taskType: "rule-fact-extraction",
              triggerMode: "embedded",
              parentRunRef: input.execution.runRef,
              frozenInputRef: manifest.artifactRef,
              modelDeploymentRef: policy.budgetPolicy.modelDeploymentRef,
              promptTemplateRef: policy.budgetPolicy.promptTemplateRef,
              toolPolicyRef: policy.budgetPolicy.toolPolicyRef,
              budgetPolicyRef: policy.budgetPolicy.policyRef,
              incrementSchemaRef: policy.incrementSchemaRef,
              validationPolicyRef: policy.validationPolicyRef,
            },
          }),
        );
        if (started.kind !== "succeeded")
          throw started.kind === "failed"
            ? started.error
            : new TypeError("RULE_FACT_TASK_NOT_STARTED");
        agentTaskRef = started.result.agentTaskRef;
      }
      const task = await factTask(input, agentTaskRef);
      return {
        kind: "task",
        agentTaskRef,
        status:
          task.state.status === "completed"
            ? "completed"
            : ["terminal-failure", "cancelled"].includes(task.state.status)
              ? "failed"
              : "waiting",
        ...(task.state.status === "completed" ? { resultRef: task.state.resultRef } : {}),
        ...(selectedFacts(task) ? { factSetRef: selectedFacts(task) } : {}),
      };
    },
    async acceptFacts(input) {
      if (!isDeepStrictEqual(input.execution.ruleFactTaskRef, input.agentTaskRef))
        throw new TypeError("RULE_FACT_TASK_BINDING_MISMATCH");
      const task = await factTask(input, input.agentTaskRef);
      if (!isDeepStrictEqual(selectedFacts(task), input.factSetRef))
        throw new TypeError("RULE_FACT_RESULT_UNAVAILABLE");
      await readFacts(
        { ...input, execution: { ...input.execution, ruleFactTaskRef: input.agentTaskRef } },
        input.factSetRef,
        true,
      );
    },
    async prepare(input) {
      const blocked = (reasonCode) => ({ kind: "blocked", reasonCode });
      requireRuleStore(input);
      const authorization = await authorize({
        projectId: input.projectId,
        actorId: input.actorId,
        invocationId: input.requestId,
        branch: "knowledge-modeling.governance-read",
        requestedAt: input.requestedAt,
        requestedSpatialScopeRefs: [input.preparation.spatialScopeRef],
        requestedSourceVersionRefs: [],
      });
      const subject = { kind: "risk-event", riskInput: input.preparation.riskInput };
      let nodeId;
      if (subject.riskInput.kind === "standardized-risk-record") {
        const read = await readRiskRecord({
          projectId: input.projectId,
          actorId: input.actorId,
          requestedAt: input.requestedAt,
          queryId: input.requestId,
          riskRecordRef: subject.riskInput,
        });
        if (read.kind === "failed") throw read.error;
        if (
          read.kind !== "succeeded" ||
          !isDeepStrictEqual(read.result.riskRecordRef, subject.riskInput) ||
          !read.result.record.processNodeId
        )
          throw new TypeError("ASSESSMENT_RISK_RECORD_MISMATCH");
        nodeId = read.result.record.processNodeId;
      }
      const scopes = new Map();
      let afterDefinitionId;
      let scanned = 0;
      do {
        const page = await ruleStore.readPublishedDocuments({
          projectId: input.projectId,
          requestId: input.requestId,
          authorization,
          limit: 128,
          ...(afterDefinitionId ? { afterDefinitionId } : {}),
        });
        scanned += page.items.length;
        if (scanned > 10000) throw new RangeError("project rule definition limit");
        for (const publication of page.items)
          for (const scope of publication.document.availableScopes)
            if (
              projectRuleScopeCoversSpace(scope, input.preparation.spatialScopeRef) &&
              (!nodeId || scope.processNodeIds.includes(nodeId))
            ) {
              const previous = scopes.get(scope.scopeId);
              if (previous && !isDeepStrictEqual(previous, publication.releaseRef))
                return blocked("project-rule-selection-required");
              scopes.set(scope.scopeId, nodeId ? publication.releaseRef : undefined);
              if (scopes.size > 512) throw new RangeError("project rule runtime scope limit");
            }
        if (page.nextCursor && page.nextCursor === afterDefinitionId)
          throw new TypeError("PROJECT_RULE_CATALOG_CURSOR_STALLED");
        afterDefinitionId = page.nextCursor;
      } while (afterDefinitionId);
      if (!scopes.size) return blocked("project-rules-not-ready");
      const prepared = await ruleStore.prepareRuntimeSnapshot({
        projectId: input.projectId,
        requestId: input.requestId,
        authorization,
        projectRevisionRef: input.preparation.projectRevisionRef,
        observedAt: input.businessAt,
        scopes: [...scopes].map(([scopeId, releaseRef]) => ({
          scopeId,
          ...(releaseRef ? { releaseRef } : {}),
          contexts: [
            {
              subject,
              spatialScopeRef: input.preparation.spatialScopeRef,
              applicabilitySnapshotRef: input.preparation.applicabilityMetadataSnapshotRef,
              applicability: input.applicability.applicabilityMetadata,
            },
          ],
        })),
        resolveTargets: async ({ rule }) =>
          rule.target === subject.riskInput.reference.entityId ? [subject] : [],
        persistRequiredManifest: async (manifest) => {
          const commandId = `assessment-rule-required:${sha256CanonicalJson([input.requestId, manifest])}`;
          const written = await artifactStore.put(
            ArtifactPutCommandV1Schema.parse({
              schemaVersion: "1",
              commandId,
              idempotencyKey: commandId,
              artifactId: commandId,
              projectId: input.projectId,
              actorId: input.actorId,
              issuedAt: input.requestedAt,
              authorization,
              requiredAction: "read-project-business-facts",
              artifactKind: "content",
              purposeCode: "knowledge-modeling.project-rule-required-manifest",
              mediaType: "application/json",
              parentArtifactRefs: [manifest.documentRef],
              evidenceReferences: [],
              additionalSpatialScopeRefs: [
                artifactScopeFor(
                  authorization,
                  manifest.context.spatialScopeRef,
                  "rule-required-manifest",
                ),
              ],
              additionalSourceAccessGrantRefs: [],
            }),
            (async function* () {
              yield Buffer.from(JSON.stringify(manifest));
            })(),
          );
          return written.artifactRef;
        },
      });
      if (prepared.kind !== "prepared") return blocked(prepared.reasonCode);
      const members = await ruleStore.readRuntimeRules({
        projectId: input.projectId,
        requestId: input.requestId,
        authorization,
        snapshot: prepared.snapshot,
        subject,
        spatialScopeRefs: [input.preparation.spatialScopeRef],
      });
      const scoring = new Set(
        input.scoringMembers.map((member) =>
          canonicalJson([member.releaseRef, member.ruleVersion]),
        ),
      );
      for (const { rule } of members)
        if (
          (rule.purpose === "objective-scoring" || rule.purpose === "judgment-scoring") &&
          !scoring.has(canonicalJson([rule.scoringRuleReleaseRef, rule.scoringRuleMemberRef]))
        )
          return blocked("project-rule-scoring-basis-mismatch");
      return { kind: "prepared", snapshot: prepared.snapshot };
    },
    async inspect(input) {
      requireRuleStore(input);
      const snapshot = await runtime().resolveRuleSnapshot(runtimeInput(input));
      const authorization = await authorize({
        projectId: input.projectId,
        actorId: input.actorId,
        invocationId: input.requestId,
        branch: "knowledge-modeling.governance-read",
        requestedAt: input.requestedAt,
        requestedSpatialScopeRefs: [input.preparation.spatialScopeRef],
        requestedSourceVersionRefs: [],
      });
      const subject = { kind: "risk-event", riskInput: input.preparation.riskInput };
      const members = await ruleStore.readRuntimeRules({
        projectId: input.projectId,
        requestId: input.requestId,
        authorization,
        snapshot,
        subject,
        spatialScopeRefs: [input.preparation.spatialScopeRef],
      });
      const usedScopes = new Set(members.map((member) => member.scopeId));
      for (const binding of snapshot.bindings.filter((binding) =>
        usedScopes.has(binding.scopeId),
      )) {
        const sources = await ruleStore.checkRuntimeSources({
          projectId: input.projectId,
          requestId: input.requestId,
          authorization,
          releaseRef: binding.releaseRef,
          scopeId: binding.scopeId,
          phase: "in-flight",
        });
        if (!sources.ready)
          throw new TypeError(`PROJECT_RULE_SOURCE_INVALIDATED:${sources.reasonCode}`);
      }
      const facts = input.execution.ruleFactSetRef
        ? await readFacts(input, input.execution.ruleFactSetRef)
        : undefined;
      const bound = new Map(
        facts?.manifest.requirements.map((entry) => [
          canonicalJson([entry.ruleSetReleaseRef, entry.ruleRef, entry.context, entry.inputId]),
          entry.requirementId,
        ]) ?? [],
      );
      const available = new Set(facts?.factSet.facts.map((fact) => fact.requirementId) ?? []);
      if (
        members.some((member) =>
          member.rule.inputs.some(
            (declaration) =>
              !available.has(
                bound.get(
                  canonicalJson([
                    member.releaseRef,
                    { entityId: member.rule.ruleId, versionId: member.rule.versionId },
                    member.context,
                    declaration.inputId,
                  ]),
                ),
              ),
          ),
        )
      )
        return { ready: false, waitingForFacts: true };
      const constraints = evaluateRuleRuntimeConstraints({ members, ...(facts ?? {}) });
      if (constraints.some((result) => result.status === "pending"))
        return { ready: false, constraints };
      const readiness = await ruleStore.readRuntimeReadiness({
        projectId: input.projectId,
        requestId: input.requestId,
        authorization,
        snapshot,
        subject,
        spatialScopeRefs: [input.preparation.spatialScopeRef],
      });
      const checksReady =
        readiness.contexts.length > 0 && readiness.contexts.every((context) => context.ready);
      return {
        ...(checksReady ? { constraints } : {}),
        ready: checksReady && !constraints.some((result) => result.blocksCandidate),
      };
    },
    prepareSupplement: (input) => runtime().prepareSupplement(runtimeInput(input)),
    acceptSupplement: (input) => runtime().acceptSupplement(runtimeInput(input)),
  };
};

/**
 * 按调用方工程取精确登记策略；工程未登记即宿主装配缺陷，直接失败而不是伪造失败 DTO。
 */
const policiesOf = (projects, projectId) => {
  const project = projects.get(projectId);
  if (project === undefined) {
    throw new TypeError("DEPLOYMENT_ASSESSMENT_PROJECT_POLICY_MISSING");
  }
  return project.policies;
};

/** C25 十项运行策略：组合身份由批准目录分配，只按工程精确解析，不挑成员冒充。 */
export const createAssessmentRuntimePolicyProviderV1 = (projects) => ({
  readRuntimePolicySet: async (input) => ({
    kind: "succeeded",
    policySet: policiesOf(projects, input.authorization.projectId)["assessment-runtime"],
  }),
});

/** C26 预警运行策略：策略集身份无自有 ref，两项成员引用必须逐字匹配该工程登记。 */
export const createWarningRuntimePolicyProviderV1 = (projects) => ({
  read: async (input) => {
    const policies = policiesOf(projects, input.authorization.projectId)["warning-runtime"];
    if (policies === undefined)
      failWarningLifecycle("policy-unavailable", input.authorization.authorizationContextRef);
    if (
      (input.warningAggregationPolicyRef !== undefined &&
        !sameRef(input.warningAggregationPolicyRef, policies.warningAggregationPolicy.policyRef)) ||
      (input.notificationPolicyRef !== undefined &&
        !sameRef(input.notificationPolicyRef, policies.notificationPolicy.policyRef))
    ) {
      throw new TypeError("DEPLOYMENT_WARNING_RUNTIME_POLICY_MEMBER_MISMATCH");
    }
    return policies;
  },
});

/** C25 分段入口策略：只接受同工程绑定且由 C19 冻结依据集合证明的精确发布。 */
export const createDeploymentAssessmentGraphPoliciesV1 = ({
  projects,
  basis,
  configuration,
  authorizeDownstream,
}) => {
  requiredMethod(basis, "basis", "readAssessmentBasisReleaseSet");
  requiredMethod({ authorizeDownstream }, "authorizeDownstream", "authorizeDownstream");

  const resolveMember = async (input, actionType, releaseRef, allowedDefinitionTypes) => {
    const project = projects.get(input.projectId);
    if (
      project === undefined ||
      project.binding?.projectId !== input.projectId ||
      input.authorization?.projectId !== input.projectId ||
      typeof input.authorization?.actorId !== "string" ||
      !AssessmentBasisReleaseSetRefV1Schema.safeParse(input.basisReleaseSetRef).success ||
      !KnowledgeReleaseRefV1Schema.safeParse(releaseRef).success
    ) {
      return undefined;
    }

    const identity = createHash("sha256")
      .update(
        JSON.stringify([
          input.basisReleaseSetRef.kind,
          input.basisReleaseSetRef.reference.entityId,
          input.basisReleaseSetRef.reference.versionId,
          actionType,
          input.requiredAt,
          releaseRef,
          input.authorization.authorizationContextRef,
          input.authorization.decidedAt,
        ]),
      )
      .digest("hex");
    const requestId = `assessment-policy:${identity}`;
    const authorization = await authorizeDownstream({
      projectId: input.projectId,
      actorId: input.authorization.actorId,
      branch: "knowledge-modeling.assessment-basis",
      invocationId: requestId,
    });
    if (
      authorization?.projectId !== input.projectId ||
      authorization.actorId !== input.authorization.actorId ||
      !authorization.grantedActions?.includes(
        KNOWLEDGE_MODELING_ASSESSMENT_BASIS_REQUIRED_ACTIONS[0],
      )
    ) {
      return undefined;
    }

    if (actionType === "forecast-policy" && configuration !== undefined) {
      const result = await configuration.resolveConfigurationSet({
        requestId,
        idempotencyKey: requestId,
        projectId: input.projectId,
        actorId: authorization.actorId,
        requestedAt: authorization.decidedAt,
        authorization,
        requiredAt: input.requiredAt,
        asOfRecordedAt: authorization.decidedAt,
        purpose: "forecast",
      });
      if (result.kind !== "succeeded") return undefined;
      const member = result.configurationSet.members.find(
        (member) =>
          member.definitionType === "forecast-policy" &&
          sameRef(member.releaseRef.reference, releaseRef.reference),
      );
      return member === undefined ? undefined : { member, releaseRef };
    }
    const result = await basis.readAssessmentBasisReleaseSet({
      requestId,
      idempotencyKey: requestId,
      requestedAt: authorization.decidedAt ?? new Date().toISOString(),
      authorization,
      assessmentBasisReleaseSetRef: input.basisReleaseSetRef,
    });
    const parsed = AssessmentBasisReleaseSetReadResultV1Schema.safeParse(result);
    if (
      !parsed.success ||
      parsed.data.kind !== "succeeded" ||
      !sameRef(
        parsed.data.assessmentBasisReleaseSetRef.reference,
        input.basisReleaseSetRef.reference,
      )
    ) {
      return undefined;
    }

    const members = [
      ...parsed.data.configurationMembers,
      ...(actionType === "calibration-policy"
        ? parsed.data.scoringRuleMembers.map((member) => ({
            ...member,
            definitionType: "structured-scoring-rule",
          }))
        : []),
    ].filter((member) => sameRef(member.releaseRef.reference, releaseRef.reference));
    if (members.length !== 1 || !allowedDefinitionTypes.includes(members[0].definitionType)) {
      return undefined;
    }
    return { member: members[0], releaseRef };
  };

  return {
    async resolveForecastPolicy(input) {
      const project = projects.get(input.projectId);
      const releaseRef = project?.binding.forecastPolicyReleaseRef;
      const resolved = await resolveMember(input, "forecast-policy", releaseRef, [
        "forecast-policy",
      ]);
      return resolved === undefined
        ? { kind: "unavailable", reasonCode: "forecast-policy-unavailable" }
        : { kind: "resolved", forecastPolicyRef: resolved.member.releaseRef.reference };
    },
    async resolveCalibrationPolicy(input) {
      const project = projects.get(input.projectId);
      const releaseRef = project?.binding.calibrationTargetReleaseRef;
      const calibration = project?.policies.calibration;
      const agentPolicy = CalibrationValidationPolicyV1Schema.safeParse(calibration);
      if (!agentPolicy.success || agentPolicy.data.projectId !== input.projectId) {
        return { kind: "unavailable", reasonCode: "calibration-policy-unavailable" };
      }
      const resolved = await resolveMember(
        input,
        "calibration-policy",
        releaseRef,
        CALIBRATION_TARGET_DEFINITION_TYPES_V1,
      );
      return resolved === undefined
        ? { kind: "unavailable", reasonCode: "calibration-target-unavailable" }
        : {
            kind: "resolved",
            targetReleaseRef: resolved.releaseRef,
            calibrationValidationPolicyRef: agentPolicy.data.policyRef,
            agentPolicy: agentPolicy.data,
          };
    },
  };
};

/**
 * C28 措施发布读取：按请求给出的精确引用逐项经 C19 已发布配置成员 reader 确认。
 * 下游身份按 `knowledge-modeling.assessment-basis` 逐引用派生，重放同一请求得到同一签发。
 * 任一引用不可读、类型非 measure-library 或版本不匹配即整批拒绝，不返回部分结果。
 */
export const createDeploymentMeasureReleaseReaderV1 = ({ basis, authorizeDownstream }) => {
  requiredMethod(basis, "basis", "readPublishedConfigurationMember");
  requiredMethod({ authorizeDownstream }, "authorizeDownstream", "authorizeDownstream");

  return Object.freeze({
    async readPublishedMeasureReleases(input) {
      const { authorization, measureLibraryReleaseRefs } = input;
      const projectId = authorization?.projectId;
      if (
        typeof projectId !== "string" ||
        projectId.length === 0 ||
        typeof authorization.actorId !== "string" ||
        !Array.isArray(measureLibraryReleaseRefs) ||
        measureLibraryReleaseRefs.length === 0
      ) {
        return [];
      }

      const published = [];
      for (const releaseRef of measureLibraryReleaseRefs) {
        const requestId = `${input.requestId}:measure-release:${releaseRef.entityId}:${releaseRef.versionId}`;
        const context = await authorizeDownstream({
          projectId,
          actorId: authorization.actorId,
          branch: "knowledge-modeling.assessment-basis",
          invocationId: requestId,
        });
        if (
          context?.projectId !== projectId ||
          context.actorId !== authorization.actorId ||
          !context.grantedActions?.includes(KNOWLEDGE_MODELING_ASSESSMENT_BASIS_REQUIRED_ACTIONS[0])
        ) {
          return [];
        }
        // 正文已由 C19 reader 解析为 AssessmentConfigurationDocumentV1；此处只认措施库判别式。
        const member = await basis.readPublishedConfigurationMember({
          projectId,
          requestId,
          releaseRef,
          authorization: context,
        });
        if (member?.body?.definitionType !== "measure-library") {
          return [];
        }
        published.push(releaseRef);
      }
      return published;
    },
  });
};

/**
 * C27 处置策略：三项策略按请求给出的精确 ref 解析；现场正文只经部署注入的 C04 绑定读取。
 * 三类策略正文自带 policyRef，引用不符即非本工程批准正文。
 */
export const createRecommendationPolicyProviderV1 = (
  projects,
  siteContextReader,
  policyCatalog,
) => {
  const exact = (input, policyType, requestedRef) => {
    const policies = policiesOf(projects, input.authorization.projectId);
    const policy =
      policyCatalog === undefined
        ? policies[policyType]
        : policyCatalog.resolve({
            projectId: input.authorization.projectId,
            policyType,
            policyRef: requestedRef,
          });
    if (policy === undefined || !sameRef(requestedRef, policy.policyRef)) {
      throw new TypeError(`DEPLOYMENT_RECOMMENDATION_POLICY_REF_MISMATCH:${policyType}`);
    }
    return policy;
  };
  return {
    readGenerationPolicy: async (input) =>
      exact(input, "response-generation", input.generationPolicyRef),
    readValidationContext: async (input) => {
      const siteContext = await siteContextReader.read({
        requestId: `${input.requestId}:site-context`,
        requestedAt: input.requestedAt,
        authorization: input.authorization,
        siteContextRef: input.siteContextRef,
      });
      if (siteContext === undefined) {
        throw new TypeError("DEPLOYMENT_SITE_CONTEXT_UNAVAILABLE");
      }
      return {
        validationPolicy: exact(input, "response-validation", input.validationPolicyRef),
        siteContext,
      };
    },
    readAgentPolicy: async (input) => exact(input, "response-agent", input.agentPolicyRef),
  };
};

const requireTaskPorts = (tasks) => {
  requiredMethod(tasks, "tasks", "startTask");
  requiredMethod(tasks, "tasks", "getTask");
  return tasks;
};

const projectOf = (resolveProject, projectId) => {
  const project = resolveProject(projectId);
  if (project?.binding?.projectId !== projectId || project.policies === undefined) {
    throw new TypeError("DEPLOYMENT_AGENT_PROJECT_BINDING_MISSING");
  }
  return project;
};

const authorizationForTask = async (authorizeDownstream, input, sourceScope) => {
  const run = input.run;
  const authorization = await authorizeDownstream({
    projectId: run.projectId,
    actorId: run.actorId,
    branch: "agent-task.start-task",
    invocationId: input.actionId,
    requestedSpatialScopeRefs: run.authorization.spatialScopeRefs,
    ...sourceScope,
  });
  if (
    authorization?.projectId !== run.projectId ||
    authorization.actorId !== run.actorId ||
    !authorization.grantedActions?.includes("manage-assistant-task")
  ) {
    throw new TypeError("DEPLOYMENT_AGENT_TASK_AUTHORIZATION_INVALID");
  }
  return authorization;
};

const observeAgentTask = async ({ task, taskRef, input, taskType, policy, frozenInputRef }) => {
  if (task === undefined) return { kind: "waiting", agentTaskRef: taskRef };
  const envelope = task.envelope;
  if (
    envelope.projectId !== input.run.projectId ||
    envelope.actorId !== input.run.actorId ||
    envelope.agentTaskRef?.reference?.entityId !== taskRef.reference.entityId ||
    envelope.agentTaskRef?.reference?.versionId !== taskRef.reference.versionId ||
    envelope.taskType !== taskType ||
    envelope.commandId !== input.actionId ||
    envelope.idempotencyKey !== input.actionId ||
    envelope.parentRunRef?.reference?.entityId !== input.run.runRef.reference.entityId ||
    envelope.parentRunRef?.reference?.versionId !== input.run.runRef.reference.versionId ||
    !sameRef(envelope.modelDeploymentRef, policy.budgetPolicy.modelDeploymentRef) ||
    !sameRef(envelope.promptTemplateRef, policy.budgetPolicy.promptTemplateRef) ||
    !sameRef(envelope.toolPolicyRef, policy.toolPolicyRef) ||
    !sameRef(envelope.budgetPolicyRef, policy.budgetPolicy.policyRef) ||
    !sameRef(envelope.incrementSchemaRef, policy.incrementSchemaRef) ||
    !sameRef(envelope.validationPolicyRef, policy.validationPolicyRef) ||
    task.state.agentTaskRef?.reference?.entityId !== taskRef.reference.entityId ||
    task.state.agentTaskRef?.reference?.versionId !== taskRef.reference.versionId ||
    task.state.agentTaskRef?.taskType !== taskType ||
    task.state.agentTaskRef?.triggerMode !== "embedded" ||
    !sameRef(task.state.agentTaskRef?.modelDeploymentRef, policy.budgetPolicy.modelDeploymentRef) ||
    !sameRef(task.state.agentTaskRef?.promptTemplateRef, policy.budgetPolicy.promptTemplateRef) ||
    !sameRef(task.state.agentTaskRef?.toolPolicyRef, policy.toolPolicyRef) ||
    !sameRef(task.state.agentTaskRef?.budgetPolicyRef, policy.budgetPolicy.policyRef) ||
    !sameRef(task.state.agentTaskRef?.incrementSchemaRef, policy.incrementSchemaRef) ||
    !sameRef(task.state.agentTaskRef?.validationPolicyRef, policy.validationPolicyRef) ||
    (frozenInputRef !== undefined &&
      (envelope.frozenInputRef?.kind !== frozenInputRef.kind ||
        !sameRef(envelope.frozenInputRef?.reference, frozenInputRef.reference)))
  ) {
    return { kind: "failed", reasonCode: "agent-task-identity-mismatch" };
  }
  if (task.state.status === "terminal-failure") {
    return { kind: "failed", reasonCode: task.state.error?.code ?? "agent-task-terminal-failure" };
  }
  if (task.state.status === "cancelled") {
    return { kind: "failed", reasonCode: task.state.cancelReasonCode ?? "agent-task-cancelled" };
  }
  if (task.state.status !== "completed") return { kind: "waiting", agentTaskRef: taskRef };

  const parsedResult = AgentTaskResultRefV1Schema.safeParse(task.state.resultRef);
  if (!parsedResult.success) {
    return { kind: "failed", reasonCode: "agent-task-completed-result-invalid" };
  }
  const result = parsedResult.data;
  if (
    result.status !== "completed" ||
    result.agentTaskRef.reference.entityId !== taskRef.reference.entityId ||
    result.agentTaskRef.reference.versionId !== taskRef.reference.versionId ||
    result.agentTaskRef.taskType !== taskType ||
    result.agentTaskRef.triggerMode !== "embedded" ||
    !sameRef(result.agentTaskRef.modelDeploymentRef, policy.budgetPolicy.modelDeploymentRef) ||
    !sameRef(result.agentTaskRef.promptTemplateRef, policy.budgetPolicy.promptTemplateRef) ||
    !sameRef(result.agentTaskRef.toolPolicyRef, policy.toolPolicyRef) ||
    !sameRef(result.agentTaskRef.budgetPolicyRef, policy.budgetPolicy.policyRef) ||
    !sameRef(result.agentTaskRef.incrementSchemaRef, policy.incrementSchemaRef) ||
    !sameRef(result.agentTaskRef.validationPolicyRef, policy.validationPolicyRef)
  ) {
    return { kind: "failed", reasonCode: "agent-task-completed-result-mismatch" };
  }
  return { task, result };
};

export const createDeploymentRecommendationTaskAuthorizationV1 = (authorizeDownstream) => ({
  authorize({ task, purpose }) {
    const envelope = task.envelope;
    return authorizeDownstream({
      projectId: envelope.projectId,
      actorId: envelope.actorId,
      branch: "warning-response.create-candidate",
      invocationId: `${envelope.agentTaskRef.reference.entityId}:${purpose}`,
      requestedSpatialScopeRefs: envelope.authorization.spatialScopeRefs,
    });
  },
});

const startEmbeddedTask = async ({
  tasks,
  authorizeDownstream,
  input,
  policy,
  taskType,
  frozenInputRef,
  sourceScope,
}) => {
  const { run, actionId } = input;
  const command = StartAgentTaskCommandV1Schema.parse({
    kind: "start-task",
    commandId: actionId,
    idempotencyKey: actionId,
    projectId: run.projectId,
    actorId: run.actorId,
    issuedAt: run.issuedAt,
    authorization: await authorizationForTask(authorizeDownstream, input, sourceScope),
    payload: {
      taskType,
      triggerMode: "embedded",
      parentRunRef: run.runRef,
      frozenInputRef,
      modelDeploymentRef: policy.budgetPolicy.modelDeploymentRef,
      promptTemplateRef: policy.budgetPolicy.promptTemplateRef,
      toolPolicyRef: policy.toolPolicyRef,
      budgetPolicyRef: policy.budgetPolicy.policyRef,
      incrementSchemaRef: policy.incrementSchemaRef,
      validationPolicyRef: policy.validationPolicyRef,
    },
  });
  const taskRef = agentTaskRefFor(command);
  // 已登记任务按原身份观察终态：当前授权可以变化，重提原启动命令必然同键异载荷冲突。
  const registered = await tasks.getTask(taskRef);
  if (registered !== undefined) {
    const observed = await observeAgentTask({
      task: registered,
      taskRef,
      input,
      taskType,
      policy,
      frozenInputRef,
    });
    return observed.kind === undefined
      ? { kind: "completed", agentTaskRef: taskRef, agentTaskResultRef: observed.result }
      : observed;
  }
  const started = await tasks.startTask(command);
  if (started?.kind !== "succeeded" || started.result?.agentTaskRef === undefined) {
    return { kind: "failed", reasonCode: started?.error?.code ?? "agent-task-start-failed" };
  }
  const parsedTaskRef = AgentTaskRefV1Schema.safeParse(started.result.agentTaskRef);
  const expectedEntityId = `agent-task:${run.projectId}:${actionId}`;
  if (
    !parsedTaskRef.success ||
    parsedTaskRef.data.taskType !== taskType ||
    parsedTaskRef.data.triggerMode !== "embedded" ||
    parsedTaskRef.data.reference.entityId !== expectedEntityId ||
    parsedTaskRef.data.reference.versionId !== "1" ||
    !sameRef(parsedTaskRef.data.modelDeploymentRef, policy.budgetPolicy.modelDeploymentRef) ||
    !sameRef(parsedTaskRef.data.promptTemplateRef, policy.budgetPolicy.promptTemplateRef) ||
    !sameRef(parsedTaskRef.data.toolPolicyRef, policy.toolPolicyRef) ||
    !sameRef(parsedTaskRef.data.budgetPolicyRef, policy.budgetPolicy.policyRef) ||
    !sameRef(parsedTaskRef.data.incrementSchemaRef, policy.incrementSchemaRef) ||
    !sameRef(parsedTaskRef.data.validationPolicyRef, policy.validationPolicyRef)
  ) {
    return { kind: "failed", reasonCode: "agent-task-start-identity-mismatch" };
  }
  const observed = await observeAgentTask({
    task: await tasks.getTask(taskRef),
    taskRef,
    input,
    taskType,
    policy,
    frozenInputRef,
  });
  if (observed.kind !== undefined) return observed;
  return { kind: "completed", agentTaskRef: taskRef, agentTaskResultRef: observed.result };
};

const artifactSourceScope = (manifest, run) => ({
  requestedSpatialScopeRefs: [
    ...new Map(
      [...manifest.access.spatialScopeRefs, ...run.authorization.spatialScopeRefs].map((scope) => [
        scope.reference.entityId,
        scope,
      ]),
    ).values(),
  ],
  requestedSourceVersionRefs: [
    ...new Map(
      manifest.evidenceReferences
        .filter((evidence) => "sourceVersion" in evidence)
        .map(({ sourceVersion }) => [
          JSON.stringify([sourceVersion.entityId, sourceVersion.versionId]),
          { kind: "source-version", reference: sourceVersion },
        ]),
    ).values(),
  ],
  requestedSourceAccessGrantRefs: manifest.access.sourceAccessGrantRefs,
});

/** C27 C08 provider：只启动/读取同一 actionId 的真实任务，候选由终态结果引用给出。 */
export const createDeploymentRecommendationAgentV1 = ({
  tasks: taskPort,
  resolveProject,
  authorizeDownstream,
  siteBindings,
  siteContextReader,
  readCandidateSet,
  readArtifactManifest,
  policyCatalog,
}) => {
  const tasks = requireTaskPorts(taskPort);
  requiredMethod({ resolveProject }, "resolveProject", "resolveProject");
  requiredMethod({ authorizeDownstream }, "authorizeDownstream", "authorizeDownstream");
  required(siteBindings, "siteBindings");
  requiredMethod(siteContextReader, "siteContextReader", "read");
  if (!Array.isArray(siteBindings) || siteBindings.length > 256) {
    throw new TypeError("DEPLOYMENT_SITE_BINDINGS_INVALID");
  }

  return Object.freeze({
    async resolveSiteContextRef({ run, requiredAt }) {
      const bindings = siteBindings.filter(
        (binding) =>
          binding.projectId === run.projectId &&
          run.frozenRefs.some(
            (ref) => ref.kind === "content-artifact" && sameRef(ref.reference, binding.artifactRef),
          ),
      );
      const exact = [];
      for (const binding of bindings) {
        const requestId = `${run.runRef.reference.entityId}:site-context:${binding.siteContextRef.entityId}`;
        const authorization = await authorizeDownstream({
          projectId: run.projectId,
          actorId: run.actorId,
          branch: "warning-response.validate-and-record",
          invocationId: requestId,
          requestedSpatialScopeRefs: [run.spatialScopeRef],
        });
        const context = await siteContextReader.read({
          requestId,
          requestedAt: authorization.decidedAt,
          authorization,
          siteContextRef: binding.siteContextRef,
        });
        if (
          context?.projectId === run.projectId &&
          sameRef(context.siteContextRef, binding.siteContextRef) &&
          run.spatialScopeRef !== undefined &&
          sameRef(context.spatialScopeRef.reference, run.spatialScopeRef.reference) &&
          Date.parse(context.observedAt) <= Date.parse(requiredAt)
        ) {
          exact.push(binding.siteContextRef);
        }
      }
      return exact.length === 1 ? exact[0] : undefined;
    },
    async ensureTask(input) {
      if (
        !KnowledgeQueryResultRefV1Schema.safeParse(input.queryResultRef).success ||
        !WarningResponseTaskRefV1Schema.safeParse(input.warningResponseTaskRef).success
      ) {
        return { kind: "failed", reasonCode: "recommendation-agent-input-invalid" };
      }
      const project = projectOf(resolveProject, input.run.projectId);
      let policyRef = input.responseAgentPolicyRef;
      let generationRef = input.responseGenerationPolicyRef;
      let sourceScope;
      if (readCandidateSet !== undefined) {
        const authorization = await authorizeDownstream({
          projectId: input.run.projectId,
          actorId: input.run.actorId,
          branch: "warning-response.read",
          invocationId: `${input.actionId}:candidate-set`,
        });
        const frozen = await readCandidateSet({
          projectId: input.run.projectId,
          actorId: input.run.actorId,
          requestedAt: input.run.issuedAt,
          invocationId: `${input.actionId}:candidate-set`,
          authorization,
          knowledgeQueryResultRef: input.queryResultRef,
        });
        if (frozen.kind !== "succeeded")
          return { kind: "failed", reasonCode: "measure-candidates-unavailable" };
        policyRef = frozen.candidateSet.agentPolicyRef;
        generationRef = frozen.candidateSet.generationPolicyRef;
        const manifest = await readArtifactManifest(
          input.run.projectId,
          frozen.candidateSetArtifactRef,
        );
        if (manifest?.access.projectId !== input.run.projectId)
          return { kind: "failed", reasonCode: "measure-candidates-unavailable" };
        sourceScope = artifactSourceScope(manifest, input.run);
      }
      const policy = ResponseAgentPolicyV1Schema.parse(
        policyCatalog === undefined
          ? project.policies["response-agent"]
          : policyCatalog.resolve({
              projectId: input.run.projectId,
              policyType: "response-agent",
              policyRef,
            }),
      );
      if (
        policy.projectId !== input.run.projectId ||
        !sameRef(policy.policyRef, policyRef) ||
        (readCandidateSet === undefined &&
          !sameRef(project.policies["response-generation"]?.policyRef, generationRef))
      ) {
        return { kind: "failed", reasonCode: "recommendation-agent-policy-mismatch" };
      }
      const result = await startEmbeddedTask({
        tasks,
        authorizeDownstream,
        input,
        policy,
        taskType: RECOMMENDATION_TASK_TYPE_V1,
        frozenInputRef: input.queryResultRef,
        sourceScope,
      });
      if (result.kind !== "completed") return result;
      if (result.agentTaskResultRef.candidateRef === undefined) {
        return { kind: "failed", reasonCode: "recommendation-agent-result-candidate-missing" };
      }
      const candidateRef = RecommendationCandidateRefV1Schema.safeParse(
        result.agentTaskResultRef.candidateRef,
      );
      return candidateRef.success
        ? result
        : { kind: "failed", reasonCode: "recommendation-agent-result-candidate-invalid" };
    },
  });
};

/** C29 C08 provider：冻结输入及策略来自本次图调用，终态只由 C08 快照确认。 */
export const createDeploymentCalibrationAgentV1 = ({
  tasks: taskPort,
  resolveProject,
  authorizeDownstream,
  readArtifactManifest,
}) => {
  const tasks = requireTaskPorts(taskPort);
  requiredMethod({ resolveProject }, "resolveProject", "resolveProject");
  requiredMethod({ authorizeDownstream }, "authorizeDownstream", "authorizeDownstream");
  requiredMethod({ readArtifactManifest }, "readArtifactManifest", "readArtifactManifest");

  return Object.freeze({
    async canRecoverAuthorizationFailure({
      run,
      actionId,
      frozenInputRef,
      failedTaskRef,
      scopeRevisionFailure,
    }) {
      const task = await tasks.getTask(failedTaskRef);
      if (
        task?.state.status !== "terminal-failure" ||
        (scopeRevisionFailure
          ? task.state.error?.code !== "AGENT_INPUT_INVALID" ||
            task.state.error.stage !== "deployment.response-model.deviation-binding"
          : task.state.error?.code !== "AGENT_AUTHORIZATION_DENIED" ||
            task.state.error.stage !== "deployment-context") ||
        !isDeepStrictEqual(task.state.agentTaskRef, failedTaskRef) ||
        !isDeepStrictEqual(task.envelope.agentTaskRef, failedTaskRef) ||
        !isDeepStrictEqual(task.envelope.parentRunRef, run.runRef) ||
        !isDeepStrictEqual(task.envelope.frozenInputRef, frozenInputRef) ||
        task.envelope.commandId !== actionId ||
        task.envelope.projectId !== run.projectId ||
        task.envelope.actorId !== run.actorId
      ) {
        return false;
      }
      const manifest = await readArtifactManifest(run.projectId, frozenInputRef);
      if (
        manifest?.access.projectId !== run.projectId ||
        !isDeepStrictEqual(manifest.artifactRef, frozenInputRef) ||
        manifest.purposeCode !== "warning-response.calibration-input-snapshot"
      ) {
        return false;
      }
      const granted = new Set(
        run.authorization.spatialScopeRefs.map((scope) => scope.reference.entityId),
      );
      const original = new Set(
        task.envelope.frozenAuthorization.spatialScopeRefs.map((scope) => scope.reference.entityId),
      );
      const required = manifest.access.spatialScopeRefs.map((scope) => scope.reference.entityId);
      return (
        (scopeRevisionFailure || required.some((scopeId) => !original.has(scopeId))) &&
        [...original, ...required].every((scopeId) => granted.has(scopeId))
      );
    },
    async ensureTask(input) {
      if (
        !ContentArtifactRefV1Schema.safeParse(input.frozenInputRef).success ||
        !CalibrationInputSnapshotRefV1Schema.safeParse(input.inputSnapshotRef).success ||
        !DeviationRecordRefV1Schema.safeParse(input.deviationRecordRef).success
      ) {
        return { kind: "failed", reasonCode: "calibration-agent-input-invalid" };
      }
      const project = projectOf(resolveProject, input.run.projectId);
      const policy = CalibrationValidationPolicyV1Schema.parse(
        input.agentPolicy ?? project.policies.calibration,
      );
      if (
        policy.projectId !== input.run.projectId ||
        !sameRef(policy.policyRef, input.calibrationValidationPolicyRef)
      ) {
        return { kind: "failed", reasonCode: "calibration-agent-policy-mismatch" };
      }
      const manifest = await readArtifactManifest(input.run.projectId, input.frozenInputRef);
      if (
        manifest === undefined ||
        manifest.access.projectId !== input.run.projectId ||
        !sameRef(manifest.artifactRef.reference, input.frozenInputRef.reference) ||
        manifest.artifactRef.kind !== input.frozenInputRef.kind ||
        manifest.purposeCode !== "warning-response.calibration-input-snapshot" ||
        manifest.evidenceReferences.length === 0
      ) {
        return { kind: "failed", reasonCode: "calibration-agent-input-unavailable" };
      }
      const result = await startEmbeddedTask({
        tasks,
        authorizeDownstream,
        input,
        policy,
        taskType: CALIBRATION_AGENT_TASK_TYPE_V1,
        frozenInputRef: input.frozenInputRef,
        sourceScope: artifactSourceScope(manifest, input.run),
      });
      if (result.kind !== "completed") return result;
      if (result.agentTaskResultRef.candidateRef === undefined) {
        return { kind: "failed", reasonCode: "calibration-agent-result-candidate-missing" };
      }
      const candidateRef = CalibrationSuggestionRefV1Schema.safeParse(
        result.agentTaskResultRef.candidateRef,
      );
      return candidateRef.success
        ? result
        : { kind: "failed", reasonCode: "calibration-agent-result-candidate-missing" };
    },
  });
};

/**
 * C37 IP-05 的评估生产组合：C25 评估、C26 预警、C27 处置、C28 预测与 C29 校准。
 *
 * 本模块只装配已发布工厂与宿主注入的生产端口。全部策略按 `projectBindings` 的精确批准
 * 版本解析；缺项、错版本与跨工程引用一律失败关闭，不取最近版本、不退回 demo 常量。
 * 构造引用环只有 C27 任务定义回指 C27 适配器一处，用一次绑定解开。
 */
export const createDeploymentAssessmentV1 = (options) => {
  required(options, "options");
  const foundation = required(options.foundation, "foundation");
  const config = required(foundation.config, "foundation.config");
  const db = required(foundation.runtime?.db, "foundation.runtime.db");
  const transactionUnit = required(foundation.transactionUnit, "foundation.transactionUnit");
  const access = requiredMethod(foundation.access, "foundation.access", "verify");
  const authorizationScope = requiredMethod(
    foundation.authorizationScope,
    "foundation.authorizationScope",
    "runTask",
  );
  const persistArtifact = required(options.persistArtifact, "persistArtifact");
  const artifactStore = required(foundation.artifactStore, "foundation.artifactStore");
  requiredMethod(artifactStore, "foundation.artifactStore", "put");
  requiredMethod(artifactStore, "foundation.artifactStore", "open");
  const monitoringStore = requiredMethod(
    foundation.monitoringStore,
    "foundation.monitoringStore",
    "readSnapshot",
  );
  const engineeringData = requiredMethod(
    foundation.contextSource,
    "foundation.contextSource",
    "freeze",
  );
  const referenceGuard = required(foundation.referenceGuard, "foundation.referenceGuard");

  const resolveDeploymentPolicies = requiredMethod(
    options.resolveDeploymentPolicies,
    "resolveDeploymentPolicies",
    "resolveProject",
  );
  const registry = requiredMethod(options.registry, "registry", "register");
  const checkpointer = requiredMethod(options.checkpointer, "checkpointer", "getTuple");
  const basis = requiredMethod(options.basis, "basis", "readAssessmentBasisReleaseSet");
  const review = requiredMethod(options.review, "review", "verifyCalibrationSuggestionApproval");
  const workflowAdapter = required(options.workflowAdapter, "workflowAdapter");
  requiredMethod(
    workflowAdapter.entriesRead,
    "workflowAdapter.entriesRead",
    "readAssessmentEntriesForRecords",
  );
  requiredMethod(workflowAdapter.runRead, "workflowAdapter.runRead", "readAssessmentRun");
  const riskInputFacts = requiredMethod(
    options.riskInputFacts,
    "riskInputFacts",
    "readRiskInputFacts",
  );
  const identificationRead = requiredMethod(
    options.identificationRead,
    "identificationRead",
    "read",
  );
  const governance = requiredMethod(options.governance, "governance", "govern");
  const routeDecisions = requiredMethod(
    options.routeDecisions,
    "routeDecisions",
    "readRouteDecision",
  );
  // C26 的决定定位、决定关系分页与决定正文都用这三个 reader；缺任一即宿主装配缺陷。
  requiredMethod(routeDecisions, "routeDecisions", "readRouteDecisionByRef");
  requiredMethod(routeDecisions, "routeDecisions", "readRouteDecisionRefsForRecommendations");
  const taskAuthorization = requiredMethod(
    options.taskAuthorization,
    "taskAuthorization",
    "authorize",
  );
  const approval = requiredMethod(options.approval, "approval", "submit");
  requiredMethod(approval, "approval", "decide");
  requiredMethod(approval, "approval", "readSubmissionForRun");
  requiredMethod(approval, "approval", "readDecisionForWaiting");
  const measureReleaseReader = requiredMethod(
    options.measureReleaseReader,
    "measureReleaseReader",
    "readPublishedMeasureReleases",
  );
  const recommendationAgent = required(options.recommendationAgent, "recommendationAgent");
  requiredMethod(recommendationAgent, "recommendationAgent", "resolveSiteContextRef");
  requiredMethod(recommendationAgent, "recommendationAgent", "ensureTask");
  const calibrationAgent = required(options.calibrationAgent, "calibrationAgent");
  requiredMethod(calibrationAgent, "calibrationAgent", "ensureTask");
  const calibrationTaskPort = required(options.calibrationTaskPort, "calibrationTaskPort");
  requiredMethod(calibrationTaskPort, "calibrationTaskPort", "validateIncrement");
  requiredMethod(calibrationTaskPort, "calibrationTaskPort", "finalizeIncrement");
  const policies = required(options.policies, "policies");
  requiredMethod(policies, "policies", "resolveForecastPolicy");
  requiredMethod(policies, "policies", "resolveCalibrationPolicy");
  const authorizeDownstream = required(options.authorizeDownstream, "authorizeDownstream");
  const runtimeAuthorization = requiredMethod(
    options.runtimeAuthorization,
    "runtimeAuthorization",
    "verifyCurrent",
  );
  const siteBindings = required(options.siteBindings, "siteBindings");

  const projectBindings = required(config.projectBindings, "config.projectBindings");
  if (projectBindings.length === 0) {
    throw new TypeError("DEPLOYMENT_ASSESSMENT_PROJECT_BINDINGS_REQUIRED");
  }
  const projects = new Map();
  for (const binding of projectBindings) {
    if (projects.has(binding.projectId)) {
      throw new TypeError("DEPLOYMENT_ASSESSMENT_PROJECT_DUPLICATE");
    }
    const project = resolveDeploymentPolicies.resolveProject(binding.projectId);
    if (project.binding.projectId !== binding.projectId) {
      throw new TypeError("DEPLOYMENT_ASSESSMENT_POLICY_PROJECT_MISMATCH");
    }
    projects.set(binding.projectId, project);
  }
  // C27/C29 任务定义按同实例共享策略注册；跨工程定义正文不一致时由策略解析器先行拒绝。
  const responseAgentPolicy = [...projects.values()].find(
    (project) => project.policies["response-agent"] !== undefined,
  )?.policies["response-agent"];
  const calibrationPolicy = [...projects.values()].find(
    (project) => project.policies.calibration !== undefined,
  )?.policies.calibration;
  const scoringPolicy = [...projects.values()].find(
    (project) => project.policies["assessment-scoring"] !== undefined,
  )?.policies["assessment-scoring"];

  const siteContextReader = createDeploymentSiteContextReaderV1({
    artifactStore,
    bindings: siteBindings,
  });
  const agentTasks = new PostgresAgentTaskAdapter({
    db,
    registry,
    transactionUnit,
    artifactStore,
    referenceGuard,
    authorization: access,
    resolveWorkflowRelease: foundation.workflowGovernance?.resolveTaskRelease,
  });

  // C27 任务定义的增量端口回指 C27 适配器自身（C27 既是定义所有者也是确定性校验者），
  // 这里只延迟解析引用，不预造候选；绑定在推荐适配器构造后一次完成。
  const recommendationAdapterRef = { current: undefined };
  if (responseAgentPolicy !== undefined)
    registry.register(
      createResponseRecommendationTaskDefinition({
        policy: responseAgentPolicy,
        port: {
          validateIncrement: (input) =>
            authorizationScope.runTask(input.task, () =>
              recommendationAdapterRef.current.validateIncrement(input),
            ),
          finalizeIncrement: (input) =>
            authorizationScope.runTask(input.task, () =>
              recommendationAdapterRef.current.finalizeIncrement(input),
            ),
        },
      }),
    );
  if (calibrationPolicy !== undefined)
    registry.register(
      createCalibrationSuggestionTaskDefinition({
        policy: calibrationPolicy,
        port: {
          validateIncrement: (input) =>
            authorizationScope.runTask(input.task, () =>
              calibrationTaskPort.validateIncrement(input),
            ),
          finalizeIncrement: (input) =>
            authorizationScope.runTask(input.task, () =>
              calibrationTaskPort.finalizeIncrement(input),
            ),
        },
      }),
    );

  const readRiskRecord = async ({ projectId, actorId, requestedAt, queryId, riskRecordRef }) => {
    const requestId = `${queryId}:risk`;
    return identificationRead.read({
      kind: "record-read",
      projectId,
      actorId,
      requestedAt,
      queryId: requestId,
      authorization: await authorizeDownstream({
        projectId,
        actorId,
        branch: "risk-identification.record-read",
        invocationId: requestId,
      }),
      payload: { riskRecordRef },
    });
  };

  const riskAssessment = createPostgresRiskAssessmentEngine({
    governedInput: createAssessmentGovernedInputProviderV1({
      readRiskRecord,
      tasks: agentTasks,
      factRuntime: options.ruleFacts,
      policies: resolveDeploymentPolicies,
      ruleStore: options.projectRules?.store,
      artifactStore,
      authorize: authorizeDownstream,
      validateTarget: createDeploymentRuleTargetReaderV2({
        knowledgeReader: options.governance,
        authorize: authorizeDownstream,
        monitoringStore,
        riskInputFacts,
        contextSource: engineeringData,
      }),
    }),
    scoringPolicy: (projectId) => projects.get(projectId)?.policies["assessment-scoring"],
    scoringTasks: agentTasks,
    approval,
    runStart: options.runStart,
    db,
    transactionUnit,
    access,
    artifactStore,
    preparationContext: engineeringData,
    riskInputFacts,
    basisReader: basis,
    monitoring: monitoringStore,
    authorizeDownstream,
    entryContext: createAssessmentEntryContextReadPort(engineeringData),
    entryRunPolicy: (projectId) => {
      const project = projects.get(projectId);
      return project === undefined
        ? undefined
        : {
            graphVersion: project.binding.graphVersions.riskFlow,
            retryPolicyRef: project.binding.policyRefs.retry,
          };
    },
    configuration: options.configuration,
    runRead: workflowAdapter.runRead,
    ruleBasisRuns: workflowAdapter.registrationStore,
    entriesRead: workflowAdapter.entriesRead,
    recordCatalog: identificationRead,
  });

  if (scoringPolicy !== undefined)
    registry.register(
      createAssessmentScoringTaskDefinition({
        policy: scoringPolicy,
        port: {
          validateIncrement: (input) =>
            authorizationScope.runTask(input.task, () =>
              riskAssessment.validateScoringIncrement(input),
            ),
          finalizeIncrement: (input) =>
            authorizationScope.runTask(input.task, () =>
              riskAssessment.finalizeScoringIncrement(input),
            ),
        },
      }),
    );
  const scoringAgent = {
    async ensureTask(input) {
      const policy = projects.get(input.run.projectId)?.policies["assessment-scoring"];
      if (policy === undefined)
        return { kind: "failed", reasonCode: "assessment-scoring-policy-missing" };
      const authorization = await authorizeDownstream({
        projectId: input.run.projectId,
        actorId: input.run.actorId,
        branch: "risk-assessment.evaluate",
        invocationId: `${input.actionId}:context`,
        requestedSpatialScopeRefs: input.run.authorization.spatialScopeRefs,
      });
      await riskAssessment.readScoringContext(
        {
          projectId: input.run.projectId,
          actorId: input.run.actorId,
          commandId: `${input.actionId}:context`,
          issuedAt: input.run.issuedAt,
          authorization,
        },
        input.frozenInputRef,
      );
      const manifest = await foundation.readArtifactManifest(
        input.run.projectId,
        input.frozenInputRef,
      );
      if (manifest === undefined)
        return { kind: "failed", reasonCode: "assessment-scoring-source-missing" };
      return startEmbeddedTask({
        tasks: agentTasks,
        authorizeDownstream,
        input,
        policy,
        taskType: "assessment-scoring",
        frozenInputRef: input.frozenInputRef,
        sourceScope: {
          requestedSourceAccessGrantRefs: manifest.access.sourceAccessGrantRefs,
        },
      });
    },
    async readAccepted({ run, approvalSubmissionRef, candidateRef, contextRef }) {
      const proof = await options.approval.readDecisionForWaiting(
        run.projectId,
        approvalSubmissionRef,
        run.runRef,
      );
      if (!proof) return;
      const commandId = `${run.runRef.reference.entityId}:scoring:${approvalSubmissionRef.reference.entityId}`;
      const authorization = await authorizeDownstream({
        projectId: run.projectId,
        actorId: run.actorId,
        branch: "risk-assessment.submit-scoring",
        invocationId: commandId,
        requestedSpatialScopeRefs: run.authorization.spatialScopeRefs,
      });
      return riskAssessment.readAcceptedScoring(
        {
          projectId: run.projectId,
          actorId: run.actorId,
          commandId,
          issuedAt: run.issuedAt,
          authorization,
        },
        candidateRef,
        contextRef,
        proof,
      );
    },
  };

  const recommendation = createPostgresRecommendationAdapter({
    async readRiskMechanisms({ projectId, actorId, requestedAt, queryId, riskRecordRef }) {
      const read = await readRiskRecord({
        projectId,
        actorId,
        requestedAt,
        queryId,
        riskRecordRef,
      });
      if (read.kind !== "succeeded" || read.result.riskMechanismContext.kind !== "ready") return;
      return {
        releaseRef: read.result.riskMechanismContext.releaseRef,
        mechanismEntryIds: read.result.riskMechanismEntryIds,
      };
    },
    db,
    transactionUnit,
    access,
    artifactStore,
    reader: createPostgresRecommendationContextReader({
      db,
      artifactStore,
      basis,
      ruleBasis: riskAssessment,
      authorizeDownstream,
      configuration: options.configuration,
      runtimePolicies: (projectId) => {
        const all = policiesOf(projects, projectId);
        const policies = all["assessment-runtime"];
        if (
          all["response-generation"] === undefined ||
          all["response-validation"] === undefined ||
          all["response-agent"] === undefined
        )
          return undefined;
        return {
          generationPolicyRef: all["response-generation"].policyRef,
          validationPolicyRef: all["response-validation"].policyRef,
          agentPolicyRef: all["response-agent"].policyRef,
          reviewPolicyRef: policies.reviewPolicyRef,
        };
      },
    }),
    policies: createRecommendationPolicyProviderV1(
      projects,
      siteContextReader,
      resolveDeploymentPolicies.reader,
    ),
    agentTasks,
    approval,
    taskAuthorization,
  });
  recommendationAdapterRef.current = recommendation;

  const responseContext = createPostgresResponseLifecycleContextReader({
    db,
    access,
    artifactStore,
    basis,
    monitoring: monitoringStore,
    measureReleases: measureReleaseReader,
    authorizeDownstream,
    ...(options.configuration === undefined
      ? {}
      : {
          readStagePolicy: (input) => options.configuration.readPublishedConfigurationMember(input),
        }),
  });
  const responseLifecycle = createPostgresResponseLifecycleAdapter({
    db,
    transactionUnit,
    access,
    approval,
    reader: responseContext,
    // C28 预测策略正文只在运行期受权读取；宿主不预装第二份策略集合。
    forecastExecutors: createProductionEffectForecastExecutorResolverV1({
      models: createEffectForecastModelReaderV1({ artifactStore }),
      assessment: riskAssessment,
      authorizeDownstream,
    }),
  });

  const calibration = createPostgresCalibrationAdapter({
    db,
    transactionUnit,
    access,
    deviationFacts: responseLifecycle,
    inputSnapshots: riskAssessment,
    basis,
    artifactStore,
    agentResults: agentTasks,
    reviews: review,
    approval,
    governance: { govern: (command) => governance.govern(command) },
    authorizeDownstream,
  });

  const warning = createPostgresWarningLifecycleAdapter({
    feedbackArtifactCatalog: foundation.listFeedbackArtifacts,
    assessmentRead: riskAssessment,
    recordCatalog: identificationRead,
    spatialNameReader: (projectId, refs) => engineeringData.readSpatialNames(projectId, refs),
    db,
    transactionUnit,
    access,
    assessmentContext: new PostgresWarningAssessmentContextReader({ db }),
    runtimePolicies: createWarningRuntimePolicyProviderV1(projects),
    authorizeDownstream,
    recommendations: recommendation,
    routeDecisions,
    lifecycle: responseLifecycle,
    calibration,
  });

  const graph = createAssessmentGraphComposition({
    db,
    transactionUnit,
    artifactStore,
    authorization: access,
    runtimeAuthorization,
    freezeWorkflow: foundation.workflowGovernance?.freeze,
    checkpointer,
    engineeringData,
    basis,
    basisResolver: basis,
    runtimePolicies: createAssessmentRuntimePolicyProviderV1(projects),
    riskAssessment,
    scoringAgent,
    warning,
    recommendation,
    recommendationAgent,
    responseLifecycle,
    calibration,
    calibrationAgent,
    policies,
    authorizeDownstream,
  });

  const result = {
    modelStep: createDeploymentResponseModelStepV1({
      authorizationScope,
      access,
      recommendation,
      responseLifecycle,
      calibrationTaskPort,
      scoringTaskPort: riskAssessment,
      persistArtifact,
      inner: options.innerModelStep,
    }),
    compositions: {
      generateRecommendation: generateRecommendationFor({
        warning,
        recommendation,
        recommendationAgent,
        siteBindings,
        siteContextReader,
        authorizeDownstream,
      }),
      riskAssessment,
      warning,
      recommendation,
      responseLifecycle,
      calibration,
      graph,
    },
    api: {
      riskAssessment,
      warningResponse: warning,
      warningResponseRead: warning,
      calibrationGovernance: calibration,
    },
    readers: {
      riskAssessment,
      agentTasks,
      siteContext: siteContextReader,
      responseContext,
      warning: warning,
      calibration,
    },
    assertReady() {
      return result;
    },
  };
  return result;
};
