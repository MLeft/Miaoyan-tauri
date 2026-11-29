import { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useNotesStore } from '../../stores/notes-store';
import { listVersions, getVersion, restoreVersion } from '../../services/tauri-bridge';
import type { VersionEntry } from '../../services/tauri-bridge';
import { diffLines } from '../../services/text-diff';

interface Props {
  onClose: () => void;
}

export function VersionHistory({ onClose }: Props) {
  const { t } = useTranslation();
  const { activeNote, activeContent, selectNote } = useNotesStore();
  const [versions, setVersions] = useState<VersionEntry[]>([]);
  const [previewContent, setPreviewContent] = useState<string | null>(null);
  const [selectedVersion, setSelectedVersion] = useState<VersionEntry | null>(null);
  const [stats, setStats] = useState<Record<string, { added: number; removed: number }>>({});

  useEffect(() => {
    if (!activeNote) return;
    void loadVersions();
  }, [activeNote?.path]);

  const loadVersions = async () => {
    if (!activeNote) return;
    try {
      const list = await listVersions(activeNote.path);
      setVersions(list);
      const current = useNotesStore.getState().activeContent;
      const loaded = await Promise.all(list.map(async version => {
        try {
          const text = await getVersion(activeNote.path, version);
          const diff = diffLines(text, current);
          return [version.filename, { added: diff.added, removed: diff.removed }] as const;
        } catch {
          return [version.filename, { added: 0, removed: 0 }] as const;
        }
      }));
      setStats(Object.fromEntries(loaded));
    } catch (error) {
      console.error('Failed to load versions:', error);
    }
  };

  const handlePreview = async (version: VersionEntry) => {
    if (!activeNote) return;
    setSelectedVersion(version);
    try {
      setPreviewContent(await getVersion(activeNote.path, version));
    } catch (error) {
      console.error('Failed to load version:', error);
    }
  };

  const handleRestore = async () => {
    if (!activeNote || !selectedVersion) return;
    try {
      await restoreVersion(activeNote.path, selectedVersion);
      await selectNote(activeNote);
      onClose();
    } catch (error) {
      console.error('Failed to restore version:', error);
    }
  };

  const formatTimestamp = (ts: string) => {
    const match = ts.match(/^(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})$/);
    return match ? `${match[1]}-${match[2]}-${match[3]} ${match[4]}:${match[5]}:${match[6]}` : ts;
  };

  const diff = useMemo(() => previewContent === null ? null : diffLines(previewContent, activeContent), [previewContent, activeContent]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center dialog-overlay"
      style={{ backgroundColor: 'rgba(0,0,0,0.32)' }}
      onClick={onClose}
    >
      <div
        className="w-[760px] max-h-[560px] rounded-[10px] overflow-hidden flex flex-col dialog-content app-surface"
        style={{ backgroundColor: 'var(--bg-primary)', boxShadow: 'var(--shadow-window), 0 0 0 0.5px var(--border)' }}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5" style={{ height: 52, borderBottom: '1px solid var(--hairline)' }}>
          <h2 className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>{t('version.title')}</h2>
          <button
            onClick={onClose}
            aria-label={t('version.close')}
            className="flex items-center justify-center"
            style={{ width: 28, height: 28, border: 'none', background: 'transparent', color: 'var(--text-secondary)', cursor: 'pointer', fontSize: 18 }}
          >
            ×
          </button>
        </div>

        <div className="flex flex-1 overflow-hidden">
          <div className="w-64 overflow-y-auto" style={{ borderRight: '1px solid var(--hairline)' }}>
            {versions.length === 0 ? (
              <p className="p-4 text-xs" style={{ color: 'var(--text-tertiary)' }}>{t('version.noVersions')}</p>
            ) : versions.map(version => {
              const change = stats[version.filename];
              return (
                <button
                  key={version.filename}
                  onClick={() => void handlePreview(version)}
                  className="w-full text-left px-4 py-2 text-xs btn-hover-transition"
                  style={{
                    borderBottom: '1px solid var(--hairline)',
                    backgroundColor: selectedVersion?.filename === version.filename ? 'var(--selection-bg)' : 'transparent',
                    color: 'var(--text-primary)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span>{formatTimestamp(version.timestamp)}</span>
                    {change && (change.added || change.removed) ? (
                      <span style={{ fontVariantNumeric: 'tabular-nums', color: 'var(--text-tertiary)' }}>
                        <span style={{ color: 'var(--success-color)' }}>+{change.added}</span>{' '}
                        <span style={{ color: 'var(--danger-color)' }}>−{change.removed}</span>
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-0.5" style={{ color: 'var(--text-tertiary)' }}>{(version.size / 1024).toFixed(1)} KB</div>
                </button>
              );
            })}
          </div>

          <div className="flex-1 overflow-auto">
            {diff ? (
              <div className="py-2 font-code" style={{ fontSize: 12, lineHeight: 1.6 }}>
                {diff.lines.map((line, index) => (
                  <div
                    key={index}
                    className="flex gap-2 px-3"
                    style={{
                      backgroundColor: line.kind === 'add' ? 'rgba(28,93,51,.09)' : line.kind === 'remove' ? 'rgba(180,67,58,.09)' : 'transparent',
                      color: line.kind === 'add' ? 'var(--success-color)' : line.kind === 'remove' ? 'var(--danger-color)' : 'var(--text-primary)',
                    }}
                  >
                    <span style={{ width: 28, textAlign: 'right', color: 'var(--text-tertiary)', flex: 'none' }}>{line.oldLine ?? ''}</span>
                    <span style={{ width: 28, textAlign: 'right', color: 'var(--text-tertiary)', flex: 'none' }}>{line.newLine ?? ''}</span>
                    <span style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{line.text || ' '}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-center mt-8" style={{ color: 'var(--text-tertiary)' }}>{t('version.select')}</p>
            )}
          </div>
        </div>

        {selectedVersion && (
          <div className="flex items-center justify-between px-5" style={{ height: 52, borderTop: '1px solid var(--hairline)' }}>
            {diff ? (
              <span className="text-xs" style={{ color: 'var(--text-tertiary)' }}>
                +{diff.added} / −{diff.removed}
              </span>
            ) : <span />}
            <button
              onClick={() => void handleRestore()}
              className="btn-hover-transition"
              style={{ height: 26, padding: '0 12px', borderRadius: 'var(--radius-pill)', border: 'none', backgroundColor: 'var(--accent)', color: 'var(--text-inverse)', fontSize: 12, cursor: 'pointer' }}
            >
              {t('version.restore')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}