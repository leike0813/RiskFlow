import type { ReactNode } from "react";
import { Button, Checkbox, Empty } from "antd";

import "../DocumentWorkspace.css";

export type DocumentLibraryItemViewV1 = Readonly<{
  key: string;
  name: string;
  fileName?: string;
  detail: string;
  status: ReactNode;
}>;

/** 资料列表正文：只呈现调用方给出的当前页项目与选择状态。 */
export function DocumentLibraryPane({
  items,
  currentKey,
  selectedKeys,
  selectedCount,
  onOpen,
  onToggle,
  onTogglePage,
  onShowSelection,
  emptyDescription,
  canFirst,
  canNext,
  onFirst,
  onNext,
  selectable = true,
}: {
  items: readonly DocumentLibraryItemViewV1[];
  currentKey?: string;
  selectedKeys: readonly string[];
  selectedCount: number;
  onOpen: (key: string) => void;
  onToggle: (key: string) => void;
  onTogglePage: (checked: boolean) => void;
  onShowSelection: () => void;
  emptyDescription: string;
  canFirst: boolean;
  canNext: boolean;
  onFirst: () => void;
  onNext: () => void;
  /**
   * 资料库分区没有批量写动作时关闭选择列：
   * 只呈现目录与分页，不留点了没有后续的复选框。
   */
  selectable?: boolean;
}) {
  const selectedOnPage = items.filter((entry) => selectedKeys.includes(entry.key)).length;
  return (
    <>
      {selectable ? (
        <div className="dw-list-tools">
          <Checkbox
            checked={items.length > 0 && selectedOnPage === items.length}
            indeterminate={selectedOnPage > 0 && selectedOnPage < items.length}
            disabled={items.length === 0}
            onChange={(event) => onTogglePage(event.target.checked)}
          >
            本页
          </Checkbox>
          <span>{selectedCount} 项已选</span>
          <Button size="small" disabled={selectedCount === 0} onClick={onShowSelection}>
            查看已选
          </Button>
        </div>
      ) : null}
      {items.length === 0 ? (
        <Empty description={emptyDescription} />
      ) : (
        <ul className="dw-files" aria-label="资料列表">
          {items.map((entry) => {
            const current = currentKey === entry.key;
            return (
              <li key={entry.key} className={current ? "dw-file-row dw-current" : "dw-file-row"}>
                {selectable ? (
                  <Checkbox
                    aria-label={`选择 ${entry.name}`}
                    checked={selectedKeys.includes(entry.key)}
                    onChange={() => onToggle(entry.key)}
                  />
                ) : null}
                <button
                  type="button"
                  className="dw-file"
                  title={
                    entry.fileName && entry.fileName !== entry.name
                      ? entry.name + "\n" + entry.fileName
                      : entry.name
                  }
                  aria-current={current ? "page" : undefined}
                  onClick={() => onOpen(entry.key)}
                >
                  <span className="dw-file-name">{entry.name}</span>
                  <small>
                    {entry.fileName?.match(/\.([a-z0-9]{1,8})$/i)?.[1]?.toUpperCase() ?? "文档"} ·{" "}
                    {entry.detail}
                  </small>
                  {entry.status}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="dw-pager">
        <Button size="small" disabled={!canFirst} onClick={onFirst}>
          回到开头
        </Button>
        <Button size="small" disabled={!canNext} onClick={onNext}>
          下一批
        </Button>
      </div>
    </>
  );
}
