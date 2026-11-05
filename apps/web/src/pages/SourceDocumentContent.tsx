import type { ReactElement } from "react";

import type { SourceDocumentBlockV1 } from "@riskflow/contracts/engineering-workspace";

import "./SourceDocumentContent.css";

interface SourceDocumentContentProps {
  readonly blocks: readonly SourceDocumentBlockV1[];
  readonly onLocate?: (block: SourceDocumentBlockV1) => void;
  readonly onMoreTable?: (tableId: string, rowOffset: number) => void;
  readonly highlightSegmentId?: string;
}

const BLOCK_LABEL: Record<SourceDocumentBlockV1["kind"], string> = {
  heading: "标题",
  paragraph: "段落",
  code: "代码",
  table: "表格",
  caption: "题注",
};

const anchorId = (block: SourceDocumentBlockV1): string =>
  `source-document-block-${block.sequence}-${encodeURIComponent(block.blockId)}`;

const locationLabel = (block: SourceDocumentBlockV1): string | undefined => {
  const page = block.pageNumber === undefined ? undefined : `第 ${block.pageNumber} 页`;
  const segment = block.sourceSegmentId === undefined ? undefined : "来源段";
  if (page !== undefined || segment !== undefined) {
    return [page, segment].filter((value) => value !== undefined).join(" · ");
  }
  return block.coordinate === undefined ? undefined : "原件区域";
};

const headingLevel = (level: number | undefined): 1 | 2 | 3 | 4 | 5 | 6 => {
  switch (level) {
    case 1:
    case 2:
    case 3:
    case 4:
    case 5:
    case 6:
      return level;
    default:
      return 2;
  }
};

function BlockLocator({
  block,
  onLocate,
}: {
  readonly block: SourceDocumentBlockV1;
  readonly onLocate: ((block: SourceDocumentBlockV1) => void) | undefined;
}) {
  const location = locationLabel(block);
  const id = anchorId(block);
  return (
    <div className="source-document-content__locator">
      {onLocate === undefined ? null : (
        <button
          type="button"
          className="source-document-content__locator-button"
          aria-label={`定位${BLOCK_LABEL[block.kind]}${location === undefined ? "" : `（${location}）`}`}
          onClick={() => onLocate(block)}
        >
          {location ?? "定位"}
        </button>
      )}
      <a
        className="source-document-content__anchor"
        href={`#${id}`}
        aria-label={`${BLOCK_LABEL[block.kind]}${location === undefined ? "" : `（${location}）`}的页内锚点`}
      >
        #
      </a>
    </div>
  );
}

function SourceDocumentTable({
  block,
  onMoreTable,
}: {
  readonly block: SourceDocumentBlockV1;
  readonly onMoreTable: ((tableId: string, rowOffset: number) => void) | undefined;
}) {
  const table = block.table;
  if (table === undefined) {
    return <p className="source-document-content__empty">表格结构不可用。</p>;
  }

  const rowStart = table.rowOffset + 1;
  const rowEnd = Math.min(table.nextRowOffset ?? table.rowCount, table.rowOffset + 50);
  const cells = table.cells
    .filter((cell) => cell.row <= rowEnd && cell.row + cell.rowSpan > rowStart)
    .map((cell) => ({
      ...cell,
      row: Math.max(cell.row, rowStart),
      rowSpan: Math.min(cell.row + cell.rowSpan - 1, rowEnd) - Math.max(cell.row, rowStart) + 1,
    }))
    .sort((left, right) => left.row - right.row || left.column - right.column);
  const nextRowOffset = table.nextRowOffset;
  const columnCount = cells.reduce(
    (count, cell) => Math.max(count, cell.column + cell.columnSpan - 1),
    table.columnCount,
  );
  const tableLabel = block.text.trim() === "" ? "表格" : block.text;

  if (cells.length === 0 || rowEnd < rowStart || columnCount === 0) {
    return (
      <>
        <p className="source-document-content__table-caption">{tableLabel}</p>
        <p className="source-document-content__empty">此表格暂无可显示行。</p>
      </>
    );
  }

  const rows: ReactElement[] = [];
  for (let row = rowStart; row <= rowEnd; row += 1) {
    const cellsInRow: ReactElement[] = [];
    let column = 1;
    const occupied = cells
      .filter((cell) => cell.row <= row && cell.row + cell.rowSpan > row)
      .sort((a, b) => a.column - b.column);
    for (const cell of occupied) {
      if (cell.column > column)
        cellsInRow.push(<td key={`gap-${column}`} colSpan={cell.column - column} />);
      column = Math.max(column, cell.column + cell.columnSpan);
      if (cell.row !== row) continue;
      cellsInRow.push(
        <td
          key={cell.column}
          className="source-document-content__table-cell"
          rowSpan={cell.rowSpan > 1 ? cell.rowSpan : undefined}
          colSpan={cell.columnSpan > 1 ? cell.columnSpan : undefined}
        >
          {cell.text}
        </td>,
      );
    }
    if (column <= columnCount)
      cellsInRow.push(<td key={`gap-${column}`} colSpan={columnCount - column + 1} />);
    rows.push(<tr key={row}>{cellsInRow}</tr>);
  }

  return (
    <>
      <div
        className="source-document-content__table-scroll"
        role="region"
        aria-label={`${tableLabel}的可滚动区域`}
        tabIndex={0}
      >
        <table className="source-document-content__table">
          <caption>{tableLabel}</caption>
          <tbody>{rows}</tbody>
        </table>
      </div>
      {nextRowOffset !== undefined && onMoreTable !== undefined ? (
        <button
          type="button"
          className="source-document-content__more"
          onClick={() => onMoreTable(table.tableId, nextRowOffset)}
        >
          加载更多表格行
        </button>
      ) : null}
    </>
  );
}

function BlockBody({
  block,
  onMoreTable,
}: {
  readonly block: SourceDocumentBlockV1;
  readonly onMoreTable: ((tableId: string, rowOffset: number) => void) | undefined;
}) {
  switch (block.kind) {
    case "heading": {
      const Heading = `h${headingLevel(block.level)}` as "h1" | "h2" | "h3" | "h4" | "h5" | "h6";
      return <Heading className="source-document-content__heading">{block.text}</Heading>;
    }
    case "paragraph":
      return <p className="source-document-content__paragraph">{block.text}</p>;
    case "code":
      return (
        <pre className="source-document-content__code" tabIndex={0} aria-label="代码块">
          <code>{block.text}</code>
        </pre>
      );
    case "table":
      return <SourceDocumentTable block={block} onMoreTable={onMoreTable} />;
    case "caption":
      return <p className="source-document-content__caption">{block.text}</p>;
  }
}

export function SourceDocumentContent({
  blocks,
  onLocate,
  onMoreTable,
  highlightSegmentId,
}: SourceDocumentContentProps) {
  const orderedBlocks = [...blocks].sort((left, right) => left.sequence - right.sequence);
  return (
    <article className="source-document-content" aria-label="解析正文">
      {orderedBlocks.length === 0 ? (
        <p className="source-document-content__empty">暂无可显示的解析正文。</p>
      ) : (
        <div className="source-document-content__flow">
          {orderedBlocks.map((block, index) => {
            const highlighted =
              highlightSegmentId !== undefined && block.sourceSegmentId === highlightSegmentId;
            return (
              <div
                key={`${block.blockId}:${block.sequence}:${index}`}
                id={anchorId(block)}
                className="source-document-content__block"
                data-sequence={block.sequence}
                data-source-segment-id={block.sourceSegmentId}
                data-highlighted={highlighted ? "true" : undefined}
              >
                <div className="source-document-content__body">
                  <BlockBody block={block} onMoreTable={onMoreTable} />
                </div>
                <BlockLocator block={block} onLocate={onLocate} />
              </div>
            );
          })}
        </div>
      )}
    </article>
  );
}
