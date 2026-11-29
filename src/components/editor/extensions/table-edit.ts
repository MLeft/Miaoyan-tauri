import { keymap } from '@codemirror/view';
import { EditorSelection, type EditorState } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { addColumn, addRow, formatTable, removeColumn, removeRow, tableAt } from '../../../services/markdown-table';

function currentTable(view: EditorView) {
  const line = view.state.doc.lineAt(view.state.selection.main.head);
  const table = tableAt(view.state.doc.toString(), line.number - 1);
  return table ? { table, line } : null;
}

function replaceTable(view: EditorView, next: string, cursorLine?: number) {
  const found = currentTable(view);
  if (!found) return false;
  const { table } = found;
  const from = view.state.doc.line(table.startLine + 1).from;
  const to = view.state.doc.line(table.endLine + 1).to;
  const line = Math.min(Math.max(0, (cursorLine ?? found.line.number - 1) - table.startLine), next.split('\n').length - 1);
  const target = view.state.doc.line(table.startLine + 1 + line);
  const anchor = Math.min(target.from + Math.max(2, target.length - 1), target.to);
  view.dispatch({ changes: { from, to, insert: next }, selection: EditorSelection.cursor(anchor) });
  return true;
}

/** Offsets of trimmed cell spans on one pipe-table line. */
export function cellSpans(line: string): Array<{ from: number; to: number }> {
  const spans: Array<{ from: number; to: number }> = [];
  const pipes: number[] = [];
  let escaped = false;
  for (let index = 0; index < line.length; index++) {
    if (escaped) { escaped = false; continue; }
    if (line[index] === '\\') { escaped = true; continue; }
    if (line[index] === '|') pipes.push(index);
  }
  if (pipes.length < 2) return spans;
  for (let index = 0; index < pipes.length - 1; index++) {
    let from = pipes[index] + 1;
    let to = pipes[index + 1];
    while (from < to && /\s/.test(line[from])) from++;
    while (to > from && /\s/.test(line[to - 1])) to--;
    spans.push({ from, to });
  }
  return spans;
}

function moveCell(view: EditorView, direction: 1 | -1): boolean {
  const found = currentTable(view);
  if (!found) return false;
  const { table, line } = found;
  const spans = cellSpans(view.state.doc.sliceString(line.from, line.to));
  if (!spans.length) return false;
  const head = view.state.selection.main.head - line.from;
  let index = spans.findIndex(span => head <= span.to);
  if (index < 0) index = spans.length - 1;
  let row = line.number - 1 - table.startLine;
  let nextLine = line;
  let nextIndex = index + direction;
  if (nextIndex >= spans.length) {
    row++;
    if (row > table.endLine - table.startLine) {
      replaceTable(view, addRow(table, table.rows.length - 1));
      return true;
    }
    nextLine = view.state.doc.line(table.startLine + 1 + row);
    nextIndex = 0;
  } else if (nextIndex < 0) {
    row--;
    if (row < 2) return true;
    nextLine = view.state.doc.line(table.startLine + 1 + row);
    const previous = cellSpans(view.state.doc.sliceString(nextLine.from, nextLine.to));
    nextIndex = Math.max(0, previous.length - 1);
  }
  const nextSpans = cellSpans(view.state.doc.sliceString(nextLine.from, nextLine.to));
  const span = nextSpans[Math.min(nextIndex, nextSpans.length - 1)];
  if (!span) return true;
  view.dispatch({ selection: EditorSelection.range(nextLine.from + span.from, nextLine.from + span.to) });
  return true;
}

export function runTableCommand(view: EditorView, action: string): boolean {
  const found = currentTable(view);
  if (!found) return false;
  const { table, line } = found;
  const row = line.number - 1 - table.startLine;
  const lineText = view.state.doc.sliceString(line.from, line.to);
  const spans = cellSpans(lineText);
  const head = view.state.selection.main.head - line.from;
  const column = Math.max(0, spans.findIndex(span => head <= span.to));
  switch (action) {
    case 'formatTable': return replaceTable(view, formatTable(table));
    case 'addTableRow': return replaceTable(view, addRow(table, row));
    case 'deleteTableRow': return replaceTable(view, removeRow(table, row));
    case 'addTableColumn': return replaceTable(view, addColumn(table, column + 1));
    case 'deleteTableColumn': return replaceTable(view, removeColumn(table, column));
    default: return false;
  }
}

export function tableEditing() {
  return keymap.of([
    { key: 'Tab', run: view => moveCell(view, 1) },
    { key: 'Shift-Tab', run: view => moveCell(view, -1) },
    { key: 'Enter', run: view => {
      const found = currentTable(view);
      if (!found) return false;
      const { table, line } = found;
      const row = line.number - 1 - table.startLine;
      return replaceTable(view, addRow(table, row), line.number);
    } },
  ]);
}

export function tableIsActive(state: EditorState): boolean {
  const line = state.doc.lineAt(state.selection.main.head);
  return !!tableAt(state.doc.toString(), line.number - 1);
}
