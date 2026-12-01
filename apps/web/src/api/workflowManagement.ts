/**
 * 工作流包管理（IP-02 Web 接线）。
 *
 * 目录、详情与发布/恢复命令都走系统管理专用入口。请求体就是 `contracts/workflows`
 * 定义的查询或命令本身，没有额外传输信封；成功、冲突与非法配置都是 HTTP 200 的
 * 类型化结果；未授权请求由服务端收敛为 404。
 */
import {
  WorkflowManagementCommandResultV1Schema,
  WorkflowManagementQueryResultV1Schema,
  type WorkflowManagementCommandResultV1,
  type WorkflowManagementCommandV1,
  type WorkflowManagementQueryResultV1,
  type WorkflowManagementQueryV1,
  type WorkflowPackageIdV1,
} from "@riskflow/contracts/workflows";

import { clientError, postRaw } from "./client.js";

const WORKFLOW_QUERIES_PATH = "/api/v1/operations/workflows/queries";
const WORKFLOW_COMMANDS_PATH = "/api/v1/operations/workflows/commands";

const shapeFailure = () => clientError("TERMINAL_FAILURE");

export type WorkflowCatalogResultV1 = Extract<WorkflowManagementQueryResultV1, { kind: "list" }>;
export type WorkflowDetailResultV1 = Extract<WorkflowManagementQueryResultV1, { kind: "read" }>;

const readWorkflows = async (
  query: WorkflowManagementQueryV1,
  signal?: AbortSignal,
): Promise<WorkflowManagementQueryResultV1> => {
  const body = await postRaw({
    path: WORKFLOW_QUERIES_PATH,
    body: query,
    ...(signal === undefined ? {} : { signal }),
  });
  const parsed = WorkflowManagementQueryResultV1Schema.safeParse(body);
  if (!parsed.success) throw shapeFailure();
  return parsed.data;
};

export const readWorkflowCatalog = async (
  signal?: AbortSignal,
): Promise<WorkflowCatalogResultV1> => {
  const result = await readWorkflows({ kind: "list" }, signal);
  if (result.kind !== "list") throw shapeFailure();
  return result;
};

export const readWorkflowDetail = async (
  workflowId: WorkflowPackageIdV1,
  beforeVersion?: number,
  signal?: AbortSignal,
): Promise<WorkflowDetailResultV1> => {
  const result = await readWorkflows(
    {
      kind: "read",
      workflowId,
      ...(beforeVersion === undefined ? {} : { beforeVersion }),
    },
    signal,
  );
  if (result.kind !== "read") throw shapeFailure();
  return result;
};

export const sendWorkflowCommand = async (
  command: WorkflowManagementCommandV1,
  signal?: AbortSignal,
): Promise<WorkflowManagementCommandResultV1> => {
  const body = await postRaw({
    path: WORKFLOW_COMMANDS_PATH,
    body: command,
    ...(signal === undefined ? {} : { signal }),
  });
  const parsed = WorkflowManagementCommandResultV1Schema.safeParse(body);
  if (!parsed.success) throw shapeFailure();
  return parsed.data;
};
