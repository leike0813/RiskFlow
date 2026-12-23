import { useAssistantSelection } from "../agent/AssistantDialog";
import { Button, Checkbox, Input } from "antd";
import { useRef, useState } from "react";
import {
  KNOWLEDGE_MODELING_PUBLISH_APPROVED_RELEASE_REQUIRED_ACTIONS as publishActions,
  KNOWLEDGE_MODELING_SUBMIT_REVISION_REQUIRED_ACTIONS as submitActions,
  KnowledgeReleaseRefV1Schema,
  type KnowledgeReleaseRefV1,
  type KnowledgeRevisionRefV1,
  type SourceVersionRefV1,
} from "@riskflow/contracts/ports";
import type { PreparedCommandV1 } from "../api/client";
import {
  knowledgeDraftPayload,
  listConfigurationDrafts,
  listKnowledgeDefinitions,
  prepareKnowledgeDraft,
  prepareKnowledgePublication,
  readConfigurationDrafts,
  sendKnowledgeChange,
} from "../api/operations";
import { Card } from "../components/Card";
import { ConfirmButton } from "../components/ConfirmButton";
import { submitCommandBatch, type BatchItem } from "../shared/commandBatch";
import { definitionTypeLabel, useKnowledgeAction } from "./knowledgeShared";

type Candidate = Awaited<ReturnType<typeof readConfigurationDrafts>>[number];
type Draft = { definitionType: string; revision: KnowledgeRevisionRefV1 };
const title = (item: Candidate | Draft) =>
  definitionTypeLabel(item.definitionType) +
  ("revision" in item
    ? " · 第 " + item.revision.reference.versionId + " 版"
    : item.baseReleaseRef
      ? " · 修订第 " + item.baseReleaseRef.reference.versionId + " 版"
      : " · 首版");

async function resolveBase(projectId: string, item: Candidate) {
  if (item.baseReleaseRef) return item;
  const { items } = await listKnowledgeDefinitions(projectId, {
    definitionType: item.definitionType,
    lifecycleStatus: "published",
  });
  if (!items.length) return item;
  if (items.length > 1) throw new Error("请在配置文件中指定原发布版本");
  return {
    ...item,
    baseReleaseRef: KnowledgeReleaseRefV1Schema.parse(items[0]!.currentReleaseRef),
  };
}

export function AssessmentConfigurationImport({ onSaved }: { onSaved: () => void }) {
  const context = useKnowledgeAction();
  const [items, setItems] = useState<(Candidate | Draft)[]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const results = useRef(new Map<string, BatchItem>());
  const chosen = items.filter((_, index) => selected.includes(index));
  const candidate = chosen.length === 1 ? chosen[0] : undefined;
  const canRegister = submitActions.every((action) => context?.actions.includes(action));
  useAssistantSelection(
    context?.scope.projectId,
    context?.revision && canRegister && !loading && candidate && !("revision" in candidate)
      ? { kind: "saveKnowledgeDraft", draft: knowledgeDraftPayload(candidate) }
      : undefined,
    () => {
      setItems(items.filter((item) => item !== candidate));
      setSelected([]);
      setNotice("已登记 1 项草稿。");
      if (items.length === 1 && input.current) input.current.value = "";
      onSaved();
    },
  );
  if (!context?.revision) return null;
  const { scope, project, revision, actions } = context;
  const canPublish = publishActions.every((action) => actions.includes(action));
  if (!canRegister && !canPublish) return null;
  const publishing = !!items[0] && "revision" in items[0];
  const label = publishing ? "发布所选配置" : "登记配置草稿";
  const load = async (file?: File) => {
    setItems([]);
    setNotice("");
    setReason("");
    setLoading(true);
    try {
      const next = file
        ? await Promise.all(
            (await readConfigurationDrafts(revision, file)).map((item) =>
              resolveBase(scope.projectId, item),
            ),
          )
        : await listConfigurationDrafts(scope.projectId);
      setItems(next);
      setSelected(file ? next.map((_, i) => i) : []);
      if (!next.length) setNotice("当前工程没有待发布的评估配置。");
    } catch {
      setNotice(
        file
          ? "请核对本工程当前修订、同组配置及来源，每类一项，最多 1 MB。有多个发布时请在文件中指定原发布版本，并确认有权读取。"
          : "读取草稿失败，请重试。",
      );
    } finally {
      setLoading(false);
    }
  };
  return (
    <Card title="评估配置">
      <div className="gov-release">
        {canRegister && (
          <>
            <label htmlFor="configuration-file">导入配置组（JSON）</label>
            <input
              ref={input}
              id="configuration-file"
              type="file"
              accept=".json,application/json"
              disabled={loading}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void load(file);
              }}
            />
          </>
        )}
        {canPublish && (
          <Button
            disabled={loading}
            onClick={() => {
              if (input.current) input.current.value = "";
              void load();
            }}
          >
            读取待发布草稿
          </Button>
        )}
      </div>
      {notice && <p role="status">{notice}</p>}
      {items.length > 0 && (
        <>
          <div className="gov-release">
            <Checkbox
              checked={selected.length === items.length}
              indeterminate={!!selected.length && selected.length < items.length}
              onChange={(e) => setSelected(e.target.checked ? items.map((_, i) => i) : [])}
            >
              全选（{selected.length}/{items.length}）
            </Checkbox>
          </div>
          <div className="rf-check-grid" style={{ margin: "8px 0 12px" }}>
            {items.map((item, i) => (
              <label key={i} className="rf-check-item">
                <Checkbox
                  checked={selected.includes(i)}
                  onChange={(e) =>
                    setSelected(
                      e.target.checked ? [...selected, i] : selected.filter((n) => n !== i),
                    )
                  }
                >
                  {title(item)}
                </Checkbox>
              </label>
            ))}
          </div>
          <div className="rf-form-actions">
            {publishing && (
              <>
                <label htmlFor="config-reason">发布理由</label>
                <Input.TextArea
                  id="config-reason"
                  required
                  maxLength={4000}
                  autoSize={{ minRows: 1, maxRows: 4 }}
                  style={{ flex: "1 1 18rem" }}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </>
            )}
            <ConfirmButton<PreparedCommandV1[]>
              label={label}
              scope={scope}
              requiredPermission={{
                kind: "business",
                actions: publishing ? publishActions : submitActions,
              }}
              availability={
                chosen.length && (publishing ? canPublish && reason.trim() : canRegister)
                  ? { kind: "allowed" }
                  : { kind: "unavailable", reason: "context-incomplete" }
              }
              intentRevision={JSON.stringify([selected, reason, revision, chosen.map(title)])}
              createPlan={() => {
                results.current.clear();
                const request = chosen.map((item) =>
                  "revision" in item
                    ? prepareKnowledgePublication(scope.projectId, item.revision, reason.trim())
                    : prepareKnowledgeDraft(scope.projectId, item),
                );
                const { commandId, idempotencyKey } = request[0]!.envelope;
                const refs = chosen.flatMap<
                  KnowledgeRevisionRefV1 | KnowledgeReleaseRefV1 | SourceVersionRefV1
                >((item) =>
                  "revision" in item
                    ? [item.revision]
                    : [
                        ...(item.baseReleaseRef ? [item.baseReleaseRef] : []),
                        ...item.evidenceReferences.map(({ sourceVersion }) => ({
                          kind: "source-version" as const,
                          reference: sourceVersion,
                        })),
                      ],
                );
                const targets = [
                  ...new Map(refs.map((ref) => [JSON.stringify(ref), ref])).values(),
                ];
                return {
                  confirmationId: "confirm-" + commandId,
                  operationId: request[0]!.branch,
                  scope,
                  targets,
                  inputVersions: targets.map((ref) => ref.reference),
                  expectedFacts: chosen.map(title),
                  summary: {
                    action: label,
                    project,
                    target: chosen.length + " 项配置 · " + chosen.map(title).join("、"),
                    impact:
                      (publishing
                        ? "逐项发布并生效。发布理由为“" + reason.trim() + "”。"
                        : "逐项登记草稿，核对后另行发布。") + "部分失败时保留成功项。",
                  },
                  externalEffects: [label],
                  impact: "standard",
                  commandId,
                  idempotencyKey,
                  request,
                };
              }}
              submit={({ request }) =>
                submitCommandBatch(request, results.current, sendKnowledgeChange)
              }
              onClosed={() => {
                if (!results.current.size) return;
                const done: Draft[] = [];
                const failed: string[] = [];
                const outcomes = [...results.current.values()];
                const remaining = items.filter((item) => {
                  const i = chosen.indexOf(item);
                  if (i < 0) return true;
                  const outcome = outcomes[i]?.outcome;
                  if (outcome?.kind !== "succeeded") {
                    failed.push(title(item));
                    return true;
                  }
                  if (
                    outcome.result.kind === "reference" &&
                    outcome.result.resultRef.kind === "knowledge-revision"
                  )
                    done.push({
                      definitionType: item.definitionType,
                      revision: outcome.result.resultRef,
                    });
                  return false;
                });
                results.current.clear();
                const count = chosen.length - failed.length;
                setNotice(
                  (publishing ? "已发布 " : "已登记 ") +
                    count +
                    " 项。" +
                    (failed.length ? "未完成：" + failed.join("、") : ""),
                );
                const next = remaining.length || !canPublish ? remaining : done;
                setItems(next);
                setSelected(
                  next
                    .map((_, i) => i)
                    .filter((i) => !remaining.length || chosen.includes(next[i]!)),
                );
                if (count) onSaved();
                if (!remaining.length) {
                  setReason("");
                  if (input.current) input.current.value = "";
                }
              }}
            />
          </div>
        </>
      )}
    </Card>
  );
}
