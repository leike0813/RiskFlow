import React, { useState } from "react";
import { useAppState } from "../app/AppStateContext";
import { EvidenceDisclosure, PageHeader } from "../components/Common";
import type { DecisionItem } from "../domain/types";

const FILTER_TABS: readonly ("全部" | DecisionItem["approvalPoint"])[] = [
  "全部",
  "识别验收",
  "评分接受",
  "处置采纳与关闭",
  "校准批准",
  "预警确认",
];

export function DecisionQueuePage() {
  const { decisions, auditLog, decideItem, navigate, showToast } = useAppState();
  const [filter, setFilter] = useState<(typeof FILTER_TABS)[number]>("全部");
  const [selectedId, setSelectedId] = useState<string>(decisions[0]?.id ?? "DEC-01");
  const [returnReason, setReturnReason] = useState<string>("");
  const [returnError, setReturnError] = useState<string | null>(null);

  const filtered =
    filter === "全部" ? decisions : decisions.filter((d) => d.approvalPoint === filter);
  const selected = decisions.find((d) => d.id === selectedId) ?? filtered[0] ?? decisions[0];

  const handleReturn = (id: string) => {
    if (!returnReason.trim()) {
      setReturnError("退回操作员时请填写退回理由");
      return;
    }
    setReturnError(null);
    decideItem(id, "returned", returnReason.trim());
    setReturnReason("");
  };

  return (
    <div className="od-stack" style={{ gap: 12 }}>
      <PageHeader
        title="决定队列"
        right={
          <button
            type="button"
            className="rf-btn rf-btn--sm"
            onClick={() => navigate("trace", { traceRecordId: "R-GB-001" })}
          >
            查看追溯链
          </button>
        }
      />

      {/* 审批点筛选条 */}
      <div className="rf-card" style={{ padding: "9px 14px" }}>
        <div className="od-cluster" style={{ gap: 6 }}>
          <span style={{ fontSize: "var(--text-xs)", color: "var(--text-3)", fontWeight: 600 }}>
            分组筛选
          </span>
          {FILTER_TABS.map((tab) => {
            const count =
              tab === "全部"
                ? decisions.length
                : decisions.filter((d) => d.approvalPoint === tab).length;
            const active = filter === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                style={{
                  height: 26,
                  padding: "0 10px",
                  borderRadius: "var(--radius-full)",
                  fontSize: "var(--text-xs)",
                  fontWeight: active ? 600 : 500,
                  border: active ? "1px solid var(--blue)" : "1px solid var(--border)",
                  background: active ? "var(--blue-soft)" : "#ffffff",
                  color: active ? "var(--blue)" : "var(--text-2)",
                }}
              >
                {tab} · {count}
              </button>
            );
          })}
        </div>
      </div>

      {/* 主从两栏 */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1.35fr) minmax(0, 1fr)",
          gap: 12,
          alignItems: "start",
        }}
      >
        <section className="rf-card rf-card--flush">
          <table className="rf-table">
            <thead>
              <tr>
                <th style={{ width: 96 }}>审批点</th>
                <th>提交对象与范围</th>
                <th style={{ width: 78 }}>提交人</th>
                <th style={{ width: 66 }}>状态</th>
                <th style={{ width: 96 }}>操作</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((item) => {
                const isSelected = selected?.id === item.id;
                return (
                  <tr
                    key={item.id}
                    onClick={() => {
                      setSelectedId(item.id);
                      setReturnError(null);
                    }}
                    style={{
                      cursor: "pointer",
                      background: isSelected ? "#f4f8ff" : undefined,
                    }}
                  >
                    <td>
                      <div style={{ fontWeight: 600, fontSize: "var(--text-xs)" }}>
                        {item.approvalPoint}
                      </div>
                      <div className="subtle" style={{ fontSize: 10.5 }}>
                        {item.approvalPoint === "预警确认"
                          ? "已读接管"
                          : item.blocksDownstream
                            ? "阻塞下游"
                            : "不阻塞"}
                      </div>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600, fontSize: "var(--text-xs)" }}>{item.title}</div>
                      <div className="mono subtle" style={{ fontSize: 10.5, marginTop: 2 }}>
                        {item.objectRef} · {item.scopeLabel}
                      </div>
                    </td>
                    <td>
                      <div style={{ fontSize: "var(--text-xs)", fontWeight: 500 }}>{item.submitter}</div>
                      <div className="mono subtle" style={{ fontSize: 10 }}>
                        {item.submittedAt.slice(5)}
                      </div>
                    </td>
                    <td>
                      <span
                        className={`rf-chip ${
                          item.state === "pending"
                            ? "rf-chip--warn"
                            : item.state === "approved" || item.state === "acked"
                              ? "rf-chip--success"
                              : "rf-chip--danger"
                        }`}
                      >
                        {item.state === "pending"
                          ? "待决定"
                          : item.state === "approved"
                            ? "已批准"
                            : item.state === "acked"
                              ? "已接管"
                              : "已退回"}
                      </span>
                    </td>
                    <td onClick={(e) => e.stopPropagation()}>
                      {item.state === "pending" ? (
                        <div className="od-row" style={{ gap: 5 }}>
                          <button
                            type="button"
                            className="rf-btn rf-btn--sm rf-btn--primary"
                            onClick={() =>
                              decideItem(
                                item.id,
                                item.approvalPoint === "预警确认" ? "acked" : "approved",
                              )
                            }
                          >
                            {item.approvalPoint === "预警确认" ? "确认" : "批准"}
                          </button>
                          <button
                            type="button"
                            className="rf-btn rf-btn--sm"
                            onClick={() => setSelectedId(item.id)}
                          >
                            详情
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="rf-btn rf-btn--sm rf-btn--ghost"
                          onClick={() => setSelectedId(item.id)}
                        >
                          查看
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        {/* 右侧选中项详情 */}
        {selected && (
          <section className="rf-card">
            <div className="rf-card-head">
              <div>
                <div className="od-cluster" style={{ gap: 6, marginBottom: 4 }}>
                  <span className="rf-chip rf-chip--blue">{selected.approvalPoint}</span>
                  <span className="rf-chip mono">{selected.objectRef}</span>
                </div>
                <h2 className="rf-card-title">{selected.title}</h2>
              </div>
            </div>

            <div
              style={{
                padding: "9px 11px",
                background: "var(--surface-subtle)",
                border: "1px solid var(--border)",
                borderRadius: "var(--radius-sm)",
                fontSize: "var(--text-xs)",
                marginBottom: 10,
              }}
            >
              {selected.summary}
            </div>

            <div className="rf-kv-grid" style={{ fontSize: "var(--text-xs)", marginBottom: 12 }}>
              {selected.detailKv.map(([k, v]) => (
                <React.Fragment key={k}>
                  <span className="rf-kv-key">{k}</span>
                  <span className="rf-kv-val mono">{v}</span>
                </React.Fragment>
              ))}
            </div>

            {selected.state === "pending" && selected.approvalPoint !== "预警确认" && (
              <div
                style={{
                  paddingTop: 10,
                  borderTop: "1px solid var(--border)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                }}
              >
                <label style={{ fontSize: "var(--text-xs)", fontWeight: 600 }}>
                  意见说明（退回时必填）
                </label>
                <textarea
                  rows={2}
                  value={returnReason}
                  onChange={(e) => {
                    setReturnReason(e.target.value);
                    if (returnError) setReturnError(null);
                  }}
                  placeholder="输入批准说明或退回理由…"
                />
                {returnError && (
                  <div style={{ fontSize: 11, color: "var(--error)", fontWeight: 500 }}>
                    {returnError}
                  </div>
                )}
                <div className="od-cluster" style={{ gap: 8 }}>
                  <button
                    type="button"
                    className="rf-btn rf-btn--sm rf-btn--primary"
                    onClick={() => decideItem(selected.id, "approved", returnReason)}
                  >
                    批准生效
                  </button>
                  <button
                    type="button"
                    className="rf-btn rf-btn--sm rf-btn--danger"
                    onClick={() => handleReturn(selected.id)}
                  >
                    退回操作员
                  </button>
                  {selected.allowOverrideScore && (
                    <button
                      type="button"
                      className="rf-btn rf-btn--sm"
                      onClick={() => {
                        decideItem(selected.id, "approved", "管理员复核后维持较大风险 · L3 并直接生效");
                        showToast("已完成评分复核生效并记入审计台账");
                      }}
                    >
                      改判并生效
                    </button>
                  )}
                </div>
              </div>
            )}

            {selected.state !== "pending" && (
              <div
                style={{
                  padding: "8px 10px",
                  background: "var(--success-soft)",
                  border: "1px solid #b7e4d3",
                  borderRadius: "var(--radius-sm)",
                  fontSize: "var(--text-xs)",
                  color: "var(--success-text)",
                }}
              >
                当前状态：<strong>{selected.state === "approved" ? "已批准生效" : selected.state === "acked" ? "已确认接管" : "已退回"}</strong>
                {selected.returnReason ? `（理由：${selected.returnReason}）` : ""}
              </div>
            )}
          </section>
        )}
      </div>

      {/* 下半区：审计活动台账 */}
      <section className="rf-card rf-card--flush">
        <div
          className="rf-card-head"
          style={{ padding: "10px 14px", margin: 0, borderBottom: "1px solid var(--border)" }}
        >
          <h2 className="rf-card-title">审计活动台账</h2>
          <span className="rf-chip mono">共 {auditLog.length} 条</span>
        </div>

        <table className="rf-table">
          <thead>
            <tr>
              <th style={{ width: 146 }}>发生时间</th>
              <th style={{ width: 152 }}>活动</th>
              <th style={{ width: 84 }}>提交人</th>
              <th style={{ width: 92 }}>决定人</th>
              <th style={{ width: 102 }}>结果</th>
              <th>对象版本与核对</th>
            </tr>
          </thead>
          <tbody>
            {auditLog.slice(0, 5).map((entry, idx) => (
              <tr key={entry.auditId}>
                <td className="mono" style={{ fontSize: 11 }}>
                  {entry.time}
                </td>
                <td style={{ fontWeight: 600, fontSize: "var(--text-xs)" }}>{entry.activity}</td>
                <td style={{ fontSize: "var(--text-xs)" }}>{entry.submitter}</td>
                <td style={{ fontSize: "var(--text-xs)" }}>{entry.decider}</td>
                <td>
                  <span className="rf-chip rf-chip--success">{entry.result}</span>
                </td>
                <td>
                  <div className="mono" style={{ fontSize: 11 }}>
                    {entry.objectVersion}
                  </div>
                  <EvidenceDisclosure
                    label="核对"
                    defaultOpen={idx === 0}
                    rows={[
                      ["活动编号", entry.auditId],
                      ["来源", entry.source],
                      ["说明", entry.reason],
                    ]}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
