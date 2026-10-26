import { Link } from "react-router-dom";
import { useEffect } from "react";
import { useAgentTaskOptional } from "./AgentTaskProvider";
import {
  AGENT_TASK_TYPE_LABELS,
  AGENT_TASK_STATUS_LABELS,
  agentTaskDetailPath,
} from "./agentShared";
import { useProjectPath } from "../api/engineering";
import { Icon } from "../components/icons";

/** 复用已读取任务页，不为提示条发起查询。 */
export function AgentContextNote() {
  const agent = useAgentTaskOptional();
  const projectPath = useProjectPath();
  useEffect(() => agent?.retainView(), [agent?.retainView]);
  if (agent?.allowed !== true || agent.list === undefined || agent.list.items.length === 0)
    return null;
  const task = agent.list.items[0]!;
  return (
    <aside className="agent-context-note" aria-label="智能助手工作摘要">
      <Icon name="agent" size={16} />
      <div>
        <strong>本工程助手工作</strong> ·{" "}
        {AGENT_TASK_TYPE_LABELS[task.agentTaskRef.taskType] ?? "业务处理任务"}
        <p>
          {AGENT_TASK_STATUS_LABELS[task.status] ?? "状态待核对"} ·{" "}
          {task.createdAt.slice(0, 16).replace("T", " ")}。查看已登记的处理过程与规则校验。
        </p>
      </div>
      <Link to={projectPath(agentTaskDetailPath(task.agentTaskRef))}>查看任务</Link>
    </aside>
  );
}
