import { Link } from "react-router-dom";
import { Card } from "../../components/Card.js";
import { OpsPage, OPS_TABS } from "./opsShared.js";
import { pages } from "../../app/pageAddressTable.js";
import "./ops.css";

const OPS_CARD_HINTS: Readonly<Record<string, string>> = {
  "/ops/access": "维护实名账号、工程开通、成员授权与公共资料维护资格。",
  "/ops/health": "查看当前部署各组件状态与安全原因说明。",
  "/ops/model-versions": "查看各任务类型登记的模型部署、提示模板与策略引用。",
  "/ops/workflows": "查看工作流定义、编辑提示词与参数并管理发布、停用与回滚。",
  "/ops/materials": "维护系统级公共资料导入、元数据修订与可见范围。",
};

export default function OperationsPage() {
  const page = pages.F8;
  return (
    <OpsPage title={page.title} subtitle="系统级账号授权、运行健康、模型配置、工作流与公共资料中心">
      <div className="rf-guide-bar rf-guide-bar--muted">
        <span>系统管理按服务端管理员身份独立授权，与具体工程业务上下文分离。</span>
      </div>
      <Card title="系统管理子模块">
        <div className="rf-gov-grid">
          {OPS_TABS.map((tab) => (
            <Link key={tab.to} to={tab.to} className="rf-gov-card">
              <span className="rf-gov-card__title">{tab.label}</span>
              <span className="rf-gov-card__desc">
                {OPS_CARD_HINTS[tab.to] ?? "进入该系统管理承载。"}
              </span>
              <span className="rf-gov-card__foot">
                <span>进入管理</span>
                <span aria-hidden="true">→</span>
              </span>
            </Link>
          ))}
        </div>
      </Card>
    </OpsPage>
  );
}
