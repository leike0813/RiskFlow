import { recommendationBlockMessage } from "@riskflow/contracts";
import { useAssistantSelection } from "../agent/AssistantDialog";
import { useState } from "react";
import { clientError, type PreparedCommandV1 } from "../api/client";
import {
  asContractReference,
  prepareRecommendationGeneration,
  sendRecommendationGeneration,
  type WarningTaskView,
} from "../api/operations";
import { ConfirmButton, useProjectConfirmationScope } from "../components/ConfirmButton";
import { formatLocalDateTimeV1 } from "../components/HistoryBatchList";

type Result = Awaited<ReturnType<typeof sendRecommendationGeneration>>;
type Site = Extract<Result, { kind: "sites" }>["sites"][number];
const describeSite = (s: Site) =>
  `${formatLocalDateTimeV1(s.observedAt)} · ${s.processStatus} · 资源 ${s.availableResources.join("、") || "无"} · 限制 ${s.constraints.join("、") || "无"}`;

// 仅记住已确认请求的身份。重新进入时仍按当前权限核对现场，再继续相同输入。
const resumeRequest = (key: string, request: PreparedCommandV1) => {
  try {
    const [commandId, issuedAt] = JSON.parse(sessionStorage.getItem(key) ?? "[]");
    if (typeof commandId === "string" && typeof issuedAt === "string")
      return {
        ...request,
        envelope: { ...request.envelope, commandId, idempotencyKey: commandId, issuedAt },
      };
  } catch {
    // 禁用存储时仍可在当前页继续。
  }
  return request;
};

export default function GenerateRecommendation({
  task,
  refresh,
}: {
  task: WarningTaskView;
  refresh: () => void;
}) {
  const scope = useProjectConfirmationScope();
  const [sites, setSites] = useState<Site[]>([]);
  const [index, select] = useState(-1);
  const [pending, setPending] = useState<PreparedCommandV1>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const site = sites[index];
  useAssistantSelection(
    scope?.kind === "project" ? scope.projectId : undefined,
    site && task.unit && !pending && !busy
      ? { kind: "generateRecommendation", task: task.taskRef.reference, site: site.siteContextRef }
      : undefined,
    () => {
      select(-1);
      refresh();
    },
  );
  if (scope?.kind !== "project") return null;
  const key =
    "riskflow:recommendation:" +
    JSON.stringify([
      scope.sessionRef,
      scope.projectId,
      task.unit,
      task.taskRef,
      site?.siteContextRef,
    ]);
  const send = async (request: PreparedCommandV1) => {
    setBusy(true);
    try {
      const result = await sendRecommendationGeneration(request);
      if (site) {
        try {
          const { commandId, issuedAt } = request.envelope;
          if (result.kind === "processing")
            sessionStorage.setItem(key, JSON.stringify([commandId, issuedAt]));
          else sessionStorage.removeItem(key);
        } catch {
          // 存储受限时保留当前页请求。
        }
      }
      setMessage("");
      setPending(undefined);
      switch (result.kind) {
        case "sites":
          setSites(result.sites);
          break;
        case "processing":
          setPending(request);
          setMessage("正在生成建议，可稍后查看结果。");
          break;
        case "blocked":
          setMessage(recommendationBlockMessage(result.reasonCode));
          break;
        case "recorded":
        case "candidate":
          refresh();
          break;
        default:
          throw clientError("CONTRACT_INVALID");
      }
      return { kind: "command-result" as const, result: { kind: result.kind } };
    } finally {
      setBusy(false);
    }
  };
  const check = async () => {
    try {
      await send(pending ?? prepareRecommendationGeneration(scope.projectId, task));
    } catch {
      setMessage("暂时无法读取，请重试。");
    }
  };
  const label = "生成处置建议";
  return (
    <div className="ar-note">
      {message && <p role="status">{message}</p>}
      {pending || !sites.length ? (
        <button className="ar-chip" disabled={busy} onClick={check}>
          {pending ? "查看生成结果" : "核对现场条件"}
        </button>
      ) : (
        <>
          <label>
            现场记录
            <select
              style={{ maxWidth: "100%" }}
              value={index}
              disabled={busy}
              onChange={(event) => {
                select(Number(event.target.value));
                setMessage("");
              }}
            >
              <option value={-1}>请选择适用现场</option>
              {sites.map((s, i) => (
                <option key={i} value={i}>
                  {describeSite(s)}
                </option>
              ))}
            </select>
          </label>
          {site && (
            <ConfirmButton
              label={label}
              scope={scope}
              requiredPermission={{
                kind: "business",
                actions: ["propose-response-recommendation"],
              }}
              availability={{ kind: "allowed" }}
              intentRevision={JSON.stringify(site.siteContextRef)}
              createPlan={() => {
                const request = resumeRequest(
                  key,
                  prepareRecommendationGeneration(scope.projectId, task, site.siteContextRef),
                );
                const { commandId, idempotencyKey } = request.envelope;
                const impact = "按选定现场生成并校验建议，采纳另行决定。";
                return {
                  confirmationId: "confirm-" + commandId,
                  operationId: request.branch,
                  scope,
                  request,
                  targets: [asContractReference(task.taskRef)],
                  inputVersions: [task.taskRef.reference, site.siteContextRef],
                  expectedFacts: ["处置建议校验结果"],
                  externalEffects: [impact],
                  impact: "standard",
                  commandId,
                  idempotencyKey,
                  summary: {
                    action: label,
                    target: describeSite(site),
                    impact,
                  },
                };
              }}
              submit={({ request }) => send(request)}
            />
          )}
        </>
      )}
    </div>
  );
}
