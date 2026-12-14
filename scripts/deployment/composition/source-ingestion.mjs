import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { SourceIngestionServiceV1 } from "../../../packages/adapters/dist/engineering-data/source-ingestion/index.js";
import { createSourceIngestionModelStep } from "../../../apps/worker/dist/engineering-data/source-ingestion/index.js";
import { PostgresAgentTaskAdapter } from "../../../packages/adapters/dist/agent-runtime/index.js";
import {
  AgentTaskDefinitionRegistry,
  agentTaskRefFor,
} from "../../../packages/core/dist/agent-runtime/index.js";
import { SourceIngestionDraftBodyV1Schema } from "../../../packages/core/dist/engineering-data/source-ingestion/index.js";
import {
  ArtifactPutCommandV1Schema,
  ArtifactReadRequestV1Schema,
} from "../../../packages/core/dist/artifacts/index.js";
import {
  parseDraftDocument,
  createMineruDocumentParser,
} from "../../../packages/adapters/dist/engineering-data/document-conversion/index.js";
import { StartAgentTaskCommandV1Schema } from "../../../packages/contracts/dist/ports/index.js";

const identity = (...parts) =>
  createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 40);

export const createDeploymentSourceIngestionV1 = ({
  foundation,
  secrets,
  policies,
  registry = new AgentTaskDefinitionRegistry(),
  tasks,
  upload,
  processing,
  getDraft,
}) => {
  const { config, access, artifactStore } = foundation;
  const bindings = new Map(
    config.sourceIngestionBindings.map((binding) => [binding.projectId, binding]),
  );
  const policyFor = (projectId) => {
    const binding = bindings.get(projectId);
    return binding
      ? policies.reader.resolve({
          projectId,
          policyType: "source-ingestion",
          policyRef: binding.policyRef,
        })
      : undefined;
  };
  const taskStore =
    tasks ??
    new PostgresAgentTaskAdapter({
      db: foundation.runtime.db,
      registry,
      transactionUnit: foundation.transactionUnit,
      authorization: access,
      artifactStore,
      referenceGuard: foundation.referenceGuard,
      resolveWorkflowRelease: foundation.workflowGovernance?.resolveTaskRelease,
    });
  const sourceIngestion = new SourceIngestionServiceV1({
    db: foundation.runtime.db,
    transactionUnit: foundation.transactionUnit,
    access,
    artifactStore,
    source: foundation.contextSource,
    converter: foundation.documentConverter,
    readManifest: foundation.readArtifactManifest,
    policy: policyFor,
    startTask: async ({
      workspaceId,
      projectId,
      ownerId,
      authorization,
      inputRef,
      sources,
      issuedAt,
    }) => {
      const policy = policyFor(projectId);
      if (!policy) throw new TypeError("SOURCE_INGESTION_CONFIGURATION_MISSING");
      const commandId = `source-ingestion-start-${identity(projectId, workspaceId)}`;
      const decision = await access.authorizeBusinessAction({
        invocationId: commandId,
        projectId,
        actorId: ownerId,
        actions: ["manage-assistant-task"],
        branch: "agent-task.start-task",
        requestedSpatialScopeRefs: authorization.spatialScopeRefs,
        requestedSourceVersionRefs: sources.flatMap((s) =>
          s.reference.kind === "registered-source" ? [s.reference.sourceVersionRef] : [],
        ),
      });
      if (decision.redacted) throw new TypeError("SOURCE_INGESTION_ACCESS_DENIED");
      const command = StartAgentTaskCommandV1Schema.parse({
        kind: "start-task",
        commandId,
        idempotencyKey: commandId,
        issuedAt,
        projectId,
        actorId: ownerId,
        authorization: decision.context,
        payload: {
          taskType: "source-ingestion",
          triggerMode: "embedded",
          parentRunRef: {
            kind: "workflow-run",
            reference: { entityId: workspaceId, versionId: "1" },
          },
          frozenInputRef: inputRef,
          modelDeploymentRef: policy.budgetPolicy.modelDeploymentRef,
          promptTemplateRef: policy.budgetPolicy.promptTemplateRef,
          toolPolicyRef: policy.toolPolicyRef,
          budgetPolicyRef: policy.budgetPolicy.policyRef,
          incrementSchemaRef: policy.incrementSchemaRef,
          validationPolicyRef: policy.validationPolicyRef,
        },
      });
      const previous = await taskStore.getTask(agentTaskRefFor(command));
      if (previous) {
        if (
          previous.envelope.actorId !== ownerId ||
          previous.envelope.projectId !== projectId ||
          !isDeepStrictEqual(previous.envelope.parentRunRef, command.payload.parentRunRef) ||
          !isDeepStrictEqual(previous.envelope.frozenInputRef, inputRef)
        )
          throw new TypeError("SOURCE_INGESTION_TASK_CONFLICT");
        return previous.envelope.agentTaskRef;
      }
      const result = await taskStore.startTask(command);
      if (result.kind !== "succeeded") throw result.error;
      return result.result.agentTaskRef;
    },
    readTask: async (taskRef, authorization) => {
      const task = await taskStore.getTask(taskRef);
      if (
        !task ||
        task.envelope.actorId !== authorization.actorId ||
        task.envelope.projectId !== authorization.projectId
      )
        throw new TypeError("SOURCE_INGESTION_ACCESS_DENIED");
      return {
        status: task.state.status,
        resultRef: task.state.resultRef,
        errorCode: task.state.error?.code,
      };
    },
    confirmDraft: async ({
      projectId,
      ownerId,
      source,
      metadata,
      authorization,
      commandId,
      issuedAt,
    }) => {
      if (source.reference.kind !== "draft-item")
        throw new TypeError("SOURCE_INGESTION_DRAFT_REQUIRED");
      const { item, sourceArtifactRef } = await getDraft(
        projectId,
        ownerId,
        source.reference.batchId,
        source.reference.itemId,
      );
      const decision = await access.authorizeBusinessAction({
        invocationId: commandId,
        projectId,
        actorId: ownerId,
        actions: ["register-source-and-monitoring"],
        branch: "engineering-data.register-source-delivery",
        requestedSpatialScopeRefs: metadata.spatialScopeRef ? [metadata.spatialScopeRef] : [],
        requestedSourceVersionRefs: [],
      });
      if (decision.redacted || authorization.actorId !== ownerId)
        throw new TypeError("SOURCE_INGESTION_ACCESS_DENIED");
      const sourceVersionRef = await upload.registerFromArtifact({
        projectId,
        commandId,
        idempotencyKey: commandId,
        issuedAt,
        authorization: decision.context,
        metadata,
        sourceArtifactRef,
        fileName: item.fileName,
        mediaType: item.mediaType,
        byteLength: item.byteLength,
      });
      const result = await processing.parseAuthorized({
        projectId,
        commandId: commandId + ":bind",
        idempotencyKey: commandId + ":bind",
        issuedAt,
        authorization: decision.context,
        sourceVersionRef,
        parsedBodyRef: source.reference.parsedBodyRef,
      });
      if (result.kind !== "succeeded")
        throw result.error ?? new TypeError("SOURCE_INGESTION_BIND_FAILED");
      return { sourceVersionRef, conversionRef: result.result.conversionRef };
    },
  });
  const steps = new Map();
  let registeredPolicy;
  for (const projectId of bindings.keys()) {
    const policy = policyFor(projectId);
    if (registeredPolicy && !isDeepStrictEqual(registeredPolicy, policy))
      throw new TypeError("SOURCE_INGESTION_SHARED_POLICY_MISMATCH");
    if (!registeredPolicy) registry.register(sourceIngestion.createTaskDefinition(policy));
    registeredPolicy = policy;
    steps.set(
      projectId,
      createSourceIngestionModelStep({
        policy,
        loadFrozenInput: (task) => sourceIngestion.loadFrozenInput(task),
        readObservation: (task, ref) => sourceIngestion.readObservation(task, ref),
        persistArtifact: (input) => sourceIngestion.persistAgentArtifact(input),
      }),
    );
  }
  const modelStep = {
    renderModelStep: (task, ...args) => {
      const step = steps.get(task.envelope.projectId);
      if (!step) throw new TypeError("SOURCE_INGESTION_CONFIGURATION_MISSING");
      return step.renderModelStep(task, ...args);
    },
    interpretModelStep: (response, task, ...args) => {
      const step = steps.get(task.envelope.projectId);
      if (!step) throw new TypeError("SOURCE_INGESTION_CONFIGURATION_MISSING");
      return step.interpretModelStep(response, task, ...args);
    },
  };
  const parser = config.documentConversion.mineru
    ? createMineruDocumentParser({ config: config.documentConversion.mineru, credentials: secrets })
    : undefined;
  const parseDraft = async (input) => {
    const handle = await artifactStore.open(
      ArtifactReadRequestV1Schema.parse({
        schemaVersion: "1",
        requestId: input.commandId + ":original",
        idempotencyKey: input.commandId + ":original",
        projectId: input.projectId,
        actorId: input.ownerId,
        requestedAt: new Date().toISOString(),
        authorization: input.authorization,
        artifactRef: input.sourceArtifactRef,
        purposeCode: "engineering-data.register-source-delivery",
        requiredAction: "register-source-and-monitoring",
      }),
    );
    const chunks = [];
    let size = 0;
    for await (const chunk of handle.content) {
      size += chunk.byteLength;
      if (size > 10 * 1024 * 1024) throw new RangeError("SOURCE_IMPORT_FILE_TOO_LARGE");
      chunks.push(Buffer.from(chunk));
    }
    await handle.completed;
    const persist = async (purpose, bytes, parents, mediaType = "application/json") =>
      (
        await artifactStore.put(
          ArtifactPutCommandV1Schema.parse({
            schemaVersion: "1",
            commandId: input.commandId + ":" + purpose,
            idempotencyKey: input.commandId + ":" + purpose,
            projectId: input.projectId,
            actorId: input.ownerId,
            issuedAt: new Date().toISOString(),
            authorization: input.authorization,
            requiredAction: "register-source-and-monitoring",
            artifactId: input.commandId + ":" + purpose,
            artifactKind: "content",
            purposeCode: purpose,
            mediaType,
            parentArtifactRefs: parents,
            evidenceReferences: [],
            additionalSpatialScopeRefs: [],
            additionalSourceAccessGrantRefs: [],
          }),
          (async function* () {
            yield bytes;
          })(),
        )
      ).artifactRef;
    const parsed = await parseDraftDocument({
      draftRef: { batchId: input.batchId, itemId: input.itemId },
      projectId: input.projectId,
      sourceArtifactRef: input.sourceArtifactRef,
      bytes: Buffer.concat(chunks),
      mediaType: input.mediaType,
      fileName: input.fileName,
      resourcePolicy: config.documentConversion.resourcePolicy,
      documentServiceParser: parser,
      persistRawResponse: async (raw) => ({
        artifactRef: await persist(
          "source-ingestion-mineru-raw-" + identity(raw.attempt, raw.trace),
          raw.bytes,
          [input.sourceArtifactRef],
          "application/json",
        ),
        bytes: raw.bytes,
      }),
    });
    const value = SourceIngestionDraftBodyV1Schema.parse({
      schemaVersion: "1",
      projectId: input.projectId,
      batchId: input.batchId,
      itemId: input.itemId,
      sourceArtifactRef: input.sourceArtifactRef,
      conversionPolicyRef: config.documentConversion.resourcePolicy.policyRef,
      qualityPolicyRef: config.documentConversion.qualityPolicyRef,
      converterDeploymentRef: config.documentConversion.converterDeploymentRef,
      ...parsed,
    });
    return persist("source-ingestion-draft-body", Buffer.from(JSON.stringify(value)), [
      input.sourceArtifactRef,
      ...parsed.additionalParentArtifactRefs,
    ]);
  };
  return {
    sourceIngestion,
    parseDraft,
    registry,
    tasks: taskStore,
    modelStep,
    onDraftBatchParsed: async ({ projectId, ownerId, workspaceId, batch }) => {
      const sources = batch.items
        .filter((i) => i.parseStatus === "succeeded" && i.parsedBodyRef)
        .map((i) => ({
          kind: "draft-item",
          batchId: batch.batchId,
          itemId: i.itemId,
          parsedBodyRef: i.parsedBodyRef,
        }));
      if (!sources.length) return undefined;
      const decision = await access.authorizeBusinessAction({
        invocationId: workspaceId,
        projectId,
        actorId: ownerId,
        actions: ["register-source-and-monitoring"],
        branch: "engineering-data.register-source-delivery",
        requestedSpatialScopeRefs: [],
        requestedSourceVersionRefs: [],
      });
      if (decision.redacted) throw new TypeError("SOURCE_INGESTION_ACCESS_DENIED");
      const result = await sourceIngestion.executeAuthorized(
        {
          schemaVersion: "1",
          commandId: workspaceId,
          idempotencyKey: workspaceId,
          issuedAt: batch.updatedAt,
          payload: { kind: "analyze", workspaceId, sources, relatedSources: [] },
        },
        decision.context,
      );
      return {
        kind: "source-ingestion-workspace",
        reference: { entityId: workspaceId, versionId: String(result.result.workspace.revision) },
      };
    },
  };
};
