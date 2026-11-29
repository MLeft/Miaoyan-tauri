import { useMemo, useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useNotesStore } from '../../stores/notes-store';

interface TocItem {
  level: number;
  text: string;
  line: number;
}

interface Props {
  onNavigate: (line: number) => void;
  onClose: () => void;
}

export function TableOfContents({ onNavigate, onClose }: Props) {
  const { t } = useTranslation();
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

  if (headings.length === 0) {
    return (
      <div
        className="app-floating absolute right-4 top-4 z-10 w-[220px] py-2"
        style={{
          backgroundColor: 'var(--bg-secondary)',
          border: '0.5px solid var(--hairline)',
          borderRadius: 'var(--radius-float)',
          boxShadow: 'var(--shadow-md)',
        }}
      >
        <div className="flex items-center justify-between px-3 pb-1">
          <span className="text-xs" style={{ color: 'var(--text-tertiary)' }}>{t('toc.title')}</span>
          <button onClick={onClose} className="mini-btn" aria-label={t('common.close', 'Close')} style={{ color: 'var(--text-tertiary)' }}>&times;</button>
        </div>
        <p className="px-3 py-2 text-xs" style={{ color: 'var(--text-tertiary)' }}>{t('toc.empty')}</p>
      </div>
    );
  }

  const minLevel = Math.min(...headings.map(h => h.level));

  return (
    <div
      className="app-floating absolute right-4 top-4 z-10 w-[220px] py-2 max-h-[60%] flex flex-col"
      style={{
        backgroundColor: 'var(--bg-secondary)',
        border: '0.5px solid var(--hairline)',
        borderRadius: 'var(--radius-float)',
        boxShadow: 'var(--shadow-md)',
      }}
    >
      <div className="flex items-center justify-between px-3 pb-1 flex-shrink-0">
        <span className="text-xs" style={{ color: 'var(--text-tertiary)' }}>{t('toc.title')}</span>
        <button onClick={onClose} className="mini-btn" aria-label={t('common.close', 'Close')} style={{ color: 'var(--text-tertiary)' }}>&times;</button>
      </div>
      <div className="overflow-y-auto py-0.5">
        {headings.map((heading, i) => (
          <button
            key={i}
            onClick={() => onNavigate(heading.line)}
            className="w-full text-left px-3 py-1 text-[13px] truncate btn-hover-transition"
            style={{
              paddingLeft: `${(heading.level - minLevel) * 12 + 12}px`,
              color: 'var(--text-secondary)',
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
