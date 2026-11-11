import { isDeepStrictEqual, TextDecoder, TextEncoder } from "node:util";
import {
  createProjectRuleCompilationComposition,
  createProjectRuleCompilationModelStep,
} from "../../../apps/worker/dist/project-rules/index.js";
import { PostgresProjectRuleStoreV1 } from "../../../packages/adapters/dist/project-rules/index.js";
import { PostgresKnowledgeGovernanceAdapter } from "../../../packages/adapters/dist/knowledge-governance/index.js";
import { createDeploymentMaterialsV1 } from "./materials.mjs";
import {
  ArtifactPutCommandV1Schema,
  ArtifactReadRequestV1Schema,
} from "../../../packages/core/dist/artifacts/index.js";
import { ProjectRuleCompilationInputSnapshotV1Schema } from "../../../packages/contracts/dist/workflows/index.js";
import { RuleCompilationManifestV1Schema } from "../../../packages/contracts/dist/project-rules/index.js";
import { IndicatorSystemDocumentV1Schema } from "../../../packages/core/dist/assessment-config/index.js";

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

/** 独立任务定义共用已有 C08/C19/C16，正文和来源读取均走现有受权端口。 */
export const createDeploymentProjectRulesV1 = ({
  foundation,
  policies,
  registry,
  tasks,
  review,
  workflowAdapter,
  scoring,
  materials: suppliedMaterials,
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
  if (!selected) return { ready: false };
  if ([...projects.values()].some((policy) => !isDeepStrictEqual(policy, selected)))
    throw new TypeError("DEPLOYMENT_SHARED_COMPILATION_POLICY_MISMATCH");
  const {
    store: materialStore,
    publications,
    reader: materials,
    artifacts: materialArtifacts,
    adoptionStore: adoptions,
  } = suppliedMaterials ?? createDeploymentMaterialsV1({ foundation });
  const governance = new PostgresKnowledgeGovernanceAdapter({
    db,
    transactionUnit,
    access,
    reviewAudit: review,
    projectRuleReview: review,
    scoringRulesPolicy: scoring.policy,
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
  });
  scoring.bindCompilation(store);
  const authorize = ({ projectId, actorId, requestId, branch }) =>
    authorizationScope.authorizeDownstream({
      projectId,
      actorId,
      invocationId: requestId,
      branch,
      requestedSpatialScopeRefs: [],
      requestedSourceVersionRefs: [],
    });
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
          requiredCapability: authorization.grantedCapabilities[0],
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
          issuedAt: authorization.decidedAt,
          authorization,
          requiredCapability: authorization.grantedCapabilities[0],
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
    checkpointer: foundation.checkpointer,
    store,
    registrationStore: workflowAdapter.registrationStore,
    bodies: workflowAdapter.bodies,
    transactionUnit,
    tasks,
    scoring,
    authorize,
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
      const frozen = ProjectRuleCompilationInputSnapshotV1Schema.parse(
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
    readSource: async ({ source, offset, limit, task }) => {
      const { document } = await materialArtifacts.readParsedDocument({
        principal: { actorId: task.envelope.actorId },
        invocationId: `${task.envelope.commandId}:source:${source.sourceId}:${offset}`,
        originalRef: source.originalRef,
        parseResultRef: source.parseResultRef,
      });
      return {
        sourceId: source.sourceId,
        blocks: document.textBlocks.slice(offset, offset + limit),
        ...(offset + limit < document.textBlocks.length ? { nextOffset: offset + limit } : {}),
      };
    },
  });
  registry.register(composition.definition);
  const modelStep = createProjectRuleCompilationModelStep({
    catalogToolRef: selected.catalogToolRef,
    sourceToolRef: selected.sourceToolRef,
    loadFrozenInput: composition.loadFrozenInput,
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
      const frozen = ProjectRuleCompilationInputSnapshotV1Schema.parse(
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
            requestedAt: new Date().toISOString(),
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
            issuedAt: new Date().toISOString(),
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
    composition,
    workflowPort,
    modelStep,
    settle,
  };
};
