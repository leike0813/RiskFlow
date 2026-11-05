import MarkdownIt, { type Token } from "markdown-it";

import type { NormalizedBlockV1 } from "@riskflow/core/engineering-data/document-conversion";

import { DocumentParserError, type DocumentConversionResourcePolicyV1 } from "./schema.js";

const markdown = new MarkdownIt({ html: false, linkify: false, typographer: false });
const MAX_BLOCK_TEXT_LENGTH = 200_000;
const MAX_HEADING_LABEL = 256;

type Heading = { readonly level: number; readonly title: string };
type ListState = { readonly ordered: boolean; next: number; itemHasContent: boolean };
type TableRow = { readonly line: number; readonly cells: string[] };

const headingLabel = (text: string): string => {
  let label = "";
  for (const character of text.trim()) {
    if (label.length + character.length > MAX_HEADING_LABEL) break;
    label += character;
  }
  return label || "heading";
};

const inlineText = (children: readonly Token[] | null | undefined): string => {
  if (children === null || children === undefined) return "";
  let text = "";
  for (const child of children) {
    if (["text", "code_inline", "html_inline"].includes(child.type)) {
      text += child.content;
    } else if (child.type === "image") {
      text += inlineText(child.children) || child.content;
    } else if (child.type === "softbreak" || child.type === "hardbreak") {
      text += "\n";
    }
  }
  return text;
};

const sourceLineRange = (token: Token): { start: number; end: number } => {
  const map = token.map;
  const start = (map?.[0] ?? 0) + 1;
  return { start, end: Math.max(start, map?.[1] ?? start) };
};

const parseTable = (
  tokens: readonly Token[],
  start: number,
): { end: number; rows: readonly TableRow[] } => {
  const rows: TableRow[] = [];
  let row: TableRow | undefined;
  for (let index = start + 1; index < tokens.length; index += 1) {
    const token = tokens[index]!;
    if (token.type === "table_close") return { end: index, rows };
    if (token.type === "tr_open") {
      row = { line: sourceLineRange(token).start, cells: [] };
      rows.push(row);
      continue;
    }
    if (token.type !== "th_open" && token.type !== "td_open") continue;
    const inline = tokens[index + 1];
    if (row === undefined || inline?.type !== "inline") {
      throw new DocumentParserError("FORMAT_INVALID", "markdown table cell is malformed");
    }
    row.cells.push(inlineText(inline.children).trim());
  }
  throw new DocumentParserError("FORMAT_INVALID", "markdown table is not closed");
};

export const parseMarkdown = (
  text: string,
  policy: DocumentConversionResourcePolicyV1,
): NormalizedBlockV1[] => {
  const tokens = markdown.parse(text, {});
  const blocks: NormalizedBlockV1[] = [];
  const headings: Heading[] = [];
  const lists: ListState[] = [];
  let tableNumber = 0;

  const headingPath = (): string[] =>
    headings.length === 0 ? ["document"] : headings.map((heading) => heading.title);
  const push = (block: NormalizedBlockV1): void => {
    if (block.text.length > MAX_BLOCK_TEXT_LENGTH) {
      throw new DocumentParserError("OUTPUT_LIMIT_EXCEEDED", "markdown block exceeds field limit");
    }
    if (blocks.length >= policy.maxOutputBlocks) {
      throw new DocumentParserError(
        "OUTPUT_LIMIT_EXCEEDED",
        "markdown output exceeds policy limit",
      );
    }
    blocks.push(block);
  };
  const textBlock = (kind: "heading" | "paragraph", value: string, token: Token): void => {
    const { start, end } = sourceLineRange(token);
    push({
      blockId: `markdown-lines-${start}-${end}`,
      kind,
      text: value,
      headingPath: headingPath(),
      locator: {
        kind: "record",
        dataset: "markdown",
        stableRecordKey: `lines:${start}-${end}`,
      },
      coordinate: { kind: "record", dataset: "markdown", row: start },
      chapterId: "document",
      segmentId: `lines_${start}_${end}`,
    });
  };
  const takeListMarker = (): string => {
    const list = lists.at(-1);
    if (list === undefined || list.itemHasContent) return "";
    list.itemHasContent = true;
    return `${"  ".repeat(Math.max(0, lists.length - 1))}${list.ordered ? `${list.next - 1}.` : "-"} `;
  };

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index]!;
    if (token.type === "bullet_list_open" || token.type === "ordered_list_open") {
      const startValue = Number(token.attrGet("start") ?? 1);
      lists.push({
        ordered: token.type === "ordered_list_open",
        next: Number.isSafeInteger(startValue) && startValue > 0 ? startValue : 1,
        itemHasContent: false,
      });
      continue;
    }
    if (token.type === "bullet_list_close" || token.type === "ordered_list_close") {
      lists.pop();
      continue;
    }
    if (token.type === "list_item_open") {
      const list = lists.at(-1);
      if (list !== undefined) {
        list.next += 1;
        list.itemHasContent = false;
      }
      continue;
    }
    if (token.type === "heading_open") {
      const level = Number.parseInt(token.tag.slice(1), 10);
      const inline = tokens[index + 1];
      const value = inline?.type === "inline" ? inlineText(inline.children).trim() : "";
      if (!Number.isSafeInteger(level) || level < 1 || level > 6 || value.length === 0) continue;
      while (headings.length > 0 && headings.at(-1)!.level >= level) headings.pop();
      headings.push({ level, title: headingLabel(value) });
      textBlock("heading", value, token);
      continue;
    }
    if (token.type === "paragraph_open") {
      const inline = tokens[index + 1];
      const value = inline?.type === "inline" ? inlineText(inline.children).trim() : "";
      if (value.length === 0) continue;
      textBlock("paragraph", `${takeListMarker()}${value}`, token);
      continue;
    }
    if (token.type === "fence" || token.type === "code_block") {
      const value = token.content.endsWith("\n") ? token.content.slice(0, -1) : token.content;
      if (value.trim().length > 0) textBlock("paragraph", value, token);
      continue;
    }
    if (token.type === "html_block") {
      const value = token.content.trim();
      if (value.length > 0) textBlock("paragraph", value, token);
      continue;
    }
    if (token.type !== "table_open") continue;

    const table = parseTable(tokens, index);
    const { start, end } = sourceLineRange(token);
    const columnCount = Math.max(1, ...table.rows.map((row) => row.cells.length));
    const tableId = `markdown_table_${++tableNumber}`;
    const tableLocator = {
      kind: "table" as const,
      sheet: "markdown",
      table: tableId,
      rowRange: { start: 1, end: Math.max(1, table.rows.length) },
      columnRange: { start: 1, end: columnCount },
    };
    push({
      blockId: `markdown-table-${start}-${end}`,
      kind: "table",
      text: "",
      headingPath: headingPath(),
      locator: tableLocator,
      coordinate: { kind: "record", dataset: "markdown", row: start },
      tableId,
      sheet: "markdown",
      chapterId: tableId,
      segmentId: tableId,
    });
    table.rows.forEach((row, rowIndex) => {
      for (let column = 1; column <= columnCount; column += 1) {
        const value = row.cells[column - 1] ?? "";
        push({
          blockId: `markdown-table-cell-${row.line}-${rowIndex + 1}-${column}`,
          kind: "cell",
          text: value,
          value,
          headingPath: headingPath(),
          locator: {
            ...tableLocator,
            rowRange: { start: rowIndex + 1, end: rowIndex + 1 },
            columnRange: { start: column, end: column },
          },
          coordinate: {
            kind: "cell",
            sheet: "markdown",
            row: rowIndex + 1,
            column,
            rowSpan: 1,
            columnSpan: 1,
          },
          tableId,
          sheet: "markdown",
          row: rowIndex + 1,
          column,
          rowSpan: 1,
          columnSpan: 1,
          chapterId: tableId,
          segmentId: tableId,
        });
      }
    });
    index = table.end;
  }
  return blocks;
};
