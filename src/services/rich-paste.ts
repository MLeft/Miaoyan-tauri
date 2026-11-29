import * as TurndownModule from 'turndown';

type TurndownService = import('turndown');
const TurndownCtor = (((TurndownModule as unknown as { default?: TurndownService }).default ?? TurndownModule) as unknown as new (options?: Record<string, unknown>) => TurndownService);
let service: TurndownService | null = null;

function turndown(): TurndownService {
  if (!service) {
    service = new TurndownCtor({
      headingStyle: 'atx',
      bulletListMarker: '-',
      codeBlockStyle: 'fenced',
      emDelimiter: '*',
      strongDelimiter: '**',
      linkStyle: 'inlined',
    });
    service.remove(['script', 'style', 'noscript', 'meta']);
  }
  return service;
}

/** Convert clipboard HTML to clean Markdown; returns null for plain text. */
export function richClipboardMarkdown(html?: string): string | null {
  if (!html) return null;
  // Only accept real rich content. Plain inline spans from a terminal are not
  // worth round-tripping through Turndown.
  if (!/<(p|h[1-6]|ul|ol|li|table|blockquote|pre|a|strong|em|code|img)\b/i.test(html)) return null;
  const markdown = turndown().turndown(html)
    .replace(/^-   /gm, '- ')
    .replace(/^\*   /gm, '* ')
    .trim();
  return markdown || null;
}

export function htmlToMarkdown(html: string): string {
  return turndown().turndown(html)
    .replace(/^-   /gm, '- ')
    .replace(/^\*   /gm, '* ')
    .trim();
}
