#!/usr/bin/env node
/**
 * C37 D-08/D-09：维护窗口内的同机逻辑副本编排。
 *
 * 顺序不可颠倒（D-09 固定）：
 *   授权与容量 → 停写回执 → 逐工程 C04 哈希清单 → 完整数据库逻辑导出
 *   → 复制全部耐久工件（含本批清单）→ 耐久发布 descriptor。
 *
 * 先 dump 再登记清单会产生不自洽的恢复点；只复制可见文件会漏掉不可见引用。
 * 本模块只编排与判定，绝不代替所属模块执行 SQL 或文件操作。
 */
import { createHash, randomUUID } from "node:crypto";
import { link, open, readFile, unlink } from "node:fs/promises";
import { dirname } from "node:path";
import {
  DeploymentConfigV1Schema,
  LogicalBackupDescriptorV1Schema,
} from "../../packages/adapters/dist/deployment/schema.js";

export const BACKUP_ERROR_V1 = {
  notQuiesced: "BACKUP_NOT_QUIESCED",
  writerUnknown: "BACKUP_WRITER_UNKNOWN",
  authorizationIncomplete: "BACKUP_AUTHORIZATION_INCOMPLETE",
  capacityInsufficient: "BACKUP_CAPACITY_INSUFFICIENT",
  manifestNotConsumed: "BACKUP_MANIFEST_NOT_CONSUMED",
  copyFailed: "BACKUP_COPY_FAILED",
  descriptorNotDurable: "BACKUP_DESCRIPTOR_NOT_DURABLE",
  idempotencyConflict: "BACKUP_IDEMPOTENCY_CONFLICT",
};

export class BackupError extends Error {
  constructor(code, detail = "") {
    super(code);
    this.name = "BackupError";
    this.code = code;
    this.detail = detail;
  }
}

/** 副本必须覆盖的阶段；descriptor 只在全部阶段耐久后才可发布。 */
export const BACKUP_STAGES_V1 = Object.freeze([
  "authorized",
  "quiesced",
  "manifests",
  "dumped",
  "artifacts-copied",
  "descriptor-published",
]);

const digestOf = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

/**
 * 同机逻辑副本编排器。
 *
 * 依赖以窄接口注入，真实实现在运行时绑定；本类只保证顺序、失败闭合与身份稳定。
 */
export class LogicalBackupV1 {
  #operationId;
  #payloadDigest;
  #instanceId;
  #stages = new Map();

  constructor({ operationId, payload, instanceId }) {
    this.#operationId = operationId;
    this.#payloadDigest = digestOf(payload);
    this.#instanceId = instanceId;
  }

  get operationId() {
    return this.#operationId;
  }

  get payloadDigest() {
    return this.#payloadDigest;
  }

  completedStages() {
    return BACKUP_STAGES_V1.filter((stage) => this.#stages.has(stage));
  }

  /**
   * 受理同一身份的重复请求：载荷一致则复用已成立阶段。
   * 载荷不同必须在任何新副作用之前失败，不能替换已成立的副本。
   */
  async resumeWith(input) {
    if (digestOf(input.payload) !== this.#payloadDigest) {
      throw new BackupError(BACKUP_ERROR_V1.idempotencyConflict, this.#operationId);
    }
    return this;
  }

  /** 容量与授权先于任何数据动作；缺任一项即整批失败，不产生部分成功。 */
  async assertCapacityAndAuthorization(input) {
    if (input.capacityRequiredBytes > input.capacityAvailableBytes) {
      throw new BackupError(BACKUP_ERROR_V1.capacityInsufficient);
    }
    if (input.projectIds.length === 0) {
      throw new BackupError(BACKUP_ERROR_V1.authorizationIncomplete, "no authorized project");
    }
    const projects = new Map(input.projects.map((project) => [project.projectId, project]));
    if (
      projects.size !== input.projects.length ||
      projects.size !== input.projectIds.length ||
      new Set(input.projectIds).size !== projects.size ||
      input.projectIds.some((id) => !projects.get(id)?.authorizationRefs?.length)
    )
      throw new BackupError(BACKUP_ERROR_V1.authorizationIncomplete);
    this.#stages.set("authorized", {
      projectIds: Object.freeze([...input.projectIds]),
      projects: structuredClone(input.projects),
    });
    return this;
  }

  /**
   * 停写确认。
   *
   * 必须证明全部写者已停止且在途写已收口；出现未知写者或未收口时拒绝继续，
   * 因为此时生成的副本无法作为恢复点。
   */
  async assertQuiesced(input) {
    if (input.unknownWriters.length > 0) {
      throw new BackupError(BACKUP_ERROR_V1.writerUnknown, input.unknownWriters.join(","));
    }
    if (input.inFlightWrites > 0) {
      throw new BackupError(BACKUP_ERROR_V1.notQuiesced, String(input.inFlightWrites));
    }
    if (!this.#stages.has("authorized"))
      throw new BackupError(BACKUP_ERROR_V1.authorizationIncomplete);
    this.#stages.set("quiesced", Object.freeze({ ...input }));
    return this;
  }

  /**
   * 逐工程生成并**完整消费** C04 哈希清单。
   *
   * 未消费完的清单等于没有登记：此时导出的数据库会引用尚未登记的工件。
   */
  async createManifests(input) {
    if (!this.#stages.has("quiesced")) throw new BackupError(BACKUP_ERROR_V1.notQuiesced);
    const authorized = this.#stages.get("authorized")?.projectIds;
    if (
      !authorized ||
      authorized.length !== input.projectIds.length ||
      !authorized.every((id) => input.projectIds.includes(id))
    )
      throw new BackupError(BACKUP_ERROR_V1.authorizationIncomplete);
    const manifests = [];
    for (const projectId of input.projectIds) {
      const handle = await input.createHashManifest({ projectId });
      let consumed = 0;
      for await (const finding of handle.findings) {
        consumed += 1;
        if (finding.kind !== undefined && finding.kind !== "consistent")
          throw new BackupError(BACKUP_ERROR_V1.copyFailed, projectId);
      }
      // findings 是异步可迭代：必须读到 summary 才算完成。
      const summary = await handle.summary;
      if (
        !summary.ref ||
        summary.consistent === false ||
        summary.projectId !== projectId ||
        summary.findingCount !== consumed
      ) {
        throw new BackupError(BACKUP_ERROR_V1.manifestNotConsumed, projectId);
      }
      manifests.push({ projectId, summaryRef: summary.ref });
    }
    this.#stages.set("manifests", Object.freeze({ manifests }));
    return this;
  }

  /** 完整逻辑导出：业务、身份、审计、Outbox、checkpoint 与迁移版本一并包含。 */
  async dumpDatabase(input) {
    if (!this.#stages.has("manifests")) throw new BackupError(BACKUP_ERROR_V1.manifestNotConsumed);
    const dump = await input.dump({
      includeAudit: true,
      includeOutbox: true,
      includeCheckpoints: true,
    });
    if (dump.ref === undefined || dump.migrationVersion === undefined) {
      throw new BackupError(BACKUP_ERROR_V1.copyFailed, "dump");
    }
    this.#stages.set(
      "dumped",
      Object.freeze({
        dumpRef: dump.ref,
        migrationVersion: dump.migrationVersion,
        manifestRef: dump.manifestRef,
      }),
    );
    return this;
  }

  /** 复制全部耐久工件，含本批清单本身。 */
  async copyArtifacts(input) {
    if (!this.#stages.has("dumped")) throw new BackupError(BACKUP_ERROR_V1.copyFailed, "dump");
    const copied = await input.copyAll({
      includeBatchManifests: true,
      excludeNone: true,
    });
    if (!copied.complete) {
      throw new BackupError(BACKUP_ERROR_V1.copyFailed, copied.missing.join(","));
    }
    this.#stages.set(
      "artifacts-copied",
      Object.freeze({
        rootRef: copied.rootRef,
        count: copied.count,
        manifestRef: copied.manifestRef,
      }),
    );
    return this;
  }

  /**
   * 耐久发布 descriptor。
   *
   * 阶段不完整或审计未落库时拒绝发布——没有耐久审计就没有可追责的恢复点声明。
   */
  async publishDescriptor(input) {
    // `descriptor-published` 由本方法自身写入，检查时必须排除，
    // 否则这里会永远在自己的前置条件上失败。
    for (const stage of BACKUP_STAGES_V1) {
      if (stage === "descriptor-published") continue;
      if (!this.#stages.has(stage)) {
        throw new BackupError(BACKUP_ERROR_V1.descriptorNotDurable, stage);
      }
    }
    let descriptorFacts;
    if (input.descriptorPath !== undefined) {
      const config = DeploymentConfigV1Schema.parse(input.deployment);
      if (config.instanceId !== this.#instanceId)
        throw new BackupError(BACKUP_ERROR_V1.descriptorNotDurable, "source-instance");
      const { projectIds, projects } = this.#stages.get("authorized");
      const { manifests } = this.#stages.get("manifests");
      const dump = this.#stages.get("dumped");
      const files = this.#stages.get("artifacts-copied");
      descriptorFacts = LogicalBackupDescriptorV1Schema.omit({ operationAuditRefs: true }).parse({
        backupId: input.backupId,
        operationId: this.#operationId,
        sourceInstanceId: this.#instanceId,
        releaseId: config.releaseId,
        configRef: config.configRef,
        modelGatewayRef: JSON.stringify(
          config.models.map(({ config: model }) => model.deploymentRef),
        ),
        ocrRef: JSON.stringify(config.documentConversion.converterDeploymentRef),
        policyCatalogRef: JSON.stringify(config.policyCatalog.catalogRef),
        projectIds,
        projectAuthorizations: projects.map(({ projectId, authorizationRefs }) => ({
          projectId,
          authorizationRefs,
          hashManifestRef: manifests.find((entry) => entry.projectId === projectId)?.summaryRef,
        })),
        dbSnapshotRef: dump.dumpRef,
        finalMigrationVersion: dump.migrationVersion,
        dumpManifestRef: dump.manifestRef,
        fileSnapshotRef: files.rootRef,
        fileManifestRef: files.manifestRef,
        quiesceEvidenceRef: this.#stages.get("quiesced").quiesceEvidenceRef,
        createdStage: "descriptor-published",
      });
    }
    const auditRefs = await input.appendAudit({
      operationId: this.#operationId,
      instanceId: this.#instanceId,
    });
    if (auditRefs.length === 0) {
      throw new BackupError(BACKUP_ERROR_V1.descriptorNotDurable, "audit");
    }
    if (descriptorFacts) {
      const descriptor = LogicalBackupDescriptorV1Schema.parse({
        ...descriptorFacts,
        operationAuditRefs: auditRefs,
      });
      const bytes = JSON.stringify(descriptor, null, 2) + "\n";
      const path = input.descriptorPath;
      const temporary = path + "." + randomUUID();
      const file = await open(temporary, "wx", 0o600);
      try {
        try {
          await file.writeFile(bytes);
          await file.sync();
        } finally {
          await file.close();
        }
        try {
          await link(temporary, path);
        } catch (error) {
          if (error.code !== "EEXIST") throw error;
          if ((await readFile(path, "utf8")) !== bytes)
            throw new BackupError(BACKUP_ERROR_V1.idempotencyConflict);
        }
        const directory = await open(dirname(path), "r");
        try {
          await directory.sync();
        } finally {
          await directory.close();
        }
      } finally {
        await unlink(temporary);
      }
    }
    this.#stages.set("descriptor-published", Object.freeze({ auditRefs }));
    return Object.freeze({
      backupId: input.backupId,
      operationId: this.#operationId,
      payloadDigest: this.#payloadDigest,
      stages: this.completedStages(),
      auditRefs,
    });
  }
}

/**
 * 执行宿主装配的窄入口。宿主授权、停写、项目枚举与容量都必须来自真实 provider；
 * 本函数只按 D-09 顺序调用已装配端口，不从配置或文件摘要推导授权事实。
 */
export const executeLogicalBackupV1 = async ({
  backup,
  host,
  backupId,
  deployment,
  descriptorPath,
}) => {
  const hostAuthorization = await host.authorizeHost({
    operationId: backup.operationId,
    instanceId: host.instanceId,
  });
  if (
    !hostAuthorization?.authorizationRef ||
    hostAuthorization.instanceId !== host.instanceId ||
    !hostAuthorization.actorId
  ) {
    throw new BackupError(BACKUP_ERROR_V1.authorizationIncomplete, "host-authorization");
  }

  const scope = await host.authorizeProjects({
    operationId: backup.operationId,
    instanceId: host.instanceId,
    actorId: hostAuthorization.actorId,
  });
  if (
    !Array.isArray(scope?.projectIds) ||
    !Array.isArray(scope?.projects) ||
    scope.projectIds.length === 0 ||
    new Set(scope.projectIds).size !== scope.projectIds.length ||
    scope.projects.length !== scope.projectIds.length ||
    scope.projectIds.some(
      (projectId) =>
        !scope.projects.some(
          (project) =>
            project.projectId === projectId &&
            project.authorizationRefs?.length > 0 &&
            project.actorId === hostAuthorization.actorId,
        ),
    )
  ) {
    throw new BackupError(
      BACKUP_ERROR_V1.authorizationIncomplete,
      "project-authorization-coverage",
    );
  }
  const capacity = await host.checkCapacity({ operationId: backup.operationId });
  await backup.assertCapacityAndAuthorization({
    ...capacity,
    projectIds: scope.projectIds,
    projects: scope.projects,
  });

  const quiescence = await host.verifyQuiescence({
    operationId: backup.operationId,
    instanceId: host.instanceId,
    hostAuthorizationRef: hostAuthorization.authorizationRef,
  });
  if (
    !quiescence?.quiesceEvidenceRef ||
    quiescence.verified !== true ||
    quiescence.instanceId !== host.instanceId ||
    quiescence.unknownWriters?.length !== 0 ||
    quiescence.inFlightWrites !== 0
  ) {
    throw new BackupError(BACKUP_ERROR_V1.notQuiesced, "verified-quiescence-required");
  }
  await backup.assertQuiesced(quiescence);

  await backup.createManifests({
    projectIds: scope.projectIds,
    createHashManifest: ({ projectId }) =>
      host.createHashManifest({
        operationId: backup.operationId,
        instanceId: host.instanceId,
        actorId: hostAuthorization.actorId,
        project: scope.projects.find((entry) => entry.projectId === projectId),
      }),
  });
  await backup.dumpDatabase({
    dump: (options) =>
      host.dumpDatabase({
        ...options,
        operationId: backup.operationId,
        instanceId: host.instanceId,
        hostAuthorizationRef: hostAuthorization.authorizationRef,
      }),
  });
  await backup.copyArtifacts({
    copyAll: (options) =>
      host.copyArtifacts({
        ...options,
        operationId: backup.operationId,
        instanceId: host.instanceId,
        hostAuthorizationRef: hostAuthorization.authorizationRef,
      }),
  });
  return backup.publishDescriptor({
    backupId,
    deployment,
    descriptorPath,
    appendAudit: (entry) =>
      host.appendAudit({
        ...entry,
        actorId: hostAuthorization.actorId,
        hostAuthorizationRef: hostAuthorization.authorizationRef,
      }),
  });
};

/** 隔离恢复核验：必须完整消费 findings 并 await summary 才可判定通过。 */
export const verifyReconcileV1 = async (handle) => {
  let consumed = 0;
  const corrupt = [];
  for await (const finding of handle.findings) {
    consumed += 1;
    if (finding.kind !== "consistent") corrupt.push(finding.ref);
  }
  const summary = await handle.summary;
  if (summary.findingCount !== consumed) {
    throw new BackupError(BACKUP_ERROR_V1.manifestNotConsumed, "reconcile");
  }
  if (corrupt.length > 0) {
    throw new BackupError(BACKUP_ERROR_V1.copyFailed, corrupt.join(","));
  }
  return Object.freeze({ consumed, passed: summary.consistent === true });
};
