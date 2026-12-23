import { isDeepStrictEqual } from "node:util";
import { ModuleErrorV1Schema } from "../../../packages/contracts/dist/ports/index.js";
import { ProjectRuleRuntimeSupplementV1Schema } from "../../../packages/contracts/dist/project-rules/index.js";

import {
  createHybridRetrievalProjectionComposition,
  createIdentificationContextComposition,
  createIdentificationGraphComposition,
  createIdentificationHumanReviewComposition,
  createRiskCandidateFinalizationComposition,
} from "../../../apps/worker/dist/index.js";
import { PostgresRetrievalAdapter } from "../../../packages/adapters/dist/retrieval/index.js";
import { PostgresIdentificationPreparationKnowledgeReader } from "../../../packages/adapters/dist/identification-knowledge/index.js";
import { DeploymentAuthorizationError } from "../../../packages/adapters/dist/auth/index.js";
import { createDeploymentAcceptanceRouteReaderV1 } from "../../../packages/adapters/dist/deployment/index.js";
import {
  createApprovalFinalizationPortV1,
  createIdentificationSupplementPortV1,
} from "../../../packages/adapters/dist/identification/candidate-finalization/index.js";
import { createPostgresRiskIdentificationReadAdapter } from "../../../packages/adapters/dist/identification/read/index.js";
import { createPostgresKnowledgeGovernanceReadAdapter } from "../../../packages/adapters/dist/knowledge-governance/index.js";
import {
  ArtifactStoreError,
  ArtifactPutCommandV1Schema,
  makeArtifactError,
} from "../../../packages/core/dist/artifacts/index.js";
import {
  canonicalJson,
  sha256CanonicalJson,
} from "../../../packages/core/dist/persistence/index.js";
import {
  acceptanceRouteSetRefFor,
  AcceptanceRouteSetV1Schema,
} from "../../../packages/core/dist/identification/candidate-finalization/index.js";
import { SingleBindingV1 } from "../runtime.mjs";
import { createDeploymentGovernanceCompositionV1 } from "./governance-preparation.mjs";
import { processNodeFactsOf } from "../../../packages/core/dist/identification/graph/index.js";
import {
  selectProjectRuleRuntimeContexts,
  projectRuleScopeCoversSpace,
  applyProjectRuleRuntimeSupplementV1,
  PROJECT_RULE_RUNTIME_SUPPLEMENT_PURPOSE_V1,
} from "../../../packages/core/dist/project-rules/index.js";

export const readArtifactSourceGrants = async (readManifest, projectId, refs, initial = []) => {
  const grants = new Map(initial.map((grant) => [canonicalJson(grant), grant]));
  for (const ref of new Map(refs.map((ref) => [canonicalJson(ref), ref])).values()) {
    const manifest = await readManifest(projectId, ref);
    if (manifest?.access.projectId !== projectId) return undefined;
    for (const grant of manifest.access.sourceAccessGrantRefs)
      grants.set(canonicalJson(grant), grant);
  }
  return [...grants.values()];
};

export const createReviewInputAuthorizer =
  (readManifest, authorize) => async (authorization, parents, invocationId, sourceVersionRefs) => {
    const scopes = new Map(
      authorization.spatialScopeRefs.map((scope) => [scope.reference.entityId, scope]),
    );
    const grants = new Map(
      authorization.sourceAccessGrantRefs.map((grant) => [grant.reference.entityId, grant]),
    );
    for (const ref of parents) {
      const manifest = await readManifest(authorization.projectId, ref);
      if (manifest?.access.projectId !== authorization.projectId)
        throw makeArtifactError("ARTIFACT_ACCESS_DENIED", "task-input-manifest");
      for (const scope of manifest.access.spatialScopeRefs)
        scopes.set(scope.reference.entityId, scope);
      for (const grant of manifest.access.sourceAccessGrantRefs)
        grants.set(grant.reference.entityId, grant);
    }
    return authorize({
      projectId: authorization.projectId,
      actorId: authorization.actorId,
      branch: "agent-task.start-task",
      invocationId,
      requestedSpatialScopeRefs: [...scopes.values()],
      requestedSourceAccessGrantRefs: [...grants.values()],
      requestedSourceVersionRefs: sourceVersionRefs,
      causalRunRef: authorization.causalRunRef,
    });
  };

const required = (value, name) => {
  if (value === undefined || value === null) {
    throw new TypeError(`DEPLOYMENT_IDENTIFICATION_DEPENDENCY_MISSING:${name}`);
  }
  return value;
};

const requiredMethod = (value, name, method) => {
  required(value, name);
  if (typeof value[method] !== "function") {
    throw new TypeError(`DEPLOYMENT_IDENTIFICATION_PORT_INVALID:${name}.${method}`);
  }
  return value;
};

const versionOf = (value) => value?.reference ?? value;
const sameRef = (left, right) => {
  const a = versionOf(left);
  const b = versionOf(right);
  return a?.entityId === b?.entityId && a?.versionId === b?.versionId;
};

const processRuleTargets = (rule, subject, node) => {
  if (!node || subject.kind !== "process-node" || subject.nodeId !== node.nodeId) return [];
  const base = { processModelReleaseRef: subject.processModelReleaseRef, nodeId: node.nodeId };
  return [
    ...(rule.target === node.nodeId ? [subject] : []),
    ...node.equipmentRefs
      .filter((id) => id === rule.target)
      .map((equipment) => ({ kind: "equipment", ...base, equipment })),
    ...node.structuralComponentRefs
      .filter((id) => id === rule.target)
      .map((component) => ({ kind: "structural-component", ...base, component })),
  ];
};

export const createDeploymentRuleTargetReaderV2 =
  ({ knowledgeReader, authorize, monitoringStore, riskInputFacts, contextSource }) =>
  async (input) => {
    const { member, rule } = input;
    const target = member.targetRef;
    const spatialScopeRef = member.context.spatialScopeRef;
    const engineeringAuthorization = () =>
      authorize({
        projectId: input.projectId,
        actorId: input.actorId,
        invocationId: input.requestId,
        branch: "engineering-data.evidence-access",
        requestedAt: input.requestedAt,
        requestedSpatialScopeRefs: [spatialScopeRef],
        requestedSourceVersionRefs: [],
      });
    if (target.kind === "monitoring-point") {
      if (rule.target !== target.monitoringSeriesRef.reference.entityId) return false;
      const read = await monitoringStore.readSeriesRevision({
        queryId: input.requestId,
        projectId: input.projectId,
        actorId: input.actorId,
        requestedAt: input.requestedAt,
        authorization: await engineeringAuthorization(),
        monitoringSeriesRef: target.monitoringSeriesRef,
      });
      if (read.kind !== "succeeded") throw read.error;
      return isDeepStrictEqual(read.result.spatialScopeRef, spatialScopeRef);
    }
    if (target.kind === "risk-event") {
      if (rule.target !== target.riskInput.reference.entityId) return false;
      const request = {
        requestId: input.requestId,
        idempotencyKey: input.requestId,
        requestedAt: input.requestedAt,
        authorization: await engineeringAuthorization(),
        riskInput: target.riskInput,
      };
      const read = await riskInputFacts.readRiskInputFacts(request);
      if (read.kind !== "succeeded") throw read.error;
      const scopes =
        target.riskInput.kind === "external-risk-event"
          ? await contextSource.readExternalRiskEventScopes(request)
          : await riskInputFacts.readDeploymentRiskScopes(request);
      return (
        read.facts.projectId === input.projectId &&
        isDeepStrictEqual(read.facts.riskInput, target.riskInput) &&
        scopes?.spatialScopeRefs.some((scope) => isDeepStrictEqual(scope, spatialScopeRef)) === true
      );
    }
    const subject = member.context.subject;
    if (
      subject?.kind !== "process-node" ||
      (input.inputSnapshot &&
        !isDeepStrictEqual(
          subject.processModelReleaseRef,
          input.inputSnapshot.processModelReleaseRef,
        ))
    )
      return false;
    const authorization = await authorize({
      projectId: input.projectId,
      actorId: input.actorId,
      invocationId: input.requestId,
      branch: "knowledge-modeling.identification-basis",
      requestedAt: input.requestedAt,
      requestedSpatialScopeRefs: [spatialScopeRef],
    });
    if (target.kind === "process-node" && input.inputSnapshot) {
      return (
        rule.target === subject.nodeId &&
        isDeepStrictEqual(subject, target) &&
        knowledgeReader.hasPublishedProcessNode({
          projectId: input.projectId,
          actorId: input.actorId,
          invocationId: input.requestId,
          spatialScopeRef,
          processModelReleaseRef: subject.processModelReleaseRef,
          nodeId: subject.nodeId,
          authorization,
        })
      );
    }
    const read = await knowledgeReader.readExact({
      projectId: input.projectId,
      actorId: input.actorId,
      requestedAt: input.requestedAt,
      invocationId: input.requestId,
      releaseRef: {
        kind: "knowledge-release",
        reference: subject.processModelReleaseRef.reference,
      },
      authorization,
    });
    if (read.kind !== "succeeded") throw read.error;
    const model = read.read.package;
    if (model.definitionType !== "process-model") return false;
    return processRuleTargets(
      rule,
      subject,
      model.nodes.find((node) => node.nodeId === subject.nodeId),
    ).some((target) => isDeepStrictEqual(target, member.targetRef));
  };

export function artifactScopeFor(authorization, businessScope, stage) {
  const scope = authorization.spatialScopeRefs.find(
    (ref) => ref.reference.entityId === businessScope.reference.entityId,
  );
  if (!scope) throw makeArtifactError("ARTIFACT_ACCESS_DENIED", stage);
  return scope;
}

/** C24/C21共用同一精确补充读取；所有正文与核查来自已登记领域事实。 */
export const createDeploymentGovernedRuleRuntimeV2 = ({
  ruleStore,
  authorize,
  validateTarget,
  artifactStore,
}) => {
  const readAuthorization = (input) =>
    authorize({
      projectId: input.projectId,
      actorId: input.actorId,
      invocationId: input.requestId,
      requestedAt: input.requestedAt,
      branch: "knowledge-modeling.governance-read",
      requestedSpatialScopeRefs: input.authorization.spatialScopeRefs,
      requestedSourceVersionRefs: [],
    });
  const ownsContext = (input, context) =>
    context.subject.kind === "risk-event"
      ? input.inputSnapshot.schemaVersion === "3" &&
        isDeepStrictEqual(context.subject.riskInput, input.riskInput) &&
        input.spatialScopeRefs?.some((ref) => isDeepStrictEqual(ref, context.spatialScopeRef)) ===
          true
      : input.workItems.some(
          (item) =>
            item.nodeId === context.subject.nodeId &&
            item.spatialScopeRefs.some((ref) => isDeepStrictEqual(ref, context.spatialScopeRef)),
        );
  const readMembers = async (input, snapshot, authorization) => {
    const subjects = new Map();
    for (const binding of snapshot.bindings)
      for (const context of binding.contexts) {
        if (
          context.subject.kind === "process-node"
            ? !isDeepStrictEqual(
                context.subject.processModelReleaseRef,
                input.inputSnapshot.processModelReleaseRef,
              )
            : input.inputSnapshot.schemaVersion !== "3" ||
              !isDeepStrictEqual(context.subject.riskInput, input.riskInput)
        )
          throw new TypeError("PROJECT_RULE_RUNTIME_SUBJECT_MISMATCH");
        const key = canonicalJson(context.subject);
        const group = subjects.get(key) ?? { subject: context.subject, scopes: new Map() };
        group.scopes.set(canonicalJson(context.spatialScopeRef), context.spatialScopeRef);
        subjects.set(key, group);
      }
    const members = [];
    for (const { subject, scopes } of subjects.values()) {
      members.push(
        ...(await ruleStore.readRuntimeRules({
          projectId: input.projectId,
          requestId: input.requestId,
          authorization,
          snapshot,
          ...(subject.kind === "process-node" ? { nodeId: subject.nodeId } : {}),
          subject,
          spatialScopeRefs: [...scopes.values()],
        })),
      );
      if (members.length > 10000) throw new RangeError("project rule runtime member limit");
    }
    return members;
  };
  const resolve = async (input, preparedSupplement) => {
    const original = input.inputSnapshot.projectRuleSnapshot;
    if (!input.projectRuleSupplementRef && !preparedSupplement) return original;
    if (original.schemaVersion !== "2") throw new TypeError("PROJECT_RULE_SUPPLEMENT_REQUIRES_V2");
    const authorization = await readAuthorization(input);
    const chain = preparedSupplement ? [preparedSupplement] : [];
    const seen = new Set();
    let count = preparedSupplement?.members.length ?? 0;
    let reference = input.projectRuleSupplementRef;
    while (reference) {
      const key = canonicalJson(reference);
      if (seen.has(key)) throw new TypeError("PROJECT_RULE_SUPPLEMENT_CYCLE");
      seen.add(key);
      const supplement = await ruleStore.readRuntimeSupplement({
        projectId: input.projectId,
        requestId: input.requestId,
        authorization,
        supplementRef: reference,
      });
      if (!isDeepStrictEqual(supplement.inputSnapshotRef, input.inputSnapshotRef))
        throw new TypeError("PROJECT_RULE_SUPPLEMENT_INPUT_MISMATCH");
      count += supplement.members.length;
      if (count > 10000) throw new RangeError("project rule runtime supplement member limit");
      chain.push(supplement);
      reference = supplement.previousSupplementRef;
    }
    const members = await readMembers(input, original, authorization);
    let snapshot = original;
    for (const supplement of chain.reverse()) {
      const checks = await ruleStore.readManualChecks({
        projectId: input.projectId,
        requestId: input.requestId,
        authorization,
        checkRefs: supplement.members.flatMap((member) => member.checkRefs),
      });
      snapshot = await applyProjectRuleRuntimeSupplementV1({
        snapshot,
        members,
        inputSnapshotRef: input.inputSnapshotRef,
        supplement,
        validateTarget: async (member) => {
          const selected = checks.filter((check) =>
            member.checkRefs.some((ref) => isDeepStrictEqual(check.reference, ref)),
          );
          if (
            new Set(member.checkRefs.map(canonicalJson)).size !== member.checkRefs.length ||
            selected.length !== member.checkRefs.length ||
            selected.some(
              (check) =>
                check.projectId !== input.projectId ||
                !isDeepStrictEqual(check.ruleSetReleaseRef, member.releaseRef) ||
                !isDeepStrictEqual(check.ruleRef, member.ruleRef) ||
                !isDeepStrictEqual(check.targetRef, member.targetRef) ||
                !isDeepStrictEqual(check.spatialScopeRef, member.context.spatialScopeRef) ||
                Date.parse(check.observedAt) !== Date.parse(original.observedAt),
            )
          )
            return false;
          const required = members.find(
            (entry) =>
              entry.scopeId === member.scopeId &&
              isDeepStrictEqual(entry.releaseRef, member.releaseRef) &&
              isDeepStrictEqual(entry.context, member.context) &&
              entry.rule.ruleId === member.ruleRef.entityId &&
              entry.rule.versionId === member.ruleRef.versionId,
          );
          return (
            required?.rule.purpose === "manual-check" &&
            validateTarget({ ...input, member, rule: required.rule, authorization })
          );
        },
      });
    }
    return snapshot;
  };
  return {
    async prepareSupplement(input) {
      const authorization = await readAuthorization(input);
      const snapshot = input.inputSnapshot.projectRuleSnapshot;
      if (snapshot.schemaVersion !== "2")
        throw new TypeError("PROJECT_RULE_SUPPLEMENT_REQUIRES_V2");
      const selected = new Set();
      const members = [];
      const parents = new Map();
      const contextsByManifest = new Map();
      for (const binding of snapshot.bindings)
        for (const context of binding.contexts) {
          const key = canonicalJson(context.requiredManifestRef);
          const matches = contextsByManifest.get(key) ?? [];
          matches.push({ binding, context });
          contextsByManifest.set(key, matches);
        }
      let checkCount = 0;
      for (const selection of input.selections) {
        const key = canonicalJson([selection.requiredManifestRef, selection.ruleRef]);
        if (selected.has(key)) throw new TypeError("PROJECT_RULE_SUPPLEMENT_SELECTION_DUPLICATE");
        selected.add(key);
        checkCount += selection.checkRefs.length;
        if (checkCount > 10000 || selected.size > 10000)
          throw new RangeError("project rule runtime supplement member limit");
        const matches = contextsByManifest.get(canonicalJson(selection.requiredManifestRef)) ?? [];
        if (matches.length !== 1) throw new TypeError("PROJECT_RULE_SUPPLEMENT_MANIFEST_MISMATCH");
        const { binding, context } = matches[0];
        if (!ownsContext(input, context))
          throw new TypeError("PROJECT_RULE_SUPPLEMENT_WORK_ITEM_MISMATCH");
        const checks = await ruleStore.readManualChecks({
          projectId: input.projectId,
          requestId: input.requestId,
          authorization,
          checkRefs: selection.checkRefs,
        });
        const targetRef = checks[0]?.targetRef;
        if (!targetRef || checks.some((check) => !isDeepStrictEqual(check.targetRef, targetRef)))
          throw new TypeError("PROJECT_RULE_SUPPLEMENT_TARGET_MISMATCH");
        members.push({
          scopeId: binding.scopeId,
          releaseRef: binding.releaseRef,
          ruleRef: selection.ruleRef,
          context: {
            subject: context.subject,
            spatialScopeRef: context.spatialScopeRef,
            applicabilitySnapshotRef: context.applicabilitySnapshotRef,
          },
          targetRef,
          checkRefs: selection.checkRefs,
        });
        parents.set(canonicalJson(selection.requiredManifestRef), selection.requiredManifestRef);
      }
      const supplement = ProjectRuleRuntimeSupplementV1Schema.parse({
        schemaVersion: "1",
        projectId: input.projectId,
        inputSnapshotRef: input.inputSnapshotRef,
        ...(input.projectRuleSupplementRef
          ? { previousSupplementRef: input.projectRuleSupplementRef }
          : {}),
        members,
        createdBy: input.actorId,
        createdAt: input.requestedAt,
      });
      await resolve(input, supplement);
      if (input.projectRuleSupplementRef)
        parents.set(canonicalJson(input.projectRuleSupplementRef), input.projectRuleSupplementRef);
      const commandId = `rule-supplement:${sha256CanonicalJson([input.requestId, supplement])}`;
      const result = await artifactStore.put(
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
          purposeCode: PROJECT_RULE_RUNTIME_SUPPLEMENT_PURPOSE_V1,
          mediaType: "application/json",
          parentArtifactRefs: [...parents.values()],
          evidenceReferences: [],
          additionalSpatialScopeRefs: [
            ...new Map(
              members.map((member) => [
                canonicalJson(member.context.spatialScopeRef),
                member.context.spatialScopeRef,
              ]),
            ).values(),
          ].map((scope) => artifactScopeFor(authorization, scope, "rule-supplement")),
          additionalSourceAccessGrantRefs: [],
        }),
        (async function* () {
          yield Buffer.from(JSON.stringify(supplement));
        })(),
      );
      return result.artifactRef;
    },
    resolveRuleSnapshot: async ({ snapshot, ...input }) =>
      resolve({
        ...input,
        inputSnapshot: snapshot,
        projectId: input.authorization.projectId,
        actorId: input.authorization.actorId,
        requestedAt: input.authorization.decidedAt,
      }),
    async inspect(input) {
      const snapshot = await resolve(input);
      if (snapshot.schemaVersion !== "2") throw new TypeError("PROJECT_RULE_RUNTIME_REQUIRES_V2");
      const authorization = await readAuthorization(input);
      const subject = {
        kind: "process-node",
        processModelReleaseRef: input.inputSnapshot.processModelReleaseRef,
        nodeId: input.workItem.nodeId,
      };
      const bindings = selectProjectRuleRuntimeContexts(
        snapshot,
        subject,
        input.workItem.spatialScopeRefs,
      );
      const contexts = bindings.flatMap((binding) => binding.contexts);
      if (
        input.workItem.spatialScopeRefs.some(
          (scope) => !contexts.some((context) => isDeepStrictEqual(context.spatialScopeRef, scope)),
        )
      )
        throw ModuleErrorV1Schema.parse({
          code: "BUSINESS_BLOCKED",
          category: "business-blocked",
          retryable: false,
          stageCode: "risk-identification.plan",
          occurredAt: input.requestedAt,
          causalRunId: input.requestId,
          blockerKind: "project-rule-context-missing",
          blockerRef: input.inputSnapshotRef,
        });
      for (const binding of bindings) {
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
      const readiness = await ruleStore.readRuntimeReadiness({
        projectId: input.projectId,
        requestId: input.requestId,
        authorization,
        snapshot,
        nodeId: input.workItem.nodeId,
        subject,
        spatialScopeRefs: input.workItem.spatialScopeRefs,
      });
      return { ready: readiness.contexts.every((context) => context.ready) };
    },
    async acceptSupplement(input) {
      const authorization = await readAuthorization(input);
      const supplement = await ruleStore.readRuntimeSupplement({
        projectId: input.projectId,
        requestId: input.requestId,
        authorization,
        supplementRef: input.supplementRef,
      });
      if (
        !isDeepStrictEqual(input.supplementRef, input.projectRuleSupplementRef) &&
        !isDeepStrictEqual(supplement.previousSupplementRef, input.projectRuleSupplementRef)
      )
        throw new TypeError("PROJECT_RULE_SUPPLEMENT_BASE_MISMATCH");
      if (supplement.members.some((member) => !ownsContext(input, member.context)))
        throw new TypeError("PROJECT_RULE_SUPPLEMENT_WORK_ITEM_MISMATCH");
      await resolve({ ...input, projectRuleSupplementRef: input.supplementRef });
    },
  };
};

async function* currentRulePublications(store, projectId, requestId, authorization) {
  let afterDefinitionId;
  let count = 0;
  do {
    const page = await store.readPublishedDocuments({
      projectId,
      requestId,
      authorization,
      limit: 128,
      ...(afterDefinitionId ? { afterDefinitionId } : {}),
    });
    count += page.items.length;
    if (count > 10000) throw new RangeError("project rule definition limit");
    yield* page.items;
    if (page.nextCursor && page.nextCursor === afterDefinitionId)
      throw new TypeError("PROJECT_RULE_CATALOG_CURSOR_STALLED");
    afterDefinitionId = page.nextCursor;
  } while (afterDefinitionId);
}

export async function readUnitRuleOptions(store, authorize, command, nodeIds) {
  if (!store) return [];
  const { projectId, actorId, commandId, issuedAt } = command;
  const spatial = command.unit.businessSpatialScopeRef;
  const requestId = commandId + ":unit-rules";
  const authorization = await authorize({
    projectId,
    actorId,
    branch: "knowledge-modeling.governance-read",
    invocationId: requestId,
    requestedAt: issuedAt,
    requestedSpatialScopeRefs: [spatial],
    requestedSourceVersionRefs: [],
  });
  const options = [];
  for await (const { document, releaseRef, publishedAt } of currentRulePublications(
    store,
    projectId,
    requestId,
    authorization,
  )) {
    const scopes = document.availableScopes.filter((scope) =>
      projectRuleScopeCoversSpace(scope, spatial),
    );
    if (!scopes.length) continue;
    const nodes = new Set(scopes.flatMap((scope) => scope.processNodeIds));
    if (nodeIds.some((id) => !nodes.has(id))) continue;
    const ids = new Set(scopes.map((scope) => scope.scopeId));
    const members = document.members.filter((member) => member.scopeIds.some((id) => ids.has(id)));
    const name = members[0]?.name ?? "工程规则";
    options.push({
      releaseRef,
      publishedAt,
      name: `${name}${members.length > 1 ? " 等 " + members.length + " 条" : ""} · ${nodes.size} 个工序`,
    });
  }
  return options;
}

/** I1 只组合领域窄读与 C04，不从组合根读取业务私表。 */
export const createDeploymentGovernedIdentificationInputV2 = ({
  preparationReader,
  knowledgeReader,
  contextSource,
  ruleStore,
  materials,
  frozenFacts,
  artifactStore,
  authorize,
  readRetrievalPolicy,
}) => ({
  async prepare(input) {
    const waiting = (reasonCode) => ({ kind: "waiting", reasonCode });
    if (!ruleStore) return waiting("project-rules-not-ready");
    const preparation = await preparationReader.readExactPreparation({
      projectId: input.projectId,
      actorId: input.actorId,
      requestedAt: input.requestedAt,
      preparationSnapshotRef: input.preparationSnapshotRef,
      requestId: `${input.requestId}:preparation`,
    });
    if (preparation.kind !== "ok") throw preparation.error;
    const snapshot = preparation.snapshot;
    const authorizeRead = (branch, invocationId) =>
      authorize({
        projectId: input.projectId,
        actorId: input.actorId,
        invocationId,
        branch,
        requestedAt: input.requestedAt,
        requestedSpatialScopeRefs: snapshot.spatialScopeRefs,
        requestedSourceVersionRefs: snapshot.sourceVersionRefs,
      });
    const readKnowledge = async (releaseRef, suffix) => {
      const invocationId = `${input.requestId}:${suffix}`;
      const read = await knowledgeReader.readExact({
        projectId: input.projectId,
        actorId: input.actorId,
        requestedAt: input.requestedAt,
        invocationId,
        releaseRef: { kind: "knowledge-release", reference: releaseRef.reference },
        authorization: await authorizeRead("knowledge-modeling.identification-basis", invocationId),
      });
      if (read.kind !== "succeeded") throw read.error;
      return read.read.package;
    };
    const model = await readKnowledge(input.processModelReleaseRef, "process-model");
    const evidenceBase = await readKnowledge(
      input.retrievalEvidenceBaseReleaseRef,
      "evidence-base",
    );
    if (
      model.definitionType !== "process-model" ||
      evidenceBase.definitionType !== "retrieval-evidence-base"
    )
      throw new TypeError("IDENTIFICATION_GOVERNED_BASIS_KIND_MISMATCH");
    const mechanism = await readKnowledge(evidenceBase.riskMechanismReleaseRef, "mechanism");
    if (mechanism.definitionType !== "risk-mechanism")
      throw new TypeError("IDENTIFICATION_GOVERNED_BASIS_KIND_MISMATCH");
    const applicableNodes = new Set(
      processNodeFactsOf({
        nodeIds: model.nodes.map((node) => node.nodeId),
        mechanismNodeIds: new Set(mechanism.mechanisms.flatMap((entry) => entry.nodeIds)),
      })
        .filter((fact) => fact.applicable)
        .map((fact) => fact.nodeId),
    );
    const ruleAuthorization = await authorizeRead(
      "knowledge-modeling.governance-read",
      input.requestId,
    );
    const selected = input.projectRuleReleaseRef ?? snapshot.unitSelection?.projectRuleReleaseRef;
    const bound = new Set(
      (snapshot.unitSelection?.processBindings ?? [])
        .filter(
          (binding) =>
            sameRef(binding.processModelReleaseRef, input.processModelReleaseRef) &&
            applicableNodes.has(binding.nodeId),
        )
        .map((binding) => binding.nodeId),
    );
    const requiredNodes = bound.size ? bound : applicableNodes;
    const scopes = new Map();
    let contextCount = 0;
    for await (const publication of currentRulePublications(
      ruleStore,
      input.projectId,
      input.requestId,
      ruleAuthorization,
    )) {
      if (selected && !sameRef(publication.releaseRef, selected)) continue;
      for (const scope of publication.document.availableScopes) {
        const contexts = scopes.get(scope.scopeId) ?? new Map();
        for (const spatialScopeRef of snapshot.spatialScopeRefs) {
          if (!projectRuleScopeCoversSpace(scope, spatialScopeRef)) continue;
          for (const node of model.nodes) {
            if (!requiredNodes.has(node.nodeId)) continue;
            if (!scope.processNodeIds.includes(node.nodeId)) continue;
            const key = sha256CanonicalJson([node.nodeId, spatialScopeRef]);
            if (!contexts.has(key) && ++contextCount > 10000)
              throw new RangeError("project rule runtime context limit");
            contexts.set(key, { node, spatialScopeRef });
          }
        }
        if (contexts.size) scopes.set(scope.scopeId, contexts);
        if (scopes.size > 512) throw new RangeError("project rule runtime scope limit");
      }
    }
    if (!scopes.size) return waiting("project-rules-not-ready");
    const covered = new Set([...scopes.values()].flatMap((entries) => [...entries.keys()]));
    if (
      [...requiredNodes].some((nodeId) =>
        snapshot.spatialScopeRefs.some(
          (scope) => !covered.has(sha256CanonicalJson([nodeId, scope])),
        ),
      )
    )
      return waiting("project-rules-not-ready");
    const applicability = new Map();
    const runtimeScopes = [];
    for (const [scopeId, entries] of scopes) {
      const contexts = [];
      for (const { node, spatialScopeRef } of entries.values()) {
        const key = sha256CanonicalJson(spatialScopeRef);
        if (!applicability.has(key)) {
          const commandId = `rule-applicability:${sha256CanonicalJson([input.requestId, spatialScopeRef])}`;
          const result = await contextSource.freezeApplicabilitySnapshot({
            commandId,
            idempotencyKey: commandId,
            projectId: input.projectId,
            actorId: input.actorId,
            issuedAt: input.requestedAt,
            authorization: await authorizeRead("engineering-data.source-catalog", commandId),
            projectRevisionRef: snapshot.projectRevisionRef,
            spatialScopeRef,
            formedAt: input.requestedAt,
          });
          if (result.kind === "failed") throw result.error;
          if (result.result.kind !== "applicability-snapshot")
            throw new TypeError("IDENTIFICATION_APPLICABILITY_KIND_MISMATCH");
          applicability.set(key, result.result.snapshot);
        }
        const frozen = applicability.get(key);
        contexts.push({
          subject: {
            kind: "process-node",
            processModelReleaseRef: input.processModelReleaseRef,
            nodeId: node.nodeId,
          },
          spatialScopeRef,
          applicabilitySnapshotRef: frozen.snapshotRef,
          applicability: frozen.applicabilityMetadata,
        });
      }
      runtimeScopes.push({ scopeId, contexts, ...(selected ? { releaseRef: selected } : {}) });
    }
    const runtime = await ruleStore.prepareRuntimeSnapshot({
      projectId: input.projectId,
      requestId: input.requestId,
      projectRevisionRef: snapshot.projectRevisionRef,
      observedAt: input.requestedAt,
      scopes: runtimeScopes,
      authorization: ruleAuthorization,
      resolveTargets: async ({ rule, context }) => {
        const node = model.nodes.find((entry) => entry.nodeId === context.subject.nodeId);
        return processRuleTargets(rule, context.subject, node);
      },
      persistRequiredManifest: async (manifest) => {
        const commandId = `rule-required:${sha256CanonicalJson([input.requestId, manifest])}`;
        const result = await artifactStore.put(
          ArtifactPutCommandV1Schema.parse({
            schemaVersion: "1",
            commandId,
            idempotencyKey: commandId,
            artifactId: commandId,
            projectId: input.projectId,
            actorId: input.actorId,
            issuedAt: input.requestedAt,
            authorization: ruleAuthorization,
            requiredAction: "read-project-business-facts",
            artifactKind: "content",
            purposeCode: "knowledge-modeling.project-rule-required-manifest",
            mediaType: "application/json",
            parentArtifactRefs: [manifest.documentRef],
            evidenceReferences: [],
            additionalSpatialScopeRefs: [
              artifactScopeFor(
                ruleAuthorization,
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
        return result.artifactRef;
      },
    });
    if (runtime.kind !== "prepared") return waiting(runtime.reasonCode);
    if (!materials || !frozenFacts) return waiting("retrieval-index-not-ready");
    const policy = await readRetrievalPolicy({
      ...input,
      policyRef: input.policySet.retrievalPolicyRef,
      identificationPolicySetRef: input.policySet.policySetRef,
    });
    if (!policy) return waiting("retrieval-policy-not-ready");
    const sources = [
      {
        kind: "knowledge",
        ownerScope: { kind: "project", projectId: input.projectId },
        evidenceBaseReleaseRef: input.retrievalEvidenceBaseReleaseRef,
        memberReleaseRefs: {
          riskMechanismRef: {
            kind: "knowledge-release",
            reference: evidenceBase.riskMechanismReleaseRef.reference,
          },
          standardLibraryRef: evidenceBase.standardLibraryReleaseRef,
          caseLibraryRef: evidenceBase.caseLibraryReleaseRef,
        },
      },
    ];
    const publicSource = (publication) => ({
      kind: "published-material",
      ownerScope: { kind: "system" },
      materialId: publication.materialId,
      publicationRef: publication.publicationRef,
      originalRef: publication.originalRef,
      parseResultRef: publication.parseResultRef,
    });
    const selectedPublications = new Set();
    let priorityBasis;
    if (policy.rankingMode === "priority-pools") {
      const standards = await readKnowledge(evidenceBase.standardLibraryReleaseRef, "standards");
      if (standards.definitionType !== "standard-library")
        throw new TypeError("IDENTIFICATION_GOVERNED_BASIS_KIND_MISMATCH");
      const adoptions = [];
      let after;
      for (;;) {
        const page = await materials.adoptionStore.readCompilationAdoptions({
          projectId: input.projectId,
          spatialScopeRefs: snapshot.spatialScopeRefs,
          observedAt: input.requestedAt,
          after,
          limit: 50,
        });
        for (const adoption of page) {
          const publication = await materials.publications.readPublication(adoption.publicationRef);
          if (
            publication?.status !== "published" ||
            !sameRef(publication.originalRef, adoption.originalRef)
          )
            return waiting("retrieval-index-not-ready");
          const key = canonicalJson(publication.publicationRef);
          if (!selectedPublications.has(key)) sources.push(publicSource(publication));
          selectedPublications.add(key);
          adoptions.push({
            adoptionRef: { entityId: adoption.adoptionId, versionId: String(adoption.revision) },
            publicationRef: adoption.publicationRef,
            spatialScopeIds: adoption.spatialScopeRefs.map((scope) => scope.reference.entityId),
          });
          if (sources.length > policy.memberLimit || adoptions.length > 10000)
            throw new RangeError("RETRIEVAL_GENERATION_LIMIT");
        }
        if (page.length < 50) break;
        const next = page.at(-1).adoptionId;
        if (after === next) throw new TypeError("MATERIAL_ADOPTION_CURSOR_STALLED");
        after = next;
      }
      priorityBasis = {
        adoptions,
        scopes: snapshot.spatialScopeRefs.map((scope) => ({
          spatialScopeId: scope.reference.entityId,
          applicability: applicability.get(sha256CanonicalJson(scope)).applicabilityMetadata,
        })),
        standards: standards.entries.map(({ entryId, applicability }) => ({
          entryId,
          applicability,
        })),
        mechanisms: mechanism.mechanisms.map(({ mechanismId, nodeIds }) => ({
          entryId: mechanismId,
          nodeIds,
        })),
      };
    }
    let cursor;
    let scanned = 0;
    do {
      const page = await materials.catalogReader.read({
        principal: { actorId: input.actorId },
        ownerScope: { kind: "system" },
        invocationId: `${input.requestId}:public-catalog`,
        query: { limit: 50, ...(cursor ? { cursor } : {}) },
      });
      scanned += 50;
      if (scanned > 10000) throw new RangeError("public material catalog limit");
      for (const entry of page.items) {
        const publication = entry.publication;
        if (publication?.status !== "published") continue;
        if (selectedPublications.has(canonicalJson(publication.publicationRef))) continue;
        sources.push(publicSource(publication));
        if (sources.length > policy.memberLimit) throw new RangeError("RETRIEVAL_GENERATION_LIMIT");
      }
      if (page.nextCursor && page.nextCursor === cursor)
        throw new TypeError("MATERIAL_CATALOG_CURSOR_STALLED");
      cursor = page.nextCursor;
    } while (cursor);
    try {
      const frozen = await frozenFacts.freezeVisibleMembers({
        projectId: input.projectId,
        actorId: input.actorId,
        invocationId: `${input.requestId}:visible-members`,
        requestedAt: input.requestedAt,
        authorization: await authorizeRead(
          "knowledge-modeling.hybrid-evidence",
          `${input.requestId}:visible-members`,
        ),
        policy,
        sources,
        ...(priorityBasis === undefined ? {} : { priorityBasis }),
      });
      return {
        kind: "prepared",
        context: {
          retrievalVisibleMembersRef: frozen.visibleMembersRef,
          projectRuleSnapshot: runtime.snapshot,
        },
        readiness: runtime.readiness,
      };
    } catch (error) {
      if (error instanceof TypeError && error.message === "RETRIEVAL_VISIBLE_MEMBERS_EMPTY")
        return waiting("retrieval-no-visible-members");
      if (error instanceof TypeError && error.message === "RETRIEVAL_GENERATION_NOT_READY")
        return waiting("retrieval-index-not-ready");
      throw error;
    }
  },
});

const policyResolverFor = (projects, policyType) => ({
  resolveExact: async (input) => {
    const project = projects.get(input.projectId);
    if (project === undefined || input.authorization?.projectId !== input.projectId)
      return undefined;
    return project.policies[policyType];
  },
});

const readGraphPolicy = (project, input, catalog) => {
  const current = project.policies["identification-graph"];
  const ref = input.identificationPolicySetRef?.reference;
  return !ref || sameRef(ref, current.policySetRef)
    ? current
    : catalog?.tryResolve?.({
        projectId: input.projectId,
        policyType: "identification-graph",
        policyRef: ref,
      });
};

const readBaseRetrieval = (project, graph, projectId, catalog) => {
  const current = project.policies["hybrid-retrieval"];
  return sameRef(graph.retrievalPolicyRef, current.policyRef)
    ? current
    : catalog?.tryResolve?.({
        projectId,
        policyType: "hybrid-retrieval",
        policyRef: graph.retrievalPolicyRef,
      });
};

const policyReaderFor = (projects, workflowGovernance, catalog) => ({
  resolveExact: async (input) => {
    const project = projects.get(input.projectId);
    if (!project) return undefined;
    const graph = readGraphPolicy(project, input, catalog);
    const base = graph && readBaseRetrieval(project, graph, input.projectId, catalog);
    if (!base) return undefined;
    if (workflowGovernance) return workflowGovernance.exactRetrievalPolicy(input.policyRef, base);
    return sameRef(input.policyRef, base.policyRef) ? base : undefined;
  },
});

const identificationPolicySetProvider = (projects) => ({
  resolveExact: async (input) => {
    const project = projects.get(input.projectId);
    if (project === undefined || input.authorization?.projectId !== input.projectId)
      return undefined;
    return project.policies["identification-graph"].policySetRef;
  },
});

const graphPolicyProvider = (projects, workflowGovernance, catalog) => ({
  resolveExact: async (input) => {
    const project = projects.get(input.projectId);
    if (project === undefined || input.authorization?.projectId !== input.projectId)
      return undefined;
    const base = readGraphPolicy(project, input, catalog);
    if (!base || !input.runRef || !workflowGovernance) return base;
    const retrievalBase = readBaseRetrieval(project, base, input.projectId, catalog);
    if (!retrievalBase) return undefined;
    const retrieval = await workflowGovernance.activeRetrievalPolicy(
      input.projectId,
      input.runRef.reference.entityId,
      retrievalBase,
    );
    return { ...base, retrievalPolicyRef: retrieval.policyRef };
  },
});

export const createRiskCandidatePolicyProviderV1 = (projects, catalog) => {
  const matchingGraph = (project, input) => {
    if (!input.policySetRef) return false;
    const current = project.policies["identification-graph"];
    if (sameRef(input.policySetRef, current.policySetRef)) return true;
    const original = readGraphPolicy(
      project,
      {
        ...input,
        identificationPolicySetRef: input.policySetRef,
      },
      catalog,
    );
    return (
      original !== undefined &&
      isDeepStrictEqual(
        {
          ...original,
          policySetRef: current.policySetRef,
          retrievalPolicyRef: current.retrievalPolicyRef,
        },
        current,
      )
    );
  };
  const member = (input, policyRef, expectedRef, policy) => {
    const project = projects.get(input.projectId);
    if (
      project === undefined ||
      !matchingGraph(project, input) ||
      !sameRef(policyRef, expectedRef) ||
      !sameRef(policyRef, policy.policyRef)
    ) {
      return undefined;
    }
    return policy;
  };
  return {
    resolveGeneration: async (input) => {
      const project = projects.get(input.projectId);
      if (
        project === undefined ||
        !matchingGraph(project, input) ||
        !sameRef(
          input.modelDeploymentRef,
          project.policies["identification-graph"].modelDeploymentRef,
        ) ||
        !sameRef(
          input.promptTemplateRef,
          project.policies["identification-graph"].promptTemplateRef,
        )
      ) {
        return undefined;
      }
      return project.policies["risk-candidate"].generation;
    },
    resolveValidation: async (input) => {
      const project = projects.get(input.projectId);
      return project === undefined
        ? undefined
        : member(
            input,
            input.repairPolicyRef,
            project.policies["identification-graph"].repairPolicyRef,
            project.policies["risk-candidate"].validation,
          );
    },
    resolveMerge: async (input) => {
      const project = projects.get(input.projectId);
      return project === undefined
        ? undefined
        : member(
            input,
            input.mergePolicyRef,
            project.policies["identification-graph"].mergePolicyRef,
            project.policies["risk-candidate"].merge,
          );
    },
    resolveConfidence: async (input) => {
      const project = projects.get(input.projectId);
      return project === undefined
        ? undefined
        : member(
            input,
            input.confidencePolicyRef,
            project.policies["identification-graph"].confidencePolicyRef,
            project.policies["risk-candidate"].confidence,
          );
    },
    resolveForcedReview: async (input) => {
      const project = projects.get(input.projectId);
      return project === undefined
        ? undefined
        : member(
            input,
            input.forcedReviewPolicyRef,
            project.policies["identification-graph"].forcedReviewPolicyRef,
            project.policies["risk-candidate"].forcedReview,
          );
    },
  };
};

const deferredPort = (name, methods) => {
  const binding = new SingleBindingV1(name);
  const port = Object.fromEntries(
    methods.map((method) => [method, (...args) => binding.useMethod(method, ...args)]),
  );
  return {
    port,
    get isBound() {
      return binding.isBound;
    },
    bind(value) {
      required(value, name);
      for (const method of methods) requiredMethod(value, name, method);
      binding.bind(value);
    },
  };
};

/** C24 route-set 窄读：先签原 run-read 分支，再按精确登记取得 C04 artifactRef。 */
export const createDeploymentAcceptanceRoutesV1 = ({
  resultStore,
  artifactStore,
  authorizeDownstream,
}) => {
  requiredMethod(resultStore, "resultStore", "readResult");
  requiredMethod(artifactStore, "artifactStore", "open");
  requiredMethod({ authorizeDownstream }, "authorizeDownstream", "authorizeDownstream");
  const reader = createDeploymentAcceptanceRouteReaderV1({
    artifactStore,
    parseRoutes: (raw) => {
      const parsed = AcceptanceRouteSetV1Schema.safeParse(raw);
      return parsed.success ? parsed.data : undefined;
    },
  });

  return {
    async readRoutes(input) {
      const ref = input.acceptanceRouteSetRef;
      if (
        input.projectId !== input.authorization?.projectId ||
        input.actorId !== input.authorization?.actorId ||
        ref?.kind !== "acceptance-route-set" ||
        typeof ref.reference?.entityId !== "string" ||
        typeof ref.reference?.versionId !== "string"
      ) {
        return undefined;
      }

      let authorization;
      try {
        authorization = await authorizeDownstream({
          projectId: input.projectId,
          actorId: input.actorId,
          branch: "risk-identification.run-read",
          invocationId: `c24-result-row:${input.projectId}:acceptance-route-set:${ref.reference.entityId}:${ref.reference.versionId}`,
          requestedSpatialScopeRefs: input.authorization.spatialScopeRefs,
          requestedSourceVersionRefs: [],
        });
      } catch (error) {
        if (error instanceof DeploymentAuthorizationError) return undefined;
        throw error;
      }
      if (
        authorization === undefined ||
        authorization.projectId !== input.projectId ||
        authorization.actorId !== input.actorId ||
        !authorization.grantedActions.includes("read-project-business-facts")
      ) {
        return undefined;
      }

      const row = await resultStore.readResult({
        projectId: input.projectId,
        resultKind: "acceptance-route-set",
        resultId: ref.reference.entityId,
        resultVersionId: ref.reference.versionId,
      });
      if (
        row === undefined ||
        row.projectId !== input.projectId ||
        row.resultKind !== "acceptance-route-set" ||
        row.resultId !== ref.reference.entityId ||
        row.resultVersionId !== ref.reference.versionId ||
        row.acceptanceRouteSetRef?.kind !== "acceptance-route-set" ||
        row.acceptanceRouteSetRef.reference.entityId !== ref.reference.entityId ||
        row.acceptanceRouteSetRef.reference.versionId !== ref.reference.versionId ||
        row.artifactRef?.kind !== "content-artifact"
      ) {
        return undefined;
      }
      const expectedRef = acceptanceRouteSetRefFor({
        projectId: row.projectId,
        workPlanEntityId: row.workPlanRef.reference.entityId,
        requestDigest: row.requestDigest,
      });
      if (
        expectedRef.reference.entityId !== ref.reference.entityId ||
        expectedRef.reference.versionId !== ref.reference.versionId
      ) {
        return undefined;
      }

      let routeSet;
      try {
        routeSet = await reader.readRoutes({
          projectId: input.projectId,
          artifactRef: row.artifactRef.reference,
          authorization,
        });
      } catch (error) {
        if (
          error instanceof ArtifactStoreError &&
          (error.code === "ARTIFACT_ACCESS_DENIED" || error.code === "ARTIFACT_REFERENCE_NOT_FOUND")
        ) {
          return undefined;
        }
        throw error;
      }
      return routeSet?.projectId === input.projectId &&
        routeSet.workPlanRef.reference.entityId === row.workPlanRef.reference.entityId &&
        routeSet.workPlanRef.reference.versionId === row.workPlanRef.reference.versionId &&
        routeSet.mergePlanRef.reference.entityId === row.mergePlanRef.reference.entityId &&
        routeSet.mergePlanRef.reference.versionId === row.mergePlanRef.reference.versionId
        ? routeSet.routes
        : undefined;
    },
  };
};

/**
 * C37 IP-05 的识别生产组合：只装配已发布工厂和宿主 capability ports。
 * 构造引用环在所有工厂完成后一次绑定；调用方须在 API 监听或 Worker claim 前调用 assertReady。
 */
export const createDeploymentIdentificationV1 = (options) => {
  required(options, "options");
  const foundation = required(options.foundation, "foundation");
  const config = required(foundation.config, "foundation.config");
  const db = required(foundation.runtime?.db, "foundation.runtime.db");
  const transactionUnit = required(foundation.transactionUnit, "foundation.transactionUnit");
  const access = requiredMethod(foundation.access, "foundation.access", "authorize");
  requiredMethod(foundation.access, "foundation.access", "verify");
  const artifactStore = requiredMethod(foundation.artifactStore, "foundation.artifactStore", "put");
  requiredMethod(foundation.artifactStore, "foundation.artifactStore", "open");
  required(foundation.referenceGuard, "foundation.referenceGuard");
  required(foundation.monitoringStore, "foundation.monitoringStore");
  const contextSource = required(foundation.contextSource, "foundation.contextSource");
  const registry = requiredMethod(options.registry, "registry", "register");
  const modelGateway = required(options.modelGateway, "modelGateway");
  const checkpointer = required(options.checkpointer, "checkpointer");
  const idempotentConsumer = required(options.idempotentConsumer, "idempotentConsumer");
  const resolveDeploymentPolicies = requiredMethod(
    options.resolveDeploymentPolicies,
    "resolveDeploymentPolicies",
    "resolveProject",
  );
  const deploymentAuthorization = requiredMethod(
    options.deploymentAuthorization,
    "deploymentAuthorization",
    "authorizeBusinessAction",
  );

  const authorization = required(options.authorization, "authorization");
  const resolveCleaningStartAuthorizationInvocation = requiredMethod(
    authorization,
    "authorization",
    "resolveCleaningStartAuthorizationInvocation",
  ).resolveCleaningStartAuthorizationInvocation;
  const resolveKnowledgeAuthorizationSource = requiredMethod(
    authorization,
    "authorization",
    "resolveKnowledgeAuthorizationSource",
  ).resolveKnowledgeAuthorizationSource;
  const authorizeHybridRetrievalProjection = requiredMethod(
    authorization,
    "authorization",
    "authorizeHybridRetrievalProjection",
  ).authorizeHybridRetrievalProjection;
  const identificationContextAuthorization = requiredMethod(
    authorization.identificationContext,
    "authorization.identificationContext",
    "issueReadContext",
  );
  requiredMethod(
    identificationContextAuthorization,
    "authorization.identificationContext",
    "verifyCurrent",
  );
  const riskCandidateAuthorization = required(
    authorization.riskCandidateFinalization,
    "authorization.riskCandidateFinalization",
  );
  const graphAuthorization = required(
    authorization.identificationGraph,
    "authorization.identificationGraph",
  );
  requiredMethod(graphAuthorization.request, "authorization.identificationGraph.request", "verify");
  requiredMethod(graphAuthorization, "authorization.identificationGraph", "authorizeDownstream");
  requiredMethod(graphAuthorization, "authorization.identificationGraph", "issueReadContext");
  requiredMethod(
    graphAuthorization.runtime,
    "authorization.identificationGraph.runtime",
    "verifyCurrent",
  );
  const recoveryAuthorization = requiredMethod(
    authorization.identificationGraph,
    "authorization.identificationGraph",
    "resolveRecoveryAuthorization",
  ).resolveRecoveryAuthorization;

  const review = required(options.review, "review");
  const approval = requiredMethod(options.approval, "approval", "submit");
  requiredMethod(approval, "approval", "decide");
  requiredMethod(
    review.pendingReviewReader,
    "review.pendingReviewReader",
    "readPendingIdentificationReview",
  );
  requiredMethod(review.decisionReader, "review.decisionReader", "readIdentificationGroupDecision");
  const scoringBasisResolver = requiredMethod(
    options.scoringBasisResolver,
    "scoringBasisResolver",
    "resolve",
  );
  const agentTaskFailureEvidenceReader = requiredMethod(
    options.agentTaskFailureEvidenceReader,
    "agentTaskFailureEvidenceReader",
    "readTerminalFailure",
  );
  const qualityGate = requiredMethod(options.qualityGate, "qualityGate", "evaluate");
  const acceptanceRoutes = required(options.acceptanceRoutes, "acceptanceRoutes");

  const projectBindings = required(config.projectBindings, "config.projectBindings");
  if (projectBindings.length === 0)
    throw new TypeError("DEPLOYMENT_IDENTIFICATION_PROJECT_BINDINGS_REQUIRED");
  const projects = new Map();
  for (const binding of projectBindings) {
    if (projects.has(binding.projectId))
      throw new TypeError("DEPLOYMENT_IDENTIFICATION_PROJECT_DUPLICATE");
    const project = resolveDeploymentPolicies.resolveProject(binding.projectId);
    if (project.binding.projectId !== binding.projectId) {
      throw new TypeError("DEPLOYMENT_IDENTIFICATION_POLICY_PROJECT_MISMATCH");
    }
    projects.set(binding.projectId, project);
  }

  for (const policyType of ["cleaning", "knowledge-validation", "retrieval-review"]) {
    const bodies = [...projects.values()].map((project) => {
      const body = { ...project.policies[policyType] };
      delete body.projectId;
      return body;
    });
    if (bodies.some((body) => !isDeepStrictEqual(body, bodies[0]))) {
      throw new TypeError(`DEPLOYMENT_SHARED_AGENT_POLICY_MISMATCH:${policyType}`);
    }
  }

  const retrievalBudgetPolicyRefs = projectBindings.map(
    (binding) => binding.retrievalBudgetPolicyRef,
  );
  if (retrievalBudgetPolicyRefs.some((ref) => !sameRef(ref, retrievalBudgetPolicyRefs[0]))) {
    throw new TypeError("DEPLOYMENT_IDENTIFICATION_RETRIEVAL_BUDGET_POLICY_MISMATCH");
  }

  const commonPolicies = [...projects.values()][0].policies;
  const cleaningRetrieval = deferredPort("C15→C20 retrieve", ["retrieve"]);
  const retrievalInput = deferredPort("C20→C21 queryInputReader", ["readExact"]);
  const contextInput = deferredPort("C21←C24 contextInputReader", ["readExact"]);
  const workPlan = deferredPort("C22←C24 workPlanReader", ["readExact"]);

  const knowledgeGovernanceRead = createPostgresKnowledgeGovernanceReadAdapter({
    db,
    access,
    artifactStore,
    readManifest: required(foundation.readArtifactManifest, "foundation.readArtifactManifest"),
    authorizeDownstream: graphAuthorization.authorizeDownstream,
  });
  const riskIdentificationRead = createPostgresRiskIdentificationReadAdapter({
    projectRules: options.projectRules?.store,
    db,
    artifactStore,
    authorization: access,
    knowledgeGovernanceRead,
    authorizeKnowledgeRead: graphAuthorization.authorizeDownstream,
  });

  const { cleaning, knowledge } = createDeploymentGovernanceCompositionV1({
    foundation,
    registry,
    review: review.port,
    policies: commonPolicies,
    authorization: {
      resolveCleaningStartAuthorizationInvocation,
      resolveKnowledgeAuthorizationSource,
    },
    assessmentConfigurationPolicy: required(
      options.assessmentConfigurationPolicy,
      "assessmentConfigurationPolicy",
    ),
    scoringRulesPolicy: required(options.scoringRulesPolicy, "scoringRulesPolicy"),
    assessmentBasisResolver: scoringBasisResolver,
    retrievalDelegate: cleaningRetrieval.port,
    policySetProvider: identificationPolicySetProvider(projects),
    agentTaskFailureEvidenceReader,
  });

  const retrievalStoreOptions = { db, transactionUnit };
  const retrievalStoreReader = new PostgresRetrievalAdapter(retrievalStoreOptions);
  const retrieval = createHybridRetrievalProjectionComposition({
    generationStore: retrievalStoreOptions,
    qdrant: {
      baseUrl: config.qdrant.baseUrl,
      requestTimeoutMs: config.qdrant.requestTimeoutMs,
    },
    transactionUnit,
    idempotentConsumer,
    sourceFacts: {
      readVisibleEntries: (input) => knowledge.adapter.readVisibleEntries(input),
      readExact: async (input) =>
        knowledge.adapter.readExact({
          ...input,
          authorization: await authorization.authorizeIdentificationReleaseRead(input),
        }),
    },
    modelGateway,
    artifactStore,
    policyProvider: policyResolverFor(projects, "hybrid-retrieval"),
    qualityGate,
    queryInputReader: retrievalInput.port,
    authorize: authorizeHybridRetrievalProjection,
    ...(options.materials
      ? {
          shared: {
            materials: options.materials.retrievalSource,
            budgetPolicyRef: resolveDeploymentPolicies.publicRetrieval?.budgetPolicyRef,
            authorize: async ({ eventId, publicationRef, authorizationContextRef }) => {
              if (!resolveDeploymentPolicies.publicRetrieval)
                throw new TypeError("PUBLIC_RETRIEVAL_NOT_CONFIGURED");
              const publication =
                await options.materials.publications.readPublication(publicationRef);
              if (!publication || publication.status !== "published")
                throw new TypeError("PUBLICATION_UNAVAILABLE");
              const original = await access.readMaterialAccessDecision(authorizationContextRef);
              if (
                !original ||
                !original.materialIds.includes(publication.materialId) ||
                !(await access.verifyMaterialAccessDecision(original, eventId))
              )
                throw new TypeError("PUBLICATION_AUTHORIZATION_DENIED");
              return (
                await access.authorizeMaterialBusinessAction({
                  principal: { actorId: original.context.actorId },
                  ownerScope: { kind: "system" },
                  action: "read-source-content-and-originals",
                  materialIds: [publication.materialId],
                  invocationId: eventId,
                })
              ).context;
            },
            resolveMaterialPolicy: async () => resolveDeploymentPolicies.publicRetrieval?.policy,
          },
        }
      : {}),
    budgetPolicyRef: retrievalBudgetPolicyRefs[0],
  });

  const preparationReader = new PostgresIdentificationPreparationKnowledgeReader({
    narrowRead: { preparationRead: cleaning.store, engineeringData: contextSource },
    authorize: graphAuthorization.authorizeDownstream,
    artifactStore,
  });
  const governedRules = options.projectRules?.store
    ? createDeploymentGovernedRuleRuntimeV2({
        ruleStore: options.projectRules.store,
        artifactStore,
        authorize: graphAuthorization.authorizeDownstream,
        validateTarget: createDeploymentRuleTargetReaderV2({
          knowledgeReader: knowledge.adapter,
          authorize: graphAuthorization.authorizeDownstream,
          monitoringStore: foundation.monitoringStore,
          riskInputFacts: foundation.riskInputFacts,
          contextSource,
        }),
      })
    : undefined;

  const context = createIdentificationContextComposition({
    ...(retrieval.sharedFacts && governedRules
      ? {
          shared: {
            facts: retrieval.sharedFacts,
            readSiteEvidence: (input) => preparationReader.readSiteEvidence(input),
            authorizeReviewInputs: createReviewInputAuthorizer(
              foundation.readArtifactManifest,
              graphAuthorization.authorizeDownstream,
            ),
            resolveRuleSnapshot: governedRules.resolveRuleSnapshot,
            async readRuleExecution({
              snapshot,
              inputSnapshotRef,
              ruleFactSetRef,
              nodeId,
              spatialScopeRefs,
              authorization,
              requestId,
            }) {
              if (!options.ruleFacts?.readExecution)
                throw new TypeError("RULE_FACT_RUNTIME_UNAVAILABLE");
              return options.ruleFacts.readExecution({
                projectId: authorization.projectId,
                actorId: authorization.actorId,
                inputSnapshot: snapshot,
                inputSnapshotRef,
                ...(ruleFactSetRef ? { ruleFactSetRef } : {}),
                workItem: { nodeId, spatialScopeRefs },
                authorization,
                requestId,
                requestedAt: authorization.decidedAt,
              });
            },
            async readRules({ snapshot, nodeId, spatialScopeRefs, authorization, requestId }) {
              const decision = await access.authorizeBusinessAction({
                actorId: authorization.actorId,
                projectId: authorization.projectId,
                actions: ["read-project-business-facts"],
                branch: "knowledge-modeling.governance-read",
                invocationId: requestId,
                requestedSpatialScopeRefs: authorization.spatialScopeRefs,
                requestedSourceVersionRefs: [],
              });
              return options.projectRules.store.readRuntimeRules({
                projectId: authorization.projectId,
                requestId,
                nodeId,
                snapshot: snapshot.projectRuleSnapshot,
                subject: {
                  kind: "process-node",
                  processModelReleaseRef: snapshot.processModelReleaseRef,
                  nodeId,
                },
                spatialScopeRefs,
                authorization: decision.context,
              });
            },
            async checkRules({ snapshot, nodeId, spatialScopeRefs, authorization, requestId }) {
              const decision = await access.authorizeBusinessAction({
                actorId: authorization.actorId,
                projectId: authorization.projectId,
                actions: ["read-project-business-facts"],
                branch: "knowledge-modeling.governance-read",
                invocationId: requestId,
                requestedSpatialScopeRefs: authorization.spatialScopeRefs,
                requestedSourceVersionRefs: [],
              });
              const bindings =
                snapshot.projectRuleSnapshot.schemaVersion === "2"
                  ? selectProjectRuleRuntimeContexts(
                      snapshot.projectRuleSnapshot,
                      {
                        kind: "process-node",
                        processModelReleaseRef: snapshot.processModelReleaseRef,
                        nodeId,
                      },
                      spatialScopeRefs,
                    )
                  : snapshot.projectRuleSnapshot.bindings;
              for (const binding of bindings) {
                const result = await options.projectRules.store.checkRuntimeSources({
                  projectId: authorization.projectId,
                  requestId: `${requestId}:${binding.scopeId}`,
                  authorization: decision.context,
                  releaseRef: binding.releaseRef,
                  scopeId: binding.scopeId,
                  phase: "in-flight",
                });
                if (!result.ready) return false;
              }
              if (snapshot.projectRuleSnapshot.schemaVersion === "2") {
                const readiness = await options.projectRules.store.readRuntimeReadiness({
                  projectId: authorization.projectId,
                  requestId,
                  nodeId,
                  snapshot: snapshot.projectRuleSnapshot,
                  subject: {
                    kind: "process-node",
                    processModelReleaseRef: snapshot.processModelReleaseRef,
                    nodeId,
                  },
                  spatialScopeRefs,
                  authorization: decision.context,
                });
                return readiness.contexts.every((context) => context.ready);
              }
              return true;
            },
          },
        }
      : {}),
    db,
    transactionUnit,
    artifactStore,
    inputReader: contextInput.port,
    authorization: identificationContextAuthorization,
    knowledgeReader: knowledge.adapter,
    hybridPolicy: policyReaderFor(
      projects,
      foundation.workflowGovernance,
      resolveDeploymentPolicies.reader,
    ),
    hybridStore: retrievalStoreReader,
    retrievalService: retrieval.retrievalDelegate,
    taskReader: cleaning.agentTaskAdapter,
    reviewPolicy: commonPolicies["retrieval-review"],
    registry,
  });

  const candidate = createRiskCandidateFinalizationComposition({
    db,
    transactionUnit,
    artifactStore,
    modelGateway,
    readWorkflowPrompt:
      foundation.workflowGovernance &&
      (async (input) => {
        const task = await cleaning.agentTaskAdapter.getTask(input.modelContext.reviewTaskRef);
        return (
          task &&
          foundation.workflowGovernance.readCandidatePrompt(
            input.projectId,
            task.envelope.parentRunRef.reference.entityId,
          )
        );
      }),
    approval,
    modelContextReader: context.modelContextReader,
    workPlanReader: workPlan.port,
    policyProvider: createRiskCandidatePolicyProviderV1(projects, resolveDeploymentPolicies.reader),
    reviewDecisionReader: review.decisionReader,
    authorization: riskCandidateAuthorization,
    // 机械接线：单 loop 生成保险丝只从统一 harness 策略精确解析，不在装配复制数值。
    harnessPolicy: {
      read: async ({ policyRef }) => {
        try {
          return resolveDeploymentPolicies.reader.resolveHarnessPolicy(policyRef);
        } catch {
          return undefined;
        }
      },
    },
  });

  const humanReview = createIdentificationHumanReviewComposition({
    pendingReviewReader: review.pendingReviewReader,
    reviewRevision: candidate.service,
    approval,
  });

  const graph = createIdentificationGraphComposition({
    ...(options.ruleFacts ? { ruleFacts: options.ruleFacts } : {}),
    ...(governedRules ? { governedRules } : {}),
    governedInput: createDeploymentGovernedIdentificationInputV2({
      preparationReader,
      knowledgeReader: knowledge.adapter,
      contextSource,
      ruleStore: options.projectRules?.store,
      materials: options.materials,
      frozenFacts: retrieval.sharedFacts,
      artifactStore,
      authorize: graphAuthorization.authorizeDownstream,
      readRetrievalPolicy: policyReaderFor(
        projects,
        foundation.workflowGovernance,
        resolveDeploymentPolicies.reader,
      ).resolveExact,
    }),
    db,
    transactionUnit,
    artifactStore,
    authorization: graphAuthorization.request,
    runtimeAuthorization: graphAuthorization.runtime,
    authorizeDownstream: graphAuthorization.authorizeDownstream,
    issueReadContext: graphAuthorization.issueReadContext,
    checkpointer,
    policyProvider: graphPolicyProvider(
      projects,
      foundation.workflowGovernance,
      resolveDeploymentPolicies.reader,
    ),
    freezeWorkflow: foundation.workflowGovernance?.freeze,
    reviewPolicy: async () => commonPolicies["retrieval-review"],
    basisResolver: knowledge.adapter,
    preparationReader,
    knowledgeReleaseReader: knowledge.adapter,
    contextService: context.service,
    agentTasks: cleaning.agentTaskAdapter,
    agentTaskReader: cleaning.agentTaskAdapter,
    finalizationService: candidate.service,
    reviewDecisionReader: review.decisionReader,
    acceptanceRoutes,
    recoveryConsumer: idempotentConsumer,
    recoveryAuthorization,
  });

  const delegateBindings = [
    [cleaningRetrieval, retrieval.retrievalDelegate],
    [retrievalInput, context.queryInputReader],
    [contextInput, graph.adapter.contextInputReader],
    [workPlan, graph.adapter.workPlanReader],
  ];
  for (const [slot, target] of delegateBindings) {
    if (slot.isBound) throw new TypeError("DEPLOYMENT_IDENTIFICATION_DELEGATE_ALREADY_BOUND");
    required(target, "identification delegate target");
  }
  for (const [slot, target] of delegateBindings) slot.bind(target);

  const assertReady = () => {
    if (delegateBindings.some(([slot]) => !slot.isBound)) {
      throw new TypeError("DEPLOYMENT_IDENTIFICATION_DELEGATES_NOT_READY");
    }
    return result;
  };

  const result = {
    compositions: { cleaning, knowledge, retrieval, context, candidate, humanReview, graph },
    api: {
      riskIdentification: {
        plan: (command) => graph.adapter.readRegisteredWorkPlan(command),
        analyze: (command) => candidate.service.analyze(command),
        ...createApprovalFinalizationPortV1({
          access,
          approval,
          verifyApprovalTarget: (command) => candidate.service.verifyApprovalTarget(command),
          finalize: (command) => candidate.service.finalize(command),
        }),
      },
      identificationSupplement: createIdentificationSupplementPortV1(
        cleaning.agentTaskAdapter,
        candidate.service,
      ),
      riskIdentificationRead,
      knowledgeModeling: knowledge.adapter,
      systemKnowledgeGovernance: knowledge.systemKnowledgeGovernance,
    },
    capabilities: { deploymentAuthorization },
    worker: {
      agentTasks: cleaning.agentTaskAdapter,
      handlers: {
        ...(options.materials && resolveDeploymentPolicies.publicRetrieval
          ? {
              "materials.material-index-requested.v1": (event) =>
                retrieval.projectionHandler.handle(event),
            }
          : {}),
        "knowledge.identification-basis-published.v1": (event) =>
          retrieval.projectionHandler.handle(event),
        "approval.decided.v1": graph.consumeRecoveryEvent,
      },
    },
    readers: {
      preparation: cleaning.store,
      preparationKnowledge: preparationReader,
      knowledgeRelease: knowledge.adapter,
      identificationContext: context.adapter,
      identificationContextService: context.service,
      workPlan: graph.adapter.workPlanReader,
      riskIdentification: riskIdentificationRead,
    },
    assertReady,
  };
  return assertReady();
};
