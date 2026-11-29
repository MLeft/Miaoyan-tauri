/** Markdown pipe-table parsing/editing used by the editor table menu and keys. */
export type TableAlign = 'left' | 'right' | 'center' | 'none';

export interface TableEdit {
  startLine: number;
  endLine: number;
  rows: string[][];
  align: TableAlign[];
  /** Original table text with LF separators. */
  text: string;
}

const SEPARATOR = /^:?-{3,}:?$/;

function isTableLine(line: string): boolean {
  return line.includes('|');
}

export function splitRow(line: string): string[] {
  let value = line.trim();
  if (value.startsWith('|')) value = value.slice(1);
  if (value.endsWith('|')) value = value.slice(0, -1);
  return value.split(/(?<!\\)\|/).map(cell => cell.trim());
}

function isSeparator(line: string): boolean {
  const cells = splitRow(line);
  return cells.length > 0 && cells.every(cell => SEPARATOR.test(cell));
}

function alignment(cell: string): TableAlign {
  const starts = cell.startsWith(':');
  const ends = cell.endsWith(':');
  if (starts && ends) return 'center';
  if (ends) return 'right';
  if (starts) return 'left';
  return 'none';
}

/** Find the pipe table around a zero-based line index. */
export function tableAt(text: string, line: number): TableEdit | null {
  const lines = text.split(/\r?\n/);
  if (line < 0 || line >= lines.length || !isTableLine(lines[line])) return null;
  let start = line;
  let end = line;
  while (start > 0 && isTableLine(lines[start - 1])) start--;
  while (end + 1 < lines.length && isTableLine(lines[end + 1])) end++;

  let separator = -1;
  for (let index = start + 1; index <= end; index++) {
    if (isSeparator(lines[index])) { separator = index; break; }
  }
  if (separator < 1) return null;

  const rows = lines.slice(start, end + 1).map(splitRow);
  const align = rows[separator - start].map(alignment);
  const width = Math.max(...rows.map(row => row.length));
  for (const row of rows) while (row.length < width) row.push('');
  return { startLine: start, endLine: end, rows, align, text: lines.slice(start, end + 1).join('\n') };
}

function displayWidth(value: string): number {
  let width = 0;
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    const wide = (code >= 0x1100 && code <= 0x115f) || (code >= 0x2e80 && code <= 0xa4cf) ||
      (code >= 0xac00 && code <= 0xd7a3) || (code >= 0xf900 && code <= 0xfaff) ||
      (code >= 0xfe30 && code <= 0xfe4f) || (code >= 0xff00 && code <= 0xff60) ||
      (code >= 0xffe0 && code <= 0xffe6) || (code >= 0x1f300 && code <= 0x1faff);
    width += wide ? 2 : 1;
  }
  return width;
}

function pad(value: string, width: number, align: TableAlign): string {
  const gap = Math.max(0, width - displayWidth(value));
  if (align === 'right') return ' '.repeat(gap) + value;
  if (align === 'center') {
    const left = Math.floor(gap / 2);
    return ' '.repeat(left) + value + ' '.repeat(gap - left);
  }
  return value + ' '.repeat(gap);
}

function marker(width: number, align: TableAlign): string {
  if (align === 'right') return '-'.repeat(Math.max(1, width - 1)) + ':';
  if (align === 'center') return ':' + '-'.repeat(Math.max(1, width - 2)) + ':';
  return align === 'none' ? '-'.repeat(Math.max(3, width)) : ':' + '-'.repeat(Math.max(2, width - 1));
}

/** Serialize a table with aligned cells and a minimum column width of 3. */
export function formatTable(table: TableEdit): string {
  const columns = Math.max(table.align.length, ...table.rows.map(row => row.length));
  const widths = Array.from({ length: columns }, (_, col) =>
    Math.max(3, ...table.rows.filter((_, row) => row !== 1).map(row => displayWidth(row[col] ?? ''))));
  const align = Array.from({ length: columns }, (_, col) => table.align[col] ?? 'none');
  return table.rows.map((row, index) => {
    const cells = Array.from({ length: columns }, (_, col) =>
      index === 1 ? marker(widths[col], align[col]) : pad(row[col] ?? '', widths[col], align[col]));
    return `| ${cells.join(' | ')} |`;
  }).join('\n');
}

export function addRow(table: TableEdit, after: number): string {
  const row = new Array(table.rows[0]?.length ?? table.align.length).fill('');
  const index = Math.max(2, after + 1);
  table.rows.splice(Math.min(index, table.rows.length), 0, row);
  return formatTable(table);
}

export function removeRow(table: TableEdit, index: number): string {
  if (index >= 2 && index < table.rows.length) table.rows.splice(index, 1);
  return formatTable(table);
}

export function addColumn(table: TableEdit, before: number): string {
  const index = Math.max(0, Math.min(before, table.align.length));
  table.rows.forEach((row, rowIndex) => {
    row.splice(index, 0, rowIndex === 1 ? '---' : '');
  });
  table.align.splice(index, 0, 'none');
  return formatTable(table);
}

export function removeColumn(table: TableEdit, index: number): string {
  if (index < 0 || index >= table.align.length) return formatTable(table);
  table.rows.forEach(row => row.splice(index, 1));
  table.align.splice(index, 1);
  return formatTable(table);
}