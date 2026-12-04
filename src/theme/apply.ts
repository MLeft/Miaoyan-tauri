import { normalizeTheme } from './presets';
import type { AppConfig } from '../types';
import type { AppliedTheme, ThemeDefinition, ThemeTokenMap } from './types';

const STYLE_ID = 'miaoyan-theme-vars';
const EVENT = 'miaoyan-theme-applied';

let applied: AppliedTheme | null = null;

function declarations(tokens: ThemeTokenMap): string {
  return Object.entries(tokens)
    .map(([key, value]) => `${key}: ${value};`)
    .join('\n');
}

export function applyFontVariables(fonts: Pick<AppConfig, 'ui_font_family' | 'content_font_family' | 'code_font_family'>): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.style.setProperty('--font-sans', fonts.ui_font_family);
  root.style.setProperty('--font-content', fonts.content_font_family);
  root.style.setProperty('--font-code', fonts.code_font_family);
}

export function themeCss(theme: ThemeDefinition): string {
  const normalized = normalizeTheme(theme);
  const shared = normalized.shared;
  return [
    ':root {',
    declarations({ ...shared, ...normalized.light }),
    '}',
    '.dark {',
    declarations({ ...shared, ...normalized.dark }),
    '}'
  ].join('\n');
}

export function applyThemeToDocument(theme: ThemeDefinition, isDark: boolean): void {
  if (typeof document === 'undefined') return;
  const normalized = normalizeTheme(theme);
  let style = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement('style');
    style.id = STYLE_ID;
    document.head.appendChild(style);
  }
  style.textContent = themeCss(normalized);
  applied = { theme: normalized, isDark };
  window.dispatchEvent(new CustomEvent<AppliedTheme>(EVENT, { detail: applied }));
}

export function getAppliedTheme(): AppliedTheme | null {
  return applied;
}

export function onThemeApplied(listener: (applied: AppliedTheme) => void): () => void {
  const handler = (event: Event) => listener((event as CustomEvent<AppliedTheme>).detail);
  window.addEventListener(EVENT, handler);
  return () => window.removeEventListener(EVENT, handler);
}

/** The preview iframe keeps its own CSS; these are the variables it understands. */
export function previewThemeMaps(theme: ThemeDefinition): { light: ThemeTokenMap; dark: ThemeTokenMap } {
  const normalized = normalizeTheme(theme);
  const map = (tokens: ThemeTokenMap): ThemeTokenMap => ({
    '--bg-color': tokens['--preview-bg'],
    '--text-color': tokens['--preview-text'],
    '--text-secondary': tokens['--preview-secondary'],
    '--link-color': tokens['--preview-link'],
    '--border-color': tokens['--preview-border'],
    '--quote-bar': tokens['--preview-quote'],
    '--code-bg': tokens['--preview-code-bg'],
    '--diagram-bg': tokens['--preview-code-bg'],
    '--primary-color': tokens['--accent'],
    '--primary-light': tokens['--accent-light'],
    '--mermaid-node-bg': tokens['--preview-code-bg'],
    '--mermaid-text-color': tokens['--preview-text'],
    '--mermaid-border-color': tokens['--preview-border'],
    '--mermaid-line-color': tokens['--accent']
  });
  return { light: map(normalized.light), dark: map(normalized.dark) };
}