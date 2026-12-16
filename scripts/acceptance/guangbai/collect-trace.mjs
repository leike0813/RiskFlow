import { randomUUID } from "node:crypto";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { request as httpsRequest } from "node:https";
import { URL } from "node:url";

const ref = (value) => ({ kind: value.kind, reference: value.reference });
const version = (value) => ({ entityId: value.entityId, versionId: value.versionId });
const sameRef = (left, right) =>
  left?.kind === right?.kind &&
  left?.reference?.entityId === right?.reference?.entityId &&
  left?.reference?.versionId === right?.reference?.versionId;
const requestJson = async (url, body, cookie, ca) => {
  const parsed = new URL(url);
  return new Promise((resolveResponse, reject) => {
    const req = httpsRequest(
      parsed,
      {
        method: "POST",
        headers: {
          origin: parsed.origin,
          "content-type": "application/json",
          cookie,
          "content-length": Buffer.byteLength(body),
        },
        ...(ca ? { ca } : {}),
      },
      (response) => {
        const chunks = [];
        response.on("data", (chunk) => chunks.push(chunk));
        response.on("end", () => {
          if (response.statusCode < 200 || response.statusCode >= 300) {
            reject(new Error(`${parsed.pathname.split("/").at(-1)} HTTP_${response.statusCode}`));
            return;
          }
          try {
            const envelope = JSON.parse(Buffer.concat(chunks).toString("utf8"));
            if (envelope.kind !== "succeeded" || !("result" in envelope))
              throw new Error("QUERY_FAILED");
            resolveResponse(envelope.result);
          } catch (error) {
            reject(error);
          }
        });
      },
    );
    req.on("error", reject);
    req.end(body);
  });
};

const query = (baseUrl, projectId, branch, payload, cookie, ca) => {
  const body = JSON.stringify({
    schemaVersion: "1",
    queryId: randomUUID(),
    requestedAt: new Date().toISOString(),
    requestedSpatialScopeRefs: [],
    requestedSourceVersionRefs: [],
    payload,
  });
  return requestJson(
    `${baseUrl}/api/v1/projects/${encodeURIComponent(projectId)}/queries/${branch}`,
    body,
    cookie,
    ca,
  );
};

export async function collectTrace({
  batch,
  record,
  recordVersion,
  assessment,
  projectId,
  baseUrl,
  cookie,
  caPath,
}) {
  if (!batch || !record || !projectId || !baseUrl || !cookie)
    throw new Error("请提供 --batch、--record、--project、--base-url 和 RISKFLOW_SESSION_COOKIE");
  const endpoint = new URL(baseUrl);
  if (endpoint.username || endpoint.password || endpoint.search || endpoint.hash)
    throw new Error("API 地址格式无效");
  if (
    endpoint.protocol !== "https:" ||
    !["127.0.0.1", "localhost", "[::1]"].includes(endpoint.hostname)
  )
    throw new Error("仅允许本批次的本机 HTTPS 地址");
  const ca = caPath ? await readFile(caPath) : undefined;
  const output = resolve(batch);
  const recordResult = await query(
    endpoint.origin,
    projectId,
    "risk-identification.record-read",
    recordVersion
      ? {
          riskRecordRef: {
            kind: "standardized-risk-record",
            reference: { entityId: record, versionId: recordVersion },
          },
        }
      : { riskRecordId: record },
    cookie,
    ca,
  );
  if (recordResult.kind !== "record-read") throw new Error("RISK_RECORD_READ_FAILED");
  const recordRef = ref(recordResult.riskRecordRef);
  const links = [];
  const queryCount = new Set();
  const linksFor = async (subjectRef) => {
    const key = JSON.stringify(subjectRef);
    if (queryCount.has(key))
      return links.filter(
        (edge) => sameRef(edge.fromRef, subjectRef) || sameRef(edge.toRef, subjectRef),
      );
    if (queryCount.size >= 8) throw new Error("TRACE_QUERY_LIMIT_EXCEEDED");
    queryCount.add(key);
    const registered = await query(
      endpoint.origin,
      projectId,
      "projection.query",
      {
        queryType: "trace-chain",
        subjectRef,
      },
      cookie,
      ca,
    );
    if (!registered.queryResultRef) throw new Error("TRACE_QUERY_FAILED");
    let cursor;
    let count = 0;
    let pages = 0;
    const cursors = new Set();
    for (;;) {
      if (++pages > 20 || (cursor !== undefined && cursors.has(cursor)))
        throw new Error("TRACE_PAGE_LIMIT_EXCEEDED");
      if (cursor !== undefined) cursors.add(cursor);
      const page = await query(
        endpoint.origin,
        projectId,
        "projection.result-read",
        {
          queryResultRef: registered.queryResultRef,
          limit: 50,
          ...(cursor === undefined ? {} : { cursor }),
        },
        cookie,
        ca,
      );
      if (page.kind !== "page" || page.queryType !== "trace-chain" || !Array.isArray(page.items))
        throw new Error("TRACE_PAGE_INVALID");
      for (const item of page.items) {
        if (item.kind !== "trace-link") continue;
        const edge = {
          fromRef: ref(item.fromRef),
          toRef: ref(item.toRef),
          relation: item.relation,
        };
        if (!links.some((existing) => JSON.stringify(existing) === JSON.stringify(edge)))
          links.push(edge);
      }
      count += page.items.length;
      if (count > 1000 || links.length > 1000) throw new Error("TRACE_LIMIT_EXCEEDED");
      cursor = page.nextCursor;
      if (cursor === undefined) break;
    }
    return links.filter(
      (edge) => sameRef(edge.fromRef, subjectRef) || sameRef(edge.toRef, subjectRef),
    );
  };
  const failures = [];
  const assessments = (await linksFor(recordRef)).filter(
    (edge) =>
      sameRef(edge.fromRef, recordRef) &&
      edge.relation === "risk-assessment" &&
      edge.toRef.kind === "risk-assessment-record" &&
      (!assessment ||
        assessment === `${edge.toRef.reference.entityId}@${edge.toRef.reference.versionId}`),
  );
  const assessmentRef = assessments.length === 1 ? assessments[0].toRef : undefined;
  if (!assessmentRef)
    failures.push(
      assessments.length
        ? "存在多次评估，请按链边指定 --assessment 标识@版本"
        : "缺少匹配的风险评估链边",
    );
  const warnings = [];
  const tasks = [];
  const feedback = [];
  const responseRead = (payload) =>
    query(endpoint.origin, projectId, "warning-response.read", payload, cookie, ca);
  let frozen;
  if (assessmentRef) {
    const result = await query(
      endpoint.origin,
      projectId,
      "risk-assessment.read",
      {
        operation: "record-read",
        assessmentRecordRef: assessmentRef,
      },
      cookie,
      ca,
    );
    if (result.kind !== "record-read") throw new Error("ASSESSMENT_READ_FAILED");
    if (!sameRef(result.assessmentRecordRef, assessmentRef))
      throw new Error("ASSESSMENT_REFERENCE_MISMATCH");
    frozen = {
      applicability: result.applicability,
      configurationRefs: result.configurationRefs,
      applicableRuleSetVersion: result.record?.applicableRuleSetVersion,
      weightVersion: result.record?.weightVersion,
      riskMatrixVersion: result.record?.riskMatrixVersion,
      riskMatrixRef: result.matrixPlot?.riskMatrixRef,
      likelihoodScore: result.record?.likelihoodScore,
      consequenceScore: result.record?.consequenceScore,
      riskLevel: result.matrixPlot?.riskLevelId,
      triggerCount: Array.isArray(result.triggerFacts) ? result.triggerFacts.length : undefined,
      assessmentRecordRef: ref(result.assessmentRecordRef),
      inputSnapshotRef: ref(result.inputSnapshotRef),
      preparationSnapshotRef: ref(result.preparationSnapshotRef),
    };
  }
  if (assessmentRef) {
    // 同一评估可同时触发多条预警，只有预警读面给出的任务才可用于查建议和反馈。
    for (const edge of await linksFor(assessmentRef)) {
      if (
        !sameRef(edge.fromRef, assessmentRef) ||
        edge.relation !== "assessment-warning" ||
        edge.toRef.kind !== "warning-record"
      )
        continue;
      if (warnings.length >= 50) throw new Error("TRACE_WARNING_LIMIT_EXCEEDED");
      const item = await responseRead({ operation: "warning-read", warningRecordRef: edge.toRef });
      if (
        !sameRef(item.warningRecordRef, edge.toRef) ||
        !sameRef(item.assessmentRecordRef, assessmentRef)
      )
        throw new Error("WARNING_REFERENCE_MISMATCH");
      const taskRef = ref(item.taskRef);
      warnings.push({ warningRef: edge.toRef, taskRef });
      if (tasks.some((t) => sameRef(t.taskRef, taskRef))) continue;
      const relations = async (relationKind) => {
        const page = await responseRead({
          operation: "task-relations",
          warningResponseTaskRef: taskRef,
          relationKind,
        });
        if (!sameRef(page.taskRef, taskRef) || page.relations.relationKind !== relationKind)
          throw new Error("TASK_REFERENCE_MISMATCH");
        if (page.nextCursor) failures.push(`任务 ${relationKind} 关系仍有后续页，本次只取首页`);
        return page.relations.refs.map(ref);
      };
      const recommendations = await relations("recommendation");
      const feedbackRefs = await relations("feedback");
      tasks.push({ taskRef, recommendations, feedbackRefs });
      for (const feedbackRef of feedbackRefs) {
        if (feedback.length >= 50) throw new Error("TRACE_FEEDBACK_LIMIT_EXCEEDED");
        const item = await responseRead({ operation: "feedback-read", feedbackRef });
        if (!sameRef(item.feedbackRef, feedbackRef)) throw new Error("FEEDBACK_REFERENCE_MISMATCH");
        const { governance } = item;
        if (governance.kind !== "succeeded" || governance.nextCursor)
          failures.push("反馈治理依据未读全");
        feedback.push({
          feedbackRef,
          executionRef: ref(item.executionRef),
          deviationRef: governance.deviationRecordRef && ref(governance.deviationRecordRef),
          calibrationRefs: governance.calibrationRefs?.map(ref),
        });
      }
    }
  }
  const sourceVersions = (recordResult.evidenceReferences ?? []).map((item) => ({
    sourceSegmentId: item.locator?.sourceSegmentId,
    ...(item.sourceVersion?.entityId && item.sourceVersion?.versionId
      ? { sourceVersionRef: { kind: "source-version", reference: version(item.sourceVersion) } }
      : {}),
  }));
  const mechanismReleaseRef = recordResult.riskMechanismContext?.releaseRef;
  const stages = [
    {
      order: 1,
      kind: "资料段标识",
      sourceSegmentIds: recordResult.sourceSegmentIds,
      sourceVersions,
    },
    { order: 2, kind: "工序节点", processNodeId: recordResult.record?.processNodeId },
    {
      order: 3,
      kind: "风险机理条目",
      mechanismEntryIds: recordResult.riskMechanismEntryIds,
      ...(mechanismReleaseRef ? { releaseRef: ref(mechanismReleaseRef) } : {}),
    },
    { order: 4, kind: "标准化风险记录", recordRef },
    {
      order: 5,
      kind: "风险评估记录",
      ...(assessmentRef ? { reference: assessmentRef } : { absent: "未找到唯一真实方向链边" }),
      frozen,
    },
    { order: 6, kind: "预警信息", warnings, ...(!warnings.length && { absent: "无可达预警链边" }) },
    {
      order: 7,
      kind: "处置建议",
      tasks,
      ...(!tasks.some((t) => t.recommendations.length) && { absent: "未读到关联建议" }),
    },
    {
      order: 8,
      kind: "偏差记录与校准建议",
      feedback,
      ...(!feedback.length && { absent: "未读到关联反馈" }),
    },
  ];
  if (
    !sourceVersions.length ||
    sourceVersions.some((item) => !item.sourceSegmentId || !item.sourceVersionRef)
  )
    failures.push("资料段缺少精确来源版本");
  if (!stages[1].processNodeId) failures.push("缺少工序节点");
  if (!stages[2].mechanismEntryIds?.length) failures.push("缺少风险机理条目");
  if (!mechanismReleaseRef) failures.push("缺少风险机理发布版本");
  if (
    frozen &&
    (!frozen.applicableRuleSetVersion ||
      !frozen?.weightVersion ||
      !frozen?.riskMatrixVersion ||
      !frozen?.configurationRefs?.weightSetRef ||
      !frozen?.riskMatrixRef ||
      !frozen?.applicability ||
      !Number.isFinite(frozen.likelihoodScore) ||
      !Number.isFinite(frozen.consequenceScore) ||
      !frozen.riskLevel)
  )
    failures.push("缺少冻结规则、矩阵、适用性快照或 P/C 结论");
  if (!warnings.length && frozen?.triggerCount > 0) failures.push("存在触发事实但缺少预警链边");
  const evidence = {
    schemaVersion: "1",
    collectedAt: new Date().toISOString(),
    projectId,
    recordRef,
    status: failures.length ? "FAIL" : "PASS",
    failures,
    stages,
    traceEdges: links,
  };
  const evidenceDir = join(output, "evidence");
  await mkdir(evidenceDir, { recursive: true, mode: 0o700 });
  const filename = `trace-${randomUUID()}.json`;
  const path = join(evidenceDir, filename);
  await writeFile(path, JSON.stringify(evidence, null, 2) + "\n", { flag: "wx", mode: 0o600 });
  return { status: evidence.status, failures, evidence: path };
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      version: { type: "string" },
      assessment: { type: "string" },
      batch: { type: "string" },
      record: { type: "string" },
      project: { type: "string" },
      "base-url": { type: "string" },
      ca: { type: "string" },
    },
  });
  let environment = {};
  if (values.batch) {
    try {
      environment = JSON.parse(
        await readFile(join(resolve(values.batch), "environment.json"), "utf8"),
      );
    } catch (error) {
      if (error?.code !== "ENOENT") throw error;
    }
  }
  try {
    const result = await collectTrace({
      batch: values.batch,
      record: values.record,
      recordVersion: values.version,
      assessment: values.assessment,
      projectId: values.project ?? environment.projectId,
      baseUrl: values["base-url"] ?? environment.baseUrl,
      cookie: process.env.RISKFLOW_SESSION_COOKIE,
      caPath: values.ca ?? environment.tlsCaPath ?? process.env.RISKFLOW_CA,
    });
    console.log(JSON.stringify(result, null, 2));
    if (result.status !== "PASS") process.exitCode = 1;
  } catch (error) {
    console.error(error instanceof Error ? error.message : "TRACE_COLLECTION_FAILED");
    process.exitCode = 1;
  }
}
