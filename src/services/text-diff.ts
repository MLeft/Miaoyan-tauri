import { diffLines as jsDiffLines } from 'diff';

export interface DiffLine {
  kind: 'same' | 'add' | 'remove';
  text: string;
  oldLine: number | null;
  newLine: number | null;
}

export interface DiffResult {
  lines: DiffLine[];
  added: number;
  removed: number;
}

/** Line-oriented diff from `before` to `after`, with 1-based line numbers. */
export function diffLines(before: string, after: string): DiffResult {
  const normalize = (text: string) => text.replace(/\r\n?/g, '\n').replace(/\n*$/, '\n');
  before = normalize(before);
  after = normalize(after);
  let oldLine = 1;
  let newLine = 1;
  const lines: DiffLine[] = [];
  let added = 0;
  let removed = 0;
  for (const part of jsDiffLines(before, after)) {
    const rows = part.value.replace(/\n$/, '').split('\n');
    for (const text of rows) {
      if (part.added) {
        lines.push({ kind: 'add', text, oldLine: null, newLine: newLine++ });
        added++;
      } else if (part.removed) {
        lines.push({ kind: 'remove', text, oldLine: oldLine++, newLine: null });
        removed++;
      } else {
        lines.push({ kind: 'same', text, oldLine: oldLine++, newLine: newLine++ });
      }
    }
  }
  return { lines, added, removed };
}