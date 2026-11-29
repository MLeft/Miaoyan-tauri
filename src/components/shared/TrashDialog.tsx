import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { confirm } from '@tauri-apps/plugin-dialog';
import { listTrash, restoreTrash, emptyTrash, type TrashMeta } from '../../services/tauri-bridge';

interface Props {
  onClose: () => void;
  onChanged: () => void;
}

export function TrashDialog({ onClose, onChanged }: Props) {
  const { t } = useTranslation();
  const [entries, setEntries] = useState<TrashMeta[]>([]);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try { setEntries(await listTrash()); } catch (error) { console.error(error); }
  };
  useEffect(() => { void load(); }, []);

  const restore = async (entry: TrashMeta) => {
    setBusy(true);
    try {
      await restoreTrash(entry.id);
      await load();
      onChanged();
      window.dispatchEvent(new CustomEvent('show-toast', { detail: { message: t('trash.restored') } }));
    } catch (error) {
      window.dispatchEvent(new CustomEvent('show-toast', { detail: { type: 'warning', message: `${t('trash.restoreFailed')}: ${String(error)}` } }));
    } finally { setBusy(false); }
  };

  const clear = async () => {
    const ok = await confirm(t('trash.emptyConfirm'), { title: t('trash.title'), kind: 'warning' });
    if (!ok) return;
    setBusy(true);
    try {
      await emptyTrash();
      await load();
      onChanged();
      window.dispatchEvent(new CustomEvent('show-toast', { detail: { message: t('trash.emptied') } }));
    } catch (error) {
      window.dispatchEvent(new CustomEvent('show-toast', { detail: { type: 'warning', message: `${t('trash.emptyFailed')}: ${String(error)}` } }));
    } finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center dialog-overlay" style={{ backgroundColor: 'rgba(0,0,0,0.32)' }} onClick={onClose}>
      <div
        className="w-[560px] max-h-[520px] rounded-[10px] overflow-hidden flex flex-col dialog-content app-surface"
        style={{ backgroundColor: 'var(--bg-primary)', boxShadow: 'var(--shadow-window), 0 0 0 0.5px var(--border)' }}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5" style={{ height: 52, borderBottom: '1px solid var(--hairline)' }}>
          <div>
            <h2 className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>{t('trash.title')}</h2>
            <p className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>{t('trash.hint')}</p>
          </div>
          <div className="flex items-center gap-2">
            {entries.length > 0 && (
              <button onClick={() => void clear()} disabled={busy} style={{ height: 24, padding: '0 10px', border: 'none', borderRadius: 'var(--radius-pill)', background: 'var(--danger-bg)', color: 'var(--danger-color)', fontSize: 12, cursor: 'pointer' }}>
                {t('trash.empty')}
              </button>
            )}
            <button onClick={onClose} aria-label={t('trash.close')} style={{ width: 28, height: 28, border: 'none', background: 'transparent', color: 'var(--text-secondary)', cursor: 'pointer', fontSize: 18 }}>×</button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {entries.length === 0 ? (
            <p className="text-xs px-5 py-8" style={{ color: 'var(--text-tertiary)' }}>{t('trash.emptyList')}</p>
          ) : entries.map(entry => (
            <div key={entry.id} className="flex items-center gap-3 px-5 py-3" style={{ borderBottom: '1px solid var(--hairline)' }}>
              <div className="flex-1 min-w-0">
                <div className="text-[13px] truncate" style={{ color: 'var(--text-primary)' }}>{entry.title}</div>
                <div className="text-[11px] truncate" style={{ color: 'var(--text-tertiary)' }}>{entry.original_path}</div>
              </div>
              <span className="text-[11px] flex-none" style={{ color: 'var(--text-tertiary)' }}>{new Date(entry.deleted_at).toLocaleString()}</span>
              <button onClick={() => void restore(entry)} disabled={busy} style={{ height: 24, padding: '0 10px', border: 'none', borderRadius: 'var(--radius-pill)', background: 'var(--control-fill)', color: 'var(--text-primary)', fontSize: 12, cursor: 'pointer' }}>
                {t('trash.restore')}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}