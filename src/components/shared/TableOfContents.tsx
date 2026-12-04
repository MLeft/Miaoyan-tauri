import { useMemo, useRef, useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useNotesStore } from '../../stores/notes-store';
import { useEditorStore } from '../../stores/editor-store';

interface TocItem {
  level: number;
  text: string;
  line: number;
}

interface Props {
  onNavigate: (line: number, text: string) => void;
  onClose: () => void;
}

function IconClose() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

export function TableOfContents({ onNavigate, onClose }: Props) {
  const { t } = useTranslation();
  const viewMode = useEditorStore(s => s.viewMode);
  const editorScrollLine = useEditorStore(s => s.editorScrollLine);
  const previewScrollLine = useEditorStore(s => s.previewScrollLine);
  const [selectedLine, setSelectedLine] = useState<number | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const activeLine = viewMode === 'preview' ? previewScrollLine : editorScrollLine;
    if (selectedLine !== null && Math.abs(activeLine - selectedLine) <= 2) setSelectedLine(null);
  }, [editorScrollLine, previewScrollLine, selectedLine, viewMode]);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key === 'Escape') { event.stopPropagation(); onClose(); }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);
  // 窄订阅：只关注 TOC 需要的字段
  const activeContent = useNotesStore((s) => s.activeContent);
  const activeTabPath = useNotesStore((s) => s.activeTabPath);
  const openTabs = useNotesStore((s) => s.openTabs);

  // Use activeContent as primary source; fall back to active tab's cached content
  const content = useMemo(() => {
    if (activeContent) return activeContent;
    if (activeTabPath) {
      const tab = openTabs.find(t => t.path === activeTabPath);
      if (tab?.content) return tab.content;
    }
    return '';
  }, [activeContent, activeTabPath, openTabs]);

  // 防抖：停止输入 300ms 后才重新解析标题，避免每次按键全文切行
  const [deferredContent, setDeferredContent] = useState(content);
  useEffect(() => {
    const timer = setTimeout(() => setDeferredContent(content), 300);
    return () => clearTimeout(timer);
  }, [content]);

  const headings = useMemo(() => {
    if (!deferredContent) return [];
    const lines = deferredContent.replace(/\r\n/g, '\n').split('\n');
    const items: TocItem[] = [];
    let inCodeBlock = false;

    lines.forEach((line, index) => {
      if (line.startsWith('```')) {
        inCodeBlock = !inCodeBlock;
        return;
      }
      if (inCodeBlock) return;

      const match = line.match(/^(#{1,6})\s+(.+)$/);
      if (match) {
        items.push({
          level: match[1].length,
          text: match[2].replace(/[#*_`\[\]]/g, '').trim(),
          line: index + 1,
        });
      }
    });
    return items;
  }, [deferredContent]);

  const scrollLine = selectedLine ?? (viewMode === 'preview' ? previewScrollLine : editorScrollLine);
  let activeIndex = -1;
  headings.forEach((heading, index) => { if (heading.line <= scrollLine) activeIndex = index; });
  useEffect(() => {
    const item = activeRef.current;
    const list = listRef.current;
    if (!item || !list) return;
    const itemRect = item.getBoundingClientRect();
    const listRect = list.getBoundingClientRect();
    if (itemRect.top < listRect.top) list.scrollTop -= listRect.top - itemRect.top;
    else if (itemRect.bottom > listRect.bottom) list.scrollTop += itemRect.bottom - listRect.bottom;
  }, [activeIndex]);

  if (headings.length === 0) {
    return (
      <div
        className="app-toc app-floating absolute right-4 top-4 z-10 w-[220px] py-2"
        style={{
          backgroundColor: 'var(--bg-secondary)',
          border: '0.5px solid var(--hairline)',
          borderRadius: 'var(--radius-float)',
          boxShadow: 'var(--shadow-md)',
        }}
      >
        <div className="flex items-center justify-between px-4 pt-1.5 pb-2">
          <span style={{ fontSize: 14, fontWeight: 500, color: 'var(--text-secondary)' }}>{t('toc.title')}</span>
          <button onClick={onClose} className="mini-btn" aria-label={t('toc.close')} style={{ color: 'var(--text-tertiary)' }}><IconClose /></button>
        </div>
        <p className="px-4 py-3 text-xs" style={{ color: 'var(--text-tertiary)' }}>{t('toc.empty')}</p>
      </div>
    );
  }

  const minLevel = Math.min(...headings.map(h => h.level));

  return (
    <div
      className="app-toc app-floating absolute right-4 top-4 z-10 w-[220px] py-2 max-h-[60%] flex flex-col"
      style={{
        backgroundColor: 'var(--bg-secondary)',
        border: '0.5px solid var(--hairline)',
        borderRadius: 'var(--radius-float)',
        boxShadow: 'var(--shadow-md)',
      }}
    >
      <div className="flex items-center justify-between px-4 pt-1.5 pb-2 flex-shrink-0" style={{ borderBottom: '1px solid var(--hairline)' }}>
        <span style={{ fontSize: 14, fontWeight: 500, color: 'var(--text-secondary)' }}>{t('toc.title')}</span>
        <button onClick={onClose} className="mini-btn" aria-label={t('toc.close')} style={{ color: 'var(--text-tertiary)' }}><IconClose /></button>
      </div>
      <div ref={listRef} className="overflow-y-auto py-0.5">
        {headings.map((heading, i) => (
          <button
            key={i}
            ref={i === activeIndex ? activeRef : undefined}
            onClick={() => { setSelectedLine(heading.line); onNavigate(heading.line, heading.text); }}
            aria-current={i === activeIndex ? 'location' : undefined}
            className="w-full text-left px-3 py-1 text-[13px] truncate btn-hover-transition"
            style={{
              paddingLeft: `${(heading.level - minLevel) * 12 + 16}px`,
              color: i === activeIndex ? 'var(--text-primary)' : 'var(--text-secondary)',
              fontWeight: i === activeIndex ? 500 : 400,
              boxShadow: i === activeIndex ? 'inset 2px 0 0 var(--accent)' : 'none',
            }}
            onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'var(--control-hover)'}
            onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
            title={heading.text}
          >
            {heading.text}
          </button>
        ))}
      </div>
    </div>
  );
}
