export type JsonSortDirection = 'asc' | 'desc';

function parse(text: string): unknown {
  return JSON.parse(text);
}

function eolOf(text: string): string {
  return text.includes('\r\n') ? '\r\n' : '\n';
}

function withLineEndings(text: string, eol: string): string {
  return eol === '\n' ? text : text.replace(/\n/g, eol);
}

function stringifyDocument(value: unknown, source: string): string {
  const eol = eolOf(source);
  const output = withLineEndings(JSON.stringify(value, null, 4), eol);
  return /(?:\r\n|\n)$/.test(source) ? output + eol : output;
}

function sortedValue(value: unknown, direction: JsonSortDirection): unknown {
  if (Array.isArray(value)) return value.map(item => sortedValue(item, direction));
  if (value === null || typeof value !== 'object') return value;
  const entries = Object.entries(value).sort(([left], [right]) =>
    direction === 'asc' ? left.localeCompare(right) : right.localeCompare(left));
  return Object.fromEntries(entries.map(([key, item]) => [key, sortedValue(item, direction)]));
}

export function formatJson(text: string): string {
  return stringifyDocument(parse(text), text);
}

export function minifyJson(text: string): string {
  return JSON.stringify(parse(text));
}

export function sortJsonKeys(text: string, direction: JsonSortDirection): string {
  return stringifyDocument(sortedValue(parse(text), direction), text);
}

export function escapeJsonText(text: string): string {
  return JSON.stringify(text);
}

export function unescapeJsonText(text: string): string {
  const value = parse(text);
  if (typeof value !== 'string') throw new Error('当前内容不是可去转义的 JSON 字符串 / Current content is not an escaped JSON string');
  return value;
}

export function removeJsonComments(text: string): string {
  let output = '';
  let index = 0;
  let inString = false;
  let escaped = false;
  while (index < text.length) {
    const char = text[index];
    const next = text[index + 1];
    if (inString) {
      output += char;
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
      index += 1;
      continue;
    }
    if (char === '"') {
      inString = true;
      output += char;
      index += 1;
      continue;
    }
    if (char === '/' && next === '/') {
      index += 2;
      while (index < text.length && text[index] !== '\n' && text[index] !== '\r') index += 1;
      continue;
    }
    if (char === '/' && next === '*') {
      index += 2;
      while (index < text.length && !(text[index] === '*' && text[index + 1] === '/')) {
        if (text[index] === '\n' || text[index] === '\r') {
          if (text[index] === '\r' && text[index + 1] === '\n') index += 1;
          output += '\n';
        }
        index += 1;
      }
      index += 2;
      continue;
    }
    output += char;
    index += 1;
  }
  const parsed = parse(output);
  if (parsed === undefined) throw new Error('JSON 内容无效 / Invalid JSON');
  return output;
}

export function jsonParseError(text: string): string {
  try {
    parse(text);
    return '';
  } catch (error) {
    return `JSON 错误：${error instanceof Error ? error.message : String(error)}`;
  }
}
