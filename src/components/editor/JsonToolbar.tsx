import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { confirm } from '@tauri-apps/plugin-dialog';
import {
  escapeJsonText, formatJson, jsonParseError, minifyJson,
  removeJsonComments, sortJsonKeys, unescapeJsonText,
} from '../../services/json-actions';
import type { JsonSortDirection } from '../../services/json-actions';

interface Props {
  content: string;
  readOnly: boolean;
  getContent: () => string;
  onChange: (text: string) => void;
}

type MenuKey = 'sort' | 'escape';

function notify(message: string, warning = false) {
  window.dispatchEvent(new CustomEvent('show-toast', { detail: { message, ...(warning ? { type: 'warning' } : {}) } }));
}

const IconCopy = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
  </svg>
);
const IconFormat = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <path d="m15 4 5 5L8 21H3v-5z" /><path d="m13 6 5 5" /><path d="M4 4h6M4 8h3" />
  </svg>
);
const IconMinify = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 8h16M4 16h16M9 4 7 8M15 6l2-2M15 18l2 2M9 20l-2-2" />
  </svg>
);
const IconSort = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <path d="M8 5v14m0 0-3-3m3 3 3-3M14 7h6M14 12h4M14 17h2" />
  </svg>
);
const IconEscape = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <path d="M10 13a5 5 0 0 0 7.5.5l2-2a5 5 0 0 0-7-7l-1.2 1.2" /><path d="M14 11a5 5 0 0 0-7.5-.5l-2 2a5 5 0 0 0 7 7l1.2-1.2" />
  </svg>
);
const IconClear = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5" />
  </svg>
);

function BarButton({ label, disabled, action, menu, onClick, children }: {
  label: string;
  disabled?: boolean;
  action?: string;
  menu?: MenuKey;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      {...(action ? { 'data-json-action': action } : {})}
      {...(menu ? { 'data-json-menu': menu } : {})}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="inline-flex h-6 flex-shrink-0 items-center gap-1 rounded px-1.5 text-xs disabled:cursor-not-allowed disabled:opacity-40"
      style={{ color: 'var(--text-secondary)', background: 'transparent', border: 'none' }}
      onMouseEnter={event => { if (!disabled) event.currentTarget.style.backgroundColor = 'var(--control-hover)'; }}
      onMouseLeave={event => { event.currentTarget.style.backgroundColor = 'transparent'; }}
    >
      {children}
    </button>
  );
}

function MenuItem({ action, label, onClick }: { action: string; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      data-json-action={action}
      onClick={onClick}
      className="w-full rounded px-2.5 py-1.5 text-left text-xs"
      style={{ color: 'var(--text-primary)', background: 'transparent', border: 'none' }}
      onMouseEnter={event => { event.currentTarget.style.backgroundColor = 'var(--control-hover)'; }}
      onMouseLeave={event => { event.currentTarget.style.backgroundColor = 'transparent'; }}
    >
      {label}
    </button>
  );
}

export function JsonToolbar({ content, readOnly, getContent, onChange }: Props) {
  const { t } = useTranslation();
  const [menu, setMenu] = useState<MenuKey | null>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const [parseError, setParseError] = useState('');
  const valid = !parseError;

  useEffect(() => {
    const timer = setTimeout(() => setParseError(jsonParseError(content)), 250);
    return () => clearTimeout(timer);
  }, [content]);

  useEffect(() => {
    if (!menu) return;
    const close = (event: MouseEvent) => {
      if (!toolbarRef.current?.contains(event.target as Node)) setMenu(null);
    };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setMenu(null); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', escape);
    };
  }, [menu]);

  const apply = (done: string, transform: (text: string) => string) => {
    setMenu(null);
    try {
      const current = getContent();
      const next = transform(current);
      if (next !== current) onChange(next);
      notify(done);
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error), true);
    }
  };

  const copy = () => {
    navigator.clipboard.writeText(getContent())
      .then(() => notify(t('jsonToolbar.copied')))
      .catch(() => notify(t('jsonToolbar.copyFailed'), true));
  };

  const sort = (direction: JsonSortDirection) => apply(
    t(direction === 'asc' ? 'jsonToolbar.sortedAsc' : 'jsonToolbar.sortedDesc'),
    text => sortJsonKeys(text, direction),
  );

  const clear = async () => {
    setMenu(null);
    try {
      if (!(await confirm(t('jsonToolbar.clearConfirm'), { title: 'MiaoYan', kind: 'warning' }))) return;
      onChange('');
      notify(t('jsonToolbar.cleared'));
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error), true);
    }
  };

  const menuButton = (key: MenuKey, label: string, icon: React.ReactNode) => (
    <div className="relative flex-shrink-0">
      <BarButton label={label} menu={key} disabled={readOnly} onClick={() => setMenu(menu === key ? null : key)}>
        {icon}<span>{label}</span><span aria-hidden="true" style={{ fontSize: 9, opacity: 0.55 }}>▾</span>
      </BarButton>
      {menu === key && (
        <div
          className="app-floating absolute left-0 top-full z-50 mt-1 min-w-36 rounded-md p-1 dialog-content"
          style={{ backgroundColor: 'var(--bg-secondary)', border: '1px solid var(--hairline)', boxShadow: 'var(--shadow-md)' }}
        >
          {key === 'sort' ? (
            <>
              <MenuItem action="sort-asc" label={t('jsonToolbar.asc')} onClick={() => sort('asc')} />
              <MenuItem action="sort-desc" label={t('jsonToolbar.desc')} onClick={() => sort('desc')} />
            </>
          ) : (
            <>
              <MenuItem action="escape" label={t('jsonToolbar.escape')} onClick={() => apply(t('jsonToolbar.escaped'), escapeJsonText)} />
              <MenuItem action="unescape" label={t('jsonToolbar.unescape')} onClick={() => apply(t('jsonToolbar.unescaped'), unescapeJsonText)} />
              <MenuItem action="remove-comments" label={t('jsonToolbar.removeComments')} onClick={() => apply(t('jsonToolbar.commentsRemoved'), removeJsonComments)} />
            </>
          )}
        </div>
      )}
    </div>
  );

  const divider = <span className="mx-0.5 h-4 w-px flex-shrink-0" style={{ backgroundColor: 'var(--hairline)' }} />;

  return (
    <div
      ref={toolbarRef}
      data-json-toolbar
      className="flex h-8 flex-shrink-0 items-center gap-0.5 px-2"
      style={{ backgroundColor: 'var(--bg-secondary)', borderBottom: '1px solid var(--hairline)' }}
    >
      <BarButton action="copy" label={t('jsonToolbar.copy')} onClick={copy}><IconCopy /><span>{t('jsonToolbar.copy')}</span></BarButton>
      {divider}
      <BarButton action="format" label={t('jsonToolbar.format')} disabled={readOnly} onClick={() => apply(t('jsonToolbar.formatted'), formatJson)}><IconFormat /><span>{t('jsonToolbar.format')}</span></BarButton>
      <BarButton action="minify" label={t('jsonToolbar.minify')} disabled={readOnly} onClick={() => apply(t('jsonToolbar.minified'), minifyJson)}><IconMinify /><span>{t('jsonToolbar.minify')}</span></BarButton>
      {divider}
      {menuButton('sort', t('jsonToolbar.sort'), <IconSort />)}
      {menuButton('escape', t('jsonToolbar.escape'), <IconEscape />)}
      {divider}
      <BarButton action="clear" label={t('jsonToolbar.clear')} disabled={readOnly} onClick={() => void clear()}><IconClear /><span>{t('jsonToolbar.clear')}</span></BarButton>
      <div className="min-w-0 flex-1" />
      <span
        data-json-status
        data-json-valid={valid ? 'true' : 'false'}
        aria-live="polite"
        title={valid ? t('jsonToolbar.valid') : parseError}
        className="max-w-[45%] flex-shrink-0 truncate px-2 text-xs"
        style={{ color: valid ? 'var(--text-tertiary)' : '#d05c4a' }}
      >
        <span aria-hidden="true" className="mr-1">{valid ? '✓' : '!'}</span>
        {valid ? t('jsonToolbar.valid') : t('jsonToolbar.invalid')}
      </span>
    </div>
  );
}
