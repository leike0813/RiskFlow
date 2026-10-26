import { Link } from "react-router-dom";
import { Card } from "./Card";
import { PageStateView } from "./PageStateView";
import { TechnicalDetails } from "./TechnicalDetails";
import { usePageQuery, useProjectPath } from "../api/engineering";
import { readTraceChain, type KindRef } from "../api/operations";
import "./AssociatedObjects.css";

/** 已登记引用保留精确身份；未知类型只展示辅助引用。 */
const OBJECTS: Record<string, { label: string; path: string }> = {
  "standardized-risk-record": { label: "风险记录", path: "/identification/records" },
  "risk-assessment-record": { label: "评估记录", path: "/assessment/records" },
  "warning-record": { label: "预警记录", path: "/warnings" },
  "warning-response-task": { label: "处置任务", path: "/warnings/tasks" },
};

interface TraceLinkItem {
  readonly fromRef: KindRef;
  readonly toRef: KindRef;
  readonly relation: string;
}

const asKindRefView = (value: unknown): KindRef | null => {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  const reference = record.reference as Record<string, unknown> | undefined;
  if (
    typeof record.kind !== "string" ||
    typeof reference?.entityId !== "string" ||
    typeof reference?.versionId !== "string"
  ) {
    return null;
  }
  return {
    kind: record.kind,
    reference: { entityId: reference.entityId, versionId: reference.versionId },
  };
};

/**
 * 关联对象区：治理条目/业务对象经 trace-chain 投影查询与结果读取呈现引用它的对象。
 * 投影不可用或失败时呈现结构化原因与重试，不降级为编造链接。
 */
export function AssociatedObjects({ subjectRef }: { subjectRef: KindRef }) {
  const projectPath = useProjectPath();
  const { state, retry } = usePageQuery(
    (projectId, signal) => readTraceChain(projectId, subjectRef, signal),
    [subjectRef.reference.entityId, subjectRef.reference.versionId],
  );

  return (
    <PageStateView
      state={state}
      title="关联对象"
      emptyMessage="暂无关联对象"
      forbiddenHint="无法查看关联内容，请确认访问范围或返回列表。"
      onRetry={retry}
    >
      {(page) => {
        const links: TraceLinkItem[] = page.items.flatMap((item) => {
          if (item.kind !== "trace-link") return [];
          const fromRef = asKindRefView(item.fromRef);
          const toRef = asKindRefView(item.toRef);
          if (fromRef === null || toRef === null) return [];
          return [{ fromRef, toRef, relation: String(item.relation ?? "") }];
        });
        return (
          <Card title="关联对象">
            {links.length === 0 ? (
              <div className="ao-empty">暂无关联对象</div>
            ) : (
              <ul className="ao-list">
                {links.map((link, index) => {
                  const target =
                    link.fromRef.kind === subjectRef.kind &&
                    link.fromRef.reference.entityId === subjectRef.reference.entityId &&
                    link.fromRef.reference.versionId === subjectRef.reference.versionId
                      ? link.toRef
                      : link.fromRef;
                  const object = OBJECTS[target.kind];
                  return (
                    <li key={index} className="ao-item">
                      {object === undefined ? (
                        <span>已登记关联对象</span>
                      ) : (
                        <Link
                          to={projectPath(
                            `${object.path}/${encodeURIComponent(target.reference.entityId)}?version=${encodeURIComponent(target.reference.versionId)}`,
                          )}
                        >
                          查看{object.label}
                        </Link>
                      )}
                      <TechnicalDetails
                        items={[
                          { label: "对象类型", value: target.kind },
                          { label: "对象编号", value: target.reference.entityId },
                          { label: "版本", value: target.reference.versionId },
                          { label: "关系", value: link.relation },
                        ]}
                      />
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        );
      }}
    </PageStateView>
  );
}
