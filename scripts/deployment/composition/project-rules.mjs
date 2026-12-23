import { isDeepStrictEqual, TextDecoder, TextEncoder } from "node:util";
import { MaterialError } from "../../../packages/core/dist/materials/index.js";
import { AccessServiceError } from "../../../packages/core/dist/access/index.js";
import { randomUUID } from "node:crypto";
import {
  createProjectRuleCompilationComposition,
  createProjectRuleCompilationModelStep,
  createRuleFactExtractionCompositionV1,
} from "../../../apps/worker/dist/project-rules/index.js";
import { PostgresProjectRuleStoreV1 } from "../../../packages/adapters/dist/project-rules/index.js";
import { PostgresKnowledgeGovernanceAdapter } from "../../../packages/adapters/dist/knowledge-governance/index.js";
import { createDeploymentMaterialsV1 } from "./materials.mjs";
import {
  ArtifactPutCommandV1Schema,
  ArtifactReadRequestV1Schema,
} from "../../../packages/core/dist/artifacts/index.js";
import { ProjectRuleCompilationInputSnapshotSchema } from "../../../packages/contracts/dist/workflows/index.js";
import {
  StartAgentTaskCommandV1Schema,
  KNOWLEDGE_MODELING_ASSESSMENT_BASIS_REQUIRED_ACTIONS,
  ModuleErrorV1Schema,
  StartWorkflowRunCommandV1Schema,
  ContentArtifactRefV1Schema,
  SpatialScopeRefV1Schema,
} from "../../../packages/contracts/dist/ports/index.js";
import {
  RuleCompilationManifestV1Schema,
  RuleCompilationCommandV1Schema,
  RuleCompilationCommandResultV1Schema,
  RuleCompilationQueryV1Schema,
  RuleRuntimeFactSourceV1Schema,
  RuleRuntimeExecutionV1Schema,
} from "../../../packages/contracts/dist/project-rules/index.js";
import {
  mapStructuredDocumentContentBlocks,
  pageDocumentBlocks,
} from "../../../packages/adapters/dist/engineering-data/context-source/source-document-reader.js";
import { EvidenceReferenceV2Schema } from "../../../packages/contracts/dist/common/index.js";
import {
  canonicalJson,
  sha256CanonicalJson,
} from "../../../packages/core/dist/persistence/index.js";
import {
  ruleRuntimeFactSourceAllowed,
  selectProjectRuleRuntimeContexts,
  prepareRuleRuntimeFactManifest,
  evaluateRuleRuntimeConstraints,
} from "../../../packages/core/dist/project-rules/index.js";
import { IndicatorSystemDocumentV1Schema } from "../../../packages/core/dist/assessment-config/index.js";
import { createDeploymentRuleTargetReaderV2, readArtifactSourceGrants } from "./identification.mjs";
import { identificationGraphReadInvocationIdV1 } from "../../../packages/adapters/dist/identification/graph/index.js";

const readJsonHandle = async (handle) => {
  const chunks = [];
  let size = 0;
  void handle.completed.catch(() => undefined);
  for await (const chunk of handle.content) {
    size += chunk.byteLength;
    if (size > 16 * 1024 * 1024) throw new RangeError("PROJECT_RULE_ARTIFACT_TOO_LARGE");
    chunks.push(chunk);
  }
  await handle.completed;
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)));
};

/**
 * 历史清单没有逐范围快照时，只按原工程修订、空间范围和快照引用读取已登记
 * 适用性目录；不读取当前修订，也不接受其他范围的首个快照代替。
 */
const readExactApplicabilitySnapshotV1 = async ({
  contextSource,
  projectId,
  requestId,
  authorization,
  projectRevisionRef,
  spatialScopeRef,
  snapshotRef,
}) => {
  if (typeof contextSource?.readAssessmentEntryContext !== "function") return undefined;
  let cursor;
  for (let page = 0; page < 20; page += 1) {
    const result = await contextSource.readAssessmentEntryContext({
      queryId: `${requestId}:${page}`,
      projectId,
      actorId: authorization.actorId,
      requestedAt: authorization.decidedAt,
      authorization,
      kind: "read-assessment-entry-context",
      payload: {
        operation: "applicability-catalog",
        projectRevisionRef,
        spatialScopeRef,
        pageSize: 50,
        ...(cursor ? { cursor } : {}),
      },
    });
    if (result.kind !== "succeeded" || result.result.kind !== "applicability-catalog")
      return undefined;
    const match = result.result.items.find((item) =>
      isDeepStrictEqual(item.snapshotRef, snapshotRef),
    );
    if (match)
      return {
        spatialScopeRef,
        projectRevisionRef,
        snapshotRef: match.snapshotRef,
        applicabilityMetadata: match.metadata,
      };
    cursor = result.result.nextCursor;
    if (!cursor) return undefined;
  }
  return undefined;
};

const resolveRuleFactEvidence = async (projectId, item, materialStore) => {
  const parsed = EvidenceReferenceV2Schema.safeParse(item);
  if (parsed.success) return parsed.data;
  if (item.kind !== "file") throw new TypeError("RULE_FACT_SOURCE_REVIEW_REQUIRED");
  const original = await materialStore.readSourceOriginal(projectId, {
    kind: "source-version",
    reference: item.sourceVersion,
  });
  const result = await materialStore.readSegmentParse(projectId, item.locator.sourceSegmentId);
  if (
    !original ||
    result?.status !== "succeeded" ||
    !isDeepStrictEqual(result.originalRef, original.originalRef)
  )
    throw new TypeError("RULE_FACT_SOURCE_BINDING_UNAVAILABLE");
  const location = await materialStore.readLegacySegmentLocator(
    original.ownerScope,
    result.parseResultRef,
    item.locator.sourceSegmentId,
  );
  if (!location) throw new TypeError("RULE_FACT_SOURCE_LOCATION_UNAVAILABLE");
  return EvidenceReferenceV2Schema.parse({
    kind: "file",
    originalRef: original.originalRef,
    parseResultRef: result.parseResultRef,
    locator: { sourceSegmentId: item.locator.sourceSegmentId, location },
  });
};

export const createDeploymentRuleFactExtractionV1 = ({
  foundation,
  policies,
  registry,
  sources,
  now = () => new Date().toISOString(),
}) => {
  const selected = foundation.config.projectBindings.map(
    ({ projectId }) => policies.resolveProject(projectId).policies["rule-fact-extraction"],
  );
  const policy = selected.find((entry) => entry !== undefined);
  if (!policy) return { ready: false };
  if (selected.some((entry) => !isDeepStrictEqual(entry, policy)))
    throw new TypeError("DEPLOYMENT_SHARED_FACT_EXTRACTION_POLICY_MISMATCH");
  if (typeof sources !== "function")
    throw new TypeError("DEPLOYMENT_FACT_EXTRACTION_SOURCES_MISSING");
  const composition = createRuleFactExtractionCompositionV1({
    policy,
    artifacts: foundation.artifactStore,
    sources,
    now,
  });
  registry.register(composition.definition);
  return { ready: true, policy, ...composition, sources };
};

/** 消费已接纳值时复验当前来源资格，不重做人工决定或扩大冻结范围。 */
export const checkDeploymentRuleFactSourcesV1 = async ({
  runtime,
  task,
  manifest,
  requirements,
  facts,
  reader,
}) => {
  if (!facts.length) return;
  const ports = await runtime.sources(task, manifest, reader);
  const byId = new Map(requirements.map((entry) => [entry.requirementId, entry]));
  for (const fact of facts) {
    const selected =
      fact.source.kind === "human-statement"
        ? fact.source.evidence.map((evidence) => ({
            kind: evidence.kind === "file" ? "document-statement" : "registered-observation",
            evidence,
          }))
        : [fact.source];
    for (const source of selected) {
      const result = await ports.readSource({
        manifest,
        requirement: byId.get(fact.requirementId),
        source,
      });
      if (result.kind === "unavailable")
        throw new TypeError(`RULE_FACT_SOURCE_UNAVAILABLE:${result.code}`);
    }
  }
};

const ruleBindingSourceGrants = async (readManifest, projectId, bindings) => {
  const grants = await readArtifactSourceGrants(
    readManifest,
    projectId,
    bindings.flatMap((binding) => [
      binding.documentRef,
      ...binding.contexts.map((context) => context.requiredManifestRef),
    ]),
  );
  if (!grants) throw new TypeError("RULE_FACT_ARTIFACT_MISSING");
  return grants;
};

/** C24只从原输入建立一个任务；业务游标中的精确集合决定各工作项能否继续。 */
export const createDeploymentIdentificationRuleFactsV1 = ({
  foundation,
  policies,
  ruleStore,
  tasks,
  extraction,
  graphAdapter,
  authorize,
}) => {
  const issue = (
    input,
    branch,
    invocationId,
    spatialScopeRefs = input.authorization.spatialScopeRefs,
    requestedSourceAccessGrantRefs,
  ) =>
    authorize({
      projectId: input.projectId,
      actorId: input.actorId,
      branch,
      invocationId,
      requestedAt: input.requestedAt,
      requestedSpatialScopeRefs: spatialScopeRefs,
      requestedSourceVersionRefs: input.inputSnapshot.sourceVersionRefs,
      requestedSourceAccessGrantRefs,
    });
  const readMembers = async (input, workItem) => {
    const snapshot = input.inputSnapshot.projectRuleSnapshot;
    if (snapshot.schemaVersion !== "2") return [];
    const authorization = await issue(input, "knowledge-modeling.governance-read", input.requestId);
    const contexts = new Map();
    for (const binding of snapshot.bindings)
      for (const context of binding.contexts)
        if (
          !workItem ||
          (context.subject.nodeId === workItem.nodeId &&
            workItem.spatialScopeRefs.some((ref) =>
              isDeepStrictEqual(ref, context.spatialScopeRef),
            ))
        )
          contexts.set(canonicalJson([context.subject, context.spatialScopeRef]), context);
    const members = [];
    for (const context of contexts.values()) {
      if (
        context.subject.kind !== "process-node" ||
        !isDeepStrictEqual(
          context.subject.processModelReleaseRef,
          input.inputSnapshot.processModelReleaseRef,
        )
      )
        throw new TypeError("RULE_FACT_CONTEXT_MISMATCH");
      members.push(
        ...(await ruleStore.readRuntimeRules({
          projectId: input.projectId,
          requestId: input.requestId,
          authorization,
          snapshot,
          nodeId: context.subject.nodeId,
          subject: context.subject,
          spatialScopeRefs: [context.spatialScopeRef],
        })),
      );
      if (members.length > 10000) throw new RangeError("project rule runtime member limit");
    }
    return members;
  };
  const readFacts = async (input, reference, validate = false) => {
    const task = await tasks.getTask(input.agentTaskRef);
    if (
      !task ||
      !isDeepStrictEqual(task.envelope.agentTaskRef, input.agentTaskRef) ||
      !isDeepStrictEqual(task.state.agentTaskRef, input.agentTaskRef) ||
      task.envelope.projectId !== input.projectId ||
      task.envelope.actorId !== input.actorId ||
      !isDeepStrictEqual(task.envelope.parentRunRef, input.inputSnapshot.identificationRunRef)
    )
      throw new TypeError("RULE_FACT_TASK_BINDING_MISMATCH");
    const runtime = extraction();
    if (!runtime?.ready) throw new TypeError("RULE_FACT_RUNTIME_UNAVAILABLE");
    const read = await runtime.facts[validate ? "readAcceptedFactSet" : "loadFactSet"](
      task,
      reference,
    );
    if (
      !isDeepStrictEqual(read.manifest.inputSnapshotRef, input.inputSnapshotRef) ||
      !isDeepStrictEqual(read.manifest.projectRuleSnapshot, input.inputSnapshot.projectRuleSnapshot)
    )
      throw new TypeError("RULE_FACT_MANIFEST_BINDING_MISMATCH");
    return { ...read, task };
  };
  const loadExecution = async (input, currentSources = false) => {
    const members = await readMembers(input, input.workItem);
    let facts;
    if (input.ruleFactSetRef) {
      const authorization = await issue(
        input,
        "knowledge-modeling.governance-read",
        input.requestId,
      );
      const value = await readJsonHandle(
        await foundation.artifactStore.open({
          schemaVersion: "1",
          requestId: input.requestId,
          idempotencyKey: input.requestId,
          projectId: input.projectId,
          actorId: input.actorId,
          requestedAt: input.requestedAt,
          authorization,
          requiredAction: "read-project-business-facts",
          artifactRef: input.ruleFactSetRef,
          purposeCode: "knowledge-modeling.rule-runtime-facts",
        }),
      );
      facts = await readFacts({ ...input, agentTaskRef: value.agentTaskRef }, input.ruleFactSetRef);
    }
    const keys = new Set(
      members.map((member) =>
        canonicalJson([
          member.releaseRef,
          { entityId: member.rule.ruleId, versionId: member.rule.versionId },
          member.context,
        ]),
      ),
    );
    const requirements = (facts?.manifest.requirements ?? []).filter((entry) =>
      keys.has(canonicalJson([entry.ruleSetReleaseRef, entry.ruleRef, entry.context])),
    );
    const ids = new Set(requirements.map((entry) => entry.requirementId));
    const execution = RuleRuntimeExecutionV1Schema.parse({
      ...(facts ? { manifestRef: facts.manifestRef, factSetRef: input.ruleFactSetRef } : {}),
      requirements,
      facts: (facts?.factSet.facts ?? []).filter((entry) => ids.has(entry.requirementId)),
      constraints: evaluateRuleRuntimeConstraints({ members, ...(facts ?? {}) }),
    });
    const available = new Set(execution.facts.map((entry) => entry.requirementId));
    const byInput = new Map(
      requirements.map((entry) => [
        canonicalJson([entry.ruleSetReleaseRef, entry.ruleRef, entry.context, entry.inputId]),
        entry,
      ]),
    );
    const ready =
      members.every((member) =>
        member.rule.inputs.every((declaration) => {
          if (member.rule.purpose === "manual-check" && !declaration.runtimeBinding) return true;
          const requirement = byInput.get(
            canonicalJson([
              member.releaseRef,
              { entityId: member.rule.ruleId, versionId: member.rule.versionId },
              member.context,
              declaration.inputId,
            ]),
          );
          return requirement && available.has(requirement.requirementId);
        }),
      ) && !execution.constraints.some((entry) => entry.status === "pending");
    if (currentSources && facts && execution.facts.length) {
      await checkDeploymentRuleFactSourcesV1({
        runtime: extraction(),
        task: facts.task,
        manifest: facts.manifest,
        requirements,
        facts: execution.facts,
      });
    }
    return { execution, ready };
  };
  return {
    async readExecution(input) {
      const { execution, ready } = await loadExecution(input, true);
      if (!ready)
        throw ModuleErrorV1Schema.parse({
          code: "BUSINESS_BLOCKED",
          category: "business-blocked",
          retryable: false,
          stageCode: "risk-identification.context",
          occurredAt: input.requestedAt,
          causalRunId: input.requestId,
          blockerKind: "rule-fact-input-required",
          blockerRef: input.inputSnapshotRef,
        });
      return execution;
    },
    async prepare(input) {
      if (input.inputSnapshot.projectRuleSnapshot.schemaVersion !== "2") return undefined;
      const members = await readMembers(input);
      const prepared = prepareRuleRuntimeFactManifest({
        projectId: input.projectId,
        inputSnapshotRef: input.inputSnapshotRef,
        projectRuleSnapshot: input.inputSnapshot.projectRuleSnapshot,
        members,
        createdBy: input.inputSnapshot.createdBy,
        createdAt: input.inputSnapshot.createdAt,
      });
      if (!prepared.manifest) return undefined;
      const runtime = extraction();
      const policy = policies.resolveProject(input.projectId).policies["rule-fact-extraction"];
      if (!runtime?.ready || !policy)
        throw ModuleErrorV1Schema.parse({
          code: "BUSINESS_BLOCKED",
          category: "business-blocked",
          retryable: false,
          stageCode: "risk-identification.plan",
          occurredAt: input.requestedAt,
          causalRunId: input.requestId,
          blockerKind: "rule-fact-extraction-not-ready",
          blockerRef: input.inputSnapshotRef,
        });
      const parentInvocation = identificationGraphReadInvocationIdV1({
        operation: "result-row",
        projectId: input.projectId,
        targetId: `input-snapshot:${input.inputSnapshotRef.reference.entityId}:${input.inputSnapshotRef.reference.versionId}`,
      });
      const row = await graphAdapter().registrationStore.readRow({
        projectId: input.projectId,
        actorId: input.actorId,
        requestedAt: input.requestedAt,
        resultKind: "input-snapshot",
        resultId: input.inputSnapshotRef.reference.entityId,
        resultVersionId: input.inputSnapshotRef.reference.versionId,
        authorization: await issue(input, "risk-identification.plan", parentInvocation),
      });
      if (
        !row ||
        row.resultKind !== "input-snapshot" ||
        row.runId !== input.inputSnapshot.identificationRunRef.reference.entityId
      )
        throw new TypeError("RULE_FACT_INPUT_UNREGISTERED");
      const identity = `identification-rule-facts:${sha256CanonicalJson(input.inputSnapshotRef)}`;
      const ruleGrants = await ruleBindingSourceGrants(
        foundation.readArtifactManifest,
        input.projectId,
        input.inputSnapshot.projectRuleSnapshot.bindings,
      );
      const authorization = await issue(
        input,
        "agent-task.start-task",
        identity,
        undefined,
        ruleGrants,
      );
      if (
        ruleGrants.some(
          (ref) =>
            !authorization.sourceAccessGrantRefs.some((granted) => isDeepStrictEqual(granted, ref)),
        )
      )
        throw new MaterialError("AUTHORIZATION_DENIED");
      const manifestBytes = Buffer.from(JSON.stringify(prepared.manifest));
      if (manifestBytes.byteLength > 16 * 1024 * 1024)
        throw new RangeError("RULE_FACT_MANIFEST_TOO_LARGE");
      const manifest = await foundation.artifactStore.put(
        ArtifactPutCommandV1Schema.parse({
          schemaVersion: "1",
          commandId: `${identity}:manifest:${sha256CanonicalJson(authorization)}`,
          idempotencyKey: `${identity}:manifest:${sha256CanonicalJson(authorization)}`,
          artifactId: `${identity}:manifest`,
          projectId: input.projectId,
          actorId: input.actorId,
          issuedAt: input.inputSnapshot.createdAt,
          authorization,
          requiredAction: "manage-assistant-task",
          artifactKind: "content",
          purposeCode: "knowledge-modeling.rule-fact-manifest",
          mediaType: "application/json",
          parentArtifactRefs: [row.artifactRef],
          evidenceReferences: [],
          additionalSpatialScopeRefs: [],
          additionalSourceAccessGrantRefs: [],
        }),
        (async function* () {
          yield manifestBytes;
        })(),
      );
      const result = await tasks.startTask(
        StartAgentTaskCommandV1Schema.parse({
          kind: "start-task",
          commandId: identity,
          idempotencyKey: identity,
          projectId: input.projectId,
          actorId: input.actorId,
          issuedAt: input.inputSnapshot.createdAt,
          authorization,
          payload: {
            taskType: "rule-fact-extraction",
            triggerMode: "embedded",
            parentRunRef: input.inputSnapshot.identificationRunRef,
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
      if (result.kind !== "succeeded")
        throw result.kind === "failed" ? result.error : new TypeError("RULE_FACT_TASK_NOT_STARTED");
      return result.result.agentTaskRef;
    },
    async inspect(input) {
      return { ready: (await loadExecution(input)).ready };
    },
    async accept(input) {
      const task = await tasks.getTask(input.agentTaskRef);
      const result = task?.state.resultRef;
      const available =
        task?.state.status === "completed" &&
        result?.status === "completed" &&
        "incrementRef" in result
          ? result.incrementRef
          : task?.state.status === "waiting-user-confirmation"
            ? task.execution?.partialResultRef
            : undefined;
      if (!isDeepStrictEqual(available, input.factSetRef))
        throw new TypeError("RULE_FACT_RESULT_UNAVAILABLE");
      await readFacts(input, input.factSetRef, true);
    },
  };
};

/** 原输入及C15保留结果决定来源，不接受调用者自报的资料集合。 */
export const createDeploymentIdentificationRuleFactSourcesV1 =
  ({
    inputSnapshots,
    readArtifactManifest,
    preparationReader,
    cleaningStore,
    ruleStore,
    materials,
    monitoringStore,
    authorize,
    now = () => new Date().toISOString(),
  }) =>
  async (task, manifest) => {
    const envelope = task.envelope ?? task;
    const { projectId, actorId } = envelope;
    if (
      manifest.projectId !== projectId ||
      manifest.inputSnapshotRef.kind !== "identification-input-snapshot"
    )
      throw new TypeError("RULE_FACT_PARENT_INPUT_MISMATCH");
    const requestId = `${envelope.commandId}:fact-scope:${randomUUID()}`;
    const authorizeRead = (branch, invocationId, scopes = [], requestedSourceAccessGrantRefs) =>
      authorize({
        projectId,
        actorId,
        branch,
        invocationId,
        requestedAt: now(),
        requestedSpatialScopeRefs: scopes,
        requestedSourceVersionRefs: [],
        requestedSourceAccessGrantRefs,
      });
    const invocationId = identificationGraphReadInvocationIdV1({
      operation: "context-input",
      projectId,
      targetId: `${manifest.inputSnapshotRef.reference.entityId}@${manifest.inputSnapshotRef.reference.versionId}`,
    });
    const inputSnapshot = await inputSnapshots.readInputSnapshotBody({
      projectId,
      actorId,
      inputSnapshotRef: manifest.inputSnapshotRef,
      requestedAt: now(),
      authorization: await authorizeRead("risk-identification.plan", invocationId),
    });
    if (
      inputSnapshot?.schemaVersion !== "2" ||
      (envelope.parentRunRef &&
        !isDeepStrictEqual(inputSnapshot.identificationRunRef, envelope.parentRunRef)) ||
      !isDeepStrictEqual(inputSnapshot.projectRuleSnapshot, manifest.projectRuleSnapshot)
    )
      throw new TypeError("RULE_FACT_PARENT_INPUT_MISMATCH");
    const request = {
      projectId,
      actorId,
      preparationSnapshotRef: inputSnapshot.preparationSnapshotRef,
      requestId,
      requestedAt: now(),
    };
    const preparation = inputSnapshot.unit
      ? await cleaningStore.readUnitFactPreparation({
          ...request,
          authorization: await authorizeRead("engineering-data.evidence-access", requestId, [
            inputSnapshot.unit.businessSpatialScopeRef,
          ]),
        })
      : await preparationReader.readExactPreparation({
          ...request,
          ...(envelope.agentTaskRef ? { taskRef: envelope.agentTaskRef } : {}),
        });
    if (preparation.kind !== "ok") throw preparation.error;
    if (!isDeepStrictEqual(inputSnapshot.unit, preparation.snapshot.unitSelection?.unit))
      throw new TypeError("RULE_FACT_PARENT_INPUT_MISMATCH");
    const evidence = new Map();
    let evidenceBytes = 0;
    const addEvidence = (item) => {
      const parsed = EvidenceReferenceV2Schema.parse(item);
      const key = canonicalJson(parsed);
      if (evidence.has(key)) return;
      evidenceBytes += Buffer.byteLength(key);
      if (evidenceBytes > 16 * 1024 * 1024)
        throw new RangeError("RULE_FACT_SOURCE_SCOPE_TOO_LARGE");
      evidence.set(key, parsed);
    };
    const retainedInputs = new Map(
      preparation.result.inputs
        .filter((item) => item.sourceVersionRef)
        .map((item) => [canonicalJson(item.sourceVersionRef), item]),
    );
    for (const [index, sourceVersionRef] of preparation.snapshot.sourceVersionRefs.entries()) {
      const retained =
        retainedInputs.get(canonicalJson(sourceVersionRef))?.retainedSegmentIds ?? [];
      if (!retained.length) continue;
      const original = await materials.store.readSourceOriginal(projectId, sourceVersionRef);
      const parse = await materials.store.readSegmentParse(projectId, retained[0]);
      if (
        !original ||
        parse?.status !== "succeeded" ||
        !isDeepStrictEqual(parse.originalRef, original.originalRef) ||
        !isDeepStrictEqual(
          parse.segmentSetRef,
          preparation.snapshot.includedSourceSegmentSetRefs[index].reference,
        )
      )
        throw new TypeError("RULE_FACT_PREPARATION_PARSE_MISMATCH");
      const { document } = await materials.artifacts.readParsedDocument({
        principal: { actorId },
        invocationId: `${requestId}:document:${index}`,
        originalRef: original.originalRef,
        parseResultRef: parse.parseResultRef,
      });
      const segments =
        document.schemaVersion === "2"
          ? new Map(
              document.sourceSegments.map((segment) => [segment.sourceSegmentId, segment.locator]),
            )
          : undefined;
      for (const sourceSegmentId of retained) {
        const location = segments
          ? segments.get(sourceSegmentId)
          : await materials.store.readLegacySegmentLocator(
              original.ownerScope,
              parse.parseResultRef,
              sourceSegmentId,
            );
        if (!location) throw new TypeError("RULE_FACT_PREPARATION_SEGMENT_MISSING");
        addEvidence({
          kind: "file",
          originalRef: original.originalRef,
          parseResultRef: parse.parseResultRef,
          locator: { sourceSegmentId, location },
        });
      }
    }
    const monitoringSnapshotRefs = preparation.snapshot.monitoringSnapshotRef
      ? [preparation.snapshot.monitoringSnapshotRef]
      : [];
    const monitoringSelections = monitoringSnapshotRefs.map((monitoringSnapshotRef) => {
      const selected = preparation.result.inputs.filter((item) =>
        isDeepStrictEqual(item.monitoringSnapshotRef, monitoringSnapshotRef),
      );
      if (selected.length !== 1) throw new TypeError("RULE_FACT_MONITORING_SELECTION_MISSING");
      return { monitoringSnapshotRef, sampleVersionRefs: selected[0].retainedSampleVersionRefs };
    });
    const ruleContexts = new Map();
    const readInput = async (requirement) => {
      const subject = requirement.context.subject;
      if (subject.kind !== "process-node") return undefined;
      const key = canonicalJson([subject, requirement.context.spatialScopeRef]);
      if (!ruleContexts.has(key)) {
        const id = `${requestId}:rules:${ruleContexts.size}`;
        ruleContexts.set(
          key,
          ruleBindingSourceGrants(
            readArtifactManifest,
            projectId,
            selectProjectRuleRuntimeContexts(manifest.projectRuleSnapshot, subject, [
              requirement.context.spatialScopeRef,
            ]),
          )
            .then((grants) =>
              authorizeRead(
                "knowledge-modeling.governance-read",
                id,
                [requirement.context.spatialScopeRef],
                grants,
              ),
            )
            .then((authorization) =>
              ruleStore.readRuntimeRules({
                projectId,
                requestId: id,
                snapshot: manifest.projectRuleSnapshot,
                subject,
                nodeId: subject.nodeId,
                spatialScopeRefs: [requirement.context.spatialScopeRef],
                authorization,
              }),
            ),
        );
      }
      const rules = (await ruleContexts.get(key)).filter(
        (member) =>
          isDeepStrictEqual(member.releaseRef, requirement.ruleSetReleaseRef) &&
          member.rule.ruleId === requirement.ruleRef.entityId &&
          member.rule.versionId === requirement.ruleRef.versionId &&
          isDeepStrictEqual(member.context, requirement.context),
      );
      if (rules.length !== 1) return undefined;
      return rules[0].rule.inputs.find((item) => item.inputId === requirement.inputId);
    };
    return createDeploymentRuleFactSourceReaderV1({
      principal: envelope,
      readInput,
      materialStore: materials.store,
      materialReader: materials.reader,
      materialArtifacts: materials.artifacts,
      monitoringStore,
      authorize,
      now,
      frozen: {
        projectId,
        inputSnapshotRef: manifest.inputSnapshotRef,
        evidenceReferences: [...evidence.values()],
        monitoringSnapshotRefs,
        monitoringSelections,
        spatialScopeRefs: preparation.snapshot.spatialScopeRefs,
      },
    });
  };

/** RA来源只从自身C25输入和C11准备读取，不借用RI资料集合。 */
export const createDeploymentAssessmentRuleFactSourcesV1 =
  ({
    assessment,
    ruleStore,
    materials,
    monitoringStore,
    authorize,
    now = () => new Date().toISOString(),
  }) =>
  async (task, manifest, reader) => {
    const envelope = task.envelope ?? task;
    if (
      manifest.inputSnapshotRef.kind !== "assessment-input-snapshot" ||
      manifest.projectId !== envelope.projectId
    )
      throw new TypeError("RULE_FACT_PARENT_INPUT_MISMATCH");
    const projectId = envelope.projectId;
    const actorId = reader?.actorId ?? envelope.actorId;
    const requestId = `${envelope.commandId}:assessment-fact-source:${randomUUID()}`;
    const authorization = await authorize({
      projectId,
      actorId,
      invocationId: requestId,
      branch: reader ? "risk-assessment.read-input-snapshot" : "risk-assessment.evaluate",
      requestedSpatialScopeRefs: envelope.frozenAuthorization.spatialScopeRefs,
      requestedSourceVersionRefs: [],
      requestedAt: now(),
    });
    const read = reader
      ? await assessment().readProjectRuleInput({
          projectId,
          actorId,
          requestId,
          requestedAt: now(),
          authorization,
          inputSnapshotRef: manifest.inputSnapshotRef,
        })
      : await assessment().readRuleInput(
          {
            kind: "evaluate",
            commandId: requestId,
            idempotencyKey: requestId,
            projectId,
            actorId,
            issuedAt: authorization.decidedAt,
            authorization,
            payload: { assessmentInputSnapshotRef: manifest.inputSnapshotRef },
          },
          { ...(envelope.parentRunRef ? { runRef: envelope.parentRunRef } : {}) },
        );
    if (
      !read ||
      !isDeepStrictEqual(read.inputSnapshot.projectRuleSnapshot, manifest.projectRuleSnapshot)
    )
      throw new TypeError("RULE_FACT_PARENT_INPUT_MISMATCH");
    const evidence = new Map();
    for (const item of read.preparation.sourceEvidenceReferences) {
      const resolved = await resolveRuleFactEvidence(projectId, item, materials.store);
      evidence.set(canonicalJson(resolved), resolved);
      if (evidence.size > 10000) throw new RangeError("RULE_FACT_SOURCE_SCOPE_TOO_LARGE");
    }
    const contexts = new Map();
    const readInput = async (requirement) => {
      if (
        requirement.context.subject.kind !== "risk-event" ||
        !isDeepStrictEqual(requirement.context.subject.riskInput, read.preparation.riskInput) ||
        !isDeepStrictEqual(requirement.context.spatialScopeRef, read.preparation.spatialScopeRef)
      )
        return undefined;
      const key = canonicalJson(requirement.context);
      if (!contexts.has(key)) {
        const id = `${requestId}:rules:${contexts.size}`;
        contexts.set(
          key,
          authorize({
            projectId,
            actorId,
            invocationId: id,
            branch: "knowledge-modeling.governance-read",
            requestedSpatialScopeRefs: [read.preparation.spatialScopeRef],
            requestedSourceVersionRefs: [],
            requestedAt: now(),
          }).then((authorization) =>
            ruleStore.readRuntimeRules({
              projectId,
              requestId: id,
              authorization,
              snapshot: manifest.projectRuleSnapshot,
              subject: requirement.context.subject,
              spatialScopeRefs: [read.preparation.spatialScopeRef],
            }),
          ),
        );
      }
      const members = (await contexts.get(key)).filter(
        (member) =>
          isDeepStrictEqual(member.releaseRef, requirement.ruleSetReleaseRef) &&
          member.rule.ruleId === requirement.ruleRef.entityId &&
          member.rule.versionId === requirement.ruleRef.versionId &&
          isDeepStrictEqual(member.context, requirement.context),
      );
      return members.length === 1
        ? members[0].rule.inputs.find((item) => item.inputId === requirement.inputId)
        : undefined;
    };
    return createDeploymentRuleFactSourceReaderV1({
      principal: { ...envelope, actorId },
      readInput,
      materialStore: materials.store,
      materialReader: materials.reader,
      materialArtifacts: materials.artifacts,
      monitoringStore,
      authorize,
      now,
      frozen: {
        projectId,
        inputSnapshotRef: manifest.inputSnapshotRef,
        evidenceReferences: [...evidence.values()],
        monitoringSnapshotRefs: read.preparation.monitoringSnapshotRefs ?? [],
        spatialScopeRefs: [read.preparation.spatialScopeRef],
      },
    });
  };

/** frozen 由原运行准备窄读生成；来源工具只展开该集合，不读取当前目录。 */
export const createDeploymentRuleFactSourceReaderV1 = ({
  task,
  principal,
  frozen,
  readInput,
  materialStore,
  materialReader,
  materialArtifacts,
  monitoringStore,
  authorize,
  now = () => new Date().toISOString(),
}) => {
  const identity = principal ?? task.envelope;
  const assertManifest = (manifest) => {
    if (
      manifest.projectId !== identity.projectId ||
      frozen.projectId !== manifest.projectId ||
      !isDeepStrictEqual(frozen.inputSnapshotRef, manifest.inputSnapshotRef)
    )
      throw new TypeError("RULE_FACT_FROZEN_INPUT_MISMATCH");
  };
  const evidence = frozen.evidenceReferences.map((item) => EvidenceReferenceV2Schema.parse(item));
  const evidenceKeys = new Set(evidence.map(canonicalJson));
  const containsEvidence = (item) => evidenceKeys.has(canonicalJson(item));
  const unavailable = (code) => ({ kind: "unavailable", code });
  const resolveEvidence = (item) =>
    resolveRuleFactEvidence(identity.projectId, item, materialStore);
  const readSnapshot = async (reference, requirement) => {
    if (!frozen.monitoringSnapshotRefs.some((item) => isDeepStrictEqual(item, reference)))
      return undefined;
    const requestId = `${identity.commandId}:fact-snapshot:${randomUUID()}`;
    const authorization = await authorize({
      projectId: identity.projectId,
      actorId: identity.actorId,
      invocationId: requestId,
      branch: "engineering-data.monitoring-snapshot-query",
      requestedSpatialScopeRefs: frozen.spatialScopeRefs ?? [requirement.context.spatialScopeRef],
      requestedSourceVersionRefs: [],
      requestedAt: now(),
    });
    const input = {
      projectId: identity.projectId,
      actorId: identity.actorId,
      requestedAt: authorization.decidedAt,
      authorization,
    };
    const read = await monitoringStore.readSnapshot({
      ...input,
      kind: "monitoring-snapshot",
      queryId: requestId,
      payload: { monitoringSnapshotRef: reference },
    });
    if (read.kind !== "succeeded")
      throw Object.assign(new Error("RULE_FACT_SNAPSHOT_UNAVAILABLE"), { result: read });
    const resolved = await monitoringStore.resolveSnapshotQuery({
      ...input,
      invocationId: requestId,
      queryResultRef: read.result.queryResultRef,
    });
    if (resolved.kind !== "succeeded" || resolved.result.kind !== "snapshot-query")
      throw Object.assign(new Error("RULE_FACT_SNAPSHOT_UNAVAILABLE"), { result: resolved });
    const snapshot = resolved.result.query.snapshot;
    if (
      snapshot.projectId !== identity.projectId ||
      !isDeepStrictEqual(snapshot.monitoringSnapshotRef, reference) ||
      !snapshot.authorizationSnapshot.spatialScopeRefs.some((scope) =>
        isDeepStrictEqual(scope, requirement.context.spatialScopeRef),
      )
    )
      throw new TypeError("RULE_FACT_SNAPSHOT_SCOPE_MISMATCH");
    return snapshot;
  };
  const readEvidence = async (item, requirement, snapshotProof = false) => {
    if (!snapshotProof && !containsEvidence(item))
      return unavailable("source-outside-frozen-input");
    const requestId = `${identity.commandId}:fact-evidence:${randomUUID()}`;
    if (item.kind === "file") {
      const read = await materialArtifacts.readFileEvidence({
        principal: { actorId: identity.actorId },
        invocationId: requestId,
        evidence: item,
      });
      return { kind: "document", text: read.blocks.map((block) => block.text).join("\n") };
    }
    const authorization = await authorize({
      projectId: identity.projectId,
      actorId: identity.actorId,
      invocationId: requestId,
      branch: "engineering-data.monitoring-snapshot-query",
      requestedSpatialScopeRefs: [requirement.context.spatialScopeRef],
      requestedSourceVersionRefs: [],
      requestedAt: now(),
    });
    const records = await monitoringStore.readDeliveryRecordEvidence({
      projectId: identity.projectId,
      actorId: identity.actorId,
      commandId: requestId,
      issuedAt: authorization.decidedAt,
      authorization,
      deliveryRef: item.deliveryRef,
      recordKey: item.recordKey,
    });
    if (
      records.length !== 1 ||
      !records[0].evidenceReferences.some((ref) => isDeepStrictEqual(ref, item))
    )
      return unavailable("source-observation-ambiguous");
    const record = records[0];
    const batch = await monitoringStore.readBatchDefinition(
      identity.projectId,
      record.monitoringBatchRef,
    );
    if (!batch || !isDeepStrictEqual(batch.spatialScopeRef, requirement.context.spatialScopeRef))
      return unavailable("source-context-mismatch");
    return { kind: "observation", record };
  };
  const retainedSamples = (reference) => {
    if (!frozen.monitoringSelections) return undefined;
    const selected = frozen.monitoringSelections.find((item) =>
      isDeepStrictEqual(item.monitoringSnapshotRef, reference),
    );
    if (!selected) throw new TypeError("RULE_FACT_MONITORING_SELECTION_MISSING");
    return new Set(selected.sampleVersionRefs.map(canonicalJson));
  };
  return {
    readInput,
    async listSources({ manifest, requirement, offset, limit, includeDocumentNames }) {
      assertManifest(manifest);
      const declaration = await readInput(requirement);
      const sources = evidence
        .filter((item) => declaration?.allowedSourceKinds.includes(item.kind))
        .map((item) => ({
          kind: item.kind === "file" ? "document-statement" : "registered-observation",
          evidence: item,
        }));
      for (const reference of frozen.monitoringSnapshotRefs) {
        const snapshot = await readSnapshot(reference, requirement);
        const selected = retainedSamples(reference);
        if (
          !snapshot ||
          requirement.targetRef.kind !== "monitoring-point" ||
          !isDeepStrictEqual(
            requirement.targetRef.monitoringSeriesRef,
            snapshot.monitoringSeriesRef,
          )
        )
          continue;
        if (requirement.timeScope.kind === "instant") {
          for (const point of snapshot.alignedPoints)
            if (
              point.status === "available" &&
              point.sourceSampleRefs.length === 1 &&
              (!selected || selected.has(canonicalJson(point.sourceSampleRefs[0]))) &&
              Date.parse(point.sampledAt) === Date.parse(requirement.timeScope.at)
            )
              sources.push({
                kind: "monitoring-sample",
                monitoringSnapshotRef: reference,
                monitoringSeriesRef: snapshot.monitoringSeriesRef,
                sampleVersionRef: point.sourceSampleRefs[0],
              });
        } else if (
          (!selected ||
            snapshot.sampleVersionRefs.every((ref) => selected.has(canonicalJson(ref)))) &&
          Date.parse(snapshot.window.from) === Date.parse(requirement.timeScope.from) &&
          Date.parse(snapshot.window.to) === Date.parse(requirement.timeScope.to)
        )
          for (const feature of Object.values(snapshot.features))
            if (feature.status === "available")
              sources.push({
                kind: "monitoring-feature",
                monitoringSnapshotRef: reference,
                monitoringSeriesRef: snapshot.monitoringSeriesRef,
                featureType: feature.featureType,
              });
      }
      const eligible = sources.filter((source) =>
        ruleRuntimeFactSourceAllowed(requirement.valueSource, source),
      );
      const page = eligible
        .slice(offset, offset + limit)
        .map((source) => RuleRuntimeFactSourceV1Schema.parse(source));
      const documents = [];
      if (includeDocumentNames && materialReader) {
        const originals = new Map(
          page
            .filter((source) => source.kind === "document-statement")
            .map(({ evidence }) => [canonicalJson(evidence.originalRef), evidence]),
        );
        for (const { originalRef, parseResultRef } of originals.values()) {
          try {
            const { original } = await materialReader.read({
              principal: { actorId: identity.actorId },
              invocationId: `${identity.commandId}:fact-source-label:${randomUUID()}`,
              originalRef,
              parseResultRef,
            });
            if (original.fileName) documents.push({ originalRef, fileName: original.fileName });
          } catch (error) {
            if (
              !(error instanceof MaterialError) &&
              !(
                error instanceof AccessServiceError && error.details.code === "AUTHORIZATION_DENIED"
              )
            )
              throw error;
          }
        }
      }
      return {
        sources: page,
        ...(documents.length === 0 ? {} : { documents }),
        ...(offset + page.length < eligible.length ? { nextOffset: offset + page.length } : {}),
      };
    },
    async readSource({ manifest, requirement, source }) {
      assertManifest(manifest);
      if (source.kind === "document-statement" || source.kind === "registered-observation") {
        const read = await readEvidence(source.evidence, requirement);
        if (read.kind === "unavailable") return read;
        if (read.kind === "document")
          return { kind: "semantic", source, evidence: [source.evidence], text: read.text };
        return {
          kind: "registered",
          source,
          evidence: [source.evidence],
          targetRef: {
            kind: "monitoring-point",
            monitoringSeriesRef: read.record.monitoringSeriesRef,
          },
          timeScope: { kind: "instant", at: read.record.sampledAt },
          value: { value: read.record.canonicalValue, unit: read.record.canonicalUnit },
        };
      }
      if (source.kind === "model-estimate") {
        const parts = [];
        let bytes = 0;
        for (const item of source.evidence) {
          const read = await readEvidence(item, requirement);
          if (read.kind === "unavailable") return read;
          const text = read.kind === "document" ? read.text : JSON.stringify(read.record);
          bytes += Buffer.byteLength(text);
          if (bytes > 16 * 1024 * 1024) throw new RangeError("RULE_FACT_SOURCE_TOO_LARGE");
          parts.push(text);
        }
        return { kind: "semantic", source, evidence: source.evidence, text: parts.join("\n") };
      }
      const snapshot = await readSnapshot(source.monitoringSnapshotRef, requirement);
      if (!snapshot || !isDeepStrictEqual(snapshot.monitoringSeriesRef, source.monitoringSeriesRef))
        return unavailable("source-outside-frozen-input");
      const selected = retainedSamples(source.monitoringSnapshotRef);
      if (
        selected &&
        (source.kind === "monitoring-sample"
          ? !selected.has(canonicalJson(source.sampleVersionRef))
          : !snapshot.sampleVersionRefs.every((ref) => selected.has(canonicalJson(ref))))
      )
        return unavailable("source-excluded-by-cleaning");
      const evidenceReferences = [];
      for (const item of snapshot.evidenceReferences) {
        const resolved = await resolveEvidence(item);
        if (!resolved) return unavailable("source-evidence-unavailable");
        const read = await readEvidence(resolved, requirement, true);
        if (read.kind === "unavailable") return read;
        evidenceReferences.push(resolved);
      }
      let value;
      let timeScope;
      if (source.kind === "monitoring-sample") {
        const points = snapshot.alignedPoints.filter(
          (point) =>
            point.status === "available" &&
            point.sourceSampleRefs.length === 1 &&
            isDeepStrictEqual(point.sourceSampleRefs[0], source.sampleVersionRef),
        );
        if (points.length !== 1) return unavailable("source-observation-ambiguous");
        value = { value: points[0].value, unit: points[0].unit };
        timeScope = { kind: "instant", at: points[0].sampledAt };
      } else {
        const feature = Object.values(snapshot.features).find(
          (item) => item.featureType === source.featureType,
        );
        if (!feature || feature.status !== "available")
          return unavailable("source-feature-unavailable");
        value = {
          value: feature.value,
          ...(feature.unit === undefined ? {} : { unit: feature.unit }),
        };
        timeScope = { kind: "window", ...snapshot.window };
      }
      return {
        kind: "registered",
        source,
        value,
        timeScope,
        evidence: evidenceReferences,
        targetRef: { kind: "monitoring-point", monitoringSeriesRef: snapshot.monitoringSeriesRef },
      };
    },
  };
};

export const createDeploymentManualRuleCheckValidatorV2 = ({
  knowledgeReader,
  monitoringStore,
  riskInputFacts,
  contextSource,
  materialStore,
  materialArtifacts,
  authorize,
}) => {
  const validateTarget = createDeploymentRuleTargetReaderV2({
    knowledgeReader,
    monitoringStore,
    riskInputFacts,
    contextSource,
    authorize,
  });
  return async ({ check, rule, scope, requestId, authorization }) => {
    const projectId = authorization.projectId;
    const target = check.targetRef;
    if (
      (target.kind === "process-node" ||
        target.kind === "equipment" ||
        target.kind === "structural-component") &&
      !scope.processNodeIds.includes(target.nodeId)
    )
      return "target-invalid";
    if (
      !(await validateTarget({
        projectId,
        actorId: authorization.actorId,
        requestId,
        requestedAt: authorization.decidedAt,
        rule,
        member: {
          targetRef: target,
          context: {
            spatialScopeRef: check.spatialScopeRef,
            ...(target.kind === "process-node" ||
            target.kind === "equipment" ||
            target.kind === "structural-component"
              ? {
                  subject: {
                    kind: "process-node",
                    processModelReleaseRef: target.processModelReleaseRef,
                    nodeId: target.nodeId,
                  },
                }
              : {}),
          },
        },
      }))
    )
      return "target-invalid";
    for (const [index, evidence] of check.evidence.entries()) {
      if (evidence.kind === "file") {
        const read = await materialArtifacts.readFileEvidence({
          principal: { actorId: authorization.actorId },
          invocationId: `${requestId}:evidence:${index}`,
          evidence,
        });
        const { original } = read.material;
        if (
          original.ownerScope.kind === "project" &&
          (original.ownerScope.projectId !== projectId ||
            !(await materialStore.coversEvidenceScope(
              original.materialId,
              projectId,
              check.spatialScopeRef,
            )))
        )
          return false;
      } else {
        const evidenceAuthorization = await authorize({
          projectId,
          actorId: authorization.actorId,
          invocationId: `${requestId}:evidence:${index}`,
          branch: "engineering-data.monitoring-snapshot-query",
          requestedSpatialScopeRefs: [check.spatialScopeRef],
          requestedSourceVersionRefs: [],
        });
        const records = await monitoringStore.readDeliveryRecordEvidence({
          projectId,
          actorId: authorization.actorId,
          commandId: `${requestId}:evidence:${index}`,
          issuedAt: authorization.decidedAt,
          authorization: evidenceAuthorization,
          deliveryRef: evidence.deliveryRef,
          recordKey: evidence.recordKey,
        });
        if (
          !records.length ||
          records.some(
            (record) =>
              record.deliverySource.sourceRef.kind !== evidence.kind ||
              (evidence.kind === "interface" &&
                !isDeepStrictEqual(record.deliverySource.sourceRef.sourceRef, evidence.sourceRef)),
          )
        )
          return false;
        let inScope = false;
        for (const record of records) {
          const batch = await monitoringStore.readBatchDefinition(
            projectId,
            record.monitoringBatchRef,
          );
          if (
            batch &&
            isDeepStrictEqual(batch.spatialScopeRef, check.spatialScopeRef) &&
            (target.kind !== "monitoring-point" ||
              isDeepStrictEqual(record.monitoringSeriesRef, target.monitoringSeriesRef))
          )
            inScope = true;
        }
        if (!inScope) return false;
      }
    }
    return true;
  };
};

/** 独立任务定义共用已有 C08/C19/C16，正文和来源读取均走现有受权端口。 */
export const createDeploymentProjectRulesV1 = ({
  foundation,
  policies,
  registry,
  tasks,
  workflowAdapter,
  scoring,
  materials: suppliedMaterials,
  knowledgeReader,
  now = () => new Date(),
}) => {
  const { artifactStore, access, transactionUnit, authorizationScope } = foundation;
  const db = foundation.runtime.db;
  const projects = new Map(
    foundation.config.projectBindings.flatMap(({ projectId }) => {
      const policy = policies.resolveProject(projectId).policies["project-rule-compilation"];
      return policy ? [[projectId, policy]] : [];
    }),
  );
  const selected = projects.values().next().value;
  if (!foundation.config.projectBindings.length) return { ready: false };
  if ([...projects.values()].some((policy) => !isDeepStrictEqual(policy, selected)))
    throw new TypeError("DEPLOYMENT_SHARED_COMPILATION_POLICY_MISMATCH");
  const {
    store: materialStore,
    publications,
    reader: materials,
    artifacts: materialArtifacts,
    adoptionStore: adoptions,
  } = suppliedMaterials ?? createDeploymentMaterialsV1({ foundation, now });
  const governance = new PostgresKnowledgeGovernanceAdapter({
    db,
    transactionUnit,
    access,
    scoringRulesPolicy: scoring.policy,
    now,
  });
  const store = new PostgresProjectRuleStoreV1({
    db,
    transactionUnit,
    artifacts: artifactStore,
    artifactReferences: foundation.referenceGuard,
    access,
    tasks,
    runs: workflowAdapter.registrationStore,
    governance,
    scoring,
    materials: { reader: materials, catalog: materialStore, adoptions, publications },
    now,
  });
  scoring.bindCompilation(store);
  const authorize = ({ projectId, actorId, requestId, branch, parent }) =>
    authorizationScope.authorizeDownstream({
      projectId,
      actorId,
      invocationId: requestId,
      branch,
      requestedSpatialScopeRefs: parent?.spatialScopeRefs ?? [],
      ...(parent ? { requestedSourceAccessGrantRefs: parent.sourceAccessGrantRefs } : {}),
    });
  const validateCheck = createDeploymentManualRuleCheckValidatorV2({
    knowledgeReader,
    monitoringStore: foundation.monitoringStore,
    riskInputFacts: foundation.riskInputFacts,
    contextSource: foundation.contextSource,
    materialStore,
    materialArtifacts,
    authorize: authorizationScope.authorizeDownstream,
  });
  const recordManualCheck = async ({ projectId, command, authorization }) =>
    store.recordManualCheck({
      projectId,
      command,
      authorization,
      readAuthorization: await authorize({
        projectId,
        actorId: authorization.actorId,
        requestId: command.commandId,
        branch: "knowledge-modeling.governance-read",
      }),
      validateCheck,
    });
  const prepareSelection = async ({ projectId, command, actorId, sessionToken, current }) => {
    const selection = command.action.selection;
    const scopes = [
      ...new Map(
        selection.scopes
          .flatMap((scope) => scope.spatialScopeRefs)
          .map((ref) => [canonicalJson(ref), ref]),
      ).values(),
    ];
    const block = (reason) => {
      throw ModuleErrorV1Schema.parse({
        code: "BUSINESS_BLOCKED",
        category: "business-blocked",
        retryable: false,
        stageCode: "project-rule.selection",
        occurredAt: now().toISOString(),
        causalRunId: command.commandId,
        blockerKind: reason,
        blockerRef: {
          kind: "rule-compilation-session",
          reference: {
            entityId: "sessionId" in command.action ? command.action.sessionId : command.commandId,
            versionId: "1",
          },
        },
      });
    };
    const configured = projects.get(projectId);
    if (
      scopes.length > 128 ||
      new Set(selection.scopes.map((scope) => scope.scopeId)).size !== selection.scopes.length ||
      new Set(selection.selectedReferenceMaterialIds).size !==
        selection.selectedReferenceMaterialIds.length
    )
      block("selection-limit-or-duplicate");
    const scoringPolicy = policies.resolveProject(projectId).policies["scoring-rules"];
    if (
      !configured ||
      !scoringPolicy ||
      !scoring.configuration ||
      !foundation.contextSource ||
      !knowledgeReader
    )
      block("compilation-not-configured");
    const readAuthorization = await current(
      `${command.commandId}:selection-read`,
      "knowledge-modeling.governance-read",
      scopes,
    );
    const project = await foundation.contextSource.readCurrentProjectRevision(projectId);
    if (!project) block("project-context-unavailable");
    for (const ref of scopes) {
      const spatial = await foundation.contextSource.readCurrentSpatialRevision(
        projectId,
        ref.reference.entityId,
      );
      if (
        !spatial ||
        spatial.status !== "active" ||
        !isDeepStrictEqual(spatial.spatialScopeRef, ref) ||
        !isDeepStrictEqual(spatial.projectRevisionRef, project.projectRevisionRef)
      )
        block("spatial-context-changed");
    }
    const sessionId =
      command.action.kind === "prepare-session" ? command.commandId : command.action.sessionId;
    const currentRelease = (definitionType, subjectKey = "") =>
      governance.readCurrentCompilationRelease({
        projectId,
        requestId: `${command.commandId}:selection-read`,
        definitionType,
        subjectKey,
        authorization: readAuthorization,
      });
    const processRef = await currentRelease("process-model");
    if (
      !processRef ||
      !isDeepStrictEqual(processRef.reference, selection.processModelReleaseRef.reference)
    )
      block("process-model-release-changed");
    const process = await knowledgeReader.readExact({
      projectId,
      actorId,
      requestedAt: now().toISOString(),
      invocationId: `${command.commandId}:selection-process`,
      releaseRef: processRef,
      authorization: await current(
        `${command.commandId}:selection-process`,
        "knowledge-modeling.identification-basis",
      ),
    });
    if (process.kind !== "succeeded") throw process.error;
    if (
      process.read.package.definitionType !== "process-model" ||
      selection.scopes.some((scope) =>
        scope.processNodeIds.some(
          (id) => !process.read.package.nodes.some((node) => node.nodeId === id),
        ),
      )
    )
      block("process-node-unavailable");
    const configAuthorization = await current(
      `${command.commandId}:selection-config`,
      "knowledge-modeling.assessment-basis",
    );
    const config = await scoring.configuration.resolveConfigurationSet({
      purpose: "assessment",
      requestId: `${command.commandId}:selection-config`,
      idempotencyKey: `${command.idempotencyKey}:selection-config`,
      projectId,
      actorId,
      requestedAt: configAuthorization.decidedAt,
      authorization: configAuthorization,
      requiredAt: command.issuedAt,
      asOfRecordedAt: command.issuedAt,
    });
    if (config.kind !== "succeeded") throw config.error;
    const indicator = config.configurationSet.members.find(
      (member) => member.definitionType === "indicator-system",
    );
    if (!indicator) block("indicator-configuration-unavailable");
    const registered = await scoring.configuration.readPublishedConfigurationMember({
      projectId,
      requestId: `${command.commandId}:selection-config`,
      authorization: configAuthorization,
      releaseRef: indicator.releaseRef.reference,
      requiredAction: KNOWLEDGE_MODELING_ASSESSMENT_BASIS_REQUIRED_ACTIONS[0],
    });
    const indicatorDocument = IndicatorSystemDocumentV1Schema.parse(registered?.body);
    const applicabilitySnapshots = [];
    for (const [index, spatialScopeRef] of scopes.entries()) {
      const applicabilityRequest = `${command.commandId}:selection-applicability:${index}`;
      const snapshot = await foundation.contextSource.freezeApplicabilitySnapshot({
        commandId: applicabilityRequest,
        idempotencyKey: `${command.idempotencyKey}:selection-applicability:${index}`,
        projectId,
        actorId,
        issuedAt: command.issuedAt,
        authorization: await current(applicabilityRequest, "engineering-data.source-catalog", [
          spatialScopeRef,
        ]),
        projectRevisionRef: project.projectRevisionRef,
        spatialScopeRef,
        formedAt: command.issuedAt,
      });
      if (snapshot.kind !== "succeeded") throw snapshot.error;
      if (
        snapshot.result.kind !== "applicability-snapshot" ||
        !isDeepStrictEqual(
          snapshot.result.snapshot.projectRevisionRef,
          project.projectRevisionRef,
        ) ||
        !isDeepStrictEqual(snapshot.result.snapshot.spatialScopeRef, spatialScopeRef)
      )
        block("applicability-unavailable");
      applicabilitySnapshots.push({
        spatialScopeRef,
        projectRevisionRef: project.projectRevisionRef,
        snapshotRef: snapshot.result.snapshot.snapshotRef,
        applicabilityMetadata: snapshot.result.snapshot.applicabilityMetadata,
      });
    }
    if (
      new Set(applicabilitySnapshots.map((item) => canonicalJson(item.snapshotRef))).size !==
      applicabilitySnapshots.length
    )
      block("applicability-unavailable");
    const catalogRevision = await materialStore.readCatalogRevision(projectId);
    const sources = [];
    const addFile = async (kind, sourceId, originalRef, parseResultRef, fields) => {
      if (!originalRef || !parseResultRef) block("source-parse-required");
      const read = await materialArtifacts.readCompilationSource({
        principal: { sessionToken },
        invocationId: `${command.commandId}:selection-source:${sourceId}`,
        originalRef,
        parseResultRef,
      });
      if (
        kind === "project-fact" &&
        (read.material.original.ownerScope.kind !== "project" ||
          read.material.original.ownerScope.projectId !== projectId)
      )
        block("source-owner-mismatch");
      sources.push({
        kind,
        sourceId,
        originalRef,
        parseResultRef,
        evidence: [read.evidence],
        ...fields,
      });
      if (sources.length > 10000) block("source-limit-exceeded");
    };
    let after;
    for (;;) {
      const page = await materialStore.readProjectCompilationMaterialIds({
        projectId,
        spatialScopeRefs: scopes,
        ...(after ? { after } : {}),
        limit: 50,
      });
      for (const id of page.items) {
        const original = await materialStore.readLatestOriginal(id);
        const metadata = await materialStore.readMetadata(id);
        const parse = original && (await materialStore.readCurrentParse(original.originalRef));
        if (!metadata || parse?.status !== "succeeded") block("project-source-not-ready");
        await addFile(
          "project-fact",
          `material:${id}`,
          original.originalRef,
          parse.parseResultRef,
          { metadataRevision: metadata.revision },
        );
      }
      if (!page.nextCursor) break;
      after = page.nextCursor;
    }
    after = undefined;
    for (;;) {
      const page = await adoptions.readCompilationAdoptions({
        projectId,
        spatialScopeRefs: scopes,
        ...(after ? { after } : {}),
        limit: 50,
      });
      for (const adoption of page) {
        const publication = await publications.readPublication(adoption.publicationRef);
        if (
          !publication ||
          publication.status !== "published" ||
          !isDeepStrictEqual(publication.originalRef, adoption.originalRef)
        )
          block("adopted-source-unavailable");
        await addFile(
          "adopted-standard",
          `adoption:${adoption.adoptionId}`,
          adoption.originalRef,
          publication.parseResultRef,
          {
            adoptionRef: { entityId: adoption.adoptionId, versionId: String(adoption.revision) },
            publicationRef: adoption.publicationRef,
          },
        );
      }
      if (page.length < 50) break;
      after = page.at(-1).adoptionId;
    }
    for (const id of selection.selectedReferenceMaterialIds) {
      const item = await materialStore.readItem(id);
      if (
        !item ||
        item.category !== "reference" ||
        (item.ownerScope.kind === "project" && item.ownerScope.projectId !== projectId)
      )
        block("reference-source-unavailable");
      const publication =
        item.ownerScope.kind === "system"
          ? await publications.readCurrentPublication(id)
          : undefined;
      if (item.ownerScope.kind === "system" && publication?.status !== "published")
        block("reference-source-unpublished");
      const original = publication
        ? await materialStore.readOriginal(publication.originalRef)
        : await materialStore.readLatestOriginal(id);
      const parse =
        original &&
        (publication
          ? await materialStore.readParseResult(publication.parseResultRef)
          : await materialStore.readCurrentParse(original.originalRef));
      if (!original || parse?.status !== "succeeded") block("reference-source-not-ready");
      await addFile(
        "reference",
        `reference:${id}`,
        original.originalRef,
        parse.parseResultRef,
        publication ? { publicationRef: publication.publicationRef } : {},
      );
    }
    for (const source of selection.userSupplements ?? [])
      sources.push({
        kind: "user-supplement",
        ...source,
        confirmed: true,
        proposedBy: actorId,
        recordedAt: command.issuedAt,
      });
    if (
      !sources.length ||
      sources.length > 10000 ||
      new Set(sources.map((source) => source.sourceId)).size !== sources.length
    )
      block("source-selection-invalid");
    const [projectRuleReleaseRef, scoringRuleReleaseRef] = await Promise.all([
      currentRelease("project-rule-set", sessionId),
      currentRelease("structured-scoring-rule"),
    ]);
    return RuleCompilationManifestV1Schema.parse({
      projectRevisionRef: project.projectRevisionRef,
      applicabilitySnapshotRef: applicabilitySnapshots[0].snapshotRef,
      applicabilitySnapshots,
      processModelReleaseRef: {
        kind: "process-model-release",
        reference: processRef.reference,
      },
      scopes: selection.scopes,
      selection: {
        spatialScopeRefs: scopes,
        materialRoles: ["adopted-standard", "project-fact", "reference"],
        selectedMaterialIds: selection.selectedReferenceMaterialIds,
        catalogRevision,
      },
      sources,
      scoringConfiguration: {
        configurationSetRef: config.configurationSet.configurationSetRef,
        compatibilityRef: scoringPolicy.compatibilityRef,
        scoringPolicyRef: scoringPolicy.policyRef,
        indicatorIds: indicatorDocument.content.indicators.map((item) => item.indicatorId),
      },
      ...(projectRuleReleaseRef || scoringRuleReleaseRef
        ? {
            publicationBase: {
              ...(projectRuleReleaseRef ? { projectRuleReleaseRef } : {}),
              ...(scoringRuleReleaseRef ? { scoringRuleReleaseRef } : {}),
            },
          }
        : {}),
    });
  };
  const http = {
    async execute({ projectId, sessionToken, command: supplied, expectedScope }) {
      let command = RuleCompilationCommandV1Schema.parse(supplied);
      let action = command.action;
      const branch =
        action.kind === "confirm-and-publish"
          ? "knowledge-modeling.publish-approved-release"
          : "knowledge-modeling.submit-revision";
      const initial = await access.authorize({
        projectId,
        invocation: { kind: "human-session", sessionToken },
        invocationId: command.commandId,
        requestedAt: command.issuedAt,
        branch,
        requestedSpatialScopeRefs:
          (action.kind === "record-manual-check" || action.kind === "record-segment-check") &&
          action.check.spatialScopeRef
            ? [action.check.spatialScopeRef]
            : [],
        requestedSourceVersionRefs:
          action.kind === "record-segment-check"
            ? [
                ...new Map(
                  action.check.segments.map(({ sourceVersion }) => [
                    canonicalJson(sourceVersion),
                    { kind: "source-version", reference: sourceVersion },
                  ]),
                ).values(),
              ]
            : [],
      });
      if (initial.redacted) throw new TypeError("PROJECT_RULE_AUTHORIZATION_DENIED");
      const actorId = initial.context.actorId;
      const current = async (invocationId, requiredBranch, spatialScopeRefs = []) =>
        (
          await access.authorize({
            projectId,
            invocation: { kind: "human-session", sessionToken },
            invocationId,
            requestedAt: now().toISOString(),
            branch: requiredBranch,
            requestedSpatialScopeRefs: await store.resolveAccessScopes(
              projectId,
              invocationId,
              spatialScopeRefs,
            ),
            requestedSourceVersionRefs: [],
          })
        ).context;
      return authorizationScope.run(
        {
          authorization: initial.context,
          causalCommandRef: {
            kind: "command",
            commandId: command.commandId,
            authorizationContextRef: initial.context.authorizationContextRef,
          },
        },
        async () => {
          if (action.kind === "prepare-session" || action.kind === "prepare-source-revision") {
            const requested = command;
            let preparationFailure;
            const reserved = await transactionUnit
              .execute(
                {
                  projectId,
                  commandKind: "knowledge.project-rule-selection.v1",
                  commandId: `${command.commandId}:selection`,
                  idempotencyKey: `${command.idempotencyKey}:selection`,
                  issuedAt: command.issuedAt,
                  actorRef: actorId,
                  authorizationContextRef: initial.context.authorizationContextRef,
                  payload: { command: requested, actorId },
                },
                async () => {
                  try {
                    const manifest = await prepareSelection({
                      projectId,
                      command: requested,
                      actorId,
                      sessionToken,
                      current,
                    });
                    const normalized = RuleCompilationCommandV1Schema.parse({
                      ...requested,
                      action:
                        action.kind === "prepare-session"
                          ? { kind: "create-session", manifest }
                          : {
                              kind: "request-source-revision",
                              sessionId: action.sessionId,
                              expectedRevision: action.expectedRevision,
                              reason: action.reason,
                              manifest,
                            },
                    });
                    const authorization = await current(
                      `${command.commandId}:selection-freeze`,
                      "knowledge-modeling.submit-revision",
                      manifest.selection.spatialScopeRefs,
                    );
                    const written = await artifactStore.put(
                      ArtifactPutCommandV1Schema.parse({
                        schemaVersion: "1",
                        commandId: `${command.commandId}:selection-input`,
                        idempotencyKey: `${command.idempotencyKey}:selection-input`,
                        projectId,
                        actorId,
                        issuedAt: command.issuedAt,
                        authorization,
                        requiredAction: "submit-rule-and-knowledge-revision",
                        artifactId: `${command.commandId}:selection-input`,
                        artifactKind: "content",
                        purposeCode: "knowledge-modeling.project-rule-http-selection",
                        mediaType: "application/json",
                        parentArtifactRefs: [],
                        evidenceReferences: [],
                        additionalSpatialScopeRefs: [],
                        additionalSourceAccessGrantRefs: [],
                      }),
                      (async function* () {
                        yield new TextEncoder().encode(JSON.stringify(normalized));
                      })(),
                    );
                    const resultRef = ContentArtifactRefV1Schema.parse(written.artifactRef);
                    return {
                      resultRef,
                      events: [],
                      audit: {
                        auditEntryId: `${command.commandId}:selection-audit`,
                        projectId,
                        action: "knowledge.project-rule.selection-prepared",
                        targetRef: resultRef,
                        version: resultRef.reference,
                        actorRef: actorId,
                        authorizationContextRef: initial.context.authorizationContextRef,
                        commandId: `${command.commandId}:selection`,
                        idempotencyKey: `${command.idempotencyKey}:selection`,
                        occurredAt: command.issuedAt,
                        recordedAt: now().toISOString(),
                      },
                    };
                  } catch (cause) {
                    preparationFailure = cause;
                    throw cause;
                  }
                },
              )
              .catch((cause) => {
                throw preparationFailure ?? cause;
              });
            const authorization = await current(
              `${requested.commandId}:selection-load`,
              "knowledge-modeling.governance-read",
            );
            command = RuleCompilationCommandV1Schema.parse(
              await readJsonHandle(
                await artifactStore.open(
                  ArtifactReadRequestV1Schema.parse({
                    schemaVersion: "1",
                    requestId: `${requested.commandId}:selection-load`,
                    idempotencyKey: `${requested.idempotencyKey}:selection-load`,
                    projectId,
                    actorId,
                    authorization,
                    requestedAt: authorization.decidedAt,
                    artifactRef: reserved.resultRef,
                    purposeCode: "knowledge-modeling.project-rule-http-selection",
                    requiredAction: "read-project-business-facts",
                  }),
                ),
              ),
            );
            action = command.action;
          }
          if (action.kind === "record-segment-check") {
            const { segments, ...check } = action.check;
            const evidence = [];
            for (const segment of segments)
              evidence.push(
                await resolveRuleFactEvidence(
                  projectId,
                  { kind: "file", ...segment },
                  materialStore,
                ),
              );
            command = RuleCompilationCommandV1Schema.parse({
              ...command,
              action: { kind: "record-manual-check", check: { ...check, evidence } },
            });
            action = command.action;
          }
          if (action.kind === "record-manual-check")
            return RuleCompilationCommandResultV1Schema.parse({
              kind: "commit",
              receipt: await recordManualCheck({
                projectId,
                command,
                authorization: initial.context,
              }),
            });
          if (action.kind === "confirm-and-publish")
            return RuleCompilationCommandResultV1Schema.parse({
              kind: "commit",
              receipt: await store.confirmAndPublish({
                projectId,
                command,
                authorization: initial.context,
                authorize: current,
              }),
            });
          if (action.kind === "compile-revision") {
            const configured = projects.get(projectId);
            if (!configured || !composition || !workflowPort)
              throw ModuleErrorV1Schema.parse({
                code: "BUSINESS_BLOCKED",
                category: "business-blocked",
                retryable: false,
                stageCode: "project-rule.http",
                occurredAt: now().toISOString(),
                causalRunId: command.commandId,
                blockerKind: "compilation-not-configured",
                blockerRef: {
                  kind: "rule-compilation-session",
                  reference: {
                    entityId: action.sessionId,
                    versionId: String(action.expectedRevision),
                  },
                },
              });
            let compilationFailure;
            const reserved = await transactionUnit
              .execute(
                {
                  projectId,
                  commandKind: "knowledge.project-rule-http-compile.v1",
                  commandId: command.commandId,
                  idempotencyKey: command.idempotencyKey,
                  issuedAt: command.issuedAt,
                  actorRef: actorId,
                  authorizationContextRef: initial.context.authorizationContextRef,
                  payload: { command },
                },
                async () => {
                  try {
                    const preparation = await store.readPreparation({
                      projectId,
                      sessionId: action.sessionId,
                      expectedRevision: action.expectedRevision,
                      requestId: command.commandId,
                      authorization: await current(
                        `${command.commandId}:read`,
                        "knowledge-modeling.governance-read",
                      ),
                    });
                    const scopes = [
                      ...new Map(
                        preparation.manifest.scopes
                          .flatMap((scope) => scope.spatialScopeRefs)
                          .map((ref) => [canonicalJson(ref), ref]),
                      ).values(),
                    ];
                    const blockApplicabilityUnavailable = () => {
                      throw ModuleErrorV1Schema.parse({
                        code: "BUSINESS_BLOCKED",
                        category: "business-blocked",
                        retryable: false,
                        stageCode: "project-rule.http",
                        occurredAt: now().toISOString(),
                        causalRunId: command.commandId,
                        blockerKind: "applicability-unavailable",
                        blockerRef: {
                          kind: "rule-compilation-session",
                          reference: {
                            entityId: action.sessionId,
                            versionId: String(action.expectedRevision),
                          },
                        },
                      });
                    };
                    if (
                      expectedScope &&
                      (scopes.length !== 1 || !isDeepStrictEqual(scopes[0], expectedScope))
                    )
                      blockApplicabilityUnavailable();
                    let applicabilitySnapshots = preparation.manifest.applicabilitySnapshots;
                    if (applicabilitySnapshots) {
                      if (
                        applicabilitySnapshots.length !== scopes.length ||
                        new Set(
                          applicabilitySnapshots.map((item) => canonicalJson(item.snapshotRef)),
                        ).size !== applicabilitySnapshots.length ||
                        applicabilitySnapshots.some(
                          (item, index) =>
                            !isDeepStrictEqual(item.spatialScopeRef, scopes[index]) ||
                            !isDeepStrictEqual(
                              item.projectRevisionRef,
                              preparation.manifest.projectRevisionRef,
                            ),
                        ) ||
                        !isDeepStrictEqual(
                          applicabilitySnapshots[0].snapshotRef,
                          preparation.manifest.applicabilitySnapshotRef,
                        )
                      )
                        blockApplicabilityUnavailable();
                    } else {
                      if (scopes.length !== 1) blockApplicabilityUnavailable();
                      const historyRequest = `${command.commandId}:applicability-history`;
                      const historical = await readExactApplicabilitySnapshotV1({
                        contextSource: foundation.contextSource,
                        projectId,
                        requestId: historyRequest,
                        authorization: await current(
                          historyRequest,
                          "engineering-data.source-catalog",
                          scopes,
                        ),
                        projectRevisionRef: preparation.manifest.projectRevisionRef,
                        spatialScopeRef: scopes[0],
                        snapshotRef: preparation.manifest.applicabilitySnapshotRef,
                      });
                      if (!historical) blockApplicabilityUnavailable();
                      applicabilitySnapshots = [historical];
                    }
                    const parentArtifactRefs = [
                      preparation.session.inputManifestRef,
                      ...(preparation.baseRevision
                        ? [
                            preparation.baseRevision.draftArtifactRef,
                            preparation.baseRevision.clauseInventoryArtifactRef,
                          ]
                        : []),
                    ];
                    if (preparation.previousRevision) {
                      const previous = await tasks.getTask(
                        preparation.previousRevision.agentTaskRef,
                      );
                      parentArtifactRefs.push(previous.envelope.frozenInputRef);
                      if (previous.execution?.currentProjectionRef)
                        parentArtifactRefs.push(previous.execution.currentProjectionRef);
                    }
                    const baseRequest = `${command.commandId}:input-bases`;
                    const baseAuthorization = await current(
                      baseRequest,
                      "knowledge-modeling.governance-read",
                      scopes,
                    );
                    for (const [definitionType, subjectKey, releaseRef] of [
                      [
                        "project-rule-set",
                        action.sessionId,
                        preparation.manifest.publicationBase?.projectRuleReleaseRef,
                      ],
                      [
                        "structured-scoring-rule",
                        "",
                        preparation.manifest.publicationBase?.scoringRuleReleaseRef,
                      ],
                    ]) {
                      if (!releaseRef) continue;
                      const base = await governance.readCompilationPublicationBase({
                        projectId,
                        requestId: baseRequest,
                        definitionType,
                        subjectKey,
                        releaseRef,
                        authorization: baseAuthorization,
                        branch: "knowledge-modeling.governance-read",
                      });
                      parentArtifactRefs.push(base.candidateArtifactRef);
                    }
                    if (preparation.manifest.scoringConfiguration) {
                      const requestId = `${command.commandId}:input-indicators`;
                      const resolved = await governance.resolveGovernedReleases({
                        projectId,
                        invocationId: requestId,
                        requiredDefinitionTypes: ["indicator-system"],
                        requiredAt: now().toISOString(),
                        asOfRecordedAt: now().toISOString(),
                        authorization: await current(
                          requestId,
                          "knowledge-modeling.assessment-basis",
                        ),
                      });
                      if (resolved.kind !== "succeeded") throw resolved.error;
                      parentArtifactRefs.push(
                        ...resolved.result.members.map((member) => member.candidateArtifactRef),
                      );
                    }
                    const inputs = await Promise.all(
                      parentArtifactRefs.map((ref) =>
                        foundation.readArtifactManifest(projectId, ref),
                      ),
                    );
                    const sourceAccessGrantRefs = [
                      ...new Map(
                        inputs
                          .flatMap((input) => input.access.sourceAccessGrantRefs)
                          .map((ref) => [canonicalJson(ref), ref]),
                      ).values(),
                    ];
                    const inputScopes = [
                      ...new Map(
                        [
                          ...baseAuthorization.spatialScopeRefs,
                          ...inputs.flatMap((input) => input.access.spatialScopeRefs),
                        ].map((ref) => [canonicalJson(ref), ref]),
                      ).values(),
                    ];
                    const authorization = await authorizationScope.authorizeDownstream({
                      projectId,
                      actorId,
                      invocationId: `${command.commandId}:freeze`,
                      branch: "knowledge-modeling.submit-revision",
                      requestedSpatialScopeRefs: inputScopes,
                      requestedSourceAccessGrantRefs: sourceAccessGrantRefs,
                    });
                    const value = {
                      scopes: inputScopes,
                      payload: {
                        entryMode: "project-rule-compilation",
                        graphVersion: configured.graphVersion,
                        retryPolicyRef: foundation.config.projectBindings.find(
                          (binding) => binding.projectId === projectId,
                        ).policyRefs.retry,
                        compilationSessionRef: {
                          kind: "rule-compilation-session",
                          reference: {
                            entityId: action.sessionId,
                            versionId: String(action.expectedRevision),
                          },
                        },
                        expectedRevision: action.expectedRevision,
                        projectRevisionRef: preparation.manifest.projectRevisionRef,
                        inputManifestRef: preparation.session.inputManifestRef,
                        feedbackRefs: preparation.feedbackRefs,
                        ...(preparation.baseRevision
                          ? { baseDraftRef: preparation.baseRevision.draftArtifactRef }
                          : {}),
                        ...(preparation.previousRevision
                          ? { previousTaskRef: preparation.previousRevision.agentTaskRef }
                          : {}),
                        userRequest: action.userRequest,
                      },
                    };
                    const stored = await artifactStore.put(
                      ArtifactPutCommandV1Schema.parse({
                        schemaVersion: "1",
                        commandId: `${command.commandId}:http-input`,
                        idempotencyKey: `${command.idempotencyKey}:http-input`,
                        projectId,
                        actorId,
                        issuedAt: command.issuedAt,
                        authorization,
                        requiredAction: "submit-rule-and-knowledge-revision",
                        artifactId: `${command.commandId}:http-input`,
                        artifactKind: "content",
                        purposeCode: "knowledge-modeling.project-rule-http-entry",
                        mediaType: "application/json",
                        parentArtifactRefs,
                        evidenceReferences: [],
                        additionalSpatialScopeRefs: [],
                        additionalSourceAccessGrantRefs: [],
                      }),
                      (async function* () {
                        yield new TextEncoder().encode(JSON.stringify(value));
                      })(),
                    );
                    const resultRef = ContentArtifactRefV1Schema.parse(stored.artifactRef);
                    return {
                      resultRef,
                      events: [],
                      audit: {
                        auditEntryId: `${command.commandId}:request-audit`,
                        projectId,
                        action: "knowledge.project-rule.compile-requested",
                        targetRef: resultRef,
                        actorRef: actorId,
                        authorizationContextRef: initial.context.authorizationContextRef,
                        version: resultRef.reference,
                        occurredAt: command.issuedAt,
                        recordedAt: now().toISOString(),
                        commandId: command.commandId,
                        idempotencyKey: command.idempotencyKey,
                      },
                    };
                  } catch (error) {
                    compilationFailure = error;
                    throw error;
                  }
                },
              )
              .catch((error) => {
                throw compilationFailure ?? error;
              });
            const readAuthorization = await current(
              `${command.commandId}:http-input-read`,
              "knowledge-modeling.governance-read",
            );
            const frozen = await readJsonHandle(
              await artifactStore.open(
                ArtifactReadRequestV1Schema.parse({
                  schemaVersion: "1",
                  requestId: `${command.commandId}:http-input-read`,
                  idempotencyKey: `${command.idempotencyKey}:http-input-read`,
                  projectId,
                  actorId,
                  authorization: readAuthorization,
                  requestedAt: readAuthorization.decidedAt,
                  artifactRef: reserved.resultRef,
                  purposeCode: "knowledge-modeling.project-rule-http-entry",
                  requiredAction: "read-project-business-facts",
                }),
              ),
            );
            const entry = await foundation.readArtifactManifest(projectId, reserved.resultRef);
            const authorization = await authorizationScope.authorizeDownstream({
              projectId,
              actorId,
              invocationId: command.commandId,
              branch: "workflow.start-run",
              requestedSpatialScopeRefs: frozen.scopes.map((scope) =>
                SpatialScopeRefV1Schema.parse(scope),
              ),
              requestedSourceAccessGrantRefs: entry.access.sourceAccessGrantRefs,
            });
            const result = await workflowPort.startRun(
              StartWorkflowRunCommandV1Schema.parse({
                kind: "start-run",
                projectId,
                actorId,
                commandId: command.commandId,
                idempotencyKey: command.idempotencyKey,
                issuedAt: command.issuedAt,
                authorization,
                payload: frozen.payload,
              }),
            );
            return RuleCompilationCommandResultV1Schema.parse({ kind: "workflow", result });
          }
          const body =
            action.kind === "submit-feedback"
              ? {
                  sessionId: action.sessionId,
                  expectedRevision: action.expectedRevision,
                  feedback: action.feedback,
                }
              : action.manifest;
          let manifest = action.kind === "submit-feedback" ? undefined : action.manifest;
          if (!manifest) {
            const authorization = await current(
              `${command.commandId}:read`,
              "knowledge-modeling.governance-read",
            );
            const session = await store.readSession({
              projectId,
              sessionId: action.sessionId,
              requestId: command.commandId,
              authorization,
            });
            if (!session) throw new TypeError("PROJECT_RULE_SESSION_UNAVAILABLE");
            manifest = RuleCompilationManifestV1Schema.parse(
              await readJsonHandle(
                await artifactStore.open(
                  ArtifactReadRequestV1Schema.parse({
                    schemaVersion: "1",
                    requestId: `${command.commandId}:manifest`,
                    idempotencyKey: `${command.idempotencyKey}:manifest`,
                    projectId,
                    actorId,
                    authorization,
                    requestedAt: authorization.decidedAt,
                    artifactRef: session.inputManifestRef,
                    purposeCode: "knowledge-modeling.project-rule-manifest",
                    requiredAction: "read-project-business-facts",
                  }),
                ),
              ),
            );
          }
          const scopes = manifest.scopes;
          const authorization = await current(
            `${command.commandId}:write`,
            "knowledge-modeling.submit-revision",
            scopes.flatMap((scope) => scope.spatialScopeRefs),
          );
          const purposeCode =
            action.kind === "submit-feedback"
              ? "knowledge-modeling.project-rule-feedback"
              : "knowledge-modeling.project-rule-manifest";
          const stored = await artifactStore.put(
            ArtifactPutCommandV1Schema.parse({
              schemaVersion: "1",
              commandId: `${command.commandId}:input`,
              idempotencyKey: `${command.idempotencyKey}:input`,
              projectId,
              actorId,
              issuedAt: command.issuedAt,
              authorization,
              requiredAction: "submit-rule-and-knowledge-revision",
              artifactId: `${command.commandId}:input`,
              artifactKind: "content",
              purposeCode,
              mediaType: "application/json",
              parentArtifactRefs: [],
              evidenceReferences: [],
              additionalSpatialScopeRefs: [],
              additionalSourceAccessGrantRefs: [],
            }),
            (async function* () {
              yield new TextEncoder().encode(JSON.stringify(body));
            })(),
          );
          return RuleCompilationCommandResultV1Schema.parse({
            kind: "commit",
            receipt: await store.mutate({
              projectId,
              command,
              authorization,
              artifactRef: stored.artifactRef,
            }),
          });
        },
      );
    },
    async read({ projectId, sessionToken, invocationId, requestedAt, query: supplied }) {
      const query = RuleCompilationQueryV1Schema.parse(supplied);
      const decision = await access.authorize({
        projectId,
        invocation: { kind: "human-session", sessionToken },
        invocationId,
        requestedAt,
        branch: "knowledge-modeling.governance-read",
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
      });
      if (decision.redacted) throw new TypeError("PROJECT_RULE_AUTHORIZATION_DENIED");
      return authorizationScope.run(
        {
          authorization: decision.context,
          causalCommandRef: {
            kind: "command",
            commandId: invocationId,
            authorizationContextRef: decision.context.authorizationContextRef,
          },
        },
        () =>
          store.readCompilation({
            projectId,
            requestId: invocationId,
            authorization: decision.context,
            query,
            async readSourceLabel(source) {
              try {
                const material = await materials.read({
                  principal: { sessionToken },
                  invocationId: `${invocationId}:source-label:${source.sourceId}`,
                  originalRef: source.originalRef,
                  parseResultRef: source.parseResultRef,
                });
                return material.original.fileName;
              } catch (error) {
                if (
                  (error instanceof MaterialError &&
                    ["AUTHORIZATION_DENIED", "BUSINESS_BLOCKED"].includes(error.code)) ||
                  (error instanceof AccessServiceError &&
                    error.details.code === "AUTHORIZATION_DENIED")
                )
                  return undefined;
                throw error;
              }
            },
            async readSource(source, options) {
              const { document } = await materialArtifacts.readParsedDocument({
                principal: { sessionToken },
                invocationId: `${invocationId}:source`,
                originalRef: source.originalRef,
                parseResultRef: source.parseResultRef,
              });
              const located = mapStructuredDocumentContentBlocks(document, {
                ...(options.tableId ? { tableId: options.tableId } : {}),
                ...(options.rowOffset === undefined ? {} : { rowOffset: options.rowOffset }),
              });
              const blocks = options.segmentId
                ? located.filter((block) => block.sourceSegmentId === options.segmentId)
                : located;
              if (options.tableId && !blocks.length)
                throw ModuleErrorV1Schema.parse({
                  code: "BUSINESS_BLOCKED",
                  category: "business-blocked",
                  retryable: false,
                  stageCode: "project-rule.http",
                  occurredAt: now().toISOString(),
                  causalRunId: invocationId,
                  blockerKind: "source-table-unavailable",
                  blockerRef: source.parseResultRef,
                });
              const page = pageDocumentBlocks(blocks, options.offset, options.limit);
              return {
                blocks: page,
                ...(options.offset + page.length < blocks.length
                  ? { nextOffset: options.offset + page.length }
                  : {}),
              };
            },
            async readAttempt(sessionId) {
              return workflowAdapter.readProjectRuleCompilationAttempt({ projectId, sessionId });
            },
          }),
      );
    },
  };
  if (!selected) return { ready: false, store, recordManualCheck, http };
  const readJson = async ({ ref, projectId, requestId, authorization, purposeCode }) =>
    readJsonHandle(
      await artifactStore.open(
        ArtifactReadRequestV1Schema.parse({
          schemaVersion: "1",
          requestId,
          idempotencyKey: requestId,
          artifactRef: ref,
          projectId,
          actorId: authorization.actorId,
          requestedAt: authorization.decidedAt,
          authorization,
          purposeCode,
          requiredAction: authorization.grantedActions[0],
        }),
      ),
    );
  const putJson = async ({
    value,
    projectId,
    requestId,
    authorization,
    purposeCode,
    parentArtifactRefs,
    issuedAt = authorization.decidedAt,
  }) =>
    (
      await artifactStore.put(
        ArtifactPutCommandV1Schema.parse({
          schemaVersion: "1",
          commandId: requestId,
          idempotencyKey: requestId,
          artifactId: requestId,
          projectId,
          actorId: authorization.actorId,
          issuedAt,
          authorization,
          requiredAction: authorization.grantedActions[0],
          artifactKind: "content",
          purposeCode,
          mediaType: "application/json",
          parentArtifactRefs,
          evidenceReferences: [],
          additionalSpatialScopeRefs: [],
          additionalSourceAccessGrantRefs: [],
        }),
        (async function* () {
          yield new TextEncoder().encode(JSON.stringify(value));
        })(),
      )
    ).artifactRef;
  const composition = createProjectRuleCompilationComposition({
    now: () => now().toISOString(),
    checkpointer: foundation.checkpointer,
    store,
    registrationStore: workflowAdapter.registrationStore,
    bodies: workflowAdapter.bodies,
    transactionUnit,
    freezeWorkflow: foundation.workflowGovernance?.freeze,
    tasks,
    scoring,
    authorize,
    readHistoricalApplicabilitySnapshot: ({
      projectId: snapshotProjectId,
      requestId,
      authorization,
      projectRevisionRef,
      spatialScopeRef,
      snapshotRef,
    }) =>
      readExactApplicabilitySnapshotV1({
        contextSource: foundation.contextSource,
        projectId: snapshotProjectId,
        requestId,
        authorization,
        projectRevisionRef,
        spatialScopeRef,
        snapshotRef,
      }),
    readJson,
    putJson,
    definition: {
      definitionRef: selected.definitionRef,
      incrementSchemaRef: selected.incrementSchemaRef,
      validationPolicyRef: selected.validationPolicyRef,
      catalogToolRef: selected.catalogToolRef,
      sourceToolRef: selected.sourceToolRef,
      budgetPolicy: selected.budgetPolicy,
    },
    readScoringConfiguration: async (task) => {
      const requestId = `${task.envelope.commandId}:scoring-configuration`;
      const authorization = await authorize({
        projectId: task.envelope.projectId,
        actorId: task.envelope.actorId,
        requestId,
        branch: "knowledge-modeling.assessment-basis",
      });
      const frozen = ProjectRuleCompilationInputSnapshotSchema.parse(
        await readJson({
          ref: task.envelope.frozenInputRef,
          projectId: task.envelope.projectId,
          requestId,
          authorization,
          purposeCode: "knowledge-modeling.project-rule-input-snapshot",
        }),
      );
      const manifest = RuleCompilationManifestV1Schema.parse(
        await readJson({
          ref: frozen.inputManifestRef,
          projectId: task.envelope.projectId,
          requestId,
          authorization,
          purposeCode: "knowledge-modeling.project-rule-manifest",
        }),
      );
      const configuration = await scoring.configuration.resolveConfigurationSet({
        purpose: "assessment",
        requestId,
        idempotencyKey: requestId,
        projectId: task.envelope.projectId,
        actorId: task.envelope.actorId,
        requestedAt: authorization.decidedAt,
        authorization,
        requiredAt: frozen.createdAt,
        asOfRecordedAt: frozen.createdAt,
      });
      if (
        configuration.kind !== "succeeded" ||
        !manifest.scoringConfiguration ||
        !isDeepStrictEqual(
          configuration.configurationSet.configurationSetRef,
          manifest.scoringConfiguration.configurationSetRef,
        )
      )
        throw new TypeError("PROJECT_RULE_SCORING_CONFIGURATION_UNAVAILABLE");
      const member = configuration.configurationSet.members.find(
        (item) => item.definitionType === "indicator-system",
      );
      if (!member) throw new TypeError("PROJECT_RULE_INDICATORS_UNAVAILABLE");
      const registered = await scoring.configuration.readPublishedConfigurationMember({
        projectId: task.envelope.projectId,
        requestId,
        authorization,
        releaseRef: member.releaseRef.reference,
        requiredAction: KNOWLEDGE_MODELING_ASSESSMENT_BASIS_REQUIRED_ACTIONS[0],
      });
      const document = IndicatorSystemDocumentV1Schema.parse(registered?.body);
      const result = {
        ...manifest.scoringConfiguration,
        indicatorIds: document.content.indicators.map((indicator) => indicator.indicatorId),
      };
      if (
        !isDeepStrictEqual(
          [...result.indicatorIds].sort(),
          [...manifest.scoringConfiguration.indicatorIds].sort(),
        )
      )
        throw new TypeError("PROJECT_RULE_INDICATORS_MISMATCH");
      return result;
    },
    readSource: async ({ source, offset, limit, searchText, showEvidence, task }) => {
      const request = {
        principal: { actorId: task.envelope.actorId },
        invocationId: `${task.envelope.commandId}:source:${source.sourceId}:${offset}`,
        originalRef: source.originalRef,
        parseResultRef: source.parseResultRef,
      };
      if (showEvidence)
        return {
          sourceId: source.sourceId,
          ...(await materialArtifacts.readCompilationSourcePage(
            request,
            offset,
            limit,
            searchText,
          )),
        };
      const { document } = await materialArtifacts.readParsedDocument(request);
      return {
        sourceId: source.sourceId,
        blocks: document.textBlocks.slice(offset, offset + limit),
        ...(offset + limit < document.textBlocks.length ? { nextOffset: offset + limit } : {}),
      };
    },
    readRevisionEvidence: async ({ evidence, task, index }) => {
      const result = await materialArtifacts.readFileEvidence({
        principal: { actorId: task.envelope.actorId },
        invocationId: `${task.envelope.commandId}:revision-evidence:${index}`,
        evidence,
      });
      return {
        evidence: result.evidence,
        fileName: result.material.original.fileName,
        text: result.blocks
          .map(({ text }) => text)
          .join(result.evidence.locator.location.kind === "table" ? " | " : "\n"),
      };
    },
    readMissingEvidence: async ({ sources, evidence, task }) => {
      const versionKey = ({ originalRef, parseResultRef }) =>
        canonicalJson([originalRef, parseResultRef]);
      const allowed = new Set(
        sources.filter((source) => source.kind !== "user-supplement").map(versionKey),
      );
      const missing = [];
      for (const [key, refs] of Map.groupBy(evidence, versionKey)) {
        if (!allowed.has(key)) missing.push(...refs);
        else {
          const [{ originalRef, parseResultRef }] = refs;
          missing.push(
            ...(await materialArtifacts.readMissingCompilationEvidence(
              {
                principal: { actorId: task.envelope.actorId },
                invocationId: `${task.envelope.commandId}:candidate-evidence:${parseResultRef.reference.entityId}`,
                originalRef,
                parseResultRef,
              },
              refs,
            )),
          );
        }
      }
      return missing;
    },
  });
  registry.register(composition.definition);
  const modelStep = createProjectRuleCompilationModelStep({
    catalogToolRef: selected.catalogToolRef,
    sourceToolRef: selected.sourceToolRef,
    loadFrozenInput: composition.loadFrozenInput,
    loadModelContext: composition.loadModelContext,
    loadPreviousContext: async (task, input) => {
      const previous = await tasks.getTask(input.previousTaskRef);
      if (
        !previous ||
        previous.envelope.projectId !== task.envelope.projectId ||
        previous.envelope.taskType !== "project-rule-compilation" ||
        !isDeepStrictEqual(previous.envelope.agentTaskRef, input.previousTaskRef) ||
        isDeepStrictEqual(previous.envelope.agentTaskRef, task.envelope.agentTaskRef)
      )
        throw new TypeError("PROJECT_RULE_PREVIOUS_TASK_MISMATCH");
      const requestId = `${task.envelope.commandId}:previous-context`;
      const authorization = await authorize({
        projectId: task.envelope.projectId,
        actorId: task.envelope.actorId,
        requestId,
        branch: "knowledge-modeling.governance-read",
      });
      const read = (ref, purposeCode = "agent-transcript") =>
        readJson({
          ref,
          projectId: task.envelope.projectId,
          requestId,
          authorization,
          purposeCode,
        });
      const frozen = ProjectRuleCompilationInputSnapshotSchema.parse(
        await read(
          previous.envelope.frozenInputRef,
          "knowledge-modeling.project-rule-input-snapshot",
        ),
      );
      if (
        frozen.compilationSessionRef.reference.entityId !==
        input.compilationSessionRef.reference.entityId
      )
        throw new TypeError("PROJECT_RULE_PREVIOUS_SESSION_MISMATCH");
      let entries = [];
      let afterSequence = 0;
      if (previous.execution?.currentProjectionRef) {
        const projection = await read(previous.execution.currentProjectionRef);
        entries = projection.entries;
        afterSequence = projection.throughSequence;
      }
      while (afterSequence < (previous.execution?.lastTranscriptSequence ?? 0)) {
        const page = await tasks.readTranscript({
          taskRef: input.previousTaskRef,
          afterSequence,
          pageSize: 100,
        });
        if (!page.length) throw new TypeError("PROJECT_RULE_PREVIOUS_TRANSCRIPT_INCOMPLETE");
        for (const item of page) {
          const saved = await read(item.contentArtifactRef);
          entries.push(saved.entry);
          afterSequence = item.sequence;
        }
      }
      return entries;
    },
    readObservation: async (task, ref) => {
      const requestId = `${task.envelope.commandId}:observation:${ref.reference.entityId}`;
      const authorization = await authorize({
        projectId: task.envelope.projectId,
        actorId: task.envelope.actorId,
        requestId,
        branch: "knowledge-modeling.governance-read",
      });
      return readJson({
        ref,
        projectId: task.envelope.projectId,
        requestId,
        authorization,
        purposeCode: "agent-tool-observation",
      });
    },
    persistArtifact: ({ task, actionId, purposeCode, value }) =>
      putJson({
        value,
        projectId: task.envelope.projectId,
        requestId: `${actionId}:${purposeCode}`,
        authorization: task.envelope.authorization,
        purposeCode,
        parentArtifactRefs: [task.envelope.frozenInputRef],
      }),
  });
  const workflowPort = {
    startRun(command) {
      const policy = projects.get(command.projectId);
      if (!policy || !isDeepStrictEqual(command.payload.graphVersion, policy.graphVersion))
        throw new TypeError("PROJECT_RULE_GRAPH_BINDING_MISMATCH");
      return composition.workflowPort.startRun(command);
    },
    resumeRun: (command) => composition.workflowPort.resumeRun(command),
    cancelRun: (command) => composition.workflowPort.cancelRun(command),
  };
  let afterRunId;
  const settle = async (signal) => {
    const waits = await workflowAdapter.listProjectRuleCompilationWaits({ afterRunId });
    for (const wait of waits) {
      signal?.throwIfAborted();
      const task = await tasks.getTask(wait.agentTaskRef);
      if (
        !task ||
        task.envelope.projectId !== wait.projectId ||
        task.envelope.parentRunRef.reference.entityId !== wait.runId ||
        !isDeepStrictEqual(task.envelope.agentTaskRef, wait.agentTaskRef) ||
        !["completed", "terminal-failure", "cancelled"].includes(task.state.status)
      )
        continue;
      const parent = task.envelope.parentRunRef;
      const source = await access.readDeploymentAuthorizationSource({
        projectId: wait.projectId,
        actorId: task.envelope.actorId,
        authorizationContextRef: task.envelope.authorization.authorizationContextRef,
      });
      if (!source) throw new TypeError("PROJECT_RULE_RESUME_SOURCE_UNAVAILABLE");
      await authorizationScope.run(
        { authorization: source.context, causalRunRef: parent },
        async () => {
          const commandId = `${wait.agentTaskRef.reference.entityId}:settled`;
          const authorization = await authorizationScope.authorizeCurrent({
            projectId: wait.projectId,
            actorId: task.envelope.actorId,
            invocationId: commandId,
            branch: "workflow.resume-run",
          });
          const latest = await workflowAdapter.registrationStore.readLatestRunState({
            projectId: wait.projectId,
            runId: wait.runId,
            actorId: task.envelope.actorId,
            invocationId: commandId,
            requestedAt: now().toISOString(),
            authorization,
          });
          if (
            !latest ||
            latest.state.status !== "waiting" ||
            latest.state.entryMode !== "project-rule-compilation" ||
            latest.state.lastWaitingRef?.kind !== "agent-task" ||
            !isDeepStrictEqual(latest.state.lastWaitingRef.agentTaskRef, wait.agentTaskRef)
          )
            return;
          const result = await workflowPort.resumeRun({
            kind: "resume-run",
            projectId: wait.projectId,
            actorId: task.envelope.actorId,
            commandId,
            idempotencyKey: commandId,
            issuedAt: now().toISOString(),
            authorization,
            payload: {
              workflowRunRef: parent,
              expectedStateVersion: latest.state.runVersionId,
              resumeCause:
                task.state.status === "completed"
                  ? { kind: "agent-task-completed", agentTaskResultRef: task.state.resultRef }
                  : { kind: "agent-task-failed", agentTaskRef: wait.agentTaskRef },
            },
          });
          if (result.kind === "failed" && result.error.blockerKind !== "compilation-task-failed")
            throw result.error;
        },
      );
    }
    afterRunId = waits.length === 50 ? waits.at(-1).runId : undefined;
  };

  return {
    ready: true,
    store,
    recordManualCheck,
    composition,
    workflowPort,
    modelStep,
    settle,
    http,
  };
};
